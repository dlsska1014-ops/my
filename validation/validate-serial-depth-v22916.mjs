// V22.9.16 — 화면과 카카오 발화가 DB 를 몇 번, 몇 단계 줄줄이 기다리는지 잰다.
//
// 느린 화면과 "스킬 에러"의 뿌리는 같았다. 한 요청 안에서 Supabase 왕복이 거의 직렬로
// 이어져, 왕복이 100ms 면 홈은 1초, 카카오 수정은 2초 가까이 서버에서만 쓰였다. 카카오는
// 5초를 넘기면 끊는다. 이 검사는 "왕복 수"와 "직렬 깊이(가장 긴 의존 사슬)"를 재서 다시
// 늘어나면 실패시킨다. 값을 올려야 한다면 그 이유를 이 파일에 적는다.
//
// 깊이 재는 법: 모의 Supabase 가 호출마다 잠깐(12ms) 기다린다. 호출이 시작될 때 "그때까지
// 끝난 호출 중 가장 깊은 것 + 1" 을 그 호출의 깊이로 준다. 함께 던진 호출은 서로 끝나기
// 전에 시작하므로 같은 깊이가 된다. 그래서 CPU 시간이 아니라 의존 사슬만 잰다.

import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
function ok(value, label) {
  if (!value) throw new Error(`FAIL: ${label}`);
  checks += 1;
}

// V22.9.150: 예전에는 벽시계의 이번 달로 쟀다 — 벽시계가 픽스처에 기록·예산이 있는 달(2026-07)이면 아래 12건·전체 예산에 픽스처 것이 섞여 정상 홈(9회·3단계)이 떨어졌다(적용분 Codex).
// 픽스처의 기록·예산이 없는 달의 하루(2026-10-14 수요일 정오)로 앱 시계를 고정해 어느 날 돌려도 같은 달·같은 행을 잰다(그 달이 비어 있는지는 아래에서 먼저 본다).
globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-10-14T12:00:00+09:00");
const kstNow = new Date(globalThis.__AB_QA_FIXED_NOW_MS + 9 * 3600 * 1000);
const month = kstNow.toISOString().slice(0, 7);
const householdId = "house-home";
const base = "https://malhaebook.com";
const mobileUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile Safari";
const DELAY_MS = 12;

const fixture = await createV2265QaFixture();
const db = fixture.db;
ok(!db.transactions.some((row) => row.household_id === householdId && String(row.transaction_date).startsWith(month)) && !db.accountbook_budgets.some((row) => row.household_id === householdId && row.month === month), `고정한 달(${month})에는 픽스처의 기록·예산이 없다(아래에서 넣는 12건과 전체 예산만 센다)`);
for (let day = 1; day <= 12; day += 1) {
  db.transactions.push({ id: `depth-${day}`, household_id: householdId, user_id: day % 2 ? "user-bin" : "user-wifi", transaction_date: `${month}-${String(day).padStart(2, "0")}`, type: "expense", amount: 4000 + day * 700, category: ["식비", "교통", "카페/간식"][day % 3], memo: `기록 ${day}`, payment_method: "국민카드", source: "web", created_at: `${month}-${String(day).padStart(2, "0")}T09:00:00.000Z` });
}
db.accountbook_budgets.push({ id: "depth-total", household_id: householdId, month, category: "__total", amount: 1500000, created_at: `${month}-01T00:00:00.000Z` });

const fixtureFetch = globalThis.fetch;
let trace = null;
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === "string" ? input : input.url;
  if (trace && url.includes("mock.supabase.co")) {
    const depth = trace.maxCompleted + 1;
    trace.calls += 1;
    trace.maxDepth = Math.max(trace.maxDepth, depth);
    await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
    const response = await fixtureFetch(input, init);
    trace.maxCompleted = Math.max(trace.maxCompleted, depth);
    return response;
  }
  return fixtureFetch(input, init);
};

