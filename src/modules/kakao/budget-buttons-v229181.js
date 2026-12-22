// @build:imports-start
import { stripKakaoBotMention } from "./request-guards.js";
import { getKakaoBotGroupKey } from "./group-links-first-record.js";
import { stableShortHash } from "./identity-chat-first.js";
// @build:imports-end
// V22.9.181 R3(A8-06·B10-12·B10-13) 예산 설정 단계의 전용 단추.
//
// 까닭: 금액 단추가 보통 말(‘30만원’)을 보내, 설정이 끝나거나 취소된 뒤 누르면 그 금액의 지출로 저장됐다(1:1·단톡방 모두, 단톡방에서는 다른 사람이 눌러도). 확인 단추(‘설정하기’)는 질문마다
// 같은 글이라, 취소한 30만원 질문의 단추를 누르면 지금 묻는 100만원이 저장됐다. 이제 금액 단추는 이 단계에서만 뜻이 있는 말(‘예산액30만원’)을, 확인 단추는 그 질문의 표식을 실은
// 말(‘설정하기(kqm)’)을 보낸다. 라우터(skill-handler.js kakaoRouteFactsV229165)가 받은 글 전체가 정확히 이 꼴인지 해석·수정 창·다른 단계·첫 기록보다 먼저 보고, 맞는 단계가 없으면 아무것도
// 만들거나 저장하지 않고 답한다(guided-flows.js answerKakaoBudgetButtonV229181).
// 단톡방 단추는 이름 = 보내는 글이고 14자 안이어야 한다(response-builders.js kakaoGroupChoiceButtons). 1:1 도 같은 글이다. 표식 글자는 분류 단계 단추(edit-session-v4.js)와 같은 영문 소문자다 —
// 숫자나 금액을 넣지 않는다(앞 판으로 되돌려도 기록으로 읽히지 않는 글).
const KAKAO_BUDGET_AMOUNT_BUTTON_V229181 = /^예산액(30|50|100)만원$/;
const KAKAO_BUDGET_CONFIRM_BUTTON_V229181 = /^설정하기\(([a-z]{3})\)$/;
const KAKAO_BUDGET_MARK_LETTERS_V229181 = "abcdefghjkmnpqrstuvwyz";

// 받은 글(봇 부르기만 뗀다 — 글자 다듬기 전)이 전용 단추인가. 조금이라도 다르면 아니다.
function parseKakaoBudgetButtonV229181(raw = "") {
  const text = stripKakaoBotMention(String(raw || "").trim());
  const amount = KAKAO_BUDGET_AMOUNT_BUTTON_V229181.exec(text);
  if (amount) return { kind: "amount", text, amount: Number(amount[1]) * 10000 };
  const confirm = KAKAO_BUDGET_CONFIRM_BUTTON_V229181.exec(text);
  return confirm ? { kind: "confirm", text, mark: confirm[1] } : null;
}

// 질문 하나의 표식. 같은 가계부·달·분류·금액을 다시 물어도 때가 다르면 다른 표식이다.
function kakaoBudgetQuestionMarkV229181(...parts) {
  let n = parseInt(stableShortHash(`kakao-budget-question:v229181:${parts.join("|")}`), 36);
  let mark = "";
  for (let k = 0; k < 3; k += 1) { mark += KAKAO_BUDGET_MARK_LETTERS_V229181[n % 22]; n = Math.floor(n / 22); }
  return mark;
}
// 확인 단추의 글. 표식 없는 상태는 앞 판이 연 질문이다(그 질문의 단추는 ‘설정하기’).
const kakaoBudgetConfirmWordV229181 = (mark = "") => /^[a-z]{3}$/.test(String(mark || "")) ? `설정하기(${mark})` : "설정하기";

// 앞 판까지의 금액 단추가 보내던 맨 금액. 사용자 결정(2026-12-22 추천대로): 단톡방에서만, 글 전체가 정확히 이 셋일 때 저장하기 전에 한 번 묻는다(대화에 남은 옛 단추를 다른 사람이 눌러도
// 지출이 되지 않게). 1:1 과 ‘지출 30만원’·‘30만원 의자’ 는 예전 그대로다. 열린 수정 창·예산 금액 단계가 받는 말은 여기까지 오지 않는다(저장 직전 안전망 자리에서만 쓴다).
function kakaoRoomBareAmountAskV229181(raw = "", payload = {}) {
  const word = stripKakaoBotMention(String(raw || "").trim());
  if (!/^(?:30|50|100)만원$/.test(word) || !getKakaoBotGroupKey(payload)) return null;
  return {
    kind: "budget_tap",
    text: `‘${word}’만으로는 쓴 돈인지 예산인지 알 수 없어 저장하지 않았어요.\n쓴 돈이면 ‘지출 ${word}’, 들어온 돈이면 ‘수입 ${word}’을 눌러 주세요. 예산은 ‘예산설정’부터 다시 골라 주세요.`,
    quickReplies: [[`지출 ${word}`, `지출 ${word}`], [`수입 ${word}`, `수입 ${word}`], ["예산설정", "예산설정"]],
  };
}
// @build:exports-start
export {
  kakaoBudgetConfirmWordV229181, kakaoBudgetQuestionMarkV229181, kakaoRoomBareAmountAskV229181,
  parseKakaoBudgetButtonV229181,
};
// @build:exports-end
