// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { appName } from "../public/site-config.js";
import { safeError, withHouseholdSettingsRmw } from "../runtime/leases.js";
import { htmlResponse, redirectResponse } from "../runtime/http.js";
import { sha256Hex } from "../auth/crypto-admin-session.js";
import { isValidTransactionDateString } from "../admin/transactions-households.js";
import {
  completeSpenderMembersV229154, fetchAdminRowsRange, fetchFormerSpenderMembers,
  fetchHouseholdMembers, householdPersonLabels, isRowLimitExceededError,
  isRowsChangedDuringReadError, memberNameMap,
} from "../data/households-members-rows.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import { userHouseholdRoleLabel } from "../admin/ops-diagnostics-pages.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import { renderTransferRows, settlementBaseParticipant } from "./settlement-ops-pages.js";
import { refundLinksEnabled } from "../domain/refund-links.js";
import { verifyUserSession } from "../auth/user-session.js";
import { fetchUserById } from "../data/users-household-create.js";
import { fetchSettingValuesByKeysV22995 } from "../my/supporters.js";
import { saveSettingValue } from "../my/reports-premium.js";
import {
  canManageMyHousehold, getMySelectedHousehold, householdChoiceLabelV229118, myAccessStatusResponse,
} from "../my/access-control.js";
import { getHouseholdMemberRoleStrict } from "../domain/users-households.js";
import {
  currentMonthKst, formatDate, nowKstDate, qaFixedNowMs, validMonth,
} from "../nlu/date-payment.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.157 총무 정산(1단계 — 사용자 2026-12-04 “총무 기능 관련해서도 진행”, 물음 창: 총무 첫 판 = 정산 확장, 공개 = 가계부별 스위치).
// 운영자가 관리 화면 가계부 상세(/admin/households/<id>)에서 켠 가계부에만 웹 정산 화면 머리 아래 ‘총무 정산’ 카드와 새 화면
// /settlement-summary/treasurer 가 생긴다. 꺼진 가계부는 정산 화면 응답이 바이트까지 같고(카드 자리에 빈 글), 카카오 답·내비·홈·전체 메뉴는 스위치를
// 읽지 않는다. 지금 네 방식(동일·비율·인원수·품목별)과 그 완료 이력·환불 연결은 그대로다 — 이 판은 정산 이력 줄(settlement_history:<가계부>)에 쓰지 않는다
// (완료·취소·지우기는 다음 판).
//
// ── 저장(DB 표·칸 그대로 — 설정 표 accountbook_settings 의 줄 둘) ──
//  스위치  treasurer_v229157:<가계부>           {"v":1,"on":true,"source":"admin","by":"admin","at":"<UTC ISO>"} — 관리 화면 POST 만 쓴다(같은 출처 증거·가계부
//          잠금·처리 기록). 읽는 함수는 treasurerStateV229157 하나이고 줄 없음·읽기 실패·꼴 틀림(JSON 아님·객체 아님·v≠1·on 이 불리언 아님·1 KB 넘음)·
//          until 이 지났거나 꼴이 틀림 = 꺼짐이다. until 은 이 판이 쓰지 않지만 읽는다(나중 판이 기간을 단 줄을 쓴 뒤 이 판으로 되돌려도 지난 스위치를 켜진 것으로
//          읽지 않게).
//  기본값  treasurer_defaults_v229157:<가계부>  {"v":1,"exclude":[…],"include":[…],"basis":"equal|share","weights":{"<사용자>":"1.5"},"saved_by","saved_at"} —
//          소유자·관리자가 총무 화면에서 저장한다(가계부 잠금 안에서 스위치를 다시 읽고 꺼졌으면 쓰지 않는다). exclude = 기본에서 뺄 지금 구성원(뒤에 들어온
//          구성원은 기본으로 고른다), include = 고른 조회 전용(조회 전용은 원래 기본 참여자가 아니라 ‘이 선택’ 을 그대로 되살리려고 적는다), weights = 1 이
//          아닌 몫. 정해진 금액·면제는 담지 않는다.
//  둘 다 가계부 삭제 뒤 정리(my/households-lifecycle.js householdScreenRowsLogicV229154 의 or 식 — 호출 수 그대로)가 지우고, 백업·가져오기에는 들지 않는다.
//
// ── 계산(treasurerModelV229157 — 지금 정산 buildSettlementModel 과 같은 규칙) ──
//  ① 정해진 금액의 합 F 를 나눌 지출 T 에서 먼저 뺀다(F > T 면 오류) ② 남은 돈 R 을 ‘나누기’ 사람(후보 순서)에게 몫대로 BigInt 로 나눈다 — 앞사람은 내림,
//  나누는 사람 가운데 맨 뒤가 남는 원을 모두 갖는다(지금 정산의 allocate 와 같은 끝전 규칙, 사용자 결정 A) ③ 면제 = 0, 참여하지 않은 지출자 = 0(낸 돈만
//  돌려받음 — 사용자 결정) ④ 사람 목록은 낸 돈이 큰 순, 송금은 남은 금액이 큰 순으로 짝짓는다. 기본 참여자·정해진 금액 없음·똑같이(또는 소수 첫째 자리 몫)면
//  사람별 금액·송금 줄까지 지금 정산과 같다(검사가 무작위로 대조한다).
// ── 권한 ──  보기·계산 = 지금 정산과 같다(그 가계부의 소유자·관리자·구성원·조회 전용). 기본값 저장·지우기 = 소유자·관리자. 단톡방 전용 보기 세션은 들어오지 못한다
//  (auth/kakao-room-open.js 의 허용 주소에 없다).
// 화면 글에는 값·결제 말이나 앞날 약속을 쓰지 않는다(검사가 훑는다).

const TREASURER_SWITCH_PREFIX_V229157 = "treasurer_v229157:";
const TREASURER_DEFAULTS_PREFIX_V229157 = "treasurer_defaults_v229157:";
const TREASURER_SWITCH_MAX_BYTES_V229157 = 1024;
// 기본값 줄: 뺄 사람은 명단 한 번 읽기(1,000줄)까지 — 참여자는 한 정산에 50명까지라 51명 넘는 방에서 고른 기본값은 뺄 사람이 50명을 넘는다(설계 2.5 의
// 50개·4 KB 를 넓혔다). 고른 조회 전용·몫은 참여자 상한(50)까지. 1,000개 × 사용자 id(36자) ≈ 39 KB 라 줄 상한은 48 KB.
const TREASURER_DEFAULTS_MAX_BYTES_V229157 = 49152;
const TREASURER_DEFAULTS_MAX_EXCLUDE_V229157 = 1000;
const TREASURER_MAX_PARTICIPANTS_V229157 = 50;
const TREASURER_MAX_EVENT_ROWS_V229157 = 100;
const TREASURER_MAX_PERIOD_DAYS_V229157 = 366;
const TREASURER_PERIOD_ROW_LIMIT_V229157 = 6000;
const TREASURER_EVENT_NAME_MAX_V229157 = 40;
const TREASURER_FIXED_MAX_V229157 = 1000000000;
const TREASURER_MAX_PARAMS_V229157 = 1200;
// V22.9.157 (Codex 처음 검토 9번): 한 화면의 후보(지금 구성원·이 범위 지출자·조회 전용) 상한. 넘으면 이름을 읽기 전에 멈추고 기간·행사를 줄이라고 알린다
// (나간 지출자 5,000명이면 이름 조회가 몫 50 중 39를 쓰고 4 MB 응답·송금 5,000줄이 ‘이전 구성원 N’ 이었다). 200명이면 모두 고른 채 [계산하기]를 눌러도
// 주소(사용자 id 36자 × 200 + 행사 지출 100건)가 12 KB 남짓이라 Cloudflare 주소 상한(16 KB) 안이다. 한 정산의 참여자는 50명까지다.
const TREASURER_MAX_CANDIDATES_V229157 = 200;
// 그린 응답의 바이트 상한(후보 상한 안에서 이름이 아주 긴 경우의 마지막 막음). 넘으면 계산 결과 대신 줄이라는 안내만 보낸다.
const TREASURER_MAX_RESPONSE_BYTES_V229157 = 1000000;
// 기본값 POST 가 돌려보내는 주소(Location)의 바이트 상한(인코딩한 뒤). 넘으면 고른 값을 빼고 범위만 싣는다 — 브라우저가 그 주소로 다시 GET 한다.
const TREASURER_MAX_LOCATION_BYTES_V229157 = 15000;
// 한 값만 오는 칸(되풀이 = 고른 값 오류). 범위 칸이 되풀이면 범위 오류(기록을 읽지 않는다). p·e 는 여러 번 오는 칸이다.
const TREASURER_RANGE_KEYS_V229157 = new Set(["household_id", "unit", "month", "start", "end", "event"]);
const TREASURER_SINGLE_KEYS_V229157 = new Set(["set", "basis", "cv", "defaults"]);
const TREASURER_ID_RE_V229157 = /^[A-Za-z0-9_-]{1,160}$/;
// V22.9.157 (Codex 처음 검토 6번): until 은 꼴뿐 아니라 연·월·일·시·분·초가 그대로 되살아나는 실제 UTC 시각이어야 한다(2027-02-31 = 꺼짐).
const TREASURER_ISO_UTC_RE_V229157 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;

