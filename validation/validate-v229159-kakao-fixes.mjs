// 카카오 결함 고침 검사(2026-12-05 제보 점검 1절 — K1·K2a·K2b·K2c·K2e·K3·K4·K5·K6·N1·N3). 모두 되묻기·안내 쪽으로 좁게 고쳤고 금액·날짜 읽기는 넓히지 않았다.
//  K2a 예산 금액·확인 단계의 강한 기록(‘식비로 90만원’)은 저장하지 않고 되묻는다 — [예산으로 정하기]·[기록으로 하기]·[취소](흐름 안에서만 뜻이 있는 말).
//      한 줄에 앞에 ‘지출’·‘수입’ 을 붙인 말은 저장한다. 여러 건·여러 줄은 흐름을 닫고 다시 보내 달라고 한다. 확인 단계였으면 금액 단계로 되돌린다.
//  K2b 흐름이 열린 채 기록을 저장하면 흐름을 닫고 답 끝에 ‘예산 설정은 멈췄어요 …’ 한 줄. 금액 단계의 수가 없는 말은 실패로 세지 않고 흐름을 닫은 뒤 원래 처리로.
//  K2c 여러 건 저장 답이 6건을 넘으면 ‘외 N건은 ‘오늘기록’에서 볼 수 있어요.’(구성원 ‘기록만’ 안내 변형도). K2e 남은 예산 물음 고정 꼴.
//  K1 ‘이번 주 기록’·‘지난달 내역 보여줘’·‘주간 기록’·‘주간 요약’ → 그 기간 요약, 하루 목록의 ‘보여줘·알려줘’ 꼬리. 금액이 든 말은 명령이 아니다.
//  K3 ① 1:1 에서 고른 가계부가 없을 때 활성 가계부 하나·소유자·웹 로그인과 이어진 계정·구성원 나 하나·단톡방 흔적 없음·초대·연결 명령 아님이면 묻지 않고
//     고른다(첫 기록은 그 가계부에). 흔적·구성원은 단톡방 연결과 같은 가계부 잠금 안에서 보고, 자동 선택은 따로 된 키에 표시해 그 가계부가 방에 이어지면 지운다.
//     ② 그 밖에는 기록으로 읽히는 말에 ‘아직 저장하지 않았어요 …’ 와 선택 목록 — 어느 가계부에도 쓰지 않는다. 보안 행렬은 저장된 행의 가계부까지 본다.
//  K4 준 사람(이·가·께서) + ‘나한테’ 류 + 보냈·입금했·송금했·이체했 → 수입·지출 되묻기. K5 내 계좌 사이 이체 → 지출로 넣지 않고 안내. K6 ‘만삼천 이백원’ 갈림 → 숫자로 되묻기.
//  N1 되묻는 답의 결과 머리(x-accountbook-nlu-result)는 clarify. N3 예산 첫 단계의 ‘분류별 예산’ = ‘카테고리별 예산’(정확한 말만).
// Codex 처음 검토(2026-12-05) 고침의 재현 사례(항목 번호는 판정표 triage-1 의 카카오 1~15): 웹 가입·구성원 조건(1)·연결 경합과 자동 선택 표시(2)·연결 뒤 해제(3)·
//  전환 명령(4)·흐름 전용 단추의 만료·가계부·달·역할(5)·예산 단계의 받은 돈·내 계좌 이체(6)·여러 줄(7)·이름 입력 중 새 조회 명령(8)·조건부 흐름 닫기(9)·
//  여러 날짜·중복·쓰기 실패의 ‘외 N건’(10)·여러 줄의 방향(11)·준 사람과 ‘보냈던’(12)·수수료·급여(13)·다른 줄 합계·긴 줄(14)·‘백오원 십원’(15), K1 경계 합계.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-04(금) 12:00 KST — 이번 주 11-30~12-06. 판 이름 글자는 적지 않는다.
// 바탕 코드(이 고침 전)에서는 BLOCK·FIX 단언이 실패한다. KEEP 은 바탕 코드도 같게 답하고 저장한다 — 지나치게 막지 않는지 지키는 단언이다.
import crypto from "node:crypto";
import * as runtime from "../src/index.js";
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
const autoMarkOf = (fx, userId) => settingOf(fx, `kakao_auto_selected_v229159:${userId}`); // 자동 선택 표시(선택 값과 따로 된 키 — Codex 처음 검토 #2)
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
  budgetAsk: (scope, won, type = "지출") => `예산 금액을 묻는 중이라 아직 저장하지 않았어요.\n${scope} 예산을 ${won}으로 정하려면 ‘예산으로 정하기’를 눌러 주세요.\n${type === "지출" ? "쓴" : "들어온"} 돈 기록이면 ‘기록으로 하기’를 누른 뒤 같은 내용을 다시 보내 주세요.`,
  budgetTokens: ["예산으로 정하기→예산으로 정하기", "기록으로 하기→기록으로 하기", "취소→취소"],
  budgetConfirm: (won, scope = "전체 월", month = "2026-12") => `${month} ${scope} 예산을\n${won}원으로 설정할까요?`,
  budgetRestart: "예산 설정이 끝났거나 가계부·달이 바뀌어서 아무것도 바꾸지 않았어요.\n예산을 정하려면 ‘예산설정’을 다시 보내 주세요.",
  budgetRecordStop: "예산 설정은 멈췄어요. 아직 아무것도 저장하지 않았어요.\n같은 내용을 다시 보내면 기록으로 저장돼요.",
  budgetRoleOnly: "예산은 가계부 주인·관리자만 정할 수 있어요.",
  manyType: (n, where) => `받은 돈인지 보낸 돈인지 헷갈리는 줄이 있어서 ${n}건 모두 저장하지 않았어요.\n${where}\n그 줄 앞에 ‘수입’이나 ‘지출’을 붙여 전체를 다시 보내 주세요.`,
  manyOwn: (n, where) => `내 계좌 사이에서 옮긴 돈으로 보이는 줄이 있어서 ${n}건 모두 저장하지 않았어요.\n${where}\n옮긴 돈은 빼고 다시 보내 주세요. 쓴 돈이면 그 줄 앞에 ‘지출’을 붙여 주세요.`,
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
  // Codex 처음 검토 #12: 호칭 목록 밖의 준 사람·금액 뒤의 ‘나한테’·‘송금했어요’, 이음꼴 뒤의 ‘입금함’(예전에는 지출 저장을 고정한 KEEP 이었다)
  ["민수가 나한테 5만원 보냈어", TEXT.typeAsk("민수가 나한테 5만원 보냈어"), ["지출로 기록→지출 민수가 나한테 5만원 보냈어", "수입으로 기록→수입 민수가 나한테 5만원 보냈어"], TYPE_ROOM],
  ["엄마가 나한테 10만원 송금했어요", TEXT.typeAsk("엄마가 나한테 10만원 송금했어요"), ["지출로 기록→지출 엄마가 나한테 10만원 송금했어요", "수입으로 기록→수입 엄마가 나한테 10만원 송금했어요"], TYPE_ROOM],
  ["민수가 5만원 나한테 보냈어", TEXT.typeAsk("민수가 5만원 나한테 보냈어"), ["지출로 기록→지출 민수가 5만원 나한테 보냈어", "수입으로 기록→수입 민수가 5만원 나한테 보냈어"], TYPE_ROOM],
  ["친구가 급하다고 해서 나한테 5만원 입금함", TEXT.typeAsk("친구가 급하다고 해서 나한테 5만원 입금함"), ["지출로 기록→지출 친구가 급하다고 해서 나한테 5만원 입금함", "수입으로 기록→수입 친구가 급하다고 해서 나한테 5만원 입금함"], TYPE_ROOM],
  // #11: 여러 줄의 받은 돈·내 계좌 이체 — 원문 줄마다 보고, 한 줄이라도 걸리면 묶음 전체를 저장하지 않는다(첫 줄의 ‘지출’·‘수입’ 은 그 줄에만 닿는다).
  ["친구가 나한테 5만원 보냈어\n커피 4500원", TEXT.manyType(2, "1번째 줄 ‘친구가 나한테 5만원 보냈어’"), ONE],
  ["지출 점심 12000원\n내 계좌로 50만원 옮김", TEXT.manyOwn(2, "2번째 줄 ‘내 계좌로 50만원 옮김’"), ONE],
  ["수입 민수가 나한테 5만원 보냈어\n민수가 나한테 3만원 보냈어", TEXT.manyType(2, "2번째 줄 ‘민수가 나한테 3만원 보냈어’"), ONE],
  // #14: 합계는 같은 줄에서만 맞대 본다(다른 줄의 13,200원이 막기를 끄지 않는다). 120자 넘는 줄도 한글 수 쌍 둘레를 본다(쌍이 줄 끝·줄 앞).
  ["택시 만삼천 이백원\n저녁 13200원", TEXT.split("만삼천 이백원", "13,000", "200", "택시 13200원", true), ONE],
  [`${"길게 적은 메모 ".repeat(15)}택시 만삼천 이백원`, TEXT.split("만삼천 이백원", "13,000", "200", "13200원"), ONE],
  [`택시 만삼천 이백원 ${"길게 적은 메모 ".repeat(15).trim()}`, TEXT.split("만삼천 이백원", "13,000", "200", "13200원"), ONE],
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
  // Codex 처음 검토 #12·#13·#15: 금액 아닌 대상을 꾸미는 ‘보냈던’, 이체 수수료, 분명한 급여 수입, 앞 금액이 일의 자리에서 끝나는 한글 금액 둘(105원·10원),
  // 긴 줄의 갈리지 않는 한글 금액 둘(5,000원·2,000원). 실제로 보낸 돈(‘내가 … 보냈어’)은 위 줄이 지킨다.
  ["친구가 나한테 보냈던 택배 반송비 3500원", ["3500|e"]], ["계좌 간 이체 수수료 500원", ["500|e"]], ["계좌 간 이체로 급여 300만원 받았어", ["3000000|i"]],
  ["복사 백오원 십원", ["105|e", "10|e"]], [`과일 오천 이천원 ${"길게 적은 메모 ".repeat(15).trim()}`, ["5000|e", "2000|e"]],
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
    // ‘…가 나한테 … 입금함’ 은 4차 E(V22.9.126)의 되묻기 그대로다 — 바탕 코드와 같은 답(4차 E 가 먼저 받는다. K4 도 같은 답이라 겹쳐도 답이 바뀌지 않는다).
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
// K1 경계(Codex 처음 검토 — 검사): 주·달 양쪽 끝 날짜의 기록이 그 기간의 합계에 들고 빠지는지(제목만이 아니라 합계 줄), 금액이 든 말은 실제로 기록으로 저장되는지.
// 기록 날짜마다 금액 자릿수를 달리해 합계만으로 어느 날이 들어갔는지 드러난다. 오늘 2026-12-04(금) — 이번 주 11-30~12-06, 지난주 11-23~11-29.
const BOUNDARY = ["10월 31일 a 1원", "11월 1일 b 10원", "11월 22일 c 100원", "11월 23일 d 1000원", "11월 29일 e 10000원", "11월 30일 f 100000원",
  "12월 1일 g 1000000원", "12월 4일 h 2원", "12월 6일 i 20원", "12월 7일 j 200원"];
