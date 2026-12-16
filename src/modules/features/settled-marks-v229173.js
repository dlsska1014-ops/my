// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { safeError, withHouseholdSettingsRmw } from "../runtime/leases.js";
import { fetchHouseholdMembers, fetchRowsByPlainIds } from "../data/households-members-rows.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import {
  settlementHistoryWriteUncertainV229158, writeSettlementHistoryV229158,
} from "./settlement-ops-pages.js";
import { refundSettlementNetting } from "../domain/refund-links.js";
import { bulkUpdateSkippingRefundLocks } from "./settlement-refund-links.js";
import { saveSettingValue } from "../my/reports-premium.js";
import { memberCanBeSpender } from "../my/transactions.js";
import { addMonthsYm } from "../domain/analytics.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { josa } from "../kakao/edit-state-machine.js";
import { supabase } from "../data/supabase-client.js";
import { validMonth } from "../nlu/date-payment.js";
import { numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.173 정산 완료 표시와 여러 기록 한꺼번에 바꾸기(사용자 2026-12-16 — 정산한 지출과 아직 안 한 지출을 가를 수 없다는 문의).
// 화면(my/bulk-pick-v229173.js)·정산 화면(features/settlement-ops-pages.js)·카톡(kakao/settle-commands-v229173.js)이 같은 값을 쓴다.
//
// 저장: 새 표·칸 없이 설정 표의 줄 둘이다.
//  · settled-marks:v1:<가계부>:<YYYY-MM> — 그 달 화면에서 단 표시. 표시할 때의 금액·지출자를 함께 적어, 읽을 때 지금 값과 견준다(기록을 고치는 길에
//    DB 호출을 늘리지 않는다). 날짜를 옮겨 이웃 달로 간 기록을 또 정산하지 않도록 늘 앞달·그달·다음 달 세 줄을 key=in.(…) 한 번에 읽고, 같은 기록의 표시·지움이
//    여럿이면 가장 늦은 것이 그 기록의 상태다.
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

// 여러 달 줄을 합친 ‘지금 표시’(기록 id → 표시). 같은 기록이 여러 줄에 있으면 가장 늦은 표시·지움이 이긴다.
function mergeSettledMarksV229173(docs = []) {
  const latest = new Map();
  const put = (id, item) => { const old = latest.get(id); if (!old || String(old.at) < String(item.at)) latest.set(id, item); };
  for (const doc of docs) {
    for (const [id, mark] of doc.marks) put(id, mark);
    for (const [id, item] of doc.cleared) put(id, { ...item, removed: true });
  }
  for (const [id, item] of latest) if (item.removed) latest.delete(id);
  return latest;
}

// 이미 읽은 설정 값(key → 값)에서 그 달의 표시를 만든다. 값이 깨졌으면 null(확인 못 함 — 표시 없음이 아니다).
function settledMarksFromValuesV229173(valueOf, householdId = "", month = "") {
  try {
    return mergeSettledMarksV229173(settledMarksKeysV229173(householdId, month).map((key) => parseSettledMarksV229173(valueOf(key))));
  } catch (_) {
    return null;
  }
}

// 세 줄을 한 번에 읽는다. 못 읽거나 깨졌으면 던진다. docs 는 쓰기가 쓰는 줄별 값과 버전(수정 시각)이다.
async function readSettledMarksV229173(env, householdId = "", month = "") {
  const keys = settledMarksKeysV229173(householdId, month);
  const params = new URLSearchParams({ key: `in.(${keys.join(",")})`, select: "key,value,updated_at", limit: String(keys.length) });
  const rows = await supabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "GET" });
  if (!Array.isArray(rows) || rows.length > keys.length || rows.some((row) => !row || !keys.includes(row.key) || typeof row.updated_at !== "string" || !row.updated_at)) throw settledDataErrorV229173();
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const docs = keys.map((key) => ({ key, ...parseSettledMarksV229173(byKey.get(key)?.value), read: byKey.has(key) ? { exists: true, value: byKey.get(key).value ?? "", version: byKey.get(key).updated_at } : { exists: false, value: "", version: "" } }));
  return { marks: mergeSettledMarksV229173(docs), docs };
}

