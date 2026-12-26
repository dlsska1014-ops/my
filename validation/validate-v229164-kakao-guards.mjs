// 카카오 기록 해석·흐름 결함 고침 검사(2026-12-07 외부 검토 확인 — K 갈래). 금액·날짜 읽기는 넓히지 않았다: 새 판정은 해석기가 낸 기록과 받은 글의 낱말만 보고,
// 애매하면 저장하지 않고 이미 있는 되묻기 답(수입·지출, 외화, 하지 않은 돈, 할인·적립, 나눠 낸 돈, 날짜 둘)을 쓴다. 새 답 글은 남이 낸 돈·예산 외화·정산 달 안내 셋이다.
// DB 구조·SQL·운영 변수·새 설정 줄은 바꾸지 않았다. 되묻기 길의 DB 호출은 저장보다 적고(쓰기 0), 정산 달은 이번 달과 읽기 수가 같다.
//  K1  대출 꼴 낱말 + 이자가 수입으로 읽히면 수입·지출 되묻기(‘예금 이자’·‘이자 30000원’·‘대출 이자’ 는 그대로).
//  K2  띄어 쓴 외화(불·동·페소·링깃·루피) 되묻기 — ‘101동 관리비 50000원’·‘100엔샵’ 같은 꼴은 그대로, 카카오 예산 금액 단계도 같은 판정.
//  K3  ‘점심 9000원 카드로 결제 안 했어’(결제수단 말 하나를 건넘)·서술어가 앞에 온 맺는 꼴(‘안 샀어 커피 4500원’) 되묻기 — 이음 꼴의 새 거래는 그대로.
//  K4  남이 사 준 것(‘친구가 밥 12000원 사줌’·‘친구한테 밥 12000원 얻어먹음’·‘팀장님께 점심 15000원 대접받음’) 되묻기 — ‘내가 친구 밥 사줌 12000원’ 은 그대로.
//  K5  ‘할인 N원 결제금액 M원’ 은 할인 되묻기.  K6  ‘적립 N원’(돈다운 금액이 붙은 꼴)도 할인 낱말 — 적금·펀드 적립과 ‘포인트 320점 적립’ 은 그대로.
//  K7  정산 명령의 달(지난달·N월·YYYY년 N월 — 해 넘김), 달을 정하지 못하는 때 말은 안내(정산 읽기 없음).
//  K8  열린 수정 창이 분류 물음(‘이번 달 외식’)을 삼키지 않는다.  K9  수정 창의 칸 고르기 전 ‘밥 5000원’ 은 두 길 안내(아무것도 바꾸지 않음).
//  K10 반띵·더치페이·엔빵 + 금액 하나 + 내 몫 표시 없음 → 나눠 낸 돈 되묻기(‘반반치킨’ 은 그대로).
//  K11 여러 줄 글에서 머리와 다른 날짜의 줄 뒤 날짜 없는 줄 → 날짜 둘 되묻기(‘11/3 … ⏎ 11/5 …’·날짜만 쓴 줄은 그대로).
//  K12 반복 방지가 textCard 답과 ‘새로 저장 N건’ 답에도 켜지고, 여러 건 말의 예시는 ‘별도 구매 추가’ 후보가 되는 첫 건 글(없으면 예시 줄을 뺀다).
// Codex 처음 검토 고침(같은 판): K1 기간 말이 낀 대출 이자(‘마통 이번달 이자’·맨 ‘대출’ — 대출 낱말은 수입으로 읽힌 그 기록의 글에서만), K2 띄어 쓴 ‘동’ 의 건물 번호 예외를
// 주소 꼴로 좁힘·‘불짜리였어’, K3 결제수단 말 뒤 보조사·문장 앞 ‘카드로 결제 안 했어’, K4 사 준 말의 가장 가까운 주어, K5 ‘할인금액·할인액·할인받은 금액·쿠폰 사용 …’,
// K6 적립 구절 안의 모으는 돈 말만, K7 수로 센 기간·달 머리·끝 말은 안내, K10 나눈 말 + 낸 사람이 남, K11 첫 줄 날짜와 관계없이 줄마다(놓침·지나침 — 되풀이 말 줄은
// 말한 날짜가 아님, 줄 앞 날짜만 쓴 조각 ‘어제, …’ 의 날짜는 조각만 읽음), K12 예시 고르기.
// 검사 보강: 저장 행의 가계부·사용자(T-R1 — 개인·방 가계부를 함께 가진 사람 장면 포함), 길마다 바탕(cca51ccb) 절대 DB 호출 수 + 상한 50(T-R2), K8 은 수정 창이 정말
// 열렸는지·고른 기록·분류 답 글과 창 상태(T-R3).
// Codex 재검토 고침(같은 판): K-R1 달 수를 센 기간 말(‘2달치’·‘두 달 치’)은 묻고 대출 이자 뒤 받은 말은 수입 그대로, K-R2 ‘불짜리’ + 끝말, K-R3 상호 숫자(‘GS25’),
// K-R4 꾸미는 말 안의 주어(닫힌 목록)·앞 절의 주어는 사 준 사람이 아님, K-R5 ‘할인된 금액·가격’ = 낸 값·정가·원래 + 다른 금액 = 할인 전 가격(그 뒤 판정: 할인된 값 + 낸 돈 표지가 붙은 다른 금액 = 할인 되묻기), K-R6 ‘적금 자동 적립’,
// K-R7 ‘그달·그때 정산’ 은 안내, K-R8 남 주어와 금액 사이의 결제수단 말, K-R9 조각마다 제 날짜(되풀이 말이 꾸미는 날짜 말만 뺌). 검사 보강: T-R1 사용자 id 를 먼저 단언
// (개인 = 방 ≠ 다른 참여자), T-R2 되묻기·정산 달 안내 호출을 그 길의 바탕 실측(되묻기 1:1 3·방 7, 안내 1:1 5·방 6) 이하로.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 시계는 장면마다 고정한다(KST — 월요일 12/07·월초 12/01·해 넘김 2027-01-02). 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import { app, BASE, counter, fixture, intercept, withClock, withoutRoomMention } from "./lib-audit-v22934.mjs";

const GUARDS = await import(new URL("../src/modules/kakao/request-guards.js", import.meta.url).href);

const SECRET = "validate-v229164-kakao-guards-secret";
const hex = (label) => crypto.createHash("sha256").update(`v229164-kakao-${label}`).digest("hex") + "ab";
const { ok, eq: eqRaw, done } = counter("카카오 기록 해석·흐름 결함 고침(대출 이자·띄어 쓴 외화·카드로 결제 안 함·남이 사 준 것·결제금액·적립·정산 달·수정 창·나눠 낸 돈·여러 줄 날짜·반복 방지)");
const eq = (actual, expected, message) => eqRaw(actual, expected, `${message} (실제 ${JSON.stringify(actual)?.slice(0, 400)})`);
const failures = [];
const check = (fn, label) => { try { fn(); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 600)}`); } };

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
const rowView = (row) => ({ id: row.id, date: String(row.transaction_date || ""), type: row.type, amount: Number(row.amount), category: String(row.category || ""), memo: String(row.memo || ""), pay: String(row.payment_method || ""), deleted: String(row.deleted_at || ""), house: String(row.household_id || ""), user: String(row.user_id || "") });
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). keep = 반복 방지·처리 중 표시를 지우지 않는다. DB 호출은 답을 낸 뒤의 일(waitUntil)까지 센다(inlineCalls = 답까지).
async function say(fx, utterance, { user, room = "", keep = false, gap = 20 } = {}) {
  if (!keep) clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += gap * 1000;
  const before = new Map(fx.db.transactions.map((row) => [String(row.id), JSON.stringify(rowView(row))]));
  const budgetsBefore = JSON.stringify(fx.db.accountbook_budgets || []);
  const jobs = [];
  let calls = 0, inlineCalls = 0, replied = false, txWrites = 0;
  const restore = intercept(async ({ url, method }) => {
    if (url.pathname.startsWith("/rest/v1/")) { calls += 1; if (!replied) inlineCalls += 1; }
    if (method !== "GET" && url.pathname === "/rest/v1/transactions") txWrites += 1;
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
  const texts = outputs.map(outputText);
  const added = [], changed = [];
  for (const row of fx.db.transactions) {
    const id = String(row.id);
    if (!before.has(id)) added.push(rowView(row));
    else if (before.get(id) !== JSON.stringify(rowView(row))) changed.push(rowView(row));
  }
  return {
    outputs, texts, first: texts[0] || String(raw).slice(0, 300), text: texts.join("\n"),
    quick: (body?.template?.quickReplies || []).map((q) => `${q.label}→${q.messageText ?? ""}`),
    added, changed, budgetsChanged: budgetsBefore !== JSON.stringify(fx.db.accountbook_budgets || []), calls, inlineCalls, txWrites,
  };
}
const head = (text = "") => String(text).replace(/\n/g, "⏎").slice(0, 240);
const firstLine = (text = "") => String(text).split("\n")[0];
const rows = (reply) => reply.added.map((r) => `${r.date}|${r.type}|${r.amount}|${r.category}|${r.memo}`).join(" / ");
const scene = (task, { today = "2026-12-07" } = {}) => withClock(today, () => fixture(async (fx) => {
  resetIsolateState();
  fx.env.KAKAO_SKILL_SECRET = SECRET;
  try { return await task(fx); } finally { resetIsolateState(); }
}));
const ymd = (base, deltaDays) => { const d = new Date(`${base}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + deltaDays); return d.toISOString().slice(0, 10); };
let seq = 0;
// 말마다 새 사람(1:1 = 개인 가계부, 방 = 새 방). 데움 기록 한 건(첫 기록 길이 아닌 보통 길) 뒤 10분 지나 시험 말을 보낸다. 방은 다른 사람의 기록도 하나 둔다.
// 데움 기록의 가계부·사용자(house·userId)를 적어 두고 저장하는 말은 같은 가계부·사용자에 저장됐는지 본다(Codex 처음 검토 T-R1).
async function fresh(fx, where, today) {
  seq += 1;
  const user = hex(`${where}-${today}-${seq}`), room = where === "방" ? hex(`room-${today}-${seq}`) : "";
  at(today, "09:00");
  if (room) await say(fx, "물 1000원", { user: hex(`${where}-${today}-${seq}-other`), room });
  const warm = await say(fx, "물 1000원", { user, room });
  globalThis.__AB_QA_FIXED_NOW_MS += 600_000;
  return { user, room, house: warm.added[0]?.house || "", userId: warm.added[0]?.user || "" };
}
// 저장한 기록이 모두 그 사람의 그 가계부(1:1 = 개인, 방 = 방 가계부)·그 사용자인가.
const sameTarget = (reply, who) => reply.added.length > 0 && !!who.house && !!who.userId && reply.added.every((r) => r.house === who.house && r.user === who.userId);
async function once(fx, where, today, utterance) {
  const who = await fresh(fx, where, today);
  return { ...(await say(fx, utterance, who)), who };
}
// 방 답은 봇 부르기(‘@말해가계부 ’)와 끝 한 줄을 뗀 글로 1:1 글과 견주고, 봇 부르기가 실제로 붙었는지 따로 본다(어디에 붙는지는 validate-v229134-room-hints 가 본다).
const plain = (where, text) => (where === "방" ? withoutRoomMention(text) : String(text));
// 길마다 DB 호출 수(답을 낸 뒤의 일까지). ask = 되묻기, save = 한 건 저장, multi = 여러 건 저장.
const CALLS = { "1:1": { ask: [], save: [], multi: [] }, "방": { ask: [], save: [], multi: [] } };
const PATH_CALLS = {};
const notePath = (name, calls) => { (PATH_CALLS[name] ||= []).push(calls); };

// ── 되묻기 글(이미 있는 글 + 새 글) ───────────────────────────────────────────────────────────────────────────────
const TYPE_ASK_MANY = "수입인지 지출인지 헷갈려서 아직 저장하지 않았어요.\n기록을 한 건씩, 앞에 ‘지출’ 이나 ‘수입’ 을 붙여 다시 보내 주세요.\n예: 수입 중고 자전거 15만원";
const typeAsk = (utterance) => `수입인지 지출인지 헷갈려서 아직 저장하지 않았어요.\n쓴 돈이면 ‘지출 ${utterance}’, 들어온 돈이면 ‘수입 ${utterance}’처럼 앞에 구분을 붙여 다시 보내 주세요.`;
// V22.9.188 외화 한 줄: 저장하지 않는 것은 그대로다. 정한 꼴이 아닌 외화는 쓰는 법(CURRENCY), 정한 꼴 한 건(FX_READ)은 환율로 바꾼 금액을 보이는데 이 장면에는 환율이 없어 NO_RATE 다(환산 답은 validate-v229188-fx-line).
const CURRENCY = "외화는 ‘라멘 2400엔’처럼 한 건씩 보내 주세요. 원화로 바꿔 보여 드려요.\n다른 통화는 원화로 적어 주세요(예: 커피 13000원).\n이번 메시지는 저장하지 않았어요.";
const NO_RATE = "지금은 환율을 불러오지 못했어요. 원화로 바꿔 적어 주세요(예: 커피 13000원).\n이번 메시지는 저장하지 않았어요.";
const FX_READ = ["쌀국수 50000 동", "호텔 100 불", "50000 동 사용"];
const notDone = (said) => `‘${said}’ 부분이 아직 쓰거나 받지 않은 돈으로 보여서 기록하지 않았어요.\n이미 쓰거나 받은 돈이면 ‘커피 4500원’처럼 보내 주세요.\n미리 적어 둘 거면 ‘내일 관리비 187000원’처럼 날짜를 붙여 주세요.`;
const PAID_BY_OTHER = "다른 사람이 낸 돈으로 보여서 저장하지 않았어요.\n내가 낸 돈이면 앞에 ‘지출’ 을 붙여 다시 보내 주세요.\n예: 지출 밥 12000원";
const DISCOUNT = "할인·쿠폰·포인트 금액이 함께 적혀 있어서 저장하지 않았어요.\n실제로 낸 금액만 다시 보내 주세요.\n예: 다이소 7000원";
const SPLIT = "여럿이 나눠 낸 돈으로 보여서 저장하지 않았어요.\n내가 낸 금액만 다시 보내 주세요.\n예: 택시 6200원";
const MULTI_DATE = "날짜가 둘 이상 적혀 있어서 저장하지 않았어요.\n날짜가 다른 기록은 한 줄씩 보내 주세요.\n예: 11월 2일 편의점 3500원";
const BUDGET_FX = "원화가 아닌 금액으로 보여서 예산을 정하지 않았어요.\n원으로 바꾼 금액으로 다시 보내 주세요.\n예: 50만원";
// V22.9.178(기간 정산): 달 안내 끝에 보낼 수 있는 기간 한 줄이 붙는다 — 예시는 그날까지 사흘이다(운영 변수 KAKAO_RANGE_SETTLE_DISABLED 로 끄면 이 줄도 없다).
const RANGE_EXAMPLE_V229178 = { "2026-12-01": "정산 11/29~12/1", "2026-12-07": "정산 12/5~12/7", "2027-01-02": "정산 12/31~1/2" };
const settleGuide = (prev, today = "2026-12-07") => `카톡 정산은 달마다 볼 수 있어요.\n예) ${prev}월 정산 · 이번 달 정산\n기간은 ‘${RANGE_EXAMPLE_V229178[today]}’처럼 보내 주세요.`;
const LIST_PRICE = (raw) => `할인 전 가격으로 보이는 금액(${raw})이 기록으로 읽혀서 저장하지 않았어요.\n실제로 낸 금액만 다시 보내 주세요.\n예: 다이소 7000원`;

