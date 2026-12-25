// 입력 안전망 검사(2026-12-12 AGY 점검 확인 — 입력 갈래). 모두 ‘저장하지 않고 되묻기·안내’ 쪽으로만 좁혔다: 금액·날짜 읽기를 넓히지 않았고 DB 구조·SQL·운영 변수·설정 줄은 그대로다.
//  T1  ‘환불’ 의 진행·대기·부정 꼴(‘환불 처리 중’·‘환불 아직 못 받았어’·‘환불이 아직 안됐어’·‘환불 취소’·‘환불금 미입금’·‘환불 기다리는 중’ — 조사 이·은·는·도, 아직·여전히·아직도,
//      진행중·처리 대기·보류·심사 중·검토 중·미처리·미환불)은 구분 되묻기(transactionTypeFromText 의 { detail: true } reason "refund" — 카카오 1:1·방, 화면 빠른 입력, 서버 웹 저장).
//      그대로: 환불 완료·받았어·입금 완료·맨 ‘환불’·들어왔어·신청 후 들어왔어·환불 처리(완료)·들어옴·쿠팡 환불(수입/환급), 환불 불가 상품·환불 수수료·환불불가 호텔(지출).
//      통합 보강: ‘아직’ 으로 맺은 꼴(‘환불 아직 15000’·‘환불 아직이야 15000’·‘환불은 아직도 15000’)도 구분 되묻기.
//  T2  띄어 쓴 합계 말(총 금액·총 비용·총 결제금액·총 결제 금액·합계 금액): 앞 건이 둘 이상이고 합이 맞으면 앞 건만 두 건, 안 맞으면 총액 되묻기(카카오). ‘합정역 택시’·‘총각김치’·
//      ‘합계 8000’ 은 그대로. 앞 건 하나 뒤의 그 말과 제 날짜·결제수단이 붙은 끝 조각은 빼지 않는다(검토 R1-1 — 저장 직전 안전망이 되묻는다: ‘할인가 27000원 총 결제금액 27000원’ =
//      바탕 그대로 할인 되묻기, ‘커피 3000 총 금액 3000’·‘커피 3000 빵 5000, 총 금액 8000 카드’ = 총액 되묻기). 붙여 쓴 ‘총결제금액’ 은 예전 그대로 합계 말이 아니다.
//      통합 보강: 합계를 뜻하는 낱말로만 된 메모(‘총결제금액’·‘합계금액’·‘결제금액’·‘총 결제액’·‘총 가격’·‘최종 결제금액’·‘총 금액은 …이야’, 앞에 쓴 ‘총 금액 8000 …’, 결제수단이 붙은
//      ‘… 총 금액 9000 카드’)가 기록 둘 이상 가운데 있으면 합이 맞아도 총액 되묻기. ‘주문금액 25000 배달팁 3000’·‘구매금액 …’·‘카드 대금 …’·‘… 주차 비용 3000’ 은 그대로 두 건.
//  T3  결제 안 된 돈(결제 실패·승인 거절·미결제·결제 전)·기록하지 말라는 말·예시·사려는데·‘내일 … 쓸 예정’ 은 저장하지 않고 안내(카카오). 결제 완료·썼어·어제·‘… 카드’·
//      ‘결제 실패 후 다시 결제’ 는 그대로 저장.
//  T4  맨 ‘계획 + 금액’(‘계획 10만원’·‘계획은 30만원’)은 계획 안내. ‘계획표 노트 3000’·‘여행 계획 30만원 썼어’·‘무계획 여행 30만원’ 은 그대로 저장.
//  T5  1,500자를 넘는 카카오 글은 해석 전에 짧은 안내로 답한다(저장·DB 호출 0). 금액 조각의 소수는 넷째 자리까지만(‘커피 1.00000원’ 은 금액이 아니다 — 카카오·웹 같은 해석기),
//      긴 숫자 줄(‘커피 1.’ + 0 × 2만)의 판정이 바로 끝난다. 1,500자 안의 여러 건 글(10건·25건)은 그대로.
//  검토(Codex 처음 검토 — W 갈래): R1-1(위 T2)·R1-2(소수 상한을 넘은 조각이 하나라도 든 여러 건 글은 글 전체를 기록하지 않는다 — 한 조각 글과 같은 금액 없음 안내)·
//      R1-3·R1-4·R1-5(‘환불’ 의 받은 말은 환불(금)을 받은 말만·결제수단 낱말과 상태 서술은 물건 낱말이 아니다·‘아직.’ 처럼 문장부호로 맺은 꼴·따로 선 ‘미환불’ + 물건 낱말은 지출,
//      가져오기는 구분을 정하지 못한 행을 확인 필요로)·R1-6(밑줄·라틴 글자 바로 뒤의 단위 붙은 수도 금액 후보가 아니다 — 바탕 그대로)·R1-19(시간은 짧은 글 대비 비율).
//  재검토(Codex 재검토 — 카톡 갈래 K2): R2-6~R2-10(아래 R2 표)·R2-11(답 뒤 appUserId 진단)·R2-12(늦은 답의 차례)·R2-13(b)(긴 글의 의도 찾기)·R2-V1(모듈 절의 시계)·
//      R2-V2(되묻기 DB 호출 총수)·R2-V3(방 예문을 보인 글 그대로 보내기).
//  재검토(Codex 재검토 — W 갈래): R2-1(할인·쿠폰·포인트·적립·마일리지·기프티콘·캐시백·실결제 말이나 외화 말이 든 글은 띄어 쓴 합계 말을 빼지 않는다 — 운영처럼 할인·총액 되묻기)·
//      R2-2(쉼표 자릿수 금액 바로 뒤 소수 다섯째 자리 이상도 소수 상한 조각 — 글 전체 금액 없음)·R2-3(받 앞의 혜택 낱말·돈 낱말 밖 목적어는 받은 환불이 아니다, 완료 말 바로 뒤의
//      후·뒤·이후·되면·하면·시면은 완료가 아니다)·R2-4(지난 꼴 부정·따로 선 ‘미환불’ 뒤의 완료 말 = 수입, 상태 서술 끝말 더함, ‘중고’ 는 물건)·R2-5(관리자 가져오기도 구분 확인 행은
//      저장하지 않고 보류 행·까닭으로 돌려준다 — 맞는 행의 저장·행 id 와 방향 다른 행의 글은 그대로).
// DB 호출: 구분 되묻기(T1)·긴 글(T5)은 0(T1 은 바탕이 같은 글을 저장했다 — 1:1·방 13, 표가 없는 모드 12. T5 는 바탕이 해석 뒤 되묻기 6~7), 저장 직전 안전망의 되묻기(T2·T3·T4)는
// 1:1 3·방 6(분류 표가 없다는 기억이 있을 때)·7(없을 때 — 분류 표 읽기 1)로 총수가 정해지고(R2-V2)
// 쓰기 0 — 같은 장면의 한 건 저장보다 늘 적다. 웹 저장 막음(T1)은 2(바탕은 저장 10, 표가 없는 모드 9).
// 1년 캐시 자산: 공용 판정을 싣는 홈 셸·홈 스크립트·예산 저장 띠 스크립트만 v229168 로 올렸다(옛 v229167 셋은 운영 바이트 그대로, 분류 규칙 자산은 그대로 v229167).
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 시계는 KST 2026-12-09 수요일로 고정한다. 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { parse, parseExpressionAt } from "../tools/vendor/acorn.mjs";
import { app, BASE, ctx, counter, fixture, intercept, post, putSetting, withClock, withoutRoomMention } from "./lib-audit-v22934.mjs";
import { createInputBrowser } from "./lib-lucian-a-browser.mjs";
import { MOBILE_HOME_JS_ASSET_PATH, MOBILE_HOME_SHELL_JS_ASSET_PATH } from "../src/modules/assets/asset-registry.js";
import { moneyTokenSpans, transactionTypeFromText } from "../src/modules/client/shared-input-parsers.js";
import { normalizeInputText } from "../src/modules/client/shared-input-nlu.js";
import { AB_CATEGORY_RULES_ASSET_PATH } from "../src/modules/nlu/category-rules.js";
import { parseMultipleTransactions } from "../src/modules/nlu/transaction-parser.js";
import { parseFlexibleImportRecords } from "../src/modules/import/flexible-import-parser.js";
import { KAKAO_TOO_LONG_TEXT_V229168, kakaoTooLongV229168 } from "../src/modules/kakao/request-guards.js";
import { formatMessage } from "../src/modules/kakao/reply-texts.js";

const { ok, done } = counter("입력 안전망(‘환불’ 진행·대기 꼴 구분 되묻기·띄어 쓴 합계 말·결제 안 된 돈·기록하지 말라는 말·맨 ‘계획’ 금액·1,500자 넘는 글·소수 넷째 자리 상한·긴 숫자 줄 — 1:1·방·웹·DB 호출·자산)");
// 값 비교는 깊은 같음(배열·객체)으로 본다 — 실패하면 실제 값을 함께 적는다.
const eq = (actual, expected, message) => ok(isDeepStrictEqual(actual, expected), `${message} (실제 ${JSON.stringify(actual)?.slice(0, 400)})`);
const failures = [];
const check = (fn, label) => { try { fn(); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 600)}`); } };
const run = async (label, task) => { try { await task(); } catch (error) { failures.push(`${label}: ${String(error?.stack || error).split("\n").slice(0, 3).join(" | ").slice(0, 700)}`); } };

const SECRET = "validate-v229168-input-safety-secret";
const hex = (label) => crypto.createHash("sha256").update(`v229168-input-safety-${label}`).digest("hex") + "ab";
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home 소유자) — 1:1 은 house-home 을 고른 상태로 둔다
const TODAY = "2026-12-09";
const CATEGORIES_ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1";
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
const at = (ymd, hm) => { globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${ymd}T${hm}:00+09:00`); };
const payloadFor = (utterance, { user, room = "" }) => {
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  return { bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] };
};
const outputText = (o) => o?.simpleText?.text ?? [o?.textCard?.title, o?.textCard?.description].filter(Boolean).join("\n");
const rowView = (row) => ({ date: String(row.transaction_date || ""), type: row.type === "income" ? "수입" : "지출", category: String(row.category || ""), amount: Number(row.amount) });
let sceneCatRead = false;
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). DB 호출은 답을 낸 뒤의 일(waitUntil)까지 센다. 단추 = 바로답 + 카드의 말 단추.
// keep: 같은 대화 상태로 보낸다 — 반복 방지·처리 중 기억과 요청 수 세기를 지우지 않는다(V22.9.168 검토 R1-18 — 예문 다시 보내기).
// asIs: 방에서도 봇 부르기를 붙이지 않고 받은 글자 그대로 보낸다(V22.9.168 검토 R2-V3 — 답에 보인 예문을 그대로 보내기).
async function say(fx, utterance, { user = BIN, room = "", gap = 20, keep = false, asIs = false } = {}) {
  if (!keep) clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += gap * 1000;
  // 분류 표가 없다는 기억(분류 표 없는 모드에서 처음 404 를 받은 뒤 1시간 — 실제 시계)이 이 요청 앞에 있는가(V22.9.168 검토 R2-V2 — 방 되묻기의 DB 호출 총수가 이것으로 정해진다).
  const catWarm = Number(globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL || 0) > Date.now();
  const before = new Map(fx.db.transactions.map((row) => [String(row.id), JSON.stringify(row)]));
  const jobs = [];
  let calls = 0, writes = 0, catReads = 0;
  const catSeen = sceneCatRead;
  const restore = intercept(async ({ url, method }) => {
    if (url.pathname.startsWith("/rest/v1/")) calls += 1;
    if (method === "GET" && url.pathname === "/rest/v1/accountbook_categories") catReads += 1;
    if (method !== "GET" && url.pathname.startsWith("/rest/v1/") && !/\/rpc\/accountbook_(?:claim_operation|release_operation|auth_attempt)$/.test(url.pathname)) writes += 1;
    return null;
  });
  const started = performance.now();
  let raw = "";
  try {
    const response = await app.fetch(new Request(`${BASE}/skill`, {
      method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
      body: JSON.stringify(payloadFor(room && !asIs ? `@말해가계부 ${utterance}` : utterance, { user, room })),
    }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    raw = await response.text();
    for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  } finally { restore(); }
  const ms = performance.now() - started;
  if (catReads) sceneCatRead = true;
  let body = null;
  try { body = JSON.parse(raw); } catch (_) {}
  const outputs = body?.template?.outputs || [];
  const added = fx.db.transactions.filter((row) => !before.has(String(row.id))).map(rowView);
  const changed = fx.db.transactions.filter((row) => before.has(String(row.id)) && before.get(String(row.id)) !== JSON.stringify(row)).length;
  const removed = [...before.keys()].filter((id) => !fx.db.transactions.some((row) => String(row.id) === id)).length;
  const cardButtons = outputs.flatMap((o) => o?.textCard?.buttons || o?.basicCard?.buttons || []);
  const buttons = [...(body?.template?.quickReplies || []), ...cardButtons.filter((b) => b?.action === "message")].map((q) => `${q.label}→${q.messageText ?? ""}`);
  const text = outputs.map(outputText).join("\n");
  const plain = room ? withoutRoomMention(text) : text;
  return { raw, text, plain, first: plain.split("\n")[0], buttons, added, changed, removed, calls, writes, catReads, catSeen, catWarm, ms };
}
const scene = (task) => withClock(TODAY, () => fixture(async (fx) => {
  resetIsolateState();
  sceneCatRead = false;
  fx.env.KAKAO_SKILL_SECRET = SECRET;
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  putSetting(fx, "kakao_selected_household_v2251:user-wifi", "house-home");
  at(TODAY, "09:00");
  try { return await task(fx); } finally { resetIsolateState(); }
}));
// 같은 장면 안에서 문장마다 처음 상태로 되돌린다(기록·설정 줄과 인스턴스 기억·시계).
function snapshot(fx) {
  const saved = {};
  for (const [table, rows] of Object.entries(fx.db)) if (Array.isArray(rows)) saved[table] = structuredClone(rows);
  const clock = globalThis.__AB_QA_FIXED_NOW_MS;
  return () => {
    for (const [table, rows] of Object.entries(saved)) { const live = fx.db[table]; if (Array.isArray(live)) live.splice(0, live.length, ...structuredClone(rows)); }
    resetIsolateState();
    globalThis.__AB_QA_FIXED_NOW_MS = clock;
  };
}
let roomSeq = 0;
async function newRoom(fx) {
  roomSeq += 1;
  const room = hex(`room-${roomSeq}`);
  const linked = await say(fx, "단톡방 연결 HOME2265", { room });
  if (!/연결/.test(linked.text)) throw new Error(`방 연결 실패: ${linked.text.slice(0, 120)}`);
  return room;
}
// 장면 하나를 1:1·방(BIN 이 연결한 house-home 방) 두 곳에서 돌린다. 문장마다 처음 상태로 되돌린다. 같은 장면의 한 건 저장(‘커피 4500원’)의 DB 호출을 먼저 잰다.
async function bothPlaces(label, list, task) {
  for (const where of ["1:1", "방"]) {
    await run(`${label} [${where}]`, () => scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reset = snapshot(fx);
      const reference = await say(fx, "커피 4500원", { room });
      if (reference.added.length !== 1) throw new Error(`기준 저장 실패: ${reference.first}`);
      for (const item of list) {
        reset();
        await task(fx, { where, room, item, reset, saveCalls: reference.calls });
      }
    }));
  }
}
const view = (rows) => rows.map((r) => `${r.date}|${r.type}|${r.category}|${r.amount}`).join(" / ");
const nothingSaved = (reply, label) => check(() => eq(`${reply.added.length}|${reply.changed}|${reply.removed}|${reply.writes}`, "0|0|0|0", `${label}: 저장·고침·지움·쓰기 없음`), label);
// 저장 직전 안전망의 되묻기: 같은 장면의 한 건 저장보다 적다.
// V22.9.168 검토 R2-V2(Codex 재검토): 총수로 고정한다 — 1:1 3(분류 표 읽기 0), 방은 분류 표가 없다는 기억이 있으면 6(읽기 0)·없으면 7(읽기 1). 앞 판 단언(총수 − 분류 표 읽기 = 3·6,
// 분류 표 읽기 ≤ 1)은 1:1 의 ‘총 4 − 분류 표 읽기 1 = 3’ 도 통과시켰다.
function guardCalls(reply, where, saveCalls, label) {
  const want = where === "1:1" ? "3|0" : reply.catWarm ? "6|0" : "7|1";
  check(() => eq(`${reply.calls}|${reply.catReads}`, want, `${label}: 되묻기 DB 호출 총수|분류 표 읽기(분류 표가 없다는 기억 ${reply.catWarm ? "있음" : "없음"})`), label);
  check(() => ok(reply.calls < saveCalls, `${label}: 되묻기 DB 호출 ${reply.calls} < 한 건 저장 ${saveCalls}`), label);
}
const NO_FREE = (text, label) => check(() => ok(!/무료/.test(text) && !/다시 보내주세요|잠시 후 다시|처리하지 못했어요|저장하지 못했어요/.test(text), `${label}: 답에 ‘무료’·실패 신호 글이 없다`), label);

// ── 문장 표 ─────────────────────────────────────────────────────────────────────────────────
const MIXED_HEAD = "수입인지 지출인지 헷갈려서 아직 저장하지 않았어요.";
const TOTAL_HEAD = "총액과 내역이 함께 적혀 있어서 저장하지 않았어요.";
const DISCOUNT_HEAD = "할인·쿠폰·포인트 금액이 함께 적혀 있어서 저장하지 않았어요.";
const UNPAID_HEAD = "결제가 되지 않은 돈으로 보여서 기록하지 않았어요.";
const NO_RECORD_HEAD = "기록하지 말라는 말이나 예시로 보여서 기록하지 않았어요.";
const PLAN_HEAD = "앞으로의 계획·목표로 보여서 기록하지 않았어요.";
const T1_ASK = ["환불 처리 중 15000", "환불 처리중 15000", "환불 진행 중 15000", "환불 진행중 15000", "환불 아직 못 받았어 15000", "환불이 아직 안됐어 15000", "환불 취소 15000",
  "환불금 미입금 15000", "환불이 아직 안 들어왔어 15000", "환불 기다리는 중 15000", "환불은 처리 중 15000", "환불도 아직 처리 중 15000", "환불 여전히 처리 중 15000",
  "환불 아직도 안 들어옴 15000", "환불 처리 대기 15000", "환불 보류 15000", "환불 심사 중 15000", "환불 검토 중 15000", "환불 미처리 15000", "미환불 15000",
  // 통합 보강(‘아직’ 으로 맺은 꼴 — 바탕은 수입/환급 15,000원 저장)
  "환불 아직 15000", "환불 아직이야 15000", "환불은 아직도 15000"];
