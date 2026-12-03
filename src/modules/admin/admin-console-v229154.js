// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { safeError, withHouseholdDatabaseLease } from "../runtime/leases.js";
import { csvResponse, htmlResponse, redirectResponse } from "../runtime/http.js";
import { adminLoginLocation, verifyAdminSession } from "../auth/crypto-admin-session.js";
import { handleAdminMemberRemove, handleAdminMemberUpdate } from "./transactions-households.js";
import {
  attachSpenderNames, bestRoleFromRows, fetchAdminRowsRange, fetchHouseholdMembers,
  fetchPostgrestRows, fetchRowsByPlainIds, isRowLimitExceededError, isRowsChangedDuringReadError,
  memberNameMap,
} from "../data/households-members-rows.js";
import { safeArray } from "./backup-compare.js";
import { identityTypeLabel, maskKey, userHouseholdRoleLabel } from "./ops-diagnostics-pages.js";
import { normalizeLocalLoginName } from "../auth/identity-reauth.js";
import { withKakaoUserLifecycleLease } from "../data/users-household-create.js";
import { buildReadableTransactionsCsv } from "../import/csv-duplicates.js";
import {
  lookupMemberCodeV229121, memberCodesForUsersV229121, normalizeMemberCodeV229121,
} from "../my/member-code.js";
import { householdPageMessage, purgeHouseholdData } from "../my/households-lifecycle.js";
import { hasDatabaseRoom } from "../auth/kakao-account-link.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { normalizeKakaoGroupLinkItem } from "../kakao/group-links-first-record.js";
import { markKakaoChatFirstHistory } from "../kakao/identity-chat-first.js";
import { isHouseholdRoleCheckFailure } from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import { escapeHtml } from "../domain/transactions-core.js";
import { renderAdminConsoleNavV229154 } from "../web/admin-console-nav-v229154.js";
// @build:imports-end
// V22.9.154 관리 화면(문의 처리): 운영자가 매일 받는 문의(가계부 삭제·소유자 바꾸기·계정 찾기)를 한 곳에서 처리한다.
// 예전에는 /households 가 모든 가계부를 오래된 순으로 한도 없이 읽어 운영 API 가 1,000줄에서 잘랐고(그 뒤에 만든 가계부는 고를 수 없었다),
// 이름이 같은 ‘이 방의 공동 가계부’ 수십 개를 가를 표시가 없었으며, 사용자 로그인이 함께 있는 운영자 브라우저에서는 사용자 화면이 먼저 열렸다.
// 새 주소: /admin/find(통합 찾기) · /admin/households(최근 순·쪽 나눔) · /admin/households/<id>(id 로 바로 읽는 상세·처리) ·
// /admin/users · /admin/users/<id|회원 번호>. 모두 관리자 세션을 먼저 본다(routeAdminConsoleV229154). POST 는 라우터 앞단의 같은 출처 확인을 지난다.
// DB 표·칸은 그대로다. 처리 기록은 설정 표(accountbook_settings)에 한 줄씩(값에는 id·역할만) 남긴다.

const ADMIN_CONSOLE_PAGE_SIZE_V229154 = 30;
const ADMIN_CONSOLE_LOG_PREFIX_V229154 = "admin_log_v229154:";
const ADMIN_CONSOLE_LOG_LIMIT_V229154 = 20;
const ADMIN_CONSOLE_ROOM_NAME_V229154 = "이 방의 공동 가계부";
const ADMIN_CONSOLE_PERSONAL_NAME_V229154 = "내 개인 가계부";
const ADMIN_CONSOLE_ID_RE_V229154 = /^[A-Za-z0-9_-]{1,160}$/;
const ADMIN_CONSOLE_UUID_RE_V229154 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 단톡방 첫 기록이 만드는 가계부 id 는 방 키의 해시로 만든 꼴(셋째 묶음이 5, 넷째 묶음이 8 로 시작 — kakaoGroupCandidateId)이다.
const ADMIN_CONSOLE_ROOM_ID_RE_V229154 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/i;
const ADMIN_CONSOLE_ROLE_ORDER_V229154 = ["owner", "admin", "member", "viewer", "pending", "blocked"];
const ADMIN_CONSOLE_KIND_LABELS_V229154 = { room: "단톡방", personal: "1:1 개인", web: "웹" };

const ADMIN_CONSOLE_MESSAGES_V229154 = {
  renamed: "가계부 이름을 바꿨어요.",
  owner_changed: "소유자를 바꿨어요. 전 소유자는 관리자가 됐어요.",
  member_added: "회원 번호의 사람을 넣었어요.",
  member_updated: "역할을 바꿨어요.",
  member_removed: "참여자를 내보냈어요.",
  deleted: "가계부를 영구 삭제했어요.",
  admin_name_required: "새 이름을 적어 주세요.",
  admin_delete_name_mismatch: "가계부 이름이 맞지 않아 지우지 않았어요. 이름을 그대로 적어 주세요.",
  admin_owner_target_invalid: "소유자로 고를 수 없는 사람이에요. 승인 대기·차단이면 먼저 역할을 바꿔 주세요.",
  admin_owner_retry: "그 사이 소유자가 바뀌었어요. 화면을 새로 열고 다시 해 주세요.",
  admin_owner_same: "이미 이 사람이 소유자예요.",
  admin_member_blocked: "이 가계부에서 차단된 사람이에요. 참여자 표에서 역할을 먼저 바꿔 주세요.",
  admin_member_merged: "통합된 이전 계정이에요. 통합된 쪽 계정의 회원 번호로 넣어 주세요.",
  admin_member_is_owner: "이미 소유자예요. 소유자 역할은 ‘소유자 바꾸기’ 로 옮겨 주세요.",
  admin_member_exists: "이미 같은 역할로 참여 중이에요.",
  admin_member_code_not_found: "그 회원 번호의 사람을 찾지 못했어요. 번호를 다시 확인해 주세요.",
  admin_role_invalid: "고를 수 없는 역할이에요.",
  member_code_invalid: "회원 번호는 MB-XXXX-XXXX 꼴이에요.",
  member_code_unavailable: "회원 번호를 계산할 수 없어요. 운영 설정을 확인해 주세요.",
  member_code_lookup_failed: "회원 번호로 찾다가 사용자 목록을 읽지 못했어요. 잠시 뒤 다시 해 주세요.",
  admin_household_not_found: "그 가계부를 찾지 못했어요. 이미 지웠거나 id 가 틀렸어요.",
  admin_action_failed: "처리하지 못했어요. 잠시 뒤 다시 해 주세요.",
  admin_busy: "이 가계부나 사람에 다른 처리가 진행 중이에요. 잠시 뒤 다시 해 주세요.",
  backup_rows_changed: "백업을 읽는 사이 기록이 바뀌었어요. 다시 받아 주세요.",
  backup_too_large: "기록이 많아 CSV 한 파일로 받을 수 없어요. 전체 백업(JSON)을 받아 주세요.",
  owner_transfer_partial: "소유자 바꾸기가 끝까지 되지 않았어요. 같은 사람으로 다시 누르면 이어서 고쳐요.",
  household_delete_too_large: "기록이 너무 많아 한 번에 지우지 못했어요. 잠시 뒤 다시 눌러 이어서 지워 주세요.",
};

const ADMIN_CONSOLE_LOG_LABELS_V229154 = {
  rename: "이름 바꿈", owner: "소유자 바꿈", add: "회원 번호로 넣음", role: "역할 바꿈", remove: "내보냄", delete: "영구 삭제",
};

// 화면 안 style(새 1년 캐시 자산 없음). 좁은 화면(720px 이하)에서는 표 한 줄이 카드 한 장이 되고 칸 이름이 앞에 붙는다.
const ADMIN_CONSOLE_PAGE_STYLE_V229154 = `<style id="adcPageStyleV229154">`
  + `body.adcPage{margin:0;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;font-size:15px;line-height:1.5;-webkit-text-size-adjust:100%}`
  + `.adcMain{max-width:1180px;margin:0 auto;padding:20px 24px 56px;box-sizing:border-box}`
  + `.adcMain h1{margin:6px 0 4px;font-size:22px;line-height:1.3;word-break:keep-all;overflow-wrap:anywhere}`
  + `.adcMain h2{margin:0 0 10px;font-size:16px}`
  + `.adcLead{margin:0 0 16px;color:#475569}`
  + `.adcPanel{margin:0 0 16px;padding:16px 18px;border:1px solid #e2e8f0;border-radius:14px;background:#fff;box-sizing:border-box;min-width:0}`
  + `.adcPanel.danger{border-color:#fecaca;background:#fffafa}`
  + `.adcGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;margin:0 0 16px}`
  + `.adcGrid>.adcPanel{margin:0}`
  + `.adcNotice{margin:0 0 14px;padding:10px 14px;border-radius:10px;font-weight:600}`
  + `.adcNotice.adcOk{border:1px solid #a7f3d0;background:#ecfdf5;color:#065f46}`
  + `.adcNotice.adcErr{border:1px solid #fecaca;background:#fef2f2;color:#991b1b}`
  + `.adcNotice.adcInfo{border:1px solid #bfdbfe;background:#eff6ff;color:#1e3a8a;font-weight:500}`
  + `.adcFilters{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}`
  + `.adcFilters label,.adcField{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:13px;font-weight:600;color:#475569}`
  + `.adcMain input[type=text],.adcMain input[type=search],.adcMain input[type=date],.adcMain select{height:40px;min-height:40px;margin:0;padding:0 10px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#0f172a;font:inherit;font-size:15px;box-sizing:border-box;max-width:100%}`
  + `.adcBtn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;margin:0;padding:0 14px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#0f172a;font:inherit;font-size:14px;font-weight:700;text-decoration:none;white-space:nowrap;cursor:pointer;box-sizing:border-box}`
  + `.adcBtn.primary{border-color:#2563eb;background:#2563eb;color:#fff}`
  + `.adcBtn.danger{border-color:#dc2626;background:#dc2626;color:#fff}`
  + `.adcBtn.small{min-height:34px;padding:0 10px;font-size:13px}`
  + `.adcInline{display:flex;flex-wrap:wrap;gap:8px;align-items:center}`
  + `.adcInline>input[type=text]{flex:1 1 200px;min-width:0}`
  + `.adcTableWrap{overflow-x:auto}`
  + `.adcTable{width:100%;border-collapse:collapse;font-size:14px}`
  + `.adcTable th{padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:12px;font-weight:700;text-align:left;white-space:nowrap}`
  + `.adcTable td{padding:10px;border-bottom:1px solid #f1f5f9;vertical-align:top;overflow-wrap:anywhere}`
  + `.adcTable tr.adcOwner td{background:#f8fbff}`
  + `.adcTable a{color:#1d4ed8;font-weight:700;text-decoration:none}`
  + `.adcTable a:hover{text-decoration:underline}`
  + `.adcBadge{display:inline-block;margin:0 0 0 6px;padding:1px 8px;border-radius:999px;font-size:12px;font-weight:700;vertical-align:1px;white-space:nowrap}`
  + `.adcBadge.room{background:#dbeafe;color:#1e40af}.adcBadge.personal{background:#dcfce7;color:#166534}.adcBadge.web{background:#f1f5f9;color:#334155}.adcBadge.role{background:#fef3c7;color:#92400e}`
  + `.adcMono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;color:#475569}`
  + `.adcMuted{color:#64748b;font-size:13px}`
  + `.adcFacts{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 14px;margin:0}`
  + `.adcFacts dt{color:#64748b;font-size:13px}`
  + `.adcFacts dd{margin:0;min-width:0;overflow-wrap:anywhere}`
  + `.adcPager{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin:12px 0 0}`
  + `.adcRowForms{display:flex;flex-wrap:wrap;gap:6px;align-items:center}`
  + `.adcRowForms form{display:flex;gap:6px;align-items:center;margin:0}`
  + `.adcRowForms select{height:34px;min-height:34px;font-size:13px}`
  + `.adcHelp{margin:8px 0 0;padding:0 0 0 18px;color:#475569;font-size:14px}`
  + `@media (max-width:720px){`
  + `.adcMain{padding:14px 12px 48px}`
  + `.adcPanel{padding:14px}`
  + `.adcTable thead{display:none}`
  + `.adcTable,.adcTable tbody,.adcTable tr,.adcTable td{display:block;width:100%;box-sizing:border-box}`
  + `.adcTable tr{margin:0 0 10px;padding:8px 10px;border:1px solid #e2e8f0;border-radius:12px;background:#fff}`
  + `.adcTable td{display:flex;gap:10px;justify-content:space-between;align-items:flex-start;padding:5px 0;border:0;text-align:right}`
  + `.adcTable td::before{content:attr(data-label);flex:0 0 auto;color:#64748b;font-size:12px;font-weight:700;text-align:left}`
  + `.adcTable td.adcMainCell{display:block;text-align:left}`
  + `.adcTable td.adcMainCell::before{content:none}`
  + `.adcFacts{grid-template-columns:1fr;gap:2px}`
  + `.adcFacts dd{margin:0 0 8px}`
  + `.adcFilters>label{flex:1 1 140px}`
  + `}`
  + `</style>`;