// 묻는 말: 저장 0·기록 쓰기 0·답 = 그 글(방은 봇 부르기를 뗀 글). 저장하는 대조 말: 그 기록(들).
async function expectAsk(fx, where, today, utterance, expected, label) {
  const reply = await once(fx, where, today, utterance);
  check(() => ok(reply.added.length === 0 && reply.changed.length === 0 && reply.txWrites === 0, `${label} [${where} ${today}] ‘${head(utterance)}’ 저장·쓰기 없음 (${rows(reply)} · 쓰기 ${reply.txWrites})`), label);
  check(() => eq(plain(where, reply.first), expected, `${label} [${where} ${today}] ‘${head(utterance)}’ 되묻기 글`), label);
  if (where === "방") check(() => ok(reply.first.includes("@말해가계부"), `${label} [방 ${today}] ‘${head(utterance)}’ 되묻기 글의 보낼 말에 봇 부르기 (${head(reply.first)})`), label);
  CALLS[where].ask.push([reply.calls, `${today} ${head(utterance)}`]);
  return reply;
}
async function expectSave(fx, where, today, utterance, wanted, label) {
  const reply = await once(fx, where, today, utterance);
  const withCategory = wanted.some((w) => w.split("|").length > 3);
  const got = reply.added.map((r) => `${r.date}|${r.type}|${r.amount}${withCategory ? `|${r.category}` : ""}`).join(" / ");
  check(() => eq(got, wanted.join(" / "), `${label} [${where} ${today}] ‘${head(utterance)}’ 저장 (${head(reply.first)})`), label);
  check(() => ok(sameTarget(reply, reply.who), `${label} [${where} ${today}] ‘${head(utterance)}’ 저장한 가계부·사용자 = 그 사람의 ${where === "방" ? "방" : "개인"} 가계부 (${reply.added.map((r) => `${r.house.slice(0, 8)}/${r.user}`).join(",")} · 기대 ${reply.who.house.slice(0, 8)}/${reply.who.userId})`), `${label} 가계부`);
  CALLS[where][wanted.length === 1 ? "save" : "multi"].push([reply.calls, `${today} ${head(utterance)}`]);
  return reply;
}

