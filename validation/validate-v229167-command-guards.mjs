// 카카오 명령·저장 직전 안전망 검사(2026-12-09 다음 판 후보 재현의 카카오 쪽 — K 갈래). 금액·날짜 읽기(nlu/·client/ 의 해석기)는 바꾸지 않았다: 새 판정은 해석기가 낸 기록과
// 받은 글만 보고, 애매하면 저장하지 않고 되묻는다. DB 구조·SQL·운영 변수·새 설정 줄·1년 캐시 자산은 바꾸지 않았다.
//  K1  예산 말: 금액이 있고 ‘예산’ 뒤에 조사만 붙은 낱말(‘예산을 100만원으로’·‘예산은 100만원’)이나 ‘분류 이름 + 예산(+조사)’ 로 붙여 쓴 글(‘식비예산은 30만원’)은 기록으로
//      저장하지 않는다 — 예산 처리기가 설정하거나(금액 뒤 ‘으로·로’ + 해줘·바꿔줘·설정 …, ‘이야·입니다·요·임’, 앞의 ‘한달’ 을 떼고 — 분류 별칭 ‘카페’ = 카페/간식) 예산 안내를 낸다.
//      강한 기록 입력 판정은 예전 그대로(떨어져 쓴 ‘예산’ 만 뺀다)라 길 고르기 읽기·열린 수정 창·명령 관문은 예전과 같고, 기록으로 저장하는 길(1:1 첫 기록·방 기록·저장 지점
//      자동 고름 — isKakaoFirstRecordInput)에서만 뺀다. 열린 수정 창 위의 그 말은 예전처럼 창을 끝낸 뒤 예산 처리기가 받는다(창이 금액·메모 값으로 삼키지 않는다).
//      그대로: ‘예산안 책 15000’(저장), ‘가족 예산 회의 커피 4500’·‘식비 예산 매달 30만원’(안내), 1~12 밖의 달. 바뀌는 것(사용자 결정 4): ‘예산을 초과한 회식 50000’ = 안내.
//  K2  계획·목표: 목표 뒤 조사에 을·를(‘저축 목표를 100만원으로’), 금액 바로 뒤 ‘으로/로’ + 정함·정했·정하기로·잡았·잡음·잡기로·하기로 → 계획 안내(저장 안 함). 날짜를 붙인 말
//      (‘내일 관리비 187000원으로 정했어’)·끝난 일(‘목표 통장에 20만원 넣었음’)은 그대로 저장.
//  K3  점으로만 이은 두 수(‘콜라 1.5 2800’ 의 ‘1.5’)를 해석기가 날짜로 읽었고 그 날이 앞날이거나 오늘(KST)에서 31일 넘게 지난 날이면(사용자 결정 2 — 31일 전은 저장, 32일 전부터
//      되묻기) 저장하지 않고 묻는다. 다른 날짜 말이 함께 있으면 그 말만으로 읽은 날짜가 기록 날짜와 같을 때 묻지 않는다(‘12/5 콜라 1.5 2800’) — 다르면(‘콜라 1.5 2800 12/5’ 가
//      1월 5일로 저장되던 글) 묻는다(날짜 예문 없이). 달력에 없는 수(‘콜라 0.5 2800’·‘생수 2.0 1000’)도 같은 되묻기 글. 예문은 그대로 보내면 한 건 저장된다.
//  K4  ‘방금·아까’ 는 24시간 안에 저장한 내 기록만 가리킨다(사용자 결정 1): 마지막에 저장한 내 기록의 저장 시각(created_at — 이미 읽는 칸)이 24시간보다 오래면 지우기·금액 고치기·
//      지출자 바꾸기 모두 아무것도 바꾸지 않고 그 기록(날짜·번호·내용)과 번호로 고치는 법을 답한다. 저장 시각이 없으면 오래된 것으로 본다. ‘마지막·최근’ 은 그대로.
//  K5  합계 말 합·총합·총액·총계·도합·소계(낱말 경계)를 더해, 합이 안 맞으면 총액 되묻기(‘총·합계’ 와 같은 길). ‘합정역’·‘계란’·‘종합 비타민’ 은 그대로.
//  K6  ‘ㄴ 받침 + 대’ 로 끝나는 이름(순대·현대·군대·건대·연대·인대·근대)은 들은 말이 아니다(저장). ‘준대·올린대·낸대’ 는 그대로 막는다.
//  K7  금액이 하나뿐이고 맨 앞이 ‘이천’·‘사천’(원 없음) + 낱말이거나 2080·1865·1664·4711 + 낱말이면 되묻는다(사용자 결정 3 — 목록만). ‘5000 커피’·‘삼천원 김밥’·‘472 버스’·
//      붙여 쓴 ‘이천쌀 30000’ 은 그대로 저장.
//  K8  조회 말(L): 금액 없는 정확한 꼴만 이미 있는 답으로(기간 + 지출 = 그 기간 요약, ‘내역/기록 보여줘’ = 최근 내역, ‘분류 + 얼마’ = 분류 한 장 — 짧은 꼴은 기본 분류 이름·
//      별칭만, 그 밖의 낱말 ‘커피 얼마’ 는 예전 답·예전 DB 호출). 안내 말(M): 백업·탈퇴·초기화(전체 삭제)·분류 바꾸기·문의·로그인의 안내 글 — 안내만 하고 아무것도 지우지 않는다.
//  K9  취소 안내 글: ‘삭제 NN번’·‘환불 + 글의 금액’(R1-13 — 금액이 하나일 때만, 알림 문자는 적힌 날짜도)·앞에 ‘지출’ 세 갈래(‘결제·승인’ 에 묶지 않는다). 저장하지 않는 것은 그대로.
//  K10 결제수단 말만 붙은 금액 조각(‘카드 5000 커피 4500’ — 5,000원이 따로 한 건)은 맨 금액 되묻기와 같은 길로 묻는다. 결제수단 둘로 나눈 글(‘카드 5000 현금 3000’)·쉼표로
//      나눈 글·결제수단이 기록 뒤에 붙은 글(‘커피 4500 카드’)·결제수단 조각에 조사·낸 말이 붙은 글(‘3000원은 현금으로 냄’)·낸 말이 있는 글(‘신한카드 5000 결제 점심 3000원’)은
//      그대로 저장.
// 검토 1차 고침(R1 — 아래 ‘V22.9.167 검토 1차’ 구역과 각 K 구역의 R1 줄): 묻는 꼴의 예산 말은 설정하지 않고 예산 안내(R1-1), 사용자 분류 이름이 별칭보다 먼저(R1-2), ‘예산’ 앞 한글은
// 분류 이름·별칭·달 말일 때만 예산 말(R1-3), 조사 뒤에 붙인 금액(R1-4), 계획 꼴 뒤 낸 말은 저장(R1-5), 단위 붙은 점 수·조각의 날짜(R1-6)·되풀이한 점 수(R1-7)·그해 달력에 없는
// 점 꼴(R1-8), 앞 건 하나 + 합계 말·‘소계는·total·→·전부·합쳐서’(R1-9), 홀로 선 ‘…대’ 이름만(R1-10), 앞 숫자 이름의 꼬리·괄호·줄바꿈(R1-11), ‘계산기·결제창’ 과 이웃 결제수단
// 예문(R1-12), 하려던 일 하나의 K4 예문·글 금액의 K9 예문(R1-13), 99번을 넘는 번호(R1-14), 조회 전용 구성원의 M 안내(R1-15), 시계 하나(R1-17), M 의 처음 부른 방·미가입·조회
// 전용 구성원 쓰기(R1-18), 되묻기 DB 호출 정확히(R1-19).
// 검토 2차 고침(R2 — 아래 ‘V22.9.167 검토 2차’ 구역과 K4 두 시계·R1-15·R1-18 의 R2 줄): 끝 물음표 뒤 채팅 꾸밈(R2-1), 예산 분류는 지출 분류 먼저(R2-2), 낸 말의 조사·꾸밈(R2-3)과 부정·서류
// (R2-4), 제 날짜·결제수단의 합계 꼬리 조각(R2-5)과 ‘= 금액’ 꼬리(R2-6), 붙여 쓴 ‘…순대’ 는 정한 음식 이름만(R2-7), 맺음 ‘끝’(R2-8)과 이름 글자 ‘도·이’(R2-9), 취소 안내의 금액 예문은
// 원화 거래 금액 하나일 때만(R2-10), 원화 기호를 붙여 쓴 예산 말(R2-11), 점 수가 든 조각마다·앞 숫자 이름의 괄호(R2-12), 긴 글의 판정 시간(R2-13), 두 시계의 지운 기록을 번호가 아닌 id 로
// (R2-15), R1-18 의 줄 값(R2-16), 그날 목록 한도 밖 기록·조회 전용 구성원의 예문 줄(R2-17).
// DB 호출: 되묻기는 1:1 3(느린 길 6)·방 7(표가 없는 모드는 장면의 둘째 요청부터 6, 느린 길 +1)이고 쓰기 0(바탕은 같은 말을 저장했다 — 1:1 8 이상·방 9 이상). ‘방금’ 의 오래된 기록 답은 1:1 9(바탕 지우기 15). ‘예산은 100만원’ 은
// 바탕과 같은 1:1 5. 분류 물음의 짧은 꼴이 아닌 ‘커피 얼마’ 는 바탕과 같은 수(1:1 6·방 7). 새 답(예산 설정·요약·분류 한 장·안내 글)은 그 답의 읽기·쓰기만큼이다.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 시계는 장면마다 고정한다(KST 2026-12-09 수요일 — K3 는 1월·해 끝·2월 29일·자정 둘레 시계도). K4 장면은 Date.now 도 고정 시계로 두고
// 요청이 만든 저장 시각(created_at·updated_at)을 그 요청의 고정 시각으로 바꿔 둔다(벽시계가 어느 날이든 같은 결과 — ‘K4 두 시계’ 만 두 시계를 따로 둔다). 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { app, BASE, counter, fixture, intercept, putSetting, withClock, withoutRoomMention } from "./lib-audit-v22934.mjs";

const PARSER = await import(new URL("../src/modules/nlu/transaction-parser.js", import.meta.url).href);
const GUARDS = await import(new URL("../src/modules/kakao/request-guards.js", import.meta.url).href);
const BUDGET = await import(new URL("../src/modules/kakao/household-budget-commands.js", import.meta.url).href);
const GROUP_LINKS = await import(new URL("../src/modules/kakao/group-links-first-record.js", import.meta.url).href);

const SECRET = "validate-v229167-command-guards-secret";
const hex = (label) => crypto.createHash("sha256").update(`v229167-command-guards-${label}`).digest("hex") + "ab";
const { ok, eq: eqRaw, done } = counter("카카오 명령·안전망(예산 말·계획·점 꼴 날짜·방금 24시간·합계 말·들은 말 이름·앞 숫자 이름·조회 말·안내 말·취소 안내·결제수단 조각) — 바뀌지 않는 말·DB 호출");
const eq = (actual, expected, message) => eqRaw(actual, expected, `${message} (실제 ${JSON.stringify(actual)?.slice(0, 400)})`);
const failures = [];
const check = (fn, label) => { try { fn(); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 600)}`); } };
const run = async (label, task) => { try { await task(); } catch (error) { failures.push(`${label}: ${String(error?.stack || error).split("\n").slice(0, 3).join(" | ").slice(0, 700)}`); } };

const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home 소유자)
const WIFI = "kakao_login:2266"; // 픽스처 user-wifi(house-home 구성원)
const NEWCOMER = "kakao_login:v229167-newcomer"; // 가계부가 없는 처음 온 사람
const TODAY = "2026-12-09";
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
const at = (ymd, hms = "12:00:00") => { globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${ymd}T${hms.length === 5 ? `${hms}:00` : hms}+09:00`); };
const payloadFor = (utterance, { user, room = "" }) => {
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  return { bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] };
};
const outputText = (o) => o?.simpleText?.text ?? [o?.textCard?.title, o?.textCard?.description].filter(Boolean).join("\n");
const rowView = (row) => ({ id: String(row.id), date: String(row.transaction_date || ""), type: row.type, amount: Number(row.amount), category: String(row.category || ""), memo: String(row.memo || ""),
  pay: String(row.payment_method || ""), user: String(row.user_id || ""), deleted: String(row.deleted_at || "") });
// K4 장면만: 요청이 만든 저장 시각(벽시계 — 픽스처는 new Date() 로 적는다)을 그 요청의 고정 시각으로 바꾼다.
const wallNow = Date.now.bind(Date);
let fixedStamps = false;
// V22.9.167 검토 R1-19: 장면 안에서 분류 표를 읽은 적이 있는지(표가 없는 모드는 첫 읽기가 ‘표 없음’ 을 기억해 뒤 요청은 읽지 않는다 — 방 되묻기의 DB 호출 수를 정확히 보려고).
let sceneCatRead = false;
function restamp(fx, from, to) {
  const iso = new Date(globalThis.__AB_QA_FIXED_NOW_MS).toISOString();
  for (const table of ["transactions", "accountbook_transaction_audit"]) {
    for (const row of fx.db[table] || []) {
      for (const key of ["created_at", "updated_at", "deleted_at"]) {
        const time = Date.parse(row[key] || "");
        if (Number.isFinite(time) && time >= from && time <= to) row[key] = iso;
      }
    }
  }
}
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). DB 호출은 답을 낸 뒤의 일(waitUntil)까지 센다. 단추 = 바로답 + 카드의 말 단추, 링크 = 카드의 웹 링크 단추.
async function say(fx, utterance, { user = BIN, room = "", keep = false, gap = 20 } = {}) {
  if (!keep) clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += gap * 1000;
  const before = new Map(fx.db.transactions.map((row) => [String(row.id), JSON.stringify(rowView(row))]));
  const jobs = [];
  let calls = 0, inlineCalls = 0, replied = false, txWrites = 0, writes = 0, budgetWrites = 0, catReads = 0;
  const catSeen = sceneCatRead, writeList = [];
  const restore = intercept(async ({ url, method }) => {
    if (url.pathname.startsWith("/rest/v1/")) { calls += 1; if (!replied) inlineCalls += 1; }
    if (method === "GET" && url.pathname === "/rest/v1/accountbook_categories") catReads += 1;
    if (method !== "GET" && url.pathname === "/rest/v1/transactions") txWrites += 1;
    if (method !== "GET" && url.pathname === "/rest/v1/accountbook_budgets") budgetWrites += 1;
    if (method !== "GET" && url.pathname.startsWith("/rest/v1/") && !/\/rpc\/accountbook_(?:claim_operation|release_operation|auth_attempt)$/.test(url.pathname)) { writes += 1; writeList.push(`${method} ${url.pathname.slice(9)}`); }
    return null;
  });
  const wallStart = wallNow();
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
  if (fixedStamps) restamp(fx, wallStart, wallNow());
  if (catReads) sceneCatRead = true;
  let body = null;
  try { body = JSON.parse(raw); } catch (_) {}
  const outputs = body?.template?.outputs || [];
  const added = [], changed = [], removed = [];
  const now = new Map(fx.db.transactions.map((row) => [String(row.id), row]));
  for (const row of fx.db.transactions) {
    const id = String(row.id);
    if (!before.has(id)) added.push(rowView(row));
    else if (before.get(id) !== JSON.stringify(rowView(row))) changed.push(rowView(row));
  }
  for (const id of before.keys()) if (!now.has(id)) removed.push(id);
  const cardButtons = outputs.flatMap((o) => o?.textCard?.buttons || o?.basicCard?.buttons || []);
  const buttons = [...(body?.template?.quickReplies || []), ...cardButtons.filter((b) => b?.action === "message")].map((q) => ({ label: String(q.label || ""), text: String(q.messageText ?? "") }));
  const links = cardButtons.filter((b) => b?.action === "webLink").map((b) => ({ label: String(b.label || ""), url: String(b.webLinkUrl || "") }));
  const text = outputs.map(outputText).join("\n");
  return { raw, text, plain: room ? withoutRoomMention(text) : text, buttons, links, added, changed, removed, calls, inlineCalls, txWrites, writes, budgetWrites, catReads, catSeen, writeList: writeList.sort() };
}
const sceneWith = (options, task) => withClock(TODAY, () => fixture(async (fx) => {
  resetIsolateState();
  sceneCatRead = false;
  fx.env.KAKAO_SKILL_SECRET = SECRET;
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  putSetting(fx, "kakao_selected_household_v2251:user-wifi", "house-home");
  at(TODAY, "09:00");
  try { return await task(fx); } finally { resetIsolateState(); }
}, options));
const scene = (task) => sceneWith({}, task);
// 같은 장면 안에서 문장마다 처음 상태로 되돌린다(기록·예산·설정 줄과 인스턴스 기억).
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
  const linked = await say(fx, "단톡방 연결 HOME2265", { user: BIN, room });
  if (!/연결/.test(linked.text)) throw new Error(`방 연결 실패: ${linked.text.slice(0, 120)}`);
  return room;
}
const WHERE = ["1:1", "방"];
// 장면 하나를 1:1·방 두 곳에서 돌린다(방은 BIN 이 연결한 house-home 방). 문장마다 처음 상태로 되돌린다.
async function bothPlaces(label, sentences, task) {
  for (const where of WHERE) {
    await run(`${label} [${where}]`, () => scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reset = snapshot(fx);
      for (const item of sentences) {
        reset();
        await task(fx, { where, room, item });
      }
    }));
  }
}
const firstLine = (reply) => reply.plain.split("\n")[0];
const exampleLine = (reply) => {
  const line = reply.plain.split("\n").find((one) => one.startsWith("예: ")) || "";
  return line ? line.slice(3).split(" / ").map((one) => one.trim()).filter(Boolean) : [];
};
const labels = (reply) => reply.buttons.map((b) => `${b.label}→${b.text}`);
const savedView = (rows) => rows.map((r) => `${r.date}|${r.type}|${r.amount}|${r.memo}|${r.pay}`).join(" / ");
const PATH_CALLS = {};
const notePath = (name, reply) => { (PATH_CALLS[name] ||= []).push(reply.calls); };
// 되묻기 공통: 저장·고침·지움 없음, 쓰기 0, DB 호출은 되묻기 길의 수를 정확히 본다(V22.9.167 검토 R1-19 — 앞에는 1:1 3 또는 6·방 6~8 을 허용했다).
//  1:1 = 3(빠른 길 — 강한 기록 글) 또는 6(느린 길 — 설정을 따로 읽는다. 느린 길 글은 ASK_SLOW 에 글자로 적고, 제품 판정과 같은지는 아래 ‘DB 호출’ 에서 따로 본다).
//  방 = 6 + 분류 표 읽기 1(표가 없는 모드는 그 장면에서 처음 읽을 때만 — 첫 읽기가 ‘표 없음’ 을 기억해 뒤 요청은 읽지 않는다) + 느린 길 1.
const ASK_SLOW = new Set(["이천 쌀", "이천\n쌀"]);
const CATEGORIES_ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1";
const ASKED = [];
let askScheduled = 0;
const askList = (list) => { askScheduled += list.length; return list; };
function askCallsFor(reply, where, text) {
  const slow = ASK_SLOW.has(text) ? 1 : 0;
  if (where === "1:1") return { calls: 3 + 3 * slow, catReads: 0 };
  const cat = CATEGORIES_ABSENT && reply.catSeen ? 0 : 1;
  return { calls: 6 + cat + slow, catReads: cat };
}
function expectAsk(reply, where, label, text) {
  check(() => eq(`${reply.added.length}|${reply.changed.length}|${reply.removed.length}|${reply.writes}`, "0|0|0|0", `${label}: 저장·고침·지움·쓰기 없음`), label);
  const want = askCallsFor(reply, where, text);
  check(() => eq(`${reply.calls}|${reply.catReads}`, `${want.calls}|${want.catReads}`, `${label}: DB 호출 ${want.calls}(분류 표 읽기 ${want.catReads} — 되묻기 길)`), label);
  ASKED.push([where, text]);
  notePath(`${where} 되묻기`, reply);
}
function expectSaved(reply, expected, label) {
  // expected: [[날짜, 구분, 금액, 메모(생략하면 보지 않음), 결제수단(생략하면 보지 않음)], ...]
  check(() => eq(reply.added.length, expected.length, `${label}: 저장 ${expected.length}건(${savedView(reply.added)})`), label);
  expected.forEach(([date, type, amount, memo, pay], index) => {
    const row = reply.added[index];
    check(() => ok(row && row.date === date && row.type === type && row.amount === amount && (memo === undefined || row.memo === memo) && (pay === undefined || row.pay === pay),
      `${label}: ${index + 1}번째 저장 = ${date}|${type}|${amount}${memo === undefined ? "" : `|${memo}`}${pay === undefined ? "" : `|${pay}`} (실제 ${row ? savedView([row]) : "없음"})`), label);
  });
}
// 예문을 하나씩(처음 상태에서) 보내 한 건씩 저장되는지 본다.
async function examplesSaveOne(fx, reset, reply, where, room, label, dates = []) {
  const examples = exampleLine(reply);
  check(() => ok(examples.length >= 1, `${label}: 예문 줄이 있다(${reply.plain.split("\n").slice(-1)[0]})`), label);
  for (const [index, example] of examples.entries()) {
    reset();
    const sent = await say(fx, example, { room });
    check(() => ok(sent.added.length === 1 && sent.changed.length === 0 && (!dates[index] || sent.added[0].date === dates[index]),
      `${label} [${where}]: 예문 ‘${example}’ 을 그대로 보내면 한 건 저장(${dates[index] || "날짜 보지 않음"}) (실제 ${savedView(sent.added)} — ${firstLine(sent)})`), label);
  }
}

