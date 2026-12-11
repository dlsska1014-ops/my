// ‘취소’ 로 끝나는 말·‘환불’ 의 부정과 대기·합계 말·산 말의 분류·받은 돈 이름·흔한 낱말·모델 이름 뒤 금액·웹 자산 검사(12-09 후보 재현 — W 갈래).
// 앱 요청 단위: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-09(수) 10:00 KST. 표는 문장마다 저장된 행 전체(구분/분류/금액/날짜/메모/결제수단)다 — 문장마다 DB 를 처음 상태로 되돌린다.
//  W1 ‘취소’ 로 끝나는 지출 글(‘취소 15000’·‘커피 4500 취소’·‘주문취소 15000’·‘취소했어 15000’·‘결제 부분취소 5000’)은 저장하지 않고 결제·승인 취소와 같은 되묻기 길로 보낸다
//     (client/shared-input-parsers.js cancelEndAskV229167 — 해석의 type_confirmation "cancel_end" → 카카오 type_cancel 답, 웹 빠른 입력은 구분을 직접 고르게, 서버 웹 거래 추가도 막는다).
//     막는 조건(그대로 지출): 수입·지출을 밝힌 글, 수수료·위약금·불가·취소표·패널티/페널티·재결제·다시 결제·‘취소한 …’·‘취소하고’·‘취소 후’·환불이 든 글, ‘취소금액·취소분·취소건’.
//     답 글은 K 갈래(K9) 몫이라 이 검사는 저장 행·해석의 까닭·되묻기 길만 본다(답 글자는 보지 않는다 — 예문은 글에서 꺼내 그대로 다시 보낸다).
//  W2 ‘환불(금)’ 바로 뒤의 부정(불가·안 됨·못 받·거절·거부 …)·대기(신청·예정·대기·요청·접수·홀로 선 ‘중’)는 수입으로 정하지 않는다 — 구분 되묻기(V22.9.126 길), 부정 뒤에 물건 낱말이
//     있으면 지출(‘환불 불가 상품 30000’). 그대로 수입: ‘환불 15000’·‘환불 받음’·‘환불 완료’·‘환불 들어옴’·‘쿠팡 환불’, 지출: ‘환불 수수료 3000’·붙여 쓴 ‘환불불가 호텔’.
//     웹 빠른 입력·서버 웹 거래 추가도 같은 글(transactionTypeFromText 의 { detail: true } 결과 reason "refund")을 구분을 고르게 한다.
//     여러 건 글: 되묻기 답의 예문처럼 글 전체 앞에 구분을 붙여 다시 보내면(‘지출 점심 8000 커피 4500 취소’) 두 판정이 묻는 조각도 그 구분으로 읽는다(같은 되묻기가 되풀이되지 않는다).
//  W3 합계 말(소계·계·total·해서·‘=’·‘→’)은 합이 맞을 때만 합계를 버린다(‘합 8000’ 과 같은 길 — 안전망 사본 두 줄과 같은 목록은 validate-v229166-kakao-guards 가 본다).
//  W4 쇼핑이 산 말(구매·샀·주문)로만 맞고 다른 분류 명사가 함께 맞으면 그 분류(‘게임 샀어’ = 문화/여가·‘사료 주문’ = 반려동물). 낱말 ‘선물’ 이 든 글은 앞 판 그대로.
//  W5 받은 돈 이름(장학금·국가장학금·근로소득·임금·사례금·출연료·인세·상금·포상금·떡값·기초연금)으로 끝나는 기록은 수입(V22.9.166 판정의 막는 조건 그대로 — 떡값·사례금은 맨 낱말이거나 받는 쪽 이름(명절·추석·회사 / 강연·원고 …)이 붙을 때만). 결정 대기 이름은 그대로.
//  W6 흔한 낱말(요거트·요구르트·두부·정수기·TV·티비·태권도·맥북·애플워치·닌텐도·위약금·근로소득·임금·떡값·출연료·인세, 주거/월세 끝말 ‘이사’)·차량관리의 빼는 말 ‘고정비’.
//  W7 ‘아이폰’·‘갤럭시’ 바로 뒤의 네 자리 이상 수는 글에 다른 수가 없을 때만 금액(‘아이폰 15’ 는 그대로 저장 안 됨, ‘아이폰 1550000 2개’ 도 그대로 저장 안 됨).
//  자산: 바뀐 네 주소만 v229167(분류 규칙·홈 셸·홈 스크립트·예산 미리 보기), 옛 네 주소는 운영 바이트 그대로.
// 표의 문장은 직접 지은 것이다. 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { parse, parseExpressionAt } from "../tools/vendor/acorn.mjs";
import { app, BASE, ctx, fixture, page, post, api, putSetting } from "./lib-audit-v22934.mjs";
import { createInputBrowser } from "./lib-lucian-a-browser.mjs";
import { MOBILE_HOME_JS_ASSET_PATH, MOBILE_HOME_SHELL_JS_ASSET_PATH } from "../src/modules/assets/asset-registry.js";
import { cancelEndAskV229167, incomeNounEndV229166, moneyTokenSpans, transactionTypeFromText } from "../src/modules/client/shared-input-parsers.js";
import { AB_CATEGORY_RULES_ASSET_PATH } from "../src/modules/nlu/category-rules.js";
import { parseMultipleTransactions, parseTransaction } from "../src/modules/nlu/transaction-parser.js";
import { formatMessage } from "../src/modules/kakao/reply-texts.js";

let checks = 0;
const failures = [];
const show = (value) => { try { return String(JSON.stringify(value)).slice(0, 300); } catch (_) { return String(value).slice(0, 300); } };
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { checks += 1; if (!isDeepStrictEqual(actual, expected)) failures.push(`${msg} — 실제 ${show(actual)} · 기대 ${show(expected)}`); }
const section = async (name, task) => { try { await task(); } catch (error) { failures.push(`${name}: 예외 ${String(error?.stack || error).split("\n").slice(0, 3).join(" / ")}`); } };

