// 카카오 기록 해석·저장 직전 안전망의 네 결함 검사(2026-12-02 점검 1·2·3·11번 — kakao/request-guards.js kakaoGuardNotDoneV229153·kakaoGuardTwoDatesV229153·
// kakaoGuardMoreV229153, nlu/transaction-parser.js AB_CARD_DIGITS_AMOUNT_V229153).
//  1번 not_done: 마지막 금액 바로 뒤가 하지 않았다는 서술어뿐인 말(‘점심 9000원 결제 안 했어’·‘운동화 80000원 사지 않았어’)은 저장하지 않고 되묻는다.
//  2번 카드 끝자리: 카드사 이름 + ‘카드’ + 네 자리 + (‘결제’·‘승인’ +) 단위를 붙인 금액 꼴이면 끝자리가 0 이어도 끝자리를 뗀다(‘삼성카드 1230 결제 5000원’ → 5,000원 한 건).
//  3번 intent·repeat·list_price: 하려던 금액(‘10만원 보내려다가 …’)·‘씩 + 횟수’(‘7천원씩 두 번 결제’)·할인 전 가격(‘12만원짜리 운동화 50% 할인해서 샀어’)은 되묻는다.
//  11번 two_dates: 한 기록의 금액 앞에 다른 날을 뜻하는 날짜 말이 둘이면(‘어제 본 신발 오늘 8만원에 샀어’) 날을 고르지 않고 되묻는다.
//  그대로 저장할 말(KEEP): 꼴이 하나라도 다른 말은 예전처럼 저장한다 — 맞게 저장되던 말과, 이 판이 넓히지 않은 꼴(카드사 이름 없는 ‘카드 1230 …’·단위 없는 뒤 금액).
//  장면: 응답 예산을 넘긴 늦은 답(늦은 답 글과 뒤에서 끝난 저장이 맞는지), 다른 날의 시계(답의 날짜), 판정 시간(길이 4배에 8배 이하).
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-02 12:00 KST(점검 보고의 날). 판 이름 글자는 적지 않는다.
// 바탕 코드(이 고침 전)에서는 BLOCK·FIX 단언이 실패한다(틀린 값을 저장한다). KEEP 은 그 코드도 같게 저장한다 — 지나치게 막거나 넓히지 않는지 지키는 단언이다.
import crypto from "node:crypto";
import { performance } from "node:perf_hooks";
import { app, BASE, counter, fixture, intercept, putSetting, withClock, withoutRoomMention } from "./lib-audit-v22934.mjs";