function settledAmountV229173(row = {}) {
  const amount = Math.round(Number(row?.amount || 0));
  return Number.isSafeInteger(amount) ? amount : 0;
}

// 지출자가 다르면 ‘바뀜’ 이되, 적어 둔 지출자가 지금 구성원이 아니면 같은 것으로 본다 — 카카오·웹 계정을 하나로 합치면 기록의 지출자 번호가 통째로 바뀐다
// (accountbook_merge_users_v227). 그때마다 정산한 기록이 모두 ‘정산 뒤 바뀜’ 이 되면 안 된다. memberIds 가 없으면(명단을 모름) 번호만 견준다.
function settledStateV229173(mark, row = {}, memberIds = null) {
  if (!mark) return "open";
  if (settledAmountV229173(row) !== mark.amount) return "changed";
  const spender = String(row?.user_id || "").trim();
  if (spender === mark.spender) return "done";
  return mark.spender && memberIds && !memberIds.has(mark.spender) ? "done" : "changed";
}

function settledMemberIdsV229173(members = []) {
  return new Set(safeArray(members).map((member) => String(member?.user_id || "").trim()).filter(Boolean));
}

// 지출 행을 상태로 나눈다. 표시가 하나도 없으면 open 은 받은 목록 그대로다(정산 계산·지문이 예전과 같다).
function splitSettledRowsV229173(rows = [], marks = null, members = []) {
  const expenses = safeArray(rows).filter((row) => row?.type !== "income");
  const states = new Map();
  if (!marks?.size) return { open: expenses, done: [], changed: [], states };
  const ids = settledMemberIdsV229173(members);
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
function settledListPathV229173(householdId = "", month = "", { state = "", pick = "", by = "" } = {}) {
  const params = new URLSearchParams({ month, household_id: householdId, tab: "transactions" });
  if (state) params.set("type", state);
  if (pick) params.set("pick", pick);
  if (by) params.set("by", by);
  return `/app?${params}`;
}

// 환불 연결(플래그 — 운영에서는 꺼져 있음)을 켠 정산: 환급 하나가 여러 지출에 나뉠 수 있어 표시는 환급 행이 아니라 연결(환급~지출 쌍)마다 단다.
// 이미 정산한 연결은 빼고 다시 센다.
const refundMarkIdV229173 = (link = {}) => `${link.refund_id}~${link.expense_id}`;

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

function clearSettledMarkV229173(docs, id, stamp) {
  const [own, ...near] = docs;
  own.marks.delete(id);
  // 이웃 달 줄에 남은 표시는 이 달 줄의 ‘지움’ 으로 덮는다(두 줄을 함께 쓰지 않는다).
  if (near.some((doc) => doc.marks.has(id))) own.cleared.set(id, stamp); else own.cleared.delete(id);
}

// action settle: 미정산·정산 뒤 바뀜 기록에 지금 값으로 표시를 단다. clear: 표시를 지운다. 이미 그 상태인 기록은 세지 않는다.
// 돌려주는 prior 는 되돌리기에 쓰는 바꾸기 전 표시(없었으면 null)이고, at 은 이번에 적은 시각이다. read 는 같은 잠금 안에서 이미 읽은 표시다.
async function writeSettledMarksV229173(env, { householdId = "", month = "", rows = [], members = [], action = "settle", userId = "", via = "web", read = null, assertFresh = () => {}, onWrite = () => {} } = {}) {
  const { marks, docs } = read || await readSettledMarksV229173(env, householdId, month);
  const stamp = { at: nextSettledStampV229173(docs), by: String(userId || ""), via };
  const ids = settledMemberIdsV229173(members);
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
  if (!touched.length) return { count: 0, rows: [], prior, at: stamp.at };
  assertFresh();
  onWrite();
  await writeSettlementHistoryV229158(env, docs[0].key, docs[0].read, settledMarksTextV229173(docs[0]));
  return { count: touched.length, rows: touched, prior, at: stamp.at };
}

// 되돌리기: 그 일이 적은 표시가 그대로인 기록만 앞 상태로 돌린다(그 뒤에 다시 바뀐 기록은 건너뛴다).
async function restoreSettledMarksV229173(env, { householdId = "", undo = {}, assertFresh = () => {}, onWrite = () => {} } = {}) {
  const { marks, docs } = await readSettledMarksV229173(env, householdId, undo.month);
  const stamp = { at: nextSettledStampV229173(docs), by: undo.by || "", via: "undo" };
  let changed = 0, count = 0;
  for (const [index, id] of undo.ids.entries()) {
    const now = marks.get(id) || null;
    if (undo.kind === "settle" ? now?.at !== undo.at : !!now) continue;
    const before = undo.prior.get(id) || null;
    if (before) { docs[0].marks.set(id, { ...before, ...stamp, by: before.by, via: before.via }); docs[0].cleared.delete(id); }
    else clearSettledMarkV229173(docs, id, stamp);
    changed += 1;
    if (index < undo.count) count += 1;
  }
  if (changed) {
    assertFresh();
    onWrite();
    await writeSettlementHistoryV229158(env, docs[0].key, docs[0].read, settledMarksTextV229173(docs[0]));
  }
  return { count, skipped: Math.max(0, undo.count - count) };
}

// ── 되돌리기 줄 ── kind settle·clear: ids(지출 먼저 — 앞의 n 개가 건수에 드는 지출이고, 뒤는 그 지출에 이어진 환급) + prior(표시가 있었던 기록만) · kind payer: groups(원래 지출자 → 기록), to.
function bulkUndoTextV229173({ kind = "", month = "", at = "", count = 0, total = 0, ids = [], prior = null, groups = null, to = "", skipped = 0 } = {}) {
  const marked = new Map([...(prior || new Map())].filter(([, mark]) => mark));
  return JSON.stringify({
    v: 1, kind, month, at, n: count, sum: total,
    ...(kind === "payer" ? { to, g: Object.fromEntries(groups || []), skip: skipped } : { ids, ...(marked.size ? { prior: settledMarksTextV229173({ marks: marked, cleared: new Map() }) } : {}) }),
  });
}

function parseBulkUndoV229173(value, nowMs = Date.now()) {
  if (!value) return null;
  try {
    const raw = typeof value === "string" ? JSON.parse(value) : value;
    const at = Date.parse(String(raw?.at || ""));
    if (raw?.v !== 1 || !["settle", "clear", "payer"].includes(raw.kind) || !validMonth(raw.month) || !Number.isFinite(at)) return null;
    if (nowMs - at > BULK_UNDO_DAYS_V229173 * 86400000) return null;
    const base = { kind: raw.kind, month: raw.month, at: String(raw.at), count: Math.max(0, Math.round(Number(raw.n) || 0)), total: Math.max(0, Math.round(Number(raw.sum) || 0)) };
    if (raw.kind === "payer") {
      const groups = new Map(Object.entries(raw.g || {}).filter(([id, list]) => id && Array.isArray(list) && list.length).map(([id, list]) => [id, list.map(String)]));
      return groups.size && raw.to ? { ...base, to: String(raw.to), groups, skipped: Math.max(0, Math.round(Number(raw.skip) || 0)) } : null;
    }
    return Array.isArray(raw.ids) && raw.ids.length ? { ...base, ids: raw.ids.map(String), prior: parseSettledMarksV229173(raw.prior || "").marks } : null;
  } catch (_) {
    return null;
  }
}

async function readBulkUndoV229173(env, householdId = "", userId = "") {
  return parseBulkUndoV229173(await getSettingValueStrict(env, bulkUndoKeyV229173(householdId, userId)));
}

async function clearBulkUndoV229173(env, householdId = "", userId = "") {
  await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(bulkUndoKeyV229173(householdId, userId))}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
}

