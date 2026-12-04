// 카카오 결함 고침 검사(2026-12-05 제보 점검 1절 — K1·K2a·K2b·K2c·K2e·K3·K4·K5·K6·N1·N3). 모두 되묻기·안내 쪽으로 좁게 고쳤고 금액·날짜 읽기는 넓히지 않았다.
//  K2a 예산 금액·확인 단계의 강한 기록(‘식비로 90만원’)은 저장하지 않고 되묻는다 — [전체 예산 90만원으로]·[지출로 기록]·[취소]. 앞에 ‘지출’·‘수입’ 을 붙인 말은 저장한다.
//      여러 건·여러 줄은 흐름을 닫고 다시 보내 달라고 한다. 확인 단계였으면 금액 단계로 되돌린다(단추 글이 그 흐름의 금액 답이 된다).
//  K2b 흐름이 열린 채 기록을 저장하면 흐름을 닫고 답 끝에 ‘예산 설정은 멈췄어요 …’ 한 줄. 금액 단계의 수가 없는 말은 실패로 세지 않고 흐름을 닫은 뒤 원래 처리로.
//  K2c 여러 건 저장 답이 6건을 넘으면 ‘외 N건은 ‘오늘기록’에서 볼 수 있어요.’(구성원 ‘기록만’ 안내 변형도). K2e 남은 예산 물음 고정 꼴.
//  K1 ‘이번 주 기록’·‘지난달 내역 보여줘’·‘주간 기록’·‘주간 요약’ → 그 기간 요약, 하루 목록의 ‘보여줘·알려줘’ 꼬리. 금액이 든 말은 명령이 아니다.
//  K3 ① 1:1 에서 고른 가계부가 없을 때 활성 가계부 하나·소유자·단톡방 흔적 없음·초대·연결 명령 아님이면 묻지 않고 고른다(첫 기록은 그 가계부에).
//     ② 그 밖에는 기록으로 읽히는 말에 ‘아직 저장하지 않았어요 …’ 와 선택 목록 — 어느 가계부에도 쓰지 않는다. 보안 행렬은 저장된 행의 가계부까지 본다.
//  K4 준 사람(이·가·께서) + ‘나한테’ 류 + 보냈·입금했·송금했·이체했 → 수입·지출 되묻기. K5 내 계좌 사이 이체 → 지출로 넣지 않고 안내. K6 ‘만삼천 이백원’ 갈림 → 숫자로 되묻기.
//  N1 되묻는 답의 결과 머리(x-accountbook-nlu-result)는 clarify. N3 예산 첫 단계의 ‘분류별 예산’ = ‘카테고리별 예산’(정확한 말만).
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-04(금) 12:00 KST — 이번 주 11-30~12-06. 판 이름 글자는 적지 않는다.
// 바탕 코드(이 고침 전)에서는 BLOCK·FIX 단언이 실패한다. KEEP 은 바탕 코드도 같게 답하고 저장한다 — 지나치게 막지 않는지 지키는 단언이다.
import crypto from "node:crypto";
import { app, BASE, counter, fixture, intercept, putSetting, withClock, withoutRoomMention } from "./lib-audit-v22934.mjs";

