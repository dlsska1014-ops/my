// V22.9.81 데이터 묶음 검사 — 저장 응답 본문을 잃은 쓰기(U-22), 카카오 닉네임 ‘(통합됨)’ 로그인 잠김(U-23), 카카오 날짜 목록 밖 기록의
// 번호(U-13), 수동 ‘기록하기’ 지출자 없는 규칙이 섞인 경우의 묶음 반영(U-14), 가져오기 메모(U-11)와 카드 자리 머리글·짧은 머리글(U-12).
// 메모리 픽스처(validation/qa-fixture.mjs)로 재현하며 네트워크를 쓰지 않는다.
//
// ── 이 파일이 왜 생겼는지 ──
//   U-22 저장 요청이 2xx 머리를 받은 뒤 본문 받기가 끊기거나(연결 끊김) 쓰기 시한에 걸리면 ‘결과 불확실’로 보지 않았다. 저장소는 이미 반영했는데
//        웹 입력은 ‘저장하지 못했습니다’, 카카오는 ‘저장하지 못했어요… 다시 보내 주세요’, 백업 적용은 ‘저장하지 못함(기존 데이터 유지)’로 안내해
//        다시 보내면 두 번 저장됐다. 이제 그 쓰기도 결과 불확실이고, 부르는 곳마다 있던 다시 읽기·확인 필요 처리를 탄다.
//   U-23·U-13·U-14·U-12·U-11 은 각 절 머리 주석에 무엇이 깨졌는지 적었다.
//   뒤의 ‘새 발견’ 절(U-23 자른 끝·머리글 없는 표의 천 단위 쉼표·긴 머리글 속 별칭·영문 Credit/Debit Card 머리글·금액 별칭 + 날짜 끝말 머리글)은
//   묶음 검토 2·3차에서 찾아 고친 것이다.
//   각 절에 오탐 검토 목록(예전 판정 그대로여야 하는 입력)을 함께 둔다.
//
// 옛 코드(V22.9.80)에서 무엇이 깨지는지 보려면 V22981_SOFT=1 로 돌린다(실패한 검사를 모두 적고 끝낸다).
// 사용: node validation/validate-data-v22981.mjs
import assert from "node:assert/strict";
import app, { canonicalImportField, parseFlexibleImportRecords } from "../src/index.js";
import { supabase } from "../src/modules/data/supabase-client.js";
import { BASE, ctx, counter, fixture, intercept, post, putSetting, skill, withClock } from "./lib-audit-v22934.mjs";

const SOFT = process.env.V22981_SOFT === "1";
const t = counter("V22.9.81 데이터 묶음 검사 통과(본문을 잃은 저장의 결과 불확실·카카오 닉네임 통합 표식·날짜 목록 밖 번호·정기 기록하기 묶음·가져오기 메모·카드 자리 머리글)");
const failures = [];
let checks = 0;
const ok = (value, message) => {
  checks += 1;
  if (value) return t.ok(true, message);
  if (!SOFT) assert.fail(message);
  failures.push(message);
  return undefined;
};
const eq = (actual, expected, message) => ok(actual === expected, `${message} (실제 ${JSON.stringify(actual)}, 기대 ${JSON.stringify(expected)})`);
const deepEq = (actual, expected, message) => ok(JSON.stringify(actual) === JSON.stringify(expected), `${message} (실제 ${JSON.stringify(actual)?.slice(0, 300)}, 기대 ${JSON.stringify(expected)?.slice(0, 300)})`);
// 돌려보낸 주소의 안내 문구를 사람이 읽는 글자로 바꾼다(+ 는 띄어쓰기).
const locationText = (location = "") => { try { return decodeURIComponent(String(location).replace(/\+/g, " ")); } catch (_) { return String(location); } };
// 옛 코드에서 함수·값이 없어 예외가 나도 검사 하나의 실패로 모은다(SOFT).
const attempt = async (label, task) => {
  try { return await task(); } catch (error) {
    checks += 1;
    if (!SOFT) throw error;
    failures.push(`${label}: 예외 ${String(error?.message || error).slice(0, 160)}`);
    return undefined;
  }
};

const HH = "house-home";
const BIN = "11111111-1111-4111-8111-111111111111";
const WIFI = "22222222-2222-4222-8222-222222222222";
globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-07-21T12:00:00+09:00");

// 운영 users.id 는 uuid 다. 가져오기가 uuid 가 아닌 user_id 를 지우므로 픽스처 id 를 uuid 로 바꾼다.
async function uuidFixture(fx) {
  for (const [name, rows] of Object.entries(fx.db)) {
    if (Array.isArray(rows)) fx.db[name] = JSON.parse(JSON.stringify(rows).replaceAll("user-bin", BIN).replaceAll("user-wifi", WIFI));
  }
  fx.cookie = await fx.cookieFor(BIN);
  fx.db.__import_rpc_available = true;
  return fx;
}
const metricOf = (html, label) => String(html || "").match(new RegExp(`<span>${label}</span><b>([^<]*)</b>`))?.[1];

// ── U-22 2xx 머리 뒤 본문을 잃은 쓰기 ────────────────────────────────────────────
// 저장소가 요청을 처리해 2xx 머리를 보냈지만 본문 도중 연결이 끊긴 응답(운영의 연결 끊김·응답 도중 시한과 같은 모양).
const lostBody = (status = 201) => new Response(new ReadableStream({
  start(controller) { controller.enqueue(new TextEncoder().encode("[{\"id\":")); controller.error(new TypeError("Network connection lost")); },
}), { status, headers: { "content-type": "application/json" } });
// 머리는 왔지만 본문이 끝나지 않는 응답. 요청을 끊으면(시한) 본문 받기도 끝난다.
const stalledBody = (init, status = 201) => new Response(new ReadableStream({
  start(controller) {
    controller.enqueue(new TextEncoder().encode("["));
    init?.signal?.addEventListener("abort", () => controller.error(Object.assign(new Error("aborted"), { name: "AbortError" })), { once: true });
  },
}), { status, headers: { "content-type": "application/json" } });
const clientEnv = (extra = {}) => ({
  SUPABASE_URL: "https://mock.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-key",
  SUPABASE_READ_ATTEMPT_MS: "500", SUPABASE_WRITE_TIMEOUT_MS: "3000",
  __AB_MONITOR_REQUEST: { db_count: 0, db_ms: 0, db_failures: 0, db_retries: 0 },
  __AB_DB_BUDGET: { used: 0, limit: 50 },
  ...extra,
});
async function clientCall(respond, path, init) {
  const previous = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (input, requestInit = {}) => { calls += 1; return respond(requestInit); };
  try {
    const value = await supabase(clientEnv(), path, init);
    return { value, error: null, calls };
  } catch (error) {
    return { value: undefined, error, calls };
  } finally {
    globalThis.fetch = previous;
  }
}
const uncertain = (error) => error?.uncertain_write === true && error?.code === "supabase_write_result_unknown" && error?.name === "SupabaseWriteUncertainError";

// 1) 저장소 함수: 쓰기는 결과 불확실, 조회·4xx 는 예전 그대로다.
{
  const post201 = await clientCall(() => lostBody(201), "/rest/v1/transactions", { method: "POST", headers: { Prefer: "return=representation" }, body: "{}" });
  ok(uncertain(post201.error), `U-22 저장소: 201 머리 뒤 본문이 끊긴 POST 는 결과 불확실(supabase_write_result_unknown)이다 (실제 ${post201.error?.code || post201.error?.message})`);
  eq(post201.calls, 1, "U-22 저장소: 결과 불확실 쓰기는 다시 보내지 않는다");
  ok(/Network connection lost/.test(String(post201.error?.cause?.message || "")), "U-22 저장소: 원래 오류는 cause 에 남는다");
  const patch200 = await clientCall(() => lostBody(200), "/rest/v1/accountbook_recurring?id=eq.r1", { method: "PATCH", body: "{}" });
  ok(uncertain(patch200.error), "U-22 저장소: 200 머리 뒤 본문이 끊긴 PATCH 도 결과 불확실이다");
  const rpc200 = await clientCall(() => lostBody(200), "/rest/v1/rpc/accountbook_commit_import_v22960", { method: "POST", body: "{}" });
  ok(uncertain(rpc200.error), "U-22 저장소: 200 머리 뒤 본문이 끊긴 RPC 도 결과 불확실이다");
  const stalled = await clientCall((init) => stalledBody(init, 201), "/rest/v1/transactions", { method: "POST", body: "{}" });
  ok(uncertain(stalled.error), `U-22 저장소: 201 머리 뒤 본문을 기다리다 쓰기 시한(3초)에 걸린 POST 는 결과 불확실이다(조회 시한 오류가 아니다) (실제 ${stalled.error?.code})`);
  const read200 = await clientCall(() => lostBody(200), "/rest/v1/transactions?select=id", { method: "GET" });
  ok(read200.error && !read200.error.uncertain_write, "U-22 저장소: 조회의 본문 끊김은 예전처럼 조회 실패다(쓰기 불확실이 아니다)");
  const post400 = await clientCall(() => lostBody(400), "/rest/v1/transactions", { method: "POST", body: "{}" });
  ok(post400.error && !post400.error.uncertain_write, "U-22 저장소: 4xx 거절은 본문이 끊겨도 분명한 실패다(결과 불확실로 바꾸지 않는다)");
  const whole = await clientCall(() => new Response(JSON.stringify([{ id: "a" }]), { status: 201, headers: { "content-type": "application/json" } }), "/rest/v1/transactions", { method: "POST", body: "{}" });
  eq(whole.value?.[0]?.id, "a", "U-22 저장소: 본문을 다 받은 쓰기는 예전처럼 결과를 돌려준다");
}

// 저장 요청은 픽스처가 반영하게 보내고, 응답만 본문 도중 끊는다(match 에 맞는 첫 요청 한 번).
function loseResponseBody(match) {
  let lost = 0;
  const stop = intercept(async ({ url, method, forward }) => {
    if (lost || url.hostname !== "mock.supabase.co" || !match(url, method)) return null;
    lost += 1;
    const stored = await forward();
    await stored.text();
    return lostBody(stored.status >= 200 && stored.status < 300 ? stored.status : 201);
  });
  return { stop, lost: () => lost };
}

