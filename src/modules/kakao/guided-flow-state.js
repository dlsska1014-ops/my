// @build:imports-start
import { KAKAO_REPRESENTATIVE_COMMANDS } from "../public/site-config.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeObject } from "../admin/backup-compare.js";
import {
  detectKakaoNaturalIntent, isCommandMenuCommand, isHouseholdSwitchCommand,
} from "./intent-nlu.js";
import { dedupeQuickReplies } from "./response-builders.js";
import {
  isKakaoDailyListCommand, isKakaoEditGuideCommand, isKakaoTransactionSpenderChangeCommand,
  parseKakaoDeleteCommandV4, parseKakaoRestoreCommandV4,
} from "./edit-session-v4.js";
import { looksLikeKakaoEditCommandV4 } from "./request-guards.js";
import {
  isKakaoCreateConfirmNo, isKakaoCreateConfirmYes, isKakaoCreateKindOptionsRequest,
  isKakaoPeriodRecordAskV229159, isKakaoPlainYesV229181, isKakaoReservedCreateFlowReply,
  parseBareInviteCode, parseKakaoCreateKind, parseKakaoSummaryRange,
  plausibleHouseholdNameAtKindStep, sanitizeHouseholdNameInput,
} from "./household-budget-commands.js";
import { parseKakaoSeparatePurchaseCommand } from "./separate-purchase.js";
import { getKakaoBotGroupKey } from "./group-links-first-record.js";
import { stableShortHash } from "./identity-chat-first.js";
import { supabase } from "../data/supabase-client.js";
import {
  isBudgetCommand, isGroupLinkInfoCommand, isHelpCommand, isInputExampleCommand, isInviteCommand,
  isKakaoBudgetLeftAskV229159, isLinkCommand, isRecentCommand, isSettlementCommand,
  isSummaryCommand, isUndoCommand, parseGroupBindCommand, parseJoinCode,
} from "./simple-commands.js";
import {
  isKakaoBulkButtonWordV229173, isKakaoRangeSettleWordV229178, isKakaoSettleBulkCommandV229173,
  isKakaoSettleBulkOverEditV229173,
} from "./settle-commands-v229173.js";
import { isKakaoStopTalkV229185 } from "./plain-talk-v229185.js";
import { normalizeText, parseAmountValue } from "../nlu/amount-parser.js";
// @build:imports-end

// -----------------------------------------------------------------------------
// V21.5 guided onboarding / budget setup / date summary
// OpenBuilder routes only; Worker owns the flow and accountbook_settings stores state.
// -----------------------------------------------------------------------------
function isKakaoStartCommand(text = "") {
  return detectKakaoNaturalIntent(text).intent === "START" || /^(시작|시작하기|처음|처음사용|처음 사용|가계부 시작|가계부시작|온보딩)$/i.test(normalizeText(text));
}

function isKakaoCreateFlowCommand(text = "") {
  return detectKakaoNaturalIntent(text).intent === "HOUSEHOLD_CREATE" || /^(새가계부만들기|새 가계부 만들기|가계부만들기|가계부 만들기|새장부만들기|새 장부 만들기)$/i.test(normalizeText(text));
}

function isKakaoJoinFlowCommand(text = "") {
  return detectKakaoNaturalIntent(text).intent === "HOUSEHOLD_JOIN" || /^(초대코드로참여|초대코드로 참여|초대코드 참여|가계부참여|가계부 참여|참여하기)$/i.test(normalizeText(text));
}

function isKakaoBudgetSetupCommand(text = "") {
  return /^(예산설정|예산 설정|예산변경|예산 변경|예산수정|예산 수정|예산바꾸기|예산 바꾸기|예산잡기|예산 잡기|카테고리예산설정|카테고리 예산 설정|카테고리예산변경|카테고리 예산 변경|월예산설정|월 예산 설정|월예산변경|월 예산 변경)$/i.test(normalizeText(text));
}

// V22.9.152: 이름 명령 꼴인데 이름 자리가 명령의 일부뿐인 말(‘내 이름 바꿀래’)도 이름 바꾸기 명령이다 — 이름을 묻는다(matchMemberAliasCommandV229152).
function isKakaoMemberAliasCommand(text = "") {
  const t = normalizeText(text);
  const nlu = detectKakaoNaturalIntent(t);
  return nlu.intent === "MEMBER_ALIAS_CHANGE" || matchMemberAliasCommandV229152(t).fragment ||/^(내이름설정|내 이름 설정|내이름수정|내 이름 수정|내이름변경|내 이름 변경|내이름바꾸기|내 이름 바꾸기|사용자이름설정|사용자 이름 설정|사용자이름수정|사용자 이름 수정|사용자이름변경|사용자 이름 변경|닉네임|닉네임설정|닉네임 설정|닉네임수정|닉네임 수정|닉네임변경|닉네임 변경|닉네임바꾸기|닉네임 바꾸기|별명|별명설정|별명 설정|별명수정|별명 수정|별명변경|별명 변경|표시명|표시명설정|표시명 설정|표시명수정|표시명 수정|표시명변경|표시명 변경|프로필이름변경|프로필 이름 변경)$/i.test(t);
}

