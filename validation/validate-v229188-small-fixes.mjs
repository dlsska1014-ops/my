// V22.9.188 작은 고침 다섯: A ‘예산 10만원 올려줘’ 가 예산을 10만 원으로 덮지 않는다 / B ‘저녁 80000원 4명 정산’ 의 답에 한 사람 몫 한 줄 / C 카카오 로그인이 차례로 기다리는 걸음 수와 그대로인 답
// D 관리 화면에서 내보낸 사람의 별명이 남지 않는다 / E 금액이 든 고치기·지우기의 늦은 답. 오프라인(픽스처 + app.fetch)이고 예문은 지어낸 것이다.
import { app, BASE, failure, fixture, intercept, page, post, putSetting, settingValue, withClock } from "./lib-audit-v22934.mjs";
import { difference, followTestClock, resetIsolate, say, snapshot, suite } from "./lib-save-guard-v229181.mjs";
import { openSkill, quietly } from "./lib-talk-table-v229186.mjs";
import { kakaoSplitShareLineV229188 } from "../src/modules/kakao/split-share-v229188.js";
followTestClock();

const DAY = "2026-12-26";
const { check, assert, show, finish } = suite("V22.9.188 작은 고침 검사 통과");
const eq = (got, want, name) => check(() => assert(JSON.stringify(got) === JSON.stringify(want), `${show(got)} (바람 ${show(want)})`), name);
const ok = (value, name, more = "") => check(() => assert(!!value, `${more}`), name);
const scene = (task, { room = true, env = {} } = {}) => withClock(DAY, () => fixture((fx) => quietly(async () => {
  resetIsolate(); openSkill(fx); Object.assign(fx.env, env);
  try { await task(fx, (text, more = {}) => say(fx, text, { room, ...more })); } finally { resetIsolate(); }
})));
const book = (fx) => String(fx.db.transactions.at(-1).household_id);
const plan = (fx) => fx.db.accountbook_budgets.filter((row) => String(row.household_id) === book(fx)).map((row) => `${row.month}|${row.category}|${Number(row.amount)}`).sort();
const body = (reply) => reply.text.replaceAll("@말해가계부 ", "").replace(/\n+단톡방에서는 말 앞에 [^\n]*$/, "");

