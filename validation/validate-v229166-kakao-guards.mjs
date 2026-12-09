// 카카오 저장 직전 안전망·분류 표 없음 기억 검사(2026-12-09 전체 점검의 카카오 쪽 — K 갈래). 금액·날짜 읽기와 조각 나누기는 바꾸지 않았다: 새 판정은 해석기가 낸 기록과
// 받은 글만 보고, 애매하면 저장하지 않고 되묻는다. DB 구조·SQL·운영 변수·새 설정 줄·1년 캐시 자산은 바꾸지 않았다.
//  K1  낱말 조각과 맨 금액 조각이 섞인 한 줄(‘2080 치약 4500’ = 2,080원 [기타지출] + 치약 4,500원 두 건, ‘이천 쌀 30000’·‘5000 커피 4500’·‘커피 4500 5000’ 도)을 저장하지 않고
//      되묻는다. 조건: 한 줄 글에서 사람이 구분 부호·이음말로 나누지 않은 한 토막이 금액 자리에서만 둘 이상으로 나뉘었고, 그 가운데 금액 말고는 글자가 없는 조각(맨 금액)과
//      제 낱말이 있는 조각이 함께 기록이 됐을 때. 답은 맨 금액으로 쓴 글과 읽은 금액을 그대로 보이고, 예문은 받은 글로 만들 수 있을 때만 받은 글로(맨 금액을 바로 뒤 낱말
//      조각에 붙인 꼴이 그 조각의 기록과 같은 구분·금액·날짜의 한 건으로 읽히고 안전망·금액 상한에 걸리지 않을 때 — 40자 안. 해석기가 붙인 머리 날짜는 예문 앞에 두고,
//      날짜 말로 시작하는 낱말 조각은 붙이지 않는다). 아니면 고정 예문.
//      그대로 두는 것: 모든 조각이 맨 금액(‘3000 5000’), 날짜 말·결제수단 말·구분 낱말이 붙은 금액 조각(‘어제 5000 오늘 3000’·‘카드 5000 커피 4500’·‘지출 2080 치약 4500’),
//      사람이 구분 부호·이음말·줄바꿈으로 나눈 글(‘5000, 커피 4500’·여러 줄), 금액으로 시작해 낱말로 끝나는 꼴(‘4000 커피 5000 라면’), 합계 끝말, 한 건으로 읽히는 글
//      (‘5000 월세’·‘2080치약 4500’·‘이천쌀 30000’·금액 하나뿐인 ‘이천 쌀’·‘2080 치약’ — 다음 판 후보로 남김).
//      차례: 앞 판 안전망(외화·대출 이자·건물 번호·남이 낸 돈·작은 금액·할인)이 먼저다 — 그 답은 그대로. 방·1:1 같은 판정. 수정 창 위에서는 창을 닫고 묻고(기록 그대로),
//      한 줄 수정·별도 구매·명령어 글에는 걸리지 않는다. 늦은 답도 같은 판정(‘저장 확인이 늦어지고 있어요’ 대신 되묻기).
//  K2  분류 표가 없다는 답(404 PGRST205)을 기억하는 시간 10분 → 1시간(같은 인스턴스·같은 DB). 기억하는 동안 분류 표를 다시 읽지 않고(카카오 저장·웹 화면), 끝나면 한 번
//      다시 읽는다. 표가 있는 모드는 기억이 생기지 않아 요청마다 읽는다(예전 그대로). ‘표 없음’ 이 아닌 실패(503)는 기억하지 않는다.
// DB 호출: 되묻기는 앞 판 되묻기 길 실측(1:1 3·방 7) 이하이고 쓰기 0(바탕은 같은 말을 저장했다 — 11 이상), 저장 길은 바탕 실측 이하, 분류 표 없음 기억은 같은 장면의
// 첫 저장보다 한 번 적다.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 시계는 장면마다 고정한다(KST 2026-12-09 수요일). K2 의 기억 시간은 장면 안에서 Date.now 를 고정·이동해 잰다(벽시계에
// 기대지 않는다). 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { app, BASE, counter, failure, fixture, intercept, putSetting, withClock, withoutRoomMention } from "./lib-audit-v22934.mjs";

const PARSER = await import(new URL("../src/modules/nlu/transaction-parser.js", import.meta.url).href);
const GUARDS = await import(new URL("../src/modules/kakao/request-guards.js", import.meta.url).href);