// ── K1 예산 말 ────────────────────────────────────────────────────────────────────────────────
// [보내는 말, 달, 분류(전체 = __total), 금액, 답의 이름]
const K1_SET = [
  ["예산을 100만원으로", "2026-12", "__total", 1000000, "전체 월"],
  ["예산은 100만원", "2026-12", "__total", 1000000, "전체 월"],
  ["이번 달 예산을 100만원으로 해줘", "2026-12", "__total", 1000000, "전체 월"],
  ["예산 100만원으로 바꿔줘", "2026-12", "__total", 1000000, "전체 월"],
  ["예산 100만원이야", "2026-12", "__total", 1000000, "전체 월"],
  ["한달 예산 100만원", "2026-12", "__total", 1000000, "전체 월"],
  ["식비예산은 30만원", "2026-12", "식비", 300000, "식비"],
  ["식비 예산을 30만원으로 해줘", "2026-12", "식비", 300000, "식비"],
  ["카페 예산 5만원", "2026-12", "카페/간식", 50000, "카페/간식"],
  ["1월 예산 100만원으로 해줘", "2027-01", "__total", 1000000, "전체 월"],
  ["예산을 백만원으로", "2026-12", "__total", 1000000, "전체 월"],
];
const budgetRows = (fx) => (fx.db.accountbook_budgets || []).filter((r) => r.household_id === "house-home" && ["2026-12", "2027-01"].includes(String(r.month)));
await bothPlaces("K1 예산 설정", K1_SET, async (fx, { where, room, item: [text, month, category, amount, name] }) => {
  const reply = await say(fx, text, { room });
  const rows = budgetRows(fx);
  check(() => eq(firstLine(reply), `✅ ${month} ${name} 예산을 설정했어요.`, `K1 [${where}] ‘${text}’ = 예산 설정`), "K1");
  check(() => ok(rows.length === 1 && rows[0].month === month && rows[0].category === category && Number(rows[0].amount) === amount, `K1 [${where}] ‘${text}’: 예산 줄 ${month}·${category}·${amount} 하나 (실제 ${JSON.stringify(rows)})`), "K1");
  check(() => eq(`${reply.added.length}|${reply.changed.length}|${reply.txWrites}|${reply.budgetWrites}`, "0|0|0|1", `K1 [${where}] ‘${text}’: 기록 저장·고침 없음, 예산 쓰기 1`), "K1");
  notePath(`${where} K1 ${text}`, reply);
});
// 예산 안내(예산 줄·기록 모두 그대로)
const K1_GUIDE = [
  ["예산을 100만원으로 잡았어", "💰 예산 사용법"],
  ["예산 100만원 잡음", "💰 예산 사용법"],
  ["예산을 초과한 회식 50000", "등록된 카테고리를 찾지 못했어요.", "‘예산’ 말을 빼고"],
  ["가족 예산 회의 커피 4500", "등록된 카테고리를 찾지 못했어요."],
  ["식비 예산 매달 30만원", "등록된 카테고리를 찾지 못했어요."],
  ["동아리 예산 회식 50000원", "등록된 카테고리를 찾지 못했어요."],
  ["13월 식비 예산 30만원", "💰 예산 사용법"],
  ["예산 확인", "💰 2026-12 예산 현황"],
];
await bothPlaces("K1 예산 안내·그대로", K1_GUIDE, async (fx, { where, room, item: [text, head, includes] }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), head, `K1 [${where}] ‘${text}’ 첫 줄`), "K1");
  if (includes) check(() => ok(reply.plain.includes(includes), `K1 [${where}] ‘${text}’: ${includes}`), "K1");
  check(() => eq(`${reply.added.length}|${reply.changed.length}|${reply.txWrites}|${reply.budgetWrites}|${budgetRows(fx).length}`, "0|0|0|0|0", `K1 [${where}] ‘${text}’: 기록·예산 줄 그대로`), "K1");
});
await bothPlaces("K1 그대로 저장", [["예산안 책 15000", 15000, "예산안 책"]], async (fx, { where, room, item: [text, amount, memo] }) => {
  const reply = await say(fx, text, { room });
  expectSaved(reply, [[TODAY, "expense", amount, memo]], `K1 [${where}] ‘${text}’`);
  check(() => eq(budgetRows(fx).length, 0, `K1 [${where}] ‘${text}’: 예산 줄 없음`), "K1");
});
// 열린 수정 창 위의 예산 말: 창이 금액·메모 값으로 삼키지 않고(기록 그대로) 예산 처리기가 받는다. 떨어져 쓴 ‘예산 100만원’ 은 예전처럼 메모 칸의 값이다.
await run("K1 수정 창", () => scene(async (fx) => {
  const reset = snapshot(fx);
  for (const [steps, last, expectHead, expectMemo] of [
    [["수정 01번"], "예산을 100만원으로", "✅ 2026-12 전체 월 예산을 설정했어요.", "커피"],
    [["수정 01번"], "예산은 100만원", "✅ 2026-12 전체 월 예산을 설정했어요.", "커피"],
    [["수정 01번"], "식비예산은 30만원", "✅ 2026-12 식비 예산을 설정했어요.", "커피"],
    [["수정 01번", "금액"], "예산을 100만원으로", "✅ 2026-12 전체 월 예산을 설정했어요.", "커피"],
    [["수정 01번", "내용"], "예산을 100만원으로", "✅ 2026-12 전체 월 예산을 설정했어요.", "커피"],
    [["수정 01번", "내용"], "예산 100만원", "✅ 01번 내용을 '예산 100만원'으로 변경했어요.", "예산 100만원"],
  ]) {
    reset();
    const saved = await say(fx, "커피 4500");
    const id = saved.added[0]?.id;
    for (const step of steps) await say(fx, step);
    const reply = await say(fx, last);
    const row = fx.db.transactions.find((r) => String(r.id) === String(id));
    check(() => eq(firstLine(reply), expectHead, `K1 수정 창 ${steps.join(" → ")} → ‘${last}’ 첫 줄`), "K1 수정 창");
    check(() => ok(row && Number(row.amount) === 4500 && String(row.memo) === expectMemo && !reply.added.length, `K1 수정 창 ‘${last}’: 01번 금액 4500·메모 ${expectMemo} 그대로, 새 기록 없음 (실제 ${row ? `${row.amount}|${row.memo}` : "없음"}|${savedView(reply.added)})`), "K1 수정 창");
  }
}));
// 가계부가 없는 처음 온 사람: 예산 말은 첫 기록으로 저장하지 않는다(예전에는 ‘예산은 100만원’ 이 지출 100만원 첫 기록이었다).
await run("K1 처음 온 사람", () => scene(async (fx) => {
  const reset = snapshot(fx);
  for (const text of ["예산을 100만원으로", "예산은 100만원", "식비예산은 30만원"]) {
    reset();
    const reply = await say(fx, text, { user: NEWCOMER });
    check(() => ok(reply.added.length === 0 && reply.txWrites === 0 && !/저장했어요/.test(reply.plain), `K1 처음 온 사람 ‘${text}’: 기록 저장 없음 (실제 ${savedView(reply.added)} — ${firstLine(reply)})`), "K1 처음 온 사람");
  }
  reset();
  const record = await say(fx, "커피 4500", { user: NEWCOMER });
  check(() => eq(record.added.length, 1, "K1 처음 온 사람 ‘커피 4500’ 은 예전처럼 첫 기록 저장"), "K1 처음 온 사람");
}));

// ── K2 계획·목표 ──────────────────────────────────────────────────────────────────────────────
const PLAN_HEAD = "앞으로의 계획·목표로 보여서 기록하지 않았어요.";
const K2_ASK = ["저축 목표를 100만원으로", "목표를 100만원으로 잡음", "목표 금액을 100만원으로", "생활비 100만원으로 정했어", "이번 달 생활비 100만원으로 하기로 했어",
  "식비 30만원으로 잡았어", "용돈 30만원으로 정함", "삼십만원으로 정했어"];
await bothPlaces("K2 계획 되묻기", askList(K2_ASK), async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), PLAN_HEAD, `K2 [${where}] ‘${text}’ = 계획 안내`), "K2");
  expectAsk(reply, where, `K2 [${where}] ‘${text}’`, text);
});
const K2_SAME = [
  ["목표 통장에 20만원 넣었음", [[TODAY, "expense", 200000]]],
  ["목표 달성 기념 케이크 32000원", [[TODAY, "expense", 32000]]],
  ["용돈 30만원 받음", [[TODAY, "income", 300000]]],
  ["점심 9000원으로 했어", [[TODAY, "expense", 9000]]],
  ["내일 관리비 187000원으로 정했어", [["2026-12-10", "expense", 187000]]],
  ["목표 3번 달성 5000", [[TODAY, "expense", 5000]]],
  // 금액이 ‘으로/로’ 바로 앞이 아니면 계획 말이 아니다(고른 메뉴를 적은 기록).
  ["메뉴 짜장면으로 정함 8000", [[TODAY, "expense", 8000]]],
  ["점심 김밥으로 정했어 4500", [[TODAY, "expense", 4500]]],
];
await bothPlaces("K2 그대로 저장", K2_SAME, async (fx, { where, room, item: [text, expected] }) => {
  expectSaved(await say(fx, text, { room }), expected, `K2 그대로 [${where}] ‘${text}’`);
});
await bothPlaces("K2 그대로 답", [["커피 5000원으로 수정", "기록을 고치거나 지우려는 말로 보여서 새 기록으로 저장하지 않았어요."], ["저축 목표는 100만원", PLAN_HEAD]], async (fx, { where, room, item: [text, head] }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(firstLine(reply) === head && reply.added.length === 0, `K2 그대로 [${where}] ‘${text}’ = ${head} (실제 ${firstLine(reply)})`), "K2");
});

