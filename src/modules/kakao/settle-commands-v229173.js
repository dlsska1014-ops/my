// @build:imports-start
import { markKakaoNluOutcomeV229148, rememberOpsEvent } from "../runtime/ops-telemetry.js";
import {
  KAKAO_CHATBOT_INVITE_LABEL_V229177, kakaoChatbotInviteUrlV229177,
} from "../public/site-config.js";
import { deferKakaoAfterReply, safeError } from "../runtime/leases.js";
import { householdPersonLabels } from "../data/households-members-rows.js";
import { safeArray } from "../admin/backup-compare.js";
import {
  BULK_LIMIT_V229173, readBulkUndoV229173, runBulkChangeV229173, settledCountTextV229173,
  settledRefundMarkRowsV229173, settledSumV229173, undoBulkV229173,
} from "../features/settled-marks-v229173.js";
import { canManageMyHousehold } from "../my/access-control.js";
import { memberCanBeSpender } from "../my/transactions.js";
import {
  KAKAO_INVITE_ROOM_BUTTON_V229176, isUncertainStorageWrite, kakaoInviteButtonOnV229176,
  kakaoLinkButton, kakaoNextStepReply, kakaoText, kakaoTextWithLinkCardV229177,
} from "./response-builders.js";
import { getKakaoEditSessionV4, saveKakaoEditSessionV4 } from "./edit-session-v4.js";
import { isSessionExpired, josa } from "./edit-state-machine.js";
import {
  clearKakaoFlowState, clearKakaoFlowStateIfUnchangedV229159, getKakaoFlowState, saveKakaoFlowState,
  saveKakaoFlowStateIfUnchangedV229159,
} from "./guided-flow-state.js";
import { getKakaoBotGroupKey } from "./group-links-first-record.js";
import { stableShortHash } from "./identity-chat-first.js";
import {
  KAKAO_SETTLEMENT_TIME_WORD_V229164, kakaoBulkUndoWordV229173, kakaoRangeFromKeyV229178,
  kakaoRangeGuideTextV229178, kakaoRangeMdV229178, kakaoRangeSettleOnV229178, kakaoRangeTextV229178,
  kakaoRangeUndoWordV229178, kakaoSettlementMonthGuideTextV229164, kakaoSettlementMonthLabelV229164,
  kakaoSettlementParts, parseKakaoSettleRangeV229178, parseKakaoSettlementMonthV229164,
  readKakaoSettlementMonthV229173, readKakaoSettlementRangeV229178,
} from "./simple-commands.js";
import { isKakaoNoTalkV229185, isKakaoStopTalkV229185 } from "./plain-talk-v229185.js";
import { extractAmount, normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.173 카톡에서 정산 완료로 표시하기·미정산 내역 보기·지출자 한꺼번에 바꾸기·되돌리기(사용자 2026-12-16 — 웹의 ‘여러 건 고르기’ 와 같은 값·같은 저장).
//
// 받는 말(문장 전체가 이 꼴일 때만. 금액이 든 말은 기록이다):
//  · ‘이번 달 정산 완료’·‘11월 정산 끝났어’ — 건수·합계를 보이고 [11월 7건 표시하기] 를 눌러야 표시한다. 물음표로 끝나면 명령이 아니라 그 달 정산 답이다.
//  · ‘미정산 내역’·‘지난달 정산 안 한 거 보여줘’ — 보기만.
//  · ‘이번 달 민지 지출을 모두 준호 지출로 바꿔줘’·‘지출자를 민지에서 준호로 바꿔줘’ — 건수·합계와 정산이 어떻게 달라지는지 보이고 [11월 민지→준호 바꾸기] 를 눌러야 바꾼다.
//    이름은 이 가계부에 보이는 이름과 똑같아야 한다. 다르면 아무것도 바꾸지 않고 이름과 보내는 법을 알린다.
//  · ‘정산 완료 되돌리기’·‘지출자 되돌리기’ — 그 사람이 마지막에 한꺼번에 바꾼 것 하나를 되돌린다(7일).
// 바꾸는 일은 소유자·관리자만 한다. 정산 완료로 표시한 기록의 지출자는 바꾸지 않는다(몇 건인지 알린다).
//
// 되묻는 동안 흐름 줄 하나(settle_month·bulk_payer, 30분)를 남긴다. 기록 번호 대신 대상 기록의 지문을 담고, 누를 때 다시 읽어 지문이 다르면 새 숫자로 다시 묻는다.
// 단톡방 단추는 이름을 그대로 보낸다 — 승인 단추 이름에 달과 건수·사람을 넣어, 대화에 남은 앞 카드의 단추가 지금 확인을 승인하지 않게 한다. 새로 바꾸라는 말이 오면 앞 확인은 먼저 닫는다.
// ‘네’ 같은 짧은 말은 무엇에 대한 답인지 알 수 없어 물은 지 5분 안에만 승인으로 보고, 그 뒤에는 같은 확인을 다시 보인다. 물을 때 열려 있던 수정 창은 닫는다(못 닫으면 묻지 않는다).
// 누르면 가계부 잠금 안에서 다시 읽어 견준 뒤 흐름을 닫고(읽은 값 그대로일 때만 — 두 번 눌러도 한 번만) 저장한다.
const KAKAO_BULK_MONTH_V229173 = String.raw`((?:이번|지난|저번)\s?달|이달|금월|전월|전달|(?:\d{4}\s?년\s?)?\d{1,2}\s?월(?:\s?달)?)`;
const KAKAO_BULK_HEAD_V229173 = String.raw`^(?:${KAKAO_BULK_MONTH_V229173}(?:\s?(?:에|의|은|는|엔|치|분|거|것|꺼))?\s?)?`;
const KAKAO_BULK_PLEASE_V229173 = String.raw`(?:줘|줘요|주세요|줄래|줄래요|주라|놔|놔\s?줘|놔\s?주세요)`;
const KAKAO_BULK_DID_V229173 = String.raw`(?:했어|했어요|했습니다|했음|했다|함|됐어|됐어요|됐습니다|됐음|됐다|됨)`;
const KAKAO_SETTLE_HEAD_V229173 = `${KAKAO_BULK_HEAD_V229173}${String.raw`(?:(?:공동\s?)?(?:생활비|경비|회비|지출|가계부)(?:을|를|은|는)?\s?)?`}`;
const KAKAO_SETTLE_DONE_V229173 = new RegExp(`${KAKAO_SETTLE_HEAD_V229173}${String.raw`(?:(?:다|모두|전부|싹)\s?)?정산(?:을|은|는|도)?\s?(?:(?:다|모두|전부|싹)\s?)?(?:완료|끝|마무리|표시)(?:로|이야|(?:된|한)\s?(?:걸|것으)로)?(?:\s?(?:표시|처리|체크|저장)(?:로)?)?`}(?:${String.raw`\s?(?:좀\s?)?(?:요|하기|하자|할게|할게요|할래|할래요|두자|해|났어|났어요|났습니다|났음|났다|남|냈어|냈어요|냈습니다|냈음|냈다|냄|부탁해|부탁해요|부탁드려요|(?:해|시켜|바꿔)\s?${KAKAO_BULK_PLEASE_V229173}|${KAKAO_BULK_DID_V229173})`})?$`);
// 묻는 말일 수도 있는 꼴(‘정산 다 했어’) — 물음표가 있으면 예전 답(그 말의 정산 답·달 안내)에 맡긴다.
const KAKAO_SETTLE_DONE_LOOSE_V229173 = new RegExp(`${KAKAO_SETTLE_HEAD_V229173}${String.raw`(?:(?:다|모두|전부|싹)\s?정산(?:을)?\s?${KAKAO_BULK_DID_V229173}|정산(?:을|은|는|도)?\s?(?:(?:다|모두|전부|싹)\s?${KAKAO_BULK_DID_V229173}|(?:(?:다|모두|전부|싹)\s?)?(?:마쳤어|마쳤어요|마쳤습니다|마쳤음|마침)))`}$`);
const KAKAO_UNSETTLED_ASK_V229173 = new RegExp(`${KAKAO_BULK_HEAD_V229173}${String.raw`(?:아직\s?)?(?:미\s?정산(?:된|한|인)?|정산\s?(?:아직\s?)?(?:안\s?(?:한|된|했던|끝난)|못\s?한|(?:하지|되지)\s?않은)|(?:안\s?(?:한|된)|남은)\s?정산|정산\s?(?:할|남은)(?=\s?(?:내역|거|것|건|기록|지출|목록|금액)))(?:\s?(?:내역|거|것|건|기록|지출|목록|항목|금액))?(?:들)?(?:만|은|는|이|가|을|를)?(?:\s?(?:좀\s?)?(?:보여|알려)\s?${KAKAO_BULK_PLEASE_V229173}|\s?(?:보기|뭐야|뭐\s?있어|뭐가\s?있어|있어|있나|얼마야|얼마|몇\s?건(?:이야)?))?`}$`);
// 되돌리는 말. ‘취소’ 는 따로 본다 — 되묻는 중이면 그 물음의 취소이고, 열린 수정 창에서는 그 창의 취소다.
const KAKAO_BULK_BACK_V229173 = String.raw`(?:되돌리기|되돌리자|되돌릴래|되돌릴래요|되돌려(?:\s?${KAKAO_BULK_PLEASE_V229173})?|원래대로(?:\s?(?:해|돌려|바꿔)\s?${KAKAO_BULK_PLEASE_V229173})?|원상\s?복구(?:\s?해\s?${KAKAO_BULK_PLEASE_V229173})?)`;
const KAKAO_BULK_CANCEL_V229173 = String.raw`(취소(?:하기|할래|할래요|할게|할게요|\s?해\s?${KAKAO_BULK_PLEASE_V229173})?|해제(?:하기|\s?해\s?${KAKAO_BULK_PLEASE_V229173})?)`;
const KAKAO_BULK_UNDO_V229173 = Object.freeze([
  ["settle", new RegExp(`${KAKAO_BULK_HEAD_V229173}${String.raw`정산(?:\s?(?:완료|끝))?(?:한\s?(?:거|것))?(?:\s?(?:표시|처리|체크))?(?:를|을)?\s?`}(?:${KAKAO_BULK_BACK_V229173}|${KAKAO_BULK_CANCEL_V229173})$`)],
  ["payer", new RegExp(`${KAKAO_BULK_HEAD_V229173}${String.raw`지출자(?:를|을)?(?:\s?(?:일괄|한꺼번에|한\s?번에|모두|전부|다))?(?:\s?(?:변경|바꾸기|수정|바꾼))?(?:한)?(?:\s?(?:거|것))?(?:를|을)?\s?`}(?:${KAKAO_BULK_BACK_V229173}|${KAKAO_BULK_CANCEL_V229173})$`)],
  ["any", new RegExp(`${KAKAO_BULK_HEAD_V229173}${String.raw`(?:일괄|한꺼번에|한\s?번에)\s?(?:변경|바꾸기|수정|처리|바꾼)(?:한)?(?:\s?(?:거|것))?(?:를|을)?\s?`}(?:${KAKAO_BULK_BACK_V229173}|${KAKAO_BULK_CANCEL_V229173})$`)],
]);
// 이름 없이 부른 ‘지출자 일괄 변경’·‘일괄 변경’ — 보내는 법을 알린다(예전에는 ‘일괄’ 을 사람 이름으로 찾았다).
const KAKAO_BULK_CHANGE_WORD_V229173 = String.raw`(?:바꾸기|바꾸는\s?(?:법|방법)|(?:변경|수정)(?:하기|\s?방법)?|(?:바꿔|변경|수정)(?:\s?해)?\s?${KAKAO_BULK_PLEASE_V229173})`;
const KAKAO_BULK_PAYER_HELP_V229173 = new RegExp(`${KAKAO_BULK_HEAD_V229173}${String.raw`(?:지출자(?:를|을)?\s?(?:일괄|한꺼번에|한\s?번에|여러\s?건|모두|전부|전체|다)|(?:일괄|한꺼번에|한\s?번에|여러\s?건)(?:\s?지출자(?:를|을)?)?)\s?`}${KAKAO_BULK_CHANGE_WORD_V229173}$`);
const KAKAO_BULK_VERB_V229173 = new RegExp(String.raw`\s?(?:바꾸기|바꾸자|바꿀래|바꿀게|(?:변경|수정)\s?(?:하기|하자|할래|할게|부탁해|부탁해요|부탁드려요|부탁드립니다)?|부탁해|부탁해요|부탁드려요|(?:바꿔|변경\s?해|수정\s?해|옮겨|고쳐|돌려)(?:\s?${KAKAO_BULK_PLEASE_V229173})?|해\s?${KAKAO_BULK_PLEASE_V229173})$`);
const KAKAO_BULK_ALL_V229173 = /^(?:(?:모두|전부|전체|다|싹|몽땅|일괄|한꺼번에|한번에)(?:를|을|로)?|모든)$/;
const KAKAO_BULK_NOUN_V229173 = /지출|기록|내역|거래|결제|소비|(?:쓴|낸|산)\s?(?:거|것|돈|걸)/;
// ‘지수 10 지출을 도윤 지출로’·‘하린2010 지출 모두 도윤 지출로’ — 앞뒤 두 쪽에 다 ‘지출’ 을 적은 말. 이름에 든 수를 방의 기록 길이 금액으로 읽지 않게 한다(‘모두’ 가 없으면 앞쪽이 ‘지출을’ 이어야 한다).
const KAKAO_BULK_BOTH_V229173 = /\S\s?(?:지출|기록|내역|거래|결제|소비)(?:을|를)?\s\S+(?:\s\S+)*?\s?(?:지출|기록|내역|거래|결제|소비|거|것)(?:으로|로)$/;
const KAKAO_BULK_OBJECT_V229173 = /(?:지출|기록|내역|거래|결제|소비)(?:을|를)\s/;
// 그 달 전체가 아니라 기록 하나를 가리키는 말·번호·금액이 든 말은 예전 길(방금 기록·NN번 고치기·새 기록)이다.
const KAKAO_BULK_ONE_ROW_V229173 = /^(?:방금|아까|마지막|최근|직전)|\d{1,3}\s?번(?!에)|\d[\d,.]*\s?(?:원|만원|천원|만|천)(?=\s|을|를|$)/;
const KAKAO_BULK_YES_V229173 = /^(?:네|넵|넹|예|응|웅|ㅇㅇ|ㅇㅋ|그래|그래요|좋아|좋아요|맞아|맞아요|확인|오케이|ok|okay|yes|진행해?|진행\s?해\s?(?:줘|주세요)|해\s?(?:줘|주세요))$/i;
const KAKAO_BULK_NO_V229173 = /^(?:취소|취소해\s?줘|그만|중단|아니|아니요|아니오|아냐|안\s?할래|안\s?할래요|안\s?해|나중에|no)$/i;
const KAKAO_BULK_SHOWN_V229173 = 10;
const KAKAO_BULK_YES_MS_V229173 = 5 * 60 * 1000;

// 명령 낱말만 볼 때의 글: 이모지와 끝 부호를 뗀다.
const KAKAO_BULK_EMOJI_V229173 = String.raw`\p{Extended_Pictographic}\p{Emoji_Modifier}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}`;
const KAKAO_BULK_EMOJIS_V229173 = new RegExp(`[${KAKAO_BULK_EMOJI_V229173}]+`, "gu");
function kakaoBulkTextV229173(text = "") {
  return normalizeText(String(text || "").replace(KAKAO_BULK_EMOJIS_V229173, " ")).replace(/\s+/g, " ").replace(/[\s.!~,…]+$/, "").trim();
}

// 이름이 든 말(지출자 바꾸기·승인 단추)의 글: 낱말에 붙은 이모지는 남긴다 — ‘도윤’ 과 ‘도윤❤️’ 는 다른 사람일 수 있다. 글 끝의 이모지·부호만 뗀다.
const KAKAO_BULK_TAIL_V229173 = new RegExp(String.raw`[\s.!~,…${KAKAO_BULK_EMOJI_V229173}]+$`, "u");
function kakaoBulkNamedTextV229173(text = "") {
  return normalizeText(String(text || "")).replace(/\s+/g, " ").replace(KAKAO_BULK_TAIL_V229173, "").trim();
}

// 달 말 → ‘YYYY-MM’. 말이 없으면 이번 달, 달력에 없는 달이면 "". 달을 읽는 규칙은 정산 답과 같다(‘12월’ 이 아직 오지 않았으면 작년 12월).
function kakaoBulkMonthV229173(word = "") {
  return word ? parseKakaoSettlementMonthV229164(`${word} 정산`)?.month || "" : currentMonthKst();
}

function parseKakaoSettleDoneV229173(text = "") {
  const t = kakaoBulkTextV229173(text);
  if (t.length > 40 || !/정산/.test(t)) return null;
  const asked = /[?？]/.test(String(text));
  const found = t.match(KAKAO_SETTLE_DONE_V229173) || (asked ? null : t.match(KAKAO_SETTLE_DONE_LOOSE_V229173));
  return found ? { month: kakaoBulkMonthV229173(found[1]), asked } : null;
}

function parseKakaoUnsettledAskV229173(text = "") {
  const t = kakaoBulkTextV229173(text);
  const found = t.length <= 40 && /정산/.test(t) ? t.match(KAKAO_UNSETTLED_ASK_V229173) : null;
  return found ? { month: kakaoBulkMonthV229173(found[1]) } : null;
}

function parseKakaoBulkUndoAskV229173(text = "") {
  const t = kakaoBulkTextV229173(text);
  if (t.length > 40 || !/되돌|원래대로|원상|취소|해제/.test(t)) return null;
  for (const [kind, shape] of KAKAO_BULK_UNDO_V229173) {
    const found = t.match(shape);
    if (found) return { kind, month: found[1] ? kakaoBulkMonthV229173(found[1]) : "", monthSaid: !!found[1], cancel: !!found[2], asked: /[?？]/.test(String(text)) };
  }
  return null;
}

// ‘… B(의 지출)로 바꿔줘’ 꼴. 이름은 여기서 정하지 않는다(구성원을 읽은 뒤 resolveKakaoBulkPeopleV229173). sure: 이름을 못 찾아도 이 명령으로 보고 보내는 법을 알릴 만큼 분명한 말.
// 금액으로 읽히는 글이 든 말(‘이번 달 점심 12000 지출로 해줘’·‘교통비 오만원 …’)은 기록이다 — 그 글까지 이름인 사람이 있을 때만 이 명령이 된다. 한두 자리 수(‘지수 10’)와, 앞뒤 두 쪽에
// 다 ‘지출’ 을 적은 말의 수(‘이번 달 하린2010 지출을 모두 도윤 지출로’)는 이름으로 본다.
function parseKakaoBulkPayerV229173(text = "") {
  const t = kakaoBulkNamedTextV229173(text);
  if (!t || t.length > 120) return null;
  if (KAKAO_BULK_PAYER_HELP_V229173.test(kakaoBulkTextV229173(text))) return { help: true };
  if (KAKAO_BULK_ONE_ROW_V229173.test(t) || !KAKAO_BULK_VERB_V229173.test(t)) return null;
  let body = t.replace(KAKAO_BULK_VERB_V229173, "").replace(/한 번에/g, "한번에").trim();
  let all = false, payer = false;
  for (;;) {
    const cut = body.lastIndexOf(" ");
    const last = body.slice(cut + 1);
    if (cut > 0 && KAKAO_BULK_ALL_V229173.test(last)) all = true;
    else if (cut > 0 && /^지출자(?:를|을)?$/.test(last)) payer = true;
    else if (cut <= 0 || last !== "좀") break;
    body = body.slice(0, cut);
  }
  if (!/.(?:으로|로)$/.test(body)) return null;
  const head = body.match(new RegExp(String.raw`^${KAKAO_BULK_MONTH_V229173}(?:에|의|은|는|엔|동안|치|분)?\s+(.+)$`));
  const month = kakaoBulkMonthV229173(head?.[1] || "");
  if (head) body = head[2];
  const tokens = body.split(" ");
  all ||= tokens.some((token) => KAKAO_BULK_ALL_V229173.test(token));
  payer ||= /지출자/.test(body);
  const said = KAKAO_BULK_NOUN_V229173.test(body) || payer;
  if (!said && !all) return null;
  const money = extractAmount(body.replace(/(?:으로|로)$/, ""))?.raw || "";
  const numbered = /^\d{1,2}$/.test(money), wide = !!head || all;
  const both = KAKAO_BULK_BOTH_V229173.test(body) && (all || KAKAO_BULK_OBJECT_V229173.test(body));
  return { month, tokens, wide, sure: said && ((wide && (!money || numbered)) || (both && (wide || numbered))) };
}

// 되묻기에 대한 답: yes 승인 · no 그만두기 · again 승인으로 보지 않고 같은 확인을 다시 보임(물음표가 든 말·물은 지 5분이 지난 ‘네’) · old 지금 확인의 단추가 아님(앞 카드의 단추) · "" 답이 아님.
// V22.9.178(Codex 처음 검토 P1-2): 기간 확인(data.range)의 단추 이름은 물결표를 지우지 않은 글로 견준다 — 이름 글(normalizeText)은 물결표를 빈칸으로 바꿔 ‘7/4 7 2건 표시하기’ 도
// 같은 이름이었다. 이름이 없는 확인(data.word "" — 앞서 쓴 이름이 다 겹친 때)은 물음표 없는 ‘네’ 로, 물은 지 5분 안에만 승인한다(그 확인의 글이 그렇게 알린다 — Codex 재검토
// P1-2: 예전에는 ‘확인’·‘응’·‘표시하기’ 도 승인이었다). 그때의 다른 승인 말은 같은 확인을 다시 보인다(again — 다시 보인 확인의 5분이 새로 시작된다).
function kakaoBulkAnswerV229173(text = "", { flow = "", data = {} } = {}) {
  const t = kakaoBulkTextV229173(text);
  // V22.9.185 N25: 취소하는 말 한 벌과 ‘표시하지 마세요’·‘바꾸지 마’ 도 그만두라는 말이다. 예전에는 못 알아들은 채 확인이 열려 있어, 이어서 보낸 ‘네’ 가 표시를 했다.
  if (KAKAO_BULK_NO_V229173.test(t) || isKakaoStopTalkV229185(t) || isKakaoNoTalkV229185(t) || /^(?:아직\s?)?(?:정산\s?)?(?:완료\s?)?(?:(?:로|처리|표시)\s?)?(?:표시하지|하지|바꾸지|누르지)\s?(?:마|마요|마세요|말아\s?(?:줘|주세요))$/.test(t)) return "no";
  const loose = t === (flow === "settle_month" ? "표시하기" : "바꾸기") || KAKAO_BULK_YES_V229173.test(t);
  const named = data?.range !== undefined ? kakaoRangeTextV229178 : kakaoBulkNamedTextV229173;
  const pressed = !!data?.word && named(text) === named(data.word);
  const marks = (value) => (String(value).match(/[?？]/g) || []).length; // 이름에 든 물음표는 단추에도 있다.
  const fresh = Date.now() - Number(data?.at) < KAKAO_BULK_YES_MS_V229173;
  if (data?.word === "" && loose) return t === "네" && !marks(text) && fresh ? "yes" : "again";
  if (loose || pressed) return marks(text) > (pressed ? marks(data.word) : 0) || (loose && !fresh) ? "again" : "yes";
  return isKakaoBulkButtonWordV229173(text) ? "old" : "";
}

// 되묻기의 승인 단추 이름(‘11월 7건 표시하기’·‘11월 지수→도윤 바꾸기’, 일 년이 넘은 달은 ‘2025년11월 …’). 흐름이 닫힌 뒤나 다른 단계가 열려 있을 때 눌러도 그 단계의 값(이름·금액)이 되지 않게 이 말은 늘 이 파일이 받는다.
// 달 없이 손으로 쓴 ‘표시하기’·‘바꾸기’ 는 이 확인이 열려 있을 때만 답이다(열린 수정 창에서는 예전처럼 그 창의 값).
const KAKAO_BULK_BUTTON_V229173 = /^(?:\d{4}년)?(?:1[0-2]|[1-9])월 (?:(?:\d{1,5}건 )?(?:표시하기|표시할게요|바꾸기|바꿀게요)|\S(?:.*\S)?→\S(?:.*\S)? (?:바꾸기|바꿀게요|변경))$/;
// V22.9.178: 기간 정산 완료의 승인 단추(‘12/20~22 2건 표시하기’·‘12/30~1/2 표시하기’, 긴 기간은 ‘11/30~12/31 표시’ — 늘 14자 안). 물결표를 지우지 않은 글로 본다.
// 이름에 늘 기간 전체를 넣는다(다른 기간을 물었던 카드의 단추가 지금 확인과 이름이 같아지지 않게 — 달 단추에 달이 드는 것과 같다. Codex 처음 검토 P1-1: 시작 날만 쓰던 이름은
// 시작 날이 같은 기간끼리 겹쳤다).
const KAKAO_RANGE_BUTTON_V229178 = /^(\d{1,2}\/\d{1,2}~(?:\d{1,2}\/)?\d{1,2}) (?:\d{1,5}건 )?(?:표시하기|표시할게요|표시)$/;
function isKakaoBulkButtonWordV229173(text = "") {
  const t = kakaoBulkNamedTextV229173(text);
  return t.length <= 40 && (KAKAO_BULK_BUTTON_V229173.test(t) || KAKAO_RANGE_BUTTON_V229178.test(kakaoRangeTextV229178(text)));
}

// 단추 이름이 가리키는 정산 말: 달 단추는 그 달(‘11월 정산’), 기간 단추는 그 기간(‘정산 12/20~12/22’ — 그 기간을 지금 정할 수 없으면 ‘정산’).
function kakaoBulkButtonSettlementWordV229178(text = "") {
  const found = kakaoRangeTextV229178(text).match(KAKAO_RANGE_BUTTON_V229178);
  if (!found) return kakaoSettlementWordV229173(kakaoBulkButtonMonthV229173(text));
  const range = parseKakaoSettleRangeV229178(`정산 ${found[1]}`);
  return range && !range.error ? range.word : "정산";
}

// V22.9.178: 기간 정산 말(‘정산 12/20~12/22’·‘12/20~22 정산 완료’ — 정산하지 않는 기간도)과 그 승인 단추. 물결표가 있어야 읽히는데 normalizeText 가 물결표를 지우므로,
// 글을 먼저 다듬어 보는 곳(단계 흐름 끊기·가계부 이름 거르기·반복 막기)은 다듬기 전의 글로 이 판정을 따로 부른다.
function isKakaoRangeSettleWordV229178(text = "") {
  return !!parseKakaoSettleRangeV229178(text) || KAKAO_RANGE_BUTTON_V229178.test(kakaoRangeTextV229178(text));
}

// 이 파일이 받는 명령인가(확인 낱말 빼고). 열려 있던 다른 단계 흐름을 끊고, 8초 반복 막기에서 빠진다. V22.9.178: 기간 정산·기간 정산 완료 말도 든다(운영 변수로 꺼도 — 그때는 달 안내).
function isKakaoSettleBulkCommandV229173(text = "") {
  const payer = parseKakaoBulkPayerV229173(text);
  return !!(parseKakaoSettleDoneV229173(text) || parseKakaoUnsettledAskV229173(text) || parseKakaoBulkUndoAskV229173(text) || payer?.help || payer?.sure || parseKakaoSettleRangeV229178(text));
}

// 열린 수정 창의 값이 아닌 말. ‘지출자 변경 취소’ 처럼 취소하는 말은 그 창의 취소일 수 있어 창이 먼저 받는다(‘정산 완료 취소’ 는 정산 말이라 비켜 간다).
function isKakaoSettleBulkOverEditV229173(text = "") {
  const undo = parseKakaoBulkUndoAskV229173(text);
  if (undo) return undo.kind === "settle" || !undo.cancel;
  return isKakaoBulkButtonWordV229173(text) || isKakaoSettleBulkCommandV229173(text);
}

// 제때 답하지 못했을 때: 누르면 바뀌는 말은 다시 누르라고 하지 않고 그 달 정산에서 보라고 한다. 되묻거나 보기만 하는 말은 아무것도 바꾸지 않았으니 다시 보내면 된다
// (늦은 답이 나간 뒤에는 확인을 열지 않는다 — openKakaoBulkAskV229173).
// V22.9.178: 기간 되돌리기(‘7/4~7 되돌리기’)도 누르면 바뀌는 말이다. Codex 처음 검토 P2-7: 물음표로 물은 완료 말(‘7/4~7 정산 완료?’·‘지난달 정산 완료했어?’)은 물음표를 떼고
// 다시 보내면 완료 명령이 되므로 그 기간·달의 정산 말을 권한다.
// Codex 재검토 P1-3: 승인으로 쓰이는 짧은 답(‘네’·‘확인’·‘표시하기’ …)의 늦은 답에는 그 말을 다시 보내는 단추를 달지 않는다 — 나중에 누르면 그때 열린 다른 확인을 승인했다
// (예전 일반 늦은 답 — ‘잠시 뒤 ‘네’ 버튼을 눌러…’). 결과를 볼 말은 이 요청이 읽은 열린 확인(ask — guided-flow-state.js)의 기간·달 정산 말이고, 모르면 단추 없이 알린다.
// P2-10: 기간 정산을 끈 때(rangeOn false)는 기간 말 대신 달 말을 권하고, 물음표로 물은 완료 말의 기간을 정할 수 없으면(앞날 등) ‘정산’ 을 권한다.
function kakaoSettleBulkDeferredReplyV229173(text = "", { rangeOn = true, ask = null } = {}) {
  const yes = isKakaoApprovalWordV229178(text), button = isKakaoBulkButtonWordV229173(text), undo = parseKakaoBulkUndoAskV229173(text), range = parseKakaoSettleRangeV229178(text);
  if (yes || button || undo || range?.kind === "undo") {
    const word = yes ? (ask ? kakaoBulkAskLookWordV229178(ask, rangeOn) : "")
      : button ? (rangeOn ? kakaoBulkButtonSettlementWordV229178(text) : kakaoSettlementWordV229173(kakaoBulkButtonMonthV229173(text))) : undo ? kakaoSettlementWordV229173(undo.month) : (rangeOn && range.word) || "정산";
    return kakaoText(`확인이 조금 늦어지고 있어요 😊\n같은 ${yes ? "답을 다시 보내지" : "단추를 다시 누르지"} 말고 잠시 뒤 ${word ? `‘${word}’에서` : "결과를"} 확인해 주세요.`, word ? [[word, word]] : []);
  }
  if (!isKakaoSettleBulkCommandV229173(text)) return null;
  // V22.9.178: 기간 말은 물결표를 지우지 않은 글로 권한다(‘정산 12/20~12/22’).
  const done = range ? null : parseKakaoSettleDoneV229173(text);
  const asked = range ? (range.asked ? (rangeOn && range.word) || "정산" : "") : done?.asked && done.month ? kakaoSettlementWordV229173(done.month) : "";
  const word = asked || (range ? (rangeOn ? kakaoRangeTextV229178(text) : "정산") : kakaoBulkTextV229173(text));
  return kakaoText(`확인이 조금 늦어지고 있어요 😊\n아직 아무것도 바꾸지 않았어요. 잠시 뒤 ${word.length > 14 ? "같은 내용을" : `‘${word}’${josa(word, "을를")}`} 다시 보내 주세요.`, kakaoBulkButtonsV229173([word]));
}

// 승인으로 쓰이는 짧은 답: 이 파일의 승인 말(KAKAO_BULK_YES_V229173·‘표시하기’·‘바꾸기’)과 수정 확인의 승인 말(edit-state-machine.js — ‘맞음’·‘ㅇ’·‘y’).
function isKakaoApprovalWordV229178(text = "") {
  const t = kakaoBulkTextV229173(text);
  return KAKAO_BULK_YES_V229173.test(t) || /^(?:표시하기|표시할게요|바꾸기|바꿀게요|맞음|ㅇ|y)$/i.test(t);
}
// 열린 확인의 결과를 볼 말: 기간 확인이면 그 기간 정산 말(끈 때는 시작 달의 정산 말), 달 확인·지출자 확인이면 그 달 정산 말.
function kakaoBulkAskLookWordV229178(ask = {}, rangeOn = true) {
  const range = rangeOn && ask.range ? kakaoRangeFromKeyV229178(ask.range) : null;
  return range ? range.word : kakaoSettlementWordV229173(validMonth(ask.month) ? ask.month : "");
}

// ── 이름 ──
function kakaoBulkNameKeyV229173(value = "") {
  return normalizeText(String(value || "")).replace(/\s+/g, "").toLowerCase();
}

const KAKAO_BULK_ME_V229173 = new Set(["나", "내", "저", "제", "본인"]);
const KAKAO_BULK_NOBODY_V229173 = new Set(["미지정", "지출자미지정", "지출자없음", "지출자없는", "지출자가없는"]);

// 이 가계부에 보이는 이름 → 사람. 정산 답과 같은 이름표(householdPersonLabels)를 쓰고, 나간 사람은 ‘(나간 구성원)’ 없이 쓴 이름도 받는다(같은 이름의 지금 구성원이 없을 때).
// 보이는 이름 그대로가 먼저다 — ‘나’·‘미지정’ 은 그런 이름의 사람이 없을 때의 말이고, 이모지를 뗀 이름은 그런 사람이 하나일 때만 받는다. 둘 이상이 맞으면 찾지 못한 것이다(null).
function kakaoBulkPeopleV229173({ members = [], formerMembers = [], expenses = [], userId = "" } = {}) {
  const can = new Set(safeArray(members).filter(memberCanBeSpender).map((member) => String(member.user_id)));
  const ids = [...new Set([...safeArray(members).map((member) => String(member?.user_id || "").trim()), ...safeArray(expenses).map((row) => String(row?.user_id || "").trim())].filter(Boolean))];
  const labels = householdPersonLabels(members, formerMembers, ids);
  const exact = new Map(), left = new Map(), plain = new Map();
  const put = (map, key, id) => { if (key) map.set(key, map.has(key) && map.get(key) !== id ? null : id); };
  for (const id of ids) put(exact, kakaoBulkNameKeyV229173(labels.get(id)), id);
  for (const former of safeArray(formerMembers)) put(left, kakaoBulkNameKeyV229173(former.nickname), String(former.user_id));
  for (const [key, id] of left) if (!exact.has(key)) exact.set(key, id);
  for (const [key, id] of exact) put(plain, key.replace(KAKAO_BULK_EMOJIS_V229173, ""), id);
  const name = (id) => (id ? labels.get(id) || "이전 구성원" : "지출자 없음");
  return { can, name, choices: ids.filter((id) => can.has(id)), find: (text) => {
    const key = kakaoBulkNameKeyV229173(text);
    if (exact.has(key)) return exact.get(key);
    if (KAKAO_BULK_ME_V229173.has(key)) return userId;
    return KAKAO_BULK_NOBODY_V229173.has(key) ? "" : plain.get(key.replace(KAKAO_BULK_EMOJIS_V229173, "")) ?? null;
  } };
}

// 한쪽 말(‘민지의 지출을’·‘준호가 쓴 걸로’)에서 이름일 수 있는 글을 긴 것부터 만든다(tries). name 은 조사·명사를 끝까지 뗀 글(못 찾았을 때 보일 이름)이고, 빈 글이면 이름을 적지 않은 것이다.
function kakaoBulkNameTriesV229173(text = "", target = false) {
  const tries = [];
  const heads = !target ? [text, text.replace(/(?:을|를|은|는)$/, "")]
    : /걸로$/.test(text) ? [`${text.slice(0, -2)}거`] : /으로$/.test(text) ? [text.slice(0, -2), text.slice(0, -1)] : [text.slice(0, -1)];
  const names = heads.map((head) => {
    let value = head.trim();
    const step = (next) => { value = next.trim(); if (!tries.includes(value)) tries.push(value); };
    step(value);
    step(value.replace(/^지출자(?:를|을|가)?(?:\s(?!없)|$)/, ""));
    for (let i = 0; i < 2; i += 1) step(value.replace(/(?:^|\s|(?<=의))(?:지출자|지출|기록|내역|지출내역|거래|결제|소비|명의|앞|거|것|건|돈)(?:들)?$|꺼$/, ""));
    step(value.replace(/(?:^|\s)(?:모든|전체)$/, ""));
    step(value.replace(/(?:^|\s)(?:낸|쓴|산|긁은|결제한|지출한|사용한|기록한|적은)$/, ""));
    step(value.replace(/(?:의|이|가|께서|에서)$/, ""));
    step(value.replace(/\s?님$/, ""));
    return value;
  });
  return { tries, name: names[target ? 0 : names.length - 1] };
}

// 글 그대로 먼저 찾고(‘도윤 ❤️’ 라는 사람이 있으면 그 사람), 못 찾으면 꾸밈으로 홀로 쓴 이모지를 빼고 다시 찾는다.
function resolveKakaoBulkPeopleV229173(parsed = {}, people) {
  const found = findKakaoBulkPeopleV229173(parsed.tokens, parsed.wide, people);
  const plain = parsed.tokens.filter((token) => kakaoBulkTextV229173(token) || people.find(token) !== null);
  return found.to || plain.length === parsed.tokens.length ? found : findKakaoBulkPeopleV229173(plain, parsed.wide, people);
}

// 낱말 사이를 하나씩 끊어 앞(바꿀 사람)·뒤(새 지출자)가 모두 맞는 곳을 찾는다. from: 사람 번호·""(지출자 없음)·"*"(새 지출자 말고 모두). 못 찾으면 unknown 에 찾지 못한 이름.
function findKakaoBulkPeopleV229173(words = [], allowAll = false, people) {
  const all = (token) => KAKAO_BULK_ALL_V229173.test(token);
  const look = (text, target) => {
    const { tries, name } = kakaoBulkNameTriesV229173(text, target);
    for (const value of tries) {
      const id = value ? people.find(value) : null;
      if (id !== null && !(target && id === "")) return { id };
    }
    return name ? { unknown: name } : { id: target ? null : "*" };
  };
  // 두 이름을 모두 못 찾은 말에서 어디까지가 앞 사람인지: ‘모두’·‘…을’·‘… 지출’·‘…에서’ 다음이다.
  const ends = (token = "") => all(token) || /(?:을|를|에서|지출|기록|내역|거)$/.test(token);
  // 끝에 붙은 ‘모두’ 는 떼고 본다. 다만 그런 이름의 사람이 있으면 그 사람이다.
  const side = (tokens, target) => {
    const bare = [...tokens];
    while (target ? bare.length > 1 && all(bare[0]) : bare.length && all(bare[bare.length - 1])) bare.splice(target ? 0 : bare.length - 1, 1);
    const named = bare.length < tokens.length ? look(tokens.join(" "), target) : {};
    return named.id && named.id !== "*" ? named : look(bare.join(" "), target);
  };
  let wide = null, half = null, both = null;
  for (let i = words.length - 1; i >= 0; i -= 1) {
    const left = words.slice(0, i);
    const to = side(words.slice(i), true), from = side(left, false);
    if (to.id && from.id === "*") wide ||= { from: "*", to: to.id };
    else if (to.id && from.id !== undefined) return { from: from.id, to: to.id };
    else if (to.id) half ||= { unknown: from.unknown, source: left.join(" ") };
    else if (from.id !== undefined && to.unknown && i > 0) half ||= { unknown: to.unknown, source: "" };
    else if (from.unknown && to.unknown && ends(words[i - 1])) both ||= { unknown: `${from.unknown}’·‘${to.unknown}`, source: left.join(" ") };
  }
  if (wide && allowAll) return wide;
  return half || both || { unknown: "", source: words.join(" ") };
}

// ── 계산 ──
function kakaoBulkDigestV229173(rows = []) {
  return stableShortHash(safeArray(rows).map((row) => `${row.id}~${Math.round(Number(row.amount || 0))}~${row.user_id || ""}`).sort().join("|"));
}

// 주고받을 돈의 지문. 기록은 그대로여도 물은 뒤 구성원이 늘거나 줄거나 다른 지출이 들어오면 확인 글에 적은 금액이 달라진다.
function kakaoBulkMoneyDigestV229173(...models) {
  return stableShortHash(models.map((model) => safeArray(model.transfers).map((item) => `${item.from}~${item.to}~${item.amount}`).join("|")).join(">"));
}

function kakaoBulkTransfersV229173(model = {}) {
  const [first, ...rest] = safeArray(model.transfers);
  return first ? `${first.from} → ${first.to} ${numberWithCommas(first.amount)}원${rest.length ? ` 외 ${numberWithCommas(rest.length)}건` : ""}` : "주고받을 돈 없음";
}

// V22.9.178(Codex 처음 검토 P1-9): 함께 표시할 환불 연결도 지문에 넣는다 — 물은 뒤 새로 연결한 환불이 송금액을 바꾸지 않으면 묻지 않고 함께 표시했다. 환불 연결이 없으면(꺼져 있을 때 포함)
// 지문은 예전 그대로다.
function kakaoSettlePlanV229173(read) {
  const rows = read.split.open.filter((row) => String(row.user_id || "").trim() && Math.round(Number(row.amount || 0)) > 0);
  const model = read.model(rows);
  const refunds = settledRefundMarkRowsV229173(read.refund);
  return {
    rows, model, refunds, nobody: read.split.open.filter((row) => !String(row.user_id || "").trim()),
    digest: `${kakaoBulkDigestV229173(rows)}.${kakaoBulkMoneyDigestV229173(model)}${refunds.length ? `.${kakaoBulkDigestV229173(refunds)}` : ""}`,
  };
}

// lost: 지금 지출자가 없거나 나간 사람이라 바꾼 뒤 되돌릴 수 없는 기록. 확인 글에 적는 사실이라 지문에도 넣는다(물은 뒤 누가 나가면 다시 묻는다).
function kakaoPayerPlanV229173(read, people, { from = "", to = "" } = {}) {
  const same = (row) => { const id = String(row.user_id || "").trim(); return from === "*" ? id !== to : id === from; };
  const rows = read.split.open.filter(same);
  const ids = new Set(rows.map((row) => row.id));
  const names = [...new Set(rows.map((row) => String(row.user_id || "").trim()))];
  const label = from !== "*" ? people.name(from) : names.length ? `${names.slice(0, 3).map(people.name).join("·")}${names.length > 3 ? ` 외 ${names.length - 3}명` : ""}` : "다른 사람";
  const lost = rows.filter((row) => !people.can.has(String(row.user_id || "").trim()));
  const now = read.model(read.split.open), after = read.model(read.split.open.map((row) => (ids.has(row.id) ? { ...row, user_id: to } : row)));
  return {
    rows, label, lost, now, after, digest: `${kakaoBulkDigestV229173(rows)}.${lost.length}.${kakaoBulkMoneyDigestV229173(now, after)}`,
    done: read.split.done.filter(same), changed: read.split.changed.filter(same),
  };
}

// ── 답 ──
// 단추에 적는 달: ‘11월’, 그것으로 가리킬 수 없는 일 년이 넘은 달은 ‘2025년11월’.
function kakaoBulkMonthNumberV229173(month = "") {
  const short = `${Number(month.slice(5, 7))}월`;
  return kakaoBulkMonthV229173(short) === month ? short : `${month.slice(0, 4)}년${short}`;
}
// 단톡방 단추는 이름(14자 이하)을 그대로 보낸다. 그보다 긴 말은 단추로 내지 않는다.
function kakaoBulkButtonsV229173(words = []) {
  return words.filter((word) => word && word.length <= 14).map((word) => [word, word]);
}
// V22.9.185 L8: 단추는 이번 달도 ‘12월 정산 완료’ 처럼 달 이름으로 보낸다. 예전의 [이번 달 정산 완료] 는 12월 31일 답에 남은 것을 1월 1일에 누르면 1월을 완료로 물었다(표시한 뒤 1월
// 지출이 다음 정산에서 빠졌다). 사람이 ‘이번 달 정산 완료’ 라고 치는 길은 그대로다.
const kakaoSettleDoneWordV229173 = (month) => `${kakaoBulkMonthNumberV229173(month)} 정산 완료`;
const kakaoUnsettledWordV229173 = (month) => `${kakaoBulkMonthNumberV229173(month)} 미정산 내역`;
// 그 달 정산을 다시 보는 말(‘정산’·‘11월 정산’). 지난 달에 한 일 뒤에 ‘정산’ 을 권하면 이번 달이 나온다.
const kakaoSettlementWordV229173 = (month = "") => (!month || month === currentMonthKst() ? "정산" : `${kakaoBulkMonthNumberV229173(month)} 정산`);
const kakaoBulkButtonMonthV229173 = (text = "") => kakaoBulkMonthV229173(kakaoBulkNamedTextV229173(text).match(/^(?:\d{4}년)?\d{1,2}월/)?.[0] || "");

// 승인 단추의 이름(14자까지). 정산 완료는 달과 건수, 지출자 바꾸기는 달과 누구→누구를 넣는다: 대화에 남은 앞 카드의 단추가 지금 확인을 승인하지 않게. 긴 이름은 앞 두 글자만 쓴다.
// 앞서 물은 것(used)과 이름이 같은데 내용(key)이 다르면 다음 이름을 쓴다. V22.9.178(Codex 처음 검토 P1-1): 쓸 이름이 모두 앞 카드와 겹치면 ""(단추 없이 ‘네’ 로만 승인 —
// openKakaoBulkAskV229173). 예전에는 마지막 이름을 다시 써 그 이름의 앞 카드 단추가 지금 확인을 승인했다.
// V22.9.178: 기간 정산 완료(range)의 단추는 달 대신 기간(‘12/20~22’)을 앞에 쓴다. 기간이 길어도 ‘11/30~12/31 표시’ 는 14자에 들어 늘 기간 전체를 담는다.
function kakaoBulkYesWordV229173({ flow = "", month = "", range = null, count = 0, names = [], key = "", used = [] } = {}) {
  const cut = (name) => { const letters = [...name]; return letters.length > 3 ? `${letters.slice(0, 2).join("")}…` : name; };
  const acts = flow === "settle_month" ? ["표시하기", "표시할게요", ...(range ? ["표시"] : [])] : ["바꾸기", "바꿀게요"];
  const pairs = names.length ? [names.join("→"), names.map(cut).join("→")] : [];
  const tails = [...pairs.flatMap((pair) => [`${pair} 바꾸기`, `${pair} 변경`]), ...pairs.map((pair) => `${pair} 바꿀게요`), ...acts.map((act) => `${count}건 ${act}`), ...acts];
  const head = range ? range.short : kakaoBulkMonthNumberV229173(month);
  const words = tails.map((tail) => `${head} ${tail}`).filter((word) => word.length <= 14);
  const same = (a, b) => kakaoBulkNamedTextV229173(a) === kakaoBulkNamedTextV229173(b);
  const taken = (word) => used.some(([old, oldKey]) => oldKey !== key && same(old, word));
  // Codex 재검토 P1-1: 같은 내용(key)에 앞서 준 이름이 있으면 그 이름을 다시 쓴다 — 같은 확인을 다시 물어도 단추 이름이 바뀌지 않고, 후보를 다 쓴 뒤 첫 이름으로 돌아가지 않는다.
  const mine = [...used].reverse().find(([old, oldKey]) => oldKey === key && !taken(old) && words.some((word) => same(word, old)));
  return mine ? words.find((word) => same(word, mine[0])) : words.find((word) => !taken(word)) || "";
}
// 앞서 쓴 단추 이름을 몇 개까지 기억하나(흐름 줄·닫힌 줄·다른 단계가 옮겨 둔 줄 — guided-flow-state.js). 한 확인의 후보(많아야 열 개쯤)보다 넉넉하다: 후보를 다 쓰면 이름 없이
// 묻고 기억에 더하지 않으므로, 한 가지 확인을 거듭 물어도 앞 카드의 이름이 기억에서 밀려나 다시 쓰이지 않는다. (예전에는 다섯 개만 보고 여섯 번째 확인의 이름을 골라, 일곱 번째
// 확인이 첫 카드와 같은 이름이 됐다.)
const KAKAO_BULK_WORDS_KEPT_V229178 = 16;
// 승인 단추 이름이 없는 확인(위 "")의 글 한 줄.
const KAKAO_BULK_NO_WORD_TEXT_V229178 = "앞서 물어본 확인과 단추 이름이 겹쳐 승인 단추를 달지 않았어요. 맞으면 5분 안에 ‘네’를 보내 주세요.";

// V22.9.177: 1:1 에서 나누는 사람이 한 명뿐인 정산 답 뒤 카드의 글. 정산은 같은 가계부 기준이고(단톡방·1:1·웹 기록 모두), 받는 사람이 기록할 수 없는 구성원(조회 전용)일 수도 있어
// ‘기록해 보세요’ 라고 시키지 않는다.
const KAKAO_DIRECT_SETTLE_INVITE_TEXT_V229177 = "함께 쓴 돈은 같은 가계부에 기록하면 정산할 수 있어요. 같이 쓰는 단톡방에 말해가계부가 없으면 아래 단추로 초대해 보세요.";
const KAKAO_BULK_MANAGE_TEXT_V229173 = "정산 완료 표시와 지출자 한꺼번에 바꾸기는 가계부 소유자·관리자만 할 수 있어요.";
const KAKAO_BULK_MARKS_FAILED_TEXT_V229173 = "어떤 기록이 정산 완료인지 확인하지 못해 아무것도 바꾸지 않았어요.\n잠시 뒤 다시 보내 주세요.";
// V22.9.178: word 를 주면(기간 정산 말) 그 말로 권한다 — 조사는 말에 맞춘다(달 말은 모두 ‘정산’ 으로 끝나 예전 글 그대로다).
const kakaoBulkStaleReplyV229173 = (note, month = "", word = kakaoSettlementWordV229173(month)) => {
  return note("flow_question", `지금 확인을 기다리는 일이 없어요. 이미 처리했거나 시간이 지났거나, 다른 분이 시작한 일이에요.\n‘${word}’${josa(word, "으로로")} 지금 상태를 볼 수 있어요.`, [word]);
};

// 정산 답(정산 명령과 ‘지난달 정산 완료했어?’). 소유자·관리자에게는 그 달을 정산 완료로 표시하는 단추를 단다.
// V22.9.176(단톡방만 — 1:1 답은 그대로):
//  · 아직 혼자 쓰는 방의 이번 달 정산(settlement.joinWord)에는 [나도 정산] 을 단다. 그때 [12월 정산 완료] 는 내지 않는다 — 혼자 표시해 두면 나중에 들어온 사람의 정산에서
//    그 기록이 빠진다(‘이번 달 정산 완료’ 라고 치는 길은 그대로다).
//  · 둘 이상이 나누는 방의 정산 답에는 맨 아래에 [다른 방에서도 쓰기] 를 단다(물은 사람이 누구든). 운영 변수로 끌 수 있다(response-builders.js kakaoInviteButtonOnV229176).
// V22.9.178: range(기간 정산 — simple-commands.js parseKakaoSettleRangeV229178)를 받으면 그 기간 정산 답이다. 완료 단추는 그 기간의 완료 말이고(14자에 들 때만 — 아니면 답 글이
// 보낼 말을 알린다), 미정산 내역 단추는 없다(기간 미정산 목록은 없다). 혼자 쓰는 방의 단추는 그 기간 정산 말이다(settlement.joinWord). 초대 단추·1:1 카드는 달 답과 같다.
async function kakaoSettlementReplyV229173(env, household, { month = "", range = null, canManage = false, payload = {} } = {}) {
  const group = !!getKakaoBotGroupKey(payload);
  const settlement = await kakaoSettlementParts(env, household, { month, range, canManage, group });
  if (settlement.failed) markKakaoNluOutcomeV229148(env, "read_failed", settlement.text);
  if (settlement.empty) return kakaoNextStepReply(settlement.text, payload);
  const doneWord = range ? range.doneWord : kakaoSettleDoneWordV229173(settlement.month);
  const buttons = kakaoBulkButtonsV229173([settlement.joinWord || (canManage && settlement.canSettle ? doneWord : ""), !range && settlement.hasSettled && settlement.canSettle ? kakaoUnsettledWordV229173(settlement.month) : "", settlement.failed ? (range ? range.word : kakaoSettlementWordV229173(settlement.month)) : ""]);
  const invite = group && Number(settlement.people || 0) >= 2 && kakaoInviteButtonOnV229176(env);
  // V22.9.177: 1:1 채팅의 정산 답 가운데 나누는 사람이 한 명이고 정산할 순지출이 남은 답(settlement.directInvite — 빈 달·모두 정산한 달·순지출이 0 이하인 달에는 없다)에는
  // 글 뒤에 [단톡방에 초대하기] 카드를 하나 더한다. 이 가계부가 이미 어느 방의 가계부인지·이 사람이 기록할 수 있는지는 여기서 새로 읽지 않는다 — 글은 어느 쪽이든 맞게 적었다.
  // 같은 운영 변수로 끈다. 정산 글 속에 서비스 주소가 있으면(예: 구성원 이름) 1:1 주소 변환(kakaoDirectLinkResponse)이 그 주소를 맨 끝 ‘바로 열기’ 카드로 옮겨, 이 카드는 그 앞에 선다.
  if (!group && settlement.directInvite && kakaoInviteButtonOnV229176(env)) {
    return kakaoTextWithLinkCardV229177(settlement.text, buttons, KAKAO_DIRECT_SETTLE_INVITE_TEXT_V229177, kakaoLinkButton(KAKAO_CHATBOT_INVITE_LABEL_V229177, kakaoChatbotInviteUrlV229177("chatsettle")));
  }
  return kakaoText(settlement.text, invite ? [...buttons, { ...KAKAO_INVITE_ROOM_BUTTON_V229176 }] : buttons);
}

// 이 파일의 명령이 아니면 null. state 는 이 요청이 이미 읽은 단계 흐름이다.
async function handleKakaoSettleBulkV229173(env, { utterance = "", payload = {}, user = {}, kakaoUserKey = "", household = {}, role = "", state = null, usage = null, householdLabel = "" } = {}) {
  const canManage = canManageMyHousehold(role);
  const mine = ["settle_month", "bulk_payer"].includes(state?.flow) ? state : null;
  const note = (kind, text, buttons = []) => { markKakaoNluOutcomeV229148(env, kind, text); return kakaoText(text, kakaoBulkButtonsV229173(buttons)); };
  // prior: 앞 확인, 또는 닫힌 앞 확인이 남긴 단추 이름(closeKakaoBulkAskV229173). 새로 물을 때 같은 이름을 다른 내용에 다시 쓰지 않는 데만 쓴다.
  const prior = mine || { data: { words: env.__AB_KAKAO_REQUEST?.closedWordsV229173 } };
  const context = { env, payload, user, kakaoUserKey, household, note, canManage, prior, householdLine: householdLabel ? [`가계부: ${householdLabel}`] : [] };
  const undo = parseKakaoBulkUndoAskV229173(utterance);
  const button = isKakaoBulkButtonWordV229173(utterance);
  const rangeOn = kakaoRangeSettleOnV229178(env);
  if (mine || button) {
    // 되묻는 중의 ‘정산 완료 취소’·‘지출자 변경 취소’ 는 되돌리기가 아니라 그 물음의 취소다.
    const answer = undo?.cancel ? "no" : mine ? kakaoBulkAnswerV229173(utterance, mine) : "yes";
    if (answer) {
      // V22.9.178(Codex 처음 검토 P2-12): 기간 확인에 대한 답과 기간 단추는 기간 정산으로 센다(켜져 있을 때 — 달 정산 수에 섞지 않는다).
      // Codex 재검토 P2-12: 누른 단추의 종류가 먼저다 — 다른 확인이 열려 있을 때 누른 앞 카드의 단추도 그 단추의 일로 센다(기간 단추 → 기간 정산, 달 단추 → 달 정산,
      // 지출자 단추 → 고치기). 친 답(‘네’·‘취소’)은 열린 확인의 일이다.
      const pressedKind = !button ? "" : KAKAO_RANGE_BUTTON_V229178.test(kakaoRangeTextV229178(utterance)) ? "range" : /표시(?:하기|할게요)?$/.test(kakaoBulkNamedTextV229173(utterance)) ? "settle" : "payer";
      const kind = pressedKind || (mine.flow === "bulk_payer" ? "payer" : mine.data?.range !== undefined ? "range" : "settle");
      if (usage) usage.intent = kind === "payer" ? "EDIT" : kind === "range" && rangeOn ? "SETTLEMENT_RANGE" : "SETTLEMENT";
      // V22.9.178: 확인이 없을 때의 기간 단추는 그 기간 정산 말을 권한다(끈 때는 ‘정산’ — 달 단추는 예전 그대로 그 달의 정산 말).
      return mine ? answerKakaoBulkAskV229173({ ...context, state: mine, answer })
        : kakaoBulkStaleReplyV229173(note, kakaoBulkButtonMonthV229173(utterance), rangeOn ? kakaoBulkButtonSettlementWordV229178(utterance) : undefined);
    }
  }
  // 새로 바꾸거나 되돌리라는 말이면 앞서 물어본 확인은 끝이다. 이번 말이 묻기까지 가지 못해도(이름을 못 찾음 등) 뒤의 ‘네’ 가 앞의 일을 하지 않게 먼저 닫는다.
  // 못 닫았으면 그 답을, 닫았으면(앞 확인이 없을 때 포함) null 을 준다. 기록일 수도 있는 말(unsure — 금액이 든 말)은 그 이름의 사람을 찾은 뒤에 닫는다.
  const closePrior = async () => (!mine || await closeKakaoBulkAskV229173(context, mine).then(() => true, () => false) ? null
    : note("read_failed", "앞서 물어본 확인을 닫지 못해 새로 묻지 않았어요. 아무것도 바꾸지 않았어요.\n‘취소’를 보낸 뒤 다시 말해 주세요.", ["취소"]));
  // V22.9.178: 기간 정산(‘정산 12/20~12/22’ — 보기만, 앞 확인은 그대로 둔다)과 기간 정산 완료(‘12/20~22 정산 완료’ — 앞 확인을 닫고 새로 묻는다). 물음표로 물은 완료 말은
  // 그 기간 정산 답이다. 기간을 정할 수 없으면(앞날·두 달이나 31일 넘음·달력에 없는 날·끝 날이 앞) 까닭을 알린다. 운영 변수로 끄면 예전 달 안내다(기록으로는 읽지 않는다).
  // 기간 되돌리기(‘7/4~7 되돌리기’)는 그 기간 표시가 마지막 일일 때만 되돌린다(끈 뒤에도 된다 — 켜 둔 동안 한 표시를 되돌릴 수 있게. 기간을 정할 수 없는 말은 어느 일과도
  // 맞지 않아 마지막 일을 알린다).
  const range = parseKakaoSettleRangeV229178(utterance);
  if (range) {
    // 끈 때는 달 정산(SETTLEMENT)으로 센다 — 그때도 되는 기간 되돌리기(‘7/4~7 되돌리기’ — 판별 낱말 ‘정산’ 이 없다)가 ‘알 수 없음’ 이 되지 않게.
    if (usage) usage.intent = rangeOn ? "SETTLEMENT_RANGE" : "SETTLEMENT";
    // Codex 처음 검토 P1-3: 완료 말(물음표 없음)·되돌리기 말이면 기간을 정할 수 없어도, 꺼져 있어도 앞 확인을 먼저 닫는다 — 뒤의 ‘네’ 가 앞의 일을 하지 않게(달 말과 같다).
    if (range.kind === "undo" || (range.kind === "done" && !range.asked)) {
      const stuck = await closePrior();
      if (stuck) return stuck;
    }
    if (range.kind === "undo") {
      if (!canManage) return note("handled", KAKAO_BULK_MANAGE_TEXT_V229173, ["정산"]);
      return undoKakaoBulkV229173({ ...context, usage, undo: { kind: "settle", month: "", monthSaid: false, range: range.error ? "" : range.key, rangeMd: range.md || "", rangeSaid: true, cancel: false, asked: range.asked } });
    }
    if (!rangeOn) return note("flow_question", kakaoSettlementMonthGuideTextV229164());
    if (range.error) return note("flow_question", kakaoRangeGuideTextV229178(range));
    if (range.kind === "settle" || range.asked) return kakaoSettlementReplyV229173(env, household, { range, canManage, payload });
    if (!canManage) return note("handled", KAKAO_BULK_MANAGE_TEXT_V229173, [range.word]);
    return askKakaoSettleV229173({ ...context, month: range.months[0], range });
  }
  const asked = parseKakaoSettleDoneV229173(utterance);
  if (asked?.asked) return asked.month ? kakaoSettlementReplyV229173(env, household, { month: asked.month, canManage, payload }) : null;
  const list = asked ? null : parseKakaoUnsettledAskV229173(utterance);
  if (list) return list.month ? kakaoUnsettledListReplyV229173({ ...context, month: list.month }) : null;
  const payer = asked || undo ? null : parseKakaoBulkPayerV229173(utterance);
  if (!asked && !undo && !payer) return null;
  if (usage) usage.intent = payer || undo?.kind === "payer" ? "EDIT" : "SETTLEMENT";
  const unsure = !!payer && !payer.help && !payer.sure;
  if (unsure) return canManage ? askKakaoPayerV229173({ ...context, parsed: payer, closePrior }) : null;
  const stuck = await closePrior();
  if (stuck) return stuck;
  // 달력에 없는 달(‘13월 정산 완료’)은 정산 답과 같은 달 안내다.
  if ((asked || payer || (undo?.monthSaid ? undo : null))?.month === "") return note("flow_question", kakaoSettlementMonthGuideTextV229164());
  if (!canManage) return note("handled", KAKAO_BULK_MANAGE_TEXT_V229173, ["정산"]);
  if (undo) return undoKakaoBulkV229173({ ...context, usage, undo });
  return asked ? askKakaoSettleV229173({ ...context, month: asked.month }) : askKakaoPayerV229173({ ...context, parsed: payer });
}

// 확인을 닫는다(읽은 값 그대로일 때만 — 닫았으면 true). 쓴 단추 이름은 남긴다: 대화에 남은 그 카드의 단추가 다음 확인을 승인하지 않게(guided-flow-state.js 가 닫힌 줄에서 읽어 둔다).
function closeKakaoBulkAskV229173({ env, user, payload }, state) {
  return clearKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state, JSON.stringify({ words: safeArray(state.data?.words).slice(-KAKAO_BULK_WORDS_KEPT_V229178) }));
}