// ── K1~K6·K10·K11: 세 날짜 × 1:1·방 ─────────────────────────────────────────────────────────────────────────────────
for (const today of ["2026-12-07", "2026-12-01", "2027-01-02"]) {
  const yesterday = ymd(today, -1);
  // 1:1·방과 갈래(K1·K2·K3·K4·K5/K6·K10·K11)마다 픽스처를 새로 연다. 픽스처는 표를 읽을 때마다 그 표 전체를 복사하므로 한 픽스처에 말이 쌓이면 검사 시간이
  // 말 수의 제곱으로 늘었다(한 날짜 장면 약 120초 → 갈래마다 1~5초, 검사 전체 약 360초 → 100초). 말마다 새 사람·새 방이라 결과·검사 수·DB 호출 수는 같다.
  for (const where of ["1:1", "방"]) {
    await scene(async (fx) => {
      // K1 대출 이자
      for (const u of ["리볼빙 이자 30000원", "마통 이자 52000원", "주담대 이자 800000원", "카드론 이자 50000원", "현금서비스 이자 12000원", "학자금 이자 30000원", "전세 이자 400000원"]) {
        const reply = await expectAsk(fx, where, today, u, typeAsk(u), "K1 대출 이자");
        if (where === "1:1") check(() => eq(reply.quick.join(","), `지출로 기록→지출 ${u},수입으로 기록→수입 ${u}`, `K1 [1:1 ${today}] ‘${u}’ 단추 = 지출·수입으로 기록`), "K1 단추");
      }
      await expectSave(fx, where, today, "예금 이자 30000원", [`${today}|income|30000|이자배당`], "K1 대조");
      await expectSave(fx, where, today, "이자 30000원", [`${today}|income|30000|이자배당`], "K1 대조");
      await expectSave(fx, where, today, "적금 이자 12000원", [`${today}|income|12000|이자배당`], "K1 대조");
      await expectSave(fx, where, today, "대출 이자 300000원", [`${today}|expense|300000|대출/이자`], "K1 대조");
      await expectSave(fx, where, today, "전세대출 이자 400000원", [`${today}|expense|400000`], "K1 대조");
      await expectSave(fx, where, today, "수입 리볼빙 이자 30000원", [`${today}|income|30000`], "K1 단추 글");
      await expectSave(fx, where, today, "지출 리볼빙 이자 30000원", [`${today}|expense|30000`], "K1 단추 글");
      // Codex 처음 검토 K1: 대출 낱말과 ‘이자’ 사이의 기간 말, 맨 ‘대출’ + 기간 말.
      for (const u of ["마통 이번달 이자 30000원", "마통 이번 달 이자 30000원", "마통 지난달 이자 30000원", "리볼빙 월 이자 30000원", "카드론 한 달 치 이자 30000원", "카드론 3개월 치 이자 90000원",
        "마통 이번달의 이자 30000원", "대출 이번달 이자 300000원", "은행 대출 이번달 이자 300000원"]) await expectAsk(fx, where, today, u, typeAsk(u), "K1 대출 이자(기간 말)");
      await expectSave(fx, where, today, "예금 이번달 이자 30000원", [`${today}|income|30000|이자배당`], "K1 대조(기간 말)");
      await expectSave(fx, where, today, "이번달 이자 30000원", [`${today}|income|30000|이자배당`], "K1 대조(기간 말)");
      await expectSave(fx, where, today, "전세 보증금 이자 30000원", [`${today}|income|30000|이자배당`], "K1 대조(목록 밖 말)");
      await expectSave(fx, where, today, "대출 이번 달 이자 납부 300000원", [`${today}|expense|300000|대출/이자`], "K1 대조(지출로 읽힌 맨 대출)");
      // 대출 낱말은 수입으로 읽힌 그 기록의 글에서만 본다 — 다른 수입 기록이 함께 있어도 지출로 맞게 읽힌 대출 이자는 묻지 않는다.
      await expectSave(fx, where, today, "월급 3000000원 대출 이자 300000원", [`${today}|income|3000000|급여`, `${today}|expense|300000|대출/이자`], "K1 대조(다른 수입 기록)");
      await expectSave(fx, where, today, "예금 이자 30000원 대출 이자 300000원", [`${today}|income|30000|이자배당`, `${today}|expense|300000|대출/이자`], "K1 대조(다른 수입 기록)");
      await expectSave(fx, where, today, "월급 3000000원 마통 이자 납부 30000원", [`${today}|income|3000000`, `${today}|expense|30000`], "K1 대조(다른 수입 기록)");
      await expectAsk(fx, where, today, "월급 3000000원 대출 이번달 이자 300000원", TYPE_ASK_MANY, "K1 대출 이자(여러 건 중 하나)");
      // Codex 재검토 K-R1: 달 수를 센 기간 말(‘2달치’·‘두 달 치’·‘석 달 치’·‘2달분’·‘몇 달 치’)도 묻고, 대출 이자 말 뒤의 받은 말(받음·받았·들어옴)은 수입 그대로(바탕).
      for (const u of ["마통 2달치 이자 30000원", "마통 두 달 치 이자 30000원", "마통 2달 치 이자 30000원", "마통 석 달 치 이자 90000원", "카드론 두달치 이자 60000원", "마통 2달분 이자 30000원",
        "리볼빙 세 달치 이자 90000원", "마통 몇 달 치 이자 30000원", "대출 열두 달 치 이자 360000원"]) await expectAsk(fx, where, today, u, typeAsk(u), "K1 대출 이자(달 수 기간 말)");
      for (const u of ["대출 이자 받음 30000원", "대출 이자 받았어 30000원", "대출 이자 들어옴 30000원", "대출 이자 30000원 받음"]) {
        await expectSave(fx, where, today, u, [`${today}|income|30000|이자배당`], "K1 대조(대출 이자 뒤 받은 말 — 바탕처럼 수입)");
      }
      await expectAsk(fx, where, today, "월급 받아서 마통 이자 30000원", typeAsk("월급 받아서 마통 이자 30000원"), "K1 대출 이자(받은 말이 대출 이자 앞)");
    }, { today });
    await scene(async (fx) => {
      // K2 띄어 쓴 외화
      for (const u of ["쌀국수 50000 동", "100 페소", "기념품 100 페소", "호텔 100 불", "호텔 100 링깃", "인형 5000 루피", "50000 동 사용"]) await expectAsk(fx, where, today, u, FX_READ.includes(u) ? NO_RATE : CURRENCY, "K2 외화");
      for (const [u, amount] of [["101동 관리비 50000원", 50000], ["101동 관리비 50000", 50000], ["100엔샵 3000원", 3000], ["3동 2호 택배 3000원", 3000], ["불고기 15000원", 15000], ["15000 불고기", 15000], ["택시 8000 동대문", 8000], ["커피 3000 동안 마심", 3000], ["1000 불량품", 1000], ["루피 인형 5000원", 5000]]) {
        await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K2 대조");
      }
      // 띄어 쓴 건물 번호 ‘동’ 도 외화로 묻지 않는다. ‘101 동 1203호 …’ 는 ‘N호’ 예외만으로, ‘101 동 관리비 50000원’ 은 다른 금액의 원·천·만 예외만으로
      // 갈리는 말이다(붙여 쓴 ‘101동’ 은 수에 붙은 ‘동’ 규칙이 먼저 받는다). 띄어 쓴 ‘101’ 이 따로 101원 기록이 되던 해석기의 예전 동작은 이 판 또는 뒤 판에서
      // 건물 번호 되묻기가 받는다(저장 0 — 붙여 보내 달라는 답, validate-v229165-kakao-fixes). 여기서는 외화로 묻지 않는 것과 그 되묻기를 본다.
      for (const [u, number] of [["101 동 1203호 관리비 187000", "101"], ["101 동 관리비 50000원", "101"], ["102 동 택배비 3000원", "102"]]) {
        const reply = await once(fx, where, today, u);
        check(() => ok(![CURRENCY, NO_RATE].includes(plain(where, reply.first)) && plain(where, reply.first).startsWith(`건물 번호로 보이는 ‘${number} 동’을 금액으로 읽어서 저장하지 않았어요.`) && reply.added.length === 0,
          `K2 대조 [${where} ${today}] ‘${u}’ 외화로 묻지 않고 건물 번호 되묻기(저장 0) (${head(reply.first)} · ${rows(reply)})`), "K2 대조");
      }
      // Codex 처음 검토 K2: 5자리·쉼표 수나 붙여 쓴 큰 수의 ‘동’, 다른 금액에 원이 붙은 말의 띄어 쓴 ‘동’, 통화 낱말 뒤 ‘짜리’ 활용.
      // ‘팁 5000 동 커피 4500원’ = 단위 없는 네 자리 수의 띄어 쓴 ‘동’(주소 말 없음) + 다른 원 금액 — 띄어 쓴 것만으로 묻는다(변이 시험에서 빠졌던 꼴).
      for (const u of ["쌀국수 50000 동 커피 3000원", "쌀국수 50,000 동 커피 3000원", "쌀국수 50000동 커피 3000원", "반미 3000 동 커피 3000원", "커피 3000원 50만 동", "영화 100 불짜리였어", "영화 100 불짜리야", "호텔 100 불짜리", "팁 5000 동 커피 4500원"]) {
        await expectAsk(fx, where, today, u, CURRENCY, "K2 외화(동·짜리)");
      }
      for (const [u, amount] of [["101동 앞 편의점 3000원", 3000], ["역삼1동 주민센터 1000원", 1000]]) await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K2 대조(주소 꼴)");
      // Codex 재검토 K-R2: 수 + ‘불짜리·페소짜리·링깃어치’ 는 뒤 끝말과 관계없이 외화(‘동짜리’ 는 건물 수일 수 있어 예전 끝말 목록 그대로).
      for (const u of ["영화 100 불짜리네요", "영화 100 불짜리였는데요", "영화 100 불짜리던데", "호텔 100 불짜리고", "인형 100 페소짜리네요", "100 링깃어치 기념품"]) await expectAsk(fx, where, today, u, CURRENCY, "K2 외화(짜리 + 끝말)");
      for (const [u, amount] of [["3동짜리 아파트 관리비 50000원", 50000], ["불닭볶음면 1500원", 1500]]) await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K2 대조(동짜리·불 낱말)");
    }, { today });
    await scene(async (fx) => {
      // K3 결제수단 말·서술어가 앞에 온 맺는 꼴
      for (const [u, said] of [["점심 9000원 카드로 결제 안 했어", "결제 안 했어"], ["점심 9000원 현금으로 결제 안 했어", "결제 안 했어"], ["점심 9000원 카드 결제 안 함", "결제 안 함"], ["점심 9000원 국민카드로 아직 결제 안 했어", "결제 안 했어"], ["점심 9000원 아직 카카오페이로 결제 안 했어", "결제 안 했어"],
        ["안 샀어 커피 4500원", "안 샀어"], ["결제 안 했어 점심 9000원", "결제 안 했어"], ["아직 안 샀어 커피 4500원", "안 샀어"], ["안 샀어 4500원", "안 샀어"], ["안 샀어 커피 4500원 대신 차 3000원 삼", "안 샀어"]]) {
        await expectAsk(fx, where, today, u, notDone(said), "K3 하지 않은 돈");
      }
      await expectAsk(fx, where, today, "커피 4500원 안 샀어", notDone("안 샀어"), "K3 대조(예전부터 되묻기)");
      await expectSave(fx, where, today, "결제 안 하고 현금으로 4500원 냄", [`${today}|expense|4500`], "K3 대조(이음 꼴 새 거래)");
      await expectSave(fx, where, today, "점심 9000원 결제 안 하고 현금으로 냄", [`${today}|expense|9000`], "K3 대조(같은 돈을 이어 말함)");
      await expectSave(fx, where, today, "점심 9000원 카드로 결제했어", [`${today}|expense|9000`], "K3 대조(결제함)");
      // Codex 처음 검토 K3: 결제수단 말 뒤 보조사(는·도·만), 문장 앞의 ‘(결제수단 말) 결제 안 했어’ + 품목·금액.
      for (const u of ["점심 9000원 카드로는 결제 안 했어", "카드로 결제 안 했어 점심 9000원", "점심 9000원 현금으로도 결제 안 했어", "점심 9000원 카드로만 결제 안 했어", "카드로 결제 안 했어 대신 현금으로 9000원 냄",
        "카드는 결제 안 했어 점심 9000원", "현금으로 결제 안 했어 커피 4500원"]) await expectAsk(fx, where, today, u, notDone("결제 안 했어"), "K3 하지 않은 돈(보조사·문장 앞)");
      await expectSave(fx, where, today, "점심 9000원 카드로는 결제했어", [`${today}|expense|9000`], "K3 대조(보조사 + 결제함)");
      await expectSave(fx, where, today, "카드로 결제했어 점심 9000원", [`${today}|expense|9000`], "K3 대조(문장 앞 결제함)");
      await expectSave(fx, where, today, "카드로 결제 안 하고 현금으로 4500원 냄", [`${today}|expense|4500`], "K3 대조(문장 앞 이음 꼴)");
      // Codex 재검토 K-R3: 문장 앞 ‘결제 안 했어’ 뒤 품목 칸은 글자에 붙은 숫자(상호 ‘GS25’·‘이마트24’·‘CU2’)도 받는다.
      for (const u of ["카드로 결제 안 했어 GS25 9000원", "카드로 결제 안 했어 이마트24 9000원", "결제 안 했어 GS25 9000원", "카드로 결제 안 했어 CU2 9000원", "결제 안 했어 GS25 편의점 9000원"]) {
        await expectAsk(fx, where, today, u, notDone("결제 안 했어"), "K3 하지 않은 돈(상호 숫자)");
      }
      for (const u of ["카드로 결제했어 GS25 9000원", "GS25 9000원 카드로 결제했어", "GS25 9000원"]) await expectSave(fx, where, today, u, [`${today}|expense|9000`], "K3 대조(상호 숫자 + 결제함)");
      await expectSave(fx, where, today, "카드로 결제 안 하고 현금으로 GS25 4500원 냄", [`${today}|expense|4500`], "K3 대조(상호 숫자 + 이음 꼴)");
      // 낱말 머리의 숫자(‘2인’·‘3개’)는 품목 칸으로 받지 않는다 — 운영처럼 저장(재검토 고침은 글자에 붙은 상호 숫자만 넓혔다).
      for (const u of ["결제 안 했어 2인 세트 9000원", "카드로 결제 안 했어 3개 9000원"]) await expectSave(fx, where, today, u, [`${today}|expense|9000`], "K3 대조(낱말 머리 숫자 — 운영 그대로)");
    }, { today });
    await scene(async (fx) => {
      // K4 남이 사 준 것
      for (const u of ["친구가 밥 12000원 사줌", "친구가 밥 사줌 12000원", "엄마가 옷 50000원 사주심", "선배가 커피 4500원 쏨", "선배가 커피 4500원 쐈어요", "친구한테 밥 12000원 얻어먹음", "친구한테 밥 12000원 얻어먹었어", "팀장님께 점심 15000원 대접받음"]) {
        await expectAsk(fx, where, today, u, PAID_BY_OTHER, "K4 남이 낸 돈");
      }
      for (const [u, amount] of [["내가 친구 밥 사줌 12000원", 12000], ["친구 밥 12000원 사줌", 12000], ["친구한테 밥 12000원 사줌", 12000], ["친구가 사줘서 커피 4500원 냈어", 4500], ["친구가 사줬는데 커피 4500원 냈어", 4500],
        ["엄마가 준 돈으로 옷 50000원 삼", 50000], ["지출 친구가 밥 12000원 사줌", 12000], ["친구한테 얻어먹었던 거 갚으려고 밥 30000원 삼", 30000]]) {
        await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K4 대조");
      }
      await expectSave(fx, where, today, "수입 팀장님께 점심 15000원 대접받음", [`${today}|income|15000`], "K4 대조(구분을 붙인 말)");
      // Codex 처음 검토 K4: 사 준 말 앞의 가장 가까운 사람 주어가 남이면 묻는다(글 어디의 ‘내가’ 로 빠지지 않음). 얻어먹은 말은 내가 주어여도 남이 낸 돈.
      for (const u of ["내가 좋아하는 커피 4500원 친구가 사줌", "내가 고른 옷 50000원 엄마가 사주심", "나는 친구가 사줌 12000원", "내가 친구한테 밥 12000원 얻어먹음", "제가 팀장님께 점심 15000원 대접받음"]) {
        await expectAsk(fx, where, today, u, PAID_BY_OTHER, "K4 남이 낸 돈(가장 가까운 주어)");
      }
      for (const [u, amount] of [["친구가 좋아하는 커피 4500원 내가 사줌", 4500], ["내가 커피 4500원 친구 사줌", 4500], ["친구한테 얻어먹었으니 내가 밥 12000원 삼", 12000], ["친구가 추천한 커피 4500원 내가 사줌", 4500]]) {
        await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K4 대조(가장 가까운 주어가 나)");
      }
      // Codex 재검토 K-R4: 꾸미는 꼴 동사(닫힌 목록 — 고른·좋아하는·원하는·주문한·추천한·마시던·먹고 싶다던 …)가 바로 뒤에 오는 주어와, 앞 절을 맺는 말(…서·…는데)로 다음
      // 주어와 갈린 주어는 사 준 사람이 아니다. 남은 주어: 나뿐 = 저장, 남 하나 = 묻기, 나와 남(‘나는 친구가 사줌’·목록 밖 꾸밈 ‘고를’) = 묻기, 남은 주어 없이 뺀 주어에 남 = 묻기.
      for (const u of ["친구가 내가 좋아하는 커피 4500원 사줌", "친구가 고른 옷 50000원 사줌", "친구가 추천한 커피 4500원 사줌", "동생이 원하는 신발 80000원 사줌", "아빠가 주문한 치킨 20000원 사줌",
        "친구가 마시던 커피 4500원 사줌", "동생이 먹고 싶다던 피자 25000원 사줌", "내가 늦어서 친구가 밥 12000원 사줌", "친구가 내가 먹을 밥 12000원 사줌", "친구가 와서 밥 30000원 사줌",
        "친구가 내가 골라 둔 옷 50000원 사줌", "친구가 내가 입을 옷 50000원 사줌", "동생이 필요한 책 15000원 사줌", "친구가 내가 고를 옷 50000원 사줌",
        "친구가 내가 사 달라던 책 15000원 사줌", "친구가 내가 부탁한 책 15000원 사줌",
        // 장소 말(…에서)은 앞 절을 맺는 말이 아니다 — 두 주어가 남아 묻는다(바탕은 내 지출로 저장했다: 엄마·친구가 산 것).
        "엄마가 시장에서 내가 먹을 과일 20000원 사줌", "엄마가 마트에서 내가 고른 옷 50000원 사줌", "친구가 집에서 내가 좋아하는 빵 5000원 사줌", "내가 회사에서 친구가 밥 12000원 사줌",
        "친구가 카페에서 내가 고를 커피 4500원 사줌"]) {
        await expectAsk(fx, where, today, u, PAID_BY_OTHER, "K4 남이 낸 돈(꾸미는 말 안의 주어)");
      }
      for (const [u, amount] of [["내가 엄마가 고른 옷 50000원 사줌", 50000], ["내가 동생이 원하는 신발 80000원 사줌", 80000], ["내가 아빠가 주문한 치킨 20000원 사줌", 20000],
        ["내가 동생이 먹고 싶다던 피자 25000원 사줌", 25000], ["엄마가 고르신 옷 50000원 내가 사줌", 50000], ["친구가 늦어서 내가 밥 12000원 사줌", 12000], ["친구가 와서 내가 밥 30000원 사줌", 30000],
        ["친구가 보내 준 쿠폰으로 내가 커피 4500원 사줌", 4500], ["내가 고른 옷 50000원 사줌", 50000],
        // 선물 말에 흔한 쓰는 동사의 꾸밈 꼴(…을·…는·…던·높임)·‘필요한’·‘부탁한’·‘사 달라던’·‘골라·찜해 둔’ 도 닫힌 목록에 있다(바탕처럼 저장).
        ["내가 동생이 입을 옷 50000원 사줌", 50000], ["내가 엄마가 골라 둔 옷 50000원 사줌", 50000], ["내가 동생이 찜해 둔 신발 80000원 사줌", 80000],
        ["내가 동생이 먹을 간식 5000원 사줌", 5000], ["내가 아들이 필요한 책 15000원 사줌", 15000], ["내가 엄마가 쓰시는 화장품 30000원 사줌", 30000],
        ["엄마가 쓰던 거 내가 30000원 사줌", 30000], ["내가 친구가 보고 싶다던 영화 15000원 사줌", 15000], ["내가 동생이 타는 자전거 200000원 사줌", 200000],
        ["내가 친구가 부탁한 책 15000원 사줌", 15000], ["내가 동생이 사 달라던 신발 80000원 사줌", 80000], ["내가 조카가 사달라고 한 장난감 30000원 사줌", 30000],
        ["동생이 사 달라고 해서 내가 신발 80000원 사줌", 80000]]) {
        await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K4 대조(꾸미는 말·앞 절의 주어 — 바탕처럼 저장)");
      }
    }, { today });
    await scene(async (fx) => {
      // K5 결제금액·K6 적립
      for (const u of ["교촌치킨 30000원 할인 3000원 결제금액 27000원", "할인 3000원 결제금액 27000원", "올리브영 25000원 적립 300원", "올리브영 25000원 300원 적립"]) {
        await expectAsk(fx, where, today, u, DISCOUNT, u.includes("적립") ? "K6 적립" : "K5 결제금액");
      }
      await expectSave(fx, where, today, "결제금액 27000원", [`${today}|expense|27000`], "K5 대조");
      await expectSave(fx, where, today, "상품권 50000원 결제", [`${today}|expense|50000`], "K5 대조(상품권 결제)");
      await expectSave(fx, where, today, "기프티콘 5000원 결제", [`${today}|expense|5000`], "K5 대조(기프티콘 결제)");
      await expectSave(fx, where, today, "적금 적립 300000원", [`${today}|expense|300000`], "K6 대조");
      await expectSave(fx, where, today, "펀드 적립 100000원", [`${today}|expense|100000`], "K6 대조");
      await expectSave(fx, where, today, "적립식 펀드 100000원", [`${today}|expense|100000`], "K6 대조");
      // Codex 처음 검토 K5: 할인 낱말 뒤 ‘금액·액’ 과 받은·된·사용·적용·차감(금액 둘 이상일 때만).
      for (const u of ["할인금액 3000원 결제금액 27000원", "할인액 3000원 결제금액 27000원", "할인 금액 3000원 결제금액 27000원", "쿠폰 금액 3000원 결제금액 27000원", "적립액 300원 결제금액 27000원",
        "할인받은 금액 3000원 결제금액 27000원", "할인 받은 금액 3000원 결제금액 27000원", "쿠폰 사용 3000원 결제금액 27000원", "포인트 사용액 3000원 결제금액 27000원"]) await expectAsk(fx, where, today, u, DISCOUNT, "K5 결제금액(할인금액·사용)");
      await expectSave(fx, where, today, "할인된 금액 27000원", [`${today}|expense|27000`], "K5 대조(금액 하나)");
      await expectSave(fx, where, today, "할인 금액으로 27000원 결제", [`${today}|expense|27000`], "K5 대조(금액 하나)");
      await expectSave(fx, where, today, "쿠폰 사용해서 커피 4500원 택시 8000원", [`${today}|expense|4500`, `${today}|expense|8000`], "K5 대조(낱말 뒤 금액 없음)");
      // Codex 재검토 K-R5: ‘할인된 금액·할인된 가격·할인가’ 는 낸 값이라 할인 표지가 아니다(바탕처럼 저장). 대신 원래 값 표지(원래·정가·정상가 …) 바로 뒤의 금액은 다른 금액
      // (원·천·만이 붙었거나 1000 이상)이 함께 있으면 할인 전 가격 되묻기(이미 있는 글).
      for (const u of ["할인된 금액 27000원 배송비 3000원", "할인된 가격 27000원 배송비 3000원", "할인가 27000원 배송비 3000원"]) {
        await expectSave(fx, where, today, u, [`${today}|expense|27000`, `${today}|expense|3000`], "K5 대조(할인된 금액·가격 = 낸 값)");
      }
      for (const [u, raw] of [["할인된 가격 27000원 원래 30000원", "30000원"], ["할인가 27000원 정가 30000원", "30000원"], ["원래 30000원인데 27000원에 샀어", "30000원"], ["택시비 원래 8000원 나오는데 오늘 12000원 나옴", "8000원"]]) {
        await expectAsk(fx, where, today, u, LIST_PRICE(raw), "K5 할인 전 가격(원래 값 표지 + 다른 금액)");
      }
      for (const u of ["3000원 할인된 금액 27000원", "할인받은 금액 3000원 결제금액 27000원"]) await expectAsk(fx, where, today, u, DISCOUNT, "K5 결제금액(할인액 — 그대로 되묻기)");
      await expectSave(fx, where, today, "원래 가던 카페 4500원 택시 8000원", [`${today}|expense|4500`, `${today}|expense|8000`], "K5 대조(원래 뒤 금액이 아님)");
      await expectSave(fx, where, today, "정가 30000원 옷 샀어", [`${today}|expense|30000`], "K5 대조(원래 값 표지 + 금액 하나)");
      for (const u of ["정가 30000원 옷 2벌 샀어", "원래 30000원 3개 샀어"]) await expectSave(fx, where, today, u, [`${today}|expense|30000`], "K5 대조(원래 값 표지 + 돈이 아닌 수)");
      // 다른 금액이 돈답지 않으면(단위 없이 1000 미만) 원래 값 표지 뒤 금액을 할인 전 가격으로 보지 않는다 — 운영처럼 두 건.
      await expectSave(fx, where, today, "정가 12000원 피자 콜라 500", [`${today}|expense|12000`, `${today}|expense|500`], "K5 대조(원래 값 표지 + 돈답지 않은 다른 금액)");
      // 할인된 금액과 결제금액이 함께 든 말(재검토 고침 뒤 판정): 할인된 값 표지(할인된 금액·할인된 가격·할인 가격·할인가) 금액과 낸 돈 표지(결제금액·결제액·실결제·최종 결제 …)가
      // 바로 앞(빈칸 하나까지)에 붙은 다른 금액이 둘 다 기록으로 읽히면 할인 되묻기 — 같은 금액이어도 두 건(54,000원)은 같은 돈을 두 번 센다(운영은 모두 두세 건 저장).
      for (const u of ["할인된 금액 3000원 결제금액 27000원", "할인가 27000원 결제금액 27000원", "할인된 가격 25000원 최종 결제 25000원", "할인된 가격 27000원 실결제 27000원",
        "할인된 금액 3000원 결제액 27000원", "할인된 금액 3000원 결제 금액 27000원", "할인된금액 3000원 결제금액27000원", "할인된 가격 2만7천원 결제금액 2만7천원",
        "할인된 금액 27,000원 결제금액 27,000원", "할인된 금액 3000원\n결제금액 27000원", "할인된 금액 27000원 배송비 3000원 결제금액 30000원", "할인가 27000원 총결제금액 27000원",
        "할인가 27000원 실제 결제 27000원", "할인가 27000원 결제된 금액 27000원", "할인 가격 27000원 결제금액 27000원", "할인가 25000원 배송비 3000원 최종 결제 28000원"]) await expectAsk(fx, where, today, u, DISCOUNT, "K5 결제금액(할인된 값 + 낸 돈 표지)");
      // 금액이 하나이거나 낸 돈 표지가 없거나 해석기가 낸 돈 표지 금액을 총액으로 뺀 꼴(‘총 결제 27000원’ 한 건)은 운영처럼 저장한다.
      await expectSave(fx, where, today, "할인가 27000원 총 결제 27000원", [`${today}|expense|27000`], "K5 대조(낸 돈 표지 금액을 해석기가 총액으로 뺌)");
      await expectSave(fx, where, today, "할인가 27000원 배송비 3000원 총 결제 30000원", [`${today}|expense|27000`, `${today}|expense|3000`], "K5 대조(낸 돈 표지 금액을 해석기가 총액으로 뺌 — 다른 금액)");
      await expectSave(fx, where, today, "할인된 금액으로 결제 27000원", [`${today}|expense|27000`], "K5 대조(금액 하나)");
      await expectSave(fx, where, today, "할인가 3000원 커피 택시 8000원 총 11000원", [`${today}|expense|3000`, `${today}|expense|8000`], "K5 대조(낸 돈 표지 없음 — 총액은 해석기가 뺌)");
      // 닫힌 목록·붙은 꼴만 본다 — 표지가 금액에 붙지 않은 꼴(‘결제금액은’·‘결제금액:’)·목록 밖 표지(‘세일가’·‘카드 결제’·앞에 글자가 붙은 ‘미결제금액’)는 이 되묻기로
      // 보내지 않는다(저장 결과는 여기서 고정하지 않는다 — 운영처럼 두 건이다).
      for (const u of ["할인된 금액 27000원 결제금액은 27000원", "할인된 금액: 27000원 결제금액: 27000원", "세일가 27000원 결제금액 27000원", "할인된 금액 27000원 카드 결제 27000원", "할인가 27000원 미결제금액 27000원"]) {
        const reply = await once(fx, where, today, u);
        check(() => ok(plain(where, reply.first) !== DISCOUNT, `K5 대조(표지 목록·붙은 꼴 밖) [${where} ${today}] ‘${head(u)}’ 할인 되묻기 아님 (${head(reply.first)})`), "K5 대조(표지 목록·붙은 꼴 밖)");
      }
      // Codex 처음 검토 K6: 모으는 돈의 ‘적립’ 예외는 그 적립 구절 안에서만(은행 이름의 ‘저축’ 은 빼지 않는다).
      for (const u of ["저축은행 카드 승인 30000원 적립 300원", "새마을금고 저축 카드 30000원 적립 300원"]) await expectAsk(fx, where, today, u, DISCOUNT, "K6 적립(구절 밖 저축)");
      await expectSave(fx, where, today, "적금 30만원 적립 펀드 10만원 적립", [`${today}|expense|300000`, `${today}|expense|100000`], "K6 대조(구절 안)");
      for (const [u, amount] of [["청약에 10만원씩 적립", 100000], ["연금저축 적립 300000원", 300000], ["적금 300000원을 적립", 300000]]) await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K6 대조(구절 안)");
      // Codex 재검토 K-R6: 모으는 돈 낱말 바로 뒤 ‘자동 적립’ 도 모으는 돈(바탕처럼 저장). 모으는 돈 낱말이 없는 ‘자동 적립’ 은 그대로 할인 쪽.
      await expectSave(fx, where, today, "적금 자동 적립 300000원 펀드 자동 적립 100000원", [`${today}|expense|300000`, `${today}|expense|100000`], "K6 대조(자동 적립)");
      await expectSave(fx, where, today, "청약 자동 적립 100000원 연금 자동 적립 200000원", [`${today}|expense|100000`, `${today}|expense|200000`], "K6 대조(자동 적립)");
      await expectSave(fx, where, today, "예금 자동 적립 100000원", [`${today}|expense|100000`], "K6 대조(자동 적립)");
      await expectSave(fx, where, today, "예금 자동 적립 100000원 적금 자동 적립 300000원", [`${today}|expense|100000`, `${today}|expense|300000`], "K6 대조(예금 자동 적립)");
      await expectAsk(fx, where, today, "커피 4500원 자동 적립 300원", DISCOUNT, "K6 적립(모으는 돈 낱말 없는 자동 적립)");
    }, { today });
    await scene(async (fx) => {
      // K10 나눠 낸 돈
      for (const u of ["치킨 24000원 반띵", "치킨 24000원 더치페이", "택시 12000원 엔빵", "회식 n빵 23000"]) await expectAsk(fx, where, today, u, SPLIT, "K10 나눠 낸 돈");
      for (const [u, amount] of [["반반치킨 24000원", 24000], ["치킨 반반 24000원", 24000], ["치킨 24000원 반반", 24000], ["택시 엔빵 내 몫 6000원", 6000], ["친구랑 반띵해서 15000 냈어", 15000]]) await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K10 대조");
      // Codex 처음 검토 K10: 나눈 말 + 금액 바로 앞의 낸 사람이 남이면 ‘냈어’ 를 내 몫 표시로 보지 않는다.
      for (const u of ["친구랑 반띵 친구가 24000원 냈어", "친구랑 반띵 친구가 24000원 결제함", "반띵 엄마가 24000원 냈어", "더치페이 엄마가 30000원 결제함", "반띵 친구가 먼저 24000원 냈어"]) await expectAsk(fx, where, today, u, SPLIT, "K10 나눠 낸 돈(낸 사람이 남)");
      await expectSave(fx, where, today, "엄마가 준 돈으로 친구랑 반띵해서 15000 냈어", [`${today}|expense|15000`], "K10 대조(남이 금액 바로 앞이 아님)");
      // Codex 재검토 K-R8: 남 주어와 금액 사이에 결제수단 말 하나(카드로·현금으로·계좌로·○○페이로·○○카드로)가 있어도 낸 사람은 그 남.
      for (const u of ["반띵 친구가 카드로 24000원 냈어", "반띵 친구가 현금으로 24000원 냈어", "더치페이 엄마가 카카오페이로 30000원 결제함", "반띵 친구가 국민카드로 24000원 결제함",
        "반띵 친구가 계좌로 24000원 보냄", "반띵 친구가 체크카드로 24000원 냈어", "반띵 친구가 우리카드로 먼저 24000원 냈어"]) await expectAsk(fx, where, today, u, SPLIT, "K10 나눠 낸 돈(낸 사람 + 결제수단 말)");
      for (const u of ["반띵 내가 카드로 24000원 냈어", "반띵 내가 24000원 냈어"]) await expectSave(fx, where, today, u, [`${today}|expense|24000`], "K10 대조(내가 냄)");
      await expectSave(fx, where, today, "더치페이 내가 현금으로 30000원 결제함", [`${today}|expense|30000`], "K10 대조(내가 냄)");
    }, { today });
    await scene(async (fx) => {
      // K11 여러 줄 날짜(날짜 말이 어제·오늘인 꼴은 날마다)
      for (const u of ["어제 커피 4500\n오늘 점심 9000\n택시 8000", "어제 커피 4500원\n오늘 점심 9000원\n택시 8000원", "오늘 점심 9000\n어제 택시 8000\n커피 4500", "어제 커피 4500\n오늘 점심 9000 택시 8000"]) {
        await expectAsk(fx, where, today, u, MULTI_DATE, "K11 여러 줄 날짜");
      }
      await expectSave(fx, where, today, "어제\n커피 4500\n오늘\n택시 8000", [`${yesterday}|expense|4500`, `${today}|expense|8000`], "K11 대조(날짜만 쓴 줄)");
      await expectSave(fx, where, today, "어제 커피 4500\n택시 8000", [`${yesterday}|expense|4500`, `${yesterday}|expense|8000`], "K11 대조(머리 날짜 하나)");
      await expectSave(fx, where, today, "오늘 점심 9000\n커피 4500", [`${today}|expense|9000`, `${today}|expense|4500`], "K11 대조(머리 날짜 하나)");
      await expectSave(fx, where, today, "커피 4500\n택시 8000", [`${today}|expense|4500`, `${today}|expense|8000`], "K11 대조(날짜 없음)");
      // Codex 처음 검토 K11: 첫 줄에 날짜가 없어도 줄마다 본다(놓침), 바로 위에서 마지막으로 말한 날짜 = 해석기가 붙일 날짜면 그대로(지나침).
      for (const u of ["커피 4500\n어제 점심 9000\n택시 8000", "커피 4500원\n어제 점심 9000원\n택시 8000원"]) await expectAsk(fx, where, today, u, MULTI_DATE, "K11 여러 줄 날짜(첫 줄 날짜 없음)");
      await expectSave(fx, where, today, "어제 커피 4500\n오늘 점심 9000\n어제 물 3000\n택시 8000", [`${yesterday}|expense|4500`, `${today}|expense|9000`, `${yesterday}|expense|3000`, `${yesterday}|expense|8000`], "K11 대조(다시 머리 날짜)");
      await expectSave(fx, where, today, "커피 4500\n어제\n택시 8000", [`${today}|expense|4500`, `${yesterday}|expense|8000`], "K11 대조(날짜만 쓴 줄)");
      await expectSave(fx, where, today, "커피 4500\n어제, 점심 9000\n택시 8000", [`${today}|expense|4500`, `${yesterday}|expense|9000`, `${yesterday}|expense|8000`], "K11 대조(줄 앞 날짜만 쓴 조각)");
      // 줄 앞 날짜만 쓴 조각의 날짜는 조각만 읽는다 — 줄 전체로 읽으면 ‘어제,’ 가 오늘이 되어 아래 두 말을 놓쳤다(해석기는 간식에 어제를 붙인다).
      for (const u of ["어제, 커피 4500\n오늘 택시 8000\n간식 3000", "어제,커피 4500\n오늘 택시 8000\n간식 3000", "어제, 커피 4500, 오늘 택시 8000\n간식 3000"]) {
        await expectAsk(fx, where, today, u, MULTI_DATE, "K11 여러 줄 날짜(줄 앞 날짜만 쓴 조각)");
      }
      await expectSave(fx, where, today, "커피 4500\n어제, 점심 9000 택시 8000", [`${today}|expense|4500`, `${yesterday}|expense|9000`, `${yesterday}|expense|8000`], "K11 대조(줄 앞 날짜만 쓴 조각 — 금액 둘)");
      await expectSave(fx, where, today, "오늘 점심 9000\n어제 커피 4500", [`${today}|expense|9000`, `${yesterday}|expense|4500`], "K11 대조(줄마다 날짜)");
      await expectSave(fx, where, today, "커피 4500\n택시 8000\n어제 점심 9000", [`${today}|expense|4500`, `${today}|expense|8000`, `${yesterday}|expense|9000`], "K11 대조(마지막 줄 날짜)");
      await expectSave(fx, where, today, "커피 4500\n어제 점심 9000", [`${today}|expense|4500`, `${yesterday}|expense|9000`], "K11 대조(마지막 줄 날짜)");
      // 되풀이 말(‘매주 금요일’)의 요일은 그날 하루가 아니다 — 말한 날짜로 치지 않는다(V22.9.141 K-2 와 같은 규칙, 예전처럼 오늘로 저장).
      await expectSave(fx, where, today, "매주 금요일 모임\n회비 30000\n간식 5000", [`${today}|expense|30000`, `${today}|expense|5000`], "K11 대조(되풀이 말)");
      await expectSave(fx, where, today, "커피 4500\n매주 금요일 모임\n회비 30000", [`${today}|expense|4500`, `${today}|expense|30000`], "K11 대조(되풀이 말)");
      // 금액 없는 줄의 날(해석기의 날짜 말이 아닌 ‘매달 5일’)도 되풀이 말이면 말한 날짜가 아니다.
      await expectSave(fx, where, today, "커피 4500\n매달 5일 모임\n회비 30000", [`${today}|expense|4500`, `${today}|expense|30000`], "K11 대조(되풀이 말 — 금액 없는 줄)");
      // Codex 재검토 K-R9: 거래 조각마다 제 날짜가 있는지 본다 — 날짜를 물려받는 조각만 바로 앞에서 말한 날짜와 견준다(a). 되풀이 말(매달·매주·…마다)이 꾸미는 날짜 말만 말한
      // 날짜에서 빼고, 같은 줄의 다른 날짜 말(‘오늘’)은 말한 날짜다(b).
      for (const u of ["어제 커피 4500\n오늘 매달 내는 관리비 50000원\n택시 3000", "어제 커피 4500\n오늘 매주 가는 헬스 30000원\n택시 3000", "어제 커피 4500\n매달 내는 관리비 오늘 50000원\n택시 3000",
        "어제 커피 4500\n오늘은 매일 마시는 커피 4500\n택시 3000", "어제 커피 4500\n오늘 매달 5일 관리비 50000원\n택시 3000", "어제 커피 4500\n오늘 매주 금요일 모임 회비 30000\n간식 5000",
        "커피 4500\n어제 매일 가던 카페 4500\n택시 8000", "커피 4500\n금요일마다 가는 모임 어제 회비 30000\n간식 5000"]) await expectAsk(fx, where, today, u, MULTI_DATE, "K11 여러 줄 날짜(되풀이 말 밖의 날짜 말)");
      for (const u of ["커피 4500\n어제 점심 9000 택시 8000", "커피 4500\n어제 점심 9000, 택시 8000", "커피 4500\n점심 9000 어제, 택시 8000", "커피 4500\n어제 점심 9000, 어제 택시 8000\n간식 3000",
        "어제 커피 4500, 오늘 택시 8000\n간식 3000", "어제 커피 4500; 오늘 택시 3000\n간식 2000", "오늘, 커피 4500, 어제, 택시 8000\n오늘 간식 3000\n물값 2000", "어제 커피 4500\n오늘 모임\n회비 30000",
        "1) 어제 커피 4500\n2) 택시 3000"]) await expectAsk(fx, where, today, u, MULTI_DATE, "K11 여러 줄 날짜(물려받는 조각의 날짜 ≠ 바로 앞에서 말한 날짜)");
      for (const u of ["커피 4500\n어제 점심 9000, 어제 택시 8000", "커피 4500\n어제 점심 9000 어제 택시 8000", "커피 4500\n어제 점심 9000; 어제 택시 8000", "커피 4500\n어제 점심 9000 / 어제 택시 8000",
        "커피 4500\n어제 점심 9000 택시 8000 어제", "커피 4500\n점심 9000, 택시 8000, 어제"]) {
        await expectSave(fx, where, today, u, [`${today}|expense|4500`, `${yesterday}|expense|9000`, `${yesterday}|expense|8000`], "K11 대조(조각마다 제 날짜 — 바탕처럼 저장)");
      }
      await expectSave(fx, where, today, "커피 4500\n어제 점심 9000, 오늘 택시 8000", [`${today}|expense|4500`, `${yesterday}|expense|9000`, `${today}|expense|8000`], "K11 대조(조각마다 제 날짜)");
      await expectSave(fx, where, today, "어제 커피 4500\n점심 9000, 오늘 택시 8000", [`${yesterday}|expense|4500`, `${yesterday}|expense|9000`, `${today}|expense|8000`], "K11 대조(조각마다 제 날짜)");
      for (const [u, amount] of [["어제 커피 4500\n매달 내는 관리비 50000원\n택시 3000", 50000], ["어제 커피 4500\n매일 가는 카페 4500\n택시 3000", 4500], ["어제 커피 4500\n매년 내는 자동차세 300000원\n택시 3000", 300000],
        ["어제 커피 4500\n주말마다 가는 등산 10000원\n택시 3000", 10000]]) {
        await expectSave(fx, where, today, u, [`${yesterday}|expense|4500`, `${yesterday}|expense|${amount}`, `${yesterday}|expense|3000`], "K11 대조(되풀이 말뿐 — 머리 날짜 그대로)");
      }
      await expectSave(fx, where, today, "오늘 매달 내는 관리비 50000원\n택시 3000", [`${today}|expense|50000`, `${today}|expense|3000`], "K11 대조(되풀이 말뿐 — 머리 날짜 그대로)");
      await expectSave(fx, where, today, "어제 커피 4500\n오늘\n택시 3000", [`${yesterday}|expense|4500`, `${today}|expense|3000`], "K11 대조(날짜만 쓴 줄)");
      await expectSave(fx, where, today, "1. 점심 9000\n2. 커피 4500\n3. 택시 3000", [`${today}|expense|9000`, `${today}|expense|4500`, `${today}|expense|3000`], "K11 대조(번호 목록)");
      await expectSave(fx, where, today, "1. 어제 커피 4500\n2. 오늘 택시 3000\n3. 간식 2000", [`${yesterday}|expense|4500`, `${today}|expense|3000`, `${today}|expense|2000`], "K11 대조(번호 목록 + 줄마다 날짜)");
    }, { today });
  }
}

