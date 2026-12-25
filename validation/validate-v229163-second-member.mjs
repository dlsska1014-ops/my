// 단톡방 둘째 사람 기록 길 검사(2026-12-07 사용자 "좋아 진행해줘" — 이 판). 금액·날짜 읽기는 넓히지 않았다(⑤ 의 단추 꼴 하나만 더 받는다). DB 구조·SQL·운영 변수·
// 새 설정 줄은 바꾸지 않았고, 모든 길의 DB 호출 수·순차 단계는 그대로다(이미 하는 읽기의 범위만 넓힘 — 아래 ‘DB 호출’ 절이 같은 장면끼리 견준다).
//  ① 방 가계부를 만든 답(첫 기록) = 다섯 줄 — 누구나 함께 기록·방금 부른 분이 소유자·이름 정하는 법·권한 줄 그대로. 첫 말이 기록이 아닌 준비 안내·도움말 상태 줄.
//     V22.9.134 멘션 규칙이 새 줄을 두 번 고치지 않는다(‘@’ 로 시작하는 따옴표는 그대로, 끝 안내 줄 없음).
//  ② 혼자 쓰는 방 한 줄 — 단톡방 그 가계부 그날 첫 기록(01번)·오늘 날짜·이번 달 다른 사람의 기록(지출자·카카오 입력자) 없음·기록한 날이 오늘을 넣어 2·3일일 때만.
//  ③ 둘째·셋째 사람 참여 답 — ‘이제 N명이 함께 써요.’(이미 읽은 방 명단으로 셈)·기본 이름이면 이름 줄·연결 가계부 꼴·묻기만 한 참여(예전 그대로 — 이름 줄·사람 수 없음).
//  ④ (a) ‘지난주 요약’ 한 장(날짜 범위·지지난주 대비 세 꼴·분류 셋 + 그 밖·지출자 두 명부터·기본 이름 안내·수입 0원이면 줄 없음)
//     (b) 월요일 그 가계부 그날 첫 기록(01번) 답 다음 말풍선의 짧은 한 장 + [지난주 요약] 단추(저장 답의 같은 단추는 카드로 옮김) — 숫자는 (a) 와 같다.
//  ⑤ 1:1 분류 단추 글 = 해 + 금액 + 기록 표식(‘2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #ab12cd’). 금액·표식이 다르면 고치지 않고, 금액 없는 옛 꼴도 받는다.
//     단톡방 단추는 그대로.
// Codex 처음 검토(review-1) 고침: 칸 이름으로 읽히는 낱말은 1:1 단추 없음(앞 판이 그 글을 내용 고치기로 읽는다)·단추 꼴인데 받지 못하는 글은 안전한 답(쓰기 0 —
// 앱 요청 단위로 기록마다 대조)·같은 메모·금액의 다른 기록과 가계부를 바꾼 뒤의 옛 단추(표식)·분류 합 + 차감 줄 = 지출·지지난주 수입만이어도 대비·두 주 읽기의 GET 수 =
// 예전 읽기(999·1,000·1,001·6,000행·환불 쪽 경계)·소유자 문장과 역할을 따로·웹 가져오기 기록(입력 길과 키를 따로)·월요일 앞당긴 읽기가 상한에 닿아도 이번 달 한 줄.
// Codex 고친 부분 재검토(review-2) 고침: 표식 여섯 글자(네 글자가 같은 두 uuid·여섯 글자가 같은 두 uuid로 날짜·번호·낱말·금액 확인을 따로 본다)·띄어 쓴 금액과
// 한글 단위 금액의 단추 꼴도 안전한 답(열린 수정 창 비켜 가기는 예전 좁은 꼴 — 앞 판 답에 고정)·끝 ‘ #표식’ 은 다듬기 전 원문에서 확인·‘분류’ 뒤 경계(‘분류표’)·
// 번호 1~99 밖이면 안내에 번호를 넣지 않음·환불 연결을 켜도 환불 표가 없으면(404) 대비 줄을 쓰고 차감 없음·쓰기 셈 = 기록 표 쓰기·거래 RPC·잠금 RPC 따로,
// 기록·키워드·수정 창 상태 따로·고정 대문자 표식·지난주 요약의 전체 DB 호출 수 = 앞 판 값(50 안)·방 연결 대상이 잠근 다시 읽기 직전에 바뀌는 장면(이름 줄 없음).
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 시계는 장면마다 고정한다(KST). 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import { app, BASE, counter, fixture, intercept, putSetting, ROOM_MENTION_FOOTER, withClock } from "./lib-audit-v22934.mjs";

const EDIT = await import(new URL("../src/modules/kakao/edit-session-v4.js", import.meta.url).href);
const BUDGETS = await import(new URL("../src/modules/domain/budgets.js", import.meta.url).href);
const ROWS = await import(new URL("../src/modules/data/households-members-rows.js", import.meta.url).href);
const IDENTITY_CHAT = await import(new URL("../src/modules/kakao/identity-chat-first.js", import.meta.url).href);
// 1:1 분류 단추 끝의 기록 표식 = 기록 id 의 짧은 해시 여섯 글자(edit-session-v4.js 와 같은 셈 — 검사가 따로 세어 단추 글과 견준다. Codex 재검토 R2-1: 네 글자 → 여섯 글자).
const buttonMark = (id) => IDENTITY_CHAT.stableShortHash(`kakao-category-button:v229163:${id}`).padStart(6, "0").slice(-6);
const buttonMark4 = (id) => IDENTITY_CHAT.stableShortHash(`kakao-category-button:v229163:${id}`).padStart(4, "0").slice(-4); // 고치기 전 셈(충돌 장면의 준비 확인에만)