async function measureWith(worker, request) {
  trace = { calls: 0, maxDepth: 0, maxCompleted: 0 };
  const jobs = [];
  const response = await worker.fetch(request, fixture.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const text = await response.text();
  const result = { status: response.status, location: response.headers.get("location") || "", text, calls: trace.calls, depth: trace.maxDepth };
  for (let offset = 0; offset < jobs.length;) { const batch = jobs.slice(offset); offset += batch.length; await Promise.allSettled(batch); }
  result.totalCalls = trace.calls;
  trace = null;
  return result;
}

function measure(request) {
  return measureWith(app, request);
}

function page(path) {
  return measure(new Request(`${base}${path}`, { headers: { cookie: fixture.cookie, "user-agent": mobileUA } }));
}

const kakaoKey = "kakao_login:2265";
function kakao(utterance) {
  const body = { userRequest: { utterance, user: { id: kakaoKey, type: "botUserKey", properties: { botUserKey: kakaoKey } } }, bot: { id: "bot" }, action: { name: "fallback", params: {} } };
  return measure(new Request(`${base}/skill`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
}

// ---------------------------------------------------------------------------
// 1. 화면. 첫 요청은 통합 계정 캐시가 비어 사용자 행을 한 번 더 읽는다 — 운영에서도 아이솔레이트가
//    막 뜬 첫 요청이 그렇다. 두 번째부터가 평소 상태이므로 홈을 한 번 데운 뒤 잰다.
// ---------------------------------------------------------------------------
await page(`/app?month=${month}&household_id=${householdId}`);

// 상한은 V22.9.16 에서 잰 값 그대로다(V22.9.15 는 홈 11회/10단계, 예산 11회/12단계, 설정
// 9회/11단계였다). 늘리려면 왜 왕복이 하나 더 필요한지 여기 적는다.
const screens = [
  // V22.9.78 W-5: 이번 달 홈의 '앞으로 나갈 돈'이 반영 대기 고정지출을 세려고 고정지출 규칙을 한 번 읽는다.
  // 기존 첫 묶음(Promise.all)에 함께 보내므로 깊이는 그대로이고 왕복만 하나 는다(지난달 홈은 읽지 않는다).
  ["홈", `/app?month=${month}&household_id=${householdId}`, { calls: 9, depth: 3 }],
  // V22.9.151 계획·리포트 개편: 새 예산 화면이 정기 요약 카드에 쓸 정기 규칙(accountbook_recurring)을 한 번 더 읽는다. 첫 묶음과 함께 보내 깊이는 그대로다
  // (실측 8회 → 9회 — 상한 9회 안이라 상한은 그대로).
  ["예산", `/budgets?month=${month}&household_id=${householdId}`, { calls: 9, depth: 3 }],
  // V22.9.151 계획·리포트 개편: ‘전체 요약’(설정, /my/settings)은 화면을 그리지 않고 같은 질의의 예산 화면으로 303 넘긴다. 넘김은 로그인 사용자와 주소에 적힌
  // 가계부가 내 것인지(users·household_members)만 읽는다 — 실측 2회/2단계를 상한으로 둔다(예전 화면 상한 8회/3단계). 넘어간 예산 화면은 위 ‘예산’ 줄이 잰다
  // (그래서 이 주소로 오는 사람의 서버 대기는 넘김 + 예산 화면 = 2 + 9회 · 2 + 3단계다).
  ["설정", `/my/settings?household_id=${householdId}`, { calls: 2, depth: 2, status: 303, location: `/budgets?household_id=${householdId}` }],
  // V22.9.79 V78 S-2: '반영 완료'를 홈·예산 알림과 같은 판정(그 달 표식 또는 그 달 기록)으로 세려고 그 달 반영 표식이 달린
  // 기록만 한 번 읽는다. 기존 묶음과 같은 때 보내므로 깊이는 그대로다(9회 → 10회).
  ["정기", `/reserve-plans?household_id=${householdId}`, { calls: 10, depth: 3 }],
  ["리포트", `/reports?month=${month}&household_id=${householdId}`, { calls: 10, depth: 4 }],
  // V22.9.79 V76 W-7: 분석 화면의 '월말 예상 지출'이 반영 대기 고정지출·남은 정기지출을 더하려고 고정지출 규칙과 정기지출 항목을
  // 한 번씩 읽는다(제안서대로 +2). 기존 첫 묶음(Promise.all)에 함께 보내므로 깊이는 그대로다(7회 → 9회).
  ["소비 분석", `/my/analysis?month=${month}&household_id=${householdId}`, { calls: 10, depth: 4 }],
  ["전체 메뉴", `/menu?month=${month}&household_id=${householdId}`, { calls: 4, depth: 3 }],
];
console.log("화면              상태   왕복  깊이   (상한: 왕복/깊이)");
for (const [label, path, limit] of screens) {
  const result = await page(path);
  console.log(`${label.padEnd(14, " ")} ${String(result.status).padStart(4)} ${String(result.calls).padStart(5)} ${String(result.depth).padStart(5)}    (${limit.calls}/${limit.depth})`);
  if (limit.status === 303) ok(result.status === 303 && result.location === limit.location, `${label} 는 같은 질의의 예산 화면으로 넘긴다 (${result.status} ${result.location})`);
  else ok(result.status === 200, `${label} 화면이 열린다 (${result.status})`);
  ok(result.calls <= limit.calls, `${label} DB 왕복이 ${limit.calls}회 이하다 (${result.calls}회)`);
  ok(result.depth <= limit.depth, `${label} 직렬 깊이가 ${limit.depth}단계 이하다 (${result.depth}단계)`);
}

// 홈의 렌더 결과가 예전과 같은 자리를 그린다 — 왕복을 줄이며 데이터를 빠뜨리지 않았는지.
const home = await page(`/app?month=${month}&household_id=${householdId}`);
// V22.9.150 홈 개편: 하루 환산은 머리 카드의 문장 칸(.hv2Say — 옛 .homeDailyPlan)이 말한다. 예산을 받아야 속도 문장(<p>)이 서고(못 받으면 예산 설정 링크뿐이다),
// 밑줄(.hv2Foot)의 예산·예산 쓴 돈은 위에서 넣은 예산 1,500,000원과 기록 12건의 합(4,000 × 12 + 700 × 78 = 102,600원)이다 — 그 달 기록을 모두 세므로
// 오늘이 며칠이든 같은 값이다(V22.9.150: 그 달에 다른 기록·예산이 없을 때의 값이라, 맨 위에서 시계를 픽스처 행이 없는 달로 고정했다).
const homeSaysDaily = (html) => /<div class="hv2Say[^"]*"><p[ >]/.test(html);
ok(homeSaysDaily(home.text), "홈에 하루 환산 문장이 있다(예산·거래를 받았다)");
ok(home.text.includes("<div><span>예산</span><b>1,500,000원</b></div><div><span>예산 쓴 돈</span><b>102,600원</b></div>"), "홈 머리 카드 밑줄이 받은 예산과 그 달 기록 12건의 합을 적는다");
ok(home.text.includes("기록 1") || home.text.includes("기록 12"), "홈 최근 내역에 이번 달 거래가 있다");
ok(home.text.includes("WIFI♥") || home.text.includes("Bin"), "홈이 구성원 이름을 붙인다(구성원·사용자 행을 받았다)");

// 리포트는 같은 달 거래를 두 번 읽지 않는다.
{
  trace = { calls: 0, maxDepth: 0, maxCompleted: 0 };
  const seen = new Map();
  const counting = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.includes("mock.supabase.co")) seen.set(url, (seen.get(url) || 0) + 1);
    return counting(input, init);
  };
  await app.fetch(new Request(`${base}/reports?month=${month}&household_id=${householdId}`, { headers: { cookie: fixture.cookie, "user-agent": mobileUA } }), fixture.env, { waitUntil() {}, passThroughOnException() {} });
  globalThis.fetch = counting;
  trace = null;
  const duplicated = [...seen.entries()].filter(([, count]) => count > 1).map(([url]) => url);
  ok(duplicated.length === 0, `리포트가 같은 질의를 두 번 던지지 않는다 (${duplicated.join(", ")})`);
}