// 2) 웹 입력: 요청 번호가 있으면 다시 읽어 저장을 확인하고, 없으면 ‘결과 확인 필요’다(‘저장하지 못함’이 아니다).
await attempt("U-22 웹 입력", () => fixture(async (fx) => {
  await uuidFixture(fx);
  const before = fx.db.transactions.length;
  const requestId = "33333333-3333-4333-8333-333333333333";
  const lose = loseResponseBody((url, method) => method === "POST" && url.pathname === "/rest/v1/transactions");
  const withId = await post(fx, "/my/transactions", { household_id: HH, month: "2026-07", type: "expense", transaction_date: "2026-07-21", amount: "8700", memo: "U22 점심", request_id: requestId });
  lose.stop();
  eq(lose.lost(), 1, "U-22 웹 입력(요청 번호 있음): 저장 응답 본문을 한 번 잃었다");
  eq(fx.db.transactions.length, before + 1, "U-22 웹 입력(요청 번호 있음): 저장소에는 한 건 저장됐다");
  ok(/msg=created/.test(withId.location) && !/err=/.test(withId.location), `U-22 웹 입력(요청 번호 있음): 다시 읽어 저장을 확인하고 ‘저장됨’으로 돌아간다 (실제 ${withId.location})`);
  const lose2 = loseResponseBody((url, method) => method === "POST" && url.pathname === "/rest/v1/transactions");
  const noId = await post(fx, "/my/transactions", { household_id: HH, month: "2026-07", type: "expense", transaction_date: "2026-07-21", amount: "6100", memo: "U22 커피" });
  lose2.stop();
  eq(fx.db.transactions.length, before + 2, "U-22 웹 입력(요청 번호 없음): 저장소에는 한 건 저장됐다");
  ok(/err=db_write_unknown/.test(noId.location), `U-22 웹 입력(요청 번호 없음): 다시 보내라는 안내(db_delay·save_failed)가 아니라 ‘결과 확인 필요’(db_write_unknown)로 돌아간다 (실제 ${noId.location})`);
}));

// 3) 카카오 기록: 고른 id 로 다시 읽어 저장을 확인하고 저장 답장을 낸다(‘저장하지 못했어요… 다시 보내 주세요’가 아니다).
await attempt("U-22 카카오 기록", () => fixture(async (fx) => {
  putSetting(fx, "kakao_selected_household_v2251:user-bin", HH);
  const before = fx.db.transactions.filter((row) => row.source === "kakao_skill").length;
  const lose = loseResponseBody((url, method) => method === "POST" && url.pathname === "/rest/v1/transactions");
  const reply = await skill(fx, "U22김밥 4300");
  lose.stop();
  eq(lose.lost(), 1, "U-22 카카오: 저장 응답 본문을 한 번 잃었다");
  eq(fx.db.transactions.filter((row) => row.source === "kakao_skill").length, before + 1, "U-22 카카오: 저장소에는 한 건 저장됐다");
  ok(!/저장하지 못했어요/.test(reply) && /4,300원/.test(reply), `U-22 카카오: 다시 읽어 확인한 저장 답장을 낸다(‘저장하지 못했어요’가 아니다) (실제 ${JSON.stringify(reply.slice(0, 120))})`);
}));

// 4) 내 가계부 가져오기: 다시 읽어 저장을 확인한다(‘저장 안 됨’으로 세지 않는다).
await attempt("U-22 내 가져오기", () => fixture(async (fx) => {
  await uuidFixture(fx);
  const text = "날짜,금액,내용\n2026-07-11,11000,U22 가져오기 하나\n2026-07-12,12000,U22 가져오기 둘";
  const preview = await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-07", csv_text: text, skip_duplicates: "1" });
  const token = preview.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "";
  const payload = token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) : null;
  const ready = payload?.ready || [];
  eq(ready.length, 2, "U-22 내 가져오기: 두 행이 저장 후보다");
  const values = new URLSearchParams({ import_action: "commit", import_token: token, household_id: HH, month: "2026-07" });
  for (const entry of ready) values.append("selected_rows", String(entry.row_number));
  const lose = loseResponseBody((url, method) => method === "POST" && url.pathname === "/rest/v1/rpc/accountbook_commit_import_v22960");
  const saved = await post(fx, "/my/import", values);
  lose.stop();
  eq(lose.lost(), 1, "U-22 내 가져오기: 저장 RPC 응답 본문을 한 번 잃었다");
  eq(fx.db.transactions.filter((row) => /^U22 가져오기/.test(row.memo)).length, 2, "U-22 내 가져오기: 저장소에는 두 건 저장됐다");
  eq(metricOf(saved.text, "저장 완료"), "2", "U-22 내 가져오기: 다시 읽어 확인한 두 건을 ‘저장 완료’로 센다");
  eq(metricOf(saved.text, "저장 안 됨"), "0", "U-22 내 가져오기: ‘저장 안 됨’으로 세지 않는다");
}));

// 5) 관리자 복구 적용: 다시 읽어 확인하고, ‘저장하지 못함(기존 데이터 유지)’으로 적지 않는다.
let adminLoginSeq = 0;
async function adminCookie(fx) {
  fx.env.ADMIN_PASSWORD = "admin-pass";
  fx.env.ADMIN_SESSION_SECRET = "admin-secret";
  adminLoginSeq += 1;
  const response = await app.fetch(new Request(`${BASE}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html", "cf-connecting-ip": `198.51.100.${(adminLoginSeq % 250) + 1}` },
    body: new URLSearchParams({ password: "admin-pass", return_to: "/backup" }).toString(),
  }), fx.env, ctx);
  return ((response.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
}
async function sendPlan(fx, cookie, rows) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ household_id: HH, month: "2026-07", admin_password: "admin-pass", confirm_text: "가져오기 적용" })) form.set(key, value);
  form.set("plan_file", new File([JSON.stringify({ app: "kakao-accountbook", mode: "candidate_plan_only_no_db_write", household_id: HH, selected_count: rows.length, selected: rows })], "plan.json", { type: "application/json" })); // V22.9.126 FC-26: 계획에 만든 가계부
  const response = await app.fetch(new Request(`${BASE}/backup/apply`, { method: "POST", headers: { cookie, origin: BASE, "sec-fetch-site": "same-origin" }, body: form }), fx.env, ctx);
  return { status: response.status, text: await response.text() };
}
await attempt("U-22 관리자 복구 적용", () => fixture(async (fx) => {
  await uuidFixture(fx);
  const admin = await adminCookie(fx);
  ok(!!admin, "U-22 관리자 복구 적용: 관리자 로그인");
  const rows = [
    { transaction_date: "2026-07-13", type: "expense", amount: 13100, category: "식비", memo: "U22 복구 하나", payment_method: "", user_id: BIN },
    { transaction_date: "2026-07-14", type: "expense", amount: 14200, category: "식비", memo: "U22 복구 둘", payment_method: "", user_id: BIN },
  ];
  const lose = loseResponseBody((url, method) => method === "POST" && url.pathname === "/rest/v1/rpc/accountbook_commit_import_v22960");
  const applied = await sendPlan(fx, admin, rows);
  lose.stop();
  eq(lose.lost(), 1, "U-22 관리자 복구 적용: 첫 행의 저장 RPC 응답 본문을 한 번 잃었다");
  eq(fx.db.transactions.filter((row) => /^U22 복구/.test(row.memo)).length, 2, "U-22 관리자 복구 적용: 저장소에는 두 건 저장됐다");
  ok(!applied.text.includes("저장하지 못함(기존 데이터 유지)"), "U-22 관리자 복구 적용: 저장된 행을 ‘저장하지 못함(기존 데이터 유지)’으로 적지 않는다");
  ok(/<span>성공<\/span><b>2<\/b>/.test(applied.text), "U-22 관리자 복구 적용: 다시 읽어 확인한 두 건이 ‘성공’이다");
}));

// ── U-23 카카오 프로필 이름 끝의 ‘(통합됨)’ ─────────────────────────────────────────
// 웹 카카오 로그인(/auth/kakao/start → /auth/kakao/callback)을 그대로 밟는다. 카카오 서버 두 곳만 가짜 응답으로 바꾸고, 콜백이 준
// 세션 쿠키로 /my/profile 을 열어 로그인이 실제로 통하는지(세션 확인이 거절하면 /my 로 돌려보낸다) 본다.
function setCookiePairs(headers) {
  const all = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [headers.get("set-cookie") || ""];
  return all.map((item) => String(item).split(";")[0].trim()).filter((pair) => pair && !pair.endsWith("="));
}
async function kakaoWebLogin(fx, kakaoId, nickname) {
  Object.assign(fx.env, { KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa-rest-api-key", KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback` });
  const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  const restore = intercept(async ({ url, method, init }) => {
    if (url.href === "https://kauth.kakao.com/oauth/token") return json({ access_token: "qa-access-token", token_type: "bearer" });
    if (url.href === "https://kapi.kakao.com/v2/user/me") return json({ id: Number(kakaoId), properties: { nickname } });
    // 픽스처에 없는 카카오 식별 연결 RPC(V22.7)를 운영처럼 받아 준다(새 사용자를 만들 때 쓴다).
    if (method === "POST" && url.pathname === "/rest/v1/rpc/accountbook_link_kakao_identity_v227") {
      const body = JSON.parse(String(init.body || "{}"));
      fx.db.accountbook_user_identities.push({ provider: "kakao", provider_subject: String(body.p_kakao_id), user_id: String(body.p_user_id), login_name: body.p_nickname, created_at: "2026-07-21T00:00:00Z" });
      return json(true);
    }
    return null;
  });
  try {
    // V22.9.95 R-9: 직접 누른 카카오 로그인은 동의 칸(consent=1)을 체크해야 시작한다(사람이 체크하고 누른 요청).
    const start = await app.fetch(new Request(`${BASE}/auth/kakao/start?consent=1`), fx.env, ctx);
    const state = new URL(start.headers.get("location") || `${BASE}/`).searchParams.get("state") || "";
    const callback = await app.fetch(new Request(`${BASE}/auth/kakao/callback?code=qa-code&state=${encodeURIComponent(state)}`, { headers: { cookie: setCookiePairs(start.headers).join("; ") } }), fx.env, ctx);
    const cookie = setCookiePairs(callback.headers).find((pair) => pair.startsWith("ab_user=")) || "";
    const profile = cookie ? await app.fetch(new Request(`${BASE}/my/profile`, { headers: { cookie, accept: "text/html" } }), fx.env, ctx) : null;
    return { userId: cookie ? decodeURIComponent(cookie.slice("ab_user=".length)).split("|")[0] : "", signedIn: profile?.status === 200 };
  } finally {
    restore();
  }
}
const storedName = (fx, where) => fx.db.users.find(where)?.nickname;
await attempt("U-23 카카오 로그인", () => fixture(async (fx) => {
  const placeholder = (id, kakaoId) => fx.db.users.push({ id, kakao_user_key: `kakao_login:${kakaoId}`, nickname: "카카오사용자", created_at: "2026-07-01T00:00:00Z" });
  // 1) 자리표시 이름으로 저장된 계정 + 프로필 이름 ‘길동 (통합됨)’
  placeholder("user-u23-a", "7001");
  const first = await kakaoWebLogin(fx, "7001", "길동 (통합됨)");
  eq(first.userId, "user-u23-a", "U-23 자리표시 이름 계정: 로그인 콜백이 그 계정으로 세션을 준다");
  eq(storedName(fx, (user) => user.id === "user-u23-a"), "길동", "U-23 자리표시 이름 계정: 프로필 이름을 표식을 떼고 저장한다");
  ok(first.signedIn, "U-23 자리표시 이름 계정: 그 세션으로 내 화면이 열린다(통합된 계정으로 거절하지 않는다)");
  ok((await kakaoWebLogin(fx, "7001", "길동 (통합됨)")).signedIn, "U-23 자리표시 이름 계정: 다음 로그인도 통한다");
  // 2) 처음 로그인하는 사용자 + 프로필 이름 ‘카카오사용자(통합됨)’(표식을 떼면 자리표시 이름)
  const fresh = await kakaoWebLogin(fx, "7002", "카카오사용자(통합됨)");
  eq(storedName(fx, (user) => user.kakao_user_key === "kakao_login:7002"), "카카오사용자", "U-23 새 사용자: ‘카카오사용자(통합됨)’은 표식 없이 자리표시 이름으로 남는다");
  ok(fresh.signedIn, "U-23 새 사용자: 그 세션으로 내 화면이 열린다");
  // 3) 표식이 네 번 겹친 이름
  placeholder("user-u23-c", "7003");
  const many = await kakaoWebLogin(fx, "7003", "길동 (통합됨) (통합됨) (통합됨) (통합됨)");
  eq(storedName(fx, (user) => user.id === "user-u23-c"), "길동", "U-23 표식이 네 번 겹쳐도 모두 떼고 저장한다");
  ok(many.signedIn, "U-23 표식이 네 번 겹친 이름: 로그인이 통한다");
  // 4) 보통 이름은 예전 그대로다.
  placeholder("user-u23-d", "7004");
  const plain = await kakaoWebLogin(fx, "7004", "민지");
  eq(storedName(fx, (user) => user.id === "user-u23-d"), "민지", "U-23 보통 프로필 이름은 예전처럼 그대로 저장한다");
  ok(plain.signedIn, "U-23 보통 프로필 이름: 로그인이 통한다");
  // 5) 결정: 이미 표식 이름으로 저장된 계정은 스스로 풀지 않는다. 옛 통합(V22.7 이전)이 이름에만 표식을 남겼을 수 있어
  //    통합된 계정과 구별할 수 없다(운영 확인 뒤 운영자가 정한다). 세션 확인은 예전 그대로 거절한다.
  fx.db.users.push({ id: "user-u23-e", kakao_user_key: "kakao_login:7005", nickname: "길동 (통합됨)", created_at: "2026-07-01T00:00:00Z" });
  const locked = await kakaoWebLogin(fx, "7005", "길동");
  eq(storedName(fx, (user) => user.id === "user-u23-e"), "길동 (통합됨)", "U-23 이미 표식 이름인 계정은 로그인이 이름을 바꾸지 않는다(통합 여부를 증명할 수 없음)");
  ok(!locked.signedIn, "U-23 이미 표식 이름인 계정은 세션 확인이 예전처럼 거절한다");
}));

