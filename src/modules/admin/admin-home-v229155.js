// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { APP_VERSION } from "../public/site-config.js";
import { safeError } from "../runtime/leases.js";
import { safeArray } from "./backup-compare.js";
import { userHouseholdRoleLabel } from "./ops-diagnostics-pages.js";
import { supabase } from "../data/supabase-client.js";
import { qaFixedNowMs, validMonth } from "../nlu/date-payment.js";
import { escapeHtml } from "../domain/transactions-core.js";
import {
  ADMIN_CONSOLE_ID_RE_V229154, ADMIN_CONSOLE_KIND_LABELS_V229154, ADMIN_CONSOLE_LOG_LABELS_V229154,
  ADMIN_CONSOLE_LOG_PREFIX_V229154, adminConsoleCountV229154, adminConsoleHouseholdKindV229154,
  adminConsoleHouseholdTableV229154, adminConsoleKstDayStartIsoV229154, adminConsoleKstV229154,
  adminConsolePageMembersV229154, adminConsolePageV229154, adminConsoleShortIdV229154,
} from "./admin-console-v229154.js";
// @build:imports-end
// V22.9.155 관리 홈·기록 관리: 관리자 로그인 뒤 첫 화면(/?legacy=1·/admin-view, 가계부를 고르지 않음)이 모든 가계부를 합친 옛 ‘통합 가계부’ 였고,
// 가계부를 고르지 않은 옛 탭(기록 관리 등)은 모든 가계부의 기록을 한 표에 놓고 일괄 수정·빠른 기록까지 열었다(사용자 2026-12-04 “관리 홈이랑 기록 관리 개선해줘”).
// 이제 가계부를 고르지 않으면 관리 홈(자주 오는 문의·오늘 숫자·최근 가계부·최근 처리 기록·운영 링크) 또는 그 탭의 가계부 고르기를 V22.9.154 관리 화면 틀로 그린다.
// 가계부를 고른 옛 화면은 거르기 칸의 가계부 select(최근 200곳 넘는 목록) 대신 고른 가계부를 고정해 보이고(adminLedgerFixedHouseholdV229155),
// 기록 관리 탭의 빠른 기록·일괄 바꾸기 패널은 닫힌 접기로 둔다(admin/dashboard-page.js). DB 표·칸은 그대로다 — 처리 기록은 V22.9.154 가 쓰는 설정 표 줄
// (admin_log_v229154:<가계부 id>:<시각>-<임의>)을 넣은 시각(updated_at — 줄을 새로 넣기만 하므로 넣은 시각과 같다) 순으로 읽는다.

// 가계부를 고르지 않으면 고르기 화면을 그리는 옛 탭(허용 목록 — 찾기의 for 값도 이것만 받는다)과 그 화면 제목 = 옛 화면 탭 줄의 이름(renderTabs —
// 탭 줄에 없는 partners 는 그 절 제목).
const ADMIN_LEDGER_TABS_V229155 = {
  transactions: "기록 관리", calendar: "달력", analysis: "분석", cleanup: "정리",
  import: "파일", guide: "가이드", premium: "스마트", partners: "생활비 팁",
};
// Codex 처음 검토(P1): 가계부를 고르지 않고 연 백업·가져오기 이력·복구 화면은 가장 먼저 만든 가계부를 골라 그렸다 — 이 셋도 가계부 고르기를 먼저 그린다.
// 키 = 관리 메뉴의 쪽 이름(web/admin-console-nav-v229154.js), path = 그 화면 주소(가계부는 household_id 로 받는다).
// V22.9.156 Codex 처음 검토(P1): 카카오 저장 확인(/kakao-recent — 시스템 진단에서 여는 화면)도 가계부를 고른 뒤 그 가계부의 최근 카카오 기록만 보인다
// — 가계부 없이 열면 이 고르기다(예전에는 모든 가계부의 최근 카카오 기록을 한 표에 보였다). note = 고르기 화면 아래의 안내(없으면 파일 화면 안내).
const ADMIN_FILE_TARGETS_V229155 = {
  backup: { label: "백업", path: "/backup" },
  "import-history": { label: "가져오기 이력", path: "/backup/import-history" },
  rollback: { label: "복구", path: "/backup/rollback-candidates" },
  "kakao-recent": { label: "카카오 저장 확인", path: "/kakao-recent", note: "가계부를 고르면 그 가계부의 최근 카카오 저장 기록만 보여요." },
};
const ADMIN_HOME_RECENT_LIMIT_V229155 = 10;
const ADMIN_HOME_LOG_LIMIT_V229155 = 10;

