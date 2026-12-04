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
async function send(fx, p, values, cookie = "", { origin = BASE, site = "same-origin" } = {}) {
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
    if (url.pathname.startsWith("/rest/v1/")) calls.push({ method, table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), body: String(init?.body || "") });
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
  const restore = intercept(({ url, method, init }) => (url.pathname.startsWith("/rest/v1/") && match({ table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), method, body: String(init?.body || "") }) ? failure(503) : null));
  try { return await task(); } finally { restore(); }
}
const historyWrites = (calls, hid = "house-home") => calls.filter((c) => c.method !== "GET" && c.table === "accountbook_settings" && c.body.includes(`settlement_history:${hid}`));
const claims = (calls) => calls.filter((c) => c.table === "rpc/accountbook_claim_operation");

// ── 픽스처 도우미 ──
const SWITCH = (hid) => `treasurer_v229157:${hid}`;
const HISTORY = (hid) => `settlement_history:${hid}`;
const ON_ROW = () => JSON.stringify({ v: 1, on: true, source: "admin", by: "admin", at: "2026-11-19T00:00:00.000Z" });
const OFF_ROW = JSON.stringify({ v: 1, on: false, source: "admin", by: "admin", at: "2026-11-19T00:00:00.000Z" });
function setRow(fx, key, value) {
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== key);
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
// 총무 정산 이력 줄: 완료일·이름·총 지출·참여자·상태(·바꾸기 칸의 동작).
function historyRowsOf(html) {
  const card = historyCardOf(html);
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
};
const JULY = "household_id=house-home&month=2026-07";
const ENTRY_KEYS = ["id", "kind", "treasurer_schema", "mode", "unit", "period", "event_name", "basis", "conditions", "row_count", "total_expense", "fixed_total", "unknown_paid", "participant_count", "shares", "transfers", "rows_digest", "note", "completed_by", "completed_at", "status"];
const dbCalls = {};