const T1_KEEP = [["환불 완료 15000", "수입|환급|15000"], ["환불 받았어 15000", "수입|환급|15000"], ["환불금 입금 완료 15000", "수입|환급|15000"], ["환불 15000", "수입|환급|15000"],
  ["반품 환불금 15000 들어왔어", "수입|환급|15000"], ["환불 신청 후 들어왔어 15000", "수입|환급|15000"], ["환불 처리 15000", "수입|환급|15000"], ["환불 처리 완료 15000", "수입|환급|15000"],
  ["환불 들어옴 15000", "수입|환급|15000"], ["쿠팡 환불 15000", "수입|환급|15000"], ["환불 불가 상품 30000", "지출|기타지출|30000"], ["환불 수수료 3000", "지출|세금/수수료|3000"],
  ["환불불가 호텔 80000", "지출|여행|80000"]];
const T2_TWO = ["커피 3000 빵 5000 총 금액 8000", "커피 3000 빵 5000 총 비용 8000", "커피 3000 빵 5000 총 결제금액 8000", "커피 3000 빵 5000 총 결제 금액 8000", "커피 3000 빵 5000 합계 금액 8000",
  "커피 3000 빵 5000 총 금액은 8000", "커피 3000\n빵 5000\n총 금액 8000",
  // V22.9.185: 금액 뒤의 ‘이야’ 를 메모에서 떼어 합이 맞는 합계 끝말로 읽는다(앞 판은 메모 ‘총 금액은 이야’ 라 되물었다). 합이 안 맞으면 아래처럼 되묻는다.
  "커피 3000 빵 5000 총 금액은 8000원이야"];
const T2_ASK = ["커피 3000 빵 5000 총 금액 9000", "커피 3000 빵 5000 총 비용 9000", "커피 3000 빵 5000 총 결제금액 9000", "커피 3000 빵 5000 총 결제 금액 9000", "커피 3000 빵 5000 합계 금액 9000",
  // 통합 보강(합계를 뜻하는 낱말로만 된 메모 — 바탕은 합계까지 세 건, ‘커피 3000 총결제금액 3000’ 은 같은 금액 두 건)
  "커피 3000 빵 5000 총결제금액 8000", "커피 3000 빵 5000 합계금액 8000", "커피 3000 빵 5000 총결제금액 9000", "커피 3000 총결제금액 3000", "커피 3000 빵 5000 결제금액 8000",
  "커피 3000 빵 5000 총 결제액 8000", "커피 3000 빵 5000 총 가격 8000", "커피 3000 빵 5000 최종 결제금액 8000", "커피 3000 빵 5000 총 금액은 9000원이야", "총 금액 8000 커피 3000 빵 5000",
  "커피 3000 빵 5000 총 금액 9000 카드"];
const T2_KEEP = [["커피 3000 빵 5000 총금액 8000", [3000, 5000]], ["커피 3000 빵 5000 합계 8000", [3000, 5000]], ["합정역 택시 8000", [8000]], ["총각김치 12000", [12000]], ["총 금액 8000", [8000]],
  ["택시비 총 비용 12000", [12000]],
  // 통합 보강의 그대로(내역의 한 몫·제 낱말이 붙은 메모·결제수단을 뗀 ‘대금’ — 두 건 그대로, 맨 ‘총결제금액’ 한 건 그대로)
  ["주문금액 25000 배달팁 3000", [25000, 3000]], ["구매금액 30000 배송비 3000", [30000, 3000]], ["카드 대금 500000 커피 3000", [500000, 3000]], ["택시 8000 주차 비용 3000", [8000, 3000]],
  ["총결제금액 8000", [8000]]];
// 띄어 쓴 ‘총 결제금액’ 의 할인 글(‘할인가 27000원 총 결제금액 27000원’)은 검토 R1-1 로 바탕 그대로 할인 되묻기다(아래 R1_DISCOUNT_ASK — 12-12 통합 때의 한 건 저장을 거둠).
// 붙여 쓴 ‘총결제금액’ 도 바탕 그대로 할인 되묻기(아래 T2_KEEP_ASK).
const T2_KEEP_ASK = [["커피 3000 빵 5000 총 합계 8000", TOTAL_HEAD], ["할인가 27000원 총결제금액 27000원", DISCOUNT_HEAD]];
const T3_ASK = [["커피 4500원 결제 실패", UNPAID_HEAD], ["커피 4500원 결제 실패함", UNPAID_HEAD], ["커피 4500원 결제 실패했어", UNPAID_HEAD], ["커피 4500원 승인 거절", UNPAID_HEAD],
  ["커피 4500원 미결제", UNPAID_HEAD], ["커피 4500원 아직 결제 전이야", UNPAID_HEAD], ["커피 4500 아직 결제 전이야", UNPAID_HEAD], ["점심 8000원 커피 4500원 결제 실패", UNPAID_HEAD], ["커피 4500원 기록하지 마", NO_RECORD_HEAD],
  ["커피 4500원 저장하지마", NO_RECORD_HEAD], ["커피 4500 저장하지마", NO_RECORD_HEAD], ["커피 4500원 기록하지 말아줘", NO_RECORD_HEAD], ["이건 예시야 커피 4500", NO_RECORD_HEAD], ["커피 4500원 사려는데", PLAN_HEAD],
  ["커피 4500원 사려고 해", PLAN_HEAD], ["내일 커피 4500원 쓸 예정", PLAN_HEAD]];
const T3_KEEP = [["커피 4500 결제", [[TODAY, 4500]]], ["커피 4500원 결제 완료", [[TODAY, 4500]]], ["커피 4500원 썼어", [[TODAY, 4500]]], ["어제 커피 4500원", [["2026-12-08", 4500]]],
  ["아메리카노 4500 카드", [[TODAY, 4500]]], ["커피 4500원 결제 실패 후 다시 결제", [[TODAY, 4500]]], ["결제 실패해서 다시 결제 커피 4500원", [[TODAY, 4500]]],
  ["내일 관리비 187000원", [["2026-12-10", 187000]]]];
// V22.9.168 검토(Codex 처음 검토 — 카톡 안전망·라우터 갈래 K)의 문장 표. 위 표에 섞지 않고 따로 둔다.
//  R1-7  합계 낱말만 든 메모 — 메모 끝 그림 글자·문장부호를 떼고 보고(‘총 금액 8000원 🙂’), 해석기가 ‘결제’ 를 떼어 남은 맨 ‘금액’(‘결제 금액 8000’)도 합계 말이다 — 기록 둘 이상이면
//        총액 되묻기(바탕·앞 판 모두 세 건 저장). 앞말 없는 ‘청구금액’ 은 따로 쓴 청구 건이라 바탕처럼 두 건(앞 판은 총액 되묻기), ‘주문금액·카드 대금·주차 비용’ 두 건·한 건 글 한 건 그대로.
//  R1-8  다시 낸 말은 같은 문장 조각에서 실패 말 뒤(또는 같은 거래의 덧말에 든 ‘다시 결제’ 처럼 분명한 말)만 — 실패 말 앞의 결제수단 낱말·다른 거래 줄의 ‘현금으로 냄’ 은 아니다.
//  R1-9  해석기와 같은 조각 끝(쉼표 …)·괄호 안 상태 낱말(‘[승인거절]’·‘(예시야)’)도 본다. 앞이 한글인 ‘…미결제’(‘이미결제’)는 결제 안 된 말이 아니다.
//  R1-10 끝난 기록 서술어는 그 거래에서만 본다(앞줄 ‘샀어’ 가 다음 줄 ‘내일 … 쓸 예정’ 을 저장하게 하지 않는다). 앞날 기록이 든 글의 ‘…려고 해·…려는데’ 도 계획 안내.
//  R1-11 ‘계획’ 뒤 수는 해석기가 금액으로 읽는 자리일 때만 계획 금액이다(‘주간 계획 6공 다이어리 12000원’ = 바탕처럼 한 건).
//  R1-17 다시 낸 말 대조는 실패 낱말로 끝나는 조각이 있는 글로 본다 — 예외가 없으면 막히는 같은 거래의 다시 낸 말(저장)과, 다른 거래의 낸 말(막음).
const TOTAL_ONLY_ASK = ["커피 3000 빵 5000 결제 금액 8000", "커피 3000 빵 5000 총 금액 8000원 🙂", "커피 3000 빵 5000 금액 8000", "커피 3000 빵 5000 총 금액은 8000원이에요 😊",
  "커피 3000\n빵 5000\n결제 금액 8000", "커피 3000, 빵 5000, 결제 금액 8000원 🙂",
  // R1-7 보강(통합): 앞말 없는 ‘청구금액’ 도 그 금액이 나머지 기록의 합과 같으면 총액 되묻기(운영은 세 건 16,000원 — 합이 다르면 아래 KEEP 처럼 두 건).
  "커피 3000 빵 5000 청구금액 8000", "청구금액 8000 커피 3000 빵 5000"];
const TOTAL_ONLY_KEEP = [["어제 카드 청구금액 8000 오늘 택시 3000", ["2026-12-08|8000", `${TODAY}|3000`]], ["카드 청구금액 8000 택시 3000", [`${TODAY}|8000`, `${TODAY}|3000`]],
  ["주문금액 25000 배달팁 3000", [`${TODAY}|25000`, `${TODAY}|3000`]], ["카드 대금 500000 커피 3000", [`${TODAY}|500000`, `${TODAY}|3000`]], ["택시 8000 주차 비용 3000", [`${TODAY}|8000`, `${TODAY}|3000`]],
  ["총결제금액 8000", [`${TODAY}|8000`]]];
const T3_ASK_R1 = [["커피 4500원 체크카드로 결제 실패", UNPAID_HEAD], ["커피 4500원 결제 실패\n택시 8000원 현금으로 냄", UNPAID_HEAD], ["택시 8000원 현금으로 냄\n커피 4500원 결제 실패", UNPAID_HEAD],
  ["커피 4500원 다시 결제 실패", UNPAID_HEAD], ["커피 4500원 결제 실패, 빵 5000원", UNPAID_HEAD], ["커피 4500원 [승인거절]", UNPAID_HEAD], ["(예시야) 커피 4500원", NO_RECORD_HEAD],
  ["빵 5000원 샀어\n내일 커피 4500원 쓸 예정", PLAN_HEAD], ["내일 커피 4500원 사려고 해", PLAN_HEAD], ["내일 점심 9000원 먹으려고 해", PLAN_HEAD]];
const T3_KEEP_R1 = [["커피 4500원 이미결제", [[TODAY, 4500]]], ["카드 승인 거절돼서 현금으로 점심 9000원", [[TODAY, 9000]]], ["커피 4500원 결제 실패, 현금으로 냄", [[TODAY, 4500]]],
  ["커피 4500원 결제 실패. 다시 결제함", [[TODAY, 4500]]], ["커피 4500원 승인 거절\n다른 카드로 다시 결제", [[TODAY, 4500]]], ["주간 계획 6공 다이어리 12000원", [[TODAY, 12000]]]];
//  R1-15 구분 되묻기 자리(‘환불’ 대기 꼴)의 기록하지 말라는 말·예시는 그 안내가 먼저다(바탕·앞 판은 구분 되묻기 — 예문 ‘지출 … 기록하지 마’ 를 보내면 다시 막혀 0건).
const NO_RECORD_TYPE_R1 = ["환불 아직 15000원 기록하지 마", "환불 처리 중 15000원 기록하지 마", "환불 처리 중 15000원 예시야"];
const T4_ASK = ["계획 10만원", "계획은 30만원", "계획 금액 30만원"];
const T4_KEEP = [["계획표 노트 3000", 3000], ["여행 계획 30만원 썼어", 300000], ["무계획 여행 30만원", 300000]];
const SPACED = (length) => { const a = "커피 4500원", b = "빵 3000원"; return a + " ".repeat(length - a.length - b.length) + b; };
const LONG_DECIMAL = "커피 1." + "0".repeat(20000);
const MID_DECIMAL = "커피 1." + "0".repeat(1400);
const LINES = (count, pad = "") => Array.from({ length: count }, (_, i) => `${pad}품목${i + 1} ${1000 + i * 100}원`).join("\n");
const best = (task, times = 3) => { let least = Infinity, value; for (let i = 0; i < times; i += 1) { const started = performance.now(); value = task(); least = Math.min(least, performance.now() - started); } return { ms: least, value }; };

// V22.9.168 검토(Codex 처음 검토 — W 갈래)의 문장 표.
// R1-1·R1-17: 띄어 쓴 합계 말 다섯(총 금액·총 비용·총 결제금액·총 결제 금액·합계 금액)은 앞 건이 둘 이상일 때만 합계로 뺀다. 앞 건 하나 뒤의 그 말(할인 글의 끝 금액 포함)과 제 날짜·
// 결제수단이 붙은 끝 조각은 바탕처럼 기록 행으로 남아 저장 직전 안전망이 되묻는다 — 할인 글은 바탕 그대로 할인 되묻기(12-12 통합 때 받아들였던 한 건 저장을 거둠), 합계 글은 총액 되묻기
// (바탕은 같은 금액 두 건·합계까지 세 건 저장). 할인 글의 해석 행은 [금액, 날짜, 결제수단] 그대로다(조각마다 제 날짜·결제수단 — 안전망이 그 행들을 보고 묻는다).
const R1_DISCOUNT_ASK = [
  ["할인가 27000원 총 결제금액 27000원", [[27000, TODAY, ""], [27000, TODAY, ""]]],
  ["할인가 27000원 총 결제 금액 27000원", [[27000, TODAY, ""], [27000, TODAY, ""]]],
  ["할인가 27000원 총 결제금액 27000원, 실결제 0원", [[27000, TODAY, ""], [27000, TODAY, ""]]],
  ["달러 할인가 100 총 결제금액 100", [[100, TODAY, ""], [100, TODAY, ""]]],
  ["어제 본 할인가 27000원, 오늘 총 결제금액 27000원 카드", [[27000, "2026-12-08", ""], [27000, TODAY, "카드"]]],
];
const R1_TOTAL_ASK = [["할인가 27000원 총 금액 27000원", 2], ["커피 3000 총 금액 3000", 2], ["커피 3000 총 결제금액 3000", 2], ["커피 3000 빵 5000, 총 금액 8000 카드", 3],
  ["커피 3000 빵 5000, 오늘 총 금액 8000", 3], ["커피 3000 빵 5000 총 결제금액 8000 카드", 3], ["커피 3000 빵 5000 합계 금액 8000 현금", 3]];
// R1-2: 금액 조각 하나라도 소수가 넷째 자리를 넘으면 글 전체를 기록하지 않는다(한 조각 글 ‘할인가 2.50000만원’ 과 같은 금액 없음 안내 — 바탕은 정가 되묻기·커피 한 건 저장).
const R1_DECIMAL_NONE = ["정가 28000원, 할인가 2.50000만원", "커피 4500원, 빵 1.00000원", "커피 4500원\n빵 1.234567만원"];
const R1_DECIMAL_KEEP = [["비트코인 0.00012345개, 커피 4500원", [4500]], ["커피 1.2345만원, 빵 3000원", [12345, 3000]], ["커피 4500.00, 빵 3000원", [4500, 3000]],
  ["비트코인 0.00012345개 샀어 50000원", [50000]]];
// R1-3·R1-4·R1-5(a): ‘환불’ 의 부정·대기 판정 — 다른 것을 받은 말(할인받아서·적립받았어)은 받은 말이 아니고, 결제수단 낱말·상태 서술(상태야·상태임·중이야)·문장부호로 맺은 ‘아직.’ 은
// 물건 낱말이 아니다 → 구분 되묻기(부정 말 뒤의 완료 말 ‘환불됐어’ 도 되묻기). 대기 말 뒤의 완료 말(환불 완료·환불됐어)은 받은 말 = 수입, 물건 낱말이 따로 있으면 지출, 따로 선
// ‘미환불’ + 물건 낱말 = 지출(바탕 그대로).
const R1_TYPE_ASK = [["환불 아직 못 받았어 15000원 카드", 15000], ["환불이 아직 안 들어온 상태야 15000", 15000], ["15000원 환불 아직.", 15000], ["환불 못 받은 상태임 15000", 15000],
  ["환불 안 들어온 중이야 15000", 15000], ["환불 안 됐는데 할인받아서 80000원", 80000], ["환불 신청했는데 적립받았어 3000", 3000], ["환불 안 됐는데 환불됐어 15000", 15000],
  ["환불 불가 30000 카드", 30000],
  // R1-4 보강(통합): ‘안 된·안 됩니다’ 도 부정 꼴 — 운영은 앞 둘을 수입 [환급], 셋째를 지출로 저장했다.
  ["환불 안 된 15000", 15000], ["환불이 안 된 상태입니다 15000", 15000], ["환불 안 됩니다 15000", 15000], ["환불이 안 된 15000원 카드", 15000]];
const R1_TYPE_KEEP = [["환불이 아직 안 되는 호텔 할인받아서 80000원", "지출|여행|80000"], ["환불 처리 중이던 거 오늘 환불 완료 15000원", "수입|환급|15000"],
  ["환불 처리 중이던 거 오늘 환불됐어 15000원", "수입|환급|15000"], ["환불 처리 중이던 거 환불 받았어 15000원", "수입|환급|15000"], ["미환불 수수료 5000원", "지출|세금/수수료|5000"],
  ["미환불 배송비 3000원", "지출|기타지출|3000"], ["환불 불가 상품 30000", "지출|기타지출|30000"],
  // R1-4 보강(통합): 부정 꼴 ‘안 된’ 뒤 물건 낱말 = 지출(운영은 ‘환불 안 된 수수료 3000’ 을 수입으로 저장), 받은 환불(‘환불 된 15000’)은 그대로 수입.
  ["환불 안 된 수수료 3000", "지출|세금/수수료|3000"], ["환불이 안 된 상품 30000", "지출|기타지출|30000"], ["환불 된 15000", "수입|환급|15000"]];
// R1-6: 라틴 글자·밑줄 바로 뒤의 단위 붙은 수(‘할인_20%’)도 금액 후보에서 뺀다(바탕 그대로 — 한 자리 금액 막음이 선다).
const R1_UNIT_SPANS = [["할인_20% 커피 7", [7]], ["_20% 커피 7", [7]], ["할인_20%커피 7", [7]], ["a20% 커피 4500원", [4500]], ["abc_5명 커피 5000", [5000]], ["할인 20% 커피 4500원", [4500]],
  ["커피 3잔 12000원", [12000]]];
