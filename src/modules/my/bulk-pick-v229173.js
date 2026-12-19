// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { safeError } from "../runtime/leases.js";
import { redirectResponse } from "../runtime/http.js";
import { isValidTransactionDateString } from "../admin/transactions-households.js";
import { safeUserReturnPath } from "../admin/bulk-and-return-paths.js";
import {
  fetchAdminRows, fetchHouseholdMembers, memberNameMap,
} from "../data/households-members-rows.js";
import { safeArray } from "../admin/backup-compare.js";
import { refundLinksEnabled } from "../domain/refund-links.js";
import { loadRefundLinkMonthState } from "../features/settlement-refund-links.js";
import {
  BULK_LIMIT_V229173, bulkUndoKeyV229173, readSettledMarksV229173, runBulkChangeV229173,
  settledCountTextV229173, settledMarksFromValuesV229173, settledMarksKeysV229173,
  settledRangeLabelV229178, settledRangeOfKeyV229178, settledRefundMarkRowsV229173,
  settledSumV229173, spenderToTextV229173, splitSettledRowsV229173, undoBulkV229173,
} from "../features/settled-marks-v229173.js";
import { verifyUserSession } from "../auth/user-session.js";
import { canManageMyHousehold, getMySelectedHousehold } from "./access-control.js";
import { activeSpenderExists, memberCanBeSpender } from "./transactions.js";
import { txDayHeadLabel } from "./home-sections.js";
import { transactionTitleHtmlV229160 } from "./home-v2-render-v229150.js";
import { filterMobileTransactionRows } from "./mobile-home.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { stableShortHash } from "../kakao/identity-chat-first.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.173 거래 내역의 정산 상태(칩·표)와 ‘여러 건 고르기’(사용자 2026-12-16 — 정산한 기록을 가르고, 여러 기록을 한꺼번에 정산 완료로 표시하거나 지출자를 바꾼다).
// 새 화면 주소는 없다: 거래 내역(/app?…&tab=transactions)의 구분에 type=open|done|changed, 고르기에 pick=1 을 더한 것이고, 바꾸는 주소는 POST /my/transactions/bulk 하나다.
//
// 고르기 화면의 약속
//  · 지출만, 500건까지 한 화면에 둔다(쪽을 나누면 ‘모두 고르기’ 가 무엇을 고르는지 알 수 없다). 먼저 좁히고 모두 고른다.
//  · 스크립트가 없어도 고르고 누를 수 있다(칸은 보통 체크 칸, ‘모두 고르기’ 는 모두 골라진 채 다시 여는 링크 pick=all). 스크립트는 건수·합계와 날짜별 고르기만 맡는다.
//  · 고른 기록마다 화면에서 본 금액·지출자·정산 상태를 함께 보낸다(<기록>~<금액>~<지출자 표>~<상태 첫 글자>). 잠금 안에서 다시 읽어 하나라도 다르면 아무것도
//    바꾸지 않는다. 모두 이미 바라던 상태면(단추를 두 번 누름) 바뀐 것이 없다고만 알린다.
//  · 끝나면 같은 조건의 고르기 화면으로 돌아온다. 결과와 [되돌리기] 는 되돌리기 줄(features/settled-marks-v229173.js, 7일)에서 그리므로 다시 열어도 남아 있다.
const BULK_PICK_FILTERS_V229173 = ["by", "from", "to", "q", "quality", "category", "payment_method"];
const BULK_PICK_QUALITY_V229173 = { missing_any: "정리 필요", missing_category: "미분류", missing_payment: "결제수단 미입력", kakao_only: "카톡 기록만", web_only: "웹 기록만" };

// ── 거래 내역 탭이 함께 쓰는 것 ──
// 이 요청이 거래 내역 탭이면 설정 조회 한 번에 얹어 읽을 줄(표시 셋, 고르기 화면이면 되돌리기 줄도)과 고르기를 열 수 있는지를 정한다. DB 호출 수는 그대로다.
function settledTabRequestV229173({ url, userId = "", household = null, month = "", roomView = false } = {}) {
  if (!household?.id || url.searchParams.get("tab") !== "transactions") return null;
  const canPick = !!userId && !roomView && canManageMyHousehold(household.role);
  const asked = String(url.searchParams.get("pick") || "");
  const pick = canPick && ["1", "all"].includes(asked) ? asked : "";
  const undoKey = pick ? bulkUndoKeyV229173(household.id, userId) : "";
  return { canPick, pick, undoKey, keys: [...settledMarksKeysV229173(household.id, month), ...(undoKey ? [undoKey] : [])] };
}

// 이 달 기록의 상태. failed 는 ‘표시 없음’ 이 아니라 ‘못 읽음’ 이다 — 그때는 칩·표를 두지 않고 알린다(없는 것처럼 보이면 정산한 기록을 또 정산하게 된다).
function settledTabStateV229173({ settings = {}, rows = [], members = [], householdId = "", month = "", filter = "" } = {}) {
  const marks = settings.extraUnavailable ? null : settledMarksFromValuesV229173((key) => settings.extra?.get(key), householdId, month);
  const states = marks ? splitSettledRowsV229173(rows, marks, members).states : new Map();
  return { failed: !marks, marks, states, of: (row) => row?.type === "income" ? "" : states.get(String(row?.id)) || "open", filter: marks && ["open", "done", "changed"].includes(filter) ? filter : "" };
}

// 보통 목록의 칩: 이 달에 표시가 하나라도 있거나 이미 그 조건으로 보고 있을 때만 [전체] 다음에 선다. rows = 종류·정산 상태를 뺀 나머지 조건으로 거른 기록.
function settledChipsV229173(state = null, rows = []) {
  if (!state || state.failed || (!state.states.size && !state.filter)) return [];
  const count = { open: 0, done: 0, changed: 0 };
  for (const row of rows) if (row.type !== "income") count[state.of(row)] += 1;
  return [["open", "미정산"], ["done", "정산 완료"], ["changed", "정산 뒤 바뀜"]]
    .filter(([key]) => key !== "changed" || count.changed || state.filter === "changed")
    .map(([key, label]) => [`${label} ${numberWithCommas(count[key])}`, { type: key }, state.filter === key]);
}