// ── K3 점으로 쓴 소수 ─────────────────────────────────────────────────────────────────────────
const dotHead = (token, label) => `‘${token}’ 부분이 날짜${label ? `(${label})` : ""}인지 수량인지 알 수 없어서 저장하지 않았어요.`;
// [보내는 말, 점 꼴 글, 날짜 이름(없으면 달력에 없는 수), 날짜 예문의 날짜(없으면 날짜 예문 없음)]
const K3_ASK = [
  ["콜라 1.5 2800", "1.5", "1월 5일", "2026-01-05"],
  ["11.7 커피 4500", "11.7", "11월 7일", "2026-11-07"],
  ["12.10 커피 4500", "12.10", "12월 10일", "2026-12-10"],
  ["우유 2.3 4500", "2.3", "2월 3일", "2026-02-03"],
  ["1.5 월세 500000", "1.5", "1월 5일", "2026-01-05"],
  ["콜라 1.5 2800 카드", "1.5", "1월 5일", "2026-01-05"],
  ["콜라 1.5. 2800", "1.5", "1월 5일", "2026-01-05"],
  ["평점 4.5 맛집 30000", "4.5", "4월 5일", "2026-04-05"],
  ["콜라 1.5 2800, 커피 4500", "1.5", "1월 5일", ""],
  ["콜라 1.5 2800 12/5", "1.5", "1월 5일", ""],
  ["1.5 월세 500000 12월 1일", "1.5", "1월 5일", ""],
];
await bothPlaces("K3 점 꼴 되묻기", askList(K3_ASK), async (fx, { where, room, item: [text, token, label, exampleDate] }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), dotHead(token, label), `K3 [${where}] ‘${text}’ 첫 줄`), "K3");
  check(() => ok(labels(reply).includes("오늘기록→오늘기록"), `K3 [${where}] ‘${text}’: [오늘기록]`), "K3");
  expectAsk(reply, where, `K3 [${where}] ‘${text}’`, text);
  const examples = exampleLine(reply);
  check(() => ok(exampleDate ? examples.length === 2 : examples.length === 1, `K3 [${where}] ‘${text}’: 예문 ${exampleDate ? "둘(날짜·수량)" : "하나(수량 — 날짜 예문 없음)"} (실제 ${JSON.stringify(examples)})`), "K3");
  const reset = snapshot(fx);
  await examplesSaveOne(fx, reset, reply, where, room, `K3 ‘${text}’`, exampleDate ? [exampleDate, TODAY] : [TODAY]);
});
// 달력에 없는 수: 해석기가 ‘달력에 없는 날짜’ 로 막는 자리에서 같은 되묻기 글(DB 호출 0).
await bothPlaces("K3 달력에 없는 수", [["콜라 0.5 2800", "0.5"], ["생수 2.0 1000", "2.0"], ["콜라 13.5 2800", "13.5"]], async (fx, { where, room, item: [text, token] }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(firstLine(reply) === dotHead(token, "") && reply.added.length === 0 && reply.calls === 0, `K3 [${where}] ‘${text}’ = 같은 되묻기 글·DB 호출 0 (실제 ${firstLine(reply)} · ${reply.calls})`), "K3");
  check(() => eq(JSON.stringify(exampleLine(reply)), JSON.stringify(["콜라 1.5L 2800"]), `K3 [${where}] ‘${text}’: 수량 예문`), "K3");
});
const K3_SAME = [
  ["11.8 커피 4500", "2026-11-08"], ["12.9 커피 4500", TODAY], ["12.5 커피 4500", "2026-12-05"], ["11.30 커피 4500", "2026-11-30"],
  ["어제 콜라 1.5 2800", "2026-12-08"], ["올해 1월 5일 콜라 1.5 2800", "2026-01-05"] /* V22.9.185 N8: 해가 없으면 내년인지 묻는다 */, ["12/5 콜라 1.5 2800", "2026-12-05"],
  ["콜라 1.5L 2800", TODAY], ["삼겹살 1.2kg 30000", TODAY], ["커피 4.5천원", TODAY, 4500], ["커피 1.2만", TODAY, 12000], ["1.5배 적립 3000", TODAY, 3000],
];
await bothPlaces("K3 그대로 저장", K3_SAME, async (fx, { where, room, item: [text, date, amount] }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(reply.added.length === 1 && reply.added[0].date === date && (!amount || reply.added[0].amount === amount), `K3 그대로 [${where}] ‘${text}’ = ${date}${amount ? ` ${amount}` : ""} 한 건 (실제 ${savedView(reply.added)} — ${firstLine(reply)})`), "K3");
});
// 시계 둘레: 31일 전은 저장, 32일 전·앞날은 되묻기 — 1월·해 끝·2월 29일·자정 둘레(1:1).
const K3_CLOCKS = [
  ["2026-12-09", "00:00:30", [["11.8 커피 4500", "2026-11-08"], ["11.7 커피 4500", ""], ["12.10 커피 4500", ""], ["12.9 커피 4500", TODAY]]],
  ["2026-12-09", "23:59:30", [["11.8 커피 4500", "2026-11-08"], ["11.7 커피 4500", ""], ["12.10 커피 4500", ""]]],
  ["2027-01-03", "12:00:00", [["12.31 커피 4500", "2026-12-31"], ["12.3 커피 4500", "2026-12-03"], ["12.2 커피 4500", ""], ["1.5 콜라 2800", ""], ["1.3 커피 4500", "2027-01-03"]]],
  ["2027-01-01", "00:00:30", [["12.1 커피 4500", "2026-12-01"], ["11.30 커피 4500", ""]]],
  ["2026-12-31", "23:59:30", [["12.31 커피 4500", "2026-12-31"], ["11.30 커피 4500", "2026-11-30"], ["11.29 커피 4500", ""], ["1.5 콜라 2800", ""]]],
  ["2028-02-29", "00:00:30", [["1.29 커피 4500", "2028-01-29"], ["1.28 커피 4500", ""], ["2.29 커피 4500", "2028-02-29"], ["3.1 커피 4500", ""]]],
  ["2028-02-29", "23:59:30", [["1.29 커피 4500", "2028-01-29"], ["1.28 커피 4500", ""]]],
  ["2028-03-31", "12:00:00", [["2.29 커피 4500", "2028-02-29"]]],
  ["2028-04-01", "12:00:00", [["2.29 커피 4500", ""]]],
];
await run("K3 시계 둘레", () => scene(async (fx) => {
  const reset = snapshot(fx);
  for (const [ymd, hms, cases] of K3_CLOCKS) {
    for (const [text, date] of cases) {
      reset();
      at(ymd, hms);
      const reply = await say(fx, text, { gap: 0 });
      if (date) check(() => ok(reply.added.length === 1 && reply.added[0].date === date, `K3 시계 ${ymd} ${hms} ‘${text}’ = ${date} 저장 (실제 ${savedView(reply.added)} — ${firstLine(reply)})`), "K3 시계");
      else {
        check(() => ok(reply.added.length === 0 && /인지 수량인지 알 수 없어서 저장하지 않았어요\.$/.test(firstLine(reply)), `K3 시계 ${ymd} ${hms} ‘${text}’ = 되묻기 (실제 ${savedView(reply.added)} — ${firstLine(reply)})`), "K3 시계");
        // 날짜 예문은 그 시계에서도 답이 보여 준 날짜(‘날짜(2026년 12월 2일)’ — 해가 다르면 해까지)로 한 건 저장된다.
        const examples = exampleLine(reply);
        const label = /날짜\((?:(\d{4})년 )?(\d{1,2})월 (\d{1,2})일\)/.exec(firstLine(reply));
        const shown = label ? `${label[1] || ymd.slice(0, 4)}-${label[2].padStart(2, "0")}-${label[3].padStart(2, "0")}` : "";
        check(() => ok(!!shown, `K3 시계 ${ymd} ${hms} ‘${text}’: 답에 날짜 이름 (실제 ${firstLine(reply)})`), "K3 시계");
        if (examples.length === 2) {
          reset();
          at(ymd, hms);
          const sent = await say(fx, examples[0], { gap: 0 });
          check(() => ok(sent.added.length === 1 && sent.added[0].date === shown, `K3 시계 ${ymd} ${hms} 예문 ‘${examples[0]}’ = ${shown} 한 건 저장 (실제 ${savedView(sent.added)} — ${firstLine(sent)})`), "K3 시계");
        }
      }
    }
  }
}));

// ── K4 방금·아까 24시간 ───────────────────────────────────────────────────────────────────────
// 장면 안에서 Date.now 를 고정 시계로 둔다(판정은 요청의 기준 시각 하나 — qaFixedNowMs, 운영에서는 Date.now. V22.9.167 검토 R1-17 앞에는 벽시계·고정 시계 둘 다 24시간을 넘을 때만
// 오래됨이었다). 요청이 만든 저장 시각은 say 가 고정 시각으로 바꾼다.
const fixedClockScene = (task) => scene(async (fx) => {
  const original = Date.now;
  Date.now = () => globalThis.__AB_QA_FIXED_NOW_MS;
  fixedStamps = true;
  try { return await task(fx); } finally { Date.now = original; fixedStamps = false; }
});
const staleHead = (word) => `‘${word}’${word === "아까" ? "는" : "은"} 24시간 안에 저장한 기록만 가리켜요. 마지막에 저장한 기록은 그보다 오래돼서 아무것도 바꾸지 않았어요.`;
const HOUR = 60 * 60 * 1000;
const setCreated = (fx, id, ms) => { const row = fx.db.transactions.find((r) => String(r.id) === String(id)); row.created_at = new Date(ms).toISOString(); row.updated_at = row.created_at; };
await run("K4 픽스처의 마지막 기록(저장 시각 없음)", () => fixedClockScene(async (fx) => {
  const reset = snapshot(fx);
  for (const [text, word] of [["방금 거 삭제", "방금"], ["아까 거 삭제", "아까"], ["방금 거 5000원으로", "방금"], ["아까 거 5000원으로", "아까"], ["방금 거 지출자 엄마", "방금"]]) {
    for (const where of WHERE) {
      reset();
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, text, { room });
      // V22.9.179(답 줄이기): 기록 줄이 ‘01번 메모 · 수입 금액 · 결제수단 · 분류’ 꼴이다(날짜 머리는 그대로).
      check(() => eq(reply.plain.split("\n").slice(0, 2).join("\n"), `${staleHead(word)}\n2026년 7월 1일 01번 7월 월급 · 수입 3,200,000원 · 급여통장 · 급여`, `K4 [${where}] ‘${text}’: 오래된 기록 답(그 기록·번호)`), "K4");
      check(() => eq(`${reply.added.length}|${reply.changed.length}|${reply.removed.length}|${reply.writes}`, "0|0|0|0", `K4 [${where}] ‘${text}’: 아무것도 바꾸지 않음`), "K4");
      notePath(`${where} K4 오래된 기록`, reply);
    }
  }
  // V22.9.167 검토 R1-13: 예문은 하려던 일 하나다 — 지우기 = ‘삭제 NN번’, 금액 고치기 = 받은 글의 금액(‘방금 거 5000원으로’ → ‘수정 NN번 금액 5000’), 그 밖(결제수단·분류·지출자 …) =
  // 그 기록의 수정 창을 여는 ‘수정 NN번’(앞에는 늘 ‘수정 01번 금액 13000 / 삭제 01번’ 이라 지어낸 금액 13000 을 그대로 보내면 그 금액으로 고쳐졌다). 예문을 그대로 보내 뜻대로 되는지 본다.
  // V22.9.179 Codex 재검토(제품 P1-1): 해를 뺀 ‘7월 1일’ 은 30일 뒤(새해)에 보내면 2027년 7월 1일로 읽혀 — 12월의 지난 7월 기록 안내는 해를 붙인다.
  const removedOne = (sent) => /^🗑️ 2026년 7월 1일 01번 기록을 삭제했어요\./.test(firstLine(sent)) && sent.removed.length + sent.changed.length === 1;
  const amountTo = (amount) => (sent) => sent.changed.length === 1 && sent.changed[0].amount === amount && sent.removed.length === 0 && sent.added.length === 0;
  const opened = (sent) => sent.plain.includes("무엇을 바꿀까요?") && sent.added.length + sent.changed.length + sent.removed.length === 0;
  const K4_EXAMPLES = [
    ["방금 거 삭제", "2026년 7월 1일 삭제 01번", removedOne], ["방금 거 지워줘", "2026년 7월 1일 삭제 01번", removedOne], ["아까 거 삭제", "2026년 7월 1일 삭제 01번", removedOne],
    ["방금 거 5000원으로", "2026년 7월 1일 수정 01번 금액 5000", amountTo(5000)], ["아까 거 5000원으로", "2026년 7월 1일 수정 01번 금액 5000", amountTo(5000)],
    ["방금 거 지출자 엄마", "2026년 7월 1일 수정 01번", opened], ["아까 거 카드로", "2026년 7월 1일 수정 01번", opened], ["방금 분류 외식으로 바꿔줘", "2026년 7월 1일 수정 01번", opened],
  ];
  for (const where of WHERE) {
    for (const [text, example, done] of K4_EXAMPLES) {
      reset();
      const room = where === "방" ? await newRoom(fx) : "";
      const stale = await say(fx, text, { room });
      check(() => eq(stale.plain.split("\n")[2] || "", `이 기록이 맞으면 번호로 보내 주세요. 예: ${example}`, `K4 [${where}] ‘${text}’ 예문 = 하려던 일 하나`), "K4 예문");
      const sent = await say(fx, example, { room });
      check(() => ok(done(sent), `K4 [${where}] ‘${text}’ 의 예문 ‘${example}’ 을 그대로 보내면 뜻대로 (실제 ${firstLine(sent)} · 고침 ${savedView(sent.changed)} · 지움 ${sent.removed.length})`), "K4 예문");
    }
  }
  // 되묻기 뒤에 이어 보낸 ‘방금’ 도 같은 판정(되묻은 글은 저장되지 않았다 — 마지막 기록은 픽스처의 오래된 기록).
  reset();
  const asked = await say(fx, "만 오천 점심");
  const after = await say(fx, "방금 거 삭제");
  check(() => ok(asked.added.length === 0 && firstLine(after) === staleHead("방금") && after.removed.length === 0, `K4 ‘만 오천 점심 >> 방금 거 삭제’: 되묻기 뒤 오래된 기록 답·지움 없음 (실제 ${firstLine(after)})`), "K4");
  // ‘마지막·최근’ 은 그대로(오래된 기록이어도 예전처럼 고친다).
  for (const [text, expectHead] of [["마지막 거 삭제", "🗑️ 2026년 7월 1일 01번 기록을 삭제했어요."], ["최근 기록 삭제", "🗑️ 2026년 7월 1일 01번 기록을 삭제했어요."], ["마지막 거 5000원으로", "✅ 01번 금액을 5,000원으로 변경했어요."]]) {
    reset();
    const reply = await say(fx, text);
    check(() => ok(firstLine(reply) === expectHead && reply.removed.length + reply.changed.length === 1, `K4 그대로 ‘${text}’ = ${expectHead} (실제 ${firstLine(reply)})`), "K4");
  }
}));
await run("K4 24시간 경계·고친 옛 기록·남의 기록", () => fixedClockScene(async (fx) => {
  const reset = snapshot(fx);
  // 저장한 지 꼭 24시간이면 가리킨다(지움), 24시간 1초면 오래됨(그대로).
  for (const [age, word, text, gone] of [[24 * HOUR, "방금", "방금 거 삭제", true], [24 * HOUR + 1000, "방금", "방금 거 삭제", false],
    [24 * HOUR, "아까", "아까 거 5000원으로", true], [24 * HOUR + 1000, "아까", "아까 거 5000원으로", false], [24 * HOUR + 1000, "방금", "방금 거 지출자 WIFI♥", false]]) {
    reset();
    const saved = await say(fx, "커피 4500");
    const id = saved.added[0]?.id;
    at(TODAY, "15:00:00");
    setCreated(fx, id, globalThis.__AB_QA_FIXED_NOW_MS - age);
    const reply = await say(fx, text, { gap: 0 });
    const row = fx.db.transactions.find((r) => String(r.id) === String(id));
    if (gone) check(() => ok(reply.removed.length + reply.changed.length === 1 && firstLine(reply) !== staleHead(word), `K4 경계 ${age / 1000}초 ‘${text}’: 가리켜 고친다 (실제 ${firstLine(reply)})`), "K4 경계");
    else check(() => ok(firstLine(reply) === staleHead(word) && reply.removed.length === 0 && reply.changed.length === 0 && row && Number(row.amount) === 4500 && String(row.user_id) === "user-bin",
      `K4 경계 ${age / 1000}초 ‘${text}’: 오래된 기록 답·그대로 (실제 ${firstLine(reply)})`), "K4 경계");
  }
  // 고친 지 얼마 안 된 옛 기록: 이틀 전에 저장하고 방금 번호로 고친 기록도 ‘방금’ 이 가리키지 않는다(저장 시각을 본다).
  reset();
  const saved = await say(fx, "커피 4500");
  const id = saved.added[0]?.id;
  setCreated(fx, id, globalThis.__AB_QA_FIXED_NOW_MS - 48 * HOUR);
  const edited = await say(fx, "수정 01번 금액 5000");
  // 운영 DB 는 고칠 때 updated_at 을 트리거가 지금 시각으로 바꾼다(픽스처에는 트리거가 없다) — 같게 맞춘다.
  { const row = fx.db.transactions.find((r) => String(r.id) === String(id)); if (row) row.updated_at = new Date(globalThis.__AB_QA_FIXED_NOW_MS).toISOString(); }
  const reply = await say(fx, "방금 거 삭제");
  check(() => ok(/금액을 5,000원으로 변경했어요/.test(edited.plain) && firstLine(reply) === staleHead("방금") && reply.plain.includes("01번 커피 · 5,000원") && reply.removed.length === 0, // V22.9.179(답 줄이기): 기록 줄 ‘01번 커피 · 5,000원 · …’
    `K4 고친 옛 기록: 번호로 고친 뒤에도 ‘방금’ 은 오래된 기록 답 (실제 ${firstLine(edited)} → ${reply.plain.split("\n").slice(0, 2).join(" ⏎ ")})`), "K4 고친 옛 기록");
  // 남의 기록: 다른 구성원이 방금 저장한 기록은 내 ‘방금’ 이 아니다 — 내 마지막 기록(픽스처, 저장 시각 없음)이 오래돼 아무것도 바꾸지 않는다.
  reset();
  const other = await say(fx, "점심 9000", { user: WIFI });
  const mine = await say(fx, "방금 거 삭제");
  const otherRow = fx.db.transactions.find((r) => String(r.id) === String(other.added[0]?.id));
  check(() => ok(other.added.length === 1 && firstLine(mine) === staleHead("방금") && mine.removed.length === 0 && otherRow && !otherRow.deleted_at,
    `K4 남의 기록: WIFI 의 방금 기록은 그대로, 내 ‘방금’ 은 오래된 기록 답 (실제 ${firstLine(mine)})`), "K4 남의 기록");
  // 방금 저장한 내 기록은 예전처럼 가리킨다(지움·금액 고침).
  for (const [text, expectHead] of [["방금 거 삭제", "🗑️ 01번 기록을 삭제했어요."], ["방금 거 5000원으로", "✅ 01번 금액을 5,000원으로 변경했어요."], ["아까 거 삭제", "🗑️ 01번 기록을 삭제했어요."]]) {
    reset();
    await say(fx, "커피 4500");
    const fresh = await say(fx, text);
    check(() => ok(firstLine(fresh) === expectHead && fresh.removed.length + fresh.changed.length === 1, `K4 방금 저장한 기록 ‘${text}’ = ${expectHead} (실제 ${firstLine(fresh)})`), "K4 그대로");
  }
}));
// V22.9.167 검토 R1-14: 번호가 99를 넘는 기록(그날 100번째 뒤)은 번호 명령(두 자리)으로 고칠 수 없다 — 예문 대신 웹 가계부 ‘거래 내역’ 안내(앞에는 ‘삭제 100번’ 같은 쓸 수 없는 예문).
await run("K4 그날 100번째 기록", () => fixedClockScene(async (fx) => {
  const tpl = fx.db.transactions.find((r) => r.household_id === "house-home" && r.user_id === "user-bin" && !r.deleted_at);
  const base = globalThis.__AB_QA_FIXED_NOW_MS - 8 * 24 * HOUR;
  for (let i = 1; i <= 100; i += 1) {
    const stamp = new Date(base + i * 1000).toISOString();
    fx.db.transactions.push({ ...structuredClone(tpl), id: `tx-v229167-many-${i}`, transaction_date: "2026-12-01", amount: 1000 + i, memo: `많은기록${i}`, raw_text: `많은기록${i} ${1000 + i}`, created_at: stamp, updated_at: stamp });
  }
  const reset = snapshot(fx);
  for (const where of WHERE) {
    for (const [text, word, verb] of [["방금 거 지워줘", "방금", "지워"], ["방금 거 5000원으로", "방금", "고쳐"], ["아까 거 카드로", "아까", "고쳐"]]) {
      reset();
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, text, { room });
      // V22.9.179(답 줄이기): 기록 줄이 ‘12월 1일 100번 많은기록100 · 수입 1,100원 · 급여통장 · 급여’ 꼴이다.
      check(() => eq(reply.plain.split("\n").slice(0, 3).join("\n"), [staleHead(word), "12월 1일 100번 많은기록100 · 수입 1,100원 · 급여통장 · 급여",
        `이 기록이 맞으면 웹 가계부 ‘거래 내역’에서 ${verb} 주세요. 채팅의 번호 명령은 99번까지예요.`].join("\n"), `K4 [${where}] 그날 100번째 기록 ‘${text}’ = 웹 안내`), "K4 100번째");
      check(() => eq(`${reply.added.length}|${reply.changed.length}|${reply.removed.length}|${reply.writes}`, "0|0|0|0", `K4 [${where}] 그날 100번째 기록 ‘${text}’: 아무것도 바꾸지 않음`), "K4 100번째");
    }
  }
}));
// V22.9.167 검토 R1-17: 오래됨 판정은 요청 하나의 기준 시각 하나(qaFixedNowMs — 운영에서는 Date.now)다. 벽시계와 고정 시계를 따로 둔 장면(Date.now 를 고정하지 않는다):
//  고정 시각 = 벽시계 + 400일, 저장 시각 = 고정 시각 − 48시간 → 오래됨(앞에는 벽시계로도 재서 ‘벽시계보다 뒤에 저장한 기록’ 이라 24시간 안으로 보고 지웠다).
//  고정 시각 = 벽시계 − 400일, 저장 시각 = 고정 시각 − 1시간 → 가리킨다(벽시계로만 재면 400일 지난 기록이라 오래됨이 된다).
await run("K4 두 시계", () => scene(async (fx) => {
  const reset = snapshot(fx);
  for (const [shift, age, stale] of [[400 * 24 * HOUR, 48 * HOUR, true], [-400 * 24 * HOUR, HOUR, false]]) {
    reset();
    globalThis.__AB_QA_FIXED_NOW_MS = Date.now() + shift;
    const saved = await say(fx, "커피 4500", { gap: 0 });
    const id = saved.added[0]?.id;
    setCreated(fx, id, globalThis.__AB_QA_FIXED_NOW_MS - age);
    const reply = await say(fx, "방금 거 삭제", { gap: 0 });
    const row = fx.db.transactions.find((r) => String(r.id) === String(id));
    if (stale) check(() => ok(saved.added.length === 1 && firstLine(reply) === staleHead("방금") && reply.removed.length + reply.changed.length === 0 && row && !row.deleted_at,
      `K4 두 시계(고정 = 벽시계 + 400일, 48시간 전 저장): 오래된 기록 답·그대로 (실제 ${firstLine(reply)})`), "K4 두 시계");
    // V22.9.167 검토 R2-15: 지운 기록은 번호가 아니라 id 로 본다 — 고정 시각이 벽시계 − 400일이면 그날에 픽스처의 다른 기록(7월 1일 ‘7월 월급’ 등)이 있을 수 있어 번호가 01번이 아닐 수 있다
    // (앞에는 ‘01번’ 을 단언해 벽시계 2027-08-05 에 실패했다).
    else check(() => ok(saved.added.length === 1 && /^🗑️ \d{2}번 기록을 삭제했어요\./.test(firstLine(reply)) && reply.removed.length + reply.changed.length === 1
      && (reply.removed.includes(String(id)) || (reply.changed.length === 1 && reply.changed[0].id === String(id) && !!reply.changed[0].deleted)),
      `K4 두 시계(고정 = 벽시계 − 400일, 1시간 전 저장): 방금 저장한 그 기록(id ${id})을 가리켜 지운다 (실제 ${firstLine(reply)} · 바뀐 ${JSON.stringify(reply.changed.map((r) => [r.id, !!r.deleted]))} · 지운 ${JSON.stringify(reply.removed)})`), "K4 두 시계");
  }
}));

