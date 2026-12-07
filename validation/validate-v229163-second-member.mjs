// 단톡방 둘째 사람 기록 길 검사(2026-12-07 사용자 "좋아 진행해줘" — 이 판). 금액·날짜 읽기는 넓히지 않았다(⑤ 의 단추 꼴 하나만 더 받는다). DB 구조·SQL·운영 변수·
// 새 설정 줄은 바꾸지 않았고, 모든 길의 DB 호출 수·순차 단계는 그대로다(이미 하는 읽기의 범위만 넓힘 — 아래 ‘DB 호출’ 절이 같은 장면끼리 견준다).
//  ① 방 가계부를 만든 답(첫 기록) = 다섯 줄 — 누구나 함께 기록·처음 부른 분이 소유자·이름 정하는 법·권한 줄 그대로. 첫 말이 기록이 아닌 준비 안내·도움말 상태 줄.
//     V22.9.134 멘션 규칙이 새 줄을 두 번 고치지 않는다(‘@’ 로 시작하는 따옴표는 그대로, 끝 안내 줄 없음).
//  ② 혼자 쓰는 방 한 줄 — 단톡방 그 가계부 그날 첫 기록(01번)·오늘 날짜·이번 달 다른 사람의 기록(지출자·입력자) 없음·기록한 날이 오늘을 넣어 2·3일일 때만.
//  ③ 둘째·셋째 사람 참여 답 — ‘이제 N명이 함께 써요.’(이미 읽은 방 명단으로 셈)·기본 이름이면 이름 줄·연결 가계부 꼴·묻기만 한 참여(이름 줄만, 사람 수 없음).
//  ④ (a) ‘지난주 요약’ 한 장(날짜 범위·지지난주 대비 세 꼴·분류 셋 + 그 밖·지출자 두 명부터·기본 이름 안내·수입 0원이면 줄 없음)
//     (b) 월요일 그 가계부 그날 첫 기록(01번) 답 다음 말풍선의 짧은 한 장 + [지난주 요약] 단추(저장 답의 같은 단추는 카드로 옮김) — 숫자는 (a) 와 같다.
//  ⑤ 1:1 분류 단추 글 = 해 + 금액(‘2026년 12월 7일 수정 01번 포케 12000원 분류 외식’). 금액이 다르면 고치지 않고, 금액 없는 옛 꼴도 받는다. 단톡방 단추는 그대로.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 시계는 장면마다 고정한다(KST). 판 이름 글자는 적지 않는다.
import crypto from "node:crypto";
import { app, BASE, counter, fixture, intercept, putSetting, ROOM_MENTION_FOOTER, withClock } from "./lib-audit-v22934.mjs";

