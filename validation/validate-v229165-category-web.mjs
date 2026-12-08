// 분류 낱말·웹 자산 검사(AGY 검토 확인 12-07 의 분류·웹 지적 — V164:F-24~F-27). 앱 요청 단위: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-08(월) 12:00 KST.
//  W1 흔한 지출 낱말(분류 규칙 표 CATEGORY_WORDS_V229165 — 짧은 말은 exact)과 분류 이름을 그대로 보낸 기록(‘식비 12000’ = 식비 — 메모가 그 이름 한 낱말일 때만).
//     결정 대기 칸(PT·회비·용돈·카드값·할부·계약금·삼김)과 두 뜻 낱말(물·충전·사진·오토바이·차)은 앞 판 그대로다. 담배는 편의점이다(사용자 결정 — 부분 일치, 담뱃값·담뱃갑 따로).
//  W2 기본 규칙이 기타일 때 다듬은 메모로 한 번 더 본다 — 그 분류의 exact 낱말이 원문에서는 붙은 말 때문에 맞지 않고 메모에서는 맞을 때만(‘CU에서’·‘우유2800원’).
//     막아 둔 낱말(농협체크·우유니·kt위즈·알리오올리오)은 그대로다. 카카오 저장·웹 분류 요청·웹 저장이 같은 분류기다.
//  W3 기억한 키워드의 부분 일치는 기본 분류가 기타일 때만(‘하늘공원 주차’ = 차량관리, ‘하늘 5000원’·‘하늘정원 5000원’ = 기억한 분류). 예외: 키워드 바로 뒤에
//     비·값·료·세 한 글자만 붙은 낱말(‘알바비’·‘커피값’)은 바탕처럼 키워드가 먼저다 — 그 꼴에 맞은 키워드끼리만 견준다(Codex 처음 검토 ⑬), 조사 목록은 온전한 낱말
//     판정과 같다(⑮ ‘과·와’). 웹 분류는 카카오와 같은 다듬은 메모로 본다(⑭), 결제수단 말의 카드사·은행 이름으로만 나온 키워드(‘농협체크’ 의 ‘농협’)는 보지 않는다.
//     같은 표를 카카오 저장·웹 분류 요청·웹 저장 세 길로 본다(㉔ — 카드는 키워드 기억으로 만들어 두 모드에서 같은 카드 목록).
//  W4 거래내역 빠른 검색은 행에 지금 보이는 글만 찾는다(보이는 제목 한 벌·분류·결제수단·지출자 이름 줄·금액 — 금액은 가리기를 끈 때만. 화면 읽기 전용 글·숨긴 제목·
//     ‘새로’ 표는 빼고, 가리기를 바꾸면 다시 거른다). 칸(제목·분류 줄·금액)을 넘어 이어 맞지 않는다(⑳ ‘주유교통’).
//  W5 웹 빠른 입력·웹 저장의 외화 금액(기호·코드·띄어 쓴 통화 낱말·한 글자 한글 수 + 통화 낱말·통화 낱말 + 서술 어미, 따옴표·괄호 제목 속 통화 낱말은 빼고)과
//     대출 꼴 이자(수입으로 읽힌 것 — 구분 고르기, 받는 방향이 분명할 때만 묻지 않음). 기대값은 문장마다 따로 정한 동작이다(㉕ — 판정 함수·카카오 판정이 아니다):
//     외화·물을 이자면 빠른 입력이 저장을 막고 서버도 손 값 없이는 거절해 행이 늘지 않는다. 카카오 답은 이 검사가 보는 몇 줄만 앞 판 그대로다.
//  자산: 바뀐 세 주소만 v229165(분류 규칙·홈 셸·홈 스크립트), 옛 주소는 운영 바이트 그대로.
// 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import vm from "node:vm";
import { isDeepStrictEqual } from "node:util";
import { parseExpressionAt } from "../tools/vendor/acorn.mjs";
import { app, BASE, ctx, fixture, page, post, api, putSetting } from "./lib-audit-v22934.mjs";
import { createInputBrowser } from "./lib-lucian-a-browser.mjs";
import { bodyOf, createWindow } from "./lib-fake-dom-v229160.mjs";
import { DEFAULT_CATEGORIES } from "../src/modules/admin/dashboard-fragments.js";
import { foreignCurrencyAmountIn } from "../src/modules/client/shared-input-nlu.js";
import { quickLoanInterestIncome } from "../src/modules/client/shared-input-parsers.js";
import { formatMessage } from "../src/modules/kakao/reply-texts.js";

let checks = 0;
const failures = [];
const show = (value) => { try { return String(JSON.stringify(value)).slice(0, 300); } catch (_) { return String(value).slice(0, 300); } };
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { checks += 1; if (!isDeepStrictEqual(actual, expected)) failures.push(`${msg} — 실제 ${show(actual)} · 기대 ${show(expected)}`); }
const section = async (name, task) => { try { await task(); } catch (error) { failures.push(`${name}: 예외 ${String(error?.stack || error).split("\n").slice(0, 3).join(" / ")}`); } };