// 좁히기 칸의 ‘구분’ 에 더하는 값. PC 오른쪽 칸의 ‘적용한 조건’ 은 이 칸의 글을 읽는다(client/v5-bundle-mains.js).
function settledTypeOptionsV229173(state = null) {
  if (!state || state.failed || (!state.states.size && !state.filter)) return "";
  return [["open", "미정산 지출"], ["done", "정산 완료한 지출"], ["changed", "정산 뒤 바뀐 지출"]].map(([key, label]) => `<option value="${key}"${state.filter === key ? " selected" : ""}>${label}</option>`).join("");
}

// 행의 표는 글자를 더하지 않고(금액 가리기·상세 창이 행의 글을 읽는다) CSS 로 금액 아래에 그린다. 읽어 주는 글은 행의 숨은 글(renderV8TxCards)이 맡는다.
const SETTLED_ROW_CSS_V229173 = `<style>article.v8-tx[data-settled] .v8-tx-main>strong{position:relative;padding-bottom:16px}article.v8-tx[data-settled] .v8-tx-main>strong::before{content:"정산 완료";position:absolute;right:0;bottom:0;font-size:12px;font-weight:600;line-height:16px;letter-spacing:0;color:var(--ab12-muted)}article.v8-tx[data-settled] summary.v8-tx-main>strong::before{right:12px}article.v8-tx[data-settled="changed"] .v8-tx-main>strong::before{content:"정산 뒤 바뀜";color:var(--ab12-warn-text)}</style>`;

function settledListNoticeV229173(state = null) {
  if (state?.failed) return `<p class="txSettledNote" role="status" style="margin:8px 4px;font-size:13px;line-height:1.5;color:var(--ab12-warn-text)">정산 완료 표시를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</p>`;
  return state?.states.size ? SETTLED_ROW_CSS_V229173 : "";
}

// ── 고르기 화면 ──
function bulkPickSpenderKeyV229173(row = {}) {
  const id = String(row?.user_id || "").trim();
  return id ? stableShortHash(id) : "-";
}

// 체크 칸의 값: 화면에서 본 기록 그대로인지 저장할 때 견준다. 표시가 있던 기록은 그 표시의 시각까지 — 그사이 다른 관리자가 지우고 새로 단 정산 표시를 옛 화면이 지우지 않게.
function bulkPickValueV229173(row = {}, state = "open", mark = null) {
  return `${row.id}~${Math.round(Number(row.amount || 0)).toString(36)}~${bulkPickSpenderKeyV229173(row)}~${state[0]}${mark ? Date.parse(mark.at).toString(36) : ""}`;
}

// 주소의 조건. 거래 내역에서 하루(date)로 좁혀 보던 중이면 그날부터 그날까지로 옮긴다.
function bulkPickFiltersV229173(params, month = "") {
  const text = (name, max = 80) => String(params.get(name) || "").trim().slice(0, max);
  const day = (name) => { const value = text(name, 10); return isValidTransactionDateString(value) && value.slice(0, 7) === month ? value : ""; };
  let from = day("from") || day("date"), to = day("to") || day("date");
  if (from && to && from > to) [from, to] = [to, from];
  return {
    settled: ["open", "done", "changed", "all"].includes(text("type")) ? text("type") : "open",
    by: /^(?:-|[0-9a-z]{1,8})$/.test(text("by")) ? text("by") : "",
    from, to, q: text("q", 100), quality: BULK_PICK_QUALITY_V229173[text("quality")] ? text("quality") : "",
    category: text("category"), payment_method: text("payment_method"),
  };
}

function bulkPickPathV229173({ householdId = "", month = "", filters = {}, pick = "1", extra = {} } = {}) {
  const params = new URLSearchParams({ month, household_id: householdId, tab: "transactions", pick });
  if (filters.settled && filters.settled !== "open") params.set("type", filters.settled);
  for (const key of BULK_PICK_FILTERS_V229173) if (filters[key]) params.set(key, filters[key]);
  for (const [key, value] of Object.entries(extra)) params.set(key, String(value));
  return `/app?${params}`;
}

function bulkPickRowsV229173(rows = [], filters = {}) {
  return filterMobileTransactionRows(rows, { type: "expense", q: filters.q, quality: filters.quality || "all", category: filters.category, payment_method: filters.payment_method })
    .filter((row) => (!filters.from || String(row.transaction_date || "") >= filters.from) && (!filters.to || String(row.transaction_date || "") <= filters.to));
}

function bulkPickMonthLabelV229173(month = "") {
  const label = `${Number(month.slice(5, 7))}월`;
  return month.slice(0, 4) === currentMonthKst().slice(0, 4) ? label : `${Number(month.slice(0, 4))}년 ${label}`;
}

// V22.9.178: 마지막에 한꺼번에 바꾼 일의 때. 카톡 기간 정산 표시(undo.range — ‘정산 12/20~12/22’ 뒤 완료)는 달 대신 그 기간 이름이다.
function bulkPickUndoWhenV229178(undo = {}) {
  const range = undo.range ? settledRangeOfKeyV229178(undo.range) : null;
  return range ? settledRangeLabelV229178(range.start, range.end) : bulkPickMonthLabelV229173(undo.month);
}

// 함수로 둔다: 파일을 따로 불러올 때(검사) 다른 모듈의 상수(BULK_LIMIT)가 아직 준비되지 않았을 수 있다(서로 가져오는 모듈 — 한 파일 번들에서는 차례가 정해져 있다).
const bulkPickResultsV229173 = () => new Map(Object.entries({
  same: ["ok", "고른 기록은 이미 그렇게 돼 있어요. 새로 바뀐 것은 없어요."],
  none: ["bad", "바꿀 기록을 먼저 골라 주세요."],
  to: ["bad", "누구로 바꿀지 먼저 골라 주세요."],
  limit: ["bad", `한 번에 ${BULK_LIMIT_V229173}건까지 바꿀 수 있어요. 날짜나 분류로 좁혀 주세요.`],
  stale: ["bad", "화면을 연 뒤 기록이 바뀌어 아무것도 바꾸지 않았어요. 아래 목록을 확인하고 다시 골라 주세요."],
  busy: ["bad", "다른 저장이 진행 중이에요. 잠시 뒤 다시 눌러 주세요."],
  unknown: ["bad", "저장 결과를 확인하지 못했어요. 아래 목록에서 바뀌었는지 먼저 확인해 주세요."],
  failed: ["bad", "저장하지 못했어요. 기록은 그대로예요. 잠시 뒤 다시 눌러 주세요."],
  undo_none: ["bad", "되돌릴 것이 없어요. 이미 되돌렸거나 7일이 지났어요."],
}));