// 물을 때 열려 있는 수정 창(없거나 시간이 지났으면 null, 못 읽었으면 "failed"). 그 달 기록과 나란히 읽는다.
function kakaoBulkEditWindowV229173({ env, kakaoUserKey, payload }) {
  return getKakaoEditSessionV4(env, kakaoUserKey, payload).then((edit) => (edit && !isSessionExpired(edit) ? edit : null), () => "failed");
}

// 확인 하나를 연다. 열린 수정 창을 먼저 닫고(남아 있으면 이 물음에 보낸 ‘네’·‘취소’ 를 그 창이 받는다) 흐름 줄을 쓴다 — 하나라도 안 되면 묻지 않는다(reply).
// 저장 결과를 모르면 다시 읽어 방금 연 확인이 있을 때만 묻는다. 답이 늦어 확인 글 대신 늦은 답이 나갔으면 답 뒤에 도로 닫는다: 글을 보지 못한 일이 ‘네’ 한 마디로 되지 않게.
// state 를 받으면(다시 물을 때) 읽은 값 그대로일 때만 바꾼다 — 그사이 다른 흐름이 열렸으면 덮지 않는다. words 는 이어서 물은 동안 쓴 단추 이름이다.
// V22.9.178: range(기간 정산 완료)를 받으면 흐름 줄에 기간(data.range)을 담고, 단추 이름은 기간으로 만든다. month 는 시작 달이다.
async function openKakaoBulkAskV229173(context, edit, flow, { month = "", range = null, digest = "", count = 0, from = "", to = "", names = [] } = {}) {
  const { env, payload, user, kakaoUserKey, household, note, state = null, prior = state } = context;
  const late = () => env.__AB_KAKAO_REQUEST?.lateV229173 === true;
  const failed = () => ({ reply: note("read_failed", "확인을 준비하지 못해 묻지 않았어요. 아무것도 바꾸지 않았어요.\n잠시 뒤 다시 보내 주세요.") });
  if (edit === "failed" || late()) return failed();
  if (edit && !await saveKakaoEditSessionV4(env, kakaoUserKey, payload, null).then(() => true, () => false)) {
    return { reply: note("read_failed", `열려 있는 ${edit.entryNo}번 수정을 닫지 못해 묻지 않았어요. 아무것도 바꾸지 않았어요.\n‘취소’로 그 수정을 먼저 닫고 다시 보내 주세요.`, ["취소"]) };
  }
  const key = stableShortHash([flow, month, from, to, digest, ...(range ? [range.key] : [])].join("|"));
  // 이름 고르기 전에 기억을 자르지 않는다(Codex 재검토 P1-1). 새 이름은 맨 뒤에 두고 같은 내용의 앞 기록은 뺀다.
  const used = safeArray(prior?.data?.words).filter((item) => Array.isArray(item) && item.length === 2 && typeof item[0] === "string" && typeof item[1] === "string");
  const word = kakaoBulkYesWordV229173({ flow, month, range, count, names, key, used });
  const at = Date.now();
  const words = (word ? [...used.filter(([old, oldKey]) => old !== word && oldKey !== key), [word, key]] : used).slice(-KAKAO_BULK_WORDS_KEPT_V229178);
  const data = { household_id: String(household.id), at, month, digest, word, words, ...(flow === "bulk_payer" ? { from, to } : {}), ...(range ? { range: range.key } : {}) };
  const isThis = (now) => now?.flow === flow && now.data?.at === at;
  let opened = false;
  try {
    const next = { flow, step: "confirm", data };
    opened = state ? await saveKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state, next) : !!await saveKakaoFlowState(env, user.id, payload, next);
  } catch (_) {
    const now = await getKakaoFlowState(env, user.id, payload).catch(() => undefined);
    if (now === undefined) await clearKakaoFlowState(env, user.id, payload).catch(() => {});
    if (!isThis(now)) return failed();
    opened = true;
  }
  if (!opened) return { reply: kakaoBulkStaleReplyV229173(note, month, range?.word) };
  // 늦었는지는 이 요청의 처리가 다 끝난 뒤에야 정해진다. 그때 다시 읽어 아직 이 확인일 때만 닫는다(그사이 다시 물었으면 그 확인이다).
  await deferKakaoAfterReply(env, async () => {
    const now = late() ? await getKakaoFlowState(env, user.id, payload) : null;
    if (isThis(now)) await closeKakaoBulkAskV229173(context, now);
  }, { cost: 2, critical: true });
  return { word, lines: [...(edit ? [`열려 있던 ${edit.entryNo}번 수정은 닫았어요.`] : []), ...(word ? [] : [KAKAO_BULK_NO_WORD_TEXT_V229178])] };
}

