// 카카오 흐름·해석 결함 고침 검사(2026-12-08 — 12-07 외부 검토 분류 보고와 앞 판 후속 F-3·F-6 — K 갈래). 금액·날짜 읽기는 넓히지 않았다: 새 판정은 해석기가 낸 기록과
// 받은 글의 낱말만 보고, 애매하면 저장하지 않고 되묻는다. DB 구조·SQL·운영 변수·새 설정 줄·1년 캐시 자산은 바꾸지 않았다(수정 창 세션 줄·키워드 줄은 예전 그대로).
//  K1  단톡방 분류 단추 두 걸음: 저장 답의 단추는 ‘NN번 낱말 분류’ 하나(14자 안, 단추 이름 = 보내는 글, 오늘 기록만) → 그 글을 보내면 그 기록의 분류 단계가 열려
//      분류 이름 단추(기본 분류 + 가계부 분류 가운데 고를 수 있는 것, 10개까지)와 ‘목록에 없는 분류는 이름을 보내 주세요’ → 이름·번호로 바꾸고 키워드를 기억한다.
//      첫 걸음에서 번호의 기록이 다르면(이미 다른 분류·낱말 다름·없는 번호) 바꾸지 않고 알리고, 둘째 걸음 전에 기록이 바뀌면(다른 사람의 금액 고침) 바꾸지 않는다.
//      분류 단계에서 금액·내용이 든 기록 꼴(‘밥 5000원’·‘모모 9000원’)은 두 길 안내(아무것도 바꾸지 않음), 강한 기록 말(‘커피 4500원’)은 예전처럼 새 기록.
//      1:1 단추는 그대로(1:1 에서 쓴 첫 걸음 글은 받는다). 기록만 구성원은 단추 없음·글은 거절. 직접 쓴 ‘NN번 낱말 분류 X’ 는 그대로 받는다. 열린 다른 창 위에서도 연다.
//  K2  ‘X랑/하고 Y 금액’ 한 줄에서 한 건만 나오면 원문·메모를 줄 전체로, 나눈 한 건이 기본 분류(기타지출)면 분류도 줄 전체로 — 줄 전체로 읽은 금액·날짜·구분·결제수단이
//      나눈 한 건과 같을 때만. 이미 정해진 분류·여러 줄 글·‘그리고’·수입으로 읽히는 줄 전체는 그대로. 앞 조각이 다른 두 말은 더는 같은 문장(중복)이 아니다.
//      원문이 줄 전체라 저장 전 안전망도 앞 조각을 본다(앞 조각의 읽지 못한 날짜 말 ‘어제는’ 은 날짜 되묻기).
//  K3  띄어 쓴 건물 번호(‘101 동 관리비 50000원’·‘101 호 관리비 50000원’·‘101 동 관리비 187000’) 되묻기 — 붙여 쓴 꼴·띄어 쓴 외화 ‘N 동’(외화 되묻기)·‘4500 동생’·‘3000 호떡’ 은 그대로.
//  K4  남이 낸 돈(‘치킨 24000원 친구가 냈어’·‘친구가 24000원 냈어’·‘엄마가 카드로 결제했어 …’·‘회사에서 사준 점심 12000원’) 되묻기 — ‘회사에서 냈어’·‘내가 냈어’·
//      ‘친구 거 내가 냈어’·앞 절의 주어(‘부장님이 … 내라 해서 냈다’·‘선생님이 … 잡아주셔서 … 냈어요’)·사람 주어의 관형 꼴·‘지출’ 을 붙인 말은 그대로.
// DB 호출: 되묻기는 앞 판 되묻기 길 실측(1:1 3·방 7) 이하이고 쓰기 0, 저장 길은 바탕 실측 이하, 첫 걸음은 바탕의 같은 말 이하, 둘째 걸음은 바탕의 ‘수정 NN번 분류’ + 이름 이하.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 시계는 장면마다 고정한다(KST 2026-12-07 월요일). 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import { app, BASE, counter, fixture, intercept, putSetting, withClock, withoutRoomMention } from "./lib-audit-v22934.mjs";

const PARSER = await import(new URL("../src/modules/nlu/transaction-parser.js", import.meta.url).href);
const GUARDS = await import(new URL("../src/modules/kakao/request-guards.js", import.meta.url).href);

