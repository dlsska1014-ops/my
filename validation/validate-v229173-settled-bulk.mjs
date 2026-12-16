// V22.9.173 정산 완료 표시와 여러 기록 한꺼번에 바꾸기 — 사용자 요청(2026-12-16, 채널 1:1 문의: 정산한 지출과 아직 안 한 지출을 가를 수 없다)의 검사.
//
// ── 무엇을 보나 ──
//  K-1 카톡 ‘정산 완료’: 건수·합계를 보이며 되묻고(그때는 아무것도 쓰지 않음) [표시하기] 를 눌러야 표시한다. 표시한 지출은 정산 답에서 빠지고 낸 사람은 그대로다.
//      ‘미정산 내역’, 새로 적은 지출만 계산, 금액을 고친 기록 = ‘정산 뒤 바뀜’(계산에 넣지 않고 알림), 되돌리기, 물음표 꼴 = 정산 답, 이름·날짜·금액이 든 말은 가로채지 않음.
//  K-2 카톡 지출자 한꺼번에 바꾸기: 사용자가 적은 예문 그대로, 되묻는 글(사람·건수·합계·정산이 어떻게 달라지는지·이미 주고받았으면 정산 완료), DB 함수 한 번,
//      정산 완료한 기록은 그대로, 되돌리기, 모르는 이름·같은 사람·하루 단위·한 사람뿐인 가계부는 아무것도 바꾸지 않음.
//  K-3 그사이 기록이 바뀌면 새 숫자로 다시 묻고, 같은 단추를 두 번 눌러도 한 번만 바뀐다. 구성원은 거절, 저장 실패·결과 모름은 그렇다고 말한다.
//  K-4 이름이 ‘서버 오류 대응팀’·‘저장 실패’ 여도 관제가 읽는 결과는 되묻기 = clarify, 처리 = ok 다.
//  K-5 단톡방: 단추 이름(14자 이하)이 보내는 말이고, 긴 정산 답 뒤에는 ‘돈을 다 주고받았나요?’ 카드가 온다. 다른 사람이 시작한 물음은 누를 수 없다.
//  W-1 거래 내역: 표시가 있는 달에만 칩(미정산·정산 완료), type=open|done|changed, 못 읽으면 칩 대신 알림. 표시가 없으면 화면이 예전과 같다(단추 하나만 더함).
//  W-2 여러 건 고르기: 체크 칸·모두 고르기·조건으로 좁히기, [정산 완료 표시]·[지출자 바꾸기]·[정산 표시 지우기]·[되돌리기], 화면에서 본 값과 다르면 하나도 바꾸지 않음,
//      500건까지, 소유자·관리자만, 남의 가계부·로그인 없음·다른 출처 거절, 되돌리기가 중간에 실패하면 나머지 건수를 알리고 다시 누를 수 있음.
//  W-3 정산 화면: 미정산만 계산, 모두 보기(settled=all), 완료 저장이 표시까지 단다, 카톡·거래 내역의 표시는 이력에 남지 않는다는 한 줄, 못 읽으면 금액을 보이지 않음.
//  R-1 환불 연결을 켠 가계부(운영은 꺼져 있음): 이어진 환급도 함께 표시하고, 되돌린 건수는 지출만 센다.
//  D-1 가계부를 지우면 이 판이 더한 두 줄(표시·되돌리기)도 지운다. 같은 앞머리의 다른 가계부 줄은 남는다.
//  C-1 V171:F-27 웹 기록 칸의 분류 제안에 내 분류 이름(홈·날짜 시트·수정 화면·충돌 안내), V171:F-28 ‘분류로 보기’ 의 ‘$$’·‘$&’.
//  Q-1 DB 호출 수: 홈 9·거래 내역 9·고르기 9(설정 조회 한 번에 얹는다)·날짜 시트 5·수정 화면 6.
//  G-1 안내 글: /group-accountbook·/faq·/kakao-commands 에 적은 말을 이름만 바꿔 그대로 보내면 적은 대로 움직인다(되묻기·단추 이름·500건·7일·화면 이름).
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로만 보며 네트워크를 쓰지 않는다. 사람 이름·금액은 모두 지어낸 것이다.
// 실행: node validation/validate-v229173-settled-bulk.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import app, { kakaoGroupLinkItemSettingsKey } from "../src/index.js";
import { BULK_LIMIT_V229173 } from "../src/modules/features/settled-marks-v229173.js";
import { BASE, failure, fixture, formFields, intercept, page, post, putSetting, settingValue, withClock } from "./lib-audit-v22934.mjs";

const ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1";
const MODE = ABSENT ? "분류 표 없음" : "분류 표 있음";
const HOME = "house-home", MONTH = "2026-12", DAY = "2026-12-16";
const BIN = "user-bin", WIFI = "user-wifi";
const SECRET = "validate-v229173-offline-secret", ROOM = "v229173-room-key";
const OWNER_KEY = "kakao_login:2265", MEMBER_KEY = "kakao_login:v229173-member";
const marksKey = (month = MONTH, household = HOME) => `settled-marks:v1:${household}:${month}`;
const undoKey = (user = BIN, household = HOME) => `bulk-undo:v1:${household}:${user}`;
const TAB = `/app?month=${MONTH}&household_id=${HOME}&tab=transactions`;

let checks = 0;
const failures = [];
const ok = (condition, label) => { checks += 1; if (!condition) failures.push(`[${MODE}] ${label}`); };
const eq = (actual, expected, label) => ok(JSON.stringify(actual) === JSON.stringify(expected), `${label} — 실제 ${JSON.stringify(actual)?.slice(0, 400)} / 바람 ${JSON.stringify(expected)?.slice(0, 400)}`);
const has = (text, parts, label) => { for (const part of [parts].flat()) ok(String(text).includes(part), `${label} — ‘${part}’ 가 없다: ${String(text).replace(/\s+/g, " ").slice(0, 420)}`); };
const hasNot = (text, parts, label) => { for (const part of [parts].flat()) ok(!String(text).includes(part), `${label} — ‘${part}’ 가 있다`); };
async function scene(label, task, { names = { [BIN]: "지수", [WIFI]: "도윤" }, day = DAY } = {}) {
  try {
    await withClock(day, () => fixture(async (fx) => { prepare(fx, names); await task(fx); }));
  } catch (err) { checks += 1; failures.push(`[${MODE}] ${label}: 예외 ${String(err?.stack || err).slice(0, 700)}`); }
}

// 지어낸 12월: 지수 다섯 건 274,000원, 도윤 세 건 116,000원(합 390,000원 — 도윤이 지수에게 79,000원), 수입 한 건.
const ROWS = [
  ["m01", BIN, "2026-12-02", 48200, "식비", "장보기", "국민카드"], ["m02", BIN, "2026-12-03", 182000, "주거/통신", "관리비", "계좌이체"], ["m03", WIFI, "2026-12-04", 20000, "교통비", "버스 충전", "현금"],
  ["m04", BIN, "2026-12-05", 4500, "카페/간식", "커피", "국민카드"], ["m05", WIFI, "2026-12-06", 36000, "식비", "저녁 외식", "신한카드"], ["m06", BIN, "2026-12-08", 23900, "생활용품", "세제", "국민카드"],
  ["m07", WIFI, "2026-12-09", 60000, "교통비", "주유", "신한카드"], ["m08", BIN, "2026-12-11", 15400, "의료/건강", "약국", "국민카드"],
];
const ids = (user) => ROWS.filter((row) => !user || row[1] === user).map((row) => row[0]);
function txRow(id, user, date, amount, category, memo, payment, type = "expense", household = HOME) {
  return { id, household_id: household, user_id: user, transaction_date: date, type, amount, category, memo, payment_method: payment, source: "web", raw_text: memo, created_at: `${date}T01:00:00Z`, updated_at: `${date}T01:00:00Z` };
}
function prepare(fx, names) {
  for (const name of ["__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_ROOM_OPEN_PROBE"]) globalThis[name]?.clear?.();
  delete globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL;
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== HOME);
  for (const row of ROWS) fx.db.transactions.push(txRow(...row));
  fx.db.transactions.push(txRow("m-income", WIFI, "2026-12-10", 2800000, "급여", "월급", "", "income"));
  fx.env.NLU_METRICS_ENABLED = "1"; // 관제가 읽는 결과(record_nlu_metric)를 본다.
  putSetting(fx, `kakao_selected_household_v2251:${BIN}`, HOME);
  putSetting(fx, `member_aliases:${HOME}`, JSON.stringify(names));
}
const row = (fx, id) => fx.db.transactions.find((item) => item.id === id);
const spenders = (fx) => ROWS.map(([id]) => `${id}:${row(fx, id).user_id === BIN ? "지" : row(fx, id).user_id === WIFI ? "도" : "-"}`).join(" ");
const marked = (fx, month = MONTH) => { const value = settingValue(fx, marksKey(month)); return value ? Object.keys(JSON.parse(value).m).sort() : []; };

// 카톡 한 마디. 글(말풍선마다)·단추(이름과 보내는 글)·관제가 읽는 결과(record_nlu_metric 의 p_result)를 돌려준다.
async function say(fx, utterance, { user = OWNER_KEY, room = "", guards = false } = {}) {
  if (!guards) for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"]) globalThis[name]?.clear?.();
  globalThis.__AB_QA_FIXED_NOW_MS += 1000;
  const jobs = [], results = [];
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "블록" }, utterance, lang: "kr", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const restore = intercept(({ url, init }) => { if (url.pathname.endsWith("/rpc/record_nlu_metric")) results.push(JSON.parse(String(init.body || "{}")).p_result); return null; });
  try {
    const response = await app.fetch(new Request(`${BASE}/skill`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(fx.env.KAKAO_SKILL_SECRET ? { "x-kakao-skill-secret": SECRET } : {}) },
      body: JSON.stringify({ intent: { id: "i1", name: "블록" }, userRequest, bot: { id: "bot1", name: "말해가계부" }, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }),
    }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    const data = await response.json();
    for (let at = 0; at < jobs.length;) { const batch = jobs.slice(at); at += batch.length; await Promise.allSettled(batch); }
    const outputs = data.template?.outputs || [];
    const bubbles = outputs.map((out) => out.simpleText?.text ?? [out.textCard?.title, out.textCard?.description].filter(Boolean).join("\n"));
    const buttons = [...outputs.flatMap((out) => out.textCard?.buttons || []), ...(data.template?.quickReplies || [])];
    return { text: bubbles.join("\n───\n"), bubbles, buttons, names: buttons.map((button) => button.label), result: results.at(-1) || "" };
  } finally { restore(); }
}
function openRoom(fx) {
  fx.env.KAKAO_SKILL_SECRET = SECRET;
  putSetting(fx, kakaoGroupLinkItemSettingsKey(ROOM), JSON.stringify({ group_key: ROOM, household_id: HOME, household_name: "우리집 생활비" }));
}
// 도윤이 자기 카톡으로 말하게 한다(구성원 권한).
function memberTalks(fx, role = "member") {
  fx.db.users.find((user) => user.id === WIFI).kakao_user_key = MEMBER_KEY;
  fx.db.household_members.find((item) => item.household_id === HOME && item.user_id === WIFI).role = role;
  putSetting(fx, `kakao_selected_household_v2251:${WIFI}`, HOME);
}
// 셋째 구성원 하린.
function joinThird(fx) {
  fx.db.household_members.push({ household_id: HOME, user_id: "user-third", role: "member", created_at: "2026-11-01T00:00:00Z" });
  fx.db.users.push({ id: "user-third", nickname: "하린", kakao_user_key: "kakao_login:v229173-third", created_at: "2026-11-01T00:00:00Z" });
}
async function counted(task) {
  let calls = 0;
  const restore = intercept(({ url }) => { if (url.pathname.startsWith("/rest/")) calls += 1; return null; });
  try { return { value: await task(), calls }; } finally { restore(); }
}
async function broken(match, task, { status = 503, after = false, times = Infinity } = {}) {
  let left = times;
  const restore = intercept(async (request) => {
    if (!match(request) || left <= 0) return null;
    left -= 1;
    if (after) { await request.forward(); throw new TypeError("network lost"); }
    return failure(status);
  });
  try { return await task(); } finally { restore(); }
}
// 앱이 보는 시각(Date.now)을 그만큼 뒤로 민다.
async function later(minutes, task) {
  const real = Date.now;
  Date.now = () => real() + minutes * 60000;
  try { return await task(); } finally { Date.now = real; }
}
const settingsRead = (name) => ({ url, method }) => method === "GET" && url.pathname.endsWith("/accountbook_settings") && decodeURIComponent(url.search).includes(name);
const bulkRpc = ({ url }) => url.pathname.endsWith("/rpc/accountbook_bulk_transactions_v227");

