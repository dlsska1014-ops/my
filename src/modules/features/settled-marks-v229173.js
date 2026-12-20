// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { safeError, withHouseholdSettingsRmw } from "../runtime/leases.js";
import {
  fetchAdminRows, fetchAdminRowsRange, fetchHouseholdMembers, fetchPostgrestRows,
  fetchRowsByPlainIds,
} from "../data/households-members-rows.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import {
  isSettingsVersionConflictV229158, writeSettlementHistoryV229158,
} from "./settlement-ops-pages.js";
import { refundSettlementNetting } from "../domain/refund-links.js";
import { bulkUpdateSkippingRefundLocks } from "./settlement-refund-links.js";
import { saveSettingValue } from "../my/reports-premium.js";
import { memberCanBeSpender } from "../my/transactions.js";
import { addMonthsYm } from "../domain/analytics.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { josa } from "../kakao/edit-state-machine.js";
import { supabase } from "../data/supabase-client.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.173 정산 완료 표시와 여러 기록 한꺼번에 바꾸기(사용자 2026-12-16 — 정산한 지출과 아직 안 한 지출을 가를 수 없다는 문의).
// 화면(my/bulk-pick-v229173.js)·정산 화면(features/settlement-ops-pages.js)·카톡(kakao/settle-commands-v229173.js)이 같은 값을 쓴다.
//
// 저장: 새 표·칸 없이 설정 표의 줄 둘이다.
//  · settled-marks:v1:<가계부>:<YYYY-MM> — 그 달 화면에서 단 표시. 표시할 때의 금액·지출자를 함께 적어, 읽을 때 지금 값과 견준다(기록을 고치는 길에
//    DB 호출을 늘리지 않는다). 날짜를 옮겨 이웃 달로 간 기록을 또 정산하지 않도록 늘 앞달·그달·다음 달 세 줄을 key=in.(…) 한 번에 읽고, 같은 기록의 표시·지움이
//    여럿이면 가장 늦은 것이 그 기록의 상태다. 더 멀리 옮길 때는 옮기는 길이 표시를 새 달 줄에 적어 둔다(carrySettledMarkV229173).
//  · bulk-undo:v1:<가계부>:<사용자> — 그 사람이 마지막에 한꺼번에 바꾼 것 하나(되돌리기, 7일).
// 두 접두 모두 가계부를 지울 때 화면 기억 줄과 같은 DELETE 한 번에 지운다(my/households-lifecycle.js — 접두에 _ 를 쓰지 않는 까닭도 거기 있다).
//
// 상태(지출만): open(미정산 — 표시 없음) · done(정산 완료) · changed(정산 뒤 바뀜 — 금액이나 지출자가 표시할 때와 다르다). 정산 계산에는 open 만 넣는다.
// changed 를 다시 계산에 넣으면 이미 주고받은 금액까지 또 보내라고 답하게 되므로, 빼고 몇 건인지 알린다.
const SETTLED_MARKS_PREFIX_V229173 = "settled-marks:v1";
const BULK_UNDO_PREFIX_V229173 = "bulk-undo:v1";
const BULK_UNDO_DAYS_V229173 = 7;
const BULK_LIMIT_V229173 = 500;

function settledMarksKeyV229173(householdId = "", month = "") {
  return `${SETTLED_MARKS_PREFIX_V229173}:${String(householdId || "").trim()}:${month}`;
}

function bulkUndoKeyV229173(householdId = "", userId = "") {
  return `${BULK_UNDO_PREFIX_V229173}:${String(householdId || "").trim()}:${String(userId || "").trim()}`;
}

// 그 달을 볼 때 함께 읽는 세 줄(그 달이 맨 앞).
function settledMarksKeysV229173(householdId = "", month = "") {
  if (!householdId || !validMonth(month)) return [];
  return [month, addMonthsYm(month, -1), addMonthsYm(month, 1)].map((value) => settledMarksKeyV229173(householdId, value));
}

function settledDataErrorV229173() {
  return Object.assign(new Error("settled_marks_invalid"), { code: "settled_marks_invalid" });
}

// 줄의 꼴: {"v":1,"b":[[시각,사람,곳]],"p":["지출자"],"m":{"기록":[b 번째,금액,p 번째+1(없음 0)]},"x":{"기록":b 번째}} — 500건이 약 25 KB.
// 깨진 값은 ‘표시 없음’ 으로 보지 않고 던진다(정산 금액을 틀리게 보이느니 보이지 않는다).
function parseSettledMarksV229173(value) {
  const doc = { marks: new Map(), cleared: new Map() };
  if (value === undefined || value === null || value === "") return doc;
  let raw = value;
  if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch (_) { throw settledDataErrorV229173(); } }
  const plain = (item) => !!item && typeof item === "object" && !Array.isArray(item);
  if (!plain(raw) || raw.v !== 1 || !Array.isArray(raw.b) || !Array.isArray(raw.p) || !plain(raw.m) || (raw.x !== undefined && !plain(raw.x))) throw settledDataErrorV229173();
  const batch = (index) => {
    const item = raw.b[index];
    if (!Array.isArray(item) || !Number.isFinite(Date.parse(String(item[0] || "")))) throw settledDataErrorV229173();
    return { at: String(item[0]), by: String(item[1] || ""), via: String(item[2] || "") };
  };
  for (const [id, entry] of Object.entries(raw.m)) {
    if (!Array.isArray(entry) || !Number.isSafeInteger(entry[1])) throw settledDataErrorV229173();
    doc.marks.set(id, { ...batch(entry[0]), amount: entry[1], spender: entry[2] ? String(raw.p[entry[2] - 1] || "") : "" });
  }
  for (const [id, index] of Object.entries(raw.x || {})) doc.cleared.set(id, batch(index));
  return doc;
}