// V22.9.178: context.range(기간 정산 완료)면 그 기간의 지출만 묻는다. 글은 달 확인과 같고 기간 이름·기간 말만 다르다(미정산 내역 단추는 없다, 되돌리는 말은 그 기간을 넣은
// ‘7/4~7 되돌리기’ — Codex 처음 검토 P1-6). context.lead 는 다시 보인 확인 글의 맨 앞 줄이다(앞 카드의 단추를 눌렀을 때 — Codex 재검토 P2-11).
async function askKakaoSettleV229173(context, read = null) {
  const { env, household, householdLine, note, month, state, range = null, lead = "" } = context;
  const [data, edit] = await Promise.all([read || (range ? readKakaoSettlementRangeV229178(env, household.id, range) : readKakaoSettlementMonthV229173(env, household.id, month)), kakaoBulkEditWindowV229173(context)]);
  if (!data.marks) return note("read_failed", KAKAO_BULK_MARKS_FAILED_TEXT_V229173, [range ? range.doneWord : kakaoSettleDoneWordV229173(month)]);
  const label = range ? range.label : kakaoSettlementMonthLabelV229164(month);
  const plan = kakaoSettlePlanV229173(data);
  const left = kakaoBulkLeftLinesV229173(data.split.changed, plan.nobody);
  if (!plan.rows.length) {
    const head = plan.refunds.length ? `${label}에는 연결한 환불만 남아 있어요. 웹 정산 화면에서 정산 완료로 저장해 주세요.`
      : data.split.done.length ? `${label} 지출 ${settledCountTextV229173(data.split.done)}은 이미 정산 완료예요.` : `${label}에는 정산할 지출이 없어요.`;
    const undoWord = data.split.done.length ? (range ? kakaoRangeUndoWordV229178(range) : kakaoBulkUndoWordV229173("settle", month)) : "";
    // V22.9.178: 기간의 되돌리는 말이 단추(14자)에 들지 않으면 보낼 말을 글로 알린다.
    const undoText = range && undoWord.length > 14 ? [`잘못 표시했으면 ‘${undoWord}’를 보내 주세요.`] : [];
    return note("handled", [head, ...householdLine, ...left, ...undoText].join("\n"), [undoWord, range ? range.word : kakaoSettlementWordV229173(month)]);
  }
  const asked = await openKakaoBulkAskV229173(context, edit, "settle_month", { month, range, digest: plan.digest, count: plan.rows.length });
  if (asked.reply) return asked.reply;
  return note("flow_question", [
    ...(lead ? [lead, ""] : []),
    ...(state && state.data?.digest !== plan.digest ? ["물어본 뒤 내용이 바뀌어 다시 확인할게요.", ""] : []),
    `🧾 ${label} 지출을 정산 완료로 표시할까요?`,
    ...householdLine,
    `미정산 ${settledCountTextV229173(plan.rows)}`,
    ...(plan.model.people.length > 1 ? [`정산: ${kakaoBulkTransfersV229173(plan.model)}`] : []),
    ...left,
    "",
    "표시하면 다음 정산부터 빠져요. 기록과 낸 사람은 그대로예요.",
    ...asked.lines,
  ].join("\n"), [asked.word, !range && data.split.done.length ? kakaoUnsettledWordV229173(month) : "", "취소"]);
}