// V22.9.168 검토(Codex 재검토 — W 갈래)의 문장 표.
// R2-1: 할인·쿠폰·포인트·적립·마일리지·기프티콘·캐시백·실결제(실제 결제) 말이나 외화 말(달러·엔화 …)이 든 글은 띄어 쓴 합계 말을 앞 건이 둘 이상이어도 빼지 않는다 — 해석 행은 합계 말까지
//       그대로이고 저장 직전 안전망이 운영처럼 되묻는다(할인 글 = 할인 되묻기 — 재검토 때 cdb88ef0 은 두 건 저장, 합계 글 = 총액 되묻기 — 운영은 합계까지 세 건). 그런 말이 없는 합계 글은
//       R1-1 그대로 앞 건만(R2_TOTAL_TWO — ‘주문금액’ 의 ‘금액’ 같은 낱말은 남김 말이 아니다).
const R2_DISCOUNT_ASK = [["할인가 20000원, 배송비 7000원, 총 결제금액 27000원, 실결제 0원", [20000, 7000, 27000]], ["달러 할인가 300, 커피 500 총 결제금액 800", [300, 500, 800]],
  ["할인가 20000원 배송비 7000원 총 결제금액 27000원", [20000, 7000, 27000]], ["할인가 20000원, 배송비 7000원, 총 결제 금액 27000원", [20000, 7000, 27000]],
  ["할인된 금액 20000원 배송비 7000원 총 결제금액 27000원", [20000, 7000, 27000]]];
const R2_TOTAL_ASK = [["할인가 20000원, 배송비 7000원, 총 금액 27000원", [20000, 7000, 27000]], ["엔화 커피 300 빵 500 총 금액 800", [300, 500, 800]]];
const R2_TOTAL_TWO = [["점심 8000 커피 4500 총 결제 금액은 12500", [8000, 4500]], ["주문금액 25000 배달팁 3000 총 결제금액 28000", [25000, 3000]], ["커피 3000원 빵 5000원 총 금액 8000원", [3000, 5000]]];
// R2-2: 쉼표 자릿수 금액 바로 뒤의 소수 다섯째 자리 이상(‘25,000.00000원’)도 소수 상한을 넘은 조각이다 — 글 전체 금액 없음(R1-2 의 한 조각 글 ‘할인가 2.50000만원’ 과 같은 답 — 운영은
//       정가·커피 한 건 저장). 넷째 자리까지(‘1,234.5678원’ — 그 조각은 예전처럼 금액이 아니다)와 소수 없는 쉼표 금액은 그대로(넓히지 않음).
const R2_DECIMAL_NONE = ["정가 28000원, 할인가 25,000.00000원", "정가 28,000원, 할인가 25,000.00000원", "커피 4500원, 빵 1,000.00000원", "커피 4500원, 빵 1,234.56789원", "커피 4500원 빵 1,000.000001원"];
const R2_DECIMAL_KEEP = [["커피 4500원, 빵 1,234.5678원", [4500]], ["커피 4,500원, 빵 3,000원", [4500, 3000]], ["커피 12,000원 빵 3,000원", [12000, 3000]]];
// R2-3: 받 앞의 띄어 쓴 낱말이 혜택 낱말(할인·적립(금)·쿠폰·포인트·혜택·마일리지·캐시백·사은품 + 토씨)이거나 돈 낱말(환불·환급·보상·배상·처리·취소·돈·…금·…액·전부·일부·나머지·
//       (절)반·금액 꼴 ‘15000원을’·‘만 원을’·‘15달러를’) 밖의 목적어(‘할인을·물건을·택배를’)면 받은 환불이 아니다 — 돈을 받은 글은 운영 그대로 수입(‘환불 신청했는데 15000원을 받았어’·
//       ‘보증금을’·‘카드 취소를’, 붙여 쓴 ‘15000원받았어’). 맺는 완료 말 바로 뒤가 후·뒤·이후·되면·하면·시면이면 완료가 아니다(앞날 조건 — 운영 그대로 구분 되묻기).
// R2-4: 지난 꼴 부정(‘…던’)·따로 선 ‘미환불’ 뒤의 맺는 완료 말은 받은 말 = 수입(대기 뒤 완료와 같은 규칙 — R1-3). 상태 서술 끝말에 인데요·(이)네요·(이)고요·(이)거든(요)·(이)래(요)·
//       (이)라고(요)를 더한다(구분 되묻기). ‘중고’ 는 상태 서술(‘중’)이 아니다(물건 — ‘환불 불가 중고 30000’ = 지출, 운영 그대로).
const R2_TYPE_ASK = [["환불 예정인데 환불 완료 후 받을 금액 15000", 15000], ["환불 예정인데 환불 완료 뒤 15000", 15000], ["환불 예정인데 환불 완료 이후 15000", 15000],
  ["환불 예정인데 환불 완료 되면 15000", 15000], ["환불 예정인데 환불 완료 하면 15000", 15000], ["환불 예정인데 환불 완료 시면 15000", 15000],
  ["환불 신청했는데 포인트를 받았어 3000", 3000], ["환불 신청했는데 할인도 받았어 3000", 3000], ["환불 신청했는데 쿠폰 받았어 3000", 3000], ["환불 신청했는데 물건을 받았어 30000", 30000],
  ["환불 신청했는데 택배를 받았어 15000", 15000], ["환불 안 된 상태인데요 15000", 15000], ["환불 안 된 상태네요 15000", 15000], ["환불 안 된 상태이고요 15000", 15000], ["환불 못 받은 상태이거든요 15000", 15000],
  ["환불 안 된 상태래요 15000", 15000], ["환불 안 된 상태라고 15000", 15000], ["환불 안 들어온 중이네요 15000", 15000]];
const R2_TYPE_KEEP = [["환불이 아직 안 되는 호텔 할인을 받아서 80000원", "지출|여행|80000"], ["환불이 아직 안 되는 호텔 할인 받아서 80000원", "지출|여행|80000"],
  ["환불 처리 중이었는데 오늘 받았어 15000", "수입|환급|15000"], ["환불 신청했는데 돈을 받았어 15000", "수입|환급|15000"], ["환불 신청했는데 환불금을 받았어 15000", "수입|환급|15000"],
  ["환불 신청 후 환불 완료 15000", "수입|환급|15000"], ["미환불이던 배송비 오늘 환불 완료 3000원", "수입|환급|3000"], ["미환불 배송비 오늘 환불 완료 3000원", "수입|환급|3000"],
  ["환불 안 되던 거 환불됐어 15000", "수입|환급|15000"], ["환불이 안 됐던 거 오늘 환불 완료 15000", "수입|환급|15000"], ["환불 불가 중고 30000", "지출|기타지출|30000"],
  ["환불 안 된 상태인데요 상품 30000", "지출|기타지출|30000"], ["환불 신청했는데 15000원을 받았어", "수입|환급|15000"], ["환불 처리 중인데 15000원받았어", "수입|환급|15000"],
  ["환불 신청했는데 보증금을 받았어 50000", "수입|환급|50000"], ["환불 신청했는데 카드 취소를 받았어 15000", "수입|환급|15000"], ["환불 안 됐는데 15000원을 받았어", "수입|환급|15000"]];
// R1-19: 시간 비교의 짧은 글 묶음
const SHORT_TEXTS = ["커피 4500원", "점심 12000원 국민카드", "택시 8000", "마트 3만원 삼성페이", "월급 250만원", "커피 1.2345만원", "할인 20% 커피 4500원", "어제 김밥 3000 떡볶이 5000"];
// ── T1 해석(모듈)·T5 금액 조각(모듈) ─────────────────────────────────────────────────────────────
await run("T1·T5 해석(모듈)", async () => {
  for (const text of T1_ASK) check(() => eq((transactionTypeFromText(normalizeInputText(text), [], { detail: true }) || {}).reason ?? "", "refund", `T1 ‘${text}’ 구분 판정 = 환불 되묻기`), "T1 모듈");
  for (const [text] of T1_KEEP) check(() => ok((transactionTypeFromText(normalizeInputText(text), [], { detail: true }) || {}).reason !== "refund", `T1 그대로 ‘${text}’ 는 환불 되묻기가 아니다`), "T1 모듈");
  for (const text of T2_TWO) check(() => eq(parseMultipleTransactions(text, {}).map((row) => row.amount), [3000, 5000], `T2 해석기 ‘${text.replace(/\n/g, "⏎")}’ = 앞 건 두 건`), "T2 모듈");
  const amounts = (text) => moneyTokenSpans(text).map((span) => span.amount);
  check(() => eq(amounts("커피 1.00000원"), [], "T5 소수 다섯째 자리 조각(‘1.00000원’)은 금액이 아니다"), "T5 모듈");
  check(() => eq(amounts("커피 1.234567"), [], "T5 소수 여섯째 자리 조각은 금액이 아니다"), "T5 모듈");
  for (const [text, want] of [["커피 1.2345만원", [12345]], ["커피 0.0001만원", [1]], ["커피 4500.00", [4500]], ["커피 4.5천원", [4500]], ["비트코인 0.00012345개 샀어 50000원", [50000]], ["커피 1,500원", [1500]]]) {
    check(() => eq(amounts(text), want, `T5 그대로 ‘${text}’ 금액`), "T5 모듈");
  }
  // V22.9.168 검토 R1-1·R1-17: 띄어 쓴 합계 말은 앞 건 하나 뒤·제 날짜·결제수단이 붙은 끝 조각에서 빼지 않는다(할인 글은 두 행 그대로 — 날짜·결제수단도 조각마다).
  const rowsOf = (text) => parseMultipleTransactions(text, {}).map((row) => [row.amount, row.transaction_date, row.payment_method || ""]);
  await withClock(TODAY, async () => { for (const [text, want] of R1_DISCOUNT_ASK) check(() => eq(rowsOf(text), want, `R1-1 해석기 ‘${text}’ = 두 행 그대로(합계로 빼지 않음 — 안전망 할인 되묻기)`), "R1-1 모듈"); });
  for (const [text, count] of R1_TOTAL_ASK) check(() => eq(parseMultipleTransactions(text, {}).length, count, `R1-1 해석기 ‘${text}’ = 합계 말까지 ${count}행(안전망 총액 되묻기)`), "R1-1 모듈");
  // V22.9.168 검토 R1-2: 소수 상한을 넘은 조각이 든 여러 건 글은 기록 없음·까닭 없음(한 조각 글과 같은 금액 없음), 상한 안의 소수·수량 조각은 그대로.
  for (const text of R1_DECIMAL_NONE) {
    const parsed = parseMultipleTransactions(text, {});
    check(() => eq([parsed.length, parsed.blocked ?? null, parsed.unread ?? null], [0, null, null], `R1-2 해석기 ‘${text.replace(/\n/g, "⏎")}’ = 기록 없음(한 조각 글과 같은 금액 없음)`), "R1-2 모듈");
  }
  for (const [text, want] of R1_DECIMAL_KEEP) check(() => eq(parseMultipleTransactions(text, {}).map((row) => row.amount), want, `R1-2 그대로 ‘${text}’`), "R1-2 모듈");
  // V22.9.168 검토 R1-3·R1-4·R1-5(a): 공용 구분 판정
  for (const [text] of R1_TYPE_ASK) check(() => eq((transactionTypeFromText(normalizeInputText(text), [], { detail: true }) || {}).reason ?? "", "refund", `R1-3·4 ‘${text}’ 구분 판정 = 환불 되묻기`), "R1-3·4 모듈");
  for (const [text, want] of R1_TYPE_KEEP) {
    const detail = transactionTypeFromText(normalizeInputText(text), [], { detail: true }) || {};
    check(() => eq([detail.reason ?? "", !!detail.ambiguous, detail.type], ["", false, want.startsWith("수입") ? "income" : "expense"], `R1-3·5 그대로 ‘${text}’ = ${want.split("|")[0]}`), "R1-3·5 모듈");
  }
  // V22.9.168 검토 R1-6: 밑줄·라틴 글자 뒤의 단위 붙은 수도 금액 후보가 아니다
  for (const [text, want] of R1_UNIT_SPANS) check(() => eq(amounts(text), want, `R1-6 ‘${text}’ 금액 후보`), "R1-6 모듈");
  // V22.9.168 검토 R2-1: 할인·포인트·외화 말이 든 글은 띄어 쓴 합계 말까지 해석 행 그대로(안전망이 운영처럼 되묻는다), 그런 말이 없는 합계 글은 앞 건만.
  for (const [text, want] of [...R2_DISCOUNT_ASK, ...R2_TOTAL_ASK]) check(() => eq(parseMultipleTransactions(text, {}).map((row) => row.amount), want, `R2-1 해석기 ‘${text}’ = 합계 말까지 그대로`), "R2-1 모듈");
  for (const [text, want] of R2_TOTAL_TWO) check(() => eq(parseMultipleTransactions(text, {}).map((row) => row.amount), want, `R2-1 해석기 ‘${text}’ = 앞 건만(R1-1 그대로)`), "R2-1 모듈");
  // V22.9.168 검토 R2-2: 쉼표 자릿수 금액 + 소수 다섯째 자리 이상 = 표지 단 빈 목록(글 전체 금액 없음 — 기록 없음·까닭 없음), 넷째 자리까지·소수 없는 쉼표 금액은 그대로.
  for (const text of R2_DECIMAL_NONE) {
    const spans = moneyTokenSpans(text), parsed = parseMultipleTransactions(text, {});
    check(() => eq([spans.length, spans.decimalCapV229168 === true, parsed.length, parsed.blocked ?? null, parsed.unread ?? null], [0, true, 0, null, null], `R2-2 ‘${text}’ = 금액 없음(표지)·기록 없음`), "R2-2 모듈");
  }
  for (const [text, want] of R2_DECIMAL_KEEP) check(() => eq([amounts(text), parseMultipleTransactions(text, {}).map((row) => row.amount)], [want, want], `R2-2 그대로 ‘${text}’`), "R2-2 모듈");
  // V22.9.168 검토 R2-3·R2-4: 공용 구분 판정
  for (const [text] of R2_TYPE_ASK) check(() => eq((transactionTypeFromText(normalizeInputText(text), [], { detail: true }) || {}).reason ?? "", "refund", `R2-3·4 ‘${text}’ 구분 판정 = 환불 되묻기`), "R2-3·4 모듈");
  for (const [text, want] of R2_TYPE_KEEP) {
    const detail = transactionTypeFromText(normalizeInputText(text), [], { detail: true }) || {};
    check(() => eq([detail.reason ?? "", !!detail.ambiguous, detail.type], ["", false, want.startsWith("수입") ? "income" : "expense"], `R2-3·4 그대로 ‘${text}’ = ${want.split("|")[0]}`), "R2-3·4 모듈");
  }
  // 긴 숫자 줄: 예전에는 자리마다 줄 끝까지 다시 읽어 2만 자리에서 금액 판정 1초·해석 3초 넘게 걸렸다(이 판 ~1 ms·~10 ms). 결과(금액 없음·기록 없음)는 그대로 단언한다.
  // V22.9.168 검토 R1-19: 시간은 같은 프로세스에서 잰 짧은 글 묶음(금액 판정 200번·해석 20번 — 다섯 번 중 가장 빠른 값)에 견준 비율로 본다(기계 부하에 흔들리던 절대 문턱 250 ms·1,000 ms 를
  // 거둠). 이 판의 비율은 금액 판정 1 안팎·해석 2 안팎이고 바탕은 130~600 이다 — 문턱은 넉넉히 금액 판정 20배·해석 40배(짧은 글 묶음이 아주 빠르면 30 ms·150 ms 까지는 둔다).
  // ‘a’ + 1 × 2만 은 R1-6 에 더한 갈래(라틴 글자·밑줄 뒤 숫자 줄의 첫 자리)도 숫자 줄을 다시 훑지 않는지 본다(바탕 0.4초).
  const shortSpans = best(() => { for (let i = 0; i < 200; i += 1) moneyTokenSpans(SHORT_TEXTS[i % SHORT_TEXTS.length]); }, 5);
  const shortParse = best(() => { for (let i = 0; i < 20; i += 1) parseMultipleTransactions(SHORT_TEXTS[i % SHORT_TEXTS.length], {}); }, 5);
  const spanLimit = Math.max(20 * shortSpans.ms, 30), parseLimit = Math.max(40 * shortParse.ms, 150);
  for (const [name, text, want] of [["‘커피 1.’ + 0 × 2만", LONG_DECIMAL, []], ["‘커피 1’ + 0 × 2만", "커피 1" + "0".repeat(20000), null], ["‘a’ + 1 × 2만", "a" + "1".repeat(20000), null]]) {
    const timed = best(() => moneyTokenSpans(text));
    if (want) check(() => eq(timed.value.map((span) => span.amount), want, `T5 ${name}: 금액 없음`), "T5 모듈");
    check(() => ok(timed.ms < spanLimit, `T5 ${name}: 금액 판정 ${timed.ms.toFixed(1)} ms < 짧은 글 200번 ${shortSpans.ms.toFixed(1)} ms × 20(최소 30 ms)`), "T5 시간");
  }
  const parsed = best(() => parseMultipleTransactions(LONG_DECIMAL, {}), 2);
  check(() => eq(parsed.value.length, 0, "T5 ‘커피 1.’ + 0 × 2만: 기록 없음"), "T5 모듈");
  check(() => ok(parsed.ms < parseLimit, `T5 ‘커피 1.’ + 0 × 2만: 해석 ${parsed.ms.toFixed(1)} ms < 짧은 글 20번 ${shortParse.ms.toFixed(1)} ms × 40(최소 150 ms)`), "T5 시간");
  check(() => eq([kakaoTooLongV229168(SPACED(1500)), kakaoTooLongV229168(SPACED(1501)), kakaoTooLongV229168("가".repeat(1500)), kakaoTooLongV229168("가".repeat(1501))], [false, true, false, true],
    "T5 1,500자 경계: 1,500자는 읽고 1,501자부터 안내"), "T5 경계");
  check(() => ok(/1,500자/.test(KAKAO_TOO_LONG_TEXT_V229168) && /나눠서 보내/.test(KAKAO_TOO_LONG_TEXT_V229168), "T5 안내 글: 1,500자·나눠 보내기"), "T5 글");
  NO_FREE(KAKAO_TOO_LONG_TEXT_V229168, "T5 안내 글");
});