// V22.9.152: 이름 자리에 온 말이 이름이 아니라 명령의 일부(‘바꿔줘’·‘변경해줘’·‘설정해주세요’·‘바꿀래’·‘뭐야’)인지. 예전에는 낱말 여섯을 그대로만
// 견줘 ‘내 이름 바꿔줘’ 가 이름 ‘바꿔줘’ 로 저장됐다(‘변경해줘’·‘바꿀래’ 도). 이름의 첫머리로 드문 동사 꼴만 보고, ‘수정’ 처럼 이름일 수도 있는 말은
// 그 낱말 하나일 때만 명령으로 본다(‘수정이’ 는 이름).
function isMemberAliasCommandFragmentV229152(value = "") {
  const t = String(value || "").normalize("NFKC").replace(/\s+/g, "");
  if (!t) return true;
  if (/^(?:설정|수정|변경|바꾸기|등록|입력|정정|확인|보기|해줘|해주세요|다시|새로|지금|이름|내이름|닉네임|별명|표시명)$/.test(t)) return true;
  // V22.9.152 검토: ‘부탁해요’ 같은 부탁 말도 명령의 일부다(‘이름 변경 부탁해요’ 가 이름 ‘부탁해요’ 로 저장됐다). ‘해주’ 는 그 낱말만이면 이름이다 —
  // ‘해주세요’·‘해 주실래요’ 처럼 뒤가 붙은 꼴만 명령으로 본다(예전에는 ‘해주’ 로 시작하면 모두 거절해 단계형 답 ‘해주’ 를 받지 못했다).
  // V22.9.152 재검토: ‘해주십시오’·‘정해주세요’·‘정해 줘’ 도 부탁 말이다(이름 ‘해주십시오’·‘정해주세요’ 로 저장됐다). ‘정해’ 로 시작하는 이름(‘정해인’)은
  // 그대로 두고 ‘정해’ 뒤에 ‘줘·주…’ 가 붙은 꼴만 본다.
  return /^(?:(?:설정|수정|변경|등록|입력|정정)(?:해|할|하|합|함|돼|되)|바꿔|바꿀|바꾸|바꾼|바꿉|바뀌|고쳐|고칠|고치|해줘|해주(?:세요|실|시|십|라|어|면|고)|정해(?:줘|주(?:세요|실|시|십|라|어|면|고)?$)|해봐|할래|알려|보여|뭐|무엇|어떻게|부탁)/.test(t);
}

// V22.9.152: 이름 명령의 끝말 — ‘바꿔줘’·‘변경해 줘’·‘설정해주세요’·‘바꿀래’·‘로 해줘’. 예전에는 ‘바꿔’·‘해줘’ 같은 몇 꼴만 받아 ‘내 이름 민지로
// 바꿔줘’·‘이름 민지로 바꿔줘’ 를 읽지 못하고 이름을 다시 묻거나 못 알아들었다.
const MEMBER_ALIAS_VERB_V229152 = String.raw`(?:(?:설정|수정|변경|등록)\s*(?:해|하기|할래|합니다)?|바꿔|바꾸기|바꿀래|바꿉니다|고쳐|해)(?:\s*(?:줘요|줘|주세요|줄래요|줄래|봐|요))?`;
const MEMBER_ALIAS_NAME_V229152 = String.raw`([가-힣A-Za-z0-9._-]{2,30}?)`;
// V22.9.152 재검토: 붙여 쓴 끝말 중 이름의 끝으로 읽힐 일이 없는 꼴(‘바꿔줘’·‘변경해줘’·‘설정해 주세요’·‘바꿀래’) — ‘내 이름 민지바꿔줘’ 가 이름 ‘민지바꿔줘’
// 로 저장됐다(검토 고침이 끝말을 띄어 쓴 경우로만 좁힌 뒤). 짧은 ‘해’·‘해줘’ 는 붙여 쓰면 이름의 끝일 수 있어(‘은해’) 여기에 넣지 않는다.
const MEMBER_ALIAS_ATTACHED_VERB_V229152 = String.raw`(?:바꿔|바꾸기|바꿀래|바꿉니다|고쳐|(?:설정|수정|변경|등록)(?:해|하기|할래|합니다))(?:\s*(?:줘요|줘|주세요|줄래요|줄래|봐|요))?`;
const MEMBER_ALIAS_PATTERNS_V229152 = Object.freeze([
  // V22.9.152 검토: 끝말은 ‘으로·로’ 뒤나 띄어 쓴 경우만 끝말이다 — 붙여 쓴 ‘해’ 를 떼면 ‘내 이름 송은해’ 가 ‘송은’ 이 됐다(단계형 답과 같은 규칙).
  new RegExp(String.raw`^(?:내\s*)?(?:닉네임|별명|표시명|이름)\s*(?:을|를)?\s*${MEMBER_ALIAS_NAME_V229152}(?:\s*(?:으로|로)\s*|\s+)${MEMBER_ALIAS_VERB_V229152}$`, "i"),
  new RegExp(String.raw`^(?:내\s*)?(?:닉네임|별명|표시명|이름)\s*(?:을|를)?\s*${MEMBER_ALIAS_NAME_V229152}${MEMBER_ALIAS_ATTACHED_VERB_V229152}$`, "i"),
  /^(?:닉네임|별명|표시명|내\s*이름|이름)\s*(?:을|를)?\s*(?:설정|수정|변경|바꾸기)?\s+([가-힣A-Za-z0-9._-]{2,30})$/i,
  new RegExp(String.raw`^${MEMBER_ALIAS_NAME_V229152}\s*(?:으로|로)\s*(?:닉네임|별명|표시명|내\s*이름|이름)\s*(?:을|를)?\s*${MEMBER_ALIAS_VERB_V229152}$`, "i"),
  /^(?:나를|저를|나는|저는)\s*([가-힣A-Za-z0-9._-]{2,30}?)\s*(?:이라고|라고|으로|로)\s*(?:불러|불러줘|표시해|표시해줘|해줘|해주세요)$/i,
  // ‘내 이름은 민지야’ 의 ‘야’·‘예요’·‘입니다’ 는 이름이 아니다(‘은·는’ 이 있을 때만 — ‘소야’ 처럼 두 글자 이름은 아래 꼴이 그대로 받는다).
  /^(?:가계부에서\s*)?(?:내\s*)?(?:이름|닉네임|별명|표시명)\s*(?:은|는)\s*([가-힣A-Za-z0-9._-]{2,30}?)\s*(?:이에요|이예요|예요|에요|입니다|이야|야|임)$/i,
  /^(?:가계부에서\s*)?(?:내\s*)?(?:이름|닉네임|별명|표시명)(?:은|는)?\s*([가-힣A-Za-z0-9._-]{2,30})$/i,
  /^(?:가계부에서\s*)?([가-힣A-Za-z0-9._-]{2,30}?)\s*(?:으로|로)\s*(?:보이게|표시|저장|불러)(?:해줘|해주세요|해)?$/i,
]);