const SECRET = "validate-v229166-kakao-guards-secret";
const hex = (label) => crypto.createHash("sha256").update(`v229166-kakao-guards-${label}`).digest("hex") + "ab";
const { ok, eq: eqRaw, done } = counter("카카오 저장 직전 안전망(낱말 조각과 섞인 맨 금액 되묻기)·분류 표 없음 기억 1시간 — 바뀌지 않는 말·DB 호출");
const eq = (actual, expected, message) => eqRaw(actual, expected, `${message} (실제 ${JSON.stringify(actual)?.slice(0, 400)})`);
const failures = [];
const check = (fn, label) => { try { fn(); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 600)}`); } };

const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home 소유자)
const NEWCOMER = "kakao_login:v229166-newcomer"; // 방에 처음 온 사람(구성원 아님)
const TODAY = "2026-12-09";
const YESTERDAY = "2026-12-08";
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
const at = (ymd, hm = "12:00") => { globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${ymd}T${hm}:00+09:00`); };
const payloadFor = (utterance, { user, room = "" }) => {
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  return { bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] };
};
const outputText = (o) => o?.simpleText?.text ?? [o?.textCard?.title, o?.textCard?.description].filter(Boolean).join("\n");
const rowView = (row) => ({ id: String(row.id), date: String(row.transaction_date || ""), type: row.type, amount: Number(row.amount), category: String(row.category || ""), memo: String(row.memo || ""),
  raw: String(row.raw_text || ""), pay: String(row.payment_method || ""), deleted: String(row.deleted_at || "") });
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). DB 호출은 답을 낸 뒤의 일(waitUntil)까지 센다(inlineCalls = 답까지). 단추 = 바로답 + 카드 단추(방은 카드 단추로 바뀐다).
async function say(fx, utterance, { user = BIN, room = "", keep = false, gap = 20 } = {}) {
  if (!keep) clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += gap * 1000;
  const before = new Map(fx.db.transactions.map((row) => [String(row.id), JSON.stringify(rowView(row))]));
  const jobs = [];
  let calls = 0, inlineCalls = 0, replied = false, txWrites = 0, writes = 0;
  const restore = intercept(async ({ url, method }) => {
    if (url.pathname.startsWith("/rest/v1/")) { calls += 1; if (!replied) inlineCalls += 1; }
    if (method !== "GET" && url.pathname === "/rest/v1/transactions") txWrites += 1;
    // 잠금(claim·release)·인증 시도 밖의 모든 쓰기.
    if (method !== "GET" && url.pathname.startsWith("/rest/v1/") && !/\/rpc\/accountbook_(?:claim_operation|release_operation|auth_attempt)$/.test(url.pathname)) writes += 1;
    return null;
  });
  let raw = "";
  try {
    const response = await app.fetch(new Request(`${BASE}/skill`, {
      method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
      body: JSON.stringify(payloadFor(room ? `@말해가계부 ${utterance}` : utterance, { user, room })),
    }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    raw = await response.text();
    replied = true;
    for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  } finally { restore(); }
  let body = null;
  try { body = JSON.parse(raw); } catch (_) {}
  const outputs = body?.template?.outputs || [];
  const added = [], changed = [];
  for (const row of fx.db.transactions) {
    const id = String(row.id);
    if (!before.has(id)) added.push(rowView(row));
    else if (before.get(id) !== JSON.stringify(rowView(row))) changed.push(rowView(row));
  }
  const cards = outputs.flatMap((o) => o?.textCard?.buttons || []).filter((b) => b?.action !== "mention");
  const buttons = [...(body?.template?.quickReplies || []), ...cards].map((q) => ({ label: String(q.label || ""), text: String(q.messageText ?? "") }));
  const text = outputs.map(outputText).join("\n");
  return { raw, text, plain: room ? withoutRoomMention(text) : text, buttons, added, changed, calls, inlineCalls, txWrites, writes };
}
const sceneWith = (options, task) => withClock(TODAY, () => fixture(async (fx) => {
  resetIsolateState();
  fx.env.KAKAO_SKILL_SECRET = SECRET;
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  at(TODAY, "09:00");
  try { return await task(fx); } finally { resetIsolateState(); }
}, options));
const scene = (task) => sceneWith({}, task);
let roomSeq = 0;
async function newRoom(fx) {
  roomSeq += 1;
  const room = hex(`room-${roomSeq}`);
  const linked = await say(fx, "단톡방 연결 HOME2265", { user: BIN, room });
  if (!/연결/.test(linked.text)) throw new Error(`방 연결 실패: ${linked.text.slice(0, 120)}`);
  return room;
}
const liveRows = (fx) => fx.db.transactions.filter((r) => r.household_id === "house-home" && !r.deleted_at && [TODAY, YESTERDAY].includes(String(r.transaction_date))).map(rowView);
const labels = (reply) => reply.buttons.map((b) => `${b.label}→${b.text}`);
const savedView = (rows) => rows.map((r) => `${r.date}|${r.type}|${r.amount}|${r.memo}|${r.pay}|${r.raw}`).join(" / ");
const PATH_CALLS = {};
const notePath = (name, calls) => { (PATH_CALLS[name] ||= []).push(calls); };

// ── K1 낱말 조각과 섞인 맨 금액 조각 ───────────────────────────────────────────────────────────────────────────
const FIXED_EXAMPLE = "2080치약 4500원";
const askText = (token, amount, example = FIXED_EXAMPLE) => `‘${token}’ 부분이 따로 쓴 돈 ${amount}원으로 읽혀서 저장하지 않았어요.\n이름의 일부면 이름에 붙여 쓰고, 따로 쓴 돈이면 한 건씩 보내 주세요.\n예: ${example}`;
const LONG_NAME = `${"아주".repeat(14)} 긴 이름의 물건`;
// [보내는 말, 맨 금액으로 쓴 글, 읽은 금액, 받은 글로 만든 예문(없으면 고정 예문), 바탕이 저장하던 건수]
const K1_ASK = [
  // 이름에 든 수(바탕: 수가 따로 한 건 [기타지출] + 낱말 조각 한 건)
  ["2080 치약 4500", "2080", "2,080", "2080치약 4500"],
  ["1865 와인 25000", "1865", "1,865", "1865와인 25000"],
  ["1664 블랑 4500", "1664", "1,664", "1664블랑 4500"],
  ["4711 향수 30000", "4711", "4,711", "4711향수 30000"],
  ["881 맥주 3000", "881", "881", "881맥주 3000"],
  ["100 버스 1500", "100", "100", "100버스 1500"],
  // 한글 수로 읽히는 이름
  ["이천 쌀 30000", "이천", "2,000", "이천쌀 30000"],
  ["사천 탕수육 25000", "사천", "4,000", "사천탕수육 25000"],
  ["삼천 김밥 5000", "삼천", "3,000", "삼천김밥 5000"],
  ["오천 족발 30000", "오천", "5,000", "오천족발 30000"],
  // 맨 금액이 앞·뒤
  ["5000 커피 4500", "5000", "5,000", "5000커피 4500"],
  ["커피 4500 5000", "5000", "5,000", ""],
  // 이웃 꼴: 머리 날짜가 맨 금액 조각의 기록에 붙는 글(쓴 조각은 맨 금액), 구분 부호가 다른 곳에 있는 한 줄(그 토막은 금액 자리에서만 나뉨), 번호 표식, 끝 마침표·‘원’
  ["어제 커피 4500 5000", "5000", "5,000", ""],
  // 머리 날짜가 뒤 낱말 조각의 기록에도 붙는 글: 예문에 그 날짜 말을 앞에 둔다(예문대로 보내면 같은 날짜로 저장된다)
  ["어제 커피 4500 5000 김밥 3000", "5000", "5,000", "어제 5000김밥 3000"],
  ["12월 3일 커피 4500 5000 김밥 3000", "5000", "5,000", "12월 3일 5000김밥 3000"],
  // 낱말 조각이 날짜 말로 시작하는 글: 붙여 쓰면 날짜 말이 이름에 붙어 버려(‘100오늘 커피’) 받은 글로 예문을 만들지 않는다(‘내일’ 은 날짜까지 달라진다)
  ["100 오늘 커피 4500", "100", "100", ""],
  ["100 내일 커피 4500", "100", "100", ""],
  ["2080 치약 4500, 커피 4500", "2080", "2,080", "2080치약 4500"],
  ["커피 4500, 5000 택시 8000", "5000", "5,000", "5000택시 8000"],
  ["1. 2080 치약 4500", "2080", "2,080", "2080치약 4500"],
  ["커피 4500 5000.", "5000", "5,000", ""],
  ["커피 4500 5,000원", "5,000원", "5,000", ""],
  // 전각 숫자(해석기처럼 반각으로 접어 본다), 카드 끝 번호(해석기처럼 떼고 본다)
  ["２０８０ 치약 ４５００", "2080", "2,080", "2080치약 4500"],
  ["국민카드 1234 커피 4500 5000", "5000", "5,000", ""],
  // 목록 표식 한 줄(해석기처럼 표식을 떼고 본다), 붙여 쓴 금액이 조각 안에서 다시 나뉘는 글(해석기처럼 금액 끝 나누기를 두 번 한다 — ‘커피 5000점심 9000’ 이 두 조각)
  ["- 2080 치약 4500", "2080", "2,080", "2080치약 4500"],
  ["커피 5000점심 9000 3000", "3000", "3,000", ""],
  // 끝에 날짜만 쓴 조각(해석기처럼 앞 토막에 이어 붙여 본다 — 뒤 낱말 조각의 원문이 ‘택시 8000 어제’), 한 줄 번호 목록·금액 있는 세미콜론의 한 항목
  ["커피 4500 5000 택시 8000, 어제", "5000", "5,000", "5000택시 8000 어제"],
  ["1. 커피 3000 2. 5000 택시 8000", "5000", "5,000", "5000택시 8000"],
  ["커피 3000; 5000 택시 8000", "5000", "5,000", "5000택시 8000"],
  // 금액에 붙여 쓴 이음말(‘4500랑’)은 쉼표처럼 끊는 자리다 — 끊은 묶음 안에 맨 금액 조각과 낱말 조각이 함께 있으면 묻는다(예문은 같은 묶음의 바로 뒤 낱말 조각으로만)
  ["2080 치약 4500랑 커피 3000", "2080", "2,080", "2080치약 4500"],
  ["커피 4500랑 5000 택시 8000", "5000", "5,000", "5000택시 8000"],
  ["커피 4500 5000랑 택시 8000", "5000", "5,000", ""],
  // 금액 셋, 수입 낱말과 섞인 맨 금액
  ["편의점 1500 2000 3000", "2000", "2,000", ""],
  ["월급 300만원 50만원", "50만원", "500,000", ""],
  // 예문 규칙: 붙여 쓴 꼴이 한 건으로 읽히면 받은 글로(‘3000만두’·맨 금액 안의 빈칸을 뺀 ‘2천김밥’), 두 건으로 읽히거나(‘5000원두’) 40자를 넘거나 금액 상한을 넘으면 고정 예문
  ["3000 만두 5000", "3000", "3,000", "3000만두 5000"],
  ["2 천 김밥 3000", "2 천", "2,000", "2천김밥 3000"],
  ["5000 원두 12000", "5000", "5,000", ""],
  // 붙여 쓴 꼴의 첫 건이 낱말 조각의 기록과 구분·금액·날짜가 같아도, 두 건으로 다시 갈리면 고정 예문이다: ‘5000원결제 5000’ 은 5,000원 + ‘결제 5000’ 두 건으로 읽히는데 뒤 건에
  // 낱말이 없어 안전망에도 걸리지 않는다 — ‘한 건’ 확인만이 이 글을 예문으로 쓰지 않게 막는다(지은 문장)
  ["5000 원결제 5000", "5000", "5,000", ""],
  [`3000 ${LONG_NAME} 4500`, "3000", "3,000", ""],
  ["5000 커피 999999999999", "5000", "5,000", ""],
  // 맨 금액 바로 뒤 조각이 낱말 조각이 아니면(결제수단 말만 붙은 금액 ‘카드 5000’) 예문을 만들지 않는다. 붙여 쓴 꼴이 다른 되묻기에 걸려도(‘천n빵 커피 4500’ = 나눠 낸 돈 되묻기) 쓰지 않는다.
  // ‘100 어제 커피 4500’ 은 낱말 조각이 날짜 말로 시작해 만들지 않는다(붙여 쓴 ‘100어제 커피 4500’ 은 날짜 되묻기에도 걸린다)
  ["커피 4500 3000 카드 5000", "3000", "3,000", ""],
  ["천 n빵 커피 4500", "천", "1,000", ""],
  ["100 어제 커피 4500", "100", "100", ""],
  // 단위까지 쓴 맨 금액(‘오천원’·‘만 원’·띄어 쓴 ‘오십 오만 오천원’)으로는 붙여 쓴 예문을 만들지 않는다(붙여 쓴 ‘오천원택시 8000’ 이 한 건으로 읽혀도 — 돈이라고 적은 글을
  // 이름에 붙여 쓰라고 권하지 않는다). 단위 없는 한글 수(‘오천 택시 8000’)는 받은 글로 만든다.
  ["오천원 택시 8000", "오천원", "5,000", ""],
  ["만 원 커피 4500", "만원", "10,000", ""],
  ["오십 오만 오천원 택시 8000원", "오십오만오천원", "555,000", ""],
  ["오천 택시 8000", "오천", "5,000", "오천택시 8000"],
  // 앞 판 검사가 ‘그대로 저장’ 을 단언하던 글 가운데 이 꼴인 것(그 검사들의 기대값을 이 판 꼴로 고쳤다): 갈리지 않는 한글 금액 둘, 나눠 낸 한 끼의 현금 몫, 금액에 붙은 뒷말
  // (‘씩 12회 할부’·‘어치’), 앞 금액의 이름이 뒤 조각에 붙던 글(‘쿠폰 커피’), 치수 범위(250~255 — 물결표 뒤의 255 가 뒤 낱말 조각과 한 묶음)
  ["과일 오천 이천원", "이천원", "2,000", ""],
  ["복사 백오원 십원", "십원", "10", ""],
  ["점심 신한카드 5000 3000원 현금 총 8000원", "3000원", "3,000", ""],
  ["3만원씩 12회 할부 교통비 7000원", "3만원", "30,000", ""],
  ["5천원 쿠폰 샀어 커피 4500", "5천원", "5,000", ""],
  ["운동화 250~255 고민하다 89000원", "255", "255", "255고민하다 89000원"],
  ["5만원어치 주유 커피 4000", "5만원", "50,000", ""],
  // 앞 판 검사 파일의 해석기 단위 문장(앱 요청으로는 처음 보는 글): ‘짜리’ 금액, 나이 말 ‘만 3세’, 띄어 쓴 ‘백 엔드’, 띄어 쓴 한글 금액, 수가 이름 뒤에 온 글, 앞 기록 없이 보낸 고치는 말
  ["3만원짜리 티셔츠 바지 5만원", "3만원", "30,000", ""],
  ["만 3세 입장료 5000", "만", "10,000", "만3세 입장료 5000"],
  ["백 엔드 강의 30000원", "백", "100", "백엔드 강의 30000원"],
  ["오십 오만 월세", "오십", "50", ""],
  ["택시 300 15000원", "15000원", "15,000", ""],
  ["5000원 아냐 6000원", "5000원", "5,000", ""],
];
// 그대로 저장하는 말(바탕과 같은 행 — 날짜|구분|금액|메모|결제수단|원문). 분류는 이 검사가 보지 않는다(분류 규칙은 다른 검사의 몫).
const K1_SAME = [
  // 지시서의 ‘그대로 두는 것’
  ["3000 5000", `${TODAY}|expense|3000|기타지출||3000 / ${TODAY}|expense|5000|기타지출||5000`],
  ["어제 5000 오늘 3000", `${YESTERDAY}|expense|5000|기타지출||어제 5000 / ${TODAY}|expense|3000|기타지출||오늘 3000`],
  ["카드 5000 커피 4500", `${TODAY}|expense|5000|기타지출|카드|카드 5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["5000, 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["5000; 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["5000 / 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["5000 · 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["5000 그리고 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["5000 또 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["1. 5000 2. 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  // 괄호 번호 목록: 번호 표식 ‘2)’ 는 다듬으면 빈칸만 남는다 — 항목을 먼저 나누지 않으면 한 토막 ‘5000 2 커피 4500’ 이 되어 묻게 된다
  ["1) 5000 2) 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  // 맨 금액뿐인 토막과 다른 토막의 낱말 기록(같은 토막에 낱말 조각이 없다), 날짜만 쓴 조각이 다음 조각들에 붙는 글
  ["3000 5000, 커피 4500", `${TODAY}|expense|3000|기타지출||3000 / ${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["어제, 5000, 커피 4500", `${YESTERDAY}|expense|5000|기타지출||어제 5000 / ${YESTERDAY}|expense|4500|커피||어제 커피 4500`],
  // 결제수단 말만 붙은 금액 조각은 낱말 조각이 아니다(같은 토막의 맨 금액과 함께여도 묻지 않는다 — 다른 토막에 낱말 기록이 있어도)
  ["카드 5000 3000, 커피 4500", `${TODAY}|expense|5000|기타지출|카드|카드 5000 / ${TODAY}|expense|3000|기타지출||3000 / ${TODAY}|expense|4500|커피||커피 4500`],
  // 금액에 붙여 쓴 이음말·부호(해석기가 뒤 조각 머리에서 떼어 내는 ‘랑’·‘하고’·‘및’·‘정도’·더하기 표·마침표)로 이은 글은 쉼표로 나눈 글과 같게 둔다
  ["커피 4500랑 5000", `${TODAY}|expense|4500|커피||커피 4500 / ${TODAY}|expense|5000|기타지출||5000`],
  ["5000랑 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["커피 4500 하고 5000", `${TODAY}|expense|4500|커피||커피 4500 / ${TODAY}|expense|5000|기타지출||5000`],
  ["5000하고 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["커피 4500 및 5000", `${TODAY}|expense|4500|커피||커피 4500 / ${TODAY}|expense|5000|기타지출||5000`],
  ["커피 4500 정도 5000", `${TODAY}|expense|4500|커피||커피 4500 / ${TODAY}|expense|5000|기타지출||5000`],
  ["5000 + 커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["커피 4500. 5000", `${TODAY}|expense|4500|커피||커피 4500 / ${TODAY}|expense|5000|기타지출||5000`],
  ["2080. 치약 4500", `${TODAY}|expense|2080|기타지출||2080 / ${TODAY}|expense|4500|치약||치약 4500`],
  ["5000\n커피 4500", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["커피 4500\n5000\n택시 8000", `${TODAY}|expense|4500|커피||커피 4500 / ${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|8000|택시||택시 8000`],
  ["2080 치약 4500\n커피 4500", `${TODAY}|expense|2080|기타지출||2080 / ${TODAY}|expense|4500|치약||치약 4500 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["4000 커피 5000 라면", `${TODAY}|expense|4000|커피||4000 커피 / ${TODAY}|expense|5000|라면||5000 라면`],
  ["커피 4000 택시 8000 총 12000원", `${TODAY}|expense|4000|커피||커피 4000 / ${TODAY}|expense|8000|택시||택시 8000`],
  ["커피 4500 택시 8000", `${TODAY}|expense|4500|커피||커피 4500 / ${TODAY}|expense|8000|택시||택시 8000`],
  ["5000 월세", `${TODAY}|expense|5000|월세||5000 월세`],
  ["2080치약 4500", `${TODAY}|expense|4500|2080치약||2080치약 4500`],
  ["이천쌀 30000", `${TODAY}|expense|30000|이천쌀||이천쌀 30000`],
  // 금액 하나뿐인 앞 숫자 이름(이 판에서 고치지 않음 — 다음 판 후보)
  ["이천 쌀", `${TODAY}|expense|2000|쌀||이천 쌀`],
  ["2080 치약", `${TODAY}|expense|2080|치약||2080 치약`],
  // 이웃 꼴(이 판에서 묻지 않음): 모든 조각이 맨 금액, 결제수단·날짜·구분 낱말이 붙은 금액 조각, 뒤에 말이 이어져 금액 앞에서 나뉘는 글, 말꼬리가 붙은 금액, 한 건으로 읽히는 글
  ["5000 6000 7000", `${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|6000|기타지출||6000 / ${TODAY}|expense|7000|기타지출||7000`],
  ["현금 5000 커피 4500", `${TODAY}|expense|5000|기타지출|현금|현금 5000 / ${TODAY}|expense|4500|커피||커피 4500`],
  ["커피 4500 어제 5000", `${TODAY}|expense|4500|커피||커피 4500 / ${YESTERDAY}|expense|5000|기타지출||어제 5000`],
  ["지출 2080 치약 4500", `${TODAY}|expense|2080|기타지출||지출 2080 / ${TODAY}|expense|4500|치약||치약 4500`],
  ["어제 2080 치약 4500", `${YESTERDAY}|expense|2080|기타지출||어제 2080 / ${YESTERDAY}|expense|4500|치약||어제 치약 4500`],
  ["2080 치약 4500 카드", `${TODAY}|expense|2080|치약||2080 치약 / ${TODAY}|expense|4500|기타지출|카드|4500 카드`],
  ["커피 4500 5000원이요", `${TODAY}|expense|4500|커피||커피 4500 / ${TODAY}|expense|5000|기타지출||5000원 이요`],
  ["100 만두 4500", `${TODAY}|expense|4500|100 만두||100 만두 4500`],
  // 앞 판 검사의 이웃 꼴(그 검사들이 지금도 ‘그대로 저장’ 으로 단언한다): 금액 조각마다 제 낱말이 있는 글(금액에 붙은 뒷말 ‘어치’·‘씩 12회 할부’ 가 뒤 조각으로 넘어가도),
  // 결제수단 말이 붙은 금액 조각(‘3000원은 현금으로 냄’ — 낱말 조각도 맨 금액도 아니다), 낱말 없는 두 조각(카드 이름·‘결제’ 만 붙은 금액)
  ["주유 5만원어치 커피 4000", `${TODAY}|expense|50000|주유||주유 5만원 / ${TODAY}|expense|4000|커피||어치 커피 4000`],
  ["만원어치 주유 8000원 택시", `${TODAY}|expense|10000|주유||만원어치 주유 / ${TODAY}|expense|8000|택시||8000원 택시`],
  ["과일 오천 이천원 봉투", `${TODAY}|expense|5000|과일||과일 오천 / ${TODAY}|expense|2000|봉투||이천원 봉투`],
  ["복사 백오원 십원 봉투", `${TODAY}|expense|105|복사||복사 백오원 / ${TODAY}|expense|10|봉투||십원 봉투`],
  ["신발 3만원씩 12회 할부 교통비 7000원", `${TODAY}|expense|30000|신발||신발 3만원 / ${TODAY}|expense|7000|씩 12회 할부 교통비||씩 12회 할부 교통비 7000원`],
  ["커피 4500 5천원 쿠폰 샀어", `${TODAY}|expense|4500|커피||커피 4500 / ${TODAY}|expense|5000|쿠폰||5천원 쿠폰 샀어`],
  ["점심 신한카드 5000 3000원은 현금으로 냄", `${TODAY}|expense|5000|점심|신한카드|점심 신한카드 5000 / ${TODAY}|expense|3000|기타지출|현금|3000원 은 현금으로 냄`],
  ["삼성카드 5000 결제 3000원 합 8000원", `${TODAY}|expense|5000|기타지출|삼성카드|삼성카드 5000 / ${TODAY}|expense|3000|기타지출||결제 3000원`],
];
// 되묻기 DB 호출 상한 = 앞 판 되묻기 길 실측(1:1 사용자·구성원·설정 3, 방 7). 머리가 숫자가 아닌 글(한글 수 ‘이천 쌀 30000’·목록 표식 ‘- 2080 치약 4500’)은 바탕에서도 흐름 상태
// 읽기 셋이 더 있다(바탕 저장 길 1:1 14·방 12 — 다른 말은 11) — 그 두 글만 1:1 6·방 8.
const ASK_CALLS = { "1:1": 3, "방": 7 };
const ASK_CALLS_MORE = { "이천 쌀 30000": { "1:1": 6, "방": 8 }, "- 2080 치약 4500": { "1:1": 6, "방": 8 } };
for (const where of ["1:1", "방"]) {
  for (const [utterance, token, amount, example] of K1_ASK) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const before = fx.db.transactions.length;
      const reply = await say(fx, utterance, { room });
      const want = askText(token, amount, example || FIXED_EXAMPLE);
      const cap = (ASK_CALLS_MORE[utterance] || ASK_CALLS)[where];
      notePath(`${where} 맨 금액 되묻기`, reply.calls);
      check(() => eq(reply.plain, want, `K1 [${where}] ‘${utterance}’ 되묻기 글`), "K1");
      check(() => eq(`${reply.added.length}/${reply.changed.length}/${reply.txWrites}/${fx.db.transactions.length - before}`, "0/0/0/0", `K1 [${where}] ‘${utterance}’ 저장하지 않음(저장된 행 0)`), "K1");
      check(() => eq(labels(reply).join(" | "), "오늘기록→오늘기록", `K1 [${where}] ‘${utterance}’ 단추`), "K1");
      check(() => ok(reply.calls <= cap, `K1 [${where}] ‘${utterance}’ 되묻기 DB 호출 ${reply.calls} ≤ ${cap}`), "K1");
      // 답 글은 위에서 글자 그대로 견준다(값을 받는 말·앞날을 약속하는 말이 없는 세 줄) — 여기서는 줄 수와 예문 줄 하나만 따로 본다.
      check(() => ok(reply.plain.split("\n").length === 3 && reply.plain.split("\n").filter((line) => line.startsWith("예: ")).length === 1, `K1 [${where}] ‘${utterance}’ 답은 세 줄(예문 한 줄)`), "K1");
      if (where === "방") check(() => ok(reply.raw.includes(`예: @말해가계부 ${example || FIXED_EXAMPLE}`), `K1 [방] ‘${utterance}’ 예시 줄에 봇 부르기`), "K1");
    });
  }
  for (const [utterance, want] of K1_SAME) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      notePath(`${where} 그대로 저장`, reply.calls);
      check(() => eq(savedView(reply.added), want, `K1 [${where}] ‘${utterance.replace(/\n/g, "⏎")}’ 은 예전처럼 저장`), "K1 그대로");
      check(() => ok(!reply.plain.includes("따로 쓴 돈"), `K1 [${where}] ‘${utterance.replace(/\n/g, "⏎")}’ 에는 맨 금액 되묻기가 없다`), "K1 그대로");
    });
  }
}
// 받은 글로 만든 예문은 그대로 보내면 맨 금액 조각 바로 뒤 낱말 조각의 금액 한 건으로 저장된다(되묻지 않는다).
for (const [utterance, token, , example] of K1_ASK.filter((row) => row[3])) {
  await scene(async (fx) => {
    // 맨 금액 조각의 기록(원문 = 그 조각 그대로, 또는 해석기가 머리 날짜를 앞에 붙인 꼴 ‘어제 5000’) 바로 뒤 기록이 예문이 대신하는 낱말 조각이다.
    const parsed = PARSER.parseMultipleTransactions(utterance, {});
    const bareAt = parsed.findIndex((row) => { const raw = String(row.raw_text).trim(); return raw === token || (raw.endsWith(` ${token}`) && PARSER.extractLeadingDateHint(raw) === raw.slice(0, -token.length - 1)); });
    check(() => ok(bareAt >= 0, `K1 예문 ‘${utterance}’ 의 맨 금액 조각 기록을 찾는다`), "K1 예문");
    const want = parsed[bareAt + 1];
    const reply = await say(fx, example);
    check(() => eq(`${reply.added.length}|${reply.added[0]?.amount}|${reply.added[0]?.date}|${reply.added[0]?.raw}`, `1|${want?.amount}|${want?.transaction_date}|${example}`, `K1 예문 ‘${example}’ 을 보내면 한 건으로 저장(‘${utterance}’ 의 낱말 조각 금액·날짜)`), "K1 예문");
  });
}

// 차례: 앞 판 안전망이 먼저 받는 말은 그 답 그대로(맨 금액 조각 + 낱말 조각 꼴이기도 한 말들).
const BUILDING = (number, word) => `건물 번호로 보이는 ‘${number} ${word}’${word === "동" ? "을" : "를"} 금액으로 읽어서 저장하지 않았어요.\n번호에 붙여 ‘${number}${word}’ 처럼 다시 보내 주세요.\n예: ${number}${word} 관리비 50000원`;
const PAID_BY_OTHER = "다른 사람이 낸 돈으로 보여서 저장하지 않았어요.\n내가 낸 돈이면 앞에 ‘지출’ 을 붙여 다시 보내 주세요.\n예: 지출 밥 12000원";
const CURRENCY = "원화가 아닌 금액으로 보여서 저장하지 않았어요.\n원으로 바꾼 금액으로 다시 보내 주세요.\n예: 기념품 43500원";
const SMALL = (n) => `금액이 ${n}원으로 읽혀 저장하지 않았어요. 정말 ${n}원이면 "${n}원"처럼 원을 붙여 다시 보내 주세요.`;
const LOAN_INTEREST = "수입인지 지출인지 헷갈려서 아직 저장하지 않았어요.\n기록을 한 건씩, 앞에 ‘지출’ 이나 ‘수입’ 을 붙여 다시 보내 주세요.\n예: 수입 중고 자전거 15만원";
const DISCOUNT = "할인·쿠폰·포인트 금액이 함께 적혀 있어서 저장하지 않았어요.\n실제로 낸 금액만 다시 보내 주세요.\n예: 다이소 7000원";
const EARLIER = [
  ["101 동 관리비 50000원", "building_number", BUILDING("101", "동")],
  ["101 호 관리비 50000원", "building_number", BUILDING("101", "호")],
  ["5000 친구가 냈어 커피 4500", "paid_by_other", PAID_BY_OTHER],
  ["커피 4500 5000 친구가 냈어", "paid_by_other", PAID_BY_OTHER],
  ["500 엔화 4500", "currency", CURRENCY],
  ["5000 주담대 이자 450000", "loan_interest", LOAN_INTEREST],
  ["500 할인 커피 4500", "discount", DISCOUNT],
  ["50 커피 4500", "small_amount", SMALL(50)],
  ["커피 4500 50", "small_amount", SMALL(50)],
];
const kindOf = (u, rows = PARSER.parseMultipleTransactions(u, {})) => GUARDS.kakaoRecordGuardV229120(u, rows, TODAY)?.kind || "save";
for (const where of ["1:1", "방"]) {
  for (const [utterance, kind, want] of EARLIER) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      check(() => eq(reply.plain, want, `차례 [${where}] ‘${utterance}’ 은 앞 판 안전망(${kind}) 답 그대로`), "차례");
      check(() => eq(`${reply.added.length}/${reply.txWrites}`, "0/0", `차례 [${where}] ‘${utterance}’ 저장하지 않음`), "차례");
    });
  }
}
check(() => {
  eq(EARLIER.map(([u]) => kindOf(u)).join(","), EARLIER.map(([, kind]) => kind).join(","), "차례 안전망: 앞 판 판정 종류 그대로");
  // 이 말들은 조각으로는 맨 금액 + 낱말 꼴이다(해석기가 수를 따로 한 건으로 읽는다) — 앞 판정이 먼저라 맨 금액 되묻기가 아니다.
  eq(PARSER.parseMultipleTransactions("101 동 관리비 50000원", {}).map((r) => `${r.amount}:${r.raw_text}`).join(","), "101:101,50000:동 관리비 50000원", "차례 해석기: ‘101 동 관리비 50000원’ 의 101 은 맨 금액 조각");
}, "차례 안전망");

// 안전망 단위: 판정은 해석기가 낸 기록과 받은 글만 본다.
check(() => {
  eq(K1_ASK.map(([u]) => kindOf(u)).filter((kind) => kind !== "bare_amount").length, 0, "K1 안전망: 되묻는 말은 모두 bare_amount");
  eq(K1_SAME.map(([u]) => kindOf(u)).filter((kind) => kind !== "save").join(","), "", "K1 안전망: 그대로 두는 말은 모두 안전망 통과");
  const text = "2080 치약 4500";
  const rows = PARSER.parseMultipleTransactions(text, {});
  eq(rows.map((r) => `${r.amount}:${r.memo}:${r.raw_text}`).join(","), "2080:기타지출:2080,4500:치약:치약 4500", "K1 해석기: ‘2080 치약 4500’ 은 예전처럼 두 건으로 읽힌다(금액 읽기·나누기 그대로 — 되묻기가 저장을 막는다)");
  eq(PARSER.parseMultipleTransactions("이천 쌀 30000", {}).map((r) => `${r.amount}:${r.raw_text}`).join(","), "2000:이천,30000:쌀 30000", "K1 해석기: ‘이천 쌀 30000’ 도 그대로 두 건");
  // 맨 금액 조각이 기록이 아니면(행이 없으면) 묻지 않는다. 낱말 조각의 기록이 없어도 묻지 않는다.
  eq(kindOf(text, rows.filter((r) => r.amount !== 2080)), "save", "K1 안전망: 맨 금액 조각의 기록이 없으면 묻지 않는다");
  eq(kindOf(text, rows.filter((r) => r.amount === 2080)), "save", "K1 안전망: 낱말 조각의 기록이 없으면 묻지 않는다");
  // 다시 나눈 조각이 기록의 원문과 맞을 때만(어긋나면 예전 그대로), 그 금액으로 읽은 기록일 때만.
  eq(kindOf(text, rows.map((r) => (r.amount === 2080 ? { ...r, raw_text: "2080 치" } : r))), "save", "K1 안전망: 원문이 조각과 다르면 묻지 않는다");
  eq(kindOf(text, rows.map((r) => (r.amount === 2080 ? { ...r, amount: 999 } : r))), "save", "K1 안전망: 맨 금액 조각의 기록 금액이 읽은 금액과 다르면 묻지 않는다");
  // 메모가 기본 분류 이름이 아니면(맨 금액 조각의 기록이 아니다) 싼 판정에서 끝난다.
  eq(kindOf(text, rows.map((r) => (r.amount === 2080 ? { ...r, memo: "이름" } : r))), "save", "K1 안전망: 제 메모가 있는 기록뿐이면 묻지 않는다");
  // 머리 날짜가 붙은 원문(‘어제 5000’)은 쓴 조각(‘5000’)으로 본다 — 날짜가 아닌 말이 붙은 원문은 맞지 않는다.
  const dated = "어제 커피 4500 5000";
  const datedRows = PARSER.parseMultipleTransactions(dated, {});
  eq(datedRows.map((r) => `${r.transaction_date}:${r.raw_text}`).join(","), `${YESTERDAY}:어제 커피 4500,${YESTERDAY}:어제 5000`, "K1 해석기: 머리 날짜를 뒤 조각 원문에 붙인다(예전 그대로)");
  eq(kindOf(dated, datedRows), "bare_amount", "K1 안전망: 머리 날짜가 붙은 원문의 맨 금액 조각");
  eq(kindOf(dated, datedRows.map((r) => (r.raw_text === "어제 5000" ? { ...r, raw_text: "카드 5000" } : r))), "save", "K1 안전망: 날짜 말이 아닌 말이 붙은 원문은 맨 금액 조각이 아니다");
  // 예문: 붙여 쓴 꼴(‘2080치약 4500’)을 다시 읽은 금액·구분이 낱말 조각의 기록과 같을 때만 받은 글로 만든다(기록을 지어 넣어 어긋나게 하면 고정 예문).
  const exampleOf = (list) => String(GUARDS.kakaoRecordGuardV229120(text, list, TODAY)?.text || "").split("\n")[2];
  eq(exampleOf(rows), "예: 2080치약 4500", "K1 안전망: 예문 = 붙여 쓴 꼴(다시 읽은 금액·구분이 낱말 조각의 기록과 같다)");
  eq(exampleOf(rows.map((r) => (r.amount === 4500 ? { ...r, amount: 4501 } : r))), `예: ${FIXED_EXAMPLE}`, "K1 안전망: 붙여 쓴 꼴의 금액이 낱말 조각의 기록 금액과 다르면 고정 예문");
  eq(exampleOf(rows.map((r) => (r.amount === 4500 ? { ...r, type: "income" } : r))), `예: ${FIXED_EXAMPLE}`, "K1 안전망: 붙여 쓴 꼴의 구분이 낱말 조각의 기록 구분과 다르면 고정 예문");
  eq(exampleOf(rows.map((r) => (r.amount === 4500 ? { ...r, transaction_date: YESTERDAY } : r))), `예: ${FIXED_EXAMPLE}`, "K1 안전망: 붙여 쓴 꼴의 날짜가 낱말 조각의 기록 날짜와 다르면 고정 예문");
  // 머리 날짜가 붙은 낱말 조각(원문 ‘어제 김밥 3000’): 예문에도 그 날짜 말을 앞에 둔다 — 예문대로 보내면 같은 날짜·금액의 한 건이다.
  const datedNext = "어제 커피 4500 5000 김밥 3000";
  const datedNextRows = PARSER.parseMultipleTransactions(datedNext, {});
  eq(datedNextRows.map((r) => `${r.transaction_date}:${r.raw_text}`).join(","), `${YESTERDAY}:어제 커피 4500,${YESTERDAY}:어제 5000,${YESTERDAY}:어제 김밥 3000`, "K1 해석기: 머리 날짜를 뒤 조각 원문마다 붙인다(예전 그대로)");
  eq(String(GUARDS.kakaoRecordGuardV229120(datedNext, datedNextRows, TODAY)?.text || "").split("\n")[2], "예: 어제 5000김밥 3000", "K1 안전망: 머리 날짜가 붙은 낱말 조각의 예문은 날짜 말을 앞에 둔다");
  eq(PARSER.parseMultipleTransactions("어제 5000김밥 3000", {}).map((r) => `${r.transaction_date}:${r.amount}:${r.memo}`).join(","), `${YESTERDAY}:3000:5000김밥`, "K1 해석기: 그 예문은 어제 날짜의 한 건으로 읽힌다");
  // 붙여 쓴 꼴이 한 건·같은 금액으로 읽혀도 앞 판 되묻기에 걸리면(‘천n빵 커피 4500’ = 나눠 낸 돈 되묻기) 예문으로 쓰지 않는다.
  const guardedGlue = "천n빵 커피 4500";
  const guardedGlueRows = PARSER.parseMultipleTransactions(guardedGlue, {});
  eq(`${guardedGlueRows.length}|${guardedGlueRows[0]?.amount}|${GUARDS.kakaoRecordGuardV229120(guardedGlue, guardedGlueRows, TODAY)?.kind}`, "1|4500|split", "K1 안전망: ‘천n빵 커피 4500’ 은 한 건·4,500원으로 읽히지만 앞 판 되묻기에 걸린다(아래 확인의 바탕)");
  eq(String(GUARDS.kakaoRecordGuardV229120("천 n빵 커피 4500", PARSER.parseMultipleTransactions("천 n빵 커피 4500", {}), TODAY)?.text || "").split("\n")[2], `예: ${FIXED_EXAMPLE}`, "K1 안전망: 붙여 쓴 꼴이 앞 판 되묻기에 걸리면 고정 예문");
  // 붙여 쓴 꼴이 두 건으로 다시 갈리는데 첫 건의 구분·금액·날짜가 낱말 조각의 기록과 같고 안전망에도 걸리지 않는 글(‘5000원결제 5000’ — 뒤 건 ‘결제 5000’ 에 낱말이 없다):
  // ‘한 건’ 확인만이 막는다. 그 글을 예문으로 주면 예문대로 보낸 글이 다시 두 건으로 저장된다.
  const twoGlue = "5000원결제 5000";
  const twoGlueRows = PARSER.parseMultipleTransactions(twoGlue, {});
  eq(`${twoGlueRows.map((r) => `${r.type}:${r.amount}:${r.transaction_date}:${r.raw_text}`).join(",")}|${GUARDS.kakaoRecordGuardV229120(twoGlue, twoGlueRows, TODAY)?.kind || "save"}`,
    `expense:5000:${TODAY}:5000원,expense:5000:${TODAY}:결제 5000|save`, "K1 안전망: ‘5000원결제 5000’ 은 두 건(첫 건 5,000원·오늘)으로 읽히고 안전망에 걸리지 않는다(아래 확인의 바탕)");
  const twoGlueSource = PARSER.parseMultipleTransactions("5000 원결제 5000", {});
  eq(twoGlueSource.map((r) => `${r.type}:${r.amount}:${r.transaction_date}:${r.memo}:${r.raw_text}`).join(","), `expense:5000:${TODAY}:기타지출:5000,expense:5000:${TODAY}:원결제:원결제 5000`, "K1 해석기: ‘5000 원결제 5000’ 의 낱말 조각 기록(5,000원·오늘)");
  eq(String(GUARDS.kakaoRecordGuardV229120("5000 원결제 5000", twoGlueSource, TODAY)?.text || "").split("\n")[2], `예: ${FIXED_EXAMPLE}`, "K1 안전망: 붙여 쓴 꼴이 두 건으로 읽히면 고정 예문");
  // 답 꼴: 종류 하나·단추 하나.
  const guard = GUARDS.kakaoRecordGuardV229120(text, rows, TODAY);
  eq(`${guard?.kind}|${guard?.text}|${JSON.stringify(guard?.quickReplies)}`, `bare_amount|${askText("2080", "2,080", "2080치약 4500")}|[["오늘기록","오늘기록"]]`, "K1 안전망: 답 꼴(종류·글·단추)");
}, "K1 안전망");

// 예문 규칙(성질): 받은 글로 만든 예문은 다시 읽으면 한 건이고, 원래 글의 낱말 조각 기록과 구분·금액·날짜가 같으며, 안전망에 걸리지 않고 40자 안이다. 그렇지 않은 글은 고정 예문이다
// (붙이면 지출로 읽히는 수입 낱말 ‘100 용돈 4500’, 붙이면 두 건으로 읽히는 ‘3000 원피스 25000’·첫 건 금액이 같아도 두 건인 ‘4500 원두 4500’, 두 건으로 다시 갈린 뒤 건이 이음말
// 뒤라 안전망에 걸리지 않는 ‘5000 원및 커피 5000’·뒤 건에 낱말이 없는 ‘5000 원오늘 5000’).
const EXAMPLE_PROBES = [...K1_ASK.map(([utterance]) => utterance), "100 용돈 4500", "5000 용돈 30000", "100 보너스 4500", "100 이자 12000", "3000 원피스 25000", "1000 원조국밥 9000", "4500 원두 4500", "5000 원및 커피 5000", "5000 원오늘 5000","2000 천혜향 15000", "101 호떡 3000", "101 동태탕 9000"];
check(() => {
  let fromText = 0, fixed = 0;
  for (const utterance of EXAMPLE_PROBES) {
    const rows = PARSER.parseMultipleTransactions(utterance, {});
    const guard = GUARDS.kakaoRecordGuardV229120(utterance, rows, TODAY);
    eq(guard?.kind, "bare_amount", `K1 예문 성질: ‘${utterance}’ 는 맨 금액 되묻기`);
    const example = String(guard.text.split("\n")[2] || "").replace(/^예: /, "");
    if (example === FIXED_EXAMPLE) { fixed += 1; continue; }
    fromText += 1;
    const got = PARSER.parseMultipleTransactions(example, {});
    ok(example.length <= 40 && got.length === 1 && !GUARDS.kakaoRecordGuardV229120(example, got, TODAY)
      && rows.some((row) => !/^기타(?:지출|수입)$/.test(row.memo) && row.type === got[0].type && Number(row.amount) === Number(got[0].amount) && row.transaction_date === got[0].transaction_date),
      `K1 예문 성질: ‘${utterance}’ → ‘${example}’ 은 한 건·낱말 조각과 같은 구분·금액·날짜·안전망 통과·40자 안`);
  }
  ok(fromText >= 15 && fixed >= 9, `K1 예문 성질: 받은 글로 ${fromText}건·고정 ${fixed}건`);
}, "K1 예문 성질");

// 수정 창 위·수정 명령: 창 위에서 보낸 맨 금액 꼴은 창을 닫고 묻는다(기록 그대로). 한 줄 수정·삭제는 예전 그대로.
for (const where of ["1:1", "방"]) {
  for (const opener of ["수정 01번", "수정 01번 내용", "수정 01번 금액"]) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const saved = await say(fx, "커피 4500", { room });
      const open = await say(fx, opener, { room });
      const reply = await say(fx, "2080 치약 4500", { room });
      notePath(`${where} 수정 창 위 맨 금액 되묻기`, reply.calls);
      check(() => ok(saved.added.length === 1 && open.added.length === 0 && open.changed.length === 0, `수정 창 [${where}] ‘${opener}’ 준비(한 건 저장 뒤 창 열기)`), "수정 창");
      check(() => eq(reply.plain, `✏️ 01번 수정은 끝냈어요.\n${askText("2080", "2,080", "2080치약 4500")}`, `수정 창 [${where}] ‘${opener}’ 위의 ‘2080 치약 4500’ 은 창을 닫고 되묻기`), "수정 창");
      check(() => eq(`${reply.added.length}/${reply.changed.length}/${reply.txWrites}|${savedView(liveRows(fx))}`, `0/0/0|${TODAY}|expense|4500|커피||커피 4500`, `수정 창 [${where}] ‘${opener}’ 기록은 그대로(새 기록 0·바뀜 0)`), "수정 창");
    });
  }
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    await say(fx, "커피 4500", { room });
    const memo = await say(fx, "수정 01번 내용 2080 치약 4500", { room });
    check(() => eq(`${memo.plain.split("\n")[0]}|${memo.added.length}/${memo.changed.length}|${liveRows(fx).map((r) => `${r.amount}:${r.memo}`).join(",")}`, "✅ 01번 내용을 '2080 치약 4500'으로 변경했어요.|0/1|4500:2080 치약 4500", `수정 명령 [${where}] 한 줄 내용 수정은 예전 그대로`), "수정 창");
    const amount = await say(fx, "수정 01번 금액 5000", { room });
    check(() => eq(`${amount.plain.split("\n")[0]}|${liveRows(fx).map((r) => r.amount).join(",")}`, "✅ 01번 금액을 5,000원으로 변경했어요.|5000", `수정 명령 [${where}] 한 줄 금액 수정은 예전 그대로`), "수정 창");
  });
}

// 예산 설정의 금액 단계: 안전망에 걸리는 한 줄은 저장 지점의 안전망 답이다(앞 판 설계 — 다른 안전망 답과 같은 길). 저장 0.
for (const where of ["1:1", "방"]) {
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    await say(fx, "예산설정", { room });
    await say(fx, "전체 월 예산", { room });
    const reply = await say(fx, "2080 치약 4500", { room });
    const other = await say(fx, "101 동 관리비 50000원", { room });
    check(() => eq(reply.plain, askText("2080", "2,080", "2080치약 4500"), `예산 단계 [${where}] ‘2080 치약 4500’ 은 맨 금액 되묻기`), "예산 단계");
    check(() => eq(other.plain, BUILDING("101", "동"), `예산 단계 [${where}] 앞 판 안전망 답도 같은 길(건물 번호)`), "예산 단계");
    check(() => eq(`${reply.added.length}/${reply.txWrites}/${other.added.length}/${liveRows(fx).length}`, "0/0/0/0", `예산 단계 [${where}] 저장 0`), "예산 단계");
    check(() => ok(reply.calls <= ASK_CALLS[where], `예산 단계 [${where}] 되묻기 DB 호출 ${reply.calls} ≤ ${ASK_CALLS[where]}`), "예산 단계");
  });
}

// 별도 구매·명령어 글에는 걸리지 않는다(바탕과 같은 답 첫 줄 — 저장 0).
const COMMANDS = [
  ["별도 구매 추가 2080 치약 4500", "별도 구매 후보는 날짜·내용·금액이 분명한 한 건으로 보내 주세요. 아직 저장하지 않았어요."],
  ["삭제 2080 치약 4500", "수정·삭제 명령으로 보여서 새 기록으로 저장하지 않았어요."],
  ["수정 2080 치약 4500", "수정·삭제 명령으로 보여서 새 기록으로 저장하지 않았어요."],
  ["2080 치약 4500 삭제", "기록을 고치거나 지우려는 말로 보여서 새 기록으로 저장하지 않았어요."],
  ["예산 식비 2080 4500", "등록된 카테고리를 찾지 못했어요."],
];
for (const where of ["1:1", "방"]) {
  for (const [utterance, first] of COMMANDS) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      check(() => eq(`${reply.plain.split("\n")[0]}|${reply.added.length}/${reply.txWrites}`, `${first}|0/0`, `명령어 [${where}] ‘${utterance}’ 은 예전 답 그대로`), "명령어");
    });
  }
}

// 되물은 뒤 다시 보내기: 같은 글을 또 보내면 또 묻고(쓰기 0), 붙여 쓴 꼴·한 건씩 보낸 글은 저장된다.
for (const where of ["1:1", "방"]) {
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    const first = await say(fx, "2080 치약 4500", { room, keep: true, gap: 30 });
    const again = await say(fx, "2080 치약 4500", { room, keep: true, gap: 30 });
    const glued = await say(fx, "2080치약 4500", { room, keep: true, gap: 30 });
    const bare = await say(fx, "5000", { room, keep: true, gap: 30 });
    const worded = await say(fx, "커피 4500", { room, keep: true, gap: 30 });
    check(() => eq(`${first.plain === again.plain}|${again.added.length}/${again.txWrites}`, "true|0/0", `다시 보내기 [${where}] 같은 글을 또 보내면 또 묻는다(쓰기 0)`), "다시 보내기");
    check(() => ok(again.calls <= ASK_CALLS[where], `다시 보내기 [${where}] 둘째 되묻기 DB 호출 ${again.calls} ≤ ${ASK_CALLS[where]}`), "다시 보내기");
    check(() => eq(savedView([...glued.added, ...bare.added, ...worded.added]), `${TODAY}|expense|4500|2080치약||2080치약 4500 / ${TODAY}|expense|5000|기타지출||5000 / ${TODAY}|expense|4500|커피||커피 4500`, `다시 보내기 [${where}] 붙여 쓴 꼴·한 건씩 보낸 글은 저장`), "다시 보내기");
  });
}

// 방에 처음 온 사람: 다른 안전망 답과 같은 길(답은 되묻기뿐 — 저장 0, 답 뒤에 방 가계부에 들인다).
await scene(async (fx) => {
  const room = await newRoom(fx);
  const members = () => fx.db.household_members.filter((row) => row.household_id === "house-home").length;
  const before = members();
  const reply = await say(fx, "2080 치약 4500", { user: NEWCOMER, room });
  const joined = members();
  check(() => eq(reply.plain, askText("2080", "2,080", "2080치약 4500"), "처음 온 사람 [방] 되묻기 글(참여 안내 없이)"), "처음 온 사람");
  check(() => eq(`${reply.added.length}/${reply.txWrites}|${joined - before}`, "0/0|1", "처음 온 사람 [방] 저장 0, 답 뒤에 방 가계부에 들임"), "처음 온 사람");
  notePath("방 처음 온 사람 맨 금액 되묻기", reply.calls);
});
await scene(async (fx) => {
  const room = await newRoom(fx);
  const reply = await say(fx, "101 동 관리비 50000원", { user: NEWCOMER, room });
  notePath("방 처음 온 사람 건물 번호 되묻기", reply.calls);
  check(() => eq(reply.plain, BUILDING("101", "동"), "처음 온 사람 [방] 앞 판 안전망 답(견줄 길)"), "처음 온 사람");
});

// 늦은 답(답이 늦어질 때의 대신 답): 안전망에 걸릴 말은 ‘저장 확인이 늦어지고 있어요’ 대신 같은 되묻기.
await scene(async () => {
  const payload = { userRequest: { utterance: "", user: { id: BIN, type: "botUserKey", properties: { botUserKey: BIN } } } };
  const late = async (utterance) => { const body = await GUARDS.kakaoDeferredReply(utterance, payload).json(); return (body?.template?.outputs || []).map(outputText).join("\n"); };
  const ask = await late("2080 치약 4500");
  const tail = await late("커피 4500 5000");
  const one = await late("2080치약 4500");
  const bare = await late("3000 5000");
  check(() => eq(ask, askText("2080", "2,080", "2080치약 4500"), "늦은 답: ‘2080 치약 4500’ 은 같은 되묻기"), "늦은 답");
  check(() => eq(tail, askText("5000", "5,000"), "늦은 답: ‘커피 4500 5000’ 은 같은 되묻기(고정 예문)"), "늦은 답");
  check(() => ok(/^기록 저장 확인이 조금 늦어지고 있어요/.test(one) && /^기록 저장 확인이 조금 늦어지고 있어요/.test(bare), "늦은 답: 한 건으로 읽히는 글·맨 금액뿐인 글은 예전 그대로"), "늦은 답");
});

// ── K2 분류 표 없음 기억 1시간 ────────────────────────────────────────────────────────────────────────────────
const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const categoryTable = (url) => url.pathname === "/rest/v1/accountbook_categories";
// 기억 시간은 실제 Date.now() 로 잰다(settings/categories-keywords.js) — 장면 안에서 고정하고 옮긴다.
async function withMovedNow(task) {
  const realNow = Date.now;
  const t0 = realNow();
  let offset = 0;
  Date.now = () => t0 + offset;
  try { return await task({ t0, move: (ms) => { offset = ms; } }); } finally { Date.now = realNow; }
}
const watchCategoryTable = () => {
  const seen = { reads: 0, absent: 0 };
  const restore = intercept(async ({ url, method, forward }) => {
    if (method !== "GET" || !categoryTable(url)) return null;
    seen.reads += 1;
    const response = await forward();
    if (response.status === 404) seen.absent += 1;
    return response;
  });
  return { seen, restore };
};
const untilLeft = () => Number(globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL || 0) - Date.now();
async function openBudgets(fx) {
  let calls = 0;
  const restore = intercept(async ({ url }) => { if (url.pathname.startsWith("/rest/v1/")) calls += 1; return null; });
  try {
    // 로그인 쿠키는 한 시간짜리라 걸음마다 그 시각으로 다시 만든다.
    const response = await app.fetch(new Request(`${BASE}/budgets?month=2026-12&household_id=house-home`, { headers: { cookie: await fx.cookieFor("user-bin") } }), fx.env, { waitUntil() {}, passThroughOnException() {} });
    await response.text();
    return { status: response.status, calls };
  } finally { restore(); }
}
// 표가 없는 모드(운영과 같은 조건 — 분류 표 GET 이 404 PGRST205).
await sceneWith({ categoriesPresent: false }, (fx) => withMovedNow(async ({ move }) => {
  const { seen, restore } = watchCategoryTable();
  try {
    check(() => eq(Number(globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL || 0), 0, "K2 장면 시작: 기억 없음"), "K2");
    const first = await say(fx, "커피 4100");
    check(() => eq(`${first.added.length}|${seen.reads}/${seen.absent}`, "1|1/1", "K2 첫 저장: 분류 표를 한 번 읽고 404(표 없음) — 저장은 된다"), "K2");
    check(() => eq(untilLeft(), HOUR, "K2 표 없음 기억 = 읽은 때부터 1시간(앞 판 10분)"), "K2");
    let n = 1;
    for (const [ms, label] of [[10 * MINUTE + 1000, "10분 1초 뒤(앞 판은 여기서 다시 읽었다)"], [30 * MINUTE, "30분 뒤"], [HOUR - 1, "1시간에서 1 ms 앞"]]) {
      move(ms);
      n += 1;
      const reply = await say(fx, `커피 ${4000 + n * 100}`);
      const web = await openBudgets(fx);
      check(() => eq(`${reply.added.length}|${seen.reads}/${seen.absent}`, "1|1/1", `K2 ${label}: 카카오 저장은 되고 분류 표를 다시 읽지 않는다`), "K2");
      check(() => eq(reply.calls, first.calls - 1, `K2 ${label}: 저장 길 DB 호출이 첫 저장보다 한 번 적다(분류 표 읽기)`), "K2");
      check(() => eq(`${web.status}|${seen.reads}`, "200|1", `K2 ${label}: 웹 예산 화면도 분류 표를 다시 읽지 않는다`), "K2");
    }
    move(HOUR);
    const after = await say(fx, "커피 4900");
    check(() => eq(`${after.added.length}|${seen.reads}/${seen.absent}|${after.calls === first.calls}`, "1|2/2|true", "K2 1시간 뒤: 분류 표를 한 번 다시 읽는다(표가 생겼는지 — 최대 1시간 뒤에 알아챈다)"), "K2");
    check(() => eq(untilLeft(), HOUR, "K2 다시 404 면 그때부터 다시 1시간"), "K2");
    move(HOUR + 5 * MINUTE);
    const web = await openBudgets(fx);
    check(() => eq(`${web.status}|${seen.reads}`, "200|2", "K2 다시 기억하는 동안 웹 화면도 읽지 않는다"), "K2");
  } finally { restore(); }
}));
// 표가 있는 모드: 기억이 생기지 않고 요청마다 읽는다(예전 그대로 — 호출 수 같음).
await sceneWith({ categoriesPresent: true }, (fx) => withMovedNow(async ({ move }) => {
  const { seen, restore } = watchCategoryTable();
  try {
    const first = await say(fx, "커피 4100");
    move(5 * MINUTE);
    const second = await say(fx, "커피 4200");
    move(HOUR + MINUTE);
    const third = await say(fx, "커피 4300");
    check(() => eq(`${first.added.length + second.added.length + third.added.length}|${seen.reads}/${seen.absent}|${Number(globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL || 0)}`, "3|3/0|0", "K2 표 있는 모드: 요청마다 분류 표를 읽고 기억은 생기지 않는다"), "K2");
    check(() => eq(`${second.calls === first.calls}|${third.calls === first.calls}`, "true|true", "K2 표 있는 모드: 저장 길 DB 호출 수가 늘 같다"), "K2");
  } finally { restore(); }
}));
// ‘표 없음’ 이 아닌 실패(503)는 기억하지 않는다 — 다음 요청이 다시 읽는다.
await sceneWith({ categoriesPresent: true }, (fx) => withMovedNow(async ({ move }) => {
  let reads = 0;
  const restore = intercept(async ({ url, method }) => { if (method !== "GET" || !categoryTable(url)) return null; reads += 1; return failure(503); });
  try {
    const first = await say(fx, "커피 4100");
    move(MINUTE);
    const second = await say(fx, "커피 4200");
    check(() => eq(`${first.added.length + second.added.length}|${reads}|${Number(globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL || 0)}`, "2|2|0", "K2 분류 표 장애(503)는 기억하지 않는다(저장은 되고 다음 요청이 다시 읽는다)"), "K2");
  } finally { restore(); }
}));
// 원본·번들: 이름 붙인 값 하나(1시간)만 쓴다.
check(() => {
  for (const [name, file] of [["원본", "../src/modules/settings/categories-keywords.js"], ["번들", "../src/index.js"]]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    const from = source.indexOf("async function readOptionalCategoryTable(");
    const body = source.slice(from, source.indexOf("\n}\n", from));
    ok(from > 0 && body.includes("globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL = Date.now() + CATEGORY_TABLE_ABSENT_MEMORY_MS_V229166;") && !/\d+\s*\*\s*60\s*\*\s*1000/.test(body), `K2 ${name}: 기억 끝 = 지금 + 이름 붙인 값(함수 안에 숫자 없음)`);
    eq((source.match(/const CATEGORY_TABLE_ABSENT_MEMORY_MS_V229166 = ([^;]+);/) || [])[1], "60 * 60 * 1000", `K2 ${name}: 기억 시간 값 = 1시간`);
    eq(source.split("__AB_CATEGORY_TABLE_ABSENT_UNTIL =").length - 1, 1, `K2 ${name}: 기억을 적는 곳은 하나`);
  }
}, "K2 원본");

// ── DB 호출 ───────────────────────────────────────────────────────────────────────────────────────────────────
// 바탕 실측(같은 말·같은 장면, 답 뒤의 일까지 — 두 모드 같음): 되묻게 된 말은 바탕에서 저장 길(1:1·방 11, 머리가 숫자가 아닌 글 1:1 14·방 12)이었다 → 되묻기 3·7(6·8).
// 그대로 저장하는 말은 바탕 값 이하(한 건 13, 여러 건 11, 맨 금액으로 시작하는 여러 건 1:1 14·방 12, ‘이천 쌀’ 1:1 16·방 14). 수정 창 위의 되묻기는 바탕(창을 닫고 두 건 저장
// — 12) 이하, 처음 온 사람은 앞 판 안전망 답의 같은 길과 같고 바탕(두 건 저장 + 참여 안내 — 30) 이하.
for (const where of ["1:1", "방"]) {
  const asks = PATH_CALLS[`${where} 맨 금액 되묻기`] || [];
  check(() => ok(asks.length === K1_ASK.length && Math.max(...asks) <= (where === "방" ? 8 : 6) && asks.filter((n) => n > ASK_CALLS[where]).length === Object.keys(ASK_CALLS_MORE).length, `DB 호출 [${where}] 맨 금액 되묻기 ${asks.length}건 ${JSON.stringify([...new Set(asks)])} — 머리가 숫자가 아닌 ${Object.keys(ASK_CALLS_MORE).length}건 말고는 모두 ≤ ${ASK_CALLS[where]}`), "DB 호출");
  const same = PATH_CALLS[`${where} 그대로 저장`] || [];
  check(() => ok(same.length === K1_SAME.length && Math.max(...same) <= (where === "방" ? 14 : 16), `DB 호출 [${where}] 그대로 저장 ${same.length}건 최대 ${Math.max(...same)} ≤ 바탕 ${where === "방" ? 14 : 16}`), "DB 호출");
  const edit = PATH_CALLS[`${where} 수정 창 위 맨 금액 되묻기`] || [];
  check(() => ok(edit.length === 3 && Math.max(...edit) <= (where === "방" ? 8 : 4), `DB 호출 [${where}] 수정 창 위 되묻기 ${JSON.stringify(edit)} ≤ ${where === "방" ? 8 : 4}(바탕 12)`), "DB 호출");
}
check(() => {
  const mine = PATH_CALLS["방 처음 온 사람 맨 금액 되묻기"] || [], other = PATH_CALLS["방 처음 온 사람 건물 번호 되묻기"] || [];
  ok(mine.length === 1 && other.length === 1 && mine[0] === other[0] && mine[0] <= 30, `DB 호출 처음 온 사람: 맨 금액 되묻기 ${mine[0]} = 앞 판 안전망 답 ${other[0]} ≤ 바탕 30`);
}, "DB 호출");

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