const BOUNDARY_TOTALS = [
  ["이번주 기록", "📊 이번 주 요약", "지출: 1,100,002원 · 3건"], ["주간 기록", "📊 이번 주 요약", "지출: 1,100,002원 · 3건"],
  ["지난주 기록", "📊 지난 주 요약", "지출: 11,000원 · 2건"], ["이번달 기록", "📊 이번 달 요약", "지출: 1,000,222원 · 4건 (오늘 뒤 날짜 220원 포함)"],
  ["지난달 내역", "📊 11월 요약", "지출: 111,110원 · 5건"],
];
for (const path of ["direct", "room"]) {
  await scene(async (fx) => {
    const web = path === "direct" ? addWebUser(fx, 9401) : null;
    if (web) putSetting(fx, `kakao_selected_household_v2251:${web.id}`, web.householdId);
    const who = web ? web.who : { user: hex("boundary-user"), room: hex("boundary-room") };
    for (const turn of BOUNDARY) await say(fx, turn, who);
    const hid = web ? web.householdId : fx.db.transactions.find((r) => r.memo === "a")?.household_id;
    check(() => eq(fx.db.transactions.filter((r) => r.household_id === hid).length, BOUNDARY.length, `${path} K1 경계 준비 ${BOUNDARY.length}건`), `${path} K1 boundary`);
    for (const [utterance, head, total] of BOUNDARY_TOTALS) {
      const reply = await say(fx, utterance, who);
      const label = `${path} K1 경계 ‘${utterance}’`;
      check(() => ok(reply.text.startsWith(head), `${label} → ${head} (받은 답: ${reply.text.slice(0, 40)})`), label);
      check(() => ok(reply.text.split("\n").includes(total), `${label} 합계 줄 ${total} (받은 답: ${reply.text.split("\n").slice(0, 4).join("⏎")})`), label);
    }
    for (const utterance of ["이번달 기록 5000원", "이번주 기록 7000원"]) {
      const before = ids(fx);
      const reply = await say(fx, utterance, who);
      const amount = utterance.match(/(\d+)원/)[1];
      check(() => eq(JSON.stringify(added(fx, before)), JSON.stringify([`${hid}|${TODAY}|${amount}|e`]), `${path} K1 ‘${utterance}’ 은 기록으로 저장 (${reply.text.slice(0, 40)})`), `${path} K1 amount`);
      check(() => eq(reply.result, "ok", `${path} K1 ‘${utterance}’ 결과 머리 ok`), `${path} K1 amount`);
    }
  }, { selectBin: false });
}
// Codex 처음 검토 #8: ‘이름설정’ 직후의 새 고정 조회 말은 이름이 아니라 조회다 — 답은 그 조회, 저장된 이름은 그대로, 이름 흐름은 끝난다(1:1·단톡방).
const ALIAS_READS = [["주간 기록", "📊 이번 주 요약"], ["지난달 목록", "📊 11월 요약"], ["저번달 기록", "📊 11월 요약"], ["잔액", TEXT.budgetStatus], ["이번 달 얼마 남았어", TEXT.budgetStatus]];
for (const path of ["direct", "room"]) {
  await scene(async (fx) => {
    const room = path === "room" ? hex("alias-room") : "";
    const who = room ? { user: hex("alias-user"), room } : {};
    if (room) await say(fx, "준비 1000원", who);
    await say(fx, "전체 예산 100만원", who);
    const aliases = () => JSON.stringify(fx.db.accountbook_settings.filter((r) => r.key.startsWith("member_aliases:")).map((r) => `${r.key}=${r.value}`).sort());
    const userId = room ? fx.db.users.find((u) => u.kakao_user_key === who.user)?.id : "user-bin";
    for (const [utterance, head] of ALIAS_READS) {
      const before = aliases();
      const ask = await say(fx, "이름설정", who);
      check(() => ok(ask.text.startsWith("가계부에서 표시할 내 이름을 입력해 주세요."), `${path} #8 이름설정 물음`), `${path} #8 ${utterance}`);
      const reply = await say(fx, utterance, who);
      check(() => ok(reply.text.startsWith(head), `${path} #8 이름 입력 중 ‘${utterance}’ → ${head} (받은 답: ${reply.text.slice(0, 40)})`), `${path} #8 ${utterance}`);
      check(() => eq(aliases(), before, `${path} #8 ‘${utterance}’ 뒤 저장된 이름 그대로`), `${path} #8 ${utterance}`);
      check(() => ok(flowOf(fx, userId, !!room)?.flow !== "member_alias", `${path} #8 ‘${utterance}’ 뒤 이름 흐름 끝남`), `${path} #8 ${utterance}`);
    }
    // 이름은 예전처럼 받는다(조회 말만 좁게 뺐다).
    await say(fx, "이름설정", who);
    const named = await say(fx, "총무민지", who);
    check(() => ok(named.text.includes("총무민지"), `${path} #8 보통 이름은 그대로 저장 (${named.text.slice(0, 60).replace(/\n/g, "⏎")})`), `${path} #8 name`);
    check(() => ok(aliases().includes("총무민지"), `${path} #8 보통 이름 저장됨`), `${path} #8 name`);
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

  // K2a 금액 단계: 강한 기록 셋은 저장하지 않고 되묻는다. 흐름은 금액 단계 그대로(시도 수도 그대로), 되묻기 때의 금액·달을 흐름에 남긴다.
  // 단추는 흐름 안에서만 뜻이 있는 말이다(Codex 처음 검토 #5 — 예전 단추 ‘전체 예산 90만원’ 은 흐름 밖에서도 바로 저장되는 예산 명령이었다).
  const budgetOf = (fx, householdId, month = "2026-12", category = "__total") => (fx.db.accountbook_budgets || []).find((r) => r.household_id === householdId && r.month === month && r.category === category);
  const budgetRows = (fx) => JSON.stringify((fx.db.accountbook_budgets || []).map((r) => `${r.household_id}|${r.month}|${r.category}|${r.amount}`).sort());
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    for (const utterance of ["식비로 90만원", "식비 90만원", "전체 90만원", "점심 9000원", ...(room ? ["월 90만원"] : [])]) { // 단톡방은 강한 기록이 아닌 기록(‘월 90만원’)도 흐름보다 먼저 저장하던 말이다(1:1 은 흐름이 금액으로 받는다)
      const before = ids(fx);
      const reply = await say(fx, utterance, who);
      const amount = utterance === "점심 9000원" ? "9000원" : "90만원";
      check(() => eq(reply.text, TEXT.budgetAsk("전체", amount), p(`K2a ‘${utterance}’ 답 글`)), p(`K2a ${utterance}`));
      check(() => eq(JSON.stringify(reply.buttons), JSON.stringify(TEXT.budgetTokens), p(`K2a ‘${utterance}’ 단추(흐름 전용 말)`)), p(`K2a ${utterance}`));
      check(() => eq(reply.result, "clarify", p(`K2a ‘${utterance}’ 결과 머리 clarify`)), p(`K2a ${utterance}`));
      check(() => eq(JSON.stringify(added(fx, before)), "[]", p(`K2a ‘${utterance}’ 저장하지 않는다`)), p(`K2a ${utterance}`));
      const state = flowOf(fx, userId(fx), !!room);
      check(() => eq(`${state?.step}|${state?.attempts}|${state?.data?.amount ?? "-"}|${JSON.stringify(state?.data?.ask_v229159)}`, `amount|0|-|${JSON.stringify({ amount: amount === "9000원" ? 9000 : 900000, month: "2026-12" })}`, p(`K2a ‘${utterance}’ 뒤 흐름은 금액 단계·되묻기 금액`)), p(`K2a ${utterance}`));
    }
    // [예산으로 정하기] → 그 흐름의 확인 단계(바로 저장하지 않는다) → 설정. 지출로 저장되지 않는다.
    await say(fx, "식비로 90만원", who);
    const before = ids(fx);
    const confirm = await say(fx, "예산으로 정하기", who);
    check(() => eq(confirm.text, TEXT.budgetConfirm("900,000"), p("K2a [예산으로 정하기] → 확인 물음")), p("K2a budget token"));
    check(() => eq(JSON.stringify(confirm.buttons), JSON.stringify(["설정하기→설정하기", "다시 입력→다시 입력", "취소→취소"]), p("K2a [예산으로 정하기] → 확인 단추")), p("K2a budget token"));
    check(() => eq(budgetOf(fx, hh(fx)), undefined, p("K2a [예산으로 정하기] 만으로는 예산을 쓰지 않는다")), p("K2a budget token"));
    const set = await say(fx, "설정하기", who);
    check(() => ok(set.text.startsWith("✅ 전체 월 예산을 설정했어요."), p("K2a [예산으로 정하기] → 설정")), p("K2a budget token"));
    check(() => eq(Number(budgetOf(fx, hh(fx))?.amount || 0), 900000, p("K2a 예산 900,000원 저장")), p("K2a budget token"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("K2a 예산 단추 길에서 기록 없음")), p("K2a budget token"));
    // 흐름이 끝난 뒤의 단추 말: 아무것도 쓰지 않고 다시 시작하라고 한다.
    const budgetsBefore = budgetRows(fx);
    for (const token of ["예산으로 정하기", "기록으로 하기"]) {
      const stale = await say(fx, token, who);
      check(() => eq(stale.text, TEXT.budgetRestart, p(`#5 흐름 없이 [${token}] → 다시 시작 안내`)), p(`#5 stale ${token}`));
      check(() => eq(JSON.stringify(stale.buttons), JSON.stringify(["예산설정→예산설정", "오늘기록→오늘기록"]), p(`#5 흐름 없이 [${token}] 단추`)), p(`#5 stale ${token}`));
      check(() => eq(stale.result, "clarify", p(`#5 흐름 없이 [${token}] 결과 머리 clarify`)), p(`#5 stale ${token}`));
    }
    check(() => eq(budgetRows(fx), budgetsBefore, p("#5 흐름 없는 단추 말은 예산을 바꾸지 않는다")), p("#5 stale"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("#5 흐름 없는 단추 말은 기록을 쓰지 않는다")), p("#5 stale"));
  });
  // [기록으로 하기]: 예산 설정을 멈추고(아무것도 쓰지 않음) 같은 말을 다시 보내면 기록으로 저장된다.
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    await say(fx, "식비로 90만원", who);
    const before = ids(fx);
    const stop = await say(fx, "기록으로 하기", who);
    check(() => eq(stop.text, TEXT.budgetRecordStop, p("#5 [기록으로 하기] 답 글")), p("#5 record token"));
    check(() => eq(JSON.stringify(stop.buttons), JSON.stringify(ONE), p("#5 [기록으로 하기] 단추")), p("#5 record token"));
    check(() => eq(flowOf(fx, userId(fx), !!room), null, p("#5 [기록으로 하기] → 흐름 닫음")), p("#5 record token"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("#5 [기록으로 하기] 만으로는 기록하지 않는다")), p("#5 record token"));
    const resend = await say(fx, "식비로 90만원", who);
    check(() => eq(JSON.stringify(added(fx, before).map((v) => v.split("|").slice(2).join("|"))), JSON.stringify(["900000|e"]), p(`#5 다시 보내면 기록 (${resend.text.slice(0, 40)})`)), p("#5 record token"));
    check(() => eq(budgetOf(fx, hh(fx)), undefined, p("#5 [기록으로 하기] 길에서 예산 없음")), p("#5 record token"));
  });
  // #5 흐름 만료(흐름 상태의 만료는 실제 시계 Date.now 를 본다 — 직접 31분 넘긴다): 단추가 아무것도 쓰지 않는다.
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    await say(fx, "식비로 90만원", who);
    const before = ids(fx), budgetsBefore = budgetRows(fx);
    const realNow = Date.now;
    Date.now = () => realNow() + 31 * 60_000;
    let late;
    try { late = await say(fx, "예산으로 정하기", who); } finally { Date.now = realNow; }
    check(() => eq(late.text, TEXT.budgetRestart, p("#5 만료 뒤 [예산으로 정하기] → 다시 시작 안내")), p("#5 expired"));
    check(() => eq(budgetRows(fx), budgetsBefore, p("#5 만료 뒤 단추는 예산을 쓰지 않는다")), p("#5 expired"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("#5 만료 뒤 단추는 기록을 쓰지 않는다")), p("#5 expired"));
  });
  // #5 달이 바뀐 뒤(12월 31일 23시 50분의 되묻기 → 1월 1일 0시 5분의 단추, 흐름은 아직 살아 있음): 1월 예산도 12월 예산도 쓰지 않는다.
  await scene(async (fx) => {
    globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-12-31T23:50:00+09:00");
    await prep(fx);
    await open(fx);
    await say(fx, "식비로 90만원", who);
    const before = ids(fx), budgetsBefore = budgetRows(fx);
    globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2027-01-01T00:05:00+09:00");
    check(() => eq(flowOf(fx, userId(fx), !!room)?.step, "amount", p("#5 달이 바뀔 때 흐름은 아직 살아 있다(만료와 따로 본다)")), p("#5 month"));
    const late = await say(fx, "예산으로 정하기", who);
    check(() => eq(late.text, TEXT.budgetRestart, p("#5 달이 바뀐 뒤 [예산으로 정하기] → 다시 시작 안내")), p("#5 month"));
    check(() => eq(budgetRows(fx), budgetsBefore, p("#5 달이 바뀐 뒤 단추는 1월·12월 예산을 쓰지 않는다")), p("#5 month"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("#5 달이 바뀐 뒤 단추는 기록을 쓰지 않는다")), p("#5 month"));
  });
  // #5 역할이 바뀐 뒤(소유자 → 구성원): 흐름의 다른 단계와 같은 역할 확인 — 예산을 쓰지 않는다.
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    await say(fx, "식비로 90만원", who);
    const member = fx.db.household_members.find((r) => r.household_id === hh(fx) && r.user_id === userId(fx));
    member.role = "member";
    const budgetsBefore = budgetRows(fx);
    const denied = await say(fx, "예산으로 정하기", who);
    check(() => eq(denied.text, TEXT.budgetRoleOnly, p("#5 구성원이 된 뒤 [예산으로 정하기] → 주인·관리자만")), p("#5 role"));
    check(() => eq(budgetRows(fx), budgetsBefore, p("#5 구성원이 된 뒤 단추는 예산을 쓰지 않는다")), p("#5 role"));
    check(() => eq(flowOf(fx, userId(fx), !!room), null, p("#5 구성원이 된 뒤 흐름 닫음")), p("#5 role"));
  });
  // #5 가계부가 바뀐 뒤(1:1 — 다른 기기·웹에서 고른 가계부를 바꿈, 흐름은 살아 있음): 어느 가계부의 예산도 쓰지 않는다.
  if (!room) {
    await scene(async (fx) => {
      await open(fx);
      await say(fx, "식비로 90만원", who);
      putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-trip");
      const before = ids(fx), budgetsBefore = budgetRows(fx);
      const late = await say(fx, "예산으로 정하기", who);
      check(() => eq(late.text, TEXT.budgetRestart, p("#5 가계부가 바뀐 뒤 [예산으로 정하기] → 다시 시작 안내")), p("#5 household"));
      check(() => eq(budgetRows(fx), budgetsBefore, p("#5 가계부가 바뀐 뒤 단추는 어느 가계부의 예산도 쓰지 않는다")), p("#5 household"));
      check(() => eq(JSON.stringify(added(fx, before)), "[]", p("#5 가계부가 바뀐 뒤 단추는 기록을 쓰지 않는다")), p("#5 household"));
      // 채팅의 ‘가계부 바꾸기’ 로 바꾼 뒤(흐름이 바뀜)도 같다.
      putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
      await open(fx);
      await say(fx, "식비로 90만원", who);
      await say(fx, "가계부 바꾸기", who);
      await say(fx, "취소", who);
      const again = await say(fx, "예산으로 정하기", who);
      check(() => eq(again.text, TEXT.budgetRestart, p("#5 ‘가계부 바꾸기’ 뒤 [예산으로 정하기] → 다시 시작 안내")), p("#5 household"));
      check(() => eq(budgetRows(fx), budgetsBefore, p("#5 ‘가계부 바꾸기’ 뒤 단추는 예산을 쓰지 않는다")), p("#5 household"));
    });
  }
  // K2a 확인 단계: 금액 단계로 되돌린 뒤 되묻는다(단추가 확인 단계에서 ‘설정하기를 눌러 주세요’ 로 막히지 않게).
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    await say(fx, "50만원", who);
    check(() => eq(flowOf(fx, userId(fx), !!room)?.step, "confirm", p("K2a 확인 단계 준비")), p("K2a confirm"));
    const before = ids(fx);
    const reply = await say(fx, "식비로 90만원", who);
    check(() => eq(reply.text, TEXT.budgetAsk("전체", "90만원"), p("K2a 확인 단계 답 글")), p("K2a confirm"));
    const state = flowOf(fx, userId(fx), !!room);
    check(() => eq(`${state?.step}|${state?.attempts}|${state?.data?.category}|${state?.data?.amount ?? "-"}|${state?.data?.month}|${state?.data?.ask_v229159?.amount}`, "amount|0|__total|-|2026-12|900000", p("K2a 확인 단계 → 금액 단계로")), p("K2a confirm"));
    const again = await say(fx, "예산으로 정하기", who);
    check(() => eq(again.text, TEXT.budgetConfirm("900,000"), p("K2a 확인 단계 뒤 [예산으로 정하기] → 새 금액 확인")), p("K2a confirm"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("K2a 확인 단계 저장 없음")), p("K2a confirm"));
  });
  // K2a 분류 예산(N3 ‘분류별 예산’ 으로 들어감): 되묻기·확인이 그 분류.
  await scene(async (fx) => {
    await prep(fx);
    const root = await open(fx, "분류별 예산");
    check(() => eq(root.text, "예산을 설정할 카테고리를 선택해 주세요.", p("N3 ‘분류별 예산’ = 카테고리별 예산")), p("N3"));
    await say(fx, "식비", who);
    const before = ids(fx);
    const reply = await say(fx, "식비로 90만원", who);
    check(() => eq(reply.text, TEXT.budgetAsk("식비", "90만원"), p("K2a 분류 예산 답 글")), p("K2a category"));
    check(() => eq(JSON.stringify(reply.buttons), JSON.stringify(TEXT.budgetTokens), p(`K2a 분류 예산 단추 ${reply.buttons[0]}`)), p("K2a category"));
    const confirm = await say(fx, "예산으로 정하기", who);
    check(() => eq(confirm.text, TEXT.budgetConfirm("900,000", "식비"), p("K2a 분류 예산 [예산으로 정하기] → 그 분류의 확인")), p("K2a category"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("K2a 분류 예산 저장 없음")), p("K2a category"));
    // N3 은 정확한 말만: ‘분류 예산’ 은 예전처럼 다시 묻는다.
    await say(fx, "취소", who);
    const loose = await open(fx, "분류 예산");
    check(() => eq(loose.text, "아래 버튼 중 하나를 눌러 주세요.", p("N3 ‘분류 예산’ 은 받지 않는다")), p("N3 exact"));
  });
  // #6 예산 금액 단계의 받은 돈·내 계좌 이체: 예산·기록을 고르는 되묻기를 만들지 않고 저장 직전 안전망의 답을 받는다(지출 단추 없음).
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    const before = ids(fx);
    const friend = "친구가 나한테 5만원 보냈어";
    const conflict = await say(fx, friend, who);
    check(() => eq(conflict.text, TEXT.typeAsk(friend), p("#6 금액 단계의 받은 돈 → 수입·지출 되묻기")), p("#6 friend"));
    check(() => eq(JSON.stringify(conflict.buttons), JSON.stringify(room ? TYPE_ROOM : [`지출로 기록→지출 ${friend}`, `수입으로 기록→수입 ${friend}`]), p("#6 받은 돈 되묻기 단추(예산·지출 하나만 고르게 하지 않음)")), p("#6 friend"));
    check(() => eq(flowOf(fx, userId(fx), !!room)?.data?.ask_v229159, undefined, p("#6 받은 돈 말로는 예산 되묻기 금액을 남기지 않는다")), p("#6 friend"));
    const own = await say(fx, "내 계좌로 5만원 옮김", who);
    check(() => eq(own.text, TEXT.ownTransfer("5만원"), p("#6 금액 단계의 내 계좌 이체 → 지출로 넣지 않음")), p("#6 own"));
    check(() => eq(JSON.stringify(own.buttons), JSON.stringify(ONE), p("#6 내 계좌 이체 단추")), p("#6 own"));
    check(() => eq(JSON.stringify(added(fx, before)), "[]", p("#6 받은 돈·내 계좌 이체 저장 없음")), p("#6"));
    const income = await say(fx, `수입 ${friend}`, who);
    check(() => eq(JSON.stringify(added(fx, before).map((v) => v.split("|").slice(2).join("|"))), JSON.stringify(["50000|i"]), p(`#6 ‘수입 …’ 은 수입으로 저장 (${income.text.slice(0, 40)})`)), p("#6 income"));
    check(() => ok(income.text.endsWith(TEXT.flowStopped), p("#6 ‘수입 …’ 저장 답 끝 줄")), p("#6 income"));
    check(() => eq(flowOf(fx, userId(fx), !!room), null, p("#6 ‘수입 …’ 저장 → 흐름 닫음")), p("#6 income"));
  });
  // #7 금액·확인 단계의 여러 줄: 앞말(‘지출’)이 있어도, 예산 말이 섞여도, 읽힌 기록이 한 건이어도 어느 쪽으로도 쓰지 않고 흐름을 닫는다.
  await scene(async (fx) => {
    await prep(fx);
    for (const [step, utterance] of [["amount", "지출 커피 4500원\n전체 90만원"], ["amount", "커피 4500원\n전체 예산 90만원"], ["confirm", "지출 커피 4500원\n전체 90만원"], ["confirm", "식비 30만원\n교통 10만원"],
      // 여러 줄인데 읽힌 기록이 한 건인 꼴(앞말 줄·메모 줄): 한 건 되묻기(단추로 예산·기록 고르기)가 아니라 여러 줄 답으로 흐름을 닫는다.
      ["amount", "지출\n식비로 90만원"], ["confirm", "점심 12000원\n맛있었다"]]) {
      await open(fx);
      if (step === "confirm") await say(fx, "50만원", who);
      check(() => eq(flowOf(fx, userId(fx), !!room)?.step, step, p(`#7 ${step} 단계 준비`)), p(`#7 ${step}`));
      const before = ids(fx), budgetsBefore = budgetRows(fx);
      const reply = await say(fx, utterance, who);
      const label = p(`#7 ${step} 단계 ‘${utterance.replace(/\n/g, "⏎")}’`);
      check(() => eq(reply.text, TEXT.budgetAskMany, `${label} 답 글`), label);
      check(() => eq(reply.result, "clarify", `${label} 결과 머리 clarify`), label);
      check(() => eq(JSON.stringify(added(fx, before)), "[]", `${label} 기록 없음`), label);
      check(() => eq(budgetRows(fx), budgetsBefore, `${label} 예산 없음`), label);
      check(() => eq(flowOf(fx, userId(fx), !!room), null, `${label} 흐름 닫음`), label);
    }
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
  // K2b ①: 한 줄에 앞에 ‘지출’ 을 붙여 보낸 말은 저장하고 흐름을 닫는다 — 답 끝에 한 줄.
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    const before = ids(fx);
    const reply = await say(fx, "지출 식비로 90만원", who);
    check(() => ok(reply.text.endsWith(TEXT.flowStopped), p(`K2b ‘지출 …’ 저장 답 끝 줄 (${reply.text.slice(-60)})`)), p("K2b typed"));
    check(() => eq(JSON.stringify(added(fx, before).map((v) => v.split("|").slice(2).join("|"))), JSON.stringify(["900000|e"]), p("K2b ‘지출 …’ → 지출 저장")), p("K2b typed"));
    check(() => eq(flowOf(fx, userId(fx), !!room), null, p("K2b ‘지출 …’ → 흐름 닫음")), p("K2b typed"));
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
  // #9 흐름 닫기는 읽었던 상태가 그대로일 때만: 기록을 저장하는 사이 다른 요청이 ‘이름설정’ 으로 새 흐름을 열었으면 그 흐름을 지우지 않는다(답 끝 줄도 없음).
  await scene(async (fx) => {
    await prep(fx);
    await open(fx);
    const flowKey = () => fx.db.accountbook_settings.find((r) => r.key.startsWith(`kakao_flow_v215:${userId(fx)}:`) && (room ? !r.key.endsWith(`:${DIRECT}`) : r.key.endsWith(`:${DIRECT}`)));
    const aliasState = JSON.stringify({ flow: "member_alias", step: "name", data: { household_id: hh(fx) }, attempts: 0, state_version: "v2254", expires_at: Date.now() + 30 * 60_000 });
    let raced = false;
    const restore = intercept(async ({ url, method }) => {
      if (!raced && method === "POST" && url.pathname.endsWith("/transactions")) { raced = true; flowKey().value = aliasState; }
      return null;
    });
    const before = ids(fx);
    let reply;
    try { reply = await say(fx, "지출 식비로 90만원", who); } finally { restore(); }
    check(() => ok(raced, p("#9 저장 중에 다른 요청이 새 흐름을 연다(준비)")), p("#9 race"));
    check(() => eq(added(fx, before).length, 1, p("#9 기록은 저장")), p("#9 race"));
    check(() => eq(flowOf(fx, userId(fx), !!room)?.flow, "member_alias", p("#9 그사이 열린 이름 흐름은 지우지 않는다")), p("#9 race"));
    check(() => ok(!reply.text.includes("예산 설정은 멈췄어요"), p("#9 닫지 않았으면 끝 줄도 없다")), p("#9 race"));
  });
  // #9 새 저장이 0건이면(같은 기록을 다시 보냄) 흐름을 닫지 않는다.
  await scene(async (fx) => {
    await prep(fx);
    await say(fx, "예산설정", who);
    await say(fx, "커피 4500원 빵 3000원", who);
    await say(fx, "예산설정", who);
    const dup = await say(fx, "커피 4500원 빵 3000원", who);
    check(() => ok(dup.text.includes("새로 저장 0건 · 중복 저장 안 함 2건"), p(`#9 같은 묶음 다시 보냄 → 새 저장 0건 (${dup.text.slice(0, 40)})`)), p("#9 zero"));
    check(() => ok(!dup.text.includes("예산 설정은 멈췄어요"), p("#9 새 저장 0건이면 끝 줄 없음")), p("#9 zero"));
    check(() => eq(flowOf(fx, userId(fx), !!room)?.step, "root", p("#9 새 저장 0건이면 흐름 그대로")), p("#9 zero"));
    await say(fx, "전체 월 예산", who);
    await say(fx, "지출 식비로 90만원", who);
    await say(fx, "예산설정", who);
    await say(fx, "전체 월 예산", who);
    const dupOne = await say(fx, "지출 식비로 90만원", who);
    check(() => ok(!dupOne.text.includes("예산 설정은 멈췄어요"), p(`#9 한 건 다시 보냄 → 끝 줄 없음 (${dupOne.text.slice(0, 40)})`)), p("#9 zero one"));
    check(() => eq(flowOf(fx, userId(fx), !!room)?.step, "amount", p("#9 한 건 다시 보냄 → 흐름 그대로")), p("#9 zero one"));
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
// Codex 처음 검토 #10: ‘외 N건’ 의 셈은 빠진 결과 줄 수, 볼 곳은 그 줄들의 실제 날짜 — 어제(그날 목록 명령), 여러 날(날짜별 예), 다른 해(연도를 붙임),
// 중복(빠진 줄이 중복 둘 — 오늘 목록에 이미 있다), 쓰기 실패(줄도 저장도 없음).
await scene(async (fx) => {
  const withPlus = (n) => EIGHT.map((line) => line.replace(/(\d+)원$/, (_, d) => `${Number(d) + n}원`));
  let before = ids(fx);
  const yesterday = await say(fx, withPlus(2).map((line) => `어제 ${line}`).join("\n"));
  check(() => eq(added(fx, before).length, 8, "#10 어제 여덟 건 저장"), "#10 yesterday");
  check(() => ok(yesterday.text.includes("\n외 2건은 ‘12월 3일 기록’에서 볼 수 있어요.\n"), `#10 어제 기록 → ‘12월 3일 기록’ (${yesterday.text.slice(-100)})`), "#10 yesterday");
  const dayList = await say(fx, "12월 3일 기록");
  check(() => ok(dayList.text.startsWith("🧾 2026-12-03 기록") && dayList.text.includes("커피 / 6,102원") && dayList.text.includes("베라 / 28,802원"), "#10 안내한 ‘12월 3일 기록’ 에 빠진 두 건이 있다"), "#10 yesterday");
  const todayList = await say(fx, "오늘기록");
  check(() => ok(!todayList.text.includes("6,102원"), "#10 ‘오늘기록’ 에는 없다(예전 안내가 틀렸던 까닭)"), "#10 yesterday");
  before = ids(fx);
  const mixedLines = withPlus(3);
  mixedLines[6] = `12월 2일 ${mixedLines[6]}`;
  mixedLines[7] = `어제 ${mixedLines[7]}`;
  const mixed = await say(fx, mixedLines.join("\n"));
  check(() => eq(added(fx, before).length, 8, "#10 여러 날 여덟 건 저장"), "#10 mixed");
  check(() => ok(mixed.text.includes("\n외 2건은 날짜별로 ‘12월 2일 기록’처럼 보내면 볼 수 있어요.\n"), `#10 여러 날 → 날짜별 예 (${mixed.text.slice(-100)})`), "#10 mixed");
  before = ids(fx);
  const lastYear = await say(fx, withPlus(4).map((line) => `2025-12-03 ${line}`).join("\n"));
  check(() => eq(added(fx, before).length, 8, "#10 다른 해 여덟 건 저장"), "#10 year");
  check(() => ok(lastYear.text.includes("\n외 2건은 ‘2025년 12월 3일 기록’에서 볼 수 있어요.\n"), `#10 다른 해 → 연도를 붙인 날 (${lastYear.text.slice(-100)})`), "#10 year");
  const yearList = await say(fx, "2025년 12월 3일 기록");
  check(() => ok(yearList.text.startsWith("🧾 2025-12-03 기록") && yearList.text.includes("커피 / 6,104원"), "#10 안내한 ‘2025년 12월 3일 기록’ 에 빠진 건이 있다"), "#10 year");
  const dupLines = withPlus(5);
  await say(fx, dupLines.slice(6).join("\n"));
  before = ids(fx);
  const dup = await say(fx, dupLines.join("\n"));
  check(() => eq(added(fx, before).length, 6, "#10 중복 둘 → 새 저장 6건"), "#10 dup");
  check(() => ok(dup.text.includes("새로 저장 6건 · 중복 저장 안 함 2건") && dup.text.includes("\n외 2건은 ‘오늘기록’에서 볼 수 있어요.\n"), `#10 중복 둘 → 외 2건·오늘기록 (${dup.text.slice(-80)})`), "#10 dup");
  // 쓰기 실패는 맨 끝(실패 뒤의 표식이 다음 쓰기를 막을 수 있다).
  before = ids(fx);
  fx.db.__fail_transaction_writes = 20;
  let failed;
  try { failed = await say(fx, withPlus(6).join("\n")); } finally { fx.db.__fail_transaction_writes = 0; }
  check(() => ok(!/외 \d+건은/.test(failed.text), `#10 쓰기 실패 답에는 ‘외 N건’ 줄이 없다 (${failed.text.slice(0, 60)})`), "#10 fail");
  check(() => eq(added(fx, before).length, 0, "#10 쓰기 실패 → 저장 없음"), "#10 fail");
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
  check(() => eq(selectionOf(fx, web.id), web.householdId, "K3 ① 선택 표식(값의 꼴은 예전과 같은 가계부 번호)"), "K3 auto");
  check(() => eq(autoMarkOf(fx, web.id), web.householdId, "K3 ① 자동 선택 표시는 따로 된 키"), "K3 auto");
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

// Codex 처음 검토 #1: 웹 로그인과 이어지지 않은 챗봇 전용 계정(1:1 첫 기록으로 만든 가계부 하나 — 고른 가계부를 지운 뒤)·구성원이 나 말고도 있는 가계부는 묻는다.
await scene(async (fx) => {
  const user = hex("k3-chat-only");
  await say(fx, "점심 9000원", { user });
  const uid = fx.db.users.find((u) => u.kakao_user_key === user)?.id;
  check(() => ok(!!uid && !/^(?:kakao_login|local_web|local_account):/.test(String(fx.db.users.find((u) => u.id === uid)?.kakao_user_key || "")), "#1 챗봇 전용 계정 준비"), "#1 chat-only");
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((r) => r.key !== `kakao_selected_household_v2251:${uid}`);
  await notAuto(fx, { user }, "챗봇 전용 계정(웹 로그인 없음)", { userId: uid, list: "1. 내 개인 가계부 · 소유자" });
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9501);
  fx.db.household_members.push({ household_id: web.householdId, user_id: "user-wifi", role: "member", created_at: "2026-12-02T00:00:00.000Z" });
  await notAuto(fx, web.who, "구성원이 둘인 가계부", { userId: web.id });
}, { selectBin: false });
// 웹 로그인 연결은 계정 정보(로그인 연결 표)로도 확인한다 — 챗봇에서 처음 만든 계정이라도 웹 로그인과 이어져 있으면 자동 선택.
await scene(async (fx) => {
  const user = hex("k3-chat-linked");
  await say(fx, "점심 9000원", { user });
  const uid = fx.db.users.find((u) => u.kakao_user_key === user)?.id;
  const hid = selectionOf(fx, uid);
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((r) => r.key !== `kakao_selected_household_v2251:${uid}`);
  fx.db.accountbook_user_identities ||= [];
  fx.db.accountbook_user_identities.push({ user_id: uid, provider: "local", provider_subject: "k3-linked-login", login_name: "k3-linked-login" });
  const before = ids(fx);
  await say(fx, "커피 4500원", { user });
  check(() => eq(JSON.stringify(added(fx, before)), JSON.stringify([`${hid}|${TODAY}|4500|e`]), "#1 로그인 연결 표가 있는 계정 → 자동 선택해 저장"), "#1 identity");
  check(() => eq(autoMarkOf(fx, uid), hid, "#1 로그인 연결 표가 있는 계정 → 자동 선택 표시"), "#1 identity");
}, { selectBin: false });
// Codex 처음 검토 #2 (ii)·#3: 자동 선택한 가계부를 실제 방 연결 명령으로 이으면 그 사람의 자동 선택을 지운다 → 다음 1:1 기록은 다시 고르게 한다.
// 방에서 다른 사람이 들어온 뒤 연결을 풀어도(해제 표식에 가계부 번호가 없음) 구성원이 둘이라 자동 선택하지 않는다. 아무도 들어오지 않은 방이면 풀린 뒤 자동 선택해도 섞이지 않는다.
const inviteOf = (fx, web) => fx.db.households.find((h) => h.id === web.householdId).invite_code;
await scene(async (fx) => {
  const web = addWebUser(fx, 9502);
  await say(fx, "커피 4500원", web.who);
  check(() => eq(`${selectionOf(fx, web.id)}|${autoMarkOf(fx, web.id)}`, `${web.householdId}|${web.householdId}`, "#2 자동 선택 준비"), "#2 bind");
  const room = hex("k3-bind-after-auto");
  const bound = await say(fx, `단톡방 연결 ${inviteOf(fx, web)}`, { ...web.who, room });
  check(() => ok(bound.text.startsWith("✅ 단톡방 연결 완료"), `#2 방 연결 (${bound.text.slice(0, 30)})`), "#2 bind");
  check(() => eq(selectionOf(fx, web.id), "", "#2 방 연결 → 자동 선택 지움"), "#2 bind");
  check(() => eq(autoMarkOf(fx, web.id), undefined, "#2 방 연결 → 자동 선택 표시 지움"), "#2 bind");
  await notAuto(fx, web.who, "자동 선택 뒤 방에 이어진 가계부");
  await say(fx, "취소", web.who);
  await say(fx, "택시 3000원", { user: hex("k3-room-guest"), room });
  check(() => eq(fx.db.household_members.filter((m) => m.household_id === web.householdId).length, 2, "#3 방에서 다른 사람이 들어옴"), "#3 unlink");
  await runtime.removeKakaoGroupLink(fx.env, room);
  check(() => eq(settingOf(fx, runtime.kakaoGroupLinkItemSettingsKey(room)), undefined, "#3 연결 해제됨"), "#3 unlink");
  await notAuto(fx, web.who, "다른 사람이 들어온 뒤 연결을 푼 가계부");
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9503);
  const room = hex("k3-bind-solo");
  await say(fx, `단톡방 연결 ${inviteOf(fx, web)}`, { ...web.who, room });
  await runtime.removeKakaoGroupLink(fx.env, room);
  const before = ids(fx);
  await say(fx, "커피 4500원", web.who);
  check(() => eq(JSON.stringify(added(fx, before)), JSON.stringify([`${web.householdId}|${TODAY}|4500|e`]), "#3 아무도 들어오지 않은 방을 푼 뒤 → 나만 보는 가계부라 자동 선택"), "#3 solo");
}, { selectBin: false });
// 직접 고른 가계부(자동 선택 표시 없음)는 방 연결이 지우지 않는다.
await scene(async (fx) => {
  const web = addWebUser(fx, 9504);
  putSetting(fx, `kakao_selected_household_v2251:${web.id}`, web.householdId);
  await say(fx, `단톡방 연결 ${inviteOf(fx, web)}`, { ...web.who, room: hex("k3-bind-explicit") });
  check(() => eq(selectionOf(fx, web.id), web.householdId, "#2 직접 고른 가계부는 방 연결 뒤에도 그대로"), "#2 explicit");
}, { selectBin: false });
// #2 (i): 흔적·구성원은 방 연결과 같은 가계부 잠금 안에서 본다 — 잠금이 잡혀 있으면 묻고, 잠금을 잡기 직전에 방 연결이 끝났으면 그 연결을 보고 묻는다.
await scene(async (fx) => {
  const web = addWebUser(fx, 9505);
  fx.db.accountbook_operation_locks.push({ operation_key: `household-settings-rmw:${web.householdId}`, owner: "settings-rmw:other-request", locked_until: new Date(Date.now() + 60_000).toISOString(), updated_at: new Date().toISOString() });
  await notAuto(fx, web.who, "방 연결이 가계부 잠금을 잡고 있는 동안", { userId: web.id });
  check(() => eq(autoMarkOf(fx, web.id), undefined, "#2 잠금 중 → 자동 선택 표시 없음"), "#2 busy");
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9506);
  const room = hex("k3-race");
  let bound = null, fired = false; // fired 를 먼저 세운다 — 방 연결도 같은 잠금을 잡으며 이 가로채기를 다시 지난다
  const restore = intercept(async ({ url, method, init }) => {
    if (!fired && method === "POST" && url.pathname.endsWith("/rpc/accountbook_claim_operation") && String(init?.body || "").includes(`household-settings-rmw:${web.householdId}`)) {
      fired = true;
      bound = await runtime.bindKakaoGroupByInviteCode(fx.env, { id: web.id }, room, inviteOf(fx, web));
    }
    return null;
  });
  const before = ids(fx);
  let reply;
  try { reply = await say(fx, "커피 4500원", web.who); } finally { restore(); }
  check(() => ok(bound?.ok === true, "#2 자동 선택이 잠금을 잡기 직전에 방 연결이 끝남(준비)"), "#2 race");
  check(() => ok(reply.text.startsWith(NOT_SAVED_HEAD), `#2 잠금 안에서 그 연결을 보고 묻는다 (${reply.text.slice(0, 40)})`), "#2 race");
  check(() => eq(JSON.stringify(added(fx, before)), "[]", "#2 방금 이어진 가계부에 저장하지 않는다"), "#2 race");
  check(() => eq(`${selectionOf(fx, web.id)}|${autoMarkOf(fx, web.id)}`, "undefined|undefined", "#2 선택·표시 없음"), "#2 race");
}, { selectBin: false });
// #1 확인하지 못하면(읽기 실패) 묻는다 — 로그인 연결 표 읽기 실패·그 가계부 구성원 읽기 실패. 구성원 읽기 실패 뒤에도 가계부 잠금은 풀려 방 연결이 된다.
const boom = () => new Response(JSON.stringify({ message: "boom" }), { status: 500, headers: { "content-type": "application/json" } });
await scene(async (fx) => {
  const user = hex("k3-identity-fail");
  await say(fx, "점심 9000원", { user });
  const uid = fx.db.users.find((u) => u.kakao_user_key === user)?.id;
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((r) => r.key !== `kakao_selected_household_v2251:${uid}`);
  fx.db.accountbook_user_identities ||= [];
  fx.db.accountbook_user_identities.push({ user_id: uid, provider: "local", provider_subject: "k3-fail-login", login_name: "k3-fail-login" });
  let hits = 0;
  const restore = intercept(async ({ url, method }) => {
    const q = decodeURIComponent(url.search);
    if (method === "GET" && url.pathname.endsWith("/accountbook_user_identities") && q.includes("provider=in.(kakao,local)") && q.includes("select=provider")) { hits += 1; return boom(); }
    return null;
  });
  try { await notAuto(fx, { user }, "로그인 연결 표 읽기 실패", { userId: uid }); } finally { restore(); }
  check(() => ok(hits > 0, "#1 로그인 연결 표를 읽으려 했다(준비)"), "#1 identity fail");
}, { selectBin: false });
await scene(async (fx) => {
  const web = addWebUser(fx, 9509);
  let hits = 0;
  const restore = intercept(async ({ url, method }) => {
    const q = decodeURIComponent(url.search);
    if (method === "GET" && url.pathname.endsWith("/household_members") && q.includes(`household_id=eq.${web.householdId}`) && q.includes("select=user_id") && q.includes("limit=2")) { hits += 1; return boom(); }
    return null;
  });
  try { await notAuto(fx, web.who, "구성원 읽기 실패", { userId: web.id }); } finally { restore(); }
  check(() => ok(hits > 0, "#1 구성원을 읽으려 했다(준비)"), "#1 members fail");
  check(() => eq(autoMarkOf(fx, web.id), undefined, "#1 구성원 읽기 실패 → 자동 선택 표시 없음"), "#1 members fail");
  const bound = await say(fx, `단톡방 연결 ${inviteOf(fx, web)}`, { ...web.who, room: hex("k3-after-members-fail") });
  check(() => ok(bound.text.startsWith("✅ 단톡방 연결 완료"), `#1 구성원 읽기 실패 뒤에도 잠금이 풀려 방 연결이 된다 (${bound.text.slice(0, 30)})`), "#1 members fail");
}, { selectBin: false });
// #2 (ii) 지울 때는 선택 값이 아직 그 가계부일 때만 — 자동 선택 뒤 사람이 다른 가계부를 고른 선택은 방 연결이 지우지 않는다(표시는 지운다).
await scene(async (fx) => {
  const web = addWebUser(fx, 9510);
  await say(fx, "커피 4500원", web.who);
  check(() => eq(autoMarkOf(fx, web.id), web.householdId, "#2 자동 선택 준비"), "#2 reselect");
  fx.db.households.push({ id: "house-web9510-b", name: "두 번째 가계부", invite_code: "W9510Y", created_at: "2026-12-02T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: "house-web9510-b", user_id: web.id, role: "owner", created_at: "2026-12-02T00:00:00.000Z" });
  const list = await say(fx, "가계부 바꾸기", web.who);
  check(() => ok(list.text.startsWith(TEXT.choiceTitle), `#2 가계부 둘 → 목록 (${list.text.slice(0, 40)})`), "#2 reselect");
  const chosen = await say(fx, "두 번째 가계부", web.who);
  check(() => eq(selectionOf(fx, web.id), "house-web9510-b", `#2 사람이 두 번째 가계부를 고름 (${chosen.text.slice(0, 40)})`), "#2 reselect");
  const bound = await say(fx, `단톡방 연결 ${inviteOf(fx, web)}`, { ...web.who, room: hex("k3-reselect-room") });
  check(() => ok(bound.text.startsWith("✅ 단톡방 연결 완료"), `#2 첫 가계부 방 연결 (${bound.text.slice(0, 30)})`), "#2 reselect");
  check(() => eq(selectionOf(fx, web.id), "house-web9510-b", "#2 방 연결은 사람이 고른 다른 가계부 선택을 지우지 않는다"), "#2 reselect");
  check(() => eq(autoMarkOf(fx, web.id), undefined, "#2 방 연결은 그 가계부의 자동 선택 표시를 지운다"), "#2 reselect");
}, { selectBin: false });
// Codex 처음 검토 #4: 1:1 ‘가계부 바꾸기’·‘가계부전환’ 은 후보가 하나여도 방 흔적이 있으면 목록에서 고르게 한다(흔적 없는 하나는 예전처럼 바로 고른다).
await scene(async (fx) => {
  const web = addWebUser(fx, 9507);
  await say(fx, `단톡방 연결 ${inviteOf(fx, web)}`, { ...web.who, room: hex("k3-switch-room") });
  for (const command of ["가계부 바꾸기", "가계부전환"]) {
    const reply = await say(fx, command, web.who);
    check(() => ok(reply.text.startsWith(TEXT.choiceTitle), `#4 방 흔적 있는 하나 ‘${command}’ → 목록 (${reply.text.slice(0, 40)})`), `#4 ${command}`);
    check(() => eq(selectionOf(fx, web.id), undefined, `#4 ‘${command}’ 만으로는 고르지 않는다`), `#4 ${command}`);
    const before = ids(fx);
    const record = await say(fx, "점심 9000원", web.who);
    check(() => ok(record.text.startsWith(TEXT.notSaved), `#4 ‘${command}’ 뒤 1:1 기록 → 저장하지 않았다는 안내`), `#4 ${command}`);
    check(() => eq(JSON.stringify(added(fx, before)), "[]", `#4 ‘${command}’ 뒤 1:1 기록이 방 가계부에 들어가지 않는다`), `#4 ${command}`);
    await say(fx, "취소", web.who);
  }
  const picked = await say(fx, "가계부 바꾸기", web.who);
  check(() => ok(picked.text.startsWith(TEXT.choiceTitle), "#4 목록 다시"), "#4 pick");
  const chosen = await say(fx, "1", web.who);
  check(() => ok(chosen.text.startsWith("✅ ‘내 가계부’ 가계부를 선택했어요."), `#4 번호로 고르면 선택 (${chosen.text.slice(0, 40)})`), "#4 pick");
  check(() => eq(selectionOf(fx, web.id), web.householdId, "#4 번호로 고른 선택"), "#4 pick");
  const plain = addWebUser(fx, 9508);
  const direct = await say(fx, "가계부 바꾸기", plain.who);
  check(() => ok(direct.text.startsWith("✅ ‘내 가계부’ 가계부를 선택했어요."), `#4 방 흔적 없는 하나는 바로 고른다 (${direct.text.slice(0, 40)})`), "#4 plain");
  check(() => eq(selectionOf(fx, plain.id), plain.householdId, "#4 방 흔적 없는 하나 선택"), "#4 plain");
}, { selectBin: false });

// ── 6. 긴 입력 시간(Codex 처음 검토 — 새 정규식·줄마다 판정이 1,000자 넘는 글에서 되돌아감 폭발·제곱 꼴로 늘지 않는다) ─────────────────────────
// validate-v229126-guards 와 같은 잣대: 같은 씨앗을 되풀이한 350자·1,400자 글(안전망 1,500자 상한 아래)의 판정 시간 비가 8배 이하, 0.05 ms 밑은 0.05 ms 로 올린다.
// 예열 뒤 여러 번 되풀이한 묶음의 한 번 평균 가운데 가장 짧은 것을 쓰고, 넘으면 두 번까지 다시 잰다(다른 검사와 함께 돌 때의 흔들림).
// 판정은 모듈 원본을 바로 불러 잰다(번들과 같은 코드). 이 판에 새로 든 꼴(받은 돈·내 계좌·한글 수 쌍·여러 줄·긴 줄 창)이 끝까지 도는 씨앗을 고른다.
{
  const GUARD = await import(new URL("../src/modules/kakao/request-guards.js", import.meta.url).href);
  const COMMANDS = await import(new URL("../src/modules/kakao/household-budget-commands.js", import.meta.url).href);
  const SIMPLE = await import(new URL("../src/modules/kakao/simple-commands.js", import.meta.url).href);
  const FLOOR = 0.05;
  const body = (seed, n) => seed.repeat(Math.ceil(n / seed.length)).slice(0, n);
  const best = (fn) => {
    fn();
    const started = performance.now();
    fn();
    const reps = Math.max(1, Math.min(64, Math.ceil(2 / Math.max(performance.now() - started, 0.001))));
    let min = Infinity;
    for (let batch = 0; batch < 5; batch += 1) {
      const at = performance.now();
      for (let i = 0; i < reps; i += 1) fn();
      min = Math.min(min, (performance.now() - at) / reps);
    }
    return min;
  };
  const ratioCheck = (label, timeOf) => {
    const short = best(() => timeOf(350));
    let long = best(() => timeOf(1400));
    for (let again = 0; again < 2 && Math.max(long, FLOOR) > 8 * Math.max(short, FLOOR); again += 1) long = Math.min(long, best(() => timeOf(1400)));
    check(() => ok(Math.max(long, FLOOR) <= 8 * Math.max(short, FLOOR), `시간 ${label}: 1,400자 ${long.toFixed(3)} ms 가 350자 ${short.toFixed(3)} ms 의 8배 이하`), "time");
  };
  const row = (amount, type = "expense", memo = "") => ({ transaction_date: TODAY, amount, type, memo: memo.slice(0, 160) });
  const GUARD_MODES = [
    // 지출 한 건: K4(준 사람·‘나한테’·맺는 말)·K5(내 계좌) 가 끝까지 돈다.
    ["지출 한 건", ["민수가 나한테 ", "나한테 보냈어 ", "민수가 나한테 보냈어 ", "민수가 ", "보냈던 ", "입금함 ", "급하다고 해서 ", "나한테", "보냈어",
      "내 통장에서 ", "내 통장에서 내 다른 통장으로 ", "계좌 간 이체 ", "통장 간 이체 수수료 ", "내 계좌로 옮김 "], (text) => [row(4500, "expense", text)]],
    // 두 건: 여러 줄 줄마다 판정(#11)·한글 수 쌍(#14·#15) 앞 거르기.
    ["두 건", ["만삼천 이백원 ", "만 이백 ", "백오원 십원 ", "오천 이천원 ", "이 ", "만 ", "\n", "\n민수가 나한테 1만 보냈어 ", "\n택시 만삼천 이백원 ", "\n내 통장에서 내 다른 통장으로 "],
      (text) => [row(4500, "expense", text), row(3000)]],
    // 한글 수 쌍 두 건(13,000·200): 쌍 판정이 줄 다시 읽기까지 돈다 — 긴 줄은 창 여덟 개까지.
    ["한글 수 쌍 두 건", ["택시 만삼천 이백원 ", "만삼천 이백원 ", "만 ", "삼천 이백 ", "\n택시 만삼천 이백원 ", "\n만삼천 이백원 저녁 "], (text) => [row(13000, "expense", text), row(200)]],
  ];
  for (const [label, seeds, rowsOf] of GUARD_MODES) {
    for (const seed of seeds) {
      for (const [where, shape] of [["가운데", (n) => `커피 4500 ${body(seed, n)} 빵 3000`], ["한 줄", (n) => body(seed, n)]]) {
        ratioCheck(`안전망 ${label} 씨앗 ${JSON.stringify(seed)} ${where}`, (n) => { const text = shape(n); GUARD.kakaoRecordGuardV229120(text, rowsOf(text), TODAY); });
      }
    }
  }
  // 새 고정 조회 말(K1·K2e·#8): 맨 앞에 붙는 꼴이라 긴 글에서도 곧 끝난다.
  for (const seed of ["이번 ", "지난 ", "저번 ", " ", "?", "이번 달 얼마 남았", "잔액 ", "주간 ", "기록 ", "지난달 목록 "]) {
    ratioCheck(`조회 말 씨앗 ${JSON.stringify(seed)}`, (n) => {
      const text = body(seed, n);
      COMMANDS.isKakaoPeriodRecordAskV229159(text);
      COMMANDS.parseKakaoSummaryRange(text);
      SIMPLE.isKakaoBudgetLeftAskV229159(text);
    });
  }
  // 여러 줄 글의 줄 다시 읽기(#11)는 줄마다 해석기를 부른다. 받은 돈·내 계좌 말이 든 줄이 수백 줄인 1,480자 글에서 안전망이 글 전체 해석보다 오래
  // 걸렸다(1.2~1.5배 — 고치기 전 이 커밋에서 잰 값). 다시 읽는 줄을 25줄까지로 둔 뒤의 안전망은 같은 글 전체 해석 시간의 0.75배 이하다
  // (실제 해석 결과를 넘겨 재고, 두 시간을 같은 때에 견준다 — 기계 빠르기에 기대지 않는다).
  const PARSER = await import(new URL("../src/modules/nlu/transaction-parser.js", import.meta.url).href);
  const LONG_LINES = (seed) => `커피 4500\n${body(`\n${seed}`, 1468)}\n빵 3000`;
  for (const seed of ["통장간이체", "나한테", "내 통장으로 옮", "나한테 1원"]) {
    const text = LONG_LINES(seed);
    const rows = PARSER.parseMultipleTransactions(text, {});
    const guardOf = () => GUARD.kakaoRecordGuardV229120(text, rows, TODAY);
    const parseOf = () => PARSER.parseMultipleTransactions(text, {});
    let guard = best(guardOf), parse = best(parseOf);
    for (let again = 0; again < 2 && guard > 0.75 * parse; again += 1) { guard = Math.min(guard, best(guardOf)); parse = Math.min(parse, best(parseOf)); }
    check(() => ok(guard <= 0.75 * parse, `시간 줄 다시 읽기 씨앗 ${JSON.stringify(seed)}: ${text.length}자(${text.split("\n").length}줄) 안전망 ${guard.toFixed(2)} ms 가 글 전체 해석 ${parse.toFixed(2)} ms 의 0.75배 이하`), "time reread");
  }
  // 상한의 경계: 받은 돈 말 줄이 25번째로 걸리는 줄이면 묶음 전체를 막고, 26번째부터는 이 판 전처럼 보지 않는다(시간 상한 — 그 뒤 줄은 예전대로 저장).
  for (const [harmless, expected] of [[24, "26번째 줄 ‘민수가 나한테 5만원 보냈어’"], [25, null]]) {
    const text = ["커피 4500", ...Array(harmless).fill("통장간이체"), "민수가 나한테 5만원 보냈어"].join("\n");
    const rows = PARSER.parseMultipleTransactions(text, {});
    const got = GUARD.kakaoRecordGuardV229120(text, rows, TODAY);
    const label = `줄 다시 읽기 상한: 앞에 걸리기만 하는 줄 ${harmless}개`;
    check(() => eq(rows.length, 2, `${label} 해석 두 건`), label);
    check(() => eq(got ? `${got.kind}|${got.text.split("\n")[1]}` : null, expected ? `type_conflict|${expected}` : null, `${label} → ${expected ? "묶음 막음" : "보지 않음"}`), label);
  }
}

if (failures.length) {
  console.error(`실패 ${failures.length}건:\n${failures.map((line) => `  - ${line}`).join("\n")}`);
  process.exit(1);
}
done();