function kakaoBulkLeftLinesV229173(changed = [], nobody = []) {
  return [
    ...(changed.length ? [`정산한 뒤 금액이나 지출자가 바뀐 ${settledCountTextV229173(changed)}은 그대로 둬요. 웹 거래 내역에서 확인해 주세요.`] : []),
    ...(nobody.length ? [`지출자 없는 ${settledCountTextV229173(nobody)}은 정산에 들지 않아 표시하지 않아요.`] : []),
  ];
}

async function kakaoUnsettledListReplyV229173({ env, household, householdLine, note, month, canManage }) {
  const data = await readKakaoSettlementMonthV229173(env, household.id, month);
  const label = kakaoSettlementMonthLabelV229164(month), settlementWord = kakaoSettlementWordV229173(month);
  if (!data.marks) return note("read_failed", "어떤 기록이 정산 완료인지 확인하지 못했어요.\n잠시 뒤 다시 보내 주세요.", [kakaoUnsettledWordV229173(month)]);
  const { open, done, changed, states } = data.split;
  const changedLines = changed.length ? [`정산한 뒤 금액이나 지출자가 바뀐 ${settledCountTextV229173(changed)}은 여기 넣지 않았어요. 웹 거래 내역에서 확인해 주세요.`] : [];
  if (!open.length) {
    const head = changed.length ? `${label}에 아직 정산하지 않은 지출은 없어요.` : done.length ? `${label} 지출 ${settledCountTextV229173(done)}은 모두 정산 완료예요.` : `${label}에는 정산할 지출이 없어요.`;
    return note("handled", [head, ...householdLine, ...changedLines].join("\n"), [settlementWord]);
  }
  const people = kakaoBulkPeopleV229173(data);
  const cut = (text) => (text.length > 20 ? `${text.slice(0, 19)}…` : text);
  // 기록 줄의 꼴은 최근 기록 목록과 같다(단톡방 답 다듬기가 이 꼴의 줄은 건드리지 않는다).
  const lines = open.slice(0, KAKAO_BULK_SHOWN_V229173).map((row) => `• ${row.transaction_date} 지출 ${numberWithCommas(Math.round(Number(row.amount || 0)))}원 · ${cut(String(row.memo || row.category || "-").replace(/\s+/g, " "))} (${people.name(String(row.user_id || "").trim())})`);
  // 표시가 하나도 없는 달의 웹 거래 내역에는 ‘미정산’ 으로 거르는 단추가 없다(모두 미정산이다).
  return note("handled", [
    `🧾 ${label} 아직 정산하지 않은 지출`,
    ...householdLine,
    settledCountTextV229173(open),
    "",
    ...lines,
    ...(open.length > lines.length ? [`외 ${numberWithCommas(open.length - lines.length)}건은 웹 거래 내역에서 ${states.size ? "‘미정산’을 골라 " : ""}볼 수 있어요.`] : []),
    ...changedLines,
  ].join("\n"), [canManage ? kakaoSettleDoneWordV229173(month) : "", settlementWord, "웹가계부"]);
}