// ── K5 합계 말 ────────────────────────────────────────────────────────────────────────────────
const TOTAL_HEAD = "총액과 내역이 함께 적혀 있어서 저장하지 않았어요.";
await bothPlaces("K5 합계 말 되묻기", askList(["합", "소계", "총합", "총액", "총계", "도합"].map((word) => `김밥 3000 떡볶이 5000 ${word} 9000`)), async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), TOTAL_HEAD, `K5 [${where}] ‘${text}’ = 총액 되묻기`), "K5");
  expectAsk(reply, where, `K5 [${where}] ‘${text}’`, text);
  const reset = snapshot(fx);
  await examplesSaveOne(fx, reset, reply, where, room, `K5 ‘${text}’`, [TODAY]);
});
const K5_SAME = [
  ["김밥 3000 떡볶이 5000 합 8000", [[TODAY, "expense", 3000], [TODAY, "expense", 5000]]],
  ["김밥 3000 떡볶이 5000 합계 8000", [[TODAY, "expense", 3000], [TODAY, "expense", 5000]]],
  ["합정역 택시 8000", [[TODAY, "expense", 8000, "합정역 택시"]]],
  ["계란 3000", [[TODAY, "expense", 3000, "계란"]]],
  ["결합 상품 5000", [[TODAY, "expense", 5000, "결합 상품"]]],
  ["종합 비타민 30000", [[TODAY, "expense", 30000, "종합 비타민"]]],
  ["총각김치 12000", [[TODAY, "expense", 12000, "총각김치"]]],
  // 합계 말 앞 글자 경계: 낱말 안의 ‘합’(백합)은 합계 말이 아니다(합계 판정은 금액이 셋 이상일 때만 본다).
  ["백합 5000 장미 3000", [[TODAY, "expense", 5000, "백합"], [TODAY, "expense", 3000, "장미"]]],
  ["백합 5000 장미 3000 안개꽃 2000", [[TODAY, "expense", 5000, "백합"], [TODAY, "expense", 3000, "장미"], [TODAY, "expense", 2000, "안개꽃"]]],
];
await bothPlaces("K5 그대로 저장", K5_SAME, async (fx, { where, room, item: [text, expected] }) => {
  expectSaved(await say(fx, text, { room }), expected, `K5 그대로 [${where}] ‘${text}’`);
});

// ── K6 들은 말 이름 ───────────────────────────────────────────────────────────────────────────
const K6_SAVE = [["5000 순대", 5000, "순대"], ["택시 15000 건대", 15000, "택시 건대"], ["주유 50000 현대", 50000, "주유 현대"], ["치킨 20000 군대", 20000, "치킨 군대"],
  ["밥 9000 연대", 9000, "밥 연대"], ["병원 30000 인대", 30000, "병원 인대"], ["구천 순대", 9000, "순대"], ["5000 순대요", 5000, "순대요"]];
await bothPlaces("K6 이름 저장", K6_SAVE, async (fx, { where, room, item: [text, amount, memo] }) => {
  expectSaved(await say(fx, text, { room }), [[TODAY, "expense", amount, memo]], `K6 [${where}] ‘${text}’`);
});
await bothPlaces("K6 들은 말 그대로 막음", ["엄마가 5만원 준대", "월세 5만원 올린대", "친구가 2만원 낸대"], async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(firstLine(reply) === "다른 사람에게 들은 말로 보여서 기록하지 않았어요." && reply.added.length === 0, `K6 그대로 [${where}] ‘${text}’ = 들은 말 안내 (실제 ${firstLine(reply)})`), "K6");
});

// ── K7 앞 숫자 이름 ───────────────────────────────────────────────────────────────────────────
// [보내는 말, 금액으로 읽힌 글, 읽은 금액]
const K7_ASK = [["이천 쌀", "이천", "2,000"], ["2080 치약", "2080", "2,080"], ["1865 와인", "1865", "1,865"], ["1664 블랑", "1664", "1,664"], ["4711 향수", "4711", "4,711"],
  ["사천 짜장", "사천", "4,000"], ["이천 쌀 샀어", "이천", "2,000"], ["2080 치약 샀음", "2080", "2,080"]];
await bothPlaces("K7 앞 숫자 이름 되묻기", askList(K7_ASK), async (fx, { where, room, item: [text, token, amount] }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), `‘${token}’ 부분이 금액 ${amount}원으로 읽혀서 저장하지 않았어요.`, `K7 [${where}] ‘${text}’ 첫 줄`), "K7");
  expectAsk(reply, where, `K7 [${where}] ‘${text}’`, text);
  const reset = snapshot(fx);
  await examplesSaveOne(fx, reset, reply, where, room, `K7 ‘${text}’`, [TODAY, TODAY]);
});
const K7_SAME = [["5000 커피", 5000], ["삼천원 김밥", 3000], ["2천 쌀", 2000], ["오천 커피", 5000], ["만 택시", 10000], ["삼천 김밥", 3000], ["472 버스", 472], ["100 버스", 100],
  ["881 맥주", 881], ["이천쌀 30000", 30000], ["2080치약 4500", 4500], ["사천 원 김밥", 4000], ["이천 원 버스", 2000], ["2080 버스", 2080]];
await bothPlaces("K7 그대로 저장", K7_SAME, async (fx, { where, room, item: [text, amount] }) => {
  expectSaved(await say(fx, text, { room }), [[TODAY, "expense", amount]], `K7 그대로 [${where}] ‘${text}’`);
});

// ── K9 취소 안내 ──────────────────────────────────────────────────────────────────────────────
// V22.9.167 검토 R1-13: 돌려받은 돈의 예문은 글의 금액이 하나일 때 그 금액이다(알림 문자는 적힌 날짜가 하나면 그 날짜도 앞에 — 오늘이면 붙이지 않는다). 금액이 둘 이상이거나
// 알림 문자가 아닌 글에 날짜 말이 있으면 금액 없는 글이다(앞에는 늘 지어낸 ‘환불 15000’ — 그대로 보내면 수입 15,000원이 저장됐다). 예문은 그대로 보내 그 금액·날짜의 수입 한 건인지 본다.
const cancelText = (example) => ["취소 내역으로 보여서 새 기록으로 저장하지 않았어요.",
  example ? `앞에 저장한 기록을 지우려면 번호로 ‘삭제 01번’, 돌려받은 돈이면 ‘${example}’ 처럼 보내 주세요.` : "앞에 저장한 기록을 지우려면 번호로 ‘삭제 01번’ 처럼, 돌려받은 돈이면 ‘환불’ 뒤에 금액을 붙여 보내 주세요.",
  "실제로 낸 돈이면 앞에 ‘지출’ 을 붙여 다시 보내 주세요."].join("\n");
// [보내는 말, 돌려받은 돈 예문(빈 글 = 금액 없는 글), 예문이 저장될 날짜]
const K9_CANCEL = [
  ["결제 취소 15000원", "환불 15000", TODAY], ["승인 취소 36000원", "환불 36000", TODAY], ["점심 결제 취소 12000", "환불 12000", TODAY], ["택시 취소 3000", "환불 3000", TODAY],
  ["[IBK기업] 2026.11.05 14:30 체크취소 25,000원 다이소 잔액 520,000원", "11월 5일 환불 25000", "2026-11-05"],
  ["[Web발신]\n신한카드(1234)취소\n김*수\n45,000원\n11/08 14:22\n올리브영", "11월 8일 환불 45000", "2026-11-08"],
  ["[Web발신]\n신한카드(1234)취소\n김*수\n45,000원\n12/09 14:22\n올리브영", "환불 45000", TODAY],
  ["커피 4500 택시 8000 취소", "", ""],
];
await bothPlaces("K9 취소 안내", K9_CANCEL, async (fx, { where, room, item: [text, example, date] }) => {
  const shown = text.replace(/\n/g, "⏎");
  const reply = await say(fx, text, { room });
  check(() => eq(reply.plain, cancelText(example), `K9 [${where}] ‘${shown}’ = 취소 안내 글`), "K9");
  check(() => eq(JSON.stringify(labels(reply)), JSON.stringify(["오늘기록→오늘기록"]), `K9 [${where}] ‘${shown}’: [오늘기록]`), "K9");
  check(() => eq(`${reply.added.length}|${reply.changed.length}|${reply.removed.length}|${reply.writes}`, "0|0|0|0", `K9 [${where}] ‘${shown}’: 저장·쓰기 없음`), "K9");
  if (example) expectSaved(await say(fx, example, { room }), [[date, "income", Number(example.split(" ").pop())]], `K9 예문 [${where}] ‘${shown}’ → ‘${example}’`);
});
// 글이 아닌 값으로만 정해지는 갈래(알림 문자의 날짜가 둘·읽지 못한 날짜, 알림 문자가 아닌 글의 날짜 말)는 함수로 본다(예문 확인의 해석기가 쓰는 시계도 TODAY 로).
await withClock(TODAY, async () => {
  const line = (text, dates) => GUARDS.kakaoCancelNoticeTextV229167(text, TODAY, dates).split("\n")[1];
  const noAmount = cancelText("").split("\n")[1];
  check(() => eq([line("택시 취소 3000"), line("택시 취소 3000", ["2026-11-08"]), line("택시 취소 3000", ["2026-11-08", "2026-11-09"]), line("택시 취소 3000", [""]),
    line("어제 택시 취소 3000"), line("12월 1일 택시 취소 3000"), line("택시 취소")].join("\n"),
  [cancelText("환불 3000").split("\n")[1], cancelText("11월 8일 환불 3000").split("\n")[1], noAmount, noAmount, noAmount, noAmount, noAmount].join("\n"), "K9 모듈: 금액·날짜 갈래"), "K9 모듈");
});
// 안내의 다른 두 갈래 예문: 앞에 ‘지출’ = 지출 한 건, ‘삭제 01번’ = 앞 기록 지움.
await bothPlaces("K9 예문", [["지출 결제 취소 15000원", "expense"]], async (fx, { where, room, item: [text, type] }) => {
  expectSaved(await say(fx, text, { room }), [[TODAY, type, 15000]], `K9 예문 [${where}] ‘${text}’`);
});
await bothPlaces("K9 예문 삭제", ["삭제 01번"], async (fx, { where, room, item: text }) => {
  await say(fx, "커피 4500", { room });
  const reply = await say(fx, text, { room });
  check(() => ok(/^🗑️ 01번 기록을 삭제했어요\./.test(firstLine(reply)) && reply.removed.length + reply.changed.length === 1, `K9 예문 [${where}] ‘${text}’ = 앞 기록 지움 (실제 ${firstLine(reply)})`), "K9");
});