// id 복사 단추(상세 화면). 클립보드가 막히면 글을 골라 둔다.
const ADMIN_CONSOLE_COPY_SCRIPT_V229154 = `<script id="adcCopyRuntime">(function(){document.addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("[data-adc-copy]");if(!b)return;var t=b.getAttribute("data-adc-copy")||"",s=document.getElementById("adcCopyStatus");function done(m){if(s)s.textContent=m;}function pick(){var el=document.getElementById("adcFullId");if(!el)return;var r=document.createRange();r.selectNodeContents(el);var sel=window.getSelection();sel.removeAllRanges();sel.addRange(r);done("id 를 골라 두었어요. 복사해 주세요.");}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(function(){done("복사했어요.");},pick);}else pick();});})();</script>`;

function adminConsoleKstV229154(value = "", withTime = true) {
  const time = Date.parse(String(value || ""));
  if (!Number.isFinite(time)) return "";
  const iso = new Date(time + 9 * 3600 * 1000).toISOString();
  return withTime ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

// 한국 날짜(YYYY-MM-DD)의 0시를 UTC 시각 글자로. dayOffset 1 이면 다음 날 0시(‘까지’ 를 그날 끝까지로 읽는다).
function adminConsoleKstDayStartIsoV229154(ymd = "", dayOffset = 0) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ""))) return "";
  const time = Date.parse(`${ymd}T00:00:00+09:00`);
  if (!Number.isFinite(time)) return "";
  return new Date(time + dayOffset * 86400000).toISOString();
}

function adminConsoleShortIdV229154(id = "") {
  return String(id || "").slice(0, 8);
}

// 종류: 단톡방 첫 기록이 만든 가계부(방 키로 만든 id 꼴 또는 ‘이 방의 공동 가계부’ 이름, 상세에서는 이어진 방이 있으면), 1:1 채팅 첫 기록이 만든
// ‘내 개인 가계부’, 그 밖(웹에서 만들었거나 이름을 바꾼 가계부)은 웹. 이름을 바꾼 1:1 가계부는 웹으로 보인다 — 목록 안내에 적는다.
function adminConsoleHouseholdKindV229154(household = {}, roomLinks = 0) {
  const id = String(household?.id || "");
  const name = String(household?.name || "").trim();
  if (ADMIN_CONSOLE_ROOM_ID_RE_V229154.test(id) || name === ADMIN_CONSOLE_ROOM_NAME_V229154 || Number(roomLinks || 0) > 0) return "room";
  if (name === ADMIN_CONSOLE_PERSONAL_NAME_V229154) return "personal";
  return "web";
}

function adminConsoleKindBadgeV229154(kind = "web") {
  const key = Object.hasOwn(ADMIN_CONSOLE_KIND_LABELS_V229154, kind) ? kind : "web";
  return `<span class="adcBadge ${key}">${escapeHtml(ADMIN_CONSOLE_KIND_LABELS_V229154[key])}</span>`;
}

// 계정 종류: 사용자 키의 머리(카카오 로그인·웹 계정·통합된 이전 계정 …, 머리 없는 채팅 키는 이 가계부의 종류로 단톡방·1:1 채팅) + 로그인 수단 표.
function adminConsoleAccountKindsV229154(key = "", providers = new Set(), householdKind = "") {
  const raw = String(key || "");
  const kinds = [];
  if (!raw) kinds.push("키 없음");
  else if (/^(?:kakao_login|local_web|app_user|plusfriend|merged):/.test(raw)) kinds.push(identityTypeLabel(raw));
  else kinds.push(householdKind === "room" ? "단톡방 채팅" : householdKind === "personal" ? "1:1 채팅" : "카톡 채팅");
  if (providers.has("kakao") && !kinds.includes("카카오 웹 로그인")) kinds.push("카카오 로그인");
  if (providers.has("local")) kinds.push("비밀번호");
  return kinds;
}

function adminConsoleMessageV229154(code = "") {
  const key = String(code || "").trim();
  if (!key) return "";
  if (Object.hasOwn(ADMIN_CONSOLE_MESSAGES_V229154, key)) return ADMIN_CONSOLE_MESSAGES_V229154[key];
  // 옛 처리기(역할 바꾸기·내보내기)가 돌려주는 한국어 안내는 그대로, 코드면 가계부 화면의 안내 표를 쓴다.
  if (/[가-힣]/.test(key)) return key.slice(0, 200);
  if (/^[a-z0-9_]{1,60}$/.test(key)) return householdPageMessage(key) || ADMIN_CONSOLE_MESSAGES_V229154.admin_action_failed;
  return ADMIN_CONSOLE_MESSAGES_V229154.admin_action_failed;
}

function adminConsoleNoticeV229154(url) {
  const msg = adminConsoleMessageV229154(url?.searchParams?.get("msg") || "");
  const err = adminConsoleMessageV229154(url?.searchParams?.get("err") || "");
  return `${msg ? `<div class="adcNotice adcOk" role="status">${escapeHtml(msg)}</div>` : ""}${err ? `<div class="adcNotice adcErr" role="alert">${escapeHtml(err)}</div>` : ""}`;
}