// 보내는 법. 예문은 이 가계부의 실제 이름으로 만든다. stray 는 지출자가 없거나 나간 사람의 이름이다(고를 수 있는 사람이 하나뿐인 가계부의 예문).
function kakaoBulkPayerGuideV229173(people, userId = "", stray = "") {
  const names = [...people.choices].sort((a, b) => Number(b === userId) - Number(a === userId)).map(people.name);
  const [first, second] = names.length > 1 ? names : [stray, names[0] || ""];
  return { example: `이번 달 ${first} 지출 모두 ${second} 지출로 바꿔줘`, names: `${people.choices.slice(0, 8).map(people.name).join(" · ")}${people.choices.length > 8 ? ` 외 ${people.choices.length - 8}명` : ""}` };
}

async function askKakaoPayerV229173(context) {
  const { env, user, household, note, parsed } = context;
  const month = parsed.month || currentMonthKst();
  const [data, edit] = await Promise.all([readKakaoSettlementMonthV229173(env, household.id, month), kakaoBulkEditWindowV229173(context)]);
  const people = kakaoBulkPeopleV229173({ ...data, userId: String(user.id) });
  const found = parsed.help ? null : resolveKakaoBulkPeopleV229173(parsed, people);
  if (found && !parsed.sure) {
    if (!found.to) return null;
    const stuck = await context.closePrior();
    if (stuck) return stuck;
    if (!parsed.month) return note("flow_question", kakaoSettlementMonthGuideTextV229164());
  }
  // 고를 수 있는 사람이 하나뿐이어도 지출자가 없거나 나간 사람의 기록은 그 사람으로 바꿀 수 있다.
  const stray = data.split.open.find((row) => !people.can.has(String(row.user_id || "").trim()));
  if (people.choices.length < 2 && !stray) {
    const done = kakaoSettleDoneWordV229173(month);
    return note("flow_question", `이 가계부에는 지출자로 고를 수 있는 분이 한 명이라 바꿀 사람이 없어요.\n이미 정산한 지출이면 ‘${done}’를 보내 주세요. 다음 정산부터 빠져요.`, [done]);
  }
  const strayId = String(stray?.user_id || "").trim();
  const guide = kakaoBulkPayerGuideV229173(people, String(user.id), strayId ? people.name(strayId) : "미지정");
  if (parsed.help) {
    return note("flow_question", ["🔁 한 사람의 지출을 다른 사람 지출로 한꺼번에 바꿀 수 있어요.", `이렇게 보내 주세요: ${guide.example}`, "", "이미 돈을 주고받은 지출이면 바꾸지 말고 ‘이번 달 정산 완료’를 보내 주세요.", "몇 건만 바꾸려면 웹 거래 내역의 ‘여러 건 고르기’를 써 주세요."].join("\n"), ["이번 달 정산 완료", "웹가계부"]);
  }
  if (!found.to) {
    // 날짜·주 같은 말이 섞였으면 이름이 아니라 기간을 못 읽은 것이다.
    const time = KAKAO_SETTLEMENT_TIME_WORD_V229164.test(found.source || "");
    const why = time ? "카톡에서는 한 달씩만 바꿀 수 있어 아무것도 바꾸지 않았어요. 날짜를 골라 바꾸려면 웹 거래 내역의 ‘여러 건 고르기’를 써 주세요."
      : `${found.unknown && found.unknown.length <= 30 ? `‘${found.unknown}’ 이름을` : "바꿀 사람의 이름을"} 이 가계부에서 찾지 못해 아무것도 바꾸지 않았어요.`;
    // 바꿀 쪽의 이름을 못 찾았으면 ‘식비’·‘국민카드’ 처럼 사람이 아닌 것으로 고르려던 말일 수 있다 — 그렇게 고를 수 있는 곳을 알려 준다.
    const pickOnWeb = !time && !!found.source;
    return note("flow_question", [why, `이 가계부의 이름: ${guide.names}`, "", `이렇게 보내 주세요: ${guide.example}`, ...(pickOnWeb ? ["분류나 결제수단으로 고르려면 웹 거래 내역의 ‘여러 건 고르기’를 써 주세요."] : [])].join("\n"), time || pickOnWeb ? ["웹가계부"] : []);
  }
  return askKakaoPayerConfirmV229173({ ...context, month, from: found.from, to: found.to }, data, people, edit);
}