// ── K10 결제수단 조각 ─────────────────────────────────────────────────────────────────────────
// [보내는 말, 따로 쓴 돈으로 읽힌 글, 읽은 금액, 예문]
const K10_ASK = [
  ["카드 5000 커피 4500", "카드 5000", "5,000", "커피 4500 카드"],
  ["현금 3000 커피 4500", "현금 3000", "3,000", "커피 4500 현금"],
  ["점심 9000 카드 5000", "카드 5000", "5,000", "점심 9000 카드"],
  ["커피 4500 5000 카드", "5000 카드", "5,000", "커피 4500 카드"],
  ["신한카드 5000 커피 4500", "신한카드 5000", "5,000", ""],
  ["카드로 5000 커피 4500", "카드로 5000", "5,000", ""],
  ["계좌이체 30000 커피 4500", "계좌이체 30000", "30,000", ""],
  ["카드 5000 커피 4500 빵 3000", "카드 5000", "5,000", ""],
  // 원화 기호를 쓴 결제수단 조각은 받은 글자 그대로 보인다(다듬은 ‘원5000’ 이 아니다), 금액 뒤에 결제수단을 쓴 조각(12-09 후보 J).
  ["카드 ₩5000 커피 4500", "카드 ₩5000", "5,000", "커피 4500 카드"],
  ["3000 커피 4500원 카드", "4500원 카드", "4,500", "3000 커피 카드"],
  // 띄어 쓴 결제수단 말(해석기는 ‘신한카드’ 로 읽는다) — 예문은 붙여 쓴 결제수단 말.
  ["신한 카드 5000 커피 4500", "신한 카드 5000", "5,000", "커피 4500 신한카드"],
  ["커피 4500 삼성 카드 5000", "삼성 카드 5000", "5,000", "커피 4500 삼성카드"],
  // 합이 맞는 결제수단 조각도 같은 글(맨 금액 ‘커피 4500 빵 3000 7500’ 과 같은 판정 — 바탕은 7,500원을 한 건 더 저장했다).
  ["커피 4500 빵 3000 카드 7500", "카드 7500", "7,500", "빵 3000 카드"],
];
await bothPlaces("K10 결제수단 조각 되묻기", askList(K10_ASK), async (fx, { where, room, item: [text, token, amount, example] }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), `‘${token}’ 부분이 따로 쓴 돈 ${amount}원으로 읽혀서 저장하지 않았어요.`, `K10 [${where}] ‘${text}’ 첫 줄`), "K10");
  check(() => eq(reply.plain.split("\n")[1], "결제수단이면 기록 뒤에 붙이고, 따로 쓴 돈이면 쓴 곳을 적어 한 건씩 보내 주세요.", `K10 [${where}] ‘${text}’ 둘째 줄`), "K10");
  if (example) check(() => eq(JSON.stringify(exampleLine(reply)), JSON.stringify([example]), `K10 [${where}] ‘${text}’ 예문`), "K10");
  expectAsk(reply, where, `K10 [${where}] ‘${text}’`, text);
  const reset = snapshot(fx);
  await examplesSaveOne(fx, reset, reply, where, room, `K10 ‘${text}’`, [TODAY]);
});
const K10_SAME = [
  ["카드 5000 현금 3000", [[TODAY, "expense", 5000, undefined, "카드"], [TODAY, "expense", 3000, undefined, "현금"]]],
  ["커피 4500 카드", [[TODAY, "expense", 4500, "커피", "카드"]]],
  ["카드 5000, 커피 4500", [[TODAY, "expense", 5000], [TODAY, "expense", 4500]]],
  ["커피 4500 카드, 빵 3000 현금", [[TODAY, "expense", 4500, "커피", "카드"], [TODAY, "expense", 3000, "빵", "현금"]]],
  ["어제 5000 오늘 3000", [["2026-12-08", "expense", 5000], [TODAY, "expense", 3000]]],
  // 합이 맞는 합계 끝말이 있으면 결제수단 조각도 따로 쓴 돈이다(합계가 두 건임을 말해 준다 — 바탕과 같이 두 건).
  ["카드 5000 커피 4500 합계 9500", [[TODAY, "expense", 5000, undefined, "카드"], [TODAY, "expense", 4500, "커피"]]],
  ["카드 5000 커피 4500 총 9500", [[TODAY, "expense", 5000, undefined, "카드"], [TODAY, "expense", 4500, "커피"]]],
  // 결제수단 조각에 결제수단 말·금액 밖의 말(조사·낸 말)이 있거나 글에 낸 말(결제·냄 …)이 있으면 묻지 않는다 — V22.9.153 검사가 그대로 저장으로 정한 꼴(복합 결제·‘결제’ 를 쓴 카드 금액).
  ["점심 신한카드 5000 3000원은 현금으로 냄", [[TODAY, "expense", 5000, "점심", "신한카드"], [TODAY, "expense", 3000, undefined, "현금"]]],
  ["신한카드 5000 결제 점심 3000원", [[TODAY, "expense", 5000, undefined, "신한카드"], [TODAY, "expense", 3000, "점심"]]],
  ["카드 5000 결제 커피 4500", [[TODAY, "expense", 5000, undefined, "카드"], [TODAY, "expense", 4500, "커피"]]],
  ["카드 5000 냄 커피 4500", [[TODAY, "expense", 5000, undefined, "카드"], [TODAY, "expense", 4500, "커피"]]],
  // 낸 말이 없어도 결제수단 조각에 조사가 붙으면(‘3000원은 현금으로’) 결제수단 말만의 조각이 아니다.
  ["점심 신한카드 5000 3000원은 현금으로", [[TODAY, "expense", 5000, "점심", "신한카드"], [TODAY, "expense", 3000, undefined, "현금"]]],
  // 제 날짜 말이 있는 조각은 견주지 않는다(맨 금액 ‘어제 5000 커피 4500’ 과 같은 판정).
  ["어제 카드 5000 커피 4500", [["2026-12-08", "expense", 5000, undefined, "카드"], ["2026-12-08", "expense", 4500, "커피"]]],
];
await bothPlaces("K10 그대로 저장", K10_SAME, async (fx, { where, room, item: [text, expected] }) => {
  expectSaved(await say(fx, text, { room }), expected, `K10 그대로 [${where}] ‘${text}’`);
});

// ── 같은 글을 곧바로 다시 보냄: 되묻기는 반복 방지를 켜지 않는다 — 둘째도 같은 되묻기(저장 없음) ───────────────────────
await bothPlaces("곧바로 다시 보낸 되묻기", ["저축 목표를 100만원으로", "콜라 1.5 2800", "김밥 3000 떡볶이 5000 소계 9000", "이천 쌀", "카드 5000 커피 4500", "결제 취소 15000원"], async (fx, { where, room, item: text }) => {
  const first = await say(fx, text, { room });
  const second = await say(fx, text, { room, keep: true, gap: 2 });
  check(() => ok(second.plain === first.plain && first.added.length + second.added.length === 0 && second.writes === 0, `[${where}] ‘${text}’ 2초 뒤 다시: 같은 되묻기·저장 없음 (실제 ${firstLine(second)})`), "다시 보냄");
});

// ── K8 L 조회 말 ──────────────────────────────────────────────────────────────────────────────
// [보내는 말, 답 첫 줄(또는 들어 있어야 할 줄)]
const L_MAP = [
  ["이번 달 지출", "📊 이번 달 요약"], ["오늘 지출", "📊 오늘 요약"], ["이번주 지출", "📊 이번 주 요약"], ["어제 지출", "📊 어제 요약"],
  ["지출 내역", "📊 2026-12 요약"], ["총지출", "📊 2026-12 요약"], ["이번 달 지출 얼마야", "📊 이번 달 요약"], ["이번 달 합계", "📊 이번 달 요약"],
  ["내역 보여줘", "🧾 최근 입력 내역"], ["기록 보여줘", "🧾 최근 입력 내역"],
  ["11월 지출", "📊 11월 요약"], ["11월 지출 얼마야", "📊 11월 요약"], ["2026년 11월 지출", "📊 11월 요약"], ["이번 달 총지출", "📊 이번 달 요약"], ["지난달 지출 내역", "📊 11월 요약"],
  ["식비 얼마", "📊 이번 달 식비 0원 · 0건"], ["카페 얼마", "📊 이번 달 카페/간식 0원 · 0건"], ["지난달 식비 얼마", "📊 지난달 식비 0원 · 0건"],
  // 그대로(예전 답)
  ["월급 얼마", "📊 이번 달 요약"], ["더치페이 얼마", "📊 2026-12 정산"],
];
await bothPlaces("L 조회 말", L_MAP, async (fx, { where, room, item: [text, line] }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(reply.plain.split("\n").includes(line) && reply.added.length === 0 && reply.txWrites === 0, `L [${where}] ‘${text}’ → ${line} (실제 ${reply.plain.split("\n").slice(0, 2).join(" ⏎ ")})`), "L");
});
// 짧은 꼴이 아닌 낱말: 예전 답·예전 DB 호출(사용자 분류를 읽지 않는다).
await bothPlaces("L 짧은 꼴 아닌 낱말", [["커피 얼마", "내용과 금액을 한 문장으로 보내면 바로 기록돼요."], ["이거 얼마", "무슨 뜻인지 이해하지 못했어요. 아래처럼 보내 주세요."], ["13월 지출", "내용과 금액을 한 문장으로 보내면 바로 기록돼요."]], async (fx, { where, room, item: [text, head] }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(firstLine(reply) === head && reply.calls === (where === "방" ? 7 : 6), `L [${where}] ‘${text}’ = 예전 답·DB 호출 ${where === "방" ? 7 : 6} (실제 ${firstLine(reply)} · ${reply.calls})`), "L");
});
await bothPlaces("L 그대로 저장", [["지출 증빙 서류 발급 1000", 1000], ["내역서 발급 수수료 2000", 2000], ["통계 책 20000", 20000]], async (fx, { where, room, item: [text, amount] }) => {
  expectSaved(await say(fx, text, { room }), [[TODAY, "expense", amount]], `L 그대로 [${where}] ‘${text}’`);
});

// 짧은 꼴은 부르는 곳이 켤 때만 본다 — 해석 함수의 기본은 V22.9.162 의 정확한 꼴만(열린 수정 창의 값 판정·옛 검사가 그 꼴을 쓴다).
{
  const SIMPLE = await import(new URL("../src/modules/kakao/simple-commands.js", import.meta.url).href);
  const view = (t, options) => JSON.stringify(SIMPLE.parseKakaoCategoryAskV229162(t, options));
  check(() => eq(`${view("식비 얼마")} / ${view("식비 얼마", { short: true })} / ${view("식비 얼마 썼어")}`,
    `null / ${JSON.stringify({ category: "식비", month: "this", short: true })} / ${JSON.stringify({ category: "식비", month: "this" })}`, "L 모듈: 짧은 꼴은 { short: true } 일 때만"), "L 모듈");
}
// 조회 전용 구성원도 짧은 꼴로 물을 수 있다(읽기 명령). 기록은 그대로 막힌다.
await scene(async (fx) => {
  const room = await newRoom(fx);
  await say(fx, "커피 4500원", { user: WIFI, room });
  const member = fx.db.household_members.find((m) => m.household_id === "house-home" && m.user_id === "user-wifi");
  member.role = "viewer";
  const ask = await say(fx, "식비 얼마", { user: WIFI, room });
  check(() => ok(ask.plain.split("\n").includes("📊 이번 달 식비 0원 · 0건") && ask.added.length === 0 && ask.txWrites === 0, `L 조회 전용 구성원의 ‘식비 얼마’ = 분류 한 장 (실제 ${firstLine(ask)})`), "L 조회 전용");
  const write = await say(fx, "빵 3000원", { user: WIFI, room });
  check(() => ok(write.added.length === 0 && write.txWrites === 0, `L 조회 전용 구성원의 기록은 그대로 막힌다 (실제 ${firstLine(write)})`), "L 조회 전용");
});

// ── K8 M 안내 말 ──────────────────────────────────────────────────────────────────────────────
// [보내는 말, 들어 있어야 할 글, 링크(이름, 주소 끝) — 없으면 링크 없음, ‘예) ’ 줄의 예문(있으면)]
const M_TOPICS = [
  ["백업", "‘백업/가져오기’ 화면에서 CSV 파일로", ["백업 화면 열기", "/my/backup"]],
  ["엑셀로 내보내기", "‘백업/가져오기’ 화면에서 CSV 파일로", ["백업 화면 열기", "/my/backup"]],
  ["csv 다운로드", "‘백업/가져오기’ 화면에서 CSV 파일로", ["백업 화면 열기", "/my/backup"]],
  ["탈퇴", "계정 탈퇴 기능은 없어요", ["개인정보처리방침", "/privacy"]],
  ["회원 탈퇴", "계정 탈퇴 기능은 없어요", ["개인정보처리방침", "/privacy"]],
  ["계정 삭제", "계정 탈퇴 기능은 없어요", ["개인정보처리방침", "/privacy"]],
  ["초기화", "기록을 번호로 한 건씩 지워요", null, "삭제 01번"],
  ["전체 삭제", "기록을 번호로 한 건씩 지워요", null, "삭제 01번"],
  ["데이터 삭제", "기록을 번호로 한 건씩 지워요", null, "삭제 01번"],
  ["가계부 삭제", "기록을 번호로 한 건씩 지워요", null, "삭제 01번"],
  // 통합(Claude): 가계부 영구 삭제는 소유자만(my/households-lifecycle.js household_delete_owner_only — 양도 뒤에는 만든 사람이 아닐 수 있다).
  ["가계부 초기화", "가계부 전체 삭제는 가계부 소유자만 웹의 ‘가계부 전환·관리’ 화면에서 할 수 있어요.", null, "삭제 01번"],
  ["카테고리 변경", "분류는 번호로 바꿀 수 있어요", ["키워드 화면 열기", "/my/settings?view=keywords"], "수정 01번 분류 외식"],
  ["분류 바꾸고 싶어", "분류는 번호로 바꿀 수 있어요", ["키워드 화면 열기", "/my/settings?view=keywords"], "수정 01번 분류 외식"],
  ["문의", "‘문의 안내’ 화면에 적힌 경로로", ["문의 안내", "/contact"]],
  ["고객센터", "‘문의 안내’ 화면에 적힌 경로로", ["문의 안내", "/contact"]],
  ["로그인", "‘내 계정·보안’ 화면에서", ["내 계정·보안", "/my/backup-login"]],
  ["비밀번호 변경", "‘내 계정·보안’ 화면에서", ["내 계정·보안", "/my/backup-login"]],
];
// 안내 글 한 장의 공통 단언(안내 글·[도움말 보기]·링크·‘예) ’ 줄·끝 안내 줄 없음) — M 안내 말과 조회 전용 구성원(V22.9.167 검토 R1-15)이 같이 쓴다.
// 예문은 ‘예) ’ 로 시작하는 줄에 따로 둔다 — 단톡방 답은 그 줄에 봇 부르기를 넣고 끝 안내 줄을 붙이지 않는다.
function checkTopic(reply, where, prefix, [text, includes, link, example]) {
  check(() => ok(reply.plain.includes(includes), `${prefix} ‘${text}’: ${includes} (실제 ${firstLine(reply)})`), prefix);
  check(() => ok(reply.buttons.some((b) => b.label === "도움말 보기" && b.text === "도움말 보기"), `${prefix} ‘${text}’: [도움말 보기]`), prefix);
  check(() => ok(link ? reply.links.length === 1 && reply.links[0].label === link[0] && reply.links[0].url.endsWith(link[1]) : reply.links.length === 0,
    `${prefix} ‘${text}’: 링크 ${link ? `${link[0]} → …${link[1]}` : "없음"} (실제 ${JSON.stringify(reply.links)})`), prefix);
  const exampleRows = reply.text.split("\n").filter((line) => line.startsWith("예) "));
  check(() => eq(JSON.stringify(exampleRows), JSON.stringify(example ? [where === "방" ? `예) @말해가계부 ${example}` : `예) ${example}`] : []), `${prefix} ‘${text}’: ‘예) ’ 줄`), prefix);
  check(() => ok(!reply.text.includes("단톡방에서는 말 앞에"), `${prefix} ‘${text}’: 끝 안내 줄 없음`), prefix);
}
await bothPlaces("M 안내 말", M_TOPICS, async (fx, { where, room, item }) => {
  const [text] = item;
  await say(fx, "커피 4500", { room }); // 지울 수 있는 기록을 하나 둔다(안내 말이 아무것도 지우지 않는지 본다)
  const liveBefore = fx.db.transactions.filter((r) => !r.deleted_at).length;
  const reply = await say(fx, text, { room });
  checkTopic(reply, where, `M [${where}]`, item);
  check(() => ok(reply.added.length + reply.changed.length + reply.removed.length === 0 && reply.txWrites === 0 && fx.db.transactions.filter((r) => !r.deleted_at).length === liveBefore,
    `M [${where}] ‘${text}’: 안내만 — 기록 저장·고침·지움 없음`), "M");
  check(() => ok(reply.calls <= (where === "방" ? 7 : 6), `M [${where}] ‘${text}’: DB 호출 ${reply.calls} ≤ 바탕(못 알아들음 답 ${where === "방" ? 7 : 6})`), "M");
});
// 그대로(기록 저장 — 안내 낱말이 든 기록)
await bothPlaces("M 그대로 저장", [["엑셀 강의 30000", 30000], ["백업 하드 89000", 89000], ["초기화 비용 20000", 20000], ["문의 전화 요금 5000", 5000]], async (fx, { where, room, item: [text, amount] }) => {
  expectSaved(await say(fx, text, { room }), [[TODAY, "expense", amount]], `M 그대로 [${where}] ‘${text}’`);
});

// ── V22.9.167 검토 1차(R1) ────────────────────────────────────────────────────────────────────
// R1-1: 묻는 꼴(물음표·‘이야?’·‘맞아’·‘인가’·‘할까’·‘이었나’ …)의 예산 말은 예산 설정이 아니다 — 예산 안내로 답하고 예산 줄·기록 그대로(앞에는 묻는 말에 예산을 설정했다).
const R1_BUDGET_ASK = ["이번 달 예산이 60만원이야?", "다음달 식비예산이 60만원이야?", "식비 예산 40만원 맞아?", "식비 예산 40만원 맞아", "예산 100만원이야?", "식비 예산 30만원인가",
  "식비 예산 30만원인가요", "예산 100만원 맞나요", "식비 예산 30만원으로 할까", "식비 예산 30만원?", "예산이 60만원이니", "예산 100만원이었나", "예산이60만원이야?"];
await bothPlaces("R1-1 묻는 꼴의 예산 말", R1_BUDGET_ASK, async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), "💰 예산 사용법", `R1-1 [${where}] ‘${text}’ = 예산 안내`), "R1-1");
  check(() => eq(`${reply.added.length}|${reply.changed.length}|${reply.writes}|${budgetRows(fx).length}`, "0|0|0|0", `R1-1 [${where}] ‘${text}’: 쓰기 0·예산 줄 그대로`), "R1-1");
});
// 설정 꼴은 그대로(위 K1) — 묻는 꼴과 맞닿은 꼴만 더 본다.
const R1_BUDGET_SET = [["식비 예산 40만원", "식비", 400000, "식비"], ["예산은 100만원이야", "__total", 1000000, "전체 월"], ["식비예산 40만원으로 바꿔줘", "식비", 400000, "식비"],
  // R1-3: ‘예산’ 앞에 붙은 한글은 분류 이름·별칭·달 말일 때만 예산 말이다.
  ["월예산 100만원", "__total", 1000000, "전체 월"], ["외식예산 20만원으로", "외식", 200000, "외식"], ["교통비예산 10만원", "교통", 100000, "교통"],
  // R1-4: 조사 뒤에(또는 ‘예산’ 바로 뒤에) 붙여 쓴 금액도 떨어져 쓴 꼴과 같은 답.
  ["예산이60만원이야", "__total", 600000, "전체 월"], ["식비 예산을80만원으로", "식비", 800000, "식비"], ["예산60만원", "__total", 600000, "전체 월"], ["식비예산30만원", "식비", 300000, "식비"]];