// ── A 예산 올려줘·줄여줘 ──
const NOT_YET = "아직 바꾸지 않았어요.";
for (const [way, room] of [["1:1", false], ["단톡방", true]]) {
  await scene(async (fx, tell) => {
    await tell("생수 910원"); await tell("예산 50만원");
    // 전체 예산만 있는 달
    for (const [text, next] of [["예산 10만원 올려줘", 600000], ["예산 10만원 줄여줘", 400000], ["예산을 10만원 올려주세요", 600000], ["예산 10만원만 줄여줘", 400000], ["예산 10만원 더 올려줘", 600000], ["예산 10만원 늘려줘", 600000], ["예산 10만원 낮춰줘", 400000], ["예산 10만원 깎아줘", 400000], ["예산설정 10만원 올려줘", 600000], ["전체 예산 10만원 올려줘", 600000], ["이번 달 예산 10만원 내려줘", 400000]]) {
      const before = snapshot(fx), reply = await tell(text);
      ok(difference(before, snapshot(fx)).untouched, `A ${way} ‘${text}’ 아무것도 바꾸지 않는다`);
      eq(body(reply), `지금 2026-12 전체 월 예산은 500,000원이에요. ${NOT_YET}\n${next.toLocaleString("en-US")}원으로 정하려면 이렇게 보내 주세요(예: 예산 ${next}원).`, `A ${way} ‘${text}’ 답`);
      eq([reply.nlu, reply.buttons.map((b) => [b.label, b.say || b.label])], ["clarify", [[`예산 ${next}원`, `예산 ${next}원`]]], `A ${way} ‘${text}’ 단추와 관제 결과`);
    }
    const pressed = await tell("예산 600000원"); ok(pressed.text.includes("설정 금액: 600,000원"), `A ${way} 단추를 누르면 정해진다`, pressed.text); eq(plan(fx), ["2026-12|__total|600000"], `A ${way} 단추 뒤 예산`);
    // 금액을 정해서 말하면 예전처럼 정한다
    for (const [text, amount] of [["예산 70만원으로 올려줘", 700000], ["예산 65만원으로 줄여줘", 650000], ["예산 60만원으로 해줘", 600000], ["예산 55만원 해줘", 550000]]) { await tell(text); eq(plan(fx), [`2026-12|__total|${amount}`], `A ${way} ‘${text}’ 는 그 금액으로 정한다`); }
    // 줄이면 0 아래가 되거나 예산이 없는 달·분류
    eq(body(await tell("예산 60만원 줄여줘")), `지금 2026-12 전체 월 예산은 550,000원이에요. ${NOT_YET}\n정할 금액을 보내 주세요(예: 예산 60만원).`, `A ${way} 0원 아래로는 권하지 않는다`);
    eq(body(await tell("다음달 예산 10만원 줄여줘")), "2027-01 전체 월 예산이 아직 없어요. 바꾸지 않았어요.\n정할 금액을 보내 주세요(예: 예산 60만원).", `A ${way} 예산이 없는 달`);
    eq(body(await tell("식비 예산 5만원 줄여줘")), "2026-12 식비 예산이 아직 없어요. 바꾸지 않았어요.\n정할 금액을 보내 주세요(예: 식비 예산 60만원).", `A ${way} 예산이 없는 분류`);
    eq(plan(fx), ["2026-12|__total|550000"], `A ${way} 되물은 말들 뒤에도 예산 그대로`);
    // 예산이 없는데 올리거나 더하는 말이면 어느 뜻이든 같은 금액이라 예전처럼 정한다
    for (const [text, line] of [["3월 예산 20만원 추가해줘", "|__total|200000"], ["교통 예산 5만원 올려줘", "2026-12|교통|50000"]]) { await tell(text); ok(plan(fx).some((row) => row.endsWith(line)), `A ${way} ‘${text}’ 없던 예산은 그 금액으로 정한다`, plan(fx).join(" ")); }
    fx.db.accountbook_budgets.splice(0, fx.db.accountbook_budgets.length, ...fx.db.accountbook_budgets.filter((row) => !(row.category === "교통" || Number(row.amount) === 200000)));
    // 분류 예산·다음 달 예산
    await tell("식비 예산 30만원"); await tell("다음달 식비 예산 20만원");
    const food = await tell("식비 예산 5만원 올려줘");
    eq([body(food), food.buttons[0].label], [`지금 2026-12 식비 예산은 300,000원이에요. ${NOT_YET}\n350,000원으로 정하려면 이렇게 보내 주세요(예: 식비 예산 350000원).`, "식비 예산 350000원"], `A ${way} 분류 예산`);
    const later = await tell("다음달 식비 예산 5만원 줄여줘");
    eq(body(later), `지금 2027-01 식비 예산은 200,000원이에요. ${NOT_YET}\n150,000원으로 정하려면 이렇게 보내 주세요(예: 다음달 식비 예산 150000원).`, `A ${way} 다음 달 분류 예산`);
    ok(later.buttons.every((b) => b.label.length <= 14), `A ${way} 단추 이름 14자 안`);
    await tell("다음달 식비 예산 150000원"); ok(plan(fx).includes("2027-01|식비|150000"), `A ${way} 권한 말을 그대로 보내면 그 달에 정해진다`, plan(fx).join(" "));
    // 분류별 예산이 있는 달의 전체 예산: 합계를 알리고 분류를 묻는다
    eq(body(await tell("예산 10만원 올려줘")), "2026-12 예산은 분류별 예산을 더한 300,000원이에요. 바꾸지 않았어요.\n바꿀 분류와 금액을 보내 주세요(예: 식비 예산 60만원).", `A ${way} 분류별 예산이 있는 달`);
    // 읽지 못하면 지어내지 않는다
    const broken = await tell("식비 예산 5만원 올려줘", { hook: ({ url, method }) => method === "GET" && /accountbook_budgets/.test(url.pathname) ? failure() : null });
    eq(body(broken), "지금은 예산을 읽지 못해서 바꾸지 않았어요.\n정할 금액을 보내 주세요(예: 식비 예산 60만원).", `A ${way} 예산을 읽지 못함`);
    // 정했다는 말·묻는 말·지출은 예전 그대로
    const kept = plan(fx); for (const text of ["예산 10만원 잡음", "예산이 10만원이야?", "예산 10만원으로 할까"]) await tell(text); eq(plan(fx), kept, `A ${way} 알리는 말·묻는 말은 예산을 바꾸지 않는다`);
  }, { room });
}
// 권한: 소유자·관리자가 아니면 예전 글
await scene(async (fx, tell) => { await tell("생수 910원"); await tell("예산 50만원"); fx.db.household_members.filter((row) => String(row.household_id) === book(fx)).forEach((row) => { row.role = "member"; }); const reply = await tell("예산 10만원 올려줘"); ok(reply.text.startsWith("예산은 가계부 소유자 또는 관리자만"), "A 구성원은 예전처럼 막는다", reply.text); eq(plan(fx), ["2026-12|__total|500000"], "A 구성원의 말 뒤 예산 그대로"); });

