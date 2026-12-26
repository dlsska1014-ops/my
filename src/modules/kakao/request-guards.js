// @build:imports-start
import {
  AB_KAKAO_INFLIGHT, AB_KAKAO_REPEAT_GUARD, boundedRuntimeNumber, markKakaoNluOutcomeV229148,
  pruneTimestampMap,
} from "../runtime/ops-telemetry.js";
import { incompleteFeatureQaEnabled } from "../public/site-config.js";
import {
  explicitDateIntent, moneyTokenSpans, quickInputDate, quickLoanInterestIncome,
} from "../client/shared-input-parsers.js";
import { foldInputWidth, foreignCurrencyAmountIn } from "../client/shared-input-nlu.js";
import { jsonResponse } from "../runtime/http.js";
import { verifyAdminSession } from "../auth/crypto-admin-session.js";
import { MAX_TRANSACTION_AMOUNT } from "../admin/transactions-households.js";
import { kakaoSkillSafeFallbackText } from "./reply-texts.js";
import { isCommandMenuCommand, isHouseholdSwitchCommand } from "./intent-nlu.js";
import {
  KAKAO_GROUP_MENTION_V229134, KAKAO_QR_MESSAGE_MAX_V229127, kakaoText,
  kakaoTypeChoiceAskTextV229127,
} from "./response-builders.js";
import { kakaoManualTopic } from "./manual-guides.js";
import {
  KAKAO_DELETE_WORD_V4, KAKAO_EDIT_AMOUNT_V4, KAKAO_EDIT_VERB_V4,
} from "./edit-vocabulary.js";
import { stripKakaoNowNumberV229185 } from "./shifted-number-v229185.js";
import {
  KAKAO_AMOUNT_CHANGE_TAIL_V4, KAKAO_LATEST_AMOUNT_EDIT_V4, KAKAO_SEQ_AMOUNT_EDIT_V4,
  hasKakaoEditSessionHint, isKakaoTransactionSpenderChangeCommand, kakaoEditDayPrefixV4,
  kakaoEditInputTextV4, parseKakaoDeleteCommandV4, parseKakaoEditCommandV4,
  parseKakaoRestoreCommandV4, stripKakaoEditDatePrefixV4,
} from "./edit-session-v4.js";
import { isExactKakaoEditFieldStart, isKakaoAmountAnswer } from "./edit-state-machine.js";
import {
  isKakaoFlowCancelCommand, isKakaoGuidedCommand, isKakaoStartCommand,
} from "./guided-flow-state.js";
import {
  hasKakaoBudgetWordV229167, isKakaoBudgetMonthWordOnlyV229181, isKakaoBudgetYearMonthCommand,
  isKakaoReservedCreateFlowReply, parseKakaoSummaryRange,
} from "./household-budget-commands.js";
import { normalizeKakaoButtonLabel } from "./skill-handler.js";
import { parseKakaoSeparatePurchaseCommand } from "./separate-purchase.js";
import { getKakaoBotGroupKey } from "./group-links-first-record.js";
import { getKakaoUserKey, stableShortHash } from "./identity-chat-first.js";
import {
  isBudgetCommand, isEditGuideSimpleCommand, isGroupLinkInfoCommand, isHelpCommand,
  isInputExampleCommand, isInviteCommand, isLinkCommand, isRecentCommand, isSettlementCommand,
  isSummaryCommand, isUndoCommand, parseGroupBindCommand,
} from "./simple-commands.js";
import {
  isKakaoBulkButtonWordV229173, isKakaoRangeSettleWordV229178, isKakaoSettleBulkCommandV229173,
  kakaoSettleBulkDeferredReplyV229173,
} from "./settle-commands-v229173.js";
import {
  kakaoCommandGuardQuickRepliesV229181, kakaoCommandGuardTextV229181, kakaoCommandGuardV229181,
} from "./command-guard-v229181.js";
import {
  kakaoRoomBareAmountAskV229181, parseKakaoBudgetButtonV229181,
} from "./budget-buttons-v229181.js";
import {
  kakaoBillThenPaidV229187, kakaoCommaAfterManV229185, kakaoDoubleCountV229185, kakaoEulReulV229185,
  kakaoFarDayV229185, kakaoFixLatestCommandV229186, kakaoFixLikeV229185, kakaoFixTargetV229185,
  kakaoInsteadRowV229185, kakaoLostAmountV229185, kakaoMoneyBackV229185, kakaoNotYetV229185,
  kakaoNthWeekV229185, kakaoNumberReadV229185, kakaoOtherDayV229185, kakaoRowsBySpanV229187,
} from "./plain-talk-v229185.js";
import {
  KAKAO_FX_ASK_TEXT_V229188, kakaoFxOnV229188, readKakaoFxV229188,
} from "./fx-line-v229188.js";
import { kakaoSplitShareLineV229188 } from "./split-share-v229188.js";
import {
  KAKAO_CLAUSE_SEPARATOR_V229165, KAKAO_LIST_MARKER_PREFIX, attachDateOnlyPieces,
  cardDigitsShapesV229153, cardSmsDatesV229122, extractLeadingDateHint, findAmountTokenSpans,
  hasDateHint, isDateOnlyPiece, parseMultipleTransactions, parseTransaction, splitAmountSemicolons,
  splitByAmountEnds, splitInlineNumberedList, stripCardDigitsV22994,
} from "../nlu/transaction-parser.js";
import {
  detectType, extractAmount, normalizeText, withNormalizeTextScope,
} from "../nlu/amount-parser.js";
import {
  extractDate, formatDate, kstReplyTodayV229153, nowKstDate, resolveWeekdayPhrase,
} from "../nlu/date-payment.js";
import { cleanMemo, inferCategoryFromMemoV229162 } from "../nlu/category-rules.js";
import { numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

function stripKakaoBotMention(text = "") {
  let t = String(text || "").trim();
  // 그룹챗봇 payload에 멘션 문자열이 포함되는 환경도 안전하게 처리합니다.
  // V22.9.20: 이름을 바꿨지만 단톡방에는 옛 멘션이 남을 수 있어 둘 다 벗긴다.
  t = t.replace(/^@?(?:말해가계부|똑똑한가계부)(?:봇)?\s*/i, "");
  t = t.replace(/^@[가-힣A-Za-z0-9_.-]{1,40}\s+/, "");
  return t.trim();
}

function stripLeadingCommand(text = "") {
  const t = stripKakaoBotMention(text);
  // "기록 점심 12000원" / "/기록 점심 12000원" → "점심 12000원"
  // V22.9.81 X-29: 대표 명령어 ‘기록하기’를 누르고 이어 쓴 "기록하기 점심 12000원"·"기록하기: 커피 4500원"·"입력하기 …"도 뗀다.
  // 명령어만 보낸 "기록하기"는 그대로 두어 기록 방법 안내로 간다.
  // "수정 01번 금액 13000원" → "01번 금액 13000원"
  const m = t.match(/^\/?(기록하기|입력하기|기록|입력)(?:\s*[:：]\s*|\s+)(.+)$/i);
  // V22.9.167 K8 L: ‘기록 보여줘’·‘기록 보기’·‘기록 알려줘’ 는 기록 머리 + 글이 아니라 최근 내역 물음이다(simple-commands.js isRecentCommand) — 머리를 떼면 ‘보여줘’ 만 남아
  // 못 알아들음이었다. 뒤가 그 말 하나뿐일 때만 그대로 둔다.
  if (m && /^기록$/i.test(m[1]) && /^(?:보여\s?줘(?:요)?|보기|알려\s?줘(?:요)?)$/.test(m[2].trim())) return t.trim();
  if (m) return m[2].trim();
  // V22.9.93 Q-79: ‘수정’ 을 떼면 ‘1번 커피 5000원’ 이 ‘1번 국도 8000원’ 같은 기록과 같아져 메모 ‘1번 커피’ 로 저장됐다. ‘수정 01번 …’ 처럼 두 자리로 맞춰 고치는 말로 남긴다.
  const e = t.match(/^\/?수정\s+(\d{1,3}\s*번.+)$/i);
  if (e) return e[1].trim().replace(/^(\d)(?=\s*번(?:[\s,]|$))/, "0$1");
  // 대표 명령어가 /시작처럼 전달되거나 사용자가 직접 슬래시를 입력해도
  // 모든 기존 자연어 판별 함수가 동일한 문장을 받도록 선행 슬래시를 제거합니다.
  if (/^\/+\s*$/.test(t)) return "메뉴";
  return t.replace(/^\/+\s*/, "").trim();
}

// D3: 날짜를 앞에 붙인 수정·삭제·복구 명령("어제 01번 금액 5000", "7/10 01번 삭제")은 날짜를 뗀 본문으로 판정한다.
// 기록 입력의 날짜 접두(요일 등)와 수정 명령의 날짜 접두(엊그제·M-D 등)를 모두 떼어 낸다.
function kakaoEditControlTextV4(text = "") {
  const raw = stripKakaoNowNumberV229185(normalizeText(stripLeadingCommand(text))); // V22.9.185 N23: ‘지금 수정 02번 …’
  const afterHint = raw.slice(extractLeadingDateHint(raw).length).trim();
  return stripKakaoEditDatePrefixV4(afterHint).replace(/^\d{1,2}\s*(?:일|주)\s*전\s+/, "").trim();
}

function looksLikeKakaoEditCommandV4(text = "") {
  const control = kakaoEditControlTextV4(text);
  const original = stripKakaoNowNumberV229185(normalizeText(stripKakaoBotMention(text)).replace(/^\/+\s*/, ""));
  return /^(?:수정|삭제|복구)\s*\d+/.test(control)
    || /^\d+\s*번\s*(?:금액|분류|결제수단|내용|날짜|지출자|수입자|수입|지출|수정|삭제|제거|복구)(?=\s|$)/.test(control)
    // V22.9.63 감사(1:1 1): "수정 01번 금액을 13000원으로", "01번 가격 13200", "수정 01번 13300원으로"처럼 조사·동의어·값만 있는
    // 수정 말이 새 지출로 저장됐다(stripLeadingCommand 가 앞의 ‘수정’을 떼고 나면 위 두 규칙이 못 알아봤다). 앞에 ‘수정 NN번’이
    // 있었거나 번호 뒤에 수정 낱말(동의어·조사 포함)이 오면 수정 명령이다. "2번 출구 택시 8000원"처럼 수정 낱말이 없는 번호는 기록이다.
    || /^수정\s*\d{1,3}\s*번(?=\s|$)/.test(original)
    // "01번 13300원으로"는 번호 뒤에 바로 값이 온 수정이다(기록이라면 내용이 있어야 한다).
    // "01번 02번 금액 5000"처럼 번호가 둘 이상 이어지고 수정 낱말이 오면 수정 시도다(한 건씩만 받는다).
    // V22.9.93 Q-49: 예전 꼴 ‘\s*[,·]?\s*’ 은 공백 하나를 앞뒤 어느 쪽이 가져갈지 갈려 ‘1번 ’ 30번이면 몇 초를 넘겼다(모든 카카오 말이 지난다).
    || /^\d+\s*번(?:\s*(?:[,·]\s*)?\d+\s*번)+\s*(?:금액|가격|얼마|액수|돈|값|분류|카테고리|항목|결제수단|결재수단|수단|지불수단|지불방법|결제방법|내용|이름|품목|제목|메모|날짜|일자|날자|지출자|결제자|결재자|지불자|수입자|삭제|제거|복구|수정)(?=\s|$)/.test(control)
    || KAKAO_SEQ_AMOUNT_EDIT_V4.test(control)
    || /^\d+\s*번\s*(?:금액|가격|얼마|액수|돈|값|분류|카테고리|항목|결제수단|결재수단|수단|지불수단|지불방법|결제방법|내용|이름|품목|제목|메모|날짜|일자|날자|지출자|결제자|결재자|지불자|수입자)(?:을|를|은|는|이|가|도|만|으로|로)?(?=\s|$)/.test(control)
    // "방금 금액 7000"은 방금 기록의 수정이다(parseKakaoEditCommandV4 의 latest 문법). 새 지출 "방금 금액"이 아니다.
    || /^(?:(?:방금|최근|마지막)\s*(?:거|것|건|꺼|기록|입력)?|아까\s*(?:거|것|건|꺼|기록|입력))\s*(?:금액|가격|분류|카테고리|결제수단|내용|메모|날짜|일자|지출자|결제자|수입자)(?:을|를|은|는|이|가)?(?=\s|$)/.test(normalizeText(stripLeadingCommand(text)))
    || KAKAO_LATEST_AMOUNT_EDIT_V4.test(normalizeText(stripLeadingCommand(text)));
}

// V22.9.93 Q-24: 번호 없이 기록을 고치거나 지우려는 말. 어느 기록인지 몰라 고치지는 않지만, 저장하면 메모에 ‘바꿔줘’·‘삭제’ 가 남은 기록이 하나 더 생긴다.
// 금액 뒤에 고치는 말이 오지 않으면(‘바지 수정 5000원’·‘5000원으로 점심’) 기록이다.
// V22.9.93 Q-30: 저장 바로 앞에서만 보면 신뢰된 방(tryKakaoGroupFirstRecord)과 1:1 첫 기록, 열린 세션의 새 기록 넘김이 이 판정 전에 저장해 버린다. 강한 입력 판정이 함께 쓴다.
// 칸 이름으로 시작하는 말은 두 낱말까지만 본다(‘날짜 변경 수수료 30000원’ 은 기록이다).
// V22.9.93 Q-68: ‘메모 패드 3000원’·‘내용 증명 5000원’·‘분류 작업비 30000원’·‘날짜 변경 30000원’ 은 이름이라 기록이다. ‘제거’ 는 금액 바로 뒤에서만 고치는 말이다(‘3만원 곰팡이 제거’ 는 기록이다).
const KAKAO_DELETE_TAIL_V4 = new RegExp(String.raw`(?:\S\s+(?!제거)|(?:원|\d|[만천])\s+)${KAKAO_DELETE_WORD_V4}$`);
// V22.9.93 Q-84: 시키는 말이 앞에 오거나(‘바꿔줘 5000원’·‘정정 5000원’) 대상만 가리킨 꼴(‘그거 5000원으로’·‘1번은 5000원’·‘방금 거 5000원 맞아’)도 고치는 말이다. ‘아까 거 환불 5000원’ 은 기록이다.
const KAKAO_CHANGE_FIRST_V4 = new RegExp(String.raw`^(?:${KAKAO_EDIT_VERB_V4}\s+${KAKAO_EDIT_AMOUNT_V4}(?:\s*(?:으로|로))?|(?:그거|이거|저거|그것|이것|저것)(?:을|를)?\s+${KAKAO_EDIT_AMOUNT_V4}\s*(?:으로|로)|\d{1,2}\s*번(?:은|는)\s+${KAKAO_EDIT_AMOUNT_V4}|(?:방금|아까)\s*(?:거|것|건|꺼)\s+${KAKAO_EDIT_AMOUNT_V4}\s+맞(?:아요?|음|습니다|다))$`);
// V22.9.93 Q-80: ‘4500원 말고 5000원’·‘커피 8000 아니 9000’ 이 두 건이 됐다. 앞도 뒤도 금액이고 말이 거기서 끝날 때만 고치는 말이다(‘커피 4500 말고 라떼 5000’·‘병원 말고 3만원’·‘학원 아니고 30만원’·‘팁 5000원 말고 1000원 더 줌’ 은 기록이다).
const KAKAO_AMOUNT_WORD_V4 = String.raw`(?:${KAKAO_EDIT_AMOUNT_V4}|[일이삼사오육칠팔구십백천만억]+[십백천만억])`;
const KAKAO_AMOUNT_INSTEAD_V4 = new RegExp(String.raw`(?:^|\s)${KAKAO_AMOUNT_WORD_V4}\s*(?:(?:이|가)?\s*(?:아니(?:고요?|라|구|야|요|에요|예요|지|잖아)?|아닌데|아닙니다)|말고|말구)[,\s]+${KAKAO_AMOUNT_WORD_V4}\s*(?:으로|로|이야|야|이요|요|임|입니다|이에요|예요|맞아요?|맞음)?$`);

// V22.9.93 Q-105: ‘5000원으로 다시 적어줘’·‘금액 잘못 넣었어 5000원’·‘방금 거 만 5000으로’ 가 새 기록이 됐다(운영에도 있었다).
function looksLikeKakaoChangeRequest(text = "") {
  const t = normalizeText(text);
  return KAKAO_AMOUNT_CHANGE_TAIL_V4.test(t)
    || isKakaoAmountAnswer(t)
    || (KAKAO_DELETE_TAIL_V4.test(t) && !/(?:예산|가계부|단톡방|연결|구성원|초대|카테고리|분류|정기|알림)/.test(t))
    || /^(?:수정|삭제)\s+(?!테이프|액|펜|볼펜|화장)\S/.test(t)
    || /^(?:금액|가격)\s*(?:수정|변경)(?:\s+\d[\d,.]*\s*원?)?$/.test(t)
    || /^(?:금액|가격)\s*(?:이|가|을|를)?\s*(?:틀렸|틀려|잘못\s*(?:됐|됨|되었|입력|적|썼|넣|기록|저장))/.test(t)
    || /^(?:틀렸|틀려|잘못\s*(?:됐|됨|되었|입력|적|썼|기록|저장))\S*\s+.*\d/.test(t)
    || KAKAO_CHANGE_FIRST_V4.test(t)
    || /^(?:금액|가격|내용|분류|결제수단|날짜|메모)(?:을|를|은|는|이|가)?\s+(?!패드|보드|증명|작업|변경)\S+(?:\s+\S+)?$/.test(t)
    || /^\d{1,3}\s*번\s.*(?:원|\d|[만천])\s*(?:으로|로)$/.test(t)
    || /^0\d\s*번[,\s]/.test(t)
    || /^\d{1,3}\s*번\s*(?:거|것|꺼|건|기록|입력)(?:을|를)?\s/.test(t)
    || (/말[고구]|아니|아닌|아닙/.test(t) && KAKAO_AMOUNT_INSTEAD_V4.test(t))
    || /^(?:방금|아까)\s*(?:거|것|건|꺼)\s+\S+\s+\d[\d,]*\s*원?\s*(?:으로|로)$/.test(t)
    || /^아까\s*(?:거|것|건|꺼|기록|입력)?\s*(?:금액|가격)(?:을|를|은|는|이|가)?(?=\s|$)/.test(t);
}

function isStrongKakaoTransactionInput(text = "", parsedList = []) {
  const raw = normalizeText(stripLeadingCommand(text));
  if (!raw || !Array.isArray(parsedList) || !parsedList.length) return false;
  if (looksLikeKakaoEditCommandV4(text) || looksLikeKakaoEditCommandV4(raw) || looksLikeKakaoChangeRequest(text) || looksLikeKakaoChangeRequest(raw)) return false;
  if (/(?:^|\s)예산(?=\s|$)|^초대코드|^단톡방\s*연결|^가계부\s*(?:참여|만들기|생성)/.test(raw)) return false;
  // V22.9.93 Q-72: 거래 해석기와 같은 입구로 읽는다. 원문을 읽어 처음 쓰는 사람의 ‘월세 1.200.000원’ 이 저장되지 않고 시작 안내만 받았다.
  const folded = foldInputWidth(raw);
  const amountInfo = extractAmount(folded);
  if (!amountInfo?.amount) return false;
  const remainder = folded
    .replace(amountInfo.raw || "", " ")
    .replace(/(국민|신한|현대|삼성|롯데|우리|하나|농협|카카오|토스)?\s*(카드|체크카드|신용카드)|현금|계좌이체|이체|페이/gi, " ")
    .replace(/오늘|어제|그제|그저께|내일/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // 금액만 보낸 단계형 답변(예: 100만원)은 빠른 거래 경로로 보내지 않습니다. V22.9.93 Q-81: ‘5000정도’·‘5000쯤’ 의 끝맺음도 내용이 아니다(수정 중인 답이 새 기록이 됐다).
  // V22.9.186: ‘1번 12000정도’·‘1번은 12000입니다’ 처럼 번호로 고치는 말에 ‘원’ 없이 끝말이 붙은 것은 ‘1번 12000원’ 과 같게 본다(앞 판에서 1번을 고치지 않고 새 기록이 됐다). ‘3번 버스 1500쯤’ 은 기록이다.
  const numbered = kakaoWonCountV229186(folded) > kakaoWonCountV229186(raw) && parseKakaoEditCommandV4(kakaoEditInputTextV4(raw))?.seq ? remainder.replace(KAKAO_NUMBERED_TAIL_V229186, "") : remainder;
  return /[가-힣A-Za-z]{2,}/.test(numbered.replace(/^(?:에|이요|요|이에요|예요|입니다|임|(?:정도|쯤|가량)(?:이?요|입니다|이에요|예요)?)$/, ""));
}

// V22.9.63 감사(1:1 2): 가계부가 없는 사람의 첫 기록 자동 준비는 "밥 4500원", "물 1000원"처럼 한 글자 내용도 받는다. 강한 입력
// 판정(내용 두 글자 이상)은 그대로 두고, 단위(원)가 분명한 한 건짜리 기록만 더 받는다. 첫 기록 자동 준비 자리에서만 쓴다.
function isKakaoFirstRecordInput(text = "", parsedList = [], { rawText = text } = {}) {
  // V22.9.167 K1(A — 12-09 후보 재현): 예산 낱말이 조사·붙여 쓴 이름과 함께 든 말(‘예산을 100만원으로’·‘식비예산은 30만원’ — household-budget-commands.js
  // hasKakaoBudgetWordV229167)은 강한 기록 입력이어도 기록으로 저장하는 길(1:1 첫 기록·방 기록·저장 지점 자동 고름 — skill-handler.js firstRecordInput)로 보내지 않는다.
  // 그 말은 예산 처리기가 받는다(설정 또는 예산 안내 — 기록 저장 없음). 강한 기록 입력 판정(위)은 예전 그대로라 길 고르기 읽기·열린 수정 창·명령 관문은 예전과 같다.
  // V22.9.180(Codex 재검토 P1): rawText = 받은 글(text 는 다듬은 글일 수 있다 — 줄 바꿈이 없으면 여러 건 글인지 셀 수 없다). 붙여 쓴 예산 명령이 여러 건 글의 한 조각이면 예산 낱말이 아니다.
  if (hasKakaoBudgetWordV229167(normalizeText(stripLeadingCommand(text)), { rawText: stripLeadingCommand(rawText) })) return false;
  if (isStrongKakaoTransactionInput(text, parsedList)) return true;
  const raw = normalizeText(stripLeadingCommand(text));
  if (!raw || !Array.isArray(parsedList) || parsedList.length !== 1) return false;
  if (looksLikeKakaoEditCommandV4(text) || looksLikeKakaoEditCommandV4(raw) || looksLikeKakaoChangeRequest(text) || looksLikeKakaoChangeRequest(raw)) return false;
  if (/(?:^|\s)예산(?=\s|$)|^초대코드|^단톡방\s*연결|^가계부\s*(?:참여|만들기|생성)/.test(raw)) return false;
  const folded = foldInputWidth(raw);
  const amountInfo = extractAmount(folded);
  if (!amountInfo?.amount || !/원\s*$/.test(String(amountInfo.raw || ""))) return false;
  const remainder = folded
    .replace(amountInfo.raw || "", " ")
    .replace(/(국민|신한|현대|삼성|롯데|우리|하나|농협|카카오|토스)?\s*(카드|체크카드|신용카드)|현금|계좌이체|이체|페이/gi, " ")
    .replace(/오늘|어제|그제|그저께|내일/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /^[가-힣A-Za-z]+$/.test(remainder);
}

async function optionalWithin(promise, timeoutMs, fallback) {
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((resolve) => { timer = setTimeout(() => resolve(fallback), Math.max(50, Number(timeoutMs || 0))); }),
    ]);
  } catch (err) {
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function checkKakaoRepeatGuard(userKey = "", utterance = "", env = {}, payload = {}, { tooLong } = {}) {
  // V22.9.168 검토 R1-13: 1,500자를 넘는 말(skill-handler.js 공통 입구가 정한 같은 결정 — 따로 부르면 같은 함수로 본다)은 해석기를 부르지 않고 건너뛴다. 이 말은 라우터가
  // 읽지 않고 짧은 안내로 답하므로 잠글 일이 없다(예전에는 ‘초대’ 낱말이 든 긴 글을 여기서 먼저 해석했다).
  if (typeof tooLong === "boolean" ? tooLong : kakaoTooLongV229168(utterance)) return { ok: true, skipped: true, tooLong: true };
  const text = normalizeText(stripLeadingCommand(utterance));
  if (parseKakaoSeparatePurchaseCommand(text)) return {ok:true,skipped:true};
  // V22.9.187: ‘예시보기’ 의 답에는 지어낸 저장 답(‘💸 지출 저장했어요’)이 들어 있다. 아래 armKakaoRepeatGuard 가 그 글을 저장한 답으로 읽어, 곧바로 다시 누르면 ‘방금 같은 내용을 처리했어요’ 로
  // 답했다 — 읽기만 하는 화면이라 반복 방지를 받지 않는다.
  if (kakaoManualTopic(text) === "example") return { ok: true, skipped: true };
  // V22.9.126 D-7(최종 점검): ‘초대권 15000원’ 처럼 금액이 분명한 기록은 ‘초대’ 낱말이 있어도 다른 기록처럼 반복 방지를 받는다.
  if (!text || isKakaoStartCommand(text) || isCommandMenuCommand(text) || isSummaryCommand(text) || isRecentCommand(text) || isBudgetCommand(text) || isSettlementCommand(text) || isHelpCommand(text) || isLinkCommand(text) || (isInviteCommand(text) && !isStrongKakaoTransactionInput(text, parseMultipleTransactions(text, payload))) || isGroupLinkInfoCommand(text) || !!parseGroupBindCommand(text) || isHouseholdSwitchCommand(text) || isInputExampleCommand(text) || isEditGuideSimpleCommand(text) || isUndoCommand(text) || !!parseKakaoEditCommandV4(text) || !!parseKakaoDeleteCommandV4(text) || !!parseKakaoRestoreCommandV4(text) || isKakaoTransactionSpenderChangeCommand(text) || hasKakaoEditSessionHint(userKey, payload) || isKakaoGuidedCommand(text) || isKakaoReservedCreateFlowReply(text) || isKakaoFlowCancelCommand(text) || !!parseKakaoSummaryRange(text) || isKakaoBulkButtonWordV229173(text) || isKakaoSettleBulkCommandV229173(text)
    // V22.9.178: 기간 정산 말과 그 승인 단추는 달 정산 말처럼 반복 방지를 받지 않는다 — 물결표가 있어야 읽히므로 normalizeText 전의 글로 본다.
    || isKakaoRangeSettleWordV229178(stripLeadingCommand(utterance))
    // V22.9.181 R3: 예산 설정의 전용 단추(budget-buttons-v229181.js)도 예전 단추(‘30만원’·‘설정하기’)처럼 받지 않는다 — 기록이 아니고, 연달아 눌러도 같은 질문·같은 예산이다.
    || !!parseKakaoBudgetButtonV229181(utterance)) return { ok: true, skipped: true };
  const windowMs = boundedRuntimeNumber(env.KAKAO_REPEAT_GUARD_SECONDS, 8, 2, 600) * 1000;
  const now = Date.now();
  const conversationScope = getKakaoBotGroupKey(payload) || "direct";
  const key = `${String(userKey || "unknown").slice(0, 80)}|${stableShortHash(conversationScope)}|${stableShortHash(text)}`;
  const last = AB_KAKAO_REPEAT_GUARD.get(key) || 0;
  pruneTimestampMap(AB_KAKAO_REPEAT_GUARD, now);
  // 여기서 바로 기록하면 저장되지 않은 요청(가계부 선택 안내·인식 실패 등)까지 잠긴다.
  // 사용자가 같은 문구를 다시 보내도 막히면서 결국 아무것도 저장되지 않는다.
  // 실제로 저장이 끝난 뒤에만 armKakaoRepeatGuard 로 잠근다.
  if (last && now - Number(last) < windowMs) return { ok: false, key, elapsedMs: now - Number(last), windowMs };
  // 저장이 끝난 뒤에만 잠그다 보니 "처리 중"인 동안은 문이 열려 있었다.
  // 카카오는 응답이 늦으면 같은 발화를 다시 보내는데, 그 재전송이 이 창으로
  // 들어와 같은 기록이 두 번 남았다. 처리 중 표시를 먼저 걸어 그 창을 닫는다.
  const inFlightAt = AB_KAKAO_INFLIGHT.get(key) || 0;
  pruneTimestampMap(AB_KAKAO_INFLIGHT, now);
  if (inFlightAt && now - Number(inFlightAt) < windowMs) {
    return { ok: false, key, elapsedMs: now - Number(inFlightAt), windowMs, inFlight: true };
  }
  AB_KAKAO_INFLIGHT.set(key, now);
  return { ok: true, key, elapsedMs: last ? now - Number(last) : 0, windowMs };
}

// 처리가 끝나면 "처리 중" 표시는 반드시 내린다. 저장에 실패한 요청까지
// 잠긴 채로 남으면 사용자가 다시 보내도 아무것도 저장되지 않는다.
function clearKakaoInFlight(key = "") {
  if (key) AB_KAKAO_INFLIGHT.delete(key);
}

// 카카오 응답이 "실제로 저장·수정·삭제가 일어났다"고 말할 때만 중복 방지를 건다.
// V22.9.164 K12(AGY A5-1): 여러 건 저장 답의 ‘새로 저장 N건’(N ≥ 1 — ‘새로 저장 0건’ 은 저장하지 않은 답이다)도 저장한 답이다.
const AB_KAKAO_PERSISTED_RESPONSE = /(저장했어요|기록했어요|수정했어요|삭제했어요|복구했어요|반영했어요|등록했어요|건 저장|새로 저장 [1-9]\d*건)/;

// V22.9.164 K12(AGY A5-1): 말풍선 글만 모으던 것을 카드의 제목·글(textCard.title·description)까지 모은다. 예전에는 저장 답이 카드로 나가고
// 뒤에 카드가 하나 더 붙으면(단추가 달린 저장 답 + 약관·지난주 카드) 모은 글이 줄바꿈뿐이라 켜지지 않았고, 말풍선(방 참여 안내 등) + 저장 카드도 켜지지 않았다.
// 모은 글이 비면 예전처럼 받은 글 전체로 본다.
function kakaoRepeatGuardOutputTextV229164(output = {}) {
  return [output?.simpleText?.text, output?.textCard?.title, output?.textCard?.description].filter((part) => typeof part === "string" && part).join("\n");
}

function armKakaoRepeatGuard(key = "", responseText = "") {
  if (!key) return false;
  let text = String(responseText || "");
  try {
    const body = JSON.parse(text);
    text = String(body?.template?.outputs?.map(kakaoRepeatGuardOutputTextV229164).filter(Boolean).join("\n") || text);
  } catch (_error) {}
  if (!AB_KAKAO_PERSISTED_RESPONSE.test(text)) return false;
  AB_KAKAO_REPEAT_GUARD.set(key, Date.now());
  return true;
}

// V22.9.76 카카오 감사 11: 예시를 보낸 문장으로 만든다. 수입 문장이면 ‘별도 기록 추가’로 안내한다.
// V22.9.164 K12: 여러 건 저장 답도 반복 방지를 켠다(armKakaoRepeatGuard). ‘별도 구매 추가’ 는 한 건만 받으므로(‘별도 구매 후보는 … 한 건으로 보내 주세요’)
// 여러 건으로 읽히는 말은 건마다의 글(해석기의 raw_text — 머리 날짜 포함)에서 예시를 고른다(아래 Codex 처음 검토 K12 — 후보로 받는 첫 건). 중복으로 건너뛴 기록의
// 안내(transaction-save.js duplicateNotice)와 같은 꼴이다. 예전 꼴(‘별도 구매 추가 빵 3000원 우유 2000원’)은 보내면 그 한 건 안내로 막혔다. 해석기 읽기는 DB 를 부르지 않는다.
// V22.9.164 Codex 처음 검토 K12: 예시는 ‘별도 구매 추가 …’ 가 실제로 후보로 받는 글(separate-purchase.js prepare — 한 건으로 읽히고 강한 기록 입력: 내용 두 글자 이상)로만
// 든다. 여러 건 말이면 그런 첫 건, 없으면 별도 구매 안내 줄을 빼고(‘빵 3000원 ⏎ 떡 2000원’·‘빵 3000원’ — 예시대로 보내도 ‘한 건으로 보내 주세요’ 로 막혔다), 한 건 말이 60자를
// 넘으면 예전처럼 원래 문장 앞에 붙이라고만 한다. 해석기 읽기만 한다(DB 를 부르지 않는다).
function kakaoRepeatGuardCandidateV229164(text = "") {
  if (!text) return false;
  const parsed = parseMultipleTransactions(text, {});
  return parsed.length === 1 && !parsed.blocked && isStrongKakaoTransactionInput(text, parsed);
}
function kakaoRepeatGuardText(origin = "", utterance = "", { inRoom = false } = {}) {
  const stripped = stripLeadingCommand(utterance);
  const rows = parseMultipleTransactions(stripped, {});
  // V22.9.179 Codex 처음 검토(제품 P2-7): 결과를 볼 목록은 그 말이 저장되는 날(해석기의 날짜 — 여러 날짜면 두 날짜까지, 아래 재검토 P2-2)의 목록이고, 단톡방이면 봇 부르기를 직접 적는다.
  // 예전에는 늘 ‘‘오늘기록’로 …’ 라 ‘어제 택시 5600원’ 을 다시 보내면 어제 기록이 없는 오늘 목록을 권했고, 단톡방에서는 봇 부르기도 없었다.
  const mention = inRoom ? `${KAKAO_GROUP_MENTION_V229134} ` : "";
  // V22.9.179 Codex 재검토(제품 P2-2): 여러 날짜가 섞인 말이면 그 날짜들의 목록을 두 날짜까지 알린다(저장 답의 번호 안내와 같다) — 첫 줄이 중복이고 둘째 줄만 새로
  // 저장됐으면 첫 줄의 날짜만 알려 새 기록이 없는 목록을 권했다. 해석기 읽기만 한다(DB 를 부르지 않는다).
  const listDays = [...new Set((rows.length ? rows : [{}]).map((row) => String(row?.transaction_date || "")))].slice(0, 2);
  const listCommand = listDays.map((day) => `${mention}${kakaoEditDayPrefixV4(day) || "오늘 "}기록 보기`).join("’·‘");
  const texts = rows.length > 1 ? rows.map((row) => normalizeText(String(row?.raw_text || ""))) : [normalizeText(stripped)];
  const fits = texts.filter((text) => text && extractAmount(text)?.amount && kakaoRepeatGuardCandidateV229164(text));
  const example = fits.find((text) => text.length <= 60) || "";
  // V22.9.126 FC-19: 60자를 넘는 문장은 잘린 예시를 보내면 원래 기록을 찾지 못한다. 예시 없이 원래 문장 앞에 붙이라고만 한다(한 건 말일 때만 — 여러 건 말 앞에 붙이면 후보가 되지 않는다).
  const long = !example && rows.length <= 1 && fits.length === 1;
  const income = long ? detectType(fits[0]) === "income" : example && detectType(example) === "income";
  // V22.9.179 Codex 재검토(제품 P3-2): 원래 문장 앞에 붙이라는 안내에도 단톡방이면 봇 부르기를 적는다(중복 답 transaction-save.js 와 같다).
  const separate = long ? (income ? `따로 들어온 돈이라면 원래 문장 앞에 ‘${mention}별도 기록 추가’를 붙여 보내 주세요.` : `서로 다른 구매라면 원래 문장 앞에 ‘${mention}별도 구매 추가’를 붙여 보내 주세요.`)
    : !example ? ""
    : income ? `따로 들어온 돈이라면 ‘${mention}별도 기록 추가 ${example}’라고 보내 후보를 확인해 주세요.`
    : `서로 다른 구매라면 ‘${mention}별도 구매 추가 ${example}’처럼 원래 내용을 보내 후보를 확인해 주세요.`;
  return [
    "방금 같은 내용을 처리했어요 😊",
    // V22.9.179(답 줄이기 설계서 4-2): 해요체로(예전 ‘멈췄습니다’).
    "중복 저장을 막기 위해 같은 요청은 잠시 멈췄어요.",
    `‘${listCommand}’로 저장 결과를 확인해 주세요.`,
    ...(separate ? [separate] : []),
  ].join("\n");
}

// V22.9.44: 처리가 응답 예산(기본 4초)을 넘길 때 카카오에 먼저 보내는 답. 처리는 뒤에서 끝까지 진행된다.
// V22.9.72: 문구를 두 줄로 줄이고 짧은 명령(오늘기록)으로 맞춘다(2026-10-20 디자이너 피드백).
function kakaoSkillDeferredText() {
  return [
    "확인이 조금 늦어지고 있어요 😊",
    "같은 내용을 다시 보내지 말고 잠시 뒤 ‘오늘기록’에서 확인해 주세요.",
  ].join("\n");
}

function kakaoRecordCheckCommands(utterance = "", payload = {}) {
  const separate = parseKakaoSeparatePurchaseCommand(stripLeadingCommand(utterance));
  if (separate?.token) return [`별도 구매 조회 ${separate.token}`];
  const today = formatDate(nowKstDate());
  const dates = [...new Set(parseMultipleTransactions(stripLeadingCommand(utterance), payload).map(row => row.transaction_date))].slice(0, 2);
  // V22.9.72: 버튼 이름이 곧 명령이므로 짧은 형태(오늘기록 · 2026-10-19 기록)로 맞춘다. 두 형태 모두 날짜 목록 명령으로 읽힌다.
  // V22.9.153(Codex 검토 P2): 늦은 답은 받은 때의 날로 해석한다(skill-handler — nlu/date-payment.js withKstNowAtV229153). 답을 만드는 지금이 자정을 넘겨 다른 날이면
  // ‘오늘기록’ 은 사용자가 읽는 날(다음 날)을 가리키므로 날짜로 적는다. 늦은 답이 아니면 두 날이 늘 같다(예전 그대로).
  const sameDay = today === kstReplyTodayV229153();
  return (dates.length ? dates : [today]).map(date => sameDay && date === today ? "오늘기록" : `${date} 기록`);
}

function kakaoRecordCheckReply(text, utterance = "", payload = {}) {
  const commands = kakaoRecordCheckCommands(utterance, payload);
  // V22.9.72: 단톡방도 버튼(textCard)으로 바뀌므로 확인 명령을 같이 보낸다. 긴 면책 문장은 한 줄로 줄인다.
  const body = `${text}\n${commands.map(command => `‘${command}’`).join(" 또는 ")}에서 확인해 주세요. 목록에 없어도 아직 저장 중일 수 있어요.`;
  return kakaoText(body, commands.map(command => [command, command]));
}

// V22.9.72: 응답 예산을 넘긴 요청의 답(2026-10-20 디자이너 피드백 — 짧게, 다음 행동으로). 기록이면 중복 저장을 막는
// 확인 안내와 확인 버튼, 조회·명령이면 같은 명령을 잠시 뒤 다시 보내라는 안내와 그 명령 버튼을 준다. 조회 결과는 뒤에서
// 계산돼도 사용자에게 다시 보낼 길이 없으므로, 버튼 한 번으로 같은 질문을 되풀이할 수 있게 한다.
// V22.9.120 후속 3(재검토 P2): 본 처리에서 저장 직전 안전망보다 앞선 관문이 받는 말이면 늦은 답에서도 안전망 안내를 하지 않고 예전 늦은 답(확인 안내)으로 둔다.
// 그런 말은 뒤 처리가 예산을 바꾸거나 기록을 고치는 등 다른 일을 하므로 ‘저장하지 않았어요’ 안내와 어긋난다.
//   ‘예산’ 이 든 말(예산 직접 설정·조회·예산 안내), 번호·방금 고치기·지우기·되살리기·지출자 바꾸기·되돌리기 명령, 기간 요약,
//   단계 흐름 명령·답(시작·만들기·참여·예산 설정·취소·금액만 보낸 답 — 강한 기록 입력은 본 처리가 명령으로 받지 않으므로 뺀다),
//   열린 수정 세션의 값 답(강한 새 기록은 세션을 끝내고 안전망까지 가므로 뺀다).
// 그 밖의 말은 본 처리도 같은 안전망 안내로 끝난다(번호 없는 고치는 말은 본 처리의 마지막 ‘고치는 말’ 안내와 같은 글이다).
// 단계 흐름의 상태는 DB 에만 있어 늦은 답이 볼 수 없다(흐름 답으로 받을 말을 안전망 안내로 답할 수 있는 드문 경우가 남는다).
function kakaoDeferredGuardSkipV229120(text, payload, rows) {
  const t = normalizeText(text);
  if (/예산/.test(t)) return true;
  if (kakaoRecordChangeCommandV229126(text) || !!parseKakaoSummaryRange(t)) return true;
  // V22.9.126(안전망 독립 검토): ‘취소·그만·중단’ 이 든 글도 강한 기록 입력이면 본 처리는 흐름 명령 관문을 건너뛰고 저장 지점까지 간다.
  // ‘공연 취소표 양도받음 66000 송금함’ 은 본 처리가 되묻고 저장하지 않는데 늦은 답은 ‘저장 확인이 늦어지고 있어요(다시 보내지 말고 확인)’ 였다.
  // 그런 글은 늦은 답도 안전망을 본다. 안전망이 받지 않는 글(‘취소 수수료 2000원’)의 늦은 답은 예전 그대로다.
  if (isKakaoGuidedCommand(t) || isKakaoReservedCreateFlowReply(t) || isKakaoFlowCancelCommand(t)) return !isStrongKakaoTransactionInput(text, rows);
  return hasKakaoEditSessionHint(getKakaoUserKey(payload), payload) && !isStrongKakaoTransactionInput(text, rows);
}

// V22.9.126 FC-1(2차 검토): 본 처리(skill-handler 의 commandText)와 같은 글로 판정한다. 끝에 ‘ㅠ·ㅋ·.’ 이 붙거나 앞에 그림 문자가 붙은
// ‘방금 삭제ㅠ’·‘🗑️ 삭제 01번’ 은 본 처리에서 지우기인데 늦은 답에서는 다시 보내기 단추를 받아, 누르면 다른 기록이 지워졌다.
function kakaoRecordChangeTextV229126(text = "") {
  return kakaoEditInputTextV4(normalizeKakaoButtonLabel(text));
}

// V22.9.126 FC-1: 기록을 바꾸는 명령(고치기·지우기·되살리기·지출자 바꾸기·되돌리기). 늦은 답 뒤에도 처리는 끝까지 가므로,
// 같은 명령을 다시 보내게 하면 다음 번호의 다른 기록까지 바뀐다. 조회(기간 요약)는 넣지 않는다.
function kakaoRecordChangeCommandV229126(text = "") {
  const t = kakaoRecordChangeTextV229126(text);
  return looksLikeKakaoEditCommandV4(t) || !!parseKakaoEditCommandV4(t) || !!parseKakaoDeleteCommandV4(t) || !!parseKakaoRestoreCommandV4(t) ||
    isKakaoTransactionSpenderChangeCommand(t) || isUndoCommand(t);
}

// V22.9.126 FC-1(2차 검토): 메뉴만 여는 ‘수정 01번’ 과 ‘취소’·‘잘못 입력’ 같은 안내 낱말은 번호·‘방금’ 으로 기록을 고르지 않는다(열린 수정 세션이
// 받아도 그 세션의 한 기록뿐이다). 다시 보내도 다른 기록이 바뀌지 않으므로 ‘기록 변경’·‘다른 기록까지 바뀔 수 있어요’ 라고 하지 않는다.
function kakaoRecordNoChangeCommandV229126(text = "") {
  const t = kakaoRecordChangeTextV229126(text);
  const edit = parseKakaoEditCommandV4(t);
  if (edit) return !edit.rest && !edit.multi;
  return isUndoCommand(t) && !looksLikeKakaoEditCommandV4(t) && !parseKakaoDeleteCommandV4(t) && !parseKakaoRestoreCommandV4(t) && !isKakaoTransactionSpenderChangeCommand(t);
}

// V22.9.126 FC-1: 날짜가 앞에 붙은 고치기·지우기(‘2026년 11월 9일 삭제 01번’)는 그날 목록에서 확인하게 한다(kakaoRecordCheckCommands 와 같은 꼴).
// 2차 검토: ‘방금’ 이 가리키는 기록(마지막으로 저장한 기록, 번호 없는 지출자 변경도 같다)은 다른 날일 수 있어 그 기록을 고르는 ‘최근기록’ 으로 보낸다.
function kakaoRecordChangeListCommandV229126(text = "") {
  const t = kakaoRecordChangeTextV229126(text);
  const target = parseKakaoDeleteCommandV4(t) || parseKakaoEditCommandV4(t);
  if (target?.latest || (!target && isKakaoTransactionSpenderChangeCommand(t))) return "최근기록";
  const date = target?.prefix && !target.dateError ? String(target.date || "") : "";
  // V22.9.153 적용 3(Codex 재검토 P2): 기록 저장 확인 단추(kakaoRecordCheckCommands)처럼 답하는 때의 날과도 견준다. 받은 날(늦은 답은 받은 때로 해석)과만 견주어
  // 12-31 에 받은 ‘2026년 12월 31일 삭제 01번’ 의 늦은 답이 1월 1일에 ‘오늘기록’ 을 주었다(누르면 다른 날 목록).
  return date && (date !== formatDate(nowKstDate()) || date !== kstReplyTodayV229153()) ? `${date} 기록` : "오늘기록";
}

// V22.9.178(Codex 재검토 P1-3·P2-10): rangeOn = 기간 정산이 켜져 있는가, ask = 이 요청이 읽은 열린 정산 확인(guided-flow-state.js) — 정산 처리기의 늦은 답이 쓴다.
// V22.9.188: fxOn = 외화 한 줄이 켜져 있는가. 읽히는 외화 말은 저장하지 않으므로 다시 물어보라고 답한다(‘저장 확인이 늦어지고 있어요’ 가 아니다).
function kakaoDeferredReply(utterance = "", payload = {}, { tooLong, rangeOn = true, ask = null, fxOn = false } = {}) {
  // V22.9.168 검토 R1-13: 1,500자를 넘는 말은 본 처리(라우터)와 같은 짧은 안내다 — 해석하지 않는다(예전에는 해석 뒤 ‘저장 확인이 늦어지고 있어요’ 로 답했다).
  if (typeof tooLong === "boolean" ? tooLong : kakaoTooLongV229168(utterance)) return kakaoText(KAKAO_TOO_LONG_TEXT_V229168);
  // V22.9.181 R3: 예산 설정의 전용 단추(budget-buttons-v229181.js). 확인 단추는 처리가 끝까지 가므로 다시 누르지 말고 남은예산에서 보게 한다. 금액 단추는 다시 눌러도 같은 확인 질문이다.
  const budgetButton = parseKakaoBudgetButtonV229181(utterance);
  if (budgetButton?.kind === "confirm") return kakaoText("예산 저장 확인이 조금 늦어지고 있어요 😊\n잠시 뒤 ‘남은예산’에서 확인해 주세요.", [["남은예산", "남은예산"]]);
  if (budgetButton) return kakaoText(`확인이 조금 늦어지고 있어요 😊\n잠시 뒤 ‘${budgetButton.text}’ 버튼을 다시 눌러 주세요.`, [[budgetButton.text, budgetButton.text]]);
  // 단톡방의 맨 ‘30만원’(앞 판의 금액 단추)은 저장하지 않고 묻거나 열린 수정 창·예산 단계가 받는다(Codex 처음 검토 P2-03) — ‘기록 저장 확인이 늦어지고 있어요’ 가 아니라 다시 보내게 한다. 어느 쪽이든
  // 다시 보내도 기록이 생기지 않는다.
  if (kakaoRoomBareAmountAskV229181(utterance, payload)) { const word = stripKakaoBotMention(String(utterance || "").trim()); return kakaoText(`확인이 조금 늦어지고 있어요 😊\n잠시 뒤 ‘${word}’ 버튼을 눌러 다시 물어봐 주세요.`, [[word, word]]); }
  const text = stripLeadingCommand(utterance);
  // V22.9.173: 정산 완료·지출자 한꺼번에 바꾸기 — 누르면 바뀌는 말은 다시 누르지 말라고, 되묻기만 하는 말은 다시 보내라고 알린다(이름의 수를 금액으로 읽기 전에).
  const settleBulkReply = kakaoSettleBulkDeferredReplyV229173(text, { rangeOn, ask });
  if (settleBulkReply) return settleBulkReply;
  const separate = parseKakaoSeparatePurchaseCommand(text);
  // V22.9.181 R1: 저장하지 않을 말(명령에 가까운 말·명령과 기록이 섞인 글 — kakao/command-guard-v229181.js)의 늦은 답도 본 처리와 같은 안내다(‘저장 확인이 늦어지고 있어요’ 가 아니다).
  const commandGuardV229181 = separate ? { kind: "" } : kakaoCommandGuardV229181(utterance);
  if (commandGuardV229181.kind) return kakaoText(kakaoCommandGuardTextV229181(commandGuardV229181.kind), kakaoCommandGuardQuickRepliesV229181(commandGuardV229181.kind));
  const recordRows = separate || (fxOn && readKakaoFxV229188(text)) ? [] : parseMultipleTransactions(text, payload);
  // V22.9.168 검토 R2-12(b)(Codex 재검토): 본 처리의 라우터(skill-handler.js kakaoRouteFactsV229165)와 같은 자리에서 같은 답이다 — 해석기가 지출·수입 구분을 물을 글(구분 되묻기)이면
  // 기록하지 말라는 말·예시라는 말의 안내(kakaoNoRecordGuardV229168 — R1-15)가 먼저다. 예전에는 늦은 답만 ‘환불 아직 15000원 기록하지 마’ 에 ‘잠시 뒤 같은 내용을 다시 보내 주세요’ 였다.
  // 기록으로 읽힌 글은 아래 안전망(같은 판정이 맨 앞)이 같은 답을 한다. 고치는 말·별도 구매 추가는 라우터처럼 이 판정을 건너뛴다.
  if (!separate && !looksLikeKakaoEditCommandV4(kakaoEditInputTextV4(text)) && (recordRows.blocked?.message === "transaction_type_confirmation_required" || (!recordRows.length && parseTransaction(text, payload).message === "transaction_type_confirmation_required"))) {
    const noRecord = kakaoNoRecordGuardV229168(text);
    if (noRecord) return kakaoRecordGuardReplyV229120(noRecord);
  }
  // V22.9.181 R4: 날짜를 읽지 못해 저장하지 않을 글이면 늦은 답도 본 처리(라우터의 invalid_date)와 같은 안내다. 같은 말을 다시 보내라고 하면 같은 답이 되풀이된다.
  if (!separate && !looksLikeKakaoEditCommandV4(kakaoEditInputTextV4(text)) && kakaoInvalidDateV229181(text, recordRows, () => parseTransaction(text, payload), commandGuardV229181.budget)) return kakaoText(kakaoDotQuantityAskTextV229167(text) || kakaoInvalidDateTextV229181(text));
  if (!separate && !looksLikeKakaoEditCommandV4(kakaoEditInputTextV4(text)) && kakaoCutAmountV229181(text, recordRows, { named: true })) return kakaoRecordGuardReplyV229120(kakaoCutAmountGuardV229181(text));
  // V22.9.120 후속(독립 검토 P2): 저장 직전 안전망에 걸릴 말이면 ‘저장 확인이 늦어지고 있어요(다시 보내지 말고 확인)’ 대신 그 되묻는 안내를 바로 답한다.
  // 안전망은 DB 를 읽지 않는 판정이라 늦은 답에서도 저장 지점과 같은 결과다. 앞선 관문이 받는 말은 보지 않는다(kakaoDeferredGuardSkipV229120).
  const guard = !separate && recordRows.length && !kakaoDeferredGuardSkipV229120(text, payload, recordRows) ? kakaoRecordGuardV229120(text, recordRows) : null;
  if (guard) return kakaoRecordGuardReplyV229120(guard);
  // V22.9.188(V22.9.187 시험 방에서 찾음): 금액이 든 고치기·지우기(‘수정 05번 금액 8000’·‘04번 50000원 삭제’)는 기록으로도 읽힌다 — 새 기록의 확인 글이 아니라 아래 기록 변경 확인 글로 답한다.
  const changing = !separate?.token && kakaoRecordChangeCommandV229126(text);
  if (separate?.token || (recordRows.length && !changing)) {
    const commands = kakaoRecordCheckCommands(utterance, payload);
    return kakaoText(`기록 저장 확인이 조금 늦어지고 있어요 😊\n같은 내용을 다시 보내지 말고 잠시 뒤 ${commands.map(command => `‘${command}’`).join(" 또는 ")}에서 확인해 주세요.`, commands.map(command => [command, command]));
  }
  // V22.9.126 FC-1: 기록을 바꾸는 명령에는 그 명령을 다시 보내는 단추·문장을 주지 않는다(길이와 상관없이). 목록에서 결과만 확인하게 한다.
  if (changing) {
    const listCommand = kakaoRecordChangeListCommandV229126(text);
    if (kakaoRecordNoChangeCommandV229126(text)) return kakaoText(`확인이 조금 늦어지고 있어요 😊\n잠시 뒤 ‘${listCommand}’에서 확인해 주세요.`, [[listCommand, listCommand]]);
    return kakaoText(`기록 변경 확인이 조금 늦어지고 있어요 😊\n같은 명령을 다시 보내지 말고 잠시 뒤 ‘${listCommand}’에서 확인해 주세요. 다시 보내면 다른 기록까지 바뀔 수 있어요.`, [[listCommand, listCommand]]);
  }
  const command = String(text || "").replace(/\s+/g, " ").trim();
  // 단톡방 버튼은 이름(14자 이하)을 그대로 보내므로 긴 말은 잘라서 버튼에 넣지 않고 다시 보내 달라고만 한다.
  if (!command || command.length > 14) return kakaoText("확인이 조금 늦어지고 있어요 😊\n잠시 뒤 같은 내용을 다시 보내 주세요.", [["도움말 보기", "도움말 보기"]]);
  return kakaoText(`확인이 조금 늦어지고 있어요 😊\n잠시 뒤 ‘${command}’ 버튼을 눌러 다시 물어봐 주세요.`, [[command, command]]);
}

function buildKakaoSkillTestPayload(utterance = "메뉴") {
  const text = String(utterance || "메뉴").trim() || "메뉴";
  return {
    intent: { id: "test-intent", name: "90_가계부_통합스킬" },
    userRequest: {
      timezone: "Asia/Seoul",
      params: {},
      block: { id: "test-block", name: "90_가계부_통합스킬" },
      utterance: text,
      lang: "kr",
      user: {
        id: "test-bot-user-key",
        type: "botUserKey",
        properties: { botUserKey: "test-bot-user-key" },
      },
    },
    bot: { id: "test-bot", name: "말해가계부" },
    action: { id: "test-action", name: "말해가계부_스킬_v21", params: {}, detailParams: {}, clientExtra: {} },
    contexts: [],
  };
}

function isKakaoQaPayload(payload = {}) {
  const userKey = getKakaoUserKey(payload);
  const botId = String(payload?.bot?.id || "").trim();
  const intentId = String(payload?.intent?.id || "").trim();
  return ["test-bot-user-key", "raw-test-bot-user-key"].includes(userKey)
    || botId === "test-bot" || botId === "raw-test-bot"
    || intentId === "test-intent" || intentId === "raw-test";
}

async function kakaoQaRequestAllowed(request, env) {
  return incompleteFeatureQaEnabled(env) && await verifyAdminSession(request, env);
}

async function normalizeKakaoSkillResponse(response, origin = "") {
  try {
    if (!response || response.status < 200 || response.status >= 300) {
      return kakaoText(kakaoSkillSafeFallbackText(origin));
    }
    const raw = await response.clone().text();
    const data = JSON.parse(raw || "{}");
    const outputs = data?.template?.outputs;
    if (data?.version !== "2.0" || !Array.isArray(outputs) || !outputs.length) {
      return kakaoText(kakaoSkillSafeFallbackText(origin));
    }
    return jsonResponse(data, 200);
  } catch (err) {
    return kakaoText(kakaoSkillSafeFallbackText(origin));
  }
}

// ── V22.9.120 기록 저장 직전 안전망(말뭉치 2026-11-10 FINDINGS ①②③ + 제품 결정 1) ─────────────────────────────
// 해석기(nlu/**)는 그대로 두고, 해석 결과(parsedList)와 보낸 말을 함께 보아 ‘확실하지 않으면 저장하지 않고 되묻는다’.
// 넓게 읽는 규칙은 더하지 않는다: 아래 꼴에 맞으면 저장하지 않고 이유와 바로 되는 예문을 답할 뿐이고, 맞지 않으면 예전과 똑같이 저장한다.
// 상태(세션·대기 표식)를 남기지 않고 DB 를 읽지 않는다. 직접(1:1)·방 두 경로의 저장 직전(skill-handler.js 세 곳)에서 같은 판정을 쓴다.
//   edit     고치는 말(‘13000 아니고 15000이야 고쳐줘’·‘지워줘 잘못넣음’)이 새 기록으로 저장됨
//   question 묻는 말(‘얼마 썼지?’·‘… 알려줘’)이 기록됨
//   date     날짜 말(‘지난주 금욜’·‘25일에’·‘3일 전에’)을 읽지 못해 오늘(또는 틀린 날)로 저장됨 — 메모에 그 말이 남은 오늘 기록만 본다
//   future   달 없이 쓴 ‘N일’ 이 아직 오지 않은 날로 풀림(지난 날로 풀린 것은 그대로 저장)
//   plan     계획·목표(‘… 할 예정’·‘… 모으기’)나 전해 들은 말(‘… 준대’)이 오늘·지난 날 기록으로 저장됨(‘내일 …’ 처럼 앞날로 읽힌 기록은 그대로)
// V22.9.120 후속(과잉 차단 좁히기): 계획·물음·부탁·전해 들은 말 낱말이 꾸미는 말·이유 말로 든 평범한 기록(‘선물하려고 산 꽃 3만원’·‘길 알려줘서 커피 사줌 4500’·
// ‘며칠 고민하다 산 패딩 25만원’·‘5800원 냈어 이게 맞냐?’)은 저장한다. 낱말이 어디 있든 막던 것을 ‘문장 끝 서술어’·‘끝난 기록 서술어 유무’ 로 좁혔다.
const KAKAO_GUARD_ZERO_WIDTH_V229120 = new RegExp(`[${[0x200B, 0x200C, 0x200D, 0x2060, 0xFEFF].map((code) => String.fromCharCode(code)).join("")}]`, "g"); // 폭 0 글자(소스에 보이지 않는 글자를 두지 않는다)
function kakaoGuardNormV229120(text) {
  return String(text || "").replace(KAKAO_GUARD_ZERO_WIDTH_V229120, "")
    .replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\s+/g, " ").trim();
}
// 끝 다듬기: 끝의 공백·문장부호·ㅋㅎㅠㅜ 줄이나 이모지 줄을 떼기를 여섯 번까지 되풀이한다. V22.9.120 후속 2(판정 시간): 정규식 ‘[…]+$’ 로 떼면 끝에 닿지 않는
// 긴 줄(‘ㅋㅋ…ㅋ 커피 4500원’)에서 자리마다 줄 끝까지 다시 훑어 길이의 제곱이 되므로, 뒤에서부터 한 번만 훑는다(떼는 범위는 예전 정규식과 같다).
const KAKAO_GUARD_TRAIL_CHAR_V229120 = /^[\s~!！.。…ㅠㅜㅋㅎㅡ;^)"']$/u;
const KAKAO_GUARD_TRAIL_EMOJI_V229120 = /^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]$/u;
function kakaoGuardTrimTailV229120(text) {
  let t = String(text || "");
  for (let round = 0; round < 6; round += 1) {
    let end = t.length;
    let kind = 0;
    while (end > 0) {
      const low = t.charCodeAt(end - 1);
      const size = low >= 0xDC00 && low <= 0xDFFF && end > 1 && (t.charCodeAt(end - 2) & 0xFC00) === 0xD800 ? 2 : 1; // 짝 맞은 서로게이트는 한 글자
      const ch = t.slice(end - size, end);
      const k = KAKAO_GUARD_TRAIL_CHAR_V229120.test(ch) ? 1 : KAKAO_GUARD_TRAIL_EMOJI_V229120.test(ch) ? 2 : 0;
      if (!k || (kind && k !== kind)) break;
      kind = k;
      end -= size;
    }
    if (!kind) break;
    t = t.slice(0, end);
  }
  return t;
}
// 끝 물음표 떼기(‘.replace(/[?？]+$/, "")’ 를 뒤에서부터 — 같은 까닭).
function kakaoGuardDropQuestionMarksV229120(text) {
  const t = String(text || "");
  let end = t.length;
  while (end > 0 && (t[end - 1] === "?" || t[end - 1] === "？")) end -= 1;
  return t.slice(0, end);
}

// edit: 고치기·지우기를 시키는 말(‘…줘’ 꼴; ‘고쳐줘서’ 같은 이유 말과 ‘바꿔달라 했더니’ 처럼 남에게 한 말을 옮긴 것은 뺀다) / 입력을 잘못했다는 말
// (‘잘못 입력해서 재발급 수수료’ 처럼 이유로 든 것은 뺀다) / 맨 앞 ‘(아) 아니다’ / ‘금액 아니고 금액’(문장이 그 금액에서 끝날 때만, V22.9.120 후속).
// 끝이 ‘수정’·‘삭제’ 인 말만으로는 보지 않는다(‘5000원 회원 수정’ 은 기록, V22.9.93 Q-68 — 고치는 말은 기존 looksLikeKakaoChangeRequest 가 금액 바로 뒤에서 본다).
// V22.9.120 후속 3(재검토 반영): 남을 꾸미거나 이유로 든 꼴은 뺀다 — ‘고쳐주시고·바꿔주시는·고쳐주시며·바꿔주시니’(주시 + 이음·꾸밈 끝),
// ‘바꿔달라는·고쳐주라던’(는·던 = 꾸미는 말·전해 들은 말), ‘바꿔 조금 큰 걸로’(‘조’ 가 다음 낱말의 첫 글자). ‘…줄 수 있어?’·‘…주실 수 있나요’ 처럼 부탁하는 말은
// 조각 끝에서만 본다(KAKAO_EDIT_REQUEST_CAN_V229120 — ‘고쳐줄 수 있는 곳 찾아서 수리비 5만원’ 은 꾸미는 말이라 기록). ‘주실래요’ 는 그대로 부탁이다.
const KAKAO_EDIT_REQUEST_V229120 = /(?:고쳐|수정\s*해|바꿔|변경\s*해|정정\s*해|지워|삭제\s*해|취소\s*해)\s*(?:줘|주세요|줄래|주라|줘요|주실(?=래)|달라|놔|놓아|주시(?![고며니])|줭|죠|조(?![가-힣]))(?![서도는던]|\s*(?:고\s*)?(?:했|하니|하자|하길래|하던|하더|해서|하셔서|하시길래))/;
const KAKAO_EDIT_REQUEST_CAN_V229120 = /(?:고쳐|수정\s*해|바꿔|변경\s*해|정정\s*해|지워|삭제\s*해|취소\s*해)\s*(?:줄|주실)\s*수\s*(?:있|없)[가-힣]*$/;
const KAKAO_EDIT_WRONG_V229120 = /잘못\s*(?:씀|썼|썻|적었|적음|적은|입력(?!\s*(?:해서|하여|하고|돼서|되어|된\s))|넣었|넣음|쳤|침|기록|저장|올렸)/;
const KAKAO_EDIT_NO_LEAD_V229120 = /^(?:아|앗|어|헐|아차|아이고)?\s*아니다(?=[\s,.!~]|$)/;
const KAKAO_GUARD_AMOUNT_V229120 = String.raw`(?:\d[\d,]*(?:\.\d+)?\s*(?:원|[만천])?|[일이삼사오육칠팔구십백천만억]+[십백천만억]\s*원?)`;
// ‘금액 아니고 금액’ 뒤가 문장 끝(‘…3500이야’·‘…25800이었나 ㅠ’·‘…7500원’)이면 고치는 말이고, 서술어가 이어지면(‘…5500원 나왔어 택시’) 기록이다.
// 다만 해석기가 그 말을 두 건 이상으로 읽었으면(‘택시 7000원 아니고 7500원 나옴’ → 7000원·7500원 두 건) 어느 쪽이든 틀린 저장이라 막는다.
const KAKAO_EDIT_AMOUNT_NOT_ANY_V229120 = new RegExp(String.raw`(?:^|\s)${KAKAO_GUARD_AMOUNT_V229120}\s*(?:이|가)?\s*아니(?:고|라|구|야|요|에요|예요)?[,\s]+${KAKAO_GUARD_AMOUNT_V229120}`);
const KAKAO_EDIT_AMOUNT_NOT_WORD_V229120 = new RegExp(String.raw`${KAKAO_EDIT_AMOUNT_NOT_ANY_V229120.source}\s*(?:이야|야|이에요|예요|에요|이요|요|임|이었어|였어|이었음|였음|이었다|였다|이었나|였나|이었네|였네|이었지|였지|이다|다)(?![가-힣])`);
// 문장이 뒤 금액에서 끝나는 꼴(‘…7500원’·‘…3500 ㅠ?’): V22.9.120 후속 2(판정 시간) — 예전 끝 꼴 ‘[ㅠㅜㅋㅎ~!.?？;…,\s]*$’ 는 뒤 금액의 ‘[\d,]*’ 와 쉼표가 겹쳐
// ‘1,,,,…ㅋ x’ 에서 길이의 제곱이 됐다. 그 끝 글자 줄을 먼저 떼고 ‘…금액$’ 으로 본다(뗀 줄에 걸치는 것은 금액 안의 쉼표·빈칸뿐이라 결과는 같다).
const KAKAO_EDIT_AMOUNT_NOT_END_V229120 = new RegExp(String.raw`${KAKAO_EDIT_AMOUNT_NOT_ANY_V229120.source}$`);
const KAKAO_EDIT_AMOUNT_NOT_TAIL_CHAR_V229120 = /[ㅠㅜㅋㅎ~!.?？;…,\s]/;
function kakaoGuardAmountNotV229120(text) {
  let end = text.length;
  while (end > 0 && KAKAO_EDIT_AMOUNT_NOT_TAIL_CHAR_V229120.test(text[end - 1])) end -= 1;
  return KAKAO_EDIT_AMOUNT_NOT_WORD_V229120.test(text) || KAKAO_EDIT_AMOUNT_NOT_END_V229120.test(text.slice(0, end));
}
function kakaoGuardEditLikeV229120(text, rows = []) {
  const t = kakaoGuardNormV229120(text);
  // 조각 끝의 ‘…줄 수 있어’ 는 끝 40자 안에 다 든다(긴 한 낱말에서 자리마다 끝까지 훑지 않도록 끝만 본다 — 판정 시간).
  const askCan = () => String(text || "").replace(/\r/g, "").split(KAKAO_GUARD_PIECE_SPLIT_V229120).some((part) =>
    KAKAO_EDIT_REQUEST_CAN_V229120.test(kakaoGuardNormV229120(kakaoGuardTrimTailV229120(kakaoGuardDropQuestionMarksV229120(kakaoGuardTrimTailV229120(part.trim())))).slice(-40)));
  return KAKAO_EDIT_REQUEST_V229120.test(t) || askCan() || KAKAO_EDIT_WRONG_V229120.test(t) || KAKAO_EDIT_NO_LEAD_V229120.test(t) ||
    kakaoGuardAmountNotV229120(kakaoGuardTrimTailV229120(t)) ||
    (rows.length > 1 && KAKAO_EDIT_AMOUNT_NOT_ANY_V229120.test(t)); // 두 건 이상으로 읽힌 ‘금액 아니고 금액’ — 조정자 결정으로 유지(V22.9.120 후속 2)
}

// date: 오늘로 저장될 기록의 메모에 남은 날짜 말. ‘오늘’ 이 든 말은 오늘이 맞을 수 있어 보지 않는다. 숫자 분수(1/2)·‘이번주’ 만·‘주말’ 은 보지 않는다.
// ‘다음주’ 는 요일·주말·‘에’·‘말’ 이 붙을 때만 날짜로 본다 — ‘다음주 시험 대비 문제집’·‘다음주 캠핑 때 쓸 버너 … 샀어’ 는 뒤 낱말을 꾸미는 말이라 오늘 기록이다(V22.9.120 후속).
// ‘지난주’ 는 홀로 써도 날짜로 본다(‘지난주 금욜 꽃 2만8천’).
const KAKAO_DATE_IN_MEMO_V229120 = [
  /(?:^|[^\d])\d{1,2}\s*일\s*(?:에|날|엔|쯤|께|경)(?![가-힣])/,
  /(?:^|[^\d])\d{1,2}\s*일(?:에|날|쯤|께)/,
  /(?:^|[^가-힣])[월화수목금토일]욜/,
  /(?:지지난|저저번|지난|저번)\s*주(?:\s*(?:[월화수목금토일](?:요일|욜)?|주말)|에|말)?(?:에는|에도|에|엔)?(?![가-힣])|(?:다다음|다음|담)\s*주(?:\s*(?:[월화수목금토일](?:요일|욜)?|주말)|에|말)(?![가-힣])|이번\s*주\s*(?:[월화수목금토일](?:요일|욜)?|주말)(?![가-힣])/,
  /(?:어제|그제|그저께|엊그제|그끄제|그끄저께|어젯밤|엊저녁)(?!도|부터|처럼|보다|만큼)/, // ‘택시 8000 어제도 탔는데 또 탐’ 은 오늘 기록(V22.9.93 Q-112)
  /^(?:며칠|몇\s?일|얼마)\s?전(?:에)?\s(?!(?:빌린|산|시킨|주문한|예약한|맡긴|먹은|쓴|받은|본|탄|낸|미룬|밀린)\s)/, // V22.9.185 N47: ‘며칠 전 치킨 21000’ — 말없이 오늘이 됐다
  /^낼\s/,
  /(?:지지난|저저번|지난|저번)\s*달\s*(?:초|초순|중순|말|하순|쯤|에)/,
  /(?:^|\s)(?:이|삼)?십(?:[일이삼사오육칠팔구])?일(?=\s|에|날|$)/,
  /(?:(?:지지난|저저번|지난|저번|이번|다음)\s?달|이달|담달|\d{1,2}\s?월)의\s?(?:\d{1,2}\s?일|말일)/, // V22.9.181: ‘커피 5100원, 지난달의 25일’
  /^(?:내일|낼|모레|글피|\d{1,2}\s?일)(?:은|는)\s/, // V22.9.185 N38: ‘20일은 커피 4500’ — 오늘로 저장되고 메모가 ‘20일은 커피’ 였다
];
const KAKAO_DATE_BEFORE_V229120 = /(?:(?:^|[\s,])(?:\d{1,2}|한|두|세|네|일|이|삼|사)\s*(?:일|주일|주|달|개월)|하루|이틀|사흘|나흘|닷새|엿새|이레|열흘|보름|며칠|일주일)\s*전에/;
// ‘오늘’ 이 날짜 말로 쓰였을 때만 본다(V22.9.120 후속 3): 홀로 쓰거나 조사 하나(오늘은·오늘도·오늘까지·오늘꺼, ‘오늘의 ’ 다음 빈칸)가 붙은 꼴.
// ‘오늘의집’·‘오늘날’·‘오늘자’ 처럼 다른 글자와 붙은 이름은 오늘 말이 아니다(‘지난주 토욜 오늘의집 의자 59000’ 은 날짜 말 안내).
const KAKAO_GUARD_SAYS_TODAY_V229120 = /오늘(?:은|는|도|만|이|에|까지|부터|거|꺼|것)?(?![가-힣])|오늘의\s/;
// V22.9.165 Codex 재검토 R2-K6: 해석기가 한 줄 글에서 버린 조각(nlu/transaction-parser.js droppedV229165 — ‘어제는 운동하고 물 1500’ 의 ‘어제는 운동’, ‘어제는 커피랑 빵
// 4500, 커피’ 의 ‘어제는 커피’·‘커피’)도 메모처럼 본다 — 오늘로 저장될 기록이 있으면 버린 조각의 날짜 말을 묻고, 버린 조각의 ‘N일 전에’ 는 그 말이 어느 기록의 원문에도
// 옮겨지지 않았을 때 묻는다(‘3일 전에 운동하고 물 1500’ 은 머리 날짜 ‘3일’ 만 옮겨져 12월 3일로 저장됐다). 예전(V22.9.164 도)에는 버린 조각을 보지 못해 그대로 저장됐다.
// 날짜 말 둘(kakaoGuardTwoDatesV229153)에는 넣지 않는다 — 버린 조각과 기록이 각기 날짜 말을 가진 글(‘어제 회식하고 오늘 해장국 9000’)은 기록의 날짜 말이 그 기록의 날이다.
// V22.9.181 R4: 지나간 달 말만 있고 날이 없는 먹고 마시는 돈·택시(‘지난달 커피 4500원’ — 예전에는 오늘 기록)는 그 달의 어느 날인지 알 수 없어 묻는다. 다달이 내는 돈·밀린 돈(‘지난달 관리비’·
// ‘지난달 술값’·‘지난달 회식 정산’·‘지난달 교통카드’)은 오늘 낸 것이라 예전처럼 저장한다(V22.9.141 결정). 분류는 해석기가 정한 이름으로 본다.
// 낱말은 셋까지, 숫자가 든 가게 이름(‘지난달 GS25’)도 본다. 밀린 돈 말은 낱말마다 본다 — ‘샌드위치’·‘갈비’·‘부산’ 의 끝 글자는 그 말이 아니다.
const KAKAO_MONTH_ONLY_V229181 = /^((?:지지난|저저번|지난|저번)\s?달)((?:\s[가-힣A-Za-z0-9]+){1,3})$/;
const KAKAO_MONTH_ONLY_CATEGORIES_V229181 = new Set(["식비", "외식", "배달", "카페/간식", "장보기", "편의점", "택시"]);
const KAKAO_MONTH_ONLY_LATE_V229181 = /(?:(?<!갈)비|값|요금|대금|이자|외상|미납|밀린|몫|먹은|마신|시킨|정산|송금|이체|입금|환불|반품|취소|수선|교환|갚음|갚은|갚기|갚아|빌린|빌렸던|(?:^|\s)(?:산|쓴|낸)|(?:^|\s|[달월주일])(?:분|치))(?=\s|$)/;
function kakaoMonthOnlyV229181(row, memo) {
  const m = row.type === "expense" && KAKAO_MONTH_ONLY_CATEGORIES_V229181.has(String(row.category || "").trim()) ? KAKAO_MONTH_ONLY_V229181.exec(memo) : null;
  // 메모에서 빠진 말(‘지난달 회식 정산’ 의 ‘정산’)도 보도록 원문으로도 본다.
  return m && !KAKAO_MONTH_ONLY_LATE_V229181.test(m[2]) && !KAKAO_MONTH_ONLY_LATE_V229181.test(kakaoGuardNormV229120(row.raw_text)) ? m[1] : "";
}
// 달 말이 쉼표·이음말로 떨어진 글(‘지난달 GS25, 커피 4500원’·‘지난달, 커피 4500원’)도 같다 — 같은 줄에서 금액 조각 앞에 선, 금액 없는 달 말 조각(뒤 낱말 하나까지)을 그 뒤 기록과 함께 본다.
// 문장으로 끝난 조각(‘지난달 많이 썼네, 커피 4500원’)·밀린 돈 말·‘오늘’ 이 든 기록은 아니고, 다른 줄의 달 말은 잇지 않는다.
const KAKAO_MONTH_AHEAD_V229181 = /^((?:지지난|저저번|지난|저번)\s?달)((?:\s[가-힣A-Za-z0-9]+)?)$/;
const KAKAO_MONTH_AHEAD_SAID_V229181 = /(?:네|다|요|어|음|함|군|까|데|니|고|면|만|죠|듯|지)$/;
const KAKAO_MONTH_AHEAD_CUT_V229181 = /(?<!\d)[,，]|[,，](?!\d)|[;；·]|(?<=\s)\/|\/(?=\s)|(?<=^|\s)(?:그리고|또|추가로|다음으로)\s|(?<=[가-힣]{2})(?:랑|하고)\s/;
function kakaoMonthAheadV229181(text, rows, today) {
  if (!/(?:지난|저번)\s{0,2}달/.test(text)) return "";
  const due = rows.filter((row) => row.type === "expense" && String(row.transaction_date || "") === today && KAKAO_MONTH_ONLY_CATEGORIES_V229181.has(String(row.category || "").trim()));
  if (!due.length) return "";
  for (const line of String(text || "").split(/\r?\n/)) {
    let month = "";
    for (const part of line.split(KAKAO_MONTH_AHEAD_CUT_V229181)) {
      const piece = kakaoGuardNormV229120(part), spans = findAmountTokenSpans(piece);
      if (!spans.length) {
        const m = KAKAO_MONTH_AHEAD_V229181.exec(piece);
        if (m && !KAKAO_MONTH_ONLY_LATE_V229181.test(m[2]) && !(m[2] && KAKAO_MONTH_AHEAD_SAID_V229181.test(m[2]))) month = m[1];
      } else if (month && !KAKAO_GUARD_SAYS_TODAY_V229120.test(piece) && !KAKAO_MONTH_ONLY_LATE_V229181.test(piece) && due.some((row) => spans.some((span) => span.amount === Number(row.amount)))) return month;
    }
  }
  return "";
}
// 읽기 전에 바꾼 말(‘어저께’ → 어제, ‘간밤·지난밤’ → 어젯밤 — client/shared-input-nlu.js foldInputWidth)은 받은 말로 보여 준다.
const kakaoGuardDateSaidV229185 = (word, text) => (/^어[제젯]/.test(word) ? (String(text || "").normalize("NFC").match(/어저께|간밤|지난\s?밤/) || [word])[0] : word);
function kakaoGuardDateLeftV229120(text, rows, today) {
  const t = kakaoGuardNormV229120(text);
  const saysToday = KAKAO_GUARD_SAYS_TODAY_V229120.test(t);
  const dropped = Array.isArray(rows?.droppedV229165) ? rows.droppedV229165.map((piece) => kakaoGuardNormV229120(piece)) : [];
  // ‘3일 전에’·‘사흘 전에’ 는 해석기가 읽으면 메모에서 빠진다(‘3일 전에 와인 6만원’ → 11-07 ‘와인’, 그대로 저장). 메모에 ‘전에’ 가 남았을 때만 못 읽은 것이다.
  const before = t.match(KAKAO_DATE_BEFORE_V229120);
  const droppedBefore = dropped.some((piece) => KAKAO_DATE_BEFORE_V229120.test(piece)) && !rows.some((row) => /전에/.test(kakaoGuardNormV229120(row.raw_text)));
  if (before && (rows.some((row) => /전에/.test(kakaoGuardNormV229120(row.memo))) || droppedBefore) &&
      !(saysToday && rows.every((row) => String(row.transaction_date || "") === today))) return before[0].replace(/^[\s,]+/, "");
  // V22.9.181: ‘오늘’ 은 그 말이 든 기록의 날이다 — ‘지난달 택시 8000원⏎오늘 커피 4500원’ 의 앞 줄은 지난달의 어느 날인지 모르는 기록이다(다른 날짜 말의 판정은 예전 그대로 글 전체로 본다).
  if (saysToday) return rows.map((row) => String(row.transaction_date || "") === today && !KAKAO_GUARD_SAYS_TODAY_V229120.test(kakaoGuardNormV229120(row.raw_text)) ? kakaoMonthOnlyV229181(row, kakaoGuardNormV229120(row.memo)) : "").find(Boolean) || kakaoMonthAheadV229181(text, rows, today);
  for (const row of rows) {
    if (String(row.transaction_date || "") !== today) continue;
    for (const memo of [kakaoGuardNormV229120(row.memo), ...dropped]) {
      for (const re of KAKAO_DATE_IN_MEMO_V229120) {
        const m = memo.match(re);
        if (m) return kakaoGuardDateSaidV229185(m[0].replace(/^[^0-9가-힣]+/, "").trim(), text);
      }
    }
    const month = kakaoMonthOnlyV229181(row, kakaoGuardNormV229120(row.memo));
    if (month) return month;
  }
  return kakaoMonthAheadV229181(text, rows, today);
}
// future(제품 결정 1): 달 없이 쓴 ‘N일’ 이 오늘보다 뒤 날짜로 풀린 기록. ‘다음달 5일’·‘12월 5일’ 처럼 달을 쓴 말은 보지 않는다.
const KAKAO_BARE_DAY_V229120 = /(?:^|[^\d월\/.\-])(\d{1,2})\s*일(?!\s*(?:전|후|간|동안|치|분|째|마다|장|권))/g;
const KAKAO_BARE_DAY_MONTH_HEAD_V229120 = /(?:다음|담|다다음|이번|지난|저번)\s*달\s*$|월\s*$/;
// V22.9.120 후속 3(재검토 반영): ‘내일·모레·글피’ 를 함께 쓴 말에서 그 날로 풀린 기록은 보지 않는다(‘내일 11일 관리비 15만원’ → 11월 11일, 앞날로 미리 적는 말).
// ‘내달 25일’ 은 해석기가 이번 달 25일로 읽으므로 그대로 안내한다(달을 붙여 다시 보내면 된다).
const KAKAO_GUARD_NEAR_DAYS_V229120 = [["내일", 1], ["모레", 2], ["글피", 3]];
function kakaoGuardDateAfterV229120(today, days) {
  const [y, m, d] = String(today).split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d + days));
  return Number.isNaN(at.getTime()) ? "" : at.toISOString().slice(0, 10);
}
function kakaoGuardFutureBareDayV229120(text, rows, today) {
  const t = kakaoGuardNormV229120(text).replace(/요번(?=\s?달)/g, "이번"); // V22.9.185 N19: ‘요번달 25일’ 도 달을 적은 말이다
  const near = new Set(KAKAO_GUARD_NEAR_DAYS_V229120.filter(([word]) => t.includes(word)).map(([, days]) => kakaoGuardDateAfterV229120(today, days)));
  // V22.9.120 후속 2(판정 시간): 달 없이 쓴 ‘N일’ 은 글을 한 번만 훑어 모은다(예전에는 앞날 기록마다 다시 훑고 맞는 자리마다 앞 글 전체를 잘라 봤다).
  // 앞말이 ‘다음 달’·‘…월’ 인지는 바로 앞 16자만 보면 된다(정리된 글은 빈칸이 한 칸이라 가장 긴 앞말 ‘다다음 달 ’ 도 6자다).
  let days = null;
  for (const row of rows) {
    const date = String(row.transaction_date || "");
    if (!(date > today) || near.has(date)) continue;
    if (!days) {
      days = new Set();
      for (const m of t.matchAll(KAKAO_BARE_DAY_V229120)) {
        const at = m.index + m[0].indexOf(m[1]);
        if (!KAKAO_BARE_DAY_MONTH_HEAD_V229120.test(t.slice(Math.max(0, at - 16), at))) days.add(Number(m[1]));
      }
    }
    const day = Number(date.slice(8, 10));
    if (days.has(day)) return { day, month: Number(date.slice(5, 7)), year: Number(date.slice(0, 4)) };
  }
  return null;
}

// question·plan: 문장 조각(? ! . … 줄바꿈, ㅋㅋ·ㅠㅠ 뒤)마다 본다. ‘4500?’ 처럼 금액 뒤 물음표는 금액이 확실치 않은 기록이라 막지 않는다.
// 계획·전해 들은 말은 모든 기록이 오늘·지난 날이고(‘내일 보험료 18만원 들어온대요’ 는 앞날 기록이라 그대로) 끝난 기록 서술어가 하나도 없을 때만 본다(V22.9.120 후속).
// ‘ㅋㅋ·ㅠㅠ 뒤’ 는 앞 두 글자만 본다(V22.9.120 후속 2: ‘{2,}’ 뒤보기는 긴 ㅋ 줄에서 자리마다 줄 처음까지 되짚어 길이의 제곱이었다 — 나뉘는 자리는 같다).
const KAKAO_GUARD_PIECE_SPLIT_V229120 = /(?<=[?？!！.。…\n])|(?<=[ㅋㅎㅠㅜ]{2})\s+/;
const KAKAO_GUARD_HAS_MONEY_V229120 = /\d|[십백천만억]\s*원|[천만억](?=\s|$|[^가-힣])/;
const KAKAO_GUARD_UNCERTAIN_Q_V229120 = /(?:\d|[십백천만억원])\s*(?:원)?\s*(?:쯤|정도|가량|내외|안팎)?$|(?:듯|정도|쯤|가량)$/;

// 끝난 기록 서술어(V22.9.120 후속): 지난 일을 적는 말(샀어·냈다·시켰는데·했음 — 받침 ㅆ 뒤가 평서·이음 끝), 명사형 끝(…함·삼·냄·씀·줌·먹음·나감·보냄),
// 금액 바로 옆의 거래 낱말(‘38000원 결제’·‘결제 완료 90000원’·‘등록 15만원’). 바로 뒤에 물음표가 붙은 것(‘샀어?’)·물음 꼴(‘썼나’·‘했니’)·
// 지출이 아닌 말(있었·넘었·남았·기록했·…이었)·앞에 ‘안·못’ 이 붙은 것은 뺀다.
const KAKAO_GUARD_DONE_TAIL_V229120 = /^(?:다|어|어요|음|습니다|슴|슴다|네|네요|는데|는대|는디|는데요|더니|더라|더라고|더라구|고|지만|으니|으니까|길래|당|엉|어용|따|지|죠|다가|구|군)?$/;
const KAKAO_GUARD_DONE_NOT_V229120 = /있었|없었|넘었|남았|모자랐|기록[했됐돼]|저장[했됐돼]|입력[했됐]|적었|몰랐|잊었|까먹었|싶었|이었/;
const KAKAO_GUARD_DONE_NOUN_FORM_V229120 = /(?:함|삼|냄|씀|줌|쏨|뗌|뺌|넣음|드림|받음|먹음|마심|시킴|지름|질름|긁음|빠짐|뜯김|날림|채움|끊음|바꿈|맡김)$/;
const KAKAO_GUARD_DONE_NOUN_NOT_V229120 = /(?:포함|홍삼|인삼|수삼|[안못](?:함|냄|씀|줌|옴|감|봄|탐))$/;
// 한 음절 명사형 ‘감·옴·봄·탐’(V22.9.120 후속 3): 앞 글자가 받침 없는 글자일 때만 끝난 서술어로 본다(나감·사옴·다녀옴·해봄·갈아탐).
// 받침 있는 글자 뒤는 이름이다(장난감·곶감·물감·옷감·식탐·올봄 — ‘조카 장난감 5만원 살 예정’ 은 계획). 홀로 쓴 ‘감·옴·봄·탐’ 은 바로 앞 낱말이 금액일 때만 본다(‘택시 15000 탐’).
// 홀로 쓴 ‘줌’ 도 같다(‘5000원 줌’ 은 끝난 일, ‘줌 구독료 2만원 결제 예정’ 의 줌은 화상 회의 이름). 붙여 쓴 ‘사줌·빌려줌’ 은 그대로 끝난 일.
const KAKAO_GUARD_GO_FORM_V229120 = /([가-힣])(?:탐|봄|옴|감)$/;
const KAKAO_GUARD_GO_ALONE_V229120 = /^(?:탐|봄|옴|감|줌)$/;
const KAKAO_GUARD_DEAL_WORD_V229120 = /^(?:결제|이체|입금|송금|등록|구매|구입|주문|납입|납부|충전|계산|완료)(?:완료|됨|됐|완)?$/;
// 거래 낱말 바로 뒤가 앞으로의 말이면 끝난 일이 아니다(V22.9.120 후속 3: ‘카드값 50만원 결제 예정’·‘이체 할 거야’·‘입금 될 듯’).
const KAKAO_GUARD_DEAL_PLAN_NEXT_V229120 = /^(?:예정|계획|하려|할(?:$|거|꺼|게|까|래|려|예정|듯|지)|될(?:$|거|꺼|듯|예정))/;
const KAKAO_GUARD_MONEY_WORD_V229120 = /^(?:\d[\d,.]*(?:[만천백](?:\d[\d,.]*[천백]?)?)?원?|[일이삼사오육칠팔구십백천만억]+원)$/;
const KAKAO_GUARD_WORD_CHAR_V229120 = /[가-힣A-Za-z0-9]/;
function kakaoGuardWordsV229120(text) {
  const out = [];
  for (const m of String(text || "").matchAll(/\S+/g)) {
    const word = m[0];
    // 앞뒤 기호를 뗀 알맹이와 뒤 기호(V22.9.120 후속 2: ‘[^…]+$’ 정규식은 낱말 가운데 긴 기호 줄에서 길이의 제곱이라 앞뒤에서 한 번씩 훑는다 — 결과는 같다).
    let head = 0;
    while (head < word.length && !KAKAO_GUARD_WORD_CHAR_V229120.test(word[head])) head += 1;
    let tail = word.length;
    while (tail > head && !KAKAO_GUARD_WORD_CHAR_V229120.test(word[tail - 1])) tail -= 1;
    const core = word.slice(head, tail);
    out.push({ core, start: m.index, end: m.index + word.length, asked: /[?？]/.test(core ? word.slice(tail) : word) });
  }
  return out;
}
function kakaoGuardDoneAtV229120(words, i) {
  const { core, asked } = words[i];
  if (!core || asked || (i > 0 && /^[안못]$/.test(words[i - 1].core))) return false;
  const money = (j) => j >= 0 && j < words.length && KAKAO_GUARD_MONEY_WORD_V229120.test(words[j].core);
  if (KAKAO_GUARD_DEAL_WORD_V229120.test(core)) {
    if (KAKAO_GUARD_DEAL_PLAN_NEXT_V229120.test(words[i + 1]?.core || "")) return false;
    return money(i - 1) || money(i + 1) || (words[i + 1]?.core === "완료" && money(i + 2));
  }
  if (KAKAO_GUARD_GO_ALONE_V229120.test(core)) return money(i - 1);
  const go = core.match(KAKAO_GUARD_GO_FORM_V229120);
  const goCode = go ? go[1].charCodeAt(0) - 0xAC00 : -1;
  if ((KAKAO_GUARD_DONE_NOUN_FORM_V229120.test(core) || (goCode >= 0 && goCode < 11172 && goCode % 28 === 0)) && !KAKAO_GUARD_DONE_NOUN_NOT_V229120.test(core)) return true;
  if (KAKAO_GUARD_DONE_NOT_V229120.test(core)) return false;
  for (let k = Math.max(0, core.length - 4); k < core.length; k += 1) { // 받침 ㅆ 뒤 끝(DONE_TAIL)은 세 글자 이하라 마지막 네 글자만 본다
    const code = core.charCodeAt(k) - 0xAC00;
    if (code < 0 || code >= 11172 || code % 28 !== 20 || "있겠였".includes(core[k])) continue; // 받침 ㅆ = 지난 일
    if (KAKAO_GUARD_DONE_TAIL_V229120.test(core.slice(k + 1))) return true;
  }
  return false;
}
function kakaoGuardHasDoneV229120(text) {
  const words = kakaoGuardWordsV229120(kakaoGuardNormV229120(text));
  return words.some((_, i) => kakaoGuardDoneAtV229120(words, i));
}
// 혼잣말 물음(V22.9.120 후속) — 가르는 규칙: 금액 뒤에 끝난 기록 서술어가 먼저 오고 그 뒤에 물음이 따로 붙으면 기록(‘5800원 냈어 이게 맞냐?’·‘23000원 시켰는데 왜 벌써 배고프지?’),
// 물음 꼴이 금액을 거느린 서술어에 바로 붙으면 묻는 말(‘커피 4500 썼나?’·‘15000원 기록돼 있나?’·‘12000 이렇게만 치면 되나요??’). 물음 쪽에 기록·내역을 묻는 낱말이 있으면 묻는 말로 둔다.
const KAKAO_GUARD_META_Q_V229120 = /기록|저장|입력|찍혀|찍혔|중복|두\s*번|확인|가계부|적혔|적혀|얼마|내역|합계|요약/;
// 금액 자리(KAKAO_GUARD_AMOUNT_V229120 을 앞에서부터 겹치지 않게 찾은 것 — matchAll 과 같다) 가운데 마지막 것이 끝나는 자리, 없으면 -1.
// V22.9.120 후속 2(판정 시간): 정규식으로 찾으면 ‘일이삼…’ 처럼 [십백천만억] 이 없는 한글 숫자 줄에서 자리마다 줄 끝까지 다시 훑어 길이의 제곱이라 한 번 훑어 구한다.
const KAKAO_GUARD_HAN_NUM_V229120 = "일이삼사오육칠팔구십백천만억";
const KAKAO_GUARD_HAN_UNIT_V229120 = "십백천만억";
function kakaoGuardMoneyEndV229120(text) {
  const t = String(text || "");
  const digit = (i) => i < t.length && t.charCodeAt(i) >= 48 && t.charCodeAt(i) <= 57;
  const space = (i) => i < t.length && /\s/.test(t[i]);
  let last = -1;
  let i = 0;
  while (i < t.length) {
    if (digit(i)) { // \d[\d,]*(?:\.\d+)?\s*(?:원|[만천])?
      let e = i + 1;
      while (digit(e) || t[e] === ",") e += 1;
      if (t[e] === "." && digit(e + 1)) { e += 2; while (digit(e)) e += 1; }
      while (space(e)) e += 1;
      if (e < t.length && "원만천".includes(t[e])) e += 1;
      last = e;
      i = e;
    } else if (KAKAO_GUARD_HAN_NUM_V229120.includes(t[i])) { // [일…억]+[십백천만억]\s*원? — 한글 숫자 줄 안 마지막 단위 글자까지
      let r = i;
      let unit = -1;
      while (r < t.length && KAKAO_GUARD_HAN_NUM_V229120.includes(t[r])) { if (KAKAO_GUARD_HAN_UNIT_V229120.includes(t[r])) unit = r; r += 1; }
      if (unit > i) {
        let e = unit + 1;
        while (space(e)) e += 1;
        if (t[e] === "원") e += 1;
        last = e;
        i = e;
      } else i = r;
    } else i += 1;
  }
  return last;
}
function kakaoGuardSoliloquyV229120(piece) {
  const text = kakaoGuardNormV229120(piece);
  const moneyEnd = kakaoGuardMoneyEndV229120(text);
  if (moneyEnd < 0) return false;
  const words = kakaoGuardWordsV229120(text);
  for (let i = 0; i < words.length - 1; i += 1) { // 마지막 낱말은 물음이 붙는 자리라 보지 않는다
    if (words[i].start < moneyEnd || !kakaoGuardDoneAtV229120(words, i)) continue;
    return !KAKAO_GUARD_META_Q_V229120.test(text.slice(words[i].end));
  }
  return false;
}
// 물음 꼴은 조각 끝에서만 본다(‘뭐가 들어왔나 했더니 … 환급금’·‘며칠 고민하다 산 패딩’·‘고칠까 하다가 새로 산 이어폰’ 은 기록). ‘…는지’ 도 끝일 때만,
// ‘얼마나’ 는 ‘얼마나 썼지’ 처럼 끝일 때만 본다(‘얼마나 썼는지 몰라 커피 4500’ 은 기록, V22.9.80 T-39). ‘몇 년 만에’·‘몇 번을 참다가’ 의 ‘몇’ 은 보지 않는다.
// V22.9.120 후속 2(판정 시간): 한 정규식으로 보던 것을 갈래별로 나눈다. ‘…\S*$’(끝 낱말까지 이어 보는 ‘얼마나 썼…’·‘언제였…’·‘뭐 있었…’)와
// ‘몇 번 …[어야…]$’ 는 같은 말이 되풀이되면 자리마다 끝까지 다시 훑어 길이의 제곱이었다. 앞의 것은 마지막 빈칸 앞 8자부터만 보고(그 앞에서 시작하는 것은
// 끝 낱말에 닿지 못한다), ‘몇 번’ 은 끝 글자와 ‘몇 번’ 자리를 따로 본다. 판정하는 글(bare)에는 물음표가 없다(조각은 물음표 바로 뒤에서 나뉘고 끝 물음표는 떼었다).
const KAKAO_GUARD_Q_END_V229120 = /(?:(?:썼|샀|했|됐|됬|있|넘었|찍혔|찍혀|들어왔|나갔|맞|넣었|긁었|기록됐|기록돼|저장됐|저장돼|빠졌|나왔|냈|받았)(?:나|니|냐|나요|을까|는지)|얼마(?:야|임|예요|에요|였(?:어|지|나|더라|죠)?|지|씀|썼(?:어|지|나|냐)?)|넘었(?:어|나|냐|니)|(?:^|\s)맞(?:지|나|아|냐|죠|나요|아요)|있나|아니지|되나요?|돼요|알아들어|걸릴까요?|까\s*말까)$/;
const KAKAO_GUARD_Q_END_WORD_V229120 = /(?:얼마나\s*(?:썼|남았|됐|돼|나왔)|언제(?:였|야|지|임)|뭐\s*있었)\S*$/;
const KAKAO_GUARD_Q_COUNT_V229120 = /(?:^|\s)몇\s*(?:번|건|개|명|원|프로)(?!\s*(?:만에|동안|째|을|를))[^?？]/;
const KAKAO_GUARD_Q_COUNT_END_V229120 = /[어야냐나까지요임돼]$/;
const KAKAO_GUARD_Q_DAYS_V229120 = /며칠(?:이나|이야|이에요|이었|째야|인지)[^?？]*$/;
// V22.9.120 후속 3(재검토 반영): ‘몇 번·몇 명·며칠이나’ 는 마지막 금액 뒤에 오면 묻는 말이다(‘병원비 15000 이번달 몇번 나갔어’).
// V22.9.120 후속 4(3차 재검토): 금액 앞의 ‘몇 X·며칠이나’ 는 금액에 닿기 전에 이음말이 이어져 다른 일을 꾸밀 때만 꾸미는 말(기록)로 본다
// (‘친구 몇 명이랑 저녁 5만원 냈어’·‘귤 몇 개 사고 5000원 줬어’·‘며칠이나 고민하다 산 패딩 25만원’·‘몇 번 망설이다 결국 가방 89000원 긁음’).
// 이음말 없이 금액에 닿으면 금액이 셈의 조건인 물음이라 예전 규칙대로 본다(‘이번달 몇 번이나 5만원 넘게 썼어’·‘며칠이나 5만원 넘게 썼지’).
// 이음말 = 낱말 끝 ‘이랑·랑·하고·과·와’ 와 ‘-고·-서·-다·-다가·-며·-면서’, 낱말 ‘만에·동안·째’. ‘…에서·…에게서·…한테서·…께서’ 의 ‘서’ 는 이음말이 아니다(‘카페에서’).
const KAKAO_GUARD_COUNT_LINK_V229120 = /(?:랑|하고|과|와|고|(?<!에|게|테|께)서|다|다가|며|면서)$|^(?:만에|동안|째)$/;
const KAKAO_GUARD_Q_DAYS_AT_V229120 = /며칠(?:이나|이야|이에요|이었|째야|인지)/g;
const KAKAO_GUARD_Q_COUNT_AT_V229120 = /^몇\s*(?:번|건|개|명|원|프로)(?!\s*(?:만에|동안|째|을|를))[^?？]/;
function kakaoGuardCountAsksV229120(bare, moneyEnd) {
  if (moneyEnd <= 0) return false;
  const head = bare.slice(0, moneyEnd);
  if (!head.includes("몇") && !head.includes("며칠")) return false;
  const words = kakaoGuardWordsV229120(bare);
  // linked[i]: i 번째 낱말부터 뒤로 가며 금액 낱말보다 이음말을 먼저 만나는지 — 뒤에서 한 번 훑어 구한다(판정 시간).
  const linked = new Array(words.length + 1).fill(false);
  for (let i = words.length - 1; i >= 0; i -= 1) {
    const core = words[i].core;
    linked[i] = kakaoGuardMoneyEndV229120(core) >= 0 ? false : KAKAO_GUARD_COUNT_LINK_V229120.test(core) || linked[i + 1];
  }
  let w = 0;
  for (const m of head.matchAll(KAKAO_GUARD_Q_DAYS_AT_V229120)) {
    while (w < words.length && words[w].end <= m.index) w += 1;
    if (w < words.length && !linked[w]) return true;
  }
  if (!KAKAO_GUARD_Q_COUNT_END_V229120.test(bare)) return false;
  for (let i = 0; i < words.length && words[i].start < moneyEnd; i += 1) {
    const at = words[i].start; // ‘몇’ 은 낱말 첫머리에서만 본다(예전 꼴 ‘(?:^|\s)몇’ 과 같다). 셈 말과 뒤 확인은 16자 안에 든다.
    if (bare[at] === "몇" && !linked[i] && KAKAO_GUARD_Q_COUNT_AT_V229120.test(bare.slice(at, at + 16))) return true;
  }
  return false;
}
function kakaoGuardQuestionEndV229120(bare) {
  if (KAKAO_GUARD_Q_END_V229120.test(bare)) return true;
  const moneyEnd = kakaoGuardMoneyEndV229120(bare);
  const afterMoney = bare.slice(Math.max(0, moneyEnd));
  if (KAKAO_GUARD_Q_DAYS_V229120.test(afterMoney)) return true;
  if (KAKAO_GUARD_Q_COUNT_END_V229120.test(bare) && KAKAO_GUARD_Q_COUNT_V229120.test(afterMoney)) return true;
  if (kakaoGuardCountAsksV229120(bare, moneyEnd)) return true;
  const space = bare.lastIndexOf(" ");
  return KAKAO_GUARD_Q_END_WORD_V229120.test(space < 8 ? bare : bare.slice(space - 8));
}
// 부탁 말: 시키는 꼴(‘알려줘’·‘보여줘’)은 말 끝이면 묻는 말이고, 가운데 있으면 끝난 기록 서술어가 없을 때만 본다(‘top3 알려줘 5만원 이상만’).
// ‘알려줘서·봐줘서·찾아줘서’ 같은 이유 말은 뺀다. ‘확인 부탁·확인 좀’ 은 말 끝에서만 본다(‘확인 부탁드린 견적대로 … 결제 완료 90000원’ 은 기록).
const KAKAO_GUARD_ASK_V229120 = /(?:알려|보여|찾아|뽑아|봐|정리해|계산해|합쳐)\s*(?:줘|주세요|줄래|주라|줘요|주실래|주실\s*수|줄\s*수)(?![서도])/;
const KAKAO_GUARD_ASK_END_V229120 = /(?:(?:알려|보여|찾아|뽑아|봐|정리해|계산해|합쳐)\s*(?:줘|주세요|줄래|주라|줘요|주실래요?|줄래요)|확인\s*(?:해\s*줘|해\s*주세요|해줄래|좀|부탁(?:해|해요|합니다|드려요|드립니다)?)요?|합치면\s*얼마(?:야|예요|에요)?)$/;
// 계획·목표: 문장 자체가 계획·목표인 말만 본다(꾸미는 말로 든 ‘선물하려고 산 꽃’·‘목표 통장에 20만원 넣었음’·‘계획에 없던 지출’·‘목표 달성 기념 케이크’ 는 기록).
const KAKAO_GUARD_PLAN_ANY_V229120 = /목표(?:는|가)\s|목표\s*(?:금액|액)?\s*[\d일이삼사오육칠팔구십백천만억][\d,.]*\s*(?:[만천억]\s*)?원?\s*(?:으로|로)\s*(?:설정|정해|잡아|바꿔)|달성까지|모으기(?=[\s!.~]|$)|모으는\s*(?:중|데|거)|모아야|모으려(?:면|고)|모을\s*(?:거|꺼|예정|계획|생각)|저축(?:할|하는\s*게|하려)|챌린지\s*(?:\d+\s*일\s*째|중)|(?:할|낼|넣을|쓸|살|갈|올|이체할|결제할|구매할|버틸|모을|저축할|받을|들어올|나갈)\s*(?:예정|계획|생각)(?!\s*(?:없|에\s*없|에도\s*없|도\s*없|이\s*없|밖|외))/;
// V22.9.120 후속 3(재검토 반영): ‘…예정·…계획’ 으로 끝나는 말도 계획이다(‘월급 320만원 입금될 예정’·‘카드값 50만원 빠질 예정’ — 좁히면서 빠졌던 꼴).
// ‘무계획’(계획 없이 쓴 돈, ‘여행 30만원 무계획’)은 계획이 아니다.
const KAKAO_GUARD_PLAN_END_V229120 = /(?:목표(?:야|임|이야|예요|에요|입니다|이다)?|도전|성공\s*중|(?:할|낼|넣을|쓸|살|갈|이체할|버틸|모을|저축할|들|붓)\s*(?:거|꺼)(?:야|임|예요|에요|다|요)?|생각(?:임|이야|이에요|입니다|이다)|[가-힣](?:려고|려구)|(?:나갈|쓸|할|들어올|낼|나올)\s*듯(?:해|함|하다|요)?|싶(?:은데|어|다|음|네|어요|습니다)|(?:예정|(?<!무)계획)(?:이에요|예요|입니다|이야|이다|임|요)?)$/;
// V22.9.120 후속 4(3차 재검토): 금액 조각보다 뒤의 다른 조각이라도 돈이 오가는 움직임의 앞날 꼴로 끝나면 계획이다(‘학원비 30만원⏎이체할 거야’·
// ‘관리비 15만원 ㅠㅠ 이따 낼 거야’·‘카드값 50만원. 나갈 듯’ — 후속 3 에서 덧말을 빼면서 다시 저장되던 꼴). 줄기는 내다·보내다·넣다·갚다·나가다(빠져나가다)·빠지다·
// 들어오다·받다와 이체·송금·결제·입금 + 하다(되다, ‘결제 예정’ 처럼 바로 예정), 끝은 ‘ㄹ 거(야·임·예요…)’·‘ㄹ 듯’·‘ㄹ 예정’·‘려고’ 만 본다.
// 그 밖의 동사(먹다·타다·가다·사다·보다)의 앞날 꼴과 바람 꼴(싶다)은 기록 뒤 덧말이라 보지 않는다(‘택시 18000원 ㅠㅠ 다신 안 탈 거야’·‘치킨 21000원 ㅋㅋ 또 먹고 싶다’).
// 우리말 줄기는 낱말 첫머리에서만 본다(‘지낼·끝낼·꺼낼·돌려보낼’ 의 ‘낼’ 이 아니다). ‘살(이) 빠질 듯·살 빠지려고’ 는 몸무게 말이라 뺀다.
const KAKAO_GUARD_PLAN_MOVE_END_V229120 = /(?:(?:(?<![가-힣])(?:낼|보낼|넣을|갚을|(?:빠져)?나갈|들어올|받을)|(?<![가-힣])(?<!살 |살이 )빠질|(?:이체|송금|결제|입금) ?(?:할|될)) ?(?:(?:거|꺼)(?:야|임|예요|에요|다|요)?|듯(?:해|함|하다|요)?|예정(?:이에요|예요|입니다|이야|이다|임|요)?)|(?:이체|송금|결제|입금) ?예정(?:이에요|예요|입니다|이야|이다|임|요)?|(?<![가-힣])(?:내|보내|넣으|갚으|(?:빠져)?나가|들어오|받으)(?:려고|려구)|(?<![가-힣])(?<!살 |살이 )빠지(?:려고|려구)|(?:이체|송금|결제|입금) ?하(?:려고|려구))$/;
// ‘목표 + 금액’: 끝난 기록 서술어가 없으면 목표를 말한 것이고(‘저축 목표 50만원’), 두 건 이상으로 읽혔으면 목표 금액이 기록으로 들어가므로
// (‘목표 100만원 중에 오늘 5만원 넣었다 이제 45만 남음’ → 100만원·5만원·45만원 세 건) 막는다. ‘목표 통장에 20만원 넣었음’·‘목표 달성 기념 케이크 32000원’ 은 기록.
// — 조정자 결정으로 유지(V22.9.120 후속 2). V22.9.120 후속 3: 숫자 뒤에 돈이 아닌 단위가 붙으면 금액이 아니다(‘다이어트 목표 5kg 달성 기념 케이크 32000원’·‘목표 30%’·‘목표 3번’·걸음 수 ‘목표 10만보’).
// 단위 앞의 만·천도 함께 본다(‘10만보’ 를 ‘10’ 까지만 금액으로 읽고 넘어가지 않게). ‘일’ 은 빼지 않는다: 해석기가 ‘목표 3일 …’ 의 ‘3일’ 을 날짜(이번 달 3일)로
// 읽으므로 예전처럼 막는다. ‘1만 걸음’ 처럼 띄어 쓴 걸음 수도 해석기가 10000원 기록으로 읽으므로 막는다.
// V22.9.167 K2(D — 12-09 후보 재현): 목표 뒤 조사에 을·를도 받는다(‘저축 목표를 100만원으로’·‘목표 금액을 100만원으로’ 가 100만원 기록으로 저장됐다).
const KAKAO_GUARD_PLAN_GOAL_AMOUNT_V229120 = new RegExp(String.raw`목표\s*(?:금액|액)?\s*(?:은|는|이|가|을|를)?\s*${KAKAO_GUARD_AMOUNT_V229120}(?![\d,.]|\s*[A-Za-z%㎏㎞]|[만천]?(?:번|회|개|명|등|위|권|층|살|점|시간|분|주|개월|년|키로|킬로|칼로리|프로|퍼센트|보))`);
// V22.9.168 T4(12-12 AGY 점검): 홀로 선 ‘계획’ + 금액(‘계획 10만원’·‘계획은 30만원’·‘계획 금액 50만원’)이 지출 [기타지출] 으로 저장됐다 — ‘목표 + 금액’ 과 같은 조건(끝난 기록
// 서술어가 없거나 두 건 이상으로 읽힘)에서 계획으로 본다. 앞이 글머리·빈칸인 ‘계획’ 만이다(‘무계획’·‘여행계획’ 은 아니다), 바로 뒤가 금액이어야 한다(‘계획표 노트 3000’·
// ‘계획에 없던 지출 15000’·‘계획 세우려고 다이어리 샀어 18000원’ 은 기록). 금액 뒤 돈이 아닌 단위는 목표와 같게 뺀다.
const KAKAO_GUARD_PLAN_WORD_AMOUNT_V229168 = new RegExp(String.raw`(?:^|\s)계획\s?(?:금액|액)?\s?(?:은|이|:)?\s?${KAKAO_GUARD_AMOUNT_V229120}(?![\d,.]|\s?[A-Za-z%㎏㎞]|[만천]?(?:번|회|개|명|등|위|권|층|살|점|시간|분|주|개월|년|키로|킬로|칼로리|프로|퍼센트|보))`);
// V22.9.168 검토 R1-11: ‘계획’ 뒤 수는 그 자리가 해석기가 금액으로 읽는 조각(findAmountTokenSpans — 해석기와 같은 다듬은 글)의 첫 자리일 때만 계획 금액이다. 예전에는
// ‘주간 계획 6공 다이어리 12000원’ 의 ‘6’(상품 규격 ‘6공’ — 해석기는 금액으로 읽지 않는다)을 금액으로 보아 계획 안내였다(바탕은 12,000원 한 건). 위 꼴이 글에 있을 때만 다듬은
// 글에서 다시 맞춰 본다(긴 숫자 글은 위 꼴의 첫 판정에서 끝난다). 수 자리 = 맞은 글 끝에서 금액 꼴 길이만큼 앞(뒤보기는 길이가 없다).
// V22.9.168 검토 R2-10(Codex 재검토): 조사 ‘이’ 는 따로 잡는다(첫 묶음). 한글 수의 첫 자리 ‘이’(이천·이십)를 조사로 가져가면 금액 꼴의 첫 자리가 한 칸 뒤(‘천만원’)라 해석기의 금액
// 첫 자리(‘이천만원’)와 어긋났다 — ‘여행 계획 이천만원’·‘계획 이십만원’ 이 2,000만 원·20만 원 지출로 저장됐다(운영도 같음 — 776abb9d 는 계획 안내, R1-11 고침이 되돌렸다). 조사로 잡은 ‘이’
// (금액 꼴 바로 앞 — 빈칸 하나 건너)가 해석기의 금액 첫 자리이면(‘이천만원’·‘이 천만원’) 계획 금액이다. ‘주간 계획 6공 다이어리 12000원’ 은 그대로 한 건(‘6’ 은 금액 자리가 아니다).
const KAKAO_GUARD_PLAN_WORD_AMOUNT_ALL_V229168 = new RegExp(String.raw`(?:^|\s)계획\s?(?:금액|액)?\s?(은|이|:)?\s?(${KAKAO_GUARD_AMOUNT_V229120})(?![\d,.]|\s?[A-Za-z%㎏㎞]|[만천]?(?:번|회|개|명|등|위|권|층|살|점|시간|분|주|개월|년|키로|킬로|칼로리|프로|퍼센트|보))`, "g");
function kakaoGuardPlanWordAmountV229168(flat) {
  if (!KAKAO_GUARD_PLAN_WORD_AMOUNT_V229168.test(flat)) return false;
  const norm = normalizeText(flat);
  const starts = new Set(findAmountTokenSpans(norm).map((span) => span.start));
  for (const m of norm.matchAll(KAKAO_GUARD_PLAN_WORD_AMOUNT_ALL_V229168)) {
    const amountAt = m.index + m[0].length - m[2].length;
    if (starts.has(amountAt)) return true;
    if (m[1] !== "이") continue;
    const particleAt = norm[amountAt - 1] === " " ? amountAt - 2 : amountAt - 1;
    if (starts.has(particleAt)) return true;
  }
  return false;
}
// 낱말이 있는 글만 금액 꼴을 본다(긴 숫자 글에서 금액 꼴을 자리마다 다시 맞춰 보지 않게).
const KAKAO_GUARD_PLAN_SET_WORD_V229167 = /(?:으로|로)\s?(?:정함|정했|정하기로|잡았|잡음|잡기로|하기로)/;
// 금액 꼴은 ‘100만원’·‘30만 원’·‘삼십만원’ 처럼 단위 둘(만·천 + 원)까지 받는다(KAKAO_GUARD_AMOUNT_V229120 은 단위 하나라 ‘100만원으로’ 에 닿지 못한다).
// 숫자 줄·한글 수 줄의 첫 글자에서만 맞춰 본다(긴 숫자 줄에서 자리마다 다시 훑지 않게).
const KAKAO_GUARD_PLAN_SET_AMOUNT_V229167 = new RegExp(String.raw`(?:(?<![\d,.])\d[\d,]*(?:\.\d+)?\s?(?:[만천]\s?)?원?|(?<![일이삼사오육칠팔구십백천만억])[일이삼사오육칠팔구십백천만억]*[십백천만억]\s?원?)\s?(?:으로|로)\s?(?:정함|정했|정하기로|잡았|잡음|잡기로|하기로)`);
// V22.9.167 검토 R1-5: 정한 금액 꼴 뒤에 낸 말(‘결제 완료’·‘결제했어’·‘계산함’·‘냈어’·‘샀어’·‘긁었어’·‘보냈어’ …)이 이어지면 정한 금액이 아니라 쓴 돈이다
// — 계획으로 보지 않는다(‘호텔 8만원으로 잡았고 카드 결제 완료’ = 운영 V22.9.166 처럼 지출/여행 80,000 카드). 낸 말이 없는 정한 꼴(K2 — ‘식비 30만원으로 잡았어’)은 그대로 계획이다.
// V22.9.167 검토 R2-3: 낸 말에 조사·꾸밈이 붙은 꼴(‘결제를 완료했어’·‘결제가 됐어’·‘결제 다 했어’)도 낸 말이다 — 예전(R1-5)에는 ‘호텔 8만원으로 잡았고 카드로 결제를 완료했어’ 가
// 계획 안내로 막혔다(운영 V22.9.166 = 지출/여행 80,000 카드).
const KAKAO_GUARD_PLAN_SET_PAID_V229167 = /(?:결제|계산|지불|구매|구입|이체|송금|납부)(?:을|를|은|는|도|이|가)?\s?(?:다\s?)?(?:함|완료|했|됐|됨|끝)|(?<!꺼|빼)냈|샀|긁었|긁음|보냈|(?:^|\s)(?:냄|보냄)(?=\s|$|[.,!~])/g;
// V22.9.167 검토 R2-4: 낸 말 바로 앞이 부정(‘안’·‘못’ — ‘아직 안 냈어’)이거나, 보낸 것이 서류·글(‘신청서 보냈어’·‘메일 보냈어’)이면 낸 말이 아니다 — 정한 금액 꼴 그대로 계획 안내다
// (예전(R1-5)·운영 V22.9.166 은 80,000원 지출로 저장했다).
const KAKAO_GUARD_PLAN_SET_NOT_PAID_V229167 = /(?:^|\s)(?:안|못)\s?$/;
const KAKAO_GUARD_PLAN_SET_DOC_V229167 = /(?:신청서|서류|견적서|계약서|이력서|확인서|메일|이메일|문자|사진|링크|초대장|메시지)(?:을|를|도|은|는)?\s?$/;
function kakaoGuardPlanSetPaidV229167(tail = "") {
  for (const m of tail.matchAll(KAKAO_GUARD_PLAN_SET_PAID_V229167)) {
    const word = m[0].trimStart();
    const before = tail.slice(0, m.index + m[0].length - word.length);
    if (KAKAO_GUARD_PLAN_SET_NOT_PAID_V229167.test(before)) continue;
    if (/^보(?:냈|냄)/.test(word) && KAKAO_GUARD_PLAN_SET_DOC_V229167.test(before)) continue;
    return true;
  }
  return false;
}
function kakaoGuardPlanSetV229167(flat = "") {
  if (!KAKAO_GUARD_PLAN_SET_WORD_V229167.test(flat)) return false;
  const m = KAKAO_GUARD_PLAN_SET_AMOUNT_V229167.exec(flat);
  return !!m && !kakaoGuardPlanSetPaidV229167(flat.slice(m.index + m[0].length));
}
// 전해 들은 말: 조각 끝이 ‘…이래·…하래·…라던데·…준대’ 꼴일 때만 본다. ‘…더라고’ 는 직접 겪은 일이라 보지 않고(‘15000원 나오더라고’),
// ‘시켰는대’ 처럼 ‘는데’ 를 잘못 친 말은 끝난 기록 서술어로 읽혀 걸리지 않는다.
const KAKAO_GUARD_HEARSAY_V229120 = /(?:이래|하래|래요|라던데|다던데|라더라|다더라|라네|다네)$/;
const KAKAO_GUARD_PRICE_RANGE_V229120 = /(?:원|[\d일이삼사오육칠팔구십백천만억]\s*[십백천만억])\s*대(?:요|여)?$/;
// V22.9.167 검토 R1-10: 이름 예외는 홀로 선 낱말(앞이 빈칸·글머리)일 때만이다 — ‘줄인대’·‘늘인대’·‘올린대’ 의 끝 두 글자(‘인대’ …)는 이름이 아니다(예전(K6)에는
// ‘월세 5만원 줄인대’ 가 지출/월세 50,000 으로 저장됐다 — 운영 V22.9.166 = 들은 말 안내). ‘순대’ 만은 붙여 쓴 음식 이름(‘9000 찹쌀순대’·‘피순대’)도 받는다
// (‘…순대’ 로 끝나는 들은 말 꼴은 ‘부순대’ 정도라 돈 기록에서 드물다).
// V22.9.167 검토 R2-7: 붙여 쓴 ‘…순대’ 는 정한 음식 겹말(찹쌀·병천·피·아바이·백암·토종·왕·막창·야채·오징어·고기·당면·옛날 + 순대)만 이름이다 — 예전(R1-10)에는 끝 두 글자만 보아
// ‘철거비 5만원 주면 벽 부순대’ 가 지출 50,000 으로 저장됐다(운영 V22.9.166 = 들은 말 안내).
const KAKAO_GUARD_HEARSAY_NAME_V229167 = /(?:^|\s)(?:현대|군대|건대|연대|인대|근대|(?:찹쌀|병천|피|아바이|백암|토종|왕|막창|야채|오징어|고기|당면|옛날)?순대)요?$/;
function kakaoGuardHearsayEndV229120(piece) {
  const t = kakaoGuardDropQuestionMarksV229120(kakaoGuardTrimTailV229120(piece));
  if (KAKAO_GUARD_HEARSAY_V229120.test(t)) return true;
  const m = t.match(/([가-힣])대(?:요|여)?$/);
  if (!m) return false;
  // 값의 범위(‘3만원대’·‘1만원대요’·‘10만대’)는 전해 들은 말이 아니다(V22.9.120 후속 3 — ‘원’·‘만’ 도 받침이 ㄴ 이라 ‘준대’ 와 같은 꼴로 읽혔다).
  if (KAKAO_GUARD_PRICE_RANGE_V229120.test(t)) return false;
  // V22.9.167 K6(N — 12-09 후보 재현): ‘ㄴ 받침 + 대’ 로 끝나는 이름(순대·현대·군대·건대·연대·인대·근대)은 전해 들은 말이 아니다(‘5000 순대’·‘주유 50000 현대’·
  // ‘택시 15000 건대’ 가 ‘다른 사람에게 들은 말’ 로 막혔다). ‘준대·낸대·올린대’ 는 그대로 막는다.
  if (KAKAO_GUARD_HEARSAY_NAME_V229167.test(t)) return false;
  const code = m[1].charCodeAt(0) - 0xAC00;
  return code >= 0 && code < 11172 && code % 28 === 4; // 준대·간대·는대 — 받침 ㄴ + 대
}
function kakaoGuardNotRecordV229120(text, rows, today) {
  const raw = String(text || "").replace(/\r/g, "");
  const flat = kakaoGuardNormV229120(raw);
  const done = kakaoGuardHasDoneV229120(raw);
  const flatBare = kakaoGuardTrimTailV229120(kakaoGuardDropQuestionMarksV229120(kakaoGuardTrimTailV229120(flat)));
  // 가운데 부탁 말은 끝난 기록 서술어가 없을 때 묻는 말로 본다 — 조정자 결정으로 유지(V22.9.120 후속 2).
  if (KAKAO_GUARD_ASK_END_V229120.test(flatBare) || (!done && KAKAO_GUARD_ASK_V229120.test(flat))) return "question";
  const notFuture = rows.length > 0 && rows.every((row) => !(String(row.transaction_date || "") > today));
  const quiet = notFuture && !done; // 계획·전해 들은 말을 보는 조건
  // 두 건 이상으로 읽힌 말에 계획 꼴(‘1억 모으기 목표 시작! 첫 입금 100만원’ → 1억·100만원 두 건)이 있으면 목표 금액이 기록으로 들어가므로 끝난 서술어가 있어도 막는다
  // — 조정자 결정으로 유지(V22.9.120 후속 2).
  // V22.9.168 T4: 홀로 선 ‘계획’ + 금액(KAKAO_GUARD_PLAN_WORD_AMOUNT_V229168)도 ‘목표 + 금액’ 과 같은 조건으로 본다.
  // V22.9.168 검토 R1-11: 그 수가 해석기가 읽는 금액 자리일 때만이다(kakaoGuardPlanWordAmountV229168).
  let plan = (quiet || (notFuture && rows.length > 1)) && (KAKAO_GUARD_PLAN_ANY_V229120.test(flat) || KAKAO_GUARD_PLAN_GOAL_AMOUNT_V229120.test(flat) || kakaoGuardPlanWordAmountV229168(flat));
  // V22.9.167 K2(D): 금액 바로 뒤 ‘으로/로’ + 정했다는 말(‘생활비 100만원으로 정했어’·‘식비 30만원으로 잡았어’·‘용돈 30만원으로 정함’·‘… 100만원으로 하기로 했어’)은
  // 정한 금액이지 쓴 돈이 아니다 — 끝난 서술어(‘했어’·‘잡았어’)가 있어도 계획으로 본다(앞날 날짜의 기록은 예전처럼 본다 — notFuture).
  // V22.9.167 검토 R1-5: 정한 꼴 뒤에 낸 말이 이어지면 계획이 아니다(kakaoGuardPlanSetV229167).
  if (!plan && notFuture && kakaoGuardPlanSetV229167(flat)) plan = true;
  // V22.9.120 후속 3(재검토 반영): 끝 꼴 계획(PLAN_END)은 금액이 든 조각이나 금액 조각보다 앞에 온 조각에서만 본다. 기록 뒤에 붙인 금액 없는 덧말
  // (‘치킨 21000원 ㅋㅋ 또 먹고 싶다’)은 계획이 아니다. 앞에 온 계획 말(‘다음달에 냉장고 사고 싶어. 120만원 정도?’)은 그대로 본다.
  // V22.9.120 후속 4(3차 재검토): 금액 조각보다 뒤의 조각은 돈이 오가는 움직임의 앞날 꼴(PLAN_MOVE_END)일 때만 계획으로 본다(‘카드값 50만원. 나갈 듯’).
  let moneySeen = false;
  for (const part of raw.split(KAKAO_GUARD_PIECE_SPLIT_V229120)) {
    const piece = part.trim();
    if (!piece) continue;
    const body = kakaoGuardTrimTailV229120(piece);
    const bare = kakaoGuardNormV229120(kakaoGuardTrimTailV229120(kakaoGuardDropQuestionMarksV229120(body)));
    const hasMoney = KAKAO_GUARD_HAS_MONEY_V229120.test(piece);
    const later = moneySeen && !hasMoney; // 금액 조각보다 뒤의 금액 없는 조각
    if (quiet && (later ? KAKAO_GUARD_PLAN_MOVE_END_V229120.test(bare) : KAKAO_GUARD_PLAN_END_V229120.test(bare))) plan = true;
    if (!hasMoney) continue;
    moneySeen = true;
    const asks = (/[?？]$/.test(body) && !KAKAO_GUARD_UNCERTAIN_Q_V229120.test(bare)) || kakaoGuardQuestionEndV229120(bare);
    if (asks && !kakaoGuardSoliloquyV229120(piece)) return "question";
    if (quiet && kakaoGuardHearsayEndV229120(piece)) return "hearsay";
  }
  return plan ? "plan" : "";
}

// 기존 ‘고치는 말’ 안내(저장 직전 looksLikeKakaoChangeRequest)와 같은 글. 안전망 ① 도 이 글로 답한다.
const KAKAO_CHANGE_REQUEST_TEXT_V229120 = "기록을 고치거나 지우려는 말로 보여서 새 기록으로 저장하지 않았어요.\n‘오늘기록’으로 번호를 본 뒤 이렇게 보내 주세요.\n수정 01번 금액 5000\n삭제 01번\n방금 기록이라면 ‘방금 5000원으로 바꿔줘’·‘방금 삭제’로 돼요.\n\n새로 적는 거라면 ‘커피 5000원’처럼 보내 주세요.";
// V22.9.185: 바꿀 금액이 분명한 말(‘아까 5000원 아니고 6000원이야’)이면 예시를 그 금액으로 적고, 방금 기록의 금액을 바꾸는 단추를 앞에 둔다(누를 때까지 아무것도 바뀌지 않는다).
// V22.9.186 K4: 내용을 적은 말(‘점심 9000원 아니고 8000원’)이면 단추와 예가 ‘방금 점심 8000 수정’ 이다 — 바로 앞 기록이 점심일 때만 고친다. 날짜 말이 있거나(‘어제 점심 8000원으로 수정’ — 그날 번호로 안내한다)
// 내용을 명령에 실을 수 없으면 방금 기록의 단추도 ‘방금 …원으로 바꿔줘’ 도 적지 않는다 — 그 명령은 바로 앞 기록이 무엇이든 고친다.
// 만든 명령은 다시 읽어 이름과 금액이 그대로일 때만 쓴다(‘메모’ 처럼 칸 이름으로 읽히는 내용은 다른 칸을 바꾼다 — Codex 검토 P1-01).
function kakaoLatestFixV229186(text = "", amount = 0) {
  const made = kakaoFixLatestCommandV229186(text, amount), read = made.command ? parseKakaoEditCommandV4(made.command) : null;
  return read && read.latest && !read.multi && read.namedWord === made.name && read.rest === `금액 ${amount}` ? made : { ...made, command: "" };
}
function kakaoChangeRequestPartsV229185(text = "") {
  const amount = kakaoFixTargetV229185(text), { command, name, day } = amount ? kakaoLatestFixV229186(text, amount) : { command: "", name: "", day: false };
  const said = amount ? KAKAO_CHANGE_REQUEST_TEXT_V229120.replaceAll("5000", () => String(amount)) : KAKAO_CHANGE_REQUEST_TEXT_V229120;
  if (command || !(name || day)) return { text: command.endsWith("수정") ? said.replace(/‘방금 \d+원으로 바꿔줘’/, () => `‘${command}’`) : said, quickReplies: [...(command ? [["방금 기록 고치기", command]] : []), ["오늘기록", "오늘기록"]] };
  const head = day ? kakaoEditDayPrefixV4(quickInputDate(text, formatDate(nowKstDate()))) : "", list = head ? `${head}기록` : "오늘기록";
  return { text: said.replace("‘오늘기록’", () => `‘${list}’`).replace("\n수정 01번", () => `\n${head}수정 01번`).replace("\n삭제 01번", () => `\n${head}삭제 01번`).replace(/\n방금 기록이라면[^\n]*/, ""), quickReplies: [[list, list]] };
}
function kakaoChangeRequestReply(text = "") {
  const parts = kakaoChangeRequestPartsV229185(text);
  return kakaoText(parts.text, parts.quickReplies);
}
function kakaoGuardShiftDateV229120(today, days) {
  const [y, m, d] = String(today).split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d - days));
  return { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, day: at.getUTCDate() };
}
// 판정 순서: 고치는 말 → 묻는 말 → 날짜 말 → 앞날 N일 → 계획·전해 들은 말(앞의 것이 더 분명한 신호다). 걸리지 않으면 null(예전처럼 저장).
// 길이 상한(V22.9.120 후속 2): 이보다 긴 말은 판정하지 않고 null(예전처럼 저장) — 붙여 넣은 긴 글에 판정 시간을 쓰지 않도록 묶는다(판정은 길이에 비례).
const KAKAO_GUARD_MAX_TEXT_V229120 = 1500;
// V22.9.168 T5(12-12 AGY 점검): 이 상한보다 긴 말은 위 안전망이 판정하지 않고(null) 예전처럼 저장했다 — 붙여 넣은 긴 글이 판정 없이 기록이 됐고 해석에도 CPU 를 썼다.
// 라우터(skill-handler.js kakaoRouteFactsV229165)가 해석 전에 이 글로 답하고 저장하지 않는다(DB 를 부르지 않는다). 상한 아래의 글(여러 건 글 포함)은 그대로다.
const KAKAO_TOO_LONG_TEXT_V229168 = "보낸 글이 1,500자를 넘어서 읽지 않았어요.\n기록은 몇 건씩 나눠서 보내 주세요.";
// V22.9.168 검토 R1-12·R1-13: 카카오가 보낸 말 하나의 길이 결정(라우터·늦은 답·반복 방지·저장 직전 안전망이 모두 이 함수 하나로 잰다).
//  잴 글 = 봇 부르기와 허용한 명령 머리(‘기록 ’·‘기록하기:’ …)를 뗀 글이다. 여러 줄 글의 머리도 한 줄 글처럼 떼고 잰다 — 해석에 넘기는 글(stripLeadingCommand)은 예전처럼 한 줄
//  글만 머리를 뗀다(여러 줄 글의 머리를 떼면 ‘기록:⏎3일 주유 50000⏎5일 세차 15000’ 의 첫 줄 날짜가 글 전체의 날짜가 되어 바탕이 두 건으로 저장하던 글이 날짜 되묻기가 된다).
//  단추 이름 다듬기(skill-handler.js normalizeKakaoButtonLabel — 앞 그림 글자를 뗀다) 전의 글로 잰다. 예전에는 라우터가 다듬은 뒤에 재 ‘😀 + 1,500자’ 가 라우터를 지났고,
//  안전망은 받은 글(다듬기 전 글·여러 줄 글의 머리까지)을 그대로 재 1,500자 넘음으로 판정을 건너뛸 수 있었다. 안전망이 받는 글은 이 글에서 떼기만 한 글이라 이 함수로 재면 더 길 수 없어,
//  라우터를 지난 말은 안전망이 늘 판정한다. 단위는 String.length(UTF-16) — 그림 글자 하나가 2로 세어져 그림 글자 750개 + 낱말 9자도 1,509 로 넘는다(받아들인 단위).
//  skill-handler.js 공통 입구가 요청마다 한 번 정해 반복 방지·라우터·늦은 답·지표 쓰기에 넘긴다(결정을 받지 않고 부르는 곳은 같은 함수로 잰다).
const KAKAO_LENGTH_HEAD_V229168 = /^\/?(?:기록하기|입력하기|기록|입력)(?:[ \t]{0,8}[:：][ \t\r\n]{0,8}|[ \t\r\n]{1,8})([\s\S]+)$/i;
function kakaoLengthTextV229168(utterance = "") {
  const text = stripLeadingCommand(String(utterance || "").trim());
  if (!text.includes("\n")) return text;
  const m = text.match(KAKAO_LENGTH_HEAD_V229168);
  return m ? m[1].trim() : text;
}
function kakaoTooLongV229168(utterance = "") {
  return kakaoLengthTextV229168(utterance).length > KAKAO_GUARD_MAX_TEXT_V229120;
}

// V22.9.122 K-1 (출시 전 점검 2026-11-14): 카드·은행 알림 문자를 붙여 넣은 말에서 예전 길이 틀리게 저장하던 꼴 여섯 가지를 저장 직전에 막고 되묻는다.
// 문자를 새로 읽지 않는다(승인 문자 한 통 읽기는 nlu/transaction-parser.js readCardApprovalSmsV229122). 여기 걸리지 않으면 예전처럼 저장한다.
//   ① 결제·출금이 되지 않았다는 알림(승인거절·승인거부·미승인·출금불능)이 지출로 저장됨 — 알림 문자 꼴일 때만 막는다.
//   ② 카드 끝 번호(‘하나 1357 승인’)·승인번호가 금액으로 한 건 더 저장됨
//   ③ 취소 문자(‘신한카드(1234)취소’·‘체크취소’·‘부분취소’·‘출금취소’)가 지출로 저장됨
//   ④ 문자에 날짜가 하나 적혀 있는데 다른 날(오늘)로 저장됨
//   ⑤ 받은 돈 알림(‘○○님이 25,000원을 보냈어요’)이 지출로 저장됨
//   ⑥ 한글 단위로 적은 잔액·누적·한도(‘잔액 3만원’)의 단위가 10,000원 헛기록이 됨
// 독립 검토 두 번을 거치며 좁혔다: 이야기로 쓴 말(‘승인 거절돼서 현금으로 점심 9000원’, ‘카드 취소 2건 처리하고 …’, ‘주차 2000 승인 …’)은 막지 않고,
// 되묻는 답에는 지어낸 금액·가게 이름을 쓰지 않으며, 정규식의 빈칸 되풀이는 모두 상한을 둔다(긴 빈칸 글에서 0.6초가 걸리던 것).
const KAKAO_NOTICE_ISSUERS_V229122 = "신한|현대|삼성|국민|KB|우리|롯데|하나|농협|NH|BC|비씨|카카오뱅크|카카오|토스뱅크|토스|씨티|IBK";
const KAKAO_NOTICE_FAILED_V229122 = /승인\s{0,2}(?:거절|거부|불가|보류|실패)|미승인|(?:출금|이체)\s{0,2}불능|결제\s{0,2}실패/;
// 다른 방법으로 다시 냈다는 말이 있으면 실패 알림이 아니라 실제 지출 이야기다.
const KAKAO_NOTICE_REPAID_V229122 = /현금(?:으로)?\s{0,2}(?:결제|계산|냄|냈|드림|드렸|승차|지불)|현금으로|(?:체크|회사|법인|다른|개인)\s{0,2}카드로?|페이로|토스로|계좌로|계좌이체로|송금|성공|재결제|다시\s{0,2}(?:결제|이체|보냄|보냈|긁)|겨우\s{0,2}결제/;
const KAKAO_NOTICE_CANCEL_V229122 = /(?:(?:카드|체크)[ \t]{0,2}[\])】]?[ \t]{0,2}[(\[]?[\d*]{0,4}[)\]]?|출금|부분)[ \t]{0,2}취소\s{0,3}(?=-?\d[\d,]{0,12}\s{0,2}원|[가-힣]\*)/;
const KAKAO_NOTICE_RECEIVED_V229122 = /님이\s{0,2}[\d,]{1,15}\s{0,2}원을?\s{0,2}보냈/;
const KAKAO_NOTICE_WEB_TAG_V229122 = /[\[(【]\s{0,2}web\s{0,2}발신\s{0,2}[\])】]/i;
const KAKAO_NOTICE_BANK_TAG_V229122 = new RegExp("^[ \\t]{0,3}[\\[(【][^\\])】\\n]{0,10}(?:" + KAKAO_NOTICE_ISSUERS_V229122 + "|은행|카드|뱅크|페이|금고)[^\\])】\\n]{0,10}[\\])】]", "im");
const KAKAO_NOTICE_MASKED_NAME_V229122 = /[가-힣]\*{1,3}[가-힣]{0,3}/;
const KAKAO_NOTICE_TIME_V229122 = /(?<!\d)\d{1,2}:\d{2}(?!\d)/;
const KAKAO_NOTICE_BALANCE_V229122 = /(?:누적|잔액|잔고)\s{0,2}:?\s{0,2}[\d,]{1,15}/;
const KAKAO_NOTICE_TYPE_WORD_V229122 = /(?:^|\s)(?:수입|지출)(?=\s|$)/;
const KAKAO_NOTICE_BALANCE_UNIT_V229122 = /(?:누적|잔액|잔고|남은\s{0,2}한도|한도)\s{0,2}:?\s{0,2}[\d,.]{1,15}\s{0,2}[십백천만억]/;
// 카드 이름 바로 뒤의 네 자리(끝이 0 이 아닌 수)만 끝 번호로 본다 — ‘주차 2000 승인 점심 8000’·‘카드 4500 승인 났고 …’ 는 금액이다(V22.9.94 C-3 과 같은 기준).
const KAKAO_NOTICE_CARD_DIGITS_V229122 = new RegExp("(?:카드|체크|" + KAKAO_NOTICE_ISSUERS_V229122 + ")\\s{0,2}[\\])】]?\\s{0,2}[(\\[]?(\\d{3}[1-9])[)\\]]?\\s{0,2}승인(?!\\s{0,2}번호)", "gi");
// V22.9.167 K9(B 의 짝 — 12-09 후보 재현): 취소 되묻기 답 글은 ‘결제·승인’ 에 묶지 않는다 — W1 이 ‘취소’ 로 끝나는 말(취소·취소됨·부분취소·전액 취소 …)을 같은 되묻기 길
// (skill-handler.js type_cancel)로 보낸다. 무엇을 하려던 말인지 세 갈래로 알린다: 앞 기록을 지우려면 ‘삭제 NN번’, 돌려받은 돈이면 ‘환불 15000’(수입/환급 한 건),
// 실제로 낸 돈이면 앞에 ‘지출’(‘지출 결제 취소 15000원’ = 지출 한 건). 알림 문자의 취소(notice_cancel)와 해석기의 구분 되묻기(type_cancel)가 같은 글이다.
// V22.9.167 검토 R1-13: 돌려받은 돈의 예문은 지어낸 금액을 쓰지 않는다 — 예전(K9)의 ‘환불 15000’ 을 그대로 보내면 수입 15,000원이 저장됐다. 글에 금액 자리가 하나뿐이면
// 그 금액으로 만들고(‘택시 취소 3000’ → ‘환불 3000’ — kakaoCancelNoticeTextV229167, 해석기가 같은 금액·날짜의 수입 한 건으로 읽고 안전망에 걸리지 않을 때만), 아니면 금액 없이
// 알린다(아래 글 — 금액이 둘 이상이거나 없는 글). 날짜: 알림 문자(notice_cancel)는 문자에 적힌 날이 하나면 그 날을 앞에 붙이고(‘11월 8일 환불 45000’ — 오늘이면 붙이지 않는다),
// 둘 이상이거나 읽지 못한 날이면 금액 없이 알린다. 알림 문자가 아닌 글(type_cancel)에 날짜 말이 있으면(‘어제 택시 취소 3000’) 금액 없이 알린다(오늘 날짜 예문이 되지 않게).
const KAKAO_CANCEL_NOTICE_TEXT_V229122 = [
  "취소 내역으로 보여서 새 기록으로 저장하지 않았어요.",
  "앞에 저장한 기록을 지우려면 번호로 ‘삭제 01번’ 처럼, 돌려받은 돈이면 ‘환불’ 뒤에 금액을 붙여 보내 주세요.",
  "실제로 낸 돈이면 앞에 ‘지출’ 을 붙여 다시 보내 주세요.",
].join("\n");
// V22.9.167 검토 R2-10: 금액 예문은 받은 글에서 원화 거래 금액이 하나로 정해질 때만 만든다 — 외화 금액이 든 글(‘호텔 100 유로 취소’ — 외화 안내와 같은 판정 foreignCurrencyAmountIn 의
// 통화 낱말까지)과, 그 한 금액 자리가 승인번호·주문번호(‘승인번호 123456’)·잔액·누적·한도 바로 뒤의 수이거나 카드 끝 번호(‘하나 1357 승인’)인 글은 금액 없는 안내다. 예전(R1-13)에는
// ‘환불 100’·‘환불 123456’ 을 권해 그대로 보내면 100원·123,456원 수입이 저장됐다.
const KAKAO_CANCEL_NOT_WON_BEFORE_V229167 = /(?:번호|no\.?|누적|잔액|잔고|한도)\s{0,2}[:#]?\s{0,2}$/i;
function kakaoCancelWonAmountV229167(text = "") {
  const src = String(text || "");
  const spans = findAmountTokenSpans(src);
  if (spans.length !== 1 || foreignCurrencyAmountIn(src, { words: true })) return 0;
  const span = spans[0];
  if (KAKAO_CANCEL_NOT_WON_BEFORE_V229167.test(normalizeText(src).slice(0, span.start))) return 0;
  if ([...src.matchAll(KAKAO_NOTICE_CARD_DIGITS_V229122)].some((m) => Number(m[1]) === Number(span.amount))) return 0;
  return Math.round(Number(span.amount));
}
function kakaoCancelNoticeTextV229167(text = "", today = formatDate(nowKstDate()), smsDates = null) {
  const amount = kakaoCancelWonAmountV229167(text);
  const dates = Array.isArray(smsDates) ? smsDates : hasDateHint(String(text || "")) ? null : [];
  if (!(amount > 0) || !dates || dates.length > 1) return KAKAO_CANCEL_NOTICE_TEXT_V229122;
  const ymd = dates.length ? String(dates[0] || "") : String(today);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return KAKAO_CANCEL_NOTICE_TEXT_V229122;
  const head = ymd === String(today) ? "" : `${ymd.slice(0, 4) === String(today).slice(0, 4) ? "" : `${Number(ymd.slice(0, 4))}년 `}${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일 `;
  const example = `${head}환불 ${amount}`;
  const got = parseMultipleTransactions(example, {});
  if (!(got.length === 1 && got[0].type === "income" && Number(got[0].amount) === amount && got[0].transaction_date === ymd && !kakaoRecordGuardV229120(example, got, today))) return KAKAO_CANCEL_NOTICE_TEXT_V229122;
  return [
    "취소 내역으로 보여서 새 기록으로 저장하지 않았어요.",
    `앞에 저장한 기록을 지우려면 번호로 ‘삭제 01번’, 돌려받은 돈이면 ‘${example}’ 처럼 보내 주세요.`,
    "실제로 낸 돈이면 앞에 ‘지출’ 을 붙여 다시 보내 주세요.",
  ].join("\n");
}
// 다시 보낼 예시. 지어낸 금액·가게 이름을 쓰지 않는다 — 그대로 보내면 틀린 기록이 저장된다. 금액과 날짜를 알 때만 그 값으로 만들고
// (쓴 곳 자리는 ‘쓴곳’, 들어온 돈이면 ‘수입’), 모르면 예시 없이 순서만 알린다.
function kakaoCardSmsExampleV229122(date, amount, today, income = false) {
  const ymd = String(date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || !(Number(amount) > 0)) return "";
  const year = ymd.slice(0, 4) === String(today).slice(0, 4) ? "" : Number(ymd.slice(0, 4)) + "년 ";
  return year + Number(ymd.slice(5, 7)) + "월 " + Number(ymd.slice(8, 10)) + "일 " + (income ? "수입 " : "쓴곳 ") + Math.round(Number(amount)) + "원";
}
function kakaoCardSmsHowToV229122(example, income = false) {
  if (!example) return "문자에서 날짜·쓴 곳·금액만 골라 ‘날짜 쓴 곳 금액원’ 순서로 한 건씩 보내 주세요.";
  return income ? "문자에서 날짜·금액만 골라 이렇게 보내 주세요.\n" + example : "문자에서 날짜·쓴 곳·금액만 골라 이렇게 보내 주세요(‘쓴곳’ 자리에 쓴 곳 이름).\n" + example;
}
function kakaoGuardNoticeV229122(text, rows, today) {
  const replies = [["오늘기록", "오늘기록"]];
  const hasDate = cardSmsDatesV229122(text, today);
  // 알림 문자 꼴: [Web발신], 줄 머리의 은행·카드 꼬리표, 가린 이름, 또는 날짜와 시각이 함께.
  const noticeShape = KAKAO_NOTICE_WEB_TAG_V229122.test(text) || KAKAO_NOTICE_BANK_TAG_V229122.test(text) || KAKAO_NOTICE_MASKED_NAME_V229122.test(text) || (hasDate.length > 0 && KAKAO_NOTICE_TIME_V229122.test(text));
  if (noticeShape && KAKAO_NOTICE_FAILED_V229122.test(text) && !KAKAO_NOTICE_REPAID_V229122.test(text)) {
    return { kind: "notice_failed", text: "결제나 출금이 되지 않았다는 알림으로 보여서 기록하지 않았어요.\n실제로 쓴 돈이면 내용과 금액만 적어 다시 보내 주세요.", quickReplies: replies };
  }
  const digits = new Set();
  for (const match of text.matchAll(/승인\s{0,2}번호\s{0,2}:?\s{0,2}(\d{4,12})/g)) digits.add(Number(match[1]));
  if (rows.length > 1) for (const match of text.matchAll(KAKAO_NOTICE_CARD_DIGITS_V229122)) digits.add(Number(match[1]));
  if (rows.some((row) => digits.has(Number(row.amount)))) {
    // 끝 번호·승인번호로 읽힌 건을 빼고 정확히 한 건이 남을 때만 그 건의 날짜·금액으로 예시를 만든다.
    const real = rows.filter((row) => !digits.has(Number(row.amount)));
    // 독립 검토 3: 예시의 날짜는 글에 하나 적힌 날짜를 쓴다(예전 길이 읽은 날짜는 오늘일 수 있다). 적힌 날짜가 하나가 아니면 예시를 들지 않는다.
    const example = real.length === 1 && hasDate.length === 1 && hasDate[0] ? kakaoCardSmsExampleV229122(hasDate[0], real[0].amount, today, real[0].type === "income") : "";
    return { kind: "notice_digits", text: "카드 끝 번호나 승인번호가 금액으로 읽혀서 저장하지 않았어요.\n" + kakaoCardSmsHowToV229122(example, real.length === 1 && real[0].type === "income"), quickReplies: replies };
  }
  // ⑥ 고르는 쪽(브라우저 자산과 같이 쓰는 normalizeInputText)이 잔액 뒤의 숫자만 빼고 단위(‘만원’)를 남겨 10,000원 같은 헛기록이 생긴다. 그쪽은 그대로 두고 저장만 막는다.
  if (KAKAO_NOTICE_BALANCE_UNIT_V229122.test(text)) {
    return { kind: "notice_balance", text: "잔액·누적·한도 금액이 기록으로 읽힐 수 있어서 저장하지 않았어요.\n잔액 부분을 빼고 쓴 돈만 내용과 금액으로 다시 보내 주세요.", quickReplies: replies };
  }
  const spends = rows.some((row) => row.type === "expense");
  if (spends && !KAKAO_NOTICE_TYPE_WORD_V229122.test(text)) {
    if (KAKAO_NOTICE_CANCEL_V229122.test(text)) return { kind: "notice_cancel", text: kakaoCancelNoticeTextV229167(text, today, hasDate), quickReplies: replies };
    if (KAKAO_NOTICE_RECEIVED_V229122.test(text)) {
      const dated = rows.length === 1 && hasDate.length === 1 && hasDate[0] ? kakaoCardSmsExampleV229122(hasDate[0], rows[0].amount, today, true) : "";
      const own = dated ? "\n" + dated : rows.length === 1 && Number(rows[0].amount) > 0 ? "\n수입 " + Math.round(Number(rows[0].amount)) + "원" : "";
      return { kind: "notice_received", text: "받은 돈 알림으로 보이는데 쓴 돈으로 읽혀서 저장하지 않았어요.\n받은 돈이면 앞에 ‘수입’을 붙여 다시 보내 주세요." + own, quickReplies: replies };
    }
  }
  // ④ 알림 문자 꼴이거나 누적·잔액 금액이 있는 글에 날짜가 하나 적혀 있는데 다른 날로 읽혔다. 달력에 없거나 앞날인 날짜("")는 문자의 사실로 삼지 않는다.
  // 독립 검토 3: 다른 날로 읽힌 건이 글의 ‘오늘·어제·그제’ 로 설명되면 틀리게 읽힌 것이 아니다(‘11/8 08:30 택시 12000원 오늘 점심 9000원’ 은 두 건 다 맞다).
  const wordDay = (days) => { const at = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)) - days)); return at.toISOString().slice(0, 10); };
  const wordDates = new Set([/오늘|금일|방금|지금/.test(text) ? wordDay(0) : "", /어제|어젯밤|전날/.test(text) ? wordDay(1) : "", /그제|그저께|엊그제/.test(text) ? wordDay(2) : ""].filter(Boolean));
  if ((noticeShape || KAKAO_NOTICE_BALANCE_V229122.test(text)) && hasDate.length === 1 && hasDate[0] && rows.some((row) => String(row.transaction_date || "") !== hasDate[0] && !wordDates.has(String(row.transaction_date || "")))) {
    const day = Number(hasDate[0].slice(5, 7)) + "월 " + Number(hasDate[0].slice(8, 10)) + "일";
    const income = rows.length === 1 && rows[0].type === "income";
    const example = rows.length === 1 ? kakaoCardSmsExampleV229122(hasDate[0], rows[0].amount, today, income) : "";
    return { kind: "notice_date", text: "문자에 적힌 날짜(" + day + ")와 다른 날로 읽혀서 저장하지 않았어요.\n" + kakaoCardSmsHowToV229122(example, income), quickReplies: replies };
  }
  return null;
}

// V22.9.126 가상 문장 점검(2026-11-16): 지금도 틀리게 저장되는 꼴 아홉 가지는 저장하지 않고 되묻는다. 읽는 규칙은 그대로 두고 꼴이 다 맞을 때만 막는다.
// 카드 승인 문자로 읽힌 기록(readCardApprovalSmsV229122 의 표식)은 보지 않는다. 금액 자리는 한 번 훑어 찾고 정규식은 범위를 정해 판정이 길이에 비례한다.
const KAKAO_GUARD_ONE_REPLY_V229126 = [["오늘기록", "오늘기록"]];
// 맨 숫자(단위 없는 수) 바로 뒤의 세는 말·단위: 이런 수는 금액으로 세지 않는다(‘2잔’·‘11시’·‘3일’·‘20%’·‘1.25L’). ‘4500인데’ 처럼 금액 뒤에 흔한 ‘인’ 은 홀로일 때만.
// 한 칸 띄운 한 글자 세는 말은 낱말이 거기서 끝날 때만(‘23000 시킴’·‘5000 주고’ 의 23000·5000 은 금액이다).
const KAKAO_GUARD_COUNTER_WORDS_V229126 = "개|명|번|회|층|박|잔|병|권|장|마리|대|살|세|등|위|호|평|시|분|초|일|월|년|주|달|차|배|판|봉|캔|통|벌|줄|건|구|팩|알|근|쪽|곡|편|부|점|단";
const KAKAO_GUARD_COUNTER_AFTER_V229126 = new RegExp(String.raw`^(?:%|퍼센트|프로|퍼|개월|명당|인분|인당|인(?![가-힣])|키로|킬로|리터|시간|학년|교시|켤레|박스|세트|포기|송이|kg|km|ml|cc|[gLl](?![A-Za-z])|${KAKAO_GUARD_COUNTER_WORDS_V229126})|^\s(?:%|퍼센트|프로|개월|인분|키로|킬로|리터|시간|학년|교시|켤레|박스|세트|포기|송이|kg|km|ml|cc|[gLl](?![A-Za-z])|(?:${KAKAO_GUARD_COUNTER_WORDS_V229126})(?:이서|이|에|씩|째|짜리|당|도|만|은|는|을|를|간|전|후|치)?(?![가-힣]))`);
function kakaoGuardMoneySpansV229126(t) {
  // 금액 자리 모두: num = 수 끝(빈칸·단위 앞), end = 빈칸·단위까지, unit = 붙은 단위(원·만·천, 한글 수는 마지막 단위 글자), money = 금액으로 셀 자리.
  const digit = (i) => i >= 0 && i < t.length && t.charCodeAt(i) >= 48 && t.charCodeAt(i) <= 57;
  const space = (i) => i < t.length && /\s/.test(t[i]);
  const spans = [];
  let i = 0;
  while (i < t.length) {
    if (digit(i)) {
      let e = i + 1;
      while (digit(e) || t[e] === ",") e += 1;
      if (t[e] === "." && digit(e + 1)) { e += 2; while (digit(e)) e += 1; }
      const num = e;
      while (space(e)) e += 1;
      let unit = "";
      if (e < t.length && "원만천".includes(t[e])) { unit = t[e]; e += 1; }
      // 맨 숫자 가운데 날짜·시각 조각(11/3·10:30·2026.11.07)·세는 말이 붙은 수·‘11.3’ 꼴은 금액으로 세지 않는다.
      const dateBit = ("/.:-".includes(t[i - 1] || "x") && digit(i - 2)) || ("/.:-".includes(t[num] || "x") && digit(num + 1));
      const money = !!unit || (!dateBit && !KAKAO_GUARD_COUNTER_AFTER_V229126.test(t.slice(num, num + 4)) && !/^\d{1,2}\.\d{1,2}$/.test(t.slice(i, num)));
      // like = 돈다운 수: 원·천·만(억·백)이 붙었거나 100 이상인 맨 숫자. 메뉴 뒤 수량(‘떡볶이2’)과 바로 ‘도’ 가 붙은 수(‘1도 안’)는 아니다.
      const like = money && (!!unit || /^\s?[억백]/.test(t.slice(num, num + 2)) || (Number(t.slice(i, num).replace(/,/g, "")) >= 100 && t[num] !== "도"));
      spans.push({ start: i, num, end: e, unit, money, like, dateBit });
      i = e;
    } else if (KAKAO_GUARD_HAN_NUM_V229120.includes(t[i])) {
      let r = i;
      let u = -1;
      while (r < t.length && KAKAO_GUARD_HAN_NUM_V229120.includes(t[r])) { if (KAKAO_GUARD_HAN_UNIT_V229120.includes(t[r])) u = r; r += 1; }
      if (u > i) {
        let e = u + 1;
        const num = e;
        while (space(e)) e += 1;
        let unit = t[u];
        if (t[e] === "원") { unit = "원"; e += 1; }
        spans.push({ start: i, num, end: e, unit, money: true, like: unit !== "십", dateBit: false });
        i = e;
      } else i = r;
    } else i += 1;
  }
  return spans;
}
// 큰 단위 바로 다음(붙여 쓰거나 한 칸 띄운) 자리는 앞 자리와 한 금액이다(‘1만2천원’·‘3만 5천’·‘3만 5000’).
function kakaoGuardJoinedV229126(t, a, b) {
  const gap = b.start - a.end;
  return (gap === 0 || (gap === 1 && t[a.end] === " ")) && ("만억".includes(a.unit) || (a.unit === "천" && gap === 0));
}
// 금액 꼴 수: 돈다운 자리(like)만 센다.
function kakaoGuardMoneyCountV229126(t, spans) {
  let count = 0;
  let prev = null;
  for (const span of spans) {
    if (!span.like) { prev = null; continue; }
    if (!prev || !kakaoGuardJoinedV229126(t, prev, span)) count += 1;
    prev = span;
  }
  return count;
}
// unit: 단가 금액(자리 번호 집합 marked)과 같은 조각에 2 이상의 수량이 있는지. 조각은 앞 금액·쉼표·줄바꿈 뒤부터 이 금액까지이고,
// 그 줄의 마지막 금액일 때만 줄 끝까지 본다(‘치킨 한마리 18000 콜라 2병 4000’ 의 ‘2병’ 은 다음 기록 몫이다).
function kakaoGuardUnitQtyV229126(t, spans, marked) {
  const qtyAt = [...t.matchAll(KAKAO_GUARD_QTY_ALL_V229126)].map((m) => m.index);
  const groups = [];
  spans.forEach((span, k) => {
    if (!span.like) return;
    const g = groups[groups.length - 1];
    if (g && g.last === k - 1 && kakaoGuardJoinedV229126(t, spans[k - 1], span)) { g.last = k; g.end = span.end; } else groups.push({ first: k, last: k, start: span.start, end: span.end });
  });
  let q = 0;
  for (let gi = 0; gi < groups.length; gi += 1) {
    const g = groups[gi];
    const prevEnd = gi ? groups[gi - 1].end : 0;
    let from = prevEnd;
    for (let p = g.start - 1; p >= prevEnd; p -= 1) if (t[p] === "," || t[p] === "\n") { from = p + 1; break; }
    const nextStart = gi + 1 < groups.length ? groups[gi + 1].start : t.length;
    let p = g.end;
    while (p < nextStart && t[p] !== "," && t[p] !== "\n") p += 1;
    const to = p < nextStart || gi + 1 === groups.length ? p : g.end;
    if (!marked.has(g.first) && !marked.has(g.last)) continue;
    while (q < qtyAt.length && qtyAt[q] < from) q += 1;
    if (q < qtyAt.length && qtyAt[q] < to) return true;
  }
  return false;
}
// 숫자 금액 자리의 값(‘3만’ 30000, 바로 붙은 ‘1만 2천’ 12000). 한글 수는 NaN — 값을 견줄 때만 쓴다.
function kakaoGuardSpanValueV229126(t, spans, k) {
  const one = (s) => (/\d/.test(t[s.start]) ? Number(t.slice(s.start, s.num).replace(/,/g, "")) * (s.unit === "만" ? 10000 : s.unit === "천" ? 1000 : 1) : NaN);
  const span = spans[k];
  const next = spans[k + 1];
  return one(span) + (span.unit === "만" && next && next.money && next.start - span.end <= 1 ? one(next) : 0);
}
// change: ‘거슬러’, 거스름돈·잔돈을 받거나 돌려준 말, 낸 돈 뒤의 거스름돈·잔돈(‘만원 내고 … 잔돈’)이나 영수증의 ‘받은돈’ 만 본다(‘잔돈 모아 저금’ 은 아니다).
// 거스름돈을 안 받은 말(‘잔돈은 안 받고’)은 낸 돈이 쓴 돈이다.
// V22.9.141: 낸 말 바로 뒤에 금액과 받은 말이 오면(‘만원 냈는데 600원 받음’ — 거스름·잔돈 낱말 없이) 같은 꼴이다(V22.9.139 는 10,000원 지출 + 600원 수입으로 저장).
// 받은 금액은 숫자(‘600원’)·숫자와 단위(‘2만원’)·한글 수(‘육백원’) 모두 본다(독립 검토 6: 첫 작업본은 숫자만 봐서 ‘5만원 냈는데 2만원 받음’ 을 놓쳤다).
const KAKAO_GUARD_CHANGE_V229126 = /거슬러|(?:거스름돈?|잔돈)[^\n]{0,12}?(?:받(?!으러|으려|을)|줌|주심|주셨|줬)|받은\s?돈|(?:낸|냈|내고|내구|드렸|드림|깨서|깼)[^\n]{0,30}?(?:거스름|잔돈)|(?:냈는데|냈더니|내고|드렸는데|드렸더니)\s{0,2}(?:[\d,]+\s{0,2}(?:천|만)?|[일이삼사오육칠팔구십백천만]+)\s{0,2}원?\s{0,2}(?:받(?:음|았|고)|돌려\s?받)/;
const KAKAO_GUARD_CHANGE_NOT_V229126 = /(?:거스름돈?|잔돈)(?:은|는|을|도)?\s?(?:안|못)\s?받/;
// range: ‘금액 ~ 금액’·‘금액에서 금액’. 물결표 뒤에 금액이 있어야 하고, 오른쪽 수에 세는 말이 붙으면(‘2~3명’·‘1~3일’) 범위가 아니다(그런 수는 money 가 아니다).
// 날짜·시각 조각(‘11/3~11/5’·‘10:00~12:00’)과 해 둘(‘2025~2026’)은 보지 않는다. ‘에서’ 꼴은 오른쪽 금액 뒤가 ‘사이·정도·쯤’ 이거나 말이 끝날 때만(‘25000에서 할인 5천’ 은 아니다).
// 단위 없는 두 수는 글에 다른 돈다운 금액이 없고 오른쪽이 더 클 때만 범위다(‘용돈 20~30 받음’ 은 범위, ‘24~25 시즌권 15만원’·‘운동화 250~255 … 89000원’ 은 아니다).
function kakaoGuardRangeV229126(t, spans) {
  const year = (span) => !span.unit && /^(?:19|20)\d\d$/.test(t.slice(span.start, span.num));
  const bare = (span) => !span.unit && /\d/.test(t[span.start]) && !/^\s?[억백]/.test(t.slice(span.num, span.num + 2));
  const value = (span) => Number(t.slice(span.start, span.num).replace(/,/g, ""));
  const likeCount = spans.filter((span) => span.like).length;
  for (let k = 0; k + 1 < spans.length; k += 1) {
    const a = spans[k];
    const b = spans[k + 1];
    if (!a.money || !b.money || (year(a) && year(b))) continue;
    if (bare(a) && bare(b) && (likeCount > Number(a.like) + Number(b.like) || !(value(b) > value(a)))) continue;
    const gap = t.slice(a.end, b.start);
    if (/^원?\s{0,2}[~〜]{1,3}\s{0,2}$/.test(gap)) return true;
    if (!/^원?\s{0,2}에서\s{0,2}$/.test(gap)) continue;
    const c = spans[k + 2];
    const end = c && c.money && "만억".includes(b.unit) && c.start - b.end <= 1 ? c.end : b.end;
    if (/^원?\s{0,2}(?:사이|정도|쯤|가량|$|[^\s가-힣])/.test(t.slice(end, end + 6))) return true;
  }
  return false;
}
// currency: 수 바로 뒤의 외화 낱말(‘30달러’·‘300엔’·‘1만엔’ — 낱말 뒤에 다른 글자가 붙은 이름 ‘100엔샵’·‘1달러샵’ 은 뺀다), 낱말 바로 뒤의 수(‘위안 300’ — 그 금액에 ‘원’ 이 붙으면
// 원화라 뺀다: ‘엔화 5만원 환전’), 기호가 붙은 수(‘$30’). 낱말이 다른 낱말의 일부인 것(‘달러구트’·‘유로스타’)과 ‘엔빵’ 은 수가 붙지 않아 걸리지 않는다.
const KAKAO_GUARD_FX_WORD_V229126 = "달러|유로|위안|엔화|파운드|바트";
const KAKAO_GUARD_FX_AFTER_V229126 = new RegExp(String.raw`^\s?(?:${KAKAO_GUARD_FX_WORD_V229126}|엔)(?:$|[^가-힣]|짜리|어치|씩|정도|쯤|가량|이|가|은|는|을|를|에|으로|로|도|만|요|임|썼|씀|결제|사용|나왔|나옴|냈|냄)`);
const KAKAO_GUARD_FX_BEFORE_V229126 = new RegExp(String.raw`(?:^|[^가-힣])(?:${KAKAO_GUARD_FX_WORD_V229126})\s?(?=[\d일이삼사오육칠팔구십백천만억])`, "g");
const KAKAO_GUARD_FX_SIGN_V229126 = /[$€£¥￥￡]\s?\d|\d\s?[$€£¥￥￡]/;
// V22.9.164 K2(AGY A4-2d): 띄어 쓴 ‘쌀국수 50000 동’·‘100 페소’·‘호텔 100 불’·‘호텔 100 링깃’ 이 원화로 저장됐다(붙여 쓴 ‘50000동’·‘100페소’ 는 해석기가 금액으로
// 읽지 않는다). 불·동·페소·링깃·루피(아)도 수 바로 뒤(빈칸 하나까지)에 오면 외화로 본다. 짧은 낱말이라 끝말은 좁게 본다 — 낱말이 바로 끝나거나 글자 아닌 것이 오거나,
// 조사·‘짜리’ 같은 말 뒤가 끝날 때(‘100 불만족’·‘300 동전’·‘3 동안’ 은 아니다), 또는 쓴 말이 붙을 때. ‘동’ 은 건물 번호일 수 있어 다른 금액에 원·천·만이 붙어 있거나
// (‘101동 관리비 50000원’ — ‘파운드’ 와 같은 까닭), 바로 뒤에 ‘N호’ 가 오거나(‘101 동 1203 호’), 수에 붙여 쓴 ‘동’ 이 하나뿐인 금액이 아니면(‘101동 관리비 187000’)
// 보지 않는다. 그 수 자신의 ‘만’(‘50만 동’)은 다른 금액이 아니다.
// V22.9.164 Codex 처음 검토 K2: ① 건물 번호 예외를 주소 꼴로 좁힌다 — 다른 금액에 원·천·만이 붙어 있으면 보지 않던 것이라 ‘쌀국수 50000 동 커피 3000원’ 이 두 건으로
// 저장됐다. 이제 건물 번호로 보는 ‘동’ 은 단위 없는 1~4자리 수(쉼표·소수 없음)에 붙은 것뿐이다: 띄어 썼든 붙여 썼든 바로 뒤에 ‘N호’·주소 말(관리비·택배·경비·주차·현관 …)이
// 오면(‘101 동 1203호 …’·‘101 동 관리비 50000원’·‘3동 2호 택배’), 붙여 쓴 ‘101동’ 은 예전처럼 다른 돈다운 금액이 있으면(‘101동 관리비 187000’). 띄어 쓴 ‘N 동’ 에 주소 말이
// 없거나, 다섯 자리 넘는 수·쉼표 수·단위가 붙은 수(‘50만 동’)는 외화로 묻는다. ② 통화 낱말 뒤 ‘짜리’·‘어치’ 의 활용(‘100 불짜리였어’·‘100 불짜리야’)도 끝말로 받는다.
const KAKAO_GUARD_FX_SHORT_V229164 = /^\s?(불|동|페소|링깃|루피아|루피)(?:$|[^가-힣]|(?:짜리|어치)(?:야|요|임|이야|에요|예요|이에요|였어요?|였음|였다|였네|였는데|인데|라서|라|를|로|가|는|도|만)?(?![가-힣])|(?:씩|정도|쯤|가량|이|가|은|는|을|를|에|으로|로|도|만|요|임|이야|이에요|이요)(?![가-힣])|썼|씀|결제|사용|나왔|나옴|냈|냄)/;
const KAKAO_GUARD_FX_DONG_ADDRESS_V229164 = /^\s?동\s?(?:\d{1,4}\s?호|관리비|관리\s?사무소|경비|택배|주차|현관|엘리베이터|승강기|공용|라인|입구|상가|세대|동대표|반상회|주민\s?센터|행정\s?복지\s?센터|동사무소|놀이터|분리수거|(?:앞|뒤|옆)(?:에서|에|의)?(?![가-힣]))/;
// V22.9.164 Codex 재검토 K-R2: 수 바로 뒤 ‘불짜리·페소짜리·링깃어치’ 처럼 동 밖의 짧은 통화 낱말에 ‘짜리·어치’ 가 붙으면 그 뒤 끝말과 관계없이 외화다 — 끝말 목록에 없는
// ‘불짜리네요’·‘불짜리였는데요’·‘불짜리던데’ 가 100원 지출로 저장됐다(긴 통화 낱말 ‘달러짜리’ 는 예전부터 끝말을 보지 않는다). ‘동짜리’ 는 건물 수(‘3동짜리 아파트’)일 수 있어
// 예전 끝말 목록 그대로다.
const KAKAO_GUARD_FX_SHORT_JJARI_V229164 = /^\s?(?:불|페소|링깃|루피아|루피)(?:짜리|어치)/;
function kakaoGuardShortCurrencyV229164(t, spans) {
  return spans.some((span) => {
    if (span.unit === "원" || span.dateBit || !span.money) return false;
    const after = t.slice(span.end, span.end + 16);
    if (KAKAO_GUARD_FX_SHORT_JJARI_V229164.test(after)) return true;
    const word = after.match(KAKAO_GUARD_FX_SHORT_V229164);
    if (!word) return false;
    if (word[1] !== "동") return true;
    if (span.unit || !/^\d{1,4}$/.test(t.slice(span.start, span.num))) return true;
    if (KAKAO_GUARD_FX_DONG_ADDRESS_V229164.test(after)) return false;
    // 띄어 쓴 ‘N 동’: 빈칸은 금액 자리 끝(span.end)에 들어 있다(kakaoGuardMoneySpansV229126 — 단위 없는 수는 뒤 빈칸까지 넘는다).
    if (/\s/.test(t.slice(span.num, span.end))) return true;
    return !spans.some((other) => other !== span && other.like);
  });
}
function kakaoGuardCurrencyV229126(t, spans, startAt) {
  if (KAKAO_GUARD_FX_SIGN_V229126.test(t)) return true;
  // ‘파운드’ 는 무게일 때가 있어(‘1파운드 스테이크 32000원’) 글에 원·천·만이 붙은 금액이 있으면 그 낱말은 보지 않는다.
  const won = spans.some((span) => span.like && "원천만".includes(span.unit || "x"));
  if (spans.some((span) => span.unit !== "원" && !span.dateBit && KAKAO_GUARD_FX_AFTER_V229126.test(t.slice(span.end, span.end + 6)) && !(won && /^\s?파운드/.test(t.slice(span.end, span.end + 4))))) return true;
  if (kakaoGuardShortCurrencyV229164(t, spans)) return true;
  for (const m of t.matchAll(KAKAO_GUARD_FX_BEFORE_V229126)) {
    const span = startAt.get(m.index + m[0].length);
    if (span && span.unit !== "원" && t[span.end] !== "원") return true;
  }
  return false;
}
// V22.9.164 K2(AGY A4-2b): 카카오 예산 금액 단계(guided-flows.js)도 기록과 같은 외화 판정을 쓴다 — ‘100 불’ 이 100원, ‘50만 동’ 이 500,000원 예산으로 정해졌다.
function kakaoForeignAmountWordV229164(text = "") {
  const t = kakaoGuardNormV229120(text);
  const spans = kakaoGuardMoneySpansV229126(t);
  // V22.9.188: 기록과 같은 공용 판정도 함께 본다(‘100 홍콩달러’·‘100 리라’ 가 100원 예산이 됐다).
  return spans.length > 0 && (kakaoGuardCurrencyV229126(t, spans, new Map(spans.map((span) => [span.start, span]))) || foreignCurrencyAmountIn(t, { words: true }));
}
// discount: 할인 말이 돈다운 금액과 붙어 있고(낱말 바로 뒤 금액 ‘쿠폰 3천’·‘- 쿠폰1000’, 금액 바로 뒤 낱말 ‘5천원 쿠폰’·‘100원 할인’) 글에 금액이 둘 이상.
// ‘포인트 충전 30000’·‘쿠폰북 3000’·‘할인마트 5000’ 은 낱말이 금액과 붙지 않는다. 퍼센트(‘20%할인’)와 ‘할인 1도 없이’ 의 1 은 금액이 아니다.
// V22.9.164 K6(AGY A4-5c): 카드 승인 문자의 ‘올리브영 적립 300원’ 이 따로 지출로 저장됐다(30,000원 + 300원 두 건). ‘적립’ 도 돈다운 금액이 붙을 때(‘적립 300원’·
// ‘300원 적립’) 할인 말로 본다 — ‘포인트 320점 적립’ 의 320점은 돈다운 금액이 아니라 그대로이고, 승인 문자 한 건은 위에서 그대로 저장한다. ‘적립식’ 과
// 적금·펀드·연금·청약·저축·투자처럼 모으는 돈을 말하는 글의 ‘적립’ 은 보지 않는다(KAKAO_GUARD_SAVING_V229164).
// V22.9.164 Codex 처음 검토 K5: ‘할인금액 3000원 결제금액 27000원’ 이 두 건(30,000원)으로 저장됐다 — 낱말이 ‘할인’ 에서 끝나 바로 뒤 금액을 보지 못했다. 낱말 뒤의
// ‘금액’·‘액’(‘할인금액’·‘할인 금액’·‘할인액’·‘적립액’)까지 낱말로 본다. 같은 까닭으로 두 건이 되던 ‘할인받은 금액 3000원 …’·‘쿠폰 사용 3000원 …’·‘포인트 사용액 3000원 …’
// 처럼 낱말 뒤에 받은·사용·적용·차감이 오는 꼴도 낱말로 본다(금액이 둘 이상일 때만 묻는다 — ‘할인된 금액 27000원’ 한 건은 그대로 저장).
// V22.9.164 Codex 재검토 K-R5: ‘할인된 금액·할인된 가격’ 은 할인한 뒤 낸 값이라 할인 낱말 뒤의 ‘된’ 을 뺀다 — ‘할인된 금액 27000원 배송비 3000원’(바탕은 두 건 저장)을
// 묻게 됐다. 할인 전 값을 함께 적은 꼴(‘할인된 가격 27000원 원래 30000원’)은 할인 전 가격 판정(KAKAO_GUARD_LIST_MARK_BEFORE_V229153 — 정가·원래·원가 + 금액)이 묻는다.
const KAKAO_GUARD_DISCOUNT_WORD_V229126 = /(쿠폰|할인|포인트|기프티콘|적립금|마일리지|적립(?!식))(?:\s?(?:받은|사용|적용|차감)(?:\s?금액|액)?|\s?금액|액)?/g;
// V22.9.164 Codex 처음 검토 K6: 모으는 돈의 ‘적립’ 은 그 적립 구절 안에서만 본다 — 글 어디에든 ‘저축’ 이 있으면 보지 않아 ‘저축은행 카드 승인 30000원 적립 300원’ 이
// 두 건으로 저장됐다. ‘적립’ 바로 앞이 모으는 돈 낱말이거나(‘적금 적립’·‘펀드 적립’·‘연금저축 적립’) 그 낱말 + 금액일 때(‘적금 30만원 적립’·‘적금에 300000원 적립’)만 뺀다.
// V22.9.164 Codex 재검토 K-R6: 모으는 돈 낱말과 ‘적립’ 사이의 ‘자동’(‘적금 자동 적립 300000원 펀드 자동 적립 100000원’ — 바탕은 두 건 저장)과 ‘예금’ 도 그 구절로 본다.
const KAKAO_GUARD_SAVING_V229164 = /(?:적금|펀드|연금|청약|저축|투자|예금)(?:에|으로|로|을|를)?\s?(?:(?:[\d,]{1,12}\s?(?:원|[만천]\s?원?)?|[일이삼사오육칠팔구십백천만]{1,8}\s?원?)(?:을|를|씩)?\s?)?(?:자동\s?)?$/;
// 쿠폰·포인트를 사거나 충전한 말(‘포인트 5000원 충전하고’·‘기프티콘 5천원 선물함’·‘5천원 쿠폰 샀어’)은 쓴 돈이다.
// V22.9.164 K5(AGY A4-5b): ‘결제’ 는 ‘결제금액·결제액’ 이 아닐 때만 산 말이다. 승인 문자의 ‘할인 3,000원 결제금액 27,000원’ 을 할인권을 산 말로 읽어
// 30,000원·3,000원·27,000원 세 건이 저장됐다(이제 할인 되묻기).
const KAKAO_GUARD_DISCOUNT_BUY_V229126 = /^\s?(?:[\d,]{1,9}\s?(?:원|[만천]\s?원?)?|[일이삼사오육칠팔구십백천만]{1,6}\s?원?)?\s?(?:권|짜리)?\s?(?:을|를)?\s?(?:충전|선물|구매|구입|샀|삼(?![가-힣])|사서|사고|결제(?!\s?(?:금액|액)))/;
// V22.9.164 카카오 — 할인된 금액과 결제금액이 함께 든 말(재검토 고침 뒤 판정): K-R5 는 ‘할인된 금액·할인된 가격·할인가’ 를 낸 값으로 본다. 그런데 같은 말의 다른 금액에
// 낸 돈 표지(결제금액·결제액·실결제·최종 결제 …)가 붙어 있으면 두 금액을 모두 기록한 저장은 틀린 합이다 — ‘할인된 금액 3000원 결제금액 27000원’ 이 30,000원,
// ‘할인가 27000원 결제금액 27000원’(같은 금액)이 54,000원으로 저장됐다. 두 표지가 서로 다른 돈다운 금액 바로 앞(빈칸 하나까지)에 있고 두 금액이 모두 기록으로
// 읽혔을 때만(같은 금액이면 두 건) 할인 되묻기로 보낸다 — 해석기가 총액으로 뺀 꼴(‘할인가 27000원 총 결제 27000원’ 한 건)과 낸 돈 표지가 없는 꼴(‘할인된 금액 27000원
// 배송비 3000원’ 두 건)은 그대로다. 두 표지 모두 닫힌 목록이고, 낸 돈 표지 앞에 글자가 붙은 꼴(‘미결제금액’·‘선결제금액’·‘카드결제금액’)은 보지 않는다.
const KAKAO_GUARD_PAID_MARK_V229164 = /(?<![가-힣])(?:결제\s?금액|결제액|결제[한된]\s?금액|(?:실|실제|최종|총)\s?결제(?:\s?금액|액)?)\s?$/;
const KAKAO_GUARD_DISCOUNTED_MARK_V229164 = /(?:할인된\s?(?:금액|가격)|할인\s?가격|할인가)\s?$/;
// unit: 금액짜리·단가 말·금액 뒤 ‘씩’ 과 2 이상의 물건 수량이 함께 있을 때(‘4500원짜리 커피 2잔’·‘빵 3개 각 3500’). ‘각티슈’·‘각자’ 는 단가 말이 아니다.
// 사람 수와 1인당 값은 내 몫일 때가 많아(‘6명이랑 1인당 3만원 냄’) 내가 다 낸 말이나 금액 둘 이상이 함께 있을 때만 본다.
// ‘짜리’ 뒤 수량에는 ‘시간’ 을 넣지 않는다(‘6만원짜리 2시간 코스’ 는 한 건이다 — 시간 값은 ‘시간당’ 일 때만 본다).
const KAKAO_GUARD_QTY_ITEM_V229126 = "개(?!월)|잔|병|장|권|마리|줄|인분|판|봉|캔|통|벌|켤레|박스|세트";
const KAKAO_GUARD_QTY_UNIT_V229126 = `${KAKAO_GUARD_QTY_ITEM_V229126}|시간`;
const KAKAO_GUARD_QTY_V229126 = new RegExp(String.raw`(?:(?<!\d)(?:[2-9]|[1-9]\d{1,2})|(?<![가-힣])(?:두|세|네))\s?(?:${KAKAO_GUARD_QTY_UNIT_V229126})(?!당|째)|(?<![가-힣])(?:둘|셋|넷)(?:한테|에게|은|는|도|만|과|와)?(?![가-힣])`);
const KAKAO_GUARD_QTY_ALL_V229126 = new RegExp(KAKAO_GUARD_QTY_V229126.source, "g");
const KAKAO_GUARD_JJARI_QTY_V229126 = new RegExp(String.raw`^\s?(?:[가-힣A-Za-z]{1,10}\s)?(?:(?:[2-9]|[1-9]\d{1,2})\s?(?:${KAKAO_GUARD_QTY_ITEM_V229126})(?!당|째)|(?:두|세|네)\s?(?:${KAKAO_GUARD_QTY_ITEM_V229126})|(?:둘|셋|넷)(?![가-힣]))`);
// ‘한마리’ 는 ‘한마리에’ 이거나 바로 앞에 ‘2마리’ 같은 수량이 있을 때만 단가 말이다(‘치킨 한마리 18000’ 은 한 마리 값).
const KAKAO_GUARD_PER_WORD_V229126 = /(?:개당|장당|병당|잔당|마리당|판당|권당|시간당|한\s?개에|하나에|한\s?마리에|(?<=(?:[2-9]|두|세|네)\s?마리\s{0,2})한\s?마리|한\s?장에|(?<![가-힣])각(?:각)?)\s?(?=[\d일이삼사오육칠팔구십백천만억])/g;
const KAKAO_GUARD_PER_PERSON_V229126 = /(?:인당|명당|한\s?사람당|한\s?명당)\s?(?=[\d일이삼사오육칠팔구십백천만억])/g;
const KAKAO_GUARD_PEOPLE_V229126 = /(?<!\d)(?:[2-9]|[1-9]\d)\s?명|(?<![가-힣])(?:둘|셋|넷|다섯|여섯)이(?:서)?(?![가-힣])/;
const KAKAO_GUARD_PAID_ALL_V229126 = /(?:내가|제가)\s?(?:다|전부|혼자|냄|냈|결제|긁|계산|쏨|쐈)|(?<![가-힣])다\s?(?:냄|냈|결제|긁|계산|들어|받)|[xX×*]\s?\d{1,2}\s?명/;
// split: 나눠 낸 말 + 금액에 내 몫 금액과 다른 금액이 함께 있거나(‘6만원 n빵함 내꺼 15000’) 사람 수가 있을 때(‘18600 셋이 나눔’).
// 사람 수도 내 몫 말도 없는 ‘회식 n빵 23000’ 은 적은 금액이 내 몫이라 그대로 저장한다(말뭉치에서 맞게 저장되던 꼴).
// → V22.9.164 K10: 금액이 하나뿐이고 내 몫 표시가 없으면 묻는다(‘치킨 24000원 반띵’ 의 전액 저장 — 아래 lone).
// V22.9.141: 금액 바로 뒤의 ‘/ N명’(‘펜션 취소수수료 120000 / 4명’ — V22.9.139 는 120,000원을 저장하고 ‘4명’ 을 못 읽은 말로 알렸다)도 나눈 말이다.
// 앞 수는 금액 꼴만 본다(세 자리 이상·쉼표 자리·‘12만’) — 시각(‘예약 19:30 / 4명’)은 아니다(독립 검토 6: 첫 작업본은 ‘30 / 4명’ 을 나눈 말로 읽었다).
const KAKAO_GUARD_SPLIT_V229126 = /반띵|엔빵|[nN]빵|더치페이|더치(?=함|했|해|하|로)|뿜빠이|나눠\s?(?:냄|냈|내)|나눠서\s?냄|[nN]분의\s?1|1\s?\/\s?[nN](?![A-Za-z])|(?<![\d:.])(?:\d{1,3}(?:,\d{3})+|\d+\s?(?:천|만)|\d{3,})\s?원?\s?\/\s?(?:[2-9]|[1-9]\d)\s?명/;
// 맨 ‘나눠·나누어(서)’ 는 뒤에 금액·낸 말·내 몫 말이 오거나 줄이 끝날 때만, ‘나눔’ 은 줄 끝일 때만 본다(‘나눠 먹음’·‘나눠 주려고’ 는 음식·물건을 나눈 말).
const KAKAO_GUARD_SPLIT_SOFT_V229126 = /(?:나눠|나누어)(?:서)?(?=\s{0,2}(?:$|\n|[^\s가-힣]|내(?!일|용|려)|냄|냈|낸|제가|나는|난(?![가-힣])|계산|결제|부담|정산|송금|이체|입금|보냄|보냈|했|함|하기로))|나눔(?=\s{0,2}(?:$|\n|[^\s가-힣]))/;
const KAKAO_GUARD_HEADS_V229126 = /(?<!\d)(?:[2-9]|[1-9]\d)\s?명|(?<![가-힣])(?:둘|셋|넷|다섯|여섯)(?:이서|이)?(?![가-힣])|[가-힣](?:이랑|랑|하고)\s?(?:반띵|[nN]빵|엔빵|더치|나눔|나눠)/;
const KAKAO_GUARD_MINE_BEFORE_V229126 = /(?:^|[^가-힣])(?:내\s?(?:꺼|거|것|몫|부담)|나|난|내가|제\s?(?:꺼|거|것|몫)|저|전|제가)(?:은|는|이|가|만|도)?\s?$/;
const KAKAO_GUARD_MINE_AFTER_V229126 = /^원?\s?(?:내가|제가|내\s?(?:꺼|거|몫)|나|저)(?:\s?(?:냄|냈|낸|부담))?\s{0,2}(?:$|[^\s가-힣])/;
// total_items: ‘총·합계·토탈’ 바로 뒤 금액 + 글에 금액 셋 이상(‘총무한테 30000’·‘총각네 …’ 는 바로 뒤가 금액이 아니고, 메뉴 뒤 ‘떡볶이2’ 의 2 는 금액으로 세지 않는다).
// V22.9.167 K5(Q — 12-09 후보 재현): 합계 말에 합·총합·총액·총계·도합·소계를 더했다(‘김밥 3000 떡볶이 5000 소계 9000’ 이 셋째 기록 9,000원으로 저장됐다). 낱말 앞이 한글이
// 아니고 바로 뒤가 금액일 때만이라 이름 속 글자(‘합정역 택시 8000’·‘결합 상품 5000’)는 그대로다. 합이 맞는 합계 끝말을 해석기가 빼는 쪽은 W 갈래(V22.9.167 W3)다.
const KAKAO_GUARD_TOTAL_V229126 = /(?:^|[^가-힣])(?:총합|총액|총계|합계|도합|소계|토탈|총|합)\s?(?=[\d일이삼사오육칠팔구십백천만억])/g;
// V22.9.168 T2 보강: 합계를 뜻하는 낱말로만 된 메모(앞말 총·합계·최종·전체(+ 결제·청구) 또는 결제·청구 + 금액·액·가격·비용, 조사·맺음말 하나까지 — 닫힌 목록, 빈칸은 한 칸).
// 기록 둘 이상 가운데 이 메모가 있으면 총액 되묻기다(kakaoRecordGuardV229120 의 R1-9 판정 뒤). 앞말 없는 ‘금액·비용’, 제 낱말이 붙은 메모(‘주차 비용’·‘이자 금액’), 해석기가 결제수단을
// 떼어 ‘대금’ 만 남은 ‘카드 대금’, 내역의 한 몫인 ‘주문금액’·‘구매금액’·‘이용금액’(‘주문금액 25000 배달팁 3000’ = 두 건)은 아니다.
// V22.9.168 검토 R1-7: 앞말 없이 ‘청구’ 로 시작한 메모(‘청구금액’)는 이 목록이 아니다 — 따로 쓴 청구 건이다(‘어제 카드 청구금액 8000 오늘 택시 3000’ = 바탕처럼 두 건, 앞 판은
// 총액 되묻기였다). ‘총 청구금액’ 처럼 앞말이 있으면 그대로 합계다. 메모 전체가 맨 ‘금액’(+ 조사·맺음말 하나)인 꼴을 더한다(해석기가 ‘결제’ 를 떼어 ‘결제 금액 8000’ 의 메모가
// ‘금액’ 만 남는다 — 앞 판은 ‘커피 3000 빵 5000 결제 금액 8000’ 을 세 건 16,000원으로 저장했다). 앞말 없는 ‘비용·가격’ 은 그대로 아니다(‘주차 비용’ 처럼 제 낱말이 붙는 말이다).
const KAKAO_GUARD_TOTAL_ONLY_MEMO_V229168 = /^(?:(?:(?:총|합계|최종|전체)\s?(?:(?:결제|청구)\s?)?|결제\s?)(?:금액|액|가격|비용)|금액)(?:은|는|이|가|을|를|도)?(?:\s?(?:이야|이에요|예요|입니다|이다|임|요))?$/;
// V22.9.168 검토 R1-7: 메모와 조각 원문(row.raw_text) 두 쪽을 본다. 메모는 끝의 그림 글자·문장부호·ㅋㅎ 줄을 뗀 뒤 보고(‘총 금액 8000원 🙂’ 의 메모 ‘총 금액 🙂’ — 앞 판은 세 건),
// 원문은 금액(숫자 + 단위·원, 따로 선 한글 수 + 원)을 떼고 같은 다듬기를 한 뒤 본다(해석기가 메모를 다듬다 ‘결제’ 를 떼거나 바꾼 꼴). 넓게 읽지 않고 저장하지 않는 쪽이다.
const KAKAO_GUARD_TOTAL_ONLY_AMOUNT_V229168 = /\d[\d,.]*\s?(?:[십백천만억]\s?)*원?|(?<![가-힣])[일이삼사오육칠팔구십백천만억]+원(?![가-힣])/g;
// 판정 시간(V22.9.168 검토 R1-7): 위 꼴은 ‘액·격·용’ 가운데 한 글자를 꼭 품는다(금액·액·가격·비용). 다듬기와 금액 떼기는 글자를 지우거나 빈칸·반각으로만 바꾸므로 이 글자가
// 없는 메모·원문은 다듬지 않고 넘긴다(결과는 같다 — 여러 줄 글의 행마다 다듬기를 두 번 하지 않게).
const KAKAO_GUARD_TOTAL_ONLY_HINT_V229168 = /[액격용]/;
function kakaoGuardTotalOnlyRowV229168(row) {
  const look = (value) => KAKAO_GUARD_TOTAL_ONLY_HINT_V229168.test(value) && KAKAO_GUARD_TOTAL_ONLY_MEMO_V229168.test(kakaoGuardTrimTailV229120(kakaoGuardNormV229120(value)).trim());
  const raw = String(row?.raw_text || "");
  return look(String(row?.memo || "")) || (KAKAO_GUARD_TOTAL_ONLY_HINT_V229168.test(raw) && look(raw.replace(KAKAO_GUARD_TOTAL_ONLY_AMOUNT_V229168, " ")));
}
// V22.9.168 검토 R1-7 보강(통합): 앞말 없는 ‘청구금액·청구액’ 은 그 기록의 금액이 나머지 기록의 합과 같을 때만 합계로 본다. R1-7 이 이 말을 위 목록에서 빼 따로 쓴 청구 건
// (‘어제 카드 청구금액 8000 오늘 택시 3000’ = 두 건)은 바탕처럼 두 건이 됐지만, 합이 맞는 ‘커피 3000 빵 5000 청구금액 8000’ 도 운영처럼 세 건 16,000원(합계가 한 건 더)으로
// 돌아갔다 — 합이 같으면 같은 총액 되묻기다. 합을 먼저 견줘 맞을 때만 낱말을 본다.
// V22.9.168 검토 R2-6(Codex 재검토): (a) ‘청구 비용·청구비용·청구 가격’ 도 같은 꼴이다 — 예전에는 ‘커피 3000원 빵 5000원 청구 비용 8000원’ 이 세 건 16,000원(합계가 한 건 더)으로
// 저장됐다(운영도 같음 — 776abb9d 는 총액 되묻기). (b) 기록들의 날짜가 서로 다르면 합이 맞아도 합계로 보지 않는다 — ‘어제 카드 청구금액 8000 오늘 택시 8000’ 은 어제 청구 8,000원·
// 오늘 택시 8,000원 두 건이다(운영 그대로 — cdb88ef0 은 총액 되묻기로 둘 다 막았다). 합이 맞을 때만이라는 조건은 그대로다(‘커피 3000 빵 5000 청구 비용 9000’ = 세 건, 운영 그대로).
const KAKAO_GUARD_BILL_ONLY_MEMO_V229168 = /^청구\s?(?:금액|액|비용|가격)(?:은|는|이|가|을|를|도)?(?:\s?(?:이야|이에요|예요|입니다|이다|임|요))?$/;
function kakaoGuardBillTotalV229168(rows) {
  const day = String(rows[0]?.transaction_date || "");
  if (rows.some((row) => String(row?.transaction_date || "") !== day)) return false;
  const total = rows.reduce((acc, row) => acc + (Number(row?.amount) || 0), 0);
  const look = (value) => KAKAO_GUARD_TOTAL_ONLY_HINT_V229168.test(value) && KAKAO_GUARD_BILL_ONLY_MEMO_V229168.test(kakaoGuardTrimTailV229120(kakaoGuardNormV229120(value)).trim());
  return rows.some((row) => {
    if (Number(row?.amount) * 2 !== total) return false;
    const raw = String(row?.raw_text || "");
    return look(String(row?.memo || "")) || (KAKAO_GUARD_TOTAL_ONLY_HINT_V229168.test(raw) && look(raw.replace(KAKAO_GUARD_TOTAL_ONLY_AMOUNT_V229168, " ")));
  });
}
// multi_date: 적힌 날이 둘 이상인데 어느 기록의 날에도 없는 날이 있으면(줄마다 다른 ‘N일’ 이 첫 날로 저장되던 알려진 한계) 되묻는다.
// ‘3일 동안’·‘7일 체험권’·‘2박3일’·‘1일 1식’ 처럼 기간·되풀이를 말하는 ‘N일’ 과 세는 말이 바로 붙은 분수(‘1/2판’·‘1/4조각’)는 날로 세지 않는다.
const KAKAO_GUARD_DAY_MENTION_V229126 = /(?<!\d)\d{1,2}\s?월\s?(\d{1,2})\s?일|(?<![\d/.])\d{1,2}\/(\d{1,2})(?![\d/]|판|조각|쪽|컵|공기|인분|개|잔|병|근|통|봉|팩|토막|줄|등분)|(?<![\d월/.~\-]|박\s?|박)(\d{1,2})\s?일(?!\s?(?:전|후|간|동안|치|분|째|마다|장|권|부터|까지|씩|이상|넘게|정도|쯤|간격|~|연속|짜리|코스|과정|복용|이용권|체험권|자유이용권|패스|정기권|사용권|\d{1,2}\s?(?:식|회|번|알|포|봉|잔|끼)))/g;
// type_conflict: 기록이 모두 한 구분인데 말에는 반대쪽 돈 움직임 말만 있을 때. ‘입금 완료·입금했’ 은 낸 돈이고(말뭉치 다섯 문장 모두 지출) ‘보냄·보냈다’ 는 받은 돈일 때가 있어 뺀다.
// 같은 쪽 말은 되묻기를 줄이는 쪽이라 넓게 보고, 앞에 ‘지출·수입’ 을 붙인 말은 보지 않는다(답의 단추가 보내는 말이 다시 막히지 않게).
const KAKAO_GUARD_ARRIVE_V229126 = /입금\s?(?:됨|됐|됬|되었)|(?<!(?<!계좌|통장)(?:에|에서|으로|로)\s?)들어(?:왔|옴)|팔았|환불\s?받(?!으러|으려|을|기|아야|으면|는)|환불\s?됨|환불\s?완료|환급\s?받(?!으러|으려|을|기|아야|으면|는)|취소\s?금액|배당금|벌었/g;
const KAKAO_GUARD_ARRIVE_REASON_V229126 = /^(?:길래|으니|으면|더니|어서|아서|[은는]?\s?(?:돈|거|걸|것)\s?(?:으로|로)|[은는]?\s?김에)/;
const KAKAO_GUARD_SPEND_V229126 = /결제\s?(?:함|했|완료)|샀(?:다|어|음)|(?<![가-힣])산\s?거|구매\s?(?:함|했)|시킴|시켰|(?<!보)냈(?:다|어|음)|지름|질렀|긁음|긁었|나감|나갔|썼(?:다|어|음)/g;
const KAKAO_GUARD_SPEND_MORE_V229126 = /입금\s?(?:했|함|완료)|송금\s?(?:했|함)|이체\s?(?:했|함)|주문\s?(?:했|함)|구입|(?<![가-힣])사서|(?<![가-힣])사고|사\s?먹|시켜|결제\s?(?:하고|해서)|긁고|질러|(?<!보)내고|(?<!보)내서|쓰고|써서|배송비|택배비|착불|설치비|배달비|배달팁/g;
const KAKAO_GUARD_ARRIVE_MORE_V229126 = /입금(?!\s?(?:했|함|완료))|들어오|들어와|들어온|정산\s?받|돌려\s?받|받(?:은|고|아서|았|음)|보내\s?(?:줌|줬|주셨|주심)|주셨|주심/g;
const KAKAO_GUARD_EXPLICIT_TYPE_V229126 = /^(?:지출|수입)(?=\s|[:：]|$)/;
// 3차 A: 낸 말의 맺는 꼴(‘냈어’·‘이체함’·‘보냄’·‘삼’). ‘산 책’ 같은 꾸밈꼴, ‘결제 취소’ 같은 이름씨, ‘냈는데’ 같은 이음꼴은 아니다.
const KAKAO_GUARD_SPEND_FINAL_V229126 = /(?:결제\s?(?:함|완료|했(?:다|어|음|습니다|지|네))|구매\s?(?:함|했(?:다|어|음|습니다|지|네))|(?:이체|송금)\s?(?:함|했(?:다|어|음|습니다|지|네))|보냄|(?<!꺼|빼)냈(?:다|어|음|습니다|지|네)|샀(?:다|어|음|습니다|지|네)|시킴|시켰(?:다|어|음|습니다|지|네)|썼(?:다|어|음|습니다|지|네)|긁음|긁었(?:다|어|음|습니다|지|네)|냄|(?<![홍인수산해고백흑미장])삼(?!\s?[\d십백천만])|(?<!말)씀)요?(?![가-힣])/g;
// 금액과 낸 말 사이에 올 수 있는 말(원·을·를·빈칸, 결제 수단 낱말 둘까지). ‘(민수가 보냄)’ 처럼 다른 사람이 낸 말은 금액에 붙지 않는다.
const KAKAO_GUARD_SPEND_GAP_V229126 = /^원?\s{0,2}(?:을|를)?\s{0,2}(?:(?:현금|카드|계좌|계좌이체|체크카드|신용카드|일시불|바로|그냥|전부|다)\s?(?:으로|로)?\s{0,2}){0,2}$/;
// 3차 B: 금액 바로 뒤(원·을·를·빈칸만 사이에 둠)의 반대쪽 말. ‘이체됨·송금받음’ 은 들어온 말, ‘들어오면·환불 안 됨’ 은 아직·아닌 말이라 뺀다.
// 5차(독립 검토): ‘들어오는 길에·들어오던 길에·들어오다가’ 는 돈이 아니라 사람이 들어오는 말이다(‘택시 15000 들어오는 길에 편의점 3500’ 은 지출 둘이다).
// 이름씨로 이어지는 결제(‘보험금 30만원 결제계좌로 들어옴’)는 낸 말의 끝말은 그대로 두고 KAKAO_GUARD_PAY_NOUN_V229126 의 꼴에 맞을 때만 예외로 본다.
const KAKAO_GUARD_SPEND_CORE_V229126 = String.raw`(?:결제(?!\s{0,2}(?:취소|안|못|예정|할|해야|하면|하려|받|들어))|사\s?먹|샀|삼(?![가-힣])|썼|씀|(?<!보)냈|냄|시킴|시켰|긁|(?:이체|송금)(?!\s{0,2}(?:받|됨|됐|되|예정|할|해야|하면|하려|취소|안|못))|보냄|보냈|나갔|나감)`;
const KAKAO_GUARD_ARRIVE_CORE_V229126 = String.raw`(?:받(?:음|았|고|아서|은)|(?:돌려|정산)\s?받(?!을|기로|아야)|들어(?:옴|왔|와|오(?!면|려|기로|다가|[는던]\s?(?:길|도중)))|입금\s?(?:됨|됐|되었)|(?:환불|환급)(?!\s{0,2}(?:안|못|불가|요청|신청|예정|해야))|벌었|벌고|지급\s?(?:됨|됐|되었))`;
const KAKAO_GUARD_AFTER_SPEND_V229126 = new RegExp(String.raw`^원?\s{0,2}(?:을|를)?\s{0,2}` + KAKAO_GUARD_SPEND_CORE_V229126);
const KAKAO_GUARD_AFTER_ARRIVE_V229126 = new RegExp(String.raw`^원?\s{0,2}(?:을|를|이|가)?\s{0,2}` + KAKAO_GUARD_ARRIVE_CORE_V229126);
// 4차: 기록마다 붙은 말을 볼 때는 ‘2만원은 받았고’·‘5000원도 냄’ 처럼 은·는·도 도 사이에 둔다.
const KAKAO_GUARD_ROW_SPEND_V229126 = new RegExp(String.raw`^원?\s{0,2}(?:을|를|은|는|도)?\s{0,2}` + KAKAO_GUARD_SPEND_CORE_V229126);
const KAKAO_GUARD_ROW_ARRIVE_V229126 = new RegExp(String.raw`^원?\s{0,2}(?:을|를|은|는|도|이|가)?\s{0,2}` + KAKAO_GUARD_ARRIVE_CORE_V229126);
const KAKAO_GUARD_TAKE_V229126 = /^원?\s{0,2}(?:을|를|은|는|도|이|가)?\s{0,2}받/;
// 3차 A·B: 보낸 말(보냄·이체·송금)의 금액 바로 앞이 남이 주어인 말(‘친구가 3만원 보냄’ — 내가 보낸 돈이 아니다), 받은 것이 서비스인 말(‘네일 6만원 받고’ — 들어온 돈이 아니다).
// 주어 꼴은 ‘떡볶이’ 같은 낱말 끝도 잡으므로 보낸 말에만 쓴다.
const KAKAO_GUARD_SEND_V229126 = /^원?\s{0,2}(?:을|를|은|는|도)?\s{0,2}(?:보냄|보냈|이체|송금)/;
const KAKAO_GUARD_OTHER_SUBJECT_V229126 = /(?:[가-힣](?:가|이)|께서|에서)\s{0,2}$/;
const KAKAO_GUARD_SERVICE_WORDS_V229126 = "마사지|네일|관리|시술|치료|진료|검사|수업|레슨|상담|커트|컷|펌|염색|케어|교육|수리|점검|강습|세차|주사|체험|강의|과외|진찰|왁싱|헤어|미용|이발|세신|스파|서비스";
const KAKAO_GUARD_SERVICE_V229126 = new RegExp(`(?:${KAKAO_GUARD_SERVICE_WORDS_V229126})\\D{0,4}$`);
// 4차(기록마다): 받은 것이 서비스인 말은 금액 앞 마디 어디에 있어도 보고(‘네일 젤 연장 6만원 받음’), 서비스 낱말도 조금 넓힌다.
const KAKAO_GUARD_SERVICE_ANY_V229126 = new RegExp(`${KAKAO_GUARD_SERVICE_WORDS_V229126}|연장|스케일링|검진|필라테스|요가|피티|PT|레이저|타투|문신|교정|피부|두피|속눈썹|반영구|태닝`, "i");
// 4차(기록마다): 붙은 말 뒤 같은 마디에 되돌린 말이 오면(‘89000원 샀다가 환불받음’·‘5만원 받은 거 갚음’) 그 기록은 되돌린 몫이라 세지 않는다.
const KAKAO_GUARD_UNDO_V229126 = /환불|환급|취소|반품|캔슬|정산|돌려\s?(?:받|줌|줬|주|드)|반납|갚|다시|도로/;
// 4차(기록마다): 보낸 말의 금액 앞 마디에 남이 주어·보낸 쪽인 말(‘엄마가 용돈 5만원 보냈음’·‘회사에서 … 이체함’)이 있으면 세지 않는다.
const KAKAO_GUARD_SENDER_V229126 = /(?:[가-힣](?:가|이)|께서|에서|한테서|에게서|로부터)(?=\s|$)/;
// 5·8~11차(독립 검토): 금액에 붙은 ‘결제일’(일시불 아님)·‘결제계좌/통장/수단’ 에 ‘들어옴·들어왔다’ 가 바로 이어져 글이 맺어지면 그 결제는 이름씨다
// (‘캐시백 3000원 결제일에 들어옴’·‘보험금 30만원 결제계좌로 들어옴’·‘… 결제계좌에 자동이체로 들어옴’·‘… 결제수단 토스로 들어옴’). 토씨, 들어온 길 한 낱말(‘…로’)만 사이에 둔다.
// 풀이말인 결제(‘결제했는데 캐시백 들어옴’), 다른 주어의 말(‘결제일이라 월급 들어오자마자 빠짐’·‘결제계좌에서 빠지고 이자 들어옴’), 내가 넣은 돈일 수 있는 ‘… 입금됨’,
// 때마다·앞으로의 말(‘결제일쯤 들어옴’·‘결제일 전에 들어옴’·‘결제일에 들어왔으면’)은 그대로 낸 말이다.
const KAKAO_GUARD_PAY_NOUN_V229126 = /^원?\s{0,2}(?:을|를|은|는|도)?\s{0,2}결제\s?(?:일(?!시불)\s?(?:에|날|날에|당일|당일에)?|(?:계좌|통장|수단)\s?(?:으로|로|에)?\s?(?:[가-힣A-Za-z]{1,6}(?:으로|로)\s?)?)\s?(?:(?:딱|바로|미리)\s?)?들어(?:옴|왔(?:다|어|음|습니다|네)?)요?(?![가-힣])/;
// 12·13차(독립 검토): 금액 바로 앞 낱말(토씨를 뗀 것)이 들어온 돈의 이름이거나 받은 말일 때만 그 예외를 쓴다. ‘넷플릭스 17000원 결제일에 들어옴’(청구)·‘생활비 50만원 결제계좌에 … 들어옴’(내 계좌 사이),
// ‘카드대금·대출이자 … 결제일에 들어옴’, 앞 마디의 낱말만 있는 ‘월급 들어옴 넷플릭스 17000원 결제일에 들어옴’ 은 아니다.
// 14차(독립 검토): 홀로 쓴 ‘이자’ 는 앞 낱말이 예금·적금·통장·은행일 때만(‘대출 이자·할부 이자’ 는 내는 돈이다). ‘받음’ 은 같은 마디에 그 돈의 이름이 함께 있을 때만
// (‘모임비 정산 받음 3만원 …’ — 앞 금액에 붙은 ‘… 10만원 받음 17000원 결제일에 들어옴’ 의 ‘받음’ 은 앞 기록의 말이다).
const KAKAO_GUARD_PAY_INCOME_V229126 = /^(?:캐시백|페이백|환급금?|환불금?|보험금|(?:예금|적금|통장|은행)이자|배당금?|월급|급여|알바비|수당|보너스|상여금?|성과급|인센티브|용돈|세뱃돈|정산금?|지원금|장학금|상금|리워드|적립금|포인트)$/;
function kakaoGuardPayIncomeV229126(lead) {
  const words = kakaoGuardWordsV229120(lead).map(({ core }) => core.replace(/(?:을|를|은|는|이|가|도)$/, "")).filter((word, i) => word && !(i === 0 && word === "원"));
  if (!words.length) return false;
  const last = words[words.length - 1];
  if (KAKAO_GUARD_PAY_INCOME_V229126.test(last)) return true;
  if (last === "이자") return words.length > 1 && /^(?:예금|적금|통장|은행)$/.test(words[words.length - 2]);
  return /^(?:받음|받았음|받았어|받았다)$/.test(last) && words.length > 1 && KAKAO_GUARD_PAY_INCOME_V229126.test(words[words.length - 2]);
}
// 3차 C: 정말 두 자리 원인 일이 흔한 말(봉투값·이자) 바로 뒤의 수.
const KAKAO_GUARD_SMALL_FEE_V229126 = /(?:봉투|비닐|쇼핑백|종이백|이자)(?:값|비)?\s{0,2}$/;
// ‘들어왔·들어옴·벌었’ 은 같은 줄 앞 24자 안에 금액이나 돈 말이 있을 때만 들어온 돈 말로 센다(‘택시 타고 들어옴’·‘20분 벌었다’ 는 아니다).
const KAKAO_GUARD_ARRIVE_LOOSE_V229126 = /^(?:들어(?:왔|옴)|벌었)$/;
const KAKAO_GUARD_MONEY_NEAR_V229126 = /\d{3}|\d\s?[원천만억]|[일이삼사오육칠팔구십백천만]\s?원|돈|월급|용돈|수당|급여|보너스|성과급|인센티브|이자|배당|환불|환급|청구|정산|입금|실손|월세|캐시백|[가-힣]금(?<!지금|방금|조금|소금)|[가-힣]비(?<!준비|장비)|[가-힣]료(?<!재료|음료|동료|무료|자료|완료|종료)/;
// 카드 승인 문자 표식(nlu/transaction-parser.js readCardApprovalSmsV229122 의 marked 와 같은 기준).
const KAKAO_GUARD_SMS_MARK_V229126 = /(?:누적|잔액|잔여\s{0,2}한도)\s{0,2}:?\s{0,2}[\d,]+/;
// 4차: kakaoGuardNormV229120 과 글자 자리가 같고 줄바꿈이 든 빈칸만 ‘\n’ 으로 남긴 글. 줄마다 다른 기록이라 붙은 말을 다음 줄에서 찾지 않으려고 쓴다.
function kakaoGuardNormLinesV229126(text) {
  const s = String(text || "").replace(KAKAO_GUARD_ZERO_WIDTH_V229120, "")
    .replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  // 빈칸 줄은 한 번 훑어 한 칸으로 줄인다(이 구역 정규식의 빈칸 되풀이에는 상한을 둔다). 앞뒤 빈칸은 trim 처럼 버린다.
  let out = "";
  let gap = "";
  for (const ch of s) {
    if (/\s/.test(ch)) { gap = ch === "\n" || gap === "\n" ? "\n" : " "; continue; }
    if (gap && out) out += gap;
    gap = "";
    out += ch;
  }
  return out;
}
// 돈다운 금액 묶음(바로 붙은 ‘1만 2천’ 은 한 묶음)을 값별로 모은다. 기록 금액과 값이 같은 묶음이 하나뿐일 때만 그 기록의 금액 자리로 본다.
function kakaoGuardAmountGroupsV229126(t, spans) {
  const groups = [];
  const byValue = new Map();
  for (let k = 0; k < spans.length; k += 1) {
    if (!spans[k].like || (k > 0 && spans[k - 1].like && kakaoGuardJoinedV229126(t, spans[k - 1], spans[k]))) continue;
    let last = k;
    while (last + 1 < spans.length && spans[last + 1].like && kakaoGuardJoinedV229126(t, spans[last], spans[last + 1])) last += 1;
    const group = { at: groups.length, value: kakaoGuardSpanValueV229126(t, spans, k), start: spans[k].start, end: spans[last].end };
    groups.push(group);
    if (!Number.isFinite(group.value)) continue;
    if (!byValue.has(group.value)) byValue.set(group.value, []);
    byValue.get(group.value).push(group);
  }
  return { groups, only: (amount) => { const found = byValue.get(Number(amount)); return found && found.length === 1 ? found[0] : null; } };
}
// 금액 묶음의 앞 마디(같은 줄, 앞 금액 끝부터·20자 안)와 뒤 마디(같은 줄, 다음 금액 앞까지·30자 안). lines 는 글자 자리가 t 와 같은 글이다.
function kakaoGuardClauseV229126(lines, groups, g) {
  const before = lines.slice(Math.max(g.at > 0 ? groups[g.at - 1].end : 0, g.start - 20), g.start);
  return { lead: before.slice(before.lastIndexOf("\n") + 1), rest: lines.slice(g.end, Math.min(g.at + 1 < groups.length ? groups[g.at + 1].start : lines.length, g.end + 30)).split("\n")[0] };
}
// 금액 바로 뒤의 반대쪽 말 m(뒤 마디 rest 의 처음에서 맞은 것)을 세지 않는 경우.
// 기록마다 시험(4차, strict 아님): 되돌린 말이 같은 마디에 뒤따른다, 받은 것이 서비스다(앞 마디에 서비스 낱말), 결제일 뒤에 들어온 말이 온다(결제가 이름씨),
//  보낸 쪽이 남이다(앞 마디에 주어·보낸 쪽), 홀로 쓴 ‘이체·송금’(‘팔아서 100만원 이체’ — 누가 보냈는지 모르므로 ‘이체함·송금했’ 처럼 맺을 때만 센다).
// 3차 B(strict, 5~11차): 4차 예외를 그대로 옮기면 B 가 잡아 온 틀린 저장을 놓친다(독립 검토 여섯 번). 끝까지 못박은 꼴 둘만 둔다 — 그 밖은 4차처럼 되묻는다.
//  지출 기록의 받은 말: 받은 것이 서비스일 때(kakaoGuardServiceStrictV229126 — 앞 마디가 시술 낱말·횟수·때 말뿐).
//  수입 기록의 낸 말: 금액에 붙은 ‘결제일·결제계좌’ 에 들어온 말이 바로 이어지고(KAKAO_GUARD_PAY_NOUN_V229126) 금액 앞 마디에 들어온 돈의 이름(캐시백·이자·보험금 …)이 있을 때.
//  되돌린 말(‘샀다가 환불받음’·‘받은 거 갚음’)과 보낸 쪽(‘친구가 밥값 3만원 보냄’)은 B 에서 더 보지 않는다 — 넣어 봤지만 꼴을 닫지 못했다
//  (‘환불했는데 아직 안 들어옴’·‘이체해서 갚음’·‘아이가 다니는 학원 30만원 이체함’). 3차의 금액 바로 앞 예외만 남는다.
function kakaoGuardFlipExceptV229126(type, lead, rest, m, strict = false) {
  const after = rest.slice(m[0].length);
  if (strict) {
    if (type === "expense") return KAKAO_GUARD_TAKE_V229126.test(rest) && kakaoGuardServiceStrictV229126(lead);
    return KAKAO_GUARD_PAY_NOUN_V229126.test(rest) && kakaoGuardPayIncomeV229126(lead);
  }
  if (KAKAO_GUARD_UNDO_V229126.test(after)) return true;
  if (type === "expense") return KAKAO_GUARD_TAKE_V229126.test(rest) && KAKAO_GUARD_SERVICE_ANY_V229126.test(lead);
  if (KAKAO_GUARD_PAY_NOUN_V229126.test(rest) && kakaoGuardPayIncomeV229126(lead)) return true;
  if (!KAKAO_GUARD_SEND_V229126.test(rest)) return false;
  return KAKAO_GUARD_SENDER_V229126.test(lead) || (/(?:이체|송금)$/.test(m[0]) && !/^\s?(?:함|했)/.test(after));
}
// 4차: 여러 건의 기록마다, 그 금액 자리 바로 뒤(같은 줄) 말이 기록 구분과 반대인지 본다(‘알바비 40만원 받았다 … 운동화 32000원 샀다’ 가 지출·수입으로 뒤바뀐 꼴).
// 금액 자리가 없거나 바로 뒤에 말이 없으면 정하지 않는다. 예외는 3차 B 와 같고, 마디(앞 금액·줄 처음부터 다음 금액·줄 끝까지)를 넓혀 본다.
function kakaoGuardRowFlipV229126(t, spans, rows, lines) {
  if (lines.length !== t.length) return false;
  const { groups, only } = kakaoGuardAmountGroupsV229126(t, spans);
  return rows.some((row) => {
    const g = only(row.amount);
    const sense = row.type === "expense" ? KAKAO_GUARD_ROW_ARRIVE_V229126 : row.type === "income" ? KAKAO_GUARD_ROW_SPEND_V229126 : null;
    if (!g || !sense) return false;
    const { lead, rest } = kakaoGuardClauseV229126(lines, groups, g);
    const m = rest.match(sense);
    return !!m && !kakaoGuardFlipExceptV229126(row.type, lead, rest, m);
  });
}
// 4차 E: 지출 한 건인데 남(사람·곳)이 주어로 돈을 준 말이 마지막에 오는 글(‘엄마가 용돈 5만원 주심’·‘회사에서 출장비 20만원 입금해줌’)은 들어온 돈일 수 있다.
// 준 말은 맺는 꼴만 보고, 내가 주어·받는 쪽 표시(‘동생한테’·‘엄마께’)·드린 말이 있거나, 준 사람과 준 말 사이에 이음꼴(‘급하다고 해서’)·뒤에 낸 말이 오면 보지 않는다.
const KAKAO_GUARD_GIVE_V229126 = /(?:갚(?:았|음)|(?<![가-힣])(?:주심|주셨|줬|줌)|(?:쥐어|보내|넣어|돌려|쏴|(?:송금|입금|이체)\s?해)\s?(?:주심|주셨|줬|줌)|입금\s?함)(?:다|어|음|습니다|네)?요?(?![가-힣])/g;
const KAKAO_GUARD_GIVER_V229126 = /(?:엄마|아빠|어머니|아버지|어머님|아버님|부모님|할머니|할아버지|이모|고모|삼촌|숙모|이모부|고모부|큰아빠|작은아빠|큰엄마|작은엄마|누나|언니|오빠|형|형님|동생|남편|아내|와이프|신랑|남친|여친|남자친구|여자친구|애인|친구|선배|후배|동기|동료|사장님|사장|대표님|팀장님|부장님|과장님|교수님|선생님|사촌|조카|아들|딸|시어머니|시아버지|장모님|장인어른|지인|세입자|집주인|고객|손님|거래처|회사|학교|정부|나라|구청|시청|주민센터|보험사|은행|카드사|공단|교회)(?:이|가|께서|에서)(?![가-힣])/g;
// 6~9차(독립 검토): 3차 B 가 쓰는 좁은 예외(끝까지 못박은 마디 꼴 — 낱말은 막는 목록이 아니라 허용 목록으로 본다).
//  서비스: 앞 마디에서 처음 나오는 서비스 낱말(받는 것이 돈일 수 없는 몸·미용·진료 낱말, 낱말 처음에서 시작하고 뒤에 한글이 붙지 않음 — ‘치료비·관리사무소·근무연장’ 아님)부터
//  금액까지의 낱말이 모두 시술 낱말이거나 횟수다(‘속눈썹 연장 5만원’·‘네일 젤 연장 6만원’·‘피부 관리 10회권 30만원’). 다른 낱말이 하나라도 끼면
//  (‘속눈썹 모델 3만원 받고’·‘스케일링 보험금 5만원 받고’·‘네일 받고 엄마한테 용돈 5만원 받음’) 받은 것은 돈일 수 있다. 그 서비스 낱말 앞도 같은 낱말이거나 때 말뿐이어야 한다
//  (‘근무 연장 3만원 받고’·‘원고 교정 10만원 받고’ 는 내가 일하고 받은 돈이다).
//  ‘과외·레슨·상담·요가·필라테스·PT·수업’ 처럼 가르치고 돈을 받는 쪽일 수도 있는 낱말과 붙여 쓴 꼴(‘피부관리’)은 3차의 금액 바로 앞 예외에만 있다(없으면 되묻는다).
//  ‘연장·관리·케어’ 와 횟수·부위 낱말은 뜻을 정하지 못한다(‘오늘 연장 3만원 받고’·‘2시간 케어 3만원 받고’ 는 내가 일한 것일 수 있다) — 홀로 서비스인 낱말(속눈썹·네일·피부·스케일링 …)이
//  앞 마디에 하나는 있어야 한다. 진료 낱말(치료·진료·검진·주사)은 보험금을 받은 글과 갈려서(‘도수 치료 10회 30만원 받고’) 넣지 않는다 — 3차의 금액 바로 앞 예외에만 있다.
const KAKAO_GUARD_SERVICE_CORE_V229126 = "마사지|네일|시술|커트|컷|펌|염색|왁싱|헤어|미용|이발|세신|스파|스케일링|레이저|타투|문신|피부|두피|속눈썹|반영구|태닝";
const KAKAO_GUARD_SERVICE_STRICT_V229126 = new RegExp(`^(?:${KAKAO_GUARD_SERVICE_CORE_V229126})$`);
const KAKAO_GUARD_SERVICE_PART_V229126 = new RegExp(String.raw`^(?:${KAKAO_GUARD_SERVICE_CORE_V229126}|관리|케어|연장|젤|아트|기본|풀|세트|코스|패키지|이용권|회원권|정기권|클리닉|트리트먼트|전신|얼굴|발|손|등|다리|어깨|목|허리|제거|리터치|리프팅|도수|물리|한방|침|부항|추나|수액|영양|손톱|발톱|눈썹|뿌리|매직|볼륨|각질|아로마|타이|스포츠|림프|경락|필링|\d{1,3}(?:회권|회|분|시간|개월|주|번|차))$`);
const KAKAO_GUARD_SERVICE_WHEN_V229126 = /^(?:오늘|어제|그제|아까|방금|오전에|오후에|아침에|점심에|저녁에|주말에)$/;
function kakaoGuardServiceStrictV229126(lead) {
  // 앞 마디는 앞 금액의 끝에서 시작하므로 맨 앞의 ‘원’ 한 낱말은 넘긴다.
  const words = kakaoGuardWordsV229120(lead).filter(({ core }, i) => !(i === 0 && core === "원"));
  if (!words.length || words.length > 6) return false;
  return words.every(({ core }) => KAKAO_GUARD_SERVICE_PART_V229126.test(core) || KAKAO_GUARD_SERVICE_WHEN_V229126.test(core)) && words.some(({ core }) => KAKAO_GUARD_SERVICE_STRICT_V229126.test(core));
}
const KAKAO_GUARD_SELF_V229126 = /(?<![가-힣])(?:내가|제가|나는|난|저는|나도|저도|우리가|저희가)(?![가-힣])/;
const KAKAO_GUARD_TO_V229126 = /(?:한테|에게|께)(?!서)/g;
const KAKAO_GUARD_HUMBLE_V229126 = /드림|드렸|드려|드릴/;
// 준 사람과 준 말 사이에 다른 풀이말(이음꼴·맺는 꼴)이 끼면 준 사람이 그 풀이말의 주어일 수 있어(‘조카가 세배함 세뱃돈 5만원 줌’) 보지 않는다.
// 다만 시키는 말(‘밥값 하라고’)은 넘기고, 높임 꼴(‘주심·주셨’)은 내가 한 일이 아니므로 사이 말을 보지 않는다. ‘빌려준·주신’ 이 끼면 준 사람이 앞서 준 돈을 내가 갚는 글이다.
const KAKAO_GUARD_LINK_V229126 = /(?:서|고|며|면|니|는데|은데|지만|자|도록|러|라|다가|해도|어도|아도|길래|더니|함|음|됨|임|다|요)$/;
const KAKAO_GUARD_GAVE_BEFORE_V229126 = /(?:준|주신|줬던|주던)$/;
// 5·9·10차: 준 사람이 나 대신 낸 돈을 내가 갚는 글(‘남친이 내 택시비 내줬던거 갚음’·‘언니가 내 폰 요금 대신 낸 거 갚음’)도 묻지 않는다 — 맺는 말이 ‘갚음·갚았’ 일 때만.
// ‘내줬던·사줬던·빌려줬던’ 은 나에게 해 준 일이다. 띄어 쓴 ‘대신 낸/산/계산한’ 은 누가 낸 것인지 갈리므로(‘친구가 대신 낸 밥값 3만원 갚음’) 앞에 ‘내·제’ 가 있을 때만 본다.
// ‘… 병원비 낸 거 5만원 돌려줌’·‘… 계산한 밥값 반 보내줌’ 처럼 준 사람이 돌려주거나 보내는 말이면 4차처럼 묻는다. 나에게서 가져간 꼴(‘빌려간·빌렸던’)도 그대로 묻는다.
const KAKAO_GUARD_PAID_FOR_ME_V229126 = /(?:내|사|빌려|꿔)\s?(?:준|줬던|주던|주신|주셨던)(?:거|걸|것|게|건|돈)?(?:을|를|은|는|도)?$/;
const KAKAO_GUARD_PAID_INSTEAD_V229126 = /^대신\s?(?:낸|냈던|산|샀던|계산한|결제한)(?:거|걸|것|게|건|돈)?(?:을|를|은|는|도)?$/;
// 5~12차(독립 검토): 금액이 준 말 뒤에 있을 때 묻지 않는 꼴은 하나다 — 맺는 말이 물건도 줄 수 있는 ‘줌·주심·넣어주심·보내줌’ 꼴이고(갚음·송금해줌·입금해줌·돌려줌 처럼 돈이 오가는 말이 아니다),
// 준 사람과 준 말 사이에도 준 말과 금액 사이에도 돈 이름이 없으며, 준 것이 내 구매에 딸려 온 덤이라는 표지(‘서비스로·덤으로·더’)나 준 말 뒤가 내가 산 이야기라는 표지(‘답례로·기념으로·사느라·해서’)가 있고,
// 준 말과 금액 사이에 산 것의 이름이 있다(‘사장님이 음료수 서비스로 주심 짜장면 9000원’·‘친구가 생일선물 줬음 답례로 케이크 3만원’).
// 표지가 없으면 그 금액이 내가 쓴 돈인지 받은 선물의 값인지 글만으로는 가르지 못한다(‘친구가 표 줌 팝콘 9000원’ 과 ‘엄마가 생일선물 주심 가방 30만원’) — 4차처럼 묻는다.
const KAKAO_GUARD_GIVE_FREEBIE_V229126 = /^(?:서비스|덤|사은품|샘플|증정|증정품)(?:으로|로)?$/;
// 14차(독립 검토): ‘더’ 는 ‘[물건] (조금·많이) 더 넣어주심’ 일 때만 덤이다(‘할머니가 이번엔 더 주심 진짜 10만원’ 은 돈을 더 받은 글이다).
const KAKAO_GUARD_GIVE_AMOUNT_WORD_V229126 = /^(?:조금|많이|하나|좀|듬뿍|잔뜩)$/;
// 금액 바로 앞 낱말이 산 것의 이름이 아닌 말(덧말·값 이야기).
const KAKAO_GUARD_GIVE_NOT_ITEM_V229126 = /^(?:진짜|정말|대박|완전|무려|원래|정가|원가|시가|이득|개이득|공짜|가격|그리고|드디어|역시|너무|엄청|이번엔|총|합계|도합)$/;
const KAKAO_GUARD_GIVE_BOUGHT_V229126 = /^(?:답례|보답|기념|감사)(?:으로|로)?$|^(?:그래서|사느라|하느라|해서)$/;
const KAKAO_GUARD_GIVE_MONEY_VERB_V229126 = /^(?:갚|돌려|쏴|송금|입금|이체)/;
const KAKAO_GUARD_GIVE_GOT_MONEY_V229126 = /(?:돈|보너스|상품권|성과급|상여|축의금|조의금|부조금|장학금|지원금|상금|격려금|월급|급여|수당|이자|배당|팁|인센|인센티브|환급|환불|보험금|퇴직금|연금)$/;
const KAKAO_GUARD_GIVE_PARTICLE_V229126 = /(?:을|를|은|는|이|가|도|만|이랑|랑|하고|과|와)$/;
const KAKAO_GUARD_GIVE_MONEY_WORD_V229126 = /(?:돈|값|팁|현금|현찰|수표|봉투|통장|카드|지갑|수당|급여|보너스|이자|페이|인센|인센티브|상여|상품권|포인트|[가-힣]급|[가-힣]비(?<!준비|장비)|[가-힣]금(?<!지금|방금|조금|소금)|[가-힣]료(?<!재료|음료|동료|자료)|[가-힣]원(?<!직원|병원|회원|공원|의원|학원|점원|정원))$|\d+\s?(?:원|만|천|억)|\d{3}/;
const KAKAO_GUARD_GIVE_NOT_THING_V229126 = /^(?:오늘|어제|그제|아까|방금|지금|또|그냥|바로|갑자기|이번에|이번달|이번주|지난주|지난달|막|먼저|따로|직접|몰래|대신|하나|둘|조금|좀|더|잔뜩|많이|다)$|(?:에|에서|로|으로|께|한테|에게|부터|까지|라고)$/;
const KAKAO_GUARD_GIVE_ROUTE_V229126 = /^(?:현금|계좌|통장|카드|토스|카톡|카카오페이|페이|송금|이체|입금|무려|합계|겨우|고작)(?:으로|로)?$/;
// 낸 말(맺는 꼴·이음꼴·‘삼·냄·씀’)이 어느 자리 뒤에 있는지. E·F 가 함께 쓴다(준 말 자리 skip 은 빼고 본다).
function kakaoGuardSpendAfterV229126(t, at, negated, skip = null) {
  for (const re of [KAKAO_GUARD_SPEND_V229126, KAKAO_GUARD_SPEND_FINAL_V229126, KAKAO_GUARD_SPEND_MORE_V229126, KAKAO_GUARD_BUY_MORE_V229126]) {
    for (const m of t.matchAll(re)) if (m.index > at && !negated(m.index) && !(skip && m.index < skip.end && m.index + m[0].length > skip.start)) return true;
  }
  return kakaoGuardWordsV229120(t).some(({ core, start }) => start > at && /[삼냄씀]$/.test(core) && !/^[안못]/.test(core));
}
function kakaoGuardGiverV229126(t, spans, row, negated) {
  if (KAKAO_GUARD_SELF_V229126.test(t) || KAKAO_GUARD_HUMBLE_V229126.test(t)) return false;
  // 받는 쪽이 나(‘나한테·저에게·우리한테’)일 때만 넘긴다.
  for (const m of t.matchAll(KAKAO_GUARD_TO_V229126)) if (!/(?:^|[^가-힣])(?:나|저|우리|저희)$/.test((m.index >= 3 ? "" : " ") + t.slice(Math.max(0, m.index - 3), m.index))) return false;
  let give = null;
  for (const m of t.matchAll(KAKAO_GUARD_GIVE_V229126)) if (!negated(m.index)) give = m;
  if (!give) return false;
  let giver = null;
  for (const m of t.matchAll(KAKAO_GUARD_GIVER_V229126)) if (m.index < give.index) giver = m;
  // ‘입금함’ 은 ‘은행에서 적금 … 입금함’ 처럼 곳 뒤에도 내가 한 일로 흔히 쓰므로 사람 주어(이·가·께서)일 때만 본다.
  if (!giver || (/입금\s?함/.test(give[0]) && giver[0].endsWith("에서"))) return false;
  const span = { start: give.index, end: give.index + give[0].length };
  const honor = /주(?:심|셨)/.test(give[0]);
  const mid = kakaoGuardWordsV229120(t.slice(giver.index + giver[0].length, give.index));
  const repay = /^갚/.test(give[0]);
  let mine = false;
  for (let i = 0; i < mid.length; i += 1) {
    const core = mid[i].core;
    if (KAKAO_GUARD_GAVE_BEFORE_V229126.test(core) || (!honor && KAKAO_GUARD_LINK_V229126.test(core) && !/(?<!이)라고$/.test(core))) return false;
    // ‘대신 낸 거’ 처럼 띄어 쓴 꼴은 앞 낱말과 이어 보고, 그 앞에 ‘내·제’(내 것을 대신 냈다는 표시)가 있을 때만 받는다.
    if (repay && (KAKAO_GUARD_PAID_FOR_ME_V229126.test(core) || (mine && i > 0 && KAKAO_GUARD_PAID_INSTEAD_V229126.test(`${mid[i - 1].core} ${core}`)))) return false;
    if (i > 0 && /^(?:내|제)$/.test(mid[i - 1].core)) mine = true;
    // ‘내 카드로 대신 결제한 거’ 처럼 ‘내 ○○’ 가 쓰인 길·곳(…로·…에)이면 내 것을 대신 냈다는 표시가 아니다.
    if (/(?:로|으로|에|에서|한테|에게)$/.test(core)) mine = false;
  }
  if (kakaoGuardSpendAfterV229126(t, giver.index, negated, span)) return false;
  const g = kakaoGuardAmountGroupsV229126(t, spans).only(row.amount);
  if (!g || g.start <= giver.index) return false;
  if (g.end <= span.start || KAKAO_GUARD_GIVE_MONEY_VERB_V229126.test(give[0])) return true;
  const strip = ({ core }) => core.replace(KAKAO_GUARD_GIVE_PARTICLE_V229126, "");
  const names = mid.map(strip).filter((name) => name && !/^(?:거|것|걸|게|건)$/.test(name));
  const after = kakaoGuardWordsV229120(t.slice(span.end, g.start)).map(strip).filter(Boolean);
  // 돈 이름이 어디든 하나라도 있으면(‘… 주심 차비 하라고 2만원’·‘… 줌 떡값 30만원’ — ‘세탁비·요금’ 같은 쓴 돈 이름도 글만으로는 가르지 못한다) 묻는다.
  // 돈 이름은 ‘차비로·용돈으로·봉투에’ 처럼 길·곳 토씨가 붙어도 돈 이름이다.
  const money = (word) => [word, word.replace(/(?:으로|로|에서|에|한테|까지|부터|마저|조차)$/, "")].some((name) => KAKAO_GUARD_GIVE_MONEY_WORD_V229126.test(name) || KAKAO_GUARD_GIVE_GOT_MONEY_V229126.test(name));
  // 금액이 ‘…짜리·어치·상당’ 이면 받은 것의 값을 적은 글이다(‘… 서비스로 주심 와인이 5만원짜리’).
  if (names.some(money) || after.some(money) || /^\s?원?\s?(?:짜리|어치|상당)/.test(t.slice(g.end, g.end + 6))) return true;
  const isThing = (name) => /^[가-힣A-Za-z]/.test(name) && !KAKAO_GUARD_GIVE_NOT_THING_V229126.test(name);
  // ‘더’: 맺는 말이 ‘넣어주심’ 꼴이고, 바로 앞(양을 나타내는 말만 사이)에 물건 이름이 있을 때만 덤 표지다.
  const moreAt = mid.findIndex(({ core }) => core === "더");
  let more = false;
  if (moreAt > 0 && /^넣어/.test(give[0])) {
    let k = moreAt - 1;
    while (k >= 0 && KAKAO_GUARD_GIVE_AMOUNT_WORD_V229126.test(mid[k].core)) k -= 1;
    more = k >= 0 && isThing(strip(mid[k]));
  }
  const marked = more || mid.some(({ core }) => KAKAO_GUARD_GIVE_FREEBIE_V229126.test(core)) || after.some((word) => KAKAO_GUARD_GIVE_BOUGHT_V229126.test(word));
  const thing = names.some(isThing);
  // 산 것의 이름은 금액 바로 앞 낱말 하나로 본다(산 이야기 표지·받은 길 낱말은 건너뛴다). 덧말·값 이야기(‘진짜 10만원’·‘원래 2000원’)는 아니다.
  const named = after.filter((word) => !KAKAO_GUARD_GIVE_BOUGHT_V229126.test(word) && !KAKAO_GUARD_GIVE_ROUTE_V229126.test(word));
  const last = named.length ? named[named.length - 1] : "";
  const item = /^[가-힣A-Za-z]{2,}/.test(last) && !KAKAO_GUARD_GIVE_NOT_THING_V229126.test(last) && !KAKAO_GUARD_GIVE_NOT_ITEM_V229126.test(last);
  return !(marked && thing && item);
}
// 4차 F: 수입 한 건인데 들어온 돈 말이 모두 돈의 출처·까닭 마디(‘용돈 받은 걸로’·‘월급 들어온 기념으로’·‘환불받아서’)에만 있고, 그 마디 뒤에 산 말과 기록 금액이 오는 글
// (‘… 운동화 89000원 삼’). 1차의 ‘까닭 꼬리’(지출 쪽)를 거꾸로 쓴 것이다. 마디 밖에 들어온 말이 하나라도 있으면(‘… 나머지 2만원 받음’) 보지 않는다.
const KAKAO_GUARD_SOURCE_END_V229126 = /(?:서|길래|으니|니까|니|더니|으면|면)$/;
const KAKAO_GUARD_SOURCE_NEXT_V229126 = /^\s?(?:(?:돈|거|걸|것)\s?(?:으로|로)|김에|기념(?:으로)?|날이(?:니까|라|라서|니))/;
const KAKAO_GUARD_SOURCE_GIVE_V229126 = /(?:(?<![가-힣])|보내\s?|넣어\s?)(?:주신|준)(?=\s?(?:돈|거|걸|것)\s?(?:으로|로))/g;
const KAKAO_GUARD_BUY_MORE_V229126 = /먹(?:음|었)|맞춤|맞췄/g;
function kakaoGuardSourceBuyV229126(t, spans, row, negated, moneyNear) {
  let last = -1;
  for (const re of [KAKAO_GUARD_ARRIVE_V229126, KAKAO_GUARD_ARRIVE_MORE_V229126, KAKAO_GUARD_SOURCE_GIVE_V229126]) {
    let reach = -1;
    for (const m of t.matchAll(re)) {
      if (negated(m.index) || (KAKAO_GUARD_ARRIVE_LOOSE_V229126.test(m[0]) && !moneyNear(m.index))) continue;
      // 같은 낱말 안의 다음 말은 앞에서 찾은 낱말 끝을 그대로 쓴다(긴 낱말을 거듭 훑지 않는다).
      let end = Math.max(m.index + m[0].length, reach);
      while (end < t.length && /[가-힣]/.test(t[end])) end += 1;
      reach = end;
      // 5차(독립 검토): 낱말 끝 세 글자만 본다(끝 꼴은 두 글자 이하다). 빈칸 없는 긴 한 낱말을 맞은 자리마다 처음부터 훑지 않는다.
      const tail = t.slice(Math.max(m.index, end - 3), end);
      const n = t.charCodeAt(end - 1) - 0xAC00;
      const source = KAKAO_GUARD_SOURCE_END_V229126.test(tail) || (n >= 0 && n % 28 === 4 && KAKAO_GUARD_SOURCE_NEXT_V229126.test(t.slice(end, end + 8)));
      if (!source) return false;
      last = Math.max(last, end);
    }
  }
  if (last < 0 || !kakaoGuardSpendAfterV229126(t, last, negated)) return false;
  const g = kakaoGuardAmountGroupsV229126(t, spans).only(row.amount);
  return !!g && g.start > last;
}
function kakaoGuardTypeConflictV229126(t, spans, rows, raw = "") {
  // 앞에 붙인 구분이 해석기에서 떨어져 나가 한 건이 반대 구분으로 읽힌 말(‘수입 작년에 깜빡하고 … 58000원’ → 지출)은 ‘plain’ — 단추 없이 한 건씩 다시 묻는다.
  const explicit = t.match(KAKAO_GUARD_EXPLICIT_TYPE_V229126);
  if (explicit) return rows.length === 1 && rows[0].type !== (explicit[0] === "수입" ? "income" : "expense") ? "plain" : false;
  const lines = kakaoGuardNormLinesV229126(raw);
  if (rows.length > 1 && kakaoGuardRowFlipV229126(t, spans, rows, lines)) return true;
  // 4차(한 건): 앞 규칙들이 정하지 못한 한 건에도 같은 시험을 마지막에 쓴다. 금액이 둘 이상이면 한 건이 빠진 글이라 단추 없이 묻는다.
  const single = () => (kakaoGuardRowFlipV229126(t, spans, rows, lines) ? (kakaoGuardMoneyCountV229126(t, spans) > 1 ? "plain" : true) : false);
  const type = rows[0]?.type;
  if ((type !== "income" && type !== "expense") || !rows.every((row) => row.type === type)) return false;
  // 바로 앞에 ‘안·못’(홀로 쓴 낱말이거나 붙여 쓴 첫 글자)이 오면 그 말은 세지 않는다(‘안 샀어’·‘할인 못받음’).
  const negated = (at) => {
    let p = at;
    if (p > 0 && t[p - 1] === " ") p -= 1;
    return p > 0 && (t[p - 1] === "안" || t[p - 1] === "못") && (p - 2 < 0 || !/[가-힣]/.test(t[p - 2]));
  };
  // 들어온 돈 말이 까닭·조건으로 이어지면(‘들어왔길래’·‘환불받아서’·‘환불받은 돈으로’) 그 뒤 기록은 쓴 돈일 수 있어 세지 않는다.
  const moneyNear = (at) => { const w = t.slice(Math.max(0, at - 24), at); return KAKAO_GUARD_MONEY_NEAR_V229126.test(w.slice(w.lastIndexOf("\n") + 1)); };
  const cue = (re, reason = null) => {
    for (const m of t.matchAll(re)) if (!negated(m.index) && !(reason && reason.test(t.slice(m.index + m[0].length, m.index + m[0].length + 8))) && (!KAKAO_GUARD_ARRIVE_LOOSE_V229126.test(m[0]) || moneyNear(m.index))) return true;
    return false;
  };
  const words = kakaoGuardWordsV229120(t);
  const spendEnd = words.some(({ core }, i) => {
    if (!/[삼냄씀]$/.test(core) || (i > 0 && /^[안못]$/.test(words[i - 1].core)) || /^[안못].$/.test(core)) return false;
    if (core.endsWith("삼")) return !(core.length > 1 && "홍인수산해고백흑미장".includes(core[core.length - 2]));
    return core.endsWith("냄") ? !core.endsWith("보냄") : !core.endsWith("말씀");
  });
  const spend = spendEnd || cue(KAKAO_GUARD_SPEND_V229126);
  const arrive = cue(KAKAO_GUARD_ARRIVE_V229126, type === "expense" ? KAKAO_GUARD_ARRIVE_REASON_V229126 : null) || spans.some((span) => span.like && /^원?\s?받(?:음|았)/.test(t.slice(span.end, span.end + 5)) && !negated(span.end));
  // 3차 B: 여러 건이 모두 한 구분인데 어느 돈다운 금액 바로 뒤에 반대쪽 말이 붙어 있다(‘… 15000원 결제’ 가 수입, ‘… 2만원 받고’ 가 지출).
  const opposite = type === "expense" ? KAKAO_GUARD_AFTER_ARRIVE_V229126 : KAKAO_GUARD_AFTER_SPEND_V229126;
  const lead = (span) => t.slice(Math.max(0, span.start - 12), span.start);
  // 5~7차(독립 검토): 기록마다 시험이 놓아준 글(‘속눈썹 연장 5만원 받고 커피 4500원’·‘… 패딩 89000원 샀다가 환불받음’)을 B 가 다시 막았다.
  // 3차의 좁은 예외(금액 앞 12자)는 그대로 두고, 그 뒤에 kakaoGuardFlipExceptV229126 의 strict 예외(서비스·되돌린 말·결제일)를 금액의 앞뒤 마디에서 더 본다.
  const body = lines.length === t.length ? lines : t;
  let grouped = null;
  const clauseOf = (span) => {
    if (!grouped) { const { groups } = kakaoGuardAmountGroupsV229126(t, spans); grouped = { groups, byEnd: new Map(groups.map((g) => [g.end, g])) }; }
    const g = grouped.byEnd.get(span.end);
    return g ? kakaoGuardClauseV229126(body, grouped.groups, g) : null;
  };
  const oppositeAt = (span) => {
    const rest = t.slice(span.end, span.end + 12);
    if (!opposite.test(rest)) return false;
    if (type === "expense" ? KAKAO_GUARD_TAKE_V229126.test(rest) && KAKAO_GUARD_SERVICE_V229126.test(lead(span)) : KAKAO_GUARD_SEND_V229126.test(rest) && KAKAO_GUARD_OTHER_SUBJECT_V229126.test(lead(span))) return false;
    // 반대쪽 말이 붙은 금액은 그 묶음의 마지막 조각이다. 마디에서 같은 말을 찾지 못하면(줄이 바뀐 글 등) 예전처럼 센다.
    const clause = clauseOf(span);
    const m = clause ? clause.rest.match(opposite) : null;
    return !m || !kakaoGuardFlipExceptV229126(type, clause.lead, clause.rest, m, true);
  };
  if (rows.length > 1 && spans.some((span) => span.like && oppositeAt(span))) return true;
  if (type === "expense") return (arrive && !spend && !cue(KAKAO_GUARD_SPEND_MORE_V229126)) || (rows.length === 1 && (kakaoGuardGiverV229126(t, spans, rows[0], negated) || single()));
  if (spend && !arrive && !cue(KAKAO_GUARD_ARRIVE_MORE_V229126)) return true;
  // 3차 A: 수입 한 건인데 마지막 돈 움직임 말이 돈다운 금액에 바로 붙은 낸 말의 맺는 꼴이다(‘마사지 받고 현금 8만원 냈어’ — 받은 것은 돈이 아니다).
  // 들어온 말은 꼴·부정과 상관없이 모두 세어(좁게) 그것이 뒤에 오면(‘시켰다가 환불 받음’) 그대로 둔다. 붙은 금액이 기록 금액과 다르면 단추 없이 묻는다.
  if (rows.length !== 1) return false;
  // 3차 A 가 정하지 못하면 4차 F, 그다음 한 건 시험을 본다(A 가 되묻던 글의 답은 그대로 둔다).
  const source = kakaoGuardSourceBuyV229126(t, spans, rows[0], negated, moneyNear) || single();
  let last = null;
  for (const m of t.matchAll(KAKAO_GUARD_SPEND_FINAL_V229126)) if (!negated(m.index)) last = m;
  if (!last) return source;
  for (const re of [KAKAO_GUARD_ARRIVE_V229126, KAKAO_GUARD_ARRIVE_MORE_V229126]) for (const m of t.matchAll(re)) if (m.index > last.index) return source;
  const end = last.index + last[0].length;
  let before = null;
  let after = null;
  for (const span of spans) { if (!span.like) continue; if (span.end <= last.index) before = span; else if (span.start >= end) { after = span; break; } }
  const near = before && last.index - before.end <= 40 && KAKAO_GUARD_SPEND_GAP_V229126.test(t.slice(before.end, last.index)) ? before
    : after && after.start - end <= 2 && /^\s{0,2}$/.test(t.slice(end, after.start)) ? after : null;
  if (!near || (KAKAO_GUARD_SEND_V229126.test(last[0]) && KAKAO_GUARD_OTHER_SUBJECT_V229126.test(lead(near)))) return source;
  let k = spans.indexOf(near);
  if (k > 0 && kakaoGuardJoinedV229126(t, spans[k - 1], near)) k -= 1;
  return kakaoGuardSpanValueV229126(t, spans, k) === Number(rows[0].amount) ? true : "plain";
}
// 답: skill-handler.js kakaoMixedTypeConfirmationReply 를 본뜬다(같은 글·같은 두 단추, 40자에서 자른 예시, 단추가 보낼 글이 온전히 실리는 길이이고 줄바꿈 없을 때만 단추). 그 함수가 바뀌면 함께 바꾼다.
// 빈칸 정리는 그 함수의 replace·trim 과 같은 결과를 split 으로 낸다(이 구역 정규식의 빈칸 되풀이에는 상한을 둔다).
function kakaoGuardTypeConflictReplyV229126(utterance, rows, plain = false) {
  const text = String(utterance || "").split(/\s/).filter(Boolean).join(" ");
  const oneLine = text.length <= 200 && !/\n/.test(String(utterance || ""));
  // V22.9.127: 단추가 보내는 글(‘지출 …’·‘수입 …’, 앞말 석 자)은 바로가기가 실어 보내는 길이(response-builders.js kakaoQr)에 온전히 들어갈 때만 만든다.
  // 그보다 길면 글이 잘려 나가 금액이 달라졌다(1:1 에서 ‘… 1250000원 입금됨’ 84자 → 단추가 ‘… 12500’ 까지만 보내 12,500원 저장). 긴 글은 안내 글만 보낸다.
  const buttons = oneLine && text.length + 3 <= KAKAO_QR_MESSAGE_MAX_V229127;
  // 단추 말(앞에 ‘지출’·‘수입’)이 그 구분의 같은 금액 한 건으로 읽힐 때만 단추를 준다. 여러 건(앞말이 첫 건에만 닿는다)·앞말이 떨어져 나가는 말
  // (‘수입 작년에 깜빡하고 … 58000원’ 은 지출로 읽힌다)·앞말을 붙이고도 반대로 읽힌 말·낸 금액이 기록 금액과 다른 말(plain)은 단추·통째 예시 없이 한 건씩 짧게 보내 달라고 한다.
  const sticks = (word, type) => { const got = parseMultipleTransactions(`${word} ${text}`, {}); return got.length === 1 && got[0].type === type && Number(got[0].amount) === Number(rows[0].amount); };
  if (plain || rows.length !== 1 || (oneLine && (!sticks("지출", "expense") || !sticks("수입", "income")))) return { kind: "type_conflict", text: "수입인지 지출인지 헷갈려서 아직 저장하지 않았어요.\n기록을 한 건씩, 앞에 ‘지출’ 이나 ‘수입’ 을 붙여 다시 보내 주세요.\n예: 수입 중고 자전거 15만원", quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  const quickReplies = buttons ? [["지출로 기록", `지출 ${text}`], ["수입으로 기록", `수입 ${text}`]] : [];
  // V22.9.127: 글은 response-builders.js kakaoTypeChoiceAskTextV229127 — 40자를 넘는 문장은 잘린 예시를 보여 주지 않는다.
  return { kind: "type_conflict", text: kakaoTypeChoiceAskTextV229127(text), quickReplies };
}
// 외화 판정이 볼 글: 읽지 못한 조각(rows.unread — 저장 답이 ‘금액을 읽지 못해 저장하지 않은 말’ 로 알린다)이 있으면 기록이 된 조각(행의 raw_text)만, 없으면 받은 글 전체.
// V22.9.126 외화 판정의 규칙 그대로다(‘커피 4500, 기념품 20달러’ 는 커피만 저장하고 ‘기념품 20달러’ 를 못 읽은 말로 알린다 — 되묻지 않는다). V22.9.165 재검토 R2-W2 의
// 공용 외화 판정(kakaoGuardNewV229165)도 같은 글을 본다 — 받은 글 전체를 보면 운영이 커피만 맞게 저장하던 말을 되묻는다.
function kakaoGuardReadTextV229126(t, rows) {
  return Array.isArray(rows.unread) && rows.unread.length && rows.every((row) => typeof row.raw_text === "string") ? kakaoGuardNormV229120(rows.map((row) => row.raw_text).join("\n")) : t;
}
// V22.9.164 Codex 처음 검토 K10: 나눈 말 뒤 금액 바로 뒤의 낸 말(‘냈어’·‘결제함’)을 내 몫 표시로 보던 것을, 그 금액 바로 앞에 남이 주어로 오면(사람·곳 낱말 + 이·가·께서·에서,
// 사이에 ‘먼저’·‘다’ 같은 말 하나까지) 내 몫 표시로 보지 않는다 — ‘친구랑 반띵 친구가 24000원 냈어’ 가 내 지출 24,000원으로 저장됐다. ‘친구랑 반띵해서 15000 냈어’ 는 그대로다.
// (정규식 KAKAO_GUARD_PAYER_OTHER_V229164 는 결제수단 말을 함께 쓰므로 KAKAO_GUARD_NOT_DONE_PAY_V229164 뒤에 둔다 — Codex 재검토 K-R8.)
function kakaoGuardMoreV229126(text, rows) {
  const raw = String(text || "").replace(/\r/g, "");
  if (rows.length === 1 && /승인/.test(raw) && (KAKAO_NOTICE_WEB_TAG_V229122.test(raw) || KAKAO_NOTICE_MASKED_NAME_V229122.test(raw) || KAKAO_GUARD_SMS_MARK_V229126.test(raw))) return null;
  const t = kakaoGuardNormV229120(raw);
  const spans = kakaoGuardMoneySpansV229126(t);
  if (!spans.length) return null;
  const startAt = new Map(spans.map((span) => [span.start, span]));
  const endAt = new Map();
  for (const span of spans) { endAt.set(span.end, span); if (t[span.end] === "원") endAt.set(span.end + 1, span); }
  const likeAt = (at) => { const span = startAt.get(at) || (t[at] === " " ? startAt.get(at + 1) : null); return !!span && span.like; };
  // V22.9.187: ‘9000원만 할인받음’ 의 ‘만’ 은 건너뛰고 본다(앞 판은 이 말이 없으면 묻고, 있으면 두세 건으로 저장했다).
  const likeBefore = (from) => { const only = /원만\s?$/.exec(t.slice(Math.max(0, from - 3), from)), at = only ? from - only[0].length + 1 : from, span = endAt.get(at) || (t[at - 1] === " " ? endAt.get(at - 1) : null); return !!span && span.like; };
  // ‘금액 둘·셋 이상’ 은 돈다운 금액이나 기록 수로 센다(V22.9.126 2차: 메뉴 뒤 수량 ‘떡볶이2 김밥3’·‘할인 1도’ 를 금액으로 세어 막던 꼴).
  let count = -1;
  const amounts = () => (count >= 0 ? count : (count = Math.max(kakaoGuardMoneyCountV229126(t, spans), rows.length)));
  const ask = (kind, body) => ({ kind, text: body, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 });
  if (kakaoGuardRangeV229126(t, spans)) return ask("range", "금액이 범위로 적혀 있어서 저장하지 않았어요.\n실제로 쓴 금액 하나로 다시 보내 주세요.\n예: 택시 9500원");
  // 읽지 못한 조각(rows.unread — 답이 ‘금액을 읽지 못해 저장하지 않은 말’ 로 알린다)의 외화는 기록이 되지 않는다. 그때는 기록이 된 조각만 본다(kakaoGuardReadTextV229126).
  const readT = kakaoGuardReadTextV229126(t, rows);
  const readSpans = readT === t ? spans : kakaoGuardMoneySpansV229126(readT);
  if (kakaoGuardCurrencyV229126(readT, readSpans, readT === t ? startAt : new Map(readSpans.map((span) => [span.start, span])))) return ask("currency", "원화가 아닌 금액으로 보여서 저장하지 않았어요.\n원으로 바꾼 금액으로 다시 보내 주세요.\n예: 기념품 43500원");
  if (KAKAO_GUARD_CHANGE_V229126.test(t) && !KAKAO_GUARD_CHANGE_NOT_V229126.test(t) && amounts() >= 2) return ask("change", "낸 돈과 거스름돈이 함께 적혀 있어서 저장하지 않았어요.\n실제로 쓴 금액만 다시 보내 주세요.\n예: 편의점 6800원");
  const discountAsk = () => ask("discount", "할인·쿠폰·포인트 금액이 함께 적혀 있어서 저장하지 않았어요.\n실제로 낸 금액만 다시 보내 주세요.\n예: 다이소 7000원");
  for (const m of t.matchAll(KAKAO_GUARD_DISCOUNT_WORD_V229126)) {
    if (m[1] === "적립" && KAKAO_GUARD_SAVING_V229164.test(t.slice(Math.max(0, m.index - 24), m.index))) continue;
    const bought = KAKAO_GUARD_DISCOUNT_BUY_V229126.test(t.slice(m.index + m[0].length, m.index + m[0].length + 16));
    if ((likeAt(m.index + m[0].length) || likeBefore(m.index)) && !bought && amounts() >= 2) return discountAsk();
  }
  // 할인된 값 표지 금액 + 낸 돈 표지가 붙은 다른 금액이 둘 다 기록으로 읽혔으면 할인 되묻기(KAKAO_GUARD_PAID_MARK_V229164 의 주석).
  const paidAt = spans.map((span, k) => (span.like && KAKAO_GUARD_PAID_MARK_V229164.test(t.slice(Math.max(0, span.start - 16), span.start)) ? k : -1)).filter((k) => k >= 0);
  if (paidAt.length) {
    const cutAt = spans.map((span, k) => (span.like && KAKAO_GUARD_DISCOUNTED_MARK_V229164.test(t.slice(Math.max(0, span.start - 12), span.start)) ? k : -1)).filter((k) => k >= 0);
    const readTimes = (value) => rows.filter((row) => Number(row.amount) === value).length;
    const bothRead = (p, d) => {
      const paid = kakaoGuardSpanValueV229126(t, spans, p), cut = kakaoGuardSpanValueV229126(t, spans, d);
      return paid === cut ? readTimes(paid) >= 2 : readTimes(paid) >= 1 && readTimes(cut) >= 1;
    };
    if (paidAt.some((p) => cutAt.some((d) => bothRead(p, d)))) return discountAsk(); // 두 표지는 같은 금액 앞에 함께 올 수 없다(끝말이 다르다)
  }
  const unitAsk = () => ask("unit", "개당 가격과 개수가 함께 적혀 있어서 저장하지 않았어요.\n합계 금액으로 다시 보내 주세요.\n예: 치킨 2마리 36000원");
  for (const m of t.matchAll(/짜리/g)) if (likeBefore(m.index) && KAKAO_GUARD_JJARI_QTY_V229126.test(t.slice(m.index + 2, m.index + 26))) return unitAsk();
  const startIndex = new Map(spans.map((span, k) => [span.start, k]));
  const likeIndexAt = (at) => { const k = startIndex.has(at) ? startIndex.get(at) : t[at] === " " && startIndex.has(at + 1) ? startIndex.get(at + 1) : -1; return k >= 0 && spans[k].like ? k : -1; };
  const marked = new Set();
  for (const m of t.matchAll(KAKAO_GUARD_PER_WORD_V229126)) { const k = likeIndexAt(m.index + m[0].length); if (k >= 0) marked.add(k); }
  const perItem = marked.size > 0;
  const perPerson = [...t.matchAll(KAKAO_GUARD_PER_PERSON_V229126)].some((m) => likeAt(m.index + m[0].length));
  const eachAt = spans.map((span, k) => (span.like && /^원?\s?씩/.test(t.slice(span.end, span.end + 3)) ? k : -1)).filter((k) => k >= 0);
  const each = eachAt.length > 0;
  for (const k of eachAt) marked.add(k);
  const splitHard = KAKAO_GUARD_SPLIT_V229126.test(t);
  const splitSoft = splitHard || KAKAO_GUARD_SPLIT_SOFT_V229126.test(t);
  if ((perItem || each) && !perPerson && kakaoGuardUnitQtyV229126(t, spans, marked)) return unitAsk();
  if ((perItem || perPerson || each) && !splitSoft && KAKAO_GUARD_PEOPLE_V229126.test(t) && (KAKAO_GUARD_PAID_ALL_V229126.test(t) || amounts() >= 2)) return unitAsk();
  if (splitSoft && spans.some((span) => span.like)) {
    const mine = [];
    spans.forEach((span, k) => { if (span.like && (KAKAO_GUARD_MINE_BEFORE_V229126.test(t.slice(Math.max(0, span.start - 8), span.start)) || KAKAO_GUARD_MINE_AFTER_V229126.test(t.slice(span.end, span.end + 6)))) mine.push(k); });
    const heads = KAKAO_GUARD_HEADS_V229126.test(t);
    // 내 몫 금액 하나만 기록으로 읽혔으면(‘12만인데 4명이 나눠서 난 3만 냄’ → 30000) 맞게 읽은 것이다.
    // 금액이 하나이고 그 뒤에 낸 말이 오면(‘반띵해서 15000 냈어’) 그 금액이 내 몫이다.
    const paid = spans.some((span) => span.like && /^원?\s?(?:씩\s?)?(?:냄|냈|내고|결제|보냄|보냈|송금|이체|입금)/.test(t.slice(span.end, span.end + 8)) && !KAKAO_GUARD_PAYER_OTHER_V229164.test(t.slice(Math.max(0, span.start - 24), span.start)));
    const share = (rows.length === 1 && mine.some((k) => kakaoGuardSpanValueV229126(t, spans, k) === Number(rows[0].amount))) || (amounts() === 1 && (mine.length > 0 || each || paid));
    // V22.9.164 K10(AGY A4-3c): 나눈 말(반띵·엔빵·n빵·더치페이·나눠 냄 …) + 금액 하나 + 내 몫 표시(내 몫 말·‘씩’·금액 바로 뒤 낸 말)가 없으면 그 금액이 전액인지
    // 내 몫인지 알 수 없다 — ‘치킨 24000원 반띵’·‘택시 12000원 엔빵’·‘치킨 24000원 더치페이’ 는 전액이 저장됐다. 몫을 셈해 저장하지 않고 같은 되묻기로 보낸다
    // (V22.9.126 의 ‘회식 n빵 23000’ 그대로 저장도 이 판에서 묻는다). ‘반반(치킨)’ 은 나눈 말이 아니고, ‘반띵해서 15000 냈어’·‘더치페이 내 몫 15000원’ 은 그대로다.
    const lone = splitHard && amounts() === 1 && !share;
    if ((splitHard && mine.length && amounts() >= 2 && !share) || (heads && !share) || lone) {
      // V22.9.188: 사람 수와 금액 하나를 적었으면 한 사람 몫을 셈해 보여 준다(저장하지 않는 것은 그대로다 — kakao/split-share-v229188.js).
      const shareLine = rows.length === 1 && rows[0].type === "expense" && amounts() === 1 ? kakaoSplitShareLineV229188(t, rows[0].amount) : "";
      return ask("split", `여럿이 나눠 낸 돈으로 보여서 저장하지 않았어요.\n${shareLine ? `${shareLine}\n` : ""}내가 낸 금액만 다시 보내 주세요.\n예: 택시 6200원`);
    }
  }
  // 합이 맞는 총액은 해석기가 이미 빼고 내역만 읽었다(‘커피 3000 택시 8000 총 11000원’ → 두 건) — 그 꼴은 그대로 저장한다.
  const sum = rows.reduce((acc, row) => acc + Number(row.amount), 0);
  for (const m of t.matchAll(KAKAO_GUARD_TOTAL_V229126)) {
    const at = m.index + m[0].length;
    const k = startIndex.has(at) ? startIndex.get(at) : t[at] === " " && startIndex.has(at + 1) ? startIndex.get(at + 1) : -1;
    if (k < 0 || !spans[k].money || amounts() < 3) continue;
    const total = kakaoGuardSpanValueV229126(t, spans, k);
    if (rows.length >= 2 && total === sum && rows.every((row) => Number(row.amount) !== total)) continue;
    return ask("total_items", "총액과 내역이 함께 적혀 있어서 저장하지 않았어요.\n총액 하나만 보내거나 내역만 보내 주세요.\n예: 마트 43500원");
  }
  // V22.9.167 검토 R1-9: 위 정규식(합계 말 바로 뒤 금액·금액 셋 이상)이 못 보는 합계 끝말 — 해석기의 합계 말(KAKAO_GUARD_TOTAL_TAIL_WORD_V229166·_ALL_V229166 사본 그대로:
  // 조사 붙은 ‘소계는’·‘total’·‘→’·‘전부’·‘합쳐서’ …)이 메모인 마지막 기록. 합이 맞으면 해석기가 그 건을 빼고 내역만 읽어 여기 오지 않는다 — 남아 있으면 합이 맞지 않는 합계다.
  // 그 금액이 앞 기록들의 합과 다르면 같은 총액 되묻기로 답한다(금액 둘 — 한 건 + 소계 — 도). 해석기처럼 ‘전체·모두·전부·합쳐서·다 해서’ 는 앞 건이 둘 이상일 때만 합계 말이고,
  // 앞 건에 합계 말 메모가 있으면 보지 않는다. 예전(K5)에는 ‘김밥 3000 떡볶이 5000 소계는 9000’·‘… total 9000’·‘… → 9000’ 이 세 건, ‘커피 8천원 소계 9천원’ 이 두 건으로
  // 저장됐다(운영도 같음).
  // V22.9.167 검토 R2-5: 끝 조각에 제 날짜 말(오늘·어제·12월 8일 … — 해석기가 앞 조각의 머리 날짜를 이어 붙인 것은 아니다)이나 결제수단(그 조각에서 읽은 결제수단)이 있으면 합계 꼬리가
  // 아니라 따로 쓴 기록이다(kakaoGuardTailOwnV229167 — 해석기의 합계 빼기와 같은 조건). 예전(R1-9)에는 ‘어제 점심 8000 카드, 오늘 계 50000 계좌이체’ 가 총액 되묻기로 둘 다 막혔다
  // (운영 V22.9.166 = 두 건 저장).
  // V22.9.167 검토 R2-6: 글이 ‘= <끝 조각>’ 으로 끝나고 그 조각에 제 낱말이 없으면(해석기의 ‘=’ 합계 꼬리와 같은 꼴 — 줄을 바꿔 쓴 ‘커피 8000⏎= 9000’ 도) 합계 말과 같게 본다
  // (예전에는 한 줄 꼴만 맨 금액 되묻기가 받고 줄을 바꾼 꼴은 두 건 17,000원으로 저장됐다 — 운영도 같음).
  if (rows.length >= 2) {
    const last = rows[rows.length - 1];
    const earlier = rows.slice(0, -1);
    const memo = String(last.memo || "");
    const equalTail = /=([^=]*)$/.exec(foldInputWidth(String(text || "")).trim());
    const equalWord = !!equalTail && KAKAO_GUARD_NO_OWN_MEMO_V229166.test(memo) && equalTail[1].trim() === String(last.raw_text || "").trim();
    const tailWord = KAKAO_GUARD_TOTAL_TAIL_WORD_V229166.test(memo) || equalWord || (earlier.length >= 2 && KAKAO_GUARD_TOTAL_TAIL_ALL_V229166.test(memo));
    if (tailWord && !kakaoGuardTailOwnV229167(text, last) && !earlier.some((row) => kakaoGuardTotalMemoV229166(row.memo)) && Number(last.amount) !== earlier.reduce((acc, row) => acc + Number(row.amount), 0)) {
      return ask("total_items", "총액과 내역이 함께 적혀 있어서 저장하지 않았어요.\n총액 하나만 보내거나 내역만 보내 주세요.\n예: 마트 43500원");
    }
    // V22.9.168 T2 보강(통합 — 입력 갈래 보고 7절 3): 메모가 합계를 뜻하는 낱말로만 된 기록(KAKAO_GUARD_TOTAL_ONLY_MEMO_V229168 — ‘총결제금액’·‘합계금액’·‘결제금액’·‘총 결제액’·
    // ‘총 가격’·‘최종 결제금액’·‘총 금액은 …이야’ …)이 기록 둘 이상 가운데 하나라도 남아 있으면 합이 맞아도 같은 총액 되묻기로 답한다. 해석기는 이 꼴을 합계 말로 보지 않아(붙여 쓴
    // ‘총결제금액’ 은 V22.9.164 K5 의 할인 되묻기 대조라 해석기 목록에 넣지 않았다) 예전에는 ‘커피 3000 빵 5000 총결제금액 8000’ 이 세 건(합계가 한 건 더), ‘커피 3000 총결제금액 3000’ 이
    // 같은 금액 두 건, 앞에 쓴 ‘총 금액 8000 커피 3000 빵 5000’ 이 세 건, 결제수단이 붙은 ‘… 총 금액 9000 카드’ 가 세 건으로 저장됐다(운영 V22.9.167 도 같음). 해석기가 합이 맞는 합계 끝말을
    // 빼고 남긴 글(‘커피 3000 빵 5000 총 금액 8000’ → 두 건)은 여기 오지 않는다. 낱말 하나만 든 ‘계’·‘총’·‘합계’·‘소계’ 는 이 목록이 아니다(R1-9·R2-5 그대로). 넓게 읽지 않고 저장하지 않는 쪽이다.
    // V22.9.168 검토 R1-7: 메모 끝 장식을 떼고, 조각 원문도 본다(kakaoGuardTotalOnlyRowV229168). 앞말 없는 ‘청구금액’ 은 합이 맞을 때만(kakaoGuardBillTotalV229168 — 통합 보강).
    if (rows.some(kakaoGuardTotalOnlyRowV229168) || kakaoGuardBillTotalV229168(rows)) {
      return ask("total_items", "총액과 내역이 함께 적혀 있어서 저장하지 않았어요.\n총액 하나만 보내거나 내역만 보내 주세요.\n예: 마트 43500원");
    }
  }
  if (rows.length > 1) {
    const days = new Set();
    for (const m of t.matchAll(KAKAO_GUARD_DAY_MENTION_V229126)) { const day = Number(m[1] || m[2] || m[3]); if (day >= 1 && day <= 31) days.add(day); }
    const rowDays = new Set(rows.map((row) => Number(String(row.transaction_date || "").slice(8, 10))));
    if (days.size > 1 && [...days].some((day) => !rowDays.has(day))) return ask("multi_date", "날짜가 둘 이상 적혀 있어서 저장하지 않았어요.\n날짜가 다른 기록은 한 줄씩 보내 주세요.\n예: 11월 2일 편의점 3500원");
  }
  const conflict = kakaoGuardTypeConflictV229126(t, spans, rows, raw);
  if (conflict) return kakaoGuardTypeConflictReplyV229126(text, rows, conflict === "plain");
  // 3차 C: 10~99 로 저장될 기록의 수가 글에 원 없이만 적혀 있으면(‘10~11월 관리비’ 의 10, 개수가 금액으로 읽힌 꼴) 한 자리 금액처럼 되묻는다
  // (skill-handler.js 의 amount_unit_required 답과 같은 글). ‘사탕 50원’ 처럼 원을 붙인 수는 그대로 저장한다.
  const twoDigit = new Map();
  for (const span of spans) {
    const value = /\d/.test(t[span.start]) ? Number(t.slice(span.start, span.num).replace(/,/g, "")) : NaN;
    if (Number.isInteger(value) && value >= 10 && value <= 99) { if (!twoDigit.has(value)) twoDigit.set(value, []); twoDigit.get(value).push(span); }
  }
  // 수 하나만 적힌 말은 여기서 보지 않는다(V22.9.187 부터 맨 끝의 kakaoGuardTwoDigitV229187 이 묻고, ‘편의점 봉투 50’ 만 예전처럼 원으로 저장한다). 글에 돈다운 금액이 따로 있거나, 물결표에 붙었거나(‘10~11월’), 세는 말·날짜 조각인 수만 본다
  // (두 자리 맨 수는 돈다운 금액이 아니므로 ‘따로 있는 금액’ 은 돈다운 자리 아무것이다). 봉투값·이자 뒤의 수는 다른 기록도 함께 읽혔으면 그대로 둔다
  // (‘마트 45000 비닐봉투 50’ 은 두 건, ‘도시락 4500 봉투 50’ 이 50 한 건만 읽힌 것은 되묻는다).
  const anyLike = twoDigit.size > 0 && spans.some((span) => span.like);
  const fee = (span) => KAKAO_GUARD_SMALL_FEE_V229126.test(t.slice(Math.max(0, span.start - 8), span.start));
  let small = 0;
  for (const amount of new Set(rows.map((row) => Number(row.amount)))) {
    const same = twoDigit.get(amount);
    if (!same || same.some((span) => span.unit) || (rows.length > 1 && same.every(fee))) continue;
    if (anyLike || same.some((span) => !span.money || /^\s?[~〜]/.test(t.slice(span.num, span.num + 2)) || /[~〜]\s?$/.test(t.slice(Math.max(0, span.start - 2), span.start)))) { small = amount; break; }
  }
  if (small) return { kind: "small_amount", text: `금액이 ${small}원으로 읽혀 저장하지 않았어요. 정말 ${small}원이면 "${small}원"처럼 원을 붙여 다시 보내 주세요.`, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  return null;
}

// V22.9.131 (Codex 점검 2026-11-19 4번, V126 ‘해석기에서 본 결함’): 띄어 쓴 분수 뒤에 분량 낱말이 오면(‘케이크 1/8 조각 6000원’·‘피자 1/2 판 9000원’)
// 해석기가 1월 8일·1월 2일로 읽어 그 날짜의 기록으로 저장했다(메모에서도 분수가 빠진다). 읽는 규칙은 건드리지 않고, 닫힌 꼴 하나에서만 되묻는다:
//  - 같은 줄에서 물건 이름 뒤에 온(줄 머리가 아닌) 분모 10 이하의 진분수(1/2·2/3·3/4·1/8 …)를 슬래시로 적고,
//  - 띄어 쓴 뒤 (‘한’ +) 분량 낱말 + 조사 + 낱말 끝이 오고,
//  - 그 줄에서 나온 기록이 실제로 그 달·날로 읽혔을 때다. 같은 달·날을 앞에 날짜 꼴(‘1월 2일’·‘1/2’·‘2026-01-02’·‘1.2’)로 따로 적은 줄은 그 날짜를 쓴 것이라 그대로 둔다.
// 줄 머리의 ‘1/5 개 사료 3만원’·‘2/7 공기 청정기 필터 3만원’·‘1/8 조각 케이크 6000원’ 은 날짜 자리라 예전처럼 날짜다(독립 검토 1 — 처음에는 줄 머리도
// 되물어 진짜 날짜를 막았다). ‘11/8 조각 케이크’·‘11/19 개 사료’ 처럼 분수 꼴이 아닌 날짜, 분량 낱말이 다른 낱말의 머리일 뿐인 ‘1/8 조각케이크’,
// 날짜를 따로 적은 ‘1월 2일 피자 1/2 판 9000원’·‘어제 케이크 1/8 조각 6000원’ 도 그대로 저장한다. 붙여 쓴 ‘1/2판’ 은 해석기가 날짜로 읽지 않는다.
// 독립 검토 2: 2차 수정은 앞에 ‘수.수’·‘수-수’ 꼴만 있어도 날짜를 따로 적은 줄로 보아 ‘콜라 1.5L 피자 1/2 판’·‘2-3인분 피자 1/2 판’ 을 다시 1월 2일로 저장했고,
// 다른 줄에서 나온 기록의 날짜까지 보았다(‘1/2 택시 5000원⏎어제 피자 1/2 판 9000원’ 을 되물었다). 같은 달·날을 적은 날짜 꼴만, 그 줄의 기록만 본다.
// 독립 검토 3: 3차 수정은 같은 줄의 앞 분수를 ‘따로 적은 날짜’ 로 세어 ‘어제 피자 1/2 판 9000원 치킨 1/2 마리 9000원’ 의 치킨을 다시 1월 2일로 저장했고,
// ‘2026-01-02 피자 1/2 판’ 을 되물었고, 기록의 원문에서 기호가 빠진 줄(‘케이크(초코) 1/8 조각’)에서 다른 줄의 기록까지 보았다. 분수 자리는 날짜로 세지 않고,
// 점·줄표 날짜는 뒤가 낱말 끝일 때만 날짜로 보고(‘1.5L’·‘3.500원’·‘2-3인분’ 은 아니다), 기록의 원문과는 글자·숫자·빗금만 남겨 견준다.
// 독립 검토 4: 4차 수정은 ① 분수 조각만 견줘 다른 줄의 기록까지 그 줄의 것으로 보았고(‘어제 소주 1/2 병 2000원⏎1/2 병원 15000원’ 을 되물었다), ② 줄 가운데의
// ‘1.2 kg’·‘1-2 인분’ 을 따로 적은 날짜로 세어 ‘삼겹살 1.2 kg 피자 1/2 판 9000원’ 을 다시 1월 2일로 저장했고, ③ 분수마다 기록의 원문을 다시 다듬어 긴 글에서 느렸다.
// 기록은 줄에 맞추고(그 줄의 글에 들어 있는 원문), 점·줄표 날짜는 줄 머리에서만 날짜로 보고, 원문은 한 번만 다듬고 줄은 한 번만 훑는다.
// 줄마다 빈칸을 하나로 줄인 글에서 보므로 빈칸 되풀이가 없다(V22.9.122 의 규칙).
const KAKAO_GUARD_FRACTION_DATE_V229131 = /\S ([1-9])\/([2-9]|10) (?:한 ?)?(?:판|조각|쪽|컵|공기|인분|개|잔|병|근|통|봉|팩|토막|줄|등분|마리|모|포기|박스|접시|그릇|봉지|캔)(?:을|를|은|는|이|가|도|만|씩|짜리|에|으로|로|과|와|하고|랑|이랑)?(?= |$|[.,!?~])/g;
// 따로 적은 날짜 꼴(분수 자리를 가린 줄에서 찾는다):
//  ① ‘N월 M(일)’ — 줄 어디에 있어도(분수 뒤에 적은 ‘… 1월 2일’ 도) 그 날짜를 쓴 것이다.
//  ② ‘N/M’(앞에 두~네 자리 해가 붙어도) — 분수보다 앞에 있을 때.
//  ③ ‘N.M’·‘N-M’(앞에 두~네 자리 해가 붙어도) — 줄 머리에 있고 뒤가 낱말 끝일 때만. 줄 가운데의 ‘1.2 kg’·‘1-2 인분’·‘1.5L’·‘3.500원’ 은 날짜가 아니다.
const KAKAO_GUARD_FRACTION_WRITTEN_MONTH_V229131 = /(?:^|[^\d])(\d{1,2}) ?월 ?(\d{1,2})(?!\d)/g;
const KAKAO_GUARD_FRACTION_WRITTEN_SLASH_V229131 = /(?:^|[^\d\/.\-])(?:\d{2,4}[.\/\-])?(\d{1,2})\/(\d{1,2})(?![\d\/])/g;
const KAKAO_GUARD_FRACTION_WRITTEN_HEAD_V229131 = /^[^0-9A-Za-z가-힣]{0,3}(?:\d{2,4}[.\-])?(\d{1,2})[.\-](\d{1,2})(?= |$|[,!?~)]|\.(?!\d))/;
function kakaoGuardFractionLooseV229131(text) {
  return kakaoGuardNormV229120(text).replace(/[^0-9A-Za-z가-힣\/ ]/g, " ").split(" ").filter(Boolean).join(" ");
}
function kakaoGuardFractionDateV229131(text, rows) {
  let loose = null; // 기록마다 다듬은 원문 — 분수 꼴이 있는 글에서만, 한 번만 만든다
  for (const [lineIndex, raw] of String(text || "").replace(/\r/g, "").split("\n").entries()) {
    const line = kakaoGuardNormV229120(raw.replace(/[()（）]/g, " "));
    const found = [...line.matchAll(KAKAO_GUARD_FRACTION_DATE_V229131)];
    if (!found.length) continue;
    // 분수 자리(‘N/M’)를 빈칸으로 가린 줄 — 다른 분수를 ‘따로 적은 날짜’ 로 세지 않는다(자리는 그대로다).
    const chars = line.split("");
    for (const f of found) for (let i = f.index + 2, end = i + f[1].length + 1 + f[2].length; i < end; i += 1) chars[i] = " ";
    const plain = chars.join("");
    const months = [...plain.matchAll(KAKAO_GUARD_FRACTION_WRITTEN_MONTH_V229131)].map((d) => [Number(d[1]), Number(d[2])]);
    const slashes = [...plain.matchAll(KAKAO_GUARD_FRACTION_WRITTEN_SLASH_V229131)].map((d) => [Number(d[1]), Number(d[2]), d.index]);
    const headDate = plain.match(KAKAO_GUARD_FRACTION_WRITTEN_HEAD_V229131);
    const firstWord = line.search(/[0-9A-Za-z가-힣]/);
    let lineRows = null; // 이 줄에서 나온 기록의 자리(원문이 이 줄의 글에 들어 있거나 이 줄을 담고 있다)
    for (const m of found) {
      const month = Number(m[1]), day = Number(m[2]);
      if (month >= day) continue;
      if (firstWord < 0 || firstWord > m.index) continue; // 앞이 기호뿐(‘* 1/5 개 사료’) — 줄 머리의 날짜 자리다
      if (months.some(([a, b]) => a === month && b === day)) continue;
      if (slashes.some(([a, b, at]) => a === month && b === day && at < m.index)) continue;
      if (headDate && Number(headDate[1]) === month && Number(headDate[2]) === day) continue;
      if (!loose) loose = rows.map((row) => (typeof row?.raw_text === "string" ? kakaoGuardFractionLooseV229131(row.raw_text) : ""));
      if (!lineRows) {
        const looseLine = kakaoGuardFractionLooseV229131(line);
        lineRows = [];
        for (let i = 0; i < rows.length; i += 1) if (loose[i] && (looseLine.includes(loose[i]) || loose[i].includes(looseLine))) lineRows.push(i);
      }
      // 그 분수 조각이 든 기록 → 없으면 그 줄의 기록 → 줄에 맞는 기록이 하나도 없으면(원문이 없거나 다듬어진 경우) 모든 기록.
      const key = kakaoGuardFractionLooseV229131(m[0].slice(1));
      const own = lineRows.filter((i) => loose[i].includes(key));
      const pool = own.length ? own : lineRows.length ? lineRows : rows.map((_, i) => i);
      const tail = `-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      if (pool.some((i) => String(rows[i]?.transaction_date || "").endsWith(tail))) return { month, day, text: m[1] + "/" + m[2], lineIndex, raw };
    }
  }
  return null;
}

// V22.9.153: 점검(2026-12-02) 1·2·3·11번 — 지금도 틀리게 저장되는 꼴 여섯 가지를 저장하지 않고 되묻는다. 읽는 규칙은 넓히지 않고 글이 아래 꼴과 꼭 맞을 때만 묻는다
// (그 밖의 말은 예전처럼 저장한다). 셈을 대신하거나 날을 골라 저장하지 않고, 실제 금액·날짜를 다시 보내 달라고만 한다. 이 판정들은 위의 예전 안전망이 모두 받지 않은
// 말에만 쓴다(kakaoRecordGuardV229120 의 맨 끝 — 예전 되묻기 답은 그대로다. Codex 검토 P2: ‘어제 봤던 코트 오늘 8만원 살 예정’ 의 계획 안내가 날짜 둘 답으로 바뀌었다).
// 금액은 해석기가 그 글에서 금액으로 인정한 자리·값만 본다(nlu/transaction-parser.js findAmountTokenSpans — Codex 검토 K4: 이 안전망이 따로 찾던 금액 자리는 ‘만원’·
// ‘만원씩’ 을 놓치고 ‘십이만원’ 의 값을 NaN 으로 두었다). 금액을 새로 읽지 않으므로 저장할 수 있는 금액 표현은 넓어지지 않는다. 기록 금액은 해석기가 그 말에서 낸 기록의 금액이다.
//  card_digits — 카드사 이름 + ‘카드’ + 네 자리 수 + 빈칸 + (‘결제’·‘승인’ +) 단위 붙은 금액 꼴(transaction-parser.js cardDigitsShapesV229153)인데 해석기가 네 자리
//    수를 떼지 않고 기록 금액으로 남겼다(‘신한카드 5000 3000원’ — 카드 끝 번호인지 금액인지 모른다. Codex 검토 K1: 앞 작업본은 3,000원 한 건으로 정했다).
//    ‘결제’·‘승인’ 없이 같은 거래 조각에 다른 결제수단만 오면(‘점심 신한카드 5000 3000원은 현금으로 냄’ — 카드별 금액일 수 있다) 예전처럼 저장한다(아래 함수 설명).
//  not_done — 금액 바로 뒤가 (조사·‘아직’ 같은 말 하나 +) 하지 않았다는 서술어다(‘점심 9000원 결제 안 했어’·‘운동화 80000원 사지 않았어’·‘점심 9000원 안 결제했어’·
//    ‘입금 10000원 안 받았어’), 또는 금액 없는 줄·조각·문장이 그 서술어뿐이다(‘점심 9000원⏎결제 안 했어’). 받은 글을 해석기처럼 나눠 본다(kakaoGuardNotDoneV229153 설명).
//    앞날 기록(‘내일 관리비 15만원 아직 안 냈어’ — 미리 적어 두는 말)의 금액은 보지 않는다. 금액과 그 말 사이에 다른 말이 끼거나(‘다이소 1만 2백원 ㅋㅋ 별거 안 샀는데’),
//    이음 꼴 뒤에 같은 돈을 이어 말하거나(‘9000원 결제 안 하고 현금으로 냄’), ‘안 먹었어’ 처럼 돈이 오가는 말이 아닌 서술어는 보지 않는다.
//  two_dates — 한 기록의 글에서 금액보다 앞에 서로 다른 날을 뜻하는 날짜 말이 둘 있다(‘어제 본 신발 오늘 8만원에 샀어’ — 해석기는 앞의 ‘어제’ 를 쓴다). 날짜 말은
//    해석기(client/shared-input-parsers.js quickInputDate)의 낱말로 찾고, 뒤에 조사 은·는·도·에·엔·부터가 붙어도 날짜 말로 센다(Codex 검토 K6: ‘오늘은’·‘오늘도’ 를
//    놓쳤다 — ‘오늘의집’ 의 ‘의’ 는 아니다). 금액 뒤의 날짜 말(‘어제 넷플 17000원 결제됨 … 내일 꼭 해야지’)과 줄·쉼표로 나뉜 기록(‘어제 커피 4500 오늘 택시 8000’ —
//    기록마다 날짜 말 하나)은 예전처럼 저장한다.
//  intent — 기록 금액 바로 뒤(낱말 하나까지 건너)가 ‘…려다(가)·려던·려고 했’ 이다(‘10만원 보내려다가 1만원만 보냈어’ — 하려던 금액까지 기록이 됐다). 뒤에 주다·보다·
//    드리다·놓다·두다의 끝난 낱말(‘주셔서’·‘봄’·‘보니’ — 낱말 경계까지)이 붙은 말(‘올려다 주셔서’·‘내려다 봄’)과 ‘데려다’(데려다 주·왔·놓 — 데리고 간 말)는 아니다
//    (Codex 검토: ‘보류’ 의 ‘보’ 를 보다로 보아 놓쳤고, ‘아이 데려다 왔어’ 를 막았다). 금액이 그 말 뒤에 오는 기록(‘커피 사려다 편의점에서 3000원’)은 그대로 저장한다.
//  repeat — 기록 금액 바로 뒤가 ‘씩 + 두 번·3회’ 다(‘7천원씩 두 번 결제’ — 한 번 값만 저장됐다). 그 금액 뒤(조각 안에서 다음 금액 앞까지)에 할부가 있으면
//    (‘3만원씩 12회 할부’) 보지 않는다. 적용 3(Codex 재검토 P1): 앞 금액 끝부터 보아 앞 거래의 할부가 들어갔다(‘3만원 할부 교통비 7000원씩 두 번 결제’ → 37,000원).
//    ‘2회차’·‘2번째’ 는 횟수가 아니다. ‘번’ 은 세는 말 표(KAKAO_GUARD_QTY_*)에 넣지 않는다 — ‘3번 출구’ 처럼 번호로도 쓰인다. ‘씩’ 바로 뒤의 횟수만 본다.
//  list_price — 할인 전 가격이 기록이 됐다: 금액 바로 뒤에 ‘20% 할인’·‘반값’ 이 붙었거나(‘운동화 12만원 50% 할인해서 샀어’), ‘짜리’·‘정가’·‘원래’ 가 붙은 금액
//    뒤 같은 기록(조각 안에서 다음 금액 앞까지)에 퍼센트 할인(‘50% OFF’ 포함)이 있거나 할인 말이 있고 같은 조각에 뒤 금액이 있다(‘12만원짜리 운동화 50% 할인해서 샀어’·
//    ‘정가 39000원짜리 티셔츠 할인해서 27300원에 삼’). 금액 바로 뒤가 ‘N% 할인된 가격에(으로)’·‘N% 할인가’·‘N% 세일가’ 면 낸 값이다(Codex 검토) — 같은 조각에 뒤 금액이
//    없을 때만이다(적용 3, Codex 재검토 P1: ‘운동화 12만원 50% 할인가 6만원에 샀어’ 는 뒤 6만원이 낸 값이다). 정가 표시 금액이 조각의 마지막 금액이고 같은 줄의 다음 조각이
//    쉼표·‘하고’ 로 나뉘었으면 그 조각의 첫 금액 앞까지도 같은 묶음으로 본다(적용 3: ‘정가 120000원, 50% 할인해서 60000원에 삼’·‘12만원짜리 신발 할인하고 6만원에 샀어’).
//    할인 말 뒤에 적은 금액(‘50% 할인해서 운동화 6만원에 샀어’·‘20%할인 받아서 신발 79000’)도 낸 값이라 그대로 저장한다. ‘반값택배’ 는 할인 말이 아니다. 다른 줄의
//    할인 말(‘1만원짜리 티셔츠 샀어 ⏎ 할인마트 우유 3000원’)은 보지 않는다(Codex 검토: 두 줄을 이어 두 건 모두 막았다).
//    V22.9.164 Codex 재검토 K-R5: 정가·원래·원가 같은 말 바로 뒤 금액은 같은 조각에 돈다운 다른 금액이 있으면(앞뒤 어디든 — ‘할인된 가격 27000원 원래 30000원’) 할인 전 가격이다.
//  같은 기록의 조각 = 줄, 그리고 해석기(transaction-parser.js splitTransactionClauses)가 기록을 나누는 쉼표·세미콜론·띄운 빗금·가운뎃점·이음말(그리고·또·추가로·
//    다음으로, …랑·…하고). 해석기는 조각을 다시 금액 끝에서 나누므로(‘정가 39000원짜리 …’ 의 ‘짜리 …’ 는 다음 기록의 글이 된다) 조각 안에서는 앞뒤 금액 사이를 본다.
const KAKAO_GUARD_NOT_DONE_DEAL_V229153 = "결제|계산|구매|구입|주문|이체|송금|지불|납부|입금";
const KAKAO_GUARD_NOT_DONE_END_V229153 = "(?:어|어요|다|음|습니다|지|죠|네|네요|는데|는데요|어용|엉|당)?";
// 하지 않았다는 서술어 갈래(맺는 꼴). 끝말(KAKAO_GUARD_NOT_DONE_END_V229153)은 붙지 않아도 된다.
const KAKAO_GUARD_NOT_DONE_CORE_V229153 = String.raw`(?:${KAKAO_GUARD_NOT_DONE_DEAL_V229153})(?:은|는|을|를|도|이|가)?\s?(?:안|못)\s?(?:했${KAKAO_GUARD_NOT_DONE_END_V229153}|함|됐${KAKAO_GUARD_NOT_DONE_END_V229153}|됨|되었${KAKAO_GUARD_NOT_DONE_END_V229153})`
  + String.raw`|(?:안|못)\s?(?:${KAKAO_GUARD_NOT_DONE_DEAL_V229153})\s?(?:했${KAKAO_GUARD_NOT_DONE_END_V229153}|함|됐${KAKAO_GUARD_NOT_DONE_END_V229153}|됨|되었${KAKAO_GUARD_NOT_DONE_END_V229153})`
  + String.raw`|(?:안|못)\s?(?:샀|냈|썼|보냈|긁었|시켰|질렀|사\s?먹었|받았)${KAKAO_GUARD_NOT_DONE_END_V229153}|(?:안|못)\s?(?:삼|냄|씀|보냄|긁음|시킴|지름|사\s?먹음|받음)`
  + String.raw`|(?:사|내|쓰|보내|긁|시키|지르|사\s?먹|받|(?:${KAKAO_GUARD_NOT_DONE_DEAL_V229153})(?:을|를|은|는|도)?\s?하)지\s?(?:않았${KAKAO_GUARD_NOT_DONE_END_V229153}|못했${KAKAO_GUARD_NOT_DONE_END_V229153}|않음|못함)`;
// V22.9.153 적용 3(Codex 재검토 P1 둘·P2 하나): 하지 않은 말은 기록의 글(raw_text)이 아니라 받은 글을 해석기처럼 나눈 조각으로 본다. 기록의 글로 보면 금액 없는 다음 줄
// (‘점심 9000원⏎결제 안 했어’)은 어느 기록에도 남지 않고, 마침표 뒤 문장(‘…결제 안 했어. 커피 4500원 냈어’)·금액 뒤 조사(‘9000원은 안 냈고’)·해석기가 둘째 기록에 붙인
// 날짜(‘어제 점심 9000원 결제 안 했어 커피 4500원’) 때문에 꼴을 놓쳤으며, 줄을 바꿔 새로 시작한 거래(‘점심 9000원⏎결제 안 하고 현금으로 4500원 냄’)의 첫말을 앞 거래의
// 말로 보았다. 조각 = 해석기가 읽는 글(카드 끝 번호를 뗀 글)의 줄 → 세미콜론 → 문장([.!?…] + 빈칸) → 해석기의 조각(쉼표·가운뎃점·띄운 빗금·이음말). 금액 자리는 해석기의
// 것(findAmountTokenSpans)이다.
//  ① 금액 바로 뒤(조사 하나·‘아직’ 같은 말 하나까지 건너)가 서술어이고 낱말이 거기서 끝나면 그 금액의 말이다. 맺는 꼴(‘결제 안 했어’·‘안 냄’)은 뒤에 말이 이어져도 묻는다.
//     이음 꼴(‘…하고·…고·…는데·…지만·…으니(까)·…서’)은 같은 조각에 뒤 금액이 있거나(‘9000원은 안 냈고 커피 4500원 냈어’) 뒤에 이어지는 말이 없을 때만 묻는다 —
//     ‘점심 9000원 결제 안 하고 현금으로 냄’·‘…결제 안 했는데 현금으로 냄’ 은 같은 돈을 어떻게 냈는지 이어 말한 것이라 저장한다(같은 문장의 금액 없는 다음 조각으로
//     이어져도 같다). 서술어는 조각을 넘지 않는다(‘점심 9000원. 결제 안 하고 …’ 처럼 문장 끝 부호로 시작하면 붙은 서술어가 아니다).
//  ② 금액 없는 조각이 (조사·‘아직’ 같은 말 +) 서술어뿐이면(끝의 부호·ㅋㅎㅠ·그림 글자는 뗀다) 바로 앞 금액의 말이다(‘점심 9000원⏎결제 안 했어’·‘…9000원. 결제 안 했어’).
//  ③ 금액이 있는 조각이 그 말로 시작하면 새 거래다(‘결제 안 하고 현금으로 4500원 냄’ — 앞 금액의 말로 보지 않는다. 첫 기록 맨 앞도 같다).
// 앞날 기록(‘내일 관리비 15만원 아직 안 냈어’ — 미리 적어 두는 말)의 금액은 보지 않는다. 앞날 기록이 있으면 금액 자리와 기록을 차례대로 값이 같은 것끼리 짝짓고, 짝이 없는
// 금액은 앞날로 보지 않는다(묻는 쪽). 꾸미는 꼴(‘결제 안 했던 커피값’)·돈이 오가지 않는 서술어(‘안 먹었어’·‘안 비쌌고’)는 보지 않는다.
const KAKAO_GUARD_NOT_DONE_ADVERB_V229153 = "아직도?|일단|결국|끝내|그냥|아예|전혀|절대|차마";
const KAKAO_GUARD_NOT_DONE_PRED_V229153 = String.raw`(?:` + KAKAO_GUARD_NOT_DONE_CORE_V229153
  + String.raw`|(?:${KAKAO_GUARD_NOT_DONE_DEAL_V229153})(?:은|는|을|를|도|이|가)?\s?(?:안|못)\s?하고|(?:안|못)\s?(?:${KAKAO_GUARD_NOT_DONE_DEAL_V229153})\s?하고)`
  + "(?:고|는데|지만|으니까?|어서|서)?";
// 금액 끝에서 끈끈이(y)로 한 번만 맞춰 본다(금액 자리마다 글 끝까지 다시 훑지 않는다). 낱말이 거기서 끝나야 한다(‘결제 안 했던’ 의 ‘했’ 은 아니다).
// V22.9.164 K3(AGY A4-3a): ① 은 금액과 서술어 사이의 결제수단 말 하나(‘카드로’·‘현금으로’·‘계좌로’·‘국민카드로’·‘카카오페이로’·‘토스로’, ‘카드 결제’ 의 ‘카드’)도
// 건넌다 — ‘점심 9000원 카드로 결제 안 했어’ 가 9,000원 카드 지출(메모 ‘점심 안’)로 저장됐다. 결제수단 말은 하나만, ‘아직’ 같은 말의 앞이나 뒤에 올 수 있다.
// V22.9.164 Codex 처음 검토 K3: 결제수단 말 뒤의 보조사(‘카드로는’·‘현금으로도’·‘카드로만’·‘카드는’)도 건넌다 — 그 꼴은 카드 지출로 저장됐다.
const KAKAO_GUARD_NOT_DONE_PAY_V229164 = String.raw`(?:[가-힣A-Za-z]{0,6}카드|현금|계좌(?:\s?이체)?|통장|[가-힣A-Za-z]{1,6}페이|토스|상품권)(?:으로|로)?(?:는|은|도|만)?`;
// 나눈 말 + 금액 바로 앞의 낸 사람이 남(kakaoGuardMoreV229126 의 K10 설명). V22.9.164 Codex 재검토 K-R8: 남 주어와 금액 사이의 결제수단 말 하나(‘카드로’·‘현금으로’·
// ‘국민카드로’·‘계좌로’·‘카카오페이로’ — 위 KAKAO_GUARD_NOT_DONE_PAY_V229164)도 건넌다. ‘반띵 친구가 카드로 24000원 냈어’ 가 내 지출 24,000원으로 저장됐다.
// ‘반띵 내가 카드로 24000원 냈어’ 는 낸 사람이 나라 그대로다.
const KAKAO_GUARD_PAYER_OTHER_V229164 = new RegExp(String.raw`(?:${KAKAO_GUARD_GIVER_V229126.source})\s?(?:(?:먼저|다|전부|모두|혼자|대신|일단|우선|그냥)\s?)?(?:${KAKAO_GUARD_NOT_DONE_PAY_V229164}\s?)?(?:(?:먼저|다|전부|모두|혼자|대신|일단|우선|그냥)\s?)?$`);
const KAKAO_GUARD_NOT_DONE_AFTER_V229153 = new RegExp(String.raw`원?\s?(?:은|는|을|를|도|이|가)?(?:\s?(?:${KAKAO_GUARD_NOT_DONE_ADVERB_V229153}))?(?:\s?${KAKAO_GUARD_NOT_DONE_PAY_V229164})?(?:\s?(?:${KAKAO_GUARD_NOT_DONE_ADVERB_V229153}))?\s?(${KAKAO_GUARD_NOT_DONE_PRED_V229153})(?![가-힣A-Za-z0-9])`, "y");
// V22.9.164 K3(AGY A4-3a): ③(금액이 있는 조각이 그 말로 시작하면 새 거래)의 까닭은 이음 꼴로 새로 시작한 거래(‘결제 안 하고 현금으로 4500원 냄’ — V22.9.153 Codex
// 재검토 P2: 앞 거래의 부정으로 보아 둘 다 막았다)를 막지 않으려던 것이다. 맺는 꼴로 시작해 품목과 금액만 있는 조각(‘안 샀어 커피 4500원’·‘결제 안 했어 점심 9000원’)은
// 새 거래로 읽을 까닭이 없는데 저장됐다(메모 ‘안 커피’, ‘안 샀어 커피 4500원 대신 차 3000원 삼’ 은 커피까지 두 건). 그런 조각은 묻는다 — 서술어와 조각의 첫 금액
// 사이(품목 — 비어도 된다)가 한글·영문 낱말뿐일 때만이다. 이음 꼴로 시작한 조각과 앞날 기록이 된 금액(‘… 내일 살 거야’ — later)은 ③ 그대로 저장한다.
// V22.9.164 Codex 처음 검토 K3: 서술어 앞의 결제수단 말(① 과 같은 말 — ‘카드로 결제 안 했어 점심 9000원’)도 받는다. 그 꼴은 카드 지출 9,000원으로 저장됐다.
const KAKAO_GUARD_NOT_DONE_LEAD_V229164 = new RegExp(String.raw`^(?:(?:${KAKAO_GUARD_NOT_DONE_ADVERB_V229153})\s?)?(?:${KAKAO_GUARD_NOT_DONE_PAY_V229164}\s?)?(?:(?:${KAKAO_GUARD_NOT_DONE_ADVERB_V229153})\s?)?(${KAKAO_GUARD_NOT_DONE_CORE_V229153})\s`);
// V22.9.164 Codex 재검토 K-R3: 품목 칸은 글자 낱말뿐이던 것을, 글자 바로 뒤에 붙은 숫자(상호 ‘GS25’·‘CU2’·‘이마트24’ — 해석기는 금액으로 읽지 않는다)도 받는다.
// ‘카드로 결제 안 했어 GS25 9000원’ 이 카드 지출 9,000원으로 저장됐다. 낱말 머리의 숫자(‘2인’·‘3개’)는 예전처럼 받지 않는다.
const KAKAO_GUARD_NOT_DONE_LEAD_ITEM_V229164 = /^[가-힣A-Za-z0-9 ]{0,24}$/;
const KAKAO_GUARD_NOT_DONE_LEAD_LOOSE_DIGIT_V229164 = /(?:^|[^가-힣A-Za-z0-9])\d/;
const KAKAO_GUARD_NOT_DONE_ONLY_V229153 = new RegExp(String.raw`^(?:(?:은|는|을|를|도|이|가)\s?)?(?:(?:${KAKAO_GUARD_NOT_DONE_ADVERB_V229153})\s?)?(${KAKAO_GUARD_NOT_DONE_PRED_V229153})$`);
const KAKAO_GUARD_NOT_DONE_LINK_V229153 = /(?:고|는데|지만|으니까?|서)$/;
// 문장 끝 부호 뒤의 빈칸 하나에서 나눈다(빈칸 되풀이에 상한 없는 꼴을 쓰지 않는다 — 남는 빈칸은 다듬기가 지운다).
const KAKAO_GUARD_SENTENCE_END_V229153 = /(?<=[.!?…。])\s/;
// 기록 하나의 글(raw_text — 한 건이면 받은 글)을 해석기와 같게 다듬은 글(n). 금액 자리는 그 글에 판정의 낱말이 있을 때만 찾는다(kakaoGuardRowSpansV229153 — 판정 시간:
// 금액 자리 찾기가 이 판정에서 가장 무거운 일이라, 낱말이 없는 기록은 찾지 않는다. 낱말이 없으면 판정이 맞을 수 없으니 결과는 같다).
function kakaoGuardRowTextV229153(row, text, rows) {
  const source = typeof row?.raw_text === "string" ? row.raw_text : rows.length === 1 ? String(text || "") : "";
  if (!source) return null;
  const read = stripCardDigitsV22994(foldInputWidth(source));
  return { read, n: normalizeText(read) };
}
// 글 전체로 보는 첫 거름(낱말이 없으면 기록마다 보지 않는다)은 해석기의 다듬기처럼 폭 없는 글자를 빼고 본다(‘어\u200b제’ 도 해석기에는 ‘어제’ 다).
function kakaoGuardGateTextV229153(text) {
  return String(text || "").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "");
}
// 해석기가 그 글에서 금액으로 인정한 자리(start·end·raw·amount — n 의 자리).
function kakaoGuardRowSpansV229153(rowText, spansOf = findAmountTokenSpans) {
  return spansOf(rowText.read);
}
// 한 번의 판정 안에서 같은 글의 금액 자리는 한 번만 찾는다(기록의 글과 조각이 같은 글인 때가 많다 — 판정 시간). 금액 자리 찾기는 글만 보므로 같은 글이면 결과가 같다.
function kakaoGuardSpanMemoV229153() {
  const memo = new Map();
  return (s) => {
    let spans = memo.get(s);
    if (!spans) { spans = findAmountTokenSpans(s); memo.set(s, spans); }
    return spans;
  };
}
// 끝의 부호·ㅋㅎㅠ·그림 글자를 뗀 글(그것뿐이면 빈 글).
function kakaoGuardNotDoneTrimV229153(s) {
  return kakaoGuardTrimTailV229120(kakaoGuardDropQuestionMarksV229120(kakaoGuardTrimTailV229120(s))).trim();
}
function kakaoGuardNotDoneV229153(text, rows, today, spansOf = findAmountTokenSpans) {
  if (!/안|못|않/.test(kakaoGuardGateTextV229153(text))) return "";
  const pieces = []; // 조각(n — 문장을 다듬은 글을 나눈 것)과 같은 문장의 다음 조각 자리(next, 없으면 -1)
  for (const line of stripCardDigitsV22994(foldInputWidth(String(text || ""))).split(/\r?\n/)) {
    for (const part of line.split(/[;；]/)) { // 다듬기(normalizeText)가 세미콜론·물음표·느낌표를 지우므로 먼저 나눈다
      for (const sentence of part.split(KAKAO_GUARD_SENTENCE_END_V229153)) {
        const bits = kakaoGuardSplitPiecesV229153(normalizeText(sentence)).filter(({ piece }) => piece);
        bits.forEach(({ piece }, j) => pieces.push({ n: piece, next: j + 1 < bits.length ? pieces.length + 1 : -1 }));
      }
    }
  }
  // 조각을 해석기처럼 한 번 더 다듬은 글(t)과 해석기가 인정한 금액 자리(spans — t 의 자리). 필요한 조각만 한 번씩 찾는다.
  const unit = (i) => pieces[i].u || (pieces[i].u = { t: normalizeText(pieces[i].n), spans: spansOf(pieces[i].n) });
  let ahead = null; // 앞날 기록과 짝지은 금액 자리(‘조각:차례’)
  if (rows.some((row) => String(row.transaction_date || "") > today)) {
    const queue = new Map();
    for (const row of rows) {
      const value = Number(row.amount);
      if (!queue.has(value)) queue.set(value, []);
      queue.get(value).push(String(row.transaction_date || "") > today);
    }
    ahead = new Set();
    pieces.forEach((_, i) => unit(i).spans.forEach((span, k) => { if (queue.get(span.amount)?.shift()) ahead.add(`${i}:${k}`); }));
  }
  const later = (i, k) => !!ahead && ahead.has(`${i}:${k}`);
  let scanned = 0;
  let last = null; // 앞 조각들의 마지막 금액 자리(②) — 조각을 차례로 한 번씩만 본다
  const before = (i) => {
    for (; scanned < i; scanned += 1) {
      const { spans } = unit(scanned);
      if (spans.length) last = { i: scanned, k: spans.length - 1 };
    }
    return last;
  };
  const said = (s) => s.replace(/\s/g, " ").trim(); // 다듬은 글의 빈칸은 한 칸씩이다(위 정규식의 \s?) — 빈칸 되풀이에 상한 없는 꼴을 쓰지 않는다
  for (let i = 0; i < pieces.length; i += 1) {
    if (!/안|못|않/.test(pieces[i].n)) continue;
    const { t, spans } = unit(i);
    if (!spans.length) {
      const only = kakaoGuardNotDoneTrimV229153(t).match(KAKAO_GUARD_NOT_DONE_ONLY_V229153);
      const prev = only ? before(i) : null;
      if (prev && !later(prev.i, prev.k)) return said(only[1]);
      continue;
    }
    // V22.9.164 K3: 맺는 꼴 서술어로 시작해 품목 + 금액이 오는 조각(KAKAO_GUARD_NOT_DONE_LEAD_V229164 설명).
    const lead = t.match(KAKAO_GUARD_NOT_DONE_LEAD_V229164);
    const leadItem = lead && lead[0].length <= spans[0].start ? t.slice(lead[0].length, spans[0].start) : null;
    if (leadItem !== null && KAKAO_GUARD_NOT_DONE_LEAD_ITEM_V229164.test(leadItem) && !KAKAO_GUARD_NOT_DONE_LEAD_LOOSE_DIGIT_V229164.test(leadItem) && !later(i, 0)) return said(lead[1]);
    for (let k = 0; k < spans.length; k += 1) {
      KAKAO_GUARD_NOT_DONE_AFTER_V229153.lastIndex = spans[k].end;
      const m = KAKAO_GUARD_NOT_DONE_AFTER_V229153.exec(t);
      if (!m) continue;
      const end = m.index + m[0].length;
      if (k + 1 < spans.length && end > spans[k + 1].start) continue;
      if (k + 1 === spans.length && KAKAO_GUARD_NOT_DONE_LINK_V229153.test(m[1])) {
        if (kakaoGuardNotDoneTrimV229153(t.slice(end))) continue; // 이음 꼴 뒤에 같은 돈을 이어 말했다
        const next = pieces[i].next;
        if (next >= 0 && !unit(next).spans.length) continue; // 같은 문장의 금액 없는 다음 조각으로 이어 말했다
      }
      if (!later(i, k)) return said(m[1]);
    }
  }
  return "";
}
// V22.9.153: quickInputDate 의 날짜 말과 같다(그 함수는 화면 자산에도 실려 고치지 않고 여기 옮겨 적는다 — 그쪽 목록이 바뀌면 함께 바꾼다). 경계는 그 함수보다 넓게
// 조사 은·는·도·에·엔·부터까지 본다(묻기만 하는 판정이라 넓혀도 저장되는 날짜는 바뀌지 않는다).
const KAKAO_GUARD_DAY_WORD_V229153 = /(?:^|\s)(그끄저께|그끄제|엊그저께|엊그제|그저께|그제|어젯밤|엊저녁|어제|전날|오늘|금일|지금|방금|내일|모레)(?=(?:아침|점심|저녁|밤|새벽|오전|오후)?(?:은|는|도|에|엔|부터)?(?:\s|$))/g;
const KAKAO_GUARD_DAY_ANY_V229153 = /그끄저께|그끄제|엊그저께|엊그제|그저께|그제|어젯밤|엊저녁|어제|전날|오늘|금일|지금|방금|내일|모레/g;
const KAKAO_GUARD_DAY_SHIFT_V229153 = { 그끄저께: -3, 그끄제: -3, 엊그저께: -2, 엊그제: -2, 그저께: -2, 그제: -2, 어젯밤: -1, 엊저녁: -1, 어제: -1, 전날: -1, 내일: 1, 모레: 2 };
function kakaoGuardTwoDatesV229153(text, rows, today, spansOf = findAmountTokenSpans) {
  if ((kakaoGuardGateTextV229153(text).match(KAKAO_GUARD_DAY_ANY_V229153) || []).length < 2) return null; // 날짜 말이 둘 없으면 기록마다 보지 않는다
  for (const row of rows) {
    const money = kakaoGuardRowTextV229153(row, text, rows);
    if (!money || (money.n.match(KAKAO_GUARD_DAY_ANY_V229153) || []).length < 2) continue; // 그 기록의 글에 날짜 말이 둘 없으면 금액 자리를 찾지 않는다
    const spans = kakaoGuardRowSpansV229153(money, spansOf);
    if (!spans.length) continue;
    const moneyAt = spans[spans.length - 1].start;
    const seen = new Map();
    for (const m of money.n.matchAll(KAKAO_GUARD_DAY_WORD_V229153)) {
      if (m.index + m[0].length - m[1].length >= moneyAt) break;
      const shift = KAKAO_GUARD_DAY_SHIFT_V229153[m[1]] || 0;
      if (!seen.has(shift)) seen.set(shift, m[1]);
    }
    if (seen.size > 1) return [...seen].slice(0, 2).map(([shift, word]) => ({ word, date: kakaoGuardDateAfterV229120(today, shift) }));
  }
  // V22.9.185 N47: ‘어제 치킨 먹었는데 오늘 또 치킨 20000’ 은 ‘또’ 에서 나뉘어 앞 조각이 버려지고 뒤 기록이 어제가 됐다 — 버린 조각의 마지막 날 말과 다른 날로 저장될 기록이 있으면 묻는다.
  for (const piece of Array.isArray(rows?.droppedV229165) ? rows.droppedV229165 : []) {
    const seen = new Map();
    for (const m of kakaoGuardNormV229120(piece).matchAll(KAKAO_GUARD_DAY_WORD_V229153)) {
      const shift = KAKAO_GUARD_DAY_SHIFT_V229153[m[1]] || 0;
      seen.delete(shift);
      seen.set(shift, m[1]);
    }
    const said = [...seen].slice(-2).map(([shift, word]) => ({ word, date: kakaoGuardDateAfterV229120(today, shift) }));
    if (said.length > 1 && rows.some((row) => String(row.transaction_date || "") !== said[1].date)) return said;
  }
  return null;
}
// V22.9.153: 금액 자리 바로 뒤에서만 맞춰 보는 꼴은 끈끈이(y) 정규식으로 그 자리에서 한 번만 본다(금액 자리마다 글 끝까지 다시 훑지 않는다 — 판정 시간이 길이에 비례).
// intent 의 끝난 낱말: 주다·보다·드리다·놓다·두다가 낱말 경계까지 끝난 꼴만 예외다(‘보류’·‘보고서’ 는 아니다). 앞 낱말 끝 ‘가’ 를 빼고 맞춰 볼 때도 같은 예외다(‘가?’).
const KAKAO_GUARD_INTENT_DONE_V229153 = "(?:보|주|드리|놓|두)(?:다|고|니|니까|면|며|는|던|세요|셔서|셨어|셨다|셨음|셨네|셨는데)?|(?:봐|줘|드려|놔|둬)(?:서|요|도)?"
  + "|(?:봤|줬|드렸|놨|뒀)(?:어|다|고|음|지|네|는데|어요|습니다)?|봄|본|볼|줌|준|줄|드림|놓음|둠|둔";
const KAKAO_GUARD_INTENT_AT_V229153 = new RegExp(String.raw`원?\s?(?:을|를|은|는|도|만|으로|로)?\s?(?:[가-힣A-Za-z]{1,8}\s)?([가-힣]{0,6}(?:(?<!데)려다가?|려던|려고\s?(?:했|하다가?|하던)|려구\s?(?:했|하다가?)|려\s?했))`
  + String.raw`(?!가?\s?(?:${KAKAO_GUARD_INTENT_DONE_V229153})(?![가-힣]))`, "y");
const KAKAO_GUARD_REPEAT_AT_V229153 = /원?\s?씩\s?((?:두|세|네|다섯|여섯|일곱|여덟|아홉|열|[2-9]|[1-9]\d)\s?(?:번|회|차례))(?!\s?째|차)/y;
const KAKAO_GUARD_PCT_OFF_V229153 = String.raw`(?:\d{1,2}(?:\.\d)?\s?(?:%|퍼센트|프로|퍼)\s?(?:할인|세일|디씨|DC|off|오프(?!라인))|(?:할인|세일)\s?\d{1,2}(?:\.\d)?\s?(?:%|퍼센트|프로)|반(?:값|액)(?:에|으로|이|이라)?(?![가-힣]))`;
const KAKAO_GUARD_PCT_ANY_V229153 = new RegExp(KAKAO_GUARD_PCT_OFF_V229153, "i");
const KAKAO_GUARD_PCT_AT_V229153 = new RegExp(String.raw`원?\s?${KAKAO_GUARD_PCT_OFF_V229153}`, "iy");
// 금액 바로 뒤 퍼센트 할인 다음이 ‘된 가격에(으로)’·‘가격에’·‘가(로·에)’ 면 그 금액은 할인된 값(낸 값)이다(‘6만원 50% 할인된 가격에 샀어’·‘6만원 30% 세일가’).
const KAKAO_GUARD_PAID_AT_V229153 = /(?:\s?(?:된\s?)?가격\s?(?:에|으로)|가(?:로|에)?)(?![가-힣])/y;
const KAKAO_GUARD_LIST_MARK_BEFORE_V229153 = /(?:정가|정상가|원가|원래|소비자가|출고가)\s?(?:는|은|가|이|도)?\s?$/;
const KAKAO_GUARD_LIST_MARK_AT_V229153 = /원?\s?짜리/y;
const KAKAO_GUARD_SALE_WORD_V229153 = /할인|세일|반값|반액|디씨/;
// 셋 판정(intent·repeat·list_price)의 낱말이 하나도 없는 말은 조각을 나누지 않는다(판정 시간).
const KAKAO_GUARD_MORE_CUE_V229153 = /려다|려던|려고|려구|려\s?했|씩|짜리|정가|정상가|원가|원래|소비자가|출고가|%|퍼|프로|반값|반액|할인|세일|디씨|dc|off|오프/i;
const KAKAO_GUARD_PIECE_SPLIT_V229153 = /\s?((?<!\d),(?!\d)|,(?!\d)|(?<!\d),|(?<=\s)\/|\/(?=\s)|·|(?<=^|\s)(?:그리고|또|추가로|다음으로)\s|(?<=[가-힣]{2})(?:랑|하고)\s)\s?/;
// 다듬은 글을 해석기의 조각으로 나눈다: 조각(piece)과 그 뒤에서 나눈 말(sep — 마지막 조각은 빈 글).
function kakaoGuardSplitPiecesV229153(n) {
  const bits = String(n || "").split(KAKAO_GUARD_PIECE_SPLIT_V229153);
  const out = [];
  for (let b = 0; b < bits.length; b += 2) out.push({ piece: bits[b] || "", sep: bits[b + 1] || "" });
  return out;
}
// 같은 기록의 조각(위 설명)마다 해석기와 같게 다듬은 글(t)과 해석기가 인정한 금액 자리(spans — t 의 자리). 해석기(parseMultipleTransactions)처럼 글 전체를 접고 카드 끝
// 번호를 뗀 뒤 줄을 다듬어 나누고, 조각의 금액은 해석기의 parseTransaction 처럼 조각을 다시 다듬어 읽는다(다듬기는 두 번 하면 띄어 쓴 한글 수 ‘삼만 이천 오백원’ 이 달라질
// 수 있어 해석기와 같은 횟수로 한다). next = 쉼표·‘하고’ 로 나뉜 같은 줄의 다음 조각(정가 표시 금액의 할인 묶음 — list_price).
function kakaoGuardPiecesV229153(raw, spansOf = findAmountTokenSpans) {
  const pieces = [];
  for (const line of stripCardDigitsV22994(foldInputWidth(raw)).split("\n")) {
    for (const part of line.split(/[;；]/)) { // 다듬기(normalizeText)가 세미콜론을 지우므로 먼저 나눈다
      const bits = kakaoGuardSplitPiecesV229153(normalizeText(part));
      bits.forEach(({ piece, sep }, b) => {
        if (!piece || !KAKAO_GUARD_MORE_CUE_V229153.test(piece)) return; // 셋 판정의 낱말이 없는 조각은 금액 자리를 찾지 않는다(판정 시간)
        const spans = spansOf(piece);
        if (spans.length) pieces.push({ t: normalizeText(piece), spans, next: /^(?:,|하고)/.test(sep) && b + 1 < bits.length ? bits[b + 1].piece : "" });
      });
    }
  }
  return pieces;
}
// 적용 3(Codex 재검토 P1·P2): 해석기와 같은 판단을 쓴다 — 해석기가 읽은 글(stripCardDigitsV22994 로 실제로 뗀 결과)을 다시 만들어 그 글에 남은 꼴만 본다(예전에는
// ‘뗄 꼴’ 을 따로 판단해, 예전 규칙이 앞 꼴을 떼고 새 규칙을 건너뛴 줄의 뒤 꼴 5670 을 뗐다고 보고 넘어갔다). 남은 꼴은 아래일 때만 넘어가고 나머지는 묻는다.
//   ① 네 자리 수가 기록 금액으로 쓰이지 않았다: 그 값의 기록 수가 글에 단위(원·만·천)를 붙여 적은 같은 값 금액 자리 수보다 많지 않다(값만 보면 승인액이 끝 번호와
//      같은 ‘[Web발신] 삼성카드 1230 승인 1,230원 …’ 을 되물었다).
//   ② ‘결제’·‘승인’ 없이 같은 거래 조각에 다른 결제수단이 있고 그 조각에 다른 금액이 없다(카드별 금액 — ‘점심 신한카드 5000 3000원은 현금으로 냄’). 조각에 금액이
//      더 있으면(‘삼성카드 1230 5000원 커피 현금 3000원’) 그 결제수단은 다른 거래의 것일 수 있어 묻는다.
//   ③ 같은 거래 조각에 합계 말 + 금액이 있고 해석기가 그 합계 끝말을 뺐다(합계 값이 기록 금액에 없다 — 합이 맞았다, ‘삼성카드 5000 결제 3000원 합 8000원’ = 5,000 +
//      3,000원). 합계 값이 기록으로 남았으면 네 자리 수가 금액인지 모르므로 묻는다.
function kakaoGuardCardDigitsV229153(text, rows) {
  const raw = String(text || "");
  if (!/카드/.test(raw)) return null;
  const lines = stripCardDigitsV22994(foldInputWidth(raw)).split(/\r?\n/);
  const amounts = new Map();
  for (const row of rows) amounts.set(Number(row.amount), (amounts.get(Number(row.amount)) || 0) + 1);
  let written = null; // 글에 단위를 붙여 적은 금액 자리 수(값마다) — 남은 꼴의 네 자리 수가 기록 금액과 값이 같을 때 한 번만 센다
  for (const line of lines) {
    const { folded, shapes } = cardDigitsShapesV229153(line);
    for (const shape of shapes) {
      const digits = Number(shape.digits);
      const used = amounts.get(digits) || 0;
      if (!used) continue;
      if (!written) {
        written = new Map();
        for (const one of lines) for (const span of findAmountTokenSpans(one)) if (/[원만천]/.test(span.raw)) written.set(span.amount, (written.get(span.amount) || 0) + 1);
      }
      if (used <= (written.get(digits) || 0)) continue;
      if (!shape.approval && shape.method && !findAmountTokenSpans(folded.slice(shape.from, shape.to)).length) continue;
      if (shape.total >= 0) {
        const total = findAmountTokenSpans(folded.slice(shape.total, shape.to))[0]?.amount;
        if (total && !amounts.has(total)) continue;
      }
      return { kind: "card_digits", text: `‘${shape.card} ${shape.digits}’의 숫자가 카드 끝 번호인지 금액인지 몰라서 저장하지 않았어요.\n금액이면 ‘${shape.digits}원’처럼 원을 붙이고, 카드 끝 번호면 빼고 다시 보내 주세요.\n예: 신한카드 5000원`, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
    }
  }
  return null;
}
function kakaoGuardMoreV229153(text, rows, spansOf = findAmountTokenSpans) {
  const raw = String(text || "").replace(/\r/g, "");
  // 카드 승인 문자로 읽힌 기록은 보지 않는다(kakaoGuardMoreV229126 과 같은 조건).
  if (rows.length === 1 && /승인/.test(raw) && (KAKAO_NOTICE_WEB_TAG_V229122.test(raw) || KAKAO_NOTICE_MASKED_NAME_V229122.test(raw) || KAKAO_GUARD_SMS_MARK_V229126.test(raw))) return null;
  if (!KAKAO_GUARD_MORE_CUE_V229153.test(kakaoGuardGateTextV229153(raw))) return null;
  const amounts = new Set(rows.map((row) => Number(row.amount)));
  const ask = (kind, body) => ({ kind, text: body, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 });
  const at = (re, t, pos) => { re.lastIndex = pos; return re.exec(t); };
  const pieces = kakaoGuardPiecesV229153(raw, spansOf);
  // 기록 금액(해석기가 낸 기록의 금액과 값이 같은 자리)만 본다. 답에는 글에 적힌 금액 그대로(raw) 보인다.
  for (const { t, spans } of pieces) {
    for (const span of spans) {
      if (!amounts.has(span.amount)) continue;
      const intent = at(KAKAO_GUARD_INTENT_AT_V229153, t, span.end);
      if (intent) return ask("intent", `‘${intent[1]}’ 앞의 금액(${span.raw})은 하려던 금액으로 보여서 저장하지 않았어요.\n실제로 쓰거나 보낸 금액만 다시 보내 주세요.\n예: 편의점 6800원`);
    }
  }
  for (const { t, spans } of pieces) {
    for (let k = 0; k < spans.length; k += 1) {
      if (!amounts.has(spans[k].amount)) continue;
      const repeat = at(KAKAO_GUARD_REPEAT_AT_V229153, t, spans[k].end);
      if (!repeat || t.slice(spans[k].end, k + 1 < spans.length ? spans[k + 1].start : t.length).includes("할부")) continue; // 그 금액 뒤의 할부만(앞 거래의 할부는 아니다)
      return ask("repeat", `‘${spans[k].raw}씩 ${repeat[1]}’처럼 같은 금액을 여러 번 낸 말로 보여서 저장하지 않았어요.\n모두 더한 금액으로 다시 보내 주세요.\n예: 버스비 2800원`);
    }
  }
  for (const { t, spans, next } of pieces) {
    for (let k = 0; k < spans.length; k += 1) {
      const span = spans[k];
      if (!amounts.has(span.amount)) continue;
      const pct = at(KAKAO_GUARD_PCT_AT_V229153, t, span.end);
      // ‘N% 할인가·할인된 가격에’ 는 낸 값이다 — 같은 조각에 뒤 금액이 없을 때만(있으면 뒤 금액이 낸 값이다).
      let listed = !!pct && (!at(KAKAO_GUARD_PAID_AT_V229153, t, pct.index + pct[0].length) || k + 1 < spans.length);
      const markedBefore = KAKAO_GUARD_LIST_MARK_BEFORE_V229153.test(t.slice(Math.max(0, span.start - 12), span.start));
      if (!listed && (at(KAKAO_GUARD_LIST_MARK_AT_V229153, t, span.end) || markedBefore)) {
        let after = t.slice(span.end, k + 1 < spans.length ? spans[k + 1].start : t.length);
        let paid = k + 1 < spans.length;
        if (!paid && next) { // 조각의 마지막 금액이면 쉼표·‘하고’ 로 이어진 다음 조각의 첫 금액 앞까지 같은 묶음이다
          const nextText = normalizeText(next);
          const nextSpans = spansOf(next);
          after += ` ${nextText.slice(0, nextSpans.length ? nextSpans[0].start : nextText.length)}`;
          paid = nextSpans.length > 0;
        }
        listed = KAKAO_GUARD_PCT_ANY_V229153.test(after) || (KAKAO_GUARD_SALE_WORD_V229153.test(after) && paid);
        // V22.9.164 Codex 재검토 K-R5: 정가·원래·원가 같은 말 바로 뒤 금액(‘원래 30000원’)이 기록이 됐고 같은 조각에 돈다운 금액이 하나 더 있으면(앞이든 뒤든) 할인 전
        // 가격이다 — ‘할인된 가격 27000원 원래 30000원’ 이 두 건 57,000원으로 저장됐다(할인 말이 정가 금액 뒤에 올 때만 보았다). 다른 금액이 없는 ‘정가 30000원 옷 샀어’ 는 그대로다.
        if (!listed && markedBefore) listed = spans.some((other, j) => j !== k && (/[원천만억]/.test(other.raw) || other.amount >= 1000));
      }
      if (listed) return ask("list_price", `할인 전 가격으로 보이는 금액(${span.raw})이 기록으로 읽혀서 저장하지 않았어요.\n실제로 낸 금액만 다시 보내 주세요.\n예: 다이소 7000원`);
    }
  }
  return null;
}
// V22.9.153: 위 여섯 판정을 차례로 본다(예전 안전망이 모두 받지 않은 말에만 — kakaoRecordGuardV229120 의 끝).
function kakaoGuardNewV229153(text, rows, today) {
  const spansOf = kakaoGuardSpanMemoV229153();
  const browse = [["오늘기록", "오늘기록"], ["이번달요약", "이번달요약"]];
  const card = kakaoGuardCardDigitsV229153(text, rows);
  if (card) return card;
  const notDone = kakaoGuardNotDoneV229153(text, rows, today, spansOf);
  if (notDone) {
    return { kind: "not_done", text: `‘${notDone}’ 부분이 아직 쓰거나 받지 않은 돈으로 보여서 기록하지 않았어요.\n이미 쓰거나 받은 돈이면 ‘커피 4500원’처럼 보내 주세요.\n미리 적어 둘 거면 ‘내일 관리비 187000원’처럼 날짜를 붙여 주세요.`, quickReplies: browse };
  }
  const twoDates = kakaoGuardTwoDatesV229153(text, rows, today, spansOf);
  if (twoDates) {
    const day = (ymd) => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`;
    return { kind: "two_dates", text: `날짜로 보이는 말이 둘(‘${twoDates[0].word}’ ${day(twoDates[0].date)}, ‘${twoDates[1].word}’ ${day(twoDates[1].date)})이라 어느 날 기록인지 몰라 저장하지 않았어요.\n그날 날짜 하나만 넣어 다시 보내 주세요.\n예: 어제 편의점 3500원`, quickReplies: [["오늘기록", "오늘기록"]] };
  }
  return kakaoGuardMoreV229153(text, rows, spansOf);
}

// V22.9.159(제보 점검 2026-12-05 — K4·K5·K6): 아래 세 꼴은 예전 안전망이 모두 받지 않은 말에만 본다(kakaoRecordGuardV229120 의 끝). 읽는 규칙은 그대로 두고
// 저장하지 않고 되묻는다. 앞에 ‘지출’·‘수입’ 을 붙인 말(되묻기 단추가 보내는 글)은 K4·K5 를 보지 않는다 — 그 구분 그대로 저장한다.
//  K5 내 계좌 사이 이체: ‘내 통장에서 … 내 다른 통장으로’·‘통장 간 이체’·‘계좌 간 이체’·‘내 계좌로 … 옮김’ 은 쓴 돈이 아니다(예전에는 계좌이체 지출로 저장).
//     분명한 이 꼴만 본다(‘적금 통장으로 50만원 이체’·‘월세 50만원 이체’ 는 예전 그대로). 정산에서 저축·투자를 빼는 일은 하지 않는다(결정 대기).
//  K4 받은 돈 방향: 준 사람(이·가·께서) + ‘나한테·나에게·내게·저한테·제게’ + 보냈·입금했·송금했·이체했 은 들어온 돈일 수 있다(예전에는 지출로 저장).
//     맺는 꼴 ‘보냄·송금함·이체함’(띄어 쓴 ‘송금 함’·‘이체 함’ 포함)도 같다 — 낱말 끝일 때만 본다(뒤에 글자가 붙으면 보지 않는다).
//     (처음에는 ‘입금함’ 을 4차 E(KAKAO_GUARD_GIVE_V229126)에 맡겨 넣지 않았다 — Codex 처음 검토 #12 에서 넣었다, 아래.)
//     V22.9.126 4차 E(‘보내줬’ 꼴)와 같은 되묻기 답(kakaoGuardTypeConflictReplyV229126)이다. 지출로 읽힌 한 건만 본다.
//  K6 한글 금액 띄어쓰기: ‘택시 만삼천 이백원’ 이 13,000원·200원 두 건으로 갈렸다(공용 해석 함수 client/shared-input-nlu.js 는 웹 자산에도 실려 이 판에서 고치지 않는다).
//     한 줄의 한글 수 금액 둘이 빈칸만 사이에 두고 이어지고(사이에 메모 글이 없음), 뒤 금액이 앞 금액의 끝자리 단위보다 작고(13,000 뒤 200), 실제로 두 건으로 읽혔을 때만 되묻는다
//     (‘커피 사천 오백원’·‘회비 삼만 오천원’·‘택시 만 삼천 이백원’ 처럼 한 건으로 읽힌 말은 그대로 저장한다).
// Codex 처음 검토(2026-12-05) 고침:
//  #11 K4·K5 는 원문 줄마다 본다. 앞에 ‘지출’·‘수입’ 을 붙인 줄은 그 줄만 건너뛰고(예전에는 첫 줄의 구분이 묶음 전체에 닿았다), 그 줄의 기록은 한 줄 글이면
//      받은 기록, 여러 줄이면 그 줄만 다시 읽은 기록이다(해석기도 줄을 먼저 나누고 줄마다 같은 규칙으로 읽는다). 한 줄이라도 걸리면 묶음 전체를 저장하지 않는다.
//  #12 K4 는 준 사람(이·가·께서 로 끝나는 낱말 — 호칭 목록만이 아님) 뒤에서 ‘나한테’ 류·금액·맺는 송금 말이 한 마디(사이에 이음꼴 없음)에 있을 때만 본다.
//      맺는 꼴만 본다(‘보냈던·보낸·보낼’ 처럼 이름씨를 꾸미는 꼴은 아니다 — ‘친구가 나한테 보냈던 택배 반송비 3500원’ 에서 보낸 것은 택배). ‘입금함’ 도 맺는 꼴이다
//      (4차 E 가 받지 않은 ‘친구가 급하다고 해서 나한테 5만원 입금함’ — 준 사람과 맺는 말 사이의 이음꼴은 그 판정의 조건 — 도 되묻는다).
//  #13 K5 는 수수료 줄·수입으로 읽힌 줄을 보지 않는다(‘계좌 간 이체 수수료 500원’·‘계좌 간 이체로 급여 300만원 받았어’).
//  #14 K6 의 합계는 같은 줄의 기록과만 맞대 본다. 긴 줄(120자 넘음)은 한글 수 쌍 둘레만 잘라 본다(예전에는 긴 줄을 건너뛰어 갈린 금액이 그대로 저장됐다).
//  #15 K6 의 앞 금액 끝자리 단위는 끝 글자로 정한다 — 끝이 수사(일~구)면 일의 자리(‘백오원 십원’ 은 105원·10원 두 건이다).
// Codex 재검토(2026-12-05) 고침:
//  · 확인하지 못한 후보가 남으면 묶음 전체를 저장하지 않는다 — 다시 읽기 25줄 상한을 넘은 받은 돈·내 계좌 줄(direction_unchecked), 창 여덟 개를 넘은
//    한글 수 쌍(korean_split — 숫자로 다시), 받은 돈 마디 걸음 상한, 한 줄에 기록이 둘 이상이라 마디와 기록을 맞대지 못한 줄(type_conflict).
//  · K4 맺는 꼴을 59e98568 이 되묻던 만큼 되돌린다(…더라·…었어 …). 송금 말 바로 뒤의 금액(‘보냈어 5만원’)도 그 마디의 금액이다.
//    꾸미는 꼴 뒤 받는 쪽 낱말에서 마디가 끊긴다(‘민수가 나한테 추천한 기부처에 5만원 보냈어’ 는 저장).
//  · K4 는 줄 하나를 한 번씩만 훑는다(낱말 표·자리 표·앞으로만 가는 손가락 — 예전에는 ‘나한테’ 마다 송금 말·낱말을 모두 다시 훑어 975자에서 47 ms).
//  · #13 의 수수료·수입 예외는 그 금액에만 쓴다(‘수수료 없이 내 계좌로 50만원 옮김’·‘급여 300만원 받았어, 내 계좌로 5만원 옮김’ 은 다시 저장하지 않는다).
//  · K6 의 뒤 한글 수는 해석기가 금액으로 읽는 꼴일 때만 쌍으로 센다(‘할 일 일정’ 은 창을 쓰지 않는다).
const KAKAO_GUARD_OWN_TRANSFER_V229159 = [
  /(?<![가-힣])내\s?(?:통장|계좌)[^\n]{0,20}?에서[^\n]{0,40}?(?<![가-힣])내\s?(?:다른\s?)?(?:통장|계좌)/,
  /(?:통장|계좌)\s?간\s?이체/,
  /(?<![가-힣])내\s?(?:통장|계좌)(?:으로|로)[^\n]{0,20}?옮/,
];
const KAKAO_GUARD_TO_ME_V229159 = /(?<![가-힣])(?:나한테|나에게|내게|저한테|저에게|제게)(?![가-힣])/;
const KAKAO_GUARD_TO_ME_ALL_V229159 = new RegExp(KAKAO_GUARD_TO_ME_V229159.source, "g");
// 맺는 송금 말(낱말 끝): 보냈·보냈어/다/음/네/지/당/습니다/대/래(+요)·보냄·입금/송금/이체 했…·입금/송금/이체 함. 줄은 정규화돼 빈칸이 하나다.
// Codex 재검토: 59e98568 이 되묻던 맺는 꼴을 다시 본다 — …더라(고·구)·…었어/었다/었음/었네/었지/었습니다·…구나·…군·…잖아·…거든(+요, 했 꼴도 같다).
// 이름씨를 꾸미거나 뒤로 잇는 꼴(보냈던·보냈더니·보냈는데·보냈고·보냈다고)은 그대로 보지 않는다.
const KAKAO_GUARD_SENT_END_V229159 = "(?:어|다|음|네|지|당|습니다|대|래|더라(?:고|구)?|었(?:어|다|음|네|지|습니다)|구나|군|잖아|거든)";
const KAKAO_GUARD_SENT_V229159 = new RegExp(`(?:보냈${KAKAO_GUARD_SENT_END_V229159}?|보냄|(?:입금|송금|이체) ?(?:했${KAKAO_GUARD_SENT_END_V229159}?|함))요?(?![가-힣])`, "g");
// 준 사람: ‘나한테’ 류 앞의 이·가·께서 로 끝나는 낱말. 이 로 끝나는 어찌씨는 사람이 아니다.
const KAKAO_GUARD_SUBJECT_V229159 = /^[가-힣A-Za-z0-9]{1,12}(?:이|가|께서)$/;
const KAKAO_GUARD_SUBJECT_NOT_V229159 = /^(?:같이|많이|깊이|높이|굳이|일찍이|깨끗이|똑같이|가까이|없이|틈틈이|곰곰이|낱낱이|일일이|번번이|겹겹이|간간이|고이|길이|기꺼이|새로이|헛되이|가벼이|너그러이|반가이|즐거이|쉬이|버젓이|느긋이|따뜻이|뚜렷이|넉넉이)$/;
// Codex 재검토(거짓 되묻기): ‘민수가 나한테 추천한 기부처에 5만원 보냈어’ 에서 ‘나한테’ 는 꾸미는 말(추천한)에 걸리고, 돈을 받는 쪽은 그 뒤의 ‘기부처에’ 다.
// ‘나한테’ 뒤에 꾸미는 꼴 낱말(…한·…된·…던·…준, 두 글자 이상)이 있고 그 뒤에 받는 쪽 토씨 낱말(…에·…에게·…한테·…께)이 오면 그 자리에서 마디가 끊긴다.
// 때를 나타내는 ‘…날에·…때에·…김에’ 같은 낱말은 받는 쪽으로 세지 않는다(‘민수가 나한테 약속한 날에 5만원 보냈어’ 는 예전처럼 되묻는다).
const KAKAO_GUARD_ADNOMINAL_V229159 = /^[가-힣]{1,10}(?:한|된|던|준)$/;
const KAKAO_GUARD_DATIVE_V229159 = /^(?![가-힣]*(?:날|때|후|뒤|전|김|중|참|끝|다음|사이|동안|아침|점심|저녁|밤|낮|오전|오후|주말|번)에$)[가-힣A-Za-z0-9]{1,12}(?:에|에게|한테|께)$/;
// 받은 돈 마디를 찾는 걸음(‘나한테’ 류 하나·송금 말 손가락 한 칸이 한 걸음) 상한 — 넘으면 확인하지 못한 것으로 보고 저장하지 않는다(보통 글은 닿지 않는다).
const KAKAO_GUARD_SENT_STEPS_MAX_V229159 = 256;
const KAKAO_GUARD_HAN_AMOUNT_V229159 = /^[일이삼사오육칠팔구십백천만억]+$/;
const KAKAO_GUARD_HAN_UNIT_VALUE_V229159 = Object.freeze({ 십: 10, 백: 100, 천: 1000, 만: 10000, 억: 100000000 });
// 금액 자리 찾기(findAmountTokenSpans)는 긴 숫자 줄에서 길이보다 빨리 느려지므로, 한글 수 둘이 빈칸 하나를 두고 붙은 줄(정규화한 줄은 빈칸이 하나)에서만 부른다.
// 120자까지는 줄 전체, 그보다 긴 줄은 쌍마다 앞뒤 24자 창(쌍 여덟 개까지 — 넘으면 확인하지 못한 것으로 본다)에서만 부른다.
// Codex 재검토: 뒤 한글 수는 해석기가 금액으로 읽는 꼴일 때만 쌍으로 센다 — 한글 수 줄 뒤가 ‘원’·한글 아닌 글자·줄 끝일 때(해석기는 ‘이백에’·‘이백씩’·‘일정’ 의
// ‘일’ 을 금액으로 읽지 않는다). 예전에는 ‘할 일 일정’ 같은 글도 창을 써서 긴 메모 끝의 ‘택시 만삼천 이백원’ 까지 창이 닿지 않았다.
// 뒤 수는 앞보기로만 보아(먹지 않아) ‘만 삼천 이백원’ 처럼 이어진 쌍도 하나씩 센다.
const KAKAO_GUARD_HAN_PAIR_V229159 = /[일이삼사오육칠팔구십백천만억](?: ?원)? (?=[일이삼사오육칠팔구십백천만억]+(?:원|[^가-힣]|$))/;
const KAKAO_GUARD_HAN_PAIRS_V229159 = new RegExp(KAKAO_GUARD_HAN_PAIR_V229159.source, "g");
const KAKAO_GUARD_SPLIT_LINE_MAX_V229159 = 120;
const KAKAO_GUARD_SPLIT_WINDOW_V229159 = 24;
const KAKAO_GUARD_SPLIT_WINDOWS_MAX_V229159 = 8;
function kakaoGuardCommasV229159(value) {
  return String(Math.trunc(Number(value) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
// 예시·단추에 쓰는 금액 글(‘90만원’·‘4500원’ — 해석기가 같은 금액으로 읽는 꼴).
function kakaoGuardWonTextV229159(amount) {
  const value = Math.trunc(Number(amount) || 0);
  return value > 0 && value % 10000 === 0 ? `${value / 10000}만원` : `${value}원`;
}
// K4 마디 찾기(Codex 재검토 — 줄 하나를 한 번씩만 훑는다. 예전에는 ‘나한테’ 마다 송금 말을 모두 다시 훑고 그때마다 낱말 전체를 다시 봐서 975자에서 47 ms 였다):
// 낱말(이음꼴·꾸미는 꼴·받는 쪽 토씨 표시)·‘나한테’ 류 자리·맺는 송금 말 자리를 한 번씩 구한다. ‘나한테’ 마다 그 뒤에서 마디를 끊는 첫 자리(이음꼴 낱말의 끝,
// 꾸미는 꼴 뒤 받는 쪽 낱말의 끝)를 미리 구한 표로 바로 찾고, 그 앞의 송금 말만 그 마디의 것이다(끊는 자리는 뒤로 갈수록 늘 끊겨 있다). 송금 말 찾기는 앞으로만
// 가는 손가락 하나와 두 갈래 찾기로 한다. 마디 = 준 사람(이·가·께서 — 어찌씨 빼고) 뒤의 ‘나한테’ 류 … 끊기기 전의 맺는 송금 말(앞이 ‘안·못’ 이면 뺀다).
// 걸음(‘나한테’ 하나·손가락 한 칸이 한 걸음)이 상한을 넘으면 확인하지 못한 것으로 돌려준다(부르는 쪽이 저장하지 않는다).
function kakaoGuardSentToMeClausesV229159(t, probe = null) {
  const out = { clauses: [], unchecked: false, subjectEnd: Infinity, linkBetween: () => true };
  const words = kakaoGuardWordsV229120(t);
  const n = words.length;
  const linkPrefix = new Array(n + 1).fill(0);
  const nextLink = new Array(n + 1).fill(n);
  const nextAdn = new Array(n + 1).fill(n);
  const nextDat = new Array(n + 1).fill(n);
  let subjectEnd = Infinity;
  for (let i = 0; i < n; i += 1) {
    const core = words[i].core;
    if (subjectEnd === Infinity && KAKAO_GUARD_SUBJECT_V229159.test(core) && !KAKAO_GUARD_SUBJECT_NOT_V229159.test(core)) subjectEnd = words[i].end;
    linkPrefix[i + 1] = linkPrefix[i] + (core && KAKAO_GUARD_LINK_V229126.test(core) ? 1 : 0);
  }
  for (let i = n - 1; i >= 0; i -= 1) {
    const core = words[i].core;
    nextLink[i] = core && KAKAO_GUARD_LINK_V229126.test(core) ? i : nextLink[i + 1];
    nextAdn[i] = KAKAO_GUARD_ADNOMINAL_V229159.test(core) ? i : nextAdn[i + 1];
    nextDat[i] = KAKAO_GUARD_DATIVE_V229159.test(core) ? i : nextDat[i + 1];
  }
  out.subjectEnd = subjectEnd;
  if (subjectEnd === Infinity) return out;
  // 자리 pos 에서 시작하는 첫 낱말 / 자리 pos 앞에서 끝나는 마지막 낱말(두 갈래 찾기).
  const firstFrom = (pos) => { let lo = 0, hi = n; while (lo < hi) { const mid = (lo + hi) >> 1; if (words[mid].start >= pos) hi = mid; else lo = mid + 1; } return lo; };
  const lastTo = (pos) => { let lo = 0, hi = n; while (lo < hi) { const mid = (lo + hi) >> 1; if (words[mid].end <= pos) lo = mid + 1; else hi = mid; } return lo - 1; };
  out.linkBetween = (from, to) => { const i = firstFrom(from), j = lastTo(to); return j >= i && linkPrefix[j + 1] - linkPrefix[i] > 0; };
  const endOf = (i) => (i < n ? words[i].end : Infinity);
  const sents = [];
  for (const m of t.matchAll(KAKAO_GUARD_SENT_V229159)) {
    // 바로 앞이 ‘안·못’(홀로 쓴 낱말이거나 붙여 쓴 첫 글자)이면 보낸 말이 아니다(‘안 보냈어’).
    let p = m.index;
    if (p > 0 && t[p - 1] === " ") p -= 1;
    const negated = p > 0 && (t[p - 1] === "안" || t[p - 1] === "못") && (p - 2 < 0 || !/[가-힣]/.test(t[p - 2]));
    if (!negated) sents.push({ start: m.index, end: m.index + m[0].length });
  }
  let s = 0, steps = 0;
  for (const to of t.matchAll(KAKAO_GUARD_TO_ME_ALL_V229159)) {
    if ((steps += 1) > KAKAO_GUARD_SENT_STEPS_MAX_V229159) { out.unchecked = true; break; }
    if (subjectEnd > to.index) continue;
    const toEnd = to.index + to[0].length;
    while (s < sents.length && sents[s].start < toEnd) { s += 1; steps += 1; }
    if (s >= sents.length) break;
    const adn = nextAdn[firstFrom(toEnd)];
    const cut = Math.min(endOf(nextLink[firstFrom(to.index)]), adn < n ? endOf(nextDat[adn + 1]) : Infinity);
    if (sents[s].start >= cut) continue;
    let lo = s, hi = sents.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sents[mid].start < cut) lo = mid + 1; else hi = mid; }
    out.clauses.push({ toStart: to.index, sentStart: sents[lo - 1].start, sentEnd: sents[lo - 1].end });
  }
  if (probe) probe.sentSteps = (probe.sentSteps || 0) + steps;
  return out;
}
// 기록 금액 묶음 g 가 마디 c 의 금액인지: ‘나한테’ 와 (끊기기 전 마지막) 송금 말 사이, 준 사람 뒤 ‘나한테’ 앞(그 사이에 이음꼴 없음), 또는 그 송금 말 바로 뒤
// (‘보냈어 5만원’ — 빈칸 하나만 사이, 줄은 정규화돼 빈칸이 하나다).
function kakaoGuardInClauseV229159(t, scan, c, g) {
  if (g.start >= c.sentEnd) return g.start === c.sentEnd || (g.start === c.sentEnd + 1 && t[c.sentEnd] === " ");
  if (g.end > c.sentStart) return false;
  if (g.start >= c.toStart) return true;
  return scan.subjectEnd <= g.start && !scan.linkBetween(g.start, c.toStart);
}
// #13 고침(Codex 재검토): 수수료 예외는 수수료 금액에만 쓴다 — 금액 묶음 바로 앞(토씨 가·는·로 하나까지)이나 바로 뒤가 ‘수수료’ 인 금액.
function kakaoGuardFeeAmountV229159(t, g) {
  return /수수료(?:가|는|로)? ?$/.test(t.slice(Math.max(0, g.start - 8), g.start)) || /^ ?수수료/.test(t.slice(g.end, g.end + 4));
}
// 한 줄의 판정. own = 내 계좌 사이 이체 꼴, scan = K4 마디. 지출로 읽힌 기록만 본다(수입 기록은 그대로).
//  K5: 수수료 금액이 아닌 지출이 하나라도 있으면(그 금액의 자리를 찾지 못해도) 옮긴 돈으로 본다 — 같은 줄의 수입(급여)·수수료 금액은 예외가 그 금액에만 닿는다.
//  K4: 기록이 하나면 그 금액이 마디의 금액일 때(자리를 찾지 못하면 저장하지 않는 쪽), 한 줄에 기록이 둘 이상이면 마디와 기록을 맞대지 않고 저장하지 않는다.
function kakaoGuardLineDirectionV229159(t, lineRows, own, scan) {
  if (!lineRows.some((row) => row.type === "expense")) return null;
  const groups = kakaoGuardAmountGroupsV229126(t, kakaoGuardMoneySpansV229126(t));
  if (own && lineRows.some((row) => { if (row.type !== "expense") return false; const g = groups.only(row.amount); return !g || !kakaoGuardFeeAmountV229159(t, g); })) return "own_transfer";
  if (!scan) return null;
  if (scan.unchecked || lineRows.length !== 1) return "type_conflict";
  const g = groups.only(lineRows[0].amount);
  if (!g) return "type_conflict";
  return scan.clauses.some((c) => kakaoGuardInClauseV229159(t, scan, c, g)) ? "type_conflict" : null;
}
// #11: 원문 줄마다 K5·K4 를 본다. 앞에 ‘지출’·‘수입’ 을 붙인 줄은 그 줄만 건너뛴다. 기록은 한 줄 글이면 받은 기록, 여러 줄이면 그 줄만 다시 읽은 기록이다.
// 걸린 첫 줄(원문 줄 번호 — 빈 줄도 센다, 분수 날짜 되묻기와 같다)을 돌려준다. 줄을 다시 읽는 일은 해석기를 그 줄마다 한 번 부르므로(한 번에 0.1 ms 안팎)
// 내 계좌 말·받은 돈 마디가 든 줄은 한 번에 저장하는 기본 상한(25건)만큼만 다시 읽는다. Codex 재검토: 그보다 많은 줄이 남으면 확인하지 못한 것으로 보고
// 묶음 전체를 저장하지 않는다(예전에는 26번째 줄부터 보지 않고 저장했다).
const KAKAO_GUARD_DIRECTION_REREAD_MAX_V229159 = 25;
function kakaoGuardDirectionLineV229159(text, rows, probe = null) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const filled = lines.filter((line) => line.trim()).length;
  let reread = 0;
  for (let li = 0; li < lines.length; li += 1) {
    const t = kakaoGuardNormV229120(lines[li]);
    if (!t || KAKAO_GUARD_EXPLICIT_TYPE_V229126.test(t)) continue;
    const own = KAKAO_GUARD_OWN_TRANSFER_V229159.some((re) => re.test(t));
    const scan = KAKAO_GUARD_TO_ME_V229159.test(t) && !KAKAO_GUARD_SELF_V229126.test(t) ? kakaoGuardSentToMeClausesV229159(t, probe) : null;
    const toMe = !!scan && (scan.clauses.length > 0 || scan.unchecked);
    if (!own && !toMe) continue;
    if (filled > 1 && (reread += 1) > KAKAO_GUARD_DIRECTION_REREAD_MAX_V229159) return { kind: "direction_unchecked", lineNo: li + 1, line: t, filled, lineRows: 0 };
    if (probe) probe.rereads = reread;
    const lineRows = filled === 1 ? rows : parseMultipleTransactions(lines[li], {});
    if (!Array.isArray(lineRows) || !lineRows.length) continue;
    const kind = kakaoGuardLineDirectionV229159(t, lineRows, own, toMe ? scan : null);
    if (kind) return { kind, lineNo: li + 1, line: t, filled, lineRows: lineRows.length };
  }
  return null;
}
// 여러 건 묶음의 되묻기: 걸린 줄(한 줄 글이면 그 말)을 보이고 묶음 전체를 저장하지 않았다고 알린다.
function kakaoGuardDirectionManyReplyV229159(hit, rows) {
  const chars = Array.from(hit.line);
  const shown = chars.length > 40 ? `${chars.slice(0, 40).join("")}…` : hit.line;
  const unit = hit.filled > 1 ? "줄" : "말";
  const where = hit.filled > 1 ? `${hit.lineNo}번째 줄 ‘${shown}’` : `‘${shown}’`;
  const count = rows.length > 1 ? `${rows.length}건 모두 저장하지 않았어요` : "저장하지 않았어요";
  if (hit.kind === "direction_unchecked") {
    return { kind: hit.kind, text: `받은 돈인지·내 계좌 사이에서 옮긴 돈인지 확인할 줄이 너무 많아서 ${count}.\n${where}부터는 확인하지 못했어요. 몇 번에 나눠 다시 보내 주세요.`, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  const text = hit.kind === "own_transfer"
    ? `내 계좌 사이에서 옮긴 돈으로 보이는 ${unit}이 있어서 ${count}.\n${where}\n옮긴 돈은 빼고 다시 보내 주세요. 쓴 돈이면 그 ${unit} 앞에 ‘지출’을 붙여 주세요.`
    : hit.lineRows > 1
      ? `받은 돈인지 보낸 돈인지 헷갈리는 ${unit}이 있어서 ${count}.\n${where}\n기록마다 줄을 나눠, 받은 돈 줄 앞에는 ‘수입’, 쓴 돈 줄 앞에는 ‘지출’을 붙여 다시 보내 주세요.`
      : `받은 돈인지 보낸 돈인지 헷갈리는 ${unit}이 있어서 ${count}.\n${where}\n그 ${unit} 앞에 ‘수입’이나 ‘지출’을 붙여 전체를 다시 보내 주세요.`;
  return { kind: hit.kind, text, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
}
// #14: 한 줄에서 이어진 금액 자리 쌍. 120자까지는 줄 전체, 긴 줄은 한글 수 쌍 둘레 창에서만 찾는다(창 끝에 닿아 잘렸을 수 있는 자리는 뺀다).
// Codex 재검토: 창은 여덟 개까지 — 그보다 많은 한글 수 쌍이 남으면 확인하지 못한 것으로 돌려준다(부르는 쪽이 저장하지 않고 숫자로 다시 받는다).
function kakaoGuardHanPairSpansV229159(line, probe = null) {
  if (line.length <= KAKAO_GUARD_SPLIT_LINE_MAX_V229159) {
    const spans = findAmountTokenSpans(line);
    return { pairs: spans.slice(1).map((b, k) => [spans[k], b]), unchecked: false };
  }
  const pairs = [];
  let windows = 0, unchecked = false;
  for (const m of line.matchAll(KAKAO_GUARD_HAN_PAIRS_V229159)) {
    if (windows >= KAKAO_GUARD_SPLIT_WINDOWS_MAX_V229159) { unchecked = true; break; }
    windows += 1;
    // 창 양 끝의 빈칸은 떼고 본다(금액 자리 찾기가 글을 다시 정리하며 앞 빈칸을 지우면 자리가 한 칸 밀린다). 자리는 줄의 그 글자와 같을 때만 쓴다.
    // 쌍 꼴은 뒤 한글 수를 앞보기로만 보므로(이어진 쌍을 놓치지 않게) 창 끝은 뒤 수의 첫 글자에서 잰다(예전 창과 같은 자리).
    let from = Math.max(0, m.index - KAKAO_GUARD_SPLIT_WINDOW_V229159);
    let to = Math.min(line.length, m.index + m[0].length + 1 + KAKAO_GUARD_SPLIT_WINDOW_V229159);
    if (line[from] === " ") from += 1;
    if (to > from && line[to - 1] === " ") to -= 1;
    const cutHead = from > 0 && line[from - 1] !== " ";
    const cutTail = to < line.length && line[to] !== " ";
    const spans = findAmountTokenSpans(line.slice(from, to)).map((span) => ({ ...span, start: span.start + from, end: span.end + from }))
      .filter((span) => line.slice(span.start, span.end) === String(span.raw));
    for (let k = 0; k + 1 < spans.length; k += 1) {
      if ((cutHead && spans[k].start <= from) || (cutTail && spans[k + 1].end >= to)) continue;
      pairs.push([spans[k], spans[k + 1]]);
    }
  }
  if (probe) probe.windows = (probe.windows || 0) + windows;
  return { pairs, unchecked };
}
// 이어진 두 금액 자리가 한 금액을 띄어 쓴 한글 금액 꼴인가(#14·#15 — V22.9.181 에서 kakaoCutAmountGuardV229181 도 쓰게 따로 떼었다. 판정은 그대로다).
function kakaoGuardHanPairSplitV229181(line, a, b) {
  const head = String(a.raw).replace(/ ?원$/, "");
  if (!KAKAO_GUARD_HAN_AMOUNT_V229159.test(head) || !KAKAO_GUARD_HAN_AMOUNT_V229159.test(String(b.raw).replace(/ ?원$/, ""))) return false;
  if (!/^ +$/.test(line.slice(a.end, b.start))) return false;
  // #15: 앞 금액의 끝자리 단위 — 끝 글자가 단위(십·백·천·만·억)면 그 단위, 수사(일~구)면 일의 자리.
  const tail = head[head.length - 1];
  return Number(b.amount) < (Object.hasOwn(KAKAO_GUARD_HAN_UNIT_VALUE_V229159, tail) ? KAKAO_GUARD_HAN_UNIT_VALUE_V229159[tail] : 1);
}
function kakaoGuardKoreanSplitV229159(text, rows, probe = null) {
  if (rows.length < 2) return null;
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const filled = lines.filter((item) => item.trim()).length;
  const amounts = rows.map((row) => Number(row.amount));
  for (let li = 0; li < lines.length; li += 1) {
    const line = normalizeText(lines[li]);
    if (!line || !KAKAO_GUARD_HAN_PAIR_V229159.test(line)) continue;
    let lineAmounts = null; // 이 줄의 기록 금액(한 줄 글이면 받은 기록, 여러 줄이면 이 줄만 다시 읽는다 — 필요할 때 한 번)
    const lineAmountsOf = () => lineAmounts || (lineAmounts = (filled === 1 ? rows : parseMultipleTransactions(lines[li], {})).map((row) => Number(row.amount)));
    const { pairs, unchecked } = kakaoGuardHanPairSpansV229159(line, probe);
    for (const [a, b] of pairs) {
      if (!kakaoGuardHanPairSplitV229181(line, a, b)) continue;
      const sum = Number(a.amount) + Number(b.amount);
      if (!amounts.includes(Number(a.amount)) || !amounts.includes(Number(b.amount))) continue;
      const here = lineAmountsOf();
      if (!here.includes(Number(a.amount)) || !here.includes(Number(b.amount)) || here.includes(sum)) continue;
      return { line, a, b, sum, multi: filled > 1 };
    }
    // 창을 다 쓰고도 한글 수 쌍이 남은 줄: 그 줄의 기록이 둘 이상이면(나뉘어 읽혔을 수 있다) 저장하지 않는다.
    if (unchecked && lineAmountsOf().length >= 2) return { unchecked: true, lineNo: li + 1, multi: filled > 1 };
  }
  return null;
}
function kakaoGuardKoreanUncheckedReplyV229159(split, rows) {
  const where = split.multi ? `${split.lineNo}번째 줄은 ` : "";
  return {
    kind: "korean_split",
    text: `${where}한글로 적은 수가 많아서, 띄어 쓴 한글 금액이 두 금액으로 나뉘어 읽혔는지 다 확인하지 못해 ${rows.length}건 모두 저장하지 않았어요.\n금액은 숫자로 적어 다시 보내 주세요.\n예: 만삼천 이백원 → 13200원`,
    quickReplies: KAKAO_GUARD_ONE_REPLY_V229126,
  };
}
function kakaoGuardKoreanSplitReplyV229159(split, rows) {
  const { line, a, b, sum, multi } = split;
  // 정규화한 줄(빈칸 하나)을 잘라 붙이므로 빈칸이 겹치지 않는다.
  const corrected = `${line.slice(0, a.start)}${sum}원${line.slice(b.end).replace(/^ ?원/, "")}`.trim();
  const koreanSplitExample = corrected.length <= 60 ? corrected : `${sum}원`;
  const reply = [`‘${line.slice(a.start, b.end).trim()}’ 부분이 두 금액(${kakaoGuardCommasV229159(a.amount)}원·${kakaoGuardCommasV229159(b.amount)}원)으로 나뉘어 읽혀서 저장하지 않았어요.`];
  reply.push(multi ? "한 금액이면 그 줄의 금액을 숫자로 고쳐 전체를 다시 보내 주세요." : "한 금액이면 숫자로 다시 보내 주세요.");
  reply.push(`예: ${koreanSplitExample}`);
  // 숫자 꼴 단추 하나: 한 줄 글이고 고친 글이 같은 금액 한 건으로 읽힐 때만, 단톡방에서도 단추 이름이 곧 보낼 글이 되는 길이(14자)까지만(kakaoGroupChoiceButtons).
  let quickReplies = KAKAO_GUARD_ONE_REPLY_V229126;
  if (!multi && corrected.length <= 14) {
    const got = parseMultipleTransactions(corrected, {});
    if (got.length === rows.length - 1 && got.some((row) => Number(row.amount) === sum)) quickReplies = [[`${kakaoGuardCommasV229159(sum)}원으로 기록`, corrected]];
  }
  return { kind: "korean_split", text: reply.join("\n"), quickReplies };
}
// probe(시험용 — 보통은 넘기지 않는다): 받은 돈 마디를 찾은 걸음(sentSteps)·다시 읽은 줄(rereads)·한글 수 쌍 창(windows)을 센다(검사가 반복 횟수를 단언한다).
function kakaoGuardNewV229159(text, rows, probe = null) {
  const hit = kakaoGuardDirectionLineV229159(text, rows, probe);
  if (hit && rows.length === 1 && hit.kind !== "direction_unchecked") {
    if (hit.kind === "type_conflict") return kakaoGuardTypeConflictReplyV229126(text, rows);
    const ownTransferExample = Number(rows[0].amount) > 0 ? `관리비 ${kakaoGuardWonTextV229159(rows[0].amount)} 이체` : "관리비 50만원 이체";
    return { kind: "own_transfer", text: `내 계좌 사이에서 옮긴 돈으로 보여서 지출로 넣지 않았어요.\n지출이면 쓴 곳을 적어 다시 보내 주세요.\n예: ${ownTransferExample}`, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  if (hit) return kakaoGuardDirectionManyReplyV229159(hit, rows);
  const split = kakaoGuardKoreanSplitV229159(text, rows, probe);
  if (split?.unchecked) return kakaoGuardKoreanUncheckedReplyV229159(split, rows);
  return split ? kakaoGuardKoreanSplitReplyV229159(split, rows) : null;
}

// V22.9.164: 새 판정 셋(대출 이자 수입·남이 사 준 것·여러 줄 날짜)은 앞 판정이 모두 받지 않은 말에만 쓴다(예전 되묻기 답은 그대로). 답은 이미 있는 되묻기 글을 쓴다
// (대출 이자 = 수입·지출 되묻기 kakaoGuardTypeConflictReplyV229126, 여러 줄 날짜 = 날짜 둘 되묻기). 남이 사 준 것만 새 글이다. 금액·날짜를 새로 읽지 않는다 —
// 해석기가 낸 기록과 받은 글의 낱말만 본다(저장할 수 있는 표현은 넓어지지 않는다). DB 를 부르지 않는다.
//  loan_interest — K1(AGY A4-1): ‘리볼빙·마통·마이너스통장·주담대·주택담보대출·담보대출·신용대출·전세(대출)·카드론·현금서비스·학자금·캐피탈 + 이자’ 가 [이자배당]
//    수입으로 저장됐다(해석기의 수입 낱말 ‘이자’ — client/shared-input-parsers.js 는 화면 자산에도 실려 고치지 않는다). 그 말이 있고 수입으로 읽힌 기록이 있으면
//    수입·지출을 묻는다. ‘예금 이자’·‘이자 30000원’ 은 대출 낱말이 없어 그대로, ‘대출 이자’·‘전세대출 이자’ 는 해석기가 이미 지출로 읽는다.
//  paid_by_other — K4(AGY A4-3b): 남이 사 준 것(‘친구가 밥 12000원 사줌’·‘엄마가 옷 50000원 사주심’·‘선배가 커피 4500원 쏨’·‘친구한테 밥 12000원 얻어먹음’)이
//    말한 사람의 지출로 저장됐다(방에서는 정산에도 들어갔다). 남이 주어(사람·곳 낱말 + 이·가·께서·에서 — KAKAO_GUARD_GIVER_V229126)이고 그 뒤에 사 준 말(사줌·사줬·
//    사주심·사주셨·쏨·쐈)이 맺는 꼴로 오거나, ~한테·~에게·~께 뒤에 얻어먹은 말(얻어먹음·얻어먹었·대접받음·대접받았)이 오면 묻는다. 내가 주어인 말(‘내가 친구 밥
//    사줌 12000원’ — KAKAO_GUARD_SELF_V229126)과 이음 꼴(‘친구가 사줘서 …’·‘사줬는데 …’)은 그대로다. 얻어먹은 말은 해석기가 수입으로 읽은 기록이어도 묻는다
//    (‘팀장님께 점심 15000원 대접받음’ 의 ‘받음’ 은 수입 낱말이라 [기타수입] 15,000원으로 저장됐다 — 내 돈이 오가지 않았다). 지난 일을 떠올리는 꼴(‘얻어먹었던’)은 뺀다.
//  위 둘은 앞에 ‘지출’·‘수입’ 을 붙인 말(되묻기 단추·안내가 보내게 하는 글)이면 보지 않는다.
//  multi_date — K11(AGY A4-4·V145:K-4): 여러 줄 글에서 날짜 없는 줄은 첫 줄의 머리 날짜를 받는다(해석기 splitTransactionClauses — 날짜만 쓴 줄 뒤에서는 그 날짜).
//    그 사이에 머리와 다른 날짜의 줄이 있으면(‘어제 커피 4500 ⏎ 오늘 점심 9000 ⏎ 택시 8000’ — 택시가 어제로) 어느 날인지 알 수 없어 묻는다. 그런 줄에 금액이 둘 이상이면
//    (‘… ⏎ 오늘 점심 9000 택시 8000’ — 뒤 조각이 머리 날짜를 받는다) 그 자리에서 묻는다. 해석기가 날짜 줄로 쓰지 않는 금액 없는 날짜 줄(‘12/5’)도 다른 날짜로 센다.
//    줄 머리의 맨 ‘N일’(‘어제 커피 4000 ⏎ 3일 택시 8000’)은 해석기가 날짜로 쓰지 않고 머리 날짜를 붙인다 — 그 날이 어느 기록에도 없으면 묻는다(기간·되풀이의 ‘N일’
//    — ‘3일 치’·‘7일 체험권’ — 은 KAKAO_GUARD_DAY_MENTION_V229126 과 같은 낱말로 뺀다). 날짜 줄만 둔 꼴(‘어제 ⏎ 커피 4500 ⏎ 오늘 ⏎ 택시 8000’, 첫 줄이 맨 ‘N일’ 일 때의
//    맨 ‘M일’ 줄)·줄마다 날짜가 있는 꼴(‘11/3 … ⏎ 11/5 …’)은 그대로다. (Codex 처음 검토 K11 — 머리 날짜가 없는 글도 같은 기준으로 본다: kakaoGuardLineDatesV229164 위 설명)
// V22.9.164 Codex 처음 검토 K1: 대출 낱말과 ‘이자’ 사이에 기간 말이 끼면(‘마통 이번달 이자 30000원’·‘리볼빙 월 이자’·‘카드론 한 달 치 이자’·‘주담대 12월분 이자’)
// 빠져나가 [이자배당] 수입으로 저장됐다. 정해 둔 기간 말(이번 달·이달·지난달·저번 달·전월·전달·다음 달·매달·매월·당월·금월·월·N월(분)·한 달 (치·분)·N달·N개월
// (치·분))만 사이에 두고 본다 — 목록 밖 말(‘전세 보증금 이자’)은 예전 그대로다. ‘예금 이번달 이자’·‘이번달 이자’ 는 대출 낱말이 없어 그대로다.
// 맨 ‘대출’ 도 기간 말이 끼면 수입으로 읽혀(‘대출 이번달 이자 300000원’·‘대출 11월 이자’ → [이자배당] 수입) 대출 낱말에 넣는다. ‘대출 이자’·‘대출이자’·‘대출 이번 달 이자
// 납부’ 는 해석기가 지출로 읽어 그대로다(이 판정은 수입으로 읽힌 기록이 있을 때만 본다).
// V22.9.164 Codex 재검토 K-R1: 달 수를 센 기간 말(‘2달치’·‘두 달 치’·‘석 달 치’·‘2달분’ — 예전에는 ‘한 달 치’·‘N개월 치’ 만)도 받는다. ‘마통 2달치 이자 30000원’ 이
// [이자배당] 수입으로 저장됐다. 그리고 대출 이자 뒤에 받은 말(받음·받았·받은·받아·받고·들어옴·들어왔·입금)이 오면 묻지 않는다 — 수입이라고 밝힌 말이다(‘대출 이자 받음
// 30000원’·‘대출 이자 30000원 받음’, 바탕처럼 수입). 받은 말은 대출 이자 말 뒤에서만 본다(‘월급 받아서 마통 이자 30000원’ 은 묻는다).
const KAKAO_GUARD_LOAN_MONTHS_V229164 = "한|두|세|석|네|넉|다섯|여섯|일곱|여덟|아홉|열한|열두|열|몇|1[0-2]|[1-9]";
const KAKAO_GUARD_LOAN_PERIOD_V229164 = String.raw`(?:이번\s?달|이달|지난\s?달|저번\s?달|전월|전달|다음\s?달|매달|매월|당월|금월|(?:[1-9]|1[0-2])\s?월(?:\s?분)?|월|(?:${KAKAO_GUARD_LOAN_MONTHS_V229164})\s?(?:달|개월)(?:\s?(?:치|분))?)`;
const KAKAO_GUARD_LOAN_INTEREST_V229164 = new RegExp(String.raw`(?:리볼빙|마통|마이너스\s?통장|주담대|주택\s?담보\s?대출|담보\s?대출|신용\s?대출|전세\s?대출|전세|카드론|현금\s?서비스|학자금|캐피탈|대출)\s?(?:대출\s?)?(?:의\s?)?(?:${KAKAO_GUARD_LOAN_PERIOD_V229164}\s?(?:의\s?)?)?이자`);
const KAKAO_GUARD_LOAN_RECEIVED_V229164 = /받(?:음|았|은|아|고)|들어\s?(?:옴|왔|온|와)|입금/;
// 대출 낱말은 수입으로 읽힌 그 기록의 글(raw_text — 한 건이면 받은 글)에서만 본다. 글 전체에서 보면 다른 수입 기록이 있을 때(‘월급 3000000원 대출 이자 300000원’·
// ‘예금 이자 30000원 대출 이자 300000원’) 지출로 맞게 읽힌 ‘대출 이자’ 때문에 두 건 모두 묻게 된다(‘월급 … 마통 이자 납부 30000원’ 도 같은 까닭으로 물었다).
function kakaoGuardLoanIncomeV229164(text, rows) {
  return rows.some((row) => {
    if (row.type !== "income") return false;
    const t = kakaoGuardNormV229120(String(typeof row?.raw_text === "string" ? row.raw_text : rows.length === 1 ? text : ""));
    const m = t.match(KAKAO_GUARD_LOAN_INTEREST_V229164);
    return !!m && !KAKAO_GUARD_LOAN_RECEIVED_V229164.test(t.slice(m.index + m[0].length));
  });
}
const KAKAO_GUARD_TREATED_V229164 = /(?:사\s?(?:줌|줬|주심|주셨)|(?<![가-힣])(?:쏨|쐈))(?:다|어|음|습니다|네)?요?(?![가-힣])/g;
const KAKAO_GUARD_FED_V229164 = /(?:한테|에게|께)(?!서)[^\n]{0,30}?(?:얻어\s?먹(?:음|었)|대접\s?받(?:음|았))(?!던)/;
const KAKAO_GUARD_LINE_BARE_DAY_V229164 = /^(\d{1,2})\s?일(?!\s?(?:전|후|간|동안|치|분|째|마다|장|권|부터|까지|씩|이상|넘게|정도|쯤|간격|~|연속|짜리|코스|과정|복용|이용권|체험권|자유이용권|패스|정기권|사용권|\d{1,2}\s?(?:식|회|번|알|포|봉|잔|끼)))/;
const KAKAO_GUARD_LINE_DAY_HEAD_V229164 = /^(?:[1-9]|[12]\d|3[01])일$/;
// V22.9.164 Codex 처음 검토 K4: 글 어디에든 ‘내가’ 가 있으면 보지 않던 것을 좁힌다 — ‘내가 좋아하는 커피 4500원 친구가 사줌’·‘내가 고른 옷 50000원 엄마가 사주심’ 의
// ‘내가’ 는 사 준 말의 주어가 아닌데 내 지출로 저장됐다. 사 준 말마다 그 앞에서 가장 가까운 사람 주어(KAKAO_GUARD_GIVER_V229126 의 남, KAKAO_GUARD_SELF_V229126 의 나)를 보고
// 남이면 묻는다(‘친구가 좋아하는 커피 4500원 내가 사줌’·‘내가 커피 4500원 친구 사줌’·‘내가 친구 밥 사줌 12000원’ 은 가장 가까운 주어가 나라 그대로다).
// 얻어먹은 말(‘~한테 … 얻어먹음’)은 내가 주어여도 남이 낸 돈이다(‘내가 친구한테 밥 12000원 얻어먹음’ 도 묻는다). 그 말 뒤에 나의 말이 오면(‘친구한테 얻어먹었으니 내가 밥
// 12000원 삼’) 새 절의 내 돈이라 보지 않는다.
const KAKAO_GUARD_SELF_ALL_V229164 = new RegExp(KAKAO_GUARD_SELF_V229126.source, "g");
// V22.9.164 Codex 재검토 K-R4: 가장 가까운 주어만 보던 것을 바꾼다 — ‘내가 엄마가 고른 옷 50000원 사줌’(바탕은 내 지출)을 묻고, ‘친구가 내가 좋아하는 커피 4500원 사줌’
// 은 내 지출로 저장했다(가장 가까운 주어 ‘엄마가’·‘내가’ 는 꾸미는 말 안의 주어다). 사 준 말 앞의 사람 주어(남 = KAKAO_GUARD_GIVER_V229126, 나 = KAKAO_GUARD_SELF_V229126) 가운데
//  ① 바로 뒤에 꾸미는 꼴 동사(닫힌 목록 KAKAO_GUARD_REL_VERB_V229164 — 고른·좋아하는·추천한·원하는·사 온·보내 준·만든·시킨·주문한·준·먹던 … 과 높임 꼴)가 오는 주어,
//  ② 다음 주어와의 사이에 앞 절을 맺는 말(닫힌 끝말 KAKAO_GUARD_SUB_END_V229164 — …서·…니까·…는데·…지만·…고 …)이 있는 주어(‘친구가 늦어서 내가 밥 사줌’ 의 ‘친구가’)
// 는 사 준 말의 주어가 아니다. 남은 주어가 나뿐이면 그대로 저장, 남이 하나면 묻고, 나와 남이 함께 남거나(‘나는 친구가 사줌’·장소 말 뒤 ‘친구가 카페에서 내가 커피 사줌’) 남은
// 주어가 없는데 뺀 주어에 남이 있으면(‘친구가 고른 옷 50000원 사줌’ — 누가 샀는지 모름) 묻는다. 주어가 아예 없거나(‘친구 밥 12000원 사줌’) 뺀 주어가 나뿐이면(‘내가 고른 옷
// 50000원 사줌’) 그대로다. 목록에 없는 꾸밈 꼴은 주어로 남는다(더 묻는 쪽). 목록에는 선물 말에 흔한 쓰는 동사(먹·마시·입·신·쓰·읽·타·보·갖)의 ‘…는·…던·…을’ 과 높임 꼴,
// ‘필요한’·‘부탁한’·‘사 달라던’, ‘골라·찜해·담아·봐 둔’ 을 둔다 — ‘내가 동생이 입을 옷 50000원 사줌’·‘내가 엄마가 골라 둔 옷 50000원 사줌’ 은 바탕처럼 저장하고,
// ‘친구가 내가 입을 옷 50000원 사줌’ 은 남은 주어가 친구라 묻는다.
const KAKAO_GUARD_REL_VERB_V229164 = new RegExp(String.raw`^\s?(?:고른|고르신|골라\s?(?:준|주신)|골랐던|좋아하(?:는|시는|던|셨던|신)|좋아한|추천(?:한|하신|해\s?(?:준|주신))|원하(?:는|시는|던|신)|원한|`
  + String.raw`사\s?(?:온|오신|준|주신)|보내\s?(?:준|주신)|보낸|보내신|만든|만드신|만들어\s?(?:준|주신)|시킨|시키신|주문(?:한|하신)|준|주신|가져(?:온|오신|다\s?(?:준|주신))|`
  + String.raw`(?:먹|마시|입|신|쓰|읽|타|보|갖)(?:는|던)|(?:드|입으|신으|쓰|읽으|타|보)(?:시는|시던|실)|먹을|마실|입을|신을|쓸|읽을|탈|볼|가질|필요(?:한|하신|하던|하다던|하다는)|부탁(?:한|하신|하던|했던)|사\s?달라(?:던|는|신|고\s?(?:한|했던))|`
  + String.raw`(?:골라|찜해|담아|봐)\s?(?:둔|두신|놓은|놓으신)|`
  + String.raw`말한|말하던|말씀하신|먹던|드시던|마시던|찜한|(?:먹|마시|갖|가|사|입|신|읽|보|타)고\s?싶(?:다던|다는|어\s?하던|어\s?한|어\s?하는|어\s?하시던))(?![가-힣])`);
const KAKAO_GUARD_SUB_END_V229164 = /(?:서|니까|니깐|길래|는데|은데|던데|인데|지만|더니|다가|느라|면서|자마자|으니|고)$/;
// 끝말이 같아도 앞 절을 맺지 않는 낱말(조사 ‘에서·께서·로서’, ‘고’ 로 끝나는 이름씨).
const KAKAO_GUARD_SUB_NOT_V229164 = /(?:에서|에게서|한테서|께서|로서|부터서|최고|창고|광고|참고|재고|원고|경고|신고)$/;
function kakaoGuardSubClauseV229164(between) {
  return (between.match(/[가-힣]+/g) || []).some((word) => word.length >= 2 && KAKAO_GUARD_SUB_END_V229164.test(word) && !KAKAO_GUARD_SUB_NOT_V229164.test(word));
}
// 사 준 말(t 의 at 자리)의 주어: "self"(나뿐) · "other"(남 하나) · "unclear"(묻는다) · ""(주어 없음 또는 뺀 주어가 나뿐 — 그대로).
function kakaoGuardTreatedSubjectV229164(t, at) {
  const subjects = [];
  for (const m of t.matchAll(KAKAO_GUARD_GIVER_V229126)) { if (m.index >= at) break; subjects.push({ at: m.index, end: m.index + m[0].length, other: true }); }
  for (const m of t.matchAll(KAKAO_GUARD_SELF_ALL_V229164)) { if (m.index >= at) break; subjects.push({ at: m.index, end: m.index + m[0].length, other: false }); }
  if (!subjects.length) return "";
  subjects.sort((a, b) => a.at - b.at);
  const main = subjects.filter((s, k) => !KAKAO_GUARD_REL_VERB_V229164.test(t.slice(s.end, s.end + 24))
    && !(k + 1 < subjects.length && kakaoGuardSubClauseV229164(t.slice(s.end, subjects[k + 1].at))));
  if (!main.length) return subjects.some((s) => s.other) ? "unclear" : "";
  if (main.every((s) => !s.other)) return "self";
  return main.length === 1 ? "other" : "unclear";
}
function kakaoGuardPaidByOtherV229164(t, rows) {
  if (!rows.length) return false;
  const fed = t.match(KAKAO_GUARD_FED_V229164);
  if (fed && !KAKAO_GUARD_SELF_V229126.test(t.slice(fed.index + fed[0].length))) return true;
  if (!rows.some((row) => row.type === "expense")) return false;
  return [...t.matchAll(KAKAO_GUARD_TREATED_V229164)].some((m) => { const who = kakaoGuardTreatedSubjectV229164(t, m.index); return who === "other" || who === "unclear"; });
}
// V22.9.164 Codex 처음 검토 K11: 첫 줄에 머리 날짜가 없으면 보지 않아 ‘커피 4500 ⏎ 어제 점심 9000 ⏎ 택시 8000’ 이 7·6·7일로 저장됐고(택시는 어제 뒤의 줄인데 오늘),
// 한 번 어긋나면 끝까지 묻게 해 ‘어제 커피 4500 ⏎ 오늘 점심 9000 ⏎ 어제 물 3000 ⏎ 택시 8000’(택시 = 머리의 어제 = 바로 위에서 말한 어제)도 막았다. 이제 첫 줄의 날짜와 관계없이
// 두 날짜를 이어 간다: carry = 해석기가 날짜 없는 조각에 붙일 날짜(머리 날짜, 없으면 오늘 — 날짜만 쓴 조각 뒤에서는 그 날짜), said = 바로 위에서 마지막으로 말한 날짜
// (아직 없으면 carry). 날짜를 물려받는 금액 조각에서 둘이 다르면 묻고 같으면 그대로다.
// V22.9.164 Codex 재검토 K-R9: 줄 단위로 보던 것을 해석기(splitTransactionClauses)와 같은 조각 단위로 본다 — 줄을 나누고(쌍반점·한 줄 번호 목록·줄머리 목록 표식까지
// 해석기 함수 그대로), 쉼표·가운뎃점·‘그리고’ 로 나누고(날짜만 쓴 조각 잇기 = attachDateOnlyPieces), 금액 끝에서 나눈다(splitByAmountEnds 두 번).
//  b) 제 날짜가 있는 조각(hasDateHint — 해석기가 머리 날짜를 붙이지 않는 조각)은 견주지 않고, 날짜를 물려받는 조각만 견준다. 줄에 금액이 둘 이상이고 날짜가 carry 와
//     다르면 묻던 규칙을 뺐다 — ‘커피 4500 ⏎ 어제 점심 9000, 어제 택시 8000’(바탕은 7·6·6 저장)을 물었다. ‘커피 4500 ⏎ 어제 점심 9000 택시 8000’ 의 택시는 날짜를
//     물려받는 조각이라 예전처럼 묻는다.
//  a) 되풀이 말이 꾸미는 날짜 말(KAKAO_GUARD_RECUR_DATE_V229164)만 말한 날짜에서 뺀다. 되풀이 말이 든 줄의 날짜를 모두 뺐더니 ‘어제 커피 4500 ⏎ 오늘 매달 내는
//     관리비 50000원 ⏎ 택시 3000’ 의 ‘오늘’ 도 빠져 택시를 어제로 저장했다(바탕은 물었다). ‘매주 금요일 모임 ⏎ 회비 30000 ⏎ 간식 5000’(V22.9.141 K-2)은 그대로 저장한다.
const KAKAO_GUARD_RECUR_DATE_V229164 = /(?<![가-힣])매(?:주말?|달|월|일|년)(?:\s?(?:(?:첫|둘|셋|넷|마지막)\s?(?:째\s?)?주\s?)?(?:[월화수목금토일]요일|\d{1,2}\s?월\s?\d{1,2}\s?일|\d{1,2}\s?[일월]|말일|초|말|중순|첫날|마지막\s?날))?|(?:[월화수목금토일]요일|\d{1,2}\s?일|주말|평일|월말|월초|말일)\s?마다(?![가-힣])/g;
// V22.9.164 하네스(validate-v229131-record-safety R-4)에서 찾음: 조각으로 나누자 ‘치킨 1/2 마리랑 콜라 12000원 ⏎ 1/2 택시 5000원’ 의 ‘치킨 1/2 마리’ 가 1월 2일을
// 말한 조각이 되어 뒤의 ‘콜라 12000원’(오늘)을 물었다(바탕은 오늘·1월 2일 저장). 물건 이름 뒤에 띄어 쓴 진분수 + 분량 낱말(V22.9.131 의 분수 꼴)은 날짜를 말한 것이
// 아니다 — 해석기는 금액 없는 그 조각을 기록하지 않고, 금액이 있는 조각의 분수 날짜는 분수 되묻기(V22.9.131)가 맡는다. 말한 날짜를 읽을 때만 그 수를 가린다(조각
// 나누기·제 날짜가 있는 조각인지는 그대로). 줄 머리의 분수 꼴(‘1/5 개 사료 3만원’)은 해석기가 날짜로 읽는 자리라 가리지 않고, 줄 가운데에서 나뉜 조각의 머리는 가린다.
function kakaoGuardUnfractionV229164(piece, lineHead) {
  const lead = lineHead ? "" : "가 "; // 줄 가운데에서 나뉜 조각은 앞에 글자를 붙여 머리의 분수도 ‘물건 이름 뒤’ 꼴로 본다
  return `${lead}${piece}`.replace(KAKAO_GUARD_FRACTION_DATE_V229131, (m, a, b) => m.replace(`${a}/${b}`, " ")).slice(lead.length);
}
// V22.9.181 R4: 금액 없는 조각에 적었지만 끝까지 읽지 못한 날짜(‘11월 말일 모임’·‘지난달 25일치’·‘작년 12-31’)도 날짜를 말한 것이다. 예전에는 앞부분만 읽은 틀린 날짜로나마 여기서 걸렸는데, 그런 날짜를 읽지
// 않게 되자 ‘커피 4500원⏎11월 말일 모임⏎택시 8000원’ 이 모두 오늘로 저장됐다. 예전에 앞부분을 읽던 꼴만 본다(‘12월 25일자 마트’·‘12월 1주차’ 는 예전부터 세지 않았다). 어느 날인지는 모르므로 "?" 이다.
const KAKAO_GUARD_UNREAD_DATE_V229181 = /(?:(?:지지난|저저번|지난|저번|이번|다음)\s?달|이달|담달)\s?\d|20\d{2}[.\-/년\s]{1,3}\d{1,2}[.\-/월\s]{1,3}\d|(?:재작년|작년|지난\s?해|올해|금년|내년|다음\s?해)\s?\d{1,2}-\d|\d{1,2}\s?월\s?\d{1,2}[.\-/]\d|말일/;
const kakaoGuardUnreadDateV229181 = (piece) => KAKAO_GUARD_UNREAD_DATE_V229181.test(piece) && explicitDateIntent(piece) ? "?" : "";
function kakaoGuardLineDatesV229164(text, rows, today) {
  if (rows.length < 2 || !/\n/.test(String(text || ""))) return false;
  // 조각마다 같은 글을 여러 번 다듬는다(줄·조각·금액 끝 나누기 두 번·금액 자리·날짜 말). 이 판정 안에서만 다듬은 결과를 기억한다(가져오기 해석과 같은 범위 장치 —
  // 결과는 같다). 줄이 수백 줄인 글에서 판정이 글 전체 해석보다 오래 걸렸다(validate-v229159-kakao-fixes ‘time reread’).
  return withNormalizeTextScope(() => kakaoGuardLineDatesInScopeV229164(text, rows, today));
}
function kakaoGuardLineDatesInScopeV229164(text, rows, today) {
  const src = stripCardDigitsV22994(foldInputWidth(String(text || "")));
  const raw = normalizeText(src);
  // V22.9.185: 목록 표시를 뗀 줄은 해석기처럼 한 번 더 고른다 — ‘- 어제 커피 4500⏎- 택시 3000’ 은 묻는데 ‘- 어제는 …’ 은 택시를 말없이 오늘로 저장했다.
  const lines = src.split(/\r?\n/).flatMap(splitAmountSemicolons).flatMap(splitInlineNumberedList)
    .map((line) => line.trim()).map((line) => { const bare = line.replace(KAKAO_LIST_MARKER_PREFIX, ""); return normalizeText(bare === line ? line : foldInputWidth(bare)).trim(); }).filter(Boolean);
  if (lines.length < 2) return false;
  const head = extractLeadingDateHint(raw);
  let prefix = head;
  let carry = head ? extractDate(head) : today;
  if (!carry) return false;
  let said = carry;
  const dayHeads = KAKAO_GUARD_LINE_DAY_HEAD_V229164.test(lines[0]) && head === lines[0];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (i > 0 && dayHeads && KAKAO_GUARD_LINE_DAY_HEAD_V229164.test(line)) {
      const date = extractDate(line);
      if (date) { prefix = line; carry = date; said = date; }
      continue;
    }
    let lineHead = true; // 이 줄의 첫 조각인지(분수 꼴 가리기 — kakaoGuardUnfractionV229164)
    for (const part of attachDateOnlyPieces(kakaoGuardSplitPiecesV229153(line).map(({ piece }) => piece.trim()).filter(Boolean))) {
      // 날짜만 쓴 조각(‘어제’·‘어제, 커피 4000’ 의 ‘어제’)은 해석기가 뒤 조각과 다음 줄들에 붙인다(‘어제랑 …’ 은 날짜가 아니다).
      if (isDateOnlyPiece(part) && !raw.includes(`${part}랑 `) && !raw.includes(`${part}하고 `)) {
        const date = extractDate(part);
        if (date) { prefix = part; carry = date; said = date; }
        lineHead = false;
        continue;
      }
      for (const piece of splitByAmountEnds(part).flatMap(splitByAmountEnds)) {
        const plain = normalizeText(kakaoGuardUnfractionV229164(piece, lineHead).replace(KAKAO_GUARD_RECUR_DATE_V229164, " "));
        lineHead = false;
        if (hasDateHint(piece)) { // 제 날짜가 있는 조각 — 견주지 않고, 되풀이 말이 꾸미지 않은 날짜 말이 남으면 그 날짜가 말한 날짜다
          const date = hasDateHint(plain) && (extractDate(plain) || kakaoGuardUnreadDateV229181(plain));
          if (date) said = date;
          continue;
        }
        if (prefix && `${piece} `.startsWith(`${prefix} `)) { said = carry; continue; } // 머리 날짜로 시작하는 조각(‘25일 커피 4500’)
        if (!findAmountTokenSpans(piece).length) { // 금액 없는 조각(‘모임’) — 날짜를 말하기만 한다
          const date = plain && quickInputDate(plain, today);
          if (date) said = date;
          continue;
        }
        const bare = piece.match(KAKAO_GUARD_LINE_BARE_DAY_V229164);
        if (bare) {
          const day = rows.find((row) => Number(String(row.transaction_date || "").slice(8, 10)) === Number(bare[1]));
          if (!day) return true;
          said = String(day.transaction_date);
          continue;
        }
        if (said !== carry) return true;
      }
    }
  }
  return false;
}
function kakaoGuardNewV229164(text, rows, today) {
  const t = kakaoGuardNormV229120(String(text || "").replace(/\r/g, ""));
  if (!KAKAO_GUARD_EXPLICIT_TYPE_V229126.test(t)) {
    if (kakaoGuardLoanIncomeV229164(text, rows)) {
      return { ...kakaoGuardTypeConflictReplyV229126(text, rows), kind: "loan_interest" };
    }
    if (kakaoGuardPaidByOtherV229164(t, rows)) {
      return { kind: "paid_by_other", text: "다른 사람이 낸 돈으로 보여서 저장하지 않았어요.\n내가 낸 돈이면 앞에 ‘지출’ 을 붙여 다시 보내 주세요.\n예: 지출 밥 12000원", quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
    }
  }
  if (kakaoGuardLineDatesV229164(text, rows, today)) {
    return { kind: "multi_date", text: "날짜가 둘 이상 적혀 있어서 저장하지 않았어요.\n날짜가 다른 기록은 한 줄씩 보내 주세요.\n예: 11월 2일 편의점 3500원", quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  return null;
}

// V22.9.165: 새 판정 둘(띄어 쓴 건물 번호·남이 낸 돈의 남은 꼴)은 V22.9.164 판정까지 모두 받지 않은 말에만 쓴다(예전 되묻기 답은 그대로 — 띄어 쓴 외화 ‘N 동’ 은
// V22.9.164 의 외화 되묻기가 먼저 받는다). 금액·날짜를 새로 읽지 않는다 — 해석기가 낸 기록과 받은 글의 낱말만 본다. DB 를 부르지 않는다.
//  building_number — K3(V22.9.164 후속 F-3): 띄어 쓴 건물 번호(‘101 동 관리비 50000원’·‘102 동 택배비 3000원’·‘101 호 관리비 50000원’)의 수가 따로 101원
//    [기타지출] 기록이 되어 본 기록과 두 건으로 저장됐다(‘101 동 1203 호 관리비 50000원’ 은 세 건). 단위 없는 1~4자리 맨 수(쉼표·소수·날짜 조각 아님) 바로 뒤에 띄어 쓴
//    ‘동’·‘호’ 가 홀로 오고(‘동안’·‘호선’·‘호떡’ 은 아니다), 해석기가 그 수를 금액으로 한 기록을 냈고, 같은 말에 다른 돈다운 금액(원·천·만이 붙었거나 100 이상인 맨 수 —
//    V22.9.164 가 붙여 쓴 ‘101동’ 을 건물 번호로 보는 기준과 같다)이 있으면 묻는다. 붙여 쓴 ‘101동 …’·‘101동 1203호 …’ 는 해석기가 이미 한 건으로 읽어 그대로다.
//  paid_by_other(더) — K4(V22.9.164 후속 F-6): 남이 낸 돈의 남은 꼴 ① 사람 주어(KAKAO_GUARD_GIVER_V229126 의 낱말 + 이·가·께서 — 곳을 말할 수 있는 ‘에서’ 는 뺀다:
//    ‘회사에서 냈어’ 는 내가 회사에서 낸 것일 수 있다) 뒤에 낸 말(냈·냄·내셨·내줬·내줌·내주셨·내주심·계산했·계산함·계산하셨·결제했·결제함·결제하셨 …)이 맺는 꼴로
//    오는 글(‘치킨 24000원 친구가 냈어’·‘친구가 24000원 냈어’·‘엄마가 카드로 결제했어 옷 50000원’). 주어는 V22.9.164 사 준 말처럼 보되(꾸미는 말 안의 주어·다음 주어
//    앞에서 절을 맺는 주어는 뺀다 — ‘내가 냈어’·‘친구 거 내가 냈어’·‘친구가 늦어서 내가 냈어’ 는 그대로), 마지막 주어와 낸 말 사이에 절을 맺는 말이 있는 주어도
//    앞 절의 주어로 빼고, 남은 주어에 남이 있을 때만 묻는다. 가상 말뭉치의 ‘부장님이 2차는 니가 내라 해서 냈다’·‘선생님이 보충수업 잡아주셔서 교재비 18000원 냈어요’·
//    ‘친구가 같이 보자해서 넷플 결제함 13500’ 은 낸 사람이 말한 사람인데 첫 작업본이 물었다(6문장). 그래서 ‘친구가 와서 냈어’ 처럼 앞 절과 주어가 같은 말은 예전처럼
//    저장된다(더 묻지 않는 쪽). 이음 꼴(‘친구가 냈고 …’·‘결제했는데 …’)과 관형 꼴(‘친구가 낸 돈’)은 보지 않는다. ② 곳·모임 주어(같은 낱말 목록 + 에서) 뒤의 관형 꼴
//    ‘사준·사 준·사주신’ + 품목(‘회사에서 사준 점심 12000원’). 사람 주어의 관형 꼴(‘엄마가 사준 옷 수선비 10000원’ — 그 물건에 내가 쓴 돈일 수 있다)은 보지 않는다.
//    둘 다 지출로 읽힌 기록이 있을 때만, 앞에 ‘지출’·‘수입’ 을 붙인 말이면 보지 않는다. 답은 V22.9.164 의 남이 사 준 것 되묻기와 같다.
// V22.9.165 Codex 처음 검토 K3-⑧: ‘동·호’ 바로 뒤에 조사가 붙은 꼴(‘101 동의 관리비 50000원’·‘101 호에 택배비 3000원’)도 같은 꼴이다 — 101원·50,000원 두 건으로 저장됐다.
// 붙는 조사는 정해 둔 것만(의·에서·에·은·는·이·가·을·를·도·만·으로·로)이고 그 뒤에 글자가 이어지면 아니다(‘동생’·‘호떡’·‘호선’·‘동안’·‘동은이’ 는 그대로).
// Codex 재검토 R2-K8: 겹조사·보조사가 붙은 꼴(‘105 동에서도 관리비 50000원’·‘101 호까지 배달비 59000원’·‘101 동에는 …’·‘101 동부터 …’·‘101 동까지는 …’·‘101 호로는 …’)도
// 같은 꼴이다 — 105원·50,000원 두 건으로 저장됐다(V22.9.164 도). 붙는 말은 에서·에·까지·부터·으로·로 뒤의 는·도·만(에서 뒤는 부터·부터는·부터도)과 위 홑조사뿐이고, 그 뒤에
// 글자가 이어지면 아니다(‘동생’·‘호떡’·‘호선’·‘동안’·‘동네’ 는 그대로). 글자 수를 잘라 보지 않고 번호 뒤 글 전체에 맞춘다(맨 앞에 묶인 꼴 — 가장 긴 ‘동에서부터는’ 뒤 글자까지 본다).
// 재검토 R2-K8 덧(W 갈래가 찾음): 서술 끝말이 붙은 꼴(‘101 동이었어 택배비 3000원’·‘102 호였어 …’·‘101 동인데 …’·‘101 동입니다 …’·‘101 호예요 …’)도 같은 꼴이다 — 101원·
// 3,000원 두 건으로 저장됐다(V22.9.164 도). 붙는 끝말은 이다의 꼴(이었 + 어·고·는데·음·다·지·네·습니다, 이 + 야·요·고·며·면·라·라서·라고·지·죠·네·다·에요·니까, 입니다·
// 인데·임 — 끝에 ‘요’ 가 더 붙어도)뿐이고, ‘이’ 가 줄어든 꼴(였…·야·요·고·며·면·라·지·죠·네·다·예요·니까)은 받침 없는 ‘호’ 뒤에서만 본다(‘동네’·‘동지’ 는 그대로). 그 뒤에
// 글자가 이어지면 아니다(‘호지차’). 수는 아래 판정대로 네 자리까지라, 다섯 자리부터의 수 + 동 + 끝말(‘쌀국수 50000 동이었어’)은 외화 판정 몫이다.
const KAKAO_GUARD_BUILDING_WORD_V229165 = /^(동|호)(?:에서(?:부터(?:는|도)?|는|도|만)?|에(?:는|도|만)?|까지(?:는|도|만)?|부터(?:는|도)?|으로(?:는|도|만)?|로(?:는|도|만)?|의|은|는|이|가|을|를|도|만|(?:이었(?:어|고|는데|음|다|지|네|습니다)|이(?:야|요|고|며|면|라(?:서|고)?|지|죠|네|다|에요|니까)|입니다|인데|임)요?|(?<=호)(?:였(?:어|고|는데|음|다|지|네|습니다)|야|요|고|며|면|라(?:서|고)?|지|죠|네|다|예요|니까)요?)?(?![가-힣])/;
function kakaoGuardBuildingNumberV229165(t, rows) {
  const spans = kakaoGuardMoneySpansV229126(t);
  for (const span of spans) {
    if (span.unit || span.dateBit) continue;
    const digits = t.slice(span.start, span.num);
    if (!/^\d{1,4}$/.test(digits) || !/\s/.test(t.slice(span.num, span.end))) continue;
    const word = t.slice(span.end).match(KAKAO_GUARD_BUILDING_WORD_V229165);
    if (!word || !rows.some((row) => Number(row.amount) === Number(digits))) continue;
    if (spans.some((other) => other !== span && other.like)) return { number: digits, word: word[1] };
  }
  return null;
}
const KAKAO_GUARD_PAYER_SUBJECT_V229165 = new RegExp(KAKAO_GUARD_GIVER_V229126.source.replace("(?:이|가|께서|에서)", "(?:이|가|께서)"), "g");
// V22.9.165 Codex 처음 검토 K4-⑨: 남 주어 뒤의 전언형(‘친구가 치킨 24000원 냈대’·‘냈대요’·‘내줬대’·‘냈다고’·‘계산했대’)도 맺는 꼴로 본다 — 말한 사람의 지출로 저장됐다.
// 사 준 말·산 말의 전언형(‘선배가 밥 12000원 사줬대’·‘친구가 치킨 24000원 샀대’·‘선배가 커피 4500원 쐈대’)도 같은 주어 판정으로 묻는다. 맺는 꼴 ‘사줬어’·‘쐈어’ 는
// V22.9.164 판정이 받고, ‘샀어’ 는 그대로다(전언형만 — 들은 말은 말한 사람이 낸 돈이 아니다). 주어 없는 ‘치킨 24000원 냈대’ 는 예전 그대로 저장된다(확인된 남 주어가 없다).
// Codex 재검토 R2-K9: 들은 말의 다른 끝말(‘냈답니다’·‘냈다더라고’·‘냈다던데’·‘냈단다’·‘냈다며’·‘계산했답니다’·‘샀답니다’·‘샀더라고’)도 같다 — 확인된 남 주어 뒤에서만
// 묻는다(‘내가 … 냈답니다’·주어 없는 ‘치킨 24000원 냈답니다’ 는 예전처럼 저장).
const KAKAO_GUARD_HEARSAY_END_V229165 = "대|다고|다더라(?:고|구)?|더라(?:고|구)?|다네|다는데|답니다|단다|다던데|다던가|다며|다면서";
const KAKAO_GUARD_PAID_VERB_V229165 = new RegExp(String.raw`(?<![가-힣])(?:냈|냄|내셨|내\s?(?:줬|줌|주셨|주심)|(?:계산|결제)\s?(?:했|함|하셨|하심|해\s?(?:줬|줌|주셨|주심)))(?:다|어|음|습니다|네|${KAKAO_GUARD_HEARSAY_END_V229165})?요?(?![가-힣])`, "g");
const KAKAO_GUARD_BOUGHT_HEARSAY_V229165 = new RegExp(String.raw`(?<![가-힣])(?:샀|사\s?(?:줬|주셨)|쐈)(?:${KAKAO_GUARD_HEARSAY_END_V229165})요?(?![가-힣])`, "g");
const KAKAO_GUARD_ORG_TREAT_V229165 = new RegExp(KAKAO_GUARD_GIVER_V229126.source.replace("(?:이|가|께서|에서)", "에서") + String.raw`\s?사\s?(?:준|주신)\s(?=[가-힣A-Za-z])`);
// 낸 말(t 의 at 자리) 앞의 주어 가운데 그 말의 주어로 남는 것에 남이 있는가(위 ① 설명).
function kakaoGuardPayerIsOtherV229165(t, at) {
  const subjects = [];
  for (const m of t.matchAll(KAKAO_GUARD_PAYER_SUBJECT_V229165)) { if (m.index >= at) break; subjects.push({ at: m.index, end: m.index + m[0].length, other: true }); }
  for (const m of t.matchAll(KAKAO_GUARD_SELF_ALL_V229164)) { if (m.index >= at) break; subjects.push({ at: m.index, end: m.index + m[0].length, other: false }); }
  subjects.sort((a, b) => a.at - b.at);
  return subjects.some((s, k) => s.other && !KAKAO_GUARD_REL_VERB_V229164.test(t.slice(s.end, s.end + 24))
    && !kakaoGuardSubClauseV229164(t.slice(s.end, k + 1 < subjects.length ? subjects[k + 1].at : at)));
}
function kakaoGuardPaidByOtherMoreV229165(t, rows) {
  if (!rows.some((row) => row.type === "expense")) return false;
  if (KAKAO_GUARD_ORG_TREAT_V229165.test(t)) return true;
  return [...t.matchAll(KAKAO_GUARD_PAID_VERB_V229165), ...t.matchAll(KAKAO_GUARD_BOUGHT_HEARSAY_V229165)].some((m) => kakaoGuardPayerIsOtherV229165(t, m.index));
}
// V22.9.165 W5(웹 지적 ⑯ 의 카카오 쪽 — Codex 처음 검토): 한글 수만 쓴 금액 + 통화(‘호텔 백 유로’ → 100원·‘라멘 만 엔’ → 10,000원)와 수 + 통화 뒤의 서술 끝말(‘호텔 100
// 유로였어요’·‘호텔 100 불입니다’ → 100원)이 원화로 저장됐다(V22.9.126·164 판정은 한 글자 한글 단위(‘백’·‘만’)를 금액 자리로 세지 않고, 통화 뒤 끝말은 정해 둔 목록만 본다).
// Codex 고친 부분 재검토 R2-W2·W3(12-08): 처음 고침은 이 판정을 웹(client/shared-input-nlu.js foreignCurrencyAmountIn 의 words)과 따로 적어 두 길이 갈렸다 — ‘호텔 100 불이고’ 는
// 카카오만, ‘호텔 100 불이라고’·‘쌀국수 5만 동이었어’ 는 웹만 묻고, ‘호텔 천 파운드’ 는 웹이 1,000원으로 저장했다. 이제 V22.9.126·164 판정(kakaoGuardMoreV229126 — 운영 그대로)이
// 넘긴 말을 웹과 같은 함수 foreignCurrencyAmountIn(글, { words: true })로 한 번 더 본다(통화 낱말·수 표기·앞뒤 배치·끝말 목록·파운드 무게 예외·괄호와 제목 묶음이 한 곳).
// 금액을 새로 읽지 않는다(묻기만 넓힌다). 웹과 갈리는 것은 앞 판정이 이미 묻던 말뿐이다(제목 묶음 속 통화 ‘도서 「100엔으로 사는 법」 12000원’ — 웹은 12,000원, 카카오는 운영처럼 묻는다).
// 읽지 못한 조각의 외화(‘커피 4500, 기념품 20달러’)는 V22.9.126 판정처럼 보지 않는다(kakaoGuardReadTextV229126) — 카카오는 커피만 저장하고 그 조각을 못 읽은 말로 알린다(웹은 한 입력이 한 기록이라 막는다).
// V22.9.165 W5(웹 지적 ⑱ 의 카카오 쪽): 대출 이자가 수입으로 읽힌 말 가운데 V22.9.164 판정(kakaoGuardLoanIncomeV229164 — 운영 그대로)이 넘기던 꼴도 묻는다 — 대출 낱말과 ‘이자’
// 사이의 ‘원리금’·‘원금’(‘주담대 원리금 이자 80000원’), 받은 쪽이 분명하지 않은 ‘입금·입금됨·입금됐’(‘마통 이자 30000원 은행에 입금’). 재검토 R2-W4·W5(12-08): 처음 고침은
// 웹(client/shared-input-parsers.js quickLoanInterestIncome)과 정규화·연결어·받은 말을 따로 적어 ‘마통 (이자) 30000원’·‘마통 원금과 이자 80000원’·‘마통 이자 30000원 입금받지
// 못함’ 을 카카오만 수입으로 저장했다. 이제 수입으로 읽힌 줄마다 웹과 같은 함수를 부른다(받지 않았다는 말·고지서 같은 돈 아닌 것을 받은 말은 받은 말로 보지 않는다 — 그 함수 설명).
// 기록이 한 건이면 받은 글 전체도 본다 — 웹은 한 줄 전체를 보는데, 카카오 해석기는 ‘마통 원금, 이자 30000원’ 을 쉼표에서 잘라 기록 줄에 대출 낱말이 남지 않는다.
function kakaoGuardLoanIncomeMoreV229165(text, rows) {
  return rows.some((row) => row.type === "income" && [typeof row?.raw_text === "string" ? row.raw_text : "", rows.length === 1 ? String(text || "") : ""].some((part) => part && quickLoanInterestIncome(part, "income")));
}
function kakaoGuardNewV229165(text, rows) {
  const t = kakaoGuardNormV229120(String(text || "").replace(/\r/g, ""));
  if (foreignCurrencyAmountIn(kakaoGuardReadTextV229126(t, rows), { words: true })) return { kind: "currency", text: "원화가 아닌 금액으로 보여서 저장하지 않았어요.\n원으로 바꾼 금액으로 다시 보내 주세요.\n예: 기념품 43500원", quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  if (!KAKAO_GUARD_EXPLICIT_TYPE_V229126.test(t) && kakaoGuardLoanIncomeMoreV229165(text, rows)) return { ...kakaoGuardTypeConflictReplyV229126(text, rows), kind: "loan_interest" };
  const building = kakaoGuardBuildingNumberV229165(t, rows);
  if (building) {
    const label = `${building.number} ${building.word}`;
    return { kind: "building_number", text: `건물 번호로 보이는 ‘${label}’${building.word === "동" ? "을" : "를"} 금액으로 읽어서 저장하지 않았어요.\n번호에 붙여 ‘${building.number}${building.word}’ 처럼 다시 보내 주세요.\n예: ${building.number}${building.word} 관리비 50000원`, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  if (!KAKAO_GUARD_EXPLICIT_TYPE_V229126.test(t) && kakaoGuardPaidByOtherMoreV229165(t, rows)) {
    return { kind: "paid_by_other", text: "다른 사람이 낸 돈으로 보여서 저장하지 않았어요.\n내가 낸 돈이면 앞에 ‘지출’ 을 붙여 다시 보내 주세요.\n예: 지출 밥 12000원", quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  return null;
}

// V22.9.166 K1(전체 점검 2026-12-09): 낱말 있는 조각과 맨 금액 조각이 섞인 한 줄 — 저장하지 않고 되묻는다(V22.9.165 판정까지 모두 받지 않은 말에만).
// ‘2080 치약 4500’ 이 2,080원 [기타지출] + 치약 4,500원 두 건으로, ‘이천 쌀 30000’ 이 2,000원 + 쌀 30,000원 두 건으로 저장됐다(‘1865 와인 25000’·‘100 버스 1500’·‘사천 탕수육
// 25000’·‘5000 커피 4500’·‘커피 4500 5000’ 도 — 답은 ‘새로 저장 2건’). 해석기가 구분 부호 없이 금액 자리에서만 나눈 조각(nlu/transaction-parser.js splitByAmountEnds) 가운데
// 낱말 없는 맨 금액 조각이 따로 한 건이 되기 때문이다. 금액 읽기·나누기는 그대로 두고, 아래가 모두 맞을 때만 저장하지 않고 묻는다(DB 를 부르지 않는다):
//   ① 받은 글이 한 줄이고(줄바꿈 없음), ② 사람이 구분 부호·이음말(쉼표·띄운 빗금·가운뎃점·‘그리고/또’·‘랑/하고’·금액 있는 세미콜론·한 줄 번호 목록)로 나누지 않은 한 토막이
//   금액 자리에서만 둘 이상의 조각으로 나뉘었고, ③ 그 조각 가운데 금액 말고는 아무 글자도 없는 조각(맨 금액 — 날짜 말·결제수단 말·낱말이 하나도 없다)이 그 금액의 기록이
//   됐고, ④ 그 조각과 이음말·부호 없이 이어진 조각들(같은 묶음) 가운데 제 낱말(해석기가 메모로 남기는 말 — 금액·날짜 말·결제수단 말·구분 낱말·쓴 말을 뺀 것)이 있는
//   조각의 기록이 함께 있다.
// 그대로 두는 것: 모든 조각이 맨 금액(‘3000 5000’), 날짜 말·결제수단 말만 붙은 금액 조각(‘어제 5000 오늘 3000’·‘카드 5000 커피 4500’), 사람이 구분 부호·이음말·줄바꿈으로
// 나눈 글(‘5000, 커피 4500’·여러 줄 — 금액에 붙여 쓴 이음말·부호 ‘커피 4500랑 5000’·‘5000 + 커피 4500’ 도 같다), 금액으로 시작해 낱말로 끝나는 꼴(‘4000 커피 5000 라면’ —
// V22.9.93 Q-76 이 두 건으로 맞게 읽는다), 합계 끝말(‘커피 4000 택시 8000 총 12000원’), 한 건으로 읽히는 글(‘5000 월세’·‘2080치약 4500’·‘이천쌀 30000’).
// 토막·조각은 해석기와 같은 함수를 같은 차례로 불러 다시 나눈다(V22.9.164 여러 줄 날짜 판정 kakaoGuardLineDatesInScopeV229164 와 같은 방법 — 줄 나누기·조각 나누기·날짜만 쓴
// 조각 잇기·금액 끝 나누기 두 번). 다시 나눈 조각은 기록의 원문과 맞을 때만 쓴다(원문 = 그 조각 그대로, 또는 해석기가 머리 날짜를 앞에 붙인 꼴) — 어긋나면 묻지 않는다
// (예전 그대로 저장). 맨 금액인지는 사람이 쓴 조각으로 본다: ‘어제 커피 4500 5000’ 의 ‘5000’ 은 해석기가 머리 날짜를 붙여 원문이 ‘어제 5000’ 이지만 쓴 글은 맨 금액이라
// 묻는다. 제 낱말이 있는지는 해석기가 그 기록의 메모를 정할 때와 같은 다듬기(parseTransaction 의 cleanMemo — 분류 이름으로 채우기 전의 메모)로 본다.
// 답은 맨 금액으로 쓴 글과 읽은 금액을 그대로 보인다. 예문은 받은 글로 만들 수 있을 때만 받은 글로: 맨 금액을 바로 뒤 낱말 조각에 붙여 쓴 꼴(‘2080치약 4500’)이 그 낱말
// 조각과 같은 구분·금액·날짜의 한 건으로 읽히고 저장 직전 안전망·금액 상한에도 걸리지 않을 때다(40자 안 — 단위까지 쓴 맨 금액 ‘오천원’ 과 날짜 말로 시작하는 낱말 조각으로는
// 만들지 않는다). 그 예문을 만들 수 없을 때는 수가 이름 뒤에 온 꼴(‘맥주 500 4500’·‘버스 150 1500’·‘신발 270 89000’ — 답이 가리키는 맨 금액은 실제 값이고, 이름에 붙을 숫자는
// 바로 앞 조각의 수다)을 본다: 맨 금액 바로 앞 조각(같은 묶음)이 ‘이름 + 숫자만 쓴 금액 자리’ 로 끝나고 그 금액이 1,000원 미만이면, 그 숫자를 이름에 붙이고 맨 금액을 뒤에 둔
// 글(‘맥주500 4500’)을 다시 읽어 맨 금액의 한 건으로 읽힐 때만 예문으로 쓴다(kakaoGuardNewV229166). 둘 다 아니면 고정 예문이다. 그래서 둘째 줄은 ‘숫자가 이름의 일부면’ 이라고
// 쓴다 — 이름에 붙일 숫자가 첫 줄이 가리킨 맨 금액이 아닐 수 있다. 받은 글로 만드는 두 예문 모두: 받은 글의 글자 그대로인 조각으로만 만들고(다듬기가 바꾼 ‘커피 ₩4500’·‘H&M’
// 은 쓰지 않는다), 붙이면 다른 수가 되는 자리(숫자 + 숫자 — ‘5000’ + ‘7up’, ‘A4’ + ‘500’)는 만들지 않으며, 예문이 든 답이 저장한 답으로 읽히면(‘… 등록했어요 …’) 고정 예문을 쓴다.
// 이 판에서 묻지 않는 이웃 꼴(예전 그대로): 금액 하나뿐인 ‘이천 쌀’·‘2080 치약’(쌀 2,000원·치약 2,080원 한 건), 머리 날짜·구분 낱말이 붙은 ‘어제 2080 치약 4500’·‘지출 2080 치약
// 4500’, 뒤에 말이 이어져 금액 앞에서 나뉘는 ‘2080 치약 4500 카드’·‘2080 치약 4500 샀어’, 낱말 조각끼리인 ‘RTX 4060 그래픽카드 450000’·‘맥주 500 2잔 9000’, 여러 줄 글의 한 줄,
// 수 뒤에 마침표를 찍은 ‘2080. 치약 4500’(마침표도 해석기가 떼어 내는 부호라 끊는 자리로 본다). 다듬기가 지우는 부호 가운데 금액 자리 바로 뒤의 ‘&’·‘|’ 는 사람이 나눈
// 표시로 본다(kakaoGuardSplitMarksV229166 — ‘5000 & 커피 4500’ 은 예전처럼 두 건). 그 밖의 지우는 부호(: = ! ? ~ * 와 이름 속의 &)는 빈칸과 같아 묻는다.
// 합이 맞는 합계 끝말이 함께 적힌 글(‘김밥 3000 5000 총 8000원’)도 묻지 않는다(kakaoGuardTotalTailV229166). 앞에 원화 기호를 쓴 맨 금액(‘₩5,000 커피 4,500’)은 묻는다.
const KAKAO_GUARD_BARE_AMOUNT_EXAMPLE_V229166 = "2080치약 4500원";
const KAKAO_GUARD_BARE_AMOUNT_EXAMPLE_MAX_V229166 = 40;
// 단위까지 쓴 맨 금액(‘오천원’·‘만원’·‘5,000원’ — 금액 자리의 글이 ‘원’ 으로 끝난다 — 과 앞에 원화 기호를 쓴 ‘₩5,000’). 이런 글로는 붙여 쓴 예문을 만들지 않는다.
const KAKAO_GUARD_BARE_AMOUNT_UNIT_V229166 = /원$/;
// Codex 처음 검토 K1-①: 앞에 원화 기호를 쓴 맨 금액(‘₩5,000 커피 4,500’·‘￦5000 치약 4500’)은 두 건으로 저장됐다 — 다듬은 글에서 기호가 금액 자리 앞의 ‘원’ 한 글자로 남아
// (‘원5,000’) 맨 금액으로 보지 않았다. 금액 자리 앞에 그 한 글자만 있으면(띄어 쓴 ‘₩ 5,000’ 도) 맨 금액이다 — 뒤에 ‘원’ 을 쓴 ‘5000원 커피 4500’ 과 같은 되묻기. 금액 읽기는
// 그대로다(‘₩5000’·‘커피 ₩4500’ 은 한 건, 결제수단 말·날짜 말이 함께 붙은 ‘카드 ₩5000 커피 4500’·‘어제 ₩5000 커피 4500’ 은 앞 판처럼 그대로 저장).
const KAKAO_GUARD_BARE_AMOUNT_WON_LEAD_V229166 = "원";
// 맨 금액 조각에서 금액 자리(와 앞의 원화 기호)를 뺀 나머지에 남아도 되는 것은 빈칸과 마침표뿐이다(글자·숫자·그 밖의 부호가 하나라도 있으면 맨 금액이 아니다).
const KAKAO_GUARD_BARE_AMOUNT_LEFT_V229166 = /[^\s.]/;
// Codex 처음 검토 K1-③′: 금액 자리 바로 뒤에 쓴 ‘&’·‘|’ 는 사람이 나눈 표시다(‘5000 & 커피 4500’·‘커피 4500 & 5000’ — 예전처럼 두 건). 다듬기가 지우는 부호라 해석기에게는
// 빈칸과 같고 그래서 처음에는 물었다 — ‘+’·쉼표와 같게, 그 자리를 쉼표로 바꾼 글을 다시 나눈다(받은 글 기준, 이 판정 안에서만). 금액 자리 뒤가 아닌 ‘&’(이름 속의 ‘커피 &
// 케이크 9000 3000’·‘H&M 티셔츠 15000 3000’)는 빈칸 그대로라 묻는다. 표시 바로 앞 글만 본다(빈칸에서 시작하는 48자 안 — 금액 자리 하나가 들어가는 길이). 표시가 여덟 곳을
// 넘는 글은 보지 않는다(빈칸처럼 — 글 길이에 비례하는 일만 한다). ‘and’·‘:’·‘=’·‘!’·‘?’·‘~’·‘*’ 는 나눈 표시로 보지 않는다(빈칸과 같다).
const KAKAO_GUARD_BARE_AMOUNT_SPLIT_MARK_V229166 = /[&|＆｜]+/g; // 전각 ‘＆’·‘｜’ 도(다듬기가 반각으로 접은 뒤 지운다 — 여기서는 접기 전 글을 본다)
const KAKAO_GUARD_BARE_AMOUNT_SPLIT_MARK_MAX_V229166 = 8;
const KAKAO_GUARD_BARE_AMOUNT_SPLIT_MARK_WINDOW_V229166 = 48;
function kakaoGuardSplitMarksV229166(src) {
  const marks = [...src.matchAll(KAKAO_GUARD_BARE_AMOUNT_SPLIT_MARK_V229166)];
  if (!marks.length || marks.length > KAKAO_GUARD_BARE_AMOUNT_SPLIT_MARK_MAX_V229166) return src;
  let out = "", from = 0;
  for (const mark of marks) {
    let start = Math.max(0, mark.index - KAKAO_GUARD_BARE_AMOUNT_SPLIT_MARK_WINDOW_V229166);
    if (start > 0) { const space = src.indexOf(" ", start); if (space >= 0 && space < mark.index) start = space + 1; }
    const before = src.slice(start, mark.index);
    const n = normalizeText(before);
    const spans = findAmountTokenSpans(before);
    const last = spans[spans.length - 1];
    const afterAmount = !!last && !KAKAO_GUARD_BARE_AMOUNT_LEFT_V229166.test(n.slice(last.end));
    out += src.slice(from, mark.index) + (afterAmount ? " , " : mark[0]);
    from = mark.index + mark[0].length;
  }
  return out + src.slice(from);
}
// Codex 처음 검토 K1-③: 합이 맞는 합계 끝말이 함께 적힌 글(‘김밥 3000 5000 총 8000원’·‘2080 치약 4500 총 6580’)은 사람이 그 수를 돈으로 셈한 글이다 — 묻지 않는다(예전처럼
// 내역만 저장). 해석기는 앞 건들의 합을 적은 끝 조각을 빼고 내역만 읽는다(nlu/transaction-parser.js parseMultipleTransactions 의 Q-87: 끝 건의 메모가 합계 말이고 — ‘전체·모두·
// 전부·합쳐서·다 해서’ 는 앞 건이 둘 이상일 때 — 앞 건에 합계 말이 없고 금액이 앞 건들의 합과 같을 때). 여기서는 그 조건 그대로 본다: 기록이 되지 않은 끝 조각을 홀로 다시
// 읽어 한 건이고 메모가 그 합계 말이며 금액이 읽힌 기록들의 합과 같은가. 총액 안전망(kakaoGuardMoreV229126 의 ‘합이 맞는 총액은 … 그대로 저장한다’)이 지나 보내는 글과 같은
// 뜻이고, 그 정규식(총·합계·토탈)에 없는 해석기의 합계 말(합·총합·총액·총계·도합·모두·전부·합쳐서 …)과 원화 기호를 쓴 합계(‘총 ₩9,500’)까지 같게 본다. 합이 맞지 않는
// 합계는 해석기가 빼지 않아 기록으로 남고, 총액 안전망이 먼저 받는다(‘김밥 3000 5000 총 9000원’ = 총액 되묻기 그대로).
// V22.9.168 T2: 해석기의 totalWord 에 더한 띄어 쓴 합계 말(총\s?금액·총\s?비용·총\s결제\s?금액·합계\s금액)을 사본에도 글자 그대로 더한다.
const KAKAO_GUARD_TOTAL_TAIL_WORD_V229166 = /^(?:(?:총|합|합계|총합|총액|총계|총\s?금액|총합계|총\s?비용|총\s결제\s?금액|합계\s금액|도합|토탈|소계|total|TOTAL|Total)(?:은|는|이|가|을|를)?|계|→)$/;
const KAKAO_GUARD_TOTAL_TAIL_ALL_V229166 = /^(?:전체|모두|전부|합쳐서|다\s?해서|해서)$/;
// 끝에서부터 보는 조각 수. 해석기는 읽힌 건 가운데 마지막 건을 합계 끝말로 본다 — 그 뒤에 읽히지 않은 조각(‘… 총 9500, 끝’ 의 ‘끝’)이 있어도 같다. 끝에서 세 조각까지 본다(읽히지 않은 조각 둘까지 건넌다).
const KAKAO_GUARD_TOTAL_TAIL_PIECES_V229166 = 3;
// 메모가 해석기의 합계 말인가(끝 조각의 판정과, 합계 말 조각에는 예문을 붙이지 않는 데에 쓴다).
const kakaoGuardTotalMemoV229166 = (memo) => KAKAO_GUARD_TOTAL_TAIL_WORD_V229166.test(String(memo || "")) || KAKAO_GUARD_TOTAL_TAIL_ALL_V229166.test(String(memo || ""));
// V22.9.167 검토 R2-5: 끝 기록(row)의 조각에 제 날짜 말이나 결제수단이 있는가. 결제수단 = 해석기가 그 조각에서 읽은 것(여러 건 글의 조각은 요청 엔티티 없이 읽는다). 날짜 = 기록 원문의
// 날짜 말 가운데 해석기가 앞 조각의 머리 날짜를 붙인 것(splitTransactionClauses 의 carryDate — 받은 글에 그 원문 그대로가 없다)을 뺀 것.
function kakaoGuardTailOwnV229167(text, row) {
  if (String(row?.payment_method || "").trim()) return true;
  const raw = normalizeText(String(row?.raw_text || "")).trim();
  if (!raw || !hasDateHint(raw)) return false;
  if (normalizeText(stripCardDigitsV22994(foldInputWidth(String(text || "")))).includes(raw)) return true;
  const lead = extractLeadingDateHint(raw);
  return !!lead && hasDateHint(raw.slice(lead.length).trim());
}
function kakaoGuardTotalTailV229166(tails, rows) {
  for (const tail of tails) {
    const got = parseMultipleTransactions(tail, {});
    if (!got.length) continue; // 읽히지 않은 끝 조각은 해석기도 버렸다 — 그 앞 조각을 본다
    // 해석기의 ‘전체·모두·전부·합쳐서·다 해서’ 는 앞 건이 둘 이상일 때만 합계 말이다 — 이 판정에 오는 글은 기록이 늘 둘 이상이라(kakaoGuardBareAmountV229166 의 싼 판정) 따로 보지 않는다.
    if (got.length !== 1 || !kakaoGuardTotalMemoV229166(got[0].memo) || rows.some((row) => kakaoGuardTotalMemoV229166(row.memo))) return false;
    return Number(got[0].amount) === rows.reduce((sum, row) => sum + Number(row.amount), 0);
  }
  return false;
}
// 받은 글로 만든 예문은 받은 글의 글자로만 만든다(Codex 처음 검토 K1-①·③′ 의 이웃): 다듬기가 바꾼 조각(원화 기호 ‘커피 ₩4500’ → ‘커피 원4500’, 지운 부호 ‘H&M’ → ‘H M’)으로는
// 만들지 않는다 — 빈칸·쉼표를 뺀 글로 견준다(해석기가 날짜만 쓴 조각을 이어 붙인 ‘택시 8000, 어제’ → ‘택시 8000 어제’ 는 받은 글 그대로다).
const KAKAO_GUARD_BARE_AMOUNT_TYPED_SKIP_V229166 = /[\s,]/g;
// 제 낱말이 없는 조각의 다듬은 메모(분류 이름으로 채우기 전 — nlu/transaction-parser.js parseTransaction 의 bareMemo)와, 그런 기록에 채워지는 기본 분류 이름.
const KAKAO_GUARD_NO_OWN_MEMO_V229166 = /^기타(?:지출|수입)$/;
// 이름 뒤에 온 수(‘맥주 500 4500’ 의 500): 단위·쉼표·한글 수 없이 숫자만 쓴 금액 자리가 조각의 끝이고(뒤에 다른 글이 없다) 그 금액이 이 값보다 작을 때만 이름에 붙인 예문을 만든다.
// 1,000원부터는 두 수가 모두 돈일 수 있어(‘커피 4500 5000’·‘택시 4800 8200’) 만들지 않는다 — ‘커피4500 5000’ 을 권하면 그대로 보낸 사람의 앞 금액이 사라진다.
const KAKAO_GUARD_BARE_AMOUNT_NAME_NUMBER_V229166 = /^\d+$/;
const KAKAO_GUARD_BARE_AMOUNT_NAME_NUMBER_BELOW_V229166 = 1000;
// 붙이면 다른 수가 되는 자리: 숫자로 끝나는 글 바로 뒤에 숫자로 시작하는 글(‘5000’ + ‘7up’ = ‘50007up’, ‘A4’ + ‘500’ = ‘A4500’). 이런 글로는 예문을 만들지 않는다.
const KAKAO_GUARD_BARE_AMOUNT_DIGIT_END_V229166 = /\d$/;
const KAKAO_GUARD_BARE_AMOUNT_DIGIT_START_V229166 = /^\d/;
// V22.9.167 K10: paidMode 면 맨 금액 대신 결제수단 말만 붙은 금액 조각을 찾는다(kakaoGuardPaidPieceV229167 — 맨 금액 판정의 결과는 그대로).
function kakaoGuardBareAmountV229166(text, rows, paidMode = false) {
  // 싼 판정 먼저: 기록이 둘 이상이고, 메모가 기본 분류 이름인 기록(맨 금액 조각의 기록이 그렇다)과 그렇지 않은 기록이 함께 있을 때만 글을 다시 나눈다.
  const noOwnMemo = (row) => KAKAO_GUARD_NO_OWN_MEMO_V229166.test(String(row?.memo || ""));
  if (rows.length < 2 || !rows.some(noOwnMemo) || rows.every(noOwnMemo)) return null;
  const src = stripCardDigitsV22994(foldInputWidth(String(text || ""))).trim();
  if (!src || /[\r\n]/.test(src)) return null;
  // 조각이 기록이 된 행: 원문이 그 조각 그대로이거나, 해석기가 머리 날짜를 앞에 붙인 꼴(‘어제 5000’)이다.
  const rowOf = (piece) => rows.find((row) => {
    const raw = String(row?.raw_text || "").trim();
    return raw === piece || (raw.endsWith(` ${piece}`) && extractLeadingDateHint(raw) === raw.slice(0, -piece.length - 1));
  });
  // Codex 재검토(12-09) ②: 나눈 표시(‘&’·‘|’)를 쉼표로 바꾼 글은 해석기가 읽은 기록과 건수·금액이 같을 때만 쓴다. 해석기는 그 부호를 지우고 읽으므로 금액 자리 사이의 부호는
  // 두 수를 한 금액으로 잇는다(‘1만 & 2천 김밥 3000’ = 12,000원 + 김밥 3,000원 — ‘1만 2천 김밥 3000’ 과 같은 읽기). 그런 글을 나눈 글로 보면 맨 금액 조각(‘1만’·‘2천’)이 어느
  // 기록과도 맞지 않아 묻지 않고 저장됐다. 읽은 기록과 맞지 않으면 부호를 빈칸으로 둔 글 그대로 본다(‘1만 2천 김밥 3000’ 과 같은 되묻기). ‘5000 & 커피 4500’·‘커피 4500 & 5000’ 은
  // 쉼표로 바꾼 글도 같은 두 건이라 예전처럼 묻지 않는다. 다시 읽는 것은 나눈 표시를 실제로 바꾼 글뿐이다(한 번).
  const marked = kakaoGuardSplitMarksV229166(src);
  const sameAmounts = (got) => got.length === rows.length && got.every((row, index) => Number(row.amount) === Number(rows[index].amount));
  const split = marked === src || sameAmounts(parseMultipleTransactions(marked, {})) ? marked : src;
  const lines = [split].flatMap(splitAmountSemicolons).flatMap(splitInlineNumberedList).map((line) => normalizeText(line.trim().replace(KAKAO_LIST_MARKER_PREFIX, "")).trim()).filter(Boolean);
  const chunks = [];
  for (const line of lines) {
    for (const part of attachDateOnlyPieces(kakaoGuardSplitPiecesV229153(line).map(({ piece }) => piece.trim()).filter(Boolean))) chunks.push({ part, pieces: splitByAmountEnds(part).flatMap(splitByAmountEnds) });
  }
  // 기록이 되지 않은 끝 조각들(끝에서부터 — 해석기가 뺀 합계 끝말이 있으면 이 가운데 있다, kakaoGuardTotalTailV229166 이 본다). 끝 조각이 기록이 됐으면 뺀 합계 끝말이 없다.
  const tails = [];
  for (let c = chunks.length - 1; c >= 0 && tails.length < KAKAO_GUARD_TOTAL_TAIL_PIECES_V229166; c -= 1) {
    let rowed = false;
    for (let p = chunks[c].pieces.length - 1; p >= 0 && tails.length < KAKAO_GUARD_TOTAL_TAIL_PIECES_V229166; p -= 1) {
      if (rowOf(chunks[c].pieces[p])) { rowed = true; break; }
      tails.push(chunks[c].pieces[p]);
    }
    if (rowed) break;
  }
  for (const { part, pieces } of chunks) {
    if (pieces.length < 2) continue;
    // 금액 자리에 사람이 쓴 이음말·부호(‘커피 4500랑 5000’·‘5000 + 커피 4500’ — 해석기가 뒤 조각 머리에서 떼어 낸다, splitByAmountEnds)는 쉼표와 같게 본다: 조각을 그 자리에서
    // 끊어 묶음으로 나누고, 같은 묶음 안에서만 맨 금액 조각과 낱말 조각을 찾는다. 떼어 낸 자리 = 빈칸을 뺀 토막에서 조각을 차례로 찾을 때 앞 조각 바로 뒤가 아닌 곳이다
    // (건너뛴 글자가 있다 — 조각을 찾지 못해도 앞 조각과 다른 묶음으로 둔다).
    const whole = normalizeText(part).replace(/\s/g, ""); // 빈칸은 한 글자씩 뺀다(이 구간의 정규식은 빈칸 되풀이에 상한 없는 꼴을 쓰지 않는다)
    let cursor = 0, joins = 0;
    const groupOf = pieces.map((piece) => {
      const bit = piece.replace(/\s/g, "");
      const found = whole.indexOf(bit, cursor);
      if (found !== cursor) joins += 1;
      if (found >= 0) cursor = found + bit.length;
      return joins;
    });
    const seen = pieces.map((piece, index) => {
      const group = groupOf[index];
      const row = rowOf(piece);
      if (!row) return { piece, group, row: null, token: "", worded: false };
      // 금액 자리는 해석기가 조각을 읽을 때처럼 다듬은 글(n)의 자리다(findAmountTokenSpans). 맨 금액 = 금액 자리 하나뿐이고 남는 글이 없으며(앞에 쓴 원화 기호 한 글자는
      // 금액의 단위다) 그 금액이 기록의 금액이다.
      const n = normalizeText(piece);
      const spans = findAmountTokenSpans(piece);
      if (spans.length === 1 && Number(row.amount) === Number(spans[0].amount)) {
        const lead = n.slice(0, spans[0].start);
        const won = lead.trim() === KAKAO_GUARD_BARE_AMOUNT_WON_LEAD_V229166;
        if (!KAKAO_GUARD_BARE_AMOUNT_LEFT_V229166.test((won ? "" : lead) + n.slice(spans[0].end))) {
          const token = n.slice(spans[0].start, spans[0].end).trim();
          return { piece, group, row, token, unit: won || KAKAO_GUARD_BARE_AMOUNT_UNIT_V229166.test(token), worded: false };
        }
      }
      // 제 낱말: 해석기가 이 기록을 읽은 글(원문 — 머리 날짜를 붙인 꼴)을 해석기와 같게 다듬어, 분류 이름으로 채우기 전의 메모가 남는지 본다.
      const raw = normalizeText(foldInputWidth(String(row.raw_text || ""), true));
      const worded = !KAKAO_GUARD_NO_OWN_MEMO_V229166.test(cleanMemo(raw, extractAmount(raw)?.raw || "", row.type, row.payment_method, ""));
      // V22.9.167 K10: 결제수단 말만 붙은 금액 조각(제 낱말·날짜 말 없이 금액 자리 하나가 기록 금액이고 기록에 결제수단이 있다 — ‘카드 5000’). paidMode 에서만 본다.
      // 조각의 글은 결제수단 말 하나와 그 금액뿐이어야 한다(kakaoGuardPaidOnlyPieceV229167 — 조사·낸 말이 붙은 ‘3000원은 현금으로 냄’·‘삼성카드 결제 1230원’ 은 아니다).
      const method = String(row.payment_method || "").trim();
      const paid = paidMode && !worded && !!method && spans.length === 1 && Number(row.amount) === Number(spans[0].amount) && !hasDateHint(piece)
        && !!kakaoGuardPaidOnlyPieceV229167(n, spans[0], method);
      return { piece, group, row, token: "", worded, paid };
    });
    const at = seen.findIndex((item) => (paidMode ? item.paid : item.token) && seen.some((other) => other.worded && other.group === item.group));
    if (at < 0) continue;
    if (paidMode) {
      const near = [seen[at + 1], seen[at - 1]].find((other) => other?.worded && other.group === seen[at].group) || seen.find((other) => other.worded && other.group === seen[at].group);
      return { paid: { piece: seen[at].piece, row: seen[at].row, worded: near }, tails };
    }
    const next = seen[at + 1], prev = seen[at - 1];
    return { token: seen[at].token, unit: seen[at].unit, amount: Number(seen[at].row.amount), next: next?.worded && next.group === seen[at].group ? next : null, prev: prev?.worded && prev.group === seen[at].group ? prev : null,
      tails, typed: src.replace(KAKAO_GUARD_BARE_AMOUNT_TYPED_SKIP_V229166, ""), normal: normalizeText(src).replace(KAKAO_GUARD_BARE_AMOUNT_TYPED_SKIP_V229166, "") };
  }
  return null;
}
function kakaoGuardNewV229166(text, rows, today) {
  const hit = kakaoGuardBareAmountV229166(text, rows);
  if (!hit) return null;
  // 합이 맞는 합계 끝말이 함께 적힌 글은 묻지 않는다(kakaoGuardTotalTailV229166 — 예전처럼 내역만 저장).
  if (kakaoGuardTotalTailV229166(hit.tails, rows)) return null;
  let bareAmountExample = KAKAO_GUARD_BARE_AMOUNT_EXAMPLE_V229166;
  // 받은 글 그대로인 조각인가(빈칸·쉼표를 빼고 견준다 — 다듬기가 바꾼 조각으로는 예문을 만들지 않는다).
  // Codex 재검토(12-09) ⑰: 글의 다른 자리에 같은 글자가 있다는 것만으로는 아니다 — ‘5000 H&M 티셔츠 15000, HM 티셔츠 15000’ 의 다듬은 조각 ‘H M 티셔츠 15000’ 이 뒤 건의
  // ‘HM 티셔츠 15000’ 글자에 맞아 예문 ‘5000H M 티셔츠 15000’ 이 나왔다. 그 조각의 글자가 받은 글에 나오는 횟수가 다듬은 글에 나오는 횟수보다 적으면 다듬기가 만든 자리가
  // 있다(받은 글에 없는 꼴) — 예문으로 쓰지 않는다(고정 예문).
  const countIn = (hay, bit) => { let count = 0; for (let at = hay.indexOf(bit); at >= 0; at = hay.indexOf(bit, at + 1)) count += 1; return count; };
  const typed = (piece) => {
    const bit = piece.replace(KAKAO_GUARD_BARE_AMOUNT_TYPED_SKIP_V229166, "");
    return bit !== "" && hit.typed.includes(bit) && countIn(hit.typed, bit) >= countIn(hit.normal, bit);
  };
  // 붙여 쓴 꼴: 맨 금액 안의 빈칸(‘2 천’·‘4500 원’)도 빼고 바로 뒤 낱말 조각 앞에 붙인다. 그 글을 해석기·안전망에 다시 넣어 확인한 것만 예문으로 쓴다
  // (‘3000만두 5000’·‘2천김밥 3000’ 은 한 건이라 쓰고, ‘5000원두 12000’·‘1000원조국밥 9000’ 은 두 건으로 읽혀 쓰지 않는다).
  // 해석기가 그 낱말 조각의 기록에 머리 날짜를 붙였으면(‘어제 커피 4500 5000 김밥 3000’ 의 원문 ‘어제 김밥 3000’) 예문에도 그 날짜 말을 앞에 둔다(‘어제 5000김밥 3000’) —
  // 예문대로 보냈을 때 날짜가 달라지는 글은 예문으로 쓰지 않는다. 낱말 조각이 날짜 말로 시작하면(‘100 오늘 커피 4500’ 의 ‘오늘 커피 4500’) 붙여 쓴 꼴이 그 날짜 말을
  // 이름에 붙여 버리므로(‘100오늘 커피’) 만들지 않는다. 맨 금액을 단위까지 쓴 글(‘오천원 택시 8000’·‘만 원 커피 4500’)도 만들지 않는다 — 돈이라고 적은 글을 이름에 붙여
  // 쓰라고(‘오천원택시 8000’) 권하지 않는다(숫자에 붙인 ‘5000원’ 은 붙여 써도 두 건으로 읽혀 원래 고정 예문이었다 — 한글 수도 같게 맞춘다).
  const nextRaw = String(hit.next?.row?.raw_text || "").trim();
  const head = hit.next && nextRaw.endsWith(` ${hit.next.piece}`) ? nextRaw.slice(0, -hit.next.piece.length) : "";
  // 숫자로 끝나는 맨 금액을 숫자로 시작하는 낱말 조각에 붙이면 다른 수가 된다(‘5000 7up 1500’ → ‘50007up’) — 만들지 않는다. 낱말 조각의 이름이 합계 말이면(합이 맞지 않아
  // 해석기가 빼지 않은 ‘김밥 3000 5000 합 9000’ 의 ‘합 9000’ — 붙이면 ‘5000합 9000’) 이름에 붙일 글이 아니다 — 만들지 않는다(아래 이름 뒤 수 예문도 같다).
  // Codex 재검토(12-09) ②: 맨 금액 글도 받은 글 그대로여야 한다 — 나눈 표시를 사이에 둔 두 수(‘1만 & 2천 김밥 3000’ 의 ‘1만 2천’)는 받은 글에 없는 꼴이라 이름에 붙여 쓰라고
  // (‘1만2천김밥 3000’) 권하지 않는다(고정 예문). 아래 이름 뒤 수의 예문도 같다.
  const glued = hit.next && !hit.unit && !extractLeadingDateHint(hit.next.piece) && typed(hit.next.piece) && typed(hit.token) && !(KAKAO_GUARD_BARE_AMOUNT_DIGIT_END_V229166.test(hit.token) && KAKAO_GUARD_BARE_AMOUNT_DIGIT_START_V229166.test(hit.next.piece))
    && !kakaoGuardTotalMemoV229166(hit.next.row.memo)
    ? `${head}${hit.token.replace(/\s/g, "")}${hit.next.piece}` : "";
  if (glued && glued.length <= KAKAO_GUARD_BARE_AMOUNT_EXAMPLE_MAX_V229166) {
    const got = parseMultipleTransactions(glued, {});
    if (got.length === 1 && got[0].type === hit.next.row.type && Number(got[0].amount) === Number(hit.next.row.amount) && Number(got[0].amount) <= MAX_TRANSACTION_AMOUNT
      && got[0].transaction_date === hit.next.row.transaction_date && !kakaoRecordGuardV229120(glued, got, today)) bareAmountExample = glued;
  }
  // 위 예문을 만들 수 없을 때만 — 수가 이름 뒤에 온 꼴(‘맥주 500 4500’): 맨 금액 바로 앞 조각이 ‘이름 + 숫자만 쓴 금액 자리’ 그대로이고 그 금액이 1,000원 미만일 때, 숫자를 이름에
  // 붙이고 맨 금액을 뒤에 둔 글(‘맥주500 4500’)을 다시 읽는다. ‘그대로’ = 해석기가 그 조각에서 메모로 남긴 말이 금액 자리 앞의 글 전부이고(날짜 말·결제수단 말·구분 낱말·쓴 말이
  // 섞였으면 메모가 달라진다) 해석기가 머리 날짜를 붙이지 않은 조각이다(원문 = 조각). 숫자만 = 금액 자리부터 조각 끝까지가 숫자뿐(단위 ‘500원’·한글 수 ‘오백’·뒤에 다른 글 없음).
  // 다시 읽은 글이 한 건이고 금액이 맨 금액과 같고 구분·날짜가 앞 조각의 기록과 같고 금액 상한 안이며 안전망에 걸리지 않을 때만 예문으로 쓴다(40자 안) — 판단이 갈리면 고정 예문.
  if (bareAmountExample === KAKAO_GUARD_BARE_AMOUNT_EXAMPLE_V229166 && hit.prev) {
    const before = hit.prev.row;
    const n = normalizeText(hit.prev.piece);
    const spans = findAmountTokenSpans(hit.prev.piece);
    const name = spans.length === 1 ? n.slice(0, spans[0].start).trim() : "";
    const number = spans.length === 1 ? n.slice(spans[0].start) : "";
    if (name === String(before.memo || "") && String(before.raw_text || "").trim() === hit.prev.piece && KAKAO_GUARD_BARE_AMOUNT_NAME_NUMBER_V229166.test(number)
      && Number(before.amount) < KAKAO_GUARD_BARE_AMOUNT_NAME_NUMBER_BELOW_V229166 && typed(hit.prev.piece) && typed(hit.token) && !KAKAO_GUARD_BARE_AMOUNT_DIGIT_END_V229166.test(name) && !kakaoGuardTotalMemoV229166(before.memo)) {
      const named = `${name}${number} ${hit.token}`;
      if (named.length <= KAKAO_GUARD_BARE_AMOUNT_EXAMPLE_MAX_V229166) {
        const got = parseMultipleTransactions(named, {});
        if (got.length === 1 && got[0].type === before.type && Number(got[0].amount) === hit.amount && Number(got[0].amount) <= MAX_TRANSACTION_AMOUNT
          && got[0].transaction_date === before.transaction_date && !kakaoRecordGuardV229120(named, got, today)) bareAmountExample = named;
      }
    }
  }
  // 답 글(예시 줄의 자리는 bareAmountExample 하나다 — 지금 고른 예문을 읽는다).
  const reply = () => `‘${hit.token}’ 부분이 따로 쓴 돈 ${kakaoGuardCommasV229159(hit.amount)}원으로 읽혀서 저장하지 않았어요.\n숫자가 이름의 일부면 이름에 붙여 쓰고, 따로 쓴 돈이면 한 건씩 보내 주세요.\n예: ${bareAmountExample}`;
  // Codex 처음 검토 K1-⑤: 받은 글로 만든 예문에 저장했다는 말이 들어 있으면(‘5000 헬스장 등록했어요 30000’ 의 예문 ‘5000헬스장 등록했어요 30000’) 반복 방지가 이 되묻기를 저장한
  // 답으로 읽어(armKakaoRepeatGuard — AB_KAKAO_PERSISTED_RESPONSE) 곧바로 다시 보낸 같은 글에 ‘방금 같은 내용을 처리했어요’ 라고 답했다(저장은 둘 다 0건). 답 글이 그 판정에
  // 걸리면 고정 예문을 쓴다 — 고정 예문의 답은 걸리지 않는다(첫 줄이 보이는 맨 금액은 금액 글자뿐이다).
  if (bareAmountExample !== KAKAO_GUARD_BARE_AMOUNT_EXAMPLE_V229166 && AB_KAKAO_PERSISTED_RESPONSE.test(reply())) bareAmountExample = KAKAO_GUARD_BARE_AMOUNT_EXAMPLE_V229166;
  return { kind: "bare_amount", text: reply(), quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
}

// V22.9.167 K3(C — 12-09 후보 재현, 사용자 결정 2 — 2026-12-11): 점으로만 이은 두 수(‘콜라 1.5 2800’ 의 ‘1.5’)를 해석기가 날짜(1월 5일)로 읽은 기록 — 읽힌 날이
// 앞날이거나 오늘(KST)에서 31일 넘게 지난 날이면 저장하지 않고 묻는다(31일 전 날은 저장, 32일 전부터 묻기). 날짜 읽기는 그대로다(해석기가 이 꼴을 날짜로 읽는 규칙
// client/shared-input-parsers.js quickInputDate 는 바꾸지 않는다). 묻는 조건: 글에 점으로 이은 수(1~2자리 + 점 + 1~2자리, 앞뒤에 다른 숫자·점·쉼표가 붙지 않음 —
// ‘2026.12.30’·‘1.2.3’ 은 아니다)가 있고, 그 수의 달·날과 같은 날짜로 읽힌 기록이 있고 그날이 위 창 밖이며,
// 그 자리를 뺀 글에 다른 날짜 말(‘1월 5일’·‘12/5’·‘어제’ … — 해석기와 같은 hasDateHint)이 없거나 그 말만으로 읽은 날짜가 기록 날짜와 다르다(해석기가 점 꼴을 먼저 읽었다). 단위가 붙은 소수(‘1.5L’·‘1.2kg’·‘4.5천원’)는 해석기가 날짜로 읽지 않아 기록 날짜가 오늘이다 — 묻지 않는다. DB 를 부르지 않는다.
// 같은 판정의 짝: 달력에 없는 수(‘생수 2.0 1000’·‘콜라 0.5 2800’ — 달 1~12·날 1~31 밖)는 해석기가 ‘달력에 없는 날짜’ 로 막아 기록 길까지 오지 않는다 — 그 답 자리
// (skill-handler.js 의 invalid_date)에서 kakaoDotQuantityAskTextV229167 로 같은 되묻기 글을 쓴다(‘2.30’ 처럼 달·날 범위 안의 없는 날은 예전 답 그대로).
// 날짜 뒤에 찍은 마침표(‘12.5.’)도 그 꼴의 자리로 함께 가린다(예문에 마침표가 남지 않게 — 보이는 수는 ‘12.5’).
// V22.9.167 검토 R1-6: 수 바로 뒤에 단위 글자(영문·한글·%)가 붙은 점 수(‘1.5L’·‘0.5kg’·‘2.5개’·‘1.5리터’)는 날짜 후보가 아니다 — 해석기도 그 꼴을 날짜로 읽지 않는다
// (‘일’ 은 날짜 말이라 뺀다 — ‘1.5일’). 예전(K3)에는 ‘콜라 1.5L 2800, 1월 5일 식사 3000’ 의 ‘1.5’ 를 날짜 후보로 보아 두 건 모두 막았다(운영 V22.9.166 = 두 건 저장).
const KAKAO_GUARD_DOT_DATE_V229167 = /(?<![\d.,])(\d{1,2})\.(\d{1,2})(?!\d)(?!\.\d)(?!(?!일)[A-Za-z가-힣%])\.?/g;
const KAKAO_GUARD_DOT_DATE_WINDOW_DAYS_V229167 = 31;
// 수량 예문(그대로 보내면 한 건 — 단위가 붙은 소수는 날짜로 읽지 않는다).
const KAKAO_GUARD_DOT_QUANTITY_EXAMPLE_V229167 = "콜라 1.5L 2800";
const KAKAO_GUARD_DOT_EXAMPLE_MAX_V229167 = 40;
function kakaoGuardDayNumberV229167(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ""));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : NaN;
}
// 글의 점 꼴 수와, 그 자리를 빈칸으로 가린 글(다른 날짜 말을 볼 때 쓴다). 점이 없는 글은 정규식을 돌리지 않는다.
// V22.9.167 검토 R1-7: 같은 점 수(같은 달·날)가 되풀이되면 그 자리를 모두 가린다 — 되풀이는 날짜 근거가 아니다(예전에는 ‘콜라 1.5 (1.5) 2800’ 의 둘째 ‘1.5’ 를 다른 날짜
// 말로 보아 2026-01-05 로 저장했다 — 운영도 같음). repeated = 되풀이됨(날짜 예문을 만들지 않는다 — 가린 글이 괄호만 남은 글이 된다).
function kakaoGuardDotTokensV229167(text) {
  const t = kakaoGuardNormV229120(String(text || "").replace(/\r?\n/g, " "));
  if (!t.includes(".")) return [];
  const found = [...t.matchAll(KAKAO_GUARD_DOT_DATE_V229167)];
  // V22.9.167 검토 R2-13: 같은 달·날 묶음과 그 자리를 가린 글은 묶음마다 한 번만 만든다 — 예전(R1-7)에는 점 수마다 모든 점 수를 다시 견주고 글을 다시 이어 붙여, 같은 점 수를
  // 되풀이한 긴 글에서 점 수 수의 제곱만큼 늘었다. 돌려주는 값은 예전과 같다.
  const groups = new Map();
  for (const m of found) {
    const key = `${Number(m[1])}.${Number(m[2])}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const restOf = new Map();
  for (const [key, same] of groups) {
    let rest = "", from = 0;
    for (const other of same) { rest += t.slice(from, other.index) + " ".repeat(other[0].length); from = other.index + other[0].length; }
    restOf.set(key, rest + t.slice(from));
  }
  return found.map((m) => {
    const key = `${Number(m[1])}.${Number(m[2])}`;
    return { text: `${m[1]}.${m[2]}`, month: Number(m[1]), day: Number(m[2]), index: m.index, t, rest: restOf.get(key), repeated: groups.get(key).length > 1 };
  });
}
// V22.9.167 검토 R1-8: 그 해(연도 없는 M.D 는 해석기처럼 올해) 달력에 있는 달·날인가 — 달의 실제 말일로 본다(2.29 는 2026년에 없다).
function kakaoGuardDotCalendarOkV229167(token, year = nowKstDate().getFullYear()) {
  if (!(token.month >= 1 && token.month <= 12 && token.day >= 1)) return false;
  return token.day <= new Date(Date.UTC(year, token.month, 0)).getUTCDate();
}
// 답 글(세 줄): 무엇을 왜 저장하지 않았는지 · 날짜면·수량이면 어떻게 보낼지 · 예문(‘예: ’ 줄 — 날짜 예문을 만들었으면 수량 예문과 함께).
function kakaoGuardDotQuantityTextV229167(token, dated = "", example = "") {
  const dotDateExample = example ? `${example} / ${KAKAO_GUARD_DOT_QUANTITY_EXAMPLE_V229167}` : KAKAO_GUARD_DOT_QUANTITY_EXAMPLE_V229167;
  return [
    `‘${token.text}’ 부분이 날짜${dated ? `(${dated})` : ""}인지 수량인지 알 수 없어서 저장하지 않았어요.`,
    example ? "날짜면 앞에 달과 날을 적고, 수량이면 단위를 붙여 다시 보내 주세요."
      : `날짜면 앞에 ‘${kakaoGuardDotCalendarOkV229167(token) ? `${token.month}월 ${token.day}일` : "1월 5일"}’처럼 달과 날을 적고, 수량이면 단위를 붙여 다시 보내 주세요.`,
    `예: ${dotDateExample}`,
  ].join("\n");
}
// 달력에 없는 수만 쓴 점 꼴(달 1~12·날 1~31 밖 — ‘2.0’·‘0.5’·‘13.5’·‘1.32’)이 다른 날짜 말 없이 있으면 되묻기 글, 아니면 "".
// V22.9.167 검토 R1-8: 달의 실제 말일로 본다 — ‘2.29 커피 4500’(2026년)·‘커피 2.30 4500’·‘4.31 콜라 2800’ 도 되묻기 글이다(예전에는 ‘달력에 없는 날짜…’ 답 — 운영도 같음).
// 예산 말(‘2.30 식비 예산 30만원’)은 기록이 아니라 예전처럼 달력 답이다(V22.9.144).
function kakaoDotQuantityAskTextV229167(utterance = "") {
  if (hasKakaoBudgetWordV229167(utterance)) return "";
  const year = nowKstDate().getFullYear();
  const token = kakaoGuardDotTokensV229167(utterance).find((item) => !kakaoGuardDotCalendarOkV229167(item, year));
  if (!token || hasDateHint(token.rest)) return "";
  return kakaoGuardDotQuantityTextV229167(token);
}
// V22.9.181 R4: 날짜 말을 읽지 못한 글의 답. 꼴은 끝까지 읽었는데 그런 날이 없으면(‘2월 30일’·‘13월 5일’·‘지난달 31일’) 예전 글 그대로이고, 날짜를 끝까지 읽지 못한 글(‘지난달 25만원 학원비’·
// ‘작년 12-31 택시’·‘12월 3명 회식’)은 달력 이야기 대신 연·월·일을 적어 달라고 한다. 잘못 읽은 날짜는 말하지 않는다. 예문의 날짜는 다른 되묻기처럼 사흘 전이다.
// 달 말·연도·‘월’·‘말일’ 이 없는 꼴(‘피자 1/2판 12000원’)의 답은 예전 글 그대로다. V22.9.185: 달력에 있는 월/일에 조사가 붙어 읽지 못한 글(‘12/20에 산 옷 환불 30000’)은 달력에 없다고 하지 않는다.
const KAKAO_CUT_DATE_V229181 = /(?:(?:지지난|저저번|지난|저번|이번|다음)\s{0,2}달|이달|담달)의?\s{0,2}\d|(?:^|\s)20\d{2}\s{0,2}[.\-/년]\s{0,2}\d|(?:재작년|작년|지난\s{0,2}해|올해|금년|내년|다음\s{0,2}해)도?의?\s{0,2}\d{1,2}\s{0,2}[월./-]|\d{1,2}\s{0,2}월의?\s{0,2}\d|말일/;
const KAKAO_WHOLE_DATE_V229181 = /(?:^|\s)(?:(20\d{2})\s{0,2}[.\-/년]의?\s{0,2}|(재작년|작년|지난\s{0,2}해|올해|금년|내년|다음\s{0,2}해)도?의?\s{0,2})?(\d{1,2})\s{0,2}(?:월\s{0,2}|[./-])(\d{1,2})(?!\d)\s{0,2}일?(?=\s|$|[.,!?](?!\d))|(지지난|저저번|지난|저번|이번|다음)\s{0,2}달\s{0,2}(\d{1,2})\s{0,2}일|(?:^|\s)(\d{1,2})일(?=\s|$)|(?:^|\s)(20\d{2})(\d{2})(\d{2})(?=\s|$)/g;
const KAKAO_NO_SUCH_MONTH_V229181 = /(?:20\d{2}\s{0,2}년|(?:재작년|작년|지난\s{0,2}해|올해|금년|내년|다음\s{0,2}해)도?)\s{0,2}(?:0{1,2}|1[3-9]|[2-9]\d)\s{0,2}월/;
function kakaoDateOffCalendarV229181(text, today) {
  const [year, month] = String(today).split("-").map(Number);
  const real = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (KAKAO_NO_SUCH_MONTH_V229181.test(text)) return true;
  for (const m of String(text || "").matchAll(KAKAO_WHOLE_DATE_V229181)) {
    const back = { 지지난: -2, 저저번: -2, 지난: -1, 저번: -1, 이번: 0, 다음: 1 }[m[5]];
    const far = { 재작년: -2, 작년: -1, 지난해: -1, 내년: 1, 다음해: 1 }[String(m[2] || "").replace(/\s/g, "")] || 0;
    const ok = m[5] ? Number(m[6]) >= 1 && Number(m[6]) <= new Date(Date.UTC(year, month + back, 0)).getUTCDate()
      : m[7] ? Number(m[7]) >= 1 && Number(m[7]) <= 31
        : m[8] ? real(Number(m[8]), Number(m[9]), Number(m[10])) : real(Number(m[1] || year + far), Number(m[3]), Number(m[4]));
    if (!ok) return true;
  }
  return false;
}
function kakaoInvalidDateTextV229181(utterance = "", today = formatDate(nowKstDate())) {
  const text = foldInputWidth(utterance);
  const slash = /(?:^|\s)(\d{1,2}\/\d{1,2})(?:에는|에도|에|엔)(?=\s)/.exec(text);
  if (slash ? kakaoDateOffCalendarV229181(slash[1], today) : !KAKAO_CUT_DATE_V229181.test(text) || kakaoDateOffCalendarV229181(text, today)) return "달력에 없는 날짜여서 기록을 저장하지 않았어요. 날짜를 확인해 다시 보내 주세요. 연도 없는 M/D는 올해 날짜로 저장합니다.";
  const past = kakaoGuardShiftDateV229120(today, 3);
  return `날짜를 정확히 읽지 못해 저장하지 않았어요. 연도와 월, 일을 적어 주세요.\n예: ${past.year}년 ${past.month}월 ${past.day}일 커피 4500원`;
}
// 해석기가 날짜를 읽지 못해 저장하지 않을 글인가(라우터의 invalid_date 와 늦은 답이 같은 판정을 쓴다). 여러 줄 가운데 한 줄의 날짜만 못 읽은 글(‘어제 커피 4500원⏎지난달 25만원 학원비’)도 그렇다 —
// 글 전체로는 ‘어제’ 가 읽혀 예전에는 다른 길로 갔다. 달만 적은 예산 명령(‘내년 1월 식비 예산 22만원’·예산 처리기가 읽는 ‘이번 달 30만원 예산’)은 기록이 아니다.
function kakaoInvalidDateV229181(utterance = "", parsedList = [], alone = () => ({}), budget = false) {
  if (parsedList.length || (parsedList.blocked?.message !== "invalid_transaction_date" && alone().message !== "invalid_transaction_date")) return false;
  return !isKakaoBudgetYearMonthCommand(utterance) && !(budget && isKakaoBudgetMonthWordOnlyV229181(utterance));
}
// V22.9.181 R5: 이어 쓴 금액을 일부만 읽어(client/shared-input-parsers.js moneyTextCutV229181) 저장하지 않을 글의 답. 읽은 값을 말하거나 더한 값을 제안하지 않는다.
const KAKAO_CUT_AMOUNT_TEXT_V229181 = "금액을 끝까지 읽지 못해 저장하지 않았어요. 금액을 원 단위 숫자로 적고 전체 내용을 다시 보내 주세요.\n예: 적금 1,230,000원";
// 해석기가 그런 글로 막았는가. 라우터는 내용까지 적은 기록(named)만 먼저 답한다 — 금액만 보낸 답(‘2천만 3천원’), 칸 이름으로 시작하는 말(‘금액 2천만3천원’), 고치는 말(‘01번 이만 5000원으로
// 바꿔줘’)은 열린 수정 창·예산 금액 단계·수정 명령이 먼저 받아 제 말로 다시 묻고, 받을 곳이 없으면 저장 직전에 이 글로 답한다. 늦은 답도 같은 판정이다.
function kakaoCutAmountV229181(utterance = "", parsedList = [], { named = false } = {}) {
  if (parsedList.length || parsedList.blocked?.message !== "amount_incomplete") return false;
  return !named || (!isExactKakaoEditFieldStart(utterance) && !looksLikeKakaoChangeRequest(utterance) && /[가-힣A-Za-z]{2}/.test(foldInputWidth(utterance).replace(/[\d,.일이삼사오육칠팔구십백천만억원]{1,40}/g, " ")));
}
// 그 글의 답(안전망 답과 같은 꼴). 띄어 쓴 한글 금액(‘택시 만 오천 현금영수증’)은 앞 판의 되묻기(#14 — 나뉘어 읽힌 두 금액과 고친 예문) 그대로다.
function kakaoCutAmountGuardV229181(utterance = "") {
  const lines = foldInputWidth(utterance).split(/[\r\n]+/).map((line) => normalizeText(line)).filter(Boolean);
  for (const line of lines) {
    if (!KAKAO_GUARD_HAN_PAIR_V229159.test(line)) continue;
    const { pairs } = kakaoGuardHanPairSpansV229159(line), found = pairs.find(([a, b]) => kakaoGuardHanPairSplitV229181(line, a, b));
    if (found) return kakaoGuardKoreanSplitReplyV229159({ line, a: found[0], b: found[1], sum: Number(found[0].amount) + Number(found[1].amount), multi: lines.length > 1 }, Array(pairs.length + 1));
  }
  return { kind: "amount_cut", text: KAKAO_CUT_AMOUNT_TEXT_V229181 };
}
// V22.9.182: ‘만’·‘억’ 뒤를 쉼표로 적은 금액(‘보험 12만3,400원’·‘마트 3만 2,000원’)이 든 글인가. 해석기는 예전부터 이 꼴을 금액으로 읽지 않는다(읽기를 넓히지 않는다). 그런데 답이 ‘내용과 금액을
// 한 문장으로 보내면 바로 기록돼요’ 라 왜 저장되지 않았는지 알 수 없어, 그 답 자리(reply-texts.js kakaoNoMatchGuide)와 처음 온 사람의 첫 안내 자리에서만 위의 글로 답한다. 다른 명령(정산·요약·
// 수정 창·예산 단계)이 먼저 받는 말은 그대로다.
function kakaoManCommaAmountV229182(utterance = "") {
  return /\d\s?[만억]\s?\d{1,3}(?:,\d{3})+/.test(foldInputWidth(utterance));
}
// 점 꼴 자리를 가린 글만으로 읽은 기록 날짜(한 건일 때만, 아니면 "").
function kakaoGuardDotRestDateV229167(rest) {
  const got = parseMultipleTransactions(rest.split(/\s/).filter(Boolean).join(" "), {});
  return got.length === 1 ? String(got[0].transaction_date || "") : "";
}
function kakaoGuardDotDateV229167(text, rows, today) {
  const tokens = kakaoGuardDotTokensV229167(text);
  if (!tokens.length) return null;
  const base = kakaoGuardDayNumberV229167(today);
  if (!Number.isFinite(base)) return null;
  // V22.9.167 검토 R2-13: 기록의 점 수는 기록마다 한 번만 읽고, 같은 달·날의 점 수는 한 번만 본다(같은 달·날이면 판정이 같다 — 예전에는 점 수마다 모든 기록의 점 수를 다시 읽어
  // 같은 점 수를 되풀이한 긴 글에서 점 수 수의 제곱만큼 늘었다). 답은 예전처럼 그 묶음의 첫 점 수로 쓴다.
  const rowTokens = new Map();
  const tokensOf = (item) => {
    const raw = String(item?.raw_text || "");
    if (!rowTokens.has(raw)) rowTokens.set(raw, kakaoGuardDotTokensV229167(raw));
    return rowTokens.get(raw);
  };
  const seen = new Set();
  for (const token of tokens) {
    if (token.month < 1 || token.month > 12 || token.day < 1 || token.day > 31) continue;
    const key = `${token.month}.${token.day}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const tail = `-${String(token.month).padStart(2, "0")}-${String(token.day).padStart(2, "0")}`;
    // V22.9.167 검토 R1-6: 점 수는 그 수가 든 조각(기록의 raw_text)의 날짜와만 견준다 — 다른 조각의 날짜 말(‘…, 1월 5일 식사 3000’)은 그 조각의 날짜다. 든 조각을 못 찾으면
    // 예전처럼 모든 기록과 견준다.
    const holders = rows.filter((item) => tokensOf(item).some((other) => other.month === token.month && other.day === token.day));
    const outside = (holders.length ? holders : rows).filter((item) => {
      const date = String(item?.transaction_date || "");
      if (!date.endsWith(tail)) return false;
      const diff = kakaoGuardDayNumberV229167(date) - base;
      return diff > 0 || diff < -KAKAO_GUARD_DOT_DATE_WINDOW_DAYS_V229167;
    });
    // V22.9.167 검토 R2-12: 점 수가 든 조각이 여럿이면 조각마다 본다 — 날짜 근거(다른 날짜 말)는 그 조각 안에서만이다. 예전(R1-6)에는 첫 조각만 보아 ‘콜라 1.5 2800 1월 5일, 생수 1.5 3000’
    // 의 생수(제 날짜 말 없음)까지 1월 5일로 저장했다(운영 V22.9.166 도 같음).
    for (const row of outside) {
      // 다른 날짜 말(‘1월 5일’·‘12/5’·‘어제’ …)이 있는 글은 그 말만으로 읽은 날짜가 기록 날짜와 같을 때 묻지 않는다(‘1월 5일 콜라 1.5 2800’ — 적은 날짜 그대로). 다르면
      // 해석기가 점 꼴을 먼저 날짜로 읽어 적은 날짜를 버린 글이라(‘콜라 1.5 2800 12/5’ → 1월 5일) 묻는다 — 받은 글로 날짜 예문을 만들지 않는다.
      // V22.9.167 검토 R1-6: 다른 날짜 말도 그 조각 안에서만 본다.
      const pieceRest = holders.includes(row) ? tokensOf(row).find((other) => other.month === token.month && other.day === token.day).rest : token.rest;
      const otherDated = hasDateHint(pieceRest);
      if (otherDated && kakaoGuardDotRestDateV229167(pieceRest) === row.transaction_date) continue;
      const year = Number(String(row.transaction_date).slice(0, 4));
      const label = `${year !== Number(String(today).slice(0, 4)) ? `${year}년 ` : ""}${token.month}월 ${token.day}일`;
      // 날짜 예문: 기록이 한 건일 때만, 받은 글에서 그 점 꼴을 빼고 앞에 ‘M월 D일’ 을 붙인 글. 해석기가 같은 날짜·금액·구분의 한 건으로 읽고 안전망에 걸리지 않을 때만 쓴다
      // (그 날짜로 읽히지 않으면 ‘YYYY년 M월 D일’ 로 한 번 더 본다). 못 만들면 달·날을 적으라는 말만 쓴다.
      let example = "";
      const body = token.rest.split(/\s/).filter(Boolean).join(" ");
      if (rows.length === 1 && body && !otherDated && !token.repeated) {
        for (const head of [`${token.month}월 ${token.day}일`, `${year}년 ${token.month}월 ${token.day}일`]) {
          const candidate = `${head} ${body}`;
          if (candidate.length > KAKAO_GUARD_DOT_EXAMPLE_MAX_V229167) break;
          const got = parseMultipleTransactions(candidate, {});
          if (got.length === 1 && got[0].type === row.type && Number(got[0].amount) === Number(row.amount) && got[0].transaction_date === row.transaction_date
            && !kakaoRecordGuardV229120(candidate, got, today)) { example = candidate; break; }
        }
      }
      const lines = () => kakaoGuardDotQuantityTextV229167(token, label, example);
      // 받은 글로 만든 예문에 저장했다는 말이 들어 있으면(반복 방지가 저장한 답으로 읽는다 — V22.9.166 K1-⑤ 와 같은 까닭) 달·날을 적으라는 말만 쓴다.
      if (example && AB_KAKAO_PERSISTED_RESPONSE.test(lines())) example = "";
      return { kind: "dot_date", text: lines(), quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
    }
  }
  return null;
}

// V22.9.167 K7(F — 12-09 후보 재현, 사용자 결정 3 — 목록의 꼴만): 금액 자리가 하나뿐인 글의 맨 앞 수가 이름의 일부일 수 있는 꼴 — ‘이천 쌀’(쌀 2,000원으로 저장)·‘사천 짜장’·
// ‘2080 치약’·‘1865 와인’·‘1664 블랑’·‘4711 향수’ — 은 그 수가 금액이 됐다. 이 목록의 꼴만 저장하지 않고 묻는다(그 밖의 앞 수 — ‘5000 커피’·‘삼천원 김밥’·‘2천 쌀’·
// ‘오천 커피’·‘만 택시’·‘삼천 김밥’·‘472 버스’ — 는 예전처럼 저장). 묻는 조건: 기록이 한 건이고 글이 한 줄이며 금액 자리가 하나뿐이고(해석기와 같은 findAmountTokenSpans),
// 글이 ‘이천’·‘사천’ + 띄어 쓴 낱말(바로 뒤 ‘원’ 은 아니다), ‘2080’ + 띄어 쓴 ‘치약’, ‘1865’·‘1664’·‘4711’ + 띄어 쓴 낱말로 시작하고(뒤 낱말은 넷까지), 그 수가 기록 금액이다.
// 붙여 쓴 ‘이천쌀 30000’·‘2080치약 4500’ 은 금액이 따로 있어 예전처럼 한 건이다. 금액 둘인 ‘이천 쌀 30000’ 은 V22.9.166 맨 금액 되묻기가 받는다.
// V22.9.167 검토 R1-11: 목록의 머리 수는 글의 금액이 그 수 하나뿐이면 꼬리 길이·괄호·줄바꿈과 상관없이 묻는다 — 예전(K7)에는 한 줄·뒤 낱말 넷까지·빈칸 하나만 보아
// ‘1664 프랑스 맥주 선물 세트 구매’·‘1664(블랑)’·‘사천(짜장)’·두 줄 ‘2080⏎치약’ 이 1,664원·4,000원·2,080원으로 저장됐다(운영도 같음). 수 뒤에는 빈칸·여는 괄호·줄바꿈이
// 하나 이상 있어야 한다(붙여 쓴 ‘이천쌀’·‘2080치약’ 은 해석기가 금액으로 읽지 않는다). 목록 밖의 머리 수(‘5000 커피’·‘472 버스’)는 그대로다.
// V22.9.167 검토 R2-12: 여는 괄호는 ‘(’·‘[’ 밖의 꼴(【·〔·「·『·<)도 받고, 2080 과 ‘치약’ 사이의 괄호 낱말 하나(‘2080 (미백) 치약’)도 건넌다 — 예전(R1-11)에는 ‘1664 【블랑】’·
// ‘2080 (미백) 치약’ 이 1,664원·2,080원으로 저장됐다(운영도 같음).
const KAKAO_GUARD_LEAD_NAME_V229167 = /^(?:(이천|사천)(?![\s(\[【〔「『<]*원)(?=[\s(\[【〔「『<]+[가-힣A-Za-z])|(2080)(?=[\s(\[【〔「『<]+(?:[^\s)\]】〕」』>]{1,10}[)\]】〕」』>][\s(\[【〔「『<]*)?치약)|(1865|1664|4711)(?=[\s(\[【〔「『<]+[가-힣A-Za-z]))/;
const KAKAO_GUARD_LEAD_NAME_KOREAN_EXAMPLE_V229167 = "이천쌀 30000";
function kakaoGuardLeadNameV229167(text, rows, today) {
  if (rows.length !== 1) return null;
  const t = kakaoGuardNormV229120(String(text || "").replace(/\r?\n/g, " "));
  const m = KAKAO_GUARD_LEAD_NAME_V229167.exec(t);
  if (!m) return null;
  const spans = findAmountTokenSpans(t);
  const row = rows[0];
  const number = m[1] || m[2] || m[3];
  const word = normalizeText(t.slice(number.length)).trim();
  if (!word || spans.length !== 1 || spans[0].start !== 0 || spans[0].raw !== number || Number(spans[0].amount) !== Number(row.amount)) return null;
  const amount = Number(row.amount);
  // 금액이 맞을 때의 예문: 낱말 뒤에 금액을 숫자로 쓴 글(‘쌀 2000원’). 해석기가 같은 금액·구분의 한 건으로 읽고 안전망에 걸리지 않을 때만 쓴다.
  let amountExample = `${word} ${amount}원`;
  const got = amountExample.length <= KAKAO_GUARD_DOT_EXAMPLE_MAX_V229167 ? parseMultipleTransactions(amountExample, {}) : [];
  if (!(got.length === 1 && got[0].type === row.type && Number(got[0].amount) === amount && !kakaoRecordGuardV229120(amountExample, got, today))) amountExample = "";
  const nameExample = m[1] ? KAKAO_GUARD_LEAD_NAME_KOREAN_EXAMPLE_V229167 : KAKAO_GUARD_BARE_AMOUNT_EXAMPLE_V229166;
  const lines = () => {
    const leadNameExample = amountExample ? `${nameExample} / ${amountExample}` : nameExample;
    return [
      `‘${number}’ 부분이 금액 ${kakaoGuardCommasV229159(amount)}원으로 읽혀서 저장하지 않았어요.`,
      `이름의 일부면 붙여 쓰고 금액을 함께 보내 주세요. ${kakaoGuardCommasV229159(amount)}원이 맞으면 금액을 낱말 뒤에 적어 주세요.`,
      `예: ${leadNameExample}`,
    ].join("\n");
  };
  if (amountExample && AB_KAKAO_PERSISTED_RESPONSE.test(lines())) amountExample = "";
  return { kind: "lead_name_number", text: lines(), quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
}

// V22.9.167 K10(J — 12-09 후보 재현): 결제수단 말만 붙은 금액 조각(‘카드 5000’)과 제 낱말이 있는 조각(‘커피 4500’)이 사람이 나누지 않은 한 줄에 함께 있으면
// (‘카드 5000 커피 4500’·‘3000 커피 4500 카드’·‘커피 4500 5000 카드’) 결제수단 조각이 따로 한 건(기타지출)이 됐다 — 결제수단이 그 기록에 붙는 말인지 따로 쓴 돈인지
// 모른다. V22.9.166 맨 금액 되묻기와 같은 길(kakaoGuardBareAmountV229166 — 한 줄·사람이 쓴 구분 부호·이음말이 없는 묶음·조각과 기록의 짝 맞추기)에서 맨 금액 대신
// 결제수단 조각을 찾는다(paidMode). 그대로 두는 것: 결제수단 조각끼리인 글(‘카드 5000 현금 3000’ — 나눠 낸 돈, 기록이 모두 기본 분류라 그 판정의 첫 관문에서 빠진다),
// 사람이 나눈 글(‘카드 5000, 커피 4500’·여러 줄), 결제수단이 낱말 조각에 붙은 글(‘커피 4500 카드, 빵 3000 현금’), 날짜 말이 붙은 금액 조각(‘어제 5000 오늘 3000’),
// 합이 맞는 합계 끝말이 함께 적힌 글, 결제수단 조각에 결제수단 말·금액 밖의 말이 있는 글(‘3000원은 현금으로 냄’ — kakaoGuardPaidOnlyPieceV229167), 낸 말(결제·승인·계산·
// 지불·냄·냈 …)이 있는 글(‘신한카드 5000 결제 점심 3000원’ — 그 조각이 낸 일을 적은 말과 한 거래다. V22.9.153 검사가 그대로 저장으로 정한 꼴).
const KAKAO_GUARD_PAID_PIECE_EXAMPLE_V229167 = "커피 4500 카드";
// V22.9.167 검토 R1-12: 낸 말(결제·승인·계산·지불) 바로 뒤에 이름 글자가 붙으면(‘계산기’·‘결제창’·‘계산서’·‘승인번호’) 낸 말이 아니다 — 끝·빈칸·문장부호·서술어와
// 조사 글자(했·함·해·완료·금액 …)가 이어질 때만 낸 말이다. 예전(K10)에는 ‘카드 7000 김밥 3500 계산기 20000’ 을 낸 말이 있는 글로 보아 세 건으로 저장했다(운영도 같음).
// V22.9.167 검토 R2-8: 맺음 글자 ‘끝’(‘결제끝’)도 낸 말이다 — 예전(R1-12)에는 ‘신한카드 5000 결제끝 점심 3000원’ 을 결제수단 조각으로 되물었다(운영·첫 검토 = 두 건 저장).
// V22.9.167 검토 R2-9: 조사 글자(로·은·는·이·가·을·를·도·만)는 그 뒤가 끝·빈칸·문장부호·서술어일 때만 낸 말이다 — ‘승인도장’·‘결제이력’ 의 ‘도·이’ 는 이름 글자다(예전에는
// ‘카드 7000 김밥 3500 승인도장 20000’ 이 세 건 30,500원으로 저장됐다 — 운영도 같음).
const KAKAO_GUARD_PAID_VERB_V229167 = /(?:^|\s)(?:결제|승인|계산|지불)(?=$|[\s.,!?~]|[했함해한하할됨됐되된돼요액완끝]|금액|[로은는이가을를도만](?=$|[\s.,!?~]|[했함해한하할됨됐되된돼완끝]))|(?:^|\s)냈|(?:^|\s)냄(?=\s|$)/;
// 조각의 글이 결제수단 말(뒤에 ‘로·으로’ 만 붙어도)과 금액 자리 하나뿐이면 그 결제수단 말을, 아니면 빈 글을 돌려준다(‘카드 5000’·‘4500원 카드’·‘카드로 5000’·원화 기호를
// 쓴 ‘카드 ₩5000’ — 다듬은 글 ‘카드 원5000’). 띄어 쓴 결제수단 말(‘신한 카드 5000’ — 해석기는 ‘신한카드’ 로 읽는다)은 빈칸을 빼고 견준다. 결제수단 말이 둘인 조각
// (‘카드 5000 현금’)·조사·낸 말이 붙은 조각은 아니다(바탕처럼 저장). n = 다듬은 조각, span = 그 금액 자리(findAmountTokenSpans), method = 해석기가 읽은 결제수단.
function kakaoGuardPaidOnlyPieceV229167(n, span, method) {
  const won = KAKAO_GUARD_BARE_AMOUNT_WON_LEAD_V229166;
  const before = n.slice(Math.max(0, span.start - won.length), span.start) === won ? n.slice(0, span.start - won.length) : n.slice(0, span.start);
  const word = `${before}${n.slice(span.end)}`.replace(/\s/g, ""); // 빈칸은 한 글자씩 뺀다(이 구간은 빈칸 되풀이에 상한 없는 꼴을 쓰지 않는다)
  return !!method && (word === method || word === `${method}로` || word === `${method}으로`) ? word : "";
}
function kakaoGuardPaidPieceV229167(text, rows, today) {
  if (KAKAO_GUARD_PAID_VERB_V229167.test(normalizeText(String(text || "")))) return null;
  const hit = kakaoGuardBareAmountV229166(text, rows, true);
  if (!hit || !hit.paid || kakaoGuardTotalTailV229166(hit.tails, rows)) return null;
  // 보이는 조각 글은 받은 글자로 쓴다 — 다듬은 글의 ‘원5000’ 이 받은 글의 ‘₩5000’ 이면 그 글자로(빈칸을 빼고 받은 글에 있을 때만).
  const n = normalizeText(hit.paid.piece);
  const normalPiece = n.trim();
  const wonTyped = normalPiece.replace(/(^|\s)원(?=\d)/g, "$1₩");
  const paidText = wonTyped !== normalPiece && foldInputWidth(String(text || "")).replace(/\s/g, "").includes(wonTyped.replace(/\s/g, "")) ? wonTyped : normalPiece;
  const spans = findAmountTokenSpans(hit.paid.piece);
  const payWord = spans.length === 1 ? kakaoGuardPaidOnlyPieceV229167(n, spans[0], String(hit.paid.row.payment_method || "").trim()) : "";
  // 예문: 낱말 조각 뒤에 결제수단 말을 붙인 글(‘커피 4500 카드’). 해석기가 그 낱말 조각과 같은 금액·구분·날짜·결제수단의 한 건으로 읽고 안전망에 걸리지 않을 때만 쓴다.
  let example = "";
  const worded = hit.paid.worded;
  // 결제수단 말은 빈칸 없는 한 낱말이다(kakaoGuardPaidOnlyPieceV229167 — 원화 기호는 떼고, 띄어 쓴 ‘신한 카드’ 는 ‘신한카드’).
  // V22.9.167 검토 R1-12: 낱말 조각에 결제수단이 이미 있으면(‘카드 7000 김밥 3500 현금’ 의 ‘김밥 3500 현금’) 결제수단 말을 덧붙이지 않는다 — 덧붙인 예문(‘김밥 3500 현금 카드’)을
  // 그대로 보내면 현금이 카드로 저장됐다. 그때 예문은 그 낱말 조각 그대로(따로 쓴 돈이면 한 건씩 — 같은 금액·구분·날짜·결제수단의 한 건으로 읽힐 때만)다.
  const wordedMethod = worded ? String(worded.row.payment_method || "").trim() : "";
  if (worded && (payWord || wordedMethod)) {
    const candidate = wordedMethod ? normalizeText(worded.piece).trim() : `${normalizeText(worded.piece).trim()} ${payWord}`;
    const method = wordedMethod || String(hit.paid.row.payment_method || "");
    const got = candidate.length <= KAKAO_GUARD_DOT_EXAMPLE_MAX_V229167 ? parseMultipleTransactions(candidate, {}) : [];
    if (got.length === 1 && got[0].type === worded.row.type && Number(got[0].amount) === Number(worded.row.amount) && got[0].transaction_date === worded.row.transaction_date
      && String(got[0].payment_method || "") === method && !kakaoRecordGuardV229120(candidate, got, today)) example = candidate;
  }
  const lines = () => {
    // V22.9.167 검토 R1-12: 낱말 조각에 결제수단이 있는데 그 조각 그대로의 예문을 못 만들면 예문 줄을 쓰지 않는다(결제수단을 붙인 본보기 예문도 쓰지 않는다).
    const paidPieceExample = example || (wordedMethod ? "" : KAKAO_GUARD_PAID_PIECE_EXAMPLE_V229167);
    return [
      `‘${paidText}’ 부분이 따로 쓴 돈 ${kakaoGuardCommasV229159(Number(hit.paid.row.amount))}원으로 읽혀서 저장하지 않았어요.`,
      "결제수단이면 기록 뒤에 붙이고, 따로 쓴 돈이면 쓴 곳을 적어 한 건씩 보내 주세요.",
      ...(paidPieceExample ? [`예: ${paidPieceExample}`] : []),
    ].join("\n");
  };
  if (example && AB_KAKAO_PERSISTED_RESPONSE.test(lines())) example = "";
  return { kind: "paid_piece", text: lines(), quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
}

// V22.9.167: 위 세 판정은 그 앞 판정이 모두 받지 않은 말에만 쓴다(kakaoRecordGuardV229120 의 맨 끝 — 예전 되묻기 답은 그대로).
function kakaoGuardNewV229167(text, rows, today) {
  return kakaoGuardDotDateV229167(text, rows, today) || kakaoGuardLeadNameV229167(text, rows, today) || kakaoGuardPaidPieceV229167(text, rows, today);
}

// V22.9.168 T3(12-12 AGY 점검): 결제가 되지 않았다는 말·기록하지 말라는 말·예시라는 말·사려는 말이 붙은 기록이 저장됐다(‘커피 4500원 결제 실패’·‘커피 4500원 승인 거절’·
// ‘커피 4500원 미결제’·‘커피 4500 아직 결제 전이야’·‘커피 4500원 기록하지 마’·‘커피 4500 저장하지마’·‘이건 예시야 커피 4500’·‘커피 4500원 사려는데’ = 지출 4,500원,
// ‘내일 커피 4500원 쓸 예정’ = 내일 지출 4,500원). 저장하지 않고 계획·전해 들은 말과 같은 꼴의 안내로 답한다. 이 판정은 그 앞 판정이 모두 받지 않은 말에만 쓴다
// (kakaoRecordGuardV229120 의 맨 끝 — 예전 되묻기 답은 그대로다: ‘월급 250만원 들어옴 넷플릭스 17000원 결제 실패’ = 구분 충돌 되묻기).
//  unpaid — 조각(계획 판정과 같은 KAKAO_GUARD_PIECE_SPLIT_V229120 — 끝의 ㅋㅎㅠ·부호·물음표는 뗀다)의 끝이 결제 실패·승인 거절(거부·실패)·미결제·미승인·결제 전 꼴이다.
//    글에 다시 낸 말(현금으로·다른 카드로·재결제·다시 결제·송금 … — 알림 문자 안전망의 KAKAO_NOTICE_REPAID_V229122)이 있으면 예전 판정 그대로다(‘결제 실패 후 재결제 배민
//    23000원’ — 다시 낸 돈). 조각 가운데 온 실패 말(‘카드 승인 거절돼서 현금으로 점심 9000원’·‘결제 실패해서 현금 냄 택시 15000원’)은 보지 않는다.
//  no_record — 기록·저장·입력하지 마(마요·마세요·마라·말아 …)·적지 마, 따로 선 ‘(이건) 예시야·예시임·예제야 …’ 가 글 어디든 있다.
//  plan — 끝난 기록 서술어가 없는 오늘·지난 날 기록의 조각 끝이 ‘…려는데’·‘…려고 해(하는데·함)’ 꼴(계획 끝 꼴의 ‘…려고’ 와 같은 뜻)이거나, 앞날 기록이 든 글의 조각 끝이
//    ‘쓸·살 예정(계획·생각)’ 이다. 앞날 기록을 미리 적어 두는 말(‘내일 관리비 187000원’·‘11월 25일 월급 320만원 들어올 예정입니다’·‘… 굿즈 40000 예정 ㅎㅎ’)은 그대로다.
//    조각은 계획 끝 꼴처럼 금액이 든 조각과 그보다 앞 조각만 본다(기록 뒤 덧말은 아니다).
// 빈칸 되풀이에는 모두 상한을 둔다(알림 문자 안전망 구간 — validate-prelaunch-sweep-v229122). 조각 끝은 마지막 32자만 본다(판정 시간).
// V22.9.168 검토 R1-8·R1-9·R1-10(Codex 처음 검토): 위 셋을 거래 조각마다 본다 — 끝은 해석기와 같은 조각 구분(쉼표 …)과 괄호로 나눈 거래 조각의 끝, 다시 낸 말은 같은 문장 조각에서
//    실패 말 뒤(또는 같은 거래의 덧말에 든 분명한 말)만, 끝난 기록 서술어는 그 거래에서만 본다. 앞날 기록이 든 글의 ‘…려는데·…려고 해’ 도 계획이다(아래 kakaoGuardNewV229168).
// V22.9.168 검토 R1-9: ‘미결제·미승인’ 은 앞이 한글이 아닐 때만이다(‘커피 4500원 이미결제’ 의 ‘미결제’ 가 아니다 — 앞 판은 막았다, 바탕은 4,500원 한 건).
const KAKAO_GUARD_UNPAID_END_V229168 = /(?:결제\s?(?:가\s?|에\s?)?실패|승인\s?(?:이\s?)?(?:거절|거부|실패)|(?<![가-힣])미결제|(?<![가-힣])미승인|결제\s?전)(?:\s?(?:당함|당했어|당했음|상태(?:야|임|예요|에요)?)|함|했어|했음|했다|했네|했어요|했습니다|됨|됐어|됐음|됐다|됐네|됐어요|됐습니다|이야|이에요|임|입니다|이다|요)?$/;
const KAKAO_GUARD_NO_RECORD_V229168 = /(?:기록|저장|입력)(?:은|는|도)?\s?하지\s?(?:마(?:요|세요|라)?|말아(?:요|줘|주세요)?)(?![가-힣])|(?:^|\s)적지\s?(?:마(?:요|세요|라)?|말아(?:요|줘|주세요)?)(?![가-힣])|(?:^|\s)(?:(?:이건|이거|요건|이것은|그냥)\s)?예(?:시|제)(?:야|임|예요|에요|입니다|이에요|일\s?뿐)(?![가-힣])/;
// V22.9.168 검토 R1-9: 괄호·꺾쇠는 빈칸으로 보고 위 꼴을 본다(‘(예시야) 커피 4500원’ — 앞 판은 저장). 괄호 안이 ‘예시·예제’ 뿐인 표시(‘[예시] 커피 4500원’·‘커피 4500원 (예시)’)도 같다.
const KAKAO_GUARD_BRACKETS_V229168 = /[()[\]{}<>【】「」『』〈〉《》]/g;
const KAKAO_GUARD_EXAMPLE_TAG_V229168 = /[([{<【「『〈《]\s?예(?:시|제)(?:야|임|예요|에요|입니다|이에요)?\s?[)\]}>】」』〉》]/;
const KAKAO_GUARD_PLAN_INTENT_END_V229168 = /[가-힣]려(?:는데|는데요|고\s?(?:해|해요|함|하는데|하는데요|합니다))$/;
const KAKAO_GUARD_PLAN_SPEND_END_V229168 = /(?:쓸|살)\s?(?:예정|계획|생각)(?:이에요|예요|입니다|이야|이다|임|요)?$/;
// V22.9.168 검토 R2-9(b): 금액 없는 줄이 돈을 쓰는 동사 하나 + 사려는 말뿐인 꼴(‘사려고 해’·‘사려는데’·‘결제하려고 해’ — ‘먹으려고 해’ 처럼 돈을 쓰는 말이 아닌 동사는 아니다)과
// 앞날 기록이 든 글의 동사 하나 + 사려는 말(‘먹으려고 해’ 도 — 한 줄 글 ‘내일 점심 9000원 먹으려고 해’ 가 계획 안내인 것과 같다)·‘쓸 예정’·‘살 예정’ 뿐인 꼴.
const KAKAO_GUARD_PLAN_VERB_ONLY_V229168 = /^(?:사|쓰|내|결제하|계산하|주문하|구매하|구입하|지르|보내|송금하|이체하)려(?:는데|는데요|고 ?(?:해|해요|함|하는데|하는데요|합니다))$/;
const KAKAO_GUARD_PLAN_ANY_VERB_ONLY_V229168 = /^[가-힣]{1,6}려(?:는데|는데요|고 ?(?:해|해요|함|하는데|하는데요|합니다))$/;
const KAKAO_GUARD_PLAN_SPEND_ONLY_V229168 = /^(?:쓸|살) ?(?:예정|계획|생각)(?:이에요|예요|입니다|이야|이다|임|요)?$/;
const KAKAO_GUARD_TAIL_SPAN_V229168 = 32;
const KAKAO_GUARD_NOT_RECORD_LINES_V229168 = "이미 쓰거나 받은 돈이면 ‘커피 4500원’처럼 보내 주세요.\n미리 적어 둘 거면 ‘내일 관리비 187000원’처럼 날짜를 붙여 주세요.";
// V22.9.168 검토 R1-8·R1-9·R1-10: 글을 문장 조각과 거래 조각으로 나눠 본다(앞 판은 문장 조각 끝만 보고, 다시 낸 말·끝난 기록 서술어는 글 전체에서 한 번 봤다).
//  문장 조각 = 앞 판 그대로의 자리(KAKAO_GUARD_PIECE_SPLIT_V229120 — 문장 끝 ? ! . … 뒤·줄바꿈·ㅋㅋ/ㅠㅠ 뒤 빈칸).
//  거래 조각 = 문장 조각을 해석기와 같은 조각 구분(쉼표 — 두 숫자 사이는 자릿수라 아니다 · 세미콜론 · 빈칸 붙은 빗금 · 가운뎃점 · 낱말 ‘그리고·또·추가로·다음으로’ · 두 글자 뒤
//    ‘랑·하고’ — nlu/transaction-parser.js KAKAO_CLAUSE_SEPARATOR_V229165)과 괄호·꺾쇠로 다시 나눈 것(괄호 안 상태 낱말 ‘[승인거절]’ 의 끝도 따로 본다).
//  거래 = 금액이 든 거래 조각 + 그 뒤의 금액 없는 거래 조각(덧말 — 다음 줄이어도). 첫 금액 조각보다 앞의 금액 없는 조각은 첫 거래에 든다.
// 자르는 자리는 한 번 훑어 찾는다(정규식은 빈칸을 한 칸만 본다 — 글은 미리 빈칸 줄을 한 칸으로 줄인다).
// V22.9.168 검토 R2-9(a)(Codex 재검토): 줄 끝(뒤가 줄바꿈)과 글 끝의 ‘랑·하고’ 도 같은 구분이다 — 예전에는 뒤 빈칸만 받아 ‘커피 4500원 결제 실패하고⏎빵 5000원’ 의 첫 조각 끝이
// ‘실패하고’ 라 결제가 안 된 꼴로 보지 않았다(두 건 9,500원 — 운영도 같음, 한 줄 ‘… 실패하고 빵 5000원’ 은 안내). 이제 한 줄 글처럼 안내다.
const KAKAO_GUARD_CUT_V229168 = /(?<coarse>\n|(?<=[ㅋㅎㅠㅜ]{2}) )|(?<!\d),|,(?!\d)|;|(?<= )\/|\/(?= )|·|[()[\]{}<>【】「」『』〈〉《》]|(?<=^|[ \n])(?:그리고|또|추가로|다음으로) |(?<=[가-힣]{2})(?:랑|하고)(?: |(?=\n)|$)|(?<sentence>(?<=[?!.。…]))/g;
// 다시 낸 말: 같은 문장 조각 안에서 실패 말 뒤에 오면 알림 문자 안전망의 다시 낸 말(KAKAO_NOTICE_REPAID_V229122 — 현금으로·다른 카드로 …) 모두를, 같은 거래의 뒤 덧말(다음 줄의
// 금액 없는 조각)까지는 다시 낸 것이 분명한 말(재결제·다시 결제·현금으로 냄·카드로 결제 …)만 본다. 실패 말보다 앞의 결제수단 낱말(‘체크카드로 결제 실패’)과 다른 거래의 말
// (‘커피 4500원 결제 실패⏎택시 8000원 현금으로 냄’ 의 택시 줄)은 다시 낸 말이 아니다(앞 판은 글 어디든 있으면 저장했다).
const KAKAO_GUARD_REPAID_ALL_V229168 = new RegExp(KAKAO_NOTICE_REPAID_V229122.source, "g");
// V22.9.168 검토 R2-8 보강(통합): 결제수단으로 ‘보냄·보냈’ 도 다시 낸 말이다 — 예전(cdb88ef0·K2)에는 ‘커피 4500원 결제 실패. 토스로 보냈어’·‘… 계좌로 보냈어’ 가 결제가 안 된 돈
// 안내였다(운영은 한 건 — 맞음). 다시 낸 말을 더하는 쪽이라 저장 쪽으로만 바뀐다(바로 뒤 부정·앞날 말은 아래 R2-7 거르기 그대로 — ‘토스로 보낼게’ 는 맞지 않는다).
const KAKAO_GUARD_REPAID_STRONG_V229168 = /현금(?:으로)?\s?(?:결제|계산|냄|냈|드림|드렸|승차|지불)|(?:카드|페이|토스|계좌|계좌이체)(?:으로|로)\s?(?:결제|계산|냄|냈|긁|지불|보냄|보냈)|송금|성공|재결제|다시\s?(?:결제|이체|보냄|보냈|긁|냄|냈|계산|지불)|겨우\s?결제/g;
// V22.9.168 검토 R2-7(Codex 재검토): 다시 낸 말 바로 뒤(토씨·빈칸 하나 건너 — ‘다른 카드로’·‘현금으로’ 처럼 낸 말이 뒤에 오는 말은 그 낸 말(결제·계산·지불·이체·송금) 하나도 건너)가
// 부정(안·못 + 했·함·됨 …)·실패 말(실패·거절·거부·불가·취소·전)·앞날·의도(할·할게·할께·할 예정·하려·하자·예정·계획·해야·하면·해 볼, 낼·낼게·내려·내야·냈어야·냈으면)이면 다시 낸 말이 아니다. 예전에는 ‘커피 4500원 결제 실패.
// 카드로 결제 안 했어’·‘… 카드로 결제할 예정’ 이 다시 낸 말(‘카드로 결제’)로 읽혀 4,500원 카드 지출로 저장됐다(운영도 같음 — 776abb9d 는 안내). ‘할인·할부’·‘하면서’·‘하자마자’·‘안내·안주’ 는
// 아니다(‘현금으로 결제하면서 포인트 적립’ 은 낸 말). 진짜 다시 낸 말(‘결제 실패 후 재결제 배민 23000원’·‘카드 승인 거절돼서 현금으로 냄’)은 그대로 저장한다. 판정은 맞은 말 뒤 24자만 본다.
const KAKAO_GUARD_NOT_AFTER_WORDS_V229168 = String.raw`(?:안 ?(?:했|함|해|하|됐|됨|돼|되|냈|냄|낸|긁|썼|씀|보냈|보냄)|안 내|못 ?(?:했|함|해|하|됐|됨|돼|되|냈|냄|낸|내|긁|썼|씀|보냈|보냄)|실패|거절|거부|불가|취소|전(?:에|이야|이에요|임|입니다|이다|요)?(?![가-힣])|할(?:게|께|래|거|꺼|까| |$)|하려|하자(?!마자)|예정|계획|해야|하면(?!서)|해 ?(?:볼|보려|봐야)|어야|으면(?!서)|낼(?:게|께|래|거|꺼|까| |$)|내려|내야|보낼|보내려|긁을|긁으려)`;
const KAKAO_GUARD_REPAID_NOT_AFTER_V229168 = new RegExp(String.raw`^(?:[은는이가을를도] ?| )?(?:(?:결제|계산|지불|이체|송금)(?:[은는이가을를도] ?| )?)?` + KAKAO_GUARD_NOT_AFTER_WORDS_V229168);
// V22.9.168 검토 R2-8(b): 아래 앞 낸 말(끝낸 말까지 든 꼴)은 바로 뒤의 낸 말 하나를 건너지 않는다 — ‘커피 4500원 현금으로 냄 결제 실패’ 의 ‘결제 실패’ 는 그 낸 말의 부정이 아니라
// 실패 말이라 쉼표 꼴(‘… 현금으로 냄, 결제 실패’)처럼 한 건이다(운영도 한 건). 바로 뒤의 부정·앞날 말(‘현금 결제 완료 안 됨’·‘현금으로 냈어야’)은 그대로 아니다.
const KAKAO_GUARD_PAID_NOT_AFTER_V229168 = new RegExp(String.raw`^(?:[은는이가을를도] ?| )?` + KAKAO_GUARD_NOT_AFTER_WORDS_V229168);
const KAKAO_GUARD_REPAID_TAIL_SPAN_V229168 = 24;
// V22.9.168 검토 R2-8(b)(Codex 재검토): 같은 거래 안에서 실패 말보다 앞에 온, 현금·계좌이체·송금으로 끝낸 말(‘현금으로 냄·냈어·드렸어·지불했어’·‘현금 결제 완료’·‘계좌이체 했어’·
// ‘이체했어’·‘계좌로 보냈어’·‘송금했어’)도 낸 말이다 — 예전에는 ‘커피 4500원 현금으로 냄, 카드 승인 거절’ 이 결제가 안 된 돈 안내였다(운영은 한 건 — 맞음). 카드로 결제한 말은 앞에
// 와도 낸 말이 아니다(‘카드로 결제했는데 승인 거절’·‘체크카드로 결제 실패’ 는 그대로 안내). 다른 거래의 말(‘커피 4500원 결제 실패⏎택시 8000원 현금으로 냄’ 의 택시 줄)은 그대로
// 아니다. 바로 뒤에 부정·실패·앞날 말이 붙으면 아니다(위 KAKAO_GUARD_PAID_NOT_AFTER_V229168 — ‘현금 결제 완료 안 됨’).
const KAKAO_GUARD_PAID_BEFORE_V229168 = /현금(?:으로)? ?(?:냄|냈|드림|드렸|(?:지불|계산|결제) ?(?:함|했|완료))|(?:계좌 ?)?이체 ?(?:함|했|완료)|(?:계좌 ?이체|계좌|이체)로 ?(?:냄|냈|보냄|보냈)|송금 ?(?:함|했|완료)/g;
// V22.9.168 검토 R2-8(a): 숫자 바로 뒤(빈칸 하나 건너)에 ‘원·만·천’ 이 붙은 조각은 해석기를 부르지 않고 금액 조각으로 본다(숫자만 보던 때와 같은 판정 — 아래 kakaoGuardNewV229168).
// 해석기는 한 글에서 32조각(KAKAO_GUARD_MONEY_SPAN_CALLS_V229168)까지만 부르고, 그 뒤 조각은 숫자만 보던 때처럼 숫자·금액 낱말로만 본다(판정 시간 상한 — 상한이 없으면
// ‘1차·2차·…’ 490조각 글이 1.3 ms → 8.3 ms 였다, 상한을 두고 1.1 ms → 1.6 ms).
const KAKAO_GUARD_MONEY_SURE_V229168 = /\d ?(?:원|만|천)/;
const KAKAO_GUARD_MONEY_SPAN_CALLS_V229168 = 32;
// 다듬은 글(kakaoGuardNormV229120 과 같은 다듬기 — 줄바꿈만 남긴다): 폭 0 글자를 지우고 전각을 반각으로, 줄바꿈 밖의 빈칸 줄은 한 칸으로.
function kakaoGuardLinesV229168(raw) {
  return String(raw || "").replace(KAKAO_GUARD_ZERO_WIDTH_V229120, "").replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/[^\S\n]+/g, " ");
}
function kakaoGuardClausesV229168(src) {
  const clauses = [];
  let from = 0;
  let coarse = 0;
  const push = (to) => {
    let a = from;
    let b = to;
    while (a < b && src.charCodeAt(a) === 32) a += 1;
    while (b > a && src.charCodeAt(b - 1) === 32) b -= 1;
    if (b > a) clauses.push({ start: a, end: b, coarse, text: src.slice(a, b) });
  };
  for (const m of src.matchAll(KAKAO_GUARD_CUT_V229168)) {
    push(m.index);
    from = m.index + m[0].length;
    if (m.groups.coarse !== undefined || m.groups.sentence !== undefined) coarse += 1;
  }
  push(src.length);
  return clauses;
}
// 정렬된 자리 목록에 from 이상 to 미만이 있는가(이분 찾기).
function kakaoGuardAnyInV229168(starts, from, to) {
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (starts[mid] < from) lo = mid + 1; else hi = mid; }
  return lo < starts.length && starts[lo] < to;
}
// 기록하지 말라는 말·예시라는 말(no_record). 라우터(skill-handler.js kakaoRouteFactsV229165)도 구분 되묻기보다 먼저 이 판정을 쓴다(V22.9.168 검토 R1-15).
function kakaoGuardNoRecordV229168(text) {
  const flat = kakaoGuardNormV229120(String(text || "").replace(/\r/g, ""));
  return KAKAO_GUARD_NO_RECORD_V229168.test(flat.replace(KAKAO_GUARD_BRACKETS_V229168, " ")) || KAKAO_GUARD_EXAMPLE_TAG_V229168.test(flat);
}
const KAKAO_GUARD_BROWSE_V229168 = [["오늘기록", "오늘기록"], ["이번달요약", "이번달요약"]];
function kakaoNoRecordGuardV229168(text) {
  return kakaoGuardNoRecordV229168(text) ? { kind: "no_record", text: "기록하지 말라는 말이나 예시로 보여서 기록하지 않았어요.\n" + KAKAO_GUARD_NOT_RECORD_LINES_V229168, quickReplies: KAKAO_GUARD_BROWSE_V229168 } : null;
}
function kakaoGuardNewV229168(text, rows, today) {
  const raw = String(text || "").replace(/\r/g, "");
  const noRecord = kakaoNoRecordGuardV229168(raw);
  if (noRecord) return noRecord;
  const browse = KAKAO_GUARD_BROWSE_V229168;
  const plan = { kind: "plan", text: "앞으로의 계획·목표로 보여서 기록하지 않았어요.\n" + KAKAO_GUARD_NOT_RECORD_LINES_V229168, quickReplies: browse };
  const futurePlan = { kind: "plan", text: "앞으로의 계획·목표로 보여서 기록하지 않았어요.\n이미 쓰거나 받은 돈이면 ‘커피 4500원’처럼 보내 주세요.\n미리 적어 둘 거면 ‘예정’ 같은 말 없이 ‘내일 관리비 187000원’처럼 보내 주세요.", quickReplies: browse };
  const src = kakaoGuardLinesV229168(raw);
  const clauses = kakaoGuardClausesV229168(src);
  // 거래(unit)·문장 조각의 금액 유무·끝 자리를 한 번 매긴다.
  const coarseMoney = [];
  const coarseEnd = [];
  const unitEnd = [];
  const unitStart = [];
  let unit = 0;
  let unitMoney = false;
  // V22.9.168 검토 R2-8(a)(Codex 재검토): 거래 조각의 금액 유무는 해석기가 금액으로 읽는 자리로 본다(findAmountTokenSpans — R1-11 과 같은 읽기). 숫자만 보던 때는 ‘커피 4500원 결제 실패.
  // 2차 재결제 성공’ 의 ‘2차 재결제 성공’ 이 새 거래가 돼 다시 낸 말을 앞 거래에서 보지 못했다(운영은 한 건 — 맞음, cdb88ef0 은 안내). 숫자·금액 낱말이 없는 조각은 해석기를 부르지 않고(빠른 앞
  // 검사), 숫자 바로 뒤에 ‘원·만·천’ 이 붙은 조각은 숫자만 보던 때처럼 금액 조각으로 둔다(KAKAO_GUARD_MONEY_SURE_V229168 — 조각마다 해석기를 부르면 1,500자 여러 줄 글의 판정이 약
  // 25% 늘었다). 그 밖의 숫자 조각(‘2차’·‘10분’·‘3일’·맨 숫자·한글 수)만 그 조각 글로 해석기를 부른다(다듬기가 글 길이를 바꿔도 자리가 어긋나지 않는다 — 한 글에 32조각까지, 그 뒤는
  // 숫자만 보던 때의 판정).
  let spanCalls = 0;
  const moneyClause = (clauseText) => {
    if (!KAKAO_GUARD_HAS_MONEY_V229120.test(clauseText)) return false;
    if (KAKAO_GUARD_MONEY_SURE_V229168.test(clauseText) || spanCalls >= KAKAO_GUARD_MONEY_SPAN_CALLS_V229168) return true;
    spanCalls += 1;
    return findAmountTokenSpans(normalizeText(clauseText)).length > 0;
  };
  for (const [index, clause] of clauses.entries()) {
    clause.money = moneyClause(clause.text);
    if (clause.money) { if (unitMoney) unit += 1; unitMoney = true; }
    clause.unit = unit;
    if (unitStart[unit] === undefined) unitStart[unit] = clause.start;
    clause.last = index + 1 === clauses.length || clauses[index + 1].coarse !== clause.coarse;
    clause.whole = clause.last && (index === 0 || clauses[index - 1].coarse !== clause.coarse);
    coarseMoney[clause.coarse] = coarseMoney[clause.coarse] || clause.money;
    coarseEnd[clause.coarse] = clause.end;
    unitEnd[unit] = clause.end;
  }
  const future = rows.some((row) => String(row.transaction_date || "") > today);
  // 다시 낸 말의 자리와 끝난 기록 서술어가 든 거래는 쓸 때 한 번만 구한다(글 전체를 한 번 훑는다 — 조각마다 다시 훑지 않는다).
  // V22.9.168 검토 R2-7·R2-8(b): 맞은 말 바로 뒤가 부정·실패·앞날 말이면(KAKAO_GUARD_REPAID_NOT_AFTER_V229168 — 앞 낸 말은 KAKAO_GUARD_PAID_NOT_AFTER_V229168) 그 자리는 넣지 않는다.
  let repay = null;
  const paidAt = (pattern, notAfter) => [...src.matchAll(pattern)].filter((m) => !notAfter.test(src.slice(m.index + m[0].length, m.index + m[0].length + KAKAO_GUARD_REPAID_TAIL_SPAN_V229168))).map((m) => m.index);
  const repaid = (clause) => {
    repay ||= { all: paidAt(KAKAO_GUARD_REPAID_ALL_V229168, KAKAO_GUARD_REPAID_NOT_AFTER_V229168), strong: paidAt(KAKAO_GUARD_REPAID_STRONG_V229168, KAKAO_GUARD_REPAID_NOT_AFTER_V229168),
      before: paidAt(KAKAO_GUARD_PAID_BEFORE_V229168, KAKAO_GUARD_PAID_NOT_AFTER_V229168) };
    const sentenceEnd = coarseEnd[clause.coarse];
    return kakaoGuardAnyInV229168(repay.all, clause.end, sentenceEnd) || kakaoGuardAnyInV229168(repay.strong, clause.end, Math.max(sentenceEnd, unitEnd[clause.unit]))
      || kakaoGuardAnyInV229168(repay.before, unitStart[clause.unit], clause.end);
  };
  let doneUnits = null;
  const unitDone = (u) => {
    if (!doneUnits) {
      doneUnits = new Set();
      const words = kakaoGuardWordsV229120(src);
      let k = 0;
      for (let i = 0; i < words.length; i += 1) {
        if (!kakaoGuardDoneAtV229120(words, i)) continue;
        while (k + 1 < clauses.length && clauses[k + 1].start <= words[i].start) k += 1;
        doneUnits.add(clauses[k] ? clauses[k].unit : 0);
      }
    }
    return doneUnits.has(u);
  };
  let moneyBefore = false; // 앞 문장 조각에 금액이 있었는가
  for (const [index, clause] of clauses.entries()) {
    if (index && clauses[index - 1].coarse !== clause.coarse) moneyBefore ||= coarseMoney[clauses[index - 1].coarse];
    const trimmed = kakaoGuardTrimTailV229120(kakaoGuardDropQuestionMarksV229120(kakaoGuardTrimTailV229120(clause.text))).trim();
    const bare = trimmed.slice(-KAKAO_GUARD_TAIL_SPAN_V229168);
    if (KAKAO_GUARD_UNPAID_END_V229168.test(bare) && !repaid(clause)) return { kind: "unpaid", text: "결제가 되지 않은 돈으로 보여서 기록하지 않았어요.\n" + KAKAO_GUARD_NOT_RECORD_LINES_V229168, quickReplies: browse };
    // V22.9.168 검토 R2-9(b)(Codex 재검토): 금액 없는 줄(문장 조각 하나뿐인 줄)이 ‘사려고 해’·‘사려는데’ 처럼 돈을 쓰는 동사 + 사려는 말뿐이면(앞날 기록이 든 글은 ‘쓸 예정’·‘살 예정’ 도) 앞 거래의
    // 끝으로 본다 — 예전에는 ‘빵 5000원 샀어⏎내일 커피 4500원⏎사려고 해’ 가 내일 커피까지 두 건으로 저장됐다(운영도 같음). 이제 그 거래(내일 커피 4500원)에 끝난 기록 서술어가 없으면 계획 안내다.
    // ‘다음엔 케이크 사려고 해’ 처럼 다른 낱말이 든 덧말은 예전처럼 보지 않는다(‘커피 4500원⏎다음엔 케이크 사려고 해’ = 한 건).
    if (!clause.money && clause.whole && trimmed.length <= 16 && ((future ? KAKAO_GUARD_PLAN_ANY_VERB_ONLY_V229168 : KAKAO_GUARD_PLAN_VERB_ONLY_V229168).test(trimmed) || (future && KAKAO_GUARD_PLAN_SPEND_ONLY_V229168.test(trimmed))) && !unitDone(clause.unit)) return future ? futurePlan : plan;
    // 계획 꼴은 금액이 든 거래 조각, 그리고 문장 조각의 끝(그 문장 조각에 금액이 있거나 앞 문장 조각들에 금액이 없을 때 — 앞 판의 자리)에서 본다. 기록 뒤 덧말은 아니다.
    if (!clause.money && !(clause.last && (coarseMoney[clause.coarse] || !moneyBefore))) continue;
    // V22.9.168 검토 R1-10: 끝난 기록 서술어는 그 거래(금액 조각 + 덧말)에서만 본다 — 앞줄의 ‘샀어’ 가 다음 줄 ‘내일 커피 4500원 쓸 예정’ 을 저장하게 하지 않는다. 앞날 기록이 든 글의
    // ‘…려고 해·…려는데’ 도 계획이다(‘내일 커피 4500원 사려고 해’ — 앞 판은 저장). 그때 답은 ‘예정’ 같은 말 없이 보내 달라는 글이다.
    if (KAKAO_GUARD_PLAN_INTENT_END_V229168.test(bare) && !unitDone(clause.unit)) return future ? futurePlan : plan;
    if (future && KAKAO_GUARD_PLAN_SPEND_END_V229168.test(bare) && !unitDone(clause.unit)) return futurePlan;
  }
  return null;
}

// V22.9.176: 빌린 돈·남이 갚은(갚을) 돈 — 저장하지 않고 수입인지 지출인지 되묻는다(V22.9.168 판정까지 모두 받지 않은 말에만, 답은 예전 구분 되묻기 kakaoGuardTypeConflictReplyV229126 그대로).
// 실제 쓰임에서 나온 꼴이다: 사람 사이에 빌리고 갚는 돈을 적은 말(‘<남>이 <남>한테 5만원 빌림’·‘<남>이 <남>한테 5만원 갚아야 해’·‘<남>이 갚음 50000’)과 ‘빌린 돈 50000’ 이 모두 말한 사람의
// [기타지출] 지출로 저장됐다 — 쓴 돈이 아니라 들어온 돈이거나 아직 오가지 않은 돈이고, 방의 정산에도 그 사람이 낸 돈으로 들어간다.
// 금액·날짜·구분을 새로 읽지 않는다. DB 를 부르지 않는다. 카카오만이다(웹 빠른 입력은 저장 전에 구분이 화면에 보인다).
// 정한 꼴만 묻는다 — 꼴에 맞지 않는 빚 말은 예전처럼 지출로 저장한다(놓치는 쪽이 보통 지출을 막는 쪽보다 낫다: 여러 건 글은 되묻기에 단추가 없어 다시 적어야 한다).
// 보는 법(Codex 처음 검토 P1-2~7 · 재검토 P1-①~⑦):
//  · 보는 단위는 해석기의 기록 조각이다. 해석기(nlu/transaction-parser.js splitTransactionClauses)와 같은 차례로 줄을 나누고(금액 있는 쌍반점·한 줄 번호 목록·줄머리 목록 표식),
//    쉼표·‘그리고’ 로 나누고(날짜만 쓴 조각 잇기), 금액 끝에서 나눈다(splitByAmountEnds 두 번 — 위 kakaoGuardLineDatesInScopeV229164 와 같은 꼴). 금액 자리가 하나인 조각만 본다.
//    다른 기록의 낱말은 섞이지 않는다(‘떡볶이 5000 민지한테 5만원 갚음’ 의 ‘떡볶이’ 는 앞 기록의 것 · ‘카드값 갚음 20000 빌린 돈 50000’ 의 ‘갚음’ 도 앞 기록의 것).
//  · 금액 끝에서 나뉜 뒤 조각의 머리에 온 빌린 맺음말·갚는 말은 그 뒤에 다른 낱말이 이어질 때만 앞 조각의 것으로 본다(‘민지한테 5만원 빌림 커피 3000’ 의 ‘빌림’ ·
//    ‘빌린 돈 50000 갚음 커피 3000’ 의 ‘갚음’ — 해석기는 ‘빌림 커피 3000’ 으로 나눈다). 바로 금액이 오면(‘… 갚음 50000’) 해석기가 나눈 대로 뒤 조각의 것이다.
//  · 꼴은 조각의 머리부터 맞춰 본다(머리 날짜 말과 아래 건너뛰는 말을 뺀 뒤). 꼴 앞에 다른 낱말이 있으면 묻지 않는다 — ‘한복 친구한테 2만원 빌림’·‘카메라 민지한테 3만5천원 빌림’
//    (물건을 빌린 값일 수 있다)·‘카드값 남편이 갚음 500000’.
//  · 금액은 해석기가 그 조각에서 금액으로 인정한 자리만이고(findAmountTokenSpans — ‘3만5천원’·‘오만원’·붙여 쓴 ‘5만원빌림’ 의 금액은 금액, ‘3일치’·‘5%’·‘1차’ 의 수는 아니다),
//    그 금액이 구분을 적지 않은 지출 기록의 금액일 때만 묻는다. 조각마다 따로 본다 — 수입으로 읽힌 기록이 함께 있어도(‘월급 300만원 빌린 돈 50000’) 빌린 돈 조각은 묻는다.
// 낱말 갈래(낱말마다 한 글자 — kakaoGuardDebtWordV229176. 낱말은 앞뒤 기호·낱자(마침표·ㅋㅋ·ㅠㅠ)를 뗀 알맹이로 본다):
//   A 금액 · C 돈·현금 · r 빌린·꾼(‘빌린 돈’ 의 꾸밈말) · v 빌려준·꿔준 · t 빌려간·꿔간 · H <사람>한테(서)·에게(서)·께(‘나한테’·‘내게’ 도) ·
//   O 남 주어(<남>이·가·께서 — 토씨는 앞 글자의 받침에 맞을 때만이다: 받침 뒤 ‘이’·받침 없는 글자 뒤 ‘가’. ‘오토바이’·‘넥타이’·‘물가’ 는 주어가 아니다. 돈·빚 낱말(카드값이·
//     대출이·이자가 …), ‘…페이’(카카오페이·카카오페이가), 어찌말(같이·많이·다달이 …), 분류 규칙이 아는 산 것·쓴 곳의 이름(떡볶이·요가·고양이)도 아니다) ·
//   L 빌린 맺음말(빌림·빌렸다·빌렸어(요)·빌렸음·꿨어 … — ‘빌렸던’·‘빌렸는데’·‘빌렸다가’ 처럼 이어지는 말은 아니다) · B 갚는 말(갚음·갚았…·갚은·갚을·갚아야…·갚기로·갚아 줌(줬) — ‘다갚음’ 도) ·
//   s 그림 글자뿐인 낱말 · x 그 밖(다른 글자로 쓴 낱말 ‘カメラ’ 도).
//   붙여 쓴 말은 풀어 본다: ‘빌린돈’(rC)·‘빌려준돈’(vC)·‘돈빌림’·‘돈을빌렸어’(CL)·금액 뒤에 붙은 ‘5만원을빌림’·‘5만원을갚음’(토씨를 뗀 맺음말·갚는 말).
//   건너뛰는 말(꼴에서 뺀다): 금액 바로 뒤의 토씨·어림말(을·를·은·는·도·만·이나·정도·쯤·가량) · 때를 말하는 낱말(오늘·어제·어저께·그제·그저께·엊그제(은·는·도·에)·방금·아까·드디어·이미·벌써) ·
//   다·모두·전부·전액 · 우리·울·저희·내·제(‘우리 엄마가’) · 나를 가리키는 말(내가·제가·우리가·저희가·본인이·나는·난·저는 — ‘내가 민지한테 5만원 빌림’ 은 꼴 ③, ‘내가 갚음 50000’ 은 꼴이 아니다).
//  빌린 돈(조각의 머리부터):
//   ① ‘빌린 돈·꾼 돈’ + 금액(rCA, 앞에 ‘<사람>한테’ 가 와도 — HrCA) — ‘빌린 돈 50000’·‘민지한테 빌린 돈 5만원’·‘빌린돈 오만원’ (‘빌린 돈 이자 5000’·‘빌린 돈 3일치 수수료 5000’ 은 아니다)
//   ② ‘돈·현금’ + 금액 + 빌린 맺음말(CAL) · ‘돈·현금’ + 맺음말 + 금액(CLA) · 금액 + ‘돈·현금’ + 맺음말(ACL) — ‘돈 5만원 빌림’·‘돈 빌림 50000’·‘돈을 빌렸어 5만원’·‘돈빌림 50000’
//      ①·② 는 남 주어로 시작하면 묻지 않는다(‘민지가 돈 빌림 50000’·‘민지가 빌린 돈 50000’ — 누구에게서인지 없는 말은 내가 빌려준 돈일 수 있어 예전처럼 지출).
//   ③ ‘<사람>한테’ + (돈) + 금액 + 맺음말(HAL·HCAL) · ‘<사람>한테 돈’ + 맺음말 + 금액(HCLA) · ‘<사람>한테’ + 맺음말 + 금액(HLA) · 금액 + ‘<사람>한테’ + (돈) + 맺음말(AHL·AHCL).
//      금액으로 시작하지 않는 꼴은 앞에 남 주어가 와도 된다 — ‘민지한테 5만원 빌림’·‘엄마한테 돈 빌렸어 10만원’·‘민지한테 빌림 50000’·‘5만원 민지한테 빌림’·‘민지가 엄마한테 5만원 빌림’·
//      ‘민지가 나한테 5만원 빌림’(남이 나한테서 빌린 돈 — 실제 쓰임에서 나온 꼴이다: 쓴 돈으로 저장되면 방의 정산에 내가 낸 돈으로 들어간다).
//      물건이 낀 말(‘친구한테 카메라 빌림 10000’·‘친구한테 📷 빌림 10000’)·이어지는 말(‘친구한테 빌렸던 책 연체료 2000’)은 아니다.
//   빌린 돈의 꼴 바로 뒤가 끝난 상환 말이면 묻지 않는다 — 내가 갚은 돈, 지출이 맞다(‘빌린 돈 갚음 50000’ 은 꼴 ① 이 아니라 묻지 않는다). 끝난 상환 말은 둘로 본다:
//   맺음 꼴(갚음·갚았다(어·음 …)·갚아 줌(줬…)·상환함(했…·완료)·반납함(했…·완료)·돌려줌(줬…)·돌려드림(드렸…))은 뒤에 다른 말이 이어져도 된다(‘빌린 돈 50000 갚음’·‘빌린 돈 5만원 다 갚음’·
//   ‘빌린 돈 50000 갚음 12/5’), 맨 꼴(상환·반납·갚은)은 남은 말이 그것 하나뿐일 때만이다(‘빌린 돈 5만원 상환’ — 다음 기록 조각의 머리에서 옮겨 온 맨 꼴은 치지 않는다: ‘빌린 돈 5만원 상환 안 함 커피 3000’).
//   그림 글자와, 바로 앞의 ‘<사람>한테’ 하나는 빼고 본다(‘빌린 돈 5만원 민지한테 갚음 😊’).
//   그 밖에는 묻는다 — 아직 갚지 않았다는 말·갚겠다는 말(‘아직 안 갚음’·‘아직 상환 못했어’·‘상환 안 함’·‘갚은 적 없음’·‘다음 달에 갚기로’·‘내일 상환’)은 빌린 돈 그대로다.
//  남이 갚은·갚을 돈(조각의 머리부터): 남 주어 뒤에 사람 말(H·O)·빌린 말(r·t)·돈·금액(C·A)만 두고(넷까지) 갚는 말(O…B) — ‘민지가 갚음 50000’·‘민지가 5만원 갚기로 함’·‘동생이 갚을 돈 30000’·
//   ‘민지가 빌린 돈 갚음 50000’·‘민지가 준호한테 5만원 갚아야 해’·‘네가 갚음 50000’. 앞에 ‘빌려준 돈·꿔준 돈’(그 앞의 낱말 하나·뒤의 금액까지)이 와도 된다(‘빌려준 돈 민지가 갚음 50000’·
//   ‘민지한테 빌려준 돈 민지가 5만원 갚음’). ‘민지가 빌려준 돈 갚음 50000’ 은 아니다(민지가 빌려준 돈을 내가 갚은 말일 수 있다).
//   사이에 다른 말이 끼면(‘남편이 카드값 갚음’·‘돈이 생겨서 대출 갚음’·‘친구랑 같이 갚음’) 보지 않는다.
//  묻지 않는 것: 앞에 ‘지출·수입’ 을 붙인 말(글 전체·쉼표로 나뉜 그 조각·그 기록 조각 — 되묻기 단추가 보내는 말이 다시 막히지 않는다), 빌려준 말(‘민지 빌려줌 50000’ — 위 꼴에 맞지 않는다),
//  물건을 빌린 말(‘한복 빌림 20000’), ‘카드값·대출 갚음’·‘카카오페이 갚음 5000’, ‘내가 갚음 50000’·‘민지한테 5만원 갚음’·‘떡볶이 5000 민지한테 갚음’(내가 갚은 돈), 해석기가 수입으로 읽은 기록.
// 이 낱말이 하나도 없는 글은 조각을 나누지 않는다(판정 시간).
const KAKAO_GUARD_DEBT_CUE_V229176 = /빌린|빌림|빌렸|꾼|꿨|갚/;
// 금액 자리 표시(사람이 보낸 글에 이 글자가 있으면 빈칸으로 바꾼 뒤 쓴다).
const KAKAO_GUARD_DEBT_MARK_V229176 = "\uE000";
// 띄어 쓴 두 낱말을 한 낱말로 본다: 빌려 간·꿔 간, 빌려 준·꿔 준, 갚아 줌(줬), 돌려 줌(줬·드림·드렸), 상환 완료·반납 완료.
const KAKAO_GUARD_DEBT_JOIN_V229176 = /(빌려|꿔)\s(간|준)(?![가-힣])|(갚아)\s(줌|줬)|(돌려)\s(줌|줬|드림|드렸)|(상환|반납)\s(완료)(?![가-힣])/g;
const KAKAO_GUARD_DEBT_CHAR_V229176 = /[가-힣A-Za-z0-9\uE000]/;
// 알맹이 밖에 남은 글자: 그림 글자가 있으면 낱말 하나(s), 다른 글자(가나·한자 …)가 있으면 그 밖의 낱말(x), 낱자·문장 부호·기호뿐이면 없는 것으로 본다.
const KAKAO_GUARD_DEBT_PICTURE_V229176 = /\p{Extended_Pictographic}/u;
const KAKAO_GUARD_DEBT_LETTER_V229176 = /[^\sㄱ-ㆎ\p{P}\p{S}\p{M}\p{C}]/u;
// 금액 바로 뒤에 떨어져 남는 토씨·어림말(‘5만원을’·‘5만원 정도’ — 금액 자리는 ‘원’ 까지다)과, 금액 뒤 맺음말·갚는 말 앞에 붙은 토씨(‘5만원을빌림’).
const KAKAO_GUARD_DEBT_AMOUNT_TAIL_V229176 = /^(?:을|를|은|는|도|만|이나|정도|쯤|가량)$/;
const KAKAO_GUARD_DEBT_AMOUNT_GLUE_V229176 = /^(?:을|를|은|는|도|만)(?=[가-힣])/;
// 꼴에서 빼는 낱말(위 설명).
const KAKAO_GUARD_DEBT_SKIP_V229176 = /^(?:(?:오늘|어제|어저께|그제|그저께|엊그제)(?:은|는|도|에)?|방금|아까|드디어|이미|벌써|다|모두|전부|전액|우리|울|저희|내|제|내가|제가|우리가|저희가|본인이|나는|난|저는)$/;
// 머리 날짜 말 바로 뒤에 붙은 토씨(‘12월 5일에’).
const KAKAO_GUARD_DEBT_DATE_TAIL_V229176 = /^(?:에는|에|엔|은|는|도)(?=\s|$)/;
const KAKAO_GUARD_DEBT_LENT_CASH_V229176 = /^(?:빌린|꾼)돈(?:을|를|은|이)?$/;
const KAKAO_GUARD_DEBT_LENT_V229176 = /^(?:빌린|꾼)$/;
const KAKAO_GUARD_DEBT_GAVE_CASH_V229176 = /^(?:빌려준|꿔준)돈(?:을|를|은|이)?$/;
const KAKAO_GUARD_DEBT_GAVE_V229176 = /^(?:빌려준|꿔준)$/;
const KAKAO_GUARD_DEBT_CASH_V229176 = /^(?:돈|현금)(?:을|를|은|이)?$/;
const KAKAO_GUARD_DEBT_TOOK_V229176 = /^(?:빌려간|꿔간)$/;
const KAKAO_GUARD_DEBT_LEND_V229176 = /^(?:빌림|(?:빌렸|꿨)(?:다|어|음|지|네|당|습니다|었다|었어|었음)?요?)$/;
const KAKAO_GUARD_DEBT_CASH_LEND_V229176 = /^(?:돈|현금)(?:을|를)?(?:빌림|(?:빌렸|꿨)(?:다|어|음|지|네|당|습니다|었다|었어|었음)?요?)$/;
const KAKAO_GUARD_DEBT_BACK_V229176 = /^다?갚(?:음|았|은|을|아야|기로|아줌|아줬)/;
// 끝난 상환 말 — 맺음 꼴(갚음·갚았다(어·음·습니다 …)·갚아줌(줬…)·상환함(했…·완료)·반납함(했…·완료)·돌려줌(줬…)·돌려드림(드렸…))과 맨 꼴(상환·반납·갚은 — 조각의 맨 끝에 홀로 있을 때만 끝난 말이다:
// ‘상환 안 함’·‘갚은 적 없음’ 은 아니다). ‘갚았는데’·‘갚았으면’ 처럼 이어지는 말은 끝난 말이 아니다.
const KAKAO_GUARD_DEBT_DONE_V229176 = /^(?:다?갚(?:음|아줌)|(?:다?갚았|다?갚아줬|상환했|반납했|돌려줬|돌려드렸)(?:다|어|음|지|네|당|습니다|었다|었어|었음)?요?|(?:상환|반납)(?:함|완료)|돌려(?:줌|드림))$/;
const KAKAO_GUARD_DEBT_DONE_BARE_V229176 = /^(?:다?갚은|상환|반납)$/;
const KAKAO_GUARD_DEBT_WHO_V229176 = /^(?:(?!함께$)[가-힣]{1,8}(?:한테서?|에게서?|께)|내게|제게)$/;
const KAKAO_GUARD_DEBT_SUBJECT_V229176 = /^([가-힣]{1,8}?)(이|가|께서)$/;
// 주어 자리에 와도 사람이 아닌 말: 돈·빚 낱말(토씨 앞 끝말) · 결제수단 ‘…페이’(주어 토씨가 붙은 ‘카카오페이가’ 도) · ‘이’ 로 끝나는 어찌말.
const KAKAO_GUARD_DEBT_THING_V229176 = /(?:값|대금|대출|대출금|할부|할부금|이자|월세|전세|관리비|회비|학자금|원금|빚|외상|잔액|잔금|금액|카드|통장)$/;
const KAKAO_GUARD_DEBT_PAY_V229176 = /페이(?:가|께서)?$/;
const KAKAO_GUARD_DEBT_ADVERB_V229176 = /^(?:같이|다같이|많이|깨끗이|틈틈이|일일이|굳이|번번이|다달이|나날이|가까이|더욱이|일찍이|낱낱이|샅샅이|곰곰이)$/;
// 갈래 글자열의 꼴(위 설명 — 모두 조각의 머리부터).
const KAKAO_GUARD_DEBT_OTHER_BACK_V229176 = /^(?:[xH]?vCA?)?O[HOrtCA]{0,4}B/;
const KAKAO_GUARD_DEBT_OWN_V229176 = /^(?:O?H(?:C?AL|CLA|LA)|AHC?L|H?rCA|C(?:AL|LA)|ACL)/;
// 남 주어의 토씨가 앞 글자의 받침에 맞는가(받침 뒤 ‘이’ · 받침 없는 글자 뒤 ‘가’ · ‘께서’ 는 가리지 않는다).
function kakaoGuardDebtSubjectFitsV229176(stem, mark) {
  if (mark === "께서") return true;
  const closed = (stem.charCodeAt(stem.length - 1) - 0xAC00) % 28 !== 0;
  return mark === "이" ? closed : !closed;
}
// 산 것·쓴 곳의 이름인가 — 분류 규칙이 그 낱말만으로 분류를 잡는 말(‘떡볶이’ = 외식 · ‘요가’ = 운동 · ‘고양이’ = 반려동물)은 ‘이·가’ 로 끝나도 남 주어가 아니다
// (‘떡볶이 5000 민지한테 갚음’ 은 내가 갚은 돈이다). 분류 규칙을 한 번 도는 일이라 묻는 꼴이 맞은 조각의 그 꼴에 든 낱말에만 부르고(kakaoGuardDebtAskV229176),
// 한 글에 KAKAO_GUARD_DEBT_ITEM_CHECKS_V229176 번까지만 본다 — 그 뒤의 낱말은 산 것·쓴 곳의 이름으로 본다(남 주어가 아니다 — 묻지 않는 쪽).
const KAKAO_GUARD_DEBT_ITEM_CHECKS_V229176 = 8;
function kakaoGuardDebtItemWordV229176(word, budget) {
  if (budget.left <= 0) return true;
  budget.left -= 1;
  return !String(inferCategoryFromMemoV229162(word, "expense", word) || "기타").startsWith("기타");
}
// 낱말 알맹이의 갈래 글자열(붙여 쓴 말은 두 글자, 건너뛰는 말은 k — 꼴을 맞출 때는 뺀다). O 는 남 주어 꼴까지만 본 것이다 — 분류 낱말인지는 꼴이 맞은 뒤에 본다.
function kakaoGuardDebtWordV229176(core) {
  if (core === KAKAO_GUARD_DEBT_MARK_V229176) return "A";
  if (KAKAO_GUARD_DEBT_SKIP_V229176.test(core)) return "k";
  if (KAKAO_GUARD_DEBT_LENT_CASH_V229176.test(core)) return "rC";
  if (KAKAO_GUARD_DEBT_LENT_V229176.test(core)) return "r";
  if (KAKAO_GUARD_DEBT_GAVE_CASH_V229176.test(core)) return "vC";
  if (KAKAO_GUARD_DEBT_GAVE_V229176.test(core)) return "v";
  if (KAKAO_GUARD_DEBT_CASH_V229176.test(core)) return "C";
  if (KAKAO_GUARD_DEBT_TOOK_V229176.test(core)) return "t";
  if (KAKAO_GUARD_DEBT_LEND_V229176.test(core)) return "L";
  if (KAKAO_GUARD_DEBT_CASH_LEND_V229176.test(core)) return "CL";
  if (KAKAO_GUARD_DEBT_BACK_V229176.test(core)) return "B";
  if (KAKAO_GUARD_DEBT_WHO_V229176.test(core)) return "H";
  const subject = KAKAO_GUARD_DEBT_SUBJECT_V229176.exec(core);
  return subject && kakaoGuardDebtSubjectFitsV229176(subject[1], subject[2]) && !KAKAO_GUARD_DEBT_ADVERB_V229176.test(core) && !KAKAO_GUARD_DEBT_PAY_V229176.test(core)
    && !KAKAO_GUARD_DEBT_THING_V229176.test(subject[1]) ? "O" : "x";
}
// 기록 조각 하나(해석기가 나눈 글)의 낱말 갈래(tokens — 낱말마다 { kind, done: 끝난 상환 말인가(2 맺음 꼴 · 1 맨 꼴 · 0 아님), word: 남 주어 꼴이면 그 낱말(분류 낱말인지 아직 보지 않음) }),
// 그 조각의 금액(amounts), 앞에 ‘지출·수입’ 을 적었는가(typed). 금액 자리는 표시 한 글자로 바꿔 앞뒤 낱말에서
// 떼어 낸다(‘5만원빌림’ → 금액 + ‘빌림’). 머리 날짜 말(해석기가 그 조각의 날짜로 읽는 말 — extractLeadingDateHint)은 금액 자리 앞에서 끝날 때 뺀다.
function kakaoGuardDebtTokensV229176(clause) {
  const mark = KAKAO_GUARD_DEBT_MARK_V229176;
  const t = normalizeText(clause);
  const spans = findAmountTokenSpans(clause);
  const clean = (s) => (s.includes(mark) ? s.split(mark).join(" ") : s);
  const hint = extractLeadingDateHint(t);
  const dated = !!hint && t.startsWith(hint) && (!spans.length || spans[0].start >= hint.length);
  let at = dated ? hint.length : 0;
  if (dated) at += (KAKAO_GUARD_DEBT_DATE_TAIL_V229176.exec(t.slice(at, spans.length ? spans[0].start : t.length)) || [""])[0].length;
  let marked = "";
  for (const span of spans) {
    marked += `${clean(t.slice(at, span.start))} ${mark} `;
    at = span.end;
  }
  marked += clean(t.slice(at));
  const tokens = [];
  const edge = (s) => {
    if (s && KAKAO_GUARD_DEBT_PICTURE_V229176.test(s)) tokens.push({ kind: "s", done: 0, word: "" });
    else if (s && KAKAO_GUARD_DEBT_LETTER_V229176.test(s)) tokens.push({ kind: "x", done: 0, word: "" });
  };
  for (const word of marked.replace(KAKAO_GUARD_DEBT_JOIN_V229176, "$1$2$3$4$5$6$7$8").split(/\s/)) {
    if (!word) continue;
    let head = 0;
    let tail = word.length;
    while (head < tail && !KAKAO_GUARD_DEBT_CHAR_V229176.test(word[head])) head += 1;
    while (tail > head && !KAKAO_GUARD_DEBT_CHAR_V229176.test(word[tail - 1])) tail -= 1;
    const afterAmount = head === 0 && tokens.length > 0 && tokens[tokens.length - 1].kind === "A";
    edge(word.slice(0, head));
    let core = word.slice(head, tail);
    if (core && afterAmount) {
      if (KAKAO_GUARD_DEBT_AMOUNT_TAIL_V229176.test(core)) core = "";
      else {
        const bare = core.replace(KAKAO_GUARD_DEBT_AMOUNT_GLUE_V229176, "");
        if (bare !== core && (KAKAO_GUARD_DEBT_LEND_V229176.test(bare) || KAKAO_GUARD_DEBT_BACK_V229176.test(bare) || KAKAO_GUARD_DEBT_DONE_V229176.test(bare) || KAKAO_GUARD_DEBT_DONE_BARE_V229176.test(bare))) core = bare;
      }
    }
    if (core) {
      const kinds = kakaoGuardDebtWordV229176(core);
      const done = kinds.length !== 1 ? 0 : KAKAO_GUARD_DEBT_DONE_V229176.test(core) ? 2 : KAKAO_GUARD_DEBT_DONE_BARE_V229176.test(core) ? 1 : 0;
      for (const kind of kinds) tokens.push({ kind, done, word: kind === "O" ? core : "" });
    }
    edge(word.slice(tail));
  }
  return { tokens, amounts: spans.map((span) => span.amount), typed: KAKAO_GUARD_EXPLICIT_TYPE_V229126.test(t) };
}
// 조각의 낱말 갈래가 묻는 꼴인가(위 설명). budget = { left: 분류 낱말인지 더 볼 수 있는 횟수 }.
function kakaoGuardDebtAskV229176(tokens, budget) {
  const seen = tokens.filter((token) => token.kind !== "k");
  for (;;) {
    const shape = seen.map((token) => token.kind).join("");
    const other = KAKAO_GUARD_DEBT_OTHER_BACK_V229176.exec(shape);
    const own = other ? null : KAKAO_GUARD_DEBT_OWN_V229176.exec(shape);
    if (!other && !own) return false;
    // 맞은 꼴에 든 남 주어 꼴 낱말을 하나씩 확인한다 — 산 것·쓴 곳의 이름이면 그 밖의 낱말(x)로 바꿔 꼴을 다시 맞춘다.
    const unsure = seen.slice(0, (other || own)[0].length).find((token) => token.word);
    if (unsure) {
      if (kakaoGuardDebtItemWordV229176(unsure.word, budget)) unsure.kind = "x";
      unsure.word = "";
      continue;
    }
    if (other) return true;
    // 꼴 뒤에 남은 말(그림 글자는 빼고, 맨 앞의 ‘<사람>한테’ 하나도 빼고 — ‘빌린 돈 5만원 민지한테 갚음’): 맺음 꼴의 끝난 상환 말로 시작하거나, 맨 꼴 하나뿐이면 내가 갚은 돈이다.
    const rest = seen.slice(own[0].length).filter((token) => token.kind !== "s");
    if (rest.length > 1 && rest[0].kind === "H") rest.shift();
    return !(rest.length > 0 && (rest[0].done === 2 || (rest.length === 1 && rest[0].done === 1)));
  }
}
function kakaoGuardDebtMoneyV229176(raw, rows) {
  // 물을 수 있는 금액(구분을 적지 않은 지출 기록) · 묻지 않을 금액(수입으로 읽힌 기록·앞에 ‘지출·수입’ 을 적은 기록).
  const open = new Set();
  const held = new Set();
  for (const row of rows) {
    const typed = KAKAO_GUARD_EXPLICIT_TYPE_V229126.test(kakaoGuardNormV229120(typeof row?.raw_text === "string" ? row.raw_text : ""));
    (row?.type === "expense" && !typed ? open : held).add(Number(row?.amount));
  }
  if (!open.size) return false;
  const budget = { left: KAKAO_GUARD_DEBT_ITEM_CHECKS_V229176 };
  // 조각마다 같은 글을 여러 번 다듬는다(줄·조각·금액 끝 나누기 두 번·금액 자리·머리 날짜). 이 판정 안에서만 다듬은 결과를 기억한다(kakaoGuardLineDatesV229164 와 같은 장치 — 결과는 같다).
  return withNormalizeTextScope(() => {
    const lines = stripCardDigitsV22994(foldInputWidth(raw)).split("\n").flatMap(splitAmountSemicolons).flatMap(splitInlineNumberedList)
      .map((line) => normalizeText(line.trim().replace(KAKAO_LIST_MARKER_PREFIX, "")).trim()).filter(Boolean);
    for (const line of lines) {
      if (!KAKAO_GUARD_DEBT_CUE_V229176.test(line)) continue;
      for (const part of attachDateOnlyPieces(kakaoGuardSplitPiecesV229153(line).map(({ piece }) => piece.trim()).filter(Boolean))) {
        if (!KAKAO_GUARD_DEBT_CUE_V229176.test(part) || KAKAO_GUARD_EXPLICIT_TYPE_V229126.test(part)) continue;
        // 낱말 갈래는 빚 낱말이 있는 기록 조각과 그 앞뒤 조각에만 만든다 — 묻는 꼴에는 빚 낱말(빌린·꾼·빌린 맺음말·갚는 말)이 그 조각이나 바로 뒤 조각의 머리에 있어야 하고,
        // 끝난 상환 말(‘상환’·‘반납’)은 빚 낱말이 있는 조각의 바로 뒤에서만 쓰인다. 나머지 조각은 건너뛴다(금액이 많은 긴 글의 판정 시간).
        const texts = splitByAmountEnds(part).flatMap(splitByAmountEnds);
        const cued = texts.map((clause) => KAKAO_GUARD_DEBT_CUE_V229176.test(clause));
        const clauses = texts.map((clause, k) => (cued[k - 1] || cued[k] || cued[k + 1] ? kakaoGuardDebtTokensV229176(clause) : null));
        // 금액 끝에서 나뉜 뒤 조각의 머리에 온 맺음말·갚는 말(앞의 건너뛰는 말까지 — ‘다 갚음’) — 그 뒤에 금액이 아닌 낱말이 이어지면 앞 조각으로 옮긴다.
        // 옮긴 맨 꼴 상환 말(상환·반납·갚은)은 끝난 상환 말로 치지 않는다: 그 말이 조각의 끝인지 알 수 없다(‘… 상환 안 함 커피 3000’ 의 ‘안 함’ 은 뒤 조각에 남는다) — 묻는 쪽으로 둔다.
        for (let k = 1; k < clauses.length; k += 1) {
          if (!clauses[k]) continue;
          const { tokens } = clauses[k];
          let first = 0;
          while (first < tokens.length && tokens[first].kind === "k") first += 1;
          let lead = first;
          while (lead < tokens.length && (tokens[lead].kind === "L" || tokens[lead].kind === "B" || tokens[lead].done)) lead += 1;
          if (lead > first && lead < tokens.length && tokens[lead].kind !== "A") {
            const moved = tokens.splice(0, lead);
            for (const token of moved) if (token.done === 1) token.done = 0;
            if (clauses[k - 1]) clauses[k - 1].tokens.push(...moved);
          }
        }
        for (const clause of clauses) {
          if (clause && !clause.typed && clause.amounts.length === 1 && open.has(clause.amounts[0]) && !held.has(clause.amounts[0]) && kakaoGuardDebtAskV229176(clause.tokens, budget)) return true;
        }
      }
    }
    return false;
  });
}
function kakaoGuardNewV229176(text, rows) {
  const raw = String(text || "").replace(/\r/g, "");
  if (!KAKAO_GUARD_DEBT_CUE_V229176.test(kakaoGuardGateTextV229153(raw))) return null;
  if (KAKAO_GUARD_EXPLICIT_TYPE_V229126.test(kakaoGuardNormV229120(raw)) || !kakaoGuardDebtMoneyV229176(raw, rows)) return null;
  return { ...kakaoGuardTypeConflictReplyV229126(text, rows), kind: "debt_money" };
}

// 나눠 적은 문장(‘커피 4500원, 빵 3000원’ — N40 의 예와 단추). 받은 글의 날짜와 결제수단도 싣고, 그 문장을 스스로 다시 읽어 건수·금액·날짜·결제수단이 모두 같을 때만 준다. 하나라도 다르거나 60자를 넘거나
// 수입이면 빈 글이다(Codex 재검토 P1-09 — ‘어제 커피4500빵3000’ 의 단추가 두 건을 오늘로 저장했다).
function kakaoSplitLineV229185(rows = [], parts = null, today = "") {
  const row = rows[0];
  if (!Array.isArray(parts) || rows.length !== 1 || row.type !== "expense") return "";
  const day = String(row.transaction_date || ""), pay = String(row.payment_method || "");
  const head = day === today ? "" : `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일 `;
  const line = head + parts.map(([name, amount]) => `${name} ${amount}원${pay ? ` ${pay}` : ""}`).join(", ");
  if (line.length > 60) return "";
  const again = parseMultipleTransactions(line);
  return again.length === parts.length && again.every((item, index) => item.type === "expense" && Number(item.amount) === parts[index][1] && String(item.transaction_date || "") === day && String(item.payment_method || "") === pay) ? line : "";
}
// V22.9.187: 받은 돈 한 건의 예문 — 날짜·구분·금액이 그대로 다시 읽히는 문장만 쓴다(‘어제 용돈 …’ 이면 ‘12월 20일 용돈 9000원’). 구분을 잃는 이름이면 ‘수입’ 을 붙여 본다(‘수입 회비 9000원’).
function kakaoIncomeLineV229187(memo, amount, row, today = "") {
  const day = String(row.transaction_date || ""), head = day === today ? "" : `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일 `;
  if (!memo || memo.length > 20 || /\d/.test(memo) || /^기타/.test(memo)) return "";
  return [`${head}${memo} ${amount}원`, `${head}수입 ${memo} ${amount}원`].find((line) => {
    const again = parseMultipleTransactions(line);
    return again.length === 1 && again[0].type === "income" && Number(again[0].amount) === amount && String(again[0].transaction_date || "") === day;
  }) || "";
}
// V22.9.185: 평소 말 그대로 적은 글(kakao/plain-talk-v229185.js) — 고치려는 말·번호를 읽은 금액·읽지 못한 금액이 메모에 남은 기록·돌아온 돈을 저장하지 않고 묻는다. 읽기는 넓히지 않는다.
// 고치려는 말의 답에는 받은 금액을 그대로 쓴 ‘방금 …원으로 바꿔줘’ 를 적어 준다(앞 판부터 있는 명령). 새로 적으려던 것이면 그 말에서 ‘으로·이야’ 만 뺀 문장이다.
function kakaoGuardNewV229185(text, rows, today) {
  const typed = KAKAO_GUARD_EXPLICIT_TYPE_V229126.test(kakaoGuardNormV229120(text));
  if (!typed && rows.length === 1 && kakaoFixLikeV229185(text)) {
    const amount = Math.round(Number(rows[0].amount)), { command } = kakaoLatestFixV229186(text, amount), fix = command.endsWith("수정") ? command : `방금 ${amount}원으로 바꿔줘`; // V22.9.186 K4
    const memo = String(rows[0].memo || "").trim(), fresh = `${memo && memo !== String(rows[0].category || "") && !/^(?:방금|아까|아|어|거|것|건|꺼|이거|그거)(?:\s|$)/.test(memo) ? memo : "커피"} ${amount}원`;
    // 지난 날짜를 적은 말(‘어제 점심 8000원으로’)은 그날 기록에서 고친다 — ‘방금’ 도 ‘오늘기록’ 도 그 기록이 아닐 수 있다.
    const day = command ? "" : kakaoEditDayPrefixV4(rows[0].transaction_date);
    if (day) return { kind: "edit", text: `고치려는 말로 보여서 새 기록으로 저장하지 않았어요.\n‘${day}기록’ 으로 번호를 본 뒤 ‘${day}수정 01번 금액 ${amount}’\n새로 적는 거라면 ‘${day}${fresh}’ 처럼 보내 주세요.`, quickReplies: [[`${day}기록`, `${day}기록`]] };
    if (!command) return { kind: "edit", text: `고치려는 말로 보여서 새 기록으로 저장하지 않았어요.\n‘오늘기록’ 으로 번호를 본 뒤 ‘수정 01번 금액 ${amount}’\n새로 적는 거라면 ‘${fresh}’ 처럼 보내 주세요.`, quickReplies: [["오늘기록", "오늘기록"]] };
    return { kind: "edit", text: `고치려는 말로 보여서 새 기록으로 저장하지 않았어요.\n방금 적은 기록이면 ‘${fix}’\n다른 기록이면 ‘오늘기록’ 으로 번호를 본 뒤 ‘수정 01번 금액 ${amount}’\n새로 적는 거라면 ‘${fresh}’ 처럼 보내 주세요.`, quickReplies: [["방금 기록 고치기", command], ["오늘기록", "오늘기록"]] };
  }
  const instead = kakaoInsteadRowV229185(rows, text);
  if (instead) {
    const line = `${instead.memo} ${instead.amount}원`, short = instead.single && line.length <= 60, insteadExample = short ? line : "라떼 6000원";
    return { kind: "instead", text: `‘${instead.word}’ 앞뒤가 두 건으로 읽혀서 저장하지 않았어요.\n쓴 것만 다시 보내 주세요.\n예: ${insteadExample}\n방금 적은 기록을 고치려면 ‘방금 ${instead.amount}원으로 바꿔줘’ 처럼 보내 주세요.`, quickReplies: short ? [[line, line], ["오늘기록", "오늘기록"]] : [["오늘기록", "오늘기록"]] };
  }
  // V22.9.187: 나온 값과 낸 돈을 함께 적은 글(‘점심 15000원 나왔는데 9000원만 냄’)은 두 건이 아니라 낸 돈 한 건이다 — 무엇을 적을지 정하지 않고 낸 돈만 적은 문장을 보여 다시 받는다.
  // 단추 이름은 14자에서 잘려 금액이 달라 보인다(‘12월 23일 점심 900’) — 넘으면 이름을 따로 쓴다. 다른 기록이 더 있는 글에는 그 문장을 단추로 두지 않는다(누르면 나머지를 적은 줄 안다).
  // 예문의 금액은 낸(받은) 돈으로 끝난 글의 그 금액이다. ‘용돈 50000원 9000원만 남음’·‘용돈 50000원 받고 9000원만’ 은 앞의 받은 돈이고, 그 밖(‘9000원만 냈으면’·‘9000원만 받기로 함’)에는 이 글의 금액을 쓰지 않는다 — 아직 오가지 않은 돈일 수 있다.
  const bill = kakaoBillThenPaidV229187(rows, text);
  if (bill?.income) {
    const incomeExample = (bill.paid ? bill.memo && kakaoIncomeLineV229187(bill.memo, bill.amount, bill.row, today) : bill.got && kakaoIncomeLineV229187(String(bill.row.memo || "").trim(), Math.round(Number(bill.row.amount)), bill.row, today)) || "용돈 30000원";
    return { kind: "bill_paid", text: `두 금액이 함께 적혀 있어서 저장하지 않았어요.\n${bill.paid && bill.only && !bill.more ? "받은 돈만" : "한 건씩"} 보내 주세요.\n예: ${incomeExample}`, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  if (bill) {
    const line = bill.memo ? kakaoSplitLineV229185([{ ...bill.row, payment_method: bill.pay }], [[bill.memo, bill.amount]], today) : "", billExample = line || (bill.paid && !bill.more ? `점심 ${bill.amount}원` : "커피 4500원");
    return { kind: "bill_paid", text: `나온 금액과 낸 돈이 함께 적혀 있어서 저장하지 않았어요.\n낸 돈만 ${bill.more ? "한 건씩 " : ""}보내 주세요.\n예: ${billExample}`, quickReplies: line && !bill.more ? [[line.length <= 14 ? line : "낸 돈만 기록", line], ["오늘기록", "오늘기록"]] : KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  const otherDay = kakaoOtherDayV229185(rows);
  if (otherDay) {
    const past = kakaoGuardShiftDateV229120(today, 3);
    return { kind: "date", text: `날짜가 둘(‘${otherDay}’ 과 그 앞)로 읽혀서 저장하지 않았어요.\n맞는 날짜 하나만 적어 다시 보내 주세요.\n${past.month}월 ${past.day}일 택시 12800원`, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  if (kakaoDoubleCountV229185(text, rows)) return { kind: "total_items", text: "총액과 내역이 함께 적혀 있어서 저장하지 않았어요.\n총액 하나만 보내거나 내역만 보내 주세요.\n예: 마트 43500원", quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  const lost = kakaoLostAmountV229185(rows, text);
  if (lost) {
    const line = kakaoSplitLineV229185(rows, lost.parts, today), splitExample = line || "영화 15000원, 팝콘 7000원";
    return { kind: "lost_amount", text: `${lost.parts ? `‘${lost.memo}’ 의 ${numberWithCommas(lost.amount)}원` : `${numberWithCommas(lost.amount)}원`}을 따로 읽지 못해서 저장하지 않았어요.\n이렇게 나눠 다시 보내 주세요.\n예: ${splitExample}`, quickReplies: line ? [["나눠서 기록", line], ["오늘기록", "오늘기록"]] : KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  const number = kakaoNumberReadV229185(text, rows);
  if (number) return { kind: "number_read", text: `${number}${kakaoEulReulV229185(number)} 금액으로 읽어서 저장하지 않았어요.\n쓴 돈이면 번호를 빼고 내용과 금액만 보내 주세요.\n예: 커피 4500원`, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  const far = kakaoFarDayV229185(text, rows, today);
  if (far) {
    const day = `${far.month}월 ${far.day}일`, short = far.oneLine && far.next.length <= 60;
    const said = /월/.test(far.typed) ? `‘${day}’` : `‘${far.typed}’(${day})`; // 적은 글자(‘1/2’)를 보여 어느 말을 묻는지 알게 한다.
    const farNextExample = short ? far.next : `내년 ${day} 숙소 150000원`, farPastExample = short ? far.past : `올해 ${day} 숙소 150000원`;
    return { kind: "far_date", text: `${said}이 내년인지 올해(${far.year}년)인지 몰라서 저장하지 않았어요.\n‘내년’ 이나 ‘올해’ 를 붙여 다시 보내 주세요.\n예: ${farNextExample}\n예: ${farPastExample}`, quickReplies: short ? [[`내년 ${day}`, far.next], [`올해 ${day}`, far.past]] : KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  const nth = kakaoNthWeekV229185(text);
  if (nth) {
    const past = kakaoGuardShiftDateV229120(today, 3);
    return { kind: "date", text: `‘${nth}’이 며칠인지 읽지 못해서 저장하지 않았어요.\n날짜를 이렇게 적어 다시 보내 주세요.\n${past.month}월 ${past.day}일 택시 12800원`, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  const source = (row) => (typeof row?.raw_text === "string" ? row.raw_text : rows.length === 1 ? text : "");
  if (rows.some((row) => kakaoManCommaAmountV229182(source(row))) || kakaoCommaAfterManV229185(text, rows)) return kakaoCutAmountGuardV229181(text);
  if (!typed && rows.some((row) => row.type === "expense" && kakaoMoneyBackV229185(source(row)))) return { ...kakaoGuardTypeConflictReplyV229126(text, rows), kind: "money_back" };
  if (!typed && rows.some((row) => kakaoNotYetV229185(source(row), String(row.transaction_date || "") > today))) return { kind: "not_yet", text: "쓰거나 받은 돈이 아닌 말로 보여서 저장하지 않았어요.\n" + KAKAO_GUARD_NOT_RECORD_LINES_V229168, quickReplies: KAKAO_GUARD_BROWSE_V229168 };
  return null;
}
function kakaoRecordGuardV229120(utterance, parsedList, today = formatDate(nowKstDate()), probe = null) {
  const rows = Array.isArray(parsedList) ? parsedList : [];
  if (!rows.length) return null;
  const text = String(utterance || "");
  // V22.9.168 검토 R1-12: 상한은 라우터와 같은 길이 결정으로 본다(kakaoTooLongV229168 — 여러 줄 글의 머리·봇 부르기를 뗀 길이). 예전 ‘text.length’ 는 라우터가 지나보낸
  // 여러 줄 글(‘기록 ’ + 1,500자)을 1,503자로 재 판정을 건너뛰었다.
  if (kakaoTooLongV229168(text)) return null;
  const notice = kakaoGuardNoticeV229122(text.replace(/\r/g, ""), rows, today);
  if (notice) return notice;
  if (kakaoGuardEditLikeV229120(text, rows)) return { kind: "edit", ...kakaoChangeRequestPartsV229185(text) };
  const notRecord = kakaoGuardNotRecordV229120(text, rows, today);
  const browse = [["오늘기록", "오늘기록"], ["이번달요약", "이번달요약"]];
  if (notRecord === "question") {
    return { kind: "question", text: "묻는 말로 보여서 기록하지 않았어요.\n쓴 돈을 적으려면 ‘커피 4500원’처럼 보내 주세요.\n내역은 아래 ‘오늘기록’·‘이번달요약’으로 볼 수 있어요.", quickReplies: browse };
  }
  const dateWord = kakaoGuardDateLeftV229120(text, rows, today);
  if (dateWord) {
    const past = kakaoGuardShiftDateV229120(today, 3);
    return { kind: "date", text: `날짜로 보이는 ‘${dateWord}’ 부분을 읽지 못해서 저장하지 않았어요. 이대로면 날짜가 틀리게 저장돼요.\n날짜를 이렇게 적어 다시 보내 주세요.\n${past.month}월 ${past.day}일 택시 12800원\n어제 커피 4500원`, quickReplies: [["오늘기록", "오늘기록"]] };
  }
  const future = kakaoGuardFutureBareDayV229120(text, rows, today);
  if (future) {
    const prevMonth = future.month === 1 ? 12 : future.month - 1;
    // 지난달에 없는 날(10월의 ‘31일’ → 9월 31일)은 예문이 통하지 않으므로 지난달 마지막 날로 적는다.
    const prevDay = Math.min(future.day, new Date(Date.UTC(future.year, future.month - 1, 0)).getUTCDate());
    return { kind: "future", text: `‘${future.day}일’이 이번 달 ${future.day}일(${future.month}월 ${future.day}일, 아직 오지 않은 날)로 읽혀서 저장하지 않았어요.\n지난달이면 달을 붙여 다시 보내 주세요.\n${prevMonth}월 ${prevDay}일 미용실 30000원\n앞으로 낼 돈을 미리 적는 거면 ‘${future.month}월 ${future.day}일 미용실 30000원’처럼 보내 주세요.`, quickReplies: [["오늘기록", "오늘기록"]] };
  }
  const fraction = kakaoGuardFractionDateV229131(text, rows);
  if (fraction) {
    const { raw, lineIndex, month, day } = fraction;
    const count = rows.length === 1 ? "아직 저장하지 않았어요." : rows.length + "건 모두 저장하지 않았어요.";
    const date = month + "월 " + day + "일";
    // 글자 단위로 줄인다(독립 검토 7: 첫 작업본은 코드 단위로 잘라 이모지가 반으로 남았다).
    const question = (lineIndex + 1) + "번째 줄 ‘" + Array.from(raw.trim()).slice(0, 90).join("") + "’의 " + fraction.text + "은 분량인가요, 날짜인가요?";
    const lines = text.split(/\r?\n/);
    const reply = [count, question];
    const quickReplies = [];
    // V22.9.141: 고친 문장은 해석기가 같은 금액·건수·수입/지출로 읽을 때만 제안한다. 단추(한 줄 글일 때만)는 1:1 에서 고친 문장을 그대로 보내고,
    // 단톡방에서는 단추가 이름만 보내므로 보낼 글이 14자를 넘으면 빠진다(kakaoGroupChoiceButtons — 글의 제안 문장은 남는다). 대화 상태는 두지 않는다.
    const token = new RegExp("(^|[^0-9])(" + fraction.text + ")\\s+(?=\\S)");
    const quantity = raw.replace(token, (_, prefix) => prefix + day + "분의 " + month + " ");
    const datedWith = (word) => raw.replace(token, (_, prefix) => prefix + word + date + " ");
    const dated = datedWith(kakaoFarDayV229185(datedWith(""), rows, today) ? "올해 " : ""); // V22.9.185: 곧 다시 올 날이면 그대로 보냈을 때 내년인지 또 묻게 된다 — 읽은 해를 적어 준다.
    for (const [label, corrected] of [["분량으로 기록", quantity], ["날짜로 기록", dated]]) {
      if (corrected === raw || raw.split(fraction.text).length !== 2) continue;
      const candidate = lines.map((line, index) => index === lineIndex ? corrected : line).join("\n");
      const parsed = parseMultipleTransactions(candidate, {});
      if (parsed.length !== rows.length || parsed.some((row, i) => row.amount !== rows[i].amount || row.type !== rows[i].type) || kakaoGuardFractionDateV229131(candidate, parsed)) continue;
      if (label === "분량으로 기록" && lines.length > 1 && (rows.length !== lines.length || parsed.some((row, i) => i !== lineIndex && row.transaction_date !== rows[i].transaction_date))) continue;
      if (label === "날짜로 기록" && parsed.some((row, i) => row.transaction_date !== rows[i].transaction_date)) continue;
      if (lines.length === 1 && candidate.length <= KAKAO_QR_MESSAGE_MAX_V229127) quickReplies.push([label, candidate]);
      if (corrected.length <= 90) reply.push((label === "분량으로 기록" ? "분량이면 " : "날짜면 ") + "‘" + corrected.trim() + "’");
    }
    if (reply.length === 2) reply.push("분량은 ‘" + day + "분의 " + month + "’으로, 날짜는 ‘" + date + "’로 적어 주세요.");
    reply.push(lines.length > 1 ? "해당 줄만 고친 뒤 전체 내용을 다시 보내 주세요." : "원하는 문장을 보내 주세요.");
    return { kind: "fraction_date", text: reply.join("\n"), quickReplies };
  }
  if (notRecord === "plan" || notRecord === "hearsay") {
    const why = notRecord === "plan" ? "앞으로의 계획·목표로 보여서" : "다른 사람에게 들은 말로 보여서";
    return { kind: notRecord, text: `${why} 기록하지 않았어요.\n이미 쓰거나 받은 돈이면 ‘커피 4500원’처럼 보내 주세요.\n미리 적어 둘 거면 ‘내일 관리비 187000원’처럼 날짜를 붙여 주세요.`, quickReplies: browse };
  }
  // V22.9.153: 새 판정(카드 끝 번호·하지 않은 말·날짜 말 둘·하려던 금액·횟수·할인 전 가격)은 예전 판정이 모두 받지 않은 말에만 쓴다(예전 되묻기 답은 그대로).
  // V22.9.159: 내 계좌 사이 이체·받은 돈 방향·한글 금액 띄어쓰기(kakaoGuardNewV229159)는 그 앞 판정이 모두 받지 않은 말에만 쓴다.
  // V22.9.164: 대출 이자 수입·남이 사 준 것·여러 줄 날짜(kakaoGuardNewV229164)도 그 앞 판정이 모두 받지 않은 말에만 쓴다.
  // V22.9.165: 띄어 쓴 건물 번호·남이 낸 돈의 남은 꼴(kakaoGuardNewV229165)도 그 앞 판정이 모두 받지 않은 말에만 쓴다.
  // V22.9.166: 낱말 조각과 섞인 맨 금액 조각(kakaoGuardNewV229166)도 그 앞 판정이 모두 받지 않은 말에만 쓴다.
  // V22.9.167: 점으로 쓴 날짜·앞 숫자 이름·결제수단 조각(kakaoGuardNewV229167)도 그 앞 판정이 모두 받지 않은 말에만 쓴다.
  // V22.9.168 T3: 결제가 되지 않았다는 말·기록하지 말라는 말·예시·사려는 말·앞날의 쓸 예정(kakaoGuardNewV229168)도 그 앞 판정이 모두 받지 않은 말에만 쓴다.
  // V22.9.176: 빌린 돈·남이 갚은(갚을) 돈(kakaoGuardNewV229176)도 그 앞 판정이 모두 받지 않은 말에만 쓴다.
  // V22.9.185: 고치려는 말·번호를 읽은 금액·돌아온 돈(kakaoGuardNewV229185)도 그 앞 판정이 모두 받지 않은 말에만 쓴다.
  return kakaoGuardHeadLineV229141(text, rows, today) || kakaoGuardMoreV229126(text, rows) || kakaoGuardNewV229153(text, rows, today) || kakaoGuardNewV229159(text, rows, probe)
    || kakaoGuardNewV229164(text, rows, today) || kakaoGuardNewV229165(text, rows) || kakaoGuardNewV229166(text, rows, today) || kakaoGuardNewV229167(text, rows, today)
    || kakaoGuardNewV229168(text, rows, today) || kakaoGuardNewV229176(text, rows) || kakaoGuardNewV229185(text, rows, today) || kakaoGuardAsWonV229186(text, rows, today, probe)
    || kakaoGuardTwoDigitV229187(text, rows) || kakaoGuardPaybackNotYetV229187(text, rows);
}
// V22.9.187: ‘페이백 만원’·‘캐시백 천원’·‘페이백이만원’ 을 읽게 되면서, 앞 판이 금액이 없다고 답하던 ‘캐시백 만원 취소’·‘미지급 캐시백 만원’·‘페이백 만원 받으려고 50000원 결제’ 의 페이백까지 수입으로 저장된다.
// 이 판이 새로 읽는 꼴(‘만원·천원·십만원’ 과 붙여 쓴 ‘이만원·오천원’)은 받은 것이 글에서 분명할 때만 저장하고, 아니면 받은 돈인지 알 수 없다고 묻는다. 모르는 말을 막는 것이 아니라 아는 말만 지나가게 한다 —
//  · 앞: 때·‘받은’·결제수단과 은행·산 것(분류를 아는 말)·앞 기록을 이은 말뿐이다(‘어제 카카오페이 캐시백 만원’). ‘미지급’·‘취소된’·‘아직 못 받은’·‘내일’ 은 묻는다.
//  · 뒤: 거기서 마디가 끝나거나 받은 말(받음·들어옴·적립 …)로 끝난다. 한 마디에 다른 금액이 이어지면 받은 말·이음말을 뗀 첫 낱말이 분류를 아는 이름이고 그 기록의 구분도 맞을 때만 두 건이다
//    (‘페이백 만원 커피 4500원’·‘캐시백 만원 월급 200만원’). ‘캐시백 만원 받음 커피 4500원’ 은 ‘받음’ 이 커피에 붙어 커피 값이 수입이 되고(앞 판부터의 읽기), ‘기부’ 는 캐시백을 기부한 말일 수 있어 묻는다.
//  · 옆 마디(해석기가 나누는 자리 그대로 — 쉼표·줄·빗금·가운뎃점·‘그리고·또·랑·하고’): 금액이 없는 마디는 앞이면 앞의 말, 뒤면 받은 말뿐이다(‘캐시백 만원, 취소’·‘캐시백만원 / 취소’ 는 묻는다).
//    금액이 있는 다음 마디가 이 돈을 두고 하는 말로 시작하거나(‘캐시백 만원, 받으려고 50000원 결제’) 금액이 있는 앞 마디가 조건으로 끝나도(‘50000원 결제하면, 캐시백 만원’) 묻는다.
// ‘페이백 10000원 취소’·‘페이백 이만원 취소’ 는 앞 판 그대로다.
const KAKAO_PAYBACK_NEW_V229187 = /(?:페이백|캐시백)(?:\s*[십백천만]|[일이삼사오육칠팔구])$/; // 금액의 첫 글자까지 잘라 본다
const KAKAO_PAYBACK_LEAD_V229187 = new RegExp("^(?:오늘|어제|그제|그저께|엊그제|방금|아까|드디어|(?:이번|지난|저번)(?:달|주)?|달|주|\\d{1,2}월(?:\\d{1,2}일)?|\\d{1,2}[일번]?|\\d{1,2}\\/\\d{1,2}|[월화수목금토일]요일|(?:돌려|환급)?받은|들어온|(?:입금|적립|환급)된"
  + "|냄|씀|먹음|먹고|사고|쓰고|내고|(?:결제|계산|구매|주문)(?:함|하고|했는데)?|(?:[가-힣A-Za-z]{0,8}(?:카드|페이|은행|뱅크|통장|계좌)|현금|네이버|토스|카카오|쿠팡)(?:에서|으로|로)?)$");
const KAKAO_PAYBACK_GOT_WORDS_V229187 = "^[\\s(]*(?:[이을은는도]\\s)?(?:(?:정도|쯤|가량|오늘|어제|그제|방금|아까|드디어|이제|잘|\\d{1,2}(?:\\/|월\\s?)\\d{1,2}일?)\\s?)*"
  + "(?:(?:[가-힣A-Za-z]{0,8}(?:카드|페이|은행|뱅크|통장|계좌)|현금|네이버|토스|카카오|쿠팡)(?:으로|로|에서|에)?\\s?){0,2}"
  + "(?:(?:돌려\\s?)?받(?:음|았(?:음|다|어|네|지|어요|네요|습니다)?|은\\s?[거것돈])|들어(?:옴|왔(?:음|다|어|네|지|어요|네요|습니다)?|온\\s?[거것돈])|수입"
  + "|(?:입금|적립|환급|당첨|완료|성공|지급(?=\\s?[됨됐받완]))(?:\\s?(?:됨|됐(?:음|다|어|네|어요|네요|습니다)?|받음|완료))?"
  + "|(?:됐|쌓였|나왔|챙겼|생겼)(?:음|다|어|네|어요)?|됨|쌓임|나옴|챙김|생김)?";
const KAKAO_PAYBACK_GOT_V229187 = new RegExp(`${KAKAO_PAYBACK_GOT_WORDS_V229187}[^가-힣A-Za-z0-9?]*이?$`); // 끝의 ‘이’ 는 ‘만원이랑 …’ 에서 나뉜 조사다
const KAKAO_PAYBACK_THEN_V229187 = new RegExp(`${KAKAO_PAYBACK_GOT_WORDS_V229187}(?:받고|받아서|이랑|하고)?[^가-힣A-Za-z0-9?]+`);
// 다음 마디의 첫머리가 앞의 페이백을 두고 하는 말인가. 물건 이름의 첫 글자와 겹치지 않게 적는다(‘받침대’·‘쓰레기봉투’·‘빼빼로’·‘신청비’·‘사용료’·‘행사비’·‘대상포진’·‘준비물’).
const KAKAO_PAYBACK_BACK_V229187 = new RegExp("^[^가-힣A-Za-z0-9]*(?:받(?!침|아쓰)|들어[오온올옴왔]|돌려|(?:안|못|덜)\\s?[받들됨입쓰]|미(?:지급|수령|입금|적립|확인)|아직|취소|철회|예정|보류|누락|소멸|만료|신청(?!비|료|서)|대기(?:중|\\s)|요청|확인(?!서)|지급|(?:입금|적립|환급)\\s?(?:예정|취소|대기|전|안|못|될|되면)|반납|반환|환수|회수|차감|제외|적용"
  + "|조건|(?:이벤트|행사)(?!비)|한도|최대|까지|이상|대상(?!포진)|가능|불가|실패|거절|거부|없|아[님니닌]|날[아렸]|놓[쳤친치]|사용(?!료)|쓰(?:려|고|기로|면|자)|쓸|썼|써서|빼[고면야서]|뺀|빠[진짐지졌]|위[해한]|때문|대신|준[다대단\\s]|줄\\s|줬|주[려기면]|생[기길]|나오면|나올|되면|될)");
// 금액이 있는 앞 마디가 조건으로 끝나는가(‘50000원 쓰면,’·‘5만원 이상 결제시,’).
const KAKAO_PAYBACK_IF_V229187 = /(?:[하쓰내사되으]면|(?:결제|구매|주문|이용|가입|충전|사용)\s?시|이상|조건|[을할쓸낼살]\s?때)[^가-힣A-Za-z0-9]*$/;
function kakaoPaybackKindV229187(word = "", type = "expense") {
  const category = inferCategoryFromMemoV229162(word, type, word) || "기타";
  return !/^(?:기타|환급)/.test(category);
}
function kakaoPaybackLeadV229187(said = "") {
  return normalizeText(said.replace(/[^가-힣A-Za-z0-9/]+/g, " ")).split(" ").every((word) => !word || KAKAO_PAYBACK_LEAD_V229187.test(word) || kakaoPaybackKindV229187(word));
}
// 페이백 금액 바로 뒤부터 다음 금액(또는 마디 끝)까지의 말로 받은 것이 분명한가. next 는 다음 금액이 만든 기록이다(없으면 이 마디에 다른 금액이 없다).
function kakaoPaybackGotV229187(said = "", next = undefined) {
  if (next === undefined) return KAKAO_PAYBACK_GOT_V229187.test(said);
  const words = `${normalizeText(said)} `, then = KAKAO_PAYBACK_THEN_V229187.exec(words), [bought] = words.slice(then ? then[0].length : 0).split(" ");
  return !!bought && bought !== "기부" && !!next && kakaoPaybackKindV229187(bought, next.type);
}
// 마디에 든 금액들. ‘캐시백 만 오천원 받음’ 은 띄어 쓴 한 금액이라 이어지는 수까지를 한 금액으로 본다(‘캐시백 만 이마트 30000원’ 의 ‘이’ 는 수가 아니다).
function kakaoPaybackSpansV229187(said = "") {
  const spans = [];
  for (const { raw, amount, start, end } of moneyTokenSpans(said)) {
    if (spans.length && start < spans.at(-1).end) { spans.at(-1).amount += amount; continue; }
    spans.push({ amount, start, end: end + (/원$/.test(raw) ? 0 : (/^(?:\s?[\d일이삼사오육칠팔구십백천만])+(?:\s?원|(?![가-힣]))/.exec(said.slice(end)) || [""])[0].length) });
  }
  return spans;
}
function kakaoGuardPaybackNotYetV229187(text, rows) {
  if (!rows.some((row) => row.type === "income")) return null;
  // 이어진 빈칸은 해석기처럼 하나로 줄이고 나눈다 — 마디 나누는 정규식은 빈칸이 길면 자리마다 다시 훑어 길이의 제곱으로 느려진다.
  const parts = foldInputWidth(text).replace(/[^\S\n]+/g, " ").split(KAKAO_CLAUSE_SEPARATOR_V229165).filter((said) => /[가-힣A-Za-z0-9?]/.test(said)).map((said) => ({ said, spans: kakaoPaybackSpansV229187(said) }));
  const spans = parts.flatMap((part) => part.spans), read = kakaoRowsBySpanV229187(rows, spans);
  let asked = false;
  for (const [index, { said, spans: here }] of parts.entries()) for (const [at, span] of here.entries()) {
    if (!KAKAO_PAYBACK_NEW_V229187.test(said.slice(0, span.start + 1))) continue;
    const before = parts[index - 1], after = parts[index + 1], next = here[at + 1];
    asked ||= !kakaoPaybackLeadV229187(said.slice(at ? here[at - 1].end : 0, span.start).replace(/^\s?원/, "").replace(/(?:페이백|캐시백)\s*$/, ""))
      || !kakaoPaybackGotV229187(said.slice(span.end, next ? next.start : said.length), next && read[spans.indexOf(next)])
      || (!!before && (before.spans.length ? KAKAO_PAYBACK_IF_V229187.test(before.said) : !kakaoPaybackLeadV229187(before.said)))
      || (!!after && (after.spans.length ? KAKAO_PAYBACK_BACK_V229187.test(after.said) : !KAKAO_PAYBACK_GOT_V229187.test(after.said)));
  }
  if (!asked) return null;
  return { kind: "payback_not_yet", text: "페이백·캐시백을 받은 것인지 알 수 없어서 저장하지 않았어요.\n이미 쓰거나 받은 돈만 한 건씩 보내 주세요.\n예: 페이백 10000원", quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
}
// V22.9.187: ‘커피 45’·‘50’ 처럼 원·만·천 없이 두 자리 수만 적은 지출 한 건은 한 자리 수(감사 N11 — 해석기의 amount_unit_required)와 같은 글로 묻는다. 4,500원을 줄여 쓴 것인지 잘못 누른 것인지 알 수 없다.
// 위 판정이 모두 받지 않은 말에만 쓴다(‘대기번호 23’·‘향수 89 달러’·‘포인트 적립 커피 20’ 은 그 까닭을 말하는 앞 판의 답 그대로). ‘커피 45원’·수입(‘용돈 50’)·여러 건을 한 번에 적은 글과,
// 실제로 두 자리인 작은 값(V22.9.126 의 봉투값·이자 — ‘편의점 봉투 50’·금액부터 적은 ‘50 봉투값’)은 그대로 저장한다.
function kakaoGuardTwoDigitV229187(text, rows) {
  const amount = Math.round(Number(rows[0]?.amount));
  if (rows.length !== 1 || rows[0].type !== "expense" || amount < 10 || amount > 99) return null;
  const source = foldInputWidth(text), spans = moneyTokenSpans(source);
  if (spans.length !== 1 || !/^\d{2}$/.test(spans[0].raw) || [source.slice(0, spans[0].start), String(rows[0].memo || "")].some((said) => KAKAO_GUARD_SMALL_FEE_V229126.test(said))) return null;
  return { kind: "small_amount", text: `금액이 ${amount}원으로 읽혀 저장하지 않았어요. 정말 ${amount}원이면 "${amount}원"처럼 원을 붙여 다시 보내 주세요.`, quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
}
// V22.9.186 K2: V22.9.185 부터 해석기는 끝말이 붙은 수(‘43500쯤’·‘5000임’·‘9000요’)에 ‘원’ 을 끼워 읽는데, 위 판정들은 받은 글(‘원’ 이 없는 글)만 보아 ‘원’ 으로 적으면 되묻던 말을 저장했다 —
// ‘마트 43500쯤 (과일 20000, 고기 23500)’ 이 합계까지 세 건, ‘알바비가 300000쯤 들어와서 치킨 20000’ 의 받은 돈이 지출, ‘방금 거 5000쯤’ 이 새 기록이었다. 끝말을 ‘원’ 으로 바꾼 글로 한 번 더 본다.
// 끼운 것이 없는 글(‘5만원쯤’ 처럼 ‘원’ 이 있는 글 포함)은 앞 판 그대로다. 고치는 명령·예산 명령 꼴이면 그 일을 하지 않고 저장하지 않았다고만 답한다(명령을 넓혀 읽지 않는다).
// 읽은 금액이 하나라도 다르면(‘점심 8702임, 커피 3000임’·‘4500쯤 커피 3000쯤 빵’ 은 앞 금액이 말없이 빠지고, ‘5000원짜리 커피 4500임’ 은 두 건이 됐다) 금액을 원 단위로 적어 달라고 한다.
const KAKAO_LOOSE_TAIL_V229186 = "(?:이?요|이?에요|예요|입니다|임|쯤|정도|가량)";
// ‘말고·아니고’ 앞의 어림 금액은 해석기가 끼우지 않는다(‘15000쯤 말고 9000원’ — 앞 판이 맞게 저장하던 말). 뒤의 금액에도 ‘원’ 이 없으면 앞 판들이 묻던 말이라 여기서는 끼워 본다. 이음말이 붙은 것(‘15000임이랑’)도 같다. ‘1인 15000쯤에 4명 60000쯤’ 의 앞은 값이라 두고 총액 하나로 읽는다.
const KAKAO_LOOSE_BEFORE_V229186 = new RegExp(`(\\d)${KAKAO_LOOSE_TAIL_V229186}(?=\\s?(?:말[고구]|아니|아닙|아냐|대신|빼고|제외|제하고|중에서?\\s|중\\s|가운데)|(?:에서|이?랑|하고|과|와)\\s|에\\s(?!\\d)|이야)`, "g");
const KAKAO_LOOSE_END_V229186 = new RegExp(`(\\d)원${KAKAO_LOOSE_TAIL_V229186}(?![가-힣A-Za-z0-9])`, "g");
// 들어온 돈의 이름에 조사가 붙으면(‘급여가 2000000쯤 나옴’·‘보너스가 50000쯤 생겨서’) 해석기가 지출로 읽는다 — 앞 판들은 ‘원’ 이 없어 저장하지 않던 말이라 어느 쪽인지 묻는다. ‘입금돼서·생겨서’ 는 이름을 보지 않는다.
const KAKAO_LOOSE_CAME_V229186 = /(?:(?:급여|월급|주급|일당|알바비|수당|보너스|상여금?|성과급|인센티브|용돈|세뱃돈|환[급불]금?|배당금?|지원금|장려금|보조금|장학금|상금|당첨금|연금|퇴직금|보험금|캐시백|페이백|이자|정산금?|판매금|부업비|외주비|강의료|원고료|곗돈|리워드)(?:을|를|이|가|은|는|도)?\s?)?(\d[\d,]*)원\s?(나[와왔옴]|생[겨겼김]|받[아았은고음]|입금\s?[돼되됐됨])/g;
const KAKAO_NUMBERED_TAIL_V229186 = new RegExp(`(?:(?<=(?:^|\\s)\\d{1,3}\\s?번)[은을])?\\s${KAKAO_LOOSE_TAIL_V229186}(?:이?요|입니다|이에요|예요)?$`);
const kakaoWonCountV229186 = (value) => value.split("원").length;
function kakaoGuardAsWonV229186(text, rows, today, probe = null) {
  if (!/\d(?:이?[요에예]|입|임|씀|썼|냄|냈|나|쯤|정|가)/.test(text)) return null;
  const folded = foldInputWidth(text), count = kakaoWonCountV229186(folded), cut = { kind: "amount_cut", text: KAKAO_CUT_AMOUNT_TEXT_V229181 };
  if (count <= kakaoWonCountV229186(text)) return null;
  if (kakaoWonCountV229186(foldInputWidth(text, false, true)) > count) return cut;
  const won = folded.replace(KAKAO_LOOSE_BEFORE_V229186, "$1원").replace(KAKAO_LOOSE_END_V229186, "$1원").replace(/(\d원)(?:씀|썼(?:어요?|음|다|습니다)|냄|냈(?:어요?|음|다|습니다)|나옴|나왔(?:어요?|음|다|습니다))(?=\s?[(:])/g, "$1").replace(/(\d원)(?=[씀썼냄냈]|나[옴왔])/g, "$1 "); // ‘마트 43500씀 (과일 20000, 고기 23500)’ 은 총액과 내역이다
  const command = kakaoCommandGuardV229181(won).kind;
  if (command) return { kind: "command", text: kakaoCommandGuardTextV229181(command), quickReplies: kakaoCommandGuardQuickRepliesV229181(command) };
  const again = parseMultipleTransactions(won, {});
  // ‘3번 버스 1500쯤’·‘7번가피자 18000임’ 은 ‘원’ 으로 적은 것처럼 기록이고, ‘1번 12000정도’ 는 번호로 고치는 말이다.
  if ((kakaoRecordChangeCommandV229126(won) && !isStrongKakaoTransactionInput(won, again)) || looksLikeKakaoChangeRequest(kakaoEditInputTextV4(won))) return { kind: "edit", ...kakaoChangeRequestPartsV229185(won) };
  if (again.blocked?.message === "transaction_type_confirmation_required") return kakaoGuardTypeConflictReplyV229126(text, rows, "plain");
  for (const m of won.matchAll(KAKAO_LOOSE_CAME_V229186)) {
    if ((/^\d/.test(m[0]) && !/^[입생]/.test(m[2])) || !rows.some((row) => row.type === "expense" && Math.round(Number(row.amount) || 0) === Number(m[1].replace(/,/g, "")))) continue;
    return kakaoGuardTypeConflictReplyV229126(text, rows, "plain");
  }
  // ‘알바비 80000쯤 들어옴 점심 9000쯤’ 의 점심처럼, 따로 적으면 지출인데 앞의 받은 말 때문에 수입이 된 기록이 있으면 묻는다.
  if (again.some((row, i) => i > 0 && row.type === "income" && parseMultipleTransactions(`${row.memo} ${Math.round(Number(row.amount) || 0)}원`, {})[0]?.type === "expense")) return kakaoGuardTypeConflictReplyV229126(text, rows, "plain");
  const asked = kakaoRecordGuardV229120(won, again, today, probe), read = (list) => list.map((row) => `${row.type} ${Math.round(Number(row.amount) || 0)}`).sort().join();
  return asked || (read(again) !== read(rows) ? cut : null);
}

// V22.9.141 (V140:P-5 — 운영자 2026-11-22 ‘추천대로’): 여러 줄 글의 첫 줄이 금액 없는 머리말이면, 그 줄의 날짜 말·받은 돈 말을 해석기가 쓰지 않았는지 본다.
// 합성 문장 1,985개 대조에서 V22.9.139 가 틀리게 저장한 꼴: ‘지난주 금욜에 ⏎ 영화 14000 ⏎ 팝콘 7500’·‘ㅋㅋ 다들 정산 ㄱㄱ 나 어제 쓴거 ⏎ …’ → 오늘로,
// ‘총무라 회비 걷은거 정리 ⏎ 지수 3만 ⏎ …’ → 지출로. 날짜 말로 시작하는 머리말(‘어제 ⏎ …’·‘지난 금요일 ⏎ …’·‘11월 20일 ⏎ …’)은 해석기가 이미 그 날로 읽는다.
// 넓히지 않는다(날짜·구분을 읽어 저장하지 않고 묻기만 한다). 첫 줄만 본다 — 끝 줄의 ‘어제보다 많이 씀’ 같은 혼잣말은 기록의 날짜가 아니다.
// 금액 없는 줄이 하나라도 있으면 묶음 전체를 묻던 Codex 초안(바르게 저장되던 21문장을 막았다)과 달리, 머리말의 말과 기록이 어긋날 때만 묻는다.
const KAKAO_GUARD_HEAD_DAY_V229141 = /(?<![가-힣])(어젯밤|어제|엊저녁|그저께|그제|엊그저께|엊그제|그끄저께|그끄제|지난\s?주말|저번\s?주말|지난\s?주|저번\s?주|지난\s?달|저번\s?달|[월화수목금토일](?:요일|욜))(?!\s?(?:보다|만큼|처럼|이랑|랑|하고|과|와|는|도)(?![가-힣]))/;
const KAKAO_GUARD_HEAD_DAY_BACK_V229141 = { 어젯밤: 1, 어제: 1, 엊저녁: 1, 그저께: 2, 그제: 2, 그끄저께: 3, 그끄제: 3 };
// 되풀이 말(‘매주 금요일 모임’·‘금요일마다’)은 그날 하루가 아니다 — 묻지 않는다(예전처럼 저장).
const KAKAO_GUARD_HEAD_RECUR_V229141 = /(?<![가-힣])매(?:주말?|달|월|일|년)|마다(?![가-힣])/;
const KAKAO_GUARD_HEAD_INCOME_V229141 = /(?:돈|용돈|월급|급여|회비|곗돈|모임비|참가비|정산금?|보너스|상여금?|성과급|이자|환불|환급|축의금|세뱃돈)\s?(?:을|를|이|가|은|는|도)?\s?(?:받(?:은|았|음|아|고)|걷(?:은|었|음|어|고)|들어(?:온|왔|옴))|입금\s?(?:됨|됐|된|완료|내역)/;
// 받은 돈으로 산 말이 함께 있으면(‘용돈 받은 걸로 산 거 ⏎ 책 15000’) 기록은 쓴 돈이다 — 묻지 않는다.
const KAKAO_GUARD_HEAD_SPENT_V229141 = /(?:으로|로)\s?(?:산|샀|사서|사고|쓴|썼|씀|결제|구매)|(?<![가-힣])(?:산|샀|쓴|썼)\s?(?:거|것|걸|게)/;
// 받은 돈 말이 있어도 그 돈으로 쓴 이야기일 수 있다(독립 검토 4: ‘회비 걷은 돈으로 ⏎ 간식 23000’·‘월급 받은 기념 플렉스 ⏎ 운동화 89000 ⏎ 치킨 20000’·
// ‘용돈 받아서 ⏎ 책 15000’·‘월급 들어옴 ㅎㅎ ⏎ 치킨 20000’ 을 막았다). 그래서 기록이 모두 해석기의 기본 분류(‘기타지출’ — 사람 이름처럼 낱말 표에 없는 말:
// ‘지수 3만’·‘엄마 50000’·‘당근 15000’)일 때, 또는 첫 줄이 받은 돈의 목록을 가리킬 때(‘회비 걷은거 정리’·‘환불 받은 거’·‘입금된 거’·‘입금 내역’ — 뒤에
// ‘로’ 가 붙으면 그 돈으로 쓴 말이다)만 묻는다. 기록 분류는 가계부의 분류 표가 아니라 기본 낱말 규칙으로 정한 것이다(skill-handler 의 parseMultipleTransactions).
const KAKAO_GUARD_HEAD_INCOME_LIST_V229141 = /(?:받은|걷은|들어온|입금된)\s?(?:거|것|걸|내역|목록|명단|정리)(?!\s?(?:으로|로))|입금\s?내역/;
const KAKAO_GUARD_DEFAULT_EXPENSE_CATEGORIES_V229141 = new Set(["", "기타", "기타지출"]);
// 첫 줄이 구분 낱말 하나뿐이면(‘수입’) 해석기는 그 줄을 쓰지 않는다 — 그 아래 기록에 지출이 하나라도 있으면 묻는다.
// 아래에 ‘지출’ 줄이 따로 있으면(‘수입 ⏎ 월급 3000000 ⏎ 지출 ⏎ 점심 9000’) 그 줄 앞의 기록만 본다(독립 검토 4: 바르게 읽은 이 글을 막았다).
const KAKAO_GUARD_HEAD_INCOME_ONLY_V229141 = /^(?:수입|수입\s?내역|받은\s?돈)\s?[:：]?$/;
const KAKAO_GUARD_HEAD_EXPENSE_ONLY_V229141 = /^(?:지출|지출\s?내역|쓴\s?돈)\s?[:：]?$/;
// ‘지난달’ 바로 뒤가 다달이 내는 돈이면(‘지난달 관리비 ⏎ 관리비 187000’·‘지난달 카드값 ⏎ …’) 그 달 몫을 오늘 낸 것이다 — 날짜를 묻지 않는다(독립 검토 5).
const KAKAO_GUARD_HEAD_BILL_V229141 = /(?:지난|저번)\s?달\s?(?:치\s?)?(?:관리비|카드\s?(?:값|대금|비)|월세|공과금|통신비|(?:휴대폰|핸드폰|폰)\s?(?:요금|비)|전기\s?(?:세|요금)|가스\s?(?:비|요금)|수도\s?(?:세|요금)|보험료|학원비|월급|급여|용돈|회비)/;
// 머리말의 날짜 말을 하루로 풀 수 있으면 그날(YYYY-MM-DD), 없으면 "". 어제·그제·그끄제는 그 날, 요일 말(‘금욜’ 은 ‘금요일’ 로 바꿔)은
// 해석기의 요일 규칙(resolveWeekdayPhrase — ‘지난주 금요일’ = 지난주의 금요일, ‘금요일’ = 오늘을 포함해 가장 가까운 지난 금요일)으로 푼 오늘까지의 날.
// 지난주·지난 주말·지난달·엊그제는 하루로 정할 수 없어 "" — 답은 날짜 대신 ‘○월 ○일’ 자리만 보인다.
// (판 의식 중 고침: 첫 작업본은 이런 말에 ‘오늘−3일’ 을 예문 날짜로 보여, 예문을 그대로 보내면 틀린 날에 저장될 수 있었다.)
function kakaoGuardHeadExactDateV229141(head, word, today) {
  const [y, m, d] = String(today).split("-").map(Number);
  const back = KAKAO_GUARD_HEAD_DAY_BACK_V229141[word];
  if (back) return new Date(Date.UTC(y, m - 1, d - back)).toISOString().slice(0, 10);
  const weekday = String(head).replace(/([월화수목금토일])욜/g, "$1요일");
  if (!/[월화수목금토일]요일/.test(weekday)) return "";
  const resolved = String(resolveWeekdayPhrase(weekday, new Date(y, m - 1, d, 12, 0, 0)) || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(resolved) && resolved <= String(today) ? resolved : "";
}
function kakaoGuardHeadLineV229141(text, rows, today) {
  const lines = String(text || "").replace(/\r/g, "").split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const head = kakaoGuardNormV229120(lines[0]);
  if (!head || KAKAO_GUARD_HAS_MONEY_V229120.test(head)) return null;
  const chars = Array.from(lines[0]);
  const shown = chars.length > 40 ? chars.slice(0, 40).join("") + "…" : lines[0];
  const count = rows.length === 1 ? "기록이" : `기록 ${rows.length}건이 모두`;
  const firstItem = Array.from(String(rows[0]?.raw_text || "").trim()).slice(0, 40).join("");
  const day = KAKAO_GUARD_HEAD_DAY_V229141.exec(head);
  if (day && !KAKAO_GUARD_HEAD_RECUR_V229141.test(head) && !KAKAO_GUARD_HEAD_BILL_V229141.test(head) && rows.every((row) => row.transaction_date === today && !extractLeadingDateHint(String(row.raw_text || "").trim()))) {
    const [, m, d] = String(today).split("-").map(Number);
    const exact = kakaoGuardHeadExactDateV229141(head, day[1], today);
    // 요일 말이 오늘이면(금요일에 보낸 ‘금욜 장보기 ⏎ …’) 기록의 날짜(오늘)와 맞다 — 묻지 않는다.
    if (exact !== today) {
      const [, em, ed] = exact.split("-").map(Number);
      const weekday = exact ? "일월화수목금토"[new Date(`${exact}T00:00:00Z`).getUTCDay()] : "";
      return { kind: "head_date", text: [
        `첫 줄 ‘${shown}’에 날짜로 보이는 말(‘${day[1]}’)이 있는데 ${count} 오늘(${m}월 ${d}일)로 읽혀서 저장하지 않았어요.`,
        ...(exact ? [`그날(${em}월 ${ed}일 ${weekday}요일) 쓴 거면 첫 줄에 날짜만 적어 다시 보내 주세요.`, `${em}월 ${ed}일`, ...(firstItem ? [firstItem] : [])]
          : ["그날 쓴 거면 첫 줄에 그날 날짜만 ‘○월 ○일’ 처럼 적어 다시 보내 주세요."]),
        "오늘 쓴 거면 첫 줄을 빼고 보내 주세요.",
      ].join("\n"), quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
    }
  }
  const incomeOnly = KAKAO_GUARD_HEAD_INCOME_ONLY_V229141.test(head);
  // ‘지출’ 줄이 아래에 있으면 그 줄 앞(수입 쪽)의 줄로 저장된 기록만 본다. 기록의 원문이 그 줄과 같을 때만 수입 쪽으로 센다.
  const expenseAt = incomeOnly ? lines.findIndex((line, index) => index > 0 && KAKAO_GUARD_HEAD_EXPENSE_ONLY_V229141.test(kakaoGuardNormV229120(line))) : -1;
  const incomeSide = expenseAt > 0 ? new Set(lines.slice(1, expenseAt).map((line) => kakaoGuardNormV229120(line))) : null;
  const incomeRows = incomeSide ? rows.filter((row) => incomeSide.has(kakaoGuardNormV229120(String(row.raw_text || "")))) : rows;
  const namesOnly = rows.every((row) => KAKAO_GUARD_DEFAULT_EXPENSE_CATEGORIES_V229141.has(String(row.category || "").trim()));
  if ((incomeOnly && incomeRows.some((row) => row.type === "expense")) || (!incomeOnly && KAKAO_GUARD_HEAD_INCOME_V229141.test(head) && !KAKAO_GUARD_HEAD_SPENT_V229141.test(head) && rows.every((row) => row.type === "expense") && (namesOnly || KAKAO_GUARD_HEAD_INCOME_LIST_V229141.test(head)))) {
    const spent = incomeSide ? "그 아래 ‘지출’ 줄 앞의 기록이 지출로" : rows.every((row) => row.type === "expense") ? `${count} 지출로` : "기록에 지출이 섞여";
    const sample = incomeSide ? Array.from(String(incomeRows.find((row) => row.type === "expense")?.raw_text || "").trim()).slice(0, 40).join("") : firstItem;
    return { kind: "head_income", text: [
      `첫 줄 ‘${shown}’에 받은 돈으로 보이는 말이 있는데 ${spent} 읽혀서 저장하지 않았어요.`,
      "받은 돈이면 줄마다 앞에 ‘수입’을 붙여 다시 보내 주세요.",
      ...(sample ? [`수입 ${sample}`] : []),
      "쓴 돈이면 첫 줄을 빼고 보내 주세요.",
    ].join("\n"), quickReplies: KAKAO_GUARD_ONE_REPLY_V229126 };
  }
  return null;
}
// 열린 수정 세션을 끝내고 기록 경로로 넘어온 말이 안전망에 걸리면 ‘새 기록으로 처리했어요’ 대신 ‘수정은 끝냈어요’ 로 알린다.
// V22.9.153(Codex 검토 P2): 저장하지 않고 되묻는 답이므로 만든 곳에서 관제 결과를 되묻기(clarify)로 적는다(runtime/ops-telemetry.js record_guard — 앞 판들은 글로 읽어
// 안전망 답 대부분을 ok 로 셌다). env 를 넘기지 않는 늦은 답(kakaoDeferredReply)은 응답 결과가 늘 deferred 다.
function kakaoRecordGuardReplyV229120(guard, sessionNotice = "", env = null) {
  const notice = String(sessionNotice || "").replace("수정은 끝내고, 보낸 내용을 새 기록으로 처리했어요.", "수정은 끝냈어요.");
  // V22.9.188: 외화 한 줄이 켜져 있으면 외화로 막은 답도 읽는 꼴을 알리는 같은 글이다(늦은 답은 env 가 없어 예전 글).
  const fxAsk = !!env && guard.kind === "currency" && kakaoFxOnV229188(env);
  const text = `${notice}${fxAsk ? KAKAO_FX_ASK_TEXT_V229188 : guard.text}`;
  if (env) markKakaoNluOutcomeV229148(env, fxAsk ? "fx_ask" : "record_guard", text);
  return kakaoText(text, guard.quickReplies);
}
// @build:exports-start
export {
  KAKAO_TOO_LONG_TEXT_V229168, armKakaoRepeatGuard, buildKakaoSkillTestPayload,
  checkKakaoRepeatGuard, clearKakaoInFlight, isKakaoFirstRecordInput, isKakaoQaPayload,
  isStrongKakaoTransactionInput, kakaoCancelNoticeTextV229167, kakaoChangeRequestReply,
  kakaoCutAmountGuardV229181, kakaoCutAmountV229181, kakaoDeferredReply,
  kakaoDotQuantityAskTextV229167, kakaoForeignAmountWordV229164, kakaoGuardFutureBareDayV229120,
  kakaoInvalidDateTextV229181, kakaoInvalidDateV229181, kakaoManCommaAmountV229182,
  kakaoNoRecordGuardV229168, kakaoQaRequestAllowed, kakaoRecordCheckReply,
  kakaoRecordGuardReplyV229120, kakaoRecordGuardV229120, kakaoRepeatGuardCandidateV229164,
  kakaoRepeatGuardText, kakaoTooLongV229168, looksLikeKakaoChangeRequest,
  looksLikeKakaoEditCommandV4, normalizeKakaoSkillResponse, optionalWithin, stripKakaoBotMention,
  stripLeadingCommand,
};
// @build:exports-end