await bothPlaces("R1-1·3·4 예산 설정", R1_BUDGET_SET, async (fx, { where, room, item: [text, category, amount, name] }) => {
  const reply = await say(fx, text, { room });
  const rows = budgetRows(fx);
  check(() => ok(firstLine(reply) === `✅ 2026-12 ${name} 예산을 설정했어요.` && rows.length === 1 && rows[0].category === category && Number(rows[0].amount) === amount && reply.added.length === 0,
    `R1 [${where}] ‘${text}’ = ${category} ${amount} 예산 설정 (실제 ${firstLine(reply)} · ${JSON.stringify(rows.map((r) => `${r.category}:${r.amount}`))})`), "R1 예산 설정");
});
// R1-3: 분류 이름·별칭이 아닌 한글이 붙은 ‘저예산·고예산’ 은 예산 말이 아니다(운영처럼 기록). 붙여 쓴 한글 수(‘예산이십만원’)도 운영처럼 기록(금액 읽기를 넓히지 않는다).
await bothPlaces("R1-3·4 그대로 기록", [["저예산 영화표 12000", 12000, "저예산 영화표"], ["고예산 영화 15000", 15000, "고예산 영화"], ["예산이십만원", 200000, "예산"]], async (fx, { where, room, item: [text, amount, memo] }) => {
  const reply = await say(fx, text, { room });
  expectSaved(reply, [[TODAY, "expense", amount, memo]], `R1-3 [${where}] ‘${text}’`);
  check(() => eq(`${reply.budgetWrites}|${budgetRows(fx).length}`, "0|0", `R1-3 [${where}] ‘${text}’: 예산 줄 없음`), "R1-3");
});
// 분류가 아닌 이름 + 예산 명령 꼴 전체(‘모임비예산은 5만원’)는 예산 명령으로 받아 분류를 찾지 못했다고 답한다(기록·예산 줄 없음 — 앞 판과 같은 답).
await bothPlaces("R1-3 분류 아닌 이름의 예산 명령", ["모임비예산은 5만원", "모임비예산 5만원"], async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(firstLine(reply) === "등록된 카테고리를 찾지 못했어요." && reply.added.length === 0 && reply.budgetWrites === 0 && budgetRows(fx).length === 0,
    `R1-3 [${where}] ‘${text}’ = 분류를 찾지 못한 안내·쓰기 없음 (실제 ${firstLine(reply)})`), "R1-3");
});
// R1-2: 사용자 분류 ‘카페’ 가 있는 가계부는 ‘카페 예산’ 이 그 분류다 — 정확한 이름 먼저, 없을 때만 별칭(설정·조회 같은 규칙). 없는 가계부는 별칭(카페/간식) 그대로(위 K1).
await run("R1-2 사용자 분류 이름 먼저", () => scene(async (fx) => {
  const custom = { id: "cat-v229167-cafe", household_id: "house-home", name: "카페", type: "expense", sort_order: 100, created_at: "2026-12-01T00:00:00.000Z" };
  fx.db.accountbook_categories.push(custom);
  putSetting(fx, "custom_categories:house-home", JSON.stringify([custom]));
  const reset = snapshot(fx);
  for (const where of WHERE) {
    for (const [text, category] of [["카페 예산 5만원", "카페"], ["카페예산 5만원", "카페"], ["카페/간식 예산 5만원", "카페/간식"]]) {
      reset();
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, text, { room });
      const rows = budgetRows(fx);
      check(() => ok(firstLine(reply) === `✅ 2026-12 ${category} 예산을 설정했어요.` && rows.length === 1 && rows[0].category === category && Number(rows[0].amount) === 50000,
        `R1-2 [${where}] ‘${text}’ = ${category} 예산 (실제 ${firstLine(reply)} · ${JSON.stringify(rows.map((r) => r.category))})`), "R1-2");
      const ask = await say(fx, "카페 얼마", { room });
      const lines = ask.plain.split("\n");
      check(() => ok(lines.includes("📊 이번 달 카페 0원 · 0건") && lines.includes(category === "카페" ? "예산 50,000원 · 50,000원 남음 (0%)" : "예산 없음"),
        `R1-2 [${where}] ‘${text}’ 뒤 ‘카페 얼마’ = 사용자 분류 ‘카페’ 한 장(예산 ${category === "카페" ? "50,000원" : "없음"}) (실제 ${lines.slice(0, 2).join(" ⏎ ")})`), "R1-2");
    }
  }
}));
// R1-5: 계획 꼴 뒤에 낸 말이 오면 계획이 아니다(운영처럼 저장). 계획 꼴만의 글은 위 K2 그대로 되묻는다.
await bothPlaces("R1-5 계획 꼴 뒤의 낸 말", [["호텔 8만원으로 잡았고 카드 결제 완료", 80000, "카드"], ["숙소 12만원으로 잡았는데 결제했어", 120000, ""], ["호텔 8만원으로 잡았고 냈어", 80000, ""],
  ["렌터카 5만원으로 정하고 결제함", 50000, ""]], async (fx, { where, room, item: [text, amount, pay] }) => {
  expectSaved(await say(fx, text, { room }), [[TODAY, "expense", amount, undefined, pay]], `R1-5 [${where}] ‘${text}’`);
});
// R1-6: 단위가 붙은 점 수(‘1.5L’·‘0.5kg’)는 날짜 후보가 아니고, 점 수는 그 수가 든 조각의 날짜와만 견준다(다른 조각의 ‘1월 5일’ 은 증거가 아니다).
await bothPlaces("R1-6 단위 붙은 점 수", [
  // V22.9.185 N8: 해를 적지 않은 ‘1월 5일’ 은 12월에 내년인지 묻는다 — 여기서는 점 수만 보려고 ‘올해’ 를 적는다.
  ["콜라 1.5L 2800, 올해 1월 5일 식사 3000", [[TODAY, "expense", 2800, "콜라 1.5L"], ["2026-01-05", "expense", 3000, "식사"]]],
  ["고기 0.5kg 15000, 올해 1월 5일 식사 3000", [[TODAY, "expense", 15000, "고기 0.5kg"], ["2026-01-05", "expense", 3000, "식사"]]],
], async (fx, { where, room, item: [text, expected] }) => {
  expectSaved(await say(fx, text, { room }), expected, `R1-6 [${where}] ‘${text}’`);
});
// R1-6·R1-7 되묻기: 단위 없는 점 수는 다른 조각에 날짜 말이 있어도 묻는다(날짜 예문 없이), 같은 점 수를 되풀이한 글(‘(1.5)’)도 날짜의 증거가 아니다(앞에는 1월 5일로 저장 — 운영도 같음).
const R1_DOT_ASK = askList(["콜라 1.5 2800, 1월 5일 식사 3000", "콜라 1.5 (1.5) 2800", "1.5 콜라 (1.5) 2800"]);
await bothPlaces("R1-6·7 점 꼴 되묻기", R1_DOT_ASK, async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), dotHead("1.5", "1월 5일"), `R1-6·7 [${where}] ‘${text}’ 첫 줄`), "R1-6·7");
  check(() => eq(JSON.stringify(exampleLine(reply)), JSON.stringify(["콜라 1.5L 2800"]), `R1-6·7 [${where}] ‘${text}’: 수량 예문 하나(날짜 예문 없음)`), "R1-6·7");
  expectAsk(reply, where, `R1-6·7 [${where}] ‘${text}’`, text);
  const reset = snapshot(fx);
  await examplesSaveOne(fx, reset, reply, where, room, `R1-6·7 ‘${text}’`, [TODAY]);
});
// R1-8: 그해 달력에 없는 점 꼴(2026년의 2.29·2.30·4.31·6.31)은 K3 되묻기 글이다(날짜 이름 없이 — 앞에는 ‘달력에 없는 날짜’ 안내라 수량일 수 있는 글을 날짜로만 다뤘다).
// 같은 해석기 막음 자리라 DB 호출 0. 날짜 말로 쓴 ‘2월 30일’·‘2/30’ 과 예산 말이 든 글은 그대로(달력 안내 — V22.9.144). 2028년(윤년)의 2.29 는 위 K3 시계 둘레.
await bothPlaces("R1-8 달력에 없는 점 꼴", [["2.29 커피 4500", "2.29"], ["커피 2.30 4500", "2.30"], ["4.31 콜라 2800", "4.31"], ["6.31 택시 8000", "6.31"]], async (fx, { where, room, item: [text, token] }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(firstLine(reply) === dotHead(token, "") && reply.added.length === 0 && reply.calls === 0, `R1-8 [${where}] ‘${text}’ = 점 꼴 되묻기·DB 호출 0 (실제 ${firstLine(reply)} · ${reply.calls})`), "R1-8");
  check(() => eq(JSON.stringify(exampleLine(reply)), JSON.stringify(["콜라 1.5L 2800"]), `R1-8 [${where}] ‘${text}’: 수량 예문`), "R1-8");
});
await bothPlaces("R1-8 달력 안내 그대로", ["2월 30일 점심 12000원", "2/30 점심 12000원", "2.30 식비 예산 30만원"], async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(firstLine(reply) === "달력에 없는 날짜여서 기록을 저장하지 않았어요. 날짜를 확인해 다시 보내 주세요. 연도 없는 M/D는 올해 날짜로 저장합니다." && reply.added.length === 0 && reply.budgetWrites === 0,
    `R1-8 그대로 [${where}] ‘${text}’ = 달력 안내 (실제 ${firstLine(reply)})`), "R1-8");
});
// R1-9: 해석기의 합계 말(안전망 사본 KAKAO_GUARD_TOTAL_TAIL_* 를 쓰기만 한다)로 끝나는 끝 건의 금액이 앞 건들의 합과 다르면 총액 되묻기다 — 앞 건이 하나여도(‘커피 8천원 소계 9천원’).
// ‘전부·합쳐서’ 처럼 앞 건이 둘 이상일 때만 합계 말인 낱말은 그때만. 합이 맞으면 해석기가 합계를 빼 앞 건만 저장한다(그대로).
const R1_TOTAL_ASK = askList(["김밥 3000 떡볶이 5000 소계는 9000", "김밥 3000 떡볶이 5000 total 9000", "김밥 3000 떡볶이 5000 → 9000", "커피 8천원 소계 9천원", "커피 4500 합 5000",
  "김밥 3000 떡볶이 5000 전부 9000", "김밥 3000 떡볶이 5000 합쳐서 9000"]);
await bothPlaces("R1-9 합이 안 맞는 합계", R1_TOTAL_ASK, async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), TOTAL_HEAD, `R1-9 [${where}] ‘${text}’ = 총액 되묻기`), "R1-9");
  expectAsk(reply, where, `R1-9 [${where}] ‘${text}’`, text);
});
await bothPlaces("R1-9 그대로 저장", [
  ["김밥 3000 떡볶이 5000 소계 8000", [[TODAY, "expense", 3000, "김밥"], [TODAY, "expense", 5000, "떡볶이"]]],
  ["김밥 3000 떡볶이 5000 소계는 8000", [[TODAY, "expense", 3000, "김밥"], [TODAY, "expense", 5000, "떡볶이"]]],
  ["커피 8천원 소계 8천원", [[TODAY, "expense", 8000, "커피"]]],
], async (fx, { where, room, item: [text, expected] }) => {
  expectSaved(await say(fx, text, { room }), expected, `R1-9 그대로 [${where}] ‘${text}’`);
});
// R1-10: ‘…대’ 이름 예외는 홀로 선 낱말만(순대는 붙여 쓴 ‘찹쌀순대’ 도) — ‘줄인대·늘인대’(‘인대’ 로 끝나는 들은 말)는 그대로 막는다(앞에는 이름으로 봐 저장했다).
await bothPlaces("R1-10 들은 말", ["월세 5만원 줄인대", "용돈 3만원 올린대", "관리비 10만원 늘인대"], async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(firstLine(reply) === "다른 사람에게 들은 말로 보여서 기록하지 않았어요." && reply.added.length === 0 && reply.writes === 0, `R1-10 [${where}] ‘${text}’ = 들은 말 안내 (실제 ${firstLine(reply)})`), "R1-10");
});
await bothPlaces("R1-10 이름 저장", [["9000 찹쌀순대", 9000, "찹쌀순대"], ["8000 떡볶이랑 순대", 8000, "떡볶이"]], async (fx, { where, room, item: [text, amount, memo] }) => {
  expectSaved(await say(fx, text, { room }), [[TODAY, "expense", amount, memo]], `R1-10 [${where}] ‘${text}’`);
});
// R1-11: 정한 목록의 앞 숫자 이름은 꼬리 길이·괄호·줄바꿈과 관계없이, 금액이 그 앞 수 하나뿐이면 되묻는다(목록 밖 수·붙여 쓴 이름은 그대로 — 위 K7).
const R1_LEAD = askList([["1664 프랑스 맥주 선물 세트 구매", "1664", "1,664"], ["1664(블랑)", "1664", "1,664"], ["1664 (블랑)", "1664", "1,664"], ["2080\n치약", "2080", "2,080"],
  ["이천\n쌀", "이천", "2,000"], ["2080 치약 미백 플러스 대용량 세트", "2080", "2,080"], ["사천(짜장)", "사천", "4,000"]]);