// 표시 달기·지우기 한 번(잠금 → 표시 쓰기 → 되돌리기 줄). 되돌리기 줄만 실패하면 표시는 된 것이다(undo: false 로 알린다).
// 되돌리기 줄도 잠금 안에서 쓴다: 같은 사람이 거의 동시에 둘을 했을 때 줄에는 늘 나중 일이 남는다.
async function applySettledMarksV229173(env, { householdId = "", month = "", rows = [], members = [], action = "settle", userId = "", via = "web" } = {}) {
  let writing = false;
  return withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
    const done = await writeSettledMarksV229173(env, { householdId, month, rows, members, action, userId, via, assertFresh, onWrite: () => { writing = true; } });
    return { ...done, undo: done.count ? await saveSettledUndoV229173(env, { householdId, month, userId, action, done }) : false };
  }, { keepLeaseOnError: (err) => writing && settlementHistoryWriteUncertainV229158(err) });
}

async function saveSettledUndoV229173(env, { householdId = "", month = "", userId = "", action = "settle", done = {} } = {}) {
  const expenses = done.rows.filter((row) => row.type !== "income");
  try {
    await saveSettingValue(env, bulkUndoKeyV229173(householdId, userId), bulkUndoTextV229173({ kind: action, month, at: done.at, count: expenses.length, total: settledSumV229173(expenses), ids: [...expenses, ...done.rows.filter((row) => row.type === "income")].map((row) => String(row.id)), prior: done.prior }));
    return true;
  } catch (err) {
    rememberOpsEvent({ kind: "bulk_undo_save_failed", severity: "warn", path: "/my/transactions/bulk", method: "POST", detail: safeError(err) });
    return false;
  }
}

