// V22.9.180 예산 명령 결함 고침 — ‘예산’ 바로 뒤에 정하는 말(설정·저장·등록·변경·수정)을 붙여 쓴 예산 명령이 지출로 저장되던 결함.
//  · 단톡방 ‘@말해가계부 예산설정 50만원’·‘식비 예산설정 30만원’·‘예산변경 40만원’ 이 방 기록 길(tryKakaoGroupFirstRecord)에서 그 금액의 기타지출로 저장됐다
//    (1:1 은 예산 처리기가 먼저 받아 예산이 됐다). ‘예산설정 식비 30만원’(정하는 말이 앞, 분류가 뒤)은 1:1·단톡방 모두 지출이 됐다.
//  · 이제 붙여 쓴 꼴은 금액이 든 조각이 하나인 글에서 띄어 쓴 꼴(‘예산 설정 50만원’·‘예산 설정 식비 30만원’ — 앞 판부터 예산)과 같이 읽는다
//    (household-budget-commands.js KAKAO_BUDGET_GLUED_VERB_V229180·kakaoBudgetMoneyPiecesV229180). 여러 건 글(줄·쉼표·세미콜론·이음말로 나뉜 조각마다 금액)은 앞 판처럼
//    조각마다 기록이다(Codex 처음 검토 P1-1). 한 조각에 금액 자리가 둘인 한 줄 명령(‘예산설정 50만원 2027 1월’)은 띄어 쓴 꼴과 같이 안내다(재검토 P1).
//  · 정하는 말을 적은 금액 있는 예산 설정 명령은 열린 수정 창을 비켜 가고(창은 남는다 — P2-2), 예산 설정 단계가 열린 채 예산을 정하면 그 단계를 닫는다
//    (P2-1 — 닫기가 실패해도 예산 답은 그대로, 재검토 P2).
//  · 좁게: 정하는 말 뒤에 다른 글자가 붙은 낱말(‘예산설정회의 …’)·‘예산안 …’·‘저예산 …’ 은 예전처럼 기록이다. 금액 읽기는 그대로다. 사용자 분류가 있어도 예산 낱말이
//    아닌 말(‘모임비예산 설정 5만원 했어’·‘모임비예산설정 회비 7만원’)로 단톡방 예산을 쓰지 않는다(P1-2 — 앞 판과 같다).
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-16 12:00 KST. 바탕 코드(V22.9.179)에서는 장면 단언 대부분이 실패한다.
import { app, BASE, counter, failure, fixture, intercept, putSetting, withClock } from "./lib-audit-v22934.mjs";
import { hasKakaoBudgetWordV229167, parseDirectBudgetSetCommand } from "../src/modules/kakao/household-budget-commands.js";
import { isKakaoFirstRecordInput } from "../src/modules/kakao/request-guards.js";
import { parseMultipleTransactions } from "../src/modules/nlu/transaction-parser.js";