// ── K5·K6 카드 문자, K11 날짜 꼴이 달력에 묶인 말(12/07 고정) ─────────────────────────────────────────────────────────
await scene(async (fx) => {
  const T = "2026-12-07";
  for (const where of ["1:1", "방"]) {
    await expectAsk(fx, where, T, "[Web발신]\nKB국민카드 승인 홍*동 30,000원 일시불 12/07 19:00 교촌치킨 할인 3,000원 결제금액 27,000원", DISCOUNT, "K5 결제금액(카드 문자)");
    await expectAsk(fx, where, T, "[Web발신]\n롯데카드(9876)승인 홍*동 30,000원 12/07 13:00 올리브영 적립 300원", DISCOUNT, "K6 적립(카드 문자)");
    await expectSave(fx, where, T, "[Web발신]\n신한카드(1234)승인 김*수 32,000원 일시불 12/07 12:30 동네치킨 포인트 320점 적립", [`${T}|expense|32000`], "K6 대조(포인트 320점 적립)");
    for (const u of ["5일 커피 4500\n6일 택시 8000", "어제 커피 4000\n3일 택시 8000", "어제 커피 4500\n12/5\n택시 8000"]) await expectAsk(fx, where, T, u, MULTI_DATE, "K11 여러 줄 날짜");
    await expectSave(fx, where, T, "11/3 커피 4500\n11/5 점심 9000", ["2026-11-03|expense|4500", "2026-11-05|expense|9000"], "K11 대조(줄마다 날짜)");
    await expectSave(fx, where, T, "3일\n커피 4500\n5일\n택시 8000", ["2026-12-03|expense|4500", "2026-12-05|expense|8000"], "K11 대조(날만 쓴 줄)");
    await expectSave(fx, where, T, "7일 커피 4500\n7일 택시 8000", ["2026-12-07|expense|4500", "2026-12-07|expense|8000"], "K11 대조(같은 날)");
    await expectSave(fx, where, T, "12월 5일 커피 4500\n택시 8000", ["2026-12-05|expense|4500", "2026-12-05|expense|8000"], "K11 대조(머리 날짜 하나)");
    await expectSave(fx, where, T, "어제 커피 4000\n3일 치 약 8000", ["2026-12-06|expense|4000", "2026-12-06|expense|8000"], "K11 대조(기간의 N일)");
    // 되풀이 말이 없는 요일 줄(12/07 = 월요일 — ‘금요일 모임’ 은 12/04)은 말한 날짜다 — 아래 줄은 해석기가 오늘을 붙이므로 묻는다(되풀이 말 대조는 위 세 날짜 묶음).
    await expectAsk(fx, where, T, "커피 4500\n금요일 모임\n회비 30000", MULTI_DATE, "K11 여러 줄 날짜(요일 줄)");
    // 금액 없는 줄의 맨 ‘N일’(해석기의 날짜 말이 아니라 날짜 말 갈래를 지나 금액 없는 줄 갈래로 온다)도 말한 날짜다 — 아래 줄은 해석기가 오늘을 붙이므로 묻는다.
    for (const u of ["커피 4500\n3일\n택시 8000", "커피 4500\n3일 모임\n회비 30000"]) await expectAsk(fx, where, T, u, MULTI_DATE, "K11 여러 줄 날짜(금액 없는 줄의 날)");
    // 줄 앞 날짜만 쓴 조각(지난주 금요일 = 12/04)은 그 줄의 뒤 조각과 다음 줄에 붙는다 — 금액이 둘이어도, 다음 줄이어도 그 날짜로 저장한다.
    await expectSave(fx, where, T, "커피 4500\n지난주 금요일, 점심 9000\n택시 8000", ["2026-12-07|expense|4500", "2026-12-04|expense|9000", "2026-12-04|expense|8000"], "K11 대조(줄 앞 날짜만 쓴 조각)");
    await expectSave(fx, where, T, "커피 4500\n지난주 금요일, 점심 9000 택시 8000", ["2026-12-07|expense|4500", "2026-12-04|expense|9000", "2026-12-04|expense|8000"], "K11 대조(줄 앞 날짜만 쓴 조각 — 금액 둘)");
    await expectSave(fx, where, T, "[Web발신]\n신한카드(1234)승인 김*수 32,000원 일시불 12/07 12:30 동네치킨\n[Web발신]\n신한카드(1234)승인 김*수 8,000원 일시불 12/06 09:10 GS25",
      ["2026-12-07|expense|32000", "2026-12-06|expense|8000"], "K11 대조(카드 문자 둘)");
    // Codex 처음 검토 K1(달 이름이 든 기간 말 — 날짜로 읽히지 않는 것은 12/07 에서 본다)·K11(첫 줄 날짜 없음 + 맨 ‘N일’ 줄).
    for (const u of ["마통 11월 이자 30000원", "주담대 12월분 이자 800000원", "대출 11월 이자 300000원"]) await expectAsk(fx, where, T, u, typeAsk(u), "K1 대출 이자(기간 말)");
    await expectSave(fx, where, T, "적금 11월 이자 12000원", [`${T}|income|12000|이자배당`], "K1 대조(기간 말)");
    await expectAsk(fx, where, T, "커피 4500\n3일 택시 8000\n물 1000", MULTI_DATE, "K11 여러 줄 날짜(첫 줄 날짜 없음)");
    // Codex 재검토 K-R9: 되풀이 말 안의 요일·날(‘매주 금요일’·‘금요일마다’·‘매달 5일’)은 말한 날짜가 아니다 — 해석기가 그 줄에 붙이는 날짜(12/04·12/05)는 바탕 그대로 두고 묻지 않는다.
    await expectSave(fx, where, T, "어제 커피 4500\n매주 금요일 모임 회비 30000\n간식 5000", ["2026-12-06|expense|4500", "2026-12-04|expense|30000", "2026-12-06|expense|5000"], "K11 대조(되풀이 말 안의 요일 — 바탕 그대로)");
    await expectSave(fx, where, T, "금요일마다 모임\n회비 30000\n간식 5000", ["2026-12-04|expense|30000", "2026-12-04|expense|5000"], "K11 대조(되풀이 말 머리 — 바탕 그대로)");
    await expectSave(fx, where, T, "매달 5일 관리비 50000\n택시 8000", ["2026-12-05|expense|50000", "2026-12-07|expense|8000"], "K11 대조(매달 N일 — 바탕 그대로)");
    await expectSave(fx, where, T, "3일\n커피 4500\n5일\n택시 8000\n간식 2000", ["2026-12-03|expense|4500", "2026-12-05|expense|8000", "2026-12-05|expense|2000"], "K11 대조(날만 쓴 줄)");
    await expectSave(fx, where, T, "25일 커피 4500\n택시 8000", ["2026-11-25|expense|4500", "2026-11-25|expense|8000"], "K11 대조(머리 날짜 하나)");
    await expectAsk(fx, where, T, "어제 커피 4500\n25일 택시 8000\n물 1000", MULTI_DATE, "K11 여러 줄 날짜(줄 앞 N일)");
    // 재검토 고침 자체 확인(변이 시험에서 살아남은 줄): 줄 안의 쌍반점·한 줄 번호 목록은 해석기처럼 나눈다(날짜가 어느 조각 것인지가 갈린다), ‘어제랑’·‘어제하고’ 는 날짜만 쓴
    // 조각이 아니다(해석기가 뒤 줄에 붙이지 않는다), 머리 날짜를 다시 쓴 줄(‘5일 2잔 9000’)은 머리 날짜다.
    await expectAsk(fx, where, T, "커피 4500 어제; 택시 8000\n오늘 간식 3000", MULTI_DATE, "K11 여러 줄 날짜(쌍반점 조각 끝의 날짜)");
    await expectSave(fx, where, T, "1. 어제 커피 4500 2. 오늘 점심 9000\n간식 3000", ["2026-12-06|expense|4500", "2026-12-07|expense|9000", "2026-12-07|expense|3000"], "K11 대조(한 줄 번호 목록)");
    for (const u of ["어제랑 오늘 커피 9000\n택시 8000", "어제하고 오늘 커피 9000\n택시 8000"]) {
      await expectSave(fx, where, T, u, ["2026-12-07|expense|9000", "2026-12-07|expense|8000"], "K11 대조(‘어제랑’ 은 날짜만 쓴 조각이 아님)");
    }
    await expectSave(fx, where, T, "5일 커피 4500\n어제 점심 9000\n5일 2잔 9000", ["2026-12-05|expense|4500", "2026-12-06|expense|9000", "2026-12-05|expense|9000"], "K11 대조(머리 날짜를 다시 쓴 줄)");
    await expectSave(fx, where, T, "25일 커피 4500\n어제 점심 9000\n25일 이용권 3000", ["2026-11-25|expense|4500", "2026-12-06|expense|9000", "2026-11-25|expense|3000"], "K11 대조(머리 날짜를 다시 쓴 줄)");
    // 재검토 고침 하네스에서 찾은 것(validate-v229131-record-safety R-4): 물건 이름 뒤에 띄어 쓴 분수 + 분량 낱말(‘치킨 1/2 마리’ — V22.9.131 의 분수 꼴)은 날짜를
    // 말한 것이 아니다. 조각으로 나눠도(‘…마리랑’·쉼표 뒤 조각 머리) 뒤 조각의 날짜를 묻지 않는다(바탕 그대로). 줄 머리의 ‘1/2 …’ 는 해석기가 날짜로 읽는 자리다.
    await expectSave(fx, where, T, "치킨 1/2 마리랑 콜라 12000원\n올해 1/2 택시 5000원", ["2026-12-07|expense|12000", "2026-01-02|expense|5000"], "K11 대조(분수 꼴은 날짜가 아님)"); // V22.9.185 N8: 해를 적지 않은 ‘1/2 택시’ 는 12월에 내년인지 묻는다
    for (const u of ["치킨 1/2 마리랑 콜라 12000원\n택시 5000원", "치킨, 1/2 마리랑 콜라 12000원\n택시 5000원", "치킨 1/2 마리\n콜라 12000원\n택시 5000"]) {
      await expectSave(fx, where, T, u, ["2026-12-07|expense|12000", "2026-12-07|expense|5000"], "K11 대조(분수 꼴은 날짜가 아님)");
    }
    await expectSave(fx, where, T, "커피 4500\n소주 1/2 병이랑 안주 15000원\n택시 8000", ["2026-12-07|expense|4500", "2026-12-07|expense|15000", "2026-12-07|expense|8000"], "K11 대조(분수 꼴은 날짜가 아님)");
    await expectAsk(fx, where, T, "커피 4500\n1/2 마리 치킨 9000원\n콜라 2000원", MULTI_DATE, "K11 여러 줄 날짜(줄 머리의 분수 꼴은 날짜 자리)");
  }
});

