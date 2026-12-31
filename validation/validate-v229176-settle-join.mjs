// V22.9.176 검사 — 단톡방의 혼자 쓰는 가계부 정산 답([나도 정산]) · ‘다른 방에서도 쓰기’ 단추(카카오 그룹 챗봇 기본 단추 invite)와 끄는 운영 변수 ·
// 빌린 돈·남이 갚은(갚을) 돈 되묻기(카카오만) · 문서. 금액·날짜 읽기는 넓히지 않았다(해석기는 그대로 — 저장 직전 안전망에 정확한 꼴 하나를 더했을 뿐이다).
// DB 구조·SQL·새 설정 줄은 없고, 모든 길의 DB 호출 수는 그대로다(앞 판에서 같은 걸음으로 잰 값을 고정하고, ‘끄고 켠 두 번’ 이 걸음마다 호출 수를 견준다).
//  A. 혼자 쓰는 방의 이번 달 정산: 글(‘아직 혼자 쓰고 있어요’ + 누를 단추 안내)과 단추 [나도 정산] 하나 — ‘정산’·‘이번 달 정산’·‘12월 정산’·‘나도 정산’ 모두 같은 답.
//     다른 달·1:1 채팅·모두 정산 완료한 달·지출이 없는 달은 예전 글 그대로. 일부만 정산한 달은 ‘아직 정산하지 않은 지출은’ + 뺀 건수 줄 + [이번 달 미정산 내역].
//     둘째 사람이 [나도 정산] 을 누르면 그 방 가계부에 들어오고 곧바로 둘이 나눈 정산이 나온다(‘정산’ 으로 들어온 것과 답·호출 수가 같다).
//     Codex 처음 검토·재검토: 단계 도중(이름 설정·가계부 만들기·예산 설정·가계부 전환·초대코드·열린 수정 창)에 눌러도 그 단계의 값으로 받지 않는다 — 앞 판에서 같은 단계에
//     ‘정산’ 을 친 것과 답·DB 호출 수가 같다(단계마다 값을 고정) · 조회 전용·이용 제한·승인 대기 구성원이 있는 방은 예전 글 · 글이 이번 달 정산임과 달이 바뀐 뒤에 보낼 말
//     (‘N년 N월 정산’ — 이름 설정 단계도 그 말을 이름으로 받지 않는다)을 적는다 · 가장 긴 글이 카드 한도(400자)를 넘으면 글 뒤 카드에 단추가 그대로 달린다.
//  B. ‘다른 방에서도 쓰기’: 둘 이상이 나누는 방의 정산 답(소유자 = [… 정산 완료] 뒤, 구성원 = 그 단추 하나) · 모두 정산 완료한 달의 답 ·
//     [상세 분석 보기] 가 함께 나가고 그 기간에 지출을 적은 사람이 둘 이상인 요약 답(이번 달·지난주) · 단톡방 ‘함께쓰기’ 카드(‘초대코드’ 자리).
//     단추는 이름과 action 만 가진다. 글이 카드에 담기면 한 카드에, 넘으면 글 뒤 카드에(다른 단추가 있으면 그 카드 제목 그대로, 이 단추뿐이면 새 제목).
//     그 단추만 떼면(withoutInviteButtonV229176) 운영 변수로 끈 답과 글자까지 같다 — 글은 한 글자도 바뀌지 않는다. 1:1 답에는 어디에도 없다.
//     운영 변수 KAKAO_INVITE_BUTTON_DISABLED: 1·true·on·yes(대소문자·앞뒤 공백 무시)면 꺼지고 그 밖의 값·없음은 켜짐. 끄면 ‘함께쓰기’ 카드는 예전 단추.
//     Codex 처음 검토·재검토: 요약 글이 길이 한도로 잘려 분석 주소가 빠진 답에는 달지 않는다 — 분석 화면 주소의 단추와 함께일 때만 다는 꼴이다(분류 이름에 적힌 다른 우리 주소가
//     단추가 된 답에도 달지 않는다) · 그 단추를 떼는 비교 도우미는 정해진 출력·카드 모양만 받는다.
//  C. 되묻기: 지어낸 문장 표(묻는 꼴 · 예전부터 묻던 꼴 · 묻지 않는 꼴 · 앞에 구분을 붙인 꼴 · 알고 남기는 꼴 — 해석기가 읽은 구분·금액·날짜까지 고정)와 1:1·단톡방의 실제 답(저장 0건 ·
//     단추가 보내는 말 — 단톡방은 단추 이름 — 은 그 구분(expense·income)·그 금액·그날의 한 건으로 저장되고 성공 글이 나온다 · 여러 건은 한 건씩 보내 달라는 답 · 되묻기는 저장보다
//     DB 를 덜 부르고, 구분을 붙여 다시 보낸 말은 보통 기록과 같은 수) · 판정이 긴 글에서도 곧 끝난다 · 웹 쪽 코드는 이 판정을 부르지 않는다.
//  D. 문서: 운영 변수 문서 두 자리 · 카카오 문서의 오픈채팅 줄(가이드의 ‘미지원’ 뒤에 나온 보도자료를 적고, 우리 챗봇이 대상인지는 확인 전이라고 적는다).
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 장면마다 시계(앱의 ‘오늘’ 과 Date.now())를 그날 정오(KST)에 맞춘다 — 검사를 돌리는 날이 언제든 같다. 판 이름 글자는 적지 않는다.
// 실행: node validation/validate-v229176-settle-join.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import crypto from "node:crypto";
import fs from "node:fs";
import { app, BASE, fixture, intercept, putSetting, ROOM_MENTION_FOOTER, withClock, withoutInviteButtonV229176, withoutInviteLinkV229177 } from "./lib-audit-v22934.mjs";

const GUARDS = await import(new URL("../src/modules/kakao/request-guards.js", import.meta.url).href);
const PARSER = await import(new URL("../src/modules/nlu/transaction-parser.js", import.meta.url).href);
const BUILDERS = await import(new URL("../src/modules/kakao/response-builders.js", import.meta.url).href);

const ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1";
const MODE = ABSENT ? "분류 표 없음" : "분류 표 있음";
const TITLE = "V22.9.176 혼자 쓰는 방의 정산 답";
const SECRET = "validate-v229176-settle-join-secret";
const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home 소유자)
const WIFI = "kakao_login:2266"; // 픽스처 user-wifi(house-home 구성원)
const hex = (label) => crypto.createHash("sha256").update(`v229176-settle-join-${label}`).digest("hex") + "ab";
// 셈: ok·eq 한 번이 검사 하나다. 떨어져도 멈추지 않고 모아 두었다가 끝에 한꺼번에 보인다. check 는 그 안에서 난 예외(없는 값 읽기 등)도 실패 하나로 센다.
let checks = 0;
const failures = [];
const oneLine = (value) => String(value).replace(/\n/g, "⏎");
const ok = (condition, message) => { checks += 1; if (!condition) failures.push(oneLine(`[${MODE}] ${message}`)); };
const eq = (actual, expected, message) => ok(actual === expected, `${message} — 실제 ${JSON.stringify(actual)?.slice(0, 500)} / 바람 ${JSON.stringify(expected)?.slice(0, 500)}`);
const check = (fn, label) => { try { fn(); } catch (error) { checks += 1; failures.push(oneLine(`[${MODE}] ${label}: 예외 ${String(error?.message || error).slice(0, 400)}`)); } };