const SECRET = "validate-v229163-second-member-secret";
const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home·house-trip 소유자 — 1:1 은 house-home 을 고른 상태로 둔다)
const WIFI = "kakao_login:2266"; // 픽스처 user-wifi(house-home 구성원)
const hex = (label) => crypto.createHash("sha256").update(`v229163-second-${label}`).digest("hex") + "ab";
const ROOM_NAME = "이 방의 공동 가계부";
const HOME_NAME = "우리집 생활비";
const { ok, eq: eqRaw, done } = counter("단톡방 둘째 사람 기록 길(방 가계부 준비 답·혼자 쓰는 방 한 줄·참여 답의 사람 수와 이름 줄·지난주 요약 한 장·월요일 짧은 한 장·1:1 분류 단추의 해와 금액)");
// 같음 검사의 실패 글에 실제 값을 함께 적는다.
const eq = (actual, expected, message) => eqRaw(actual, expected, `${message} (실제 ${JSON.stringify(actual)?.slice(0, 400)})`);
const failures = [];
const check = (fn, label) => { try { fn(); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 500)}`); } };

const TOGETHER = "👥 이 방 누구나 ‘@말해가계부 커피 4500원’ 처럼 보내면 같은 가계부에 함께 기록돼요.";
const NAME_HINT = "이름은 ‘@말해가계부 내 이름 민지’ 처럼 정할 수 있어요.";
const SOLO = "👥 이 방 다른 분도 ‘@말해가계부 커피 4500원’ 처럼 보내면 같은 가계부에 함께 기록돼요.";
// V22.9.187(첫 10분 설계서 3-7): 방을 만든 답의 머리 다섯 줄이 준비 한 줄로 줄었다 — 그 줄은 약관 한 줄과 함께 앞 말풍선이고, 저장 줄·👉·함께 적는 법(TOGETHER)은 뒤 말풍선이다.
const CREATED_LINE = "이 방의 공동 가계부를 준비했어요. 방금 부른 분이 소유자예요.";
// Codex 처음 검토 P2-2: ‘처음 부른 분’ 은 틀릴 수 있다(가계부를 준비하지 않는 말로 먼저 부른 사람은 소유자가 아니다). 이 세 줄은 그 요청이 방 가계부를 막 준비했을 때
// (부른 사람이 소유자일 때)만 나가므로 ‘방금 부른 분이’ 로 쓴다.
const FIRST_CARD_TITLE = "방금 쓴 돈을 한 줄로 보내 보세요"; // V22.9.187: 기록이 없는 방의 도움말·시작
const saved = (reply) => reply.texts.at(-1) || ""; // 저장 줄이 든 말풍선(앞 말풍선은 준비·참여 한 줄과 약관)
// Codex 처음 검토 P1-3·P1-4: 분류 단추 꼴인데 받지 못하는 글의 안전한 답(첫 줄 + 다시 하는 법).
const BUTTON_LIKE = "분류를 바꾸는 단추의 글과 달라 아무것도 바꾸지 않았어요.";
const buttonLikeText = (prefix = "", seq = "01", category = "외식") => `${BUTTON_LIKE}\n분류를 바꾸려면 ${prefix ? `‘${prefix} 기록 보기’` : "‘오늘기록’"} 에서 번호를 확인하고 ‘${prefix ? `${prefix} ` : ""}수정 ${seq}번 분류 ${category}’ 처럼 보내 주세요.`;
const TERMS = "말해가계부를 이용하면 이용약관에 동의한 것으로 봐요.";
const OLD_SECOND = "같은 방의 참여자들이 함께 기록을 사용해요.";
const WEEK_BUTTON = "지난주 요약→지난주 요약";
const FEEDBACK_SELECT = "id,type,amount,category,user_id,transaction_date";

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
const buttonView = (b) => `${b.label}→${b.action === "message" ? b.messageText : b.action === "mention" ? "(봇 부르기)" : "(링크)"}`;
// Codex 재검토 T2-1: 기록을 바꾸는 RPC(예전 내용 고치기 accountbook_update_transaction_v227 등)는 기록 표 쓰기와 따로 센다 — 예전 셈은 기록 표 쓰기만 보아 RPC 로
// 메모를 덮어쓴 요청을 ‘쓰기 0’ 으로 셌다. 잠금 RPC(작업 잠금 잡기·풀기)는 쓰기가 아니라 따로 센다.
const TX_RPC = /^\/rest\/v1\/rpc\/accountbook_(?:update_transaction|delete_transaction|bulk_transactions|link_refund|unlink_refund|apply_recurring|commit_import|purge_household)/;
const LOCK_RPC = /^\/rest\/v1\/rpc\/accountbook_(?:claim|release)_operation$/;
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). DB 호출은 답을 낸 뒤의 일(waitUntil)까지 센다(inlineCalls = 답까지). reads = 기록 표 GET 의 질의(검색 문자열).
// hook: 요청마다 fetch 앞에 끼울 처리(경쟁 장면 — 셈은 그대로 한다).
async function say(fx, utterance, { user = BIN, room = "", hook = null } = {}) {
  clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += 20_000;
  const jobs = [];
  const reads = [];
  let calls = 0, inlineCalls = 0, replied = false, refundGets = 0, txWrites = 0, txRpc = 0, lockRpc = 0, keywordWrites = 0;
  const restore = intercept(async (request) => {
    const { url, method, init } = request;
    if (url.pathname.startsWith("/rest/v1/")) { calls += 1; if (!replied) inlineCalls += 1; }
    if (method === "GET" && url.pathname === "/rest/v1/transactions") reads.push(new URLSearchParams(url.search));
    if (method === "GET" && url.pathname === "/rest/v1/accountbook_refund_links") refundGets += 1;
    // 쓰기: 기록 표 쓰기, 키워드 표·사용자 분류 목록 설정 쓰기(Codex 처음 검토 검사 P2-1 — 앱 요청 단위로 쓰기 0 을 본다).
    if (method !== "GET" && url.pathname === "/rest/v1/transactions") txWrites += 1;
    if (method !== "GET" && url.pathname === "/rest/v1/accountbook_settings" && /category_keywords|custom_categories/.test(String(init?.body || "") + decodeURIComponent(url.search))) keywordWrites += 1;
    if (TX_RPC.test(url.pathname)) txRpc += 1;
    if (LOCK_RPC.test(url.pathname)) lockRpc += 1;
    return hook ? hook(request) : null;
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
  return {
    body, outputs, texts, first: texts[0] || String(raw).slice(0, 300), text: texts.join("\n"),
    quick: (body?.template?.quickReplies || []).map((q) => `${q.label}→${q.messageText ?? ""}`),
    cards: outputs.map((o) => (o?.textCard?.buttons || []).map(buttonView)),
    calls, inlineCalls, reads, txGets: reads.length, refundGets, txWrites, txRpc, lockRpc, keywordWrites,
  };
}
// 이 판 저장 답의 이번 달 기록 읽기(그 달 한 줄·분류 단추·② — 기록 칸이 FEEDBACK_SELECT 로 시작하는 GET)
const feedbackRead = (reply) => reply.reads.find((params) => String(params.get("select") || "").startsWith(FEEDBACK_SELECT)) || null;
const readStart = (params) => (params?.getAll("transaction_date") || []).find((v) => v.startsWith("gte."))?.slice(4) || "";
const head = (text = "") => String(text).replace(/\n/g, "⏎").slice(0, 220);
const lastLines = (text = "", n = 2) => String(text).split("\n").slice(-n);
const usageLine = (text = "") => String(text).split("\n").find((line) => /^(?:📊|⚠️|🚨) (?:이번 달|지난달) /.test(line)) || "";
const allButtons = (reply) => [...reply.quick, ...reply.cards.flat()];
const userByKey = (fx, key) => fx.db.users.find((row) => row.kakao_user_key === key);
const roomHid = (fx, key) => { const u = userByKey(fx, key); return u ? fx.db.household_members.find((r) => String(r.user_id) === String(u.id))?.household_id || "" : ""; };
const readable = (fx, hid) => new Set(fx.db.household_members.filter((r) => r.household_id === hid && ["owner", "admin", "member", "viewer"].includes(String(r.role))).map((r) => String(r.user_id))).size;
const addUser = (fx, key, id, nickname) => { fx.db.users.push({ id, kakao_user_key: key, nickname, created_at: "2026-12-01T00:00:00.000Z" }); return id; };
let txSeq = 0;
// createdAt: 그날 번호(created_at 차례)를 따지는 장면만 넘긴다. 픽스처는 새 줄의 created_at 을 실제 시계로 적으므로(시각 행렬이 시계를 옮긴다) 날짜 글로 만든 값과 견주면
// 실제 시계가 그 날짜보다 이를 때 차례가 뒤집힌다 — 먼저 넣은 웹 기록은 실제 시계에서 조금 앞선 값으로 둔다(운영과 같은 차례).
// Codex 처음 검토(검사 P2-7): 입력 길(source — 웹 ‘web’·웹 가져오기 ‘my_import’·카카오 ‘kakao_skill’)과 입력자 칸(sourceKey)을 따로 정한다(웹 가져오기는 입력자 칸에
// 가져오기 표식 ‘import_v2264:…’ 을 넣는다 — backup-import.js).
const addTx = (fx, { hid = "house-home", user = "user-bin", date, amount, category, memo = "", type = "expense", source = "web", sourceKey = "", createdAt = "" }) => {
  txSeq += 1;
  const id = `tx-v163-${String(txSeq).padStart(5, "0")}`;
  const row = { id, household_id: hid, user_id: user, transaction_date: date, type, amount, category, memo, payment_method: "", source, raw_text: memo, created_at: createdAt || `${date}T01:00:00.000Z` };
  if (sourceKey) row.source_user_key = sourceKey;
  fx.db.transactions.push(row);
  return id;
};
// 기록마다의 상태(id → 줄 전체)와 키워드 설정 값 — 단추 꼴 글을 보낸 앞뒤로 견준다(Codex 처음 검토 검사 P2-3: 원래 기록과 지금 기록 모두 id 별로).
const rowsById = (fx) => new Map(fx.db.transactions.map((r) => [String(r.id), JSON.stringify(r)]));
const keywordState = (fx) => JSON.stringify(fx.db.accountbook_settings.filter((r) => /^(?:category_keywords|custom_categories):/.test(String(r.key))).map((r) => [r.key, r.value]).sort());
// Codex 재검토 T2-1: 수정 창 상태(kakao_edit_v4:* 설정 줄)도 따로 본다. untouched = 기록·키워드 그대로 + 기록 표 쓰기·거래 RPC·키워드 쓰기 0(수정 창은 따로 —
// 창이 받는 말은 창의 줄을 고쳐 쓰므로, 안전한 답·번호가 바뀐 답에서만 editSame 을 함께 본다).
const editState = (fx) => JSON.stringify(fx.db.accountbook_settings.filter((r) => String(r.key).startsWith("kakao_edit_v4:")).map((r) => [r.key, r.value]).sort());
async function press(fx, text, opts = {}) {
  const before = rowsById(fx), keywordsBefore = keywordState(fx), editBefore = editState(fx);
  const reply = await say(fx, text, opts);
  const after = rowsById(fx);
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter((id) => before.get(id) !== after.get(id));
  const txSame = !changed.length, kwSame = keywordState(fx) === keywordsBefore, editSame = editState(fx) === editBefore;
  return { reply, changed, txSame, kwSame, editSame, untouched: txSame && kwSame && !reply.txWrites && !reply.txRpc && !reply.keywordWrites,
    counts: `바뀐 기록 ${changed.length}·기록 표 쓰기 ${reply.txWrites}·거래 RPC ${reply.txRpc}·잠금 RPC ${reply.lockRpc}·키워드 쓰기 ${reply.keywordWrites}·키워드 ${kwSame ? "그대로" : "바뀜"}·수정 창 ${editSame ? "그대로" : "바뀜"}` };
}
const scene = (task, { today = "2026-12-05", env = {} } = {}) => withClock(today, () => fixture(async (fx) => {
  resetIsolateState();
  fx.env.KAKAO_SKILL_SECRET = SECRET;
  Object.assign(fx.env, env);
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  putSetting(fx, "kakao_selected_household_v2251:user-wifi", "house-home");
  try { return await task(fx); } finally { resetIsolateState(); }
}));

// ── ① 방 가계부를 만든 답 ───────────────────────────────────────────────────────────────────────────────────────────
await scene(async (fx) => {
  const room = hex("room-1"), A = hex("a-1");
  const created = await say(fx, "떡볶이 12000원", { user: A, room });
  // V22.9.187: 앞 말풍선 = 준비 한 줄 + 약관, 뒤 말풍선 = 저장 줄·👉·함께 적는 법.
  check(() => eq(created.text, `${CREATED_LINE}\n${TERMS}\n01번 떡볶이 · 12,000원 · 외식 · 💸 지출 저장했어요\n👉 @말해가계부 수정 01번 · @말해가계부 삭제 01번\n${TOGETHER}`, "① 첫 기록으로 만든 답의 글 전체(함께 적는 법은 한 번 그대로 — 멘션 규칙이 다시 고치지 않음)"), "① created");
  check(() => ok(!created.text.includes("@말해가계부 @말해가계부") && !created.text.includes("‘@말해가계부 @") && !created.text.includes(ROOM_MENTION_FOOTER) && !created.text.includes("첫 호출자인 내가"),
    `① 봇 부르기가 겹치지 않고 끝 안내 줄이 없으며 ‘첫 호출자인 내가’ 가 없다 (${head(created.text.slice(-200))})`), "① mention");
  check(() => ok(created.outputs.length === 2 && created.texts[0] === `${CREATED_LINE}\n${TERMS}`, `① 말풍선 둘(준비 한 줄과 약관 + 저장 답) (${created.outputs.length})`), "① created");
});
await scene(async (fx) => {
  const asked = await say(fx, "이번 달 요약", { user: hex("a-2"), room: hex("room-2") });
  check(() => eq(asked.texts[0], `${CREATED_LINE}\n${TERMS}`, "① 첫 말이 기록이 아닐 때의 준비 안내(V22.9.187: 첫 기록 답과 같은 한 줄)"), "① ask");
  const help = await say(fx, "도움말", { user: hex("a-3"), room: hex("room-3") });
  check(() => ok(help.texts[0] === `${CREATED_LINE}\n${TERMS}` && saved(help).startsWith(`${FIRST_CARD_TITLE}\n`) && !help.text.includes("첫 호출자인 내가"), `① 새 방 첫 말 ‘도움말’ 은 준비 한 줄과 첫 카드 (${head(help.texts[0])})`), "① help");
  // 1:1 은 그대로(이 판의 방 문장이 없다).
  const solo = await say(fx, "떡볶이 6000원");
  check(() => ok(!solo.text.includes("함께 기록") && !solo.text.includes("부른 분이") && !solo.text.includes("이름은 ‘") && solo.first.startsWith("01번 떡볶이 · 6,000원"), /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ `① 1:1 저장 답에는 방 문장이 없다 (${head(solo.first)})`), "① 1:1");
});
// Codex 처음 검토 P2-2(검사 P2-6 — 역할과 문장을 따로 본다): 새 방에서 A 가 가계부를 준비하지 않는 말(‘개인정보’·‘가계부만들기’)로 먼저 부르고 B 가 가계부를 준비하는
// 말을 보내면 소유자는 B 다. (가) 데이터: B = owner, A 는 구성원이 아니다. (나) 문장: B 의 답은 ‘방금 부른 분이 소유자예요’(그 답을 받은 B 가 소유자 — 맞는 말)이고
// ‘처음 부른 분’ 은 어디에도 없다.
for (const opener of ["개인정보", "가계부만들기"]) {
  await scene(async (fx) => {
    const room = hex(`room-p22-${opener}`), A = hex(`p22-a-${opener}`), B = hex(`p22-b-${opener}`);
    const a = await say(fx, opener, { user: A, room });
    const b = await say(fx, "떡볶이 12000원", { user: B, room });
    const hid = roomHid(fx, B);
    const roleOf = (key) => { const u = userByKey(fx, key); return u ? fx.db.household_members.find((r) => r.household_id === hid && String(r.user_id) === String(u.id))?.role || "(구성원 아님)" : "(사용자 없음)"; };
    check(() => ok(hid && roleOf(B) === "owner" && !["owner", "admin", "member", "viewer"].includes(roleOf(A)), `① ‘${opener}’ 로 먼저 부른 A 는 소유자가 아니고 가계부를 준비한 B 가 소유자 (A = ${roleOf(A)} · B = ${roleOf(B)})`), "① owner data");
    check(() => ok(b.first === `${CREATED_LINE}\n${TERMS}` && saved(b).startsWith("01번 떡볶이 · 12,000원"), `① B 의 답 = 만든 답 머리(‘방금 부른 분이 소유자예요’ — B 가 소유자) (${head(b.first)})`), "① owner text");
    check(() => ok(![a, b].some((r) => r.text.includes("처음 부른 분") || r.text.includes("첫 호출자인 내가")), `① 어느 답에도 ‘처음 부른 분’·‘첫 호출자인 내가’ 가 없다 (${head(a.text)})`), "① owner text");
  });
}

// ── ③ 둘째·셋째 사람 참여 답 ────────────────────────────────────────────────────────────────────────────────────────
await scene(async (fx) => {
  const room = hex("room-join"), A = hex("join-a"), B = hex("join-b"), C = hex("join-c"), D = hex("join-d"), E = hex("join-e"), F = hex("join-f"), G = hex("join-g");
  await say(fx, "떡볶이 12000원", { user: A, room });
  const hid = roomHid(fx, A);
  check(() => ok(hid, "③ 준비: A 가 방 가계부를 만든다"), "③ setup");
  // B: 기본 이름(카카오사용자) → 사람 수 + 이름 줄
  const b = await say(fx, "택시 8000원", { user: B, room });
  check(() => ok(b.first === `이 방의 공동 가계부에 참여했어요. 이제 2명이 함께 써요.\n${NAME_HINT}\n${TERMS}` && saved(b).startsWith("02번 택시 · 8,000원") && !b.text.includes("내 권한") /* V22.9.187: 권한 줄은 ‘기록만’ 일 때만 */, `③ 둘째 사람(기본 이름) 참여 답 (${head(b.first)})`), "③ second");
  check(() => ok(!b.text.includes(OLD_SECOND) && readable(fx, hid) === 2, `③ 명단을 알면 예전 둘째 줄이 없다·N = 참여 뒤 구성원 수(${readable(fx, hid)})`), "③ second");
  // C: 이름을 정해 둔 사람(민지) → 사람 수만
  addUser(fx, C, "user-v163-join-c", "민지");
  const c = await say(fx, "떡볶이 9000원", { user: C, room });
  check(() => ok(c.first === `이 방의 공동 가계부에 참여했어요. 이제 3명이 함께 써요.\n${TERMS}` && saved(c).startsWith("03번 떡볶이 · 9,000원"), `③ 셋째 사람(정한 이름) — 이름 줄 없음 (${head(c.first)})`), "③ named");
  // D: 기본 이름이지만 그 가계부 별명이 있는 사람 → 이름 줄 없음
  addUser(fx, D, "user-v163-join-d", "카카오사용자");
  putSetting(fx, `member_aliases:${hid}`, JSON.stringify({ "user-v163-join-d": "지훈" }));
  const d = await say(fx, "떡볶이 7000원", { user: D, room });
  // V22.9.179(답 줄이기): ‘지출자: 지훈’ 줄 대신 단톡방 기록 줄 끝에 ‘(지훈)’ 이 붙는다.
  check(() => ok(d.first === `이 방의 공동 가계부에 참여했어요. 이제 4명이 함께 써요.\n${TERMS}` && saved(d).startsWith("04번 떡볶이 · 7,000원 · 외식 (지훈) · 💸 지출 저장했어요") && !d.text.includes("지출자:"), `③ 넷째 사람(기본 이름 + 가계부 별명) — 이름 줄 없음 (${head(d.first)})`), "③ alias");
  // E: 묻기만 하고 참여(기본 이름) → 예전 그대로(Codex 처음 검토 P2-5: 이 길은 그 가계부 별명을 읽지 않아 별명이 있는 사람에게도 이름 줄을 붙였다 — 이름 줄을 뺀다).
  const e = await say(fx, "이번 달 요약", { user: E, room });
  check(() => eq(e.texts[0], `이 방 가계부 ‘${ROOM_NAME}’에 참여했어요.\n${TERMS}`, "③ 묻기만 한 참여(기본 이름) — 예전 그대로(이름 줄 없음)"), "③ ask");
  check(() => ok(!e.text.includes("명이 함께 써요") && !e.text.includes(NAME_HINT), "③ 묻기만 한 참여에는 사람 수·이름 줄이 없다(명단·별명을 읽지 않는 길)"), "③ ask");
  // F: 묻기만 하고 참여(정한 이름) → 예전 그대로
  addUser(fx, F, "user-v163-join-f", "철수");
  const f = await say(fx, "이번 달 요약", { user: F, room });
  check(() => eq(f.texts[0], `이 방 가계부 ‘${ROOM_NAME}’에 참여했어요.\n${TERMS}`, "③ 묻기만 한 참여(정한 이름) — 예전 그대로"), "③ ask");
  // G: 첫 말이 이름 정하기 → 이름 줄을 붙이지 않는다(방금 정하는 중)
  const g = await say(fx, "내 이름 지수", { user: G, room });
  check(() => ok(g.texts[0].startsWith(`이 방 가계부 ‘${ROOM_NAME}’에 참여했어요.\n${TERMS}`) && !g.text.includes(NAME_HINT), `③ 첫 말이 ‘내 이름 지수’ 면 이름 줄 없음 (${head(g.text)})`), "③ name command");
  check(() => eq(readable(fx, hid), 7, "③ 준비: 일곱 사람 모두 구성원"), "③ setup");
});
// Codex 처음 검토 P2-5: 기본 카카오 이름 + 그 가계부 별명(‘지훈’)이 있는 사람이 묻는 말(‘이번 달 요약’)로 처음 참여 → 이름 줄 없음(예전 그대로). 기록으로 참여하면
// 이미 읽는 별명으로 가린다(위 D).
await scene(async (fx) => {
  const room = hex("room-p25"), A = hex("p25-a"), D = hex("p25-d");
  await say(fx, "떡볶이 12000원", { user: A, room });
  const hid = roomHid(fx, A);
  addUser(fx, D, "user-v163-p25-d", "카카오사용자");
  putSetting(fx, `member_aliases:${hid}`, JSON.stringify({ "user-v163-p25-d": "지훈" }));
  const d = await say(fx, "이번 달 요약", { user: D, room });
  check(() => ok(d.texts[0] === `이 방 가계부 ‘${ROOM_NAME}’에 참여했어요.\n${TERMS}` && !d.text.includes(NAME_HINT) && readable(fx, hid) === 2,
    `③ 별명이 있는 사람의 묻기만 한 참여 — 이름 줄 없음 (${head(d.texts[0])})`), "③ alias ask");
});
// 연결한 가계부: ‘이 방에 연결된 ‘<이름>’ 가계부에 참여했어요. 이제 N명이 함께 써요.’
await scene(async (fx) => {
  const room = hex("room-linked"), H = hex("linked-h");
  const linked = await say(fx, "단톡방 연결 HOME2265", { room });
  check(() => ok(linked.text.includes("단톡방 연결 완료"), `③ 준비: 방을 우리집 생활비에 연결 (${head(linked.text)})`), "③ linked setup");
  const before = readable(fx, "house-home");
  const h = await say(fx, "떡볶이 9000원", { user: H, room });
  check(() => ok(h.first.startsWith(`이 방에 연결된 ‘${HOME_NAME}’ 가계부에 참여했어요. 이제 ${before + 1}명이 함께 써요.\n${NAME_HINT}\n`) && readable(fx, "house-home") === before + 1,
    `③ 연결 가계부 참여 답(N = 참여 뒤 ${readable(fx, "house-home")}) (${head(h.first)})`), "③ linked");
});
// Codex 재검토 T2-4: 연결한 방의 기록 길에서 방 연결 설정의 두 번째 읽기(방 잠금 안 다시 읽기) 직전에 연결 대상이 house-home → house-trip 으로 바뀐 때 — 앞서 읽은
// 입력 설정·명단을 버리고 새 가계부에 저장한다(지출자 = 그 가계부 별명 ‘지훈’). 별명을 읽지 않은 길이라 이름 줄을 붙이지 않고 사람 수도 모른다(예전 둘째 줄 — 앞 판
// 576eafd3 의 답과 같다). 처음 검토 때 ‘픽스처로 만들 수 없다’ 고 적었던 장면이다(fetch 앞에 끼워 만든다 — 변이 C34 가 이 장면에서 떨어진다).
await scene(async (fx) => {
  const room = hex("room-race"), D = hex("race-d");
  const linked = await say(fx, "단톡방 연결 HOME2265", { room });
  check(() => ok(linked.text.includes("단톡방 연결 완료"), `③ 준비: 방을 우리집 생활비에 연결 (${head(linked.text)})`), "③ race setup");
  addUser(fx, D, "user-v163-race-d", "카카오사용자");
  putSetting(fx, "member_aliases:house-trip", JSON.stringify({ "user-v163-race-d": "지훈" }));
  const linkRow = fx.db.accountbook_settings.find((r) => String(r.key).startsWith("kakao_group_link_v2254:"));
  let linkReads = 0, switched = false;
  const hook = async ({ url, method }) => {
    if (method !== "GET" || url.pathname !== "/rest/v1/accountbook_settings" || !decodeURIComponent(url.search).includes("kakao_group_link_v2254:")) return null;
    linkReads += 1;
    if (linkReads === 2 && linkRow) { linkRow.value = JSON.stringify({ ...JSON.parse(linkRow.value), household_id: "house-trip", household_name: "7월 제주여행" }); switched = true; }
    return null;
  };
  const d = await say(fx, "떡볶이 9000원", { user: D, room, hook });
  const row = fx.db.transactions.find((r) => r.memo === "떡볶이" && Number(r.amount) === 9000);
  const memberOf = (hid) => fx.db.household_members.some((r) => r.household_id === hid && r.user_id === "user-v163-race-d");
  check(() => ok(switched && row?.household_id === "house-trip" && memberOf("house-trip") && !memberOf("house-home")
    // V22.9.179(답 줄이기): ‘지출자: 지훈’ 줄 대신 기록 줄 끝의 ‘(지훈)’.
    && d.first === `이 방에 연결된 ‘7월 제주여행’ 가계부에 참여했어요.\n${OLD_SECOND}\n${TERMS}` && saved(d).startsWith("01번 떡볶이 · 9,000원 · 외식 (지훈) · 💸 지출 저장했어요") && !d.text.includes("지출자:") && !d.text.includes(NAME_HINT),
    `③ 연결 대상이 잠근 다시 읽기 직전에 바뀜 — 새 가계부에 별명으로 저장·이름 줄 없음·사람 수 없음(앞 판과 같은 답) (읽기 ${linkReads}번 · ${head(d.first)})`), "③ race");
});

// ── ② 혼자 쓰는 방 한 줄 ────────────────────────────────────────────────────────────────────────────────────────────
// V22.9.179(답 줄이기): 빈 줄 없이 안내 줄(‘👉 @말해가계부 수정 01번 · @말해가계부 삭제 01번’) 바로 다음 줄에 붙는다(그 앞 줄도 빈 줄이 아니다).
const soloTail = (reply) => { const lines = lastLines(reply.first, 3); return lines[0] !== "" && lines[2] === SOLO && /^👉 @말해가계부 수정 \d{2}번 · @말해가계부 삭제 \d{2}번$/.test(lines[1]); };
const noSolo = (reply) => !reply.text.includes(SOLO);
await scene(async (fx) => {
  const room = hex("room-solo"), A = hex("solo-a");
  at("2026-12-02");
  const day1 = await say(fx, "떡볶이 9000원", { user: A, room });
  check(() => ok(day1.first.startsWith(CREATED_LINE) && noSolo(day1), "② 첫날(방을 만든 답)에는 없다"), "② days");
  at("2026-12-03");
  const day2 = await say(fx, "떡볶이 9500원", { user: A, room });
  check(() => ok(soloTail(day2), `② 둘째 날 01번 — 답 끝(수정·삭제 안내 뒤)에 빈 줄 + 한 줄 (${head(day2.first.slice(-160))})`), "② days");
  const day2b = await say(fx, "떡볶이 3000원", { user: A, room });
  check(() => ok(day2b.first.startsWith("02번 떡볶이 · ") /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && noSolo(day2b), "② 같은 날 02번에는 없다"), "② seq");
  at("2026-12-04");
  const day3 = await say(fx, "떡볶이 8000원", { user: A, room });
  check(() => ok(soloTail(day3), "② 셋째 날 01번에도 붙는다"), "② days");
  at("2026-12-05");
  const day4 = await say(fx, "떡볶이 8500원", { user: A, room });
  check(() => ok(day4.first.startsWith("01번 떡볶이 · ") /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && noSolo(day4), "② 넷째 날부터는 없다"), "② days");
  // 같은 장면의 둘째 날·넷째 날 DB 호출이 같다(한 줄은 이미 하는 읽기로 정한다).
  check(() => eq(`${day2.inlineCalls}/${day2.calls}`, `${day4.inlineCalls}/${day4.calls}`, "② 한 줄이 붙는 답과 안 붙는 답의 DB 호출(답까지/뒤의 일까지)이 같다"), "② calls");
  const read = feedbackRead(day2);
  check(() => ok(read && read.get("select") === `${FEEDBACK_SELECT},source,source_user_key` && readStart(read) === "2026-12-01", `② 단톡방 저장 답의 이번 달 기록 읽기 = 입력 길·입력자 칸만 더함 (${read?.get("select")} / ${readStart(read)})`), "② read");
});
// 지난 날짜로 남긴 01번(어제 기록)에는 없고, 그 뒤 오늘 01번에는 붙는다(그날 셈: 12-02·12-03·12-04 = 3).
await scene(async (fx) => {
  const room = hex("room-past"), A = hex("past-a");
  at("2026-12-02");
  await say(fx, "떡볶이 9000원", { user: A, room });
  at("2026-12-04");
  const past = await say(fx, "어제 떡볶이 7000원", { user: A, room });
  // V22.9.179(답 줄이기): 끝의 ‘(2026-12-03)’ 대신 지난 날짜를 줄 머리에 ‘12월 3일 ’ 로 적는다.
  check(() => ok(past.first.startsWith("12월 3일 01번 떡볶이 · 7,000원") && !past.first.includes("2026-12-03") && noSolo(past), `② 어제 날짜로 남긴 01번에는 없다 (${head(past.first)})`), "② past");
  const today = await say(fx, "떡볶이 6500원", { user: A, room });
  check(() => ok(soloTail(today), "② 그 뒤 오늘 01번(기록한 날 셋째)에는 붙는다"), "② past");
});
// 다른 사람의 기록이 있으면 없다(지출자) — B 가 같은 달에 기록한 방.
await scene(async (fx) => {
  const room = hex("room-two"), A = hex("two-a"), B = hex("two-b");
  at("2026-12-02");
  await say(fx, "떡볶이 9000원", { user: A, room });
  await say(fx, "떡볶이 4000원", { user: B, room });
  at("2026-12-03");
  const a = await say(fx, "떡볶이 9500원", { user: A, room });
  check(() => ok(a.first.startsWith("01번 떡볶이 · ") /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && noSolo(a), "② 이번 달 다른 사람 기록이 있으면 없다"), "② other");
});
// 지출자는 이 사람인 기록의 입력 길·입력자 칸(Codex 처음 검토 P2-3·검사 P2-7 — 둘을 따로 정한다): 다른 사람이 카카오로 넣은 기록(입력자 = 다른 채팅 키)이 있으면
// 없다. 이 사람이 웹에서 가져온 기록(입력 길 my_import, 입력자 칸 = 가져오기 표식)·이 사람이 카카오로 넣은 기록·그 줄이 없을 때는 붙는다(대조).
for (const [label, extra, solo] of [
  ["카카오 대리 입력(입력자 = 다른 채팅 키)", (B) => ({ source: "kakao_skill", sourceKey: B }), false],
  ["웹 가져오기(입력자 칸 = 가져오기 표식)", () => ({ source: "my_import", sourceKey: "import_v2264:validate-v163-jti:7" }), true],
  ["이 사람의 카카오 입력(입력자 = 이 사람의 채팅 키)", (B, A) => ({ source: "kakao_skill", sourceKey: A }), true],
  ["대조(그 줄 없음)", null, true],
]) {
  await scene(async (fx) => {
    const room = hex(`room-input-${label}`), A = hex(`input-a-${label}`), B = hex(`input-b-${label}`);
    at("2026-12-02");
    await say(fx, "떡볶이 9000원", { user: A, room });
    const hid = roomHid(fx, A);
    if (extra) addTx(fx, { hid, user: userByKey(fx, A).id, date: "2026-12-02", amount: 3000, category: "외식", memo: "김밥", ...extra(B, A) });
    at("2026-12-03");
    const a = await say(fx, "떡볶이 9500원", { user: A, room });
    check(() => ok(solo ? soloTail(a) : noSolo(a), `② ${label} → ${solo ? "붙음" : "없음"} (${head(a.first.slice(-120))})`), "② input");
  });
}
// 웹에서 다른 사람이 지출자로 남긴 기록(입력자 없음)이 있으면 없다.
await scene(async (fx) => {
  const room = hex("room-web"), A = hex("web-a"), B = hex("web-b");
  at("2026-12-02");
  await say(fx, "떡볶이 9000원", { user: A, room });
  await say(fx, "이번 달 요약", { user: B, room });
  const hid = roomHid(fx, A);
  addTx(fx, { hid, user: userByKey(fx, B).id, date: "2026-12-02", amount: 5000, category: "외식", memo: "분식" });
  at("2026-12-03");
  const a = await say(fx, "떡볶이 9500원", { user: A, room });
  check(() => ok(noSolo(a), "② 웹 기록의 지출자가 다른 사람이면 없다"), "② other web");
});
// 그날 가계부 번호가 01번이 아니면 없다(이 사람이 웹에서 오늘 먼저 넣은 기록이 01번).
await scene(async (fx) => {
  const room = hex("room-web-first"), A = hex("web-first-a");
  at("2026-12-02");
  await say(fx, "떡볶이 9000원", { user: A, room });
  addTx(fx, { hid: roomHid(fx, A), user: userByKey(fx, A).id, date: "2026-12-03", amount: 2000, category: "외식", memo: "어묵", createdAt: new Date(Date.now() - 60_000).toISOString() });
  at("2026-12-03");
  const a = await say(fx, "떡볶이 9500원", { user: A, room });
  check(() => ok(a.first.startsWith("02번 떡볶이 · ") /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && noSolo(a), `② 그날 02번(웹 기록이 01번)에는 없다 (${head(a.first)})`), "② seq");
});
// 달이 바뀌면 그 달 기록한 날로 다시 센다(12-30 만듦 · 12-31 둘째 날 · 1-1 새 달 첫날 없음 · 1-2 새 달 둘째 날).
await scene(async (fx) => {
  const room = hex("room-month"), A = hex("month-a");
  at("2026-12-30");
  await say(fx, "떡볶이 9000원", { user: A, room });
  at("2026-12-31");
  const dec31 = await say(fx, "떡볶이 9100원", { user: A, room });
  check(() => ok(soloTail(dec31), "② 12-31(그 달 둘째 날)에 붙는다"), "② month");
  at("2027-01-01");
  const jan1 = await say(fx, "떡볶이 9200원", { user: A, room });
  check(() => ok(jan1.first.startsWith("01번 떡볶이 · ") /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && noSolo(jan1), "② 새 달 첫날에는 없다(지난달 날은 세지 않는다)"), "② month");
  at("2027-01-02");
  const jan2 = await say(fx, "떡볶이 9300원", { user: A, room });
  check(() => ok(soloTail(jan2), "② 새 달 둘째 날에 다시 붙는다"), "② month");
}, { today: "2026-12-30" });
// 재방문 장치를 끄면 없다 · 1:1 에는 없다.
await scene(async (fx) => {
  const room = hex("room-off"), A = hex("off-a");
  at("2026-12-02");
  await say(fx, "떡볶이 9000원", { user: A, room });
  at("2026-12-03");
  const a = await say(fx, "떡볶이 9500원", { user: A, room });
  check(() => ok(a.first.startsWith("01번 떡볶이 · ") /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && noSolo(a), "② 재방문 장치 끔(KAKAO_RETURN_HINTS_DISABLED=1) → 없다"), "② off");
}, { env: { KAKAO_RETURN_HINTS_DISABLED: "1" } });
await scene(async (fx) => {
  at("2026-12-02");
  await say(fx, "떡볶이 9000원");
  at("2026-12-03");
  const second = await say(fx, "떡볶이 9500원");
  check(() => ok(second.first.startsWith("01번 떡볶이 · ") /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && noSolo(second) && !second.text.includes("👥"), "② 1:1 둘째 날 01번에는 없다"), "② 1:1");
  const read = feedbackRead(second);
  check(() => ok(read && read.get("select") === FEEDBACK_SELECT && readStart(read) === "2026-12-01", `② 1:1 이번 달 기록 읽기 질의는 그대로 (${read?.get("select")} / ${readStart(read)})`), "② 1:1 read");
});

// ── ④(a) ‘지난주 요약’ 한 장 ────────────────────────────────────────────────────────────────────────────────────────
// 오늘 = 2026-12-07(월). 지난주 = 11/30~12/6, 지지난주 = 11/23~11/29. 11-22 기록과 오늘(12-07) 카카오로 남긴 기록은 어느 주에도 들지 않는다.
// priorIncome: 지지난주 수입(Codex 처음 검토 P2-6 — 지지난주에 수입만 있어도 대비 줄을 쓴다, 지지난주 지출 0원).
const weekHistory = (fx, { prior = [["2026-11-23", 30000, "외식", "user-bin"], ["2026-11-29", 74000, "장보기", "user-wifi"]], income = 120000, priorIncome = 0 } = {}) => {
  addTx(fx, { date: "2026-11-22", amount: 99000, category: "외식", memo: "지지난주 앞" });
  for (const [date, amount, category, user] of prior) addTx(fx, { date, amount, category, user, memo: "지지난주" });
  if (priorIncome) addTx(fx, { date: "2026-11-25", amount: priorIncome, category: "부수입", type: "income", memo: "지지난주 수입" });
  for (const [date, amount, category, user] of [
    ["2026-11-30", 64000, "장보기", "user-wifi"], ["2026-12-01", 45000, "외식", "user-bin"], ["2026-12-02", 12000, "외식", "user-wifi"],
    ["2026-12-03", 15000, "교통", "user-bin"], ["2026-12-05", 4500, "카페/간식", "user-wifi"], ["2026-12-06", 3000, "생활용품", "user-bin"],
  ]) addTx(fx, { date, amount, category, user, memo: "지난주" });
  if (income) addTx(fx, { date: "2026-12-01", amount: income, category: "부수입", type: "income", memo: "중고판매" });
};
const WEEK_BODY = (compare, { income = true } = {}) => [
  "📊 지난주 요약 (11/30~12/6)",
  `가계부: ${HOME_NAME}`,
  "",
  "지출: 143,500원 · 6건",
  ...(compare ? [compare] : []),
  ...(income ? ["수입: 120,000원"] : []),
  "",
  "많이 쓴 분류",
  "• 장보기: 64,000원",
  "• 외식: 57,000원",
  "• 교통: 15,000원",
  "• 그 밖 2개 분류: 7,500원",
  "",
  "지출자",
  "• WIFI♥: 80,500원",
  "• Bin: 63,000원",
].join("\n");
// Codex 처음 검토 P1-5(검사 P2-5): ‘많이 쓴 분류’ 의 분류 줄 + ‘그 밖’ + ‘분류에서 빼지 못한 환불 차감’(음수) = 지출 줄의 금액. 분류 절이 없으면 따지지 않는다.
const wonOf = (text = "") => Number(String(text).replace(/[^\d-]/g, ""));
function categorySumMatches(text = "") {
  const lines = String(text).split("\n");
  const spend = lines.find((line) => /^지출: [\d,]+원/.test(line));
  const startIndex = lines.indexOf("많이 쓴 분류");
  if (!spend || startIndex < 0) return { ok: false, detail: `지출 줄·분류 절 없음 (${head(text)})` };
  const items = [];
  for (const line of lines.slice(startIndex + 1)) { if (!line.startsWith("• ")) break; items.push(line); }
  const sum = items.reduce((total, line) => total + wonOf(line.slice(line.lastIndexOf(": ") + 2)), 0);
  const total = wonOf(spend.match(/^지출: ([\d,]+)원/)[1]);
  return { ok: sum === total && items.length > 0, detail: `분류 줄 합 ${sum} · 지출 ${total} (${items.join(" / ")})` };
}
for (const [label, prior, compareLong, compareShort, extra = {}] of [
  ["더 씀", undefined, "지지난주보다 39,500원 더 썼어요 (104,000원)", "지지난주보다 39,500원 더 썼어요"],
  ["덜 씀", [["2026-11-23", 200000, "외식", "user-bin"]], "지지난주보다 56,500원 덜 썼어요 (200,000원)", "지지난주보다 56,500원 덜 썼어요"],
  ["같음", [["2026-11-23", 100000, "외식", "user-bin"], ["2026-11-29", 43500, "장보기", "user-wifi"]], "지지난주와 같아요", "지지난주와 같아요"],
  ["지지난주 0건", [], "", ""],
  // Codex 처음 검토 P2-6: 지지난주에 수입만 있으면(기록 1건, 지출 0원) 대비 줄을 쓴다 — 예전(고치기 전)에는 지출 건수만 보아 줄이 빠졌다.
  ["지지난주 수입만", [], "지지난주보다 143,500원 더 썼어요 (0원)", "지지난주보다 143,500원 더 썼어요", { priorIncome: 50000 }],
]) {
  await scene(async (fx) => {
    weekHistory(fx, { prior, ...extra });
    at("2026-12-07", "08:30");
    // ④(b) 월요일 그날 첫 기록(01번)의 짧은 한 장 — 숫자는 (a) 와 같다.
    const saved = await say(fx, "떡볶이 10000원");
    const card = saved.outputs[1]?.textCard;
    const expectedCard = ["📅 지난주(11/30~12/6) 143,500원 · 6건", ...(compareShort ? [compareShort] : []), "많이 쓴 분류: 장보기 64,000원 · 외식 57,000원 · 교통 15,000원"].join("\n");
    check(() => eq(card?.description, expectedCard, `④(b) ${label} 월요일 01번 다음 말풍선의 한 장`), "④b card");
    check(() => ok(saved.outputs.length === 2 && saved.outputs[0]?.simpleText && JSON.stringify(saved.cards[1]) === JSON.stringify([WEEK_BUTTON]) && !saved.quick.includes(WEEK_BUTTON),
      `④(b) ${label} 저장 답(글) + 한 장([지난주 요약] 하나) — 저장 답의 같은 바로가기는 옮김 (말풍선 ${saved.outputs.length}, 바로가기 ${saved.quick.join(",")})`), "④b card");
    check(() => eq(usageLine(saved.first), "📊 이번 달 외식 67,000원 · 3건", `④(b) ${label} 이번 달 한 줄은 이번 달 기록만(앞당겨 읽은 11월 외식 129,000원을 넣지 않는다)`), "④b month line");
    const read = feedbackRead(saved);
    check(() => ok(read && read.get("select") === FEEDBACK_SELECT && readStart(read) === "2026-11-23", `④(b) ${label} 월요일 읽기 시작 = 오늘−14일, 칸은 그대로 (${read?.get("select")} / ${readStart(read)})`), "④b read");
    const summary = await say(fx, "지난주 요약");
    check(() => ok(summary.first.startsWith(WEEK_BODY(compareLong)), `④(a) ${label} 한 장 (${head(summary.first)})`), "④a text");
    check(() => ok(summary.first === WEEK_BODY(compareLong) || summary.first.startsWith(`${WEEK_BODY(compareLong)}\n\n`), `④(a) ${label} 한 장 뒤에는 상세 분석 안내만 (${head(summary.first.slice(WEEK_BODY(compareLong).length))})`), "④a text");
    // (a)·(b) 숫자 대조: 지출 합계·건수·대비·분류 셋.
    const spend = summary.first.match(/^지출: ([\d,]+원) · (\d+)건/m);
    check(() => ok(spend && card?.description.startsWith(`📅 지난주(11/30~12/6) ${spend[1]} · ${spend[2]}건`), `④ ${label} (a)·(b) 지출 합계·건수가 같다 (${spend?.[1]} · ${spend?.[2]}건)`), "④ same numbers");
    const sum = categorySumMatches(summary.first);
    check(() => ok(sum.ok, `④(a) ${label} 분류 줄 합 = 지출 (${sum.detail})`), "④a sum");
  }, { today: "2026-12-07" });
}
// 수입 0원이면 수입 줄 없음 · 지출자 한 명이면 지출자 절 없음 · 넷째 분류부터 ‘그 밖’ 한 줄(위 장면) · 분류 셋 이하면 그 밖 줄 없음.
await scene(async (fx) => {
  addTx(fx, { date: "2026-12-01", amount: 45000, category: "외식", memo: "회식" });
  addTx(fx, { date: "2026-12-03", amount: 15000, category: "교통", memo: "주유" });
  const summary = await say(fx, "지난주 요약");
  check(() => eq(summary.first.split("\n\n상세 분석 보기")[0], ["📊 지난주 요약 (11/30~12/6)", `가계부: ${HOME_NAME}`, "", "지출: 60,000원 · 2건", "", "많이 쓴 분류", "• 외식: 45,000원", "• 교통: 15,000원"].join("\n"),
    "④(a) 지출자 한 명·수입 0원·지지난주 0건·분류 둘 — 수입 줄·대비 줄·지출자 절·그 밖 줄이 없다"), "④a lines");
}, { today: "2026-12-09" });
// 기본 이름 지출자가 보이면 이름 안내(1:1 은 봇 부르기 없이) — 정산 답과 같은 뜻.
await scene(async (fx) => {
  // 픽스처의 가계부 별명(member_aliases:house-home — Bin·WIFI♥)에서 WIFI 별명을 빼고 이름을 기본 이름으로 둔다.
  fx.db.users.find((u) => u.id === "user-wifi").nickname = "카카오사용자";
  putSetting(fx, "member_aliases:house-home", JSON.stringify({ "user-bin": "Bin" }));
  addTx(fx, { date: "2026-12-01", amount: 45000, category: "외식", user: "user-bin" });
  addTx(fx, { date: "2026-12-02", amount: 12000, category: "외식", user: "user-wifi" });
  const summary = await say(fx, "지난주 요약");
  const lines = summary.first.split("\n\n상세 분석 보기")[0].split("\n");
  check(() => ok(lines.includes("지출자") && lines.at(-1) === "이름이 ‘카카오사용자’처럼 보이는 분은 ‘내 이름 민지’ 로 이름을 정해 두면 알아보기 쉬워요.", `④(a) 1:1 기본 이름 안내(봇 부르기 없음) (${lines.slice(-3).join(" / ")})`), "④a name hint");
}, { today: "2026-12-09" });
// 단톡방: 두 사람 기본 이름(카카오사용자 1·2) — 안내에 봇 부르기. 지지난주 기록은 같은 읽기에서 나눈다.
await scene(async (fx) => {
  const room = hex("room-week"), A = hex("week-a"), B = hex("week-b");
  at("2026-11-24");
  await say(fx, "떡볶이 10000원", { user: A, room });
  await say(fx, "떡볶이 4000원", { user: B, room });
  const hid = roomHid(fx, A), a = userByKey(fx, A).id, b = userByKey(fx, B).id;
  for (const [date, amount, category, user] of [
    ["2026-11-25", 30000, "외식", a], ["2026-11-27", 52000, "장보기", b], ["2026-11-28", 8000, "교통", a],
    ["2026-12-01", 12000, "외식", a], ["2026-12-02", 64000, "장보기", b], ["2026-12-03", 4500, "카페/간식", b],
    ["2026-12-04", 45000, "외식", a], ["2026-12-05", 15000, "교통", a], ["2026-12-06", 3000, "카페/간식", b],
  ]) addTx(fx, { hid, user, date, amount, category, memo: "기록" });
  at("2026-12-07", "09:00");
  const saved = await say(fx, "떡볶이 11000원", { user: A, room });
  check(() => ok(saved.outputs.length === 2 && saved.outputs[1]?.textCard?.description === "📅 지난주(11/30~12/6) 143,500원 · 6건\n지지난주보다 39,500원 더 썼어요\n많이 쓴 분류: 장보기 64,000원 · 외식 57,000원 · 교통 15,000원"
    && JSON.stringify(saved.cards[1]) === JSON.stringify([WEEK_BUTTON]) && allButtons(saved).filter((x) => x === WEEK_BUTTON).length === 1,
    `④(b) 단톡방 월요일 01번 — 저장 답 다음 한 장, [지난주 요약] 은 한 번 (${saved.outputs.map((o) => Object.keys(o)[0]).join("+")})`), "④b room");
  check(() => ok(saved.outputs.every((o) => !o.textCard || (String(o.textCard.description || "").length <= 400 && (o.textCard.buttons || []).length <= 5)) && !saved.text.includes("@말해가계부 @말해가계부"),
    "④(b) 단톡방 카드 글 400자·단추 다섯 안, 봇 부르기 겹침 없음"), "④b room");
  const summary = await say(fx, "지난주 요약", { user: B, room });
  check(() => eq(summary.first, [
    "📊 지난주 요약 (11/30~12/6)", `가계부: ${ROOM_NAME}`, "", "지출: 143,500원 · 6건", "지지난주보다 39,500원 더 썼어요 (104,000원)", "",
    "많이 쓴 분류", "• 장보기: 64,000원", "• 외식: 57,000원", "• 교통: 15,000원", "• 그 밖 1개 분류: 7,500원", "",
    "지출자", "• 카카오사용자 1: 72,000원", "• 카카오사용자 2: 71,500원",
    "이름이 ‘카카오사용자 1’처럼 보이는 분은 ‘@말해가계부 내 이름 민지’ 로 이름을 정해 두면 알아보기 쉬워요.",
  ].join("\n"), "④(a) 단톡방 한 장(기본 이름 안내에 봇 부르기)"), "④a room");
  const other = await say(fx, "떡볶이 12000원", { user: B, room });
  check(() => ok(other.outputs.length === 1 && other.cards[0]?.includes(WEEK_BUTTON) && !other.text.includes("📅 지난주"), `④(b) 같은 날 02번(그 사람의 그날 첫 기록)에는 한 장이 없고 [지난주 요약] 단추는 예전처럼 저장 답에 (${other.cards.flat().join(",")})`), "④b seq");
}, { today: "2026-11-24" });
// 지난주 기록이 없으면 예전 짧은 답(지지난주 기록이 있어도) · 그날 한 장도 없다.
await scene(async (fx) => {
  addTx(fx, { date: "2026-11-24", amount: 30000, category: "외식", memo: "지지난주" });
  at("2026-12-07", "08:30");
  const saved = await say(fx, "떡볶이 10000원");
  check(() => ok(saved.outputs.length === 1 && saved.quick.includes(WEEK_BUTTON) && !saved.text.includes("📅 지난주"), `④(b) 지난주 지출 0건 → 한 장 없음·[지난주 요약] 바로가기 그대로 (${saved.quick.join(",")})`), "④b empty");
  const summary = await say(fx, "지난주 요약");
  check(() => ok(summary.first.startsWith(`📊 지난 주 요약\n가계부: ${HOME_NAME}\n\n아직 지난 주 기록이 없어요.`), `④(a) 지난주 기록이 없으면 예전 짧은 답 (${head(summary.first)})`), "④a empty");
}, { today: "2026-12-07" });
// 다른 기간·수입을 물은 꼴은 그대로(이 판 머리 없음).
await scene(async (fx) => {
  weekHistory(fx);
  for (const [ask, header] of [["이번 주 요약", "📊 이번 주 요약\n"], ["지난달 요약", "📊 11월 요약\n"], ["이번 달 요약", "📊 이번 달 요약"]]) {
    const reply = await say(fx, ask);
    check(() => ok(reply.first.startsWith(header) && !reply.text.includes("지지난주") && !reply.text.includes("많이 쓴 분류"), `④(a) ‘${ask}’ 는 예전 꼴 (${head(reply.first)})`), "④a others");
  }
  const income = await say(fx, "지난주 수입");
  check(() => ok(!income.first.startsWith("📊 지난주 요약 (") && !income.text.includes("지지난주"), `④(a) 수입을 물은 꼴은 예전 그대로 (${head(income.first)})`), "④a income focus");
}, { today: "2026-12-09" });
// 환불 연결 표 흉내: 환급 날짜(refund.transaction_date)의 gte·lt 와 offset·limit 을 지킨다(운영 질의와 같은 범위만 돌려준다).
const refundLinksHook = (links) => async ({ url, method }) => {
  if (method !== "GET" || url.pathname !== "/rest/v1/accountbook_refund_links") return null;
  const dates = url.searchParams.getAll("refund.transaction_date");
  const start = (dates.find((v) => v.startsWith("gte.")) || "gte.").slice(4), end = (dates.find((v) => v.startsWith("lt.")) || "lt.9999").slice(3);
  const offset = Number(url.searchParams.get("offset") || 0), limit = Number(url.searchParams.get("limit") || 1000);
  const rows = links.filter((link) => link.refund.transaction_date >= start && link.refund.transaction_date < end).slice(offset, offset + limit);
  return new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } });
};
const refundLink = (fx, id, refundDate, refundAmount, expenseId) => {
  const expense = fx.db.transactions.find((r) => r.id === expenseId);
  const refundId = addTx(fx, { date: refundDate, amount: refundAmount, category: "환급", type: "income", memo: "환급" });
  return { id, household_id: "house-home", expense_id: expenseId, refund_id: refundId, amount: refundAmount, created_at: `${refundDate}T02:00:00.000Z`,
    refund: { id: refundId, household_id: "house-home", user_id: "user-bin", type: "income", amount: refundAmount, category: "환급", transaction_date: refundDate },
    expense: { id: expense.id, household_id: "house-home", user_id: expense.user_id, type: "expense", amount: expense.amount, category: expense.category, memo: expense.memo, raw_text: expense.raw_text, transaction_date: expense.transaction_date } };
};
// Codex 처음 검토 P2-1: 환불 연결을 켜고 환불 표를 읽은 가계부는 환불을 예전처럼 지난주 첫날부터만 읽는다(지지난주 환불을 읽으려고 쪽을 더 넘기지 않는다 — 연결 표는 만든
// 차례라 날짜에서 멈출 수 없다). 그래서 지지난주 대비 줄은 빼고(일부 숫자로 견주지 않는다) 지난주 숫자는 예전 규칙 그대로(지난주 환급 5,000원 → 장보기).
// (환불 연결을 켰어도 환불 표가 없으면(404) 두 주 모두 차감이 없으므로 대비 줄을 쓴다 — 아래 Codex 재검토 R2-5 장면.)
await scene(async (fx) => {
  weekHistory(fx, { income: 0 });
  const groceries = fx.db.transactions.find((r) => r.transaction_date === "2026-11-30" && r.category === "장보기").id;
  const dinner = fx.db.transactions.find((r) => r.transaction_date === "2026-11-23" && r.category === "외식").id;
  const links = [refundLink(fx, "link-v163-1", "2026-12-02", 5000, groceries), refundLink(fx, "link-v163-2", "2026-11-24", 4000, dinner)];
  const restore = intercept(refundLinksHook(links));
  try {
    at("2026-12-07", "08:30");
    const saved = await say(fx, "떡볶이 10000원");
    check(() => ok(saved.outputs.length === 1 && saved.quick.includes(WEEK_BUTTON) && usageLine(saved.first) && readStart(feedbackRead(saved)) === "2026-12-01",
      `④(b) 환불 연결을 켜면 한 장 없음(그 달 한 줄은 그대로·읽기도 앞당기지 않음) (${usageLine(saved.first)} / ${readStart(feedbackRead(saved))})`), "④b refund");
    const summary = await say(fx, "지난주 요약");
    check(() => ok(/^지출: 138,500원 · 6건 \(환불 차감 5,000원 반영\)$/m.test(summary.first) && !summary.text.includes("지지난주") && summary.first.includes("\n• 장보기: 59,000원\n"),
      `④(a) 환불 연결을 켜면 지난주 143,500−5,000·장보기 64,000−5,000, 지지난주 대비 줄 없음 (${head(summary.first)})`), "④a refund");
    check(() => eq(summary.refundGets, 1, "④(a) 환불 연결을 켠 가계부의 환불 GET = 예전과 같은 한 번(지난주 첫날부터)"), "④a refund");
    const sum = categorySumMatches(summary.first);
    check(() => ok(sum.ok, `④(a) 환불 연결 — 분류 줄 합 = 지출 (${sum.detail})`), "④a sum");
  } finally { restore(); }
}, { today: "2026-12-07", env: { REFUND_LINKS_ENABLED: "1" } });
// Codex 재검토 R2-5(코드는 그대로 — 판정 ‘틀림’, 문서와 이 장면만): 환불 연결을 켰지만 환불 표가 없으면(404 PGRST205 — 연결 기능을 아직 쓰지 않는 운영) 읽기 결과는
// ‘쓸 수 없음’ 이고 두 주 모두 차감이 없다 — 대비 줄을 쓰고(두 주를 같은 규칙으로 셈) ‘환불 차감’ 은 어느 주에도 없다. 환불 GET 1·전체 DB 호출 = 앞 판 값(11).
await scene(async (fx) => {
  addTx(fx, { date: "2026-12-01", amount: 10000, category: "외식", memo: "지난주" });
  addTx(fx, { date: "2026-11-25", amount: 4000, category: "외식", memo: "지지난주" });
  const hook = async ({ url, method }) => method === "GET" && url.pathname === "/rest/v1/accountbook_refund_links"
    ? new Response(JSON.stringify({ code: "PGRST205", message: "Could not find the table 'public.accountbook_refund_links' in the schema cache" }), { status: 404, headers: { "content-type": "application/json" } }) : null;
  const summary = await say(fx, "지난주 요약", { hook });
  check(() => ok(summary.first.startsWith(`📊 지난주 요약 (11/30~12/6)\n가계부: ${HOME_NAME}\n\n지출: 10,000원 · 1건\n지지난주보다 6,000원 더 썼어요 (4,000원)\n`) && !summary.text.includes("환불 차감")
    && summary.refundGets === 1 && summary.calls === 11,
    `④(a) 환불 연결 켬 + 환불 표 없음(404) — 대비 줄 있음·차감 없음·환불 GET ${summary.refundGets}·전체 DB 호출 ${summary.calls} = 앞 판 11 (${head(summary.first)})`), "④a refund 404");
}, { today: "2026-12-09", env: { REFUND_LINKS_ENABLED: "1" } });
// Codex 처음 검토 P1-5: 지난주 ‘가’ 3,000·‘나’ 3,000, 지지난주 ‘나’ 지출을 지난주에 5,000원 환급 → 지출 1,000원. ‘나’ 는 그 주 3,000원까지만 빼지므로 나머지 2,000원을
// ‘분류에서 빼지 못한 환불 차감’ 줄로 적어 분류 줄 합(3,000 − 2,000)이 지출과 맞는다.
await scene(async (fx) => {
  const priorNa = addTx(fx, { date: "2026-11-25", amount: 8000, category: "나", memo: "지지난주 나" });
  addTx(fx, { date: "2026-12-01", amount: 3000, category: "가", memo: "가" });
  addTx(fx, { date: "2026-12-02", amount: 3000, category: "나", memo: "나" });
  const restore = intercept(refundLinksHook([refundLink(fx, "link-v163-p15", "2026-12-03", 5000, priorNa)]));
  try {
    const summary = await say(fx, "지난주 요약");
    const body = summary.first.split("\n\n상세 분석 보기")[0];
    check(() => eq(body, ["📊 지난주 요약 (11/30~12/6)", `가계부: ${HOME_NAME}`, "", "지출: 1,000원 · 2건 (환불 차감 5,000원 반영)", "", "많이 쓴 분류", "• 가: 3,000원", "• 분류에서 빼지 못한 환불 차감: -2,000원"].join("\n"),
      "④(a) 분류에서 빼지 못한 환불 차감 한 줄"), "④a unassigned");
    const sum = categorySumMatches(summary.first);
    check(() => ok(sum.ok, `④(a) 차감 줄을 넣은 분류 줄 합 = 지출 (${sum.detail})`), "④a sum");
  } finally { restore(); }
}, { today: "2026-12-09", env: { REFUND_LINKS_ENABLED: "1" } });
// 주 숫자 셈(두 곳이 함께 쓰는 함수): 차감은 0 아래로 내리지 않고, 같은 금액 분류는 이름 차례. 분류 금액 합 − unassigned = expense(Codex 처음 검토 P1-5).
{
  const sumRule = (week) => week.categories.reduce((total, [, value]) => total + value, 0) - week.unassigned === week.expense;
  const week = BUDGETS.kakaoWeekSpendV229163([
    { type: "expense", amount: 3000, category: "나" }, { type: "expense", amount: 3000, category: "가" }, { type: "income", amount: 9000, category: "급여" },
  ], [{ transaction_date: "2026-12-02", amount: 5000, category: "나" }]);
  check(() => eq(JSON.stringify([week.expense, week.count, week.records, week.categories, week.unassigned]), JSON.stringify([1000, 2, 3, [["가", 3000]], 2000]),
    "④ 주 숫자 — 차감은 합계·분류에서 빼되 0 아래로 내리지 않고(0원 분류는 뺌), 분류에서 빼지 못한 몫은 unassigned, 수입은 지출로 세지 않되 기록 수(records)에는 든다"), "④ unit");
  const absent = BUDGETS.kakaoWeekSpendV229163([{ type: "expense", amount: 3000, category: "나" }, { type: "expense", amount: 3000, category: "가" }], [{ transaction_date: "2026-12-02", amount: 5000, category: "다" }]);
  const over = BUDGETS.kakaoWeekSpendV229163([{ type: "expense", amount: 3000, category: "나" }], [{ transaction_date: "2026-12-02", amount: 5000, category: "나" }]);
  check(() => ok(sumRule(week) && sumRule(absent) && sumRule(over) && absent.unassigned === 5000 && absent.expense === 1000 && over.expense === 0 && over.unassigned === 0,
    `④ 분류 금액 합 − unassigned = 지출(그 주에 없는 분류의 차감 ${absent.unassigned}·지출보다 큰 차감 ${over.expense}/${over.unassigned})`), "④ unit");
  // 분류 안에서 일부만 빠진 차감(나 3,000원 − 1,000원)과 그 주에 없는 분류의 차감(다 1,500원)이 함께일 때: 뺀 몫은 실제로 빠진 1,000원만 센다.
  const mixed = BUDGETS.kakaoWeekSpendV229163([{ type: "expense", amount: 3000, category: "나" }, { type: "expense", amount: 3000, category: "가" }],
    [{ transaction_date: "2026-12-02", amount: 1000, category: "나" }, { transaction_date: "2026-12-03", amount: 1500, category: "다" }]);
  check(() => ok(sumRule(mixed) && JSON.stringify([mixed.expense, mixed.categories, mixed.unassigned]) === JSON.stringify([3500, [["가", 3000], ["나", 2000]], 1500]),
    `④ 일부만 빠진 차감 + 그 주에 없는 분류의 차감 (${JSON.stringify([mixed.expense, mixed.categories, mixed.unassigned])})`), "④ unit");
  const tie = BUDGETS.kakaoWeekSpendV229163([{ type: "expense", amount: 3000, category: "나" }, { type: "expense", amount: 3000, category: "가" }], []);
  check(() => eq(tie.categories.map(([name]) => name).join(","), "가,나", "④ 같은 금액 분류는 이름 차례(두 읽기의 정렬이 달라도 같은 차례)"), "④ unit");
  check(() => eq([
    BUDGETS.kakaoWeekCompareLineV229163({ expense: 5 }, { records: 0, count: 0, expense: 0 }),
    BUDGETS.kakaoWeekCompareLineV229163({ expense: 5 }, { records: 1, count: 1, expense: 5 }),
    BUDGETS.kakaoWeekCompareLineV229163({ expense: 10000 }, { records: 1, count: 0, expense: 0 }, { long: true }),
    BUDGETS.kakaoWeekRangeTextV229163("2026-12-28", "2027-01-04"),
    BUDGETS.kakaoShiftYmdV229163("2027-03-01", -14),
  ].join("|"), "|지지난주와 같아요|지지난주보다 10,000원 더 썼어요 (0원)|12/28~1/3|2027-02-15", "④ 대비 줄(기록 0건이면 없음·같음·수입만이면 0원과 견줌)·해를 넘는 날짜 범위·날짜 옮기기"), "④ unit");
}

// ── ④(b) 붙지 않는 때 ──────────────────────────────────────────────────────────────────────────────────────────────
for (const [label, today, hm, env, setup, utter] of [
  ["월요일이 아님(화)", "2026-12-08", "08:30", {}, null, "떡볶이 10000원"],
  ["재방문 장치 끔", "2026-12-07", "08:30", { KAKAO_RETURN_HINTS_DISABLED: "1" }, null, "떡볶이 10000원"],
  ["그날 02번(WIFI 가 먼저 01번)", "2026-12-07", "08:30", {}, async (fx) => { await say(fx, "떡볶이 5000원", { user: WIFI }); }, "떡볶이 10000원"],
  ["지난 날짜로 남긴 그날 01번(12월 4일 — 기록 없는 날)", "2026-12-07", "08:30", {}, null, "12월 4일 떡볶이 10000원"],
]) {
  await scene(async (fx) => {
    weekHistory(fx);
    at(today, hm);
    if (setup) await setup(fx);
    const saved = await say(fx, utter);
    // V22.9.179(답 줄이기): 끝의 ‘(2026-12-04)’ 대신 줄 머리에 ‘12월 4일 ’.
    if (label.startsWith("지난 날짜")) check(() => ok(saved.first.startsWith("12월 4일 01번 떡볶이 · 10,000원") && !saved.first.includes("2026-12-04"), `④(b) 준비: 12월 4일의 01번으로 저장 (${head(saved.first)})`), "④b none");
    check(() => ok(saved.outputs.length === 1 && !saved.text.includes("📅 지난주") && !saved.cards.flat().includes(WEEK_BUTTON), `④(b) ${label} → 한 장 없음 (${saved.outputs.length} / ${saved.quick.join(",")})`), "④b none");
    if (label.startsWith("그날 02번")) check(() => ok(saved.quick.includes(WEEK_BUTTON), "④(b) 그날 02번이어도 그 사람의 그날 첫 기록이면 [지난주 요약] 바로가기는 예전처럼"), "④b none");
  }, { today, env });
}
// 월초 1~5일과 겹치는 월요일(2027-02-01): [지난달 요약] 은 저장 답에 그대로, [지난주 요약] 은 카드로. 이번 달 한 줄은 2월 기록만.
await scene(async (fx) => {
  for (const [date, amount, category] of [["2027-01-18", 20000, "외식"], ["2027-01-26", 30000, "외식"], ["2027-01-31", 6000, "카페/간식"]]) addTx(fx, { date, amount, category, memo: "1월" });
  at("2027-02-01", "08:30");
  const saved = await say(fx, "떡볶이 10000원");
  check(() => ok(saved.outputs.length === 2 && saved.outputs[1]?.textCard?.description === "📅 지난주(1/25~1/31) 36,000원 · 2건\n지지난주보다 16,000원 더 썼어요\n많이 쓴 분류: 외식 30,000원 · 카페/간식 6,000원"
    && saved.quick.join(",") === "지난달 요약→지난달 요약", `④(b) 2월 1일(월) — 한 장 + 저장 답의 [지난달 요약] (${head(saved.outputs[1]?.textCard?.description)} / ${saved.quick.join(",")})`), "④b month start");
  check(() => eq(usageLine(saved.first), "📊 이번 달 외식 10,000원 · 1건", "④(b) 2월 1일 이번 달 한 줄은 2월 기록만(1월 외식을 넣지 않는다)"), "④b month start");
  check(() => eq(readStart(feedbackRead(saved)), "2027-01-18", "④(b) 2월 1일 읽기 시작 = 오늘−14일(1월 18일)"), "④b month start");
}, { today: "2027-02-01" });
// 단톡방 월초 월요일: 저장 답은 [지난달 요약] 단추를 단 카드, 다음 말풍선이 한 장(말풍선 둘·셋 안).
await scene(async (fx) => {
  const room = hex("room-feb"), A = hex("feb-a");
  at("2027-01-20");
  await say(fx, "떡볶이 20000원", { user: A, room });
  // V22.9.187: 방 표식의 만든 때는 실제 시계로 적힌다 — 이 장면의 날로 맞춘다(안 맞추면 2월에 돌릴 때 ‘이번 달에 만든 방의 첫 기록’ 으로 보여 첫 기록 답이 나간다).
  for (const row of fx.db.accountbook_settings) if (row.key.startsWith("kakao_group_first_")) row.value = JSON.stringify({ ...JSON.parse(row.value), created_at: "2027-01-20T03:00:00.000Z" });
  const hid = roomHid(fx, A), a = userByKey(fx, A).id;
  addTx(fx, { hid, user: a, date: "2027-01-26", amount: 30000, category: "외식", memo: "1월" });
  at("2027-02-01", "08:30");
  const saved = await say(fx, "떡볶이 10000원", { user: A, room });
  check(() => ok(saved.outputs.length === 2 && JSON.stringify(saved.cards[0]) === JSON.stringify(["지난달 요약→지난달 요약"]) && JSON.stringify(saved.cards[1]) === JSON.stringify([WEEK_BUTTON])
    && saved.outputs[1].textCard.description.startsWith("📅 지난주(1/25~1/31) 30,000원 · 1건\n지지난주보다 10,000원 더 썼어요"),
    `④(b) 단톡방 2월 1일(월) — 저장 카드 [지난달 요약] + 한 장 [지난주 요약] (${saved.cards.map((c) => c.join(",")).join(" | ")})`), "④b room month start");
}, { today: "2027-01-20" });
// 분류 단추가 붙는 기타지출 기록(월요일 01번): 분류 단추는 저장 답 바로가기에 차례 그대로, [지난주 요약] 은 카드로.
await scene(async (fx) => {
  weekHistory(fx);
  at("2026-12-07", "08:30");
  const saved = await say(fx, "모모네 13000원");
  check(() => ok(saved.outputs.length === 2 && saved.quick.length >= 1 && saved.quick.every((q) => / 분류 /.test(q)) && JSON.stringify(saved.cards[1]) === JSON.stringify([WEEK_BUTTON]),
    `④(b) 기타지출 01번 — 분류 단추는 저장 답에, [지난주 요약] 은 카드에 (${saved.quick.join(",")})`), "④b category");
}, { today: "2026-12-07" });

// ── ⑤ 1:1 분류 단추의 해·금액·기록 표식 ──────────────────────────────────────────────────────────────────────────────
const SHIFTED = (ymd) => `번호가 바뀌었어요. ‘${ymd} 기록 보기’ 에서 번호를 확인해 주세요.`;
const DAY = "2026년 12월 9일";
const catQuick = (reply) => reply.quick.filter((q) => / 분류 /.test(q));
const sendOf = (reply, label) => (catQuick(reply).find((q) => q.startsWith(`${label}→`)) || "").slice(label.length + 1);
const otherMark = (mark) => `${mark.slice(0, 5)}${mark[5] === "a" ? "b" : "a"}`; // 끝 글자 하나만 다른 표식(여섯 글자)
const memoRow = (fx, memo, hid = "house-home") => fx.db.transactions.find((r) => r.memo === memo && r.household_id === hid && !r.deleted_at);
const categoryOf = (fx, id) => fx.db.transactions.find((r) => String(r.id) === String(id))?.category;
await scene(async (fx) => {
  const saved = await say(fx, "모모네 13000원");
  const row = memoRow(fx, "모모네");
  const mark = buttonMark(row.id);
  const buttons = catQuick(saved);
  check(() => ok(/^[0-9a-z]{6}$/.test(mark) && saved.first.startsWith("01번 모모네 · 13,000원 · 기타지출") /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && buttons.length === 3
    && buttons.every((q) => { const [label, text] = q.split("→"); return text === `${DAY} 수정 01번 모모네 13000원 분류 ${label} #${mark}` && text.length <= 80; }),
    `⑤ 1:1 단추 글 = 해 + 금액(쉼표 없는 숫자 + 원) + 그 기록의 표식(바로답 글 80자 안) (${buttons.join(",")})`), "⑤ button");
  // 금액이 다르면(표식은 맞음)·표식이 다르면(금액은 맞음) → ‘번호가 바뀌었어요’, 쓰기 0(기록마다 대조·키워드 그대로).
  for (const [label, text] of [["금액이 다름", `${DAY} 수정 01번 모모네 14000원 분류 외식 #${mark}`], ["표식이 다름", `${DAY} 수정 01번 모모네 13000원 분류 외식 #${otherMark(mark)}`]]) {
    const sent = await press(fx, text);
    check(() => ok(sent.reply.first === `01번 모모네 · 13,000원 · 기타지출\n${SHIFTED(DAY)}` /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && sent.reply.body?.template?.outputs?.length === 1 && sent.untouched && sent.editSame,
      `⑤ ${label} → 고치지 않는다 (${head(sent.reply.first)} · ${sent.counts})`), "⑤ amount");
  }
  // 표식이 없는 금액 꼴 → 안전한 답(Codex 처음 검토 P1-4 — 새 꼴은 단추가 내는 꼴만 받는다), 쓰기 0.
  const noMark = await press(fx, `${DAY} 수정 01번 모모네 14000원 분류 외식`);
  check(() => ok(noMark.reply.first === buttonLikeText(DAY) && noMark.untouched && noMark.editSame, `⑤ 표식 없는 금액 꼴 → 안전한 답·쓰기 0 (${head(noMark.reply.first)} · ${noMark.counts})`), "⑤ mark");
  // 맞는 단추 → 그 기록 하나만 고친다.
  const pressed = await press(fx, sendOf(saved, "외식"));
  check(() => ok(pressed.reply.first.startsWith("✅ 01번 분류를 '외식'으로 변경했어요.") && categoryOf(fx, row.id) === "외식" && pressed.changed.length === 1 && pressed.changed[0] === String(row.id)
    && pressed.reply.txWrites >= 1 && pressed.reply.keywordWrites >= 1 && !pressed.untouched,
    `⑤ 금액·표식이 같은 단추는 그 기록만 고친다(쓰기를 세는 도우미가 실제 쓰기를 본다 — 기록 쓰기 ${pressed.reply.txWrites}·키워드 쓰기 ${pressed.reply.keywordWrites}) (${head(pressed.reply.first)} · 바뀐 기록 ${pressed.changed.join(",")})`), "⑤ match");
}, { today: "2026-12-09" });
// 금액 없는 옛 꼴(V22.9.162 답에 남은 단추)도 그대로 받는다 — 칸 이름으로 읽히는 낱말(‘메모장’)의 옛 단추도 분류만 바꾼다(메모 그대로 — 앞 판이 낸 단추가 채팅에 남아 있다).
await scene(async (fx) => {
  await say(fx, "모모네 13000원");
  const old = await press(fx, "12월 9일 수정 01번 모모네 분류 외식");
  check(() => ok(old.reply.first.startsWith("✅ 01번 분류를 '외식'으로 변경했어요.") && memoRow(fx, "모모네")?.category === "외식" && old.changed.length === 1, `⑤ 금액 없는 옛 꼴도 받는다 (${head(old.reply.first)})`), "⑤ old form");
  await say(fx, "메모장 7000원");
  const oldField = await press(fx, "12월 9일 수정 02번 메모장 분류 외식");
  check(() => ok(oldField.reply.first.startsWith("✅ 02번 분류를 '외식'으로 변경했어요.") && memoRow(fx, "메모장")?.category === "외식" && oldField.changed.length === 1,
    `⑤ 앞 판의 ‘메모장’ 옛 단추 → 분류만 바뀐다(메모 ‘메모장’ 그대로) (${head(oldField.reply.first)})`), "⑤ old form field word");
}, { today: "2026-12-09" });
// F-1: 메모가 같은 두 기록(금액 다름)에서 앞 기록을 지운 뒤 옛 01번 단추 → 당겨진 01번을 고치지 않는다. 그날 목록 명령(해 포함)은 그대로 열린다.
// V22.9.163: 1:1 단추 낱말은 칸 이름으로 읽히지 않는 ‘코코’(‘모모’ 는 ‘메모’ 와 한 글자 차이라 1:1 단추를 내지 않는다).
await scene(async (fx) => {
  const first = await say(fx, "코코 6000원");
  const firstId = memoRow(fx, "코코").id;
  const button = sendOf(first, "외식");
  await say(fx, "코코 6500원");
  await say(fx, "삭제 01번");
  const pressed = await press(fx, button);
  check(() => ok(button === `${DAY} 수정 01번 코코 6000원 분류 외식 #${buttonMark(firstId)}` && pressed.reply.first === `01번 코코 · 6,500원 · 기타지출\n${SHIFTED(DAY)}` /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && pressed.untouched && pressed.editSame,
    `⑤ F-1 장면 — 지운 기록의 옛 단추는 당겨진 기록을 고치지 않는다 (${head(pressed.reply.first)} · 바뀐 기록 ${pressed.changed.length})`), "⑤ F-1");
  const list = await say(fx, `${DAY} 기록 보기`);
  // V22.9.179(답 줄이기): 그날 목록 제목이 ‘🧾 12월 9일 기록’ 꼴이고 기록 줄이 새 꼴이다.
  check(() => ok(list.first.startsWith("🧾 12월 9일 기록") && !list.first.includes("2026-12-09") && list.first.includes("01번 코코 · 6,500원"), `⑤ 안내의 ‘${DAY} 기록 보기’ 가 그날 목록을 연다 (${head(list.first)})`), "⑤ F-1");
}, { today: "2026-12-09" });
// Codex 처음 검토 P1-2(검사 P2-3): 같은 메모·같은 금액의 다른 기록이 그 번호로 당겨진 때 — 01번 김밥, 02번 코코 13,000원(카카오 — 단추를 받음), 03번 코코 13,000원(웹).
// 01번을 지우면 웹 기록이 02번이 된다. 옛 02번 단추는 표식이 달라 고치지 않는다(두 기록 모두 id 별로 그대로).
await scene(async (fx) => {
  await say(fx, "김밥 3000원");
  const second = await say(fx, "코코 13000원");
  const kakaoId = memoRow(fx, "코코").id;
  const button = sendOf(second, "외식");
  const webId = addTx(fx, { date: "2026-12-09", amount: 13000, category: "기타지출", memo: "코코", createdAt: new Date(Date.now() + 60_000).toISOString() });
  await say(fx, "삭제 01번");
  const pressed = await press(fx, button);
  check(() => ok(button === `${DAY} 수정 02번 코코 13000원 분류 외식 #${buttonMark(kakaoId)}` && pressed.reply.first === `02번 코코 · 13,000원 · 기타지출\n${SHIFTED(DAY)}` /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && pressed.untouched && pressed.editSame,
    `⑤ 같은 메모·같은 금액의 다른 기록이 당겨진 번호 → 고치지 않는다 (${head(pressed.reply.first)} · 바뀐 기록 ${pressed.changed.join(",")})`), "⑤ same memo amount");
  check(() => ok(categoryOf(fx, kakaoId) === "기타지출" && categoryOf(fx, webId) === "기타지출", `⑤ 단추를 받은 기록·당겨진 기록 모두 그대로 (${categoryOf(fx, kakaoId)} / ${categoryOf(fx, webId)})`), "⑤ same memo amount");
}, { today: "2026-12-09" });
// Codex 처음 검토 P1-2(검사 P2-3): 단추를 받은 뒤 1:1 가계부를 바꾸고 그 가계부에 같은 날짜·번호·메모·금액의 기타지출이 있을 때 — 표식이 달라 고치지 않는다.
await scene(async (fx) => {
  const saved = await say(fx, "코코 13000원");
  const homeId = memoRow(fx, "코코").id;
  const button = sendOf(saved, "외식");
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-trip");
  const there = await say(fx, "코코 13000원");
  const tripId = memoRow(fx, "코코", "house-trip")?.id;
  check(() => ok(tripId && there.first.startsWith("01번 코코 · 13,000원 · 기타지출") /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */, `⑤ 준비: 바꾼 가계부에 같은 01번 기록 (${head(there.first)})`), "⑤ switch");
  const pressed = await press(fx, button);
  check(() => ok(pressed.reply.first === `01번 코코 · 13,000원 · 기타지출\n${SHIFTED(DAY)}` /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && pressed.untouched && pressed.editSame,
    `⑤ 가계부를 바꾼 뒤 옛 단추 → 고치지 않는다 (${head(pressed.reply.first)} · 바뀐 기록 ${pressed.changed.join(",")})`), "⑤ switch");
  check(() => ok(categoryOf(fx, homeId) === "기타지출" && categoryOf(fx, tripId) === "기타지출" && !fx.db.accountbook_settings.some((r) => /^category_keywords:house-(?:home|trip)$/.test(String(r.key))),
    "⑤ 두 가계부의 기록·키워드 모두 그대로"), "⑤ switch");
}, { today: "2026-12-09" });
// Codex 처음 검토 P1-1·P1-3(검사 P2-1): 칸 이름으로 읽히는 낱말(같거나 그것으로 시작하거나 한 글자 차이 — 앞 판 고치기 길이 그 낱말을 칸 이름으로 읽어 메모를 바꾼다)에는
// 1:1 단추가 없고, 그 낱말의 단추 꼴 글(범위 밖·쉼표 금액, 표식 있는 새 꼴 등)은 앱 요청 단위로 쓰기 0.
await scene(async (fx) => {
  const saved = await say(fx, "메모장 13000원");
  const row = memoRow(fx, "메모장");
  check(() => ok(saved.first.startsWith("01번 메모장 · 13,000원 · 기타지출") /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && !catQuick(saved).length, `⑤ ‘메모장’ 에는 1:1 분류 단추가 없다 (${saved.quick.join(",")})`), "⑤ field word");
  // Codex 재검토 R2-2(검사 T2-1): 금액과 ‘원’ 사이를 띄운 말·한글 단위 금액도 안전한 답 — 앞 판·고치기 전에는 예전 내용 고치기 RPC 로 메모를 덮어썼다(기록 표 쓰기 0 이라
  // 예전 셈이 놓쳤다 — 이제 거래 RPC 도 센다).
  for (const [text, prefix] of [
    [`${DAY} 수정 01번 메모장 99999999999원 분류 외식`, DAY],
    [`${DAY} 수정 01번 메모장 13000원 분류 외식 #${buttonMark(row.id)}`, DAY],
    [`${DAY} 수정 01번 메모장 13000원 분류 외식`, DAY],
    [`${DAY} 수정 01번 메모장 13,000원 분류 외식`, DAY],
    [`${DAY} 수정 01번 메모장 99999999999 원 분류 외식 #abcd`, DAY],
    [`${DAY} 수정 01번 메모장 13000 원 분류 외식 #${buttonMark(row.id)}`, DAY],
    [`${DAY} 수정 01번 메모장 1만 3천원 분류 외식`, DAY],
    [`${DAY} 수정 01번 메모장 1만 3천 원 분류 외식`, DAY],
    [`${DAY} 수정 01번 메모장 13,000 원 분류 외식`, DAY],
    ["01번 메모장 13000 원 분류 외식", ""],
    ["수정 01번 메모장 1만 3천원 분류 외식", ""],
  ]) {
    const sent = await press(fx, text);
    check(() => ok(sent.reply.first === buttonLikeText(prefix) && sent.untouched && sent.editSame, `⑤ ‘${text}’ → 안전한 답·쓰기 0 (${head(sent.reply.first)} · ${sent.counts})`), "⑤ field word");
  }
  check(() => ok(memoRow(fx, "메모장")?.category === "기타지출" && memoRow(fx, "메모장")?.id === row.id, "⑤ ‘메모장’ 기록의 메모·분류 그대로"), "⑤ field word");
  for (const word of ["모모", "분류함", "내용증명", "엄마", "누나", "금액권"]) {
    const other = await say(fx, `${word} 5000원`);
    check(() => ok(other.first.includes(`번 ${word} · 5,000원 · 기타지출`) /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && !catQuick(other).length, `⑤ ‘${word}’(칸 이름과 같거나 비슷한 낱말)에도 1:1 단추가 없다 (${head(other.first)} / ${other.quick.join(",")})`), "⑤ field word");
  }
}, { today: "2026-12-09" });
// Codex 처음 검토 P1-4: 금액이 든 꼴은 단추가 내는 꼴(해·날짜·‘수정’·두 자리 번호·표식)만 받는다. 나머지 단추 꼴은 안전한 답(쓰기 0). 정확한 칸 이름 낱말(‘금액’)의
// 꼴은 단추가 내지 않는 꼴이라 예전 고치기 길 그대로다.
await scene(async (fx) => {
  await say(fx, "모모네 13000원");
  const mark = buttonMark(memoRow(fx, "모모네").id);
  const cases = [
    ["01번 모모네 13000원 분류 외식", ""],
    ["수정 01번 모모네 13000원 분류 외식", ""],
    [`12월 9일 수정 01번 모모네 13000원 분류 외식 #${mark}`, "12월 9일"],
    [`${DAY} 수정 1번 모모네 13000원 분류 외식 #${mark}`, DAY],
  ];
  // Codex 재검토 T2-2: 대문자 표식은 고정 글(‘#AB12CD’)로 늘 본다 — 예전에는 그 기록 표식에 영문자가 있을 때만 장면을 더해 검사 수가 픽스처 id 에 따라 달랐다.
  cases.push([`${DAY} 수정 01번 모모네 13000원 분류 외식 #AB12CD`, DAY]);
  // 고치기 전 꼴(네 글자 표식)의 단추 글도 받지 않는다(Codex 재검토 R2-1 — 받는 꼴은 여섯 글자만).
  cases.push([`${DAY} 수정 01번 모모네 13000원 분류 외식 #${mark.slice(-4)}`, DAY]);
  for (const [text, prefix] of cases) {
    const sent = await press(fx, text);
    check(() => ok(sent.reply.first === buttonLikeText(prefix) && sent.untouched && sent.editSame, `⑤ ‘${text}’ → 안전한 답·쓰기 0 (${head(sent.reply.first)} · ${sent.counts})`), "⑤ strict");
  }
  check(() => eq(memoRow(fx, "모모네")?.category, "기타지출", "⑤ 받지 않는 꼴 뒤에도 기록 그대로"), "⑤ strict");
  const field = await say(fx, "수정 01번 금액 13000원 분류 외식");
  check(() => ok(!field.first.startsWith(BUTTON_LIKE), `⑤ 정확한 칸 이름(‘금액’) 꼴은 예전 고치기 길 (${head(field.first)})`), "⑤ strict");
}, { today: "2026-12-09" });
// Codex 재검토 R2-3: 이 판이 낸 단추 글의 끝 ‘ #표식’ 을 바꾼 말(‘#’ 지움·‘!!’·끝에 ‘!’·띄어쓰기)은 다듬은 글이 단추와 같아도 받지 않는다 — 다듬기 전 원문이 단추 글
// 그대로일 때만 받는다(안전한 답·쓰기 0·수정 창 그대로). 그대로 보낸 단추는 고친다(대조).
await scene(async (fx) => {
  const saved = await say(fx, "모모네 13000원");
  const row = memoRow(fx, "모모네");
  const button = sendOf(saved, "외식");
  check(() => eq(button, `${DAY} 수정 01번 모모네 13000원 분류 외식 #${buttonMark(row.id)}`, "⑤ 준비: 이 판의 단추 글"), "⑤ original");
  for (const [label, change] of [
    ["‘#’ 지움", (t) => t.replace(/ #([0-9a-z]{6})$/, " $1")], ["‘#’ → ‘!!’", (t) => t.replace(/ #([0-9a-z]{6})$/, " !!$1")], ["끝에 ‘!’", (t) => `${t}!`],
    ["‘#’ 앞 띄어쓰기 둘", (t) => t.replace(/ #/, "  #")], ["‘#’ 뒤 띄어쓰기", (t) => t.replace(/ #/, " # ")], ["‘#’ 둘", (t) => t.replace(/ #/, " ##")],
  ]) {
    const sent = await press(fx, change(button));
    check(() => ok(sent.reply.first === buttonLikeText(DAY) && sent.untouched && sent.editSame, `⑤ 단추 글의 ${label}(‘${change(button)}’) → 안전한 답·쓰기 0 (${head(sent.reply.first)} · ${sent.counts})`), "⑤ original");
  }
  const pressed = await press(fx, button);
  check(() => ok(pressed.reply.first.startsWith("✅ 01번 분류를 '외식'으로 변경했어요.") && categoryOf(fx, row.id) === "외식" && pressed.changed.length === 1, `⑤ 단추 글 그대로는 고친다 (${head(pressed.reply.first)} · ${pressed.counts})`), "⑤ original");
}, { today: "2026-12-09" });
// Codex 재검토 R2-1: 표식 여섯 글자. (가) Codex 가 찾은 두 uuid 는 네 글자 표식이 같고 여섯 글자는 다르다 — house-home 의 A 단추를 가계부를 house-trip(같은 날짜·번호·
// 낱말·금액의 B)으로 바꾼 뒤 누르면 고치지 않는다. (나) 여섯 글자 표식이 같은 두 uuid 를 일부러 쓰면 날짜·번호·낱말·금액 확인이 그대로 막는다 — 넷이 모두 같을 때만
// 고친다(남는 위험 — 서로 다른 두 기록의 여섯 글자 표식이 같을 확률은 약 1/21.6억이고, 그 위에 같은 날짜·번호·낱말·금액이어야 한다. IMPLEMENTATION 10절).
const CODEX_PAIR = ["00000000-0000-4000-8000-00000000001d", "00000000-0000-4000-8000-000000000928"];
const SIX_PAIR = ["00000000-0000-4000-8000-0000000039ff", "00000000-0000-4000-8000-000000048880"];
const addKakaoRow = (fx, { id, hid = "house-home", date = "2026-12-09", amount = 13000, memo = "코코" }) => {
  fx.db.transactions.push({ id, household_id: hid, user_id: "user-bin", transaction_date: date, type: "expense", amount, category: "기타지출", memo, payment_method: "", source: "kakao_skill", source_user_key: BIN, raw_text: memo, created_at: `${date}T01:00:00.000Z` });
};
check(() => ok(buttonMark4(CODEX_PAIR[0]) === buttonMark4(CODEX_PAIR[1]) && buttonMark(CODEX_PAIR[0]) !== buttonMark(CODEX_PAIR[1]) && buttonMark(SIX_PAIR[0]) === buttonMark(SIX_PAIR[1]),
  `⑤ 준비: 네 글자 표식이 같은 두 uuid(${buttonMark4(CODEX_PAIR[0])} → 여섯 글자 ${buttonMark(CODEX_PAIR[0])}/${buttonMark(CODEX_PAIR[1])})·여섯 글자가 같은 두 uuid(${buttonMark(SIX_PAIR[0])}/${buttonMark(SIX_PAIR[1])})`), "⑤ collision");
await scene(async (fx) => {
  const [A, B] = CODEX_PAIR;
  addKakaoRow(fx, { id: A });
  addKakaoRow(fx, { id: B, hid: "house-trip" });
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-trip");
  const sent = await press(fx, `${DAY} 수정 01번 코코 13000원 분류 외식 #${buttonMark(A)}`);
  check(() => ok(sent.reply.first === `01번 코코 · 13,000원 · 기타지출\n${SHIFTED(DAY)}` /* V22.9.179(답 줄이기): 기록 줄 새 꼴 */ && sent.untouched && sent.editSame && categoryOf(fx, B) === "기타지출",
    `⑤ 네 글자 표식이 같던 두 기록 — 여섯 글자로 갈려 고치지 않는다 (${head(sent.reply.first)} · ${sent.counts})`), "⑤ collision");
}, { today: "2026-12-09" });
for (const [label, other, writes] of [
  ["금액이 다름", { amount: 14000 }, false], ["낱말이 다름", { memo: "코코아" }, false], ["날짜가 다름", { date: "2026-12-08" }, false],
  ["날짜·번호·낱말·금액이 모두 같음(남는 위험)", {}, true],
]) {
  await scene(async (fx) => {
    const [X, Y] = SIX_PAIR;
    addKakaoRow(fx, { id: X });
    addKakaoRow(fx, { id: Y, hid: "house-trip", ...other });
    putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-trip");
    const sent = await press(fx, `${DAY} 수정 01번 코코 13000원 분류 외식 #${buttonMark(X)}`);
    check(() => ok(categoryOf(fx, X) === "기타지출" && (writes
      ? sent.reply.first.startsWith("✅ 01번 분류를 '외식'으로 변경했어요.") && categoryOf(fx, Y) === "외식" && sent.changed.length === 1 && sent.changed[0] === Y
      : sent.untouched && sent.editSame && categoryOf(fx, Y) === "기타지출" && !sent.reply.first.startsWith("✅")),
      `⑤ 여섯 글자 표식이 같은 두 기록 — ${label} → ${writes ? "그 기록을 고친다(표식만으로는 가릴 수 없는 남는 위험)" : "고치지 않는다"} (${head(sent.reply.first)} · ${sent.counts})`), "⑤ collision");
  }, { today: "2026-12-09" });
}
// Codex 재검토 R2-4: ‘분류’ 는 한 낱말일 때만 단추를 닮은 말로 본다 — ‘분류표’·‘분류함’ 이 든 손편집은 앞 판(576eafd3)과 같은 답·같은 결과(예전 내용 고치기 길).
for (const [text, particle] of [["수정 01번 메모장 13000원 분류표 구입", "으로"], ["수정 01번 메모장 13000원 분류함 구매", "로"]]) {
  await scene(async (fx) => {
    await say(fx, "메모장 13000원");
    const memo = text.replace("수정 01번 메모장 ", "");
    const sent = await press(fx, text);
    check(() => ok(sent.reply.first.startsWith(`✅ 01번 내용을 '${memo}'${particle} 변경했어요.\n기록: ${memo} · 13,000원 · 12월 9일`) /* V22.9.179(답 줄이기): ‘기록:’ 줄이 ‘메모 · 금액 · 12월 9일’ 꼴 */ && fx.db.transactions.some((r) => r.memo === memo && r.category === "기타지출"),
      `⑤ ‘${text}’ → 앞 판과 같은 내용 고치기 (${head(sent.reply.first)})`), "⑤ boundary");
  }, { today: "2026-12-09" });
}
// Codex 재검토 R2-6: 번호가 1~99 밖이면 다시 하는 법에 번호를 넣지 않는다(‘수정 (번호)번 분류 외식’ — 예전에는 ‘01번’ 을 넣어 다른 기록을 가리켰다). 그 글을 그대로
// 보내도 아무것도 바뀌지 않는다. 00번은 그 앞에서 ‘01번부터’ 거절로 끝난다(안내 줄에 번호 없음).
await scene(async (fx) => {
  await say(fx, "메모장 13000원");
  const hundred = await press(fx, `${DAY} 수정 100번 메모장 99999999999원 분류 외식`);
  check(() => ok(hundred.reply.first === buttonLikeText(DAY, "(번호)", "외식") && hundred.untouched && hundred.editSame, `⑤ 100번 → 안내에 번호 대신 ‘(번호)’ (${head(hundred.reply.first)} · ${hundred.counts})`), "⑤ seq range");
  const guide = await press(fx, `${DAY} 수정 (번호)번 분류 외식`);
  check(() => ok(guide.untouched && guide.editSame && !guide.reply.first.startsWith("✅"), `⑤ 안내 글 ‘${DAY} 수정 (번호)번 분류 외식’ 을 그대로 보내도 아무것도 바뀌지 않는다 (${head(guide.reply.first)} · ${guide.counts})`), "⑤ seq range");
  const zero = await press(fx, `${DAY} 수정 00번 메모장 99999999999원 분류 외식`);
  check(() => ok(zero.reply.first.startsWith("번호는 01번부터예요. 아무것도 바꾸지 않았어요.") && !/수정 \d+번/.test(zero.reply.first) && zero.untouched && zero.editSame, `⑤ 00번 → ‘01번부터’ 거절 (${head(zero.reply.first)})`), "⑤ seq range");
  check(() => ok(memoRow(fx, "메모장")?.category === "기타지출", "⑤ 번호 범위 장면 뒤에도 기록 그대로"), "⑤ seq range");
}, { today: "2026-12-09" });
// Codex 처음 검토 P1-3: 수정 창이 열려 있어도(번호를 고르는 단계·내용을 받는 단계) 단추를 닮은 말은 창의 값이 아니다 — 안전한 답, 쓰기 0(창은 그대로 남는다).
await scene(async (fx) => {
  await say(fx, "메모장 13000원");
  const row = memoRow(fx, "메모장");
  for (const [opener, text, prefix] of [
    ["수정 01번", `${DAY} 수정 01번 메모장 99999999999원 분류 외식`, DAY],
    ["수정 01번 메모", `${DAY} 수정 01번 메모장 13,000원 분류 외식`, DAY],
    ["수정 01번 메모", "01번 모모네 13000원 분류 외식", ""],
    // Codex 재검토 R2-2: 해·‘수정’ 이 든 말은 창이 받지 않는 고치기 명령이라 고치는 곳(wide)에서 안전한 답 — 띄어 쓴 금액·한글 단위 금액도(앞 판은 메모를 덮어썼다).
    ["수정 01번", `${DAY} 수정 01번 메모장 1만 3천원 분류 외식`, DAY],
    ["수정 01번 메모", `${DAY} 수정 01번 메모장 99999999999 원 분류 외식 #abcd`, DAY],
  ]) {
    const opened = await say(fx, opener);
    const sent = await press(fx, text);
    check(() => ok(/무엇을 바꿀까요|무엇으로 바꿀까요/.test(opened.first) && sent.reply.first === buttonLikeText(prefix) && sent.untouched && sent.editSame,
      `⑤ 열린 수정 창(‘${opener}’) + ‘${text}’ → 창의 값으로 받지 않는다(창 그대로) (${head(sent.reply.first)} · ${sent.counts})`), "⑤ open session");
    await say(fx, "취소");
  }
  // Codex 재검토 R2-2·R2-4(처음 검토 추가-8): 열린 수정 창 비켜 가기는 예전 좁은 꼴 그대로다 — 해·‘수정’ 없는 띄어 쓴 금액·한글 단위 금액·‘분류표’ 같은 말은 앞 판처럼
  // 창이 받는다(아래 답은 앞 판 576eafd3 의 답 그대로 — review-artifacts 의 open4-compare). 쓰기 0.
  const KEEP_FIELD = "⚠️ 지금은 01번 기록을 고치고 있어요. 번호 없이 바꿀 칸과 값을 보내 주세요. 예: 금액 13000\n다른 기록을 고치려면 먼저 ‘취소’를 보내 주세요.";
  const KEEP_VALUE = "⚠️ 지금은 01번 기록을 고치고 있어요. 번호 없이 바꿀 값만 보내 주세요.\n다른 기록을 고치려면 먼저 ‘취소’를 보내 주세요.";
  for (const [opener, text, expected] of [
    ["수정 01번", "01번 메모장 13000 원 분류 외식", KEEP_FIELD],
    ["수정 01번", "1번 메모장 1만 3천원 분류 외식", KEEP_FIELD],
    ["수정 01번 메모", "01번 메모장 13000 원 분류 외식", KEEP_VALUE],
    ["수정 01번 메모", "01번 메모장 13000원 분류함 구매", KEEP_VALUE],
    // V22.9.185 N5: ‘수정’ 과 번호를 적은 한 줄은 열린 창의 값이 아니라 그 기록을 고치는 말이라 창이 없을 때와 같은 답이다(앞 판은 창이 막았다 — 고쳐지는 꼴은 validate-v229185-plain-talk 가 본다).
    ["수정 01번 금액", "수정 01번 메모장 13000 원 분류 외식", buttonLikeText()],
  ]) {
    await say(fx, opener);
    const sent = await press(fx, text);
    check(() => ok(sent.reply.first === expected && sent.untouched,
      `⑤ 열린 수정 창(‘${opener}’) + 좁은 꼴이 아닌 ‘${text}’ → 앞 판처럼 창이 받는다 (${head(sent.reply.first)} · ${sent.counts})`), "⑤ open session narrow");
    await say(fx, "취소");
  }
  // 고치다 더 찾은 것: ‘수정’ 없이 한 자리 번호로 시작하는 말은 기록으로 읽힌다(고치기 길이 받지 않아 안전한 답이 없다). 이런 말까지 창을 비켜 가면
  // 묻지 않고 새 기록으로 저장됐다 — 앞 판처럼 창이 받아 ‘새로 기록할까요?’ 를 묻거나(번호 고르기 단계) 번호를 빼라고 답한다(값 받기 단계). 쓰기 0.
  for (const [opener, text, lead] of [
    ["수정 01번", "2번 모모네 13000원 분류 외식", "‘2번 모모네 13000원 분류 외식’을 새로 기록할까요?\n아무것도 바꾸거나 저장하지 않았어요."],
    ["수정 01번 메모", "2번 모모네 13000원 분류 외식", "⚠️ 지금은 01번 기록을 고치고 있어요. 번호 없이 바꿀 값만 보내 주세요."],
  ]) {
    await say(fx, opener);
    const sent = await press(fx, text);
    check(() => ok(sent.reply.first.startsWith(lead) && sent.untouched,
      `⑤ 열린 수정 창(‘${opener}’) + 기록으로 읽히는 ‘${text}’ → 앞 판처럼 창이 받고 쓰지 않는다 (${head(sent.reply.first)} · 바뀐 기록 ${sent.changed.length})`), "⑤ open session");
    await say(fx, "취소");
  }
  check(() => ok(memoRow(fx, "메모장")?.id === row.id && memoRow(fx, "메모장")?.category === "기타지출", "⑤ 열린 창 장면 뒤에도 ‘메모장’ 기록 그대로"), "⑤ open session");
}, { today: "2026-12-09" });
// 단톡방 단추는 그대로(보이는 글 14자 안 — 금액·표식 없음).
await scene(async (fx) => {
  const room = hex("room-cat");
  await say(fx, "단톡방 연결 HOME2265", { room });
  const saved = await say(fx, "모모네 13000원", { room });
  // 이 판 또는 뒤 판: 방 저장 답의 분류 단추는 한 번에 바꾸는 단추(‘01번 모모네 분류 외식’) 대신 첫 걸음 하나(‘01번 모모네 분류’ — 누르면 그 기록의
  // 분류 이름 단추가 뜬다, validate-v229165-kakao-fixes). 이름 = 보내는 글, 14자 안, 금액·표식 없음은 그대로다.
  const buttons = saved.cards.flat().filter((b) => / 분류(?: |→)/.test(b));
  check(() => ok(buttons.length === 1 && buttons.every((b) => { const [label, text] = b.split("→"); return label === text && /^01번 모모네 분류$/.test(text) && text.length <= 14; }), `⑤ 단톡방 단추 글은 그대로(이름 = 보내는 글, 14자 안, 금액·표식 없음 — 첫 걸음 하나) (${buttons.join(",")})`), "⑤ room");
}, { today: "2026-12-09" });
// 받는 꼴: 단추 꼴 하나만 정확히(쉼표·0 시작·단위 말·띄어 쓴 원·열한 자리 금액은 받지 않는다 — 금액 읽기를 넓히지 않음).
await withClock("2026-12-09", async () => {
  const parse = (text, original) => { const p = EDIT.parseKakaoGuardedCategoryEditV229162(text, original === undefined ? {} : { original }); return p ? `${p.seq}|${p.word}|${p.amount}|${p.category}|${p.date}|${p.mark}` : "null"; };
  for (const [text, expected] of [
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #ab12cd", "1|포케|12000|외식|2026-12-07|ab12cd"],
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 카페/간식 #0z9a8b", "1|포케|12000|카페/간식|2026-12-07|0z9a8b"],
    ["12월 7일 수정 01번 포케 분류 외식", "1|포케|null|외식|2026-12-07|"],
    ["수정 01번 포케 분류 외식", "1|포케|null|외식|2026-12-09|"],
    // 새 꼴은 단추가 내는 꼴만(Codex 처음 검토 P1-4): 표식·해·‘수정’·두 자리 번호가 모두 있어야 한다.
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식", "null"],
    ["12월 7일 수정 01번 포케 12000원 분류 외식 #ab12cd", "null"],
    ["2026년 12월 7일 01번 포케 12000원 분류 외식 #ab12cd", "null"],
    ["2026년 12월 7일 수정 1번 포케 12000원 분류 외식 #ab12cd", "null"],
    ["수정 01번 포케 12000원 분류 외식 #ab12cd", "null"],
    ["01번 포케 12000원 분류 외식", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #AB12CD", "null"],
    // Codex 재검토 R2-1: 표식은 여섯 글자만(네·다섯·일곱 글자는 받지 않는다).
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #ab12", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #ab12c", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #ab12cd3", "null"],
    // Codex 재검토 R2-3: 끝 ‘ #표식’ 은 다듬기 전 원문에서 본다 — ‘#’ 이 없거나(‘ ab12cd’) 다른 기호(‘!!’)·끝 기호·띄어쓰기가 다르면 다듬은 글이 같아도 받지 않는다.
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식 ab12cd", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식 !!ab12cd", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #ab12cd!", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식  #ab12cd", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식 # ab12cd", "null"],
    // 칸 이름으로 읽히는 낱말(Codex 처음 검토 P1-1): 새 꼴은 받지 않는다. 옛 꼴은 예전처럼 정확한 칸 이름만 뺀다(앞 판이 낸 단추가 채팅에 남아 있다).
    ["2026년 12월 7일 수정 01번 메모장 12000원 분류 외식 #ab12cd", "null"],
    ["2026년 12월 7일 수정 01번 모모 12000원 분류 외식 #ab12cd", "null"],
    ["12월 7일 수정 01번 메모장 분류 외식", "1|메모장|null|외식|2026-12-07|"],
    ["12월 7일 수정 01번 메모 분류 외식", "null"],
    // 금액 읽기를 넓히지 않는다.
    ["2026년 12월 7일 수정 01번 포케 12,000원 분류 외식 #ab12cd", "null"],
    ["2026년 12월 7일 수정 01번 포케 012000원 분류 외식 #ab12cd", "null"],
    ["2026년 12월 7일 수정 01번 포케 1만2천원 분류 외식 #ab12cd", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000 원 분류 외식 #ab12cd", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000원분류 외식 #ab12cd", "null"],
    ["2026년 12월 7일 수정 01번 포케 12345678901원 분류 외식 #ab12cd", "null"],
    ["2026년 12월 7일 수정 01번 포케 0원 분류 외식 #ab12cd", "null"],
  ]) check(() => eq(parse(text), expected, `⑤ 받는 꼴: ${text}`), "⑤ parse");
  // 고치는 곳은 다듬은 글(‘#’ 이 빠진 글)과 다듬기 전 원문을 함께 넘긴다 — 원문이 단추 글 그대로면 받고, 원문을 넘기지 않으면 다듬은 글로 보아 받지 않는다(닫힌 쪽).
  const BUTTON_RAW = "2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #ab12cd", BUTTON_NORMALIZED = "2026년 12월 7일 수정 01번 포케 12000원 분류 외식 ab12cd";
  check(() => eq([parse(BUTTON_NORMALIZED, BUTTON_RAW), parse(BUTTON_NORMALIZED), parse(BUTTON_NORMALIZED, "2026년 12월 7일 수정 01번 포케 12000원 분류 외식 !!ab12cd"), parse(BUTTON_NORMALIZED, ` ${BUTTON_RAW} `)].join(" / "),
    "1|포케|12000|외식|2026-12-07|ab12cd / null / null / 1|포케|12000|외식|2026-12-07|ab12cd", "⑤ 받는 꼴 — 다듬은 글 + 다듬기 전 원문(앞뒤 띄어쓰기만 무시)"), "⑤ parse original");
  // 단추 꼴인데 받지 못하는 말(Codex 처음 검토 P1-3): 안전한 답으로 가로챌 말인지. 받는 꼴·정확한 칸 이름 낱말·단추 꼴이 아닌 말은 null.
  const like = (text) => { const l = EDIT.kakaoCategoryButtonLikeV229163(text); return l ? `${l.seq}|${l.category}|${l.prefix}` : "null"; };
  check(() => eq([
    like("2026년 12월 9일 수정 01번 메모장 99999999999원 분류 외식"), like("01번 모모네 13000원 분류 외식"), like("12월 9일 수정 01번 모모네 13000원 분류"),
    like("2026년 12월 9일 수정 01번 모모네 13000원 분류 외식 #ab12cd"), like("수정 01번 금액 13000원 분류 외식"), like("수정 01번 분류 외식"), like("모모네 13000원"),
  ].join(" / "), "1|외식|2026년 12월 9일 / 1|외식| / 1||12월 9일 / null / null / null / null", "⑤ 단추를 닮은 말 가리기"), "⑤ like");
  // Codex 재검토 R2-2·R2-4·R2-3: 고치는 곳(wide)은 띄어 쓴 금액·한글 단위 금액도 단추를 닮은 말로 보고, 열린 수정 창 비켜 가기(좁은 꼴 — wide 없음)는 예전 그대로다.
  // ‘분류표’·‘분류함’ 은 단추를 닮은 말이 아니다. 끝 ‘ #표식’ 을 바꾼 말은 받는 꼴이 아니므로 단추를 닮은 말이다(원문이 단추 글이면 받는 꼴 — null).
  const likeOf = (text, options) => { const l = EDIT.kakaoCategoryButtonLikeV229163(text, options); return l ? `${l.seq}|${l.category}|${l.prefix}` : "null"; };
  const BUTTON_SEEN = "2026년 12월 9일 수정 01번 모모네 13000원 분류 외식 ab12cd";
  check(() => eq([
    likeOf("01번 메모장 13000 원 분류 외식"), likeOf("01번 메모장 13000 원 분류 외식", { wide: true }),
    likeOf("1번 메모장 1만 3천원 분류 외식"), likeOf("1번 메모장 1만 3천원 분류 외식", { wide: true }),
    likeOf("2026년 12월 9일 수정 01번 메모장 1만 3천 원 분류 외식", { wide: true }), likeOf("01번 메모장 13,000 원 분류 외식", { wide: true }),
    likeOf("수정 01번 메모장 13000원 분류표 구입"), likeOf("수정 01번 메모장 13000원 분류표 구입", { wide: true }), likeOf("01번 메모장 13000원 분류함 구매", { wide: true }),
    likeOf(BUTTON_SEEN, { wide: true }), likeOf(BUTTON_SEEN, { wide: true, original: "2026년 12월 9일 수정 01번 모모네 13000원 분류 외식 #ab12cd" }),
    likeOf("100번 모모네 13000원 분류 외식", { wide: true }), likeOf("01번 모모네 만원 분류 외식", { wide: true }),
  ].join(" / "), "null / 1|외식| / null / 1|외식| / 1|외식|2026년 12월 9일 / 1|외식| / null / null / null / 1|외식|2026년 12월 9일 / null / 100|외식| / 1|외식|",
    "⑤ 단추를 닮은 말 — 고치는 곳(wide)·창 비켜 가기(좁은 꼴)·‘분류’ 뒤 경계·원문 확인·번호 범위"), "⑤ like wide");
  const ID = "tx-v163-unit-1", M = buttonMark(ID);
  // 바로답 글 한도(80자): 해 있는 날짜 14자 + ‘수정 99번 ’ 7자 + 낱말 20자 + 금액 열 자리 12자 + ‘ 분류 ’ 4자 + 분류 15자 + 표식 8자(‘ #’ + 여섯 글자) = 80자
  // (분류 16자면 81자 — 단추 없음. Codex 재검토 R2-1 로 표식이 두 글자 길어져 분류 칸이 17자 → 15자).
  const W20 = "가나다라마바사아자차카타파하가나다라마바", LONG80 = `2026년 12월 31일 수정 99번 ${W20} 1234567890원 분류 ${W20.slice(0, 15)} #${M}`;
  check(() => eq(LONG80.length, 80, "⑤ 준비: 80자 단추 글"), "⑤ button unit");
  const button = (options) => EDIT.kakaoCategoryButtonTextV229162({ seq: 1, word: "포케", category: "외식", date: "2026-12-07", id: ID, ...options });
  check(() => eq([
    button({ amount: 12000 }), button({ amount: 0 }), button({ amount: -5 }), button({ amount: 1200.5 }), button({ amount: 12345678901 }), button({ room: true, amount: 12000, date: "2026-12-09" }), button({ date: "2027-01-02", amount: 9900 }),
    button({ amount: 12000, id: "" }), button({ amount: 12000, word: "메모장" }), button({ amount: 12000, word: "모모" }), button({ room: true, word: "모모", date: "2026-12-09" }),
    button({ seq: 99, date: "2026-12-31", amount: 1234567890, word: W20, category: W20.slice(0, 15) }), button({ seq: 99, date: "2026-12-31", amount: 1234567890, word: W20, category: W20.slice(0, 16) }),
  ].join("|"), `2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #${M}|||||01번 포케 분류 외식|2027년 1월 2일 수정 01번 포케 9900원 분류 외식 #${M}||||01번 모모 분류 외식|${LONG80}|`,
    "⑤ 단추 글 만들기(금액이 양의 정수 열 자리 안·기록 id 가 있을 때만·칸 이름 낱말은 1:1 만 뺌·바로답 글 80자 안·단톡방 꼴 그대로·올해도 해를 넣음 — 단톡방 단추는 예전처럼 오늘 기록만)"), "⑤ button unit");
  const row = { id: ID, type: "expense", memo: "포케", category: "기타지출", amount: 12000 };
  check(() => eq([[12000, M], [13000, M], [12000, otherMark(M)], [null, ""], [12000, ""]].map(([amount, mark]) => EDIT.kakaoGuardedCategoryRowStatusV229162(row, "포케", { amount, mark })).join(","),
    "match,word,word,match,match", "⑤ 상태: 금액·표식이 다르면 word(번호가 바뀜)·금액 없는 옛 꼴은 낱말만"), "⑤ status unit");
});

// ── 월요일 앞당긴 읽기가 1,000행 상한에 닿을 때(Codex 처음 검토 메모) ───────────────────────────────────────────────────────
// 2027-02-01(월) 1월 기록 1,000건: 앞당겨 읽은 줄이 상한에 닿아도 마지막 줄(거래 날짜 내림차순)이 2월 1일 앞이면 2월 기록은 모두 읽혔다 — 01번·02번 모두 이번 달
// 한 줄을 지키고, 지지난주까지 읽지 못했으니 한 장은 없다([지난달 요약]·[지난주 요약] 은 예전처럼 저장 답에).
await scene(async (fx) => {
  for (let i = 0; i < 1000; i += 1) addTx(fx, { date: `2027-01-${String(18 + (i % 14)).padStart(2, "0")}`, amount: 1000, category: "외식", memo: `1월${i}` });
  at("2027-02-01", "08:30");
  const first = await say(fx, "떡볶이 9000원");
  const second = await say(fx, "김밥 500원");
  check(() => ok(usageLine(first.first) === "📊 이번 달 외식 9,000원 · 1건" && first.outputs.length === 1 && !first.text.includes("📅 지난주") && readStart(feedbackRead(first)) === "2027-01-18",
    `메모 — 앞당긴 읽기가 상한에 닿아도 01번 이번 달 한 줄은 2월 기록만, 한 장 없음 (${usageLine(first.first)} / 말풍선 ${first.outputs.length} / ${readStart(feedbackRead(first))})`), "memo cap");
  check(() => ok(usageLine(second.first) === "📊 이번 달 외식 9,500원 · 2건" && second.outputs.length === 1, `메모 — 같은 날 02번도 이번 달 한 줄 (${usageLine(second.first)})`), "memo cap");
}, { today: "2027-02-01" });

// ── DB 호출: 같은 장면끼리 견준다(새 읽기 없음) ───────────────────────────────────────────────────────────────────────
const firstRecordCalls = async (today) => scene(async (fx) => {
  weekHistory(fx);
  at(today, "08:30");
  const saved = await say(fx, "떡볶이 10000원");
  return { calls: `${saved.inlineCalls}/${saved.calls}`, outputs: saved.outputs.length };
}, { today });
const monday = await firstRecordCalls("2026-12-07");
const tuesday = await firstRecordCalls("2026-12-08");
check(() => ok(monday.outputs === 2 && tuesday.outputs === 1 && monday.calls === tuesday.calls, `DB 호출 — 월요일 01번(한 장)과 화요일 01번의 DB 호출이 같다 (${monday.calls} / ${tuesday.calls})`), "calls");
// Codex 처음 검토 P2-1(검사 P2-4): ‘지난주 요약’ 의 기록 GET 수 = 예전 읽기(바탕의 fetchAdminRowsRange — 지난주만, 1,000행 쪽, 6,000행 상한). 같은 자료로 예전 읽기를
// 직접 불러 센 GET 수와 견주고, 앞 판 번들(576eafd3)로 같은 장면을 잰 값(BASE_GETS)도 고정한다. 기록 GET 밖의 DB 호출 수는 자료 크기와 상관없이 같다.
// 지지난주 대비 줄은 지지난주까지 끝까지 읽은 때만(지난주 1,000행 + 지지난주 5행 = 둘째 쪽에서 끝남) 나오고, 지난주를 읽다 지지난주가 쪽을 채우면(999 + 1) 빠진다.
const BASE_GETS = { "1/0": 1, "1/1000": 1, "1/1001": 1, "999/0": 1, "999/1": 1, "1000/0": 2, "1000/5": 2, "1001/0": 2, "5999/2": 6, "6000/3": 7, "6001/0": 7 };
// Codex 재검토 T2-3: 장면마다 요청 하나의 전체 DB 호출 수(답 뒤의 일까지)도 앞 판 번들(576eafd3)로 같은 장면을 잰 값에 고정하고 요청당 상한 50 안을 본다(6,001행 상한
// 안내 장면 포함 — 두 모드 같은 값. 잰 스크립트·결과는 review-artifacts 의 probe-base-calls·base-calls-*.txt).
const BASE_CALLS = { "1/0": 10, "1/1000": 10, "1/1001": 10, "999/0": 10, "999/1": 10, "1000/0": 11, "1000/5": 11, "1001/0": 11, "5999/2": 15, "6000/3": 16, "6001/0": 12 };
const DB_CALL_CAP = 50;
const otherCalls = new Set();
for (const key of Object.keys(BASE_GETS)) {
  const [lastN, priorN] = key.split("/").map(Number);
  const got = await scene(async (fx) => {
    for (let i = 0; i < lastN; i += 1) addTx(fx, { date: "2026-12-01", amount: 1000, category: "외식", memo: `지난주${i}` });
    for (let i = 0; i < priorN; i += 1) addTx(fx, { date: "2026-11-25", amount: 1000, category: "외식", memo: `지지난주${i}` });
    const reply = await say(fx, "지난주 요약");
    let oldGets = 0, oldError = "";
    const stop = intercept(async ({ url, method }) => { if (method === "GET" && url.pathname === "/rest/v1/transactions") oldGets += 1; return null; });
    try { await ROWS.fetchAdminRowsRange(fx.env, { householdId: "house-home", start: "2026-11-30", end: "2026-12-07", type: "all", limit: 6000 }); } catch (error) { oldError = String(error?.code || error?.message || error); } finally { stop(); }
    return { reply, oldGets, oldError };
  }, { today: "2026-12-09" });
  const { reply } = got;
  check(() => ok(reply.txGets === got.oldGets && reply.txGets === BASE_GETS[key], `DB 호출 — 지난주 ${lastN}행·지지난주 ${priorN}행: 기록 GET ${reply.txGets} = 예전 읽기 ${got.oldGets} = 앞 판 ${BASE_GETS[key]}`), "calls pages");
  check(() => ok(reply.calls === BASE_CALLS[key] && reply.calls <= DB_CALL_CAP, `DB 호출 — 지난주 ${lastN}행·지지난주 ${priorN}행: 전체 DB 호출 ${reply.calls} = 앞 판 ${BASE_CALLS[key]}·상한 ${DB_CALL_CAP} 안`), "calls total");
  if (lastN > 6000) {
    check(() => ok(reply.first.startsWith("이 기간에는 기록이 너무 많아 합계를 정확히 계산하지 못했어요.") && got.oldError, `DB 호출 — 지난주 ${lastN}행은 예전처럼 상한 안내 (${head(reply.first)})`), "calls pages");
  } else {
    otherCalls.add(reply.calls - reply.txGets);
    const compare = key === "1000/5" ? "지지난주보다 995,000원 더 썼어요 (5,000원)" : "";
    check(() => ok(reply.first.startsWith(`📊 지난주 요약 (11/30~12/6)\n가계부: ${HOME_NAME}\n\n지출: ${(lastN * 1000).toLocaleString("en-US")}원 · ${lastN}건\n${compare ? `${compare}\n` : ""}\n`),
      `DB 호출 — 지난주 ${lastN}행·지지난주 ${priorN}행의 지출·대비 줄 (${head(reply.first)})`), "calls pages");
  }
}
check(() => eq(otherCalls.size, 1, `DB 호출 — 기록 GET 밖의 DB 호출 수는 자료 크기와 상관없이 같다 (${[...otherCalls].join(",")})`), "calls pages");
// 환불 쪽 경계(환불 연결을 켠 가계부): 지난주 환급 연결 999·1,000건, 지지난주 1,000건 — 환불 GET 수 = 앞 판(1·2·1). 환불은 예전처럼 지난주 첫날부터만 읽는다.
for (const [label, refundDate, count, expected, baseCalls] of [["지난주 999건", "2026-12-02", 999, 1, 11], ["지난주 1,000건", "2026-12-02", 1000, 2, 12], ["지지난주 1,000건", "2026-11-25", 1000, 1, 11]]) {
  await scene(async (fx) => {
    const big = addTx(fx, { date: "2026-11-24", amount: 900000, category: "외식", memo: "큰 지출" });
    addTx(fx, { date: "2026-12-01", amount: 3000, category: "외식", memo: "지난주" });
    const expense = fx.db.transactions.find((r) => r.id === big);
    const links = Array.from({ length: count }, (_, i) => ({ id: `link-v163-page-${i}`, household_id: "house-home", expense_id: big, refund_id: `tx-v163-refund-${i}`, amount: 1, created_at: `${refundDate}T02:${String(i % 60).padStart(2, "0")}:00.000Z`,
      refund: { id: `tx-v163-refund-${i}`, household_id: "house-home", user_id: "user-bin", type: "income", amount: 1, category: "환급", transaction_date: refundDate },
      expense: { id: big, household_id: "house-home", user_id: "user-bin", type: "expense", amount: expense.amount, category: expense.category, memo: expense.memo, raw_text: "", transaction_date: expense.transaction_date } }));
    const restore = intercept(refundLinksHook(links));
    try {
      const reply = await say(fx, "지난주 요약");
      check(() => ok(reply.refundGets === expected && reply.txGets === 1 && reply.first.startsWith("📊 지난주 요약 (11/30~12/6)"), `DB 호출 — 환불 연결 ${label}: 환불 GET ${reply.refundGets} = 앞 판 ${expected}·기록 GET ${reply.txGets} (${head(reply.first)})`), "calls refund pages");
      check(() => ok(reply.calls === baseCalls && reply.calls <= DB_CALL_CAP, `DB 호출 — 환불 연결 ${label}: 전체 DB 호출 ${reply.calls} = 앞 판 ${baseCalls}·상한 ${DB_CALL_CAP} 안`), "calls total");
      const sum = categorySumMatches(reply.first);
      check(() => ok(sum.ok, `④(a) 환불 연결 ${label} — 분류 줄 합 = 지출 (${sum.detail})`), "④a sum");
    } finally { restore(); }
  }, { today: "2026-12-09", env: { REFUND_LINKS_ENABLED: "1" } });
}

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