// 무엇을 했는지 한 문장. 되돌리기 줄(undo)이 있으면 그 값으로, 없으면 건수만 말한다.
function bulkPickDoneTextV229173(kind = "", { count = 0, total = null, month = "", when = month ? bulkPickMonthLabelV229173(month) : "", toName = "" } = {}) {
  const what = `${when ? `${when} ` : ""}지출 ${numberWithCommas(count)}건${total === null ? "" : ` · ${numberWithCommas(total)}원`}`;
  if (kind === "settle") return `${what}을 정산 완료로 표시했어요.`;
  if (kind === "clear") return `${what}의 정산 표시를 지웠어요.`;
  return `${what}의 지출자를 ${toName ? `${spenderToTextV229173(toName)} ` : ""}바꿨어요.`;
}

function bulkPickNoticeV229173({ params, undo = null, names = {}, hidden = "" } = {}) {
  const code = String(params.get("bulk") || "");
  const number = (name) => Math.min(9999, Math.max(0, Math.floor(Number(params.get(name)) || 0)));
  const note = (kind, html) => `<section class="bpNote ${kind}" role="${kind === "bad" ? "alert" : "status"}">${html}</section>`;
  const undoText = undo ? escapeHtml(bulkPickDoneTextV229173(undo.kind, { count: undo.count, total: undo.total, month: undo.month, when: bulkPickUndoWhenV229178(undo), toName: undo.kind === "payer" ? names[undo.to] || "" : "" })) : "";
  const undoForm = undo ? `<form method="post" action="/my/transactions/bulk">${hidden}<input type="hidden" name="at" value="${escapeHtml(undo.at)}"/><button type="submit" name="action" value="undo" class="secondary">되돌리기</button></form>` : "";
  const fresh = !!undo && ["settle", "clear", "payer"].includes(code) && String(params.get("u") || "") === Date.parse(undo.at).toString(36);
  if (fresh) {
    const tail = [undo.kind === "settle" ? "다음 정산부터 빠져요." : undo.kind === "clear" ? "다시 미정산으로 계산해요." : "", undo.skipped ? `그중 ${numberWithCommas(undo.skipped)}건은 원래 지출자가 없거나 나간 사람이라 되돌릴 수 없어요.` : "", number("s") ? `고른 것 가운데 ${numberWithCommas(number("s"))}건은 이미 그렇게 돼 있었어요.` : ""].filter(Boolean).join(" ");
    return note("ok", `<p><b>${undoText}</b>${tail ? `<span>${tail}</span>` : ""}</p>${undoForm}`);
  }
  const last = undo ? note("last", `<p>마지막 · <b>${escapeHtml(`${bulkPickUndoWhenV229178(undo)} ${numberWithCommas(undo.count)}건 ${{ settle: "정산 완료 표시", clear: "정산 표시 지우기", payer: "지출자 바꾸기" }[undo.kind]}`)}</b></p>${undoForm}`) : "";
  if (["settle", "clear", "payer"].includes(code) && number("n")) return `${note("ok", `<p><b>${escapeHtml(bulkPickDoneTextV229173(code, { count: number("n") }))}</b></p>`)}${last}`;
  if (code === "undone") return note("ok", `<p><b>${number("n") ? `${numberWithCommas(number("n"))}건을 되돌렸어요.` : "되돌릴 기록이 없어요."}</b>${number("s") ? `<span>그 뒤에 따로 바뀌었거나 되돌릴 수 없는 ${numberWithCommas(number("s"))}건은 그대로예요.</span>` : ""}</p>`);
  if (code === "undo_part") return `${note("bad", `<p><b>${numberWithCommas(number("n"))}건만 되돌렸어요.</b><span>${numberWithCommas(number("s"))}건은 저장하지 못해 아직 그대로예요. 잠시 뒤 되돌리기를 다시 눌러 주세요.</span></p>`)}${last}`;
  const known = bulkPickResultsV229173().get(code);
  // 결과를 모를 때의 되돌리기 줄은 보낸 일이지 된 일이 아닐 수 있다 — 같은 화면에서 ‘마지막 · 8건 정산 완료’ 라고 하지 않는다(다시 열면 보인다).
  return `${known ? note(known[0], `<p><b>${escapeHtml(known[1])}</b></p>`) : ""}${code === "unknown" ? "" : last}`;
}