const SECRET = "validate-v229165-kakao-fixes-secret";
const hex = (label) => crypto.createHash("sha256").update(`v229165-kakao-fixes-${label}`).digest("hex") + "ab";
const { ok, eq: eqRaw, done } = counter("카카오 흐름·해석 결함 고침(단톡방 분류 단추 두 걸음·‘랑·하고’ 앞 조각·띄어 쓴 건물 번호·남이 낸 돈 — 바뀌지 않는 말·DB 호출)");
const eq = (actual, expected, message) => eqRaw(actual, expected, `${message} (실제 ${JSON.stringify(actual)?.slice(0, 400)})`);
const failures = [];
const check = (fn, label) => { try { fn(); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 600)}`); } };

const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home 소유자)
const WIFI = "kakao_login:2266"; // 픽스처 user-wifi(house-home 구성원)
const TODAY = "2026-12-07";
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
  raw: String(row.raw_text || ""), pay: String(row.payment_method || ""), deleted: String(row.deleted_at || ""), house: String(row.household_id || ""), user: String(row.user_id || "") });
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). DB 호출은 답을 낸 뒤의 일(waitUntil)까지 센다(inlineCalls = 답까지). 단추 = 바로답 + 카드 단추(방은 카드 단추로 바뀐다).
async function say(fx, utterance, { user = BIN, room = "", keep = false, gap = 20 } = {}) {
  if (!keep) clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += gap * 1000;
  const before = new Map(fx.db.transactions.map((row) => [String(row.id), JSON.stringify(rowView(row))]));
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
  const cards = outputs.flatMap((o) => o?.textCard?.buttons || []).filter((b) => b?.action !== "mention");
  const buttons = [...(body?.template?.quickReplies || []), ...cards].map((q) => ({ label: String(q.label || ""), text: String(q.messageText ?? "") }));
  const text = texts.join("\n");
  return { raw, text, plain: room ? withoutRoomMention(text) : text, buttons, added, changed, calls, inlineCalls, txWrites };
}
const scene = (task) => withClock(TODAY, () => fixture(async (fx) => {
  resetIsolateState();
  fx.env.KAKAO_SKILL_SECRET = SECRET;
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  at(TODAY, "09:00");
  try { return await task(fx); } finally { resetIsolateState(); }
}));
let roomSeq = 0;
async function newRoom(fx) {
  roomSeq += 1;
  const room = hex(`room-${roomSeq}`);
  const linked = await say(fx, "단톡방 연결 HOME2265", { user: BIN, room });
  if (!/연결/.test(linked.text)) throw new Error(`방 연결 실패: ${linked.text.slice(0, 120)}`);
  return room;
}
const dayRows = (fx) => fx.db.transactions.filter((r) => String(r.transaction_date) === TODAY && r.household_id === "house-home" && !r.deleted_at).map(rowView);
const rowById = (fx, id) => rowView(fx.db.transactions.find((r) => String(r.id) === String(id)));
const keywordsOf = (fx) => { try { return JSON.parse(fx.db.accountbook_settings.find((r) => r.key === "category_keywords:house-home")?.value || "{}"); } catch (_) { return {}; } };
const editSessions = (fx) => (fx.db.accountbook_settings || []).filter((r) => String(r.key).startsWith("kakao_edit_v4:")).map((r) => { try { return JSON.parse(r.value); } catch (_) { return {}; } });
const labels = (reply) => reply.buttons.map((b) => `${b.label}→${b.text}`);
const head = (text = "") => String(text).replace(/\n/g, "⏎").slice(0, 200);
// 길마다 DB 호출 수(답을 낸 뒤의 일까지).
const PATH_CALLS = {};
const notePath = (name, calls) => { (PATH_CALLS[name] ||= []).push(calls); };

// ── K1 단톡방 분류 단추 두 걸음 ────────────────────────────────────────────────────────────────────────────────
const STEP_HEAD = (seq) => `✏️ ${seq}번 기록의 분류를 골라 주세요.`;
const STEP_HINT = "목록에 없는 분류는 이름을 보내 주세요. 예: 교육/학습";
const TWO_WAY = (said) => `‘${said}’을 새로 기록할까요?`;

// A. 방: 저장 답의 첫 걸음 단추 → 분류 이름 단추 → 이름으로 바꾸고 기억.
await scene(async (fx) => {
  const room = await newRoom(fx);
  const saved = await say(fx, "모모 6000원", { room });
  notePath("방 한 건 저장", saved.calls);
  check(() => eq(saved.added.length, 1, "K1 방 ‘모모 6000원’ 한 건 저장"), "K1 A");
  check(() => ok(labels(saved).includes("01번 모모 분류→01번 모모 분류"), `K1 방 저장 답에 첫 걸음 단추 ‘01번 모모 분류’(이름 = 보내는 글): ${labels(saved).join(" | ")}`), "K1 A");
  check(() => ok(!saved.buttons.some((b) => /^\d{2}번 모모 분류 \S/.test(b.text)), `K1 방 저장 답에 한 번에 바꾸는 옛 단추 없음: ${labels(saved).join(" | ")}`), "K1 A");
  check(() => ok(saved.buttons.every((b) => b.label.length <= 14 && (!/분류/.test(b.label) || b.label === b.text)), "K1 방 단추 이름 14자 이하·분류 단추는 이름 = 보내는 글"), "K1 A");

  const step = await say(fx, "01번 모모 분류", { room });
  notePath("방 첫 걸음", step.calls);
  const rowId = saved.added[0]?.id;
  check(() => ok(step.plain.includes(STEP_HEAD("01")) && step.plain.includes("01번 - 모모 / 6,000원") && step.plain.includes(STEP_HINT), `K1 방 첫 걸음 답(기록 줄·이름 안내): ${head(step.plain)}`), "K1 A");
  const names = step.buttons.map((b) => b.label);
  check(() => ok(names.length === 10 && step.buttons.every((b) => b.label === b.text && b.label.length <= 14 && !/^기타/.test(b.label)), `K1 방 분류 이름 단추 10개(이름 = 보내는 글, 14자 이하, 기타 없음): ${names.join(",")}`), "K1 A");
  check(() => ok(["외식", "카페/간식", "장보기", "의료/병원", "문화/여가"].every((n) => names.includes(n)), `K1 방 분류 단추에 이번 달 상위 셋 밖의 분류도(의료/병원·문화/여가): ${names.join(",")}`), "K1 A");
  check(() => ok(step.raw.includes("예: @말해가계부 교육/학습") && step.raw.includes("(그만하려면: @말해가계부 취소)"), "K1 방 첫 걸음 답의 예시·그만하기에 봇 부르기"), "K1 A");
  check(() => eq(`${step.txWrites}/${step.changed.length}/${step.added.length}`, "0/0/0", "K1 방 첫 걸음은 기록을 쓰지 않음"), "K1 A");
  const session = editSessions(fx).find((s) => String(s.entryId) === String(rowId));
  check(() => eq(`${session?.step}/${session?.field}/${session?.entryNo}`, "awaiting_value/category/01", "K1 방 첫 걸음이 그 기록의 분류 단계를 엶"), "K1 A");

  const pick = await say(fx, "카페/간식", { room });
  notePath("방 둘째 걸음", pick.calls);
  check(() => ok(pick.plain.startsWith("✅ 01번 분류를 '카페/간식'으로 변경했어요."), `K1 방 둘째 걸음 답: ${head(pick.plain)}`), "K1 A");
  check(() => eq(rowById(fx, rowId).category, "카페/간식", "K1 방 둘째 걸음이 그 기록 분류를 바꿈(저장된 행)"), "K1 A");
  check(() => ok((keywordsOf(fx)["expense::카페/간식"] || []).includes("모모"), `K1 방 ‘모모’ 를 카페/간식 키워드로 기억: ${JSON.stringify(keywordsOf(fx))}`), "K1 A");
  const past = await say(fx, "어제 하늘 7000원", { room });
  check(() => ok(past.added.length === 1 && past.added[0].date === "2026-12-06" && !past.buttons.some((b) => /분류/.test(b.text)), `K1 방 어제 기록의 저장 답에는 분류 단추 없음(오늘 기록만): ${labels(past).join(" | ")}`), "K1 A");
});

// B. 방: 목록 밖 이름·번호, 분류 단계 중 기록 꼴(두 길 안내)·강한 기록(새 기록).
await scene(async (fx) => {
  const room = await newRoom(fx);
  const first = await say(fx, "모모 6000원", { room });
  const second = await say(fx, "가나 3000원", { room });
  await say(fx, "01번 모모 분류", { room });
  const outside = await say(fx, "교육/학습", { room });
  check(() => eq(rowById(fx, first.added[0]?.id).category, "교육/학습", `K1 방 목록 밖 분류 이름(교육/학습)도 받음: ${head(outside.plain)}`), "K1 B");
  check(() => ok((keywordsOf(fx)["expense::교육/학습"] || []).includes("모모"), "K1 방 목록 밖 이름도 키워드 기억"), "K1 B");

  await say(fx, "02번 가나 분류", { room });
  const lowA = await say(fx, "밥 5000원", { room });
  notePath("방 분류 단계 두 길 안내", lowA.calls);
  check(() => ok(lowA.plain.startsWith(TWO_WAY("밥 5000원")) && labels(lowA).join("|") === "선택한 기록 보기→선택한 기록 보기|취소→취소", `K1 방 분류 단계의 ‘밥 5000원’ 은 두 길 안내: ${head(lowA.plain)} ${labels(lowA).join("|")}`), "K1 B");
  check(() => eq(`${lowA.added.length}/${lowA.changed.length}/${lowA.txWrites}`, "0/0/0", "K1 방 두 길 안내는 아무것도 바꾸지 않음"), "K1 B");
  const lowB = await say(fx, "02번 가나 분류", { room });
  const typo = await say(fx, "모모 9000원", { room });
  check(() => ok(lowB.plain.includes(STEP_HEAD("02")) && typo.plain.startsWith(TWO_WAY("모모 9000원")) && typo.added.length === 0, `K1 방 분류 단계의 ‘모모 9000원’(칸 이름 ‘메모’ 와 닮은 말)도 두 길 안내: ${head(typo.plain)}`), "K1 B");
  await say(fx, "02번 가나 분류", { room });
  const strong = await say(fx, "커피 4500원", { room });
  check(() => ok(strong.plain.startsWith("✏️ 02번 수정은 끝내고, 보낸 내용을 새 기록으로 처리했어요.") && strong.added.length === 1 && strong.added[0].amount === 4500, `K1 방 분류 단계의 강한 기록 말은 예전처럼 새 기록: ${head(strong.plain)}`), "K1 B");
  const again = await say(fx, "02번 가나 분류", { room });
  const third = await say(fx, "3", { room });
  const third3 = again.buttons[2]?.label;
  check(() => ok(!!third3 && rowById(fx, second.added[0]?.id).category === third3, `K1 방 분류 단계의 번호 ‘3’ = 셋째 단추(${third3}): ${head(third.plain)}`), "K1 B");
});

// C. 방: 지운 기록 뒤 옛 첫 걸음 단추·어긋난 번호(이미 다른 분류·낱말 다름·없는 번호)·직접 쓴 한 번에 바꾸기.
await scene(async (fx) => {
  const room = await newRoom(fx);
  await say(fx, "모모 6000원", { room });
  const later = await say(fx, "모모 7000원", { room });
  await say(fx, "삭제 01번", { room });
  const stale = await say(fx, "01번 모모 분류", { room });
  check(() => ok(stale.plain.includes(STEP_HEAD("01")) && stale.plain.includes("01번 - 모모 / 7,000원"), `K1 방 앞 기록을 지운 뒤 옛 첫 걸음 단추는 지금 01번(7,000원)을 보여 주고 바꾸지 않음: ${head(stale.plain)}`), "K1 C");
  const cancel = await say(fx, "취소", { room });
  check(() => eq(`${stale.changed.length}/${cancel.changed.length}/${rowById(fx, later.added[0]?.id).category}`, "0/0/기타지출", "K1 방 옛 단추 뒤 취소 — 기록 그대로"), "K1 C");
});
await scene(async (fx) => {
  const room = await newRoom(fx);
  const momo = await say(fx, "모모 6000원", { room });
  await say(fx, "하늘 7000원", { room });
  const direct = await say(fx, "01번 모모 분류 외식", { room });
  check(() => eq(rowById(fx, momo.added[0]?.id).category, "외식", `K1 방 직접 쓴 ‘01번 모모 분류 외식’ 은 그대로 받음: ${head(direct.plain)}`), "K1 C");
  const same = await say(fx, "01번 모모 분류", { room });
  notePath("방 첫 걸음 어긋남", same.calls);
  check(() => ok(same.plain.includes("지금 ‘외식’ 분류라 바꾸지 않았어요."), `K1 방 이미 다른 분류면 알리고 바꾸지 않음: ${head(same.plain)}`), "K1 C");
  const other = await say(fx, "02번 모모 분류", { room });
  const missing = await say(fx, "09번 모모 분류", { room });
  notePath("방 첫 걸음 어긋남", other.calls);
  notePath("방 첫 걸음 어긋남", missing.calls);
  check(() => ok(other.plain.includes("번호가 바뀌었어요.") && missing.plain.includes("번호가 바뀌었어요."), `K1 방 낱말 다른 번호·없는 번호는 번호 안내: ${head(other.plain)} / ${head(missing.plain)}`), "K1 C");
  check(() => eq([same, other, missing].map((r) => `${r.changed.length}${r.txWrites}`).join(","), "00,00,00", "K1 방 어긋난 첫 걸음은 기록을 쓰지 않음"), "K1 C");
  check(() => eq(editSessions(fx).filter((s) => s.step === "awaiting_value" && s.field === "category").length, 0, "K1 방 어긋난 첫 걸음은 분류 단계를 열지 않음"), "K1 C");
});

// D. 방: 첫 걸음 뒤 다른 사람이 금액을 고치면 둘째 걸음은 바꾸지도 기억하지도 않음.
await scene(async (fx) => {
  const room = await newRoom(fx);
  const momo = await say(fx, "모모 6000원", { room });
  await say(fx, "01번 모모 분류", { room });
  await say(fx, "수정 01번 금액 6500", { user: WIFI, room });
  const late = await say(fx, "외식", { room });
  check(() => ok(late.plain.startsWith("그사이 기록이 바뀌었어요."), `K1 방 그사이 바뀐 기록 알림: ${head(late.plain)}`), "K1 D");
  check(() => eq(`${rowById(fx, momo.added[0]?.id).category}/${rowById(fx, momo.added[0]?.id).amount}/${late.txWrites}`, "기타지출/6500/0", "K1 방 그사이 바뀐 기록은 분류를 바꾸지 않음(저장된 행)"), "K1 D");
  check(() => eq(JSON.stringify(keywordsOf(fx)), "{}", "K1 방 그사이 바뀐 기록은 키워드를 기억하지 않음"), "K1 D");
});

// E. 방: 열린 다른 수정 창 위에서 첫 걸음.
await scene(async (fx) => {
  const room = await newRoom(fx);
  const momo = await say(fx, "모모 6000원", { room });
  const sky = await say(fx, "하늘 7000원", { room });
  await say(fx, "수정 02번", { room });
  const step = await say(fx, "01번 모모 분류", { room });
  const pick = await say(fx, "장보기", { room });
  check(() => ok(step.plain.includes(STEP_HEAD("01")), `K1 방 열린 창 위의 첫 걸음도 엶: ${head(step.plain)}`), "K1 E");
  check(() => eq(`${rowById(fx, momo.added[0]?.id).category}/${rowById(fx, sky.added[0]?.id).category}/${pick.changed.length}`, "장보기/기타지출/1", "K1 방 열린 창 위의 첫 걸음 뒤 이름은 그 기록만 바꿈"), "K1 E");
});

// F. 1:1: 단추는 예전 꼴 그대로, 쓴 첫 걸음 글은 받음.
await scene(async (fx) => {
  const momo = await say(fx, "모모 6000원");
  const sky = await say(fx, "하늘 7000원");
  notePath("1:1 한 건 저장", sky.calls);
  check(() => ok(sky.buttons.length === 3 && sky.buttons.every((b) => /^2026년 12월 7일 수정 02번 하늘 7000원 분류 \S+ #[0-9a-z]{6}$/.test(b.text)), `K1 1:1 저장 답의 분류 단추는 예전 꼴(해·날짜·금액·표식): ${labels(sky).join(" | ")}`), "K1 F");
  const step = await say(fx, "01번 모모 분류");
  notePath("1:1 첫 걸음", step.calls);
  check(() => ok(step.text.includes(STEP_HEAD("01")) && step.buttons.length === 10, `K1 1:1 에서 쓴 첫 걸음 글도 분류 단계를 엶: ${head(step.text)}`), "K1 F");
  const pick = await say(fx, "의료/병원");
  notePath("1:1 둘째 걸음", pick.calls);
  check(() => eq(rowById(fx, momo.added[0]?.id).category, "의료/병원", "K1 1:1 둘째 걸음이 그 기록 분류를 바꿈"), "K1 F");
});

// G. 방: 기록만 구성원 — 저장 답에 분류 단추 없음, 쓴 첫 걸음 글은 거절.
await scene(async (fx) => {
  putSetting(fx, "household_member_policy_v22943:house-home", JSON.stringify({ version: 1, mode: "record_only" }));
  const room = await newRoom(fx);
  const saved = await say(fx, "모모 6000원", { user: WIFI, room });
  check(() => ok(saved.added.length === 1 && !saved.buttons.some((b) => /분류/.test(b.text)), `K1 기록만 구성원 저장 답에 분류 단추 없음: ${labels(saved).join(" | ")}`), "K1 G");
  const step = await say(fx, "01번 모모 분류", { user: WIFI, room });
  check(() => ok(step.plain.includes("‘기록만’으로 정해") && step.changed.length === 0 && editSessions(fx).length === 0, `K1 기록만 구성원의 첫 걸음 글은 거절: ${head(step.plain)}`), "K1 G");
});

// 바탕 실측(같은 말·같은 장면, 답 뒤의 일까지): 첫 걸음 글 ‘01번 모모 분류’ 는 바탕에서 내용 짐작 길(방 15·1:1 14),
// 둘째 걸음은 바탕의 ‘수정 01번 분류’ + 이름(방 20·1:1 19 — 같은 분류 단계 길), 어긋난 첫 걸음은 바탕 내용 짐작 길(방 15) 이하.
const BASE_CALLS = { "방 첫 걸음": 15, "1:1 첫 걸음": 14, "방 둘째 걸음": 20, "1:1 둘째 걸음": 19, "방 첫 걸음 어긋남": 15, "방 한 건 저장": 13, "1:1 한 건 저장": 13, "방 분류 단계 두 길 안내": 8 };

// ── K2 ‘X랑/하고 Y 금액’ 앞 조각 ───────────────────────────────────────────────────────────────────────────────
const K2_JOIN = [
  ["gs25 삼김이랑 쫀디기 1500", { amount: 1500, category: "편의점", memo: "gs25 삼김이랑 쫀디기", date: TODAY }],
  ["떡볶이랑 튀김 합쳐서 11000", { amount: 11000, category: "외식", memo: "떡볶이랑 튀김 합쳐서", date: TODAY }],
  ["어제 다이소 수정액이랑 형광펜 3200", { amount: 3200, category: "생활용품", memo: "다이소 수정액이랑 형광펜", date: "2026-12-06" }],
  ["떡볶이하고 튀김 11000 카드", { amount: 11000, category: "외식", memo: "떡볶이하고 튀김", date: TODAY, pay: "카드" }],
  // 나눈 한 건의 분류가 이미 정해졌으면 그대로(원문·메모만 줄 전체).
  ["김밥이랑 커피 9000", { amount: 9000, category: "카페/간식", memo: "김밥이랑 커피", date: TODAY }],
  ["친구랑 술 5만원", { amount: 50000, category: "외식", memo: "친구랑 술", date: TODAY }],
  // 통합(W 갈래 낱말 — ‘우유’ = 장보기) 뒤: 나눈 한 건 ‘바나나우유 3800’ 이 이미 장보기라 분류는 그대로, 원문·메모만 줄 전체(K2 만의 판에서는 기타 → 줄 전체 = 편의점).
  ["gs25 삼김이랑 바나나우유 3800", { amount: 3800, category: "장보기", memo: "gs25 삼김이랑 바나나우유", date: TODAY }],
];
const K2_SAME = [
  // 줄 전체로 읽으면 구분이 다르다(‘용돈’ = 수입 낱말) — 나눈 그대로.
  ["용돈이랑 커피 5000", [{ amount: 5000, category: "카페/간식", memo: "커피", raw: "커피 5000" }]],
  // ‘그리고’ 로 나뉜 조각·여러 줄 글은 그대로(따로 산 것일 수 있다 · 여러 줄 알림은 다른 줄의 잡담이 메모에 붙는다).
  ["택시 그리고 커피 4500", [{ amount: 4500, category: "카페/간식", memo: "커피", raw: "커피 4500" }]],
  ["결제금액 14,900원\n승인\n넷플릭스", [{ amount: 14900, category: "기타지출", memo: "결제금액", raw: "결제금액 14,900원" }]],
  // 앞 조각에 ‘원’ 없는 한글 금액(‘만오천’)이 있으면 줄 전체 메모가 저장 금액과 어긋나 보이므로 나눈 그대로(바탕처럼 커피 몫만 — 택시 몫이 빠지는 것은 바탕 그대로다).
  ["택시 만오천이랑 커피 4500", [{ amount: 4500, category: "카페/간식", memo: "커피", raw: "커피 4500" }]],
  ["김밥 3000 라면 4000", [{ amount: 3000, category: "외식", memo: "김밥", raw: "김밥 3000" }, { amount: 4000, category: "외식", memo: "라면", raw: "라면 4000" }]],
];
for (const where of ["1:1", "방"]) {
  for (const [utterance, want] of K2_JOIN) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      notePath(`${where} 한 건 저장`, reply.calls);
      const row = reply.added[0];
      check(() => eq(reply.added.length, 1, `K2 [${where}] ‘${utterance}’ 한 건 저장`), "K2");
      check(() => eq(`${row?.amount}|${row?.date}|${row?.type}|${row?.category}|${row?.memo}|${row?.raw}|${row?.pay}`,
        `${want.amount}|${want.date}|expense|${want.category}|${want.memo}|${utterance}|${want.pay || ""}`, `K2 [${where}] ‘${utterance}’ 저장 행(원문 = 받은 글, 메모 = 줄 전체, 금액·날짜 그대로)`), "K2");
      check(() => ok(!reply.plain.includes("금액을 읽지 못해 저장하지 않은 말"), `K2 [${where}] ‘${utterance}’ 앞 조각을 못 읽은 말로 알리지 않음: ${head(reply.plain)}`), "K2");
    });
  }
  for (const [utterance, want] of K2_SAME) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      check(() => eq(reply.added.map((r) => `${r.amount}|${r.category}|${r.memo}|${r.raw}`).join(" / "), want.map((w) => `${w.amount}|${w.category}|${w.memo}|${w.raw}`).join(" / "), `K2 [${where}] ‘${utterance.replace(/\n/g, " ⏎ ")}’ 은 예전 그대로`), "K2");
    });
  }
  // 앞 조각이 다른 두 말은 더는 같은 문장이 아니다(둘 다 저장). 같은 말을 다시 보내면 예전처럼 같은 문장(저장 안 함).
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    const a = await say(fx, "gs25 삼김이랑 바나나우유 3800", { room, gap: 200 });
    const b = await say(fx, "편의점 김밥이랑 바나나우유 3800", { room, gap: 200 });
    const c = await say(fx, "편의점 김밥이랑 바나나우유 3800", { room, gap: 200 });
    check(() => eq(`${a.added.length}/${b.added.length}/${c.added.length}`, "1/1/0", `K2 [${where}] 앞 조각이 다른 두 말은 둘 다 저장, 같은 말 다시 보내기는 중복: ${head(c.plain)}`), "K2");
  });
  // 원문이 줄 전체라 저장 전 안전망이 앞 조각의 날짜 말도 본다(바탕은 ‘어제는’ 을 못 보고 오늘로 저장했다).
  await scene(async (fx) => {
    const room = where === "방" ? await newRoom(fx) : "";
    const reply = await say(fx, "어제는 버스랑 지하철 합쳐서 3200", { room });
    check(() => ok(reply.added.length === 0 && reply.plain.startsWith("날짜로 보이는 ‘어제’ 부분을 읽지 못해서 저장하지 않았어요."), `K2 [${where}] 앞 조각의 날짜 말은 날짜 되묻기: ${head(reply.plain)}`), "K2");
  });
  // 수가 따로 선 앞 조각(‘치킨 2마리’·‘3층 민혁이’)은 예전 그대로 — 나눈 한 건만 저장하고 그 조각을 금액을 못 읽은 말로 알린다.
  for (const [utterance, raw, piece] of [["치킨 2마리랑 콜라 30000", "콜라 30000", "치킨 2마리"], ["3층 민혁이랑 커피 9000", "커피 9000", "3층 민혁이"]]) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      check(() => ok(reply.added.length === 1 && reply.added[0].raw === raw && reply.plain.includes(`금액을 읽지 못해 저장하지 않은 말: ‘${piece}’`),
        `K2 [${where}] ‘${utterance}’ 수가 든 앞 조각은 예전 그대로(원문 ‘${raw}’ + 못 읽은 말 알림): ${head(reply.plain)} · ${reply.added.map((r) => r.raw).join(",")}`), "K2");
    });
  }
}
// 해석기 단위: 나눈 한 건과 줄 전체 읽기가 금액·날짜·구분·결제수단 하나라도 다르면 줄 전체를 쓰지 않는다(넓히지 않음).
check(() => {
  const listMarker = PARSER.parseMultipleTransactions("1. 떡볶이랑 튀김 11000", {});
  eq(listMarker.map((r) => `${r.amount}|${r.memo}|${r.raw_text}`).join(" / "), "11000|튀김|튀김 11000", "K2 해석기: 번호 목록 표식이 줄 전체 읽기를 바꾸면(금액 다름) 나눈 그대로");
}, "K2 해석기");
check(() => {
  const rows = PARSER.parseMultipleTransactions("gs25 삼김이랑 바나나우유 3800", {});
  eq(`${rows.length}|${JSON.stringify(rows.unread || null)}`, "1|null", "K2 해석기: 줄 전체로 쓴 앞 조각은 읽지 못한 말 목록에서 뺀다");
}, "K2 해석기");

// ── K3 띄어 쓴 건물 번호 ───────────────────────────────────────────────────────────────────────────────────────
const building = (number, word) => `건물 번호로 보이는 ‘${number} ${word}’${word === "동" ? "을" : "를"} 금액으로 읽어서 저장하지 않았어요.\n번호에 붙여 ‘${number}${word}’ 처럼 다시 보내 주세요.\n예: ${number}${word} 관리비 50000원`;
const CURRENCY = "원화가 아닌 금액으로 보여서 저장하지 않았어요.\n원으로 바꾼 금액으로 다시 보내 주세요.\n예: 기념품 43500원";
const K3_ASK = [
  ["101 동 관리비 50000원", building("101", "동")],
  ["102 동 택배비 3000원", building("102", "동")],
  ["101 호 관리비 50000원", building("101", "호")],
  ["101 동 1203 호 관리비 50000원", building("101", "동")],
  ["101 동 관리비 5만원", building("101", "동")],
  ["101 동 관리비 187000", building("101", "동")],
];
const K3_SAME = [
  ["101동 관리비 50000원", "50000|관리비|101동 관리비"],
  ["101동 1203호 관리비 50000원", "50000|관리비|101동 1203호 관리비"],
  ["커피 4500 동생 빵 3000원", "4500|카페/간식|커피 / 3000|카페/간식|동생 빵"],
  ["어묵 3000 호떡 2000원", "3000|기타지출|어묵 / 2000|카페/간식|호떡"],
  ["커피 2 잔 9000원", "9000|카페/간식|커피 2 잔"],
];
const K3_OTHER_ASK = [
  // 띄어 쓴 외화 ‘N 동’ 은 앞 판 외화 되묻기가 먼저 받는다.
  ["쌀국수 50000 동", CURRENCY],
  ["쌀국수 5000 동 커피 3000원", CURRENCY],
];
// ── K4 남이 낸 돈 ─────────────────────────────────────────────────────────────────────────────────────────────
const PAID_BY_OTHER = "다른 사람이 낸 돈으로 보여서 저장하지 않았어요.\n내가 낸 돈이면 앞에 ‘지출’ 을 붙여 다시 보내 주세요.\n예: 지출 밥 12000원";
const K4_ASK = ["치킨 24000원 친구가 냈어", "친구가 24000원 냈어", "회사에서 사준 점심 12000원", "회사에서 사 준 점심 12000원", "엄마가 카드로 결제했어 옷 50000원",
  "동생이 계산함 치킨 24000원", "팀장님이 내주셨어 점심 15000원", "나는 친구가 냈어 24000원"];
const K4_SAME = [
  ["회사에서 냈어 24000원", "24000|기타지출|회사"],
  ["내가 냈어 치킨 24000원", "24000|외식|내가 치킨"],
  ["친구 거 내가 냈어 24000원", "24000|기타지출|친구 거 내가"],
  ["친구가 늦어서 내가 냈어 24000원", "24000|기타지출|친구가 늦어서 내가"],
  ["친구가 먼저 냈고 나는 커피 4500원", "4500|카페/간식|친구가 먼저 냈고 나는 커피"],
  ["엄마가 사준 옷 수선비 10000원", "10000|의류/잡화|엄마가 사준 옷 수선비"],
  ["지출 치킨 24000원 친구가 냈어", "24000|외식|치킨 친구가"],
  ["치킨 24000원 냈어", "24000|외식|치킨"],
  // 가상 말뭉치에서 첫 작업본이 물었던 꼴 — 앞 절의 주어(…해서·…주셔서)는 낸 사람이 아니다.
  ["부장님이 2차는 니가 내라 해서 냈다ㅠㅠ 호프집 64000", "64000|외식|부장님이 2차는 니가 내라 해서 냈다ㅠㅠ 호프집"],
  ["선생님이 보충수업 따로 잡아주셔서 교재비 18000원 냈어요", "18000|교육/학습|선생님이 보충수업 따로 잡아주셔서 교재비 냈어요"],
  ["친구가 같이 보자해서 넷플 결제함 13500", "13500|기타지출|친구가 같이 보자해서 넷플 결제함"],
];
const ASK_CALLS = { "1:1": 3, "방": 7 };
for (const where of ["1:1", "방"]) {
  const askCases = [...K3_ASK.map(([u, t]) => [u, t, "K3"]), ...K3_OTHER_ASK.map(([u, t]) => [u, t, "K3 외화"]), ...K4_ASK.map((u) => [u, PAID_BY_OTHER, "K4"])];
  for (const [utterance, want, tag] of askCases) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      notePath(`${where} 되묻기`, reply.calls);
      check(() => eq(reply.plain, want, `${tag} [${where}] ‘${utterance}’ 되묻기 글`), tag);
      check(() => eq(`${reply.added.length}/${reply.txWrites}/${dayRows(fx).length}`, "0/0/0", `${tag} [${where}] ‘${utterance}’ 저장하지 않음(저장된 행 0)`), tag);
      check(() => ok(reply.calls <= ASK_CALLS[where], `${tag} [${where}] ‘${utterance}’ 되묻기 DB 호출 ${reply.calls} ≤ ${ASK_CALLS[where]}`), tag);
      if (where === "방" && tag === "K3") check(() => ok(reply.raw.includes("예: @말해가계부 "), "K3 [방] 예시 줄에 봇 부르기"), tag);
    });
  }
  for (const [utterance, want, tag] of [...K3_SAME.map(([u, w]) => [u, w, "K3"]), ...K4_SAME.map(([u, w]) => [u, w, "K4"])]) {
    await scene(async (fx) => {
      const room = where === "방" ? await newRoom(fx) : "";
      const reply = await say(fx, utterance, { room });
      check(() => eq(reply.added.map((r) => `${r.amount}|${r.category}|${r.memo}`).join(" / "), want, `${tag} [${where}] ‘${utterance}’ 은 예전처럼 저장`), tag);
    });
  }
}
// 안전망 단위: 띄어 쓴 건물 번호는 그 수가 실제로 기록이 됐을 때만 묻는다(해석기가 101 을 따로 한 건으로 읽는 것이 막는 까닭 — 금액 읽기는 넓히지 않음).
check(() => {
  const text = "101 동 관리비 50000원";
  const rows = PARSER.parseMultipleTransactions(text, {});
  eq(rows.map((r) => r.amount).join(","), "101,50000", "K3 해석기: 띄어 쓴 ‘101 동’ 의 101 이 따로 한 건이 된다(되묻기가 막는 저장)");
  eq(GUARDS.kakaoRecordGuardV229120(text, rows, TODAY)?.kind, "building_number", "K3 안전망: 그 수가 기록이 됐으면 건물 번호 되묻기");
  eq(GUARDS.kakaoRecordGuardV229120(text, rows.filter((r) => r.amount !== 101), TODAY)?.kind ?? "save", "save", "K3 안전망: 그 수가 기록이 아니면 묻지 않는다");
}, "K3 안전망");

// ── DB 호출 ───────────────────────────────────────────────────────────────────────────────────────────────────
for (const [name, cap] of Object.entries(BASE_CALLS)) {
  const list = PATH_CALLS[name] || [];
  check(() => ok(list.length > 0 && Math.max(...list) <= cap, `DB 호출 ${name} ${JSON.stringify(list)} ≤ 바탕 ${cap}`), "DB 호출");
}
for (const where of ["1:1", "방"]) {
  const list = PATH_CALLS[`${where} 되묻기`] || [];
  check(() => ok(list.length === K3_ASK.length + K3_OTHER_ASK.length + K4_ASK.length && list.every((n) => n <= ASK_CALLS[where]), `DB 호출 [${where}] 되묻기 ${list.length}건 모두 ≤ ${ASK_CALLS[where]}`), "DB 호출");
}

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