// 지출자를 한꺼번에 바꾼다. 되돌리기 줄을 먼저 쓰고(못 쓰면 아무것도 바꾸지 않는다) DB 함수를 한 번 부른다 — 한 트랜잭션이라 하나라도 안 되면 모두 그대로다.
// 기록 번호는 정렬해 보낸다: 같은 기록들을 동시에 바꾸는 두 요청이 서로의 줄을 기다리다 함께 실패하지 않게.
async function applySpenderChangeV229173(env, { householdId = "", month = "", rows = [], members = [], to = "", userId = "" } = {}) {
  const targets = safeArray(rows).filter((row) => String(row.user_id || "").trim() !== to);
  const at = new Date().toISOString();
  if (!targets.length) return { count: 0, rows: [], at, undo: false, skipped: 0 };
  if (targets.length > BULK_LIMIT_V229173) throw new Error("invalid_bulk_size");
  const spenders = new Set(safeArray(members).filter(memberCanBeSpender).map((member) => String(member.user_id)));
  const groups = new Map();
  let lost = 0;
  for (const row of targets) {
    const from = String(row.user_id || "").trim();
    if (!spenders.has(from)) { lost += 1; continue; }
    groups.set(from, [...(groups.get(from) || []), String(row.id)]);
  }
  const undoKey = bulkUndoKeyV229173(householdId, userId);
  // 바꾸지 못했을 때 되살릴 앞의 되돌리기 줄. 잠금을 얻는 동안 읽어 답을 늦추지 않는다.
  const earlier = groups.size ? getSettingValueStrict(env, undoKey).catch(() => null) : null;
  return withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
    const before = await earlier;
    if (groups.size) await saveSettingValue(env, undoKey, bulkUndoTextV229173({ kind: "payer", month, at, count: targets.length, total: settledSumV229173(targets), to, groups, skipped: lost }));
    let result;
    try {
      assertFresh();
      result = await bulkUpdateSkippingRefundLocks(env, targets.map((row) => String(row.id)).sort(), householdId, { user_id: to }, { actorUserId: userId, actorKind: "user" });
    } catch (err) {
      // 바뀌지 않은 것이 확실하면 되돌리기 줄을 앞의 것으로 돌려놓는다(없었으면 지운다). 결과를 모르면 남긴다(바뀌었을 수 있다 — 되돌리기는 바뀐 기록만 돌린다).
      if (groups.size && !isUncertainStorageWrite(err)) await (before ? saveSettingValue(env, undoKey, before) : clearBulkUndoV229173(env, householdId, userId)).catch(() => {});
      throw err;
    }
    const updated = new Set(result.updatedIds.map(String));
    return { count: updated.size, rows: targets.filter((row) => updated.has(String(row.id))), at, undo: groups.size > 0, lost, skipped: result.skipped.length };
  });
}