const BULK_PICK_CSS_V229173 = `<style>
html body.abV22812Shell{overflow-x:visible}
html body.abV22812Shell header.appTop{position:static!important}
html body.abV22812Shell.abHasActivityRail{--abActivityRailW:0px}
html body.abV22812Shell :is(.abNavBottom,.abGlobalActions,.abActivityRail,nav.bottom){display:none!important}
.bp{max-width:860px;margin:0 auto;color:var(--ab12-text)}
.bp p{margin:0}
.bpTop{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:8px 4px 0}
.bpTop h2{margin:0;font-size:20px;line-height:28px}
.bp :is(.bpRow>span b,.bpRow>strong,.bpAll .bpPick>span,.bpWhoBox .bpPick>span){color:var(--ab12-text)!important}
.bpTop a{flex:none;display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:1px solid var(--ab12-line);border-radius:12px;background:var(--ab12-surface);color:var(--ab12-accent);font-size:14px;font-weight:600;text-decoration:none}
.bpLead{margin:0 4px!important;font-size:13px;line-height:20px;color:var(--ab12-muted)}
.bpNote{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:12px 0;padding:12px 16px;border:1px solid var(--ab12-line);border-radius:12px;background:var(--ab12-surface);font-size:14px;line-height:20px}
.bpNote p span{display:block;margin-top:2px;font-size:13px;color:var(--ab12-muted)}
.bpNote.ok{border-color:var(--ab12-accent);background:var(--ab12-accent-soft)}
.bpNote.bad{border-color:var(--ab12-warn-line);background:var(--ab12-warn-bg);color:var(--ab12-warn-text)}
.bpNote.last{padding:4px 4px 4px 16px;color:var(--ab12-muted);font-size:13px}
.bpNote.last b{color:var(--ab12-text)}
.bpNote.last button{border-color:transparent!important;background:transparent!important;color:var(--ab12-accent)!important}
.bpNote form{flex:none;margin:0}
.bpNote button{min-height:44px;padding:0 12px;border:1px solid var(--ab12-line);border-radius:12px;background:var(--ab12-surface);color:var(--ab12-accent);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.bp .txChipBar{margin:8px 0 0}
.bpMore{margin:8px 0 0;border:1px solid var(--ab12-line);border-radius:12px;background:var(--ab12-surface)}
.bpMore>summary{display:flex;align-items:center;min-height:44px;padding:0 16px;font-size:14px;font-weight:600;cursor:pointer}
.bpMore form{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0;padding:4px 16px 16px}
.bpMore label{display:grid;gap:4px;min-width:0;font-size:13px;color:var(--ab12-muted)}
.bpMore :is(input,select){width:100%;min-height:44px;padding:0 12px;font:inherit;font-size:16px}
.bpMore .wide{grid-column:1/-1}
.bpMore .wide:last-child{display:flex;gap:8px}
.bpMore .wide:last-child>*{flex:1;display:inline-flex;align-items:center;justify-content:center;min-height:44px;border:1px solid var(--ab12-line);border-radius:12px;background:var(--ab12-surface);color:var(--ab12-text);font:inherit;font-size:14px;font-weight:700;text-decoration:none;cursor:pointer}
.bpMore .wide:last-child>button{border-color:var(--ab12-action);background:var(--ab12-action);color:#fff}
#bulkPick{margin:12px 0 0}
.bpPick{display:flex;align-items:center;gap:12px;min-width:0;cursor:pointer;-webkit-user-select:none;user-select:none}
.bp input[type="checkbox"],.bp input[type="radio"]{flex:none;width:22px;height:22px;margin:0;accent-color:var(--ab12-action);cursor:pointer}
.bpAll{position:sticky;top:calc(52px + var(--abSafeTop,0px));z-index:25;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;padding:0 12px;border:1px solid var(--ab12-line);border-radius:12px;background:var(--ab12-surface);font-size:14px}
.bpAll .bpPick{min-height:48px;font-weight:700}
.bpAll>b,.bpDay>b{font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.bpAll a{display:inline-flex;align-items:center;min-height:48px;font-weight:700;color:var(--ab12-accent)}
.bpDays{margin:8px 0 0}
.bpDay{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;padding:4px 12px 0;font-size:14px;color:var(--ab12-muted)}
.bpDay .bpPick{min-height:44px;font-weight:700}
.bpDay>b{color:var(--ab12-text)}
.bpRow{display:flex;align-items:center;gap:12px;min-height:56px;padding:6px 12px;border-top:1px solid var(--ab12-line);border-radius:0;cursor:pointer;-webkit-user-select:none;user-select:none}
.bpRow:has(input:checked){background:var(--ab12-accent-soft)}
.bpRow:focus-within{outline:2px solid var(--ab12-accent);outline-offset:-2px;border-radius:8px}
.bpRow>span{flex:1;min-width:0}
.bpRow>span b,.bpRow>span small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bpRow>span b{font-size:16px;line-height:22px}
.bpRow>span small{margin-top:2px;font-size:13px;line-height:18px;color:var(--ab12-muted)}
.bpRow>strong{flex:none;font-size:16px;font-variant-numeric:tabular-nums;text-align:right}
.bpRow>strong em{display:block;font-size:12px;font-style:normal;font-weight:600;line-height:16px;color:var(--ab12-muted)}
.bpRow[data-state="changed"]>strong em{color:var(--ab12-warn-text)}
.bpBar{position:sticky;bottom:0;z-index:26;margin:16px -14px 0;padding:12px 14px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--ab12-line);background:var(--ab12-surface);box-shadow:0 -8px 24px rgba(0,0,0,.08)}
.bpCount{display:block;min-height:24px;font-size:16px;font-weight:700;line-height:24px;font-variant-numeric:tabular-nums}
.bpActs{display:flex;gap:8px;margin-top:8px}
.bpActs>button,.bpWho>summary,.bpWhoBox button{display:flex;align-items:center;justify-content:center;width:100%;min-height:48px;padding:0 8px;border:1px solid var(--ab12-line);border-radius:12px;background:var(--ab12-surface);color:var(--ab12-text);font:inherit;font-size:15px;font-weight:700;text-align:center;cursor:pointer}
.bpActs>*{flex:1 1 0;min-width:0}
.bpActs button.main{border-color:var(--ab12-action);background:var(--ab12-action);color:#fff}
.bpActs button:disabled{opacity:.45;cursor:default}
.bpWho>summary{list-style:none}
.bpWho>summary[aria-disabled="true"]{opacity:.45;cursor:default}
.bpWho>summary::-webkit-details-marker{display:none}
.bpWho[open]>summary{border-color:var(--ab12-accent);color:var(--ab12-accent)}
.bpWhoBox{position:absolute;left:0;right:0;bottom:100%;max-height:60vh;overflow:auto;padding:16px 14px;border-top:1px solid var(--ab12-line);border-radius:16px 16px 0 0;background:var(--ab12-surface);box-shadow:0 -8px 24px rgba(0,0,0,.12)}
.bpWhoBox fieldset{margin:0 0 12px;padding:0;border:0}
.bpWhoBox legend{padding:0;font-size:16px;font-weight:700}
.bpWhoBox .bpPick{min-height:48px;font-size:16px}
.bpWhoBox p{margin:0 0 12px;font-size:13px;line-height:20px;color:var(--ab12-muted)}
.bpWhoBox p.warn{color:var(--ab12-warn-text)}
.bpEmpty{margin:24px 0;padding:24px 16px;border:1px solid var(--ab12-line);border-radius:16px;background:var(--ab12-surface);text-align:center}
.bpEmpty b{font-size:16px}
.bpEmpty p{margin-top:16px;display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.bpEmpty a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:1px solid var(--ab12-line);border-radius:12px;color:var(--ab12-accent);font-size:14px;font-weight:700;text-decoration:none}
@media(min-width:900px){.bpAll{top:0}.bpBar{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:16px 0 0;padding:12px 16px;border:1px solid var(--ab12-line);border-bottom:0;border-radius:16px 16px 0 0}.bpActs{margin:0}.bpActs>*{flex:0 0 160px}.bpWhoBox{left:auto;width:360px;bottom:calc(100% + 8px);border:1px solid var(--ab12-line);border-radius:16px}.bpMore form{grid-template-columns:repeat(4,1fr)}}
</style>`;