// ── K2 카카오 예산 금액 단계(1:1) ──────────────────────────────────────────────────────────────────────────────────
await scene(async (fx) => {
  // ‘100 유로’ 는 예전부터 저장 직전 안전망(외화 낱말 ‘유로’)이 받는 강한 기록이라 그 답이 먼저 나간다(V22.9.159 Codex 처음 검토 #6 — 안전망에 걸리는 한 줄은
  // 예산 단계의 되묻기 대신 안전망 답). 예산을 정하지 않고 단계가 열려 있는 것은 같다.
  for (const [foreign, expected] of [["100 불", BUDGET_FX], ["50만 동", BUDGET_FX], ["100 유로", CURRENCY]]) {
    const who = await fresh(fx, "1:1", "2026-12-07");
    await say(fx, "예산 설정", who);
    const amountAsk = await say(fx, "전체 월 예산", who);
    check(() => ok(/얼마로 설정할까요/.test(amountAsk.first), `K2 예산 ‘${foreign}’ 준비: 금액을 묻는다 (${head(amountAsk.first)})`), "K2 예산");
    const reply = await say(fx, foreign, who);
    check(() => eq(reply.first, expected, `K2 예산 금액 단계 ‘${foreign}’ 되묻기 글`), "K2 예산");
    check(() => ok(!reply.budgetsChanged && reply.added.length === 0, `K2 예산 ‘${foreign}’: 예산·기록 그대로`), "K2 예산");
    // 다시 묻는 단계 그대로 원화 금액을 받는다.
    const won = await say(fx, "50만원", who);
    check(() => ok(/2026-12 전체 월 예산을/.test(won.first) && /500,000원으로 설정할까요/.test(won.first), `K2 예산 ‘${foreign}’ 뒤 ‘50만원’: 확인을 묻는다 (${head(won.first)})`), "K2 예산");
    const yes = await say(fx, "네", who);
    const house = fx.db.household_members.find((m) => fx.db.users.find((x) => x.id === m.user_id)?.kakao_user_key === who.user)?.household_id;
    const saved = (fx.db.accountbook_budgets || []).filter((row) => row.household_id === house).map((row) => `${row.month}:${row.category}=${Number(row.amount)}`);
    check(() => eq(saved.join(","), "2026-12:__total=500000", `K2 예산 ‘${foreign}’ 뒤 ‘50만원’·‘네’: 50만원 예산 (${head(yes.first)})`), "K2 예산");
  }
});