function settledMarksTextV229173(doc) {
  const batches = [], people = [], seen = new Map();
  const batchIndex = ({ at, by, via }) => {
    const key = JSON.stringify([at, by || "", via || ""]);
    if (!seen.has(key)) { seen.set(key, batches.length); batches.push([at, by || "", via || ""]); }
    return seen.get(key);
  };
  const personIndex = (id) => {
    if (!id) return 0;
    if (!people.includes(id)) people.push(id);
    return people.indexOf(id) + 1;
  };
  const marks = Object.create(null), cleared = Object.create(null);
  for (const [id, mark] of doc.marks) marks[id] = [batchIndex(mark), mark.amount, personIndex(mark.spender)];
  for (const [id, item] of doc.cleared) cleared[id] = batchIndex(item);
  return JSON.stringify({ v: 1, b: batches, p: people, m: marks, ...(doc.cleared.size ? { x: cleared } : {}) });
}

// 여러 달 줄을 합친 ‘지금 상태’(기록 id → 표시, 지운 것은 removed). 같은 기록이 여러 줄에 있으면 가장 늦은 것이 이긴다.
function latestSettledV229173(docs = []) {
  const latest = new Map();
  const put = (id, item) => { const old = latest.get(id); if (!old || String(old.at) < String(item.at)) latest.set(id, item); };
  for (const doc of docs) {
    for (const [id, mark] of doc.marks) put(id, mark);
    for (const [id, item] of doc.cleared) put(id, { ...item, removed: true });
  }
  return latest;
}

function mergeSettledMarksV229173(docs = []) {
  return new Map([...latestSettledV229173(docs)].filter(([, item]) => !item.removed));
}

// 이미 읽은 설정 값(key → 값)에서 그 달의 표시를 만든다. 값이 깨졌으면 null(확인 못 함 — 표시 없음이 아니다).
function settledMarksFromValuesV229173(valueOf, householdId = "", month = "") {
  try {
    return mergeSettledMarksV229173(settledMarksKeysV229173(householdId, month).map((key) => parseSettledMarksV229173(valueOf(key))));
  } catch (_) {
    return null;
  }
}

// 표시 줄 여럿을 한 번에 읽는다. 못 읽거나 깨졌으면 던진다. 돌려주는 것은 줄별 값과 버전(수정 시각 — 버전 확인 쓰기가 쓴다)이고, 차례는 keys 와 같다.
async function readSettledDocsV229173(env, keys = []) {
  const params = new URLSearchParams({ key: `in.(${keys.join(",")})`, select: "key,value,updated_at", limit: String(keys.length) });
  const rows = await supabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "GET" });
  if (!Array.isArray(rows) || rows.length > keys.length || rows.some((row) => !row || !keys.includes(row.key) || typeof row.updated_at !== "string" || !row.updated_at)) throw settledDataErrorV229173();
  const byKey = new Map(rows.map((row) => [row.key, row]));
  return keys.map((key) => ({ key, ...parseSettledMarksV229173(byKey.get(key)?.value), read: byKey.has(key) ? { exists: true, value: byKey.get(key).value ?? "", version: byKey.get(key).updated_at } : { exists: false, value: "", version: "" } }));
}

// 그 달을 볼 때의 표시. marks 는 지금 달린 표시, latest 는 지움까지 든 지금 상태, docs 는 쓰기가 쓰는 줄들(그 달이 맨 앞)이다.
async function readSettledMarksV229173(env, householdId = "", month = "") {
  const docs = await readSettledDocsV229173(env, settledMarksKeysV229173(householdId, month));
  return { marks: mergeSettledMarksV229173(docs), latest: latestSettledV229173(docs), docs };
}