// V22.9.152 검토: 이름 자리가 없는 이름 바꾸기 말(‘이름을 바꿔 주세요’·‘이름 좀 바꿔줘’·‘이름 변경 어떻게 해’) — 위 꼴로 이름을 찾지 못했을 때 문장 전체로
// 보고 이름을 묻는다(예전에는 ‘무슨 뜻인지 이해하지 못했어요’ 였다). 숫자가 든 말(‘이름 수정 3번’)은 아니다.
const MEMBER_ALIAS_REQUEST_ONLY_V229152 = /^(?:내\s*)?(?:닉네임|별명|표시명|이름)\s*(?:을|를)?\s*(?:좀\s*)?(?:바꿔|바꾸|바꿀|변경|수정|설정|고쳐|고치|정해|다시\s*정)[가-힣\s]*$/;

// V22.9.152: 이름 명령으로 읽은 결과 — alias(정할 이름)이거나, 이름 명령 꼴인데 이름 자리가 명령의 일부뿐이면 fragment(이름을 물어야 한다).
function matchMemberAliasCommandV229152(text = "") {
  const t = normalizeText(text);
  let fragment = false;
  for (const re of MEMBER_ALIAS_PATTERNS_V229152) {
    const m = t.match(re);
    if (!m) continue;
    let alias = String(m[1] || "").trim();
    // V22.9.152 검토: ‘내 이름 알파예요’ 의 ‘예요’·‘입니다’ 도 이름이 아니다(단계형 답과 같게 — 두 글자 이상 남을 때만).
    // 재검토: 끝말을 먼저 떼고 20자로 자른다 — 거꾸로 하면 19자 이름 뒤에 ‘입’ 이 남았다(‘…s입니다’ → ‘…s입’).
    const polite = alias.match(/^(.{2,}?)(?:이에요|이예요|예요|에요|입니다)$/);
    if (polite) alias = polite[1];
    alias = alias.slice(0, 20);
    if (alias && !isMemberAliasCommandFragmentV229152(alias)) return { alias, fragment: false };
    fragment = true;
  }
  return { alias: "", fragment: fragment || MEMBER_ALIAS_REQUEST_ONLY_V229152.test(t) };
}

function parseDirectMemberAliasCommand(text = "") {
  return matchMemberAliasCommandV229152(text).alias;
}

// V22.9.152: 이름을 묻는 단계의 답에서 이름만 꺼낸다 — 명령째 보낸 답(‘내 이름 민지로 바꿔줘’)은 그 안의 이름, ‘민지로 바꿔줘’ 처럼 끝말이 붙은
// 답은 끝말 앞의 이름이다(끝말은 ‘으로·로’ 뒤나 띄어 쓴 경우만 — ‘은해’ 처럼 ‘해’ 로 끝나는 이름을 자르지 않는다). 예전에는 답 전체를 이름으로 저장했다.
function parseMemberAliasAnswerV229152(text = "") {
  const direct = parseDirectMemberAliasCommand(text);
  if (direct) return direct;
  const t = normalizeText(text).replace(/^(?:내\s*이름|이름)(?:(?:을|를|은|는)\s+|\s*)/, "").trim();
  const m = t.match(new RegExp(String.raw`^([가-힣A-Za-z0-9._-]{2,30}?)\s*(?:(?:으로|로)\s*|\s+)${MEMBER_ALIAS_VERB_V229152}$`, "i"));
  if (m) return m[1].trim().slice(0, 20);
  // ‘민지예요’·‘준호입니다’·‘도윤이에요’ 의 끝말도 이름이 아니다(두 글자 이상 남을 때만 — ‘야’·‘임’ 으로 끝나는 이름은 그대로 둔다).
  const polite = t.match(/^(.{2,30}?)\s*(?:이에요|이예요|예요|에요|입니다)$/);
  return (polite ? polite[1] : t).trim().slice(0, 20);
}

function isKakaoFlowCancelCommand(text = "") {
  return detectKakaoNaturalIntent(text).intent === "CANCEL" || /^(취소|그만|중단|처음으로|메뉴로)$/i.test(normalizeText(text));
}

function isExplicitKakaoFlowCancelCommandV2254(text = "") {
  return /^(취소|그만|중단|처음으로|메뉴로)$/i.test(normalizeText(text)) || isKakaoStopTalkV229185(text); // V22.9.185 N25: 취소하는 말 한 벌
}

function isKakaoGuidedCommand(text = "") {
  const t = normalizeText(text);
  return isKakaoStartCommand(t) || isKakaoCreateFlowCommand(t) || isKakaoJoinFlowCommand(t) ||
    isKakaoBudgetSetupCommand(t) || isKakaoMemberAliasCommand(t) || isKakaoFlowCancelCommand(t) ||
    /^(가족 생활비|부부 커플|모임 회비|여행 경비|직접 입력|전체 월 예산|카테고리별 예산|지난달 예산 복사|설정하기|다시 입력|다른 카테고리|예산 현황 보기|첫 기록 남기기|단톡방 연결|단톡방 연결하기)$/.test(t) ||
    /^\d+(?:\.\d+)?\s*(?:억원|억|만원|만|천원|천|백만원|백만|원)$/.test(t) ||
    /^[일이삼사오육칠팔구십백천만억한두세네다섯여섯일곱여덟아홉]+\s*(?:원|만원|천원)$/.test(t);
}

function kakaoStartQuickReplies(hasHousehold = false) {
  if (!hasHousehold) return dedupeQuickReplies([
    ["기록방법", "기록방법"],
    ["가계부만들기", "가계부만들기"],
    ["초대코드참여", "초대코드참여"],
    ["도움말 보기", "도움말 보기"],
  ]);
  return dedupeQuickReplies([
    ["기록방법", "기록방법"],
    ["예산설정", "예산설정"],
    ["이번달요약", "이번달요약"],
    ["단톡방연결", "단톡방연결"],
    ["이름설정", "이름설정"],
  ]);
}

function kakaoCreateKindQuickReplies() {
  return dedupeQuickReplies([
    ["가족 생활비", "가족 생활비"],
    ["부부 커플", "부부 커플"],
    ["모임 회비", "모임 회비"],
    ["여행 경비", "여행 경비"],
    ["직접 입력", "직접 입력"],
    ["취소", "취소"],
  ]);
}

function kakaoBudgetRootQuickReplies() {
  return dedupeQuickReplies([
    ["전체 월 예산", "전체 월 예산"],
    ["카테고리별 예산", "카테고리별 예산"],
    ["지난달 예산 복사", "지난달 예산 복사"],
    ["남은예산", "남은예산"],
    ["취소", "취소"],
  ]);
}