function adminConsolePageV229154({ title = "관리", active = "find", householdId = "", query = "", lead = "", body = "", url = null, extraScript = "" } = {}) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>`
    + `<meta name="robots" content="noindex,nofollow"/><meta name="color-scheme" content="light"/><title>${escapeHtml(title)} · 관리</title>${ADMIN_CONSOLE_PAGE_STYLE_V229154}</head>`
    + `<body class="adcPage">${renderAdminConsoleNavV229154(active, { scope: "admin", householdId, adminQuery: query })}`
    + `<main class="adcMain" id="adcMain"><h1>${escapeHtml(title)}</h1>${lead ? `<p class="adcLead">${lead}</p>` : ""}${adminConsoleNoticeV229154(url)}${body}</main>${extraScript}</body></html>`;
}

function adminConsoleErrorPageV229154(url, title, text, status = 503, active = "find") {
  return htmlResponse(adminConsolePageV229154({ title, active, url, body: `<div class="adcNotice adcErr" role="alert">${escapeHtml(text)}</div><p><a class="adcBtn" href="/admin/find">찾기로</a> <a class="adcBtn" href="/admin/households">가계부 목록</a></p>` }), status);
}

// 정확한 수(HEAD + count=exact) 한 번. 응답에 수가 없으면 null — 예전 셈 함수처럼 목록 전체를 다시 읽지 않는다(요청당 DB 호출 상한).
async function adminConsoleCountV229154(env, path) {
  try {
    const response = await supabase(env, path, { method: "HEAD", headers: new Headers({ prefer: "count=exact", "range-unit": "items" }), rawHeadResponse: true });
    if (!response?.ok) return null;
    const match = String(response.headers.get("content-range") || "").match(/\/(\d+)$/);
    return match ? Number(match[1]) : null;
  } catch (_) {
    return null;
  }
}

// uuid 앞자리 → id 범위. uuid 는 바이트 순서 = 16진 글자 순서라 앞자리를 0 과 f 로 채운 두 값 사이가 그 앞자리로 시작하는 id 다.
function adminConsoleUuidRangeV229154(prefix = "") {
  const raw = String(prefix || "").trim().toLowerCase();
  if (!/^[0-9a-f-]{6,35}$/.test(raw)) return null;
  // 줄표는 uuid 의 자리(8·13·18·23번째)에만 올 수 있다.
  for (let i = 0; i < raw.length; i += 1) if ((raw[i] === "-") !== [8, 13, 18, 23].includes(i)) return null;
  const hex = raw.replace(/-/g, "");
  if (hex.length < 6 || hex.length >= 32) return null;
  const shape = (value) => `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20, 32)}`;
  return { low: shape(hex.padEnd(32, "0")), high: shape(hex.padEnd(32, "f")) };
}

// 찾기 칸의 글을 읽는다: 주소 전체(…household_id=·…/my?room=·경로의 uuid), uuid 전체, uuid 앞자리, 회원 번호(MB-XXXX-XXXX), 초대코드, 로그인 이름, 이름 일부.
function adminConsoleFindTargetsV229154(raw = "") {
  const q = String(raw || "").trim().slice(0, 300);
  const out = { q, ids: [], prefix: "", member: "", invite: "", name: "", login: "", url: false };
  if (!q) return out;
  // 가계부·사용자 번호 칸은 uuid 형이라 uuid 꼴만 읽는다(다른 글자는 저장소가 형 변환 오류로 답한다). 주소 안의 household_id=·room=·경로의 번호가 모두 이 꼴이다.
  const ids = new Set((q.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) || []).map((id) => id.toLowerCase()));
  // 주소를 붙여 넣었으면 이름 찾기로 넘기지 않는다(주소 글자가 이름에 걸리지 않게).
  if (/^(?:https?:\/\/|www\.|malhaebook\.com\b|\/)/i.test(q) || /[?&](?:household_id|room|hid|user_id|uid|id)=/i.test(q)) out.url = true;
  out.ids = [...ids].slice(0, 5);
  const memberMatch = q.match(/\bMB[-\s]?[0-9A-Za-z]{4}[-\s]?[0-9A-Za-z]{4}\b/i) || q.match(/^[0-9A-Za-z]{4}-[0-9A-Za-z]{4}$/);
  if (memberMatch) out.member = normalizeMemberCodeV229121(memberMatch[0]);
  if (out.url || out.ids.length || out.member) return out;
  if (adminConsoleUuidRangeV229154(q)) out.prefix = q.toLowerCase();
  const invite = q.replace(/^가계부\s*연결\s*/, "").trim();
  if (/^[A-Za-z0-9]{6,12}$/.test(invite)) out.invite = invite.toUpperCase();
  if (/^[A-Za-z0-9._@-]{3,64}$/.test(q)) out.login = normalizeLocalLoginName(q);
  // 이름 찾기 글: PostgREST 패턴 기호(*·%)와 목록 기호는 뺀다.
  const name = q.replace(/[*%,()"\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  if (name) out.name = name;
  return out;
}

function adminConsoleHouseholdRowsHtmlV229154(rows = [], { owners = new Map(), counts = null, codes = new Map() } = {}) {
  return rows.map((h) => {
    const id = String(h.id || "");
    const kind = adminConsoleHouseholdKindV229154(h);
    const owner = owners.get(id);
    const ownerHtml = owner
      ? `${escapeHtml(owner.nickname || "이름 없음")}${owner.more ? ` <span class="adcMuted">외 ${owner.more}명</span>` : ""}${codes.get(owner.id) ? `<br/><span class="adcMono">${escapeHtml(codes.get(owner.id))}</span>` : ""}`
      : `<span class="adcMuted">${owners.size || counts ? "없음" : "-"}</span>`;
    const count = counts ? (Object.hasOwn(counts, id) ? `${counts[id]}명` : "-") : "-";
    return `<tr><td class="adcMainCell" data-label="가계부"><a href="/admin/households/${encodeURIComponent(id)}">${escapeHtml(h.name || "이름 없음")}</a>${adminConsoleKindBadgeV229154(kind)}<br/><span class="adcMono" title="${escapeHtml(id)}">${escapeHtml(adminConsoleShortIdV229154(id))}</span>${h.invite_code ? ` <span class="adcMuted">초대 ${escapeHtml(h.invite_code)}</span>` : ""}</td>`
      + `<td data-label="만든 날">${escapeHtml(adminConsoleKstV229154(h.created_at)) || "-"}</td><td data-label="소유자">${ownerHtml}</td><td data-label="참여자">${escapeHtml(count)}</td></tr>`;
  }).join("");
}

function adminConsoleHouseholdTableV229154(rows = [], extra = {}) {
  if (!rows.length) return `<p class="adcMuted">맞는 가계부가 없어요.</p>`;
  return `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>가계부</th><th>만든 날</th><th>소유자</th><th>참여자</th></tr></thead><tbody>${adminConsoleHouseholdRowsHtmlV229154(rows, extra)}</tbody></table></div>`;
}

function adminConsoleUserTableV229154(users = [], codes = new Map()) {
  if (!users.length) return `<p class="adcMuted">맞는 사용자가 없어요.</p>`;
  const rows = users.map((u) => {
    const id = String(u.id || "");
    return `<tr><td class="adcMainCell" data-label="사용자"><a href="/admin/users/${encodeURIComponent(id)}">${escapeHtml(u.nickname || "이름 없음")}</a><br/><span class="adcMono">${escapeHtml(adminConsoleShortIdV229154(id))}</span></td>`
      + `<td data-label="회원 번호"><span class="adcMono">${escapeHtml(codes.get(id) || "-")}</span></td><td data-label="계정">${escapeHtml(identityTypeLabel(String(u.kakao_user_key || "")))}</td><td data-label="가입">${escapeHtml(adminConsoleKstV229154(u.created_at, false)) || "-"}</td></tr>`;
  }).join("");
  return `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>사용자</th><th>회원 번호</th><th>계정</th><th>가입</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

const ADMIN_CONSOLE_FIND_HELP_V229154 = `<ul class="adcHelp"><li>사용자가 보낸 주소를 그대로 붙여 넣어도 돼요(…household_id=… · …/my?room=…).</li>`
  + `<li>가계부 id 전체 또는 앞 8자리, 회원 번호(MB-XXXX-XXXX), 초대코드, 로그인 이름</li>`
  + `<li>가계부 이름·사용자 이름의 일부(가계부 안에서 붙는 ‘카카오사용자 1’ 같은 번호 이름은 저장된 이름이 아니라 찾지 못해요)</li></ul>`;

async function handleAdminFindV229154(request, env, url) {
  const target = adminConsoleFindTargetsV229154(url.searchParams.get("q") || "");
  if (!target.q) {
    return htmlResponse(adminConsolePageV229154({ title: "찾기", active: "find", url, lead: "문의에 적힌 무엇이든 위 찾기 칸에 넣으세요.", body: `<section class="adcPanel"><h2>이렇게 찾을 수 있어요</h2>${ADMIN_CONSOLE_FIND_HELP_V229154}</section><p><a class="adcBtn" href="/admin/households">최근 가계부 보기</a> <a class="adcBtn" href="/admin/users">최근 사용자 보기</a></p>` }));
  }
  const households = new Map();
  const users = new Map();
  const notes = [];
  const addHouseholds = (rows) => { for (const row of safeArray(rows)) if (row?.id && !households.has(String(row.id))) households.set(String(row.id), row); };
  const addUsers = (rows) => { for (const row of safeArray(rows)) if (row?.id && !users.has(String(row.id))) users.set(String(row.id), row); };
  const read = (path) => supabase(env, path, { method: "GET" });
  const tasks = [];
  const hhSelect = "select=id,name,invite_code,created_at";
  const userSelect = "select=id,nickname,kakao_user_key,created_at";
  if (target.ids.length) {
    const list = target.ids.map((id) => encodeURIComponent(id)).join(",");
    tasks.push(read(`/rest/v1/households?id=in.(${list})&${hhSelect}`).then(addHouseholds));
    tasks.push(read(`/rest/v1/users?id=in.(${list})&${userSelect}`).then(addUsers));
  }
  const range = target.prefix ? adminConsoleUuidRangeV229154(target.prefix) : null;
  if (range) {
    const filter = `id=gte.${encodeURIComponent(range.low)}&id=lte.${encodeURIComponent(range.high)}&order=id.asc&limit=20`;
    tasks.push(read(`/rest/v1/households?${filter}&${hhSelect}`).then(addHouseholds));
    tasks.push(read(`/rest/v1/users?${filter}&${userSelect}`).then(addUsers));
  }
  if (target.member) {
    tasks.push(lookupMemberCodeV229121(env, target.member, { remember: false }).then(async (found) => {
      if (!found.available) { notes.push(ADMIN_CONSOLE_MESSAGES_V229154.member_code_unavailable); return; }
      if (found.scanFailed) { notes.push(ADMIN_CONSOLE_MESSAGES_V229154.member_code_lookup_failed); return; }
      if (found.userId) addUsers(await read(`/rest/v1/users?id=eq.${encodeURIComponent(found.userId)}&${userSelect}&limit=1`));
    }));
  }
  if (target.invite) tasks.push(read(`/rest/v1/households?invite_code=eq.${encodeURIComponent(target.invite)}&${hhSelect}&limit=5`).then(addHouseholds));
  if (target.login) {
    tasks.push(read(`/rest/v1/accountbook_user_identities?provider=eq.local&provider_subject=eq.${encodeURIComponent(target.login)}&select=user_id&limit=2`).then(async (rows) => {
      const ids = [...new Set(safeArray(rows).map((row) => String(row?.user_id || "")).filter((id) => ADMIN_CONSOLE_ID_RE_V229154.test(id)))];
      if (ids.length) addUsers(await read(`/rest/v1/users?id=in.(${ids.map(encodeURIComponent).join(",")})&${userSelect}`));
    }));
  }
  if (target.name) {
    const pattern = encodeURIComponent(`*${target.name}*`);
    tasks.push(read(`/rest/v1/households?name=ilike.${pattern}&${hhSelect}&order=created_at.desc,id.desc&limit=20`).then(addHouseholds));
    tasks.push(read(`/rest/v1/users?nickname=ilike.${pattern}&${userSelect}&order=created_at.desc,id.desc&limit=20`).then(addUsers));
  }
  const settled = await Promise.allSettled(tasks);
  if (settled.some((item) => item.status === "rejected")) notes.push("일부 찾기를 읽지 못했어요. 결과가 빠졌을 수 있어요.");
  const total = households.size + users.size;
  if (total === 1 && !notes.length) {
    if (households.size) return redirectResponse(`/admin/households/${encodeURIComponent([...households.keys()][0])}`);
    return redirectResponse(`/admin/users/${encodeURIComponent([...users.keys()][0])}`);
  }
  const householdList = [...households.values()].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const userList = [...users.values()].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const codes = await memberCodesForUsersV229121(env, userList.map((u) => u.id));
  // 이름이 같은 가계부가 여럿 나오면 소유자·참여자 수로 가른다(목록과 같은 읽기 — 못 읽으면 그 칸만 비운다).
  let memberInfo = {};
  if (householdList.length) {
    try { memberInfo = await adminConsolePageMembersV229154(env, householdList); } catch (_) { memberInfo = {}; }
  }
  const how = [target.url ? "주소" : "", target.ids.length ? "id" : "", range ? "id 앞자리" : "", target.member ? "회원 번호" : "", target.invite ? "초대코드" : "", target.login ? "로그인 이름" : "", target.name ? "이름" : ""].filter(Boolean).join("·");
  const body = `${notes.map((note) => `<div class="adcNotice adcErr" role="alert">${escapeHtml(note)}</div>`).join("")}`
    + `<section class="adcPanel"><h2>가계부 ${households.size}곳</h2>${adminConsoleHouseholdTableV229154(householdList, memberInfo)}${households.size >= 20 ? `<p class="adcMuted">많이 맞아서 앞 20곳만 보여요. 더 길게 적거나 <a href="/admin/households?name=${encodeURIComponent(target.name)}">가계부 목록에서 거르세요</a>.</p>` : ""}</section>`
    + `<section class="adcPanel"><h2>사용자 ${users.size}명</h2>${adminConsoleUserTableV229154(userList, codes)}</section>`
    + (total ? "" : `<section class="adcPanel"><h2>찾지 못했어요</h2>${ADMIN_CONSOLE_FIND_HELP_V229154}</section>`);
  return htmlResponse(adminConsolePageV229154({ title: "찾기 결과", active: "find", url, query: target.q, lead: `‘${escapeHtml(target.q)}’ 를 ${escapeHtml(how || "이름")}(으)로 찾았어요.`, body }));
}