// ---------------------------------------------------------------------------
// 2. 카카오. 기록 한 건이 가장 흔한 발화다. 수정은 가장 무겁다.
// ---------------------------------------------------------------------------
await kakao("가계부"); // 가계부 선택 흐름 시작
const chosen = await kakao("우리집 생활비");
ok(/선택했어요/.test(chosen.text), "카카오에서 가계부를 골랐다");

// 새 Worker 아이솔레이트처럼 모듈 캐시가 빈 상태에서도 권위 있는 기존 raw 사용자는 두 번째 users 조회 없이 처리한다.
{
  const coldWorker = (await import(`../src/index.js?cold-skill-depth-v22926=${Date.now()}`)).default;
  const coldRequest = (utterance) => new Request(`${base}/skill`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userRequest: { utterance, user: { id: kakaoKey, type: "botUserKey", properties: { botUserKey: kakaoKey } } }, bot: { id: "bot" }, action: { name: "fallback", params: {} } }),
  });
  const cold = await measureWith(coldWorker, coldRequest("콜드아이솔레이트커피 4511"));
  console.log(`K-1 cold calls=${cold.calls}/${cold.totalCalls} depth=${cold.depth}`);
  ok(cold.status === 200 && /저장했어요/.test(cold.text), "fresh-isolate Kakao record succeeds through the actual worker");
  // V22.9.123: 한 줄 피드백의 읽기 둘(예산·이번 달 기록)을 저장과 나란히 보내 답 전 호출이 2 늘었다. 순차 단계(depth 5)는 그대로여야 한다.
  const expectedCalls = process.env.AB_QA_CATEGORIES_ABSENT === "1" ? 10 : 11;
  ok(cold.calls === expectedCalls && cold.totalCalls === expectedCalls + 2, `fresh-isolate Kakao record keeps exact reply/total DB calls (${cold.calls}/${cold.totalCalls})`);
  ok(cold.depth === 5, `fresh-isolate Kakao record keeps exactly reply depth 5 (${cold.depth})`);
  const warm = await measureWith(coldWorker, coldRequest("웜아이솔레이트커피 4512"));
  ok(warm.status === 200 && /저장했어요/.test(warm.text), "same-isolate warm Kakao record succeeds");
  ok(warm.calls === expectedCalls && warm.totalCalls === expectedCalls + 2, `same-isolate warm Kakao record keeps exact reply/total calls (${warm.calls}/${warm.totalCalls})`);
  ok(warm.depth === 5, `same-isolate warm Kakao record keeps exactly reply depth 5 (${warm.depth})`);
}