const SECRET = "validate-v229165-category-web-secret";
const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home 소유자) — 1:1 은 house-home 을 고른 상태로 둔다
const hex = (label) => crypto.createHash("sha256").update(`v229165-category-web-${label}`).digest("hex");
const GUARDS = ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"];
const KEEP_GLOBALS = new Set(["__AB_QA_FIXED_NOW_MS", "__AB_CATEGORY_TABLE_ABSENT_UNTIL"]);
const resetIsolate = () => { for (const name of Object.keys(globalThis)) { if (!name.startsWith("__AB_") || KEEP_GLOBALS.has(name)) continue; const v = globalThis[name]; if (v instanceof Map || v instanceof Set) v.clear(); else if (Array.isArray(v)) v.length = 0; } };
const setNow = (ymd, hm) => { globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${ymd}T${hm}:00+09:00`); };

async function say(fx, utterance, { user = BIN, room = "", gap = 180 } = {}) {
  for (const name of GUARDS) globalThis[name]?.clear?.();
  globalThis.__AB_QA_FIXED_NOW_MS += gap * 1000;
  const before = new Set(fx.db.transactions.map((row) => row.id));
  const jobs = [];
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const response = await app.fetch(new Request(`${BASE}/skill`, { method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
    body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }) }),
    fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const data = await response.json().catch(() => ({}));
  for (let round = 0; round < 8 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  const added = fx.db.transactions.filter((row) => !before.has(row.id));
  const text = (data?.template?.outputs || []).map((o) => o.simpleText?.text || o.textCard?.description || o.basicCard?.description || "").join("\n");
  return { added, text, saved: added.map((row) => `${row.type}/${row.category}`).join(",") };
}
const classify = async (fx, raw, type = "expense") => (await api(fx, "/u/api/input-classification", "POST", { household_id: "house-home", type, raw_text: raw, memo: "" })).data?.category ?? "(실패)";
let webDay = 0;
async function webSave(fx, fields) {
  // 저장마다 다른 날(2026-01-02 부터 하루씩 — 달이 넘어가도 맞는 날짜)에 넣어 같은 날 같은 기록 막기에 걸리지 않게 한다.
  webDay += 1;
  const day = new Date(Date.UTC(2026, 0, 1) + webDay * 86400000).toISOString().slice(0, 10);
  const before = new Set(fx.db.transactions.map((row) => row.id));
  const response = await post(fx, "/admin/transactions", { household_id: "house-home", month: day.slice(0, 7), transaction_date: day, type: "expense", category: "",
    payment_method: "", return_to: "/app?household_id=house-home&month=2026-11", quick_manual_amount: "0", quick_manual_date: "0", quick_manual_category: "0", quick_manual_payment: "0",
    quick_manual_memo: "0", quick_manual_type: "0", ...fields });
  const added = fx.db.transactions.filter((row) => !before.has(row.id));
  const err = (/[?&]err=([^&#]*)/.exec(response.location) || [])[1] || "";
  return { status: response.status, location: response.location, added, err: decodeURIComponent(err), saved: added.map((row) => `${row.type}/${row.category}/${row.amount}`).join(",") };
}
const assetText = async (path) => {
  const response = await app.fetch(new Request(`${BASE}${path}`), {}, ctx);
  return { status: response.status, etag: response.headers.get("etag") || "", cache: response.headers.get("cache-control") || "", text: await response.text() };
};
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const fromAsset = (source, name) => {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`자산에 ${name} 이 없다`);
  const node = parseExpressionAt(source, start, { ecmaVersion: "latest" });
  return source.slice(node.start, node.end);
};

// ── W1 낱말 표: 1:1 카카오 저장 ───────────────────────────────────────────────
// [문장, 기대 분류]. 앞쪽은 막혀 있던 물건 이름·낱말 속 낱말, 뒤쪽은 흔한 지출 낱말(짧은 말은 exact)이다.
const W1_WORDS = [
  ["운동화 89000원", "의류/잡화"], ["참기름 9000원", "장보기"], ["들기름 12000원", "장보기"], ["충전기 15000원", "생활용품"], ["휴대폰 충전기 15000원", "통신비"],
  ["키즈카페 15000원", "육아/자녀"], ["애견카페 8000원", "반려동물"], ["애견미용 40000원", "반려동물"], ["스터디카페 6000원", "교육/학습"], ["당근마켓 20000원", "쇼핑"],
  ["하이마트 300000원", "생활용품"], ["연금복권 5000원", "문화/여가"], ["bhc 20000원", "외식"], ["BBQ 23000원", "외식"], ["청바지 39000원", "의류/잡화"], ["씨유 3000원", "편의점"],
  ["땡겨요 15000원", "배달"], ["챗gpt 29000원", "구독"], ["GPT 구독 29000원", "구독"], ["독서실 120000원", "교육/학습"], ["펫샵 30000원", "반려동물"], ["번개장터 25000원", "쇼핑"],
  ["아아 4500원", "카페/간식"], ["아아 두잔 9000원", "카페/간식"], ["카스테라 6000원", "카페/간식"], ["핫바 2000원", "카페/간식"], ["베라 8000원", "카페/간식"], ["빼빼로 1500원", "카페/간식"],
  ["엽떡 16000원", "외식"], ["한솥 5500원", "외식"], ["육회 25000원", "외식"], ["죽 9000원", "외식"], ["바베큐 30000원", "외식"], ["바비큐 31000원", "외식"],
  ["바나나 3000원", "장보기"], ["사과 10000원", "장보기"], ["유니클로 39000원", "의류/잡화"], ["반지 120000원", "의류/잡화"], ["키보드 89000원", "쇼핑"],
  ["피씨방 5000원", "문화/여가"], ["피방 3000원", "문화/여가"], ["인형뽑기 2000원", "문화/여가"], ["로벅스 10000원", "문화/여가"], ["로블록스 15000원", "문화/여가"], ["문화생활 20000원", "문화/여가"],
  ["부조금 50000원", "경조사/선물"], ["관장약 5000원", "약국"], ["피임약 12000원", "약국"], ["콘돔 9000원", "생활용품"], ["핫팩 3100원", "생활용품"], ["저금 100000원", "저축/투자"],
  ["저금했음 200000원", "저축/투자"], ["차량관리 비용 50000원", "차량관리"], ["주거비 500000원", "주거/월세"], ["파스타 12000원", "외식"], ["육회비빔밥 12000원", "외식"],
  ["담배 4500원", "편의점"], ["담배값 4510원", "편의점"], ["담뱃값 4520원", "편의점"], ["담뱃갑 4530원", "편의점"], ["전자담배 액상 25000원", "편의점"], ["편의점 담배 4540원", "편의점"],
];
// 새 낱말이 들어 있지만 그 분류가 아닌 말(짧은 말은 exact·except): 기대 분류는 앞 판과 같다.
const W1_GUARDS = [
  ["반지하 월세 500000원", "주거/월세"], ["사과문 출력 2000원", "기타지출"], ["죽전역 택시 15000원", "택시"], ["체육회비 30000원", "기타지출"], ["교육회 교재 20000원", "교육/학습"],
  ["베라크루즈 주유 50000원", "주유/충전"], ["피방수 공사 300000원", "기타지출"], ["저금리 대출 수수료 10000원", "대출/이자"], ["아아악 택시 20000원", "택시"], ["죽겠다 택시 21000원", "택시"],
  ["핫바디 필라테스 80000원", "운동"], ["사과즙 기계 수리 30000원", "기타지출"], ["저금통 5000원", "기타지출"], ["바지락 12000원", "기타지출"], ["주거래 통장 수수료 500원", "세금/수수료"],
  ["문화상품권 50000원", "기타지출"], ["금반지 300000원", "기타지출"],
];
// 결정 대기 칸·두 뜻 낱말 — 앞 판 그대로(기타지출, 용돈은 수입).
const W1_KEEP = [
  ["PT 50000원", "expense/기타지출"], ["PT 자료 출력 3000원", "expense/기타지출"], ["회비 30000원", "expense/기타지출"],
  ["동호회 회비 31000원", "expense/기타지출"], ["카드값 300000원", "expense/기타지출"], ["할부 50000원", "expense/기타지출"], ["계약금 1000000원", "expense/기타지출"], ["삼김 1500원", "expense/기타지출"],
  ["물 1000원", "expense/기타지출"], ["충전 10500원", "expense/기타지출"], ["사진 20000원", "expense/기타지출"], ["오토바이 50000원", "expense/기타지출"], ["차 10000원", "expense/기타지출"],
  ["부모님 용돈 100000원", "expense/기타지출"], ["자녀 용돈 줌 10000원", "expense/기타지출"], ["가족 10700원", "expense/기타지출"], ["이자 냄 10000원", "expense/기타지출"],
];
// 분류 이름 그대로(메모가 그 이름 한 낱말일 때만). 넣지 않는 것: 가족/용돈(결정 대기)·충전(두 뜻)·이자(받은·낸 이자)·수입 분류·기타.
const INCOME_DEFAULTS = new Set(["급여", "상여/보너스", "용돈수입", "환급", "이자배당", "부업/매출", "기타"]);
const NAME_SKIP = new Set(["가족/용돈", "가족", "용돈", "충전", "이자"]);
const NAME_CASES = [];
for (const name of DEFAULT_CATEGORIES) {
  if (INCOME_DEFAULTS.has(name)) continue;
  for (const word of [name, ...(name.includes("/") ? name.split("/") : [])]) if (!NAME_SKIP.has(word) && !NAME_CASES.some(([w]) => w === word)) NAME_CASES.push([word, name]);
}

// ── W2·W3 ────────────────────────────────────────────────────────────────────
const W2_CASES = [
  ["CU에서 4500", "편의점"], ["알리에서 12000", "쇼핑"], ["KT요금 55000", "통신비"], ["계란한판 7000", "장보기"], ["우유2800원", "장보기"], ["cu에서 2000원 국민카드", "편의점"],
  ["9000 농협체크", "기타지출"], ["농협체크로 9500", "기타지출"], ["알리오올리오 12000원", "기타지출"],
];
const W3_CASES = [["하늘공원 주차 3000원", "차량관리"], ["하늘 5000원", "외식"], ["하늘정원 5200원", "외식"], ["하늘공원 5300원", "외식"]];
// 담배가 기본 규칙(편의점)이 된 뒤의 키워드 기억: 온전한 낱말(1단계)과 키워드 + 비·값·료·세 한 글자(담배값 — W3 예외)는 기억한 분류,
// 그 밖의 낱말 속 부분 일치(전자담배 — 앞이 낱말 글자)는 기본 분류(W3).
const W3_TOBACCO = [["담배 4800원", "생활용품"], ["담배값 4900원", "생활용품"], ["전자담배 30000원", "편의점"]];
// W3 예외(조정자 12-08): 키워드 바로 뒤에 비·값·료·세 가운데 한 글자만 붙은 낱말(앞은 글 처음 또는 낱말 경계, 그 글자 뒤도 글 끝 또는 낱말 경계)이면
// 바탕처럼 키워드가 기본 규칙보다 먼저다. 사용자 분류 카드: 부수입(수입) ‘알바’, 음료 ‘커피’, 가게 ‘알바’, 물값 ‘수도’·‘전기’.
const W3_CARDS = [
  { name: "부수입", type: "income", keywords: ["알바"] }, { name: "음료", type: "expense", keywords: ["커피"] },
  { name: "가게", type: "expense", keywords: ["알바"] }, { name: "물값", type: "expense", keywords: ["수도", "전기"] },
];
const W3_COST = [
  ["알바비 52100원 받음", "income/부수입"], ["알바비52200원 받음", "income/부수입"], ["커피값 6110원", "expense/음료"], ["커피 6120원", "expense/음료"],
  ["수도료 21100원", "expense/물값"], ["전기세 31100원", "expense/물값"],
  // 붙은 글자 뒤에 조사 하나 + 글 끝·낱말 경계도 예외(통합 때 Claude 12-08 — 바탕의 키워드 분류와 같게).
  ["알바비가 52300원 들어옴", "income/부수입"], ["커피값이 6130원", "expense/음료"], ["알바비로 6135원 샀어", "expense/가게"],
  // 예외가 아닌 것(기본 규칙이 분류를 정했으니 그대로): 조사 뒤에 낱말 글자가 더 이어짐·앞이 낱말 글자·비·값·료·세 밖의 글자·그 밖의 부분 일치.
  ["커피값이벤트 6138원", "expense/카페/간식"], ["아이스커피값 6140원", "expense/카페/간식"], ["커피잔 6150원", "expense/카페/간식"],
  ["알바생 간식 6160원", "expense/카페/간식"], ["하늘공원 주차 3100원", "expense/차량관리"],
];
// W1(Codex 처음 검토 ⑫): 다른 낱말 속에 흔히 드는 짧은 새 낱말(파스·외과·전구·탁구·생수)은 exact(그 낱말·붙여 쓴 합성어)로 옮기고, 합성어 속 꼴은 except 로 막았다.
// [문장, 기대 분류]. 맞는 쪽 — 그 낱말·붙여 쓴 합성어·금액이 붙은 꼴.
const W1_EXACT = [
  ["파스5500", "약국"], ["파스 2개 6000원", "약국"], ["쿨파스 7000원", "약국"], ["생수2000원", "장보기"], ["생수 2L 6개 5000원", "장보기"], ["생수병 3000원", "장보기"],
  ["탁구 30000원", "운동"], ["탁구장 10000원", "운동"], ["외과 15000원", "의료/병원"], ["성형외과 50000원", "의료/병원"], ["전구 3000원", "생활용품"], ["LED 전구 5000원", "생활용품"],
  ["전구 교체 5000원", "생활용품"], ["연고 3000원", "약국"], ["후시딘 연고 5000원", "약국"], ["포차 30000원", "외식"], ["실내포차 30000원", "외식"], ["노브랜드 20000원", "장보기"],
  ["정육점 30000원", "장보기"], ["교촌 20000원", "외식"], ["대파 2000원", "장보기"], ["백반 8000원", "외식"], ["구두 50000원", "의류/잡화"], ["바지 30000원", "의류/잡화"],
];
// 막는 쪽 — 다른 낱말 속에 든 꼴. 기대 분류는 앞 판(V22.9.164)이 저장한 분류다(같은 문장을 앞 판 코드에 보내 본 값 — 작업 증거).
const W1_EXACT_GUARDS = [
  ["파스퇴르 우유 2500원", "장보기"], ["파스쿠찌 아메리카노 5000원", "카페/간식"], ["파스쿠찌 5000원", "기타지출"], ["파스텔 물감 9000원", "기타지출"], ["파스칼 책 15000원", "도서"],
  ["학생수 30명 회비 10000원", "기타지출"], ["발생수수료 3000원", "세금/수수료"], ["식탁구입 200000원", "기타지출"], ["해외과자 5000원", "카페/간식"], ["충전구 수리 5000원", "기타지출"],
  ["연고전 응원 10000원", "기타지출"], ["포차코 인형 15000원", "기타지출"], ["노브랜드버거 8000원", "외식"], ["정육점식당 40000원", "외식"], ["교촌동 20000원", "기타지출"],
  ["대파티 30000원", "기타지출"], ["백반증 약 30000원", "기타지출"], ["구두쇠 10000원", "기타지출"], ["바지선 10000원", "기타지출"],
];
// W3 세 길(Codex 처음 검토 ㉔): 같은 문장을 카카오 1:1 저장·웹 분류 요청·웹 저장(빠른 입력이 보내는 꼴 — 분류 칸 비움, 자동 메모)으로 보내 같은 분류인지 본다.
// 카드는 키워드 기억(category_keywords)으로 만든다 — 분류 표가 있을 때·없을 때(운영) 모두 카카오와 웹이 같은 카드 목록을 읽는다. [문장, 구분, 기대 분류].
const W3_THREE = [
  { label: "⑬ 음료비[커피]·산책[하늘공]", map: { "expense::음료비": ["커피"], "expense::산책": ["하늘공"] }, rows: [
    // 비·값·료·세 꼴에 맞은 키워드(커피)끼리만 견준다 — 다른 키워드의 부분 일치(‘하늘공원’ 속 ‘하늘공’)가 이기지 않는다.
    ["하늘공원 커피값 5000원", "expense", "음료비"], ["커피값 5010원", "expense", "음료비"], ["하늘공원 5020원", "expense", "산책"], ["하늘공원 커피 5030원", "expense", "음료비"]] },
  { label: "⑬·⑭ 개인음료[커피]·카페/간식[초코빵]", map: { "expense::개인음료": ["커피"], "expense::카페/간식": ["초코빵"] }, rows: [
    // ⑬ 뒤에 붙인 기본 분류 이름(카페/간식 카드)이 그 꼴의 키워드를 이기지 않는다(앞 판 V22.9.164 는 카페/간식 — 판단: 예외의 뜻대로 키워드 분류).
    ["커피값 5000원", "expense", "개인음료"], ["커피값이 5020원", "expense", "개인음료"], ["커피 5010원", "expense", "개인음료"], ["초코빵 5030원", "expense", "카페/간식"],
    ["아이스커피 5040원", "expense", "카페/간식"],
    // ⑭ 웹도 카카오와 같은 다듬은 메모의 온전한 낱말(‘커피샀어’ → ‘커피’)로 본다.
    ["커피샀어 4500원", "expense", "개인음료"], ["커피 샀어 4510원", "expense", "개인음료"], ["커피를 4520원", "expense", "개인음료"], ["아이스커피샀어 4530원", "expense", "카페/간식"]] },
  { label: "⑭ 장보기[농협]", map: { "expense::장보기": ["농협"] }, rows: [
    // 결제수단 말의 은행 이름(농협체크)으로만 나온 키워드는 보지 않는다. 결제수단 밖에 그 낱말이 있으면 예전처럼 본다.
    ["농협체크로 9500", "expense", "기타지출"], ["9000 농협체크", "expense", "기타지출"], ["점심 9000 농협체크", "expense", "외식"], ["농협 9600원", "expense", "장보기"],
    ["농협에서 9700원", "expense", "장보기"], ["농협하나로 9800원", "expense", "장보기"]] },
  { label: "⑮ 음료[커피]", map: { "expense::음료": ["커피"] }, rows: [
    // 예외의 조사 목록 = 온전한 낱말 판정의 목록(‘과·와’ 포함). 조사 뒤에 낱말 글자가 이어지면(‘커피값과일’) 예외가 아니다.
    ["커피값과 쿠키 4500원", "expense", "음료"], ["커피값와 쿠키 4510원", "expense", "음료"], ["커피값이랑 쿠키 4520원", "expense", "음료"], ["커피값 4530원", "expense", "음료"],
    ["커피값과일 4540원", "expense", "카페/간식"]] },
  { label: "예외 카드 부수입·가게[알바]·음료[커피]·물값[수도·전기]", map: { "income::부수입": ["알바"], "expense::음료": ["커피"], "expense::가게": ["알바"], "expense::물값": ["수도", "전기"] },
    rows: W3_COST.map(([text, want]) => [text, want.slice(0, want.indexOf("/")), want.slice(want.indexOf("/") + 1)]) },
];
const amountOf = (text) => text.match(/(\d+)(?=원|\s|$)/)?.[1] || "";

await section("W1·W2·W3 카카오 1:1 저장", async () => {
  await fixture(async (fx) => {
    resetIsolate();
    fx.env.KAKAO_SKILL_SECRET = SECRET;
    putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
    setNow("2026-12-08", "06:00");
    for (const [text, want] of [...W1_WORDS, ...W1_GUARDS]) {
      const r = await say(fx, text);
      eq(r.saved, `expense/${want}`, `W1 카카오 ‘${text}’ → ${want}`);
    }
    for (const [text, want] of W1_KEEP) {
      const r = await say(fx, text);
      eq(r.saved, want, `W1 결정 대기·두 뜻 낱말 ‘${text}’ 은 앞 판 그대로`);
    }
    let n = 0;
    for (const [word, name] of NAME_CASES) {
      n += 1;
      const r = await say(fx, `${word} ${10000 + n}`);
      eq(r.saved, `expense/${name}`, `W1 분류 이름 ‘${word} ${10000 + n}’ → ${name}`);
    }
    const food = await say(fx, "식비 12000원");
    ok(food.saved === "expense/식비" && /식비 · 💸 지출 저장했어요/.test(food.text) && !/분류 단추|\[외식\]/.test(food.text), `W1 ‘식비 12000원’ 은 식비로 저장하고 답도 식비다: ${food.text.slice(0, 120)}`);
    eq((await say(fx, "식비 카드 12100")).saved, "expense/식비", "W1 결제수단 말만 남은 ‘식비 카드 12100’ = 식비(메모 ‘식비’)");
    eq((await say(fx, "식비 모임 12200")).saved, "expense/기타지출", "W1 메모가 두 낱말인 ‘식비 모임 12200’ 은 기타지출 그대로");
    eq((await say(fx, "용돈 10000")).saved, "income/용돈", "W1 ‘용돈 10000’ 은 수입 그대로(결정 대기)");
    eq((await say(fx, "이자 10000")).saved, "income/이자배당", "W1 ‘이자 10000’ 은 수입 그대로");
    for (const [text, want] of W2_CASES) eq((await say(fx, text)).saved, `expense/${want}`, `W2 카카오 ‘${text}’ → ${want}`);
    putSetting(fx, "category_keywords:house-home", JSON.stringify({ "expense::외식": ["하늘"] }));
    for (const [text, want] of W3_CASES) eq((await say(fx, text)).saved, `expense/${want}`, `W3 카카오(외식 키워드 ‘하늘’) ‘${text}’ → ${want}`);
    putSetting(fx, "category_keywords:house-home", JSON.stringify({ "expense::외식": ["하늘"], "expense::생활용품": ["담배"] }));
    for (const [text, want] of W3_TOBACCO) eq((await say(fx, text)).saved, `expense/${want}`, `W1·W3 카카오(생활용품 키워드 ‘담배’) ‘${text}’ → ${want}`);
    putSetting(fx, "custom_categories:house-home", JSON.stringify(W3_CARDS));
    for (const [text, want] of W3_COST) eq((await say(fx, text)).saved, want, `W3 예외 카카오(사용자 분류 카드 부수입 ‘알바’·음료 ‘커피’·가게 ‘알바’·물값 ‘수도’·‘전기’) ‘${text}’ → ${want}`);
    resetIsolate();
  });
});

await section("W1·W2·W3 웹 분류 요청·웹 저장", async () => {
  await fixture(async (fx) => {
    resetIsolate();
    setNow("2026-12-08", "06:00");
    for (const [text, want] of [["운동화 89000원", "의류/잡화"], ["로블록스 15000원", "문화/여가"], ["반지하 월세 500000원", "주거/월세"], ["식비 12000원", "식비"], ["건강 10000", "건강"], ["학습 10000", "교육/학습"], ["식비 모임 12000", "기타지출"], ...W2_CASES]) {
      eq(await classify(fx, text), want, `W1·W2 웹 분류 요청 ‘${text}’ → ${want}`);
    }
    for (const [fields, want] of [
      [{ raw_text: "CU에서 4500", amount: "4500", memo: "CU" }, "expense/편의점/4500"],
      [{ raw_text: "우유2800원", amount: "2800", memo: "우유" }, "expense/장보기/2800"],
      [{ raw_text: "9000 농협체크", amount: "9000", memo: "농협" }, "expense/기타지출/9000"],
      [{ raw_text: "식비 12000원", amount: "12000", memo: "식비" }, "expense/식비/12000"],
      [{ raw_text: "키즈카페 15000원", amount: "15000", memo: "키즈카페" }, "expense/육아/자녀/15000"],
    ]) eq((await webSave(fx, fields)).saved, want, `W1·W2 웹 저장(분류 칸 비움) ‘${fields.raw_text}’ → ${want}`);
    putSetting(fx, "category_keywords:house-home", JSON.stringify({ "expense::외식": ["하늘"] }));
    for (const [text, want] of W3_CASES) eq(await classify(fx, text), want, `W3 웹 분류 요청(외식 키워드 ‘하늘’) ‘${text}’ → ${want}`);
    putSetting(fx, "category_keywords:house-home", JSON.stringify({ "expense::외식": ["하늘"], "expense::생활용품": ["담배"] }));
    for (const [text, want] of W3_TOBACCO) eq(await classify(fx, text), want, `W3 웹 분류 요청(생활용품 키워드 ‘담배’) ‘${text}’ → ${want}`);
    resetIsolate();
  });
});

// 세 길: 카카오 1:1 저장(추가된 행 하나의 구분·분류·금액) · 웹 분류 요청(분류 칸 비움) · 웹 저장(빠른 입력이 보내는 꼴 — 추가된 행 하나·오류 없음).
const rowText = (rows) => rows.map((row) => `${row.type}/${row.category}/${row.amount}`);
async function threeWays(fx, label, text, type, want) {
  const amount = amountOf(text);
  const kakao = await say(fx, text);
  eq(rowText(kakao.added), [`${type}/${want}/${amount}`], `${label} 카카오 저장 ‘${text}’`);
  eq(await classify(fx, text, type), want, `${label} 웹 분류 요청 ‘${text}’`);
  const web = await webSave(fx, { raw_text: text, amount, memo: text.replace(`${amount}원`, "").replace(amount, "").replace(/ +/g, " ").trim(), type });
  eq([web.err, rowText(web.added)], ["", [`${type}/${want}/${amount}`]], `${label} 웹 저장 ‘${text}’ — [오류, 추가된 행]`);
}
await section("W1 ⑫ exact 로 옮긴 낱말 세 길", async () => {
  await fixture(async (fx) => {
    resetIsolate();
    fx.env.KAKAO_SKILL_SECRET = SECRET;
    putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
    setNow("2026-12-08", "06:00");
    for (const [text, want] of W1_EXACT) await threeWays(fx, "W1 ⑫ 맞는 쪽", text, "expense", want);
    for (const [text, want] of W1_EXACT_GUARDS) await threeWays(fx, "W1 ⑫ 막는 쪽(앞 판 분류)", text, "expense", want);
    resetIsolate();
  });
});
await section("W3 세 길(카카오 저장·웹 분류 요청·웹 저장)", async () => {
  for (const table of W3_THREE) {
    await fixture(async (fx) => {
      resetIsolate();
      fx.env.KAKAO_SKILL_SECRET = SECRET;
      putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
      putSetting(fx, "category_keywords:house-home", JSON.stringify(table.map));
      setNow("2026-12-08", "06:00");
      for (const [text, type, want] of table.rows) await threeWays(fx, `W3 ${table.label}`, text, type, want);
      resetIsolate();
    });
  }
});

// /quick-input-qa 의 기대 분류 칸 = 그 문장을 카카오로 보낸 실제 저장 분류. 로그인 화면의 예시 카드도 실제 분류(외식)다.
await section("예시 화면의 분류", async () => {
  await fixture(async (fx) => {
    resetIsolate();
    fx.env.KAKAO_SKILL_SECRET = SECRET;
    putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
    setNow("2026-12-08", "06:00");
    const qa = await page(fx, "/quick-input-qa", { cookie: "" });
    const rows = [...String(qa.html).matchAll(/<tr><td>\d+<\/td><td><code>([^<]+)<\/code><\/td><td>([^<]+)<\/td>/g)].map((m) => [m[1], m[2]]);
    eq(rows.length, 15, "/quick-input-qa 표본 15줄");
    for (const [text, want] of rows) {
      const r = await say(fx, text);
      ok(r.added.length === 1 && r.added[0].category === want, `/quick-input-qa ‘${text}’ 의 기대 분류 ‘${want}’ = 실제 저장 ${r.saved}`);
    }
    const login = await page(fx, "/my", { cookie: "" });
    ok(String(login.html).includes("<div><b>점심</b><small>외식 · 국민카드 · 오늘</small></div>") && !String(login.html).includes("<small>식비 · 국민카드 · 오늘</small>"), "로그인 화면 예시 카드의 분류 = 봇이 저장하는 외식");
    setNow("2026-12-09", "06:00"); // 표본에 같은 문장이 있어 같은 날 같은 기록 막기에 걸리지 않게 다음 날 보낸다
    eq((await say(fx, "점심 12000 국민카드")).saved, "expense/외식", "‘점심 12000 국민카드’ 의 실제 저장 분류 = 외식");
    resetIsolate();
  });
});

// ── W4 빠른 검색: 거래내역 화면(픽스처를 앱으로 그린 HTML)을 가짜 문서(lib-fake-dom)에 올리고, 홈 셸 자산의 검색 스크립트를 그대로 돌린다 ──────────
// 찾는 글 = 행에 지금 보이는 글(보이는 제목 한 벌·분류·결제수단·지출자 이름 줄·금액 — 금액은 가리기를 끈 때만). 빼는 것 = 화면 읽기 전용 글(.srOnly — 날짜·‘지출자’·
// ‘수정·삭제’), 숨긴 제목 한 벌, ‘새로’ 표. 행(화면 차례): 동네 국수집(외식·국민카드·Bin −12,000) / 버스 7300(제목 두 벌 — 가리면 ‘교통’, 교통·국민카드·Bin −7,300) /
// 후식 오천원(두 벌 — 가리면 ‘카페/간식’, 카페/간식·현대카드·WIFI♥ −5,000) / 가족 카페 / 주유(교통) / 중고판매(수입) / 주말 장보기(WIFI♥ −148,000) / 7월 월급(수입 +3,200,000).
const W4_ROWS = [
  { id: "tx-w4-dessert", household_id: "house-home", user_id: "user-wifi", transaction_date: "2026-07-15", type: "expense", amount: 5000, category: "카페/간식", memo: "후식 오천원", payment_method: "현대카드", source: "kakao", raw_text: "후식 오천원", created_at: "2026-07-15T03:00:00Z" },
  { id: "tx-w4-bus", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-16", type: "expense", amount: 7300, category: "교통", memo: "버스 7300", payment_method: "국민카드", source: "kakao", raw_text: "버스 7300", created_at: "2026-07-16T03:00:00Z" },
  { id: "tx-w4-plain", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-17", type: "expense", amount: 12000, category: "외식", memo: "동네 국수집", payment_method: "국민카드", source: "kakao", raw_text: "동네 국수집 12000원", created_at: "2026-07-17T03:00:00Z" },
];
const SEARCH_MARK = "(function(){var q=document.getElementById('v8Search');";
await section("W4 빠른 검색", async () => {
  const shell = await assetText("/assets/mobile-home-shell-v229165.js");
  const start = shell.text.indexOf(SEARCH_MARK);
  ok(start > 0, "W4 홈 셸 자산에 빠른 검색 스크립트가 있다");
  if (start < 0) return;
  // 검색 스크립트는 홈 스크립트 묶음의 맨 앞 조각(if(q){…})이다 — 그 조각만 떼어 돌린다(뒤의 빠른 입력 조각은 W5 가 따로 본다).
  const tailAt = shell.text.indexOf("var amount=document.getElementById('amountInput');", start);
  ok(tailAt > start, "W4 검색 조각 뒤에 빠른 입력 조각이 이어진다");
  const script = `${shell.text.slice(start, tailAt)}})();`;
  parseExpressionAt(script, 0, { ecmaVersion: "latest" });
  ok(!script.includes("(main||x).textContent"), "W4 행 본문의 글 전체(textContent — 화면 읽기 전용 글까지)를 찾지 않는다");
  const homeJs = await assetText("/assets/mobile-home-v229165.js");
  ok(homeJs.status === 200 && homeJs.text.includes(shell.text.slice(start, tailAt)), "W4 홈 스크립트 자산(mobile-home-v229165)에도 같은 검색 조각이 실린다");
  await fixture(async (fx) => {
    resetIsolate();
    setNow("2026-12-08", "06:00");
    fx.db.transactions.push(...W4_ROWS.map((row) => ({ ...row })));
    const path = "/app?household_id=house-home&month=2026-07&tab=transactions";
    const shown = await page(fx, path);
    const log = [];
    const w = createWindow({ url: `${BASE}${path}`, bodyHtml: bodyOf(String(shown.html)), fetch: async () => new Response("", { status: 404 }), mutations: true, log });
    const doc = w.doc;
    const all = () => doc.querySelectorAll(".v8-tx");
    const ORDER = ["tx-w4-plain", "tx-w4-bus", "tx-w4-dessert", "tx-expense-3", "tx-expense-2", "tx-income-2", "tx-expense-1", "tx-income-1"];
    eq(all().map((row) => row.id.replace(/^tx-/, "")), ORDER, "W4 거래내역 화면(2026-07)의 행 차례");
    const q = doc.getElementById("v8Search");
    ok(!!q, "W4 거래내역 화면에 빠른 검색 칸이 있다");
    if (!q || all().length !== ORDER.length) return;
    // ‘새로’ 표: 홈 스크립트(home-v2-main)가 새 기록 제목 끝에 붙이는 것과 같은 모양을 붙인다.
    const fresh = doc.createElement("em");
    fresh.className = "hv2New";
    fresh.innerHTML = '<i class="srOnly"> · </i>새로';
    doc.querySelector("#tx-tx-w4-plain .v8-tx-main b").appendChild(fresh);
    w.run(script);
    const shownIds = () => all().filter((row) => row.style.display !== "none").map((row) => row.id.replace(/^tx-/, ""));
    const search = (value) => { w.input(q, value); return shownIds(); };
    const setHide = async (on) => {
      if (on) doc.documentElement.setAttribute("data-ab-hide-amounts", ""); else doc.documentElement.removeAttribute("data-ab-hide-amounts");
      await w.flush(10);
      return shownIds();
    };
    const BIN_ROWS = ["tx-w4-plain", "tx-w4-bus", "tx-expense-3", "tx-expense-2", "tx-income-2", "tx-income-1"];
    // 가리기 끔
    eq(search("수정"), [], "W4 ‘수정’(화면 읽기 전용 ‘수정·삭제’)은 어느 행에도 맞지 않는다");
    eq(search("삭제"), [], "W4 ‘삭제’ 는 어느 행에도 맞지 않는다");
    eq(search("지출자"), [], "W4 ‘지출자’(화면 읽기 전용 안내)는 어느 행에도 맞지 않는다");
    eq(search("수입자"), [], "W4 ‘수입자’ 는 어느 행에도 맞지 않는다");
    eq(search("7월"), ["tx-income-1"], "W4 ‘7월’ 은 화면 읽기 전용 날짜가 아니라 보이는 제목(7월 월급)에만 맞는다");
    eq(search("새로"), [], "W4 ‘새로’ 표는 찾지 않는다");
    eq(search("148,000"), ["tx-expense-1"], "W4 가리기를 끄면 보이는 금액(−148,000원)으로 그 행을 찾는다");
    eq(search("교통"), ["tx-w4-bus", "tx-expense-2"], "W4 가리기를 끄면 보이는 분류(교통)로 그 행들을 찾는다");
    eq(search("bin"), BIN_ROWS, "W4 보이는 지출자·수입자 이름(Bin)으로 찾는다");
    eq(search("wifi"), ["tx-w4-dessert", "tx-expense-1"], "W4 보이는 지출자 이름(WIFI♥)으로 찾는다");
    eq(search("국민카드"), ["tx-w4-plain", "tx-w4-bus", "tx-expense-1"], "W4 보이는 결제수단으로 찾는다");
    eq(search("오천원"), ["tx-w4-dessert"], "W4 가리기를 끄면 원래 제목(후식 오천원)으로 찾는다");
    eq(search("7300"), ["tx-w4-bus"], "W4 가리기를 끄면 원래 제목의 ‘7300’ 으로 찾는다");
    eq(search("카페/간식"), ["tx-w4-dessert", "tx-expense-3"], "W4 가리기를 끄면 ‘카페/간식’ 은 보이는 분류 줄로만 찾는다(숨긴 제목 한 벌 아님)");
    // ⑳(Codex 처음 검토): 칸(제목·분류 줄·금액)을 넘어 이어 맞지 않는다 — 칸 안의 글은 그대로 찾는다.
    eq(search("주유교통"), [], "W4 제목(주유)과 분류 줄(교통)을 이어 붙인 ‘주유교통’ 은 어느 행에도 맞지 않는다");
    eq(search("월급급여"), [], "W4 제목(7월 월급)과 분류 줄(급여)을 이어 붙인 ‘월급급여’ 는 어느 행에도 맞지 않는다");
    eq(search("국수집외식"), [], "W4 제목(동네 국수집)과 분류 줄(외식)을 이어 붙인 말은 맞지 않는다");
    eq(search("7300교통"), [], "W4 보이는 제목(버스 7300)과 분류 줄(교통)을 이어 붙인 말은 맞지 않는다");
    eq(search("bin-12,000"), [], "W4 분류 줄 끝(Bin)과 금액(-12,000원)을 이어 붙인 말은 맞지 않는다");
    eq(search("주유"), ["tx-expense-2"], "W4 ‘주유’ 는 제목 칸으로 찾는다");
    eq(search("급여"), ["tx-income-1"], "W4 ‘급여’ 는 분류 줄 칸으로 찾는다");
    eq(search("교통 · 국민카드"), ["tx-w4-bus"], "W4 분류 줄 칸 안의 글(교통 · 국민카드)은 그대로 찾는다");
    eq(search("-12,000원"), ["tx-w4-plain"], "W4 금액 칸 안의 글(-12,000원)로 찾는다(가리기 끔)");
    eq(search(""), ORDER, "W4 빈 검색어는 모든 행을 보인다");
    // 찾는 중에 가리기를 켜고 끄면 같은 검색어로 다시 거른다.
    search("7300");
    eq(await setHide(true), [], "W4 ‘7300’ 으로 찾는 중에 가리기를 켜면 숨은 원래 제목·가린 금액으로는 찾지 않는다");
    eq(await setHide(false), ["tx-w4-bus"], "W4 다시 가리기를 끄면 ‘7300’ 이 그 행을 찾는다");
    search("148,000");
    eq(await setHide(true), [], "W4 ‘148,000’ 으로 찾는 중에 가리기를 켜면 금액으로 찾지 않는다");
    // 가리기 켬
    eq(search("3,200,000"), [], "W4 가리기를 켜면 수입 금액(+3,200,000원)으로 찾지 않는다");
    eq(search("오천원"), [], "W4 가리기를 켜면 숨긴 원래 제목의 금액 낱말로 찾지 않는다");
    eq(search("후식"), [], "W4 가리기를 켜면 숨긴 원래 제목(후식 오천원)으로 찾지 않는다");
    eq(search("버스"), [], "W4 가리기를 켜면 숨긴 원래 제목(버스 7300)으로 찾지 않는다");
    eq(search("교통"), ["tx-w4-bus", "tx-expense-2"], "W4 가리기를 켜면 보이는 분류 제목·분류 줄(교통)로 찾는다");
    eq(search("bin"), BIN_ROWS, "W4 가리기를 켜도 보이는 지출자 이름으로 찾는다");
    eq(search("국수"), ["tx-w4-plain"], "W4 금액 낱말 없는 제목은 가리기와 상관없이 찾는다");
    eq(search("7월"), ["tx-income-1"], "W4 가리기를 켜도 ‘7월’ 은 보이는 제목에만 맞는다");
    // 가린 금액 표(.abPrivateAmount — 가리기를 켜면 금액 가리개 스크립트가 보이는 글의 금액을 감싼다)는 가리기를 켠 동안 찾지 않는다.
    const masked = doc.createElement("span");
    masked.className = "abPrivateAmount";
    masked.textContent = "3,000원";
    doc.querySelector("#tx-tx-w4-plain .v8-tx-meta").appendChild(masked);
    eq(search("3,000원"), [], "W4 가리기를 켜면 가린 금액 표(.abPrivateAmount)의 글로 찾지 않는다");
    eq(await setHide(false), ["tx-w4-plain"], "W4 가리기를 끄면 같은 글이 보이는 글로 찾힌다");
    ok(!log.some((line) => /error/i.test(String(line))), `W4 검색 스크립트 오류 없음(${log.filter((line) => /error/i.test(String(line))).join(" / ").slice(0, 200)})`);
    resetIsolate();
  });
});

// ── W5 ───────────────────────────────────────────────────────────────────────
const FOREIGN_TEXT = "외화 금액은 원화로 바꿔 적어 주세요";
const LOAN_TEXT = "대출 이자는 수입인지 지출인지 헷갈려요";
// 문장마다 정한 기대(Codex 처음 검토 ㉕ — 판정 함수·카카오 판정·해석기 결과에서 끌어오지 않는다). 아래 세 표를 판정 함수·빠른 입력(가짜 브라우저)·서버 저장에 그대로 쓴다.
// FX_ASK = 외화 금액: 빠른 입력은 금액 칸을 채우지 않고 원화로 적으라며 저장을 막고, 서버는 손 금액 표시 없이는 foreign_amount_required 로 거절해 행이 늘지 않는다.
const FX_ASK = [
  // 기호·코드, 수 + 통화 낱말(붙여 씀·띄어 씀), 통화 낱말 + 수
  "$100 호텔", "호텔 100 유로", "호텔 100유로", "호텔 100 불", "쌀국수 50000 동", "쌀국수 50만 동", "기념품 100 페소", "100달러", "향수 89 달러", "라멘 1200 엔", "택시 300 바트", "호텔 100 링깃",
  "커피 3 파운드", "위안 300 결제", "호텔 100 불짜리였어", "환전 100달러 13만원", "100불", "50000동", "쌀국수 50000동 커피 3000원",
  // ⑯ 한글 수 + 통화 낱말(띄어 씀), 통화 낱말 + 서술 어미
  "호텔 백 유로", "라멘 만 엔", "호텔 천 유로", "택시 백 불", "호텔 십 유로", "쌀국수 만 동", "호텔 100 유로였어요", "호텔 100 불입니다", "호텔 100유로였음", "호텔 100 달러였는데",
  "라멘 1200엔이었어", "쌀국수 50000 동이었어",
  // ⑲ 금액 꼴(띄어 쓴 수 + 통화 낱말)이 든 괄호는 제목으로 빼지 않는다
  "책 (100 달러) 15000원",
];
// FX_WON = [문장, 원화 금액]: 외화가 아니다 — 빠른 입력은 그 금액을 채우고 저장할 수 있고, 서버는 그 금액의 행 하나를 더한다.
const FX_WON = [
  ["100엔샵 12000원", 12000], ["불고기 15000원", 15000], ["엔젤리너스 5000원", 5000], ["만두 5000원", 5000], ["백화점 30000원", 30000], ["동생 용돈 10000원", 10000],
  ["101동 관리비 50000원", 50000], ["엔화 5만원 환전", 50000], ["점심 12000원", 12000], ["달러 환전 수수료 5000원", 5000], ["동 대표 회의 간식 30000원", 30000], ["커피 4500", 4500],
  ["만 원짜리 불고기 10000원", 10000], ["천 원짜리 볼펜 1000원", 1000],
  // ⑲ 따옴표·괄호 제목 속 통화 낱말은 밖의 원화 금액으로 저장한다
  ["도서 「100엔으로 사는 법」 12000원", 12000], ['도서 "100엔으로 사는 법" 12000원', 12000], ["책 『100달러 창업』 15000원", 15000], ["책 「100엔」 이라는 책 15000원", 15000],
  ["호텔 (100유로) 150000원", 150000],
];
// FX_NOT_ASK = [문장, 저장할 원화 금액]: 외화가 아니다 — 금액이 여럿이라 빠른 입력이 고르게 할 수는 있어도 외화 안내·외화 막기는 없고, 서버는 받은 금액으로 저장한다.
// ‘101 동인데’(1~4자리 맨 수 + 띄어 쓴 ‘동’ + 서술 어미)는 주소일 수 있어 예전 판정 그대로다.
const FX_NOT_ASK = [
  ["백 엔드 강의 30000원", 30000], ["101 동인데 택배비 3000원", 3000], ["책 『만 엔의 행복』 15000원", 15000], ["100 불만족 커피 4500원", 4500], ["택시 300 15000원", 15000],
  ["101 동 관리비 187000", 187000], ["3동 2호 택배 3000원", 3000], ["300 동전 교환", 300], ["1파운드 스테이크 32000원", 32000],
];
// LOAN = [문장, 빠른 입력이 고르는 구분, 구분을 묻는가]: 묻는 문장은 빠른 입력이 저장을 막고(data-ab-quick-block="type"), 서버도 손 구분 표시 없이 수입으로 오면
// loan_interest_type_required 로 거절해 행이 늘지 않는다. 대출 상품의 이자는 받는 방향이 분명할 때(받음·들어옴)와 구분 말을 앞에 적었을 때만 묻지 않는다.
const LOAN = [
  ["마통 이자 30000원", "income", true], ["리볼빙 이자 30000원", "income", true], ["주담대 이자 800000원", "income", true], ["카드론 두 달 치 이자 50000원", "income", true],
  ["마통 이번달 이자 30000원", "income", true], ["전세 이자 400000원", "income", true],
  // ⑰ 괄호·목록 표시 — 세 길이 같은 정규화로 본다
  ["마통 (이자) 30000원", "income", true], ["1. 마통 이자 30000원", "income", true], ["- 마통 이자 30000원", "income", true],
  // ⑱ 받는 방향이 분명하지 않은 말(은행에 입금·입금·입금됨)과 원리금·원금
  ["마통 이자 30000원 은행에 입금", "income", true], ["마통 이자 30000원 입금", "income", true], ["마통 이자 입금됨 30000원", "income", true], ["주담대 원리금 이자 80000원", "income", true],
  ["대출 원금과 이자 80000원", "income", true],
  // 묻지 않음: 구분 말을 앞에 적음(빗금 포함)·받는 방향이 분명함·대출이 아닌 이자·지출로 읽힘
  ["/수입 마통 이자 30000원", "income", false], ["수입 마통 이자 30000원", "income", false], ["수입: 마통 이자 30000원", "income", false], ["마통 이자 30000원 들어옴", "income", false],
  ["마통 이자 입금 받음 30000원", "income", false], ["전세 이자 받음 400000원", "income", false], ["예금 이자 30000원", "income", false], ["전세 보증금 이자 30000원", "income", false],
  ["지출 마통 이자 30000원", "expense", false], ["대출 이자 300000원", "expense", false],
];
const wonOf = (text) => Number(text.match(/(\d+)원/)?.[1] || 0);

await section("W5 판정 함수(웹 — 문장마다 정한 값)", async () => {
  for (const text of FX_ASK) ok(foreignCurrencyAmountIn(text, { words: true }) === true, `W5 판정 ‘${text}’ 은 외화 금액이다`);
  for (const [text] of [...FX_WON, ...FX_NOT_ASK]) ok(foreignCurrencyAmountIn(text, { words: true }) === false, `W5 판정 ‘${text}’ 은 외화 금액이 아니다`);
  ok(!foreignCurrencyAmountIn("호텔 100 유로") && !foreignCurrencyAmountIn("호텔 백 유로") && foreignCurrencyAmountIn("$100 호텔"), "W5 words 없이 부르면 예전처럼 기호·코드만 본다(카카오 입구 R-20 그대로)");
  // ⑰ 판정 함수가 스스로 정규화한다 — 빠른 입력(정규화한 글)·임시저장 복원(원문)·서버(원문)가 같은 값을 받는다.
  for (const [text, type, ask] of LOAN) {
    if (type !== "income") continue;
    eq(quickLoanInterestIncome(text, "income"), ask, `W5 판정 ‘${text}’(수입) 은 구분을 ${ask ? "묻는다" : "묻지 않는다"}`);
  }
  ok(LOAN.every(([text]) => quickLoanInterestIncome(text, "expense") === false), "W5 판정 지출로 읽힌 글은 묻지 않는다");
});

await section("W5 카카오 답 그대로(외화·이자)", async () => {
  await fixture(async (fx) => {
    resetIsolate();
    fx.env.KAKAO_SKILL_SECRET = SECRET;
    setNow("2026-12-08", "12:00");
    let n = 0;
    const fresh = async (text, room = false) => {
      n += 1;
      const me = hex(`w5-${n}`);
      setNow("2026-12-08", "12:00");
      if (!room) { await say(fx, "물 1000원", { user: me, gap: 40 }); return say(fx, text, { user: me, gap: 600 }); }
      const other = hex(`w5-${n}-b`), group = hex(`w5-${n}-room`);
      await say(fx, "물 1000원", { user: me, room: group, gap: 40 });
      await say(fx, "물 1500원", { user: other, room: group, gap: 60 });
      return say(fx, text, { user: me, room: group, gap: 600 });
    };
    for (const room of [false, true]) {
      const where = room ? "방" : "1:1";
      const euro = await fresh("호텔 100 유로", room);
      ok(euro.added.length === 0 && /외화|원화/.test(euro.text), `W5 카카오 ${where} ‘호텔 100 유로’ 는 저장하지 않고 원화를 묻는다(V22.9.164 그대로): ${euro.text.slice(0, 80)}`);
      const dong = await fresh("101동 관리비 50000원", room);
      eq(dong.added.map((row) => `${row.amount}/${row.category}`), ["50000/관리비"], `W5 카카오 ${where} ‘101동 관리비 50000원’ 은 관리비 50000원`);
      const loan = await fresh("리볼빙 이자 30000원", room);
      ok(loan.added.length === 0 && /수입|지출/.test(loan.text), `W5 카카오 ${where} ‘리볼빙 이자 30000원’ 은 수입·지출을 묻는다(V22.9.164 그대로): ${loan.text.slice(0, 80)}`);
    }
    const deposit = await fresh("예금 이자 30000원");
    eq(deposit.saved, "income/이자배당", "W5 카카오 ‘예금 이자 30000원’ 은 수입 그대로");
    resetIsolate();
  });
});

await section("W5 웹 저장(서버) — 문장 표", async () => {
  await fixture(async (fx) => {
    resetIsolate();
    setNow("2026-12-08", "06:00");
    for (const text of FX_ASK) {
      const asked = await webSave(fx, { raw_text: text, amount: "100", memo: text });
      eq([asked.err, asked.added.length], ["foreign_amount_required", 0], `W5 서버 ‘${text}’ 은 손 금액 표시 없이는 외화로 거절하고 행을 더하지 않는다`);
      const manual = await webSave(fx, { raw_text: text, amount: "130000", memo: text, quick_manual_amount: "1" });
      eq([manual.err, manual.added.map((row) => `${row.type}/${row.amount}`)], ["", ["expense/130000"]], `W5 서버 ‘${text}’ 은 원화를 직접 적으면(손 금액) 그 금액으로 저장한다`);
    }
    for (const [text, won] of [...FX_WON, ...FX_NOT_ASK]) {
      const saved = await webSave(fx, { raw_text: text, amount: String(won), memo: text });
      eq([saved.err, saved.added.map((row) => `${row.type}/${row.amount}`)], ["", [`expense/${won}`]], `W5 서버 ‘${text}’ 은 외화가 아니라 ${won}원 행 하나를 더한다`);
    }
    for (const [text, type, ask] of LOAN) {
      const won = wonOf(text);
      const first = await webSave(fx, { raw_text: text, amount: String(won), memo: text, type });
      if (ask) {
        eq([first.err, first.added.length], ["loan_interest_type_required", 0], `W5 서버 ‘${text}’(수입) 은 손 구분 표시 없이는 구분을 고르게 하고 행을 더하지 않는다`);
        const manual = await webSave(fx, { raw_text: text, amount: String(won), memo: text, type, quick_manual_type: "1" });
        eq([manual.err, rowText(manual.added)], ["", [`income/이자배당/${won}`]], `W5 서버 ‘${text}’ 은 구분을 직접 고르면(손 구분) 수입으로 저장한다`);
      } else {
        eq([first.err, first.added.map((row) => `${row.type}/${row.amount}`)], ["", [`${type}/${won}`]], `W5 서버 ‘${text}’(${type === "income" ? "수입" : "지출"}) 은 묻지 않고 행 하나를 더한다`);
        if (type === "income") eq(first.added[0]?.category, "이자배당", `W5 서버 ‘${text}’ 의 분류 = 이자배당`);
      }
    }
    resetIsolate();
  });
});

await section("W5 웹 저장(서버)", async () => {
  await fixture(async (fx) => {
    resetIsolate();
    setNow("2026-12-08", "06:00");
    const cases = [
      [{ raw_text: "호텔 100 유로", amount: "100", memo: "호텔" }, "", "foreign_amount_required"],
      [{ raw_text: "쌀국수 50000 동", amount: "50000", memo: "쌀국수" }, "", "foreign_amount_required"],
      [{ raw_text: "$100 호텔", amount: "100", memo: "호텔" }, "", "foreign_amount_required"],
      [{ raw_text: "호텔 100 유로", amount: "130000", memo: "호텔", quick_manual_amount: "1" }, "expense/여행/130000", ""],
      [{ raw_text: "101동 관리비 50000원", amount: "50000", memo: "101동 관리비" }, "expense/관리비/50000", ""],
      [{ raw_text: "마통 이자 30000원", amount: "30000", memo: "마통 이자", type: "income" }, "", "loan_interest_type_required"],
      [{ raw_text: "마통 이자 30000원", amount: "30000", memo: "마통 이자", type: "income", quick_manual_type: "1" }, "income/이자배당/30000", ""],
      [{ raw_text: "마통 이자 31000원", amount: "31000", memo: "마통 이자", type: "expense" }, "expense/기타지출/31000", ""],
      [{ raw_text: "예금 이자 30000원", amount: "30000", memo: "예금 이자", type: "income" }, "income/이자배당/30000", ""],
      [{ raw_text: "전세 이자 받음 400000원", amount: "400000", memo: "전세 이자 받음", type: "income" }, "income/이자배당/400000", ""],
    ];
    for (const [fields, saved, err] of cases) {
      const r = await webSave(fx, fields);
      eq([r.saved, r.err], [saved, err], `W5 웹 저장 ‘${fields.raw_text}’(구분 ${fields.type || "expense"}, 손 금액 ${fields.quick_manual_amount || "0"}, 손 구분 ${fields.quick_manual_type || "0"})`);
      if (err) {
        const shown = await page(fx, r.location.replace(BASE, ""));
        ok(String(shown.html).includes(formatMessage(err)), `W5 막은 저장의 화면에 ‘${formatMessage(err).slice(0, 30)}…’ 안내가 보인다`);
      }
    }
    ok(/원화로 바꿔 적어/.test(formatMessage("foreign_amount_required")) && /직접 선택/.test(formatMessage("loan_interest_type_required")), "W5 새 오류 두 가지는 화면 안내 문장이 있다(일반 오류 문장이 아니다)");
    resetIsolate();
  });
});

await section("W5 웹 빠른 입력(가짜 브라우저 — 홈 스크립트 자산)", async () => {
  const home = await assetText("/assets/mobile-home-v229165.js");
  ok(home.text.includes(foreignCurrencyAmountIn.toString()) && home.text.includes(quickLoanInterestIncome.toString()), "W5 홈 스크립트 자산에 판정 함수 두 벌이 그대로 실린다");
  const WEB_FNS = ["quickAmountFieldState", "moneyTokenSpans", "quickAmountCount", "explicitDateIntent", "quickInputDate", "parseMobileAmountText", "transactionTypeFromText", "normalizeInputText", "foldInputWidth",
    "joinSpacedKoreanAmount", "inputPaymentPatterns", "foreignCurrencyAmountIn", "quickLoanInterestIncome"];
  const quickPage = () => {
    const browser = createInputBrowser();
    const submit = browser.element("button", { class: "quickSubmit", type: "submit" }, browser.form);
    browser.run(WEB_FNS.map((name) => fromAsset(home.text, name)).join("\n"));
    browser.run(`const state=(${fromAsset(home.text, "quickSmartInputController")})({amount:parseMobileAmountText,date:quickInputDate,type:text=>transactionTypeFromText(text,[]),category:()=>"",payment:()=>"",memo:(text,token)=>text.replace(token,"").trim()});`);
    const type = (text) => { browser.smart.value = text; browser.run("state.apply(false)"); };
    return { browser, submit, type, after: () => String(browser.fields.after.textContent || ""), block: () => browser.fields.after.getAttribute?.("data-ab-quick-block") ?? browser.fields.after.attributes?.["data-ab-quick-block"] ?? "" };
  };
  // 화면 상태 = [외화 안내, 금액 칸, 막는 까닭(data-ab-quick-block), 저장 단추 꺼짐, 저장(submit) 됨]
  const screen = (page) => [page.after().includes(FOREIGN_TEXT), page.browser.fields.amountInput.value, page.block(), page.submit.disabled, page.browser.fire(page.browser.form, "submit")];
  for (const text of FX_ASK) {
    const page = quickPage();
    page.type(text);
    eq(screen(page), [true, "", "foreign", true, false], `W5 빠른 입력 ‘${text}’ 은 금액을 채우지 않고 원화로 적으라며 저장을 막는다`);
  }
  for (const [text, won] of FX_WON) {
    const page = quickPage();
    page.type(text);
    eq(screen(page), [false, won.toLocaleString("en-US"), "", false, true], `W5 빠른 입력 ‘${text}’ 은 ${won}원을 채우고 저장할 수 있다`);
  }
  for (const [text] of FX_NOT_ASK) {
    const page = quickPage();
    page.type(text);
    ok(!page.after().includes(FOREIGN_TEXT) && page.block() !== "foreign", `W5 빠른 입력 ‘${text}’ 은 외화로 막지 않는다(막는 까닭 ‘${page.block()}’)`);
  }
  for (const [text, kind, ask] of LOAN) {
    const page = quickPage();
    page.type(text);
    const shownType = page.browser.fields.income.checked ? "income" : "expense";
    if (ask) {
      eq([shownType, page.after().includes(LOAN_TEXT), page.block(), page.browser.fire(page.browser.form, "submit")], [kind, true, "type", false], `W5 빠른 입력 ‘${text}’ 은 수입으로 읽고 구분을 고르게 하며 저장을 막는다`);
      page.browser.fields.income.checked = false; page.browser.fields.expense.checked = true; page.browser.fire(page.browser.fields.expense, "change");
      eq([page.after().includes(LOAN_TEXT), page.block(), page.submit.disabled, page.browser.fire(page.browser.form, "submit")], [false, "", false, true], `W5 빠른 입력 ‘${text}’ 은 구분을 직접 고르면 저장할 수 있다`);
    } else {
      eq([shownType, page.after().includes(LOAN_TEXT), page.block(), page.browser.fire(page.browser.form, "submit")], [kind, false, "", true], `W5 빠른 입력 ‘${text}’ 은 ${kind === "income" ? "수입" : "지출"}으로 읽고 구분을 묻지 않는다`);
    }
  }
  // 임시저장 되살리기(⑰): 숨은 원문 칸의 글 그대로(정규화 전) 판정한다 — 손 구분 표시가 없으면 묻고, 있으면 묻지 않는다.
  for (const [text, kind, ask] of LOAN) {
    for (const manual of ask ? [{}, { type: "1" }] : [{}]) {
      const page = quickPage();
      page.browser.element("input", { id: "rawTextInput", type: "hidden", name: "raw_text" }, page.browser.form).value = text;
      page.browser.fields.amountInput.value = wonOf(text).toLocaleString("en-US");
      page.browser.fields.memoInput.value = "메모";
      if (kind === "income") { page.browser.fields.expense.checked = false; page.browser.fields.income.checked = true; }
      page.browser.fire(page.browser.form, "ab:quick-restore", { detail: { manual } });
      const asks = ask && !manual.type;
      eq([page.after().includes(LOAN_TEXT), page.block()], [asks, asks ? "type" : ""], `W5 임시저장에서 되살린 ‘${text}’(${kind}, 손 표시 ${JSON.stringify(manual)}) — [구분 안내, 막는 까닭]`);
    }
  }
  for (const [text, manual, wantBlock] of [["호텔 백 유로", {}, "foreign"], ["호텔 100 유로였어요", {}, "foreign"], ["호텔 백 유로", { amount: "1" }, ""], ["도서 「100엔으로 사는 법」 12000원", {}, ""]]) {
    const page = quickPage();
    page.browser.element("input", { id: "rawTextInput", type: "hidden", name: "raw_text" }, page.browser.form).value = text;
    page.browser.fields.amountInput.value = "130,000";
    page.browser.fields.memoInput.value = "메모";
    page.browser.fire(page.browser.form, "ab:quick-restore", { detail: { manual } });
    eq([page.after().includes(FOREIGN_TEXT), page.block(), page.submit.disabled], [wantBlock === "foreign", wantBlock, wantBlock === "foreign"], `W5 임시저장에서 되살린 ‘${text}’(손 표시 ${JSON.stringify(manual)}) — [외화 안내, 막는 까닭, 단추 꺼짐]`);
  }
  {
    const { browser, submit, type, after } = quickPage();
    type("101동 관리비 50000원");
    ok(!after().includes(FOREIGN_TEXT) && browser.fields.amountInput.value === "50,000" && submit.disabled === false, `W5 웹 ‘101동 관리비 50000원’ 은 50,000 을 채운다(${browser.fields.amountInput.value})`);
  }
  {
    const { browser, submit, type, after, block } = quickPage();
    type("마통 이자 30000원");
    // 결제 취소 되묻기와 같은 꼴: 저장 단추는 켜 둔 채 data-ab-quick-block="type" 을 적고, 저장(submit)을 막는다.
    ok(after().includes(LOAN_TEXT) && block() === "type" && browser.fire(browser.form, "submit") === false, `W5 웹 ‘마통 이자 30000원’(수입으로 읽힘)은 구분을 고르게 한다(${block()}): ${after().slice(0, 60)}`);
    browser.fields.income.checked = false; browser.fields.expense.checked = true; browser.fire(browser.fields.expense, "change");
    ok(!after().includes(LOAN_TEXT) && block() !== "type" && submit.disabled === false, `W5 구분을 직접 고르면 저장할 수 있다(${block()}): ${after().slice(0, 60)}`);
  }
  for (const text of ["예금 이자 30000원", "대출 이자 300000원", "마통 이자 30000원 들어옴"]) {
    const { submit, type, after, block } = quickPage();
    type(text);
    ok(!after().includes(LOAN_TEXT) && block() !== "type" && submit.disabled === false, `W5 웹 ‘${text}’ 은 구분을 묻지 않는다: ${after().slice(0, 60)}`);
  }
  for (const [raw, manual, word, wantBlock] of [["마통 이자 30000원", {}, LOAN_TEXT, "type"], ["마통 이자 30000원", { type: "1" }, "", ""], ["호텔 100 유로", {}, FOREIGN_TEXT, "foreign"], ["호텔 100 유로", { amount: "1" }, "", ""]]) {
    const { browser, submit, after, block } = quickPage();
    browser.element("input", { id: "rawTextInput", type: "hidden", name: "raw_text" }, browser.form).value = raw;
    browser.fields.amountInput.value = "130,000";
    browser.fields.memoInput.value = "메모";
    if (raw.startsWith("마통")) { browser.fields.expense.checked = false; browser.fields.income.checked = true; }
    browser.fire(browser.form, "ab:quick-restore", { detail: { manual } });
    eq([word ? after().includes(word) : !after().includes(LOAN_TEXT) && !after().includes(FOREIGN_TEXT), block(), submit.disabled], [true, wantBlock, wantBlock === "foreign"], `W5 임시저장에서 되살린 ‘${raw}’(${JSON.stringify(manual)}) — [안내, 막는 까닭, 단추 꺼짐]`);
  }
});

// ── 자산: 새 주소 셋·옛 주소의 운영 바이트 ─────────────────────────────────────
await section("자산 주소", async () => {
  const MOVED = [
    ["/assets/ab-category-rules-v229162.js", "/assets/ab-category-rules-v229165.js", "87b967adacbe8e237a7f9ad6af9b3fad528986067d3b5681a76bebc643ca14ed"],
    ["/assets/mobile-home-shell-v229162.js", "/assets/mobile-home-shell-v229165.js", "ae4e40fbbf6ebd4f72e5255c4f3e0732828e6588900820e370d65cbf0518316c"],
    ["/assets/mobile-home-v229160.js", "/assets/mobile-home-v229165.js", "300c8e30cb3cc9e8f5b901ca23da9d86dd2c8123fc6c77cb25ed10c09184e5e5"],
  ];
  for (const [oldPath, newPath, oldSha] of MOVED) {
    const fresh = await assetText(newPath);
    const etag = `"${newPath.slice(8).replace(/\.(js|css)$/, "-$1")}"`;
    ok(fresh.status === 200 && fresh.etag === etag && /max-age=31536000/.test(fresh.cache) && /immutable/.test(fresh.cache), `자산 ${newPath} 는 1년 캐시·ETag ${etag}(${fresh.status} ${fresh.etag})`);
    const old = await assetText(oldPath);
    ok(old.status === 200 && sha(old.text) === oldSha, `자산 옛 주소 ${oldPath} 는 운영 바이트 그대로(${old.status} ${sha(old.text).slice(0, 12)})`);
    ok(sha(fresh.text) !== oldSha, `자산 ${newPath} 는 옛 바이트와 다르다`);
  }
  const rules = await assetText("/assets/ab-category-rules-v229165.js");
  const oldRules = await assetText("/assets/ab-category-rules-v229162.js");
  ok(rules.text.includes("\"로블록스\"") && !oldRules.text.includes("\"로블록스\""), "자산 새 분류 규칙 주소에만 새 낱말이 있다");
  await fixture(async (fx) => {
    const home = await page(fx, "/app?household_id=house-home&month=2026-07");
    ok(String(home.html).includes('src="/assets/mobile-home-shell-v229165.js"') && !String(home.html).includes("mobile-home-shell-v229162.js"), "자산 홈 화면은 새 홈 셸 주소를 부른다");
  });
});

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
console.log(`분류 낱말·웹 자산(흔한 지출 낱말·분류 이름·메모로 한 번 더·키워드 부분 일치·빠른 검색·띄어 쓴 외화와 대출 이자) (${checks} checks)`);