// 고른 건수·합계, 모두 고르기·날짜별 고르기(가로줄 = 일부만 고름), Shift 를 누른 채 누르면 사이를 모두. 두 번 누름 막기는 공통 스크립트가 한다.
const BULK_PICK_JS_V229173 = `<script>(function(){var f=document.getElementById("bulkPick");if(!f)return;var list=function(s,r){return [].slice.call((r||f).querySelectorAll(s))},rows=list('input[name="id"]'),all=f.querySelector("[data-bp-all]"),days=list("[data-bp-day]"),out=f.querySelector("[data-bp-count]"),acts=list('button[name="action"]'),lost=f.querySelector("[data-bp-lost]"),done=f.querySelector("[data-bp-done]"),who=f.querySelector(".bpWho"),last=null;
function won(n){return n.toLocaleString("ko-KR")}
function mark(box,part){var n=part.filter(function(b){return b.checked}).length;box.checked=n>0&&n===part.length;box.indeterminate=n>0&&n<part.length}
function say(p,n,text){if(!p)return;p.style.display=n?"":"none";if(n)p.textContent=text}
function sync(){var on=rows.filter(function(b){return b.checked}),sum=on.reduce(function(a,b){return a+Number(b.dataset.a)},0),text=on.length?won(on.length)+"건 · "+won(sum)+"원":"기록을 골라 주세요.";if(out.textContent!==text)out.textContent=text;mark(all,rows);days.forEach(function(d){mark(d,list('input[name="id"]',d.closest("section")))});acts.forEach(function(b){b.disabled=!on.length});if(who){who.querySelector("summary").setAttribute("aria-disabled",on.length?"false":"true");if(!on.length)who.open=false}
var l=on.filter(function(b){return b.dataset.l}).length,s=on.filter(function(b){return b.dataset.s==="done"}).length;say(lost,l,"고른 것 가운데 "+won(l)+"건은 지출자가 없거나 나간 사람이에요. 바꾼 뒤에는 원래대로 되돌릴 수 없어요.");say(done,s,"정산 완료한 기록 "+won(s)+"건도 골랐어요. 지출자를 바꾸면 ‘정산 뒤 바뀜’으로 보여요.")}
f.addEventListener("click",function(e){var t=e.target;if(who&&t.closest&&t.closest("summary")===who.querySelector("summary")&&t.closest("summary").getAttribute("aria-disabled")==="true"){e.preventDefault();return}if(t.name==="id"){if(e.shiftKey&&last&&last!==t){var a=rows.indexOf(last),b=rows.indexOf(t);for(var i=Math.min(a,b);i<=Math.max(a,b);i++)rows[i].checked=t.checked}last=t}else if(t===all)rows.forEach(function(b){b.checked=t.checked});else if(t.hasAttribute&&t.hasAttribute("data-bp-day"))list('input[name="id"]',t.closest("section")).forEach(function(b){b.checked=t.checked});else if(t.value==="payer"&&!f.querySelector('input[name="to"]:checked')){e.preventDefault();var r=f.querySelector('input[name="to"]');if(r)r.focus();say(f.querySelector("[data-bp-who]"),1,"누구로 바꿀지 먼저 골라 주세요.")}});
f.addEventListener("change",function(e){if(e.target.name==="to")say(f.querySelector("[data-bp-who]"),0);sync()});
document.addEventListener("click",function(e){if(who&&who.open&&!who.contains(e.target))who.open=false});document.addEventListener("keydown",function(e){if(e.key==="Escape"&&who&&who.open){who.open=false;who.querySelector("summary").focus()}});
window.addEventListener("pageshow",function(){last=null;sync()});sync()})();</script>`;