// 관리 홈·가계부 고르기·고정 머리의 화면 안 style(새 1년 캐시 자산 없음). 관리 화면 틀(adcPageStyleV229154) 뒤에 붙는다.
const ADMIN_HOME_STYLE_V229155 = `<style id="adminHomeStyleV229155">`
  + `.adhFaq{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}`
  + `.adhCard{min-width:0;padding:12px 14px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc;box-sizing:border-box}`
  + `.adhCard h3{margin:0 0 6px;font-size:15px;color:#0f172a}`
  + `.adhSteps{margin:0 0 10px;padding:0 0 0 20px;color:#334155;font-size:14px;line-height:1.6}`
  + `.adhScript{margin:0 0 10px;padding:10px 12px;border:1px dashed #94a3b8;border-radius:10px;background:#fff;color:#0f172a;font-size:13.5px;line-height:1.65;white-space:pre-line;overflow-wrap:anywhere;-webkit-user-select:all;user-select:all}`
  + `.adhStats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}`
  + `.adhStat{padding:10px 12px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc}`
  + `.adhStat span{display:block;color:#475569;font-size:13px}`
  + `.adhStat b{display:block;margin-top:2px;font-size:22px;color:#0f172a}`
  + `.adhStat b.adhUnknown{font-size:15px;color:#b45309}`
  // 가계부 고르기의 찾기 칸은 사용자가 보낸 긴 주소를 붙여 넣는 칸이라 넓은 화면에서도 넓게(관리 틀은 좁은 화면에서만 칸을 늘린다).
  + `#adlChooserFind .adcFilters>label{flex:1 1 320px;max-width:560px}`
  + `</style>`;

// 가계부를 고른 옛 화면(/?legacy=1&household_id=…)의 고정 머리·접기 style. 옛 화면 CSS 뒤에 붙고 이 판의 이름표(adl*)만 꾸민다.
const ADMIN_LEDGER_STYLE_V229155 = `<style id="adminLedgerStyleV229155">`
  + `.adlCaption{display:block;font-size:12px;font-weight:900;color:#6f665c}`
  + `.adlFixed{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;min-height:40px;padding:7px 10px;border:1px solid #cbd5e1;border-radius:13px;background:#f8fafc;color:#0f172a;box-sizing:border-box;min-width:0}`
  + `.adlFixed .adlFixedName{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:800}`
  + `.adlFixed .adlBadge{display:inline-block;padding:1px 8px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;background:#f1f5f9;color:#334155}`
  + `.adlFixed .adlBadge.room{background:#dbeafe;color:#1e40af}.adlFixed .adlBadge.personal{background:#dcfce7;color:#166534}`
  + `.adlFixed .adlFixedId{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;color:#475569}`
  + `.adlFixed .adlFixedLinks{display:inline-flex;flex-wrap:wrap;gap:4px 12px}`
  + `.adlFixed .adlFixedLinks a{font-size:13px;font-weight:700;color:#1d4ed8;text-decoration:underline}`
  // 옛 화면 CSS 가 summary 의 펼침 표시(list-style)를 지우므로 접기 둘에는 ‘열기’·‘접기’ 표를 붙여 눌러 펼 수 있음을 보인다.
  + `.adlFold>summary{display:flex;align-items:center;justify-content:space-between;gap:10px;list-style:none;cursor:pointer;padding:8px 2px;font-weight:900;color:#0f172a}`
  + `.adlFold>summary::-webkit-details-marker{display:none}`
  + `.adlFold>summary::after{content:"열기";flex:none;padding:3px 10px;border:1px solid #bfdbfe;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:12px;font-weight:800}`
  + `.adlFold[open]>summary::after{content:"접기"}`
  + `.adlBulkFold{margin:10px 0;padding:2px 12px;border:1px solid #e2e8f0;border-radius:14px;background:#fff}`
  + `</style>`;

function adminLedgerTabV229155(value = "") {
  const key = String(value ?? "").trim();
  return Object.hasOwn(ADMIN_LEDGER_TABS_V229155, key) ? key : "";
}

// 알림 코드(msg·err)는 소문자·숫자·밑줄 꼴만 잇는다.
function adminChooserNoticeParamsV229155(params, extra = {}) {
  for (const key of ["msg", "err"]) {
    const value = String(extra?.[key] || "");
    if (/^[a-z0-9_]{1,60}$/.test(value)) params.set(key, value);
  }
}