// ── B 한 사람 몫 한 줄 ──
for (const [text, amount, want] of [["저녁 80000원 4명 정산", 80000, "4명이 나누면 한 사람 20,000원이에요."], ["저녁 8만원 4인 정산", 80000, "4명이 나누면 한 사람 20,000원이에요."], ["회식 100000원 3명 정산", 100000, "3명이 나누면 한 사람 약 33,333원이에요."], ["저녁 80000원 네명 정산", 80000, "4명이 나누면 한 사람 20,000원이에요."], ["저녁 80000원 둘이서 정산", 80000, "2명이 나누면 한 사람 40,000원이에요."], ["저녁 80000원 4명이서 나눠줘", 80000, "4명이 나누면 한 사람 20,000원이에요."], ["저녁 80000원 30명 정산", 80000, "30명이 나누면 한 사람 약 2,667원이에요."], ["저녁 80000원 4명정산", 80000, "4명이 나누면 한 사람 20,000원이에요."],
  ["저녁 80000원 4명", 80000, ""], ["저녁 80000원 정산", 80000, ""], ["저녁 80000원 1명 정산", 80000, ""], ["저녁 80000원 31명 정산", 80000, ""], ["저녁 80000원 어른 4명 아이 2명 정산", 80000, ""], ["저녁 20000원씩 4명 정산", 20000, ""], ["저녁 4명 정산 내 몫 20000원", 20000, ""], ["저녁 80000원 4명 정산 완료", 80000, ""], ["저녁 80000원 4명 정산금", 80000, ""], ["저녁 80000원 4명 정산함", 80000, ""], ["떡볶이 4인분 20000원 정산", 20000, ""], ["4인실 80000원 정산", 80000, ""], ["피자 30000원 3명 나눠 먹음", 30000, ""], ["껌 3원 4명 정산", 3, ""], ["저녁 4명 정산", 0, ""]]) {
  eq(kakaoSplitShareLineV229188(text, amount), want, `B 셈: ‘${text}’`);
}
for (const [way, room] of [["1:1", false], ["단톡방", true]]) await scene(async (fx, tell) => {
  await tell("생수 910원");
  const saved = async (text, line, row) => { const count = fx.db.transactions.length, reply = await tell(text); eq(fx.db.transactions.slice(count).map((item) => `${item.transaction_date} ${item.type} ${item.amount} ${item.memo}`), row ? [row] : [], `B ${way} ‘${text}’ 저장은 적은 금액 그대로`); eq(reply.text.match(/[^\n]*한 사람 [^\n]*/g), line ? [line] : null, `B ${way} ‘${text}’ 한 줄`); return reply; };
  await saved("저녁 80000원 4명 정산", "🧮 4명이 나누면 한 사람 20,000원이에요.", `${DAY} expense 80000 저녁 4명`);
  await saved("회식 100000원 3명 정산", "🧮 3명이 나누면 한 사람 약 33,333원이에요.", `${DAY} expense 100000 회식 3명`);
  await saved("어제 간식 24000원 4명 정산", "🧮 4명이 나누면 한 사람 6,000원이에요.", "2026-12-25 expense 24000 간식 4명");
  await saved("점심 48000원 정산", "", `${DAY} expense 48000 점심`); await saved("야식 48000원 4명", "", `${DAY} expense 48000 야식 4명`);
  await saved("저녁 80000원 4명 정산", "", ""); // 같은 기록을 막은 답에는 붙이지 않는다
  const ask = await saved("야식 60000원 4명 엔빵", "4명이 나누면 한 사람 15,000원이에요.", ""); ok(ask.text.startsWith("여럿이 나눠 낸 돈으로 보여서 저장하지 않았어요.\n4명이 나누면 한 사람 15,000원이에요.\n내가 낸 금액만 다시 보내 주세요."), `B ${way} 되묻는 답의 차례`, ask.text);
  await saved("야식 60000원 엔빵", "", "");
}, { room });