// V22.9.178 기간 정산(카톡 ‘정산 12/20~12/22’ — kakao/simple-commands.js). 기간은 흐름 줄·되돌리기 줄에 ‘YYYY-MM-DD~YYYY-MM-DD’ 로 담는다.
// 시작 ≤ 끝, 31일까지, 한 달이나 이웃한 두 달 안이다. 아니면 null. next 는 끝 날의 다음 날(기록을 읽을 때의 배타 끝)이다.
const SETTLED_RANGE_DAYS_V229178 = 31;
function settledRangeOfKeyV229178(key = "") {
  const text = String(key || "");
  if (!/^\d{4}-\d{2}-\d{2}~\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const start = text.slice(0, 10), end = text.slice(11);
  const startMs = Date.parse(`${start}T00:00:00Z`), endMs = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  if (new Date(startMs).toISOString().slice(0, 10) !== start || new Date(endMs).toISOString().slice(0, 10) !== end) return null;
  const days = (endMs - startMs) / 86400000 + 1;
  const months = [...new Set([start.slice(0, 7), end.slice(0, 7)])];
  if (days < 1 || days > SETTLED_RANGE_DAYS_V229178 || (months.length > 1 && addMonthsYm(months[0], 1) !== months[1])) return null;
  return { start, end, key: text, months, next: new Date(endMs + 86400000).toISOString().slice(0, 10) };
}

// 글에 쓰는 기간: ‘12월 20일~22일’·‘12월 30일~1월 2일’·하루면 ‘12월 20일’. 시작 날이 올해(한국 시각)가 아니면 해를 붙인다(‘2025년 12월 30일~1월 2일’).
function settledRangeLabelV229178(start = "", end = "") {
  const [sy, sm, sd] = String(start).split("-").map(Number), [, em, ed] = String(end).split("-").map(Number);
  const year = String(sy) === currentMonthKst().slice(0, 4) ? "" : `${sy}년 `;
  if (start === end) return `${year}${sm}월 ${sd}일`;
  return `${year}${sm}월 ${sd}일~${String(start).slice(0, 7) === String(end).slice(0, 7) ? "" : `${em}월 `}${ed}일`;
}

// 기간을 볼 때의 표시. 기간이 걸친 달마다 그 달을 볼 때 읽는 세 줄을 모아 한 번에 읽는다(한 달이면 그 셋, 두 달이면 네 줄 — 시작 달이 맨 앞이라 쓰기는 그 줄에 한다.
// 그 줄은 두 달 모두를 볼 때 읽힌다). 기록마다의 상태는 그 기록의 달을 볼 때와 같게 정한다(latestFor·marksFor — 달마다 읽는 줄이 달라 합친 값과 다를 수 있다).
// 기록이 아닌 표시(연결한 환불 — refund~expense)는 합친 값이다.
async function readSettledMarksRangeV229178(env, householdId = "", months = []) {
  const keys = [...new Set(safeArray(months).flatMap((month) => settledMarksKeysV229173(householdId, month)))];
  if (!keys.length) throw settledDataErrorV229173();
  const docs = await readSettledDocsV229173(env, keys);
  const latest = latestSettledV229173(docs);
  const byMonth = new Map(safeArray(months).map((month) => {
    const own = new Set(settledMarksKeysV229173(householdId, month));
    return [month, latestSettledV229173(docs.filter((doc) => own.has(doc.key)))];
  }));
  const latestFor = (rows = []) => {
    const out = new Map(latest);
    for (const row of safeArray(rows)) {
      const id = String(row?.id ?? ""), own = byMonth.get(String(row?.transaction_date || "").slice(0, 7));
      if (!id || !own) continue;
      if (own.has(id)) out.set(id, own.get(id)); else out.delete(id);
    }
    return out;
  };
  const marksFor = (rows = []) => new Map([...latestFor(rows)].filter(([, item]) => !item.removed));
  return { docs, latest, latestFor, marksFor };
}

function settledAmountV229173(row = {}) {
  const amount = Math.round(Number(row?.amount || 0));
  return Number.isSafeInteger(amount) ? amount : 0;
}

// 지출자가 다르면 ‘바뀜’ 이되, 적어 둔 지출자의 번호가 사라졌으면 같은 것으로 본다 — 카카오·웹 계정을 하나로 합치면 기록의 지출자 번호가 통째로 바뀐다
// (accountbook_merge_users_v227). 그때마다 정산한 기록이 모두 ‘정산 뒤 바뀜’ 이 되면 안 된다. peopleIds 가 없으면(명단을 모름) 번호만 견준다.
function settledStateV229173(mark, row = {}, peopleIds = null) {
  if (!mark) return "open";
  if (settledAmountV229173(row) !== mark.amount) return "changed";
  const spender = String(row?.user_id || "").trim();
  if (spender === mark.spender) return "done";
  return mark.spender && peopleIds && !peopleIds.has(mark.spender) ? "done" : "changed";
}

// 지금 쓰이는 사람 번호: 구성원과 이 달 기록의 지출자. 합친 계정의 번호는 어느 기록에도 남지 않으므로, 그 번호의 기록이 남아 있으면 합친 것이 아니라 나간 사람이다.
function settledPeopleIdsV229173(members = [], rows = []) {
  return new Set([...safeArray(members), ...safeArray(rows)].map((item) => String(item?.user_id || "").trim()).filter(Boolean));
}

// 지출 행을 상태로 나눈다. 표시가 하나도 없으면 open 은 받은 목록 그대로다(정산 계산·지문이 예전과 같다).
function splitSettledRowsV229173(rows = [], marks = null, members = []) {
  const expenses = safeArray(rows).filter((row) => row?.type !== "income");
  const states = new Map();
  if (!marks?.size) return { open: expenses, done: [], changed: [], states };
  const ids = settledPeopleIdsV229173(members, expenses);
  const out = { open: [], done: [], changed: [], states };
  for (const row of expenses) {
    const state = settledStateV229173(marks.get(String(row.id)), row, ids);
    out[state].push(row);
    if (state !== "open") states.set(String(row.id), state);
  }
  return out;
}

function settledSumV229173(rows = []) {
  return safeArray(rows).reduce((sum, row) => sum + settledAmountV229173(row), 0);
}

// ‘<이름>으로/로’. 한글·숫자로 끝나지 않는 이름(Bin, WIFI♥)은 받침을 알 수 없어 ‘님으로’ 로 쓴다.
function spenderToTextV229173(name = "") {
  const text = String(name || "").trim();
  return /[가-힣0-9]$/.test(text) ? `${text}${josa(text, "으로로")}` : `${text} 님으로`;
}

function settledCountTextV229173(rows = []) {
  return `${numberWithCommas(safeArray(rows).length)}건 · ${numberWithCommas(settledSumV229173(rows))}원`;
}

// 거래 내역의 그 상태·고르기 화면으로 가는 길(정산 화면이 쓴다). pick: "1" 고르기, "all" 모두 고른 채. by: "-" 지출자 없는 기록만.
// before: 그 시각까지 적은, 지출자가 있는 기록만 고른 채(완료한 정산에 들었던 기록 — 그 뒤에 적은 지출까지 정산 완료가 되지 않게). sum: 그 정산의 합계 — 고른 기록의 합계와 다르면 화면이 알린다.
function settledListPathV229173(householdId = "", month = "", { state = "", pick = "", by = "", before = "", sum = null } = {}) {
  const params = new URLSearchParams({ month, household_id: householdId, tab: "transactions" });
  if (state) params.set("type", state);
  if (pick) params.set("pick", pick);
  if (by) params.set("by", by);
  if (before) params.set("before", before);
  if (before && sum !== null) params.set("sum", String(sum));
  return `/app?${params}`;
}

// 환불 연결(플래그 — 운영에서는 꺼져 있음)을 켠 정산: 환급 하나가 여러 지출에 나뉠 수 있어 표시는 환급 행이 아니라 연결(환급~지출 쌍)마다 단다.
// 이미 정산한 연결은 빼고 다시 센다.
const refundMarkIdV229173 = (link = {}) => `${link.refund_id}~${link.expense_id}`;

// 환급 기록마다 이미 정산한 금액(그 환급에서 나간 연결에 달린 표시의 합).
function settledRefundAmountsV229173(marks = null) {
  const sums = new Map();
  for (const [key, mark] of marks || []) {
    const id = key.includes("~") ? key.slice(0, key.indexOf("~")) : "";
    if (id) sums.set(id, (sums.get(id) || 0) + mark.amount);
  }
  return sums;
}

function settledRefundStateV229173(state, marks = null) {
  if (!state?.links?.length || !marks?.size) return state;
  const links = state.links.filter((link) => !marks.has(refundMarkIdV229173(link)));
  return links.length === state.links.length ? state : { ...state, links, netting: refundSettlementNetting(links), linkedTotal: links.reduce((sum, link) => sum + link.amount, 0) };
}

// 연결에 표시를 달 때 쓰는 행. expenseIds 를 받으면 그 지출에 이어진 연결만, 없으면 그 계산에 든 연결 모두(지난달 지출의 환급도 이 달 정산에 든다).
function settledRefundMarkRowsV229173(state, expenseIds = null) {
  return safeArray(state?.links).filter((link) => !expenseIds || expenseIds.has(String(link.expense_id)))
    .map((link) => ({ id: refundMarkIdV229173(link), type: "income", amount: link.amount, user_id: link.recipient_user_id }));
}

// ── 쓰기 ── 모두 가계부 잠금(withHouseholdSettingsRmw) 안에서 부른다. 정산 이력과 같은 버전 확인 쓰기(writeSettlementHistoryV229158 — 읽은 수정 시각
// 그대로일 때만 고침, 없던 줄이면 넣기만)라, 결과를 모른 채 늦게 반영된 쓰기가 뒤의 표시를 지우지 않는다.
function nextSettledStampV229173(docs = []) {
  let last = 0;
  for (const doc of docs) for (const map of [doc.marks, doc.cleared]) for (const item of map.values()) last = Math.max(last, Date.parse(item.at) || 0);
  return new Date(Math.max(Date.now(), last + 1)).toISOString();
}

// 지울 때는 늘 ‘지움’ 을 남긴다. 이웃 달 줄에 남은 표시를 덮고(두 줄을 함께 쓰지 않는다), 되돌릴 때 그 지움이 이 일의 것인지 시각으로 안다.
function clearSettledMarkV229173(docs, id, stamp) {
  docs[0].marks.delete(id);
  docs[0].cleared.set(id, stamp);
}

// 무엇이 바뀌는지만 정한다(docs 의 값은 바꾸지만 쓰지는 않는다). action settle: 미정산·정산 뒤 바뀜 기록에 지금 값으로 표시를 단다. clear: 표시를 지운다.
// 이미 그 상태인 기록은 세지 않는다. prior 는 되돌리기에 쓰는 바꾸기 전 표시(없었으면 null)이고, at 은 이번에 적을 시각이다.
function planSettledMarksV229173({ marks, docs }, { rows = [], monthRows = [], members = [], action = "settle", userId = "", via = "web" } = {}) {
  const stamp = { at: nextSettledStampV229173(docs), by: String(userId || ""), via };
  const ids = settledPeopleIdsV229173(members, monthRows);
  const prior = new Map();
  const touched = [];
  for (const row of safeArray(rows)) {
    const id = String(row.id);
    const mark = marks.get(id) || null;
    if (action === "clear") {
      if (!mark) continue;
      clearSettledMarkV229173(docs, id, stamp);
    } else {
      if (settledStateV229173(mark, row, ids) === "done") continue;
      docs[0].marks.set(id, { ...stamp, amount: settledAmountV229173(row), spender: String(row.user_id || "").trim() });
      docs[0].cleared.delete(id);
    }
    prior.set(id, mark);
    touched.push(row);
  }
  return { rows: touched, prior, at: stamp.at };
}

// 표시 달기·지우기 한 번: 되돌리기 줄 → 표시. read 는 같은 잠금 안에서 읽은 표시, before 는 같은 때 읽은 앞의 되돌리기 줄이다.
// V22.9.178: range(기간 정산의 기간 — settledRangeOfKeyV229178 의 key)를 받으면 되돌리기 줄에 함께 적는다(month 는 시작 달, 표시는 read.docs[0] = 시작 달 줄에 쓴다).
async function writeSettledMarksV229173(env, { householdId = "", month = "", range = "", rows = [], monthRows = rows, members = [], action = "settle", userId = "", via = "web", read, before = "", assertFresh = () => {}, onWrite = () => {} } = {}) {
  const plan = planSettledMarksV229173(read, { rows, monthRows, members, action, userId, via });
  if (!plan.rows.length) return { count: 0, rows: [], at: plan.at, undo: false };
  const expenses = plan.rows.filter((row) => row.type !== "income");
  const text = bulkUndoTextV229173({ kind: action, month, range, at: plan.at, count: expenses.length, total: settledSumV229173(expenses), ids: [...expenses, ...plan.rows.filter((row) => row.type === "income")].map((row) => String(row.id)), prior: plan.prior });
  assertFresh();
  await withBulkUndoV229173(env, { householdId, userId, text, before }, async () => {
    onWrite();
    await writeSettlementHistoryV229158(env, read.docs[0].key, read.docs[0].read, settledMarksTextV229173(read.docs[0]));
  });
  return { count: plan.rows.length, rows: plan.rows, at: plan.at, undo: true };
}

// 기록을 다른 달로 옮기기 바로 앞에 부른다(달이 그대로면 아무것도 읽지 않는다). 그 달을 볼 때 앞달~다음 달 줄만 읽으므로, 두 달 넘게 옮기거나 한 달씩 두 번 옮기면
// 표시가 보이지 않아 또 정산하거나, 지운 표시가 되살아난다. 지금 달에서 보이는 것과 옮길 달에서 보일 것이 다르면 옮길 달 줄에 그대로 적어 둔다.
// 못 적으면 던진다 — 날짜도 바꾸지 않는다. 잠금 없이 버전 확인 쓰기만 쓴다(그사이 다른 저장이 있었으면 한 번 다시 읽는다). 관리자 일괄 날짜 바꾸기는 부르지 않는다.
async function carrySettledMarkV229173(env, { householdId = "", id = "", from = "", to = "" } = {}) {
  const [fromMonth, toMonth] = [from, to].map((date) => String(date || "").slice(0, 7));
  if (!householdId || fromMonth === toMonth || !validMonth(fromMonth) || !validMonth(toMonth)) return false;
  const [here, there] = [fromMonth, toMonth].map((month) => settledMarksKeysV229173(householdId, month));
  for (let again = false; ; again = true) {
    try {
      const docs = new Map((await readSettledDocsV229173(env, [...new Set([...there, ...here])])).map((doc) => [doc.key, doc]));
      const seen = (keys) => latestSettledV229173(keys.map((key) => docs.get(key))).get(String(id)) || null;
      const now = seen(here), then = seen(there);
      if (!now || now.at === then?.at) return false;
      const doc = docs.get(there[0]);
      const { removed, ...item } = { ...now, at: then && then.at > now.at ? new Date(Date.parse(then.at) + 1).toISOString() : now.at };
      doc.marks.delete(String(id)); doc.cleared.delete(String(id));
      doc[removed ? "cleared" : "marks"].set(String(id), item);
      await writeSettlementHistoryV229158(env, doc.key, doc.read, settledMarksTextV229173(doc));
      return true;
    } catch (err) {
      if (!again && isSettingsVersionConflictV229158(err)) continue;
      rememberOpsEvent({ kind: "settled_mark_carry_failed", severity: "warn", path: "transaction_date", method: "PATCH", detail: safeError(err) });
      // 깨진 줄은 옮길 것을 알 수 없다 — 그 때문에 날짜를 영영 못 고치게 두지 않는다. 그 밖의 실패는 ‘기록은 그대로’ 다(아직 날짜를 바꾸지 않았다).
      if (err?.code === "settled_marks_invalid") return false;
      throw new Error("settled_mark_carry_failed");
    }
  }
}

// ── 되돌리기 줄 ── 그 사람이 마지막에 한꺼번에 바꾼 일 하나. kind settle·clear: ids(지출 먼저 — 앞의 n 개가 건수에 드는 지출이고, 뒤는 그 지출에 이어진 환불 연결) +
// prior(표시가 있었던 기록만) · kind payer: ids(원래 지출자에게 돌릴 수 있던 기록), to. 원래 지출자는 여기 적지 않고 DB 의 이력 표에서 읽는다(restoreSpendersV229173).
function bulkUndoTextV229173({ kind = "", month = "", range = "", at = "", count = 0, total = 0, ids = [], prior = null, to = "", skipped = 0 } = {}) {
  const marked = new Map([...(prior || new Map())].filter(([, mark]) => mark));
  return JSON.stringify({
    v: 1, kind, month, ...(range ? { range } : {}), at, n: count, sum: total, ids,
    ...(kind === "payer" ? { to, skip: skipped } : marked.size ? { prior: settledMarksTextV229173({ marks: marked, cleared: new Map() }) } : {}),
  });
}

function parseBulkUndoV229173(value, nowMs = Date.now()) {
  if (!value) return null;
  try {
    const raw = typeof value === "string" ? JSON.parse(value) : value;
    const at = Date.parse(String(raw?.at || ""));
    if (raw?.v !== 1 || !["settle", "clear", "payer"].includes(raw.kind) || !validMonth(raw.month) || !Number.isFinite(at)) return null;
    if (nowMs - at > BULK_UNDO_DAYS_V229173 * 86400000 || !Array.isArray(raw.ids) || !raw.ids.length || (raw.kind === "payer" && !raw.to)) return null;
    // V22.9.178: 기간 정산 표시의 줄은 기간을 담는다. 기간이 꼴에 맞지 않거나(글이 아닌 값 포함 — Codex 처음 검토 P2-10) 시작 달이 month 가 아니면 이 줄을 쓰지 않는다(무엇을 되돌릴지 모른다).
    const range = raw.range === undefined ? null : typeof raw.range === "string" ? settledRangeOfKeyV229178(raw.range) : null;
    if (raw.range !== undefined && (raw.kind !== "settle" || !range || range.months[0] !== raw.month)) return null;
    const number = (item) => Math.max(0, Math.round(Number(item) || 0));
    return {
      kind: raw.kind, month: raw.month, ...(range ? { range: range.key } : {}), at: String(raw.at), count: number(raw.n), total: number(raw.sum), ids: raw.ids.map(String),
      ...(raw.kind === "payer" ? { to: String(raw.to), skipped: number(raw.skip) } : { prior: parseSettledMarksV229173(raw.prior || "").marks }),
    };
  } catch (_) {
    return null;
  }
}

async function readBulkUndoV229173(env, householdId = "", userId = "") {
  return parseBulkUndoV229173(await getSettingValueStrict(env, bulkUndoKeyV229173(householdId, userId)));
}

// 일을 하기 전에 읽어 두는 앞의 되돌리기 줄(일이 안 됐을 때 돌려놓는다). 못 읽으면 던진다 — 돌려놓을 수 없는 채로 덮지 않는다(아직 아무것도 바꾸지 않았다).
async function readBulkUndoTextV229173(env, householdId = "", userId = "") {
  return String(await getSettingValueStrict(env, bulkUndoKeyV229173(householdId, userId)) || "");
}

async function saveBulkUndoV229173(env, householdId = "", userId = "", text = "") {
  const key = bulkUndoKeyV229173(householdId, userId);
  if (text) await saveSettingValue(env, key, text);
  else await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(key)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
}

// 되돌리기 줄을 먼저 쓰고(되돌릴 수 없는 일이면 비운다 — 앞일이 대신 되돌려지지 않게) 일을 한다. 줄을 못 쓰면 일을 하지 않는다.
// 일이 안 된 것이 확실하면 앞의 줄로 돌려놓고, 결과를 모르면 새 줄을 남긴다 — 되돌리기는 정말 바뀐 기록만 돌리므로 남아 있어도 해가 없다.
async function withBulkUndoV229173(env, { householdId = "", userId = "", text = "", before = "" } = {}, task) {
  const putBack = () => saveBulkUndoV229173(env, householdId, userId, before).catch(() => {});
  try {
    await saveBulkUndoV229173(env, householdId, userId, text);
  } catch (err) {
    await putBack();
    throw new Error(`bulk_undo_save_failed: ${safeError(err)}`); // 아직 아무것도 바꾸지 않았다 — ‘결과 모름’ 으로 올리지 않는다.
  }
  try {
    return await task();
  } catch (err) {
    if (!isUncertainStorageWrite(err)) await putBack();
    throw err;
  }
}

// ── 한꺼번에 바꾸기(고르기 화면·카톡의 한 길) ──
// 잠금 → read(그 달 지출 expenses·구성원 members·표시 settled) → decide(화면·확인 글에서 본 것과 같은지 보고 무엇을 바꿀지) → 되돌리기 줄 → 바꾸기.
// 읽기가 잠금 안에 있어야 한다: 밖에서 읽고 기다리면 그사이 끝난 다른 관리자의 저장을 모르고 덮는다. decide 가 { stop } 을 주면 아무것도 쓰지 않는다.
// 바꾸기를 보낸 뒤(onWrite) 결과를 모르면 잠금을 풀지 않고 시한에 맡긴다 — 늦게 반영될 수 있는 동안 다음 일·되돌리기가 끼어들지 않게.
// V22.9.178: range(기간 정산 — 카톡만)를 받으면 month 는 시작 달이고, 표시와 되돌리기 줄에 기간을 적는다. 읽기(read)는 부르는 곳이 기간으로 준다.
async function runBulkChangeV229173(env, { householdId = "", month = "", range = "", userId = "", via = "web", read, decide } = {}) {
  let writing = false;
  return withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
    const [data, before] = await Promise.all([read(), readBulkUndoTextV229173(env, householdId, userId)]);
    const job = await decide(data);
    if (job.stop) return { stop: job.stop, data };
    const common = { householdId, month, userId, rows: job.rows, members: data.members, before, assertFresh, onWrite: () => { writing = true; } };
    const done = job.action === "payer" ? await changeSpendersV229173(env, { ...common, to: job.to })
      : await writeSettledMarksV229173(env, { ...common, range, monthRows: data.expenses, read: data.settled, action: job.action, via });
    return { ...done, data, job };
  }, { keepLeaseOnError: (err) => writing && isUncertainStorageWrite(err) });
}

