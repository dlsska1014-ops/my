// V22.9.180 예산 명령 결함 고침 — ‘예산’ 바로 뒤에 정하는 말(설정·저장·등록·변경·수정)을 붙여 쓴 예산 명령이 지출로 저장되던 결함.
//  · 단톡방 ‘@말해가계부 예산설정 50만원’·‘식비 예산설정 30만원’·‘예산변경 40만원’ 이 방 기록 길(tryKakaoGroupFirstRecord)에서 그 금액의 기타지출로 저장됐다
//    (1:1 은 예산 처리기가 먼저 받아 예산이 됐다). ‘예산설정 식비 30만원’(정하는 말이 앞, 분류가 뒤)은 1:1·단톡방 모두 지출이 됐다.
//  · 이제 붙여 쓴 꼴은 띄어 쓴 꼴(‘예산 설정 50만원’·‘예산 설정 식비 30만원’ — 앞 판부터 예산)과 같이 읽는다(household-budget-commands.js
//    KAKAO_BUDGET_GLUED_VERB_V229180). 예산 처리기가 예산 설정으로 받는 말은 첫 기록·방 기록 길로 보내지 않는다(request-guards.js isKakaoFirstRecordInput).
//  · 좁게: 정하는 말 뒤에 다른 글자가 붙은 낱말(‘예산설정회의 …’)·‘예산안 …’·‘저예산 …’ 은 예전처럼 기록이다. 금액 읽기는 그대로다.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-16 12:00 KST. 바탕 코드(V22.9.179)에서는 장면 단언 대부분이 실패한다.
import { app, BASE, counter, fixture, intercept, putSetting, withClock } from "./lib-audit-v22934.mjs";
import { hasKakaoBudgetWordV229167, parseDirectBudgetSetCommand } from "../src/modules/kakao/household-budget-commands.js";
import { isKakaoFirstRecordInput } from "../src/modules/kakao/request-guards.js";
import { parseMultipleTransactions } from "../src/modules/nlu/transaction-parser.js";
import { readFileSync } from "node:fs";