function kakaoBudgetCategoryQuickReplies() {
  return dedupeQuickReplies([
    ["외식", "외식"],
    ["교통", "교통"],
    ["생활용품", "생활용품"],
    ["직접 입력", "직접 입력"],
    ["취소", "취소"],
  ]);
}

// V22.9.181 R3: 금액 단추는 이 단계에서만 뜻이 있는 말을 보낸다(budget-buttons-v229181.js) — 예전 ‘30만원’ 은 단계가 끝난 뒤 누르면 지출이 됐다.
function kakaoBudgetAmountQuickReplies() {
  return dedupeQuickReplies([
    ["예산 금액 30만원", "예산 금액 30만원"],
    ["예산 금액 50만원", "예산 금액 50만원"],
    ["예산 금액 100만원", "예산 금액 100만원"],
    ["직접 입력", "직접 입력"],
    ["취소", "취소"],
  ]);
}

const KAKAO_FLOW_STEPS_V2254 = Object.freeze({
  create_household: Object.freeze(["kind", "name", "confirm_name"]),
  join_household: Object.freeze(["code"]),
  household_choice: Object.freeze(["choose", "confirm_bind"]),
  budget_setup: Object.freeze(["root", "category", "category_custom", "amount", "confirm"]),
  member_alias: Object.freeze(["name"]),
  // V22.9.173: 이 달 지출을 정산 완료로 표시할지·지출자를 한꺼번에 바꿀지 되묻는 중(kakao/settle-commands-v229173.js).
  settle_month: Object.freeze(["confirm"]),
  bulk_payer: Object.freeze(["confirm"]),
});

function normalizeKakaoFlowStateV2254(value = null) {
  const obj = safeObject(value);
  const flow = String(obj.flow || "").trim();
  const step = String(obj.step || "").trim();
  if (!flow || !KAKAO_FLOW_STEPS_V2254[flow]?.includes(step)) return null;
  const expiresAt = Number(obj.expires_at || 0);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
  return {
    flow,
    step,
    data: safeObject(obj.data),
    attempts: Math.max(0, Math.min(5, Number(obj.attempts || 0))),
    expires_at: expiresAt,
    state_version: "v2254",
  };
}

function isKakaoTopLevelCommandV2254(text = "") {
  const t = normalizeText(text);
  return !!parseKakaoSeparatePurchaseCommand(t) || isKakaoStartCommand(t) || isCommandMenuCommand(t) || isHelpCommand(t) ||
    isKakaoCreateFlowCommand(t) || isKakaoJoinFlowCommand(t) || isHouseholdSwitchCommand(t) ||
    isKakaoBudgetSetupCommand(t) || isBudgetCommand(t) || isSummaryCommand(t) ||
    !!parseKakaoSummaryRange(t) || isRecentCommand(t) || isSettlementCommand(t) ||
    isInviteCommand(t) || isGroupLinkInfoCommand(t) || !!parseGroupBindCommand(t) ||
    isInputExampleCommand(t) || isKakaoMemberAliasCommand(t) || isKakaoEditGuideCommand(t) ||
    isKakaoTransactionSpenderChangeCommand(t) || isUndoCommand(t) || isLinkCommand(t) || isKakaoDailyListCommand(t) || isKakaoSettleBulkCommandV229173(t) || isKakaoBulkButtonWordV229173(t) ||
    isKakaoRangeSettleWordV229178(text); // V22.9.178: 기간 정산 말은 물결표를 지우기 전의 글로 본다
}

function isExplicitKakaoTopLevelCommandV2254(text = "") {
  const t = normalizeText(text).trim();
  const compact = t.replace(/\s+/g, "");
  if (!t) return false;
  if (parseKakaoSeparatePurchaseCommand(t)) return true;
  if (KAKAO_REPRESENTATIVE_COMMANDS.some((item) => normalizeText(item.messageText || item.command).replace(/\s+/g, "") === compact)) return true;
  // V22.9.182(Codex 재검토 P1-1): 달을 적은 ‘12월 남은예산’ 도 ‘남은예산’ 처럼 열린 단계를 끊고 그 달을 보인다 — 예산 복사의 결과를 모를 때의 단추(guided-flows.js)가 보내는 말이라, 끊지 않으면
  // 예산 설정 첫 단계가 ‘아래 버튼 중 하나를 눌러 주세요’ 로 받아 확인할 수 없다.
  if (/^(?:\/?)(시작하기|처음사용|온보딩|메뉴|전체메뉴|명령어|도움말|새가계부만들기|가계부만들기|초대코드로참여|가계부참여|단톡방연결|단톡방연결상태|기록방법|입력예시|오늘기록보기|오늘기록|최근기록|예산설정|(?:(?:1[0-2]|0?[1-9])월)?남은예산|이번달요약|요약|정산|가계부전환|초대코드|내이름설정|닉네임설정|수정가이드)$/.test(compact)) return true;
  if (/^(?:단톡방\s*연결|가계부\s*참여)\s+[A-Z0-9]{5,12}$/i.test(t)) return true;
  // V22.9.79: ‘어제 기록 보기’·‘7월 3일 기록 보기’도 ‘오늘기록’처럼 열려 있던 단계 흐름을 끊고 목록으로 답한다. 조회 전용도 이 목록을 볼 수 있게
  // 되면서(skill-handler), 남아 있던 이름 입력 흐름이 이 말을 입력값으로 삼키지 않도록 하는 쪽이다.
  if (isKakaoDailyListCommand(t)) return true;
  // V22.9.173: 정산 완료·미정산 내역·지출자 한꺼번에 바꾸기·되돌리기와 그 확인 단추(‘11월 7건 표시하기’)도 열려 있던 단계의 값(가계부 이름·분류·내 이름)이 아니다.
  if (isKakaoSettleBulkCommandV229173(t) || isKakaoBulkButtonWordV229173(t)) return true;
  // V22.9.178: 기간 정산 말(‘정산 12/20~12/22’)과 그 승인 단추도 같다. normalizeText 가 물결표를 지우므로 다듬기 전의 글로 본다(예전에는 가계부 이름 단계가 그 말을 이름으로 받았다).
  if (isKakaoRangeSettleWordV229178(text)) return true;
  if (/^(?:\d{1,2}\s*번|방금|아까|최근|마지막).*(?:수정|변경|바꿔|고쳐|삭제|지워|지출자|결제자|수입자)/.test(t)) return true;
  if (/^(?:수정|삭제|복구)\s*\d{1,2}\s*번/.test(t)) return true;
  if (/^(?:취소|수정취소|선택취소|방금삭제|입력취소|삭제확인|삭제 확인)$/.test(t)) return true;
  return false;
}