// ── K7 정산 달: 방 두 사람(11월 42,000원·12월 5,000원), 월초·월요일·해 넘김 ─────────────────────────────────────────────
// 달을 바꾸지 않는 말(‘이번 정산’·‘아까 정산’·‘정산 해줘’)은 이번 달, 수로 센 기간·달 머리·끝 말은 달마다 안내(Codex 처음 검토 K7).
const SETTLE_THIS = ["정산", "이번 달 정산", "정산 현황", "이번 정산", "아까 정산", "정산 해줘", "이번 달 정산 해줘"];
const SETTLE_GUIDE = ["지난주 정산", "작년 정산", "3개월 전 정산", "두 달 전 정산", "2달 전 정산", "한 달 전 정산", "석 달 전 정산", "1년 전 정산", "몇 달 전 정산", "월말 정산", "월별 정산", "저번 정산", "지난 정산",
  // Codex 재검토 K-R7: 지시어 달(그달·그 달·그때·그 때)이 든 정산 말도 달마다 안내.
  "그달 정산", "그 달 정산", "그때 정산", "그 때 정산", "그달 정산 해줘", "그 달 정산 알려줘"];
const SETTLE_DEC = [
  ...[...SETTLE_THIS, "12월 정산"].map((u) => [u, "📊 2026-12 정산", "이번 달 함께 쓴 돈 5,000원을 2명이 똑같이 나눴어요."]),
  ...["지난달 정산", "지난 달 정산 알려줘", "저번 달 정산", "전월 정산", "11월 정산", "11월달 정산", "2026년 11월 정산"].map((u) => [u, "📊 2026-11 정산", "11월에 함께 쓴 돈 42,000원을 2명이 똑같이 나눴어요."]),
  ["10월 정산", "📊 2026-10 정산", "10월에는 정산할 지출이 없어요."],
  ["2025년 11월 정산", "📊 2025-11 정산", "2025년 11월에는 정산할 지출이 없어요."],
];
const SETTLE_JAN = [
  ...[...SETTLE_THIS, "1월 정산"].map((u) => [u, "📊 2027-01 정산", "아직 정산할 지출이 없어요."]),
  ...["지난달 정산", "12월 정산", "2026년 12월 정산"].map((u) => [u, "📊 2026-12 정산", "2026년 12월에 함께 쓴 돈 5,000원을 2명이 똑같이 나눴어요."]),
  ["11월 정산", "📊 2026-11 정산", "2026년 11월에 함께 쓴 돈 42,000원을 2명이 똑같이 나눴어요."],
];
for (const today of ["2026-12-01", "2026-12-07", "2027-01-02"]) {
  await scene(async (fx) => {
    const room = hex(`k7-room-${today}`), A = hex(`k7-a-${today}`), B = hex(`k7-b-${today}`);
    at("2026-11-20", "12:00");
    await say(fx, "점심 12000원", { user: A, room });
    await say(fx, "저녁 30000원", { user: B, room });
    at("2026-12-01", "08:00");
    await say(fx, "커피 5000원", { user: B, room });
    at(today, "10:00");
    const calls = {};
    for (const [u, top, line] of today === "2027-01-02" ? SETTLE_JAN : SETTLE_DEC) {
      const reply = await say(fx, u, { user: A, room, gap: 30 });
      calls[u] = reply.calls;
      const lines = plain("방", reply.first).split("\n");
      check(() => eq(lines[0], top, `K7 [방 ${today}] ‘${u}’ 정산 달`), "K7");
      check(() => ok(lines.includes(line), `K7 [방 ${today}] ‘${u}’ 정산 글에 ‘${line}’ (${head(reply.first)})`), "K7");
      check(() => ok(reply.added.length === 0 && reply.changed.length === 0, `K7 [방 ${today}] ‘${u}’ 기록 그대로`), "K7");
    }
    const prev = today === "2027-01-02" ? 12 : 11;
    for (const u of SETTLE_GUIDE) {
      const reply = await say(fx, u, { user: A, room, gap: 30 });
      calls[u] = reply.calls;
      check(() => eq(plain("방", reply.first), settleGuide(prev, today), `K7 [방 ${today}] ‘${u}’ 달마다 안내`), "K7");
      check(() => ok(reply.first.includes("@말해가계부"), `K7 [방 ${today}] ‘${u}’ 안내의 예시에 봇 부르기 (${head(reply.first)})`), "K7");
      check(() => ok(reply.added.length === 0 && reply.changed.length === 0, `K7 [방 ${today}] ‘${u}’ 기록 그대로`), "K7");
      check(() => eq(calls[u], calls["지난주 정산"], `K7 [방 ${today}] DB 호출 ‘${u}’ = ‘지난주 정산’`), "K7 호출");
    }
    notePath("방 정산", calls[today === "2027-01-02" ? "12월 정산" : "정산"]);
    notePath("방 정산 안내", calls["지난주 정산"]);
    // 읽기 수: 다른 달 정산 = 이번 달 정산(같은 읽기), 달마다 안내 < 정산(정산 읽기 없음).
    const base = today === "2027-01-02" ? "12월 정산" : "정산";
    for (const u of today === "2027-01-02" ? ["지난달 정산", "11월 정산"] : ["지난달 정산", "11월 정산", "2026년 11월 정산"]) {
      check(() => eq(calls[u], calls[base], `K7 [방 ${today}] DB 호출 ‘${u}’ = ‘${base}’`), "K7 호출");
    }
    check(() => ok(calls["지난주 정산"] < calls[base], `K7 [방 ${today}] DB 호출 ‘지난주 정산’(${calls["지난주 정산"]}) < ‘${base}’(${calls[base]})`), "K7 호출");
  }, { today });
}
// K7 1:1(개인 가계부 — 한 사람)
await scene(async (fx) => {
  const U = hex("k7-solo");
  at("2026-11-20", "12:00");
  await say(fx, "점심 12000원", { user: U });
  at("2026-12-07", "09:00");
  await say(fx, "커피 5000원", { user: U });
  at("2026-12-07", "10:00");
  const now = await say(fx, "정산", { user: U, gap: 30 });
  const last = await say(fx, "지난달 정산", { user: U, gap: 30 });
  const guide = await say(fx, "지난주 정산", { user: U, gap: 30 });
  check(() => eq(firstLine(now.first), "📊 2026-12 정산", "K7 [1:1] ‘정산’ 이번 달"), "K7");
  check(() => ok(now.first.split("\n").includes("이번 달 쓴 돈은 5,000원이에요. 나눌 사람이 한 명뿐이에요."), `K7 [1:1] ‘정산’ 글 (${head(now.first)})`), "K7");
  check(() => eq(firstLine(last.first), "📊 2026-11 정산", "K7 [1:1] ‘지난달 정산’ 11월"), "K7");
  check(() => ok(last.first.split("\n").includes("11월에 쓴 돈은 12,000원이에요. 나눌 사람이 한 명뿐이에요."), `K7 [1:1] ‘지난달 정산’ 글 (${head(last.first)})`), "K7");
  check(() => eq(guide.first, settleGuide(11), "K7 [1:1] ‘지난주 정산’ 달마다 안내"), "K7");
  check(() => eq(last.calls, now.calls, "K7 [1:1] DB 호출 ‘지난달 정산’ = ‘정산’"), "K7 호출");
  check(() => ok(guide.calls < now.calls, `K7 [1:1] DB 호출 ‘지난주 정산’(${guide.calls}) < ‘정산’(${now.calls})`), "K7 호출");
  for (const u of ["3개월 전 정산", "두 달 전 정산", "월말 정산", "지난 정산", "그달 정산", "그 때 정산"]) {
    const more = await say(fx, u, { user: U, gap: 30 });
    check(() => eq(more.first, settleGuide(11), `K7 [1:1] ‘${u}’ 달마다 안내`), "K7");
    check(() => eq(more.calls, guide.calls, `K7 [1:1] DB 호출 ‘${u}’ = ‘지난주 정산’`), "K7 호출");
  }
  notePath("1:1 정산", now.calls);
  notePath("1:1 정산 안내", guide.calls);
});
// 달 읽기 단위(벽시계 고정): 이번 달·지난달·N월·YYYY년 N월·안내·이번 달 말뿐인 말.
{
  const SIMPLE = await import(new URL("../src/modules/kakao/simple-commands.js", import.meta.url).href);
  const read = (ymdText, text) => { const previous = globalThis.__AB_QA_FIXED_NOW_MS; at(ymdText); try { return JSON.stringify(SIMPLE.parseKakaoSettlementMonthV229164(text)); } finally { globalThis.__AB_QA_FIXED_NOW_MS = previous; } };
  for (const [day, text, want] of [
    ["2027-01-02", "지난달 정산", { month: "2026-12" }], ["2027-01-02", "12월 정산", { month: "2026-12" }], ["2027-01-02", "1월 정산", { month: "2027-01" }],
    ["2026-12-01", "지난달 정산", { month: "2026-11" }], ["2026-12-01", "12월 정산", { month: "2026-12" }], ["2026-12-07", "2026년 3월 정산", { month: "2026-03" }],
    ["2026-12-07", "13월 정산", { unsupported: true }], ["2026-12-07", "지난주 정산", { unsupported: true }], ["2026-12-07", "정산", null], ["2026-12-07", "이번 달 정산했어?", null],
  ]) check(() => eq(read(day, text), JSON.stringify(want), `K7 달 읽기 [${day}] ‘${text}’`), "K7 달 읽기");
  // Codex 처음 검토 K7: 받는 정확한 꼴 밖의 때·기간 말은 날짜(월초·월요일·해 넘김)와 관계없이 안내, 달을 바꾸지 않는 말은 이번 달.
  for (const day of ["2026-12-01", "2026-12-07", "2027-01-02"]) {
    for (const text of ["3개월 전 정산", "두 달 전 정산", "2달 전 정산", "한 달 전 정산", "석 달 전 정산", "세달 전 정산", "1년 전 정산", "몇 달 전 정산", "몇 주 전 정산", "두 주 전 정산", "삼개월 전 정산",
      "월말 정산", "월초 정산", "연말 정산", "중순 정산", "월별 정산", "매달 정산", "달마다 정산", "저번 정산", "지난 정산", "다음 정산", "예전 정산", "다음 달 정산", "지난 분기 정산", "상반기 정산",
      "올해 정산", "새해 정산", "이틀 전 정산", "보름 전 정산", "한 달 동안 정산", "주간 정산", "익월 정산", "2026.11 정산", "한 해 전 정산", "몇 년 전 정산", "여러 주 동안 정산",
      "그달 정산", "그 달 정산", "그때 정산", "그 때 정산", "그날 정산", "그 주 정산", "그해 정산", "그달 정산 해줘", "그 달 정산 알려줘", "그 달에 정산"]) {
      check(() => eq(read(day, text), JSON.stringify({ unsupported: true }), `K7 달 읽기 [${day}] ‘${text}’ 안내`), "K7 달 읽기");
    }
    for (const text of ["이번 정산", "아까 정산", "방금 정산", "지금 정산", "최근 정산", "정산 해줘", "정산 현황", "배달비 정산", "정산 다음에 해줘", "그 정산", "그거 정산", "그때그때 정산"]) {
      check(() => eq(read(day, text), JSON.stringify(null), `K7 달 읽기 [${day}] ‘${text}’ 이번 달`), "K7 달 읽기");
    }
    for (const text of ["이번 달 정산 해줘", "이달 정산"]) check(() => eq(read(day, text), JSON.stringify({ month: day.slice(0, 7) }), `K7 달 읽기 [${day}] ‘${text}’ 이번 달(정확한 꼴)`), "K7 달 읽기");
  }
}

