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
//  K12 반복 방지가 textCard 답과 ‘새로 저장 N건’ 답에도 켜지고, 여러 건 말의 예시는 첫 건 글.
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
const rowView = (row) => ({ id: row.id, date: String(row.transaction_date || ""), type: row.type, amount: Number(row.amount), category: String(row.category || ""), memo: String(row.memo || ""), pay: String(row.payment_method || ""), deleted: String(row.deleted_at || "") });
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
async function fresh(fx, where, today) {
  seq += 1;
  const user = hex(`${where}-${today}-${seq}`), room = where === "방" ? hex(`room-${today}-${seq}`) : "";
  at(today, "09:00");
  if (room) await say(fx, "물 1000원", { user: hex(`${where}-${today}-${seq}-other`), room });
  await say(fx, "물 1000원", { user, room });
  globalThis.__AB_QA_FIXED_NOW_MS += 600_000;
  return { user, room };
}
async function once(fx, where, today, utterance) {
  const who = await fresh(fx, where, today);
  return { ...(await say(fx, utterance, who)), who };
}
// 방 답은 봇 부르기(‘@말해가계부 ’)와 끝 한 줄을 뗀 글로 1:1 글과 견주고, 봇 부르기가 실제로 붙었는지 따로 본다(어디에 붙는지는 validate-v229134-room-hints 가 본다).
const plain = (where, text) => (where === "방" ? withoutRoomMention(text) : String(text));
const CALLS = { "1:1": { ask: [], save: [] }, "방": { ask: [], save: [] } };

// ── 되묻기 글(이미 있는 글 + 새 글) ───────────────────────────────────────────────────────────────────────────────
const typeAsk = (utterance) => `수입인지 지출인지 헷갈려서 아직 저장하지 않았어요.\n쓴 돈이면 ‘지출 ${utterance}’, 들어온 돈이면 ‘수입 ${utterance}’처럼 앞에 구분을 붙여 다시 보내 주세요.`;
const CURRENCY = "원화가 아닌 금액으로 보여서 저장하지 않았어요.\n원으로 바꾼 금액으로 다시 보내 주세요.\n예: 기념품 43500원";
const notDone = (said) => `‘${said}’ 부분이 아직 쓰거나 받지 않은 돈으로 보여서 기록하지 않았어요.\n이미 쓰거나 받은 돈이면 ‘커피 4500원’처럼 보내 주세요.\n미리 적어 둘 거면 ‘내일 관리비 187000원’처럼 날짜를 붙여 주세요.`;
const PAID_BY_OTHER = "다른 사람이 낸 돈으로 보여서 저장하지 않았어요.\n내가 낸 돈이면 앞에 ‘지출’ 을 붙여 다시 보내 주세요.\n예: 지출 밥 12000원";
const DISCOUNT = "할인·쿠폰·포인트 금액이 함께 적혀 있어서 저장하지 않았어요.\n실제로 낸 금액만 다시 보내 주세요.\n예: 다이소 7000원";
const SPLIT = "여럿이 나눠 낸 돈으로 보여서 저장하지 않았어요.\n내가 낸 금액만 다시 보내 주세요.\n예: 택시 6200원";
const MULTI_DATE = "날짜가 둘 이상 적혀 있어서 저장하지 않았어요.\n날짜가 다른 기록은 한 줄씩 보내 주세요.\n예: 11월 2일 편의점 3500원";
const BUDGET_FX = "원화가 아닌 금액으로 보여서 예산을 정하지 않았어요.\n원으로 바꾼 금액으로 다시 보내 주세요.\n예: 50만원";
const settleGuide = (prev) => `카톡 정산은 달마다 볼 수 있어요.\n예) ${prev}월 정산 · 이번 달 정산`;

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
  if (wanted.length === 1) CALLS[where].save.push([reply.calls, `${today} ${head(utterance)}`]);
  return reply;
}