// 쪽 하나의 소유자·참여자 수: 그 쪽 가계부들의 참여 행을 한 번(1,000줄 넘으면 다음 쪽)에 읽는다.
async function adminConsolePageMembersV229154(env, households = []) {
  const ids = households.map((h) => String(h.id || "")).filter((id) => ADMIN_CONSOLE_ID_RE_V229154.test(id));
  const counts = Object.create(null);
  const ownerIds = new Map();
  if (!ids.length) return { counts, owners: new Map(), codes: new Map() };
  for (const id of ids) counts[id] = 0;
  const rows = await fetchPostgrestRows(env, `/rest/v1/household_members?household_id=in.(${ids.join(",")})&select=household_id,user_id,role,created_at&order=household_id.asc,created_at.asc,user_id.asc`, { pageSize: 1000, maxRows: 5000 });
  const seen = new Set();
  for (const row of safeArray(rows)) {
    const hid = String(row?.household_id || "");
    const uid = String(row?.user_id || "");
    if (!hid || !uid || seen.has(`${hid}|${uid}`) || !Object.hasOwn(counts, hid)) continue;
    seen.add(`${hid}|${uid}`);
    counts[hid] += 1;
    if (String(row.role || "") === "owner") {
      if (!ownerIds.has(hid)) ownerIds.set(hid, []);
      ownerIds.get(hid).push(uid);
    }
  }
  const allOwnerIds = [...new Set([...ownerIds.values()].flat())];
  const userRows = allOwnerIds.length ? await fetchRowsByPlainIds(env, "users", allOwnerIds, "id,nickname,kakao_user_key") : [];
  const usersById = new Map(safeArray(userRows).map((user) => [String(user.id || ""), user]));
  const owners = new Map();
  for (const [hid, list] of ownerIds) {
    const user = usersById.get(list[0]) || { id: list[0], nickname: "" };
    owners.set(hid, { id: list[0], nickname: user.nickname || "", more: list.length - 1 });
  }
  const codes = await memberCodesForUsersV229121(env, allOwnerIds);
  return { counts, owners, codes };
}