// 상한은 V22.9.16 에서 잰 값이다(V22.9.15 는 기록 14회/12단계, 수정 21회/18단계).
const kakaoCases = [
  ["기록", "커피 4500", { calls: 12, depth: 6 }, /저장했어요/],
  // V22.9.76: 이번 달 요약에 다가오는 정기 수입·지출을 붙이며 설정 조회가 1회 늘었지만(구성원 조회와 함께 보내 깊이는 그대로),
  // 수정 세션이 조회 명령을 삼키지 않게 하면서(감사 B-4) 요약이 수정 세션을 읽지 않아 11회 그대로다.
  ["요약", "이번달 요약", { calls: 11, depth: 7 }, /요약/],
  ["이해 실패", "ㅁㄴㅇㄹ", { calls: 6, depth: 3 }, /이해하지 못했어요/],
  ["수정", "수정 01번 금액 6만원", { calls: 17, depth: 11 }, /변경했어요/],
];
console.log("\n카카오            상태   왕복  깊이   (상한: 왕복/깊이)");
for (const [label, utterance, limit, expected] of kakaoCases) {
  const result = await kakao(utterance);
  const text = (() => { try { return JSON.parse(result.text).template?.outputs?.[0]?.simpleText?.text || ""; } catch { return ""; } })();
  console.log(`${label.padEnd(14, " ")} ${String(result.status).padStart(4)} ${String(result.calls).padStart(5)} ${String(result.depth).padStart(5)}    (${limit.calls}/${limit.depth})`);
  ok(expected.test(text), `카카오 ${label} 응답이 맞다 (${text.slice(0, 60)})`);
  ok(result.calls <= limit.calls, `카카오 ${label} DB 왕복이 ${limit.calls}회 이하다 (${result.calls}회)`);
  ok(result.depth <= limit.depth, `카카오 ${label} 직렬 깊이가 ${limit.depth}단계 이하다 (${result.depth}단계)`);
}