// 웹: 고르기 화면과 보내기.
const pickPath = (extra = "", pick = "1") => `${TAB}&pick=${pick}${extra}`;
const pickValues = (html) => [...String(html).matchAll(/<input type="checkbox" name="id" value="([^"]+)"/g)].map((found) => found[1]);
const valueOf = (html, id) => pickValues(html).find((value) => value.startsWith(`${id}~`));
const send = (fx, fields, options) => post(fx, "/my/transactions/bulk", new URLSearchParams([["household_id", HOME], ["month", MONTH], ["back", pickPath()], ...fields]), options);
const picking = (action, values, extra = []) => [["action", action], ...extra, ...values.map((value) => ["id", value])];
const strip = (html) => String(html).replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const chips = (html) => [...String(html).matchAll(/<a class="txChip[^"]*"[^>]*>([^<]+)<\/a>/g)].map((found) => found[1]);
const txIds = (html) => [...String(html).matchAll(/<article class="v8-tx[^"]*" id="tx-([^"]+)"/g)].map((found) => found[1]).sort();

// ── K-1 ─────────────────────────────────────────────────────────────
await scene("K-1 정산 완료", async (fx) => {
  const first = await say(fx, "정산");
  has(first.text, ["390,000", "79,000"], "K-1 정산 답의 합계와 주고받을 돈");
  eq(first.names, ["이번 달 정산 완료"], "K-1 정산 답의 단추");
  const ask = await say(fx, first.buttons[0].messageText);
  has(ask.text, ["🧾 이번 달 지출을 정산 완료로 표시할까요?", "가계부: 우리집 생활비", "미정산 8건 · 390,000원", "정산: 도윤 → 지수 79,000원", "기록과 낸 사람은 그대로예요."], "K-1 되묻는 글");
  eq(ask.names, ["12월 8건 표시하기", "취소"], "K-1 되묻는 단추(이름이 무엇을 승인하는지 말한다)");
  ok(ask.result === "clarify" && !settingValue(fx, marksKey()), `K-1 묻는 동안은 표시를 쓰지 않는다(${ask.result})`);
  const no = await say(fx, "취소");
  ok(no.text.includes("그대로 두었어요. 아무것도 바꾸지 않았어요.") && !settingValue(fx, marksKey()), "K-1 취소하면 그대로다");
  const before = spenders(fx);
  await say(fx, "12월 정산 끝났어");
  const done = await say(fx, ask.names[0]);
  has(done.text, ["✅ 이번 달 지출 8건 · 390,000원을 정산 완료로 표시했어요.", "다음 정산부터는 새로 적은 지출만 계산해요."], "K-1 표시한 답");
  eq(done.names, ["정산 완료 되돌리기", "정산"], "K-1 표시한 답의 단추");
  ok(done.result === "ok", `K-1 처리한 답의 결과(${done.result})`);
  eq(marked(fx), ids(), "K-1 여덟 건에 표시가 달린다(수입은 아니다)");
  ok(spenders(fx) === before, "K-1 낸 사람은 그대로다");
  const after = await say(fx, "정산");
  has(after.text, "이번 달 지출 8건 · 390,000원은 모두 정산 완료예요.", "K-1 모두 정산한 달의 정산 답");
  has((await say(fx, "이번 달 정산 완료")).text, "이번 달 지출 8건 · 390,000원은 이미 정산 완료예요.", "K-1 다시 보내면 이미 됐다고 한다");
  // 그 뒤에 적은 지출만 다음 정산에 든다.
  fx.db.transactions.push(txRow("m09", WIFI, "2026-12-15", 30000, "식비", "배달", "신한카드"));
  const next = await say(fx, "정산");
  has(next.text, ["아직 정산하지 않은 지출 30,000원을", "한 사람 몫: 15,000원", "정산 완료한 8건 · 390,000원은 빼고 계산했어요.", "• 지수 → 도윤: 15,000원"], "K-1 새로 적은 지출만 계산한다");
  hasNot(next.text, ["79,000", "420,000"], "K-1 정산한 돈을 또 보내라고 하지 않는다");
  eq(next.names, ["이번 달 정산 완료", "이번 달 미정산 내역"], "K-1 표시가 있는 달의 단추");
  const list = await say(fx, "이번 달 미정산 내역");
  has(list.text, ["아직 정산하지 않은 지출", "1건 · 30,000원", "• 2026-12-15 지출 30,000원 · 배달 (도윤)"], "K-1 미정산 내역");
  hasNot(list.text, "관리비", "K-1 정산한 기록은 미정산 내역에 없다");
  // 정산한 기록의 금액을 고치면 계산에 넣지 않고 알린다.
  row(fx, "m02").amount = 190000;
  const changed = await say(fx, "정산");
  has(changed.text, "1건 · 190,000원", "K-1 정산 뒤 바뀐 기록을 알린다");
  hasNot(changed.text, "220,000", "K-1 바뀐 기록을 정산에 다시 넣지 않는다");
  const undone = await say(fx, "정산 완료 되돌리기");
  has(undone.text, "↩️ 이번 달 정산 완료 표시 8건을 되돌렸어요.", "K-1 되돌리기");
  eq(marked(fx), [], "K-1 되돌리면 표시가 없다");
  has((await say(fx, "정산 완료 되돌리기")).text, "지금 되돌릴 것이 없어요.", "K-1 두 번째 되돌리기는 할 것이 없다");
});
await scene("K-1 말 읽기", async (fx) => {
  for (const line of ["이번 달 정산 완료", "정산 완료", "12월 정산 완료했어", "정산 완료로 표시해줘", "이번 달 생활비 정산 끝"]) {
    const reply = await say(fx, line);
    has(reply.text, "🧾 이번 달 지출을 정산 완료로 표시할까요?", `K-1 ‘${line}’`);
    await say(fx, "취소");
  }
  has((await say(fx, "지난달 정산 완료")).text, "11월에는 정산할 지출이 없어요.", "K-1 ‘지난달 정산 완료’ 는 11월");
  for (const line of ["이번 달 정산 완료했어?", "정산 완료됐어?"]) { const reply = await say(fx, line); ok(reply.text.includes("79,000") && !reply.text.includes("표시할까요"), `K-1 묻는 말 ‘${line}’ 은 정산 답이다: ${reply.text.slice(0, 120)}`); }
  has((await say(fx, "13월 정산 완료")).text, "달", "K-1 달력에 없는 달은 달 안내");
  eq(marked(fx), [], "K-1 되묻기만으로는 표시가 없다");
  const count = fx.db.transactions.length;
  await say(fx, "정산 완료 12000원");
  ok(fx.db.transactions.length === count + 1 && !settingValue(fx, marksKey()), "K-1 금액이 든 말은 예전처럼 기록이다");
});
await scene("K-1 혼자 쓰는 가계부·지출자 없는 기록", async (fx) => {
  fx.db.household_members = fx.db.household_members.filter((item) => !(item.household_id === HOME && item.user_id === WIFI));
  fx.db.transactions = fx.db.transactions.filter((item) => item.household_id !== HOME || item.user_id !== WIFI);
  row(fx, "m08").user_id = null;
  const ask = await say(fx, "정산 완료");
  has(ask.text, ["미정산 4건 · 258,600원", "지출자 없는 1건 · 15,400원은 정산에 들지 않아 표시하지 않아요."], "K-1 혼자 쓰는 가계부");
  hasNot(ask.text, "정산: ", "K-1 혼자면 주고받을 돈 줄이 없다");
  await say(fx, "표시하기");
  eq(marked(fx), ["m01", "m02", "m04", "m06"], "K-1 지출자 없는 기록에는 표시하지 않는다");
  const alone = await say(fx, "이번 달 지출자를 모두 민서로 바꿔줘");
  has(alone.text, "한 명이라 바꿀 사람이 없어요.", "K-2 한 사람뿐인 가계부");
});

await scene("K-1 날짜·사람이 달라진 표시", async (fx) => {
  await say(fx, "정산 완료");
  await say(fx, "표시하기");
  // 날짜를 앞달·다음 달로 옮겨도 정산한 기록이다(그 달 정산에 또 나오지 않는다).
  row(fx, "m07").transaction_date = "2026-11-30";
  has((await say(fx, "지난달 정산")).text, "1건 · 60,000원은 모두 정산 완료예요.", "K-1 앞달로 옮긴 기록도 정산 완료다");
  eq(txIds((await page(fx, `/app?month=2026-11&household_id=${HOME}&tab=transactions&type=done`)).html), ["m07"], "K-1 앞달 거래 내역에서도 정산 완료로 보인다");
  row(fx, "m07").transaction_date = "2026-12-09";
  // 도윤의 두 계정을 하나로 합쳐 기록의 지출자 번호가 통째로 바뀐 꼴: 적어 둔 사람이 지금 구성원이 아니면 바뀐 것으로 보지 않는다.
  fx.db.users.push({ id: "user-merged", nickname: "도윤", kakao_user_key: "kakao_login:v229173-merged", created_at: "2026-11-01T00:00:00Z" });
  fx.db.household_members.find((item) => item.household_id === HOME && item.user_id === WIFI).user_id = "user-merged";
  for (const item of fx.db.transactions) if (item.household_id === HOME && item.user_id === WIFI) item.user_id = "user-merged";
  has((await say(fx, "정산")).text, "이번 달 지출 8건 · 390,000원은 모두 정산 완료예요.", "K-1 계정을 합쳐도 정산 완료다");
  // 표시 줄이 깨졌으면 ‘표시 없음’ 으로 보지 않는다.
  putSetting(fx, marksKey(), '{"v":1,"b":[],"p":[],"m":{"m01":[0,48200,1]}}');
  ok(!(await say(fx, "정산")).text.includes("79,000"), "K-1 깨진 표시면 금액을 말하지 않는다");
  has((await page(fx, TAB)).html, "정산 완료 표시를 불러오지 못했어요.", "K-1 깨진 표시면 거래 내역도 알린다");
  has((await page(fx, pickPath())).html, "정산 표시를 불러오지 못했어요.", "K-1 깨진 표시면 고르기를 열지 않는다");
});

// ── K-2 ─────────────────────────────────────────────────────────────
await scene("K-2 지출자 바꾸기", async (fx) => {
  const ask = await say(fx, "이번 달 지수의 지출을 모두 도윤의 지출로 변경해 줘");
  has(ask.text, ["🔁 이번 달 지출자를 바꿀까요?", "지수 → 도윤 · 5건 · 274,000원", "지금 정산: 도윤 → 지수 79,000원", "바꾼 뒤: 지수 → 도윤 195,000원", "이미 돈을 주고받은 지출이면 바꾸지 말고 ‘이번 달 정산 완료’를 보내 주세요."], "K-2 되묻는 글");
  eq(ask.names, ["12월 5건 바꾸기", "이번 달 정산 완료", "취소"], "K-2 되묻는 단추");
  ok(ask.result === "clarify" && spenders(fx).includes("m01:지"), "K-2 묻는 동안은 바꾸지 않는다");
  let calls = 0;
  const restore = intercept((request) => { if (bulkRpc(request)) calls += 1; return null; });
  let done;
  try { done = await say(fx, ask.names[0]); } finally { restore(); }
  has(done.text, ["✅ 이번 달 지출 5건의 지출자를 바꿨어요.", "지수 → 도윤 · 274,000원"], "K-2 바꾼 답");
  eq(done.names, ["지출자 되돌리기", "정산"], "K-2 바꾼 답의 단추");
  ok(calls === 1 && done.result === "ok", `K-2 DB 함수 한 번(${calls}, ${done.result})`);
  ok(ids().every((id) => row(fx, id).user_id === WIFI), `K-2 모두 도윤의 지출이다(${spenders(fx)})`);
  ok(row(fx, "m-income").user_id === WIFI && row(fx, "m01").amount === 48200, "K-2 수입과 금액은 그대로다");
  const undone = await say(fx, "지출자 되돌리기");
  has(undone.text, "↩️ 이번 달 지출 5건의 지출자를 되돌렸어요.", "K-2 되돌리기");
  ok(ids(BIN).every((id) => row(fx, id).user_id === BIN) && ids(WIFI).every((id) => row(fx, id).user_id === WIFI), `K-2 되돌리면 처음과 같다(${spenders(fx)})`);
});
await scene("K-2 정산한 기록은 그대로·말 읽기", async (fx) => {
  const view = await page(fx, pickPath());
  await send(fx, picking("settle", [valueOf(view.html, "m01"), valueOf(view.html, "m02")]));
  const ask = await say(fx, "지출자를 지수에서 도윤으로 바꿔줘");
  has(ask.text, ["지수 → 도윤 · 3건 · 43,800원", "정산 완료한 2건 · 230,200원은 그대로 둬요."], "K-2 정산 완료한 기록은 빼고 묻는다");
  await say(fx, "네");
  eq(ids(BIN).filter((id) => row(fx, id).user_id === BIN), ["m01", "m02"], "K-2 정산 완료한 두 건의 낸 사람은 그대로다");
  for (const [line, parts, names] of [
    ["이번 달 서준 지출 모두 도윤 지출로 바꿔줘", ["‘서준’ 이름을 이 가계부에서 찾지 못해 아무것도 바꾸지 않았어요.", "이 가계부의 이름: 지수 · 도윤", "이렇게 보내 주세요: 이번 달 지수 지출 모두 도윤 지출로 바꿔줘"]],
    ["이번 달 식비 지출 모두 도윤 지출로 바꿔줘", ["‘식비’ 이름을 이 가계부에서 찾지 못해", "분류나 결제수단으로 고르려면 웹 거래 내역의 ‘여러 건 고르기’를 써 주세요."], ["웹가계부"]],
    ["이번 달 지수 지출 모두 서준 지출로 바꿔줘", ["‘서준’ 이름을 이 가계부에서 찾지 못해"], []],
    ["이번 달 도윤 지출 모두 도윤 지출로 바꿔줘", ["같은 사람으로 바꾸는 말이라 아무것도 바꾸지 않았어요."]],
    ["지출자 일괄 변경", ["한 사람의 지출을 다른 사람 지출로 한꺼번에 바꿀 수 있어요.", "이렇게 보내 주세요: 이번 달 지수 지출 모두 도윤 지출로 바꿔줘"]],
    ["어제 지수 지출 모두 도윤 지출로 바꿔줘", ["카톡에서는 한 달씩만 바꿀 수 있어 아무것도 바꾸지 않았어요."]],
    ["지난달 지수 지출 모두 도윤 지출로 바꿔줘", ["11월에 바꿀 지수 지출이 없어요."]],
  ]) { const before = spenders(fx), reply = await say(fx, line); has(reply.text, parts, `K-2 ‘${line}’`); if (names) eq(reply.names, names, `K-2 ‘${line}’ 의 단추`); ok(spenders(fx) === before, `K-2 ‘${line}’ 은 아무것도 바꾸지 않는다`); }
});
await scene("K-3 그사이 바뀜·두 번 누름·구성원", async (fx) => {
  const ask = await say(fx, "정산 완료");
  row(fx, "m03").amount = 25000;
  const again = await say(fx, ask.names[0]);
  has(again.text, ["물어본 뒤 내용이 바뀌어 다시 확인할게요.", "미정산 8건 · 395,000원"], "K-3 새 숫자로 다시 묻는다");
  ok(!settingValue(fx, marksKey()), "K-3 다시 묻는 동안은 쓰지 않는다");
  await say(fx, again.names[0], { guards: true });
  eq(marked(fx).length, 8, "K-3 다시 누르면 표시한다");
  const twice = await say(fx, again.names[0], { guards: true });
  has(twice.text, "지금 확인을 기다리는 일이 없어요.", "K-3 같은 단추를 또 누르면 할 일이 없다고 한다");
  await say(fx, "정산 완료 되돌리기");
  // 묻는 중에 정산 완료로 표시한 기록은 지출자를 바꾸지 않는다.
  await say(fx, "이번 달 지수 지출 모두 도윤 지출로 바꿔줘");
  const view = await page(fx, pickPath());
  await send(fx, picking("settle", [valueOf(view.html, "m02")]));
  has((await say(fx, "바꾸기")).text, ["물어본 뒤 내용이 바뀌어 다시 확인할게요.", "지수 → 도윤 · 4건 · 92,000원"], "K-3 그사이 정산한 기록은 빠진다");
  await say(fx, "취소");
  memberTalks(fx);
  const asMember = await say(fx, "정산", { user: MEMBER_KEY });
  ok(asMember.text.includes("도윤") && !asMember.names.includes("이번 달 정산 완료"), `K-3 구성원의 정산 답에는 완료 단추가 없다(${asMember.names})`);
  for (const line of ["이번 달 정산 완료", "이번 달 지수 지출 모두 도윤 지출로 바꿔줘", "정산 완료 되돌리기"]) has((await say(fx, line, { user: MEMBER_KEY })).text, "가계부 소유자·관리자만 할 수 있어요.", `K-3 구성원의 ‘${line}’`);
  has((await say(fx, "미정산 내역", { user: MEMBER_KEY })).text, "아직 정산하지 않은 지출", "K-3 보기는 구성원도 된다");
  memberTalks(fx, "admin");
  has((await say(fx, "이번 달 정산 완료", { user: MEMBER_KEY })).text, "정산 완료로 표시할까요?", "K-3 관리자는 된다");
  const before = marked(fx).length;
  memberTalks(fx);
  const lowered = await say(fx, "표시하기", { user: MEMBER_KEY });
  ok(lowered.text.includes("가계부 소유자·관리자만 할 수 있어요.") && marked(fx).length === before, `K-3 묻는 사이 권한이 내려갔으면 누르지 못한다: ${lowered.text.slice(0, 120)}`);
});
await scene("K-3 실패를 실패로 말한다", async (fx) => {
  const unread = await broken(settingsRead("settled-marks"), () => say(fx, "정산"));
  ok(unread.text.includes("확인하지 못") && !unread.text.includes("79,000") && unread.result === "error", `K-3 표시를 못 읽으면 금액을 말하지 않는다(${unread.result}): ${unread.text.slice(0, 200)}`);
  has((await broken(settingsRead("settled-marks"), () => say(fx, "정산 완료"))).text, "어떤 기록이 정산 완료인지 확인하지 못해 아무것도 바꾸지 않았어요.", "K-3 못 읽으면 묻지 않는다");
  await say(fx, "이번 달 지수 지출 모두 도윤 지출로 바꿔줘");
  const before = spenders(fx);
  const refused = await broken(bulkRpc, () => say(fx, "바꾸기"), { status: 400 });
  ok(refused.text.includes("저장하지 못해 아무것도 바꾸지 않았어요.") && spenders(fx) === before && refused.result === "error" && !settingValue(fx, undoKey()), `K-3 DB 거절: 그대로이고 되돌리기 줄도 없다(${refused.result})`);
  await say(fx, "이번 달 지수 지출 모두 도윤 지출로 바꿔줘");
  const lost = await broken(bulkRpc, () => say(fx, "바꾸기"), { after: true });
  ok(lost.text.includes("처리 결과를 확인하지 못했어요.") && !!settingValue(fx, undoKey()), `K-3 답을 잃으면 모른다고 하고 되돌리기 줄을 남긴다: ${lost.text.slice(0, 120)}`);
  has((await say(fx, "지출자 되돌리기")).text, "지출 5건의 지출자를 되돌렸어요.", "K-3 그 뒤에도 되돌릴 수 있다");
  ok(spenders(fx) === before, "K-3 되돌리면 처음과 같다");
});

// ── K-4 ─────────────────────────────────────────────────────────────
await scene("K-4 실패 글 같은 이름", async (fx) => {
  for (const [line, want] of [["정산", "ok"], ["정산 완료", "clarify"], ["표시하기", "ok"], ["정산", "ok"], ["정산 완료 되돌리기", "ok"], ["미정산 내역", "ok"], ["이번 달 서버 오류 대응팀의 지출을 모두 저장 실패로 변경해 줘", "clarify"], ["바꾸기", "ok"], ["지출자 되돌리기", "ok"], ["지출자 일괄 변경", "clarify"]]) {
    const reply = await say(fx, line);
    ok(reply.result === want, `K-4 ‘${line}’ 의 결과 ${reply.result} ≠ ${want}: ${reply.text.slice(0, 160)}`);
  }
  ok(row(fx, "m01").user_id === BIN, "K-4 바꾸고 되돌린 뒤 처음과 같다");
}, { names: { [BIN]: "서버 오류 대응팀", [WIFI]: "저장 실패" } });

// ── K-5 ─────────────────────────────────────────────────────────────
await scene("K-5 단톡방", async (fx) => {
  openRoom(fx);
  const first = await say(fx, "@말해가계부 정산", { room: ROOM });
  has(first.text, "79,000", "K-5 방의 정산 답");
  eq(first.names, ["이번 달 정산 완료"], "K-5 방의 정산 답 단추");
  const pressed = async (name, options) => say(fx, `@말해가계부 ${name}`, { room: ROOM, ...options });
  const replies = [first, await pressed("이번 달 정산 완료")];
  has(replies[1].text, "미정산 8건 · 390,000원", "K-5 방에서 되묻는 글");
  hasNot(replies[1].text, "가계부: ", "K-5 방에는 가계부가 하나라 어느 가계부인지 적지 않는다");
  memberTalks(fx, "admin");
  has((await pressed(replies[1].names[0], { user: MEMBER_KEY })).text, "다른 분이 시작한 일이에요.", "K-5 다른 사람이 시작한 물음은 누를 수 없다");
  ok(!settingValue(fx, marksKey()), "K-5 그때 아무것도 쓰지 않는다");
  replies.push(await pressed(replies[1].names[0]), await pressed("정산 완료 되돌리기"), await pressed("이번 달 지수 지출 모두 도윤 지출로 바꿔줘"));
  replies.push(await pressed(replies[4].names[0]), await pressed("지출자 되돌리기"));
  has(replies[2].text, "정산 완료로 표시했어요.", "K-5 시작한 사람이 누르면 된다");
  for (const reply of replies) for (const button of reply.buttons) if (button.messageText !== undefined) ok(button.label.length <= 14 && button.messageText === button.label, `K-5 단추 이름이 곧 보내는 말이고 14자 이하다: ${button.label} → ${button.messageText}`);
  ok(spenders(fx).startsWith("m01:지") && marked(fx).length === 0, "K-5 되돌린 뒤 처음과 같다");
  // 여러 명이라 정산 글이 400자를 넘으면 단추를 단 카드가 뒤에 하나 더 온다.
  for (const [index, name] of ["하린", "서준", "민서", "유나"].entries()) {
    fx.db.users.push({ id: `user-v172-${index}`, nickname: name, kakao_user_key: `kakao_login:v229173-${index}`, created_at: "2026-11-01T00:00:00Z" });
    fx.db.household_members.push({ household_id: HOME, user_id: `user-v172-${index}`, role: "member", created_at: "2026-11-01T00:00:00Z" });
    fx.db.transactions.push(txRow(`big${index}`, `user-v172-${index}`, "2026-12-13", 1200000 + index * 7000, "식비", "모임", "카드"));
  }
  const long = await pressed("정산");
  ok(long.bubbles.length === 2 && long.bubbles[0].length > 400 && long.bubbles[1].startsWith("돈을 다 주고받았나요?"), `K-5 긴 정산 답 뒤의 카드(${long.bubbles.map((bubble) => bubble.length)}: ${long.bubbles[1]})`);
  eq(long.names, ["이번 달 정산 완료"], "K-5 뒤 카드의 단추");
});

// ── K-6 ─────────────────────────────────────────────────────────────
await scene("K-6 승인이 아닌 답", async (fx) => {
  fx.db.transactions.push(txRow("n01", WIFI, "2026-11-20", 52000, "식비", "김장", "현금"));
  const november = await say(fx, "지난달 정산 완료");
  eq(november.names, ["11월 1건 표시하기", "취소"], "K-6 다른 달이면 단추 이름도 다르다");
  const december = await say(fx, "이번 달 정산 완료");
  const old = await say(fx, november.names[0]);
  has(old.text, ["앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.", "‘12월 8건 표시하기’"], "K-6 대화에 남은 앞 카드의 단추");
  eq([old.names, marked(fx), marked(fx, "2026-11")], [december.names, [], []], "K-6 앞 카드의 단추로는 어느 달도 표시하지 않는다");
  for (const line of ["네?", "표시하기?", "12월 8건 표시하기?"]) { const again = await say(fx, line); ok(again.text.includes("표시할까요?") && again.result === "clarify" && !marked(fx).length, `K-6 묻는 말 ‘${line}’ 은 승인이 아니다: ${again.text.slice(0, 120)}`); }
  const late = await later(6, () => say(fx, "네"));
  ok(late.text.includes("표시할까요?") && !marked(fx).length, `K-6 물은 지 5분이 지난 ‘네’ 는 같은 확인을 다시 보인다: ${late.text.slice(0, 120)}`);
  has((await later(7, () => say(fx, "네"))).text, "8건 · 390,000원을 정산 완료로 표시했어요.", "K-6 다시 보인 뒤의 ‘네’ 는 승인이다");
  const asked = await say(fx, "정산 완료 되돌리기?");
  has(asked.text, ["마지막에 한꺼번에 바꾼 것은 이번 달 정산 완료 표시 8건이에요.", "아직 되돌리지 않았어요."], "K-6 묻는 말로는 되돌리지 않는다");
  eq([asked.names[0], marked(fx).length], ["정산 완료 되돌리기", 8], "K-6 되돌리는 단추를 준다");
  await say(fx, asked.names[0]);
  const ask = await say(fx, "정산 완료");
  has((await later(31, () => say(fx, ask.names[0]))).text, "지금 확인을 기다리는 일이 없어요.", "K-6 물은 지 30분이 지나면 단추로도 바꾸지 않는다");
  eq(marked(fx), [], "K-6 그때 아무것도 쓰지 않는다");
  const fresh = await say(fx, "정산 완료");
  has((await later(20, () => say(fx, fresh.names[0]))).text, "정산 완료로 표시했어요.", "K-6 단추는 5분이 지나도 된다(이름이 무엇인지 말한다)");
});
await scene("K-6 물은 뒤 구성원이 늘면", async (fx) => {
  const ask = await say(fx, "정산 완료");
  joinThird(fx);
  const again = await say(fx, ask.names[0]);
  has(again.text, ["물어본 뒤 내용이 바뀌어 다시 확인할게요.", "미정산 8건 · 390,000원", "정산: 하린 → 지수 130,000원 외 1건"], "K-6 나눌 금액이 달라지면 다시 묻는다");
  eq(marked(fx), [], "K-6 다시 묻는 동안은 쓰지 않는다");
});
await scene("K-6 열린 수정 창", async (fx) => {
  fx.db.transactions.push(txRow("m10", BIN, DAY, 4500, "카페/간식", "커피", "현금"));
  await say(fx, "수정 01번");
  has((await say(fx, "라떼")).text, "'라떼'로 바꾸는 건가요?", "K-6 수정 창의 되묻기");
  has((await say(fx, "바꾸기")).text, "'바꾸기'로 바꾸는 건가요?", "K-6 수정 창에서 ‘바꾸기’ 는 예전처럼 그 창의 값이다");
  const ask = await say(fx, "이번 달 정산 완료");
  has(ask.text, ["미정산 9건", "열려 있던 01번 수정은 닫았어요."], "K-6 물을 때 수정 창을 닫고 알린다");
  has((await say(fx, "네")).text, "9건 · 394,500원을 정산 완료로 표시했어요.", "K-6 그 뒤의 ‘네’ 는 이 물음의 답이다");
  eq(row(fx, "m10").memo, "커피", "K-6 닫은 창의 값은 저장하지 않는다");
  await say(fx, "정산 완료 되돌리기");
  await say(fx, "수정 01번");
  has((await say(fx, "이번 달 지수 지출 모두 도윤 지출로 바꿔줘")).text, "열려 있던 01번 수정은 닫았어요.", "K-6 지출자 바꾸기도 같다");
  has((await say(fx, "취소")).text, "그대로 두었어요. 아무것도 바꾸지 않았어요.", "K-6 ‘취소’ 도 이 물음의 취소다");
  hasNot((await say(fx, "정산 완료")).text, "수정은 닫았어요", "K-6 닫은 창이 없으면 그 줄이 없다");
});
// 열려 있던 다른 일이 한꺼번에 하는 말을 자기 값(메모·가계부 이름·초대코드)으로 받지 않는다.
const BULK_SAYS = [["12월 8건 표시하기", "지금 확인을 기다리는 일이 없어요."], ["지출자 일괄 변경", "한 사람의 지출을 다른 사람 지출로 한꺼번에 바꿀 수 있어요."], ["지출자 되돌리기", "지금 되돌릴 것이 없어요."], ["정산 완료 취소", "지금 되돌릴 것이 없어요."], ["미정산 내역", "이번 달 아직 정산하지 않은 지출"]];
await scene("K-6 열린 창·단계가 삼키지 않는 말", async (fx) => {
  fx.db.transactions.push(txRow("m10", BIN, DAY, 4500, "카페/간식", "커피", "현금"));
  for (const [line, want] of BULK_SAYS) {
    await say(fx, "수정 01번");
    has((await say(fx, line)).text, want, `K-6 열린 수정 창에서 ‘${line}’`);
  }
  await say(fx, "취소");
  eq([row(fx, "m10").memo, row(fx, "m10").user_id], ["커피", BIN], "K-6 그 말들로 기록이 바뀌지 않는다");
  const houses = fx.db.households.length;
  for (const open of [["새 가계부 만들기", "부부·가족"], ["가계부 참여"]]) for (const [line, want] of BULK_SAYS) {
    for (const step of open) await say(fx, step);
    has((await say(fx, line)).text, want, `K-6 ‘${open[0]}’ 단계에서 ‘${line}’`);
  }
  eq(fx.db.households.length, houses, "K-6 그 말들로 가계부를 만들지 않는다");
});
await scene("K-6 이름에 든 수·이름을 묻는 단계", async (fx) => {
  openRoom(fx);
  const count = fx.db.transactions.length;
  for (const line of ["이번 달 지수 10 지출 모두 도윤 지출로 옮겨줘", "이번 달 지수 10의 지출을 모두 도윤의 지출로 변경해 줘"]) for (const room of [ROOM, ""]) {
    const reply = await say(fx, room ? `@말해가계부 ${line}` : line, { room });
    ok(reply.text.includes("지수 10 → 도윤 · 5건 · 274,000원") && fx.db.transactions.length === count, `K-6 이름 속 수를 금액으로 저장하지 않는다(${room ? "단톡방" : "1:1"} ‘${line}’): ${reply.text.slice(0, 160)}`);
  }
  const ask = await say(fx, "정산 완료");
  await say(fx, "이름설정");
  has((await say(fx, ask.names[0])).text, "지금 확인을 기다리는 일이 없어요.", "K-6 이름을 묻는 단계에서 누른 앞 단추");
  eq(JSON.parse(settingValue(fx, `member_aliases:${HOME}`))[BIN], "지수 10", "K-6 단추 글이 이름이 되지 않는다");
}, { names: { [BIN]: "지수 10", [WIFI]: "도윤" } });
await scene("K-6 ‘모두’ 라는 이름", async (fx) => {
  has((await say(fx, "이번 달 지수 지출 모두 모두 지출로 바꿔줘")).text, "지수 → 모두 · 5건 · 274,000원", "K-6 새 지출자가 ‘모두’");
  has((await say(fx, "이번 달 모두 지출 모두 지수 지출로 바꿔줘")).text, "모두 → 지수 · 3건 · 116,000원", "K-6 바꿀 사람이 ‘모두’");
}, { names: { [BIN]: "지수", [WIFI]: "모두" } });
await scene("K-6 되돌릴 수 없는 기록", async (fx) => {
  row(fx, "m01").user_id = null;
  const ask = await say(fx, "이번 달 지출자를 모두 도윤으로 바꿔줘");
  has(ask.text, ["5건 · 274,000원", "지금 지출자가 없거나 나간 사람인 1건은 바꾼 뒤 되돌릴 수 없어요."], "K-6 묻기 전에 알린다");
  has((await say(fx, ask.names[0])).text, ["지출 5건의 지출자를 바꿨어요.", "지출자가 없거나 나간 사람이던 1건은 되돌릴 수 없어요."], "K-6 바꾼 답");
  has((await say(fx, "지출자 되돌리기")).text, ["지출 4건의 지출자를 되돌렸어요.", "원래 지출자가 없거나 나간 사람이던 1건은 되돌릴 수 없어 그대로예요."], "K-6 되돌린 답은 남은 건수를 말한다");
  eq([row(fx, "m01").user_id, row(fx, "m02").user_id], [WIFI, BIN], "K-6 되돌릴 수 있는 것만 돌아간다");
});

// ── W-1 ─────────────────────────────────────────────────────────────
await scene("W-1 거래 내역의 칩", async (fx) => {
  const plain = await page(fx, TAB);
  ok(!chips(plain.html).some((name) => /정산/.test(name)) && !plain.html.includes("data-settled="), `W-1 표시가 없는 달에는 칩·표가 없다(${chips(plain.html)})`);
  ok(plain.html.includes("여러 건 고르기"), "W-1 소유자에게 [여러 건 고르기] 가 있다");
  const view = await page(fx, pickPath());
  const sent = await send(fx, picking("settle", [valueOf(view.html, "m01"), valueOf(view.html, "m03")]));
  ok(sent.status === 303 && sent.location.includes("bulk=settle") && sent.location.includes("n=2"), `W-1 두 건 표시(${sent.location})`);
  const tab = await page(fx, TAB);
  has(chips(tab.html).join("|"), ["미정산 6", "정산 완료 2"], "W-1 표시가 있으면 칩이 생긴다");
  ok((tab.html.match(/data-settled="done"/g) || []).length === 2, "W-1 정산한 두 줄에 표가 붙는다");
  eq(txIds((await page(fx, `${TAB}&type=open`)).html), ["m02", "m04", "m05", "m06", "m07", "m08"], "W-1 미정산만 보기");
  eq(txIds((await page(fx, `${TAB}&type=done`)).html), ["m01", "m03"], "W-1 정산 완료만 보기");
  row(fx, "m03").user_id = BIN;
  const changed = await page(fx, `${TAB}&type=changed`);
  eq(txIds(changed.html), ["m03"], "W-1 지출자를 고친 기록은 ‘정산 뒤 바뀜’");
  has(chips(changed.html).join("|"), "정산 뒤 바뀜 1", "W-1 바뀐 기록의 칩");
  const failed = await broken(settingsRead("settled-marks"), () => page(fx, TAB));
  ok(failed.status === 200 && failed.html.includes("정산 완료 표시를 불러오지 못했어요.") && !chips(failed.html).some((name) => /정산/.test(name)), "W-1 못 읽으면 칩 대신 알린다");
  memberTalks(fx);
  const member = await page(fx, TAB, { cookie: await fx.cookieFor(WIFI) });
  ok(!member.html.includes("여러 건 고르기") && chips(member.html).some((name) => name.startsWith("정산 완료 ")), "W-1 구성원은 칩만 보고 고르기는 없다");
});

// ── W-2 ─────────────────────────────────────────────────────────────
await scene("W-2 고르고 바꾸기", async (fx) => {
  const view = await page(fx, pickPath());
  eq(pickValues(view.html).length, 8, "W-2 지출 여덟 건(수입은 없다)");
  ok(!/name="id"[^>]* checked/.test(view.html), "W-2 처음에는 아무것도 골라져 있지 않다");
  const all = await page(fx, pickPath("", "all"));
  eq((all.html.match(/name="id"[^>]* checked/g) || []).length, 8, "W-2 모두 고른 채 열기(스크립트가 없어도)");
  has(strip(all.html), "8건 · 390,000원", "W-2 고른 건수와 합계");
  has(view.html, ['value="settle"', 'value="payer"', "누가 낸 것으로 바꿀까요?"], "W-2 단추 둘");
  eq(pickValues((await page(fx, pickPath(`&category=${encodeURIComponent("식비")}`))).html).map((value) => value.split("~")[0]).sort(), ["m01", "m05"], "W-2 분류로 좁히기");
  eq(pickValues((await page(fx, pickPath("&from=2026-12-05&to=2026-12-08"))).html).map((value) => value.split("~")[0]).sort(), ["m04", "m05", "m06"], "W-2 날짜로 좁히기");
  const dayLink = formFields(all.html, "/my/transactions/bulk");
  ok(dayLink.found && dayLink.fields.get("household_id") === HOME && dayLink.fields.getAll("id").length === 8, "W-2 폼이 고른 기록을 모두 보낸다");
  const payer = await send(fx, picking("payer", ["m01", "m02"].map((id) => valueOf(view.html, id)), [["to", WIFI]]));
  ok(payer.location.includes("bulk=payer") && payer.location.includes("n=2") && row(fx, "m01").user_id === WIFI && row(fx, "m04").user_id === BIN, `W-2 고른 두 건만 바뀐다(${payer.location})`);
  const back = await page(fx, payer.location);
  has(strip(back.html), ["12월 지출 2건 · 230,200원의 지출자를 도윤으로 바꿨어요.", "되돌리기"], "W-2 결과와 되돌리기");
  const at = back.html.match(/name="at" value="([^"]+)"/)?.[1];
  has(strip((await page(fx, pickPath())).html), "마지막 · 12월 2건 지출자 바꿈", "W-2 다시 열어도 마지막 한 일이 있다");
  const undone = await send(fx, [["action", "undo"], ["at", at]]);
  ok(undone.location.includes("bulk=undone") && undone.location.includes("n=2") && row(fx, "m01").user_id === BIN, `W-2 되돌리기(${undone.location})`);
  ok((await send(fx, [["action", "undo"], ["at", at]])).location.includes("bulk=undo_none"), "W-2 두 번째 되돌리기는 할 것이 없다");
  // 표시하고 지우기.
  await send(fx, picking("settle", pickValues(view.html).slice(0, 3)));
  const doneView = await page(fx, pickPath("&type=done"));
  eq(pickValues(doneView.html).length, 3, "W-2 정산 완료만 보기");
  has(doneView.html, "정산 표시 지우기", "W-2 정산 완료 보기의 단추");
  hasNot(doneView.html, 'value="settle"', "W-2 정산 완료 보기에는 표시 단추가 없다");
  ok((await send(fx, picking("settle", pickValues(doneView.html)))).location.includes("bulk=same"), "W-2 이미 정산 완료면 ‘이미’ 라고 한다");
  const cleared = await send(fx, picking("clear", pickValues(doneView.html)));
  ok(cleared.location.includes("bulk=clear") && marked(fx).length === 0, `W-2 정산 표시 지우기(${cleared.location})`);
});
await scene("W-2 화면을 연 뒤 바뀜·빈 선택·한도", async (fx) => {
  const view = await page(fx, pickPath());
  const values = pickValues(view.html);
  row(fx, "m05").amount = 36500;
  const stale = await send(fx, picking("settle", values));
  ok(stale.location.includes("bulk=stale") && !settingValue(fx, marksKey()), "W-2 하나라도 금액이 다르면 아무것도 바꾸지 않는다");
  has(strip((await page(fx, stale.location)).html), "화면을 연 뒤 기록이 바뀌어 아무것도 바꾸지 않았어요.", "W-2 까닭을 알린다");
  row(fx, "m05").amount = 36000;
  row(fx, "m05").user_id = BIN;
  ok((await send(fx, picking("settle", values))).location.includes("bulk=stale"), "W-2 지출자가 달라져도 바꾸지 않는다");
  row(fx, "m05").user_id = WIFI;
  // 화면을 연 뒤 정산 완료가 된 기록의 지출자는 묵은 화면으로 바꾸지 않는다(지금 상태를 보이는 화면에서 고르면 바뀐다).
  await send(fx, picking("settle", [valueOf(view.html, "m02")]));
  const before = spenders(fx);
  ok((await send(fx, picking("payer", [valueOf(view.html, "m01"), valueOf(view.html, "m02")], [["to", WIFI]]))).location.includes("bulk=stale") && spenders(fx) === before, `W-2 그사이 정산 완료가 된 기록의 지출자는 바꾸지 않는다(${spenders(fx)})`);
  ok((await send(fx, picking("payer", [valueOf((await page(fx, pickPath("&type=all"))).html, "m02")], [["to", WIFI]]))).location.includes("bulk=payer") && row(fx, "m02").user_id === WIFI, "W-2 지금 화면에서 고른 정산 완료 기록은 바꿀 수 있다");
  row(fx, "m02").user_id = BIN;
  await send(fx, picking("clear", [valueOf((await page(fx, pickPath("&type=all"))).html, "m02")]));
  eq(marked(fx), [], "W-2 표시를 지워 처음으로");
  const unread = await broken(({ url, method }) => method === "GET" && url.pathname.endsWith("/rest/v1/transactions"), () => send(fx, picking("settle", values)));
  ok(unread.location.includes("bulk=failed") && !marked(fx).length, `W-2 기록을 못 읽었으면 ‘결과 모름’ 이 아니라 바꾸지 않은 것이다(${unread.location})`);
  ok((await send(fx, picking("settle", []))).location.includes("bulk=none"), "W-2 고르지 않으면 골라 달라고 한다");
  ok((await send(fx, picking("payer", values))).location.includes("bulk=to"), "W-2 누구로 바꿀지 없으면 골라 달라고 한다");
  ok((await send(fx, picking("payer", values, [["to", "user-outside"]]))).location.includes("bulk=to"), "W-2 구성원이 아닌 사람으로는 바꾸지 않는다");
  ok((await send(fx, picking("settle", [...values, "other-household-row~1~-~o"]))).location.includes("bulk=stale") && !marked(fx).length, "W-2 이 달에 없는 기록 번호가 섞이면 바꾸지 않는다");
  ok((await send(fx, picking("settle", Array.from({ length: 501 }, (_, index) => `x${index}~1~-~o`)))).location.includes("bulk=limit"), "W-2 501건은 거절");
  for (let index = 0; index < 520; index += 1) fx.db.transactions.push(txRow(`big${index}`, index % 2 ? BIN : WIFI, "2026-12-12", 1000, "식비", "묶음", "현금"));
  const big = await page(fx, pickPath("", "all"));
  eq(pickValues(big.html).length, 500, "W-2 한 화면은 500건까지");
  has(strip(big.html), "조건에 맞는 기록이 528건이라 최근 500건만 보여요.", "W-2 나머지는 좁혀서 고르라고 알린다");
  const sent = await send(fx, picking("settle", pickValues(big.html)));
  ok(sent.location.includes("n=500") && marked(fx).length === 500, `W-2 500건 표시(${sent.location})`);
});
await scene("W-2 화면을 연 뒤 지출자가 바뀜", async (fx) => {
  joinThird(fx);
  const html = (await page(fx, pickPath())).html;
  const two = ["m01", "m02"].map((id) => valueOf(html, id));
  row(fx, "m01").user_id = "user-third"; // 다른 관리자가 그사이 하린의 지출로 고쳤다.
  ok((await send(fx, picking("payer", two, [["to", WIFI]]))).location.includes("bulk=stale") && row(fx, "m01").user_id === "user-third" && row(fx, "m02").user_id === BIN, "W-2 화면에서 본 지출자가 아니면 하나도 바꾸지 않는다");
  row(fx, "m01").user_id = WIFI; // 이미 바꾸려던 사람이 됐다.
  const one = await send(fx, picking("payer", two, [["to", WIFI]]));
  ok(one.location.includes("bulk=payer") && one.location.includes("n=1") && one.location.includes("s=1") && row(fx, "m02").user_id === WIFI, `W-2 이미 그 사람인 기록은 빼고 바꾼다(${one.location})`);
  ok((await send(fx, picking("payer", two, [["to", WIFI]]))).location.includes("bulk=same"), "W-2 같은 단추를 두 번 누르면 ‘이미’ 라고 한다");
});
await scene("W-2 되돌리기가 건드리지 않는 것", async (fx) => {
  const html = (await page(fx, pickPath())).html;
  const atOf = (text) => text.match(/name="at" value="([^"]+)"/)?.[1];
  // 앞 화면에 남은 되돌리기 단추는 그 뒤에 한 일을 되돌리지 않는다.
  await send(fx, picking("settle", [valueOf(html, "m01")]));
  const first = atOf((await page(fx, pickPath())).html);
  await send(fx, picking("settle", [valueOf(html, "m02")]));
  const second = atOf((await page(fx, pickPath())).html);
  ok(!!first && !!second && first !== second, "W-2 되돌리기 단추는 어느 일의 것인지 안다");
  ok((await send(fx, [["action", "undo"], ["at", first]])).location.includes("bulk=undo_none") && marked(fx).join() === "m01,m02", "W-2 앞 화면의 되돌리기로 그 뒤의 일을 되돌리지 않는다");
  // 되돌리기 전에 다른 관리자가 지우고 다시 표시했으면 그 표시는 그 사람의 것이다.
  memberTalks(fx, "admin");
  const wifi = await fx.cookieFor(WIFI);
  const doneHtml = async () => (await page(fx, pickPath("&type=done"), { cookie: wifi })).html;
  await send(fx, picking("clear", [valueOf(await doneHtml(), "m02")]), { cookie: wifi });
  await send(fx, picking("settle", [valueOf((await page(fx, pickPath(), { cookie: wifi })).html, "m02")]), { cookie: wifi });
  const none = await send(fx, [["action", "undo"], ["at", second]]);
  ok(none.location.includes("n=0") && none.location.includes("s=1") && marked(fx).join() === "m01,m02", `W-2 다른 관리자가 다시 단 표시는 지우지 않는다(${none.location}, ${marked(fx)})`);
});
await scene("W-2 되돌리기 7일", async (fx) => {
  await send(fx, picking("settle", pickValues((await page(fx, pickPath())).html)));
  const visit = async () => { const cookie = await fx.cookieFor(BIN); return { cookie, html: (await page(fx, pickPath("&type=all"), { cookie })).html }; }; // 그날 다시 로그인한 화면
  await later(6 * 1440, async () => { const { html } = await visit(); ok(pickValues(html).length === 8 && html.includes('value="undo"'), "W-2 여섯째 날에는 되돌릴 수 있다"); });
  await later(8 * 1440, async () => {
    const { cookie, html } = await visit();
    ok(pickValues(html).length === 8 && !html.includes('value="undo"'), "W-2 7일이 지나면 되돌리기를 보이지 않는다");
    has((await say(fx, "정산 완료 되돌리기")).text, "지금 되돌릴 것이 없어요.", "W-2 카톡으로도 되돌리지 않는다");
    const direct = await send(fx, [["action", "undo"]], { cookie });
    ok(direct.location.includes("bulk=undo_none") && marked(fx).length === 8, `W-2 바로 보내도 그대로다(${direct.location})`);
  });
});
await scene("W-2 권한", async (fx) => {
  const values = pickValues((await page(fx, pickPath())).html);
  const wifi = await fx.cookieFor(WIFI);
  for (const role of ["member", "viewer"]) {
    memberTalks(fx, role);
    const view = await page(fx, pickPath(), { cookie: wifi });
    ok(!view.html.includes('id="bulkPick"'), `W-2 ${role} 은 고르기 화면을 열 수 없다`);
    for (const fields of [picking("settle", values), picking("payer", values, [["to", WIFI]]), [["action", "undo"], ["at", "x"]]]) ok(/err=(?:manage_required|no_household)/.test((await send(fx, fields, { cookie: wifi })).location), `W-2 ${role} 의 보내기는 거절(${fields[0][1]})`);
  }
  memberTalks(fx, "admin");
  ok((await page(fx, pickPath(), { cookie: wifi })).html.includes('id="bulkPick"'), "W-2 관리자는 고를 수 있다");
  ok((await send(fx, picking("settle", values.slice(0, 1)), { cookie: wifi })).location.includes("bulk=settle"), "W-2 관리자는 표시할 수 있다");
  hasNot((await page(fx, pickPath())).html, 'name="at"', "W-2 남이 한 일의 되돌리기는 보이지 않는다");
  for (const household of ["house-nope", ""]) ok((await post(fx, "/my/transactions/bulk", new URLSearchParams([["household_id", household], ["month", MONTH], ...picking("settle", values)]))).location.includes("err=no_household"), `W-2 남의 가계부·빈 가계부 번호는 거절(‘${household}’ — 첫 가계부에 쓰지 않는다)`);
  ok((await send(fx, picking("settle", values), { cookie: "" })).location.startsWith("/my"), "W-2 로그인이 없으면 로그인으로");
  const cross = await app.fetch(new Request(`${BASE}/my/transactions/bulk`, { method: "POST", headers: { cookie: fx.cookie, "content-type": "application/x-www-form-urlencoded", origin: "https://evil.example", "sec-fetch-site": "cross-site" }, body: new URLSearchParams(picking("settle", values)).toString() }), fx.env, { waitUntil() {}, passThroughOnException() {} });
  ok(cross.status === 403 && marked(fx).length === 1, `W-2 다른 출처의 POST 는 막는다(${cross.status})`);
});
await scene("W-2 저장 실패·되돌리기가 중간에 실패", async (fx) => {
  joinThird(fx);
  const view = await page(fx, pickPath());
  const values = pickValues(view.html);
  const failed = await broken(bulkRpc, () => send(fx, picking("payer", values, [["to", "user-third"]])), { status: 400 });
  ok(failed.location.includes("bulk=failed") && !settingValue(fx, undoKey()) && row(fx, "m01").user_id === BIN, `W-2 DB 거절 = 그대로(${failed.location})`);
  // 앞에 한 일의 되돌리기는, 바꾸지 못한 일 때문에 사라지지 않는다.
  await send(fx, picking("settle", [values[0]]));
  const kept = settingValue(fx, undoKey());
  ok((await broken(bulkRpc, () => send(fx, picking("payer", values.slice(1), [["to", "user-third"]])), { status: 400 })).location.includes("bulk=failed") && !!kept && settingValue(fx, undoKey()) === kept, "W-2 바꾸지 못하면 앞에 한 일의 되돌리기가 그대로 남는다");
  ok((await send(fx, [["action", "undo"]])).location.includes("bulk=undone") && !marked(fx).length, "W-2 그 되돌리기를 누를 수 있다");
  // 저장은 됐는데 답을 잃었다 — 실패라고 하지 않고, 되돌리기를 남긴다.
  const lost = await broken(bulkRpc, () => send(fx, picking("payer", [valueOf(view.html, "m02")], [["to", "user-third"]])), { after: true });
  ok(lost.location.includes("bulk=unknown") && row(fx, "m02").user_id === "user-third" && !!settingValue(fx, undoKey()), `W-2 답을 잃으면 모른다고 한다(${lost.location})`);
  ok((await send(fx, [["action", "undo"]])).location.includes("bulk=undone") && row(fx, "m02").user_id === BIN, "W-2 바뀐 것을 보고 되돌릴 수 있다");
  const busy = await broken(({ url, init }) => url.pathname.endsWith("/rpc/accountbook_claim_operation") && String(init.body || "").includes("household-settings-rmw"), () => send(fx, picking("settle", values)));
  ok(/bulk=(?:busy|failed|unknown)/.test(busy.location) && !marked(fx).length, `W-2 잠금을 못 잡으면 쓰지 않는다(${busy.location})`);
  await send(fx, picking("payer", values, [["to", "user-third"]]));
  ok(ids().every((id) => row(fx, id).user_id === "user-third"), "W-2 여덟 건을 하린의 지출로");
  const at = (await page(fx, pickPath())).html.match(/name="at" value="([^"]+)"/)?.[1];
  let rpc = 0;
  const part = await broken((request) => bulkRpc(request) && (rpc += 1) === 2, () => send(fx, [["action", "undo"], ["at", at]]), { status: 400 });
  ok(part.location.includes("bulk=undo_part") && part.location.includes("n=5") && part.location.includes("s=3"), `W-2 앞사람 몫만 되돌아간 것을 알린다(${part.location})`);
  const partView = await page(fx, part.location);
  has(strip(partView.html), ["5건만 되돌렸어요.", "3건은 저장하지 못해 아직 그대로예요."], "W-2 나머지 건수");
  ok(partView.html.includes('value="undo"') && !!settingValue(fx, undoKey()), "W-2 되돌리기를 다시 누를 수 있다");
  const rest = await send(fx, [["action", "undo"], ["at", at]]);
  ok(rest.location.includes("bulk=undone") && rest.location.includes("n=3") && rest.location.includes("s=0") && ids(BIN).every((id) => row(fx, id).user_id === BIN) && ids(WIFI).every((id) => row(fx, id).user_id === WIFI), `W-2 다시 누르면 나머지도 되돌아가고, 앞서 되돌린 건수를 ‘그대로’ 라고 하지 않는다(${rest.location} · ${spenders(fx)})`);
  hasNot(strip((await page(fx, rest.location)).html), "그대로예요", "W-2 다 되돌렸으면 남은 건수를 말하지 않는다");
  // 그사이 손으로 이미 돌려놓았거나 다른 사람으로 고친 기록.
  await send(fx, picking("payer", [valueOf(view.html, "m01"), valueOf(view.html, "m02")], [["to", WIFI]]));
  const again = (await page(fx, pickPath())).html.match(/name="at" value="([^"]+)"/)?.[1];
  row(fx, "m01").user_id = BIN;
  row(fx, "m02").user_id = "user-third";
  const nothing = await send(fx, [["action", "undo"], ["at", again]]);
  ok(nothing.location.includes("n=0") && nothing.location.includes("s=1") && row(fx, "m02").user_id === "user-third", `W-2 따로 바뀐 기록은 건드리지 않는다(${nothing.location})`);
  has(strip((await page(fx, nothing.location)).html), ["되돌릴 기록이 없어요.", "그 뒤에 따로 바뀌었거나 되돌릴 수 없는 1건은 그대로예요."], "W-2 되돌릴 것이 없으면 없다고 한다");
  // 지출자가 없던 기록은 되돌릴 수 없다 — 바꾼 글과 되돌린 글이 모두 그 건수를 말한다.
  row(fx, "m01").user_id = null;
  row(fx, "m02").user_id = BIN;
  const mixed = await send(fx, picking("payer", await (async () => { const html = (await page(fx, pickPath())).html; return ["m01", "m02"].map((id) => valueOf(html, id)); })(), [["to", WIFI]]));
  has(strip((await page(fx, mixed.location)).html), "그중 1건은 원래 지출자가 없거나 나간 사람이라 되돌릴 수 없어요.", "W-2 되돌릴 수 없는 건수를 알린다");
  const half = await send(fx, [["action", "undo"]]);
  ok(half.location.includes("n=1") && half.location.includes("s=1"), `W-2 되돌린 건수와 남은 건수(${half.location})`);
  has(strip((await page(fx, half.location)).html), ["1건을 되돌렸어요.", "그 뒤에 따로 바뀌었거나 되돌릴 수 없는 1건은 그대로예요."], "W-2 되돌린 뒤에도 남은 건수를 말한다");
});
await scene("W-2 쓰기 차례", async (fx) => {
  const view = await page(fx, pickPath());
  for (const [label, fields] of [["표시", picking("settle", [valueOf(view.html, "m01")])], ["지출자", picking("payer", [valueOf(view.html, "m02")], [["to", WIFI]])]]) {
    const order = [];
    const restore = intercept(({ url, method, init }) => {
      const text = decodeURIComponent(url.search) + String(init.body || "");
      if (url.pathname.endsWith("/rpc/accountbook_claim_operation") && text.includes("household-settings-rmw")) order.push("잠금");
      else if (method !== "GET" && text.includes("household-settings-rmw")) order.push("풂");
      else if (method !== "GET" && text.includes("bulk-undo:v1")) order.push("되돌리기 줄");
      else if (method !== "GET" && text.includes("settled-marks:v1")) order.push("표시");
      else if (url.pathname.endsWith("/rpc/accountbook_bulk_transactions_v227")) order.push("지출자");
      return null;
    });
    try { await send(fx, fields); } finally { restore(); }
    eq([...new Set(order)], label === "표시" ? ["잠금", "표시", "되돌리기 줄", "풂"] : ["잠금", "되돌리기 줄", "지출자", "풂"], `W-2 ${label}: 되돌리기 줄도 가계부 잠금 안에서 쓴다`);
  }
});