async function handleAdminHouseholdListV229154(request, env, url) {
  const page = Math.min(1000, Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1)) || 1));
  const name = String(url.searchParams.get("name") || "").replace(/[*%,()"\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(url.searchParams.get("from") || "")) ? String(url.searchParams.get("from")) : "";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(url.searchParams.get("to") || "")) ? String(url.searchParams.get("to")) : "";
  const kindParam = String(url.searchParams.get("kind") || "");
  const kind = Object.hasOwn(ADMIN_CONSOLE_KIND_LABELS_V229154, kindParam) ? kindParam : "";
  const filters = [];
  if (name) filters.push(`name=ilike.${encodeURIComponent(`*${name}*`)}`);
  if (from) filters.push(`created_at=gte.${encodeURIComponent(adminConsoleKstDayStartIsoV229154(from))}`);
  if (to) filters.push(`created_at=lt.${encodeURIComponent(adminConsoleKstDayStartIsoV229154(to, 1))}`);
  const filterQuery = filters.map((item) => `&${item}`).join("");
  const offset = (page - 1) * ADMIN_CONSOLE_PAGE_SIZE_V229154;
  let rows;
  let total;
  let extra = { owners: new Map(), counts: null, codes: new Map() };
  try {
    // 최근 순(만든 시각 → 같은 시각이면 id)으로 한 쪽 + 1줄(다음 쪽이 있는지). 쪽마다 따로 읽으니 1,000줄 상한에 걸리지 않는다.
    [rows, total] = await Promise.all([
      supabase(env, `/rest/v1/households?select=id,name,invite_code,created_at${filterQuery}&order=created_at.desc,id.desc&limit=${ADMIN_CONSOLE_PAGE_SIZE_V229154 + 1}&offset=${offset}`, { method: "GET" }),
      adminConsoleCountV229154(env, `/rest/v1/households?select=id${filterQuery}&limit=1`),
    ]);
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_list_failed", severity: "warn", path: "/admin/households", method: "GET", detail: safeError(err) });
    return adminConsoleErrorPageV229154(url, "가계부", "가계부 목록을 읽지 못했어요. 잠시 뒤 다시 열어 주세요.", 503, "households");
  }
  const all = safeArray(rows);
  const hasNext = all.length > ADMIN_CONSOLE_PAGE_SIZE_V229154;
  const pageRows = all.slice(0, ADMIN_CONSOLE_PAGE_SIZE_V229154);
  const shown = kind ? pageRows.filter((h) => adminConsoleHouseholdKindV229154(h) === kind) : pageRows;
  let memberNote = "";
  try {
    extra = await adminConsolePageMembersV229154(env, shown);
  } catch (err) {
    memberNote = `<div class="adcNotice adcErr" role="alert">소유자·참여자 수를 읽지 못했어요. 목록만 보여요.</div>`;
  }
  const keep = (overrides = {}) => {
    const params = new URLSearchParams();
    const values = { name, from, to, kind, page: String(page), ...overrides };
    for (const [key, value] of Object.entries(values)) if (value && !(key === "page" && value === "1")) params.set(key, value);
    const text = params.toString();
    return `/admin/households${text ? `?${text}` : ""}`;
  };
  const option = (value, label) => `<option value="${value}"${kind === value ? " selected" : ""}>${label}</option>`;
  const start = pageRows.length ? offset + 1 : 0;
  const end = offset + pageRows.length;
  const totalText = Number.isFinite(total) ? `전체 ${total.toLocaleString("ko-KR")}곳 중 ${start.toLocaleString("ko-KR")}–${end.toLocaleString("ko-KR")}` : `${start}–${end}번째`;
  const filtersHtml = `<form class="adcFilters" method="get" action="/admin/households"><label>이름에 든 글자<input type="search" name="name" value="${escapeHtml(name)}" placeholder="예: 공동, 여행"/></label>`
    + `<label>만든 날부터<input type="date" name="from" value="${escapeHtml(from)}"/></label><label>까지<input type="date" name="to" value="${escapeHtml(to)}"/></label>`
    + `<label>종류<select name="kind">${option("", "전체")}${option("room", "단톡방")}${option("personal", "1:1 개인")}${option("web", "웹")}</select></label>`
    + `<button class="adcBtn primary" type="submit">거르기</button>${name || from || to || kind ? ` <a class="adcBtn" href="/admin/households">처음으로</a>` : ""}</form>`
    + `<p class="adcMuted">종류는 이 쪽(${ADMIN_CONSOLE_PAGE_SIZE_V229154}곳) 안에서만 걸러요 — 만든 길(단톡방 첫 기록의 id 꼴·처음 이름)로 가려서, 이름을 바꾼 1:1 가계부는 웹으로 보여요. 이름·기간은 전체에서 걸러요.</p>`;
  const pager = `<div class="adcPager"><span class="adcMuted">${escapeHtml(totalText)}${kind ? ` · 이 쪽에서 ${escapeHtml(ADMIN_CONSOLE_KIND_LABELS_V229154[kind])} ${shown.length}곳` : ""}</span><span class="adcInline">`
    + `${page > 1 ? `<a class="adcBtn" href="${escapeHtml(keep({ page: String(page - 1) }))}">이전 쪽</a>` : ""}${hasNext ? `<a class="adcBtn" href="${escapeHtml(keep({ page: String(page + 1) }))}">다음 쪽</a>` : ""}</span></div>`;
  const body = `<section class="adcPanel">${filtersHtml}</section>${memberNote}<section class="adcPanel">${adminConsoleHouseholdTableV229154(shown, extra)}${pager}</section>`;
  return htmlResponse(adminConsolePageV229154({ title: "가계부", active: "households", url, lead: "최근에 만든 가계부부터 보여요. 이름이 같아도 종류·id 앞자리·만든 날·소유자로 가를 수 있어요.", body }));
}

async function adminConsoleReadLogsV229154(env, householdId) {
  try {
    const rows = await supabase(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent(`${ADMIN_CONSOLE_LOG_PREFIX_V229154}${householdId}:*`)}&select=key,value&order=key.desc&limit=${ADMIN_CONSOLE_LOG_LIMIT_V229154}`, { method: "GET" });
    return safeArray(rows).map((row) => {
      let value = {};
      try { value = typeof row.value === "string" ? JSON.parse(row.value) : (row.value || {}); } catch (_) { value = {}; }
      return { key: String(row.key || ""), at: String(value.at || ""), action: String(value.action || ""), target: String(value.target || ""), role: String(value.role || "") };
    });
  } catch (_) {
    return null;
  }
}

// 처리 기록 한 줄. 값에는 한 일·대상 id·역할만 둔다(이름·채팅 글은 두지 않는다). 키는 시각 순으로 정렬되는 꼴이라 최근 20줄을 키 순서로 읽는다.
async function adminConsoleLogV229154(env, householdId, entry = {}) {
  const hid = String(householdId || "");
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(hid) || !hasDatabaseRoom(env, 1)) return false;
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:.TZ]/g, "").slice(0, 17);
  const key = `${ADMIN_CONSOLE_LOG_PREFIX_V229154}${hid}:${stamp}-${crypto.randomUUID().slice(0, 8)}`;
  const value = { at: now.toISOString(), action: String(entry.action || ""), ...(entry.target ? { target: String(entry.target) } : {}), ...(entry.role ? { role: String(entry.role) } : {}) };
  try {
    await supabase(env, "/rest/v1/accountbook_settings", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ key, value: JSON.stringify(value) }) });
    return true;
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_log_failed", severity: "warn", path: "/admin/households", method: "POST", detail: safeError(err) });
    return false;
  }
}

function adminConsoleLogTableV229154(logs) {
  if (logs === null) return `<p class="adcMuted">처리 기록을 읽지 못했어요.</p>`;
  if (!logs.length) return `<p class="adcMuted">아직 관리자가 이 가계부에 한 일이 없어요.</p>`;
  const rows = logs.map((log) => `<tr><td data-label="시각">${escapeHtml(adminConsoleKstV229154(log.at)) || "-"}</td><td data-label="한 일">${escapeHtml(ADMIN_CONSOLE_LOG_LABELS_V229154[log.action] || log.action || "-")}${log.role ? ` <span class="adcBadge role">${escapeHtml(userHouseholdRoleLabel(log.role))}</span>` : ""}</td>`
    + `<td data-label="대상">${log.target ? `<a class="adcMono" href="/admin/users/${encodeURIComponent(log.target)}">${escapeHtml(adminConsoleShortIdV229154(log.target))}</a>` : "-"}</td></tr>`).join("");
  return `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>시각</th><th>한 일</th><th>대상</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function adminConsoleRoleSortV229154(a, b) {
  return ADMIN_CONSOLE_ROLE_ORDER_V229154.indexOf(a) - ADMIN_CONSOLE_ROLE_ORDER_V229154.indexOf(b);
}

async function handleAdminHouseholdDetailV229154(request, env, url, rawId = "") {
  let id = String(rawId || "").trim();
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(id)) return adminConsoleErrorPageV229154(url, "가계부", ADMIN_CONSOLE_MESSAGES_V229154.admin_household_not_found, 404, "households");
  // 가계부 번호 칸은 uuid 형이다 — 대문자로 붙여 넣은 번호도 같은 가계부로(방 연결 글자 찾기는 소문자로 저장돼 있다).
  if (ADMIN_CONSOLE_UUID_RE_V229154.test(id)) id = id.toLowerCase();
  let household;
  let members;
  let txCount;
  let lastTx;
  let linkRows;
  let logs;
  try {
    // 목록을 읽지 않고 id 로 바로 읽는다(1,000곳 밖이어도 열린다).
    const rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(id)}&select=id,name,invite_code,created_at&limit=1`, { method: "GET" });
    household = safeArray(rows)[0];
    if (!household?.id) return adminConsoleErrorPageV229154(url, "가계부", ADMIN_CONSOLE_MESSAGES_V229154.admin_household_not_found, 404, "households");
    [members, txCount, lastTx, linkRows, logs] = await Promise.all([
      fetchHouseholdMembers(env, id),
      adminConsoleCountV229154(env, `/rest/v1/transactions?household_id=eq.${encodeURIComponent(id)}&select=id&limit=1`),
      supabase(env, `/rest/v1/transactions?household_id=eq.${encodeURIComponent(id)}&select=transaction_date,created_at&order=created_at.desc&limit=1`, { method: "GET" }).catch(() => null),
      supabase(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent("kakao_group_link_v2254:*")}&value=like.${encodeURIComponent(`*${id}*`)}&select=key,value&limit=100`, { method: "GET" }).catch(() => null),
      adminConsoleReadLogsV229154(env, id),
    ]);
  } catch (err) {
    // uuid 꼴이 아닌 번호는 저장소가 형 변환 오류로 답한다 — 읽기 실패가 아니라 없는 가계부다.
    if (!ADMIN_CONSOLE_UUID_RE_V229154.test(id)) return adminConsoleErrorPageV229154(url, "가계부", ADMIN_CONSOLE_MESSAGES_V229154.admin_household_not_found, 404, "households");
    rememberOpsEvent({ kind: "admin_console_detail_failed", severity: "warn", path: "/admin/households", method: "GET", detail: safeError(err) });
    return adminConsoleErrorPageV229154(url, "가계부", "가계부를 읽지 못했어요. 잠시 뒤 다시 열어 주세요.", 503, "households");
  }
  const roomLinks = Array.isArray(linkRows) ? linkRows.filter((row) => normalizeKakaoGroupLinkItem(row?.value)?.household_id === id).length : null;
  const kind = adminConsoleHouseholdKindV229154(household, roomLinks || 0);
  const memberList = safeArray(members);
  const memberIds = memberList.map((m) => String(m.user_id || "")).filter((uid) => ADMIN_CONSOLE_ID_RE_V229154.test(uid));
  const [identityRows, codes] = await Promise.all([
    memberIds.length ? supabase(env, `/rest/v1/accountbook_user_identities?user_id=in.(${memberIds.slice(0, 100).join(",")})&select=user_id,provider`, { method: "GET" }).catch(() => null) : [],
    memberCodesForUsersV229121(env, memberIds),
  ]);
  const providers = new Map();
  for (const row of safeArray(identityRows)) {
    const uid = String(row?.user_id || "");
    if (!providers.has(uid)) providers.set(uid, new Set());
    providers.get(uid).add(String(row?.provider || ""));
  }
  const labels = memberNameMap(memberList);
  const hidField = `<input type="hidden" name="household_id" value="${escapeHtml(id)}"/>`;
  const back = `/admin/households/${encodeURIComponent(id)}`;
  const returnField = `<input type="hidden" name="return_to" value="${escapeHtml(back)}"/>`;
  const roleOption = (value, current) => `<option value="${value}"${value === current ? " selected" : ""}>${escapeHtml(userHouseholdRoleLabel(value))}</option>`;
  const memberRows = memberList.map((m) => {
    const uid = String(m.user_id || "");
    const role = String(m.role || "member");
    const label = labels[uid] || m.nickname || "구성원";
    const base = String(m.base_nickname || "");
    const kinds = adminConsoleAccountKindsV229154(m.kakao_user_key, providers.get(uid) || new Set(), kind);
    let actions = "";
    if (role === "owner") {
      actions = `<span class="adcMuted">소유자는 아래 ‘소유자 바꾸기’ 로</span>`;
    } else if (role === "pending") {
      actions = `<form method="post" action="/admin/households/member-role">${hidField}${returnField}<input type="hidden" name="user_id" value="${escapeHtml(uid)}"/><input type="hidden" name="role" value="member"/><button class="adcBtn small primary" type="submit">승인</button></form>`
        + `<form method="post" action="/admin/households/remove-member">${hidField}${returnField}<input type="hidden" name="user_id" value="${escapeHtml(uid)}"/><button class="adcBtn small" type="submit">거절</button></form>`;
    } else {
      actions = `<form method="post" action="/admin/households/member-role">${hidField}${returnField}<input type="hidden" name="user_id" value="${escapeHtml(uid)}"/><label class="adcSr" for="adcRole-${escapeHtml(uid)}">${escapeHtml(label)} 역할</label><select id="adcRole-${escapeHtml(uid)}" name="role">${["admin", "member", "viewer", "blocked"].map((value) => roleOption(value, role)).join("")}</select><button class="adcBtn small" type="submit">역할 저장</button></form>`
        + `<form method="post" action="/admin/households/remove-member">${hidField}${returnField}<input type="hidden" name="user_id" value="${escapeHtml(uid)}"/><button class="adcBtn small" type="submit">내보내기</button></form>`;
    }
    return `<tr${role === "owner" ? ' class="adcOwner"' : ""}><td class="adcMainCell" data-label="이름"><a href="/admin/users/${encodeURIComponent(uid)}">${escapeHtml(label)}</a>${base && base !== label ? ` <span class="adcMuted">(저장 이름 ${escapeHtml(base)})</span>` : ""}<br/><span class="adcMono">${escapeHtml(adminConsoleShortIdV229154(uid))}</span></td>`
      + `<td data-label="역할"><span class="adcBadge role">${escapeHtml(userHouseholdRoleLabel(role))}</span></td><td data-label="계정">${escapeHtml(kinds.join(" · "))}</td>`
      + `<td data-label="회원 번호"><span class="adcMono">${escapeHtml(codes.get(uid) || "-")}</span></td><td data-label="참여일">${escapeHtml(adminConsoleKstV229154(m.created_at, false)) || "-"}</td>`
      + `<td data-label="처리"><div class="adcRowForms">${actions}</div></td></tr>`;
  }).join("");
  const ownerCandidates = memberList.filter((m) => ["admin", "member", "viewer"].includes(String(m.role || "")))
    .sort((a, b) => adminConsoleRoleSortV229154(String(a.role), String(b.role)));
  const owners = memberList.filter((m) => String(m.role || "") === "owner");
  const ownerNames = owners.map((m) => labels[m.user_id] || m.nickname || "소유자").join(", ");
  const lastRecord = safeArray(lastTx)[0];
  const facts = [
    ["종류", `${adminConsoleKindBadgeV229154(kind)}`],
    ["id", `<span class="adcMono" id="adcFullId">${escapeHtml(id)}</span> <button class="adcBtn small" type="button" data-adc-copy="${escapeHtml(id)}">id 복사</button> <span class="adcMuted" id="adcCopyStatus" aria-live="polite"></span>`],
    ["만든 날", escapeHtml(adminConsoleKstV229154(household.created_at)) || "-"],
    ["초대코드", household.invite_code ? `<span class="adcMono">${escapeHtml(household.invite_code)}</span>` : "-"],
    ["이어진 단톡방", roomLinks === null ? "읽지 못함" : `${roomLinks}곳`],
    ["기록", txCount === null ? "셀 수 없음" : `${Number(txCount).toLocaleString("ko-KR")}건`],
    ["마지막 기록", lastRecord ? `${escapeHtml(adminConsoleKstV229154(lastRecord.created_at))} 저장 <span class="adcMuted">(쓴 날 ${escapeHtml(String(lastRecord.transaction_date || "-"))})</span>` : "없음"],
    ["소유자", owners.length ? `${escapeHtml(ownerNames)}${owners.length > 1 ? ` <span class="adcBadge role">소유자 ${owners.length}명 — 한 명으로 정리하세요</span>` : ""}` : `<span class="adcBadge role">소유자 없음</span>`],
  ];
  const factsHtml = `<dl class="adcFacts">${facts.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${v}</dd>`).join("")}</dl>`;
  const ownerForm = ownerCandidates.length
    ? `<form method="post" action="/admin/households/owner" class="adcInline">${hidField}<label class="adcSr" for="adcOwnerTarget">새 소유자</label><select id="adcOwnerTarget" name="user_id">${ownerCandidates.map((m) => `<option value="${escapeHtml(m.user_id)}">${escapeHtml(labels[m.user_id] || m.nickname || "구성원")} · ${escapeHtml(userHouseholdRoleLabel(m.role))}${codes.get(String(m.user_id)) ? ` · ${escapeHtml(codes.get(String(m.user_id)))}` : ""}</option>`).join("")}</select><button class="adcBtn primary" type="submit">소유자 바꾸기</button></form>`
    : `<p class="adcMuted">고를 참여자가 없어요. 아래 ‘회원 번호로 사람 넣기’ 에서 소유자로 넣을 수 있어요.</p>`;
  const body = `<section class="adcPanel">${factsHtml}<p class="adcInline" style="margin:14px 0 0"><a class="adcBtn" href="/admin/households/backup.csv?household_id=${encodeURIComponent(id)}">기록 CSV 받기</a><a class="adcBtn" href="/admin/export/json?household_id=${encodeURIComponent(id)}&amp;range=all">전체 백업(JSON) 받기</a><a class="adcBtn" href="/?legacy=1&amp;tab=transactions&amp;household_id=${encodeURIComponent(id)}">기록 관리</a></p></section>`
    + `<section class="adcPanel"><h2>참여자 ${memberList.length}명</h2>${memberList.length ? `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>이름</th><th>역할</th><th>계정</th><th>회원 번호</th><th>참여일</th><th>처리</th></tr></thead><tbody>${memberRows}</tbody></table></div>` : `<p class="adcMuted">참여자가 없어요.</p>`}${memberIds.length > 100 ? `<p class="adcMuted">로그인 수단은 앞 100명만 읽었어요.</p>` : ""}</section>`
    + `<div class="adcGrid"><section class="adcPanel"><h2>소유자 바꾸기</h2><p class="adcMuted">소유자는 늘 한 명이에요. 지금 소유자는 관리자가 돼요.</p>${ownerForm}</section>`
    + `<section class="adcPanel"><h2>회원 번호로 사람 넣기</h2><p class="adcMuted">같은 사람의 다른 계정(1:1 채팅·웹)으로 넘길 때 그 계정의 회원 번호를 받아 넣으세요.</p><form method="post" action="/admin/households/add-member" class="adcInline">${hidField}<label class="adcSr" for="adcAddCode">회원 번호</label><input id="adcAddCode" type="text" name="member_code" placeholder="MB-XXXX-XXXX" autocomplete="off" spellcheck="false" required/><label class="adcSr" for="adcAddRole">역할</label><select id="adcAddRole" name="role"><option value="member">구성원</option><option value="admin">관리자</option><option value="owner">소유자</option></select><button class="adcBtn primary" type="submit">넣기</button></form></section>`
    + `<section class="adcPanel"><h2>이름 바꾸기</h2><form method="post" action="/admin/households/rename" class="adcInline">${hidField}<label class="adcSr" for="adcRename">새 이름</label><input id="adcRename" type="text" name="name" value="${escapeHtml(household.name || "")}" maxlength="80" required/><button class="adcBtn" type="submit">이름 저장</button></form></section></div>`
    + `<section class="adcPanel"><h2>처리 기록</h2>${adminConsoleLogTableV229154(logs)}</section>`
    + `<section class="adcPanel danger"><h2>영구 삭제</h2><p class="adcMuted">기록·참여자·단톡방 연결이 모두 지워지고 되돌릴 수 없어요. 먼저 백업을 받아 두세요. ${String(household.name || "").trim() ? `지우려면 아래 칸에 가계부 이름(<b>${escapeHtml(String(household.name).trim())}</b>)을 그대로 적으세요.` : "이름이 없는 가계부예요. 지우려면 아래 칸에 ‘삭제’ 를 적으세요."}</p><form method="post" action="/admin/households/delete" class="adcInline">${hidField}<label class="adcSr" for="adcDeleteName">가계부 이름</label><input id="adcDeleteName" type="text" name="confirm_name" placeholder="가계부 이름" autocomplete="off" required/><button class="adcBtn danger" type="submit">영구 삭제</button></form></section>`;
  return htmlResponse(adminConsolePageV229154({ title: household.name || "이름 없는 가계부", active: "households", householdId: id, url, lead: `<a href="/admin/households">가계부 목록</a> · 만든 날 ${escapeHtml(adminConsoleKstV229154(household.created_at, false)) || "-"}`, body, extraScript: ADMIN_CONSOLE_COPY_SCRIPT_V229154 }));
}

// 관리자용 기록 CSV — 사용자 백업 CSV(/my/backup.csv?range=all)와 같은 읽기·같은 열이다. 4만 건을 넘거나 읽는 사이 바뀌면 파일을 만들지 않는다.
async function handleAdminHouseholdCsvV229154(request, env, url) {
  const id = String(url.searchParams.get("household_id") || "").trim();
  const back = (code) => redirectResponse(`/admin/households/${encodeURIComponent(id)}?err=${code}`);
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(id)) return redirectResponse("/admin/households?err=admin_household_not_found");
  let household;
  let members;
  let rawRows;
  try {
    const rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(id)}&select=id,name&limit=1`, { method: "GET" });
    household = safeArray(rows)[0];
    if (!household?.id) return redirectResponse("/admin/households?err=admin_household_not_found");
    members = await fetchHouseholdMembers(env, id);
    rawRows = await fetchAdminRowsRange(env, { householdId: id, start: "2000-01-01", end: "2100-01-01", type: "all", limit: 40000, stable: true });
  } catch (err) {
    if (isRowsChangedDuringReadError(err)) return back("backup_rows_changed");
    if (isRowLimitExceededError(err)) return back("backup_too_large");
    if (!ADMIN_CONSOLE_UUID_RE_V229154.test(id)) return redirectResponse("/admin/households?err=admin_household_not_found");
    rememberOpsEvent({ kind: "admin_console_csv_failed", severity: "warn", path: "/admin/households/backup.csv", method: "GET", detail: safeError(err) });
    return back("admin_action_failed");
  }
  const csv = buildReadableTransactionsCsv(attachSpenderNames(rawRows, members));
  return csvResponse(csv, `accountbook_all_${String(household.name || "backup").replace(/[^\w가-힣-]+/g, "_")}_${adminConsoleShortIdV229154(id)}.csv`);
}