// 흐름을 한 번 탄 뒤에는 발화마다 빈 흐름 상태를 다시 지우지 않는다(불필요한 쓰기 0).
{
  const writes = [];
  const counting = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.includes("mock.supabase.co") && String(init.method || "GET") !== "GET" && url.includes("accountbook_settings")) writes.push(String(init.body || ""));
    return counting(input, init);
  };
  await kakao("이번달 요약");
  globalThis.fetch = counting;
  const flowClears = writes.filter((body) => body.includes("kakao_flow_v215") && body.includes('"{}"'));
  ok(flowClears.length === 0, `요약 발화가 빈 흐름 상태를 다시 지우지 않는다 (${flowClears.length}회)`);
}

// ---------------------------------------------------------------------------
// 3. 외래키 포함 조회가 거절돼도 두 단계 조회로 돌아가 같은 화면을 그린다.
// ---------------------------------------------------------------------------
{
  const support = globalThis.__AB_POSTGREST_EMBED_SUPPORT;
  ok(support && support.household_members_households === true && support.household_members_users === true, "픽스처에서는 포함 조회가 쓰인다");
  db.__embed_unsupported = true;
  const fallback = await page(`/app?month=${month}&household_id=${householdId}`);
  ok(fallback.status === 200, `포함 조회가 거절돼도 홈이 열린다 (${fallback.status})`);
  // V22.9.150 홈 개편: 위와 같은 자리(문장 칸의 속도 문장 · 밑줄의 예산)로 본다. 예산 쓴 돈은 위 카카오 기록이 더해져 달라졌으므로 예산만 견준다.
  ok(homeSaysDaily(fallback.text) && fallback.text.includes("<div><span>예산</span><b>1,500,000원</b></div>") && (fallback.text.includes("WIFI♥") || fallback.text.includes("Bin")), "두 단계 조회로도 같은 데이터를 그린다");
  ok(support.household_members_households === false && support.household_members_users === false, "거절을 기억해 다음 요청부터는 바로 두 단계로 간다");
  const again = await page(`/app?month=${month}&household_id=${householdId}`);
  // V22.9.78 W-5: 위 홈 상한과 같은 이유로 고정지출 규칙 읽기 하나가 더해졌다.
  ok(again.status === 200 && again.calls <= 12, `두 단계 조회 경로의 왕복도 예전 수준(11회)에 W-5 고정지출 규칙 읽기 하나를 더한 12회 안이다 (${again.calls}회)`);
  db.__embed_unsupported = false;
  support.household_members_households = true;
  support.household_members_users = true;
}

// ---------------------------------------------------------------------------
// 4. /health 가 스킬 응답 시간 요약을 싣는다.
// ---------------------------------------------------------------------------
{
  const health = await measure(new Request(`${base}/health`));
  const json = JSON.parse(health.text);
  ok(json.skill_latency && typeof json.skill_latency.p95_ms === "number", "/health 에 skill_latency.p95_ms 가 있다");
  ok(json.skill_latency.count >= kakaoCases.length, `skill_latency.count 가 이 검사에서 보낸 발화를 센다 (${json.skill_latency.count})`);
  ok(json.skill_latency.slow_over_ms === 4000, "느린 기준은 4초다(카카오 제한 5초 앞)");
}

fixture.restore();
console.log(`\nPASS: V22.9.16 serial depth (${checks} checks)`);
