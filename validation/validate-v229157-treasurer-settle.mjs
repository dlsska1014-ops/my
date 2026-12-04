// V22.9.157 총무 정산 검사 — 운영자가 켠 가계부에만 보이는 총무 정산(기간·행사 단위, 참여자·몫·정해진 금액·면제, 원 단위 근거)과 그 스위치·기본값.
//
// ── 무엇을 보나 ──
//  사용자 2026-12-04 “총무 기능 관련해서도 진행” + 물음 창(총무 첫 판 = 정산 확장, 공개 = 가계부별 스위치) + 설계 물음의 답(끝전 = 지금 정산과 같게,
//  참여하지 않은 지출자 = 낸 돈만 돌려받음, 권한 = 지금 정산 권한 그대로, 두 판 — 이 판은 완료 기록이 없다).
//   A 스위치 읽기   줄 없음·on:false·꼴 틀림(JSON 아님·v≠1·on 이 불리언 아님·1 KB 넘음)·until 지남·꼴 틀린 until = 꺼짐, 읽기 실패 = 꺼짐(엄격 읽기는 던짐).
//   B 꺼진 가계부   정산 화면(네 방식·구성원·다른 이름 주소)의 응답이 스위치 줄이 없을 때와 바이트까지 같다(on:false·꼴 틀림·지난 until·읽기 실패·다른
//                   가계부만 켬). 켠 가계부의 응답 = 꺼진 응답 + 카드 하나(달 고르기 바로 뒤). 홈·전체 메뉴·설정·카카오 답은 스위치를 읽지 않고 켜도 같다.
//   C 들어가기·권한 소유자·관리자·구성원·조회 전용은 보고 계산한다(기본값 단추는 소유자·관리자만) · 승인 대기 = 정산 화면과 같은 막힘 · 남의 가계부·세션 없음 ·
//                   꺼짐·못 읽음 = 정산 화면으로 303(기록·기본값을 읽지 않음) · 화면 GET 은 쓰지 않는다.
//   D 계산          설계 4.5 예시 10개(사람별·근거·송금·오류 문장) · 무작위 3,000건: 기본 조건 = 지금 정산 buildSettlementModel(똑같이·몫 = 비율 분배) ·
//                   불변식 3,000건(합 = 나눌 지출, 정해진 금액 정확, 면제 0, 참여 안 함 0, 내림 + 끝전은 맨 뒤, 송금으로 차액 0, 송금 줄 ≤ n − 1).
//   E 화면 계산     실제 요청으로 행사(고른 지출만)·기간·정해진 금액·면제·참여 안 함 알림·몫·지출자 미지정·환불 연결 알림·주소의 참여자 순서와 상관없는 끝전 ·
//                   기본으로 연 총무 정산의 송금 = 지금 정산의 송금(조회 전용 지출자·나간 사람·지출자 없는 기록 포함, 똑같이·비율).
//   F 잘못된 입력·상한 날짜·순서·366일·행사 이름·단위·나누는 법·없는 사람·금액(만·소수·전각·지수·10억 넘음)·몫(1.25·1e2·전각·0·1000.1)·주소 칸 1,200·
//                   행사 기록 100·참여자 50·기록 6,000 — 오류 문장만 보이고 계산하지 않는다(범위 오류는 기록도 읽지 않는다).
//   G 기본값        소유자 저장·지우기, 구성원 거절, 다른 출처 403, 스위치 꺼짐·못 읽음 = 쓰지 않음, 50명 넘는 선택 거절, 잘못된 몫·동작 거절, 저장 실패,
//                   지난 구성원 알림, 뒤에 들어온 구성원은 기본으로 고름, 조회 전용 include, 꼴 틀림·못 읽음 = 알림 + 기본 참여자.
//   H 관리 스위치   상세의 상태 칸·판, 켜기·끄기(줄 꼴·처리 기록), 같은 상태 = 쓰지 않음, 못 읽음 = 바꾸지 않음, 잘못된 값, 출처 증거·관리자 세션, 꼴 틀림·지난 줄,
//                   없는 가계부, 상세 한 번의 DB 호출 ≤ 20.
//   I 지우기        가계부 삭제 뒤 정리가 두 줄을 같은 DELETE 한 번에 지우고(호출 수 같음) 비슷한 키·다른 가계부 줄은 남긴다 · 남은 줄 정리도 지운다 ·
//                   지운 가계부에 스위치가 되살아나지 않는다.
//   J 문장·원본     카드·화면·관리 판·안내 문장에 값·결제·앞날 말이 없다 · 키 글자는 총무 모듈에만 · 카카오·말 해석·가져오기·로그인(단톡방 전용 보기
//                   허용 주소 포함)·백업 모듈은 총무를 모른다.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 계산·주소 읽기 같은 안쪽 함수는 원본 모듈을 임시 폴더에
// 옮겨 이름을 모두 내보낸 뒤 읽는다(번들 내보내기 목록은 그대로 둔다 — 번들과 원본이 같은지는 tools/build-worker.mjs --check). 장면마다 따로 잡아 하나가
// 실패해도 나머지를 본다. 변이 시험(핵심 줄을 되돌리면 이 검사가 떨어지는지)은 판 폴더의 mutation/ 에 있다.
// 실행: node validation/validate-v229157-treasurer-settle.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import app, { buildSettlementModel } from "../src/index.js";
import { BASE, ctx, failure, fixture, intercept, skill, withClock } from "./lib-audit-v22934.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODULE_FILE = path.join(ROOT, "src/modules/features/treasurer-settlement-v229157.js");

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

// 총무 모듈의 안쪽 함수: 원본을 임시 폴더에 옮기고(상대 import → 원본 파일 주소, 빌드 내보내기 칸 → 모든 맨 위 이름) 읽는다.
async function loadTreasurerInternals() {
  const dir = path.dirname(MODULE_FILE);
  let text = readFileSync(MODULE_FILE, "utf8")
    .replace(/from\s+"(\.{1,2}\/[^"]+)"/g, (_, rel) => `from "${pathToFileURL(path.resolve(dir, rel)).href}"`)
    .replace(/\/\/ @build:exports-start[\s\S]*?\/\/ @build:exports-end/, "");
  const names = [...new Set([...text.matchAll(/^(?:async\s+)?function\s+([A-Za-z0-9_$]+)|^const\s+([A-Za-z0-9_$]+)\s*=/gm)].map((m) => m[1] || m[2]))];
  text += `\nexport { ${names.join(", ")} };\n`;
  const tmp = mkdtempSync(path.join(os.tmpdir(), "v229157-treasurer-"));
  const file = path.join(tmp, "treasurer-internals.mjs");
  writeFileSync(file, text);
  try { return await import(pathToFileURL(file).href); } finally { rmSync(tmp, { recursive: true, force: true }); }
}
const T = await loadTreasurerInternals();

// ── 요청 도우미 ──
function resetIsolateState() {
  for (const name of ["__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_AUTH_WIDE_BLOCKED", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_REPEAT_GUARD", "__AB_KAKAO_INFLIGHT"]) globalThis[name]?.clear?.();
}
const norm = (text) => String(text).replace(/nonce="[^"]*"/g, 'nonce="…"').replace(/'nonce-[^']*'/g, "'nonce-…'");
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
// 요청 하나가 부른 저장소 요청(/rest/v1/)들.
async function traced(task) {
  const calls = [];
  const restore = intercept(({ url, method }) => {
    if (url.pathname.startsWith("/rest/v1/")) calls.push({ method, table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search) });
    return null;
  });
  try { return { ...(await task()), calls }; } finally { restore(); }
}
// 조건에 맞는 저장소 요청만 실패(503)로 바꾼다.
async function failing(match, task) {
  const restore = intercept(({ url, method, init }) => (url.pathname.startsWith("/rest/v1/") && match({ table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), method, body: String(init?.body || "") }) ? failure(503) : null));
  try { return await task(); } finally { restore(); }
}
const treasurerReads = (calls) => calls.filter((c) => c.method === "GET" && c.table === "accountbook_settings" && c.search.includes("treasurer_"));
const switchRead = ({ table, method, search }) => table === "accountbook_settings" && method === "GET" && search.includes("treasurer_v229157:");
const writesOf = (calls) => calls.filter((c) => c.method !== "GET" && c.method !== "HEAD");
const won = (n) => `${Number(n).toLocaleString("ko-KR")}원`;

// ── 픽스처 도우미 ──
const SWITCH = (hid) => `treasurer_v229157:${hid}`;
const DEFAULTS = (hid) => `treasurer_defaults_v229157:${hid}`;
const ON_ROW = (extra = {}) => JSON.stringify({ v: 1, on: true, source: "admin", by: "admin", at: "2026-11-19T00:00:00.000Z", ...extra });
const OFF_ROW = JSON.stringify({ v: 1, on: false, source: "admin", by: "admin", at: "2026-11-19T00:00:00.000Z" });
function setRow(fx, key, value) {
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== key);
  if (value !== null && value !== undefined) fx.db.accountbook_settings.push({ id: `v229157-${key}`, key, value: typeof value === "string" ? value : JSON.stringify(value), created_at: "2026-11-01T00:00:00.000Z" });
}
const rowOf = (fx, key) => fx.db.accountbook_settings.find((row) => row.key === key);
function addUser(fx, id, nickname) { fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname, created_at: "2026-07-01T00:00:00.000Z" }); }
function addMember(fx, hid, uid, role, at) { fx.db.household_members.push({ household_id: hid, user_id: uid, role, created_at: at }); }
function addHousehold(fx, id, name, members = []) {
  fx.db.households.push({ id, name, invite_code: `V157${String(fx.db.households.length).padStart(4, "0")}`, created_at: "2026-07-01T00:00:00.000Z" });
  members.forEach(([uid, role], index) => addMember(fx, id, uid, role, new Date(Date.parse("2026-07-01T00:00:00.000Z") + index * 60000).toISOString()));
}
let txSeq = 0;
function addTx(fx, hid, uid, date, amount, memo = "지출", extra = {}) {
  txSeq += 1;
  const id = extra.id || `tx-v229157-${String(txSeq).padStart(5, "0")}`;
  fx.db.transactions.push({ id, household_id: hid, user_id: uid, transaction_date: date, type: "expense", amount, category: "기타", memo, payment_method: "카드", source: "web", raw_text: memo, created_at: `${date}T01:${String(txSeq % 60).padStart(2, "0")}:00.000Z`, ...extra });
  return id;
}

// ── 화면 읽기 ──
// 후처리가 <main> 에 id·tabindex 를 붙인다(<main id="abMainContent" tabindex="-1" class="wrap">) — 여는 태그 이름으로 찾는다.
const mainOf = (html) => { const a = html.indexOf("<main "); const b = html.indexOf("</main>", a); return a >= 0 && b > a ? html.slice(a, b) : ""; };
const errorOf = (html) => (mainOf(html).match(/<div class="error" role="alert">([^<]*)<\/div>/) || [])[1] || "";
const notesOf = (html) => [...mainOf(html).matchAll(/<div class="note">([^<]*)<\/div>/g)].map((m) => m[1]);
function personRows(html) {
  return [...html.matchAll(/<tr><td data-label="참여자"><b>([^<]*)<\/b><\/td><td data-label="정하기">([^<]*)<\/td><td data-label="낸 금액">([^<]*)<\/td><td data-label="부담액">([^<]*)<\/td><td data-label="정산 상태" class="[a-z]+">([^<]*)<\/td><td data-label="근거" class="tsReason">([^<]*)<\/td><\/tr>/g)]
    .map((m) => ({ name: m[1], rule: m[2], paid: m[3], share: m[4], state: m[5], reason: m[6] }));
}
const transferRows = (html) => [...html.matchAll(/<tr><td data-label="보낼 사람">([^<]*)<\/td><td data-label="받을 사람">([^<]*)<\/td><td data-label="금액"><b>([^<]*)<\/b><\/td><\/tr>/g)].map((m) => `${m[1]} → ${m[2]} ${m[3]}`);
const picked = (html, name, value) => html.includes(`name="${name}" value="${value}" checked`);
const computed = (html) => html.includes("<h3>사람별</h3>");
const copySamples = [];

const P = (query) => `/settlement-summary/treasurer?${query}`;
const MSG = T.TREASURER_MESSAGES_V229157;