const NOTICE = "환급(돌려받은 돈)은 이 정산에서 빼지 않아요. 환급 미리보기는 웹 정산 화면에서 볼 수 있고, 일반 정산 금액과 완료 이력에는 반영하지 않습니다.";
const JOIN = { label: "나도 정산", action: "message", messageText: "나도 정산" };
const INVITE = { label: "다른 방에서도 쓰기", action: "invite" };
const INVITE_TITLE = "다른 모임 방에서도 쓸 수 있어요";
// V22.9.185: 단추는 이번 달도 달 이름으로 보낸다(달이 바뀐 뒤 누른 앞 답의 단추가 새 달을 완료로 묻지 않게). 아래 글의 [이번 달 …] 은 그 단추를 가리킨다.
const SETTLE_DONE = { label: "12월 정산 완료", action: "message", messageText: "12월 정산 완료" };
const UNSETTLED = { label: "12월 미정산 내역", action: "message", messageText: "12월 미정산 내역" };
// 재검토 P2-③·④: 들어왔을 때의 일만 말하고(‘눌러 … 들어오면’ — 눌러도 들어오지 못하는 사람이 있다), 달이 바뀐 뒤에 보낼 말에는 연도를 적는다(‘12월 정산’ 은 한 해 뒤 12월에 그해를 계산한다).
const SOLO_JOIN_LINE = "함께 쓴 분이 아래 ‘나도 정산’을 눌러 이 방 가계부에 들어오면, 이번 달 정산을 바로 나눠서 알려 드려요.";
const soloMonthLine = (month) => `달이 바뀐 뒤에는 ‘${Number(month.slice(0, 4))}년 ${Number(month.slice(5, 7))}월 정산’이라고 보내야 이 달을 계산해요.`;
const soloText = (month, amountLine, extra = []) => [`📊 ${month} 정산`, `${amountLine} 아직 혼자 쓰고 있어요.`, SOLO_JOIN_LINE, soloMonthLine(month), ...extra, "", `※ ${NOTICE}`].join("\n");
const ASK_HEAD = "수입인지 지출인지 헷갈려서 아직 저장하지 않았어요.";
const askText = (text) => `${ASK_HEAD}\n쓴 돈이면 ‘지출 ${text}’, 들어온 돈이면 ‘수입 ${text}’처럼 앞에 구분을 붙여 다시 보내 주세요.`;
const ONE_BY_ONE = "기록을 한 건씩, 앞에 ‘지출’ 이나 ‘수입’ 을 붙여 다시 보내 주세요.";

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
const payloadFor = (utterance, { user, room = "" }) => {
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  return { bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] };
};
// 가계부 번호(주소 속 household_id)는 픽스처가 그때그때 만든다 — 두 번 돌린 답을 견줄 때는 가린다.
const quickInvites = []; // 그 단추가 바로가기(quickReplies)에 실려 나간 답(있으면 안 된다 — 카드 단추로만 나간다)
const normIds = (text) => String(text).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>");
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). calls = 답 뒤의 일(waitUntil)까지 센 DB 호출 수, txWrites = 기록 표 쓰기.
async function say(fx, utterance, { user = BIN, room = "" } = {}) {
  clearGuards();
  wait(1 / 3);
  const jobs = [];
  let calls = 0, txWrites = 0;
  const restore = intercept(async ({ url, method }) => {
    if (url.pathname.startsWith("/rest/v1/")) calls += 1;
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
    for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  } finally { restore(); }
  let body = null;
  try { body = JSON.parse(raw); } catch (_) {}
  const outputs = body?.template?.outputs || [];
  const quick = body?.template?.quickReplies || [];
  const buttons = outputs.flatMap((o) => o?.textCard?.buttons || []);
  if (quick.some((q) => q?.action === "invite" || q?.label === "다른 방에서도 쓰기")) quickInvites.push(`${room ? "단톡방" : "1:1"} ‘${utterance}’`);
  const texts = outputs.map((o) => o?.simpleText?.text ?? o?.textCard?.description ?? "");
  return {
    raw, json: normIds(raw), body, outputs, quick, buttons, texts, text: texts.join("\n"), calls, txWrites,
    labels: buttons.map((b) => b.label),
    invites: [...buttons, ...quick].filter((b) => b?.action === "invite"),
    anyInvite: /"invite"|다른 방에서도 쓰기/.test(raw),
  };
}
const userByKey = (fx, key) => fx.db.users.find((row) => row.kakao_user_key === key);
const householdOf = (fx, key) => { const u = userByKey(fx, key); return u ? fx.db.household_members.find((r) => String(r.user_id) === String(u.id))?.household_id || "" : ""; };
const membersOf = (fx, hid) => new Set(fx.db.household_members.filter((r) => r.household_id === hid).map((r) => String(r.user_id))).size;
let txSeq = 0;
const addTx = (fx, { hid, user, date, amount, category = "외식", memo = "지어낸 기록", type = "expense" }) => {
  txSeq += 1;
  const row = { id: `tx-v176-${String(txSeq).padStart(5, "0")}`, household_id: hid, user_id: user, transaction_date: date, type, amount, category, memo, payment_method: "", source: "web", raw_text: memo, created_at: `${date}T01:00:00.000Z` };
  fx.db.transactions.push(row);
  return row;
};
const sha = (text) => crypto.createHash("sha256").update(String(text)).digest("hex");
const won = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
// 그 사람의 단계 상태(설정 줄 kakao_flow_v215:<사용자>:<방> 의 flow/step)와 열려 있는 수정 창의 기록 번호(kakao_edit_v4:…) — 단계가 실제로 열렸는지·닫혔는지를 저장된 값으로 본다.
const flowOf = (fx, key) => {
  const uid = String(userByKey(fx, key)?.id || "");
  const read = (row) => { try { return JSON.parse(String(row?.value || "{}")) || {}; } catch (_) { return {}; } };
  const state = read(fx.db.accountbook_settings.find((row) => String(row.key).startsWith(`kakao_flow_v215:${uid}:`)));
  const entry = fx.db.accountbook_settings.filter((row) => String(row.key).startsWith("kakao_edit_v4:")).map((row) => read(row).entryNo).find(Boolean) || "";
  return `${state.flow || "-"}/${state.step || "-"}${entry ? ` · 수정 ${entry}번` : ""}`;
};
// 장면의 시계: 앱의 ‘오늘’(withClock)과 Date.now()·인자 없는 new Date() 를 그날 한국 시각 정오에서 시작해 wait 로 앞으로만 보낸다. 장면이 끝나면 실제 시각으로 돌아온다.
// [상세 분석 보기] 의 간격(같은 사람·같은 가계부에 24시간)과 기록·정산 표시가 적힌 때가 Date.now() 로 재어지므로, 검사를 돌리는 날과 상관없이 앞뒤가 같아야 한다.
const RealDate = globalThis.Date;
let ahead = 0;
class SceneDate extends RealDate {
  constructor(...args) { super(...(args.length ? args : [SceneDate.now()])); }
  static now() { return RealDate.now() + ahead; }
}
const wait = (minutes) => { ahead += minutes * 60000; globalThis.__AB_QA_FIXED_NOW_MS += minutes * 60000; };
const NEXT_DAY = 25 * 60; // [상세 분석 보기] 가 다시 나갈 만큼(하루 넘게)
const scene = (task, { today = "2026-12-09", env = {} } = {}) => withClock(today, async () => {
  ahead = RealDate.parse(`${today}T12:00:00+09:00`) - RealDate.now();
  globalThis.Date = SceneDate;
  try {
    return await fixture(async (fx) => {
      resetIsolateState();
      fx.env.KAKAO_SKILL_SECRET = SECRET;
      Object.assign(fx.env, env);
      putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
      putSetting(fx, "kakao_selected_household_v2251:user-wifi", "house-home");
      try { return await task(fx); } finally { resetIsolateState(); }
    });
  } finally { globalThis.Date = RealDate; ahead = 0; }
});
const card = (reply, index = 0) => reply.outputs[index]?.textCard || null;
const sameJson = (actual, expected, message) => eq(JSON.stringify(actual), JSON.stringify(expected), message);

// ── A. 혼자 쓰는 방의 이번 달 정산 ──────────────────────────────────────────────────────────────────────────
await scene(async (fx) => {
  const room = hex("room-a"), A = hex("a-a"), B = hex("a-b");
  await say(fx, "점심 12000", { user: A, room });
  const hid = householdOf(fx, A);
  const solo = await say(fx, "정산", { user: A, room });
  const expected = [{ textCard: { description: soloText("2026-12", "이번 달 쓴 돈은 12,000원이에요."), buttons: [JOIN], buttonLayout: "vertical" } }];
  check(() => sameJson(solo.outputs, expected, "A 혼자 쓰는 방의 이번 달 정산: 카드 하나 — 새 글과 [나도 정산] 단추 하나"), "A solo");
  check(() => eq(card(solo)?.description, "📊 2026-12 정산\n이번 달 쓴 돈은 12,000원이에요. 아직 혼자 쓰고 있어요.\n함께 쓴 분이 아래 ‘나도 정산’을 눌러 이 방 가계부에 들어오면, 이번 달 정산을 바로 나눠서 알려 드려요.\n달이 바뀐 뒤에는 ‘2026년 12월 정산’이라고 보내야 이 달을 계산해요.\n\n※ 환급(돌려받은 돈)은 이 정산에서 빼지 않아요. 환급 미리보기는 웹 정산 화면에서 볼 수 있고, 일반 정산 금액과 완료 이력에는 반영하지 않습니다.", "A 혼자 쓰는 방의 글(글자 그대로): 들어왔을 때의 일만 말하고(‘눌러 … 들어오면’) 달이 바뀐 뒤에 보낼 말에 연도를 적는다"), "A solo literal");
  check(() => ok(!solo.quick.length && !solo.anyInvite && !solo.text.includes("@말해가계부") && !solo.text.includes(ROOM_MENTION_FOOTER), "A 혼자 쓰는 방의 답: 바로가기·‘다른 방에서도 쓰기’ 없음, 단추 이름(‘나도 정산’)에 봇 부르기를 붙이지 않고 끝 한 줄도 없다"), "A solo clean");
  check(() => ok(!/한 사람 몫|서로 주고받을 돈이 없어요|한 사람씩 보면|나눌 사람이 한 명뿐|이름을 정해 두면/.test(solo.text), "A 혼자 쓰는 방의 답: 예전의 한 사람 줄(주고받을 돈 없음·한 사람씩 보면·이름 안내)은 없다"), "A solo old lines");
  for (const ask of ["이번 달 정산", "12월 정산", "나도 정산"]) {
    const again = await say(fx, ask, { user: A, room });
    check(() => sameJson(again.outputs, expected, `A ‘${ask}’ 도 같은 답(혼자인 사람이 [나도 정산] 을 눌러도 같은 안내)`), `A solo ${ask}`);
    check(() => eq(again.calls, solo.calls, `A ‘${ask}’ 의 DB 호출 수 = ‘정산’`), `A solo calls ${ask}`);
  }
  check(() => eq(membersOf(fx, hid), 1, "A 여기까지 그 방 가계부의 사람은 하나"), "A members 1");
  // 다른 달(11월)은 예전 글·예전 단추 — ‘나도 11월 정산’ 은 정산으로 읽지 않으므로 그 달에는 [나도 정산] 을 달지 않는다.
  addTx(fx, { hid, user: userByKey(fx, A).id, date: "2026-11-20", amount: 30000 });
  const november = await say(fx, "11월 정산", { user: A, room });
  check(() => ok(november.text.startsWith("📊 2026-11 정산\n11월에 쓴 돈은 30,000원이에요. 나눌 사람이 한 명뿐이에요.\n\n💸 서로 주고받을 돈이 없어요.") && !november.text.includes("나도 정산") && !november.text.includes("아직 혼자"), `A 다른 달(11월)은 예전 글 그대로(${november.text.slice(0, 80)})`), "A november text");
  check(() => sameJson(november.buttons, [{ label: "11월 정산 완료", action: "message", messageText: "11월 정산 완료" }], "A 다른 달(11월)의 단추는 예전처럼 [11월 정산 완료] 하나"), "A november buttons");
  check(() => eq(november.calls, solo.calls, "A 이번 달 답의 DB 호출 수 = 다른 달(예전 길) 답"), "A november calls");
  // 같은 가계부를 1:1 채팅에서 물으면 예전 글(누를 사람이 없다) — 1:1 은 가계부를 고른 뒤에 답한다.
  const choose = await say(fx, "정산", { user: A });
  check(() => ok(choose.text.startsWith("카카오 챗봇 계정에서 사용할 가계부를 선택해 주세요.") && !choose.anyInvite, "A 1:1 은 먼저 가계부를 고르게 한다(예전 그대로)"), "A direct choose");
  await say(fx, "가계부 선택 1", { user: A });
  const direct = await say(fx, "정산", { user: A });
  check(() => ok(direct.text.startsWith("📊 2026-12 정산\n이번 달 쓴 돈은 12,000원이에요. 나눌 사람이 한 명뿐이에요.\n\n💸 서로 주고받을 돈이 없어요.") && !direct.text.includes("나도 정산") && !direct.text.includes("아직 혼자"), `A 같은 가계부를 1:1 에서 물으면 예전 글(${direct.text.slice(0, 80)})`), "A direct text");
  check(() => sameJson(direct.quick, [SETTLE_DONE], "A 1:1 의 바로가기는 예전처럼 [이번 달 정산 완료] 하나"), "A direct quick");
  // 일부만 정산한 달·모두 정산한 달(혼자).
  await say(fx, "이번 달 정산 완료", { user: A, room });
  await say(fx, "12월 1건 표시하기", { user: A, room });
  const allDone = await say(fx, "정산", { user: A, room });
  check(() => ok(allDone.outputs.length === 1 && !!allDone.outputs[0].simpleText && allDone.text.startsWith("📊 2026-12 정산\n이번 달 지출 1건 · 12,000원은 모두 정산 완료예요.") && !allDone.text.includes("나도 정산") && !allDone.anyInvite, `A 혼자 쓰는 방에서 모두 정산 완료한 달: 예전 글 말풍선 하나, 새 단추 없음(${allDone.text.slice(0, 70)})`), "A all done solo");
  await say(fx, "커피 3000", { user: A, room });
  const partly = await say(fx, "정산", { user: A, room });
  check(() => sameJson(partly.outputs, [{ textCard: { description: soloText("2026-12", "이번 달 아직 정산하지 않은 지출은 3,000원이에요.", ["정산 완료한 1건 · 12,000원은 빼고 계산했어요."]), buttons: [JOIN, UNSETTLED], buttonLayout: "vertical" } }], "A 일부만 정산한 달(혼자): ‘아직 정산하지 않은 지출은’ + 뺀 건수 줄 + [나도 정산]·[이번 달 미정산 내역]"), "A partly solo");
  // 둘째 사람이 [나도 정산] 을 누른다 → 그 방 가계부에 들어오고 둘이 나눈 정산이 곧바로 나온다.
  const joined = await say(fx, "나도 정산", { user: B, room });
  check(() => eq(membersOf(fx, hid), 2, "A 둘째 사람이 [나도 정산] 을 누르면 그 방 가계부의 사람이 둘이 된다"), "A join members");
  check(() => ok(joined.outputs.length === 2 && String(card(joined, 0)?.description || "").startsWith("이 방 가계부 ‘이 방의 공동 가계부’에 참여했어요.") && String(card(joined, 1)?.description || "").startsWith("📊 2026-12 정산\n이번 달 아직 정산하지 않은 지출 3,000원을 2명이 똑같이 나눴어요.\n한 사람 몫: 1,500원"), `A 둘째 사람의 답: 참여 알림 카드 + 둘이 나눈 정산(${joined.texts.map((t) => t.slice(0, 40)).join(" / ")})`), "A join reply");
  check(() => sameJson(card(joined, 1)?.buttons, [UNSETTLED, INVITE], "A 둘째 사람(구성원)의 정산 카드 단추: [이번 달 미정산 내역]·[다른 방에서도 쓰기]"), "A join buttons");
  check(() => ok(!joined.text.includes("아직 혼자") && !joined.labels.includes("나도 정산"), "A 둘이 된 뒤에는 혼자 쓰는 방의 글·단추가 나오지 않는다"), "A join no solo");
  const owner = await say(fx, "정산", { user: A, room });
  check(() => sameJson(owner.buttons, [SETTLE_DONE, UNSETTLED, INVITE], "A 둘이 된 뒤 소유자의 정산 단추: [이번 달 정산 완료]·[이번 달 미정산 내역]·[다른 방에서도 쓰기]"), "A owner buttons");
});
// 지출이 없는 방·수입만 있는 방: 예전의 빈 답.
await scene(async (fx) => {
  const room = hex("room-a-empty"), A = hex("a-empty");
  await say(fx, "수입 용돈 50000", { user: A, room });
  const empty = await say(fx, "정산", { user: A, room });
  check(() => ok(empty.text.includes("아직 정산할 지출이 없어요.") && !empty.text.includes("나도 정산") && !empty.text.includes("아직 혼자") && !empty.anyInvite, `A 지출이 없는 방(혼자): 예전의 빈 답(${empty.text.slice(0, 70)})`), "A empty");
  check(() => sameJson(empty.buttons, [{ label: "기록하기", action: "mention" }], "A 지출이 없는 방의 단추는 예전처럼 [기록하기] 하나"), "A empty buttons");
});
// 연결한 환불을 뺀 달(환불 연결을 켠 운영에서만 닿는다): 남는 지출이 있으면 새 글(뺀 금액도 그대로 적는다), 남는 지출이 없거나(0원) 환불이 더 많으면 예전 글 그대로.
for (const [name, refund, linkedTo] of [["일부", 5000, "this"], ["모두", 12000, "this"], ["더 많음", 50000, "before"]]) await scene(async (fx) => {
  const room = hex(`room-a-refund-${refund}`), A = hex(`a-refund-${refund}`);
  await say(fx, "점심 12000", { user: A, room });
  const hid = householdOf(fx, A), uid = userByKey(fx, A).id;
  if (linkedTo === "before") addTx(fx, { hid, user: uid, date: "2026-11-20", amount: 80000, category: "생활", memo: "지어낸 지난달 기록" });
  const expense = linkedTo === "before" ? fx.db.transactions.at(-1) : fx.db.transactions.find((row) => row.household_id === hid && row.type === "expense");
  addTx(fx, { hid, user: uid, date: "2026-12-08", amount: refund, category: "환급", memo: "환급", type: "income" });
  fx.db.accountbook_refund_links = [{ id: `link-v176-${refund}`, household_id: hid, expense_id: expense.id, refund_id: fx.db.transactions.at(-1).id, amount: refund, created_by: uid, created_at: "2026-12-08T02:00:00.000Z" }];
  const reply = await say(fx, "정산", { user: A, room });
  if (name === "일부") {
    check(() => sameJson(reply.outputs, [{ textCard: { description: ["📊 2026-12 정산", "이번 달 쓴 돈은 7,000원(환불 5,000원 뺌)이에요. 아직 혼자 쓰고 있어요.", SOLO_JOIN_LINE, soloMonthLine("2026-12"), "", "※ 연결한 환불 5,000원은 이 정산에서 뺐어요."].join("\n"), buttons: [JOIN], buttonLayout: "vertical" } }], "A 연결한 환불을 뺀 달(혼자·남는 지출 있음): 새 글에 뺀 금액을 그대로 적고 [나도 정산]"), "A refund partial");
    return;
  }
  const head = name === "모두" ? "📊 2026-12 정산\n이번 달 쓴 돈은 0원(환불 12,000원 뺌)이에요. 나눌 사람이 한 명뿐이에요.\n\n💸 서로 주고받을 돈이 없어요." : "📊 2026-12 정산\n이번 달 함께 쓴 돈에서 연결한 환불 50,000원을 빼면 남는 지출이 없어요(1명).\n연결한 환불이 지출보다 38,000원 많아요.\n\n💸 서로 주고받을 돈이 없어요.";
  check(() => ok(reply.text.startsWith(head) && !reply.text.includes("아직 혼자") && !reply.text.includes("나도 정산"), `A 연결한 환불을 빼면 남는 지출이 없는 달(혼자·${name}): 예전 글 그대로(${reply.text.slice(0, 120)})`), `A refund ${name}`);
  check(() => sameJson(reply.buttons, [SETTLE_DONE], `A 연결한 환불을 빼면 남는 지출이 없는 달(혼자·${name}): 단추도 예전처럼 [이번 달 정산 완료] 하나`), `A refund buttons ${name}`);
}, { env: { REFUND_LINKS_ENABLED: "1" } });
// [나도 정산] 으로 들어온 것 = ‘정산’ 으로 들어온 것(답·DB 호출 수).
{
  const run = (word) => scene(async (fx) => {
    const room = hex("room-a-join"), A = hex("a-join-a"), B = hex("a-join-b");
    await say(fx, "점심 12000", { user: A, room });
    return say(fx, word, { user: B, room });
  });
  const byButton = await run("나도 정산"), byWord = await run("정산");
  check(() => eq(byButton.json, byWord.json, "A [나도 정산] 으로 들어온 둘째 사람의 답 = ‘정산’ 으로 들어온 답(글자까지)"), "A join parity");
  check(() => eq(byButton.calls, byWord.calls, "A [나도 정산] 으로 들어온 요청의 DB 호출 수 = ‘정산’ 으로 들어온 요청"), "A join parity calls");
  check(() => sameJson(card(byButton, 1)?.buttons, [INVITE], "A 정산 표시가 없는 달에 들어온 둘째 사람의 정산 카드 단추: [다른 방에서도 쓰기] 하나"), "A join parity buttons");
}

// Codex 처음 검토 P1-1 · 재검토 P2-①·⑤(검사 지적 ⑥): 단계 도중에 [나도 정산] 을 눌러도 그 단계의 값으로 받지 않는다 — 단톡방에서는 ‘정산’ 을 보낸 것과 같은 길을 간다.
// 단계마다 본다: 그 단계가 실제로 열렸는가(단계의 질문 글·저장된 단계 상태) · 누른 요청과 그 뒤 ‘정산’ 의 답과 DB 호출 수가 ‘정산’ 을 친 것과 같은가 · 그 호출 수가 앞 판에서
// 같은 단계에 ‘정산’ 을 쳐서 잰 값인가(단추가 어느 단계에도 읽기를 더하지 않았다 — 예전에 단추 말을 단계 값으로 받던 답과 견주면 수가 다르지만 그것은 다른 답이다) ·
// 남는 값(이름·가계부·기록의 내용·단계 상태)이 같은가.
{
  // [이름, 여는 말, 마지막 여는 답의 글 머리, 열린 단계, 누른 뒤의 단계, 누른 요청의 DB 호출 수, 그 뒤 ‘정산’ 의 호출 수] — 어느 단계에서든 정산 답이 나온다
  const FLOWS = [
    ["이름 설정", ["이름설정"], "가계부에서 표시할 내 이름을 입력해 주세요.\n예: @말해가계부 민지, 엄마, 아빠", "member_alias/name", "-/-", 11, 10],
    ["가계부 만들기(이름 단계)", ["가계부만들기", "직접 입력"], "좋아요! 직접 입력 가계부를 만들게요.\n\n가계부 이름을 정해 주세요.\n예: @말해가계부 카카오사용자 가계부", "create_household/name", "-/-", 11, 10],
    ["예산 설정", ["예산설정"], "어떤 예산을 설정할까요?", "budget_setup/root", "-/-", 11, 10],
    // V22.9.185: ‘정산’ 이라는 분류가 없는 가계부에서는 분류 고르기 단계에서도 정산 답이 나온다(앞 판은 ‘카테고리를 찾지 못했어요’ — 두 번 보내면 멈췄다). 분류가 있는지 보느라 읽기가 더 든다.
    ["예산 분류 고르기", ["예산설정", "카테고리별 예산"], "예산을 설정할 카테고리를 선택해 주세요.", "budget_setup/category", "-/-", ABSENT ? 13 : 14, 10],
    ["가계부 전환", ["가계부전환"], "이 단톡방에 연결할 가계부를 선택해 주세요.\n1. 이 방의 공동 가계부 · 소유자\n", "household_choice/choose", "-/-", 11, 10],
    ["초대코드 참여", ["초대코드참여"], "초대코드를 입력해 주세요.\n예: @말해가계부 ABC123", "join_household/code", "-/-", 11, 10],
    // V22.9.179(답 줄이기): 수정 창 머리의 기록 줄이 ‘01번 점심 · 12,000원 · 외식’ 꼴이다.
    ["열린 수정 창", ["오늘 기록", "수정 01번"], "01번 점심 · 12,000원 · 외식\n무엇을 바꿀까요? 번호를 보내주세요. 예: @말해가계부 1\n", "-/- · 수정 01번", "-/- · 수정 01번", 10, 10],
  ];
  const kept = (fx, key) => ({
    aliases: JSON.stringify(fx.db.accountbook_settings.filter((row) => String(row.key).startsWith("member_aliases:")).map((row) => row.value)),
    households: fx.db.households.map((row) => String(row.name || "")).sort().join("|"),
    transactions: fx.db.transactions.map((row) => `${row.type} ${Number(row.amount)} ${row.transaction_date} ${row.category} ${row.memo}`).join(" | "),
    flow: flowOf(fx, key),
  });
  for (const [name, opens, question, openedFlow, tappedFlow, tapCalls, nextCalls] of FLOWS) {
    const run = (word) => scene(async (fx) => {
      const room = hex("room-a-flow"), A = hex("a-flow");
      await say(fx, "점심 12000", { user: A, room });
      const solo = await say(fx, "정산", { user: A, room });
      const opened = [];
      for (const open of opens) opened.push(await say(fx, open, { user: A, room }));
      const openedNow = flowOf(fx, A);
      const tap = await say(fx, word, { user: A, room });
      const tapped = kept(fx, A);
      const next = await say(fx, "정산", { user: A, room });
      return { solo, opened, openedNow, tap, tapped, next, after: kept(fx, A) };
    });
    const byButton = await run("나도 정산"), byWord = await run("정산");
    check(() => ok(byButton.opened.at(-1).text.startsWith(question) && byButton.openedNow === openedFlow, `A ${name} 단계가 열린다 — 그 단계의 질문 글과 저장된 단계 상태(${byButton.opened.at(-1).text.slice(0, 50)} · ${byButton.openedNow})`), `A flow open ${name}`);
    check(() => eq(byButton.tap.json, byWord.tap.json, `A ${name} 단계에서 [나도 정산] 의 답 = ‘정산’ 의 답(글자까지)`), `A flow tap ${name}`);
    check(() => eq(byButton.next.json, byWord.next.json, `A ${name} 단계에서 [나도 정산] 뒤에 이어 보낸 말의 답 = ‘정산’ 뒤의 답`), `A flow next ${name}`);
    check(() => eq(`${byButton.tap.calls}/${byButton.next.calls}`, `${byWord.tap.calls}/${byWord.next.calls}`, `A ${name} 단계에서 [나도 정산] 의 DB 호출 수 = ‘정산’`), `A flow calls ${name}`);
    check(() => eq(`${byButton.tap.calls}/${byButton.next.calls}`, `${tapCalls}/${nextCalls}`, `A ${name} 단계에서 [나도 정산] 과 그 뒤 ‘정산’ 의 DB 호출 수 = 앞 판에서 그 단계에 ‘정산’ 을 쳐서 잰 값`), `A flow pinned calls ${name}`);
    check(() => sameJson(byButton.tapped, byWord.tapped, `A ${name} 단계에서 [나도 정산] 뒤에 남는 값(이름·가계부·기록의 내용·단계 상태) = ‘정산’ 뒤`), `A flow state ${name}`);
    check(() => sameJson(byButton.after, byWord.after, `A ${name} 단계에서 [나도 정산] 과 ‘정산’ 을 이어 보낸 뒤에 남는 값도 같다`), `A flow state after ${name}`);
    check(() => eq(byButton.tapped.flow, tappedFlow, `A ${name} 단계에서 [나도 정산] 뒤의 단계 상태`), `A flow after tap ${name}`);
    check(() => ok(!byButton.tapped.aliases.includes("나도 정산") && !byButton.tapped.households.includes("나도 정산") && !byButton.tapped.transactions.includes("나도 정산") && !/내 이름을|가계부를 만들었|이름으로 바꿨|가계부 이름:/.test(byButton.tap.text), `A ${name} 단계에서 [나도 정산] 이 이름·가계부 이름·기록 내용으로 저장되지 않는다(${byButton.tapped.aliases.slice(0, 60)} · ${byButton.tapped.households})`), `A flow not saved ${name}`);
    check(() => sameJson(byButton.tap.outputs, byButton.solo.outputs, `A ${name} 단계에서 [나도 정산]: 정산 답이 나온다`), `A flow settle ${name}`);
  }
  // 재검토 P2-⑤: ‘정산’ 이라는 분류가 있는 방의 분류별 예산 단계만은 예전부터 ‘정산’ 을 그 분류를 고른 말로 받는다 — 단추의 말도 ‘정산’ 을 친 것과 똑같이 받는다(그 뒤의 금액 단계).
  {
    const run = (word) => scene(async (fx) => {
      const room = hex("room-a-flow-cat"), A = hex("a-flow-cat");
      await say(fx, "점심 12000", { user: A, room });
      const hid = householdOf(fx, A);
      if (ABSENT) putSetting(fx, `custom_categories:${hid}`, JSON.stringify([{ id: "settings_v176_0", household_id: hid, name: "정산", type: "expense", sort_order: 100, keywords: [], created_at: "2026-12-01T00:00:00Z" }]));
      else fx.db.accountbook_categories.push({ id: "cat-v176-settle", household_id: hid, name: "정산", type: "expense", sort_order: 100, created_at: "2026-12-01T00:00:00Z" });
      await say(fx, "예산설정", { user: A, room });
      await say(fx, "카테고리별 예산", { user: A, room });
      const tap = await say(fx, word, { user: A, room });
      return { tap, flow: flowOf(fx, A) };
    });
    const byButton = await run("나도 정산"), byWord = await run("정산");
    check(() => ok(byWord.tap.text.startsWith("정산 예산을 얼마로 설정할까요?") && byWord.flow === "budget_setup/amount", `A ‘정산’ 분류가 있는 방의 분류별 예산 단계에서 ‘정산’: 그 분류를 고른 말로 받는다(앞 판 그대로 — ${byWord.tap.text.slice(0, 30)} · ${byWord.flow})`), "A flow category named word");
    check(() => ok(byButton.tap.json === byWord.tap.json && byButton.flow === byWord.flow && byButton.tap.calls === byWord.tap.calls, `A 그 단계에서 [나도 정산] 도 ‘정산’ 을 친 것과 같다(답·단계·DB 호출 수 — ${byButton.tap.text.slice(0, 30)} · ${byButton.flow} · ${byButton.tap.calls})`), "A flow category named button");
    check(() => eq(byWord.tap.calls, ABSENT ? 9 : 10, "A 그 단계의 DB 호출 수 = 앞 판에서 잰 값"), "A flow category named calls");
  }
  // 비슷한 말은 단추의 말이 아니다 — 그 단계가 받는다. 이름 설정 단계는 기간 낱말로 시작하는 정산 말을 조회로 보는데, 글이 달이 바뀐 뒤에 보내라고 적는 말(‘2026년 12월 정산’)도
  // 그렇게 본다(재검토 P2-④ 의 뒤처리 — 앞 판은 연도를 붙인 말을 이름으로 저장했다). 연도를 붙인 다른 말(‘2026년 12월 내역’·‘2026년 12월 지출’)은 앞 판처럼 이름으로 받는다(넓히지 않았다).
  // 가계부 이름 단계는 앞 판처럼 그 말을 가계부 이름으로 받아 만들기 전에 한 번 더 묻는다(알고 남김).
  await scene(async (fx) => {
    const room = hex("room-a-flow-near"), A = hex("a-flow-near");
    await say(fx, "점심 12000", { user: A, room });
    const solo = await say(fx, "정산", { user: A, room });
    const aliases = () => JSON.stringify(fx.db.accountbook_settings.filter((row) => String(row.key).startsWith("member_aliases:")).map((row) => row.value));
    const households = () => fx.db.households.map((row) => String(row.name || "")).sort().join("|");
    for (const word of ["2026년 12월 정산", "12월 정산", "이번 달 정산"]) {
      await say(fx, "이름설정", { user: A, room });
      const before = aliases();
      const reply = await say(fx, word, { user: A, room });
      check(() => ok(reply.json === solo.json && aliases() === before && flowOf(fx, A) === "-/-", `A 이름 설정 단계의 ‘${word}’: 이름으로 저장하지 않고 정산 답이 나온다(${reply.text.slice(0, 40)} · ${flowOf(fx, A)})`), `A flow name ${word}`);
    }
    for (const word of ["나도정산", "2026년 12월 정산"]) {
      await say(fx, "가계부만들기", { user: A, room });
      await say(fx, "직접 입력", { user: A, room });
      const before = households();
      const reply = await say(fx, word, { user: A, room });
      check(() => ok(reply.text.startsWith(`가계부 이름: ${word}\n이 이름으로 만들까요?`) && households() === before && flowOf(fx, A) === "create_household/confirm_name", `A 가계부 이름 단계의 ‘${word}’ 은 앞 판처럼 그 단계가 받는다(만들기 전에 한 번 더 묻는다)(${reply.text.slice(0, 50)} · ${flowOf(fx, A)})`), `A flow household ${word}`);
      await say(fx, "취소", { user: A, room });
    }
    for (const word of ["나도정산", "2026년생 민지", "2026년 12월 내역", "2026년 12월 지출"]) {
      await say(fx, "이름설정", { user: A, room });
      const reply = await say(fx, word, { user: A, room });
      check(() => ok(reply.text.startsWith(`✅ 이 가계부에서 내 이름을 ‘${word}’`) && aliases().includes(word), `A 이름 설정 단계의 ‘${word}’ 은 예전처럼 이름으로 받는다(${reply.text.slice(0, 50)})`), `A flow name saved ${word}`);
    }
  });
  // 1:1 채팅은 그대로다: 1:1 의 이름 설정 단계는 받은 말을 이름으로 받는다(누를 단추가 없다). 단톡방에서 이름을 바꾸는 말(‘내 이름 민지’)과 직접 친 정산 말도 예전 그대로다.
  await scene(async (fx) => {
    await say(fx, "이름설정", { user: BIN });
    const direct = await say(fx, "나도 정산", { user: BIN });
    check(() => ok(direct.text.includes("‘나도 정산’") && !direct.text.startsWith("📊"), `A 1:1 의 이름 설정 단계에서 ‘나도 정산’ 은 예전처럼 그 단계가 받는다(${direct.text.slice(0, 50)})`), "A flow direct");
    // 1:1 의 이름 설정 단계도 연도를 붙인 달 정산 말은 조회로 본다(단톡방과 같은 판정 — 앞 판은 이름으로 저장했다). 연도를 붙인 다른 말은 앞 판처럼 이름으로 받는다.
    const plainYear = await say(fx, "2026년 12월 정산", { user: BIN });
    await say(fx, "이름설정", { user: BIN });
    const stepYear = await say(fx, "2026년 12월 정산", { user: BIN });
    check(() => ok(stepYear.json === plainYear.json && stepYear.text.startsWith("📊 2026-12 정산") && flowOf(fx, BIN) === "-/-", `A 1:1 의 이름 설정 단계에서 ‘2026년 12월 정산’: 이름으로 저장하지 않고 그 달 정산 답이 나온다(${stepYear.text.slice(0, 40)} · ${flowOf(fx, BIN)})`), "A flow direct year settle");
    await say(fx, "이름설정", { user: BIN });
    const stepOther = await say(fx, "2026년 12월 내역", { user: BIN });
    check(() => ok(stepOther.text.startsWith("✅ 이 가계부에서 내 이름을 ‘2026년 12월 내역’"), `A 1:1 의 이름 설정 단계에서 ‘2026년 12월 내역’ 은 앞 판처럼 이름으로 받는다(${stepOther.text.slice(0, 50)})`), "A flow direct year other");
    const room = hex("room-a-flow-name"), A = hex("a-flow-name");
    await say(fx, "점심 12000", { user: A, room });
    const solo = await say(fx, "정산", { user: A, room });
    for (const typed of ["나도정산", "나도 정산해줘", "나도 정산 ", "내 이름 나도 정산"]) {
      const reply = await say(fx, typed, { user: A, room });
      check(() => eq(reply.json, solo.json, `A 단톡방에서 직접 친 ‘${typed}’ 은 예전처럼 정산 답`), `A flow typed ${typed}`);
    }
    const named = await say(fx, "내 이름 민지", { user: A, room });
    check(() => ok(named.text.includes("민지") && !named.text.startsWith("📊") && JSON.stringify(fx.db.accountbook_settings.filter((row) => String(row.key).startsWith("member_aliases:")).map((row) => row.value)).includes("민지"), `A 단톡방의 ‘내 이름 민지’ 는 예전처럼 이름을 바꾼다(${named.text.slice(0, 50)})`), "A flow room rename");
  });
}
// Codex 처음 검토 P2-1 · 재검토 P2-③: 조회 전용·이용 제한·승인 대기 구성원이 있는 가계부는 나누는 사람이 한 명이어도 예전 글·예전 단추 그대로다 — 승인 대기 가운데 나갔던 사람은
// 눌러도 들어오지 못하는데 구성원 목록만으로는 가를 수 없다. 나간 적 없는 승인 대기 구성원은 이 방에서 부르면 들어오므로 ‘나도 정산’ 을 보내면 둘이 나눈 정산이 나온다.
// 구성원 목록에 없는 나갔던 사람은 알 수 없다(알고 남김): 새 글과 단추가 나가고, 그 사람이 눌러도 들어오지 못한다 — 그래서 글은 ‘눌러 … 들어오면’ 으로 들어왔을 때의 일만 말한다.
for (const role of ["viewer", "blocked", "pending", "pending-departed", "departed"]) await scene(async (fx) => {
  const room = hex(`room-a-role-${role}`), A = hex(`a-role-${role}-a`), B = hex(`a-role-${role}-b`);
  await say(fx, "점심 12000", { user: A, room });
  await say(fx, "시작", { user: B, room });
  const hid = householdOf(fx, A), other = String(userByKey(fx, B).id);
  check(() => eq(membersOf(fx, hid), 2, `A(${role}) 둘째 사람이 그 방 가계부에 들어와 있다`), `A role members ${role}`);
  const roles = () => fx.db.household_members.filter((row) => row.household_id === hid).map((row) => String(row.role)).sort().join("·");
  if (role === "departed") fx.db.household_members = fx.db.household_members.filter((row) => !(row.household_id === hid && String(row.user_id) === other));
  else for (const row of fx.db.household_members) if (row.household_id === hid && String(row.user_id) === other) row.role = role.split("-")[0];
  if (role.endsWith("departed")) putSetting(fx, `kakao_group_departed_v22931:${sha(other)}`, JSON.stringify({ version: 1, households: { [sha(hid)]: true } }));
  const owner = await say(fx, "정산", { user: A, room });
  const tapped = await say(fx, "나도 정산", { user: B, room });
  const after = await say(fx, "정산", { user: A, room });
  const OLD = "📊 2026-12 정산\n이번 달 쓴 돈은 12,000원이에요. 나눌 사람이 한 명뿐이에요.\n\n💸 서로 주고받을 돈이 없어요.";
  if (role === "departed") {
    check(() => sameJson(owner.outputs, [{ textCard: { description: soloText("2026-12", "이번 달 쓴 돈은 12,000원이에요."), buttons: [JOIN], buttonLayout: "vertical" } }], "A(departed) 나갔던 사람은 구성원 목록에 없어 알 수 없다: 새 글과 [나도 정산](알고 남김)"), "A role departed solo");
    check(() => ok(tapped.text.startsWith("이 가계부에서 나간 이력이 있어 이 방에서 기록을 보내도 자동으로 참여하지 않아요.\n다시 참여하려면 개인 대화에서 초대코드를 사용해 주세요.") && !tapped.labels.includes("나도 정산") && roles() === "owner", `A(departed) 나갔던 사람이 [나도 정산] 을 누르면 들어오지 못하고 초대코드 안내가 나온다(${tapped.text.slice(0, 60)} · ${roles()})`), "A role departed tap");
    check(() => eq(after.json, owner.json, "A(departed) 그 뒤 소유자의 정산 답은 그대로"), "A role departed after");
    return;
  }
  check(() => ok(owner.text.startsWith(OLD) && !owner.text.includes("아직 혼자") && !owner.text.includes("나도 정산"), `A(${role}) 구성원이 더 있는 방: 예전 글 그대로(${owner.text.slice(0, 70)})`), `A role text ${role}`);
  check(() => sameJson(owner.buttons, [SETTLE_DONE], `A(${role}) 단추도 예전처럼 [이번 달 정산 완료] 하나 — [나도 정산] 을 달지 않는다`), `A role buttons ${role}`);
  if (role === "pending") {
    check(() => ok(String(card(tapped, 1)?.description || "").startsWith("📊 2026-12 정산\n이번 달 함께 쓴 돈 12,000원을 2명이 똑같이 나눴어요.") && !tapped.labels.includes("나도 정산") && roles() === "member·owner", `A(pending) 나간 적 없는 승인 대기 구성원이 ‘나도 정산’ 을 보내면 들어오고 둘이 나눈 정산이 나온다(${tapped.text.slice(0, 60)} · ${roles()})`), "A role pending tap");
    check(() => ok(after.text.includes("2명이 똑같이 나눴어요") && !after.text.includes("아직 혼자") && JSON.stringify(after.buttons) === JSON.stringify([SETTLE_DONE, INVITE]), `A(pending) 그 뒤 소유자의 정산도 둘이 나눈 답(${JSON.stringify(after.labels)})`), "A role pending after");
    return;
  }
  if (role === "pending-departed") check(() => ok(tapped.text.startsWith("이 방 가계부 참여 승인을 기다리는 중이에요.\n이 가계부에서 나간 이력이 있어 기록을 보내도 자동으로 참여하지 않아요.\n소유자·관리자가 승인해야 기록할 수 있어요.") && roles() === "owner·pending", `A(pending-departed) 나갔던 승인 대기 구성원은 눌러도 들어오지 못한다(${tapped.text.slice(0, 60)} · ${roles()})`), "A role pending departed tap");
  check(() => ok(!tapped.labels.includes("나도 정산") && !tapped.text.includes("아직 혼자") && !tapped.anyInvite, `A(${role}) 그 구성원이 ‘나도 정산’ 을 보내도 [나도 정산] 안내가 되풀이되지 않는다(${tapped.text.slice(0, 50)})`), `A role tap ${role}`);
  check(() => eq(after.json, owner.json, `A(${role}) 그 뒤 소유자의 정산 답은 그대로`), `A role after ${role}`);
});
// Codex 처음 검토 P2-3 · 재검토 P2-④: 단추는 누른 때의 이번 달을 계산한다 — 글이 그것을 알리고, 달이 바뀐 뒤에는 글에 적힌 말(‘2026년 12월 정산’)이 그 달을 둘로 나눠 준다.
// 연도를 적지 않은 ‘12월 정산’ 은 한 해 뒤 12월에는 그해 12월을 계산하므로(앞 판 그대로) 글은 연도까지 적는다.
await scene(async (fx) => {
  const room = hex("room-a-month"), A = hex("a-month-a"), B = hex("a-month-b");
  await say(fx, "점심 3000", { user: A, room });
  const hid = householdOf(fx, A);
  const solo = await say(fx, "정산", { user: A, room });
  check(() => sameJson(solo.outputs, [{ textCard: { description: soloText("2026-12", "이번 달 쓴 돈은 3,000원이에요."), buttons: [JOIN], buttonLayout: "vertical" } }], "A 12월 31일의 혼자 정산: 새 글(달이 바뀐 뒤에 보낼 말 ‘2026년 12월 정산’ 을 적는다)과 [나도 정산]"), "A month solo");
  check(() => ok(solo.text.includes("이번 달 정산을 바로 나눠서 알려 드려요.") && solo.text.includes("달이 바뀐 뒤에는 ‘2026년 12월 정산’이라고 보내야 이 달을 계산해요."), "A 혼자 정산 글: 이번 달 정산임과 달이 바뀐 뒤에 보낼 말(연도까지)을 적는다"), "A month lines");
  wait(24 * 60);
  const tapped = await say(fx, "나도 정산", { user: B, room });
  check(() => eq(membersOf(fx, hid), 2, "A 달이 바뀐 뒤 [나도 정산] 을 눌러도 그 방 가계부에는 들어온다"), "A month join");
  check(() => ok(String(card(tapped, 1)?.description || "").startsWith("📊 2027-01 정산\n가계부: 이 방의 공동 가계부\n\n아직 정산할 지출이 없어요."), `A 달이 바뀐 뒤 누른 [나도 정산] 은 누른 때의 달(1월)을 계산한다(${String(card(tapped, 1)?.description || tapped.text).slice(0, 60)})`), "A month tapped");
  const DECEMBER = "📊 2026-12 정산\n2026년 12월에 함께 쓴 돈 3,000원을 2명이 똑같이 나눴어요.\n한 사람 몫: 1,500원";
  const asked = await say(fx, "2026년 12월 정산", { user: B, room }), short = await say(fx, "12월 정산", { user: B, room });
  check(() => ok(asked.text.startsWith(DECEMBER), `A 글에 적힌 ‘2026년 12월 정산’ 을 보내면 그 달을 둘로 나눈다(${asked.text.slice(0, 70)})`), "A month asked");
  check(() => eq(short.json, asked.json, "A 이듬해 1월에는 ‘12월 정산’ 도 같은 답이다(지난 12월)"), "A month short january");
  // 한 해 뒤 12월: 연도 없는 말은 그해 12월을 계산하고(앞 판 그대로), 글에 적힌 말은 여전히 그 달을 계산한다. 그다음 1월에도.
  wait(340 * 24 * 60);
  const nextShort = await say(fx, "12월 정산", { user: B, room }), nextAsked = await say(fx, "2026년 12월 정산", { user: B, room });
  check(() => ok(nextShort.text.startsWith("📊 2027-12 정산\n") && nextShort.text.includes("아직 정산할 지출이 없어요."), `A 한 해 뒤 12월의 ‘12월 정산’ 은 그해 12월을 계산한다(${nextShort.text.slice(0, 50)})`), "A month next year short");
  check(() => ok(nextAsked.text.startsWith(DECEMBER), `A 한 해 뒤 12월에도 ‘2026년 12월 정산’ 은 그 달을 계산한다(${nextAsked.text.slice(0, 70)})`), "A month next year asked");
  wait(40 * 24 * 60);
  const later = await say(fx, "2026년 12월 정산", { user: B, room });
  check(() => ok(later.text.startsWith(DECEMBER), `A 그다음 1월에도 ‘2026년 12월 정산’ 은 그 달을 계산한다(${later.text.slice(0, 70)})`), "A month later asked");
}, { today: "2026-12-31" });
// 한 자리 달: 글에 적는 말은 ‘2027년 1월 정산’ 이고(‘01월’ 이 아니다), 달이 바뀐 뒤 그 말을 보내면 그 달을 계산한다.
await scene(async (fx) => {
  const room = hex("room-a-jan"), A = hex("a-jan"), B = hex("b-jan");
  await say(fx, "점심 12000", { user: A, room });
  const solo = await say(fx, "정산", { user: A, room });
  check(() => eq(solo.text, soloText("2027-01", "이번 달 쓴 돈은 12,000원이에요."), "A 1월의 혼자 정산 글"), "A january text");
  check(() => ok(solo.text.includes("달이 바뀐 뒤에는 ‘2027년 1월 정산’이라고 보내야 이 달을 계산해요."), `A 한 자리 달은 ‘2027년 1월 정산’ 으로 적는다(${solo.text.slice(0, 160)})`), "A january word");
  await wait(31 * 24 * 60);
  const asked = await say(fx, "2027년 1월 정산", { user: B, room });
  check(() => ok(asked.text.includes("📊 2027-01 정산\n1월에 함께 쓴 돈 12,000원을 2명이 똑같이 나눴어요.\n한 사람 몫: 6,000원"), `A 달이 바뀐 뒤 ‘2027년 1월 정산’ 을 보내면 그 달을 둘로 나눈다(${asked.text.slice(0, 120)})`), "A january asked");
}, { today: "2027-01-05" });
// 재검토 P3-① · 검사 지적 ⑤: 혼자 정산 글이 가장 길 때 — 일부 정산 + 정산한 뒤 금액이 바뀐 기록 + 지출자 미지정(+ 연결한 환불 + 원래 지출을 고르지 않은 환급). 줄마다 그대로 견준다.
// 환불 연결을 켜지 않은 운영에서는 천만 원대 금액까지 카드 한 장에 담기고(400자 안), 환불 줄까지 붙어 한도를 넘으면 글 말풍선 뒤 ‘골라 주세요’ 카드에 두 단추가 그대로 달린다.
for (const refundOn of [false, true]) for (const amount of [1000, 1234000, 10000000]) await scene(async (fx) => {
  const room = hex(`room-a-longest-${amount}-${refundOn}`), A = hex(`a-longest-${amount}-${refundOn}`);
  await say(fx, "점심 1000", { user: A, room });
  const hid = householdOf(fx, A), uid = userByKey(fx, A).id;
  fx.db.transactions.at(-1).amount = amount;
  const second = addTx(fx, { hid, user: uid, date: "2026-12-08", amount });
  await say(fx, "이번 달 정산 완료", { user: A, room });
  const marked = await say(fx, "12월 2건 표시하기", { user: A, room });
  second.amount = amount + 1; // 정산한 뒤 금액이 바뀐 기록
  const open = addTx(fx, { hid, user: uid, date: "2026-12-08", amount: amount * 2 });
  addTx(fx, { hid, user: null, date: "2026-12-08", amount });
  if (refundOn) {
    const refund = addTx(fx, { hid, user: uid, date: "2026-12-08", amount, category: "환급", memo: "환급", type: "income" });
    fx.db.accountbook_refund_links = [{ id: `link-v176-longest-${amount}`, household_id: hid, expense_id: open.id, refund_id: refund.id, amount, created_by: uid, created_at: "2026-12-08T02:00:00.000Z" }];
    addTx(fx, { hid, user: uid, date: "2026-12-08", amount: 3000, category: "환급", memo: "환급", type: "income" });
  }
  const reply = await say(fx, "정산", { user: A, room });
  const name = `환불 연결 ${refundOn ? "켬" : "끔"} · ${won(amount)}원`;
  const expected = [
    "📊 2026-12 정산", `이번 달 아직 정산하지 않은 지출은 ${refundOn ? `${won(amount)}원(환불 ${won(amount)}원 뺌)` : `${won(amount * 2)}원`}이에요. 아직 혼자 쓰고 있어요.`, SOLO_JOIN_LINE, soloMonthLine("2026-12"),
    `정산 완료한 1건 · ${won(amount)}원은 빼고 계산했어요.`, `정산한 뒤 금액이나 지출자가 바뀐 1건 · ${won(amount + 1)}원은 계산에 넣지 않았어요. 웹 거래 내역에서 확인해 주세요.`, `지출자 미지정 ${won(amount)}원은 정산에서 제외했어요.`, "",
    ...(refundOn ? [`※ 연결한 환불 ${won(amount)}원은 이 정산에서 뺐어요.`, "※ 원래 지출을 고르지 않은 환급 1건은 빼지 않았어요. 웹 정산 화면에서 고를 수 있어요."] : [`※ ${NOTICE}`]),
  ].join("\n");
  check(() => ok(marked.text.startsWith("✅ 이번 달 지출 2건"), `A 가장 긴 혼자 정산 글(${name}): 두 건을 정산 완료로 표시해 둔다(${marked.text.slice(0, 40)})`), `A longest marked ${refundOn} ${amount}`);
  check(() => eq(reply.texts[0], expected, `A 가장 긴 혼자 정산 글(${name}): 줄마다 그대로`), `A longest text ${refundOn} ${amount}`);
  const fits = expected.length <= 400;
  check(() => eq(fits, !(refundOn && amount >= 1234000), `A 가장 긴 혼자 정산 글(${name})이 카드 한도(400자) 안인가(${expected.length}자)`), `A longest fits ${refundOn} ${amount}`);
  if (fits) check(() => sameJson(reply.outputs, [{ textCard: { description: expected, buttons: [JOIN, UNSETTLED], buttonLayout: "vertical" } }], `A 가장 긴 혼자 정산 글(${name}): 카드 한 장에 글과 두 단추`), `A longest card ${refundOn} ${amount}`);
  else check(() => sameJson(reply.outputs, [{ simpleText: { text: expected } }, { textCard: { title: "골라 주세요", buttons: [JOIN, UNSETTLED], buttonLayout: "vertical" } }], `A 가장 긴 혼자 정산 글(${name}): 한도를 넘으면 글 말풍선은 그대로, 두 단추는 뒤의 ‘골라 주세요’ 카드에`), `A longest split ${refundOn} ${amount}`);
}, { env: refundOn ? { REFUND_LINKS_ENABLED: "1" } : {} });

// ── B. ‘다른 방에서도 쓰기’ ───────────────────────────────────────────────────────────────────────────────
// 둘이 나누는 방: 글이 카드에 담기는 길이 — 한 카드에 단다.
await scene(async (fx) => {
  const room = hex("room-b2"), A = hex("b2-a"), B = hex("b2-b");
  await say(fx, "점심 12000", { user: A, room });
  await say(fx, "빵 5000", { user: B, room });
  const hid = householdOf(fx, A);
  const owner = await say(fx, "정산", { user: A, room }), member = await say(fx, "정산", { user: B, room });
  check(() => ok(owner.outputs.length === 1 && !card(owner).title && card(owner).description.startsWith("📊 2026-12 정산\n이번 달 함께 쓴 돈 17,000원을 2명이 똑같이 나눴어요."), `B 둘이 나누는 방(소유자): 카드 하나(${owner.text.slice(0, 60)})`), "B owner card");
  check(() => sameJson(owner.buttons, [SETTLE_DONE, INVITE], "B 소유자의 단추: [이번 달 정산 완료] 뒤에 [다른 방에서도 쓰기]"), "B owner buttons");
  check(() => ok(member.outputs.length === 1 && !card(member).title && card(member).description === card(owner).description, "B 구성원의 답: 같은 글의 카드 하나"), "B member card");
  check(() => sameJson(member.buttons, [INVITE], "B 구성원의 단추: [다른 방에서도 쓰기] 하나(정산 완료 단추는 소유자·관리자만)"), "B member buttons");
  check(() => ok(member.invites.length === 1 && Object.keys(member.invites[0]).join(",") === "label,action" && [...INVITE.label].length <= 14, "B 단추는 이름(14자 안)과 action 만 가진다(보낼 글·주소 없음)"), "B button shape");
  // 그 단추만 떼면 앞 판의 답 모양: 소유자 = [이번 달 정산 완료] 카드, 구성원 = 글 말풍선.
  check(() => sameJson(JSON.parse(withoutInviteButtonV229176(owner.raw)).template.outputs, [{ textCard: { description: card(owner).description, buttons: [SETTLE_DONE], buttonLayout: "vertical" } }], "B 소유자 답에서 그 단추만 떼면 [이번 달 정산 완료] 카드"), "B owner stripped");
  check(() => sameJson(JSON.parse(withoutInviteButtonV229176(member.raw)).template.outputs, [{ simpleText: { text: card(member).description } }], "B 구성원 답에서 그 단추만 떼면 글 말풍선 하나"), "B member stripped");
  // 요약: [상세 분석 보기] 가 나가는 답(그 사람·가계부에 24시간에 한 번)에만, 그 기간에 지출을 적은 사람이 둘 이상일 때.
  const summary = await say(fx, "이번 달 요약", { user: A, room });
  check(() => ok(summary.outputs.length === 1 && summary.buttons.length === 2 && summary.buttons[0].action === "webLink" && summary.buttons[0].label === "상세 분석 보기" && JSON.stringify(summary.buttons[1]) === JSON.stringify(INVITE), `B 요약 답(지출자 둘·[상세 분석 보기] 있음): 그 뒤에 [다른 방에서도 쓰기](${JSON.stringify(summary.labels)})`), "B summary invite");
  check(() => ok(card(summary).description.startsWith("📊 이번 달 요약\n가계부: 이 방의 공동 가계부\n지출: 17,000원 · 2건"), `B 요약 답의 글은 그대로(${summary.text.slice(0, 60)})`), "B summary text");
  const summaryAgain = await say(fx, "이번 달 요약", { user: A, room });
  check(() => ok(summaryAgain.outputs.length === 1 && !!summaryAgain.outputs[0].simpleText && !summaryAgain.buttons.length && !summaryAgain.anyInvite && summaryAgain.text === card(summary).description, "B 곧바로 다시 물은 요약([상세 분석 보기] 가 쉬는 동안): 글 말풍선 하나, 단추 없음"), "B summary cooldown");
  check(() => eq(summaryAgain.calls, summary.calls - 1, `B 곧바로 다시 물은 요약의 DB 호출 수 = 첫 요약보다 한 번 적다([상세 분석 보기] 를 낸 때를 적는 한 번 — ${summary.calls} · 다시 ${summaryAgain.calls})`), "B summary calls");
  const summaryMember = await say(fx, "이번 달 요약", { user: B, room });
  check(() => sameJson(summaryMember.labels, ["상세 분석 보기", "다른 방에서도 쓰기"], "B 다른 구성원의 첫 요약에도 두 단추"), "B summary member");
  // 지난주 요약(11/30~12/6): 그 주에 둘이 지출을 적었을 때.
  addTx(fx, { hid, user: userByKey(fx, A).id, date: "2026-12-02", amount: 20000 });
  addTx(fx, { hid, user: userByKey(fx, B).id, date: "2026-12-03", amount: 7000, category: "카페/간식" });
  wait(NEXT_DAY);
  const week = await say(fx, "지난주 요약", { user: A, room });
  check(() => ok(week.text.startsWith("📊 지난주 요약 (11/30~12/6)") && JSON.stringify(week.labels) === JSON.stringify(["상세 분석 보기", "다른 방에서도 쓰기"]), `B 지난주 요약(지출자 둘·[상세 분석 보기] 있음)에도 그 단추(${week.text.slice(0, 40)} · ${JSON.stringify(week.labels)})`), "B week invite");
  // 기록이 없는 기간의 요약: 예전처럼 [기록하기] 만.
  wait(NEXT_DAY);
  const emptyMonth = await say(fx, "10월 요약", { user: A, room });
  check(() => ok(!emptyMonth.anyInvite && emptyMonth.labels.join("|") === "기록하기", `B 기록이 없는 기간의 요약에는 그 단추가 없다(${JSON.stringify(emptyMonth.labels)})`), "B empty summary");
  // 모두 정산 완료한 달의 답(둘).
  await say(fx, "이번 달 정산 완료", { user: A, room });
  const mark = await say(fx, "12월 4건 표시하기", { user: A, room });
  check(() => ok(mark.text.startsWith("✅ 이번 달 지출 4건") && !mark.anyInvite, `B 정산 완료로 표시한 답에는 그 단추가 없다(${mark.text.slice(0, 50)})`), "B mark reply");
  const doneOwner = await say(fx, "정산", { user: A, room }), doneMember = await say(fx, "정산", { user: B, room });
  check(() => ok(card(doneOwner)?.description.startsWith("📊 2026-12 정산\n이번 달 지출 4건 · 44,000원은 모두 정산 완료예요.") && JSON.stringify(doneOwner.buttons) === JSON.stringify([INVITE]), `B 모두 정산 완료한 달(둘, 소유자): 예전 글 + [다른 방에서도 쓰기](${doneOwner.text.slice(0, 60)})`), "B done owner");
  check(() => ok(card(doneMember)?.description.startsWith("📊 2026-12 정산\n이번 달 지출 4건 · 44,000원은 모두 정산 완료예요.") && JSON.stringify(doneMember.buttons) === JSON.stringify([INVITE]), "B 모두 정산 완료한 달(둘, 구성원): 예전 글 + [다른 방에서도 쓰기]"), "B done member");
  // 그 단추가 붙지 않는 답들.
  for (const ask of ["커피 3000", "오늘 기록", "도움말", "남은 예산", "이번 달 미정산 내역", "웹가계부"]) {
    const reply = await say(fx, ask, { user: A, room });
    check(() => ok(reply.outputs.length >= 1 && !reply.anyInvite, `B 단톡방 ‘${ask}’ 답에는 그 단추가 없다`), `B no invite ${ask}`);
  }
});
// 지출자가 한 사람뿐인 방(사람은 둘): 정산 답에는 달리고(나눌 사람이 둘) 요약 답에는 달리지 않는다.
await scene(async (fx) => {
  const room = hex("room-b1"), A = hex("b1-a"), B = hex("b1-b");
  await say(fx, "점심 12000", { user: A, room });
  await say(fx, "시작", { user: B, room });
  const summary = await say(fx, "이번 달 요약", { user: A, room });
  check(() => sameJson(summary.labels, ["상세 분석 보기"], "B 지출을 적은 사람이 하나뿐인 기간의 요약: [상세 분석 보기] 만"), "B one spender summary");
  const settle = await say(fx, "정산", { user: B, room });
  check(() => ok(settle.text.includes("2명이 똑같이 나눴어요") && JSON.stringify(settle.buttons) === JSON.stringify([INVITE]), "B 사람이 둘이면 지출자가 하나여도 정산 답에는 그 단추가 달린다"), "B one spender settle");
});
// 지출자를 정하지 않은 기록(미지정)은 지출을 적은 사람으로 세지 않는다.
await scene(async (fx) => {
  const room = hex("room-b1u"), A = hex("b1u-a"), B = hex("b1u-b");
  await say(fx, "점심 12000", { user: A, room });
  await say(fx, "시작", { user: B, room });
  addTx(fx, { hid: householdOf(fx, A), user: null, date: "2026-12-08", amount: 7000 });
  const summary = await say(fx, "이번 달 요약", { user: A, room });
  check(() => ok(summary.text.includes("• 미지정: 7,000원") && JSON.stringify(summary.labels) === JSON.stringify(["상세 분석 보기"]), `B 한 사람의 지출 + 지출자 미지정 기록: 요약에 그 단추 없음(${JSON.stringify(summary.labels)})`), "B unknown spender");
});
// 셋이 나누는 방(기본 이름): 글이 카드에 담기지 않는 길이 — 글 말풍선은 그대로, 단추는 뒤 카드에.
await scene(async (fx) => {
  const room = hex("room-b3"), A = hex("b3-a"), B = hex("b3-b"), C = hex("b3-c");
  await say(fx, "저녁 10만원", { user: A, room });
  await say(fx, "커피 5000원", { user: B, room });
  await say(fx, "시작", { user: C, room });
  const member = await say(fx, "정산", { user: B, room }), owner = await say(fx, "정산", { user: A, room });
  const bubble = member.outputs[0]?.simpleText?.text || "";
  check(() => ok(member.outputs.length === 2 && bubble.length > 400 && bubble.length <= 950 && bubble.includes("예) @말해가계부 내 이름 민지") && bubble.endsWith(`\n※ ${NOTICE}`), `B 긴 정산 답(구성원): 글 말풍선은 그대로 — 봇 부르기 적기까지(${bubble.length}자)`), "B long member text");
  check(() => sameJson(member.outputs[1], { textCard: { title: INVITE_TITLE, buttons: [INVITE], buttonLayout: "vertical" } }, "B 긴 정산 답(구성원) 뒤의 카드: 제목과 [다른 방에서도 쓰기] 하나"), "B long member card");
  check(() => ok(owner.outputs.length === 2 && owner.outputs[0]?.simpleText?.text === bubble, "B 긴 정산 답(소유자): 같은 글 말풍선"), "B long owner text");
  check(() => sameJson(owner.outputs[1], { textCard: { title: "돈을 다 주고받았나요?", buttons: [SETTLE_DONE, INVITE], buttonLayout: "vertical" } }, "B 긴 정산 답(소유자) 뒤의 카드: 제목은 예전 그대로, [이번 달 정산 완료] 뒤에 [다른 방에서도 쓰기]"), "B long owner card");
  check(() => sameJson(JSON.parse(withoutInviteButtonV229176(member.raw)).template.outputs, [{ simpleText: { text: bubble } }], "B 긴 답(구성원)에서 그 단추만 떼면 글 말풍선 하나(뒤 카드도 없다)"), "B long member stripped");
  check(() => sameJson(JSON.parse(withoutInviteButtonV229176(owner.raw)).template.outputs, [{ simpleText: { text: bubble } }, { textCard: { title: "돈을 다 주고받았나요?", buttons: [SETTLE_DONE], buttonLayout: "vertical" } }], "B 긴 답(소유자)에서 그 단추만 떼면 예전 두 말풍선"), "B long owner stripped");
});
// ‘함께쓰기’ 카드와 설명서 화면들.
await scene(async (fx) => {
  const room = hex("room-b-manual"), A = hex("bm-a");
  await say(fx, "점심 12000", { user: A, room });
  const together = await say(fx, "함께쓰기", { user: A, room });
  check(() => sameJson(together.buttons.map((b) => [b.label, b.action]), [["친구 초대하기", "inviteMember"], ["이름설정", "message"], ["단톡방연결", "message"], ["다른 방에서도 쓰기", "invite"], ["기록하기", "mention"]], "B 단톡방 ‘함께쓰기’ 카드: 넷째 단추가 [다른 방에서도 쓰기](다섯 개 그대로 — V22.9.187 에서 다섯째 [도움말 보기] 자리가 [기록하기])"), "B together group");
  check(() => ok(JSON.stringify(together.invites) === JSON.stringify([INVITE]) && card(together).title === "함께쓰기", "B ‘함께쓰기’ 카드의 그 단추도 이름과 action 만 가진다"), "B together shape");
  const direct = await say(fx, "함께쓰기", { user: BIN });
  // V22.9.177 에서 고쳐 씀: 1:1 ‘함께쓰기’ 카드는 앞 판 그대로이고, 그 뒤에 [단톡방에 초대하기] 카드(카카오 공식 챗봇 초대하기 링크 단추 하나)가 따로 붙는다 — 모양은 validate-v229177-invite-link 가 본다.
  check(() => sameJson(card(direct).buttons.map((b) => [b.label, b.action]), [["이름설정", "message"], ["단톡방연결", "message"], ["초대코드", "message"], ["도움말", "message"]], "B 1:1 ‘함께쓰기’ 카드는 예전 단추 그대로([초대코드])"), "B together direct");
  check(() => ok(direct.outputs.length === 2 && !direct.anyInvite && JSON.stringify(direct.outputs[1]?.textCard?.buttons?.map((b) => [b.label, b.action])) === JSON.stringify([["단톡방에 초대하기", "webLink"]]), "B 1:1 ‘함께쓰기’: ‘다른 방에서도 쓰기’ 는 없고 카드 뒤에 [단톡방에 초대하기] 카드가 따로 하나(V22.9.177)"), "B together direct link card");
  let seen = 0;
  for (const ask of ["도움말", "기록하기", "리포트보기", "예산정하기", "함께쓰기", "웹관리하기", "고치기", "정기지출 방법"]) {
    const inRoom = await say(fx, ask, { user: A, room }), inDirect = await say(fx, ask, { user: BIN });
    seen += inRoom.invites.length;
    check(() => eq(inRoom.invites.length, ask === "함께쓰기" ? 1 : 0, `B 단톡방 설명서 ‘${ask}’: 그 단추는 ‘함께쓰기’ 카드에만`), `B manual room ${ask}`);
    check(() => ok(inDirect.outputs.length >= 1 && !inDirect.anyInvite, `B 1:1 설명서 ‘${ask}’: 그 단추 없음`), `B manual direct ${ask}`);
  }
  check(() => eq(seen, 1, "B 설명서 여덟 화면을 통틀어 그 단추는 하나"), "B manual total");
});
// 1:1 채팅(둘이 쓰는 가계부 — 픽스처 house-home): 어떤 답에도 그 단추가 없다.
await scene(async (fx) => {
  addTx(fx, { hid: "house-home", user: "user-bin", date: "2026-12-05", amount: 30000 });
  addTx(fx, { hid: "house-home", user: "user-wifi", date: "2026-12-05", amount: 10000, category: "카페/간식" });
  addTx(fx, { hid: "house-home", user: "user-bin", date: "2026-12-02", amount: 9000 });
  addTx(fx, { hid: "house-home", user: "user-wifi", date: "2026-12-03", amount: 4000 });
  const settle = await say(fx, "정산", { user: BIN });
  check(() => ok(/2명이 똑같이 나눴어요/.test(settle.text) && !settle.anyInvite && !settle.buttons.length, `B 1:1 에서 본 둘의 정산 답: 그 단추 없음(${settle.text.slice(0, 60)})`), "B direct settle");
  check(() => sameJson(settle.quick, [SETTLE_DONE], "B 1:1 정산 답의 바로가기는 예전처럼 [이번 달 정산 완료] 하나"), "B direct settle quick");
  const summary = await say(fx, "이번 달 요약", { user: BIN });
  check(() => ok(/지출자\n• /.test(summary.text) && summary.text.split("\n").filter((line) => line.startsWith("• ")).length >= 2 && !summary.anyInvite, "B 1:1 요약 답(지출자 둘): 그 단추 없음"), "B direct summary");
  for (const [ask, user] of [["지난주 요약", BIN], ["지난달 요약", BIN], ["나도 정산", BIN], ["정산", WIFI], ["이번 달 요약", WIFI], ["오늘 기록", BIN], ["점심 9000", BIN], ["남은 예산", BIN]]) {
    const reply = await say(fx, ask, { user });
    check(() => ok(reply.outputs.length >= 1 && !reply.anyInvite, `B 1:1 ‘${ask}’ 답에 그 단추 없음`), `B direct ${ask}`);
  }
});
// 단톡방 답 변환(바로가기 → 카드 단추): 이름과 action 이 모두 그 단추일 때만, 이름과 action 만 실어, 하나만, 링크·말 단추 뒤에 단다.
{
  const groupPayload = payloadFor("@말해가계부 정산", { user: hex("conv-user"), room: hex("conv-room") });
  const convert = async (text, quick, payload = groupPayload) => (await (await BUILDERS.kakaoGroupCompatibleResponse(BUILDERS.kakaoText(text, quick), payload, BASE)).json()).template;
  const msg = (label) => ({ label, action: "message", messageText: label });
  const SHORT = "짧은 글이에요.", LONG = "가".repeat(401);
  const five = ["하나", "둘", "셋", "넷", "다섯"].map(msg);
  const cardOf = (buttons) => [{ textCard: { description: SHORT, buttons, buttonLayout: "vertical" } }];
  const plain = [{ simpleText: { text: SHORT } }];
  const cases = [
    ["그 단추 하나", [INVITE], cardOf([INVITE])],
    ["이름이 다른 invite 는 지나가지 못한다", [{ label: "초대하기", action: "invite" }], plain],
    // V22.9.187(첫 10분 설계서 3-4): 봇 부르기 단추는 이름이 [기록하기]·[하나 더 기록] 이고 action 이 mention 일 때만 지나간다(말 단추 뒤 맨 끝에 하나). 그 밖의 이름·플러그인은 예전처럼 빠진다.
    ["이름이 같아도 다른 플러그인은 지나가지 못한다", [{ label: "다른 방에서도 쓰기", action: "inviteMember" }, { label: "기록하기", action: "inviteMember" }], plain],
    ["다른 이름의 봇 부르기 단추는 지나가지 못한다", [{ label: "저장하기", action: "mention" }, { label: "다른 방에서도 쓰기", action: "mention" }], plain],
    ["봇 부르기 [기록하기] 는 이름과 action 만 실어 단다", [{ label: "기록하기", action: "mention", messageText: "x", webLinkUrl: "https://example.com/x" }], cardOf([{ label: "기록하기", action: "mention" }])],
    ["봇 부르기 단추는 말 단추·그 단추 뒤 맨 끝에 하나", [{ label: "기록하기", action: "mention" }, msg("하나"), INVITE, { label: "하나 더 기록", action: "mention" }], cardOf([msg("하나"), INVITE, { label: "기록하기", action: "mention" }])],
    ["덧붙은 키(보낼 글·주소)는 싣지 않는다", [{ label: "다른 방에서도 쓰기", action: "invite", messageText: "x", webLinkUrl: "https://example.com/x", extra: 1 }], cardOf([INVITE])],
    ["두 번 실려 와도 하나", [INVITE, { ...INVITE }], cardOf([INVITE])],
    ["앞에 실려 와도 말 단추 뒤", [INVITE, msg("하나")], cardOf([msg("하나"), INVITE])],
    ["말 단추 넷 뒤 다섯째", [...five.slice(0, 4), INVITE], cardOf([...five.slice(0, 4), INVITE])],
    ["말 단추 다섯이면 ‘더 보기’ 카드에", [...five, INVITE], [{ textCard: { description: SHORT, buttons: five, buttonLayout: "vertical" } }, { textCard: { title: "더 보기", buttons: [INVITE], buttonLayout: "vertical" } }]],
  ];
  for (const [name, quick, expected] of cases) {
    const template = await convert(SHORT, quick);
    check(() => sameJson(template.outputs, expected, `B 단톡방 답 변환 — ${name}`), `B convert ${name}`);
    check(() => ok(!template.quickReplies, `B 단톡방 답 변환 — ${name}: 바로가기는 남지 않는다`), `B convert quick ${name}`);
  }
  // 카드 한도(400자) 바로 아래의 글 끝에 봇 부르기를 적을 예시 줄이 있을 때: 말 단추가 붙은 답은 글을 고치지 않고 카드에 담지만(예전 그대로), 그 단추만 붙은 답은 단추가 없을 때처럼
  // 봇 부르기를 적은 글 말풍선이 나가고(카드 한도를 넘는다) 단추는 뒤 카드에 달린다 — 그 단추가 글을 바꾸지 않는다.
  const HINT = "\n\n이름을 정해 두면 알아보기 쉬워요.\n예) 내 이름 민지";
  const NEAR = `${"가".repeat(396 - HINT.length)}${HINT}`, CALLED = NEAR.replace("예) 내 이름 민지", "예) @말해가계부 내 이름 민지");
  const nearPlain = await convert(NEAR, []), nearInvite = await convert(NEAR, [INVITE]), nearSaid = await convert(NEAR, [msg("하나")]), nearBoth = await convert(NEAR, [msg("하나"), INVITE]);
  check(() => sameJson(nearPlain.outputs, [{ simpleText: { text: CALLED } }], "B 단톡방 답 변환 — 한도 바로 아래의 글(단추 없음): 봇 부르기를 적은 글 말풍선"), "B convert near plain");
  check(() => sameJson(nearInvite.outputs, [{ simpleText: { text: CALLED } }, { textCard: { title: INVITE_TITLE, buttons: [INVITE], buttonLayout: "vertical" } }], "B 단톡방 답 변환 — 한도 바로 아래의 글 + 그 단추만: 글은 단추가 없을 때와 글자까지 같고 단추는 뒤 카드에"), "B convert near invite");
  check(() => sameJson(nearSaid.outputs, [{ textCard: { description: NEAR, buttons: [msg("하나")], buttonLayout: "vertical" } }], "B 단톡방 답 변환 — 한도 바로 아래의 글 + 말 단추: 글을 고치지 않고 카드에(예전 그대로)"), "B convert near said");
  check(() => sameJson(nearBoth.outputs, [{ textCard: { description: NEAR, buttons: [msg("하나"), INVITE], buttonLayout: "vertical" } }], "B 단톡방 답 변환 — 한도 바로 아래의 글 + 말 단추 + 그 단추: 말 단추만 있을 때의 카드에 그 단추만 더한다"), "B convert near both");
  // 말풍선이 이미 셋이고 마지막 글이 카드에 담기지 않으면 단추를 달 자리가 없다 — 그 단추는 내지 않는다(남은 말 단추처럼 글로 늘어놓지 않는다: 치는 말이 아니다).
  const convertOutputs = async (outputs, quickReplies) => (await (await BUILDERS.kakaoGroupCompatibleResponse(new Response(JSON.stringify({ version: "2.0", template: { outputs, quickReplies } }), { headers: { "content-type": "application/json; charset=utf-8" } }), groupPayload, BASE)).json()).template;
  const bubble = (text) => ({ simpleText: { text } });
  const fullOnly = await convertOutputs([bubble("첫째"), bubble("둘째"), bubble(LONG)], [INVITE]), fullSaid = await convertOutputs([bubble("첫째"), bubble("둘째"), bubble(LONG)], [msg("하나"), INVITE]), fullShort = await convertOutputs([bubble("첫째"), bubble("둘째"), bubble("셋째")], [INVITE]);
  check(() => ok(JSON.stringify(fullOnly.outputs) === JSON.stringify([bubble("첫째"), bubble("둘째"), bubble(LONG)]) && !fullOnly.quickReplies && !JSON.stringify(fullOnly).includes(INVITE.label), "B 단톡방 답 변환 — 말풍선 셋(끝이 긴 글) + 그 단추: 달 자리가 없으면 내지 않는다(글도 그대로)"), "B convert full only");
  check(() => ok(JSON.stringify(fullSaid.outputs) === JSON.stringify([bubble("첫째\n\n더 고르려면 아래 문구를 보내 주세요.\n1. 하나"), bubble("둘째"), bubble(LONG)]) && !JSON.stringify(fullSaid).includes(INVITE.label), "B 단톡방 답 변환 — 말풍선 셋(끝이 긴 글) + 말 단추 + 그 단추: 말 단추만 글로 적고 그 단추는 글에 넣지 않는다"), "B convert full said");
  check(() => sameJson(fullShort.outputs, [bubble("첫째"), bubble("둘째"), { textCard: { description: "셋째", buttons: [INVITE], buttonLayout: "vertical" } }], "B 단톡방 답 변환 — 말풍선 셋(끝이 짧은 글) + 그 단추: 끝 글의 카드에 단다"), "B convert full short");
  const longOnly = await convert(LONG, [INVITE]), longMore = await convert(LONG, [...five, INVITE]);
  check(() => sameJson(longOnly.outputs, [{ simpleText: { text: LONG } }, { textCard: { title: INVITE_TITLE, buttons: [INVITE], buttonLayout: "vertical" } }], "B 단톡방 답 변환 — 긴 글 뒤 그 단추뿐인 카드는 제 제목"), "B convert long only");
  check(() => sameJson(longMore.outputs, [{ simpleText: { text: LONG } }, { textCard: { title: "골라 주세요", buttons: five, buttonLayout: "vertical" } }, { textCard: { title: "더 보기", buttons: [INVITE], buttonLayout: "vertical" } }], "B 단톡방 답 변환 — 긴 글 + 말 단추 다섯: 카드 제목은 그 단추와 상관없이 예전 그대로"), "B convert long more");
}
// Codex 처음 검토 P2-2: 요약 글이 길어 길이 한도로 잘리면 끝의 분석 주소가 빠진다 — 그 답에는 [상세 분석 보기] 가 없으므로 [다른 방에서도 쓰기] 도 달지 않는다(앞 판의 답 그대로).
await scene(async (fx) => {
  const room = hex("room-b-long-summary"), A = hex("bls-a"), B = hex("bls-b");
  await say(fx, "점심 12000", { user: A, room });
  await say(fx, "빵 5000", { user: B, room });
  const hid = householdOf(fx, A);
  for (let index = 0; index < 5; index += 1) for (const type of ["expense", "income"]) {
    addTx(fx, { hid, user: userByKey(fx, index % 2 ? A : B).id, date: `2026-12-0${index + 1}`, amount: 10000 * (index + 1), type, category: `${type === "expense" ? "지출분류" : "수입분류"}${index}${"가".repeat(75)}` });
  }
  const long = await say(fx, "이번 달 수입 요약", { user: A, room });
  check(() => ok(long.outputs.length === 1 && !!long.outputs[0].simpleText && long.text.endsWith("…자세한 내용은 메뉴를 눌러 확인해주세요.") && !long.raw.includes("webLink"), `B 길이 한도로 잘린 요약: 글 말풍선 하나, [상세 분석 보기] 없음(${long.outputs.length}개 · ${long.text.length}자)`), "B long summary cut");
  check(() => ok(!long.anyInvite && !long.buttons.length && !long.quick.length, `B 길이 한도로 잘린 요약에는 [다른 방에서도 쓰기] 도 없다(${JSON.stringify(long.labels)})`), "B long summary no invite");
  // 같은 방에서 잘리지 않는 요약은 두 단추가 함께 나간다(글이 카드에 담기지 않는 길이면 글 뒤 카드에).
  wait(NEXT_DAY);
  const whole = await say(fx, "이번 달 요약", { user: A, room });
  check(() => ok(whole.outputs.length === 2 && !!whole.outputs[0].simpleText && whole.outputs[0].simpleText.text.length > 400 && !whole.text.includes("…자세한 내용은") && JSON.stringify(whole.buttons.map((b) => [b.label, b.action])) === JSON.stringify([["상세 분석 보기", "webLink"], ["다른 방에서도 쓰기", "invite"]]), `B 잘리지 않는 긴 요약: 글 뒤 카드에 [상세 분석 보기]·[다른 방에서도 쓰기](${JSON.stringify(whole.labels)})`), "B long summary whole");
});
// 재검토 P2-②: 잘린 요약에 분류 이름으로 적힌 우리 주소가 [웹 가계부 열기] 단추가 되어도 [다른 방에서도 쓰기] 는 달지 않는다 — 함께 나가야 하는 것은 분석 화면 주소의 단추다.
await scene(async (fx) => {
  const room = hex("room-b-link-summary"), A = hex("bks-a"), B = hex("bks-b");
  await say(fx, "점심 12000", { user: A, room });
  await say(fx, "빵 5000", { user: B, room });
  const hid = householdOf(fx, A);
  for (let index = 0; index < 5; index += 1) for (const type of ["expense", "income"]) {
    const head = type === "income" && index === 4 ? `${BASE}/my ` : `${type === "expense" ? "지출분류" : "수입분류"}${index}`;
    addTx(fx, { hid, user: userByKey(fx, index % 2 ? A : B).id, date: `2026-12-0${index + 1}`, amount: 10000 * (index + 1), type, category: `${head}${"가".repeat(80 - [...head].length)}` });
  }
  const cut = await say(fx, "이번 달 수입 요약", { user: A, room });
  const paths = (reply) => reply.buttons.map((button) => [button.label, button.action, button.webLinkUrl ? new URL(button.webLinkUrl).pathname : ""]);
  check(() => ok(cut.text.includes("…자세한 내용은 메뉴를 눌러 확인해주세요.") && !cut.raw.includes("/my/analysis"), `B 분류 이름에 우리 주소가 든 잘린 요약: 글은 잘렸고 분석 주소는 없다(${cut.outputs.length}개 · ${cut.text.length}자)`), "B link summary cut");
  check(() => sameJson(paths(cut), [["웹 가계부 열기", "webLink", "/my"]], "B 그 답의 단추는 분류 이름의 주소에서 온 [웹 가계부 열기] 하나 — [다른 방에서도 쓰기] 는 없다"), "B link summary buttons");
  check(() => ok(!cut.anyInvite && !cut.quick.length, "B 그 답에는 그 단추가 어디에도 없다(바로가기로도 남지 않는다)"), "B link summary no invite");
  wait(NEXT_DAY);
  const whole = await say(fx, "이번 달 요약", { user: A, room });
  check(() => sameJson(paths(whole), [["상세 분석 보기", "webLink", "/my/analysis"], ["다른 방에서도 쓰기", "invite", ""]], "B 같은 방의 잘리지 않는 요약: 분석 화면 주소의 단추와 함께 그 단추가 나간다"), "B link summary whole");
});
// 단톡방 답 변환: 주소 단추와 함께일 때만 다는 꼴(withLink = 그 주소의 경로 — 요약 답이 분석 화면의 경로를 싣는다)은 글에서 옮긴 주소 단추 가운데 경로가 같은 것이 있을 때만 단다
// (재검토 P2-②: 예전에는 어느 우리 주소의 단추든 있으면 달았다). 정산·‘함께쓰기’ 가 싣는 꼴은 주소 단추와 상관없다.
{
  const groupPayload = payloadFor("@말해가계부 이번 달 요약", { user: hex("conv2-user"), room: hex("conv2-room") });
  const convert = async (text, quick) => (await (await BUILDERS.kakaoGroupCompatibleResponse(BUILDERS.kakaoText(text, quick), groupPayload, BASE)).json()).template;
  const WITH_LINK = BUILDERS.KAKAO_INVITE_ROOM_WITH_LINK_BUTTON_V229176;
  const SHORT = "짧은 요약이에요.", LINKED = `${SHORT}\n상세 분석 보기: ${BASE}/my/analysis?household_id=house-x&month=2026-12`;
  check(() => sameJson(WITH_LINK, { ...INVITE, withLink: "/my/analysis" }, "B 요약 답이 싣는 꼴: 그 단추 + withLink(함께 나가야 하는 주소의 경로 — 분석 화면)"), "B with-link constant");
  const linkOnly = await convert(LINKED, []), linkBoth = await convert(LINKED, [WITH_LINK]), bare = await convert(SHORT, [WITH_LINK]), barePlain = await convert(SHORT, [INVITE]);
  check(() => ok(linkOnly.outputs.length === 1 && linkOnly.outputs[0].textCard?.buttons?.length === 1 && linkOnly.outputs[0].textCard.buttons[0].action === "webLink", `B 단톡방 답 변환 — 글 속 우리 주소는 주소 단추가 된다(${JSON.stringify(linkOnly.outputs).slice(0, 120)})`), "B with-link base");
  check(() => sameJson(linkBoth.outputs, [{ textCard: { ...linkOnly.outputs[0].textCard, buttons: [...linkOnly.outputs[0].textCard.buttons, INVITE] } }], "B 단톡방 답 변환 — 주소 단추가 있으면 그 뒤에 그 단추(이름과 action 만)"), "B with-link both");
  check(() => sameJson(bare.outputs, [{ simpleText: { text: SHORT } }], "B 단톡방 답 변환 — 주소 단추가 없으면 withLink 꼴은 달지 않는다(글 말풍선 그대로)"), "B with-link bare");
  check(() => ok(!bare.quickReplies && !JSON.stringify(bare).includes(INVITE.label), "B 단톡방 답 변환 — 달지 않은 단추는 바로가기로도 남지 않는다"), "B with-link bare clean");
  check(() => sameJson(barePlain.outputs, [{ textCard: { description: SHORT, buttons: [INVITE], buttonLayout: "vertical" } }], "B 단톡방 답 변환 — 정산·‘함께쓰기’ 가 싣는 꼴은 주소 단추가 없어도 단다"), "B with-link plain");
  const withMessage = await convert(SHORT, [{ label: "하나", action: "message", messageText: "하나" }, WITH_LINK]);
  check(() => sameJson(withMessage.outputs, [{ textCard: { description: SHORT, buttons: [{ label: "하나", action: "message", messageText: "하나" }], buttonLayout: "vertical" } }], "B 단톡방 답 변환 — 말 단추만 있고 주소 단추가 없으면 withLink 꼴은 달지 않는다"), "B with-link message");
  // 재검토 P2-②: 경로가 다른 우리 주소의 단추로는 달지 않는다 — 그 답은 단추를 싣지 않았을 때와 글자까지 같다. 다른 주소의 단추와 분석 주소의 단추가 함께 있으면 맨 뒤에 단다.
  const buttonsOf = (template) => template.outputs.flatMap((output) => output.textCard?.buttons || []);
  for (const [name, link] of [["웹 가계부 주소", `웹 가계부 열기: ${BASE}/my`], ["분석 화면이 아닌 다른 경로", `분석 보기: ${BASE}/analysis`], ["방 번호가 붙은 웹 가계부 주소", `웹 가계부 열기: ${BASE}/my?room=abc`]]) {
    const only = await convert(`${SHORT}\n${link}`, []), both = await convert(`${SHORT}\n${link}`, [WITH_LINK]);
    check(() => ok(buttonsOf(only).length === 1 && buttonsOf(only)[0].action === "webLink" && new URL(buttonsOf(only)[0].webLinkUrl).pathname !== "/my/analysis", `B 단톡방 답 변환 — ${name}: 글 속 주소는 주소 단추가 된다(${JSON.stringify(buttonsOf(only)).slice(0, 120)})`), `B with-link other base ${name}`);
    check(() => sameJson(both, only, `B 단톡방 답 변환 — ${name}의 단추만 있으면 withLink 꼴은 달지 않는다(싣지 않았을 때와 같은 답)`), `B with-link other ${name}`);
  }
  const TWO = `${SHORT}\n웹 가계부 열기: ${BASE}/my\n상세 분석 보기: ${BASE}/my/analysis?month=2026-12`;
  const twoOnly = await convert(TWO, []), twoBoth = await convert(TWO, [WITH_LINK]);
  check(() => ok(buttonsOf(twoOnly).length === 2 && JSON.stringify(buttonsOf(twoBoth)) === JSON.stringify([...buttonsOf(twoOnly), INVITE]), `B 단톡방 답 변환 — 다른 주소의 단추와 분석 주소의 단추가 함께 있으면 그 뒤에 단다(${JSON.stringify(buttonsOf(twoBoth).map((button) => button.label))})`), "B with-link two links");
}
// Codex 처음 검토(검사 P2-2): 앞 판에서 같은 픽스처·같은 걸음으로 잰 DB 호출 수를 그대로 고정한다 — 이 판이 어느 길에도 읽기·쓰기를 더하지 않았다(끄고 켠 두 번이 같아도
// 두 쪽에 똑같이 더해진 호출은 드러나지 않는다). 분류 표가 없는 모드는 둘째 사람의 기록만 한 번 적다.
await scene(async (fx) => {
  const room = hex("room-calls"), keys = { a: hex("calls-a"), b: hex("calls-b") };
  const absent = process.env.AB_QA_CATEGORIES_ABSENT === "1";
  // V22.9.194: 목록은 답을 보낸 뒤 그날 번호가 바뀌었는지 한 번 더 읽는다(9 → 10).
  const STEPS = [
    ["a", "점심 12000", 36, "새 방의 첫 기록"], ["a", "정산", 10, "혼자 정산"], ["a", "이번 달 정산", 10, "혼자 ‘이번 달 정산’"], ["b", "나도 정산", 32, "둘째 사람이 들어오며 정산"], ["b", "정산", 10, "구성원 정산"],
    ["a", "정산", 10, "소유자 정산(둘)"], ["b", "빵 5000", absent ? 13 : 14, "둘째 사람의 기록"], ["a", "이번 달 요약", 12, "첫 요약"], ["a", "이번 달 요약", 11, "곧바로 다시 요약"], ["b", "이번 달 요약", 12, "다른 구성원의 첫 요약"],
    ["a", "함께쓰기", 3, "함께쓰기"], ["a", "도움말", 6, "도움말"], ["a", "오늘 기록", 10, "오늘 기록"], ["a", "11월 정산", 10, "다른 달 정산"], ["a:1", "함께쓰기", 0, "1:1 함께쓰기"], ["a:1", "도움말", 4, "1:1 도움말"],
  ];
  for (const [who, text, calls, name] of STEPS) {
    const [key, direct] = who.split(":");
    const reply = await say(fx, text, { user: keys[key], room: direct ? "" : room });
    check(() => eq(reply.calls, calls, `B ${name}(‘${text}’)의 DB 호출 수 = 앞 판에서 잰 값`), `B pinned calls ${name}`);
  }
});
// 그 단추를 떼는 비교 도우미(lib-audit-v22934.mjs withoutInviteButtonV229176): 정해진 출력·카드 모양만 받고, 모양이 다르면 떼지 않고 던진다(Codex 처음 검토 검사 P2-5 ·
// 재검토 검사 지적 ④: 출력 하나에 말풍선이 둘이거나 덧붙은 키가 있어도 던진다 — 카드 안만 보면 그런 답이 앞 판의 모양으로 보인다).
{
  const wrap = (outputs, quickReplies) => JSON.stringify({ version: "2.0", template: quickReplies ? { outputs, quickReplies } : { outputs } });
  const strip = (outputs, quickReplies) => { try { return JSON.parse(withoutInviteButtonV229176(wrap(outputs, quickReplies))).template.outputs; } catch (error) { return `던짐: ${String(error?.message || error).slice(0, 40)}`; } };
  const msg = { label: "하나", action: "message", messageText: "하나" };
  const cardOf = (card) => ({ textCard: { ...card, buttonLayout: "vertical" } });
  const bubble = { simpleText: { text: "글" } };
  const good = [
    ["글 카드의 그 단추 하나 → 글 말풍선", [cardOf({ description: "글", buttons: [INVITE] })], [bubble]],
    ["다른 단추 뒤의 마지막 단추 → 그 단추만 뗀다", [cardOf({ description: "글", buttons: [msg, INVITE] })], [cardOf({ description: "글", buttons: [msg] })]],
    ["글 뒤 제목 카드의 그 단추 하나 → 카드를 없앤다", [bubble, cardOf({ title: INVITE_TITLE, buttons: [INVITE] })], [bubble]],
    ["글 뒤 제목 카드의 다른 단추 뒤 → 제목은 그대로", [bubble, cardOf({ title: "돈을 다 주고받았나요?", buttons: [msg, INVITE] })], [bubble, cardOf({ title: "돈을 다 주고받았나요?", buttons: [msg] })]],
  ];
  for (const [name, outputs, expected] of good) check(() => sameJson(strip(outputs), expected, `B 비교 도우미 — ${name}`), `B strip good ${name}`);
  const bad = [
    ["제목이 붙은 글 카드의 그 단추 하나", [cardOf({ title: "제목", description: "글", buttons: [INVITE] })]],
    ["다른 제목의 카드", [bubble, cardOf({ title: "더 보기", buttons: [INVITE] })]],
    ["제목 카드가 답의 처음", [cardOf({ title: INVITE_TITLE, buttons: [INVITE] })]],
    ["제목 카드가 답의 끝이 아니다", [bubble, cardOf({ title: INVITE_TITLE, buttons: [INVITE] }), bubble]],
    ["덧붙은 키가 있는 카드", [{ textCard: { description: "글", buttons: [INVITE], buttonLayout: "vertical", extra: 1 } }]],
    ["늘어놓는 방향이 다른 카드", [{ textCard: { description: "글", buttons: [INVITE], buttonLayout: "horizontal" } }]],
    ["그 단추가 마지막이 아니다", [cardOf({ description: "글", buttons: [INVITE, msg] })]],
    ["그 단추가 둘", [cardOf({ description: "글", buttons: [msg, INVITE] }), cardOf({ title: INVITE_TITLE, buttons: [INVITE] })]],
    ["그 단추가 없다", [cardOf({ description: "글", buttons: [msg] })]],
    ["덧붙은 키가 있는 단추", [cardOf({ description: "글", buttons: [{ ...INVITE, messageText: "x" }] })]],
    ["한 출력에 글 말풍선과 카드가 함께", [{ simpleText: { text: "글" }, textCard: { description: "글", buttons: [INVITE], buttonLayout: "vertical" } }]],
    ["그 단추의 카드가 있는 출력에 덧붙은 키", [{ textCard: { description: "글", buttons: [msg, INVITE], buttonLayout: "vertical" }, extra: 1 }]],
    ["다른 출력에 덧붙은 키", [{ simpleText: { text: "글" }, extra: 1 }, cardOf({ title: INVITE_TITLE, buttons: [INVITE] })]],
    ["빈 출력", [{}, cardOf({ description: "글", buttons: [INVITE] })]],
  ];
  for (const [name, outputs] of bad) check(() => ok(String(strip(outputs)).startsWith("던짐: "), `B 비교 도우미 — ${name}: 떼지 않고 던진다(${JSON.stringify(strip(outputs)).slice(0, 80)})`), `B strip bad ${name}`);
  check(() => ok(String(strip([cardOf({ description: "글", buttons: [msg, INVITE] })], [INVITE])).startsWith("던짐: "), "B 비교 도우미 — 바로가기에 그 단추가 남아 있으면 던진다"), "B strip quick");
}
// 운영 변수: 값 읽기.
for (const [value, on] of [[undefined, true], ["", true], ["0", true], ["false", true], ["off", true], ["no", true], ["2", true], ["1", false], ["true", false], ["TRUE", false], ["on", false], ["On", false], ["yes", false], [" 1 ", false], [1, false], ["10", true], ["none", true], ["on1", true], ["yes please", true]]) {
  check(() => eq(BUILDERS.kakaoInviteButtonOnV229176(value === undefined ? {} : { KAKAO_INVITE_BUTTON_DISABLED: value }), on, `B 운영 변수 값 ${JSON.stringify(value)} → ${on ? "켜짐" : "꺼짐"}`), `B switch ${JSON.stringify(value)}`);
}
check(() => ok(BUILDERS.kakaoInviteButtonOnV229176(null) === true && BUILDERS.kakaoInviteButtonOnV229176(undefined) === true, "B 운영 변수: 환경이 없어도 켜짐"), "B switch null");
check(() => sameJson(BUILDERS.KAKAO_INVITE_ROOM_BUTTON_V229176, INVITE, "B 단추 상수: 이름 ‘다른 방에서도 쓰기’ · action invite"), "B constant");
// 끄고 켠 두 번: 같은 걸음을 운영 변수 없이·넣고 돌려 걸음마다 견준다 — 그 단추만 다르고(떼면 글자까지 같다) DB 호출 수는 같다.
{
  const STEPS = [
    ["a", "점심 12000"], ["a", "정산"], ["b", "나도 정산"], ["a", "정산"], ["b", "정산"], ["b", "빵 5000"], ["a", "이번 달 요약"], ["a", "이번 달 요약"], ["+"], ["a", "이번 달 요약"], ["b", "이번 달 요약"],
    ["a", "함께쓰기"], ["a", "도움말"], ["a", "오늘 기록"], ["c", "시작"], ["b", "정산"], ["a", "정산"], ["a", "이번 달 정산 완료"], ["a", "12월 2건 표시하기"], ["a", "정산"], ["b", "정산"],
    ["a", "커피 3000"], ["a", "정산"], ["c", "정산"], ["a:1", "함께쓰기"], ["a:1", "도움말"],
  ];
  const run = (env) => scene(async (fx) => {
    const room = hex("room-b-switch"), keys = { a: hex("sw-a"), b: hex("sw-b"), c: hex("sw-c") };
    const out = [];
    for (const [who, text] of STEPS) {
      if (who === "+") { wait(NEXT_DAY); continue; }
      const [name, direct] = who.split(":");
      out.push({ who, text, reply: await say(fx, text, { user: keys[name], room: direct ? "" : room }) });
    }
    return out;
  }, { env });
  const on = await run({}), off = await run({ KAKAO_INVITE_BUTTON_DISABLED: "1" }), offWord = await run({ KAKAO_INVITE_BUTTON_DISABLED: "Yes" }), onZero = await run({ KAKAO_INVITE_BUTTON_DISABLED: "0" });
  let withInvite = 0;
  for (const [index, step] of on.entries()) {
    const label = `${step.who} ‘${step.text}’(${index + 1}번째 걸음)`;
    const a = step.reply, b = off[index].reply;
    check(() => eq(b.anyInvite, false, `B 끈 때 ${label}: 그 단추·이름이 어디에도 없다`), `B off none ${index}`);
    // V22.9.177 재검토(Codex 검사 P2-1): 끈 답에는 [단톡방에 초대하기] 주소 글자도 없다 — 단추 종류·이름만 보면 글 속에 남은 그 주소를 놓친다.
    check(() => eq(b.raw.includes("chatbot/invite"), false, `B 끈 때 ${label}: [단톡방에 초대하기] 주소도 어디에도 없다(V22.9.177)`), `B off no link ${index}`);
    check(() => eq(a.calls, b.calls, `B ${label}: DB 호출 수는 켜든 끄든 같다`), `B switch calls ${index}`);
    check(() => eq(offWord[index].reply.json, b.json, `B ${label}: 값 ‘Yes’ 로 끈 답 = ‘1’ 로 끈 답`), `B switch yes ${index}`);
    check(() => eq(onZero[index].reply.json, a.json, `B ${label}: 값 ‘0’ 은 켜진 답`), `B switch zero ${index}`);
    // V22.9.177 에서 더함: 이 걸음들 가운데 [단톡방에 초대하기] 카드(카카오 공식 챗봇 초대하기 링크)가 붙는 답은 1:1 ‘함께쓰기’ 하나뿐이고(다른 걸음에는 그 주소가 없다),
    // 이 변수로 함께 꺼진다 — 그 카드만 떼면 끈 답과 글자까지 같다(Codex 처음 검토 검사 P2-1: 예전에는 그 주소가 든 어느 걸음이든 떼고 견줬다).
    const linkStep = step.who === "a:1" && step.text === "함께쓰기";
    check(() => eq(a.raw.includes("chatbot/invite"), linkStep, `B ${label}: [단톡방에 초대하기] 주소는 1:1 ‘함께쓰기’ 답에만(V22.9.177)`), `B link where ${index}`);
    if (linkStep) { check(() => eq(normIds(withoutInviteLinkV229177(a.raw, "chattogether")), b.json, `B ${label}: 1:1 의 [단톡방에 초대하기] 카드만 떼면 끈 답과 글자까지 같다(V22.9.177)`), `B strip link ${index}`); continue; }
    if (!a.invites.length) { check(() => eq(a.json, b.json, `B ${label}: 그 단추가 없는 답은 켜든 끄든 글자까지 같다`), `B same ${index}`); continue; }
    withInvite += 1;
    check(() => eq(a.invites.length, 1, `B ${label}: 그 단추는 하나`), `B one ${index}`);
    if (step.text === "함께쓰기") {
      check(() => sameJson(b.buttons.map((button) => [button.label, button.action]), [["친구 초대하기", "inviteMember"], ["이름설정", "message"], ["단톡방연결", "message"], ["초대코드", "message"], ["기록하기", "mention"]], `B 끈 때 ${label}: 예전 단추([초대코드])로 돌아간다(V22.9.187: 다섯째는 [기록하기])`), `B off together ${index}`);
      check(() => eq(JSON.stringify({ ...card(a), buttons: [] }), JSON.stringify({ ...card(b), buttons: [] }), `B ${label}: 카드의 제목·글은 같다`), `B together text ${index}`);
      // V22.9.177 재검토(Codex 검사 P2-1): 켠 답·끈 답 모두 그 카드 하나뿐이고, 켠 답의 [다른 방에서도 쓰기] 자리(넷째)에 끈 답의 [초대코드] 를 넣으면 두 답이 글자까지 같다
      // (예전에는 카드의 단추와 글만 견줘, 끈 답 끝에 말풍선이 더 붙어도 통과했다).
      const swapped = JSON.parse(a.raw), swapButtons = swapped?.template?.outputs?.[0]?.textCard?.buttons;
      const at = Array.isArray(swapButtons) ? swapButtons.findIndex((button) => button?.action === "invite") : -1;
      if (at >= 0) swapButtons[at] = b.buttons[at];
      check(() => ok(a.outputs.length === 1 && b.outputs.length === 1 && at === 3 && normIds(JSON.stringify(swapped)) === normIds(JSON.stringify(b.body)), `B ${label}: 켠 답·끈 답 모두 카드 하나, 넷째 단추만 다르다(V22.9.177)`), `B together swap ${index}`);
    } else {
      check(() => eq(normIds(withoutInviteButtonV229176(a.raw)), b.json, `B ${label}: 그 단추만 떼면 끈 답과 글자까지 같다`), `B strip ${index}`);
    }
  }
  check(() => ok(withInvite >= 12, `B 끄고 켠 두 번: 그 단추가 붙은 걸음을 충분히 지났다(${withInvite}걸음)`), "B switch coverage");
  const soloOn = on[1].reply, soloOff = off[1].reply;
  check(() => ok(soloOn.json === soloOff.json && soloOff.labels.join("|") === "나도 정산", "B 혼자 쓰는 방의 [나도 정산] 은 이 변수와 상관없다(끈 때도 그대로)"), "B switch solo");
}

// ── C. 빌린 돈·남이 갚은(갚을) 돈 되묻기 ─────────────────────────────────────────────────────────────────────
// 문장 표는 해석기와 안전망을 같은 날(2026-12-09)에 맞춰 돌린다 — 예전에는 해석기만 검사를 돌리는 날로 읽어 날짜에 따라 다른 길을 봤다(Codex 처음 검토 검사 P2-3).
// 표의 값은 해석기가 읽은 결과다(구분 금액, 날짜가 그날이 아니면 뒤에 날짜 — 이 판은 해석기를 바꾸지 않았다: 앞 판에서 같은 값이다).
const TODAY = "2026-12-09";
const judge = (text) => {
  const rows = PARSER.parseMultipleTransactions(text, {});
  const hit = rows.length ? GUARDS.kakaoRecordGuardV229120(text, rows, TODAY) : null;
  return { rows, kind: rows.length ? (hit?.kind || "") : "(기록 아님)", reply: hit?.text || "", quick: hit?.quickReplies || [] };
};
const parsed = (rows) => rows.map((row) => `${row.type === "income" ? "수입" : row.type === "expense" ? "지출" : row.type} ${row.amount}${row.transaction_date === TODAY ? "" : ` ${row.transaction_date}`}`).join(" + ") || "(기록 아님)";
const TYPE_BUTTONS = (text) => [["지출로 기록", `지출 ${text}`], ["수입으로 기록", `수입 ${text}`]];
const NOT_SAVED_TAIL = "\n이미 쓰거나 받은 돈이면 ‘커피 4500원’처럼 보내 주세요.\n미리 적어 둘 거면 ‘내일 관리비 187000원’처럼 날짜를 붙여 주세요.";
// 묻는 꼴(새 판정) — [문장, 해석기가 읽은 지출 금액]. 앞 판에서는 모두 그 금액의 지출로 저장되던 말이다.
const DEBT_ASK = [
  ["빌린 돈 50000", 50000], ["빌린돈 5만원", 50000], ["빌린 돈 오만원", 50000], ["빌린 돈은 5만원", 50000], ["민지한테 빌린 돈 5만원", 50000],
  ["민지한테 빌린 돈이 5만원", 50000], ["꾼 돈 30000", 30000], ["돈 빌림 50000", 50000], ["돈을 빌렸어 5만원", 50000], ["현금 빌림 30000", 30000],
  ["돈 꿨어 30000", 30000], ["돈 5만원 빌림", 50000], ["민지한테 5만원 빌림", 50000], ["엄마한테 돈 빌렸어 10만원", 100000], ["민지한테서 빌렸어 50000", 50000],
  ["친구에게 50000원 빌림", 50000], ["언니한테 꿨어 20000", 20000], ["엄마께 10만원 빌렸어요", 100000], ["민지에게서 돈을 5만원 빌렸다", 50000], ["민지가 엄마한테 5만원 빌림", 50000],
  ["내가 민지한테 5만원 빌림", 50000], ["엄마께 5만원 빌림", 50000], ["5만원 민지한테 빌림", 50000], ["민지한테 빌림 50000", 50000], ["민지한테 5만원을 빌렸다", 50000],
  ["민지가 갚음 50000", 50000], ["민지가 5만원 갚기로 함", 50000], ["동생이 갚을 돈 30000", 30000], ["민지가 갚아줌 50000", 50000], ["민지가 갚은 돈 50000", 50000],
  ["민지가 갚아야 할 돈 50000", 50000], ["민지가 돈을 갚았다 50000", 50000], ["민지가 현금 3만원 갚음", 30000], ["민지가 빌린 돈 갚음 50000", 50000], ["민지가 빌려간 돈 갚음 50000", 50000],
  ["민지가 빌려간 5만원 갚았어", 50000], ["민지가 빌려 간 돈 갚음 50000", 50000], ["민지가 꿔 간 돈 5만원 갚았어", 50000], ["민지가 갚아 줌 50000", 50000], ["민지가 준호한테 5만원 갚아야해", 50000],
  ["민준이 서준이 3만원 민지한테 갚아야대", 30000], ["민지가 나한테 5만원 갚음", 50000], ["민지가 나한테 5만원 빌림", 50000], ["민지가 저한테 3만원 빌렸어", 30000], ["나한테 5만원 빌림", 50000], ["민지가 내게 5만원 갚음", 50000], ["민지가 5만원은 갚음", 50000], ["빌려준 돈 민지가 갚음 50000", 50000],
  ["민지 빌려준 돈 5만원 민지가 갚았어", 50000], ["민지한테 빌려준 돈 민지가 5만원 갚음", 50000], ["민지가 갚기로 하고 5만원 빌려줌", 50000], ["민지한테 3만5천원 빌림", 35000], ["민지한테 3만 5천원 빌림", 35000],
  ["민지가 은비한테 3만5천원 갚음", 35000], ["민지가 3천5백원 갚음", 3500], ["민지한테 5만원빌림", 50000], ["민지가 50000원갚음", 50000], ["은비가 갚음 50000", 50000],
  ["슬비가 갚음 50000", 50000], ["현세가 갚음 50000", 50000], ["상환이한테 5만원 빌림", 50000], ["네가 갚음 50000", 50000], ["네가 민지한테 5만원 갚아야 해", 50000],
  ["빌린 돈 50000 아직 안 갚음", 50000], ["빌린 돈 50000 못 갚음", 50000], ["민지한테 5만원 빌림 다음 달에 갚기로", 50000], ["민지한테 5만원 빌렸어.", 50000], ["민지한테 5만원 빌림ㅠㅠ", 50000],
  // ── Codex 재검토 뒤에 더한 말(지적마다의 꼴과 그 둘레를 훑은 말) ──
  // 재검토 P1-④ 붙여 쓴 말
  ["돈빌림 50000", 50000], ["돈을빌렸어 5만원", 50000], ["민지한테 돈빌림 50000", 50000], ["민지한테 5만원을빌림", 50000],
  // 재검토 P1-⑦ 아직 안 갚은 말
  ["빌린 돈 50000 아직 상환 못했어", 50000], ["빌린 돈 5만원 상환 안 함", 50000], ["빌린 돈 5만원 갚은 적 없음", 50000],
  // 받침과 토씨
  ["민준이 갚음 50000", 50000], ["지영이가 갚음 50000", 50000],
  // 건너뛰는 말
  ["오늘은 빌린 돈 50000", 50000], ["드디어 민지가 갚음 50000", 50000], ["우리 민지가 갚음 50000", 50000], ["내가 빌린 돈 50000", 50000], ["민지한테 5만원이나 빌림", 50000], ["민지한테 5만원만 빌림", 50000], ["민지한테 5만원쯤 빌렸어", 50000],
  // 끝난 상환 말 하나뿐일 때만 묻지 않음
  ["빌린 돈 50000 갚아야 함", 50000],
  // 그림 글자·낱자
  ["민지한테 5만원 빌림 😭", 50000], ["ㅠㅠ 민지한테 5만원 빌림", 50000], ["민지한테 5만원 빌림!!!", 50000],
  // 꼴 뒤의 사람 말 · 건너뛰는 말 뒤의 갚는 말 · 구분
  ["빌린 돈 5만원 민지한테", 50000], ["빌린 돈 5만원 민지가 갚음", 50000], ["빌려 준 돈 민지가 갚음 50000", 50000], ["민지가 전액 갚음 50000", 50000], ["빌린 돈 50000 갚지 못함", 50000], ["민지한테 5만원 빌림 아직 못 갚음", 50000],
  ["민지한테 5만원 빌렸어요", 50000], ["엄마께 10만원 빌렸습니다", 100000],
  // 분류 낱말은 남 주어가 아니다
  ["민준이 민지한테 갚음 50000", 50000], ["민지가 준호한테 5만원 갚아야 해", 50000],
  // 사람 낱말은 남 주어(다른 판정이 먼저 받는 것은 그 종류)
  ["준호가 갚음 50000", 50000], ["수빈이가 5만원 갚았어", 50000], ["걔가 갚음 50000", 50000], ["그분이 갚음 50000", 50000], ["누가 갚음 50000", 50000],
  // 어저께·날짜 머리: V22.9.185 부터 ‘어저께’ 는 하루 전으로 읽는다 — 아래 DEBT_ASK_DATED 로 옮겼다.
  // 빌린 돈 꼴의 변형
  ["빌린 돈 5만원", 50000], ["빌린 돈이 5만원", 50000], ["꾼 돈 5만원", 50000], ["민지한테 꾼 돈 5만원", 50000], ["돈 5만원 빌렸어요", 50000], ["돈 5만원 꿨어", 50000], ["현금 5만원 빌림", 50000], ["5만원 돈 빌림", 50000],
  ["엄마한테 돈 10만원 빌렸어", 100000], ["친구에게 3만원 빌렸다", 30000], ["민지에게서 5만원 빌림", 50000], ["민지한테서 5만원 빌림", 50000], ["할머니께 20만원 빌렸습니다", 200000],
  // 남이 갚은·갚을 돈의 변형
  ["민지가 5만원 갚음", 50000], ["민지가 5만원 갚았어요", 50000], ["민지가 갚을 돈 30000", 30000], ["민지가 빌려 간 돈 5만원 갚음", 50000], ["민지가 내게 5만원 갚았어", 50000], ["꿔준 돈 민지가 갚음 50000", 50000], ["빌려준 돈 5만원 민지가 갚음", 50000],
  // 아직 갚지 않은 말은 묻는다
  ["빌린 돈 50000 안 갚음", 50000], ["빌린 돈 50000 아직 못 갚음", 50000], ["빌린 돈 50000 갚기로 함", 50000], ["빌린 돈 50000 갚을 거", 50000], ["빌린 돈 50000 갚은 줄 알았는데", 50000], ["빌린 돈 50000 상환 못함", 50000],
  ["빌린 돈 50000 반납 안 함", 50000], ["빌린 돈 50000 갚았는데 또 빌림", 50000], ["민지한테 5만원 빌림 아직 안 갚음", 50000],
  // 붙여 쓴 꼴·토씨
  ["민지한테 5만원을 빌림", 50000], ["민지한테 5만원을빌렸어", 50000], ["민지한테 50000원 빌림", 50000], ["민지한테 오만원 빌림", 50000], ["민지한테 5만원 정도 빌림", 50000], ["민지한테 5만원쯤 빌림", 50000], ["민지가 5만원을 갚음", 50000],
  // 처음 검토 때 훑은 말 — 묻는다
  ["빌린 돈 50,000원", 50000], ["빌린 돈 5만 원", 50000], ["빌린돈 50000", 50000], ["꾼 돈 3만원", 30000], ["민지한테 빌린 돈 50000", 50000], ["현금 빌렸어 30000", 30000], ["민지한테 돈 5만원 빌렸습니다", 50000],
  ["50000 엄마한테 빌렸어", 50000], ["민지가 은비한테 5만원 빌림", 50000], ["니가 갚음 50000", 50000],
  // 머리의 ‘오늘’ 과 거기 붙은 토씨는 떼고 본다(오늘의 기록 그대로) · 업데이트 소식에 적은 예문 · 붙여 쓴 ‘빌린돈’
  ["오늘 민지한테 5만원 빌림", 50000], ["오늘은 민지한테 5만원 빌림", 50000], ["오늘은 빌린 돈 50000", 50000], ["오늘도 민지가 갚음 50000", 50000], ["민지가 갚음 5만원", 50000], ["빌린돈 오만원", 50000],
];
// 묻는 꼴 — 여러 건으로 읽히는 말(쉼표 없이 이어 쓴 말은 해석기가 금액 끝에서 나눠 ‘빌림’·‘갚음’ 이 다음 기록에 붙는다 — 판정은 그 말을 앞 기록의 조각으로 되돌려 놓고 기록마다 본다:
// 다른 기록에 적은 구분·상환 말·물건 낱말은 이 기록의 것이 아니다. 맨 꼴 상환 말(상환·반납·갚은)은 뒤에 말이 이어지면 끝난 말로 치지 않는다 — ‘상환 안 함’).
const DEBT_ASK_MULTI = [
  ["민지한테 5만원 빌림 커피 3000", "지출 50000 + 지출 3000"], ["민지가 5만원 갚음 커피 3000", "지출 50000 + 지출 3000"], ["민지한테 5만원 빌림, 커피 3000", "지출 50000 + 지출 3000"],
  ["커피 3000 민지한테 5만원 빌림", "지출 3000 + 지출 50000"], ["커피 4500, 빌린 돈 50000", "지출 4500 + 지출 50000"], ["커피 4500\n민지가 갚음 50000", "지출 4500 + 지출 50000"],
  // ── Codex 재검토 뒤에 더한 말(세 건으로 읽히는 말도 있다) ──
  // 재검토 P1-① 다른 기록의 구분
  ["월급 300만원 빌린 돈 50000", "수입 3000000 + 지출 50000"], ["빌린 돈 50000 지출 커피 3000", "지출 50000 + 지출 3000"], ["민지한테 5만원 빌림 월급 300만원", "지출 50000 + 수입 3000000"],
  // 재검토 P1-② 다른 기록의 상환 말
  ["카드값 갚음 20000 빌린 돈 50000", "지출 20000 + 지출 50000"], ["빌린 돈 50000 대출 상환 20000", "지출 50000 + 지출 20000"], ["빌린 돈 5만원 1차 상환 1만원", "지출 50000 + 지출 10000"],
  // 재검토 P1-⑤ 금액부터
  ["커피 3000 5만원 민지한테 빌림", "지출 3000 + 지출 50000"],
  // 기록 조각과 옮기는 맺음말
  ["커피 3000 민지가 갚음 50000", "지출 3000 + 지출 50000"], ["커피 3000 빌린 돈 50000", "지출 3000 + 지출 50000"], ["떡볶이 5000 민지가 갚음 50000", "지출 5000 + 지출 50000"],
  ["민지한테 5만원 정도 빌림 커피 3000", "지출 50000 + 지출 3000"], ["5만원 민지한테 빌림 3000 커피", "지출 50000 + 지출 3000"], ["빌린 돈 50000 수수료 3000", "지출 50000 + 지출 3000"],
  ["빌린 돈 50000 아직 안 갚음 커피 3000", "지출 50000 + 지출 3000"], ["민지가 5만원 갚기로 함 커피 3000", "지출 50000 + 지출 3000"], ["커피 3000 민지한테 5만원 빌림 택시 8000", "지출 3000 + 지출 50000 + 지출 8000"],
  ["커피 3000 민지가 5만원 갚음 택시 8000", "지출 3000 + 지출 50000 + 지출 8000"],
  // 줄·쌍반점·목록
  ["커피 3000; 민지가 갚음 50000", "지출 3000 + 지출 50000"], ["1. 커피 3000\n2. 빌린 돈 50000", "지출 3000 + 지출 50000"],
  // 구분을 적은 말
  ["월급 300만원, 빌린 돈 50000", "수입 3000000 + 지출 50000"],
  // 여러 건
  ["커피 3000, 민지한테 5만원 빌림", "지출 3000 + 지출 50000"], ["커피 3000\n민지한테 5만원 빌림", "지출 3000 + 지출 50000"], ["민지한테 5만원 빌림\n커피 3000", "지출 50000 + 지출 3000"],
  ["커피 3000 그리고 민지가 갚음 50000", "지출 3000 + 지출 50000"], ["민지한테 5만원 빌림, 준호한테 3만원 빌림", "지출 50000 + 지출 30000"], ["1. 커피 3000 2. 빌린 돈 50000", "지출 3000 + 지출 50000"],
  ["- 커피 3000\n- 민지가 갚음 50000", "지출 3000 + 지출 50000"],
  // 처음 검토 때 훑은 말 — 묻는다
  ["커피 3000, 빌린 돈 50000", "지출 3000 + 지출 50000"],
  // 여러 건 글의 상환 말: 맨 꼴 뒤에 말이 이어지면 끝난 말로 치지 않는다
  ["빌린 돈 5만원 아직 안 갚음 커피 3000", "지출 50000 + 지출 3000"], ["빌린 돈 5만원 상환 안 함 커피 3000", "지출 50000 + 지출 3000"], ["빌린 돈 5만원 반납 못 함 커피 3000", "지출 50000 + 지출 3000"],
  ["빌린 돈 5만원 갚은 적 없음 커피 3000", "지출 50000 + 지출 3000"],
];
// 묻지 않는 꼴 — [문장, 해석 결과]: 내가 갚은 돈 · 빌려준 돈 · 물건을 빌린 값 · 카드값·대출 · 누구에게서인지 없는 남의 말 · 사이에 다른 말이 낀 말 · 결제수단 ‘…페이’ ·
// ‘이’ 로 끝나는 어찌말 · 금액이 아닌 수(‘3일치’·‘5%’·‘1차’) · 같은 조각의 끝난 상환 말 · 빚과 상관없는 말. 해석기가 수입으로 읽는 말도 묻지 않는다.
const DEBT_PASS = [
  ["빌린 돈 갚음 50000", "지출 50000"], ["빌린 돈 50000 갚음", "지출 50000"], ["내가 갚음 50000", "지출 50000"], ["우리가 갚음 50000", "지출 50000"],
  ["제가 갚았어요 50000", "지출 50000"], ["내가 민지한테 5만원 갚음", "지출 50000"], ["민지한테 5만원 갚음", "지출 50000"], ["민지한테 5만원 갚아야해", "지출 50000"],
  ["민지 빌려줌 50000", "지출 50000"], ["민지한테 빌려준 돈 50000", "지출 50000"], ["민지한테 돈 빌려줬어 50000", "지출 50000"],
  ["빌려준 돈 받음 50000", "수입 50000"], ["친구한테 카메라 빌림 10000", "지출 10000"], ["한복 빌림 20000", "지출 20000"], ["자전거 빌렸어 3000", "지출 3000"],
  ["민지한테 책 빌림 3000", "지출 3000"], ["엄마한테 차 빌렸어 20000", "지출 20000"], ["빌린 책 연체료 2000", "지출 2000"], ["빌린 차 주유 50000", "지출 50000"],
  ["빌린 돈 이자 5000", "수입 5000"], ["카드값 갚음 500000", "지출 500000"], ["카드값이 밀려서 갚음 50000", "지출 50000"], ["학자금 대출 갚음 200000", "지출 200000"],
  ["대출이 많아서 갚음 100000", "지출 100000"], ["관리비가 밀려 갚았어 80000", "지출 80000"], ["돈이 생겨서 대출 갚음 100000", "지출 100000"],
  // V22.9.185: ‘월급이 들어와서 카드빚 갚음 300000’ 은 급여 300,000원 수입으로 저장되던 말이라 뺐다 — 이제 해석기가 구분을 묻는다(validate-v229185-plain-sentences.mjs).
  ["휴가 때 빌린 거 갚음 50000", "지출 50000"], ["민지가 돈 빌림 50000", "지출 50000"], ["친구가 돈 빌렸어 50000", "지출 50000"], ["민지가 빌린 돈 50000", "지출 50000"],
  ["엄마께서 돈 빌림 100000", "지출 100000"], ["민지가 밥값 갚음 12000", "지출 12000"], ["민지가 갚는다고 함 50000", "지출 50000"],
  ["민지랑 커피 9000", "지출 9000"], ["돈가스 9000", "지출 9000"], ["돈까스 빌림 9000", "지출 9000"], ["용돈 5만원", "수입 50000"],
  ["잔돈 500", "지출 500"], ["잔돈 빌림 500", "지출 500"], ["민지한테 5만원 빌려줌", "지출 50000"], ["민지한테 5만원 빌려줬어", "지출 50000"],
  ["엄마한테 10만원 빌려드림", "지출 100000"], ["민지 빌려드림 100000", "지출 100000"], ["엄마한테 빌려드린 돈 30만원", "지출 300000"], ["빌려줌 50000", "지출 50000"],
  ["친구 빌려줬어 2만원", "지출 20000"], ["민지가 빌려준 돈 민지한테 갚음 50000", "지출 50000"], ["빌린 돈 50000 상환", "지출 50000"], ["민지한테 빌린 돈 5만원 돌려줌", "지출 50000"],
  ["빌린 돈 3만원 반납", "지출 30000"], ["민지한테 5만원 빌림 갚음", "지출 50000"], ["카드값이 50만원 갚아야해", "지출 500000"], ["대출이 100만원 갚을 돈", "지출 1000000"],
  ["월세가 50만원 갚아야해", "지출 500000"], ["이자가 5만원 갚음", "지출 50000"], ["관리비가 8만원 갚아야해", "지출 80000"], ["저희가 갚음 50000", "지출 50000"],
  ["엄마께서 5만원 빌림", "지출 50000"], ["빌린 돈 수수료 3000", "지출 3000"], ["꾼 돈 수수료 1000", "지출 1000"], ["빌린 돈 연체료 2000", "지출 2000"],
  ["빌린 돈으로 장봄 30000", "지출 30000"], ["빌린 돈 커피 4500", "지출 4500"], ["친구한테 빌렸던 책 연체료 2000", "지출 2000"], ["엄마한테 빌렸던 차 주유비 50000", "지출 50000"],
  ["민지한테 빌렸던 카메라 수리비 50000", "지출 50000"], ["민지한테 빌렸던 한복 세탁비 12000", "지출 12000"], ["카카오페이 갚음 5000", "지출 5000"], ["네이버페이 갚음 12000", "지출 12000"],
  ["토스페이 갚음 5000", "지출 5000"], ["카카오페이로 갚음 5000", "지출 5000"], ["친구랑 같이 갚음 10000", "지출 10000"], ["동생이랑 같이 갚음 20000", "지출 20000"],
  ["같이 갚음 10000", "지출 10000"], ["많이 갚음 100000", "지출 100000"], ["다달이 갚음 50000", "지출 50000"], ["빌린 돈 3일치 수수료 5000", "지출 5000"],
  ["빌린 돈 5% 수수료 5000", "지출 5000"], ["빌린 돈 1차 수수료 5000", "지출 5000"], ["빌린 돈 50000 갚음 커피 3000", "지출 50000 + 지출 3000"], ["빌린 돈 50000 갚았어요", "지출 50000"],
  ["빌린 돈 50000 상환완료", "지출 50000"], ["빌린 돈 50000 돌려 줌", "수입 50000"], ["빌린 돈 50000 돌려드렸어요", "지출 50000"], ["민지한테 빌린 돈 5만원 갚아 줬어", "지출 50000"],
  ["돈 빌렸다 갚음 50000", "지출 50000"], ["엄마한테 3만원 빌렸다 갚음", "지출 30000"],
  ["택시 5000 친구한테 빌림", "지출 5000"], ["친구한테 5000원 빌려서 택시 탐", "지출 5000"], ["친구한테 돈 빌렸던 날 밥 20000", "지출 20000"],
  ["돈 빌림 수수료 1000", "지출 1000"], ["돈이 5만원 갚음", "지출 50000"], ["빌린 돈이 50000 갚음", "지출 50000"], ["함께 5만원 빌림", "지출 50000"],
  ["점심 12000, 민지가 갚음", "지출 12000"], ["민지한테 빌렸던 5만원", "지출 50000"], ["민지한테 돈 빌림 택시 5000", "지출 5000"],
  ["커피 3000, 빌린 책 연체료 2000", "지출 3000 + 지출 2000"], ["민지가 카드값 갚음 30000", "지출 30000"], ["엄마가 대신 갚아줌 50000", "지출 50000"],
  // ── Codex 재검토 뒤에 더한 말 ──
  // 재검토 P1-③ 앞 기록의 낱말
  ["떡볶이 5000 민지한테 5만원 갚음", "지출 5000 + 지출 50000"], ["떡볶이 5000 빌린 돈 50000 갚음", "지출 5000 + 지출 50000"],
  // 재검토 P1-④ 붙여 쓴 말
  ["빌린 돈 5만원을갚음", "지출 50000"], ["빌린 돈 5만원 다갚음", "지출 50000"],
  // 재검토 P1-⑥ 물건
  ["친구한테 📷 빌림 10000", "지출 10000"], ["민지한테 カメラ 빌림 10000", "지출 10000"], ["한복 친구한테 2만원빌림", "지출 20000"], ["카메라 민지한테 3만5천원 빌림", "지출 35000"],
  // 기록 조각과 옮기는 맺음말
  ["커피 3000 빌린 돈 갚음 50000", "지출 3000 + 지출 50000"], ["떡볶이 5000 민지한테 갚음 50000", "지출 5000 + 지출 50000"], ["요가 50000 민지한테 5만원 갚음", "지출 50000 + 지출 50000"],
  ["고양이 사료 20000 민지한테 5만원 갚음", "지출 20000 + 지출 50000"], ["민지한테 5만원 갚음 떡볶이 5000", "지출 50000 + 지출 5000"], ["빌린 돈 50000 다 갚음 커피 3000", "지출 50000 + 지출 3000"],
  ["커피 3000 민지한테 5만원 갚음 택시 8000", "지출 3000 + 지출 50000 + 지출 8000"],
  // 꼴 앞의 다른 낱말
  ["한복 친구한테 2만원 빌림", "지출 20000"], ["오토바이 친구한테 2만원 빌림", "지출 20000"], ["넥타이 민지한테 5천원 빌림", "지출 5000"], ["점심값 민지가 갚음 12000", "지출 12000"],
  // 받침과 토씨
  ["오토바이 갚음 50000", "지출 50000"],
  // 끝난 상환 말 하나뿐일 때만 묻지 않음
  ["빌린 돈 50000 다 갚음", "지출 50000"], ["빌린 돈 50000 어제 갚음", "지출 50000 2026-12-08"], ["빌린 돈 50000 갚음 😊", "지출 50000"], ["빌린 돈 50000 상환 완료", "지출 50000"], ["빌린 돈 5만원 갚았어요", "지출 50000"],
  ["빌린 돈 50000 갚음 12/5", "지출 50000 2026-12-05"], ["빌린 돈 50000 갚음, 어제", "지출 50000 2026-12-08"],
  // 그림 글자·낱자
  ["친구한테 📷빌림 10000", "지출 10000"],
  // 구분을 적은 말
  ["지출 민지한테 5만원 빌림 커피 3000", "지출 50000 + 지출 3000"], ["커피 3000, 지출 빌린 돈 50000", "지출 3000 + 지출 50000"], ["커피 3000 수입 빌린 돈 50000", "지출 3000 + 수입 50000"],
  // 묻지 않는 보통 지출
  ["대출 갚음 300000", "지출 300000"], ["민지가 카드값 갚음 500000", "지출 500000"], ["돈이 생겨서 대출 갚음 50000", "지출 50000"], ["빌린 책 반납 연체료 1000", "지출 1000"], ["렌터카 빌림 80000", "지출 80000"],
  ["정장 빌렸어 50000", "지출 50000"], ["엄마한테 용돈 5만원 드림", "지출 50000"], ["친구한테 5만원 보냄", "지출 50000"], ["민지한테 돈 빌려줌 50000", "지출 50000"],
  // 꼴 뒤의 사람 말 · 건너뛰는 말 뒤의 갚는 말 · 구분
  ["빌린 돈 5만원 민지한테 갚음", "지출 50000"], ["빌린 돈 5만원 민지한테 상환", "지출 50000"], ["빌린 돈 50000 갚음 내가 갚음 50000", "지출 50000 + 지출 50000"], ["빌린 돈 50000 갚음 친구랑 저녁 3만원", "지출 50000 + 지출 30000"],
  ["빌린 돈 50000 갚음 어제 갚음 30000", "지출 50000 + 지출 30000 2026-12-08"], ["갚음 빌린 돈 50000", "지출 50000"], ["수입 월급 300만원 빌린 돈 50000", "수입 3000000 + 지출 50000"], ["빌린 돈 50000 전액 상환", "지출 50000"],
  ["빌린 돈 50000 이미 갚음", "지출 50000"], ["민지한테 5만원 빌림 어제 갚음", "지출 50000 2026-12-08"], ["민지한테 5만원 빌렸다 갚음", "지출 50000"], ["도서관에서 책 빌림 2000", "지출 2000"], ["친구에게 5만원 빌려줬다", "지출 50000"],
  ["빌린 돈 50000 민지한테 받음", "수입 50000"],
  // 분류 낱말은 남 주어가 아니다
  ["떡볶이 5000 민지한테 갚음", "지출 5000"], ["떡볶이 민지한테 갚음 5000", "지출 5000"], ["떡볶이 갚음 5000", "지출 5000"], ["요가 민지한테 갚음 50000", "지출 50000"], ["고양이 병원비 민지한테 갚음 50000", "지출 50000"],
  // 물건·곳 낱말은 남 주어가 아니다
  ["요가 갚음 50000", "지출 50000"], ["고양이 갚음 50000", "지출 50000"], ["넥타이 갚음 50000", "지출 50000"], ["카드값이 갚음 50000", "지출 50000"], ["대출이 갚음 50000", "지출 50000"], ["이자가 갚음 50000", "지출 50000"],
  ["같이 갚음 50000", "지출 50000"], ["많이 갚음 50000", "지출 50000"],
  // 어저께·날짜 머리
  ["어제 빌린 돈 갚음 50000", "지출 50000 2026-12-08"], ["어제 민지한테 5만원 갚음", "지출 50000 2026-12-08"],
  // 빌린 돈 꼴의 변형
  ["빌린 차 기름값 30000", "지출 30000"], ["자전거 빌림 3000", "지출 3000"], ["친구한테 차 빌림 50000", "지출 50000"], ["친구한테 빌렸는데 갚음 50000", "지출 50000"],
  // 남이 갚은·갚을 돈의 변형
  ["민지가 카드값 갚음 50000", "지출 50000"], ["민지가 대신 갚음 50000", "지출 50000"], ["민지랑 같이 갚음 50000", "지출 50000"], ["민지 대신 갚음 50000", "지출 50000"], ["민지 빚 갚음 50000", "지출 50000"],
  // 내가 갚은 돈
  ["갚음 50000", "지출 50000"], ["빚 갚음 50000", "지출 50000"], ["대출 갚음 50000", "지출 50000"], ["카드값 갚음 50000", "지출 50000"], ["민지한테 갚음 50000", "지출 50000"], ["민지한테 빌린 돈 갚음 50000", "지출 50000"],
  ["민지한테 빌린 돈 5만원 갚음", "지출 50000"], ["민지한테 5만원 빌린 거 갚음", "지출 50000"], ["빌린 돈 50000 갚았습니다", "지출 50000"], ["빌린 돈 50000 상환함", "지출 50000"], ["빌린 돈 50000 반납", "지출 50000"],
  ["빌린 돈 50000 돌려줌", "지출 50000"], ["빌린 돈 50000 돌려드림", "지출 50000"], ["빌린 돈 5만원 민지한테 돌려줌", "지출 50000"], ["돈 빌림 50000 갚음", "지출 50000"],
  // 붙여 쓴 꼴·토씨
  ["빌린 돈 5만원을 갚음", "지출 50000"], ["빌린 돈 5만원은 갚았어", "지출 50000"], ["빌린 돈 5만원 다갚았어", "지출 50000"],
  // 구분 적은 말
  ["지출 민지한테 5만원 빌림", "지출 50000"], ["수입: 빌린 돈 50000", "수입 50000"], ["지출:빌린 돈 50000", "지출 50000"], ["커피 3000, 수입 민지가 갚음 50000", "지출 3000 + 수입 50000"],
  // 여러 건
  ["커피 3000, 민지한테 5만원 갚음", "지출 3000 + 지출 50000"], ["커피 3000\n빌린 돈 갚음 50000", "지출 3000 + 지출 50000"], ["민지한테 5만원 갚음\n준호한테 3만원 갚음", "지출 50000 + 지출 30000"],
  // 처음 검토 때 훑은 말 — 묻지 않는다
  ["도서관에서 빌린 책 분실 변상 15000", "지출 15000"], ["빌린 차 기름값 50000", "지출 50000"], ["친구한테 빌린 차 주유 50000", "지출 50000"], ["친구한테 빌린 우산 돌려주러 택시 8000", "지출 8000"], ["정장 빌림 30000", "지출 30000"],
  ["한복 빌렸어 50000", "지출 50000"], ["자전거 빌렸다 3000", "지출 3000"], ["친구한테 텐트 빌렸어 20000", "지출 20000"], ["빌렸던 책 반납 택배비 4000", "지출 4000"], ["학자금 갚았어 200000", "지출 200000"],
  ["마이너스통장 갚음 1000000", "지출 1000000"], ["빚 갚음 100000", "지출 100000"], ["엄마 빚 갚음 100000", "지출 100000"], ["엄마한테 빌린 돈 갚음 50000", "지출 50000"], ["엄마한테 50000 갚음", "지출 50000"],
  ["친구 돈 갚음 30000", "지출 30000"], ["꾼 돈 갚음 20000", "지출 20000"], ["돈 갚음 50000", "지출 50000"], ["삼성페이 갚음 3000", "지출 3000"], ["빌린 돈이 많아서 이자 5000", "수입 5000"],
  // 여러 건 글의 상환 말: 맨 꼴 뒤에 말이 이어지면 끝난 말로 치지 않는다
  ["빌린 돈 5만원 갚음 커피 3000", "지출 50000 + 지출 3000"], ["빌린 돈 5만원 상환함 커피 3000", "지출 50000 + 지출 3000"], ["빌린 돈 5만원 상환완료 커피 3000", "지출 50000 + 지출 3000"],
  ["빌린 돈 5만원 다 갚았어 커피 3000", "지출 50000 + 지출 3000"],
  // 꼴과 끝난 상환 말 사이·뒤의 그림 글자는 없는 것으로 본다
  ["빌린 돈 50000 😭 갚음", "지출 50000"], ["빌린 돈 50000 갚음 😭", "지출 50000"],
  // 추적표·주석에 적은 묻지 않는 말: 다른 맺음말 · 누가 갚는지 없는 갚을 돈 · 앞으로 빌릴 돈 · 맨 꼴 상환 말로 끝난 말 · 받침에 맞지 않는 토씨 · 결제수단(주어 토씨가 붙어도)
  ["민지한테 5만원 빌려옴", "지출 50000"], ["민지한테 5만원 갚아야 해", "지출 50000"], ["민지한테 5만원 빌릴 거야", "지출 50000"], ["민지한테 5만원 빌리기로 함", "지출 50000"], ["빌린 돈 5만원 상환", "지출 50000"],
  ["빌린 돈 5만원 다 갚음", "지출 50000"], ["물가 갚음 5000", "지출 5000"], ["넥타이 갚음 5000", "지출 5000"], ["카카오페이가 갚음 5000", "지출 5000"], ["네이버페이 갚음 5000", "지출 5000"], ["토스페이 갚음 5000", "지출 5000"],
];
// 날짜를 적은 묻는 꼴 — [문장, 해석 결과]: 해석기가 읽은 날짜 그대로이고(지난날·앞날의 기록) 구분을 되묻는다. ‘어제’·‘드디어’ 같은 말은 꼴 사이에 끼어도 건너뛴다.
const DEBT_ASK_DATED = [
  ["내일 민지가 5만원 갚음", "지출 50000 2026-12-10"], ["민지가 어제 갚음 50000", "지출 50000 2026-12-08"], ["어제 5만원 민지한테 빌림", "지출 50000 2026-12-08"], ["민지한테 5만원 빌림 내일 상환", "지출 50000 2026-12-10"],
  ["어제 민지한테 5만원 빌림", "지출 50000 2026-12-08"], ["민지한테 어제 5만원 빌림", "지출 50000 2026-12-08"], ["12월 5일 민지한테 5만원 빌림", "지출 50000 2026-12-05"], ["3일 민지한테 5만원 빌림", "지출 50000 2026-12-03"],
  ["12/5 민지가 갚음 50000", "지출 50000 2026-12-05"], ["그저께 민지가 갚음 50000", "지출 50000 2026-12-07"], ["엊그제 빌린 돈 50000", "지출 50000 2026-12-07"], ["12/5 민지한테 5만원 빌림", "지출 50000 2026-12-05"],
  ["12월 5일 빌린 돈 50000", "지출 50000 2026-12-05"],
  // V22.9.185: ‘어저께’ 도 하루 전이다(앞 판은 오늘로 읽었다)
  ["어저께 민지한테 5만원 빌림", "지출 50000 2026-12-08"], ["어저께 5만원 민지한테 빌림", "지출 50000 2026-12-08"],
  // 해석기가 읽은 날짜 말에 붙은 토씨(‘… 금요일에’·‘… 월요일은’)는 떼고 본다
  ["지난주 금요일에 빌린 돈 50000", "지출 50000 2026-12-04"], ["이번 주 월요일은 빌린 돈 50000", "지출 50000 2026-12-07"], ["이번 주 월요일에 민지가 갚음 50000", "지출 50000 2026-12-07"], ["지난달 5일에 빌린 돈 50000", "지출 50000 2026-11-05"],
  ["지난 금요일에 민지가 갚음 50000", "지출 50000 2026-12-04"],
];
// 예전부터 묻던 꼴 — [문장, 해석 결과]: 관계 낱말(엄마·남편·친구·팀장님 …)이 주어인 갚는 말은 앞 판정이 먼저 받는다(이 판이 바꾸지 않았다 — 답은 같은 구분 되묻기).
const DEBT_ALREADY = [
  ["친구가 돈 갚았어 3만원", "지출 30000"], ["남편이 카드값 갚음 500000", "지출 500000"], ["누나가 100만원 갚음", "지출 1000000"], ["엄마께서 갚음 100000", "지출 100000"], ["아빠가 대출 갚음 50000", "지출 50000"],
  ["할머니께서 갚아 주셨어 50000", "지출 50000"], ["카드값 남편이 갚음 500000", "지출 500000"], ["엄마가 갚음 50000", "지출 50000"], ["남편이 갚음 50000", "지출 50000"], ["우리 엄마가 갚음 50000", "지출 50000"],
  ["동생이 갚음 30000", "지출 30000"], ["친구가 5만원 갚음", "지출 50000"], ["누나가 갚았어 20000", "지출 20000"], ["선배가 갚음 15000", "지출 15000"], ["팀장님이 갚음 15000", "지출 15000"], ["사장님이 갚음 50000", "지출 50000"],
  ["이모가 갚음 50000", "지출 50000"], ["삼촌이 갚음 50000", "지출 50000"], ["조카가 갚음 50000", "지출 50000"], ["회사가 갚음 50000", "지출 50000"],
];
// 알고 남기는 꼴 — [문장, 해석 결과, 지금 판정("" = 묻지 않고 저장한다 · "debt_money" = 묻는다)]: 고치지 않고 다음 판 후보로 적어 둔 틈이다(추적표). 지금 동작을 그대로 고정해 두고, 고치는 판이 이 표를 고친다.
const DEBT_KNOWN = [
  // 놓침(묻지 않고 지출로 저장한다 — 앞 판과 같다): 글 머리의 그림 글자 · 꼴 앞의 다른 낱말
  ["😭 민지한테 5만원 빌림", "지출 50000", ""], ["떡볶이 민지가 갚음 5000", "지출 5000", ""], ["커피 민지가 갚음 5000", "지출 5000", ""], ["카메라 민지한테 5만원 빌림", "지출 50000", ""],
  ["어제 저녁에 민지한테 5만원 빌림", "지출 50000 2026-12-08", ""],
  // 놓침: 맺음말 바로 뒤가 다음 기록의 금액 · 남이 갚지 않았다는 말
  ["민지한테 5만원 빌림 3000", "지출 50000 + 지출 3000", ""], ["민지한테 5만원 빌림 3000원 커피", "지출 50000 + 지출 3000", ""], ["민지가 안 갚음 50000", "지출 50000", ""], ["민지가 5만원 안 갚음", "지출 50000", ""],
  // 놓침: 글 머리에 구분을 적은 여러 건 글의 뒤 기록 · 같은 금액의 수입 기록이나 구분을 적은 기록과 함께 적은 빌린 돈(어느 기록의 금액인지 가릴 수 없다)
  ["지출 커피 3000 빌린 돈 50000", "지출 3000 + 지출 50000", ""], ["월급 5만원, 빌린 돈 5만원", "수입 50000 + 지출 50000", ""], ["용돈 받음 5만원 빌린 돈 5만원", "수입 50000 + 지출 50000", ""],
  ["빌린 돈 50000, 지출 커피 50000", "지출 50000 + 지출 50000", ""],
  // 놓침: 은행에서 빌린 말 · 다른 맺음말(‘차용’·‘대출받음’) · 누가 갚았는지 두 가지로 읽히는 말
  ["은행에서 500만원 빌림", "지출 5000000", ""], ["은행에서 100만원 빌림", "지출 1000000", ""], ["민지한테 5만원 차용", "지출 50000", ""], ["민지한테 5만원 대출받음", "수입 50000", ""], ["민지가 빌려준 돈 갚음 50000", "지출 50000", ""],
  // 조심스러운 되묻기(끝난 상환일 수 있는 말을 묻는다): 쉼표·줄로 나뉜 상환 말(쌍반점으로 나누면 묻지 않는다) · 여러 건 글의 맨 꼴 상환 말 · 분류 규칙이 모르는 물건 낱말 뒤의 상환 말
  ["빌린 돈 50000, 갚음", "지출 50000", "debt_money"], ["빌린 돈 50000\n갚음", "지출 50000", "debt_money"], ["빌린 돈 50000; 갚음", "지출 50000", ""], ["빌린 돈 5만원 상환 커피 3000", "지출 50000 + 지출 3000", "debt_money"], ["목걸이 30000 친구한테 빌린 돈 갚음", "지출 30000", "debt_money"],
];
// 해석 결과만 고정하는 말(이 판은 해석기를 바꾸지 않았다 — 맨 아래 ‘해석 결과’ 확인이 쓴다).
const PARSE_PIN = [
  ["점심 12000", "지출 12000"], ["어제 커피 4500", "지출 4500 2026-12-08"], ["12/3 택시 8000", "지출 8000 2026-12-03"], ["그제 저녁 3만5천원", "지출 35000 2026-12-07"],
  ["월급 300만원", "수입 3000000"], ["수입 용돈 5만원", "수입 50000"], ["지출 선물 오만원", "지출 50000"], ["커피 4500, 빵 3000", "지출 4500 + 지출 3000"],
  ["12월 1일 마트 23,500원", "지출 23500 2026-12-01"], ["카드 1234 편의점 3200", "지출 3200"], ["수입 빌린 돈 50000", "수입 50000"], ["지출 빌린 돈 50000", "지출 50000"],
  ["수입 민지가 갚음 50000", "수입 50000"], ["지출 민지가 갚음 50000", "지출 50000"], ["돌려받은 돈 50000", "수입 50000"], ["점심 8000, 지출 빌린 돈 50000", "지출 8000 + 지출 50000"],
  ["지출 커피 4500, 빌린 돈 50000", "지출 4500 + 지출 50000"],
];
await withClock(TODAY, async () => {
  for (const [text, amount] of DEBT_ASK) {
    const { rows, kind, reply, quick } = judge(text);
    check(() => ok(parsed(rows) === `지출 ${amount}` && kind === "debt_money", `C 묻는 꼴 ‘${text}’: 해석기는 그날의 지출 ${amount}원 한 건으로 읽고 안전망이 되묻는다(${parsed(rows)} · ${kind || "묻지 않음"})`), `C ask ${text}`);
    check(() => ok(reply === askText(text) && JSON.stringify(quick) === JSON.stringify(TYPE_BUTTONS(text)), `C 묻는 꼴 ‘${text}’ 의 답: 구분 되묻기 글과 [지출로 기록]·[수입으로 기록](${reply.slice(0, 40)} · ${JSON.stringify(quick).slice(0, 80)})`), `C ask reply ${text}`);
    // 단추가 보내는 말은 그 구분·같은 금액·같은 날 한 건으로 읽히고 다시 묻지 않는다.
    for (const [word, type] of [[`지출 ${text}`, "지출"], [`수입 ${text}`, "수입"]]) {
      const again = judge(word);
      check(() => ok(parsed(again.rows) === `${type} ${amount}` && again.kind === "", `C 묻는 꼴의 단추 말 ‘${word}’: ${type} ${amount}원 한 건으로 읽고 묻지 않는다(${parsed(again.rows)} · ${again.kind || "묻지 않음"})`), `C ask button ${word}`);
    }
  }
  for (const [text, want] of DEBT_ASK_MULTI) {
    const { rows, kind, reply, quick } = judge(text);
    check(() => ok(parsed(rows) === want && rows.length >= 2 && kind === "debt_money", `C 여러 건으로 읽히는 묻는 꼴 ‘${text}’: 해석 결과는 그대로이고 안전망이 되묻는다(${parsed(rows)} · ${kind || "묻지 않음"})`), `C ask multi ${text}`);
    check(() => ok(reply === `${ASK_HEAD}\n${ONE_BY_ONE}\n예: 수입 중고 자전거 15만원` && !quick.some(([label]) => label === "지출로 기록" || label === "수입으로 기록"), `C 여러 건으로 읽히는 묻는 꼴 ‘${text}’ 의 답: 한 건씩 보내 달라는 글(구분 단추 없음)(${reply.slice(0, 60)})`), `C ask multi reply ${text}`);
  }
  // 날짜를 적은 말: 해석기가 읽은 날짜 그대로이고(지난날·앞날의 기록) 구분을 되묻는다 — 단추가 보내는 말도 그 구분·그 금액·그 날짜의 한 건으로 읽힌다.
  for (const [text, want] of DEBT_ASK_DATED) {
    const got = judge(text);
    check(() => ok(parsed(got.rows) === want && got.rows.length === 1 && want.startsWith("지출 ") && got.kind === "debt_money" && got.reply === askText(text) && JSON.stringify(got.quick) === JSON.stringify(TYPE_BUTTONS(text)), `C 날짜를 적은 묻는 꼴 ‘${text}’: 그 날짜의 지출 한 건으로 읽고 되묻는다(${parsed(got.rows)} · ${got.kind || "묻지 않음"})`), `C ask dated ${text}`);
    for (const type of ["지출", "수입"]) {
      const again = judge(`${type} ${text}`);
      check(() => ok(parsed(again.rows) === want.replace(/^지출/, type) && again.kind === "", `C 날짜를 적은 묻는 꼴의 단추 말 ‘${type} ${text}’: 그 구분·그 금액·그 날짜의 한 건으로 읽고 묻지 않는다(${parsed(again.rows)} · ${again.kind || "묻지 않음"})`), `C ask dated button ${type} ${text}`);
    }
  }
  // 단추 없이 묻는 두 꼴: 앞에 구분을 붙인 말이 같은 한 건으로 읽히지 않으면(목록 번호를 단 말) 한 건씩 보내 달라는 글이고, 여러 줄로 적은 한 건이면 구분 되묻기 글만 나간다(단추에 실을 한 줄이 없다).
  {
    const numbered = judge("1. 민지한테 5만원 빌림"), lines = judge("빌린 돈 50000\n갚음");
    check(() => ok(parsed(numbered.rows) === "지출 50000" && numbered.kind === "debt_money" && numbered.reply === `${ASK_HEAD}\n${ONE_BY_ONE}\n예: 수입 중고 자전거 15만원` && JSON.stringify(numbered.quick) === JSON.stringify([["오늘기록", "오늘기록"]]), `C 목록 번호를 단 ‘1. 민지한테 5만원 빌림’: 되묻되 구분 단추 없이 한 건씩 보내 달라는 글(${numbered.kind} · ${numbered.reply.slice(0, 60)} · ${JSON.stringify(numbered.quick)})`), "C ask numbered");
    check(() => ok(parsed(judge("지출 1. 민지한테 5만원 빌림").rows) !== "지출 50000", `C 그 말 앞에 구분을 붙이면 같은 한 건으로 읽히지 않는다 — 그래서 단추를 달지 않는다(${parsed(judge("지출 1. 민지한테 5만원 빌림").rows)})`), "C ask numbered why");
    check(() => ok(parsed(lines.rows) === "지출 50000" && lines.kind === "debt_money" && lines.reply === askText("빌린 돈 50000 갚음") && JSON.stringify(lines.quick) === "[]", `C 여러 줄로 적은 한 건 ‘빌린 돈 50000⏎갚음’: 구분 되묻기 글만(단추 없음)(${lines.kind} · ${lines.reply.slice(0, 60)} · ${JSON.stringify(lines.quick)})`), "C ask lines");
  }
  // 예전부터 묻던 꼴(관계 낱말이 주어인 갚는 말은 앞 판정이 먼저 받는다 — 답은 같은 구분 되묻기).
  for (const [text, want] of DEBT_ALREADY) {
    const got = judge(text);
    check(() => ok(parsed(got.rows) === want && got.kind === "type_conflict" && got.reply === askText(text) && JSON.stringify(got.quick) === JSON.stringify(TYPE_BUTTONS(text)), `C 예전부터 묻던 꼴 ‘${text}’ 은 앞 판정 그대로(${parsed(got.rows)} · ${got.kind} · ${got.reply.slice(0, 30)})`), `C already ${text}`);
  }
  // 앞 판정이 받는 말은 그 답 그대로다(기록하지 말라는 말·결제가 되지 않았다는 말·앞날의 계획 — 구분을 되묻지 않는다). 안내 글까지 견준다.
  for (const [text, kind, head] of [
    ["빌린 돈 50000 기록하지 마", "no_record", "기록하지 말라는 말이나 예시로 보여서 기록하지 않았어요."], ["민지가 갚음 50000 기록하지 마", "no_record", "기록하지 말라는 말이나 예시로 보여서 기록하지 않았어요."],
    ["빌린 돈 50000 결제 실패", "unpaid", "결제가 되지 않은 돈으로 보여서 기록하지 않았어요."], ["빌린 돈 5만원 쓸 예정", "plan", "앞으로의 계획·목표로 보여서 기록하지 않았어요."], ["민지한테 5만원 빌릴 예정", "plan", "앞으로의 계획·목표로 보여서 기록하지 않았어요."],
    ["빌린 돈 50000 갚을 예정", "plan", "앞으로의 계획·목표로 보여서 기록하지 않았어요."], ["민지한테 5만원 빌림 갚을 예정", "plan", "앞으로의 계획·목표로 보여서 기록하지 않았어요."],
  ]) {
    const got = judge(text);
    check(() => ok(parsed(got.rows) === "지출 50000" && got.kind === kind && got.reply === `${head}${NOT_SAVED_TAIL}` && JSON.stringify(got.quick) === JSON.stringify([["오늘기록", "오늘기록"], ["이번달요약", "이번달요약"]]), `C 앞 판정이 받는 말 ‘${text}’ 은 그 답 그대로(${got.kind} · ${got.reply.slice(0, 40)})`), `C earlier ${text}`);
  }
  // 날짜 말에 토씨를 붙인 말(‘어제는’·‘3일에’)은 날짜를 되묻는 앞 판정이 먼저 받는다(이 판이 바꾸지 않았다 — 구분을 되묻지 않는다). ‘오늘은’ 은 오늘의 기록이라 위 묻는 꼴이다.
  for (const [text, word] of [["어제는 빌린 돈 50000", "어제"], ["어제는 민지한테 5만원 빌림", "어제"], ["그제는 민지가 갚음 50000", "그제"], ["3일에 민지한테 5만원 빌림", "3일에"]]) {
    const got = judge(text);
    check(() => ok(parsed(got.rows) === "지출 50000" && got.kind === "date" && got.reply.startsWith(`날짜로 보이는 ‘${word}’ 부분을 읽지 못해서 저장하지 않았어요.`) && JSON.stringify(got.quick) === JSON.stringify([["오늘기록", "오늘기록"]]), `C 날짜 말에 토씨를 붙인 ‘${text}’ 은 날짜를 되묻는 앞 판정 그대로(${parsed(got.rows)} · ${got.kind} · ${got.reply.slice(0, 40)})`), `C earlier date ${text}`);
  }
  for (const [text, want] of DEBT_PASS) {
    const { rows, kind } = judge(text);
    check(() => ok(parsed(rows) === want && kind === "", `C 묻지 않는 꼴 ‘${text}’: 해석 결과 그대로 저장으로 간다(${parsed(rows)} · ${kind || "묻지 않음"})`), `C pass ${text}`);
  }
  // 금액부터 적고 다른 기록을 이어 쓴 말은 그 금액을 따로 쓴 돈으로 읽는 앞 판정이 먼저 받는다(구분을 되묻지 않는다 — 저장하지 않는 것은 같다).
  check(() => { const got = judge("5만원 민지한테 빌림 커피 3000"); ok(parsed(got.rows) === "지출 50000 + 지출 3000" && got.kind === "bare_amount" && got.reply.startsWith("‘5만원’ 부분이 따로 쓴 돈 50,000원으로 읽혀서 저장하지 않았어요.") && JSON.stringify(got.quick) === JSON.stringify([["오늘기록", "오늘기록"]]), `C ‘5만원 민지한테 빌림 커피 3000’ 은 앞 판정(금액만 따로 적은 말)이 받는다(${got.kind} · ${got.reply.slice(0, 40)})`); }, "C earlier bare amount");
  // 알고 남기는 꼴: 지금 판정을 그대로 고정한다(놓침은 앞 판처럼 저장으로 가고, 조심스러운 되묻기는 묻는다) — 고치는 판이 이 표를 고친다.
  for (const [text, want, kind] of DEBT_KNOWN) {
    const got = judge(text);
    check(() => ok(parsed(got.rows) === want && got.kind === kind, `C 알고 남기는 꼴 ‘${text.replace(/\n/g, "⏎")}’: 지금은 ${kind ? "묻는다" : "묻지 않고 저장으로 간다"}(${parsed(got.rows)} · ${got.kind || "묻지 않음"})`), `C known ${text}`);
  }
  // 남 주어 꼴 낱말이 산 것·쓴 곳의 이름인지(분류 규칙)는 한 글에 여덟 번까지만 본다(긴 글의 판정 시간). 그 뒤의 낱말은 산 것·쓴 곳의 이름으로 본다(남 주어가 아니다) — 묻지 않는 쪽으로 알고 둔 한계다.
  {
    const withItems = (count) => judge([...Array(count).fill("떡볶이가 갚음 5000"), "민지가 갚음 50000"].join(", "));
    const under = withItems(7), over = withItems(8);
    check(() => ok(under.rows.length === 8 && under.kind === "debt_money", `C 분류 낱말을 일곱 번 확인한 글의 ‘민지가 갚음 50000’ 은 묻는다(기록 ${under.rows.length}건 · ${under.kind || "묻지 않음"})`), "C item checks under");
    check(() => ok(over.rows.length === 9 && over.kind === "", `C 분류 낱말을 여덟 번 확인한 글의 ‘민지가 갚음 50000’ 은 묻지 않는다(확인 횟수 한도 — 기록 ${over.rows.length}건 · ${over.kind || "묻지 않음"})`), "C item checks limit");
  }
  // 앞에 구분을 붙인 꼴(되묻기 단추·안내가 보내게 하는 말): 묻지 않고 그 구분·그 금액으로 읽는다.
  for (const [text, want] of [["지출 빌린 돈 50000", "지출 50000"], ["수입 빌린 돈 50000", "수입 50000"], ["지출 민지가 갚음 50000", "지출 50000"], ["수입 민지가 갚음 50000", "수입 50000"], ["수입 민지한테 5만원 빌림", "수입 50000"], ["지출 동생이 갚을 돈 30000", "지출 30000"], ["수입 동생이 갚을 돈 30000", "수입 30000"], ["지출: 빌린 돈 50000", "지출 50000"], ["수입: 민지가 갚음 50000", "수입 50000"], ["수입 민지가 준호한테 5만원 갚아야해", "수입 50000"], ["수입 민지한테 3만5천원 빌림", "수입 35000"], ["지출 민지한테 5만원빌림", "지출 50000"]]) {
    const { rows, kind } = judge(text);
    check(() => ok(parsed(rows) === want && kind === "", `C 구분을 붙인 ‘${text}’: 묻지 않고 그 구분으로 읽는다(${parsed(rows)} · ${kind || "묻지 않음"})`), `C explicit ${text}`);
  }
  // 여러 건: 그 조각 앞에 구분을 붙였거나 글 앞에 구분을 붙였으면 묻지 않는다(금액이 같은 수입 기록과 함께 적은 말은 위 ‘알고 남기는 꼴’).
  for (const [text, want] of [["점심 8000, 지출 빌린 돈 50000", "지출 8000 + 지출 50000"], ["지출 커피 4500, 빌린 돈 50000", "지출 4500 + 지출 50000"], ["커피 3000 지출 빌린 돈 50000", "지출 3000 + 지출 50000"]]) {
    const { rows, kind } = judge(text);
    check(() => ok(parsed(rows) === want && kind === "", `C 여러 건 ‘${text}’: 묻지 않는다(${parsed(rows)} · ${kind || "묻지 않음"})`), `C multi pass ${text}`);
  }
  // 해석기가 수입으로 읽은 기록·앞에 구분을 적은 기록에는 묻지 않는다(행을 직접 만들어 판정만 본다). 구분을 적지 않은 지출 기록의 금액이 그 조각에 없으면 묻지 않는다.
  check(() => eq(GUARDS.kakaoRecordGuardV229120("빌린 돈 50000", [{ type: "income", amount: 50000, raw_text: "빌린 돈 50000" }], TODAY), null, "C 수입으로 읽은 기록은 묻지 않는다"), "C income row");
  // 금액 자리를 나타내려고 판정 안에서 쓰는 글자(사설 영역 U+E000)가 사람이 보낸 글에 있어도 금액으로 보지 않는다.
  {
    const fake = judge("민지한테 \uE000 빌림 커피 3000"), real = judge("빌린 돈 \uE000 50000");
    check(() => ok(parsed(fake.rows) === "지출 3000" && fake.kind === "" && parsed(real.rows) === "지출 50000" && real.kind === "debt_money", `C 글에 든 자리 표시 글자는 금액이 아니다(${parsed(fake.rows)} · ${fake.kind || "묻지 않음"} · ${parsed(real.rows)} · ${real.kind})`), "C mark char");
  }
  check(() => eq(GUARDS.kakaoRecordGuardV229120("빌린 돈 50000", [{ type: "expense", amount: 70000, raw_text: "빌린 돈 50000" }], TODAY), null, "C 그 조각의 금액이 기록의 금액이 아니면 묻지 않는다"), "C other amount row");
  check(() => eq(GUARDS.kakaoRecordGuardV229120("빌린 돈 50000", [{ type: "expense", amount: 50000, raw_text: "빌린 돈 50000" }], TODAY)?.kind, "debt_money", "C 구분을 적지 않은 지출 기록의 금액이면 묻는다"), "C expense row");
});
// 판정은 긴 글에서도 곧 끝난다(되짚기가 불어나지 않는다 — 조각·낱말을 한 번씩 훑는다). 라우터는 1,500자를 넘는 말을 이 판정 앞에서 돌려보낸다.
{
  const hostile = [
    `${"민지가 ".repeat(120)}갚음 50000`, `${"가".repeat(8)}가 ${"돈 ".repeat(200)}갚음`, `민지한테 ${"5만원 ".repeat(150)}빌림`, `${"엄마한테 ".repeat(100)}빌림 3000`,
    `${"가".repeat(900)} 빌린 돈 50000`, `빌린 ${"돈".repeat(400)} 5만원`, `${"민지가 준호한테 5만원 ".repeat(40)}갚아야해`, `${"일이삼사오육칠팔구십백천만".repeat(60)}원 갚음`,
    `${"빌린 돈 5만원, ".repeat(140)}`, `빌림 ${"!".repeat(1400)}`, `${"ㅋ".repeat(1400)} 갚음 50000`, `${"빌림 ".repeat(480)}`, `${"갚음, ".repeat(350)}50000`, `민지가 ${"\uE000 ".repeat(600)}갚음 50000`,
    `${"민지한테 5만원 빌림\n".repeat(110)}`, `${"빌려 간 ".repeat(280)}갚음 50000`,
  ];
  check(() => ok(hostile.every((text) => text.length <= 1500), "C 긴 글 표의 글은 모두 라우터가 받는 길이 안"), "C time lengths");
  const started = Date.now();
  for (let round = 0; round < 20; round += 1) for (const text of hostile) GUARDS.kakaoRecordGuardV229120(text, [{ type: "expense", amount: 50000, raw_text: text }], TODAY);
  const elapsed = Date.now() - started;
  check(() => ok(elapsed < 8000, `C 긴 글 열여섯 가지를 스무 번 판정해도 곧 끝난다(${elapsed}ms)`), "C time");
}
// 실제 답 — 1:1. 저장된 기록은 구분·금액·날짜까지 본다(Codex 처음 검토 검사 P2-4 — 예전에는 늘어난 건수만 봤다). 구분은 저장된 값(expense·income)을 그대로 견준다
// (재검토 검사 지적 ②: 예전에는 수입이 아닌 값을 모두 ‘지출’ 로 적어, 엉뚱한 구분으로 저장돼도 지출로 보였다).
const TYPE_NAME = { expense: "지출", income: "수입" };
const savedRows = (fx, from) => fx.db.transactions.slice(from).map((row) => `${TYPE_NAME[row.type] || `모르는 구분(${row.type})`} ${Number(row.amount)} ${row.transaction_date}`).sort().join(" + ");
// V22.9.179(답 줄이기): 저장 답 끝의 마침표와 ‘(날짜)’ 가 빠졌다 — 오늘 기록이면 날짜를 적지 않으므로, 오늘(12-09)임은 줄 머리에 날짜가 없음(TODAY_HEAD)으로 본다.
const SAVED_MARK = { 지출: " · 💸 지출 저장했어요", 수입: " · 💰 수입 저장했어요" };
const TODAY_HEAD = /^\d{2}번 /;
// DB 호출 수(재검토 검사 지적 ①): 되묻기는 저장하지 않으므로 저장보다 덜 부른다 — 예전부터 있던 구분 되묻기(‘친구가 돈 갚았어 3만원’)와 같은 수다(앞 판에서 잰 값: 1:1 3번 · 단톡방 7번, 분류 표 없는 모드 6번).
const ASK_CALLS = { direct: 3, room: ABSENT ? 6 : 7 };
await scene(async (fx) => {
  const count = () => fx.db.transactions.length;
  const before = count();
  const ask = await say(fx, "빌린 돈 50000", { user: BIN });
  check(() => ok(count() === before && ask.txWrites === 0, "C 1:1 ‘빌린 돈 50000’: 저장하지 않는다(기록 쓰기 0)"), "C direct no save");
  check(() => sameJson(ask.body?.template, { outputs: [{ simpleText: { text: askText("빌린 돈 50000") } }], quickReplies: [{ label: "지출로 기록", action: "message", messageText: "지출 빌린 돈 50000" }, { label: "수입으로 기록", action: "message", messageText: "수입 빌린 돈 50000" }] }, "C 1:1 되묻기 답: 구분 되묻기 글 + [지출로 기록]·[수입으로 기록]"), "C direct ask");
  const old = await say(fx, "친구가 돈 갚았어 3만원", { user: BIN });
  check(() => ok(count() === before && old.text === askText("친구가 돈 갚았어 3만원"), `C 1:1 예전부터 묻던 ‘친구가 돈 갚았어 3만원’: 저장하지 않고 되묻는다(${old.text.slice(0, 40)})`), "C direct old ask");
  check(() => eq(`${ask.calls}/${old.calls}`, `${ASK_CALLS.direct}/${ASK_CALLS.direct}`, "C 1:1 되묻기의 DB 호출 수 = 예전부터 묻던 말의 되묻기 = 앞 판에서 잰 값"), "C direct ask calls");
  for (const text of ["커피 4500, 빌린 돈 50000", "민지한테 5만원 빌림 커피 3000", "민지가 5만원 갚음 커피 3000"]) {
    const multi = await say(fx, text, { user: BIN });
    check(() => ok(count() === before && multi.txWrites === 0 && multi.text === `${ASK_HEAD}\n${ONE_BY_ONE}\n예: 수입 중고 자전거 15만원`, `C 여러 건에 빚 말이 섞인 ‘${text}’: 한 건도 저장하지 않고 한 건씩 보내 달라고 한다(${multi.text.slice(0, 80)})`), `C direct multi ${text}`);
    check(() => eq(multi.calls, ASK_CALLS.direct, `C 여러 건 ‘${text}’ 의 되묻기도 DB 호출 수가 같다`), `C direct multi calls ${text}`);
  }
  const long = await say(fx, "민지가 준호한테 5만원 갚아야해", { user: BIN });
  check(() => ok(count() === before && long.text === askText("민지가 준호한테 5만원 갚아야해") && long.quick.map((q) => q.messageText).join("|") === "지출 민지가 준호한테 5만원 갚아야해|수입 민지가 준호한테 5만원 갚아야해", "C 사람 사이에 갚을 돈을 적은 말: 저장하지 않고 되묻는다"), "C direct between people");
  const joined = await say(fx, "민지한테 5만원빌림", { user: BIN });
  check(() => ok(count() === before && joined.text === askText("민지한테 5만원빌림"), "C 붙여 쓴 ‘민지한테 5만원빌림’: 저장하지 않고 되묻는다"), "C direct joined");
  await say(fx, "점심 8000, 지출 빌린 돈 50000", { user: BIN });
  check(() => eq(savedRows(fx, before), "지출 50000 2026-12-09 + 지출 8000 2026-12-09", "C 그 조각에 구분을 붙인 여러 건은 모두 그 구분·그 금액으로 저장된다"), "C direct multi explicit");
  // 묻지 않는 꼴은 예전처럼 저장된다 — 구분·금액·날짜까지.
  for (const [text, want] of [["빌린 돈 갚음 50000", "지출 50000 2026-12-09"], ["한복 빌림 20000", "지출 20000 2026-12-09"], ["민지 빌려줌 50000", "지출 50000 2026-12-09"], ["카드값 갚음 500000", "지출 500000 2026-12-09"], ["카카오페이 갚음 5000", "지출 5000 2026-12-09"], ["친구한테 빌렸던 책 연체료 2000", "지출 2000 2026-12-09"], ["빌린 돈 3일치 수수료 5000", "지출 5000 2026-12-09"], ["네이버페이 갚음 12000", "지출 12000 2026-12-09"], ["빌린 돈 50000 갚음 커피 3000", "지출 3000 2026-12-09 + 지출 50000 2026-12-09"]]) {
    const at = count();
    const reply = await say(fx, text, { user: BIN });
    check(() => ok(savedRows(fx, at) === want && !reply.text.includes(ASK_HEAD), `C 묻지 않는 꼴 ‘${text}’ 은 예전처럼 저장된다(${savedRows(fx, at)})`), `C direct pass ${text}`);
  }
});
// 되묻기 단추가 실제로 보내는 말을 새 픽스처에 보내면 그 구분·그 금액·그날의 한 건으로 저장되고 성공 글이 나온다 — 1:1(바로가기: 이름 ‘지출로 기록’, 보내는 말은 messageText)·
// 단톡방(카드 단추: 카카오는 단톡방 카드 단추의 이름을 보낸다 — 이름이 곧 보낼 말이라 14자 안에 드는 말만 단추가 되고, 넘으면 [기록하기] — 아래 ‘단톡방 긴 문장’).
// 재검토 검사 지적 ①·②·③: 단톡방은 단추 이름으로 다시 보내고(action·messageText 도 본다), 저장된 구분은 expense·income 그대로 견주고, 성공 글을 보고, DB 호출 수를 본다 —
// 되묻기는 저장보다 덜 부르고, 구분을 붙여 다시 보낸 말은 같은 자리의 보통 기록과 같은 수다(장면 처음의 기록 한 건은 분류 표 없는 모드가 첫 저장에서 한 번 더 부르는 것을 앞에 두려는 것).
for (const [text, amount, fitsRoom] of [["빌린 돈 50000", 50000, true], ["민지가 갚음 50000", 50000, false], ["민지한테 3만5천원 빌림", 35000, false], ["네가 갚음 50000", 50000, true]]) for (const [index, type] of [[0, "지출"], [1, "수입"]]) for (const inRoom of [false, true]) {
  if (inRoom && !fitsRoom) continue;
  const room = inRoom ? hex("room-c-button") : "", user = inRoom ? hex("c-button") : BIN, where = inRoom ? "단톡방" : "1:1";
  const word = `${type} ${text}`;
  const tapped = await scene(async (fx) => {
    await say(fx, "점심 12000", { user, room });
    const before = fx.db.transactions.length;
    const ask = await say(fx, text, { user, room });
    check(() => ok(fx.db.transactions.length === before && ask.txWrites === 0 && ask.text.startsWith(askText(text)), `C ${where} ‘${text}’: 저장하지 않고 되묻는다(${ask.text.slice(0, 40)})`), `C button ask ${where} ${text} ${type}`);
    check(() => eq(ask.calls, inRoom ? ASK_CALLS.room : ASK_CALLS.direct, `C ${where} ‘${text}’ 되묻기의 DB 호출 수 = 앞 판의 구분 되묻기에서 잰 값`), `C button ask calls ${where} ${text} ${type}`);
    return { button: (inRoom ? ask.buttons : ask.quick)[index], calls: ask.calls };
  });
  check(() => sameJson(tapped.button, { label: inRoom ? word : `${type}${type === "수입" ? "으로" : "로"} 기록`, action: "message", messageText: word }, `C ${where} ‘${text}’ 의 ${index + 1}번째 단추: 이름·action·보내는 말`), `C button shape ${where} ${text} ${type}`);
  const sent = String((inRoom ? tapped.button?.label : tapped.button?.messageText) || "");
  check(() => eq(sent, word, `C ${where} ‘${text}’ 의 ${index + 1}번째 단추를 누르면 보내는 말(${inRoom ? "단추 이름" : "messageText"})`), `C button word ${where} ${text} ${type}`);
  await scene(async (fx) => {
    await say(fx, "점심 12000", { user, room });
    const before = fx.db.transactions.length;
    const saved = await say(fx, sent, { user, room });
    const mine = savedRows(fx, before);
    const plain = await say(fx, type === "수입" ? "용돈 9000" : "저녁 9000", { user, room });
    check(() => ok(mine === `${type} ${amount} 2026-12-09` && !saved.text.includes(ASK_HEAD), `C ${where} 단추 말 ‘${sent}’: ${type} ${amount}원 한 건으로 저장된다(${mine || "저장 없음"})`), `C button save ${where} ${text} ${type}`);
    check(() => ok(saved.text.includes(SAVED_MARK[type]) && TODAY_HEAD.test(saved.text) && saved.text.includes(`${won(amount)}원`), `C ${where} 단추 말 ‘${sent}’ 의 답: ${type} 저장 성공 글과 그 금액(${saved.text.slice(0, 80).replace(/\n/g, "⏎")})`), `C button saved text ${where} ${text} ${type}`);
    check(() => ok(plain.text.includes(SAVED_MARK[type]) && TODAY_HEAD.test(plain.text) && saved.calls === plain.calls && tapped.calls < saved.calls, `C ${where} 단추 말 ‘${sent}’ 의 DB 호출 수: 같은 자리의 보통 ${type} 기록과 같고(${saved.calls} = ${plain.calls}) 되묻기(${tapped.calls})는 그보다 적다`), `C button save calls ${where} ${text} ${type}`);
  });
}
// 실제 답 — 단톡방.
await scene(async (fx) => {
  const room = hex("room-c"), A = hex("c-a");
  await say(fx, "점심 12000", { user: A, room });
  const count = () => fx.db.transactions.length;
  const before = count();
  const ask = await say(fx, "빌린 돈 50000", { user: A, room });
  check(() => ok(count() === before && ask.txWrites === 0, "C 단톡방 ‘빌린 돈 50000’: 저장하지 않는다"), "C room no save");
  check(() => sameJson(ask.outputs, [{ textCard: { description: `${askText("빌린 돈 50000")}\n\n${ROOM_MENTION_FOOTER}`, buttons: [{ label: "지출 빌린 돈 50000", action: "message", messageText: "지출 빌린 돈 50000" }, { label: "수입 빌린 돈 50000", action: "message", messageText: "수입 빌린 돈 50000" }], buttonLayout: "vertical" } }], "C 단톡방 되묻기 답: 단추 이름이 곧 보낼 말(14자 안)"), "C room ask");
  const old = await say(fx, "친구가 돈 갚았어 3만원", { user: A, room });
  check(() => ok(count() === before && old.text.startsWith(askText("친구가 돈 갚았어 3만원")) && JSON.stringify(old.buttons) === JSON.stringify([{ label: "기록하기", action: "mention" }]), `C 단톡방 예전부터 묻던 ‘친구가 돈 갚았어 3만원’: 저장하지 않고 되묻는다(${old.text.slice(0, 40)} · ${JSON.stringify(old.labels)})`), "C room old ask");
  check(() => eq(`${ask.calls}/${old.calls}`, `${ASK_CALLS.room}/${ASK_CALLS.room}`, "C 단톡방 되묻기의 DB 호출 수 = 예전부터 묻던 말의 되묻기 = 앞 판에서 잰 값"), "C room ask calls");
  const long = await say(fx, "민지가 준호한테 5만원 갚아야해", { user: A, room });
  check(() => ok(count() === before && long.text.startsWith(askText("민지가 준호한테 5만원 갚아야해")) && JSON.stringify(long.buttons) === JSON.stringify([{ label: "기록하기", action: "mention" }]), `C 단톡방 긴 문장의 되묻기: 보낼 글이 단추에 실리지 않으면 [기록하기](${JSON.stringify(long.labels)})`), "C room long");
  const split = await say(fx, "민지한테 5만원 빌림 커피 3000", { user: A, room });
  check(() => ok(count() === before && split.txWrites === 0 && split.text.startsWith(`${ASK_HEAD}\n${ONE_BY_ONE}`), `C 단톡방에서 쉼표 없이 이어 쓴 여러 건: 한 건도 저장하지 않는다(${split.text.slice(0, 60)})`), "C room split");
  check(() => eq(`${long.calls}/${split.calls}`, `${ASK_CALLS.room}/${ASK_CALLS.room}`, "C 단톡방의 긴 문장·여러 건 되묻기도 DB 호출 수가 같다"), "C room more ask calls");
  const settle = await say(fx, "정산", { user: A, room });
  check(() => ok(settle.text.includes("이번 달 쓴 돈은 12,000원이에요."), `C 되묻고 저장하지 않은 돈은 정산에 들어가지 않는다(${settle.text.split("\n")[1]})`), "C room settle");
  for (const [text, want] of [["카카오페이 갚음 5000", "지출 5000 2026-12-09"], ["친구랑 같이 갚음 10000", "지출 10000 2026-12-09"], ["엄마한테 빌렸던 차 주유비 50000", "지출 50000 2026-12-09"]]) {
    const at = count();
    const reply = await say(fx, text, { user: A, room });
    check(() => ok(savedRows(fx, at) === want && !reply.text.includes(ASK_HEAD), `C 단톡방에서 묻지 않는 꼴 ‘${text}’ 은 예전처럼 저장된다(${savedRows(fx, at)})`), `C room pass ${text}`);
  }
});
// 웹 쪽은 이 판정을 부르지 않는다(카카오 저장 길의 안전망에만 있다).
{
  const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const readDoc = (path) => { try { return read(path); } catch (_) { return ""; } }; // 문서가 없는 트리(검사만 옮겨 돌릴 때)에서는 빈 글 — 아래 확인이 떨어진다
  const walk =(dir) => fs.readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(`${dir}/${entry.name}`) : entry.name.endsWith(".js") ? [`${dir}/${entry.name}`] : []);
  const files = walk("src/modules");
  const using = (word) => files.filter((file) => read(file).includes(word)).sort();
  check(() => sameJson(using("kakaoGuardNewV229176"), ["src/modules/kakao/request-guards.js"], "C 새 판정 함수는 카카오 안전망 파일에만 있다"), "C guard file");
  check(() => sameJson(using("env?.KAKAO_INVITE_BUTTON_DISABLED"), ["src/modules/kakao/response-builders.js"], "B 운영 변수를 읽는 곳은 한 군데"), "B env read");
  const matching = (pattern) => files.filter((file) => pattern.test(read(file))).sort();
  check(() => sameJson(matching(/label:\s*"다른 방에서도 쓰기",\s*action:/), ["src/modules/kakao/response-builders.js"], "B 그 단추(이름 + action)를 적은 곳은 한 군데(상수) — 정산·요약 답은 그 상수를 쓴다"), "B invite literal");
  check(() => sameJson(matching(/plugin:\s*"invite"/), ["src/modules/kakao/manual-guides.js"], "B 설명서 카드의 그 단추 자리는 한 군데(‘함께쓰기’)"), "B invite plugin");
  check(() => ok(!files.filter((file) => file.startsWith("src/modules/client/") || file.startsWith("src/modules/nlu/")).some((file) => read(file).includes("V229176")), "C 웹·공용 해석기(client·nlu) 파일에는 이 판의 이름이 없다"), "C client untouched");
  // 이 판은 해석기를 바꾸지 않았다: 아래 말의 해석 결과(구분·금액·날짜)가 앞 판에서 잰 값 그대로다(Codex 처음 검토 검사 P3-1 — 예전에는 파일에 판 표시가 없는지만 봤다).
  await withClock(TODAY, async () => {
    for (const [text, want] of PARSE_PIN) check(() => eq(parsed(PARSER.parseMultipleTransactions(text, {})), want, `C 해석 결과 ‘${text}’ 는 앞 판 그대로`), `C parse pin ${text}`);
  });
  // ── D. 문서 ──
  const config = readDoc("docs/OPERATIONS_CONFIG.md");
  check(() => ok(config.includes("`KAKAO_INVITE_BUTTON_DISABLED`(V22.9.176, 선택 — 없으면 켜짐)") && config.includes("`KAKAO_DEFAULT_HOUSEHOLD_ID`·`KAKAO_INVITE_BUTTON_DISABLED`·`KAKAO_RETURN_HINTS_DISABLED`"), "D 운영 변수 문서: 설명 문단과 카카오 변수 목록에 있다"), "D config");
  const rules = readDoc("docs/kakao-manual/03_KAKAO_CANONICAL_RULES_AND_CONFLICTS.md"), learned = readDoc("docs/kakao-manual/LEARNED_SUMMARY.md");
  check(() => ok(!rules.includes("나와의 채팅과 오픈채팅은 지원하지 않는다") && rules.includes("- 나와의 채팅은 지원하지 않는다.") && /- 오픈채팅: .*2026-07-15.*챗봇\(beta\).*확인하기 전에는/.test(rules), "D 카카오 규칙 문서: 오픈채팅 줄을 보도자료 기준으로 고쳐 적었다(대상인지는 확인 전)"), "D rules");
  check(() => ok(!learned.includes("오픈채팅·나와의채팅 미지원") && /오픈채팅은 가이드에는 미지원으로 적혀 있으나 .*2026-07-15.*확인 전이다\./.test(learned), "D 카카오 요약 문서: 같은 내용"), "D learned");
}

check(() => eq(quickInvites.join(" / "), "", "B 그 단추는 어떤 답에서도 바로가기(quickReplies)로 나가지 않는다 — 카드 단추로만"), "B no quick invite");

if (failures.length) {
  console.error(`FAIL: ${TITLE} [${MODE}] — ${failures.length} of ${checks} checks`);
  for (const item of failures) console.error(` - ${item}`);
  process.exit(1);
}
console.log(`PASS: ${TITLE} [${MODE}] — 단톡방에서 혼자 쓰는 가계부의 [나도 정산], ‘다른 방에서도 쓰기’ 단추와 끄는 운영 변수, 빌린 돈·남이 갚은 돈 되묻기, 문서 (${checks} checks)`);
