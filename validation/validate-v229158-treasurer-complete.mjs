// V22.9.158 총무 정산 둘째 몫 검사 — 완료·취소·지우기·이력(설계 2.4·3.3·3.4·6.2·6.3·8.1 K·L·M).
//
// ── 무엇을 보나 ──
//  사용자 2026-12-04 “두 판으로 나눈다 — 158 = 완료·취소·지우기·이력”(끝전·참여하지 않은 지출자·권한 규칙은 157 그대로).
//   S 완료 칸      소유자·관리자 = 폼(숨은 조건 전부·미리 본 지문·메모 160자·확인 체크·단추), 구성원·조회 전용 = 한 줄, 계산 오류·0원·금액을 보이지 않은 화면
//                 (1,000건 넘음·hold·범위 오류)·이력을 못 읽은 화면 = 까닭 한 줄. 폼의 숨은 조건으로 다시 연 화면 = 같은 금액(기본값으로 연 화면·행사도).
//   K 완료 POST    저장(항목 꼴 = 설계 2.4, month 칸 없음, 지문 = 미리 본 지문, 메모 자름, 이름은 저장 때 이름) · 중복 · 확인 체크 · 역할(잠금 밖·잠금 안) · 출처 ·
//                 잠금 밖·잠금 안 스위치 꺼짐 = 쓰지 않음 · 지문 대조(기록 더함·금액 바뀜·행사에서 뺀 기록이 늘어남·역할 바뀜·구성원 들어옴·지문 꼴) ·
//                 되풀이 가계부 값·hold·reset = 쓰지 않음 · 32 KB 상한(장면 대조) · 31번째 저장의 표식은 달 항목만 · 잠금 바쁨·저장 실패·이력 꼴 틀림 = 쓰지 않음
//                 + 운영 사건(detail 만, 메모 글 없음) · DB 호출 수.
//   L 환불         총무 항목은 그 달을 잠그지 않는다 — settlementMonthCompleted 거짓(달 항목은 참), 플래그 켠 미리보기 409 아님(달 항목은 409), 정산 화면 환불
//                 칸의 잠금 문장 없음(달 항목은 있음), 총무 완료 뒤에도 같다.
//   M 취소·지우기  총무 항목만 · 완료 → 취소(상태·취소한 사람·시각, 나머지 칸 그대로) · 취소 → 지우기(그 항목만 빠짐) · 상태가 틀리면 거절 · 달 항목 거절 · 없는 id ·
//                 확인 체크 · 역할(잠금 밖·잠금 안) · 출처 · 스위치(잠금 밖·잠금 안) · 바쁨·실패 + 운영 사건 · 지금 정산 이력 표(총무 항목이 없으면 그 줄들은 바이트까지
//                 같고, 있으면 ‘총무 정산’·‘총무 정산(취소)’·기간 칸, 단추 없음 — 꺼진 가계부도).
//   N 이력·겹침    총무 화면 아래 이력(최근 10건, 이름 = 행사 이름·‘2026-07’·‘07/01~07/15’, 상태, 단추는 소유자·관리자만) · 겹치는 완료 정산 알림(달 정산·표식·다른
//                 총무 정산, 3개까지, 막지 않음, 방금 완료한 같은 정산은 빼고, 취소한 것·겹치지 않는 것은 빼고).
//   P 문장·그대로  설계 3.4 (158) 문장 그대로 · 금지 낱말 없음 · 카카오 ‘정산’ 답·홈은 총무 이력이 있어도 같다 · 새 주소는 return await.
//   Q 처음 검토 고침  지문 변이(단위·기간·행사 이름·행 날짜·고정 금액·몫·규칙 — 원래 지문이면 쓰기 0, 바꾸지 않은 같은 폼은 저장)·cv 만 낡은 값·고정·면제·소수 몫을
//                 섞은 정상 완료의 사람별 금액과 송금 줄(검사 안에서 따로 셈)·총무 완료 직후 같은 합계의 달 정산 완료(5분 중복에 들지 않음) · 반영 뒤 응답 유실 =
//                 결과 모름 + 이력 1건(넣기·고치기) · 늦게 반영된 쓰기(총무 → 달 정산, 환불 길의 달 정산 → 총무) = 읽은 버전이 바뀌어 0줄 · HTTP 200 + 깨진 본문의
//                 이력 읽기 = 쓰기 0(네 저장 길) · 넣기 겹침(409)·고치기 겹침 = 덮어쓰지 않고 겹침 안내 · 이름 GET 재시도·결합 조회 없는 명단 = 남겨 둔 몫으로 잠금을
//                 한 번 풀기 · 엄격한 총무 항목 판정(month 칸이 붙은 총무 꼴)·읽을 수 없는 원소 = 쓰기 0 · 32 KB 경계(취소 칸 자리)·큰 항목 30건·11번째 항목 취소와
//                 중복 안내 · 메모 UTF-16 160 단위와 대리 쌍.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 안쪽 함수(문장·환불 판정)는 원본 모듈을 임시 폴더에 옮겨
// 이름을 모두 내보낸 뒤 읽는다(번들 내보내기 목록은 그대로). 장면마다 따로 잡아 하나가 실패해도 나머지를 본다. 변이 시험은 판 폴더의 mutation/ 에 있다.
// 실행: node validation/validate-v229158-treasurer-complete.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import app from "../src/index.js";
import { BASE, ctx, failure, fixture, intercept, skill, withClock } from "./lib-audit-v22934.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TREASURER_FILE = path.join(ROOT, "src/modules/features/treasurer-settlement-v229157.js");
const REFUND_FILE = path.join(ROOT, "src/modules/features/settlement-refund-links.js");

let checks = 0;
const failures = [];
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { ok(actual === expected, `${msg} (실제 ${JSON.stringify(actual)} · 기대 ${JSON.stringify(expected)})`); }
function same(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  ok(a === b, `${msg} (실제 ${String(a).slice(0, 700)} · 기대 ${String(b).slice(0, 700)})`);
}
async function section(name, task) {
  try { await task(); } catch (error) { checks += 1; failures.push(`${name}: 예외 ${String(error?.stack || error).split("\n").slice(0, 4).join(" | ").slice(0, 700)}`); }
}

// 원본 모듈의 안쪽 함수: 임시 폴더에 옮기고(상대 import → 원본 파일 주소, 빌드 내보내기 칸 → 모든 맨 위 이름) 읽는다.
async function loadInternals(file, stem) {
  const dir = path.dirname(file);
  let text = readFileSync(file, "utf8")
    .replace(/from\s+"(\.{1,2}\/[^"]+)"/g, (_, rel) => `from "${pathToFileURL(path.resolve(dir, rel)).href}"`)
    .replace(/\/\/ @build:exports-start[\s\S]*?\/\/ @build:exports-end/, "");
  const names = [...new Set([...text.matchAll(/^(?:async\s+)?function\s+([A-Za-z0-9_$]+)|^const\s+([A-Za-z0-9_$]+)\s*=/gm)].map((m) => m[1] || m[2]))];
  text += `\nexport { ${names.join(", ")} };\n`;
  const tmp = mkdtempSync(path.join(os.tmpdir(), stem));
  const target = path.join(tmp, "internals.mjs");
  writeFileSync(target, text);
  try { return await import(pathToFileURL(target).href); } finally { rmSync(tmp, { recursive: true, force: true }); }
}
const T = await loadInternals(TREASURER_FILE, "v229158-treasurer-");
const R = await loadInternals(REFUND_FILE, "v229158-refund-");
const M158 = T.TREASURER_MESSAGES_V229158 || {};

// ── 요청 도우미 ──
function resetIsolateState() {
  for (const name of ["__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_AUTH_WIDE_BLOCKED", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_REPEAT_GUARD", "__AB_KAKAO_INFLIGHT"]) globalThis[name]?.clear?.();
}
async function get(fx, p, cookie = "") {
  resetIsolateState();
  const response = await app.fetch(new Request(`${BASE}${p}`, { headers: { ...(cookie ? { cookie } : {}), accept: "text/html" } }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", text: await response.text() };
}
// 화면의 폼에서 꺼낸 값(fieldsOf)은 그 폼의 method·action 그대로 보낸다(브라우저처럼 — Codex 재검토 검사 코드 3: 예전에는 값만 폼에서 읽고 방식·주소는
// 검사가 정해, 단추가 다른 곳(예: GET /my)으로 가도 통과했다). GET 폼이면 값을 주소에 붙여 연다. 폼 없이 만든 값만 p 로 보낸다.
const FORM_TARGET = Symbol("form target");
async function send(fx, p, values, cookie = "", { origin = BASE, site = "same-origin" } = {}) {
  const target = values?.[FORM_TARGET];
  if (target && target.method !== "post") return get(fx, `${target.action || p}${(target.action || p).includes("?") ? "&" : "?"}${new URLSearchParams(values)}`, cookie);
  if (target?.action) p = target.action;
  resetIsolateState();
  const headers = { "content-type": "application/x-www-form-urlencoded", accept: "text/html", ...(cookie ? { cookie } : {}), ...(origin === null ? {} : { origin }), ...(site === null ? {} : { "sec-fetch-site": site }) };
  const body = values instanceof URLSearchParams ? values : new URLSearchParams(values);
  const response = await app.fetch(new Request(`${BASE}${p}`, { method: "POST", headers, body: body.toString() }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", text: await response.text() };
}
// 요청 하나가 부른 저장소 요청(/rest/v1/)들과 그사이 남은 운영 사건.
async function traced(task) {
  const calls = [];
  const before = new Set(globalThis.__AB_OPS_EVENTS || []);
  const restore = intercept(({ url, method, init }) => {
    if (url.pathname.startsWith("/rest/v1/")) calls.push({ method, table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), body: String(init?.body || ""), prefer: new Headers(init?.headers || {}).get("prefer") || "" });
    return null;
  });
  try {
    const result = await task();
    return { ...result, calls, events: (globalThis.__AB_OPS_EVENTS || []).filter((event) => !before.has(event)) };
  } finally { restore(); }
}
// 잠금(accountbook_claim_operation)을 얻는 그때 flip 을 부른다 — 잠금 밖 확인은 이미 지난 뒤다.
async function atClaim(flip, task) {
  let claimed = false;
  const restore = intercept(({ url }) => {
    if (url.pathname.endsWith("/rpc/accountbook_claim_operation") && !claimed) { claimed = true; flip?.(); }
    return null;
  });
  try { return { ...(await task()), claimed }; } finally { restore(); }
}
// 조건에 맞는 저장소 요청만 실패(503)로 바꾼다.
async function failing(match, task) {
  return failingWith(503, match, task);
}
// 같은 일을 상태를 골라서(예: 400 = 분명한 거절). traced 는 이 안쪽에 두어야 실패로 바꾼 요청도 센다.
async function failingWith(status, match, task) {
  const restore = intercept(({ url, method, init }) => (url.pathname.startsWith("/rest/v1/") && match({ table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), method, body: String(init?.body || "") }) ? failure(status) : null));
  try { return await task(); } finally { restore(); }
}
// 아래 넷은 Codex 처음 검토 고침의 실패·부하 장면(traced 는 안쪽에 둔다 — 바꾼 요청도 센다). match 는 failingWith 와 같은 { table, search, method, body }.
const requestOf = (url, method, init) => ({ table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), method, body: String(init?.body || "") });
// 반영 뒤 응답 유실: 조건에 맞는 첫 요청을 저장소에 실제로 보낸 뒤(반영됨) 보낸 쪽에는 연결이 끊긴 것처럼 TypeError 를 던진다.
async function lostAfter(match, task) {
  let fired = false;
  const restore = intercept(async ({ url, method, init, forward }) => {
    if (fired || !url.pathname.startsWith("/rest/v1/") || !match(requestOf(url, method, init))) return null;
    fired = true;
    await (await forward()).text();
    throw new TypeError("fetch failed");
  });
  try { return { ...(await task()), fired }; } finally { restore(); }
}
// 늦게 반영되는 쓰기: 조건에 맞는 첫 요청을 보내지 않고 쥐고 있다가(보낸 쪽에는 TypeError — 결과 모름) late() 가 그때 저장소에 보낸다.
function deferFirst(match) {
  let held = null;
  const restore = intercept(({ url, method, init, forward }) => {
    if (held || !url.pathname.startsWith("/rest/v1/") || !match(requestOf(url, method, init))) return null;
    held = forward;
    throw new TypeError("fetch failed");
  });
  return { restore, held: () => Boolean(held), late: async () => { const response = await held(); return { status: response.status, body: await response.text() }; } };
}
// 시계 전체를 정한다(Date.now()·인자 없는 new Date() — 인자 있는 new Date·Date.parse 등은 그대로). 시작 = 이 장면을 시작한 실제 시각이라 벽시계의 날짜에
// 기대는 단언은 없다. advance 로만 움직인다(Codex 재검토 검사 코드 5).
async function withWholeClock(task) {
  const RealDate = globalThis.Date;
  const start = RealDate.now();
  let now = start;
  class SceneDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  globalThis.Date = SceneDate;
  try { return await task({ start, advance: (ms) => { now += ms; } }); } finally { globalThis.Date = RealDate; }
}
// 조건에 맞는 요청마다 make() 의 응답을 돌려준다(예: HTTP 200 + 깨진 본문).
async function answering(match, make, task) {
  const restore = intercept(({ url, method, init }) => (url.pathname.startsWith("/rest/v1/") && match(requestOf(url, method, init)) ? make() : null));
  try { return await task(); } finally { restore(); }
}
// 조건에 맞는 첫 요청 하나만 연결 오류(TypeError — 조회는 저장소 호출이 한 번 다시 보낸다).
async function throwingOnce(match, task) {
  let thrown = false;
  const restore = intercept(({ url, method, init }) => {
    if (thrown || !url.pathname.startsWith("/rest/v1/") || !match(requestOf(url, method, init))) return null;
    thrown = true;
    throw new TypeError("fetch failed");
  });
  try { return { ...(await task()), thrown }; } finally { restore(); }
}
// 이력 줄 쓰기: 넣기(POST — 본문에 키)와 버전 확인 고치기(PATCH — 주소의 key=eq.<키>, Codex 처음 검토 고침부터) 둘 다 센다.
const historyWrites = (calls, hid = "house-home") => calls.filter((c) => c.method !== "GET" && c.table === "accountbook_settings"
  && (c.body.includes(`settlement_history:${hid}`) || new RegExp(`[?&]key=eq\\.settlement_history:${hid}(?:&|$)`).test(c.search)));
const claims = (calls) => calls.filter((c) => c.table === "rpc/accountbook_claim_operation");

// ── 픽스처 도우미 ──
const SWITCH = (hid) => `treasurer_v229157:${hid}`;
const HISTORY = (hid) => `settlement_history:${hid}`;
const ON_ROW = () => JSON.stringify({ v: 1, on: true, source: "admin", by: "admin", at: "2026-11-19T00:00:00.000Z" });
const OFF_ROW = JSON.stringify({ v: 1, on: false, source: "admin", by: "admin", at: "2026-11-19T00:00:00.000Z" });
// V22.9.173: 지금 달 정산 완료는 계산에 든 기록에 ‘정산 완료’ 표시(settled-marks:v1)를 달아 다음 계산에서 뺀다(모두 달면 완료 폼이 없다). 같은 달을 거듭 완료해 보는
// 장면들은 이력 줄을 새로 놓을 때 그 이력이 단 표시도 함께 걷는다 — 이 검사가 보는 것은 이력 저장이다(표시는 validate-v229173-settled-bulk.mjs).
const dropSettledMarks = (fx) => { fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => !/^(?:settled-marks|bulk-undo):v1:/.test(row.key)); };
function setRow(fx, key, value) {
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== key);
  if (String(key).startsWith("settlement_history:")) dropSettledMarks(fx);
  if (value !== null && value !== undefined) fx.db.accountbook_settings.push({ id: `v229158-${key}`, key, value: typeof value === "string" ? value : JSON.stringify(value), created_at: "2026-11-01T00:00:00.000Z" });
}
const rowOf = (fx, key) => fx.db.accountbook_settings.find((row) => row.key === key);
const historyOf = (fx, hid = "house-home") => JSON.parse(rowOf(fx, HISTORY(hid))?.value || "[]");
const historyText = (fx, hid = "house-home") => rowOf(fx, HISTORY(hid))?.value ?? null;
function addUser(fx, id, nickname) { fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname, created_at: "2026-07-01T00:00:00.000Z" }); }
function addMember(fx, hid, uid, role, at = "2026-07-03T00:00:00.000Z") { fx.db.household_members.push({ household_id: hid, user_id: uid, role, created_at: at }); }
let txSeq = 0;
function addTx(fx, hid, uid, date, amount, memo = "지출", extra = {}) {
  txSeq += 1;
  const id = extra.id || `tx-v229158-${String(txSeq).padStart(5, "0")}`;
  fx.db.transactions.push({ id, household_id: hid, user_id: uid, transaction_date: date, type: "expense", amount, category: "기타", memo, payment_method: "카드", source: "web", raw_text: memo, created_at: `${date}T01:${String(txSeq % 60).padStart(2, "0")}:00.000Z`, ...extra });
  return id;
}
const memberRow = (fx, uid, hid = "house-home") => fx.db.household_members.find((row) => row.household_id === hid && row.user_id === uid);
// 다른 요청이 가계부 잠금을 쥐고 있게 한다(픽스처의 잠금 RPC 는 그 키의 첫 줄만 보므로 앞서 풀린 줄을 바꿔 넣는다).
const LOCK_KEY = "household-settings-rmw:house-home";
function holdLock(fx) {
  fx.db.accountbook_operation_locks = fx.db.accountbook_operation_locks.filter((row) => row.operation_key !== LOCK_KEY);
  fx.db.accountbook_operation_locks.push({ operation_key: LOCK_KEY, owner: "someone-else", locked_until: new Date(Date.now() + 60000).toISOString(), updated_at: new Date().toISOString() });
}
function freeLock(fx) { fx.db.accountbook_operation_locks = fx.db.accountbook_operation_locks.filter((row) => row.operation_key !== LOCK_KEY); }
// 가계부 잠금이 풀려 있다 — 그 키의 줄이 없거나 만료 시각이 지났다(픽스처의 풀기 RPC 는 만료 시각을 지금으로 바꾼다 — 잠금을 쥔 채면 90초 뒤다).
const lockFree = (fx, key = LOCK_KEY) => fx.db.accountbook_operation_locks.filter((row) => row.operation_key === key).every((row) => Date.parse(row.locked_until) <= Date.now());
const releases = (calls) => calls.filter((c) => c.table === "rpc/accountbook_release_operation");
// Codex 재검토 P1: 이력 쓰기를 보낸 뒤 결과를 모르면 잠금을 풀지 않고 시한(잡을 때 90초)에 맡긴다 — 그 키의 줄이 남아 있고 만료가 60~90초 뒤다.
const lockKept = (fx, key = LOCK_KEY) => fx.db.accountbook_operation_locks.some((row) => row.operation_key === key && Date.parse(row.locked_until) - Date.now() > 60000 && Date.parse(row.locked_until) - Date.now() <= 90000);
const keptEvents = (events) => events.filter((event) => event.kind === "settings_rmw_lease_kept");
// 시한이 지난 것으로 한다(남긴 잠금을 다음 장면 전에 거둔다 — 90초를 기다리는 대신).
function expireLock(fx, key = LOCK_KEY) {
  for (const row of fx.db.accountbook_operation_locks) if (row.operation_key === key) row.locked_until = new Date(Date.now() - 1000).toISOString();
}
// 이력 줄 요청(넣기·고치기·읽기)의 요청 열(select)과 Prefer — Codex 재검토 검사 코드 2·P2-b.
const historyReads = (calls, hid = "house-home") => calls.filter((c) => c.method === "GET" && c.table === "accountbook_settings" && new RegExp(`[?&]key=eq\\.settlement_history:${hid}(?:&|$)`).test(c.search));
const paramOf = (search, name) => new URLSearchParams(String(search).replace(/^\?/, "")).get(name);
// 지금 정산(달) 항목·총무 항목(저장 꼴 그대로)의 시험용 값.
const monthEntry = (month, extra = {}) => ({ id: `month-${month}-${extra.tag || "a"}`, schema_version: 2, month, mode: "equal", total_expense: 100000, participant_count: 2, shares: [{ user_id: "user-bin", name: "Bin", share: 50000 }, { user_id: "user-wifi", name: "WIFI♥", share: 50000 }], transfers: [], rows_digest: "m".repeat(32), note: `${month} 정산`, completed_by: "user-bin", completed_at: "2026-08-01T03:00:00.000Z", status: "completed", ...extra });
const treasurerEntry = (id, { unit = "event", start = "2026-07-04", end = "2026-07-06", name = "여름 MT", status = "completed", digest = "", total = 90000, at = "2026-08-02T03:00:00.000Z" } = {}) => ({
  id, kind: "treasurer_v229157", treasurer_schema: 1, mode: "treasurer", unit, period: { start, end }, event_name: unit === "event" ? name : "", basis: "equal",
  conditions: { participants: ["user-bin", "user-wifi"], rules: {}, weights: {}, excluded_rows: [] }, row_count: 3, total_expense: total, fixed_total: 0, unknown_paid: 0, participant_count: 2,
  shares: [{ user_id: "user-bin", name: "Bin", paid: total, share: total / 2, balance: total / 2, rule: "share", weight: "1" }, { user_id: "user-wifi", name: "WIFI♥", paid: 0, share: total / 2, balance: -total / 2, rule: "share", weight: "1" }],
  transfers: [{ from: "WIFI♥", to: "Bin", amount: total / 2 }], rows_digest: digest || `${id.replace(/[^0-9a-f]/g, "").padEnd(32, "a")}`.slice(0, 32), note: "", completed_by: "user-bin", completed_at: at, status,
  ...(status === "cancelled" ? { cancelled_by: "user-bin", cancelled_at: "2026-08-03T03:00:00.000Z" } : {}),
});