// ── A 스위치 읽기 ─────────────────────────────────────────────────────────────────
await section("A 스위치 읽기", async () => {
  const now = Date.parse("2026-11-20T03:00:00.000Z");
  const S = (value) => T.treasurerSwitchFromValueV229157(value, now);
  for (const [label, value] of [["줄 없음(빈 글)", ""], ["null", null], ["undefined", undefined]]) {
    const state = S(value);
    ok(state.on === false && state.exists === false, `A ${label} = 꺼짐·줄 없음`);
  }
  eq(S(JSON.stringify({ v: 1, on: true })).on, true, "A v:1·on:true = 켜짐");
  eq(S(ON_ROW()).on, true, "A 관리 화면이 쓰는 줄 = 켜짐");
  eq(S(ON_ROW({ memo: "모르는 칸" })).on, true, "A 모르는 칸이 있어도 켜짐(v·on·until 만 본다)");
  eq(S(ON_ROW({ until: "2026-12-31T00:00:00.000Z" })).on, true, "A until 이 지금보다 뒤 = 켜짐");
  eq(S(ON_ROW({ until: "2026-12-31T00:00:00Z" })).on, true, "A until(밀리초 없는 UTC) 이 뒤 = 켜짐");
  for (const [label, value] of [
    ["on:false", OFF_ROW], ["v:2", JSON.stringify({ v: 2, on: true })], ["v 없음", JSON.stringify({ on: true })], ["v:'1'", JSON.stringify({ v: "1", on: true })],
    ["on:'true'", JSON.stringify({ v: 1, on: "true" })], ["on:1", JSON.stringify({ v: 1, on: 1 })], ["on 없음", JSON.stringify({ v: 1 })],
    ["배열", "[1]"], ["true", "true"], ["숫자", "1"], ["null 글", "null"], ["JSON 아님", "{not json"],
    ["until 지남", ON_ROW({ until: "2026-11-19T00:00:00.000Z" })], ["until = 지금", ON_ROW({ until: "2026-11-20T03:00:00.000Z" })],
    ["until 시간대 없음", ON_ROW({ until: "2026-12-31T00:00:00" })], ["until 숫자", ON_ROW({ until: 1798675200000 })], ["until null", ON_ROW({ until: null })],
    ["until 빈 글", ON_ROW({ until: "" })], ["until 날짜만", ON_ROW({ until: "2026-12-31" })],
    ["1 KB 넘음", ON_ROW({ pad: "x".repeat(1100) })],
  ]) eq(S(value).on, false, `A ${label} = 꺼짐`);
  ok(S(ON_ROW({ until: "2026-11-19T00:00:00.000Z" })).expired === true, "A 지난 until 은 expired");
  ok(S("{x").exists === true && S("{x").valid === false, "A 꼴 틀림은 exists·valid:false(관리 상세가 ‘읽지 못함’ 으로 보인다)");
  const base = ON_ROW({ pad: "" });
  const exact = ON_ROW({ pad: "x".repeat(1024 - new TextEncoder().encode(base).length) });
  eq(new TextEncoder().encode(exact).length, 1024, "A 경계 줄 크기 1,024 바이트");
  eq(S(exact).on, true, "A 1,024 바이트 줄 = 켜짐(상한 안)");
  const hangul = ON_ROW({ memo: "가".repeat(330) });
  ok(hangul.length < 1024 && new TextEncoder().encode(hangul).length > 1024 && S(hangul).on === false, "A 1 KB 는 글자 수가 아니라 바이트로 센다");
  eq(T.treasurerSwitchKeyV229157(" house-home "), "treasurer_v229157:house-home", "A 스위치 키");
  eq(T.treasurerDefaultsKeyV229157("house-home"), "treasurer_defaults_v229157:house-home", "A 기본값 키");
  same(JSON.parse(T.treasurerSwitchValueV229157(true, "2026-11-20T03:00:00.000Z")), { v: 1, on: true, source: "admin", by: "admin", at: "2026-11-20T03:00:00.000Z" }, "A 관리 화면이 쓰는 켜짐 줄 꼴");
  same(JSON.parse(T.treasurerSwitchValueV229157(false, "2026-11-20T03:00:00.000Z")).on, false, "A 끔 줄도 남긴다(on:false)");
  await withClock("2026-11-20", () => fixture(async (fx) => {
    const none = await T.treasurerStateV229157(fx.env, "house-home");
    ok(none.on === false && none.readable === true && none.exists === false, "A 줄 없는 가계부의 상태 = 꺼짐·읽음");
    setRow(fx, SWITCH("house-home"), ON_ROW());
    eq((await T.treasurerStateV229157(fx.env, "house-home")).on, true, "A 켠 줄을 읽는다");
    eq(await T.treasurerEnabledV229157(fx.env, "house-home"), true, "A treasurerEnabled = 켜짐");
    eq((await T.treasurerStateV229157(fx.env, "house-trip")).on, false, "A 다른 가계부는 그대로 꺼짐");
    eq((await T.treasurerStateV229157(fx.env, "")).on, false, "A 가계부가 없으면 꺼짐");
    const soft = await failing(switchRead, () => T.treasurerStateV229157(fx.env, "house-home"));
    ok(soft.on === false && soft.readable === false, "A 읽기 실패 = 꺼짐(readable:false)");
    let threw = false;
    try { await failing(switchRead, () => T.treasurerStateV229157(fx.env, "house-home", { strict: true })); } catch (_) { threw = true; }
    ok(threw, "A 엄격 읽기(쓰기 전 확인)는 실패를 던진다");
  }));
});

// ── B 꺼진 가계부 ─────────────────────────────────────────────────────────────────
await section("B 꺼진 가계부", () => withClock("2026-11-20", () => fixture(async (fx) => {
  const wifi = await fx.cookieFor("user-wifi");
  const S = "/settlement-summary?household_id=house-home";
  const pages = [
    ["소유자·동일", `${S}&month=2026-07`, fx.cookie],
    ["소유자·비율", `${S}&month=2026-07&mode=ratio&weight_user-bin=0.6&weight_user-wifi=0.4`, fx.cookie],
    ["소유자·인원수", `${S}&month=2026-07&mode=headcount&weight_user-bin=2`, fx.cookie],
    ["소유자·품목별", `${S}&month=2026-07&mode=item`, fx.cookie],
    ["구성원·동일", `${S}&month=2026-07`, wifi],
    ["소유자·기록 없는 달", `${S}&month=2026-11`, fx.cookie],
    ["/split-summary", "/split-summary?household_id=house-home&month=2026-07", fx.cookie],
    ["/meeting-settlement", "/meeting-settlement?household_id=house-home&month=2026-07", fx.cookie],
  ];
  const snap = async () => {
    const out = {};
    for (const [label, p, cookie] of pages) { const r = await get(fx, p, cookie); out[label] = `${r.status} ${r.location}\n${norm(r.text)}`; }
    return out;
  };
  const baseline = await snap();
  for (const [label] of pages) ok(baseline[label].startsWith("200 ") && !baseline[label].includes("총무 정산"), `B 줄 없는 가계부의 ${label}: 200·총무 정산 글 없음`);
  const compare = (got, why) => { for (const [label] of pages) ok(got[label] === baseline[label], `B ${why}: ${label} 응답이 줄 없을 때와 바이트까지 같다`); };
  for (const [why, value] of [["on:false", OFF_ROW], ["JSON 아님", "{broken"], ["v:2", JSON.stringify({ v: 2, on: true })], ["on 이 글", JSON.stringify({ v: 1, on: "true" })], ["지난 until", ON_ROW({ until: "2026-11-10T00:00:00.000Z" })], ["1 KB 넘음", ON_ROW({ pad: "x".repeat(1100) })]]) {
    setRow(fx, SWITCH("house-home"), value);
    compare(await snap(), why);
  }
  setRow(fx, SWITCH("house-home"), null);
  setRow(fx, SWITCH("house-trip"), ON_ROW());
  compare(await snap(), "다른 가계부(house-trip)만 켬");
  setRow(fx, SWITCH("house-trip"), null);
  setRow(fx, SWITCH("house-home"), ON_ROW());
  compare(await failing(switchRead, snap), "켠 줄을 읽지 못함");
  const onSnap = await snap();
  for (const [label, p] of pages) {
    const month = new URL(p, BASE).searchParams.get("month");
    const cards = onSnap[label].match(/<section class="card[^"]*"><h2>총무 정산<\/h2>[\s\S]*?<\/section>/g) || [];
    eq(cards.length, 1, `B 켠 가계부의 ${label} 에 총무 정산 카드가 하나`);
    const card = cards[0] || "@@카드 없음@@";
    ok(card.includes(`href="/settlement-summary/treasurer?household_id=house-home&amp;month=${month}"`) && card.includes("총무 정산 열기"), `B ${label} 카드의 링크 = 총무 정산 화면(같은 가계부·같은 달)`);
    ok(onSnap[label].replace(card, "") === baseline[label], `B 켠 가계부의 ${label} = 꺼진 응답 + 카드 하나(카드 밖은 바이트까지 같다)`);
    ok(onSnap[label].includes(`조회</button></form></section>${card}<section class="card`), `B ${label} 카드 자리 = 달 고르기 바로 뒤·정산 방식 설정 앞`);
    if (label === "소유자·동일") copySamples.push(["정산 화면 카드", card]);
  }
  const trip = await get(fx, "/settlement-summary?household_id=house-trip&month=2026-07", fx.cookie);
  ok(trip.status === 200 && !trip.text.includes("총무 정산"), "B 켜지 않은 다른 가계부(같은 소유자)의 정산 화면에는 카드가 없다");
  const once = await traced(() => get(fx, `${S}&month=2026-07`, fx.cookie));
  eq(treasurerReads(once.calls).length, 1, "B 정산 화면은 스위치 줄을 한 번 읽는다");
  ok(treasurerReads(once.calls).every((c) => c.search.includes("key=eq.treasurer_v229157:house-home")), "B 그 읽기는 이 가계부의 스위치 키 하나");
  eq(writesOf(once.calls).length, 0, "B 정산 화면 GET 은 쓰지 않는다");
  const others = ["/app?household_id=house-home&month=2026-07", "/menu?household_id=house-home&month=2026-07", "/my?household_id=house-home", "/my/settings?household_id=house-home", "/my/members?household_id=house-home", "/reports?household_id=house-home"];
  const onOthers = {};
  for (const p of others) {
    const t = await traced(() => get(fx, p, fx.cookie));
    eq(treasurerReads(t.calls).length, 0, `B ${p} 는 스위치를 읽지 않는다`);
    onOthers[p] = `${t.status} ${t.location}\n${norm(t.text)}`;
  }
  setRow(fx, SWITCH("house-home"), null);
  for (const p of others) {
    const r = await get(fx, p, fx.cookie);
    ok(`${r.status} ${r.location}\n${norm(r.text)}` === onOthers[p], `B ${p} 는 켜도 꺼도 같다`);
  }
})));