const TREASURER_MESSAGES_V229157 = {
  no_participants: "참여자를 한 명 이상 고르세요.",
  date: "시작 날짜와 끝 날짜를 달력에 있는 날로 넣어 주세요.",
  date_order: "끝 날짜가 시작 날짜보다 빨라요.",
  date_span: `기간은 ${TREASURER_MAX_PERIOD_DAYS_V229157}일까지 고를 수 있어요.`,
  event_name: `행사 이름을 1~${TREASURER_EVENT_NAME_MAX_V229157}자로 적어 주세요.`,
  event_rows: `이 기간의 지출이 ${TREASURER_MAX_EVENT_ROWS_V229157}건을 넘어 행사로 고를 수 없어요. 기간을 줄이거나 ‘기간’으로 나누세요.`,
  row_limit: "이 기간의 기록이 너무 많아 계산하지 않았어요. 기간을 줄여 주세요.",
  rows_changed: "기록이 바뀌는 중이라 계산하지 못했어요 — 다시 열어 주세요.",
  too_many_people: `구성원과 이 범위의 지출자가 너무 많아 계산하지 않았어요(한 화면에 ${TREASURER_MAX_CANDIDATES_V229157}명까지). 기간을 줄이거나 행사로 나눠 주세요.`,
  too_many_members: `구성원이 ${TREASURER_MAX_CANDIDATES_V229157}명을 넘는 가계부는 총무 정산으로 계산하지 않아요. 지금 정산 화면을 써 주세요.`,
  too_large: "보여 줄 내용이 너무 많아 계산하지 않았어요. 기간을 줄이거나 행사로 나눠 주세요.",
  weight: "몫은 0.1부터 1000까지, 소수 첫째 자리까지 적어 주세요(예: 1, 1.5, 2).",
  amount_empty: "정해진 금액을 숫자로 적어 주세요(예: 10000).",
  unknown_person: "이 가계부에 없는 사람이 들어 있어 계산하지 않았어요. 화면을 새로 열어 주세요.",
  form: "고른 값을 읽지 못해 계산하지 않았어요. 화면을 새로 열어 주세요.",
  empty: "나눌 지출이 없어요.",
  defaults_saved: "이 선택을 기본값으로 저장했어요.",
  defaults_cleared: "기본값을 지웠어요.",
  defaults_manage: "기본값은 소유자·관리자만 저장할 수 있어요.",
  defaults_invalid: "고른 값에 읽지 못한 것이 있어 기본값으로 저장하지 않았어요.",
  defaults_too_large: "기본값이 너무 커서 저장하지 않았어요.",
  defaults_too_many: `참여자가 ${TREASURER_MAX_PARTICIPANTS_V229157}명을 넘는 선택은 기본값으로 저장하지 않아요.`,
  defaults_busy: "다른 저장이 진행 중이에요. 잠시 뒤 다시 해 주세요.",
  defaults_failed: "기본값을 저장하지 못했어요. 잠시 뒤 다시 해 주세요.",
  defaults_unreadable: "기본값을 읽지 못해 쓰지 않았어요.",
  defaults_none: "지금 구성원을 한 명 이상 고른 뒤 저장해 주세요.",
  defaults_unknown: "이 가계부에 없는 사람이 들어 있어 기본값으로 저장하지 않았어요. 화면을 새로 열어 주세요.",
  defaults_changed: "화면을 연 뒤 구성원이 바뀌어 기본값으로 저장하지 않았어요. 화면을 새로 열어 다시 저장해 주세요.",
  defaults_roster_capped: "구성원이 1,000명을 넘어 기본값을 온전히 저장할 수 없어 저장하지 않았어요.",
  defaults_unavailable: "고른 범위의 기록을 지금 확인하지 못해 기본값으로 저장하지 않았어요. 화면을 새로 열어 주세요.",
  refund_flag: "환불 연결은 총무 정산 계산에 들어가지 않아요.",
  roster_capped: "참여자가 많아 구성원 명단의 앞 1,000명만 후보로 보여요.",
};

function treasurerSwitchKeyV229157(householdId = "") {
  return `${TREASURER_SWITCH_PREFIX_V229157}${String(householdId || "").trim()}`.slice(0, 180);
}

function treasurerDefaultsKeyV229157(householdId = "") {
  return `${TREASURER_DEFAULTS_PREFIX_V229157}${String(householdId || "").trim()}`.slice(0, 180);
}

function treasurerByteLengthV229157(text = "") {
  return new TextEncoder().encode(String(text)).length;
}

// V22.9.157 (Codex 처음 검토 6번): 예전에는 자릿수만 보고 Date.parse 를 그대로 써서 없는 날(2027-02-31 → 3월 3일)·없는 시각이 보정돼 켜짐으로 읽혔다.
// 이제 Date.UTC 로 만든 시각의 연·월·일·시·분·초(·밀리초)가 적힌 값과 모두 같을 때만 그 시각이다(아니면 NaN — 부르는 쪽이 꺼짐으로 본다).
function treasurerIsoMsV229157(value) {
  const match = typeof value === "string" ? TREASURER_ISO_UTC_RE_V229157.exec(value) : null;
  if (!match) return NaN;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
  const milli = match[7] ? Number(match[7].padEnd(3, "0")) : 0;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second, milli);
  const at = new Date(ms);
  const exact = Number.isFinite(ms) && at.getUTCFullYear() === year && at.getUTCMonth() === month - 1 && at.getUTCDate() === day
    && at.getUTCHours() === hour && at.getUTCMinutes() === minute && at.getUTCSeconds() === second && at.getUTCMilliseconds() === milli;
  return exact ? ms : NaN;
}

// 스위치 줄 값 → { on, exists, valid, expired, row }. 켜짐은 v === 1 · on === true(불리언) · until 이 없거나(칸 자체가 없음) 지금보다 뒤인 UTC ISO 시각일 때뿐이다.
function treasurerSwitchFromValueV229157(value, nowMs = qaFixedNowMs()) {
  const text = typeof value === "string" ? value : value === null || value === undefined ? "" : JSON.stringify(value);
  if (!text) return { on: false, exists: false, valid: true, expired: false, row: null };
  const broken = { on: false, exists: true, valid: false, expired: false, row: null };
  if (treasurerByteLengthV229157(text) > TREASURER_SWITCH_MAX_BYTES_V229157) return broken;
  let row;
  try { row = JSON.parse(text); } catch (_) { return broken; }
  if (!row || typeof row !== "object" || Array.isArray(row) || row.v !== 1 || typeof row.on !== "boolean") return broken;
  if (Object.hasOwn(row, "until")) {
    const until = treasurerIsoMsV229157(row.until);
    if (!Number.isFinite(until)) return { ...broken, row };
    if (until <= nowMs) return { on: false, exists: true, valid: true, expired: true, row };
  }
  return { on: row.on === true, exists: true, valid: true, expired: false, row };
}

// 스위치를 판단하는 곳은 모두 이 함수다(정산 화면의 카드·총무 화면의 문·기본값 POST 의 잠금 안 확인·관리 상세의 상태 칸·관리 POST).
// strict 가 아니면 읽기 실패 = 꺼짐(readable: false), strict 면 실패를 던진다(쓰기 전 확인 — 못 읽으면 쓰지 않는다).
async function treasurerStateV229157(env, householdId = "", { strict = false } = {}) {
  const hid = String(householdId || "").trim();
  if (!hid) return { on: false, readable: true, exists: false, valid: true, expired: false, row: null };
  let value;
  try {
    value = await getSettingValueStrict(env, treasurerSwitchKeyV229157(hid));
  } catch (err) {
    if (strict) throw err;
    return { on: false, readable: false, exists: false, valid: false, expired: false, row: null };
  }
  return { ...treasurerSwitchFromValueV229157(value), readable: true };
}

async function treasurerEnabledV229157(env, householdId = "") {
  return (await treasurerStateV229157(env, householdId)).on === true;
}

// V22.9.157 (Codex 처음 검토 1번): 지금 정산 화면(features/settlement-ops-pages.js handleSettlementSummaryPage)은 이미 읽던 정산 이력 줄
// (settlement_history:<가계부>)과 스위치 줄을 key=in.(…) 한 번으로 함께 읽는다 — 꺼진 가계부의 정산 화면은 DB 호출 수가 바탕(이 판 전)과 같다. 예전에는
// 스위치를 따로 한 번 더 읽어, 바탕이 요청당 몫(50)을 마지막 호출까지 쓰는 화면(7월 지출 44,001건)이 500 이 되고, 나간 지출자 4,000명의 이름 조회가
// 몫이 모자라 모두 ‘이전 구성원 N’ 이 됐다. 읽기는 이미 쓰는 여러 줄 읽기(my/supporters.js fetchSettingValuesByKeysV22995 — 메뉴 화면도 쓴다)다.
// 이력은 바탕의 읽기(getSettingValue — 실패하면 빈 글, 줄이 없거나 값이 비면 빈 글)와 같은 뜻이고, 스위치는 같은 응답에서 판단한다(읽지 못함 = 꺼짐).
async function treasurerSettlementSettingsV229157(env, householdId = "", historyKey = "") {
  const hid = String(householdId || "").trim();
  const history = String(historyKey || "");
  const switchKey = treasurerSwitchKeyV229157(hid);
  const values = await fetchSettingValuesByKeysV22995(env, [history, switchKey]);
  return { historyValue: values.get(history) || "", treasurerOn: Boolean(hid) && treasurerSwitchFromValueV229157(values.get(switchKey)).on === true };
}

// 관리 화면이 쓰는 줄 값(켜기·끄기 모두 줄을 남긴다 — 끈 때도 ‘마지막으로 끈 때’ 가 보이게).
function treasurerSwitchValueV229157(on, at = new Date().toISOString()) {
  return JSON.stringify({ v: 1, on: on === true, source: "admin", by: "admin", at: String(at) });
}

// ── 값 읽기(꼴이 정확히 맞을 때만 — 잘라 고쳐 읽지 않는다) ──
// 몫: 0.1~1000, 소수 첫째 자리까지 → 10분의 1 단위 정수(1.5 → 15). 아니면 null.
function treasurerWeightTenthsV229157(text) {
  const match = /^(\d{1,4})(?:\.(\d))?$/.exec(String(text ?? "").trim());
  if (!match) return null;
  const tenths = Number(match[1]) * 10 + Number(match[2] || 0);
  return tenths >= 1 && tenths <= 10000 ? tenths : null;
}

function treasurerTenthsTextV229157(tenths = 10) {
  const value = Math.round(Number(tenths) || 0);
  return value % 10 === 0 ? String(value / 10) : `${Math.floor(value / 10)}.${value % 10}`;
}

// 정해진 금액: 숫자만(쉼표는 세 자리마다만), 0~10억 원. ‘만·원·소수’ 는 받지 않는다. 아니면 null.
function treasurerFixedAmountV229157(text) {
  const value = String(text ?? "").trim();
  if (!/^\d{1,10}$/.test(value) && !/^\d{1,3}(?:,\d{3})+$/.test(value)) return null;
  const amount = Number(value.replaceAll(",", ""));
  return Number.isSafeInteger(amount) && amount <= TREASURER_FIXED_MAX_V229157 ? amount : null;
}

function treasurerEventNameV229157(text) {
  const value = String(text ?? "").trim();
  const chars = [...value];
  // 제어 글자·줄 나눔(U+2028·U+2029 포함)은 받지 않는다.
  const bad = chars.some((ch) => { const code = ch.codePointAt(0); return code < 0x20 || code === 0x7f || code === 0x2028 || code === 0x2029; });
  if (!chars.length || chars.length > TREASURER_EVENT_NAME_MAX_V229157 || bad) return null;
  return value;
}

function treasurerDayMsV229157(ymd = "") {
  return Date.parse(`${ymd}T00:00:00Z`);
}

function treasurerNextDayV229157(ymd = "") {
  return new Date(treasurerDayMsV229157(ymd) + 86400000).toISOString().slice(0, 10);
}