// ── 화면 읽기 ──
const mainOf = (html) => { const a = html.indexOf("<main "); const b = html.indexOf("</main>", a); return a >= 0 && b > a ? html.slice(a, b) : ""; };
const errorOf = (html) => (mainOf(html).match(/<div class="error" role="alert">([^<]*)<\/div>/) || [])[1] || "";
const okOf = (html) => (mainOf(html).match(/<div class="ok" role="status">([^<]*)<\/div>/) || [])[1] || "";
const notesOf = (html) => [...mainOf(html).matchAll(/<div class="note">([^<]*)<\/div>/g)].map((m) => m[1]);
const decodeHtml = (s) => String(s).replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const kpiOf = (html, name) => (mainOf(html).match(new RegExp(`<span>${name}</span><b>([^<]*)</b>`)) || [])[1] || "";
const transferRows = (html) => [...html.matchAll(/<tr><td data-label="보낼 사람">([^<]*)<\/td><td data-label="받을 사람">([^<]*)<\/td><td data-label="금액"><b>([^<]*)<\/b><\/td><\/tr>/g)].map((m) => `${m[1]} → ${m[2]} ${m[3]}`);
const personRows = (html) => [...html.matchAll(/<tr><td data-label="참여자"><b>([^<]*)<\/b><\/td><td data-label="정하기">([^<]*)<\/td><td data-label="낸 금액">([^<]*)<\/td><td data-label="부담액">([^<]*)<\/td>/g)].map((m) => `${m[1]}|${m[2]}|${m[3]}|${m[4]}`);
const amountsOf = (html) => ({ total: kpiOf(html, "나눌 지출"), people: personRows(html), transfers: transferRows(html) });
const locTail = (location) => String(location).replace(/^.*[?&](msg|err)=/, "$1=");
const P = (query) => `/settlement-summary/treasurer?${query}`;
const S = (query) => `/settlement-summary?${query}`;
const COMPLETE_POST = "/my/settlement/treasurer-complete";
const HISTORY_POST = "/my/settlement/treasurer-history";
function fieldsOf(formHtml) {
  const fields = new URLSearchParams();
  // 폼 머리의 method·action(Codex 재검토 검사 코드 3) — send 가 그대로 쓴다. 값을 고쳐도(같은 객체) 남는다.
  const head = String(formHtml).match(/^<form\b([^>]*)>/);
  if (head) fields[FORM_TARGET] = { method: ((head[1].match(/\bmethod="([^"]*)"/) || [])[1] || "get").toLowerCase(), action: decodeHtml((head[1].match(/\baction="([^"]*)"/) || [])[1] || "") };
  for (const m of String(formHtml).matchAll(/<input\b([^>]*)>/g)) {
    const tag = m[1];
    const name = (tag.match(/\bname="([^"]+)"/) || [])[1];
    if (!name) continue;
    const type = ((tag.match(/\btype="([^"]+)"/) || [])[1] || "text").toLowerCase();
    if ((type === "radio" || type === "checkbox") && !/\schecked\b/.test(tag)) continue;
    fields.append(decodeHtml(name), decodeHtml((tag.match(/\bvalue="([^"]*)"/) || [, ""])[1]));
  }
  return fields;
}
const completeFormOf = (html) => (String(html).match(/<form class="tsCompleteForm"[\s\S]*?<\/form>/) || [""])[0];
const completeCardOf = (html) => (String(html).match(/<section class="card abV5SectionCard tsComplete">[\s\S]*?<\/section>/) || [""])[0];
const historyCardOf = (html) => (String(html).match(/<section class="card abV5SectionCard tsHistory">[\s\S]*?<\/section>/) || [""])[0];
// 브라우저가 보내는 완료 폼: 숨은 칸·메모 칸 + (체크했으면) 확인 체크.
function completeBody(html, { note = "", confirmed = true } = {}) {
  const fields = fieldsOf(completeFormOf(html));
  fields.set("note", note);
  if (confirmed) fields.append("confirmed", "yes");
  return fields;
}
// 이력 칸의 접힌 칸(최근 10건 뒤 — Codex 처음 검토 P2-5): { open, summary, html }(없으면 null).
function historyOlderOf(html) {
  const m = historyCardOf(html).match(/<details class="tsMore tsHistoryOlder"( open)?><summary>([^<]*)<\/summary>([\s\S]*?)<\/details>/);
  return m ? { open: Boolean(m[1]), summary: m[2], html: m[3] } : null;
}
// 총무 정산 이력 줄: 완료일·이름·총 지출·참여자·상태(·바꾸기 칸의 동작). part = "recent"(접힌 칸 밖 — 최근 10건)·"older"(접힌 칸 안)·없으면 모두.
function historyRowsOf(html, part = "") {
  const whole = historyCardOf(html);
  const older = historyOlderOf(html);
  const card = part === "older" ? (older?.html || "") : part === "recent" ? whole.replace(/<details class="tsMore tsHistoryOlder"[\s\S]*?<\/details>/, "") : whole;
  return [...card.matchAll(/<tr><td data-label="완료일">([^<]*)<\/td><td data-label="이름">([\s\S]*?)<\/td><td data-label="총 지출">([^<]*)<\/td><td data-label="참여자">([^<]*)<\/td><td data-label="상태">([^<]*)<\/td>(?:<td data-label="바꾸기">([\s\S]*?)<\/td>)?<\/tr>/g)]
    .map((m) => ({ day: m[1], name: decodeHtml(m[2].replace(/<small class="tsMuted">([^<]*)<\/small>/, "($1)").replace(/<[^>]+>/g, "").trim()), total: m[3], people: m[4], state: m[5], act: (String(m[6] || "").match(/name="action" value="([a-z]+)"/) || [])[1] || "" }));
}
function actFormOf(html, entryId) {
  return [...historyCardOf(html).matchAll(/<form class="tsHistoryAct"[\s\S]*?<\/form>/g)].map((m) => m[0]).find((form) => form.includes(`name="entry" value="${entryId}"`)) || "";
}
function actBody(html, entryId, { confirmed = true } = {}) {
  const fields = fieldsOf(actFormOf(html, entryId));
  if (confirmed) fields.append("confirmed", "yes");
  return fields;
}
// 지금 정산 화면의 실제 완료 폼(달 정산 — /my/settlement/save)과 브라우저가 보내는 값(확인 체크 포함).
const settleFormOf = (html) => (String(html).match(/<form class="complete" method="post" action="\/my\/settlement\/save">[\s\S]*?<\/form>/) || [""])[0];
function settleBody(html, { note = "" } = {}) {
  const fields = fieldsOf(settleFormOf(html));
  fields.set("note", note);
  fields.append("confirmed", "yes");
  return fields;
}
// 지금 정산 화면의 완료 이력 표(정산 표 — 완료일·대상 월·방식·총 지출·부담액·메모).
function settleTableOf(html) {
  return (String(html).match(/<div class="tableWrap"><table><thead><tr><th>완료일<\/th><th>대상 월<\/th><th>방식<\/th><th>총 지출<\/th><th>부담액<\/th><th>메모<\/th><\/tr><\/thead><tbody>([\s\S]*?)<\/tbody><\/table><\/div>/) || [, ""])[1];
}
const settleRowTags = (html) => [...settleTableOf(html).matchAll(/<tr>[\s\S]*?<\/tr>/g)].map((m) => m[0]);
const settleRowsOf = (html) => settleRowTags(html).map((tag) => [...tag.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => decodeHtml(m[1])));
const kstDay = (iso) => new Date(Date.parse(iso) + 9 * 3600 * 1000).toISOString().slice(0, 10);

const EXPECTED_158 = {
  complete_saved: "총무 정산을 완료로 저장했어요.",
  complete_changed: "화면을 연 뒤 지출 기록이나 참여자가 바뀌어 저장하지 않았어요. 다시 계산된 금액을 확인한 뒤 완료해 주세요.",
  complete_duplicate: "같은 조건의 총무 정산이 이미 완료돼 있어 다시 저장하지 않았어요.",
  complete_confirm: "‘금액을 확인했어요’를 체크해 주세요.",
  complete_busy: "다른 정산 저장이 진행 중이에요. 같은 단추를 반복해서 누르지 말고 잠시 뒤 이력을 확인해 주세요.",
  history_busy: "다른 정산 저장이 진행 중이에요. 같은 단추를 반복해서 누르지 말고 잠시 뒤 이력을 확인해 주세요.",
  history_cancelled: "총무 정산을 취소했어요.",
  history_deleted: "취소한 총무 정산을 지웠어요.",
  complete_member: "소유자·관리자가 완료할 수 있어요.",
  // Codex 처음 검토 고침(P1-2 겹침·P2-3 결과 모름·P2-6 읽을 수 없는 원소·P2-2 화면의 호출 몫·P2-5 이력 안내)
  complete_conflict: "정산 이력이 방금 바뀌어 저장하지 않았어요. 아래 이력을 확인한 뒤 다시 완료해 주세요.",
  complete_uncertain: "처리 결과를 확인하지 못했어요. 이력을 먼저 확인해 주세요.",
  complete_unrecognized: "정산 이력에 읽을 수 없는 항목이 있어 저장하지 않았어요. 이력은 그대로 두었어요.",
  complete_hidden_budget: "이 범위는 한 번에 완료할 수 없어요. 기간을 줄여 다시 계산해 주세요.",
  // Codex 재검토 P2-d: 명단 몫만으로 넘는 가계부(기간을 줄여도 풀리지 않는다)
  complete_hidden_roster: "이 가계부는 구성원이 많아 한 번에 완료할 수 없어요.",
  history_conflict: "정산 이력이 방금 바뀌어 바꾸지 않았어요. 아래 이력을 확인한 뒤 다시 눌러 주세요.",
  history_uncertain: "처리 결과를 확인하지 못했어요. 이력을 먼저 확인해 주세요.",
  history_unrecognized: "정산 이력에 읽을 수 없는 항목이 있어 바꾸지 않았어요. 이력은 그대로 두었어요.",
  history_hint: "취소한 정산만 지울 수 있어요.",
};
// 지금 달 정산 화면의 겹침 문장(Codex 처음 검토 P1-2 — 그 화면의 오류 문장 표).
const SETTLE_CONFLICT = "정산 이력이 방금 바뀌어 저장하지 않았어요. 이력을 확인한 뒤 다시 완료해 주세요.";
// 지금 달 정산 화면의 결과 모름 문장(Codex 재검토 P2-c — 이력 쓰기를 보낸 뒤 결과를 모름, 플래그 꺼짐·환불 길 같은 코드).
const SETTLE_UNCERTAIN = "처리 결과를 확인하지 못했어요. 정산 이력을 먼저 확인해 주세요.";
const settleErrorOf = (html) => (String(html).match(/<div class="error">([^<]*)<\/div>/) || [])[1] || "";
const JULY = "household_id=house-home&month=2026-07";
const ENTRY_KEYS = ["id", "kind", "treasurer_schema", "mode", "unit", "period", "event_name", "basis", "conditions", "row_count", "total_expense", "fixed_total", "unknown_paid", "participant_count", "shares", "transfers", "rows_digest", "note", "completed_by", "completed_at", "status"];
const dbCalls = {};
// 이 검사의 모든 장면은 운영 PostgREST 처럼 select 에 적은 칸만 돌려받는다(Codex 재검토 검사 코드 2 — 예전 픽스처는 적지 않은 칸까지 돌려주어, 이력 읽기가
// value 를 빼고 updated_at 만 읽어도 통과했다).
const fixtureV158 = (task) => fixture(async (fx) => { fx.db.__honor_select = true; return task(fx); });

// ── S 완료 칸 보이기 ─────────────────────────────────────────────────────────────────
await section("S 완료 칸 — 권한·까닭·숨은 조건", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  for (const [id, name] of [["user-adm", "관리"], ["user-view", "보기만"]]) addUser(fx, id, name);
  addMember(fx, "house-home", "user-adm", "admin");
  addMember(fx, "house-home", "user-view", "viewer", "2026-07-04T00:00:00.000Z");
  setRow(fx, SWITCH("house-home"), ON_ROW());
  for (const [label, uid, manage] of [["소유자", "user-bin", true], ["관리자", "user-adm", true], ["구성원", "user-wifi", false], ["조회 전용", "user-view", false]]) {
    const r = await traced(async () => get(fx, P(JULY), await fx.cookieFor(uid)));
    const card = completeCardOf(r.text);
    ok(r.status === 200 && card.includes("<h2>총무 정산 완료</h2>"), `S ${label} 화면에 완료 칸이 있다 (${r.status})`);
    eq(Boolean(completeFormOf(r.text)), manage, `S ${label} 의 완료 폼 ${manage ? "있음" : "없음"}`);
    if (!manage) ok(card.includes(`<p class="tsMuted">${EXPECTED_158.complete_member}</p>`), `S ${label} 에게는 ‘${EXPECTED_158.complete_member}’`);
    eq(historyWrites(r.calls).length, 0, `S ${label} 의 화면 GET 은 이력에 쓰지 않는다`);
    ok(historyCardOf(r.text).includes("<h2>총무 정산 이력</h2>") && historyCardOf(r.text).includes("완료한 총무 정산이 아직 없어요."), `S ${label} 화면 아래에 빈 총무 정산 이력`);
  }
  const owner = await traced(() => get(fx, P(JULY), fx.cookie));
  dbCalls["화면(소유자, 7월)"] = owner.calls.length;
  const form = completeFormOf(owner.text);
  ok(form.startsWith('<form class="tsCompleteForm" method="post" action="/my/settlement/treasurer-complete">'), "S 완료 폼 = POST /my/settlement/treasurer-complete");
  ok(form.includes('<input type="text" name="note" maxlength="160" placeholder="예: 11월 MT 정산 완료"/>'), "S 메모 칸 = 160자·자리 글 ‘예: 11월 MT 정산 완료’");
  ok(form.includes('<label class="tsCheck"><input type="checkbox" name="confirmed" value="yes" required/> 금액을 확인했어요</label>'), "S 확인 체크 ‘금액을 확인했어요’(브라우저도 체크를 요구)");
  ok(form.includes('<button type="submit">총무 정산 완료로 저장</button>'), "S 단추 [총무 정산 완료로 저장]");
  ok(!/<input[^>]*type="number"/.test(owner.text), "S 숫자 칸(type=number) 없음");
  const fields = fieldsOf(form);
  ok(/^[0-9a-f]{32}$/.test(fields.get("preview_digest") || ""), `S 미리 본 지문 32자리 (${fields.get("preview_digest")})`);
  same([fields.get("household_id"), fields.get("unit"), fields.get("month"), fields.get("set"), fields.get("basis"), fields.getAll("p")], ["house-home", "month", "2026-07", "1", "equal", ["user-bin", "user-wifi", "user-adm"].filter((id) => owner.text.includes(`name="p" value="${id}" checked`))], "S 숨은 조건 = 범위 + 고른 값(기본값으로 연 화면도 set=1·고른 사람)");
  ok(/^[0-9a-f]{16}$/.test(fields.get("cv") || ""), "S 숨은 조건에 명단 지문(cv)");
  // 숨은 조건을 계산 주소로 다시 열면 같은 금액(완료 POST 는 이 조건으로 다시 계산한다).
  const replay = new URLSearchParams(fields);
  replay.delete("preview_digest");
  replay.delete("note");
  const again = await get(fx, P(replay.toString()), fx.cookie);
  same(amountsOf(again.text), amountsOf(owner.text), "S 숨은 조건으로 다시 연 화면 = 같은 금액·송금");
  eq(fieldsOf(completeFormOf(again.text)).get("preview_digest"), fields.get("preview_digest"), "S 다시 연 화면의 미리 본 지문 = 처음 화면의 지문");
  // 까닭 한 줄
  const reasonOf = (html) => (completeCardOf(html).match(/<p class="tsMuted">([^<]*)<\/p>/) || [])[1] || "";
  const noOne = await get(fx, P(`${JULY}&set=1&basis=equal`), fx.cookie);
  ok(errorOf(noOne.text) && !completeFormOf(noOne.text) && reasonOf(noOne.text) === M158.complete_hidden_error, `S 계산 오류(참여자 0명) = 폼 대신 까닭 (‘${reasonOf(noOne.text)}’)`);
  const empty = await get(fx, P("household_id=house-home&month=2026-11"), fx.cookie);
  ok(!completeFormOf(empty.text) && reasonOf(empty.text) === M158.complete_hidden_empty, `S 나눌 지출 0원 = 폼 대신 까닭 (‘${reasonOf(empty.text)}’)`);
  const held = await get(fx, P(`${JULY}&unit=month&hold=1`), fx.cookie);
  ok(!completeFormOf(held.text) && reasonOf(held.text) === M158.complete_hidden_unshown, `S hold(금액을 보이지 않음) = 폼 대신 까닭 (‘${reasonOf(held.text)}’)`);
  const badRange = await get(fx, P("household_id=house-home&month=2026-07&unit=period&start=2026-07-10&end=2026-07-01"), fx.cookie);
  ok(errorOf(badRange.text) && !completeFormOf(badRange.text) && reasonOf(badRange.text) === M158.complete_hidden_unshown, `S 범위 오류 = 폼 대신 까닭 (‘${reasonOf(badRange.text)}’)`);
  const unreadable = await traced(() => failing(({ table, method, search }) => table === "accountbook_settings" && method === "GET" && search.includes("settlement_history:house-home"), () => get(fx, P(JULY), fx.cookie)));
  ok(kpiOf(unreadable.text, "나눌 지출") && !completeFormOf(unreadable.text) && reasonOf(unreadable.text) === M158.complete_hidden_history, `S 이력을 못 읽음 = 금액은 보이고 완료 폼 대신 까닭 (‘${reasonOf(unreadable.text)}’)`);
  ok(historyCardOf(unreadable.text).includes(M158.history_unreadable), "S 이력을 못 읽음 = 이력 칸에 그 사실");
  ok(!notesOf(unreadable.text).length, "S 이력을 못 읽어도 다른 알림은 늘지 않는다");
  // Codex 재검토 P2-f: 화면 GET 도 완료 POST 와 같은 엄격한 이력 읽기 — HTTP 200 의 깨진 본문을 ‘이력 없음’ 으로 보지 않는다(이력 1건이 있는 가계부. 예전:
  // ‘완료한 총무 정산이 아직 없어요.’ 와 완료 폼). 요청 열은 value·updated_at 둘이다(Codex 재검토 검사 코드 2).
  setRow(fx, HISTORY("house-home"), [treasurerEntry("t-s-one")]);
  const isScreenHistoryRead = ({ table, method, search }) => table === "accountbook_settings" && method === "GET" && search.includes("key=eq.settlement_history:house-home");
  for (const [label, text] of [["잘린 JSON", "["], ["배열이 아닌 객체", "{}"], ["value 없는 줄", JSON.stringify([{ updated_at: "2026-01-01T00:00:00.000001+00:00" }])], ["수정 시각 없는 줄", JSON.stringify([{ value: "[]" }])]]) {
    const broken = await answering(isScreenHistoryRead, () => new Response(text, { status: 200, headers: { "content-type": "application/json" } }), () => traced(() => get(fx, P(JULY), fx.cookie)));
    ok(broken.status === 200 && kpiOf(broken.text, "나눌 지출") && !completeFormOf(broken.text) && reasonOf(broken.text) === M158.complete_hidden_history && historyCardOf(broken.text).includes(M158.history_unreadable)
      && !historyCardOf(broken.text).includes("완료한 총무 정산이 아직 없어요."), `S 화면의 이력 읽기가 200 + ${label} = 읽지 못함·완료 폼 숨김 (‘${reasonOf(broken.text)}’)`);
    same(historyReads(broken.calls).map((c) => paramOf(c.search, "select")), ["value,updated_at"], `S 화면의 이력 읽기 요청 열 = value,updated_at (${label})`);
  }
  const fineRead = await traced(() => get(fx, P(JULY), fx.cookie));
  ok(Boolean(completeFormOf(fineRead.text)) && historyRowsOf(fineRead.text).length === 1, "S 장면 대조: 같은 이력을 제대로 읽으면 이력 1건·완료 폼");
  setRow(fx, HISTORY("house-home"), null);
  // 1,000건을 넘어 한 번에 다 읽지 못한 범위(금액을 보이지 않음)
  for (let i = 0; i < 1001; i += 1) addTx(fx, "house-home", i % 2 ? "user-bin" : "user-wifi", `2026-09-${String(1 + (i % 28)).padStart(2, "0")}`, 1000, "많은 기록");
  const over = await get(fx, P("household_id=house-home&month=2026-09"), fx.cookie);
  ok(errorOf(over.text) && !completeFormOf(over.text) && reasonOf(over.text) === M158.complete_hidden_unshown && historyCardOf(over.text).includes("<h2>총무 정산 이력</h2>"), `S 1,001건 = 폼 대신 까닭·이력 칸은 보인다 (‘${errorOf(over.text)}’ / ‘${reasonOf(over.text)}’)`);
  // 행사: 숨은 조건의 e = 계산에 넣은 기록(뺀 기록은 싣지 않는다)
  const a = addTx(fx, "house-home", "user-bin", "2026-10-03", 30000, "숙소");
  const b = addTx(fx, "house-home", "user-wifi", "2026-10-03", 12000, "장보기");
  const c = addTx(fx, "house-home", "user-bin", "2026-10-03", 4000, "개인");
  const ev = `household_id=house-home&month=2026-10&unit=event&start=2026-10-03&end=2026-10-03&event=${encodeURIComponent("가을 MT")}`;
  const picked = await get(fx, P(`${ev}&set=1&basis=equal&p=user-bin&p=user-wifi&e=${a}&e=${b}`), fx.cookie);
  const evFields = fieldsOf(completeFormOf(picked.text));
  same([evFields.getAll("e").sort(), evFields.get("event"), kpiOf(picked.text, "나눌 지출")], [[a, b].sort(), "가을 MT", "42,000원"], "S 행사 완료 폼의 e = 넣은 기록만(뺀 ‘개인’ 은 없다)");
  ok(!evFields.getAll("e").includes(c), "S 뺀 기록 id 는 숨은 조건에 없다");
})));

// ── K 완료 POST ─────────────────────────────────────────────────────────────────────
await section("K 완료 저장·항목 꼴·중복·확인 체크", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const page = await get(fx, P(JULY), fx.cookie);
  const preview = fieldsOf(completeFormOf(page.text)).get("preview_digest");
  // 확인 체크 없음·아님 = 쓰지 않음
  for (const [label, body] of [["체크 없음", completeBody(page.text, { confirmed: false })], ["체크 값이 yes 가 아님", (() => { const f = completeBody(page.text, { confirmed: false }); f.append("confirmed", "on"); return f; })()]]) {
    const r = await traced(() => send(fx, COMPLETE_POST, body, fx.cookie));
    ok(locTail(r.location) === "err=treasurer_complete_confirm" && !historyWrites(r.calls).length && !claims(r.calls).length && historyText(fx) === null, `K 확인 ${label} = 쓰지 않음·잠금도 잡지 않음 (${locTail(r.location)})`);
  }
  const back = await get(fx, (await send(fx, COMPLETE_POST, completeBody(page.text, { confirmed: false }), fx.cookie)).location, fx.cookie);
  eq(errorOf(back.text), EXPECTED_158.complete_confirm, "K 돌아간 화면 = 확인 체크 문장");
  same(amountsOf(back.text), amountsOf(page.text), "K 돌아간 화면 = 같은 계산");
  // 저장
  const longNote = `  ${"메".repeat(170)}  `;
  const saved = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text, { note: longNote }), fx.cookie));
  dbCalls["완료(7월, 구성원 2)"] = saved.calls.length;
  ok(saved.status === 303 && locTail(saved.location) === "msg=treasurer_complete_saved" && saved.location.startsWith("/settlement-summary/treasurer?") && saved.location.includes("set=1"), `K 저장 = 같은 계산 화면으로 돌아가 완료 알림 (${saved.location})`);
  eq(historyWrites(saved.calls).length, 1, "K 이력 줄에 한 번 쓴다");
  ok(saved.calls.length <= 50, `K 완료 한 번의 DB 호출 ${saved.calls.length} ≤ 50`);
  const list = historyOf(fx);
  eq(list.length, 1, "K 이력 = 항목 하나(표식 없음)");
  const entry = list[0] || {};
  same(Object.keys(entry), ENTRY_KEYS, "K 항목 칸 = 설계 2.4(차례 포함)");
  ok(!Object.hasOwn(entry, "month"), "K 항목에 month 칸이 없다(환불 잠금·표식·5분 중복이 보지 않는다)");
  same([entry.kind, entry.treasurer_schema, entry.mode, entry.unit, entry.period, entry.event_name, entry.basis, entry.status], ["treasurer_v229157", 1, "treasurer", "month", { start: "2026-07-01", end: "2026-07-31" }, "", "equal", "completed"], "K 항목 머리 = 총무 표지·달 = 기간(1일~말일)·완료");
  same([entry.row_count, entry.total_expense, entry.fixed_total, entry.unknown_paid, entry.participant_count], [3, 248600, 0, 0, 2], "K 항목 합계 칸");
  same(entry.shares, [{ user_id: "user-wifi", name: "WIFI♥", paid: 148000, share: 124300, balance: 23700, rule: "share", weight: "1" }, { user_id: "user-bin", name: "Bin", paid: 100600, share: 124300, balance: -23700, rule: "share", weight: "1" }], "K 사람별 = 이름·낸 금액·부담·차액·규칙·몫");
  same(entry.transfers, [{ from: "Bin", to: "WIFI♥", amount: 23700 }], "K 송금 = 이름");
  same(entry.conditions, { participants: ["user-bin", "user-wifi"], rules: {}, weights: {}, excluded_rows: [] }, "K 조건 = 참여자(후보 순서)·규칙·몫·뺀 기록");
  eq(entry.rows_digest, preview, "K 항목의 지문 = 미리 본 지문");
  eq(entry.note, "메".repeat(160), "K 메모 = 앞뒤 공백을 떼고 160자");
  ok(entry.completed_by === "user-bin" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(entry.completed_at) && /^[0-9a-f-]{36}$/.test(entry.id), "K 완료한 사람·시각(UTC)·id");
  const after = await get(fx, saved.location, fx.cookie);
  eq(okOf(after.text), EXPECTED_158.complete_saved, "K 돌아간 화면 = 완료 알림");
  same(historyRowsOf(after.text), [{ day: kstDay(entry.completed_at), name: "2026-07", total: "248,600원", people: "2명", state: "완료", act: "cancel" }], "K 총무 정산 이력 1줄 = 완료일·이름(달)·총 지출·참여자·완료·[취소]");
  ok(!notesOf(after.text).some((text) => text.startsWith("이 기간과 겹치는")), "K 방금 완료한 같은 정산은 겹침 알림에 들지 않는다");
  // 중복
  const dup = await traced(() => send(fx, COMPLETE_POST, completeBody(after.text), fx.cookie));
  // Codex 재검토 P2-e: 돌아갈 주소에 중복으로 찾은 그 항목의 id(dup)를 싣는다.
  ok(locTail(dup.location) === `msg=treasurer_complete_duplicate&dup=${encodeURIComponent(entry.id)}` && !historyWrites(dup.calls).length && historyOf(fx).length === 1, `K 같은 조건 다시 완료 = 중복(쓰지 않음)·찾은 항목 id (${locTail(dup.location)})`);
  // Codex 처음 검토 P2-5: 중복 문장 뒤에 이미 있는 그 정산(기간·이름 = 지금 정산 이력 표의 대상 칸 글·완료일 = 저장된 시각의 한국 날짜)을 붙인다.
  eq(okOf((await get(fx, dup.location, fx.cookie)).text), `${EXPECTED_158.complete_duplicate} 이미 있는 정산: ‘2026-07’ · 완료일 ${kstDay(entry.completed_at)}.`, "K 중복 문장(이미 있는 그 정산을 알아보게)");
  // 지금 정산 화면의 이력 표
  const settle = await get(fx, S(JULY), fx.cookie);
  same(settleRowsOf(settle.text), [[kstDay(entry.completed_at), "2026-07", "총무 정산", "248,600원", "WIFI♥ 124,300원 · Bin 124,300원", "메".repeat(160)]], "K 지금 정산 이력 표 = ‘총무 정산’ 줄(대상 월 칸 = 기간)");
  // 지금 정산 화면은 그 줄 말고는 같다(달이 완료된 것으로 보지 않는다 — 완료 폼·환불 등 그대로).
  const settleTable = (settle.text.match(/<div class="tableWrap"><table><thead><tr><th>완료일<\/th>[\s\S]*?<\/table><\/div>/) || [""])[0];
  setRow(fx, HISTORY("house-home"), null);
  const plain = await get(fx, S(JULY), fx.cookie);
  ok(settleTable && mainOf(settle.text).replace(settleTable, '<p class="muted">완료 처리한 정산이 아직 없습니다.</p>') === mainOf(plain.text), "K 총무 항목이 있어도 지금 정산 화면은 이력 표 말고 바이트까지 같다");
})));