async function handleAdminUserListV229154(request, env, url) {
  const page = Math.min(1000, Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1)) || 1));
  const offset = (page - 1) * ADMIN_CONSOLE_PAGE_SIZE_V229154;
  let rows;
  let total;
  try {
    [rows, total] = await Promise.all([
      supabase(env, `/rest/v1/users?select=id,nickname,kakao_user_key,created_at&order=created_at.desc,id.desc&limit=${ADMIN_CONSOLE_PAGE_SIZE_V229154 + 1}&offset=${offset}`, { method: "GET" }),
      adminConsoleCountV229154(env, "/rest/v1/users?select=id&limit=1"),
    ]);
  } catch (err) {
    return adminConsoleErrorPageV229154(url, "사용자", "사용자 목록을 읽지 못했어요. 잠시 뒤 다시 열어 주세요.", 503, "users");
  }
  const all = safeArray(rows);
  const list = all.slice(0, ADMIN_CONSOLE_PAGE_SIZE_V229154);
  const codes = await memberCodesForUsersV229121(env, list.map((u) => u.id));
  const end = offset + list.length;
  const pager = `<div class="adcPager"><span class="adcMuted">${Number.isFinite(total) ? `전체 ${total.toLocaleString("ko-KR")}명 중 ` : ""}${list.length ? offset + 1 : 0}–${end}</span><span class="adcInline">${page > 1 ? `<a class="adcBtn" href="/admin/users${page - 1 > 1 ? `?page=${page - 1}` : ""}">이전 쪽</a>` : ""}${all.length > ADMIN_CONSOLE_PAGE_SIZE_V229154 ? `<a class="adcBtn" href="/admin/users?page=${page + 1}">다음 쪽</a>` : ""}</span></div>`;
  const body = `<section class="adcPanel"><form class="adcFilters" method="get" action="/admin/find"><label>회원 번호·이름·로그인 이름<input type="search" name="q" placeholder="MB-XXXX-XXXX"/></label><button class="adcBtn primary" type="submit">찾기</button></form></section>`
    + `<section class="adcPanel"><h2>최근 가입</h2>${adminConsoleUserTableV229154(list, codes)}${pager}</section>`;
  return htmlResponse(adminConsolePageV229154({ title: "사용자·회원 번호", active: "users", url, lead: "회원 번호(MB-XXXX-XXXX)는 사용자가 ‘내 계정·보안’ 화면에서 보고 알려 주는 번호예요.", body }));
}

