// 카카오 판 검사(2026-12-05 사용자 결정 다섯 가지 — 이 판). 금액·날짜 읽기는 넓히지 않았다(새 물음 꼴은 정확한 꼴만, 분류 이름은 그 가계부에 있는 이름과
// 정확히 같을 때만, 분류 끝말 규칙은 그대로, 바깥 AI 분류 없음). DB 구조·SQL·운영 변수는 바꾸지 않았다.
//  ① 기록 한 건 저장 답의 ‘이번 달 …’ 한 줄 = 그 분류의 이번 달 쓴 돈 / 예산 · 남은 돈(예산 없는 분류는 그 분류 누적). 숫자는 ‘남은예산’ 의 분류 줄과 같다.
//  ② ‘식비 얼마 썼어’·‘이번 달 식비’·‘식비 남은 예산’·‘지난달 식비 얼마 썼어’ 같은 정확한 꼴 + 그 가계부의 분류 이름 → 그 분류 한 장(세 줄).
//  ③ 기타지출로 저장한 한 건의 답에 분류 단추(이번 달 많이 쓴 분류 셋 — 없으면 외식·카페/간식·장보기). 단추 글에 메모 낱말이 들어 번호가 바뀌면 고치지 않는다.
//     지출의 분류를 고치면 메모의 낱말 하나를 그 분류의 가계부 키워드로 기억한다(다른 분류에서는 뺀다·30개 상한·잠금/쓰기 실패면 줄 없음).
//  ④ 음식 낱말 사전 보강(분류 규칙 1년 캐시 자산 주소만 새 번호).
//  ⑤ 1:1 좁은 자동 선택(검증 증거 폴더 K3-AUTOSELECT-NEXT.md 2절 여섯 가지 + 4절 #4): 활성 가계부 하나·소유자·방 흔적 없음·구성원 나 하나·지금 웹 로그인
//     식별 줄·고르기 흐름 없음·초대·연결 명령 아님 — 모두일 때만. 첫 기록은 방 연결과 같은 가계부 잠금을 INSERT 까지 쥔다. 그 밖은 앞 판의 ‘아직 저장하지 않았어요’.
// Codex 처음 검토(검사 P2 다섯): 외식·배달 누적(식비 예산 합계 / 외식만), 옛 단추(부분 일치·같은 메모·가계부 전환·자정 — 기록마다 바뀐 칸·키워드 쓰기 수), DB 호출을
// 뒤의 일(waitUntil)까지 센 뒤 푼다, 공용 분류기의 ‘라떼’·분류 표 없는 모드의 자체 키워드 ‘모모네’ 와 다음 기록, 열린 고르기 흐름의 ‘시작’·역할 강등·같은 가계부 다시
// 고르기(중첩 요청이 실제로 돌았는지 먼저 본다)를 더했다.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-05(토) 12:00 KST. 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import fs from "node:fs";
import * as runtime from "../src/index.js";
import { app, BASE, counter, fixture, intercept, putSetting, withClock, withoutRoomMention } from "./lib-audit-v22934.mjs";

const SIMPLE = await import(new URL("../src/modules/kakao/simple-commands.js", import.meta.url).href);
const EDIT = await import(new URL("../src/modules/kakao/edit-session-v4.js", import.meta.url).href);
const PARSER = await import(new URL("../src/modules/nlu/transaction-parser.js", import.meta.url).href);
const PAY = await import(new URL("../src/modules/settings/payment-assets.js", import.meta.url).href);
const HBC = await import(new URL("../src/modules/kakao/household-budget-commands.js", import.meta.url).href);
const MODULE_SOURCES = new URL("../src/modules/", import.meta.url);