const TODAY = "2026-12-04";
const SECRET = "validate-v229159-kakao-fixes-secret";
const BIN = "kakao_login:2265"; // 픽스처 user-bin(가계부 둘: house-home·house-trip 소유자)
const WIFI = "kakao_login:2266"; // 픽스처 user-wifi(house-home 구성원 하나뿐)
const hex = (label) => crypto.createHash("sha256").update(`v229159-kakao-fixes-${label}`).digest("hex");
const { ok, eq, done } = counter("카카오 결함 고침(예산 흐름의 기록·흐름 닫기·여러 건 줄·남은 예산 물음·주·달 기록·가계부 하나 1:1·받은 돈 방향·내 계좌 이체·한글 금액 갈림·되묻기 결과·분류별 예산) 검사 통과");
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
async function say(fx, utterance, { user = BIN, room = "", appUserId = "" } = {}) {
  clearGuards();
  globalThis.__AB_QA_FIXED_NOW_MS += 60_000;
  const jobs = [];
  const response = await app.fetch(new Request(`${BASE}/skill`, {
    method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
    body: JSON.stringify(payloadFor(room ? `@말해가계부 ${utterance}` : utterance, { user, room, appUserId })),
  }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const raw = await response.text();
  for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (_) {}
  // 1:1 은 바로가기(quickReplies), 단톡방은 같은 단추가 textCard 세로 버튼으로 나간다(보낼 글이 14자 안이면 이름 = 보낼 글). 단톡방 답의 봇 부르기·끝 한 줄은 뗀다.
  const buttons = (parsed?.template?.outputs || []).flatMap((o) => o?.textCard?.buttons || []);
  const replies = [...(parsed?.template?.quickReplies || []), ...buttons];
  return {
    text: parsed ? (room ? withoutRoomMention(textOf(parsed)) : textOf(parsed)) : raw.slice(0, 300),
    buttons: replies.map((q) => `${q.label}→${q.action === "mention" ? "(봇 부르기)" : q.messageText ?? q.webLinkUrl ?? ""}`),
    result: response.headers.get("x-accountbook-nlu-result") || "",
  };
}
const view = (r) => `${r.household_id}|${String(r.transaction_date)}|${Number(r.amount)}|${r.type === "income" ? "i" : "e"}`;
const added = (fx, before) => fx.db.transactions.filter((r) => !before.has(r.id)).map(view);
const ids = (fx) => new Set(fx.db.transactions.map((r) => r.id));
const dropAdded = (fx, before) => { for (let i = fx.db.transactions.length - 1; i >= 0; i -= 1) if (!before.has(fx.db.transactions[i].id)) fx.db.transactions.splice(i, 1); };
const settingOf = (fx, key) => fx.db.accountbook_settings.find((r) => r.key === key)?.value;
const DIRECT = "qlxxgc"; // 1:1 흐름 열쇠의 끝(stableShortHash("direct"))
const flowOf = (fx, userId, room = false) => {
  const row = fx.db.accountbook_settings.find((r) => r.key.startsWith(`kakao_flow_v215:${userId}:`) && (room ? !r.key.endsWith(`:${DIRECT}`) : r.key.endsWith(`:${DIRECT}`)));
  try { const value = JSON.parse(row?.value || "{}"); return value.flow ? value : null; } catch (_) { return null; }
};
const selectionOf = (fx, userId) => settingOf(fx, `kakao_selected_household_v2251:${userId}`);
const scene = (task, { selectBin = true } = {}) => withClock(TODAY, () => fixture(async (fx) => {
  resetIsolateState();
  fx.env.KAKAO_SKILL_SECRET = SECRET;
  if (selectBin) putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  try { return await task(fx); } finally { resetIsolateState(); }
}));
// 웹에서 먼저 가입해 개인 가계부 하나(소유자)를 둔 사람 — 봇 1:1 은 appUserId 로 같은 계정(K3 재현과 같은 꼴).
const addWebUser = (fx, n, { role = "owner", name = "내 가계부" } = {}) => {
  const id = `user-web${n}`, householdId = `house-web${n}`;
  fx.db.users.push({ id, kakao_user_key: `kakao_login:${n}`, nickname: "웹사용자", created_at: "2026-12-01T00:00:00.000Z" });
  fx.db.households.push({ id: householdId, name, invite_code: `W${n}X`, created_at: "2026-12-01T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: householdId, user_id: id, role, created_at: "2026-12-01T00:00:00.000Z" });
  return { id, householdId, who: { user: hex(`bot-${n}`), appUserId: String(n) } };
};

const TEXT = {
  budgetAsk: (scope, won, typed, type = "지출") => `예산 금액을 묻는 중이라 아직 저장하지 않았어요.\n예산이면 ‘${scope} 예산 ${won}’처럼 보내 주세요.\n${type === "지출" ? "쓴" : "들어온"} 돈 기록이면 ‘${type} ${typed}’처럼 앞에 ‘${type}’을 붙여 보내 주세요.`,
  budgetAskMany: "예산 금액을 묻는 중이라 아직 저장하지 않았어요. 예산 설정은 멈췄어요.\n예산이면 ‘식비 예산 30만원’처럼 한 줄에 하나씩 보내 주세요.\n기록이면 같은 내용을 다시 보내 주세요.",
  flowStopped: "\n\n예산 설정은 멈췄어요. 다시 하려면 ‘예산설정’을 보내 주세요.",
  amountRetry: "금액을 확인하지 못했어요.\n예: 50만원",
  notSaved: "아직 저장하지 않았어요. 아래에서 가계부를 고른 뒤 다시 보내 주세요.",
  choiceTitle: "카카오 챗봇 계정에서 사용할 가계부를 선택해 주세요.",
  choiceNotFound: "가계부를 찾지 못했어요. 아래에서 눌러 골라 주세요.",
  typeAsk: (s) => `수입인지 지출인지 헷갈려서 아직 저장하지 않았어요.\n쓴 돈이면 ‘지출 ${s}’, 들어온 돈이면 ‘수입 ${s}’처럼 앞에 구분을 붙여 다시 보내 주세요.`,
  ownTransfer: (won) => `내 계좌 사이에서 옮긴 돈으로 보여서 지출로 넣지 않았어요.\n지출이면 쓴 곳을 적어 다시 보내 주세요.\n예: 관리비 ${won} 이체`,
  split: (quote, a, b, example, many = false) => `‘${quote}’ 부분이 두 금액(${a}원·${b}원)으로 나뉘어 읽혀서 저장하지 않았어요.\n${many ? "한 금액이면 그 줄의 금액을 숫자로 고쳐 전체를 다시 보내 주세요." : "한 금액이면 숫자로 다시 보내 주세요."}\n예: ${example}`,
  summaryUnreadable: (rest) => `요약할 기간을 읽지 못했어요: ‘${rest}’.\n이렇게 보내 주세요: 이번 달 요약 · 지난달 요약 · 9월 요약 · 어제 요약 · 이번 주 요약`,
  budgetStatus: "💰 2026-12 예산 현황",
};
const ONE = ["오늘기록→오늘기록"];

// ── 1. K4·K5·K6: 저장 직전 안전망(1:1·단톡방). [말, 답 글, 1:1 단추, 단톡방 단추(없으면 1:1 과 같음)] ─────────────────────────────────────────────
const TYPE_ROOM = ["기록하기→(봇 부르기)"]; // 보낼 글이 14자를 넘는 지출·수입 단추는 단톡방에 내지 않고 봇 부르기 단추를 단다(V22.9.127)
const BLOCK = [
  // K4 받은 돈 방향(바탕 코드: 지출 50,000원 저장)
  ["친구가 나한테 5만원 보냈어", TEXT.typeAsk("친구가 나한테 5만원 보냈어"), ["지출로 기록→지출 친구가 나한테 5만원 보냈어", "수입으로 기록→수입 친구가 나한테 5만원 보냈어"], TYPE_ROOM],
  ["친구가 나한테 5만원 입금했어", TEXT.typeAsk("친구가 나한테 5만원 입금했어"), ["지출로 기록→지출 친구가 나한테 5만원 입금했어", "수입으로 기록→수입 친구가 나한테 5만원 입금했어"], TYPE_ROOM],
  ["엄마께서 제게 10만원 송금했어요", TEXT.typeAsk("엄마께서 제게 10만원 송금했어요"), ["지출로 기록→지출 엄마께서 제게 10만원 송금했어요", "수입으로 기록→수입 엄마께서 제게 10만원 송금했어요"], TYPE_ROOM],
  ["동생이 저한테 3만원 이체했어", TEXT.typeAsk("동생이 저한테 3만원 이체했어"), ["지출로 기록→지출 동생이 저한테 3만원 이체했어", "수입으로 기록→수입 동생이 저한테 3만원 이체했어"], TYPE_ROOM],
  // K4 맺는 꼴 ‘보냄·송금함·이체함’(띄어 쓴 ‘송금 함’ 포함 — 바탕 코드: 지출 저장). ‘입금함’ 은 4차 E 가 이미 같은 되묻기를 한다(아래 겹침 검사).
  ["친구가 나한테 5만원 송금함", TEXT.typeAsk("친구가 나한테 5만원 송금함"), ["지출로 기록→지출 친구가 나한테 5만원 송금함", "수입으로 기록→수입 친구가 나한테 5만원 송금함"], TYPE_ROOM],
  ["엄마가 나한테 3만원 보냄", TEXT.typeAsk("엄마가 나한테 3만원 보냄"), ["지출로 기록→지출 엄마가 나한테 3만원 보냄", "수입으로 기록→수입 엄마가 나한테 3만원 보냄"], TYPE_ROOM],
  ["형이 나한테 2만원 이체함", TEXT.typeAsk("형이 나한테 2만원 이체함"), ["지출로 기록→지출 형이 나한테 2만원 이체함", "수입으로 기록→수입 형이 나한테 2만원 이체함"], TYPE_ROOM],
  ["친구가 나한테 5만원 송금 함", TEXT.typeAsk("친구가 나한테 5만원 송금 함"), ["지출로 기록→지출 친구가 나한테 5만원 송금 함", "수입으로 기록→수입 친구가 나한테 5만원 송금 함"], TYPE_ROOM],
  // K5 내 계좌 사이 이체(바탕 코드: 계좌이체 지출 저장)
  ["내 통장에서 내 다른 통장으로 50만원 이체했어", TEXT.ownTransfer("50만원"), ONE],
  ["통장 간 이체 30만원", TEXT.ownTransfer("30만원"), ONE],
  ["계좌간이체 30만원", TEXT.ownTransfer("30만원"), ONE],
  ["내 계좌로 50만원 옮김", TEXT.ownTransfer("50만원"), ONE],
  // K6 한글 금액 갈림(바탕 코드: 13,000원·200원 두 건 저장)
  ["택시 만삼천 이백원", TEXT.split("만삼천 이백원", "13,000", "200", "택시 13200원"), ["13,200원으로 기록→택시 13200원"], ["택시 13200원→택시 13200원"]],
  ["점심 만이천 오백원", TEXT.split("만이천 오백원", "12,000", "500", "점심 12500원"), ["12,500원으로 기록→점심 12500원"], ["점심 12500원→점심 12500원"]],
  ["택시 만삼천원 이백원", TEXT.split("만삼천원 이백원", "13,000", "200", "택시 13200원"), ["13,200원으로 기록→택시 13200원"], ["택시 13200원→택시 13200원"]],
  ["택시 만삼천 이백원\n커피 4500원", TEXT.split("만삼천 이백원", "13,000", "200", "택시 13200원", true), ONE],
];
// 지나치게 막지 않는다: [말, 저장되는 값(금액|i·e) 목록]. 바탕 코드와 같다.
const KEEP = [
  ["커피 4500원", ["4500|e"]], ["월세 50만원 이체", ["500000|e"]], ["용돈 10만원 이체", ["100000|i"]], ["엄마한테 10만원 이체", ["100000|e"]],
  ["적금 통장으로 50만원 이체", ["500000|e"]], ["친구한테 5만원 보냈어", ["50000|e"]], ["내가 친구한테 5만원 보냈어", ["50000|e"]], ["친구한테 5만원 받았어", ["50000|i"]],
  ["지출 친구가 나한테 5만원 보냈어", ["50000|e"]], ["수입 친구가 나한테 5만원 보냈어", ["50000|i"]], ["지출 내 계좌로 50만원 옮김", ["500000|e"]],
  ["택시 만삼천이백원", ["13200|e"]], ["커피 사천 오백원", ["4500|e"]], ["회비 삼만 오천원", ["35000|e"]], ["택시 만 삼천 이백원", ["13200|e"]],
  ["과일 오천 이천원", ["5000|e", "2000|e"]], ["점심 만원 커피 오천원", ["10000|e", "5000|e"]], ["택시 13200원", ["13200|e"]],
  // K4 맺는 꼴: 내가 보낸 말·받는 쪽이 나 아닌 말·‘보낼’ 은 예전처럼 지출. 앞에 구분을 붙인 말(되묻기 단추가 보내는 글)은 그 구분대로.
  ["내가 친구한테 5만원 보냄", ["50000|e"]], ["친구한테 5만원 송금함", ["50000|e"]], ["나한테 보낼 돈 5만원", ["50000|e"]], ["수입 엄마가 나한테 3만원 보냄", ["30000|i"]],
  // 4차 E 와 겹치지 않는다: 4차 E 가 일부러 받지 않은 ‘입금함’ 말(준 사람과 준 말 사이에 이음꼴)은 이 판정도 보지 않는다(‘입금함’ 을 넣지 않은 까닭).
  ["친구가 급하다고 해서 나한테 5만원 입금함", ["50000|e"]],
];
for (const path of ["direct", "room"]) {
  await scene(async (fx) => {
    const room = path === "room" ? hex("guard-room") : "";
    if (room) await say(fx, "시작", { room });
    for (const [utterance, text, buttons, roomButtons] of BLOCK) {
      const before = ids(fx);
      const reply = await say(fx, utterance, { room });
      const label = `${path} BLOCK ‘${utterance.replace(/\n/g, "⏎")}’`;
      check(() => eq(reply.text, text, `${label} 답 글`), label);
      check(() => eq(JSON.stringify(reply.buttons), JSON.stringify(room ? (roomButtons || buttons) : buttons), `${label} 단추`), label);
      check(() => eq(reply.result, "clarify", `${label} 결과 머리 clarify(N1)`), label);
      check(() => eq(JSON.stringify(added(fx, before)), "[]", `${label} 저장하지 않는다`), label);
      dropAdded(fx, before); // (바탕 코드에서 저장된 줄이 뒤 KEEP 의 재전송 막기에 걸리지 않게 — 고친 코드에서는 지울 줄이 없다)
    }
    for (const [utterance, values] of KEEP) {
      const before = ids(fx);
      const reply = await say(fx, utterance, { room });
      const label = `${path} KEEP ‘${utterance}’`;
      check(() => eq(JSON.stringify(added(fx, before).map((v) => v.split("|").slice(2).join("|"))), JSON.stringify(values), `${label} 저장 값 (${reply.text.slice(0, 80)})`), label);
      check(() => eq(reply.result, "ok", `${label} 결과 머리 ok`), label);
      // 같은 금액·메모의 재전송 막기(‘커피 4500원’ 뒤 ‘커피 사천 오백원’ — 픽스처의 저장 시각은 실제 시계라 시계를 넘겨도 걸린다)에 걸리지 않게 방금 저장한 줄을 지운다.
      dropAdded(fx, before);
    }
    // 이미 있던 되묻기는 그대로다(V22.9.153 not_done).
    const before = ids(fx);
    const reply = await say(fx, "점심 9000원 결제 안 했어", { room });
    check(() => ok(reply.text.startsWith("‘결제 안 했어’ 부분이 아직 쓰거나 받지 않은 돈으로 보여서 기록하지 않았어요."), `${path} 결제 안 했어 되묻기 그대로`), `${path} not_done`);
    check(() => eq(JSON.stringify(added(fx, before)), "[]", `${path} 결제 안 했어 저장 안 함`), `${path} not_done`);
    // ‘…가 나한테 … 입금함’ 은 4차 E(V22.9.126)의 되묻기 그대로다 — 바탕 코드와 같은 답(K4 는 이 꼴을 받지 않는다).
    {
      const utterance = "친구가 나한테 5만원 입금함";
      const before = ids(fx);
      const reply = await say(fx, utterance, { room });
      check(() => eq(reply.text, TEXT.typeAsk(utterance), `${path} 입금함 = 4차 E 되묻기 그대로`), `${path} K4 입금함`);
      check(() => eq(JSON.stringify(added(fx, before)), "[]", `${path} 입금함 저장 안 함`), `${path} K4 입금함`);
      dropAdded(fx, before);
    }
  });
}

// ── 2. K1·K2e·N1: 주·달 기록 명령, 하루 목록 꼬리, 남은 예산 물음, 읽지 못한 기간 ─────────────────────────────────────────────────────────────
const PERIOD = [
  ["이번주 기록", "📊 이번 주 요약"], ["이번 주 기록 보여줘", "📊 이번 주 요약"], ["이번주기록", "📊 이번 주 요약"], ["이번주 내역", "📊 이번 주 요약"],
  ["이번주 목록 알려줘", "📊 이번 주 요약"], ["이번주 기록보기", "📊 이번 주 요약"], ["지난주 기록", "📊 지난 주 요약"], ["지난 주 내역 보여줘", "📊 지난 주 요약"],
  ["지지난주 기록", "📊 지지난 주 요약"], ["저번주 기록", "📊 지난 주 요약"], ["주간 기록", "📊 이번 주 요약"], ["주간 요약", "📊 이번 주 요약"], ["주간요약", "📊 이번 주 요약"],
  ["이번달 기록", "📊 이번 달 요약"], ["이번 달 내역 보여줘", "📊 이번 달 요약"], ["이번달 목록", "📊 이번 달 요약"],
  ["지난달 기록", "📊 11월 요약"], ["지난 달 내역 알려줘", "📊 11월 요약"], ["지지난달 기록", "📊 10월 요약"],
  ["어제 기록 보여줘", "🧾 2026-12-03 기록"], ["오늘 기록 알려줘", "🧾 2026-12-04 기록"], ["어제기록보여줘", "🧾 2026-12-03 기록"], ["어제 내역 알려줘", "🧾 2026-12-03 기록"],
];
const BUDGET_ASK = ["이번달 얼마 남았어", "이번 달 얼마 남았어", "이번달 얼마남았나", "얼마 남았나", "얼마남았나?", "남은 돈 알려줘", "남은예산 알려줘", "잔액", "잔액 알려줘"];
for (const path of ["direct", "room"]) {
  await scene(async (fx) => {
    const room = path === "room" ? hex("period-room") : "";
    if (room) await say(fx, "시작", { room });
    for (const turn of ["어제 커피 4500원", "택시 12000원", "11월 30일 점심 9000원"]) await say(fx, turn, { room });
    for (const [utterance, head] of PERIOD) {
      const before = ids(fx);
      const reply = await say(fx, utterance, { room });
      const label = `${path} K1 ‘${utterance}’`;
      check(() => ok(reply.text.startsWith(head), `${label} → ${head} (받은 답: ${reply.text.slice(0, 60)})`), label);
      check(() => eq(reply.result, "ok", `${label} 결과 머리 ok`), label);
      check(() => eq(JSON.stringify(added(fx, before)), "[]", `${label} 저장하지 않는다`), label);
    }
    // 금액이 든 말은 주·달 기록 명령이 아니다(요약으로 답하지 않는다).
    const withAmount = await say(fx, "이번주 기록 5000원", { room });
    check(() => ok(!withAmount.text.startsWith("📊"), `${path} K1 금액이 든 말은 명령이 아니다 (${withAmount.text.slice(0, 50)})`), `${path} K1 amount`);
    await say(fx, "전체 예산 100만원", { room });
    for (const utterance of BUDGET_ASK) {
      const reply = await say(fx, utterance, { room });
      check(() => ok(reply.text.startsWith(TEXT.budgetStatus), `${path} K2e ‘${utterance}’ → 예산 현황 (받은 답: ${reply.text.slice(0, 50)})`), `${path} K2e ${utterance}`);
    }
    // 오타 꼴은 넓게 잡지 않는다(예전 그대로 못 알아들음).
    const typo = await say(fx, "얼마남앗나 알려줘야지?", { room });
    check(() => eq(typo.result, "fallback", `${path} K2e 오타 꼴은 그대로 fallback`), `${path} K2e typo`);
    // N1: 읽지 못한 기간은 되묻기(clarify).
    const unreadable = await say(fx, "작년 요약", { room });
    check(() => eq(unreadable.text, TEXT.summaryUnreadable("작년"), `${path} N1 읽지 못한 기간 답`), `${path} N1 summary`);
    check(() => eq(unreadable.result, "clarify", `${path} N1 읽지 못한 기간 결과 머리 clarify`), `${path} N1 summary`);
  });
}

// ── 3. K2a·K2b·N1·N3: 예산 설정 흐름(1:1·단톡방) ────────────────────────────────────────────────────────────────────────────────────────
const ROOM_USER = hex("budget-room-user");
for (const path of ["direct", "room"]) {
  const room = path === "room" ? hex("budget-room") : "";
  const who = room ? { user: ROOM_USER, room } : {};
  const userId = (fx) => (room ? fx.db.users.find((u) => u.kakao_user_key === ROOM_USER)?.id : "user-bin");
  const hh = (fx) => (room ? fx.db.transactions.find((r) => r.memo === "준비")?.household_id : "house-home");
  const open = async (fx, root = "전체 월 예산") => { await say(fx, "예산설정", who); return say(fx, root, who); };
  const prep = async (fx) => { if (room) await say(fx, "준비 1000원", who); };
  const p = (s) => `${path} ${s}`;

  // K2a 금액 단계: 강한 기록 셋은 저장하지 않고 되묻는다. 흐름은 금액 단계 그대로(시도 수도 그대로).
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    for (const utterance of ["식비로 90만원", "식비 90만원", "전체 90만원", "점심 9000원", ...(room ? ["월 90만원"] : [])]) { // 단톡방은 강한 기록이 아닌 기록(‘월 90만원’)도 흐름보다 먼저 저장하던 말이다(1:1 은 흐름이 금액으로 받는다)
      const before = ids(fx);
      const reply = await say(fx, utterance, who);
      const amount = utterance === "점심 9000원" ? "9000원" : "90만원";
      check(() => eq(reply.text, TEXT.budgetAsk("전체", amount, utterance), p(`K2a ‘${utterance}’ 답 글`)), p(`K2a ${utterance}`));
      const sendLabel = (text) => (room ? `${text}→${text}` : null);
      const expected = room ? [sendLabel(`전체 예산 ${amount}`), sendLabel(`지출 ${utterance}`), sendLabel("취소")]
        : [`전체 예산 ${amount}으로→전체 예산 ${amount}`, `지출로 기록→지출 ${utterance}`, "취소→취소"];
      check(() => eq(JSON.stringify(reply.buttons), JSON.stringify(expected), p(`K2a ‘${utterance}’ 단추`)), p(`K2a ${utterance}`));
      check(() => eq(reply.result, "clarify", p(`K2a ‘${utterance}’ 결과 머리 clarify`)), p(`K2a ${utterance}`));
      check(() => eq(JSON.stringify(added(fx, before)), "[]", p(`K2a ‘${utterance}’ 저장하지 않는다`)), p(`K2a ${utterance}`));
      check(() => eq(`${flowOf(fx, userId(fx), !!room)?.step}|${flowOf(fx, userId(fx), !!room)?.attempts}`, "amount|0", p(`K2a ‘${utterance}’ 뒤 흐름은 금액 단계`)), p(`K2a ${utterance}`));
    }
    // [전체 예산 90만원으로] → 그 흐름의 금액 답 → 확인 → 설정. 지출로 저장되지 않는다.
    const before = ids(fx);
    const confirm = await say(fx, "전체 예산 90만원", who);
    check(() => eq(confirm.text, "2026-12 전체 월 예산을\n900,000원으로 설정할까요?", p("K2a 예산 단추 → 확인 물음")), p("K2a budget button"));
    const set = await say(fx, "설정하기", who);
    check(() => ok(set.text.startsWith("✅ 전체 월 예산을 설정했어요."), p("K2a 예산 단추 → 설정")), p("K2a budget button"));
    const budget = (fx.db.accountbook_budgets || []).find((r) => r.household_id === hh(fx) && r.month === "2026-12" && r.category === "__total");
    check(() => eq(Number(budget?.amount || 0), 900000, p("K2a 예산 900,000원 저장")), p("K2a budget button"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("K2a 예산 단추 길에서 기록 없음")), p("K2a budget button"));
  });
  // K2a 확인 단계: 금액 단계로 되돌린 뒤 되묻는다(단추 글이 확인 단계에서 ‘설정하기를 눌러 주세요’ 로 막히지 않게).
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    await say(fx, "50만원", who);
    check(() => eq(flowOf(fx, userId(fx), !!room)?.step, "confirm", p("K2a 확인 단계 준비")), p("K2a confirm"));
    const before = ids(fx);
    const reply = await say(fx, "식비로 90만원", who);
    check(() => eq(reply.text, TEXT.budgetAsk("전체", "90만원", "식비로 90만원"), p("K2a 확인 단계 답 글")), p("K2a confirm"));
    const state = flowOf(fx, userId(fx), !!room);
    check(() => eq(`${state?.step}|${state?.attempts}|${state?.data?.category}|${state?.data?.amount ?? "-"}|${state?.data?.month}`, "amount|0|__total|-|2026-12", p("K2a 확인 단계 → 금액 단계로")), p("K2a confirm"));
    const again = await say(fx, "전체 예산 90만원", who);
    check(() => eq(again.text, "2026-12 전체 월 예산을\n900,000원으로 설정할까요?", p("K2a 확인 단계 뒤 예산 단추 → 새 금액 확인")), p("K2a confirm"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("K2a 확인 단계 저장 없음")), p("K2a confirm"));
  });
  // K2a 분류 예산(N3 ‘분류별 예산’ 으로 들어감): 단추가 그 분류의 예산 명령.
  await scene(async (fx) => {
    await prep(fx);
    const root = await open(fx, "분류별 예산");
    check(() => eq(root.text, "예산을 설정할 카테고리를 선택해 주세요.", p("N3 ‘분류별 예산’ = 카테고리별 예산")), p("N3"));
    await say(fx, "식비", who);
    const before = ids(fx);
    const reply = await say(fx, "식비로 90만원", who);
    check(() => eq(reply.text, TEXT.budgetAsk("식비", "90만원", "식비로 90만원"), p("K2a 분류 예산 답 글")), p("K2a category"));
    check(() => ok(reply.buttons[0] === (room ? "식비 예산 90만원→식비 예산 90만원" : "식비 예산 90만원으로→식비 예산 90만원"), p(`K2a 분류 예산 단추 ${reply.buttons[0]}`)), p("K2a category"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("K2a 분류 예산 저장 없음")), p("K2a category"));
    // N3 은 정확한 말만: ‘분류 예산’ 은 예전처럼 다시 묻는다.
    await say(fx, "취소", who);
    const loose = await open(fx, "분류 예산");
    check(() => eq(loose.text, "아래 버튼 중 하나를 눌러 주세요.", p("N3 ‘분류 예산’ 은 받지 않는다")), p("N3 exact"));
  });
  // K2a 여러 건·여러 줄: 흐름을 닫고 다시 보내 달라고 한다 → 다시 보내면 기록.
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    const many = "식비 30만원\n교통 10만원";
    const before = ids(fx);
    const reply = await say(fx, many, who);
    check(() => eq(reply.text, TEXT.budgetAskMany, p("K2a 여러 줄 답 글")), p("K2a many"));
    check(() => eq(JSON.stringify(reply.buttons), JSON.stringify(["예산설정→예산설정", "오늘기록→오늘기록"]), p("K2a 여러 줄 단추")), p("K2a many"));
    check(() => eq(reply.result, "clarify", p("K2a 여러 줄 결과 머리 clarify")), p("K2a many"));
    check(() => eq(flowOf(fx, userId(fx), !!room), null, p("K2a 여러 줄 → 흐름 닫음")), p("K2a many"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("K2a 여러 줄 저장 없음")), p("K2a many"));
    const resend = await say(fx, many, who);
    check(() => eq(added(fx, before).length, 2, p(`K2a 여러 줄 다시 보내면 두 건 저장 (${resend.text.slice(0, 40)})`)), p("K2a many"));
  });
  // K2b ①: [지출로 기록](앞에 ‘지출’)은 저장하고 흐름을 닫는다 — 답 끝에 한 줄.
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    const before = ids(fx);
    const reply = await say(fx, "지출 식비로 90만원", who);
    check(() => ok(reply.text.endsWith(TEXT.flowStopped), p(`K2b 지출 단추 저장 답 끝 줄 (${reply.text.slice(-60)})`)), p("K2b typed"));
    check(() => eq(JSON.stringify(added(fx, before).map((v) => v.split("|").slice(2).join("|"))), JSON.stringify(["900000|e"]), p("K2b 지출 단추 → 지출 저장")), p("K2b typed"));
    check(() => eq(flowOf(fx, userId(fx), !!room), null, p("K2b 지출 단추 → 흐름 닫음")), p("K2b typed"));
    const asked = await say(fx, "이번달 얼마 남았어", who);
    check(() => ok(asked.text.startsWith(TEXT.budgetStatus), p("K2b 흐름을 닫은 뒤 물음이 삼켜지지 않는다")), p("K2b typed"));
  });
  // K2b ①: 첫 단계(분류를 고르기 전)에 온 기록은 예전처럼 저장하고, 흐름을 닫는다. 여러 건 답(K2c 와 같은 꼴)도 같은 한 줄.
  await scene(async (fx) => {
    await prep(fx);
    await say(fx, "예산설정", who);
    const before = ids(fx);
    const reply = await say(fx, "점심 9000원", who);
    check(() => ok(reply.text.endsWith(TEXT.flowStopped), p("K2b 첫 단계의 기록 저장 답 끝 줄")), p("K2b root"));
    check(() => eq(added(fx, before).length, 1, p("K2b 첫 단계의 기록은 저장")), p("K2b root"));
    check(() => eq(flowOf(fx, userId(fx), !!room), null, p("K2b 첫 단계 → 흐름 닫음")), p("K2b root"));
    await say(fx, "예산설정", who);
    const bulk = await say(fx, "커피 4500원 빵 3000원", who);
    check(() => ok(bulk.text.endsWith(TEXT.flowStopped), p("K2b 여러 건 저장 답 끝 줄")), p("K2b bulk"));
    check(() => eq(flowOf(fx, userId(fx), !!room), null, p("K2b 여러 건 → 흐름 닫음")), p("K2b bulk"));
    // 흐름이 없으면 줄이 없다(예전 그대로).
    const plain = await say(fx, "택시 12000원", who);
    check(() => ok(!plain.text.includes("예산 설정은 멈췄어요"), p("K2b 흐름이 없으면 줄 없음")), p("K2b none"));
  });
  // K2b ②: 금액 단계의 수가 없는 말은 실패로 세지 않고 흐름을 닫은 뒤 원래 처리로. 단추 말(‘다시 입력’)·금액 답은 예전 그대로.
  await scene(async (fx) => {
    await prep(fx);
    await say(fx, "전체 예산 100만원", who);
    await open(fx);
    const asked = await say(fx, "이번달 얼마 남았어", who);
    check(() => ok(asked.text.startsWith(TEXT.budgetStatus), p(`K2b 금액 단계의 남은 예산 물음 → 예산 현황 (${asked.text.slice(0, 40)})`)), p("K2b numberless"));
    check(() => eq(flowOf(fx, userId(fx), !!room), null, p("K2b 수가 없는 말 → 흐름 닫음")), p("K2b numberless"));
    await open(fx);
    const typo = await say(fx, "얼마남앗나 알려줘야지?", who);
    check(() => eq(typo.result, "fallback", p("K2b 못 알아들은 물음은 흐름 밖 처리(못 알아들음)")), p("K2b numberless"));
    check(() => ok(!typo.text.includes("금액을 확인하지 못했어요"), p("K2b 물음을 금액 답으로 삼키지 않는다")), p("K2b numberless"));
    check(() => eq(flowOf(fx, userId(fx), !!room), null, p("K2b 못 알아들은 물음 → 흐름 닫음")), p("K2b numberless"));
    await open(fx);
    const retry = await say(fx, "다시 입력", who);
    check(() => eq(retry.text, TEXT.amountRetry, p("K2b ‘다시 입력’ 은 예전처럼 다시 묻는다")), p("K2b retry"));
    check(() => eq(retry.result, "clarify", p("N1 금액 다시 묻기 결과 머리 clarify")), p("N1 amount"));
    check(() => eq(flowOf(fx, userId(fx), !!room)?.attempts, 1, p("K2b ‘다시 입력’ 은 시도 1")), p("K2b retry"));
    await say(fx, "취소", who);
    for (const utterance of ["90만원", "구십만원", "90만원으로", "900000", ...(room ? [] : ["월 90만원"])]) {
      await open(fx);
      const confirm = await say(fx, utterance, who);
      check(() => eq(confirm.text, "2026-12 전체 월 예산을\n900,000원으로 설정할까요?", p(`K2b 금액 답 ‘${utterance}’ 은 확인으로 (${confirm.text.slice(0, 40)})`)), p(`K2b amount ${utterance}`));
      await say(fx, "취소", who);
    }
  });
}