// ── K8·K9 열린 수정 창(12/07, 1:1·방 — 방은 그 사람 혼자 쓰는 방이라 번호가 그 사람 기록 차례다) ───────────────────────────────
await scene(async (fx) => {
  for (const where of ["1:1", "방"]) {
    const start = async (tag, seeds) => {
      seq += 1;
      const who = { user: hex(`k89-${where}-${tag}-${seq}`), room: where === "방" ? hex(`k89-room-${tag}-${seq}`) : "" };
      at("2026-12-07", "09:00");
      for (const u of seeds) await say(fx, u, who);
      globalThis.__AB_QA_FIXED_NOW_MS += 600_000;
      return who;
    };
    const mine = (who) => fx.db.transactions.filter((row) => row.source_user_key === who.user && !row.deleted_at).map((row) => `${row.memo}|${Number(row.amount)}`).sort().join(",");
    // K8: 창을 열기 전과 같은 분류 답을 받고, 기록은 그대로이며 ‘네’ 도 메모를 바꾸지 않는다.
    // Codex 처음 검토 T-R3: 수정 창이 정말 열렸는지(답 글·accountbook_settings 의 창 줄 — 고른 기록·가계부·단계), 분류 답 글(분류 이름·금액·건수)과
    // 답 뒤에도 창 줄이 그대로인지 본다(분류 물음이 창을 닫거나 바꾸지 않는다).
    {
      const who = await start("k8", ["커피 4500원", "김밥 4000원"]);
      const coffee = fx.db.transactions.find((row) => row.source_user_key === who.user && row.memo === "커피");
      const windowRow = () => (fx.db.accountbook_settings || []).filter((row) => String(row.key).startsWith("kakao_edit_v4:") && String(row.key).endsWith(`:${who.user}`)).map((row) => String(row.value || ""));
      const bare = await say(fx, "이번 달 외식", who);
      notePath(`${where} 분류 물음`, bare.calls);
      check(() => eq(plain(where, bare.first), "📊 이번 달 외식 4,000원 · 1건\n예산 없음", `K8 [${where}] 창 없이 물은 ‘이번 달 외식’ 답`), "K8");
      check(() => eq(windowRow().filter(Boolean).length, 0, `K8 [${where}] 창을 열기 전에는 창 줄이 없다`), "K8");
      const open = await say(fx, "수정 01번", who);
      // V22.9.179(답 줄이기): 기록 줄 ‘01번 - 커피 / 4,500원 / - / 카페/간식’ → ‘01번 커피 · 4,500원 · 카페/간식’(빈 결제수단 ‘-’ 없음).
      check(() => ok(firstLine(plain(where, open.first)) === "01번 커피 · 4,500원 · 카페/간식" && plain(where, open.first).split("\n")[1]?.startsWith("무엇을 바꿀까요? 번호를 보내주세요."), `K8 [${where}] ‘수정 01번’ 이 01번 커피 4,500원 창을 연다 (${head(open.first)})`), "K8");
      const opened = windowRow();
      let session = null;
      try { session = JSON.parse(opened[0] || "null"); } catch (_) {}
      check(() => ok(opened.length === 1 && session?.entryNo === "01" && session?.entryId === coffee?.id && session?.householdId === coffee?.household_id && session?.step === "awaiting_field" && session?.originalAmount === 4500,
        `K8 [${where}] 창 줄 = 01번 커피(기록 id·가계부·금액)·칸 고르기 단계 (${head(opened[0] || "(없음)")})`), "K8");
      const before = mine(who);
      const inWindow = await say(fx, "이번 달 외식", who);
      check(() => eq(plain(where, inWindow.first), plain(where, bare.first), `K8 [${where}] 열린 수정 창의 ‘이번 달 외식’ = 창 없이 물은 답`), "K8");
      check(() => eq(plain(where, inWindow.first), "📊 이번 달 외식 4,000원 · 1건\n예산 없음", `K8 [${where}] 열린 수정 창의 ‘이번 달 외식’ 답 글(분류·금액·건수)`), "K8");
      check(() => ok(!inWindow.text.includes("바꾸는 건가요") && inWindow.added.length === 0 && inWindow.changed.length === 0, `K8 [${where}] ‘이번 달 외식’ 이 수정 값이 되지 않는다 (${head(inWindow.first)})`), "K8");
      check(() => eq(windowRow().join("|"), opened.join("|"), `K8 [${where}] 분류 답 뒤에도 창 줄 그대로(닫거나 바꾸지 않음)`), "K8");
      const yes = await say(fx, "네", who);
      check(() => eq(mine(who), before, `K8 [${where}] 뒤의 ‘네’ 도 기록을 바꾸지 않는다 (${head(yes.first)})`), "K8");
      notePath(`${where} 분류 물음(창 안)`, inWindow.calls);
    }
    // K9: 칸을 고르기 전의 ‘밥 5000원’ → 두 길 안내, 이어 보낸 금액·번호 답은 잡아 두고, 같은 말을 한 번 더 보내면 새 기록.
    {
      const who = await start("k9", ["커피 4500원"]);
      await say(fx, "수정 01번", who);
      const confirm = await say(fx, "가방 5만원", who);
      // 방 답은 같은 줄 끝에 봇 부르기를 붙인 ‘예: 네’ 가 더 붙는다(V22.9.134 의 보낼 말 규칙).
      check(() => ok(firstLine(plain(where, confirm.first)).startsWith("혹시 금액을 50,000원으로 바꾸는 건가요? (네/아니오)") && confirm.added.length === 0 && confirm.changed.length === 0, `K9 대조 [${where}] ‘가방 5만원’ 은 예전 금액 확인 그대로 (${head(confirm.first)})`), "K9");
      await say(fx, "아니오", who);
      await say(fx, "수정 01번", who);
      const guide = await say(fx, "밥 5000원", who);
      const g = plain(where, guide.first);
      check(() => eq(firstLine(g), "‘밥 5000원’을 새로 기록할까요?", `K9 [${where}] ‘밥 5000원’ 두 길 안내 첫 줄`), "K9");
      check(() => ok(g.includes("아무것도 바꾸거나 저장하지 않았어요.") && g.includes("새 기록이면 같은 말을 한 번 더 보내 주세요.") && g.includes("고치려면 ‘선택한 기록 보기’를 보내 주세요."), `K9 [${where}] 두 길 안내 글 (${head(g)})`), "K9");
      check(() => ok(guide.added.length === 0 && guide.changed.length === 0 && guide.txWrites === 0, `K9 [${where}] 두 길 안내: 기록 그대로`), "K9");
      check(() => ok(guide.calls <= confirm.calls, `K9 [${where}] DB 호출 두 길 안내(${guide.calls}) ≤ 예전 확인(${confirm.calls})`), "K9 호출");
      notePath(`${where} 수정 창 두 길 안내`, guide.calls);
      notePath(`${where} 수정 창 금액 확인`, confirm.calls);
      for (const next of ["13000", "1번 13000원으로"]) {
        const held = await say(fx, next, who);
        check(() => eq(firstLine(plain(where, held.first)), "⚠️ 아무것도 바꾸거나 저장하지 않았어요.", `K9 [${where}] 안내 뒤 ‘${next}’ 는 잡아 둔다`), "K9");
        check(() => ok(held.added.length === 0 && held.changed.length === 0, `K9 [${where}] 안내 뒤 ‘${next}’: 기록 그대로`), "K9");
      }
      const again = await say(fx, "밥 5000원", who);
      check(() => eq(again.added.map((r) => `${r.memo}|${r.amount}|${r.type}`).join(","), "밥|5000|expense", `K9 [${where}] 같은 말을 한 번 더 → 새 기록 (${head(again.first)})`), "K9");
      check(() => ok(again.changed.length === 0, `K9 [${where}] 한 번 더 보낸 뒤에도 01번 그대로`), "K9");
      await say(fx, "수정 01번", who);
      const apple = await say(fx, "사과 5000원", who);
      check(() => eq(firstLine(plain(where, apple.first)), "‘사과 5000원’을 새로 기록할까요?", `K9 [${where}] ‘사과 5000원’ 두 길 안내`), "K9");
      const yes = await say(fx, "네", who);
      check(() => ok(yes.added.length === 0 && yes.changed.length === 0 && mine(who) === "밥|5000,커피|4500", `K9 [${where}] 안내 뒤 ‘네’ 가 메모를 바꾸지 않는다 (${mine(who)})`), "K9");
      // 대조: 금액 칸을 고른 뒤의 ‘5000원’ 은 금액을 고친다. 칸 이름 없는 분명한 새 기록은 창을 닫고 새 기록이 된다.
      await say(fx, "수정 01번", who);
      await say(fx, "금액", who);
      const amount = await say(fx, "5000원", who);
      check(() => eq(firstLine(plain(where, amount.first)), "✅ 01번 금액을 5,000원으로 변경했어요.", `K9 대조 [${where}] 금액 칸의 ‘5000원’`), "K9");
      check(() => eq(amount.changed.map((r) => `${r.memo}|${r.amount}`).join(","), "커피|5000", `K9 대조 [${where}] 금액 칸의 ‘5000원’ 이 01번 금액을 고친다`), "K9");
      await say(fx, "수정 01번", who);
      const taxi = await say(fx, "택시 8000원", who);
      check(() => ok(taxi.added.length === 1 && taxi.added[0].amount === 8000 && plain(where, taxi.text).includes("수정은 끝내고, 보낸 내용을 새 기록으로 처리했어요."), `K9 대조 [${where}] ‘택시 8000원’ 은 새 기록 (${head(taxi.first)})`), "K9");
    }
  }
});

// ── K12 반복 방지 ───────────────────────────────────────────────────────────────────────────────────────────────────
{
  let unit = 0;
  const armed = (outputs) => GUARDS.armKakaoRepeatGuard(`v229164-k12-${unit += 1}`, JSON.stringify({ version: "2.0", template: { outputs } }));
  // V22.9.179(답 줄이기): 저장 답 꼴을 새 꼴로 바꿨다 — 기록 줄 ‘01번 커피 · 5,000원 · 카페/간식 · 💸 지출 저장했어요’(끝 날짜·마침표 없음), 여러 건 머리 ‘✅ 새로 저장 2건 · 합계 …’
  // (중복 0건은 적지 않음), 모두 중복인 여러 건은 ‘⚠️ N건 모두 방금 저장한 기록과 같아 보여서 저장하지 않았어요.’(예전 ‘✅ 새로 저장 0건 · …’ — 저장 안 한 답이라 켜지지 않아야 한다).
  for (const [outputs, want, label] of [
    [[{ textCard: { title: "01번 커피 · 5,000원 · 카페/간식", description: "💸 지출 저장했어요" } }, { textCard: { title: "📅 지난주(11/30~12/6) 9,000원 · 1건", description: "많이 쓴 분류: 외식 9,000원" } }], true, "저장 카드 + 지난주 카드"],
    [[{ simpleText: { text: "👥 이 방의 공동 가계부예요." } }, { textCard: { title: "01번 커피 · 5,000원", description: "💸 지출 저장했어요" } }], true, "말풍선 + 저장 카드"],
    [[{ simpleText: { text: "✅ 새로 저장 2건 · 합계 13,000원" } }], true, "새로 저장 2건"],
    [[{ simpleText: { text: "01번 커피 · 5,000원 · 카페/간식 · 💸 지출 저장했어요" } }], true, "저장 말풍선(예전부터)"],
    [[{ simpleText: { text: "⚠️ 2건 모두 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n• 커피 · 5,000원\n• 김밥 · 8,000원\n서로 다른 구매라면 ‘별도 구매 추가 커피 5000원’라고 보내 주세요." } }], false, "새로 저장 0건(모두 중복)"],
    [[{ textCard: { title: "아직 저장하지 않았어요", description: "할인·쿠폰·포인트 금액이 함께 적혀 있어서 저장하지 않았어요." } }], false, "저장하지 않은 카드"],
  ]) check(() => eq(armed(outputs), want, `K12 반복 방지 켜짐 — ${label}`), "K12 단위");
  globalThis.__AB_KAKAO_REPEAT_GUARD?.clear?.();
  // Codex 처음 검토 K12: 예시는 ‘별도 구매 추가 …’ 가 후보로 받는 건(한 건으로 읽히고 내용 두 글자 이상)만. 없으면 예시 줄을 뺀다. 60자 넘는 한 건은 예전처럼 원래 문장 앞에.
  const SEP = (example) => `서로 다른 구매라면 ‘별도 구매 추가 ${example}’처럼 원래 내용을 보내 후보를 확인해 주세요.`;
  // V22.9.179(답 줄이기): 둘째 줄이 해요체(‘잠시 멈췄습니다’ → ‘잠시 멈췄어요’)가 됐다. 셋째 줄의 목록은 그 말이 저장되는 날의 목록 명령(‘오늘 기록 보기’·‘12월 1일 기록 보기’ —
  // Codex 처음 검토 제품 P2-7, 단톡방이면 봇 부르기도 — validate-v229179-reply-trim 11장면)이다.
  const HEAD3 = "방금 같은 내용을 처리했어요 😊\n중복 저장을 막기 위해 같은 요청은 잠시 멈췄어요.\n‘오늘 기록 보기’로 저장 결과를 확인해 주세요.";
  const longText = "회사근처이탈리안레스토랑에서팀원다섯명이함께먹은파스타피자샐러드세트메뉴와음료디저트까지모두포함한점심식사비용전체합계 48000원"; // validate-v229126 FC-19 와 같은 문장(60자 넘음)
  for (const [utterance, want, label] of [
    ["택시 9000원\n김밥 4000원", `${HEAD3}\n${SEP("택시 9000원")}`, "첫 건이 후보"],
    ["빵 3000원\n우유 2000원", `${HEAD3}\n${SEP("우유 2000원")}`, "한 글자 첫 건을 건너뜀"],
    ["빵 3000원\n우유 2000원\n김밥 4000원", `${HEAD3}\n${SEP("우유 2000원")}`, "후보가 되는 첫 건"],
    ["빵 3000원\n떡 2000원", HEAD3, "후보가 되는 건 없음 — 예시 줄 없음"],
    ["빵 3000원", HEAD3, "한 글자 한 건 — 예시 줄 없음"],
    ["택시 9000원", `${HEAD3}\n${SEP("택시 9000원")}`, "한 건"],
    ["월급 3000000원", `${HEAD3}\n따로 들어온 돈이라면 ‘별도 기록 추가 월급 3000000원’라고 보내 후보를 확인해 주세요.`, "수입 한 건"],
    [longText, `${HEAD3}\n서로 다른 구매라면 원래 문장 앞에 ‘별도 구매 추가’를 붙여 보내 주세요.`, "60자 넘는 한 건"],
  ]) check(() => eq(GUARDS.kakaoRepeatGuardText("", utterance), want, `K12 반복 방지 글 — ${label}`), "K12 단위");
}
await scene(async (fx) => {
  for (const where of ["1:1", "방"]) {
    const who = { user: hex(`k12-${where}`), room: where === "방" ? hex("k12-room") : "" };
    at("2026-12-02", "12:00");
    await say(fx, "점심 9000원", who); // 지난주 기록(월요일 카드가 붙게)
    at("2026-12-07", "09:00");
    const first = await say(fx, "커피 5000원", { ...who, keep: true, gap: 10 });
    check(() => ok(first.added.length === 1 && first.outputs.length === 2 && !!first.outputs[1]?.textCard, `K12 [${where}] 월요일 첫 기록: 저장 + 지난주 카드 (${first.outputs.length}개)`), "K12");
    const again = await say(fx, "커피 5000원", { ...who, keep: true, gap: 5 });
    check(() => ok(firstLine(again.first) === "방금 같은 내용을 처리했어요 😊" && again.added.length === 0 && again.calls === 0, `K12 [${where}] 월요일 카드 답 뒤 같은 말: 반복 방지 (${head(again.first)} · 호출 ${again.calls})`), "K12");
    const multi = await say(fx, "택시 9000원\n김밥 4000원", { ...who, keep: true, gap: 60 });
    check(() => ok(multi.added.length === 2 && firstLine(plain(where, multi.first)).startsWith("✅ 새로 저장 2건"), `K12 [${where}] 여러 건 저장 (${head(multi.first)})`), "K12");
    const multiAgain = await say(fx, "택시 9000원\n김밥 4000원", { ...who, keep: true, gap: 5 });
    const resend = plain(where, multiAgain.text);
    check(() => ok(firstLine(multiAgain.first) === "방금 같은 내용을 처리했어요 😊" && multiAgain.added.length === 0, `K12 [${where}] ‘새로 저장 2건’ 뒤 같은 말: 반복 방지 (${head(multiAgain.first)})`), "K12");
    check(() => eq(multiAgain.calls, 0, `K12 [${where}] 반복 방지 답의 DB 호출`), "K12 호출");
    check(() => ok(resend.includes("서로 다른 구매라면 ‘별도 구매 추가 택시 9000원’처럼 원래 내용을 보내 후보를 확인해 주세요.") && !resend.includes("김밥 4000원’처럼"), `K12 [${where}] 여러 건 말의 예시는 후보가 되는 첫 건 (${head(resend)})`), "K12");
    const sep = await say(fx, "별도 구매 추가 택시 9000원", { ...who, keep: true, gap: 20 });
    check(() => ok(firstLine(sep.first) === "같은 내용의 별도 구매 후보입니다. 아직 추가하지 않았어요." && sep.added.length === 0, `K12 [${where}] 예시대로 보낸 ‘별도 구매 추가 택시 9000원’ 은 후보 (${head(sep.first)})`), "K12");
    // Codex 처음 검토 K12: 첫 건이 한 글자 품목(‘빵’)이면 후보가 되는 다음 건을 예시로 들고, 그 예시를 그대로 보내면 후보가 된다. 후보가 되는 건이 없으면 예시 줄이 없다.
    const bread = await say(fx, "빵 3000원\n우유 2000원", { ...who, keep: true, gap: 60 });
    check(() => ok(bread.added.length === 2, `K12 [${where}] ‘빵 3000원 ⏎ 우유 2000원’ 저장 (${head(bread.first)})`), "K12");
    const breadAgain = await say(fx, "빵 3000원\n우유 2000원", { ...who, keep: true, gap: 5 });
    const breadText = plain(where, breadAgain.text);
    check(() => ok(firstLine(breadAgain.first) === "방금 같은 내용을 처리했어요 😊" && breadText.includes("‘별도 구매 추가 우유 2000원’처럼") && !breadText.includes("별도 구매 추가 빵") && breadAgain.calls === 0, `K12 [${where}] 한 글자 첫 건을 건너뛴 예시 (${head(breadText)})`), "K12");
    const milk = await say(fx, "별도 구매 추가 우유 2000원", { ...who, keep: true, gap: 20 });
    check(() => ok(firstLine(milk.first) === "같은 내용의 별도 구매 후보입니다. 아직 추가하지 않았어요." && milk.added.length === 0, `K12 [${where}] 예시대로 보낸 ‘별도 구매 추가 우유 2000원’ 은 후보 (${head(milk.first)})`), "K12");
    const cake = await say(fx, "빵 5000원\n떡 2000원", { ...who, keep: true, gap: 60 });
    check(() => ok(cake.added.length === 2, `K12 [${where}] ‘빵 5000원 ⏎ 떡 2000원’ 저장 (${head(cake.first)})`), "K12");
    const cakeAgain = await say(fx, "빵 5000원\n떡 2000원", { ...who, keep: true, gap: 5 });
    check(() => ok(firstLine(cakeAgain.first) === "방금 같은 내용을 처리했어요 😊" && !cakeAgain.text.includes("별도 구매 추가") && cakeAgain.added.length === 0 && cakeAgain.calls === 0, `K12 [${where}] 후보가 되는 건이 없으면 예시 줄 없음 (${head(cakeAgain.text)})`), "K12");
  }
});