// ── T1 카카오 ───────────────────────────────────────────────────────────────────────────────────
await bothPlaces("T1 환불 진행·대기 꼴", T1_ASK, async (fx, { where, room, item: text, reset }) => {
  const label = `T1 [${where}] ‘${text}’`;
  const reply = await say(fx, text, { room });
  nothingSaved(reply, label);
  check(() => eq(reply.first, MIXED_HEAD, `${label}: 구분 되묻기`), label);
  check(() => eq(reply.calls, 0, `${label}: DB 호출 0(바탕은 저장 — 13)`), label);
  check(() => ok(reply.plain.includes(`‘지출 ${text}’`) && reply.plain.includes(`‘수입 ${text}’`), `${label}: 구분을 붙인 예문 둘`), label);
  if (where === "1:1") check(() => eq(reply.buttons, [`지출로 기록→지출 ${text}`, `수입으로 기록→수입 ${text}`], `${label}: 구분 단추 둘`), label);
  for (const [word, type] of [["지출", "지출"], ["수입", "수입"]]) {
    reset();
    const sent = await say(fx, `${word} ${text}`, { room });
    check(() => eq(sent.added.map((row) => `${row.type}|${row.amount}`), [`${type}|15000`], `${label}: ‘${word} …’ 로 다시 보내면 ${type} 한 건`), label);
  }
});
await bothPlaces("T1 그대로", T1_KEEP, async (fx, { where, room, item: [text, want] }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(reply.added.map((row) => `${row.type}|${row.category}|${row.amount}`), [want], `T1 그대로 [${where}] ‘${text}’ 한 건(${view(reply.added)})`), "T1 그대로");
});

// ── V22.9.168 검토 R1-3·R1-4·R1-5 카카오(‘환불’ 부정·대기 판정) ──────────────────────────────────────────────────
await bothPlaces("R1-3·4 구분 되묻기", R1_TYPE_ASK, async (fx, { where, room, item: [text, amount], reset }) => {
  const label = `R1-3·4 [${where}] ‘${text}’`;
  const reply = await say(fx, text, { room });
  nothingSaved(reply, label);
  check(() => eq(reply.first, MIXED_HEAD, `${label}: 구분 되묻기`), label);
  check(() => eq(reply.calls, 0, `${label}: DB 호출 0(바탕은 저장 — 13)`), label);
  for (const word of ["지출", "수입"]) {
    reset();
    const sent = await say(fx, `${word} ${text}`, { room });
    check(() => eq(sent.added.map((row) => `${row.type}|${row.amount}`), [`${word}|${amount}`], `${label}: ‘${word} …’ 로 다시 보내면 ${word} 한 건`), label);
  }
});
await bothPlaces("R1-3·5 그대로", R1_TYPE_KEEP, async (fx, { where, room, item: [text, want], saveCalls }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(reply.added.map((row) => `${row.type}|${row.category}|${row.amount}`), [want], `R1-3·5 그대로 [${where}] ‘${text}’ 한 건(${view(reply.added)})`), "R1-3·5 그대로");
  check(() => ok(reply.calls <= saveCalls, `R1-3·5 그대로 [${where}] ‘${text}’: DB 호출 ${reply.calls} ≤ 한 건 저장 ${saveCalls}`), "R1-3·5 그대로");
});
// ── V22.9.168 검토 R2-3·R2-4 카카오(받은 말 앞 낱말·완료 말 뒤 앞날 조건·지난 꼴 부정·상태 서술 끝말) ───────────────────────────
await bothPlaces("R2-3·4 구분 되묻기", R2_TYPE_ASK, async (fx, { where, room, item: [text, amount], reset }) => {
  const label = `R2-3·4 [${where}] ‘${text}’`;
  const reply = await say(fx, text, { room });
  nothingSaved(reply, label);
  check(() => eq([reply.first, reply.calls], [MIXED_HEAD, 0], `${label}: 구분 되묻기·DB 호출 0`), label);
  for (const word of ["지출", "수입"]) {
    reset();
    const sent = await say(fx, `${word} ${text}`, { room });
    check(() => eq(sent.added.map((row) => `${row.type}|${row.amount}`), [`${word}|${amount}`], `${label}: ‘${word} …’ 로 다시 보내면 ${word} 한 건`), label);
  }
});
// 운영이 되묻던 지난 꼴 부정 + 완료 말(‘환불이 안 됐던 거 오늘 환불 완료’)은 이제 수입 한 건 — DB 호출은 같은 장면의 한 건 저장과 같은 길이다(되묻기 3·6 → 저장).
await bothPlaces("R2-3·4 그대로", R2_TYPE_KEEP, async (fx, { where, room, item: [text, want], saveCalls }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(reply.added.map((row) => `${row.type}|${row.category}|${row.amount}`), [want], `R2-3·4 그대로 [${where}] ‘${text}’ 한 건(${view(reply.added)})`), "R2-3·4 그대로");
  check(() => ok(reply.calls <= saveCalls, `R2-3·4 그대로 [${where}] ‘${text}’: DB 호출 ${reply.calls} ≤ 한 건 저장 ${saveCalls}`), "R2-3·4 그대로");
});

// ── V22.9.168 검토 R1-2·R1-6 카카오(소수 상한 조각이 든 여러 건 글·밑줄 뒤 단위 붙은 수) ──────────────────────────────────
// V22.9.168 검토 R2-2: 쉼표 자릿수 금액 + 소수 다섯째 자리 이상(R2_DECIMAL_NONE)도 같은 답(운영은 정가·커피 한 건 저장 — DB 12 → 1:1 6·방 7), 소수 없는 쉼표 금액은 그대로.
await bothPlaces("R1-2 소수 상한 조각", [...R1_DECIMAL_NONE.map((t) => ["none", t]), ...R1_DECIMAL_KEEP.map(([t, w]) => ["keep", t, w]), ...R2_DECIMAL_NONE.map((t) => ["none", t]),
  ...R2_DECIMAL_KEEP.slice(1).map(([t, w]) => ["keep", t, w])],
  async (fx, { where, room, item: [kind, text, want], reset }) => {
    const label = `R1-2 [${where}] ‘${text.replace(/\n/g, "⏎")}’`;
    if (kind === "keep") {
      const reply = await say(fx, text, { room });
      check(() => eq(reply.added.map((row) => row.amount), want, `${label}: 그대로(${view(reply.added)})`), label);
      return;
    }
    const one = await say(fx, "할인가 2.50000만원", { room });
    reset();
    const reply = await say(fx, text, { room });
    nothingSaved(reply, label);
    check(() => eq([reply.first, reply.calls], [one.first, one.calls], `${label}: 한 조각 글(‘할인가 2.50000만원’)과 같은 답 첫 줄·DB 호출`), label);
  });
await bothPlaces("R1-6 밑줄 뒤 단위 붙은 수", ["할인_20% 커피 7", "_20% 커피 7"], async (fx, { where, room, item: text }) => {
  const label = `R1-6 [${where}] ‘${text}’`;
  const reply = await say(fx, text, { room });
  nothingSaved(reply, label);
  check(() => ok(reply.first.startsWith("금액이 7원으로 읽혀 저장하지 않았어요."), `${label}: 한 자리 금액 되묻기(바탕 그대로 — ${reply.first.slice(0, 30)})`), label);
});
// ── T2 카카오 ───────────────────────────────────────────────────────────────────────────────────
// V22.9.168 검토 R2-1: 할인·외화 말이 든 글(R2_DISCOUNT_ASK = 운영 그대로 할인 되묻기, R2_TOTAL_ASK = 총액 되묻기 — 운영은 합계까지 세 건)과 그런 말이 없는 합계 글(R2_TOTAL_TWO = 앞 건만).
await bothPlaces("T2 띄어 쓴 합계 말", [...T2_TWO.map((t) => ["two", t]), ...T2_ASK.map((t) => ["ask", t]), ...T2_KEEP.map(([t, w]) => ["keep", t, w]), ...R1_TOTAL_ASK.map(([t]) => ["ask", t]), ...R1_DISCOUNT_ASK.map(([t]) => ["keepAsk", t, DISCOUNT_HEAD]),
  ...T2_KEEP_ASK.map(([t, h]) => ["keepAsk", t, h]), ...R2_DISCOUNT_ASK.map(([t]) => ["keepAsk", t, DISCOUNT_HEAD]), ...R2_TOTAL_ASK.map(([t]) => ["ask", t]), ...R2_TOTAL_TWO.map(([t, w]) => ["keep", t, w])],
  async (fx, { where, room, item: [kind, text, want], saveCalls }) => {
    const label = `T2 [${where}] ‘${text.replace(/\n/g, "⏎")}’`;
    const reply = await say(fx, text, { room });
    if (kind === "two") check(() => eq(reply.added.map((row) => row.amount), [3000, 5000], `${label}: 합계는 빼고 앞 건 두 건(${view(reply.added)})`), label);
    if (kind === "keep") check(() => eq(reply.added.map((row) => row.amount), want, `${label}: 그대로(${view(reply.added)})`), label);
    if (kind === "ask" || kind === "keepAsk") {
      nothingSaved(reply, label);
      check(() => eq(reply.first, kind === "ask" ? TOTAL_HEAD : want, `${label}: ${kind === "ask" ? "총액 되묻기" : "그대로 되묻기"}`), label);
      guardCalls(reply, where, saveCalls, label);
    }
  });

// ── T3·T4 카카오 ────────────────────────────────────────────────────────────────────────────────
// V22.9.168 검토 R1-18: 예문은 답을 받은 그 대화 상태에서 본다. 앞 판 검사는 예문을 보내기 전에 상태를 되돌리고 반복 방지 기억을 지웠고, 방 답은 봇 부르기를 뗀 글에서 예문을
// 꺼내 보낼 때 새로 붙였다(잘못된 반복 방지 답이나 방 예문의 봇 부르기 빠짐을 잡지 못했다). 이제 답을 받은 상태 그대로 원문을 곧(3초 뒤 — 반복 방지 8초 안) 다시 보내면 같은 첫 줄이고
// (‘방금 같은 내용을 처리했어요’ 가 아님), 답에 보인 예문을 그 글자 그대로 보내면 그 예문의 기록이 된다. 방 답은 봇 부르기를 떼지 않은 원문(reply.text)에서 예문을 꺼내 ‘@말해가계부 ’ 로
// 시작하는지(구분 되묻기처럼 예문에 붙이지 않는 답은 ‘단톡방에서는 말 앞에 @말해가계부 를 붙여 보내 주세요.’ 줄이 있는지) 보고(1:1 은 붙지 않음), 그 글 그대로 보낸다(say 가 방에서
// 붙이는 머리가 같은 글자라 떼고 넘긴다). 예문이 둘이면 예문마다 처음 상태에서 원문 → 그 예문 차례로 본다(사람은 하나를 고른다 — 원문과 예문 사이에는 상태를 되돌리지 않는다).
const MENTION = "@말해가계부 ";
const ROOM_GUIDE = "단톡방에서는 말 앞에 @말해가계부 를 붙여 보내 주세요.";
// V22.9.168 검토 R2-V3(Codex 재검토): 방 답의 예문 꼴을 답마다 정해 본다 — style "mention"(저장 직전 안전망의 안내 — 예문마다 봇 부르기가 붙고 붙여 보내라는 줄은 없다)·"guide"(구분 되묻기 —
// 예문에는 붙이지 않고 붙여 보내라는 줄이 있다). 앞 판은 둘 중 하나면 통과해, 봇 부르기를 뺀 안내도 붙여 보내라는 줄이 남으면 통과했고 say() 가 봇 부르기를 다시 붙여 보냈다.
// 보낼 글은 보인 예문 그대로다(방의 "mention" 예문은 봇 부르기까지 그 글자 그대로, "guide" 답은 그 줄대로 봇 부르기를 붙인 글) — say(…, { asIs: true }).
const shownExamples = (reply, where, label, style) => {
  const raw = [...reply.text.matchAll(/‘([^’]+)’(?=처럼|, )/g)].map((m) => m[1]);
  const guide = reply.text.includes(ROOM_GUIDE);
  const placed = where === "1:1" ? !raw.some((example) => example.startsWith("@")) && !guide
    : style === "mention" ? raw.every((example) => example.startsWith(MENTION)) && !guide
    : !raw.some((example) => example.startsWith("@")) && guide;
  const want = where === "1:1" ? "봇 부르기·붙여 보내라는 줄 없음" : style === "mention" ? "예문마다 봇 부르기 · 붙여 보내라는 줄 없음" : "예문에는 봇 부르기 없음 · 붙여 보내라는 줄";
  check(() => ok(raw.length > 0 && placed, `${label}: 답 원문의 예문(${want} — ${JSON.stringify(raw)})`), label);
  return { shown: raw.map((example) => (example.startsWith(MENTION) ? example.slice(MENTION.length) : example)), send: raw.map((example) => (where === "방" && style === "guide" ? MENTION + example : example)) };
};
const rowsOf = (reply) => reply.added.map((row) => `${row.date}|${row.type}|${row.amount}`);
async function sameStateExamples(fx, { where, room, text, head, label, reset, style, examples: wantExamples, rows: wantRows }) {
  for (const [index, want] of wantRows.entries()) {
    reset();
    const reply = await say(fx, text, { room });
    const { shown: examples, send } = shownExamples(reply, where, label, style);
    if (!index) {
      check(() => eq(examples, wantExamples, `${label}: 예문`), label);
      const again = await say(fx, text, { room, gap: 3, keep: true });
      nothingSaved(again, `${label} 곧 다시`);
      check(() => eq(again.first, head, `${label}: 같은 상태에서 원문을 곧 다시 보내도 같은 첫 줄`), label);
    }
    if (send[index] === undefined) continue;
    const sent = await say(fx, send[index], { room, gap: 3, keep: true, asIs: true });
    check(() => eq(rowsOf(sent), want, `${label}: 같은 상태에서 보인 예문 ‘${send[index]}’ 을 그대로 보내면 ${want.join(" / ")}(${sent.first.slice(0, 40)})`), label);
  }
}
const T3_EXAMPLES = ["커피 4500원", "내일 관리비 187000원"];
const T3_EXAMPLE_ROWS = [[`${TODAY}|지출|4500`], ["2026-12-10|지출|187000"]];
await bothPlaces("T3·T4 안내", [...T3_ASK, ...T3_ASK_R1, ...T4_ASK.map((t) => [t, PLAN_HEAD])], async (fx, { where, room, item: [text, head], reset, saveCalls }) => {
  const label = `T3·T4 [${where}] ‘${text.replace(/\n/g, "⏎")}’`;
  const reply = await say(fx, text, { room });
  nothingSaved(reply, label);
  check(() => eq(reply.first, head, `${label}: 안내 첫 줄`), label);
  check(() => eq(reply.buttons, ["오늘기록→오늘기록", "이번달요약→이번달요약"], `${label}: 둘러보기 단추`), label);
  NO_FREE(reply.plain, label);
  guardCalls(reply, where, saveCalls, label);
  await sameStateExamples(fx, { where, room, text, head, label, reset, style: "mention", examples: T3_EXAMPLES, rows: T3_EXAMPLE_ROWS });
});
await bothPlaces("T3·T4 그대로", [...T3_KEEP, ...T3_KEEP_R1, ...T4_KEEP.map(([t, amount]) => [t, [[TODAY, amount]]])], async (fx, { where, room, item: [text, want] }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(reply.added.map((row) => `${row.date}|${row.amount}`), want.map(([date, amount]) => `${date}|${amount}`), `T3·T4 그대로 [${where}] ‘${text.replace(/\n/g, "⏎")}’(${view(reply.added)} — ${reply.first.slice(0, 40)})`), "T3·T4 그대로");
});
// V22.9.168 검토 R1-7: 합계 낱말만 든 메모의 놓친 꼴은 총액 되묻기, 앞말 없는 ‘청구금액’·제 낱말이 붙은 금액 말은 그대로(위 표 설명).
await bothPlaces("R1-7 합계 낱말만 든 메모", [...TOTAL_ONLY_ASK.map((t) => ["ask", t]), ...TOTAL_ONLY_KEEP.map(([t, want]) => ["keep", t, want])], async (fx, { where, room, item: [kind, text, want], saveCalls }) => {
  const label = `R1-7 [${where}] ‘${text.replace(/\n/g, "⏎")}’`;
  const reply = await say(fx, text, { room });
  if (kind === "keep") return check(() => eq(reply.added.map((row) => `${row.date}|${row.amount}`), want, `${label}: 그대로(${view(reply.added)} — ${reply.first.slice(0, 40)})`), label);
  nothingSaved(reply, label);
  check(() => eq(reply.first, TOTAL_HEAD, `${label}: 총액 되묻기(바탕·앞 판은 세 건 저장)`), label);
  NO_FREE(reply.plain, label);
  guardCalls(reply, where, saveCalls, label);
});
// V22.9.168 검토 R1-15: 구분 되묻기 자리의 기록하지 말라는 말·예시는 저장 직전 안전망의 같은 안내가 먼저다(라우터 — DB 호출 0). 그 답의 예문은 같은 상태에서 그대로 보내면 기록이 된다.
await bothPlaces("R1-15 구분 되묻기 자리의 기록하지 말라는 말", NO_RECORD_TYPE_R1, async (fx, { where, room, item: text, reset }) => {
  const label = `R1-15 [${where}] ‘${text}’`;
  const reply = await say(fx, text, { room });
  nothingSaved(reply, label);
  check(() => eq(reply.first, NO_RECORD_HEAD, `${label}: 기록하지 말라는 말 안내(바탕·앞 판은 구분 되묻기)`), label);
  check(() => eq(reply.calls, 0, `${label}: DB 호출 0(구분 되묻기 자리와 같음)`), label);
  check(() => eq(reply.buttons, ["오늘기록→오늘기록", "이번달요약→이번달요약"], `${label}: 둘러보기 단추`), label);
  NO_FREE(reply.plain, label);
  await sameStateExamples(fx, { where, room, text, head: NO_RECORD_HEAD, label, reset, style: "mention", examples: T3_EXAMPLES, rows: T3_EXAMPLE_ROWS });
});
// V22.9.168 검토 R1-18: 구분 되묻기(T1)의 예문도 같은 대화 상태에서 본다(위 T1 표의 검사는 예문을 상태를 되돌린 뒤 따로 만든 글로 보낸다).
await bothPlaces("R1-18 구분 되묻기 예문(같은 상태)", ["환불 처리 중 15000", "환불 아직 못 받았어 15000"], async (fx, { where, room, item: text, reset }) => {
  await sameStateExamples(fx, { where, room, text, head: MIXED_HEAD, label: `R1-18 [${where}] ‘${text}’`, reset, style: "guide", examples: [`지출 ${text}`, `수입 ${text}`], rows: [[`${TODAY}|지출|15000`], [`${TODAY}|수입|15000`]] });
});