const SECRET = "validate-v229167-type-words-secret";
const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home 소유자) — 1:1 은 house-home 을 고른 상태로 둔다
const hex = (label) => crypto.createHash("sha256").update(`v229167-type-words-${label}`).digest("hex");
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const GUARDS = ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"];
const KEEP_GLOBALS = new Set(["__AB_QA_FIXED_NOW_MS", "__AB_CATEGORY_TABLE_ABSENT_UNTIL"]);
const resetIsolate = () => { for (const name of Object.keys(globalThis)) { if (!name.startsWith("__AB_") || KEEP_GLOBALS.has(name)) continue; const v = globalThis[name]; if (v instanceof Map || v instanceof Set) v.clear(); else if (Array.isArray(v)) v.length = 0; } };
const setNow = (ymd, hm) => { globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${ymd}T${hm}:00+09:00`); };
// 저장된 행 한 줄 = 구분/분류/금액/날짜/메모/결제수단
const rowOf = (row) => [row.type === "income" ? "수입" : "지출", row.category, row.amount, row.transaction_date || "", row.memo ?? "", row.payment_method ?? ""].join("/");
const MIXED_HEAD = "수입인지 지출인지 헷갈려서 아직 저장하지 않았어요.";

async function say(fx, utterance, { user = BIN, room = "", gap = 180, params = {}, keepGuards = false } = {}) {
  if (!keepGuards) for (const name of GUARDS) globalThis[name]?.clear?.();
  globalThis.__AB_QA_FIXED_NOW_MS += gap * 1000;
  const before = new Set(fx.db.transactions.map((row) => row.id));
  const jobs = [];
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const response = await app.fetch(new Request(`${BASE}/skill`, { method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
    body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params, detailParams: {}, clientExtra: {} }, contexts: [] }) }),
    fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const data = await response.json().catch(() => ({}));
  for (let round = 0; round < 8 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  const added = fx.db.transactions.filter((row) => !before.has(row.id));
  const text = (data?.template?.outputs || []).map((o) => o.simpleText?.text || o.textCard?.description || o.textCard?.title || o.basicCard?.description || o.basicCard?.title || "").join("\n");
  const quick = (data?.template?.quickReplies || []).map((item) => String(item?.messageText || ""));
  return { added, text, quick, rows: added.map(rowOf) };
}
// 문장마다 모든 표와 시계를 처음 상태로 되돌린다 — 앞 문장의 대화 상태·저장 기록·같은 기록 막기가 다음 문장에 번지지 않는다.
const snapshot = (fx) => { const tables = {}; for (const [name, rows] of Object.entries(fx.db)) if (Array.isArray(rows)) tables[name] = structuredClone(rows); return { tables, now: globalThis.__AB_QA_FIXED_NOW_MS }; };
const restore = (fx, snap) => { for (const [name, rows] of Object.entries(snap.tables)) { const list = fx.db[name]; if (Array.isArray(list)) list.splice(0, list.length, ...structuredClone(rows)); } resetIsolate(); globalThis.__AB_QA_FIXED_NOW_MS = snap.now; };
const prepare = (fx) => { resetIsolate(); fx.env.KAKAO_SKILL_SECRET = SECRET; putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home"); setNow("2026-12-09", "10:00"); };
const classify = async (fx, raw, type = "expense") => (await api(fx, "/u/api/input-classification", "POST", { household_id: "house-home", type, raw_text: raw, memo: "" })).data?.category ?? "(실패)";
let webDay = 0;
async function webSave(fx, fields) {
  // 저장마다 다른 날(2026-01-02 부터 하루씩)에 넣어 같은 날 같은 기록 막기에 걸리지 않게 한다. 이 검사의 웹 저장은 300번보다 적다.
  webDay += 1;
  const day = new Date(Date.UTC(2026, 0, 1) + webDay * 86400000).toISOString().slice(0, 10);
  const before = new Set(fx.db.transactions.map((row) => row.id));
  const response = await post(fx, "/admin/transactions", { household_id: "house-home", month: day.slice(0, 7), transaction_date: day, type: "expense", category: "",
    payment_method: "", return_to: "/app?household_id=house-home&month=2026-11", quick_manual_amount: "0", quick_manual_date: "0", quick_manual_category: "0", quick_manual_payment: "0",
    quick_manual_memo: "0", quick_manual_type: "0", ...fields });
  const added = fx.db.transactions.filter((row) => !before.has(row.id));
  const err = new URL(response.location || "/", BASE).searchParams.get("err") || "";
  return { status: response.status, location: response.location, err, saved: added.map((row) => `${row.type}/${row.category}/${row.amount}`).join(",") };
}
const assetText = async (path) => {
  const response = await app.fetch(new Request(`${BASE}${path}`), {}, ctx);
  return { status: response.status, etag: response.headers.get("etag") || "", cache: response.headers.get("cache-control") || "", text: await response.text() };
};
const fromAsset = (source, name) => {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`자산에 ${name} 이 없다`);
  const node = parseExpressionAt(source, start, { ecmaVersion: "latest" });
  return source.slice(node.start, node.end);
};
// 다른 모듈이 쓰지 않는 상수는 빌드가 그 모듈의 내보내기에서 빼므로 모듈 글에서 그 선언의 식을 꺼내 읽는다(다른 이름을 쓰지 않는 식만).
const moduleText = (path) => readFileSync(new URL(`../src/modules/${path}`, import.meta.url), "utf8");
const literalOf = (source, name) => {
  const head = `const ${name} = `, at = source.indexOf(head);
  if (at < 0) throw new Error(`모듈 글에 ${name} 선언이 없다`);
  const node = parseExpressionAt(source, at + head.length, { ecmaVersion: "latest" });
  return new Function(`return (${source.slice(node.start, node.end)});`)();
};
const RULES_TEXT = moduleText("nlu/category-rules.js");
const ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1"; // 분류 표가 없는 모드(하네스의 둘째 모드) — 이 검사의 표는 두 모드에서 같다

// ── 표 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// W1 묻는 글: 저장 0건 · 해석의 까닭 "cancel_end"(카카오 type_cancel 길). 앞 판은 모두 지출로 저장했다(여러 건 글은 조각마다).
const W1_ASK = [
  "취소 15000", "15000 취소", "15000원 취소", "취소 15000원", "커피 4500 취소", "커피 취소 4500", "카드 취소 15000", "카드취소 15000",
  "주문 취소 15000", "주문취소 15000", "예약 취소 15000", "배달 취소 15000", "구매 취소 15000", "구매취소 15000", "쿠팡 취소 15000", "취소됨 15000",
  "취소했어 15000", "취소함 15000", "취소 완료 15000", "취소완료 15000", "취소 처리 15000", "취소처리됨 15000", "택시 취소 5000", "호텔 예약 취소 150000",
  "넷플릭스 취소 17000", "전액 취소 50000", "부분취소 5000", "결제 부분취소 5000", "커피 4500 취소요", "커피 4500 취소됐어", "커피 4500 취소 했어요", "커피 4500 취소된 거",
  "커피 4500 취소 ㅠ", "커피 4500 취소했습니다", "어제 커피 4500 취소", "1. 커피 4500 취소", "커피 4500, 택시 8000 취소", "알바 취소 80000", "커피 4500 카드 취소", "커피 4500 취소 카드",
  "커피 4500 (취소)", "점심 8000 커피 4500 취소", "어제 택시 8000 취소됨", "배민 23000 주문취소", "커피 4500원 취소했어요",
];
// W1 그대로인 글: [문장, 저장 행] — 저장 0건인 셋은 앞 판부터 묻던 글이다(‘취소금액’ = 구분 되묻기, 결제·승인 취소 둘 = type_cancel). ‘취소환불’ 은 띄어 쓴 ‘취소 환불’ 처럼 수입이다(앞 판 지출).
const W1_KEEP = [
  ["취소 수수료 3000", ["지출/세금/수수료/3000/2026-12-09/취소 수수료/"]],
  ["취소수수료 3000", ["지출/세금/수수료/3000/2026-12-09/취소수수료/"]],
  ["예약 취소 수수료 5000", ["지출/세금/수수료/5000/2026-12-09/예약 취소 수수료/"]],
  ["항공권 취소 수수료 30000", ["지출/여행/30000/2026-12-09/항공권 취소 수수료/"]],
  ["호텔 취소 위약금 50000", ["지출/여행/50000/2026-12-09/호텔 취소 위약금/"]],
  ["취소 위약금 20000", ["지출/세금/수수료/20000/2026-12-09/취소 위약금/"]],
  ["노쇼 위약금 20000", ["지출/세금/수수료/20000/2026-12-09/노쇼 위약금/"]],
  ["취소 패널티 10000", ["지출/기타지출/10000/2026-12-09/취소 패널티/"]],
  ["취소 페널티 10000", ["지출/기타지출/10000/2026-12-09/취소 페널티/"]],
  ["취소 불가 상품 30000", ["지출/기타지출/30000/2026-12-09/취소 불가 상품/"]],
  ["취소불가 특가 호텔 80000", ["지출/여행/80000/2026-12-09/취소불가 특가 호텔/"]],
  ["취소표 30000", ["지출/기타지출/30000/2026-12-09/취소표/"]],
  ["취소표 구매 30000", ["지출/쇼핑/30000/2026-12-09/취소표/"]],
  ["기차 취소표 20000", ["지출/교통/20000/2026-12-09/기차 취소표/"]],
  ["취소 후 재결제 15000", ["지출/기타지출/15000/2026-12-09/취소 후 재결제/"]],
  ["취소하고 다시 결제 15000", ["지출/기타지출/15000/2026-12-09/다시/"]],
  ["취소한 주문 다시 결제 15000", ["지출/쇼핑/15000/2026-12-09/취소한 주문 다시/"]],
  ["취소금액 15000", []],
  ["지출 취소 15000", ["지출/기타지출/15000/2026-12-09/취소/"]],
  ["지출 결제 취소 36000원", ["지출/기타지출/36000/2026-12-09/취소/"]],
  ["환불 취소 15000", ["수입/환급/15000/2026-12-09/환불 취소/"]],
  ["취소 환불 15000", ["수입/환급/15000/2026-12-09/취소 환불/"]],
  ["수입 결제 취소 36000원", ["수입/기타수입/36000/2026-12-09/취소/"]],
  ["수입 취소 15000", ["수입/기타수입/15000/2026-12-09/취소/"]],
  ["취소환불 15000", ["수입/환급/15000/2026-12-09/취소환불/"]],
  ["결제 취소 15000", []],
  ["승인취소 15000", []],
  ["방금 취소", []],
  ["지출 커피 4500 취소", ["지출/카페/간식/4500/2026-12-09/커피 취소/"]],
  ["수입 커피 4500 취소", ["수입/기타수입/4500/2026-12-09/커피 취소/"]],
  ["취소한 커피 4500", ["지출/카페/간식/4500/2026-12-09/취소한 커피/"]],
  ["커피 취소하고 4500", ["지출/기타지출/4500/2026-12-09/기타지출/"]],
  ["커피 4500 취소 후 재주문", ["지출/카페/간식/4500/2026-12-09/커피 취소 후 재주문/"]],
  ["커피 4500 취소분", ["지출/카페/간식/4500/2026-12-09/커피 취소분/"]],
  ["커피 취소건 4500", ["지출/카페/간식/4500/2026-12-09/커피 취소건/"]],
  ["공연 취소표 양도 66000", ["지출/문화/여가/66000/2026-12-09/공연 취소표 양도/"]],
  ["예약 취소 위약금 30000", ["지출/세금/수수료/30000/2026-12-09/예약 취소 위약금/"]],
];
// W2 묻는 글: 저장 0건 · 구분 되묻기(V22.9.126 길 — 해석의 까닭 "mixed_cues", 그 까닭의 바탕 "refund"). 앞 판은 모두 수입 [환급] 으로 저장했다.
const W2_ASK = [
  "환불 불가 15000", "환불 불가 15000원", "환불 안 됨 15000", "환불 안됨 15000", "환불 안 돼 15000", "환불 못 받음 15000", "환불 못 받았어 15000", "환불 거절 15000",
  "환불 거부 15000", "환불 안 해줌 15000", "환불 신청 15000", "환불 예정 15000", "환불 대기 15000", "환불 요청 15000", "환불 접수 15000", "환불 중 15000",
  "환불금 신청 15000", "쿠팡 환불 신청 15000", "환불 불가 어제 15000", "환불 안됨 15000원", "환불 못 받았음 15000", "쿠팡 환불 요청 25000", "환불 대기중 15000", "환불 신청함 15000",
];
// W2 부정 뒤 물건 낱말 = 지출(앞 넷 — 앞 판 수입), 나머지는 그대로
const W2_KEEP = [
  ["환불 불가 상품 30000", ["지출/기타지출/30000/2026-12-09/환불 불가 상품/"]],
  ["교환 환불 불가 세일 상품 20000", ["지출/기타지출/20000/2026-12-09/교환 환불 불가 세일 상품/"]],
  ["환불 불가 호텔 80000", ["지출/여행/80000/2026-12-09/환불 불가 호텔/"]],
  ["환불 안 되는 티켓 30000", ["지출/기타지출/30000/2026-12-09/환불 안 되는 티켓/"]],
  ["환불 15000", ["수입/환급/15000/2026-12-09/환불/"]],
  ["환불 받음 15000", ["수입/환급/15000/2026-12-09/환불/"]],
  ["환불 완료 15000", ["수입/환급/15000/2026-12-09/환불 완료/"]],
  ["환불 들어옴 15000", ["수입/환급/15000/2026-12-09/환불/"]],
  ["쿠팡 환불 15000", ["수입/환급/15000/2026-12-09/쿠팡 환불/"]],
  ["환불금 15000", ["수입/환급/15000/2026-12-09/환불금/"]],
  ["환불 처리 15000", ["수입/환급/15000/2026-12-09/환불 처리/"]],
  ["환불 수수료 3000", ["지출/세금/수수료/3000/2026-12-09/환불 수수료/"]],
  ["환불불가 호텔 80000", ["지출/여행/80000/2026-12-09/환불불가 호텔/"]],
  ["환불신청 15000", ["지출/기타지출/15000/2026-12-09/환불신청/"]],
  ["반품 15000", ["수입/기타수입/15000/2026-12-09/반품/"]],
  ["지출 환불 불가 15000", ["지출/기타지출/15000/2026-12-09/환불 불가/"]],
  ["수입 환불 신청 15000", ["수입/환급/15000/2026-12-09/환불 신청/"]],
  ["환불 받았어 15000", ["수입/환급/15000/2026-12-09/환불/"]],
  ["환불받았어 15000", ["수입/환급/15000/2026-12-09/환불/"]],
  ["환불 완료됨 15000", ["수입/환급/15000/2026-12-09/환불 완료됨/"]],
  ["환불금 입금 15000", ["수입/환급/15000/2026-12-09/환불금/"]],
  ["환불 처리 완료 15000", ["수입/환급/15000/2026-12-09/환불 처리 완료/"]],
];
// W3 합이 맞는 합계 말: 합계를 버린다(앞 판은 합계를 한 건 더 저장 — ‘=’ 셋은 앞 판 맨 금액 되묻기)
const KB = ["지출/외식/3000/2026-12-09/김밥/", "지출/외식/5000/2026-12-09/떡볶이/"];
const W3_POP = [
  ["김밥 3000 떡볶이 5000 소계 8000", KB], ["김밥 3000 떡볶이 5000 소계는 8000", KB], ["김밥 3000 떡볶이 5000 계 8000", KB], ["김밥 3000 떡볶이 5000 total 8000", KB],
  ["김밥 3000 떡볶이 5000 TOTAL 8000", KB], ["김밥 3000 떡볶이 5000 Total 8000", KB], ["김밥 3000 떡볶이 5000 해서 8000", KB], ["김밥 3000, 떡볶이 5000 → 8000", KB],
  ["김밥 3000 떡볶이 5000 = 8000", KB], ["김밥 3000 떡볶이 5000 =8000", KB], ["김밥 3000 + 떡볶이 5000 = 8000", KB], ["김밥 3000 떡볶이 5000 합 8000", KB],
];
const W3_KEEP = [
  ["김밥 3000 떡볶이 5000 계란 8000", [...KB, "지출/장보기/8000/2026-12-09/계란/"]],
  ["김밥=3000 떡볶이=5000", KB],
  ["카드 소계 5000 현금 소계 5000", ["지출/기타지출/5000/2026-12-09/소계/카드", "지출/기타지출/5000/2026-12-09/소계/현금"]],
  // 맨 금액 조각이 섞여도 합이 맞는 합계 끝말이 있으면 묻지 않는다 — 앞 판의 ‘합 8000’·‘총 8000’ 과 같은 길(안전망 사본 두 줄이 해석기의 합계 말과 같다). ‘=’ 는 안전망이 그대로 묻는다.
  ["김밥 3000 5000 소계 8000", ["지출/외식/3000/2026-12-09/김밥/", "지출/기타지출/5000/2026-12-09/기타지출/"]],
  ["김밥 3000 5000 해서 8000", ["지출/외식/3000/2026-12-09/김밥/", "지출/기타지출/5000/2026-12-09/기타지출/"]],
  ["김밥 3000 5000 합 8000", ["지출/외식/3000/2026-12-09/김밥/", "지출/기타지출/5000/2026-12-09/기타지출/"]],
  ["김밥 3000 5000 = 8000", []],
  ["김밥 3000 5000 소계 9000", []],
];
// W4 산 말 + 다른 분류 명사 = 그 분류(앞 판 모두 쇼핑)
const W4_COVER = [
  ["게임 샀어 50000", ["지출/문화/여가/50000/2026-12-09/게임/"]],
  ["게임 구매 33000", ["지출/문화/여가/33000/2026-12-09/게임/"]],
  ["게임 아이템 구매 5500", ["지출/문화/여가/5500/2026-12-09/게임 아이템/"]],
  ["닌텐도 게임 주문 60000", ["지출/문화/여가/60000/2026-12-09/닌텐도 게임 주문/"]],
  ["스팀 게임 샀어 20000", ["지출/문화/여가/20000/2026-12-09/스팀 게임/"]],
  ["영화표 샀어 15000", ["지출/문화/여가/15000/2026-12-09/영화표/"]],
  ["영화 티켓 구매 15000", ["지출/문화/여가/15000/2026-12-09/영화 티켓/"]],
  ["콘서트 티켓 구매 110000", ["지출/문화/여가/110000/2026-12-09/콘서트 티켓/"]],
  ["항공권 구매 300000", ["지출/여행/300000/2026-12-09/항공권/"]],
  ["꽃 샀어 20000", ["지출/경조사/선물/20000/2026-12-09/꽃/"]],
  ["사료 주문 30000", ["지출/반려동물/30000/2026-12-09/사료 주문/"]],
  ["로또 샀어 5000", ["지출/문화/여가/5000/2026-12-09/로또/"]],
  ["골프공 샀어 30000", ["지출/운동/30000/2026-12-09/골프공/"]],
  ["요가 매트 샀어 30000", ["지출/운동/30000/2026-12-09/요가 매트/"]],
];
const W4_KEEP = [
  ["쿠팡 주문 30000", ["지출/쇼핑/30000/2026-12-09/쿠팡 주문/"]],
  ["쿠팡 게임 구매 30000", ["지출/쇼핑/30000/2026-12-09/쿠팡 게임/"]],
  ["마스크 샀어 5000", ["지출/쇼핑/5000/2026-12-09/마스크/"]],
  ["티켓 샀어 30000", ["지출/쇼핑/30000/2026-12-09/티켓/"]],
  ["선물 주문 취소 수수료 3000", ["지출/쇼핑/3000/2026-12-09/선물 주문 취소 수수료/"]],
  ["나스닥 선물 주문 50000", ["지출/쇼핑/50000/2026-12-09/나스닥 선물 주문/"]],
  ["게임 샀고 마스크 샀어 30000", ["지출/쇼핑/30000/2026-12-09/게임 샀고 마스크/"]],
  ["선물 샀어 30000", ["지출/경조사/선물/30000/2026-12-09/선물/"]],
  ["책 샀어 15000", ["지출/도서/15000/2026-12-09/책/"]],
  ["치킨 주문 20000", ["지출/외식/20000/2026-12-09/치킨 주문/"]],
  ["커피 샀어 4500", ["지출/카페/간식/4500/2026-12-09/커피/"]],
  ["옷 샀어 50000", ["지출/의류/잡화/50000/2026-12-09/옷/"]],
  ["가구 주문 200000", ["지출/생활용품/200000/2026-12-09/가구 주문/"]],
  ["강아지 사료 샀어 30000", ["지출/반려동물/30000/2026-12-09/강아지 사료/"]],
  ["기차표 구매 50000", ["지출/교통/50000/2026-12-09/기차표/"]],
  ["감기약 샀어 5000", ["지출/약국/5000/2026-12-09/감기약/"]],
  ["담배 샀어 4500", ["지출/편의점/4500/2026-12-09/담배/"]],
  ["교재 구매 20000", ["지출/교육/학습/20000/2026-12-09/교재/"]],
  ["화장품 샀어 30000", ["지출/미용/30000/2026-12-09/화장품/"]],
  ["선물세트 구매 30000", ["지출/쇼핑/30000/2026-12-09/선물세트/"]],
  ["선물옵션 주문 50000", ["지출/쇼핑/50000/2026-12-09/선물옵션 주문/"]],
  ["게임 항공권 구매 50000", ["지출/쇼핑/50000/2026-12-09/게임 항공권/"]],
  ["캠핑 요거트 샀어 6000", ["지출/쇼핑/6000/2026-12-09/캠핑 요거트/"]],
];
// W5 받은 돈 이름 = 수입(앞 판 모두 지출)
const W5_INCOME = [
  ["장학금 500000", ["수입/기타수입/500000/2026-12-09/장학금/"]],
  ["국가장학금 1500000", ["수입/기타수입/1500000/2026-12-09/국가장학금/"]],
  ["근로소득 2500000", ["수입/급여/2500000/2026-12-09/근로소득/"]],
  ["임금 3000000", ["수입/급여/3000000/2026-12-09/임금/"]],
  ["사례금 50000", ["수입/기타수입/50000/2026-12-09/사례금/"]],
  ["출연료 500000", ["수입/부업/매출/500000/2026-12-09/출연료/"]],
  ["인세 100000", ["수입/부업/매출/100000/2026-12-09/인세/"]],
  ["상금 1000000", ["수입/기타수입/1000000/2026-12-09/상금/"]],
  ["포상금 500000", ["수입/기타수입/500000/2026-12-09/포상금/"]],
  ["떡값 300000", ["수입/급여/300000/2026-12-09/떡값/"]],
  ["명절 떡값 300000", ["수입/급여/300000/2026-12-09/명절 떡값/"]],
  ["기초연금 320000", ["수입/기타수입/320000/2026-12-09/기초연금/"]],
  ["강연 사례금 500000", ["수입/기타수입/500000/2026-12-09/강연 사례금/"]],
  ["원고사례금 100000", ["수입/기타수입/100000/2026-12-09/원고사례금/"]],
  ["추석 떡값 300000", ["수입/급여/300000/2026-12-09/추석 떡값/"]],
];
// W5 그대로 지출: 받은 돈 이름이 아닌 이웃 꼴·주는 쪽의 말·결정 대기(뜻이 갈리는 받은 돈 이름·맨 연금과 보험금·옮긴 돈·‘… 수령’·회비·곗돈)
const W5_KEEP = [
  ["비상금 50000", ["지출/기타지출/50000/2026-12-09/비상금/"]],
  ["배상금 500000", ["지출/기타지출/500000/2026-12-09/배상금/"]],
  ["변상금 500000", ["지출/기타지출/500000/2026-12-09/변상금/"]],
  ["법인세 50000", ["지출/기타지출/50000/2026-12-09/법인세/"]],
  ["임금 수령 3000000", ["지출/기타지출/3000000/2026-12-09/임금 수령/"]],
  ["직원 임금 3000000", ["지출/기타지출/3000000/2026-12-09/직원 임금/"]],
  ["알바생 임금 1000000", ["지출/기타지출/1000000/2026-12-09/알바생 임금/"]],
  ["강사 사례금 100000", ["지출/기타지출/100000/2026-12-09/강사 사례금/"]],
  ["선생님 출연료 500000", ["지출/기타지출/500000/2026-12-09/선생님 출연료/"]],
  ["장학금 기부 500000", ["지출/경조사/선물/500000/2026-12-09/장학금 기부/"]],
  ["정산금 50000", ["지출/기타지출/50000/2026-12-09/정산금/"]],
  ["합의금 3000000", ["지출/기타지출/3000000/2026-12-09/합의금/"]],
  ["위로금 1000000", ["지출/기타지출/1000000/2026-12-09/위로금/"]],
  ["보상금 500000", ["지출/기타지출/500000/2026-12-09/보상금/"]],
  ["페이백 30000", ["지출/기타지출/30000/2026-12-09/페이백/"]],
  ["연금 800000", ["지출/저축/투자/800000/2026-12-09/연금/"]],
  ["보험금 300000", ["지출/보험/300000/2026-12-09/보험금/"]],
  ["적금 만기 10000000", ["지출/저축/투자/10000000/2026-12-09/적금 만기/"]],
  ["예금 만기 5000000", ["지출/저축/투자/5000000/2026-12-09/예금 만기/"]],
  ["적금 해지 3000000", ["지출/저축/투자/3000000/2026-12-09/적금 해지/"]],
  ["펀드 환매 2000000", ["지출/저축/투자/2000000/2026-12-09/펀드 환매/"]],
  ["주식 매도 1000000", ["지출/저축/투자/1000000/2026-12-09/주식 매도/"]],
  ["등록금 수령 3000000", ["지출/교육/학습/3000000/2026-12-09/등록금 수령/"]],
  ["대금 수령 500000", ["지출/기타지출/500000/2026-12-09/대금 수령/"]],
  ["출장비 정산 150000", ["지출/기타지출/150000/2026-12-09/출장비/"]],
  ["회비 30000", ["지출/기타지출/30000/2026-12-09/회비/"]],
  ["곗돈 100000", ["지출/기타지출/100000/2026-12-09/곗돈/"]],
  ["부모님 떡값 300000", ["지출/기타지출/300000/2026-12-09/부모님 떡값/"]],
  ["친구 사례금 50000", ["지출/기타지출/50000/2026-12-09/친구 사례금/"]],
  ["교회에 사례금 100000", ["지출/기타지출/100000/2026-12-09/교회에 사례금/"]],
  ["경비실 떡값 50000", ["지출/기타지출/50000/2026-12-09/경비실 떡값/"]],
  ["이모님 떡값 100000", ["지출/기타지출/100000/2026-12-09/이모님 떡값/"]],
  ["돌잔치 떡값 150000", ["지출/경조사/선물/150000/2026-12-09/돌잔치 떡값/"]],
  ["주례 사례금 300000", ["지출/기타지출/300000/2026-12-09/주례 사례금/"]],
  ["목사님 사례금 100000", ["지출/기타지출/100000/2026-12-09/목사님 사례금/"]],
];
// W6 흔한 낱말(앞 판 기타지출 — 고정비 둘은 앞 판 차량관리 → 기타지출, 이사 = 주거/월세의 끝말)
const W6_WORDS = [
  ["고정비 500000", ["지출/기타지출/500000/2026-12-09/고정비/"]],
  ["고정비 통장 500000", ["지출/기타지출/500000/2026-12-09/고정비 통장/"]],
  ["요거트 5900", ["지출/장보기/5900/2026-12-09/요거트/"]],
  ["요구르트 3000", ["지출/장보기/3000/2026-12-09/요구르트/"]],
  ["두부 1800", ["지출/장보기/1800/2026-12-09/두부/"]],
  ["정수기 렌탈 29900", ["지출/생활용품/29900/2026-12-09/정수기 렌탈/"]],
  ["TV 1500000", ["지출/생활용품/1500000/2026-12-09/TV/"]],
  ["티비 1500000", ["지출/생활용품/1500000/2026-12-09/티비/"]],
  ["태권도 150000", ["지출/운동/150000/2026-12-09/태권도/"]],
  ["맥북 2500000", ["지출/쇼핑/2500000/2026-12-09/맥북/"]],
  ["애플워치 500000", ["지출/쇼핑/500000/2026-12-09/애플워치/"]],
  ["닌텐도 360000", ["지출/문화/여가/360000/2026-12-09/닌텐도/"]],
  ["닌텐도 스위치2 450000", ["지출/문화/여가/450000/2026-12-09/닌텐도 스위치2/"]],
  ["위약금 30000", ["지출/세금/수수료/30000/2026-12-09/위약금/"]],
  ["이사 450000", ["지출/주거/월세/450000/2026-12-09/이사/"]],
  ["요거트 3개 5900", ["지출/장보기/5900/2026-12-09/요거트 3개/"]],
  ["두부 한모 1800", ["지출/장보기/1800/2026-12-09/두부 한모/"]],
  ["LG 정수기 렌탈 33000", ["지출/생활용품/33000/2026-12-09/LG 정수기 렌탈/"]],
  ["삼성 TV 1500000", ["지출/생활용품/1500000/2026-12-09/삼성 TV/"]],
  ["맥북 에어 1500000", ["지출/쇼핑/1500000/2026-12-09/맥북 에어/"]],
  ["애플워치 스트랩 50000", ["지출/쇼핑/50000/2026-12-09/애플워치 스트랩/"]],
  ["해지 위약금 50000", ["지출/세금/수수료/50000/2026-12-09/해지 위약금/"]],
];
const W6_KEEP = [
  ["차 정비 150000", ["지출/차량관리/150000/2026-12-09/차 정비/"]],
  ["정비소 150000", ["지출/차량관리/150000/2026-12-09/정비소/"]],
  ["자전거 정비 30000", ["지출/차량관리/30000/2026-12-09/자전거 정비/"]],
  ["김 이사 300000", ["지출/기타지출/300000/2026-12-09/김 이사/"]],
  ["포장이사 800000", ["지출/주거/월세/800000/2026-12-09/포장이사/"]],
  ["두부 외상 치료 50000", ["지출/기타지출/50000/2026-12-09/두부 외상 치료/"]],
  ["스마트tv 1500000", ["지출/기타지출/1500000/2026-12-09/스마트tv/"]],
  ["태권도 학원 150000", ["지출/교육/학습/150000/2026-12-09/태권도 학원/"]],
  ["닌텐도 게임 60000", ["지출/문화/여가/60000/2026-12-09/닌텐도 게임/"]],
  ["상무이사 30000", ["지출/기타지출/30000/2026-12-09/상무이사/"]],
];
// W7 모델 이름 바로 뒤의 금액(앞 다섯은 앞 판 저장 안 됨 — 나머지는 그대로)
const W7_AMOUNT = [
  ["아이폰 1550000", ["지출/쇼핑/1550000/2026-12-09/아이폰/"]],
  ["갤럭시 1200000", ["지출/쇼핑/1200000/2026-12-09/갤럭시/"]],
  ["아이폰 15000", ["지출/쇼핑/15000/2026-12-09/아이폰/"]],
  ["아이폰 99000", ["지출/쇼핑/99000/2026-12-09/아이폰/"]],
  ["아이폰 100000", ["지출/쇼핑/100000/2026-12-09/아이폰/"]],
  ["갤럭시 S24 1200000", ["지출/쇼핑/1200000/2026-12-09/갤럭시 S24/"]],
  ["아이폰 1550000원", ["지출/쇼핑/1550000/2026-12-09/아이폰/"]],
  ["아이폰 1,550,000", ["지출/쇼핑/1550000/2026-12-09/아이폰/"]],
  ["아이폰15 1550000", ["지출/쇼핑/1550000/2026-12-09/아이폰15/"]],
];
const W7_KEEP = [
  ["아이폰 15", []], ["아이폰 16 프로", []], ["갤럭시 24", []], ["아이폰 2024", []], ["아이폰 1550000 2개", []],
  ["아이폰 15 1550000", ["지출/쇼핑/1550000/2026-12-09/아이폰 15/"]],
  ["갤럭시 24 1200000", ["지출/쇼핑/1200000/2026-12-09/갤럭시 24/"]],
  ["모델 1234 구매 50000", ["지출/쇼핑/50000/2026-12-09/모델 1234/"]],
  ["갤럭시 2400 오만원", ["지출/쇼핑/50000/2026-12-09/갤럭시 2400/"]],
];
// 다른 되묻기·명령과 겹친 글: [문장, 저장 행, 길] — 길 = "cancel"(type_cancel 길) · "mixed"(구분 되묻기) · "other"(그 밖의 답 — 이 판 판정이 앞서지 않는다).
// 외화 둘·‘예산 취소 100000’ 은 앞 판에서 다른 답(외화 되묻기·예산 안내)이 먼저였다 — 해석의 되묻기가 안전망보다 먼저인 것은 결제·승인 취소와 같은 차례다(앞 판의 ‘호텔 100 유로 결제
// 취소’ 도 type_cancel). 기록에 목록으로 적었다. ‘공연 끝나고 환불 안 되는 티켓 99000 결제함’ 은 앞 판 구분 되묻기 → 지출 저장(환불 부정 뒤 물건 낱말).
const ORDER = [
  ["호텔 100 유로 취소", [], "cancel"], ["호텔 100 유로 환불 신청", [], "mixed"], ["100달러 환불 불가", [], "other"], ["마통 이자 30000 취소", [], "mixed"],
  ["마통 이자 30000 환불 신청", [], "mixed"], ["101동 관리비 50000 취소", [], "cancel"], ["101동 관리비 50000 환불 신청", [], "mixed"], ["친구가 낸 점심 8000 취소", [], "cancel"],
  ["친구가 낸 점심 8000 환불 신청", [], "mixed"], ["2080 치약 4500 취소", [], "cancel"], ["2080 치약 4500 환불 신청", [], "mixed"], ["맥주 500 4500 취소", [], "cancel"],
  ["환불 신청 15000 커피 4500", [], "mixed"], ["공연 끝나고 환불 안 되는 티켓 99000 결제함", ["지출/문화/여가/99000/2026-12-09/공연 끝나고 환불 안 되는 티켓 결제함/"], "saved"],
  ["용돈 10만원 받음 신발 6만원 샀는데 환불 안 됨", [], "mixed"], ["점심 8000 환불 신청 15000", [], "mixed"], ["예산 취소 100000", [], "cancel"],
  ["삭제 01번 취소", [], "other"], ["방금 거 취소", [], "other"], ["수정 취소", [], "other"], ["환불 15000", ["수입/환급/15000/2026-12-09/환불/"], "saved"],
];
// 여러 건 글을 되묻기 뒤 글 전체 앞에 구분을 붙여 다시 보낸 글: [처음 글, 다시 보낸 글, 다시 보낸 글의 저장 행]
const RESEND_MULTI = [
  ["점심 8000 환불 신청 15000", "지출 점심 8000 환불 신청 15000", ["지출/외식/8000/2026-12-09/점심/", "지출/기타지출/15000/2026-12-09/환불 신청/"]],
  ["점심 8000 환불 신청 15000", "수입 점심 8000 환불 신청 15000", ["수입/기타수입/8000/2026-12-09/점심/", "수입/환급/15000/2026-12-09/환불 신청/"]],
  ["점심 8000 커피 4500 취소", "지출 점심 8000 커피 4500 취소", ["지출/외식/8000/2026-12-09/점심/", "지출/카페/간식/4500/2026-12-09/커피 취소/"]],
  ["점심 8000 커피 4500 취소", "수입 점심 8000 커피 4500 취소", ["수입/기타수입/8000/2026-12-09/점심/", "수입/기타수입/4500/2026-12-09/커피 취소/"]],
  ["커피 4500, 택시 8000 취소", "지출 커피 4500, 택시 8000 취소", ["지출/카페/간식/4500/2026-12-09/커피/", "지출/택시/8000/2026-12-09/택시 취소/"]],
];
const TABLES = [["W1 그대로", W1_KEEP], ["W2 그대로·지출", W2_KEEP], ["W3 합계", W3_POP], ["W3 그대로", W3_KEEP], ["W4 덮는 분류", W4_COVER], ["W4 그대로", W4_KEEP],
  ["W5 수입", W5_INCOME], ["W5 그대로", W5_KEEP], ["W6 낱말", W6_WORDS], ["W6 그대로", W6_KEEP], ["W7 금액", W7_AMOUNT], ["W7 그대로", W7_KEEP]];

// 웹 빠른 입력 안내(구분을 직접 고르게 하는 까닭마다 — 화면 자산의 글 그대로)
const WEB_CANCEL_END = "취소 내역입니다. 수입 또는 지출을 직접 선택한 뒤 저장해 주세요.";
const WEB_CANCEL = "결제·승인 취소 내역입니다. 수입 또는 지출을 직접 선택한 뒤 저장해 주세요.";
const WEB_REFUND = "환불이 안 됐거나 아직 진행 중인 내역은 수입인지 지출인지 헷갈려요. 수입 또는 지출을 직접 선택한 뒤 저장해 주세요.";
const SERVER_CANCEL_ERR = "취소 내역은 수입 또는 지출을 직접 선택한 뒤 저장해 주세요."; // 결제·승인 취소와 같은 막음(앞 판부터의 글)
// W1 막는 말(그 말 하나로 막힌다 — 빼면 묻는다)과 끝말
const W1_KEEP_WORDS = [["수수료", "수수료 3000 취소"], ["위약금", "위약금 3000 취소"], ["불가", "변경 불가 3000 취소"], ["취소표", "취소표 3000 취소"], ["패널티", "패널티 3000 취소"],
  ["페널티", "페널티 3000 취소"], ["재결제", "재결제 3000 취소"], ["다시 결제", "다시 결제 3000 취소"], ["취소한", "취소한 3000 취소"], ["취소하고", "취소하고 3000 취소"],
  ["취소 후", "취소 후 3000 취소"], ["환불", "환불 3000 취소"]];
const W1_KEEP_SOURCE = "수수료|위약금|불가|취소표|패널티|페널티|재결제|다시\\s?결제|취소한|취소하고|취소\\s?후|환불";
const W1_END_FORMS = ["", "요", "됨", "됐어", "됐음", "됐어요", "됐습니다", "되었어", "되었음", "되었어요", "되었습니다", "된 거", "된 것", "함", "했어", "했음", "했다", "했어요", "했습니다", "완료", "완료됨", "처리", "처리됨"];
// W2 부정·대기 말(하나하나 — ‘환불 X 15000’ 은 묻고, 뒤에 물건 낱말이 오면 부정은 지출·대기는 묻는다)
const W2_NOT = ["불가", "안 됨", "안됨", "안 돼", "안 됐어", "안 되는", "안 해줌", "안 해줬어", "안 받음", "안 들어옴", "못 받음", "못 돌려받음", "거절", "거부"];
const W2_WAIT = ["신청", "예정", "대기", "요청", "접수", "중"];

// ── 해석(모듈) 판정 ───────────────────────────────────────────────────────────────────────────────────────────────────
await section("W1·W2·W3·W7 해석(모듈) 판정", () => {
  setNow("2026-12-09", "10:00");
  const blocked = (text) => { const list = parseMultipleTransactions(text, {}); return [list.length, list.blocked?.message ?? "", list.blocked?.reason ?? ""]; };
  for (const text of W1_ASK) eq(blocked(text), [0, "transaction_type_confirmation_required", "cancel_end"], `W1 해석 ‘${text}’ 은 저장 행 없이 ‘취소’ 끝말 되묻기(cancel_end)`);
  for (const text of ["결제 취소 15000", "승인취소 15000"]) eq(blocked(text), [0, "transaction_type_confirmation_required", ""], `W1 해석 ‘${text}’ 은 앞 판 그대로 결제·승인 취소 되묻기(까닭 없음)`);
  for (const text of W2_ASK) {
    eq(blocked(text), [0, "transaction_type_confirmation_required", "mixed_cues"], `W2 해석 ‘${text}’ 은 저장 행 없이 구분 되묻기(mixed_cues)`);
    if (!/쿠팡|어제/.test(text)) eq(parseTransaction(text, {}).type_confirmation_reason, "refund", `W2 해석 ‘${text}’ 의 되묻기 까닭 바탕 = refund`);
  }
  // 공용 구분 판정: { detail: true } 의 reason 은 refund, 두 인자 결과는 앞 판처럼 수입(화면이 처음 고르는 구분 — 저장은 구분을 고른 뒤다)
  eq(transactionTypeFromText("환불 불가 15000", [], { detail: true }), { type: "income", ambiguous: true, reason: "refund" }, "W2 공용 판정: 환불 부정 = 수입·애매함·까닭 refund");
  eq([transactionTypeFromText("환불 불가 15000", []), transactionTypeFromText("환불 신청 15000", []), transactionTypeFromText("환불 불가 상품 30000", []), transactionTypeFromText("환불 15000", [])],
    ["income", "income", "expense", "income"], "W2 공용 판정 두 인자 결과(화면의 처음 고른 구분)");
  for (const word of W2_NOT) {
    eq((transactionTypeFromText(`환불 ${word} 15000`, [], { detail: true }) || {}).reason, "refund", `W2 공용 판정: ‘환불 ${word} 15000’ 은 까닭 refund`);
    eq(transactionTypeFromText(`환불 ${word} 상품 15000`, [], { detail: true }), { type: "expense", ambiguous: false }, `W2 공용 판정: ‘환불 ${word} 상품 15000’ 은 지출(부정 뒤 물건 낱말)`);
  }
  for (const word of W2_WAIT) {
    eq((transactionTypeFromText(`환불 ${word} 15000`, [], { detail: true }) || {}).reason, "refund", `W2 공용 판정: ‘환불 ${word} 15000’ 은 까닭 refund`);
    eq((transactionTypeFromText(`환불금 ${word} 15000`, [], { detail: true }) || {}).reason, "refund", `W2 공용 판정: ‘환불금 ${word} 15000’ 은 까닭 refund`);
  }
  eq(["환불 중고 15000", "환불중 15000", "환불 15000 중", "중간 환불 15000"].map((text) => (transactionTypeFromText(text, [], { detail: true }) || {}).reason ?? ""), ["", "", "", ""], "W2 ‘중’ 은 홀로 설 때만(‘중고’·붙여 쓴 꼴·금액 뒤는 아니다)");
  // W1 판정 함수 계약
  eq([cancelEndAskV229167("커피 4500 취소", "expense"), cancelEndAskV229167("커피 4500 취소", "income"), cancelEndAskV229167("커피 4500", "expense"), cancelEndAskV229167("", "expense")],
    [true, false, false, false], "W1 판정 함수: 지출로 읽힌 글만 · ‘취소’ 가 없으면 아니다");
  for (const form of W1_END_FORMS) for (const text of [`커피 4500 취소${form}`, `커피 4500 취소 ${form}`.trim(), `취소${form} 15000`]) {
    eq(cancelEndAskV229167(text, "expense"), true, `W1 판정 함수: 끝말 ‘${text}’ 은 묻는다(붙여 쓰기·띄어 쓰기 모두)`);
  }
  for (const [word, text] of W1_KEEP_WORDS) {
    eq([cancelEndAskV229167(text, "expense"), cancelEndAskV229167(text.replace(`${word} `, ""), "expense")], [false, true], `W1 막는 말 ‘${word}’ 하나로 막힌다(‘${text}’ — 빼면 묻는다)`);
  }
  cancelEndAskV229167("커피 4500 취소", "expense");
  eq(cancelEndAskV229167.re.keep.source, W1_KEEP_SOURCE, "W1 막는 말 목록(모듈) = 검사의 목록");
  eq(["지출 커피 4500 취소", "수입 커피 4500 취소", "커피 4500 취소분", "커피 취소건 4500", "취소금액 15000", "커피 4500 취소 카드값", "커피 4500 취소 아님", "커피 4500 취소할게", "커피 4500 취소 예정",
    "커피 4500 취소 요청", "커피 4500 취소 신청", "커피 4500 취소중", "커피 4500 취소된"].map((text) => cancelEndAskV229167(text, "expense")),
    [false, false, false, false, false, false, false, false, false, false, false, false, false], "W1 판정 함수: 구분을 밝힌 글·뒤에 이름이 붙은 꼴·앞날·요청 꼴(취소가 끝나지 않은 글)은 아니다 — 앞 판처럼 지출");
  eq(["1. 커피 4500 취소", "- 커피 4500 취소", "커피 ４５００ 취소", "커피 4500 취소 ㅠㅠ", "커피 4500원 카드 취소", "어제 커피 4500 취소", "1. 취소 15000", "１. 취소 15000"].map((text) => cancelEndAskV229167(text, "expense")),
    [true, true, true, true, true, true, true, true], "W1 판정 함수: 줄머리 표식·전각 숫자·끝 ㅠ·결제수단·날짜 말은 떼고 본다");
  // 여러 건 글의 머리 구분(되묻기 답의 예문 꼴) — 두 판정이 묻는 조각만 그 구분으로 다시 읽는다
  const typesOf = (text) => { const list = parseMultipleTransactions(text, {}); return list.length ? list.map((r) => `${r.type}/${r.amount}`) : [`막음:${list.blocked?.reason ?? list.blocked?.message ?? ""}`]; };
  eq([typesOf("지출 점심 8000 커피 4500 취소"), typesOf("수입 점심 8000 커피 4500 취소"), typesOf("지출 점심 8000 환불 신청 15000"), typesOf("수입 점심 8000 환불 신청 15000"),
    typesOf("오늘 지출 커피 4500, 택시 8000 취소"), typesOf("지출 점심 8000 결제 취소 15000"), typesOf("지출\n커피 4500\n택시 8000 취소"),
    typesOf("수입 용돈 50000\n커피 4500"), typesOf("지출 점심 8000\n알바 80000")],
    [["expense/8000", "expense/4500"], ["income/8000", "income/4500"], ["expense/8000", "expense/15000"], ["income/8000", "income/15000"], ["막음:cancel_end"], ["막음:transaction_type_confirmation_required"],
      ["expense/4500", "expense/8000"], ["income/50000", "expense/4500"], ["expense/8000", "income/80000"]],
    "W1·W2 여러 건 글: 글이 구분으로 시작할 때만 묻는 조각을 그 구분으로(결제·승인 취소는 앞 판 그대로 묻는다 — 묻지 않는 조각은 앞 판 그대로)");
  // W3: 합계 말 — 조각 수·금액
  for (const [text, rows] of [...W3_POP, ...W3_KEEP].filter(([, rows]) => rows.length)) eq(parseMultipleTransactions(text, {}).map((r) => r.amount), rows.map((row) => Number(row.split("/").at(-4))), `W3 해석 ‘${text}’ 의 금액들`);
  // 카카오에서 묻는 둘: 해석기는 ‘=’ 합계를 버리고(합이 맞을 때) 합이 맞지 않는 합계는 남긴다 — 묻는 것은 안전망(맨 금액 조각·총액)이다
  eq([parseMultipleTransactions("김밥 3000 5000 = 8000", {}).map((r) => r.amount), parseMultipleTransactions("김밥 3000 5000 소계 9000", {}).map((r) => r.amount)], [[3000, 5000], [3000, 5000, 9000]], "W3 해석: 합이 맞을 때만 합계를 버린다");
  // W7: 모델 이름 뒤 금액 — 금액 조각(공용 금액 판정)
  eq(["아이폰 1550000", "갤럭시 1200000", "아이폰 15", "아이폰 1550000 2개", "아이폰 15 1550000", "아이폰 999", "아이폰 1000"].map((text) => moneyTokenSpans(text).map((span) => span.raw)),
    [["1550000"], ["1200000"], [], [], ["1550000"], [], ["1000"]], "W7 공용 금액 판정: 모델 이름 바로 뒤의 네 자리 이상 수는 글에 다른 수가 없을 때만 금액");
});

// ── 카카오 1:1 저장 행 ─────────────────────────────────────────────────────────────────────────────────────────────────
const KAKAO = new Map();
await section("W1~W7 카카오 1:1 저장 행", async () => {
  await fixture(async (fx) => {
    prepare(fx);
    const snap = snapshot(fx);
    restore(fx, snap);
    const cancelRef = (await say(fx, "결제 취소 15000")).text; // 앞 판부터의 type_cancel 답(같은 픽스처 — 답 글자는 K 갈래 몫이라 견주지 않는 곳에만 쓴다)
    let sent = 0;
    for (const text of W1_ASK) {
      restore(fx, snap);
      const got = await say(fx, text);
      KAKAO.set(text, got);
      sent += 1;
      ok(got.rows.length === 0 && !got.text.startsWith(MIXED_HEAD) && !/저장했/.test(got.text) && !/^(?:무슨 뜻인지|내용과 금액을)/.test(got.text) && /취소/.test(got.text),
        `W1 카카오 ‘${text}’ 는 저장하지 않고 취소 되묻기로 답한다 — 행 ${show(got.rows)} · 답 ${show(got.text.slice(0, 60))}`);
    }
    for (const text of W2_ASK) {
      restore(fx, snap);
      const got = await say(fx, text);
      KAKAO.set(text, got);
      sent += 1;
      eq([got.rows, got.text.startsWith(MIXED_HEAD), got.quick], [[], true, [`지출 ${text}`, `수입 ${text}`]], `W2 카카오 ‘${text}’ 는 저장하지 않고 구분을 되묻는다(단추 = 구분을 붙인 글 그대로)`);
    }
    for (const [name, table] of TABLES) {
      for (const [text, want] of table) {
        restore(fx, snap);
        const got = await say(fx, text);
        KAKAO.set(text, got);
        sent += 1;
        eq(got.rows, want, `${name} 카카오 ‘${text}’ 저장 행`);
      }
    }
    for (const [text, want, route] of ORDER) {
      restore(fx, snap);
      const got = await say(fx, text);
      KAKAO.set(text, got);
      sent += 1;
      const kind = got.rows.length ? "saved" : got.text.startsWith(MIXED_HEAD) ? "mixed" : got.text === cancelRef || (parseMultipleTransactions(text, {}).blocked?.reason === "cancel_end" && /취소/.test(got.text)) ? "cancel" : "other";
      eq([got.rows, kind], [want, route], `다른 되묻기와 겹친 글 ‘${text}’ — [저장 행, 답의 길] (답 ${show(got.text.slice(0, 50))})`);
    }
    ok(sent >= 280, `카카오 표 문장 수 ${sent}`);
    // 저장 구분 = 해석(모듈)의 구분(번들과 모듈이 같은 판정 — 저장된 문장 모두, 조각마다)
    const mismatched = [];
    for (const [text, got] of KAKAO) {
      if (!got.rows.length) continue;
      const pieces = parseMultipleTransactions(text, {});
      if (pieces.length !== got.rows.length || got.rows.some((row, index) => !row.startsWith(`${pieces[index].type === "income" ? "수입" : "지출"}/${pieces[index].category}/${pieces[index].amount}/`))) mismatched.push(text);
    }
    eq(mismatched, [], "카카오 저장 행의 구분·분류·금액 = 해석(모듈)의 결과");
    resetIsolate();
  });
});

// ── 되묻기 답의 예문·다시 보낸 글·반복 방지 ────────────────────────────────────────────────────────────────────────────────
await section("W1·W2 되묻기 뒤 다시 보낸 글", async () => {
  await fixture(async (fx) => {
    prepare(fx);
    const snap = snapshot(fx);
    // 글 전체 앞에 구분을 붙여 다시 보내면 그 구분으로 저장된다(한 건 글은 한 건, 여러 건 글은 조각마다 — 모두 그 구분)
    for (const text of [...W1_ASK, ...W2_ASK]) {
      for (const [lead, type] of [["지출", "지출"], ["수입", "수입"]]) {
        restore(fx, snap);
        const again = `${lead} ${text.replace(/^\d{1,2}[.)]\s+/, "")}`; // 줄머리 번호는 떼고 붙인다(‘지출 1. …’ 은 맨 금액 1원 되묻기 — 앞 판부터)
        const got = await say(fx, again);
        ok(got.rows.length >= 1 && got.rows.every((row) => row.startsWith(`${type}/`)), `되묻기 뒤 ‘${again}’ 는 ${type}으로 저장된다 — ${show(got.rows)} · 답 ${show(got.text.slice(0, 40))}`);
      }
    }
    for (const [first, again, want] of RESEND_MULTI) {
      restore(fx, snap);
      const asked = await say(fx, first);
      const saved = await say(fx, again, { gap: 20 });
      eq([asked.rows, saved.rows], [[], want], `여러 건 글 ‘${first}’ → 되묻기 → ‘${again}’ 는 조각마다 그 구분으로 저장된다(같은 되묻기가 되풀이되지 않는다)`);
    }
    // 답 글의 예문(‘…’ 안의 글 가운데 구분 낱말·환불로 시작하고 금액이 든 것)을 그대로 다시 보내면 저장된다 — 구분 되묻기(V22.9.126 글)·취소 되묻기(K 갈래가 고치는 글) 모두
    let examples = 0;
    for (const text of [...W1_ASK.slice(0, 12), ...W2_ASK.slice(0, 12), "결제 취소 15000"]) {
      restore(fx, snap);
      const asked = await say(fx, text);
      for (const example of [...asked.text.matchAll(/‘([^’]+)’/g)].map((m) => m[1]).filter((line) => /^(?:지출|수입|환불)\s/.test(line) && /\d/.test(line))) {
        restore(fx, snap);
        const got = await say(fx, example);
        examples += 1;
        ok(got.rows.length >= 1, `‘${text}’ 의 되묻기 답 예문 ‘${example}’ 를 그대로 보내면 저장된다 — ${show(got.rows)} · 답 ${show(got.text.slice(0, 40))}`);
      }
    }
    ok(examples >= 25, `다시 보낸 예문 수 ${examples}`);
    // 반복 방지: 되묻기 답은 반복 방지를 걸지 않는다 — 같은 글을 곧바로 다시 보내면 다시 묻고, 구분을 붙인 글은 곧바로 저장되며, 그 글을 또 보내도 한 건이다.
    for (const [text, lead] of [["커피 4500 취소", "지출"], ["환불 불가 15000", "수입"], ["취소 15000", "수입"]]) {
      restore(fx, snap);
      const one = await say(fx, text);
      const two = await say(fx, text, { gap: 2, keepGuards: true });
      const three = await say(fx, `${lead} ${text}`, { gap: 2, keepGuards: true });
      const four = await say(fx, `${lead} ${text}`, { gap: 2, keepGuards: true });
      eq([one.rows.length, two.rows.length, two.text === one.text, three.rows.length, four.rows.length], [0, 0, true, 1, 0], `반복: ‘${text}’ ×2 → ‘${lead} ${text}’ ×2 = 저장 한 건(되묻기는 반복 방지에 걸리지 않는다)`);
    }
    resetIsolate();
  });
});

// ── 엔티티·단톡방 ─────────────────────────────────────────────────────────────────────────────────────────────────────
await section("W1·W2 엔티티·단톡방", async () => {
  await fixture(async (fx) => {
    prepare(fx);
    const snap = snapshot(fx);
    // 카카오 요청이 구분 엔티티를 실어 오면 그 구분이다(결제·승인 취소 줄과 같다 — 해석이 엔티티 구분을 먼저 본다)
    for (const [text, params, want] of [["커피 4500 취소", { 거래구분: "지출" }, "지출/카페/간식/4500"], ["취소 15000", { 구분: "수입" }, "수입/기타수입/15000"], ["환불 불가 15000", { 거래구분: "지출" }, "지출/기타지출/15000"],
      ["환불 신청 15000", { type: "수입" }, "수입/환급/15000"]]) {
      restore(fx, snap);
      const got = await say(fx, text, { params });
      eq(got.rows.map((row) => row.split("/").slice(0, -3).join("/")), [want], `엔티티 구분 ${show(params)} 의 ‘${text}’ 는 그 구분으로 저장된다`);
    }
    restore(fx, snap);
    const room = hex("room");
    const linked = await say(fx, "단톡방 연결 HOME2265", { room });
    ok(/연결/.test(linked.text), `단톡방 연결: ${linked.text.slice(0, 60)}`);
    const roomSnap = snapshot(fx);
    for (const text of ["커피 4500 취소", "취소 15000", "주문취소 15000", "커피 4500, 택시 8000 취소", "환불 불가 15000", "환불 신청 15000", "환불 불가 상품 30000", "취소 수수료 3000", "환불 15000",
      "김밥 3000 떡볶이 5000 소계 8000", "게임 샀어 50000", "장학금 500000", "이사 450000", "아이폰 1550000", "아이폰 15"]) {
      restore(fx, roomSnap);
      const got = await say(fx, `@말해가계부 ${text}`, { room });
      ok(KAKAO.has(text), `단톡방 문장 ‘${text}’ 는 1:1 표에 있다`);
      eq(got.rows, KAKAO.get(text)?.rows ?? null, `단톡방 ‘${text}’ 저장 행 = 1:1`);
      if (W2_ASK.includes(text)) ok(got.text.startsWith(MIXED_HEAD), `단톡방 ‘${text}’ 는 구분을 되묻는다 — ${got.text.slice(0, 40)}`);
    }
    resetIsolate();
  });
});

// ── 웹 빠른 입력(홈 셸·홈 스크립트 자산의 잇는 줄 그대로 — 가짜 브라우저) ─────────────────────────────────────────────────────────
const WEB_FNS = ["parseKoreanAmount", "abNorm", "detectQuickType", "detectQuickPayment", "inferQuickCategory", "stripQuickMemo", "quickInputDate", "incomeNounEndV229166", "quickLoanInterestIncome",
  "foreignCurrencyAmountIn", "quickAmountFieldState", "normalizeInputText", "foldInputWidth", "joinSpacedKoreanAmount", "inputPaymentPatterns", "parseMobileAmountText", "moneyTokenSpans",
  "transactionTypeFromText", "detectInputPayment", "cleanInputMemo", "inferInputCategory", "quickAmountCount", "explicitDateIntent", "cancelEndAskV229167"];
const WEB_WIRING = "{amount:parseKoreanAmount,date:quickInputDate,type:detectQuickType,payment:detectQuickPayment,category:inferQuickCategory,memo:stripQuickMemo,sync:abQuickSyncMore}";
await section("W1·W2·W5·W7 웹 빠른 입력 = 카카오", async () => {
  const shell = (await assetText(MOBILE_HOME_SHELL_JS_ASSET_PATH)).text, script = (await assetText(MOBILE_HOME_JS_ASSET_PATH)).text;
  const exprAfter = (source, marker) => {
    const at = source.indexOf(marker);
    if (at < 0) throw new Error(`자산에 ${marker} 이 없다`);
    const node = parseExpressionAt(source, at + marker.length, { ecmaVersion: "latest" });
    return { node, text: source.slice(node.start, node.end) };
  };
  const prelude = `var window=globalThis;window.addEventListener=function(){};window.removeEventListener=function(){};window.AB_CATEGORY_RULES=${exprAfter(shell, "window.AB_CATEGORY_RULES=").text};`
    + `window.AB_TYPE_HINTS=${exprAfter(shell, "window.AB_TYPE_HINTS=").text};var quickRules=(window.AB_CATEGORY_RULES||[]);function abQuickSyncMore(){}`;
  for (const [label, source] of [["홈 셸", shell], ["홈 스크립트", script]]) {
    const top = new Set(parse(source, { ecmaVersion: "latest" }).body.filter((node) => node.type === "FunctionDeclaration").map((node) => node.id.name));
    eq(["cancelEndAskV229167", "transactionTypeFromText", "moneyTokenSpans", "cleanInputMemo", "detectInputPayment", "normalizeInputText", "foldInputWidth", "foreignCurrencyAmountIn"].filter((name) => !top.has(name)), [],
      `자산 ${label}: 판정 함수와 그 함수가 부르는 함수가 맨 위 선언이다(조종 코드가 typeof 로 찾는다)`);
    ok(source.includes(cancelEndAskV229167.toString()) && source.includes(transactionTypeFromText.toString()) && source.includes(moneyTokenSpans.toString()), `자산 ${label}: 판정 함수 셋이 서버와 같은 글 그대로 실린다`);
    const wiring = exprAfter(source, "var abSmartState = ");
    eq(source.slice(wiring.node.arguments[0].start, wiring.node.arguments[0].end), WEB_WIRING, `자산 ${label}: 조종 코드에 잇는 함수들`);
    const functions = WEB_FNS.map((name) => fromAsset(source, name)).join("\n");
    const quickPage = () => {
      const browser = createInputBrowser({ now: Date.parse("2026-12-09T10:03:00+09:00") });
      const submit = browser.element("button", { class: "quickSubmit", type: "submit" }, browser.form);
      browser.run(prelude);
      browser.run(functions);
      browser.run(`var abSmartState = ${wiring.text};`);
      const f = browser.fields;
      return {
        browser, submit,
        type(text) { browser.smart.value = text; browser.run("abSmartState.apply(false)"); },
        block: () => f.after.getAttribute?.("data-ab-quick-block") ?? f.after.attributes?.["data-ab-quick-block"] ?? "",
        after: () => String(f.after.textContent || ""),
        state: () => ({ type: f.income.checked ? "수입" : "지출", amount: String(f.amountInput.value).replace(/,/g, ""), category: f.catInput.value }),
        submits: () => browser.fire(browser.form, "submit"),
        choose(kind) { f.income.checked = kind === "income"; f.expense.checked = kind !== "income"; browser.fire(kind === "income" ? f.income : f.expense, "change"); },
        restore(text, manual, { amount = "15,000", income = false } = {}) {
          browser.element("input", { id: "rawTextInput", type: "hidden", name: "raw_text" }, browser.form).value = text;
          f.amountInput.value = amount; f.memoInput.value = "메모";
          if (income) { f.expense.checked = false; f.income.checked = true; }
          browser.fire(browser.form, "ab:quick-restore", { detail: { manual } });
        },
      };
    };
    const multi = (text) => parseMultipleTransactions(`지출 ${text}`, {}).length > 1;
    for (const text of W1_ASK) {
      const p = quickPage();
      p.type(text);
      if (multi(text)) { eq([p.block(), p.submits()], ["split", false], `${label} 웹 ‘${text}’(금액 둘) 은 한 건씩 나누게 한다`); continue; }
      eq([p.block(), p.after(), p.submits()], ["type", WEB_CANCEL_END, false], `${label} 웹 ‘${text}’ 은 구분을 직접 고르게 하고 저장을 막는다`);
    }
    for (const text of ["결제 취소 15000", "승인취소 15000"]) {
      const p = quickPage();
      p.type(text);
      eq([p.block(), p.after(), p.submits()], ["type", WEB_CANCEL, false], `${label} 웹 ‘${text}’ 은 앞 판 그대로 결제·승인 취소 안내`);
    }
    for (const text of W2_ASK) {
      const p = quickPage();
      p.type(text);
      eq([p.block(), p.after(), p.submits(), p.state().type], ["type", WEB_REFUND, false, "수입"], `${label} 웹 ‘${text}’ 은 구분을 직접 고르게 하고 저장을 막는다(처음 고른 구분은 앞 판처럼 수입)`);
    }
    // 그대로인 글: 구분 안내 없음 · 구분·금액 = 카카오 저장(한 건 글)
    for (const [text, want] of [...W1_KEEP, ...W2_KEEP, ...W5_INCOME, ...W5_KEEP, ...W7_AMOUNT, ...W7_KEEP].filter(([text, rows]) => rows.length === 1 && !multi(text))) {
      const p = quickPage();
      p.type(text);
      const cells = want[0].split("/"), kind = cells[0], amount = cells.at(-4); // 행 = 구분/분류(‘/’ 가 들 수 있다)/금액/날짜/메모/결제수단
      eq([p.block() === "type", p.state().type, p.state().amount], [false, kind, amount], `${label} 웹 ‘${text}’ 은 구분을 묻지 않고 카카오와 같은 구분·금액이다`);
    }
    for (const [text] of W7_KEEP.filter(([, rows]) => !rows.length)) {
      const p = quickPage();
      p.type(text);
      ok(p.state().amount === "" || p.block() === "split", `${label} 웹 ‘${text}’ 은 금액을 채우지 않는다(카카오도 저장하지 않는다) — 금액 ${p.state().amount} · 막음 ${p.block()}`);
    }
    // 구분을 직접 고르면 저장할 수 있다
    for (const [text, kind] of [["커피 4500 취소", "expense"], ["취소 15000", "income"], ["환불 불가 15000", "expense"], ["환불 신청 15000", "income"]]) {
      const p = quickPage();
      p.type(text);
      p.choose(kind);
      eq([p.block(), p.submit.disabled, p.submits()], ["", false, true], `${label} 웹 ‘${text}’ 은 구분(${kind})을 직접 고르면 저장할 수 있다`);
    }
    // 임시저장 되살리기: 숨은 원문 칸의 글 그대로 판정한다 — 손 구분 표시가 없으면 묻고, 있으면 묻지 않는다(줄머리 표식·전각 글자도 미리 보기와 같은 글로 본다)
    for (const [text, income, message] of [["커피 4500 취소", false, WEB_CANCEL_END], ["1. 커피 4500 취소", false, WEB_CANCEL_END], ["환불 불가 15000", true, WEB_REFUND], ["- 환불 신청 15000", true, WEB_REFUND],
      ["환불 신청 １５０００", true, WEB_REFUND]]) {
      for (const manual of [{}, { type: "1" }]) {
        const p = quickPage();
        p.restore(text, manual, { income });
        eq([p.block(), manual.type ? "" : p.after()], manual.type ? ["", ""] : ["type", message], `${label} 임시저장에서 되살린 ‘${text}’(손 표시 ${show(manual)}) — [막는 까닭, 안내]`);
      }
    }
    for (const text of ["취소 수수료 3000", "환불 15000", "환불 불가 상품 30000"]) {
      const p = quickPage();
      p.restore(text, {}, { income: text === "환불 15000" });
      ok(p.block() !== "type", `${label} 임시저장에서 되살린 ‘${text}’ 은 구분을 묻지 않는다(${p.block()})`);
    }
  }
});

// ── 웹 분류 요청·웹 저장(서버) ─────────────────────────────────────────────────────────────────────────────────────────
await section("W1·W2·W4·W5·W6 웹 분류 요청·웹 저장", async () => {
  await fixture(async (fx) => {
    prepare(fx);
    const cat = (rows) => rows[0].split("/").slice(1, -4).join("/");
    for (const [text, rows] of [...W4_COVER, ...W6_WORDS]) eq(await classify(fx, text, "expense"), cat(rows), `웹 분류 요청(지출) ‘${text}’ = 카카오 분류`);
    for (const [text, rows] of W5_INCOME) eq(await classify(fx, text, "income"), cat(rows), `웹 분류 요청(수입) ‘${text}’ = 카카오 분류`);
    const cases = [
      [{ raw_text: "커피 4500 취소", amount: "4500", memo: "커피 취소" }, "", SERVER_CANCEL_ERR],
      [{ raw_text: "1. 취소 15000", amount: "15000", memo: "취소" }, "", SERVER_CANCEL_ERR],
      [{ raw_text: "주문취소 15000", amount: "15000", memo: "주문취소" }, "", SERVER_CANCEL_ERR],
      [{ raw_text: "커피 4500 취소", amount: "4500", memo: "커피 취소", quick_manual_type: "1" }, "expense/카페/간식/4500", ""],
      [{ raw_text: "커피 4500 취소", amount: "4500", memo: "커피 취소", type: "income" }, "income/기타수입/4500", ""],
      [{ raw_text: "결제 취소 15000", amount: "15000", memo: "결제 취소" }, "", SERVER_CANCEL_ERR],
      [{ raw_text: "취소 수수료 3000", amount: "3000", memo: "취소 수수료" }, "expense/세금/수수료/3000", ""],
      [{ raw_text: "지출 커피 4500 취소", amount: "4500", memo: "커피 취소" }, "expense/카페/간식/4500", ""],
      [{ raw_text: "환불 불가 15000", amount: "15000", memo: "환불 불가", type: "income" }, "", "refund_type_required"],
      [{ raw_text: "환불 신청 15000", amount: "15000", memo: "환불 신청", type: "expense" }, "", "refund_type_required"],
      [{ raw_text: "- 환불 대기 15000", amount: "15000", memo: "환불 대기", type: "income" }, "", "refund_type_required"],
      [{ raw_text: "환불 불가 15000", amount: "15000", memo: "환불 불가", type: "income", quick_manual_type: "1" }, "income/환급/15000", ""],
      [{ raw_text: "환불 신청 15000", amount: "15000", memo: "환불 신청", type: "expense", quick_manual_type: "1" }, "expense/기타지출/15000", ""],
      [{ raw_text: "환불 15000", amount: "15000", memo: "환불", type: "income" }, "income/환급/15000", ""],
      [{ raw_text: "환불 불가 상품 30000", amount: "30000", memo: "환불 불가 상품" }, "expense/기타지출/30000", ""],
    ];
    for (const [fields, saved, err] of cases) {
      const r = await webSave(fx, fields);
      eq([r.saved, r.err], [saved, err], `웹 저장 ‘${fields.raw_text}’(구분 ${fields.type || "expense"}, 손 구분 ${fields.quick_manual_type || "0"})`);
      if (err) {
        const shown = await page(fx, r.location.replace(BASE, ""));
        ok(String(shown.html).includes(formatMessage(err)), `막은 저장의 화면에 안내가 보인다(‘${formatMessage(err).slice(0, 30)}…’)`);
      }
    }
    // 통합(Claude): refund_type_required 의 글을 reply-texts 에 넣었다 — 일반 안내(‘요청을 처리하지 못했습니다 …’)가 아니라 이 막음의 까닭과 할 일을 보인다.
    ok(/진행 중인 내역/.test(formatMessage("refund_type_required")) && /직접 선택/.test(formatMessage("refund_type_required")) && !/요청을 처리하지 못했습니다/.test(formatMessage("refund_type_required")), "W2 웹 저장 막음의 안내 글(refund_type_required)");
    resetIsolate();
  });
});

// ── 웹 가져오기(붙여 넣은 글) ──────────────────────────────────────────────────────────────────────────────────────────
// 가져오기는 해석의 저장 행을 읽고 되묻기 표식은 보지 않는다(예전 그대로) — 취소 말은 가져오기 제 확인 표시(확인 필요)를 단다. ‘환불 불가 15000원’ 은 예전처럼 수입 [환급] 이다(기록의 남은 위험).
await section("웹 가져오기(글 줄)", async () => {
  const UID = "11111111-1111-4111-8111-111111111111", OTHER = "22222222-2222-4222-8222-222222222222"; // 가져오기는 uuid 가 아닌 user_id 를 지운다
  const result = await fixture(async (fx) => {
    for (const [name, rows] of Object.entries(fx.db)) if (Array.isArray(rows)) fx.db[name] = JSON.parse(JSON.stringify(rows).replaceAll("user-bin", UID).replaceAll("user-wifi", OTHER));
    fx.cookie = await fx.cookieFor(UID);
    fx.db.__import_rpc_available = true;
    setNow("2026-12-09", "10:00");
    const before = new Set(fx.db.transactions.map((row) => row.id));
    const text = ["취소 15000원", "커피 4500원 취소", "환불 불가 15000원", "환불 불가 상품 30000원", "게임 샀어 50000원", "장학금 50만원", "고정비 50만원", "아이폰 1550000", "점심 8000원"].join("\n");
    const preview = await post(fx, "/my/import", { import_action: "preview", household_id: "house-home", month: "2026-12", csv_text: text, skip_duplicates: "1" });
    const token = preview.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "";
    const ready = token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).ready || [] : [];
    const shown = ready.map((entry) => `${entry.row?.type}/${entry.row?.category}/${entry.row?.amount}/${entry.row?.memo}/${entry.row?.payment_method || ""}${entry.needs_confirmation ? "/확인 필요" : ""}`);
    const values = new URLSearchParams({ import_action: "commit", import_token: token, household_id: "house-home", month: "2026-12" });
    for (const entry of ready) values.append("selected_rows", String(entry.row_number));
    const saved = await post(fx, "/my/import", values);
    const stored = fx.db.transactions.filter((row) => !before.has(row.id)).map((row) => `${row.type}/${row.category}/${row.amount}/${row.memo}/${row.payment_method || ""}`);
    resetIsolate();
    return { status: [preview.status, saved.status], shown, stored };
  });
  eq(result.status, [200, 200], "가져오기 미리 보기·저장 응답");
  eq(result.shown, ["expense/기타지출/15000/취소//확인 필요", "expense/카페/간식/4500/커피 취소//확인 필요", "income/환급/15000/환불 불가/", "expense/기타지출/30000/환불 불가 상품/",
    "expense/문화/여가/50000/게임/", "income/기타수입/500000/장학금/", "expense/기타지출/500000/고정비/", "expense/쇼핑/1550000/아이폰/", "expense/외식/8000/점심/"],
    "가져오기 글 줄: 해석의 저장 행(이 판의 분류·구분·금액) · 취소 말은 확인 필요 · 환불 부정 꼴은 예전처럼 수입");
  eq(result.stored, result.shown.map((line) => line.replace("/확인 필요", "")), "가져오기 글 줄: 고른 줄이 미리 보기와 같은 구분·분류로 저장된다");
});

// ── 낱말 목록(모듈 글) ─────────────────────────────────────────────────────────────────────────────────────────────────
await section("W5·W6 낱말 목록", () => {
  eq(literalOf(RULES_TEXT, "CATEGORY_WORDS_V229167"), [["주거/월세", { tail: ["이사"] }]], "W6 끝말 표(모듈 글) = 주거/월세의 ‘이사’ 하나");
  const fallback = literalOf(RULES_TEXT, "CATEGORY_FALLBACK_WORDS_V229167");
  eq(fallback, [
    ["income", "급여", { words: ["근로소득"], ends: ["임금", "떡값"] }],
    ["income", "부업/매출", { words: ["출연료"], exact: ["인세"] }],
    ["expense", "장보기", { words: ["요거트", "요구르트"], exact: ["두부"], except: ["두부외상", "두부 외상", "두부ct", "두부 ct", "두부mri", "두부 mri"] }],
    ["expense", "생활용품", { words: ["정수기"], exact: ["tv", "티비"] }],
    ["expense", "운동", { words: ["태권도"] }],
    ["expense", "쇼핑", { words: ["맥북", "애플워치"] }],
    ["expense", "문화/여가", { words: ["닌텐도"] }],
    ["expense", "세금/수수료", { words: ["위약금"] }],
  ], "W6 서버 낱말 표(모듈 글) = 검사의 표");
  // 낱말마다 그 낱말로 분류가 정해지는 문장이 표에 있다(카카오 저장 행 — 앞 판은 기타)
  const sentences = [...W6_WORDS, ...W5_INCOME].map(([text]) => text.toLowerCase());
  const words = fallback.flatMap(([, , add]) => [...(add.words || []), ...(add.ends || []), ...(add.exact || [])]);
  eq(words.filter((word) => !sentences.some((text) => text.includes(word))), [], "W6 서버 낱말마다 표에 그 낱말의 문장이 있다");
  // W5 받은 돈 이름: 낱말마다 ‘이름 50000’ 은 수입, 이웃 꼴·주는 쪽은 지출(해석 — 표는 카카오 저장 행이 본다)
  for (const noun of ["장학금", "국가장학금", "근로소득", "임금", "사례금", "출연료", "인세", "상금", "포상금", "떡값", "기초연금"]) {
    eq(parseTransaction(`${noun} 50000`, {}).type, "income", `W5 해석 ‘${noun} 50000’ 은 수입`);
  }
  eq(["비상금 50000", "보상금 50000", "배상금 50000", "변상금 50000", "법인세 50000", "직원 임금 50000", "강사 사례금 50000", "임금 체불 50000", "장학금 냈어 50000", "부모님 떡값 50000", "친구 사례금 50000", "경비실 떡값 50000", "주례 사례금 50000"].map((text) => parseTransaction(text, {}).type),
    ["expense", "expense", "expense", "expense", "expense", "expense", "expense", "expense", "expense", "expense", "expense", "expense", "expense"],
    "W5 해석: 받은 돈 이름이 아닌 이웃 꼴·주는 쪽·쓰는 말, 받는 쪽 이름이 아닌 말이 붙은 떡값·사례금은 지출");
  incomeNounEndV229166("장학금 50000");
  ok(["장학금", "근로소득", "임금", "사례금", "출연료", "인세", "상금", "떡값", "기초연금"].every((noun) => incomeNounEndV229166.re.hint.source.includes(noun) && incomeNounEndV229166.re.noun.source.includes(noun)), "W5 받은 돈 이름이 판정 함수의 낱말 목록(hint·noun)에 있다");
});

// ── 자산 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
await section("W8 자산 주소", async () => {
  const BUDGET = literalOf(moduleText("client/lucian-d-budget.js"), "BUDGET_PREVIEW_JS_PATH");
  eq([AB_CATEGORY_RULES_ASSET_PATH, MOBILE_HOME_SHELL_JS_ASSET_PATH, MOBILE_HOME_JS_ASSET_PATH, BUDGET],
    ["/assets/ab-category-rules-v229167.js", "/assets/mobile-home-shell-v229167.js", "/assets/mobile-home-v229167.js", "/assets/accountbook-budget-preview-v229167.js"], "자산 새 주소 넷");
  const OLD = [["/assets/ab-category-rules-v229166.js", 12923, "fb6a6b96eb55c2d676097d966e6739616d374444da2908f3c62621c0580c1cec"],
    ["/assets/mobile-home-shell-v229166.js", 141500, "a10d2551fe416e0aea1c41a8c44772fd59e6f162dcc8188c51e94de51716fdb5"],
    ["/assets/mobile-home-v229166.js", 126119, "b1a58dac6a0031e8544a131bf5bda2bc4f54f7cf3b11c3499c5b6c7cc7b2fba4"],
    ["/assets/accountbook-budget-preview-v229160.js", 36707, "105765f9c2065968af5b67a3e9188c3f9433a787918a2789de7b537d06953282"]];
  for (const [path, bytes, hash] of OLD) {
    const old = await assetText(path);
    eq([old.status, Buffer.byteLength(old.text), sha(old.text), old.cache], [200, bytes, hash, "public, max-age=31536000, immutable"], `자산 옛 주소 ${path} 는 운영 바이트 그대로`);
    ok(!old.text.includes("cancelEndAskV229167") && !old.text.includes('"tail":["이사"]'), `자산 옛 주소 ${path} 에는 이 판의 함수·낱말이 없다`);
  }
  for (const path of [AB_CATEGORY_RULES_ASSET_PATH, MOBILE_HOME_SHELL_JS_ASSET_PATH, MOBILE_HOME_JS_ASSET_PATH, BUDGET]) {
    const fresh = await assetText(path);
    eq([fresh.status, fresh.cache, fresh.etag], [200, "public, max-age=31536000, immutable", `"${path.slice(8).replace(/\.js$/, "-js")}"`], `자산 새 주소 ${path}`);
  }
  ok((await assetText(BUDGET)).text.includes(moneyTokenSpans.toString()), "자산 예산 미리 보기: 공용 금액 판정(모델 이름 뒤 금액)이 서버와 같은 글 그대로 실린다");
  ok((await assetText(AB_CATEGORY_RULES_ASSET_PATH)).text.includes('"tail":["이사"]'), "자산 분류 규칙: 주거/월세의 끝말 ‘이사’");
  await fixture(async (fx) => {
    const home = await page(fx, "/app?household_id=house-home&month=2026-07");
    ok(String(home.html).includes(`src="${MOBILE_HOME_SHELL_JS_ASSET_PATH}"`) && !String(home.html).includes("mobile-home-shell-v229166.js"), "자산 홈 화면은 새 홈 셸 주소를 부른다");
  });
});

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
console.log(`‘취소’ 끝말·‘환불’ 부정과 대기·합계 말·산 말 분류·받은 돈 이름·흔한 낱말·모델 이름 뒤 금액·웹 자산(해석·카카오 1:1·단톡방·되묻기 예문·반복 방지·웹 빠른 입력·웹 분류와 저장·가져오기·자산 주소)${ABSENT ? " — 분류 표 부재 모드" : ""} (${checks} checks)`);