// 옛 탭 주소. 가계부 id 가 없으면 그 탭의 가계부 고르기다. month 는 꼴이 맞을 때만 잇는다.
function adminLedgerTabHrefV229155(tab = "", householdId = "", month = "", extra = {}) {
  const params = new URLSearchParams();
  params.set("legacy", "1");
  params.set("tab", adminLedgerTabV229155(tab) || "transactions");
  if (householdId) params.set("household_id", String(householdId));
  if (validMonth(month)) params.set("month", String(month));
  adminChooserNoticeParamsV229155(params, extra);
  return `/?${params.toString()}`;
}

// 가계부 고르기가 받는 대상 = 옛 탭 여덟 + 파일 화면 셋(찾기의 for 값도 이것만 받는다).
function adminChooserTargetV229155(value = "") {
  const key = String(value ?? "").trim();
  return adminLedgerTabV229155(key) || (Object.hasOwn(ADMIN_FILE_TARGETS_V229155, key) ? key : "");
}

function adminChooserLabelV229155(target = "") {
  const key = adminChooserTargetV229155(target);
  if (!key) return "";
  return Object.hasOwn(ADMIN_FILE_TARGETS_V229155, key) ? ADMIN_FILE_TARGETS_V229155[key].label : ADMIN_LEDGER_TABS_V229155[key];
}

// 대상 화면 주소. 가계부 id 가 없으면 그 화면의 가계부 고르기다(옛 탭은 /?legacy=1&tab=…, 파일 화면은 그 주소 그대로).
function adminChooserHrefV229155(target = "", householdId = "", month = "", extra = {}) {
  const key = adminChooserTargetV229155(target);
  if (!key || !Object.hasOwn(ADMIN_FILE_TARGETS_V229155, key)) return adminLedgerTabHrefV229155(key || "transactions", householdId, month, extra);
  const params = new URLSearchParams();
  if (householdId) params.set("household_id", String(householdId));
  if (validMonth(month)) params.set("month", String(month));
  adminChooserNoticeParamsV229155(params, extra);
  const qs = params.toString();
  return qs ? `${ADMIN_FILE_TARGETS_V229155[key].path}?${qs}` : ADMIN_FILE_TARGETS_V229155[key].path;
}

// 가계부를 고르지 않은 /?legacy=1·/admin-view: 옛 탭이면 그 탭의 가계부 고르기, 아니면(탭 없음·overview·모르는 값) 관리 홈.
async function renderAdminLedgerLandingV229155(env, url) {
  const tab = adminLedgerTabV229155(url.searchParams.get("tab"));
  return tab ? renderAdminLedgerChooserV229155(env, url, tab) : renderAdminHomeV229155(env, url);
}

// 최근 만든 가계부(만든 시각 → 같은 시각이면 id 순, 새것부터)와 그 소유자·참여자 수. 못 읽으면 rows 가 null, 소유자·참여자를 못 읽으면 extra 가 null.
async function adminHomeRecentHouseholdsV229155(env, path) {
  let rows;
  try {
    rows = safeArray(await supabase(env, `/rest/v1/households?select=id,name,invite_code,created_at&order=created_at.desc,id.desc&limit=${ADMIN_HOME_RECENT_LIMIT_V229155}`, { method: "GET" })).slice(0, ADMIN_HOME_RECENT_LIMIT_V229155);
  } catch (err) {
    rememberOpsEvent({ kind: "admin_home_read_failed", severity: "warn", path, method: "GET", detail: safeError(err) });
    return { rows: null, extra: null };
  }
  let extra = null;
  try { extra = await adminConsolePageMembersV229154(env, rows); } catch (_) { extra = null; }
  return { rows, extra };
}

function adminHomeRecentTableV229155(recent, hrefOf = null) {
  if (recent.rows === null) return `<div class="adcNotice adcErr" role="alert">최근 가계부를 읽지 못했어요. 잠시 뒤 다시 열거나 위 찾기 칸으로 찾아 주세요.</div>`;
  const note = recent.extra === null && recent.rows.length ? `<div class="adcNotice adcErr" role="alert">소유자·참여자 수를 읽지 못했어요. 목록만 보여요.</div>` : "";
  const extra = { ...(recent.extra || {}), ...(hrefOf ? { hrefOf } : {}) };
  return `${note}${adminConsoleHouseholdTableV229154(recent.rows, extra)}`;
}