await scene("W-2 모르는 결과 값", async (fx) => {
  const plain = strip((await page(fx, pickPath())).html);
  for (const code of ["constructor", "__proto__", "toString", "nope"]) eq(strip((await page(fx, pickPath(`&bulk=${code}`))).html), plain, `W-2 주소의 모르는 결과 값(${code})은 아무 안내도 만들지 않는다`);
  has((await page(fx, pickPath("&bulk=limit"))).html, `한 번에 ${BULK_LIMIT_V229173}건까지 바꿀 수 있어요.`, "W-2 아는 결과 값");
});

// ── W-3 ─────────────────────────────────────────────────────────────
await scene("W-3 정산 화면", async (fx) => {
  const path = `/settlement-summary?month=${MONTH}&household_id=${HOME}`;
  const first = strip((await page(fx, path)).html);
  has(first, ["390,000", "79,000"], "W-3 표시가 없으면 예전 금액");
  const view = await page(fx, pickPath());
  await send(fx, picking("settle", ids(BIN).map((id) => valueOf(view.html, id))));
  const open = await page(fx, path);
  has(strip(open.html), ["116,000", "58,000", "카톡이나 거래 내역에서 표시한 정산은 이 이력에 남지 않아요."], "W-3 미정산만 계산");
  hasNot(strip(open.html), "390,000", "W-3 정산한 금액은 계산에 없다");
  has(strip((await page(fx, `${path}&settled=all`)).html), "390,000", "W-3 모두 보기");
  const failed = await broken(settingsRead("settled-marks"), () => page(fx, path));
  ok(failed.status === 200 && failed.html.includes("불러오지 못해 금액을 보이지 않아요.") && !strip(failed.html).includes("58,000"), "W-3 못 읽으면 금액을 보이지 않는다");
  const form = formFields(open.html, "/my/settlement/save");
  ok(form.found, "W-3 완료 저장 칸");
  form.fields.append("confirmed", "yes");
  const saved = await post(fx, "/my/settlement/save", form.fields);
  ok(saved.location.includes("settlement_completed") && marked(fx).length === 8, `W-3 완료 저장이 표시까지 단다(${saved.location}, ${marked(fx).length})`);
  const after = strip((await page(fx, path)).html);
  has(after, "116,000", "W-3 이력에는 이번에 저장한 금액");
  has(after, "미정산 기록이 없어 새로 저장할 것이 없어요.", "W-3 모두 정산했으면 저장할 것이 없다고 한다");
});
await scene("W-3 저장하는 사이·표시 결과·지출자 없는 기록만", async (fx) => {
  const path = `/settlement-summary?month=${MONTH}&household_id=${HOME}`;
  const fields = async () => { const form = formFields((await page(fx, path)).html, "/my/settlement/save"); form.fields.append("confirmed", "yes"); return form.fields; };
  const history = () => JSON.parse(settingValue(fx, `settlement_history:${HOME}`) || "[]");
  // 잠금을 얻는 사이 다른 관리자가 한 건을 먼저 정산했다.
  const opened = await fields();
  let once = true;
  const restore = intercept(({ url, init }) => {
    if (once && url.pathname.endsWith("/rpc/accountbook_claim_operation") && String(init.body || "").includes("household-settings-rmw")) { once = false; putSetting(fx, marksKey(), JSON.stringify({ v: 1, b: [["2026-12-16T00:00:00.000Z", WIFI, "web"]], p: [BIN], m: { m01: [0, 48200, 1] } })); }
    return null;
  });
  let raced;
  try { raced = await post(fx, "/my/settlement/save", opened); } finally { restore(); }
  ok(!once && raced.location.includes("err=settlement_changed") && history().length === 0 && marked(fx).join() === "m01", `W-3 이미 정산한 기록을 이력에 또 넣지 않는다(${raced.location})`);
  // 이력은 저장됐는데 표시 쓰기가 실패하거나 답을 잃었다.
  const markWrite = ({ url, method, init }) => ["POST", "PATCH"].includes(method) && url.pathname.endsWith("/accountbook_settings") && (decodeURIComponent(url.search) + String(init.body || "")).includes("settled-marks:v1");
  const first = await fields();
  const refused = await broken(markWrite, () => post(fx, "/my/settlement/save", first), { status: 400 });
  ok(refused.location.includes("settlement_completed_unmarked") && history().length === 1 && marked(fx).length === 1, `W-3 표시를 못 달았으면 그렇게 말한다(${refused.location})`);
  has(strip((await page(fx, refused.location)).html), "‘정산 완료’ 표시를 달지 못했어요.", "W-3 달지 못한 글");
  const second = await fields();
  const lost = await broken(markWrite, () => post(fx, "/my/settlement/save", second), { after: true });
  ok(lost.location.includes("settlement_completed_unsure") && history().length === 1 && marked(fx).length === 8, `W-3 달렸는지 모르면 모른다고 한다(${lost.location}, 이력 ${history().length})`);
  const unsure = await page(fx, lost.location);
  has(strip(unsure.html), ["표시가 달렸는지 확인하지 못했어요.", "미정산 기록 보기"], "W-3 모르는 글");
  hasNot(strip(unsure.html), "달지 못했어요", "W-3 모르는 것을 실패라고 하지 않는다");
  // 같은 완료를 두 번 보냈다 — 바뀌었다고 겁주지 않고, 이력도 하나다.
  const clean = () => { for (const name of [marksKey(), `settlement_history:${HOME}`]) fx.db.accountbook_settings = fx.db.accountbook_settings.filter((item) => item.key !== name); };
  clean();
  const twice = await fields();
  ok((await post(fx, "/my/settlement/save", twice)).location.includes("msg=settlement_completed") && history().length === 1, "W-3 첫 저장");
  const pressed = await post(fx, "/my/settlement/save", twice);
  ok(pressed.location.includes("msg=settlement_already_completed") && history().length === 1, `W-3 두 번 눌러도 이력은 하나다(${pressed.location})`);
  ok((await later(6, () => post(fx, "/my/settlement/save", twice))).location.includes("err=settlement_changed") && history().length === 1, "W-3 한참 뒤 묵은 화면에서 누른 것은 다시 확인하게 한다");
  // 남은 미정산이 모두 지출자 없는 기록이면 저장할 것이 없다.
  clean();
  fx.db.transactions = fx.db.transactions.filter((item) => item.household_id !== HOME || item.id === "m01");
  const before = await fields();
  row(fx, "m01").user_id = null;
  const nobody = await page(fx, path);
  has(strip(nobody.html), ["아직 정산하지 않은 지출 1건 · 48,200원", "지출자가 없어 정산 계산에 들지 않아요.", "지출자가 있는 미정산 기록이 없어 저장할 것이 없어요."], "W-3 지출자 없는 기록만 남음");
  ok(!formFields(nobody.html, "/my/settlement/save").found, "W-3 저장 칸을 두지 않는다");
  const pick = nobody.html.match(/href="([^"]+)"[^>]*>지출자 정하기</)?.[1]?.replace(/&amp;/g, "&");
  eq(pickValues((await page(fx, pick)).html).map((value) => value.split("~")[0]), ["m01"], "W-3 [지출자 정하기] 는 그 기록만 고르는 화면이다");
  before.delete("preview_digest");
  ok((await post(fx, "/my/settlement/save", before)).location.includes("err=settlement_nothing_open") && !settingValue(fx, marksKey()), "W-3 바로 보내도 저장하지 않는다");
});