await bothPlaces("R1-11 앞 숫자 이름", R1_LEAD, async (fx, { where, room, item: [text, token, amount] }) => {
  const reply = await say(fx, text, { room });
  const shown = text.replace(/\n/g, "⏎");
  check(() => eq(firstLine(reply), `‘${token}’ 부분이 금액 ${amount}원으로 읽혀서 저장하지 않았어요.`, `R1-11 [${where}] ‘${shown}’ 첫 줄`), "R1-11");
  expectAsk(reply, where, `R1-11 [${where}] ‘${shown}’`, text);
  const reset = snapshot(fx);
  await examplesSaveOne(fx, reset, reply, where, room, `R1-11 ‘${shown}’`, [TODAY, TODAY]);
});
// R1-12: 낸 말 뒤에 이름 글자가 붙은 ‘계산기’·‘결제창’ 은 낸 말이 아니다(결제수단 조각 되묻기 — 앞에는 세 건 저장, 운영도 같음). 이웃 조각에 결제수단이 이미 있으면 수단을 덧붙이지 않는다
// (그 조각만의 예문 — 앞에는 ‘김밥 3500 현금 카드’ 를 보여 그대로 보내면 현금이 카드로 저장됐다).
const R1_PAID = askList([["카드 7000 김밥 3500 계산기 20000", "김밥 3500 카드", "카드"], ["카드 7000 김밥 3500 결제창 20000", "김밥 3500 카드", "카드"], ["카드 7000 김밥 3500 현금", "김밥 3500 현금", "현금"]]);
await bothPlaces("R1-12 결제수단 조각", R1_PAID, async (fx, { where, room, item: [text, example, pay] }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), "‘카드 7000’ 부분이 따로 쓴 돈 7,000원으로 읽혀서 저장하지 않았어요.", `R1-12 [${where}] ‘${text}’ 첫 줄`), "R1-12");
  check(() => eq(JSON.stringify(exampleLine(reply)), JSON.stringify([example]), `R1-12 [${where}] ‘${text}’ 예문`), "R1-12");
  expectAsk(reply, where, `R1-12 [${where}] ‘${text}’`, text);
  const sent = await say(fx, example, { room });
  expectSaved(sent, [[TODAY, "expense", 3500, "김밥", pay]], `R1-12 [${where}] ‘${text}’ 의 예문 ‘${example}’`);
});
await bothPlaces("R1-12 그대로 저장", [["카드 5000 계산 점심 3000원", [[TODAY, "expense", 5000, undefined, "카드"], [TODAY, "expense", 3000, "계산 점심"]]]], async (fx, { where, room, item: [text, expected] }) => {
  expectSaved(await say(fx, text, { room }), expected, `R1-12 그대로 [${where}] ‘${text}’`);
});
// R1-15: M 안내는 읽기라 조회 전용 구성원에게도 보인다(1:1·방, 쓰기 0). 기록·지우기는 그대로 막힌다.
await run("R1-15 조회 전용 구성원의 안내 말", () => scene(async (fx) => {
  const room = await newRoom(fx);
  await say(fx, "커피 4500원", { user: WIFI, room });
  fx.db.household_members.find((m) => m.household_id === "house-home" && m.user_id === "user-wifi").role = "viewer";
  const reset = snapshot(fx);
  for (const where of WHERE) {
    for (const topic of M_TOPICS) {
      // V22.9.167 검토 R2-17: 조회 전용 구성원의 안내에는 ‘예) ’ 예문 줄(삭제 01번·수정 01번 분류 외식 — 그대로 보내면 권한 막음 글)이 없고, 나머지 줄은 소유자가 받는 안내와 같다.
      reset();
      const owner = await say(fx, topic[0], { room: where === "방" ? room : "" });
      reset();
      const reply = await say(fx, topic[0], { user: WIFI, room: where === "방" ? room : "" });
      checkTopic(reply, where, `R1-15 조회 전용 [${where}]`, [topic[0], topic[1], topic[2]]);
      const withoutExamples = (text) => text.split("\n").filter((line) => !line.startsWith("예) ")).join("\n");
      check(() => eq(reply.plain, withoutExamples(owner.plain), `R2-17 조회 전용 [${where}] ‘${topic[0]}’ = 소유자 안내에서 ‘예) ’ 줄만 뺀 글`), "R2-17");
      check(() => eq(`${reply.writes}|${reply.plain.includes("조회 전용 권한")}`, "0|false", `R1-15 조회 전용 [${where}] ‘${topic[0]}’: 쓰기 0·권한 막음 글 없음`), "R1-15");
    }
    for (const text of ["빵 3000원", "삭제 01번"]) {
      reset();
      const reply = await say(fx, text, { user: WIFI, room: where === "방" ? room : "" });
      check(() => ok(firstLine(reply) === "👀 조회 전용 권한입니다." && reply.added.length + reply.changed.length + reply.removed.length === 0 && reply.txWrites === 0,
        `R1-15 조회 전용 [${where}] ‘${text}’ 은 그대로 막힌다 (실제 ${firstLine(reply)})`), "R1-15");
    }
  }
}));
// R1-18: M 안내 말을 처음 부른 방(가계부 없음)·미가입 구성원·조회 전용 구성원이 보낼 때 가계부·구성원·사용자·설정(방 연결) 줄의 변화가 같은 처지의 ‘도움말’ 과 같다
// (R1-16 — V22.9.115 설계: 부르기만 해도 참여, 가계부 없는 방은 첫 호출자를 소유자로. 운영과 같은 순서라 바꾸지 않는다). 처음 부른 방은 가계부·소유자 한 줄씩, 미가입 구성원은
// 사용자·구성원 한 줄씩, 조회 전용 구성원은 줄 변화 없음.
const tableCounts = (fx) => Object.fromEntries(Object.entries(fx.db).filter(([, rows]) => Array.isArray(rows)).map(([table, rows]) => [table, rows.length]));
const countDelta = (before, after) => Object.keys({ ...before, ...after }).sort().filter((table) => (after[table] || 0) !== (before[table] || 0)).map((table) => `${table}${(after[table] || 0) - (before[table] || 0) > 0 ? "+" : ""}${(after[table] || 0) - (before[table] || 0)}`).join(",");
const R1_18_SITUATIONS = [
  ["처음 부른 방", "household_members+1,households+1"],
  ["미가입 구성원", "household_members+1,users+1"],
  ["조회 전용 구성원", ""],
];
for (const [situation, coreDelta] of R1_18_SITUATIONS) {
  const seen = {};
  for (const text of ["도움말", "전체 삭제", "초기화", "탈퇴", "백업", "문의", "로그인", "분류 바꾸고 싶어"]) {
    await run(`R1-18 ${situation} ‘${text}’`, () => scene(async (fx) => {
      let room = hex(`r118-${situation}-${text}`), user = BIN;
      if (situation !== "처음 부른 방") room = await newRoom(fx);
      if (situation === "미가입 구성원") user = NEWCOMER;
      if (situation === "조회 전용 구성원") {
        user = WIFI;
        await say(fx, "커피 4500원", { user: WIFI, room });
        fx.db.household_members.find((m) => m.household_id === "house-home" && m.user_id === "user-wifi").role = "viewer";
      }
      const before = tableCounts(fx);
      const seenIds = Object.fromEntries(["households", "household_members", "users"].map((table) => [table, new Set(fx.db[table].map((row) => String(row.id)))]));
      const linkKey = GROUP_LINKS.kakaoGroupLinkItemSettingsKey(room);
      const linkOf = () => { const row = fx.db.accountbook_settings.find((item) => item.key === linkKey); return row ? GROUP_LINKS.normalizeKakaoGroupLinkItem(typeof row.value === "string" ? JSON.parse(row.value) : row.value, room) : null; };
      const linkBefore = JSON.stringify(linkOf());
      const reply = await say(fx, text, { user, room });
      const delta = countDelta(before, tableCounts(fx));
      // V22.9.167 검토 R2-16: 줄 수만이 아니라 값을 직접 본다 — 처음 부른 방은 새 가계부 하나·그 가계부의 소유자 = 부른 사람(역할 owner)·방 연결 설정(키 = 이 방의 연결 키)의 가계부 = 새 가계부,
      // 미가입 구성원은 새 사용자(그 카카오 키) 하나·그 사용자가 방의 가계부(house-home)의 구성원(역할 member)·방 연결 그대로, 조회 전용 구성원은 새 줄 없음·역할 viewer 그대로·방 연결 그대로.
      const fresh = (table) => fx.db[table].filter((row) => !seenIds[table].has(String(row.id)));
      const link = linkOf();
      const madeHouse = fresh("households"), madeMembers = fresh("household_members"), madeUsers = fresh("users");
      const valueView = situation === "처음 부른 방"
        ? { households: madeHouse.length, members: madeMembers.map((m) => [m.household_id === madeHouse[0]?.id, m.user_id, m.role]), users: madeUsers.length,
          link: link && [link.household_id === madeHouse[0]?.id, link.group_key === room, link.linked_by, link.invite_code === madeHouse[0]?.invite_code] }
        : situation === "미가입 구성원"
          ? { households: madeHouse.length, members: madeMembers.map((m) => [m.household_id, m.user_id === madeUsers[0]?.id, m.role]), users: madeUsers.map((u) => u.kakao_user_key),
            link: link && [link.household_id, JSON.stringify(link) === linkBefore] }
          : { households: madeHouse.length, members: madeMembers.length, users: madeUsers.length,
            role: fx.db.household_members.filter((m) => m.user_id === "user-wifi" && m.household_id === "house-home").map((m) => m.role), link: link && [link.household_id, JSON.stringify(link) === linkBefore] };
      const valueWant = situation === "처음 부른 방"
        ? { households: 1, members: [[true, "user-bin", "owner"]], users: 0, link: [true, true, "user-bin", true] }
        : situation === "미가입 구성원"
          ? { households: 0, members: [["house-home", true, "member"]], users: [NEWCOMER], link: ["house-home", true] }
          : { households: 0, members: 0, users: 0, role: ["viewer"], link: ["house-home", true] };
      check(() => eq(JSON.stringify(valueView), JSON.stringify(valueWant), `R2-16 ${situation} ‘${text}’: 만든 가계부·소유자와 역할·구성원의 가계부·방 연결 설정 값`), "R2-16");
      const core = delta.split(",").filter((part) => /^(households|household_members|users)[+-]/.test(part)).join(",");
      seen[text] = `${delta} · 쓰기 ${reply.writeList.join(",")}`;
      check(() => eq(core, coreDelta, `R1-18 ${situation} ‘${text}’: 가계부·구성원·사용자 줄 변화`), "R1-18");
      if (text !== "도움말") check(() => eq(seen[text], seen["도움말"], `R1-18 ${situation} ‘${text}’: 줄 변화·쓰기 = 같은 처지의 ‘도움말’`), "R1-18");
      check(() => ok(reply.added.length + reply.changed.length + reply.removed.length === 0, `R1-18 ${situation} ‘${text}’: 기록 저장·고침·지움 없음`), "R1-18");
    }));
  }
}

// ── V22.9.167 검토 2차(R2) ───────────────────────────────────────────────────────────────────
// R2-1: 끝 물음표 뒤의 채팅 꾸밈(‘^^’·‘:)’·‘ㅎㅎ’·그림 글자·하트·‘!’·‘~’)을 떼고 묻는 꼴을 본다 — 예산 안내, 예산 줄·기록 그대로(앞에는 전체 예산 600,000원·식비 예산 300,000원을 썼다).
const R2_BUDGET_ASK = ["이번 달 예산이 60만원이야?^^", "이번 달 예산이 60만원이야? :)", "이번 달 예산이 60만원이야?ㅎㅎ", "이번 달 예산이 60만원이야?😅", "식비 예산 30만원이야?^^",
  "식비 예산 30만원? ♡", "이번 달 예산이 60만원이야?!~"];
await bothPlaces("R2-1 꾸밈 붙은 묻는 꼴", R2_BUDGET_ASK, async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), "💰 예산 사용법", `R2-1 [${where}] ‘${text}’ = 예산 안내`), "R2-1");
  check(() => eq(`${reply.added.length}|${reply.changed.length}|${reply.writes}|${budgetRows(fx).length}`, "0|0|0|0", `R2-1 [${where}] ‘${text}’: 쓰기 0·예산 줄 그대로`), "R2-1");
});
// R2-2: 수입 분류에만 ‘카페’ 가 있는 가계부의 ‘카페 예산’ 은 지출 분류(별칭 카페/간식)다 — 분류 물음 ‘카페 얼마’ 와 같은 후보·차례(앞에는 그 수입 분류에 예산을 써 ‘카페 얼마’ 가
// 예산 없음). 지출 분류에 없는 이름(수입 분류 ‘용돈벌이’)은 예전처럼 그 이름(운영도 같음). 사용자 지출 분류 ‘카페’ 는 위 R1-2 그대로.
await run("R2-2 수입 분류 이름", () => scene(async (fx) => {
  const customs = [{ id: "cat-v229167-r22-cafe", household_id: "house-home", name: "카페", type: "income", sort_order: 100, created_at: "2026-12-01T00:00:00.000Z" },
    { id: "cat-v229167-r22-side", household_id: "house-home", name: "용돈벌이", type: "income", sort_order: 101, created_at: "2026-12-01T00:00:00.000Z" }];
  fx.db.accountbook_categories.push(...customs);
  putSetting(fx, "custom_categories:house-home", JSON.stringify(customs));
  const reset = snapshot(fx);
  for (const where of WHERE) {
    for (const [text, category, ask] of [["카페 예산 5만원", "카페/간식", true], ["카페예산 5만원", "카페/간식", true], ["카페 예산을 5만원으로 해줘", "카페/간식", true], ["용돈벌이 예산 5만원", "용돈벌이", false]]) {
      reset();
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, text, { room });
      const rows = budgetRows(fx);
      check(() => ok(firstLine(reply) === `✅ 2026-12 ${category} 예산을 설정했어요.` && rows.length === 1 && rows[0].category === category && Number(rows[0].amount) === 50000 && reply.added.length === 0,
        `R2-2 [${where}] ‘${text}’ = ${category} 예산 (실제 ${firstLine(reply)} · ${JSON.stringify(rows.map((r) => r.category))})`), "R2-2");
      if (!ask) continue;
      const lines = (await say(fx, "카페 얼마", { room })).plain.split("\n");
      check(() => ok(lines.includes("📊 이번 달 카페/간식 0원 · 0건") && lines.includes("예산 50,000원 · 50,000원 남음 (0%)"),
        `R2-2 [${where}] ‘${text}’ 뒤 ‘카페 얼마’ = 카페/간식 한 장(예산 50,000원) (실제 ${lines.slice(0, 2).join(" ⏎ ")})`), "R2-2");
    }
  }
}));
// R2-3: 낸 말에 조사·꾸밈이 붙은 꼴(‘결제를 완료했어’·‘결제 다 했어’·‘결제가 됐어’)도 계획 꼴 뒤의 낸 말이다 — 운영처럼 저장(앞에는 계획 안내로 막혔다).
await bothPlaces("R2-3 조사 붙은 낸 말", [["호텔 8만원으로 잡았고 카드로 결제를 완료했어", "카드"], ["호텔 8만원으로 잡았고 결제 다 했어", ""], ["호텔 8만원으로 잡았고 결제가 됐어", ""]],
  async (fx, { where, room, item: [text, pay] }) => {
    expectSaved(await say(fx, text, { room }), [[TODAY, "expense", 80000, undefined, pay]], `R2-3 [${where}] ‘${text}’`);
  });
// R2-4: 낸 말 바로 앞이 부정(‘안’·‘못’)이거나 보낸 것이 서류·글(‘신청서’·‘메일’ …)이면 낸 말이 아니다 — 계획 안내(앞에는 80,000원 지출로 저장 — 운영도 같음). 돈을 보낸 말은 그대로 저장.
const R2_PLAN_ASK = askList(["호텔 8만원으로 잡았고 아직 안 냈어", "호텔 8만원으로 잡았고 신청서 보냈어", "호텔 8만원으로 잡았고 못 냈어", "호텔 8만원으로 잡았고 메일 보냈어", "호텔 8만원으로 잡았고 안 냄"]);
await bothPlaces("R2-4 부정·서류의 낸 말", R2_PLAN_ASK, async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), PLAN_HEAD, `R2-4 [${where}] ‘${text}’ = 계획 안내`), "R2-4");
  expectAsk(reply, where, `R2-4 [${where}] ‘${text}’`, text);
});
await bothPlaces("R2-4 그대로 저장", [["호텔 8만원으로 잡았고 돈 보냈어", ""], ["호텔 8만원으로 잡았고 카드 긁었어", "카드"], ["호텔 8만원으로 잡았고 송금 완료", "계좌이체"]],
  async (fx, { where, room, item: [text, pay] }) => {
    expectSaved(await say(fx, text, { room }), [[TODAY, "expense", 80000, undefined, pay]], `R2-4 그대로 [${where}] ‘${text}’`);
  });
// R2-5: 끝 조각에 제 날짜 말이나 결제수단이 있으면 합계 꼬리가 아니라 따로 쓴 기록이다(해석기의 합계 빼기와 같은 조건) — 운영처럼 두 건(앞에는 총액 되묻기로 둘 다 막혔다).
// 해석기가 앞 조각의 머리 날짜를 이어 붙인 조각(‘12/8 점심 8000, 계 9000’)과 결제수단이 앞 조각에만 있는 글은 그대로 총액 되묻기다.
await bothPlaces("R2-5 제 날짜·결제수단의 끝 조각", [
  ["어제 점심 8000 카드, 오늘 계 50000 계좌이체", [["2026-12-08", "expense", 8000, "점심", "카드"], [TODAY, "expense", 50000, "계", "계좌이체"]]],
  ["어제 점심 8000, 어제 계 9000", [["2026-12-08", "expense", 8000, "점심", ""], ["2026-12-08", "expense", 9000, "계", ""]]],
  ["점심 8000, 계 9000 카드", [[TODAY, "expense", 8000, "점심", ""], [TODAY, "expense", 9000, "계", "카드"]]],
], async (fx, { where, room, item: [text, expected] }) => {
  expectSaved(await say(fx, text, { room }), expected, `R2-5 [${where}] ‘${text}’`);
});
// R2-6: 글이 ‘= <끝 조각>’ 으로 끝나고 그 조각에 제 낱말이 없으면(줄을 바꾼 꼴도) 합계 말과 같다 — 합이 안 맞으면 총액 되묻기(앞에는 줄을 바꾼 꼴이 두 건 17,000원으로 저장 — 운영도 같음,
// 한 줄 꼴은 맨 금액 되묻기). 합이 맞으면 해석기가 합계를 빼 앞 건만 저장한다(그대로).
const R2_TOTAL_ASK = askList(["12/8 점심 8000, 계 9000", "점심 8000 카드, 계 9000", "커피 8000\n= 9000", "커피 8000\n=9000", "김밥 3000\n떡볶이 5000\n= 9000", "커피 8000 = 9000"]);
await bothPlaces("R2-5·6 합계 꼬리 되묻기", R2_TOTAL_ASK, async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  const shown = text.replace(/\n/g, "⏎");
  check(() => eq(firstLine(reply), TOTAL_HEAD, `R2-5·6 [${where}] ‘${shown}’ = 총액 되묻기`), "R2-5·6");
  expectAsk(reply, where, `R2-5·6 [${where}] ‘${shown}’`, text);
});
await bothPlaces("R2-6 그대로 저장", [["커피 8000\n= 8000", [[TODAY, "expense", 8000, "커피"]]], ["김밥 3000 떡볶이 5000 = 8000", [[TODAY, "expense", 3000, "김밥"], [TODAY, "expense", 5000, "떡볶이"]]]],
  async (fx, { where, room, item: [text, expected] }) => {
    expectSaved(await say(fx, text, { room }), expected, `R2-6 그대로 [${where}] ‘${text.replace(/\n/g, "⏎")}’`);
  });
// R2-7: 붙여 쓴 ‘…순대’ 는 정한 음식 겹말만 이름이다 — ‘벽 부순대’ 는 들은 말 안내(앞에는 50,000원 저장, 운영 = 들은 말 안내). 홀로 선 ‘순대’·정한 겹말은 그대로 저장(위 K6·R1-10).
await bothPlaces("R2-7 들은 말", ["철거비 5만원 주면 벽 부순대", "창고 문 3만원이면 부순대"], async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => ok(firstLine(reply) === "다른 사람에게 들은 말로 보여서 기록하지 않았어요." && reply.added.length === 0 && reply.writes === 0, `R2-7 [${where}] ‘${text}’ = 들은 말 안내 (실제 ${firstLine(reply)})`), "R2-7");
});
await bothPlaces("R2-7 음식 이름 저장", [["9000 병천순대", 9000, "병천순대"], ["12000 아바이순대", 12000, "아바이순대"], ["9000 찹쌀순대", 9000, "찹쌀순대"], ["5000 순대", 5000, "순대"]],
  async (fx, { where, room, item: [text, amount, memo] }) => {
    expectSaved(await say(fx, text, { room }), [[TODAY, "expense", amount, memo]], `R2-7 [${where}] ‘${text}’`);
  });