const TODAY = "2026-12-02";
const SECRET = "validate-v229153-kakao-parse-secret";
const USER = "kakao_login:2265";
const roomKey = (id) => crypto.createHash("sha256").update(`v229153-kakao-parse-room-${id}`).digest("hex");
const { ok, eq, done } = counter("카카오 기록 해석 네 결함(하지 않은 말·카드 끝자리·하려던 금액·횟수·할인 전 가격·날짜 말 둘) 검사 통과");
const failures = [];
const check = (fn, label) => { try { fn(); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 300)}`); } };

const KEEP_GLOBALS = new Set(["__AB_QA_FIXED_NOW_MS", "__AB_CATEGORY_TABLE_ABSENT_UNTIL"]);
function resetIsolateState() {
  for (const name of Object.keys(globalThis)) {
    if (!name.startsWith("__AB_") || KEEP_GLOBALS.has(name)) continue;
    const value = globalThis[name];
    if (value instanceof Map || value instanceof Set) value.clear();
    else if (Array.isArray(value)) value.length = 0;
  }
}
const clearGuards = () => { for (const name of ["__AB_SKILL_RATE_BUCKETS", "__AB_TRAFFIC_BUCKETS", "__AB_KAKAO_REPEAT_GUARD", "__AB_KAKAO_INFLIGHT"]) globalThis[name]?.clear?.(); };
const payloadFor = (utterance, room) => {
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: USER, type: "botUserKey", properties: { botUserKey: USER } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  return { bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] };
};
const textOf = (body) => (body?.template?.outputs || []).map((o) => o.simpleText?.text || [o.textCard?.title, o.textCard?.description].filter(Boolean).join("\n") || "").join("\n");
async function say(fx, utterance, room) {
  clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += 60_000;
  const jobs = [];
  const response = await app.fetch(new Request(`${BASE}/skill`, {
    method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET }, body: JSON.stringify(payloadFor(utterance, room)),
  }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const raw = await response.text();
  for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  let body = null;
  try { body = JSON.parse(raw); } catch (_) {}
  // 1:1 은 바로가기(quickReplies), 단톡방은 같은 단추가 textCard 세로 버튼으로 나간다. 단톡방 답의 봇 부르기·끝 한 줄은 떼고 1:1 과 같은 글로 견준다.
  const buttons = (body?.template?.outputs || []).flatMap((o) => o?.textCard?.buttons || []);
  const replies = [...(body?.template?.quickReplies || []), ...buttons];
  return { text: body ? (room ? withoutRoomMention(textOf(body)) : textOf(body)) : raw.slice(0, 300), labels: replies.map((q) => q.label), result: response.headers.get("x-accountbook-nlu-result") || "" };
}
const view = (r) => [String(r.transaction_date), Number(r.amount), r.type === "income" ? "i" : "e"].join("|");
// 사례 하나: 새 픽스처, 방 경로는 ‘시작’ 으로 방 가계부를 먼저 만든다. late: 응답 예산 200ms + 픽스처 DB 요청마다 150ms 지연으로 늦은 답(kakaoDeferredReply) 길.
async function run(id, path, turns, { late = false, day = TODAY } = {}) {
  return withClock(day, () => fixture(async (fx) => {
    resetIsolateState();
    fx.env.KAKAO_SKILL_SECRET = SECRET;
    putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
    const room = path === "room" ? roomKey(id) : "";
    if (room) await say(fx, "시작", room);
    const seed = new Map(fx.db.transactions.map((r) => [r.id, JSON.stringify(r)]));
    const replies = [], addedPerTurn = [];
    const restore = late ? intercept(async () => { await new Promise((resolve) => setTimeout(resolve, 150)); return null; }) : () => {};
    if (late) fx.env.KAKAO_RESPONSE_BUDGET_MS = "200";
    try {
      for (const turn of turns) {
        const before = new Set(fx.db.transactions.map((r) => r.id));
        replies.push(await say(fx, turn, room));
        addedPerTurn.push(fx.db.transactions.filter((r) => !before.has(r.id)).map(view));
      }
    } finally {
      restore();
      delete fx.env.KAKAO_RESPONSE_BUDGET_MS;
    }
    const touchedSeed = [...seed].filter(([rid, sig]) => { const now = fx.db.transactions.find((r) => r.id === rid); return !now || JSON.stringify(now) !== sig; }).length;
    return { replies, addedPerTurn, touchedSeed };
  }));
}

const e = (amount, date = TODAY) => `${date}|${amount}|e`;
const ONE = ["오늘기록"];
const BROWSE = ["오늘기록", "이번달요약"];
const TEXT = {
  not_done: (said) => `‘${said}’ 부분이 아직 쓰거나 받지 않은 돈으로 보여서 기록하지 않았어요.\n이미 쓰거나 받은 돈이면 ‘커피 4500원’처럼 보내 주세요.\n미리 적어 둘 거면 ‘내일 관리비 187000원’처럼 날짜를 붙여 주세요.`,
  two_dates: (w1, d1, w2, d2) => `날짜로 보이는 말이 둘(‘${w1}’ ${d1}, ‘${w2}’ ${d2})이라 어느 날 기록인지 몰라 저장하지 않았어요.\n그날 날짜 하나만 넣어 다시 보내 주세요.\n예: 어제 편의점 3500원`, // 예시 줄은 고정 글(관제가 빼는 예시 줄에 새 보간식을 두지 않는다)
  intent: (word, amount) => `‘${word}’ 앞의 금액(${amount})은 하려던 금액으로 보여서 저장하지 않았어요.\n실제로 쓰거나 보낸 금액만 다시 보내 주세요.\n예: 편의점 6800원`,
  repeat: (phrase) => `‘${phrase}’처럼 같은 금액을 여러 번 낸 말로 보여서 저장하지 않았어요.\n모두 더한 금액으로 다시 보내 주세요.\n예: 버스비 2800원`,
  list_price: (amount) => `할인 전 가격으로 보이는 금액(${amount})이 기록으로 읽혀서 저장하지 않았어요.\n실제로 낸 금액만 다시 보내 주세요.\n예: 다이소 7000원`,
};
// 막는 말: [가족, 보낸 말, 답 글, 단추]. 바탕 코드는 모두 한 건 이상 저장한다(괄호 안은 바탕 코드가 저장하던 값).
const BLOCK = [
  ["not_done", "점심 9000원 결제 안 했어", TEXT.not_done("결제 안 했어"), BROWSE], // 9,000원
  ["not_done", "운동화 80000원 사지 않았어", TEXT.not_done("사지 않았어"), BROWSE], // 80,000원
  ["not_done", "운동화 80000원 사지 못했어", TEXT.not_done("사지 못했어"), BROWSE],
  ["not_done", "관리비 15만원 아직 안 냈어", TEXT.not_done("안 냈어"), BROWSE],
  ["not_done", "택시 15000원 결제 못 했어", TEXT.not_done("결제 못 했어"), BROWSE],
  ["not_done", "커피 4500원 안 샀어ㅋㅋ", TEXT.not_done("안 샀어"), BROWSE],
  ["not_done", "점심 9000원 결제 안 했어?", TEXT.not_done("결제 안 했어"), BROWSE], // 물음표가 붙어도(붙여 쓴 ‘결제안했어?’ 는 예전부터 묻는 말 안내다)
  ["not_done", "점심 9000원 결제안했어", TEXT.not_done("결제안했어"), BROWSE],
  ["not_done", "점심 9000원 커피 4500원 결제 안 했어", TEXT.not_done("결제 안 했어"), BROWSE], // 두 건(13,500원)
  ["not_done", "월세 50만원은 아직 이체를 하지 않았어", TEXT.not_done("이체를 하지 않았어"), BROWSE],
  ["two_dates", "어제 본 신발 오늘 8만원에 샀어", TEXT.two_dates("어제", "12월 1일", "오늘", "12월 2일"), ONE], // 12-01 80,000원
  ["two_dates", "어제 시킨 치킨 오늘 도착 2만원", TEXT.two_dates("어제", "12월 1일", "오늘", "12월 2일"), ONE],
  ["two_dates", "모레 소개팅이라 오늘 니트 69000원 샀어", TEXT.two_dates("모레", "12월 4일", "오늘", "12월 2일"), ONE], // 12-04
  ["two_dates", "그제 주문한 책 어제 받음 16800원", TEXT.two_dates("그제", "11월 30일", "어제", "12월 1일"), ONE],
  ["two_dates", "어제 오늘 이틀 동안 택시비 3만원", TEXT.two_dates("어제", "12월 1일", "오늘", "12월 2일"), ONE],
  ["intent", "10만원 보내려다가 1만원만 보냈어", TEXT.intent("보내려다가", "10만원"), ONE], // 두 건(110,000원)
  ["intent", "5만원 쓰려다 3만원만 씀", TEXT.intent("쓰려다", "5만원"), ONE],
  ["intent", "10만원 이체하려고 했는데 5만원만 보냄", TEXT.intent("이체하려고 했", "10만원"), ONE],
  ["intent", "커피 4500원 사려다가 참았다", TEXT.intent("사려다가", "4500원"), ONE], // 4,500원
  ["intent", "용돈 1만 2천원 친구한테 보내려던 거 취소함", TEXT.intent("보내려던", "1만 2천원"), ONE],
  ["intent", "5만원 내려다가 3만원만 냈어", TEXT.intent("내려다가", "5만원"), ONE], // 두 건(80,000원)
  ["repeat", "7천원씩 두 번 결제", TEXT.repeat("7천원씩 두 번"), ONE], // 7,000원 한 건
  ["repeat", "버스비 1400원씩 두 번", TEXT.repeat("1400원씩 두 번"), ONE],
  ["repeat", "택시비 12000원씩 3번 냄", TEXT.repeat("12000원씩 3번"), ONE],
  ["list_price", "12만원짜리 운동화 50% 할인해서 샀어", TEXT.list_price("12만원"), ONE], // 120,000원
  ["list_price", "운동화 12만원 50% 할인해서 샀어", TEXT.list_price("12만원"), ONE],
  ["list_price", "정가 39000원짜리 티셔츠 할인해서 27300원에 삼", TEXT.list_price("39000원"), ONE], // 두 건(66,300원)
  ["list_price", "미용실 펌 원래 120000 → 첫방문할인으로 결제 84000원", TEXT.list_price("120000"), ONE],
  ["list_price", "올리브영 35000원 20%할인 받음", TEXT.list_price("35000원"), ONE],
  ["list_price", "패딩 15만원 반값에 삼", TEXT.list_price("15만원"), ONE],
];
// 고친 말(2번): 저장하는 기록. 바탕 코드는 카드 끝자리까지 한 건 더 저장한다(‘삼성카드 1230 결제 5000원’ → 1,230원·5,000원).
const FIX = [
  ["삼성카드 1230 결제 5000원", [e(5000)]],
  ["삼성카드 1230 5000원", [e(5000)]],
  ["삼성카드 1234 5000원", [e(5000)]],
  ["국민카드 2210 승인 5만원", [e(50000)]],
  ["KB국민카드 7700 결제 12,000원", [e(12000)]],
  ["신한체크카드 4500 결제 1만2천원 점심", [e(12000)]],
  ["삼성카드 4400 4만원쯤 장봄", [e(40000)]],
  ["삼성카드 1230 결제 5천", [e(5000)]],
  // 꼴(카드사 이름 + 카드 + 네 자리 + 단위 붙은 금액)이 그대로면 네 자리가 둥근 수여도 뗀다 — 바탕 코드는 5,000원·3,000원 두 건.
  ["신한카드 5000 3000원", [e(3000)]],
];
// 그대로 저장할 말: [가족, 보낸 말, 기록]. 바탕 코드와 같은 값이다.
const KEEP = [
  ["not_done", "점심 9000원 결제했어", [e(9000)]],
  ["not_done", "점심 9000원 결제 안 하고 현금으로 냄", [e(9000)]],
  ["not_done", "점심 9000원 결제 안 했는데 현금으로 냄", [e(9000)]], // 서술어 뒤에 말이 더 있으면 꼴이 아니다
  ["not_done", "@말해가계부 다이소 1만 2백원 ㅋㅋ 별거 안 샀는데", [e(10200)]],
  ["not_done", "타이어 펑크 수리 1만원 ㅋㅋ 다행히 교체는 안함", [e(10000)]],
  ["not_done", "점심 9000원 결제했어 커피는 안 샀어", [e(9000)]],
  ["not_done", "치킨 20000원 아직 안 먹었어", [e(20000)]],
  ["not_done", "택시비 2만원 안되게 나왔어요", [e(20000)]],
  ["not_done", "내일 관리비 15만원 아직 안 냈어", [e(150000, "2026-12-03")]], // 미리 적어 두는 앞날 기록
  ["not_done", "얘들아 나 오늘 점심 11000원 냄 ㄹㅇ 비싸지 않냐?", [e(11000)]],
  ["card", "삼성카드 1234 결제 5000원", [e(5000)]], // V22.9.94 규칙 그대로
  ["card", "신한카드 5000", [e(5000)]],
  ["card", "신한카드 5000 국민카드 3000원", [e(5000), e(3000)]],
  ["card", "신한카드 5000 결제 점심 3000원", [e(5000), e(3000)]],
  ["card", "농협카드 3000 커피", [e(3000)]],
  // 이 판이 넓히지 않은 꼴(예전 그대로): 카드사 이름 없는 ‘카드’, 단위 없는 뒤 금액.
  ["card", "카드 1230 결제 5000원", [e(1230), e(5000)]],
  ["card", "어제 삼성카드 2210 주유 55000", [e(2210, "2026-12-01"), e(55000, "2026-12-01")]],
  ["card", "삼성카드 1230 결제 5000", [e(1230), e(5000)]],
  ["card", "삼성카드 2210 5000", [e(2210), e(5000)]],
  ["two_dates", "어제 점심 12000원 오늘 택시 8000원", [e(12000, "2026-12-01"), e(8000)]],
  ["two_dates", "어제 커피 4500 오늘 택시 8000", [e(4500, "2026-12-01"), e(8000)]],
  ["two_dates", "어제 치킨 23000\n오늘 커피 4800", [e(23000, "2026-12-01"), e(4800)]],
  ["two_dates", "오늘 산 신발 8만원 어제 본 거", [e(80000)]],
  ["two_dates", "택시 8000 어제도 탔는데 오늘 또 탐", [e(8000)]],
  ["two_dates", "어젯밤 어제 택시 15000원", [e(15000, "2026-12-01")]],
  ["two_dates", "어제 넷플 17000원 결제됨 해지한다는 거 또 까먹음 내일 꼭 해야지", [e(17000, "2026-12-01")]],
  ["intent", "점심 김치찌개 시키려다 메뉴 바꿔서 제육 9000원", [e(9000)]],
  ["intent", "한두 개만 사려다 다이소에서 11000원 씀", [e(11000)]],
  ["intent", "택배 기사님이 3층까지 올려다 주셔서 음료값 3000원 드렸다", [e(3000)]],
  ["intent", "택시비 15000원 친구 데려다 주고 옴", [e(15000)]], // ‘데려다 주다’ 는 하려던 말이 아니다
  ["intent", "보내려고 했던 택배 결국 보냄 택배비 4000원", [e(4000)]],
  ["repeat", "3만원씩 12회 할부", [e(30000)]],
  ["list_price", "50% 할인해서 운동화 6만원에 샀어", [e(60000)]],
  ["list_price", "20%할인 받아서 신발 79000", [e(79000)]],
  ["list_price", "타임세일 할인 받아 신발 79000", [e(79000)]],
  ["list_price", "아이폰15 할인 받아서 120만원", [e(1200000)]],
  ["list_price", "GS25 반값택배 1600, 메가커피 아샷추 3000", [e(1600), e(3000)]],
  ["list_price", "2만원짜리 수박 할인마트에서 삼", [e(20000)]],
];

for (const path of ["direct", "room"]) {
  for (const [kind, utterance, text, labels] of BLOCK) {
    const r = await run(`${kind}-${utterance}`, path, [utterance]);
    const reply = r.replies[0];
    check(() => eq(r.addedPerTurn[0].length, 0, `${path} [${kind}] ‘${utterance}’: 저장 없음 — ${JSON.stringify(r.addedPerTurn[0])}`), "block");
    check(() => eq(reply.text, text, `${path} [${kind}] ‘${utterance}’: 안내 글`), "block");
    check(() => eq(JSON.stringify(reply.labels), JSON.stringify(labels), `${path} [${kind}] ‘${utterance}’: 단추`), "block");
    check(() => ok(!/https?:\/\/|www\./.test(reply.text), `${path} [${kind}] ‘${utterance}’: 글에 주소 없음`), "block");
    check(() => eq(r.touchedSeed, 0, `${path} [${kind}] ‘${utterance}’: 예전 기록 그대로`), "block");
  }
  for (const [utterance, rows] of FIX) {
    const r = await run(`fix-${utterance}`, path, [utterance]);
    check(() => eq(JSON.stringify([...r.addedPerTurn[0]].sort()), JSON.stringify([...rows].sort()), `${path} [card] ‘${utterance}’: 카드 끝자리를 떼고 저장 — ${r.replies[0].text.split("\n")[0].slice(0, 60)}`), "fix");
  }
  for (const [kind, utterance, rows] of KEEP) {
    const r = await run(`keep-${kind}-${utterance}`, path, [utterance]);
    check(() => eq(JSON.stringify([...r.addedPerTurn[0]].sort()), JSON.stringify([...rows].sort()), `${path} [${kind}] ‘${utterance}’: 그대로 저장 — ${r.replies[0].text.split("\n")[0].slice(0, 60)}`), "keep");
  }
  // 되묻는 답대로 다시 보낸 말은 저장된다(날짜 하나·실제 금액 하나).
  {
    const r = await run("again-two-dates", path, ["어제 본 신발 오늘 8만원에 샀어", "오늘 신발 8만원"]);
    check(() => eq(JSON.stringify(r.addedPerTurn), JSON.stringify([[], [e(80000)]]), `${path} 날짜 말 둘 → 날짜 하나로 다시 보낸 말은 저장`), "again");
    const p = await run("again-list-price", path, ["12만원짜리 운동화 50% 할인해서 샀어", "운동화 6만원"]);
    check(() => eq(JSON.stringify(p.addedPerTurn), JSON.stringify([[], [e(60000)]]), `${path} 할인 전 가격 → 낸 금액으로 다시 보낸 말은 저장`), "again");
  }
  // 다른 날의 시계: 답의 날짜는 그 요청의 오늘에서 센다(12월 1일에 보낸 말은 11월 30일·12월 1일).
  {
    const r = await run("other-day", path, ["어제 본 신발 오늘 8만원에 샀어"], { day: "2026-12-01" });
    check(() => ok(r.addedPerTurn[0].length === 0 && r.replies[0].text === TEXT.two_dates("어제", "11월 30일", "오늘", "12월 1일"), `${path} 12월 1일의 날짜 말 둘 — ${JSON.stringify(r.replies[0].text.slice(0, 60))}`), "day");
  }
  // 기존 안전망이 먼저다: 고치는 말이 함께 든 말은 고치기 안내다.
  {
    const r = await run("order-edit", path, ["점심 9000원 결제 안 했어 지워줘"]);
    check(() => ok(r.addedPerTurn[0].length === 0 && r.replies[0].text.startsWith("기록을 고치거나 지우려는 말로 보여서"), `${path} 고치는 말이 먼저 — ${JSON.stringify(r.replies[0].text.slice(0, 40))}`), "order");
  }
  // 장면: 응답 예산을 넘긴 늦은 답도 같은 되묻기이고 저장이 없다. 저장되는 말은 ‘늦어지고 있어요’ 뒤에 저장된다.
  const LATE = [["점심 9000원 결제 안 했어", TEXT.not_done("결제 안 했어"), []], ["어제 본 신발 오늘 8만원에 샀어", TEXT.two_dates("어제", "12월 1일", "오늘", "12월 2일"), []],
    ["10만원 보내려다가 1만원만 보냈어", TEXT.intent("보내려다가", "10만원"), []], ["7천원씩 두 번 결제", TEXT.repeat("7천원씩 두 번"), []],
    ["12만원짜리 운동화 50% 할인해서 샀어", TEXT.list_price("12만원"), []], ["삼성카드 1230 결제 5000원", "기록 저장 확인이 조금 늦어지고 있어요", [e(5000)]],
    ["점심 9000원 결제했어", "기록 저장 확인이 조금 늦어지고 있어요", [e(9000)]]];
  for (const [said, head, rows] of LATE) {
    const r = await run(`late-${said}`, path, [said], { late: true });
    const reply = r.replies[0];
    check(() => ok(reply.result === "deferred" && reply.text.startsWith(head), `${path} 늦은 답 ‘${said}’: ${reply.result} — ${JSON.stringify(reply.text.slice(0, 50))}`), "late");
    check(() => eq(JSON.stringify(r.addedPerTurn[0]), JSON.stringify(rows), `${path} 늦은 답 ‘${said}’: 뒤 작업이 끝난 뒤 기록`), "late");
  }
}

// 판정 시간: 같은 씨앗을 되풀이한 350자·1,400자 글(1,500자 상한 아래)의 판정 시간 비가 8배 이하(길이 4배 — 제곱이면 16배). 새 꼴이 끝까지 도는 씨앗을 고른다.
const GUARD_URL = new URL("../src/modules/kakao/request-guards.js", import.meta.url).href;
const { kakaoRecordGuardV229120: guardFn } = await import(GUARD_URL);
// 금액 자리가 많은데 아무 꼴도 맞지 않는 씨앗(‘1000 ’·‘정가 1000 ’·‘어제 ’)이 모든 자리를 끝까지 본다. 꼴이 맞는 씨앗은 첫 자리에서 멈춘다.
const TIME_SEEDS = ["1만원 보내려다가 ", "1000원씩 두 번 ", "1000원짜리 할인 ", "1000 20% 할인 ", "어제 오늘 ", "어제 ", "결제 안 했어 ", "아직 ", "1000 ", "1000원 ", "려다 ", "씩 ", "반값 ", "정가 1000 ", "1만 2천 ", "할인 "];
const TIME_FLOOR_MS = 0.05;
const timeRows = (text) => [{ transaction_date: TODAY, amount: 1000, type: "expense", memo: text.slice(0, 160), raw_text: text.slice(0, 300) }];
function guardTime(text) {
  const rows = timeRows(text);
  guardFn(text, rows, TODAY);
  const started = performance.now();
  guardFn(text, rows, TODAY);
  const reps = Math.max(1, Math.min(64, Math.ceil(2 / Math.max(performance.now() - started, 0.001))));
  let best = Infinity;
  for (let batch = 0; batch < 5; batch += 1) {
    const at = performance.now();
    for (let i = 0; i < reps; i += 1) guardFn(text, rows, TODAY);
    best = Math.min(best, (performance.now() - at) / reps);
  }
  return best;
}
const timeBody = (seed, n) => seed.repeat(Math.ceil(n / seed.length)).slice(0, n);
// 두 꼴: 끝에 금액이 있는 글(모든 가족이 돈다)과 금액 하나 뒤에 씨앗이 길게 이어지는 글(1번의 꼬리 판정이 가장 긴 꼬리를 본다).
const TIME_SHAPES = [["끝 금액", (body) => `커피 1000원 ${body} 빵 3000`], ["긴 꼬리", (body) => `커피 1000원 ${body}`]];
for (const [label, shape] of TIME_SHAPES) {
  for (const seed of TIME_SEEDS) {
    let short = guardTime(shape(timeBody(seed, 350)));
    let long = guardTime(shape(timeBody(seed, 1400)));
    // 다른 일에 밀린 한 구간의 잡음으로 실패하지 않게, 기준을 넘으면 두 번까지 다시 재어 가장 짧은 값을 쓴다(길이의 제곱이면 다시 재도 넘는다).
    for (let again = 0; again < 2 && Math.max(long, TIME_FLOOR_MS) > 8 * Math.max(short, TIME_FLOOR_MS); again += 1) {
      short = Math.min(short, guardTime(shape(timeBody(seed, 350))));
      long = Math.min(long, guardTime(shape(timeBody(seed, 1400))));
    }
    check(() => ok(Math.max(long, TIME_FLOOR_MS) <= 8 * Math.max(short, TIME_FLOOR_MS), `${label} 씨앗 ${JSON.stringify(seed)}: 1,400자 ${long.toFixed(3)} ms 가 350자 ${short.toFixed(3)} ms 의 8배 이하(길이 4배, 제곱이면 16배)`), "time");
  }
}

if (failures.length) {
  console.error(`실패 ${failures.length}건:`);
  for (const line of failures.slice(0, 80)) console.error(`  - ${line}`);
  process.exit(1);
}
done();