// ── R-1 ─────────────────────────────────────────────────────────────
await scene("R-1 환불 연결", async (fx) => {
  fx.env.REFUND_LINKS_ENABLED = "1";
  fx.db.transactions = [...fx.db.transactions.filter((item) => item.household_id !== HOME), txRow("e1", BIN, "2026-12-03", 100000, "생활용품", "의자", "카드"), txRow("e2", WIFI, "2026-12-05", 30000, "식비", "점심", "카드"), txRow("r1", BIN, "2026-12-12", 40000, "환급", "의자 환불", "카드", "income")];
  fx.db.accountbook_refund_links = [{ id: "link-a", household_id: HOME, expense_id: "e1", refund_id: "r1", amount: 40000, created_by: BIN, created_at: "2026-12-14T01:00:00Z" }];
  has((await say(fx, "정산")).text, "15,000", "R-1 환불을 뺀 정산");
  await say(fx, "정산 완료");
  has((await say(fx, "표시하기")).text, "지출 2건 · 130,000원을 정산 완료로 표시했어요.", "R-1 건수는 지출만 센다");
  eq(marked(fx), ["e1", "e2", "r1~e1"], "R-1 이어진 환불 연결에도 표시가 달린다");
  has((await say(fx, "정산")).text, "모두 정산 완료예요.", "R-1 환급이 다음 정산에 다시 나오지 않는다");
  has((await say(fx, "정산 완료 되돌리기")).text, "정산 완료 표시 2건을 되돌렸어요.", "R-1 되돌린 건수도 지출만 센다");
  eq(marked(fx), [], "R-1 환급의 표시도 함께 지운다");
  // 환급 하나가 두 지출에 나뉘었다: 한쪽만 정산해도 다른 쪽에 이어진 몫은 다음 정산에 남는다.
  fx.db.accountbook_refund_links = [["link-a", "e1", 25000], ["link-b", "e2", 15000]].map(([id, expense, amount]) => ({ id, household_id: HOME, expense_id: expense, refund_id: "r1", amount, created_by: BIN, created_at: "2026-12-14T01:00:00Z" }));
  const view = await page(fx, pickPath());
  await send(fx, picking("settle", [valueOf(view.html, "e1")]));
  eq(marked(fx), ["e1", "r1~e1"], "R-1 고른 지출에 이어진 몫만 표시한다");
  has((await say(fx, "정산")).text, ["15,000원(환불 15,000원 뺌)을", "한 사람 몫: 7,500원"], "R-1 남은 지출은 그 지출의 환불만 빼고 계산한다");
  // 이미 정산한 지출에 나중에 이은 환불은 다음 정산에 들고, 카톡 달 정산이 그것까지 표시한다.
  fx.db.accountbook_refund_links.push({ id: "link-c", household_id: HOME, expense_id: "e1", refund_id: "r2", amount: 8000, created_by: BIN, created_at: "2026-12-15T01:00:00Z" });
  fx.db.transactions.push(txRow("r2", BIN, "2026-12-14", 8000, "환급", "의자 나사 환불", "카드", "income"));
  const all = await page(fx, pickPath("&type=all"));
  ok((await send(fx, picking("settle", [valueOf(all.html, "e1")]))).location.includes("bulk=same") && !marked(fx).includes("r2~e1"), "R-1 이미 정산 완료인 지출을 다시 고르면 나중에 이은 환불만 따로 표시하지 않는다");
  const ask = await say(fx, "정산 완료");
  has(ask.text, "미정산 1건 · 30,000원", "R-1 달 정산의 건수는 지출만");
  await say(fx, ask.names[0]);
  eq(marked(fx), ["e1", "e2", "r1~e1", "r1~e2", "r2~e1"], "R-1 달 정산은 그 계산에 든 연결을 모두 표시한다");
  has((await say(fx, "정산")).text, "모두 정산 완료예요.", "R-1 그 뒤에는 남은 것이 없다");
});