// ── 4. K2c: 여러 건 저장 답의 ‘외 N건’ 줄(소유자·‘기록만’ 구성원) ─────────────────────────────────────────────────────────────────────────
const EIGHT = ["떡볶이 22000원", "스벅 5300원", "롯데리아 4500원", "피자 17000원", "핫바 9000원", "버거 5500원", "커피 6100원", "베라 28800원"];
await scene(async (fx) => {
  const before = ids(fx);
  const eight = await say(fx, EIGHT.join("\n"));
  check(() => eq(added(fx, before).length, 8, "K2c 여덟 건 저장"), "K2c owner");
  const lines = eight.text.split("\n");
  check(() => eq(lines.filter((line) => /^2026-12-04 · 지출 · /.test(line)).length, 6, "K2c 줄은 여섯"), "K2c owner");
  check(() => ok(eight.text.includes("\n외 2건은 ‘오늘기록’에서 볼 수 있어요.\n\n수정할 번호는 ‘오늘기록’에서 확인해 주세요."), `K2c 외 2건 줄 (${eight.text.slice(-120)})`), "K2c owner");
  const six = await say(fx, EIGHT.slice(0, 6).map((line) => line.replace(/원$/, "0원")).join("\n"));
  check(() => ok(!six.text.includes("건은 ‘오늘기록’에서 볼 수 있어요."), "K2c 여섯 건이면 줄 없음"), "K2c six");
  putSetting(fx, "household_member_policy_v22943:house-home", JSON.stringify({ version: 1, mode: "record_only" }));
  putSetting(fx, "kakao_selected_household_v2251:user-wifi", "house-home");
  const member = await say(fx, EIGHT.map((line) => line.replace(/원$/, "1원")).join("\n"), { user: WIFI });
  check(() => ok(member.text.includes("\n외 2건은 ‘오늘기록’에서 볼 수 있어요.\n\n구성원 권한: 기록만 · 수정·삭제는 소유자나 관리자에게 요청해 주세요."), `K2c ‘기록만’ 구성원 변형 (${member.text.slice(-120)})`), "K2c member");
});