function isKakaoFlowLocalReplyV2254(state = null, text = "") {
  if (!state?.flow) return false;
  // V22.9.178: 기간 정산 말·그 승인 단추는 어느 단계의 값도 아니다(아래 판정은 물결표를 지운 글을 본다 — 이름 단계는 그 글을 이름으로 받는다).
  if (isKakaoRangeSettleWordV229178(text)) return false;
  const t = normalizeText(text).trim();
  if (isKakaoFlowCancelCommand(t)) return !isKakaoSettleBulkOverEditV229173(t); // V22.9.173: ‘정산 완료 취소’ 는 이 단계의 취소가 아니라 정산 말이다(열린 수정 창과 같은 규칙).
  if (state.flow === "create_household") {
    if (state.step === "kind") return !!parseKakaoCreateKind(t) || isKakaoCreateKindOptionsRequest(t) || !!plausibleHouseholdNameAtKindStep(t);
    if (state.step === "name") return /^(종류 다시 선택|종류 선택|다시 선택)$/.test(t) || !!sanitizeHouseholdNameInput(t);
    if (state.step === "confirm_name") return isKakaoCreateConfirmYes(t) || isKakaoCreateConfirmNo(t) || /^(종류 다시 선택|종류 선택|다시 선택)$/.test(t) || !!sanitizeHouseholdNameInput(t);
  }
  if (state.flow === "join_household") return !!parseBareInviteCode(t) || !!parseJoinCode(t);
  if (state.flow === "household_choice") {
    if (state.step === "confirm_bind") return isKakaoPlainYesV229181(t) || isKakaoCreateConfirmNo(t) || /^(연결하기|연결)$/i.test(t);
    if (isExplicitKakaoTopLevelCommandV2254(t)) return false;
    return /^(?:가계부\s*)?(?:선택\s*)?\d{1,2}(?:번)?$/.test(t) || (t.length >= 2 && t.length <= 40);
  }
  if (state.flow === "budget_setup") {
    if (state.step === "root") return /^(전체 월 예산|카테고리별 예산|지난달 예산 복사)$/.test(t);
    // V22.9.185 N2: 분류를 묻는 두 단계도 명령(‘오늘기록’·‘이번달요약’·‘남은예산’·‘정산’)은 분류 이름으로 보지 않는다. 예전에는 모든 말을 분류로 받아 ‘카테고리를 찾지 못했어요’ 만 답했다.
    // ‘정산’ 은 분류 이름으로도 쓰여 그 단계가 먼저 보고, 그런 분류가 없으면 명령으로 넘긴다(guided-flows.js).
    if (state.step === "category" || state.step === "category_custom") return t === "정산" || !isExplicitKakaoTopLevelCommandV2254(t);
    if (state.step === "amount") return t === "직접 입력" || parseAmountValue(t) > 0;
    if (state.step === "confirm") return /^(설정하기|다시 입력)$/.test(t) || isKakaoPlainYesV229181(t) || isKakaoCreateConfirmNo(t);
  }
  if (state.flow === "member_alias") return !isKakaoTopLevelCommandV2254(t);
  return false;
}

// V22.9.79: 이름 입력 단계에서 ‘오늘 뭐 썼어’·‘이번 달 뭐 썼어’·‘최근 기록 보여줘’ 같은 조회 질문을 이름으로 저장하지 않고 흐름을 끊어 답한다.
// 모든 명령으로 끊으면 ‘정산담당’ 같은 이름이 막히므로 조회 질문 꼴만 좁게 본다. normalizeText 가 물음표를 지우므로 끝 물음표는
// 원문에서 보고, ‘쓴 거’ 꼴은 뒤 경계를 둬 ‘부산거북이’·‘등산거사’ 같은 이름을 막지 않는다.
// 기간 낱말로 시작하는 요약·정산(‘지난달 요약’·‘이번 달 정산’·‘8월 요약’)도 조회다(T-45: 전에는 이름으로 저장됐다). 맨 앞에 붙을 때만 본다.
// V22.9.176(Codex 재검토 P2-④ 의 뒤처리): 달 앞에 연도를 붙인 정산 말(‘2026년 12월 정산’)도 같다 — 혼자 쓰는 방의 정산 글이 달이 바뀐 뒤에 보낼 말로 그 꼴을 안내한다
// (simple-commands.js). 예전에는 ‘12월 정산’ 만 조회로 보고 연도를 붙인 말은 이름으로 저장했다. 연도를 붙인 다른 말(‘2026년 12월 내역’)은 예전 그대로 이름으로 받는다.
function isKakaoReadQuestionV22979(text = "") {
  const raw = String(text || "").trim();
  const t = normalizeText(raw).trim();
  if (!t) return false;
  return /(?:뭐|뭘|얼마나?)\s*(?:썼|샀|나갔|벌었|들어왔)/.test(t) ||
    /(?:쓴|산|나간)\s*(?:거|것|내역)(?:은|는|이|가|을|를|도|만|좀|요|야)?(?=\s|$)/.test(t) ||
    /기록\s*(?:보여|보기|봐|확인|알려)/.test(t) ||
    /^(?:최근|오늘|어제|그제|이번\s*주|이번\s*달|지난\s*주|저번\s*주|지난\s*달|저번\s*달|\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?)\s*(?:기록|내역|지출|수입|요약|정산)/.test(t) || /^\d{4}\s*년\s*\d{1,2}\s*월\s*정산/.test(t) || /[?？]\s*$/.test(raw) ||
    // V22.9.159(Codex 처음 검토 #8): 이 판에 더한 고정 조회 말(‘주간 기록’·‘지난달 목록’·‘잔액’·‘이번 달 얼마 남았어’)도 이름이 아니라 조회다 — 그 명령의 판정을 같이 쓴다.
    isKakaoPeriodRecordAskV229159(raw) || isKakaoBudgetLeftAskV229159(raw);
}