// ── S 완료 칸 보이기 ─────────────────────────────────────────────────────────────────
await section("S 완료 칸 — 권한·까닭·숨은 조건", () => withClock("2026-11-20", () => fixture(async (fx) => {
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
await section("K 완료 저장·항목 꼴·중복·확인 체크", () => withClock("2026-11-20", () => fixture(async (fx) => {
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
  ok(locTail(dup.location) === "msg=treasurer_complete_duplicate" && !historyWrites(dup.calls).length && historyOf(fx).length === 1, `K 같은 조건 다시 완료 = 중복(쓰지 않음) (${locTail(dup.location)})`);
  eq(okOf((await get(fx, dup.location, fx.cookie)).text), EXPECTED_158.complete_duplicate, "K 중복 문장");
  // 지금 정산 화면의 이력 표
  const settle = await get(fx, S(JULY), fx.cookie);
  same(settleRowsOf(settle.text), [[kstDay(entry.completed_at), "2026-07", "총무 정산", "248,600원", "WIFI♥ 124,300원 · Bin 124,300원", "메".repeat(160)]], "K 지금 정산 이력 표 = ‘총무 정산’ 줄(대상 월 칸 = 기간)");
  // 지금 정산 화면은 그 줄 말고는 같다(달이 완료된 것으로 보지 않는다 — 완료 폼·환불 등 그대로).
  const settleTable = (settle.text.match(/<div class="tableWrap"><table><thead><tr><th>완료일<\/th>[\s\S]*?<\/table><\/div>/) || [""])[0];
  setRow(fx, HISTORY("house-home"), null);
  const plain = await get(fx, S(JULY), fx.cookie);
  ok(settleTable && mainOf(settle.text).replace(settleTable, '<p class="muted">완료 처리한 정산이 아직 없습니다.</p>') === mainOf(plain.text), "K 총무 항목이 있어도 지금 정산 화면은 이력 표 말고 바이트까지 같다");
})));

await section("K 역할·출처·스위치(잠금 밖·잠금 안)", () => withClock("2026-11-20", () => fixture(async (fx) => {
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

await section("K 지문 대조(바뀜)·고른 값 오류", () => withClock("2026-11-20", () => fixture(async (fx) => {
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

await section("K 32 KB 상한·31번째 저장의 표식·바쁨·실패", () => withClock("2026-11-20", () => fixture(async (fx) => {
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
  // 저장 실패
  fx.db.__fail_next_settings_write = true;
  const failed = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text, { note: "비밀메모-실패" }), fx.cookie));
  ok(locTail(failed.location) === "err=treasurer_complete_failed" && historyText(fx) === null, `K 저장 실패 = 실패 알림 (${locTail(failed.location)})`);
  const event = failed.events.find((e) => e.kind === "treasurer_complete_failed");
  ok(event && event.severity === "warn" && event.path === COMPLETE_POST && !JSON.stringify(failed.events).includes("비밀메모") && !JSON.stringify(failed.events).includes("user-bin"), `K 운영 사건 treasurer_complete_failed(detail 만 — 메모·사용자 없음) (${JSON.stringify(event)})`);
  // 이력 줄 꼴이 틀림 = 덮어쓰지 않는다
  setRow(fx, HISTORY("house-home"), "{망가진 줄");
  const broken = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
  ok(locTail(broken.location) === "err=treasurer_complete_failed" && historyText(fx) === "{망가진 줄" && !historyWrites(broken.calls).length, `K 이력 줄 꼴 틀림 = 덮어쓰지 않음 (${locTail(broken.location)})`);
  const brokenPage = await get(fx, P(JULY), fx.cookie);
  ok(!completeFormOf(brokenPage.text) && historyCardOf(brokenPage.text).includes(M158.history_unreadable), "K 꼴 틀린 이력 = 화면도 완료 폼을 숨기고 알린다");
})));

await section("K DB 호출 수(최악 — 기록 1,000건·참여자 50·나간 지출자 101명 / 후보 200)", () => withClock("2026-11-20", () => fixture(async (fx) => {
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

await section("K DB 호출 몫의 끝(이름을 하나씩 찾는 id)", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const period = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  // 점이 든 id 는 묶어 찾지 못해 한 사람에 한 호출이다. 완료는 잠금 안의 읽기 11번 + 이름 조회 + 쓰기·잠금 풀기 2번이 몫(50) 안이어야 한다.
  for (const [n, expected] of [[38, "err=treasurer_complete_unavailable"], [37, "msg=treasurer_complete_saved"]]) {
    fx.db.transactions = fx.db.transactions.filter((row) => !row.transaction_date.startsWith("2026-10"));
    setRow(fx, HISTORY("house-home"), null);
    for (let i = 0; i < n; i += 1) {
      const id = `dot.${n}.${i}`;
      fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname: `점${n}-${i}`, created_at: "2026-01-01T00:00:00.000Z" });
      addTx(fx, "house-home", id, "2026-10-05", 1000, "점 지출");
    }
    addTx(fx, "house-home", "user-bin", "2026-10-06", 50000, "숙소");
    const page = await traced(() => get(fx, P(`${period}&set=1&basis=equal&p=user-bin&p=user-wifi`), fx.cookie));
    const r = await traced(() => send(fx, COMPLETE_POST, completeBody(page.text), fx.cookie));
    dbCalls[`완료(하나씩 찾는 id ${n}명)`] = r.calls.length;
    ok(Boolean(completeFormOf(page.text)) && locTail(r.location) === expected && r.calls.length <= 50 && historyWrites(r.calls).length === (expected.startsWith("msg=") ? 1 : 0), `K 하나씩 찾는 id ${n}명 = ${expected} (${locTail(r.location)}, 화면 ${page.calls.length}·완료 ${r.calls.length} 호출)`);
    ok(r.calls.some((c) => c.table === "rpc/accountbook_release_operation"), `K 하나씩 찾는 id ${n}명 = 잠금을 푼다`);
  }
})));

// ── L 환불 ──────────────────────────────────────────────────────────────────────────
await section("L 총무 항목은 달을 잠그지 않는다(환불 플래그 켬)", () => withClock("2026-11-20", () => fixture(async (fx) => {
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
await section("M 취소·지우기 — 총무 항목만·상태·달 항목 거절", () => withClock("2026-11-20", () => fixture(async (fx) => {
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
  // 같은 id 가 둘(손으로 고친 이력) = 어느 것도 바꾸지 않는다
  setRow(fx, HISTORY("house-home"), [month, other, mine, { ...mine }]);
  const twice = await send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie);
  ok(locTail(twice.location) === "err=treasurer_history_missing" && historyOf(fx).length === 4, `M 같은 id 둘 = 바꾸지 않음 (${locTail(twice.location)})`);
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
  fx.db.__fail_next_settings_write = true;
  const failed = await traced(() => send(fx, HISTORY_POST, actBody(view.text, mine.id), fx.cookie));
  ok(locTail(failed.location) === "err=treasurer_history_failed" && historyText(fx) === before && failed.events.some((e) => e.kind === "treasurer_history_failed" && e.path === HISTORY_POST && e.severity === "warn"), `M 저장 실패 = 실패 알림·운영 사건 (${locTail(failed.location)})`);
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
  const again = await send(fx, HISTORY_POST, (() => { const f = actBody(view.text, mine.id); f.set("action", "cancel"); return f; })(), fx.cookie);
  const cancelledText = historyText(fx);
  ok(locTail(again.location) === "err=treasurer_history_cancel_state" && historyText(fx) === cancelledText, `M 이미 취소한 것 다시 취소 = 거절 (${locTail(again.location)})`);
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

await section("M 지금 정산 이력 표 — 총무 항목이 없으면 그 줄들은 바이트까지 같다", () => withClock("2026-11-20", () => fixture(async (fx) => {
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
await section("N 총무 정산 이력(최근 10건·이름)·겹치는 완료 정산 알림", () => withClock("2026-11-20", () => fixture(async (fx) => {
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
  // 12건 → 10건만
  const many = Array.from({ length: 12 }, (_, i) => treasurerEntry(`t-many-${String(i).padStart(2, "0")}`, { name: `행사${i}`, start: "2026-03-01", end: "2026-03-02", at: `2026-03-${String(10 + i).padStart(2, "0")}T03:00:00.000Z` }));
  setRow(fx, HISTORY("house-home"), many);
  const tenRows = historyRowsOf((await get(fx, P(JULY), fx.cookie)).text);
  ok(tenRows.length === 10 && tenRows[0].name.startsWith("행사11") && tenRows[9].name.startsWith("행사2"), `N 이력은 최근 10건 (${tenRows.length}건, ${tenRows[0]?.name} … ${tenRows[9]?.name})`);
  // 방금 완료한 같은 정산은 빼고, 같은 기간의 다른 조건은 알린다
  setRow(fx, HISTORY("house-home"), null);
  const first = await get(fx, P(JULY), fx.cookie);
  const saved = await send(fx, COMPLETE_POST, completeBody(first.text), fx.cookie);
  const same1 = await get(fx, saved.location, fx.cookie);
  ok(!notesOf(same1.text).some((text) => text.startsWith("이 기간과")), "N 방금 완료한 같은 조건 = 겹침 알림 없음");
  const share = await get(fx, P(`${JULY}&set=1&basis=share&p=user-bin&p=user-wifi&w_user-bin=2`), fx.cookie);
  same(notesOf(share.text).filter((text) => text.startsWith("이 기간과")), ["이 기간과 겹치는 완료 정산이 있어요: 총무 정산(2026-07)."], "N 같은 달의 다른 조건 = 완료한 총무 정산을 알린다");
})));

// ── P 문장·그대로 ───────────────────────────────────────────────────────────────────
await section("P 문장(설계 3.4)·금지 낱말·카카오·홈 그대로·라우터", () => withClock("2026-11-20", () => fixture(async (fx) => {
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
