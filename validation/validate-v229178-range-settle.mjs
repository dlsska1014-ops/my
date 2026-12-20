// V22.9.178 검사 — 단톡방·1:1 의 기간 정산(사용자 2026-12-19 “D-1~D-4 추천대로 진행해줘” — 3단계 설계 STAGE3-DESIGN.md).
//  P. 받는 말: 글 전체가 정한 꼴일 때만 기간이다(‘정산 12/20~12/22’·‘12/20~12/22 정산’·‘정산 12/20~22’·‘정산 12월 20일~22일’·점 꼴 ‘정산 12.20~12.22’(결정 D-4)·
//     ‘<기간> 정산 완료’). 물결표만 기간이다. 해는 한 건 기록의 날짜 읽기와 같고(올해 날짜가 오늘보다 183일 넘게 뒤면 작년), 끝 날이 시작보다 앞 달이면 그다음 해다.
//     두 달·31일 넘음·달력에 없는 날·끝이 앞·앞날 시작은 까닭을 알린다(DB 를 읽지 않는다). 모든 기간의 정산 말·같은 달 완료 말은 단추 이름(14자)에 들고, 그 말을 다시 읽으면
//     같은 기간이다. 앞뒤에 다른 말이 붙은 정산 말은 예전처럼 달 안내다 — 한 자리 달의 날짜 꼴(‘7/4’)도 이제 안내다(예전에는 이번 달 정산으로 답했다).
//  Q. 정산 답(1:1·단톡방): 그 기간의 지출만 나누고, 맨 아래에 셈한 건수·행사 중·‘가계부 구성원 모두 기준이에요’(결정 D-1)·15자 완료 말의 보낼 말을 적는다.
//     DB 호출은 달 정산보다 많지 않다. 혼자 쓰는 방은 [나도 정산] 대신 그 기간 정산 말 단추이고, 다른 사람이 누르면 들어와 둘이 나눈 그 기간 답을 받는다.
//  R. 정산 완료(결정 D-2): 확인을 열어 묻고(기간 단추 이름 — 늘 기간 전체, 14자 안), 누르면 그 기간의 열린 지출만 표시한다 — 표시는 시작 달 줄 하나에 쓰고, 달 정산에서도
//     빠지며(두 달에 걸친 기간도), 그 기간의 되돌리는 말(‘7/4~7 되돌리기’ — 달 없이 보낸 ‘정산 완료 되돌리기’ 도 마지막 일을 되돌린다, 7일)로 그대로 돌아온다. 마지막 일이
//     다른 기간·달이면 되돌리지 않고 그 일을 알린다. 묻는 동안 내용(환불 연결 포함)이 바뀌면 다시 묻고, 앞 카드의 단추·물결표를 지운 단추 말·확인이 없을 때의 단추·잘못된
//     새 완료 말 뒤의 ‘네’·끈 뒤의 단추는 아무것도 바꾸지 않는다. 쓸 이름이 모두 앞 카드와 겹치면 단추 없이 ‘네’(5분 안)로만 승인한다. 소유자·관리자만 표시한다.
//     웹 ‘여러 건 고르기’ 의 마지막 한 일 줄은 그 기간 이름이다. 되돌리기 줄의 기간이 꼴(글)에 맞지 않으면 그 줄을 쓰지 않는다. (Codex 처음 검토 P1-1~P1-7·P1-9 고침 포함)
//     Codex 재검토: 앞서 쓴 단추 이름은 자르지 않고 기억하며(같은 내용이면 같은 이름, 다른 단계·30분 만료를 지나도 남는다), 이름 없는 확인은 물음표 없는 ‘네’ 만 5분 안에
//     승인한다(다른 승인 말·5분 지난 앞 카드 단추는 확인을 새로 보인다). 승인 말의 늦은 답에는 다시 보내는 단추가 없다. 꼴이 틀린 완료·되돌리기 말도 앞 확인을 닫는다.
//     끈 뒤 확인을 닫지 못하면 그렇다고 알린다. 해가 바뀌는 날(183일)에도 하루 전의 되돌리는 말이 된다.
//  S. 운영 변수 KAKAO_RANGE_SETTLE_DISABLED(1·true·on·yes — 대소문자·앞뒤 공백 무시)면 기간 말에 예전 달 안내만 보낸다(기록으로는 읽지 않는다). 달 안내의 기간 한 줄도 빠진다.
//  T. 지표(결정 D-3): 기간 정산 말·기간 확인에 대한 답·기간 단추·기간 되돌리기는 시간별 합계 표에 SETTLEMENT_RANGE 로 남는다(DB 호출 그대로). 달 정산은 SETTLEMENT 그대로,
//     끈 뒤의 기간 되돌리기도 SETTLEMENT.
//  U. 기록 말은 그대로다: 날짜·금액이 든 기록 말의 해석 결과(앞 판에서 잰 값)와 저장. 기간 말은 기록 표에 쓰지 않는다(예전에는 ‘정산 7/4~7’ 의 7 이 금액으로 읽혔다).
//     예산 금액 단계에 여러 줄로 보낸 기간 말도 한 줄로 보낸 것과 같은 답이다. 나누는 말(‘정산 1/3씩’·‘정산 1-2조’)은 앞 판처럼 이번 달 정산이다.
//  V. 문서(운영 변수)와 소스(변수를 읽는 곳 한 군데·의도 이름 허용 목록).
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 장면마다 시계(앱의 ‘오늘’ 과 Date.now())를 그날 정오(KST)에 맞춘다 — 검사를 돌리는 날이 언제든 같다.
// 실행: node validation/validate-v229178-range-settle.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import crypto from "node:crypto";
import fs from "node:fs";
import { app, BASE, fixture, intercept, page, putSetting, settingValue, withClock } from "./lib-audit-v22934.mjs";

const SIMPLE = await import(new URL("../src/modules/kakao/simple-commands.js", import.meta.url).href);
const SETTLE = await import(new URL("../src/modules/kakao/settle-commands-v229173.js", import.meta.url).href);
const MARKS = await import(new URL("../src/modules/features/settled-marks-v229173.js", import.meta.url).href);
const FLOW = await import(new URL("../src/modules/kakao/guided-flow-state.js", import.meta.url).href);
const NAMES = await import(new URL("../src/modules/kakao/household-budget-commands.js", import.meta.url).href);
const GUARDS = await import(new URL("../src/modules/kakao/request-guards.js", import.meta.url).href);
const PARSER = await import(new URL("../src/modules/nlu/transaction-parser.js", import.meta.url).href);
const BUNDLE = await import(new URL("../src/index.js", import.meta.url).href); // 한 건 기록의 날짜 읽기(quickInputDate)를 견주려고

const ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1";
const MODE = ABSENT ? "분류 표 없음" : "분류 표 있음";
const TITLE = "V22.9.178 기간 정산";
const SECRET = "validate-v229178-range-settle-secret";
const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home 소유자)
const WIFI = "kakao_login:2266"; // 픽스처 user-wifi(house-home 구성원)
const HOME = "house-home";
const hex = (label) => crypto.createHash("sha256").update(`v229178-range-${label}`).digest("hex") + "ab";
let checks = 0;
const failures = [];
const oneLine = (value) => String(value).replace(/\n/g, "⏎");
const ok = (condition, message) => { checks += 1; if (!condition) failures.push(oneLine(`[${MODE}] ${message}`)); };
const eq = (actual, expected, message) => ok(JSON.stringify(actual) === JSON.stringify(expected), `${message} — 실제 ${JSON.stringify(actual)?.slice(0, 600)} / 바람 ${JSON.stringify(expected)?.slice(0, 600)}`);
const check = async (fn, label) => { try { await fn(); } catch (error) { checks += 1; failures.push(oneLine(`[${MODE}] ${label}: 예외 ${String(error?.stack || error).slice(0, 500)}`)); } };

