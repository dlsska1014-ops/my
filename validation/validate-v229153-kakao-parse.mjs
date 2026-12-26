// 카카오 기록 해석·저장 직전 안전망의 결함 검사(2026-12-02 점검 1·2·3·11번과 그 고침의 Codex 처음 검토 — kakao/request-guards.js kakaoGuardNewV229153,
// nlu/transaction-parser.js cardDigitsShapesV229153·cardDigitsCutV229153, runtime/ops-telemetry.js record_guard, nlu/date-payment.js withKstNowAtV229153).
//  카드 끝 번호(2번): 카드사 이름 + ‘카드’ + 네 자리 + 빈칸 + (‘결제’·‘승인’ +) 단위 붙은 금액 꼴. ‘결제’·‘승인’ 이 있고 같은 거래 조각(그 금액 끝에서 다음 꼴·쉼표·
//    세미콜론·가운뎃점·띄운 빗금·줄 바꿈·문장 끝·이음말 앞까지)에 다른 결제수단·합계 말이 없으면 네 자리를 떼고(‘삼성카드 1230 결제 5000원’ → 5,000원 한 건, 빈칸 둘·탭도),
//    그 밖에 네 자리가 기록 금액으로 남으면 되묻는다(card_digits — ‘신한카드 5000 3000원’). ‘결제’·‘승인’ 없이 같은 조각에 다른 결제수단만 오는 복합 결제(‘점심 신한카드
//    5000 3000원은 현금으로 냄’)는 바탕 코드와 같게 저장한다(금액·결제수단까지). 합계 말이 있으면 떼지 않고, 해석기가 합계를 뺐으면 그대로 둔다(‘… 합 8000원’).
//  not_done(1번): 받은 글을 해석기처럼 줄·문장·조각으로 나눠, 금액 바로 뒤의 하지 않았다는 서술어나 금액 없는 줄·조각·문장의 그 서술어(바로 앞 금액의 말)를 묻는다.
//    금액이 있는 줄이 그 말로 시작하면 새 거래다(‘점심 9000원⏎결제 안 하고 현금으로 4500원 냄’). 앞날 기록의 금액은 보지 않는다.
//  two_dates(11번): 한 기록의 금액 앞에 다른 날을 뜻하는 날짜 말이 둘이면 묻는다(‘오늘은’·‘오늘도’ 처럼 조사가 붙어도).
//  intent·repeat·list_price(3번): 해석기가 금액으로 인정한 자리(‘만원’·‘십이만원’ 포함)만 본다. ‘데려다’·‘2회차’·‘할인된 가격에’(뒤 금액이 없을 때)·다른 줄의 할인 말·
//    앞 거래의 할부는 아니다. 정가 표시 금액 뒤 쉼표·‘하고’ 로 이어진 같은 줄 조각의 할인 말과 지급 금액은 같은 묶음이다.
//  예전 안전망 답(계획·범위·통화·…)은 글이 그대로이고 새 판정보다 먼저다. 저장하지 않고 되묻는 안전망 답은 1:1·단톡방 모두 응답 결과 머리글이 clarify 다.
//  장면: 응답 예산을 넘긴 늦은 답, 자정을 넘긴 늦은 답(받은 때의 날로 판정·확인 단추), 본문을 읽는 사이 자정을 넘긴 말(본 처리도 받은 때의 날), 날짜를 적은 변경
//  명령의 늦은 답, 다른 날의 시계, 판정 시간(실제 여러 줄 글 — 100줄 안팎, 해석기가 읽은 행)과 해석+판정 시간(한 줄 승인 40건 안팎·여러 줄 88줄 안팎).
//  적용 3(Codex 재검토)의 재현 문장은 1:1·단톡방·단톡방에서 ‘@말해가계부 ’ 를 붙여 부른 말 세 경로로 본다. 단추는 표시 이름과 보내는 명령을 함께 본다.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-02 12:00 KST(점검 보고의 날). 판 이름 글자는 적지 않는다.
// 바탕 코드(이 고침 전)에서는 BLOCK·FIX·머리글 단언이 실패한다(틀린 값을 저장하거나 ok 로 센다). KEEP·METHOD 는 그 코드도 같게 저장한다 — 지나치게 막지 않는지 지키는 단언이다.
import crypto from "node:crypto";
import { performance } from "node:perf_hooks";
import { app, BASE, counter, fixture, intercept, putSetting, withClock, withoutRoomMention } from "./lib-audit-v22934.mjs";