const TODAY = "2026-12-05";
const MONTH = "2026-12";
const SECRET = "validate-v229162-kakao-secret";
const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home·house-trip 소유자 — 1:1 은 house-home 을 고른 상태로 둔다)
const WIFI = "kakao_login:2266"; // 픽스처 user-wifi(house-home 구성원)
const hex = (label) => crypto.createHash("sha256").update(`v229162-kakao-${label}`).digest("hex");
const ROOM = hex("room");
const { ok, eq, done } = counter("카카오 판(저장 답 분류 한 줄·분류 물음·기타지출 분류 단추와 키워드 기억·음식 낱말·1:1 좁은 자동 선택)");
const failures = [];
const check = (fn, label) => { try { fn(); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 400)}`); } };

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
const payloadFor = (utterance, { user, room = "", appUserId = "" }) => {
  const properties = { botUserKey: user, ...(appUserId ? { appUserId } : {}) };
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  return { bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] };
};
const textOf = (body) => (body?.template?.outputs || []).map((o) => o.simpleText?.text || [o.textCard?.title, o.textCard?.description].filter(Boolean).join("\n") || "").join("\n");
const isSupabase = (url) => url.pathname.startsWith("/rest/v1/");
async function say(fx, utterance, { user = BIN, room = "", appUserId = "" } = {}) {
  clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += 60_000;
  const jobs = [];
  // Codex 처음 검토(검사 P2): DB 호출은 답을 낸 뒤의 일(waitUntil — 관제·안내 쓰기 등)까지 센다. 그 일을 모두 기다린 뒤 finally 에서 계측을 푼다(예전에는 계측을 먼저
  // 풀고 기다려, 뒤의 호출이 한 요청의 바깥 요청 상한 50을 넘겨도 지났다). inlineCalls = 답을 낼 때까지, calls = 뒤의 일까지.
  let calls = 0, inlineCalls = 0, replied = false;
  const restore = intercept(async ({ url }) => { if (isSupabase(url)) { calls += 1; if (!replied) inlineCalls += 1; } return null; });
  let response, raw;
  try {
    response = await app.fetch(new Request(`${BASE}/skill`, {
      method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
      body: JSON.stringify(payloadFor(room ? `@말해가계부 ${utterance}` : utterance, { user, room, appUserId })),
    }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    raw = await response.text();
    replied = true;
    for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  } finally { restore(); }
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (_) {}
  // 1:1 은 바로가기(quickReplies), 단톡방은 같은 단추가 textCard 세로 버튼으로 나간다(보낼 글이 14자 안이면 이름 = 보낼 글). 단톡방 답의 봇 부르기·끝 한 줄은 뗀다.
  const cards = (parsed?.template?.outputs || []).flatMap((o) => o?.textCard?.buttons || []);
  const replies = [...(parsed?.template?.quickReplies || []), ...cards];
  return {
    text: parsed ? (room ? withoutRoomMention(textOf(parsed)) : textOf(parsed)) : String(raw || "").slice(0, 300),
    buttons: replies.map((q) => `${q.label}→${q.action === "mention" ? "(봇 부르기)" : q.messageText ?? q.webLinkUrl ?? ""}`),
    result: response.headers.get("x-accountbook-nlu-result") || "",
    calls,
    inlineCalls,
  };
}
const head = (text = "") => String(text).replace(/\n/g, "⏎").slice(0, 160);
const view = (r) => `${r.household_id}|${String(r.transaction_date)}|${Number(r.amount)}|${r.type === "income" ? "i" : "e"}|${r.category}`;
const ids = (fx) => new Set(fx.db.transactions.map((r) => r.id));
const added = (fx, before) => fx.db.transactions.filter((r) => !before.has(r.id)).map(view);
const settingOf = (fx, key) => fx.db.accountbook_settings.find((r) => r.key === key)?.value;
const dropSetting = (fx, key) => { fx.db.accountbook_settings = fx.db.accountbook_settings.filter((r) => r.key !== key); };
const selectionOf = (fx, userId) => settingOf(fx, `kakao_selected_household_v2251:${userId}`);
const markOf = (fx, userId) => settingOf(fx, `kakao_auto_selected_v229162:${userId}`);
const anyMark = (fx) => fx.db.accountbook_settings.some((r) => String(r.key).startsWith("kakao_auto_selected_v229162:"));
const keywordsOf = (fx, hid = "house-home") => { try { return JSON.parse(settingOf(fx, `category_keywords:${hid}`) || "{}"); } catch (_) { return {}; } };
const usageLine = (text = "") => String(text).split("\n").find((line) => /^(?:📊|⚠️|🚨) (?:이번 달|지난달) /.test(line)) || "";
let txSeq = 0;
const addTx = (fx, { hid = "house-home", user = "user-bin", date, amount, category, memo = "", type = "expense", createdAt = `${date}T01:00:00.000Z` }) => {
  txSeq += 1;
  fx.db.transactions.push({ id: `tx-v162-${String(txSeq).padStart(5, "0")}`, household_id: hid, user_id: user, transaction_date: date, type, amount, category, memo, payment_method: "", source: "web", raw_text: memo, created_at: createdAt });
};
const addBudget = (fx, category, amount, { hid = "house-home", month = MONTH } = {}) => {
  fx.db.accountbook_budgets.push({ id: `budget-v162-${hid}-${month}-${category}`, household_id: hid, month, category, amount, created_at: "2026-12-01T00:00:00.000Z" });
};
// 사용자 분류: 분류 표가 있는 모드는 표 줄로, 없는 모드(운영)는 설정 줄로 읽는다 — 두 곳에 같이 둔다.
const addCustomCategories = (fx, list, hid = "house-home") => {
  list.forEach(([name, type], index) => fx.db.accountbook_categories.push({ id: `cat-v162-${hid}-${index}`, household_id: hid, name, type, sort_order: 100 + index, created_at: "2026-12-01T00:00:00.000Z" }));
  putSetting(fx, `custom_categories:${hid}`, JSON.stringify(list.map(([name, type], index) => ({ id: `cat-v162-${hid}-${index}`, household_id: hid, name, type, sort_order: 100 + index }))));
};
const scene = (task, { selectBin = true, today = TODAY } = {}) => withClock(today, () => fixture(async (fx) => {
  resetIsolateState();
  fx.env.KAKAO_SKILL_SECRET = SECRET;
  if (selectBin) putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  try { return await task(fx); } finally { resetIsolateState(); }
}));
const linkRoom = async (fx, room = ROOM) => {
  const linked = await say(fx, "단톡방 연결 HOME2265", { room });
  check(() => ok(linked.text.includes("단톡방 연결 완료"), `방 연결(준비) (${head(linked.text)})`), "준비");
};

const TEXT = {
  notSaved: "아직 저장하지 않았어요. 아래에서 가계부를 고른 뒤 다시 보내 주세요.",
  choiceTitle: "카카오 챗봇 계정에서 사용할 가계부를 선택해 주세요.",
  shifted: "번호가 바뀌었어요. ‘오늘기록’ 에서 번호를 확인해 주세요.",
  full: "키워드가 가득 차 기억하지 못했어요. 웹 ‘분류·키워드’ 에서 정리해 주세요.",
  remember: (word, topic, category, ro) => `다음부터 ‘${word}’${topic} ${category}${ro} 넣을게요. 웹 ‘분류·키워드’ 에서 바꿀 수 있어요.`,
  capped: "이번 달 기록이 많아 웹 가계부에서 확인해 주세요.",
  readFailed: "지금은 지출을 불러오지 못했어요. 잠시 후 다시 물어봐 주세요.",
  recordOnly: "구성원 권한을 ‘기록만’으로 정해 기록을 고치거나 지울 수 없어요.",
};
const NOT_SAVED_HEAD = `${TEXT.notSaved}\n\n${TEXT.choiceTitle}`;
const ASK_BUTTONS = ["남은예산→남은예산", "이번달요약→이번달요약"];

// ── ① 저장 답의 분류 한 줄 ───────────────────────────────────────────────────────────────────────────────────────────────
// 식비 예산 + 이번 달 외식·배달(식비 예산이 덮는 이름) — ‘떡볶이’ 는 외식으로 저장된다.
const foodMonth = (fx, [eatOut, delivery]) => {
  addTx(fx, { date: "2026-12-01", amount: eatOut, category: "외식", memo: "회식" });
  addTx(fx, { date: "2026-12-02", amount: delivery, category: "배달", memo: "배민 치킨" });
};
for (const [label, budget, month, expected] of [
  ["(a) 분류 예산 안", 300000, [33000, 23000], "📊 이번 달 식비 62,000원 / 300,000원 · 238,000원 남음 (21%)"],
  ["(a) 85% 이상 ⚠️", 70000, [33000, 23000], "⚠️ 이번 달 식비 62,000원 / 70,000원 · 8,000원 남음 (89%)"],
  ["(a) 넘김 🚨", 50000, [28000, 20000], "🚨 이번 달 식비 54,000원 / 50,000원 · 4,000원 넘었어요 (108%)"],
]) {
  for (const room of [false, true]) {
    await scene(async (fx) => {
      addBudget(fx, "식비", budget);
      foodMonth(fx, month);
      if (room) await linkRoom(fx);
      const before = ids(fx);
      const reply = await say(fx, "떡볶이 6000원", room ? { room: ROOM } : {});
      const where = room ? "방" : "1:1";
      check(() => eq(JSON.stringify(added(fx, before)), JSON.stringify([`house-home|${TODAY}|6000|e|외식`]), `① ${label} ${where} 저장(준비)`), `① ${label}`);
      check(() => eq(usageLine(reply.text), expected, `① ${label} ${where} 한 줄 (${head(reply.text)})`), `① ${label}`);
      if (!room && budget === 300000) {
        // 숫자는 ‘남은예산’ 의 분류 줄과 같다(같은 계산 — budgetSummary 의 분류 줄).
        const status = await say(fx, "남은예산");
        check(() => ok(status.text.includes("• 식비: 62,000원 사용 / 238,000원 남음 · 21%"), `① ${label} ‘남은예산’ 분류 줄과 같은 숫자 (${head(status.text)})`), `① ${label}`);
        const balance = await say(fx, "잔액");
        check(() => eq(balance.text, status.text, `① ${label} ‘잔액’ = ‘남은예산’ (그대로)`), `① ${label}`);
      }
    });
  }
}
for (const [label, setup, utterance, expected] of [
  ["(a) 자기 분류 예산", (fx) => addBudget(fx, "카페/간식", 100000), "커피 4500원", "📊 이번 달 카페/간식 4,500원 / 100,000원 · 95,500원 남음 (5%)"],
  ["(b) 전체 예산만", (fx) => { addBudget(fx, "__total", 300000); addTx(fx, { date: "2026-12-01", amount: 57500, category: "교통", memo: "주유" }); }, "커피 4500원", "📊 이번 달 카페/간식 4,500원 · 전체 예산 238,000원 남음 (21%)"],
  ["(c) 분류 예산이 이 분류를 덮지 않음", (fx) => addBudget(fx, "식비", 300000), "커피 4500원", "📊 이번 달 카페/간식 4,500원 · 1건 (예산 없음)"],
  ["(d) 그 달 예산 없음", () => {}, "커피 4500원", "📊 이번 달 카페/간식 4,500원 · 1건"],
  ["(d) 같은 분류 둘째 기록", (fx) => addTx(fx, { date: "2026-12-03", amount: 5500, category: "카페/간식", memo: "라떼" }), "커피 4500원", "📊 이번 달 카페/간식 10,000원 · 2건"],
  ["수입은 그대로", () => {}, "수입 용돈 5만원", "📊 이번 달 수입 50,000원"],
]) {
  for (const room of [false, true]) {
    await scene(async (fx) => {
      setup(fx);
      if (room) await linkRoom(fx);
      const reply = await say(fx, utterance, room ? { room: ROOM } : {});
      check(() => eq(usageLine(reply.text), expected, `① ${label} ${room ? "방" : "1:1"} (${head(reply.text)})`), `① ${label}`);
    });
  }
}
// Codex 처음 검토(P1·검사 P2): 같은 외식·배달 기록을 두고 — 식비 예산이 있으면 그 예산의 합계(‘남은예산’ 의 식비 줄과 같은 값), 예산이 외식을 덮지 않으면(전체 예산만·
// 예산 없음) 외식 기록만 더한다(옛 ‘외식’ 예산 행을 배달·편의점으로 펼치는 규칙을 거래 누적에 쓰지 않는다 — 예전에는 예산 없는 달의 외식 한 줄에 배달이 섞였다).
// ‘외식 얼마 썼어’ 도 같다. 묶음 분류(식비)를 물으면 그 아래 분류(외식·배달·편의점)까지 더하고, ‘배달 얼마 썼어’ 는 배달만이다.
const eatOutDelivery = (fx) => {
  addTx(fx, { date: "2026-12-01", amount: 12000, category: "외식", memo: "점심" });
  addTx(fx, { date: "2026-12-02", amount: 23000, category: "배달", memo: "배민" });
};
for (const [label, setup, line, eatOutAsk, foodAsk] of [
  ["식비 예산", (fx) => addBudget(fx, "식비", 300000), "📊 이번 달 식비 41,000원 / 300,000원 · 259,000원 남음 (14%)",
    "📊 이번 달 외식 18,000원 · 2건\n식비 예산 300,000원 · 259,000원 남음 (14%)", "📊 이번 달 식비 41,000원 · 3건\n예산 300,000원 · 259,000원 남음 (14%)\n배달 23,000원 · 외식 18,000원"],
  ["전체 예산만", (fx) => addBudget(fx, "__total", 300000), "📊 이번 달 외식 18,000원 · 전체 예산 259,000원 남음 (14%)",
    "📊 이번 달 외식 18,000원 · 2건\n전체 예산 300,000원 · 259,000원 남음 (14%)", "📊 이번 달 식비 41,000원 · 3건\n전체 예산 300,000원 · 259,000원 남음 (14%)\n배달 23,000원 · 외식 18,000원"],
  ["예산 없음", () => {}, "📊 이번 달 외식 18,000원 · 2건",
    "📊 이번 달 외식 18,000원 · 2건\n예산 없음", "📊 이번 달 식비 41,000원 · 3건\n예산 없음\n배달 23,000원 · 외식 18,000원"],
]) {
  for (const room of [false, true]) {
    await scene(async (fx) => {
      setup(fx);
      eatOutDelivery(fx);
      if (room) await linkRoom(fx);
      const opts = room ? { room: ROOM } : {};
      const where = room ? "방" : "1:1";
      const saved = await say(fx, "떡볶이 6000원", opts);
      check(() => eq(usageLine(saved.text), line, `① 외식·배달 ${label} ${where} 저장 답 한 줄 (${head(saved.text)})`), `① eat-out ${label}`);
      const eatOut = await say(fx, "외식 얼마 썼어", opts);
      check(() => eq(eatOut.text, eatOutAsk, `② 외식·배달 ${label} ${where} ‘외식 얼마 썼어’ — 외식만 (${head(eatOut.text)})`), `② eat-out ${label}`);
      const food = await say(fx, "식비 얼마 썼어", opts);
      check(() => eq(food.text, foodAsk, `② 외식·배달 ${label} ${where} ‘식비 얼마 썼어’ — 묶음 분류는 아래 분류까지 (${head(food.text)})`), `② eat-out ${label}`);
      const delivery = await say(fx, "배달 얼마 썼어", opts);
      check(() => ok(delivery.text.startsWith("📊 이번 달 배달 23,000원 · 1건\n"), `② 외식·배달 ${label} ${where} ‘배달 얼마 썼어’ — 배달만 (${head(delivery.text)})`), `② eat-out ${label}`);
    });
  }
}
// 환불 차감: 연결한 환불(환불 연결 플래그가 켜진 곳)은 그 분류의 쓴 돈에서 뺀다 — 한 줄·‘남은예산’ 의 분류 줄·분류 물음이 같은 숫자다.
// 연결 표의 환불·지출 끼워 읽기(PostgREST embed)는 픽스처에 없어 여기서 답한다(validate-v229148-first-record 의 같은 꼴).
const REFUND_TX_COLS = ["id", "household_id", "user_id", "type", "amount", "category", "transaction_date"];
const EXPENSE_TX_COLS = ["id", "household_id", "user_id", "type", "amount", "category", "memo", "raw_text", "transaction_date"];
const withRefundLink = (fx) => {
  fx.env.REFUND_LINKS_ENABLED = "1";
  addTx(fx, { date: "2026-12-01", amount: 33000, category: "외식", memo: "회식" });
  const expenseId = fx.db.transactions[fx.db.transactions.length - 1].id;
  addTx(fx, { date: "2026-12-02", amount: 23000, category: "배달", memo: "배민 치킨" });
  addTx(fx, { date: "2026-12-03", amount: 5000, category: "환급", memo: "회식 환불", type: "income" });
  const refundId = fx.db.transactions[fx.db.transactions.length - 1].id;
  fx.db.accountbook_refund_links = [{ id: "link-v162-refund", household_id: "house-home", expense_id: expenseId, refund_id: refundId, amount: 5000, created_by: "user-bin", created_at: "2026-12-03T13:00:00.000Z" }];
  const txById = (id) => fx.db.transactions.find((row) => String(row.id) === String(id)) || null;
  const pickCols = (row, cols) => (row ? Object.fromEntries(cols.map((col) => [col, row[col] ?? null])) : null);
  return intercept(async ({ url, method }) => {
    if (url.pathname !== "/rest/v1/accountbook_refund_links" || method !== "GET" || !String(url.searchParams.get("select") || "").includes("refund:transactions!")) return null;
    const filters = url.searchParams.getAll("refund.transaction_date");
    const gte = filters.find((v) => v.startsWith("gte."))?.slice(4) || "", lt = filters.find((v) => v.startsWith("lt."))?.slice(3) || "";
    const rows = fx.db.accountbook_refund_links.map((l) => ({ l, refund: txById(l.refund_id), expense: txById(l.expense_id) }))
      .filter(({ refund }) => refund && (!gte || refund.transaction_date >= gte) && (!lt || refund.transaction_date < lt))
      .map(({ l, refund, expense }) => ({ id: l.id, household_id: l.household_id, expense_id: l.expense_id, refund_id: l.refund_id, amount: l.amount, created_at: l.created_at, refund: pickCols(refund, REFUND_TX_COLS), expense: pickCols(expense, EXPENSE_TX_COLS) }));
    return new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } });
  });
};
for (const room of [false, true]) {
  await scene(async (fx) => {
    addBudget(fx, "식비", 300000);
    const stop = withRefundLink(fx);
    try {
      if (room) await linkRoom(fx);
      const where = room ? "방" : "1:1";
      const reply = await say(fx, "떡볶이 6000원", room ? { room: ROOM } : {});
      check(() => eq(usageLine(reply.text), "📊 이번 달 식비 57,000원 / 300,000원 · 243,000원 남음 (19%)", `① 환불 차감 ${where} 한 줄 (${head(reply.text)})`), "① refund");
      if (!room) {
        const status = await say(fx, "남은예산");
        check(() => ok(status.text.includes("• 식비: 57,000원 사용 / 243,000원 남음 · 19%"), `① 환불 차감 ‘남은예산’ 분류 줄과 같은 숫자 (${head(status.text)})`), "① refund");
        const ask = await say(fx, "식비 얼마 썼어");
        check(() => eq(ask.text, "📊 이번 달 식비 57,000원 · 3건\n예산 300,000원 · 243,000원 남음 (19%)\n외식 34,000원 · 배달 23,000원", `② 환불 차감 분류 한 장 (${head(ask.text)})`), "① refund");
      }
    } finally { stop(); }
  });
}
// 붙이지 않는 답(앞 판과 같은 조건): 여러 건 · 다른 달 날짜 · 1:1 첫 기록(가계부를 막 만든 답).
await scene(async (fx) => {
  addBudget(fx, "식비", 300000);
  for (const [label, utterance, opts] of [
    ["여러 건", "커피 4500원\n김밥 3000원", {}],
    ["다른 달 날짜", "11월 30일 커피 4500원", {}],
    ["1:1 첫 기록(가계부 만들기)", "커피 4500원", { user: hex("first-record") }],
  ]) {
    const before = ids(fx);
    const reply = await say(fx, utterance, opts);
    check(() => ok(added(fx, before).length >= 1, `① 붙이지 않음 ${label} — 저장은 됨(준비) (${head(reply.text)})`), `① none ${label}`);
    check(() => eq(usageLine(reply.text), "", `① 붙이지 않음 ${label} (${head(reply.text)})`), `① none ${label}`);
  }
});

// ── ② 분류 물음 ────────────────────────────────────────────────────────────────────────────────────────────────────
const askMonth = (fx) => {
  addBudget(fx, "식비", 300000);
  addTx(fx, { date: "2026-12-01", amount: 12000, category: "외식", memo: "점심" });
  addTx(fx, { date: "2026-12-02", amount: 23000, category: "배달", memo: "배민" });
  addTx(fx, { date: "2026-11-10", amount: 40000, category: "외식", memo: "가족 외식" });
};
const FOOD_ASK = "📊 이번 달 식비 35,000원 · 2건\n예산 300,000원 · 265,000원 남음 (12%)\n배달 23,000원 · 외식 12,000원";
const FOOD_FORMS = [
  "식비 얼마 썼어", "식비 얼마 썼지", "식비 얼마 썼나", "식비 얼마 나갔어", "식비 얼마 썼어?", "식비 얼마나 썼어요",
  "이번 달 식비", "이번달 식비", "이번 달 식비 얼마 썼어",
  "식비 얼마 남았어", "식비 얼마 남았나", "식비 남은 예산", "식비 남은예산", "식비 예산 얼마 남았어",
];
for (const room of [false, true]) {
  await scene(async (fx) => {
    askMonth(fx);
    if (room) await linkRoom(fx);
    const opts = room ? { room: ROOM } : {};
    const where = room ? "방" : "1:1";
    for (const form of FOOD_FORMS) {
      const before = ids(fx);
      const reply = await say(fx, form, opts);
      check(() => eq(reply.text, FOOD_ASK, `② ${where} ‘${form}’ → 식비 한 장 (${head(reply.text)})`), `② ${form}`);
      check(() => ok(ASK_BUTTONS.every((b) => reply.buttons.includes(b)), `② ${where} ‘${form}’ 단추 남은예산·이번달요약 (${reply.buttons.join(" / ")})`), `② ${form}`);
      check(() => eq(added(fx, before).length, 0, `② ${where} ‘${form}’ 기록하지 않음`), `② ${form}`);
      check(() => eq(reply.result, "ok", `② ${where} ‘${form}’ 결과 머리 ok`), `② ${form}`);
    }
    const eatOut = await say(fx, "외식 얼마 썼어", opts);
    check(() => eq(eatOut.text, "📊 이번 달 외식 12,000원 · 1건\n식비 예산 300,000원 · 265,000원 남음 (12%)", `② ${where} 상위 분류 예산(식비)이 덮는 외식 (${head(eatOut.text)})`), "② 외식");
    const last = await say(fx, "지난달 식비 얼마 썼어", opts);
    check(() => eq(last.text, "📊 지난달 식비 40,000원 · 1건\n예산 없음\n외식 40,000원", `② ${where} 지난달 (${head(last.text)})`), "② 지난달");
    check(() => ok(["지난달 요약→지난달 요약", "이번달요약→이번달요약"].every((b) => last.buttons.includes(b)), `② ${where} 지난달 단추 (${last.buttons.join(" / ")})`), "② 지난달");
    const lastSpaced = await say(fx, "지난 달 식비 얼마 썼어", opts);
    check(() => eq(lastSpaced.text, last.text, `② ${where} ‘지난 달’ 띄어 씀도 같다`), "② 지난달");
    const cafe = await say(fx, "카페/간식 얼마 썼어", opts);
    check(() => eq(cafe.text, "📊 이번 달 카페/간식 0원 · 0건\n예산 없음", `② ${where} 기록 없는 기본 분류 (${head(cafe.text)})`), "② 카페");
  });
}
// 사용자 분류(지출)는 이름이 정확히 같을 때만, 수입 분류·기간 말·명령 낱말은 예전 길. 같은 이름의 사용자 분류가 있어도 ‘이번 달 요약·정산·기록’ 은 그 명령이다.
await scene(async (fx) => {
  askMonth(fx);
  addTx(fx, { date: "2026-12-03", amount: 18000, category: "반려동물", memo: "사료" });
  // 같은 기록으로 사용자 분류를 넣기 전에 받은 답(기준)과 넣은 뒤의 답이 같아야 한다.
  const KEEP_ASKS = ["이번 달 요약", "이번 달 기록", "이번 달 정산", "이번 달 얼마 썼어", "얼마나 썼어", "커피 얼마 나갔어"];
  const refs = new Map();
  // 한 번만 붙는 안내(바로 열기 등)를 먼저 쓰고 두 번째 답을 기준으로 둔다.
  for (const utterance of KEEP_ASKS) { await say(fx, utterance); refs.set(utterance, await say(fx, utterance)); }
  addCustomCategories(fx, [["반려동물", "expense"], ["요약", "expense"], ["정산", "expense"], ["기록", "expense"], ["부업", "income"]]);
  const pet = await say(fx, "반려동물 얼마 썼어");
  check(() => eq(pet.text, "📊 이번 달 반려동물 18,000원 · 1건\n예산 없음", `② 사용자 분류 (${head(pet.text)})`), "② 사용자 분류");
  for (const [utterance, label] of [
    ["이번 달 요약", "같은 이름 사용자 분류 ‘요약’ 이 있어도 이번 달 요약"],
    ["이번 달 기록", "같은 이름 사용자 분류 ‘기록’ 이 있어도 이번 달 기록"],
    ["이번 달 정산", "같은 이름 사용자 분류 ‘정산’ 이 있어도 이번 달 정산"],
    ["이번 달 얼마 썼어", "이번 달 얼마 썼어 = 요약(그대로)"],
    ["얼마나 썼어", "얼마나 썼어 = 요약(그대로)"],
    ["커피 얼마 나갔어", "분류 이름이 아닌 ‘커피’ = 요약(그대로)"],
  ]) {
    const reply = await say(fx, utterance);
    const ref = refs.get(utterance);
    check(() => ok(!reply.text.startsWith("📊 이번 달 요약\n") || ref.text.startsWith("📊 이번 달 요약\n"), `② ${label} — 기준 답 꼴 (${head(ref.text)})`), `② keep ${utterance}`);
    check(() => eq(reply.text, ref.text, `② ${label} (${head(reply.text)} ≠ 기준 ${head(ref.text)})`), `② keep ${utterance}`);
  }
  for (const utterance of ["부업 얼마 썼어", "급여 얼마 썼어", "식 얼마 썼어", "식비들 얼마 썼어", "식비랑 외식 얼마 썼어", "반려 얼마 썼어", "식비 5000원 얼마 썼어", "식비 외식 얼마 썼어", "반려동물 사료 얼마 썼어", "다음달 식비 얼마 썼어"]) {
    const reply = await say(fx, utterance);
    check(() => ok(!/^(?:📊|⚠️|🚨) (?:이번 달|지난달) .+ [\d,]+원 · \d+건\n/.test(reply.text), `② 분류 물음 아님 ‘${utterance}’ (${head(reply.text)})`), `② not ${utterance}`);
  }
  for (const utterance of ["남은예산", "잔액"]) {
    const reply = await say(fx, utterance);
    check(() => ok(reply.text.startsWith("💰 2026-12 예산 현황"), `② ‘${utterance}’ 는 예산 현황(그대로) (${head(reply.text)})`), `② keep ${utterance}`);
  }
  const budgetSet = await say(fx, "식비 예산 50만원");
  check(() => ok(budgetSet.text.startsWith("✅ 2026-12 식비 예산을 설정했어요."), `② ‘식비 예산 50만원’ 은 예산 설정(그대로) (${head(budgetSet.text)})`), "② keep budget");
});
// Codex 처음 검토(P2): 분류 이름에 띄어쓰기가 있어도(웹에서 80자까지) 고정 물음 부분을 뗀 나머지 전체가 그 가계부 분류 이름과 정확히 같으면 그 분류 한 장이다.
// 이름이 아닌 여러 낱말(‘반려동물 사료’)·기간·명령 낱말이 든 말은 예전 길(요약).
await scene(async (fx) => {
  addCustomCategories(fx, [["반려동물 병원비", "expense"], ["아이 학원비 지원", "expense"]]);
  addTx(fx, { date: "2026-12-02", amount: 30000, category: "반려동물 병원비", memo: "예방접종" });
  addTx(fx, { date: "2026-11-12", amount: 45000, category: "반려동물 병원비", memo: "검진" });
  const PET = "📊 이번 달 반려동물 병원비 30,000원 · 1건\n예산 없음";
  for (const form of ["반려동물 병원비 얼마 썼어", "반려동물  병원비 얼마 썼어?", "이번 달 반려동물 병원비", "이번 달 반려동물 병원비 얼마 썼어", "반려동물 병원비 남은 예산", "반려동물 병원비 얼마 남았어"]) {
    const reply = await say(fx, form);
    check(() => eq(reply.text, PET, `② 띄어 쓴 분류 이름 ‘${form}’ (${head(reply.text)})`), "② spaced");
    check(() => eq(reply.result, "ok", `② 띄어 쓴 분류 이름 ‘${form}’ 결과 머리 ok`), "② spaced");
  }
  const last = await say(fx, "지난달 반려동물 병원비 얼마 썼어");
  check(() => eq(last.text, "📊 지난달 반려동물 병원비 45,000원 · 1건\n예산 없음", `② 띄어 쓴 분류 이름 지난달 (${head(last.text)})`), "② spaced");
  const three = await say(fx, "아이 학원비 지원 얼마 썼어");
  check(() => eq(three.text, "📊 이번 달 아이 학원비 지원 0원 · 0건\n예산 없음", `② 세 낱말 분류 이름 (${head(three.text)})`), "② spaced");
});
// 1,000행이면 숫자 대신 웹 안내, 읽기 실패는 다시 물어 달라는 답(결과 머리 error).
await scene(async (fx) => {
  for (let i = 0; i < 1000; i += 1) addTx(fx, { date: `2026-12-0${1 + (i % 4)}`, amount: 1000, category: "외식", memo: `점심${i}` });
  const reply = await say(fx, "식비 얼마 썼어");
  check(() => eq(reply.text, TEXT.capped, `② 1,000행 → 웹 안내 (${head(reply.text)})`), "② capped");
  check(() => ok(ASK_BUTTONS.every((b) => reply.buttons.includes(b)), "② 1,000행 단추"), "② capped");
});
await scene(async (fx) => {
  askMonth(fx);
  const restore = intercept(async ({ url, method }) => method === "GET" && url.pathname.endsWith("/transactions") && url.search.includes("gte.2026-12-01")
    ? new Response(JSON.stringify({ message: "qa read failure" }), { status: 503, headers: { "content-type": "application/json" } }) : null);
  let reply;
  try { reply = await say(fx, "식비 얼마 썼어"); } finally { restore(); }
  check(() => eq(reply.text, TEXT.readFailed, `② 읽기 실패 (${head(reply.text)})`), "② read failed");
  check(() => eq(reply.result, "error", "② 읽기 실패 결과 머리 error"), "② read failed");
});
// 조회 전용 구성원도 물을 수 있다(읽기 명령). 기록은 그대로 막힌다.
await scene(async (fx) => {
  askMonth(fx);
  await linkRoom(fx);
  await say(fx, "커피 4500원", { user: WIFI, room: ROOM });
  const member = fx.db.household_members.find((m) => m.household_id === "house-home" && m.user_id === "user-wifi");
  member.role = "viewer";
  const reply = await say(fx, "식비 얼마 썼어", { user: WIFI, room: ROOM });
  check(() => ok(reply.text.startsWith("📊 이번 달 식비 35,000원 · 2건"), `② 조회 전용도 분류 물음 (${head(reply.text)})`), "② viewer");
});
// 물음 꼴(모듈): 정확한 꼴만. 금액이 든 말·두 낱말·꼬리가 다른 말은 아니다.
{
  const parse = (t) => { const r = SIMPLE.parseKakaoCategoryAskV229162(t); return r ? `${r.category}|${r.month}` : null; };
  for (const [text, expected] of [
    ["식비 얼마 썼어", "식비|this"], ["지난달 식비 얼마 썼어", "식비|last"], ["지난 달 식비 얼마 나갔어", "식비|last"], ["이번 달 식비", "식비|this"],
    ["식비 남은 예산", "식비|this"], ["식비 예산 얼마 남았어", "식비|this"], ["식비 얼마 남았나", "식비|this"], ["카페/간식 얼마 썼어요?", "카페/간식|this"],
    ["식비 얼마 썼어 5000원", null], ["식비 3만원 얼마 썼어", null], ["얼마 썼어", null], ["이번 달 얼마 썼어", null], ["식비 얼마", null], ["식비 썼어", null],
    // 여러 낱말 후보(Codex 처음 검토 P2): 이름인지는 부르는 곳이 그 가계부 분류와 정확히 대조한다(없으면 예전 길 — 위 ‘분류 물음 아님’ 장면).
    ["식비 외식 얼마 썼어", "식비 외식|this"], ["반려동물 병원비 얼마 썼어", "반려동물 병원비|this"], ["반려동물   병원비 얼마 썼어", "반려동물 병원비|this"],
    ["이번 달 반려동물 병원비", "반려동물 병원비|this"], ["반려동물 병원비 남은 예산", "반려동물 병원비|this"], ["지난달 반려동물 병원비 얼마 썼어", "반려동물 병원비|last"],
    ["갑 을 병 정 무 기 경 신 얼마 썼어", "갑 을 병 정 무 기 경 신|this"], ["갑 을 병 정 무 기 경 신 임 얼마 썼어", null], [`${"가".repeat(81)} 얼마 썼어`, null],
    ["이번 달 요약 보여줘", null], ["지난달 기록 보여줘", null], ["이번 달 얼마나 썼어", null], ["오늘 식비 얼마 썼어", null], ["식비 예산 얼마 썼어", null],
    ["지난달 식비", null], ["다음달 식비 얼마 썼어", null], ["다음 달 식비 얼마 썼어", null], ["내달 식비 얼마 썼어", null], ["식비 남았어", null], ["식비 예산", null], ["5월 식비 얼마 썼어", null],
    ["만원 얼마 썼어", null], ["삼천원 얼마 썼어", null], ["이번 달 오천원", null],
  ]) check(() => eq(parse(text), expected, `② 물음 꼴 ‘${text}’`), "② forms");
}

// ── ③ 기타지출 답의 분류 단추와 키워드 기억 ─────────────────────────────────────────────────────────────────────────────
const catButtons = (reply) => reply.buttons.filter((b) => /분류 \S+$/.test(b));
// Codex 처음 검토(P1·검사 P2): 옛 단추를 누른 요청이 바꾼 기록(칸 하나라도)과 키워드 쓰기(키워드 표·사용자 분류 목록) 수를 센다.
const rowsById = (fx) => new Map(fx.db.transactions.map((r) => [String(r.id), JSON.stringify(r)]));
const changedIds = (fx, before) => [...rowsById(fx)].filter(([id, json]) => before.get(id) !== json).map(([id]) => id);
const sendOf = (reply, label) => (reply.buttons.find((b) => b.startsWith(`${label}→`)) || "").slice(label.length + 1);
const pressOld = async (fx, text, opts = {}) => {
  const before = rowsById(fx);
  const keywordsBefore = JSON.stringify(keywordsOf(fx));
  let writes = 0;
  const stop = intercept(async ({ url, method, init }) => {
    if (method !== "GET" && url.pathname.endsWith("/accountbook_settings") && /category_keywords|custom_categories/.test(String(init?.body || "") + decodeURIComponent(url.search))) writes += 1;
    return null;
  });
  let reply;
  try { reply = await say(fx, text, opts); } finally { stop(); }
  return { reply, changed: changedIds(fx, before), writes, keywordsSame: JSON.stringify(keywordsOf(fx)) === keywordsBefore };
};
await scene(async (fx) => {
  addTx(fx, { date: "2026-12-01", amount: 30000, category: "외식", memo: "회식" });
  addTx(fx, { date: "2026-12-02", amount: 9000, category: "카페/간식", memo: "카페" });
  addTx(fx, { date: "2026-12-03", amount: 5000, category: "교통", memo: "버스" });
  const first = await say(fx, "모모네 13000원");
  check(() => ok(first.text.startsWith("01번 - 모모네 / 13,000원 / - / 기타지출"), `③ 기타지출 저장(준비) (${head(first.text)})`), "③ top");
  check(() => eq(JSON.stringify(first.buttons.slice(0, 3)), JSON.stringify(["외식→12월 5일 수정 01번 모모네 분류 외식", "카페/간식→12월 5일 수정 01번 모모네 분류 카페/간식", "교통→12월 5일 수정 01번 모모네 분류 교통"]),
    `③ 이번 달 많이 쓴 분류 셋이 맨 앞(1:1 단추는 오늘 기록도 날짜를 넣는다 — Codex 처음 검토 P1) (${first.buttons.join(" / ")})`), "③ top");
  check(() => ok(first.buttons.length > 3 && first.buttons.slice(3).every((b) => !/분류 \S+$/.test(b)), `③ 분류 단추 뒤에 요약 단추 (${first.buttons.join(" / ")})`), "③ top");
  const edited = await say(fx, sendOf(first, "외식"));
  check(() => ok(edited.text.includes("01번 분류를 '외식'으로 변경했어요"), `③ 단추 → 분류 바꿈 (${head(edited.text)})`), "③ edit");
  check(() => ok(edited.text.endsWith(TEXT.remember("모모네", "는", "외식", "으로")), `③ 기억 한 줄 (${head(edited.text)})`), "③ edit");
  check(() => eq(fx.db.transactions.find((r) => r.memo === "모모네")?.category, "외식", "③ 기록 분류 = 외식"), "③ edit");
  check(() => ok((keywordsOf(fx)["expense::외식"] || []).includes("모모네"), `③ 키워드 expense::외식 에 ‘모모네’ (${JSON.stringify(keywordsOf(fx))})`), "③ edit");
  const next = await say(fx, "모모네 14000원");
  check(() => ok(next.text.startsWith("02번 - 모모네 / 14,000원 / - / 외식"), `③ 다음 같은 말은 외식 (${head(next.text)})`), "③ next");
  check(() => eq(catButtons(next).length, 0, `③ 기타지출이 아니면 분류 단추 없음 (${next.buttons.join(" / ")})`), "③ next");
  // 이미 다른 분류(외식)인 기록에 단추 꼴 글을 보내면 고치지 않고 보통 명령을 알려 준다(Codex 처음 검토 P1 — 단추는 아직 기타지출인 그 기록만 고친다).
  const guardedOther = await pressOld(fx, "수정 02번 모모네 분류 카페/간식");
  check(() => eq(guardedOther.reply.text, "02번 - 모모네 / 14,000원 / - / 외식\n지금 ‘외식’ 분류라 바꾸지 않았어요. 바꾸려면 ‘수정 02번 분류 카페/간식’ 라고 보내 주세요.",
    `③ 이미 다른 분류면 단추 꼴 글로 고치지 않음 (${head(guardedOther.reply.text)})`), "③ overlap");
  check(() => ok(guardedOther.reply.result === "clarify" && !guardedOther.changed.length && !guardedOther.writes && guardedOther.keywordsSame,
    `③ 이미 다른 분류 → 되묻기(${guardedOther.reply.result})·바뀐 기록 ${guardedOther.changed.length}·키워드 쓰기 ${guardedOther.writes}`), "③ overlap");
  // 겹침: 같은 낱말을 다른 분류로 고치면 앞 분류에서 빼고 새 분류에 넣는다(마지막 고침이 이긴다).
  const moved = await say(fx, "수정 02번 분류 카페/간식");
  check(() => ok(moved.text.endsWith(TEXT.remember("모모네", "는", "카페/간식", "으로")), `③ 겹침 — 다시 기억 (${head(moved.text)})`), "③ overlap");
  const map = keywordsOf(fx);
  check(() => ok(!(map["expense::외식"] || []).includes("모모네") && (map["expense::카페/간식"] || []).includes("모모네"), `③ 겹침 — 외식에서 빼고 카페/간식에 (${JSON.stringify(map)})`), "③ overlap");
  const third = await say(fx, "모모네 15000원");
  check(() => ok(third.text.startsWith("03번 - 모모네 / 15,000원 / - / 카페/간식"), `③ 겹침 뒤 같은 말은 카페/간식 (${head(third.text)})`), "③ overlap");
  // 직접 쓴 ‘수정 NN번 분류 X’ 도 지출 분류를 바꾸면 기억한다. 같은 분류로 다시 고르면 줄 없음.
  await say(fx, "하늘정원 7000원");
  const typed = await say(fx, "수정 04번 분류 외식");
  check(() => ok(typed.text.endsWith(TEXT.remember("하늘정원", "은", "외식", "으로")), `③ 직접 쓴 분류 고침도 기억 (${head(typed.text)})`), "③ typed");
  const same = await say(fx, "수정 04번 분류 외식");
  check(() => ok(!same.text.includes("다음부터"), `③ 같은 분류로 다시 고르면 기억 줄 없음 (${head(same.text)})`), "③ typed");
  // 바꾼 분류가 기타지출이어도 기억한다(사전 낱말로 잘못 들어간 말 바로잡기). ‘커피머신’ 은 사전 낱말 ‘커피’ 로 카페/간식이 된다.
  const machine = await say(fx, "커피머신 89000원");
  check(() => ok(machine.text.startsWith("05번 - 커피머신 / 89,000원 / - / 카페/간식"), `③ 사전 낱말로 카페/간식(준비) (${head(machine.text)})`), "③ to other");
  const toOther = await say(fx, "수정 05번 분류 기타지출");
  check(() => ok(toOther.text.includes("05번 분류를 '기타지출'로 변경했어요") && toOther.text.endsWith(TEXT.remember("커피머신", "은", "기타지출", "로")),
    `③ 기타지출로 고쳐도 기억 (${head(toOther.text)})`), "③ to other");
  check(() => ok((keywordsOf(fx)["expense::기타지출"] || []).includes("커피머신"), `③ 키워드 expense::기타지출 에 ‘커피머신’ (${JSON.stringify(keywordsOf(fx))})`), "③ to other");
  const machine2 = await say(fx, "커피머신 79000원");
  check(() => ok(machine2.text.startsWith("06번 - 커피머신 / 79,000원 / - / 기타지출"), `③ 기타지출로 기억한 말은 다음에 기타지출 (${head(machine2.text)})`), "③ to other");
  // 기타지출 카드가 생긴 뒤에도 짧은 낱말 기억(‘모모네’ = 카페/간식, 기본 판정은 기타지출)이 그대로 먹힌다 — 기본 분류 이름(‘기타지출’ 4자)이 겨루지 않는다.
  const momo = await say(fx, "모모네 16000원");
  check(() => ok(momo.text.startsWith("07번 - 모모네 / 16,000원 / - / 카페/간식"), `③ 기타지출 카드가 있어도 짧은 낱말 기억 그대로 (${head(momo.text)})`), "③ to other");
});
// 수정 창의 분류 단계(‘수정 01번’ → ‘분류’ → 분류 고르기, ‘수정 02번 분류’ → 분류 고르기)도 같은 기억 길이다. 옮긴 뒤 빈 목록은 ‘직접 비움’ 처럼 남는다(V22.9.34 S4).
await scene(async (fx) => {
  await say(fx, "모모네 13000원");
  const open = await say(fx, "수정 01번");
  check(() => ok(open.text.includes("무엇을 바꿀까요?"), `③ 수정 창 열기(준비) (${head(open.text)})`), "③ edit window");
  const pick = await say(fx, "분류");
  check(() => ok(pick.text.startsWith("✏️ 분류를 번호로 골라주세요."), `③ 수정 창 분류 단계(준비) (${head(pick.text)})`), "③ edit window");
  const picked = await say(fx, "외식");
  check(() => ok(picked.text.includes("01번 분류를 '외식'으로 변경했어요") && picked.text.endsWith(TEXT.remember("모모네", "는", "외식", "으로")), `③ 수정 창 분류 단계도 기억 (${head(picked.text)})`), "③ edit window");
  check(() => eq(JSON.stringify(keywordsOf(fx)), JSON.stringify({ "expense::외식": ["모모네"] }), "③ 수정 창 — 키워드 expense::외식 = [모모네]"), "③ edit window");
  const next = await say(fx, "모모네 14000원");
  check(() => ok(next.text.startsWith("02번 - 모모네 / 14,000원 / - / 외식"), `③ 수정 창으로 기억한 말도 다음에 외식 (${head(next.text)})`), "③ edit window");
  const ask = await say(fx, "수정 02번 분류");
  check(() => ok(ask.text.startsWith("✏️ 분류를 번호로 골라주세요."), `③ ‘수정 02번 분류’ → 분류 단계(준비) (${head(ask.text)})`), "③ edit window");
  const moved = await say(fx, "장보기");
  check(() => ok(moved.text.endsWith(TEXT.remember("모모네", "는", "장보기", "로")), `③ 수정 창 분류 단계 — 다른 분류로 다시 기억 (${head(moved.text)})`), "③ edit window");
  check(() => eq(JSON.stringify(keywordsOf(fx)), JSON.stringify({ "expense::외식": [], "expense::장보기": ["모모네"] }), "③ 수정 창 — 외식에서 빼고(빈 목록 남김) 장보기에"), "③ edit window");
});
// 기본값(이번 달 기록 없음) · 어제 날짜(1:1 은 날짜 붙은 단추 · 단톡방은 단추 없음) · 낱말 둘(가장 긴 뒤 낱말로 단추, 기억 없음) · 막는 말만(단추 없음).
await scene(async (fx) => {
  const reply = await say(fx, "모모네 13000원");
  check(() => eq(JSON.stringify(catButtons(reply)), JSON.stringify(["외식→12월 5일 수정 01번 모모네 분류 외식", "카페/간식→12월 5일 수정 01번 모모네 분류 카페/간식", "장보기→12월 5일 수정 01번 모모네 분류 장보기"]),
    `③ 기록 없는 달은 외식·카페/간식·장보기 (${reply.buttons.join(" / ")})`), "③ defaults");
  const past = await say(fx, "어제 하늘정원 7000원");
  check(() => eq(catButtons(past)[0], "외식→12월 4일 수정 01번 하늘정원 분류 외식", `③ 어제 기록은 날짜 붙은 단추 (${past.buttons.join(" / ")})`), "③ past");
  const pastEdit = await say(fx, "12월 4일 수정 01번 하늘정원 분류 외식");
  check(() => ok(pastEdit.text.endsWith(TEXT.remember("하늘정원", "은", "외식", "으로")), `③ 날짜 붙은 단추 → 고침 + 기억 (${head(pastEdit.text)})`), "③ past");
  check(() => eq(fx.db.transactions.find((r) => r.memo === "하늘정원")?.category, "외식", "③ 어제 기록 분류 = 외식"), "③ past");
  const two = await say(fx, "모모네 하하네 9000원");
  check(() => eq(catButtons(two)[0], "외식→12월 5일 수정 02번 하하네 분류 외식", `③ 낱말 둘 → 가장 긴 뒤 낱말로 단추 (${two.buttons.join(" / ")})`), "③ two");
  const twoEdit = await say(fx, "수정 02번 하하네 분류 외식");
  check(() => ok(twoEdit.text.includes("02번 분류를 '외식'으로 변경했어요") && !twoEdit.text.includes("다음부터"), `③ 낱말 둘 → 고치지만 기억 안 함 (${head(twoEdit.text)})`), "③ two");
  const blocked = await say(fx, "결제 8000원");
  check(() => ok(blocked.text.includes("기타지출") && catButtons(blocked).length === 0, `③ 막는 말만 → 단추 없음 (${head(blocked.text)} / ${blocked.buttons.join(" / ")})`), "③ blocked");
  const multi = await say(fx, "모모 3000원\n하하 4000원");
  check(() => eq(catButtons(multi).length, 0, `③ 여러 건 → 단추 없음 (${multi.buttons.join(" / ")})`), "③ multi");
  const income = await say(fx, "수입 모모네 50000원");
  check(() => eq(catButtons(income).length, 0, `③ 수입 → 단추 없음 (${income.buttons.join(" / ")})`), "③ income");
});
// 번호가 바뀌면(앞 기록을 지움) 고치지 않는다 — 저장 0 + 번호 확인 안내. 없는 번호도 같다.
await scene(async (fx) => {
  await say(fx, "하하 5000원");
  await say(fx, "모모 6000원");
  await say(fx, "호호 7000원");
  const del = await say(fx, "삭제 01번");
  check(() => ok(!fx.db.transactions.some((r) => r.memo === "하하" && !r.deleted_at) || /삭제/.test(del.text), `③ 앞 기록 지움(준비) (${head(del.text)})`), "③ shifted");
  const snapshot = JSON.stringify(fx.db.transactions.map((r) => `${r.memo}|${r.category}`));
  const shifted = await say(fx, "수정 02번 모모 분류 외식");
  check(() => ok(shifted.text.endsWith(TEXT.shifted), `③ 번호가 바뀌면 안내 (${head(shifted.text)})`), "③ shifted");
  check(() => eq(shifted.result, "clarify", "③ 번호가 바뀜 → 다시 확인해 달라는 되묻기(clarify — Codex 처음 검토 P2, V148 6-k 표와 같다)"), "③ shifted");
  check(() => ok(shifted.text.startsWith("02번 - 호호"), `③ 지금 그 번호의 기록을 보여 준다 (${head(shifted.text)})`), "③ shifted");
  check(() => eq(JSON.stringify(fx.db.transactions.map((r) => `${r.memo}|${r.category}`)), snapshot, "③ 번호가 바뀌면 아무 기록도 고치지 않는다"), "③ shifted");
  check(() => eq(JSON.stringify(keywordsOf(fx)), "{}", "③ 번호가 바뀌면 키워드도 쓰지 않는다"), "③ shifted");
  const missing = await say(fx, "수정 09번 모모 분류 외식");
  check(() => eq(missing.text, TEXT.shifted, `③ 없는 번호도 같은 안내 (${head(missing.text)})`), "③ shifted");
  check(() => eq(missing.result, "clarify", "③ 없는 번호 → 되묻기(clarify)"), "③ shifted");
  const right = await say(fx, "수정 01번 모모 분류 외식");
  check(() => ok(right.text.includes("01번 분류를 '외식'으로 변경했어요"), `③ 당겨진 번호로 다시 누르면 고친다 (${head(right.text)})`), "③ shifted");
});
// Codex 처음 검토(P1·검사 P2): 옛 단추가 다른 기록을 고치지 않는다 — 그 날짜·번호 기록에서 단추를 만들 때와 같은 함수로 뽑은 낱말이 단추 낱말과 정확히 같고 그 기록이
// 아직 기타지출일 때만 고친다. 어긋나면 기록도 키워드도 그대로(기록마다 바뀐 칸 수 0·키워드 쓰기 0). 같은 날·같은 메모·둘 다 기타지출인 두 건은 가리지 못한다(남는
// 위험 — 같은 가게라 해가 작다. 서버에 단추 세션을 두면 저장 답마다 DB 호출이 는다).
await scene(async (fx) => {
  await say(fx, "하하 5000원");
  const second = await say(fx, "모모 6000원");
  const old = sendOf(second, "외식");
  check(() => eq(old, "12월 5일 수정 02번 모모 분류 외식", `③ 옛 단추(준비) (${second.buttons.join(" / ")})`), "③ old partial");
  await say(fx, "모모상점 7000원");
  await say(fx, "삭제 01번");
  const pressed = await pressOld(fx, old);
  check(() => eq(pressed.reply.text, "02번 - 모모상점 / 7,000원 / - / 기타지출\n번호가 바뀌었어요. ‘12월 5일 기록 보기’ 에서 번호를 확인해 주세요.",
    `③ 부분 일치(‘모모’ ⊂ ‘모모상점’) → 고치지 않음 (${head(pressed.reply.text)})`), "③ old partial");
  check(() => eq(pressed.reply.result, "clarify", "③ 부분 일치 → 되묻기"), "③ old partial");
  check(() => ok(!pressed.changed.length && !pressed.writes && pressed.keywordsSame, `③ 부분 일치 → 바뀐 기록 ${pressed.changed.length}·키워드 쓰기 ${pressed.writes}`), "③ old partial");
});
// 두 번 누름(이미 그 분류) · 같은 기록의 다른 분류 단추(이미 다른 분류) · 같은 메모인데 이미 고친 기록이 당겨진 번호.
await scene(async (fx) => {
  const first = await say(fx, "모모 6000원");
  const done1 = await say(fx, sendOf(first, "외식"));
  check(() => ok(done1.text.includes("01번 분류를 '외식'으로 변경했어요"), `③ 첫 누름(준비) (${head(done1.text)})`), "③ old twice");
  const twice = await pressOld(fx, sendOf(first, "외식"));
  check(() => eq(twice.reply.text, "01번 - 모모 / 6,000원 / - / 외식\n이미 ‘외식’ 분류예요. 아무것도 바꾸지 않았어요.", `③ 두 번 누름 → 이미 그 분류 (${head(twice.reply.text)})`), "③ old twice");
  check(() => ok(twice.reply.result === "ok" && !twice.changed.length && !twice.writes && twice.keywordsSame, `③ 두 번 누름 → 처리함(${twice.reply.result})·바뀐 기록 ${twice.changed.length}·키워드 쓰기 ${twice.writes}`), "③ old twice");
  const other = await pressOld(fx, sendOf(first, "카페/간식"));
  check(() => eq(other.reply.text, "01번 - 모모 / 6,000원 / - / 외식\n지금 ‘외식’ 분류라 바꾸지 않았어요. 바꾸려면 ‘12월 5일 수정 01번 분류 카페/간식’ 라고 보내 주세요.",
    `③ 같은 기록의 다른 분류 단추 → 고치지 않고 보통 명령 안내 (${head(other.reply.text)})`), "③ old twice");
  check(() => ok(other.reply.result === "clarify" && !other.changed.length && !other.writes && other.keywordsSame, `③ 다른 분류 단추 → 되묻기·바뀐 기록 ${other.changed.length}·키워드 쓰기 ${other.writes}`), "③ old twice");
  // 같은 메모의 둘째 기록(기억한 키워드로 외식) 뒤 첫 기록을 지우면 둘째가 01번 — 옛 01번 단추는 이미 외식이라 고치지 않는다.
  const sameMemo = await say(fx, "모모 6500원");
  check(() => ok(sameMemo.text.startsWith("02번 - 모모 / 6,500원 / - / 외식"), `③ 같은 메모 둘째 기록(준비) (${head(sameMemo.text)})`), "③ old same memo");
  await say(fx, "삭제 01번");
  const shiftedSame = await pressOld(fx, sendOf(first, "카페/간식"));
  check(() => ok(shiftedSame.reply.text.endsWith("지금 ‘외식’ 분류라 바꾸지 않았어요. 바꾸려면 ‘12월 5일 수정 01번 분류 카페/간식’ 라고 보내 주세요.") && shiftedSame.reply.text.startsWith("01번 - 모모 / 6,500원"),
    `③ 같은 메모가 당겨진 번호 → 고치지 않음 (${head(shiftedSame.reply.text)})`), "③ old same memo");
  check(() => ok(!shiftedSame.changed.length && !shiftedSame.writes && shiftedSame.keywordsSame, `③ 같은 메모가 당겨진 번호 → 바뀐 기록 ${shiftedSame.changed.length}·키워드 쓰기 ${shiftedSame.writes}`), "③ old same memo");
});
// 1:1 가계부를 바꾼 뒤 앞 가계부에서 받은 단추: 지금 가계부의 같은 날짜·번호 기록이 다른 메모면 고치지 않는다.
await scene(async (fx) => {
  const first = await say(fx, "모모 6000원");
  const old = sendOf(first, "외식");
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-trip");
  const there = await say(fx, "하하 5000원");
  check(() => ok(there.text.includes("하하 / 5,000원") && fx.db.transactions.some((r) => r.household_id === "house-trip" && r.memo === "하하"), `③ 가계부 바꿈(준비) (${head(there.text)})`), "③ old switch");
  const pressed = await pressOld(fx, old);
  check(() => ok(pressed.reply.text.endsWith("번호가 바뀌었어요. ‘12월 5일 기록 보기’ 에서 번호를 확인해 주세요."), `③ 가계부를 바꾼 뒤 옛 단추 → 고치지 않음 (${head(pressed.reply.text)})`), "③ old switch");
  check(() => ok(pressed.reply.result === "clarify" && !pressed.changed.length && !pressed.writes && pressed.keywordsSame, `③ 가계부 바꾼 뒤 → 바뀐 기록 ${pressed.changed.length}·키워드 쓰기 ${pressed.writes}`), "③ old switch");
  check(() => eq(fx.db.transactions.find((r) => r.memo === "모모")?.category, "기타지출", "③ 앞 가계부의 기록도 그대로"), "③ old switch");
});
// 자정이 지난 뒤: 1:1 단추는 날짜를 품어 그 날짜의 기록을 고친다(다음 날 같은 번호는 그대로). 단톡방 단추는 오늘 기록만 찾아, 다음 날 같은 번호가 다른 메모면 고치지 않는다.
await scene(async (fx) => {
  const first = await say(fx, "모모 6000원");
  const old = sendOf(first, "외식");
  globalThis.__AB_QA_FIXED_NOW_MS += 24 * 3600 * 1000;
  const next = await say(fx, "하하 5000원");
  check(() => ok(next.text.startsWith("01번 - 하하 / 5,000원"), `③ 다음 날 01번(준비) (${head(next.text)})`), "③ old midnight");
  const pressed = await pressOld(fx, old);
  check(() => ok(pressed.reply.text.includes("01번 분류를 '외식'으로 변경했어요") && pressed.reply.text.includes("2026-12-05"), `③ 자정 뒤 어제의 1:1 단추 → 그 날짜의 기록 (${head(pressed.reply.text)})`), "③ old midnight");
  check(() => eq(JSON.stringify(fx.db.transactions.filter((r) => ["모모", "하하"].includes(r.memo)).map((r) => `${String(r.transaction_date).slice(0, 10)}|${r.memo}|${r.category}`).sort()),
    JSON.stringify(["2026-12-05|모모|외식", "2026-12-06|하하|기타지출"]), "③ 자정 뒤 — 다음 날 01번(하하)은 그대로"), "③ old midnight");
  check(() => eq(pressed.changed.length, 1, "③ 자정 뒤 — 바뀐 기록 하나"), "③ old midnight");
});
await scene(async (fx) => {
  await linkRoom(fx);
  const first = await say(fx, "모모 6000원", { room: ROOM });
  const old = sendOf(first, "01번 모모 분류 외식");
  check(() => eq(old, "01번 모모 분류 외식", `③ 방 단추(준비) (${first.buttons.join(" / ")})`), "③ old midnight room");
  globalThis.__AB_QA_FIXED_NOW_MS += 24 * 3600 * 1000;
  await say(fx, "하하 5000원", { room: ROOM });
  const pressed = await pressOld(fx, old, { room: ROOM });
  check(() => ok(pressed.reply.text.endsWith(TEXT.shifted), `③ 자정 뒤 어제의 방 단추 → 오늘 01번(다른 메모)은 고치지 않음 (${head(pressed.reply.text)})`), "③ old midnight room");
  check(() => ok(pressed.reply.result === "clarify" && !pressed.changed.length && !pressed.writes && pressed.keywordsSame, `③ 자정 뒤 방 단추 → 바뀐 기록 ${pressed.changed.length}·키워드 쓰기 ${pressed.writes}`), "③ old midnight room");
});
// 번호 범위(Codex 처음 검토 P2): 단추는 받는 꼴과 같은 01~99번만 낸다 — 그날 100번째 기록에는 분류 단추가 없다.
// 번호는 그날 기록의 created_at 순서다. 픽스처는 새 기록의 created_at 을 기계 시계로 적으므로(장면 시계 withClock 은 보지 않음)
// 깔아 둔 99건은 어느 기계 시계보다도 먼저 만든 기록으로 둔다(날짜 바꿔 돌리기에서 기계 시계가 12-05 앞이면 새 기록이 01번이 됐다).
await scene(async (fx) => {
  for (let i = 0; i < 99; i += 1) addTx(fx, { date: TODAY, amount: 1000, category: "외식", memo: `점심${i}`, createdAt: "2026-01-01T00:00:00.000Z" });
  const reply = await say(fx, "모모 6000원");
  check(() => ok(reply.text.startsWith("100번 - 모모 / 6,000원 / - / 기타지출"), `③ 100번째 기록(준비) (${head(reply.text)})`), "③ seq 100");
  check(() => eq(catButtons(reply).length, 0, `③ 100번 이상은 분류 단추 없음 (${reply.buttons.join(" / ")})`), "③ seq 100");
});
// 결제수단 이름(더 찾음 — Codex 처음 검토 P1 을 고치다): 단추를 만드는 저장 답과 단추를 받는 고치기·기억이 같은 목록(등록 결제수단 이름 모두)으로 낱말을 뽑는다.
// 예전에는 기억 쪽이 앞 10개·20자까지만 보아, 11번째 결제수단 이름이 든 메모는 단추를 눌러도 기억하지 않았다.
await scene(async (fx) => {
  const assets = Array.from({ length: 10 }, (_, i) => ({ id: `pa-v162-${i}`, name: `모의통장${String.fromCharCode(0xAC00 + i)}`, kind: "bank_account" }));
  putSetting(fx, "payment_assets:house-home", JSON.stringify([...assets, { id: "pa-v162-pocket", name: "하늘주머니", kind: "cash" }]));
  const saved = await say(fx, "하하네 하늘주머니 9000원");
  const send = sendOf(saved, "외식");
  check(() => eq(send, "12월 5일 수정 01번 하하네 분류 외식", `③ 결제수단 이름을 뺀 낱말로 단추 (${head(saved.text)} / ${saved.buttons.join(" / ")})`), "③ methods");
  const pressed = await pressOld(fx, send);
  check(() => ok(pressed.reply.text.includes("01번 분류를 '외식'으로 변경했어요") && pressed.reply.text.endsWith(TEXT.remember("하하네", "는", "외식", "으로")),
    `③ 11번째 결제수단 이름이 든 메모 → 고치고 기억 (${head(pressed.reply.text)})`), "③ methods");
  check(() => eq(JSON.stringify(keywordsOf(fx)), JSON.stringify({ "expense::외식": ["하하네"] }), "③ 결제수단 이름이 아닌 낱말만 기억"), "③ methods");
});
// 단톡방: 오늘 기록만, 보낼 글이 14자 안인 단추만(‘01번 모모 분류 카페/간식’ 15자는 뺌). 칸 이름과 비슷한 낱말(‘모모’ ≈ 메모)도 단추 글대로 고친다.
await scene(async (fx) => {
  await linkRoom(fx);
  const reply = await say(fx, "모모 13000원", { room: ROOM });
  check(() => eq(JSON.stringify(catButtons(reply)), JSON.stringify(["01번 모모 분류 외식→01번 모모 분류 외식", "01번 모모 분류 장보기→01번 모모 분류 장보기"]), `③ 방 단추 14자 안만 (${reply.buttons.join(" / ")})`), "③ room");
  const edited = await say(fx, "01번 모모 분류 외식", { room: ROOM });
  check(() => ok(edited.text.includes("01번 분류를 '외식'으로 변경했어요") && edited.text.endsWith(TEXT.remember("모모", "는", "외식", "으로")), `③ 방 단추 → 고침 + 기억 (${head(edited.text)})`), "③ room");
  const past = await say(fx, "어제 하늘 7000원", { room: ROOM });
  check(() => eq(catButtons(past).length, 0, `③ 방의 어제 기록은 단추 없음 (${past.buttons.join(" / ")})`), "③ room");
  // ‘기록만’ 구성원: 단추를 달지 않고, 같은 글을 직접 보내도 고치지 않는다.
  putSetting(fx, "household_member_policy_v22943:house-home", JSON.stringify({ version: 1, mode: "record_only" }));
  const member = await say(fx, "호호 5000원", { user: WIFI, room: ROOM });
  check(() => ok(member.text.includes("기타지출") && catButtons(member).length === 0, `③ ‘기록만’ 구성원은 단추 없음 (${head(member.text)} / ${member.buttons.join(" / ")})`), "③ record only");
  const refused = await say(fx, "03번 호호 분류 외식", { user: WIFI, room: ROOM });
  check(() => ok(refused.text.includes(TEXT.recordOnly), `③ ‘기록만’ 구성원은 고치지 못함 (${head(refused.text)})`), "③ record only");
  check(() => eq(fx.db.transactions.find((r) => r.memo === "호호")?.category, "기타지출", "③ ‘기록만’ 구성원 기록 분류 그대로"), "③ record only");
});
// 30개 상한 · 잠금 실패 · 쓰기 실패: 분류는 바꾸고 기억 줄만 없다(가득이면 가득 안내).
await scene(async (fx) => {
  const thirty = Array.from({ length: 30 }, (_, i) => `낱말${String.fromCharCode(0xAC00 + i)}`);
  putSetting(fx, "category_keywords:house-home", JSON.stringify({ "expense::외식": thirty }));
  await say(fx, "모모네 13000원");
  const full = await say(fx, "수정 01번 모모네 분류 외식");
  check(() => ok(full.text.includes("01번 분류를 '외식'으로 변경했어요") && full.text.endsWith(TEXT.full), `③ 30개면 가득 안내 (${head(full.text)})`), "③ full");
  check(() => eq(JSON.stringify(keywordsOf(fx)["expense::외식"]), JSON.stringify(thirty), "③ 가득이면 키워드 그대로"), "③ full");
  check(() => eq(fx.db.transactions.find((r) => r.memo === "모모네")?.category, "외식", "③ 가득이어도 분류는 바뀜"), "③ full");
  // 잠금(가계부 설정 잠금)을 다른 일이 쥐고 있음
  await say(fx, "하하네 9000원");
  // 앞 걸음이 이미 이 잠금 줄을 만들었으면(풀린 줄) 그 줄을 다른 일이 쥔 것으로 바꾼다(픽스처는 같은 키의 첫 줄을 본다).
  const held = { operation_key: "household-settings-rmw:house-home", owner: "qa-other", locked_until: "2099-01-01T00:00:00.000Z", updated_at: "2026-12-05T00:00:00.000Z" };
  const lockRow = fx.db.accountbook_operation_locks.find((row) => row.operation_key === held.operation_key);
  if (lockRow) Object.assign(lockRow, held); else fx.db.accountbook_operation_locks.push(held);
  const locked = await say(fx, "수정 02번 하하네 분류 장보기");
  Object.assign(fx.db.accountbook_operation_locks.find((row) => row.operation_key === held.operation_key), { locked_until: "2000-01-01T00:00:00.000Z" });
  check(() => ok(locked.text.includes("02번 분류를 '장보기'로 변경했어요") && !locked.text.includes("다음부터") && !locked.text.includes(TEXT.full), `③ 잠금 실패 → 줄 없음 (${head(locked.text)})`), "③ lock");
  check(() => ok(!(keywordsOf(fx)["expense::장보기"] || []).includes("하하네"), "③ 잠금 실패 → 키워드 쓰지 않음"), "③ lock");
  // 쓰기 실패
  await say(fx, "호호네 9000원");
  const restore = intercept(async ({ url, method, init }) => method !== "GET" && url.pathname.endsWith("/accountbook_settings") && String(init?.body || "").includes("category_keywords")
    ? new Response(JSON.stringify({ message: "qa write failure" }), { status: 503, headers: { "content-type": "application/json" } }) : null);
  let failed;
  try { failed = await say(fx, "수정 03번 호호네 분류 장보기"); } finally { restore(); }
  check(() => ok(failed.text.includes("03번 분류를 '장보기'로 변경했어요") && !failed.text.includes("다음부터"), `③ 쓰기 실패 → 줄 없음 (${head(failed.text)})`), "③ write");
  check(() => ok(!(keywordsOf(fx)["expense::장보기"] || []).includes("호호네"), "③ 쓰기 실패 → 키워드 없음"), "③ write");
});
// Codex 처음 검토(P1·검사 P2): 사용자 분류 자체 키워드(분류 표가 없는 운영 모드에서는 custom_categories 목록 — 웹 편집기·분류기가 키워드 표와 합친 목록을 쓴다)도
// 같이 본다. 취미 자체 키워드 ‘모모네’ 를 외식으로 고치면 취미에서 빼고 외식 키워드 표에 넣어, 다음 카카오 기록과 웹 직접 입력이 모두 외식이다(예전에는 외식 키워드
// 표에만 더해 같은 길이의 앞 카드인 취미가 다시 이겼다).
await scene(async (fx) => {
  putSetting(fx, "custom_categories:house-home", JSON.stringify([{ id: "cat-v162-hobby", household_id: "house-home", name: "취미", type: "expense", sort_order: 100, keywords: ["모모네", "보드게임"] }]));
  const first = await say(fx, "모모네 13000원");
  check(() => ok(first.text.startsWith("01번 - 모모네 / 13,000원 / - / 취미"), `③ 자체 키워드로 취미(준비) (${head(first.text)})`), "③ own keyword");
  const edit = await say(fx, "수정 01번 분류 외식");
  check(() => ok(edit.text.includes("01번 분류를 '외식'으로 변경했어요") && edit.text.endsWith(TEXT.remember("모모네", "는", "외식", "으로")), `③ 자체 키워드 낱말도 옮겨 기억 (${head(edit.text)})`), "③ own keyword");
  const own = (() => { try { return JSON.parse(settingOf(fx, "custom_categories:house-home") || "[]"); } catch (_) { return []; } })().find((c) => c.name === "취미");
  check(() => eq(JSON.stringify(own?.keywords), JSON.stringify(["보드게임"]), "③ 취미 자체 키워드에서 ‘모모네’ 만 뺌"), "③ own keyword");
  check(() => eq(JSON.stringify(keywordsOf(fx)), JSON.stringify({ "expense::외식": ["모모네"] }), "③ 외식 키워드 표에 ‘모모네’"), "③ own keyword");
  const next = await say(fx, "모모네 14000원");
  check(() => ok(next.text.startsWith("02번 - 모모네 / 14,000원 / - / 외식"), `③ 다음 카카오 기록은 외식 (${head(next.text)})`), "③ own keyword");
  const web = await PAY.resolveManualInputClassification(fx.env, "house-home", "expense", { raw_text: "모모네 15000원" });
  check(() => eq(web?.category, "외식", `③ 웹 직접 입력도 외식 (${JSON.stringify(web).slice(0, 120)})`), "③ own keyword");
  const board = await say(fx, "보드게임 20000원");
  check(() => ok(board.text.startsWith("03번 - 보드게임 / 20,000원 / - / 취미"), `③ 남은 자체 키워드는 그대로 취미 (${head(board.text)})`), "③ own keyword");
});
// 30개 상한은 목표 분류의 합친 목록(자체 + 키워드 표)으로 본다 — 자체 키워드 30개인 분류에는 기억하지 않는다(합친 목록에서 새 낱말이 잘려 쓰이지 않으므로).
await scene(async (fx) => {
  const own = Array.from({ length: 30 }, (_, i) => `취미낱말${String.fromCharCode(0xAC00 + i)}`);
  putSetting(fx, "custom_categories:house-home", JSON.stringify([{ id: "cat-v162-hobby", household_id: "house-home", name: "취미", type: "expense", sort_order: 100, keywords: own }]));
  await say(fx, "모모네 13000원");
  const full = await pressOld(fx, "수정 01번 분류 취미");
  check(() => ok(full.reply.text.includes("01번 분류를 '취미'로 변경했어요") && full.reply.text.endsWith(TEXT.full), `③ 자체 키워드 30개인 분류 → 가득 안내 (${head(full.reply.text)})`), "③ own full");
  check(() => ok(!full.writes && full.keywordsSame, `③ 자체 키워드 30개 → 키워드 쓰기 ${full.writes}`), "③ own full");
  const next = await say(fx, "모모네 14000원");
  check(() => ok(next.text.startsWith("02번 - 모모네 / 14,000원 / - / 기타지출"), `③ 가득이면 다음 기록은 그대로 (${head(next.text)})`), "③ own full");
});
// 써도 분류기가 그 분류를 내지 않으면(다른 분류 이름이 그 낱말과 같아 같은 길이 겨룸에서 짐) 쓰지 않고 ‘다음부터 …’ 줄도 붙이지 않는다.
await scene(async (fx) => {
  addCustomCategories(fx, [["모모네", "expense"]]);
  const first = await say(fx, "모모네 13000원");
  check(() => ok(first.text.startsWith("01번 - 모모네 / 13,000원 / - / 모모네"), `③ 같은 이름의 사용자 분류(준비) (${head(first.text)})`), "③ shadowed");
  const shadowed = await pressOld(fx, "수정 01번 분류 외식");
  check(() => ok(shadowed.reply.text.includes("01번 분류를 '외식'으로 변경했어요") && !shadowed.reply.text.includes("다음부터") && !shadowed.reply.text.includes(TEXT.full),
    `③ 이름과 같은 낱말 → 분류만 바꾸고 기억 줄 없음 (${head(shadowed.reply.text)})`), "③ shadowed");
  check(() => ok(!shadowed.writes && shadowed.keywordsSame, `③ 겨룸에서 지는 낱말 → 키워드 쓰기 ${shadowed.writes}`), "③ shadowed");
});
// 낱말 고르기(모듈): 끼니·결제수단·금액·날짜 말과 조사를 떼고 정확히 한 낱말이 남을 때만 기억한다(표는 검증 증거 폴더 work/words-negative.md).
{
  const cand = (memo, category = "") => EDIT.kakaoKeywordCandidateV229162(memo, { methods: ["국민카드", "급여통장"], category });
  for (const [memo, expected] of [
    ["포케", "포케"], ["점심 포케", "포케"], ["포케 국민카드", "포케"], ["어제 저녁 포케", "포케"], ["포케를", "포케"], ["하늘정원에서", "하늘정원"], ["모모네랑", "모모네"],
    ["카카오페이 포케", "포케"], ["포케 현금", "포케"], ["12월3일 포케", "포케"], ["포케 2개", ""], ["포케 샐러드", ""], ["점심", ""], ["국민카드", ""], ["결제", ""],
    ["메모", ""], ["가격", ""], ["포", ""], ["7번가", ""], ["기타지출", ""], ["돈", ""], ["포케/샐러드", ""], ["외식", ""],
  ]) check(() => eq(cand(memo, memo === "외식" ? "외식" : ""), expected, `③ 기억할 낱말 ‘${memo}’`), "③ words");
  check(() => eq(EDIT.kakaoCategoryGuardWordV229162("모모네 하하네"), "하하네", "③ 단추 낱말 — 같은 길이면 뒤 낱말"), "③ words");
  check(() => eq(EDIT.kakaoCategoryGuardWordV229162("모모 하하네"), "하하네", "③ 단추 낱말 — 가장 긴 낱말"), "③ words");
  check(() => eq(EDIT.kakaoCategoryGuardWordV229162("메모 결제"), "", "③ 단추 낱말 — 칸 이름·막는 말만이면 없음"), "③ words");
  // 단추 글(Codex 처음 검토 P1·P2): 1:1 은 늘 날짜(그날 기록도 — 해가 다르면 해까지), 단톡방은 오늘 기록만(날짜 자리가 없다), 번호는 받는 꼴과 같은 01~99.
  await withClock(TODAY, async () => {
    for (const [args, expected] of [
      [{ seq: 1, word: "포케", category: "외식", date: TODAY }, "12월 5일 수정 01번 포케 분류 외식"],
      [{ seq: 12, word: "포케", category: "외식", date: "2026-12-04" }, "12월 4일 수정 12번 포케 분류 외식"],
      [{ seq: 3, word: "포케", category: "외식", date: "2025-12-31" }, "2025년 12월 31일 수정 03번 포케 분류 외식"],
      [{ seq: 99, word: "포케", category: "외식", date: TODAY }, "12월 5일 수정 99번 포케 분류 외식"],
      [{ seq: 100, word: "포케", category: "외식", date: TODAY }, ""],
      [{ seq: 1, word: "포케", category: "외식" }, ""],
      [{ seq: 1, word: "포케", category: "외식", room: true, date: TODAY }, "01번 포케 분류 외식"],
      [{ seq: 1, word: "포케", category: "카페/간식", room: true, date: TODAY }, ""],
      [{ seq: 1, word: "포케", category: "외식", room: true, date: "2026-12-04" }, ""],
      [{ seq: 1, word: "포케", category: "외식", room: true }, ""],
      [{ seq: 1, word: "포케", category: "생활 용품", date: TODAY }, ""],
      [{ seq: 0, word: "포케", category: "외식", date: TODAY }, ""],
    ]) check(() => eq(EDIT.kakaoCategoryButtonTextV229162(args), expected, `③ 단추 글 ${JSON.stringify(args)}`), "③ button text");
    for (const [text, expected] of [
      ["수정 01번 포케 분류 외식", `1|포케|외식|${TODAY}`], ["01번 포케 분류 외식", `1|포케|외식|${TODAY}`], ["12월 4일 수정 01번 포케 분류 외식", "1|포케|외식|2026-12-04"],
      ["수정 99번 포케 분류 외식", `99|포케|외식|${TODAY}`], ["수정 100번 포케 분류 외식", null],
      ["수정 01번 분류 외식", null], ["수정 01번 메모 분류 외식", null], ["수정 01번 포케 분류 생활 용품", null], ["수정 01번 7번가 분류 외식", null], ["수정 01번 포케 분류", null],
    ]) {
      const got = EDIT.parseKakaoGuardedCategoryEditV229162(text);
      check(() => eq(got ? `${got.seq}|${got.word}|${got.category}|${got.date}` : null, expected, `③ 단추 글 받기 ‘${text}’`), "③ guarded");
    }
  });
  // 그 번호 기록이 단추가 가리키던 기록인지(Codex 처음 검토 P1): 단추를 만들 때와 같은 낱말 함수·결제수단 목록으로 정확히 같고 아직 기타지출인 지출일 때만 match.
  for (const [row, word, methods, expected] of [
    [{ memo: "모모", category: "기타지출", type: "expense" }, "모모", [], "match"],
    [{ memo: "모모상점", category: "기타지출", type: "expense" }, "모모", [], "word"],
    [{ memo: "모모 상점", category: "기타지출", type: "expense" }, "모모", [], "word"],
    [{ memo: "모모", category: "외식", type: "expense" }, "모모", [], "category"],
    [{ memo: "모모", category: "기타지출", type: "income" }, "모모", [], "word"],
    [{ memo: "점심 모모 국민카드", category: "기타지출", type: "expense" }, "모모", ["국민카드"], "match"],
    [{ memo: "모모 국민카드", category: "기타지출", type: "expense" }, "국민카드", [], "word"],
    [{ memo: "모모 하하네", category: "기타지출", type: "expense" }, "하하네", [], "match"],
    [{ memo: "모모 하하네", category: "기타지출", type: "expense" }, "모모", [], "word"],
    [{ memo: "", category: "기타지출", type: "expense" }, "모모", [], "word"],
  ]) check(() => eq(EDIT.kakaoGuardedCategoryRowStatusV229162(row, word, { methods }), expected, `③ 그 번호 기록 상태 ${JSON.stringify(row)} · ‘${word}’`), "③ row status");
  check(() => eq(JSON.stringify(EDIT.kakaoKeywordMethodNamesV229162([{ name: " 국민카드 " }, { name: "국민카드" }, { name: "" }, { name: "급여통장" }])), JSON.stringify(["국민카드", "급여통장"]), "③ 결제수단 이름 목록(단추·받기 같은 목록)"), "③ row status");
  const manyMethods = [...Array.from({ length: 12 }, (_, i) => ({ name: `결제수단${i}` })), { name: "아주긴결제수단이름입니다아주긴결제수단이름" }];
  check(() => eq(JSON.stringify(EDIT.kakaoKeywordMethodNamesV229162(manyMethods)), JSON.stringify(manyMethods.map((m) => m.name)), "③ 결제수단 이름 목록은 모두(앞 10개·20자로 자르지 않음)"), "③ row status");
  // 사용자 키워드 적용(모듈 — 카카오 저장·웹 직접 입력이 함께 씀): 기본 판정 분류와 이름이 같은 카드는 뒤에 붙인 기본 분류 이름만으로는 겨루지 않는다.
  // 원문에 그 분류 이름을 직접 쓴 때와, 기본 분류 이름을 키워드로 둔 다른 분류(‘먹는돈’ ← 외식)는 예전과 같다.
  const card = (name, keywords) => ({ name, type: "expense", keywords });
  const apply = (rows, raw, memo, base) => PAY.applyUserSettingsToParsedTransactions([{ type: "expense", raw_text: raw, memo, category: base, payment_method: "" }], rows, [])[0]?.category;
  for (const [rows, raw, memo, base, expected, label] of [
    [[card("외식", ["모모네"]), card("기타지출", ["커피머신"])], "모모네 14000원", "모모네", "기타지출", "외식", "기타지출 카드 이름이 더 짧은 키워드를 막지 않음"],
    [[card("카페/간식", ["모모네"]), card("기타지출", ["커피머신"])], "커피머신 79000원", "커피머신", "카페/간식", "기타지출", "카페/간식 카드 이름이 기타지출 키워드를 막지 않음"],
    [[card("외식", ["모모"]), card("기타지출", ["커피머신"])], "기타지출 모모 5000원", "기타지출 모모", "기타지출", "기타지출", "원문에 쓴 분류 이름은 예전처럼 겨룸(더 긴 쪽)"],
    [[card("먹는돈", ["외식"]), card("외식", ["하늘정원"])], "점심 9000원", "점심", "외식", "먹는돈", "기본 분류 이름을 키워드로 둔 분류는 그대로"],
    [[card("외식", ["하늘정원"])], "버스 1500원", "버스", "교통", "교통", "맞는 카드가 없으면 기본 분류"],
    [[card("외식", ["하늘정원"]), card("교통", ["버스"])], "하늘정원 버스 9000원", "하늘정원 버스", "교통", "외식", "더 긴 키워드가 이김(예전과 같음)"],
    // Codex 처음 검토(P1): 1단계 = 원문·메모에서 맞은 키워드·카드 이름(가장 긴 것), 비었을 때만 2단계 = 뒤에 붙인 기본 분류 이름에서 맞는 것(앞 판 규칙 그대로).
    [[card("카페/간식", ["별다방"]), card("생활", ["간식"])], "라떼 5000원", "라떼", "카페/간식", "카페/간식", "‘간식’ 은 뒤에 붙인 ‘카페/간식’ 에만 — 2단계에서 앞 판처럼 카페/간식 카드(더 긴 이름)"],
    [[card("생활", ["간식"]), card("카페/간식", ["별다방"])], "라떼 5000원", "라떼", "카페/간식", "카페/간식", "카드 순서를 바꿔도 같다"],
    [[card("생활", ["간식"])], "라떼 5000원", "라떼", "카페/간식", "생활", "카페/간식 카드가 없으면 앞 판처럼 ‘간식’ 키워드(2단계)"],
    [[card("외식", ["모모네"])], "모모네 라떼 5000원", "모모네 라떼", "카페/간식", "외식", "의도한 바뀜 — 원문의 사용자 키워드가 뒤에 붙인 기본 분류 이름보다 먼저"],
    [[card("카페/간식", ["별다방"]), card("생활", ["간식"])], "간식 라떼 5000원", "간식 라떼", "카페/간식", "생활", "원문에 쓴 ‘간식’ 은 1단계(예전과 같음)"],
    // 1단계는 가장 긴 말이 낱말로 있을 때만(바탕과 견준 표 — 더 긴 낱말 속에만 있는 말은 2단계 = 앞 판).
    [[card("의료/병원", ["약"]), card("문화/여가", ["여행"])], "숙소 예약 24만원", "숙소 예약", "여행", "문화/여가", "‘예약’ 속 ‘약’ 은 1단계로 이기지 않음 — 앞 판처럼 문화/여가"],
    [[card("용돈", ["커피"]), card("카페/간식", ["별다방"])], "커피머신 89000원", "커피머신", "카페/간식", "카페/간식", "‘커피머신’ 속 ‘커피’ 는 1단계로 이기지 않음 — 앞 판처럼 카페/간식"],
    [[card("용돈", ["커피"]), card("카페/간식", ["별다방"])], "커피 4500원", "커피", "카페/간식", "용돈", "의도한 바뀜 — 낱말 ‘커피’ 를 둔 사용자 분류가 먼저"],
    [[card("외식", ["모모네"]), card("기타지출", ["커피머신"])], "모모네에서 13000원", "모모네에서", "기타지출", "외식", "조사가 붙은 낱말도 1단계"],
    [[card("외식", ["모모네"]), card("기타지출", ["커피머신"])], "모모네13000원", "모모네", "기타지출", "외식", "금액과 붙여 쓴 낱말도 1단계(숫자는 낱말 경계)"],
    // 웹 직접 입력·관리자 기록 추가는 메모 없이 원문과 기본 분류만 넘긴다 — 메모의 홀로 쓴 낱말이 경계를 대신하지 않는 꼴로 경계 문자마다 본다.
    [[card("외식", ["모모네"]), card("기타지출", ["커피머신"])], "모모네13000원", "", "기타지출", "외식", "메모 없는 입력에서도 금액과 붙여 쓴 낱말은 1단계(숫자는 낱말 경계)"],
    [[card("외식", ["모모네"]), card("기타지출", ["커피머신"])], "모모네·김밥 9000원", "", "기타지출", "외식", "가운뎃점도 낱말 경계"],
    [[card("외식", ["모모네"]), card("기타지출", ["커피머신"])], "모모네,김밥 9000원", "", "기타지출", "외식", "쉼표도 낱말 경계"],
    [[card("외식", ["모모네"]), card("기타지출", ["커피머신"])], "“모모네” 13000원", "", "기타지출", "외식", "따옴표도 낱말 경계"],
    [[card("외식", ["모모네"]), card("기타지출", ["커피머신"])], "(모모네) 13000원", "(모모네)", "기타지출", "외식", "괄호로 감싼 낱말도 1단계(괄호는 글 정규화가 먼저 지운다)"],
    [[card("외식", ["모모네"]), card("기타지출", ["커피머신"])], "모모네점 13000원", "모모네점", "기타지출", "기타지출", "더 긴 낱말 속(‘모모네점’)이면 2단계 — 앞 판처럼 더 긴 기타지출 카드 이름"],
    [[card("의료/병원", ["약"]), card("기타지출", ["커피머신"])], "약도 출력 3000원", "약도 출력", "기타지출", "기타지출", "한 글자 말 뒤의 조사 꼴(‘약도’)은 낱말로 보지 않음 — 앞 판처럼"],
    [[card("의료/병원", ["약"]), card("기타지출", ["커피머신"])], "약 3000원", "약", "기타지출", "의료/병원", "한 글자 말도 홀로 쓰면 낱말"],
  ]) check(() => eq(apply(rows, raw, memo, base), expected, `③ 사용자 키워드 적용 — ${label}`), "③ keyword apply");
}

// ── ④ 음식 낱말 사전 ────────────────────────────────────────────────────────────────────────────────────────────────
{
  const cat = (text) => PARSER.parseTransaction(text)?.category || "";
  for (const [text, expected] of [
    ["마라샹궈 15000원", "외식"], ["훠궈 30000원", "외식"], ["포케 12000원", "외식"], ["분짜 11000원", "외식"], ["타코 9000원", "외식"], ["오마카세 80000원", "외식"],
    ["찜닭 25000원", "외식"], ["감자탕 30000원", "외식"], ["해장국 9000원", "외식"], ["곰탕 10000원", "외식"], ["샤브샤브 20000원", "외식"], ["순대 5000원", "외식"],
    ["탕후루 4000원", "카페/간식"], ["두쫀쿠 5000원", "카페/간식"], ["빙수 9000원", "카페/간식"], ["와플 5000원", "카페/간식"], ["호떡 2000원", "카페/간식"],
    ["젤라또 6000원", "카페/간식"], ["버블티 5500원", "카페/간식"], ["스무디 6000원", "카페/간식"], ["베이글 4000원", "카페/간식"],
    // 넓히지 않음: 끝말·속 말로 다른 물건이 음식이 되지 않는다(사전 앞 판과 같은 답 — 검증 증거 폴더 work/words-negative.md).
    ["빙수기 30000원", "기타지출"], ["와플기계 40000원", "기타지출"], ["와플메이커 35000원", "기타지출"], ["순대볶음 15000원", "기타지출"], ["목욕탕 9000원", "기타지출"],
    ["면도기 25000원", "기타지출"], ["전기밥솥 120000원", "기타지출"], ["포켓몬 카드 5000원", "기타지출"],
    // Codex 처음 검토(P1): 새 낱말이 기구·옷감·다른 말 속에서 맞지 않는다 — 타코는 정확히 ‘타코’ 일 때만(타코야끼·타코벨도 앞 판처럼 기타지출), 와플·빙수는 기구·옷감 예외,
    // 훠궈·샤브샤브는 냄비 예외(띄어 쓴 꼴은 한 칸).
    ["타코미터 25000원", "기타지출"], ["타코야끼 6000원", "기타지출"], ["타코벨 15000원", "기타지출"], ["타코 두 개 9000원", "외식"],
    ["와플팬 30000원", "기타지출"], ["와플 팬 30000원", "기타지출"], ["와플 기계 40000원", "기타지출"], ["와플 메이커 35000원", "기타지출"], ["와플머신 50000원", "기타지출"], ["와플틀 12000원", "기타지출"],
    ["빙수 기계 30000원", "기타지출"], ["빙수머신 60000원", "기타지출"], ["빙수 그릇 8000원", "기타지출"], ["와플 니트 39000원", "기타지출"], ["와플셔츠 29000원", "기타지출"], ["와플 담요 25000원", "기타지출"],
    ["훠궈 냄비 30000원", "기타지출"], ["샤브샤브냄비 45000원", "기타지출"], ["와플 팬케이크 9000원", "카페/간식"], ["크로플 와플 6000원", "카페/간식"],
    ["마라샹궈 소스 장보기 12000원", "장보기"], ["감자탕 재료 장보기 25000원", "장보기"], ["호떡믹스 장보기 6000원", "장보기"], ["배민 마라탕 23000원", "배달"],
    ["커피 4500원", "카페/간식"], ["점심 12000원 국민카드", "외식"], ["월세 50만원 이체", "주거/월세"],
  ]) check(() => eq(cat(text), expected, `④ ‘${text}’ → ${expected}`), "④ words");
}
await scene(async (fx) => {
  const reply = await say(fx, "마라샹궈 15000원");
  check(() => ok(reply.text.startsWith("01번 - 마라샹궈 / 15,000원 / - / 외식"), `④ 카카오 저장도 외식 (${head(reply.text)})`), "④ kakao");
  for (const [path, word, status] of [["/assets/ab-category-rules-v229162.js", "마라샹궈", 200]]) {
    const response = await app.fetch(new Request(`${BASE}${path}`), fx.env, { waitUntil() {}, passThroughOnException() {} });
    const body = await response.text();
    check(() => eq(response.status, status, `④ 새 분류 규칙 주소 ${path}`), "④ asset");
    check(() => ok(body.includes(word) && body.includes("탕후루") && body.includes("빙수기") && body.includes("와플팬") && body.includes('"exact":["순대","타코"]') && !body.includes('"분짜","타코"'), `④ 새 주소에 새 낱말·막는 말(타코는 exact)`), "④ asset");
    check(() => ok(/immutable/.test(response.headers.get("cache-control") || ""), "④ 1년 캐시 머리"), "④ asset");
  }
});

// ── ⑤ 1:1 좁은 자동 선택 ─────────────────────────────────────────────────────────────────────────────────────────────
// 웹에서 먼저 가입해 개인 가계부 하나(소유자)를 둔 사람 — 봇 1:1 은 appUserId 로 같은 계정. identity = 지금 웹 로그인 식별 줄의 종류.
const addWebUser = (fx, n, { role = "owner", name = "내 가계부", identity = "local" } = {}) => {
  const id = `user-web${n}`, householdId = `house-web${n}`;
  fx.db.users.push({ id, kakao_user_key: `kakao_login:${n}`, nickname: "웹사용자", created_at: "2026-12-01T00:00:00.000Z" });
  fx.db.households.push({ id: householdId, name, invite_code: `W${n}X`, created_at: "2026-12-01T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: householdId, user_id: id, role, created_at: "2026-12-01T00:00:00.000Z" });
  if (identity === "local") fx.db.accountbook_user_identities.push({ user_id: id, provider: "local", provider_subject: `qa-login-${n}`, login_name: `qa-login-${n}`, credential_hash: "qa-hash", credential_salt: "qa-salt" });
  if (identity === "local-bare") fx.db.accountbook_user_identities.push({ user_id: id, provider: "local", provider_subject: `qa-login-${n}`, login_name: `qa-login-${n}` });
  if (identity === "kakao") fx.db.accountbook_user_identities.push({ user_id: id, provider: "kakao", provider_subject: `qa-kakao-${n}` });
  return { id, householdId, invite: `W${n}X`, who: { user: hex(`bot-${n}`), appUserId: String(n) } };
};
const autoSaved = (fx, web, before, label, reply) => {
  check(() => eq(JSON.stringify(added(fx, before)), JSON.stringify([`${web.householdId}|${TODAY}|4500|e|카페/간식`]), `⑤ ${label} → 그 가계부에 저장 (${head(reply.text)})`), `⑤ ${label}`);
  check(() => eq(selectionOf(fx, web.id), web.householdId, `⑤ ${label} 선택 = 그 가계부`), `⑤ ${label}`);
  check(() => eq(markOf(fx, web.id), web.householdId, `⑤ ${label} 자동 선택 표시`), `⑤ ${label}`);
  check(() => ok(reply.text.startsWith("01번 - 커피 / 4,500원 / - / 카페/간식") && reply.text.includes("가계부: 내 가계부"), `⑤ ${label} 보통 저장 답 + 가계부 이름 (${head(reply.text)})`), `⑤ ${label}`);
};
const notAuto = (fx, userId, before, label, reply, { list = "" } = {}) => {
  check(() => ok(reply.text.startsWith(NOT_SAVED_HEAD), `⑤ ${label} → 저장하지 않았다는 안내 + 선택 물음 (${head(reply.text)})`), `⑤ ${label}`);
  if (list) check(() => ok(reply.text.includes(list), `⑤ ${label} 목록 ${list}`), `⑤ ${label}`);
  check(() => eq(JSON.stringify(added(fx, before)), "[]", `⑤ ${label} 어디에도 저장하지 않음`), `⑤ ${label}`);
  check(() => ok(!selectionOf(fx, userId), `⑤ ${label} 선택 없음`), `⑤ ${label}`);
  check(() => ok(!markOf(fx, userId), `⑤ ${label} 자동 선택 표시 없음`), `⑤ ${label}`);
};
// 지금 웹 로그인 식별 줄(로컬 = 해시·소금, 카카오 = provider_subject)이 있으면 자동으로 고른다. 첫 기록은 그 가계부에 들어가고 저장 답 한 줄도 붙는다.
for (const identity of ["local", "kakao"]) {
  await scene(async (fx) => {
    const web = addWebUser(fx, identity === "local" ? 9201 : 9202, { identity });
    const before = ids(fx);
    const reply = await say(fx, "커피 4500원", web.who);
    autoSaved(fx, web, before, `웹 로그인(${identity})`, reply);
    check(() => eq(usageLine(reply.text), "📊 이번 달 카페/간식 4,500원 · 1건", `⑤ 웹 로그인(${identity}) 첫 기록에도 ① 한 줄 (${head(reply.text)})`), "⑤ line");
    check(() => ok(reply.calls <= 50, `⑤ 웹 로그인(${identity}) 첫 기록 DB 호출 ${reply.calls} ≤ 50`), "⑤ calls");
    const second = await say(fx, "라떼 5000원", web.who);
    check(() => ok(second.text.startsWith("02번 - 라떼 / 5,000원") && fx.db.transactions.filter((r) => r.household_id === web.householdId).length === 2, `⑤ 둘째 기록은 보통 길 (${head(second.text)})`), "⑤ second");
  }, { selectBin: false });
}
// 한 글자 내용 첫 기록(‘밥 4500원’ — 열린 흐름 없음)도 저장 지점에서 고른다. 기록이 아닌 말(요약)·예산 명령은 잠금 안에서 지금 고른다. 시작도 고른다.
await scene(async (fx) => {
  const web = addWebUser(fx, 9203);
  const before = ids(fx);
  const reply = await say(fx, "밥 4500원", web.who);
  check(() => eq(JSON.stringify(added(fx, before)), JSON.stringify([`${web.householdId}|${TODAY}|4500|e|외식`]), `⑤ 한 글자 내용 첫 기록 (${head(reply.text)})`), "⑤ one letter");
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 한 글자 내용 첫 기록 표시"), "⑤ one letter");
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9204);
  const summary = await say(fx, "이번달요약", web.who);
  check(() => ok(summary.text.includes("가계부: 내 가계부") && !summary.text.startsWith(TEXT.choiceTitle), `⑤ 요약(기록 아님) → 고른 뒤 요약 (${head(summary.text)})`), "⑤ now");
  check(() => eq(selectionOf(fx, web.id), web.householdId, "⑤ 요약 → 선택"), "⑤ now");
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 요약 → 표시"), "⑤ now");
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9205);
  const budget = await say(fx, "식비 예산 50만원", web.who);
  check(() => ok(budget.text.startsWith("✅ 2026-12 식비 예산을 설정했어요."), `⑤ 예산 명령 → 고른 뒤 예산 (${head(budget.text)})`), "⑤ budget");
  check(() => ok(fx.db.accountbook_budgets.some((b) => b.household_id === web.householdId && b.category === "식비" && Number(b.amount) === 500000), "⑤ 예산은 그 가계부에"), "⑤ budget");
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 예산 명령 → 표시"), "⑤ budget");
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9206);
  const start = await say(fx, "시작", web.who);
  check(() => ok(start.text.includes("지금 가계부: 내 가계부") && !start.text.startsWith(TEXT.choiceTitle), `⑤ 시작 → 고르고 첫 화면 (${head(start.text)})`), "⑤ start");
  check(() => eq(selectionOf(fx, web.id), web.householdId, "⑤ 시작 → 선택"), "⑤ start");
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 시작 → 표시"), "⑤ start");
}, { selectBin: false });
// 고르지 않는 경우(조건 하나씩): 웹 로그인 없음(계정 키만)·해시 없는 로컬 줄·구성원·관리자·가계부 둘·방 흔적·구성원 줄 둘(승인 대기)·흔적/식별 읽기 실패·
// 초대·연결 명령·따로 산 것 나누기·열린 고르기 흐름·한 글자 내용인데 다른 흐름이 열림.
for (const [label, prepare, utterance = "커피 4500원", list = "1. 내 가계부 · 소유자"] of [
  ["웹 로그인 식별 줄 없음(카카오 로그인 계정 키만)", (fx) => addWebUser(fx, 9301, { identity: "none" })],
  ["로컬 식별 줄에 해시·소금 없음", (fx) => addWebUser(fx, 9302, { identity: "local-bare" })],
  ["구성원(소유자 아님)", (fx) => addWebUser(fx, 9303, { role: "member" }), "커피 4500원", "1. 내 가계부 · 구성원"],
  ["관리자(소유자 아님)", (fx) => addWebUser(fx, 9304, { role: "admin" }), "커피 4500원", "1. 내 가계부 · 관리자"],
  ["가계부 둘", (fx) => { const web = addWebUser(fx, 9305); fx.db.households.push({ id: "house-web9305-b", name: "둘째 가계부", invite_code: "W9305Y", created_at: "2026-12-02T00:00:00.000Z" }); fx.db.household_members.push({ household_id: "house-web9305-b", user_id: web.id, role: "owner", created_at: "2026-12-02T00:00:00.000Z" }); return web; }, "커피 4500원", "1. "],
  ["방 흔적(연결 줄)", (fx) => { const web = addWebUser(fx, 9306); putSetting(fx, runtime.kakaoGroupLinkItemSettingsKey(hex("trace-room")), JSON.stringify({ household_id: web.householdId, linked_by: web.id, linked_at: "2026-12-02T00:00:00.000Z" })); return web; }],
  ["방 흔적(방 새로 시작 표식)", (fx) => { const web = addWebUser(fx, 9307); putSetting(fx, `kakao_room_restart_v229133:${hex("restart-room")}`, JSON.stringify({ household_id: web.householdId })); return web; }],
  ["구성원 줄 둘(승인 대기)", (fx) => { const web = addWebUser(fx, 9308); fx.db.household_members.push({ household_id: web.householdId, user_id: "user-wifi", role: "pending", created_at: "2026-12-02T00:00:00.000Z" }); return web; }],
  ["초대 명령", (fx) => addWebUser(fx, 9309), "초대코드", ""],
  ["따로 산 것 나누기", (fx) => addWebUser(fx, 9310), "별도 구매 추가 커피 4500원", ""],
]) {
  await scene(async (fx) => {
    const web = prepare(fx);
    const before = ids(fx);
    const reply = await say(fx, utterance, web.who);
    if (utterance === "커피 4500원") notAuto(fx, web.id, before, label, reply, { list });
    else {
      check(() => eq(JSON.stringify(added(fx, before)), "[]", `⑤ ${label} 저장 없음 (${head(reply.text)})`), `⑤ ${label}`);
      check(() => ok(!selectionOf(fx, web.id) && !markOf(fx, web.id), `⑤ ${label} 고르지 않음 (${head(reply.text)})`), `⑤ ${label}`);
    }
  }, { selectBin: false });
}
// 흔적·식별·구성원 읽기 실패는 묻는다.
for (const [label, match] of [
  ["방 흔적 읽기 실패", ({ url, method }) => method === "GET" && url.pathname.endsWith("/accountbook_settings") && decodeURIComponent(url.search).includes("kakao_room_restart_v229133")],
  ["웹 로그인 식별 읽기 실패", ({ url, method }) => method === "GET" && url.pathname.endsWith("/accountbook_user_identities") && url.search.includes("user_id=eq.user-web9402")],
  ["구성원 읽기 실패", ({ url, method }) => method === "GET" && url.pathname.endsWith("/household_members") && url.search.includes("household_id=eq.house-web9403") && url.search.includes("limit=2")],
]) {
  await scene(async (fx) => {
    const web = addWebUser(fx, label.startsWith("방") ? 9401 : label.startsWith("웹") ? 9402 : 9403);
    const restore = intercept(async (req) => match(req) ? new Response(JSON.stringify({ message: "qa read failure" }), { status: 503, headers: { "content-type": "application/json" } }) : null);
    const before = ids(fx);
    let reply;
    try { reply = await say(fx, "커피 4500원", web.who); } finally { restore(); }
    notAuto(fx, web.id, before, label, reply);
  }, { selectBin: false });
}
// 옛 local_web: 계정 키만 있는 계정(식별 링크 표로 채팅과 이어짐) — 지금 로그인 줄이 없으면 묻는다.
await scene(async (fx) => {
  const id = "user-legacy9501", householdId = "house-legacy9501", bot = hex("legacy-bot");
  fx.db.users.push({ id, kakao_user_key: "local_web:legacy9501", nickname: "옛웹사용자", created_at: "2026-10-01T00:00:00.000Z" });
  fx.db.households.push({ id: householdId, name: "옛 가계부", invite_code: "L9501X", created_at: "2026-10-01T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: householdId, user_id: id, role: "owner", created_at: "2026-10-01T00:00:00.000Z" });
  putSetting(fx, "user_identity_links", JSON.stringify({ [`skill_identity:${bot}`]: { user_id: id, linked_at: "2026-10-01T00:00:00.000Z" } }));
  const before = ids(fx);
  const householdCount = fx.db.households.length;
  const reply = await say(fx, "커피 4500원", { user: bot });
  notAuto(fx, id, before, "옛 local_web: 키만", reply, { list: "1. 옛 가계부 · 소유자" });
  check(() => eq(fx.db.households.length, householdCount, "⑤ 옛 local_web: 키만 — 새 가계부를 만들지 않음(그 계정으로 찾음)"), "⑤ legacy");
}, { selectBin: false });
// 고르기 목록이 열려 있으면(초대코드 물음) 그 뒤의 기록에 고르지 않는다.
await scene(async (fx) => {
  const web = addWebUser(fx, 9502);
  const invite = await say(fx, "초대코드", web.who);
  check(() => ok(invite.text.startsWith("초대코드를 확인할 가계부를 선택해 주세요."), `⑤ 초대 명령은 묻는다(준비) (${head(invite.text)})`), "⑤ choice open");
  const before = ids(fx);
  const reply = await say(fx, "커피 4500원", web.who);
  check(() => ok(reply.text.startsWith(`${TEXT.notSaved}\n\n1. `), `⑤ 열린 고르기 흐름 → 안내 + 목록 (${head(reply.text)})`), "⑤ choice open");
  check(() => eq(JSON.stringify(added(fx, before)), "[]", "⑤ 열린 고르기 흐름 → 저장 없음"), "⑤ choice open");
  check(() => ok(!markOf(fx, web.id), "⑤ 열린 고르기 흐름 → 표시 없음"), "⑤ choice open");
}, { selectBin: false });
// 고르기 목록이 열린 채 흐름을 끊는 명령(‘이번달요약’ — 흐름을 닫고 아래 길로 간다)이 와도 그 요청에서는 고르지 않는다(목록이 열려 있던 요청 — 묻는 쪽).
await scene(async (fx) => {
  const web = addWebUser(fx, 9504);
  const invite = await say(fx, "초대코드", web.who);
  check(() => ok(invite.text.startsWith("초대코드를 확인할 가계부를 선택해 주세요."), `⑤ 초대 명령은 묻는다(준비) (${head(invite.text)})`), "⑤ choice open");
  const reply = await say(fx, "이번달요약", web.who);
  check(() => ok(!markOf(fx, web.id), `⑤ 열린 고르기 흐름을 끊는 명령 → 표시 없음 (${head(reply.text)})`), "⑤ choice open");
  check(() => ok(!selectionOf(fx, web.id), "⑤ 열린 고르기 흐름을 끊는 명령 → 선택 없음"), "⑤ choice open");
  check(() => ok(reply.text.startsWith(TEXT.choiceTitle), `⑤ 열린 고르기 흐름을 끊는 명령 → 목록으로 묻는다 (${head(reply.text)})`), "⑤ choice open");
}, { selectBin: false });
// Codex 처음 검토(P2): 고르기 목록이 열린 채 ‘시작’ 을 보내도 그 요청에서는 고르지 않는다(요청이 들어올 때의 흐름을 읽는다 — 예전에는 시작이 흐름을 먼저 지워 골랐다).
await scene(async (fx) => {
  const web = addWebUser(fx, 9505);
  const invite = await say(fx, "초대코드", web.who);
  check(() => ok(invite.text.startsWith("초대코드를 확인할 가계부를 선택해 주세요."), `⑤ 초대 명령은 묻는다(준비) (${head(invite.text)})`), "⑤ start choice open");
  const start = await say(fx, "시작", web.who);
  check(() => ok(!selectionOf(fx, web.id) && !markOf(fx, web.id), `⑤ 열린 고르기 흐름에서 시작 → 고르지 않음 (${head(start.text)})`), "⑤ start choice open");
  check(() => ok(start.text.startsWith(TEXT.choiceTitle) && start.text.includes("1. 내 가계부 · 소유자"), `⑤ 열린 고르기 흐름에서 시작 → 목록으로 묻는다 (${head(start.text)})`), "⑤ start choice open");
  const picked = await say(fx, "1", web.who);
  check(() => ok(picked.text.startsWith("✅ ‘내 가계부’ 가계부를 선택했어요.") && selectionOf(fx, web.id) === web.householdId && !markOf(fx, web.id), `⑤ 시작 뒤 목록에서 직접 고름 → 선택·표시 없음 (${head(picked.text)})`), "⑤ start choice open");
}, { selectBin: false });
// 한 글자 내용(강한 기록 아님)인데 다른 단계 흐름이 열려 있으면 고르지 않는다(그 흐름이 받을 수 있다).
await scene(async (fx) => {
  const web = addWebUser(fx, 9503);
  await say(fx, "이번달요약", web.who); // 고름(표시)
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 흐름 장면(준비) 고름"), "⑤ flow open");
  await say(fx, "이름설정", web.who); // 이름 흐름 열기
  dropSetting(fx, `kakao_selected_household_v2251:${web.id}`);
  dropSetting(fx, `kakao_auto_selected_v229162:${web.id}`);
  const before = ids(fx);
  const reply = await say(fx, "밥 4500원", web.who);
  check(() => ok(added(fx, before).length === 0 || !markOf(fx, web.id), `⑤ 다른 흐름이 열린 한 글자 기록 → 고르지 않음 (${head(reply.text)})`), "⑤ flow open");
  check(() => ok(!markOf(fx, web.id), "⑤ 다른 흐름이 열린 한 글자 기록 → 표시 없음"), "⑤ flow open");
  check(() => ok(reply.text.startsWith(`${TEXT.notSaved}\n\n${TEXT.choiceTitle}`), `⑤ 다른 흐름이 열린 한 글자 기록 → 예전처럼 저장하지 않았다는 안내 + 목록 (${head(reply.text)})`), "⑤ flow open");
}, { selectBin: false });
// 2-1 잠금 밖 저장 막기: 자동 선택 → (예전 74dd2854 가 잠금을 놓던 자리) 방 연결 → INSERT. 방 연결이 실패하거나 방 가계부에 저장 0 이어야 한다(둘 다 성공 금지).
await scene(async (fx) => {
  const web = addWebUser(fx, 9601);
  const room = hex("race-insert");
  let bound = null, fired = false;
  const restore = intercept(async ({ url, method }) => {
    if (!fired && method === "POST" && url.pathname.endsWith("/transactions")) {
      fired = true;
      bound = await runtime.bindKakaoGroupByInviteCode(fx.env, { id: web.id }, room, web.invite).catch((error) => ({ ok: false, error: String(error?.message || error) }));
    }
    return null;
  });
  const before = ids(fx);
  let reply;
  try { reply = await say(fx, "커피 4500원", web.who); } finally { restore(); }
  const saved = added(fx, before).length;
  check(() => ok(fired, "⑤ 2-1 INSERT 직전 방 연결 시도(준비)"), "⑤ race insert");
  check(() => ok(!(bound?.ok === true && saved > 0), `⑤ 2-1 방 연결 성공과 그 가계부 저장이 함께 나지 않는다 (연결 ${JSON.stringify(bound).slice(0, 80)}, 저장 ${saved})`), "⑤ race insert");
  check(() => ok(bound?.ok !== true && saved === 1, `⑤ 2-1 잠금을 쥔 동안 방 연결이 실패하고 기록은 저장 (${head(reply.text)})`), "⑤ race insert");
  // 그 뒤 방을 이으면 자동 선택을 비우고 표시를 지운다(2-5). 다음 1:1 기록은 방 흔적 때문에 묻는다.
  const later = await runtime.bindKakaoGroupByInviteCode(fx.env, { id: web.id }, room, web.invite);
  check(() => ok(later?.ok === true, "⑤ 2-5 나중에 방 연결 성공(준비)"), "⑤ race insert");
  check(() => eq(selectionOf(fx, web.id), "", "⑤ 2-5 방 연결이 자동 선택을 비움"), "⑤ race insert");
  check(() => ok(!markOf(fx, web.id), "⑤ 2-5 방 연결이 표시를 지움"), "⑤ race insert");
  const after = ids(fx);
  const next = await say(fx, "커피 4500원", web.who);
  notAuto(fx, web.id, after, "2-5 연결 뒤 1:1 기록", next);
}, { selectBin: false });
// 방 연결이 잠금을 쥔 동안 온 첫 기록은 잠금을 잡지 못해 묻는다(저장 0).
await scene(async (fx) => {
  const web = addWebUser(fx, 9602);
  const room = hex("race-bind-first");
  let reply = null, fired = false;
  const restore = intercept(async ({ url, method, init }) => {
    if (!fired && method !== "GET" && url.pathname.endsWith("/accountbook_settings") && String(init?.body || "").includes(web.householdId) && String(init?.body || "").includes("linked_by")) {
      fired = true;
      reply = await say(fx, "커피 4500원", web.who);
    }
    return null;
  });
  let bound;
  const before = ids(fx);
  try { bound = await runtime.bindKakaoGroupByInviteCode(fx.env, { id: web.id }, room, web.invite); } finally { restore(); }
  // Codex 처음 검토(검사 P2): 중첩 요청이 실제로 돌고 답이 있었는지 먼저 본다(예전에는 `if (reply)` 안에서만 보아, 중첩 요청이 돌지 않으면 아래 검사가 사라졌다).
  check(() => ok(fired && bound?.ok === true && !!reply, `⑤ 2-1 방 연결 도중 1:1 첫 기록(준비 — 중첩 요청 ${fired ? "돎" : "안 돎"}·답 ${reply ? "있음" : "없음"})`), "⑤ race bind");
  notAuto(fx, web.id, before, "2-1 방 연결이 잠금을 쥔 동안", reply || { text: "", buttons: [] });
}, { selectBin: false });
// Codex 처음 검토(P1): 잠금 안에서 다시 읽은 최신 역할로 쓰기 권한을 본다 — 처음 읽은 뒤 같은 가계부가 골라지고 역할이 조회 전용이 되면 저장하지 않는다(저장에는 다시
// 읽은 맥락을 넘긴다).
await scene(async (fx) => {
  const web = addWebUser(fx, 9606);
  let flipped = false;
  const restore = intercept(async ({ url, method, init }) => {
    if (!flipped && method === "POST" && url.pathname.endsWith("/rpc/accountbook_claim_operation") && String(init?.body || "").includes(`household-settings-rmw:${web.householdId}`)) {
      flipped = true;
      fx.db.household_members.find((m) => m.user_id === web.id).role = "viewer";
      putSetting(fx, `kakao_selected_household_v2251:${web.id}`, web.householdId);
    }
    return null;
  });
  const before = ids(fx);
  let reply;
  try { reply = await say(fx, "커피 4500원", web.who); } finally { restore(); }
  check(() => ok(flipped && !!reply, "⑤ 잠금 직전 역할 강등·같은 가계부 고름(준비)"), "⑤ role");
  check(() => eq(JSON.stringify(added(fx, before)), "[]", `⑤ 최신 역할이 조회 전용이면 저장하지 않음 (${head(reply?.text)})`), "⑤ role");
  check(() => ok(String(reply?.text || "").startsWith("👀 조회 전용 권한입니다.\n가계부: 내 가계부"), `⑤ 조회 전용 안내 (${head(reply?.text)})`), "⑤ role");
}, { selectBin: false });
// 2-2 새 선택 덮지 않음: 앞 요청이 후보를 읽은 뒤 새 가계부를 만들고 고르면, 앞 요청은 옛 가계부에 저장하지 않고 새 선택을 그대로 둔다.
await scene(async (fx) => {
  const web = addWebUser(fx, 9603);
  let fired = false;
  const restore = intercept(async ({ url, method, init }) => {
    if (!fired && method === "POST" && url.pathname.endsWith("/rpc/accountbook_claim_operation") && String(init?.body || "").includes(`household-settings-rmw:${web.householdId}`)) {
      fired = true;
      fx.db.households.push({ id: "house-web9603-new", name: "새 가계부", invite_code: "W9603Y", created_at: "2026-12-05T00:00:00.000Z" });
      fx.db.household_members.push({ household_id: "house-web9603-new", user_id: web.id, role: "owner", created_at: "2026-12-05T00:00:00.000Z" });
      putSetting(fx, `kakao_selected_household_v2251:${web.id}`, "house-web9603-new");
    }
    return null;
  });
  const before = ids(fx);
  let reply;
  try { reply = await say(fx, "커피 4500원", web.who); } finally { restore(); }
  check(() => ok(fired, "⑤ 2-2 잠금 잡기 직전 새 가계부 고름(준비)"), "⑤ race select");
  check(() => eq(selectionOf(fx, web.id), "house-web9603-new", "⑤ 2-2 새 선택을 덮지 않는다"), "⑤ race select");
  check(() => eq(JSON.stringify(added(fx, before)), "[]", `⑤ 2-2 옛 가계부에 저장하지 않는다 (${head(reply.text)})`), "⑤ race select");
  check(() => ok(reply.text.startsWith(NOT_SAVED_HEAD), `⑤ 2-2 앞 요청은 묻는다 (${head(reply.text)})`), "⑤ race select");
  check(() => ok(!markOf(fx, web.id), "⑤ 2-2 표시 없음"), "⑤ race select");
}, { selectBin: false });
// 2-2 쓰기 직전(표시를 쓴 뒤·선택 쓰기 전)에 선택 줄이 생기면 덮지 않는다 — 조건부 쓰기(없던 줄은 on_conflict 없는 넣기, 있던 줄은 처음 값일 때만 PATCH).
await scene(async (fx) => {
  const web = addWebUser(fx, 9605);
  let fired = false;
  const restore = intercept(async ({ url, method, init }) => {
    if (!fired && method === "POST" && url.pathname.endsWith("/accountbook_settings") && String(init?.body || "").includes(`kakao_auto_selected_v229162:${web.id}`)) {
      fired = true;
      putSetting(fx, `kakao_selected_household_v2251:${web.id}`, "house-elsewhere");
    }
    return null;
  });
  const before = ids(fx);
  let reply;
  try { reply = await say(fx, "커피 4500원", web.who); } finally { restore(); }
  check(() => ok(fired, "⑤ 2-2 표시를 쓰는 순간 다른 선택이 생김(준비)"), "⑤ write race");
  check(() => eq(selectionOf(fx, web.id), "house-elsewhere", "⑤ 2-2 쓰기 직전에 생긴 선택을 덮지 않는다"), "⑤ write race");
  check(() => eq(JSON.stringify(added(fx, before)), "[]", `⑤ 2-2 그 요청은 저장하지 않는다 (${head(reply.text)})`), "⑤ write race");
  check(() => ok(!markOf(fx, web.id), "⑤ 2-2 쓰지 못하면 방금 쓴 표시를 지운다"), "⑤ write race");
  check(() => ok(reply.text.startsWith(TEXT.notSaved), `⑤ 2-2 그 요청은 묻는다 (${head(reply.text)})`), "⑤ write race");
}, { selectBin: false });
// 2-2 같은 사람의 두 첫 기록: 앞 요청이 고른 뒤 뒤 요청은 같은 선택을 보고 그대로 저장한다(다시 쓰지 않는다).
await scene(async (fx) => {
  const web = addWebUser(fx, 9604);
  let fired = false, inner = null;
  const restore = intercept(async ({ url, method, init }) => {
    if (!fired && method === "POST" && url.pathname.endsWith("/rpc/accountbook_claim_operation") && String(init?.body || "").includes(`household-settings-rmw:${web.householdId}`)) {
      fired = true;
      inner = await say(fx, "라떼 5000원", web.who);
    }
    return null;
  });
  const before = ids(fx);
  let reply;
  try { reply = await say(fx, "커피 4500원", web.who); } finally { restore(); }
  const rows = added(fx, before);
  check(() => ok(fired && inner, "⑤ 2-2 두 요청 겹침(준비)"), "⑤ twice");
  check(() => eq(rows.length, 2, `⑤ 2-2 두 기록 모두 그 가계부에 (${rows.join(" ")} / ${head(inner?.text)} / ${head(reply.text)})`), "⑤ twice");
  check(() => ok(rows.every((r) => r.startsWith(`${web.householdId}|`)), "⑤ 2-2 두 기록의 가계부"), "⑤ twice");
  check(() => eq(selectionOf(fx, web.id), web.householdId, "⑤ 2-2 선택 하나"), "⑤ twice");
}, { selectBin: false });
// 2-4 사람이 직접 고르면 표시를 지운다 → 그 뒤 방을 이어도 사람이 고른 선택은 그대로다(번호로 고르기·‘가계부 바꾸기’ 바로 고르기 둘 다).
await scene(async (fx) => {
  const web = addWebUser(fx, 9701);
  await say(fx, "이번달요약", web.who);
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 2-4 자동 선택(준비)"), "⑤ manual");
  const picked = await say(fx, "가계부 바꾸기", web.who);
  check(() => ok(picked.text.startsWith("✅ ‘내 가계부’ 가계부를 선택했어요."), `⑤ 2-4 ‘가계부 바꾸기’ 바로 고르기 (${head(picked.text)})`), "⑤ manual");
  check(() => ok(!markOf(fx, web.id), "⑤ 2-4 직접 고르면 표시를 지운다"), "⑤ manual");
  const bound = await runtime.bindKakaoGroupByInviteCode(fx.env, { id: web.id }, hex("manual-room"), web.invite);
  check(() => ok(bound?.ok === true, "⑤ 2-4 방 연결(준비)"), "⑤ manual");
  check(() => eq(selectionOf(fx, web.id), web.householdId, "⑤ 2-4 사람이 고른 선택은 방 연결 뒤에도 그대로"), "⑤ manual");
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9702);
  await say(fx, "이번달요약", web.who);
  fx.db.households.push({ id: "house-web9702-b", name: "둘째 가계부", invite_code: "W9702Y", created_at: "2026-12-05T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: "house-web9702-b", user_id: web.id, role: "owner", created_at: "2026-12-05T00:00:00.000Z" });
  const list = await say(fx, "가계부 바꾸기", web.who);
  check(() => ok(list.text.startsWith(TEXT.choiceTitle), `⑤ 2-4 가계부 둘 → 목록(준비) (${head(list.text)})`), "⑤ manual number");
  const mine = (list.text.match(/(\d+)\. 내 가계부/) || [])[1] || "";
  check(() => ok(mine, `⑤ 2-4 목록에 ‘내 가계부’ 번호 (${head(list.text)})`), "⑤ manual number");
  const chosen = await say(fx, mine, web.who);
  check(() => ok(chosen.text.startsWith("✅ ‘내 가계부’ 가계부를 선택했어요."), `⑤ 2-4 번호로 고름 (${head(chosen.text)})`), "⑤ manual number");
  check(() => ok(!markOf(fx, web.id), "⑤ 2-4 번호로 고르면 표시를 지운다"), "⑤ manual number");
  const bound = await runtime.bindKakaoGroupByInviteCode(fx.env, { id: web.id }, hex("manual-number-room"), web.invite);
  check(() => ok(bound?.ok === true && selectionOf(fx, web.id) === web.householdId, "⑤ 2-4 번호로 고른 선택은 방 연결 뒤에도 그대로"), "⑤ manual number");
}, { selectBin: false });
// 2-4 표시 지우기가 실패하면 선택을 쓰지 않는다(던진다 — 표시가 사람이 고른 선택 옆에 남지 않게).
await scene(async (fx) => {
  const web = addWebUser(fx, 9703);
  await say(fx, "이번달요약", web.who);
  fx.db.households.push({ id: "house-web9703-b", name: "둘째 가계부", invite_code: "W9703Y", created_at: "2026-12-05T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: "house-web9703-b", user_id: web.id, role: "owner", created_at: "2026-12-05T00:00:00.000Z" });
  const listed = await say(fx, "가계부 바꾸기", web.who);
  const other = (listed.text.match(/(\d+)\. 둘째 가계부/) || [])[1] || "";
  check(() => ok(other, `⑤ 2-4 목록에 ‘둘째 가계부’ 번호 (${head(listed.text)})`), "⑤ manual fail");
  const restore = intercept(async ({ url, method }) => method === "DELETE" && url.pathname.endsWith("/accountbook_settings") && decodeURIComponent(url.search).includes(`kakao_auto_selected_v229162:${web.id}`)
    ? new Response(JSON.stringify({ message: "qa delete failure" }), { status: 503, headers: { "content-type": "application/json" } }) : null);
  try { await say(fx, other, web.who); } finally { restore(); }
  check(() => eq(selectionOf(fx, web.id), web.householdId, "⑤ 2-4 표시 지우기 실패 → 선택을 바꾸지 않음"), "⑤ manual fail");
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 2-4 표시 지우기 실패 → 표시와 선택이 함께 그대로"), "⑤ manual fail");
}, { selectBin: false });
// 2-4 (Codex 처음 검토 뒤): 목록 고르기는 이제 그 가계부 잠금 안의 고르기(setKakaoSelectedHouseholdLockedV229162)라, 표시를 지우는 예전 함수(setKakaoSelectedHousehold)는
// 이미 참여한 가계부를 ‘참여 CODE’ 로 고르는 길·새 가계부를 만든 뒤 고르는 길에 남았다 — 그 길도 표시를 지우고, 지우기가 실패하면 선택을 쓰지 않는다.
await scene(async (fx) => {
  const web = addWebUser(fx, 9707);
  await say(fx, "이번달요약", web.who);
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 2-4 참여 코드 — 자동 선택(준비)"), "⑤ manual join");
  fx.db.households.push({ id: "house-web9707-b", name: "둘째 가계부", invite_code: "W9707Y", created_at: "2026-12-05T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: "house-web9707-b", user_id: web.id, role: "owner", created_at: "2026-12-05T00:00:00.000Z" });
  const joined = await say(fx, "참여 W9707Y", web.who);
  check(() => eq(selectionOf(fx, web.id), "house-web9707-b", `⑤ 2-4 이미 참여한 가계부를 참여 코드로 고름 (${head(joined.text)})`), "⑤ manual join");
  check(() => ok(!markOf(fx, web.id), "⑤ 2-4 참여 코드로 고르면 표시를 지운다"), "⑤ manual join");
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9708);
  await say(fx, "이번달요약", web.who);
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 2-4 참여 코드 실패 — 자동 선택(준비)"), "⑤ manual join fail");
  fx.db.households.push({ id: "house-web9708-b", name: "둘째 가계부", invite_code: "W9708Y", created_at: "2026-12-05T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: "house-web9708-b", user_id: web.id, role: "owner", created_at: "2026-12-05T00:00:00.000Z" });
  const restore = intercept(async ({ url, method }) => method === "DELETE" && url.pathname.endsWith("/accountbook_settings") && decodeURIComponent(url.search).includes(`kakao_auto_selected_v229162:${web.id}`)
    ? new Response(JSON.stringify({ message: "qa delete failure" }), { status: 503, headers: { "content-type": "application/json" } }) : null);
  try { await say(fx, "참여 W9708Y", web.who); } finally { restore(); }
  check(() => eq(selectionOf(fx, web.id), web.householdId, "⑤ 2-4 참여 코드 — 표시 지우기 실패 → 선택을 바꾸지 않음"), "⑤ manual join fail");
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 2-4 참여 코드 — 표시와 선택이 함께 그대로"), "⑤ manual join fail");
}, { selectBin: false });
// Codex 처음 검토(P2): 방 연결 정리(표시 읽기 → 선택 비우기)와 사람이 직접 고르기는 같은 가계부 잠금으로 줄을 선다 — 방 연결이 잠금을 쥔 동안 목록에서 같은 가계부를
// 고르면 지금은 고르지 못했다고 하고 같은 목록을 다시 보여 준다(흐름은 열린 채). 방 연결이 끝난 뒤 다시 고르면 그 선택이 남는다(예전에는 방 연결의 비우기가 방금 사람이
// 고른 선택까지 지웠다).
await scene(async (fx) => {
  const web = addWebUser(fx, 9704);
  await say(fx, "이번달요약", web.who);
  check(() => eq(markOf(fx, web.id), web.householdId, "⑤ 같은 가계부 다시 고르기 — 자동 선택(준비)"), "⑤ manual race");
  fx.db.households.push({ id: "house-web9704-b", name: "둘째 가계부", invite_code: "W9704Y", created_at: "2026-12-05T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: "house-web9704-b", user_id: web.id, role: "owner", created_at: "2026-12-05T00:00:00.000Z" });
  const list = await say(fx, "가계부 바꾸기", web.who);
  const mine = (list.text.match(/(\d+)\. 내 가계부/) || [])[1] || "";
  check(() => ok(mine, `⑤ 같은 가계부 다시 고르기 — 목록(준비) (${head(list.text)})`), "⑤ manual race");
  let manual = null, fired = false;
  const restore = intercept(async ({ url, method }) => {
    if (!fired && method === "PATCH" && url.pathname.endsWith("/accountbook_settings") && decodeURIComponent(url.search).includes("kakao_selected_household_v2251")) {
      fired = true;
      manual = await say(fx, mine, web.who);
    }
    return null;
  });
  let bound;
  try { bound = await runtime.bindKakaoGroupByInviteCode(fx.env, { id: web.id }, hex("race-manual-same"), web.invite); } finally { restore(); }
  check(() => ok(fired && !!manual && bound?.ok === true, `⑤ 방 연결 정리 도중 같은 가계부 직접 고르기(준비 — 중첩 요청 ${fired ? "돎" : "안 돎"}·답 ${manual ? "있음" : "없음"}·연결 ${bound?.ok})`), "⑤ manual race");
  check(() => ok(String(manual?.text || "").startsWith("그 가계부의 설정을 바꾸는 중이라 지금은 고르지 못했어요. 잠시 후 아래에서 다시 선택해 주세요.\n\n") && String(manual?.text || "").includes(`${mine}. 내 가계부`),
    `⑤ 잠금을 쥔 동안 직접 고르기 → 다시 고르게 (${head(manual?.text)})`), "⑤ manual race");
  check(() => ok(!selectionOf(fx, web.id) && !markOf(fx, web.id), "⑤ 방 연결이 자동 선택을 비우고 표시를 지움(사람의 고르기는 아직 없음)"), "⑤ manual race");
  const again = await say(fx, mine, web.who);
  check(() => ok(again.text.startsWith("✅ ‘내 가계부’ 가계부를 선택했어요."), `⑤ 방 연결 뒤 같은 목록에서 다시 고름 (${head(again.text)})`), "⑤ manual race");
  check(() => ok(selectionOf(fx, web.id) === web.householdId && !markOf(fx, web.id), "⑤ 다시 고른 선택이 남고 표시는 없다"), "⑤ manual race");
}, { selectBin: false });
// #4: ‘가계부 바꾸기’ 의 바로 고르기도 잠금 안에서 흔적을 다시 본다(흔적을 읽은 뒤 연결이 끝나면 목록). 처음 읽은 선택 값이 그사이 바뀌면 덮지 않는다.
await scene(async (fx) => {
  const web = addWebUser(fx, 9801, { identity: "none" });
  let fired = false;
  const restore = intercept(async ({ url, method, init }) => {
    if (!fired && method === "POST" && url.pathname.endsWith("/rpc/accountbook_claim_operation") && String(init?.body || "").includes(`household-settings-rmw:${web.householdId}`)) {
      fired = true;
      putSetting(fx, runtime.kakaoGroupLinkItemSettingsKey(hex("switch-room")), JSON.stringify({ household_id: web.householdId, linked_by: web.id, linked_at: "2026-12-05T00:00:00.000Z" }));
    }
    return null;
  });
  let reply;
  try { reply = await say(fx, "가계부 바꾸기", web.who); } finally { restore(); }
  check(() => ok(fired && reply.text.startsWith(TEXT.choiceTitle), `⑤ #4 잠금 직전 방 연결 → 목록 (${head(reply.text)})`), "⑤ #4");
  check(() => ok(!selectionOf(fx, web.id), "⑤ #4 묻지 않고 고르지 않는다"), "⑤ #4");
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9802, { identity: "none" });
  let fired = false;
  const restore = intercept(async ({ url, method, init }) => {
    if (!fired && method === "POST" && url.pathname.endsWith("/rpc/accountbook_claim_operation") && String(init?.body || "").includes(`household-settings-rmw:${web.householdId}`)) {
      fired = true;
      putSetting(fx, `kakao_selected_household_v2251:${web.id}`, "house-elsewhere");
    }
    return null;
  });
  let reply;
  try { reply = await say(fx, "가계부 바꾸기", web.who); } finally { restore(); }
  check(() => ok(fired && reply.text.startsWith(TEXT.choiceTitle), `⑤ #4 그사이 선택이 바뀌면 목록 (${head(reply.text)})`), "⑤ #4 changed");
  check(() => eq(selectionOf(fx, web.id), "house-elsewhere", "⑤ #4 그사이 바뀐 선택을 덮지 않는다"), "⑤ #4 changed");
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9803, { identity: "none" });
  const reply = await say(fx, "가계부 바꾸기", web.who);
  check(() => ok(reply.text.startsWith("✅ ‘내 가계부’ 가계부를 선택했어요."), `⑤ #4 흔적 없는 하나는 바로 고른다(그대로) (${head(reply.text)})`), "⑤ #4 plain");
  check(() => eq(selectionOf(fx, web.id), web.householdId, "⑤ #4 바로 고른 선택"), "⑤ #4 plain");
  check(() => ok(!markOf(fx, web.id), "⑤ #4 사람이 고른 것이라 표시 없음"), "⑤ #4 plain");
}, { selectBin: false });
// 2-5 방 연결 정리 묶음: 표시 15개는 한 요청 안에서 정리되고(읽기 1·선택 PATCH 1·표시 DELETE 1) 연결이 된다. 51개면 50개만 정리하고 연결하지 않으며, 다시 하면 이어진다.
// 표시의 가계부가 다르거나 선택 값이 이미 다른 사람은 건드리지 않는다.
for (const count of [0, 15, 51]) {
  await scene(async (fx) => {
    const marks = (n) => Array.from({ length: n }, (_, i) => `user-mark${String(i).padStart(3, "0")}`);
    for (const uid of marks(count)) {
      putSetting(fx, `kakao_auto_selected_v229162:${uid}`, "house-home");
      putSetting(fx, `kakao_selected_household_v2251:${uid}`, "house-home");
    }
    putSetting(fx, "kakao_auto_selected_v229162:user-other-house", "house-trip");
    putSetting(fx, "kakao_selected_household_v2251:user-other-house", "house-trip");
    putSetting(fx, "kakao_auto_selected_v229162:user-moved", "house-home");
    putSetting(fx, "kakao_selected_household_v2251:user-moved", "house-trip");
    const reply = await say(fx, "단톡방 연결 HOME2265", { room: hex(`marks-${count}`) });
    const left = fx.db.accountbook_settings.filter((r) => String(r.key).startsWith("kakao_auto_selected_v229162:") && r.value === "house-home").length;
    const total = count + 1; // + user-moved(표시는 이 가계부, 선택은 다른 가계부)
    if (total <= 50) {
      check(() => ok(reply.text.includes("단톡방 연결 완료"), `⑤ 2-5 표시 ${count}개 → 연결 (${head(reply.text)})`), "⑤ marks");
      check(() => ok(reply.calls <= 50, `⑤ 2-5 표시 ${count}개 → DB 호출 ${reply.calls} ≤ 50`), "⑤ marks");
      check(() => eq(left, 0, `⑤ 2-5 표시 ${count}개 → 이 가계부 표시 0`), "⑤ marks");
      check(() => ok(marks(count).every((uid) => selectionOf(fx, uid) === ""), `⑤ 2-5 표시 ${count}개 → 그 사람들의 선택을 비움`), "⑤ marks");
    } else {
      check(() => ok(!reply.text.includes("단톡방 연결 완료"), `⑤ 2-5 표시 ${total}개 → 연결하지 않음 (${head(reply.text)})`), "⑤ marks");
      check(() => eq(left, total - 50, `⑤ 2-5 표시 ${total}개 → 50개 정리·${total - 50}개 남음`), "⑤ marks");
      check(() => ok(!settingOf(fx, runtime.kakaoGroupLinkItemSettingsKey(hex(`marks-${count}`))), "⑤ 2-5 넘친 첫 시도는 연결 줄을 쓰지 않음"), "⑤ marks");
      const again = await say(fx, "단톡방 연결 HOME2265", { room: hex(`marks-${count}`) });
      const leftAgain = fx.db.accountbook_settings.filter((r) => String(r.key).startsWith("kakao_auto_selected_v229162:") && r.value === "house-home").length;
      check(() => ok(again.text.includes("단톡방 연결 완료") && leftAgain === 0, `⑤ 2-5 다시 하면 이어서 정리하고 연결 (${head(again.text)})`), "⑤ marks");
    }
    check(() => ok(selectionOf(fx, "user-other-house") === "house-trip" && markOf(fx, "user-other-house") === "house-trip", "⑤ 2-5 다른 가계부의 표시는 그대로"), "⑤ marks");
    check(() => eq(selectionOf(fx, "user-moved"), "house-trip", "⑤ 2-5 선택 값이 이미 다른 사람의 선택은 비우지 않음"), "⑤ marks");
  });
}
// Codex 처음 검토(검사 P2): K3 첫 기록 한 건·세 건과 고른 가계부가 있는 사람의 세 건 저장 DB 호출(답까지/뒤의 일까지)을 적어 둔다 — 한 요청의 바깥 요청 상한 50 안.
for (const [label, utterance, rows, expected, web] of [
  ["K3 첫 기록 한 건", "커피 4500원", 1, "34/36", 9901],
  ["K3 첫 기록 세 건", "커피 4500원\n라떼 5000원\n빵 3000원", 3, "32/34", 9902],
  ["고른 가계부 세 건", "커피 4500원\n라떼 5000원\n빵 3000원", 3, "9/11", 0],
]) {
  await scene(async (fx) => {
    const who = web ? addWebUser(fx, web).who : { user: BIN };
    const before = ids(fx);
    const reply = await say(fx, utterance, who);
    check(() => eq(added(fx, before).length, rows, `⑤ ${label} 저장(준비) (${head(reply.text)})`), "⑤ calls record");
    check(() => ok(reply.calls <= 50, `⑤ ${label} DB 호출(뒤의 일까지) ${reply.calls} ≤ 50`), "⑤ calls record");
    check(() => eq(`${reply.inlineCalls}/${reply.calls}`, expected, `⑤ ${label} DB 호출 기록 — 답까지/뒤의 일까지`), "⑤ calls record");
  }, { selectBin: !web });
}
// Codex 처음 검토(P2): 나간 가계부의 옛 선택을 비우는 쓰기도 조건부다 — 처음 읽은 옛 값일 때만 비운다(그사이 다른 요청이 새 가계부를 고르면 그 선택을 지우지 않는다).
// 관리 화면·가계부 나가기의 같은 쓰기도 같은 꼴(더 찾음 — 아래 소스 대조).
await scene(async (fx) => {
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-gone");
  let raced = false;
  const restore = intercept(async ({ url, method, init }) => {
    if (!raced && method !== "GET" && url.pathname.endsWith("/accountbook_settings") && (String(init?.body || "") + decodeURIComponent(url.search)).includes("kakao_selected_household_v2251:user-bin") && String(init?.body || "").includes('"value":""')) {
      raced = true;
      putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-trip");
    }
    return null;
  });
  let reply;
  try { reply = await say(fx, "이번달요약"); } finally { restore(); }
  check(() => ok(raced && !!reply, `⑤ 옛 선택 정리 직전 다른 요청이 고름(준비 — ${raced ? "돎" : "안 돎"})`), "⑤ stale clear");
  check(() => eq(selectionOf(fx, "user-bin"), "house-trip", "⑤ 옛 선택 정리가 그사이 고른 선택을 지우지 않는다"), "⑤ stale clear");
}, { selectBin: false });
await scene(async (fx) => {
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-gone");
  const reply = await say(fx, "이번달요약");
  check(() => eq(selectionOf(fx, "user-bin"), "", `⑤ 겹침이 없으면 옛 선택을 예전처럼 비움 (${head(reply.text)})`), "⑤ stale clear");
  putSetting(fx, "kakao_selected_household_v2251:user-wifi", "house-trip");
  await HBC.clearKakaoSelectedHousehold(fx.env, "user-wifi", { ifValue: "house-home" });
  check(() => eq(selectionOf(fx, "user-wifi"), "house-trip", "⑤ 조건부 비우기 — 읽은 값이 아니면 그대로"), "⑤ stale clear");
  await HBC.clearKakaoSelectedHousehold(fx.env, "user-wifi", { ifValue: "house-trip" });
  check(() => eq(selectionOf(fx, "user-wifi"), "", "⑤ 조건부 비우기 — 읽은 값이면 비움"), "⑤ stale clear");
}, { selectBin: false });
{
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(new URL(`${entry.name}/`, dir)) : entry.name.endsWith(".js") ? [new URL(entry.name, dir)] : []);
  const calls = [];
  for (const file of walk(MODULE_SOURCES)) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(/await clearKakaoSelectedHousehold\(([^)]*)\)/g)) calls.push(`${file.pathname.split("/modules/")[1]}: ${m[1]}`);
  }
  check(() => ok(calls.length >= 4 && calls.every((c) => /ifValue:/.test(c)), `⑤ 선택 비우기 부르는 곳 ${calls.length}곳이 모두 조건부(ifValue) (${calls.filter((c) => !/ifValue:/.test(c)).join(" / ") || "모두"})`), "⑤ stale clear source");
}
// 고른 가계부가 있는 사람은 예전 그대로(표시를 쓰지 않는다).
await scene(async (fx) => {
  const before = ids(fx);
  const reply = await say(fx, "커피 4500원");
  check(() => eq(JSON.stringify(added(fx, before)), JSON.stringify([`house-home|${TODAY}|4500|e|카페/간식`]), `⑤ 고른 가계부가 있으면 그 가계부에 (${head(reply.text)})`), "⑤ selected");
  check(() => ok(!anyMark(fx), "⑤ 고른 가계부가 있으면 표시 없음"), "⑤ selected");
});

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