// ── U-23 이름을 자른 끝의 표식(이름을 저장하는 모든 곳) ────────────────────────────────
// 표식을 뗀 뒤 길이 한도(80·40)로 자르면, 한도 바로 앞에 ‘(통합됨)’이 든 이름(‘가…가(통합됨)뒤’)이 표식으로 끝난 채 저장됐다. 세션 확인이
// 그 계정을 통합된 계정으로 보고 웹 로그인을 영영 거절했다(U-23 과 같은 잠김). 가입 이름은 NFKC 가 전각 ‘（통합됨）’을 표식으로 바꿨다.
// 웹 카카오 로그인(자리표시 계정·새 계정과 그 식별 연결)·카카오 챗봇 새 사용자·내 정보·가입·새 가계부 이름표를 모두 본다.
const CUT80 = `${"가".repeat(75)}(통합됨)뒤`; // 81자: 80자에서 자르면 ‘가×75(통합됨)’
const CUT40 = `${"나".repeat(35)}(통합됨)뒤`; // 41자: 40자에서 자르면 ‘나×35(통합됨)’
const markerEnd = (value) => /\(통합됨\)\s*$/.test(String(value ?? ""));
await attempt("U-23 자른 끝 카카오", () => fixture(async (fx) => {
  fx.db.users.push({ id: "user-u23-f", kakao_user_key: "kakao_login:7006", nickname: "카카오사용자", created_at: "2026-07-01T00:00:00Z" });
  const placeholder = await kakaoWebLogin(fx, "7006", CUT80);
  eq(storedName(fx, (user) => user.id === "user-u23-f"), "가".repeat(75), "U-23 자른 끝: 자리표시 계정의 로그인 콜백이 80자에서 자른 끝의 표식도 떼고 저장한다");
  ok(placeholder.signedIn, "U-23 자른 끝: 그 계정의 세션으로 내 화면이 열린다");
  const fresh = await kakaoWebLogin(fx, "7007", CUT80);
  eq(storedName(fx, (user) => user.kakao_user_key === "kakao_login:7007"), "가".repeat(75), "U-23 자른 끝: 새 카카오 로그인 사용자를 만들 때 자른 끝의 표식이 남지 않는다");
  ok(fresh.signedIn, "U-23 자른 끝: 새 사용자의 세션으로 내 화면이 열린다");
  ok(!markerEnd(fx.db.accountbook_user_identities.find((row) => row.provider === "kakao" && row.provider_subject === "7007")?.login_name), "U-23 자른 끝: 카카오 식별 연결(p_nickname)에도 표식으로 끝나는 이름을 보내지 않는다");
  fx.env.KAKAO_SKILL_SECRET = "synthetic-v81-skill-secret";
  const botKey = "u23cutbotkey0001";
  const payload = { intent: { id: "i1", name: "블록" }, userRequest: { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "블록" }, utterance: "도움말", lang: "kr", user: { id: botKey, type: "botUserKey", properties: { botUserKey: botKey, nickname: CUT80 } } }, bot: { id: "bot1", name: "말해가계부" }, action: { name: "a", clientExtra: null, params: {}, id: "a1", detailParams: {} } };
  const reply = await app.fetch(new Request(`${BASE}/skill`, { method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": fx.env.KAKAO_SKILL_SECRET }, body: JSON.stringify(payload) }), fx.env, ctx);
  eq(reply.status, 200, "U-23 자른 끝: 카카오 챗봇 첫 요청이 답한다");
  const botUsers = fx.db.users.filter((user) => String(user.kakao_user_key || "").includes(botKey));
  ok(botUsers.length === 1 && botUsers.every((user) => !markerEnd(user.nickname)), `U-23 자른 끝: 카카오 챗봇 새 사용자의 이름이 표식으로 끝나지 않는다 (${JSON.stringify(botUsers.map((user) => user.nickname.slice(-8)))})`);
}));
await attempt("U-23 자른 끝 웹", () => fixture(async (fx) => {
  const profileOk = async (cookie) => (await app.fetch(new Request(`${BASE}/my/profile`, { headers: { cookie, accept: "text/html" } }), fx.env, ctx)).status === 200;
  const saved = await post(fx, "/my/profile", { nickname: CUT80 });
  ok(/msg=updated/.test(saved.location), "U-23 자른 끝: 내 정보 이름 바꾸기가 저장된다");
  eq(storedName(fx, (user) => user.id === "user-bin"), "가".repeat(75), "U-23 자른 끝: 내 정보에서 80자로 자른 끝의 표식을 떼고 저장한다");
  ok(await profileOk(fx.cookie), "U-23 자른 끝: 이름을 바꾼 뒤에도 그 세션으로 내 화면이 열린다(스스로 잠기지 않는다)");
  await post(fx, "/my/profile", { nickname: "민지 (팀장)" });
  eq(storedName(fx, (user) => user.id === "user-bin"), "민지 (팀장)", "U-23 자른 끝: 보통 이름(괄호 포함)은 예전 그대로 저장한다");
  const signup = async (loginName, displayName) => {
    // V22.9.95 R-9: 가입은 약관·개인정보처리방침 동의와 만 14세 확인 칸(consent=1)을 체크해야 된다(사람이 체크하고 보낸 요청).
    const response = await post(fx, "/my/local-signup", { login_name: loginName, display_name: displayName, access_code: "u23-pass-1234", access_code_confirm: "u23-pass-1234", consent: "1" }, { cookie: "" });
    const identity = fx.db.accountbook_user_identities.find((row) => row.provider === "local" && row.provider_subject === loginName);
    const cookie = setCookiePairs(new Headers(response.setCookie ? { "set-cookie": response.setCookie } : {})).find((pair) => pair.startsWith("ab_user=")) || "";
    return { nickname: identity ? storedName(fx, (user) => user.id === identity.user_id) : undefined, cookie };
  };
  const cutSignup = await signup("u23cut-a", CUT80);
  eq(cutSignup.nickname, "가".repeat(75), "U-23 자른 끝: 가입 이름도 80자로 자른 끝의 표식을 떼고 저장한다");
  ok(!!cutSignup.cookie && await profileOk(cutSignup.cookie), "U-23 자른 끝: 그 가입 세션으로 내 화면이 열린다");
  const wide = await signup("u23cut-b", "홍길동（통합됨）");
  eq(wide.nickname, "홍길동", "U-23 자른 끝: 가입 이름의 전각 ‘（통합됨）’이 NFKC 로 표식이 되어 저장되지 않는다");
  ok(!!wide.cookie && await profileOk(wide.cookie), "U-23 자른 끝: 전각 표식 이름으로 가입한 세션도 내 화면이 열린다");
  eq((await signup("u23cut-c", "홍길동")).nickname, "홍길동", "U-23 자른 끝: 보통 가입 이름은 예전 그대로다");
  const created = await post(fx, "/my/create", { household_name: "U23 자른 끝 가계부", display_name: CUT40, month: "2026-07" });
  const householdId = new URL(`${BASE}${created.location.replace(BASE, "")}`).searchParams.get("household_id") || "";
  const aliases = JSON.parse(fx.db.accountbook_settings.find((row) => row.key === `member_aliases:${householdId}`)?.value || "{}");
  eq(aliases["user-bin"], "나".repeat(35), `U-23 자른 끝: 새 가계부 이름표도 40자로 자른 끝의 표식을 떼고 저장한다 (가계부 ${householdId ? "만듦" : "못 만듦"})`);
}));

// ── U-13 카카오 날짜 목록 밖 기록의 번호 ─────────────────────────────────────────
// 그날 가계부 기록이 500건을 넘으면 날짜 목록은 앞의 500건만 읽는다(T-10). 그 밖에 있는 ‘방금’ 기록은 번호를 모른다.
// 예전에는 `dailySeqForKakaoRow(...) || 1` 이 ‘01번’으로 적어, 같은 날 내 첫 기록(진짜 01번)을 가리키는 안내가 나갔다.
const U13_DAY = "2026-08-05";
const KAKAO_USER = "kakao_login:2265";
async function say(fx, utterance, user = KAKAO_USER) {
  globalThis.__AB_KAKAO_INFLIGHT?.clear?.();
  globalThis.__AB_KAKAO_REPEAT_GUARD?.clear?.();
  const jobs = [];
  const payload = { bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest: { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } }, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] };
  const response = await app.fetch(new Request(`${BASE}/skill`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const raw = await response.text();
  await Promise.allSettled(jobs);
  let json = null;
  try { json = JSON.parse(raw); } catch (_) { /* 본문이 JSON 이 아니면 그대로 */ }
  return (json?.template?.outputs || []).map((o) => o?.simpleText?.text || [o?.textCard?.title, o?.textCard?.description].filter(Boolean).join("\n")).join("\n") || raw;
}
const u13Row = (id, i, mine, memo) => ({ id, household_id: HH, user_id: mine ? "user-bin" : "user-wifi", source: "kakao_skill", source_user_key: mine ? KAKAO_USER : "", transaction_date: U13_DAY, type: "expense", amount: 1000 + i, category: "외식", memo, payment_method: "", raw_text: "", created_at: `2026-08-05T00:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000Z` });
// 내 첫 기록(아침, 진짜 01번) + 다른 구성원 기록 519건 + 그 뒤의 내 최신 기록(저녁, 목록 밖)
function seedBusyDay(fx) {
  fx.db.transactions = fx.db.transactions.filter((item) => !String(item.id).startsWith("u13-"));
  fx.db.transactions.push(u13Row("u13-first", 0, true, "아침"));
  for (let i = 1; i < 520; i++) fx.db.transactions.push(u13Row(`u13-${String(i).padStart(4, "0")}`, i, false, `남의기록${i}`));
  fx.db.transactions.push(u13Row("u13-latest", 600, true, "저녁"));
}
const numberedLine = /\d{2}번/;
await attempt("U-13", () => withClock(U13_DAY, () => fixture(async (fx) => {
  putSetting(fx, "kakao_selected_household_v2251:user-bin", HH);
  seedBusyDay(fx);
  // 1) ‘방금 삭제’: 맞는 기록(저녁)을 지우고, 번호 없이 적고 번호 없는 ‘복구’로 안내한다.
  const removed = await say(fx, "방금 삭제");
  ok(!fx.db.transactions.some((item) => item.id === "u13-latest") && fx.db.transactions.some((item) => item.id === "u13-first"), "U-13 방금 삭제: 목록 밖의 최신 기록(저녁)을 지우고 01번(아침)은 그대로다");
  // V22.9.179(답 줄이기): 기록 줄 ‘저녁 / 1,600원 / …’ → ‘저녁 · 1,600원 · …’(번호를 모르면 번호 없이).
  ok(/기록을 삭제했어요/.test(removed) && removed.includes("저녁 · 1,600원"), `U-13 방금 삭제: 지운 기록을 적는다 (실제 ${JSON.stringify(removed.slice(0, 160))})`);
  ok(!numberedLine.test(removed), `U-13 방금 삭제: 번호를 모르면 ‘01번’ 같은 번호를 적지 않는다 (실제 ${JSON.stringify(removed.slice(0, 160))})`);
  ok(/되돌리려면: 복구(?:\n|$)/.test(removed), "U-13 방금 삭제: 되돌리기 안내는 번호 없는 ‘복구’다");
  // 2) ‘복구’: 지운 기록이 돌아오고, 답장 줄에 지어낸 번호가 없다.
  const restored = await say(fx, "복구");
  ok(fx.db.transactions.some((item) => item.id === "u13-latest"), "U-13 복구: 지운 기록(저녁)이 돌아온다");
  // V22.9.179(답 줄이기): ‘저녁 / 1,600원’ → ‘저녁 · 1,600원’.
  ok(/기록을 복구했어요/.test(restored) && restored.includes("저녁 · 1,600원") && !numberedLine.test(restored), `U-13 복구: 번호 없이 적는다 (실제 ${JSON.stringify(restored.slice(0, 160))})`);
  // 3) ‘방금 금액 5000’: 번호로 이어지는 수정 세션을 열지 않고 아무것도 바꾸지 않는다.
  const edited = await say(fx, "방금 금액 5000");
  eq(fx.db.transactions.find((item) => item.id === "u13-latest")?.amount, 1600, "U-13 방금 수정: 번호를 모르는 기록은 바꾸지 않는다");
  eq(fx.db.transactions.find((item) => item.id === "u13-first")?.amount, 1000, "U-13 방금 수정: 01번(아침)도 그대로다");
  ok(/번호를 정하지 못해 아무것도 바꾸지 않았어요/.test(edited) && !numberedLine.test(edited) && /500건에 닿아/.test(edited), `U-13 방금 수정: 번호를 정하지 못했다고 한도와 함께 말한다 (실제 ${JSON.stringify(edited.slice(0, 200))})`);
  // 4) ‘지출자 변경’(방금 기록): 같은 안내, 세션 없음.
  const spender = await say(fx, "지출자 변경");
  ok(/번호를 정하지 못해 아무것도 바꾸지 않았어요/.test(spender) && !numberedLine.test(spender), `U-13 지출자 변경: 번호를 지어내 수정 세션을 열지 않는다 (실제 ${JSON.stringify(spender.slice(0, 160))})`);
  ok(!fx.db.accountbook_settings.some((row) => /^kakao_edit_v4:/.test(String(row.key)) && String(row.value || "").includes("u13-latest")), "U-13 지출자 변경: 그 기록의 수정 세션이 저장되지 않았다");
  // 5) 목록 안의 ‘방금’ 기록은 예전처럼 번호로 적는다.
  fx.db.transactions = fx.db.transactions.filter((item) => !String(item.id).startsWith("u13-") || ["u13-first", "u13-latest"].includes(item.id));
  const small = await say(fx, "방금 삭제");
  // V22.9.179(답 줄이기): ‘02번 - 저녁’ → ‘02번 저녁 · ’.
  ok(small.includes("02번 기록을 삭제했어요") && small.includes("02번 저녁 · ") && /되돌리려면: 복구 02번/.test(small), `U-13 목록 안의 기록은 예전처럼 번호(02번)로 적는다 (실제 ${JSON.stringify(small.slice(0, 160))})`);
  const back = await say(fx, "복구 02번");
  // V22.9.179(답 줄이기): ‘02번 - 저녁’ → ‘02번 저녁 · ’.
  ok(back.includes("02번 저녁 · "), "U-13 목록 안의 기록 복구도 예전처럼 번호로 적는다");
})));

// ── U-14 수동 ‘기록하기’: 지출자 자격 없는 규칙이 섞인 경우 ─────────────────────────────
// 규칙 하나라도 지출자가 활성 참여자가 아니면 RPC 대신 규칙마다 기록 확인·저장·표식(3회)을 보내, 남은 규칙이 16개쯤이면 요청 한도(50)에
// 닿아 recurring_apply_incomplete 로 끝났다. 예약 자동 반영처럼 40개씩 묶는다. 픽스처도 요청 한도(50)를 그대로 건다(router 의 __AB_DB_BUDGET).
async function applyRecurringMixed(fx, rules, { month = "2026-10", onRequest = null } = {}) {
  fx.db.accountbook_recurring.length = 0;
  fx.db.accountbook_recurring.push(...rules);
  let calls = 0;
  const patches = [];
  const stop = intercept(async (request) => {
    const { url, method, init } = request;
    if (url.hostname !== "mock.supabase.co") return null;
    calls += 1;
    if (method === "PATCH" && url.pathname.endsWith("/accountbook_recurring")) patches.push({ filter: decodeURIComponent(url.search), body: JSON.parse(String(init?.body || "{}")) });
    return onRequest ? onRequest(request) : null;
  });
  let response;
  try { response = await post(fx, "/admin/recurring/apply", { household_id: HH, month, confirmed: "yes" }); } finally { stop(); }
  return { response, calls, patches, rules: fx.db.accountbook_recurring };
}
const u14Rule = (i, extra = {}) => ({ id: `u14-${String(i).padStart(3, "0")}`, household_id: HH, type: "expense", amount: 2000 + i, category: "구독", memo: `정기${i}`, payment_method: "", user_id: "user-bin", is_active: true, last_applied_month: null, created_at: "2026-09-01T10:00:00+09:00", day_of_month: (i % 28) + 1, ...extra });
// 59개(지출자 자격 있음) + 나간 사람의 규칙 1개. 표식: 3개마다 하나는 대상 달 뒤(2026-12, 그대로 남아야 함), 하나는 지난달(2026-09), 하나는 없음.
// 금액 0 규칙 하나(건너뜀, 표식 그대로)와 이미 기록이 있는 규칙 하나(기록하지 않고 표식만 대상 달로)를 섞는다.
function u14Rules() {
  const rules = [];
  for (let i = 0; i < 59; i++) rules.push(u14Rule(i, { last_applied_month: i % 3 === 0 ? "2026-12" : i % 3 === 1 ? "2026-09" : null, ...(i === 5 ? { amount: 0 } : {}) }));
  rules.push(u14Rule(59, { user_id: "user-gone", memo: "나간 사람 정기" }));
  return rules;
}
await attempt("U-14", () => withClock("2026-11-03", () => fixture(async (fx) => {
  const rules = u14Rules();
  // 규칙 7번(표식 2026-09)은 대상 달 기록이 이미 있다.
  fx.db.transactions.push({ id: "u14-existing", household_id: HH, user_id: "user-bin", source: "recurring_auto", type: "expense", amount: 2007, category: "구독", memo: "정기7", payment_method: "", transaction_date: "2026-10-08", raw_text: "recurring:u14-007:2026-10", created_at: "2026-10-08T00:00:00Z" });
  const run = await applyRecurringMixed(fx, rules);
  const decoded = locationText(run.response.location);
  ok(/msg=/.test(run.response.location) && !/err=/.test(run.response.location), `U-14 지출자 자격 없는 규칙이 섞인 규칙 60개 기록하기가 끝난다 — recurring_apply_incomplete 가 아니다 (${decoded.slice(0, 140)})`);
  ok(decoded.includes("고정항목 57건 기록") && decoded.includes("1건은 지출자가 활성 참여자가 아니어서 건너뜀"), `U-14 안내: 57건 기록(금액 0·이미 있는 기록 제외) · 1건 건너뜀 (${decoded.slice(0, 140)})`);
  ok(run.calls <= 25, `U-14 저장소 호출이 한도 50의 절반 안이다(${run.calls}번 — 규칙 40개마다 기록 확인·저장·표식 한 번씩)`);
  const made = fx.db.transactions.filter((row) => row.source === "recurring_auto" && String(row.raw_text).startsWith("recurring:u14-") && row.raw_text.endsWith(":2026-10"));
  eq(made.length, 58, "U-14 대상 달 기록: 새로 넣은 57건 + 이미 있던 1건(두 번 넣지 않는다)");
  ok(!made.some((row) => row.raw_text === "recurring:u14-005:2026-10") && !made.some((row) => row.raw_text === "recurring:u14-059:2026-10"), "U-14 금액 0 규칙과 나간 사람의 규칙은 기록하지 않는다");
  const sample = made.find((row) => row.raw_text === "recurring:u14-030:2026-10");
  deepEq(sample && [sample.transaction_date, sample.amount, sample.memo, sample.category, sample.type, sample.user_id], ["2026-10-03", 2030, "정기30", "구독", "expense", "user-bin"], "U-14 넣은 기록은 자동 반영과 같은 날짜·금액·내용·분류·지출자다");
  const markers = Object.fromEntries(run.rules.map((rule) => [rule.id, rule.last_applied_month]));
  const wrong = rules.filter((rule, i) => {
    // 금액 0 규칙(5번)의 처음 표식은 없음(5 % 3 = 2)이다.
    const expected = i === 59 || i === 5 ? null : i % 3 === 0 ? "2026-12" : "2026-10";
    return markers[rule.id] !== expected;
  });
  deepEq(wrong.map((rule) => `${rule.id}=${markers[rule.id]}`), [], "U-14 표식: 넣거나 확인한 규칙은 대상 달, 더 나중 달 표식·금액 0·나간 사람의 규칙은 그대로");
  ok(run.patches.length <= 2 && run.patches.every((patch) => /id=in\.\(/.test(patch.filter) && patch.filter.includes(`household_id=eq.${HH}`) && patch.filter.includes("last_applied_month.lt.2026-10")), `U-14 표식 PATCH 는 40개 묶음마다 한 번(id=in.(…)·가계부 조건·더 나중 달 표식 제외 조건) (${run.patches.length}번)`);
})));
// 묶음 저장 응답을 잃으면(U-22) 결과 확인 필요로 알리고 그 규칙들의 표식을 바꾸지 않는다.
await attempt("U-14 결과 불확실", () => withClock("2026-11-03", () => fixture(async (fx) => {
  const rules = [u14Rule(0), u14Rule(1), u14Rule(2), u14Rule(3, { user_id: "user-gone" })];
  let lost = 0;
  const run = await applyRecurringMixed(fx, rules, {
    onRequest: async ({ url, method, forward }) => {
      if (lost || method !== "POST" || url.pathname !== "/rest/v1/transactions") return null;
      lost += 1;
      await (await forward()).text();
      return lostBody(201);
    },
  });
  eq(lost, 1, "U-14 결과 불확실: 묶음 저장 응답 본문을 한 번 잃었다");
  ok(/err=db_write_unknown/.test(run.response.location), `U-14 결과 불확실: ‘결과 확인 필요’(db_write_unknown)로 돌아온다 — ‘기존 기록은 변경하지 않았습니다’가 아니다 (${locationText(run.response.location).slice(0, 120)})`);
  ok(run.rules.filter((rule) => rule.user_id === "user-bin").every((rule) => rule.last_applied_month === null), "U-14 결과 불확실: 결과를 모르는 규칙의 표식은 그대로다(다음 기록하기의 기록 확인이 가린다)");
  eq(fx.db.transactions.filter((row) => String(row.raw_text).startsWith("recurring:u14-")).length, 3, "U-14 결과 불확실: 저장소에는 세 건이 들어가 있다");
  const again = await applyRecurringMixed(fx, rules);
  ok(/msg=/.test(again.response.location) && locationText(again.response.location).includes("고정항목 0건 기록"), `U-14 다시 누르면 이미 있는 기록을 확인만 하고 더 넣지 않는다 (${locationText(again.response.location).slice(0, 120)})`);
  eq(fx.db.transactions.filter((row) => String(row.raw_text).startsWith("recurring:u14-")).length, 3, "U-14 다시 눌러도 세 건 그대로다");
  ok(again.rules.filter((rule) => rule.user_id === "user-bin").every((rule) => rule.last_applied_month === "2026-10"), "U-14 다시 누르면 확인한 규칙의 표식이 대상 달이 된다");
})));

// ── 가져오기 해석(U-12·U-11) 공용 ─────────────────────────────────────────────────
const parseImport = (text, extra = {}) => parseFlexibleImportRecords(text, HH, BIN, { source: "my_import", maxRows: 5000, importYear: 2026, ...extra });
const firstRow = (text, extra) => parseImport(text, extra).rows[0] || null;
const importPreview = async (fx, text) => {
  const preview = await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-07", csv_text: text, skip_duplicates: "1" });
  const token = preview.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "";
  const payload = token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) : null;
  return { status: preview.status, html: preview.text, ready: payload?.ready || [] };
};

// ── U-12 카드 끝자리 머리글·짧은 머리글 ──────────────────────────────────────────────
// ‘카드 끝 4자리’·‘카드뒷자리’ 열이 ‘카드’ 별칭 때문에 결제수단으로 읽혀 끝 네 자리(‘1234’)가 결제수단 이름으로 저장됐다. 별칭보다 짧은 머리글은
// 별칭 속 아무 자리와도 맞춰 ‘결제’·‘사용’·‘이용’이 날짜, ‘거래’가 통화, ‘분’이 구분, ‘in’이 원문으로 읽혔다(‘결제’ 열이 날짜 열 앞이면 모든 행이 날짜 오류).
await attempt("U-12 머리글", async () => {
  for (const header of ["카드 끝 4자리", "카드뒷자리", "카드 뒷4자리", "카드끝자리", "Card Last 4"]) eq(canonicalImportField(header), "ignore", `U-12 ‘${header}’ 머리글은 제외 열이다(결제수단이 아니다)`);
  for (const header of ["결제", "사용", "이용", "작성", "거래", "분", "메", "in"]) eq(canonicalImportField(header), "", `U-12 짧은 머리글 ‘${header}’ 는 긴 별칭 속 글자로 맞추지 않는다(읽지 않는 열)`);
  // 예전과 같아야 하는 판정: 정확한 별칭·별칭이 든 긴 머리글·별칭 앞부분 줄임말·T-29 제외 열.
  const kept = { 카드: "payment", 카드명: "payment", 이용카드: "payment", 카드사: "payment", 결제카드: "payment", "금 액": "amount", "적 요": "memo", 승인일시: "date", 가맹점명: "memo", 이용가맹점: "memo", desc: "memo", cat: "category", pay: "payment", 카드번호: "ignore", "카드번호뒤4자리": "ignore", No: "ignore", "No.": "ignore", 주소: "" };
  for (const [header, field] of Object.entries(kept)) eq(canonicalImportField(header), field, `U-12 ‘${header}’ 의 판정은 예전과 같다(${field || "읽지 않음"})`);
});
await attempt("U-12 표·키 줄", async () => {
  const table = parseImport("날짜,금액,카드 끝 4자리,내용\n2026-07-15,4500,1234,점심", { mappingMetadata: true });
  eq(table.rows[0]?.payment_method, "", "U-12 표: ‘카드 끝 4자리’ 열의 끝 네 자리가 결제수단으로 저장되지 않는다");
  eq(table.rows[0]?.memo, "점심", "U-12 표: 내용 열은 그대로 메모다");
  eq(table.mappings?.find((item) => item.source === "카드 끝 4자리")?.field, "ignore", "U-12 표: 열 연결에는 ‘제외 열’로 보인다(열 연결 화면에서 바꿀 수 있다)");
  const card = firstRow("이용일자,이용가맹점,이용금액,카드뒷자리\n2026.07.15,스타벅스 강남,4500,1234");
  deepEq(card && [card.transaction_date, card.amount, card.memo, card.payment_method], ["2026-07-15", 4500, "스타벅스 강남", ""], "U-12 카드 명세서: ‘카드뒷자리’ 열은 읽지 않고 나머지는 그대로 읽는다");
  const kv = firstRow("날짜: 2026-07-15 | 금액: 4500 | 카드뒷자리: 1234 | 내용: 점심");
  ok(kv && !/1234/.test(kv.payment_method), `U-12 키 줄: ‘카드뒷자리: 1234’ 가 결제수단이 되지 않는다 (실제 ${JSON.stringify(kv?.payment_method)})`);
  const payFirst = parseImport("결제: 신한카드 | 날짜: 2026-07-15 | 금액: 4500 | 내용: 점심");
  deepEq(payFirst.rows.map((row) => [row.transaction_date, row.amount, row.memo, row.payment_method]), [["2026-07-15", 4500, "점심", "신한카드"]], "U-12 키 줄: 앞에 온 ‘결제: 신한카드’ 가 날짜로 읽혀 날짜 오류가 되지 않는다");
  const payColumn = parseImport("결제,날짜,금액,내용\n신한카드,2026-07-15,4500,점심", { mappingMetadata: true });
  deepEq(payColumn.rows.map((row) => [row.transaction_date, row.amount, row.memo]), [["2026-07-15", 4500, "점심"]], `U-12 표: 날짜 열 앞의 ‘결제’ 열 때문에 모든 행이 날짜 오류가 되지 않는다 (제외 ${JSON.stringify(payColumn.rejected.map((item) => item.reason_code))})`);
  ok(!payColumn.mappings?.some((item) => item.source === "결제"), "U-12 표: ‘결제’ 열은 아무 항목에도 연결하지 않는다(열 연결 화면에서 고른다)");
});
await attempt("U-12 미리 보기", () => fixture(async (fx) => {
  await uuidFixture(fx);
  const preview = await importPreview(fx, "날짜,금액,카드 끝 4자리,내용\n2026-07-15,4500,1234,U12 점심");
  eq(preview.status, 200, "U-12 미리 보기: 화면이 열린다");
  eq(preview.ready.length, 1, "U-12 미리 보기: 한 행이 저장 후보다");
  eq(preview.ready[0]?.row?.payment_method, "", "U-12 미리 보기: 저장 후보의 결제수단이 ‘1234’ 가 아니다");
  ok(preview.html.includes("카드 끝 4자리 → <b>제외 열</b>"), "U-12 미리 보기: 인식 기준에 ‘카드 끝 4자리 → 제외 열’로 보인다");
}));

// ── U-11 제목 없는 줄의 메모 ───────────────────────────────────────────────────────
// 메모 키 없는 ‘키: 값’ 줄과 머리글 없는 표는 줄 전체를 다듬어 메모를 만들어 키 이름(‘날짜 금액 지점 인터넷’)과 구분자(‘, ,스타벅스,인터넷’)가 메모가 됐다.
// 이제 읽는 키의 값과 남은 글(분류 근거와 같은 글, V80 T-28)만 메모로 쓰고, 남는 글이 없으면 예전처럼 분류 이름을 쓴다.
await attempt("U-11 메모", async () => {
  const memoOf = (text) => firstRow(text)?.memo;
  const cases = [
    ["날짜: 2026-07-15 | 금액: 4500 | 지점: 인터넷", "기타지출", "키 줄: 메모 키가 없고 남는 글도 없으면 분류 이름(키 이름·알 수 없는 키의 값이 아니다)"],
    ["스타벅스 | 날짜: 2026-07-15 | 금액: 4500 | 지점: 인터넷", "스타벅스", "키 줄: 키 없는 글이 메모다"],
    ["날짜: 2026-07-15 | 금액: 4500 | 결제수단: 현금 | 점심", "점심", "키 줄: 결제수단 키 이름·값이 메모에 남지 않는다"],
    ["날짜: 2026-07-15 | 금액: 4500 | 원문: 스타벅스 커피 4500원", "스타벅스 커피", "키 줄: 원문 키의 값에서 금액을 뺀 글이 메모다"],
    ["날짜=2026-07-15; 금액=4500; 거래점=인터넷", "기타지출", "키 줄(=·;): 키 이름이 메모가 되지 않는다"],
    ["2026-07-15,4500,스타벅스,인터넷", "스타벅스 인터넷", "머리글 없는 표: 날짜·금액 칸을 뺀 글이 쉼표 없이 메모다"],
    ["2026-07-15,4500,스타벅스,신한카드", "스타벅스", "머리글 없는 표: 결제수단 칸이 쉼표로 남지 않는다"],
    ["2026-07-25,3000000,월급,계좌이체", "월급", "머리글 없는 표(수입): 메모가 ‘, ,월급,’ 이 아니다"],
    ["2026-07-15,4500,카페이", "기타지출", "머리글 없는 표: 결제수단만 남으면 분류 이름(‘, ,’ 이 아니다)"],
    ["2026-07-15,4500", "기타지출", "머리글 없는 표: 날짜·금액뿐이면 분류 이름(‘,’ 이 아니다)"],
  ];
  for (const [text, memo, label] of cases) eq(memoOf(text), memo, `U-11 ${label}`);
  // 예전과 같아야 하는 메모: 메모 키가 있는 줄·제목 있는 표·칸이 하나인 자연어 줄·쌍반점/세로줄 표.
  const same = [
    ["날짜: 2026-07-15 | 금액: 4500 | 메모: 점심 | 지점: 인터넷", "점심"], ["날짜: 2026-07-15 | 지출: 4500 | 가맹점: 스타벅스", "스타벅스"],
    ["날짜,금액,내용\n2026-07-15,4500,스타벅스", "스타벅스"], ["2026-07-15 스타벅스 4500원 신한카드", "스타벅스"], ["어제 점심 12000원 카드", "점심"],
    ["2026-07-15;4500;스타벅스;인터넷", "스타벅스 인터넷"], ["2026-07-15\t4500\t구매", "쇼핑"],
  ];
  for (const [text, memo] of same) eq(memoOf(text), memo, `U-11 예전과 같은 메모 ${JSON.stringify(text.split("\n").pop())} → ${memo}`);
  // 메모만 바뀐다: 분류·결제수단·구분·금액·원문은 예전 판정 그대로다.
  const row = firstRow("2026-07-15,4500,스타벅스,인터넷");
  deepEq(row && [row.category, row.payment_method, row.type, row.amount, row.raw_text], ["통신비", "", "expense", 4500, "2026-07-15,4500,스타벅스,인터넷"], "U-11 머리글 없는 표: 분류(T-28 그대로)·결제수단·구분·금액·원문은 그대로다");
  const kv = firstRow("날짜: 2026-07-15 | 금액: 4500 | 지점: 인터넷 | 결제수단: 신한카드");
  deepEq(kv && [kv.category, kv.payment_method, kv.raw_text], ["기타지출", "신한카드", "날짜: 2026-07-15|금액: 4500|지점: 인터넷|결제수단: 신한카드"], "U-11 키 줄: 분류·결제수단·원문(줄 전체, 칸을 ‘|’로 이은 예전 꼴)은 그대로다");
  // 120행 표본 전체에 구분자로 시작·끝나는 메모나 키 이름 메모가 없다.
  const pad = (n) => String(n).padStart(2, "0");
  const headerless = parseImport(Array.from({ length: 120 }, (_, i) => `2026-07-${pad((i % 28) + 1)},${3000 + i * 137},가게${i},신한카드`).join("\n"));
  const kvLines = parseImport(Array.from({ length: 120 }, (_, i) => `날짜: 2026-07-${pad((i % 28) + 1)} | 금액: ${3000 + i * 137} | 지점: 인터넷 ${i} | 결제수단: 신한카드`).join("\n"));
  eq(headerless.rows.length + kvLines.rows.length, 240, "U-11 120행 표본 두 개가 모두 읽힌다");
  eq(headerless.rows.filter((item) => /^[\s,;|]|[\s,;|]$/.test(item.memo)).length, 0, "U-11 머리글 없는 120행: 구분자로 시작하거나 끝나는 메모가 없다");
  eq(kvLines.rows.filter((item) => /날짜|금액|지점|결제수단/.test(item.memo)).length, 0, "U-11 키 줄 120행: 키 이름이 든 메모가 없다");
});
await attempt("U-11 미리 보기", () => fixture(async (fx) => {
  await uuidFixture(fx);
  const preview = await importPreview(fx, "날짜: 2026-07-15 | 금액: 4500 | 지점: 인터넷 | U11 스타벅스");
  eq(preview.ready.length, 1, "U-11 미리 보기: 키 줄 한 행이 저장 후보다");
  eq(preview.ready[0]?.row?.memo, "U11 스타벅스", "U-11 미리 보기: 저장 후보의 메모는 키 없는 글이다(키 이름이 아니다)");
  eq(preview.ready[0]?.row?.raw_text, "날짜: 2026-07-15|금액: 4500|지점: 인터넷|U11 스타벅스", "U-11 미리 보기: 원문은 줄 전체 그대로다(칸을 ‘|’로 이은 예전 꼴)");
}));

// ── 새 발견: 머리글 없는 쉼표 표의 따옴표 없는 천 단위 쉼표 ──────────────────────────────
// ‘2026-07-15,5,000원,커피’가 ‘5’·‘000원’ 칸으로 나뉘어 0원인 ‘000원’이 후보에서 빠지고 5원(메모 ‘000원 커피’)이 기본 선택으로 저장됐다.
// 0으로 시작하는 3자리 칸만 앞 칸에 이어 한 금액으로 읽는다. 따로 쓴 수일 수 있는 칸(수량·횟수·시각·0으로 시작하지 않는 3자리)은 잇지 않는다.
await attempt("천 단위 쉼표", async () => {
  const view = (text) => { const r = parseImport(text); return r.rows.length ? r.rows.map((row) => [row.amount, row.type, row.memo, row.payment_method]) : r.rejected.map((item) => item.reason_code); };
  const fixed = [
    ["2026-07-15,5,000원,커피", [[5000, "expense", "커피", ""]], "‘5,000원’"],
    ["2026-07-15,5,000,커피", [[5000, "expense", "커피", ""]], "‘원’ 없는 ‘5,000’"],
    ["2026-07-15,12,000원,점심,신한카드", [[12000, "expense", "점심", "신한카드"]], "결제수단 칸이 뒤에 있는 ‘12,000원’"],
    ["2026-07-15,1,000,000원,월세", [[1000000, "expense", "월세", ""]], "쉼표 두 개 ‘1,000,000원’"],
    ["2026-07-25,3,000,000,월급", [[3000000, "income", "월급", ""]], "수입 ‘3,000,000’"],
    ["2026-07-15,1,050,000원,가전", [[1050000, "expense", "가전", ""]], "‘1,050,000원’(예전에는 50·1 후보로 제외)"],
    ["2026-07-15,₩5,000,커피", [[5000, "expense", "커피", ""]], "‘₩5,000’"],
    ["7월 15일,5,000원,커피", [[5000, "expense", "커피", ""]], "‘7월 15일’ 날짜 칸"],
    ["커피,5,000원,카드", [[5000, "expense", "커피", "카드"]], "날짜 칸이 없는 줄"],
    ["2026-07-15,12:30,5,000원,커피", [[5000, "expense", "커피", ""]], "시각 칸이 앞에 있는 줄(시각은 잇지 않는다)"],
  ];
  for (const [text, expected, label] of fixed) deepEq(view(text), expected, `천 단위 쉼표: ${label} 는 한 금액이다 ${JSON.stringify(text)}`);
  const refund = firstRow("2026-07-15,-5,000원,환불");
  deepEq(refund && [refund.amount, refund.type, refund.category, refund._import_needs_confirmation], [5000, "income", "환급", true], "천 단위 쉼표: 음수 ‘-5,000원’ 은 5,000원 환급(확인 필요)이다(5원이 아니다)");
  // 잘못 잇지 않는지 보는 목록(오탐 검토): 예전과 같이 금액 후보가 여럿이라 확인 필요로 빠지거나 예전 결과 그대로여야 한다.
  const review = [
    ["2026-07-15,3,500,커피", "따로 쓴 작은 수 ‘3’ 뒤 3자리 금액 ‘500’"], ["2026-07-15,2,500원,커피", "따로 쓴 작은 수 뒤 ‘500원’"],
    ["2026-07-15,1,000,500,커피", "‘1,000’ 뒤 따로 쓴 ‘500’"], ["2026-07-15,1,500,000원,월세", "앞 칸 ‘1’ 이 수량일 수 있는 ‘1,500,000원’"],
    ["2026-07-15,커피,2,4500", "수량 칸 뒤 금액"], ["2026-07-15,커피,2,4,500원", "수량 칸 뒤 나뉜 ‘4,500원’"], ["2026-07-15,커피,2,5,000원", "수량 칸 뒤 이은 ‘5,000원’"],
    ["2026-07-15,5,000원,커피,3", "금액 뒤 횟수 칸"], ["2026-07-15,9,30,커피,4500", "시·분 칸"], ["2026-07-15,10,05,커피,4500", "0으로 시작하는 두 자리 분 칸"],
    ["2026-07-15,010,1234,5678,통신", "0으로 시작하는 전화번호 칸"], ["2026-09-01,스타벅스 강남점,1,200", "V77 표본의 ‘1,200’"],
  ];
  for (const [text, label] of review) deepEq(view(text), ["ambiguous_amount"], `천 단위 쉼표 오탐 검토: ${label} 는 잇지 않고 예전처럼 금액 후보가 여럿이라 뺀다 ${JSON.stringify(text)}`);
  // 이 수정과 무관해 예전 금액 그대로인 줄(메모는 U-11 이 바꾸므로 금액·구분만 본다).
  const amountOnly = (text) => parseImport(text).rows.map((row) => [row.amount, row.type]);
  deepEq(amountOnly("2026-07-15,\"5,000\",커피"), [[5000, "expense"]], "천 단위 쉼표: 따옴표로 감싼 ‘5,000’ 은 예전 그대로다");
  deepEq(amountOnly("2026-07-15,4500,커피"), [[4500, "expense"]], "천 단위 쉼표: 쉼표 없는 금액은 예전 그대로다");
  deepEq(amountOnly("날짜,금액,내용\n2026-07-15,5,000원,커피"), [[5000, "expense"]], "천 단위 쉼표: 제목 있는 표는 예전처럼 열 맞춤이 금액 칸을 잇는다(이 수정과 무관)");
});
await attempt("천 단위 쉼표 미리 보기", () => fixture(async (fx) => {
  await uuidFixture(fx);
  const preview = await importPreview(fx, "2026-07-15,5,000원,천단위 커피\n2026-07-16,3,500,천단위 확인");
  deepEq(preview.ready.map((entry) => [entry.row?.amount, entry.row?.memo]), [[5000, "천단위 커피"]], "천 단위 쉼표 미리 보기: 저장 후보는 5,000원 한 건이다(5원이 아니다)");
  ok(/금액 후보가 여러 개라 확정하지 못함/.test(preview.html), "천 단위 쉼표 미리 보기: 잇지 않은 ‘3,500’ 행은 예전처럼 제외 이유와 함께 보인다");
}));

// ── 새 발견: 긴 머리글 속 별칭 ─────────────────────────────────────────────────────
// 별칭이 더 긴 머리글 속에 들어 있기만 하면 그 별칭으로 읽어, 머리글이 다른 것을 뜻해도 금액·구분·지출자 열이 됐다.
//  · 금액 별칭 + 사람·곳 끝말(‘입금자명’·‘출금인’·‘지출처’·‘지급처’·‘Depositor’)이 수입·지출 금액 열이 되어 이름(‘홍길동’)이 금액으로 읽혀
//    그 행이 ‘금액 형식을 해석하지 못함’으로 빠졌다(입금 목록은 모든 행, 통장 표는 입금자 열이 입금액 열 앞이면 입금 행).
//  · 카드 종류 머리글(‘카드구분’·‘카드종류’·‘Card Type’)이 수입·지출 구분 열이 되어 행마다 ‘구분 ‘신용’을 직접 해석하지 못해’ 경고가 붙고
//    영문 ‘Credit’(신용카드)은 수입으로 저장됐다.
//  · 따로 쓴 ‘ID’가 든 머리글(‘user_id’·‘Card ID’·‘Category ID’)이 지출자·결제수단·분류 열이 되어 식별값(‘c_3’)이 분류로 저장됐고, 낱말 속 글자
//    ‘id’(‘Paid’·‘Valid’)로는 기록ID(제외 열)가 됐다.
// 이제 앞의 셋은 제외 열(열 연결 화면에서 바꿀 수 있다)이고 낱말 속 ‘id’ 는 기록ID 로 읽지 않는다(읽지 않는 열). 그 밖의 머리글은 예전 그대로다.
await attempt("머리글 속 별칭 표", async () => {
  // 1) 바뀐 머리글
  const cardKind = ["카드종류", "카드 종류", "카드구분", "카드 구분", "카드유형", "카드종류(신용/체크)", "카드 구분[본인/가족]", "이용카드구분", "결제카드종류", "사용카드유형", "Card Type", "CARD TYPE", "card_type"];
  for (const header of cardKind) eq(canonicalImportField(header), "ignore", `머리글 속 별칭: 카드 종류 머리글 ‘${header}’ 는 수입·지출 구분이 아니라 제외 열이다`);
  const personPlace = ["입금자", "입금자명", "입금자 이름", "입금자성명", "입금인", "입금인명", "출금자", "출금인", "출금인명", "지급자", "지급인", "지급처", "지출처", "지출처명", "입금처", "출금처", "수입처", "Depositor", "Depositor Name", "Depositors", "Creditor", "Debitor", "Withdrawer"];
  for (const header of personPlace) eq(canonicalImportField(header), "ignore", `머리글 속 별칭: 사람·곳 머리글 ‘${header}’ 는 금액이 아니라 제외 열이다`);
  const idWord = ["user_id", "UserId", "userID", "User ID", "Member ID", "Card ID", "Category ID", "Payee ID", "사용자ID"];
  for (const header of idWord) eq(canonicalImportField(header), "ignore", `머리글 속 별칭: 따로 쓴 ‘ID’ 머리글 ‘${header}’ 는 식별값이라 제외 열이다(지출자·결제수단·분류·내용이 아니다)`);
  for (const header of ["Paid", "Unpaid", "Prepaid", "Paid By", "Paid At", "Valid", "Invalid"]) eq(canonicalImportField(header), "", `머리글 속 별칭: 낱말 속 글자 ‘id’ 로 ‘${header}’ 를 기록ID(제외 열)로 읽지 않는다(읽지 않는 열)`);
  // 2) 오탐 검토(바뀌면 안 되는 머리글): 금액 별칭 뒤가 사람·곳 끝말이 아닌 머리글(‘입금자동이체금액’, 괄호를 떼면 ‘수입원’이 되는 ‘수입(원)’),
  //    카드 종류 말이 아닌 말이 든 구분 머리글(‘카드승인구분’은 승인·취소가 적혀 취소 문맥을 잃으면 안 된다), 이미 내용·지출자로 읽던 사람·곳 머리글,
  //    카드·결제수단 머리글, 낱말로 쓴 ‘ID’·다른 별칭이 든 ‘Paid’ 머리글은 예전 판정 그대로다.
  const kept = {
    입금자동이체금액: "income", 수입원: "income", "수입(원)": "income", "입금(원)": "income", "지출(원)": "expense", "출금(원)": "expense", 입금액: "income", "입금금액(원)": "income",
    "출금금액(원)": "expense", 지급액: "expense", "지급(원)": "expense", Credit: "income", Debit: "expense", "Credit Amount": "income", "Deposit Amount": "income", "Money In": "income", "Money Out": "expense",
    사용처: "memo", 거래처: "memo", 수취인: "memo", 받는분: "memo", "보낸분/받는분": "memo", "의뢰인/수취인": "memo", Payee: "memo", "Payee Name": "memo", "Payer Name": "spender", 결제자: "spender", 사용자: "spender",
    카드승인구분: "type", 결제구분: "type", 이용구분: "type", 승인구분: "type", 매출구분: "type", 구분: "type", Type: "type", "Transaction Type": "type",
    카드: "payment", 이용카드: "payment", 카드명: "payment", 카드사: "payment", 결제카드: "payment", 신용카드: "payment", 체크카드: "payment", Card: "payment", "Card Name": "payment", "Card Brand": "payment",
    카드결제금액: "expense", 카드이용금액: "amount", "Card Amount": "amount", 카드번호: "ignore",
    "Transaction ID": "ignore", "Record ID": "ignore", recordId: "ignore", "Order ID": "ignore", "Tx ID": "ignore", id: "ignore", ID: "ignore", 기록ID: "ignore", 거래ID: "ignore", 승인번호: "ignore",
    "Paid Amount": "amount", "Amount Paid": "amount", "Paid Date": "date",
  };
  for (const [header, field] of Object.entries(kept)) eq(canonicalImportField(header), field, `머리글 속 별칭 오탐 검토: ‘${header}’ 의 판정은 예전과 같다(${field})`);
});
await attempt("머리글 속 별칭 행", async () => {
  // 1) 사람·곳 열이 있는 표·키 줄: 금액 오류 0건으로 모든 행을 읽는다.
  const view = (text) => { const result = parseImport(text); return { rows: result.rows.map((row) => [row.type, row.amount, row.memo]), rejected: result.rejected.map((item) => item.reason_code) }; };
  const people = [
    ["입금일시,입금자명,입금액,메모\n2026-07-15 10:00,홍길동,50000,회비\n2026-07-16 11:00,김철수,30000,회비", [["income", 50000, "회비"], ["income", 30000, "회비"]], "입금 목록(입금자명)"],
    ["거래일시,적요,입금자,출금액,입금액,잔액\n2026-07-15 10:00,이체,홍길동,,50000,150000\n2026-07-16 11:00,카드대금,,30000,,120000", [["income", 50000, "이체"], ["expense", 30000, "카드대금"]], "통장 표(입금자 열이 입금액 열 앞)"],
    ["거래일자,출금인,출금액,내용\n2026.07.15,홍길동,4500,커피", [["expense", 4500, "커피"]], "통장 표(출금인)"],
    ["날짜,지출처,금액,메모\n2026-07-15,스타벅스,5000,라떼", [["expense", 5000, "라떼"]], "지출처 열"],
    ["날짜,지급처,지급액,적요\n2026-07-15,관리사무소,230000,관리비", [["expense", 230000, "관리비"]], "지급처 열"],
    ["Date,Depositor,Credit,Debit,Description\n2026-07-15,John,50000,,Allowance\n2026-07-16,,,4500,Coffee", [["income", 50000, "Allowance"], ["expense", 4500, "Coffee"]], "영문 Depositor 열"],
    ["날짜: 2026-07-15 | 입금자명: 홍길동 | 입금: 50000 | 내용: 용돈", [["income", 50000, "용돈"]], "키 줄 ‘입금자명: 홍길동’"],
  ];
  for (const [text, rows, label] of people) deepEq(view(text), { rows, rejected: [] }, `머리글 속 별칭 행: ${label} 은 금액 오류 0건으로 모든 행을 읽는다`);
  const mapped = parseImport("입금일시,입금자명,입금액,메모\n2026-07-15 10:00,홍길동,50000,회비", { mappingMetadata: true });
  deepEq(mapped.mappings?.map((item) => `${item.source}→${item.field}`), ["입금일시→date", "입금자명→ignore", "입금액→income", "메모→memo"], "머리글 속 별칭 행: 열 연결에 ‘입금자명’ 은 ‘제외 열’로 보인다(열 연결 화면에서 바꿀 수 있다)");
  // 2) 카드 종류 열: 영문 ‘Credit’(신용카드)이 수입이 되지 않고, 카드 종류 값(신용·체크·본인·가족)으로 행마다 경고가 붙지 않는다.
  const cardType = parseImport("Date,Amount,Description,Card Type\n2026-07-15,5000,Coffee,Credit\n2026-07-16,4500,Tea,Debit");
  deepEq(cardType.rows.map((row) => [row.type, row.amount]), [["expense", 5000], ["expense", 4500]], "머리글 속 별칭 행: ‘Card Type’ 이 ‘Credit’ 인 행은 지출이다(신용카드 결제가 수입으로 저장되지 않는다)");
  const kinds = [
    ["날짜,금액,내용,카드구분\n2026-07-15,5000,커피,신용\n2026-07-16,4500,차,체크", 2, "‘카드구분’(신용·체크)"],
    ["승인일자,가맹점명,금액,카드구분\n2026.07.15,스타벅스,4500,본인\n2026.07.16,이마트,32000,가족", 2, "카드 명세서 ‘카드구분’(본인·가족)"],
    ["이용일자,카드종류(신용/체크),이용가맹점,이용금액\n2026.07.15,신용,스타벅스,4500", 1, "‘카드종류(신용/체크)’"],
  ];
  for (const [text, count, label] of kinds) {
    const result = parseImport(text);
    deepEq(result.rows.map((row) => [row.type, row._import_warnings]), Array.from({ length: count }, () => ["expense", []]), `머리글 속 별칭 행: ${label} 열이 있는 표는 지출이고 행마다 ‘구분을 직접 해석하지 못해’ 경고가 붙지 않는다`);
  }
  // 3) 따로 쓴 ‘ID’ 열: 식별값이 분류·결제수단으로 저장되지 않는다.
  const ids = parseImport("Date,Amount,Description,Category ID,Card ID\n2026-07-15,5000,Coffee,c_3,card_9");
  deepEq(ids.rows.map((row) => [row.amount, row.category, row.payment_method]), [[5000, "기타지출", ""]], "머리글 속 별칭 행: ‘Category ID’·‘Card ID’ 의 식별값(c_3·card_9)이 분류·결제수단으로 저장되지 않는다");
});
await attempt("머리글 속 별칭 미리 보기", () => fixture(async (fx) => {
  await uuidFixture(fx);
  const preview = await importPreview(fx, "입금일시,입금자명,입금액,메모\n2026-07-15 10:00,홍길동,50000,별칭 회비\n2026-07-16 11:00,김철수,30000,별칭 회비");
  eq(preview.status, 200, "머리글 속 별칭 미리 보기: 화면이 열린다");
  deepEq(preview.ready.map((entry) => [entry.row?.type, entry.row?.amount, entry.row?.memo]), [["income", 50000, "별칭 회비"], ["income", 30000, "별칭 회비"]], "머리글 속 별칭 미리 보기: 두 입금 행이 모두 저장 후보다(입금자 이름이 금액으로 읽혀 빠지지 않는다)");
  ok(preview.html.includes("입금자명 → <b>제외 열</b>"), "머리글 속 별칭 미리 보기: 인식 기준에 ‘입금자명 → 제외 열’로 보인다");
  ok(!/금액 형식을 해석하지 못함/.test(preview.html), "머리글 속 별칭 미리 보기: ‘금액 형식을 해석하지 못함’ 으로 빠진 행이 없다");
}));

// ── 새 발견: 영문 ‘Credit Card’·‘Debit Card’ 머리글 ─────────────────────────────────────
// 수입·지출 금액 별칭 ‘credit’·‘debit’ 이 든 ‘Credit Card’·‘Debit Card’ 가 수입·지출 금액 열이 되어 카드 이름(‘Visa 1234’)이 금액으로 읽혀 모든 행이
// ‘금액 형식을 해석하지 못함’으로 빠졌다(카드로 낸 금액이 적힌 표라면 ‘Credit Card’ 금액은 수입으로 읽혔다). 이제 ‘신용카드’·‘체크카드’ 머리글처럼
// 결제수단이다. credit·debit 바로 뒤가 ‘card’ 하나뿐일 때만이고, 한글 금액 별칭 뒤의 ‘카드’(‘지출(카드)’ = 카드로 낸 금액)는 예전 그대로 금액이다.
await attempt("Credit Card 머리글", async () => {
  for (const header of ["Credit Card", "Debit Card", "credit card", "CREDIT CARD", "Credit Cards", "Debit_Card"]) eq(canonicalImportField(header), "payment", `Credit Card 머리글: ‘${header}’ 는 금액이 아니라 결제수단이다(‘신용카드’·‘체크카드’ 머리글과 같다)`);
  // 오탐 검토(바뀌면 안 되는 머리글): 통장 표의 Credit·Debit 금액 열, credit·debit 뒤에 다른 말이 든 머리글, 한글 금액 별칭 뒤의 ‘카드’.
  const kept = {
    Credit: "income", Debit: "expense", "Credit Amount": "income", "Debit/Credit": "type", "Credit Card Number": "ignore", "Credit Card Payment": "payment",
    신용카드: "payment", 체크카드: "payment", "지출(카드)": "expense", "결제금액(카드)": "expense", "금액(카드)": "amount", "이용금액(카드)": "amount",
  };
  for (const [header, field] of Object.entries(kept)) eq(canonicalImportField(header), field, `Credit Card 머리글 오탐 검토: ‘${header}’ 의 판정은 예전과 같다(${field})`);
  const view = (text) => { const result = parseImport(text); return { rows: result.rows.map((row) => [row.type, row.amount, row.memo, row.payment_method]), rejected: result.rejected.map((item) => item.reason_code) }; };
  deepEq(view("Date,Amount,Description,Credit Card\n2026-07-15,5000,Coffee,Visa 1234"), { rows: [["expense", 5000, "Coffee", "Visa 1234"]], rejected: [] }, "Credit Card 머리글: ‘Credit Card’ 열이 있는 표가 금액 오류 없이 읽히고 카드 이름이 결제수단이다");
  deepEq(view("Date,Amount,Description,Debit Card\n2026-07-15,4500,Tea,Shinhan Check"), { rows: [["expense", 4500, "Tea", "Shinhan Check"]], rejected: [] }, "Credit Card 머리글: ‘Debit Card’ 열이 있는 표가 금액 오류 없이 읽히고 카드 이름이 결제수단이다");
  deepEq(view("날짜: 2026-07-15 | 금액: 5000 | 내용: 커피 | Credit Card: Visa 1234"), { rows: [["expense", 5000, "커피", "Visa 1234"]], rejected: [] }, "Credit Card 머리글: 키 줄 ‘Credit Card: Visa 1234’ 도 결제수단이다(금액 오류가 아니다)");
  deepEq(view("Transaction Date,Description,Debit,Credit\n2026-07-15,Coffee,4500,\n2026-07-16,Salary,,3000000"), { rows: [["expense", 4500, "Coffee", ""], ["income", 3000000, "Salary", ""]], rejected: [] }, "Credit Card 머리글 오탐 검토: 통장 표의 Debit·Credit 금액 열은 예전처럼 지출·수입이다");
});

// ── 새 발견: 금액 별칭 + 날짜 끝말 머리글(‘지출일’·‘입금일’) ─────────────────────────────
// 금액 별칭(‘지출’·‘입금’·‘지급’) 뒤에 ‘일’이 붙은 날짜 머리글(‘지출일’·‘입금일’·‘수입일’·‘출금일’·‘지급일’·‘입금처리일’)이 수입·지출 금액 열이 되어
// 날짜(‘2026-07-15’)가 금액으로 읽혔다. ‘지출일,내용,금액’·‘입금일,입금자명,입금액,메모’ 표는 모든 행이 ‘금액 형식을 해석하지 못함’으로 빠졌다.
// 이제 금액 별칭 바로 뒤가 한글 네 자 이하 + ‘일’(‘일’·‘처리일’·‘예정일’)이면 날짜 열이다. ‘…요일’과 괄호 속 ‘(일)’(단위·주기)은 아니고,
// ‘지출일자’·‘입금일시’는 예전처럼 날짜 별칭(일자·일시)으로 읽는다.
await attempt("날짜 끝말 머리글 표", async () => {
  const changed = ["지출일", "수입일", "입금일", "출금일", "지급일", "입금처리일", "출금처리일", "입금예정일", "출금예정일", "지급예정일", "지출예정일", "지출결의일", "입금확인일", "입금완료일", "자동이체출금일", "지출 일", "입금 처리일"];
  for (const header of changed) eq(canonicalImportField(header), "date", `날짜 끝말 머리글: ‘${header}’ 는 금액이 아니라 날짜다`);
  // 오탐 검토(바뀌면 안 되는 머리글): 날짜 별칭이 든 머리글, 금액 머리글, ‘일’로 끝나지 않는 꼬리, 괄호 속 ‘(일)’ 단위, 금액 별칭이 없는 ‘…일’ 머리글.
  const kept = {
    지출일자: "date", 입금일자: "date", 입금일시: "date", 출금일시: "date", 수입일자: "date", 지급일자: "date", 거래일: "date", 거래일자: "date", 결제일: "date", 이용일: "date", 승인일: "date", 사용일: "date", 작성일: "date",
    지출: "expense", 수입: "income", 입금: "income", 출금: "expense", 지급: "expense", 입금액: "income", 출금액: "expense", 지급액: "expense", 지출금액: "expense", 금액: "amount", 이용금액: "amount",
    "입금(원)": "income", 수입원: "income", 입금자동이체금액: "income", "금액(일)": "amount", "지출(일)": "expense", "이용금액(일)": "amount", 입금일련번호: "ignore", 결제예정일: "", 요일: "",
  };
  for (const [header, field] of Object.entries(kept)) eq(canonicalImportField(header), field, `날짜 끝말 머리글 오탐 검토: ‘${header}’ 의 판정은 예전과 같다(${field || "읽지 않음"})`);
});
await attempt("날짜 끝말 머리글 행", async () => {
  const view = (text) => { const result = parseImport(text); return { rows: result.rows.map((row) => [row.transaction_date, row.type, row.amount, row.memo]), rejected: result.rejected.map((item) => item.reason_code) }; };
  const tables = [
    ["지출일,내용,금액\n2026-07-15,커피,4500\n2026-07-16,점심,9000", [["2026-07-15", "expense", 4500, "커피"], ["2026-07-16", "expense", 9000, "점심"]], "‘지출일,내용,금액’ 표"],
    ["입금일,입금자명,입금액,메모\n2026-07-15,홍길동,50000,회비\n2026-07-16,김철수,30000,회비", [["2026-07-15", "income", 50000, "회비"], ["2026-07-16", "income", 30000, "회비"]], "‘입금일,입금자명,입금액,메모’ 표"],
    ["입금처리일,적요,입금액\n2026.07.15,이자,1200", [["2026-07-15", "income", 1200, "이자"]], "‘입금처리일’ 표(점 날짜)"],
    ["지출일,내용,금액\n7월 15일,커피,4500\n2026.07.16,점심,9000", [["2026-07-15", "expense", 4500, "커피"], ["2026-07-16", "expense", 9000, "점심"]], "‘지출일’ 표(‘7월 15일’·점 날짜)"],
    ["거래일자,출금예정일,출금액,내용\n2026-07-15,2026-07-25,4500,커피", [["2026-07-15", "expense", 4500, "커피"]], "날짜 열이 둘인 표(예전처럼 앞 열 ‘거래일자’가 날짜)"],
    ["지출일: 2026-07-15 | 금액: 4500 | 내용: 커피", [["2026-07-15", "expense", 4500, "커피"]], "키 줄 ‘지출일: 2026-07-15’"],
    ["입금일: 2026-07-15 | 입금자명: 홍길동 | 입금액: 50000 | 메모: 회비", [["2026-07-15", "income", 50000, "회비"]], "키 줄 ‘입금일: … | 입금자명: …’"],
  ];
  for (const [text, rows, label] of tables) deepEq(view(text), { rows, rejected: [] }, `날짜 끝말 머리글 행: ${label} 은 금액 오류 0건이고 날짜를 바르게 읽는다`);
  const mapped = parseImport("지출일,내용,금액\n2026-07-15,커피,4500", { mappingMetadata: true });
  deepEq(mapped.mappings?.map((item) => `${item.source}→${item.field}`), ["지출일→date", "내용→memo", "금액→amount"], "날짜 끝말 머리글 행: 열 연결에 ‘지출일’ 은 ‘날짜’로 보인다(열 연결 화면에서 바꿀 수 있다)");
  deepEq(view("날짜,금액(일),내용\n2026-07-15,4500,커피"), { rows: [["2026-07-15", "expense", 4500, "커피"]], rejected: [] }, "날짜 끝말 머리글 오탐 검토: 괄호 속 ‘(일)’ 단위가 붙은 ‘금액(일)’ 열은 예전처럼 금액이다");
});
await attempt("날짜 끝말 머리글 미리 보기", () => fixture(async (fx) => {
  await uuidFixture(fx);
  const preview = await importPreview(fx, "지출일,내용,금액\n2026-07-15,날짜끝말 커피,4500\n2026-07-16,날짜끝말 점심,9000");
  eq(preview.status, 200, "날짜 끝말 머리글 미리 보기: 화면이 열린다");
  deepEq(preview.ready.map((entry) => [entry.row?.transaction_date, entry.row?.amount, entry.row?.memo]), [["2026-07-15", 4500, "날짜끝말 커피"], ["2026-07-16", 9000, "날짜끝말 점심"]], "날짜 끝말 머리글 미리 보기: 두 행이 모두 저장 후보이고 날짜를 ‘지출일’ 열에서 읽는다");
  ok(preview.html.includes("지출일 → <b>날짜</b>"), "날짜 끝말 머리글 미리 보기: 인식 기준에 ‘지출일 → 날짜’로 보인다");
  ok(!/금액 형식을 해석하지 못함/.test(preview.html), "날짜 끝말 머리글 미리 보기: ‘금액 형식을 해석하지 못함’ 으로 빠진 행이 없다");
}));

if (SOFT && failures.length) {
  console.log(`V22981_SOFT: ${failures.length}개 검사 실패 (전체 ${checks}개)`);
  for (const failure of failures) console.log(` - ${failure}`);
  process.exitCode = 1;
} else {
  t.done();
}