const TODAY = "2026-12-02";
const SECRET = "validate-v229153-kakao-parse-secret";
const USER = "kakao_login:2265";
const roomKey = (id) => crypto.createHash("sha256").update(`v229153-kakao-parse-room-${id}`).digest("hex");
const { ok, eq, done } = counter("카카오 기록 해석 결함(카드 끝 번호·하지 않은 말·날짜 말 둘·하려던 금액·횟수·할인 전 가격·되묻기 결과·자정 늦은 답) 검사 통과");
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
async function say(fx, utterance, room, { tick = 60_000, slowBody = false } = {}) {
  clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += tick;
  const jobs = [];
  const json = JSON.stringify(payloadFor(utterance, room));
  // slowBody: 요청 본문을 읽을 때 시계가 1초 흐른다(받은 때와 본문을 읽은 뒤가 다른 날 — 적용 3). highWaterMark 0 — 만들 때 미리 당겨 읽으면 받은 때부터 시계가 흐른다.
  let pulled = false;
  const body = slowBody ? new ReadableStream({
    pull(controller) {
      if (pulled) { controller.close(); return; }
      pulled = true;
      globalThis.__AB_QA_FIXED_NOW_MS += 1000;
      controller.enqueue(new TextEncoder().encode(json));
    },
  }, { highWaterMark: 0 }) : json;
  const response = await app.fetch(new Request(`${BASE}/skill`, {
    method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET }, body, ...(slowBody ? { duplex: "half" } : {}),
  }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const raw = await response.text();
  for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (_) {}
  // 1:1 은 바로가기(quickReplies), 단톡방은 같은 단추가 textCard 세로 버튼으로 나간다. 단톡방 답의 봇 부르기·끝 한 줄은 떼고 1:1 과 같은 글로 견준다.
  const buttons = (parsed?.template?.outputs || []).flatMap((o) => o?.textCard?.buttons || []);
  const replies = [...(parsed?.template?.quickReplies || []), ...buttons];
  return {
    text: parsed ? (room ? withoutRoomMention(textOf(parsed)) : textOf(parsed)) : raw.slice(0, 300),
    labels: replies.map((q) => q.label),
    buttons: replies.map((q) => `${q.label}→${q.messageText ?? q.webLinkUrl ?? ""}`), // 표시 이름 → 누르면 보내는 명령
    result: response.headers.get("x-accountbook-nlu-result") || "",
    pulled,
  };
}
const sent = (labels) => JSON.stringify(labels.map((label) => `${label}→${label}`)); // 이름 그대로 보내는 단추들
const view = (r) => [String(r.transaction_date), Number(r.amount), r.type === "income" ? "i" : "e"].join("|");
const viewMethod = (r) => `${view(r)}|${r.payment_method || "-"}`;
// 사례 하나: 새 픽스처, 방 경로는 ‘시작’ 으로 방 가계부를 먼저 만든다. path: direct(1:1)·room(단톡방)·mention(단톡방에서 글 앞에 ‘@말해가계부 ’ 를 붙여 부른 말).
// late: 응답 예산 200ms + 픽스처 DB 요청마다 150ms 지연으로 늦은 답(kakaoDeferredReply) 길.
// midnight: 그 말을 한국 시각 12-31 23:59:59.900 에 받고, 첫 DB 요청에서 시계가 1초 흘러 자정을 넘긴다(늦은 답은 다음 날에 만든다).
// midnightBody: 받은 때는 같고 요청 본문을 읽는 사이 시계가 1초 흘러 자정을 넘긴다(본 처리도 받은 때로 해석하는지 — 적용 3). fast 면 응답 예산·DB 지연 없이 바로 답한다.
// lunch: 그 말 앞에 같은 날 ‘점심 9000원’ 을 먼저 저장한다(번호를 적은 변경 명령용 — 자정 장면이면 12-31 낮에).
async function run(id, path, turns, { late = false, day = TODAY, midnight = false, midnightBody = false, fast = false, lunch = false } = {}) {
  const atMidnight = midnight || midnightBody;
  return withClock(atMidnight ? "2026-12-31" : day, () => fixture(async (fx) => {
    resetIsolateState();
    fx.env.KAKAO_SKILL_SECRET = SECRET;
    putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
    const room = path === "direct" ? "" : roomKey(id);
    const said = (text) => (path === "mention" ? `@말해가계부 ${text}` : text);
    if (room) await say(fx, said("시작"), room);
    if (lunch) await say(fx, said("점심 9000원"), room);
    const seed = new Map(fx.db.transactions.map((r) => [r.id, JSON.stringify(r)]));
    const replies = [], addedPerTurn = [], methodsPerTurn = [];
    let bumped = !midnight;
    if (atMidnight) globalThis.__AB_QA_FIXED_NOW_MS = Date.UTC(2026, 11, 31, 14, 59, 59, 900);
    const slow = late || midnight || (midnightBody && !fast);
    const restore = slow ? intercept(async () => {
      if (!bumped) { bumped = true; globalThis.__AB_QA_FIXED_NOW_MS += 1000; }
      await new Promise((resolve) => setTimeout(resolve, 150));
      return null;
    }) : () => {};
    if (slow) fx.env.KAKAO_RESPONSE_BUDGET_MS = "200";
    try {
      for (const turn of turns) {
        const before = new Set(fx.db.transactions.map((r) => r.id));
        const reply = await say(fx, said(turn), room, { tick: atMidnight ? 0 : 60_000, slowBody: midnightBody });
        if (midnightBody) bumped = reply.pulled;
        replies.push(reply);
        const added = fx.db.transactions.filter((r) => !before.has(r.id));
        addedPerTurn.push(added.map(view));
        methodsPerTurn.push(added.map(viewMethod));
      }
    } finally {
      restore();
      delete fx.env.KAKAO_RESPONSE_BUDGET_MS;
    }
    const touchedSeed = [...seed].filter(([rid, sig]) => { const now = fx.db.transactions.find((r) => r.id === rid); return !now || JSON.stringify(now) !== sig; }).length;
    return { replies, addedPerTurn, methodsPerTurn, touchedSeed, bumped };
  }));
}

const e = (amount, date = TODAY) => `${date}|${amount}|e`;
const ONE = ["오늘기록"];
const BROWSE = ["오늘기록", "이번달요약"];
const TEXT = {
  card_digits: (card, digits) => `‘${card} ${digits}’의 숫자가 카드 끝 번호인지 금액인지 몰라서 저장하지 않았어요.\n금액이면 ‘${digits}원’처럼 원을 붙이고, 카드 끝 번호면 빼고 다시 보내 주세요.\n예: 신한카드 5000원`,
  not_done: (said) => `‘${said}’ 부분이 아직 쓰거나 받지 않은 돈으로 보여서 기록하지 않았어요.\n이미 쓰거나 받은 돈이면 ‘커피 4500원’처럼 보내 주세요.\n미리 적어 둘 거면 ‘내일 관리비 187000원’처럼 날짜를 붙여 주세요.`,
  two_dates: (w1, d1, w2, d2) => `날짜로 보이는 말이 둘(‘${w1}’ ${d1}, ‘${w2}’ ${d2})이라 어느 날 기록인지 몰라 저장하지 않았어요.\n그날 날짜 하나만 넣어 다시 보내 주세요.\n예: 어제 편의점 3500원`, // 예시 줄은 고정 글(관제가 빼는 예시 줄에 새 보간식을 두지 않는다)
  intent: (word, amount) => `‘${word}’ 앞의 금액(${amount})은 하려던 금액으로 보여서 저장하지 않았어요.\n실제로 쓰거나 보낸 금액만 다시 보내 주세요.\n예: 편의점 6800원`,
  repeat: (phrase) => `‘${phrase}’처럼 같은 금액을 여러 번 낸 말로 보여서 저장하지 않았어요.\n모두 더한 금액으로 다시 보내 주세요.\n예: 버스비 2800원`,
  list_price: (amount) => `할인 전 가격으로 보이는 금액(${amount})이 기록으로 읽혀서 저장하지 않았어요.\n실제로 낸 금액만 다시 보내 주세요.\n예: 다이소 7000원`,
  plan: "앞으로의 계획·목표로 보여서 기록하지 않았어요.\n이미 쓰거나 받은 돈이면 ‘커피 4500원’처럼 보내 주세요.\n미리 적어 둘 거면 ‘내일 관리비 187000원’처럼 날짜를 붙여 주세요.",
};
const D1 = "12월 1일", D2 = "12월 2일";
// 막는 말: [가족, 보낸 말, 답 글, 단추]. 바탕 코드는 모두 한 건 이상 저장한다(괄호 안은 바탕 코드가 저장하던 값). Codex 처음 검토의 재현 문장은 ‘(검토)’ 로 적는다.
const BLOCK = [
  ["card_digits", "신한카드 5000 3000원", TEXT.card_digits("신한카드", "5000"), ONE], // 5,000원·3,000원(검토 — 앞 작업본은 3,000원 한 건)
  ["card_digits", "삼성카드 4400 4만원쯤 장봄", TEXT.card_digits("삼성카드", "4400"), ONE], // 4,400원·40,000원
  ["card_digits", "삼성카드 1230 5000원", TEXT.card_digits("삼성카드", "1230"), ONE], // 1,230원·5,000원 — ‘결제’·‘승인’ 이 없으면 떼지 않는다
  ["card_digits", "삼성카드 1234 5000원", TEXT.card_digits("삼성카드", "1234"), ONE],
  ["card_digits", "신한카드 5000 5000원", TEXT.card_digits("신한카드", "5000"), ONE], // 5,000원 두 건
  ["card_digits", "삼성카드 1230 결제 5000원 현금 3000원", TEXT.card_digits("삼성카드", "1230"), ONE], // 세 건 — 금액 뒤에 다른 결제수단
  ["not_done", "점심 9000원 결제 안 했어", TEXT.not_done("결제 안 했어"), BROWSE], // 9,000원
  ["not_done", "운동화 80000원 사지 않았어", TEXT.not_done("사지 않았어"), BROWSE], // 80,000원
  ["not_done", "운동화 80000원 사지 못했어", TEXT.not_done("사지 못했어"), BROWSE],
  ["not_done", "관리비 15만원 아직 안 냈어", TEXT.not_done("안 냈어"), BROWSE],
  ["not_done", "택시 15000원 결제 못 했어", TEXT.not_done("결제 못 했어"), BROWSE],
  ["not_done", "커피 4500원 안 샀어ㅋㅋ", TEXT.not_done("안 샀어"), BROWSE],
  ["not_done", "점심 9000원 결제 안 했어?", TEXT.not_done("결제 안 했어"), BROWSE], // 물음표가 붙어도(붙여 쓴 ‘결제안했어?’ 는 예전부터 묻는 말 안내다)
  ["not_done", "점심 9000원 결제안했어", TEXT.not_done("결제안했어"), BROWSE],
  ["not_done", "점심 9000원 커피 4500원 결제 안 했어", TEXT.not_done("결제 안 했어"), BROWSE], // 두 건(13,500원)
  // 통합 확인(Codex 재검토 전): 해석기가 금액 끝에서 기록을 나눠 서술어가 다음 기록의 글 맨 앞으로 넘어간 말 — 바탕·2차 작업본 모두 두 건을 저장했다.
  ["not_done", "점심 9000원 결제 안 했어 커피 4500원", TEXT.not_done("결제 안 했어"), BROWSE], // 9,000원·4,500원
  ["not_done", "점심 9000원 안 냈고 커피 4500원 냈어", TEXT.not_done("안 냈고"), BROWSE], // 9,000원·4,500원
  ["not_done", "점심 9000원 결제 안 하고 현금 9000원 냄", TEXT.not_done("결제 안 하고"), BROWSE], // 9,000원 두 건(같은 돈을 두 번 적음)
  ["not_done", "어제 커피 4500원 안 샀고 오늘 빵 3000원 샀어", TEXT.not_done("안 샀고"), BROWSE], // 12-01 4,500원·12-02 3,000원
  ["not_done", "점심 9000원 계산 안 했는데 친구가 냄 커피 4500원", TEXT.not_done("계산 안 했는데"), BROWSE], // 9,000원·4,500원
  ["not_done", "월세 50만원은 아직 이체를 하지 않았어", TEXT.not_done("이체를 하지 않았어"), BROWSE],
  ["not_done", "점심 9000원 결제 안 했어\n커피 4500원", TEXT.not_done("결제 안 했어"), BROWSE], // 13,500원(검토 — 다음 줄 기록)
  ["not_done", "내일 관리비 15만원\n오늘 점심 9000원 결제 안 했어", TEXT.not_done("결제 안 했어"), BROWSE], // 159,000원(검토 — 앞 줄의 앞날 기록)
  ["not_done", "점심 9000원 안 결제했어", TEXT.not_done("안 결제했어"), BROWSE], // 9,000원(검토)
  ["not_done", "입금 10000원 안 받았어", TEXT.not_done("안 받았어"), BROWSE], // 수입 10,000원(검토)
  ["not_done", "용돈 3만원 받지 못했어", TEXT.not_done("받지 못했어"), BROWSE], // 수입 30,000원
  ["not_done", "신발 만원 안 샀어", TEXT.not_done("안 샀어"), BROWSE], // 10,000원(검토 — 한글 금액)
  ["two_dates", "어제 본 신발 오늘 8만원에 샀어", TEXT.two_dates("어제", D1, "오늘", D2), ONE], // 12-01 80,000원
  ["two_dates", "어제 시킨 치킨 오늘 도착 2만원", TEXT.two_dates("어제", D1, "오늘", D2), ONE],
  ["two_dates", "모레 소개팅이라 오늘 니트 69000원 샀어", TEXT.two_dates("모레", "12월 4일", "오늘", D2), ONE], // 12-04
  ["two_dates", "그제 주문한 책 어제 받음 16800원", TEXT.two_dates("그제", "11월 30일", "어제", D1), ONE],
  ["two_dates", "어제 오늘 이틀 동안 택시비 3만원", TEXT.two_dates("어제", D1, "오늘", D2), ONE],
  ["two_dates", "어제 본 신발 오늘 만원에 샀어", TEXT.two_dates("어제", D1, "오늘", D2), ONE], // 12-01 10,000원(검토 — 한글 금액)
  ["two_dates", "어제 본 신발 오늘은 8만원에 샀어", TEXT.two_dates("어제", D1, "오늘", D2), ONE], // 12-01(검토 — 조사)
  ["two_dates", "어제 본 신발 오늘도 8만원에 샀어", TEXT.two_dates("어제", D1, "오늘", D2), ONE],
  ["two_dates", "오늘 어제 먹은 거 정산 15000원 보냄", TEXT.two_dates("오늘", D2, "어제", D1), ONE], // 12-02 15,000원 — 바탕은 맞게 저장했다(날을 고르지 않는 이 판의 선택, 검토도 같은 뜻)
  ["intent", "10만원 보내려다가 1만원만 보냈어", TEXT.intent("보내려다가", "10만원"), ONE], // 두 건(110,000원)
  ["intent", "5만원 쓰려다 3만원만 씀", TEXT.intent("쓰려다", "5만원"), ONE],
  ["intent", "10만원 이체하려고 했는데 5만원만 보냄", TEXT.intent("이체하려고 했", "10만원"), ONE],
  ["intent", "커피 4500원 사려다가 참았다", TEXT.intent("사려다가", "4500원"), ONE], // 4,500원
  ["intent", "용돈 1만 2천원 친구한테 보내려던 거 취소함", TEXT.intent("보내려던", "1만 2천원"), ONE],
  ["intent", "5만원 내려다가 3만원만 냈어", TEXT.intent("내려다가", "5만원"), ONE], // 두 건(80,000원)
  ["intent", "만원 보내려다가 오천원만 보냈어", TEXT.intent("보내려다가", "만원"), ONE], // 15,000원(검토 — 한글 금액)
  ["intent", "5만원 이체하려다 보류하고 만원만 보냄", TEXT.intent("이체하려다", "5만원"), ONE], // 60,000원(검토 — ‘보류’ 는 보다가 아니다)
  ["repeat", "7천원씩 두 번 결제", TEXT.repeat("7천원씩 두 번"), ONE], // 7,000원 한 건
  ["repeat", "버스비 1400원씩 두 번", TEXT.repeat("1400원씩 두 번"), ONE],
  ["repeat", "택시비 12000원씩 3번 냄", TEXT.repeat("12000원씩 3번"), ONE],
  ["repeat", "택시비 만원씩 두 번 결제", TEXT.repeat("만원씩 두 번"), ONE], // 10,000원(검토 — 한글 금액)
  ["repeat", "7천원씩 두 번 결제, 휴대폰 5만원 할부", TEXT.repeat("7천원씩 두 번"), ONE], // 57,000원(검토 — 다른 기록의 할부)
  ["list_price", "12만원짜리 운동화 50% 할인해서 샀어", TEXT.list_price("12만원"), ONE], // 120,000원
  ["list_price", "운동화 12만원 50% 할인해서 샀어", TEXT.list_price("12만원"), ONE],
  ["list_price", "정가 39000원짜리 티셔츠 할인해서 27300원에 삼", TEXT.list_price("39000원"), ONE], // 두 건(66,300원)
  ["list_price", "미용실 펌 원래 120000 → 첫방문할인으로 결제 84000원", TEXT.list_price("120000"), ONE],
  ["list_price", "올리브영 35000원 20%할인 받음", TEXT.list_price("35000원"), ONE],
  ["list_price", "패딩 15만원 반값에 삼", TEXT.list_price("15만원"), ONE],
  ["list_price", "운동화 십이만원짜리 50% 할인해서 샀어", TEXT.list_price("십이만원"), ONE], // 120,000원(검토 — 한글 금액)
  ["list_price", "12만원짜리 신발 50% OFF로 삼", TEXT.list_price("12만원"), ONE], // 120,000원(검토 — 퍼센트 할인)
];
// 고친 말(2번): 네 자리를 떼고 저장하는 기록. 바탕 코드는 카드 끝 번호까지 한 건 더 저장한다(‘삼성카드 1230 결제 5000원’ → 1,230원·5,000원).
const FIX = [
  ["삼성카드 1230 결제 5000원", [e(5000)]],
  ["삼성카드 1230 결제  5000원", [e(5000)]], // 빈칸 둘(검토)
  ["삼성카드 1230\t결제\t5000원", [e(5000)]], // 탭
  ["국민카드 2210 승인 5만원", [e(50000)]],
  ["KB국민카드 7700 결제 12,000원", [e(12000)]],
  ["신한체크카드 4500 결제 1만2천원 점심", [e(12000)]],
  ["국민 체크카드 4400 결제 12000원", [e(12000)]],
  ["삼성카드 1230 결제 5천", [e(5000)]],
  ["점심 신한카드 1230 결제 5000원", [e(5000)]],
];
// 금액과 결제수단까지 보는 말: [보낸 말, 기록(날짜|금액|구분|결제수단)]. 복합 결제(검토)는 바탕 코드와 같은 값이다.
const METHOD = [
  ["점심 신한카드 5000 3000원은 현금으로 냄", [`${e(5000)}|신한카드`, `${e(3000)}|현금`]],
  ["점심 신한카드 5000 3000원 현금 총 8000원", [`${e(5000)}|신한카드`, `${e(3000)}|-`]],
  ["삼성카드 1234 결제 5000원 현금 3000원", [`${e(5000)}|삼성카드`, `${e(3000)}|현금`]], // V22.9.94 규칙 그대로
  ["삼성카드 1230 결제 5000원", [`${e(5000)}|삼성카드`]],
];
// 그대로 저장할 말: [가족, 보낸 말, 기록]. 바탕 코드와 같은 값이다.
const KEEP = [
  ["not_done", "점심 9000원 결제했어", [e(9000)]],
  ["not_done", "점심 9000원 결제 안 하고 현금으로 냄", [e(9000)]],
  ["not_done", "결제 안 하고 현금으로 9000원 냄", [e(9000)]], // 첫 기록 글의 맨 앞은 보지 않는다(결제수단만 바꾼 말 — 통합 확인)
  ["not_done", "결제 안 했던 커피값 4500원 냄", [e(4500)]], // 꾸미는 꼴은 지금 낸 돈이다
  ["not_done", "점심 9000원 안 비쌌고 커피 4500원", [e(9000), e(4500)]], // 돈이 오가는 서술어가 아니다
  ["not_done", "내일 관리비 15만원 아직 안 냈어 커피 4500원", [e(150000, "2026-12-03"), e(4500, "2026-12-03")]], // 앞 기록이 앞날(미리 적어 두는 말)
  ["not_done", "점심 9000원 결제 안 했는데 현금으로 냄", [e(9000)]], // 서술어 뒤에 말이 더 있으면 꼴이 아니다
  ["not_done", "@말해가계부 다이소 1만 2백원 ㅋㅋ 별거 안 샀는데", [e(10200)]],
  ["not_done", "타이어 펑크 수리 1만원 ㅋㅋ 다행히 교체는 안함", [e(10000)]],
  ["not_done", "점심 9000원 결제했어 커피는 안 샀어", [e(9000)]],
  ["not_done", "치킨 20000원 아직 안 먹었어", [e(20000)]],
  ["not_done", "택시비 2만원 안되게 나왔어요", [e(20000)]],
  ["not_done", "내일 관리비 15만원 아직 안 냈어", [e(150000, "2026-12-03")]], // 미리 적어 두는 앞날 기록
  ["not_done", "얘들아 나 오늘 점심 11000원 냄 ㄹㅇ 비싸지 않냐?", [e(11000)]],
  ["not_done", "용돈 5만원 받았는데 아직 안 썼어", ["2026-12-02|50000|i"]],
  ["card", "삼성카드 1234 결제 5000원", [e(5000)]], // V22.9.94 규칙 그대로
  // 적용 3(Codex 재검토 P1): 합계 말이 있으면 떼지 않는다 — 합계 6,230원이 1,230원을 금액으로 확인한다(바탕과 같다. 앞 작업본은 되물었다).
  ["card", "삼성카드 1230 결제 5000원 총 6230원", [e(1230), e(5000)]],
  ["card", "신한카드 5000", [e(5000)]], // 수가 홀로면 예전처럼 금액이다
  ["card", "신한카드 5000원", [e(5000)]],
  ["card", "신한카드 5000 국민카드 3000원", [e(5000), e(3000)]],
  ["card", "신한카드 5000 결제 점심 3000원", [e(5000), e(3000)]],
  ["card", "농협카드 3000 커피", [e(3000)]],
  ["card", "[Web발신] 삼성카드 1230 승인 5,000원 12/01 18:30 편의점", [e(5000, "2026-12-01")]], // 카드 승인 문자(검토)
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
  ["two_dates", "오늘의집 어제 주문 35000원", [e(35000, "2026-12-01")]], // ‘의’ 는 날짜 말의 조사가 아니다
  ["intent", "점심 김치찌개 시키려다 메뉴 바꿔서 제육 9000원", [e(9000)]],
  ["intent", "한두 개만 사려다 다이소에서 11000원 씀", [e(11000)]],
  ["intent", "택배 기사님이 3층까지 올려다 주셔서 음료값 3000원 드렸다", [e(3000)]],
  ["intent", "택시비 15000원 친구 데려다 주고 옴", [e(15000)]], // ‘데려다 주다’ 는 하려던 말이 아니다
  ["intent", "택시 14000원 아이 데려다 왔어", [e(14000)]], // (검토)
  ["intent", "보내려고 했던 택배 결국 보냄 택배비 4000원", [e(4000)]],
  ["repeat", "3만원씩 12회 할부", [e(30000)]],
  ["repeat", "학원비 3만원씩 2회차 결제", [e(30000)]], // ‘2회차’ 는 횟수가 아니다(검토)
  ["list_price", "50% 할인해서 운동화 6만원에 샀어", [e(60000)]],
  ["list_price", "20%할인 받아서 신발 79000", [e(79000)]],
  ["list_price", "타임세일 할인 받아 신발 79000", [e(79000)]],
  ["list_price", "아이폰15 할인 받아서 120만원", [e(1200000)]],
  ["list_price", "GS25 반값택배 1600, 메가커피 아샷추 3000", [e(1600), e(3000)]],
  ["list_price", "2만원짜리 수박 할인마트에서 삼", [e(20000)]],
  ["list_price", "운동화 6만원 50% 할인된 가격에 샀어", [e(60000)]], // 할인된 값(검토)
  ["list_price", "운동화 6만원 30% 세일가", [e(60000)]],
  ["list_price", "운동화 6만원 30% 할인가로 샀어", [e(60000)]],
  ["list_price", "1만원짜리 티셔츠 샀어\n할인마트 우유 3000원", [e(10000), e(3000)]], // 다른 줄의 할인 말(검토)
];
// 예전 안전망 답: [종류, 보낸 말, 답의 첫 줄(또는 글 전체)]. 글은 바탕 코드와 같고, 이 판부터 응답 결과가 clarify 다(바탕 코드는 ok 로 셌다).
const EXISTING = [
  ["plan", "어제 봤던 코트 오늘 8만원 살 예정", TEXT.plan], // 계획 안내가 날짜 둘보다 먼저(검토)
  ["plan", "다음 달 여행 50만원 쓸 예정", TEXT.plan],
  ["range", "택시 9000~10000원 나옴", "금액이 범위로 적혀 있어서 저장하지 않았어요."],
  ["currency", "택시 위안 80 냄", "외화는 ‘라멘 2400엔’처럼 한 건씩 보내 주세요. 원화로 바꿔 보여 드려요."], // V22.9.188 외화 한 줄의 글
  ["change", "택시 2만원 내고 잔돈 4300원 받았어", "낸 돈과 거스름돈이 함께 적혀 있어서 저장하지 않았어요."],
  ["discount", "치킨 23000 쿠폰 3000 할인", "할인·쿠폰·포인트 금액이 함께 적혀 있어서 저장하지 않았어요."],
  ["unit", "4500원짜리 커피 2잔", "개당 가격과 개수가 함께 적혀 있어서 저장하지 않았어요."],
  ["split", "택시비 18600 셋이 나눔", "여럿이 나눠 낸 돈으로 보여서 저장하지 않았어요."],
  ["total_items", "총 11000원 커피 3000 택시 8000", "총액과 내역이 함께 적혀 있어서 저장하지 않았어요."],
  ["future", "5일 미용실 30000원", "‘5일’이 이번 달 5일(12월 5일, 아직 오지 않은 날)로 읽혀서 저장하지 않았어요."],
  ["question", "점심 9000원 결제안했어?", "묻는 말로 보여서 기록하지 않았어요."],
  ["notice_failed", "[Web발신] 삼성카드 승인거절 5,000원 12/01 편의점", "결제나 출금이 되지 않았다는 알림으로 보여서 기록하지 않았어요."],
];

for (const path of ["direct", "room"]) {
  for (const [kind, utterance, text, labels] of BLOCK) {
    const r = await run(`${kind}-${utterance}`, path, [utterance]);
    const reply = r.replies[0];
    check(() => eq(r.addedPerTurn[0].length, 0, `${path} [${kind}] ‘${utterance}’: 저장 없음 — ${JSON.stringify(r.addedPerTurn[0])}`), "block");
    check(() => eq(reply.text, text, `${path} [${kind}] ‘${utterance}’: 안내 글`), "block");
    check(() => eq(JSON.stringify(reply.buttons), sent(labels), `${path} [${kind}] ‘${utterance}’: 단추(이름·보내는 명령)`), "block");
    check(() => ok(!/https?:\/\/|www\./.test(reply.text), `${path} [${kind}] ‘${utterance}’: 글에 주소 없음`), "block");
    check(() => eq(r.touchedSeed, 0, `${path} [${kind}] ‘${utterance}’: 예전 기록 그대로`), "block");
    check(() => eq(reply.result, "clarify", `${path} [${kind}] ‘${utterance}’: 응답 결과 머리글(되묻기)`), "result");
  }
  for (const [utterance, rows] of FIX) {
    const r = await run(`fix-${utterance}`, path, [utterance]);
    check(() => eq(JSON.stringify([...r.addedPerTurn[0]].sort()), JSON.stringify([...rows].sort()), `${path} [card] ‘${utterance}’: 카드 끝 번호를 떼고 저장 — ${r.replies[0].text.split("\n")[0].slice(0, 60)}`), "fix");
    check(() => eq(r.replies[0].result, "ok", `${path} [card] ‘${utterance}’: 응답 결과 머리글(저장)`), "result");
  }
  for (const [utterance, rows] of METHOD) {
    const r = await run(`method-${utterance}`, path, [utterance]);
    check(() => eq(JSON.stringify([...r.methodsPerTurn[0]].sort()), JSON.stringify([...rows].sort()), `${path} [card] ‘${utterance}’: 금액·결제수단 — ${r.replies[0].text.split("\n")[0].slice(0, 60)}`), "method");
  }
  for (const [kind, utterance, rows] of KEEP) {
    const r = await run(`keep-${kind}-${utterance}`, path, [utterance]);
    check(() => eq(JSON.stringify([...r.addedPerTurn[0]].sort()), JSON.stringify([...rows].sort()), `${path} [${kind}] ‘${utterance}’: 그대로 저장 — ${r.replies[0].text.split("\n")[0].slice(0, 60)}`), "keep");
    check(() => eq(r.replies[0].result, "ok", `${path} [${kind}] ‘${utterance}’: 응답 결과 머리글(저장)`), "result");
  }
  for (const [kind, utterance, head] of EXISTING) {
    const r = await run(`existing-${kind}-${utterance}`, path, [utterance]);
    const reply = r.replies[0];
    check(() => ok(r.addedPerTurn[0].length === 0 && (head.includes("\n") ? reply.text === head : reply.text.split("\n")[0] === head), `${path} 예전 안전망 [${kind}] ‘${utterance}’: 같은 글 — ${JSON.stringify(reply.text.slice(0, 60))}`), "existing");
    check(() => eq(reply.result, "clarify", `${path} 예전 안전망 [${kind}] ‘${utterance}’: 응답 결과 머리글(되묻기)`), "result");
  }
  // 되묻는 답대로 다시 보낸 말은 저장된다(날짜 하나·실제 금액 하나·원을 붙인 금액).
  {
    const r = await run("again-two-dates", path, ["어제 본 신발 오늘 8만원에 샀어", "오늘 신발 8만원"]);
    check(() => eq(JSON.stringify(r.addedPerTurn), JSON.stringify([[], [e(80000)]]), `${path} 날짜 말 둘 → 날짜 하나로 다시 보낸 말은 저장`), "again");
    const p = await run("again-list-price", path, ["12만원짜리 운동화 50% 할인해서 샀어", "운동화 6만원"]);
    check(() => eq(JSON.stringify(p.addedPerTurn), JSON.stringify([[], [e(60000)]]), `${path} 할인 전 가격 → 낸 금액으로 다시 보낸 말은 저장`), "again");
    const c = await run("again-card", path, ["신한카드 5000 3000원", "신한카드 3000원"]);
    check(() => eq(JSON.stringify(c.methodsPerTurn), JSON.stringify([[], [`${e(3000)}|신한카드`]]), `${path} 카드 끝 번호 → 끝 번호를 뺀 말은 저장`), "again");
  }
  // 다른 날의 시계: 답의 날짜는 그 요청의 오늘에서 센다(12월 1일에 보낸 말은 11월 30일·12월 1일).
  {
    const r = await run("other-day", path, ["어제 본 신발 오늘 8만원에 샀어"], { day: "2026-12-01" });
    check(() => ok(r.addedPerTurn[0].length === 0 && r.replies[0].text === TEXT.two_dates("어제", "11월 30일", "오늘", "12월 1일"), `${path} 12월 1일의 날짜 말 둘 — ${JSON.stringify(r.replies[0].text.slice(0, 60))}`), "day");
  }
  // 기존 처리가 먼저다: 고치는 말이 함께 든 말은 고치기 안내다.
  {
    const r = await run("order-edit", path, ["점심 9000원 결제 안 했어 지워줘"]);
    check(() => ok(r.addedPerTurn[0].length === 0 && r.replies[0].text.startsWith("기록을 고치거나 지우려는 말로 보여서"), `${path} 고치는 말이 먼저 — ${JSON.stringify(r.replies[0].text.slice(0, 40))}`), "order");
  }
  // 장면: 응답 예산을 넘긴 늦은 답도 같은 되묻기이고 저장이 없다. 저장되는 말은 ‘늦어지고 있어요’ 뒤에 저장된다(같은 날이면 ‘오늘기록’ 단추 그대로).
  const LATE = [["점심 9000원 결제 안 했어", TEXT.not_done("결제 안 했어"), []], ["어제 본 신발 오늘 8만원에 샀어", TEXT.two_dates("어제", D1, "오늘", D2), []],
    ["10만원 보내려다가 1만원만 보냈어", TEXT.intent("보내려다가", "10만원"), []], ["7천원씩 두 번 결제", TEXT.repeat("7천원씩 두 번"), []],
    ["12만원짜리 운동화 50% 할인해서 샀어", TEXT.list_price("12만원"), []], ["신한카드 5000 3000원", TEXT.card_digits("신한카드", "5000"), []],
    ["삼성카드 1230 결제 5000원", "기록 저장 확인이 조금 늦어지고 있어요", [e(5000)]], ["점심 9000원 결제했어", "기록 저장 확인이 조금 늦어지고 있어요", [e(9000)]]];
  for (const [said, head, rows] of LATE) {
    const r = await run(`late-${said}`, path, [said], { late: true });
    const reply = r.replies[0];
    check(() => ok(reply.result === "deferred" && reply.text.startsWith(head), `${path} 늦은 답 ‘${said}’: ${reply.result} — ${JSON.stringify(reply.text.slice(0, 50))}`), "late");
    check(() => eq(JSON.stringify(r.addedPerTurn[0]), JSON.stringify(rows), `${path} 늦은 답 ‘${said}’: 뒤 작업이 끝난 뒤 기록`), "late");
    if (rows.length) check(() => ok(reply.text.includes("‘오늘기록’") && reply.buttons.includes("오늘기록→오늘기록"), `${path} 늦은 답 ‘${said}’: 같은 날의 확인 단추 ‘오늘기록’ — ${JSON.stringify(reply.buttons)}`), "late");
  }
  // 장면: 12-31 23:59:59.900 에 받은 말의 늦은 답을 자정 뒤에 만든다. 판정·확인 단추는 받은 때의 날(본 처리가 저장한 날)로 센다(검토 — 앞 코드는 다음 날로 다시 해석해
  // ‘어제’ 12월 31일·‘오늘’ 1월 1일로 답하고, 12-02 에 저장된 ‘2일 …’ 을 앞날이라 저장하지 않았다고 답했다). 받은 날의 기록은 다음 날의 ‘오늘기록’ 이 아니라 날짜로 가리킨다.
  const MIDNIGHT = [["어제 본 신발 오늘 8만원에 샀어", [], TEXT.two_dates("어제", "12월 30일", "오늘", "12월 31일"), null],
    ["점심 9000원", [e(9000, "2026-12-31")], "기록 저장 확인이 조금 늦어지고 있어요", "2026-12-31 기록"],
    ["2일 미용실 30000원", [e(30000, "2026-12-02")], "기록 저장 확인이 조금 늦어지고 있어요", "2026-12-02 기록"],
    ["어제 커피 4500원", [e(4500, "2026-12-30")], "기록 저장 확인이 조금 늦어지고 있어요", "2026-12-30 기록"],
    ["내일 관리비 15만원", [e(150000, "2027-01-01")], "기록 저장 확인이 조금 늦어지고 있어요", "2027-01-01 기록"]];
  for (const [said, rows, head, command] of MIDNIGHT) {
    const r = await run(`midnight-${said}`, path, [said], { midnight: true });
    const reply = r.replies[0];
    check(() => ok(r.bumped && reply.result === "deferred", `${path} 자정 늦은 답 ‘${said}’: 늦은 답이고 처리 중 자정을 넘김 — ${reply.result}`), "midnight");
    check(() => eq(JSON.stringify(r.addedPerTurn[0]), JSON.stringify(rows), `${path} 자정 늦은 답 ‘${said}’: 받은 날로 저장`), "midnight");
    check(() => ok(command ? reply.text.startsWith(head) : reply.text === head, `${path} 자정 늦은 답 ‘${said}’: 답 글 — ${JSON.stringify(reply.text.slice(0, 70))}`), "midnight");
    if (command) check(() => ok(reply.text.includes(`‘${command}’`) && JSON.stringify(reply.buttons) === sent([command]), `${path} 자정 늦은 답 ‘${said}’: 확인 단추 ‘${command}’ — ${JSON.stringify(reply.buttons)}`), "midnight");
  }
}

// 적용 3(Codex 재검토 review-2 의 카카오 결함): 재현 문장을 1:1·단톡방·단톡방에서 ‘@말해가계부 ’ 를 붙여 부른 말 세 경로로 본다. 괄호 안은 검토 대상 코드(재검토 전
// 작업본)가 저장하던 값이다.
const A3_PATHS = ["direct", "room", "mention"];
const A3_BLOCK = [
  ["card_digits", "삼성카드 1230 5000원, 커피 현금 3000원", TEXT.card_digits("삼성카드", "1230"), ONE], // 9,230원 — 뒤 거래의 현금이 앞 카드 거래의 결제수단 예외를 켰다
  ["card_digits", "삼성카드 1230 5000원 커피 현금 3000원", TEXT.card_digits("삼성카드", "1230"), ONE], // 9,230원 — 같은 조각에 다른 금액이 있으면 카드별 금액 예외가 아니다
  ["card_digits", "삼성카드 1230 승인 5000원 현금 3000원", TEXT.card_digits("삼성카드", "1230"), ONE], // 같은 조각의 다른 결제수단(경계 없이 이어 씀 — 되물음 그대로)
  // 이 판 또는 뒤 판(V22.9.167 K5): ‘총합’ 도 총액 안전망의 합계 말이다 — 합계와 내역이 맞지 않아 ‘… 합계 5000원’·‘… 총 5000원’ 과 같은 총액 되묻기(되물음 그대로, 저장 0).
  ["total_items", "삼성카드 1230 승인 5000원 총합 5000원", "총액과 내역이 함께 적혀 있어서 저장하지 않았어요.\n총액 하나만 보내거나 내역만 보내 주세요.\n예: 마트 43500원", ONE],
  ["not_done", "점심 9000원\n결제 안 했어", TEXT.not_done("결제 안 했어"), BROWSE], // 9,000원 — 금액 없는 다음 줄
  ["not_done", "점심 9000원. 결제 안 했어", TEXT.not_done("결제 안 했어"), BROWSE], // 9,000원 — 금액 없는 다음 문장
  ["not_done", "점심 9000원, 결제 안 했어", TEXT.not_done("결제 안 했어"), BROWSE], // 9,000원 — 금액 없는 다음 조각
  ["not_done", "점심 9000원\n아직 결제 안 했어ㅠㅠ", TEXT.not_done("결제 안 했어"), BROWSE], // 9,000원 — ‘아직’ 과 끝 글자
  ["not_done", "점심 9000원\n결제 안 했어\n커피 4500원", TEXT.not_done("결제 안 했어"), BROWSE], // 13,500원
  ["not_done", "점심 9000원 결제 안 했어. 커피 4500원 냈어", TEXT.not_done("결제 안 했어"), BROWSE], // 13,500원 — 마침표 뒤 문장
  ["not_done", "점심 9000원은 안 냈고 커피 4500원 냈어", TEXT.not_done("안 냈고"), BROWSE], // 13,500원 — 금액 뒤 조사
  ["not_done", "어제 점심 9000원 결제 안 했어 커피 4500원", TEXT.not_done("결제 안 했어"), BROWSE], // 12-01 13,500원 — 해석기가 둘째 기록에 붙인 날짜
  ["not_done", "점심 9000원 결제는 안 했고 커피 4500원", TEXT.not_done("결제는 안 했고"), BROWSE],
  ["not_done", "점심 9000원 결제 안 했는데\n친구가 냄", TEXT.not_done("결제 안 했는데"), BROWSE], // 이음 꼴 뒤가 줄 끝
  ["list_price", "운동화 12만원 50% 할인가 6만원에 샀어", TEXT.list_price("12만원"), ONE], // 180,000원 — 뒤 금액이 낸 값
  ["list_price", "운동화 12만원 50% 할인된 가격으로 6만원에 샀어", TEXT.list_price("12만원"), ONE], // 180,000원
  ["list_price", "운동화 12만원 30% 세일가 84000원", TEXT.list_price("12만원"), ONE], // 204,000원
  ["list_price", "정가 120000원, 50% 할인해서 60000원에 삼", TEXT.list_price("120000원"), ONE], // 180,000원 — 쉼표 뒤 조각
  ["list_price", "정가 120000원, 할인해서 60000원", TEXT.list_price("120000원"), ONE], // 180,000원
  ["list_price", "12만원짜리 신발 할인하고 6만원에 샀어", TEXT.list_price("12만원"), ONE], // 180,000원 — ‘하고’ 뒤 조각
  ["repeat", "3만원 할부 교통비 7000원씩 두 번 결제", TEXT.repeat("7000원씩 두 번"), ONE], // 37,000원 — 앞 거래의 할부
];
// 그대로(또는 바르게) 저장할 말: [보낸 말, 기록(날짜|금액|구분|결제수단)].
const A3_KEEP = [
  ["삼성카드 1234 승인 5000원, 삼성카드 5670 승인 7000원", [`${e(5000)}|삼성카드`, `${e(7000)}|삼성카드`]], // 17,670원 — 예전 규칙이 뗀 줄에서 새 규칙을 건너뛰었다(바탕도)
  ["삼성카드 1234 승인 5000원\n삼성카드 5670 승인 7000원", [`${e(5000)}|삼성카드`, `${e(7000)}|삼성카드`]],
  ["신한카드 1234 승인 5000원 신한카드 5678 승인 7000원", [`${e(5000)}|신한카드`, `${e(7000)}|신한카드`]], // 다음 꼴의 ‘카드’ 는 앞 거래의 결제수단이 아니다
  ["삼성카드 1230 승인 5000원 신한카드 2340 승인 7000원", [`${e(5000)}|삼성카드`, `${e(7000)}|신한카드`]], // (되물음) 경계 없이 이은 두 거래 — 조각은 다음 꼴 앞까지
  ["삼성카드 1230 승인 5000원, 신한카드 2340 승인 7000원", [`${e(5000)}|삼성카드`, `${e(7000)}|신한카드`]], // (되물음)
  ["삼성카드 1230 승인 5000원 / 현금 3000원", [`${e(5000)}|삼성카드`, `${e(3000)}|현금`]], // (되물음) 띄운 빗금 뒤는 다른 거래
  ["삼성카드 1230 승인 5000원. 현금 3000원", [`${e(5000)}|삼성카드`, `${e(3000)}|현금`]], // (되물음) 문장 끝 뒤
  ["삼성카드 1230 승인 5000원 그리고 현금 3000원", [`${e(5000)}|삼성카드`, `${e(3000)}|현금`]], // (되물음) 이음말 뒤
  ["삼성카드 1230 승인 5000원 총각네", [`${e(5000)}|삼성카드`]], // (되물음) ‘총각네’ 의 ‘총’ 은 합계 말이 아니다(뒤에 금액이 없다)
  ["삼성카드 1230 승인 5000원 사격장 공기총 3000원", [`${e(5000)}|삼성카드`, `${e(3000)}|-`]], // ‘공기총’ 의 ‘총’ 은 합계 말이 아니다(홀로 선 낱말이 아니다)
  ["[Web발신] 삼성카드 1230 승인 1,230원 12/01 18:30 네이버페이", [`${e(1230, "2026-12-01")}|삼성카드`]], // (되물음) 끝 번호와 승인액이 같은 값
  ["삼성카드 1230 결제 1230원", [`${e(1230)}|삼성카드`]], // 단위 붙은 1,230원이 그 값의 기록이다
  ["삼성카드 1230 결제 1230원 커피 1230", [`${e(1230)}|삼성카드`, `${e(1230)}|-`]], // 떼고 남은 뒤 금액은 그대로
  ["삼성카드 5000 결제 3000원 합 8000원", [`${e(5000)}|삼성카드`, `${e(3000)}|-`]], // (3,000원·8,000원) 합계 말이 있으면 떼지 않는다 — 바탕과 같다
  ["삼성카드 5000 결제 3000원 합쳐서 8000원", [`${e(5000)}|삼성카드`, `${e(3000)}|-`]],
  ["삼성카드 5000 결제 3000원 모두 8000원", [`${e(5000)}|삼성카드`, `${e(3000)}|-`]],
  ["삼성카드 5000 결제 3000원 전부 8000원", [`${e(5000)}|삼성카드`, `${e(3000)}|-`]],
  ["삼성카드 5000 결제 3000원 도합 8000원", [`${e(5000)}|삼성카드`, `${e(3000)}|-`]],
  ["삼성카드 1230 승인 5000원 합계 6230원", [`${e(1230)}|삼성카드`, `${e(5000)}|-`]], // (되물음) 합계가 1,230원을 금액으로 확인한다 — 바탕과 같다
  ["점심 9000원\n결제 안 하고 현금으로 4500원 냄", [`${e(9000)}|-`, `${e(4500)}|현금`]], // (되물음) 줄을 바꿔 새로 시작한 거래
  ["점심 9000원. 결제 안 하고 현금으로 4500원 냄", [`${e(9000)}|-`, `${e(4500)}|현금`]], // (되물음) 문장 끝 부호 뒤는 붙은 서술어가 아니다
  ["내일 관리비 15만원\n아직 안 냈어", [`${e(150000, "2026-12-03")}|-`]], // 앞날 기록의 다음 줄
  ["점심 9000원 결제 안 했던 거 오늘 냄", [`${e(9000)}|-`]], // 꾸미는 꼴
  ["점심 9000원 결제 안 하고, 현금으로 냄", [`${e(9000)}|-`]], // 이음 꼴 뒤 같은 문장의 금액 없는 조각으로 이어 말했다
  ["신발 3만원씩 12회 할부 교통비 7000원", [`${e(30000)}|-`, `${e(7000)}|-`]], // 할부는 그 금액 뒤의 것만
  ["12만원짜리 신발 샀어, 할인쿠폰 받음", [`${e(120000)}|-`]], // 다음 조각에 금액이 없다
  ["12만원짜리 신발, 커피 4500원", [`${e(120000)}|-`, `${e(4500)}|-`]], // 할인 말이 없다
  ["1만원짜리 티셔츠 / 할인마트 우유 3000원", [`${e(10000)}|-`, `${e(3000)}|-`]], // 쉼표·‘하고’ 밖의 경계(띄운 빗금) 뒤 조각은 다른 거래
];
// 이 판의 되묻기(카드 끝 번호·되풀이 결제)가 받지 않는 글 가운데 뒤 판의 맨 금액 되묻기(bare_amount — 낱말 없는 금액 조각이 낱말 있는 조각 옆에 놓인 한 줄)가 받는 글:
// [말, 맨 금액으로 쓴 글, 읽은 금액]. 예전에는 그대로 저장했다(‘3만원씩 12회 할부 교통비 7000원’ = 30,000원 [기타지출] + 7,000원). 이 판이 지키는 뜻은 그대로다: 할부 말이
// 그 금액 뒤에 오면 되풀이 결제 되묻기가 아니다(앞에 낱말이 있는 ‘신발 3만원씩 12회 할부 교통비 7000원’ 은 위 A3_KEEP 에서 두 건으로 저장된다).
// 합이 맞는 합계 끝말이 함께 적힌 ‘점심 신한카드 5000 3000원 현금 총 8000원’ 은 뒤 판도 묻지 않는다(위 METHOD — 예전처럼 5,000원 신한카드 + 3,000원 두 건).
const THEN_BARE_AMOUNT = [["3만원씩 12회 할부 교통비 7000원", "3만원", "30,000"]];
for (const path of A3_PATHS) {
  for (const [utterance, token, amount] of THEN_BARE_AMOUNT) {
    const r = await run(`bare-${utterance}`, path, [utterance]);
    const reply = r.replies[0];
    check(() => eq(r.addedPerTurn[0].length, 0, `${path} 맨 금액 되묻기 ‘${utterance}’: 저장 없음 — ${JSON.stringify(r.addedPerTurn[0])}`), "then-bare");
    check(() => eq(reply.text.split("\n")[0], `‘${token}’ 부분이 따로 쓴 돈 ${amount}원으로 읽혀서 저장하지 않았어요.`, `${path} 맨 금액 되묻기 ‘${utterance}’: 답의 첫 줄`), "then-bare");
    check(() => eq(JSON.stringify(reply.buttons), sent(ONE), `${path} 맨 금액 되묻기 ‘${utterance}’: 단추(이름·보내는 명령)`), "then-bare");
    check(() => eq(reply.result, "clarify", `${path} 맨 금액 되묻기 ‘${utterance}’: 응답 결과 머리글(되묻기)`), "then-bare");
  }
  for (const [kind, utterance, text, labels] of A3_BLOCK) {
    const r = await run(`a3-${kind}-${utterance}`, path, [utterance]);
    const reply = r.replies[0];
    check(() => eq(r.addedPerTurn[0].length, 0, `${path} 적용 3 [${kind}] ‘${utterance}’: 저장 없음 — ${JSON.stringify(r.addedPerTurn[0])}`), "a3-block");
    check(() => eq(reply.text, text, `${path} 적용 3 [${kind}] ‘${utterance}’: 안내 글`), "a3-block");
    check(() => eq(JSON.stringify(reply.buttons), sent(labels), `${path} 적용 3 [${kind}] ‘${utterance}’: 단추(이름·보내는 명령)`), "a3-block");
    check(() => eq(reply.result, "clarify", `${path} 적용 3 [${kind}] ‘${utterance}’: 응답 결과 머리글(되묻기)`), "a3-block");
  }
  for (const [utterance, rows] of A3_KEEP) {
    const r = await run(`a3-keep-${utterance}`, path, [utterance]);
    check(() => eq(JSON.stringify([...r.methodsPerTurn[0]].sort()), JSON.stringify([...rows].sort()), `${path} 적용 3 ‘${utterance}’: 금액·결제수단 — ${r.replies[0].text.split("\n")[0].slice(0, 60)}`), "a3-keep");
    check(() => eq(r.replies[0].result, "ok", `${path} 적용 3 ‘${utterance}’: 응답 결과 머리글(저장)`), "a3-keep");
  }
  // 장면(적용 3, Codex 재검토 P1): 12-31 23:59:59.900 에 받고 본문을 읽는 사이 자정을 넘긴다. 본 처리의 해석·안전망도 받은 때의 날로 본다(앞 코드는 늦은 답만 받은 때로 보아
  // 1월 1일에 저장하고 단추는 ‘2026-12-31 기록’, ‘2일 …’ 은 저장하지 않았는데 ‘2026-12-02 기록’ 을 보였다). fast: 응답 예산 안에 바로 답한 말(저장 답의 날짜).
  const BODY = [["점심 9000원", [e(9000, "2026-12-31")], "기록 저장 확인이 조금 늦어지고 있어요", "2026-12-31 기록"],
    ["2일 미용실 30000원", [e(30000, "2026-12-02")], "기록 저장 확인이 조금 늦어지고 있어요", "2026-12-02 기록"],
    ["내일 관리비 15만원", [e(150000, "2027-01-01")], "기록 저장 확인이 조금 늦어지고 있어요", "2027-01-01 기록"],
    ["어제 본 신발 오늘 8만원에 샀어", [], TEXT.two_dates("어제", "12월 30일", "오늘", "12월 31일"), null],
    ["점심 9000원 결제 안 했어", [], TEXT.not_done("결제 안 했어"), null]];
  // 늦은 답 장면(DB 요청마다 150ms — 검사 시간)은 1:1 과 실제 단톡방 글(‘@말해가계부 ’ 를 붙인 말)만 본다. 단톡방의 답 모양은 두 단톡방 경로가 같다(위 목록).
  const slowScenes = path !== "room";
  for (const [said, rows, head, command] of slowScenes ? BODY : []) {
    const r = await run(`body-${said}`, path, [said], { midnightBody: true });
    const reply = r.replies[0];
    check(() => ok(r.bumped && reply.result === "deferred", `${path} 본문을 읽는 사이 자정 ‘${said}’: 늦은 답이고 본문을 읽으며 자정을 넘김 — ${reply.result}`), "body");
    check(() => eq(JSON.stringify(r.addedPerTurn[0]), JSON.stringify(rows), `${path} 본문을 읽는 사이 자정 ‘${said}’: 받은 날로 저장`), "body");
    check(() => ok(command ? reply.text.startsWith(head) && reply.text.includes(`‘${command}’`) : reply.text === head, `${path} 본문을 읽는 사이 자정 ‘${said}’: 답 글 — ${JSON.stringify(reply.text.slice(0, 70))}`), "body");
    if (command) check(() => eq(JSON.stringify(reply.buttons), sent([command]), `${path} 본문을 읽는 사이 자정 ‘${said}’: 확인 단추 ‘${command}’`), "body");
  }
  for (const [said, date] of [["점심 9000원", "2026-12-31"], ["2일 미용실 30000원", "2026-12-02"]]) {
    const r = await run(`body-fast-${said}`, path, [said], { midnightBody: true, fast: true });
    const reply = r.replies[0];
    // V22.9.179(답 줄이기): 끝의 ‘(날짜)’ 가 없어지고, 오늘(답하는 때 = 1월 1일)이 아닌 기록은 줄 머리와 안내 줄에 날짜를 둔다(해가 달라 ‘2026년’ 까지).
    const [yy, mm, dd] = date.split("-").map(Number);
    const dayLabel = `${yy}년 ${mm}월 ${dd}일`;
    check(() => ok(r.bumped && reply.result === "ok" && reply.text.startsWith(`${dayLabel} 01번 `) && reply.text.includes("저장했어요") && reply.text.includes(`👉 ${dayLabel} 수정 01번 · ${dayLabel} 삭제 01번`), `${path} 본문을 읽는 사이 자정 ‘${said}’(바로 답): 받은 날 ${date} 로 저장했다는 답 — ${JSON.stringify(reply.text.slice(0, 90))}`), "body");
    check(() => eq(JSON.stringify(r.addedPerTurn[0]), JSON.stringify([e(said.startsWith("2일") ? 30000 : 9000, date)]), `${path} 본문을 읽는 사이 자정 ‘${said}’(바로 답): 받은 날로 저장`), "body");
  }
  // 장면(적용 3, Codex 재검토 P2): 날짜를 적은 변경 명령의 늦은 답 단추도 답하는 때의 날과 견준다(12-31 에 받은 ‘2026년 12월 31일 삭제 01번’ 의 단추가 1월 1일에 ‘오늘기록’ 이었다).
  // 같은 날이면 예전처럼 ‘오늘기록’ 이다.
  const CHANGE = [["2026년 12월 31일 삭제 01번", { midnight: true }, "2026-12-31 기록"], ["12월 31일 삭제 01번", { midnight: true }, "2026-12-31 기록"],
    ["2026년 12월 2일 삭제 01번", { late: true }, "오늘기록"]];
  for (const [said, scene, command] of slowScenes ? CHANGE : []) {
    const r = await run(`change-${said}`, path, [said], { ...scene, lunch: true });
    const reply = r.replies[0];
    check(() => ok(r.bumped && reply.result === "deferred" && reply.text.startsWith("기록 변경 확인이 조금 늦어지고 있어요") && reply.text.includes(`‘${command}’`), `${path} 변경 명령 늦은 답 ‘${said}’: ${reply.result} — ${JSON.stringify(reply.text.slice(0, 80))}`), "change");
    check(() => eq(JSON.stringify(reply.buttons), sent([command]), `${path} 변경 명령 늦은 답 ‘${said}’: 확인 단추 ‘${command}’`), "change");
    check(() => eq(r.touchedSeed, 1, `${path} 변경 명령 늦은 답 ‘${said}’: 그날 01번 기록을 지움`), "change");
  }
}

// 판정 시간(Codex 검토: 앞 검사는 한 행·300자로 자른 글만 쟀다): 실제 여러 줄 글을 해석기(parseMultipleTransactions)로 읽은 행으로 저장 직전 안전망 전체를 잰다.
//  ① 줄마다 금액이 다른 같은 꼴의 줄을 25줄 안팎과 100줄 안팎(1,500자 아래 — 안전망이 보는 글 길이 상한)으로 늘려 판정 시간 비가 8배 이하(줄 4배 — 제곱이면 16배).
//  ② 한 줄 글(한 기록 — 기록의 글이 받은 글 전체)의 350자·1,400자 판정 시간 비도 8배 이하. ③ 100줄 안팎 글의 판정이 TIME_ABS_MS 이하(제곱으로 번지는 꼴을 잡는 넉넉한 상한 —
//  이 컴퓨터에서 잰 값은 마지막 줄 앞에 적는다. 같은 글의 해석기 시간도 함께 적는다).
// 판정의 낱말이 줄마다 있어 기록마다 금액 자리를 찾게 하는 줄을 고른다(아무 꼴도 맞지 않아 끝까지 본다). 꼴이 맞는 줄은 첫 기록에서 멈춘다.
const GUARD_URL = new URL("../src/modules/kakao/request-guards.js", import.meta.url).href;
const PARSER_URL = new URL("../src/modules/nlu/transaction-parser.js", import.meta.url).href;
const { kakaoRecordGuardV229120: guardFn } = await import(GUARD_URL);
const { parseMultipleTransactions } = await import(PARSER_URL);
const TIME_LINES = ["어제 1000원짜리 오늘 안", "어제 1000원씩 오늘 안", "어제 커피 1000원 오늘", "빵 1000원짜리 아직", "커피 1000원 아직 안 먹음", "정가 1000원 빵",
  "반값 1000원 빵", "신한카드 1000원 결제", "점심 1000원 결제함", "카드 1000 결제 2000원"];
const TIME_SEEDS = ["1만원 보내려다가 ", "1000원씩 두 번 ", "1000원짜리 할인 ", "1000 20% 할인 ", "어제 오늘 ", "어제 ", "결제 안 했어 ", "아직 ", "1000 ", "1000원 ", "려다 ", "씩 ", "반값 ", "정가 1000 ", "1만 2천 ", "할인 "];
const TIME_FLOOR_MS = 0.05;
const TIME_ABS_MS = 25;
function guardTime(text) {
  const rows = parseMultipleTransactions(text, {});
  guardFn(text, rows, TODAY);
  const started = performance.now();
  guardFn(text, rows, TODAY);
  const reps = Math.max(1, Math.min(64, Math.ceil(20 / Math.max(performance.now() - started, 0.001)))); // 한 묶음 약 20ms — 한 번만 재면 쓰레기 수거 하나에 흔들린다
  let best = Infinity;
  for (let batch = 0; batch < 5; batch += 1) {
    const at = performance.now();
    for (let i = 0; i < reps; i += 1) guardFn(text, rows, TODAY);
    best = Math.min(best, (performance.now() - at) / reps);
  }
  return { best, rows: rows.length };
}
const parseTime = (text) => { const at = performance.now(); for (let i = 0; i < 3; i += 1) parseMultipleTransactions(text, {}); return (performance.now() - at) / 3; };
// 줄마다 금액을 달리 적는다(같은 줄이 되풀이되면 한 번의 판정 안에서 금액 자리를 다시 쓰므로 실제보다 빠르게 잰다).
const lineBody = (line, n) => Array.from({ length: n }, (_, i) => line.replace("1000", String(1000 + i * 10))).join("\n");
let slowest = { ms: 0, label: "", rows: 0, chars: 0, parse: 0 };
const ratioCheck = (label, makeShort, makeLong, minRows) => {
  let short = guardTime(makeShort()), long = guardTime(makeLong());
  // 다른 일에 밀린 한 구간의 잡음으로 실패하지 않게, 기준을 넘으면 두 번까지 다시 재어 가장 짧은 값을 쓴다(길이의 제곱이면 다시 재도 넘는다).
  for (let again = 0; again < 2 && (Math.max(long.best, TIME_FLOOR_MS) > 8 * Math.max(short.best, TIME_FLOOR_MS) || long.best > TIME_ABS_MS); again += 1) {
    short = { ...short, best: Math.min(short.best, guardTime(makeShort()).best) };
    long = { ...long, best: Math.min(long.best, guardTime(makeLong()).best) };
  }
  const text = makeLong();
  check(() => ok(long.rows >= minRows, `${label}: 해석기가 읽은 행 ${long.rows}개(${minRows}개 이상, ${text.length}자)`), "time");
  check(() => ok(text.length <= 1500, `${label}: 글 ${text.length}자가 안전망이 보는 길이(1,500자) 이하`), "time");
  check(() => ok(Math.max(long.best, TIME_FLOOR_MS) <= 8 * Math.max(short.best, TIME_FLOOR_MS), `${label}: 긴 글 ${long.best.toFixed(3)} ms 가 짧은 글 ${short.best.toFixed(3)} ms 의 8배 이하(길이 4배, 제곱이면 16배)`), "time");
  check(() => ok(long.best <= TIME_ABS_MS, `${label}: 긴 글 판정 ${long.best.toFixed(3)} ms 가 ${TIME_ABS_MS} ms 이하`), "time");
  if (long.best > slowest.ms) slowest = { ms: long.best, label, rows: long.rows, chars: text.length, parse: parseTime(text) };
};
for (const line of TIME_LINES) {
  const n = Math.min(100, Math.floor(1500 / (line.length + 2))); // 줄 길이에 따라 78~100줄 — 줄마다 기록이 하나 이상이다
  ratioCheck(`여러 줄 ‘${line}’`, () => lineBody(line, Math.floor(n / 4)), () => lineBody(line, n), n);
}
{
  const mixed = (n) => Array.from({ length: n }, (_, i) => TIME_LINES[i % TIME_LINES.length].replace("1000", String(1000 + i * 10))).join("\n").slice(0, 1500);
  ratioCheck("여러 줄 섞음", () => mixed(25), () => mixed(100), 90);
}
const timeBody = (seed, n) => seed.repeat(Math.ceil(n / seed.length)).slice(0, n);
// 한 줄 글 두 꼴: 끝에 금액이 있는 글과 금액 하나 뒤에 씨앗이 길게 이어지는 글(1번의 꼬리 판정이 가장 긴 꼬리를 본다).
const TIME_SHAPES = [["끝 금액", (body) => `커피 1000원 ${body} 빵 3000`], ["긴 꼬리", (body) => `커피 1000원 ${body}`]];
for (const [label, shape] of TIME_SHAPES) {
  for (const seed of TIME_SEEDS) ratioCheck(`한 줄 ${label} 씨앗 ${JSON.stringify(seed)}`, () => shape(timeBody(seed, 350)), () => shape(timeBody(seed, 1400)), 1);
}

// 해석+판정 시간(적용 3, Codex 재검토 P2 — 앞 검사는 안전망만 가장 빠른 값으로 쟀고 해석기 시간은 적기만 했다): 본 처리가 하는 대로 받은 때의 시각 안에서
// parseMultipleTransactions → kakaoRecordGuardV229120 을 ENTRY_RUNS 번 재어 중앙값을 쓴다(벽시계 잡음에 덜 흔들리게). 글: 한 줄에 카드 승인 40건 안팎(쉼표·빈칸으로 이음,
// 카드별 금액 꼴)과 여러 줄 83~100줄(1,500자 아래 — 위 줄 꼴과 승인 줄·하지 않은 말 줄).
//  ④ 가장 느린 글의 중앙값이 ENTRY_ABS_MS 이하(제곱으로 번지는 꼴을 잡는 넉넉한 상한 — 이 컴퓨터에서 잰 값은 마지막 줄 앞에 적는다. 다른 일에 밀린 구간이면 두 번까지 다시 잰다).
//  ⑤ 한 줄 승인 10건과 40건의 중앙값 비가 8배 이하(길이 4배 — 제곱이면 16배).
const DATE_URL = new URL("../src/modules/nlu/date-payment.js", import.meta.url).href;
const { withKstNowAtV229153 } = await import(DATE_URL);
const ENTRY_AT = Date.UTC(2026, 11, 2, 3, 0, 0); // 한국 12-02 12:00
const ENTRY_RUNS = 15;
const ENTRY_ABS_MS = 120;
const entryOnce = (text) => withKstNowAtV229153(ENTRY_AT, () => guardFn(text, parseMultipleTransactions(text, {}), TODAY));
function entryMedian(text) {
  entryOnce(text);
  const samples = [];
  for (let i = 0; i < ENTRY_RUNS; i += 1) {
    const at = performance.now();
    entryOnce(text);
    samples.push(performance.now() - at);
  }
  samples.sort((a, b) => a - b);
  return samples[samples.length >> 1];
}
const ENTRY_CARDS = ["삼성", "신한", "국민", "현대", "롯데", "하나", "우리", "농협"];
const approvalLine = (n, sep) => Array.from({ length: n }, (_, i) => `${ENTRY_CARDS[i % ENTRY_CARDS.length]}카드 ${1000 + i * 10} 승인 ${5000 + i * 100}원`).join(sep);
const perCardLine = (n) => Array.from({ length: n }, (_, i) => `${ENTRY_CARDS[i % ENTRY_CARDS.length]}카드 ${1000 + i * 10} ${5000 + i * 100}원 현금`).join(", ");
const ENTRY_CASES = [
  ["한 줄 승인 40건(쉼표)", approvalLine(40, ", "), 40], ["한 줄 승인 40건(빈칸)", approvalLine(40, " "), 40], ["한 줄 카드별 금액 40건", perCardLine(40), 80],
  ["여러 줄 승인", approvalLine(Math.floor(1500 / 22), "\n"), 60],
  ["여러 줄 하지 않은 말", Array.from({ length: 88 }, (_, i) => (i % 2 ? "결제 안 했어" : `점심 ${9000 + i * 10}원`)).join("\n"), 40],
  ...TIME_LINES.map((line) => { const n = Math.min(100, Math.floor(1500 / (line.length + 2))); return [`여러 줄 ‘${line}’`, lineBody(line, n), n]; }),
];
let entrySlowest = { ms: 0, label: "", chars: 0 };
for (const [label, text, minRows] of ENTRY_CASES) {
  const rows = withKstNowAtV229153(ENTRY_AT, () => parseMultipleTransactions(text, {})).length;
  check(() => ok(rows >= minRows && text.length <= 1500, `해석+판정 ${label}: 해석기가 읽은 행 ${rows}개(${minRows}개 이상), 글 ${text.length}자(1,500자 이하)`), "entry");
  let ms = entryMedian(text);
  for (let again = 0; again < 2 && ms > ENTRY_ABS_MS; again += 1) ms = Math.min(ms, entryMedian(text));
  check(() => ok(ms <= ENTRY_ABS_MS, `해석+판정 ${label}: 중앙값 ${ms.toFixed(2)} ms 가 ${ENTRY_ABS_MS} ms 이하`), "entry");
  if (ms > entrySlowest.ms) entrySlowest = { ms, label, chars: text.length };
}
{
  let short = entryMedian(approvalLine(10, ", ")), long = entryMedian(approvalLine(40, ", "));
  for (let again = 0; again < 2 && long > 8 * Math.max(short, TIME_FLOOR_MS); again += 1) {
    short = Math.min(short, entryMedian(approvalLine(10, ", ")));
    long = Math.min(long, entryMedian(approvalLine(40, ", ")));
  }
  check(() => ok(long <= 8 * Math.max(short, TIME_FLOOR_MS), `해석+판정 한 줄 승인 40건 ${long.toFixed(2)} ms 가 10건 ${short.toFixed(2)} ms 의 8배 이하`), "entry");
}

if (failures.length) {
  console.error(`실패 ${failures.length}건:`);
  for (const line of failures.slice(0, 80)) console.error(`  - ${line}`);
  process.exit(1);
}
console.log(`판정 시간(이 컴퓨터): 가장 느린 글 ${slowest.label} — ${slowest.rows}행 ${slowest.chars}자 ${slowest.ms.toFixed(3)} ms (같은 글의 해석기 ${slowest.parse.toFixed(2)} ms)`);
console.log(`해석+판정 시간(이 컴퓨터, 중앙값): 가장 느린 글 ${entrySlowest.label} — ${entrySlowest.chars}자 ${entrySlowest.ms.toFixed(2)} ms`);
done();