// ── V22.9.168 검토(Codex 재검토 — 카톡 안전망·라우터 갈래 K2)의 문장 표 ─────────────────────────────────────────────
//  R2-6  ‘청구 비용·청구비용·청구 가격’ 도 앞말 없는 청구 합계 말이다 — 그 금액이 나머지 기록의 합과 같으면 총액 되묻기(운영·cdb88ef0 은 세 건 16,000원). 기록들의 날짜가 서로 다르면 합이
//        맞아도 합계가 아니다(‘어제 카드 청구금액 8000 오늘 택시 8000’ = 운영처럼 두 건 — cdb88ef0 은 총액 되묻기). 합이 다르면 그대로(세 건).
//  R2-7  다시 낸 말 바로 뒤가 부정·실패·앞날 말이면(‘카드로 결제 안 했어’·‘카드로 결제할 예정’·‘재결제도 실패’·‘현금으로 냈어야 했는데’ …) 다시 낸 말이 아니다 — 결제 안 된 돈 안내
//        (운영·cdb88ef0 은 지출 저장). ‘결제하면서’·‘하자마자’ 뒤는 낸 말 그대로다.
//  R2-8  거래 조각의 금액 유무는 해석기의 금액 자리로 본다(‘2차 재결제 성공’ 은 새 거래가 아니다)·같은 거래에서 실패 말 앞에 현금·계좌이체·송금으로 끝낸 말도 낸 말이다(운영처럼 한 건 —
//        cdb88ef0 은 안내 — 쉼표 없이 ‘결제 실패’ 가 바로 붙어도). 카드로 결제한 말·다른 거래 줄의 말·바로 뒤가 부정인 말은 아니다(그대로 안내 — 위 T3_ASK_R1).
//  R2-9  줄 끝·글 끝의 ‘하고·랑’ 도 거래 조각 구분이다(‘커피 4500원 결제 실패하고⏎빵 5000원’ = 안내 — 운영·cdb88ef0 은 두 건). 금액 없는 줄이 돈을 쓰는 동사 + 사려는 말뿐이면(앞날 기록이
//        든 글은 동사 + 사려는 말·‘쓸 예정’·‘살 예정’ 도) 앞 거래의 끝이다 — 그 거래에 끝난 기록 서술어가 없으면 계획 안내(운영·cdb88ef0 은 저장). 다른 낱말이 든 덧말(‘다음엔 케이크 사려고 해’)·
//        돈을 쓰지 않는 동사(오늘 기록의 ‘먹으려고 해’)·끝난 기록 서술어가 든 거래(‘빵 5000원 샀어⏎사려는데’)는 그대로.
//  R2-10 ‘계획’ 뒤 조사 ‘이’ 가 한글 수의 첫 자리(‘이천만원’·‘이십만원’ — 빈칸 하나 건너도)이면 계획 금액이다 — 계획 안내(운영·cdb88ef0 은 2,000만 원·20만 원 저장).
const R2_BILL_ASK = ["커피 3000원 빵 5000원 청구 비용 8000원", "커피 3000원 빵 5000원 청구비용 8000원", "커피 3000원 빵 5000원 청구 가격 8000원", "커피 3000원\n빵 5000원\n청구 비용 8000원",
  "커피 3000원 빵 5000원 청구 비용 8000원 카드"];
const R2_BILL_KEEP = [["어제 카드 청구금액 8000 오늘 택시 8000", ["2026-12-08|8000", `${TODAY}|8000`]], ["어제 카드 청구 비용 8000 오늘 택시 8000", ["2026-12-08|8000", `${TODAY}|8000`]],
  ["커피 3000 빵 5000 청구 비용 9000", [`${TODAY}|3000`, `${TODAY}|5000`, `${TODAY}|9000`]], ["어제 커피 3000원 오늘 빵 5000원 청구 비용 8000원", ["2026-12-08|3000", `${TODAY}|5000`, `${TODAY}|8000`]], // V22.9.185: 뒤에 적은 날짜가 그 뒤 기록에도 이어진다(앞 판은 셋째가 첫 날짜였다)
  ["관리비 청구 비용 187000", [`${TODAY}|187000`]], ["청구 가격 12000", [`${TODAY}|12000`]]];
const R2_GUARD_ASK = [
  // R2-7
  ["커피 4500원 결제 실패. 카드로 결제 안 했어", UNPAID_HEAD], ["커피 4500원 결제 실패. 카드로 결제할 예정", UNPAID_HEAD], ["커피 4500원 결제 실패. 카드로 결제 안했어", UNPAID_HEAD],
  ["커피 4500원 결제 실패. 카드로 결제 못 했어", UNPAID_HEAD], ["커피 4500원 결제 실패. 다시 결제할게", UNPAID_HEAD], ["커피 4500원 결제 실패. 재결제 예정", UNPAID_HEAD],
  ["커피 4500원 결제 실패. 재결제도 실패", UNPAID_HEAD], ["커피 4500원 결제 실패. 현금으로 결제하려고", UNPAID_HEAD], ["커피 4500원 결제 실패, 다른 카드로 결제할게", UNPAID_HEAD],
  ["커피 4500원 결제 실패, 현금으로 할게", UNPAID_HEAD], ["커피 4500원 결제 실패. 다시 결제해 볼게", UNPAID_HEAD], ["커피 4500원 결제 실패. 다시 결제해야 함", UNPAID_HEAD],
  ["커피 4500원 결제 실패. 현금으로 냈어야 했는데", UNPAID_HEAD], ["커피 4500원 결제 실패. 현금 결제 예정", UNPAID_HEAD], ["커피 4500원 결제 실패, 현금으로 결제하면 할인", UNPAID_HEAD],
  // R2-8(b) 의 아닌 쪽(카드로 결제한 말·부정이 붙은 말)
  ["커피 4500원 카드로 결제했는데 승인 거절", UNPAID_HEAD], ["커피 4500원 현금으로 냈어야 했는데 카드 승인 거절", UNPAID_HEAD], ["커피 4500원 현금 결제 완료 안 됨, 카드 승인 거절", UNPAID_HEAD],
  ["커피 4500원 결제 실패. 이체할게", UNPAID_HEAD], ["커피 4500원 결제 실패. 토스로 보낼게", UNPAID_HEAD], ["커피 4500원 결제 실패. 토스로 안 보냈어", UNPAID_HEAD],
  // R2-9
  ["커피 4500원 결제 실패하고\n빵 5000원", UNPAID_HEAD], ["커피 4500원 결제 실패하고", UNPAID_HEAD], ["빵 5000원 샀어\n내일 커피 4500원\n사려고 해", PLAN_HEAD],
  ["빵 5000원 샀어\n내일 커피 4500원\n사려는데", PLAN_HEAD], ["빵 5000원 샀어\n내일 커피 4500원\n쓸 예정", PLAN_HEAD], ["빵 5000원 샀어\n내일 커피 4500원\n살 예정", PLAN_HEAD],
  ["커피 4500원\n사려고 해", PLAN_HEAD], ["커피 4500원\n결제하려고 해", PLAN_HEAD], ["내일 점심 9000원\n먹으려고 해", PLAN_HEAD],
  // R2-10
  ["여행 계획 이천만원", PLAN_HEAD], ["계획 이십만원", PLAN_HEAD], ["계획 이 천만원", PLAN_HEAD], ["여행 계획: 이천만원", PLAN_HEAD], ["이번 달 계획 이십만원 정도", PLAN_HEAD]];
const R2_GUARD_KEEP = [
  // R2-7 의 그대로(낸 말)
  ["결제 실패 후 재결제 배민 23000원", [[TODAY, 23000]]], ["카드 승인 거절돼서 현금으로 냄 점심 9000원", [[TODAY, 9000]]], ["커피 4500원 결제 실패. 현금으로 결제하면서 포인트 적립", [[TODAY, 4500]]],
  ["커피 4500원 결제 실패. 다시 결제하자마자 승인됨", [[TODAY, 4500]]], ["커피 4500원 결제 실패. 재결제 했어", [[TODAY, 4500]]], ["커피 4500원 결제 실패, 다른 카드로 결제 완료", [[TODAY, 4500]]],
  // R2-8
  ["커피 4500원 결제 실패. 2차 재결제 성공", [[TODAY, 4500]]], ["커피 4500원 현금으로 냄, 카드 승인 거절", [[TODAY, 4500]]], ["커피 4500원 현금으로 냈어, 카드 승인 거절", [[TODAY, 4500]]],
  ["커피 4500원 현금으로 드렸어, 카드 승인 거절", [[TODAY, 4500]]], ["커피 4500원 현금으로 지불했어 카드 승인 거절", [[TODAY, 4500]]], ["커피 4500원 계좌이체 했어, 카드 승인 거절", [[TODAY, 4500]]],
  ["커피 4500원 송금했어, 결제 실패", [[TODAY, 4500]]], ["커피 4500원 현금 결제 완료, 카드 승인 거절", [[TODAY, 4500]]], ["커피 4500원 이체했어, 카드 승인 거절", [[TODAY, 4500]]],
  ["커피 4500원 계좌로 보냈어, 카드 승인 거절", [[TODAY, 4500]]], ["커피 4500원 현금으로 냄 결제 실패", [[TODAY, 4500]]], ["커피 4500원 이체 완료 결제 실패", [[TODAY, 4500]]],
  // R2-8 보강(통합): 실패 뒤 결제수단으로 ‘보냄·보냈’(운영 한 건 — cdb88ef0·K2 는 안내)
  ["커피 4500원 결제 실패. 토스로 보냈어", [[TODAY, 4500]]], ["커피 4500원 결제 실패. 계좌로 보냈어", [[TODAY, 4500]]], ["커피 4500원 결제 실패. 카카오페이로 보냈어", [[TODAY, 4500]]],
  // R2-9 의 그대로
  ["커피 4500원 승인 거절하고\n현금으로 냄", [[TODAY, 4500]]], ["커피 4500원\n다음엔 케이크 사려고 해", [[TODAY, 4500]]], ["빵 5000원 샀어\n커피 4500원\n먹으려고 해", [[TODAY, 5000], [TODAY, 4500]]],
  ["빵 5000원 샀어\n사려는데", [[TODAY, 5000]]], ["커피 4500원 친구랑\n빵 5000원", [[TODAY, 4500], [TODAY, 5000]]], ["점심 9000원 회사 동료랑\n커피 4500원", [[TODAY, 9000], [TODAY, 4500]]],
  // R2-10 의 그대로
  ["여행 계획 이백만원 들었어", [[TODAY, 2000000]]], ["여행 계획 이천만원 썼어", [[TODAY, 20000000]]]];
await bothPlaces("R2-6 청구 합계 말", [...R2_BILL_ASK.map((t) => ["ask", t]), ...R2_BILL_KEEP.map(([t, want]) => ["keep", t, want])], async (fx, { where, room, item: [kind, text, want], saveCalls }) => {
  const label = `R2-6 [${where}] ‘${text.replace(/\n/g, "⏎")}’`;
  const reply = await say(fx, text, { room });
  if (kind === "keep") return check(() => eq(reply.added.map((row) => `${row.date}|${row.amount}`), want, `${label}: 그대로(${view(reply.added)} — ${reply.first.slice(0, 40)})`), label);
  nothingSaved(reply, label);
  check(() => eq(reply.first, TOTAL_HEAD, `${label}: 총액 되묻기(운영·cdb88ef0 은 세 건 저장)`), label);
  NO_FREE(reply.plain, label);
  guardCalls(reply, where, saveCalls, label);
});
await bothPlaces("R2-7~R2-10 안내", R2_GUARD_ASK, async (fx, { where, room, item: [text, head], reset, saveCalls }) => {
  const label = `R2 안내 [${where}] ‘${text.replace(/\n/g, "⏎")}’`;
  const reply = await say(fx, text, { room });
  nothingSaved(reply, label);
  check(() => eq(reply.first, head, `${label}: 안내 첫 줄`), label);
  check(() => eq(reply.buttons, ["오늘기록→오늘기록", "이번달요약→이번달요약"], `${label}: 둘러보기 단추`), label);
  NO_FREE(reply.plain, label);
  guardCalls(reply, where, saveCalls, label);
  await sameStateExamples(fx, { where, room, text, head, label, reset, style: "mention", examples: T3_EXAMPLES, rows: T3_EXAMPLE_ROWS });
});
await bothPlaces("R2-7~R2-10 그대로", R2_GUARD_KEEP, async (fx, { where, room, item: [text, want] }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(reply.added.map((row) => `${row.date}|${row.amount}`), want.map(([date, amount]) => `${date}|${amount}`), `R2 그대로 [${where}] ‘${text.replace(/\n/g, "⏎")}’(${view(reply.added)} — ${reply.first.slice(0, 40)})`), "R2 그대로");
});
// V22.9.168 검토 R2-V2(Codex 재검토): 원래 할인 문장(‘할인가 27000원 총 결제금액 27000원’ — 할인 되묻기)의 DB 호출 총수를 사람·방·분류 표 기억 상태마다 고정한다(같은 셈으로 운영 3134c5c1 에서
// 잰 값과 같다 — Codex 셈 3·7·17·33). 분류 표가 없다는 기억이 없을 때 = 기존 1:1 3 · 기존 방 7 · 새 사람 17 · 새 방(새 사람) 33, 있을 때 = 3 · 6 · 17 · 32(방은 분류 표 읽기 하나가 빠진다).
// 기억은 그 요청 앞에서 직접 정하고 끝나면 되돌린다(뒤 절의 상태를 바꾸지 않는다).
const R2_DISCOUNT_CALLS = { cold: { "기존 1:1": "3|0", "기존 방": "7|1", "새 사람": "17|0", "새 방": "33|1" }, warm: { "기존 1:1": "3|0", "기존 방": "6|0", "새 사람": "17|0", "새 방": "32|0" } };
for (const [state, wants] of Object.entries(R2_DISCOUNT_CALLS)) for (const [who, want] of Object.entries(wants)) {
  await run(`R2-V2 할인 되묻기 DB [${state} ${who}]`, () => scene(async (fx) => {
    const label = `R2-V2 [${state === "cold" ? "분류 표 기억 없음" : "분류 표 기억 있음"} · ${who}]`;
    let room = "", user = BIN;
    if (who === "기존 방") room = await newRoom(fx);
    if (who === "새 사람") user = hex(`r2v2-person-${state}`);
    if (who === "새 방") { room = hex(`r2v2-room-${state}`); user = hex(`r2v2-room-person-${state}`); }
    const previous = globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL;
    resetIsolateState();
    if (state === "cold") delete globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL; else globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL = Date.now() + 3600000;
    try {
      const reply = await say(fx, "할인가 27000원 총 결제금액 27000원", { user, room });
      // V22.9.187: 새 방의 첫 말이면 되묻는 글 앞에 약관 안내가 붙는다(호출 수는 그대로).
      const heads = who === "새 방" ? ["말해가계부를 이용하면 이용약관에 동의한 것으로 봐요.", DISCOUNT_HEAD] : [DISCOUNT_HEAD];
      check(() => eq(`${reply.added.length}|${reply.plain.split("\n").slice(0, heads.length).join("|")}`, `0|${heads.join("|")}`, `${label}: 할인 되묻기 · 저장 없음`), label);
      check(() => eq(`${reply.calls}|${reply.catReads}`, want, `${label}: DB 호출 총수|분류 표 읽기(운영과 같은 값)`), label);
    } finally {
      if (previous === undefined) delete globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL; else globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL = previous;
    }
  }));
}

