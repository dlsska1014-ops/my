// @build:imports-start
import { markKakaoNluOutcomeV229148, rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { explicitDateIntent, moneyTokenSpans } from "../client/shared-input-parsers.js";
import { foldInputWidth } from "../client/shared-input-nlu.js";
import {
  isUniqueConstraintError, safeError, withHouseholdDatabaseLease,
} from "../runtime/leases.js";
import { MAX_TRANSACTION_AMOUNT } from "../admin/transactions-households.js";
import { fetchCustomCategories } from "../settings/categories-keywords.js";
import { kakaoReserveAlert } from "../settings/reserve-plans.js";
import {
  fetchAdminRowsRange, fetchFormerSpenderMembers, fetchHouseholdMembers,
  fetchLastWeekPairRowsV229163, householdPersonLabels, isRowLimitExceededError,
} from "../data/households-members-rows.js";
import { getSettingValue, getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import { userHouseholdRoleLabel } from "../admin/ops-diagnostics-pages.js";
import { refundDeductionApplied, refundDeductionNote } from "../domain/refund-links.js";
import { loadRefundDeductions } from "../features/settlement-refund-links.js";
import { fetchStrongIdentityForUser } from "../auth/identity-reauth.js";
import { fetchUserHouseholds } from "../data/users-household-create.js";
import {
  copyBudgetPlanFromPreviousMonthV229182, upsertMyBudgetRow,
} from "../my/groups-budget-bulk.js";
import { shiftMonthString } from "../my/analysis-page.js";
import {
  fetchHouseholdMemberPolicy, memberPolicyDescription, memberPolicyLabel, saveHouseholdMemberPolicy,
} from "../my/access-control.js";
import {
  fetchBudgets, kakaoShiftYmdV229163, kakaoWeekCompareLineV229163, kakaoWeekRangeTextV229163,
  kakaoWeekSpendV229163, optionalSupabase,
} from "../domain/budgets.js";
import { DEFAULT_CATEGORIES } from "../admin/dashboard-fragments.js";
import { normalizeHouseholdNameText } from "./intent-nlu.js";
import { KAKAO_RECORD_MENTION_BUTTON, dedupeQuickReplies, kakaoQr } from "./response-builders.js";
import {
  KAKAO_EDIT_WINDOW_STUCK_TEXT_V229181, closeKakaoEditWindowV229181, postgrestQuotedValueV22979,
} from "./edit-session-v4.js";
import { normalizeKakaoEditAmountValue } from "./edit-state-machine.js";
import {
  getKakaoFlowState, isExplicitKakaoTopLevelCommandV2254, isKakaoFlowCancelCommand,
  isUnsafeKakaoNameInputV2254, kakaoStartQuickReplies, saveKakaoFlowState,
} from "./guided-flow-state.js";
import { bindKakaoGroupByInviteCode, kakaoRoomBindDoneText } from "./group-links-first-record.js";
import { supabase } from "../data/supabase-client.js";
import { KAKAO_SETTLEMENT_DEFAULT_NAME_V229134 } from "./simple-commands.js";
import { isKakaoNoTalkV229185 } from "./plain-talk-v229185.js";
import { normalizeText, parseAmountValue } from "../nlu/amount-parser.js";
import {
  addDays, currentMonthKst, formatDate, nowKstDate, qaFixedNowMs, validMonth, withKstNowAtV229153,
} from "../nlu/date-payment.js";
import { nextMonthStart, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

// -----------------------------------------------------------------------------
// V22.5.1 household context safety
// Direct chat uses an explicitly selected household. Group chat uses only the
// household linked to that room and never silently falls back to a personal one.
// -----------------------------------------------------------------------------
function kakaoSelectedHouseholdKey(userId = "") {
  return `kakao_selected_household_v2251:${String(userId || "anonymous").slice(0, 80)}`;
}

async function getKakaoSelectedHouseholdId(env, userId = "") {
  return String(await getSettingValueStrict(env, kakaoSelectedHouseholdKey(userId)) || "").trim();
}

// V22.9.162 ⑤ K3(2-4): 사람이 고르는 길(번호·이름으로 고르기·‘가계부 바꾸기’·새 가계부를 만든 뒤·초대코드 참여)은 자동 선택 표시
// (kakao_auto_selected_v229162:<사용자>)를 지운다 — 표시가 사람이 고른 선택 옆에 남으면, 그 가계부가 나중에 방에 이어질 때 방 연결 정리가 사람이 고른 선택을
// 비운다(다음 1:1 기록 때 한 번 더 묻는다). 1:1 첫 기록 길(identity-chat-first.js)은 방금 만든 가계부를 처음 고르는 것이라 표시가 있을 수 없고,
// V22.9.181 부터 이 함수 대신 읽은 줄 그대로일 때만 쓰는 writeKakaoSelectionIfUnchangedV229162 를 쓴다(늦게 도착한 쓰기가 사람이 새로 고른 가계부를 덮지 않게).
// Codex 재검토(N3 P1): 순서는 새 선택 쓰기 → (쓴 것이 확인된 뒤에만) 표시 지우기다. 예전에는 표시를 먼저 지우고 선택을 써, 선택 쓰기가 실패하면 자동으로 고른 옛
// 선택(A)이 표시 없이 남아 사람이 고른 선택처럼 보였다 — 그 뒤 A 를 방에 이으면 방 연결 정리가 그 선택을 비우지 않아 다음 1:1 기록이 방 가계부 A 로 들어갔다
// (V22.5.1 섞임 막기가 깨짐). 표시가 남는 쪽(선택은 썼는데 표시 지우기가 실패)은 안전하다: 표시는 값이 그 표시와 같은 선택만 비우고, 비워지면 다음 1:1 기록이 한 번
// 더 묻는다. 선택 쓰기가 실패하면 표시는 그대로 두고 오류를 올린다(예전과 같은 답).
async function setKakaoSelectedHousehold(env, userId = "", householdId = "") {
  if (!userId || !householdId) return;
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: kakaoSelectedHouseholdKey(userId), value: String(householdId) }),
  });
  await deleteKakaoAutoSelectedMarkAfterPickV229162(env, userId);
}

// V22.9.162(Codex 처음 검토 P2): ifValue 를 넘기면 선택이 아직 그 값일 때만 비운다(PATCH key=eq.&value=eq. — 쓰기 수는 같다). 나간 가계부의 옛 선택을 읽은 뒤
// 정리하는 곳은 모두 이것을 쓴다 — 예전 정리는 무조건 빈 값을 써, 읽은 뒤 같은 사람의 다른 요청이 새로 고른 선택을 지웠다.
async function clearKakaoSelectedHousehold(env, userId = "", { ifValue = null } = {}) {
  if (!userId) return;
  if (ifValue !== null) {
    const params = new URLSearchParams({ key: `eq.${kakaoSelectedHouseholdKey(userId)}`, value: `eq.${String(ifValue)}` });
    await optionalSupabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ value: "" }) }, null);
    return;
  }
  await optionalSupabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: kakaoSelectedHouseholdKey(userId), value: "" }),
  }, null);
}

function kakaoActiveHouseholds(rows = []) {
  return safeArray(rows).filter((h) => !["pending", "blocked"].includes(String(h?.role || "member")));
}

function kakaoManageableHouseholds(rows = []) {
  return kakaoActiveHouseholds(rows).filter((h) => ["owner", "admin"].includes(String(h?.role || "member")));
}

function kakaoHouseholdChoiceQuickReplies(rows = [], prefix = "가계부 선택") {
  return dedupeQuickReplies(safeArray(rows).slice(0, 8).map((h, index) => [
    `${index + 1}. ${String(h?.name || "가계부").slice(0, 10)}`,
    `${prefix} ${index + 1}`,
  ]));
}

// V22.9.79 감사 N-5: 가계부의 만든 날·시각(KST). 예전 만든 날은 저장된 UTC 시각의 앞 10자라, 한국 시각 새벽 0~9시에 만든 가계부는 하루 전
// 날짜로 보였다. 시각(시:분)은 날짜 문자열이 아니라 시각을 가진 값일 때만 있다.
function kakaoHouseholdStamp(createdAt = "") {
  const text = String(createdAt || "").trim();
  const ms = Date.parse(text);
  if (!text || !Number.isFinite(ms)) return { date: /^20\d{2}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : "", time: "" };
  const kst = new Date(ms + 9 * 60 * 60 * 1000).toISOString();
  return { date: kst.slice(0, 10), time: /T\d{2}:\d{2}/.test(text) ? kst.slice(11, 16) : "" };
}

// V22.9.76 감사 D-6: 이름이 같은 가계부는 역할만으로 구별되지 않을 수 있어 역할 뒤에 만든 날을 붙인다("소유자 · 만든 날 2026-07-01").
// V22.9.79 감사 N-5: 역할·만든 날까지 같은 가계부(같은 이름을 두 번 만든 경우)는 그래도 구별되지 않았다. 그런 가계부가 있으면 만든 시각(시:분)을,
// 시각까지 같으면 만든 순서(1/2)를 더 붙인다. 이름이 같은 가계부가 없으면 빈 문자열이다. roleOnlyWhenUnique 이면 역할만으로 갈릴 때 역할만 돌려준다.
function kakaoHouseholdLabelParts(household = {}, rows = [], { roleOnlyWhenUnique = false } = {}) {
  const id = String(household?.id || "");
  const name = normalizeText(household?.name || "");
  const list = safeArray(rows);
  const twins = list.filter((other) => String(other?.id || "") !== id && normalizeText(other?.name || "") === name);
  if (!twins.length) return "";
  const listed = list.find((h) => String(h?.id || "") === id) || household;
  const own = { ...household, ...listed, role: listed?.role || household?.role, created_at: listed?.created_at || household?.created_at };
  const describe = (h) => ({ id: String(h?.id || ""), role: userHouseholdRoleLabel(h?.role || "member"), createdAt: String(h?.created_at || ""), ...kakaoHouseholdStamp(h?.created_at) });
  const me = describe(own);
  const sameRole = twins.map(describe).filter((other) => other.role === me.role);
  if (roleOnlyWhenUnique && !sameRole.length) return me.role;
  let out = `${me.role}${me.date ? ` · 만든 날 ${me.date}` : ""}`;
  const sameDay = sameRole.filter((other) => other.date === me.date);
  if (sameDay.length) {
    if (me.time) out += ` ${me.time}`;
    const sameMinute = sameDay.filter((other) => other.time === me.time);
    if (sameMinute.length) {
      const ordered = [me, ...sameMinute].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
      out += ` · ${ordered.findIndex((item) => item.id === me.id) + 1}/${ordered.length}`;
    }
  }
  return out;
}

// V22.9.79 감사 N-5: 이름·역할·만든 날이 모두 같은 가계부가 목록에 있으면 이름을 바꾸라는 한 줄을 붙인다(이름 바꾸기는 웹의 가계부 관리, 소유자·관리자).
function kakaoHouseholdTwinHint(rows = []) {
  const list = safeArray(rows).slice(0, 10);
  const key = (h) => `${normalizeText(h?.name || "")}|${userHouseholdRoleLabel(h?.role || "member")}|${kakaoHouseholdStamp(h?.created_at).date}`;
  const keys = list.map(key);
  return keys.some((item, index) => keys.indexOf(item) !== index) ? "이름·역할·만든 날이 같은 가계부가 있어요. 웹 ‘가계부 관리’에서 이름을 바꾸면 구분하기 쉬워요(소유자·관리자)." : "";
}

function kakaoHouseholdListLines(rows = [], { showCodes = false } = {}) {
  const list = safeArray(rows).slice(0, 10);
  const lines = list.map((h, index) => {
    const code = showCodes && h?.invite_code ? ` · 코드 ${h.invite_code}` : "";
    return `${index + 1}. ${h?.name || "가계부"} · ${kakaoHouseholdLabelParts(h, list) || userHouseholdRoleLabel(h?.role || "member")}${code}`;
  });
  const hint = kakaoHouseholdTwinHint(list);
  return hint ? [...lines, hint] : lines;
}

// V22.9.77 감사 D-6(남은 것): 저장 답장의 ‘가계부: 이름’이 같은 이름의 두 가계부를 구별하지 못했다. 내 가계부 목록에 같은 이름이
// 또 있을 때만, 고를 때 본 목록 줄과 같은 꼴로 역할·만든 날을 붙인다("우리집 생활비 · 소유자 · 만든 날 2026-07-01").
// 같은 이름이 없으면 이름만 그대로다. 역할·만든 날은 목록의 그 가계부 행에서 읽는다(없으면 넘겨받은 값).
// V22.9.79 감사 N-5: 역할·만든 날까지 같으면 시각·순서까지 붙는다(kakaoHouseholdLabelParts).
function kakaoHouseholdReplyName(household = {}, rows = []) {
  const name = String(household?.name || "가계부");
  const parts = kakaoHouseholdLabelParts(household, rows);
  return parts ? `${name} · ${parts}` : name;
}

function parseKakaoHouseholdChoice(text = "", rows = []) {
  const t = normalizeText(text).trim();
  const m = t.match(/^(?:가계부\s*)?(?:선택\s*)?(\d{1,2})(?:번)?$/) || t.match(/^(\d{1,2})(?:번)?\s*(?:가계부)?$/);
  if (m) {
    const idx = Number(m[1]) - 1;
    return idx >= 0 && idx < rows.length ? rows[idx] : null;
  }
  const stripped = t.replace(/^(?:가계부\s*)?(?:선택|전환|바꾸기|연결)\s*/, "").trim();
  if (!stripped) return null;
  // V22.9.76 감사 D-6: 이름이 같은 가계부가 둘 이상이면 첫 번째를 고르지 않는다(남의 같은 이름 가계부에 기록이 저장될 수 있었다).
  // 부르는 쪽이 번호로 다시 묻는다.
  const matches = rows.filter((h) => normalizeText(h?.name || "") === stripped);
  if (matches.length > 1) return { ambiguous: true, name: matches[0].name, count: matches.length };
  return matches[0] || null;
}

// V22.9.159(Codex 처음 검토 — K3 #4): 그 가계부가 단톡방과 이어진 흔적이 있는지. 1:1 의 ‘가계부 바꾸기’·‘가계부전환’ 이 후보 하나를 확인 없이 고르지 않고
// 목록으로 묻게 하는 데만 쓴다(skill-handler.js forceChoice). 흔적은 값에 가계부 번호가 든 설정 줄 한 번의 읽기로 찾는다: 새 연결 줄(kakao_group_link_v2254:*)·
// 옛 연결표(kakao_group_links)·방 첫 기록 표식(kakao_group_first*)·방 참여 시도(kakao_group_member_attempt_v22931:*)를 ‘kakao_group’ 으로, 방 새로 시작 표식
// (kakao_room_restart_v229133:*)을 따로. 1:1 첫 기록 표식(kakao_first_record_v22928:*)은 방이 아니라서 보지 않는다. 읽기가 실패하면 있다고 본다(묻는 쪽).
// 1:1 자동 선택(K3 ①)은 Codex 재검토(2026-12-05)의 경합 지적으로 이 판에서 뺐다(다음 카카오 판 후보) — 가계부를 고르지 않은 1:1 사용자는 예전처럼 고르는 물음을 받는다.
// V22.9.162 ⑤ K3: 좁은 자동 선택을 아래 설계로 다시 넣었다 — 이 흔적 읽기는 #4 의 바로 고르기·자동 선택이 가계부 잠금 안에서 다시 부른다(잠그기 전 거르기에도 쓴다).
async function kakaoHouseholdRoomTraceV229159(env, householdId = "") {
  const hid = String(householdId || "").trim();
  if (!hid) return true;
  const keyLike = (pattern) => `key.like.${encodeURIComponent(postgrestQuotedValueV22979(pattern))}`;
  try {
    const rows = await supabase(env, `/rest/v1/accountbook_settings?select=key&value=like.${encodeURIComponent(`*${hid}*`)}&or=(${keyLike("kakao_group%")},${keyLike("kakao_room_restart_v229133:%")})&limit=1`, { method: "GET" });
    return !Array.isArray(rows) || rows.length > 0;
  } catch (_) {
    return true;
  }
}