async function askKakaoPayerConfirmV229173(context, data, people, edit) {
  const { householdLine, note, month, from, to, state, lead = "" } = context;
  const label = kakaoSettlementMonthLabelV229164(month);
  if (!data.marks) return note("read_failed", KAKAO_BULK_MARKS_FAILED_TEXT_V229173);
  if (!people.can.has(to)) return note("flow_question", `${people.name(to)} 님은 지금 이 가계부의 구성원이 아니라 지출자로 바꿀 수 없어요. 아무것도 바꾸지 않았어요.`);
  if (from === to) return note("flow_question", `바꿀 사람과 새 지출자가 모두 ${people.name(to)} 님이라 아무것도 바꾸지 않았어요.`);
  const plan = kakaoPayerPlanV229173(data, people, { from, to });
  const kept = [
    ...(plan.done.length ? [`정산 완료한 ${settledCountTextV229173(plan.done)}은 그대로 둬요.`] : []),
    ...(plan.changed.length ? [`정산한 뒤 금액이나 지출자가 바뀐 ${settledCountTextV229173(plan.changed)}도 그대로 둬요.`] : []),
  ];
  const whose = from ? plan.label : "지출자 없는";
  if (!plan.rows.length) return note("handled", [`${label}에 바꿀 ${whose} 지출이 없어요.`, ...householdLine, ...kept].join("\n"), [kakaoSettlementWordV229173(month)]);
  if (plan.rows.length > BULK_LIMIT_V229173) {
    return note("flow_question", `${label} ${whose} 지출이 ${numberWithCommas(plan.rows.length)}건이라 한 번에 바꿀 수 없어요(${BULK_LIMIT_V229173}건까지). 아무것도 바꾸지 않았어요.\n웹 거래 내역의 ‘여러 건 고르기’에서 날짜로 나눠 바꿔 주세요.`, ["웹가계부"]);
  }
  const names = [from === "*" ? "모두" : from ? people.name(from) : "미지정", people.name(to)];
  const asked = await openKakaoBulkAskV229173(context, edit, "bulk_payer", { month, from, to, names, digest: plan.digest, count: plan.rows.length });
  if (asked.reply) return asked.reply;
  return note("flow_question", [
    ...(lead ? [lead, ""] : []),
    ...(state && state.data?.digest !== plan.digest ? ["물어본 뒤 내용이 바뀌어 다시 확인할게요.", ""] : []),
    `🔁 ${label} 지출자를 바꿀까요?`,
    ...householdLine,
    `${plan.label} → ${people.name(to)} · ${settledCountTextV229173(plan.rows)}`,
    ...kept,
    ...(plan.lost.length ? [`지금 지출자가 없거나 나간 사람인 ${numberWithCommas(plan.lost.length)}건은 바꾼 뒤 되돌릴 수 없어요.`] : []),
    "",
    `지금 정산: ${kakaoBulkTransfersV229173(plan.now)}`,
    `바꾼 뒤: ${kakaoBulkTransfersV229173(plan.after)}`,
    "",
    `이미 돈을 주고받은 지출이면 바꾸지 말고 ‘${kakaoSettleDoneWordV229173(month)}’를 보내 주세요.`,
    ...asked.lines,
  ].join("\n"), [asked.word, kakaoSettleDoneWordV229173(month), "취소"]);
}