// 모든 가계부의 처리 기록 최근 10줄(넣은 시각 순, 새것부터). 키에서 가계부 id 를 떼어 낸다. 못 읽으면 null.
// Codex 처음 검토(P2): LIKE 의 밑줄(_)은 아무 한 글자라 비슷한 이름의 설정 줄도 걸렸다 — 밑줄은 글자 그대로(\_) 찾고, 키 꼴이 쓰는 쪽
// (admin_log_v229154:<가계부 id>:<시각 17자리>-<임의 8자리>, admin-console-v229154.js adminConsoleLogV229154)과 다른 줄은 그리지 않는다.
async function adminHomeReadLogsV229155(env) {
  const prefix = ADMIN_CONSOLE_LOG_PREFIX_V229154;
  try {
    const rows = await supabase(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent(`${prefix.replace(/_/g, "\\_")}*`)}&select=key,value,updated_at&order=updated_at.desc,key.desc&limit=${ADMIN_HOME_LOG_LIMIT_V229155}`, { method: "GET" });
    return safeArray(rows).slice(0, ADMIN_HOME_LOG_LIMIT_V229155).flatMap((row) => {
      const key = String(row?.key || "");
      const match = key.startsWith(prefix) ? /^([^:]+):(\d{17})-([0-9a-f]{8})$/.exec(key.slice(prefix.length)) : null;
      if (!match || !ADMIN_CONSOLE_ID_RE_V229154.test(match[1])) return [];
      let value = {};
      try { value = typeof row?.value === "string" ? JSON.parse(row.value) : (row?.value || {}); } catch (_) { value = {}; }
      if (!value || typeof value !== "object") value = {};
      return [{
        householdId: match[1],
        at: String(value.at || row?.updated_at || ""), action: String(value.action || ""),
        target: String(value.target || ""), role: String(value.role || ""),
      }];
    });
  } catch (_) {
    return null;
  }
}

function adminHomeLogTableV229155(logs) {
  if (logs === null) return `<div class="adcNotice adcErr" role="alert">처리 기록을 읽지 못했어요. 잠시 뒤 다시 열어 주세요.</div>`;
  if (!logs.length) return `<p class="adcMuted">아직 관리자가 한 일이 없어요.</p>`;
  const idLink = (base, id) => (ADMIN_CONSOLE_ID_RE_V229154.test(id)
    ? `<a class="adcMono" href="${base}${encodeURIComponent(id)}" title="${escapeHtml(id)}">${escapeHtml(adminConsoleShortIdV229154(id))}</a>` : "-");
  const rows = logs.map((log) => {
    const label = Object.hasOwn(ADMIN_CONSOLE_LOG_LABELS_V229154, log.action) ? ADMIN_CONSOLE_LOG_LABELS_V229154[log.action] : (log.action || "-");
    return `<tr><td data-label="시각">${escapeHtml(adminConsoleKstV229154(log.at)) || "-"}</td>`
      + `<td data-label="한 일">${escapeHtml(label)}${log.role ? ` <span class="adcBadge role">${escapeHtml(userHouseholdRoleLabel(log.role))}</span>` : ""}</td>`
      + `<td data-label="가계부">${idLink("/admin/households/", log.householdId)}</td><td data-label="대상">${idLink("/admin/users/", log.target)}</td></tr>`;
  }).join("");
  return `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>시각</th><th>한 일</th><th>가계부</th><th>대상</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// 사용자가 단톡방·오픈채팅방 가계부를 직접 지우거나 넘기려 할 때 보낼 말(사용자 화면·명령 이름 그대로 — auth/room-reauth.js·my/households-lifecycle.js·
// my/members-page.js·kakao/simple-commands.js isLinkCommand).
// Codex 처음 검토(P2): 영구 삭제·소유자 양도 단추는 그 가계부의 소유자에게만 보이고(관리자·구성원에게는 없다), 양도는 넘겨받을 사람(관리자·구성원)의
// 카드에서 본인 확인을 먼저 해야 ‘소유자 양도’ 단추가 열린다 — 첫 줄에 소유자 조건, 2·5번에 그 순서를 적는다.
// Codex 재검토(P2): 끝 줄은 소유자에게 요청하라는 말로 끝낸다 — 예전의 ‘가계부 주소를 보내 주시면 저희가 처리해 드려요’ 는 소유자가 아닌 사람에게도
// 지우기·넘기기를 해 주겠다고 약속했다(실제로는 소유자만 할 수 있는 일이다).
const ADMIN_HOME_SELF_SCRIPT_V229155 = [
  "가계부를 지우거나 소유자를 넘기는 일은 그 가계부의 소유자만 할 수 있어요. 소유자가 그 단톡방(오픈채팅방)에서 이렇게 해 주세요.",
  "1. 방에 ‘@말해가계부 웹가계부’ 를 보내고, 답에 나온 [웹 가계부 열기] 를 눌러요.",
  "2. 지우려면 ‘설정 → 가계부 전환·추가’ 에서 그 가계부의 관리를 열고 맨 아래 ‘가계부 영구 삭제’ 로 가요. 소유자를 넘기려면 ‘함께 → 참여자·초대’ 에서 넘겨받을 사람(관리자나 구성원)의 카드로 가요.",
  "3. 그곳의 ‘카카오톡에서 본인 확인’ 을 누르면 6자리 번호가 나와요.",
  "4. 같은 방에 ‘@말해가계부 본인확인 123456’ 처럼 받은 번호를 보내요. 오픈채팅방 계정은 1:1 채팅 계정과 달라서, 오픈채팅방에서만 기록했다면 그 오픈채팅방에서 보내야 해요.",
  "5. 웹 화면으로 돌아와 [보냈어요 — 확인] 을 누르고, 5분 안에 가계부 이름을 그대로 적어 삭제하거나 그 카드의 ‘소유자 양도’ 를 눌러요.",
  "소유자가 아니면 이 단추들이 보이지 않아요. 가계부 소유자에게 요청해 주세요.",
].join("\n");

function adminHomeFaqHtmlV229155() {
  const card = (id, title, steps, links, extra = "") => `<section class="adhCard" id="${id}"><h3>${escapeHtml(title)}</h3>`
    + `<ol class="adhSteps">${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>${extra}`
    + `<p class="adcInline">${links.map(([href, label]) => `<a class="adcBtn small" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`).join("")}</p></section>`;
  return `<div class="adhFaq">`
    + card("adhFaqDelete", "가계부를 지워 주세요", [
      "사용자가 보낸 주소나 회원 번호를 맨 위 찾기 칸에 그대로 넣어요.",
      "가계부 상세에서 이름·종류·소유자·참여자를 확인해요.",
      "‘기록 CSV 받기’ 나 ‘전체 백업(JSON) 받기’ 로 기록을 먼저 받아 둬요.",
      "맨 아래 ‘영구 삭제’ 에 가계부 이름을 그대로 적고 지워요(이름이 없으면 id 앞 8자리).",
    ], [["/admin/find", "찾기"], ["/admin/households", "최근 가계부"]])
    + card("adhFaqOwner", "소유자를 바꿔 주세요", [
      "찾기로 가계부 상세를 열어요.",
      // Codex 재검토(P2): 상세의 고르기 목록(admin-console-v229154.js ownerChoices)은 참여자 앞 100명 가운데 관리자·구성원·조회 전용이고, 소유자가
      // 둘 이상이면 따로 읽은 지금 소유자들도 앞에 둔다. 회원 번호로 넣기는 이 가계부에서 차단된 사람·통합된 이전 계정을 거절한다 — 셋을 나눠 적는다.
      "새 소유자가 이미 참여 중이면 ‘소유자 바꾸기’ 목록에서 골라요. 목록에는 참여자 앞 100명 가운데 관리자·구성원·조회 전용인 사람이 나오고, 소유자가 둘 이상인 가계부면 지금 소유자들도 나와요(고른 사람만 소유자로 남아요). 전 소유자는 관리자가 돼요.",
      "목록에 보이지 않는 참여자(앞 100명 밖·승인 대기)나 아직 참여하지 않은 사람이면 회원 번호(MB-XXXX-XXXX)를 받아 ‘회원 번호로 사람 넣기’ 에서 역할을 소유자로 골라 넣어요. 회원 번호는 사용자의 ‘내 계정·보안’ 화면에 있어요.",
      "이 가계부에서 차단된 사람은 참여자 표에서 역할을 먼저 바꿔야 넣을 수 있고, 통합된 이전 계정은 통합된 쪽 계정의 회원 번호로 넣어요.",
    ], [["/admin/find", "찾기"], ["/admin/users", "사용자·회원 번호"]])
    + card("adhFaqSelf", "단톡방·오픈채팅 가계부를 직접 지우거나 넘기고 싶어요", [
      "아래 글을 눌러 고른 뒤 복사해 보내 주세요.",
    ], [["/admin/find", "찾기"]], `<div class="adhScript" id="adhSelfScript" tabindex="0">${escapeHtml(ADMIN_HOME_SELF_SCRIPT_V229155)}</div>`)
    + card("adhFaqRecords", "기록이 잘못 들어갔어요", [
      "찾기로 가계부 상세를 열고 ‘기록 관리’ 를 눌러요.",
      "월·검색으로 그 기록을 찾아 줄의 ‘수정’ 이나 ‘삭제’ 를 눌러요.",
    ], [["/admin/find", "찾기"], [adminLedgerTabHrefV229155("transactions"), "기록 관리"]])
    + `</div>`;
}

// 관리 홈. DB 호출: 수 넷(HEAD) + 최근 가계부 1 + 소유자·참여자 2 + 처리 기록 1 — 모두 따로 실패를 알린다(한 칸을 못 읽어도 화면은 열린다).
async function renderAdminHomeV229155(env, url) {
  const todayYmd = new Date(qaFixedNowMs() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const since = encodeURIComponent(adminConsoleKstDayStartIsoV229154(todayYmd));
  const path = url.pathname === "/admin-view" ? "/admin-view" : "/";
  const [newHouseholds, newUsers, allHouseholds, allUsers, recent, logs] = await Promise.all([
    adminConsoleCountV229154(env, `/rest/v1/households?select=id&created_at=gte.${since}&limit=1`),
    adminConsoleCountV229154(env, `/rest/v1/users?select=id&created_at=gte.${since}&limit=1`),
    adminConsoleCountV229154(env, "/rest/v1/households?select=id&limit=1"),
    adminConsoleCountV229154(env, "/rest/v1/users?select=id&limit=1"),
    adminHomeRecentHouseholdsV229155(env, path),
    adminHomeReadLogsV229155(env),
  ]);
  const stat = (key, label, value, unit) => `<div class="adhStat" data-adh-stat="${key}"><span>${escapeHtml(label)}</span>`
    + (Number.isFinite(value) ? `<b>${escapeHtml(value.toLocaleString("ko-KR"))}${unit}</b>` : `<b class="adhUnknown">확인 못 함</b>`) + `</div>`;
  const body = `<section class="adcPanel" id="adhFaqPanel"><h2>자주 오는 문의</h2>${adminHomeFaqHtmlV229155()}</section>`
    + `<section class="adcPanel" id="adhToday"><h2>오늘 <span class="adcMuted">${escapeHtml(todayYmd)} 한국 시간</span></h2><div class="adhStats">`
    + stat("new-households", "새 가계부", newHouseholds, "곳") + stat("new-users", "새 사용자", newUsers, "명")
    + stat("all-households", "전체 가계부", allHouseholds, "곳") + stat("all-users", "전체 사용자", allUsers, "명")
    + `</div><p class="adcMuted">새 가계부·새 사용자는 오늘 0시(한국 시간)부터 만든 수예요.</p></section>`
    + `<section class="adcPanel" id="adhRecent"><h2>최근 만든 가계부</h2>${adminHomeRecentTableV229155(recent)}<p class="adcInline"><a class="adcBtn" href="/admin/households">가계부 전체 보기</a></p></section>`
    + `<section class="adcPanel" id="adhLogs"><h2>최근 처리 기록</h2>${adminHomeLogTableV229155(logs)}<p class="adcMuted">관리자가 모든 가계부에 한 일(이름 바꾸기·소유자 바꾸기·사람 넣기·역할·내보내기)의 최근 ${ADMIN_HOME_LOG_LIMIT_V229155}줄이에요. 가계부를 지우면 그 가계부의 줄도 함께 지워요 — 정리하지 못한 줄이 남으면 그 줄의 가계부 링크에서 ‘남은 처리 기록 지우기’ 로 지울 수 있어요.</p></section>`
    + `<section class="adcPanel" id="adhOps"><h2>운영</h2><p class="adcInline"><a class="adcBtn" href="/ops-dashboard">운영 대시보드</a><a class="adcBtn" href="/ops-monitor">관제</a><a class="adcBtn" href="/skill-ops">스킬 운영</a><a class="adcBtn" href="/deployment-check">배포 점검</a></p>`
    + `<p class="adcMuted">지금 판: <span class="adcMono" id="adhVersion">${escapeHtml(APP_VERSION)}</span></p></section>`;
  return adminConsolePageV229154({ title: "관리 홈", active: "home", url, head: ADMIN_HOME_STYLE_V229155, lead: "문의를 처리할 때 자주 쓰는 순서와 오늘 숫자예요. 사용자가 보낸 주소·회원 번호는 맨 위 찾기 칸에 그대로 넣으세요.", body });
}

// 가계부를 고르지 않은 옛 탭·파일 화면(백업·가져오기 이력·복구): 모든 가계부를 합친 표·분석·일괄 수정이나 가장 먼저 만든 가계부 대신 가계부를 먼저 고르게 한다
// (기록 표·일괄·빠른 기록 폼 없음). target = 옛 탭 이름 또는 파일 화면 키(adminChooserTargetV229155).
async function renderAdminLedgerChooserV229155(env, url, target) {
  const tab = adminChooserTargetV229155(target) || "transactions";
  const file = Object.hasOwn(ADMIN_FILE_TARGETS_V229155, tab) ? ADMIN_FILE_TARGETS_V229155[tab] : null;
  const title = adminChooserLabelV229155(tab);
  const month = validMonth(url.searchParams.get("month")) || "";
  const recent = await adminHomeRecentHouseholdsV229155(env, file ? file.path : url.pathname === "/admin-view" ? "/admin-view" : "/");
  const body = `<section class="adcPanel" id="adlChooserFind"><h2>찾아서 고르기</h2>`
    + `<form class="adcFilters" method="post" action="/admin/find" role="search"><input type="hidden" name="for" value="${escapeHtml(tab)}"/>`
    + `<label>주소·가계부 id·회원 번호·이름<input type="search" name="q" autocomplete="off" placeholder="사용자가 보낸 주소를 붙여 넣어도 돼요"/></label>`
    + `<button class="adcBtn primary" type="submit">찾기</button></form><p class="adcMuted">한 곳만 맞으면 그 가계부의 이 화면으로 바로 가요.</p></section>`
    + `<section class="adcPanel" id="adlChooserRecent"><h2>최근 만든 가계부</h2>${adminHomeRecentTableV229155(recent, (id) => adminChooserHrefV229155(tab, id, month))}`
    + `<p class="adcMuted">${file ? escapeHtml(file.note || "가계부 상세에서도 그 가계부의 기록 CSV·전체 백업을 받을 수 있어요.") : "가계부 상세의 ‘기록 관리’ 단추로도 들어올 수 있어요."}</p></section>`;
  // 메뉴의 지금 쪽은 가계부를 고른 뒤의 같은 탭 화면과 같게(옛 화면이 넘기는 이름 — transactions 는 기록 관리, 나머지는 관리 메뉴의 별칭 규칙).
  return adminConsolePageV229154({ title, active: tab === "transactions" ? "ledger" : tab, url, head: ADMIN_HOME_STYLE_V229155, lead: "어느 가계부를 볼지 먼저 고르세요. 모든 가계부를 한꺼번에 보거나 고치지 않아요.", body });
}

// 가계부를 고른 옛 화면의 거르기 칸 첫 자리: 고른 가계부(이름·종류·id 앞자리)와 ‘가계부 상세’·‘다른 가계부’(같은 탭의 고르기, 홈 탭이면 가계부 목록).
// 숨은 칸으로 household_id 를 그대로 보낸다(월·구분·검색 거르기는 그대로). month 는 주소에 적힌 달만 잇는다(기본값인 이번 달은 잇지 않는다).
// roomLinks = 이 가계부에 이어진 단톡방 수(가계부 상세와 같은 근거, Codex 처음 검토 P2). null 이면 정하지 못한 것(대조 상한·읽기 실패 — Codex 재검토 P1):
// id·이름으로 단톡방이면 단톡방, 아니면 ‘종류 확인 못 함’ 을 보인다(예전처럼 웹으로 보이지 않는다).
function adminLedgerFixedHouseholdV229155(household = {}, tab = "", month = "", roomLinks = 0) {
  const id = String(household?.id || "");
  const kind = roomLinks === null
    ? (adminConsoleHouseholdKindV229154(household, 0) === "room" ? "room" : "")
    : adminConsoleHouseholdKindV229154(household, roomLinks);
  const name = String(household?.name || "").trim() || "이름 없음";
  const chooserTab = adminLedgerTabV229155(tab);
  const other = chooserTab ? adminLedgerTabHrefV229155(chooserTab, "", month) : "/admin/households";
  return `<div class="field adlFixedField"><span class="adlCaption" id="adlFixedCaption">가계부</span>`
    + `<div class="adlFixed" id="adlFixedHousehold" role="group" aria-labelledby="adlFixedCaption"><b class="adlFixedName" title="${escapeHtml(name)}">${escapeHtml(name)}</b>`
    + (kind
      ? `<span class="adlBadge ${escapeHtml(kind)}">${escapeHtml(ADMIN_CONSOLE_KIND_LABELS_V229154[kind] || ADMIN_CONSOLE_KIND_LABELS_V229154.web)}</span>`
      : `<span class="adlBadge unknown" title="이어진 단톡방을 다 확인하지 못했어요. 가계부 상세에서 다시 봐요.">종류 확인 못 함</span>`)
    + `<span class="adlFixedId" title="${escapeHtml(id)}">${escapeHtml(adminConsoleShortIdV229154(id))}</span>`
    + `<span class="adlFixedLinks"><a href="/admin/households/${encodeURIComponent(id)}">가계부 상세</a><a href="${escapeHtml(other)}">다른 가계부</a></span></div>`
    + `<input type="hidden" name="household_id" value="${escapeHtml(id)}"/></div>`;
}

// 주소의 가계부 id: 앞뒤 빈칸을 빼고, uuid 꼴(대소문자 무관)이면 소문자로(DB 의 id 는 소문자 — 예전에는 대문자 주소가 ‘찾을 수 없어요’ 였다).
// 옛 탭(dashboard-page.js)·파일 화면 셋(backup-compare.js)·CSV 둘(/admin/csv·가져오기 이력 CSV)이 같이 쓴다(Codex 재검토 P2 — 파일 화면은 빈칸만 떼고
// 대소문자는 그대로 견줘 대문자 주소가 ‘가계부를 다시 선택해 주세요’(404) 였다. CSV 둘은 DB 의 uuid 칸이 대소문자와 상관없이 찾지만 같은 값으로 읽게 한다).
function adminLedgerHouseholdParamV229155(raw) {
  const value = String(raw ?? "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : value;
}

// V22.9.156 Codex 처음 검토(P1): 주소의 가계부 칸(household_id)은 모두 모아(getAll) 한 번만 다듬는다 — 값마다 위 다듬기(앞뒤 빈칸 떼기, uuid 꼴이면
// 소문자), 빈 값은 빼고 같은 값은 하나로. 서로 다른 값이 정확히 하나면 id, 없으면 "", 둘 이상이면 many(id 는 "") — 그 화면·파일은 가계부와 자료를
// 읽기 전에 그 화면의 가계부 고르기로 돌려보낸다(안내 admin_household_many). 예전에는 첫 값만 읽어 [A, B] 는 A 로, [빈 값, A] 는 고르기로 가 순서에
// 따라 갈렸다. 옛 탭(/?legacy=1·/admin-view)·파일 화면 셋·백업 파일·CSV 둘·카카오 저장 확인이 같이 쓴다(관리자 JSON API 는 본문 칸까지 보는
// adminApiHouseholdChoiceV229156 이 같은 다듬기를 쓴다).
function adminHouseholdChoiceV229156(searchParams) {
  const values = searchParams && typeof searchParams.getAll === "function" ? searchParams.getAll("household_id") : [];
  const ids = [...new Set(values.map((value) => adminLedgerHouseholdParamV229155(value)).filter(Boolean))];
  return { id: ids.length === 1 ? ids[0] : "", many: ids.length > 1 };
}

// V22.9.156 Codex 재검토(P1): 쓰기 POST(관리 상세의 폼·백업 복구 단계)와 그 확인 화면의 가계부 칸 = 주소의 household_id 와 폼의 household_id 를 모두 모은 것.
// 판정은 위 adminHouseholdChoiceV229156 과 같다(앞뒤 빈칸 떼기·uuid 소문자·빈 값 빼기·같은 값 하나) — 서로 다른 값이 둘 이상이면 many 이고, 부르는 곳은
// 대상 가계부·파일을 읽거나 쓰기 전에 거절한다. 예전에는 폼의 첫 값만 읽어 [A, B] 는 A 로, 주소 B·폼 A 는 A 로 처리했다. form = 이미 읽은 FormData(없으면 null).
function adminRequestHouseholdChoiceV229156(request, form = null) {
  const params = new URLSearchParams();
  try { for (const value of new URL(String(request?.url || "")).searchParams.getAll("household_id")) params.append("household_id", value); } catch (_) { /* 주소를 못 읽으면 폼만 본다 */ }
  if (form && typeof form.getAll === "function") for (const value of form.getAll("household_id")) params.append("household_id", String(value ?? ""));
  return adminHouseholdChoiceV229156(params);
}
// @build:exports-start
export {
  ADMIN_LEDGER_STYLE_V229155, adminChooserHrefV229155, adminChooserLabelV229155,
  adminChooserTargetV229155, adminHouseholdChoiceV229156, adminLedgerFixedHouseholdV229155,
  adminLedgerHouseholdParamV229155, adminLedgerTabHrefV229155, adminLedgerTabV229155,
  adminRequestHouseholdChoiceV229156, renderAdminLedgerChooserV229155,
  renderAdminLedgerLandingV229155,
};
// @build:exports-end