const NOTICE = "※ 환급(돌려받은 돈)은 이 정산에서 빼지 않아요. 환급 미리보기는 웹 정산 화면에서 볼 수 있고, 일반 정산 금액과 완료 이력에는 반영하지 않습니다.";
const MANAGE = "정산 완료 표시와 지출자 한꺼번에 바꾸기는 가계부 소유자·관리자만 할 수 있어요.";
const monthGuide = (lastMonth) => `카톡 정산은 달마다 볼 수 있어요.\n예) ${lastMonth}월 정산 · 이번 달 정산`;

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
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). calls = 답 뒤의 일까지 센 DB 호출(관제 줄 저장은 빼고), txWrites = 기록 표 쓰기, metric = 저장한 관제 줄(의도/결과).
const SEEN_REPLIES = []; // 이 검사에서 받은 모든 답 글·단추 이름(V 절이 ‘무료’ 가 없는지 본다)
// 받은 모든 말 단추의 [이름표, 보내는 말](Codex 재검토 검사 P2 — V 절이 둘이 같은지 본다: 그러면 이름표나 손으로 쓴 단추 글로 누른 걸음도 응답의 보내는 말을 보낸 것과 같다).
const BUTTONS_SEEN = [];
// delay: REST 호출마다 늦춤(ms — 늦은 답을 만든다, fx.env.KAKAO_RESPONSE_BUDGET_MS 와 함께). delayAfterFlow: 흐름 줄을 읽은 뒤의 호출만 늦춤(늦은 답이 열린 확인을 알고 나가게).
// failPatchFlow: 흐름 줄을 고치는(PATCH) 요청을 500 으로.
async function say(fx, utterance, { user = BIN, room = "", gap = 1 / 3, keepGuards = false, delay = 0, delayAfterFlow = 0, failPatchFlow = false } = {}) {
  if (!keepGuards) clearGuards();
  wait(gap);
  const jobs = [], metric = [];
  let calls = 0, txWrites = 0, flowRead = false;
  const restore = intercept(async ({ url, method, init }) => {
    if (url.pathname.endsWith("/rest/v1/rpc/record_nlu_metric")) {
      try { const data = JSON.parse(String(init?.body || "{}")); metric.push(`${data.p_intent}/${data.p_result}`); } catch (_) { metric.push("?"); }
      return new Response(null, { status: 204 });
    }
    if (url.pathname.startsWith("/rest/v1/")) calls += 1;
    const pause = delay || (flowRead ? delayAfterFlow : 0);
    if (pause && url.pathname.startsWith("/rest/v1/")) await new Promise((resolve) => setTimeout(resolve, pause));
    if (method === "GET" && url.pathname === "/rest/v1/accountbook_settings" && /kakao_flow_v215/.test(decodeURIComponent(url.search))) flowRead = true;
    if (failPatchFlow && method === "PATCH" && url.pathname === "/rest/v1/accountbook_settings" && /kakao_flow_v215/.test(decodeURIComponent(url.search))) return new Response("boom", { status: 500 });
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
    for (let round = 0; round < 8 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  } finally { restore(); }
  let body = null;
  try { body = JSON.parse(raw); } catch (_) {}
  const outputs = body?.template?.outputs || [];
  const quick = body?.template?.quickReplies || [];
  const buttons = [...outputs.flatMap((o) => o?.textCard?.buttons || []), ...quick];
  const texts = outputs.map((o) => o?.simpleText?.text ?? o?.textCard?.description ?? "");
  SEEN_REPLIES.push(...texts, ...buttons.map((b) => b.label || ""));
  BUTTONS_SEEN.push(...buttons.filter((b) => b.action === "message").map((b) => [b.label || "", b.messageText ?? ""]));
  return { raw, json: normIds(raw), body, text: texts.join("\n—\n"), first: texts[0] || "", calls, txWrites, metric: metric.join(","), labels: buttons.map((b) => b.label), messages: buttons.map((b) => b.messageText || "") };
}
// 가계부 번호(주소 속 household_id)는 픽스처가 그때그때 만든다 — 두 장면의 답을 견줄 때는 가린다.
const normIds = (text) => String(text).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>");
const userByKey = (fx, key) => fx.db.users.find((row) => row.kakao_user_key === key);
// 그 사람의 단계 상태(설정 줄 kakao_flow_v215:<사용자>:<방> 의 flow/step)와 열려 있는 수정 창의 기록 번호(kakao_edit_v4:…).
const flowOf = (fx, key) => {
  const uid = String(userByKey(fx, key)?.id || "");
  const read = (row) => { try { return JSON.parse(String(row?.value || "{}")) || {}; } catch (_) { return {}; } };
  const state = read(fx.db.accountbook_settings.find((row) => String(row.key).startsWith(`kakao_flow_v215:${uid}:`)));
  const entry = fx.db.accountbook_settings.filter((row) => String(row.key).startsWith("kakao_edit_v4:")).map((row) => read(row).entryNo).find(Boolean) || "";
  return `${state.flow || "-"}/${state.step || "-"}${entry ? ` · 수정 ${entry}번` : ""}`;
};
const wordsOf = (fx, key) => {
  const uid = String(userByKey(fx, key)?.id || "");
  const row = fx.db.accountbook_settings.find((item) => String(item.key).startsWith(`kakao_flow_v215:${uid}:`));
  let value = {};
  try { value = JSON.parse(String(row?.value || "{}")) || {}; } catch (_) {}
  return (value.data?.words || value.words || []).map((item) => item[0]);
};
let txSeq = 0;
const addTx = (fx, { hid = HOME, user, date, amount, memo = "지어낸 기록" }) => {
  txSeq += 1;
  const row = { id: `tx-v178-${String(txSeq).padStart(4, "0")}`, household_id: hid, user_id: user, transaction_date: date, type: "expense", amount, category: "외식", memo, payment_method: "", source: "web", raw_text: memo, created_at: `${date}T01:00:00.000Z` };
  fx.db.transactions.push(row);
  return row;
};
const marksOf = (fx, month) => {
  const value = settingValue(fx, `settled-marks:v1:${HOME}:${month}`);
  if (!value) return [];
  const doc = JSON.parse(value);
  return Object.keys(doc.m || {}).sort();
};
const undoOf = (fx, userId = "user-bin") => { const value = settingValue(fx, `bulk-undo:v1:${HOME}:${userId}`); return value ? JSON.parse(value) : null; };
const RealDate = globalThis.Date;
let ahead = 0;
class SceneDate extends RealDate {
  constructor(...args) { super(...(args.length ? args : [SceneDate.now()])); }
  static now() { return RealDate.now() + ahead; }
}
const wait = (minutes) => { ahead += minutes * 60000; globalThis.__AB_QA_FIXED_NOW_MS += minutes * 60000; };
async function scene(label, day, task) {
  resetIsolateState();
  await withClock(day, async () => {
    ahead = RealDate.parse(`${day}T12:00:00+09:00`) - RealDate.now();
    globalThis.Date = SceneDate;
    try {
      await fixture(async (fx) => {
        fx.env.KAKAO_SKILL_SECRET = SECRET;
        fx.env.NLU_METRICS_ENABLED = "1";
        putSetting(fx, "kakao_selected_household_v2251:user-bin", HOME);
        putSetting(fx, "kakao_selected_household_v2251:user-wifi", HOME);
        await check(() => task(fx), label);
      });
    } finally { globalThis.Date = RealDate; }
  });
}

// ── P. 받는 말 ──────────────────────────────────────────────────────
const parse = (text, today) => SIMPLE.parseKakaoSettleRangeV229178(text, today);
const brief = (value) => (value === null ? null : value.error ? { kind: value.kind, asked: value.asked, error: value.error } : { kind: value.kind, asked: value.asked, key: value.key });
const P_TODAY = "2026-07-15";
const ACCEPT = [
  ["정산 7/4~7/7", "settle", "2026-07-04~2026-07-07"], ["정산 7/4 ~ 7/7", "settle", "2026-07-04~2026-07-07"], ["정산7/4~7/7", "settle", "2026-07-04~2026-07-07"],
  ["7/4~7/7 정산", "settle", "2026-07-04~2026-07-07"], ["7/4~7/7정산", "settle", "2026-07-04~2026-07-07"], ["정산 7/4~7", "settle", "2026-07-04~2026-07-07"],
  ["정산 7.4~7.7", "settle", "2026-07-04~2026-07-07"], ["정산 7.4~7", "settle", "2026-07-04~2026-07-07"], ["7.4~7.7 정산", "settle", "2026-07-04~2026-07-07"],
  ["정산 7월 4일~7월 7일", "settle", "2026-07-04~2026-07-07"], ["정산 7월 4일~7일", "settle", "2026-07-04~2026-07-07"], ["정산 7월4일~7일", "settle", "2026-07-04~2026-07-07"],
  ["7월 4일~7일 정산", "settle", "2026-07-04~2026-07-07"], ["정산 ７/４～７/７", "settle", "2026-07-04~2026-07-07"], ["정산 7/4~7/7 ✈️", "settle", "2026-07-04~2026-07-07"],
  ["@말해가계부 정산 7/4~7/7", "settle", "2026-07-04~2026-07-07"], ["정산 7/4~7/7.", "settle", "2026-07-04~2026-07-07"], ["정산 6/30~7/5", "settle", "2026-06-30~2026-07-05"],
  ["정산 7/15~7/15", "settle", "2026-07-15~2026-07-15"], ["정산 6/15~7/15", "settle", "2026-06-15~2026-07-15"], ["정산 7/9~7/20", "settle", "2026-07-09~2026-07-20"],
  ["7/4~7 정산 완료", "done", "2026-07-04~2026-07-07"], ["7/4~7/7 정산완료", "done", "2026-07-04~2026-07-07"], ["7월 4일~7일 정산 완료", "done", "2026-07-04~2026-07-07"],
  ["7.4~7.7 정산 완료!", "done", "2026-07-04~2026-07-07"], ["6/30~7/5 정산 완료", "done", "2026-06-30~2026-07-05"],
  // 그 기간의 되돌리는 말(Codex 처음 검토 P1-6 — 달 없이 보낸 ‘정산 완료 되돌리기’ 는 V22.9.173 그대로 마지막 일).
  ["7/4~7 되돌리기", "undo", "2026-07-04~2026-07-07"], ["7/4~7되돌리기", "undo", "2026-07-04~2026-07-07"], ["7/4~7 정산 완료 되돌리기", "undo", "2026-07-04~2026-07-07"],
  ["7/4~7/7 정산 되돌리기", "undo", "2026-07-04~2026-07-07"], ["7월 4일~7일 되돌리기", "undo", "2026-07-04~2026-07-07"], ["6/30~7/5 되돌리기", "undo", "2026-06-30~2026-07-05"],
];
const ASKED = [["정산 7/4~7/7?", "settle"], ["7/4~7 정산 완료?", "done"], ["7/4~7 정산 완료？", "done"], ["7/4~7 되돌리기?", "undo"]];
const REJECT = [
  "제주 여행 정산 7/4~7/7", "정산 7/4-7/7", "정산 7/4 7/7", "정산 7.4~7/7", "정산 4일~7일", "정산 2026/7/4~2026/7/7", "정산 7/4~7/7 해줘", "7/4~7 정산해줘",
  "정산 7/4~", "정산 ~7/7", "정산 7/4~7/7 커피 4500", "점심 7/4~7/7 12000", "7/4~7/7", "정산 완료 7/4~7/7", "정산 7월~8월", "정산 7월 4일~7월", "되돌리기 7/4~7",
  "정산 7/4~7/7 7/8~7/9", "정산 1/n", "7/4~7 되돌려줘", "7/4~7 취소", "7/4~7 완료 되돌리기",
];
// Codex 재검토 P1-4: 날짜와 물결표를 적었지만 꼴이 틀린 완료·되돌리기 말 — 그 명령으로 받아(앞 확인을 닫는다) 꼴을 알린다. 보기만 하는 정산 말은 기간 말이 아니다(위 REJECT).
const SHAPES = [
  ["7/4~ 되돌리기", "undo", false], ["7/8~7.9 정산 완료", "done", false], ["7/4~ 정산 완료", "done", false], ["7-4~7-7 정산 완료", "done", false], ["7/4~7.7 되돌리기", "undo", false],
  ["7/4~7.7 정산 완료?", "done", true], ["7월 4일~ 정산 완료", "done", false], ["1~2 정산 완료", "done", false], ["7/4~7.7 정산 완료 되돌리기", "undo", false],
];
const ERRORS = [
  ["정산 6/1~7/9", "too_long"], ["정산 5/31~7/1", "too_long"], ["정산 6/14~7/15", "too_long"], ["정산 1/2~12/30", "too_long"], ["정산 2/30~3/1", "invalid_date"],
  ["정산 6/31~7/2", "invalid_date"], ["정산 13/1~13/2", "invalid_date"], ["정산 7/0~7/2", "invalid_date"], ["정산 7/9~7/4", "reversed"], ["정산 7/20~7/22", "future"],
  ["7/16~7/18 정산 완료", "future"], ["7/9~32 되돌리기", "invalid_date"], ["7/20~22 되돌리기", "future"], ["6/1~7/9 되돌리기", "too_long"],
];
// 이름(‘7월 4일~7일’)의 해 붙이기는 앱의 ‘오늘’ 을 본다 — 읽는 말마다 그날의 시계로 돌린다(검사를 돌리는 날과 상관없이 같다).
const onDay = (today, fn, label) => withClock(today, () => check(fn, label));
await withClock(P_TODAY, async () => {
  for (const [text, kind, key] of ACCEPT) await check(() => eq(brief(parse(text, P_TODAY)), { kind, asked: false, key }, `P 받는 꼴 ‘${text}’`), `P accept ${text}`);
  for (const [text, kind] of ASKED) await check(() => eq(brief(parse(text, P_TODAY)), { kind, asked: true, key: "2026-07-04~2026-07-07" }, `P 물음표로 끝난 ‘${text}’`), `P asked ${text}`);
  for (const text of REJECT) await check(() => eq(parse(text, P_TODAY), null, `P 기간 말이 아닌 ‘${text}’`), `P reject ${text}`);
  for (const [text, kind, asked] of SHAPES) await check(() => eq(brief(parse(text, P_TODAY)), { kind, asked, error: "invalid_shape" }, `P 꼴이 틀린 완료·되돌리기 말 ‘${text}’(Codex 재검토 P1-4)`), `P shape ${text}`);
  // 되돌리는 말을 견주는 달·날 숫자(Codex 재검토 P2-7 — 해 없이): 정산하지 않는 기간에도 있다.
  await check(() => eq([parse("7/8~10 되돌리기", P_TODAY)?.md, parse("7/20~22 되돌리기", P_TODAY)?.md, parse("6/1~7/9 되돌리기", P_TODAY)?.md, parse("7월 8일~10일 되돌리기", P_TODAY)?.md, SIMPLE.kakaoRangeMdV229178(parse("정산 12/30~1/2", "2027-01-03"))], ["7/8~7/10", "7/20~7/22", "6/1~7/9", "7/8~7/10", "12/30~1/2"], "P 기간의 달·날 숫자"), "P md");
  for (const [text, error] of ERRORS) await check(() => eq(parse(text, P_TODAY)?.error, error, `P 정산하지 않는 기간 ‘${text}’`), `P error ${text}`);
  // 오늘을 주지 않으면 앱의 ‘오늘’ 이다.
  await check(() => eq([parse("정산 7/4~7/7")?.key, parse("정산 7/14~7/16")?.ongoing, parse("정산 7/16~7/18")?.error], ["2026-07-04~2026-07-07", true, "future"], "P 오늘을 주지 않으면 앱의 오늘"), "P default today");
});
// 해: 해를 넘는 기간·작년 기간·윤년·183일(한 건 기록의 날짜 읽기와 같은 문턱 — 2027-01-05 에서 7/7 은 183일 뒤라 올해, 7/8 은 184일 뒤라 작년).
// 2/29 는 올해가 윤년일 때만 날짜다(한 건 기록의 날짜 읽기와 같다 — Codex 처음 검토 P1-7: 평년에 지난 윤년의 2/29 로 읽던 예외를 뺐다).
const YEARS = [
  ["정산 12/30~1/2", "2027-01-03", "2026-12-30~2027-01-02"], ["정산 12/20~12/22", "2027-01-03", "2026-12-20~2026-12-22"], ["정산 12/30~1/2", "2026-12-31", "2026-12-30~2027-01-02"],
  ["정산 1/1~1/3", "2026-12-31", "2026-01-01~2026-01-03"], ["정산 2/28~3/1", "2028-03-05", "2028-02-28~2028-03-01"], ["정산 2/29~3/1", "2028-03-05", "2028-02-29~2028-03-01"],
  ["정산 2/29~3/1", "2028-12-30", "2028-02-29~2028-03-01"], ["정산 7/8~7/10", "2027-01-05", "2026-07-08~2026-07-10"], ["정산 12/31~1/1", "2027-01-01", "2026-12-31~2027-01-01"],
];
for (const [text, today, key] of YEARS) await onDay(today, () => eq(parse(text, today)?.key, key, `P 해 ‘${text}’(오늘 ${today})`), `P year ${text}`);
for (const [text, today, error] of [
  ["정산 12/30~1/2", "2026-12-23", "future"], ["정산 7/7~7/9", "2027-01-05", "future"], ["정산 2/29~3/1", "2027-03-05", "invalid_date"], ["정산 1/30~3/1", "2026-03-05", "too_long"],
  ["정산 2/29~3/1", "2029-01-10", "invalid_date"], ["2/29~3/1 정산 완료", "2029-01-10", "invalid_date"], ["2/29~3/1 되돌리기", "2027-03-05", "invalid_date"],
]) {
  await onDay(today, () => eq(parse(text, today)?.error, error, `P 정산하지 않는 기간 ‘${text}’(오늘 ${today})`), `P year error ${text}`);
}
// 시작 날의 해는 한 건 기록의 날짜 읽기(quickInputDate — 웹·카톡 기록이 같이 쓴다)와 같다: 그 함수가 날짜로 읽지 않으면 달력에 없는 날, 앞날이면 아직 오지 않은 기간이다
// (Codex 처음 검토 — 검사 P2: 그 함수와 바로 견준다).
for (const [day, today] of [["2/29", "2029-01-10"], ["2/29", "2028-12-30"], ["2/29", "2027-03-05"], ["2/29", "2028-03-05"], ["7/8", "2027-01-05"], ["7/7", "2027-01-05"], ["12/30", "2027-01-03"], ["1/1", "2026-12-31"], ["7/4", "2026-07-15"], ["6/30", "2026-07-15"]]) {
  await onDay(today, () => {
    const quick = BUNDLE.quickInputDate(`${day} 점심`, today), got = parse(`정산 ${day}~${day}`, today);
    eq(got?.error ? got.error : got?.key, !quick ? "invalid_date" : quick > today ? "future" : `${quick}~${quick}`, `P ‘정산 ${day}~${day}’(오늘 ${today}) 의 해 = 한 건 기록의 날짜 읽기(${quick || "날짜 없음"})`);
  }, `P quick date ${day} ${today}`);
}
// 이름·말: 정해진 꼴.
await onDay(P_TODAY, () => {
  const r = parse("정산 7/4~7/7", P_TODAY);
  eq([r.word, r.doneWord, r.short, r.label, r.head, r.months, r.next, r.ongoing], ["정산 7/4~7/7", "7/4~7 정산 완료", "7/4~7", "7월 4일~7일", "2026-07-04~07-07", ["2026-07"], "2026-07-08", false], "P 같은 달 기간의 말·이름");
  const one = parse("정산 7/15~7/15", P_TODAY);
  eq([one.label, one.head, one.ongoing], ["7월 15일", "2026-07-15", false], "P 하루 기간의 이름");
  eq(parse("정산 7/9~7/20", P_TODAY).ongoing, true, "P 끝 날이 앞날이면 행사 중");
}, "P words");
await onDay("2027-01-03", () => {
  const x = parse("정산 12/30~1/2", "2027-01-03");
  eq([x.word, x.doneWord, x.short, x.label, x.head, x.months, x.next], ["정산 12/30~1/2", "12/30~1/2 정산 완료", "12/30~1/2", "2026년 12월 30일~1월 2일", "2026-12-30~2027-01-02", ["2026-12", "2027-01"], "2027-01-03"], "P 해를 넘는 기간의 말·이름(시작 해가 지난해면 해를 붙인다)");
  eq(parse("정산 1/1~1/2", "2027-01-03").label, "1월 1일~2일", "P 올해 기간에는 해를 붙이지 않는다");
}, "P words year");
// 모든 기간(2년 동안 시작 날마다 1~31일, 이웃 두 달 안): 정산 말은 14자 안이고, 다시 읽으면 같은 기간(완료 말·되돌리는 말도). 같은 달 완료 말·되돌리는 말은 14자 안.
// 흐름 줄 값으로 되살려도 같다.
await check(() => {
  let count = 0, tooLong = 0, roundTrip = 0, doneLong = 0, doneTrip = 0, fromKey = 0, crossFit = 0, undoTrip = 0, undoLong = 0, direct = 0;
  const monthNo = (ymd) => Number(ymd.slice(0, 4)) * 12 + Number(ymd.slice(5, 7));
  for (let startMs = Date.UTC(2026, 0, 1); startMs < Date.UTC(2028, 0, 1); startMs += 86400000) {
    for (let days = 1; days <= 31; days += 1) {
      const start = new Date(startMs).toISOString().slice(0, 10), end = new Date(startMs + (days - 1) * 86400000).toISOString().slice(0, 10);
      const months = new Set([start.slice(0, 7), end.slice(0, 7)]);
      if (monthNo(end) - monthNo(start) > 1) continue;
      count += 1;
      const r = parse(`정산 ${Number(start.slice(5, 7))}/${Number(start.slice(8))}~${Number(end.slice(5, 7))}/${Number(end.slice(8))}`, end);
      if (!r || r.error) { roundTrip += 1; continue; }
      if (r.key !== `${start}~${end}`) direct += 1; // 끝 날을 오늘로 보내면 그 기간 그대로다(다시 읽은 값끼리만 견주지 않는다 — Codex 처음 검토 검사 P2).
      if (r.word.length > 14) tooLong += 1;
      if (parse(r.word, end)?.key !== r.key) roundTrip += 1;
      if (parse(r.doneWord, end)?.key !== r.key || parse(r.doneWord, end)?.kind !== "done") doneTrip += 1;
      if (months.size === 1 && r.doneWord.length > 14) doneLong += 1;
      if (months.size === 2 && r.doneWord.length <= 14) crossFit += 1;
      if (SIMPLE.kakaoRangeFromKeyV229178(r.key)?.word !== r.word) fromKey += 1;
      const undoWord = SIMPLE.kakaoRangeUndoWordV229178(r), undone = parse(undoWord, end);
      if (undone?.key !== r.key || undone?.kind !== "undo") undoTrip += 1;
      if (months.size === 1 && undoWord.length > 14) undoLong += 1;
    }
  }
  ok(count > 20000, `P 모든 기간을 돌았다(${count})`);
  eq([direct, tooLong, roundTrip, doneTrip, doneLong, fromKey, undoTrip, undoLong], [0, 0, 0, 0, 0, 0, 0, 0], "P 보낸 기간 그대로·정산 말 14자 안·다시 읽으면 같은 기간(완료·되돌리는 말도)·같은 달 완료·되돌리는 말 14자 안·흐름 줄 값 그대로");
  ok(crossFit > 0, `P 달을 넘는 기간도 14자에 드는 완료 말은 단추다(${crossFit})`);
}, "P all ranges");
await check(() => eq([SIMPLE.kakaoRangeFromKeyV229178("2026-07-04~2026-08-05"), SIMPLE.kakaoRangeFromKeyV229178("2026-07-07~2026-07-04"), SIMPLE.kakaoRangeFromKeyV229178("2026-06-30~2026-08-01"), SIMPLE.kakaoRangeFromKeyV229178("2026-02-30~2026-03-01"), SIMPLE.kakaoRangeFromKeyV229178("7/4~7/7")], [null, null, null, null, null], "P 흐름 줄 값이 꼴에 맞지 않으면 기간이 아니다"), "P bad keys");
// 단계 흐름을 끊는 말·열린 수정 창을 비켜 가는 말·가계부 이름이 될 수 없는 말·반복 방지를 받지 않는 말(달 정산 말과 같은 길 — 이 판정들은 글을 먼저 다듬는데, 다듬으면
// 물결표가 지워지므로 기간 말은 다듬기 전의 글로 따로 본다). 예전에는 가계부 만들기의 이름 단계가 ‘정산 7/4~7/7’ 을 새 가계부 이름으로 받았다.
await withClock(P_TODAY, () => check(() => {
  const words = ["정산 7/4~7/7", "7/4~7 정산 완료", "정산 6/1~7/9", "정산 7/20~7/22", "7/4~7 2건 표시하기", "6/30~7/5 표시하기", "7/4~7 2건 표시", "11/30~12/31 표시", "7/4~7 되돌리기", "6/30~7/5 되돌리기"];
  for (const text of words) {
    ok(SETTLE.isKakaoSettleBulkCommandV229173(text) || SETTLE.isKakaoBulkButtonWordV229173(text), `P ‘${text}’ 는 정산 처리기의 말`);
    ok(FLOW.isExplicitKakaoTopLevelCommandV2254(text), `P ‘${text}’ 는 단계 흐름 밖의 명령`);
    for (const state of [{ flow: "create_household", step: "name", data: {} }, { flow: "create_household", step: "confirm_name", data: { name: "여행" } }, { flow: "household_choice", step: "choose", data: {} }, { flow: "join_household", step: "code", data: {} }, { flow: "member_alias", step: "name", data: {} }]) {
      ok(FLOW.shouldInterruptKakaoFlowV2254(state, text), `P ‘${text}’ 는 열린 ${state.flow}/${state.step} 단계를 끊는다`);
    }
    ok(SETTLE.isKakaoSettleBulkOverEditV229173(text), `P ‘${text}’ 는 열린 수정 창의 값이 아니다`);
    eq(NAMES.sanitizeHouseholdNameInput(text), "", `P ‘${text}’ 는 가계부 이름이 아니다`);
    globalThis.__AB_KAKAO_REPEAT_GUARD?.clear?.();
    eq(GUARDS.checkKakaoRepeatGuard("v178-user", text, {}, {})?.skipped, true, `P ‘${text}’ 는 반복 방지를 받지 않는다(달 정산 말과 같다)`);
  }
  // 시작 날만 쓰던 이름(‘11/30~ 3건 표시하기’ — Codex 처음 검토 P1-1 로 없앴다)·물결표를 지운 말(P1-2)·되돌리는 말은 확인 단추 이름이 아니다.
  for (const text of ["7/4~7 2건 바꾸기", "표시하기", "기간 3건 표시하기", "~7/7 표시하기", "11/30 표시하기", "11/30~ 3건 표시하기", "11/30~ 표시하기", "7/4 7 2건 표시하기", "7/4~7 되돌리기"]) {
    ok(!SETTLE.isKakaoBulkButtonWordV229173(text), `P ‘${text}’ 는 확인 단추 이름이 아니다`);
  }
  ok(SETTLE.isKakaoBulkButtonWordV229173("7/4~7/7 표시"), "P 기간 전체를 적은 ‘… 표시’ 는 확인 단추 이름(긴 기간의 이름 꼴)");
  // 기간 말이 아닌 말은 앞 판 그대로다: 이름으로 받는 말·끊지 않는 말.
  eq(NAMES.sanitizeHouseholdNameInput("제주 여행 7/4~7/7"), "제주 여행 7/4~7/7", "P 날짜가 든 다른 이름은 앞 판처럼 가계부 이름");
  ok(!FLOW.shouldInterruptKakaoFlowV2254({ flow: "create_household", step: "name", data: {} }, "제주 여행 7/4~7/7"), "P 그 이름은 이름 단계를 끊지 않는다");
}, "P command shapes"));
await withClock(P_TODAY, async () => {
  await check(async () => {
    const later = async (text, opts) => { const reply = SETTLE.kakaoSettleBulkDeferredReplyV229173(text, opts); return reply ? await reply.json() : null; };
    const shown = (body) => [body?.template?.outputs?.[0]?.simpleText?.text, (body?.template?.quickReplies || []).map((q) => q.label)];
    eq(shown(await later("정산 7/4~7/7")), ["확인이 조금 늦어지고 있어요 😊\n아직 아무것도 바꾸지 않았어요. 잠시 뒤 ‘정산 7/4~7/7’을 다시 보내 주세요.", ["정산 7/4~7/7"]], "P 늦은 답 — 기간 정산 말(물결표 그대로)");
    eq(shown(await later("7/4~7 2건 표시하기")), ["확인이 조금 늦어지고 있어요 😊\n같은 단추를 다시 누르지 말고 잠시 뒤 ‘정산 7/4~7/7’에서 확인해 주세요.", ["정산 7/4~7/7"]], "P 늦은 답 — 기간 확인 단추는 그 기간 정산에서 보라고 한다");
    eq(shown(await later("7/4~7 2건 표시")), ["확인이 조금 늦어지고 있어요 😊\n같은 단추를 다시 누르지 말고 잠시 뒤 ‘정산 7/4~7/7’에서 확인해 주세요.", ["정산 7/4~7/7"]], "P 늦은 답 — ‘… 표시’ 단추도 그 기간 정산");
    eq(shown(await later("11/30~12/10 표시"))[0], "확인이 조금 늦어지고 있어요 😊\n같은 단추를 다시 누르지 말고 잠시 뒤 ‘정산’에서 확인해 주세요.", "P 늦은 답 — 지금 정할 수 없는 기간(앞날)의 단추는 ‘정산’");
    eq(shown(await later("7월 3건 표시하기"))[0], "확인이 조금 늦어지고 있어요 😊\n같은 단추를 다시 누르지 말고 잠시 뒤 ‘정산’에서 확인해 주세요.", "P 늦은 답 — 달 단추는 앞 판 그대로");
    eq(await later("제주 여행 정산 7/4~7/7"), null, "P 늦은 답 — 기간 말이 아닌 말은 이 답이 아니다");
    eq(await later("11/30~ 3건 표시하기"), null, "P 늦은 답 — 없앤 이름 꼴(시작 날만)은 이 답이 아니다");
    // Codex 처음 검토 P2-7: 기간 되돌리기는 누르면 바뀌는 말이고, 물음표로 물은 완료 말은 그 기간·달의 정산 말을 권한다(물음표를 떼고 다시 보내면 완료 명령이 된다).
    eq(shown(await later("7/4~7 되돌리기")), ["확인이 조금 늦어지고 있어요 😊\n같은 단추를 다시 누르지 말고 잠시 뒤 ‘정산 7/4~7/7’에서 확인해 주세요.", ["정산 7/4~7/7"]], "P 늦은 답 — 기간 되돌리기");
    eq(shown(await later("7/9~32 되돌리기"))[0], "확인이 조금 늦어지고 있어요 😊\n같은 단추를 다시 누르지 말고 잠시 뒤 ‘정산’에서 확인해 주세요.", "P 늦은 답 — 정할 수 없는 기간의 되돌리기는 ‘정산’");
    eq(shown(await later("7/4~7 정산 완료?")), ["확인이 조금 늦어지고 있어요 😊\n아직 아무것도 바꾸지 않았어요. 잠시 뒤 ‘정산 7/4~7/7’을 다시 보내 주세요.", ["정산 7/4~7/7"]], "P 늦은 답 — 물음표로 물은 기간 완료 말은 그 기간 정산 말");
    eq(shown(await later("지난달 정산 완료했어?")), ["확인이 조금 늦어지고 있어요 😊\n아직 아무것도 바꾸지 않았어요. 잠시 뒤 ‘6월 정산’을 다시 보내 주세요.", ["6월 정산"]], "P 늦은 답 — 물음표로 물은 달 완료 말은 그 달 정산 말");
    eq(shown(await later("7/4~7 정산 완료")), ["확인이 조금 늦어지고 있어요 😊\n아직 아무것도 바꾸지 않았어요. 잠시 뒤 ‘7/4~7 정산 완료’를 다시 보내 주세요.", ["7/4~7 정산 완료"]], "P 늦은 답 — 물음표 없는 완료 말은 그대로");
    // Codex 재검토 P1-3: 승인으로 쓰이는 짧은 답에는 그 말을 다시 보내는 단추를 달지 않는다(나중에 누르면 그때 열린 다른 확인을 승인했다). 결과를 볼 말은 열린 확인의 정산 말이다.
    const lateYes = "확인이 조금 늦어지고 있어요 😊\n같은 답을 다시 보내지 말고 잠시 뒤 ";
    for (const word of ["네", "넵", "예", "응", "ㅇㅇ", "확인", "오케이", "ok", "진행해줘", "해줘", "표시하기", "표시할게요", "바꾸기", "바꿀게요", "맞음", "ㅇ", "y"]) {
      eq(shown(await later(word)), [`${lateYes}결과를 확인해 주세요.`, []], `P 늦은 답 — 승인 말 ‘${word}’ 에는 다시 보내는 단추가 없다(열린 확인을 모를 때)`);
    }
    const ask = (flow, month, range = "") => ({ flow, month, range });
    eq(shown(await later("네", { ask: ask("settle_month", "2026-07", "2026-07-04~2026-07-07") })), [`${lateYes}‘정산 7/4~7/7’에서 확인해 주세요.`, ["정산 7/4~7/7"]], "P 늦은 답 — 열린 기간 확인에 보낸 ‘네’ 는 그 기간 정산에서 보라고 한다");
    eq(shown(await later("확인", { ask: ask("settle_month", "2026-06") })), [`${lateYes}‘6월 정산’에서 확인해 주세요.`, ["6월 정산"]], "P 늦은 답 — 열린 달 확인이면 그 달 정산");
    eq(shown(await later("바꾸기", { ask: ask("bulk_payer", "2026-06") })), [`${lateYes}‘6월 정산’에서 확인해 주세요.`, ["6월 정산"]], "P 늦은 답 — 열린 지출자 확인이면 그 달 정산");
    eq(shown(await later("네", { ask: ask("settle_month", "2026-07") })), [`${lateYes}‘정산’에서 확인해 주세요.`, ["정산"]], "P 늦은 답 — 이번 달 확인이면 ‘정산’");
    // P2-10: 끈 때는 기간 말을 권하지 않는다(기간 확인이면 시작 달, 기간 단추·되돌리기·기간 말은 ‘정산’). 기간을 정할 수 없는 물음표 완료 말도 ‘정산’.
    eq(shown(await later("네", { rangeOn: false, ask: ask("settle_month", "2026-06", "2026-06-04~2026-06-07") })), [`${lateYes}‘6월 정산’에서 확인해 주세요.`, ["6월 정산"]], "P 끈 때 — 기간 확인에 보낸 ‘네’ 는 시작 달 정산");
    const lateButton = (word) => [`확인이 조금 늦어지고 있어요 😊\n같은 단추를 다시 누르지 말고 잠시 뒤 ‘${word}’에서 확인해 주세요.`, [word]];
    eq(shown(await later("7/4~7 2건 표시하기", { rangeOn: false })), lateButton("정산"), "P 끈 때 — 기간 단추는 ‘정산’");
    eq(shown(await later("7/4~7 되돌리기", { rangeOn: false })), lateButton("정산"), "P 끈 때 — 기간 되돌리기는 ‘정산’");
    eq(shown(await later("6월 3건 표시하기", { rangeOn: false })), lateButton("6월 정산"), "P 끈 때 — 달 단추는 앞 판 그대로 그 달 정산");
    const lateSend = (word) => [`확인이 조금 늦어지고 있어요 😊\n아직 아무것도 바꾸지 않았어요. 잠시 뒤 ‘${word}’을 다시 보내 주세요.`, [word]];
    eq(shown(await later("정산 7/4~7/7", { rangeOn: false })), lateSend("정산"), "P 끈 때 — 기간 정산 말은 ‘정산’");
    eq(shown(await later("7/4~7 정산 완료", { rangeOn: false })), lateSend("정산"), "P 끈 때 — 기간 완료 말도 ‘정산’");
    eq(shown(await later("7/4~7 정산 완료?", { rangeOn: false })), lateSend("정산"), "P 끈 때 — 물음표로 물은 기간 완료 말은 ‘정산’");
    eq(shown(await later("7/20~22 정산 완료?")), lateSend("정산"), "P 늦은 답 — 기간을 정할 수 없는(앞날) 물음표 완료 말은 ‘정산’");
  }, "P deferred");
  // 달 안내: 인자 없이 부르면 앞 판 글 그대로, 기간 줄은 켜져 있을 때만(오늘까지 사흘 — 그대로 보내도 되는 기간).
  await check(() => {
    eq(SIMPLE.kakaoSettlementMonthGuideTextV229164(), monthGuide(6), "P 달 안내(인자 없음)는 앞 판 그대로");
    eq(SIMPLE.kakaoSettlementMonthGuideTextV229164({ range: true }), `${monthGuide(6)}\n기간은 ‘정산 7/13~7/15’처럼 보내 주세요.`, "P 달 안내의 기간 줄");
    eq(parse("정산 7/13~7/15", P_TODAY)?.key, "2026-07-13~2026-07-15", "P 그 예시는 정산할 수 있는 기간");
  }, "P guide");
});
await withClock("2026-08-01", async () => {
  await check(() => eq(SIMPLE.kakaoSettlementMonthGuideTextV229164({ range: true }).split("\n").at(-1), "기간은 ‘정산 7/30~8/1’처럼 보내 주세요.", "P 월초의 예시는 지난달에 걸친다"), "P guide month start");
});

// ── Q·T. 정산 답 ────────────────────────────────────────────────────
const RANGE_74_77 = [
  "📊 2026-07-04~07-07 정산",
  "이 기간 함께 쓴 돈 220,000원을 2명이 똑같이 나눴어요.",
  "한 사람 몫: 110,000원",
  "",
  "💸 이렇게 보내면 돼요",
  "• Bin → WIFI♥: 38,000원",
  "",
  "🧾 한 사람씩 보면",
  "• WIFI♥: 낸 돈 148,000원 → 38,000원 받아요",
  "• Bin: 낸 돈 72,000원 → 38,000원 보내요",
  "",
  "7월 4일~7일 지출 2건으로 계산했어요.",
  "가계부 구성원 모두 기준이에요.",
  "",
  NOTICE,
].join("\n");
await scene("Q 1:1 기간 정산 답", P_TODAY, async (fx) => {
  const month = await say(fx, "정산");
  ok(month.first.startsWith("📊 2026-07 정산\n이번 달 함께 쓴 돈 248,600원을 2명이"), `Q 비교 — 달 정산(${month.first.slice(0, 40)})`);
  eq(month.metric, "SETTLEMENT/ok", "T 달 정산의 관제 줄은 SETTLEMENT 그대로");
  const range = await say(fx, "정산 7/4~7/7");
  eq(range.text, RANGE_74_77, "Q 1:1 기간 정산 글");
  eq(range.labels, ["7/4~7 정산 완료"], "Q 소유자에게는 그 기간의 완료 단추 하나(미정산 내역 단추는 없다)");
  eq([range.txWrites, range.calls <= month.calls], [0, true], `Q 기록을 쓰지 않고 DB 호출은 달 정산보다 많지 않다(${range.calls} / ${month.calls})`);
  eq(range.calls, 8, "Q 1:1 기간 정산의 DB 호출(이 판에서 잰 값)");
  eq(range.metric, "SETTLEMENT_RANGE/ok", "T 기간 정산의 관제 줄 이름");
  for (const text of ["정산 7.4~7.7", "7/4~7/7 정산", "정산 7월 4일~7일", "정산 7/4~7", "정산 ７/４～７/７", "정산 7/4~7/7?", "7/4~7 정산 완료?"]) {
    const same = await say(fx, text);
    eq([same.text, same.labels, same.txWrites], [RANGE_74_77, ["7/4~7 정산 완료"], 0], `Q ‘${text}’ 도 같은 답`);
  }
  const cross = await say(fx, "정산 6/30~7/5");
  ok(cross.text.startsWith("📊 2026-06-30~07-05 정산\n이 기간 함께 쓴 돈 148,000원을 2명이") && cross.text.includes("\n6월 30일~7월 5일 지출 1건으로 계산했어요.\n가계부 구성원 모두 기준이에요.\n\n※ "), `Q 달을 넘는 기간(${oneLine(cross.text).slice(0, 200)})`);
  eq(cross.labels, ["6/30~7/5 정산 완료"], "Q 달을 넘어도 14자에 드는 완료 말은 단추");
  const long = await say(fx, "정산 6/30~7/10");
  ok(long.text.includes("\n6월 30일~7월 10일 지출 3건으로 계산했어요.\n가계부 구성원 모두 기준이에요.\n완료로 표시하려면 ‘6/30~7/10 정산 완료’라고 보내 주세요.\n"), `Q 15자 완료 말은 보낼 말을 글로(${oneLine(long.text).slice(-260)})`);
  eq(long.labels, [], "Q 그때는 단추가 없다");
  const ongoing = await say(fx, "정산 7/9~7/20");
  ok(ongoing.text.includes("\n7월 9일~20일 지출 1건으로 계산했어요.\n아직 끝나지 않은 기간이라 지금까지 적힌 지출로 계산했어요.\n가계부 구성원 모두 기준이에요.\n"), "Q 끝 날이 앞날이면 행사 중 줄");
  const empty = await say(fx, "정산 7/1~7/3");
  eq(empty.text, ["📊 2026-07-01~07-03 정산", "가계부: 우리집 생활비", "", "7월 1일~3일에는 정산할 지출이 없어요.", "", NOTICE.slice(2)].join("\n"), "Q 지출이 없는 기간");
  const wifi = await say(fx, "정산 7/4~7/7", { user: WIFI });
  eq([wifi.text, wifi.labels], [RANGE_74_77, []], "Q 구성원(소유자·관리자 아님)에게는 완료 단추가 없다");
  const wifiDone = await say(fx, "7/4~7 정산 완료", { user: WIFI });
  eq([wifiDone.text, wifiDone.labels, marksOf(fx, "2026-07")], [MANAGE, ["정산 7/4~7/7"], []], "Q 구성원의 완료 말은 표시하지 않는다");
  // 조회 전용 구성원도 기간 정산을 본다(완료는 하지 않는다).
  fx.db.household_members.find((row) => row.household_id === HOME && row.user_id === "user-wifi").role = "viewer";
  const viewer = await say(fx, "정산 7/4~7/7", { user: WIFI });
  ok(viewer.first.startsWith("📊 2026-07-04~07-07 정산\n") && viewer.txWrites === 0 && !viewer.labels.includes("7/4~7 정산 완료"), `Q 조회 전용 구성원도 기간 정산을 본다(${oneLine(viewer.text).slice(0, 120)})`);
  const viewerDone = await say(fx, "7/4~7 정산 완료", { user: WIFI });
  eq([viewerDone.text, marksOf(fx, "2026-07")], [MANAGE, []], "Q 조회 전용 구성원의 완료 말");
});
await scene("Q 기간 말이 아닌 정산 말·정산하지 않는 기간", P_TODAY, async (fx) => {
  const guideOn = `${monthGuide(6)}\n기간은 ‘정산 7/13~7/15’처럼 보내 주세요.`;
  for (const text of ["제주 여행 정산 7/4~7/7", "정산 7/4-7/7", "정산 7.4~7/7", "지난주 정산", "정산 12/20~12/22 해줘", "정산 7/4", "정산 7.4", "정산 1/3",
    "정산 6-4~6-7", "정산 6-4부터 6-7까지", "정산 6/4 조회", "6/4 배달 정산", "정산 2/3만", "정산 6-4", "정산 1-2월"]) {
    const r = await say(fx, text);
    eq([r.text, r.txWrites], [guideOn, 0], `Q ‘${text}’ 는 달 안내(기간 줄 포함)`);
  }
  // 나누는 말(Codex 처음 검토 P2-6 — 한 자리 달의 날짜 꼴은 빗금·점만, 뒤에 ‘씩·조·배·등분’ 이 붙으면 날짜가 아니다)은 앞 판(4324e484)처럼 이번 달 정산이다.
  for (const text of ["정산 1/n", "정산 1/3씩", "정산 1/2 씩", "정산 1-2조", "정산 2배", "정산 1/2등분", "정산 1/3으로 나눠줘", "정산 1/2로 나눠줘", "정산 1/2 로 나눠", "정산 1.5인분", "정산 1/2인분", "정산 1/3명", "정산 1/2만원씩", "정산 3/4%"]) {
    const plain = await say(fx, text);
    ok(plain.first.startsWith("📊 2026-07 정산\n이번 달 함께 쓴 돈 248,600원을 2명이") && plain.txWrites === 0, `Q ‘${text}’ 는 앞 판처럼 이번 달 정산(${oneLine(plain.first).slice(0, 60)})`);
  }
  // 지출자 바꾸기의 날짜 꼴도 같다(하이픈 꼴 — 예전에는 ‘6-4’ 를 이름으로 찾았다).
  const payer = await say(fx, "6-4 지출 모두 Bin 지출로 바꿔줘");
  ok(payer.first.startsWith("카톡에서는 한 달씩만 바꿀 수 있어 아무것도 바꾸지 않았어요.") && payer.txWrites === 0, `Q ‘6-4 지출 모두 …’ 는 한 달씩만 바꾼다는 안내(${oneLine(payer.first).slice(0, 60)})`);
  const errors = [
    ["정산 6/1~7/9", "기간은 두 달 안에서 31일까지 볼 수 있어요.\n예) 정산 7/13~7/15\n달 전체는 ‘6월 정산’처럼 보내 주세요."],
    ["정산 6/31~7/2", "‘6/31~7/2’에는 달력에 없는 날짜가 있어 정산하지 않았어요.\n예) 정산 7/13~7/15"],
    ["정산 7/9~7/4", "끝 날이 시작 날보다 앞이라 정산하지 않았어요.\n예) 정산 7/13~7/15"],
    ["정산 7/20~7/22", "7월 20일~22일은 아직 오지 않은 기간이에요.\n지난 날부터 오늘까지의 기간으로 보내 주세요.\n예) 정산 7/13~7/15"],
    ["7/20~22 정산 완료", "7월 20일~22일은 아직 오지 않은 기간이에요.\n지난 날부터 오늘까지의 기간으로 보내 주세요.\n예) 정산 7/13~7/15"],
  ];
  for (const [text, want] of errors) {
    const r = await say(fx, text);
    eq([r.text, r.txWrites, r.metric], [want, 0, "SETTLEMENT_RANGE/clarify"], `Q ‘${text}’ 의 까닭`);
    ok(r.calls <= 4, `Q ‘${text}’ 는 정산을 읽지 않는다(DB ${r.calls})`);
  }
});
await scene("Q 단톡방 기간 정산", P_TODAY, async (fx) => {
  const room = hex("room"), A = hex("a"), B = hex("b");
  await say(fx, "점심 12000", { user: A, room });
  const solo = await say(fx, "정산 7/14~7/15", { user: A, room });
  eq(solo.text, ["📊 2026-07-14~07-15 정산", "이 기간 쓴 돈은 12,000원이에요. 아직 혼자 쓰고 있어요.", "함께 쓴 분이 아래 ‘정산 7/14~7/15’를 눌러 이 방 가계부에 들어오면, 이 기간 정산을 바로 나눠서 알려 드려요.", "", NOTICE].join("\n"), "Q 혼자 쓰는 방의 기간 정산 글(달이 바뀐 뒤 줄 없음)");
  eq(solo.labels, ["정산 7/14~7/15"], "Q 혼자 쓰는 방의 단추는 그 기간 정산 말([나도 정산] 은 이번 달을 셈한다)");
  const monthSolo = await say(fx, "정산", { user: A, room });
  ok(monthSolo.labels.includes("나도 정산"), "Q 달 정산은 앞 판처럼 [나도 정산]");
  const joined = await say(fx, solo.messages[0], { user: B, room });
  ok(joined.text.includes("📊 2026-07-14~07-15 정산\n이 기간 함께 쓴 돈 12,000원을 2명이 똑같이 나눴어요.") && joined.text.includes("\n7월 14일~15일 지출 1건으로 계산했어요.\n가계부 구성원 모두 기준이에요.\n"), `Q 다른 사람이 누르면 들어와 둘이 나눈 그 기간 답(${oneLine(joined.text).slice(0, 160)})`);
  ok(joined.labels.includes("다른 방에서도 쓰기") && !joined.labels.some((label) => /정산 완료/.test(label)), "Q 들어온 구성원의 답: 초대 단추, 완료 단추 없음");
  await say(fx, "저녁 30000", { user: B, room });
  const two = await say(fx, "정산 7/14~7/15", { user: A, room });
  const monthTwo = await say(fx, "정산", { user: A, room });
  ok(two.text.startsWith("📊 2026-07-14~07-15 정산\n이 기간 함께 쓴 돈 42,000원을 2명이 똑같이 나눴어요."), "Q 둘이 나누는 방의 기간 정산");
  eq(two.labels, ["7/14~15 정산 완료", "다른 방에서도 쓰기"], "Q 소유자에게 완료 단추와 초대 단추");
  eq([two.calls <= monthTwo.calls, two.calls], [true, 9], `Q 단톡방 DB 호출은 달 정산보다 많지 않다(${two.calls} / ${monthTwo.calls})`);
  const memberDone = await say(fx, "7/14~15 정산 완료", { user: B, room });
  eq(memberDone.first, MANAGE, "Q 단톡방 구성원의 완료 말");
});

// ── R. 정산 완료·되돌리기 ───────────────────────────────────────────
await scene("R 같은 달 기간", P_TODAY, async (fx) => {
  const ask = await say(fx, "7/4~7 정산 완료");
  eq(ask.text, ["🧾 7월 4일~7일 지출을 정산 완료로 표시할까요?", "가계부: 우리집 생활비", "미정산 2건 · 220,000원", "정산: Bin → WIFI♥ 38,000원", "", "표시하면 다음 정산부터 빠져요. 기록과 낸 사람은 그대로예요."].join("\n"), "R 묻는 글");
  eq([ask.labels, ask.metric, marksOf(fx, "2026-07")], [["7/4~7 2건 표시하기", "취소"], "SETTLEMENT_RANGE/clarify", []], "R 묻는 단추(기간·건수)·관제 줄·아직 표시 없음");
  const yes = await say(fx, ask.messages[0]);
  // 둘째 줄: 기간은 그 달의 다른 미정산 지출이 다음 정산에 그대로 든다 — ‘새로 적은 지출만’ 이라고 하지 않는다(Codex 처음 검토 P2-8).
  eq(yes.text, "✅ 7월 4일~7일 지출 2건 · 220,000원을 정산 완료로 표시했어요.\n표시한 지출은 다음 정산부터 빠져요.\n잘못 눌렀으면 7일 안에 되돌릴 수 있어요.", "R 표시한 글");
  eq([yes.labels, yes.metric], [["7/4~7 되돌리기", "정산 7/4~7/7"], "SETTLEMENT_RANGE/ok"], "R 표시한 뒤 단추(그 기간의 되돌리는 말 — Codex 처음 검토 P1-6)·관제 줄 이름(P2-12)");
  eq(marksOf(fx, "2026-07"), ["tx-expense-1", "tx-expense-2"], "R 그 기간의 지출 둘만 시작 달 줄에 표시");
  const undo = undoOf(fx);
  eq([undo?.kind, undo?.month, undo?.range, undo?.n, undo?.sum], ["settle", "2026-07", "2026-07-04~2026-07-07", 2, 220000], "R 되돌리기 줄에 기간");
  const month = await say(fx, "정산");
  ok(month.text.includes("이번 달 아직 정산하지 않은 지출 28,600원을 2명이 똑같이 나눴어요.") && month.text.includes("정산 완료한 2건 · 220,000원은 빼고 계산했어요."), "R 달 정산에서도 빠진다");
  const again = await say(fx, "정산 7/4~7/7");
  eq(again.text, ["📊 2026-07-04~07-07 정산", "7월 4일~7일 지출 2건 · 220,000원은 모두 정산 완료예요.", "잘못 표시했으면 ‘7/4~7 되돌리기’를 보내 주세요.", "", NOTICE].join("\n"), "R 모두 표시한 기간의 정산 답");
  const twice = await say(fx, "7/4~7 정산 완료");
  eq([twice.text, twice.labels], ["7월 4일~7일 지출 2건 · 220,000원은 이미 정산 완료예요.\n가계부: 우리집 생활비", ["7/4~7 되돌리기", "정산 7/4~7/7"]], "R 다시 완료 말");
  const web = await page(fx, `/app?month=2026-07&household_id=${HOME}&tab=transactions&pick=1`);
  ok(String(web.html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").includes("마지막 · 7월 4일~7일 2건 정산 완료 표시"), "R 웹 ‘여러 건 고르기’ 의 마지막 한 일 줄은 그 기간 이름");
  // 다른 기간·물음표·달을 말한 되돌리기는 되돌리지 않고 마지막 일을 알린다(Codex 처음 검토 P1-5·P1-6).
  const lastIs = "마지막에 한꺼번에 바꾼 것은 7월 4일~7일 정산 완료 표시 2건이에요. 아직 되돌리지 않았어요.\n그 일을 되돌리려면 ‘7/4~7 되돌리기’를 보내 주세요.";
  for (const text of ["7/4~6 되돌리기", "7/4~7 되돌리기?", "7월 정산 완료 되돌리기", "7/9~32 되돌리기"]) {
    const told = await say(fx, text);
    eq([told.first, marksOf(fx, "2026-07")], [lastIs, ["tx-expense-1", "tx-expense-2"]], `R ‘${text}’ 는 마지막 일을 알리기만 한다`);
  }
  const back = await say(fx, yes.messages[0]);
  eq([back.text, back.labels, back.metric], ["↩️ 7월 4일~7일 정산 완료 표시 2건을 되돌렸어요.\n그 지출은 다시 정산에 들어가요.", ["정산 7/4~7/7"], "SETTLEMENT_RANGE/ok"], "R 그 기간의 되돌리는 말로 되돌린 글·관제 줄 이름");
  const restored = await say(fx, "정산");
  ok(restored.first.startsWith("📊 2026-07 정산\n이번 달 함께 쓴 돈 248,600원을 2명이") && !restored.text.includes("빼고 계산"), "R 되돌리면 달 정산이 처음과 같다");
  // 달 없이 보낸 ‘정산 완료 되돌리기’ 도 마지막 일(기간)을 되돌린다(V22.9.173 그대로).
  const ask2 = await say(fx, "7/4~7 정산 완료");
  await say(fx, ask2.messages[0]);
  const plainBack = await say(fx, "정산 완료 되돌리기");
  eq([plainBack.first, plainBack.metric, marksOf(fx, "2026-07")], ["↩️ 7월 4일~7일 정산 완료 표시 2건을 되돌렸어요.\n그 지출은 다시 정산에 들어가요.", "SETTLEMENT_RANGE/ok", []],
    "R 달 없이 보낸 ‘정산 완료 되돌리기’ 는 마지막 기간 표시를 되돌린다(기간 정산으로 센다 — Codex 처음 검토 P2-12)");
  // 달 표시가 마지막 일이면 기간 되돌리기는 되돌리지 않는다.
  const monthAsk = await say(fx, "이번 달 정산 완료");
  const monthYes = await say(fx, monthAsk.messages[0]);
  eq([monthYes.labels, monthYes.metric], [["7월 정산 완료 되돌리기", "정산"], "SETTLEMENT/ok"], "R 달 표시는 앞 판 그대로(단추·관제 줄 이름)");
  const notMonth = await say(fx, "7/4~7 되돌리기");
  eq([notMonth.first, marksOf(fx, "2026-07").length], ["마지막에 한꺼번에 바꾼 것은 이번 달 정산 완료 표시 3건이에요. 아직 되돌리지 않았어요.\n그 일을 되돌리려면 ‘7월 정산 완료 되돌리기’를 보내 주세요.", 3], "R 마지막 일이 달 표시면 기간 되돌리기는 알리기만 한다");
});
await scene("R 두 달에 걸친 기간", P_TODAY, async (fx) => {
  const june = addTx(fx, { user: "user-wifi", date: "2026-06-30", amount: 50000 });
  const ask = await say(fx, "6/30~7/5 정산 완료");
  ok(ask.text.startsWith("🧾 6월 30일~7월 5일 지출을 정산 완료로 표시할까요?\n가계부: 우리집 생활비\n미정산 2건 · 198,000원\n"), `R 두 달 기간 묻는 글(${oneLine(ask.text).slice(0, 120)})`);
  eq(ask.labels, ["6/30~7/5 2건 표시", "취소"], "R ‘2건 표시하기’ 를 넣으면 14자를 넘어 ‘2건 표시’ 로 줄인 단추(건수는 남긴다)");
  const yes = await say(fx, ask.messages[0]);
  ok(yes.first.startsWith("✅ 6월 30일~7월 5일 지출 2건 · 198,000원을 정산 완료로 표시했어요."), "R 두 달 기간 표시");
  eq([marksOf(fx, "2026-06"), marksOf(fx, "2026-07")], [[june.id, "tx-expense-1"].sort(), []], "R 표시는 시작 달 줄 하나에(두 달을 볼 때 모두 읽는 줄)");
  const july = await say(fx, "정산");
  ok(july.text.includes("정산 완료한 1건 · 148,000원은 빼고 계산했어요."), "R 7월 정산에서 7/4 가 빠진다");
  const juneReply = await say(fx, "6월 정산");
  ok(juneReply.text.includes("6월 지출 1건 · 50,000원은 모두 정산 완료예요."), `R 6월 정산에서 6/30 이 빠진다(${oneLine(juneReply.text).slice(0, 120)})`);
  // 시작 달·끝 달을 말한 달 되돌리기는 마지막 기간 표시를 되돌리지 않는다(Codex 처음 검토 P1-5 — 예전에는 ‘6월 정산 완료 되돌리기’ 가 7월에 걸친 표시까지 되돌렸다).
  const lastIs = "마지막에 한꺼번에 바꾼 것은 6월 30일~7월 5일 정산 완료 표시 2건이에요. 아직 되돌리지 않았어요.\n그 일을 되돌리려면 ‘6/30~7/5 되돌리기’를 보내 주세요.";
  for (const text of ["6월 정산 완료 되돌리기", "7월 정산 완료 되돌리기", "7/4~7 되돌리기"]) {
    const told = await say(fx, text);
    eq([told.first, marksOf(fx, "2026-06")], [lastIs, [june.id, "tx-expense-1"].sort()], `R 두 달 기간 뒤의 ‘${text}’ 는 알리기만 한다`);
  }
  eq(yes.labels, ["6/30~7/5 되돌리기", "정산 6/30~7/5"], "R 두 달 기간 표시 뒤 단추");
  const back = await say(fx, yes.messages[0]);
  eq(back.first, "↩️ 6월 30일~7월 5일 정산 완료 표시 2건을 되돌렸어요.\n그 지출은 다시 정산에 들어가요.", "R 두 달 기간 되돌리기");
  const julyBack = await say(fx, "정산");
  ok(!julyBack.text.includes("빼고 계산"), "R 되돌리면 7월 정산이 처음과 같다");
  const longAsk = await say(fx, "6/30~7/10 정산 완료");
  eq(longAsk.labels, ["6/30~7/10 표시하기", "취소"], "R 15자 완료 말로 물어도 단추는 14자 안");
});
await scene("R 이름이 긴 기간·해를 넘는 기간", "2027-01-05", async (fx) => {
  const nov = addTx(fx, { user: "user-wifi", date: "2026-11-30", amount: 40000 });
  const dec = addTx(fx, { user: "user-bin", date: "2026-12-30", amount: 10000 });
  const ask = await say(fx, "11/30~12/30 정산 완료");
  ok(ask.text.startsWith("🧾 2026년 11월 30일~12월 30일 지출을 정산 완료로 표시할까요?"), `R 작년 기간은 해를 붙인다(${oneLine(ask.text).slice(0, 80)})`);
  eq(ask.labels, ["11/30~12/30 표시", "취소"], "R 기간이 길면 건수를 빼고 ‘표시’ 로 줄인 단추(기간 전체 — Codex 처음 검토 P1-1)");
  // 내용이 바뀐 뒤 다시 물으면 쓸 이름이 앞 카드와 겹친다 — 단추 없이 묻고 ‘네’(5분 안)로만 승인한다. 앞 카드의 단추는 승인하지 않는다.
  const dec2 = addTx(fx, { user: "user-bin", date: "2026-12-15", amount: 5000 });
  const noWord = await say(fx, "11/30~12/30 정산 완료");
  ok(noWord.text.includes("미정산 3건 · 55,000원") && noWord.text.endsWith("기록과 낸 사람은 그대로예요.\n앞서 물어본 확인과 단추 이름이 겹쳐 승인 단추를 달지 않았어요. 맞으면 5분 안에 ‘네’를 보내 주세요."), `R 이름이 겹치면 단추 없이 묻는다(${oneLine(noWord.text).slice(-120)})`);
  eq([noWord.labels, flowOf(fx, BIN)], [["취소"], "settle_month/confirm"], "R 그때의 단추는 취소뿐");
  const oldCard = await say(fx, ask.messages[0]);
  eq([oldCard.text, oldCard.labels, marksOf(fx, "2026-11")], ["앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.\n지금 기다리는 확인을 승인하려면 5분 안에 ‘네’를 보내 주세요.", ["취소"], []], "R 앞 카드의 단추는 이름 없는 확인을 승인하지 않는다");
  const yes = await say(fx, "네");
  eq(yes.text, "✅ 2026년 11월 30일~12월 30일 지출 3건 · 55,000원을 정산 완료로 표시했어요.\n표시한 지출은 다음 정산부터 빠져요.\n잘못 눌렀으면 7일 안에 ‘11/30~12/30 되돌리기’를 보내 주세요.", "R ‘네’ 로 표시 — 되돌리는 말이 14자를 넘으면 글로 알린다");
  eq(yes.labels, ["정산 11/30~12/30"], "R 그때의 단추는 그 기간 정산 말뿐");
  eq(marksOf(fx, "2026-11"), [nov.id, dec.id, dec2.id].sort(), "R 시작 달(11월) 줄에 표시");
  const year = await say(fx, "정산 12/30~1/2");
  ok(year.text.startsWith("📊 2026-12-30~2027-01-02 정산\n") && year.text.includes("2026년 12월 30일~1월 2일 지출 1건 · 10,000원은 모두 정산 완료예요."), `R 해를 넘는 기간(${oneLine(year.text).slice(0, 160)})`);
  const twice = await say(fx, "11/30~12/30 정산 완료");
  eq([twice.text, twice.labels], ["2026년 11월 30일~12월 30일 지출 3건 · 55,000원은 이미 정산 완료예요.\n가계부: 우리집 생활비\n잘못 표시했으면 ‘11/30~12/30 되돌리기’를 보내 주세요.", ["정산 11/30~12/30"]], "R 긴 기간을 다시 완료하라는 말 — 되돌리는 말은 글로");
  const back = await say(fx, "11/30~12/30 되돌리기");
  eq([back.first, marksOf(fx, "2026-11")], ["↩️ 2026년 11월 30일~12월 30일 정산 완료 표시 3건을 되돌렸어요.\n그 지출은 다시 정산에 들어가요.", []], "R 긴 기간 되돌리기");
  // 이름 없는 확인도 ‘네’ 는 물은 지 5분 안에만 승인이다(달 확인과 같다).
  await say(fx, "11/30~12/30 정산 완료");
  addTx(fx, { user: "user-wifi", date: "2026-12-16", amount: 7000 });
  await say(fx, "11/30~12/30 정산 완료");
  const late = await say(fx, "네", { gap: 6 });
  ok(late.first.startsWith("🧾 2026년 11월 30일~12월 30일 지출을 정산 완료로 표시할까요?") && !marksOf(fx, "2026-11").length, `R 5분 뒤의 ‘네’ 는 같은 확인을 다시 보인다(${oneLine(late.first).slice(0, 60)})`);
});
await scene("R 묻는 동안 바뀜·앞 카드 단추·확인 없음", P_TODAY, async (fx) => {
  const stale = await say(fx, "7/4~7 2건 표시하기");
  eq([stale.text, stale.labels], ["지금 확인을 기다리는 일이 없어요. 이미 처리했거나 시간이 지났거나, 다른 분이 시작한 일이에요.\n‘정산 7/4~7/7’로 지금 상태를 볼 수 있어요.", ["정산 7/4~7/7"]], "R 확인이 없을 때의 기간 단추(조사는 그 말에 맞춘다)");
  const staleMonth = await say(fx, "7월 3건 표시하기");
  eq(staleMonth.text, "지금 확인을 기다리는 일이 없어요. 이미 처리했거나 시간이 지났거나, 다른 분이 시작한 일이에요.\n‘정산’으로 지금 상태를 볼 수 있어요.", "R 달 단추는 앞 판 글 그대로");
  await say(fx, "7/4~7 정산 완료");
  addTx(fx, { user: "user-bin", date: "2026-07-05", amount: 10000 });
  const changed = await say(fx, "7/4~7 2건 표시하기");
  ok(changed.text.startsWith("물어본 뒤 내용이 바뀌어 다시 확인할게요.\n\n🧾 7월 4일~7일 지출을 정산 완료로 표시할까요?") && changed.text.includes("미정산 3건 · 230,000원"), `R 묻는 동안 바뀌면 다시 묻는다(${oneLine(changed.text).slice(0, 120)})`);
  eq([changed.labels, marksOf(fx, "2026-07")], [["7/4~7 3건 표시하기", "취소"], []], "R 새 단추·표시 없음");
  await say(fx, "이번 달 정산 완료");
  const old = await say(fx, "7/4~7 3건 표시하기");
  eq([old.text, marksOf(fx, "2026-07")], ["앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.\n지금 기다리는 확인을 승인하려면 ‘7월 4건 표시하기’를 눌러 주세요.", []], "R 앞 카드의 기간 단추는 지금 확인(달)을 승인하지 않는다");
  const no = await say(fx, "취소");
  ok(no.first.startsWith("그대로 두었어요."), "R 취소");
});

await scene("R 승인 단추를 곧바로 두 번", P_TODAY, async (fx) => {
  await say(fx, "7/4~7 정산 완료");
  const first = await say(fx, "7/4~7 2건 표시하기");
  const second = await say(fx, "7/4~7 2건 표시하기", { gap: 0, keepGuards: true });
  ok(first.first.startsWith("✅ 7월 4일~7일 지출 2건 · 220,000원을 정산 완료로 표시했어요."), "R 처음 누른 단추는 표시한다");
  eq([second.text, second.labels], ["지금 확인을 기다리는 일이 없어요. 이미 처리했거나 시간이 지났거나, 다른 분이 시작한 일이에요.\n‘정산 7/4~7/7’로 지금 상태를 볼 수 있어요.", ["정산 7/4~7/7"]], "R 곧바로 다시 누른 단추는 반복 방지 답이 아니라 ‘기다리는 확인이 없다’ 답(달 단추와 같은 길)");
  eq(marksOf(fx, "2026-07"), ["tx-expense-1", "tx-expense-2"], "R 표시는 한 번만");
});

// Codex 처음 검토 P1-1(시작 날이 같은 긴 기간)·P1-2(물결표를 지운 단추 말)·P1-3(잘못된 새 완료 말 뒤의 ‘네’)·P1-4(끈 뒤의 단추)·P1-9(물은 뒤 바뀐 환불 연결).
await scene("R 시작 날이 같은 긴 기간 셋", "2026-12-15", async (fx) => {
  for (const [date, amount] of [["2026-11-30", 1000], ["2026-12-02", 2000], ["2026-12-11", 30000], ["2026-12-12", 40000]]) addTx(fx, { user: "user-bin", date, amount });
  const a = await say(fx, "11/30~12/10 정산 완료"), b = await say(fx, "11/30~12/11 정산 완료"), c = await say(fx, "11/30~12/12 정산 완료");
  eq([a.labels[0], b.labels[0], c.labels[0]], ["11/30~12/10 표시", "11/30~12/11 표시", "11/30~12/12 표시"], "R 시작 날이 같은 긴 기간의 단추 이름은 서로 다르다");
  for (const old of [a, b]) {
    const pressed = await say(fx, old.messages[0]);
    eq([pressed.first, marksOf(fx, "2026-11")], ["앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.\n지금 기다리는 확인을 승인하려면 ‘11/30~12/12 표시’를 눌러 주세요.", []], `R 앞 카드의 ‘${old.labels[0]}’ 는 지금 확인을 승인하지 않는다`);
  }
  const yes = await say(fx, c.messages[0]);
  ok(yes.first.startsWith("✅ 11월 30일~12월 12일 지출 4건 · 73,000원을 정산 완료로 표시했어요.") && marksOf(fx, "2026-11").length === 4, `R 지금 카드의 단추만 승인한다(${oneLine(yes.first).slice(0, 60)})`);
});
await scene("R 승인하지 않는 말", P_TODAY, async (fx) => {
  await say(fx, "7/4~7 정산 완료");
  const tilde = await say(fx, "7/4 7 2건 표시하기");
  eq([tilde.txWrites, marksOf(fx, "2026-07"), flowOf(fx, BIN)], [0, [], "settle_month/confirm"], `R 물결표를 지운 단추 말은 승인이 아니다 — 확인은 그대로(${oneLine(tilde.first).slice(0, 60)})`);
  const pressed = await say(fx, "7/4~7 2건 표시하기");
  ok(pressed.first.startsWith("✅ 7월 4일~7일 지출 2건") && marksOf(fx, "2026-07").length === 2, "R 그 뒤 제 단추는 승인한다");
  await say(fx, "7/4~7 되돌리기");
  // 잘못된 새 완료 말은 앞 확인을 닫는다 — 뒤의 ‘네’ 가 앞의 일을 하지 않는다(달 말과 같다).
  await say(fx, "7/4~7 정산 완료");
  const wrong = await say(fx, "7/9~32 정산 완료");
  eq([wrong.text, flowOf(fx, BIN)], ["‘7/9~32’에는 달력에 없는 날짜가 있어 정산하지 않았어요.\n예) 정산 7/13~7/15", "-/-"], "R 잘못된 새 완료 말은 까닭을 알리고 앞 확인을 닫는다");
  const yesAfter = await say(fx, "네");
  ok(!yesAfter.first.startsWith("✅") && !marksOf(fx, "2026-07").length, `R 그 뒤의 ‘네’ 는 아무것도 표시하지 않는다(${oneLine(yesAfter.first).slice(0, 40)})`);
  const wrongMonth = await say(fx, "7/4~7 정산 완료");
  await say(fx, "13월 정산 완료");
  const yesMonth = await say(fx, wrongMonth.messages[0]);
  ok(!yesMonth.first.startsWith("✅") && !marksOf(fx, "2026-07").length, "R 달력에 없는 달의 완료 말도 앞 확인을 닫는다(앞 판 그대로)");
  // 끈 뒤에는 열려 있던 기간 확인도 승인하지 않는다 — 닫고 달 안내.
  const open = await say(fx, "7/4~7 정산 완료");
  fx.env.KAKAO_RANGE_SETTLE_DISABLED = "1";
  const off = await say(fx, open.messages[0]);
  eq([off.text, off.metric, marksOf(fx, "2026-07"), flowOf(fx, BIN)], [monthGuide(6), "SETTLEMENT/clarify", [], "-/-"], "R 끈 뒤의 기간 단추는 달 안내·확인을 닫는다");
  const offYes = await say(fx, "네");
  ok(!offYes.first.startsWith("✅") && !marksOf(fx, "2026-07").length, "R 끈 뒤의 ‘네’ 도 표시하지 않는다");
  delete fx.env.KAKAO_RANGE_SETTLE_DISABLED;
  const stale = await say(fx, open.messages[0]);
  eq([stale.first, stale.metric], ["지금 확인을 기다리는 일이 없어요. 이미 처리했거나 시간이 지났거나, 다른 분이 시작한 일이에요.\n‘정산 7/4~7/7’로 지금 상태를 볼 수 있어요.", "SETTLEMENT_RANGE/clarify"], "R 다시 켠 뒤 그 단추는 기다리는 확인이 없다는 답·관제 줄 이름");
});
await scene("R 물은 뒤 바뀐 환불 연결", P_TODAY, async (fx) => {
  fx.env.REFUND_LINKS_ENABLED = "1";
  for (const [id, memo] of [["tx-v178-r1", "환불 하나"], ["tx-v178-r2", "환불 둘"]]) {
    fx.db.transactions.push({ id, household_id: HOME, user_id: "user-wifi", transaction_date: "2026-07-06", type: "income", amount: 20000, category: "환급", memo, payment_method: "", source: "web", raw_text: memo, created_at: "2026-07-06T01:00:00.000Z" });
  }
  fx.db.accountbook_refund_links = [{ id: "link-1", household_id: HOME, expense_id: "tx-expense-1", refund_id: "tx-v178-r1", amount: 20000, created_by: "user-bin", created_at: "2026-07-06T02:00:00Z" }];
  const view = await say(fx, "정산 7/4~7/7");
  ok(view.text.includes("이 기간 함께 쓴 돈 200,000원(환불 20,000원 뺌)을 2명이") && view.text.includes("• Bin → WIFI♥: 28,000원"), `R 비교 — 연결한 환불을 뺀 기간 정산(${oneLine(view.text).slice(0, 80)})`);
  const ask = await say(fx, "7/4~7 정산 완료");
  fx.db.accountbook_refund_links[0].refund_id = "tx-v178-r2"; // 같은 금액의 다른 환불로 바꾼다 — 송금액은 그대로다.
  const again = await say(fx, ask.messages[0]);
  ok(again.first.startsWith("물어본 뒤 내용이 바뀌어 다시 확인할게요.\n\n🧾 7월 4일~7일 지출을 정산 완료로 표시할까요?") && !marksOf(fx, "2026-07").length, `R 물은 뒤 바뀐 환불 연결은 다시 묻는다(${oneLine(again.first).slice(0, 60)})`);
  await say(fx, again.messages[0]);
  eq(marksOf(fx, "2026-07"), ["tx-expense-1", "tx-expense-2", "tx-v178-r2~tx-expense-1"], "R 다시 물은 뒤의 승인은 지금 연결한 환불을 함께 표시한다");
});

// Codex 재검토 P1-1: 앞서 쓴 단추 이름은 자르지 않고 기억한다(예전에는 다섯 개만 보고 여섯 번째 확인의 이름을 골라, 일곱 번째 확인이 첫 카드와 같은 이름이었다).
await scene("R 단추 이름 기억 — 일곱 번 바뀐 확인", P_TODAY, async (fx) => {
  const row = fx.db.transactions.find((item) => item.id === "tx-expense-1");
  const cards = [];
  for (let i = 0; i < 7; i += 1) {
    if (i) row.amount += 100;
    cards.push(await say(fx, "7/4~7 정산 완료"));
  }
  eq(cards.map((card) => card.labels[0]), ["7/4~7 2건 표시하기", "7/4~7 2건 표시할게요", "7/4~7 2건 표시", "7/4~7 표시하기", "7/4~7 표시할게요", "7/4~7 표시", "취소"], "R 일곱 번째 확인은 쓸 이름이 모두 앞 카드와 겹쳐 단추 없이 묻는다");
  ok(cards[6].text.includes("미정산 2건 · 220,600원") && cards[6].text.endsWith("앞서 물어본 확인과 단추 이름이 겹쳐 승인 단추를 달지 않았어요. 맞으면 5분 안에 ‘네’를 보내 주세요."), `R 그때의 글(${oneLine(cards[6].text).slice(-80)})`);
  eq(wordsOf(fx, BIN), cards.slice(0, 6).map((card) => card.labels[0]), "R 흐름 줄에 앞 카드 여섯의 이름이 남는다");
  for (const card of cards.slice(0, 6)) {
    const pressed = await say(fx, card.messages[0]);
    eq([pressed.first, marksOf(fx, "2026-07")], ["앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.\n지금 기다리는 확인을 승인하려면 5분 안에 ‘네’를 보내 주세요.", []], `R 앞 카드의 ‘${card.labels[0]}’ 는 일곱 번째 확인을 승인하지 않는다`);
  }
  const yes = await say(fx, "네");
  ok(yes.first.startsWith("✅ 7월 4일~7일 지출 2건 · 220,600원을 정산 완료로 표시했어요.") && marksOf(fx, "2026-07").length === 2, `R ‘네’ 는 일곱 번째 확인을 승인한다(${oneLine(yes.first).slice(0, 60)})`);
});
await scene("R 단추 이름 기억 — 같은 내용을 다시 물음", P_TODAY, async (fx) => {
  const row = fx.db.transactions.find((item) => item.id === "tx-expense-1");
  const cards = [];
  for (let i = 0; i < 6; i += 1) {
    if (i) row.amount += 100;
    cards.push(await say(fx, "7/4~7 정산 완료"));
  }
  const again = await say(fx, "7/4~7 정산 완료");
  eq(again.labels, [cards[5].labels[0], "취소"], "R 같은 내용을 다시 물으면 같은 이름(여섯 번째 — 예전에는 첫 이름으로 돌아갔다)");
  row.amount -= 500;
  const first = await say(fx, "7/4~7 정산 완료");
  eq(first.labels, [cards[0].labels[0], "취소"], "R 첫 확인과 같은 내용이면 첫 카드의 이름");
  const yes = await say(fx, cards[0].messages[0]);
  ok(yes.first.startsWith("✅ 7월 4일~7일 지출 2건 · 220,000원을 정산 완료로 표시했어요."), `R 그 이름의 단추는 같은 내용의 확인을 승인한다(${oneLine(yes.first).slice(0, 60)})`);
});
await scene("R 단추 이름 기억 — 이름을 바꾼 뒤의 같은 기록", P_TODAY, async (fx) => {
  // 지출자 확인의 단추 이름과 확인 글에는 구성원 이름이 든다. 이름을 바꾼 뒤 같은 기록을 다시 물으면 확인 글이 달라 다른 확인이다(주고받을 돈의 지문에 이름이 든다).
  // 새 이름의 단추를 쓰고, 앞 카드의 이름은 대화에 남아 있으니 기억에서 빼지 않으며, 앞 카드의 단추는 새 확인을 승인하지 않는다(Codex 재검토 P1-1).
  const first = await say(fx, "이번 달 WIFI♥ 지출 모두 Bin 지출로 바꿔줘");
  await say(fx, "취소");
  await say(fx, "이름설정");
  const named = await say(fx, "빈이");
  const second = await say(fx, "이번 달 WIFI♥ 지출 모두 빈이 지출로 바꿔줘");
  eq([first.labels[0], named.first.split("\n")[0], second.labels[0]], ["7월 WI…→Bin 바꾸기", "✅ 이 가계부에서 내 이름을 ‘빈이’로 설정했어요.", "7월 WIFI♥→빈이 변경"], "R 이름을 바꾼 뒤 같은 기록의 확인은 새 이름의 단추");
  eq(wordsOf(fx, BIN), [first.labels[0], second.labels[0]], "R 앞 카드의 이름은 기억에 남는다(취소·이름 설정 단계를 지나도 기억은 이어진다)");
  const old = await say(fx, first.messages[0]);
  const row = fx.db.transactions.find((item) => item.id === "tx-expense-1");
  eq([old.first.split("\n")[0], String(row?.user_id || "")], ["앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.", "user-wifi"], "R 앞 카드의 단추는 이름을 바꾼 뒤의 확인을 승인하지 않는다");
});
await scene("R 단추 이름 기억 — 열여섯 개를 넘긴 뒤", P_TODAY, async (fx) => {
  // 같은 내용에 앞서 준 이름은 기억(16개)에서 더 오래된 기록이 빠진 뒤에도 그대로 쓴다(Codex 재검토 P1-1) — 그때 비는 첫 카드의 이름으로 돌아가면
  // 대화에 남은 첫 카드의 단추가 다른 내용의 확인을 승인한다.
  const row = fx.db.transactions.find((item) => item.id === "tx-expense-1");
  const first = await say(fx, "7/4~7 정산 완료");
  row.amount += 100;
  const second = await say(fx, "7/4~7 정산 완료");
  eq([first.labels, second.labels], [["7/4~7 2건 표시하기", "취소"], ["7/4~7 2건 표시할게요", "취소"]], "R 내용이 다른 두 확인의 이름");
  const others = ["7/1~4", "7/2~4", "7/3~4", "7/4~5", "7/4~6", "7/4~8", "7/4~9", "7/4~10", "7/4~11", "7/4~12", "7/4~13", "7/4~14", "7/4~15", "7/3~5", "7/2~5"];
  const otherWords = [];
  for (const range of others) otherWords.push((await say(fx, `${range} 정산 완료`)).labels[0]);
  ok(otherWords.every((word, index) => word.startsWith(`${others[index]} `) && /표시/.test(word)), `R 다른 기간 열다섯의 확인(${otherWords.join(" · ")})`);
  eq(wordsOf(fx, BIN), [second.labels[0], ...otherWords], "R 기억은 16개 — 첫 카드의 이름이 빠졌다");
  const again = await say(fx, "7/4~7 정산 완료");
  eq(again.labels, [second.labels[0], "취소"], "R 둘째 확인과 같은 내용이면 그때의 이름(첫 카드 이름이 비어도 그리로 돌아가지 않는다)");
  const old = await say(fx, first.messages[0]);
  eq([old.first.split("\n")[0], marksOf(fx, "2026-07")], ["앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.", []], "R 첫 카드의 단추는 둘째와 같은 내용의 확인을 승인하지 않는다");
});
await scene("R 단추 이름 기억 — 다른 단계·만료를 지나도", P_TODAY, async (fx) => {
  const row = fx.db.transactions.find((item) => item.id === "tx-expense-1");
  const a = await say(fx, "7/4~7 정산 완료");
  await say(fx, "예산설정");
  eq([flowOf(fx, BIN), wordsOf(fx, BIN)], ["budget_setup/root", [a.labels[0]]], "R 예산 설정 단계도 앞 확인의 단추 이름을 남긴다");
  await say(fx, "취소");
  eq([flowOf(fx, BIN), wordsOf(fx, BIN)], ["-/-", [a.labels[0]]], "R 단계를 닫아도 단추 이름은 남는다");
  row.amount += 100;
  const b = await say(fx, "7/4~7 정산 완료");
  eq([a.labels[0], b.labels[0]], ["7/4~7 2건 표시하기", "7/4~7 2건 표시할게요"], "R 다시 물은 확인은 앞 카드와 다른 이름(예전에는 같은 이름이라 앞 카드의 단추가 승인했다)");
  const old = await say(fx, a.messages[0]);
  eq([old.first, marksOf(fx, "2026-07")], ["앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.\n지금 기다리는 확인을 승인하려면 ‘7/4~7 2건 표시할게요’를 눌러 주세요.", []], "R 앞 카드의 단추는 승인하지 않는다");
  // 확인이 30분이 지나 닫혀도 이름은 남는다.
  wait(31);
  row.amount += 100;
  const c = await say(fx, "7/4~7 정산 완료");
  eq([c.labels[0], wordsOf(fx, BIN)], ["7/4~7 2건 표시", ["7/4~7 2건 표시하기", "7/4~7 2건 표시할게요", "7/4~7 2건 표시"]], "R 30분이 지나 닫힌 뒤 물어도 앞 이름을 피한다");
  for (const card of [a, b]) {
    const pressed = await say(fx, card.messages[0]);
    ok(pressed.first.startsWith("앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.") && !marksOf(fx, "2026-07").length, `R 만료 전 카드의 ‘${card.labels[0]}’ 는 승인하지 않는다`);
  }
});
// Codex 재검토 P1-2·P2-11: 이름 없는 확인은 물음표 없는 ‘네’ 만, 물은(다시 보인) 지 5분 안에 승인한다. 다른 승인 말은 같은 확인을 다시 보인다.
await scene("R 이름 없는 확인의 승인 말", "2026-12-15", async (fx) => {
  addTx(fx, { user: "user-wifi", date: "2026-11-30", amount: 40000 });
  addTx(fx, { user: "user-bin", date: "2026-12-10", amount: 10000 });
  await say(fx, "11/30~12/10 정산 완료");
  addTx(fx, { user: "user-bin", date: "2026-12-05", amount: 5000 });
  const ask = await say(fx, "11/30~12/10 정산 완료");
  eq(ask.labels, ["취소"], "R 이름이 겹쳐 단추 없이 묻는다");
  const shownAgain = (reply) => reply.first.startsWith("🧾 11월 30일~12월 10일 지출을 정산 완료로 표시할까요?") && reply.first.includes("미정산 3건 · 55,000원") && reply.labels.join() === "취소";
  for (const word of ["확인", "응", "표시하기", "네?", "ㅇㅇ", "진행해줘", "예", "ok"]) {
    const reply = await say(fx, word);
    ok(shownAgain(reply) && !marksOf(fx, "2026-11").length, `R 이름 없는 확인에 ‘${word}’ 는 확인을 다시 보인다(${oneLine(reply.first).slice(0, 50)})`);
  }
  const stale = await say(fx, "네", { gap: 5 });
  ok(shownAgain(stale) && !marksOf(fx, "2026-11").length, "R 다시 보인 지 5분(300초)이 지난 ‘네’ 도 다시 보인다");
  const yes = await say(fx, "네", { gap: 299 / 60 });
  ok(yes.first.startsWith("✅ 11월 30일~12월 10일 지출 3건 · 55,000원을 정산 완료로 표시했어요.") && marksOf(fx, "2026-11").length === 3, `R 다시 보인 지 299초의 ‘네’ 는 승인한다(${oneLine(yes.first).slice(0, 50)})`);
});
await scene("R 5분 지난 이름 없는 확인 — 앞 카드 단추", "2026-12-15", async (fx) => {
  addTx(fx, { user: "user-wifi", date: "2026-11-30", amount: 40000 });
  addTx(fx, { user: "user-bin", date: "2026-12-10", amount: 10000 });
  const first = await say(fx, "11/30~12/10 정산 완료");
  addTx(fx, { user: "user-bin", date: "2026-12-05", amount: 5000 });
  await say(fx, "11/30~12/10 정산 완료");
  const fresh = await say(fx, first.messages[0]);
  eq(fresh.first, "앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.\n지금 기다리는 확인을 승인하려면 5분 안에 ‘네’를 보내 주세요.", "R 5분 안에 누른 앞 카드 단추 — ‘네’ 를 알린다");
  const late = await say(fx, first.messages[0], { gap: 6 });
  ok(late.first.startsWith("앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.\n\n🧾 11월 30일~12월 10일 지출을 정산 완료로 표시할까요?") && late.labels.join() === "취소" && !marksOf(fx, "2026-11").length, `R 5분 지난 뒤 누른 앞 카드 단추는 확인을 새로 보인다 — 지난 ‘5분 안에 네’ 를 알리지 않는다(Codex 재검토 P2-11 — ${oneLine(late.first).slice(0, 70)})`);
  const yes = await say(fx, "네");
  ok(yes.first.startsWith("✅ 11월 30일~12월 10일 지출 3건 · 55,000원을 정산 완료로 표시했어요."), `R 새로 보인 뒤 5분 안의 ‘네’ 는 승인한다(${oneLine(yes.first).slice(0, 50)})`);
});
// Codex 재검토 P1-3·P2-10: 실제 스킬 요청의 늦은 답 — 승인 말에는 다시 보내는 단추가 없고, 받은 단추를 나중에 그대로 보내도 그때 열린 확인을 승인하지 않는다.
await scene("R 늦은 답 — 승인 말·끈 때·정할 수 없는 기간", P_TODAY, async (fx) => {
  // 응답 시한을 200ms 로 줄인 요청 하나. afterFlow — 흐름 줄을 읽은 뒤의 호출만 늦춘다(늦은 답이 열린 확인을 읽은 뒤에 나가게 — 시간에 따라 흔들리지 않게).
  const lateSay = async (text, { afterFlow = false } = {}) => {
    fx.env.KAKAO_RESPONSE_BUDGET_MS = "200";
    try { return await say(fx, text, afterFlow ? { delayAfterFlow: 250 } : { delay: 150 }); } finally { delete fx.env.KAKAO_RESPONSE_BUDGET_MS; }
  };
  await say(fx, "7/4~7 정산 완료");
  const late = await lateSay("네", { afterFlow: true });
  eq([late.first, late.labels, late.messages], ["확인이 조금 늦어지고 있어요 😊\n같은 답을 다시 보내지 말고 잠시 뒤 ‘정산 7/4~7/7’에서 확인해 주세요.", ["정산 7/4~7/7"], ["정산 7/4~7/7"]], "R 늦은 ‘네’ — 그 기간 정산에서 보라고 하고 ‘네’ 를 다시 보내는 단추는 없다");
  eq(marksOf(fx, "2026-07"), ["tx-expense-1", "tx-expense-2"], "R 늦은 답 뒤에도 표시는 끝난다");
  const other = addTx(fx, { user: "user-wifi", date: "2026-07-09", amount: 9000 });
  const next = await say(fx, "7/8~10 정산 완료");
  eq(flowOf(fx, BIN), "settle_month/confirm", "R 다른 기간의 확인이 열린다");
  for (const message of late.messages) await say(fx, message);
  eq([marksOf(fx, "2026-07").includes(other.id), flowOf(fx, BIN)], [false, "settle_month/confirm"], "R 늦은 답의 단추를 나중에 그대로 보내도 그때 열린 확인을 승인하지 않는다");
  fx.env.KAKAO_RANGE_SETTLE_DISABLED = "1";
  const offLate = await lateSay("네", { afterFlow: true });
  eq([offLate.first, offLate.labels], ["확인이 조금 늦어지고 있어요 😊\n같은 답을 다시 보내지 말고 잠시 뒤 ‘정산’에서 확인해 주세요.", ["정산"]], "R 끈 때의 늦은 ‘네’ 는 달 정산 말을 권한다(기간 말을 권하지 않는다)");
  eq([marksOf(fx, "2026-07").includes(other.id), flowOf(fx, BIN)], [false, "-/-"], "R 끈 때는 열린 기간 확인을 승인하지 않고 닫는다");
  const offButton = await lateSay(next.messages[0]);
  eq([offButton.first, offButton.labels], ["확인이 조금 늦어지고 있어요 😊\n같은 단추를 다시 누르지 말고 잠시 뒤 ‘정산’에서 확인해 주세요.", ["정산"]], "R 끈 때 늦은 기간 단추의 답은 ‘정산’");
  const offRange = await lateSay("정산 7/4~7/7");
  eq([offRange.first, offRange.labels], ["확인이 조금 늦어지고 있어요 😊\n아직 아무것도 바꾸지 않았어요. 잠시 뒤 ‘정산’을 다시 보내 주세요.", ["정산"]], "R 끈 때 늦은 기간 정산 말의 답은 ‘정산’");
  delete fx.env.KAKAO_RANGE_SETTLE_DISABLED;
  const future = await lateSay("7/20~22 정산 완료?");
  eq([future.first, future.labels], ["확인이 조금 늦어지고 있어요 😊\n아직 아무것도 바꾸지 않았어요. 잠시 뒤 ‘정산’을 다시 보내 주세요.", ["정산"]], "R 늦은 답 — 기간을 정할 수 없는 물음표 완료 말은 ‘정산’");
  const plain = await lateSay("확인");
  eq([plain.first, plain.labels], ["확인이 조금 늦어지고 있어요 😊\n같은 답을 다시 보내지 말고 잠시 뒤 결과를 확인해 주세요.", []], "R 열린 확인이 없을 때의 늦은 승인 말 — 다시 보내는 단추 없음");
});
// Codex 재검토 P1-4: 꼴이 틀린 완료·되돌리기 말도 앞 확인을 닫는다 — 뒤의 ‘네’ 가 앞의 일을 하지 않는다.
await scene("R 꼴이 틀린 완료·되돌리기 말", P_TODAY, async (fx) => {
  const example = "예) 정산 7/13~7/15";
  for (const [text, part] of [["7/8~7.9 정산 완료", "7/8~7.9"], ["7/4~ 정산 완료", "7/4~"], ["7-4~7-7 정산 완료", "7-4~7-7"], ["7/4~7.7 정산완료", "7/4~7.7"], ["7월 4일~ 정산 완료", "7월 4일~"]]) {
    await say(fx, "7/4~7 정산 완료");
    const reply = await say(fx, text);
    eq([reply.text, reply.txWrites, reply.metric, flowOf(fx, BIN)], [`‘${part}’에서 기간을 읽지 못해 아무것도 바꾸지 않았어요.\n${example}`, 0, "SETTLEMENT_RANGE/clarify", "-/-"], `R 꼴이 틀린 완료 말 ‘${text}’ 는 꼴을 알리고 앞 확인을 닫는다`);
    const yes = await say(fx, "네");
    ok(!yes.first.startsWith("✅") && !marksOf(fx, "2026-07").length, `R ‘${text}’ 뒤의 ‘네’ 는 표시하지 않는다(${oneLine(yes.first).slice(0, 30)})`);
  }
  await say(fx, "7/4~7 정산 완료");
  const undo = await say(fx, "7/4~7.7 되돌리기");
  eq([undo.first, flowOf(fx, BIN)], ["지금 되돌릴 것이 없어요.\n한꺼번에 바꾼 것은 바꾼 분이 7일 안에 마지막 것 하나만 되돌릴 수 있어요.\n기록을 골라 고치려면 웹 거래 내역의 ‘여러 건 고르기’를 써 주세요.", "-/-"], "R 꼴이 틀린 되돌리기 말도 앞 확인을 닫는다");
  const yes = await say(fx, "네");
  ok(!yes.first.startsWith("✅") && !marksOf(fx, "2026-07").length, "R 그 뒤의 ‘네’ 도 표시하지 않는다");
  const ask = await say(fx, "7/4~7 정산 완료");
  await say(fx, ask.messages[0]);
  const wrongUndo = await say(fx, "7/4~ 되돌리기");
  eq([wrongUndo.first, marksOf(fx, "2026-07").length], ["마지막에 한꺼번에 바꾼 것은 7월 4일~7일 정산 완료 표시 2건이에요. 아직 되돌리지 않았어요.\n그 일을 되돌리려면 ‘7/4~7 되돌리기’를 보내 주세요.", 2], "R 꼴이 틀린 되돌리기 말은 마지막 일을 알리고 되돌리지 않는다");
  // 보기만 하는 정산 말은 예전처럼 달 안내이고 앞 확인을 닫지 않는다.
  await say(fx, "7/4~7 되돌리기");
  await say(fx, "7/4~7 정산 완료");
  const view = await say(fx, "정산 7/4~7.7");
  eq([view.first, flowOf(fx, BIN)], [`${monthGuide(6)}\n기간은 ‘정산 7/13~7/15’처럼 보내 주세요.`, "settle_month/confirm"], "R 꼴이 틀린 보기 말은 달 안내 — 앞 확인은 그대로");
});
// Codex 재검토 P1-5: 끈 뒤 열린 기간 확인을 닫지 못하면 닫은 것처럼 달 안내를 보내지 않는다.
await scene("R 끈 뒤 확인을 닫지 못함", P_TODAY, async (fx) => {
  const ask = await say(fx, "7/4~7 정산 완료");
  fx.env.KAKAO_RANGE_SETTLE_DISABLED = "1";
  for (const word of ["네", ask.labels[0]]) {
    const reply = await say(fx, word, { failPatchFlow: true });
    eq([reply.text, reply.labels, flowOf(fx, BIN), marksOf(fx, "2026-07")], ["앞서 물어본 확인을 닫지 못했어요. 아무것도 바꾸지 않았어요.\n잠시 뒤 ‘취소’를 보내 주세요.", ["취소"], "settle_month/confirm", []], `R 끈 뒤 ‘${word}’ — 확인을 닫지 못하면 그렇다고 알린다`);
  }
  const cancel = await say(fx, "취소");
  eq([cancel.first, flowOf(fx, BIN), marksOf(fx, "2026-07")], ["그대로 두었어요. 아무것도 바꾸지 않았어요.", "-/-", []], "R 그 뒤 ‘취소’ 는 확인을 닫는다");
});
// Codex 재검토 P2-7: 해가 바뀌는 날(183일 문턱 다음 날)에도 하루 전에 받은 기간의 되돌리는 말이 그 일을 되돌린다.
await scene("R 되돌리는 말 — 해가 바뀌는 날", "2027-01-05", async (fx) => {
  addTx(fx, { user: "user-wifi", date: "2026-07-08", amount: 30000 });
  addTx(fx, { user: "user-bin", date: "2026-07-10", amount: 10000 });
  const ask = await say(fx, "7/8~10 정산 완료");
  const yes = await say(fx, ask.messages[0]);
  ok(yes.first.startsWith("✅ 2026년 7월 8일~10일 지출 ") && marksOf(fx, "2026-07").length > 0, `R 작년 기간을 표시(${oneLine(yes.first).slice(0, 50)})`);
  wait(24 * 60);
  eq(parse("7/8~10 되돌리기", "2027-01-06")?.error, "future", "R 하루 뒤에는 같은 말이 앞날 기간으로 읽힌다");
  const other = await say(fx, "7/8~11 되돌리기");
  ok(other.first.startsWith("마지막에 한꺼번에 바꾼 것은 2026년 7월 8일~10일 정산 완료 표시 ") && marksOf(fx, "2026-07").length > 0, `R 다른 날짜의 되돌리는 말은 되돌리지 않는다(${oneLine(other.first).slice(0, 50)})`);
  const back = await say(fx, "7/8~10 되돌리기");
  ok(back.first.startsWith("↩️ 2026년 7월 8일~10일 정산 완료 표시 ") && !marksOf(fx, "2026-07").length, `R 하루 전에 받은 되돌리는 말이 그 일을 되돌린다(${oneLine(back.first).slice(0, 50)})`);
});
// Codex 재검토 P2-12: 관제 이름은 누른 단추의 일이 먼저다. 마지막 일과 맞지 않아 알리기만 한 되돌리기는 그 말의 일이다.
await scene("T 관제 — 누른 단추의 일·맞지 않은 되돌리기", P_TODAY, async (fx) => {
  const range = await say(fx, "7/4~7 정산 완료");
  const month = await say(fx, "이번 달 정산 완료");
  eq((await say(fx, range.messages[0])).metric, "SETTLEMENT_RANGE/clarify", "T 달 확인이 열린 동안 누른 앞 카드의 기간 단추는 기간 정산");
  eq((await say(fx, "네?")).metric, "SETTLEMENT/clarify", "T 친 답은 열린 확인(달)의 일");
  await say(fx, "취소");
  const range2 = await say(fx, "7/4~7 정산 완료");
  eq((await say(fx, month.messages[0])).metric, "SETTLEMENT/clarify", "T 기간 확인이 열린 동안 누른 달 단추는 달 정산");
  eq((await say(fx, "네?")).metric, "SETTLEMENT_RANGE/clarify", "T 친 답은 열린 확인(기간)의 일");
  const payer = await say(fx, "이번 달 WIFI♥ 지출 모두 Bin 지출로 바꿔줘");
  eq(flowOf(fx, BIN), "bulk_payer/confirm", `T 지출자 확인이 열린다(${oneLine(payer.first).slice(0, 40)})`);
  eq((await say(fx, range2.messages[0])).metric, "SETTLEMENT_RANGE/clarify", "T 지출자 확인이 열린 동안 누른 기간 단추도 기간 정산");
  eq((await say(fx, "네?")).metric, "EDIT/clarify", "T 친 답은 열린 확인(지출자)의 일");
  await say(fx, "취소");
  const range3 = await say(fx, "7/4~7 정산 완료");
  await say(fx, range3.messages[0]);
  const payerUndo = await say(fx, "지출자 되돌리기"), monthUndo = await say(fx, "7월 정산 완료 되돌리기");
  eq([payerUndo.metric, monthUndo.metric, marksOf(fx, "2026-07").length], ["EDIT/clarify", "SETTLEMENT/clarify", 2], "T 마지막 일(기간 표시)과 맞지 않아 알리기만 한 되돌리기는 그 말의 일로 센다");
  eq((await say(fx, "정산 완료 되돌리기")).metric, "SETTLEMENT_RANGE/ok", "T 기간 표시를 실제로 되돌린 요청은 기간 정산");
});

// ── F. 단계 도중의 기간 말 ──────────────────────────────────────────
// 열린 단계(내 이름·가계부 만들기의 이름과 이름 확인·예산 설정·가계부 전환·초대코드·열린 수정 창)에 보낸 기간 정산 말은 그 단계의 값이 아니다. 답은 단계가 없을 때와
// 글자까지 같고, 남는 단계 상태는 같은 처리기의 보기 말(‘이번 달 미정산 내역’)을 보낸 것과 같다 — 가계부 앞 단계(만들기·전환·초대코드)는 끊고, 그 밖의 단계와 수정 창은
// 남아 다음 말을 기다린다. 이름·가계부에 그 말이 남지 않는다. 완료 말은 확인을 연다(앞 단계는 새 확인이 대신한다 — 달 완료 말과 같다).
{
  const FLOWS = [
    ["이름 설정", ["이름설정"], "member_alias/name", "member_alias/name"],
    ["가계부 만들기(이름 단계)", ["가계부만들기", "직접 입력"], "create_household/name", "-/-"],
    ["가계부 만들기(이름 확인)", ["가계부 만들기 여름 여행"], "create_household/confirm_name", "-/-"],
    ["예산 설정", ["예산설정"], "budget_setup/root", "budget_setup/root"],
    ["가계부 전환", ["가계부전환"], "household_choice/choose", "-/-"],
    ["초대코드 참여", ["초대코드참여"], "join_household/code", "-/-"],
    ["열린 수정 창", ["오늘 기록", "수정 01번"], "-/- · 수정 01번", "-/- · 수정 01번"],
  ];
  const kept = (fx) => ({
    aliases: JSON.stringify(fx.db.accountbook_settings.filter((row) => String(row.key).startsWith("member_aliases:")).map((row) => row.value)),
    households: fx.db.households.map((row) => String(row.name || "")).sort().join("|"),
    transactions: fx.db.transactions.map((row) => `${row.type} ${Number(row.amount)} ${row.transaction_date} ${row.memo}`).join(" | "),
  });
  const play = async (opens, word) => {
    let out = null;
    await scene(`F ${opens.join("·") || "단계 없음"} → ${word}`, P_TODAY, async (fx) => {
      const room = hex("flow-room"), A = hex("flow-a");
      await say(fx, "점심 12000", { user: A, room });
      for (const open of opens) await say(fx, open, { user: A, room });
      const opened = flowOf(fx, A);
      const reply = await say(fx, word, { user: A, room });
      out = { opened, reply, after: flowOf(fx, A), kept: kept(fx) };
    });
    return out;
  };
  const bare = await play([], "정산 7/14~7/15"), bareDone = await play([], "7/14~15 정산 완료");
  await check(() => {
    ok(bare.reply.first.startsWith("📊 2026-07-14~07-15 정산\n이 기간 쓴 돈은 12,000원이에요. 아직 혼자 쓰고 있어요."), `F 비교 — 단계 없이 보낸 기간 정산(${oneLine(bare.reply.first).slice(0, 80)})`);
    ok(bareDone.reply.first.startsWith("🧾 7월 14일~15일 지출을 정산 완료로 표시할까요?") && bareDone.after === "settle_month/confirm", `F 비교 — 단계 없이 보낸 완료 말(${oneLine(bareDone.reply.first).slice(0, 60)} · ${bareDone.after})`);
  }, "F bare");
  for (const [name, opens, openedFlow, afterFlow] of FLOWS) {
    const range = await play(opens, "정산 7/14~7/15"), peer = await play(opens, "이번 달 미정산 내역"), done = await play(opens, "7/14~15 정산 완료");
    await check(() => {
      eq(range.opened, openedFlow, `F ${name} 단계가 열린다`);
      eq(range.reply.json, bare.reply.json, `F ${name} 단계에 보낸 ‘정산 7/14~7/15’ 의 답 = 단계가 없을 때의 답(글자까지)`);
      eq(range.after, peer.after, `F ${name} 단계 뒤의 상태 = 같은 단계에 ‘이번 달 미정산 내역’ 을 보낸 뒤(${range.after})`);
      // 그 상태는 단계마다 정해져 있다 — 가계부 앞 단계는 닫히고 그 밖은 그대로다. 기간 말을 단계 값으로 받아 다음 단계로 가지 않는다(Codex 처음 검토·재검토 검사).
      eq(range.after, afterFlow, `F ${name} 단계 뒤의 상태`);
      eq([range.reply.txWrites, done.reply.txWrites], [0, 0], `F ${name} 단계의 기간 말은 기록을 쓰지 않는다`);
      ok(!/7\/14|7\/15/.test(`${range.kept.aliases} ${range.kept.households} ${done.kept.aliases} ${done.kept.households}`), `F ${name} 단계의 기간 말이 내 이름·가계부 이름으로 남지 않는다(${range.kept.households})`);
      // 열린 수정 창은 확인을 열 때 닫고 그렇다고 알린다(V22.9.173 K-6 — 달 완료 말과 같다).
      const closedEdit = openedFlow.includes("수정 01번") ? bareDone.reply.json.replace("기록과 낸 사람은 그대로예요.", "기록과 낸 사람은 그대로예요.\\n열려 있던 01번 수정은 닫았어요.") : bareDone.reply.json;
      eq(done.reply.json, closedEdit, `F ${name} 단계에 보낸 완료 말의 답 = 단계가 없을 때(확인을 연다)`);
      eq(done.after, "settle_month/confirm", `F ${name} 단계에 보낸 완료 말 뒤에는 그 확인이 열려 있다(직접 — Codex 처음 검토 검사 P2)`);
    }, `F ${name}`);
  }
}
// 예산 금액 단계에 여러 줄로 보낸 기간 말(Codex 처음 검토 P2-5): 한 줄로 보낸 같은 말과 답·남는 단계가 같다(예전에는 여러 줄이면 예산 금액 되묻기였다).
// 기록 여러 줄은 앞 판 그대로 예산 금액 되묻기다.
{
  const budget = async (word) => {
    let out = null;
    await scene(`F 예산 금액 단계 → ${oneLine(word)}`, P_TODAY, async (fx) => {
      await say(fx, "예산설정");
      await say(fx, "전체 월 예산");
      const opened = flowOf(fx, BIN);
      const reply = await say(fx, word);
      out = { opened, reply, after: flowOf(fx, BIN) };
    });
    return out;
  };
  const one = await budget("정산 7/4~7/7"), two = await budget("정산\n7/4~7/7"), doneOne = await budget("7/4~7 정산 완료"), doneTwo = await budget("7/4~7\n정산 완료");
  const records = await budget("점심 12000\n저녁 30000"), short = await budget("정산\n7/4~7");
  await check(() => {
    eq(one.opened, "budget_setup/amount", "F 예산 금액 단계가 열린다");
    eq([one.after, two.after], ["budget_setup/amount", "budget_setup/amount"], "F 예산 금액 단계에 보낸 기간 정산 말 뒤에도 그 단계가 남는다(한 줄·여러 줄 — 직접)");
    ok(one.reply.first.startsWith("📊 2026-07-04~07-07 정산\n이 기간 함께 쓴 돈 220,000원을") && one.reply.txWrites === 0, `F 예산 금액 단계의 기간 정산 말(${oneLine(one.reply.first).slice(0, 60)})`);
    eq([two.reply.json, two.after], [one.reply.json, one.after], "F 여러 줄로 보낸 기간 정산 말 = 한 줄로 보낸 것(답·남는 단계)");
    eq([short.reply.json, short.after, short.reply.txWrites], [one.reply.json, "budget_setup/amount", 0], "F 여러 줄로 보낸 짧은 꼴(‘정산⏎7/4~7’)도 같은 답 — 기록을 쓰지 않고 예산 금액 단계가 남는다");
    eq([two.reply.txWrites, doneOne.reply.txWrites, doneTwo.reply.txWrites], [0, 0, 0], "F 예산 금액 단계의 기간 말은 기록을 쓰지 않는다");
    ok(doneOne.reply.first.startsWith("🧾 7월 4일~7일 지출을 정산 완료로 표시할까요?") && doneOne.after === "settle_month/confirm", `F 예산 금액 단계의 기간 완료 말(${doneOne.after})`);
    eq([doneTwo.reply.json, doneTwo.after], [doneOne.reply.json, doneOne.after], "F 여러 줄로 보낸 기간 완료 말 = 한 줄로 보낸 것");
    ok(records.reply.first.startsWith("예산 금액을 묻는 중이라 아직 저장하지 않았어요.") && records.reply.txWrites === 0 && records.after === "-/-", `F 기록 여러 줄은 앞 판 그대로 예산 금액 되묻기(${records.after})`);
  }, "F budget amount multi-line");
}

// ── S. 운영 변수 ────────────────────────────────────────────────────
await scene("S 끄는 변수", P_TODAY, async (fx) => {
  for (const value of ["1", "true", "ON", " yes "]) {
    fx.env.KAKAO_RANGE_SETTLE_DISABLED = value;
    for (const text of ["정산 7/4~7/7", "7/4~7 정산 완료", "정산 6/1~7/9"]) {
      const r = await say(fx, text);
      eq([r.text, r.txWrites, r.metric, marksOf(fx, "2026-07")], [monthGuide(6), 0, "SETTLEMENT/clarify", []], `S 변수 ${JSON.stringify(value)} — ‘${text}’ 는 예전 달 안내`);
    }
    const guide = await say(fx, "지난주 정산");
    eq(guide.text, monthGuide(6), `S 변수 ${JSON.stringify(value)} — 달 안내에 기간 줄 없음`);
  }
  for (const value of ["0", "no", "", "off"]) {
    fx.env.KAKAO_RANGE_SETTLE_DISABLED = value;
    const r = await say(fx, "정산 7/4~7/7");
    eq(r.text, RANGE_74_77, `S 변수 ${JSON.stringify(value)} 는 켜짐`);
  }
  delete fx.env.KAKAO_RANGE_SETTLE_DISABLED;
  eq(SIMPLE.kakaoRangeSettleOnV229178({}), true, "S 변수가 없으면 켜짐");
  // 켜 둔 동안 해 둔 기간 완료 표시는 끈 뒤에도 달 정산에서 빠진 채로 남고, 기간의 되돌리는 말과 ‘정산 완료 되돌리기’ 는 그대로 된다(문서에 적은 대로).
  // 끈 뒤에는 권하는 정산 말이 달 말이고, 기간 되돌리기는 달 정산(SETTLEMENT)으로 센다.
  for (const word of ["7/4~7 되돌리기", "정산 완료 되돌리기"]) {
    const ask = await say(fx, "7/4~7 정산 완료");
    await say(fx, ask.messages[0]);
    fx.env.KAKAO_RANGE_SETTLE_DISABLED = "1";
    const month = await say(fx, "정산");
    ok(month.text.includes("정산 완료한 2건 · 220,000원은 빼고 계산했어요."), `S 끈 뒤에도 표시한 기간은 달 정산에서 빠진다(${word} 앞)`);
    const back = await say(fx, word);
    eq([back.text, back.labels, back.metric, marksOf(fx, "2026-07")], ["↩️ 7월 4일~7일 정산 완료 표시 2건을 되돌렸어요.\n그 지출은 다시 정산에 들어가요.", ["정산"], "SETTLEMENT/ok", []], `S 끈 뒤에도 ‘${word}’ 는 된다`);
    delete fx.env.KAKAO_RANGE_SETTLE_DISABLED;
  }
});

// ── U. 기록 말은 그대로 ─────────────────────────────────────────────
// 날짜·금액이 든 기록 말의 해석 결과(구분·금액·날짜 — 앞 판 82ddab4f 에서 같은 시계로 잰 값). 이 판은 해석기를 바꾸지 않았다.
const PARSE_PIN = [
  ["7/4 점심 12000", [["expense", 12000, "2026-07-04"]]],
  ["점심 12000 7/4", [["expense", 12000, "2026-07-04"]]],
  ["7.4 커피 4500", [["expense", 4500, "2026-07-04"]]],
  ["7월 4일 숙소 200000", [["expense", 200000, "2026-07-04"]]],
];
const parsed = (list) => (Array.isArray(list) ? list : []).map((item) => [item.type, item.amount, item.transaction_date || item.date || ""]);
await withClock(P_TODAY, async () => {
  for (const [text, want] of PARSE_PIN) await check(() => eq(parsed(PARSER.parseMultipleTransactions(text, {})), want, `U 해석 결과 ‘${text}’ 는 앞 판 그대로`), `U parse pin ${text}`);
});
await scene("U 기록 길", P_TODAY, async (fx) => {
  for (const text of ["정산 7/4~7", "정산 7/4~7/7", "7/4~7 정산 완료", "정산 12/20~22", "7/4~7 되돌리기", "7/4~7 2건 표시", "11/30~12/31 표시", "7/4 7 2건 표시하기"]) {
    const r = await say(fx, text);
    eq(r.txWrites, 0, `U ‘${text}’ 는 기록 표에 쓰지 않는다`);
  }
  const record = await say(fx, "7/4 점심 12000");
  // V22.9.179(답 줄이기): 끝의 ‘(2026-07-04)’ 대신 오늘이 아닌 날짜를 줄 머리에 ‘7월 4일 ’ 로 적고, 지난 날짜라 안내 줄의 명령에도 그 날짜가 붙는다.
  ok(record.txWrites === 1 && /^7월 4일 \d{2}번 점심 · 12,000원 · .*💸 지출 저장했어요/.test(record.text) && /👉 7월 4일 수정 \d{2}번 · 7월 4일 삭제 \d{2}번/.test(record.text) && !record.text.includes("2026-07-04"), `U 날짜가 든 기록은 예전처럼 저장(${oneLine(record.text).slice(0, 80)})`);
  // ‘기록’ 을 앞에 붙인 기간 완료 말은 달 말(‘기록 7월 정산 완료’ — 앞 판 그대로 그 달 확인을 연다)처럼 그 기간 확인을 연다(Codex 처음 검토 P2-4 — 달 말과 같아 그대로 둔다).
  const recordDone = await say(fx, "기록 7/4~7 정산 완료"), recordMonth = await say(fx, "기록 7월 정산 완료");
  ok(recordDone.first.startsWith("🧾 7월 4일~7일 지출을 정산 완료로 표시할까요?") && recordMonth.first.startsWith("🧾 이번 달 지출을 정산 완료로 표시할까요?") && recordDone.txWrites + recordMonth.txWrites === 0,
    `U ‘기록’ 을 붙인 완료 말은 달 말과 같은 길(${oneLine(recordDone.first).slice(0, 30)} · ${oneLine(recordMonth.first).slice(0, 30)})`);
});

// ── E. 되돌리기 줄 ──────────────────────────────────────────────────
await check(() => {
  const at = new Date(Date.now() - 60000).toISOString();
  const line = (extra) => JSON.stringify({ v: 1, kind: "settle", month: "2026-07", at, n: 2, sum: 220000, ids: ["a", "b"], ...extra });
  eq(MARKS.parseBulkUndoV229173(line({ range: "2026-07-04~2026-07-07" }))?.range, "2026-07-04~2026-07-07", "E 기간을 담은 되돌리기 줄");
  ok(!("range" in (MARKS.parseBulkUndoV229173(line({})) || {})), "E 기간 없는 줄은 앞 판 그대로(range 없음)");
  const bad = [
    line({ range: "2026-06-30~2026-07-05" }), line({ range: "2026-07-04~2026-07-40" }), line({ range: "2026-07-04~2026-08-05" }), line({ range: "2026-07-07~2026-07-04" }),
    line({ range: "7/4~7/7" }), line({ range: 1 }), line({ range: "" }), line({ kind: "payer", to: "user-bin", range: "2026-07-04~2026-07-07" }),
    line({ range: ["2026-07-04~2026-07-07"] }), line({ range: { toString: null } }), line({ range: null }), // 글이 아닌 값(Codex 처음 검토 P2-10 — 배열은 예전에 글로 바뀌어 받혔다)
  ];
  eq(bad.map((value) => MARKS.parseBulkUndoV229173(value)), bad.map(() => null), "E 기간이 꼴에 맞지 않거나 시작 달이 아니면 그 줄을 쓰지 않는다");
}, "E undo lines");

// ── V. 문서·소스 ────────────────────────────────────────────────────
const MIN_BUTTONS = 450; // 두 모드에서 잰 수(500개 넘음)보다 조금 낮게 — 장면이 줄면 이 수가 먼저 알린다
await check(() => {
  const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const config = read("docs/OPERATIONS_CONFIG.md");
  ok(config.includes("`KAKAO_RANGE_SETTLE_DISABLED`(V22.9.178, 선택 — 없으면 켜짐)") && config.includes("`KAKAO_INVITE_BUTTON_DISABLED`·`KAKAO_RETURN_HINTS_DISABLED`·`KAKAO_RANGE_SETTLE_DISABLED`"), "V 운영 변수 문서(설명·목록)");
  ok(["그 기간의 되돌리는 말 ‘12/20~22 되돌리기’", "마지막 한 일 하나만 되돌린다", "시작 날이 오늘이나 그 앞이어야 한다", "끈 뒤에는 열려 있던 기간 확인도 승인하지 않는다", "기간의 되돌리는 말과 ‘정산 완료 되돌리기’ 는 그대로 된다", "물은 지 5분 안에 물음표 없는 ‘네’ 로만 승인한다"].every((part) => config.includes(part)),
    "V 운영 변수 문서 — 되돌리는 말·마지막 한 일·시작 날·끈 뒤의 확인(Codex 처음 검토 P3)·단추 없는 승인(재검토 P3)");
  const files = fs.readdirSync(new URL("../src/modules/", import.meta.url), { recursive: true }).filter((name) => String(name).endsWith(".js")).map((name) => `src/modules/${String(name).replace(/\\/g, "/")}`);
  const using = (needle) => files.filter((file) => read(file).includes(needle)).sort();
  eq(using("KAKAO_RANGE_SETTLE_DISABLED"), ["src/modules/kakao/simple-commands.js", "src/modules/kakao/skill-handler.js"], "V 변수 이름을 적은 곳(읽는 곳과 그 설명·달 안내의 주석)");
  eq(using("env?.KAKAO_RANGE_SETTLE_DISABLED"), ["src/modules/kakao/simple-commands.js"], "V 변수를 읽는 곳은 한 군데");
  eq(using("\"SETTLEMENT_RANGE\""), ["src/modules/kakao/settle-commands-v229173.js", "src/modules/kakao/skill-handler.js", "src/modules/runtime/ops-telemetry.js"], "V 새 의도 이름을 쓰는 곳(처리기·지표 이름·허용 목록)");
  ok(/"SETTLEMENT", "SETTLEMENT_RANGE", "SUMMARY"/.test(read("src/modules/runtime/ops-telemetry.js")), "V 관제 줄 허용 목록에 새 이름");
  ok(SEEN_REPLIES.length > 200 && !SEEN_REPLIES.some((text) => text.includes("무료")), `V 이 검사가 받은 답 ${SEEN_REPLIES.length}개에 ‘무료’ 가 없다`);
  const odd = [...new Set(BUTTONS_SEEN.filter(([label, message]) => label !== message).map(([label, message]) => `${label} → ${message}`))];
  ok(BUTTONS_SEEN.length > MIN_BUTTONS && !odd.length, `V 받은 말 단추 ${BUTTONS_SEEN.length}개는 모두 보내는 말이 이름표와 같다 — 이름표나 손으로 쓴 단추 글로 누른 걸음도 응답의 보내는 말을 보낸 것과 같다(Codex 재검토 검사 P2)${odd.length ? ` · 다름: ${odd.slice(0, 5).join(" · ")}` : ""}`);
  ok(!files.filter((file) => file.startsWith("src/modules/client/") || file.startsWith("src/modules/nlu/")).some((file) => read(file).includes("V229178")), "V 웹·공용 해석기(client·nlu) 파일에는 이 판의 표시가 없다(해석기를 바꾸지 않았다)");
}, "V docs and source");

if (failures.length) {
  console.error(`FAIL: ${TITLE} [${MODE}] — ${failures.length} of ${checks} checks`);
  for (const item of failures) console.error(` - ${item}`);
  process.exit(1);
}
console.log(`PASS: ${TITLE} [${MODE}] — 받는 말·정산 답·정산 완료와 되돌리기·끄는 운영 변수·관제 줄 이름·기록 길·문서 (${checks} checks)`);