// ── T5 카카오 ───────────────────────────────────────────────────────────────────────────────────
// V22.9.168 검토 R1-12: 길이는 봇 부르기·명령 머리만 뗀 글을 단추 이름 다듬기(앞 그림 글자 떼기) 전에 String.length(UTF-16 단위)로 잰다 — ‘😀’ + 1,500자(앞 판은 두 건 저장)는 안내,
//   여러 줄 1,500자 글 앞의 ‘기록 ’ 은 한 줄 글처럼 떼어 그대로 두 건(앞 판은 머리까지 세어 안내), 그림 글자 750개 + 9자(UTF-16 1,509)는 안내(받아들인 단위).
// V22.9.168 검토 R1-13: 긴 글은 지표 쓰기를 켠 설정(NLU_METRICS_ENABLED=1)에서도 요청 전체의 DB 호출이 0이다(앞 판은 record_nlu_metric 1회 — 켠 설정의 짧은 글은 부른다는 것도 본다).
//   ‘초대권’ 이 든 1,520자 글도 같다(앞 판은 반복 방지 단계가 먼저 해석했다 — 아래 모듈 검사).
// V22.9.168 검토 R1-19: 걸린 시간은 같은 글 세 번 중 가장 빠른 답에 넉넉한 상한(3초 — 바탕은 2만 자리 소수에서 9초 넘게 썼다)을 둔다(한 번 잰 1.5초 문턱은 기계 부하에 흔들렸다).
const MULTI = (length, first = "커피 4500원") => { const a = first + "\n", b = "빵 3000원"; return a + " ".repeat(length - a.length - b.length) + b; };
const INVITE = (length) => { const a = "초대권 15000원", b = "빵 3000원"; return a + " ".repeat(length - a.length - b.length) + b; };
const TOO_LONG_KINDS = new Set(["spaced1501", "longDecimal", "emoji1501", "emoji750", "invite1520"]);
const TIME_CAP_MS = 3000;
async function fastestOf3(send) {
  let first = null, least = Infinity;
  for (let i = 0; i < 3; i += 1) { const reply = await send(); first ||= reply; least = Math.min(least, reply.ms); }
  return { reply: first, ms: least };
}
async function withPaths(task) {
  const paths = [];
  const restore = intercept(async ({ url }) => { if (url.pathname.startsWith("/rest/v1/")) paths.push(url.pathname); return null; });
  try { return { reply: await task(), paths }; } finally { restore(); }
}
await bothPlaces("T5 긴 글", [["spaced1500", SPACED(1500)], ["spaced1501", SPACED(1501)], ["longDecimal", LONG_DECIMAL], ["midDecimal", MID_DECIMAL], ["lines10", LINES(10)],
  ["lines25", LINES(25, "긴메모".repeat(14))], ["lines26", LINES(26)], ["emoji1501", "😀" + SPACED(1500)], ["head1500", "기록 " + MULTI(1500)], ["emoji750", "커피 4500원 " + "😀".repeat(750)],
  ["invite1520", INVITE(1520)], ["metricsOn", "커피 4500원 기록하지 마"]], async (fx, { where, room, item: [kind, text], saveCalls }) => {
  const label = `T5 [${where}] ${kind}(${text.length}자)`;
  if (kind === "metricsOn") {
    fx.env.NLU_METRICS_ENABLED = "1";
    try {
      const { reply, paths } = await withPaths(() => say(fx, text, { room }));
      check(() => ok(reply.first === NO_RECORD_HEAD && paths.includes("/rest/v1/rpc/record_nlu_metric"), `${label}: 지표 쓰기를 켠 설정의 짧은 글은 record_nlu_metric 을 부른다(아래 긴 글 DB 0 의 대조 — ${JSON.stringify(paths)})`), label);
    } finally { delete fx.env.NLU_METRICS_ENABLED; }
    return;
  }
  const beforeIds = new Set(fx.db.transactions.map((row) => String(row.id)));
  const timed = ["spaced1501", "longDecimal", "midDecimal"].includes(kind) ? await fastestOf3(() => say(fx, text, { room })) : null;
  const reply = timed ? timed.reply : await say(fx, text, { room });
  if (kind === "spaced1500") check(() => eq(reply.added.map((row) => row.amount), [4500, 3000], `${label}: 1,500자는 예전처럼 읽어 두 건`), label);
  if (kind === "head1500") {
    check(() => eq(reply.added.map((row) => row.amount), [4500, 3000], `${label}: 여러 줄 글의 ‘기록 ’ 머리를 떼고 잰 1,500자 — 두 건(앞 판은 머리까지 세어 길이 안내)`), label);
    const memo = fx.db.transactions.find((row) => !beforeIds.has(String(row.id)) && Number(row.amount) === 4500)?.memo;
    check(() => ok(!/기록/.test(String(memo || "")), `${label}: 메모에 머리 ‘기록’ 이 붙지 않는다(${memo})`), label);
  }
  if (TOO_LONG_KINDS.has(kind)) {
    nothingSaved(reply, label);
    check(() => eq(reply.plain, KAKAO_TOO_LONG_TEXT_V229168, `${label}: 나눠 보내 달라는 안내만`), label);
    check(() => eq(reply.calls, 0, `${label}: DB 호출 0`), label);
    if (timed) check(() => ok(timed.ms < TIME_CAP_MS, `${label}: 세 번 중 가장 빠른 답 ${timed.ms.toFixed(0)} ms < ${TIME_CAP_MS} ms(바탕은 2만 자리 소수에서 9초 넘게 썼다)`), label);
    fx.env.NLU_METRICS_ENABLED = "1";
    try {
      const { reply: metered, paths } = await withPaths(() => say(fx, text, { room }));
      nothingSaved(metered, `${label} 지표 켬`);
      check(() => eq(`${metered.calls}|${paths.length}|${metered.plain === KAKAO_TOO_LONG_TEXT_V229168}`, "0|0|true", `${label}: 지표 쓰기를 켜도 요청 전체 DB 호출 0(앞 판은 record_nlu_metric 1회 — ${JSON.stringify(paths)})`), label);
    } finally { delete fx.env.NLU_METRICS_ENABLED; }
  }
  if (kind === "midDecimal") {
    nothingSaved(reply, label);
    check(() => ok(!/1원으로 읽혀/.test(reply.plain), `${label}: 소수 1,400자리 조각은 금액이 아니다(예전 ‘1원으로 읽혀’ 되묻기 아님 — ${reply.first.slice(0, 40)})`), label);
    check(() => ok(timed.ms < TIME_CAP_MS && reply.calls < saveCalls, `${label}: 세 번 중 가장 빠른 답 ${timed.ms.toFixed(0)} ms < ${TIME_CAP_MS} ms · DB 호출 ${reply.calls} < 한 건 저장 ${saveCalls}`), label);
  }
  if (kind === "lines10") check(() => eq(reply.added.map((row) => row.amount), Array.from({ length: 10 }, (_, i) => 1000 + i * 100), `${label}: 열 건 그대로`), label);
  if (kind === "lines25") {
    check(() => ok(text.length > 1300 && text.length <= 1500, `${label}: 1,500자 안의 긴 여러 건 글`), label);
    check(() => eq(reply.added.map((row) => row.amount), Array.from({ length: 25 }, (_, i) => 1000 + i * 100), `${label}: 스물다섯 건 그대로`), label);
  }
  if (kind === "lines26") {
    nothingSaved(reply, label);
    check(() => ok(reply.first.startsWith("한 번에 25건까지 입력할 수 있어요."), `${label}: 26건은 예전처럼 25건 한도 안내(${reply.first.slice(0, 40)})`), label);
  }
});
// V22.9.168 검토 R1-12·R1-13(모듈): 길이 결정 하나(kakaoTooLongV229168 — 봇 부르기·명령 머리를 뗀 글, 여러 줄 글의 머리도)를 라우터·반복 방지·늦은 답·저장 직전 안전망이 같이 쓴다.
// 긴 글은 반복 방지·늦은 답이 해석 전에 돌아온다. 해석에 넘기는 글(stripLeadingCommand)은 예전처럼 여러 줄 글의 머리를 그대로 둔다(‘기록:⏎3일 주유 50000⏎5일 세차 15000’ = 두 건 그대로).
// V22.9.168 검토 R2-V1(Codex 재검토): 이 절도 시계를 KST 2026-12-09 로 고정한다 — 앞 판은 벽시계로 ‘3일 주유’ 의 날을 정해, 2027-01-09 에 돌리면 그 단언이 실패하고 뒤 단언(반복 방지·늦은 답)을
// 건너뛰었다.
await run("R1-12·R1-13 길이 결정(모듈)", () => withClock(TODAY, async () => {
  const G = await import("../src/modules/kakao/request-guards.js");
  const cases = [["😀 + 1,500자", "😀" + SPACED(1500), true], ["😀 + 1,498자(UTF-16 1,500)", "😀" + SPACED(1498), false], ["기록 + 여러 줄 1,500자", "기록 " + MULTI(1500), false],
    ["기록하기: + 여러 줄 1,500자", "기록하기: " + MULTI(1500), false], ["봇 부르기 + 1,500자", "@말해가계부 " + SPACED(1500), false], ["봇 부르기 + 1,501자", "@말해가계부 " + SPACED(1501), true],
    ["기록 + 여러 줄 1,501자", "기록 " + MULTI(1501), true], ["그림 글자 750개 + 9자", "커피 4500원 " + "😀".repeat(750), true], ["초대권 1,520자", INVITE(1520), true]];
  for (const [name, text, want] of cases) eq(G.kakaoTooLongV229168(text), want, `R1-12 길이 결정 ${name}`);
  eq(G.stripLeadingCommand("기록:\n3일 주유 50000\n5일 세차 15000"), "기록:\n3일 주유 50000\n5일 세차 15000", "R1-12 해석에 넘기는 글은 여러 줄 글의 머리를 예전처럼 둔다");
  eq(G.stripLeadingCommand("기록 커피 4500원"), "커피 4500원", "R1-12 한 줄 글 머리 떼기 그대로");
  const parsedRows = (text) => parseMultipleTransactions(G.stripLeadingCommand(text), {}).map((row) => `${row.transaction_date}|${row.amount}`);
  eq(parsedRows("기록:\n3일 주유 50000\n5일 세차 15000"), ["2026-12-03|50000", "2026-12-05|15000"], "R1-12 여러 줄 글 머리 그대로 — 줄마다 제 날짜(바탕과 같음)");
  const failed = "기록 " + MULTI(1500, "커피 4500원 결제 실패");
  const guarded = G.kakaoRecordGuardV229120(failed, parseMultipleTransactions(failed, {}), TODAY);
  eq(guarded?.kind, "unpaid", "R1-12 라우터를 지난 여러 줄 글(‘기록 ’ + 1,500자 안팎)은 안전망도 판정한다(앞 판은 1,503자로 재 건너뜀)");
  eq(G.checkKakaoRepeatGuard("user-r1-13", INVITE(1520), {}, {}), { ok: true, skipped: true, tooLong: true }, "R1-13 반복 방지는 ‘초대권’ 이 든 긴 글을 해석 전에 건너뛴다");
  eq(G.checkKakaoRepeatGuard("user-r1-13", "커피 4500원", {}, {}, { tooLong: true }), { ok: true, skipped: true, tooLong: true }, "R1-13 반복 방지는 공통 입구의 결정을 그대로 쓴다");
  const deferred = await G.kakaoDeferredReply(SPACED(1501), {}).json();
  eq(deferred?.template?.outputs?.[0]?.simpleText?.text, KAKAO_TOO_LONG_TEXT_V229168, "R1-13 늦은 답도 긴 글은 같은 길이 안내(앞 판은 저장 확인을 기다리라고 답했다)");
}));

// ── V22.9.168 검토(Codex 재검토 — 카톡 갈래 K2): 길이 결정을 쓰는 나머지 자리 ─────────────────────────────────────────
// R2-11: 웹 카카오 로그인이 켜진 곳(답 뒤 appUserId 도착 진단을 남기는 곳 — auth/kakao-account-link.js noteKakaoAppUserIdProbe)에서도 1,500자를 넘는 글은 진단을 쓰지 않는다 — 진단 기억이
//   빈 요청의 DB 호출 0(cdb88ef0 은 accountbook_settings 쓰기 1회). 같은 설정의 짧은 글은 진단을 쓴다(대조 — 이 픽스처에서 진단이 켜져 있다는 것).
const KAKAO_LOGIN_ENV = { KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa-rest-api-key", PUBLIC_BASE_URL: BASE, KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback` };
async function withCalls(task) {
  const calls = [];
  const restore = intercept(async ({ url, method }) => { if (url.pathname.startsWith("/rest/v1/")) calls.push(`${method} ${url.pathname.replace("/rest/v1/", "")}`); return null; });
  try { return { reply: await task(), calls }; } finally { restore(); }
}
await bothPlaces("R2-11 답 뒤 appUserId 진단", [["long", SPACED(1501)], ["short", "커피 4500원 기록하지 마"]], async (fx, { where, room, item: [kind, text] }) => {
  const label = `R2-11 [${where}] ${kind}(${text.length}자)`;
  Object.assign(fx.env, KAKAO_LOGIN_ENV);
  try {
    globalThis.__AB_KAKAO_APP_USER_ID_PROBE?.clear?.();
    const { reply, calls } = await withCalls(() => say(fx, text, { room }));
    if (kind === "long") {
      nothingSaved(reply, label);
      check(() => eq(`${reply.plain === KAKAO_TOO_LONG_TEXT_V229168}|${calls.length}`, "true|0", `${label}: 길이 안내 · 답 뒤 진단까지 DB 호출 0(${JSON.stringify(calls)})`), label);
    } else {
      check(() => ok(reply.first === NO_RECORD_HEAD && calls.includes("POST accountbook_settings") && `${reply.added.length}|${reply.changed}|${reply.removed}|${reply.writes}` === "0|0|0|1", `${label}: 같은 설정의 짧은 글은 답 뒤 진단(설정 줄 쓰기 하나)만 쓴다(대조 — ${JSON.stringify(calls)})`), label);
    }
  } finally { for (const key of Object.keys(KAKAO_LOGIN_ENV)) delete fx.env[key]; }
});
// R2-12: 늦은 답도 본 처리와 같은 차례다 — (a) 1,500자를 넘는 ‘본인 … 확인 123456’ 은 길이 안내(cdb88ef0 의 늦은 답은 본인 확인 번호를 확인하고 있다는 답), (b) 구분 되묻기 자리의 기록하지 말라는
//   말(‘환불 아직 15000원 기록하지 마’)은 그 안내(cdb88ef0 의 늦은 답은 같은 내용을 다시 보내 달라는 답). 그 밖의 늦은 답은 그대로다(대조 — 짧은 본인 확인 명령·‘환불 처리 중 15000’·한 건 기록).
//   늦은 답 길은 이 요청의 응답 예산 타이머(skill-handler.js handleKakaoSkillStable 의 Promise.race — 예산 4,700 ms)를 곧바로 끝내 연다. 이 글들은 DB 를 부르지 않아 처리가 늦어질 일이 없다.
//   예산보다 긴 타이머 하나만 바로 부르고(4,000 ms 넘고 4,700 ms 이하 — 이 길의 다른 타이머는 없다) 늦은 답 사건(deferred)이 한 번 남았는지 본다.
async function sayDeferred(fx, text, opts) {
  fx.env.KAKAO_RESPONSE_BUDGET_MS = "4700";
  const realSetTimeout = globalThis.setTimeout;
  const mark = new Set(globalThis.__AB_SKILL_EVENTS || []);
  let forced = 0;
  globalThis.setTimeout = (fn, ms, ...args) => {
    if (!forced && typeof fn === "function" && Number(ms) > 4000 && Number(ms) <= 4700) { forced += 1; fn(...args); return realSetTimeout(() => {}, 0); }
    return realSetTimeout(fn, ms, ...args);
  };
  try {
    const reply = await say(fx, text, opts);
    const deferredEvents = (globalThis.__AB_SKILL_EVENTS || []).filter((event) => !mark.has(event) && event.kind === "deferred").length;
    return { ...reply, forced, deferredEvents };
  } finally { globalThis.setTimeout = realSetTimeout; delete fx.env.KAKAO_RESPONSE_BUDGET_MS; }
}
const REAUTH_LONG = "본인" + " ".repeat(1500) + "확인 123456";
const DEFERRED_RECORD_HEAD = "기록 저장 확인이 조금 늦어지고 있어요";
await bothPlaces("R2-12 늦은 답의 차례", [["reauthLong", REAUTH_LONG], ["noRecord", "환불 아직 15000원 기록하지 마"], ["reauthShort", "본인확인 123456"], ["typeAsk", "환불 처리 중 15000"], ["record", "커피 4500원"]],
  async (fx, { where, room, item: [kind, text] }) => {
    const label = `R2-12 [${where}] ${kind}(${text.length}자)`;
    const reply = await sayDeferred(fx, text, { room });
    check(() => eq(`${reply.forced}|${reply.deferredEvents}`, "1|1", `${label}: 늦은 답 길(예산 타이머 하나 · 늦은 답 사건 하나)`), label);
    if (kind === "reauthLong") {
      check(() => eq(reply.plain, KAKAO_TOO_LONG_TEXT_V229168, `${label}: 길이 안내(본 처리와 같음)`), label);
      check(() => eq(`${reply.calls}|${reply.raw.includes("123456")}`, "0|false", `${label}: DB 호출 0 · 번호가 답에 없다`), label);
    }
    if (kind === "noRecord") {
      nothingSaved(reply, label);
      check(() => eq(reply.first, NO_RECORD_HEAD, `${label}: 기록하지 말라는 말 안내(본 처리와 같음)`), label);
      check(() => eq(reply.buttons, ["오늘기록→오늘기록", "이번달요약→이번달요약"], `${label}: 둘러보기 단추`), label);
    }
    if (kind === "reauthShort") check(() => ok(!reply.raw.includes("123456") && reply.plain !== KAKAO_TOO_LONG_TEXT_V229168 && /본인 확인/.test(reply.plain), `${label}: 짧은 본인 확인 명령의 늦은 답은 그대로(번호 없는 본인 확인 답 — ${reply.first.slice(0, 40)})`), label);
    if (kind === "typeAsk") check(() => ok(reply.first.startsWith("확인이 조금 늦어지고 있어요") && reply.added.length === 0, `${label}: 기록하지 말라는 말이 없는 구분 되묻기 글의 늦은 답은 그대로(${reply.first.slice(0, 40)})`), label);
    if (kind === "record") check(() => ok(reply.plain.includes(DEFERRED_RECORD_HEAD) && reply.added.length === 1, `${label}: 한 건 기록의 늦은 답은 그대로 · 답 뒤에 저장(${reply.first.slice(0, 40)})`), label);
  });
// R2-13(b): 1,500자를 넘는 글은 자연어 의도 찾기를 부르지 않는다 — 받은 요청의 의도는 ‘알 수 없음’(UNKNOWN · 확신 0). 1,500자 글은 예전처럼 찾는다(‘도움말’ = HELP).
const HELP_PADDED = (length) => "도움말" + " ".repeat(length - 4) + "x";
await bothPlaces("R2-13(b) 긴 글의 의도 찾기", [[1500, "HELP"], [1501, "UNKNOWN"]], async (fx, { where, room, item: [length, intent] }) => {
  const label = `R2-13(b) [${where}] ‘도움말’ + ${length}자`;
  const mark = new Set(globalThis.__AB_SKILL_EVENTS || []);
  await say(fx, HELP_PADDED(length), { room });
  const received = (globalThis.__AB_SKILL_EVENTS || []).filter((event) => !mark.has(event) && event.kind === "received").map((event) => (String(event.detail).match(/intent=(\w+); confidence=([\d.]+)/) || []).slice(1).join("|"));
  check(() => eq(received, [intent === "UNKNOWN" ? "UNKNOWN|0" : `${intent}|0.96`], `${label}: 받은 요청의 의도`), label);
});

// ── 웹 저장(서버) ───────────────────────────────────────────────────────────────────────────────
let webDay = 0;
async function webSave(fx, fields) {
  // 저장마다 다른 날(2026-01-02 부터 하루씩)에 넣어 같은 날 같은 기록 막기에 걸리지 않게 한다.
  webDay += 1;
  const day = new Date(Date.UTC(2026, 0, 1) + webDay * 86400000).toISOString().slice(0, 10);
  const before = new Set(fx.db.transactions.map((row) => row.id));
  let calls = 0;
  const restore = intercept(async ({ url }) => { if (url.pathname.startsWith("/rest/v1/")) calls += 1; return null; });
  const started = performance.now();
  let response;
  try {
    response = await post(fx, "/admin/transactions", { household_id: "house-home", month: day.slice(0, 7), transaction_date: day, type: "expense", category: "", payment_method: "",
      return_to: "/app?household_id=house-home&month=2026-11", quick_manual_amount: "0", quick_manual_date: "0", quick_manual_category: "0", quick_manual_payment: "0", quick_manual_memo: "0",
      quick_manual_type: "0", ...fields });
  } finally { restore(); }
  const ms = performance.now() - started;
  const added = fx.db.transactions.filter((row) => !before.has(row.id)).map(rowView);
  return { err: new URL(response.location || "/", BASE).searchParams.get("err") || "", saved: added.map((row) => `${row.type}|${row.category}|${row.amount}`), calls, ms };
}
await run("웹 저장", () => withClock(TODAY, () => fixture(async (fx) => {
  resetIsolateState();
  const reference = await webSave(fx, { raw_text: "점심 12000원", amount: "12000", memo: "점심" });
  check(() => eq(reference.saved, ["지출|외식|12000"], "웹 저장 기준 한 건"), "웹 저장");
  for (const text of T1_ASK) {
    const blocked = await webSave(fx, { raw_text: text, amount: "15000", memo: text.replace(/\s*15000$/, ""), type: "income" });
    check(() => eq([blocked.err, blocked.saved.length], ["refund_type_required", 0], `T1 웹 저장 ‘${text}’: 구분을 손으로 고르지 않았으면 저장하지 않는다`), "T1 웹 저장");
    check(() => ok(blocked.calls < reference.calls, `T1 웹 저장 ‘${text}’: DB 호출 ${blocked.calls} < 저장 ${reference.calls}`), "T1 웹 저장");
  }
  for (const [type, word] of [["income", "수입"], ["expense", "지출"]]) {
    const manual = await webSave(fx, { raw_text: "환불 처리 중 15000", amount: "15000", memo: "환불 처리 중", type, quick_manual_type: "1" });
    check(() => eq(manual.saved.map((row) => row.split("|")[0]), [word], `T1 웹 저장: 구분(${word})을 손으로 고르면 저장한다`), "T1 웹 저장");
  }
  for (const [text, want] of T1_KEEP) {
    const kept = await webSave(fx, { raw_text: text, amount: want.split("|").at(-1), memo: text.replace(/\s*\d+$/, ""), type: want.startsWith("수입") ? "income" : "expense" });
    check(() => eq([kept.err, kept.saved.map((row) => row.split("|")[0])], ["", [want.split("|")[0]]], `T1 웹 저장 그대로 ‘${text}’`), "T1 웹 저장");
  }
  check(() => ok(/아직 진행 중인지/.test(formatMessage("refund_type_required")), "T1 웹 저장 막음의 안내 글(V22.9.185 의 새 글)"), "T1 웹 저장");
  // V22.9.168 검토 R1-3·R1-4: 서버 웹 저장도 같은 판정(구분을 손으로 고르지 않으면 막음 / 그대로인 글은 그 구분으로 저장).
  for (const [text, amount] of R1_TYPE_ASK) {
    const blocked = await webSave(fx, { raw_text: text, amount: String(amount), memo: "환불", type: "income" });
    check(() => eq([blocked.err, blocked.saved.length], ["refund_type_required", 0], `R1-3·4 웹 저장 ‘${text}’: 구분을 손으로 고르지 않았으면 저장하지 않는다`), "R1 웹 저장");
    check(() => ok(blocked.calls < reference.calls, `R1-3·4 웹 저장 ‘${text}’: DB 호출 ${blocked.calls} < 저장 ${reference.calls}`), "R1 웹 저장");
  }
  for (const [text, want] of R1_TYPE_KEEP) {
    const [kind, , amount] = want.split("|");
    // 글의 ‘오늘’ 은 날짜를 고른 것으로 둔다(webSave 는 저장마다 다른 날에 넣는다 — 같은 날 같은 기록 막기에 걸리지 않게).
    const kept = await webSave(fx, { raw_text: text, amount, memo: "환불", type: kind === "수입" ? "income" : "expense", quick_manual_date: "1" });
    check(() => eq([kept.err, kept.saved.map((row) => row.split("|")[0])], ["", [kind]], `R1-3·5 웹 저장 그대로 ‘${text}’`), "R1 웹 저장");
  }
  // V22.9.168 검토 R2-3·R2-4: 서버 웹 저장도 같은 판정. 운영 화면(v229167 — 배포 전에 열어 둔 화면)이 수입이나 지출을 미리 골라 보내도 구분을 손으로 고르지 않았으면 막는다.
  for (const [text, amount] of R2_TYPE_ASK) {
    const blocked = await webSave(fx, { raw_text: text, amount: String(amount), memo: "환불", type: "income" });
    check(() => eq([blocked.err, blocked.saved.length], ["refund_type_required", 0], `R2-3·4 웹 저장 ‘${text}’: 구분을 손으로 고르지 않았으면 저장하지 않는다`), "R2 웹 저장");
    check(() => ok(blocked.calls < reference.calls, `R2-3·4 웹 저장 ‘${text}’: DB 호출 ${blocked.calls} < 저장 ${reference.calls}`), "R2 웹 저장");
  }
  for (const [text, want] of R2_TYPE_KEEP) {
    const [kind, , amount] = want.split("|");
    const kept = await webSave(fx, { raw_text: text, amount, memo: "환불", type: kind === "수입" ? "income" : "expense", quick_manual_date: "1" });
    check(() => eq([kept.err, kept.saved.map((row) => row.split("|")[0])], ["", [kind]], `R2-3·4 웹 저장 그대로 ‘${text}’`), "R2 웹 저장");
  }
  // V22.9.168 검토 R2-2: 운영 화면은 ‘정가 28000원, 할인가 25,000.00000원’ 에 금액 칸 28000 을 채워 보낸다(아래 ‘R2-2 옛 화면’) — 서버는 글에 금액이 없다고 막는다(금액을 손으로
  // 고친 요청은 저장). 새 화면은 금액 칸을 채우지 않는다(아래 ‘자산·웹 빠른 입력’).
  for (const text of R2_DECIMAL_NONE) {
    const blocked = await webSave(fx, { raw_text: text, amount: "28000", memo: "정가" });
    check(() => eq([blocked.err, blocked.saved.length], ["amount_required", 0], `R2-2 웹 저장 ‘${text}’ 자동 금액: 금액 없음 막음`), "R2-2 웹 저장");
  }
  const manualDecimal = await webSave(fx, { raw_text: R2_DECIMAL_NONE[0], amount: "25000", memo: "할인가", quick_manual_amount: "1" });
  check(() => eq(manualDecimal.saved.map((row) => `${row.split("|")[0]}|${row.split("|").at(-1)}`), ["지출|25000"], "R2-2 웹 저장: 금액을 손으로 고치면 저장"), "R2-2 웹 저장");
  // V22.9.168 검토 R1-6: 화면이 금액 칸에 자동으로 채운 7(아래 ‘R1-6 옛·새 화면’ 이 두 화면의 실제 값을 다시 보낸다)은 서버가 한 자리 금액으로 막는다(바탕 그대로).
  // 금액을 손으로 고친 요청(quick_manual_amount=1)은 저장한다.
  for (const text of ["할인_20% 커피 7", "_20% 커피 7", "커피 7"]) {
    const blocked = await webSave(fx, { raw_text: text, amount: "7", memo: "커피" });
    check(() => eq([blocked.err, blocked.saved.length], ["amount_unit_required", 0], `R1-6 웹 저장 ‘${text}’ 자동 금액 7: 한 자리 금액 막음`), "R1-6 웹 저장");
  }
  const manualSeven = await webSave(fx, { raw_text: "할인_20% 커피 7", amount: "7", memo: "커피", quick_manual_amount: "1" });
  check(() => eq(manualSeven.saved.map((row) => row.split("|").at(-1)), ["7"], "R1-6 웹 저장: 금액을 손으로 고치면 저장"), "R1-6 웹 저장");
  // T5: 긴 숫자 줄 글은 금액이 없어 저장하지 않고 바로 끝난다(예전 1.4초 — 쉼표 꼴 검사·금액 판정이 숫자 자리마다 줄 끝까지 다시 읽었다).
  // V22.9.168 검토 R1-19: 시간은 같은 막음 길의 짧은 글(‘커피 1.00000원’ — 금액 없음 막음) 저장 시간(다섯 번 중 가장 빠른 값)에 견준다(예전 문턱 800 ms 는 기계 부하에 흔들렸다).
  // 이 판의 비율은 3~4, 바탕은 1,000 안팎이다 — 문턱은 넉넉히 60배(짧은 글이 아주 빠르면 150 ms 까지는 둔다).
  let shortest = Infinity;
  for (let i = 0; i < 5; i += 1) shortest = Math.min(shortest, (await webSave(fx, { raw_text: "커피 1.00000원", amount: "", memo: "커피" })).ms);
  let fastest = Infinity, last = null;
  for (let i = 0; i < 3; i += 1) { last = await webSave(fx, { raw_text: LONG_DECIMAL, amount: "", memo: "커피" }); fastest = Math.min(fastest, last.ms); }
  check(() => eq([last.err, last.saved.length], ["amount_required", 0], "T5 웹 저장 ‘커피 1.’ + 0 × 2만: 금액 없음 막음"), "T5 웹 저장");
  check(() => ok(fastest < Math.max(60 * shortest, 150), `T5 웹 저장 ‘커피 1.’ + 0 × 2만: 세 번 중 가장 빠른 ${fastest.toFixed(1)} ms < 짧은 글 ${shortest.toFixed(1)} ms × 60(최소 150 ms — 바탕 비율 1,000 안팎)`), "T5 웹 저장");
  const decimal = await webSave(fx, { raw_text: "커피 1.00000원", amount: "", memo: "커피" });
  check(() => eq([decimal.err, decimal.saved.length], ["amount_required", 0], "T5 웹 저장 ‘커피 1.00000원’: 소수 다섯째 자리 조각은 금액이 아니다"), "T5 웹 저장");
  resetIsolateState();
})));

// ── 1년 캐시 자산·웹 빠른 입력(홈 셸·홈 스크립트 자산의 잇는 줄 그대로 — 가짜 브라우저) ─────────────────────────────────
const assetText = async (path) => {
  const response = await app.fetch(new Request(`${BASE}${path}`), {}, ctx);
  return { status: response.status, etag: response.headers.get("etag") || "", cache: response.headers.get("cache-control") || "", text: await response.text() };
};
const moduleText = (path) => readFileSync(new URL(`../src/modules/${path}`, import.meta.url), "utf8");
const literalOf = (source, name) => { const head = `const ${name} = `, start = source.indexOf(head); if (start < 0) throw new Error(`${name} 없음`); return JSON.parse(source.slice(start + head.length, source.indexOf(";", start))); };
const fromAsset = (source, name) => {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`자산에 ${name} 이 없다`);
  const node = parseExpressionAt(source, start, { ecmaVersion: "latest" });
  return source.slice(node.start, node.end);
};
const WEB_FNS = ["parseKoreanAmount", "abNorm", "detectQuickType", "detectQuickPayment", "inferQuickCategory", "stripQuickMemo", "quickInputDate", "incomeNounEndV229166", "quickLoanInterestIncome",
  "foreignCurrencyAmountIn", "quickAmountFieldState", "normalizeInputText", "foldInputWidth", "joinSpacedKoreanAmount", "inputPaymentPatterns", "parseMobileAmountText", "moneyTokenSpans",
  "transactionTypeFromText", "detectInputPayment", "cleanInputMemo", "inferInputCategory", "quickAmountCount", "explicitDateIntent", "cancelEndAskV229167"];