// ── Codex 처음 검토 T-R1: 개인·방 가계부를 함께 가진 사람 — 되묻기는 어디에도 쓰지 않고, 구분을 붙여 다시 보낸 말은 그 대화의 가계부·그 사람으로만 ──────────
await scene(async (fx) => {
  const T = "2026-12-07";
  const U = hex("tr1-user"), ROOM = hex("tr1-room"), OTHER = hex("tr1-other");
  at(T, "09:00");
  const solo = await say(fx, "물 1000원", { user: U });
  const otherWarm = await say(fx, "물 1000원", { user: OTHER, room: ROOM });
  const joined = await say(fx, "물 2000원", { user: U, room: ROOM });
  globalThis.__AB_QA_FIXED_NOW_MS += 600_000;
  const P = { house: solo.added[0]?.house || "", userId: solo.added[0]?.user || "" }, R = { house: joined.added[0]?.house || "", userId: joined.added[0]?.user || "" };
  const otherUserId = otherWarm.added[0]?.user || "";
  // Codex 재검토 T-R1: 저장 행을 견주기 전에 전제부터 — 같은 사람은 개인·방에서 같은 사용자 id 이고 방의 다른 참여자는 다른 id 다(그래야 아래 ‘그 사람’ 이 다른 참여자의 행을 가른다).
  check(() => ok(P.userId && P.userId === R.userId && otherUserId && otherUserId !== R.userId && otherWarm.added[0]?.house === R.house, `T-R1 전제: 개인 사용자 id(${P.userId}) = 방 사용자 id(${R.userId}) ≠ 같은 방 다른 참여자 id(${otherUserId})`), "T-R1");
  check(() => ok(P.house && R.house && P.house !== R.house && P.userId && R.userId, `T-R1 같은 사람의 개인(${P.house.slice(0, 8)})·방(${R.house.slice(0, 8)}) 가계부가 따로 있다`), "T-R1");
  const Y = ymd(T, -1);
  for (const [where, ctx, mine, other] of [["1:1", { user: U }, P, R], ["방", { user: U, room: ROOM }, R, P]]) {
    // 되묻기 답이 보내라는 말로 다시 보낸다(구분 되묻기·남이 낸 돈 = 앞에 ‘지출’, 나눠 낸 돈 = 내가 낸 금액만, 날짜 둘 = 한 줄씩, 외화·할인 전 가격 = 원화·낸 금액만).
    for (const [ask, resend, want] of [["마통 이번달 이자 30000원", "지출 마통 이번달 이자 30000원", `${T}|expense|30000`], ["친구가 밥 12000원 사줌", "지출 친구가 밥 12000원 사줌", `${T}|expense|12000`],
      ["대출 11월 이자 300000원", "지출 대출 11월 이자 300000원", `${T}|expense|300000`], ["친구랑 반띵 친구가 24000원 냈어", "치킨 11000원", `${T}|expense|11000`],
      // Codex 재검토 고침의 되묻기들.
      ["어제 커피 4500\n오늘 매달 내는 관리비 50000원\n택시 3000", "어제 택시 3000", `${Y}|expense|3000`], ["마통 2달치 이자 30000원", "지출 마통 2달치 이자 30000원", `${T}|expense|30000`],
      ["마통 두 달 치 이자 30000원", "수입 마통 두 달 치 이자 30000원", `${T}|income|30000`], ["친구가 내가 좋아하는 커피 4500원 사줌", "지출 친구가 내가 좋아하는 커피 4500원 사줌", `${T}|expense|4500`],
      ["영화 100 불짜리네요", "영화 130000원", `${T}|expense|130000`], ["카드로 결제 안 했어 GS25 9000원", "현금 GS25 9000원", `${T}|expense|9000`],
      ["반띵 친구가 카드로 24000원 냈어", "치킨 12000원", `${T}|expense|12000`], ["할인된 가격 27000원 원래 30000원", "옷 27000원", `${T}|expense|27000`]]) {
      const asked = await say(fx, ask, ctx);
      check(() => ok(asked.added.length === 0 && asked.changed.length === 0 && asked.txWrites === 0, `T-R1 [${where}] ‘${ask}’ 되묻기: 어느 가계부에도 쓰지 않음 (${head(asked.first)})`), "T-R1");
      const saved = await say(fx, resend, ctx);
      const where2 = (r) => (r.house === mine.house ? "이 대화 가계부" : r.house === other.house ? "다른 가계부" : r.house);
      check(() => eq(saved.added.map((r) => `${r.date}|${r.type}|${r.amount}|${where2(r)}|${r.user === mine.userId ? "그 사람" : r.user === otherUserId ? "다른 참여자" : r.user}`).join(","), `${want}|이 대화 가계부|그 사람`, `T-R1 [${where}] ‘${resend}’ 는 이 대화의 가계부·그 사람으로 한 건`), "T-R1");
    }
  }
});

// ── 길마다 DB 호출(Codex 처음 검토 T-R2): 바탕(cca51ccb — 이 갈래를 고치기 전) 절대 수 이하, 상한 50, 되묻기 < 바탕의 가장 적은 한 건 저장(쓰기 0 은 위에서 봤다) ──────
// 바탕 수는 이 검사를 cca51ccb 트리에 놓고 AB_V229164_DUMP_CALLS=<파일> 로 돌려 잰 값이다(그 트리에서는 되묻는 말이 저장되므로 되묻기 줄은 그 트리의 저장 수다).
const SUMMARY = {};
for (const where of ["1:1", "방"]) for (const kind of ["ask", "save", "multi"]) {
  const list = CALLS[where][kind].map((x) => x[0]);
  SUMMARY[`${where} ${kind}`] = list.length ? { min: Math.min(...list), max: Math.max(...list), n: list.length } : null;
}
for (const [name, list] of Object.entries(PATH_CALLS)) SUMMARY[name] = { min: Math.min(...list), max: Math.max(...list), n: list.length };
if (process.env.AB_V229164_DUMP_CALLS) (await import("node:fs")).writeFileSync(process.env.AB_V229164_DUMP_CALLS, JSON.stringify({ SUMMARY, CALLS, PATH_CALLS }, null, 1));
for (const where of ["1:1", "방"]) {
  const ask = CALLS[where].ask.reduce((top, item) => (item[0] > top[0] ? item : top), [-1, ""]);
  const save = CALLS[where].save.reduce((low, item) => (item[0] < low[0] ? item : low), [Infinity, ""]);
  check(() => ok(CALLS[where].ask.length > 50 && CALLS[where].save.length > 50 && ask[0] < save[0], `되묻기 DB 호출 [${where}] 가장 많은 되묻기 ${ask[0]}(‘${ask[1]}’) < 가장 적은 저장 ${save[0]}(‘${save[1]}’)`), "호출");
}
// 바탕(cca51ccb) 절대 수 — 같은 장면·같은 데움으로 잰 값(2026-12-07, 위 설명). 바탕에서 ‘지난주 정산’ 같은 말은 이번 달 정산이었고(9·8), 수정 창 안의 ‘밥 5000원’ 은 8 이었다.
// V22.9.173: ‘정산’ 은 정산 완료 표시(앞달·이 달·다음 달 세 줄)를 구성원·기록과 동시에 한 번 더 읽는다 — 1:1 8 → 9, 방 9 → 10. 다른 길은 그대로다.
const BASE_CALLS = {
  "1:1": { save: 15, multi: 12, "정산": 9, "분류 물음": 8, "분류 물음(창 안)": 8, "수정 창 두 길 안내": 8, "수정 창 금액 확인": 9 },
  "방": { save: 13, multi: 11, "정산": 10, "분류 물음": 9, "분류 물음(창 안)": 8, "수정 창 두 길 안내": 8, "수정 창 금액 확인": 8 },
};
const CALL_CAP = 50;
// 되묻기 길·정산 달 안내 길의 바탕 실측(같은 장면 — 데움 기록 한 건 뒤 10분, 방은 다른 사람 기록 하나): 되묻기 1:1 3·방 7(바탕에 이미 있던 구분·남이 낸 돈 되묻기와 같다),
// 정산 달 안내 1:1 5·방 6(Codex 처음 검토 고친 판의 안내 — 정산 읽기 없음).
const ASK_CALLS = { "1:1": 3, "방": 7 };
const GUIDE_CALLS = { "1:1": 5, "방": 6 };
for (const where of ["1:1", "방"]) {
  const b = BASE_CALLS[where];
  const top = (list) => list.reduce((best, item) => (item[0] > best[0] ? item : best), [-1, ""]);
  const askTop = top(CALLS[where].ask), saveTop = top(CALLS[where].save), multiTop = top(CALLS[where].multi);
  check(() => ok(askTop[0] >= 0 && askTop[0] < b.save, `T-R2 [${where}] 되묻기 DB 호출 최대 ${askTop[0]}(‘${askTop[1]}’) < 바탕 한 건 저장 ${b.save}`), "T-R2 호출");
  check(() => ok(saveTop[0] >= 0 && saveTop[0] <= b.save, `T-R2 [${where}] 한 건 저장 DB 호출 최대 ${saveTop[0]}(‘${saveTop[1]}’) ≤ 바탕 ${b.save}`), "T-R2 호출");
  check(() => ok(multiTop[0] >= 0 && multiTop[0] <= b.multi, `T-R2 [${where}] 여러 건 저장 DB 호출 최대 ${multiTop[0]}(‘${multiTop[1]}’) ≤ 바탕 ${b.multi}`), "T-R2 호출");
  for (const name of ["정산", "분류 물음", "분류 물음(창 안)", "수정 창 금액 확인"]) {
    const list = PATH_CALLS[`${where} ${name}`] || [];
    check(() => ok(list.length > 0 && Math.max(...list) <= b[name], `T-R2 [${where}] ${name} DB 호출 ${JSON.stringify(list)} ≤ 바탕 ${b[name]}`), "T-R2 호출");
  }
  const guide = PATH_CALLS[`${where} 정산 안내`] || [];
  check(() => ok(guide.length > 0 && Math.max(...guide) < b["정산"], `T-R2 [${where}] 정산 달 안내 DB 호출 ${JSON.stringify(guide)} < 바탕 정산 ${b["정산"]}(정산 읽기 없음)`), "T-R2 호출");
  // Codex 재검토 T-R2: 되묻기·정산 달 안내는 그 길의 바탕 실측(되묻기 = 이미 있던 되묻기 길, 안내 = 처음 고친 판의 안내 길)을 넘지 않는다 — 말마다(가장 큰 값만이 아니라).
  // V22.9.188: 정한 꼴의 외화 한 건은 라우터가 바로 되묻지 않고 모르는 말과 같은 길(가계부·열린 창 확인)로 가서 환산 금액을 답한다 — 되묻기 상한 대신 바탕의 한 건 저장보다 적은지(위 askTop)를 본다.
  const askOver = CALLS[where].ask.filter((item) => item[0] > ASK_CALLS[where] && !FX_READ.some((text) => item[1].endsWith(text)));
  check(() => ok(CALLS[where].ask.length > 50 && askOver.length === 0, `T-R2 [${where}] 되묻기 DB 호출 모두 ≤ ${ASK_CALLS[where]} (넘은 말 ${askOver.length}: ${askOver.slice(0, 3).map((x) => `${x[0]} ‘${x[1]}’`).join(" · ")})`), "T-R2 호출");
  check(() => ok(guide.length > 0 && guide.every((n) => n <= GUIDE_CALLS[where]), `T-R2 [${where}] 정산 달 안내 DB 호출 ${JSON.stringify(guide)} 모두 ≤ ${GUIDE_CALLS[where]}`), "T-R2 호출");
  const twoWay = PATH_CALLS[`${where} 수정 창 두 길 안내`] || [];
  check(() => ok(twoWay.length > 0 && Math.max(...twoWay) <= Math.min(b["수정 창 두 길 안내"], b["수정 창 금액 확인"]), `T-R2 [${where}] 수정 창 두 길 안내 DB 호출 ${JSON.stringify(twoWay)} ≤ 바탕(같은 말 ${b["수정 창 두 길 안내"]}·금액 확인 ${b["수정 창 금액 확인"]})`), "T-R2 호출");
  const all = [...CALLS[where].ask, ...CALLS[where].save, ...CALLS[where].multi].map((x) => x[0]).concat(...Object.entries(PATH_CALLS).filter(([k]) => k.startsWith(`${where} `)).map(([, v]) => v));
  check(() => ok(all.length > 0 && Math.max(...all) <= CALL_CAP, `T-R2 [${where}] 모든 길 DB 호출 ≤ ${CALL_CAP} (최대 ${Math.max(...all)})`), "T-R2 호출");
}

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