// 되묻기에 대한 답. 승인이면 가계부 잠금 안에서 다시 읽어, 물을 때와 내용이 같을 때만 흐름을 닫고 저장한다(features/settled-marks-v229173.js runBulkChangeV229173).
async function answerKakaoBulkAskV229173(context) {
  const { env, user, household, note, state, answer, canManage } = context;
  const { month = "", from = "", to = "", digest = "", word = "" } = state.data || {};
  const settle = state.flow === "settle_month";
  // V22.9.178: 기간 정산 완료의 확인이면(흐름 줄의 range) 그 기간으로 다시 읽고 표시한다. 기간을 읽을 수 없으면 가계부가 바뀐 때처럼 닫는다.
  const range = settle && state.data?.range ? kakaoRangeFromKeyV229178(state.data.range) : null;
  const close = () => closeKakaoBulkAskV229173(context, state);
  if (answer === "no") return await close() ? note("handled", "그대로 두었어요. 아무것도 바꾸지 않았어요.", ["정산"]) : kakaoBulkStaleReplyV229173(note, month, range?.word);
  // V22.9.178(Codex 처음 검토 P1-4): 기간 정산을 운영 변수로 끈 뒤에는 열려 있던 기간 확인도 승인하지 않는다 — 닫고 기간 말과 같은 달 안내를 보낸다.
  // Codex 재검토 P1-5: 닫지 못했으면(저장 오류) 닫은 것처럼 달 안내를 보내지 않는다 — 확인이 남아 있다고 알린다(그 확인은 30분 뒤 저절로 닫힌다).
  if (state.data?.range !== undefined && !kakaoRangeSettleOnV229178(env)) {
    if (await close().catch(() => null) === null) return note("read_failed", "앞서 물어본 확인을 닫지 못했어요. 아무것도 바꾸지 않았어요.\n잠시 뒤 ‘취소’를 보내 주세요.", ["취소"]);
    return note("flow_question", kakaoSettlementMonthGuideTextV229164());
  }
  // 앞 카드의 단추(다른 달·다른 건수·다른 일)나 그사이 바꾼 가계부에서는 쓰지 않는다. Codex 재검토 P2-11: 이름 없는 확인이 물은 지 5분이 지났으면 ‘5분 안에 네’ 라고 하지 않고
  // 그 확인을 새로 보인다(아래 again — 새로 보인 확인의 5분이 다시 시작된다).
  const oldLead = answer === "old" ? "앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요." : "";
  if (answer === "old" && (word || Date.now() - Number(state.data?.at) < KAKAO_BULK_YES_MS_V229173)) return note("flow_question", `앞서 물어본 확인의 단추라 아무것도 바꾸지 않았어요.\n지금 기다리는 확인을 승인하려면 ${word ? `‘${word}’${josa(word, "을를")} 눌러 주세요.` : "5분 안에 ‘네’를 보내 주세요."}`, [word, "취소"]);
  if (String(state.data?.household_id || "") !== String(household.id) || !validMonth(month) || (state.data?.range !== undefined && range?.months[0] !== month)) {
    await close();
    return note("flow_question", "물어본 뒤 가계부가 바뀌어 아무것도 바꾸지 않았어요. 처음 말을 다시 보내 주세요.");
  }
  if (!canManage) return note("handled", KAKAO_BULK_MANAGE_TEXT_V229173, ["정산"]);
  const householdId = String(household.id), userId = String(user.id), label = range ? range.label : kakaoSettlementMonthLabelV229164(month);
  const action = settle ? "settle" : "payer", again = settle ? (range ? range.doneWord : kakaoSettleDoneWordV229173(month)) : "";
  const look = range ? range.word : kakaoSettlementWordV229173(month);
  const read = () => (range ? readKakaoSettlementRangeV229178(env, householdId, range) : readKakaoSettlementMonthV229173(env, householdId, month));
  const peopleOf = (data) => kakaoBulkPeopleV229173({ ...data, userId });
  const askAgain = async (data, lead = "") => (settle ? askKakaoSettleV229173({ ...context, month, range, lead }, data)
    : askKakaoPayerConfirmV229173({ ...context, month, from, to, lead }, data, peopleOf(data), await kakaoBulkEditWindowV229173(context)));
  if (answer === "again" || answer === "old") return askAgain(await read(), oldLead);
  let plan = null, people = null, closed = false, done = null;
  try {
    done = await runBulkChangeV229173(env, { householdId, month, range: range?.key || "", userId, via: "kakao", read, decide: async (data) => {
      people = settle ? null : peopleOf(data);
      plan = !data.marks ? null : settle ? kakaoSettlePlanV229173(data) : kakaoPayerPlanV229173(data, people, { from, to });
      if (!plan || plan.digest !== digest || (!settle && !people.can.has(to))) return { stop: "again" };
      // 흐름을 먼저 닫는다: 읽은 값 그대로일 때만이라 두 번 눌러도 한 번만 바뀐다. 닫혔는지 모르면 바꾸지 않는다.
      const result = await close().catch(() => null);
      if (!result) return { stop: result === null ? "failed" : "closed" };
      closed = true;
      return settle ? { action, rows: [...plan.rows, ...plan.refunds] } : { action, rows: plan.rows, to };
    } });
  } catch (err) {
    // 잠금을 얻지 못했거나 읽기가 실패했으면 확인은 아직 열려 있다 — 같은 단추를 다시 누르면 된다.
    return kakaoBulkFailedReplyV229173(context, err, { action, month, again, look, pressed: closed ? "" : word });
  }
  if (done.stop === "again") return askAgain(done.data);
  if (done.stop === "closed") return kakaoBulkStaleReplyV229173(note, month, look);
  if (done.stop) return kakaoBulkFailedReplyV229173(context, new Error("kakao_bulk_close_failed"), { action, month, again, look });
  const settlementWord = look, undoWord = range ? kakaoRangeUndoWordV229178(range) : kakaoBulkUndoWordV229173(action, month);
  // 일 년이 넘은 달의 되돌리는 말(해까지 적는다)과 긴 기간의 되돌리는 말은 단추(14자)에 들지 않는다 — 보낼 말을 글로 알린다.
  const undoLine = (when) => `${when} 7일 안에 ${undoWord.length > 14 ? `‘${undoWord}’를 보내 주세요.` : "되돌릴 수 있어요."}`;
  if (settle) {
    const marked = done.rows.filter((row) => row.type !== "income");
    if (!marked.length) return note("handled", `${label} 지출은 이미 정산 완료예요.`, [settlementWord]);
    return note("handled", [
      `✅ ${label} 지출 ${settledCountTextV229173(marked)}을 정산 완료로 표시했어요.`,
      // V22.9.178(Codex 처음 검토 P2-8): 기간은 그 달의 다른 미정산 지출이 다음 정산에 그대로 든다 — ‘새로 적은 지출만’ 이라고 하지 않는다.
      range ? "표시한 지출은 다음 정산부터 빠져요." : "다음 정산부터는 새로 적은 지출만 계산해요.",
      undoLine("잘못 눌렀으면"),
    ].join("\n"), [undoWord, settlementWord]);
  }
  return note("handled", [
    `✅ ${label} 지출 ${numberWithCommas(done.count)}건의 지출자를 바꿨어요.`,
    `${plan.label} → ${people.name(to)} · ${numberWithCommas(settledSumV229173(done.rows))}원`,
    ...(done.skipped ? [`환불에 연결된 ${numberWithCommas(done.skipped)}건은 바꾸지 않았어요.`] : []),
    ...(done.undo ? [undoLine("잘못 바꿨으면")] : []),
    ...(done.undo && done.lost ? [`지출자가 없거나 나간 사람이던 ${numberWithCommas(done.lost)}건은 되돌릴 수 없어요.`] : []),
  ].join("\n"), [done.undo ? undoWord : "", settlementWord]);
}