// 이력 표(accountbook_transaction_audit)의 ‘누가’ 칸에 적는 이 일의 이름(30자까지). 되돌릴 때 이 일이 정말 바꾼 기록만 고른다.
const bulkActorV229173 = (kind, at) => `${kind}:${Date.parse(at).toString(36)}`;

// DB 함수 한 번이 한 트랜잭션이라 하나라도 안 되면 모두 그대로다. 기록 번호는 정렬해 보낸다: 같은 기록들을 동시에 바꾸는 두 요청이 서로의 줄을 기다리다 함께 실패하지 않게.
async function changeSpendersV229173(env, { householdId = "", month = "", rows = [], members = [], to = "", userId = "", before = "", assertFresh = () => {}, onWrite = () => {} } = {}) {
  const targets = safeArray(rows).filter((row) => String(row.user_id || "").trim() !== to);
  const at = new Date().toISOString();
  if (!targets.length) return { count: 0, rows: [], at, undo: false, lost: 0, skipped: 0 };
  if (targets.length > BULK_LIMIT_V229173) throw new Error("invalid_bulk_size");
  const spenders = new Set(safeArray(members).filter(memberCanBeSpender).map((member) => String(member.user_id)));
  const ids = targets.filter((row) => spenders.has(String(row.user_id || "").trim())).map((row) => String(row.id));
  const lost = targets.length - ids.length;
  const text = ids.length ? bulkUndoTextV229173({ kind: "payer", month, at, count: targets.length, total: settledSumV229173(targets), ids, to, skipped: lost }) : "";
  const result = await withBulkUndoV229173(env, { householdId, userId, text, before }, () => {
    assertFresh();
    onWrite();
    return bulkUpdateSkippingRefundLocks(env, targets.map((row) => String(row.id)).sort(), householdId, { user_id: to }, { actorUserId: userId, actorKind: bulkActorV229173("bulk", at) });
  });
  const updated = new Set(result.updatedIds.map(String));
  return { count: updated.size, rows: targets.filter((row) => updated.has(String(row.id))), at, undo: !!text, lost, skipped: result.skipped.length };
}