// ── D-1 ─────────────────────────────────────────────────────────────
// 소유자가 카카오 계정으로 본인 확인을 마친 쿠키(validate-data-fixes-v22976.mjs 와 같은 길 — 카카오 답은 지어낸 것).
async function deleteReauthCookie(fx) {
  Object.assign(fx.env, { KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa-rest-api-key", KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback` });
  const json = (value) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
  const pairs = (headers) => headers.getSetCookie().map((value) => value.split(";")[0]);
  const get = (path, cookie) => app.fetch(new Request(`${BASE}${path}`, { headers: { cookie } }), fx.env, { waitUntil() {}, passThroughOnException() {} });
  const restore = intercept(({ url }) => url.hostname === "kauth.kakao.com" ? json({ access_token: "synthetic-token", token_type: "bearer" }) : url.hostname === "kapi.kakao.com" ? json({ id: 2265, properties: { nickname: "Bin" } }) : null);
  try {
    const start = await get(`/auth/kakao/start?reauth=household-delete&household_id=${HOME}&return_to=${encodeURIComponent(`/my/households?manage=${HOME}#manage`)}`, fx.cookie);
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const callback = await get(`/auth/kakao/callback?code=qa-code&state=${encodeURIComponent(state)}`, [fx.cookie, ...pairs(start.headers)].join("; "));
    return pairs(callback.headers).find((value) => value.startsWith("ab_household_delete_reauth=")) || "";
  } finally { restore(); }
}
await scene("D-1 가계부 삭제", async (fx) => {
  const view = await page(fx, pickPath());
  await send(fx, picking("settle", pickValues(view.html)));
  ok(!!settingValue(fx, marksKey()) && !!settingValue(fx, undoKey()), "D-1 표시와 되돌리기 줄이 있다");
  putSetting(fx, marksKey("2026-11"), '{"v":1,"b":[],"p":[],"m":{}}');
  putSetting(fx, marksKey(MONTH, "house-homestead"), '{"v":1,"b":[],"p":[],"m":{}}');
  putSetting(fx, undoKey(BIN, "house-homestead"), "{}");
  const name = fx.db.households.find((item) => item.id === HOME).name;
  const reauth = await deleteReauthCookie(fx);
  const gone = await post(fx, "/my/household/delete", { household_id: HOME, month: MONTH, confirm_name: name, understand_members: "1" }, { cookie: [fx.cookie, reauth].join("; ") });
  ok(!fx.db.households.some((item) => item.id === HOME) && /[?&]msg=household_deleted(?:&|$|#)/.test(gone.decoded), `D-1 가계부가 지워졌다(${gone.status} ${gone.decoded})`);
  eq([settingValue(fx, marksKey()), settingValue(fx, marksKey("2026-11")), settingValue(fx, undoKey())], [undefined, undefined, undefined], "D-1 표시(달마다)와 되돌리기 줄도 지워졌다");
  ok(!!settingValue(fx, marksKey(MONTH, "house-homestead")) && !!settingValue(fx, undoKey(BIN, "house-homestead")), "D-1 앞머리가 같은 다른 가계부의 줄은 남는다");
});

// ── C-1 · Q-1 ───────────────────────────────────────────────────────
await scene("C-1 분류 제안과 분류로 보기", async (fx) => {
  const mine = ["반려식물", "현장$$비품"];
  if (ABSENT) putSetting(fx, `custom_categories:${HOME}`, JSON.stringify(mine.map((name, index) => ({ id: `settings_v172_${index}`, household_id: HOME, name, type: "expense", sort_order: 100 }))));
  const suggested = (html) => { const list = String(html).match(/<datalist id="categoryList">([\s\S]*?)<\/datalist>/)?.[1] || ""; return mine.filter((name) => list.includes(`value="${name}"`)); };
  const want = ABSENT ? mine : [];
  const home = await counted(() => page(fx, `/app?month=${MONTH}&household_id=${HOME}`));
  const tab = await counted(() => page(fx, TAB));
  const pick = await counted(() => page(fx, pickPath()));
  const edit = await counted(() => page(fx, `/transactions/edit?id=m01&household_id=${HOME}`));
  const day = await counted(() => page(fx, `/u/api/day-transactions?date=2026-12-02&household=${HOME}`));
  eq([suggested(home.value.html), suggested(tab.value.html), suggested(edit.value.html)], [want, want, want], "C-1 홈·거래 내역·수정 화면의 분류 제안(F-27)");
  const sheet = JSON.parse(day.value.html);
  eq(mine.filter((name) => (sheet.categories || []).includes(name)), want, "C-1 날짜 시트의 분류 제안(F-27)");
  eq((sheet.members || []).map((member) => member.nickname), ["지수", "도윤"], "C-1 이름표는 그대로 읽는다");
  has(edit.value.html, "지수", "C-1 수정 화면의 이름표");
  eq([home.calls, tab.calls, pick.calls, edit.calls, day.calls], [9, 9, 9, 6, 5], "Q-1 DB 호출 수(홈·거래 내역·고르기·수정 화면·날짜 시트)");
  // 설정 줄을 못 읽어도 화면은 예전처럼 열린다(이름표 없는 이름·기본 분류).
  const unread = await broken(settingsRead("member_aliases:"), () => page(fx, `/transactions/edit?id=m01&household_id=${HOME}`));
  ok(unread.status === 200 && unread.html.includes('value="식비"') && suggested(unread.html).length === 0, "C-1 설정을 못 읽어도 수정 화면이 열린다");
  // F-28: 분류 이름 속 ‘$$’·‘$&’ 가 목록·거르기에 그대로 남는다.
  Object.assign(row(fx, "m01"), { category: "현장$$비품", memo: "자재 $& <b>값</b>" });
  const filtered = await page(fx, `${TAB}&category=${encodeURIComponent("현장$$비품")}`);
  eq(txIds(filtered.html), ["m01"], "C-1 ‘현장$$비품’ 으로 좁힌다(F-28)");
  ok(/<option value="현장\$\$비품" selected/.test(filtered.html) && !filtered.html.includes("<b>값</b>"), "C-1 고른 분류가 그대로 남고 글은 안전하게 적는다");
  const pickFiltered = await page(fx, pickPath(`&category=${encodeURIComponent("현장$$비품")}`));
  eq(pickValues(pickFiltered.html).map((value) => value.split("~")[0]), ["m01"], "C-1 고르기도 같은 분류로 좁힌다");
  // 충돌 안내(409)의 수정 폼도 같은 제안을 쓴다.
  const conflict = await post(fx, "/admin/update", { id: "m04", household_id: HOME, month: MONTH, amount: "5000", category: "카페/간식", memo: "커피", payment_method: "국민카드", type: "expense", transaction_date: "2026-12-05", orig_amount: "4400", orig_category: "카페/간식", orig_memo: "커피", orig_payment_method: "국민카드", orig_type: "expense", orig_transaction_date: "2026-12-05", return_to: TAB });
  ok(conflict.status === 409 && JSON.stringify(suggested(conflict.text)) === JSON.stringify(want), `C-1 충돌 안내의 분류 제안(${conflict.status} ${suggested(conflict.text)})`);
});

// ── G-1 ─────────────────────────────────────────────────────────────
await scene("G-1 안내 글", async (fx) => {
  const visible = async (path) => strip((await page(fx, path, { cookie: "" })).html);
  const group = await visible("/group-accountbook"), faq = await visible("/faq"), commands = await visible("/kakao-commands");
  const SETTLE = "이번 달 정산 완료", OPEN = "미정산 내역", PAYER = "이번 달 민지 지출을 모두 준호 지출로 바꿔줘";
  has(group, ["계산에 든 지출이 ‘정산 완료’로 표시되어 다음 정산부터 빠집니다", `‘${SETTLE}’라고 보내도 됩니다. 봇이 건수와 합계를 보이며 되묻고, ‘12월 8건 표시하기’처럼 달과 건수가 적힌 단추를 눌러야 표시합니다`, `‘${OPEN}’으로 봅니다`, `‘${PAYER}’처럼 보내거나 웹 거래 내역의 ‘여러 건 고르기’에서 한꺼번에 바꿉니다`], "G-1 /group-accountbook");
  has(faq, ["정산한 지출과 아직 안 한 지출을 구분할 수 있나요?", "웹 거래 내역에서 ‘미정산’과 ‘정산 완료’로 나눠 볼 수 있고", `‘${SETTLE}’라고 보내 건수와 합계를 확인한 뒤 ‘12월 8건 표시하기’처럼 달과 건수가 적힌 단추를 누릅니다`, "7일 안에 되돌릴 수 있습니다", "여러 기록의 지출자를 한꺼번에 바꿀 수 있나요?", `‘${PAYER}’처럼 보냅니다`, "되묻고 ‘12월 5건 바꾸기’처럼 달과 건수가 적힌 단추를 눌러야 바꿉니다", `한 번에 ${BULK_LIMIT_V229173}건까지`], "G-1 /faq");
  has(commands, [`${SETTLE} `, `${PAYER} `, "(소유자·관리자)"], "G-1 /kakao-commands");
  hasNot(`${group} ${faq}`, ["가상 구성원", "무료"], "G-1 안내 글");
  // 글에 적은 말을 그대로 보낸다(이름만 이 가계부의 이름으로).
  const before = spenders(fx);
  const payer = await say(fx, PAYER.replace("민지", "지수").replace("준호", "도윤"));
  has(payer.text, ["지수", "도윤", "5건", "274,000원"], "G-1 지출자 바꾸기는 건수와 합계를 보인다");
  eq([payer.names[0], payer.names.at(-1), spenders(fx) === before], ["12월 5건 바꾸기", "취소", true], "G-1 글에 적은 단추를 눌러야 바뀐다");
  const open = await say(fx, OPEN);
  has(open.text, ["8건", "390,000원"], "G-1 미정산 내역");
  const settle = await say(fx, SETTLE);
  has(settle.text, ["8건", "390,000원"], "G-1 정산 완료는 건수와 합계를 보인다");
  eq([settle.names, marked(fx)], [["12월 8건 표시하기", "취소"], []], "G-1 글에 적은 단추를 눌러야 표시된다");
  has((await say(fx, settle.names[0])).text, ["정산 완료로 표시했어요", "7일 안에 되돌릴 수 있어요"], "G-1 표시한 답");
  eq(marked(fx), ids(), "G-1 이 달 지출에 표시된다");
  // 화면 이름: 거래 내역의 [여러 건 고르기]·칩, 고르기 화면의 단추.
  const tab = await page(fx, TAB);
  ok(strip(tab.html).includes("여러 건 고르기") && chips(tab.html).some((chip) => chip.startsWith("정산 완료")), "G-1 거래 내역에 ‘여러 건 고르기’ 와 ‘정산 완료’ 칩이 있다");
  fx.db.transactions.push(txRow("m09", BIN, "2026-12-15", 7000, "식비", "빵", "현금"));
  has(strip((await page(fx, pickPath())).html), ["지출자 바꾸기", "정산 완료 표시"], "G-1 고르기 화면의 단추 이름");
});

if (failures.length) {
  console.error(`FAIL: V22.9.173 정산 완료 표시와 한꺼번에 바꾸기 [${MODE}] — ${failures.length} of ${checks} checks`);
  for (const item of failures) console.error(` - ${item}`);
  process.exit(1);
}
console.log(`PASS: V22.9.173 정산 완료 표시와 한꺼번에 바꾸기 [${MODE}] — 카톡 정산 완료·지출자 바꾸기·되돌리기, 거래 내역의 정산 상태와 여러 건 고르기, 정산 화면, 분류 제안 (${checks} checks)`);