async function handleAdminUserDetailV229154(request, env, url, rawId = "") {
  let id = String(rawId || "").trim();
  // 회원 번호로 연 주소(/admin/users/MB-XXXX-XXXX)는 그 사람의 id 주소로 보낸다.
  if (/^MB[-\s]?[0-9A-Za-z]{4}[-\s]?[0-9A-Za-z]{4}$/i.test(id)) {
    const code = normalizeMemberCodeV229121(id);
    const found = code ? await lookupMemberCodeV229121(env, code, { remember: false }) : { userId: "", available: true };
    if (found.userId) return redirectResponse(`/admin/users/${encodeURIComponent(found.userId)}`);
    const reason = !code ? "member_code_invalid" : !found.available ? "member_code_unavailable" : found.scanFailed ? "member_code_lookup_failed" : "admin_member_code_not_found";
    return adminConsoleErrorPageV229154(url, "사용자", ADMIN_CONSOLE_MESSAGES_V229154[reason], 404, "users");
  }
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(id)) return adminConsoleErrorPageV229154(url, "사용자", "그 사용자를 찾지 못했어요.", 404, "users");
  if (ADMIN_CONSOLE_UUID_RE_V229154.test(id)) id = id.toLowerCase();
  let user;
  let identities;
  let memberships;
  let households = [];
  try {
    const rows = await supabase(env, `/rest/v1/users?id=eq.${encodeURIComponent(id)}&select=id,nickname,kakao_user_key,created_at&limit=1`, { method: "GET" });
    user = safeArray(rows)[0];
    if (!user?.id) return adminConsoleErrorPageV229154(url, "사용자", "그 사용자를 찾지 못했어요.", 404, "users");
    [identities, memberships] = await Promise.all([
      supabase(env, `/rest/v1/accountbook_user_identities?user_id=eq.${encodeURIComponent(id)}&select=provider,provider_subject`, { method: "GET" }).catch(() => null),
      supabase(env, `/rest/v1/household_members?user_id=eq.${encodeURIComponent(id)}&select=household_id,role,created_at&order=created_at.desc&limit=200`, { method: "GET" }),
    ]);
    const ids = [...new Set(safeArray(memberships).map((m) => String(m?.household_id || "")).filter((hid) => ADMIN_CONSOLE_ID_RE_V229154.test(hid)))];
    households = ids.length ? await fetchRowsByPlainIds(env, "households", ids, "id,name,invite_code,created_at") : [];
  } catch (err) {
    if (!ADMIN_CONSOLE_UUID_RE_V229154.test(id)) return adminConsoleErrorPageV229154(url, "사용자", "그 사용자를 찾지 못했어요.", 404, "users");
    rememberOpsEvent({ kind: "admin_console_user_failed", severity: "warn", path: "/admin/users", method: "GET", detail: safeError(err) });
    return adminConsoleErrorPageV229154(url, "사용자", "사용자를 읽지 못했어요. 잠시 뒤 다시 열어 주세요.", 503, "users");
  }
  const codes = await memberCodesForUsersV229121(env, [id]);
  const key = String(user.kakao_user_key || "");
  const providerList = safeArray(identities);
  const logins = [];
  if (key.startsWith("kakao_login:") || providerList.some((row) => row?.provider === "kakao")) logins.push("카카오 로그인");
  for (const row of providerList.filter((item) => item?.provider === "local")) logins.push(`비밀번호(로그인 이름 ${escapeHtml(String(row.provider_subject || ""))})`);
  const mergedInto = key.startsWith("merged:") ? key.slice("merged:".length) : "";
  const keyText = !key ? "-" : /^(?:kakao_login|local_web|app_user|plusfriend|merged):/.test(key) ? escapeHtml(identityTypeLabel(key)) : `카톡 채팅 키 <span class="adcMono">${escapeHtml(maskKey(key))}</span>`;
  const byId = new Map(safeArray(households).map((h) => [String(h.id || ""), h]));
  const rows = safeArray(memberships).map((m) => {
    const hid = String(m?.household_id || "");
    const h = byId.get(hid);
    if (!h) return "";
    return `<tr><td class="adcMainCell" data-label="가계부"><a href="/admin/households/${encodeURIComponent(hid)}">${escapeHtml(h.name || "이름 없음")}</a>${adminConsoleKindBadgeV229154(adminConsoleHouseholdKindV229154(h))}<br/><span class="adcMono">${escapeHtml(adminConsoleShortIdV229154(hid))}</span></td>`
      + `<td data-label="역할"><span class="adcBadge role">${escapeHtml(userHouseholdRoleLabel(String(m.role || "")))}</span></td><td data-label="참여일">${escapeHtml(adminConsoleKstV229154(m.created_at, false)) || "-"}</td><td data-label="만든 날">${escapeHtml(adminConsoleKstV229154(h.created_at, false)) || "-"}</td></tr>`;
  }).join("");
  const facts = [
    ["회원 번호", `<span class="adcMono">${escapeHtml(codes.get(id) || "계산할 수 없음")}</span>`],
    ["id", `<span class="adcMono" id="adcFullId">${escapeHtml(id)}</span> <button class="adcBtn small" type="button" data-adc-copy="${escapeHtml(id)}">id 복사</button> <span class="adcMuted" id="adcCopyStatus" aria-live="polite"></span>`],
    ["가입", escapeHtml(adminConsoleKstV229154(user.created_at)) || "-"],
    ["계정", keyText],
    ["로그인 수단", logins.length ? logins.join(" · ") : identities === null ? "읽지 못함" : "없음(채팅만)"],
  ];
  if (mergedInto && ADMIN_CONSOLE_ID_RE_V229154.test(mergedInto)) facts.push(["통합된 곳", `<a class="adcMono" href="/admin/users/${encodeURIComponent(mergedInto)}">${escapeHtml(mergedInto)}</a>`]);
  const body = `<section class="adcPanel"><dl class="adcFacts">${facts.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${v}</dd>`).join("")}</dl></section>`
    + `<section class="adcPanel"><h2>참여한 가계부 ${safeArray(memberships).length}곳</h2>${rows ? `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>가계부</th><th>역할</th><th>참여일</th><th>만든 날</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="adcMuted">참여한 가계부가 없어요.</p>`}</section>`;
  return htmlResponse(adminConsolePageV229154({ title: user.nickname || "이름 없는 사용자", active: "users", url, lead: `<a href="/admin/users">사용자 목록</a>`, body, extraScript: ADMIN_CONSOLE_COPY_SCRIPT_V229154 }));
}

// 쓰기 전 확인용 역할 읽기 — 실패를 빈 목록으로 보지 않는다(권한 작업).
async function adminConsoleMemberRowsV229154(env, householdId) {
  const rows = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&select=user_id,role`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("admin_member_rows_invalid");
  return rows.map((row) => ({ user_id: String(row?.user_id || ""), role: String(row?.role || "") })).filter((row) => row.user_id);
}

async function adminConsolePatchRoleV229154(env, householdId, userId, condition, role) {
  const rows = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=eq.${encodeURIComponent(userId)}${condition}&select=user_id,role`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ role }),
  });
  return Array.isArray(rows) && rows.length >= 1 && rows.every((row) => String(row?.user_id || "") === userId && String(row?.role || "") === role);
}

function adminConsoleOwnerIdsV229154(rows = []) {
  return [...new Set(rows.filter((row) => row.role === "owner").map((row) => row.user_id))];
}

// 소유자 옮기기(잠금 안): 새 소유자를 먼저 올리고(조건부 — 그 사이 역할이 바뀌었으면 안 바뀐다) 다른 소유자를 관리자로 내린 뒤 다시 읽어
// 소유자가 정확히 그 한 명인지 본다. 반대 순서(먼저 내림)는 실패 때 소유자 없는 가계부를 남겨 쓰지 않는다(handleMyOwnerTransfer 와 같은 순서).
async function adminConsoleOwnerStepsV229154(env, householdId, targetId, rows, assertFresh) {
  const targetRole = bestRoleFromRows(rows.filter((row) => row.user_id === targetId));
  if (!["owner", "admin", "member", "viewer"].includes(targetRole)) return { code: "admin_owner_target_invalid" };
  const others = adminConsoleOwnerIdsV229154(rows).filter((uid) => uid !== targetId);
  if (targetRole === "owner" && !others.length) return { code: "admin_owner_same" };
  assertFresh();
  if (targetRole !== "owner") {
    await markKakaoChatFirstHistory(env, targetId);
    assertFresh();
    if (!(await adminConsolePatchRoleV229154(env, householdId, targetId, `&role=eq.${encodeURIComponent(targetRole)}`, "owner"))) throw new Error("admin_owner_promote_not_applied");
  }
  for (const uid of others) {
    assertFresh();
    let demoted = false;
    try { demoted = await adminConsolePatchRoleV229154(env, householdId, uid, "&role=eq.owner", "admin"); } catch (err) { demoted = false; }
    if (!demoted) {
      rememberOpsEvent({ kind: "owner_transfer_partial", severity: "error", path: "/admin/households/owner", method: "POST", detail: "admin_demote_not_applied" });
      return { code: "owner_transfer_partial" };
    }
  }
  const after = await adminConsoleMemberRowsV229154(env, householdId);
  const finalOwners = adminConsoleOwnerIdsV229154(after);
  if (finalOwners.length !== 1 || finalOwners[0] !== targetId) return { code: "owner_transfer_partial" };
  return { code: "owner_changed" };
}

// 가계부 잠금 + 관련 사람(새 소유자·지금 소유자들·넣을 사람)의 계정 잠금 안에서 일한다. 잠금 밖에서 읽은 소유자가 잠금 안에서 달라졌으면 다시 하게 한다.
async function adminConsoleLockedV229154(env, householdId, userIds, task) {
  const before = await adminConsoleMemberRowsV229154(env, householdId);
  const lockIds = [...new Set([...userIds, ...adminConsoleOwnerIdsV229154(before)].filter(Boolean))].sort();
  return withKakaoUserLifecycleLease(env, lockIds, async ({ assertFresh: lifecycleFresh }) => withHouseholdDatabaseLease(env, householdId, async ({ assertFresh: householdFresh }) => {
    const assertFresh = () => { lifecycleFresh(); householdFresh(); };
    const rows = await adminConsoleMemberRowsV229154(env, householdId);
    if (adminConsoleOwnerIdsV229154(rows).some((uid) => !lockIds.includes(uid))) return { code: "admin_owner_retry" };
    return task({ rows, assertFresh });
  }));
}

function adminConsoleErrorCodeV229154(err) {
  if (isUncertainStorageWrite(err)) return "db_write_unknown";
  if (isHouseholdRoleCheckFailure(err)) return "household_role_check_failed";
  if (/lease|busy|claim/i.test(String(err?.code || err?.message || ""))) return "admin_busy";
  return "admin_action_failed";
}

async function adminConsoleFormV229154(request) {
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  return { form, householdId, valid: ADMIN_CONSOLE_ID_RE_V229154.test(householdId) };
}

function adminConsoleBackV229154(householdId, query) {
  return redirectResponse(`/admin/households/${encodeURIComponent(householdId)}?${query}`);
}

async function handleAdminHouseholdRenameV229154(request, env) {
  const { form, householdId, valid } = await adminConsoleFormV229154(request);
  if (!valid) return redirectResponse("/admin/households?err=admin_household_not_found");
  const name = String(form.get("name") || "").trim().slice(0, 80);
  if (!name) return adminConsoleBackV229154(householdId, "err=admin_name_required");
  try {
    const rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(householdId)}&select=id,name`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ name }) });
    if (!safeArray(rows).length) return redirectResponse("/admin/households?err=admin_household_not_found");
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_rename_failed", severity: "warn", path: "/admin/households/rename", method: "POST", detail: safeError(err) });
    return adminConsoleBackV229154(householdId, `err=${isUncertainStorageWrite(err) ? "db_write_unknown" : "household_update_failed"}`);
  }
  await adminConsoleLogV229154(env, householdId, { action: "rename" });
  return adminConsoleBackV229154(householdId, "msg=renamed");
}

async function handleAdminHouseholdOwnerV229154(request, env) {
  const { form, householdId, valid } = await adminConsoleFormV229154(request);
  if (!valid) return redirectResponse("/admin/households?err=admin_household_not_found");
  const targetId = String(form.get("user_id") || "").trim();
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(targetId)) return adminConsoleBackV229154(householdId, "err=admin_owner_target_invalid");
  let outcome;
  try {
    outcome = await adminConsoleLockedV229154(env, householdId, [targetId], ({ rows, assertFresh }) => adminConsoleOwnerStepsV229154(env, householdId, targetId, rows, assertFresh));
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_owner_failed", severity: "warn", path: "/admin/households/owner", method: "POST", detail: safeError(err) });
    return adminConsoleBackV229154(householdId, `err=${adminConsoleErrorCodeV229154(err)}`);
  }
  if (outcome.code !== "owner_changed") return adminConsoleBackV229154(householdId, `err=${outcome.code}`);
  await adminConsoleLogV229154(env, householdId, { action: "owner", target: targetId, role: "owner" });
  return adminConsoleBackV229154(householdId, "msg=owner_changed");
}