// ── C 카카오 로그인: 차례로 기다리는 걸음 수(앞 판 27·12)와 답·쿠키·실패의 갈래 ──
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.0", CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const json = (value) => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
// 걸음 = 바깥 요청을 붙들어 두었다가 더 나오지 않으면 한꺼번에 놓아주기를 몇 번 하는가(시각을 재지 않아 느린 컴퓨터에서도 같다).
function steps() {
  const held = []; let waves = 0, last = Date.now, timer = null; const real = performance;
  let at = real.now(); const pump = () => { timer = setTimeout(() => { if (held.length && real.now() - at > 25) { waves += 1; held.splice(0).forEach((go) => go()); at = real.now(); } pump(); }, 5); }; pump(); void last;
  const stop = intercept(async ({ forward }) => { at = real.now(); await new Promise((go) => held.push(go)); return forward(); });
  return () => { clearTimeout(timer); stop(); held.splice(0).forEach((go) => go()); return waves; };
}
async function login(name, { ua = PHONE, warm = false, hook = null, want, waves = 0 }) {
  await withClock(DAY, () => fixture((fx) => quietly(async () => {
    resetIsolate();
    Object.assign(fx.env, { KAKAO_SKILL_SECRET: "validate-v229188-login-secret", KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa", PUBLIC_BASE_URL: BASE, KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback`, KAKAO_ACCOUNT_LINK_ENABLED: "1", AB_IDENTITY_LINKS_LOOKUP: "" });
    const server = intercept(async ({ url, method, init }) => {
      if (url.href === "https://kauth.kakao.com/oauth/token") return json({ access_token: "t", token_type: "bearer" });
      if (url.href === "https://kapi.kakao.com/v2/user/me") return json({ id: 991, properties: { nickname: "가람" } });
      if (method === "POST" && url.pathname === "/rest/v1/rpc/accountbook_link_kakao_identity_v227") { const sent = JSON.parse(String(init.body || "{}")); fx.db.accountbook_user_identities.push({ provider: "kakao", provider_subject: String(sent.p_kakao_id), user_id: String(sent.p_user_id), login_name: sent.p_nickname, created_at: "2026-12-20T00:00:00Z" }); return json(true); }
      return null;
    });
    const once = async (measured) => {
      const jar = new Map(); const go = async (path) => { const reply = await app.fetch(new Request(new URL(path, BASE).href, { headers: { "user-agent": ua, accept: "text/html", "sec-fetch-mode": "navigate", cookie: [...jar].map(([key, value]) => `${key}=${value}`).join("; ") } }), fx.env, { waitUntil() {}, passThroughOnException() {} }); for (const line of reply.headers.getSetCookie()) { const pair = line.split(";")[0], cut = pair.indexOf("="); jar.set(pair.slice(0, cut), pair.slice(cut + 1)); } return reply; };
      const state = new URL((await go("/auth/kakao/start")).headers.get("location")).searchParams.get("state");
      const broken = measured && hook ? intercept(hook) : () => {}, count = measured && waves ? steps() : () => 0;
      const reply = await go(`/auth/kakao/callback?code=qa&state=${encodeURIComponent(state)}`); const walked = count(); broken();
      return { walked, seen: [reply.status, reply.headers.get("location") || "", ...["ab_user", "ab_bk", "ab_cs"].map((key) => { const value = jar.get(key); return key === "ab_user" ? (value ? "세션" : "-") : value === undefined ? "-" : value || "지움"; })] };
    };
    const stay = (reason) => { ok(false, `C ${name}: 처리되지 않은 거절`, String(reason?.message || reason)); }; process.on("unhandledRejection", stay);
    try {
      if (warm) await once(false);
      const result = await once(true); eq(result.seen, want, `C ${name}: 답·쿠키`);
      if (waves) ok(result.walked <= waves && result.walked > 3, `C ${name}: 차례로 기다린 걸음 ${waves} 안`, `${result.walked}걸음`);
      await new Promise((done) => setTimeout(done, 5));
    } finally { server(); process.off("unhandledRejection", stay); resetIsolate(); }
  })));
}
const fail = (...parts) => async ({ url, method, init }) => parts.every((part) => `${method} ${decodeURIComponent(url.pathname + url.search)} ${typeof init.body === "string" ? init.body : ""}`.includes(part)) ? failure() : null;
// 걸음 수는 가짜 저장소로 센 것이다: 앞 판 새 계정 27·있던 계정 12 안팎 → 이 판 22·8.
await login("새 계정(카카오톡 안)", { want: [303, "/app", "세션", "0", "1"], waves: 23 });
await login("있던 계정(카카오톡 안)", { warm: true, want: [303, "/my", "세션", "0", "1"], waves: 9 });
await login("있던 계정(바깥 브라우저)", { warm: true, ua: CHROME, want: [303, "/my/households?first=1#create", "세션", "0", "1"], waves: 9 });
await login("새 계정(바깥 브라우저)", { ua: CHROME, want: [303, "/my/households?first=1#create", "세션", "0", "1"] });
await login("안내 확인 기록을 남기지 못함", { hook: fail("POST /rest/v1/accountbook_settings", "consent:"), want: [303, "/app", "세션", "0", "지움"] });
await login("안내 확인 기록을 읽지 못함", { warm: true, hook: fail("GET /rest/v1/accountbook_settings", "consent:"), want: [303, "/my", "세션", "0", "지움"] });
await login("가계부 목록을 읽지 못함", { warm: true, hook: fail("GET /rest/v1/household_members"), want: [500, "", "-", "-", "-"] });
await login("잇기 제안을 읽지 못함", { warm: true, hook: fail("GET /rest/v1/accountbook_settings", "kakao_login_link_offers"), want: [303, "/my", "세션", "0", "1"] });
await login("새 계정인데 잇기 제안을 읽지 못함", { hook: fail("GET /rest/v1/accountbook_settings", "kakao_login_link_offers"), want: [303, "/my/households?first=1#create", "세션", "0", "1"] });
await login("세션 판을 읽지 못함", { warm: true, hook: fail("GET /rest/v1/accountbook_user_security"), want: [500, "", "-", "-", "-"] });
await login("로그인 비밀번호 유무를 읽지 못함(예전처럼 0)", { warm: true, hook: fail("GET /rest/v1/accountbook_user_identities", "user_id=eq."), want: [303, "/my", "세션", "0", "1"] });

// ── D 내보낸 사람의 별명 ── 관리 화면의 내보내기는 가계부 잠금 안에서 별명 지우기를 부르며 그 잠금을 다시 잡으려 해 늘 지우지 못했다.
const ALIAS = "member_aliases:house-home", aliases = (fx) => { const value = settingValue(fx, ALIAS); return Object.keys(typeof value === "string" ? JSON.parse(value) : value || {}).sort(); };
const members = (fx) => fx.db.household_members.filter((row) => row.household_id === "house-home").map((row) => row.user_id).sort();
async function kick(name, { path = "/admin/member/remove", hook = null, cookieOf = null, want }) {
  await withClock(DAY, () => fixture((fx) => quietly(async () => {
    resetIsolate(); putSetting(fx, ALIAS, JSON.stringify({ "user-bin": "가람", "user-wifi": "나래" }));
    const stop = hook ? intercept(hook) : () => {};
    try {
      const reply = await post(fx, path, { household_id: "house-home", user_id: "user-wifi", understand_history: "1" }, cookieOf ? { cookie: await fx.cookieFor(cookieOf) } : {});
      eq([reply.decoded.match(/(?:msg|err)=[^&#]*/)?.[0] || "", members(fx), aliases(fx)], want, `D ${name}: [결과, 남은 참여자, 남은 별명]`);
    } finally { stop(); resetIsolate(); }
  })));
}
await kick("소유자가 내보냄", { want: ["msg=member_removed", ["user-bin"], ["user-bin"]] });
await kick("별명을 읽지 못하면 내보내기만 된다", { hook: ({ url, method }) => method === "GET" && decodeURIComponent(url.search).includes(ALIAS) ? failure() : null, want: ["msg=member_removed", ["user-bin"], ["user-bin", "user-wifi"]] });
await kick("내보낼 권한이 없으면 별명도 그대로", { cookieOf: "user-wifi", want: ["err=member_manage_not_allowed", ["user-bin", "user-wifi"], ["user-bin", "user-wifi"]] });

// ── E 금액이 든 고치기·지우기의 늦은 답(V22.9.187 시험 방에서 찾음) ── 기록으로도 읽히는 말이라 새 기록의 확인 글(‘기록 저장 확인이 …’)이 나갔다.
const slowly = async (fx, tell, text) => {
  fx.env.KAKAO_RESPONSE_BUDGET_MS = "200"; const stop = intercept(async () => { await new Promise((done) => setTimeout(done, 150)); return null; });
  try { return await tell(text); } finally { stop(); delete fx.env.KAKAO_RESPONSE_BUDGET_MS; }
};
const CHANGE = (list) => `기록 변경 확인이 조금 늦어지고 있어요 😊\n같은 명령을 다시 보내지 말고 잠시 뒤 ‘${list}’에서 확인해 주세요. 다시 보내면 다른 기록까지 바뀔 수 있어요.`, SAVE = "기록 저장 확인이 조금 늦어지고 있어요 😊";
for (const [way, room] of [["1:1", false], ["단톡방", true]]) await scene(async (fx, tell) => {
  await tell("생수 910원"); await tell("택시 7000원");
  for (const [text, starts] of [["수정 01번 금액 8000", CHANGE("오늘기록")], ["02번 7000원 삭제", CHANGE("오늘기록")], ["방금 거 5000원으로 고쳐줘", CHANGE("최근기록")], ["우동 9000원", SAVE], ["우유 3000원, 빵 4000원", SAVE]]) {
    const reply = await slowly(fx, tell, text); eq(reply.nlu, "deferred", `E ${way} ‘${text}’ 는 늦은 답`); ok(body(reply).startsWith(starts), `E ${way} ‘${text}’ 의 늦은 답`, reply.text);
  }
}, { room });
finish();