// ── 되돌리기 ── 마지막에 한꺼번에 바꾼 것 하나. at 을 받으면 화면에 보이던 그 일일 때만 한다. 돌려주는 outcome: none(없음·지남·다른 일) · done ·
// part(지출자를 되돌리다 일부만 저장됨 — 되돌리기 줄을 남겨, 다시 누르면 나머지 left 건을 되돌린다). skipped 는 그 뒤에 따로 바뀌어 그대로 둔 건수,
// lost 는 원래 지출자가 없거나 나간 사람이라 되돌릴 수 없는 건수다.
async function undoBulkV229173(env, { householdId = "", userId = "", at = "" } = {}) {
  let writing = false;
  return withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
    const undo = await readBulkUndoV229173(env, householdId, userId);
    if (!undo || (at && undo.at !== at)) return { outcome: "none" };
    const restore = undo.kind === "payer" ? restoreSpendersV229173 : restoreSettledMarksV229173;
    const result = await restore(env, { householdId, userId, undo, assertFresh, onWrite: () => { writing = true; } });
    if (result.left) return { outcome: "part", kind: undo.kind, month: undo.month, ...result };
    await saveBulkUndoV229173(env, householdId, userId).catch((err) => rememberOpsEvent({ kind: "bulk_undo_clear_failed", severity: "warn", path: "/my/transactions/bulk", method: "POST", detail: safeError(err) }));
    return { outcome: "done", kind: undo.kind, month: undo.month, lost: 0, ...result };
  }, { keepLeaseOnError: (err) => writing && isUncertainStorageWrite(err) });
}