// ── K1~K6·K10·K11: 세 날짜 × 1:1·방 ─────────────────────────────────────────────────────────────────────────────────
for (const today of ["2026-12-07", "2026-12-01", "2027-01-02"]) {
  const yesterday = ymd(today, -1);
  await scene(async (fx) => {
    for (const where of ["1:1", "방"]) {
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
      // K2 띄어 쓴 외화
      for (const u of ["쌀국수 50000 동", "100 페소", "기념품 100 페소", "호텔 100 불", "호텔 100 링깃", "인형 5000 루피", "50000 동 사용"]) await expectAsk(fx, where, today, u, CURRENCY, "K2 외화");
      for (const [u, amount] of [["101동 관리비 50000원", 50000], ["101동 관리비 50000", 50000], ["100엔샵 3000원", 3000], ["3동 2호 택배 3000원", 3000], ["불고기 15000원", 15000], ["15000 불고기", 15000], ["택시 8000 동대문", 8000], ["커피 3000 동안 마심", 3000], ["1000 불량품", 1000], ["루피 인형 5000원", 5000]]) {
        await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K2 대조");
      }
      // 띄어 쓴 건물 번호 ‘동’ 도 외화로 묻지 않고 관리비 금액을 저장한다. ‘101 동 1203호 …’ 는 ‘N호’ 예외만으로, ‘101 동 관리비 50000원’ 은 다른 금액의 원·천·만 예외만으로
      // 갈리는 말이다(붙여 쓴 ‘101동’ 은 수에 붙은 ‘동’ 규칙이 먼저 받는다). 띄어 쓴 ‘101’ 이 따로 101원 기록이 되는 것은 해석기의 예전 동작이라 여기서 고정하지 않는다.
      for (const [u, amount] of [["101 동 1203호 관리비 187000", 187000], ["101 동 관리비 50000원", 50000]]) {
        const reply = await once(fx, where, today, u);
        check(() => ok(plain(where, reply.first) !== CURRENCY && reply.added.some((r) => r.date === today && r.type === "expense" && r.amount === amount && r.memo.includes("관리비")), `K2 대조 [${where} ${today}] ‘${u}’ 외화로 묻지 않고 ${amount}원 저장 (${head(reply.first)} · ${rows(reply)})`), "K2 대조");
      }
      // K3 결제수단 말·서술어가 앞에 온 맺는 꼴
      for (const [u, said] of [["점심 9000원 카드로 결제 안 했어", "결제 안 했어"], ["점심 9000원 현금으로 결제 안 했어", "결제 안 했어"], ["점심 9000원 카드 결제 안 함", "결제 안 함"], ["점심 9000원 국민카드로 아직 결제 안 했어", "결제 안 했어"], ["점심 9000원 아직 카카오페이로 결제 안 했어", "결제 안 했어"],
        ["안 샀어 커피 4500원", "안 샀어"], ["결제 안 했어 점심 9000원", "결제 안 했어"], ["아직 안 샀어 커피 4500원", "안 샀어"], ["안 샀어 4500원", "안 샀어"], ["안 샀어 커피 4500원 대신 차 3000원 삼", "안 샀어"]]) {
        await expectAsk(fx, where, today, u, notDone(said), "K3 하지 않은 돈");
      }
      await expectAsk(fx, where, today, "커피 4500원 안 샀어", notDone("안 샀어"), "K3 대조(예전부터 되묻기)");
      await expectSave(fx, where, today, "결제 안 하고 현금으로 4500원 냄", [`${today}|expense|4500`], "K3 대조(이음 꼴 새 거래)");
      await expectSave(fx, where, today, "점심 9000원 결제 안 하고 현금으로 냄", [`${today}|expense|9000`], "K3 대조(같은 돈을 이어 말함)");
      await expectSave(fx, where, today, "점심 9000원 카드로 결제했어", [`${today}|expense|9000`], "K3 대조(결제함)");
      // K4 남이 사 준 것
      for (const u of ["친구가 밥 12000원 사줌", "친구가 밥 사줌 12000원", "엄마가 옷 50000원 사주심", "선배가 커피 4500원 쏨", "선배가 커피 4500원 쐈어요", "친구한테 밥 12000원 얻어먹음", "친구한테 밥 12000원 얻어먹었어", "팀장님께 점심 15000원 대접받음"]) {
        await expectAsk(fx, where, today, u, PAID_BY_OTHER, "K4 남이 낸 돈");
      }
      for (const [u, amount] of [["내가 친구 밥 사줌 12000원", 12000], ["친구 밥 12000원 사줌", 12000], ["친구한테 밥 12000원 사줌", 12000], ["친구가 사줘서 커피 4500원 냈어", 4500], ["친구가 사줬는데 커피 4500원 냈어", 4500],
        ["엄마가 준 돈으로 옷 50000원 삼", 50000], ["지출 친구가 밥 12000원 사줌", 12000], ["친구한테 얻어먹었던 거 갚으려고 밥 30000원 삼", 30000]]) {
        await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K4 대조");
      }
      await expectSave(fx, where, today, "수입 팀장님께 점심 15000원 대접받음", [`${today}|income|15000`], "K4 대조(구분을 붙인 말)");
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
      // K10 나눠 낸 돈
      for (const u of ["치킨 24000원 반띵", "치킨 24000원 더치페이", "택시 12000원 엔빵", "회식 n빵 23000"]) await expectAsk(fx, where, today, u, SPLIT, "K10 나눠 낸 돈");
      for (const [u, amount] of [["반반치킨 24000원", 24000], ["치킨 반반 24000원", 24000], ["치킨 24000원 반반", 24000], ["택시 엔빵 내 몫 6000원", 6000], ["친구랑 반띵해서 15000 냈어", 15000]]) await expectSave(fx, where, today, u, [`${today}|expense|${amount}`], "K10 대조");
      // K11 여러 줄 날짜(날짜 말이 어제·오늘인 꼴은 날마다)
      for (const u of ["어제 커피 4500\n오늘 점심 9000\n택시 8000", "어제 커피 4500원\n오늘 점심 9000원\n택시 8000원", "오늘 점심 9000\n어제 택시 8000\n커피 4500", "어제 커피 4500\n오늘 점심 9000 택시 8000"]) {
        await expectAsk(fx, where, today, u, MULTI_DATE, "K11 여러 줄 날짜");
      }
      await expectSave(fx, where, today, "어제\n커피 4500\n오늘\n택시 8000", [`${yesterday}|expense|4500`, `${today}|expense|8000`], "K11 대조(날짜만 쓴 줄)");
      await expectSave(fx, where, today, "어제 커피 4500\n택시 8000", [`${yesterday}|expense|4500`, `${yesterday}|expense|8000`], "K11 대조(머리 날짜 하나)");
      await expectSave(fx, where, today, "오늘 점심 9000\n커피 4500", [`${today}|expense|9000`, `${today}|expense|4500`], "K11 대조(머리 날짜 하나)");
      await expectSave(fx, where, today, "커피 4500\n택시 8000", [`${today}|expense|4500`, `${today}|expense|8000`], "K11 대조(날짜 없음)");
    }
  }, { today });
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
    await expectSave(fx, where, T, "[Web발신]\n신한카드(1234)승인 김*수 32,000원 일시불 12/07 12:30 동네치킨\n[Web발신]\n신한카드(1234)승인 김*수 8,000원 일시불 12/06 09:10 GS25",
      ["2026-12-07|expense|32000", "2026-12-06|expense|8000"], "K11 대조(카드 문자 둘)");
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
const SETTLE_DEC = [
  ...["정산", "이번 달 정산", "12월 정산", "정산 현황"].map((u) => [u, "📊 2026-12 정산", "이번 달 함께 쓴 돈 5,000원을 2명이 똑같이 나눴어요."]),
  ...["지난달 정산", "지난 달 정산 알려줘", "저번 달 정산", "전월 정산", "11월 정산", "11월달 정산", "2026년 11월 정산"].map((u) => [u, "📊 2026-11 정산", "11월에 함께 쓴 돈 42,000원을 2명이 똑같이 나눴어요."]),
  ["10월 정산", "📊 2026-10 정산", "10월에는 정산할 지출이 없어요."],
  ["2025년 11월 정산", "📊 2025-11 정산", "2025년 11월에는 정산할 지출이 없어요."],
];
const SETTLE_JAN = [
  ...["정산", "이번 달 정산", "1월 정산"].map((u) => [u, "📊 2027-01 정산", "아직 정산할 지출이 없어요."]),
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
    for (const u of ["지난주 정산", "작년 정산"]) {
      const reply = await say(fx, u, { user: A, room, gap: 30 });
      calls[u] = reply.calls;
      check(() => eq(plain("방", reply.first), settleGuide(prev), `K7 [방 ${today}] ‘${u}’ 달마다 안내`), "K7");
      check(() => ok(reply.first.includes("@말해가계부"), `K7 [방 ${today}] ‘${u}’ 안내의 예시에 봇 부르기 (${head(reply.first)})`), "K7");
    }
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
    {
      const who = await start("k8", ["커피 4500원", "김밥 4000원"]);
      const bare = await say(fx, "이번 달 외식", who);
      await say(fx, "수정 01번", who);
      const before = mine(who);
      const inWindow = await say(fx, "이번 달 외식", who);
      check(() => eq(plain(where, inWindow.first), plain(where, bare.first), `K8 [${where}] 열린 수정 창의 ‘이번 달 외식’ = 창 없이 물은 답`), "K8");
      check(() => ok(!inWindow.text.includes("바꾸는 건가요") && inWindow.added.length === 0 && inWindow.changed.length === 0, `K8 [${where}] ‘이번 달 외식’ 이 수정 값이 되지 않는다 (${head(inWindow.first)})`), "K8");
      const yes = await say(fx, "네", who);
      check(() => eq(mine(who), before, `K8 [${where}] 뒤의 ‘네’ 도 기록을 바꾸지 않는다 (${head(yes.first)})`), "K8");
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
  for (const [outputs, want, label] of [
    [[{ textCard: { title: "01번 - 커피 / 5,000원 / - / 카페/간식", description: "💸 지출 저장했어요. (2026-12-07)" } }, { textCard: { title: "📅 지난주(11/30~12/6) 9,000원 · 1건", description: "많이 쓴 분류: 외식 9,000원" } }], true, "저장 카드 + 지난주 카드"],
    [[{ simpleText: { text: "👥 이 방의 공동 가계부예요." } }, { textCard: { title: "01번 - 커피 / 5,000원", description: "💸 지출 저장했어요." } }], true, "말풍선 + 저장 카드"],
    [[{ simpleText: { text: "✅ 새로 저장 2건 · 중복 저장 안 함 0건 · 합계 13,000원" } }], true, "새로 저장 2건"],
    [[{ simpleText: { text: "01번 - 커피 / 5,000원 · 💸 지출 저장했어요. (2026-12-07)" } }], true, "저장 말풍선(예전부터)"],
    [[{ simpleText: { text: "✅ 새로 저장 0건 · 중복 저장 안 함 2건 · 합계 0원" } }], false, "새로 저장 0건"],
    [[{ textCard: { title: "아직 저장하지 않았어요", description: "할인·쿠폰·포인트 금액이 함께 적혀 있어서 저장하지 않았어요." } }], false, "저장하지 않은 카드"],
  ]) check(() => eq(armed(outputs), want, `K12 반복 방지 켜짐 — ${label}`), "K12 단위");
  globalThis.__AB_KAKAO_REPEAT_GUARD?.clear?.();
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
    check(() => ok(resend.includes("서로 다른 구매라면 ‘별도 구매 추가 택시 9000원’처럼 원래 내용을 보내 후보를 확인해 주세요.") && !resend.includes("김밥 4000원’처럼"), `K12 [${where}] 여러 건 말의 예시는 첫 건 (${head(resend)})`), "K12");
    const sep = await say(fx, "별도 구매 추가 택시 9000원", { ...who, keep: true, gap: 20 });
    check(() => ok(firstLine(sep.first) === "같은 내용의 별도 구매 후보입니다. 아직 추가하지 않았어요." && sep.added.length === 0, `K12 [${where}] 예시대로 보낸 ‘별도 구매 추가 택시 9000원’ 은 후보 (${head(sep.first)})`), "K12");
  }
});

// ── 되묻기 길의 DB 호출: 모든 되묻기 < 가장 적은 한 건 저장(쓰기 0 은 위에서 봤다) ───────────────────────────────────────
for (const where of ["1:1", "방"]) {
  const ask = CALLS[where].ask.reduce((top, item) => (item[0] > top[0] ? item : top), [-1, ""]);
  const save = CALLS[where].save.reduce((low, item) => (item[0] < low[0] ? item : low), [Infinity, ""]);
  check(() => ok(CALLS[where].ask.length > 50 && CALLS[where].save.length > 50 && ask[0] < save[0], `되묻기 DB 호출 [${where}] 가장 많은 되묻기 ${ask[0]}(‘${ask[1]}’) < 가장 적은 저장 ${save[0]}(‘${save[1]}’)`), "호출");
}

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