const WEB_WIRING = "{amount:parseKoreanAmount,date:quickInputDate,type:detectQuickType,payment:detectQuickPayment,category:inferQuickCategory,memo:stripQuickMemo,sync:abQuickSyncMore}";
const WEB_REFUND = "돌려받은 돈인지, 내가 돌려준 돈인지, 아직 진행 중인지 몰라 수입·지출을 정하지 못했어요. 수입 또는 지출을 직접 선택한 뒤 저장해 주세요.";
await run("자산·웹 빠른 입력", async () => {
  const BUDGET = literalOf(moduleText("client/lucian-d-budget.js"), "BUDGET_PREVIEW_JS_PATH");
  check(() => eq([MOBILE_HOME_SHELL_JS_ASSET_PATH, MOBILE_HOME_JS_ASSET_PATH, BUDGET, AB_CATEGORY_RULES_ASSET_PATH],
    ["/assets/mobile-home-shell-v229187.js", "/assets/mobile-home-v229187.js", "/assets/accountbook-budget-preview-v229187.js", "/assets/ab-category-rules-v229167.js"],
    "자산 주소: 홈 셸·홈 스크립트는 V22.9.181·185·186, 예산 저장 띠는 V22.9.185 에서 다시 올렸고(날짜·금액 읽기), 분류 규칙 자산은 그대로"), "자산");
  const fresh = {};
  for (const path of [MOBILE_HOME_SHELL_JS_ASSET_PATH, MOBILE_HOME_JS_ASSET_PATH, BUDGET]) {
    fresh[path] = await assetText(path);
    check(() => eq([fresh[path].status, fresh[path].cache, fresh[path].etag], [200, "public, max-age=31536000, immutable", `"${path.slice(8).replace(/\.js$/, "-js")}"`], `자산 새 주소 ${path}`), "자산");
    check(() => ok(fresh[path].text.includes(moneyTokenSpans.toString()), `자산 ${path}: 공용 금액 판정이 서버와 같은 글 그대로`), "자산");
  }
  for (const path of [MOBILE_HOME_SHELL_JS_ASSET_PATH, MOBILE_HOME_JS_ASSET_PATH]) check(() => ok(fresh[path].text.includes(transactionTypeFromText.toString()), `자산 ${path}: 구분 판정이 서버와 같은 글 그대로`), "자산");
  // 옛 주소 셋(운영 V22.9.167)은 운영 바이트 그대로 계속 내려간다 — 이 판의 판정 글은 없다.
  for (const [path, bytes, hash] of [["/assets/mobile-home-shell-v229167.js", 150697, "e73440ea40dcfe8c36698df826c3b55b1f845d66d73c43baefc05753a1dfeab3"],
    ["/assets/mobile-home-v229167.js", 135275, "468cf79540f78b81eb931cc67ff7fa85425eba8f6aec4a7ec0b108264d639da2"],
    ["/assets/accountbook-budget-preview-v229167.js", 38452, "66055901907892bba4b104fb15a591155590313613ae716ca692a895617c6f5b"],
    ["/assets/ab-category-rules-v229167.js", 12964, "c1d2cd14fd2d3f22744740a1d1c269ea09e6c9ed186f6dfe302394320740ab63"]]) {
    const old = await assetText(path);
    check(() => eq([old.status, Buffer.byteLength(old.text), sha(old.text), old.cache], [200, bytes, hash, "public, max-age=31536000, immutable"], `자산 옛 주소 ${path} 는 운영 바이트 그대로`), "자산");
    if (!path.includes("ab-category-rules")) check(() => ok(!old.text.includes(moneyTokenSpans.toString()), `자산 옛 주소 ${path} 에는 이 판의 금액 판정 글이 없다`), "자산");
  }
  const shell = fresh[MOBILE_HOME_SHELL_JS_ASSET_PATH].text, script = fresh[MOBILE_HOME_JS_ASSET_PATH].text;
  const exprAfter = (source, marker) => {
    const start = source.indexOf(marker);
    if (start < 0) throw new Error(`자산에 ${marker} 이 없다`);
    const node = parseExpressionAt(source, start + marker.length, { ecmaVersion: "latest" });
    return { node, text: source.slice(node.start, node.end) };
  };
  const prelude = `var window=globalThis;window.addEventListener=function(){};window.removeEventListener=function(){};window.AB_CATEGORY_RULES=${exprAfter(shell, "window.AB_CATEGORY_RULES=").text};`
    + `window.AB_TYPE_HINTS=${exprAfter(shell, "window.AB_TYPE_HINTS=").text};var quickRules=(window.AB_CATEGORY_RULES||[]);function abQuickSyncMore(){}`;
  for (const [label, source] of [["홈 셸", shell], ["홈 스크립트", script]]) {
    const top = new Set(parse(source, { ecmaVersion: "latest" }).body.filter((node) => node.type === "FunctionDeclaration").map((node) => node.id.name));
    check(() => eq(["transactionTypeFromText", "moneyTokenSpans"].filter((name) => !top.has(name)), [], `자산 ${label}: 판정 함수가 맨 위 선언이다`), "웹 빠른 입력");
    const wiring = exprAfter(source, "var abSmartState = ");
    check(() => eq(source.slice(wiring.node.arguments[0].start, wiring.node.arguments[0].end), WEB_WIRING, `자산 ${label}: 조종 코드에 잇는 함수들`), "웹 빠른 입력");
    const functions = WEB_FNS.map((name) => fromAsset(source, name)).join("\n");
    const quickPage = () => {
      const browser = createInputBrowser({ now: Date.parse("2026-12-09T10:03:00+09:00") });
      const submit = browser.element("button", { class: "quickSubmit", type: "submit" }, browser.form);
      browser.run(prelude);
      browser.run(functions);
      browser.run(`var abSmartState = ${wiring.text};`);
      const f = browser.fields;
      return {
        submit,
        type(text) { browser.smart.value = text; browser.run("abSmartState.apply(false)"); },
        block: () => f.after.getAttribute?.("data-ab-quick-block") ?? f.after.attributes?.["data-ab-quick-block"] ?? "",
        after: () => String(f.after.textContent || ""),
        state: () => ({ type: f.income.checked ? "수입" : "지출", amount: String(f.amountInput.value).replace(/,/g, "") }),
        submits: () => browser.fire(browser.form, "submit"),
        choose(kind) { f.income.checked = kind === "income"; f.expense.checked = kind !== "income"; browser.fire(kind === "income" ? f.income : f.expense, "change"); },
      };
    };
    for (const text of T1_ASK) {
      const p = quickPage();
      p.type(text);
      check(() => eq([p.block(), p.after(), p.submits()], ["type", WEB_REFUND, false], `${label} 웹 ‘${text}’ 은 구분을 직접 고르게 하고 저장을 막는다`), "웹 빠른 입력");
    }
    for (const [text, want] of T1_KEEP) {
      const p = quickPage();
      p.type(text);
      const [kind, , amount] = want.split("|");
      check(() => eq([p.block() === "type", p.state().type, p.state().amount], [false, kind, amount], `${label} 웹 ‘${text}’ 은 구분을 묻지 않고 카카오와 같은 구분·금액이다`), "웹 빠른 입력");
    }
    for (const [text, kind] of [["환불 처리 중 15000", "income"], ["환불 취소 15000", "expense"]]) {
      const p = quickPage();
      p.type(text);
      p.choose(kind);
      check(() => eq([p.block(), p.submit.disabled, p.submits()], ["", false, true], `${label} 웹 ‘${text}’ 은 구분(${kind})을 직접 고르면 저장할 수 있다`), "웹 빠른 입력");
    }
    const decimal = quickPage();
    decimal.type("커피 1.00000원");
    check(() => eq(decimal.state().amount, "", `${label} 웹 ‘커피 1.00000원’ 은 금액 칸을 채우지 않는다(카카오와 같은 해석기)`), "웹 빠른 입력");
    // V22.9.168 검토 R1-3·R1-4: 화면 빠른 입력도 같은 판정(구분 막음 / 그대로인 글은 카카오와 같은 구분·금액).
    for (const [text] of R1_TYPE_ASK) {
      const p = quickPage();
      p.type(text);
      check(() => eq([p.block(), p.after(), p.submits()], ["type", WEB_REFUND, false], `R1-3·4 ${label} 웹 ‘${text}’ 은 구분을 직접 고르게 하고 저장을 막는다`), "웹 빠른 입력");
    }
    for (const [text, want] of R1_TYPE_KEEP) {
      const p = quickPage();
      p.type(text);
      const [kind, , amount] = want.split("|");
      check(() => eq([p.block() === "type", p.state().type, p.state().amount], [false, kind, amount], `R1-3·5 ${label} 웹 ‘${text}’ 그대로 — 카카오와 같은 구분·금액`), "웹 빠른 입력");
    }
    // V22.9.168 검토 R2-3·R2-4: 화면 빠른 입력도 같은 판정. R2-2: 쉼표 자릿수 금액 + 소수 다섯째 자리 이상이 든 글은 금액 칸을 채우지 않는다(카카오와 같은 금액 없음).
    for (const [text] of R2_TYPE_ASK) {
      const p = quickPage();
      p.type(text);
      check(() => eq([p.block(), p.after(), p.submits()], ["type", WEB_REFUND, false], `R2-3·4 ${label} 웹 ‘${text}’ 은 구분을 직접 고르게 하고 저장을 막는다`), "웹 빠른 입력");
    }
    for (const [text, want] of R2_TYPE_KEEP) {
      const p = quickPage();
      p.type(text);
      const [kind, , amount] = want.split("|");
      check(() => eq([p.block() === "type", p.state().type, p.state().amount], [false, kind, amount], `R2-3·4 ${label} 웹 ‘${text}’ 그대로 — 카카오와 같은 구분·금액`), "웹 빠른 입력");
    }
    for (const text of R2_DECIMAL_NONE) {
      const p = quickPage();
      p.type(text);
      check(() => eq(p.state().amount, "", `R2-2 ${label} 웹 ‘${text}’ 은 금액 칸을 채우지 않는다`), "웹 빠른 입력");
    }
    // V22.9.168 검토 R1-6: ‘할인_20% 커피 7’ 은 바탕처럼 금액 칸에 7 을 채운다 — 서버가 한 자리 금액으로 막는다(위 ‘R1-6 웹 저장’).
    for (const text of ["할인_20% 커피 7", "_20% 커피 7"]) {
      const p = quickPage();
      p.type(text);
      check(() => eq(p.state().amount, "7", `R1-6 ${label} 웹 ‘${text}’: 금액 칸 7(서버의 한 자리 금액 막음으로 간다)`), "웹 빠른 입력");
    }
  }
  // V22.9.168 검토 R1-6·R1-3·R1-4: 옛 화면(배포 전에 열어 둔 v229167 홈 셸·홈 스크립트)도 ‘할인_20% 커피 7’ 에 금액 칸 7 을, ‘환불 불가 30000 카드’ 에 지출을 채워 그대로 보낸다
  // — 서버 웹 저장이 두 요청을 막는다(위 ‘R1-6 웹 저장’·‘R1-3·4 웹 저장’ — 금액·구분을 손으로 고르지 않은 요청).
  const oldShell = (await assetText("/assets/mobile-home-shell-v229167.js")).text;
  const oldPrelude = `var window=globalThis;window.addEventListener=function(){};window.removeEventListener=function(){};window.AB_CATEGORY_RULES=${exprAfter(oldShell, "window.AB_CATEGORY_RULES=").text};`
    + `window.AB_TYPE_HINTS=${exprAfter(oldShell, "window.AB_TYPE_HINTS=").text};var quickRules=(window.AB_CATEGORY_RULES||[]);function abQuickSyncMore(){}`;
  for (const [label, path] of [["옛 홈 셸", "/assets/mobile-home-shell-v229167.js"], ["옛 홈 스크립트", "/assets/mobile-home-v229167.js"]]) {
    const source = path.includes("shell") ? oldShell : (await assetText(path)).text;
    const functions = WEB_FNS.map((name) => fromAsset(source, name)).join("\n"), wiring = exprAfter(source, "var abSmartState = ").text;
    // V22.9.168 검토 R2-2·R2-3: 옛 화면은 ‘정가 28000원, 할인가 25,000.00000원’ 에 금액 28000, ‘환불 신청했는데 포인트를 받았어 3000’ 에 수입을 채워 보낸다 — 서버가 막는다
    // (위 ‘R2-2 웹 저장’·‘R2-3·4 웹 저장’).
    for (const [text, want] of [["할인_20% 커피 7", ["7", "지출", true]], ["환불 불가 30000 카드", ["30000", "지출", true]], ["정가 28000원, 할인가 25,000.00000원", ["28000", "지출", true]],
      ["환불 신청했는데 포인트를 받았어 3000", ["3000", "수입", true]]]) {
      const browser = createInputBrowser({ now: Date.parse("2026-12-09T10:03:00+09:00") });
      browser.element("button", { class: "quickSubmit", type: "submit" }, browser.form);
      browser.run(oldPrelude);
      browser.run(functions);
      browser.run(`var abSmartState = ${wiring};`);
      browser.smart.value = text;
      browser.run("abSmartState.apply(false)");
      const f = browser.fields;
      check(() => eq([String(f.amountInput.value).replace(/,/g, ""), f.income.checked ? "수입" : "지출", browser.fire(browser.form, "submit")], want,
        `R1-6·R1-3 ${label} ‘${text}’: 옛 화면은 금액 ${want[0]}·${want[1]} 을 채워 보낸다(서버가 막는다)`), "웹 빠른 입력");
    }
  }
});