// 정산 표시 되돌리기: 지금 상태가 그 일이 적은 그대로이고(시각이 같고) 아직 그 달에 있는 기록만 앞 상태로 돌린다. reopened 는 다시 미정산이 된 건수다
// (나머지는 그 전에 ‘정산 뒤 바뀜’ 이던 기록 — 그 상태로 돌아간다).
// V22.9.178: 기간 정산 표시(undo.range)는 그 기간의 기록과 그 기간을 볼 때의 줄로 되돌린다(두 달에 걸친 기간도 시작 달 줄 하나에 쓴다).
async function restoreSettledMarksV229173(env, { householdId = "", userId = "", undo = {}, assertFresh = () => {}, onWrite = () => {} } = {}) {
  const range = undo.range ? settledRangeOfKeyV229178(undo.range) : null;
  const [read, monthRows] = await Promise.all(range
    ? [readSettledMarksRangeV229178(env, householdId, range.months), fetchAdminRowsRange(env, { householdId, start: range.start, end: range.next, type: "expense" })]
    : [readSettledMarksV229173(env, householdId, undo.month), fetchAdminRows(env, { month: undo.month, householdId, type: "expense" })]);
  const { docs } = read, latest = range ? read.latestFor(monthRows) : read.latest;
  const here = new Set(monthRows.map((row) => String(row.id)));
  const stamp = { at: nextSettledStampV229173(docs), by: userId, via: "undo" };
  let changed = 0, count = 0, reopened = 0;
  for (const [index, id] of undo.ids.entries()) {
    const expense = index < undo.count;
    if (latest.get(id)?.at !== undo.at || (expense && !here.has(id))) continue;
    const before = undo.prior.get(id) || null;
    if (before) { docs[0].marks.set(id, { ...before, at: stamp.at }); docs[0].cleared.delete(id); }
    else clearSettledMarkV229173(docs, id, stamp);
    changed += 1;
    if (expense) { count += 1; if (!before) reopened += 1; }
  }
  if (changed) {
    assertFresh();
    onWrite();
    await writeSettlementHistoryV229158(env, docs[0].key, docs[0].read, settledMarksTextV229173(docs[0]));
  }
  return { count, reopened, skipped: Math.max(0, undo.count - count) };
}