await section("B 카카오 답", async () => {
  const utterances = ["정산", "이번 달 정산", "11월 정산", "요약", "도움말", "점심 12000원"];
  const run = (on) => withClock("2026-11-20", () => fixture(async (fx) => {
    fx.db.transactions.push({ id: "tx-v229157-kakao", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-11-14", type: "expense", amount: 240000, category: "숙박", memo: "MT 숙소", payment_method: "카드", source: "web", raw_text: "MT 숙소 24만원", created_at: "2026-11-14T01:00:00.000Z" });
    setRow(fx, "kakao_selected_household_v2251:user-bin", "house-home");
    if (on) setRow(fx, SWITCH("house-home"), ON_ROW());
    const out = [];
    const t = await traced(async () => { for (const u of utterances) { resetIsolateState(); out.push(await skill(fx, u)); } return {}; });
    return { out, reads: treasurerReads(t.calls).length };
  }));
  const off = await run(false);
  const on = await run(true);
  utterances.forEach((u, i) => ok(on.out[i] === off.out[i] && on.out[i].length > 0, `B 카카오 ‘${u}’ 답은 켜도 같다`));
  eq(off.reads + on.reads, 0, "B 카카오 답은 스위치 줄을 읽지 않는다");
  ok(off.out[0].includes("정산") && off.out[0].includes("240,000원"), "B 카카오 ‘정산’ 답이 실제 정산 답이다(가계부 고르기가 아님)");
  ok(!on.out.some((text) => text.includes("총무")), "B 켜도 카카오 답에 총무 글이 없다");
});

// ── C 들어가기·권한 ───────────────────────────────────────────────────────────────
await section("C 들어가기·권한", () => withClock("2026-11-20", () => fixture(async (fx) => {
  for (const [id, name] of [["user-adm", "관리"], ["user-view", "보기만"], ["user-pend", "기다림"], ["user-out", "바깥"]]) addUser(fx, id, name);
  addMember(fx, "house-home", "user-adm", "admin", "2026-07-03T00:00:00.000Z");
  addMember(fx, "house-home", "user-view", "viewer", "2026-07-04T00:00:00.000Z");
  addMember(fx, "house-home", "user-pend", "pending", "2026-07-05T00:00:00.000Z");
  addHousehold(fx, "house-out", "바깥 가계부", [["user-out", "owner"]]);
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const url = P("household_id=house-home&month=2026-07");
  const MANAGE = 'formaction="/my/settlement/treasurer-defaults"';
  for (const [label, uid, manage] of [["소유자", "user-bin", true], ["관리자", "user-adm", true], ["구성원", "user-wifi", false], ["조회 전용", "user-view", false]]) {
    const cookie = await fx.cookieFor(uid);
    const r = await traced(() => get(fx, url, cookie));
    ok(r.status === 200 && r.text.includes(" · 총무 정산</title>") && r.text.includes("<h1>총무 정산</h1>"), `C ${label} 은 총무 정산 화면을 본다 (${r.status} ${r.location})`);
    eq(r.text.includes(MANAGE), manage, `C ${label} 의 기본값 단추 ${manage ? "있음" : "없음"}`);
    ok(manage || r.text.includes("기본값은 소유자·관리자가 저장할 수 있어요."), `C ${label} 에게는 기본값을 누가 저장하는지 알린다`);
    ok(r.text.includes("abPageSettlement") && r.text.includes('<meta name="robots" content="noindex,nofollow"/>'), `C ${label} 화면 = 정산 화면 몸 표식·검색 제외`);
    ok(personRows(r.text).length >= 2 && transferRows(r.text).length >= 1, `C ${label} 도 계산 결과(사람별·송금)를 본다`);
    eq(writesOf(r.calls).length, 0, `C ${label} 의 총무 화면 GET 은 쓰지 않는다`);
    if (uid === "user-bin") copySamples.push(["총무 화면(소유자)", mainOf(r.text)]);
  }
  const owner = await get(fx, url, fx.cookie);
  ok(picked(owner.text, "p", "user-bin") && picked(owner.text, "p", "user-wifi") && owner.text.includes('name="p" value="user-view"/>') && !picked(owner.text, "p", "user-view") && !owner.text.includes('value="user-pend"'), "C 후보 = 기본 참여자(고름) + 지출 없는 조회 전용(안 고름), 승인 대기는 후보가 아니다");
  ok(picked(owner.text, "basis", "equal") && owner.text.includes('<input type="radio" id="tsUnitMonth" name="unit" value="month" checked/>'), "C 처음 열기 = 달·똑같이");
  const pendT = await get(fx, url, await fx.cookieFor("user-pend"));
  const pendS = await get(fx, "/settlement-summary?household_id=house-home&month=2026-07", await fx.cookieFor("user-pend"));
  ok(pendT.status === pendS.status && pendT.location === pendS.location && !pendT.text.includes("<h1>총무 정산</h1>") && !pendT.text.includes(" · 총무 정산</title>"), `C 승인 대기 = 정산 화면과 같은 막힘 (${pendT.status} ${pendT.location} / ${pendS.status} ${pendS.location})`);
  const outT = await get(fx, url, await fx.cookieFor("user-out"));
  const outS = await get(fx, "/settlement-summary?household_id=house-home&month=2026-07", await fx.cookieFor("user-out"));
  ok(outT.status === 303 && outT.location === "/my?err=household_required" && outT.status === outS.status && outT.location === outS.location, `C 남의 가계부 = 정산 화면과 같은 넘김 (${outT.status} ${outT.location} / ${outS.status} ${outS.location})`);
  const anon = await get(fx, url, "");
  ok(anon.status === 303 && anon.location === "/my", `C 세션 없음 = /my (${anon.status} ${anon.location})`);
  const back = "/settlement-summary?household_id=house-home&month=2026-07";
  for (const [why, value] of [["on:false", OFF_ROW], ["줄 없음", null], ["꼴 틀림", "{x"], ["지난 until", ON_ROW({ until: "2026-11-01T00:00:00.000Z" })]]) {
    setRow(fx, SWITCH("house-home"), value);
    const off = await traced(() => get(fx, P("household_id=house-home&month=2026-07&unit=period&start=2026-07-01&end=2026-07-31&set=1&basis=equal&p=user-bin"), fx.cookie));
    ok(off.status === 303 && off.location === back, `C 꺼짐(${why}) = 정산 화면으로 303 (${off.status} ${off.location})`);
    ok(!off.calls.some((c) => c.table === "transactions") && !off.calls.some((c) => c.search.includes("treasurer_defaults_")), `C 꺼짐(${why})이면 기록·기본값을 읽지 않는다`);
  }
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const unread = await failing(switchRead, () => get(fx, url, fx.cookie));
  ok(unread.status === 303 && unread.location === back, `C 스위치를 읽지 못하면 정산 화면으로 303 (${unread.status} ${unread.location})`);
  const badMonth = await get(fx, P("household_id=house-home&month=2026-13"), fx.cookie);
  ok(badMonth.status === 200 && badMonth.text.includes('name="month" value="2026-11"'), "C 주소의 달이 틀리면 이번 달");
  const trip = await get(fx, P("household_id=house-trip&month=2026-07"), fx.cookie);
  ok(trip.status === 303 && trip.location === "/settlement-summary?household_id=house-trip&month=2026-07", "C 같은 소유자라도 켜지 않은 가계부는 정산 화면으로");
})));

// ── D 계산 ───────────────────────────────────────────────────────────────────────
const ORDER5 = ["ua", "ub", "uc", "ud", "ue"];
function exampleModel({ rows, people, basis = "equal", rules = {}, order = ORDER5 }) {
  const ruleMap = Object.create(null);
  for (const [id, rule] of Object.entries(rules)) ruleMap[id] = rule;
  for (const id of people) if (!ruleMap[id]) ruleMap[id] = { t: "share", tenths: 10 };
  return T.treasurerModelV229157({ rows: rows.map(([uid, amount], i) => ({ id: `r${i}`, user_id: uid, amount, type: "expense" })), order, participants: people, basis, rules: ruleMap });
}
const summaryOf = (model) => (model.people || []).map((p) => `${p.user_id}:${p.paid}/${p.share}/${p.balance}`).join(" ");
const transfersOf = (model) => (model.transfers || []).map((t) => `${t.from}>${t.to}:${t.amount}`).join(" ");
const reasonOf = (model, id) => T.treasurerReasonV229157((model.people || []).find((p) => p.user_id === id) || {}, model);

await section("D 예시", async () => {
  let m = exampleModel({ rows: [["ub", 70000]], people: ["ub", "uc", "ud"] });
  eq(summaryOf(m), "ub:70000/23333/46667 uc:0/23333/-23333 ud:0/23334/-23334", "D 예시 1(2차 간 사람만) 사람별");
  eq(transfersOf(m), "ud>ub:23334 uc>ub:23333", "D 예시 1 송금");
  eq(reasonOf(m, "uc"), "70,000원 ÷ 3명 = 23,333원(원 아래 버림)", "D 예시 1 근거(내림)");
  eq(reasonOf(m, "ud"), "70,000원 ÷ 3명 = 23,333원(원 아래 버림) + 끝전 1원(나누는 사람 가운데 맨 뒤)", "D 예시 1 근거(끝전)");
  m = exampleModel({ rows: [["ua", 250000], ["ub", 52000]], people: ORDER5, rules: { ue: { t: "fixed", amount: 10000 } } });
  eq(summaryOf(m), "ua:250000/73000/177000 ub:52000/73000/-21000 uc:0/73000/-73000 ud:0/73000/-73000 ue:0/10000/-10000", "D 예시 2(1만 원 고정) 사람별");
  eq(transfersOf(m), "uc>ua:73000 ud>ua:73000 ub>ua:21000 ue>ua:10000", "D 예시 2 송금");
  eq(reasonOf(m, "ua"), "남은 돈 292,000원(302,000원 − 정해진 금액 10,000원) ÷ 4명 = 73,000원", "D 예시 2 근거(나누어떨어짐 — ‘버림’ 없음)");
  eq(reasonOf(m, "ue"), "정해진 금액 10,000원", "D 예시 2 근거(정해진 금액)");
  ok(m.fixedTotal === 10000 && m.rest === 292000 && m.sharerCount === 4, "D 예시 2 정해진 금액·남은 돈·나누는 사람");
  m = exampleModel({ rows: [["ua", 120000], ["ub", 40000]], people: ["ua", "ub", "uc", "ud"], rules: { uc: { t: "exempt" } } });
  eq(summaryOf(m), "ua:120000/53333/66667 ub:40000/53333/-13333 uc:0/0/0 ud:0/53334/-53334", "D 예시 3(면제) 사람별");
  eq(transfersOf(m), "ud>ua:53334 ub>ua:13333", "D 예시 3 송금");
  eq(reasonOf(m, "uc"), "면제", "D 예시 3 근거(면제)");
  m = exampleModel({ rows: [["ua", 1234567], ["ub", 300000]], people: ["ua", "ub"], basis: "share", rules: { ua: { t: "share", tenths: 60 }, ub: { t: "share", tenths: 40 } }, order: ["ua", "ub"] });
  eq(summaryOf(m), "ua:1234567/920740/313827 ub:300000/613827/-313827", "D 예시 4(6:4) 사람별");
  eq(transfersOf(m), "ub>ua:313827", "D 예시 4 송금");
  eq(reasonOf(m, "ua"), "1,534,567원 × 6/10몫 = 920,740원(원 아래 버림)", "D 예시 4 근거(몫)");
  eq(reasonOf(m, "ub"), "1,534,567원 × 4/10몫 = 613,826원(원 아래 버림) + 끝전 1원(나누는 사람 가운데 맨 뒤)", "D 예시 4 근거(몫·끝전)");
  const ratio = buildSettlementModel([{ id: "r0", user_id: "ua", amount: 1234567, type: "expense" }, { id: "r1", user_id: "ub", amount: 300000, type: "expense" }], [{ user_id: "ua", role: "owner", nickname: "A" }, { user_id: "ub", role: "member", nickname: "B" }], { mode: "ratio", weights: { ua: 6, ub: 4 } });
  eq(ratio.people.map((p) => `${p.user_id}:${p.share}`).join(" "), "ua:920740 ub:613827", "D 예시 4 = 지금 정산의 비율 분배");
  m = exampleModel({ rows: [["ua", 240000], ["ub", 90000], ["ud", 18000]], people: ORDER5 });
  eq(summaryOf(m), "ua:240000/69600/170400 ub:90000/69600/20400 ud:18000/69600/-51600 uc:0/69600/-69600 ue:0/69600/-69600", "D 예시 5(행사) 사람별");
  eq(transfersOf(m), "uc>ua:69600 ue>ua:69600 ud>ua:31200 ud>ub:20400", "D 예시 5 송금(4줄)");
  ok(m.total === 348000 && m.itemCount === 3, "D 예시 5 나눌 지출 348,000원 3건");
  m = exampleModel({ rows: [["ub", 100001]], people: ["ua", "ub", "uc"], basis: "share", rules: { ua: { t: "share", tenths: 20 } }, order: ["ua", "ub", "uc"] });
  eq(summaryOf(m), "ub:100001/25000/75001 ua:0/50000/-50000 uc:0/25001/-25001", "D 예시 6(2몫) 사람별");
  eq(transfersOf(m), "ua>ub:50000 uc>ub:25001", "D 예시 6 송금");
  eq(reasonOf(m, "ua"), "100,001원 × 2/4몫 = 50,000원(원 아래 버림)", "D 예시 6 근거(2몫)");
  m = exampleModel({ rows: [["ua", 50000]], people: ["ua", "ub", "uc"], rules: { ua: { t: "fixed", amount: 30000 }, ub: { t: "fixed", amount: 30000 } } });
  same(m.error, { code: "fixed_over", fixed: 60000, total: 50000 }, "D 예시 7(정해진 금액 합 > 총액) = 오류");
  ok(!m.people && !m.transfers, "D 예시 7 은 사람별·송금이 없다");
  eq(T.treasurerModelErrorTextV229157(m.error), "정해진 금액의 합(60,000원)이 나눌 지출(50,000원)보다 많아요. 정해진 금액을 줄이거나 지출을 더 고르세요.", "D 예시 7 문장");
  m = exampleModel({ rows: [["ua", 50000]], people: ["ua", "ub", "uc"], rules: { ua: { t: "fixed", amount: 20000 }, ub: { t: "exempt" }, uc: { t: "fixed", amount: 20000 } } });
  same(m.error, { code: "no_sharers", rest: 10000 }, "D 예시 8(나눌 사람 없음) = 오류");
  eq(T.treasurerModelErrorTextV229157(m.error), "정해진 금액과 면제를 빼고 남은 10,000원을 나눌 사람이 없어요. 한 명 이상을 ‘나누기’로 두세요.", "D 예시 8 문장");
  m = exampleModel({ rows: [["ua", 90000]], people: ["ub", "uc", "ud"] });
  eq(summaryOf(m), "ua:90000/0/90000 ub:0/30000/-30000 uc:0/30000/-30000 ud:0/30000/-30000", "D 예시 9(지출자가 참여 안 함) 사람별");
  eq(transfersOf(m), "ub>ua:30000 uc>ua:30000 ud>ua:30000", "D 예시 9 송금");
  eq(reasonOf(m, "ua"), "참여 안 함 — 낸 90,000원을 돌려받음", "D 예시 9 근거");
  eq((m.absent || []).map((p) => p.user_id).join(","), "ua", "D 예시 9 참여 안 함 목록");
  m = exampleModel({ rows: [["ua", 100000]], people: ["ua", "ub", "uc"] });
  eq(summaryOf(m), "ua:100000/33333/66667 ub:0/33333/-33333 uc:0/33334/-33334", "D 예시 10(끝전) 사람별");
  eq(transfersOf(m), "uc>ua:33334 ub>ua:33333", "D 예시 10 송금");
  m = exampleModel({ rows: [["ua", 100000]], people: ["uc", "ub", "ua"] });
  eq(summaryOf(m), "ua:100000/33333/66667 ub:0/33333/-33333 uc:0/33334/-33334", "D 참여자를 거꾸로 넘겨도 끝전은 후보 순서의 맨 뒤");
  m = exampleModel({ rows: [["ua", 20000]], people: ["ua", "ub"], rules: { ua: { t: "fixed", amount: 10000 }, ub: { t: "fixed", amount: 10000 } } });
  ok(!m.error && summaryOf(m) === "ua:20000/10000/10000 ub:0/10000/-10000", "D 정해진 금액 합 = 총액이면 나눌 사람이 없어도 된다");
  m = exampleModel({ rows: [], people: ["ua", "ub"], rules: { ua: { t: "exempt" }, ub: { t: "exempt" } } });
  ok(!m.error && m.total === 0 && summaryOf(m) === "ua:0/0/0 ub:0/0/0" && !m.transfers.length, "D 나눌 지출 0원이면 모두 면제여도 오류가 아니다");
  m = exampleModel({ rows: [["ua", 10000]], people: [] });
  same(m.error, { code: "no_participants" }, "D 참여자 없음 = 오류");
  eq(T.treasurerModelErrorTextV229157(m.error), "참여자를 한 명 이상 고르세요.", "D 참여자 없음 문장");
  const many = Array.from({ length: 51 }, (_, i) => `m${i}`);
  m = T.treasurerModelV229157({ rows: [{ id: "r", user_id: "m0", amount: 51000, type: "expense" }], order: many, participants: many, basis: "equal", rules: null });
  same(m.error, { code: "too_many_participants", count: 51 }, "D 참여자 51명 = 오류");
  eq(T.treasurerModelErrorTextV229157(m.error), "한 정산의 참여자는 50명까지예요(지금 51명).", "D 참여자 상한 문장");
  m = T.treasurerModelV229157({ rows: [{ id: "r", user_id: "m0", amount: 50000, type: "expense" }], order: many.slice(0, 50), participants: many.slice(0, 50), basis: "equal", rules: null });
  ok(!m.error && m.people.length === 50 && m.people.every((p) => p.share === 1000), "D 참여자 50명은 계산한다");
  m = T.treasurerModelV229157({ rows: [{ id: "a", user_id: "ua", amount: 5000, type: "income" }, { id: "b", user_id: "", amount: 7000, type: "expense" }, { id: "c", user_id: "ub", amount: 0, type: "expense" }, { id: "d", user_id: "ub", amount: -300, type: "expense" }, { id: "e", user_id: "ub", amount: 999.5, type: "expense" }], order: ["ua", "ub"], participants: ["ua", "ub"], basis: "equal", rules: null });
  ok(m.total === 1000 && m.unknownPaid === 7000 && m.itemCount === 1 && summaryOf(m) === "ub:1000/500/500 ua:0/500/-500", `D 수입·0원·음수는 빼고 지출자 없는 기록은 따로 센다(소수는 반올림) (${summaryOf(m)} ${m.total} ${m.unknownPaid})`);
});

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function randomCase(rand) {
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const roles = ["member", "member", "member", "admin", "viewer", "viewer", "pending", "blocked"];
  const members = Array.from({ length: int(1, 8) }, (_, i) => ({ user_id: `m${i}`, role: i === 0 ? "owner" : roles[int(0, roles.length - 1)], nickname: `사람${i}`, created_at: `2026-07-0${1 + i}T00:00:00.000Z` }));
  const former = Array.from({ length: int(0, 2) }, (_, i) => ({ user_id: `f${i}`, nickname: `나간${i}` }));
  const payers = [...members.map((m) => m.user_id), ...former.map((f) => f.user_id), ""];
  const amount = () => { const r = rand(); return r < 0.05 ? 0 : r < 0.08 ? -int(1, 5000) : r < 0.12 ? int(1, 1000000000) : r < 0.17 ? int(1, 99999) + 0.5 : int(1, 400000); };
  const rows = Array.from({ length: int(0, 14) }, (_, i) => ({ id: `x${i}`, user_id: payers[int(0, payers.length - 1)] || null, type: rand() < 0.08 ? "income" : "expense", amount: amount() }));
  return { members, former, rows, ids: [...members.map((m) => m.user_id), ...former.map((f) => f.user_id)], int };
}

await section("D 무작위 대조(기본 조건 = 지금 정산)", async () => {
  const rand = mulberry32(157);
  const bad = [];
  let compared = 0;
  let shared = 0;
  for (let n = 0; n < 3000; n += 1) {
    const c = randomCase(rand);
    const share = rand() < 0.5;
    const tenths = Object.create(null);
    for (const id of c.ids) tenths[id] = rand() < 0.7 ? c.int(1, 30) : c.int(1, 10000);
    const { order, base, payers } = T.treasurerCandidatesV229157(c.members, c.rows);
    const participants = T.treasurerDefaultPeopleV229157(order, base, payers, null);
    const rules = Object.create(null);
    for (const id of participants) rules[id] = { t: "share", tenths: share ? tenths[id] : 10 };
    const mine = T.treasurerModelV229157({ rows: c.rows, order, participants, basis: share ? "share" : "equal", rules });
    const theirs = buildSettlementModel(c.rows, c.members, { mode: share ? "ratio" : "equal", weights: Object.fromEntries(c.ids.map((id) => [id, tenths[id] / 10])), formerMembers: c.former });
    if (mine.error) { if (bad.length < 4) bad.push(`#${n} 총무 오류 ${JSON.stringify(mine.error)}`); continue; }
    const names = new Map(theirs.people.map((p) => [p.user_id, p.name]));
    const a = JSON.stringify({ people: mine.people.map((p) => [p.user_id, p.paid, p.share, p.balance]), transfers: mine.transfers.map((t) => [names.get(t.from), names.get(t.to), t.amount]), total: mine.total, unknown: mine.unknownPaid, items: mine.itemCount });
    const b = JSON.stringify({ people: theirs.people.map((p) => [p.user_id, p.paid, p.share, p.balance]), transfers: theirs.transfers.map((t) => [t.from, t.to, t.amount]), total: theirs.totalExpense, unknown: theirs.unknownPaid, items: theirs.itemCount });
    compared += 1;
    if (share) shared += 1;
    if (a !== b && bad.length < 4) bad.push(`#${n} ${share ? "몫" : "똑같이"}\n  총무 ${a.slice(0, 400)}\n  지금 ${b.slice(0, 400)}`);
    else if (a !== b) bad.push("…");
  }
  ok(compared === 3000 && shared > 1200, `D 3,000건을 모두 대조했다(몫 ${shared}건)`);
  ok(!bad.length, `D 기본 조건의 총무 계산 = 지금 정산(사람별·송금·합계) — 다른 경우 ${bad.length}건 ${bad.slice(0, 3).join(" / ")}`);
});

await section("D 불변식(무작위 3,000건)", async () => {
  const rand = mulberry32(20261204);
  const bad = [];
  const note = (n, text) => { if (bad.length < 5) bad.push(`#${n} ${text}`); else if (bad.length === 5) bad.push("…"); };
  let done = 0;
  const errors = { no_participants: 0, fixed_over: 0, no_sharers: 0 };
  for (let n = 0; n < 3000; n += 1) {
    const c = randomCase(rand);
    const { order } = T.treasurerCandidatesV229157(c.members, c.rows);
    const participants = order.filter(() => rand() < 0.75);
    const basis = rand() < 0.5 ? "equal" : "share";
    const total = c.rows.filter((r) => r.type !== "income" && r.user_id && Math.round(Number(r.amount)) > 0).reduce((s, r) => s + Math.round(Number(r.amount)), 0);
    const rules = Object.create(null);
    for (const id of participants) {
      const r = rand();
      rules[id] = r < 0.15 ? { t: "fixed", amount: c.int(0, Math.max(1, Math.floor(total / 3))) } : r < 0.25 ? { t: "exempt" } : { t: "share", tenths: c.int(1, 200) };
    }
    const m = T.treasurerModelV229157({ rows: c.rows, order, participants, basis, rules });
    const fixed = participants.filter((id) => rules[id].t === "fixed").reduce((s, id) => s + rules[id].amount, 0);
    const sharers = order.filter((id) => participants.includes(id) && rules[id].t === "share");
    if (!participants.length) { if (m.error?.code !== "no_participants") note(n, `참여자 없음인데 ${JSON.stringify(m.error)}`); errors.no_participants += 1; continue; }
    if (fixed > total) { if (m.error?.code !== "fixed_over" || m.error.fixed !== fixed || m.error.total !== total) note(n, `정해진 금액 넘침인데 ${JSON.stringify(m.error)}`); errors.fixed_over += 1; continue; }
    if (!sharers.length && total - fixed > 0) { if (m.error?.code !== "no_sharers" || m.error.rest !== total - fixed) note(n, `나눌 사람 없음인데 ${JSON.stringify(m.error)}`); errors.no_sharers += 1; continue; }
    if (m.error) { note(n, `뜻밖의 오류 ${JSON.stringify(m.error)}`); continue; }
    done += 1;
    if (m.total !== total || m.people.reduce((s, p) => s + p.share, 0) !== total) note(n, `합 ${m.people.reduce((s, p) => s + p.share, 0)} ≠ 나눌 지출 ${total}`);
    const rest = BigInt(total - fixed);
    const units = sharers.map((id) => BigInt(basis === "equal" ? 10 : rules[id].tenths));
    const unitTotal = units.reduce((a, b) => a + b, 0n);
    for (const p of m.people) {
      if (p.balance !== p.paid - p.share) note(n, `${p.user_id} 차액 ${p.balance} ≠ ${p.paid} − ${p.share}`);
      if (!participants.includes(p.user_id)) { if (p.share !== 0 || p.rule !== "absent") note(n, `참여 안 한 ${p.user_id} 의 몫 ${p.share}`); continue; }
      const rule = rules[p.user_id];
      if (rule.t === "fixed" && p.share !== rule.amount) note(n, `정해진 금액 ${rule.amount} ≠ ${p.share}`);
      if (rule.t === "exempt" && p.share !== 0) note(n, `면제인데 ${p.share}`);
      if (rule.t === "share") {
        const k = sharers.indexOf(p.user_id);
        const exactNum = rest * units[k];
        if (k < sharers.length - 1 && BigInt(p.share) !== exactNum / unitTotal) note(n, `${p.user_id} 내림 ${exactNum / unitTotal} ≠ ${p.share}`);
        const diff = BigInt(p.share) * unitTotal - exactNum;
        if ((diff < 0n ? -diff : diff) >= BigInt(sharers.length) * unitTotal || p.share < 0) note(n, `${p.user_id} 몫 ${p.share} 가 정확한 값에서 너무 멂`);
      }
    }
    const balance = new Map(m.people.map((p) => [p.user_id, p.balance]));
    for (const t of m.transfers) {
      if (!(t.amount > 0) || !(balance.get(t.from) < 0) || !(balance.get(t.to) > 0)) note(n, `송금 ${JSON.stringify(t)} 이 차액과 맞지 않음`);
      balance.set(t.from, balance.get(t.from) + t.amount);
      balance.set(t.to, balance.get(t.to) - t.amount);
    }
    if ([...balance.values()].some((v) => v !== 0)) note(n, "송금 뒤 차액이 남음");
    const nonzero = m.people.filter((p) => p.balance !== 0).length;
    if (m.transfers.length > Math.max(0, nonzero - 1)) note(n, `송금 ${m.transfers.length}줄 > ${nonzero} − 1`);
    for (const p of m.people) { const reason = T.treasurerReasonV229157(p, m); if (!reason || /NaN|undefined|null/.test(reason)) note(n, `근거 ${reason}`); }
  }
  ok(done >= 1500 && errors.no_participants > 0 && errors.fixed_over > 0 && errors.no_sharers > 0, `D 불변식: 계산 ${done}건·오류 ${JSON.stringify(errors)} 가 고루 나왔다`);
  ok(!bad.length, `D 불변식 — 어긋남 ${bad.length}건 ${bad.join(" / ")}`);
});

// ── E 화면 계산 ───────────────────────────────────────────────────────────────────
await section("E 화면 계산", () => withClock("2026-11-20", () => fixture(async (fx) => {
  const users = [["user-mta", "가영"], ["user-mtb", "나래"], ["user-mtc", "다솜"], ["user-mtd", "라온"], ["user-mte", "마루"]];
  for (const [id, name] of users) addUser(fx, id, name);
  addHousehold(fx, "house-mt", "동아리 회비", users.map(([id], i) => [id, i === 0 ? "owner" : "member"]));
  setRow(fx, SWITCH("house-mt"), ON_ROW());
  const A = await fx.cookieFor("user-mta");
  const [a, b, c, d, e] = users.map(([id]) => id);
  const everyone = users.map(([id]) => `&p=${id}`).join("");
  // 예시 5: 행사(기간 중 고른 지출만)
  const room = addTx(fx, "house-mt", a, "2026-11-14", 240000, "숙소");
  const food = addTx(fx, "house-mt", b, "2026-11-15", 90000, "장보기");
  const gift = addTx(fx, "house-mt", c, "2026-11-15", 25000, "기념품");
  const toll = addTx(fx, "house-mt", d, "2026-11-16", 18000, "통행료");
  addTx(fx, "house-mt", a, "2026-11-13", 50000, "행사 전날");
  addTx(fx, "house-mt", a, "2026-11-17", 60000, "행사 다음날");
  const range = `household_id=house-mt&unit=event&month=2026-11&start=2026-11-14&end=2026-11-16&event=${encodeURIComponent("11월 MT")}`;
  const first = await get(fx, P(range), A);
  ok(first.status === 200 && first.text.includes("행사에 넣을 지출 — 4건 중 4건") && [room, food, gift, toll].every((id) => picked(first.text, "e", id)), "E 행사 처음 열기 = 그 기간 지출 4건 모두 넣음");
  ok(first.text.includes("결과 — 11월 MT (2026-11-14~2026-11-16)") && first.text.includes("<b>373,000원</b>"), "E 행사 처음 열기의 결과 머리·나눌 지출");
  const ev = await get(fx, P(`${range}&set=1&basis=equal${everyone}${[room, food, toll].map((id) => `&e=${id}`).join("")}`), A);
  same(personRows(ev.text).map((r) => `${r.name} ${r.paid} ${r.share} ${r.state}`), ["가영 240,000원 69,600원 받을 금액 170,400원", "나래 90,000원 69,600원 받을 금액 20,400원", "라온 18,000원 69,600원 보낼 금액 51,600원", "다솜 0원 69,600원 보낼 금액 69,600원", "마루 0원 69,600원 보낼 금액 69,600원"], "E 예시 5(행사 — 기념품 뺌) 사람별");
  same(transferRows(ev.text), ["다솜 → 가영 69,600원", "마루 → 가영 69,600원", "라온 → 가영 31,200원", "라온 → 나래 20,400원"], "E 예시 5 송금");
  ok(ev.text.includes("행사에 넣을 지출 — 4건 중 3건") && !picked(ev.text, "e", gift) && ev.text.includes("<b>348,000원</b>"), "E 예시 5 고른 지출 수·나눌 지출");
  ok(ev.text.includes("다솜 → 가영 69,600원<br/>"), "E 예시 5 공유 문구에 송금 줄");
  copySamples.push(["총무 화면(행사)", mainOf(ev.text)]);
  // 기간: 범위 안 모든 지출
  const period = await get(fx, P("household_id=house-mt&unit=period&month=2026-11&start=2026-11-13&end=2026-11-17"), A);
  ok(period.text.includes("결과 — 2026-11-13~2026-11-17") && period.text.includes("<b>483,000원</b>") && period.text.includes("6건"), "E 기간 = 범위 안 지출 6건 모두");
  const periodDefault = await get(fx, P("household_id=house-mt&unit=period&month=2026-11"), A);
  ok(periodDefault.text.includes('name="start" value="2026-11-01"') && periodDefault.text.includes('name="end" value="2026-11-20"') && periodDefault.text.includes("<b>483,000원</b>"), "E 이번 달의 기간 처음 값 = 1일~오늘");
  // 예시 2: 정해진 금액(10월)
  addTx(fx, "house-mt", a, "2026-10-10", 250000, "저녁");
  addTx(fx, "house-mt", b, "2026-10-10", 52000, "택시");
  const fixedR = await get(fx, P(`household_id=house-mt&unit=month&month=2026-10&set=1&basis=equal${everyone}&r_${e}=fixed&f_${e}=${encodeURIComponent("10,000")}`), A);
  same(personRows(fixedR.text).map((r) => `${r.name}|${r.rule}|${r.share}|${r.reason}`), [
    "가영|나누기|73,000원|남은 돈 292,000원(302,000원 − 정해진 금액 10,000원) ÷ 4명 = 73,000원",
    "나래|나누기|73,000원|남은 돈 292,000원(302,000원 − 정해진 금액 10,000원) ÷ 4명 = 73,000원",
    "다솜|나누기|73,000원|남은 돈 292,000원(302,000원 − 정해진 금액 10,000원) ÷ 4명 = 73,000원",
    "라온|나누기|73,000원|남은 돈 292,000원(302,000원 − 정해진 금액 10,000원) ÷ 4명 = 73,000원",
    "마루|정해진 금액|10,000원|정해진 금액 10,000원",
  ], "E 예시 2(정해진 금액) 사람별·근거");
  same(transferRows(fixedR.text), ["다솜 → 가영 73,000원", "라온 → 가영 73,000원", "나래 → 가영 21,000원", "마루 → 가영 10,000원"], "E 예시 2 송금");
  ok(fixedR.text.includes('<details class="tsMore" open>') && fixedR.text.includes(`name="f_${e}" value="10,000"`) && fixedR.text.includes(`name="r_${e}" value="fixed" checked`), "E 정해진 금액이 있으면 ‘더 자세히’ 가 펼쳐지고 적은 값이 남는다");
  // 예시 3: 면제(9월) + 지출자 미지정
  addTx(fx, "house-mt", a, "2026-09-10", 120000, "저녁");
  addTx(fx, "house-mt", b, "2026-09-10", 40000, "케이크");
  addTx(fx, "house-mt", null, "2026-09-11", 7000, "누가 냈지");
  const exempt = await get(fx, P(`household_id=house-mt&month=2026-09&set=1&basis=equal&p=${a}&p=${b}&p=${c}&p=${d}&r_${c}=exempt`), A);
  same(personRows(exempt.text).map((r) => `${r.name} ${r.share} ${r.state}`), ["가영 53,333원 받을 금액 66,667원", "나래 53,333원 보낼 금액 13,333원", "다솜 0원 정산 차액 없음", "라온 53,334원 보낼 금액 53,334원"], "E 예시 3(면제) 사람별");
  same(transferRows(exempt.text), ["라온 → 가영 53,334원", "나래 → 가영 13,333원"], "E 예시 3 송금");
  ok(notesOf(exempt.text).includes("지출자 미지정 7,000원은 정산에서 뺐어요. 기록 화면에서 지출자를 정한 뒤 다시 계산하세요."), "E 지출자 미지정 기록은 빼고 알린다");
  // 예시 9: 참여하지 않은 지출자(8월)
  addTx(fx, "house-mt", a, "2026-08-10", 90000, "나들이");
  const absent = await get(fx, P(`household_id=house-mt&month=2026-08&set=1&basis=equal&p=${b}&p=${c}&p=${d}`), A);
  same(personRows(absent.text).map((r) => `${r.name}|${r.rule}|${r.share}|${r.state}|${r.reason}`), ["가영|참여 안 함|0원|받을 금액 90,000원|참여 안 함 — 낸 90,000원을 돌려받음", "나래|나누기|30,000원|보낼 금액 30,000원|90,000원 ÷ 3명 = 30,000원", "다솜|나누기|30,000원|보낼 금액 30,000원|90,000원 ÷ 3명 = 30,000원", "라온|나누기|30,000원|보낼 금액 30,000원|90,000원 ÷ 3명 = 30,000원"], "E 예시 9(참여 안 함) 사람별");
  ok(notesOf(absent.text).includes("가영 님은 이번 정산에 참여하지 않아 낸 90,000원을 모두 돌려받아요."), "E 참여하지 않은 지출자 알림");
  same(transferRows(absent.text), ["나래 → 가영 30,000원", "다솜 → 가영 30,000원", "라온 → 가영 30,000원"], "E 예시 9 송금");
  // 예시 6: 몫(7월) — 주소의 참여자 순서와 상관없이 끝전은 후보 순서의 맨 뒤
  addTx(fx, "house-mt", b, "2026-07-10", 100001, "회식");
  const shareR = await get(fx, P(`household_id=house-mt&month=2026-07&set=1&basis=share&p=${c}&p=${b}&p=${a}&w_${a}=2&w_${b}=1&w_${c}=1`), A);
  same(personRows(shareR.text).map((r) => `${r.name}|${r.rule}|${r.share}|${r.reason}`), ["나래|나누기 · 몫 1|25,000원|100,001원 × 1/4몫 = 25,000원(원 아래 버림)", "가영|나누기 · 몫 2|50,000원|100,001원 × 2/4몫 = 50,000원(원 아래 버림)", "다솜|나누기 · 몫 1|25,001원|100,001원 × 1/4몫 = 25,000원(원 아래 버림) + 끝전 1원(나누는 사람 가운데 맨 뒤)"], "E 예시 6(몫) 사람별·근거");
  same(transferRows(shareR.text), ["가영 → 나래 50,000원", "다솜 → 나래 25,001원"], "E 예시 6 송금");
  ok(picked(shareR.text, "basis", "share") && shareR.text.includes(`name="w_${a}" min="0.1" max="1000" step="0.1" value="2"`), "E 몫 칸에 적은 값이 남는다");
  const equalHidden = await get(fx, P(`household_id=house-mt&month=2026-07&set=1&basis=equal&p=${a}&p=${b}&w_${a}=abc`), A);
  ok(!errorOf(equalHidden.text) && computed(equalHidden.text), "E ‘똑같이’ 면 숨은 몫 칸의 값은 읽지 않는다(오류 아님)");
  // 환불 연결 플래그
  fx.env.REFUND_LINKS_ENABLED = "1";
  const refund = await get(fx, P("household_id=house-mt&month=2026-07"), A);
  delete fx.env.REFUND_LINKS_ENABLED;
  ok(notesOf(refund.text).includes("환불 연결은 총무 정산 계산에 들어가지 않아요.") && computed(refund.text), "E 환불 연결을 켠 운영에서는 총무 정산이 환불을 빼지 않는다고 알린다");
  // 기본으로 연 총무 정산 = 지금 정산(조회 전용 지출자·나간 사람·지출자 없는 기록 포함)
  addUser(fx, "user-view", "보기만");
  addMember(fx, "house-home", "user-view", "viewer", "2026-07-04T00:00:00.000Z");
  addUser(fx, "user-left", "떠난이");
  addTx(fx, "house-home", "user-view", "2026-07-21", 33333, "보기만 낸 돈");
  addTx(fx, "house-home", "user-left", "2026-07-22", 77777, "나간 사람 낸 돈");
  addTx(fx, "house-home", null, "2026-07-23", 1000, "지출자 없음");
  setRow(fx, SWITCH("house-home"), ON_ROW());
  for (const [label, tq, sq] of [
    ["똑같이(기본으로 열기)", "", ""],
    ["몫 = 비율 분배", "&set=1&basis=share&p=user-bin&p=user-wifi&p=user-view&p=user-left&w_user-bin=0.6&w_user-wifi=0.4&w_user-view=1&w_user-left=1", "&mode=ratio&weight_user-bin=0.6&weight_user-wifi=0.4&weight_user-view=1"],
    ["몫(정수) = 인원수 분배", "&set=1&basis=share&p=user-bin&p=user-wifi&p=user-view&p=user-left&w_user-bin=3&w_user-wifi=2", "&mode=headcount&weight_user-bin=3&weight_user-wifi=2"],
  ]) {
    const t = await get(fx, P(`household_id=house-home&month=2026-07${tq}`), fx.cookie);
    const s = await get(fx, `/settlement-summary?household_id=house-home&month=2026-07${sq}`, fx.cookie);
    const tt = transferRows(t.text);
    const st = transferRows(s.text);
    ok(tt.length >= 2 && JSON.stringify(tt) === JSON.stringify(st), `E ${label}: 총무 정산의 송금 = 지금 정산의 송금 (${tt.join(", ")} / ${st.join(", ")})`);
  }
  const homeDefault = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(picked(homeDefault.text, "p", "user-view") && picked(homeDefault.text, "p", "user-left") && homeDefault.text.includes("떠난이(나간 구성원)"), "E 지출한 조회 전용·나간 사람은 기본으로 고르고 나간 사람은 ‘(나간 구성원)’ 이름");
})));

// ── F 잘못된 입력·상한 ─────────────────────────────────────────────────────────────
await section("F 잘못된 입력·상한", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const H = "household_id=house-home";
  const julyTotal = fx.db.transactions.filter((r) => r.household_id === "house-home" && String(r.transaction_date).startsWith("2026-07") && r.type !== "income" && r.user_id).reduce((s, r) => s + Number(r.amount), 0);
  const tooMany = `${H}&month=2026-07&${Array.from({ length: 1201 }, (_, i) => `z${i}=1`).join("&")}`;
  const rangeCases = [
    ["단위 year", `${H}&unit=year&month=2026-07`, MSG.form],
    ["없는 날짜", `${H}&unit=period&month=2026-07&start=2026-02-30&end=2026-03-01`, MSG.date],
    ["날짜 꼴(점)", `${H}&unit=period&month=2026-07&start=2026.07.01&end=2026-07-02`, MSG.date],
    ["끝 날짜만 없음", `${H}&unit=period&month=2026-07&start=2026-07-01`, MSG.date],
    ["끝이 앞", `${H}&unit=period&month=2026-07&start=2026-07-10&end=2026-07-01`, MSG.date_order],
    ["367일", `${H}&unit=period&month=2026-07&start=2025-07-01&end=2026-07-02`, MSG.date_span],
    ["행사 이름 없음", `${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-02&event=`, MSG.event_name],
    ["행사 이름 41자", `${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-02&event=${"가".repeat(41)}`, MSG.event_name],
    ["행사 이름 줄바꿈", `${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-02&event=a%0Ab`, MSG.event_name],
    ["행사 이름 U+2028", `${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-02&event=a%E2%80%A8b`, MSG.event_name],
    ["주소 칸 1,201개", tooMany, MSG.form],
  ];
  for (const [label, query, message] of rangeCases) {
    const r = await traced(() => get(fx, P(query), fx.cookie));
    ok(r.status === 200 && errorOf(r.text) === message && !computed(r.text) && r.text.includes("위 범위를 고친 뒤 [이 범위로 보기]를 눌러 주세요."), `F 범위 오류 ${label} → ‘${message}’ (실제 ‘${errorOf(r.text)}’)`);
    ok(!r.calls.some((c) => c.table === "transactions"), `F 범위 오류 ${label} 는 기록을 읽지 않는다`);
    if (label === "없는 날짜") copySamples.push(["총무 화면(범위 오류)", mainOf(r.text)]);
  }
  const fine366 = await get(fx, P(`${H}&unit=period&month=2026-07&start=2025-07-02&end=2026-07-02`), fx.cookie);
  ok(!errorOf(fine366.text) && computed(fine366.text), "F 366일 기간은 받는다");
  const fine40 = await get(fx, P(`${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-31&event=${encodeURIComponent("가".repeat(40))}`), fx.cookie);
  ok(!errorOf(fine40.text) && computed(fine40.text), "F 행사 이름 40자는 받는다");
  const S1 = `${H}&month=2026-07&set=1`;
  const setCases = [
    ["나누는 법 half", `${S1}&basis=half&p=user-bin`, MSG.form],
    ["나누는 법 없음", `${S1}&p=user-bin`, MSG.form],
    ["사람 id 꼴", `${S1}&basis=equal&p=user-bin&p=${encodeURIComponent("bad id")}`, MSG.unknown_person],
    ["없는 사람", `${S1}&basis=equal&p=user-bin&p=user-ghost`, MSG.unknown_person],
    ["다른 가계부만의 사람(몫 칸)", `${S1}&basis=equal&p=user-bin&w_user-trip-only=2`, MSG.unknown_person],
    ["정해진 금액 비움", `${S1}&basis=equal&p=user-bin&p=user-wifi&r_user-bin=fixed`, MSG.amount_empty],
    ["규칙 half", `${S1}&basis=equal&p=user-bin&r_user-bin=half`, MSG.form],
    ["참여자 없음", `${S1}&basis=equal`, MSG.no_participants],
    ["행사 기록 101개", `${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-31&event=x&set=1&basis=equal&p=user-bin&${Array.from({ length: 101 }, (_, i) => `e=t${i}`).join("&")}`, MSG.form],
  ];
  for (const [value, shown] of [["1만", "1만"], ["10만", "10만"], ["1,0000", "1,0000"], ["10000000001", "10000000001"], ["-5", "-5"], ["1.5", "1.5"], ["１０", "１０"], ["1e2", "1e2"], ["10,000원", "10,000원"]]) {
    setCases.push([`정해진 금액 ${value}`, `${S1}&basis=equal&p=user-bin&p=user-wifi&r_user-bin=fixed&f_user-bin=${encodeURIComponent(value)}`, `‘${shown}’은 금액으로 읽지 못했어요. 숫자만 적어 주세요(예: 10000).`]);
  }
  for (const value of ["0", "1.25", "1e2", "１０", "-1", "abc", "1000.1", "10001", "1,5", ".5"]) {
    setCases.push([`몫 ${value}`, `${S1}&basis=share&p=user-bin&p=user-wifi&w_user-bin=${encodeURIComponent(value)}`, MSG.weight]);
  }
  for (const [label, query, message] of setCases) {
    const r = await get(fx, P(query), fx.cookie);
    ok(r.status === 200 && errorOf(r.text) === message && !computed(r.text) && r.text.includes('<form class="tsSplit"'), `F 고른 값 오류 ${label} → ‘${message}’ (실제 ‘${errorOf(r.text)}’)`);
  }
  for (const [value, amount] of [["10000", 10000], ["10,000", 10000], ["0", 0], ["1000000000", 1000000000]]) {
    const r = await get(fx, P(`${S1}&basis=equal&p=user-bin&p=user-wifi&r_user-wifi=fixed&f_user-wifi=${encodeURIComponent(value)}`), fx.cookie);
    if (amount > julyTotal) ok(errorOf(r.text) === `정해진 금액의 합(${won(amount)})이 나눌 지출(${won(julyTotal)})보다 많아요. 정해진 금액을 줄이거나 지출을 더 고르세요.`, `F 정해진 금액 ${value} 는 읽고 총액을 넘으면 그 오류 (‘${errorOf(r.text)}’)`);
    else ok(!errorOf(r.text) && personRows(r.text).some((row) => row.name === "WIFI♥" && row.share === won(amount)), `F 정해진 금액 ${value} 를 읽는다 (‘${errorOf(r.text)}’)`);
  }
  for (const [value, tenths] of [["0.1", "0.1"], ["1000", "1000"], ["1.5", "1.5"], ["2.0", "2"], ["007", "7"]]) {
    const r = await get(fx, P(`${S1}&basis=share&p=user-bin&p=user-wifi&w_user-bin=${encodeURIComponent(value)}`), fx.cookie);
    ok(!errorOf(r.text) && personRows(r.text).some((row) => row.name === "Bin" && row.rule === `나누기 · 몫 ${tenths}`), `F 몫 ${value} 를 읽는다 (‘${errorOf(r.text)}’)`);
  }
  const both = await get(fx, P(`${S1}&basis=equal&p=user-bin&p=user-wifi&r_user-bin=exempt&r_user-wifi=exempt`), fx.cookie);
  eq(errorOf(both.text), `정해진 금액과 면제를 빼고 남은 ${won(julyTotal)}을 나눌 사람이 없어요. 한 명 이상을 ‘나누기’로 두세요.`, "F 모두 면제 = 나눌 사람 없음");
  // 행사 기록 100건 경계·기록 6,000건 경계는 따로 만든 가계부에서
  addHousehold(fx, "house-cap", "상한 시험", [["user-bin", "owner"]]);
  setRow(fx, SWITCH("house-cap"), ON_ROW());
  for (let i = 0; i < 100; i += 1) addTx(fx, "house-cap", "user-bin", "2026-10-05", 1000 + i, `백 건 ${i}`);
  for (let i = 0; i < 101; i += 1) addTx(fx, "house-cap", "user-bin", "2026-10-06", 1000 + i, `백한 건 ${i}`);
  const hundred = await get(fx, P("household_id=house-cap&unit=event&month=2026-10&start=2026-10-05&end=2026-10-05&event=x"), fx.cookie);
  ok(!errorOf(hundred.text) && hundred.text.includes("행사에 넣을 지출 — 100건 중 100건"), "F 행사 기록 100건은 받는다");
  const hundredOne = await get(fx, P("household_id=house-cap&unit=event&month=2026-10&start=2026-10-06&end=2026-10-06&event=x"), fx.cookie);
  eq(errorOf(hundredOne.text), MSG.event_rows, "F 행사 기간의 지출 101건 = 오류(계산하지 않음)");
  ok(!computed(hundredOne.text), "F 행사 기록 상한을 넘으면 결과가 없다");
  for (let i = 0; i < 6001; i += 1) addTx(fx, "house-cap", "user-bin", `2026-09-${String(1 + (i % 28)).padStart(2, "0")}`, 100, `육천 ${i}`, { id: `tx-v229157-six-${i}` });
  const sixK = await traced(() => get(fx, P("household_id=house-cap&unit=period&month=2026-09&start=2026-09-01&end=2026-09-30"), fx.cookie));
  ok(errorOf(sixK.text) === MSG.row_limit && !computed(sixK.text), `F 기간의 기록 6,001건 = 오류 (‘${errorOf(sixK.text)}’)`);
  ok(sixK.calls.length <= 30, `F 기록 상한 화면의 DB 호출 ${sixK.calls.length}회 ≤ 30`);
  // 참여자 50명 상한(52명 가계부)
  const big = [["user-bin", "owner"]];
  for (let i = 1; i <= 51; i += 1) { const id = `user-big-${String(i).padStart(2, "0")}`; addUser(fx, id, `사람${i}`); big.push([id, "member"]); }
  addHousehold(fx, "house-big", "큰 모임", big);
  setRow(fx, SWITCH("house-big"), ON_ROW());
  addTx(fx, "house-big", "user-bin", "2026-11-03", 52000, "모임");
  const bigPage = await get(fx, P("household_id=house-big&month=2026-11"), fx.cookie);
  eq(errorOf(bigPage.text), "한 정산의 참여자는 50명까지예요(지금 52명).", "F 기본 참여자 52명 = 참여자 상한 오류");
  ok(bigPage.text.includes("모두 빼고 다시 고르기") && !bigPage.text.includes('name="w_') && !bigPage.text.includes('name="r_'), "F 참여자 상한을 넘으면 ‘모두 빼고 다시 고르기’ 만 있고 몫·규칙 칸은 그리지 않는다");
  const fifty = await get(fx, P(`household_id=house-big&month=2026-11&set=1&basis=equal${big.slice(0, 50).map(([id]) => `&p=${id}`).join("")}`), fx.cookie);
  ok(!errorOf(fifty.text) && personRows(fifty.text).length === 50 && personRows(fifty.text).every((row) => row.share === "1,040원"), "F 50명을 고르면 계산한다");
})));