// V22.9.185 N1~N4: 기록 하나를 고치고 지우고 되살리는 말인가. 이름·가계부 이름·초대코드·예산 분류나 금액을 묻는 단계의 값이 아니다 — 예전에는 이름을 묻는 중에 보낸 ‘복구’ 가 내 이름이 되고,
// ‘수정 01번 금액 7000’ 은 앞의 ‘수정’ 이 떼인 채(stripLeadingCommand) 이름 ‘01번 금액 7000’ 이 됐다(가계부 이름도 같다). 앞의 ‘수정’ 은 원문(rawText)으로 본다. 이름으로도 쓰는 말은 아니다:
// ‘수정’·‘지우’·‘수정01’·‘1번 타자’·‘7번국도’ — 고치는 말·칸·값까지 있어야 한다(looksLikeKakaoEditCommandV4).
function isKakaoRowCommandV229185(text = "", rawText = text) {
  const t = normalizeText(text).trim(), raw = normalizeText(rawText).trim();
  if (/^\/?수정\s*\d{1,3}\s*번/.test(raw)) return true;
  if (/^수정\d{1,3}$/.test(t)) return false;
  return !!parseKakaoRestoreCommandV4(t) || !!parseKakaoDeleteCommandV4(t) || looksLikeKakaoEditCommandV4(t);
}

// rawText 는 앞 ‘기록 ’·‘/’를 떼기 전(멘션만 뗀) 원문이다. ‘기록 보여줘’는 떼고 나면 ‘보여줘’만 남아 조회 질문으로 못 본다.
function shouldInterruptKakaoFlowV2254(state = null, text = "", rawText = text) {
  if (state?.flow && isKakaoRowCommandV229185(text, rawText)) return true;
  // V22.9.185 N2: 예산의 첫 물음과 분류를 묻는 단계에서도 조회 질문(‘이번 달 얼마 썼어’)은 고를 값이 아니다(금액 단계는 V22.9.159 부터 수가 없는 말을 넘긴다).
  const asksName = state?.flow === "member_alias" || (state?.flow === "budget_setup" && ["root", "category", "category_custom"].includes(state.step));
  if (asksName && (isKakaoReadQuestionV22979(text) || isKakaoReadQuestionV22979(rawText))) return true;
  return !!state?.flow && isExplicitKakaoTopLevelCommandV2254(text) && !isKakaoFlowLocalReplyV2254(state, text);
}

// 이름 자체의 안전성만 본다. 링크·이메일·전화번호·초대코드 형태·금액만 있는
// 이름을 거른다. 대화 흐름의 모호함(종류 선택지·예약 응답)은 포함하지 않으므로
// 웹 폼과 카카오 양쪽에서 함께 쓸 수 있다.
function isUnsafeHouseholdNameContent(text = "") {
  const t = normalizeText(text).trim();
  if (!t) return true;
  if (/https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/i.test(t)) return true;
  if (/^(?:\+?82[- ]?)?0?1[016789][- ]?\d{3,4}[- ]?\d{4}$/.test(t)) return true;
  if (/^[A-Z0-9]{5,12}$/i.test(t) || /^\d{1,3}(?:,\d{3})*(?:원|만원|만|천원|천)?$/.test(t)) return true;
  if (!/[\p{L}\p{N}]/u.test(t) || /^\d{1,2}\s*번?$/.test(t)) return true;
  if (parseAmountValue(t) > 0 && !/[가-힣A-Za-z]{2,}/.test(t.replace(/[억만천백십원\d,.\s]/g, ""))) return true;
  return false;
}

// V22.9.152 검토: 내 이름(별명) 자리 검사 — 가계부 이름 검사(isUnsafeKakaoNameInputV2254)와 같되 초대코드 꼴만 좁힌다. 가계부 이름은 영문·숫자 5~12자를
// 모두 코드로 보지만 사람 이름은 ‘Alice’·‘Jenny’·‘minji99’ 가 흔하다(바로 저장 길에 이 검사를 넣으며 ‘내 이름 Alice’ 를 다시 묻게 됐다). 이름에서는
// 실제로 만드는 초대코드 꼴(makeInviteCode 의 글자 32개 — I·O·0·1 없음 — 로 된 8자: 대문자로만 썼거나 숫자가 섞였을 때)만 코드로 본다.
const KAKAO_INVITE_CODE_LETTERS_V229152 = /^[A-HJ-NP-Z2-9]{8}$/i;
function looksLikeKakaoInviteCodeV229152(t = "") {
  return KAKAO_INVITE_CODE_LETTERS_V229152.test(t) && (/^[A-Z2-9]+$/.test(t) || /[2-9]/.test(t));
}
// V22.9.152: 가족 방에서 흔한 별명 ‘첫째’·‘둘째’·‘셋째’·‘넷째’·‘다섯째’ 는 가계부 만들기의 종류 고르기 말이라 가계부 이름 검사가 거르지만 사람 이름
// 자리에서는 이름이다 — 앞 판의 바로 바꾸기(‘내 이름 둘째’)는 그대로 저장했으니, 이 판이 바로 바꾸기에 이름 검사를 붙이며 막히지 않게 둘 다 받는다.
const KAKAO_MEMBER_ALIAS_ORDINAL_NAMES_V229152 = new Set(["첫째", "둘째", "셋째", "넷째", "다섯째"]);
function isUnsafeKakaoMemberAliasInputV229152(text = "") {
  const t = normalizeText(text).trim();
  if (KAKAO_MEMBER_ALIAS_ORDINAL_NAMES_V229152.has(t)) return false;
  // V22.9.152 재검토: 숫자와 통화 코드만 붙인 값(‘5000KRW’·‘KRW10000’·‘12.5USD’)은 금액이다 — 아래 영문 이름 예외가 금액 검사를 건너뛰어 이름으로 저장됐다.
  if (/^(?:(?:KRW|USD|JPY|EUR|CNY|GBP|WON)\s*\d[\d,.]*|\d[\d,.]*\s*(?:KRW|USD|JPY|EUR|CNY|GBP|WON))$/i.test(t)) return true;
  if (/^[A-Za-z0-9]{5,12}$/.test(t) && /[A-Za-z]/.test(t) && !looksLikeKakaoInviteCodeV229152(t)) {
    return isExplicitKakaoTopLevelCommandV2254(t) || isKakaoReservedCreateFlowReply(t) || !!parseKakaoCreateKind(t);
  }
  return isUnsafeKakaoNameInputV2254(t);
}