// ── 5. K3: 가계부 하나인 1:1 사용자 — 좁은 자동 선택(①)과 저장하지 않았다는 안내(②), 보안 행렬 ──────────────────────────────────────────
const linkedCases = [
  // 새 연결 줄(실제 방 연결 명령으로 만든다)
  ["새 연결 줄", async (fx, web) => { const room = hex("k3-bind-room"); await say(fx, `단톡방 연결 ${fx.db.households.find((h) => h.id === web.householdId).invite_code}`, { ...web.who, room }); }],
  ["옛 연결표", (fx, web) => putSetting(fx, "kakao_group_links", JSON.stringify({ [hex("k3-legacy-room")]: { household_id: web.householdId, linked_by: web.id, linked_at: "2026-11-01T00:00:00.000Z" } }))],
  ["방 첫 기록 표식", (fx, web) => putSetting(fx, `kakao_group_first_done_v22931:${hex("k3-first")}`, JSON.stringify({ version: 1, candidate_id: web.householdId, owner_id: web.id }))],
  ["방 참여 시도", (fx, web) => putSetting(fx, `kakao_group_member_attempt_v22931:${hex("k3-attempt")}`, JSON.stringify({ household_id: web.householdId, user_id: web.id }))],
  ["방 새로 시작 표식", (fx, web) => putSetting(fx, `kakao_room_restart_v229133:${hex("k3-restart")}`, JSON.stringify({ version: 1, household_id: web.householdId, owner_id: web.id, created_at: "2026-11-21T00:00:00.000Z" }))],
];
const NOT_SAVED_HEAD = `${TEXT.notSaved}\n\n${TEXT.choiceTitle}`;
// ① 웹 가입자의 개인 가계부 하나(소유자, 방 흔적 없음): 첫 기록이 그 가계부에 저장되고 선택 표식이 써진다.
await scene(async (fx) => {
  const web = addWebUser(fx, 9101);
  // 1:1 첫 기록 표식(방이 아님)·다른 가계부의 방 연결은 자동 선택을 막지 않는다.
  putSetting(fx, `kakao_first_record_v22928:${hex("k3-chat-first")}`, JSON.stringify({ candidate_id: web.householdId, user_id: web.id }));
  putSetting(fx, "kakao_group_links", JSON.stringify({ [hex("k3-other-room")]: { household_id: "house-home", linked_by: "user-bin", linked_at: "2026-11-01T00:00:00.000Z" } }));
  const before = ids(fx);
  const reply = await say(fx, "커피 4500원", web.who);
  check(() => eq(JSON.stringify(added(fx, before)), JSON.stringify([`${web.householdId}|${TODAY}|4500|e`]), "K3 ① 웹 가입자 첫 기록 → 그 가계부에 저장"), "K3 auto");
  check(() => eq(selectionOf(fx, web.id), web.householdId, "K3 ① 선택 표식"), "K3 auto");
  check(() => ok(reply.text.includes("가계부: 내 가계부"), `K3 ① 저장 답의 가계부 줄 (${reply.text.slice(0, 80)})`), "K3 auto");
  check(() => eq(reply.result, "ok", "K3 ① 결과 머리 ok"), "K3 auto");
}, { selectBin: false });
// ① 시작 명령도 같은 규칙(묻지 않고 지금 가계부를 알린다). 초대·연결 명령은 자동 선택하지 않는다.
await scene(async (fx) => {
  const web = addWebUser(fx, 9102);
  const invite = await say(fx, "초대코드", web.who);
  check(() => eq(selectionOf(fx, web.id), undefined, "K3 ① 초대 명령은 자동 선택하지 않는다"), "K3 invite");
  check(() => ok(invite.text.startsWith("초대코드를 확인할 가계부를 선택해 주세요."), `K3 ① 초대 명령은 예전처럼 묻는다 (${invite.text.slice(0, 40)})`), "K3 invite");
  await say(fx, "취소", web.who);
  const start = await say(fx, "시작", web.who);
  check(() => ok(start.text.includes("지금 가계부: 내 가계부"), `K3 ① 시작 → 지금 가계부 (${start.text.slice(0, 120).replace(/\n/g, "⏎")})`), "K3 start");
  check(() => eq(selectionOf(fx, web.id), web.householdId, "K3 ① 시작 → 선택 표식"), "K3 start");
}, { selectBin: false });
// ② 보안 행렬: 자동 선택하지 않는다 — 저장된 행 없음·선택 표식 없음·첫 줄 안내.
const notAuto = async (fx, who, label, { userId = "", list = "" } = {}) => {
  const before = ids(fx);
  const reply = await say(fx, "커피 4500원", who);
  check(() => ok(reply.text.startsWith(NOT_SAVED_HEAD), `K3 ② ${label} 첫 기록 → 저장하지 않았다는 안내 + 선택 물음 (${reply.text.slice(0, 80).replace(/\n/g, "⏎")})`), `K3 ${label}`);
  if (list) check(() => ok(reply.text.includes(list), `K3 ② ${label} 선택 목록 ${list}`), `K3 ${label}`);
  check(() => eq(reply.result, "clarify", `K3 ② ${label} 결과 머리 clarify`), `K3 ${label}`);
  check(() => eq(JSON.stringify(added(fx, before)), "[]", `K3 ② ${label} 어느 가계부에도 저장하지 않는다`), `K3 ${label}`);
  if (userId) check(() => eq(selectionOf(fx, userId), undefined, `K3 ② ${label} 선택 표식 없음`), `K3 ${label}`);
  // 고르는 단계에서 온 기록도 저장하지 않고 같은 안내 — 고르기 실패로 세지 않는다.
  const again = await say(fx, "점심 9000원", who);
  check(() => ok(again.text.startsWith(`${TEXT.notSaved}\n\n1. `), `K3 ② ${label} 고르는 중 기록 → 안내 + 목록 (${again.text.slice(0, 60).replace(/\n/g, "⏎")})`), `K3 ${label}`);
  check(() => eq(again.result, "clarify", `K3 ② ${label} 고르는 중 기록 결과 머리 clarify`), `K3 ${label}`);
  check(() => eq(JSON.stringify(added(fx, before)), "[]", `K3 ② ${label} 고르는 중 기록 저장 없음`), `K3 ${label}`);
  const third = await say(fx, "택시 12000원", who);
  check(() => ok(third.text.startsWith(TEXT.notSaved), `K3 ② ${label} 두 번째 기록에도 선택이 멈추지 않는다`), `K3 ${label}`);
  // N1: 기록이 아닌 엉뚱한 말은 예전처럼 ‘가계부를 찾지 못했어요’ — 결과 머리 clarify.
  const odd = await say(fx, "음 글쎄", who);
  check(() => ok(odd.text.startsWith(TEXT.choiceNotFound), `K3 ② ${label} 엉뚱한 말 → 찾지 못했어요`), `K3 ${label}`);
  check(() => eq(odd.result, "clarify", `N1 ${label} 찾지 못했어요 결과 머리 clarify`), `K3 ${label}`);
};
await scene(async (fx) => {
  // 단톡방 가계부만 있는 사람(방에서 처음 기록해 방 가계부의 소유자가 됨).
  const user = hex("k3-room-only"), room = hex("k3-room-only-room");
  await say(fx, "점심 9000원", { user, room });
  const userId = fx.db.users.find((u) => u.kakao_user_key === user)?.id;
  await notAuto(fx, { user }, "단톡방 가계부만", { userId, list: "1. 이 방의 공동 가계부 · 소유자" });
}, { selectBin: false });
await scene(async (fx) => { await notAuto(fx, { user: WIFI }, "구성원(소유자 아님)", { userId: "user-wifi", list: "1. 우리집 생활비 · 구성원" }); }, { selectBin: false });
await scene(async (fx) => { await notAuto(fx, { user: BIN }, "가계부 둘", { userId: "user-bin" }); }, { selectBin: false });
// 방 흔적 없는 개인 가계부 둘(둘 다 소유자) — 하나가 아니면 묻는다(픽스처 user-bin 의 가계부는 방 흔적이 있어 이 조건만 따로 본다).
await scene(async (fx) => {
  const web = addWebUser(fx, 9106);
  fx.db.households.push({ id: "house-web9106-b", name: "두 번째 가계부", invite_code: "W9106Y", created_at: "2026-12-02T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: "house-web9106-b", user_id: web.id, role: "owner", created_at: "2026-12-02T00:00:00.000Z" });
  await notAuto(fx, web.who, "방 흔적 없는 가계부 둘", { userId: web.id, list: "2. " });
}, { selectBin: false });
await scene(async (fx) => { const web = addWebUser(fx, 9103, { role: "admin" }); await notAuto(fx, web.who, "관리자(소유자 아님)", { userId: web.id }); }, { selectBin: false });
for (const [label, link] of linkedCases) {
  await scene(async (fx) => {
    const web = addWebUser(fx, 9104);
    await link(fx, web);
    await notAuto(fx, web.who, `단톡방에 이어진 개인 가계부(${label})`, { userId: web.id });
  }, { selectBin: false });
}
// 방 흔적 읽기가 실패하면 이어진 것으로 본다(묻는 쪽).
await scene(async (fx) => {
  const web = addWebUser(fx, 9105);
  const restore = intercept(async ({ url, method }) => (method === "GET" && url.pathname.endsWith("/accountbook_settings") && /kakao_room_restart_v229133/.test(decodeURIComponent(url.search))
    ? new Response(JSON.stringify({ message: "boom" }), { status: 500, headers: { "content-type": "application/json" } }) : null));
  try { await notAuto(fx, web.who, "방 흔적 읽기 실패", { userId: web.id }); } finally { restore(); }
}, { selectBin: false });
// 고른 가계부가 있는 사용자는 예전 그대로(자동 선택 길을 타지 않는다 — 1:1 기록 한 건의 DB 호출 수도 같다).
await scene(async (fx) => {
  const before = ids(fx);
  const reply = await say(fx, "커피 4500원");
  check(() => eq(JSON.stringify(added(fx, before)), JSON.stringify([`house-home|${TODAY}|4500|e`]), "K3 고른 가계부가 있으면 그 가계부에 저장"), "K3 selected");
  check(() => ok(!reply.text.includes(TEXT.notSaved), "K3 고른 가계부가 있으면 안내 없음"), "K3 selected");
});

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