// ── G 기본값 ─────────────────────────────────────────────────────────────────────
await section("G 기본값", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const D = () => rowOf(fx, DEFAULTS("house-home"))?.value;
  const save = (cookie, pairs, opts) => send(fx, "/my/settlement/treasurer-defaults", new URLSearchParams(pairs), cookie, opts);
  const f1 = [["household_id", "house-home"], ["unit", "month"], ["month", "2026-07"], ["set", "1"], ["basis", "share"], ["p", "user-bin"], ["w_user-bin", "1.5"], ["w_user-wifi", "2"], ["defaults", "save"]];
  const r1 = await save(fx.cookie, f1);
  eq(r1.location, "/settlement-summary/treasurer?household_id=house-home&unit=month&month=2026-07&set=1&basis=share&p=user-bin&w_user-bin=1.5&w_user-wifi=2&msg=treasurer_defaults_saved", "G 소유자 저장 → 같은 고른 값으로 총무 화면 + 저장 알림");
  const v1 = JSON.parse(D() || "{}");
  same([v1.v, v1.exclude, v1.include, v1.basis, v1.weights, v1.saved_by], [1, ["user-wifi"], [], "share", { "user-bin": "1.5" }, "user-bin"], "G 저장한 기본값 줄(뺄 사람·나누는 법·1 이 아닌 몫 — 고르지 않은 사람의 몫은 담지 않는다)");
  ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(v1.saved_at)), "G 저장 시각");
  const shown = await get(fx, r1.location, fx.cookie);
  ok(shown.text.includes('<div class="ok" role="status">이 선택을 기본값으로 저장했어요.</div>'), "G 저장 알림");
  const d1 = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(picked(d1.text, "p", "user-bin") && !picked(d1.text, "p", "user-wifi"), "G 처음 열기 = 기본값(뺄 사람이 빠진다)");
  ok(picked(d1.text, "basis", "share") && d1.text.includes('name="w_user-bin" min="0.1" max="1000" step="0.1" value="1.5"'), "G 처음 열기 = 기본값의 나누는 법·몫");
  ok(notesOf(d1.text).some((t) => t.startsWith("WIFI♥ 님은 이번 정산에 참여하지 않아 낸 ")), "G 기본값으로 빠진 지출자는 돌려받는다는 알림");
  const other = await get(fx, P("household_id=house-home&month=2026-08"), fx.cookie);
  ok(picked(other.text, "p", "user-bin") && !picked(other.text, "p", "user-wifi"), "G 기본값은 다른 달에도 쓰인다");
  // 구성원·다른 출처·남의 가계부
  const before = D();
  const r2 = await save(await fx.cookieFor("user-wifi"), f1);
  ok(r2.status === 303 && r2.location.endsWith("&err=treasurer_defaults_manage") && D() === before, `G 구성원의 저장은 거절하고 쓰지 않는다 (${r2.location})`);
  const denied = await get(fx, r2.location, await fx.cookieFor("user-wifi"));
  ok(denied.text.includes('<div class="error" role="alert">기본값은 소유자·관리자만 저장할 수 있어요.</div>'), "G 거절 알림");
  const r3 = await save(fx.cookie, f1, { origin: "https://evil.example", site: "cross-site" });
  ok(r3.status === 403 && D() === before, `G 다른 출처의 저장은 403 (${r3.status})`);
  const r3b = await save(await fx.cookieFor("user-wifi"), [["household_id", "house-trip"], ["month", "2026-07"], ["defaults", "clear"]]);
  ok(r3b.status === 303 && r3b.location === "/my?err=no_household" && !rowOf(fx, DEFAULTS("house-trip")), `G 참여하지 않은 가계부에는 쓰지 않는다 (${r3b.location})`);
  const anon = await save("", f1);
  ok(anon.status === 303 && D() === before, "G 세션 없으면 쓰지 않는다");
  // 잘못된 값
  for (const [label, pairs] of [
    ["몫 abc", [["household_id", "house-home"], ["month", "2026-07"], ["basis", "share"], ["p", "user-bin"], ["w_user-bin", "abc"], ["defaults", "save"]]],
    ["몫 1.25", [["household_id", "house-home"], ["month", "2026-07"], ["basis", "share"], ["p", "user-bin"], ["w_user-bin", "1.25"], ["defaults", "save"]]],
    ["나누는 법 없음", [["household_id", "house-home"], ["month", "2026-07"], ["p", "user-bin"], ["defaults", "save"]]],
    ["동작 bogus", [["household_id", "house-home"], ["month", "2026-07"], ["basis", "equal"], ["p", "user-bin"], ["defaults", "bogus"]]],
  ]) {
    const r = await save(fx.cookie, pairs);
    ok(r.location.endsWith("&err=treasurer_defaults_invalid") && D() === before, `G ${label} = 거절·쓰지 않음 (${r.location})`);
  }
  // 스위치 꺼짐·못 읽음 = 쓰지 않음
  setRow(fx, SWITCH("house-home"), OFF_ROW);
  const r4 = await save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["defaults", "clear"]]);
  ok(r4.location === "/settlement-summary?household_id=house-home&month=2026-07" && D() === before, `G 스위치가 꺼졌으면 쓰지 않고 정산 화면으로 (${r4.location})`);
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const r4b = await failing(switchRead, () => save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["defaults", "clear"]]));
  ok(r4b.location.endsWith("&err=treasurer_defaults_failed") && D() === before, `G 잠금 안에서 스위치를 못 읽으면 쓰지 않는다 (${r4b.location})`);
  const r4c = await failing(({ table, method, body }) => table === "accountbook_settings" && method === "POST" && body.includes("treasurer_defaults_v229157:"), () => save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["defaults", "clear"]]));
  ok(r4c.location.endsWith("&err=treasurer_defaults_failed") && D() === before, `G 저장이 실패하면 알린다 (${r4c.location})`);
  // 지우기
  const r5 = await save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["defaults", "clear"]]);
  ok(r5.location === "/settlement-summary/treasurer?household_id=house-home&month=2026-07&msg=treasurer_defaults_cleared" && D() === "", `G 지우기 = 빈 값 (${r5.location})`);
  const d2 = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(picked(d2.text, "p", "user-bin") && picked(d2.text, "p", "user-wifi") && picked(d2.text, "basis", "equal") && !notesOf(d2.text).length, "G 지운 뒤 처음 열기 = 지금 정산과 같은 참여자·똑같이·알림 없음");
  // 조회 전용 include · 뒤에 들어온 구성원
  addUser(fx, "user-view", "보기만");
  addMember(fx, "house-home", "user-view", "viewer", "2026-07-04T00:00:00.000Z");
  const r6 = await save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["set", "1"], ["basis", "equal"], ["p", "user-bin"], ["p", "user-view"], ["w_user-view", "3"], ["defaults", "save"]]);
  const v6 = JSON.parse(D() || "{}");
  ok(r6.location.endsWith("&msg=treasurer_defaults_saved") && JSON.stringify([v6.exclude, v6.include, v6.basis, v6.weights]) === JSON.stringify([["user-wifi"], ["user-view"], "equal", {}]), `G 고른 조회 전용은 include 로, ‘똑같이’ 면 몫을 담지 않는다 (${D()})`);
  addUser(fx, "user-new", "새사람");
  addMember(fx, "house-home", "user-new", "member", "2026-11-01T00:00:00.000Z");
  const d3 = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(picked(d3.text, "p", "user-bin") && picked(d3.text, "p", "user-view") && picked(d3.text, "p", "user-new") && !picked(d3.text, "p", "user-wifi"), "G 기본값 뒤에 들어온 구성원은 기본으로 고르고, 고른 조회 전용도 되살린다");
  // 지난 구성원·꼴 틀림·못 읽음
  setRow(fx, DEFAULTS("house-home"), JSON.stringify({ v: 1, exclude: ["user-gone"], include: ["user-gone2"], basis: "equal", weights: { "user-old": "2" } }));
  const d4 = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(notesOf(d4.text).includes("기본값의 3명은 지금 구성원이 아니어서 뺐어요.") && picked(d4.text, "p", "user-wifi"), "G 지금 구성원이 아닌 기본값 id 는 빼고 알린다");
  for (const [label, value] of [["JSON 아님", "{broken"], ["v:2", JSON.stringify({ v: 2, exclude: [] })], ["exclude 가 글", JSON.stringify({ v: 1, exclude: "user-wifi" })], ["몫 꼴 틀림", JSON.stringify({ v: 1, weights: { "user-bin": 2 } })], ["나누는 법 half", JSON.stringify({ v: 1, basis: "half" })], ["id 꼴 틀림", JSON.stringify({ v: 1, exclude: ["bad id"] })], ["exclude 1,001개", JSON.stringify({ v: 1, exclude: Array.from({ length: 1001 }, (_, i) => `u${i}`) })]]) {
    setRow(fx, DEFAULTS("house-home"), value);
    const r = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
    ok(notesOf(r.text).includes("기본값을 읽지 못해 쓰지 않았어요.") && picked(r.text, "p", "user-wifi") && picked(r.text, "p", "user-bin") && computed(r.text), `G 기본값 줄 ${label} = 알림 + 기본 참여자로 계산`);
  }
  setRow(fx, DEFAULTS("house-home"), JSON.stringify({ v: 1, exclude: ["user-wifi"] }));
  const unreadable = await failing(({ table, method, search }) => table === "accountbook_settings" && method === "GET" && search.includes("treasurer_defaults_v229157:"), () => get(fx, P("household_id=house-home&month=2026-07"), fx.cookie));
  ok(unreadable.status === 200 && notesOf(unreadable.text).includes("기본값을 읽지 못해 쓰지 않았어요.") && picked(unreadable.text, "p", "user-wifi"), "G 기본값을 못 읽으면 알리고 기본 참여자로 계산");
  // 50명 넘는 선택은 기본값으로 저장하지 않는다
  const big = [["user-bin", "owner"]];
  for (let i = 1; i <= 51; i += 1) { const id = `user-big-${String(i).padStart(2, "0")}`; addUser(fx, id, `사람${i}`); big.push([id, "member"]); }
  addHousehold(fx, "house-big", "큰 모임", big);
  setRow(fx, SWITCH("house-big"), ON_ROW());
  const r7 = await save(fx.cookie, [["household_id", "house-big"], ["month", "2026-11"], ["basis", "equal"], ...big.map(([id]) => ["p", id]), ["defaults", "save"]]);
  ok(r7.location.endsWith("&err=treasurer_defaults_too_many") && !rowOf(fx, DEFAULTS("house-big")), `G 52명 선택은 기본값으로 저장하지 않는다 (${r7.location.slice(-60)})`);
  const r8 = await save(fx.cookie, [["household_id", "house-big"], ["month", "2026-11"], ["basis", "equal"], ...big.slice(0, 50).map(([id]) => ["p", id]), ["defaults", "save"]]);
  ok(r8.location.endsWith("&msg=treasurer_defaults_saved") && JSON.stringify(JSON.parse(rowOf(fx, DEFAULTS("house-big"))?.value || "{}").exclude) === JSON.stringify(["user-big-50", "user-big-51"]), "G 50명 선택은 저장하고 나머지는 뺄 사람으로");
  const bigOpen = await get(fx, P("household_id=house-big&month=2026-11"), fx.cookie);
  ok(!errorOf(bigOpen.text) && !picked(bigOpen.text, "p", "user-big-51") && picked(bigOpen.text, "p", "user-big-49"), "G 그 기본값으로 큰 모임을 열면 50명으로 계산한다");
})));