// ── V22.9.168 검토 R1-5(b) 가져오기(자연어 줄·제목 있는 표) ─────────────────────────────────────────────────────
// 구분 칸이 없는 행을 공용 판정이 정하지 못하면(카카오가 구분 되묻기를 하는 글 — ‘환불’ 의 부정·대기, 수입·지출 말이 함께 든 글) 그 행에 확인 필요(_import_needs_confirmation)를 세우고
// 경고 한 줄을 단다 — 미리보기에서 기본 선택이 아니다(이미 있는 칸, 새 화면 없음). 행의 구분은 자동 구분 그대로다. 구분 칸이 있는 행과 그대로인 글은 예전처럼 기본 선택이다.
await run("R1-5 가져오기", async () => {
  const IMPORT_ASK = [["환불 아직 15000", "환불 아직", 15000], ["환불 처리 중 15000", "환불 처리 중", 15000], ["미환불 15000", "미환불", 15000], ["환불 불가 15000", "환불 불가", 15000],
    ["환불 아직 못 받았어 15000원 카드", "환불 아직 못 받았어 카드", 15000], ["월급 받아서 카드값 냈어 50만원", "월급 받아서 카드값 냈어", 500000]];
  const IMPORT_KEEP = [["미환불 수수료 5000원", "미환불 수수료", 5000, "expense"], ["환불 완료 15000", "환불 완료", 15000, "income"], ["환불 15000", "환불", 15000, "income"],
    ["커피 4500원", "커피", 4500, "expense"], ["환불 불가 상품 30000", "환불 불가 상품", 30000, "expense"], ["중고 판매 30000", "중고 판매", 30000, "income"]];
  const rowsOf = (text) => parseFlexibleImportRecords(text, "house-x", "user-x", { importYear: 2026, source: "my_import" }).rows;
  const shapes = (line, memo, amount) => [["자연어", `2026-12-01 ${line}`], ["표", `날짜,내용,금액\n2026-12-01,${memo},${amount}`]];
  for (const [line, memo, amount] of IMPORT_ASK) for (const [shape, text] of shapes(line, memo, amount)) {
    const rows = rowsOf(text);
    check(() => eq(rows.map((row) => [row.amount, row._import_needs_confirmation, (row._import_warnings || []).some((w) => /수입인지 지출인지 정할 수 없어/.test(w))]), [[amount, true, true]],
      `R1-5 가져오기 ${shape} ‘${line}’: 확인 필요 + 경고 한 줄(기본 선택 아님)`), "R1-5 가져오기");
  }
  for (const [line, memo, amount, type] of IMPORT_KEEP) for (const [shape, text] of shapes(line, memo, amount)) {
    const rows = rowsOf(text);
    check(() => eq(rows.map((row) => [row.type, row.amount, row._import_needs_confirmation]), [[type, amount, false]], `R1-5 가져오기 ${shape} ‘${line}’ 그대로(기본 선택)`), "R1-5 가져오기");
  }
  const typed = rowsOf(["날짜,구분,내용,금액", "2026-12-01,지출,환불 아직,15000", "2026-12-01,수입,환불 아직,15000", "2026-12-01,,환불 아직,15000"].join("\n"));
  check(() => eq(typed.map((row) => [row.type, row._import_needs_confirmation]), [["expense", false], ["income", false], ["income", true]], "R1-5 가져오기: 구분 칸이 있으면 그 구분 그대로(기본 선택), 빈 칸만 확인 필요"), "R1-5 가져오기");
});

// ── V22.9.168 검토 R2-5 관리자 가져오기(/admin/import/json — 확인 없이 바로 저장하는 길) ──────────────────────────────────────
// 구분 확인 행(위 R1-5 의 경고를 단 행 — 미리보기에서 기본 선택하지 않는 행)은 관리자 길에서도 저장하지 않고 보류 행(reason_code "type_ask")·까닭으로 돌려준다. 운영(V22.9.167)과
// 재검토 때의 cdb88ef0 은 구분 칸 없는 ‘2026-12-09,환불 아직,15000’ 을 수입 15,000원으로 바로 저장했다(경고 없음). 글은 이미 있는 글(그 경고)을 쓴다. 맞는 행은 예전처럼 저장하고
// 행 id 도 예전 그대로다(아래 id 는 운영 코드 e7f4372f 로 같은 파일을 보내 얻었다 — 보류 행을 빼고 차례를 매기면 바뀐다). 방향이 다른 행(D1)만인 파일의 글·까닭 묶음은 예전 그대로다.
await run("R2-5 관리자 가져오기", () => withClock("2026-12-10", () => fixture(async (fx) => {
  const { page } = await import("./lib-audit-v22934.mjs");
  const { default: vm } = await import("node:vm");
  fx.env.ADMIN_PASSWORD = "v168-r25-admin-pass";
  fx.env.ADMIN_SESSION_SECRET = "v168-r25-admin-secret";
  const login = await post(fx, "/login", { password: "v168-r25-admin-pass", return_to: "/ops-monitor" }, { cookie: "" });
  const admin = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  if (!admin) throw new Error("R2-5 관리자 로그인 실패");
  const send = async (lines) => {
    const before = fx.db.transactions.length;
    const response = await app.fetch(new Request(`${BASE}/admin/import/json`, { method: "POST", headers: { cookie: admin, "content-type": "application/json", accept: "application/json", origin: BASE, "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ household_id: "house-home", user_id: "user-bin", raw_text: lines.join("\n") }) }), fx.env, ctx);
    return { status: response.status, body: await response.json(), added: fx.db.transactions.slice(before).map((row) => `${row.type}|${row.amount}|${row.id}`) };
  };
  const tab = await page(fx, "/?legacy=1&tab=import&household_id=house-home", { cookie: admin });
  const script = [...tab.html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((code) => code.includes("function uploadImportRows")) || "";
  if (!script) throw new Error(`R2-5 관리 화면 파일 탭에 업로드 스크립트가 없다 (${tab.status})`);
  // 업로드 화면 글(관리 화면 파일 탭 스크립트를 그대로 돌린다 — 서버 답을 넘겨준다).
  const screen = async (reply, httpStatus) => {
    const elements = new Map();
    const element = (id) => ({ id, value: id === "importText" ? "x" : id === "importUserId" ? "user-bin" : "", innerHTML: "", textContent: "", className: "", style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, removeAttribute() {} });
    const context = { console: { log() {}, error() {}, warn() {} }, TextDecoder, setTimeout, clearTimeout, JSON,
      document: { getElementById: (id) => (tab.html.includes(`id="${id}"`) ? (elements.get(id) || elements.set(id, element(id)).get(id)) : null), querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
      fetch: async () => ({ ok: httpStatus < 400, status: httpStatus, text: async () => JSON.stringify(reply) }) };
    context.window = context;
    vm.createContext(context);
    vm.runInContext(script, context);
    await vm.runInContext("uploadImportRows()", context);
    return elements.get("importStatus")?.textContent || "";
  };
  const ASK = "내용만으로는 수입인지 지출인지 정할 수 없어 확인이 필요합니다";
  const askRow = (n) => ({ row_number: n, reason_code: "type_ask", message: `${n}행: ${ASK}. 구분을 확인한 뒤 저장하세요.` });
  const TAIL = "보류된 행만 고쳐서 따로 올려 주세요. 파일 전체를 다시 올리면 이미 저장한 행이 다시 들어갈 수 있어요.";
  const D1_WHY = "구분 칸과 금액 칸의 수입·지출 방향이 달라요.";
  const refused = (groups) => `저장할 수 있는 행이 없어 아무것도 저장하지 않았습니다. 까닭별 행: ${groups}. 행을 고친 뒤 다시 올려 주세요.`;
  const label = "R2-5 관리자 가져오기";
  // (1) 구분 확인 행 하나뿐 — 저장 0(400), 까닭별 행에 구분 확인
  const one = await send(["2026-12-09,환불 아직,15000"]);
  check(() => eq([one.status, one.body.ok, one.body.error, one.body.held, one.added.length], [400, false, "import_rows_need_review", 1, 0], `${label} 한 줄: 저장 0·보류 1 (${JSON.stringify(one.body).slice(0, 200)})`), label);
  check(() => eq(one.body.held_rows, [askRow(1)], `${label} 한 줄: 보류 행 글`), label);
  check(() => eq(one.body.reasons, [{ reason_code: "type_ask", reason: ASK, rows: [1] }], `${label} 한 줄: 까닭별 행`), label);
  check(() => eq(one.body.message, refused(`${ASK} 1행(1행)`), `${label} 한 줄: 안내 글`), label);
  { const shown = await screen(one.body, one.status); check(() => eq(shown, `업로드 실패: ${one.body.message}`, `${label} 한 줄: 업로드 화면 글`), label); }
  // (2) 구분 확인 행 + 맞는 행 — 맞는 행만 저장(행 id 운영 그대로), 화면 글의 까닭은 구분 확인
  const mixed = await send(["2026-12-09,환불 아직,15000", "2026-12-09,커피,4500"]);
  check(() => eq([mixed.status, mixed.body.inserted, mixed.body.skipped, mixed.body.held, mixed.added], [200, 1, 1, 1, ["expense|4500|ba913ec9-324a-4d92-9ea3-d5c248357f56"]],
    `${label} 섞인 파일: 맞는 행만 저장·행 id 운영 그대로 (${JSON.stringify(mixed.body).slice(0, 200)})`), label);
  check(() => eq([mixed.body.held_rows, mixed.body.warnings?.[0]], [[askRow(1)], askRow(1).message], `${label} 섞인 파일: 보류 행 글·경고 앞줄`), label);
  { const shown = await screen(mixed.body, mixed.status); check(() => eq(shown, `업로드 완료: 1건 저장, 1건 제외 · 확인이 필요해 저장하지 않은 행 1건(1행) — ${ASK}. ${TAIL} · 날짜 예시: 2026-12-09`, `${label} 섞인 파일: 업로드 화면 글`), label); }
  // (3) 방향이 다른 행(D1) + 구분 확인 행 + 맞는 행(두 표) — 두 까닭을 함께 보인다
  const both = await send(["거래일자,거래구분,적요,출금액,입금액", "2026-11-07,입금,카드 결제,9000,", "2026-11-09,출금,편의점,3000,", "", "날짜,내용,금액", "2026-12-01,환불 아직,15000", "2026-12-01,커피,4500"]);
  check(() => eq([both.status, both.body.inserted, both.body.held, both.added], [200, 2, 2, ["expense|3000|0cb4b8e8-868c-4e6f-813c-d7994e2b3e67", "expense|4500|20412357-5145-43e7-ad01-c0b8a0a9b4fb"]],
    `${label} 두 표: 맞는 두 행만 저장·행 id 운영 그대로 (${JSON.stringify(both.body).slice(0, 200)})`), label);
  check(() => eq((both.body.held_rows || []).map((row) => [row.row_number, row.reason_code ?? ""]), [[2, ""], [6, "type_ask"]], `${label} 두 표: 보류 행 = 방향 다름 2행(예전 꼴)·구분 확인 6행`), label);
  { const shown = await screen(both.body, both.status); check(() => eq(shown, `업로드 완료: 2건 저장, 3건 제외 · 확인이 필요해 저장하지 않은 행 2건(2행, 6행) — ${D1_WHY} ${ASK}. ${TAIL} · 날짜 예시: 2026-11-09, 2026-12-01`,
    `${label} 두 표: 업로드 화면 글에 두 까닭`), label); }
  // (4) 방향이 다른 행만 — 예전 글·까닭 묶음 그대로
  const d1 = await send(["거래일자,거래구분,적요,출금액,입금액", "2026-11-17,입금,카드 결제,9000,", "2026-11-19,출금,편의점,3000,"]);
  { const shown = await screen(d1.body, d1.status); check(() => eq(shown, `업로드 완료: 1건 저장, 1건 제외 · 확인이 필요해 저장하지 않은 행 1건(2행) — ${D1_WHY} ${TAIL} · 날짜 예시: 2026-11-19`, `${label} 방향 다른 행만: 예전 글 그대로`), label); }
  check(() => eq((d1.body.held_rows || []).map((row) => Object.keys(row).join(",")), ["row_number,message"], `${label} 방향 다른 행만: 보류 행의 꼴 그대로(까닭 코드 없음)`), label);
  // (5) 구분 칸이 있는 행은 그대로 저장, 빈 칸 행만 보류 / 자연어 줄의 구분 확인 글도 보류 / 구분 확인 + 날짜 오류는 두 까닭
  const typed = await send(["날짜,구분,내용,금액", "2026-12-01,지출,환불 아직,15000", "2026-12-01,수입,환불 아직,15000", "2026-12-01,,환불 아직,15000"]);
  check(() => eq([typed.status, typed.added.map((row) => row.split("|").slice(0, 2).join("|")), (typed.body.held_rows || []).map((row) => row.row_number)], [200, ["expense|15000", "income|15000"], [4]],
    `${label} 구분 칸: 고른 구분 그대로 저장·빈 칸 행만 보류`), label);
  const natural = await send(["2026-12-01 환불 아직 15000", "2026-12-01 커피 4500원", "2026-12-02 월급 받아서 카드값 냈어 50만원"]);
  check(() => eq([natural.status, natural.added.map((row) => row.split("|").slice(0, 2).join("|")), (natural.body.held_rows || []).map((row) => row.row_number)], [200, ["expense|4500"], [1, 3]],
    `${label} 자연어 줄: 구분 확인 두 줄 보류(운영은 수입 15,000·50만 원 저장)`), label);
  const dated = await send(["날짜,내용,금액", "2026-12-01,환불 아직,15000", "2026-13-45,커피,4500"]);
  check(() => eq([dated.status, dated.body.reasons], [400, [{ reason_code: "type_ask", reason: ASK, rows: [2] }, { reason_code: "invalid_date", reason: "날짜 형식을 해석하지 못함", rows: [3] }]],
    `${label} 구분 확인 + 날짜 오류: 까닭별 행 둘`), label);
  check(() => eq(dated.body.message, refused(`${ASK} 1행(2행) · 날짜 형식을 해석하지 못함 1행(3행)`), `${label} 구분 확인 + 날짜 오류: 안내 글`), label);
})));
if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