// R2-8: 맺음 글자 ‘끝’(‘결제끝’)도 낸 말이다 — 운영처럼 두 건(앞에는 결제수단 조각 되묻기). R2-9: 조사 글자는 그 뒤가 끝·빈칸·문장부호·서술어일 때만 낸 말이다 — ‘승인도장’·‘결제이력’ 은
// 이름이라 결제수단 조각 되묻기(앞에는 세 건 30,500원 저장 — 운영도 같음). ‘결제로 김밥’ 은 그대로 낸 말(두 건).
await bothPlaces("R2-8·9 그대로 저장", [
  ["신한카드 5000 결제끝 점심 3000원", [[TODAY, "expense", 5000, undefined, "신한카드"], [TODAY, "expense", 3000, "결제끝 점심"]]],
  ["카드 7000 결제로 김밥 3500", [[TODAY, "expense", 7000, undefined, "카드"], [TODAY, "expense", 3500, "결제로 김밥"]]],
], async (fx, { where, room, item: [text, expected] }) => {
  expectSaved(await say(fx, text, { room }), expected, `R2-8·9 [${where}] ‘${text}’`);
});
const R2_PAID = askList([["카드 7000 김밥 3500 승인도장 20000", "김밥 3500 카드", "카드"], ["카드 7000 김밥 3500 결제이력 20000", "김밥 3500 카드", "카드"]]);
await bothPlaces("R2-9 결제수단 조각", R2_PAID, async (fx, { where, room, item: [text, example, pay] }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), "‘카드 7000’ 부분이 따로 쓴 돈 7,000원으로 읽혀서 저장하지 않았어요.", `R2-9 [${where}] ‘${text}’ 첫 줄`), "R2-9");
  check(() => eq(JSON.stringify(exampleLine(reply)), JSON.stringify([example]), `R2-9 [${where}] ‘${text}’ 예문`), "R2-9");
  expectAsk(reply, where, `R2-9 [${where}] ‘${text}’`, text);
  expectSaved(await say(fx, example, { room }), [[TODAY, "expense", 3500, "김밥", pay]], `R2-9 [${where}] ‘${text}’ 의 예문 ‘${example}’`);
});
// R2-10: 취소 안내의 금액 예문은 원화 거래 금액이 하나로 정해질 때만이다 — 외화(통화 낱말 ‘유로’ 까지)·승인번호·카드 끝 번호인 글은 금액 없는 글(앞에는 ‘환불 100’·‘환불 123456’ 을 권해
// 그대로 보내면 100원·123,456원 수입이 저장됐다). 원화 금액 하나인 글은 그대로 그 금액(위 K9).
await bothPlaces("R2-10 금액 없는 취소 안내", ["호텔 100 유로 취소", "[Web발신]\n카드 승인 취소\n승인번호 123456"], async (fx, { where, room, item: text }) => {
  const shown = text.replace(/\n/g, "⏎");
  const reply = await say(fx, text, { room });
  check(() => eq(reply.plain, cancelText(""), `R2-10 [${where}] ‘${shown}’ = 금액 없는 취소 안내`), "R2-10");
  check(() => eq(`${reply.added.length}|${reply.changed.length}|${reply.removed.length}|${reply.writes}`, "0|0|0|0", `R2-10 [${where}] ‘${shown}’: 저장·쓰기 없음`), "R2-10");
});
await withClock(TODAY, async () => {
  const line = (text) => GUARDS.kakaoCancelNoticeTextV229167(text, TODAY).split("\n")[1];
  const noAmount = cancelText("").split("\n")[1];
  for (const [text, example] of [["호텔 100 유로 취소", ""], ["호텔 100유로 취소", ""], ["승인번호 123456 취소", ""], ["주문번호: 20231209 취소", ""], ["하나 1357 승인 취소", ""], ["잔액 50000 취소", ""],
    ["택시 취소 3000", "환불 3000"], ["결제 취소 15000원", "환불 15000"]]) {
    check(() => eq(line(text), example ? cancelText(example).split("\n")[1] : noAmount, `R2-10 모듈 ‘${text}’: ${example ? `예문 ‘${example}’` : "금액 없는 글"}`), "R2-10 모듈");
  }
});
// R2-11: 원화 기호를 붙여 쓴 예산 말(‘식비 예산을₩80000’)은 띄어 쓴 꼴(‘식비 예산을 ₩80000’)과 같은 답이다 — 쓰기 0(앞에는 80,000원 지출로 저장).
await bothPlaces("R2-11 원화 기호를 붙여 쓴 예산 말", ["식비 예산을₩80000", "식비 예산₩80000"], async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  const spaced = await say(fx, text.replace("₩", " ₩"), { room });
  check(() => ok(reply.plain === spaced.plain && firstLine(reply) === "등록된 카테고리를 찾지 못했어요." && reply.added.length + spaced.added.length === 0 && reply.writes + spaced.writes === 0,
    `R2-11 [${where}] ‘${text}’ = 띄어 쓴 꼴과 같은 답·쓰기 0 (실제 ${firstLine(reply)} · ${savedView(reply.added)})`), "R2-11");
});
// R2-12: 점 수가 든 조각이 여럿이면 조각마다 본다 — 제 날짜 말 없는 조각(‘생수 1.5 3000’)의 점 수는 되묻기(앞에는 앞 조각의 날짜 말에 묻혀 1월 5일로 저장 — 운영도 같음).
const R2_DOT_ASK = askList(["콜라 1.5 2800 1월 5일, 생수 1.5 3000", "1월 5일 콜라 1.5 2800, 생수 1.5 3000"]);
await bothPlaces("R2-12 점 수가 든 조각마다", R2_DOT_ASK, async (fx, { where, room, item: text }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), dotHead("1.5", "1월 5일"), `R2-12 [${where}] ‘${text}’ 첫 줄`), "R2-12");
  check(() => eq(JSON.stringify(exampleLine(reply)), JSON.stringify(["콜라 1.5L 2800"]), `R2-12 [${where}] ‘${text}’: 수량 예문 하나(날짜 예문 없음)`), "R2-12");
  expectAsk(reply, where, `R2-12 [${where}] ‘${text}’`, text);
});
// R2-12: 앞 숫자 이름 뒤의 여는 괄호는 ‘(’·‘[’ 밖의 꼴(【·「 …)도, 2080 과 ‘치약’ 사이의 괄호 낱말 하나도 건넌다 — 되묻기(앞에는 1,664원·2,080원·4,000원 저장 — 운영도 같음).
const R2_LEAD = askList([["1664 【블랑】", "1664", "1,664"], ["1664 「블랑」", "1664", "1,664"], ["2080 (미백) 치약", "2080", "2,080"], ["2080 [미백] 치약", "2080", "2,080"], ["사천 【짜장】", "사천", "4,000"]]);
await bothPlaces("R2-12 앞 숫자 이름의 괄호", R2_LEAD, async (fx, { where, room, item: [text, token, amount] }) => {
  const reply = await say(fx, text, { room });
  check(() => eq(firstLine(reply), `‘${token}’ 부분이 금액 ${amount}원으로 읽혀서 저장하지 않았어요.`, `R2-12 [${where}] ‘${text}’ 첫 줄`), "R2-12");
  expectAsk(reply, where, `R2-12 [${where}] ‘${text}’`, text);
  const reset = snapshot(fx);
  await examplesSaveOne(fx, reset, reply, where, room, `R2-12 ‘${text}’`, [TODAY, TODAY]);
});
// R2-13: 긴 글의 판정 시간 — 붙여 쓴 금액 예산 후보가 여럿인 글(예산 낱말·설정 판정)과 같은 점 수를 되풀이한 글(저장 직전 안전망 전체). 길이 네 배에 시간 여덟 배 미만(두 배마다 약 2.8배
// 미만 — 앞에는 길이의 제곱으로 늘어 네 배에 10~150배였다)이고 긴 글의 절대 시간도 상한 아래다(둘 다 본다). 아홉 번 × 다섯 회의 가운데값, 넘으면 두 번까지 다시 재어 가장 짧은 값을 쓴다
// (다른 일에 밀린 한 구간의 잡음 — 길이의 제곱이면 다시 재도 넘는다). 해석기 시계는 TODAY(점 수 ‘12.5’ = 31일 안의 날 — 모든 점 수를 끝까지 보는 길).
const cpuMedian = (fn) => { fn(); const runs = []; for (let i = 0; i < 9; i += 1) { const at = process.hrtime.bigint(); for (let k = 0; k < 5; k += 1) fn(); runs.push(Number(process.hrtime.bigint() - at) / 5e6); } return runs.sort((a, b) => a - b)[4]; };
function cpuGrowth(label, smallFn, bigFn, absMs) {
  let small = cpuMedian(smallFn), big = cpuMedian(bigFn);
  for (let again = 0; again < 2 && !(big < small * 8 && big < absMs); again += 1) { small = Math.min(small, cpuMedian(smallFn)); big = Math.min(big, cpuMedian(bigFn)); }
  check(() => ok(big < small * 8 && big < absMs, `R2-13 ${label}: 긴 글 ${big.toFixed(3)}ms · 짧은 글 ${small.toFixed(3)}ms — 여덟 배 미만이고 ${absMs}ms 미만`), "R2-13");
}
const fillTo = (unit, n) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n).trim();
for (const [label, unit] of [["붙여 쓴 금액 예산", "식비예산30만원 "], ["조사 + 붙인 금액 예산", "예산이60만원이야 "], ["원화 기호 예산", "식비 예산을₩80000 "]]) {
  const small = fillTo(unit, 335), big = fillTo(unit, 1340);
  cpuGrowth(`${label} 낱말 판정(1,340자 · 335자)`, () => BUDGET.hasKakaoBudgetWordV229167(small), () => BUDGET.hasKakaoBudgetWordV229167(big), 20);
  cpuGrowth(`${label} 설정 판정(1,340자 · 335자)`, () => BUDGET.parseDirectBudgetSetCommand(small), () => BUDGET.parseDirectBudgetSetCommand(big), 20);
}
await withClock(TODAY, async () => {
  const fillDot = (unit, tail, n) => { let text = ""; while ((text + unit).length + tail.length <= n) text += unit; return text + tail; };
  for (const [label, unit, tail] of [["같은 점 수 ‘1.5’", "1.5 ", "콜라 2800"], ["31일 안 점 수 ‘12.5’", "12.5 ", "콜라 2800"], ["괄호 점 수 ‘(1.5)’", "(1.5) ", "콜라 2800"]]) {
    const small = fillDot(unit, tail, 122), big = fillDot(unit, tail, 487);
    const smallRows = PARSER.parseMultipleTransactions(small, {}), bigRows = PARSER.parseMultipleTransactions(big, {});
    cpuGrowth(`${label} 안전망(487자 · 122자)`, () => GUARDS.kakaoRecordGuardV229120(small, smallRows, TODAY), () => GUARDS.kakaoRecordGuardV229120(big, bigRows, TODAY), 8);
  }
});
// R2-17: 그날 목록이 읽는 한도(앞의 500건)에 닿아 번호를 모르는 오래된 기록(그날 501번째)은 웹 가계부 ‘거래 내역’ 안내와 한도 줄이다(앞에는 ‘오늘기록’ 으로 번호를 확인하라고 했다 —
// 그 목록에 없는 기록이다). 아무것도 바꾸지 않는다.
await run("R2-17 그날 501번째 기록", () => fixedClockScene(async (fx) => {
  const tpl = fx.db.transactions.find((r) => r.household_id === "house-home" && r.user_id === "user-bin" && !r.deleted_at);
  const base = globalThis.__AB_QA_FIXED_NOW_MS - 8 * 24 * HOUR;
  for (let i = 1; i <= 501; i += 1) {
    const stamp = new Date(base + i * 1000).toISOString();
    fx.db.transactions.push({ ...structuredClone(tpl), id: `tx-v229167-r217-${i}`, transaction_date: "2026-12-01", amount: 1000 + i, memo: `많은기록${i}`, raw_text: `많은기록${i} ${1000 + i}`, created_at: stamp, updated_at: stamp });
  }
  const reset = snapshot(fx);
  for (const where of WHERE) {
    for (const [text, word, verb] of [["방금 거 지워줘", "방금", "지워"], ["방금 거 5000원으로", "방금", "고쳐"], ["아까 거 카드로", "아까", "고쳐"]]) {
      reset();
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, text, { room });
      // V22.9.179(답 줄이기): 번호를 모르는 기록 줄도 ‘12월 1일 많은기록501 · 수입 1,501원 · …’ 꼴이다(번호 없음은 그대로).
      check(() => eq(reply.plain.split("\n").slice(0, 4).join("\n"), [staleHead(word), "12월 1일 많은기록501 · 수입 1,501원 · 급여통장 · 급여",
        `이 기록이 맞으면 웹 가계부 ‘거래 내역’에서 ${verb} 주세요.`, "※ 이 날 가계부 기록이 500건에 닿아 앞의 500건까지만 읽었어요. 뒤쪽 기록은 목록에 없을 수 있어요."].join("\n"),
      `R2-17 [${where}] 그날 501번째 기록 ‘${text}’ = 웹 안내·한도 줄`), "R2-17");
      check(() => eq(`${reply.added.length}|${reply.changed.length}|${reply.removed.length}|${reply.writes}`, "0|0|0|0", `R2-17 [${where}] 그날 501번째 기록 ‘${text}’: 아무것도 바꾸지 않음`), "R2-17");
    }
  }
}));

// ── 원본: 새 안내 글은 한곳(상수 묶음)에, 취소 안내 글은 한 곳에서 정의해 두 길이 같이 쓴다 ─────────────────────────
check(() => {
  for (const [name, file] of [["원본 reply-texts", "../src/modules/kakao/reply-texts.js"], ["번들", "../src/index.js"]]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    eq(source.split("const KAKAO_HELP_TOPIC_TEXTS_V229167 = Object.freeze({").length - 1, 1, `M ${name}: 안내 글 묶음은 한 곳`);
  }
  for (const [name, file] of [["원본 request-guards", "../src/modules/kakao/request-guards.js"], ["번들", "../src/index.js"]]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    eq(source.split("const KAKAO_CANCEL_NOTICE_TEXT_V229122 = [").length - 1, 1, `K9 ${name}: 취소 안내 글은 한 곳`);
  }
  const handler = readFileSync(new URL("../src/modules/kakao/skill-handler.js", import.meta.url), "utf8");
  // V22.9.167 검토 R1-13: 취소 꼴 답도 알림 문자 답과 같은 함수(글의 금액이 하나면 그 금액의 예문 — kakaoCancelNoticeTextV229167)로 만든다.
  ok(handler.includes('if (routeFacts.early === "type_cancel") return kakaoText(kakaoCancelNoticeTextV229167(utterance), [["오늘기록", "오늘기록"]]);'), "K9 skill-handler: 취소 꼴 답은 같은 함수의 글 + [오늘기록]");
}, "원본");

// ── DB 호출 ────────────────────────────────────────────────────────────────────────────────
// 바탕 실측(같은 말·같은 장면, 답 뒤의 일까지): 되묻게 된 말은 바탕에서 저장 길(1:1 8~13·방 9~13)이었다 → 되묻기 1:1 3(느린 길 6)·방 6~8, 쓰기 0(위 expectAsk).
// ‘예산은 100만원’ 은 바탕과 같은 길(1:1 5 — 길 고르기 읽기를 한 번에), ‘예산을 100만원으로’ 는 바탕 저장(1:1 10/12)에서 예산 설정 5.
// ‘방금’ 의 오래된 기록 답은 1:1 9(바탕은 그 기록을 지움 — 15), 방 10~12(바탕 16 이상).
check(() => {
  for (const text of ["예산은 100만원", "예산을 100만원으로"]) {
    const calls = PATH_CALLS[`1:1 K1 ${text}`] || [];
    ok(calls.length === 1 && calls[0] <= 5, `DB 호출 [1:1] ‘${text}’ ${JSON.stringify(calls)} ≤ 5(바탕 ‘예산은 100만원’ 5)`);
  }
  const stale = PATH_CALLS["1:1 K4 오래된 기록"] || [];
  ok(stale.length === 5 && Math.max(...stale) <= 9, `DB 호출 [1:1] ‘방금’ 오래된 기록 답 ${JSON.stringify(stale)} ≤ 9(바탕 지움 15)`);
  const staleRoom = PATH_CALLS["방 K4 오래된 기록"] || [];
  ok(staleRoom.length === 5 && Math.max(...staleRoom) <= 12, `DB 호출 [방] ‘방금’ 오래된 기록 답 ${JSON.stringify(staleRoom)} ≤ 12(바탕 지움 16 이상)`);
  // V22.9.167 검토 R1-19: 되묻기의 수는 글마다 위 expectAsk 가 정확히 본다 — 여기서는 빠짐없이 다 돌았는지(되묻기 표의 글 수와 같은지)와 느린 길 목록이 제품 판정과 같은지 본다.
  for (const where of WHERE) {
    const asks = PATH_CALLS[`${where} 되묻기`] || [];
    eq(asks.length, askScheduled, `DB 호출 [${where}] 되묻기 ${asks.length}건 = 되묻기 표의 글 ${askScheduled}건`);
  }
  const asked = [...new Set(ASKED.map(([, text]) => text))];
  eq(asked.filter((text) => !GUARDS.isStrongKakaoTransactionInput(text, PARSER.parseMultipleTransactions(text, {}))).join(" / "), [...ASK_SLOW].join(" / "),
    "되묻기 길: 강한 기록 글이 아닌(느린 길) 되묻기 글 = 글자로 적은 목록(ASK_SLOW — 제품 판정과 같다)");
}, "DB 호출");

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