function treasurerMonthEndV229157(month = "") {
  const [year, mon] = String(month).split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(year, mon, 0)).getUTCDate()).padStart(2, "0")}`;
}

// ── 계산 ──
// rows: 이 단위의 지출 행(행사면 고른 행만). order: 후보 순서(사용자 id). participants: 참여자(순서는 order 로 다시 놓는다).
// rules: 사용자 id → { t: "share", tenths } | { t: "fixed", amount } | { t: "exempt" } (없으면 나누기·몫 1). basis: "equal"(모두 몫 1) | "share".
// 돌려주는 값의 people·transfers 는 사용자 id 로 적는다(이름은 그리는 쪽이 붙인다). 오류면 { error: { code, … } } 이고 사람별 금액이 없다.
function treasurerModelV229157({ rows = [], order = [], participants = [], basis = "equal", rules = null } = {}) {
  const mode = basis === "share" ? "share" : "equal";
  const ruleOf = (id) => (rules && Object.hasOwn(rules, id) && rules[id]) || { t: "share", tenths: 10 };
  const paidBy = Object.create(null);
  const payers = [];
  let total = 0;
  let unknownPaid = 0;
  let itemCount = 0;
  for (const row of safeArray(rows)) {
    if (!row || row.type === "income") continue;
    const amount = Math.round(Number(row.amount || 0));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const uid = String(row.user_id || "").trim();
    if (!uid) { unknownPaid += amount; continue; }
    total += amount;
    itemCount += 1;
    if (!(uid in paidBy)) { paidBy[uid] = 0; payers.push(uid); }
    paidBy[uid] += amount;
  }
  const ids = [];
  const seen = new Set();
  for (const raw of safeArray(order)) {
    const id = String(raw ?? "").trim();
    if (id && !seen.has(id)) { seen.add(id); ids.push(id); }
  }
  for (const id of payers) if (!seen.has(id)) { seen.add(id); ids.push(id); }
  const chosen = new Set(safeArray(participants).map((id) => String(id ?? "").trim()));
  const joined = ids.filter((id) => chosen.has(id));
  const joinedSet = new Set(joined);
  const head = { basis: mode, total, unknownPaid, itemCount, participantCount: joined.length };
  if (!joined.length) return { ...head, error: { code: "no_participants" } };
  if (joined.length > TREASURER_MAX_PARTICIPANTS_V229157) return { ...head, error: { code: "too_many_participants", count: joined.length } };
  let fixedTotal = 0;
  for (const id of joined) {
    const rule = ruleOf(id);
    if (rule.t === "fixed") fixedTotal += Math.round(Number(rule.amount) || 0);
  }
  if (fixedTotal > total) return { ...head, fixedTotal, error: { code: "fixed_over", fixed: fixedTotal, total } };
  const rest = total - fixedTotal;
  const sharers = joined.filter((id) => ruleOf(id).t === "share");
  if (!sharers.length && rest > 0) return { ...head, fixedTotal, rest, error: { code: "no_sharers", rest } };
  const units = sharers.map((id) => BigInt(mode === "equal" ? 10 : ruleOf(id).tenths));
  const unitTotal = units.reduce((sum, unit) => sum + unit, 0n);
  const restBig = BigInt(rest);
  const shareOf = Object.create(null);
  const detailOf = Object.create(null);
  let allocated = 0n;
  sharers.forEach((id, index) => {
    const product = restBig * units[index];
    const floor = unitTotal > 0n ? product / unitTotal : 0n;
    const value = index === sharers.length - 1 ? restBig - allocated : floor;
    allocated += value;
    shareOf[id] = Number(value);
    detailOf[id] = { floor: Number(floor), extra: Number(value - floor), exact: unitTotal > 0n ? product % unitTotal === 0n : true, units: Number(units[index]) };
  });
  const people = ids.filter((id) => joinedSet.has(id) || id in paidBy).map((id) => {
    const paid = paidBy[id] || 0;
    if (!joinedSet.has(id)) return { user_id: id, paid, share: 0, balance: paid, rule: "absent", tenths: null, amount: null, detail: null };
    const rule = ruleOf(id);
    const share = rule.t === "fixed" ? Math.round(Number(rule.amount) || 0) : rule.t === "exempt" ? 0 : shareOf[id];
    return {
      user_id: id, paid, share, balance: paid - share, rule: rule.t === "fixed" || rule.t === "exempt" ? rule.t : "share",
      tenths: rule.t === "fixed" || rule.t === "exempt" ? null : mode === "equal" ? 10 : rule.tenths,
      amount: rule.t === "fixed" ? share : null, detail: detailOf[id] || null,
    };
  }).sort((a, b) => b.paid - a.paid);
  const shareSum = people.reduce((sum, person) => sum + person.share, 0);
  if (shareSum !== total) throw new Error("treasurer_share_sum_mismatch");
  // 송금: 지금 정산(buildSettlementModel)과 같은 짝짓기 — 받을·보낼 사람을 남은 금액이 큰 순(같으면 위 목록 순서)으로 놓고 큰 쪽끼리 맞춘다.
  const creditors = people.filter((p) => p.balance > 0).map((p) => ({ id: p.user_id, remain: p.balance })).sort((a, b) => b.remain - a.remain);
  const debtors = people.filter((p) => p.balance < 0).map((p) => ({ id: p.user_id, remain: -p.balance })).sort((a, b) => b.remain - a.remain);
  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].remain, creditors[j].remain);
    if (amount > 0) transfers.push({ from: debtors[i].id, to: creditors[j].id, amount: Math.round(amount) });
    debtors[i].remain -= amount;
    creditors[j].remain -= amount;
    if (debtors[i].remain <= 0) i++;
    if (creditors[j].remain <= 0) j++;
  }
  return { ...head, fixedTotal, rest, sharerCount: sharers.length, unitTotal: Number(unitTotal), people, transfers, absent: people.filter((p) => p.rule === "absent") };
}

// 사람마다 계산 근거 한 줄(서버가 정수로 만든 값만 쓴다).
function treasurerReasonV229157(person = {}, model = {}) {
  const won = (value) => `${numberWithCommas(value)}원`;
  if (person.rule === "absent") return `참여 안 함 — 낸 ${won(person.paid)}을 돌려받음`;
  if (person.rule === "exempt") return "면제";
  if (person.rule === "fixed") return `정해진 금액 ${won(person.amount)}`;
  const detail = person.detail || { floor: person.share, extra: 0, exact: true, units: 10 };
  const pool = model.fixedTotal > 0 ? `남은 돈 ${won(model.rest)}(${won(model.total)} − 정해진 금액 ${won(model.fixedTotal)})` : won(model.rest);
  const head = model.basis === "share"
    ? `${pool} × ${treasurerTenthsTextV229157(detail.units)}/${treasurerTenthsTextV229157(model.unitTotal)}몫 = ${won(detail.floor)}`
    : `${pool} ÷ ${numberWithCommas(model.sharerCount)}명 = ${won(detail.floor)}`;
  return `${head}${detail.exact ? "" : "(원 아래 버림)"}${detail.extra > 0 ? ` + 끝전 ${won(detail.extra)}(나누는 사람 가운데 맨 뒤)` : ""}`;
}

function treasurerModelErrorTextV229157(error = {}) {
  const won = (value) => `${numberWithCommas(value)}원`;
  if (error.code === "too_many_participants") return `한 정산의 참여자는 ${TREASURER_MAX_PARTICIPANTS_V229157}명까지예요(지금 ${numberWithCommas(error.count)}명).`;
  if (error.code === "fixed_over") return `정해진 금액의 합(${won(error.fixed)})이 나눌 지출(${won(error.total)})보다 많아요. 정해진 금액을 줄이거나 지출을 더 고르세요.`;
  if (error.code === "no_sharers") return `정해진 금액과 면제를 빼고 남은 ${won(error.rest)}을 나눌 사람이 없어요. 한 명 이상을 ‘나누기’로 두세요.`;
  if (error.code === "amount") return `‘${String(error.value ?? "").slice(0, 20)}’은 금액으로 읽지 못했어요. 숫자만 적어 주세요(예: 10000).`;
  return TREASURER_MESSAGES_V229157[error.code] || TREASURER_MESSAGES_V229157.form;
}

// ── 후보·기본값 ──
// 후보 순서(표 순서이자 끝전의 ‘맨 뒤’ 기준) — 지금 정산의 참여자 순서와 같게: ① 기본 참여자(구성원 명단 순서 — settlementBaseParticipant)
// ② 이 범위 지출자 가운데 ①에 없는 사람(기록 순서, 역할과 상관없이 — 나간 사람·조회 전용·승인 대기·차단도 지금 정산처럼 넣는다) ③ 지출을 내지 않은 조회 전용(명단 순서).
// 지출을 내지 않은 승인 대기·차단은 후보가 아니다. base = ①, payers = ②까지의 지출자.
function treasurerCandidatesV229157(members = [], rows = []) {
  const order = [];
  const seen = new Set();
  const add = (raw) => {
    const id = String(raw ?? "").trim();
    if (id && !seen.has(id)) { seen.add(id); order.push(id); }
  };
  const base = new Set();
  for (const member of safeArray(members)) {
    if (!settlementBaseParticipant(member)) continue;
    add(member.user_id);
    base.add(String(member.user_id).trim());
  }
  const payers = new Set();
  for (const row of safeArray(rows)) {
    if (!row || row.type === "income") continue;
    const amount = Math.round(Number(row.amount || 0));
    const uid = String(row.user_id || "").trim();
    if (!Number.isFinite(amount) || amount <= 0 || !uid) continue;
    payers.add(uid);
    add(uid);
  }
  for (const member of safeArray(members)) if (member?.user_id && String(member.role || "").toLowerCase() === "viewer") add(member.user_id);
  return { order, base, payers };
}

// 기본값 줄 값 → { exclude:Set, include:Set, basis, weights(id → 10분의 1 단위) } 또는 null(없음). 꼴이 틀리면 { invalid: true }(기본값 없음으로 보고 알린다).
function treasurerDefaultsFromValueV229157(value) {
  const text = typeof value === "string" ? value : value === null || value === undefined ? "" : JSON.stringify(value);
  if (!text) return null;
  if (treasurerByteLengthV229157(text) > TREASURER_DEFAULTS_MAX_BYTES_V229157) return { invalid: true };
  let row;
  try { row = JSON.parse(text); } catch (_) { return { invalid: true }; }
  if (!row || typeof row !== "object" || Array.isArray(row) || row.v !== 1) return { invalid: true };
  const excludeList = row.exclude === undefined ? [] : row.exclude;
  const includeList = row.include === undefined ? [] : row.include;
  const weightMap = row.weights === undefined ? {} : row.weights;
  if (!Array.isArray(excludeList) || excludeList.length > TREASURER_DEFAULTS_MAX_EXCLUDE_V229157) return { invalid: true };
  if (!Array.isArray(includeList) || includeList.length > TREASURER_MAX_PARTICIPANTS_V229157) return { invalid: true };
  if (!weightMap || typeof weightMap !== "object" || Array.isArray(weightMap)) return { invalid: true };
  if (row.basis !== undefined && row.basis !== "equal" && row.basis !== "share") return { invalid: true };
  const idSet = (list) => {
    const set = new Set();
    for (const id of list) {
      if (typeof id !== "string" || !TREASURER_ID_RE_V229157.test(id)) return null;
      set.add(id);
    }
    return set;
  };
  const exclude = idSet(excludeList);
  const include = idSet(includeList);
  if (!exclude || !include) return { invalid: true };
  const weights = Object.create(null);
  const weightEntries = Object.entries(weightMap);
  if (weightEntries.length > TREASURER_MAX_PARTICIPANTS_V229157) return { invalid: true };
  for (const [id, raw] of weightEntries) {
    const tenths = typeof raw === "string" ? treasurerWeightTenthsV229157(raw) : null;
    if (!TREASURER_ID_RE_V229157.test(id) || tenths === null) return { invalid: true };
    weights[id] = tenths;
  }
  return { exclude, include, basis: row.basis === "share" ? "share" : "equal", weights };
}

// 처음 고른 참여자 = (기본 참여자 ∪ 이 범위 지출자 − exclude) ∪ (include 가운데 후보), 후보 순서. 기본값이 없으면 지금 정산의 참여자와 같은 사람들이다.
function treasurerDefaultPeopleV229157(order = [], base = new Set(), payers = new Set(), defaults = null) {
  return safeArray(order).filter((id) => ((base.has(id) || payers.has(id)) && !defaults?.exclude?.has(id)) || Boolean(defaults?.include?.has(id)));
}

// ── 주소 읽기 ──
// unit(month|period|event)·month·start·end·event 와 set=1(계산 폼으로 보냄 — 없으면 기본값을 쓴다)·basis·p(참여자, 여러 번)·w_<id>(몫)·r_<id>(share|fixed|exempt)·
// f_<id>(정해진 금액)·e(행사에 넣을 기록, 여러 번 — 체크된 것만 오므로 ‘넣을’ 기록을 싣는다. 설계의 x(뺀 기록)는 스크립트 없이 보낼 수 없어 바꿨다)·
// cv(폼을 그릴 때의 명단 지문 — 기본값 저장만 쓴다)·defaults(기본값 POST 의 save|clear).
// 날짜·이름은 꼴이 맞을 때만 받는다. 오류의 scope: range = 범위를 못 읽음(기록을 읽지 않는다), set = 고른 값을 못 읽음(범위는 그대로 보인다).
// 사람 id 를 후보와 대조하는 일은 후보를 안 뒤(아래 treasurerPeopleV229157)에 한다.
// V22.9.157 (Codex 처음 검토 7·12·14번): 화면 GET 과 기본값 POST 가 이 판독기 하나를 쓴다(POST 는 폼을 treasurerFormParamsV229157 로 옮긴 뒤). 한 값만 오는
// 칸(TREASURER_RANGE_KEYS·SINGLE_KEYS·w_·r_·f_)이 두 번 오면 오류다 — 예전에는 GET 이 마지막 값, POST 가 첫 값을 써서 저장 직후 화면(몫 3)과 새로 연 화면
// (몫 2)이 달랐다. 칸 수는 세면서 상한을 넘는 그 자리에서 멈춘다(예전에는 모두 배열로 옮긴 뒤 셌다). 날짜 두 칸이 모두 비었으면(달 화면의 범위 폼은 날짜를
// 비워 보낸다) 고른 단위의 처음 날짜로 연다 — 달 화면에서 ‘행사’ 로 바꾸면 이달 1일~오늘이 아니라 행사의 처음 날짜(오늘)다. 직접 넣은 날짜는 그대로 쓴다.
function treasurerAskV229157(params, { month = "", today = "" } = {}) {
  const ask = { unit: "month", month, start: "", end: "", event: "", eventText: "", set: false, basis: "", people: [], weights: Object.create(null), rules: Object.create(null), amounts: Object.create(null), included: [], ids: new Set(), rosterDigest: "", action: "", error: null };
  const fail = (scope, code) => {
    ask.error = { scope, code };
    return ask;
  };
  const entries = [];
  for (const entry of params) {
    entries.push(entry);
    if (entries.length > TREASURER_MAX_PARAMS_V229157) return fail("range", "form");
  }
  // 범위 칸이 두 번 오면 범위를 못 읽은 것(기록을 읽지 않는다). 고른 값 칸이 두 번 오면 범위는 그대로 읽어 보이고 고른 값 오류로 끝낸다(기본값 POST 의 동작도
  // 읽지 않는다 — 저장·지우기 모두 거절).
  const seen = new Set();
  let setDuplicate = false;
  for (const [key] of entries) {
    const range = TREASURER_RANGE_KEYS_V229157.has(key);
    if (!range && !TREASURER_SINGLE_KEYS_V229157.has(key) && !/^[wrf]_/.test(key)) continue;
    if (seen.has(key)) {
      if (range) return fail("range", "form");
      setDuplicate = true;
    }
    seen.add(key);
  }
  ask.set = params.get("set") === "1";
  ask.action = setDuplicate ? "" : String(params.get("defaults") ?? "");
  const digest = String(params.get("cv") ?? "");
  ask.rosterDigest = /^[0-9a-f]{16}$/.test(digest) ? digest : "";
  const unit = params.get("unit");
  if (unit !== null && !["month", "period", "event"].includes(unit)) return fail("range", "form");
  ask.unit = unit || "month";
  ask.eventText = String(params.get("event") ?? "").slice(0, 200);
  if (ask.unit !== "month") {
    const startRaw = String(params.get("start") ?? "").trim();
    const endRaw = String(params.get("end") ?? "").trim();
    if (!startRaw && !endRaw && !ask.set) {
      const current = month === String(today).slice(0, 7);
      ask.start = ask.unit === "period" ? `${month}-01` : current ? today : `${month}-01`;
      ask.end = ask.unit === "period" ? (current ? today : treasurerMonthEndV229157(month)) : ask.start;
    } else {
      ask.start = startRaw;
      ask.end = endRaw;
      if (!isValidTransactionDateString(ask.start) || !isValidTransactionDateString(ask.end)) return fail("range", "date");
      const span = (treasurerDayMsV229157(ask.end) - treasurerDayMsV229157(ask.start)) / 86400000;
      if (span < 0) return fail("range", "date_order");
      if (span + 1 > TREASURER_MAX_PERIOD_DAYS_V229157) return fail("range", "date_span");
    }
    if (ask.unit === "event") {
      const name = treasurerEventNameV229157(params.get("event"));
      if (name === null) return fail("range", "event_name");
      ask.event = name;
    }
  }
  if (setDuplicate) return fail("set", "form");
  if (!ask.set) return ask;
  const basis = params.get("basis");
  if (basis !== "equal" && basis !== "share") return fail("set", "form");
  ask.basis = basis;
  for (const [key, raw] of entries) {
    const text = String(raw ?? "");
    // 사람·기록 id 는 자르지 않고 꼴(160자까지)을 본다 — 잘라 읽으면 다른 id 가 된다.
    if (key === "p") {
      if (!TREASURER_ID_RE_V229157.test(text)) return fail("set", "unknown_person");
      if (!ask.people.includes(text)) ask.people.push(text);
      ask.ids.add(text);
      continue;
    }
    if (key === "e") {
      if (!TREASURER_ID_RE_V229157.test(text)) return fail("set", "form");
      if (!ask.included.includes(text)) ask.included.push(text);
      if (ask.included.length > TREASURER_MAX_EVENT_ROWS_V229157) return fail("set", "form");
      continue;
    }
    const field = /^([wrf])_(.+)$/.exec(key);
    if (!field) continue;
    // 되돌려 보이는 값(몫·금액 칸)은 64자까지만 싣는다 — 그보다 긴 값은 어차피 꼴이 틀려 오류로 보인다.
    const value = text.slice(0, 64);
    if (!TREASURER_ID_RE_V229157.test(field[2])) return fail("set", "unknown_person");
    ask.ids.add(field[2]);
    if (field[1] === "w") ask.weights[field[2]] = value;
    else if (field[1] === "r") {
      if (!["share", "fixed", "exempt"].includes(value)) return fail("set", "form");
      ask.rules[field[2]] = value;
    } else ask.amounts[field[2]] = value;
  }
  return ask;
}

// 기본값 POST 의 폼 → 판독기가 읽는 칸 목록(글 값만, 상한 + 1칸에서 멈춘다 — 판독기가 상한 오류로 본다). 파일 칸이 있으면 null(고른 값 오류).
// 본문 크기는 라우터가 먼저 막는다(worker/router.js 의 boundedFormRequest — /import 밖의 POST 는 64 KB, 넘으면 413).
function treasurerFormParamsV229157(form) {
  const params = new URLSearchParams();
  let count = 0;
  for (const [key, value] of form) {
    if (typeof value !== "string") return null;
    params.append(key, value);
    count += 1;
    if (count > TREASURER_MAX_PARAMS_V229157) break;
  }
  return params;
}

// 범위만 담은 주소 칸(계산 폼의 숨은 칸·다시 여는 주소).
function treasurerRangeQueryV229157(householdId, ask) {
  const params = new URLSearchParams();
  params.set("household_id", householdId);
  params.set("unit", ask.unit);
  params.set("month", ask.month);
  if (ask.unit !== "month") { params.set("start", ask.start); params.set("end", ask.end); }
  if (ask.unit === "event") params.set("event", ask.event);
  return params;
}

// 기본값 POST 가 돌려보내는 주소: 판독기가 읽은 값(저장에 쓴 것과 같은 결과)으로 다시 만든다 — 범위 + (고른 값을 읽었으면) set·basis·p·w_·r_·f_·e·cv.
// 인코딩한 주소가 TREASURER_MAX_LOCATION_BYTES 를 넘으면 고른 값을 빼고 범위만 싣는다(그 화면은 기본값으로 열린다). 범위를 못 읽었으면 가계부·달만.
function treasurerBackLocationV229157(householdId, ask, month, extra = "") {
  const tail = extra ? `&${extra}` : "";
  const bare = `/settlement-summary/treasurer?household_id=${encodeURIComponent(householdId)}&month=${encodeURIComponent(month)}${tail}`;
  if (!ask || ask.error?.scope === "range") return bare;
  const range = treasurerRangeQueryV229157(householdId, ask);
  const rangeOnly = `/settlement-summary/treasurer?${range.toString()}${tail}`;
  if (ask.error || !ask.set) return treasurerByteLengthV229157(rangeOnly) <= TREASURER_MAX_LOCATION_BYTES_V229157 ? rangeOnly : bare;
  const full = new URLSearchParams(range);
  full.set("set", "1");
  full.set("basis", ask.basis);
  if (ask.rosterDigest) full.set("cv", ask.rosterDigest);
  for (const id of ask.people) full.append("p", id);
  for (const [prefix, map] of [["w", ask.weights], ["r", ask.rules], ["f", ask.amounts]]) for (const id of Object.keys(map)) full.set(`${prefix}_${id}`, map[id]);
  for (const id of ask.included) full.append("e", id);
  const location = `/settlement-summary/treasurer?${full.toString()}${tail}`;
  if (treasurerByteLengthV229157(location) <= TREASURER_MAX_LOCATION_BYTES_V229157) return location;
  return treasurerByteLengthV229157(rangeOnly) <= TREASURER_MAX_LOCATION_BYTES_V229157 ? rangeOnly : bare;
}

// ── 화면 ──
// 지금 정산 화면(features/settlement-ops-pages.js handleSettlementSummaryPage)이 켜진 가계부에만 머리 아래에 넣는 카드. 꺼진 가계부는 빈 글이다(부르는 쪽).
function treasurerEntryCardV229157({ householdId = "", month = "" } = {}) {
  const href = `/settlement-summary/treasurer?household_id=${encodeURIComponent(householdId)}&month=${encodeURIComponent(month)}`;
  return `<section class="card"><h2>총무 정산</h2><p class="note">기간이나 행사로 묶고, 참여자·몫·정해진 금액·면제를 정해 나눕니다. 아래 정산 방식(동일·비율·인원수·품목별)은 그대로입니다.</p><p><a class="btn" href="${escapeHtml(href)}">총무 정산 열기</a></p></section>`;
}

const TREASURER_PAGE_STYLE_V229157 = `<style>*{box-sizing:border-box}body{margin:0;background:#f7f8fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1180px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:24px;padding:20px;margin:12px 0;box-shadow:0 12px 30px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0f766e));color:#fff}.hero p{color:#ccfbf1;line-height:1.6}.hero a{color:inherit}h2{font-size:18px;margin:0 0 10px}h3{font-size:15px;margin:14px 0 8px}.tsCols{display:grid;gap:0 16px}.tsCols>div{min-width:0}@media(min-width:960px){.tsCols{grid-template-columns:380px minmax(0,1fr);align-items:start}}.tsChoices{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px;border:0;padding:0}.tsChoices legend{font-weight:900;margin-bottom:8px;padding:0}.tsChoices label{display:inline-flex;align-items:center;gap:6px;min-height:40px;border:1px solid #e5e7eb;border-radius:999px;padding:6px 12px;background:#f8fafc}.tsField{display:grid;gap:6px;margin:10px 0}.tsField span{font-size:13px;font-weight:900;color:#475467}.tsDates{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}.tsDates .tsHint{grid-column:1/-1;margin:0;font-size:13px}input[type=text],input[type=date],input[type=month],input[type=number]{width:100%;min-width:0;height:44px;border:1px solid #d1d5db;border-radius:14px;background:#fff;padding:0 11px;font:inherit}.tsPeople{display:grid;gap:8px}.tsPerson{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border:1px solid #e5e7eb;border-radius:16px;padding:10px 12px}.tsPerson label{display:inline-flex;align-items:center;gap:8px}.tsPerson small,.tsMuted{color:#64748b}.tsWeight{display:inline-flex;align-items:center;gap:6px}.tsWeight input{width:96px}.tsMore{border:1px solid #e5e7eb;border-radius:16px;padding:10px 12px;margin:10px 0}.tsMore summary{cursor:pointer;font-weight:900;min-height:32px}.tsRule{border:1px solid #e5e7eb;border-radius:14px;padding:10px;margin:8px 0}.tsRule legend{font-weight:900;padding:0 4px}.tsRule label{display:inline-flex;align-items:center;gap:6px;margin:4px 10px 4px 0}.tsRule input[type=text]{width:140px;height:40px}.tsRows label{display:flex;gap:8px;align-items:flex-start;padding:6px 0;border-bottom:1px solid #f1f5f9}.tsMuted a{color:inherit;font-weight:900}.tsActions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.btn,button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border-radius:13px;padding:0 14px;text-decoration:none;border:0;background:#111827;color:#fff!important;font:inherit;font-weight:1000;cursor:pointer}.light{background:#eff6ff!important;color:#1e3a8a!important}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e8edf4;border-radius:19px;padding:15px}.metric span{display:block;color:#64748b;font-size:12px;font-weight:900}.metric b{display:block;font-size:21px;margin-top:4px}.tableWrap{overflow:auto;border:1px solid #e8edf4;border-radius:18px}table{width:100%;border-collapse:collapse;min-width:680px}td,th{border-bottom:1px solid #e8edf4;padding:10px;text-align:left;font-size:13px;vertical-align:top}.tsReason{color:#475467;font-size:12px;line-height:1.5}.plus{color:#166534;font-weight:700}.minus{color:#b91c1c;font-weight:700}.zero{color:#64748b;font-weight:1000}.note,.copy,.ok,.error{border-radius:16px;padding:12px;line-height:1.6;margin:8px 0}.note,.copy{background:#f8fafc;border:1px solid #e5e7eb;color:#475467;overflow-wrap:anywhere}.ok{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46}.error{background:#fef2f2;border:1px solid #fecaca;color:#991b1b}.tsRange:has(#tsUnitMonth:checked) :is(.tsDates,.tsEventName){display:none}.tsRange:has(#tsUnitPeriod:checked) :is(.tsMonth,.tsEventName){display:none}.tsRange:has(#tsUnitEvent:checked) .tsMonth{display:none}.tsSplit:has(#tsBasisEqual:checked) .tsWeight{display:none}html[data-ab-resolved-theme="dark"] :is(.tsPerson,.tsChoices label,.tsMore,.tsRule){background:var(--ab12-surface-raised,#1e2026);color:var(--ab12-text,#edeff3);border-color:var(--ab12-line,#3b475a)}html[data-ab-resolved-theme="dark"] :is(.tsReason,.tsMuted,.tsPerson small,.tsField span){color:var(--ab12-text-muted,#aeb6c8)}@media(max-width:760px){.wrap{padding:12px}.btn,button{width:100%}.hero h1{font-size:25px}}</style>`;

function treasurerRuleLabelV229157(person = {}, basis = "equal") {
  if (person.rule === "absent") return "참여 안 함";
  if (person.rule === "exempt") return "면제";
  if (person.rule === "fixed") return "정해진 금액";
  return basis === "share" ? `나누기 · 몫 ${treasurerTenthsTextV229157(person.tenths)}` : "나누기";
}

function treasurerRangeLabelV229157(ask = {}) {
  if (ask.unit === "month") return ask.month;
  const range = ask.start === ask.end ? ask.start : `${ask.start}~${ask.end}`;
  return ask.unit === "event" ? `${ask.event} (${range})` : range;
}

// 기록 읽기 — 총무 화면과 기본값 POST 가 같게 쓴다(Codex 처음 검토 2·8번). 달·기간·행사 모두 같은 일관성 확인 읽기(data/households-members-rows.js
// fetchStableRowsV229131 — 앞 표식의 정확한 건수·마지막으로 바뀐 20줄을 뒤 표식과 견주고, 읽는 사이 바뀌었으면 처음부터 다시 읽는다. V22.9.153 백업이 쓰는
// 규칙)로 6,000건까지 읽는다. 예전에는 달은 상한 없이 쪽마다 읽어(월 지출 45,000건이면 DB 호출 몫이 떨어져 500), 기간·행사는 쪽 사이에 더한 기록을 두 번
// 셈에 넣거나 저장소가 쪽을 짧게 주면 일부만으로 계산했다. 넘으면 row_limit(이 요청의 호출 몫으로 끝까지 못 읽어도 같은 오류 — 범위를 줄이라고 알린다),
// 읽는 사이 끝내 바뀌면 rows_changed(금액·송금표를 보이지 않는다). 그 밖의 오류는 예전처럼 올린다.
async function treasurerReadRowsV229157(env, hid, ask = {}) {
  const start = ask.unit === "month" ? `${ask.month}-01` : ask.start;
  const last = ask.unit === "month" ? treasurerMonthEndV229157(ask.month) : ask.end;
  try {
    const rows = await fetchAdminRowsRange(env, { householdId: hid, start, end: treasurerNextDayV229157(last), type: "expense", limit: TREASURER_PERIOD_ROW_LIMIT_V229157, stable: true });
    return { rows: safeArray(rows).filter((row) => row && row.type !== "income" && Math.round(Number(row.amount || 0)) > 0) };
  } catch (err) {
    if (isRowLimitExceededError(err)) return { error: "row_limit" };
    if (isRowsChangedDuringReadError(err)) return { error: "rows_changed" };
    throw err;
  }
}

// 기본값의 ‘뺄 사람’ 을 정하는 지금 구성원(승인 대기·차단 밖).
function treasurerCurrentMembersV229157(members = []) {
  return safeArray(members).filter((m) => m?.user_id && !["pending", "blocked"].includes(String(m.role || "").toLowerCase()));
}

// V22.9.157 (Codex 처음 검토 11번): 명단 지문 — 지금 구성원 id 를 정렬해 이은 글의 SHA-256 앞 16자리. 계산 폼이 그릴 때의 지문(cv)을 싣고, 기본값 저장은 잠금
// 안에서 다시 읽은 명단의 지문과 같을 때만 쓴다. 다르면(폼을 연 사이 들어오거나 나간 사람) 저장하지 않고 범위만 다시 연다 — 새 사람은 그 화면에서 기본값대로
// 고른 채 보인다. 보인 후보 목록 전체를 폼에 싣는 방법은 [계산하기](GET) 주소가 후보 200명이면 Cloudflare 주소 상한(16 KB)을 넘어 쓰지 않았다.
async function treasurerRosterDigestV229157(members = []) {
  const ids = [...new Set(treasurerCurrentMembersV229157(members).map((m) => String(m.user_id).trim()))].sort();
  return (await sha256Hex(`treasurer-roster-v1\n${ids.join("\n")}`)).slice(0, 16);
}

// 이 요청에 남은 DB 호출 몫(router.js 가 요청마다 둔다 — 없으면 셀 수 없음).
function treasurerBudgetLeftV229157(env) {
  const budget = env?.__AB_DB_BUDGET;
  return budget ? Number(budget.limit || 50) - Math.max(0, Number(budget.reserved || 0)) - Number(budget.used || 0) : Infinity;
}

// 기본값 줄의 새 값 — 명단(잠금 안에서 다시 읽은 것)과 판독기가 읽은 고른 값으로 만든다. 고른 지금 구성원이 없으면(빈 선택·나간 지출자만) ‘모두 빼기’ 로
// 저장하지 않는다(Codex 처음 검토 7번).
function treasurerDefaultsValueV229157(members = [], ask = {}, userId = "") {
  const picked = new Set(safeArray(ask.people));
  const current = treasurerCurrentMembersV229157(members);
  const currentIds = [...new Set(current.map((m) => String(m.user_id).trim()))];
  const viewers = new Set(current.filter((m) => String(m.role || "").toLowerCase() === "viewer").map((m) => String(m.user_id).trim()));
  const chosen = currentIds.filter((id) => picked.has(id));
  if (!chosen.length) return { error: "none" };
  if (chosen.length > TREASURER_MAX_PARTICIPANTS_V229157) return { error: "too_many" };
  const exclude = currentIds.filter((id) => !picked.has(id));
  const include = currentIds.filter((id) => viewers.has(id) && picked.has(id));
  const weights = Object.create(null);
  if (ask.basis === "share") {
    for (const id of chosen) {
      const raw = ask.weights?.[id];
      if (raw === undefined || String(raw).trim() === "") continue;
      const tenths = treasurerWeightTenthsV229157(raw);
      if (tenths === null) return { error: "invalid" };
      if (tenths !== 10) weights[id] = treasurerTenthsTextV229157(tenths);
    }
  }
  if (exclude.length > TREASURER_DEFAULTS_MAX_EXCLUDE_V229157) return { error: "too_large" };
  const value = JSON.stringify({ v: 1, exclude, include, basis: ask.basis === "share" ? "share" : "equal", weights, saved_by: userId, saved_at: new Date().toISOString() });
  if (treasurerByteLengthV229157(value) > TREASURER_DEFAULTS_MAX_BYTES_V229157) return { error: "too_large" };
  return { value };
}

// GET /settlement-summary/treasurer — 켜진 가계부만(꺼짐·못 읽음 = 지금 정산 화면으로 303, 알림 없음). 자바스크립트 없이 두 GET 폼(범위·계산)으로 돈다.
// 가계부 id 없이 열면 지금 정산과 같은 가계부 기억(runtime/config-readiness.js AB_HOUSEHOLD_MEMORY_PATHS — Codex 처음 검토 13번)을 쓴다.
async function handleTreasurerSettlementPageV229157(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const user = await fetchUserById(env, userId);
  const access = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
  if (access.restricted) return myAccessStatusResponse({ env, user, household: access.restricted, role: access.restricted.role, month });
  if (!access.selected) return redirectResponse("/my?err=household_required");
  const selected = access.selected;
  const hid = String(selected.id);
  const settlementHref = `/settlement-summary?household_id=${encodeURIComponent(hid)}&month=${encodeURIComponent(month)}`;
  // 스위치부터 본다 — 꺼졌으면 기록·명단을 읽지 않는다.
  if (!(await treasurerEnabledV229157(env, hid))) return redirectResponse(settlementHref);
  const today = formatDate(nowKstDate());
  const ask = treasurerAskV229157(url.searchParams, { month, today });
  const view = {
    env, url, ask, month, today, hid, settlementHref, role: String(selected.role || ""), canManage: canManageMyHousehold(selected.role),
    householdName: householdChoiceLabelV229118(selected, access.households) || selected.name || "가계부", notices: [],
  };
  if (refundLinksEnabled(env)) view.notices.push(TREASURER_MESSAGES_V229157.refund_flag);
  const rangePage = (rangeError) => htmlResponse(renderTreasurerPageV229157({ ...view, rangeError }));
  if (ask.error?.scope === "range") return rangePage(ask.error);
  const [members, defaultsRead, rowsRead] = await Promise.all([
    fetchHouseholdMembers(env, hid),
    getSettingValueStrict(env, treasurerDefaultsKeyV229157(hid)).then((value) => ({ value }), () => ({ failed: true })),
    treasurerReadRowsV229157(env, hid, ask),
  ]);
  if (rowsRead.error) return rangePage({ scope: "range", code: rowsRead.error });
  const expenseRows = rowsRead.rows;
  if (ask.unit === "event" && expenseRows.length > TREASURER_MAX_EVENT_ROWS_V229157) return rangePage({ scope: "range", code: "event_rows" });
  // V22.9.157 (Codex 처음 검토 9번): 후보가 상한을 넘으면 이름을 읽기 전에 멈춘다(명단 보충·이름 조회·송금표를 만들지 않는다). 명단 보충은 이미 후보인
  // 지출자의 역할만 바로잡으므로 후보 수는 보충 전과 같다.
  const first = treasurerCandidatesV229157(members, expenseRows);
  if (first.order.length > TREASURER_MAX_CANDIDATES_V229157) {
    const membersOnly = treasurerCandidatesV229157(members, []).order.length;
    return rangePage({ scope: "range", code: membersOnly > TREASURER_MAX_CANDIDATES_V229157 ? "too_many_members" : "too_many_people" });
  }
  const rosterDigest = await treasurerRosterDigestV229157(members);
  const rosterCapped = members?.rosterMaybeCappedV229154 === true;
  // V22.9.157 (Codex 처음 검토 3번): 명단 한 번 읽기는 1,000줄에서 잘린다. 잘렸을 수 있으면 이 범위 지출자 가운데 명단에 없는 사람의 지금 참여 줄을 더
  // 읽는다(V22.9.154 CSV 와 같은 completeSpenderMembersV229154) — 1,000줄 밖의 지금 구성원이 ‘나간 구성원’ 으로 보이지 않게. 몫이 모자라면 계산하지 않는다.
  let roster = members;
  if (rosterCapped) {
    try { roster = await completeSpenderMembersV229154(env, hid, expenseRows, members); } catch (err) {
      if (isRowLimitExceededError(err)) return rangePage({ scope: "range", code: "too_large" });
      throw err;
    }
    view.notices.push(TREASURER_MESSAGES_V229157.roster_capped);
  }
  const { order, base, payers } = roster === members ? first : treasurerCandidatesV229157(roster, expenseRows);
  // V22.9.157 (Codex 처음 검토 9번): 나간 지출자의 이름 조회(사용자 줄 — 100명에 한 번, 꼴이 다른 id 는 한 명에 한 번)에 드는 호출을 먼저 센다. 남은 몫이
  // 모자라면 이름 없는 송금표를 그리지 않고 범위를 줄이라고 알린다.
  const named = memberNameMap(roster);
  const unnamed = [...new Set(expenseRows.map((row) => String(row?.user_id || "").trim()).filter((id) => id && !named[id]))];
  const bulk = unnamed.filter((id) => TREASURER_ID_RE_V229157.test(id)).length;
  if (Math.ceil(bulk / 100) + (unnamed.length - bulk) > treasurerBudgetLeftV229157(env)) return rangePage({ scope: "range", code: "too_large" });
  const former = await fetchFormerSpenderMembers(env, expenseRows, roster);
  const names = householdPersonLabels(roster, former, order);
  const nameOf = (id) => names.get(id) || "구성원";
  const roleOf = new Map(safeArray(roster).filter((m) => m?.user_id).map((m) => [String(m.user_id).trim(), String(m.role || "member").toLowerCase()]));
  // 고른 값: 계산 폼으로 보냈으면(set=1) 그 값, 아니면 기본값 줄(없으면 지금 정산과 같은 참여자 — 기본 참여자 + 이 범위 지출자, 모두 ‘나누기’·몫 1).
  let basis = "equal";
  let people = [];
  const weightTenths = Object.create(null);
  const rules = Object.create(null);
  let inputError = ask.error;
  if (ask.set) {
    basis = ask.basis || "equal";
    people = order.filter((id) => ask.people.includes(id));
    if (!inputError && [...ask.ids].some((id) => !order.includes(id))) inputError = { scope: "set", code: "unknown_person" };
    for (const id of people) {
      const choice = ask.rules[id] || "share";
      const rawWeight = ask.weights[id];
      const parsedWeight = rawWeight === undefined || String(rawWeight).trim() === "" ? 10 : treasurerWeightTenthsV229157(rawWeight);
      weightTenths[id] = parsedWeight ?? 10;
      if (choice === "exempt") rules[id] = { t: "exempt" };
      else if (choice === "fixed") {
        const raw = String(ask.amounts[id] ?? "").trim();
        const amount = treasurerFixedAmountV229157(raw);
        if (amount === null && !inputError) inputError = raw ? { scope: "set", code: "amount", value: raw } : { scope: "set", code: "amount_empty" };
        rules[id] = { t: "fixed", amount: amount ?? 0, text: raw };
      } else {
        // ‘똑같이’ 면 몫 칸은 숨겨진 채 오므로 읽지 않는다(꼴이 틀려도 오류가 아니다).
        if (basis === "share" && parsedWeight === null && !inputError) inputError = { scope: "set", code: "weight" };
        rules[id] = { t: "share", tenths: basis === "share" ? parsedWeight ?? 10 : 10 };
      }
    }
  } else {
    const defaults = defaultsRead.failed ? null : treasurerDefaultsFromValueV229157(defaultsRead.value);
    if (defaultsRead.failed || defaults?.invalid) view.notices.push(TREASURER_MESSAGES_V229157.defaults_unreadable);
    const usable = defaults && !defaults.invalid ? defaults : null;
    basis = usable?.basis || "equal";
    people = treasurerDefaultPeopleV229157(order, base, payers, usable);
    if (usable) {
      const known = new Set([...roleOf.keys(), ...order]);
      const stale = new Set([...usable.exclude, ...usable.include, ...Object.keys(usable.weights)].filter((id) => !known.has(id)));
      if (stale.size) view.notices.push(`기본값의 ${numberWithCommas(stale.size)}명은 지금 구성원이 아니어서 뺐어요.`);
    }
    const joined = new Set(people);
    for (const id of order) {
      const tenths = usable && Object.hasOwn(usable.weights, id) ? usable.weights[id] : 10;
      weightTenths[id] = tenths;
      if (joined.has(id)) rules[id] = { t: "share", tenths: basis === "share" ? tenths : 10 };
    }
  }
  // 행사: 계산 폼으로 보냈으면 고른 기록(e)만, 처음 열면 그 기간의 지출 모두.
  const pickedRows = ask.unit === "event" && ask.set ? new Set(ask.included) : null;
  const calcRows = pickedRows ? expenseRows.filter((row) => pickedRows.has(String(row.id))) : expenseRows;
  const model = inputError ? null : treasurerModelV229157({ rows: calcRows, order, participants: people, basis, rules });
  const error = inputError ? treasurerModelErrorTextV229157(inputError) : model.error ? treasurerModelErrorTextV229157(model.error) : "";
  const html = renderTreasurerPageV229157({ ...view, order, people, basis, rules, weightTenths, nameOf, roleOf, expenseRows, calcRows, model, error, inputError, rosterDigest });
  // V22.9.157 (Codex 처음 검토 9번): 마지막 막음 — 그린 응답이 상한을 넘으면(후보 상한 안에서 이름이 아주 긴 경우) 결과 대신 줄이라는 안내만 보낸다.
  if (treasurerByteLengthV229157(html) > TREASURER_MAX_RESPONSE_BYTES_V229157) return rangePage({ scope: "range", code: "too_large" });
  return htmlResponse(html);
}

function renderTreasurerPageV229157(view) {
  const { env, url, ask, month, today, hid, householdName, role, canManage, settlementHref, notices = [], rangeError = null } = view;
  const won = (value) => `${numberWithCommas(value)}원`;
  const msg = String(url.searchParams.get("msg") || "");
  const err = String(url.searchParams.get("err") || "");
  const flashOk = msg === "treasurer_defaults_saved" ? TREASURER_MESSAGES_V229157.defaults_saved : msg === "treasurer_defaults_cleared" ? TREASURER_MESSAGES_V229157.defaults_cleared : "";
  const flashErr = /^treasurer_defaults_(manage|invalid|too_large|too_many|busy|failed|none|unknown|changed|roster_capped|unavailable)$/.test(err) ? TREASURER_MESSAGES_V229157[err.replace("treasurer_", "")] : "";
  const flash = `${flashOk ? `<div class="ok" role="status">${escapeHtml(flashOk)}</div>` : ""}${flashErr ? `<div class="error" role="alert">${escapeHtml(flashErr)}</div>` : ""}`;
  const unitRadio = (value, id, label) => `<label><input type="radio" id="${id}" name="unit" value="${value}"${ask.unit === value ? " checked" : ""}/> ${label}</label>`;
  // V22.9.157 (Codex 처음 검토 14번): 달 화면의 날짜 칸은 비워 둔다 — 비운 채 ‘기간’·‘행사’ 로 바꾸면 그 단위의 처음 날짜(기간 = 이 달 1일~오늘·말일,
  // 행사 = 오늘 하루)로 연다(treasurerAskV229157). 예전에는 이 달 1일~오늘을 채워 두어 행사로 바꾸면 한 달치를 행사로 읽었다. 기간·행사 화면은 그 날짜 그대로.
  const validDay = (value) => (isValidTransactionDateString(value) ? value : "");
  const startValue = ask.unit === "month" ? "" : validDay(ask.start);
  const endValue = ask.unit === "month" ? "" : validDay(ask.end);
  const datesHint = ask.unit === "month" ? `<p class="tsMuted tsHint">날짜를 비워 두면 기간은 이 달 1일부터(이번 달이면 오늘까지), 행사는 하루로 열어요.</p>` : "";
  // 확인 필요(Codex 처음 검토): 숨을 수 있는 칸이 있어 두 폼 모두 브라우저 검사를 끈다(novalidate) — 검사는 서버가 한다.
  const rangeForm = `<section class="card abV5SectionCard"><h2>① 무엇을 나눌까요</h2><form class="tsRange" method="get" action="/settlement-summary/treasurer" novalidate><input type="hidden" name="household_id" value="${escapeHtml(hid)}"/>`
    + `<fieldset class="tsChoices"><legend class="tsMuted">단위</legend>${unitRadio("month", "tsUnitMonth", "달")}${unitRadio("period", "tsUnitPeriod", "기간")}${unitRadio("event", "tsUnitEvent", "행사")}</fieldset>`
    + `<label class="tsField tsMonth"><span>달</span><input type="month" name="month" value="${escapeHtml(month)}"/></label>`
    + `<div class="tsDates"><label class="tsField"><span>시작 날짜</span><input type="date" name="start" value="${escapeHtml(startValue)}"/></label><label class="tsField"><span>끝 날짜</span><input type="date" name="end" value="${escapeHtml(endValue)}"/></label>${datesHint}</div>`
    + `<label class="tsField tsEventName"><span>행사 이름</span><input type="text" name="event" value="${escapeHtml(ask.event || ask.eventText)}" maxlength="${TREASURER_EVENT_NAME_MAX_V229157}" placeholder="예: 11월 MT"/></label>`
    + `<div class="tsActions"><button type="submit">이 범위로 보기</button></div><p class="tsMuted">범위를 바꾸면 참여자와 몫은 기본값으로 다시 시작해요.</p></form></section>`;
  const noticeHtml = notices.map((text) => `<div class="note">${escapeHtml(text)}</div>`).join("");
  const head = `<section class="hero abV5PageHeader"><div class="abV5PageHeaderTop"><div class="abV5PageTitle"><h1>총무 정산</h1><p>${escapeHtml(householdName)} · <a href="${escapeHtml(settlementHref)}">‹ 정산으로 돌아가기</a></p></div></div></section>`;
  let splitForm;
  let resultHtml;
  let transferHtml = "";
  let copyHtml = "";
  if (rangeError) {
    splitForm = `<section class="card abV5SectionCard"><h2>② 어떻게 나눌까요</h2><p class="tsMuted">위 범위를 고친 뒤 [이 범위로 보기]를 눌러 주세요.</p></section>`;
    resultHtml = `<section class="card abV5SectionCard"><h2>결과</h2>${noticeHtml}<div class="error" role="alert">${escapeHtml(treasurerModelErrorTextV229157(rangeError))}</div><p class="tsMuted">계산하지 않았어요.</p></section>`;
  } else {
    const { order, people, basis, rules, weightTenths, nameOf, roleOf, expenseRows, calcRows, model, error, inputError, rosterDigest = "" } = view;
    const joined = new Set(people);
    const rangeQuery = treasurerRangeQueryV229157(hid, ask);
    const rangeHidden = [...rangeQuery].map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}"/>`).join("");
    const basisRadio = (value, id, label) => `<label><input type="radio" id="${id}" name="basis" value="${value}"${basis === value ? " checked" : ""}/> ${label}</label>`;
    const paidIn = Object.create(null);
    for (const row of safeArray(calcRows)) {
      const uid = String(row.user_id || "").trim();
      if (uid) paidIn[uid] = (paidIn[uid] || 0) + Math.round(Number(row.amount || 0));
    }
    // 참여자가 상한을 넘으면 몫·규칙 칸을 그리지 않는다(주소가 너무 길어지지 않게 — 줄인 뒤 [계산하기]를 누르면 생긴다).
    const showInputs = people.length <= TREASURER_MAX_PARTICIPANTS_V229157;
    const personRows = order.map((id) => {
      const name = nameOf(id);
      // 확인 필요(Codex 처음 검토): ‘똑같이’ 면 CSS 로만 숨는 칸이라 브라우저 제약(min·max·step)을 두지 않는다 — 숫자 자판만 띄우고 검사는 서버가 한다.
      const weightInput = joined.has(id) && showInputs ? `<label class="tsWeight"><span class="tsMuted">몫</span><input type="text" inputmode="decimal" name="w_${escapeHtml(id)}" value="${escapeHtml(treasurerTenthsTextV229157(weightTenths[id] ?? 10))}" aria-label="${escapeHtml(name)} 몫"/></label>` : "";
      const facts = [roleOf.has(id) ? userHouseholdRoleLabel(roleOf.get(id)) : "", paidIn[id] ? `낸 ${won(paidIn[id])}` : ""].filter(Boolean).join(" · ");
      return `<div class="tsPerson"><label><input type="checkbox" name="p" value="${escapeHtml(id)}"${joined.has(id) ? " checked" : ""}/> <b>${escapeHtml(name)}</b>${facts ? ` <small>${escapeHtml(facts)}</small>` : ""}</label>${weightInput}</div>`;
    }).join("");
    const ruleRows = showInputs ? people.map((id) => {
      const name = nameOf(id);
      const rule = rules[id] || { t: "share" };
      const fixedValue = rule.t === "fixed" ? String(rule.text ?? rule.amount ?? "") : "";
      const radio = (value, label) => `<label><input type="radio" name="r_${escapeHtml(id)}" value="${value}"${rule.t === value ? " checked" : ""}/> ${label}</label>`;
      return `<fieldset class="tsRule"><legend>${escapeHtml(name)}</legend>${radio("share", "나누기")}${radio("fixed", "정해진 금액")}<input type="text" inputmode="numeric" name="f_${escapeHtml(id)}" value="${escapeHtml(fixedValue)}" maxlength="16" placeholder="예: 10000" aria-label="${escapeHtml(name)} 정해진 금액"/>원 ${radio("exempt", "면제")}</fieldset>`;
    }).join("") : "";
    const moreOpen = people.some((id) => rules[id] && rules[id].t !== "share") || ["amount", "amount_empty"].includes(inputError?.code);
    const moreBlock = ruleRows ? `<details class="tsMore"${moreOpen ? " open" : ""}><summary>더 자세히 — 정해진 금액·면제</summary><p class="tsMuted">정해진 금액은 먼저 빼고, 남은 돈을 ‘나누기’ 사람끼리 나눠요. 면제는 부담이 없어요. 참여자를 바꾼 뒤에는 [계산하기]를 누르면 그 사람의 칸이 생겨요.</p>${ruleRows}</details>` : "";
    const eventBlock = ask.unit === "event" ? `<details class="tsMore tsRows" open><summary>행사에 넣을 지출 — ${numberWithCommas(expenseRows.length)}건 중 ${numberWithCommas(calcRows.length)}건</summary>${expenseRows.map((row) => {
      const uid = String(row.user_id || "").trim();
      const day = String(row.transaction_date || "").slice(5).replace("-", "/");
      return `<label><input type="checkbox" name="e" value="${escapeHtml(row.id)}"${calcRows.includes(row) ? " checked" : ""}/> <span>${escapeHtml(day)} ${escapeHtml(row.memo || row.category || "지출")} · ${escapeHtml(uid ? nameOf(uid) : "지출자 미지정")} · ${won(Math.round(Number(row.amount || 0)))}</span></label>`;
    }).join("") || `<p class="tsMuted">이 기간에 지출 기록이 없어요.</p>`}</details>` : "";
    // V22.9.157 (Codex 처음 검토 10번): 참여자·규칙만 비우고 단위·날짜와 행사에 고른 지출(e)은 그대로 둔다.
    const noneQuery = new URLSearchParams(rangeQuery);
    noneQuery.set("set", "1");
    noneQuery.set("basis", basis);
    if (ask.unit === "event") for (const row of calcRows) noneQuery.append("e", String(row.id));
    const noneHref = `/settlement-summary/treasurer?${noneQuery.toString()}`;
    const pickNone = order.length > 10 || people.length > TREASURER_MAX_PARTICIPANTS_V229157 ? `<p class="tsMuted"><a href="${escapeHtml(noneHref)}">모두 빼고 다시 고르기</a></p>` : "";
    const manageButtons = canManage
      ? `<button type="submit" class="light" formmethod="post" formaction="/my/settlement/treasurer-defaults" name="defaults" value="save">이 선택을 기본값으로</button><button type="submit" class="light" formmethod="post" formaction="/my/settlement/treasurer-defaults" name="defaults" value="clear">기본값 지우기</button>`
      : "";
    splitForm = `<section class="card abV5SectionCard"><form class="tsSplit" method="get" action="/settlement-summary/treasurer" novalidate>${rangeHidden}<input type="hidden" name="set" value="1"/><input type="hidden" name="cv" value="${escapeHtml(rosterDigest)}"/>`
      + `<h2>② 어떻게 나눌까요</h2><fieldset class="tsChoices"><legend class="tsMuted">나누는 법</legend>${basisRadio("equal", "tsBasisEqual", "똑같이")}${basisRadio("share", "tsBasisShare", "몫")}</fieldset>`
      + `<h2>③ 누가 나눌까요 — ${numberWithCommas(order.length)}명 중 ${numberWithCommas(people.length)}명</h2>${pickNone}<div class="tsPeople">${personRows || `<p class="tsMuted">후보가 없어요. 참여자·초대 화면에서 구성원을 확인해 주세요.</p>`}</div>`
      + `${moreBlock}${eventBlock}<div class="tsActions"><button type="submit">계산하기</button>${manageButtons}</div>`
      + `${canManage ? "" : `<p class="tsMuted">기본값은 소유자·관리자가 저장할 수 있어요.</p>`}</form></section>`;
    if (error) {
      resultHtml = `<section class="card abV5SectionCard"><h2>결과</h2>${noticeHtml}<div class="error" role="alert">${escapeHtml(error)}</div><p class="tsMuted">계산하지 않았어요. 조건을 고친 뒤 [계산하기]를 눌러 주세요.</p></section>`;
    } else {
      const extra = [
        model.unknownPaid ? `지출자 미지정 ${won(model.unknownPaid)}은 정산에서 뺐어요. 기록 화면에서 지출자를 정한 뒤 다시 계산하세요.` : "",
        ...model.absent.filter((p) => p.paid > 0).map((p) => `${nameOf(p.user_id)} 님은 이번 정산에 참여하지 않아 낸 ${won(p.paid)}을 모두 돌려받아요.`),
        model.total ? "" : TREASURER_MESSAGES_V229157.empty,
      ].filter(Boolean).map((text) => `<div class="note">${escapeHtml(text)}</div>`).join("");
      const tableRows = model.people.map((p) => {
        const cls = p.balance > 0 ? "plus" : p.balance < 0 ? "minus" : "zero";
        const state = p.balance > 0 ? `받을 금액 ${won(p.balance)}` : p.balance < 0 ? `보낼 금액 ${won(Math.abs(p.balance))}` : "정산 차액 없음";
        return `<tr><td data-label="참여자"><b>${escapeHtml(nameOf(p.user_id))}</b></td><td data-label="정하기">${escapeHtml(treasurerRuleLabelV229157(p, model.basis))}</td><td data-label="낸 금액">${won(p.paid)}</td><td data-label="부담액">${won(p.share)}</td><td data-label="정산 상태" class="${cls}">${state}</td><td data-label="근거" class="tsReason">${escapeHtml(treasurerReasonV229157(p, model))}</td></tr>`;
      }).join("");
      resultHtml = `<section class="card abV5SectionCard"><h2>결과 — ${escapeHtml(treasurerRangeLabelV229157(ask))}</h2>${noticeHtml}`
        + `<div class="grid abV5KpiGrid"><div class="metric abV5Kpi"><span>나눌 지출</span><b>${won(model.total)}</b><small class="tsMuted">${numberWithCommas(model.itemCount)}건</small></div><div class="metric abV5Kpi"><span>참여자</span><b>${numberWithCommas(model.participantCount)}명</b></div><div class="metric abV5Kpi"><span>정해진 금액</span><b>${won(model.fixedTotal)}</b></div><div class="metric abV5Kpi"><span>${model.basis === "share" ? "몫으로 나눈 돈" : "똑같이 나눈 돈"}</span><b>${won(model.rest)}</b></div></div>`
        + `${extra}<h3>사람별</h3><div class="tableWrap abStackWrap"><table class="abStackTable"><thead><tr><th>참여자</th><th>정하기</th><th>낸 금액</th><th>부담액</th><th>정산 상태</th><th>근거</th></tr></thead><tbody>${tableRows || `<tr><td colspan="6">정산할 참여자가 없어요.</td></tr>`}</tbody></table></div></section>`;
      const named = model.transfers.map((t) => ({ from: nameOf(t.from), to: nameOf(t.to), amount: t.amount }));
      transferHtml = `<section class="card abV5SectionCard"><h2>송금 제안</h2><div class="tableWrap abStackWrap"><table class="abStackTable"><thead><tr><th>보낼 사람</th><th>받을 사람</th><th>금액</th></tr></thead><tbody>${renderTransferRows(named)}</tbody></table></div><p class="tsMuted">받을 금액과 보낼 금액을 큰 순서로 맞춰 송금 횟수를 줄였어요. 실제 송금 전에 참여자와 금액을 확인하세요.</p></section>`;
      const transferText = named.map((t) => `${t.from} → ${t.to} ${won(t.amount)}`).join("\n") || "송금 제안 없음";
      const copyText = [
        `${householdName} 총무 정산 · ${treasurerRangeLabelV229157(ask)}`,
        `나누는 법: ${model.basis === "share" ? "몫" : "똑같이"}`,
        `나눌 지출: ${won(model.total)}(${numberWithCommas(model.itemCount)}건)`,
        `참여자: ${numberWithCommas(model.participantCount)}명`,
        ...(model.fixedTotal ? [`정해진 금액: ${won(model.fixedTotal)}`] : []),
        "",
        transferText,
      ].join("\n");
      copyHtml = `<section class="card abV5SectionCard"><h2>공유 문구</h2><div class="copy" id="treasurerCopy">${escapeHtml(copyText).replace(/\n/g, "<br/>")}</div><p><button type="button" id="copyTreasurer">문구 복사</button></p></section>`;
    }
  }
  const script = copyHtml ? `<script>(function(){var b=document.getElementById('copyTreasurer'),box=document.getElementById('treasurerCopy');if(!b||!box)return;b.addEventListener('click',function(){var text=box.innerText;var done=function(){b.textContent='복사됨';};if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done);else{window.prompt('복사하세요',text);}});})();</script>` : "";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><meta name="robots" content="noindex,nofollow"/><title>${escapeHtml(appName(env))} · 총무 정산</title>${TREASURER_PAGE_STYLE_V229157}</head><body>${renderUnifiedNav("settlement", { month, householdId: hid, householdName, role })}<main class="wrap">${flash}${head}<div class="tsCols"><div>${rangeForm}${splitForm}</div><div>${resultHtml}${transferHtml}${copyHtml}</div></div></main>${script}</body></html>`;
}

// ── 기본값 저장·지우기(POST /my/settlement/treasurer-defaults — 총무 화면 계산 폼의 두 단추가 formaction 으로 보낸다) ──
// 소유자·관리자만. 같은 출처 확인은 라우터 앞단의 csrfOriginAllowed 다 — 정산 완료(/my/settlement/save)·가계부 삭제·소유권 넘기기·참여 방식 같은 사용자 쪽
// 소유자 전용 POST 가 모두 이 공통 확인만 쓴다(Codex 처음 검토 5번 — 관리자 경로의 엄격한 확인은 카카오톡 안 브라우저처럼 Origin 이 null 이거나 빠진 정상
// 요청을 막는다. 다른 사이트에서 보낸 요청은 공통 확인이 403 으로 막는다). 본문은 라우터가 먼저 64 KB 로 막는다(boundedFormRequest — 넘으면 413).
// 폼은 화면 GET 과 같은 판독기(treasurerAskV229157)로 읽고, 저장과 돌아갈 주소가 그 한 결과를 쓴다(Codex 처음 검토 7·12번 — 한 값 칸이 되풀이되면 저장하지
// 않는다). 저장할 때는 ① 고른 사람·몫·규칙의 id 가 그 범위의 후보인지(화면과 같은 기록 읽기 — 못 읽으면 저장하지 않는다), ② 가계부 잠금 안에서 스위치·요청자의
// 지금 역할(Codex 처음 검토 4번 — 지우기도)·명단을 다시 읽어, 꺼졌으면 지금 정산 화면으로, 소유자·관리자가 아니면 거절, 명단이 1,000줄에서 잘렸으면 거절
// (Codex 처음 검토 3번 — 뺄 사람을 온전히 적을 수 없다), 명단 지문이 폼과 다르면 거절(Codex 처음 검토 11번)한다. 기본값 = 뺄 사람(지금 구성원 가운데 고르지
// 않은 사람)·고른 조회 전용·나누는 법·1 이 아닌 몫(고른 지금 구성원만). 나간 사람·다른 가계부 id 는 담지 않는다.
async function handleTreasurerDefaultsPostV229157(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const params = treasurerFormParamsV229157(await request.formData());
  const householdId = String(params?.get("household_id") || "").trim();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!params || !selected || String(selected.id) !== householdId) return redirectResponse("/my?err=no_household");
  const hid = String(selected.id);
  const month = validMonth(String(params.get("month") || "")) || currentMonthKst();
  const ask = treasurerAskV229157(params, { month, today: formatDate(nowKstDate()) });
  const backTo = (extra, rangeOnly = false) => redirectResponse(treasurerBackLocationV229157(hid, rangeOnly ? { ...ask, set: false } : ask, month, extra));
  if (!canManageMyHousehold(selected.role)) return backTo("err=treasurer_defaults_manage");
  const action = ask.action;
  if (action !== "save" && action !== "clear") return backTo("err=treasurer_defaults_invalid");
  if (action === "save") {
    if (ask.error || !ask.set) return backTo("err=treasurer_defaults_invalid");
    if (!ask.people.length) return backTo("err=treasurer_defaults_none");
    const [members, rowsRead] = await Promise.all([fetchHouseholdMembers(env, hid), treasurerReadRowsV229157(env, hid, ask)]);
    if (members?.rosterMaybeCappedV229154) return backTo("err=treasurer_defaults_roster_capped");
    if (rowsRead.error || (ask.unit === "event" && rowsRead.rows.length > TREASURER_MAX_EVENT_ROWS_V229157)) return backTo("err=treasurer_defaults_unavailable");
    const { order } = treasurerCandidatesV229157(members, rowsRead.rows);
    if (order.length > TREASURER_MAX_CANDIDATES_V229157) return backTo("err=treasurer_defaults_unavailable");
    const candidates = new Set(order);
    if ([...ask.ids].some((id) => !candidates.has(id))) return backTo("err=treasurer_defaults_unknown");
    if (ask.rosterDigest !== await treasurerRosterDigestV229157(members)) return backTo("err=treasurer_defaults_changed", true);
    const early = treasurerDefaultsValueV229157(members, ask, userId);
    if (early.error) return backTo(`err=treasurer_defaults_${early.error}`);
  }
  let outcome;
  try {
    outcome = await withHouseholdSettingsRmw(env, hid, async ({ assertFresh }) => {
      const [state, role, fresh] = await Promise.all([
        treasurerStateV229157(env, hid, { strict: true }),
        getHouseholdMemberRoleStrict(env, userId, hid),
        action === "save" ? fetchHouseholdMembers(env, hid) : null,
      ]);
      if (!state.on) return { off: true };
      if (!canManageMyHousehold(role)) return { refused: "manage" };
      let value = "";
      if (action === "save") {
        if (fresh?.rosterMaybeCappedV229154) return { refused: "roster_capped" };
        if (ask.rosterDigest !== await treasurerRosterDigestV229157(fresh)) return { refused: "changed" };
        const built = treasurerDefaultsValueV229157(fresh, ask, userId);
        if (built.error) return { refused: built.error };
        value = built.value;
      }
      assertFresh();
      await saveSettingValue(env, treasurerDefaultsKeyV229157(hid), value);
      return { saved: true };
    });
  } catch (err) {
    rememberOpsEvent({ kind: "treasurer_defaults_save_failed", severity: "warn", path: "/my/settlement/treasurer-defaults", method: "POST", detail: safeError(err) });
    return backTo(/settings_rmw_busy/.test(safeError(err)) ? "err=treasurer_defaults_busy" : "err=treasurer_defaults_failed");
  }
  if (outcome?.off) return redirectResponse(`/settlement-summary?household_id=${encodeURIComponent(hid)}&month=${encodeURIComponent(month)}`);
  if (outcome?.refused) return backTo(`err=treasurer_defaults_${outcome.refused}`, outcome.refused === "changed");
  return backTo(`msg=${action === "save" ? "treasurer_defaults_saved" : "treasurer_defaults_cleared"}`);
}
// @build:exports-start
export {
  handleTreasurerDefaultsPostV229157, handleTreasurerSettlementPageV229157,
  treasurerDefaultsKeyV229157, treasurerEntryCardV229157, treasurerSettlementSettingsV229157,
  treasurerStateV229157, treasurerSwitchKeyV229157, treasurerSwitchValueV229157,
};
// @build:exports-end