// 그 일 뒤로 이 가계부에서 지출자가 바뀐 기록마다 마지막 바뀜(기록 → 누가 적은 이름·바꾸기 전 지출자). 기록을 고치는 모든 길이 이력 표에 한 줄을 남긴다.
// 2분 앞부터 읽는 것은 서버와 DB 의 시계가 조금 다를 수 있어서다.
async function bulkSpenderLogV229173(env, householdId = "", at = "") {
  const params = new URLSearchParams({
    select: "id,transaction_id,actor_kind,was:before_value->>user_id,now:after_value->>user_id",
    household_id: `eq.${householdId}`, action: "eq.update", created_at: `gte.${new Date(Date.parse(at) - 120000).toISOString()}`, order: "id.desc",
  });
  const last = new Map();
  for (const item of await fetchPostgrestRows(env, `/rest/v1/accountbook_transaction_audit?${params}`, { maxRows: 10000 })) {
    const id = String(item?.transaction_id || ""), was = String(item?.was ?? "");
    if (id && !last.has(id) && was !== String(item.now ?? "")) last.set(id, { by: String(item.actor_kind || ""), was });
  }
  return last;
}

// 지출자 되돌리기: 이 일이 정말 바꿨고(바꾸지 못한 일의 줄이 남아 있을 수 있다) 그 뒤로 지출자가 그대로인 지출만, 그때의 지출자에게 돌린다. 그사이 수입으로 바꿨거나 다른 달로
// 옮겼거나(그 달에서 이미 정산했을 수 있다) 정산 완료로 표시한 기록은 그대로 둔다. 원래 지출자마다 DB 함수를 한 번씩 부르고, 지금 구성원이 아닌 사람에게는 돌릴 수 없다(DB 함수가 받지 않는다).
async function restoreSpendersV229173(env, { householdId = "", userId = "", undo = {}, assertFresh = () => {}, onWrite = () => {} } = {}) {
  const [members, rows, log, { marks }] = await Promise.all([
    fetchHouseholdMembers(env, householdId), fetchRowsByPlainIds(env, "transactions", undo.ids, "id,household_id,user_id,type,transaction_date"),
    bulkSpenderLogV229173(env, householdId, undo.at), readSettledMarksV229173(env, householdId, undo.month),
  ]);
  const spenders = new Set(members.filter(memberCanBeSpender).map((member) => String(member.user_id)));
  const now = new Map(rows.filter((row) => String(row.household_id) === String(householdId)).map((row) => [String(row.id), row]));
  const [mine, undone] = ["bulk", "bulk_undo"].map((kind) => bulkActorV229173(kind, undo.at));
  const jobs = new Map();
  let skipped = 0, lost = [...log.values()].some((last) => [mine, undone].includes(last.by)) ? undo.skipped || 0 : 0; // 이 일이 바꾼 흔적이 없으면 되돌릴 수 없게 된 기록도 없다.
  for (const id of undo.ids) {
    const last = log.get(id), row = now.get(id);
    if (!last || last.by === undone) continue; // 이 일이 바꾸지 못했거나, 일부만 되돌린 앞 번에 이미 되돌린 기록
    if (last.by !== mine || !row || row.type === "income" || String(row.user_id || "") !== undo.to || String(row.transaction_date || "").slice(0, 7) !== undo.month || (marks.get(id)?.at || "") > undo.at) skipped += 1;
    else if (!spenders.has(last.was)) lost += 1;
    else jobs.set(last.was, [...(jobs.get(last.was) || []), id]);
  }
  const lists = [...jobs];
  let count = 0;
  for (const [index, [from, ids]] of lists.entries()) {
    try {
      assertFresh();
      onWrite();
      count += (await bulkUpdateSkippingRefundLocks(env, ids.sort(), householdId, { user_id: from }, { actorUserId: userId, actorKind: undone })).updatedIds.length;
    } catch (err) {
      // 앞사람 몫은 이미 되돌렸으므로 ‘그대로예요’ 라고 하지 않는다. 결과를 모르는 실패는 그대로 올려 모른다고 알린다.
      if (!count || isUncertainStorageWrite(err)) throw err;
      rememberOpsEvent({ kind: "bulk_undo_partial", severity: "warn", path: "/my/transactions/bulk", method: "POST", detail: safeError(err) });
      return { count, skipped, lost, left: lists.slice(index).reduce((sum, [, list]) => sum + list.length, 0) };
    }
  }
  return { count, skipped, lost };
}
// @build:exports-start
export {
  BULK_LIMIT_V229173, bulkUndoKeyV229173, carrySettledMarkV229173, parseBulkUndoV229173,
  readBulkUndoTextV229173, readBulkUndoV229173, readSettledMarksRangeV229178,
  readSettledMarksV229173, refundMarkIdV229173, runBulkChangeV229173, settledCountTextV229173,
  settledListPathV229173, settledMarksFromValuesV229173, settledMarksKeysV229173,
  settledRangeLabelV229178, settledRangeOfKeyV229178, settledRefundAmountsV229173,
  settledRefundMarkRowsV229173, settledRefundStateV229173, settledSumV229173, spenderToTextV229173,
  splitSettledRowsV229173, undoBulkV229173, writeSettledMarksV229173,
};
// @build:exports-end