const { ok, done } = counter("V22.9.180 예산 명령 결함 고침(붙여 쓴 ‘예산설정’·‘예산변경’ 꼴 — 단톡방·1:1 의 예산 설정, 기록으로 저장하지 않음, 좁은 꼴은 예전처럼 기록) 검사 통과");
const failures = [];
const check = (fn, label) => { try { fn(); ok(true, label); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 600)}`); } };
const assert = (value, message) => { if (!value) throw new Error(message); };
const show = (value) => JSON.stringify(value).slice(0, 400);

const SECRET = "validate-v229180-budget-set-secret";
const DAY = "2026-12-16";
const MONTH = "2026-12";
const BOT = "@말해가계부";
const HOME_USER = "kakao_login:2265"; // 픽스처의 1:1 사용자(user-bin — house-home·house-trip 의 소유자)

// ── 1. 함수: 예산 낱말·예산 명령 읽기·첫 기록 판정 ─────────────────────────────────────────────
const GLUED = [
  ["예산설정 50만원", "예산 설정 50만원"],
  ["예산설정 식비 30만원", "예산 설정 식비 30만원"],
  ["식비 예산설정 30만원", "식비 예산 설정 30만원"],
  ["외식예산설정 20만원", "외식예산 설정 20만원"],
  ["예산변경 40만원", "예산 변경 40만원"],
  ["예산수정 40만원", "예산 수정 40만원"],
  ["예산등록 40만원", "예산 등록 40만원"],
  ["예산저장 40만원", "예산 저장 40만원"],
  ["다음달 예산설정 60만원", "다음달 예산 설정 60만원"],
  ["식비예산설정 30만원", "식비예산 설정 30만원"],
];
const RECORDS = ["커피 4500원", "예산설정회의 다과 30000원", "예산안 책 15000원", "저예산 영화표 12000원"];
await withClock(DAY, async () => {
  for (const [glued, spaced] of GLUED) {
    check(() => assert(hasKakaoBudgetWordV229167(glued), "예산 낱말이 아니다"), `1 예산 낱말: ‘${glued}’`);
    check(() => {
      const a = parseDirectBudgetSetCommand(glued), b = parseDirectBudgetSetCommand(spaced);
      assert(a && b && a.month === b.month && a.category === b.category && a.amount === b.amount, `붙여 씀 ${show(a)} · 띄어 씀 ${show(b)}`);
    }, `1 예산 명령: ‘${glued}’ = ‘${spaced}’`);
    check(() => assert(!isKakaoFirstRecordInput(glued, parseMultipleTransactions(glued, {})), "첫 기록으로 읽힌다"), `1 첫 기록 아님: ‘${glued}’`);
  }
  const expect = [
    ["예산설정 50만원", { month: MONTH, category: "__total", amount: 500000 }],
    ["예산설정 식비 30만원", { month: MONTH, category: "식비", amount: 300000 }],
    ["식비 예산설정 30만원", { month: MONTH, category: "식비", amount: 300000 }],
    ["외식예산설정 20만원", { month: MONTH, category: "외식", amount: 200000 }],
    ["예산변경 40만원", { month: MONTH, category: "__total", amount: 400000 }],
    ["다음달 예산설정 60만원", { month: "2027-01", category: "__total", amount: 600000 }],
  ];
  for (const [text, want] of expect) {
    check(() => { const got = parseDirectBudgetSetCommand(text); assert(got && got.month === want.month && got.category === want.category && got.amount === want.amount, show(got)); }, `1 읽은 값: ‘${text}’ → ${want.category} ${want.amount}`);
  }
  // 묻는 말·정했다고 알리는 말은 예산 명령이 아니다(예산 안내 — 띄어 쓴 꼴과 같다). 예산 낱말이라 기록으로도 가지 않는다.
  for (const text of ["예산설정 50만원?", "예산설정 50만원 했어", "식비 예산설정 30만원인가요"]) {
    check(() => assert(parseDirectBudgetSetCommand(text) === null && hasKakaoBudgetWordV229167(text) && !isKakaoFirstRecordInput(text, parseMultipleTransactions(text, {})), "설정 명령이거나 기록으로 읽힌다"), `1 묻는·알리는 말: ‘${text}’ 는 설정하지 않고 기록도 아니다`);
  }
  // 띄어 쓴 분류 이름 꼴(앞 판에서 1:1 은 예산 처리기가 받던 말)도 첫 기록이 아니다 — 예산 처리기가 받는 말이면 기록 길로 가지 않는다.
  check(() => assert(parseDirectBudgetSetCommand("모임비예산 설정 5만원") && !isKakaoFirstRecordInput("모임비예산 설정 5만원", parseMultipleTransactions("모임비예산 설정 5만원", {})), "첫 기록으로 읽힌다"), "1 첫 기록 아님: 예산 처리기가 받는 ‘모임비예산 설정 5만원’");
  // 목록 밖 이름(사용자 분류일 수 있는 ‘모임비’)에 붙여 쓴 꼴은 글 전체가 예산 명령 꼴일 때 예산 낱말이다 — ‘모임비예산 5만원’ 과 같다(묻는 꼴도 기록이 아니다).
  for (const text of ["모임비예산설정 5만원", "모임비예산설정 5만원?", "모임비예산수정 5만원 했어"]) {
    check(() => assert(hasKakaoBudgetWordV229167(text) && !isKakaoFirstRecordInput(text, parseMultipleTransactions(text, {})), "예산 낱말이 아니거나 첫 기록으로 읽힌다"), `1 목록 밖 이름: ‘${text}’ 는 예산 낱말이고 기록이 아니다`);
  }
  check(() => assert(hasKakaoBudgetWordV229167("모임비예산 5만원") && !hasKakaoBudgetWordV229167("모임비예산설정 회비 5만원"), "대조가 어긋난다"), "1 목록 밖 이름 대조: ‘모임비예산 5만원’ 은 예산 낱말, ‘모임비예산설정 회비 5만원’ 은 아니다(글 전체 꼴이 아님)");
  for (const text of RECORDS) {
    check(() => assert(!hasKakaoBudgetWordV229167(text) && !parseDirectBudgetSetCommand(text) && isKakaoFirstRecordInput(text, parseMultipleTransactions(text, {})), "예산 말로 읽힌다"), `1 좁게: ‘${text}’ 는 예전처럼 기록`);
  }
});

// ── 2. 장면: 단톡방·1:1 의 /skill ───────────────────────────────────────────────────────────
function resetIsolateState() {
  for (const name of ["__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"]) globalThis[name]?.clear?.();
  if (Array.isArray(globalThis.__AB_OPS_EVENTS)) globalThis.__AB_OPS_EVENTS.length = 0;
}
// 한마디를 보내고 답·단추·새 기록 수·DB 호출 수(답 전·전체)를 돌려준다.
async function say(fx, utterance, { user, room = "" } = {}) {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_KAKAO_REPEAT_GUARD"]) globalThis[name]?.clear?.();
  const jobs = [];
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const before = fx.db.transactions.length;
  let calls = 0;
  const stop = intercept(({ url }) => { if (url.hostname === "mock.supabase.co") calls += 1; return null; });
  try {
    const response = await app.fetch(new Request(`${BASE}/skill`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
      body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }),
    }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    const callsBeforeReply = calls;
    const data = await response.json().catch(() => ({}));
    for (let round = 0; round < 5 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
    const outputs = data?.template?.outputs || [];
    const bubbles = outputs.map((o) => o.simpleText?.text || [o.textCard?.title, o.textCard?.description].filter(Boolean).join("\n") || "").filter(Boolean);
    const quick = (data?.template?.quickReplies || []).map((reply) => reply.label);
    return { text: bubbles.join("\n----\n"), bubbles, quick, added: fx.db.transactions.length - before, callsBeforeReply, calls };
  } finally { stop(); }
}
async function scene(name, task) {
  try {
    await withClock(DAY, () => fixture(async (fx) => {
      resetIsolateState();
      fx.env.KAKAO_SKILL_SECRET = SECRET;
      putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
      try { await task(fx); } finally { resetIsolateState(); }
    }));
  } catch (error) { failures.push(`장면 ‘${name}’ 이 끝까지 가지 못함: ${String(error?.stack || error).split(/\r?\n/).slice(0, 2).join(" | ").slice(0, 300)}`); }
}
const budgetOf = (fx, householdId, category) => fx.db.accountbook_budgets.find((row) => row.household_id === householdId && row.month === MONTH && row.category === category);
const budgetHouseholdsFor = (fx, category, amount) => fx.db.accountbook_budgets.filter((row) => row.month === MONTH && row.category === category && Number(row.amount) === amount).map((row) => row.household_id);
const setReply = (label, amount) => `✅ ${MONTH} ${label} 예산을 설정했어요.\n\n설정 금액: ${amount}원`;

const ROOM_CASES = [
  ["예산설정 50만원", "__total", 500000, "전체 월", "500,000"],
  ["예산설정 식비 30만원", "식비", 300000, "식비", "300,000"],
  ["식비 예산설정 31만원", "식비", 310000, "식비", "310,000"],
  ["예산변경 40만원", "__total", 400000, "전체 월", "400,000"],
  ["외식예산설정 20만원", "외식", 200000, "외식", "200,000"],
];
await scene("단톡방: 붙여 쓴 예산 명령은 예산을 정하고 기록하지 않는다", async (fx) => {
  const owner = "v180-room-owner", room = "v180-room-a";
  const first = await say(fx, `${BOT} 커피 4500원`, { user: owner, room });
  check(() => assert(first.added === 1, `첫 기록 ${first.added}건`), "2 단톡방: 첫 기록 ‘커피 4500원’ 은 저장(방 가계부 준비)");
  const before = fx.db.accountbook_budgets.length;
  for (const [text, category, amount, label, shown] of ROOM_CASES) {
    const utterance = text;
    const reply = await say(fx, `${BOT} ${utterance}`, { user: owner, room });
    check(() => assert(reply.added === 0, `기록 ${reply.added}건 저장 — ${show(reply.text)}`), `2 단톡방: ‘${utterance}’ 는 기록하지 않는다`);
    // 분류 예산이 있는 달의 전체 예산 답 끝에는 계산 안내 한 줄이 붙는다(kakaoTotalBudgetNote — 앞 판 그대로).
    check(() => assert(reply.bubbles[0].startsWith(setReply(label, shown)), show(reply.text)), `2 단톡방: ‘${utterance}’ 답 = ${label} 예산 설정`);
    check(() => assert(budgetHouseholdsFor(fx, category, amount).length === 1, show(fx.db.accountbook_budgets.slice(before))), `2 단톡방: ‘${utterance}’ 가 방 가계부 예산 줄 하나를 썼다`);
  }
  const status = await say(fx, `${BOT} 남은예산`, { user: owner, room });
  check(() => assert(status.text.includes("• 식비: 0원 사용 / 310,000원 남음") && status.text.includes("• 외식: 0원 사용 / 200,000원 남음") && !status.text.includes("아직 예산이 없어요"), show(status.text)), "2 단톡방: ‘남은예산’ 에 정한 분류 예산이 보인다");
  const list = await say(fx, `${BOT} 오늘 기록 보기`, { user: owner, room });
  check(() => assert(!/예산설정|예산변경/.test(list.text) && list.text.includes("01번 커피 · 4,500원"), show(list.text)), "2 단톡방: 오늘 기록에 예산 말 기록이 없다");
  // 좁게: 예산 명령이 아닌 말은 예전처럼 기록이다.
  for (const text of ["예산설정회의 다과 30000원", "예산안 책 15000원"]) {
    const reply = await say(fx, `${BOT} ${text}`, { user: owner, room });
    check(() => assert(reply.added === 1 && reply.bubbles[0].includes("💸 지출 저장했어요"), show(reply.text)), `2 단톡방 좁게: ‘${text}’ 는 예전처럼 기록`);
  }
  // 묻는 말·정했다고 알리는 말은 예산 안내(띄어 쓴 꼴과 같다 — 쓰기 없음).
  for (const text of ["예산설정 50만원?", "예산설정 50만원 했어"]) {
    const count = fx.db.accountbook_budgets.length;
    const reply = await say(fx, `${BOT} ${text}`, { user: owner, room });
    check(() => assert(reply.added === 0 && reply.bubbles[0].startsWith("💰 예산 사용법") && fx.db.accountbook_budgets.length === count, show(reply.text)), `2 단톡방: ‘${text}’ 는 예산 안내(저장·설정 없음)`);
  }
});

await scene("단톡방: 처음 부른 방·처음 온 구성원", async (fx) => {
  // 가계부 없는 방에서 처음 보낸 말이 예산 명령이면 방 가계부를 준비하고(봇을 부른 사람이 소유자) 예산을 정한다 — 띄어 쓴 꼴과 같다. 예전에는 50만 원 지출로 시작했다.
  const owner = "v180-room-first", room = "v180-room-b";
  const reply = await say(fx, `${BOT} 예산설정 50만원`, { user: owner, room });
  check(() => assert(reply.added === 0, `기록 ${reply.added}건 저장 — ${show(reply.text)}`), "3 처음 부른 방: ‘예산설정 50만원’ 은 기록하지 않는다");
  check(() => assert(reply.bubbles.some((text) => text === setReply("전체 월", "500,000")) && reply.text.includes("이 방의 공동 가계부를 준비했어요"), show(reply.text)), "3 처음 부른 방: 방 가계부를 준비하고 전체 예산을 정한다");
  check(() => assert(budgetHouseholdsFor(fx, "__total", 500000).length === 1, show(fx.db.accountbook_budgets.slice(-3))), "3 처음 부른 방: 예산 줄 하나");
  // 이미 있는 방에 처음 온 구성원(소유자·관리자 아님)은 참여 뒤 권한 안내 — 띄어 쓴 꼴과 같다. 예전에는 참여하면서 지출로 저장했다.
  const member = "v180-room-member";
  const joined = await say(fx, `${BOT} 예산설정 50만원`, { user: member, room });
  check(() => assert(joined.added === 0 && joined.text.includes("예산은 가계부 소유자 또는 관리자만 설정할 수 있어요."), show(joined.text)), "3 처음 온 구성원: 기록하지 않고 권한 안내");
});

await scene("1:1: 붙여 쓴 꼴·정하는 말이 앞인 꼴", async (fx) => {
  const reply = await say(fx, "예산설정 식비 30만원", { user: HOME_USER });
  check(() => assert(reply.added === 0 && reply.bubbles[0] === setReply("식비", "300,000"), show(reply.text)), "4 1:1: ‘예산설정 식비 30만원’ 은 식비 예산(기록 없음)");
  check(() => assert(Number(budgetOf(fx, "house-home", "식비")?.amount) === 300000, show(fx.db.accountbook_budgets.filter((row) => row.household_id === "house-home"))), "4 1:1: 고른 가계부(house-home)의 식비 예산 줄");
  const total = await say(fx, "예산설정 70만원", { user: HOME_USER });
  check(() => assert(total.added === 0 && total.bubbles[0].startsWith(setReply("전체 월", "700,000")), show(total.text)), "4 1:1: ‘예산설정 70만원’ 은 예전처럼 전체 예산");
  // 처음 쓰는 사람의 첫 말이 예산 명령이면 개인 가계부를 만들어 지출로 저장하지 않는다(띄어 쓴 ‘예산 설정 50만원’ 과 같은 첫 안내).
  const households = fx.db.households.length;
  const fresh = await say(fx, "예산설정 50만원", { user: "v180-new-user" });
  check(() => assert(fresh.added === 0 && fx.db.households.length === households && !fresh.text.includes("💸"), show(fresh.text)), "4 1:1 처음 쓰는 사람: 가계부를 만들어 지출로 저장하지 않는다");
  const control = await say(fx, "예산 설정 50만원", { user: "v180-new-user-2" });
  check(() => assert(control.bubbles[0] === fresh.bubbles[0], `붙여 씀 ${show(fresh.text)} · 띄어 씀 ${show(control.text)}`), "4 1:1 처음 쓰는 사람: 답이 띄어 쓴 꼴과 같다");
});

await scene("DB 호출 수: 붙여 쓴 꼴은 띄어 쓴 꼴보다 많지 않다", async (fx) => {
  const runs = {};
  for (const [name, text] of [["glued", "예산설정 50만원"], ["spaced", "예산 설정 50만원"]]) {
    const owner = `v180-calls-${name}`, room = `v180-calls-room-${name}`;
    await say(fx, `${BOT} 커피 4500원`, { user: owner, room });
    runs[name] = await say(fx, `${BOT} ${text}`, { user: owner, room });
  }
  check(() => assert(runs.glued.added === 0 && runs.spaced.added === 0, show(runs)), "5 DB: 두 꼴 모두 기록 없음");
  check(() => assert(runs.glued.calls <= runs.spaced.calls && runs.glued.callsBeforeReply <= runs.spaced.callsBeforeReply, `붙여 씀 ${runs.glued.callsBeforeReply}/${runs.glued.calls} · 띄어 씀 ${runs.spaced.callsBeforeReply}/${runs.spaced.calls}`), "5 DB: 붙여 쓴 꼴의 호출 수(답 전·전체) ≤ 띄어 쓴 꼴");
  check(() => assert(runs.glued.calls <= 50, `${runs.glued.calls}`), "5 DB: 요청 하나의 DB 한도 50 안");
});

// ── 3. 원본: 고친 자리 ────────────────────────────────────────────────────────────────────
{
  const budget = readFileSync(new URL("../src/modules/kakao/household-budget-commands.js", import.meta.url), "utf8");
  const guards = readFileSync(new URL("../src/modules/kakao/request-guards.js", import.meta.url), "utf8");
  check(() => assert(/const KAKAO_BUDGET_GLUED_VERB_V229180 = \/\^\(\?:설정\|저장\|등록\|변경\|수정\)\(\?=\\s\|\$\)\/;/.test(budget), "정하는 말 꼴이 바뀌었다"), "6 원본: 붙여 쓴 정하는 말은 다섯 낱말이고 뒤가 빈칸이나 끝일 때만이다");
  const fn = guards.slice(guards.indexOf("function isKakaoFirstRecordInput("), guards.indexOf("\n}\n", guards.indexOf("function isKakaoFirstRecordInput(")));
  check(() => assert(fn.indexOf("parseDirectBudgetSetCommand(stripLeadingCommand(text))") > 0 && fn.indexOf("parseDirectBudgetSetCommand(") < fn.indexOf("isStrongKakaoTransactionInput(text, parsedList)"), "예산 명령 판정이 강한 기록 판정 뒤에 있다"), "6 원본: 첫 기록 판정은 강한 기록 판정보다 먼저 예산 명령을 본다");
}

if (failures.length) {
  console.error(`V22.9.180 예산 명령 검사 실패 ${failures.length}건:`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
done();