await section("K 역할·출처·스위치(잠금 밖·잠금 안)", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  addUser(fx, "user-adm", "관리");
  addUser(fx, "user-view", "보기만");
  addMember(fx, "house-home", "user-adm", "admin");
  addMember(fx, "house-home", "user-view", "viewer", "2026-07-04T00:00:00.000Z");
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const adm = await fx.cookieFor("user-adm");
  const page = await get(fx, P(JULY), adm);
  const body = completeBody(page.text);
  ok(Boolean(completeFormOf(page.text)), "K 관리자 화면에 완료 폼");
  for (const [label, uid] of [["구성원", "user-wifi"], ["조회 전용", "user-view"]]) {
    const r = await traced(async () => send(fx, COMPLETE_POST, body, await fx.cookieFor(uid)));
    ok(locTail(r.location) === "err=treasurer_complete_manage" && !historyWrites(r.calls).length && !claims(r.calls).length && historyText(fx) === null, `K ${label} 의 완료 = 거절·쓰지 않음 (${locTail(r.location)})`);
  }
  const foreign = await traced(() => send(fx, COMPLETE_POST, body, adm, { origin: "https://evil.example", site: "cross-site" }));
  ok(foreign.status === 403 && !historyWrites(foreign.calls).length && historyText(fx) === null, `K 다른 사이트에서 보낸 완료 = 403·쓰지 않음 (${foreign.status})`);
  const anon = await send(fx, COMPLETE_POST, body, "");
  ok(anon.status === 303 && anon.location === "/my" && historyText(fx) === null, `K 세션 없음 = 로그인으로 (${anon.location})`);
  const admRow = memberRow(fx, "user-adm");
  const demoted = await atClaim(() => { admRow.role = "member"; }, () => traced(() => send(fx, COMPLETE_POST, body, adm)));
  ok(demoted.claimed && locTail(demoted.location) === "err=treasurer_complete_manage" && !historyWrites(demoted.calls).length && historyText(fx) === null, `K 잠금을 얻는 때 관리자 → 구성원 = 거절·쓰지 않음 (${demoted.location})`);
  admRow.role = "admin";
  const offInLock = await atClaim(() => setRow(fx, SWITCH("house-home"), OFF_ROW), () => traced(() => send(fx, COMPLETE_POST, body, adm)));
  ok(offInLock.claimed && offInLock.location === S(JULY) && !historyWrites(offInLock.calls).length && historyText(fx) === null, `K 잠금을 얻는 때 스위치가 꺼지면 쓰지 않고 정산 화면으로 (${offInLock.location})`);
  const offBefore = await traced(() => send(fx, COMPLETE_POST, body, adm));
  ok(offBefore.location === S(JULY) && !claims(offBefore.calls).length && !offBefore.calls.some((c) => c.table === "transactions") && historyText(fx) === null, `K 꺼진 가계부의 완료 = 기록·잠금 없이 정산 화면으로 (${offBefore.location})`);
  setRow(fx, SWITCH("house-home"), ON_ROW());
  let armed = false;
  const stateFail = await atClaim(() => { armed = true; }, () => failing(({ table, method, search }) => armed && table === "accountbook_settings" && method === "GET" && search.includes("treasurer_v229157:house-home"), () => traced(() => send(fx, COMPLETE_POST, body, adm))));
  ok(locTail(stateFail.location) === "err=treasurer_complete_failed" && historyText(fx) === null, `K 스위치를 못 읽음(잠금 안 strict) = 쓰지 않음 (${stateFail.location})`);
  const fine = await traced(() => send(fx, COMPLETE_POST, body, adm));
  ok(locTail(fine.location) === "msg=treasurer_complete_saved" && historyOf(fx).length === 1 && historyOf(fx)[0].completed_by === "user-adm", `K 관리자 그대로면 저장한다(장면 대조) (${locTail(fine.location)})`);
})));

await section("K 지문 대조(바뀜)·고른 값 오류", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const open = async (q = JULY) => { const page = await get(fx, P(q), fx.cookie); return { page, body: completeBody(page.text) }; };
  const refused = async (label, mutate, expected = "err=treasurer_complete_changed", q = JULY) => {
    const { page, body } = await open(q);
    const undo = mutate(body, page);
    const r = await atClaim(() => {}, () => traced(() => send(fx, COMPLETE_POST, body, fx.cookie)));
    ok(locTail(r.location) === expected && !historyWrites(r.calls).length && historyText(fx) === null, `K ${label} = ${expected} (${locTail(r.location)})`);
    undo?.();
    return r;
  };
  // 화면을 연 뒤 그 달에 기록이 더해짐
  const added = await refused("기록이 더해짐", () => { const id = addTx(fx, "house-home", "user-bin", "2026-07-20", 5000, "뒤에 넣음"); return () => { fx.db.transactions = fx.db.transactions.filter((row) => row.id !== id); }; });
  ok(added.location.includes("set=1") && added.location.includes("p=user-bin"), "K 바뀜 = 보낸 계산 주소로 돌아간다");
  const addedAgain = addTx(fx, "house-home", "user-bin", "2026-07-20", 5000, "뒤에 넣음", { id: "tx-v229158-late" });
  const shown = await get(fx, added.location, fx.cookie);
  ok(errorOf(shown.text) === EXPECTED_158.complete_changed && kpiOf(shown.text, "나눌 지출") === "253,600원" && Boolean(completeFormOf(shown.text)), `K 바뀜 화면 = 문장 + 지금 기록으로 다시 계산한 금액 + 새 완료 폼 (‘${errorOf(shown.text)}’ ${kpiOf(shown.text, "나눌 지출")})`);
  fx.db.transactions = fx.db.transactions.filter((row) => row.id !== addedAgain);
  // 넣은 기록의 금액이 바뀜(잠금을 얻는 때)
  {
    const { body } = await open();
    const row = fx.db.transactions.find((r) => r.id === "tx-expense-2");
    const r = await atClaim(() => { row.amount = 72001; }, () => traced(() => send(fx, COMPLETE_POST, body, fx.cookie)));
    ok(r.claimed && locTail(r.location) === "err=treasurer_complete_changed" && historyText(fx) === null, `K 잠금을 얻는 때 넣은 기록의 금액이 바뀜 = 바뀜 (${locTail(r.location)})`);
    row.amount = 72000;
  }
  // 지출자가 바뀜(같은 합계)
  {
    const { body } = await open();
    const row = fx.db.transactions.find((r) => r.id === "tx-expense-3");
    const r = await atClaim(() => { row.user_id = "user-wifi"; }, () => traced(() => send(fx, COMPLETE_POST, body, fx.cookie)));
    ok(locTail(r.location) === "err=treasurer_complete_changed" && historyText(fx) === null, `K 잠금을 얻는 때 지출자가 바뀜(합계 같음) = 바뀜 (${locTail(r.location)})`);
    row.user_id = "user-bin";
  }
  // 행사: 뺀 기록이 늘어남(계산에 넣은 기록·후보는 그대로) — 뺀 기록이 지문에 든다
  const a = addTx(fx, "house-home", "user-bin", "2026-10-03", 30000, "숙소");
  const b = addTx(fx, "house-home", "user-wifi", "2026-10-03", 12000, "장보기");
  const c = addTx(fx, "house-home", "user-bin", "2026-10-03", 4000, "개인");
  const ev = `household_id=house-home&month=2026-10&unit=event&start=2026-10-03&end=2026-10-03&event=${encodeURIComponent("가을 MT")}&set=1&basis=equal&p=user-bin&p=user-wifi&e=${a}&e=${b}`;
  {
    const { page, body } = await open(ev);
    ok(kpiOf(page.text, "나눌 지출") === "42,000원" && !fieldsOf(completeFormOf(page.text)).getAll("e").includes(c), "K 행사 화면 = 42,000원(개인 4,000 뺌)");
    let lateId = "";
    const r = await atClaim(() => { lateId = addTx(fx, "house-home", "user-bin", "2026-10-03", 7000, "늦게 넣은 개인"); }, () => traced(() => send(fx, COMPLETE_POST, body, fx.cookie)));
    ok(r.claimed && locTail(r.location) === "err=treasurer_complete_changed" && historyText(fx) === null, `K 잠금을 얻는 때 행사 범위에 고르지 않은 기록이 늘어남 = 바뀜(뺀 기록이 지문에 든다) (${locTail(r.location)})`);
    fx.db.transactions = fx.db.transactions.filter((row) => row.id !== lateId);
    // 바뀐 것이 없으면 행사도 저장한다 — 항목 = 행사 이름·기간·뺀 기록·넣은 기록 수(Aside 8걸음의 꼴: 4,000원 하나를 빼고 42,000원).
    const savedEvent = await send(fx, COMPLETE_POST, body, fx.cookie);
    const ev1 = historyOf(fx)[0] || {};
    ok(locTail(savedEvent.location) === "msg=treasurer_complete_saved" && historyOf(fx).length === 1, `K 행사 완료 = 저장 (${locTail(savedEvent.location)})`);
    same([ev1.unit, ev1.period, ev1.event_name, ev1.row_count, ev1.total_expense, ev1.participant_count, ev1.conditions?.excluded_rows, ev1.conditions?.participants], ["event", { start: "2026-10-03", end: "2026-10-03" }, "가을 MT", 2, 42000, 2, [c], ["user-bin", "user-wifi"]], "K 행사 항목 = 단위·기간·이름·넣은 기록 2건·42,000원·뺀 기록 id·참여자");
    same(ev1.transfers, [{ from: "WIFI♥", to: "Bin", amount: 9000 }], "K 행사 송금 = WIFI♥ → Bin 9,000원(30,000 − 21,000)");
    const evSettle = await get(fx, S("household_id=house-home&month=2026-10"), fx.cookie);
    same(settleRowsOf(evSettle.text).map((row) => `${row[1]}|${row[2]}|${row[3]}`), ["가을 MT · 10/03|총무 정산|42,000원"], "K 지금 정산 이력 표 = ‘가을 MT · 10/03’·총무 정산");
    setRow(fx, HISTORY("house-home"), null);
  }
  // 후보의 역할이 바뀜(구성원 → 조회 전용 — 계산은 같다)
  {
    const { body } = await open();
    const wifi = memberRow(fx, "user-wifi");
    const r = await atClaim(() => { wifi.role = "viewer"; }, () => traced(() => send(fx, COMPLETE_POST, body, fx.cookie)));
    ok(locTail(r.location) === "err=treasurer_complete_changed" && historyText(fx) === null, `K 잠금을 얻는 때 후보의 역할이 바뀜 = 바뀜 (${locTail(r.location)})`);
    wifi.role = "member";
  }
  // 구성원이 들어옴(명단 지문 cv 가 다름)
  {
    const { body } = await open();
    addUser(fx, "user-late", "늦게옴");
    const r = await atClaim(() => addMember(fx, "house-home", "user-late", "member", "2026-11-20T02:00:00.000Z"), () => traced(() => send(fx, COMPLETE_POST, body, fx.cookie)));
    ok(locTail(r.location) === "err=treasurer_complete_changed" && historyText(fx) === null, `K 잠금을 얻는 때 구성원이 들어옴 = 바뀜 (${locTail(r.location)})`);
    fx.db.household_members = fx.db.household_members.filter((row) => row.user_id !== "user-late");
  }
  // 고른 참여자가 후보에서 빠짐(나감) = 바뀜
  {
    addUser(fx, "user-k-left", "나갈사람");
    addMember(fx, "house-home", "user-k-left", "member", "2026-07-05T00:00:00.000Z");
    const { body } = await open();
    ok(body.getAll("p").includes("user-k-left"), "K 나갈 사람이 고른 참여자에 있다");
    const r = await atClaim(() => { fx.db.household_members = fx.db.household_members.filter((row) => row.user_id !== "user-k-left"); }, () => traced(() => send(fx, COMPLETE_POST, body, fx.cookie)));
    ok(locTail(r.location) === "err=treasurer_complete_changed" && historyText(fx) === null, `K 잠금을 얻는 때 고른 참여자가 나감 = 바뀜 (${locTail(r.location)})`);
  }
  // 지문 꼴·값
  await refused("미리 본 지문 한 자리 다름", (body) => { const d = body.get("preview_digest"); body.set("preview_digest", `${d.slice(0, 31)}${d[31] === "0" ? "1" : "0"}`); });
  await refused("미리 본 지문 꼴 틀림", (body) => { body.set("preview_digest", "xyz"); }, "err=treasurer_complete_invalid");
  await refused("미리 본 지문 두 번", (body) => { body.append("preview_digest", body.get("preview_digest")); }, "err=treasurer_complete_invalid");
  await refused("미리 본 지문 없음", (body) => { body.delete("preview_digest"); }, "err=treasurer_complete_invalid");
  // 폼에 실은 가계부 값이 둘 이상·고른 값이 아닌 폼·hold·reset
  await refused("가계부 값 두 번", (body) => { body.append("household_id", "house-home"); }, "err=treasurer_complete_invalid");
  await refused("set 없음", (body) => { body.delete("set"); }, "err=treasurer_complete_invalid");
  await refused("hold=1", (body) => { body.set("hold", "1"); }, "err=treasurer_complete_invalid");
  await refused("reset=1", (body) => { body.set("reset", "1"); }, "err=treasurer_complete_invalid");
  await refused("몫 꼴 틀림", (body) => { body.set("basis", "share"); body.set("w_user-bin", "1.25"); }, "err=treasurer_complete_invalid");
  await refused("후보가 아닌 id", (body) => { body.append("p", "user-nobody"); }, "err=treasurer_complete_changed");
  await refused("메모 두 번", (body) => { body.append("note", "또"); }, "err=treasurer_complete_invalid");
  // 다른 가계부 id(같은 소유자) — 그 가계부는 꺼져 있다 = 그 정산 화면으로(쓰지 않음)
  {
    const { body } = await open();
    body.set("household_id", "house-trip");
    const r = await traced(() => send(fx, COMPLETE_POST, body, fx.cookie));
    ok(r.location === "/settlement-summary?household_id=house-trip&month=2026-07" && !historyWrites(r.calls, "house-trip").length && historyText(fx, "house-trip") === null && historyText(fx) === null, `K 다른 가계부(꺼짐) = 그 정산 화면으로·쓰지 않음 (${r.location})`);
    setRow(fx, SWITCH("house-trip"), ON_ROW());
    const r2 = await traced(() => send(fx, COMPLETE_POST, body, fx.cookie));
    ok(locTail(r2.location) === "err=treasurer_complete_changed" && historyText(fx, "house-trip") === null && historyText(fx) === null, `K 다른 가계부(켬)에 이 가계부의 조건 = 지문이 달라 쓰지 않음 (${locTail(r2.location)})`);
  }
  const fine = await send(fx, COMPLETE_POST, (await open()).body, fx.cookie);
  ok(locTail(fine.location) === "msg=treasurer_complete_saved" && historyOf(fx).length === 1, "K 바뀐 것이 없으면 저장한다(장면 대조)");
})));