// 회원 번호로 사람 넣기: 오픈채팅·단톡방 가계부를 같은 사람의 1:1·웹 계정으로 넘기는 문의용. 없으면 넣고(소유자면 관리자로 넣은 뒤 소유자 옮기기),
// 승인 대기면 그 역할로 올리고, 이미 있으면 역할만 맞춘다. 차단된 사람·통합된 이전 계정은 넣지 않는다.
async function handleAdminHouseholdAddMemberV229154(request, env) {
  const { form, householdId, valid } = await adminConsoleFormV229154(request);
  if (!valid) return redirectResponse("/admin/households?err=admin_household_not_found");
  const role = String(form.get("role") || "member").trim();
  if (!["member", "admin", "owner"].includes(role)) return adminConsoleBackV229154(householdId, "err=admin_role_invalid");
  const code = normalizeMemberCodeV229121(String(form.get("member_code") || ""));
  if (!code) return adminConsoleBackV229154(householdId, "err=member_code_invalid");
  let userId = "";
  try {
    const found = await lookupMemberCodeV229121(env, code, { remember: false });
    if (!found.available) return adminConsoleBackV229154(householdId, "err=member_code_unavailable");
    if (found.scanFailed) return adminConsoleBackV229154(householdId, "err=member_code_lookup_failed");
    userId = String(found.userId || "");
    if (!userId) return adminConsoleBackV229154(householdId, "err=admin_member_code_not_found");
    const [users, households] = await Promise.all([
      supabase(env, `/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=id,kakao_user_key&limit=1`, { method: "GET" }),
      supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(householdId)}&select=id&limit=1`, { method: "GET" }),
    ]);
    const user = safeArray(users)[0];
    if (!user?.id) return adminConsoleBackV229154(householdId, "err=admin_member_code_not_found");
    if (String(user.kakao_user_key || "").startsWith("merged:")) return adminConsoleBackV229154(householdId, "err=admin_member_merged");
    if (!safeArray(households).length) return redirectResponse("/admin/households?err=admin_household_not_found");
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_add_lookup_failed", severity: "warn", path: "/admin/households/add-member", method: "POST", detail: safeError(err) });
    return adminConsoleBackV229154(householdId, "err=member_code_lookup_failed");
  }
  let outcome;
  try {
    outcome = await adminConsoleLockedV229154(env, householdId, [userId], async ({ rows, assertFresh }) => {
      const existing = bestRoleFromRows(rows.filter((row) => row.user_id === userId));
      if (existing === "blocked") return { code: "admin_member_blocked" };
      if (existing === "owner" && role !== "owner") return { code: "admin_member_is_owner" };
      let current = rows;
      if (!existing) {
        assertFresh();
        await markKakaoChatFirstHistory(env, userId);
        assertFresh();
        await supabase(env, "/rest/v1/household_members?on_conflict=household_id,user_id", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({ household_id: householdId, user_id: userId, role: role === "owner" ? "admin" : role }),
        });
        current = await adminConsoleMemberRowsV229154(env, householdId);
        if (!current.some((row) => row.user_id === userId)) throw new Error("admin_member_insert_not_applied");
      } else if (role !== "owner" && existing !== role) {
        assertFresh();
        await markKakaoChatFirstHistory(env, userId);
        assertFresh();
        if (!(await adminConsolePatchRoleV229154(env, householdId, userId, `&role=eq.${encodeURIComponent(existing)}`, role))) throw new Error("admin_member_role_not_applied");
      } else if (role !== "owner") {
        return { code: "admin_member_exists" };
      }
      if (role === "owner") {
        if (existing === "pending") {
          assertFresh();
          if (!(await adminConsolePatchRoleV229154(env, householdId, userId, "&role=eq.pending", "admin"))) throw new Error("admin_member_role_not_applied");
          current = await adminConsoleMemberRowsV229154(env, householdId);
        }
        const moved = await adminConsoleOwnerStepsV229154(env, householdId, userId, current, assertFresh);
        if (moved.code !== "owner_changed" && !(moved.code === "admin_owner_same" && existing === "owner")) return moved;
        if (moved.code === "admin_owner_same") return { code: "admin_member_exists" };
      }
      return { code: "member_added" };
    });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_add_failed", severity: "warn", path: "/admin/households/add-member", method: "POST", detail: safeError(err) });
    return adminConsoleBackV229154(householdId, `err=${adminConsoleErrorCodeV229154(err)}`);
  }
  if (outcome.code !== "member_added") return adminConsoleBackV229154(householdId, `${outcome.code === "admin_member_exists" ? "msg" : "err"}=${outcome.code}`);
  await adminConsoleLogV229154(env, householdId, { action: "add", target: userId, role });
  return adminConsoleBackV229154(householdId, "msg=member_added");
}

// 역할 바꾸기·승인·내보내기는 예전 관리자 처리기(잠금·마지막 소유자 막기·뒷정리)를 그대로 쓴다. 이 화면으로 돌아오게 하고(return_to),
// 처리기가 ‘바꿨다·내보냈다’ 로 돌려보낸 때만 처리 기록을 남긴다. 소유자 역할은 여기서 바꾸지 않는다(‘소유자 바꾸기’ 로).
async function handleAdminHouseholdMemberProxyV229154(request, env, action) {
  const peek = await request.clone().formData();
  const householdId = String(peek.get("household_id") || "").trim();
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(householdId)) return redirectResponse("/admin/households?err=admin_household_not_found");
  const userId = String(peek.get("user_id") || "").trim();
  const role = String(peek.get("role") || "").trim().toLowerCase();
  if (action === "role" && role === "owner") return adminConsoleBackV229154(householdId, "err=admin_member_is_owner");
  const response = action === "role" ? await handleAdminMemberUpdate(request, env) : await handleAdminMemberRemove(request, env);
  const location = String(response.headers.get("location") || "");
  let done = false;
  try { done = new URL(location, "https://admin.local").searchParams.get("msg") === (action === "role" ? "member_updated" : "member_removed"); } catch (_) { done = false; }
  if (done) await adminConsoleLogV229154(env, householdId, { action, target: userId, ...(action === "role" ? { role } : {}) });
  return response;
}

// 영구 삭제: 가계부 이름을 그대로 적어야 지운다(예전 관리자 화면의 ‘삭제’ 입력은 그 화면에서만 받는다 — /admin/household/delete).
async function handleAdminHouseholdDeleteV229154(request, env) {
  const { form, householdId, valid } = await adminConsoleFormV229154(request);
  if (!valid) return redirectResponse("/admin/households?err=admin_household_not_found");
  const typed = String(form.get("confirm_name") || "").trim();
  let household;
  try {
    const rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(householdId)}&select=id,name&limit=1`, { method: "GET" });
    household = safeArray(rows)[0];
  } catch (err) {
    return adminConsoleBackV229154(householdId, "err=admin_action_failed");
  }
  if (!household?.id) return redirectResponse("/admin/households?err=admin_household_not_found");
  const expected = String(household.name || "").trim() || "삭제";
  if (!typed || typed !== expected) return adminConsoleBackV229154(householdId, "err=admin_delete_name_mismatch");
  try {
    await purgeHouseholdData(env, householdId);
  } catch (err) {
    rememberOpsEvent({ kind: "admin_household_delete_failed", severity: "error", path: "/admin/households/delete", method: "POST", detail: safeError(err) });
    const detail = String(err?.message || "");
    const code = /^(household_import_pending|household_import_busy)$/.test(detail) ? detail : detail === "household_purge_too_large" ? "household_delete_too_large" : isUncertainStorageWrite(err) ? "db_write_unknown" : "household_delete_failed";
    return adminConsoleBackV229154(householdId, `err=${code}`);
  }
  // 지운 가계부에는 처리 기록 줄을 새로 쓰지 않는다(삭제가 그 가계부의 기록 줄을 모두 지웠고 상세도 열리지 않는다). 운영 사건에만 남긴다.
  rememberOpsEvent({ kind: "admin_household_deleted", severity: "info", path: "/admin/households/delete", method: "POST", detail: "admin console delete" });
  return redirectResponse("/admin/households?msg=deleted");
}

// 라우터에서 부른다: 관리자 세션을 먼저 본다(사용자 세션이 함께 있어도 관리 화면이 열린다). 모르는 하위 주소는 null(아래 경로가 404 로).
async function routeAdminConsoleV229154(request, env, url) {
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
  const method = request.method;
  const isGet = method === "GET" || method === "HEAD";
  if (!isGet && method !== "POST") return null;
  const known = path === "/admin/find" || path === "/admin/households" || path === "/admin/users" || /^\/admin\/(?:households|users)\/[^/]+$/.test(path);
  if (!known) return null;
  if (!(await verifyAdminSession(request, env))) return isGet ? redirectResponse(adminLoginLocation(url)) : redirectResponse("/admin-view");
  if (isGet) {
    if (path === "/admin/find") return handleAdminFindV229154(request, env, url);
    if (path === "/admin/households") {
      const direct = String(url.searchParams.get("id") || url.searchParams.get("household_id") || "").trim();
      if (direct) return redirectResponse(`/admin/households/${encodeURIComponent(direct)}`);
      return handleAdminHouseholdListV229154(request, env, url);
    }
    if (path === "/admin/households/backup.csv") return handleAdminHouseholdCsvV229154(request, env, url);
    if (path === "/admin/users") {
      const direct = String(url.searchParams.get("id") || url.searchParams.get("user_id") || "").trim();
      if (direct) return redirectResponse(`/admin/users/${encodeURIComponent(direct)}`);
      return handleAdminUserListV229154(request, env, url);
    }
    let segment = "";
    try { segment = decodeURIComponent(path.slice(path.lastIndexOf("/") + 1)); } catch (_) { segment = ""; }
    if (path.startsWith("/admin/households/")) return handleAdminHouseholdDetailV229154(request, env, url, segment);
    return handleAdminUserDetailV229154(request, env, url, segment);
  }
  if (path === "/admin/households/rename") return handleAdminHouseholdRenameV229154(request, env);
  if (path === "/admin/households/owner") return handleAdminHouseholdOwnerV229154(request, env);
  if (path === "/admin/households/add-member") return handleAdminHouseholdAddMemberV229154(request, env);
  if (path === "/admin/households/member-role") return handleAdminHouseholdMemberProxyV229154(request, env, "role");
  if (path === "/admin/households/remove-member") return handleAdminHouseholdMemberProxyV229154(request, env, "remove");
  if (path === "/admin/households/delete") return handleAdminHouseholdDeleteV229154(request, env);
  return null;
}
// @build:exports-start
export { routeAdminConsoleV229154 };
// @build:exports-end