// rows = 이 달 기록(지출자 이름을 붙인 것), state = settledTabStateV229173, undo = 되돌리기 줄. 돌려주는 것은 거래 내역 탭의 본문이다.
function renderBulkPickV229173({ params, pick = "1", rows = [], state, undo = null, members = [], spenderMembers = members, householdId = "", month = "" } = {}) {
  const filters = bulkPickFiltersV229173(params, month);
  const path = (patch = {}, options = {}) => escapeHtml(bulkPickPathV229173({ householdId, month, filters: { ...filters, ...patch }, ...options }));
  const listParams = new URLSearchParams({ month, household_id: householdId, tab: "transactions" });
  for (const key of ["q", "quality", "category", "payment_method"]) if (filters[key]) listParams.set(key, filters[key]);
  if (filters.from && filters.from === filters.to) listParams.set("date", filters.from);
  const listPath = escapeHtml(`/app?${listParams}`);
  const label = bulkPickMonthLabelV229173(month);
  const names = memberNameMap(spenderMembers);
  const spenders = safeArray(members).filter(memberCanBeSpender);
  const spenderIds = new Set(spenders.map((member) => String(member.user_id)));
  const expenses = safeArray(rows).filter((row) => row.type !== "income");
  // 지출자가 한 사람뿐이어도 지출자가 없거나 나간 사람인 기록은 그 사람 것으로 바꿀 수 있다.
  const canMove = (list, targets = spenders) => targets.some((member) => list.some((row) => String(row.user_id || "") !== String(member.user_id)));
  const head = `${BULK_PICK_CSS_V229173}<div class="bp"><div class="bpTop"><h2 id="abTxResults" tabindex="-1">여러 건 고르기</h2><a href="${listPath}">닫기</a></div><p class="bpLead">${label} 지출을 골라 한꺼번에 ${spenders.length > 1 || canMove(expenses) ? "바꿔요" : "정산 완료로 표시해요"}.</p>`;
  if (state.failed) return `${head}<section class="bpEmpty"><b>정산 표시를 불러오지 못했어요.</b><p><a href="${path()}">다시 열기</a><a href="${listPath}">거래 내역 보기</a></p></section></div>`;

  const hidden = `<input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="back" value="${path()}"/>`;
  const notice = bulkPickNoticeV229173({ params, undo, names, hidden });
  if (!expenses.length) return `${head}${notice}<section class="bpEmpty"><b>${label}에는 지출 기록이 없어요.</b><p><a href="${listPath}">거래 내역 보기</a></p></section></div>`;

  const matched = bulkPickRowsV229173(rows, filters);
  const inState = (row) => filters.settled === "all" || state.of(row) === filters.settled;
  const bySpender = (row) => !filters.by || bulkPickSpenderKeyV229173(row) === filters.by;
  const chip = (href, text, on) => `<a class="txChip${on ? " isOn" : ""}" href="${href}"${on ? ' aria-current="true"' : ""}>${escapeHtml(text)}</a>`;
  const count = { open: 0, done: 0, changed: 0 };
  for (const row of matched) if (bySpender(row)) count[state.of(row)] += 1;
  const stateChips = [["open", "미정산", count.open], ["done", "정산 완료", count.done], ["changed", "정산 뒤 바뀜", count.changed], ["all", "전체", count.open + count.done + count.changed]]
    .filter(([key, , n]) => key !== "changed" || n || filters.settled === key)
    .map(([key, text, n]) => chip(path({ settled: key }), `${text} ${numberWithCommas(n)}`, filters.settled === key)).join("");
  const people = new Map();
  for (const row of matched) if (inState(row)) { const key = bulkPickSpenderKeyV229173(row); people.set(key, { name: key === "-" ? "미지정" : names[String(row.user_id)] || "이전 참여자", count: (people.get(key)?.count || 0) + 1 }); }
  if (filters.by && !people.has(filters.by)) { const known = safeArray(spenderMembers).find((member) => stableShortHash(String(member.user_id || "").trim()) === filters.by); people.set(filters.by, { name: filters.by === "-" ? "미지정" : names[String(known?.user_id)] || "이전 참여자", count: 0 }); }
  const personChips = people.size < 2 && !filters.by ? "" : `<nav class="txChipBar" aria-label="지출자">${chip(path({ by: "" }), "모든 지출자", !filters.by)}${[...people].sort((a, b) => b[1].count - a[1].count).map(([key, item]) => chip(path({ by: key }), `${item.name} ${numberWithCommas(item.count)}`, filters.by === key)).join("")}</nav>`;

  const option = (value, text, selected) => `<option value="${escapeHtml(value)}"${selected ? " selected" : ""}>${escapeHtml(text)}</option>`;
  const choices = (key, missing) => {
    const values = [...new Set(expenses.map((row) => String(row[key] || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
    const picked = filters[key];
    if (picked && picked !== "__missing" && !values.includes(picked)) values.push(picked);
    return `${option("", "모두", !picked)}${values.map((value) => option(value, value, picked === value)).join("")}${option("__missing", missing, picked === "__missing")}`;
  };
  const [first, end] = [`${month}-01`, `${month}-${String(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()).padStart(2, "0")}`];
  const narrowed = [filters.from || filters.to ? `${filters.from ? `${Number(filters.from.slice(8))}일` : "1일"}~${filters.to ? `${Number(filters.to.slice(8))}일` : "끝"}` : "", filters.category === "__missing" ? "미분류" : filters.category, filters.payment_method === "__missing" ? "결제수단 미입력" : filters.payment_method, filters.q ? `‘${filters.q}’` : "", BULK_PICK_QUALITY_V229173[filters.quality] || ""].filter(Boolean);
  const keep = [["month", month], ["household_id", householdId], ["tab", "transactions"], ["pick", "1"], ...(filters.settled === "open" ? [] : [["type", filters.settled]]), ...(filters.by ? [["by", filters.by]] : []), ...(filters.quality ? [["quality", filters.quality]] : [])].map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}"/>`).join("");
  const cleared = Object.fromEntries(["from", "to", "q", "quality", "category", "payment_method"].map((key) => [key, ""]));
  const more = `<details class="bpMore"><summary>${narrowed.length ? escapeHtml(`좁힌 조건 · ${narrowed.join(" · ")}`) : "날짜 · 분류 · 결제수단 · 검색어로 좁히기"}</summary><form method="get" action="/app">${keep}<label>며칠부터<input type="date" name="from" min="${first}" max="${end}" value="${escapeHtml(filters.from)}"/></label><label>며칠까지<input type="date" name="to" min="${first}" max="${end}" value="${escapeHtml(filters.to)}"/></label><label>분류<select name="category">${choices("category", "미분류")}</select></label><label>결제수단<select name="payment_method">${choices("payment_method", "미입력")}</select></label><label class="wide">검색어<input name="q" value="${escapeHtml(filters.q)}" placeholder="내용·금액·이름"/></label><div class="wide"><a href="${path(cleared)}">조건 지우기</a><button type="submit">좁히기</button></div></form></details>`;
  const tools = `${notice}<nav class="txChipBar" aria-label="정산 상태">${stateChips}</nav>${personChips}${more}`;

  const found = matched.filter((row) => inState(row) && bySpender(row));
  if (!found.length) {
    const narrow = narrowed.length > 0 || !!filters.by;
    const rest = expenses.filter(inState).length, changedAll = expenses.filter((row) => state.of(row) === "changed").length;
    const allDone = filters.settled === "open" && !rest;
    const text = allDone ? (changedAll ? `${label}에 미정산 지출은 없어요. 정산한 뒤 바뀐 기록 ${numberWithCommas(changedAll)}건이 있어요.` : `${label} 지출 ${numberWithCommas(expenses.length)}건이 모두 정산 완료예요.`)
      : narrow ? `이 조건에는 ${{ open: "미정산 ", done: "정산 완료한 ", changed: "정산 뒤 바뀐 " }[filters.settled] || ""}지출이 없어요.` : filters.settled === "done" ? "정산 완료로 표시한 기록이 없어요." : "정산한 뒤 바뀐 기록이 없어요.";
    const links = [allDone && changedAll ? `<a href="${path({ ...cleared, by: "", settled: "changed" })}">바뀐 기록 보기</a>` : "", narrow && !allDone ? `<a href="${path({ ...cleared, by: "" })}">${rest ? `조건 지우고 ${numberWithCommas(rest)}건 보기` : "조건 지우기"}</a>` : "", `<a href="${listPath}">거래 내역 보기</a>`, allDone ? `<a href="${escapeHtml(`/settlement-summary?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}`)}">정산 보기</a>` : ""].join("");
    return `${head}${tools}<section class="bpEmpty"><b>${escapeHtml(text)}</b><p>${links}</p></section></div>`;
  }

  const shown = found.slice(0, BULK_LIMIT_V229173);
  const days = new Map();
  for (const row of shown) { const date = String(row.transaction_date || ""); days.set(date, [...(days.get(date) || []), row]); }
  // pick=all 이면 모두 고른 채 연다. before(완료한 정산의 시각)가 있으면 그때까지 적은, 지출자가 있는 기록만 — 그 정산에 들지 않은 지출까지 정산 완료가 되지 않게.
  // 그 뒤에 고친 기록은 가려낼 수 없다(읽는 칸에 고친 시각이 없다) — 그때 합계(sum)와 다르면 그렇게 알린다.
  const before = params.get("before");
  const isPicked = (row) => pick === "all" && (before === null || (!!String(row.user_id || "").trim() && Date.parse(String(row.created_at || "")) <= Date.parse(before)));
  const picked = shown.filter(isPicked);
  const checkedIf = (list) => list.every(isPicked) ? " checked" : "";
  const withName = names && people.size > 1 && !filters.by;
  const rowHtml = (row) => {
    const status = state.of(row), amount = Math.round(Number(row.amount || 0));
    const meta = [row.category || "미분류", row.payment_method || "미입력", withName || spenderIds.size > 1 ? (row.user_id ? names[String(row.user_id)] || "이전 참여자" : "미지정") : ""].filter(Boolean).join(" · ");
    const tag = status === "done" && filters.settled === "all" ? "<em>정산 완료</em>" : status === "changed" ? "<em>정산 뒤 바뀜</em>" : "";
    return `<label class="bpRow" data-state="${status}"><input type="checkbox" name="id" value="${escapeHtml(bulkPickValueV229173(row, status, state.marks.get(String(row.id))))}" data-a="${amount}" data-s="${status}"${spenderIds.has(String(row.user_id || "")) ? "" : ' data-l="1"'}${checkedIf([row])}/><span><b>${transactionTitleHtmlV229160(row.memo || row.raw_text || "-", row)}</b><small>${escapeHtml(meta)}</small></span><strong>${numberWithCommas(amount)}원${tag}</strong></label>`;
  };
  const groups = [...days].map(([date, list]) => `<section><div class="bpDay"><label class="bpPick"><input type="checkbox" data-bp-day autocomplete="off"${checkedIf(list)}/><span>${escapeHtml(txDayHeadLabel(date))}</span></label><b>${numberWithCommas(settledSumV229173(list))}원</b></div>${list.map(rowHtml).join("")}</section>`).join("");
  const sumThen = /^\d{1,12}$/.test(params.get("sum") || "") ? Number(params.get("sum")) : null, sumNow = settledSumV229173(found.filter(isPicked));
  const settledThen = before === null || pick !== "all" ? "" : `<p class="bpLead">${!picked.length ? "완료한 정산에 들었던 기록이 남아 있지 않아요. 아래는 그 뒤에 적었거나 지출자가 없는 기록이에요." : `${sumThen === null || sumThen === sumNow ? "완료한 정산에 들었던 기록을 골라 뒀어요." : `정산을 완료할 때까지 적은 기록을 골라 뒀어요. <b>그때 정산한 금액은 ${numberWithCommas(sumThen)}원인데 이 기록은 ${numberWithCommas(sumNow)}원이에요.</b> 그 뒤에 바뀐 기록이 있으니 확인하고 표시해 주세요.`}${picked.length < shown.length ? ` 그 뒤에 적었거나 지출자가 없는 ${numberWithCommas(shown.length - picked.length)}건은 고르지 않았어요.` : ""}`}</p>`;
  const over = found.length > shown.length ? `<p class="bpLead">조건에 맞는 기록이 ${numberWithCommas(found.length)}건이라 최근 ${numberWithCommas(shown.length)}건만 보여요. 날짜나 분류로 좁히면 나머지도 고를 수 있어요.</p>` : "";
  const allLine = `<div class="bpAll"><label class="bpPick" data-bp-js><input type="checkbox" data-bp-all autocomplete="off"${checkedIf(shown)}/><span>모두 고르기</span></label><noscript><style>[data-bp-js],.bpDay input{display:none!important}</style><a href="${path({}, { pick: checkedIf(shown) ? "1" : "all" })}">${checkedIf(shown) ? "모두 풀기" : "모두 고르기"}</a></noscript><b>${settledCountTextV229173(shown)}</b></div>`;
  const others = spenders.filter((member) => bulkPickSpenderKeyV229173(member) !== filters.by);
  const preset = others.length === 1 && (filters.by || spenders.length === 1) ? String(others[0].user_id) : "";
  const lostRows = shown.filter((row) => !spenderIds.has(String(row.user_id || ""))).length;
  const whoBox = !canMove(shown, others) || filters.settled === "changed" ? "" : `<details class="bpWho"><summary>지출자 바꾸기</summary><div class="bpWhoBox"><fieldset><legend>누가 낸 것으로 바꿀까요?</legend>${others.map((member) => `<label class="bpPick"><input type="radio" name="to" value="${escapeHtml(member.user_id)}"${preset === String(member.user_id) ? " checked" : ""}/><span>${escapeHtml(names[String(member.user_id)] || "구성원")}</span></label>`).join("")}</fieldset><p class="warn" data-bp-who role="alert" style="display:none"></p><p>바꾼 금액은 고른 사람이 낸 돈으로 계산돼요. 이미 주고받은 기록이면 ‘정산 완료 표시’를 쓰세요.</p><p class="warn" data-bp-done style="display:none"></p><p class="warn" data-bp-lost${lostRows ? "" : ' style="display:none"'}>지출자가 없거나 나간 사람의 기록은 바꾼 뒤에 원래대로 되돌릴 수 없어요.</p><button type="submit" name="action" value="payer" class="main">바꾸기</button></div></details>`;
  const clearButton = !["done", "changed"].includes(filters.settled) ? "" : `<button type="submit" name="action" value="clear" class="${filters.settled === "done" ? "main" : "secondary"}">정산 표시 지우기</button>`;
  const settleButton = filters.settled === "done" ? "" : '<button type="submit" name="action" value="settle" class="main">정산 완료 표시</button>';
  const countText = picked.length ? settledCountTextV229173(picked) : "고른 기록을 한꺼번에 바꿔요.";
  return `${head}${tools}<form id="bulkPick" method="post" action="/my/transactions/bulk" autocomplete="off">${hidden}${settledThen}${over}${allLine}<div class="bpDays">${groups}</div><div class="bpBar"><output class="bpCount" data-bp-count aria-live="polite">${countText}</output><div class="bpActs">${whoBox}${clearButton}${settleButton}</div></div></form>${BULK_PICK_JS_V229173}</div>`;
}

// ── 바꾸기 ── POST /my/transactions/bulk. 소유자·관리자만. 고른 기록이 화면에서 본 값과 하나라도 다르면 아무것도 바꾸지 않는다.
async function handleBulkPickPostV229173(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const householdId = String(form.get("household_id") || "").trim();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected || String(selected.id) !== householdId) return redirectResponse("/my?err=no_household");
  const listPath = `/app?${new URLSearchParams({ month, household_id: householdId, tab: "transactions" })}`;
  if (!canManageMyHousehold(selected.role)) return redirectResponse(`${listPath}&err=manage_required`);
  const filters = bulkPickFiltersV229173(new URL(safeUserReturnPath(String(form.get("back") || ""), listPath), "https://accountbook.local").searchParams, month);
  const back = (bulk, extra = {}, patch = {}) => redirectResponse(bulkPickPathV229173({ householdId, month, filters: { ...filters, ...patch }, extra: { bulk, ...extra } }));
  const action = String(form.get("action") || "");
  try {
    if (action === "undo") {
      const done = await undoBulkV229173(env, { householdId, userId, at: String(form.get("at") || "") });
      return done.outcome === "none" ? back("undo_none") : done.outcome === "part" ? back("undo_part", { n: done.count, s: done.left }) : back("undone", { n: done.count, s: done.skipped + done.lost });
    }
    if (!["settle", "clear", "payer"].includes(action)) return back("failed");
    const keys = [...new Set(form.getAll("id").map(String).filter(Boolean))];
    if (!keys.length) return back("none");
    if (keys.length > BULK_LIMIT_V229173) return back("limit");
    const to = action === "payer" ? String(form.get("to") || "").trim() : "";
    if (action === "payer" && !to) return back("to");
    const refundOn = refundLinksEnabled(env);
    const done = await runBulkChangeV229173(env, {
      householdId, month, userId,
      read: async () => {
        const [monthRows, members, settled] = await Promise.all([
          fetchAdminRows(env, { month, householdId, type: refundOn ? "all" : "expense" }), fetchHouseholdMembers(env, householdId), readSettledMarksV229173(env, householdId, month),
        ]);
        return { monthRows, expenses: monthRows.filter((row) => row.type !== "income"), members, settled };
      },
      decide: async ({ monthRows, expenses, members, settled }) => {
        if (action === "payer" && !activeSpenderExists(members, to)) return { stop: "to" };
        const { states } = splitSettledRowsV229173(expenses, settled.marks, members);
        const stateOf = (row) => states.get(String(row.id)) || "open";
        const byId = new Map(expenses.map((row) => [String(row.id), row]));
        const rows = keys.map((key) => byId.get(key.split("~")[0]));
        if (rows.includes(undefined)) return { stop: "stale" };
        if (rows.every((row) => action === "payer" ? String(row.user_id || "") === to : stateOf(row) === (action === "settle" ? "done" : "open"))) return { stop: "same" };
        if (rows.some((row, index) => bulkPickValueV229173(row, stateOf(row), settled.marks.get(String(row.id))) !== keys[index])) return { stop: "stale" };
        // 환불 연결(운영에서는 꺼져 있음)을 켠 가계부: 이번에 표시를 달거나 지우는 지출에 이어진 환불 연결에도 같은 일을 한다.
        const refunds = action === "payer" || !refundOn ? [] : settledRefundMarkRowsV229173(await loadRefundLinkMonthState(env, { householdId, monthRows, withExpenses: true }), new Set(rows.filter((row) => action === "clear" || stateOf(row) !== "done").map((row) => String(row.id))));
        return { action, rows: [...rows, ...refunds], to };
      },
    });
    if (done.stop) return back(done.stop);
    const changed = done.rows.filter((row) => row.type !== "income").length;
    if (!changed) return back("same");
    return back(action, { n: changed, ...(done.undo ? { u: Date.parse(done.at).toString(36) } : {}), ...(keys.length > changed ? { s: keys.length - changed } : {}) }, action === "payer" ? { by: "" } : {});
  } catch (err) {
    rememberOpsEvent({ kind: "bulk_pick_failed", severity: "warn", path: "/my/transactions/bulk", method: "POST", detail: `${action.slice(0, 10)}: ${safeError(err)}` });
    if (/settings_rmw_busy/.test(safeError(err))) return back("busy");
    return back(isUncertainStorageWrite(err) ? "unknown" : "failed"); // 읽기 실패에는 ‘결과 모름’ 이 붙지 않는다(supabase-client.js).
  }
}
// @build:exports-start
export {
  handleBulkPickPostV229173, renderBulkPickV229173, settledChipsV229173, settledListNoticeV229173,
  settledTabRequestV229173, settledTabStateV229173, settledTypeOptionsV229173,
};
// @build:exports-end