// 바꾸지 못한 답. pressed 는 확인이 아직 열려 있어 다시 누르면 되는 단추, again 은 처음부터 다시 보낼 말이다. look 은 결과를 볼 말이다(V22.9.178 — 기간이면 그 기간 정산 말).
function kakaoBulkFailedReplyV229173({ note }, err, { action = "", month = "", pressed = "", again = "", look = kakaoSettlementWordV229173(month) } = {}) {
  rememberOpsEvent({ kind: "kakao_bulk_failed", severity: "warn", path: "/skill", method: "POST", detail: `${action}: ${safeError(err)}` });
  if (isUncertainStorageWrite(err)) {
    const word = look;
    return note("restore_uncertain", `처리 결과를 확인하지 못했어요.\n같은 말을 다시 보내지 말고 ‘${word}’에서 확인해 주세요.`, [word]);
  }
  const why = /settings_rmw_busy/.test(safeError(err)) ? "다른 저장이 진행 중이라" : "저장하지 못해";
  const retry = pressed ? `‘${pressed}’${josa(pressed, "을를")} 다시 눌러 주세요.` : again ? `‘${again}’${josa(again, "을를")} 다시 보내 주세요.` : "처음 말을 다시 보내 주세요.";
  return note("restore_failed", `${why} 아무것도 바꾸지 않았어요.\n잠시 뒤 ${retry}`, [pressed || again]);
}

// 마지막에 한꺼번에 바꾼 것 하나를 되돌린다. 물음표로 물었거나 말한 일·달과 다르면 되돌리지 않고 마지막 일이 무엇인지 알린다.
// V22.9.178: 기간 되돌리기 말(asked.rangeSaid — ‘7/4~7 되돌리기’)은 마지막 일이 그 기간 표시일 때만 되돌리고, 달을 말한 되돌리기는 마지막 일이 기간 표시이면 되돌리지 않는다
// (Codex 처음 검토 P1-5·P1-6 — 둘 다 마지막 일이 무엇인지 알린다). 기간 정산을 끈 뒤에도 되돌리기는 되고, 그때 권하는 정산 말은 달 말이다.
async function undoKakaoBulkV229173(context) {
  const { env, user, household, note, undo: asked, usage = null } = context;
  const rangeOn = kakaoRangeSettleOnV229178(env);
  const where = "기록을 골라 고치려면 웹 거래 내역의 ‘여러 건 고르기’를 써 주세요.";
  const last = await readBulkUndoV229173(env, household.id, user.id);
  if (!last) return note("handled", `지금 되돌릴 것이 없어요.\n한꺼번에 바꾼 것은 바꾼 분이 7일 안에 마지막 것 하나만 되돌릴 수 있어요.\n${where}`, [kakaoSettlementWordV229173(asked.month), "웹가계부"]);
  // V22.9.178: 기간 정산 표시였으면(last.range) 그 기간 이름·정산 말과 그 기간의 되돌리는 말(‘7/4~7 되돌리기’)을 쓴다.
  const range = last.range ? kakaoRangeFromKeyV229178(last.range) : null;
  const label = range ? range.label : kakaoSettlementMonthLabelV229164(last.month), settlementWord = range && rangeOn ? range.word : kakaoSettlementWordV229173(last.month);
  if (last.kind === "clear") return note("flow_question", `마지막에 한꺼번에 바꾼 것은 웹에서 ${label} 정산 표시 ${numberWithCommas(last.count)}건을 지운 일이에요.\n웹 거래 내역의 ‘여러 건 고르기’에서 되돌릴 수 있어요.`, ["웹가계부"]);
  const word = range ? kakaoRangeUndoWordV229178(range) : kakaoBulkUndoWordV229173(last.kind, last.month);
  // Codex 재검토 P2-7: 기간의 되돌리는 말은 그 기간의 달·날 숫자로도 견준다 — 오늘 다시 읽으면 해가 달라지는 날(183일 문턱을 지난 다음 날 — ‘7/8~10’ 이 앞날이 된다)에도
  // 하루 전에 준 되돌리는 말이 그 일을 되돌린다(마지막 일은 7일 안의 한 가지라 숫자가 같으면 그 일이다).
  const sameRange = (!!asked.range && asked.range === last.range) || (!!asked.rangeMd && !!range && asked.rangeMd === kakaoRangeMdV229178(range));
  const otherMonth = asked.monthSaid && (asked.month !== last.month || !!last.range), otherRange = asked.rangeSaid && !sameRange;
  if (asked.asked || (asked.kind !== "any" && asked.kind !== last.kind) || otherMonth || otherRange) {
    return note("flow_question", `마지막에 한꺼번에 바꾼 것은 ${label} ${last.kind === "payer" ? `지출자 바꾸기 ${numberWithCommas(last.count)}건` : `정산 완료 표시 ${numberWithCommas(last.count)}건`}이에요. 아직 되돌리지 않았어요.\n그 일을 되돌리려면 ‘${word}’를 보내 주세요.`, [word, settlementWord]);
  }
  // Codex 처음 검토 P2-12·재검토 P2-12: 기간 표시를 실제로 되돌리는 요청만 기간 정산으로 센다(마지막 일과 맞지 않아 알리기만 한 ‘지출자 되돌리기’·‘7월 정산 완료 되돌리기’ 는
  // 그 말의 일 그대로 — 처리기가 정한 이름).
  if (range && usage && rangeOn) usage.intent = "SETTLEMENT_RANGE";
  let done;
  try {
    done = await undoBulkV229173(env, { householdId: String(household.id), userId: String(user.id), at: last.at });
  } catch (err) {
    return kakaoBulkFailedReplyV229173(context, err, { action: "undo", month: last.month, again: word, look: settlementWord });
  }
  if (done.outcome === "none") return note("handled", "이미 되돌렸어요.", [settlementWord]);
  if (done.outcome === "part") return note("restore_failed", `${label} 지출 ${numberWithCommas(done.count)}건의 지출자만 되돌렸어요.\n${numberWithCommas(done.left)}건은 저장하지 못해 아직 그대로예요. 잠시 뒤 ‘${word}’를 다시 보내 주세요.`, [word, settlementWord]);
  const skipped = [
    ...(done.skipped ? [`그 뒤에 따로 바뀐 ${numberWithCommas(done.skipped)}건은 그대로 뒀어요.`] : []),
    ...(done.lost ? [`원래 지출자가 없거나 나간 사람이던 ${numberWithCommas(done.lost)}건은 되돌릴 수 없어 그대로예요.`] : []),
  ];
  if (!done.count) return note("handled", [skipped.length ? "되돌릴 기록이 없어요." : "그때 바뀐 기록이 없어 되돌릴 것이 없어요.", ...skipped].join("\n"), [settlementWord]);
  const back = last.kind === "payer" ? [`↩️ ${label} 지출 ${numberWithCommas(done.count)}건의 지출자를 되돌렸어요.`]
    : [`↩️ ${label} 정산 완료 표시 ${numberWithCommas(done.count)}건을 되돌렸어요.`, kakaoBulkReopenedTextV229173(done)];
  return note("handled", [...back, ...skipped].join("\n"), [settlementWord]);
}

// 표시를 되돌린 기록 가운데 다시 정산에 드는 것만 그렇게 말한다. 나머지는 그 전에도 표시가 있던 기록이라 앞 표시로 돌아간다(지금 값이 그 표시와 같으면 ‘정산 완료’, 다르면 ‘정산 뒤 바뀜’ — 둘 다 계산에서 빠진다).
function kakaoBulkReopenedTextV229173({ count = 0, reopened = 0 } = {}) {
  if (reopened === count) return "그 지출은 다시 정산에 들어가요.";
  const kept = `${numberWithCommas(count - reopened)}건은 전에도 정산한 기록이라 계속 계산에서 빠져요.`;
  return reopened ? `${numberWithCommas(reopened)}건은 다시 정산에 들어가고, ${kept}` : kept;
}
// @build:exports-start
export {
  handleKakaoSettleBulkV229173, isKakaoBulkButtonWordV229173, isKakaoRangeSettleWordV229178,
  isKakaoSettleBulkCommandV229173, isKakaoSettleBulkOverEditV229173,
  kakaoSettleBulkDeferredReplyV229173, kakaoSettlementReplyV229173,
};
// @build:exports-end