// ── H 관리 스위치 ──────────────────────────────────────────────────────────────────
await section("H 관리 스위치", () => withClock("2026-11-20", () => fixture(async (fx) => {
  const HID = "5a157000-0157-4157-8157-000000000157";
  addHousehold(fx, HID, "총무 시험 가계부", [["user-bin", "owner"], ["user-wifi", "member"]]);
  addTx(fx, HID, "user-bin", "2026-11-03", 30000, "회비");
  fx.env.ADMIN_PASSWORD = "treasurer-v229157-admin";
  fx.env.ADMIN_SESSION_SECRET = "treasurer-v229157-admin-session";
  resetIsolateState();
  const login = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/admin/households" }).toString() }), fx.env, ctx);
  const A = ((login.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(A), "H 관리자 로그인 쿠키");
  const logsOf = () => fx.db.accountbook_settings.filter((row) => String(row.key).startsWith(`admin_log_v229154:${HID}:`)).map((row) => JSON.parse(row.value));
  const turn = (value, cookie = A, opts = { origin: "null", site: "same-origin" }) => send(fx, "/admin/households/treasurer", { household_id: HID, turn: value }, cookie, opts);
  const detail = () => get(fx, `/admin/households/${HID}`, A);
  const ON_BUTTON = '<input type="hidden" name="turn" value="on"/><button class="adcBtn primary" type="submit">총무 기능 켜기</button>';
  const OFF_BUTTON = '<input type="hidden" name="turn" value="off"/><button class="adcBtn" type="submit">총무 기능 끄기</button>';
  const d0 = await traced(() => detail());
  ok(d0.status === 200 && d0.text.includes("<dt>총무 기능</dt><dd>꺼짐</dd>") && d0.text.includes('<section class="adcPanel"><h2>총무 기능</h2>') && d0.text.includes(ON_BUTTON) && !d0.text.includes(OFF_BUTTON), "H 줄 없는 가계부의 상세 = 꺼짐·켜기 단추");
  ok(d0.calls.length <= 20, `H 상세 한 번의 DB 호출 ${d0.calls.length}회 ≤ 20`);
  eq(treasurerReads(d0.calls).length, 1, "H 상세는 스위치 줄을 한 번 읽는다");
  const panel = (d0.text.match(/<section class="adcPanel"><h2>총무 기능<\/h2>[\s\S]*?<\/section>/) || [""])[0];
  ok(panel.includes(`<form method="post" action="/admin/households/treasurer" class="adcInline"><input type="hidden" name="household_id" value="${HID}"/>`), "H 판의 폼 = 같은 가계부 id 를 담은 관리 POST");
  copySamples.push(["관리 상세 판", panel]);
  // 켜기
  const on1 = await turn("on");
  eq(on1.location, `/admin/households/${HID}?msg=treasurer_on`, "H 켜기 → 상세 + 켰다는 알림");
  const row1 = JSON.parse(rowOf(fx, SWITCH(HID))?.value || "{}");
  ok(row1.v === 1 && row1.on === true && row1.source === "admin" && row1.by === "admin" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(String(row1.at)) && Object.keys(row1).length === 5, `H 켠 줄 꼴 (${rowOf(fx, SWITCH(HID))?.value})`);
  same(logsOf().map((l) => l.action), ["treasurer_on"], "H 켜기 처리 기록 한 줄");
  const d1 = await get(fx, on1.location, A);
  ok(d1.text.includes('<div class="adcNotice adcOk" role="status">총무 기능을 켰어요.</div>') && d1.text.includes('<dt>총무 기능</dt><dd><span class="adcBadge role">켜짐</span>') && d1.text.includes("관리자가 켬") && d1.text.includes(OFF_BUTTON) && !d1.text.includes(ON_BUTTON) && d1.text.includes("총무 기능 켬"), "H 켠 뒤 상세 = 켜짐·끄기 단추·처리 기록 ‘총무 기능 켬’");
  const userSide = await get(fx, `/settlement-summary?household_id=${HID}&month=2026-11`, fx.cookie);
  ok(userSide.text.includes("총무 정산 열기"), "H 켠 가계부의 사용자 정산 화면에 카드");
  // 같은 상태
  const rowBefore = rowOf(fx, SWITCH(HID)).value;
  const same1 = await traced(() => turn("on"));
  ok(same1.location === `/admin/households/${HID}?msg=treasurer_same` && rowOf(fx, SWITCH(HID)).value === rowBefore && logsOf().length === 1, `H 이미 켜졌으면 쓰지도 기록하지도 않는다 (${same1.location})`);
  ok(!writesOf(same1.calls).some((c) => c.table === "accountbook_settings"), "H 같은 상태 POST 는 설정 표에 쓰지 않는다");
  // 출처·세션·잘못된 값
  for (const [label, cookie, opts] of [["다른 출처", A, { origin: "https://evil.example", site: "cross-site" }], ["머리 없음", A, { origin: null, site: null }], ["Origin null + same-site", A, { origin: "null", site: "same-site" }], ["Origin null + none", A, { origin: "null", site: "none" }]]) {
    const r = await turn("off", cookie, opts);
    ok(r.status === 403 && JSON.parse(rowOf(fx, SWITCH(HID)).value).on === true, `H ${label} 관리 POST 는 403·바꾸지 않음 (${r.status})`);
  }
  const asUser = await turn("off", fx.cookie, { origin: BASE, site: "same-origin" });
  ok(asUser.status === 303 && !asUser.location.startsWith(`/admin/households/${HID}?msg=`) && JSON.parse(rowOf(fx, SWITCH(HID)).value).on === true, `H 사용자 세션의 관리 POST 는 처리하지 않는다 (${asUser.location})`);
  const invalid = await turn("maybe");
  ok(invalid.location === `/admin/households/${HID}?err=treasurer_failed` && rowOf(fx, SWITCH(HID)).value === rowBefore && logsOf().length === 1, `H 잘못된 turn 값 = 바꾸지 않음 (${invalid.location})`);
  const unread = await failing(switchRead, () => turn("off"));
  ok(unread.location === `/admin/households/${HID}?err=treasurer_unreadable` && rowOf(fx, SWITCH(HID)).value === rowBefore && logsOf().length === 1, `H 지금 상태를 못 읽으면 바꾸지 않는다 (${unread.location})`);
  const dUnread = await failing(switchRead, () => detail());
  ok(dUnread.status === 200 && dUnread.text.includes("<dt>총무 기능</dt><dd>읽지 못함</dd>") && dUnread.text.includes(ON_BUTTON) && dUnread.text.includes(OFF_BUTTON), "H 상세에서 스위치를 못 읽으면 ‘읽지 못함’·두 단추(상세는 실패하지 않는다)");
  // 끄기
  const off1 = await turn("off");
  eq(off1.location, `/admin/households/${HID}?msg=treasurer_off`, "H 끄기 → 상세 + 껐다는 알림");
  const row2 = JSON.parse(rowOf(fx, SWITCH(HID))?.value || "{}");
  ok(row2.v === 1 && row2.on === false && row2.source === "admin", "H 끈 줄 = on:false(줄을 지우지 않는다)");
  same(logsOf().map((l) => l.action).sort(), ["treasurer_off", "treasurer_on"], "H 끄기 처리 기록 한 줄 더");
  const d2 = await detail();
  ok(d2.text.includes('<dt>총무 기능</dt><dd>꺼짐 <span class="adcMuted">(') && d2.text.includes(" 끔)</span>") && d2.text.includes(ON_BUTTON) && d2.text.includes("총무 기능 끔"), "H 끈 뒤 상세 = 꺼짐(끈 때)·켜기 단추·처리 기록 ‘총무 기능 끔’");
  const userOff = await get(fx, `/settlement-summary?household_id=${HID}&month=2026-11`, fx.cookie);
  ok(!userOff.text.includes("총무 정산"), "H 끈 가계부의 사용자 정산 화면에는 카드가 없다");
  // 꼴 틀림·지난 줄은 꺼짐으로 보이고 켜면 새로 쓴다
  setRow(fx, SWITCH(HID), "{x");
  const d3 = await detail();
  ok(d3.text.includes('<dt>총무 기능</dt><dd>꺼짐 <span class="adcMuted">(저장된 값을 읽지 못함 — 켜면 새로 써요)</span></dd>') && d3.text.includes(ON_BUTTON), "H 꼴 틀린 줄 = 꺼짐(읽지 못함 안내)·켜기 단추");
  const on2 = await turn("on");
  ok(on2.location.endsWith("msg=treasurer_on") && JSON.parse(rowOf(fx, SWITCH(HID)).value).on === true, "H 꼴 틀린 줄도 켜면 새로 쓴다");
  setRow(fx, SWITCH(HID), ON_ROW({ until: "2026-11-01T00:00:00.000Z" }));
  const d4 = await detail();
  ok(d4.text.includes('<dt>총무 기능</dt><dd>꺼짐 <span class="adcMuted">(기간이 지남)</span></dd>'), "H 지난 until 줄 = 꺼짐(기간이 지남)");
  const on3 = await turn("on");
  ok(on3.location.endsWith("msg=treasurer_on") && !("until" in JSON.parse(rowOf(fx, SWITCH(HID)).value)), "H 지난 줄을 켜면 until 없는 줄로 새로 쓴다");
  // 없는 가계부
  const MISSING = "5a157000-0157-4157-8157-0000000000ff";
  const missing = await send(fx, "/admin/households/treasurer", { household_id: MISSING, turn: "on" }, A, { origin: "null", site: "same-origin" });
  ok(missing.location === "/admin/households?err=admin_household_not_found" && !rowOf(fx, SWITCH(MISSING)), `H 없는 가계부에는 줄을 만들지 않는다 (${missing.location})`);
  const badId = await send(fx, "/admin/households/treasurer", { household_id: "../x", turn: "on" }, A, { origin: "null", site: "same-origin" });
  ok(badId.location === "/admin/households?err=admin_household_not_found", "H id 꼴이 틀리면 찾지 못함");
  // 메시지 문장
  const msgDetail = await get(fx, `/admin/households/${HID}?msg=treasurer_same`, A);
  ok(msgDetail.text.includes("이미 그 상태예요."), "H 같은 상태 알림 문장");
  const errDetail = await get(fx, `/admin/households/${HID}?err=treasurer_unreadable`, A);
  ok(errDetail.text.includes("총무 기능 상태를 읽지 못해 바꾸지 않았어요."), "H 못 읽음 알림 문장");
})));

// ── I 지우기 ─────────────────────────────────────────────────────────────────────
await section("I 지우기", () => withClock("2026-11-20", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "treasurer-v229157-admin";
  fx.env.ADMIN_SESSION_SECRET = "treasurer-v229157-admin-session";
  resetIsolateState();
  const login = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/admin/households" }).toString() }), fx.env, ctx);
  const A = ((login.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  const G1 = "5a157000-0157-4157-8157-0000000000a1";
  const G2 = "5a157000-0157-4157-8157-0000000000a2";
  const ORPH = "5a157000-0157-4157-8157-0000000000a3";
  addHousehold(fx, G1, "지울 총무 가계부 하나", [["user-bin", "owner"], ["user-wifi", "member"]]);
  addHousehold(fx, G2, "지울 총무 가계부 둘", [["user-bin", "owner"], ["user-wifi", "member"]]);
  setRow(fx, SWITCH(G1), ON_ROW());
  setRow(fx, DEFAULTS(G1), JSON.stringify({ v: 1, exclude: ["user-wifi"], include: [], basis: "equal", weights: {} }));
  const keep = [`treasurer_v229157:${G1}x`, `treasurer_defaults_v229157:${G1}-old`, `old_treasurer_v229157:${G1}`, SWITCH("house-home"), DEFAULTS("house-home")];
  for (const key of keep) setRow(fx, key, ON_ROW());
  const del1 = await traced(() => send(fx, "/admin/households/delete", { household_id: G1, confirm_name: "지울 총무 가계부 하나" }, A, { origin: "null", site: "same-origin" }));
  eq(del1.location, "/admin/households?msg=deleted", "I 가계부 삭제");
  ok(!rowOf(fx, SWITCH(G1)) && !rowOf(fx, DEFAULTS(G1)), "I 지운 가계부의 스위치·기본값 줄이 지워졌다");
  same(keep.filter((key) => !rowOf(fx, key)), [], "I 비슷한 키·다른 가계부의 총무 줄은 남는다");
  const sweep = del1.calls.filter((c) => c.method === "DELETE" && c.table === "accountbook_settings" && c.search.includes("or=("));
  ok(sweep.length === 1 && sweep[0].search.includes(`key.eq."treasurer_v229157:${G1}"`) && sweep[0].search.includes(`key.eq."treasurer_defaults_v229157:${G1}"`) && sweep[0].search.includes(`cursor:v1:${G1}:`), `I 두 줄은 화면 기억 줄과 같은 or DELETE 한 번에 지운다 (${sweep.map((c) => c.search.slice(0, 200)).join(" | ")})`);
  ok(!del1.calls.some((c) => c.method === "DELETE" && c.search.includes("treasurer_") && !c.search.includes("or=(")), "I 총무 줄만 따로 지우는 요청은 없다");
  setRow(fx, SWITCH(G2), null);
  const del2 = await traced(() => send(fx, "/admin/households/delete", { household_id: G2, confirm_name: "지울 총무 가계부 둘" }, A, { origin: "null", site: "same-origin" }));
  eq(del2.location, "/admin/households?msg=deleted", "I 총무 줄 없는 가계부 삭제");
  eq(del1.calls.length, del2.calls.length, "I 총무 줄이 있어도 삭제 한 번의 DB 호출 수는 같다");
  const revive = await send(fx, "/admin/households/treasurer", { household_id: G1, turn: "on" }, A, { origin: "null", site: "same-origin" });
  ok(revive.location === "/admin/households?err=admin_household_not_found" && !rowOf(fx, SWITCH(G1)), "I 지운 가계부에 스위치가 되살아나지 않는다");
  setRow(fx, SWITCH(ORPH), ON_ROW());
  setRow(fx, DEFAULTS(ORPH), JSON.stringify({ v: 1 }));
  const clr = await send(fx, "/admin/households/clear-logs", { household_id: ORPH }, A, { origin: "null", site: "same-origin" });
  ok(clr.status === 303 && !rowOf(fx, SWITCH(ORPH)) && !rowOf(fx, DEFAULTS(ORPH)), `I 관리 화면의 남은 줄 정리도 총무 줄을 지운다 (${clr.location})`);
  same(keep.filter((key) => !rowOf(fx, key)), [], "I 남은 줄 정리 뒤에도 다른 줄은 남는다");
})));

// ── J 문장·원본 ───────────────────────────────────────────────────────────────────
await section("J 문장·원본", async () => {
  const banned = ["무료", "곧", "예정", "앞으로", "나중에", "유료", "결제", "구독", "패스", "프리미엄", "총무 전용", "출시", "베타", "업그레이드"];
  const samples = [["카드(원본)", T.treasurerEntryCardV229157({ householdId: "h", month: "2026-11" })], ["안내 문장", Object.values(MSG).join("\n")], ...copySamples];
  ok(copySamples.length >= 5, `J 훑은 화면 글 ${copySamples.length}개(카드·총무 화면·범위 오류·관리 판)`);
  for (const [label, text] of samples) {
    const plain = String(text).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
    const hits = banned.filter((word) => plain.includes(word));
    same(hits, [], `J ${label} 에 값·결제·앞날 말이 없다`);
  }
  const walk = (dir) => readdirSync(dir).flatMap((name) => { const full = path.join(dir, name); return statSync(full).isDirectory() ? walk(full) : [full]; });
  const files = walk(path.join(ROOT, "src/modules")).filter((f) => f.endsWith(".js") && !f.endsWith("historical-runtime-assets.js"));
  const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
  same(files.filter((f) => /treasurer_(?:defaults_)?v229157:/.test(readFileSync(f, "utf8"))).map(rel), ["src/modules/features/treasurer-settlement-v229157.js"], "J 스위치·기본값 키 글자는 총무 모듈에만 있다(다른 곳은 키 함수를 부른다)");
  const quiet = files.filter((f) => /\/(kakao|nlu|import|auth)\//.test(rel(f)) || /backup/.test(path.basename(f)));
  ok(quiet.length >= 20, `J 훑은 카카오·말 해석·가져오기·로그인·백업 모듈 ${quiet.length}개`);
  same(quiet.filter((f) => /treasurer/i.test(readFileSync(f, "utf8"))).map(rel), [], "J 카카오·말 해석·가져오기·로그인(단톡방 전용 보기 허용 주소 포함)·백업 모듈은 총무를 모른다");
  const router = readFileSync(path.join(ROOT, "src/modules/worker/router.js"), "utf8");
  ok(router.includes('url.pathname === "/settlement-summary/treasurer" && request.method === "GET"') && router.includes('url.pathname === "/my/settlement/treasurer-defaults" && request.method === "POST"'), "J 새 주소는 GET 화면 하나·POST 기본값 하나");
  const manifest = readFileSync(path.join(ROOT, "src/modules/MANIFEST.txt"), "utf8").split(/\r?\n/);
  eq(manifest.indexOf("features/treasurer-settlement-v229157.js"), manifest.indexOf("features/settlement-refund-links.js") + 1, "J 모듈 순서 = 환불 연결 모듈 바로 뒤");
});

if (failures.length) {
  console.log(`FAIL: V22.9.157 총무 정산 — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.157 총무 정산 — 가계부별 스위치·꺼진 가계부 바이트 같음·총무 정산 화면(기간·행사, 참여자·몫·정해진 금액·면제, 원 단위 근거)·지금 정산과 무작위 대조·기본값·관리 스위치·삭제 정리 (${checks} checks)`);