// -----------------------------------------------------------------------------
// V22.9.162 ⑤ K3 1:1 좁은 자동 선택(사용자 12-05 ‘좁게 자동 선택 + 안내’ — 설계는 검증 증거 폴더의 K3-AUTOSELECT-NEXT.md 2절 여섯 가지, 출발점 74dd2854).
// 1:1 에서 고른 가계부가 없을 때 다음을 모두 만족하면 묻지 않고 그 가계부를 고른다: 활성 가계부가 정확히 하나 · 내 역할이 소유자 · 그 가계부가 단톡방에
// 이어진 흔적이 없음(kakaoHouseholdRoomTraceV229159 — 읽기 실패는 흔적 있음) · 그 가계부의 구성원 줄이 나 하나(승인 대기·막힘 줄도 센다) · 지금 웹 로그인
// 식별 줄이 있음(아래 kakaoUserHasCurrentWebLoginV229162 — 계정 키 머리말은 보지 않는다) · 가계부 고르기 흐름이 열려 있지 않음 · 초대·연결 명령이 아님(부르는 곳).
// 그 밖에는 V22.9.159 의 ‘아직 저장하지 않았어요 …’ 와 선택 목록 그대로다.
//  2-1 확인과 선택 쓰기는 방 연결(bindKakaoGroupByInviteCode)이 연결 줄을 쓰는 동안 잡는 것과 같은 가계부 잠금(household-settings-rmw:<가계부>) 안에서 한다.
//      첫 기록이면 그 잠금을 거래 INSERT 까지 쥔다(skill-handler.js 의 저장 지점 — kakaoAutoSelectThenSaveV229162). 잠금을 잡지 못하면(방 연결 중) 묻는다.
//  2-2 선택 줄은 처음 읽은 값과 같을 때만 쓴다 — 줄이 없으면 충돌을 허용하지 않는 INSERT(on_conflict 없음), 빈 값이면 PATCH key=eq.&value=eq.(빈 값일 때만).
//      그사이 사람이 고른 선택을 덮지 않는다. 후보 목록·흐름 상태도 잠금 안에서 다시 읽는다.
//  2-3 웹 로그인은 로그인 길과 같은 줄로 본다: provider local 줄에 credential_hash·credential_salt 가 둘 다 있거나(findUserByLocalLoginIdentity 와 같다),
//      provider kakao 줄에 provider_subject 가 있다. 옛 local_web: 계정 키·큰 식별 링크 표(user_identity_links)는 보지 않는다. 읽기 실패는 묻는다.
//  2-4 표시(kakao_auto_selected_v229162:<사용자> = 가계부 번호)는 선택보다 먼저 쓰고, 선택을 쓰지 못하면 지운다. 사람이 직접 고르면 지운다(setKakaoSelectedHousehold).
//  2-5 방 연결은 그 가계부 잠금 안에서 표시를 묶음으로 정리한다(clearKakaoAutoSelectionsForHouseholdV229162 — 읽기 1 · 선택 PATCH 1 · 표시 DELETE 1, 50개 상한).
//  2-6 둘째 기록부터는 선택 줄이 있는 보통 길이라 잠그지 않는다(남는 위험 — IMPLEMENTATION.md).
const KAKAO_AUTO_SELECTED_PREFIX_V229162 = "kakao_auto_selected_v229162:";
const KAKAO_AUTO_SELECT_MARK_LIMIT_V229162 = 50;
function kakaoAutoSelectedKeyV229162(userId = "") {
  return `${KAKAO_AUTO_SELECTED_PREFIX_V229162}${String(userId || "anonymous").slice(0, 80)}`;
}
async function deleteKakaoAutoSelectedMarkV229162(env, userId = "") {
  await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(kakaoAutoSelectedKeyV229162(userId))}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
}
// Codex 재검토(N3): 사람이 고른 선택을 쓴 것이 확인된 뒤에만 부른다. 지우기가 실패해도(결과 모름 포함) 고르기는 끝난 것으로 본다 — 남은 표시는 안전한 쪽이다(위).
async function deleteKakaoAutoSelectedMarkAfterPickV229162(env, userId = "") {
  try {
    await deleteKakaoAutoSelectedMarkV229162(env, userId);
  } catch (err) {
    rememberOpsEvent({ kind: "kakao_auto_mark_left", severity: "info", path: "/skill", method: "POST", detail: safeError(err) });
  }
}
// Codex 재검토(N3): 사람이 고른 선택 쓰기가 오류로 끝나면(실패·결과 모름) 선택 줄을 다시 읽어, 이미 그 가계부면 쓴 것으로 본다(true). 아니거나 다시 읽지도 못하면
// 처음 오류를 그대로 올린다 — 부르는 곳은 표시를 지우지 않는다. write = 실제 쓰기(조건 없는 upsert 또는 조건부 쓰기 — 결과를 돌려준다).
async function confirmKakaoSelectionWriteV229162(env, userId = "", householdId = "", write) {
  try {
    return await write();
  } catch (err) {
    let again = null;
    try { again = await readKakaoSelectionRowV229162(env, userId); } catch (_) { again = null; }
    if (again && String(again.value ?? "").trim() === String(householdId || "").trim()) return true;
    throw err;
  }
}
// 선택 줄을 그대로 읽는다(줄 없음과 빈 값을 가린다 — getKakaoSelectedHouseholdId 는 둘을 같게 본다). 읽기 실패는 던진다.
async function readKakaoSelectionRowV229162(env, userId = "") {
  const rows = await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(kakaoSelectedHouseholdKey(userId))}&select=key,value&limit=1`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("kakao_selection_read_invalid");
  return rows.length ? { exists: true, value: rows[0]?.value == null ? null : String(rows[0].value) } : { exists: false, value: "" };
}
// 2-2: 읽은 줄 그대로일 때만 쓴다. 썼으면 true, 그사이 바뀌었으면 false(다른 오류는 던진다).
async function writeKakaoSelectionIfUnchangedV229162(env, userId = "", row = {}, householdId = "") {
  const key = kakaoSelectedHouseholdKey(userId);
  if (!row?.exists) {
    try {
      await supabase(env, "/rest/v1/accountbook_settings", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ key, value: String(householdId) }) });
      return true;
    } catch (err) {
      if (isUniqueConstraintError(err)) return false;
      throw err;
    }
  }
  if (row.value == null) return false;
  const params = new URLSearchParams({ key: `eq.${key}`, value: `eq.${row.value}` });
  const rows = await supabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value: String(householdId) }) });
  return Array.isArray(rows) && rows.length > 0;
}
// 그 가계부의 구성원 줄이 나 하나뿐인지(승인 대기·막힘 줄도 센다). 읽기 실패는 던진다.
async function kakaoHouseholdOnlyMeV229162(env, householdId = "", userId = "") {
  const rows = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&select=user_id&limit=2`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("kakao_household_members_lookup_invalid");
  return rows.length === 1 && String(rows[0]?.user_id || "") === String(userId || "");
}
// 2-3: 지금 로그인할 수 있는 웹 식별 줄이 있는지. 읽기 실패는 던진다(부르는 곳이 묻는 쪽으로 처리).
async function kakaoUserHasCurrentWebLoginV229162(env, userId = "") {
  const uid = String(userId || "").trim();
  if (!uid) return false;
  const [local, kakao] = await Promise.all([fetchStrongIdentityForUser(env, "local", uid), fetchStrongIdentityForUser(env, "kakao", uid)]);
  if (String(local?.credential_hash || "").trim() && String(local?.credential_salt || "").trim()) return true;
  return !!String(kakao?.provider_subject || "").trim();
}
// 저장소를 읽지 않는 조건(활성 가계부 하나·소유자·초대·연결 명령 아님·고르기 흐름 없음) + 방 흔적 한 번 읽기(잠그기 전 거르기 — 방 가계부만 있는 사람이
// 잠금을 잡지 않게). 잠금 안에서 모두 다시 본다.
async function kakaoAutoSelectSoleCandidateV229162(env, activeHouseholds = [], { blocked = false, flowOpen = false } = {}) {
  if (blocked || flowOpen || !Array.isArray(activeHouseholds) || activeHouseholds.length !== 1) return null;
  const only = activeHouseholds[0];
  if (!String(only?.id || "").trim() || String(only?.role || "") !== "owner") return null;
  if (await kakaoHouseholdRoomTraceV229159(env, only.id)) return null;
  return only;
}
// 잠금 안에서 부른다: 조건을 모두 다시 읽고(후보 목록·선택 줄·흐름·흔적·구성원·웹 로그인 — 나란히), 표시 → 선택(조건부) 순서로 쓴다.
// { ok: true } 또는 { ok: false, reason, households(다시 읽은 활성 가계부) }. 읽기 실패는 던진다.
async function kakaoAutoSelectRecheckAndWriteV229162(env, { user = {}, payload = {}, household = {}, assertFresh = () => {} } = {}) {
  const uid = String(user?.id || "").trim();
  const hid = String(household?.id || "").trim();
  if (!uid || !hid) return { ok: false, reason: "missing", households: [] };
  const [rows, row, flow, trace, onlyMe, login] = await Promise.all([
    fetchUserHouseholds(env, uid),
    readKakaoSelectionRowV229162(env, uid),
    getKakaoFlowState(env, uid, payload),
    kakaoHouseholdRoomTraceV229159(env, hid),
    kakaoHouseholdOnlyMeV229162(env, hid, uid),
    kakaoUserHasCurrentWebLoginV229162(env, uid),
  ]);
  const active = kakaoActiveHouseholds(rows);
  const current = row.exists && row.value != null ? String(row.value).trim() : "";
  // 그사이 같은 가계부가 이미 골라졌으면(같은 사람의 다른 요청이 자동으로 골랐거나 사람이 직접 골랐다) 쓰지 않고 그 선택대로 간다 — 고른 가계부가 있는
  // 사람의 보통 길과 같다. 방 연결 정리는 자동 선택 값을 비우므로, 이 잠금 안에서 값이 아직 그 가계부면 연결 정리가 그사이 지나가지 않았다.
  // Codex 처음 검토(P1): 그 갈래도 다시 읽은 목록의 그 가계부 줄(역할·이름)을 돌려준다 — 저장하는 곳(kakaoAutoSelectThenSaveV229162)이 그 역할로 쓰기 권한을 본다.
  const fresh = active.find((h) => String(h?.id || "") === hid) || null;
  if (current && current === hid && fresh) return { ok: true, households: active, already: true, household: fresh };
  if (active.length !== 1 || String(active[0]?.id || "") !== hid || String(active[0]?.role || "") !== "owner") return { ok: false, reason: "candidates", households: active };
  if (current || (row.exists && row.value == null)) return { ok: false, reason: "selected", households: active };
  if (flow?.flow === "household_choice") return { ok: false, reason: "choice_open", households: active };
  if (trace) return { ok: false, reason: "room", households: active };
  if (!onlyMe) return { ok: false, reason: "members", households: active };
  if (!login) return { ok: false, reason: "login", households: active };
  assertFresh();
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: kakaoAutoSelectedKeyV229162(uid), value: hid }),
  });
  assertFresh();
  if (!(await writeKakaoSelectionIfUnchangedV229162(env, uid, row, hid))) {
    try {
      await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(kakaoAutoSelectedKeyV229162(uid))}&value=eq.${encodeURIComponent(hid)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    } catch (_) {}
    return { ok: false, reason: "changed", households: active };
  }
  return { ok: true, households: active, household: active[0] };
}
const kakaoAutoSelectBusyV229162 = (err) => /settings_rmw_busy/.test(safeError(err));
// 기록이 아닌 말(시작·요약 등): 잠금 안에서 다시 보고 고른 뒤 잠금을 놓는다(INSERT 가 없다).
async function kakaoAutoSelectSoleHouseholdV229162(env, { user = {}, payload = {}, household = {} } = {}) {
  try {
    return await withHouseholdDatabaseLease(env, household.id, ({ assertFresh }) => kakaoAutoSelectRecheckAndWriteV229162(env, { user, payload, household, assertFresh }));
  } catch (err) {
    if (!kakaoAutoSelectBusyV229162(err)) rememberOpsEvent({ kind: "kakao_auto_select_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
    return { ok: false, reason: kakaoAutoSelectBusyV229162(err) ? "busy" : "failed", households: [] };
  }
}
// 첫 기록(2-1): 잠금 → 다시 보기 → 선택 쓰기 → assertFresh → 거래 INSERT(save — 저장 길에 assertFresh 와 다시 읽은 그 가계부 줄·목록을 넘긴다) → 잠금 놓기.
// 확인이 어긋나거나 잠금을 잡지 못하면 저장하지 않고 { ok: false } — 부르는 곳이 ‘아직 저장하지 않았어요’ 로 묻는다. 저장 길 안에서 난 오류는 예전처럼 그대로 올린다.
// Codex 처음 검토(P1): 쓰기 권한은 잠금 안에서 다시 읽은 역할로 본다 — 그사이 같은 가계부가 이미 골라진 갈래(already)는 역할을 보지 않아, 조회 전용으로
// 바뀐 사람의 기록도 처음 읽은 소유자 맥락으로 저장했다. 조회 전용·승인 대기·막힘이면 { ok: false, reason: "role", household } — 부르는 곳이 권한 안내로 답한다.
async function kakaoAutoSelectThenSaveV229162(env, { user = {}, payload = {}, household = {}, save } = {}) {
  let saving = false;
  try {
    return await withHouseholdDatabaseLease(env, household.id, async ({ assertFresh }) => {
      const check = await kakaoAutoSelectRecheckAndWriteV229162(env, { user, payload, household, assertFresh });
      if (!check.ok) return check;
      const fresh = check.household || null;
      if (!fresh || ["viewer", "pending", "blocked"].includes(String(fresh.role || ""))) return { ok: false, reason: "role", household: fresh, households: check.households };
      assertFresh();
      saving = true;
      return { ok: true, reply: await save(assertFresh, { household: fresh, households: check.households }) };
    });
  } catch (err) {
    if (saving) throw err;
    if (!kakaoAutoSelectBusyV229162(err)) rememberOpsEvent({ kind: "kakao_auto_select_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
    return { ok: false, reason: kakaoAutoSelectBusyV229162(err) ? "busy" : "failed", households: [] };
  }
}
// #4(K3 문서 4절): 1:1 ‘가계부 바꾸기’·‘가계부전환’ 의 후보가 하나일 때 바로 고르는 길도 같은 잠금 안에서 흔적을 보고, 처음 읽은 선택 값 그대로일 때만 쓴다
// (사람이 고르는 길이라 표시를 지운다). 흔적이 있거나·그사이 선택이 바뀌었거나·잠금을 잡지 못하면 false — 부르는 곳이 목록으로 묻는다.
async function kakaoPickSoleHouseholdV229162(env, { user = {}, household = {}, startSelected = "" } = {}) {
  const uid = String(user?.id || "").trim();
  const hid = String(household?.id || "").trim();
  if (!uid || !hid) return false;
  try {
    return await withHouseholdDatabaseLease(env, hid, async ({ assertFresh }) => {
      const [trace, row] = await Promise.all([kakaoHouseholdRoomTraceV229159(env, hid), readKakaoSelectionRowV229162(env, uid)]);
      if (trace || row.value == null || String(row.value || "").trim() !== String(startSelected || "").trim()) return false;
      assertFresh();
      // Codex 재검토(N3): 선택을 먼저 쓰고(조건부), 쓴 것이 확인된 뒤에만 표시를 지운다(setKakaoSelectedHousehold 와 같은 까닭).
      if (!(await confirmKakaoSelectionWriteV229162(env, uid, hid, () => writeKakaoSelectionIfUnchangedV229162(env, uid, row, hid)))) return false;
      await deleteKakaoAutoSelectedMarkAfterPickV229162(env, uid);
      return true;
    });
  } catch (err) {
    if (!kakaoAutoSelectBusyV229162(err)) rememberOpsEvent({ kind: "kakao_household_pick_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
    return false;
  }
}
// Codex 재검토(N6): 초대코드로 참여한 가계부를 고르다 잠금을 잡지 못했을 때의 답(참여는 그대로다 — 고르기만 못 했다). ‘참여 CODE’ 와 참여 흐름(코드만 보낸 답 —
// 흐름이 닫힌 뒤에는 코드만 다시 보내도 참여 길이 아니다) 두 길에 같은 글이라 늘 되는 ‘가계부전환’ 만 적는다.
const KAKAO_JOIN_PICK_BUSY_V229162 = "그 가계부의 설정을 바꾸는 중이라 지금 가계부로 고르지 못했어요. 잠시 후 ‘가계부전환’ 으로 골라 주세요.";
// Codex 처음 검토(P2): 사람이 목록에서 고르는 길(번호·이름으로 고르기 — guided-flows.js 의 가계부 고르기, 만들기에서 같은 이름의 기존 가계부 고르기)은 그 가계부
// 잠금(방 연결이 표시를 읽고 선택을 비우는 동안 쥐는 것과 같은 household-settings-rmw:<가계부>) 안에서 표시를 지우고 선택을 쓴다. 예전에는 방 연결이 표시를 읽은
// 뒤 사람이 같은 가계부를 직접 고르면, 이어지는 연결 정리(value=eq.<가계부> PATCH)가 사람이 고른 선택을 비웠다. 잠금을 잡지 못하면(방 연결·설정 바꾸기 중) 쓰지 않고
// false — 부르는 곳이 흐름을 열어 둔 채 다시 골라 달라고 한다. 새로 만든 가계부를 고르는 길은 그 가계부에 이 사람의 자동 선택 표시가 있을 수 없어(자동 선택은
// 혼자인 소유자의 기존 가계부만 고른다) 잠그지 않는다(setKakaoSelectedHousehold). Codex 재검토(N6 P2): 초대코드로 이미 참여한 가계부를 다시 고르는 길(‘참여 CODE’ —
// 이미 구성원이면 그 가계부를 고른다)은 자동으로 고른 그 가계부일 수 있어 이 함수를 쓴다(예전에는 잠그지 않아 방 연결 정리와 겹칠 수 있었다). DB 호출은 잠금·가계부
// 확인·풀기 셋이 늘어난다.
async function setKakaoSelectedHouseholdLockedV229162(env, userId = "", householdId = "") {
  const uid = String(userId || "").trim();
  const hid = String(householdId || "").trim();
  if (!uid || !hid) return false;
  try {
    await withHouseholdDatabaseLease(env, hid, async ({ assertFresh }) => {
      assertFresh();
      // Codex 재검토(N3): 선택을 먼저 쓰고, 쓴 것이 확인된 뒤에만 표시를 지운다. 쓰기가 오류면 다시 읽어 확인하고, 아니면 표시를 그대로 둔 채 오류를 올린다.
      await confirmKakaoSelectionWriteV229162(env, uid, hid, async () => {
        await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({ key: kakaoSelectedHouseholdKey(uid), value: hid }),
        });
        return true;
      });
      await deleteKakaoAutoSelectedMarkAfterPickV229162(env, uid);
    });
    return true;
  } catch (err) {
    if (kakaoAutoSelectBusyV229162(err) || /settings_rmw_household_missing/.test(safeError(err))) return false;
    throw err;
  }
}
// 2-5: 방 연결(bindKakaoGroupByInviteCode)이 그 가계부 잠금 안에서 연결 줄을 쓰기 전에 부른다. 그 가계부를 자동으로 고른 사람의 선택을(값이 아직 그
// 가계부일 때만) 비우고 표시를 지운다 — 표시 읽기 1번(51개까지), 표시가 있으면 선택 PATCH 1번·표시 DELETE 1번(한 번에 50개). 50개를 넘으면 50개를
// 정리한 뒤 던진다(연결하지 않는다 — 다시 시도하면 나머지를 이어서 지운다). 사람이 직접 고른 선택(표시 없음)은 건드리지 않는다. 읽기·쓰기 실패는 던진다.
async function clearKakaoAutoSelectionsForHouseholdV229162(env, householdId = "", assertFresh = () => {}) {
  const hid = String(householdId || "").trim();
  if (!hid) return 0;
  const pattern = `${KAKAO_AUTO_SELECTED_PREFIX_V229162.replace(/_/g, "\\_")}*`;
  const marks = await supabase(env, `/rest/v1/accountbook_settings?select=key&key=like.${encodeURIComponent(pattern)}&value=eq.${encodeURIComponent(hid)}&order=key.asc&limit=${KAKAO_AUTO_SELECT_MARK_LIMIT_V229162 + 1}`, { method: "GET" });
  if (!Array.isArray(marks)) throw new Error("kakao_auto_select_marks_invalid");
  const keys = marks.map((mark) => String(mark?.key || "")).filter((key) => key.startsWith(KAKAO_AUTO_SELECTED_PREFIX_V229162) && key.length > KAKAO_AUTO_SELECTED_PREFIX_V229162.length).slice(0, KAKAO_AUTO_SELECT_MARK_LIMIT_V229162);
  if (keys.length) {
    const list = (items) => items.map((key) => encodeURIComponent(postgrestQuotedValueV22979(key))).join(",");
    const selections = keys.map((key) => kakaoSelectedHouseholdKey(key.slice(KAKAO_AUTO_SELECTED_PREFIX_V229162.length)));
    assertFresh();
    await supabase(env, `/rest/v1/accountbook_settings?key=in.(${list(selections)})&value=eq.${encodeURIComponent(hid)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ value: "" }) });
    assertFresh();
    await supabase(env, `/rest/v1/accountbook_settings?key=in.(${list(keys)})&value=eq.${encodeURIComponent(hid)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
  }
  if (marks.length > KAKAO_AUTO_SELECT_MARK_LIMIT_V229162) throw new Error("kakao_auto_select_marks_overflow");
  return keys.length;
}

// V22.9.181 R2: editWindowKey(카카오 사용자 키)를 받으면 고를 가계부가 있음을 확인한 뒤, 고르거나 목록을 열기 전에 열린 수정 창을 닫는다(edit-session-v4.js
// closeKakaoEditWindowV229181). 닫지 못하면 아무것도 고르거나 묻지 않는다. 이 말을 열린 창에 이미 물은 길은 빈 글을 준다(창이 없거나 닫혔다 — DB 를 다시 부르지 않는다).
async function beginKakaoHouseholdChoice(env, { user, payload, households = [], action = "select", origin = "", groupKey = "", forceChoice = false, selectedHouseholdId = "", editWindowKey = "" } = {}) {
  // V22.9.37 감사 H10: 초대코드는 웹 참여자 화면처럼 소유자·관리자만 본다. 참여만 한 가계부는 초대 후보에서 뺀다.
  const candidates = ["bind", "invite"].includes(action) ? kakaoManageableHouseholds(households) : kakaoActiveHouseholds(households);
  if (!candidates.length) {
    if (action === "bind") return {
      text: [
        "👥 이 단톡방에 연결할 수 있는 내 가계부가 없어요.",
        "가계부 소유자 또는 관리자가 새 가계부를 만들거나 초대코드로 연결해 주세요.",
      ].join("\n"),
      quickReplies: dedupeQuickReplies([["가계부만들기", "가계부만들기"], ["초대코드참여", "초대코드참여"]]),
    };
    if (action === "invite" && kakaoActiveHouseholds(households).length) return { text: kakaoInviteNotAllowedText(), quickReplies: [["도움말 보기", "도움말 보기"]] };
    // V22.9.148(Codex 검토): 가계부가 없는 사람의 ‘다른 가계부’·초대 명령도 같은 첫 안내를 낸다 — 관제는 첫 안내(FIRST_CONTACT/clarify)로 센다
    // (skill-handler.js kakaoFirstContactReplyV229148 와 같은 표시. 예전에는 이 길만 표시가 없어 UNKNOWN/ok 였다).
    const text = kakaoStartText(false);
    markKakaoNluOutcomeV229148(env, "first_contact", text);
    return { text, quickReplies: kakaoStartQuickReplies(false) };
  }
  const editWindow = await closeKakaoEditWindowV229181(env, editWindowKey, payload);
  if (!editWindow.ok) {
    markKakaoNluOutcomeV229148(env, "read_failed", KAKAO_EDIT_WINDOW_STUCK_TEXT_V229181);
    return { text: KAKAO_EDIT_WINDOW_STUCK_TEXT_V229181, quickReplies: [["취소", "취소"]], stuckV229181: true };
  }
  if (candidates.length === 1 && !forceChoice) {
    const chosen = candidates[0];
    // V22.9.162 ⑤ K3 #4: 바로 고르기는 그 가계부 잠금 안에서 방 흔적을 다시 보고, 처음 읽은 선택 값(selectedHouseholdId) 그대로일 때만 쓴다
    // (kakaoPickSoleHouseholdV229162). 흔적이 있거나·그사이 바뀌었거나·잠금을 잡지 못하면 아래 목록으로 묻는다(예전 forceChoice 와 같은 답).
    if (action === "select" && await kakaoPickSoleHouseholdV229162(env, { user, household: chosen, startSelected: selectedHouseholdId })) {
      return { text: `✅ ‘${chosen.name}’ 가계부를 선택했어요.\n\n이후 기록·예산·요약은 이 가계부 기준으로 처리합니다.${editWindow.line ? `\n${editWindow.line}` : ""}`, quickReplies: kakaoStartQuickReplies(true) };
    }
    if (action === "invite") return { text: kakaoInviteManagementText(chosen, origin), quickReplies: [["단톡방연결", "단톡방연결"], ["도움말 보기", "도움말 보기"]] };
    if (action === "bind") {
      const result = await bindKakaoGroupByInviteCode(env, user, groupKey, chosen.invite_code || "");
      if (result.ok) return { text: await kakaoRoomBindDoneText(env, chosen), quickReplies: [["기록방법", "기록방법"], ["이번달요약", "이번달요약"]] };
      return { text: "단톡방 연결을 완료하지 못했어요. 초대코드를 확인해 주세요.", quickReplies: [["단톡방연결", "단톡방연결"]] };
    }
  }
  await saveKakaoFlowState(env, user.id, payload, {
    flow: "household_choice",
    step: "choose",
    data: { action, household_ids: candidates.map((h) => h.id), group_key: groupKey || "" },
  });
  const title = action === "bind" ? "이 단톡방에 연결할 가계부를 선택해 주세요." : action === "invite" ? "초대코드를 확인할 가계부를 선택해 주세요." : "카카오 챗봇 계정에서 사용할 가계부를 선택해 주세요.";
  const guide = candidates.length === 1
    ? "확인하려면 1번 또는 가계부 이름을 입력해 주세요."
    : "번호 또는 가계부 이름을 입력해 주세요.";
  return {
    text: [title, "", ...kakaoHouseholdListLines(candidates), "", guide, action === "select" ? "선택 전에는 기록·예산·초대코드를 임의의 가계부로 처리하지 않습니다." : "", editWindow.line].filter(Boolean).join("\n"),
    quickReplies: [...kakaoHouseholdChoiceQuickReplies(candidates), kakaoQr("취소", "취소")].filter(Boolean),
  };
}

// V22.9.79 감사 B-10: 연결이 없는 방의 상태 한 줄. 방의 실제 상태(retired 해제·삭제된 방 / preparing 첫 기록으로 가계부를 만드는 중 /
// 그 밖 = 아직 한 번도 연결된 적 없음)와 이 말이 기록이었는지(writeRejected)를 따른다. 예전에는 기록이 막히면 늘 "기존 연결 가계부가
// 삭제됐거나 해제된 방이라"라고 했다 — 한 번도 연결된 적 없는 방이나 가계부를 만드는 중인 방에도 그렇게 말해 틀렸다.
function kakaoUnlinkedRoomStateLine(options = {}) {
  const writeRejected = options?.writeRejected === true;
  const retired = options?.retired === true;
  const preparing = options?.preparing === true && !retired;
  if (retired) return writeRejected ? "기존 연결 가계부가 삭제됐거나 연결이 해제된 방이라 방금 기록은 어디에도 저장하지 않았어요."
    : "기존 연결 가계부가 삭제됐거나 연결이 해제된 방이라 기록을 보내도 자동으로 다시 만들지 않아요.";
  if (preparing) return writeRejected ? "이 방의 공동 가계부를 만드는 중이라 방금 기록은 아직 저장하지 않았어요. 잠시 뒤 같은 내용을 다시 보내 주세요."
    : "이 방의 공동 가계부를 만드는 중이에요. 첫 기록 저장이 끝나면 바로 쓸 수 있어요. 잠시 뒤 다시 확인해 주세요.";
  return writeRejected ? "이 방에는 아직 가계부가 없어 방금 기록은 어디에도 저장하지 않았어요."
    : "‘커피 4500원’처럼 기록하면 이 방 가계부가 바로 만들어져요.";
}

// V22.9.132 G-1(사용자 2026-11-20): 가계부가 삭제됐거나 연결이 해제된 방에서 다시 시작하는 두 길과 그 단추. 기록이 거절될 때의 답
// (kakao/group-links-first-record.js)·조회 답(아래 kakaoUnlinkedGroupStartText)·도움말 첫 화면의 상태 한 줄(kakao/skill-handler.js)이 같은 길을 말한다.
// ‘단톡방연결’ 은 내가 주인·관리자인 가계부를 골라 붙인다.
// V22.9.133(사용자 2026-11-20 물음 창 "한 번 눌러 새로 시작"): 새로 시작하는 길을 단추 하나로 줄였다 — ‘이 방에서 새로 시작’ 을 누르면 새 가계부를
// 만들고 이 방에 연결한다(kakao/group-links-first-record.js restartKakaoRoomV229133, 누른 사람이 소유자). 기록을 보내는 것만으로는 여전히 다시 만들지
// 않는다. 이름을 정해 만드는 예전 길(‘가계부만들기’ → 이름 → ‘연결하기’)도 그대로 된다 — 안내와 단추에서만 뺐다.
// 단추 이름 = 보내는 말이다(단톡방의 카드 단추는 이름을 그대로 보낸다 — 14자 이하).
const KAKAO_ROOM_RESTART_COMMAND_V229133 = "이 방에서 새로 시작";
const KAKAO_RETIRED_ROOM_RESTART_LINES_V229132 = [
  `이 방에서 새로 시작하려면 ‘${KAKAO_ROOM_RESTART_COMMAND_V229133}’ 을 눌러 주세요(이 말을 보내도 돼요). 누른 분이 새 가계부의 소유자가 돼요.`,
  "쓰던 가계부를 다시 붙이려면 그 가계부의 주인·관리자가 ‘단톡방연결’ 을 보내 주세요.",
];
const KAKAO_RETIRED_ROOM_RESTART_REPLIES_V229132 = [[KAKAO_ROOM_RESTART_COMMAND_V229133, KAKAO_ROOM_RESTART_COMMAND_V229133], ["단톡방연결", "단톡방연결"]];
// 그 말인지: 띄어쓰기, 앞뒤의 따옴표(안내문이 ‘ ’ 로 싸서 적는다), 끝의 마침표·느낌표·물결만 다른 것까지. 정확히 그 말일 때만이다 — ‘시작’ 이 든 다른 말은
// 예전 처리 그대로다.
function isKakaoRoomRestartCommandV229133(text = "") {
  const bare = String(text || "").replace(/\s+/g, "").replace(/^[‘’'"“”`]+/, "").replace(/[‘’'"“”`.!~]+$/, "");
  return bare === KAKAO_ROOM_RESTART_COMMAND_V229133.replace(/\s+/g, "");
}

function kakaoUnlinkedGroupStartText(households = [], origin = "", options = {}) {
  const manageable = kakaoManageableHouseholds(households);
  // V22.9.67: 단톡방 안내는 짧게. 자세한 설명은 버튼형 사용 설명서에 둔다.
  // V22.9.68 감사(단톡방 2): 안내는 방의 실제 상태를 따른다. 해제·삭제된 방(retired)에는 자동 준비를 약속하지 않고, 기록이 아닌
  // 말(writeRejected 아님)에는 "방금 기록"이라고 하지 않는다. V22.9.79 감사 B-10: 만드는 중인 방(preparing)과 한 번도 연결된 적 없는
  // 방도 각자의 상태로 말한다(kakaoUnlinkedRoomStateLine).
  const preparing = options?.preparing === true && options?.retired !== true;
  return [
    "이 단톡방에 연결된 가계부가 없습니다.",
    kakaoUnlinkedRoomStateLine(options),
    // V22.9.132 G-1: 삭제·해제된 방에는 새로 시작하는 길도 적는다(아래 줄은 쓰던 가계부를 붙이는 길 — 예전 그대로).
    options?.retired === true ? KAKAO_RETIRED_ROOM_RESTART_LINES_V229132[0] : "",
    preparing ? "" : "쓰던 가계부를 붙이려면 주인·관리자가 ‘단톡방연결 초대코드’를 보내 주세요.",
  ].filter(Boolean).join("\n");
}

function kakaoDirectStartText(current = null, households = []) {
  if (!current) return kakaoStartText(false);
  const lines = households.length > 1 ? ["", "카카오 챗봇 기준 내 가계부", ...kakaoHouseholdListLines(households)] : [];
  return [
    `📒 현재 선택 가계부: ${current.name}`,
    `내 권한: ${userHouseholdRoleLabel(current.role || "member")}`,
    ...lines,
    "",
    "기록·예산·요약 응답에는 처리된 가계부 이름을 함께 표시합니다.",
    households.length > 1 ? "다른 가계부를 쓰려면 ‘가계부전환’을 입력해 주세요." : "",
  ].filter(Boolean).join("\n");
}

function kakaoStartText(hasHousehold = false, householdName = "") {
  if (!hasHousehold) return [
    "친구와 함께 말 한마디로 기록하는 말해가계부입니다.",
    "‘커피 4500원’처럼 첫 기록을 보내면 바로 시작돼요.",
    "다른 가계부는 ‘가계부만들기’·‘초대코드참여’로 열어요.",
  ].join("\n");
  return [
    `📒 ${householdName || "가계부"}에서 무엇을 해볼까요?`,
    "",
    "말 한마디로 기록·예산·요약을 바로 사용할 수 있어요.",
    "단톡방 첫 기록은 공동 가계부를 준비합니다. 기존 가계부를 연결할 때는 소유자·관리자가 초대코드를 사용해요.",
  ].join("\n");
}

function parseKakaoCreateKind(text = "") {
  const t = normalizeText(text).replace(/^가계부 종류\s*/, "").replace(/[·ㆍ]/g, " ").replace(/\s+/g, " ").trim();
  const compact = t.replace(/\s+/g, "");
  const numbered = {
    "1": "가족 생활비", "1번": "가족 생활비", "첫번째": "가족 생활비", "첫째": "가족 생활비",
    "2": "부부·커플", "2번": "부부·커플", "두번째": "부부·커플", "둘째": "부부·커플",
    "3": "모임 회비", "3번": "모임 회비", "세번째": "모임 회비", "셋째": "모임 회비",
    "4": "여행 경비", "4번": "여행 경비", "네번째": "여행 경비", "넷째": "여행 경비",
    "5": "직접 입력", "5번": "직접 입력", "다섯번째": "직접 입력", "다섯째": "직접 입력",
  };
  if (numbered[compact]) return numbered[compact];
  const map = {
    "가족 생활비": "가족 생활비", "가족": "가족 생활비", "생활비": "가족 생활비", "우리집": "가족 생활비", "우리 집": "가족 생활비",
    "부부 커플": "부부·커플", "부부": "부부·커플", "커플": "부부·커플", "둘이": "부부·커플",
    "모임 회비": "모임 회비", "모임": "모임 회비", "회비": "모임 회비", "동호회": "모임 회비", "친목": "모임 회비",
    "여행 경비": "여행 경비", "여행": "여행 경비", "여행비": "여행 경비", "휴가": "여행 경비",
    "직접 입력": "직접 입력", "직접": "직접 입력", "일반": "직접 입력", "기타": "직접 입력", "개인": "직접 입력", "그냥": "직접 입력",
  };
  return map[t] || "";
}

function kakaoCreateKindPromptText(prefix = "") {
  return [
    prefix,
    "어떤 용도로 쓸 가계부인가요?",
    "",
    "1. 가족 생활비 — 우리집 생활비와 공동지출",
    "2. 부부·커플 — 둘이 함께 쓰는 가계부",
    "3. 모임 회비 — 동호회·친구 모임 비용",
    "4. 여행 경비 — 여행 기간의 공동 비용",
    "5. 직접 입력 — 개인·기타 목적",
    "",
    "종류를 고르기 어렵다면 원하는 가계부 이름을 바로 보내도 돼요.",
    "예: 우리집 가계부, 캠핑모임 회비",
  ].filter(Boolean).join("\n");
}

function isKakaoCreateKindOptionsRequest(text = "") {
  const t = normalizeText(text).replace(/\s+/g, " ").trim();
  return /^(선택|종류|목록|예시|선택지)$/.test(t) || /(어떤|무슨|뭐|무엇).*(선택|종류|가계부|있)/.test(t) || /(선택|종류).*(뭐|무엇|알려|보여|있)/.test(t) || /뭐가 있어|어떤 게 있어|어떤게 있어/.test(t);
}

// V22.9.181 R3(B10-12): 어느 물음에나 쓰는 승낙만. 가계부 만들기에만 뜻이 있는 말(‘이 이름으로 만들기’·‘만들어줘’·‘생성’)은 예산 확인·단톡방 연결 확인의 승낙이 아니다 — 예전에는 대화에 남은
// 만들기 단추를 누르면 지금 묻는 예산이 저장되거나, 만들기 단추를 두 번 누르면 묻지 않고 단톡방의 가계부가 새 가계부로 바뀌었다.
function isKakaoPlainYesV229181(text = "") {
  const t = normalizeText(text).replace(/[.!?~]+$/g, "").replace(/\s+/g, " ").trim();
  return /^(이대로 해줘|이대로 진행|확인|확인했어|진행|진행해줘|좋아|좋아요|그래|그래요|맞아|맞아요|네|넵|예|응|ㅇㅇ|오케이|ok|okay)$/i.test(t);
}

function isKakaoCreateConfirmYes(text = "") {
  const t = normalizeText(text).replace(/[.!?~]+$/g, "").replace(/\s+/g, " ").trim();
  return isKakaoPlainYesV229181(t) || /^(이 이름으로 만들기|이대로 만들기|만들기|만들어줘|만들어 주세요|생성|생성해줘|생성해 주세요)$/.test(t);
}

function isKakaoCreateConfirmNo(text = "") {
  const t = normalizeText(text).replace(/[.!?~]+$/g, "").replace(/\s+/g, " ").trim();
  // V22.9.185 N25: ‘아니야’·‘싫어’·‘ㄴㄴ’ 도 거절이다 — 이름 확인에서 ‘가계부 이름을 ‘아니야’로 바꿔서 만들까요?’ 라고 물었다.
  return /^(아니|아니요|아냐|안돼|안 돼|다시|바꿀래|이름 바꿀래|다른 이름|이름 다시 입력|이름 바꾸기|이름 수정)$/i.test(t) || isKakaoNoTalkV229185(t);
}

function isKakaoReservedCreateFlowReply(text = "") {
  const t = normalizeText(text).replace(/[.!?~]+$/g, "").replace(/\s+/g, " ").trim();
  return isKakaoCreateConfirmYes(t) || isKakaoCreateConfirmNo(t) || /^(선택|종류|목록|예시|선택지|종류 다시 선택|종류 선택|다시 선택|취소|그만|중단)$/.test(t);
}

function inferKakaoCreateKind(text = "") {
  const t = normalizeText(text).replace(/\s+/g, " ").trim();
  if (/(여행|휴가|캠핑|출장|제주|해외)/.test(t)) return "여행 경비";
  if (/(모임|회비|동호회|친목|계모임|동창|친구들)/.test(t)) return "모임 회비";
  if (/(부부|커플|신혼|우리 둘|둘이)/.test(t)) return "부부·커플";
  if (/(우리집|우리 집|가족|생활비|집안|육아|자녀)/.test(t)) return "가족 생활비";
  if (/(그냥|일반|개인|기타|내 가계부|나의 가계부)/.test(t)) return "직접 입력";
  return "";
}

// H13: 이름은 기호를 지우지 않되, 글자·숫자가 둘은 있어야 "의미 있는 2~40자"다(예전에는 기호를 지운 뒤 길이를 봤다).
function hasMeaningfulHouseholdName(text = "") {
  return String(text || "").replace(/[^\p{L}\p{N}]/gu, "").length >= 2;
}

function plausibleHouseholdNameAtKindStep(text = "") {
  const t = normalizeHouseholdNameText(text);
  if (!t || !hasMeaningfulHouseholdName(t) || isKakaoCreateKindOptionsRequest(t) || isKakaoReservedCreateFlowReply(t) || isUnsafeKakaoNameInputV2254(t)) return "";
  if (/^(선택|종류|가계부|그냥|아무거나|모르겠어|모름|다시|\d{1,2}\s*번?)$/.test(t)) return "";
  if (parseKakaoCreateKind(t)) return "";
  if (parseAmountValue(t) > 0 || isKakaoFlowCancelCommand(t)) return "";
  if (t.length < 2 || t.length > 40) return "";
  if (!/[가-힣A-Za-z0-9]/.test(t)) return "";
  return t.slice(0, 40);
}

function suggestedHouseholdName(kind = "", nickname = "") {
  if (kind === "가족 생활비") return "우리집 생활비";
  if (kind === "부부·커플") return "우리 둘 가계부";
  if (kind === "모임 회비") return "우리 모임 회비";
  if (kind === "여행 경비") return "우리 여행 경비";
  return `${nickname || "우리"} 가계부`;
}

function sanitizeHouseholdNameInput(text = "") {
  // V22.9.37 감사 H13: 이름은 거래 문장 정규화를 거치지 않는다("원정대"→"원대"). 판정 함수들은 스스로 정규화한다.
  const t = normalizeHouseholdNameText(text).replace(/^(가계부 이름|이름|제목)\s*/, "").trim();
  if (t.length < 2 || t.length > 40 || !hasMeaningfulHouseholdName(t)) return "";
  if (isExplicitKakaoTopLevelCommandV2254(t) || isKakaoReservedCreateFlowReply(t) || parseKakaoCreateKind(t) || isUnsafeKakaoNameInputV2254(t)) return "";
  if (/^\d{1,2}\s*번?$/.test(t)) return "";
  return t.slice(0, 40);
}

// 웹 폼 전용. `parseKakaoCreateKind`와 생성 흐름 예약어는 카카오 대화에서
// "가족"이 이름인지 종류 선택지인지 구분하기 위한 장치인데, 폼에는 그 모호함이
// 없다. 이 둘을 그대로 적용하면 `가족 생활비`, `생활비`, `모임`, `여행` 같은
// 가장 자연스러운 이름이 거부된다. 봇 명령어 충돌과 안전성 검사는 유지한다.
function sanitizeWebHouseholdNameInput(text = "") {
  const t = normalizeHouseholdNameText(text).replace(/^(가계부 이름|이름|제목)\s*/, "").trim();
  if (t.length < 2 || t.length > 40 || !hasMeaningfulHouseholdName(t)) return "";
  if (isExplicitKakaoTopLevelCommandV2254(t) || /https?:|[<>\r\n]/i.test(t)) return "";
  if (/^\d{1,2}\s*번?$/.test(t)) return "";
  return t.slice(0, 40);
}

function parseBareInviteCode(text = "") {
  const t = normalizeText(text).replace(/^(초대코드|코드)\s*/, "").trim();
  return /^[A-Z0-9]{5,12}$/i.test(t) ? t.toUpperCase() : "";
}

// V22.9.122 AZ-1(출시 전 점검 2026-11-14): ‘초대코드 HOME2265’(그 코드로 참여하려는 말)가 초대코드 보기로 읽혀 보낸 사람 자기 가계부의 초대코드를 보여 줬다
// (가계부 없는 방이면 방 전체에). 초대코드·참여코드 바로 뒤에 위 코드 꼴(영문·숫자 5~12자)만 있으면 그 코드로 참여한다. ‘초대코드’·‘초대코드 보여줘’는 예전처럼 보기다.
function parseInviteCodeJoinCommand(text = "") {
  const m = normalizeText(text).trim().match(/^(?:초대|참여)\s*(코드.*)$/);
  return m ? parseBareInviteCode(m[1]) : "";
}

// V22.9.167 검토 R1-2: 적은 분류 이름을 별칭을 쓰기 전까지만 다듬는다(아래 normalizeBudgetCategoryInput 은 여기에 별칭을 쓴다). 분류 해석(resolveBudgetCategoryName)이
// 이 이름을 먼저 본다.
function kakaoBudgetCategoryWordsV229167(value = "") {
  // 이 함수는 두 번 거친다(명령 파서에서 한 번, 분류 해석에서 또 한 번).
  // 첫 번째가 내놓은 "__total"을 두 번째가 다시 정규화하면 밑줄이 지워져
  // "total"이 되고, 그러면 "전체 예산설정 300만원"이 분류를 못 찾는다.
  if (String(value || "") === "__total") return "__total";
  const raw = normalizeText(value)
    .replace(/^예산 카테고리\s*/, "")
    .replace(/\s*예산$/, "")
    .trim();
  if (/^(전체|전체 월|월 전체|총|총액)$/.test(raw)) return "__total";
  return raw;
}
function normalizeBudgetCategoryInput(value = "") {
  const raw = kakaoBudgetCategoryWordsV229167(value);
  return raw === "__total" ? raw : KAKAO_BUDGET_CATEGORY_ALIASES_V229167[raw] || raw;
}

// V22.9.167 K1: 분류 별칭 표를 함수 밖으로 꺼내 분류 물음(skill-handler.js resolveKakaoAskCategoryV229162)도 같은 표를 쓴다. ‘카페’ 를 더했다
// (‘카페 예산 5만원’ 이 ‘등록된 카테고리를 찾지 못했어요’ 였다 — 기본 분류 이름은 ‘카페/간식’).
const KAKAO_BUDGET_CATEGORY_ALIASES_V229167 = Object.freeze({
  "교통비": "교통", "병원비": "의료/병원", "의료": "의료/병원", "교육비": "교육/학습",
  "문화 여가": "문화/여가", "여가": "문화/여가", "카페 간식": "카페/간식", "카페": "카페/간식",
  "주거 월세": "주거/월세", "가족 용돈": "가족/용돈", "세금 수수료": "세금/수수료",
});
function kakaoCategoryAliasV229167(value = "") {
  const key = normalizeText(value);
  return KAKAO_BUDGET_CATEGORY_ALIASES_V229167[key] || key;
}

// V22.9.167 K1(A·K — 12-09 후보 재현): ‘예산’ 낱말을 조사·붙여 쓴 꼴까지 본다. 예전 판정(홀로 쓴 ‘예산’)은 ‘예산을 100만원으로’·‘식비 예산은 30만원’·
// ‘식비예산은 30만원’ 을 예산 말로 보지 않아 100만원·30만원 지출로 저장했다. 이제 ‘예산’ 바로 뒤의 조사 하나(은·는·을·를·이·가·도·으로)와 앞에 붙여 쓴
// 이름(‘식비예산’·‘외식예산’)까지 예산 낱말이다 — 금액이 있으면 기록으로 넘기지 않는다(설정하거나 예산 안내). ‘예산안’ 처럼 뒤에 다른 글자가 붙은 낱말은
// 아니다(‘예산안 책 15000’ 은 예전처럼 기록). 기록으로 넘기지 않는 판정(request-guards.js 강한 기록 판정·skill-handler.js 예산 백스톱)이 함께 쓴다.
// V22.9.167 검토 R1-3: ‘예산’ 앞에 붙여 쓴 한글 말은 분류 이름(기본 분류 — 수입 이름은 빼고 카카오 기본 ‘기타지출’ 을 더함)·분류 별칭·전체 말(월·전체·총·한달)·
// 달 말(이번달 …·N월)일 때만 예산 낱말이다. 그 밖의 앞말은 글 전체가 예산 명령 꼴(앞의 달 말 + ‘이름예산(+조사)’ + 금액 하나 + 정하는·정했다는·묻는 꼬리 —
// ‘모임비예산은 5만원’ 처럼 사용자 분류 이름일 수 있는 글)일 때만 예산 낱말이다. 예전(K1)에는 앞말을 가리지 않아 ‘저예산 영화표 12000’ 이 분류 안내로 끝났다(운영
// V22.9.166 = 지출/문화/여가 12,000 — 다시 그렇게 저장한다). 한글이 없는 앞말(‘OTT예산’)은 K1 그대로다.
// V22.9.167 검토 R1-4: ‘예산’(또는 그 조사) 바로 뒤에 숫자로 시작하는 금액을 붙여 쓴 꼴(‘예산이60만원이야’·‘식비 예산을80만원으로’)도 띄어 쓴 꼴과 같이 본다 — 뒤에
// 붙은 글이 금액 자리(moneyTokenSpans)로 시작할 때만(‘예산2호점’ 은 아니다). 한글 수(‘예산이십만원’ — 조사 ‘이’ 와 수 ‘이십’ 이 겹친다)는 붙여 쓴 꼴로 보지 않는다
// (금액 읽기를 넓히지 않는다).
// V22.9.167 검토 R2-11: 원화 기호를 붙여 쓴 금액(‘식비 예산을₩80000’ — 다듬은 글 ‘예산을원80000’)도 띄어 쓴 꼴(‘식비 예산을 ₩80000’ — 분류 안내, 저장 0)과 같이 본다 —
// 예전(R1-4)에는 기호 앞에 빈칸이 없으면 예산 낱말이 아니어서 80,000원 지출로 저장됐다. 금액 읽기는 그대로다(기호 뒤 숫자가 금액 자리로 시작할 때만).
// V22.9.180: ‘예산’ 바로 뒤에 정하는 말(설정·저장·등록·변경·수정)을 붙여 쓰고 그 뒤가 빈칸이나 끝인 꼴(‘예산설정 50만원’·‘식비 예산설정 30만원’·‘예산설정 식비 30만원’)도
// 띄어 쓴 꼴(‘예산 설정 …’)과 같은 예산 낱말이다. 예전에는 이 꼴이 예산 낱말이 아니어서 단톡방의 방 기록 길이 50만 원 지출로 저장했고(1:1 은 예산 처리기가 먼저 받았다),
// ‘예산설정 식비 30만원’ 은 1:1 에서도 지출이 됐다. 정하는 말 뒤에 다른 글자가 붙으면(‘예산설정회의 …’) 예전처럼 예산 낱말이 아니다. 금액 읽기는 그대로다.
// Codex 처음 검토 P1-1·재검토 P1: 붙여 쓴 꼴은 금액이 든 조각이 하나인 글에서만 예산 낱말이다(아래 kakaoBudgetMoneyPiecesV229180·kakaoBudgetWordsV229167) — 여러 건 글
// (‘커피 4700원\n예산설정 회의 다과 30000원’)은 예전처럼 기록이다(예산 낱말이면 글 전체가 기록으로 가지 않아 보통 지출까지 저장되지 않았다). 한 조각에 금액 자리가
// 둘인 한 줄 명령(‘예산설정 50만원 2027 1월’·‘예산변경 30만원 50만원으로’)은 여러 건 글이 아니라 예산 말이다(금액 자리 수로 보면 두 지출로 저장됐다).
// 조각 경계 = 줄 바꿈·쉼표(숫자 사이 제외)·세미콜론·가운뎃점·띄운 빗금·문장 끝·이음말 — 해석기의 기록 조각(nlu/transaction-parser.js splitTransactionClauses)과 같은 경계다.
const KAKAO_BUDGET_PIECE_END_V229180 = /\r?\n|(?<!\d)[,，]|[,，](?!\d)|[;；·]|(?<=\s)\/|\/(?=\s)|[.!?](?=\s|$)|(?<=^|\s)(?:그리고|또|추가로|다음으로)\s|(?<=[가-힣]{2})(?:랑|하고)\s/;
// 받은 글(줄 바꿈이 남은 글 — 다듬으면 줄 바꿈이 빈칸이 된다)에서 금액 자리가 든 조각 수.
function kakaoBudgetMoneyPiecesV229180(raw = "") {
  return String(raw || "").split(KAKAO_BUDGET_PIECE_END_V229180).filter((piece) => moneyTokenSpans(piece).length > 0).length;
}
const KAKAO_BUDGET_GLUED_VERB_V229180 = /^(?:설정|저장|등록|변경|수정)(?=\s|$)/;
const KAKAO_BUDGET_WORD_AT_V229167 = /(^|\s)(\S*?)예산(?:은|는|을|를|이|가|도|으로)?(?=\s|$|\d|원\d|(?:설정|저장|등록|변경|수정)(?:\s|$))/g;
const KAKAO_BUDGET_PREFIX_MONTH_V229167 = /^(?:20\d{2}년|재작년|작년|올해|금년|내년)?\d{1,2}월$/;
const KAKAO_BUDGET_HEAD_MONTH_V229167 = /^(?:이번\s?달|이달|다음\s?달|지난\s?달|저번\s?달|지지난\s?달|저저번\s?달|한\s?달|(?:(?:20\d{2}년|재작년|작년|지난\s?해|올해|금년|내년|다음\s?해)\s?)?\d{1,2}\s?월)$/;
let kakaoBudgetPrefixWordsV229167 = null; // 처음 쓸 때 만든다(기본 분류 목록은 다른 모듈의 값이다)
function kakaoBudgetPrefixOkV229167(name = "") {
  if (!name || !/[가-힣]/.test(name) || KAKAO_BUDGET_PREFIX_MONTH_V229167.test(name)) return true;
  kakaoBudgetPrefixWordsV229167 ||= new Set([
    ...DEFAULT_CATEGORIES.filter((item) => !["급여", "상여/보너스", "용돈수입", "환급", "이자배당", "부업/매출"].includes(item)), "기타지출",
    ...Object.keys(KAKAO_BUDGET_CATEGORY_ALIASES_V229167).filter((item) => !/\s/.test(item)),
    "월", "전체", "총", "한달", "이번달", "이달", "다음달", "지난달", "저번달", "지지난달", "저저번달",
  ].map((item) => normalizeText(item)));
  return kakaoBudgetPrefixWordsV229167.has(name);
}
// 글 전체가 예산 명령 꼴인가(위 R1-3 — 목록 밖 앞말의 예산 낱말 m 을 볼 때만).
function kakaoBudgetWholeCommandV229167(t = "", m = null) {
  const head = t.slice(0, m.index).trim();
  if (head && !KAKAO_BUDGET_HEAD_MONTH_V229167.test(head)) return false;
  // V22.9.180: 예산 낱말에 붙여 쓴 정하는 말(‘모임비예산설정 5만원’)은 떼고 본다 — ‘모임비예산 5만원’ 과 같다.
  const rest = t.slice(m.index + m[0].length).replace(KAKAO_BUDGET_GLUED_VERB_V229180, "");
  const spans = moneyTokenSpans(rest);
  if (spans.length !== 1 || rest.slice(0, spans[0].start).trim()) return false;
  const tail = rest.slice(spans[0].end);
  return !tail.trim() || KAKAO_BUDGET_SET_TAIL_V229167.test(tail) || KAKAO_BUDGET_STATED_TAIL_V229167.test(tail) || KAKAO_BUDGET_ASK_TAIL_V229167.test(tail);
}
// 예산 낱말 바로 뒤에 붙여 쓴 금액(R1-4 — 숫자, 또는 R2-11 의 원화 기호를 다듬은 ‘원’ + 숫자)이 금액 자리로 시작하는가. 붙여 쓴 숫자가 없으면 null.
// V22.9.167 검토 R2-13: 금액 자리는 다음 예산 낱말 앞까지(until)의 글에서 본다 — 예전(R1-4)에는 예산 낱말마다 글 끝까지 다시 읽어 붙여 쓴 예산 후보가 여럿인 긴 글에서
// 길이 두 배에 시간이 네 배 가까이 늘었다(671자 약 15ms). 예산 낱말이 하나인 글은 예전과 같은 글을 읽는다.
function kakaoBudgetGluedAmountV229167(t = "", end = 0, until = t.length) {
  const won = t[end] === "원" && /\d/.test(t[end + 1] || "") ? 1 : 0;
  if (!won && !/\d/.test(t[end] || "")) return null;
  return moneyTokenSpans(t.slice(end + won, until))[0]?.start === 0;
}
// 다듬은 글(normalizeText)의 예산 낱말 자리들(위 두 조건을 지난 것만). pieces = 받은 글의 금액이 든 조각 수(kakaoBudgetMoneyPiecesV229180 — 모르면 1).
function kakaoBudgetWordsV229167(t = "", { pieces = 1 } = {}) {
  if (!t.includes("예산")) return [];
  const all = [...t.matchAll(KAKAO_BUDGET_WORD_AT_V229167)];
  return all.filter((m, i) => {
    if (kakaoBudgetGluedAmountV229167(t, m.index + m[0].length, i + 1 < all.length ? all[i + 1].index : t.length) === false) return false;
    // V22.9.180(Codex 처음 검토 P1-1·재검토 P1): 붙여 쓴 정하는 말(‘예산설정’)은 금액이 든 조각이 하나인 글에서만 예산 낱말이다(위 KAKAO_BUDGET_GLUED_VERB_V229180 설명).
    if (KAKAO_BUDGET_GLUED_VERB_V229180.test(t.slice(m.index + m[0].length)) && pieces > 1) return false;
    return kakaoBudgetPrefixOkV229167(m[2]) || kakaoBudgetWholeCommandV229167(t, m);
  });
}
// V22.9.180: rawText = 조각을 셀 받은 글(줄 바꿈이 남은 글 — 다듬은 글을 text 로 넘기는 곳이 준다). 없으면 text 에서 센다.
function hasKakaoBudgetWordV229167(text = "", { rawText } = {}) {
  const folded = foldInputWidth(String(text || ""));
  const pieces = kakaoBudgetMoneyPiecesV229180(rawText === undefined ? folded : foldInputWidth(String(rawText || "")));
  return kakaoBudgetWordsV229167(normalizeText(folded), { pieces }).length > 0;
}
// 금액 뒤에 붙는 ‘그렇게 정해 달라’ 는 꼬리 — 떼고 설정한다(‘예산 100만원으로 해줘’·‘예산 100만원 설정해줘’·‘예산 100만원이야’·‘예산 100만원으로’).
const KAKAO_BUDGET_SET_TAIL_V229167 = /^\s?(?:(?:으로|로)\s?)?(?:(?:해|바꿔|잡아|정해|올려|줄여|설정\s?해|변경\s?해|수정\s?해)\s?(?:줘|줘요|주세요)|설정|변경|이야|입니다|이에요|이요|요|임)?$/;
// 정했다고 알리는 꼬리(‘예산 100만원 잡음’·‘예산을 100만원으로 잡았어’)는 설정하지 않고 예산 안내로 답한다(예산 명령으로 받지 않는다 — 백스톱이 안내).
const KAKAO_BUDGET_STATED_TAIL_V229167 = /^\s?(?:(?:으로|로)\s?)?(?:잡음|잡았어요?|잡았음|정함|정했어요?|정했음|했어요?|했음|하기로\s?했어요?)$/;
// V22.9.167 검토 R1-1: 묻는 꼬리(‘예산 60만원이니’·‘식비 예산 30만원인가요’·‘… 30만원으로 할까’·‘… 40만원 맞아’·‘… 100만원이었나’)와 끝 물음표(전각 ‘？’ 포함 —
// 다듬은 글에서는 지워지므로 받은 글에서 본다)는 묻는 말이다 — 예산을 정하지 않는다(백스톱이 예산 안내로 답한다, 쓰기 0). 예전(K1)에는 ‘이번 달 예산이 60만원이야?’ 가
// 전체 예산 600,000원을 썼다(운영 V22.9.166 = 묻는 말 안내, 쓰기 0).
const KAKAO_BUDGET_ASK_TAIL_V229167 = /^\s?(?:(?:으로|로)\s?)?(?:(?:이|인|일)?(?:니|냐|나요|가요|까|까요)|인가|인지|(?:이었|였)(?:나|나요|니|어|어요|지|죠)?|(?:할|될|하면\s?될)까요?|맞(?:아|지|나|냐|니|죠|나요|아요|지요|는지|을까|을까요)?)$/;
// V22.9.167 검토 R2-1: 끝 물음표 뒤의 채팅 꾸밈(‘^^’·‘:)’·‘ㅎㅎ’·‘ㅋ’·‘~’·‘!’·하트·별·그림 글자)은 떼고 본다 — 예전(R1-1)에는 ‘이번 달 예산이 60만원이야?^^’·‘…? :)’ 가 묻는 말로
// 보이지 않아 전체 예산 600,000원을 썼다(운영 V22.9.166 = 묻는 말 안내, 쓰기 0). 물음표 뒤에 꾸밈 밖의 글자(낱말·숫자)가 오면 예전처럼 끝 물음표가 아니다.
const KAKAO_BUDGET_ASK_MARK_V229167 = /[?？](?:[\s?？!！.~ㅋㅎㅠㅜㅡ^;:)(\-_*♡♥☆★…'"]|\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D)*$/u;
// 예산 낱말을 ‘<앞 이름> 예산’ 꼴로 펴고(조사를 떼고 붙여 쓴 이름을 띄운다 — 바로 뒤에 붙인 금액도 띄운다), 맨 앞의 ‘한 달’ 과 금액 뒤 꼬리를 뗀다. 예산 낱말이 없으면 그대로 돌려준다.
function kakaoBudgetCommandShapeV229167(t = "", { pieces = 1 } = {}) {
  const words = kakaoBudgetWordsV229167(t, { pieces });
  if (!words.length) return { text: t, stated: false, asked: false };
  let shaped = "";
  let from = 0;
  for (const m of words) {
    const end = m.index + m[0].length;
    // V22.9.180: 붙여 쓴 정하는 말(‘예산설정’)도 띄운다 — 아래 예산 명령 읽기가 띄어 쓴 꼴(‘예산 설정 50만원’·‘예산 설정 식비 30만원’)로 읽는다.
    shaped += `${t.slice(from, m.index)}${m[1]}${m[2] ? `${m[2]} ` : ""}예산${/^(?:\d|원\d)/.test(t.slice(end, end + 2)) || KAKAO_BUDGET_GLUED_VERB_V229180.test(t.slice(end)) ? " " : ""}`;
    from = end;
  }
  shaped = `${shaped}${t.slice(from)}`.replace(/^한\s?달\s+/, "");
  const spans = moneyTokenSpans(shaped);
  const last = spans[spans.length - 1];
  if (last) {
    const tail = shaped.slice(last.end);
    if (KAKAO_BUDGET_STATED_TAIL_V229167.test(tail)) return { text: shaped, stated: true, asked: false };
    if (KAKAO_BUDGET_ASK_TAIL_V229167.test(tail)) return { text: shaped, stated: false, asked: true };
    if (tail && KAKAO_BUDGET_SET_TAIL_V229167.test(tail)) shaped = shaped.slice(0, last.end);
  }
  return { text: shaped.trim(), stated: false, asked: false };
}

// V22.9.144: 예산 말의 달 말 하나를 읽는다(아래 parseBudgetMonthHint 가 예전부터 보던 순서 그대로). { month: "YYYY-MM" } 이거나,
// 달 말이 있는데 1~12 밖이면(‘13월’·‘2027년 13월’·‘0월’) { invalid: true }, 달 말이 없으면 null.
function budgetMonthHintToken(t = "") {
  if (/다음달|다음 달/.test(t)) return { month: shiftMonthString(currentMonthKst(), 1) };
  // V22.9.81: ‘지지난달·저저번달’은 두 달 전이다. 예전에는 안의 ‘지난달’을 읽어 지난달로 보았고, 분류 이름에도 달 말이 남아
  // "지지난달 식비 예산 30만원"이 ‘등록된 카테고리를 찾지 못했어요’로 끝났다(아래 앞말 떼기·monthHint 도 같이 고침).
  if (/지지난\s*달|저저번\s*달/.test(t)) return { month: shiftMonthString(currentMonthKst(), -2) };
  if (/지난달|지난 달|저번달|저번 달/.test(t)) return { month: shiftMonthString(currentMonthKst(), -1) };
  // V22.9.144 V122:K-5: ‘내년 1월’·‘올해 12월’·‘작년 12월’ 처럼 해를 가리키는 말 + N월을 읽는다. 예전에는 해 말을 읽지 않아 아래 ‘가장 가까운
  // 해’ 규칙으로 보았다(12월에 보낸 ‘내년 7월’ = 올해 7월, 1월에 보낸 ‘작년 12월’ = 올해 12월). 해 말 바로 뒤에 달이 올 때만 읽는다
  // (‘내년 예산 200만원’ 처럼 달이 없으면 예전과 같다). 낱말은 기록 파서가 날짜 말로 보는 것과 같다(client/shared-input-parsers.js
  // explicitDateIntent — 재작년·작년·지난 해·올해·금년·내년·다음 해). ‘재작년’ 을 먼저 두어야 그 안의 ‘작년’ 으로 읽지 않는다.
  const yearWord = t.match(/(재작년|작년|지난\s*해|올해|금년|내년|다음\s*해)\s*(\d{1,2})월/);
  if (yearWord) {
    const month = Number(yearWord[2]);
    const shift = { 재작년: -2, 작년: -1, 지난해: -1, 올해: 0, 금년: 0, 내년: 1, 다음해: 1 }[yearWord[1].replace(/\s+/g, "")];
    if (month < 1 || month > 12) return { invalid: true };
    return { month: `${Number(currentMonthKst().slice(0, 4)) + shift}-${String(month).padStart(2, "0")}` };
  }
  const m = t.match(/(?:20(\d{2})년\s*)?(\d{1,2})월/);
  if (m) {
    // V22.9.76 감사 D-7: 연도 없이 쓴 달은 지금과 가장 가까운 해로 본다. 12월에 보낸 "1월 식비 예산"은 다음 해 1월이다
    // (예전: 지난 1월에 저장). 앞뒤 거리가 같으면(6개월) 앞날로 본다.
    let year = m[1] ? Number(`20${m[1]}`) : Number(currentMonthKst().slice(0, 4));
    const month = Number(m[2]);
    if (month < 1 || month > 12) return { invalid: true };
    if (!m[1]) { const diff = month - Number(currentMonthKst().slice(5, 7)); if (diff <= -6) year += 1; else if (diff > 6) year -= 1; }
    return { month: `${year}-${String(month).padStart(2, "0")}` };
  }
  return null;
}

// 달 말이 없거나 1~12 밖이면 예전처럼 이번 달이다(예산 현황 답은 그대로). 예산 설정은 1~12 밖의 달을 받지 않는다(parseDirectBudgetSetCommand).
function parseBudgetMonthHint(text = "") {
  return budgetMonthHintToken(normalizeText(text))?.month || currentMonthKst();
}

// V22.9.167 검토 R1-2: 명령이 적은 분류 이름(별칭을 쓰기 전)을 결과에 붙여 둔다 — 결과의 칸({ month, category, amount })은 그대로다(부르는 곳·검사가 보는 꼴).
const KAKAO_BUDGET_WORDS_OF_V229167 = new WeakMap();
function kakaoBudgetCategoryWordsOfV229167(command = null) {
  return command && typeof command === "object" ? KAKAO_BUDGET_WORDS_OF_V229167.get(command) || "" : "";
}
function kakaoBudgetCommandWithWordsV229167(command, words = "") {
  if (words && words !== "__total") KAKAO_BUDGET_WORDS_OF_V229167.set(command, words);
  return command;
}
// V22.9.167 검토 R1-1: 묻는 말(끝 물음표·묻는 꼬리 — 위 KAKAO_BUDGET_ASK_*)은 예산 설정 명령이 아니다. 해 말 예산 명령 판정(isKakaoBudgetYearMonthCommand — 달력 답을
// 건너뛸지)은 묻는 말도 예산 말로 본다(그래야 ‘내년 1월 식비 예산 22만원?’ 이 달력 답이 아니라 예산 안내로 간다).
function parseDirectBudgetSetCommand(text = "") {
  return kakaoBudgetSetCommandV229167(text, { askOk: false });
}
// V22.9.188(작은 고침 설계서 2절): ‘예산 10만원 올려줘’·‘식비 예산 5만원 줄여줘’ 는 그만큼 올리거나 줄여 달라는 말인데 예산이 그 금액(10만 원)으로 덮였다. ‘으로’ 가 없는 이 꼴은 정하지 않고
// 지금 예산을 알리며 정할 금액을 묻는다(‘60만원으로 올려줘’ 는 예전처럼 60만 원이다). 얼마로 정하는지 짐작해 쓰지 않는다. { command: 그 금액을 정하는 명령으로 읽은 것, up, asBefore = 앞 판도 정하는 말로 읽던 꼴 } 또는 null.
const KAKAO_BUDGET_SHIFT_TAIL_V229188 = /^\s?(?:만\s?)?(?:더\s?)?(?:(올려|늘려|추가\s?해|증액\s?해|더해)|(줄여|낮춰|내려|깎아|빼|감액\s?해))\s?(?:줘|줘요|주세요|주라|줄래|줄래요)$/;
function kakaoBudgetShiftV229188(text = "") {
  const t = normalizeText(foldInputWidth(String(text || "")));
  if (!t.includes("예산")) return null;
  const spans = moneyTokenSpans(t), last = spans[spans.length - 1];
  const tail = last ? t.slice(last.end).match(KAKAO_BUDGET_SHIFT_TAIL_V229188) : null;
  const command = tail ? parseDirectBudgetSetCommand(t.slice(0, last.end)) : null;
  const whole = command ? parseDirectBudgetSetCommand(text) : null; // 받은 글 그대로 본다 — 물음표로 끝난 말(‘올려줄래?’)은 앞 판도 정하지 않았다.
  return command ? { command, up: !!tail[1], asBefore: !!whole && whole.month === command.month && whole.category === command.category && whole.amount === command.amount } : null;
}
// 그 답. 읽기 한 번(그 달 예산)뿐이고 쓰지 않는다. 셈한 금액으로 정하는 말은 이 판이 같은 예산으로 읽는 것만 권한다(읽지 못하면 보기만 적는다).
async function kakaoBudgetShiftReplyV229188(env, { householdId = "", shift = {}, category = "", room = false } = {}) {
  const { command, up } = shift;
  const total = category === "__total", name = total ? "" : `${category} `;
  // 권하는 말에는 늘 달을 적는다 — 빼거나 ‘다음달’ 이라고 적으면, 달이 바뀐 뒤에 눌렀을 때 다른 달의 예산이 바뀐다. 지금도 40일 뒤에도 같은 달·분류·금액으로 읽히는 말만 권하고, 없으면 ‘예산설정’ 을 권한다.
  const [year, month] = command.month.split("-").map(Number);
  const say = (part, amount) => [`${month}월 `, `${year}년 ${month}월 `].map((when) => `${when}${part}예산 ${amount % 10000 ? `${amount}원` : `${amount / 10000}만원`}`)
    .find((set) => [0, 40].every((days) => withKstNowAtV229153(qaFixedNowMs() + days * 86400000, () => {
      const read = parseDirectBudgetSetCommand(set);
      return !!read && read.month === command.month && read.amount === amount && read.category === (part === name ? command.category : part.trim());
    }))) || "";
  const example = (part = name) => { const set = say(part, 600000); return set ? `(예: ${set})` : "(‘예산설정’에서 정할 수 있어요)"; };
  const reply = (lines, set = "") => {
    const text = lines.join("\n");
    markKakaoNluOutcomeV229148(env, "flow_question", text);
    return { text, quickReplies: set && set.length <= 14 ? [[set, set]] : room ? [{ ...KAKAO_RECORD_MENTION_BUTTON }] : [["예산설정", "예산설정"]] };
  };
  let rows;
  try { rows = safeArray(await fetchBudgets(env, householdId, command.month, { strict: true })); }
  catch (_) { return reply(["지금은 예산을 읽지 못해서 바꾸지 않았어요.", `정할 금액을 보내 주세요${example()}.`]); }
  const plan = rows.filter((row) => row.category && !String(row.category).startsWith("__"));
  const sumOf = (list) => list.reduce((acc, row) => acc + Number(row.amount || 0), 0);
  const split = total && plan.length > 0;
  const current = split ? sumOf(plan) : sumOf(rows.filter((row) => String(row.category || "") === category));
  const label = `${command.month} ${total ? "전체 월" : category} 예산`;
  // 예산이 없는데 올려 달라면 올려도 새로 정해도 같은 금액이다 — 앞 판이 정하던 말(‘예산 30만원 올려줘’)은 null 을 돌려 예전처럼 정하고, 앞 판이 읽지 않던 말(‘추가해줘’)은 그 금액으로 정하는 말만 보인다.
  if (!current && up && shift.asBefore) return null;
  if (!current && !up) return reply([`${label}이 아직 없어요. 바꾸지 않았어요.`, `정할 금액을 보내 주세요${example()}.`]);
  if (split) return reply([`${command.month} 예산은 분류별 예산을 더한 ${numberWithCommas(current)}원이에요. 바꾸지 않았어요.`, `바꿀 분류와 금액을 보내 주세요${example(`${plan[0].category} `)}.`]);
  const next = current + (up ? 1 : -1) * Number(command.amount || 0);
  const set = next > 0 && next <= MAX_TRANSACTION_AMOUNT ? say(name, next) : "";
  return reply([current ? `지금 ${label}은 ${numberWithCommas(current)}원이에요. 아직 바꾸지 않았어요.` : `${label}이 아직 없어요. 정하지 않았어요.`, set ? `${numberWithCommas(next)}원으로 정하려면 이렇게 보내 주세요(예: ${set}).` : `정할 금액을 보내 주세요${example()}.`], set);
}
function kakaoBudgetSetCommandV229167(text = "", { askOk = false } = {}) {
  // V22.9.93 Q-2: ‘식비 예산 300.000원’이 300원이 됐다 — 거래 입구와 같은 접기를 지난다.
  // V22.9.167 K1: 예산 낱말의 조사·붙여 쓴 이름·‘한 달’·금액 뒤 꼬리를 먼저 다듬는다(kakaoBudgetCommandShapeV229167). 정했다고 알리는 꼬리면 받지 않는다(백스톱 안내).
  const folded = foldInputWidth(String(text || ""));
  const shapedV229167 = kakaoBudgetCommandShapeV229167(normalizeText(folded), { pieces: kakaoBudgetMoneyPiecesV229180(folded) });
  if (shapedV229167.stated) return null;
  if (!askOk && (shapedV229167.asked || KAKAO_BUDGET_ASK_MARK_V229167.test(folded.trim()))) return null;
  const t = shapedV229167.text;
  // V22.9.113: ‘월 예산 200만원’이 분류 ‘월’로 읽혀 ‘등록된 카테고리를 찾지 못했어요’가 됐다(아래 bareTotal 이 전체 예산으로 받아야 할 말을
  // 이 조기 반환이 먼저 가로챔). 월·전체·총도 떼어 내 전체 예산(__total)으로 본다.
  // ‘동아리 예산 회식 50000원’처럼 ‘예산’이 가운데 든 말을 지출로 넘기는 가드(Gemini ①)는 넣지 않는다: 같은 꼴의 예산 말
  // (‘식비 예산 다음달부터 30만원’, ‘예산 카페 간식 5만원’, 사용자 분류 ‘예산 아이 학원 30만원’)이 30만원 지출로 저장되는 회귀를
  // 픽스처 대조로 확인했다. 모호한 말은 저장하지 않고 다시 묻는다(validate-kakao-intent-skill-auth-v22876; 안내 문구는 skill-handler).
  // V22.9.144 독립 검토 F1: 달 말이 1~12 밖이면(‘13월 식비 예산 30만원’·‘2027년 13월 예산 200만원’·‘0월’) 예산 명령으로 받지 않는다. 예전에는 달 읽기가
  // 이번 달로 떨어져 이번 달 예산을 덮어썼다(해 말 없는 꼴은 이 판 전에도 그랬다). 이제 skill-handler 의 ‘예산’ 백스톱이 안내로 답한다(저장 없음).
  if (budgetMonthHintToken(t)?.invalid) return null;
  const span = moneyTokenSpans(t)[0];
  if (span && /(?:^|\s)예산(?=\s|$)/.test(t)) {
    // V22.9.144 V122:K-5: 앞의 ‘내년·올해·작년 … N월’ 도 달 말로 떼어 낸다(예전에는 분류 이름이 ‘내년 1월 식비’ 가 됐다).
    const withoutAmount = (t.slice(0,span.start) + " " + t.slice(span.end)).replace(/^(?:이번\s*달|다음\s*달|지지난\s*달|저저번\s*달|지난\s*달|저번\s*달|(?:(?:20\d{2}년|재작년|작년|지난\s*해|올해|금년|내년|다음\s*해)\s*)?\d{1,2}월)\s*/, "").replace(/(?:^|\s)(?:예산|설정|저장|등록|변경|수정|월|전체|총)(?=\s|$)/g," ").replace(/\s+/g," ").trim();
    return kakaoBudgetCommandWithWordsV229167({month:parseBudgetMonthHint(t), category:withoutAmount ? normalizeBudgetCategoryInput(withoutAmount) : "__total", amount:span.amount}, withoutAmount ? kakaoBudgetCategoryWordsV229167(withoutAmount) : "");
  }
  // V22.9.81: 앞의 ‘지지난달·저저번달’도 달 말로 떼어 낸다(예전에는 분류 이름이 ‘지지난달’·‘지지난달 식비’가 됐다).
  // V22.9.144 V122:K-5: ‘내년·올해·작년 … N월’ 도 달 말이다(위 앞말 떼기·parseBudgetMonthHint 와 같은 낱말).
  const monthHint = "(이번달|이번 달|다음달|다음 달|지지난달|지지난 달|저저번달|저저번 달|지난달|지난 달|저번달|저번 달|(?:(?:20\\d{2}년|재작년|작년|지난\\s*해|올해|금년|내년|다음\\s*해)\\s*)?\\d{1,2}월)";
  // V22.9.26: "예산 50만원", "예산 설정 50만원", "월 예산 50만원", "이번달 예산 50만원" 처럼
  // 분류 없이 말하면 전체 월 예산이다. 예전에는 거래 파서로 떨어져 50만원짜리 지출이 저장됐다.
  const bareTotal = t.match(new RegExp(`^(?:${monthHint}\\s*)?(?:월\\s*|전체\\s*|총\\s*)?예산\\s*(?:설정|저장|등록|변경|수정)?\\s*(?:은|을|를)?\\s+(.+)$`, "i"));
  if (bareTotal && normalizeKakaoEditAmountValue(bareTotal[2])) {
    const totalAmount = parseAmountValue(bareTotal[2]);
    if (totalAmount) return { month: parseBudgetMonthHint(bareTotal[1] || ""), category: "__total", amount: Math.round(totalAmount) };
  }
  // V22.9.181 R1(알려짐 V180:F-12·F-13): 이 꼴의 꼬리도 금액 하나일 때만 받는다(아래 정하는 말 없는 꼴과 같다). 예전에는 예산 낱말이 아닌 말(‘모임비예산 설정 5만원 했어’·‘모임비예산설정
  // 회비 7만원’)에서 첫 금액만 꺼내, 사용자 분류 ‘모임비’ 가 있는 1:1 대화가 그 예산을 덮어썼다(단톡방은 지출로 저장했다). 이제 두 대화 모두 예산을 묻는 안내다(command-guard-v229181.js).
  const explicit = t.match(new RegExp(`^(?:${monthHint}\\s*)?(.{1,35}?)\\s*예산\\s*(?:설정|저장|등록)\\s+(.+)$`, "i"));
  // "식비 예산 30만원" 처럼 설정·저장·등록을 빼고 말하는 사람이 많다. 예전에는
  // 이것이 예산이 아니라 30만원짜리 지출로 기록됐다. 다만 "회사 예산 회의 5000"
  // 처럼 뒤에 다른 말이 붙으면 지출일 수 있으므로, 꼬리가 금액 하나뿐일 때만 받는다.
  const implicit = explicit ? null : t.match(new RegExp(`^(?:${monthHint}\\s*)?(.{1,35}?)\\s*예산\\s+(.+)$`, "i"));
  const m = explicit || implicit;
  if (!m) return null;
  if (!normalizeKakaoEditAmountValue(m[3])) return null;
  const amount = parseAmountValue(m[3]);
  if (!amount) return null;
  return kakaoBudgetCommandWithWordsV229167({
    month: parseBudgetMonthHint(m[1] || ""),
    category: normalizeBudgetCategoryInput(m[2]),
    amount: Math.round(amount),
  }, kakaoBudgetCategoryWordsV229167(m[2]));
}

// V22.9.181 R1: 예산을 정하려는 말에 가깝지만 위 처리기가 읽지 못하는 꼴(‘예산정하기 20만원’·‘예산설정50만원’·‘식비 예산바꾸기 40만원’·‘예산액 30만원’·‘모임비예산 설정 5만원 했어’).
// 저장을 막는 데만 쓴다 — 예산 값으로 읽지 않는다(금액 읽기를 넓히지 않는다). 예전에는 이런 말이 그 금액의 기타지출로 저장됐다. 정하는 말 뒤에 다른 글자가 붙은 낱말(‘예산설정회의 …’)·
// ‘예산안 …’·‘저예산 …’·‘예산시장 …’·‘예산잡지 …’·‘예산정리노트 …’ 는 이 꼴이 아니다(예전처럼 기록). 정하겠다·정했다는 끝(‘예산설정할게’·‘예산정하자’·‘예산바꿨어’)도 같은 뜻이다.
const KAKAO_BUDGET_VERB_V229181 = String.raw`(?:\s?(?:설정|저장|등록|변경|수정)(?:함|좀|부탁(?:해요?|드려요|드립니다)?|하기|하자|할[게께래]요?|한다|합니다|했어요?|했음|\s?해요?|\s?해\s?(?:줘요?|주세요|주라|봐|라))?|(?:정하|바꾸|잡|짜|세우|맞추|올리|내리|늘리|줄이)(?:기|자)|(?:정할|바꿀|잡을|짤|세울|맞출|올릴|내릴|늘릴|줄일)[게께래]요?|(?:정해|바꿔|잡아|짜|세워|맞춰|올려|내려|늘려|줄여)요?|(?:정했|바꿨|잡았|짰|세웠|맞췄|올렸|내렸|늘렸|줄였)어요?|수립|책정|편성|배정|조정|증액|감액|추가|입력|세팅|셋팅|(?:잡아|정해|세워|짜|바꿔|맞춰|올려|내려|늘려|줄여)\s?(?:줘요?|주세요)|금?액)`;
const KAKAO_BUDGET_NEAR_V229181 = new RegExp(String.raw`(?:^|\s)\S{0,35}?예산${KAKAO_BUDGET_VERB_V229181}(?:은|는|을|를)?(?=$|\s|\d)`);
// 금액 없이 예산 말만 있는 줄(‘예산설정’·‘이번 달 예산’·‘식비 예산설정’·‘예산정하자’) — 다음 줄의 금액과 이어 한 명령으로 본다(위 꼴의 말끝도 같이 받는다 — ‘예산설정할게⏎20만원’).
const KAKAO_BUDGET_HEAD_V229181 = new RegExp(String.raw`(?:^|\s)\S{0,35}?예산(?:\s?(?:정하기|바꾸기|잡기)|${KAKAO_BUDGET_VERB_V229181})?(?:은|는|을|를)?$`);
function isKakaoBudgetHeadV229181(text = "") {
  return String(text || "").includes("예산") && KAKAO_BUDGET_HEAD_V229181.test(normalizeText(foldInputWidth(String(text || ""))));
}
// 금액 있는 조각 하나가 예산을 정하려는 말인가(읽을 수 있든 없든) — 명령과 기록이 섞였는지 볼 때 쓴다.
function isKakaoBudgetCommandLikeV229181(text = "") {
  const raw = String(text || "");
  if (!raw.includes("예산")) return false;
  return hasKakaoBudgetWordV229167(raw) || KAKAO_BUDGET_NEAR_V229181.test(normalizeText(foldInputWidth(raw))) || !!parseDirectBudgetSetCommand(raw);
}
// 글 전체의 판정. direct = 위 처리기가 읽는 예산 명령(첫 기록·방 기록으로 보내지 않는다 — 예전에는 ‘이번 달예산설정 50만원’·‘예산설정은 50만원’ 이 1:1 에서는 예산, 단톡방에서는
// 지출이었다), guide = 읽지 못하는 예산 꼴, none = 그 밖(예산 낱말이 든 묻는 말·알리는 말은 예전 안내가 받는다).
function classifyKakaoBudgetV229181(text = "") {
  if (parseDirectBudgetSetCommand(text)) return "direct";
  if (hasKakaoBudgetWordV229167(text)) return "none";
  return KAKAO_BUDGET_NEAR_V229181.test(normalizeText(foldInputWidth(String(text || "")))) ? "guide" : "none";
}
// 분류를 적지 않았거나(전체) 기본 분류·별칭을 적은 예산 명령인가 — 사용자 분류를 읽지 않고 아는 것만(새 가계부 이름 단계에서 ‘우리집 예산 50만원’ 을 예산으로 가로채지 않게).
function isKakaoBudgetPlainTargetV229181(text = "") {
  const command = parseDirectBudgetSetCommand(text);
  return !!command && (command.category === "__total" || DEFAULT_CATEGORIES.includes(command.category) || command.category === "기타지출");
}

// V22.9.144 V122:K-5·독립 검토 F2·F3·F4: 해 말·연도 + N월(1~12, 뒤에 날 숫자 없음)을 적은 금액 있는 예산 설정 명령인지 본다.
// 기록 파서(explicitDateIntent)는 ‘내년 1월 …’·‘2027년 1월 …’ 을 날짜 말로 보아 날이 없으면 ‘달력에 없는 날짜’ 로 본다. 그 까닭이 이 달 말
// 하나뿐일 때만 참이다 — 이 꼴을 떼고 남은 말에 기록 파서가 날짜 말로 볼 것이 없어야 한다. ‘2월 30 예산’·‘내년 2월 30 식비 예산’·
// ‘２월 ３０일 식비 예산 30만원’·‘2027년 13월 예산 200만원’ 은 아니다(예전처럼 달력 답). 너비는 기록 파서처럼 접어서 본다.
// skill-handler 는 이 말에 달력 답을 하지 않고, 열린 수정 창은 비켜 가며(감사 B-4 의 예산 명령처럼), 열린 단계 흐름(예산 설정·이름·새 가계부·
// 가계부 고르기)은 끊는다 — 예전에는 달력 답이 이 말을 먼저 받아 흐름까지 가지 않았다(검토 F3: 흐름이 이 말을 금액·이름·메모로 받았다).
// leading: 그 꼴이 말 맨 앞에 있을 때만 참(수정 창이 칸 이름보다 먼저 볼 때 — ‘내년’·‘금년’ 은 칸 이름 ‘내용’·‘금액’ 과 한 글자 차이다).
const BUDGET_YEAR_MONTH_PHRASE = /(?:20\d{2}년|재작년|작년|지난\s*해|올해|금년|내년|다음\s*해)\s*(?:0?[1-9]|1[0-2])\s*월(?!\s*\d)/;
function isKakaoBudgetYearMonthCommand(text = "", { leading = false } = {}) {
  const t = normalizeText(foldInputWidth(text));
  const phrase = t.match(BUDGET_YEAR_MONTH_PHRASE);
  if (!phrase || (leading && phrase.index !== 0)) return false;
  if (explicitDateIntent(`${t.slice(0, phrase.index)} ${t.slice(phrase.index + phrase[0].length)}`)) return false;
  return !!kakaoBudgetSetCommandV229167(text, { askOk: true });
}

// V22.9.181 R4: 예산 명령의 날짜 말이 달 말 하나뿐인가(‘이번 달 30만원 예산’·‘다음달 200만원 예산 설정’). 기록 파서는 달 말 뒤의 숫자를 날로 끝까지 읽지 못하면 날짜를 읽지 못한 글로 보는데, 예산에서는
// 그 숫자가 금액이다. ‘2월 30일 예산 30만원’ 처럼 다른 날짜 말이 있으면 아니다(예전처럼 달력 답).
const BUDGET_MONTH_WORD_V229181 = /(?:지지난|저저번|지난|저번|이번|다음)\s*달|이달|담달/;
function isKakaoBudgetMonthWordOnlyV229181(text = "") {
  const t = normalizeText(foldInputWidth(text)), word = t.match(BUDGET_MONTH_WORD_V229181);
  return !!word && !explicitDateIntent(`${t.slice(0, word.index)} ${t.slice(word.index + word[0].length)}`);
}

async function resolveBudgetCategoryName(env, householdId = "", input = "") {
  const category = normalizeBudgetCategoryInput(input);
  if (!category || category === "직접 입력") return "";
  if (category === "__total") return category;
  const custom = await fetchCustomCategories(env, householdId);
  const defaults = DEFAULT_CATEGORIES.filter((x) => !["급여","상여/보너스","용돈수입","환급","이자배당","부업/매출"].includes(x));
  const options = [...defaults, ...custom.map((x) => x.name).filter(Boolean)];
  // V22.9.167 검토 R1-2: 적은 이름 그대로(별칭을 쓰기 전)가 그 가계부의 분류 이름(기본·사용자)과 같으면 그 이름이 먼저다 — 별칭(‘카페’ → ‘카페/간식’)은 같은 이름이 없을 때만
  // 쓴다(분류 물음 skill-handler.js resolveKakaoAskCategoryV229162 와 같은 차례). 예전(K1)에는 사용자 분류 ‘카페’ 가 있는 가계부의 ‘카페 예산 5만원’ 이 ‘카페/간식’ 에
  // 쓰여 ‘카페 얼마’(사용자 분류 ‘카페’ 한 장)가 ‘예산 없음’ 이었다. 부르는 곳은 명령이 적은 이름(kakaoBudgetCategoryWordsOfV229167)을 넘긴다.
  // V22.9.167 검토 R2-2: 지출 분류(기본 분류 + 수입이 아닌 사용자 분류)에서 적은 이름 → 별칭 차례로 먼저 찾는다 — 분류 물음(‘카페 얼마’ — resolveKakaoAskCategoryV229162)과
  // 같은 후보·차례다. 예전(R1-2)에는 수입 분류에만 ‘카페’ 가 있는 가계부의 ‘카페 예산 5만원’ 이 그 수입 분류에 예산을 써 ‘카페 얼마’(카페/간식 한 장)와 갈렸다. 지출 분류에
  // 없는 이름은 예전처럼 모든 분류에서 찾는다(수입 분류 이름만 있는 ‘부업 예산 5만원’ 은 운영처럼 그 이름).
  const words = normalizeText(kakaoBudgetCategoryWordsV229167(input));
  const key = normalizeText(category);
  const expense = [...defaults, ...custom.filter((x) => x?.type !== "income").map((x) => x.name).filter(Boolean)];
  const same = (list, name) => list.find((x) => normalizeText(x) === name);
  const found = same(expense, words) || same(expense, key) || same(options, words) || same(options, key);
  return found || "";
}

async function saveKakaoBudget(env, householdId = "", month = currentMonthKst(), category = "", amount = 0) {
  return upsertMyBudgetRow(env, householdId, validMonth(month) || currentMonthKst(), category, amount);
}

// V22.9.34 감사 S6: 이번 달 예산을 못 읽었을 때 "없음"으로 보고 지난달 예산을 덮어쓰지 않는다.
// V22.9.182: 웹 예산 화면의 ‘앞 달 예산 복사’ 와 같은 함수(my/groups-budget-bulk.js)로 한 번에 넣는다 — 예전에는 한 줄씩 저장해 중간에 끊기면 일부만 남았다. 이미 예산이 있으면
// (앞 달과 똑같아도) 예전과 같은 답이다. 넣었는지 확인하지 못하면 budget_copy_unconfirmed 로 던져 ‘복사하지 않았어요’ 라고 하지 않는다(guided-flows.js).
async function copyKakaoBudgetsFromPreviousMonth(env, householdId = "", month = currentMonthKst()) {
  const { status, previous, rows } = await copyBudgetPlanFromPreviousMonthV229182(env, householdId, month);
  if (status === "configured" || status === "same") throw new Error("budget_copy_current_configured");
  if (status === "unknown") throw new Error("budget_copy_unconfirmed");
  // V22.9.76 카카오 감사 13: 개수에는 전체 예산(__total)과 수입 목표(__income:…)도 들어 있다. 답장이 무엇을 셌는지 나눠 말한다.
  return {
    previous, count: rows.length,
    categoryCount: rows.filter((row) => !row.category.startsWith("__")).length,
    totalCount: rows.filter((row) => row.category === "__total").length,
    incomeCount: rows.filter((row) => row.category.startsWith("__income")).length,
  };
}

// V22.9.79 감사 N-5: 단톡방 저장 답장이 같은 이름 가계부를 구별하는 꼬리표(만든 날·시각)를 만들 수 있게 created_at 도 읽는다(같은 한 번의 조회).
async function getHouseholdById(env, householdId = "") {
  if (!householdId) return null;
  const rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(householdId)}&select=id,name,invite_code,created_at&limit=1`, { method: "GET" });
  if (!Array.isArray(rows) || rows.some(row => !row || String(row.id || "") !== String(householdId))) throw new Error("household_source_invalid");
  return rows[0] || null;
}

// V22.9.159(K1): 주·달을 가리킨 기록 목록 말·‘주간 기록·요약’. 요약 기간 읽기(parseKakaoSummaryRange)와 이름 입력 단계의 조회 판정
// (guided-flow-state.js isKakaoReadQuestionV22979 — Codex 처음 검토 #8: 예전에는 ‘이름설정’ 직후의 이 말이 이름으로 저장됐다)이 함께 쓴다.
const KAKAO_PERIOD_RECORD_ASK_V229159 = /^(이번|지난|지지난)\s?(주|달)\s?(?:기록|내역|목록)(?:\s?(?:보기|보여줘|알려줘))?$/;
const KAKAO_WEEKLY_ASK_V229159 = /^주간\s?(?:기록|요약)$/;
function isKakaoPeriodRecordAskV229159(text = "") {
  const t = normalizeText(text).replace(/^(?:저번\s*달|전달|전월)(?=\s|$|요약|수입|얼마)/, "지난달").replace(/^저번\s*주(?=\s|$|요약|수입|얼마)/, "지난주");
  return KAKAO_PERIOD_RECORD_ASK_V229159.test(t) || KAKAO_WEEKLY_ASK_V229159.test(t);
}

// V22.9.185: 연도 말이 붙은 달(‘작년 12월 요약’·‘내년 1월 1일 요약’)은 그 해로 읽는다 — 예전에는 연도 말을 버려 ‘작년 12월 요약’ 에 올해 12월을 답했다. ‘12/20’ 은 12월 20일이다
// (예전에는 ‘12/20 얼마 썼어’ 에 이번 달 전체를 답했다). 물음의 기간만 고른다 — 기록의 날짜 읽기와는 따로다.
function kakaoPeriodWordsV229185(text = "") {
  const shift = { "재작년": -2, "작년": -1, "지난해": -1, "올해": 0, "금년": 0, "내년": 1 }, year = nowKstDate().getFullYear();
  return String(text || "")
    .replace(/(^|\s)(\d{1,2})\s*\/\s*(\d{1,2})일?(?=\s|$|에)/, (whole, head, m, d) => Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31 ? `${head}${Number(m)}월 ${Number(d)}일` : whole)
    .replace(/(^|\s)(재작년|작년|지난해|올해|금년|내년)\s*(?=\d{1,2}\s*월)/, (whole, head, word) => `${head}${year + shift[word]}년 `);
}

function parseKakaoSummaryRange(text = "") {
  let t = kakaoPeriodWordsV229185(normalizeText(text));
  // V22.9.76 감사 A-13: ‘저번달’·‘전달’·‘저번주’는 지난달·지난주와 같은 말이다. 예전에는 기간을 못 읽어 이번 달로 답했다.
  t = t.replace(/^(?:저번\s*달|전달|전월)(?=\s|$|요약|수입|얼마)/, "지난달").replace(/^저번\s*주(?=\s|$|요약|수입|얼마)/, "지난주");
  // V22.9.159(제보 점검 2026-12-05 — K1): 주·달을 가리킨 기록 목록 말(‘이번 주 기록’·‘지난달 내역 보여줘’)과 ‘주간 기록’·‘주간 요약’ 은 그 기간의 요약으로
  // 답한다(예전에는 못 알아들음, ‘주간 요약’ 은 ‘기간을 읽지 못했어요’). ‘월간’ 이 이번 달이듯 ‘주간’ 은 이번 주다. 하루를 가리킨 ‘오늘·어제 기록’ 은
  // 그날 목록(isKakaoDailyListCommand)이다. 꼴이 끝까지 맞아야 하므로 금액이 든 말은 여기 오지 않는다.
  const recordAskV229159 = t.match(KAKAO_PERIOD_RECORD_ASK_V229159);
  if (recordAskV229159) t = `${recordAskV229159[1]} ${recordAskV229159[2]} 요약`;
  else if (KAKAO_WEEKLY_ASK_V229159.test(t)) t = "이번 주 요약";
  // V22.9.76 카카오 감사 9: "이번달 수입"·"지난달 수입 얼마"·"수입 내역"·"월급 얼마 들어왔어"도 요약으로 답하고 수입 줄을
  // 함께 보인다. 예전에는 요약으로 알아듣지 못해 다른 안내가 나갔다. 금액이 있는 말은 기록이므로 여기 오지 않는다.
  let focus = "";
  // V22.9.81 U-6: 두 단계 전 기간(‘지지난주’·‘지지난달’)도 기간 말이다. 예전에는 ‘지지난달 요약’을 아래 ‘지난달’ 찾기가 지난달로 읽었다.
  const incomeAsk = t.match(/^(?:(오늘|어제|그제|그저께|이번주|이번 주|지난주|지난 주|지지난주|지지난 주|이번달|이번 달|지난달|지난 달|지지난달|지지난 달)\s*)?(?:수입|월급|급여)(?:\s*(?:은|는|이))?\s*(?:내역|현황|합계|요약|얼마|얼마야|얼마지|얼마\s*들어왔어|얼마\s*들어왔지|얼마\s*들어왔나|들어왔어|들어왔나|알려줘)$/)
    || t.match(/^(오늘|어제|그제|그저께|이번주|이번 주|지난주|지난 주|지지난주|지지난 주|이번달|이번 달|지난달|지난 달|지지난달|지지난 달)\s*수입$/);
  if (incomeAsk) { focus = "income"; t = `${incomeAsk[1] || "이번 달"} 요약`; }
  // V22.9.167 K8 L(12-09 후보 재현 — 사용자 결정 5, 2026-12-11): 기간 말 뒤의 ‘(총)지출’(+ 얼마·얼마야·얼마지·내역·보여줘·알려줘·현황)·‘쓴 금액’·‘합계’·‘총액’·
  // ‘리포트’·‘보고서’ 도 그 기간의 요약이다(예전에는 ‘이번 달 지출’·‘어제 지출’ 이 기록 안내, ‘이번 달 합계’·‘오늘 쓴 금액’·‘이번 달 리포트’ 가 못 알아들음). 꼴이 끝까지
  // 맞아야 하므로 금액이 든 말(‘오늘 지출 4500’)은 여기 오지 않는다. 앞 판의 ‘지출 알려줘’·‘지출 현황’ 은 이 꼴에 든다. 기간 말 없는 ‘리포트’·‘보고서’ 는 예전처럼 리포트 안내다.
  const natural = t.match(/^(오늘|어제|그제|그저께|이번주|이번 주|지난주|지난 주|지지난주|지지난 주|이번달|이번 달|지난달|지난 달|지지난달|지지난 달)\s*(?:얼마\s*썼어|얼마\s*썼지|얼마\s*썼나|(?:총\s*)?지출(?:\s*(?:얼마(?:야|지)?|내역|보여\s*줘|알려\s*줘|현황))?|쓴\s*(?:돈|금액)|사용\s*금액|합계|총액|리포트|보고서)$/);
  if (natural) t = `${natural[1]} 요약`;
  // V22.9.167 K8 L: ‘N월 (총)지출’(+ 얼마·얼마야·얼마지·내역·보여줘·알려줘)은 그 달의 요약이다 — ‘N월 지출 요약’ 과 같은 길(아래 monthMatch: 연도 없이 이번 달보다 뒤의 달이면
  // 작년). 1~12월만 바꾼다(‘13월 지출’ 은 예전 답 그대로). ‘N월 지출 현황’ 은 예전부터 그 달의 요약이다.
  const monthSpendV229167 = natural ? null : t.match(/^((?:20\d{2}년\s*)?(\d{1,2})월)\s*(?:총\s*)?지출(?:\s*(?:얼마(?:야|지)?|내역|보여\s*줘|알려\s*줘))?$/);
  if (monthSpendV229167 && Number(monthSpendV229167[2]) >= 1 && Number(monthSpendV229167[2]) <= 12) t = `${monthSpendV229167[1]} 지출 요약`;
  // V22.9.79: ‘이번 주 뭐 썼어’·‘이번 달 쓴 거’는 날짜와 상관없이 방금 입력한 5건을 보였다(헤더만 ‘최근 입력 내역’). 기간을 가리킨 이 말은
  // 그 기간의 요약으로 답한다. 하루를 가리킨 ‘오늘·어제 뭐 썼어’는 그날의 기록 목록(skill-handler 의 kakaoRecentDayListUtterance)이고,
  // 기간 없는 ‘최근 기록’은 그대로 최근 5건이다.
  const periodAsk = natural ? null : t.match(/^(이번주|이번 주|지난주|지난 주|지지난주|지지난 주|이번달|이번 달|지난달|지난 달|지지난달|지지난 달)(?:에)?\s*(?:뭐\s*썼(?:어|지|나|니|는지)?요?|쓴\s*(?:거|것))(?:\s*(?:알려줘|보여줘|확인해줘|확인))?$/);
  if (periodAsk) t = `${periodAsk[1]} 요약`;
  // V22.9.80 T-39: 기간 말 뒤에 ‘얼마(나) 썼/나갔’이 오는 물음(‘지난달 얼마나 썼지’·‘이번 달에 얼마 나갔어’·‘9월 카드값 얼마나 썼어’)은 그 기간 말의
  // 요약으로 읽는다. 예전에는 ‘얼마 썼어/썼지/썼나’만 읽어 ‘얼마나’·‘나갔’ 꼴은 "무슨 뜻인지 이해하지 못했어요"였고, 읽지 못하는 기간의
  // ‘저저번달 얼마 썼어’는 요약 명령(isSummaryCommand)이 이번 달로 답했다. 기간 말은 아래가 읽으며, 읽지 못하는 기간(저저번달·작년·13월)은
  // A-13 처럼 이번 달로 바꾸지 않는다(V22.9.81 U-6: ‘지지난주·지지난달’은 아래가 두 단계 전 기간으로 읽는다 — 예전에는 바로 읽지 못한 기간으로 돌렸다). 기간 말이 없는 물음(‘얼마나
  // 썼어’·‘커피 얼마 나갔어’)은 여기서 읽지 않고 요약 명령이 ‘얼마 썼어’처럼 이번 달로 답한다. 금액이 있는 말은 기록이다.
  const spentAsk = natural || periodAsk ? null : t.match(/^(.+?)\s*(?:에는|에)?\s*(?:돈\s*)?얼마(?:나)?\s*(?:썼|나갔)(?:어|지|죠|나|니|냐|는지|더라)?요?(?:\s*(?:알려줘|보여줘))?$/);
  const spentPeriod = spentAsk && !moneyTokenSpans(spentAsk[1]).length
    ? spentAsk[1].match(/(?:^|\s)((?:이번|지난|저번|저저번|지지난|다음|담|오는|돌아오는)\s*(?:주|달|해)|오늘|어제|그제|그저께|그끄제|그끄저께|엊그제|엊그저께|이달|전달|전월|금월|작년|재작년|올해|금년|내년|주말|상반기|하반기|[월화수목금토일]요일|(?:20\d{2}\s*년\s*)?\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?|\d{1,4}\s*(?:년|일|분기|개월))(?:에는|에|은|는|엔|동안)?(?=\s|$)/)
    : null;
  if (spentPeriod) {
    const period = spentPeriod[1].replace(/^(?:저번\s*달|전달|전월)$/, "지난달").replace(/^저번\s*주$/, "지난주");
    t = `${period} 요약`;
  }
  if (!/(요약|현황|통계)$/.test(t) && !/^(오늘|어제|그제|그저께|이번주|이번 주|지난주|지난 주|지지난주|지지난 주|이번달|이번 달|지난달|지난 달|지지난달|지지난 달)$/.test(t)) return null;
  const now = nowKstDate();
  let start = null, end = null, label = "";
  if (/오늘/.test(t)) {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate()); end = addDays(start, 1); label = "오늘";
  } else if (/그제|그저께/.test(t)) {
    end = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), -1); start = addDays(end, -1); label = "그제";
  } else if (/어제/.test(t)) {
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate()); start = addDays(end, -1); label = "어제";
  } else if (/지지난\s*주/.test(t)) {
    const dow = (now.getDay() + 6) % 7; const thisMonday = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), -dow);
    end = addDays(thisMonday, -7); start = addDays(thisMonday, -14); label = "지지난 주";
  } else if (/지난\s*주/.test(t)) {
    const dow = (now.getDay() + 6) % 7; const thisMonday = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), -dow);
    end = thisMonday; start = addDays(thisMonday, -7); label = "지난 주";
  } else if (/이번\s*주/.test(t)) {
    const dow = (now.getDay() + 6) % 7; start = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), -dow); end = addDays(start, 7); label = "이번 주";
  } else if (/지지난\s*달/.test(t)) {
    const month = shiftMonthString(currentMonthKst(), -2); start = new Date(Number(month.slice(0,4)), Number(month.slice(5,7))-1, 1); end = new Date(start.getFullYear(), start.getMonth()+1, 1); label = `${start.getFullYear() === now.getFullYear() ? "" : `${start.getFullYear()}년 `}${start.getMonth()+1}월`;
  } else if (/지난\s*달/.test(t)) {
    const month = shiftMonthString(currentMonthKst(), -1); start = new Date(Number(month.slice(0,4)), Number(month.slice(5,7))-1, 1); end = new Date(start.getFullYear(), start.getMonth()+1, 1); label = `${start.getFullYear() === now.getFullYear() ? "" : `${start.getFullYear()}년 `}${start.getMonth()+1}월`;
  } else {
    const dateMatch = t.match(/(?:(20\d{2})년\s*)?(\d{1,2})월\s*(\d{1,2})일/);
    if (dateMatch) {
      // V22.9.76 감사 D-7: 연도 없이 쓴 날이 오늘보다 뒤면 작년으로 본다(1월에 보내는 "12월 25일 요약"). 올해가 아니면 제목에 연도를 붙인다.
      // V22.9.81 U-25: 달력에 없는 날(‘2월 30일’·‘13월 5일’·2026년 ‘2월 29일’)은 다른 날로 넘기지 않고 없는 날짜로 돌린다. 예전에는 Date 가 넘겨
      // 3월 2일 금액을 ‘2월 30일’ 제목·3월 분석 링크로 답했고 ‘13월 5일’은 ‘2025년 13월 5일’이었다. 연도를 정한 뒤(D-7) 그해 달력으로 본다.
      let y = Number(dateMatch[1] || now.getFullYear()); const m = Number(dateMatch[2]), d = Number(dateMatch[3]);
      const realDay = (year) => { const day = new Date(year, m - 1, d); return m >= 1 && m <= 12 && d >= 1 && day.getMonth() === m - 1 && day.getDate() === d; };
      // V22.9.81 (h): 지난해로 옮기는 것(D-7)은 지난해 달력에 그날이 있을 때만이다. 윤년의 2월 29일 전(처음은 2028-01-01~02-28)에 보낸
      // ‘2월 29일 요약’은 2027 로 옮겨 ‘없는 날짜’로 답했다. 그때는 올해 그날(앞날 — 미리 적은 기록이 있으면 그 금액)로 본다.
      if (!dateMatch[1] && realDay(y) && new Date(y, m - 1, d) > now && realDay(y - 1)) y -= 1;
      if (!realDay(y)) return { invalidDate: true, text: `${dateMatch[1] ? `${y}년 ` : ""}${m}월 ${d}일` };
      start = new Date(y, m - 1, d); end = addDays(start, 1); label = `${y === now.getFullYear() ? "" : `${y}년 `}${m}월 ${d}일`;
    } else {
      // V22.9.76 감사 A-13: "9월 지출 현황"·"9월 수입 요약"도 그 달로 읽는다. 감사 D-7: 연도 없이 이번 달보다 뒤의 달이면 작년이다
      // (1월에 보낸 "12월 요약"이 올해 12월의 0원으로 답했다). 올해가 아니면 제목에 연도를 붙인다.
      const monthMatch = t.match(/(?:(20\d{2})년\s*)?(\d{1,2})월(?:\s*(?:지출|수입|가계부))?(?:\s*(?:요약|현황|통계))?$/);
      if (monthMatch && Number(monthMatch[2]) >= 1 && Number(monthMatch[2]) <= 12) {
        let y = Number(monthMatch[1] || now.getFullYear()); const m = Number(monthMatch[2]);
        if (!monthMatch[1] && m > now.getMonth() + 1) y -= 1;
        start = new Date(y, m - 1, 1); end = new Date(y, m, 1); label = `${y === now.getFullYear() ? "" : `${y}년 `}${m}월`;
      } else {
        // V22.9.76 감사 A-13: 기간 말을 읽지 못한 요약("저저번달 요약", "작년 요약", "13월 요약")에 이번 달로 답하지 않는다.
        const rest = t.replace(/\s*(?:요약|현황|통계)$/, "").replace(/이번\s*달|이달|금월|월간/g, "").trim();
        if (rest !== "월" && /[0-9]|년|해|분기|반기|주|달|월|일|그끄/.test(rest)) return { unreadable: true, text: rest.slice(0, 20) };
        start = new Date(now.getFullYear(), now.getMonth(), 1); end = new Date(now.getFullYear(), now.getMonth()+1, 1); label = "이번 달";
      }
    }
  }
  return { start: formatDate(start), end: formatDate(end), label, month: formatDate(start).slice(0,7), ...(focus ? { focus } : {}) };
}

async function maybeKakaoCta(env, userId = "", householdId = "", origin = "", kind = "analysis", href = "", label = "상세 분석 보기", cooldownHours = 24) {
  if (!origin || !userId || !householdId || !href) return "";
  const key = `kakao_cta_v215:${userId}:${householdId}:${kind}`;
  try {
    const raw = await getSettingValue(env, key);
    const last = Number(raw || 0);
    const cooldownMs = Math.max(0, Number(cooldownHours || 0)) * 60 * 60 * 1000;
    if (cooldownMs && last && Date.now() - last < cooldownMs) return "";
    await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ key, value: String(Date.now()) }),
    });
    return `\n\n${String(label || "자세히 보기").trim()}\n${href}`;
  } catch (err) {
    return "";
  }
}

// V22.9.37 감사 H10: 일반 참여자·조회 전용에게는 초대코드를 보여 주지 않는다. 웹 참여자 화면과 같은 기준이다.
function kakaoInviteNotAllowedText(household = null) {
  return [
    "👥 초대코드는 가계부 소유자·관리자만 확인할 수 있어요.",
    household?.name ? `가계부: ${household.name}` : "",
    "",
    "구성원을 초대하려면 소유자나 관리자에게 초대코드를 요청해 주세요.",
  ].filter(Boolean).join("\n");
}

// V22.9.37 감사 NEW-8: 예산도 기록·수정과 같은 20억 상한을 둔다(웹 예산 일괄 저장과 같은 기준). "50억"이
// 예산으로 저장되면 예산 사용률과 알림이 통째로 어긋난다.
function kakaoBudgetAmountTooLargeText(amount = 0) {
  return `금액이 너무 커서 예산을 설정하지 않았어요.\n입력 금액: ${numberWithCommas(amount)}원\n최대 ${numberWithCommas(MAX_TRANSACTION_AMOUNT)}원까지 설정할 수 있어요. 금액을 다시 보내 주세요.`;
}

function kakaoInviteManagementText(household = {}, origin = "") {
  const code = String(household?.invite_code || "-").trim() || "-";
  // P1-1: 초대 응답 메시지에는 내부 household_id(UUID)를 노출하지 않는다. 참여는 초대코드만으로 충분하며,
  // 관리 링크는 로그인 세션이 본인 가계부를 해석하는 /my/households 로만 연결한다.
  const href = origin ? `${origin}/my/households` : "";
  return [
    "👥 구성원 초대하기",
    `가계부: ${household?.name || "가계부"}`,
    `초대코드: ${code}`,
    "",
    "구성원에게 아래 문장을 보내세요.",
    `가계부 참여 ${code}`,
    "",
    href ? "참여자·초대 관리" : "",
    href,
  ].filter(Boolean).join("\n");
}

async function kakaoDateSummaryText(env, household = {}, user = {}, range = null, origin = "") {
  return (await kakaoDateSummaryParts(env, household, user, range, origin)).text;
}

// V22.9.72: 기간에 기록이 없으면 짧은 안내만 돌려주고(empty) 호출부가 ‘기록하기’ 버튼을 붙인다(2026-10-20 디자이너 피드백).
// V22.9.163 ④(a): ‘지난 주’ 요약(수입을 물은 꼴은 빼고 — 그 꼴은 수입 건수·분류가 중심이라 예전 그대로)은 날짜 범위·지지난주 대비·많이 쓴 분류 셋(넷째부터는
//   ‘그 밖’ 한 줄)·지출자(두 명부터)·기본 이름 안내가 든 한 장이다. 지지난주는 같은 기록 읽기의 시작을 7일 앞당겨 센다. 빈 기간 답·[상세 분석 보기]·다른 기간은
//   예전 그대로다. Codex 처음 검토 P2-1: 앞당긴 읽기는 지난주를 다 읽은 쪽에서 멈춘다(data/households-members-rows.js fetchLastWeekPairRowsV229163 — GET 수 =
//   예전 지난주 읽기, 6,000행 상한도 지난주에만). 지지난주를 끝까지 읽지 못했으면 대비 줄을 뺀다. 환불 차감은 예전과 같은 범위(지난주)만 읽는다 — 연결한 환불
//   읽기는 거래 날짜 차례가 아니라 날짜로 멈출 수 없으므로 범위를 넓히면 GET 이 늘 수 있다. 그래서 환불 연결을 켜고 환불 표를 읽은 곳(지지난주 차감을 모름)은 대비
//   줄을 뺀다. Codex 재검토 R2-5: 켰어도 환불 표가 없으면(404 — 읽기 결과 ‘쓸 수 없음’) 두 주 모두 차감이 없으므로 대비 줄을 둔다(아래 refund.available 조건).
const KAKAO_SUMMARY_TOO_MANY_TEXT_V229185 = "이 기간에는 기록이 너무 많아 합계를 정확히 계산하지 못했어요. 기간을 줄여(예: 이번주, 9월) 다시 물어봐 주세요.";
async function kakaoDateSummaryParts(env, household = {}, user = {}, range = null, origin = "") {
  const weekCard = range?.label === "지난 주" && range.focus !== "income";
  const priorStart = weekCard ? kakaoShiftYmdV229163(range.start, -7) : "";
  let rows, priorComplete = false;
  try {
    if (priorStart) ({ rows, priorComplete } = await fetchLastWeekPairRowsV229163(env, { householdId: household.id, start: priorStart, split: range.start, end: range.end }));
    else rows = await fetchAdminRowsRange(env, { householdId: household.id, start: range.start, end: range.end, type: "all", limit: 6000 });
  } catch (err) {
    if (!isRowLimitExceededError(err)) throw err;
    // 일부 기록만으로 합계를 말하지 않는다(QA B05).
    return { empty: false, text: KAKAO_SUMMARY_TOO_MANY_TEXT_V229185 };
  }
  // V22.9.119 N-5: ‘이번 주’ 요약(‘이번 주 얼마 썼어’ 포함)은 웹 주간 숫자(종합 리포트 주간 리포트·홈)처럼 월요일~오늘만 더한다. 오늘 뒤 날짜로 미리 적은 기록은 빼고
  //   한 줄로 알린다(예전에는 일요일까지 더해 웹 46,000원 ↔ 카카오 166,000원). ‘이번 달’(이번 달을 가리키는 ‘N월 요약’ 포함)은 홈과 같은 등록액 그대로 두고
  //   오늘 뒤 날짜 금액이 있으면 지출·수입 줄에 ‘(오늘 뒤 날짜 N원 포함)’ 을 붙인다. 지난 주·지난달 같은 끝난 기간은 그대로다.
  const todayYmd = formatDate(nowKstDate());
  const weekToDate = range.label === "이번 주";
  const wholeThisMonth = range.start === `${todayYmd.slice(0, 7)}-01` && range.end === nextMonthStart(todayYmd.slice(0, 7));
  const aheadRows = weekToDate || wholeThisMonth ? rows.filter((r) => String(r.transaction_date || "") > todayYmd) : [];
  const aheadExpense = aheadRows.filter((r) => r.type !== "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const aheadIncome = aheadRows.filter((r) => r.type === "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const cutLine = weekToDate && (aheadExpense || aheadIncome) ? `오늘 뒤 날짜 ${[aheadExpense ? `지출 ${numberWithCommas(aheadExpense)}원` : "", aheadIncome ? `수입 ${numberWithCommas(aheadIncome)}원` : ""].filter(Boolean).join("·")}은 뺐어요.` : "";
  if (weekToDate) rows = rows.filter((r) => String(r.transaction_date || "") <= todayYmd);
  // V22.9.163 ④(a): 앞당겨 읽은 지지난주 기록은 따로 둔다(아래 빈 기간 판단·지난주 숫자는 지난주 기록만으로 — 예전과 같다).
  const priorRows = priorStart ? rows.filter((r) => String(r.transaction_date || "") < range.start) : [];
  if (priorStart) rows = rows.filter((r) => String(r.transaction_date || "") >= range.start);
  if (!rows.length) {
    return { empty: true, text: [`📊 ${range.label} 요약`, `가계부: ${household.name || "가계부"}`, "", `아직 ${range.label} 기록이 없어요.`, ...(cutLine ? [cutLine] : []), "지금 내역을 기록해 보세요.", "예) @말해가계부 커피 4500원"].join("\n") };
  }
  // V22.9.76: 이번 달 요약에는 다가오는 정기 수입·지출(최대 3건)을 붙인다. 요약 요청은 이 함수가 먼저 받아서
  //   skill-handler 의 정기 알림 줄(kakaoReserveAlert)에 닿지 못했다 — 카카오에서는 정기 알림이 한 번도 나가지 않았다.
  //   알림을 못 읽어도 kakaoReserveAlert 가 빈 문자열을 돌려주므로 요약은 그대로 나간다.
  // V22.9.80 V76 M-7: 연결한 환불 차감은 구성원·정기 알림과 같은 단계에서 읽는다(플래그가 꺼져 있으면 요청 없음).
  const [members, reserveLine, refund] = await Promise.all([
    fetchHouseholdMembers(env, household.id),
    range.label === "이번 달" ? kakaoReserveAlert(env, household.id) : "",
    loadRefundDeductions(env, { householdId: household.id, start: range.start, end: range.end }),
  ]);
  // V22.9.119 N-5: 오늘까지로 자른 ‘이번 주’ 는 차감도 환급 날짜가 오늘까지인 것만 둔다(오늘 뒤 날짜로 미리 적은 환급의 차감은 뺀다). 차감은 원지출이 아니라
  //   환급 날짜 기준이고(생활비 리포트 주간과 같은 규칙), 원지출은 환급 날짜보다 늦을 수 없다(refund_link_date_order·DB 트리거). 종합 리포트 ‘주간 리포트’
  //   (buildWeeklyReport)는 환불을 빼지 않으므로 연결한 환불이 있는 주에는 이 금액과 다르다.
  const refundEntries = safeArray(refund.entries).filter((entry) => !weekToDate || !entry?.transaction_date || String(entry.transaction_date) <= todayYmd);
  const incomes = rows.filter((r) => r.type === "income");
  const grossIncome = incomes.reduce((a, r) => a + Number(r.amount || 0), 0);
  const expenses = rows.filter((r) => r.type !== "income");
  const grossExpense = expenses.reduce((a, r) => a + Number(r.amount || 0), 0);
  // 차감은 지출·수입을 같은 금액만큼 줄인다(지출은 0 아래로 내리지 않고, 지출보다 큰 환불은 남는 몫을 수입으로 둔다).
  const refundApplied = refundDeductionApplied(grossExpense, refundEntries);
  const income = grossIncome - refundApplied.applied;
  const expense = grossExpense - refundApplied.applied;
  // V22.9.76 카카오 감사 9: 수입을 물었으면 수입 건수와 수입 분류를 함께 보인다.
  const incomeFocus = range.focus === "income";
  const byIncomeCategory = Object.create(null);
  for (const row of incomes) { const c = row.category || "기타수입"; byIncomeCategory[c] = (byIncomeCategory[c] || 0) + Number(row.amount || 0); }
  if (refundApplied.applied && byIncomeCategory["환급"]) byIncomeCategory["환급"] = Math.max(0, byIncomeCategory["환급"] - refundApplied.applied);
  const incomeCategories = incomeFocus ? Object.entries(byIncomeCategory).filter(([, v]) => !refundEntries.length || v > 0).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([k,v])=>`• ${k}: ${numberWithCommas(v)}원`) : [];
  const byCategory = Object.create(null);
  // V22.9.77 감사 B-5: 지출자별 합계는 사용자 id 로 모은다. 이름으로 모으면 이름이 같은 구성원(단톡방의 ‘카카오사용자’ 셋)이
  // "카카오사용자: 36,000원" 한 줄이 됐고, 나간 사람은 지출자 없는 기록과 함께 ‘미지정’으로 묶였다. 이름은 정산과 같은 규칙이다.
  const byUser = new Map();
  for (const row of expenses) {
    const c = row.category || "기타"; byCategory[c] = (byCategory[c] || 0) + Number(row.amount || 0);
    const uid = String(row.user_id ?? "").trim();
    byUser.set(uid, (byUser.get(uid) || 0) + Number(row.amount || 0));
  }
  // V22.9.80 V76 M-7: 차감은 원지출의 분류·지출자에서 뺀다(0 아래로 내리지 않는다).
  for (const entry of refundEntries) {
    const c = entry.category || "기타";
    if (byCategory[c]) byCategory[c] = Math.max(0, byCategory[c] - Number(entry.amount));
    const uid = String(entry.user_id || "").trim();
    if (byUser.has(uid)) byUser.set(uid, Math.max(0, byUser.get(uid) - Number(entry.amount)));
  }
  const formerMembers = await fetchFormerSpenderMembers(env, expenses, members);
  const spenderLabels = householdPersonLabels(members, formerMembers, [...byUser.keys()]);
  const categories = Object.entries(byCategory).filter(([, v]) => !refundEntries.length || v > 0).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([k,v])=>`• ${k}: ${numberWithCommas(v)}원`);
  const users = [...byUser].filter(([, v]) => !refundEntries.length || v > 0).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([uid,v])=>`• ${uid ? spenderLabels.get(uid) || "이전 구성원" : "미지정"}: ${numberWithCommas(v)}원`);
  const refundNote = refundDeductionNote(refundApplied, { failed: !!refund.failed });
  const refundLines = refund.failed ? ["환불 차감은 확인하지 못해 기록 그대로예요."]
    : refundApplied.surplus > 0 ? [`연결한 환불 ${numberWithCommas(refundApplied.surplus)}원은 이 기간 지출보다 많아 수입으로 남겼어요.`] : [];
  const expenseNotes = [wholeThisMonth && aheadExpense ? `오늘 뒤 날짜 ${numberWithCommas(aheadExpense)}원 포함` : "", refundNote && !refund.failed ? refundNote : ""].filter(Boolean);
  const cta = await maybeKakaoCta(env, user.id, household.id, origin, "analysis", `${origin}/my/analysis?household_id=${encodeURIComponent(household.id)}&month=${encodeURIComponent(range.month)}`);
  // V22.9.176: 이 기간에 지출을 적은 사람이 둘 이상이면, 단톡방 답에 ‘다른 방에서도 쓰기’ 를 달 수 있다고 알린다(invite). 그 단추는 [상세 분석 보기](위 cta — 같은 사람·같은
  // 가계부에 하루 한 번쯤, maybeKakaoCta 의 간격)가 실제로 함께 나가는 답에만 달리는데, 그것은 답을 단톡방 꼴로 바꾸는 곳이 글에서 뽑힌 분석 주소 단추로 정한다
  // (response-builders.js kakaoGroupPluginButtonsV229176 — 글이 길이 한도로 잘려 주소가 빠진 답까지 한 곳에서 본다). 단톡방인지·운영 변수로 껐는지는 부르는 곳(skill-handler.js)이 본다.
  // 새로 읽거나 쓰는 것은 없다.
  const invite = [...byUser.keys()].filter(Boolean).length >= 2;
  if (weekCard) return { empty: false, invite, text: kakaoLastWeekCardTextV229163({ household, range, rows, priorRows, priorComplete: priorComplete && !(refund.enabled && refund.available), refundEntries, income, expenseNotes, refundLines, byUser, spenderLabels }) + reserveLine + cta };
  return { empty: false, invite, text: [
    `📊 ${range.label} 요약`,
    `가계부: ${household.name || "가계부"}`,
    "",
    `지출: ${numberWithCommas(expense)}원 · ${expenses.length}건${expenseNotes.length ? ` (${expenseNotes.join(" · ")})` : ""}`,
    `수입: ${numberWithCommas(income)}원${incomeFocus ? ` · ${incomes.length}건` : ""}${wholeThisMonth && aheadIncome ? ` (오늘 뒤 날짜 ${numberWithCommas(aheadIncome)}원 포함)` : ""}`,
    ...(cutLine ? [cutLine] : []),
    ...refundLines,
    incomeCategories.length ? "수입 분류" : "", ...incomeCategories,
    incomeFocus && !incomes.length ? `아직 ${range.label} 수입 기록이 없어요.` : "",
    "",
    categories.length ? "카테고리" : "", ...categories,
    users.length ? "" : "", users.length ? "지출자" : "", ...users,
  ].filter(Boolean).join("\n") + reserveLine + cta };
}

// V22.9.163 ④(a): ‘지난주 요약’ 한 장의 글. 숫자는 kakaoWeekSpendV229163(월요일 그날 첫 기록의 짧은 한 장과 같은 셈)으로 세고, 지출자 금액·이름표는 요약의
// 예전 셈(byUser — 사람 id 로 모으고 환불 차감을 뺀 값, spenderLabels — 정산과 같은 이름 규칙)을 그대로 쓴다. 수입이 0원이면 수입 줄을 뺀다(수입을 물은 꼴은
// 이 한 장을 쓰지 않는다). 이름 안내는 보이는 지출자 이름이 기본 이름 꼴(‘카카오사용자 1’ — 정산 답과 같은 규칙)일 때만, 단톡방은 봇 부르기를 넣어 쓴다
// (1:1 예시에는 ‘@말해가계부’ 를 쓰지 않는다 — V22.9.148). Codex 처음 검토 P2-1: priorComplete(지지난주를 끝까지 읽었고 환불 차감을 지난주에만 쓰지 않음 — 환불
// 연결이 꺼졌거나 켰어도 환불 표가 없는 곳(Codex 재검토 R2-5))일 때만 대비 줄을 둔다(지지난주에는 차감을 쓰지 않는다 — 그런 곳은 두 주 모두 차감이 없다). P1-5: 차감 가운데 분류에서 빼지 못한 몫(원지출의 분류가 지난주에 없거나 분류 금액보다 큰
// 차감)은 분류 줄 끝에 따로 한 줄 둔다 — 분류 줄 합 + 그 줄 = 지출 줄.
function kakaoLastWeekCardTextV229163({ household = {}, range = {}, rows = [], priorRows = [], priorComplete = false, refundEntries = [], income = 0, expenseNotes = [], refundLines = [], byUser = new Map(), spenderLabels = new Map() } = {}) {
  const week = kakaoWeekSpendV229163(rows, refundEntries);
  const compare = priorComplete ? kakaoWeekCompareLineV229163(week, kakaoWeekSpendV229163(priorRows, []), { long: true }) : "";
  const rangeText = kakaoWeekRangeTextV229163(range.start, range.end);
  const categoryLines = week.categories.slice(0, 3).map(([name, value]) => `• ${name}: ${numberWithCommas(value)}원`);
  const others = week.categories.slice(3);
  if (others.length) categoryLines.push(`• 그 밖 ${others.length}개 분류: ${numberWithCommas(others.reduce((sum, [, value]) => sum + value, 0))}원`);
  if (categoryLines.length && week.unassigned > 0) categoryLines.push(`• 분류에서 빼지 못한 환불 차감: -${numberWithCommas(week.unassigned)}원`);
  const spenders = [...byUser].filter(([, value]) => !refundEntries.length || value > 0).sort((a, b) => b[1] - a[1]);
  const shown = spenders.slice(0, 5).map(([uid, value]) => [uid ? spenderLabels.get(uid) || "이전 구성원" : "미지정", value]);
  const defaultName = spenders.length >= 2 ? String(shown.find(([label]) => KAKAO_SETTLEMENT_DEFAULT_NAME_V229134.test(String(label || "")))?.[0] || "") : "";
  const nameHint = defaultName ? `이름이 ‘${defaultName}’처럼 보이는 분은 ‘${household.bot_group_key ? "@말해가계부 " : ""}내 이름 민지’ 로 이름을 정해 두면 알아보기 쉬워요.` : "";
  return [
    `📊 지난주 요약${rangeText ? ` (${rangeText})` : ""}`,
    `가계부: ${household.name || "가계부"}`,
    "",
    `지출: ${numberWithCommas(week.expense)}원 · ${week.count}건${expenseNotes.length ? ` (${expenseNotes.join(" · ")})` : ""}`,
    ...(compare ? [compare] : []),
    ...(Number(income) !== 0 ? [`수입: ${numberWithCommas(income)}원`] : []),
    ...refundLines,
    ...(categoryLines.length ? ["", "많이 쓴 분류", ...categoryLines] : []),
    ...(spenders.length >= 2 ? ["", "지출자", ...shown.map(([label, value]) => `• ${label}: ${numberWithCommas(value)}원`), ...(nameHint ? [nameHint] : [])] : []),
  ].join("\n");
}

// V22.9.37 감사 H7·H13: "같은 이름의 가계부"는 내가 소유한 가계부와만 비교한다. 참여만 한(조회 전용 포함) 가계부와
// 이름이 같다고 새로 만들지 않으면 같은 이름의 내 가계부를 만들 길이 없다. 비교는 공백·대소문자만 고른다.
async function findExistingKakaoHouseholdByNameV2254(env, userId = "", name = "") {
  const target = normalizeHouseholdNameText(name).toLowerCase();
  if (!target) return null;
  const rows = safeArray(await fetchUserHouseholds(env, userId)).filter((h) => String(h?.role || "") === "owner");
  return rows.find((h) => normalizeHouseholdNameText(h?.name || "").toLowerCase() === target) || null;
}
// V22.9.37 감사 D7: 분류별 예산이 있는 달에는 전체 예산이 계산에 쓰이지 않는다(기준은 분류별 합계). 설정 자체는 되지만 그 사실을 답장에 함께 적는다.
async function kakaoTotalBudgetNote(env, householdId, month) {
  try {
    const budgets = await fetchBudgets(env, householdId, month);
    const hasCategory = safeArray(budgets).some((row) => { const c = String(row.category || ""); return c && !c.startsWith("__"); });
    return hasCategory ? "\n\n분류별 예산이 있는 달에는 전체 예산을 계산에 쓰지 않아요. 분류별 예산 합계가 이번 달 예산이에요." : "";
  } catch (_) { return ""; }
}

// V22.9.43: "구성원 권한" 보기와 "구성원 권한 기록만/기록 수정" 바꾸기. 단톡방이면 그 방에 연결된 가계부, 1:1 이면 선택한 가계부가 대상이다.
// 바꾸기는 소유자만 한다. 저장 결과를 확인하지 못하면 바뀌었다고 말하지 않는다.
async function kakaoMemberPolicyReply(env, { household = {}, user = {}, role = "", command = {} } = {}) {
  const name = household.name || "가계부";
  const ownerOnly = `구성원 권한은 ‘${name}’ 소유자만 바꿀 수 있어요.`;
  if (command.mode) {
    if (String(role || "").toLowerCase() !== "owner") return ownerOnly;
    let result;
    try { result = await saveHouseholdMemberPolicy(env, household.id, user.id, command.mode); }
    catch (_) { return "구성원 권한을 저장하지 못했어요. 기존 권한은 그대로예요. 잠시 후 다시 보내 주세요."; }
    if (!result?.ok) return result?.error === "member_policy_owner_only" ? ownerOnly : "구성원 권한을 저장하지 못했어요. 기존 권한은 그대로예요.";
    return [`✅ ‘${name}’ 구성원 권한: ${memberPolicyLabel(result.mode)}`, memberPolicyDescription(result.mode)].join("\n");
  }
  let mode = "";
  try { mode = await fetchHouseholdMemberPolicy(env, household.id); }
  catch (_) { return "구성원 권한을 확인하지 못했어요. 잠시 후 다시 보내 주세요."; }
  return [
    `👥 ‘${name}’ 구성원 권한: ${memberPolicyLabel(mode)}`,
    memberPolicyDescription(mode),
    String(role || "").toLowerCase() === "owner" ? "바꾸려면 ‘구성원 권한 기록만’ 또는 ‘구성원 권한 기록 수정’이라고 보내 주세요." : "소유자만 바꿀 수 있어요.",
  ].join("\n");
}

// @build:exports-start
export {
  KAKAO_BUDGET_PIECE_END_V229180, KAKAO_JOIN_PICK_BUSY_V229162,
  KAKAO_RETIRED_ROOM_RESTART_LINES_V229132, KAKAO_RETIRED_ROOM_RESTART_REPLIES_V229132,
  KAKAO_ROOM_RESTART_COMMAND_V229133, KAKAO_SUMMARY_TOO_MANY_TEXT_V229185,
  beginKakaoHouseholdChoice, classifyKakaoBudgetV229181,
  clearKakaoAutoSelectionsForHouseholdV229162, clearKakaoSelectedHousehold,
  confirmKakaoSelectionWriteV229162, copyKakaoBudgetsFromPreviousMonth,
  findExistingKakaoHouseholdByNameV2254, getHouseholdById, getKakaoSelectedHouseholdId,
  hasKakaoBudgetWordV229167, inferKakaoCreateKind, isKakaoBudgetCommandLikeV229181,
  isKakaoBudgetHeadV229181, isKakaoBudgetMonthWordOnlyV229181, isKakaoBudgetPlainTargetV229181,
  isKakaoBudgetYearMonthCommand, isKakaoCreateConfirmNo, isKakaoCreateConfirmYes,
  isKakaoCreateKindOptionsRequest, isKakaoPeriodRecordAskV229159, isKakaoPlainYesV229181,
  isKakaoReservedCreateFlowReply, isKakaoRoomRestartCommandV229133, kakaoActiveHouseholds,
  kakaoAutoSelectSoleCandidateV229162, kakaoAutoSelectSoleHouseholdV229162,
  kakaoAutoSelectThenSaveV229162, kakaoBudgetAmountTooLargeText, kakaoBudgetCategoryWordsOfV229167,
  kakaoBudgetShiftReplyV229188, kakaoBudgetShiftV229188, kakaoCategoryAliasV229167,
  kakaoCreateKindPromptText, kakaoDateSummaryParts, kakaoHouseholdChoiceQuickReplies,
  kakaoHouseholdLabelParts, kakaoHouseholdListLines, kakaoHouseholdReplyName,
  kakaoInviteManagementText, kakaoInviteNotAllowedText, kakaoManageableHouseholds,
  kakaoMemberPolicyReply, kakaoPeriodWordsV229185, kakaoSelectedHouseholdKey, kakaoStartText,
  kakaoTotalBudgetNote, kakaoUnlinkedGroupStartText, kakaoUnlinkedRoomStateLine, maybeKakaoCta,
  parseBareInviteCode, parseBudgetMonthHint, parseDirectBudgetSetCommand,
  parseInviteCodeJoinCommand, parseKakaoCreateKind, parseKakaoHouseholdChoice,
  parseKakaoSummaryRange, plausibleHouseholdNameAtKindStep, resolveBudgetCategoryName,
  sanitizeHouseholdNameInput, sanitizeWebHouseholdNameInput, saveKakaoBudget,
  setKakaoSelectedHousehold, setKakaoSelectedHouseholdLockedV229162, suggestedHouseholdName,
  writeKakaoSelectionIfUnchangedV229162,
};
// @build:exports-end