const EDIT = await import(new URL("../src/modules/kakao/edit-session-v4.js", import.meta.url).href);
const BUDGETS = await import(new URL("../src/modules/domain/budgets.js", import.meta.url).href);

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
const CREATED_HEAD = [
  "웹 로그인 없이 이 방의 공동 가계부를 준비했어요.",
  TOGETHER,
  "처음 부른 분이 소유자예요(웹 ‘참여자·초대’에서 양도할 수 있어요).",
  NAME_HINT,
  "참여자 권한: 기록·수정 (기록만 허용하려면 ‘@말해가계부 구성원 권한 기록만’)",
].join("\n");
const CREATED_ASK = "이 방의 공동 가계부를 준비했어요. 이 방 누구나 함께 기록할 수 있고, 처음 부른 분이 소유자예요.";
const HELP_STATUS = "처음 부른 분이 소유자예요. 이 방에서 봇을 부르거나 기록하는 사람은 자동으로 구성원이 돼요.";
const TERMS = "말해가계부를 이용하면 이용약관에 동의한 것으로 봐요.";
const POLICY_EDIT = "내 권한: 기록·수정 (이 가계부의 기록을 고치고 지울 수 있어요)";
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
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). DB 호출은 답을 낸 뒤의 일(waitUntil)까지 센다(inlineCalls = 답까지). reads = 기록 표 GET 의 질의(검색 문자열).
async function say(fx, utterance, { user = BIN, room = "" } = {}) {
  clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += 20_000;
  const jobs = [];
  const reads = [];
  let calls = 0, inlineCalls = 0, replied = false;
  const restore = intercept(async ({ url, method }) => {
    if (url.pathname.startsWith("/rest/v1/")) { calls += 1; if (!replied) inlineCalls += 1; }
    if (method === "GET" && url.pathname === "/rest/v1/transactions") reads.push(new URLSearchParams(url.search));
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
  return {
    body, outputs, texts, first: texts[0] || String(raw).slice(0, 300), text: texts.join("\n"),
    quick: (body?.template?.quickReplies || []).map((q) => `${q.label}→${q.messageText ?? ""}`),
    cards: outputs.map((o) => (o?.textCard?.buttons || []).map(buttonView)),
    calls, inlineCalls, reads,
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
const addTx = (fx, { hid = "house-home", user = "user-bin", date, amount, category, memo = "", type = "expense", sourceKey = "", createdAt = "" }) => {
  txSeq += 1;
  const id = `tx-v163-${String(txSeq).padStart(5, "0")}`;
  const row = { id, household_id: hid, user_id: user, transaction_date: date, type, amount, category, memo, payment_method: "", source: sourceKey ? "kakao_skill" : "web", raw_text: memo, created_at: createdAt || `${date}T01:00:00.000Z` };
  if (sourceKey) row.source_user_key = sourceKey;
  fx.db.transactions.push(row);
  return id;
};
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
  check(() => ok(created.first.startsWith(`${CREATED_HEAD}\n\n01번 - 떡볶이 / 12,000원`), `① 첫 기록으로 만든 답의 머리 다섯 줄 (${head(created.first)})`), "① created");
  for (const line of [TOGETHER, NAME_HINT, "참여자 권한: 기록·수정 (기록만 허용하려면 ‘@말해가계부 구성원 권한 기록만’)"]) {
    check(() => eq(created.first.split("\n").filter((l) => l === line).length, 1, `① 새 줄은 한 번씩 그대로(멘션 규칙이 다시 고치지 않음): ${line}`), "① mention");
  }
  check(() => ok(!created.text.includes("@말해가계부 @말해가계부") && !created.text.includes("‘@말해가계부 @") && !created.text.includes(ROOM_MENTION_FOOTER) && !created.text.includes("첫 호출자인 내가"),
    `① 봇 부르기가 겹치지 않고 끝 안내 줄이 없으며 ‘첫 호출자인 내가’ 가 없다 (${head(created.text.slice(-200))})`), "① mention");
  check(() => ok(created.outputs.length === 2 && created.texts[1] === TERMS, `① 말풍선 둘(저장 답 + 약관 카드) 그대로 (${created.outputs.length})`), "① created");
});
await scene(async (fx) => {
  const asked = await say(fx, "이번 달 요약", { user: hex("a-2"), room: hex("room-2") });
  check(() => eq(asked.texts[0], `${CREATED_ASK}\n${TERMS}`, "① 첫 말이 기록이 아닐 때의 준비 안내"), "① ask");
  const help = await say(fx, "도움말", { user: hex("a-3"), room: hex("room-3") });
  check(() => ok(help.texts[0].includes(`이 방 가계부: ${ROOM_NAME}\n${HELP_STATUS}`) && !help.text.includes("첫 호출자인 내가"), `① 새 방 첫 말 ‘도움말’ 의 상태 줄 (${head(help.texts[0])})`), "① help");
  // 1:1 은 그대로(이 판의 방 문장이 없다).
  const solo = await say(fx, "떡볶이 6000원");
  check(() => ok(!solo.text.includes("함께 기록") && !solo.text.includes("처음 부른 분") && !solo.text.includes("이름은 ‘") && solo.first.startsWith("01번 - 떡볶이 / 6,000원"), `① 1:1 저장 답에는 방 문장이 없다 (${head(solo.first)})`), "① 1:1");
});

// ── ③ 둘째·셋째 사람 참여 답 ────────────────────────────────────────────────────────────────────────────────────────
await scene(async (fx) => {
  const room = hex("room-join"), A = hex("join-a"), B = hex("join-b"), C = hex("join-c"), D = hex("join-d"), E = hex("join-e"), F = hex("join-f"), G = hex("join-g");
  await say(fx, "떡볶이 12000원", { user: A, room });
  const hid = roomHid(fx, A);
  check(() => ok(hid, "③ 준비: A 가 방 가계부를 만든다"), "③ setup");
  // B: 기본 이름(카카오사용자) → 사람 수 + 이름 줄
  const b = await say(fx, "택시 8000원", { user: B, room });
  check(() => ok(b.first.startsWith(`이 방의 공동 가계부에 참여했어요. 이제 2명이 함께 써요.\n${NAME_HINT}\n${POLICY_EDIT}\n\n02번 - 택시 / 8,000원`), `③ 둘째 사람(기본 이름) 참여 답 (${head(b.first)})`), "③ second");
  check(() => ok(!b.text.includes(OLD_SECOND) && readable(fx, hid) === 2, `③ 명단을 알면 예전 둘째 줄이 없다·N = 참여 뒤 구성원 수(${readable(fx, hid)})`), "③ second");
  // C: 이름을 정해 둔 사람(민지) → 사람 수만
  addUser(fx, C, "user-v163-join-c", "민지");
  const c = await say(fx, "떡볶이 9000원", { user: C, room });
  check(() => ok(c.first.startsWith(`이 방의 공동 가계부에 참여했어요. 이제 3명이 함께 써요.\n${POLICY_EDIT}\n\n03번 - 떡볶이 / 9,000원`), `③ 셋째 사람(정한 이름) — 이름 줄 없음 (${head(c.first)})`), "③ named");
  // D: 기본 이름이지만 그 가계부 별명이 있는 사람 → 이름 줄 없음
  addUser(fx, D, "user-v163-join-d", "카카오사용자");
  putSetting(fx, `member_aliases:${hid}`, JSON.stringify({ "user-v163-join-d": "지훈" }));
  const d = await say(fx, "떡볶이 7000원", { user: D, room });
  check(() => ok(d.first.startsWith(`이 방의 공동 가계부에 참여했어요. 이제 4명이 함께 써요.\n${POLICY_EDIT}\n\n04번 - 떡볶이 / 7,000원`) && d.first.includes("지출자: 지훈"), `③ 넷째 사람(기본 이름 + 가계부 별명) — 이름 줄 없음 (${head(d.first)})`), "③ alias");
  // E: 묻기만 하고 참여(기본 이름) → 이름 줄만(사람 수 없음)
  const e = await say(fx, "이번 달 요약", { user: E, room });
  check(() => eq(e.texts[0], `이 방 가계부 ‘${ROOM_NAME}’에 참여했어요.\n${NAME_HINT}\n${TERMS}`, "③ 묻기만 한 참여(기본 이름) — 이름 줄만"), "③ ask");
  check(() => ok(!e.text.includes("명이 함께 써요"), "③ 묻기만 한 참여에는 사람 수가 없다(명단을 읽지 않는 길)"), "③ ask");
  // F: 묻기만 하고 참여(정한 이름) → 예전 그대로
  addUser(fx, F, "user-v163-join-f", "철수");
  const f = await say(fx, "이번 달 요약", { user: F, room });
  check(() => eq(f.texts[0], `이 방 가계부 ‘${ROOM_NAME}’에 참여했어요.\n${TERMS}`, "③ 묻기만 한 참여(정한 이름) — 예전 그대로"), "③ ask");
  // G: 첫 말이 이름 정하기 → 이름 줄을 붙이지 않는다(방금 정하는 중)
  const g = await say(fx, "내 이름 지수", { user: G, room });
  check(() => ok(g.texts[0].startsWith(`이 방 가계부 ‘${ROOM_NAME}’에 참여했어요.\n${TERMS}`) && !g.text.includes(NAME_HINT), `③ 첫 말이 ‘내 이름 지수’ 면 이름 줄 없음 (${head(g.text)})`), "③ name command");
  check(() => eq(readable(fx, hid), 7, "③ 준비: 일곱 사람 모두 구성원"), "③ setup");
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

// ── ② 혼자 쓰는 방 한 줄 ────────────────────────────────────────────────────────────────────────────────────────────
const soloTail = (reply) => { const lines = lastLines(reply.first, 3); return lines[1] === "" && lines[2] === SOLO && /^삭제: /.test(lines[0]); };
const noSolo = (reply) => !reply.text.includes(SOLO);
await scene(async (fx) => {
  const room = hex("room-solo"), A = hex("solo-a");
  at("2026-12-02");
  const day1 = await say(fx, "떡볶이 9000원", { user: A, room });
  check(() => ok(day1.first.startsWith(CREATED_HEAD) && noSolo(day1), "② 첫날(방을 만든 답)에는 없다"), "② days");
  at("2026-12-03");
  const day2 = await say(fx, "떡볶이 9500원", { user: A, room });
  check(() => ok(soloTail(day2), `② 둘째 날 01번 — 답 끝(수정·삭제 안내 뒤)에 빈 줄 + 한 줄 (${head(day2.first.slice(-160))})`), "② days");
  const day2b = await say(fx, "떡볶이 3000원", { user: A, room });
  check(() => ok(day2b.first.startsWith("02번 - ") && noSolo(day2b), "② 같은 날 02번에는 없다"), "② seq");
  at("2026-12-04");
  const day3 = await say(fx, "떡볶이 8000원", { user: A, room });
  check(() => ok(soloTail(day3), "② 셋째 날 01번에도 붙는다"), "② days");
  at("2026-12-05");
  const day4 = await say(fx, "떡볶이 8500원", { user: A, room });
  check(() => ok(day4.first.startsWith("01번 - ") && noSolo(day4), "② 넷째 날부터는 없다"), "② days");
  // 같은 장면의 둘째 날·넷째 날 DB 호출이 같다(한 줄은 이미 하는 읽기로 정한다).
  check(() => eq(`${day2.inlineCalls}/${day2.calls}`, `${day4.inlineCalls}/${day4.calls}`, "② 한 줄이 붙는 답과 안 붙는 답의 DB 호출(답까지/뒤의 일까지)이 같다"), "② calls");
  const read = feedbackRead(day2);
  check(() => ok(read && read.get("select") === `${FEEDBACK_SELECT},source_user_key` && readStart(read) === "2026-12-01", `② 단톡방 저장 답의 이번 달 기록 읽기 = 입력자 칸만 더함 (${read?.get("select")} / ${readStart(read)})`), "② read");
});
// 지난 날짜로 남긴 01번(어제 기록)에는 없고, 그 뒤 오늘 01번에는 붙는다(그날 셈: 12-02·12-03·12-04 = 3).
await scene(async (fx) => {
  const room = hex("room-past"), A = hex("past-a");
  at("2026-12-02");
  await say(fx, "떡볶이 9000원", { user: A, room });
  at("2026-12-04");
  const past = await say(fx, "어제 떡볶이 7000원", { user: A, room });
  check(() => ok(past.first.startsWith("01번 - 떡볶이 / 7,000원") && past.first.includes("(2026-12-03)") && noSolo(past), `② 어제 날짜로 남긴 01번에는 없다 (${head(past.first)})`), "② past");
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
  check(() => ok(a.first.startsWith("01번 - ") && noSolo(a), "② 이번 달 다른 사람 기록이 있으면 없다"), "② other");
});
// 지출자는 이 사람이지만 다른 사람이 카카오로 넣은 기록(입력자 = 다른 채팅 키)이 있으면 없다. 같은 장면에서 그 줄이 없으면 붙는다(대조).
for (const [label, foreign] of [["입력자가 다른 사람", true], ["대조(모두 이 사람)", false]]) {
  await scene(async (fx) => {
    const room = hex(`room-input-${foreign}`), A = hex(`input-a-${foreign}`), B = hex(`input-b-${foreign}`);
    at("2026-12-02");
    await say(fx, "떡볶이 9000원", { user: A, room });
    const hid = roomHid(fx, A);
    if (foreign) addTx(fx, { hid, user: userByKey(fx, A).id, date: "2026-12-02", amount: 3000, category: "외식", memo: "김밥", sourceKey: B });
    at("2026-12-03");
    const a = await say(fx, "떡볶이 9500원", { user: A, room });
    check(() => ok(foreign ? noSolo(a) : soloTail(a), `② ${label} → ${foreign ? "없음" : "붙음"} (${head(a.first.slice(-120))})`), "② input");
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
  check(() => ok(a.first.startsWith("02번 - ") && noSolo(a), `② 그날 02번(웹 기록이 01번)에는 없다 (${head(a.first)})`), "② seq");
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
  check(() => ok(jan1.first.startsWith("01번 - ") && noSolo(jan1), "② 새 달 첫날에는 없다(지난달 날은 세지 않는다)"), "② month");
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
  check(() => ok(a.first.startsWith("01번 - ") && noSolo(a), "② 재방문 장치 끔(KAKAO_RETURN_HINTS_DISABLED=1) → 없다"), "② off");
}, { env: { KAKAO_RETURN_HINTS_DISABLED: "1" } });
await scene(async (fx) => {
  at("2026-12-02");
  await say(fx, "떡볶이 9000원");
  at("2026-12-03");
  const second = await say(fx, "떡볶이 9500원");
  check(() => ok(second.first.startsWith("01번 - ") && noSolo(second) && !second.text.includes("👥"), "② 1:1 둘째 날 01번에는 없다"), "② 1:1");
  const read = feedbackRead(second);
  check(() => ok(read && read.get("select") === FEEDBACK_SELECT && readStart(read) === "2026-12-01", `② 1:1 이번 달 기록 읽기 질의는 그대로 (${read?.get("select")} / ${readStart(read)})`), "② 1:1 read");
});

// ── ④(a) ‘지난주 요약’ 한 장 ────────────────────────────────────────────────────────────────────────────────────────
// 오늘 = 2026-12-07(월). 지난주 = 11/30~12/6, 지지난주 = 11/23~11/29. 11-22 기록과 오늘(12-07) 카카오로 남긴 기록은 어느 주에도 들지 않는다.
const weekHistory = (fx, { prior = [["2026-11-23", 30000, "외식", "user-bin"], ["2026-11-29", 74000, "장보기", "user-wifi"]], income = 120000 } = {}) => {
  addTx(fx, { date: "2026-11-22", amount: 99000, category: "외식", memo: "지지난주 앞" });
  for (const [date, amount, category, user] of prior) addTx(fx, { date, amount, category, user, memo: "지지난주" });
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
for (const [label, prior, compareLong, compareShort] of [
  ["더 씀", undefined, "지지난주보다 39,500원 더 썼어요 (104,000원)", "지지난주보다 39,500원 더 썼어요"],
  ["덜 씀", [["2026-11-23", 200000, "외식", "user-bin"]], "지지난주보다 56,500원 덜 썼어요 (200,000원)", "지지난주보다 56,500원 덜 썼어요"],
  ["같음", [["2026-11-23", 100000, "외식", "user-bin"], ["2026-11-29", 43500, "장보기", "user-wifi"]], "지지난주와 같아요", "지지난주와 같아요"],
  ["지지난주 0건", [], "", ""],
]) {
  await scene(async (fx) => {
    weekHistory(fx, { prior });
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
// 지지난주 숫자도 같은 규칙(환불 연결 차감)으로 센다 — 환불 연결 표를 흉내 낸다(지난주 환급 5,000원 → 장보기, 지지난주 환급 4,000원 → 외식).
const refundRows = (fx) => {
  const make = (id, refundDate, refundAmount, expenseId) => {
    const expense = fx.db.transactions.find((r) => r.id === expenseId);
    const refundId = addTx(fx, { date: refundDate, amount: refundAmount, category: "환급", type: "income", memo: "환급" });
    return { id, household_id: "house-home", expense_id: expenseId, refund_id: refundId, amount: refundAmount, created_at: `${refundDate}T02:00:00.000Z`,
      refund: { id: refundId, household_id: "house-home", user_id: "user-bin", type: "income", amount: refundAmount, category: "환급", transaction_date: refundDate },
      expense: { id: expense.id, household_id: "house-home", user_id: expense.user_id, type: "expense", amount: expense.amount, category: expense.category, memo: expense.memo, raw_text: expense.raw_text, transaction_date: expense.transaction_date } };
  };
  const groceries = fx.db.transactions.find((r) => r.transaction_date === "2026-11-30" && r.category === "장보기").id;
  const dinner = fx.db.transactions.find((r) => r.transaction_date === "2026-11-23" && r.category === "외식").id;
  return [make("link-v163-1", "2026-12-02", 5000, groceries), make("link-v163-2", "2026-11-24", 4000, dinner)];
};
await scene(async (fx) => {
  weekHistory(fx, { income: 0 });
  const links = refundRows(fx);
  const restore = intercept(async ({ url, method }) => {
    if (method !== "GET" || url.pathname !== "/rest/v1/accountbook_refund_links") return null;
    return new Response(JSON.stringify(Number(url.searchParams.get("offset") || 0) > 0 ? [] : links), { status: 200, headers: { "content-type": "application/json" } });
  });
  try {
    at("2026-12-07", "08:30");
    const saved = await say(fx, "떡볶이 10000원");
    check(() => ok(saved.outputs.length === 1 && saved.quick.includes(WEEK_BUTTON) && usageLine(saved.first) && readStart(feedbackRead(saved)) === "2026-12-01",
      `④(b) 환불 연결을 켜면 한 장 없음(그 달 한 줄은 그대로·읽기도 앞당기지 않음) (${usageLine(saved.first)} / ${readStart(feedbackRead(saved))})`), "④b refund");
    const summary = await say(fx, "지난주 요약");
    check(() => ok(/^지출: 138,500원 · 6건/m.test(summary.first) && summary.first.includes("\n지지난주보다 38,500원 더 썼어요 (100,000원)\n") && summary.first.includes("\n• 장보기: 59,000원\n"),
      `④(a) 환불 차감 — 지난주 143,500−5,000, 지지난주 104,000−4,000, 장보기 64,000−5,000 (${head(summary.first)})`), "④a refund");
  } finally { restore(); }
}, { today: "2026-12-07", env: { REFUND_LINKS_ENABLED: "1" } });
// 주 숫자 셈(두 곳이 함께 쓰는 함수): 차감은 0 아래로 내리지 않고, 같은 금액 분류는 이름 차례.
{
  const week = BUDGETS.kakaoWeekSpendV229163([
    { type: "expense", amount: 3000, category: "나" }, { type: "expense", amount: 3000, category: "가" }, { type: "income", amount: 9000, category: "급여" },
  ], [{ transaction_date: "2026-12-02", amount: 5000, category: "나" }]);
  check(() => eq(JSON.stringify([week.expense, week.count, week.categories]), JSON.stringify([1000, 2, [["가", 3000]]]), "④ 주 숫자 — 차감은 합계·분류에서 빼되 0 아래로 내리지 않고(0원 분류는 뺌), 수입은 세지 않는다"), "④ unit");
  const tie = BUDGETS.kakaoWeekSpendV229163([{ type: "expense", amount: 3000, category: "나" }, { type: "expense", amount: 3000, category: "가" }], []);
  check(() => eq(tie.categories.map(([name]) => name).join(","), "가,나", "④ 같은 금액 분류는 이름 차례(두 읽기의 정렬이 달라도 같은 차례)"), "④ unit");
  check(() => eq([
    BUDGETS.kakaoWeekCompareLineV229163({ expense: 5 }, { count: 0, expense: 0 }),
    BUDGETS.kakaoWeekCompareLineV229163({ expense: 5 }, { count: 1, expense: 5 }),
    BUDGETS.kakaoWeekRangeTextV229163("2026-12-28", "2027-01-04"),
    BUDGETS.kakaoShiftYmdV229163("2027-03-01", -14),
  ].join("|"), "|지지난주와 같아요|12/28~1/3|2027-02-15", "④ 대비 줄(0건이면 없음·같음)·해를 넘는 날짜 범위·날짜 옮기기"), "④ unit");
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
    if (label.startsWith("지난 날짜")) check(() => ok(saved.first.startsWith("01번 - 떡볶이 / 10,000원") && saved.first.includes("(2026-12-04)"), `④(b) 준비: 12월 4일의 01번으로 저장 (${head(saved.first)})`), "④b none");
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

// ── ⑤ 1:1 분류 단추의 해·금액 ─────────────────────────────────────────────────────────────────────────────────────────
const SHIFTED = (ymd) => `번호가 바뀌었어요. ‘${ymd} 기록 보기’ 에서 번호를 확인해 주세요.`;
const keywords = (fx) => fx.db.accountbook_settings.find((r) => r.key === "category_keywords:house-home")?.value || "";
await scene(async (fx) => {
  const saved = await say(fx, "모모네 13000원");
  const buttons = saved.quick.filter((q) => / 분류 /.test(q));
  check(() => ok(saved.first.startsWith("01번 - 모모네 / 13,000원 / - / 기타지출") && buttons.length >= 1 && buttons.every((q) => { const [label, text] = q.split("→"); return text === `2026년 12월 9일 수정 01번 모모네 13000원 분류 ${label}`; }),
    `⑤ 1:1 단추 글 = 해 + 금액(쉼표 없는 숫자 + 원) (${buttons.join(",")})`), "⑤ button");
  // 금액이 다른 단추 글 → 고치지 않음(기록·키워드 그대로).
  const keywordsBefore = keywords(fx);
  const wrong = await say(fx, "2026년 12월 9일 수정 01번 모모네 14000원 분류 외식");
  check(() => ok(wrong.first.endsWith(SHIFTED("2026년 12월 9일")) && fx.db.transactions.find((r) => r.memo === "모모네")?.category === "기타지출" && keywords(fx) === keywordsBefore,
    `⑤ 금액이 다르면 고치지 않는다 (${head(wrong.first)})`), "⑤ amount");
  // 맞는 단추 → 고침.
  const pressed = await say(fx, buttons.find((q) => q.startsWith("외식→")).split("→")[1]);
  check(() => ok(pressed.first.startsWith("✅ 01번 분류를 '외식'으로 변경했어요.") && fx.db.transactions.find((r) => r.memo === "모모네")?.category === "외식", `⑤ 금액이 같은 단추는 고친다 (${head(pressed.first)})`), "⑤ match");
}, { today: "2026-12-09" });
// 금액 없는 옛 꼴(V22.9.162 답에 남은 단추)도 그대로 받는다.
await scene(async (fx) => {
  await say(fx, "모모네 13000원");
  const old = await say(fx, "12월 9일 수정 01번 모모네 분류 외식");
  check(() => ok(old.first.startsWith("✅ 01번 분류를 '외식'으로 변경했어요.") && fx.db.transactions.find((r) => r.memo === "모모네")?.category === "외식", `⑤ 금액 없는 옛 꼴도 받는다 (${head(old.first)})`), "⑤ old form");
}, { today: "2026-12-09" });
// F-1: 메모가 같은 두 기록에서 앞 기록을 지운 뒤 옛 01번 단추 → 당겨진 01번(금액이 다름)을 고치지 않는다. 그날 목록 명령(해 포함)은 그대로 열린다.
await scene(async (fx) => {
  const first = await say(fx, "모모 6000원");
  const button = first.quick.find((q) => q.startsWith("외식→"))?.split("→")[1] || "";
  await say(fx, "모모 6500원");
  await say(fx, "삭제 01번");
  const keywordsBefore = keywords(fx);
  const pressed = await say(fx, button);
  check(() => ok(button === "2026년 12월 9일 수정 01번 모모 6000원 분류 외식" && pressed.first.startsWith("01번 - 모모 / 6,500원") && pressed.first.endsWith(SHIFTED("2026년 12월 9일"))
    && fx.db.transactions.filter((r) => r.memo === "모모").every((r) => r.category === "기타지출") && keywords(fx) === keywordsBefore, `⑤ F-1 장면 — 지운 기록의 옛 단추는 당겨진 기록을 고치지 않는다 (${head(pressed.first)})`), "⑤ F-1");
  const list = await say(fx, "2026년 12월 9일 기록 보기");
  check(() => ok(list.first.includes("2026-12-09") && list.first.includes("01번 - 모모 / 6,500원"), `⑤ 안내의 ‘2026년 12월 9일 기록 보기’ 가 그날 목록을 연다 (${head(list.first)})`), "⑤ F-1");
}, { today: "2026-12-09" });
// 단톡방 단추는 그대로(보이는 글 14자 안 — 금액 없음).
await scene(async (fx) => {
  const room = hex("room-cat");
  await say(fx, "단톡방 연결 HOME2265", { room });
  const saved = await say(fx, "모모네 13000원", { room });
  const buttons = saved.cards.flat().filter((b) => / 분류 /.test(b));
  check(() => ok(buttons.length >= 1 && buttons.every((b) => { const [label, text] = b.split("→"); return label === text && /^01번 모모네 분류 [^\s원]+$/.test(text) && text.length <= 14; }), `⑤ 단톡방 단추 글은 그대로(이름 = 보내는 글, 14자 안, 금액 없음) (${buttons.join(",")})`), "⑤ room");
}, { today: "2026-12-09" });
// 받는 꼴: 단추 꼴 하나만 정확히(쉼표·0 시작·단위 말·띄어 쓴 원·열한 자리 금액은 받지 않는다 — 금액 읽기를 넓히지 않음).
await withClock("2026-12-09", async () => {
  const parse = (text) => { const p = EDIT.parseKakaoGuardedCategoryEditV229162(text); return p ? `${p.seq}|${p.word}|${p.amount}|${p.category}|${p.date}` : "null"; };
  for (const [text, expected] of [
    ["2026년 12월 7일 수정 01번 포케 12000원 분류 외식", "1|포케|12000|외식|2026-12-07"],
    ["12월 7일 수정 01번 포케 분류 외식", "1|포케|null|외식|2026-12-07"],
    ["2026년 12월 7일 수정 01번 포케 12,000원 분류 외식", "null"],
    ["2026년 12월 7일 수정 01번 포케 012000원 분류 외식", "null"],
    ["2026년 12월 7일 수정 01번 포케 1만2천원 분류 외식", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000 원 분류 외식", "null"],
    ["2026년 12월 7일 수정 01번 포케 12000원분류 외식", "null"],
    ["2026년 12월 7일 수정 01번 포케 12345678901원 분류 외식", "null"],
    ["2026년 12월 7일 수정 01번 포케 0원 분류 외식", "null"],
  ]) check(() => eq(parse(text), expected, `⑤ 받는 꼴: ${text}`), "⑤ parse");
  const button = (options) => EDIT.kakaoCategoryButtonTextV229162({ seq: 1, word: "포케", category: "외식", date: "2026-12-07", ...options });
  check(() => eq([
    button({ amount: 12000 }), button({ amount: 0 }), button({ amount: -5 }), button({ amount: 1200.5 }), button({ amount: 12345678901 }), button({ room: true, amount: 12000, date: "2026-12-09" }), button({ date: "2027-01-02", amount: 9900 }),
  ].join("|"), "2026년 12월 7일 수정 01번 포케 12000원 분류 외식|||||01번 포케 분류 외식|2027년 1월 2일 수정 01번 포케 9900원 분류 외식", "⑤ 단추 글 만들기(금액이 양의 정수 열 자리 안일 때만·단톡방 꼴 그대로·올해도 해를 넣음 — 단톡방 단추는 예전처럼 오늘 기록만)"), "⑤ button unit");
  const row = { type: "expense", memo: "포케", category: "기타지출", amount: 12000 };
  check(() => eq([12000, 13000, null].map((amount) => EDIT.kakaoGuardedCategoryRowStatusV229162(row, "포케", { amount })).join(","), "match,word,match", "⑤ 상태: 금액이 다르면 word(번호가 바뀜)·금액 없는 옛 꼴은 낱말만"), "⑤ status unit");
});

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
const summaryCalls = async (ask) => scene(async (fx) => {
  weekHistory(fx);
  addTx(fx, { date: "2026-12-08", amount: 7000, category: "외식", memo: "이번 주" }); // 두 기간 모두 기록이 있는 길(빈 기간 답은 읽기 하나뿐)
  const reply = await say(fx, ask);
  return `${reply.inlineCalls}/${reply.calls}`;
}, { today: "2026-12-09" });
const lastWeekCalls = await summaryCalls("지난주 요약");
const thisWeekCalls = await summaryCalls("이번 주 요약");
check(() => eq(lastWeekCalls, thisWeekCalls, "DB 호출 — ‘지난주 요약’(읽기 시작만 7일 앞당김)과 ‘이번 주 요약’ 의 DB 호출이 같다"), "calls");

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