// 마지막에 한꺼번에 바꾼 것 하나를 되돌린다. at 을 받으면 화면에 보이던 그 일일 때만 한다. 돌려주는 outcome: none(없음·지남·다른 일) · done ·
// part(지출자를 되돌리다 일부만 저장됨 — 되돌리기 줄을 남겨, 다시 누르면 나머지 left 건을 되돌린다). lost 는 바꿀 때부터 되돌릴 수 없던 건수다.
async function undoBulkV229173(env, { householdId = "", userId = "", at = "" } = {}) {
  let writing = false;
  return withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
    const undo = await readBulkUndoV229173(env, householdId, userId);
    if (!undo || (at && undo.at !== at)) return { outcome: "none" };
    let result;
    if (undo.kind === "payer") result = await restoreSpendersV229173(env, { householdId, userId, undo, assertFresh });
    else result = await restoreSettledMarksV229173(env, { householdId, undo: { ...undo, by: userId }, assertFresh, onWrite: () => { writing = true; } });
    if (result.left) return { outcome: "part", kind: undo.kind, month: undo.month, ...result };
    await clearBulkUndoV229173(env, householdId, userId).catch((err) => rememberOpsEvent({ kind: "bulk_undo_clear_failed", severity: "warn", path: "/my/transactions/bulk", method: "POST", detail: safeError(err) }));
    return { outcome: "done", kind: undo.kind, month: undo.month, lost: undo.skipped || 0, ...result };
  }, { keepLeaseOnError: (err) => writing && settlementHistoryWriteUncertainV229158(err) });
}

// 지출자 되돌리기: 지금 지출자가 그때 바꾼 사람 그대로인 기록만, 원래 지출자마다 한 번씩 부른다. 그사이 나간 사람에게는 되돌릴 수 없다(DB 함수가 지금 구성원만 받는다).
async function restoreSpendersV229173(env, { householdId = "", userId = "", undo = {}, assertFresh = () => {} } = {}) {
  const all = [...undo.groups.values()].flat();
  const [members, rows] = await Promise.all([fetchHouseholdMembers(env, householdId), fetchRowsByPlainIds(env, "transactions", all, "id,household_id,user_id")]);
  const spenders = new Set(members.filter(memberCanBeSpender).map((member) => String(member.user_id)));
  const now = new Map(rows.filter((row) => String(row.household_id) === String(householdId)).map((row) => [String(row.id), String(row.user_id || "")]));
  const jobs = [...undo.groups].map(([from, ids]) => [from, spenders.has(from) ? ids.filter((id) => now.get(id) === undo.to).sort() : []]).filter(([, ids]) => ids.length);
  // 이미 원래 사람인 기록(일부만 되돌린 뒤 다시 누름)은 ‘그대로 둔 건수’ 에 넣지 않는다.
  const already = [...undo.groups].reduce((sum, [from, ids]) => sum + ids.filter((id) => now.get(id) === from).length, 0);
  let count = 0;
  for (const [index, [from, ids]] of jobs.entries()) {
    try {
      assertFresh();
      count += (await bulkUpdateSkippingRefundLocks(env, ids, householdId, { user_id: from }, { actorUserId: userId, actorKind: "user" })).updatedIds.length;
    } catch (err) {
      // 앞사람 몫은 이미 되돌렸으므로 ‘그대로예요’ 라고 하지 않는다. 결과를 모르는 실패는 그대로 올려 모른다고 알린다.
      if (!count || isUncertainStorageWrite(err)) throw err;
      rememberOpsEvent({ kind: "bulk_undo_partial", severity: "warn", path: "/my/transactions/bulk", method: "POST", detail: safeError(err) });
      return { count, skipped: 0, left: jobs.slice(index).reduce((sum, [, list]) => sum + list.length, 0) };
    }
  }
  return { count, skipped: all.length - already - count };
}
// @build:exports-start
export {
  BULK_LIMIT_V229173, applySettledMarksV229173, applySpenderChangeV229173, bulkUndoKeyV229173,
  parseBulkUndoV229173, readBulkUndoV229173, readSettledMarksV229173, saveSettledUndoV229173,
  settledCountTextV229173, settledListPathV229173, settledMarksFromValuesV229173,
  settledMarksKeysV229173, settledRefundMarkRowsV229173, settledRefundStateV229173,
  settledSumV229173, spenderToTextV229173, splitSettledRowsV229173, undoBulkV229173,
  writeSettledMarksV229173,
};
// @build:exports-end