function isUnsafeKakaoNameInputV2254(text = "") {
  const t = normalizeText(text).trim();
  if (!t) return true;
  if (isExplicitKakaoTopLevelCommandV2254(t) || isKakaoReservedCreateFlowReply(t) || parseKakaoCreateKind(t)) return true;
  return isUnsafeHouseholdNameContent(t);
}

function kakaoFlowStateKey(userId = "", payload = {}) {
  const group = getKakaoBotGroupKey(payload) || "direct";
  return `kakao_flow_v215:${String(userId || "anonymous").slice(0, 80)}:${stableShortHash(group)}`;
}

// V22.9.178(Codex 재검토 P1-1): ‘한꺼번에 바꾸기’ 확인(settle-commands-v229173.js)은 쓴 단추 이름을 제 줄(data.words)에 둔다. 다른 단계가 그 줄을 덮거나(‘예산설정’)
// 닫아도(‘취소’·단계 끝) 이름을 맨 위 칸(words)으로 옮겨 남긴다 — 예전에는 그 뒤 다시 물은 확인이 첫 이름을 다시 써, 대화에 남은 앞 카드의 단추가 새 확인을 승인했다.
// 옮길 이름은 이 요청이 읽은 줄의 것이다(getKakaoFlowState). 이름이 없으면(한 번도 묻지 않은 사람) 쓰는 값은 예전 그대로다. 더 부르는 DB 호출은 없다.
const KAKAO_BULK_FLOWS_V229178 = new Set(["settle_month", "bulk_payer"]);
function kakaoFlowWordsCarryV229178(env) {
  const words = env?.__AB_KAKAO_REQUEST?.closedWordsV229173;
  return Array.isArray(words) && words.length ? words.slice(-16) : null;
}
const kakaoFlowClearedValueV229178 = (env) => { const words = kakaoFlowWordsCarryV229178(env); return words ? JSON.stringify({ words }) : "{}"; };

async function getKakaoFlowState(env, userId = "", payload = {}, snapshotRaw = undefined) {
  const raw = snapshotRaw === undefined ? await getSettingValueStrict(env, kakaoFlowStateKey(userId, payload)) : snapshotRaw;
  if (!raw) return null;
  try {
    const obj = typeof raw === "string" ? JSON.parse(raw || "{}") : raw;
    const valid = normalizeKakaoFlowStateV2254(obj);
    // V22.9.173: 닫힌(또는 시간이 지난) ‘한꺼번에 바꾸기’ 확인이 쓴 단추 이름 — 이 요청이 새로 물으면 그 이름을 피한다(settle-commands-v229173.js).
    // V22.9.178(Codex 재검토 P1-1): 열린 줄에서도 읽는다 — 그 확인의 이름(data.words), 다른 단계의 줄이면 그 단계가 옮겨 둔 이름(맨 위 칸 words). 이 요청이 줄을 새로 쓰면
    // 그 이름을 함께 옮긴다(아래 kakaoFlowWordsCarryV229178). 열린 확인은 늦은 답이 결과를 볼 말을 고를 수 있게 따로 적어 둔다.
    if (env?.__AB_KAKAO_REQUEST) {
      const bulk = KAKAO_BULK_FLOWS_V229178.has(String(safeObject(obj).flow || ""));
      env.__AB_KAKAO_REQUEST.closedWordsV229173 = (bulk ? safeObject(safeObject(obj).data).words : undefined) || safeObject(obj).words;
      env.__AB_KAKAO_REQUEST.bulkAskV229178 = valid && bulk ? { flow: valid.flow, month: String(valid.data.month || ""), range: typeof valid.data.range === "string" ? valid.data.range : "" } : null;
    }
    if (!valid) {
      // V22.9.16: 지운 상태는 "{}" 로 남는다. 그것을 다시 "유효하지 않다"고 보고 매 발화마다
      // 또 지우고 있었다 — 한 번이라도 흐름을 탄 사용자는 이후 모든 메시지에 쓰기 한 번씩이
      // 붙었다. 흐름 이름이 남아 있는(만료·손상된) 상태만 지운다. 빈 상태는 그대로 둔다.
      if (String(safeObject(obj).flow || "").trim()) await clearKakaoFlowState(env, userId, payload);
      return null;
    }
    // V22.9.159(Codex 처음 검토 #9): 읽은 그대로의 저장 값을 숨은 칸으로 붙인다 — 저장한 뒤 흐름을 닫을 때 ‘그사이 바뀌지 않았을 때만’ 닫는 데 쓴다
    // (clearKakaoFlowStateIfUnchangedV229159). 열거되지 않아 상태 값·비교에는 나타나지 않는다.
    if (typeof raw === "string") Object.defineProperty(valid, "rawV229159", { value: raw, enumerable: false });
    return valid;
  } catch (err) {
    await clearKakaoFlowState(env, userId, payload);
    return null;
  }
}

async function saveKakaoFlowState(env, userId = "", payload = {}, state = {}) {
  const flow = String(state?.flow || "").trim();
  const step = String(state?.step || "").trim();
  if (!KAKAO_FLOW_STEPS_V2254[flow]?.includes(step)) throw new Error(`invalid_kakao_flow_state:${flow}:${step}`);
  const words = KAKAO_BULK_FLOWS_V229178.has(flow) ? null : kakaoFlowWordsCarryV229178(env);
  const value = {
    flow,
    step,
    data: safeObject(state?.data),
    attempts: Math.max(0, Math.min(5, Number(state?.attempts || 0))),
    state_version: "v2254",
    expires_at: Date.now() + 30 * 60 * 1000,
    ...(words ? { words } : {}),
  };
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: kakaoFlowStateKey(userId, payload), value: JSON.stringify(value) }),
  });
  return value;
}