await section("K 32 KB 상한·31번째 저장의 표식·바쁨·실패", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const period = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  const former = (n, stem, nick) => {
    fx.db.transactions = fx.db.transactions.filter((row) => !(row.household_id === "house-home" && row.transaction_date.startsWith("2026-10")));
    for (let i = 0; i < n; i += 1) {
      const id = `${stem}-${String(i).padStart(4, "0")}`;
      fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname: nick(i), created_at: "2026-01-01T00:00:00.000Z" });
      addTx(fx, "house-home", id, "2026-10-05", 1000, "나간 사람 지출");
    }
    addTx(fx, "house-home", "user-bin", "2026-10-06", 50000, "숙소");
  };
  const query = `${period}&set=1&basis=equal&p=user-bin&p=user-wifi`;
  // 장면 대조: 짧은 이름 120명 = 저장된다
  former(120, "k32s", (i) => `짧${i}`);
  const shortPage = await get(fx, P(query), fx.cookie);
  ok(Boolean(completeFormOf(shortPage.text)) && transferRows(shortPage.text).length > 100, `K 짧은 이름 120명 = 완료 폼 (송금 ${transferRows(shortPage.text).length}줄)`);
  const shortSave = await traced(() => send(fx, COMPLETE_POST, completeBody(shortPage.text), fx.cookie));
  dbCalls["완료(나간 지출자 120명)"] = shortSave.calls.length;
  const shortBytes = Buffer.byteLength(JSON.stringify(historyOf(fx)[0] || {}), "utf8");
  ok(locTail(shortSave.location) === "msg=treasurer_complete_saved" && shortBytes < 32768, `K 짧은 이름 = 저장 (${shortBytes} 바이트, 호출 ${shortSave.calls.length})`);
  setRow(fx, HISTORY("house-home"), null);
  // 긴 이름 120명 = 항목이 32 KB 를 넘어 저장하지 않는다
  former(120, "k32l", (i) => `${"길".repeat(30)}${i}`);
  const longPage = await get(fx, P(query), fx.cookie);
  ok(Boolean(completeFormOf(longPage.text)), "K 긴 이름 120명도 금액은 보이고 완료 폼이 있다");
  const longSave = await traced(() => send(fx, COMPLETE_POST, completeBody(longPage.text), fx.cookie));
  ok(locTail(longSave.location) === "err=treasurer_complete_too_large" && !historyWrites(longSave.calls).length && historyText(fx) === null, `K 항목 32 KB 넘음 = 거절·쓰지 않음 (${locTail(longSave.location)})`);
  // 직접 견줘 보기: 같은 계산의 항목 크기가 정말 32 KB 를 넘는다(거절 까닭이 크기다).
  const tooBig = T.treasurerHistoryEntryV229158({ ask: { unit: "period", start: "2026-10-01", end: "2026-10-31" }, model: { basis: "equal", people: Array.from({ length: 122 }, (_, i) => ({ user_id: `k32l-${String(i).padStart(4, "0")}`, paid: 1000, share: 0, balance: 1000, rule: "absent", tenths: null })), transfers: Array.from({ length: 120 }, (_, i) => ({ from: "user-bin", to: `k32l-${String(i).padStart(4, "0")}`, amount: 1000 })) }, nameOf: (id) => `${"길".repeat(30)}${id}(나간 구성원)`, digest: "a".repeat(32) });
  ok(Buffer.byteLength(JSON.stringify(tooBig), "utf8") > 32768, `K 그 항목은 32 KB 넘음 (${Buffer.byteLength(JSON.stringify(tooBig), "utf8")} 바이트)`);
  fx.db.transactions = fx.db.transactions.filter((row) => !(row.household_id === "house-home" && row.transaction_date.startsWith("2026-10")));
  // 31번째 저장: 잘려 나가는 가장 오래된 항목이 총무 항목이면 표식 없이 빠진다
  const page = await get(fx, P(JULY), fx.cookie);
  const months = Array.from({ length: 29 }, (_, i) => `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
  setRow(fx, HISTORY("house-home"), [treasurerEntry("t-oldest", { at: "2024-01-01T00:00:00.000Z" }), ...months.map((m) => monthEntry(m))]);
  const s1 = await send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie);
  const h1 = historyOf(fx);
  ok(locTail(s1.location) === "msg=treasurer_complete_saved" && h1.length === 30 && !h1.some((item) => item.kind === "settlement_month_completed") && !h1.some((item) => item.id === "t-oldest") && h1[29].kind === "treasurer_v229157", `K 31번째 저장: 가장 오래된 총무 항목은 표식 없이 빠진다 (${h1.length}건)`);
  // 가장 오래된 항목이 달 항목이면 그 달의 완료 표식이 남는다
  setRow(fx, HISTORY("house-home"), [monthEntry("2023-12"), treasurerEntry("t-mid", { at: "2024-02-01T00:00:00.000Z" }), ...months.slice(0, 28).map((m) => monthEntry(m))]);
  const s2 = await send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie);
  const h2 = historyOf(fx);
  ok(locTail(s2.location) === "msg=treasurer_complete_saved" && h2.length === 31 && h2[0].kind === "settlement_month_completed" && h2[0].month === "2023-12" && h2.filter((item) => item.kind === "settlement_month_completed").length === 1 && h2.some((item) => item.id === "t-mid"), `K 31번째 저장: 밀려난 달 정산은 표식으로 남는다(달 항목만) (${JSON.stringify(h2[0])})`);
  // 잠금 바쁨
  setRow(fx, HISTORY("house-home"), null);
  holdLock(fx);
  const busy = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text, { note: "비밀메모-바쁨" }), fx.cookie));
  ok(locTail(busy.location) === "err=treasurer_complete_busy" && historyText(fx) === null, `K 잠금 바쁨 = 쓰지 않음 (${locTail(busy.location)})`);
  eq(errorOf((await get(fx, busy.location, fx.cookie)).text), EXPECTED_158.complete_busy, "K 잠금 바쁨 문장");
  ok(busy.events.some((event) => event.kind === "treasurer_complete_failed" && event.path === COMPLETE_POST && event.method === "POST") && !busy.events.some((event) => JSON.stringify(event).includes("비밀메모")), `K 바쁨도 운영 사건(메모 글 없음) (${JSON.stringify(busy.events)})`);
  freeLock(fx);
  // 저장 실패 — Codex 처음 검토 P2-3 부터 저장소가 503(보낸 뒤 결과를 모름)이면 ‘결과 모름’, 4xx(분명한 거절)면 ‘저장하지 못함’ 이다.
  fx.db.__fail_next_settings_write = true;
  const failed = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text, { note: "비밀메모-실패" }), fx.cookie));
  ok(locTail(failed.location) === "err=treasurer_complete_uncertain" && historyText(fx) === null, `K 저장 503 = 결과 모름 알림(픽스처는 반영 전 실패라 이력 없음) (${locTail(failed.location)})`);
  // Codex 재검토 P1: 결과 모름이면 잠금을 풀지 않고 시한(90초)에 맡긴다 — 풀기 호출 0·잠금 남음·운영 사건 settings_rmw_lease_kept.
  ok(!releases(failed.calls).length && lockKept(fx) && keptEvents(failed.events).length === 1 && keptEvents(failed.events)[0].detail.startsWith(`${LOCK_KEY}:until `), `K 저장 503(결과 모름) = 잠금을 풀지 않고 시한에 맡긴다 (풀기 ${releases(failed.calls).length})`);
  eq(errorOf((await get(fx, failed.location, fx.cookie)).text), "처리 결과를 확인하지 못했어요. 이력을 먼저 확인해 주세요.", "K 결과 모름 문장");
  const event = failed.events.find((e) => e.kind === "treasurer_complete_failed");
  ok(event && event.severity === "warn" && event.path === COMPLETE_POST && !JSON.stringify(failed.events).includes("비밀메모") && !JSON.stringify(failed.events).includes("user-bin"), `K 운영 사건 treasurer_complete_failed(detail 만 — 메모·사용자 없음) (${JSON.stringify(event)})`);
  const whileKept = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
  ok(locTail(whileKept.location) === "err=treasurer_complete_busy" && !historyWrites(whileKept.calls).length && historyText(fx) === null, `K 시한 안의 같은 완료 = 바쁨·쓰기 0 (${locTail(whileKept.location)})`);
  expireLock(fx);
  const refusedWrite = await failingWith(400, ({ table, method, body, search }) => table === "accountbook_settings" && method !== "GET" && (body.includes("settlement_history:house-home") || search.includes("settlement_history:house-home")), () => traced(() => send(fx, COMPLETE_POST, completeBody(page.text, { note: "비밀메모-거절" }), fx.cookie)));
  ok(locTail(refusedWrite.location) === "err=treasurer_complete_failed" && historyText(fx) === null && historyWrites(refusedWrite.calls).length === 1, `K 저장 4xx = 저장하지 못함 알림 (${locTail(refusedWrite.location)})`);
  ok(releases(refusedWrite.calls).length === 1 && lockFree(fx) && !keptEvents(refusedWrite.events).length, `K 분명히 거절된 저장(4xx) 뒤에는 잠금을 지금처럼 푼다 (풀기 ${releases(refusedWrite.calls).length})`);
  // 이력 줄 꼴이 틀림 = 덮어쓰지 않는다
  setRow(fx, HISTORY("house-home"), "{망가진 줄");
  const broken = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
  ok(locTail(broken.location) === "err=treasurer_complete_failed" && historyText(fx) === "{망가진 줄" && !historyWrites(broken.calls).length, `K 이력 줄 꼴 틀림 = 덮어쓰지 않음 (${locTail(broken.location)})`);
  const brokenPage = await get(fx, P(JULY), fx.cookie);
  ok(!completeFormOf(brokenPage.text) && historyCardOf(brokenPage.text).includes(M158.history_unreadable), "K 꼴 틀린 이력 = 화면도 완료 폼을 숨기고 알린다");
})));

await section("K DB 호출 수(최악 — 기록 1,000건·참여자 50·나간 지출자 101명 / 후보 200)", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const period = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  const fill = (formerCount, stem) => {
    fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
    const ids = [];
    for (let i = 0; i < formerCount; i += 1) {
      const id = `${stem}-${String(i).padStart(4, "0")}`;
      fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname: `나간이${i}`, created_at: "2026-01-01T00:00:00.000Z" });
      ids.push(id);
    }
    for (let i = 0; i < 1000; i += 1) addTx(fx, "house-home", i < formerCount ? ids[i] : (i % 2 ? "user-bin" : "user-wifi"), `2026-10-${String(1 + (i % 28)).padStart(2, "0")}`, 1000 + (i % 3), "지출");
    return ids;
  };
  // 나간 지출자 101명(이름 조회 두 번) — 저장되는 가장 큰 꼴
  const ids = fill(101, "w158a");
  const pick = ["user-bin", "user-wifi", ...ids.slice(0, 48)];
  const page = await traced(() => get(fx, P(`${period}&set=1&basis=equal&${pick.map((id) => `p=${id}`).join("&")}`), fx.cookie));
  dbCalls["화면(기록 1,000·참여자 50·나간 지출자 101)"] = page.calls.length;
  ok(page.status === 200 && Boolean(completeFormOf(page.text)) && page.calls.length <= 50, `K 큰 화면 = 완료 폼, 호출 ${page.calls.length} ≤ 50`);
  const saved = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
  dbCalls["완료(기록 1,000·참여자 50·나간 지출자 101)"] = saved.calls.length;
  const bytes = Buffer.byteLength(JSON.stringify(historyOf(fx)[0] || {}), "utf8");
  ok(locTail(saved.location) === "msg=treasurer_complete_saved" && saved.calls.length <= 50 && bytes <= 32768, `K 큰 완료 = 저장, 호출 ${saved.calls.length} ≤ 50 (${bytes} 바이트)`);
  const entryId = historyOf(fx)[0]?.id;
  const after = await get(fx, saved.location, fx.cookie);
  const cancel = await traced(() => send(fx, HISTORY_POST, actBody(after.text, entryId), fx.cookie));
  dbCalls["취소"] = cancel.calls.length;
  const afterCancel = await get(fx, cancel.location, fx.cookie);
  const del = await traced(() => send(fx, HISTORY_POST, actBody(afterCancel.text, entryId), fx.cookie));
  dbCalls["지우기"] = del.calls.length;
  ok(locTail(cancel.location) === "msg=treasurer_history_cancelled" && locTail(del.location) === "msg=treasurer_history_deleted" && cancel.calls.length <= 20 && del.calls.length <= 20, `K 취소·지우기 호출 ${cancel.calls.length}·${del.calls.length} ≤ 20`);
  // 후보 200(나간 지출자 198명) — 사람별 줄이 200줄이라 항목이 32 KB 를 넘어 저장하지 않는다(설계 2.5). 호출은 몫 안.
  const wide = fill(198, "w158b");
  const widePage = await traced(() => get(fx, P(`${period}&set=1&basis=equal&${["user-bin", "user-wifi", ...wide.slice(0, 48)].map((id) => `p=${id}`).join("&")}`), fx.cookie));
  dbCalls["화면(후보 200)"] = widePage.calls.length;
  const wideSave = await traced(() => send(fx, COMPLETE_POST, completeBody(widePage.text), fx.cookie));
  dbCalls["완료(후보 200 — 32 KB 넘어 거절)"] = wideSave.calls.length;
  ok(Boolean(completeFormOf(widePage.text)) && widePage.calls.length <= 50 && locTail(wideSave.location) === "err=treasurer_complete_too_large" && !historyWrites(wideSave.calls).length && wideSave.calls.length <= 50, `K 후보 200 = 화면 ${widePage.calls.length}·완료 ${wideSave.calls.length} 호출, 32 KB 넘어 거절 (${locTail(wideSave.location)})`);
})));

await section("K DB 호출 몫의 끝(이름을 하나씩 찾는 id)", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const period = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  // 점이 든 id 는 묶어 찾지 못해 한 사람에 한 호출이다. 완료는 잠금 밖 확인 3 + 잠금 잡기·가계부 확인 2 + 잠금 안 읽기 6 + 이름 조회 + 쓰기·잠금 풀기 2번이
  // 몫(50) 안이어야 한다 — 37명 = 50(저장), 38명 = 51(거절). Codex 처음 검토 P2-2 부터 화면 GET 이 같은 식으로 미리 세어 38~42명이면 폼 대신 까닭 한 줄을
  // 보인다(금액은 그대로 — 화면 GET 자체는 8 + 이름 조회라 42명까지 그린다, 43명부터는 범위를 줄이라는 안내). 38명의 POST 는 몫을 60 으로 올린 요청에서
  // 그린 폼으로 보낸다(몫 50 인 완료 POST 가 예전처럼 거절하는지).
  const MSG_BUDGET = "이 범위는 한 번에 완료할 수 없어요. 기간을 줄여 다시 계산해 주세요.";
  const reasonOf = (html) => (completeCardOf(html).match(/<p class="tsMuted">([^<]*)<\/p>/) || [])[1] || "";
  const prepare = (n) => {
    fx.db.transactions = fx.db.transactions.filter((row) => !row.transaction_date.startsWith("2026-10"));
    setRow(fx, HISTORY("house-home"), null);
    for (let i = 0; i < n; i += 1) {
      const id = `dot.${n}.${i}`;
      if (!fx.db.users.some((user) => user.id === id)) fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname: `점${n}-${i}`, created_at: "2026-01-01T00:00:00.000Z" });
      addTx(fx, "house-home", id, "2026-10-05", 1000, "점 지출");
    }
    addTx(fx, "house-home", "user-bin", "2026-10-06", 50000, "숙소");
  };
  const query = `${period}&set=1&basis=equal&p=user-bin&p=user-wifi`;
  for (const n of [37, 38, 42]) {
    prepare(n);
    const page = await traced(() => get(fx, P(query), fx.cookie));
    dbCalls[`화면(하나씩 찾는 id ${n}명)`] = page.calls.length;
    if (n === 37) ok(page.status === 200 && Boolean(completeFormOf(page.text)) && !completeCardOf(page.text).includes(MSG_BUDGET), `K 하나씩 찾는 id 37명 = 화면에 완료 폼(까닭 줄 없음) (화면 ${page.calls.length} 호출)`);
    else ok(page.status === 200 && !completeFormOf(page.text) && reasonOf(page.text) === MSG_BUDGET && kpiOf(page.text, "나눌 지출") === `${(n * 1000 + 50000).toLocaleString("en-US")}원` && transferRows(page.text).length > 0, `K 하나씩 찾는 id ${n}명 = 금액·송금은 보이고 완료 폼 대신 ‘${MSG_BUDGET}’ (‘${reasonOf(page.text)}’, 화면 ${page.calls.length} 호출)`);
  }
  // Codex 재검토 P2-d: 화면 GET 에서만 생긴 조회 재시도(스위치 읽기 한 번)는 다음 완료 POST 의 예상 비용에 섞이지 않는다 — 예상 비용은 정해진 식이다(예전:
  // 그 화면이 실제로 쓴 수로 재어 46 호출이면 폼이 사라졌는데, 같은 폼의 완료는 50 호출로 저장됐다).
  prepare(37);
  const retried = await throwingOnce(({ table, method, search }) => table === "accountbook_settings" && method === "GET" && search.includes("treasurer_v229157:house-home"), () => traced(() => get(fx, P(query), fx.cookie)));
  ok(retried.thrown && retried.calls.length === 46 && Boolean(completeFormOf(retried.text)) && !completeCardOf(retried.text).includes(MSG_BUDGET), `K 37명 화면의 스위치 읽기를 한 번 다시 보냄(46 호출) = 그래도 완료 폼 (${retried.calls.length} 호출)`);
  const afterRetry = await traced(() => send(fx, COMPLETE_POST, completeBody(retried.text), fx.cookie));
  ok(locTail(afterRetry.location) === "msg=treasurer_complete_saved" && afterRetry.calls.length === 50 && historyWrites(afterRetry.calls).length === 1, `K 그 폼의 완료 = 50 호출로 저장 (${locTail(afterRetry.location)}, ${afterRetry.calls.length} 호출)`);
  prepare(43);
  const tooMany = await get(fx, P(query), fx.cookie);
  ok(tooMany.status === 200 && !completeFormOf(tooMany.text) && !kpiOf(tooMany.text, "나눌 지출"), "K 하나씩 찾는 id 43명 = 화면도 범위를 줄이라는 안내(장면 대조 — 157 그대로)");
  for (const [n, expected] of [[38, "err=treasurer_complete_unavailable"], [37, "msg=treasurer_complete_saved"]]) {
    prepare(n);
    if (n === 38) fx.env.DB_CALL_BUDGET = "60";
    const page = await get(fx, P(query), fx.cookie);
    delete fx.env.DB_CALL_BUDGET;
    const r = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
    dbCalls[`완료(하나씩 찾는 id ${n}명)`] = r.calls.length;
    ok(Boolean(completeFormOf(page.text)) && locTail(r.location) === expected && r.calls.length <= 50 && historyWrites(r.calls).length === (expected.startsWith("msg=") ? 1 : 0), `K 하나씩 찾는 id ${n}명 = ${expected} (${locTail(r.location)}, 완료 ${r.calls.length} 호출)`);
    ok(releases(r.calls).length === 1 && lockFree(fx), `K 하나씩 찾는 id ${n}명 = 잠금을 한 번 풀고 잠금이 남지 않는다`);
  }
})));

// ── L 환불 ──────────────────────────────────────────────────────────────────────────
await section("L 총무 항목은 달을 잠그지 않는다(환불 플래그 켬)", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  const july = treasurerEntry("t-july", { unit: "month", start: "2026-07-01", end: "2026-07-31" });
  eq(R.settlementMonthCompleted([july], "2026-07"), false, "L settlementMonthCompleted(총무 항목만) = 거짓");
  eq(R.settlementMonthCompleted([monthEntry("2026-07")], "2026-07"), true, "L settlementMonthCompleted(달 항목) = 참(장면 대조)");
  fx.env.REFUND_LINKS_ENABLED = "1";
  setRow(fx, SWITCH("house-home"), ON_ROW());
  fx.db.transactions.push({ id: "tx-v229158-refund", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-15", type: "income", amount: 8000, category: "환급", memo: "환불", payment_method: "카드", source: "web", raw_text: "환불", created_at: "2026-07-15T01:00:00.000Z" });
  const preview = (cookie = fx.cookie) => get(fx, `/my/settlement/refund-preview?${JULY}`, cookie);
  const LOCK = "정산을 완료한 달이라 연결을 바꿀 수 없어요.";
  setRow(fx, HISTORY("house-home"), [july]);
  const p1 = await preview();
  const s1 = await get(fx, S(JULY), fx.cookie);
  ok(p1.status === 200 && !s1.text.includes(LOCK) && s1.text.includes("refund-links"), `L 총무 항목만 = 미리보기 ${p1.status}(409 아님)·정산 화면 환불 칸에 잠금 문장 없음`);
  setRow(fx, HISTORY("house-home"), [monthEntry("2026-07")]);
  const p2 = await preview();
  const s2 = await get(fx, S(JULY), fx.cookie);
  ok(p2.status === 409 && s2.text.includes(LOCK), `L 달 항목 = 미리보기 409·잠금 문장(장면 대조) (${p2.status})`);
  // 실제 완료 길로 7월 총무 정산을 완료해도 같다.
  setRow(fx, HISTORY("house-home"), null);
  const page = await get(fx, P(JULY), fx.cookie);
  ok(notesOf(page.text).includes("환불 연결은 총무 정산 계산에 들어가지 않아요."), "L 플래그 켠 총무 화면 = 환불 알림(157 그대로)");
  const saved = await send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie);
  ok(locTail(saved.location) === "msg=treasurer_complete_saved", `L 플래그 켜고 완료 = 저장 (${locTail(saved.location)})`);
  const p3 = await preview();
  const s3 = await get(fx, S(JULY), fx.cookie);
  ok(p3.status === 200 && !s3.text.includes(LOCK) && settleRowsOf(s3.text).some((row) => row[2] === "총무 정산"), `L 총무 완료 뒤에도 그 달은 잠기지 않는다 (${p3.status})`);
  eq(R.settlementMonthCompleted(historyOf(fx), "2026-07"), false, "L 저장된 총무 항목으로도 settlementMonthCompleted 거짓");
  // 지금 정산의 5분 중복 판정(달 항목만 본다)은 총무 항목에 걸리지 않는다 — 정산 화면의 완료 폼이 그대로다.
  ok(s3.text.includes('action="/my/settlement/save"'), "L 지금 정산 완료 폼은 그대로 있다");
  delete fx.env.REFUND_LINKS_ENABLED;
})));

// ── M 취소·지우기 ───────────────────────────────────────────────────────────────────
await section("M 취소·지우기 — 총무 항목만·상태·달 항목 거절", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  addUser(fx, "user-view", "보기만");
  addMember(fx, "house-home", "user-view", "viewer", "2026-07-04T00:00:00.000Z");
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const month = monthEntry("2026-06");
  const other = treasurerEntry("t-other", { name: "다른 행사", at: "2026-08-05T03:00:00.000Z" });
  setRow(fx, HISTORY("house-home"), [month, other]);
  const page = await get(fx, P(JULY), fx.cookie);
  const saved = await send(fx, COMPLETE_POST, completeBody(page.text, { note: "7월" }), fx.cookie);
  const mine = historyOf(fx).find((item) => item.kind === "treasurer_v229157" && item.id !== "t-other");
  ok(locTail(saved.location) === "msg=treasurer_complete_saved" && mine, "M 완료 하나를 더 저장했다");
  const view = await get(fx, saved.location, fx.cookie);
  same(historyRowsOf(view.text).map((row) => `${row.name}|${row.state}|${row.act}`), ["2026-07|완료|cancel", "다른 행사 (07/04~07/06)|완료|cancel"], "M 총무 이력 = 총무 항목만(최근 순, 달 정산 없음)");
  ok(!actFormOf(view.text, month.id), "M 달 항목에는 단추가 없다");
  const memberView = await get(fx, saved.location, await fx.cookieFor("user-wifi"));
  ok(historyRowsOf(memberView.text).length === 2 && !historyCardOf(memberView.text).includes("tsHistoryAct") && !historyCardOf(memberView.text).includes("<th>바꾸기</th>"), "M 구성원에게는 이력만(단추·바꾸기 칸 없음)");
  const before = historyText(fx);
  const mineBefore = JSON.stringify(mine);
  // 확인 체크
  const noCheck = await traced(() => send(fx, HISTORY_POST, actBody(view.text, mine.id, { confirmed: false }), fx.cookie));
  ok(locTail(noCheck.location) === "err=treasurer_history_confirm" && historyText(fx) === before && !claims(noCheck.calls).length, `M 확인 체크 없음 = 바꾸지 않음 (${locTail(noCheck.location)})`);
  // 완료 항목 지우기 = 거절(먼저 취소)
  const delCompleted = (() => { const f = actBody(view.text, mine.id); f.set("action", "delete"); return f; })();
  const r1 = await send(fx, HISTORY_POST, delCompleted, fx.cookie);
  ok(locTail(r1.location) === "err=treasurer_history_delete_state" && historyText(fx) === before, `M 완료 상태 지우기 = 거절 (${locTail(r1.location)})`);
  // 역할·출처
  for (const [label, uid] of [["구성원", "user-wifi"], ["조회 전용", "user-view"]]) {
    const r = await traced(async () => send(fx, HISTORY_POST, actBody(view.text, mine.id), await fx.cookieFor(uid)));
    ok(locTail(r.location) === "err=treasurer_history_manage" && historyText(fx) === before && !claims(r.calls).length, `M ${label} 의 취소 = 거절 (${locTail(r.location)})`);
  }
  const foreign = await send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie, { origin: "https://evil.example", site: "cross-site" });
  ok(foreign.status === 403 && historyText(fx) === before, `M 다른 사이트에서 보낸 취소 = 403 (${foreign.status})`);
  // 달 항목 = 취소·지우기 모두 거절
  for (const action of ["cancel", "delete"]) {
    const f = actBody(view.text, mine.id);
    f.set("entry", month.id);
    f.set("action", action);
    const r = await send(fx, HISTORY_POST, f, fx.cookie);
    ok(locTail(r.location) === "err=treasurer_history_month" && historyText(fx) === before, `M 달 정산 항목 ${action} = 거절 (${locTail(r.location)})`);
  }
  eq(errorOf((await get(fx, (await send(fx, HISTORY_POST, (() => { const f = actBody(view.text, mine.id); f.set("entry", month.id); return f; })(), fx.cookie)).location, fx.cookie)).text), M158.history_month, "M 달 항목 거절 문장");
  // 없는 id·꼴 틀림·되풀이·모르는 동작
  for (const [label, edit, expected] of [
    ["없는 id", (f) => f.set("entry", "no-such-entry"), "err=treasurer_history_missing"],
    ["id 꼴 틀림", (f) => f.set("entry", " bad "), "err=treasurer_history_invalid"],
    ["id 두 번", (f) => f.append("entry", mine.id), "err=treasurer_history_invalid"],
    ["동작 모름", (f) => f.set("action", "restore"), "err=treasurer_history_invalid"],
    ["가계부 값 두 번", (f) => f.append("household_id", "house-home"), "err=treasurer_history_invalid"],
  ]) {
    const f = actBody(view.text, mine.id);
    edit(f);
    const r = await send(fx, HISTORY_POST, f, fx.cookie);
    ok(locTail(r.location) === expected && historyText(fx) === before, `M ${label} = ${expected} (${locTail(r.location)})`);
  }
  // 같은 id 가 둘(손으로 고친 이력) = 어느 것도 바꾸지 않는다(요청 전에 원문을 잡아 두고 요청 뒤 같은지·쓰기 0 — Codex 처음 검토)
  setRow(fx, HISTORY("house-home"), [month, other, mine, { ...mine }]);
  const twiceBefore = historyText(fx);
  const twice = await traced(() => send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie));
  ok(locTail(twice.location) === "err=treasurer_history_missing" && historyText(fx) === twiceBefore && !historyWrites(twice.calls).length, `M 같은 id 둘 = 바꾸지 않음·쓰기 0 (${locTail(twice.location)})`);
  setRow(fx, HISTORY("house-home"), before);
  // 잠금 안 역할·스위치
  const binRow = memberRow(fx, "user-bin");
  const demoted = await atClaim(() => { binRow.role = "member"; }, () => send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie));
  ok(demoted.claimed && locTail(demoted.location) === "err=treasurer_history_manage" && historyText(fx) === before, `M 잠금을 얻는 때 소유자 → 구성원 = 거절 (${locTail(demoted.location)})`);
  binRow.role = "owner";
  const offInLock = await atClaim(() => setRow(fx, SWITCH("house-home"), OFF_ROW), () => send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie));
  ok(offInLock.claimed && offInLock.location === S(JULY) && historyText(fx) === before, `M 잠금을 얻는 때 스위치가 꺼지면 쓰지 않고 정산 화면으로 (${offInLock.location})`);
  const offBefore = await traced(() => send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie));
  ok(offBefore.location === S(JULY) && !claims(offBefore.calls).length && historyText(fx) === before, `M 꺼진 가계부의 취소 = 잠금 없이 정산 화면으로 (${offBefore.location})`);
  setRow(fx, SWITCH("house-home"), ON_ROW());
  // 바쁨·실패
  holdLock(fx);
  const busy = await traced(() => send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie));
  ok(locTail(busy.location) === "err=treasurer_history_busy" && historyText(fx) === before && busy.events.some((e) => e.kind === "treasurer_history_failed"), `M 잠금 바쁨 = 바꾸지 않음·운영 사건 (${locTail(busy.location)})`);
  eq(errorOf((await get(fx, busy.location, fx.cookie)).text), EXPECTED_158.history_busy, "M 잠금 바쁨 문장");
  freeLock(fx);
  // 저장 실패 — 503(보낸 뒤 결과를 모름) = ‘결과 모름’, 4xx = ‘바꾸지 못함’(Codex 처음 검토 P2-3)
  fx.db.__fail_next_settings_write = true;
  const failed = await traced(() => send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie));
  ok(locTail(failed.location) === "err=treasurer_history_uncertain" && historyText(fx) === before && failed.events.some((e) => e.kind === "treasurer_history_failed" && e.path === HISTORY_POST && e.severity === "warn"), `M 저장 503 = 결과 모름 알림·운영 사건 (${locTail(failed.location)})`);
  ok(!releases(failed.calls).length && lockKept(fx) && keptEvents(failed.events).length === 1, `M 저장 503(결과 모름) = 잠금을 풀지 않고 시한에 맡긴다 — Codex 재검토 P1 (풀기 ${releases(failed.calls).length})`);
  eq(errorOf((await get(fx, failed.location, fx.cookie)).text), "처리 결과를 확인하지 못했어요. 이력을 먼저 확인해 주세요.", "M 결과 모름 문장");
  expireLock(fx);
  const refusedWrite = await failingWith(400, ({ table, method, search }) => table === "accountbook_settings" && method === "PATCH" && search.includes("settlement_history:house-home"), () => traced(() => send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie)));
  ok(locTail(refusedWrite.location) === "err=treasurer_history_failed" && historyText(fx) === before && historyWrites(refusedWrite.calls).length === 1 && releases(refusedWrite.calls).length === 1 && lockFree(fx), `M 저장 4xx = 바꾸지 못함 알림·잠금 풀림 (${locTail(refusedWrite.location)})`);
  // 취소
  const cancel = await traced(() => send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie));
  const cancelledList = historyOf(fx);
  const cancelled = cancelledList.find((item) => item.id === mine.id);
  ok(locTail(cancel.location) === "msg=treasurer_history_cancelled" && historyWrites(cancel.calls).length === 1, `M 취소 (${locTail(cancel.location)})`);
  ok(cancelled.status === "cancelled" && cancelled.cancelled_by === "user-bin" && /Z$/.test(cancelled.cancelled_at || ""), "M 취소 = 상태·취소한 사람·시각");
  const { status: _s, cancelled_by: _b, cancelled_at: _a, ...rest } = cancelled;
  const { status: _s0, ...rest0 } = JSON.parse(mineBefore);
  same(rest, rest0, "M 취소는 다른 칸을 바꾸지 않는다");
  same(cancelledList.filter((item) => item.id !== mine.id), JSON.parse(before).filter((item) => item.id !== mine.id), "M 다른 항목(달·다른 총무)은 그대로");
  ok(!Object.hasOwn(cancelled, "month"), "M 취소한 항목에도 month 칸이 없다");
  const afterCancel = await get(fx, cancel.location, fx.cookie);
  eq(okOf(afterCancel.text), EXPECTED_158.history_cancelled, "M 취소 문장");
  same(historyRowsOf(afterCancel.text).map((row) => `${row.name}|${row.state}|${row.act}`), ["2026-07|취소됨|delete", "다른 행사 (07/04~07/06)|완료|cancel"], "M 취소한 줄 = ‘취소됨’·[지우기]");
  const settle = await get(fx, S(JULY), fx.cookie);
  same(settleRowsOf(settle.text).map((row) => `${row[1]}|${row[2]}`), ["2026-07|총무 정산(취소)", "다른 행사 · 07/04~07/06|총무 정산", "2026-06|동일"], "M 지금 정산 이력 표 = ‘총무 정산(취소)’·행사는 ‘이름 · 기간’");
  ok(!settleTableOf(settle.text).includes("<form") && !settleTableOf(settle.text).includes("<button"), "M 지금 정산 이력 표에는 단추가 없다");
  // 다시 취소: 요청 전에 원문을 잡아 두고 요청 뒤 같은지·쓰기 0(Codex 처음 검토 — 예전에는 요청 뒤에 잡아 늘 같았다)
  const cancelledText = historyText(fx);
  const again = await traced(() => send(fx, HISTORY_POST, (() => { const f = actBody(view.text, mine.id); f.set("action", "cancel"); return f; })(), fx.cookie));
  ok(locTail(again.location) === "err=treasurer_history_cancel_state" && historyText(fx) === cancelledText && !historyWrites(again.calls).length, `M 이미 취소한 것 다시 취소 = 거절·원문 그대로·쓰기 0 (${locTail(again.location)})`);
  // 지우기
  const del = await traced(() => send(fx, HISTORY_POST, actBody(afterCancel.text, mine.id), fx.cookie));
  ok(locTail(del.location) === "msg=treasurer_history_deleted" && historyWrites(del.calls).length === 1, `M 지우기 (${locTail(del.location)})`);
  same(historyOf(fx), JSON.parse(before).filter((item) => item.id !== mine.id), "M 지우기 = 그 항목만 빠지고 나머지는 그대로");
  eq(okOf((await get(fx, del.location, fx.cookie)).text), EXPECTED_158.history_deleted, "M 지우기 문장");
  const gone = await send(fx, HISTORY_POST, actBody(afterCancel.text, mine.id), fx.cookie);
  ok(locTail(gone.location) === "err=treasurer_history_missing", `M 지운 것 다시 지우기 = 찾지 못함 (${locTail(gone.location)})`);
  // 꺼진 가계부: 지금 정산 이력 표에 총무 줄은 남아 보이고 단추는 없다. 총무 주소는 정산 화면으로.
  setRow(fx, SWITCH("house-home"), OFF_ROW);
  const offSettle = await get(fx, S(JULY), fx.cookie);
  ok(settleRowsOf(offSettle.text).some((row) => row[2] === "총무 정산" && row[1] === "다른 행사 · 07/04~07/06") && !settleTableOf(offSettle.text).includes("<form") && !offSettle.text.includes("총무 정산 열기"), "M 꺼진 가계부 = 총무 줄은 보이고 단추·카드 없음");
  const offT = await get(fx, P(JULY), fx.cookie);
  ok(offT.status === 303 && offT.location === S(JULY), `M 꺼진 가계부의 총무 주소 = 정산 화면으로 (${offT.status} ${offT.location})`);
})));

await section("M 지금 정산 이력 표 — 총무 항목이 없으면 그 줄들은 바이트까지 같다", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  const months = [monthEntry("2026-05"), monthEntry("2026-06", { refund_total: 3000, note: "<b>환불</b> 뺌" })];
  for (const [label, switchValue] of [["꺼짐", null], ["켬", ON_ROW()]]) {
    setRow(fx, SWITCH("house-home"), switchValue);
    setRow(fx, HISTORY("house-home"), months);
    const plain = await get(fx, S(JULY), fx.cookie);
    const plainRows = settleRowTags(plain.text);
    ok(plainRows.length === 2 && !settleTableOf(plain.text).includes("총무"), `M ${label}: 달 항목만 = 총무 글 없음`);
    setRow(fx, HISTORY("house-home"), [months[0], treasurerEntry("t-mixed", { name: "<script>x</script>", status: "cancelled" }), months[1]]);
    const mixed = await get(fx, S(JULY), fx.cookie);
    const mixedRows = settleRowTags(mixed.text);
    ok(mixedRows.length === 3 && mixedRows[0] === plainRows[0] && mixedRows[2] === plainRows[1], `M ${label}: 총무 항목이 끼어도 달 항목 줄은 바이트까지 같다`);
    ok(mixedRows[1].includes("총무 정산(취소)") && mixedRows[1].includes("&lt;script&gt;x&lt;/script&gt; · 07/04~07/06") && !mixed.text.includes("<script>x</script>"), `M ${label}: 총무 줄 = 취소 표시·이름은 escapeHtml`);
    const markerOnly = [{ kind: "settlement_month_completed", month: "2025-01", status: "completed" }, ...months];
    setRow(fx, HISTORY("house-home"), markerOnly);
    const withMarker = await get(fx, S(JULY), fx.cookie);
    same(settleRowTags(withMarker.text), plainRows, `M ${label}: 완료 달 표식은 예전처럼 보이지 않는다`);
  }
})));

// ── N 이력·겹침 알림 ─────────────────────────────────────────────────────────────────
await section("N 총무 정산 이력(최근 10건·이름)·겹치는 완료 정산 알림", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const list = [
    monthEntry("2026-06"),
    treasurerEntry("t-n01", { unit: "period", start: "2026-07-01", end: "2026-07-15", at: "2026-08-10T03:00:00.000Z" }),
    treasurerEntry("t-n02", { unit: "month", start: "2026-07-01", end: "2026-07-31", at: "2026-08-11T03:00:00.000Z" }),
    treasurerEntry("t-n03", { name: "11월 MT", start: "2026-07-14", end: "2026-07-16", at: "2026-08-12T03:00:00.000Z" }),
    treasurerEntry("t-n04", { name: "취소한 행사", start: "2026-07-14", end: "2026-07-16", status: "cancelled", at: "2026-08-13T03:00:00.000Z" }),
    treasurerEntry("t-n05", { name: "8월 행사", start: "2026-08-02", end: "2026-08-03", at: "2026-08-14T15:30:00.000Z" }),
    treasurerEntry("t-n06", { unit: "period", start: "2025-12-30", end: "2026-01-02", at: "2026-08-15T03:00:00.000Z" }),
    { kind: "settlement_month_completed", month: "2026-07", status: "completed" },
    monthEntry("2026-07"),
  ];
  setRow(fx, HISTORY("house-home"), list);
  const page = await get(fx, P(JULY), fx.cookie);
  same(historyRowsOf(page.text).map((row) => `${row.day}|${row.name}|${row.state}`), [
    "2026-08-15|2025-12-30~2026-01-02|완료", "2026-08-15|8월 행사 (08/02~08/03)|완료", "2026-08-13|취소한 행사 (07/14~07/16)|취소됨",
    "2026-08-12|11월 MT (07/14~07/16)|완료", "2026-08-11|2026-07|완료", "2026-08-10|07/01~07/15|완료",
  ], "N 이력 = 최근 순·이름(기간·달·행사)·완료일은 한국 날짜(15:30Z → 다음 날)·상태");
  same(notesOf(page.text).filter((text) => text.startsWith("이 기간과")), ["이 기간과 겹치는 완료 정산이 있어요: 2026-07 정산, 총무 정산 ‘11월 MT’(07/14~07/16), 총무 정산(2026-07)."], "N 겹침 알림 = 달 정산(표식 포함 한 번) + 다른 총무 정산(최근 순), 3개까지·취소한 것과 겹치지 않는 것은 뺀다");
  ok(Boolean(completeFormOf(page.text)), "N 겹쳐도 막지 않는다(완료 폼 그대로)");
  const aug = await get(fx, P("household_id=house-home&month=2026-08&unit=period&start=2026-08-03&end=2026-08-20"), fx.cookie);
  same(notesOf(aug.text).filter((text) => text.startsWith("이 기간과")), ["이 기간과 겹치는 완료 정산이 있어요: 총무 정산 ‘8월 행사’(08/02~08/03)."], "N 하루만 겹쳐도 알린다");
  const sep = await get(fx, P("household_id=house-home&month=2026-09"), fx.cookie);
  ok(!notesOf(sep.text).some((text) => text.startsWith("이 기간과")), "N 겹치는 완료 정산이 없으면 알림 없음");
  const jan = await get(fx, P("household_id=house-home&month=2026-01&unit=period&start=2026-01-01&end=2026-01-05"), fx.cookie);
  same(notesOf(jan.text).filter((text) => text.startsWith("이 기간과")), ["이 기간과 겹치는 완료 정산이 있어요: 총무 정산(2025-12-30~2026-01-02)."], "N 해를 넘는 기간 이름 = 날짜 전체");
  // 12건 → 표는 최근 10건, 그 앞 2건은 아래 접힌 칸(같은 줄·같은 단추 — Codex 처음 검토 P2-5)
  const many = Array.from({ length: 12 }, (_, i) => treasurerEntry(`t-many-${String(i).padStart(2, "0")}`, { name: `행사${i}`, start: "2026-03-01", end: "2026-03-02", at: `2026-03-${String(10 + i).padStart(2, "0")}T03:00:00.000Z` }));
  setRow(fx, HISTORY("house-home"), many);
  const manyPage = (await get(fx, P(JULY), fx.cookie)).text;
  const tenRows = historyRowsOf(manyPage, "recent");
  ok(tenRows.length === 10 && tenRows[0].name.startsWith("행사11") && tenRows[9].name.startsWith("행사2"), `N 이력 표는 최근 10건 (${tenRows.length}건, ${tenRows[0]?.name} … ${tenRows[9]?.name})`);
  const olderPart = historyOlderOf(manyPage);
  same([olderPart?.open, olderPart?.summary, historyRowsOf(manyPage, "older").map((row) => `${row.name}|${row.state}|${row.act}`)], [false, "이전 총무 정산 2건", ["행사1 (03/01~03/02)|완료|cancel", "행사0 (03/01~03/02)|완료|cancel"]], "N 그 앞 2건 = 접힌 칸(기본은 닫힘)·같은 줄·[취소]");
  ok(historyCardOf(manyPage).includes("<p class=\"tsMuted\">취소한 정산만 지울 수 있어요.</p>") && !historyCardOf(manyPage).includes("최근 10건까지"), "N 이력 안내 = ‘취소한 정산만 지울 수 있어요.’(10건 제한 말 없음)");
  // 방금 완료한 같은 정산은 빼고, 같은 기간의 다른 조건은 알린다
  setRow(fx, HISTORY("house-home"), null);
  const first = await get(fx, P(JULY), fx.cookie);
  const saved = await send(fx, COMPLETE_POST, completeBody(first.text), fx.cookie);
  const same1 = await get(fx, saved.location, fx.cookie);
  ok(!notesOf(same1.text).some((text) => text.startsWith("이 기간과")), "N 방금 완료한 같은 조건 = 겹침 알림 없음");
  const share = await get(fx, P(`${JULY}&set=1&basis=share&p=user-bin&p=user-wifi&w_user-bin=2`), fx.cookie);
  same(notesOf(share.text).filter((text) => text.startsWith("이 기간과")), ["이 기간과 겹치는 완료 정산이 있어요: 총무 정산(2026-07)."], "N 같은 달의 다른 조건 = 완료한 총무 정산을 알린다");
})));

// ── Q Codex 처음 검토 고침 ─────────────────────────────────────────────────────────────
await section("Q 지문 변이(조건 하나씩)·cv 만 낡은 값·섞은 규칙의 저장 금액·5분 중복", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  // 조건 하나를 바꾸고 원래 지문(미리 본 지문)으로 보낸다 → 바뀜·설정 쓰기 0. 바꾸지 않은 같은 폼은 저장된다(장면 대조 — 그 뒤 이력을 비운다).
  const variant = async (label, q, edit) => {
    const page = await get(fx, P(q), fx.cookie);
    const form = completeFormOf(page.text);
    const body = completeBody(page.text);
    const undo = await edit(body);
    const r = await traced(() => send(fx, COMPLETE_POST, body, fx.cookie));
    ok(Boolean(form) && locTail(r.location) === "err=treasurer_complete_changed" && !historyWrites(r.calls).length && historyText(fx) === null, `Q 지문 변이 ${label} = 바뀜·쓰기 0 (${locTail(r.location)})`);
    undo?.();
    const control = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
    ok(locTail(control.location) === "msg=treasurer_complete_saved" && historyWrites(control.calls).length === 1, `Q 지문 변이 ${label}: 바꾸지 않은 같은 폼은 저장(장면 대조) (${locTail(control.location)})`);
    setRow(fx, HISTORY("house-home"), null);
  };
  const PERIOD = "household_id=house-home&month=2026-07&unit=period&start=2026-07-01&end=2026-07-15";
  const EVENT = `household_id=house-home&month=2026-07&unit=event&start=2026-07-04&end=2026-07-09&event=${encodeURIComponent("여름 장보기")}&set=1&basis=equal&p=user-bin&p=user-wifi&e=tx-expense-1&e=tx-expense-2&e=tx-expense-3`;
  await variant("단위(달 → 같은 날짜의 기간)", JULY, (body) => { body.set("unit", "period"); body.set("start", "2026-07-01"); body.set("end", "2026-07-31"); });
  await variant("기간(끝 날 하루 당김 — 넣는 기록은 같음)", PERIOD, (body) => { body.set("end", "2026-07-14"); });
  await variant("행사 이름", EVENT, (body) => { body.set("event", "다른 이름"); });
  await variant("행 날짜(같은 달 안에서 옮김)", JULY, () => {
    const row = fx.db.transactions.find((item) => item.id === "tx-expense-2");
    const was = row.transaction_date;
    row.transaction_date = "2026-07-20";
    return () => { row.transaction_date = was; };
  });
  await variant("고정 금액", `${JULY}&set=1&basis=equal&p=user-bin&p=user-wifi&r_user-bin=fixed&f_user-bin=50000`, (body) => { body.set("f_user-bin", "50001"); });
  await variant("몫", `${JULY}&set=1&basis=share&p=user-bin&p=user-wifi&w_user-bin=1.5`, (body) => { body.set("w_user-bin", "1.6"); });
  await variant("규칙(면제 → 나누기)", `${JULY}&set=1&basis=equal&p=user-bin&p=user-wifi&r_user-wifi=exempt`, (body) => { body.delete("r_user-wifi"); });
  // cv(명단 지문)만 낡은 값: 명단이 달랐던 때 연 화면의 cv 로 바꾸고 다른 칸·지문은 지금 화면 그대로 보낸다 → 바뀜·쓰기 0.
  const CV_Q = `${JULY}&set=1&basis=equal&p=user-bin&p=user-wifi`;
  addUser(fx, "user-cv", "잠깐");
  addMember(fx, "house-home", "user-cv", "member", "2026-07-05T00:00:00.000Z");
  const staleCv = fieldsOf(completeFormOf((await get(fx, P(CV_Q), fx.cookie)).text)).get("cv");
  fx.db.household_members = fx.db.household_members.filter((row) => row.user_id !== "user-cv");
  {
    const page = await get(fx, P(CV_Q), fx.cookie);
    const body = completeBody(page.text);
    const freshCv = body.get("cv");
    ok(/^[0-9a-f]{16}$/.test(staleCv || "") && /^[0-9a-f]{16}$/.test(freshCv || "") && staleCv !== freshCv, `Q cv: 명단이 달랐던 때의 값과 지금 값이 다르다 (${staleCv} · ${freshCv})`);
    body.set("cv", staleCv);
    const r = await traced(() => send(fx, COMPLETE_POST, body, fx.cookie));
    ok(locTail(r.location) === "err=treasurer_complete_changed" && !historyWrites(r.calls).length && historyText(fx) === null, `Q cv 만 낡은 값(다른 칸·지문은 지금 그대로) = 바뀜·쓰기 0 (${locTail(r.location)})`);
    const control = await send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie);
    ok(locTail(control.location) === "msg=treasurer_complete_saved", `Q cv 지금 값 = 저장(장면 대조) (${locTail(control.location)})`);
    setRow(fx, HISTORY("house-home"), null);
  }
  // 고정·면제·소수 몫을 섞은 정상 완료 — 저장된 사람별 낸 금액·부담·차액·규칙·몫과 송금 줄을 계산식(정해진 금액 먼저, 나머지를 몫 비율로 내림, 참여자 순서의
  // 맨 뒤 나누는 사람이 끝전)으로 검사 안에서 따로 셈해 맞춘다.
  addUser(fx, "user-k1", "케이일");
  addUser(fx, "user-k2", "케이이");
  addMember(fx, "house-home", "user-k1", "member", "2026-07-06T00:00:00.000Z");
  addMember(fx, "house-home", "user-k2", "member", "2026-07-07T00:00:00.000Z");
  const k1Spend = addTx(fx, "house-home", "user-k1", "2026-07-12", 33333, "케이 장보기");
  const mixQ = `${JULY}&set=1&basis=share&p=user-bin&p=user-wifi&p=user-k1&p=user-k2&r_user-bin=fixed&f_user-bin=50000&r_user-wifi=exempt&w_user-k1=1.5&w_user-k2=1.3`;
  const mixPage = await get(fx, P(mixQ), fx.cookie);
  const mixSaved = await send(fx, COMPLETE_POST, completeBody(mixPage.text), fx.cookie);
  const mix = historyOf(fx)[0] || {};
  ok(locTail(mixSaved.location) === "msg=treasurer_complete_saved", `Q 섞은 규칙 완료 = 저장 (${locTail(mixSaved.location)})`);
  const julyRows = fx.db.transactions.filter((row) => row.household_id === "house-home" && row.type === "expense" && row.transaction_date.startsWith("2026-07"));
  const paidOf = (id) => julyRows.filter((row) => row.user_id === id).reduce((sum, row) => sum + row.amount, 0);
  const total = julyRows.reduce((sum, row) => sum + row.amount, 0);
  const fixedRule = { "user-bin": 50000 };
  const exemptRule = new Set(["user-wifi"]);
  const tenths = { "user-k1": 15, "user-k2": 13 };
  // 끝전을 받을 사람의 기대 순서는 저장 결과가 아니라 픽스처의 가입 순서(household_members.created_at, 같으면 user_id)와 화면 선택(p)에서 따로 정한다
  // (Codex 재검토 검사 코드 4 — 예전에는 저장된 participants 를 그대로 써, 저장 직전에 참여자를 id 순으로 다시 늘어놓는 변이도 통과했다).
  const picked = new Set(new URLSearchParams(mixQ).getAll("p"));
  const joinOrder = fx.db.household_members.filter((row) => row.household_id === "house-home")
    .sort((a, b) => (a.created_at === b.created_at ? (a.user_id < b.user_id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1)).map((row) => row.user_id);
  const joined = joinOrder.filter((id) => picked.has(id));
  same(joined, ["user-bin", "user-wifi", "user-k1", "user-k2"], "Q 섞은 규칙: 기대 참여자 순서 = 가입 순서 ∩ 화면 선택(검사 안에서 따로 정함)");
  same(mix.conditions?.participants, joined, "Q 섞은 규칙: 저장된 참여자 순서 = 가입 순서(후보 순서)");
  // 화면의 사람 줄은 설계 ‘사람 목록’ 대로 낸 돈이 큰 순이고, 같으면 위 후보 순서(안정 정렬)다 — 기대 순서를 여기서 따로 정렬해 맞춘다.
  const byPaid = joined.map((id, index) => ({ id, index, paid: paidOf(id) })).sort((a, b) => b.paid - a.paid || a.index - b.index).map((item) => item.id);
  same(personRows(mixPage.text).map((row) => row.split("|")[0]), byPaid.map((id) => ({ "user-bin": "Bin", "user-wifi": "WIFI♥", "user-k1": "케이일", "user-k2": "케이이" })[id]), "Q 섞은 규칙: 화면의 사람 줄 = 낸 돈이 큰 순(같으면 가입 순서 — 설계 ‘사람 목록’)");
  const sharers = joined.filter((id) => !(id in fixedRule) && !exemptRule.has(id));
  same(sharers, ["user-k1", "user-k2"], "Q 섞은 규칙: 몫으로 나누는 사람 = 케이일·케이이(맨 뒤 케이이가 끝전)");
  const unitTotal = sharers.reduce((sum, id) => sum + tenths[id], 0);
  const rest = total - 50000;
  const shareOf = { "user-bin": 50000, "user-wifi": 0 };
  let given = 0;
  sharers.forEach((id, index) => { const value = index === sharers.length - 1 ? rest - given : Math.floor((rest * tenths[id]) / unitTotal); shareOf[id] = value; given += value; });
  ok((rest * tenths[sharers[0]]) % unitTotal !== 0, "Q 섞은 규칙: 몫 나눗셈이 나누어떨어지지 않는다(끝전 규칙을 본다)");
  const k2Saved = (mix.shares || []).find((share) => share.user_id === "user-k2")?.share;
  ok(shareOf["user-k2"] === rest - Math.floor((rest * 15) / 28) && shareOf["user-k2"] !== Math.floor((rest * 13) / 28) && k2Saved === shareOf["user-k2"], `Q 섞은 규칙: 끝전은 맨 뒤 케이이가 받는다(케이이 부담 = 나머지 − 케이일 몫 ≠ 내림 값) (저장 ${k2Saved} · 기대 ${shareOf["user-k2"]})`);
  const nameOfId = { "user-bin": "Bin", "user-wifi": "WIFI♥", "user-k1": "케이일", "user-k2": "케이이" };
  const ruleOfId = (id) => (id in fixedRule ? "fixed" : exemptRule.has(id) ? "exempt" : "share");
  const expectedShares = joined.map((id) => ({ user_id: id, name: nameOfId[id], paid: paidOf(id), share: shareOf[id], balance: paidOf(id) - shareOf[id], rule: ruleOfId(id), weight: ruleOfId(id) === "share" ? (tenths[id] / 10).toFixed(1) : null }));
  const byId = (list) => [...list].sort((a, b) => (a.user_id < b.user_id ? -1 : 1));
  same(byId(mix.shares || []), byId(expectedShares), "Q 섞은 규칙: 사람별 낸 금액·부담·차액·규칙·몫 = 계산식");
  same([mix.total_expense, mix.fixed_total, mix.participant_count, mix.basis, mix.conditions?.rules, mix.conditions?.weights], [total, 50000, 4, "share", { "user-bin": { t: "fixed", amount: 50000 }, "user-wifi": { t: "exempt" } }, { "user-k1": "1.5", "user-k2": "1.3" }], "Q 섞은 규칙: 합계·정해진 금액·참여자 수·방식·조건(규칙·몫)");
  const idOfName = new Map((mix.shares || []).map((share) => [share.name, share.user_id]));
  const net = Object.fromEntries(joined.map((id) => [id, 0]));
  let wholeAmounts = true;
  for (const t of mix.transfers || []) {
    if (!(Number.isInteger(t.amount) && t.amount > 0)) wholeAmounts = false;
    net[idOfName.get(t.to)] += t.amount;
    net[idOfName.get(t.from)] -= t.amount;
  }
  same(net, Object.fromEntries(joined.map((id) => [id, paidOf(id) - shareOf[id]])), "Q 섞은 규칙: 송금 줄이 사람별 차액을 모두 맞춘다(받는 사람 +·보내는 사람 −)");
  ok(wholeAmounts && (mix.transfers || []).length > 0 && (mix.transfers || []).length < joined.length, `Q 섞은 규칙: 송금은 양의 원 단위·참여자 수보다 적은 줄 (${(mix.transfers || []).length}줄)`);
  same((mix.transfers || []).map((t) => `${t.from} → ${t.to} ${t.amount.toLocaleString("en-US")}원`), transferRows(mixPage.text), "Q 섞은 규칙: 저장한 송금 줄 = 화면의 송금 줄");
  // 5분 중복: 총무 완료 뒤에 지금 정산 화면의 실제 완료 폼(같은 달·같은 합계·같은 메모)을 보낸다 → 두 항목이 다 남는다(총무 항목은 달 정산의 5분 중복에 들지 않는다).
  // 이 장면은 시계 전체(Date.now()·인자 없는 new Date())를 정한다(Codex 재검토 검사 코드 5 — withClock 은 앱의 기준 날짜만 바꾸고 완료 시각·5분 판정은 실제
  // 시계를 써, ‘차이 < 5분’ 이 음수 차이도 받았다): T0 에 총무 완료, T0 + 4분 59초에 달 정산 완료 → 차이 = 정확히 4분 59초(0 ≤ 차이 < 5분).
  setRow(fx, HISTORY("house-home"), null);
  fx.db.transactions = fx.db.transactions.filter((row) => row.id !== k1Spend);
  fx.db.household_members = fx.db.household_members.filter((row) => !["user-k1", "user-k2"].includes(row.user_id));
  await withWholeClock(async (clock) => {
    const tPage = await get(fx, P(JULY), fx.cookie);
    const tSaved = await send(fx, COMPLETE_POST, completeBody(tPage.text), fx.cookie);
    clock.advance(4 * 60 * 1000 + 59 * 1000);
    const mPage = (await get(fx, S(JULY), fx.cookie)).text;
    const mSaved = await traced(() => send(fx, "/my/settlement/save", settleBody(mPage), fx.cookie));
    const both = historyOf(fx);
    const gap = Date.parse(both[1]?.completed_at) - Date.parse(both[0]?.completed_at);
    ok(locTail(tSaved.location) === "msg=treasurer_complete_saved" && locTail(mSaved.location) === "msg=settlement_completed" && historyWrites(mSaved.calls).length === 1, `Q 총무 완료 뒤 지금 달 정산 완료 = 저장 (${locTail(tSaved.location)} · ${locTail(mSaved.location)})`);
    ok(both.length === 2 && both[0].kind === "treasurer_v229157" && both[1].month === "2026-07" && both[1].mode === "equal" && both[1].total_expense === both[0].total_expense && both[1].note === both[0].note
      && both[0].completed_at === new Date(clock.start).toISOString() && gap === 299000 && gap >= 0 && gap < 5 * 60 * 1000, `Q 5분 안(차이 ${gap} ms)·같은 합계·같은 메모라도 두 항목이 다 남는다 (${both.length}건)`);
    // V22.9.173: 완료한 기록에는 표시가 달려 다시 연 화면에는 완료 폼이 없다. 같은 폼을 한 번 더 보내면(두 번 누름) ‘이미 완료’, 표시가 사라진 채 다시 완료하면(5분 안) 이력은 그대로다.
    ok(!settleFormOf((await get(fx, S(JULY), fx.cookie)).text), "Q 달 정산을 완료한 뒤 다시 연 화면 = 완료 폼 없음(모두 정산 완료)");
    const mAgain = await send(fx, "/my/settlement/save", settleBody(mPage), fx.cookie);
    ok(locTail(mAgain.location) === "msg=settlement_already_completed" && historyOf(fx).length === 2, `Q 장면 대조: 같은 폼을 한 번 더(T0 + 4분 59초) = 이미 완료 (${locTail(mAgain.location)})`);
    dropSettledMarks(fx);
    const mUnmarked = await send(fx, "/my/settlement/save", settleBody((await get(fx, S(JULY), fx.cookie)).text), fx.cookie);
    ok(locTail(mUnmarked.location) === "msg=settlement_already_completed" && historyOf(fx).length === 2, `Q 장면 대조: 표시 없이 다시 연 화면으로 한 번 더 = 5분 중복으로 막힘(이력 그대로) (${locTail(mUnmarked.location)})`);
  });
})));

await section("Q 결과 모름(반영 뒤 응답 유실)·늦게 반영된 쓰기·HTTP 200 깨진 본문·겹침(넣기·고치기)", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const isHistoryWrite = ({ table, method, body, search }) => table === "accountbook_settings" && method !== "GET" && (body.includes("settlement_history:house-home") || search.includes("settlement_history:house-home"));
  const isHistoryRead = ({ table, method, search }) => table === "accountbook_settings" && method === "GET" && search.includes("key=eq.settlement_history:house-home") && search.includes("updated_at");
  // 반영 뒤 응답 유실 — 첫 완료(줄 없음 = 넣기)
  {
    const page = await get(fx, P(JULY), fx.cookie);
    const r = await lostAfter(isHistoryWrite, () => traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie)));
    const list = historyOf(fx);
    ok(r.fired && locTail(r.location) === "err=treasurer_complete_uncertain" && list.length === 1 && list[0].kind === "treasurer_v229157", `Q 반영 뒤 응답 유실(첫 완료 — 넣기) = 결과 모름·이력 1건 (${locTail(r.location)}, ${list.length}건)`);
    // Codex 재검토 P1: 결과 모름이면 잠금을 풀지 않는다(예전: 풀기 1·잠금 풀림).
    ok(!releases(r.calls).length && lockKept(fx) && keptEvents(r.events).length === 1, `Q 반영 뒤 응답 유실(넣기) = 잠금을 시한에 맡긴다 (풀기 ${releases(r.calls).length})`);
    const shown = await get(fx, r.location, fx.cookie);
    ok(errorOf(shown.text) === EXPECTED_158.complete_uncertain && historyRowsOf(shown.text).length === 1, "Q 결과 모름 화면 = 그 문장 + 이력 칸에 반영된 1건");
    expireLock(fx);
    const again = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
    ok(locTail(again.location) === `msg=treasurer_complete_duplicate&dup=${encodeURIComponent(list[0].id)}` && !historyWrites(again.calls).length && historyOf(fx).length === 1, `Q 결과 모름 뒤(시한 뒤) 같은 폼 = 중복(반영된 그 항목을 알아봄) (${locTail(again.location)})`);
    // 취소(고치기)의 응답 유실
    const entry = historyOf(fx)[0];
    const lost = await lostAfter(isHistoryWrite, () => traced(() => send(fx, HISTORY_POST, actBody(shown.text, entry.id), fx.cookie)));
    ok(lost.fired && locTail(lost.location) === "err=treasurer_history_uncertain" && historyOf(fx)[0]?.status === "cancelled" && !releases(lost.calls).length && lockKept(fx), `Q 반영 뒤 응답 유실(취소 — 고치기) = 결과 모름·취소는 반영됨·잠금을 시한에 맡긴다 (${locTail(lost.location)})`);
    expireLock(fx);
  }
  // 늦게 반영된 쓰기 1: A(총무 완료)의 고치기를 쥐고 있다. 결과 모름이라 잠금이 시한까지 남아 그동안 B(지금 달 정산 완료)는 바쁨이다(Codex 재검토 P1). 시한이
  // 지난 뒤 B 가 저장되고, 그 뒤(90초 넘게 늦게) A 가 반영돼도 읽은 버전이 바뀌어 0줄 — B 의 달 항목이 남는다.
  setRow(fx, HISTORY("house-home"), [monthEntry("2026-06")]);
  {
    const page = await get(fx, P(JULY), fx.cookie);
    const hold = deferFirst(isHistoryWrite);
    let a;
    try { a = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie)); } finally { hold.restore(); }
    ok(hold.held() && locTail(a.location) === "err=treasurer_complete_uncertain" && historyOf(fx).length === 1 && !releases(a.calls).length && lockKept(fx), `Q A 의 쓰기를 쥠 = A 는 결과 모름·아직 반영 안 됨·잠금을 시한에 맡긴다 (${locTail(a.location)})`);
    const settlePage = (await get(fx, S(JULY), fx.cookie)).text;
    const bBusy = await traced(() => send(fx, "/my/settlement/save", settleBody(settlePage), fx.cookie));
    ok(locTail(bBusy.location) === "err=settlement_busy" && !historyWrites(bBusy.calls).length && historyOf(fx).length === 1, `Q 시한 안의 B(지금 달 정산 완료) = 바쁨·쓰기 0 (${locTail(bBusy.location)})`);
    expireLock(fx);
    const b = await send(fx, "/my/settlement/save", settleBody((await get(fx, S(JULY), fx.cookie)).text), fx.cookie);
    const afterB = historyText(fx);
    ok(locTail(b.location) === "msg=settlement_completed" && historyOf(fx).some((item) => item.month === "2026-07"), `Q 시한 뒤 B(지금 달 정산 완료) = 저장 (${locTail(b.location)})`);
    const late = await hold.late();
    same([late.status, late.body], [200, "[]"], "Q 늦게 반영된 A 의 고치기 = 0줄(읽은 버전이 이미 바뀜)");
    ok(historyText(fx) === afterB && !historyOf(fx).some((item) => item.kind === "treasurer_v229157"), "Q 늦게 반영된 A 가 B 의 달 항목을 지우지 않는다(이력 = B 뒤 그대로)");
  }
  // 늦게 반영된 쓰기 2(환불 연결을 켠 저장 길): A(지금 달 정산 완료)의 고치기를 쥔 사이 B(총무 완료)가 저장된다 → A 는 0줄, B 의 총무 항목이 남는다.
  setRow(fx, HISTORY("house-home"), [monthEntry("2026-06")]);
  fx.env.REFUND_LINKS_ENABLED = "1";
  try {
    const settle = await get(fx, S(JULY), fx.cookie);
    const hold = deferFirst(isHistoryWrite);
    let a;
    try { a = await traced(() => send(fx, "/my/settlement/save", settleBody(settle.text), fx.cookie)); } finally { hold.restore(); }
    // Codex 재검토 P2-c: 환불 길도 쓰기를 보낸 뒤 결과를 모르면 ‘결과 모름’(새 코드) — 예전에는 ‘저장하지 못함’ 으로 단정했다. 잠금은 시한에 맡긴다(P1).
    ok(hold.held() && locTail(a.location) === "err=settlement_history_uncertain" && historyOf(fx).length === 1 && !releases(a.calls).length && lockKept(fx), `Q 환불 길 A 의 쓰기를 쥠 = 결과 모름 안내·아직 반영 안 됨·잠금을 시한에 맡긴다 (${locTail(a.location)})`);
    eq(settleErrorOf((await get(fx, a.location, fx.cookie)).text), SETTLE_UNCERTAIN, "Q 환불 길 결과 모름 문장");
    const bBusy = await traced(async () => send(fx, COMPLETE_POST, completeBody((await get(fx, P(JULY), fx.cookie)).text), fx.cookie));
    ok(locTail(bBusy.location) === "err=treasurer_complete_busy" && !historyWrites(bBusy.calls).length, `Q 시한 안의 B(총무 완료) = 바쁨·쓰기 0 (${locTail(bBusy.location)})`);
    expireLock(fx);
    const b = await send(fx, COMPLETE_POST, completeBody((await get(fx, P(JULY), fx.cookie)).text), fx.cookie);
    const afterB = historyText(fx);
    ok(locTail(b.location) === "msg=treasurer_complete_saved" && historyOf(fx).some((item) => item.kind === "treasurer_v229157"), `Q B(총무 완료) = 저장 (${locTail(b.location)})`);
    const late = await hold.late();
    same([late.status, late.body], [200, "[]"], "Q 늦게 반영된 환불 길 A 의 고치기 = 0줄");
    ok(historyText(fx) === afterB && !historyOf(fx).some((item) => item.month === "2026-07"), "Q 늦게 반영된 환불 길 A 가 B 의 총무 항목을 지우지 않는다");
  } finally { delete fx.env.REFUND_LINKS_ENABLED; }
  // HTTP 200 + 깨진 본문의 이력 읽기(잠금 안 버전 확인 읽기) = 빈 이력으로 보지 않는다 → 쓰기 0·원본 그대로(완료·지금 달 정산·환불 길·취소).
  setRow(fx, HISTORY("house-home"), [monthEntry("2026-06"), treasurerEntry("t-q-broken")]);
  const brokenBefore = historyText(fx);
  const brokenBodies = [
    ["HTML 글", "<html>잠시 뒤</html>"],
    ["배열이 아닌 객체", JSON.stringify({ value: "[]", updated_at: "2026-01-01T00:00:00.000001+00:00" })],
    ["수정 시각 없는 줄", JSON.stringify([{ value: "[]" }])],
    ["줄 둘", JSON.stringify([{ value: "[]", updated_at: "2026-01-01T00:00:00.000001+00:00" }, { value: "[]", updated_at: "2026-01-01T00:00:00.000002+00:00" }])],
  ];
  const brokenPage = await get(fx, P(JULY), fx.cookie);
  for (const [label, text] of brokenBodies) {
    const r = await answering(isHistoryRead, () => new Response(text, { status: 200, headers: { "content-type": "application/json" } }), () => traced(() => send(fx, COMPLETE_POST, completeBody(brokenPage.text), fx.cookie)));
    ok(locTail(r.location) === "err=treasurer_complete_failed" && !historyWrites(r.calls).length && historyText(fx) === brokenBefore && lockFree(fx), `Q 총무 완료: 이력 읽기가 200 + ${label} = 쓰지 않음 (${locTail(r.location)})`);
  }
  const objectBody = () => new Response(brokenBodies[1][1], { status: 200, headers: { "content-type": "application/json" } });
  const brokenCancel = await answering(isHistoryRead, objectBody, () => traced(() => send(fx, HISTORY_POST, actBody(brokenPage.text, "t-q-broken"), fx.cookie)));
  ok(locTail(brokenCancel.location) === "err=treasurer_history_failed" && !historyWrites(brokenCancel.calls).length && historyText(fx) === brokenBefore, `Q 총무 취소: 이력 읽기가 200 + 객체 = 쓰지 않음 (${locTail(brokenCancel.location)})`);
  for (const refund of [false, true]) {
    if (refund) fx.env.REFUND_LINKS_ENABLED = "1";
    try {
      const settle = await get(fx, S(JULY), fx.cookie);
      const r = await answering(isHistoryRead, objectBody, () => traced(() => send(fx, "/my/settlement/save", settleBody(settle.text), fx.cookie)));
      ok(locTail(r.location) === "err=settlement_save_failed" && !historyWrites(r.calls).length && historyText(fx) === brokenBefore, `Q 지금 달 정산 완료${refund ? "(환불 길)" : ""}: 이력 읽기가 200 + 객체 = 쓰지 않음 (${locTail(r.location)})`);
    } finally { delete fx.env.REFUND_LINKS_ENABLED; }
  }
  // 겹침 — 줄 없는 첫 저장의 넣기가 그사이 생긴 줄과 부딪힘(409·23505) = 덮어쓰지 않고 겹침 안내(총무 완료·지금 달 정산·환불 길).
  const otherWriter = [monthEntry("2026-05", { tag: "other" })];
  const insertRace = async (task) => {
    setRow(fx, HISTORY("house-home"), null);
    fx.db.__before_settings_write = (items) => { if (items.some((item) => item.key === HISTORY("house-home")) && historyText(fx) === null) setRow(fx, HISTORY("house-home"), otherWriter); };
    try { return await traced(task); } finally { delete fx.db.__before_settings_write; }
  };
  {
    const page = await get(fx, P(JULY), fx.cookie);
    const r = await insertRace(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
    ok(locTail(r.location) === "err=treasurer_complete_conflict" && historyText(fx) === JSON.stringify(otherWriter) && historyWrites(r.calls).length === 1 && lockFree(fx), `Q 총무 첫 완료의 넣기가 겹침(409) = 덮어쓰지 않음·겹침 안내 (${locTail(r.location)})`);
    eq(errorOf((await get(fx, r.location, fx.cookie)).text), EXPECTED_158.complete_conflict, "Q 총무 완료 겹침 문장");
    const retry = await send(fx, COMPLETE_POST, completeBody((await get(fx, P(JULY), fx.cookie)).text), fx.cookie);
    ok(locTail(retry.location) === "msg=treasurer_complete_saved" && historyOf(fx).length === 2 && historyOf(fx)[0].month === "2026-05", `Q 다시 열어 완료 = 이번에는 고치기로 저장(두 항목) (${locTail(retry.location)})`);
  }
  for (const refund of [false, true]) {
    if (refund) fx.env.REFUND_LINKS_ENABLED = "1";
    try {
      setRow(fx, HISTORY("house-home"), null);
      const settle = await get(fx, S(JULY), fx.cookie);
      const r = await insertRace(() => send(fx, "/my/settlement/save", settleBody(settle.text), fx.cookie));
      ok(locTail(r.location) === "err=settlement_history_conflict" && historyText(fx) === JSON.stringify(otherWriter) && historyWrites(r.calls).length === 1, `Q 지금 달 정산 첫 완료${refund ? "(환불 길)" : ""}의 넣기가 겹침 = 덮어쓰지 않음·겹침 안내 (${locTail(r.location)})`);
      eq(settleErrorOf((await get(fx, r.location, fx.cookie)).text), SETTLE_CONFLICT, `Q 지금 달 정산${refund ? "(환불 길)" : ""} 겹침 문장`);
    } finally { delete fx.env.REFUND_LINKS_ENABLED; }
  }
  // 겹침 — 읽은 뒤 다른 저장이 줄을 고침(버전이 바뀜) = 고치기 0줄 → 겹침 안내, 다른 저장의 내용이 남는다(총무 완료·취소).
  const patchRace = async (task) => {
    let raced = false;
    fx.db.__before_settings_write = () => { if (!raced) { raced = true; setRow(fx, HISTORY("house-home"), [...historyOf(fx), monthEntry("2026-04", { tag: "race" })]); } };
    try { return await traced(task); } finally { delete fx.db.__before_settings_write; }
  };
  {
    setRow(fx, HISTORY("house-home"), [monthEntry("2026-05")]);
    const page = await get(fx, P(JULY), fx.cookie);
    const r = await patchRace(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
    const list = historyOf(fx);
    ok(locTail(r.location) === "err=treasurer_complete_conflict" && list.length === 2 && list[1].month === "2026-04" && !list.some((item) => item.kind === "treasurer_v229157") && lockFree(fx), `Q 총무 완료: 읽은 뒤 줄이 바뀜 = 고치지 않음·겹침 안내·다른 저장의 항목이 남는다 (${locTail(r.location)})`);
    setRow(fx, HISTORY("house-home"), [monthEntry("2026-05"), treasurerEntry("t-q-race")]);
    const view = await get(fx, P(JULY), fx.cookie);
    const h = await patchRace(() => send(fx, HISTORY_POST, actBody(view.text, "t-q-race"), fx.cookie));
    const after = historyOf(fx);
    ok(locTail(h.location) === "err=treasurer_history_conflict" && after.find((item) => item.id === "t-q-race")?.status === "completed" && after.some((item) => item.month === "2026-04") && lockFree(fx), `Q 총무 취소: 읽은 뒤 줄이 바뀜 = 바꾸지 않음·겹침 안내 (${locTail(h.location)})`);
    eq(errorOf((await get(fx, h.location, fx.cookie)).text), EXPECTED_158.history_conflict, "Q 총무 취소 겹침 문장");
  }
})));

// ── R Codex 재검토 고침 ──────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isHistoryWriteR = ({ table, method, body, search }) => table === "accountbook_settings" && method !== "GET" && (body.includes("settlement_history:house-home") || search.includes("settlement_history:house-home"));
const isLockedHistoryReadR = ({ table, method, search }) => table === "accountbook_settings" && method === "GET" && search.includes("key=eq.settlement_history:house-home") && search.includes("updated_at");
// 네 저장 길(정산 이력 줄에 쓰는 길): 화면을 열고(open) 그 화면의 실제 폼을 보낸다(submit). 결과 코드는 길마다 다르다.
function historyPathsR(fx) {
  const treasurerPage = async () => (await get(fx, P(JULY), fx.cookie)).text;
  const settlePage = async () => (await get(fx, S(JULY), fx.cookie)).text;
  const monthCodes = { uncertain: "err=settlement_history_uncertain", saved: "msg=settlement_completed", conflict: "err=settlement_history_conflict", failed: "err=settlement_save_failed" };
  return [
    { label: "총무 완료", open: treasurerPage, submit: (text) => send(fx, COMPLETE_POST, completeBody(text), fx.cookie), codes: { uncertain: "err=treasurer_complete_uncertain", saved: "msg=treasurer_complete_saved", conflict: "err=treasurer_complete_conflict", failed: "err=treasurer_complete_failed" } },
    { label: "총무 취소", open: treasurerPage, submit: (text) => send(fx, HISTORY_POST, actBody(text, "t-r-1"), fx.cookie), codes: { uncertain: "err=treasurer_history_uncertain", saved: "msg=treasurer_history_cancelled", conflict: "err=treasurer_history_conflict", failed: "err=treasurer_history_failed" } },
    { label: "지금 달 정산 완료", open: settlePage, submit: (text) => send(fx, "/my/settlement/save", settleBody(text), fx.cookie), codes: monthCodes },
    { label: "지금 달 정산 완료(환불 길)", refund: true, open: settlePage, submit: (text) => send(fx, "/my/settlement/save", settleBody(text), fx.cookie), codes: monthCodes },
  ];
}
const BASE_HISTORY_R = () => [monthEntry("2026-05"), treasurerEntry("t-r-1", { name: "봄 행사", start: "2026-05-02", end: "2026-05-03", at: "2026-08-10T03:00:00.000Z" })];
// 잠금 안의 저장소 GET 을 plan 대로 꾸민다({ status } = 그 상태로 바로 답, { throwAfter } = 그만큼 뒤 연결 오류(조회는 저장소 호출이 한 번 다시 보낸다),
// { delay } = 그만큼 늦게 실제로 보냄, null = 그대로). 잠금 풀기 호출을 보낸 그때 아직 끝나지 않은 GET 수(atRelease)와 풀기 뒤에 새로 보낸 GET 수(afterRelease).
async function inflightAtRelease(plan, task) {
  let claimed = false;
  let released = false;
  let inflight = 0;
  let afterRelease = 0;
  const atRelease = [];
  const restore = intercept(async ({ url, method, init, forward }) => {
    if (!url.pathname.startsWith("/rest/v1/")) return null;
    const table = url.pathname.replace("/rest/v1/", "");
    if (table === "rpc/accountbook_claim_operation") { claimed = true; return null; }
    if (table === "rpc/accountbook_release_operation") { released = true; atRelease.push(inflight); return null; }
    if (!claimed || method !== "GET") return null;
    if (released) afterRelease += 1;
    const step = plan(requestOf(url, method, init));
    inflight += 1;
    try {
      if (step?.status) return failure(step.status);
      if (step && "throwAfter" in step) {
        if (step.throwAfter) await sleep(step.throwAfter);
        throw new TypeError("fetch failed");
      }
      if (step && "throwAfterHops" in step) {
        for (let hop = 0; hop < step.throwAfterHops; hop += 1) await null;
        throw new TypeError("fetch failed");
      }
      if (step?.delay) await sleep(step.delay);
      return await forward();
    } finally { inflight -= 1; }
  });
  try { return { ...(await task()), atRelease, afterRelease }; } finally { restore(); }
}

await section("R 재검토 P1 — 이력 쓰기 결과 모름 = 잠금을 시한에 맡김(네 길)·성공·겹침·거절·읽기 실패는 지금처럼 풂", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  for (const path of historyPathsR(fx)) {
    if (path.refund) fx.env.REFUND_LINKS_ENABLED = "1";
    try {
      const fresh = async () => { setRow(fx, HISTORY("house-home"), BASE_HISTORY_R()); return { text: await path.open(), before: historyText(fx) }; };
      // 결과 모름(반영 뒤 응답 유실): 반영됐고, 풀기 호출 없이 잠금이 시한까지 남는다. 그동안 같은 길을 다시 = 바쁨.
      {
        const { text, before } = await fresh();
        const r = await lostAfter(isHistoryWriteR, () => traced(() => path.submit(text)));
        ok(r.fired && locTail(r.location) === path.codes.uncertain && historyText(fx) !== before && !releases(r.calls).length && lockKept(fx) && keptEvents(r.events).length === 1, `R ${path.label}: 결과 모름 = 반영됨·잠금을 시한에 맡긴다 (${locTail(r.location)} · 풀기 ${releases(r.calls).length})`);
        const again = await traced(async () => path.submit(await path.open()));
        ok(/busy$/.test(locTail(again.location)) && !historyWrites(again.calls).length, `R ${path.label}: 시한 안에 다시 = 바쁨·쓰기 0 (${locTail(again.location)})`);
        expireLock(fx);
      }
      // 성공
      {
        const { text, before } = await fresh();
        const r = await traced(() => path.submit(text));
        ok(locTail(r.location) === path.codes.saved && historyText(fx) !== before && releases(r.calls).length === 1 && lockFree(fx) && !keptEvents(r.events).length, `R ${path.label}: 성공 = 잠금을 지금처럼 푼다 (${locTail(r.location)})`);
      }
      // 겹침(읽은 뒤 다른 저장이 줄을 고침 → 고치기 0줄)
      {
        const { text } = await fresh();
        let raced = false;
        fx.db.__before_settings_write = () => { if (!raced) { raced = true; setRow(fx, HISTORY("house-home"), [...historyOf(fx), monthEntry("2026-04", { tag: "race" })]); } };
        let r;
        try { r = await traced(() => path.submit(text)); } finally { delete fx.db.__before_settings_write; }
        ok(raced && locTail(r.location) === path.codes.conflict && historyOf(fx).some((item) => item.month === "2026-04") && releases(r.calls).length === 1 && lockFree(fx) && !keptEvents(r.events).length, `R ${path.label}: 겹침 = 잠금을 지금처럼 푼다 (${locTail(r.location)})`);
      }
      // 분명한 거절(4xx — 쓰기를 보냈지만 반영되지 않음이 분명)
      {
        const { text, before } = await fresh();
        const r = await failingWith(400, isHistoryWriteR, () => traced(() => path.submit(text)));
        ok(locTail(r.location) === path.codes.failed && historyText(fx) === before && historyWrites(r.calls).length === 1 && releases(r.calls).length === 1 && lockFree(fx) && !keptEvents(r.events).length, `R ${path.label}: 쓰기 4xx = 잠금을 지금처럼 푼다 (${locTail(r.location)})`);
      }
      // 쓰기 전 읽기 실패(503 — 결과 모름 표시가 없는 조회 실패)
      {
        const { text, before } = await fresh();
        const r = await failing(isLockedHistoryReadR, () => traced(() => path.submit(text)));
        ok(locTail(r.location) === path.codes.failed && historyText(fx) === before && !historyWrites(r.calls).length && releases(r.calls).length === 1 && lockFree(fx) && !keptEvents(r.events).length, `R ${path.label}: 잠금 안 이력 읽기 실패 = 쓰기 0·잠금을 지금처럼 푼다 (${locTail(r.location)})`);
      }
    } finally { delete fx.env.REFUND_LINKS_ENABLED; }
  }
})));

await section("R 재검토 P1 — 결과 모름 뒤 시한 안의 가계부 지우기 = 바쁨, 늦은 넣기는 지우기보다 먼저 반영돼 함께 지워진다", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  // 관리 화면의 가계부 지우기(사용자 지우기와 같은 purgeHouseholdData — 같은 가계부 잠금 household-settings-rmw:<가계부> 안에서 지운다).
  fx.env.ADMIN_PASSWORD = "admin-v229158-review";
  fx.env.ADMIN_SESSION_SECRET = "admin-session-v229158-review";
  const login = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((login.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  const homeName = fx.db.households.find((row) => row.id === "house-home")?.name || "";
  const removeHousehold = () => traced(() => send(fx, "/admin/households/delete", { household_id: "house-home", confirm_name: homeName }, A));
  ok(Boolean(A) && Boolean(homeName), "R 관리자 로그인·지울 가계부 이름");
  // 이력이 없던 가계부의 첫 완료 — 넣기를 쥐고 있다(보낸 쪽에는 연결 오류 = 결과 모름).
  setRow(fx, HISTORY("house-home"), null);
  const page = await get(fx, P(JULY), fx.cookie);
  const hold = deferFirst(isHistoryWriteR);
  let a;
  try { a = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie)); } finally { hold.restore(); }
  ok(hold.held() && locTail(a.location) === "err=treasurer_complete_uncertain" && historyText(fx) === null && !releases(a.calls).length && lockKept(fx), `R 첫 완료의 넣기를 쥠 = 결과 모름·잠금을 시한에 맡긴다 (${locTail(a.location)})`);
  const early = await removeHousehold();
  ok(early.location === "/admin/households/house-home?err=admin_busy" && fx.db.households.some((row) => row.id === "house-home") && historyText(fx) === null, `R 시한 안의 가계부 지우기 = 바쁨(지우지 않음) (${early.location})`);
  const late = await hold.late();
  ok(late.status === 201 && historyOf(fx).length === 1 && historyOf(fx)[0].kind === "treasurer_v229157", `R 늦은 넣기가 지우기보다 먼저 반영된다 (${late.status})`);
  expireLock(fx);
  const removed = await removeHousehold();
  ok(removed.location === "/admin/households?msg=deleted" && !fx.db.households.some((row) => row.id === "house-home") && historyText(fx) === null, `R 시한 뒤 지우기 = 가계부와 늦게 반영된 이력 줄이 함께 지워진다 (${removed.location})`);
})));

await section("R 재검토 P1 장면 대조 — 결과를 아는 완료 뒤에는 가계부 지우기가 바로 된다", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  fx.env.ADMIN_PASSWORD = "admin-v229158-review";
  fx.env.ADMIN_SESSION_SECRET = "admin-session-v229158-review";
  const login = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((login.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  const homeName = fx.db.households.find((row) => row.id === "house-home")?.name || "";
  const saved = await traced(async () => send(fx, COMPLETE_POST, completeBody((await get(fx, P(JULY), fx.cookie)).text), fx.cookie));
  ok(locTail(saved.location) === "msg=treasurer_complete_saved" && releases(saved.calls).length === 1 && lockFree(fx), `R 대조: 완료 저장 = 잠금을 푼다 (${locTail(saved.location)})`);
  const removed = await send(fx, "/admin/households/delete", { household_id: "house-home", confirm_name: homeName }, A);
  ok(removed.location === "/admin/households?msg=deleted" && !fx.db.households.some((row) => row.id === "house-home") && historyText(fx) === null, `R 대조: 바로 지우기 = 지워진다 (${removed.location})`);
})));

await section("R 재검토 P2-a — 함께 보낸 조회 하나가 먼저 실패해도 나머지가 모두 끝난 뒤에 잠금을 푼다", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const period = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  const query = `${period}&set=1&basis=equal&p=user-bin&p=user-wifi`;
  // 나간 지출자 37명(점이 든 id — 한 사람에 한 호출, 완료 호출 = 몫 50): 이름 조회 하나는 400, 둘은 연결 오류(조회는 한 번 다시 보낸다).
  for (let i = 0; i < 37; i += 1) {
    const id = `dot.par.${i}`;
    fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname: `함께${i}`, created_at: "2026-01-01T00:00:00.000Z" });
    addTx(fx, "house-home", id, "2026-10-05", 1000, "점 지출");
  }
  addTx(fx, "house-home", "user-bin", "2026-10-06", 50000, "숙소");
  const page = await get(fx, P(query), fx.cookie);
  ok(Boolean(completeFormOf(page.text)), "R 37명 화면에 완료 폼");
  const lookupOf = ({ table, method, search }) => (table === "users" && method === "GET" ? (search.match(/id=eq\.(dot\.par\.\d+)/) || [])[1] || "" : "");
  for (const [label, wait] of [["연결 오류 둘이 곧바로", 0], ["연결 오류 둘이 20ms 뒤", 20]]) {
    setRow(fx, HISTORY("house-home"), null);
    const thrown = new Set();
    const plan = (req) => {
      const id = lookupOf(req);
      if (id === "dot.par.5") return { status: 400 };
      if ((id === "dot.par.10" || id === "dot.par.20") && !thrown.has(id)) { thrown.add(id); return { throwAfter: wait }; }
      return null;
    };
    const r = await inflightAtRelease(plan, () => traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie)));
    ok(/^err=treasurer_complete_(failed|unavailable)$/.test(locTail(r.location)) && !historyWrites(r.calls).length && historyText(fx) === null && r.calls.length <= 50, `R 이름 조회 400 + ${label} = 완료하지 못함·쓰기 0 (${locTail(r.location)}, ${r.calls.length} 호출)`);
    same([r.atRelease, r.afterRelease, releases(r.calls).length, lockFree(fx)], [[0], 0, 1, true], `R 이름 조회 400 + ${label} = 조회가 모두 끝난 뒤 잠금을 한 번 푼다(풀 때 날아가는 조회 0·풀기 뒤 조회 0)`);
  }
  // 리포트의 재현 그대로(400 은 곧바로, 연결 오류 둘은 n 마이크로 태스크 뒤 — n = 0~40 을 모두): 고치기 전 코드는 작업이 끝나 남겨 둔 몫을 돌려준 뒤 잠금 풀기를
  // 보내기 전에 다시 보내기 둘이 마지막 두 몫을 써, 한 시각(이 픽스처에서 n = 13)에서 호출 50·풀기 0·잠금 남음이었고, 그 뒤 시각(n = 14~22)에서는 풀기 뒤에
  // 다시 보내기가 나가거나 풀 때 이름 조회 둘이 날아가고 있었다. 어느 시각이든 조회가 모두 끝난 뒤 잠금을 한 번 풀어야 한다.
  const sweep = [];
  for (let hops = 0; hops <= 40; hops += 1) {
    setRow(fx, HISTORY("house-home"), null);
    const thrown = new Set();
    const plan = (req) => {
      const id = lookupOf(req);
      if (id === "dot.par.5") return { status: 400 };
      if ((id === "dot.par.10" || id === "dot.par.20") && !thrown.has(id)) { thrown.add(id); return { throwAfterHops: hops }; }
      return null;
    };
    const r = await inflightAtRelease(plan, () => traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie)));
    const fine = /^err=treasurer_complete_(failed|unavailable)$/.test(locTail(r.location)) && !historyWrites(r.calls).length && r.calls.length <= 50
      && JSON.stringify(r.atRelease) === "[0]" && r.afterRelease === 0 && releases(r.calls).length === 1 && lockFree(fx);
    if (!fine) sweep.push(`n=${hops}: ${locTail(r.location)}·호출 ${r.calls.length}·풀기 ${releases(r.calls).length}·풀 때 ${JSON.stringify(r.atRelease)}·풀기 뒤 ${r.afterRelease}·잠금 ${lockFree(fx) ? "풀림" : "남음"}`);
    if (!lockFree(fx)) expireLock(fx);
  }
  same(sweep, [], "R 이름 조회 400(곧바로) + 연결 오류 둘(0~40 마이크로 태스크 뒤) = 어느 시각이든 쓰기 0·조회가 모두 끝난 뒤 잠금을 한 번 푼다·잠금이 남지 않는다");
  // 다섯 갈래 읽기: 잠금 안 스위치 읽기 400·지출 읽기 20ms 늦게 / 명단 읽기 503·400·별명 읽기 20ms 늦게(명단 함수 안의 함께 보낸 읽기). 명단 읽기 400 은
  // 결합 조회 거절로 읽어 대체 조회(역시 400)로 넘어가며 Worker 메모리에 ‘결합 조회 없음’ 을 남긴다 — 장면이 끝나면 되돌린다(뒤 장면의 호출 수가 바뀌지 않게).
  const july = await get(fx, P(JULY), fx.cookie);
  const isAliasRead = ({ table, search }) => table === "accountbook_settings" && search.includes("member_aliases:house-home");
  const isRosterRead = ({ table, search }) => table === "household_members" && !search.includes("user_id=eq.");
  const embedMemory = globalThis.__AB_POSTGREST_EMBED_SUPPORT;
  const embedWas = embedMemory?.household_members_users;
  for (const [label, plan] of [
    ["스위치 읽기 400·지출 읽기 20ms 늦게", ({ table, search }) => (table === "accountbook_settings" && search.includes("treasurer_v229157:house-home") ? { status: 400 } : table === "transactions" ? { delay: 20 } : null)],
    ["명단 읽기 503·별명 읽기 20ms 늦게", (req) => (isRosterRead(req) ? { status: 503 } : isAliasRead(req) ? { delay: 20 } : null)],
    ["명단 읽기 400(결합 거절 → 대체 조회도 400)·별명 읽기 20ms 늦게", (req) => (isRosterRead(req) ? { status: 400 } : isAliasRead(req) ? { delay: 20 } : null)],
  ]) {
    setRow(fx, HISTORY("house-home"), null);
    let r;
    try { r = await inflightAtRelease(plan, () => traced(() => send(fx, COMPLETE_POST, completeBody(july.text), fx.cookie))); } finally { if (embedMemory) embedMemory.household_members_users = embedWas; }
    ok(/^err=treasurer_complete_/.test(locTail(r.location)) && !historyWrites(r.calls).length && historyText(fx) === null, `R 완료 — ${label} = 쓰기 0 (${locTail(r.location)})`);
    same([r.atRelease, r.afterRelease, releases(r.calls).length, lockFree(fx)], [[0], 0, 1, true], `R 완료 — ${label} = 읽기가 모두 끝난 뒤 잠금을 한 번 푼다`);
  }
  // 취소의 세 갈래 읽기: 역할 읽기 400·이력 읽기 20ms 늦게.
  setRow(fx, HISTORY("house-home"), BASE_HISTORY_R());
  const view = await get(fx, P(JULY), fx.cookie);
  const before = historyText(fx);
  const cancel = await inflightAtRelease(({ table, search }) => (table === "household_members" && search.includes("user_id=eq.") ? { status: 400 } : isLockedHistoryReadR({ table, method: "GET", search }) ? { delay: 20 } : null), () => traced(() => send(fx, HISTORY_POST, actBody(view.text, "t-r-1"), fx.cookie)));
  ok(/^err=treasurer_history_/.test(locTail(cancel.location)) && !historyWrites(cancel.calls).length && historyText(fx) === before, `R 취소 — 역할 읽기 400·이력 읽기 늦게 = 쓰기 0 (${locTail(cancel.location)})`);
  same([cancel.atRelease, cancel.afterRelease, releases(cancel.calls).length, lockFree(fx)], [[0], 0, 1, true], "R 취소 — 읽기가 모두 끝난 뒤 잠금을 한 번 푼다");
})));

await section("R 재검토 P2-b — 쓰기 응답이 요청한 줄 하나가 아니면 결과 모름·요청 열과 돌아온 key", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const KEY = "settlement_history:house-home";
  // 요청 열·Prefer 와 돌아온 본문(운영 PostgREST 꼴 [{"key":"…"}]): 첫 완료(넣기) → 취소(고치기).
  const bodies = [];
  const capture = (task) => {
    const restore = intercept(async ({ url, method, init, forward }) => {
      if (!url.pathname.startsWith("/rest/v1/") || !isHistoryWriteR(requestOf(url, method, init))) return null;
      const response = await forward();
      bodies.push(await response.clone().text());
      return response;
    });
    return (async () => { try { return await task(); } finally { restore(); } })();
  };
  setRow(fx, HISTORY("house-home"), null);
  const firstPage = await get(fx, P(JULY), fx.cookie);
  const first = await capture(() => traced(() => send(fx, COMPLETE_POST, completeBody(firstPage.text), fx.cookie)));
  const insert = historyWrites(first.calls);
  const firstRead = historyReads(first.calls);
  ok(locTail(first.location) === "msg=treasurer_complete_saved" && insert.length === 1 && insert[0].method === "POST" && paramOf(insert[0].search, "select") === "key" && paramOf(insert[0].search, "on_conflict") === null
    && /return=representation/.test(insert[0].prefer) && !/resolution=/.test(insert[0].prefer), `R 첫 완료의 넣기 = POST ?select=key · return=representation · 덮어쓰기 없음 (${insert[0]?.search} · ${insert[0]?.prefer})`);
  ok(firstRead.length === 1 && paramOf(firstRead[0].search, "select") === "value,updated_at" && paramOf(firstRead[0].search, "limit") === "1", `R 잠금 안 이력 읽기 = select=value,updated_at · limit=1 (${firstRead[0]?.search})`);
  const entry = historyOf(fx)[0];
  const view = await get(fx, P(JULY), fx.cookie);
  const cancel = await capture(() => traced(() => send(fx, HISTORY_POST, actBody(view.text, entry.id), fx.cookie)));
  const patch = historyWrites(cancel.calls);
  ok(locTail(cancel.location) === "msg=treasurer_history_cancelled" && patch.length === 1 && patch[0].method === "PATCH" && paramOf(patch[0].search, "select") === "key" && /^eq\./.test(paramOf(patch[0].search, "updated_at") || "")
    && /return=representation/.test(patch[0].prefer), `R 취소의 고치기 = PATCH ?updated_at=eq.<읽은 버전>&select=key · return=representation (${patch[0]?.search} · ${patch[0]?.prefer})`);
  same(bodies, [JSON.stringify([{ key: KEY }]), JSON.stringify([{ key: KEY }])], "R 넣기·고치기의 돌아온 본문 = 요청한 key 한 줄(운영 PostgREST 꼴)");
  // 예상 밖의 2xx — 저장소에 닿지 않은 채(이력 그대로) 그 응답을 받는다: 결과 모름(새로 고침 길)·잠금을 시한에 맡긴다.
  const answer = (status, body, type = "application/json") => () => new Response(body, { status, headers: { "content-type": type } });
  const patchBodies = [["[null]", answer(200, "[null]")], ["다른 key", answer(200, JSON.stringify([{ key: "settlement_history:other" }]))], ["key 없는 줄", answer(200, "[{}]")], ["줄 둘", answer(200, JSON.stringify([{ key: KEY }, { key: KEY }]))], ["HTML 200", answer(200, "<html><body>ok</body></html>", "text/html")]];
  const insertBodies = [["[null]", answer(201, "[null]")], ["다른 key", answer(201, JSON.stringify([{ key: "settlement_history:other" }]))], ["빈 배열", answer(201, "[]")], ["빈 본문", answer(201, "")], ["HTML 200", answer(200, "<html><body>ok</body></html>", "text/html")]];
  const [treasurer, , month] = historyPathsR(fx);
  for (const path of [treasurer, month]) {
    for (const [shape, base, list] of [["고치기(줄 있음)", BASE_HISTORY_R, patchBodies], ["넣기(줄 없음)", () => null, insertBodies]]) {
      for (const [label, make] of list) {
        setRow(fx, HISTORY("house-home"), base());
        const text = await path.open();
        const before = historyText(fx);
        const r = await answering(isHistoryWriteR, make, () => traced(() => path.submit(text)));
        ok(locTail(r.location) === path.codes.uncertain && historyText(fx) === before && historyWrites(r.calls).length === 1 && !releases(r.calls).length && lockKept(fx), `R ${path.label} ${shape}: 2xx + ${label} = 결과 모름·잠금을 시한에 맡긴다 (${locTail(r.location)})`);
        expireLock(fx);
      }
    }
  }
})));

// Codex 재검토 검사 코드 1: 이 검사의 버전 장면들이 기대는 픽스처 계약 자체를 운영(BEFORE UPDATE 트리거)과 같게 둔다. 저장소 주소로 바로 보낸다(앱을 거치지 않음).
await section("R 재검토 검사 코드 1 — 픽스처: 심은 버전 줄의 병합·보통 고치기는 새 버전, 가져오기 보호는 실제로 고칠 줄에", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  const rest = async (search, init = {}) => {
    const res = await fetch(`https://mock.supabase.co/rest/v1/accountbook_settings${search}`, { ...init, headers: { "content-type": "application/json", ...(init.headers || {}) } });
    const text = await res.text();
    let body = text;
    try { body = JSON.parse(text); } catch (_) {}
    return { status: res.status, body };
  };
  const readRow = async (key) => (await rest(`?key=eq.${encodeURIComponent(key)}&select=value,updated_at&limit=1`)).body?.[0] ?? null;
  const versionedPatch = (key, version, value) => rest(`?key=eq.${encodeURIComponent(key)}&updated_at=eq.${encodeURIComponent(version)}&select=key`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value }) });
  const SEEDED = "2026-03-01T00:00:00.000001+00:00";
  // (가) 버전 A 읽기 → 다른 값 병합 넣기(또는 보통 고치기) → A 로 고치기 = 0줄, 그사이 저장된 값이 남는다. 예전 픽스처는 updated_at 칸을 넣어 심은 줄의 그 칸을
  // 그대로 두어 지난 버전의 고치기가 그사이 값을 덮어썼다. 처음 심은 값은 첫 고침 전까지는 그대로 읽힌다(관리 기록처럼 그 시각을 그리는 줄).
  for (const [label, write] of [
    ["병합 넣기", (key) => rest("?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key, value: "B" }) })],
    ["보통 고치기", (key) => rest(`?key=eq.${encodeURIComponent(key)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ value: "B" }) })],
  ]) {
    const key = `v229158_fixture_probe:${label === "병합 넣기" ? "merge" : "patch"}`;
    fx.db.accountbook_settings.push({ key, value: "A", updated_at: SEEDED, created_at: "2026-03-01T00:00:00.000Z" });
    const first = await readRow(key);
    const wrote = await write(key);
    const after = await readRow(key);
    const stale = await versionedPatch(key, SEEDED, "C");
    const fresh = await versionedPatch(key, after?.updated_at || "", "D");
    same([first, wrote.status >= 200 && wrote.status < 300, after?.value, typeof after?.updated_at === "string" && after.updated_at !== SEEDED, stale.status, stale.body, fresh.body, rowOf(fx, key)?.value],
      [{ value: "A", updated_at: SEEDED }, true, "B", true, 200, [], [{ key }], "D"],
      `R 검사 코드 1: updated_at 을 넣어 심은 줄 — ${label} 뒤에는 새 버전이라 지난 버전의 고치기는 0줄(그사이 값이 남음)·새 버전의 고치기는 그 줄`);
  }
  // (나) 가져오기 보호(운영 트리거 — P0001)는 버전 확인 고치기가 실제로 고칠 줄에 건다. 예전 픽스처는 보호가 주소의 updated_at 을 줄의 칸으로 견주어
  // (칸 없이 심은 줄 = 대상 0) 걸리지 않았고, 실제 고치기는 버전이 맞는 그 줄을 고쳤다.
  {
    const key = "my_import_source_v22955:house-home:fixture-probe";
    fx.db.accountbook_settings.push({ key, value: "{}", created_at: "2026-03-01T00:00:00.000Z" });
    const read = await readRow(key);
    const refused = await versionedPatch(key, read?.updated_at || "", "{\"x\":1}");
    same([typeof read?.updated_at === "string" && read.updated_at !== "", refused.status, refused.body?.code, rowOf(fx, key)?.value], [true, 400, "P0001", "{}"],
      "R 검사 코드 1: 가져오기 출처 줄(updated_at 칸 없이 심음)을 읽은 버전으로 고치기 = P0001 거절·값 그대로");
    const missed = await versionedPatch(key, "2020-01-01T00:00:00.000001+00:00", "{\"x\":2}");
    same([missed.status, missed.body, rowOf(fx, key)?.value], [200, [], "{}"], "R 검사 코드 1: 버전이 맞지 않는 고치기 = 대상 0줄(보호도 걸리지 않음)·값 그대로");
  }
})));

await section("R 재검토 P2-c — 지금 달 정산 완료(두 길)도 반영 뒤 응답 유실은 결과 모름", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  for (const refund of [false, true]) {
    if (refund) fx.env.REFUND_LINKS_ENABLED = "1";
    try {
      for (const [shape, base] of [["넣기(줄 없음)", null], ["고치기(2건)", [monthEntry("2026-05"), monthEntry("2026-06")]]]) {
        setRow(fx, HISTORY("house-home"), base);
        const settle = (await get(fx, S(JULY), fx.cookie)).text;
        const r = await lostAfter(isHistoryWriteR, () => traced(() => send(fx, "/my/settlement/save", settleBody(settle), fx.cookie)));
        const list = historyOf(fx);
        ok(r.fired && locTail(r.location) === "err=settlement_history_uncertain" && list.length === (base ? 3 : 1) && list.at(-1)?.month === "2026-07" && !releases(r.calls).length && lockKept(fx), `R 지금 달 정산 완료${refund ? "(환불 길)" : ""} ${shape}: 반영 뒤 응답 유실 = 결과 모름(반영됨 ${list.length}건)·잠금을 시한에 맡긴다 (${locTail(r.location)})`);
        const shown = await get(fx, r.location, fx.cookie);
        ok(settleErrorOf(shown.text) === SETTLE_UNCERTAIN && !shown.text.includes("정산 완료 이력을 저장하지 못했습니다"), `R 지금 달 정산 완료${refund ? "(환불 길)" : ""} ${shape}: 결과 모름 문장(‘저장하지 못함’ 으로 단정하지 않는다)`);
        expireLock(fx);
      }
    } finally { delete fx.env.REFUND_LINKS_ENABLED; }
  }
})));

await section("Q 이름 조회 재시도·명단 대체 조회 = 남겨 둔 몫으로 잠금을 한 번 푼다", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const period = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  const query = `${period}&set=1&basis=equal&p=user-bin&p=user-wifi`;
  // 나간 지출자 37명(점이 든 id — 한 사람에 한 호출): 완료 호출이 몫(50)과 같다. 이름 GET 하나가 연결 오류로 다시 보내지면 한 호출이 모자란다.
  for (let i = 0; i < 37; i += 1) {
    const id = `dot.retry.${i}`;
    fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname: `다시${i}`, created_at: "2026-01-01T00:00:00.000Z" });
    addTx(fx, "house-home", id, "2026-10-05", 1000, "점 지출");
  }
  addTx(fx, "house-home", "user-bin", "2026-10-06", 50000, "숙소");
  const page = await get(fx, P(query), fx.cookie);
  ok(Boolean(completeFormOf(page.text)), "Q 재시도: 37명 화면에 완료 폼(완료 호출 = 몫 50)");
  const r = await throwingOnce(({ table, method, search }) => table === "users" && method === "GET" && search.includes("dot.retry."), () => traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie)));
  ok(r.thrown && locTail(r.location) === "err=treasurer_complete_unavailable" && !historyWrites(r.calls).length && historyText(fx) === null, `Q 이름 GET 재시도 = 다시 보내기 전에 막혀 완료하지 못함·쓰기 0 (${locTail(r.location)})`);
  ok(releases(r.calls).length === 1 && lockFree(fx) && r.calls.length <= 50, `Q 이름 GET 재시도 = 잠금을 한 번 풀고 잠금이 남지 않는다 (풀기 ${releases(r.calls).length}·호출 ${r.calls.length})`);
  dbCalls["완료(이름 GET 재시도 — 37명)"] = r.calls.length;
  const fine = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
  ok(locTail(fine.location) === "msg=treasurer_complete_saved" && fine.calls.length === 50 && releases(fine.calls).length === 1 && lockFree(fx), `Q 장면 대조: 재시도가 없으면 50 호출로 저장하고 잠금을 푼다 (${locTail(fine.location)}, ${fine.calls.length})`);
  setRow(fx, HISTORY("house-home"), null);
  // 구성원·사용자 결합 조회를 쓸 수 없는 곳: 명단의 사용자 줄을 따로 찾는다(점이 든 id 의 조회 전용 구성원 39명 = 39 호출). 화면은 같은 셈으로 폼 대신 까닭 한 줄,
  // 몫을 60 으로 올린 화면에서 받은 폼을 몫 50 인 완료로 보내면 명단 조회가 남은 몫을 넘기 전에 막혀 잠금을 한 번 푼다.
  fx.db.transactions = fx.db.transactions.filter((row) => !row.transaction_date.startsWith("2026-10"));
  addTx(fx, "house-home", "user-bin", "2026-10-06", 50000, "숙소");
  for (let i = 0; i < 39; i += 1) {
    const id = `dot.viewer.${i}`;
    fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname: `보기${i}`, created_at: "2026-01-01T00:00:00.000Z" });
    addMember(fx, "house-home", id, "viewer", `2026-07-1${i % 10}T00:00:00.000Z`);
  }
  const embedMemory = globalThis.__AB_POSTGREST_EMBED_SUPPORT;
  const embedWas = embedMemory?.household_members_users;
  if (embedMemory) embedMemory.household_members_users = false;
  try {
    const plain = await traced(() => get(fx, P(query), fx.cookie));
    dbCalls["화면(결합 조회 없음 — 조회 전용 구성원 39명)"] = plain.calls.length;
    // Codex 재검토 P2-d: 원인이 가계부 명단(구성원마다 사용자 줄 조회)이면 ‘기간을 줄여’ 가 아니라 그 까닭을 쓴다(기록은 하루 한 건뿐이다).
    ok(plain.status === 200 && !completeFormOf(plain.text) && completeCardOf(plain.text).includes(`<p class="tsMuted">${EXPECTED_158.complete_hidden_roster}</p>`) && !completeCardOf(plain.text).includes(EXPECTED_158.complete_hidden_budget) && plain.calls.length <= 50, `Q 결합 조회 없음·구성원 39명 = 화면은 폼 대신 명단 까닭 한 줄 (화면 ${plain.calls.length} 호출)`);
    fx.env.DB_CALL_BUDGET = "60";
    const wide = await get(fx, P(query), fx.cookie);
    delete fx.env.DB_CALL_BUDGET;
    const r2 = await traced(() => send(fx, COMPLETE_POST, completeBody(wide.text), fx.cookie));
    dbCalls["완료(결합 조회 없음 — 조회 전용 구성원 39명)"] = r2.calls.length;
    ok(Boolean(completeFormOf(wide.text)) && locTail(r2.location) === "err=treasurer_complete_unavailable" && !historyWrites(r2.calls).length && historyText(fx) === null, `Q 결합 조회 없음·구성원 39명의 완료 = 완료하지 못함·쓰기 0 (${locTail(r2.location)})`);
    ok(releases(r2.calls).length === 1 && lockFree(fx) && r2.calls.length <= 50, `Q 결합 조회 없음·구성원 39명 = 잠금을 한 번 풀고 잠금이 남지 않는다 (풀기 ${releases(r2.calls).length}·호출 ${r2.calls.length})`);
  } finally {
    if (embedMemory) embedMemory.household_members_users = embedWas;
    delete fx.env.DB_CALL_BUDGET;
  }
})));

await section("Q 엄격한 총무 항목 판정·읽을 수 없는 원소", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  // month 칸이 붙은 총무 꼴(손상 항목 — 환불 잠금은 그 달을 완료로 본다): 취소·지우기 = 달 정산처럼 거절, 이력 칸에 단추 없이 보이고, 겹침 알림·중복 판정에 쓰지 않는다.
  const first = await get(fx, P(JULY), fx.cookie);
  const digest = fieldsOf(completeFormOf(first.text)).get("preview_digest");
  const damaged = { ...treasurerEntry("t-q-month", { unit: "month", start: "2026-07-01", end: "2026-07-31", total: 248600 }), month: "2026-07", rows_digest: digest };
  const damagedCancelled = { ...treasurerEntry("t-q-month-c", { unit: "month", start: "2026-07-01", end: "2026-07-31", status: "cancelled" }), month: "2026-07" };
  // 지문이 다른(지금 화면의 것이 아닌) 손상 완료 항목 — 겹침 알림이 엄격한 판정을 쓰는지 본다(위 damaged 는 지금 화면과 지문이 같아 ‘방금 완료한 같은 정산’ 으로도 빠진다).
  const damagedOther = { ...treasurerEntry("t-q-month-p", { unit: "period", start: "2026-07-10", end: "2026-07-12", at: "2026-08-05T03:00:00.000Z" }), month: "2026-07" };
  const strictOne = treasurerEntry("t-q-ok", { name: "정상 행사", at: "2026-08-20T03:00:00.000Z" });
  setRow(fx, HISTORY("house-home"), [damaged, damagedCancelled, damagedOther, strictOne]);
  eq(R.settlementMonthCompleted([damaged], "2026-07"), true, "Q month 칸이 붙은 총무 꼴 = 환불 잠금이 그 달을 완료로 본다(그래서 바꾸면 안 된다)");
  const view = await get(fx, P(JULY), fx.cookie);
  same(historyRowsOf(view.text).map((row) => `${row.name}|${row.state}|${row.act}`), ["정상 행사 (07/04~07/06)|완료|cancel", "07/10~07/12|완료|", "2026-07|취소됨|", "2026-07|완료|"], "Q 엄격한 판정 밖 총무 꼴 = 이력 칸에 단추 없이 보인다(정상 항목만 단추)");
  same(notesOf(view.text).filter((text) => text.startsWith("이 기간과")), ["이 기간과 겹치는 완료 정산이 있어요: 총무 정산 ‘정상 행사’(07/04~07/06)."], "Q 엄격한 판정 밖 총무 꼴 = 겹침 알림에 들지 않는다(정상 항목만)");
  ok(Boolean(completeFormOf(view.text)), "Q 엄격한 판정 밖 총무 꼴이 있어도 완료 폼은 그대로");
  const before = historyText(fx);
  for (const [label, entryId, action] of [["완료 상태 취소", "t-q-month", "cancel"], ["취소 상태 지우기", "t-q-month-c", "delete"]]) {
    const body = actBody(view.text, "t-q-ok");
    body.set("entry", entryId);
    body.set("action", action);
    const r = await traced(() => send(fx, HISTORY_POST, body, fx.cookie));
    ok(locTail(r.location) === "err=treasurer_history_month" && !historyWrites(r.calls).length && historyText(fx) === before, `Q month 칸이 붙은 총무 꼴 ${label} = 거절·쓰기 0 (${locTail(r.location)})`);
  }
  const dupCheck = await traced(() => send(fx, COMPLETE_POST, completeBody(view.text), fx.cookie));
  ok(locTail(dupCheck.location) === "msg=treasurer_complete_saved" && historyOf(fx).length === 5, `Q 같은 지문의 손상 항목은 중복 판정에 쓰지 않는다(정상 완료가 저장됨) (${locTail(dupCheck.location)})`);
  // 읽을 수 없는 원소(지금 달 정산 항목·완료 달 표식·엄격한 총무 항목이 아닌 것)가 섞인 이력 = 총무 완료·취소·지우기 모두 쓰지 않는다(원본 그대로·안내).
  const odd = [
    ["null", null], ["숫자", 7], ["글", "줄"], ["배열", [1]], ["다른 객체", { foo: 1 }],
    ["month 없는 다른 판 총무 꼴", { ...treasurerEntry("t-q-v2"), treasurer_schema: 2 }],
    ["month 없는 총무 꼴(상태 모름)", { ...treasurerEntry("t-q-st"), status: "paused" }],
    ["month 꼴이 틀린 달 항목", { ...monthEntry("2026-06"), month: "2026-6" }],
    // Codex 재검토 P2-g: 알아보는 기준 = 단추·보관 기준(총무 id 는 단추와 같은 검사, 완료 달 표식은 유효한 month).
    ["id 가 공백인 총무 꼴", { ...treasurerEntry("t-q-blank"), id: " " }],
    ["id 가 161자인 총무 꼴", { ...treasurerEntry("t-q-long"), id: "a".repeat(161) }],
    ["month 없는 완료 달 표식", { kind: "settlement_month_completed", status: "completed" }],
    ["month 꼴이 틀린 완료 달 표식", { kind: "settlement_month_completed", month: "2026-13", status: "completed" }],
  ];
  for (const [label, item] of odd) {
    setRow(fx, HISTORY("house-home"), [monthEntry("2026-06"), item, strictOne, { ...treasurerEntry("t-q-gone", { status: "cancelled", at: "2026-08-21T03:00:00.000Z" }) }]);
    const oddBefore = historyText(fx);
    const page = await get(fx, P(JULY), fx.cookie);
    const c = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
    const cancel = await traced(() => send(fx, HISTORY_POST, actBody(page.text, "t-q-ok"), fx.cookie));
    const del = await traced(() => send(fx, HISTORY_POST, actBody(page.text, "t-q-gone"), fx.cookie));
    ok(locTail(c.location) === "err=treasurer_complete_unrecognized" && locTail(cancel.location) === "err=treasurer_history_unrecognized" && locTail(del.location) === "err=treasurer_history_unrecognized"
      && ![c, cancel, del].some((r) => historyWrites(r.calls).length) && historyText(fx) === oddBefore && lockFree(fx), `Q 읽을 수 없는 원소(${label}) = 완료·취소·지우기 쓰지 않음·원본 그대로 (${locTail(c.location)} · ${locTail(cancel.location)} · ${locTail(del.location)})`);
    if (label === "null") {
      eq(errorOf((await get(fx, c.location, fx.cookie)).text), EXPECTED_158.complete_unrecognized, "Q 완료 — 읽을 수 없는 원소 문장");
      eq(errorOf((await get(fx, cancel.location, fx.cookie)).text), EXPECTED_158.history_unrecognized, "Q 취소·지우기 — 읽을 수 없는 원소 문장");
      // 지금 달 정산 완료의 동작은 그대로(원소 확인 없음 — 버전 확인만 더함): 같은 이력에서 저장된다.
      const m = await send(fx, "/my/settlement/save", settleBody((await get(fx, S(JULY), fx.cookie)).text), fx.cookie);
      ok(locTail(m.location) === "msg=settlement_completed" && historyOf(fx).length === 5 && historyOf(fx)[1] === null, `Q 지금 달 정산 완료는 그대로(읽을 수 없는 원소가 있어도 저장) (${locTail(m.location)})`);
    }
  }
  // Codex 재검토 P2-g (1): id 가 " " 인 완료 항목이 지금 화면과 같은 지문이다 — 예전에는 새 완료를 중복으로 막는데 [취소] 단추가 없어 풀 길이 없었다. 이제
  // 알아볼 수 없는 원소라 완료는 쓰지 않고 그 사실을 알린다(원본 그대로), 이력 칸에는 단추 없이 보인다.
  {
    const blank = { ...treasurerEntry("t-q-blank", { unit: "month", start: "2026-07-01", end: "2026-07-31", total: 248600 }), id: " ", rows_digest: digest };
    setRow(fx, HISTORY("house-home"), [blank]);
    const blankBefore = historyText(fx);
    const page = await get(fx, P(JULY), fx.cookie);
    const r = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
    ok(locTail(r.location) === "err=treasurer_complete_unrecognized" && !historyWrites(r.calls).length && historyText(fx) === blankBefore, `Q id 가 공백인 같은 지문의 완료 항목 = 중복이 아니라 읽을 수 없는 원소·쓰기 0 (${locTail(r.location)})`);
    same(historyRowsOf(page.text).map((row) => `${row.name}|${row.state}|${row.act}`), ["2026-07|완료|"], "Q id 가 공백인 항목 = 이력 칸에 단추 없이 보인다");
  }
  // Codex 재검토 P2-g (2): month 없는 완료 달 표식 + 달 항목 29건(30건) — 예전에는 쓰기 전 검사를 지나 새 완료가 저장되며 30건 정리에서 그 표식이 사라졌다.
  {
    setRow(fx, HISTORY("house-home"), [{ kind: "settlement_month_completed", status: "completed" }, ...Array.from({ length: 29 }, (_, i) => monthEntry(`2024-${String(1 + (i % 12)).padStart(2, "0")}`, { tag: `m${i}` }))]);
    const markerBefore = historyText(fx);
    const page = await get(fx, P(JULY), fx.cookie);
    const r = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
    ok(locTail(r.location) === "err=treasurer_complete_unrecognized" && !historyWrites(r.calls).length && historyText(fx) === markerBefore && historyOf(fx).length === 30, `Q month 없는 표식 + 29건 = 완료하지 않고 원본 30건 그대로 (${locTail(r.location)})`);
  }
  // 장면 대조: 알아보는 원소만이면 완료·취소·지우기가 된다.
  setRow(fx, HISTORY("house-home"), [monthEntry("2026-06"), { kind: "settlement_month_completed", month: "2025-01", status: "completed" }, strictOne, treasurerEntry("t-q-gone", { status: "cancelled", at: "2026-08-21T03:00:00.000Z" })]);
  const fine = await get(fx, P(JULY), fx.cookie);
  const fc = await send(fx, COMPLETE_POST, completeBody(fine.text), fx.cookie);
  const fcancel = await send(fx, HISTORY_POST, actBody(fine.text, "t-q-ok"), fx.cookie);
  const fdel = await send(fx, HISTORY_POST, actBody(fine.text, "t-q-gone"), fx.cookie);
  same([locTail(fc.location), locTail(fcancel.location), locTail(fdel.location)], ["msg=treasurer_complete_saved", "msg=treasurer_history_cancelled", "msg=treasurer_history_deleted"], "Q 장면 대조: 달 항목·완료 달 표식·엄격한 총무 항목만이면 완료·취소·지우기가 된다");
})));

await section("Q 32 KB 경계(취소 칸 자리)·큰 항목 30건", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  // 완료할 때의 상한 = 32 KB − 취소 칸 자리(사용자 id 의 가장 긴 꼴 160자 × UTF-8 3바이트와 ISO 시각 24자의 두 칸) — 검사 안에서 따로 셈한다.
  const ROOM = Buffer.byteLength(`,"cancelled_by":${JSON.stringify("가".repeat(160))},"cancelled_at":"2026-01-01T00:00:00.000Z"`, "utf8");
  const CAP = 32768 - ROOM;
  const bytesOf = (item) => Buffer.byteLength(JSON.stringify(item), "utf8");
  const period = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  for (let i = 0; i < 120; i += 1) {
    const id = `qcap-${String(i).padStart(4, "0")}`;
    fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname: `${"길".repeat(13)}${i}`, created_at: "2026-01-01T00:00:00.000Z" });
    addTx(fx, "house-home", id, "2026-10-05", 1000, "나간 사람 지출");
  }
  addTx(fx, "house-home", "user-bin", "2026-10-06", 50000, "숙소");
  const query = `${period}&set=1&basis=equal&p=user-bin&p=user-wifi`;
  const page = await get(fx, P(query), fx.cookie);
  // 메모로 항목 크기를 1바이트 단위로 맞춘다(한글 3바이트·é 2바이트·a 1바이트, 160 단위 안).
  const noteOf = (bytes) => { const x = Math.floor(bytes / 3); const r = bytes % 3; return `${"가".repeat(x)}${r === 1 ? "a" : r === 2 ? "é" : ""}`; };
  const probe = await send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie);
  const s0 = bytesOf(historyOf(fx)[0] || {});
  ok(locTail(probe.location) === "msg=treasurer_complete_saved" && s0 < CAP && CAP - s0 <= 479, `Q 경계: 메모 없는 항목 ${s0} 바이트 — 메모로 상한 ${CAP} 까지 맞출 수 있다 (취소 칸 자리 ${ROOM})`);
  setRow(fx, HISTORY("house-home"), null);
  const over = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text, { note: noteOf(CAP - s0 + 1) }), fx.cookie));
  ok(locTail(over.location) === "err=treasurer_complete_too_large" && !historyWrites(over.calls).length && historyText(fx) === null, `Q 경계: 상한 + 1 바이트(${CAP + 1}) = 거절·쓰기 0 (${locTail(over.location)})`);
  const exact = await send(fx, COMPLETE_POST, completeBody(page.text, { note: noteOf(CAP - s0) }), fx.cookie);
  const edge = historyOf(fx)[0] || {};
  ok(locTail(exact.location) === "msg=treasurer_complete_saved" && bytesOf(edge) === CAP && edge.note.length <= 160, `Q 경계: 상한 그대로(${CAP}) = 저장 (${locTail(exact.location)}, ${bytesOf(edge)} 바이트·메모 ${edge.note?.length} 단위)`);
  // 상한 경계의 항목을 가장 긴 id(160자)의 관리자가 취소한다 → 취소 칸이 붙어도 32 KB 안(딱 32,768). 취소는 크기로 거절하지 않는다.
  const LONG = "가".repeat(160);
  addUser(fx, LONG, "긴아이디");
  addMember(fx, "house-home", LONG, "admin");
  const longCookie = await fx.cookieFor(LONG);
  // 구성원이 늘어 명단·후보가 바뀌었다 — 아래 새 완료는 다시 연 화면의 폼으로 보낸다(항목 크기는 같다: 그 관리자는 참여자·지출자가 아니다).
  const pageAfter = await get(fx, P(query), fx.cookie);
  const longView = await get(fx, P(query), longCookie);
  const cancel = await send(fx, HISTORY_POST, actBody(longView.text, edge.id), longCookie);
  const cancelled = historyOf(fx).find((item) => item.id === edge.id) || {};
  ok(locTail(cancel.location) === "msg=treasurer_history_cancelled" && cancelled.cancelled_by === LONG && bytesOf(cancelled) <= 32768, `Q 경계 항목을 가장 긴 id 로 취소 = 32 KB 안 (${locTail(cancel.location)}, ${bytesOf(cancelled)} 바이트)`);
  eq(bytesOf(cancelled), 32768, "Q 취소 칸 자리는 가장 긴 꼴에 딱 맞는다(32,768 바이트)");
  // 큰 항목 30건(모두 상한 근처) — 이력 칸에서 모두 닿고(최근 10건 + 접힌 칸 20건, 단추 포함), 가장 오래된 것을 취소해도 32 KB 안, 새 완료(31번째)는 30건으로
  // 자르며 잘려 나간 총무 항목은 완료 달 표식을 남기지 않는다.
  const big = Array.from({ length: 30 }, (_, i) => ({ ...edge, status: "completed", cancelled_by: undefined, cancelled_at: undefined, id: `00000000-0000-4000-8000-0000000000${String(i).padStart(2, "0")}`, rows_digest: `${String(i).padStart(2, "0")}${"b".repeat(30)}`, completed_at: `2026-09-${String(1 + i).padStart(2, "0")}T03:00:00.000Z` }))
    .map((item) => JSON.parse(JSON.stringify(item)));
  ok(big.every((item) => bytesOf(item) <= CAP + 1), `Q 큰 항목 30건 = 하나하나가 상한 근처 (${Math.min(...big.map(bytesOf))}~${Math.max(...big.map(bytesOf))} 바이트)`);
  setRow(fx, HISTORY("house-home"), big);
  const bigView = await get(fx, P(query), longCookie);
  const recent = historyRowsOf(bigView.text, "recent");
  const older = historyRowsOf(bigView.text, "older");
  ok(recent.length === 10 && older.length === 20 && [...recent, ...older].every((row) => row.act === "cancel") && historyOlderOf(bigView.text)?.summary === "이전 총무 정산 20건", `Q 큰 항목 30건 = 표 10건 + 접힌 칸 20건, 모두 [취소] (${recent.length}·${older.length})`);
  const oldest = big[0].id;
  const cancelOld = await send(fx, HISTORY_POST, actBody(bigView.text, oldest), longCookie);
  const oldCancelled = historyOf(fx).find((item) => item.id === oldest) || {};
  ok(locTail(cancelOld.location) === "msg=treasurer_history_cancelled" && oldCancelled.status === "cancelled" && bytesOf(oldCancelled) <= 32768, `Q 큰 항목 30건: 접힌 칸의 가장 오래된 것 취소 = 32 KB 안 (${bytesOf(oldCancelled)} 바이트)`);
  const added = await send(fx, COMPLETE_POST, completeBody(pageAfter.text, { note: noteOf(CAP - s0) }), fx.cookie);
  const after = historyOf(fx);
  ok(locTail(added.location) === "msg=treasurer_complete_saved" && after.length === 30 && !after.some((item) => item.id === oldest) && !after.some((item) => item.kind === "settlement_month_completed") && after.every((item) => bytesOf(item) <= 32768) && bytesOf(after[29]) === CAP, `Q 큰 항목 30건 + 새 완료 = 30건으로 자름(가장 오래된 총무 항목이 표식 없이 빠짐)·모두 32 KB 안 (${locTail(added.location)}, ${after.length}건)`);
})));

await section("Q 11번째 이후 총무 항목 — 접힌 칸에서 취소·중복 안내가 그 항목을 알아보게", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const page = await get(fx, P(JULY), fx.cookie);
  const digest = fieldsOf(completeFormOf(page.text)).get("preview_digest");
  // 가장 오래된(11번째) 총무 항목이 지금 화면과 같은 지문의 완료 상태다 — 새 완료를 중복으로 막는다.
  const eleven = [
    treasurerEntry("t-q11-old", { unit: "month", start: "2026-07-01", end: "2026-07-31", digest, total: 248600, at: "2026-08-01T03:00:00.000Z" }),
    ...Array.from({ length: 10 }, (_, i) => treasurerEntry(`t-q11-${String(i).padStart(2, "0")}`, { name: `행사${i}`, start: "2026-03-01", end: "2026-03-02", at: `2026-08-${String(10 + i).padStart(2, "0")}T03:00:00.000Z` })),
  ];
  setRow(fx, HISTORY("house-home"), eleven);
  const dup = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
  ok(locTail(dup.location) === "msg=treasurer_complete_duplicate&dup=t-q11-old" && !historyWrites(dup.calls).length, `Q 11번째 항목과 같은 조건 = 중복·찾은 항목 id (${locTail(dup.location)})`);
  // Codex 재검토 P2-e: POST 와 돌아온 GET 사이에 지출이 1원 바뀌고, 바뀐 금액의 지문과 같은 다른 완료 항목(최근 10건 안)이 생겼다 — 돌아온 화면은 다시 셈한
  // 지문이 아니라 POST 가 찾은 그 항목(dup)을 알리고 펼친다(예전: 다른 항목의 완료일을 알리고 그 항목은 접힌 채).
  {
    const july = fx.db.transactions.find((row) => row.household_id === "house-home" && row.type === "expense" && row.transaction_date.startsWith("2026-07"));
    july.amount += 1;
    const changedDigest = fieldsOf(completeFormOf((await get(fx, P(JULY), fx.cookie)).text)).get("preview_digest");
    setRow(fx, HISTORY("house-home"), [...eleven, treasurerEntry("t-q11-new", { unit: "month", start: "2026-07-01", end: "2026-07-31", digest: changedDigest, total: 248601, at: "2026-08-25T03:00:00.000Z" })]);
    const moved = await get(fx, dup.location, fx.cookie);
    ok(/^[0-9a-f]{32}$/.test(changedDigest || "") && changedDigest !== digest && okOf(moved.text) === `${EXPECTED_158.complete_duplicate} 이미 있는 정산: ‘2026-07’ · 완료일 2026-08-01.` && historyOlderOf(moved.text)?.open === true, `Q 사이에 지출이 바뀌어도 POST 가 찾은 그 항목을 알리고 펼친다 (‘${okOf(moved.text)}’)`);
    // 조건이 길어 계산하지 않고 돌아온 화면(hold=1 — 돌아갈 주소의 마지막 대안)에서도 같은 항목을 알리고 펼친다(예전: 알림·펼침 없음).
    const held = await get(fx, P(`household_id=house-home&month=2026-07&unit=month&hold=1&msg=treasurer_complete_duplicate&dup=t-q11-old`), fx.cookie);
    ok(!completeFormOf(held.text) && okOf(held.text) === `${EXPECTED_158.complete_duplicate} 이미 있는 정산: ‘2026-07’ · 완료일 2026-08-01.` && historyOlderOf(held.text)?.open === true, `Q hold=1 로 돌아온 화면도 그 항목을 알리고 펼친다 (‘${okOf(held.text)}’)`);
    // 찾지 못하는 id·꼴이 틀린 id·dup 이 둘 = 일반 문장만(접힌 칸은 닫힌 채).
    for (const [label, tail] of [["없는 id", "dup=t-q11-none"], ["앞뒤 공백 id", "dup=%20t-q11-old"], ["dup 둘", "dup=t-q11-old&dup=t-q11-00"]]) {
      const plain = await get(fx, P(`${JULY}&msg=treasurer_complete_duplicate&${tail}`), fx.cookie);
      ok(okOf(plain.text) === EXPECTED_158.complete_duplicate && historyOlderOf(plain.text)?.open === false, `Q 중복 안내 — ${label} = 일반 문장만 (‘${okOf(plain.text)}’)`);
    }
    july.amount -= 1;
    setRow(fx, HISTORY("house-home"), eleven);
  }
  const back = await get(fx, dup.location, fx.cookie);
  eq(okOf(back.text), `${EXPECTED_158.complete_duplicate} 이미 있는 정산: ‘2026-07’ · 완료일 2026-08-01.`, "Q 중복 안내 = 이미 있는 그 정산의 기간·이름·완료일");
  const olderPart = historyOlderOf(back.text);
  ok(olderPart?.open === true && historyRowsOf(back.text, "older").some((row) => row.name === "2026-07" && row.act === "cancel"), "Q 그 항목이 접힌 칸에 있으면 칸을 펼쳐 보이고 [취소] 가 있다");
  ok(historyOlderOf((await get(fx, P(JULY), fx.cookie)).text)?.open === false, "Q 그냥 연 화면의 접힌 칸은 닫혀 있다");
  const cancel = await send(fx, HISTORY_POST, actBody(back.text, "t-q11-old"), fx.cookie);
  ok(locTail(cancel.location) === "msg=treasurer_history_cancelled" && historyOf(fx).find((item) => item.id === "t-q11-old")?.status === "cancelled", `Q 11번째 항목 취소 = 된다 (${locTail(cancel.location)})`);
  const saved = await send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie);
  ok(locTail(saved.location) === "msg=treasurer_complete_saved" && historyOf(fx).length === 12, `Q 취소한 뒤 같은 조건 = 저장 (${locTail(saved.location)})`);
  // 최근 10건 안의 같은 지문이면 칸을 펼치지 않는다(이미 보인다).
  const again = await send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie);
  const againView = await get(fx, again.location, fx.cookie);
  const newest = historyOf(fx).at(-1) || {};
  ok(locTail(again.location) === `msg=treasurer_complete_duplicate&dup=${encodeURIComponent(newest.id)}` && okOf(againView.text) === `${EXPECTED_158.complete_duplicate} 이미 있는 정산: ‘2026-07’ · 완료일 ${kstDay(newest.completed_at)}.` && historyOlderOf(againView.text)?.open === false, `Q 최근 10건 안의 같은 정산 = 그 항목(가장 최근 완료) 안내만(접힌 칸은 닫힌 채) (${locTail(again.location)})`);
  // 같은 지문의 완료 항목이 둘인 이력(앱은 만들지 않지만 백업 복원 등 손으로 만든 이력) — 가장 최근 것을 찾아 알린다(재검토 P2-e 의 ‘찾은 항목(가장 최근 것)’).
  setRow(fx, HISTORY("house-home"), [
    treasurerEntry("t-q-twin-a", { unit: "month", start: "2026-07-01", end: "2026-07-31", digest, total: 248600, at: "2026-08-01T03:00:00.000Z" }),
    treasurerEntry("t-q-twin-b", { unit: "month", start: "2026-07-01", end: "2026-07-31", digest, total: 248600, at: "2026-08-20T03:00:00.000Z" }),
  ]);
  const twin = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
  const twinView = await get(fx, twin.location, fx.cookie);
  ok(locTail(twin.location) === "msg=treasurer_complete_duplicate&dup=t-q-twin-b" && !historyWrites(twin.calls).length && okOf(twinView.text) === `${EXPECTED_158.complete_duplicate} 이미 있는 정산: ‘2026-07’ · 완료일 2026-08-20.`, `Q 같은 지문의 완료 항목이 둘 = 가장 최근 것을 알린다 (${locTail(twin.location)} · ‘${okOf(twinView.text)}’)`);
})));

await section("Q 메모 = UTF-16 160 단위(브라우저 maxlength 와 같음)·대리 쌍은 가르지 않음", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const page = await get(fx, P(JULY), fx.cookie);
  ok(completeFormOf(page.text).includes('name="note" maxlength="160"'), "Q 메모 칸 maxlength 160(UTF-16 단위)");
  for (const [label, note, expected] of [
    ["😀 100개(200 단위)", "😀".repeat(100), "😀".repeat(80)],
    ["a + 😀 100개(160번째 단위가 쌍의 앞 반)", `a${"😀".repeat(100)}`, `a${"😀".repeat(79)}`],
    ["한글 159 + 😀(161 단위)", `${"가".repeat(159)}😀`, "가".repeat(159)],
    ["😀 80개(딱 160 단위)", "😀".repeat(80), "😀".repeat(80)],
    ["앞뒤 공백 + 한글 170", `  ${"메".repeat(170)}  `, "메".repeat(160)],
  ]) {
    setRow(fx, HISTORY("house-home"), null);
    const r = await send(fx, COMPLETE_POST, completeBody(page.text, { note }), fx.cookie);
    const saved = historyOf(fx)[0]?.note ?? null;
    ok(locTail(r.location) === "msg=treasurer_complete_saved" && saved === expected && saved.length <= 160 && !/[\ud800-\udbff]$/.test(saved), `Q 메모 ${label} = ${expected.length} 단위 (${saved?.length} 단위)`);
  }
})));

// ── P 문장·그대로 ───────────────────────────────────────────────────────────────────
await section("P 문장(설계 3.4)·금지 낱말·카카오·홈 그대로·라우터", () => withClock("2026-11-20", () => fixtureV158(async (fx) => {
  for (const [key, text] of Object.entries(EXPECTED_158)) eq(M158[key], text, `P 문장 ${key}`);
  const banned = ["무료", "곧", "예정", "앞으로", "나중에", "유료", "결제", "구독", "패스", "프리미엄", "총무 전용", "출시", "베타", "업그레이드"];
  const texts = Object.values(M158);
  setRow(fx, SWITCH("house-home"), ON_ROW());
  setRow(fx, HISTORY("house-home"), [treasurerEntry("t-p1", { status: "cancelled" }), treasurerEntry("t-p2", { name: "8월 행사", start: "2026-07-20", end: "2026-07-21" })]);
  const page = await get(fx, P(JULY), fx.cookie);
  const shown = [completeCardOf(page.text), historyCardOf(page.text), ...notesOf(page.text)].join("\n").replace(/<[^>]+>/g, " ");
  const hits = banned.filter((word) => [...texts, shown].some((text) => String(text).includes(word)));
  same(hits, [], "P 새 문장·완료 칸·이력 칸·겹침 알림에 금지 낱말이 없다");
  ok(texts.every((text) => !/[!?]{2}|~$/.test(text)), "P 문장 끝맺음 확인");
  // 카카오 ‘정산’ 답·홈·전체 메뉴 등 여섯 화면은 총무 이력이 있어도 같다(157 B0 의 여섯 주소).
  // 카카오 1:1 은 고른 가계부가 있어야 실제 정산 답이다(157 B 와 같은 준비). 11월 총무 항목(달 단위)을 더해 둔다 — 지금 정산의 ‘완료한 달’ 로 읽히면 답이 바뀐다.
  setRow(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  addTx(fx, "house-home", "user-bin", "2026-11-14", 240000, "MT 숙소");
  setRow(fx, HISTORY("house-home"), [...historyOf(fx), treasurerEntry("t-p3", { unit: "month", start: "2026-11-01", end: "2026-11-30", total: 240000 })]);
  const say = async (utterance) => { resetIsolateState(); return await skill(fx, utterance); };
  const kakao = async () => [await say("정산"), await say("이번 달 정산"), await say("11월 정산"), await say("7월 정산")];
  const OTHERS = ["/app?household_id=house-home&month=2026-07", "/menu?household_id=house-home&month=2026-07", "/my?household_id=house-home", "/my/settings?household_id=house-home", "/my/members?household_id=house-home", "/reports?household_id=house-home"];
  const screens = async () => {
    const out = [];
    for (const p of OTHERS) { const r = await get(fx, p, fx.cookie); out.push(`${r.status}|${r.location}|${r.text.replace(/nonce="[^"]*"/g, "").replace(/'nonce-[^']*'/g, "")}`); }
    return out;
  };
  const withEntries = [await kakao(), await screens()];
  setRow(fx, HISTORY("house-home"), null);
  const without = [await kakao(), await screens()];
  ok(JSON.stringify(withEntries[0]) === JSON.stringify(without[0]) && !withEntries[0].some((text) => text.includes("총무")), "P 카카오 1:1 ‘정산’·‘이번 달 정산’·‘11월 정산’·‘7월 정산’ 답은 총무 이력과 상관없이 같다");
  ok(without[0][0].includes("정산") && without[0][0].includes("240,000원"), `P 카카오 ‘정산’ 답이 실제 정산 답이다(가계부 고르기가 아님) (${without[0][0].slice(0, 60)})`);
  OTHERS.forEach((p, i) => ok(withEntries[1][i] === without[1][i] && !withEntries[1][i].includes("총무 정산 이력"), `P ${p.split("?")[0]} 은 총무 이력과 상관없이 같다`));
  // 라우터: 새 주소 둘은 return await 로 부른다(오류가 safeHtmlRoute·공통 처리로 간다).
  const router = readFileSync(path.join(ROOT, "src/modules/worker/router.js"), "utf8");
  ok(router.includes('if (url.pathname === "/my/settlement/treasurer-complete" && request.method === "POST") {\n        return await handleTreasurerCompletePostV229158(request, env);'), "P 완료 주소 = POST 만, return await");
  ok(router.includes('if (url.pathname === "/my/settlement/treasurer-history" && request.method === "POST") {\n        return await handleTreasurerHistoryPostV229158(request, env);'), "P 취소·지우기 주소 = POST 만, return await");
  const getComplete = await get(fx, COMPLETE_POST, fx.cookie);
  ok(getComplete.status !== 200 || !getComplete.text.includes("총무 정산 완료"), `P 완료 주소 GET 은 처리하지 않는다 (${getComplete.status})`);
  // 총무 모듈 밖에서는 항목 표지 글자를 쓰지 않는다(지금 정산 표는 총무 모듈의 판정 함수를 부른다).
  const settlementSource = readFileSync(path.join(ROOT, "src/modules/features/settlement-ops-pages.js"), "utf8");
  ok(!settlementSource.includes('"treasurer_v229157"') && settlementSource.includes("treasurerHistoryItemV229158(item) ? treasurerSettlementHistoryRowV229158(item, settlementCompletedDayKst(item.completed_at)) : `<tr><td>${escapeHtml(settlementCompletedDayKst(item.completed_at))}</td>"), "P 지금 정산 표의 분기 = 총무 항목만 총무 모듈이 그리고 나머지는 예전 줄");
})));

for (const [label, count] of Object.entries(dbCalls)) console.log(`DB 호출 ${label}: ${count}`);
if (failures.length) {
  console.error(`FAIL (${failures.length}/${checks})`);
  for (const message of failures) console.error(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.158 총무 정산 완료·취소·지우기·이력 — 완료 칸·지문 대조·중복·확인 체크·역할·잠금 안 스위치·32 KB·표식·환불 잠금 없음·취소·지우기·지금 정산 이력 표·겹침 알림·문장 (${checks} checks)`);