const { ok, done } = counter("V22.9.180 예산 명령 결함 고침(붙여 쓴 ‘예산설정’·‘예산변경’ 꼴 — 단톡방·1:1 의 예산 설정, 기록으로 저장하지 않음, 여러 건·좁은 꼴은 예전처럼 기록, 열린 수정 창·단계) 검사 통과");
const failures = [];
const check = (fn, label) => { try { fn(); ok(true, label); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 600)}`); } };
const assert = (value, message) => { if (!value) throw new Error(message); };
const show = (value) => JSON.stringify(value).slice(0, 400);

const SECRET = "validate-v229180-budget-set-secret";
const DAY = "2026-12-16";
const MONTH = "2026-12";
const BOT = "@말해가계부";
const HOME_USER = "kakao_login:2265"; // 픽스처의 1:1 사용자(user-bin — house-home·house-trip 의 소유자)
const firstRecord = (text) => isKakaoFirstRecordInput(text, parseMultipleTransactions(text, {}));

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
const MULTI_PIECE = ["커피 4700원\n예산설정 회의 다과 30000원", "예산설정 50만원\n택시 12000원", "떡 2000원\n예산설정 30000원\n빵 3000원", "커피 4700원, 예산설정 회의 다과 30000원", "떡 2000원; 예산설정 30000원", "커피 4700원 그리고 예산설정 30000원"];
const ONE_PIECE_TWO_AMOUNTS = [["예산설정 50만원 2027 1월", "예산 설정 50만원 2027 1월"], ["예산변경 30만원 50만원으로", "예산 변경 30만원 50만원으로"], ["식비예산설정 30만원 커피 4500원", "식비예산 설정 30만원 커피 4500원"]];
await withClock(DAY, async () => {
  for (const [glued, spaced] of GLUED) {
    check(() => assert(hasKakaoBudgetWordV229167(glued), "예산 낱말이 아니다"), `1 예산 낱말: ‘${glued}’`);
    check(() => {
      const a = parseDirectBudgetSetCommand(glued), b = parseDirectBudgetSetCommand(spaced);
      assert(a && b && a.month === b.month && a.category === b.category && a.amount === b.amount, `붙여 씀 ${show(a)} · 띄어 씀 ${show(b)}`);
    }, `1 예산 명령: ‘${glued}’ = ‘${spaced}’`);
    check(() => assert(!firstRecord(glued), "첫 기록으로 읽힌다"), `1 첫 기록 아님: ‘${glued}’`);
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
    check(() => assert(parseDirectBudgetSetCommand(text) === null && hasKakaoBudgetWordV229167(text) && !firstRecord(text), "설정 명령이거나 기록으로 읽힌다"), `1 묻는·알리는 말: ‘${text}’ 는 설정하지 않고 기록도 아니다`);
  }
  // 목록 밖 이름(사용자 분류일 수 있는 ‘모임비’)에 붙여 쓴 꼴은 글 전체가 예산 명령 꼴일 때만 예산 낱말이다 — ‘모임비예산 5만원’ 과 같다(묻는·알리는 꼴도 기록이 아니다).
  for (const text of ["모임비예산설정 5만원", "모임비예산설정 5만원?", "모임비예산수정 5만원 했어"]) {
    check(() => assert(hasKakaoBudgetWordV229167(text) && !firstRecord(text), "예산 낱말이 아니거나 첫 기록으로 읽힌다"), `1 목록 밖 이름: ‘${text}’ 는 예산 낱말이고 기록이 아니다`);
  }
  // 글 전체가 예산 명령 꼴이 아닌 목록 밖 이름의 말은 예전처럼 예산 낱말이 아니다(Codex 처음 검토 P1-2 — 단톡방에서는 예전처럼 기록 길이다).
  for (const text of ["모임비예산설정 회비 7만원", "모임비예산 설정 5만원 했어"]) {
    check(() => assert(!hasKakaoBudgetWordV229167(text), "예산 낱말로 읽힌다"), `1 목록 밖 이름 대조: ‘${text}’ 는 예산 낱말이 아니다(앞 판과 같다)`);
  }
  // 금액이 든 조각이 여럿인 글(여러 건 글)의 붙여 쓴 꼴은 예산 낱말이 아니다 — 예전처럼 조각마다 기록이다(Codex 처음 검토 P1-1).
  for (const text of MULTI_PIECE) {
    check(() => assert(!hasKakaoBudgetWordV229167(text) && firstRecord(text), "예산 낱말로 읽히거나 첫 기록이 아니다"), `1 여러 건 글: ${JSON.stringify(text)} 는 예전처럼 기록`);
  }
  // 다듬은 글(줄 바꿈이 빈칸이 된 글 — 라우터의 commandText)만 받으면 조각을 셀 수 없다 — 받은 글(rawText)을 함께 주면 여러 건 글이다(skill-handler.js 의 부르는 곳이 그렇게 준다).
  check(() => { const raw = "커피 4700원\n예산설정 회의 다과 30000원", flat = raw.replace(/\n/g, " "); assert(!firstRecord(flat) && isKakaoFirstRecordInput(flat, parseMultipleTransactions(raw, {}), { rawText: raw }), "받은 글로 세지 않는다"); }, "1 여러 건 글: 다듬은 글 + 받은 글(rawText)로 조각을 센다");
  // 한 조각에 금액 자리가 둘인 한 줄 명령은 여러 건 글이 아니다 — 예산 낱말이고 기록이 아니다(띄어 쓴 꼴과 같다 — Codex 재검토 P1). 앞 판은 두 지출로 저장했다.
  for (const [glued, spaced] of ONE_PIECE_TWO_AMOUNTS) {
    check(() => assert(hasKakaoBudgetWordV229167(glued) && !firstRecord(glued) && hasKakaoBudgetWordV229167(spaced) && !firstRecord(spaced), "기록으로 읽힌다"), `1 한 줄 두 금액: ‘${glued}’ 는 ‘${spaced}’ 처럼 기록이 아니다`);
  }
  for (const text of RECORDS) {
    check(() => assert(!hasKakaoBudgetWordV229167(text) && !parseDirectBudgetSetCommand(text) && firstRecord(text), "예산 말로 읽힌다"), `1 좁게: ‘${text}’ 는 예전처럼 기록`);
  }
});

// ── 2. 장면: 단톡방·1:1 의 /skill ───────────────────────────────────────────────────────────
function resetIsolateState() {
  for (const name of ["__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"]) globalThis[name]?.clear?.();
  if (Array.isArray(globalThis.__AB_OPS_EVENTS)) globalThis.__AB_OPS_EVENTS.length = 0;
}
// 한마디를 보내고 답·새 기록·DB 호출 수(답 전·전체)를 돌려준다.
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
    const rows = fx.db.transactions.slice(before);
    return { status: response.status, text: bubbles.join("\n----\n"), bubbles, rows, added: rows.length, callsBeforeReply, calls };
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
const budgetsJson = (fx) => JSON.stringify(fx.db.accountbook_budgets.map((row) => [row.household_id, row.month, row.category, Number(row.amount)]));
const budgetAmount = (fx, householdId, category, month = MONTH) => {
  const rows = fx.db.accountbook_budgets.filter((row) => row.household_id === householdId && row.month === month && row.category === category);
  return rows.length === 1 ? Number(rows[0].amount) : rows.length ? `줄 ${rows.length}개` : null;
};
// 예산 표 전체를 ‘가계부|달|분류 → 금액’ 으로 찍어 두고, 뒤에 바뀐(새로 생기거나 금액이 다르거나 없어진) 열쇠를 돌려준다 — 다른 가계부에 함께 쓰는 것도 잡는다.
const budgetMap = (fx) => new Map(fx.db.accountbook_budgets.map((row) => [`${row.household_id}|${row.month}|${row.category}`, Number(row.amount)]));
const budgetChanges = (before, fx) => {
  const after = budgetMap(fx);
  return [...new Set([...before.keys(), ...after.keys()])].filter((key) => before.get(key) !== after.get(key)).map((key) => `${key}=${after.get(key) ?? "없음"}`);
};
const onlyChange = (before, fx, householdId, category, amount, month = MONTH) => {
  const changes = budgetChanges(before, fx);
  assert(changes.length === 1 && changes[0] === `${householdId}|${month}|${category}=${amount}`, `바뀐 예산 줄 ${show(changes)}`);
};
const setReply = (label, amount, month = MONTH) => `✅ ${month} ${label} 예산을 설정했어요.\n\n설정 금액: ${amount}원`;
// 방 가계부를 준비하는 첫 기록을 보내고 그 가계부 id 를 돌려준다(저장된 기록의 가계부).
async function openRoom(fx, owner, room) {
  const first = await say(fx, `${BOT} 커피 4500원`, { user: owner, room });
  assert(first.added === 1 && first.rows[0].household_id, `첫 기록 ${first.added}건`);
  return String(first.rows[0].household_id);
}
const flowRows = (fx, owner, flow = "budget_setup") => {
  const id = fx.db.users.find((row) => row.kakao_user_key === owner)?.id;
  assert(id, "사용자 줄을 찾지 못했다");
  return (fx.db.accountbook_settings || []).filter((row) => String(row.key || "").startsWith(`kakao_flow_v215:${id}:`) && String(typeof row.value === "string" ? row.value : JSON.stringify(row.value)).includes(`"flow":"${flow}"`));
};

const ROOM_CASES = [
  ["예산설정 50만원", "__total", 500000, "전체 월", "500,000"],
  ["예산설정 식비 30만원", "식비", 300000, "식비", "300,000"],
  ["식비 예산설정 31만원", "식비", 310000, "식비", "310,000"],
  ["예산변경 40만원", "__total", 400000, "전체 월", "400,000"],
  ["외식예산설정 20만원", "외식", 200000, "외식", "200,000"],
  ["다음달 예산설정 60만원", "__total", 600000, "전체 월", "600,000", "2027-01"],
];
await scene("단톡방: 붙여 쓴 예산 명령은 이 방 가계부의 예산을 정하고 기록하지 않는다", async (fx) => {
  const owner = "v180-room-owner", room = "v180-room-a";
  const hid = await openRoom(fx, owner, room);
  for (const [text, category, amount, label, shown, month = MONTH] of ROOM_CASES) {
    const before = budgetMap(fx);
    const reply = await say(fx, `${BOT} ${text}`, { user: owner, room });
    check(() => assert(reply.status === 200 && reply.added === 0, `기록 ${reply.added}건 저장 — ${show(reply.text)}`), `2 단톡방: ‘${text}’ 는 기록하지 않는다`);
    // 분류 예산이 있는 달의 전체 예산 답 끝에는 계산 안내 한 줄이 붙는다(kakaoTotalBudgetNote — 앞 판 그대로).
    check(() => assert(reply.bubbles.length === 1 && reply.bubbles[0].startsWith(setReply(label, shown, month)), show(reply.text)), `2 단톡방: ‘${text}’ 답 = ${label} 예산 설정(말풍선 하나)`);
    check(() => onlyChange(before, fx, hid, category, amount, month), `2 단톡방: ‘${text}’ 가 이 방 가계부(${month}·${category}) 예산 줄 하나만 ${amount} 으로 썼다`);
  }
  const status = await say(fx, `${BOT} 남은예산`, { user: owner, room });
  check(() => assert(status.text.includes("• 식비: 0원 사용 / 310,000원 남음") && status.text.includes("• 외식: 0원 사용 / 200,000원 남음") && !status.text.includes("아직 예산이 없어요"), show(status.text)), "2 단톡방: ‘남은예산’ 에 정한 분류 예산이 보인다");
  const list = await say(fx, `${BOT} 오늘 기록 보기`, { user: owner, room });
  check(() => assert(!/예산설정|예산변경/.test(list.text) && list.text.includes("01번 커피 · 4,500원"), show(list.text)), "2 단톡방: 오늘 기록에 예산 말 기록이 없다");
  // 묻는 말·정했다고 알리는 말은 예산 안내(띄어 쓴 꼴과 같다 — 기록·예산 쓰기 없음). 금액은 앞에 정한 값과 다르게 둔다(덮어쓰기를 잡게).
  for (const text of ["예산설정 70만원?", "예산설정 80만원 했어"]) {
    const before = budgetMap(fx);
    const reply = await say(fx, `${BOT} ${text}`, { user: owner, room });
    check(() => assert(reply.added === 0 && reply.bubbles[0]?.startsWith("💰 예산 사용법") && budgetChanges(before, fx).length === 0, `${show(reply.text)} — ${show(budgetChanges(before, fx))}`), `2 단톡방: ‘${text}’ 는 예산 안내(기록·예산 쓰기 없음)`);
  }
  // 한 조각에 금액 자리가 둘인 한 줄 명령은 띄어 쓴 꼴과 같은 답(기록·예산 쓰기 없음 — Codex 재검토 P1). 앞 판은 두 지출로 저장했다.
  for (const [glued, spaced] of ONE_PIECE_TWO_AMOUNTS) {
    const before = budgetMap(fx);
    const a = await say(fx, `${BOT} ${glued}`, { user: owner, room });
    const b = await say(fx, `${BOT} ${spaced}`, { user: owner, room });
    check(() => assert(a.added === 0 && b.added === 0 && budgetChanges(before, fx).length === 0 && a.bubbles.length > 0 && a.bubbles[0] === b.bubbles[0], `붙여 씀 ${show(a.text)} · 띄어 씀 ${show(b.text)} — 기록 ${a.added}/${b.added}`), `2 단톡방 한 줄 두 금액: ‘${glued}’ 는 ‘${spaced}’ 와 같은 답(기록·예산 쓰기 없음)`);
  }
});

await scene("단톡방: 좁은 꼴·여러 건 글은 앞 판처럼 기록", async (fx) => {
  const owner = "v180-room-narrow", room = "v180-room-n";
  await openRoom(fx, owner, room);
  for (const text of ["예산설정회의 다과 30000원", "예산안 책 15000원"]) {
    const before = budgetMap(fx);
    const reply = await say(fx, `${BOT} ${text}`, { user: owner, room });
    check(() => assert(reply.added === 1 && reply.bubbles[0]?.includes("💸 지출 저장했어요") && budgetChanges(before, fx).length === 0, show(reply.text)), `2 단톡방 좁게: ‘${text}’ 는 예전처럼 기록`);
  }
  // Codex 처음 검토 P1-1: 여러 건 글 한 조각에 붙여 쓴 예산 명령이 있어도 다른 조각의 보통 지출이 저장된다(앞 판과 같은 여러 건 길 — 예산 조각도 지출, 남김).
  const MIXED = [
    ["커피 4700원\n예산설정 회의 다과 30000원", 2, [["커피", 4700]]],
    ["예산설정 50만원\n택시 12000원", 2, [["택시", 12000]]],
    ["떡 2000원\n예산설정 30000원\n빵 3000원", 3, [["떡", 2000], ["빵", 3000]]],
    // 같은 방의 앞 기록과 금액이 겹치면 ‘방금 저장한 기록과 같아 보여’ 안내가 먼저다 — 금액을 다르게 둔다.
    ["커피 4800원, 예산설정 회의 다과 31000원", 2, [["커피", 4800]]],
    ["떡 2100원; 예산설정 32000원", 2, [["떡", 2100]]],
    ["커피 4900원 그리고 예산설정 33000원", 2, [["커피", 4900]]],
  ];
  for (const [text, count, normal] of MIXED) {
    const before = budgetMap(fx);
    const reply = await say(fx, `${BOT} ${text}`, { user: owner, room });
    check(() => assert(reply.added === count && normal.every(([memo, amount]) => reply.rows.some((row) => row.memo === memo && Number(row.amount) === amount)) && budgetChanges(before, fx).length === 0 && reply.bubbles[0]?.startsWith(`✅ 새로 저장 ${count}건`), `${show(reply.rows.map((row) => [row.memo, row.amount]))} — ${show(reply.text)}`), `2 단톡방 여러 건: ${JSON.stringify(text)} 의 보통 지출이 저장된다(예산 쓰기 없음)`);
  }
});

await scene("단톡방: 사용자 분류가 있어도 예산 명령 꼴이 아닌 말은 예산을 쓰지 않는다", async (fx) => {
  const owner = "v180-room-custom", room = "v180-room-c";
  const hid = await openRoom(fx, owner, room);
  const custom = { id: "cat-v229180-moim", household_id: hid, name: "모임비", type: "expense", sort_order: 100, created_at: "2026-12-01T00:00:00.000Z" };
  fx.db.accountbook_categories.push(custom);
  putSetting(fx, `custom_categories:${hid}`, JSON.stringify([custom]));
  // Codex 처음 검토 P1-2 의 꼴 — 앞 판과 같이 단톡방 예산을 쓰지 않는다(예산 낱말이 아닌 말은 이 판이 바꾸지 않은 기록 길 — 지출 저장은 앞 판과 같다).
  for (const [text, records, guide] of [
    ["모임비예산 설정 5만원 했어", [["모임비예산 설정", 50000]], ""],
    ["모임비예산설정 회비 7만원", [["모임비예산설정 회비", 70000]], ""],
    ["모임비예산설정 6만원\n택시 12000원", [["모임비예산설정", 60000], ["택시", 12000]], ""],
    ["모임비예산설정 5만원 했어", [], "💰 예산 사용법"],
    ["모임비예산설정 9만원?", [], "💰 예산 사용법"],
  ]) {
    const before = budgetMap(fx);
    const reply = await say(fx, `${BOT} ${text}`, { user: owner, room });
    check(() => assert(reply.status === 200 && reply.bubbles.length > 0 && budgetChanges(before, fx).length === 0 && budgetAmount(fx, hid, "모임비") === null, `${show(budgetChanges(before, fx))} — ${show(reply.text)}`), `2 사용자 분류: ${JSON.stringify(text)} 는 예산을 쓰지 않는다`);
    check(() => assert(reply.added === records.length && records.every(([memo, amount]) => reply.rows.some((row) => row.memo === memo && Number(row.amount) === amount)) && (!guide || reply.bubbles[0].startsWith(guide)), `${show(reply.rows.map((row) => [row.memo, row.amount]))} — ${show(reply.text)}`), `2 사용자 분류: ${JSON.stringify(text)} = ${records.length ? `기록 ${records.length}건(앞 판과 같다)` : "예산 안내"}`);
  }
  // 글 전체가 예산 명령 꼴이면 그 사용자 분류의 예산이다(‘모임비예산 5만원’ 과 같다).
  const before = budgetMap(fx);
  const set = await say(fx, `${BOT} 모임비예산설정 5만원`, { user: owner, room });
  check(() => { assert(set.added === 0 && set.bubbles.length === 1 && set.bubbles[0] === setReply("모임비", "50,000"), show(set.text)); onlyChange(before, fx, hid, "모임비", 50000); }, "2 사용자 분류: ‘모임비예산설정 5만원’ 은 모임비 예산 50,000(줄 하나)");
});

await scene("단톡방: 처음 부른 방·처음 온 구성원", async (fx) => {
  // 가계부 없는 방에서 처음 보낸 말이 예산 명령이면 방 가계부를 준비하고(봇을 부른 사람이 소유자) 예산을 정한다 — 띄어 쓴 꼴과 같다. 예전에는 50만 원 지출로 시작했다.
  const owner = "v180-room-first", room = "v180-room-b";
  const before = budgetMap(fx);
  const reply = await say(fx, `${BOT} 예산설정 50만원`, { user: owner, room });
  const changes = budgetChanges(before, fx);
  check(() => assert(reply.added === 0, `기록 ${reply.added}건 저장 — ${show(reply.text)}`), "3 처음 부른 방: ‘예산설정 50만원’ 은 기록하지 않는다");
  check(() => assert(reply.bubbles.some((text) => text === setReply("전체 월", "500,000")) && reply.text.includes("이 방의 공동 가계부를 준비했어요"), show(reply.text)), "3 처음 부른 방: 방 가계부를 준비하고 전체 예산을 정한다");
  check(() => assert(reply.callsBeforeReply > 0 && reply.callsBeforeReply <= reply.calls && reply.calls <= 50, `${reply.callsBeforeReply}/${reply.calls}`), "3 처음 부른 방: 요청 하나의 DB 호출이 한도 50 안(0 이 아님)");
  const next = await say(fx, `${BOT} 빵 3000원`, { user: owner, room });
  const hid = String(next.rows[0]?.household_id || "");
  check(() => assert(next.added === 1 && hid && changes.length === 1 && changes[0] === `${hid}|${MONTH}|__total=500000`, `${hid} — ${show(changes)}`), "3 처음 부른 방: 예산 줄 하나가 그 방 가계부(뒤 기록과 같은 가계부)에만 있다");
  // 이미 있는 방에 처음 온 구성원(소유자·관리자 아님)은 참여 뒤 권한 안내 — 띄어 쓴 꼴과 같다. 예전에는 참여하면서 지출로 저장했다. 금액은 앞 값과 다르게 둔다.
  const kept = budgetMap(fx);
  const joined = await say(fx, `${BOT} 예산설정 70만원`, { user: "v180-room-member", room });
  check(() => assert(joined.added === 0 && joined.text.includes("예산은 가계부 소유자 또는 관리자만 설정할 수 있어요.") && budgetChanges(kept, fx).length === 0, `${show(joined.text)} — ${show(budgetChanges(kept, fx))}`), "3 처음 온 구성원: 기록·예산 쓰기 없이 권한 안내");
});

await scene("단톡방: 열린 수정 창·예산 단계·이름 단계", async (fx) => {
  const owner = "v180-room-flow", room = "v180-room-f";
  const hid = await openRoom(fx, owner, room);
  const one = (reply, label, shown) => assert(reply.added === 0 && reply.bubbles.length === 1 && reply.bubbles[0] === setReply(label, shown), `말풍선 ${reply.bubbles.length} — ${show(reply.text)}`);
  // Codex 처음 검토 P2-2: 열린 수정 창은 예산 명령을 비켜 보내고 남는다 — 이어서 그 기록을 고칠 수 있다(띄어 쓴 꼴도 같다). 예산 답에 수정 창 답이 섞이지 않는다.
  const menu = await say(fx, `${BOT} 수정 01번`, { user: owner, room });
  check(() => assert(menu.text.includes("무엇을 바꿀까요?"), show(menu.text)), "4 수정 창: ‘수정 01번’ 이 창을 연다");
  let before = budgetMap(fx);
  const glued = await say(fx, `${BOT} 예산설정 50만원`, { user: owner, room });
  check(() => { one(glued, "전체 월", "500,000"); onlyChange(before, fx, hid, "__total", 500000); }, "4 수정 창: 붙여 쓴 ‘예산설정 50만원’ 은 예산을 정한다(답 하나·줄 하나)");
  before = budgetMap(fx);
  const spaced = await say(fx, `${BOT} 예산 설정 55만원`, { user: owner, room });
  check(() => { one(spaced, "전체 월", "550,000"); onlyChange(before, fx, hid, "__total", 550000); }, "4 수정 창: 띄어 쓴 ‘예산 설정 55만원’ 도 예산을 정한다(답 하나·줄 하나)");
  const field = await say(fx, `${BOT} 금액`, { user: owner, room });
  check(() => assert(field.text.includes("얼마로 바꿀까요?"), show(field.text)), "4 수정 창: 예산을 정한 뒤에도 창이 남아 ‘금액’ 을 받는다");
  const value = await say(fx, `${BOT} 5000`, { user: owner, room });
  check(() => assert(value.text.includes("01번 금액을 5,000원으로 변경했어요.") && Number(fx.db.transactions.find((row) => row.household_id === hid && row.memo === "커피")?.amount) === 5000, show(value.text)), "4 수정 창: 이어서 01번 금액을 고친다");
  // ‘내용’ 칸을 고르는 중에도 정하는 말을 적은 예산 명령은 예산이다(V22.9.167 의 ‘예산을 100만원으로’ 와 같다). 정하는 말이 없는 ‘예산 100만원’ 은 예전처럼 그 칸의 값이다(V22.9.167 K1).
  await say(fx, `${BOT} 수정 01번`, { user: owner, room });
  const memoStep = await say(fx, `${BOT} 내용`, { user: owner, room });
  check(() => assert(/무엇으로 바꿀까요|내용/.test(memoStep.text), show(memoStep.text)), "4 수정 창: ‘내용’ 칸을 고른다");
  const coffee = () => fx.db.transactions.find((row) => row.household_id === hid && Number(row.amount) === 5000);
  before = budgetMap(fx);
  const inMemo = await say(fx, `${BOT} 예산설정 70만원`, { user: owner, room });
  check(() => { one(inMemo, "전체 월", "700,000"); onlyChange(before, fx, hid, "__total", 700000); assert(coffee()?.memo === "커피", `메모 ${coffee()?.memo}`); }, "4 수정 창 ‘내용’ 칸: ‘예산설정 70만원’ 은 예산이고 메모는 그대로");
  before = budgetMap(fx);
  const plainMemo = await say(fx, `${BOT} 예산 100만원`, { user: owner, room });
  check(() => assert(plainMemo.text.includes("01번 내용을 '예산 100만원'으로 변경했어요.") && coffee()?.memo === "예산 100만원" && budgetChanges(before, fx).length === 0, `${show(plainMemo.text)} — 메모 ${coffee()?.memo}`), "4 수정 창 ‘내용’ 칸: 정하는 말이 없는 ‘예산 100만원’ 은 예전처럼 메모 값(예산 그대로)");
  // Codex 처음 검토 P2-1: 예산 설정 단계가 열린 채 예산 명령으로 정하면 그 단계를 닫는다 — 다음 말을 옛 단계가 받지 않는다.
  const root = await say(fx, `${BOT} 예산설정`, { user: owner, room });
  check(() => assert(root.text.includes("어떤 예산을 설정할까요?") && flowRows(fx, owner).length === 1, `${show(root.text)} — 단계 줄 ${flowRows(fx, owner).length}`), "4 예산 단계: ‘예산설정’ 이 단계를 연다(단계 줄 하나 — 아래 단언의 대조)");
  before = budgetMap(fx);
  const direct = await say(fx, `${BOT} 예산설정 60만원`, { user: owner, room });
  check(() => { one(direct, "전체 월", "600,000"); onlyChange(before, fx, hid, "__total", 600000); }, "4 예산 단계: 열린 단계에서 ‘예산설정 60만원’ 은 전체 예산을 정한다");
  check(() => assert(flowRows(fx, owner).length === 0, show(flowRows(fx, owner))), "4 예산 단계: 예산을 정한 뒤 이 방의 예산 단계 줄이 없다");
  // 단계가 남았다면 옛 단계가 받을 단추 글(‘전체 월 예산’ — 단계의 첫 고르기)을 보내 본다.
  const after = await say(fx, `${BOT} 전체 월 예산`, { user: owner, room });
  check(() => assert(after.status === 200 && after.bubbles.length > 0 && !/얼마로 설정할까요/.test(after.text), show(after.text)), "4 예산 단계: 예산을 정한 뒤 단계가 닫혀 ‘전체 월 예산’ 을 옛 단계가 받지 않는다");
  // 이름 단계가 열린 채 보낸 예산 명령은 예산을 정하고 이름으로 쓰지 않는다 — 이름 단계는 남아 다음 말을 이름으로 받는다(앞 판의 단계 처리 그대로).
  const ask = await say(fx, `${BOT} 내 이름 설정`, { user: owner, room });
  check(() => assert(ask.text.includes("표시할 내 이름을 입력해 주세요"), show(ask.text)), "4 이름 단계: ‘내 이름 설정’ 이 이름을 묻는다");
  before = budgetMap(fx);
  const budgetInName = await say(fx, `${BOT} 예산설정 65만원`, { user: owner, room });
  check(() => { one(budgetInName, "전체 월", "650,000"); onlyChange(before, fx, hid, "__total", 650000); }, "4 이름 단계: ‘예산설정 65만원’ 은 예산이고 이름이 아니다");
  const name = await say(fx, `${BOT} 민지`, { user: owner, room });
  check(() => assert(name.text.includes("내 이름을 ‘민지’로 설정했어요"), show(name.text)), "4 이름 단계: 다음 말 ‘민지’ 를 이름으로 받는다");
});

await scene("단톡방: 예산 단계 닫기가 실패해도 예산 답은 그대로", async (fx) => {
  // Codex 재검토 P2: 예산을 저장한 뒤 단계 닫기(설정 줄 쓰기)만 실패하면 예전에는 답이 ‘저장됐는지 확인하지 못했어요’ 로 바뀌었다. 예산 답은 그대로이고 단계는 남는다.
  const owner = "v180-room-close", room = "v180-room-x";
  const hid = await openRoom(fx, owner, room);
  await say(fx, `${BOT} 예산설정`, { user: owner, room });
  check(() => assert(flowRows(fx, owner).length === 1, "단계 줄 없음"), "4 닫기 실패: 단계가 열려 있다(대조)");
  let failed = 0;
  const stop = intercept(({ url, method }) => {
    if (url.hostname === "mock.supabase.co" && method === "PATCH" && url.pathname.endsWith("/accountbook_settings") && String(url.searchParams.get("key") || "").startsWith("eq.kakao_flow_v215:")) { failed += 1; return failure(503); }
    return null;
  });
  const before = budgetMap(fx);
  let reply;
  try { reply = await say(fx, `${BOT} 예산설정 66만원`, { user: owner, room }); } finally { stop(); }
  check(() => { assert(failed >= 1, "닫기 쓰기가 일어나지 않았다(빈 돌기)"); assert(reply.bubbles.length === 1 && reply.bubbles[0] === setReply("전체 월", "660,000"), show(reply.text)); onlyChange(before, fx, hid, "__total", 660000); }, "4 닫기 실패: 예산 답·예산 줄이 그대로다");
  check(() => assert(flowRows(fx, owner).length === 1, "단계 줄이 없어졌다"), "4 닫기 실패: 단계는 남는다(잘못 쓰는 것 없음)");
  const cancel = await say(fx, `${BOT} 취소`, { user: owner, room });
  check(() => assert(cancel.bubbles.length > 0 && flowRows(fx, owner).length === 0, `${show(cancel.text)} — 단계 줄 ${flowRows(fx, owner).length}`), "4 닫기 실패: 뒤의 ‘취소’ 가 단계를 닫는다");
});

await scene("1:1: 붙여 쓴 꼴·정하는 말이 앞인 꼴", async (fx) => {
  let before = budgetMap(fx);
  const reply = await say(fx, "예산설정 식비 30만원", { user: HOME_USER });
  check(() => { assert(reply.added === 0 && reply.bubbles.length === 1 && reply.bubbles[0] === setReply("식비", "300,000"), show(reply.text)); onlyChange(before, fx, "house-home", "식비", 300000); }, "5 1:1: ‘예산설정 식비 30만원’ 은 고른 가계부(house-home)의 식비 예산 줄 하나(기록 없음)");
  before = budgetMap(fx);
  const total = await say(fx, "예산설정 70만원", { user: HOME_USER });
  check(() => { assert(total.added === 0 && total.bubbles[0]?.startsWith(setReply("전체 월", "700,000")), show(total.text)); onlyChange(before, fx, "house-home", "__total", 700000); }, "5 1:1: ‘예산설정 70만원’ 은 예전처럼 전체 예산");
  // 1:1 여러 건 글(줄마다 금액)은 예산 처리기가 먼저 받아도 앞 판처럼 줄마다 기록이다 — 예산 명령 읽기도 금액이 든 조각을 센다(조각을 세지 않으면 분류 안내로 끝나 택시가 저장되지 않는다).
  for (const [text, records] of [["예산설정 50만원\n택시 12000원", [["택시", 12000]]], ["예산설정 식비 30만원\n택시 13000원", [["택시", 13000]]]]) {
    before = budgetMap(fx);
    const multi = await say(fx, text, { user: HOME_USER });
    check(() => assert(multi.added === 2 && records.every(([memo, amount]) => multi.rows.some((row) => row.memo === memo && Number(row.amount) === amount)) && budgetChanges(before, fx).length === 0 && multi.bubbles[0]?.startsWith("✅ 새로 저장 2건"), `${show(multi.rows.map((row) => [row.memo, row.amount]))} — ${show(multi.text)}`), `5 1:1 여러 건: ${JSON.stringify(text)} 는 앞 판처럼 두 건 기록(예산 쓰기 없음)`);
  }
  // 처음 쓰는 사람의 첫 말이 예산 명령이면 개인 가계부를 만들어 지출로 저장하지 않는다(띄어 쓴 ‘예산 설정 50만원’ 과 같은 첫 안내).
  const households = fx.db.households.length;
  before = budgetMap(fx);
  const fresh = await say(fx, "예산설정 50만원", { user: "v180-new-user" });
  const control = await say(fx, "예산 설정 50만원", { user: "v180-new-user-2" });
  check(() => assert(fresh.added === 0 && fx.db.households.length === households && budgetChanges(before, fx).length === 0 && fresh.bubbles[0]?.includes("첫 기록을 보내면 바로 시작돼요"), show(fresh.text)), "5 1:1 처음 쓰는 사람: 가계부를 만들어 지출로 저장하지 않고 첫 안내");
  check(() => assert(control.bubbles.length > 0 && control.bubbles[0] === fresh.bubbles[0], `붙여 씀 ${show(fresh.text)} · 띄어 씀 ${show(control.text)}`), "5 1:1 처음 쓰는 사람: 답이 띄어 쓴 꼴과 같다");
});

// DB 호출 수 — 두 꼴을 따로 만든 픽스처에서 잰다(앞 요청의 캐시가 뒤 요청에 닿지 않게).
const callRuns = {};
for (const [name, text] of [["glued", "예산설정 50만원"], ["spaced", "예산 설정 50만원"]]) {
  await scene(`DB 호출 수: ${name}`, async (fx) => {
    const owner = `v180-calls-${name}`, room = `v180-calls-room-${name}`;
    const hid = await openRoom(fx, owner, room);
    const before = budgetMap(fx);
    const run = await say(fx, `${BOT} ${text}`, { user: owner, room });
    let ok = true;
    try { assert(run.added === 0 && run.bubbles.length === 1 && run.bubbles[0] === setReply("전체 월", "500,000")); onlyChange(before, fx, hid, "__total", 500000); } catch { ok = false; }
    callRuns[name] = { ...run, ok };
  });
}
check(() => assert(callRuns.glued?.ok && callRuns.spaced?.ok, show(Object.values(callRuns).map((run) => run.text))), "6 DB: 두 꼴 모두 예산을 정하고 기록하지 않는다(견줄 값이 실패한 요청의 수가 아니다)");
check(() => assert(["glued", "spaced"].every((name) => callRuns[name] && callRuns[name].callsBeforeReply > 0 && callRuns[name].callsBeforeReply <= callRuns[name].calls && callRuns[name].calls <= 50), show(Object.entries(callRuns).map(([name, run]) => [name, run.callsBeforeReply, run.calls]))), "6 DB: 두 꼴 모두 0 < 답 전 ≤ 전체 ≤ 50");
check(() => assert(callRuns.glued.calls <= callRuns.spaced.calls && callRuns.glued.callsBeforeReply <= callRuns.spaced.callsBeforeReply, `붙여 씀 ${callRuns.glued.callsBeforeReply}/${callRuns.glued.calls} · 띄어 씀 ${callRuns.spaced.callsBeforeReply}/${callRuns.spaced.calls}`), "6 DB: 붙여 쓴 꼴의 호출 수(답 전·전체) ≤ 띄어 쓴 꼴");

if (failures.length) {
  console.error(`V22.9.180 예산 명령 검사 실패 ${failures.length}건:`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
done();