async function clearKakaoFlowState(env, userId = "", payload = {}) {
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: kakaoFlowStateKey(userId, payload), value: kakaoFlowClearedValueV229178(env) }),
  });
}

// V22.9.159(Codex 처음 검토 #9): 읽었던 흐름 상태(getKakaoFlowState 가 붙인 저장 값)가 그대로일 때만 닫는다 — 저장소의 값이 같을 때만 바꾸는 한 번의 쓰기.
// 그사이 다른 요청이 새 흐름(‘이름설정’ 등)을 열었으면 그 흐름을 지우지 않는다. 읽은 값을 모르면 닫지 않는다. 닫았으면 true.
// V22.9.173: left 는 닫은 줄에 남길 값이다(흐름 이름이 없으면 닫힌 줄로 읽는다 — 기본은 예전 그대로 "{}").
// V22.9.178: 기본값은 이 요청이 읽은 줄의 단추 이름을 남긴 줄이다(없으면 "{}" — kakaoFlowClearedValueV229178).
async function clearKakaoFlowStateIfUnchangedV229159(env, userId = "", payload = {}, state = null, left = undefined) {
  const raw = state && typeof state.rawV229159 === "string" ? state.rawV229159 : "";
  if (!raw) return false;
  const params = new URLSearchParams({ key: `eq.${kakaoFlowStateKey(userId, payload)}`, value: `eq.${raw}` });
  const rows = await supabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value: left === undefined ? kakaoFlowClearedValueV229178(env) : left }) });
  return Array.isArray(rows) && rows.length > 0;
}

// V22.9.159(Codex 재검토 — 예산 단추): 읽었던 흐름 상태가 그대로일 때만 다음 단계로 바꾼다(위와 같은 한 번의 조건부 쓰기). 그사이 다른 요청이 새 흐름
// (‘이름설정’ 등)을 열었으면 덮지 않는다. 읽은 값을 모르면 쓰지 않는다. 바꿨으면 true.
async function saveKakaoFlowStateIfUnchangedV229159(env, userId = "", payload = {}, state = null, next = {}) {
  const raw = state && typeof state.rawV229159 === "string" ? state.rawV229159 : "";
  if (!raw) return false;
  const flow = String(next?.flow || "").trim();
  const step = String(next?.step || "").trim();
  if (!KAKAO_FLOW_STEPS_V2254[flow]?.includes(step)) throw new Error(`invalid_kakao_flow_state:${flow}:${step}`);
  const words = KAKAO_BULK_FLOWS_V229178.has(flow) ? null : kakaoFlowWordsCarryV229178(env);
  const value = { flow, step, data: safeObject(next?.data), attempts: Math.max(0, Math.min(5, Number(next?.attempts || 0))), state_version: "v2254", expires_at: Date.now() + 30 * 60 * 1000, ...(words ? { words } : {}) };
  const params = new URLSearchParams({ key: `eq.${kakaoFlowStateKey(userId, payload)}`, value: `eq.${raw}` });
  const rows = await supabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value: JSON.stringify(value) }) });
  return Array.isArray(rows) && rows.length > 0;
}

// V22.9.181(Codex 재검토 P1-02): 두 상태가 같은 질문인가 — 흐름·단계·값(가계부·달·분류·금액·질문의 표식)이 같다. 다시 묻는 횟수와 만료 시각은 질문이 아니다.
function sameKakaoFlowQuestionV229181(a = null, b = null) {
  const question = (state) => JSON.stringify([state?.flow || "", state?.step || "", safeObject(state?.data)]);
  return !!a?.flow && question(a) === question(b);
}

// V22.9.181(Codex 처음 검토 P1-05): state(이 요청이 읽은 흐름)를 넘기면 그 상태가 그대로일 때만 닫는다 — 저장하는 사이 새로 물은 질문(다른 금액 단추)을 지우지 않는다.
// Codex 재검토 P1-02: 저장하는 사이 알아듣지 못한 말이 같은 질문을 다시 보이면 횟수만 바뀐다 — 닫지 못했으면 지금 상태를 한 번 읽어 같은 질문일 때 그 상태를 닫는다. 예전에는 남아서, 웹에서
// 예산을 바꾼 뒤 이미 쓴 확인 단추를 다시 누르면 앞 금액으로 돌아갔다.
async function completeKakaoFlowState(env, userId = "", payload = {}, state = null) {
  try {
    if (!state) await clearKakaoFlowState(env, userId, payload);
    else if (!(await clearKakaoFlowStateIfUnchangedV229159(env, userId, payload, state))) {
      const latest = await getKakaoFlowState(env, userId, payload);
      if (sameKakaoFlowQuestionV229181(latest, state)) await clearKakaoFlowStateIfUnchangedV229159(env, userId, payload, latest);
    }
    return "";
  } catch (_) {
    return "\n\n진행 상태 정리가 지연됐어요. 변경 사항을 다시 입력하지 말고 ‘시작’을 입력해 상태를 확인해 주세요.";
  }
}
// @build:exports-start
export {
  clearKakaoFlowState, clearKakaoFlowStateIfUnchangedV229159, completeKakaoFlowState,
  getKakaoFlowState, isExplicitKakaoFlowCancelCommandV2254, isExplicitKakaoTopLevelCommandV2254,
  isKakaoBudgetSetupCommand, isKakaoCreateFlowCommand, isKakaoFlowCancelCommand,
  isKakaoGuidedCommand, isKakaoJoinFlowCommand, isKakaoMemberAliasCommand, isKakaoStartCommand,
  isMemberAliasCommandFragmentV229152, isUnsafeKakaoMemberAliasInputV229152,
  isUnsafeKakaoNameInputV2254, kakaoBudgetAmountQuickReplies, kakaoBudgetCategoryQuickReplies,
  kakaoBudgetRootQuickReplies, kakaoCreateKindQuickReplies, kakaoFlowStateKey,
  kakaoStartQuickReplies, parseDirectMemberAliasCommand, parseMemberAliasAnswerV229152,
  sameKakaoFlowQuestionV229181, saveKakaoFlowState, saveKakaoFlowStateIfUnchangedV229159,
  shouldInterruptKakaoFlowV2254,
};
// @build:exports-end
