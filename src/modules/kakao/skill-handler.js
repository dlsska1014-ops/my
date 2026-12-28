// @build:imports-start
import {
  boundedRuntimeNumber, checkSkillRateLimit, kakaoNluMarkV229148, markKakaoNluOutcomeV229148,
  nluOutcomeFromKakaoResponse, rateLimitedKakaoText, rememberDuplicateEvent,
  rememberNluRuntimeEvent, rememberOpsEvent, rememberSkillEvent, scheduleNluOpsPersistence,
} from "../runtime/ops-telemetry.js";
import { abMonitorOutcome } from "../runtime/ops-monitor.js";
import { APP_VERSION, publicBaseUrl } from "../public/site-config.js";
import { moneyTokenSpans } from "../client/shared-input-parsers.js";
import { foreignCurrencyAmountIn } from "../client/shared-input-nlu.js";
import {
  deferKakaoAfterReply, finishKakaoMessageLeases, runKakaoAfterReply, safeError,
} from "../runtime/leases.js";
import { jsonResponse } from "../runtime/http.js";
import {
  kakaoSkillCallerAuthorized, randomEntityId, rememberSkillLatency, sha256Hex,
} from "../auth/crypto-admin-session.js";
import { MAX_TRANSACTION_AMOUNT } from "../admin/transactions-households.js";
import { fetchCustomCategories } from "../settings/categories-keywords.js";
import { kakaoReserveAlert } from "../settings/reserve-plans.js";
import { bestRoleFromRows, saveMemberAlias } from "../data/households-members-rows.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import { userHouseholdRoleLabel } from "../admin/ops-diagnostics-pages.js";
import { refundAdjustedStats } from "../domain/refund-links.js";
import { loadRefundDeductions } from "../features/settlement-refund-links.js";
import { fetchUserHouseholds } from "../data/users-household-create.js";
import { shiftMonthString } from "../my/analysis-page.js";
import { canManageMyHousehold, householdChoiceLabelV229118 } from "../my/access-control.js";
import {
  kakaoBudgetStatusParts, kakaoCategoryAskTextV229162, kakaoCategoryMonthDataV229162,
  kakaoCategoryUsageV229162,
} from "../domain/budgets.js";
import { kakaoPrivateWebLinkReply } from "../auth/kakao-web-claim.js";
import { afterKakaoSkillIdentityWork, hasDatabaseRoom } from "../auth/kakao-account-link.js";
import {
  kakaoRoomReauthReplyV229154, parseRoomReauthUtteranceV229154, roomReauthGuardTextV229154,
  roomReauthMonitorTextV229154,
} from "../auth/room-reauth.js";
import { DEFAULT_CATEGORIES } from "../admin/dashboard-fragments.js";
import {
  KAKAO_HELP_TOPIC_QUICK_V229167, kakaoAmbiguityGuide, kakaoBudgetGuideText, kakaoForeignAmountText,
  kakaoHelpTopicV229167, kakaoManCommaAmountTextV229182, kakaoNoMatchGuide,
  kakaoSkillSafeFallbackText,
} from "./reply-texts.js";
import {
  detectKakaoNaturalIntent, hasKakaoImageAttachment, isCommandMenuCommand, isHouseholdSwitchCommand,
  kakaoImageNotSupportedText, kakaoPublicCommandReply, parseCreateHouseholdCommand,
} from "./intent-nlu.js";
import {
  KAKAO_GROUP_MENTION_V229134, KAKAO_INVITE_ROOM_WITH_LINK_BUTTON_V229176,
  KAKAO_QR_MESSAGE_MAX_V229127, KAKAO_RECORD_MENTION_BUTTON, KAKAO_TERMS_NOTICE_LINE_V229118,
  dedupeQuickReplies, kakaoGroupCompatibleResponse, kakaoGroupEmptyMentionReply,
  kakaoInviteButtonOnV229176, kakaoNextStepReply, kakaoRoomLedgerLinkOutputsV229129,
  kakaoTermsNoticeResponseV229118, kakaoText, kakaoTypeChoiceAskTextV229127, kakaoWebLedgerReply,
  noteKakaoTermsNoticeDroppedV229118,
} from "./response-builders.js";
import {
  KAKAO_MANUAL_INTENTS_V229187, kakaoManualReply, kakaoManualTopic,
} from "./manual-guides.js";
import { settleKakaoShownV229191 } from "./shown-number-v229191.js";
import {
  KAKAO_EDIT_WINDOW_STUCK_TEXT_V229181, closeKakaoEditWindowV229181,
  getRecentKakaoOwnedTransactionsV2254, isKakaoDailyListCommand, isKakaoSessionSeqReplyV4,
  kakaoCategoryButtonLikeV229163, kakaoEditInputTextV4, kakaoEditSessionKeyV4,
  kakaoEditSessionTextV4, parseKakaoCategoryStepOpenV229165, parseKakaoCategoryStepPickV229165,
  parseKakaoDeleteCommandV4, parseKakaoEditCommandV4, parseKakaoGuardedCategoryEditV229162,
  parseKakaoRestoreCommandV4,
} from "./edit-session-v4.js";
import { startsWithKakaoEditField } from "./edit-state-machine.js";
import { handleKakaoEditCommandV4, handleKakaoEditSessionMessageV4 } from "./edit-flow-v4.js";
import {
  KAKAO_TOO_LONG_TEXT_V229168, armKakaoRepeatGuard, checkKakaoRepeatGuard, clearKakaoInFlight,
  isKakaoFirstRecordInput, isKakaoQaPayload, isStrongKakaoTransactionInput,
  kakaoCancelNoticeTextV229167, kakaoChangeRequestReply, kakaoCutAmountGuardV229181,
  kakaoCutAmountV229181, kakaoDeferredReply, kakaoDotQuantityAskTextV229167,
  kakaoInvalidDateTextV229181, kakaoInvalidDateV229181, kakaoNoRecordGuardV229168,
  kakaoQaRequestAllowed, kakaoRecordGuardReplyV229120, kakaoRecordGuardV229120,
  kakaoRepeatGuardText, kakaoTooLongV229168, looksLikeKakaoChangeRequest,
  looksLikeKakaoEditCommandV4, normalizeKakaoSkillResponse, optionalWithin, stripKakaoBotMention,
  stripLeadingCommand,
} from "./request-guards.js";
import {
  clearKakaoFlowState, clearKakaoFlowStateIfUnchangedV229159, completeKakaoFlowState,
  getKakaoFlowState, isExplicitKakaoTopLevelCommandV2254, isKakaoBudgetSetupCommand,
  isKakaoCreateFlowCommand, isKakaoGuidedCommand, isKakaoJoinFlowCommand, isKakaoMemberAliasCommand,
  isKakaoStartCommand, isUnsafeKakaoMemberAliasInputV229152, kakaoBudgetRootQuickReplies,
  kakaoCreateKindQuickReplies, kakaoFlowStateKey, kakaoStartQuickReplies,
  parseDirectMemberAliasCommand, saveKakaoFlowState, shouldInterruptKakaoFlowV2254,
} from "./guided-flow-state.js";
import {
  KAKAO_JOIN_PICK_BUSY_V229162, KAKAO_ROOM_RESTART_COMMAND_V229133, beginKakaoHouseholdChoice,
  clearKakaoSelectedHousehold, getKakaoSelectedHouseholdId, hasKakaoBudgetWordV229167,
  inferKakaoCreateKind, isKakaoBudgetPlainTargetV229181, isKakaoBudgetYearMonthCommand,
  isKakaoRoomRestartCommandV229133, kakaoActiveHouseholds, kakaoAutoSelectSoleCandidateV229162,
  kakaoAutoSelectSoleHouseholdV229162, kakaoAutoSelectThenSaveV229162,
  kakaoBudgetAmountTooLargeText, kakaoBudgetCategoryWordsOfV229167, kakaoBudgetShiftReplyV229188,
  kakaoBudgetShiftV229188, kakaoCategoryAliasV229167, kakaoCreateKindPromptText,
  kakaoDateSummaryParts, kakaoHouseholdReplyName, kakaoInviteManagementText,
  kakaoInviteNotAllowedText, kakaoManageableHouseholds, kakaoMemberPolicyReply,
  kakaoSelectedHouseholdKey, kakaoStartText, kakaoTotalBudgetNote, kakaoUnlinkedGroupStartText,
  parseBudgetMonthHint, parseDirectBudgetSetCommand, parseInviteCodeJoinCommand,
  parseKakaoSummaryRange, resolveBudgetCategoryName, sanitizeHouseholdNameInput, saveKakaoBudget,
  setKakaoSelectedHouseholdLockedV229162,
} from "./household-budget-commands.js";
import {
  KAKAO_BUDGET_ASK_RECORD_V229159, KAKAO_BUDGET_ASK_SET_V229159, KAKAO_CHOICE_NOT_SAVED_V229159,
  KAKAO_MEMBER_ALIAS_ROSTER_UNAVAILABLE_TEXT_V229152, KAKAO_SKILL_MAX_BODY_BYTES,
  answerKakaoBudgetAskTokenV229159, answerKakaoBudgetButtonV229181, handleHouseholdGuidedFlow,
  handlePreHouseholdGuidedFlow, isKakaoBudgetAskTokenV229159,
  isKakaoMemberAliasRosterUnavailableV229152, kakaoMemberAliasChangedHeadV229152,
  kakaoMemberAliasQuickRepliesV229152, kakaoMemberAliasRejectedTextV229152,
  kakaoMemberAliasSavedLineV229152, kakaoRoomJoinScopeNoteV229122, readRequestTextBounded,
} from "./guided-flows.js";
import { saveKakaoParsedTransactionsReply } from "./transaction-save.js";
import {
  handleKakaoSeparatePurchase, parseKakaoSeparatePurchaseCommand,
} from "./separate-purchase.js";
import { readJson } from "../api/admin-api.js";
import {
  bindKakaoGroupByInviteCode, getExplicitKakaoBotGroupKey, getKakaoBotGroupKey,
  getLinkedKakaoGroupHousehold, joinKakaoRoomOnCallV229115, kakaoGroupInfoText,
  kakaoGroupLinkItemSettingsKey, kakaoMembersWithV229187, kakaoRoomBindConfirmLine,
  kakaoRoomBindDoneText, kakaoRoomDepartedFromHousehold, kakaoRoomOpenToV229187, kakaoRoomPhaseOf,
  normalizeKakaoGroupLinkItem, readKakaoGroupFirstSnapshot, readKakaoRoomRoutingSnapshot,
  restartKakaoRoomV229133, startKakaoRoomRecordSnapshot, tryKakaoGroupFirstRecord,
} from "./group-links-first-record.js";
import {
  getKakaoIdentityAliases, getKakaoNickname, getKakaoUserKey, hasChatFirstKakaoIdentity,
  kakaoChatFirstPrereadKeysV229181, trustedChatFirstSkillCaller, tryKakaoChatFirstRecord,
} from "./identity-chat-first.js";
import {
  cancelPendingHouseholdJoin, ensureUser, joinHouseholdByCode, roleBlockedMessage,
} from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import {
  KAKAO_SETTLEMENT_JOIN_WORD_V229176, isBudgetCommand, isGroupLinkInfoCommand, isHelpCommand,
  isInputExampleCommand, isInviteCommand, isJoinCancelCommand, isLinkCommand, isRecentCommand,
  isSettlementCommand, isSummaryCommand, isUndoCommand, kakaoRangeSettleOnV229178,
  kakaoSettlementMonthGuideTextV229164, parseGroupBindCommand, parseJoinCode,
  parseKakaoCategoryAskV229162, parseKakaoMemberPolicyCommand, parseKakaoSettlementMonthV229164,
} from "./simple-commands.js";
import {
  handleKakaoSettleBulkV229173, isKakaoBulkButtonWordV229173, isKakaoSettleBulkCommandV229173,
  isKakaoSettleBulkOverEditV229173, kakaoSettlementReplyV229173,
} from "./settle-commands-v229173.js";
import {
  kakaoCommandGuardQuickRepliesV229181, kakaoCommandGuardTextV229181, kakaoCommandGuardV229181,
  kakaoLooseReauthV229181,
} from "./command-guard-v229181.js";
import {
  kakaoRoomBareAmountAskV229181, parseKakaoBudgetButtonV229181,
} from "./budget-buttons-v229181.js";
import {
  isKakaoCancelOneV229185, isKakaoWipeTalkV229185, kakaoPlainAmountHintV229185,
} from "./plain-talk-v229185.js";
import {
  kakaoAskOtherCategoryLineV229185, kakaoAskTargetReplyTextV229185, kakaoAskWordFormsV229185,
  parseKakaoAskTargetV229185,
} from "./ask-target-v229185.js";
import {
  KAKAO_ROOM_MADE_LINE_V229187, isKakaoLedgerWordV229187, kakaoFirstCardOnV229187,
  kakaoFirstCardReplyV229187, kakaoRoomEmptyV229187,
} from "./first-minutes-v229187.js";
import {
  kakaoFxAskReplyV229188, kakaoFxOnV229188, kakaoFxWithoutCodesV229188, kakaoFxWordTextV229188,
  readKakaoFxV229188,
} from "./fx-line-v229188.js";
import {
  kakaoTypeChoiceExamplesV229167, parseMultipleTransactions, parseTransaction,
} from "../nlu/transaction-parser.js";
import { normalizeText, parseAmountValue } from "../nlu/amount-parser.js";
import {
  currentMonthKst, formatDate, nowKstDate, qaFixedNowMs, withKstNowAtV229153,
} from "../nlu/date-payment.js";
import {
  formatRecentTransactions, formatSummary, getMonthSummary, linkText, nextMonthStart,
  numberWithCommas,
} from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.148(Codex 3차 검토): 잘못된 JSON 본문은 스킬 사건의 detail 에 고정 이름과 글자 수·위치(숫자)만 남긴다.
// V22.9.148(Codex 4차 검토 — V148:C-37): 위치는 V8 이 문구 끝에 붙이는 ‘ at position N’(새 V8 은 ‘ (line L column C)’ 까지)에서만 읽는다 — 앞 고침은
// 문구 어디서든 ‘position 숫자’ 를 찾아, 본문이 ‘position 1234567’ 이면 V8 이 옮겨 적은 본문 속 숫자를 위치로 남겼다(실패 사례 저장을 꺼도).
function kakaoSkillBadJsonDetailV229148(err, bodyText = "") {
  const position = / at position (\d+)(?: \(line \d+ column \d+\))?$/.exec(String(err?.message || ""))?.[1] || "";
  return `invalid_json; chars=${String(bodyText || "").length}${position ? `; position=${position}` : ""}`;
}

async function handleKakaoSkillStable(request, env, ctx = null) {
  const requestStartedAt = Date.now();
  // V22.9.153(Codex 검토 P2): 받은 때의 ‘지금’(검증 고정 시계 포함) — 본문을 읽기 전에 잡는다. 늦은 답(아래 deferredReplyV229153 — 자정을 넘긴 늦은 답)과 본 처리
  // (handleKakaoSkill 의 해석·안전망 — 적용 3)는 이 시각으로 해석·판정한다.
  const receivedAtMsV229153 = qaFixedNowMs();
  const origin = publicBaseUrl(env, new URL(request.url));
  if (!kakaoSkillCallerAuthorized(request, env)) {
    abMonitorOutcome(env, "auth_denied");
    rememberSkillEvent({ kind: "caller_auth_failed", user_key: "unknown", utterance: "", detail: "missing or invalid skill authentication header" });
    return kakaoText(kakaoSkillSafeFallbackText(origin), null, 403);
  }
  let bodyText = "";
  let payload = null;
  let userKey = "unknown";
  let utterance = "";
  try {
    bodyText = await readRequestTextBounded(request);
    payload = JSON.parse(bodyText || "{}");
    userKey = getKakaoUserKey(payload);
    utterance = String(payload?.userRequest?.utterance || payload?.utterance || "").trim();
  } catch (err) {
    if (safeError(err).includes("skill_request_too_large")) {
      abMonitorOutcome(env, "error");
      rememberSkillEvent({ kind: "request_too_large", user_key: "unknown", utterance: "", detail: `max_bytes=${KAKAO_SKILL_MAX_BODY_BYTES}` });
      return kakaoText(kakaoSkillSafeFallbackText(origin));
    }
    const rawUtterance = String(bodyText || "").trim();
    if (rawUtterance && await kakaoQaRequestAllowed(request, env)) {
      payload = {
        intent: { id: "raw-test", name: "raw-text-test" },
        userRequest: {
          timezone: "Asia/Seoul",
          params: {},
          block: { id: "raw-test-block", name: "raw-text-test" },
          utterance: rawUtterance,
          lang: "ko",
          user: { id: "raw-test-bot-user-key", type: "botUserKey", properties: { botUserKey: "raw-test-bot-user-key" } },
        },
        bot: { id: "raw-test-bot", name: "말해가계부" },
        action: { id: "raw-test-action", name: "말해가계부_스킬_v21", params: {}, detailParams: {}, clientExtra: {} },
        contexts: [],
      };
      userKey = getKakaoUserKey(payload);
      utterance = rawUtterance;
      rememberSkillEvent({ kind: "raw_text_test", user_key: userKey, utterance: parseRoomReauthUtteranceV229154(utterance) || kakaoLooseReauthV229181(utterance) ? roomReauthMonitorTextV229154() : utterance, detail: "invalid JSON accepted as test utterance" });
    } else {
      abMonitorOutcome(env, "error");
      // V22.9.148(Codex 3차 검토): JSON 해석 오류 문구에는 본문 일부가 그대로 들어간다(V8: Unexpected token '시', "시험 병원 진료비" is not valid JSON) —
      // 실패 사례 저장을 꺼도 관리자 /ops-snapshot.json 의 skill.recent 에 보낸 글이 남았다. 고정 이름과 글자 수·위치(숫자)만 남긴다.
      rememberSkillEvent({ kind: "bad_json", user_key: "unknown", utterance: "", detail: kakaoSkillBadJsonDetailV229148(err, bodyText) });
      return kakaoText(kakaoSkillSafeFallbackText(origin));
    }
  }

  // V22.9.154(Codex 검토 P1·P2): ‘본인확인 123456’ 명령(auth/room-reauth.js — 말 전체가 정확히 그 꼴일 때만)은 번호가 든 말이다. 관제·중복 사건에는
  // 고정된 명령 이름만 넘기고(번호가 원문으로도 지문으로도 남지 않게), 되풀이 막기·늦은 답은 보낸 말을 예시로 싣는 공통 문장 대신 번호 없는 본인 확인
  // 답을 쓴다. 되풀이 막기의 열쇠(이 Worker 메모리)는 원문으로 가른다(다른 번호끼리 막지 않게).
  const roomReauthCommandV229154 = parseRoomReauthUtteranceV229154(utterance);
  // V22.9.181 R1: 정확한 꼴이 아니어도 번호를 보낸 말(‘본인확인: 234567’·‘본인확인 번호 234567’·기록과 한 메시지)은 같은 이름으로 가린다 — 예전에는 번호가 원문으로 관제·표본에 남았다.
  const maskedReauthV229181 = !!roomReauthCommandV229154 || !!kakaoLooseReauthV229181(utterance);
  const loggedUtteranceV229154 = maskedReauthV229181 ? roomReauthMonitorTextV229154() : utterance;
  if (isKakaoQaPayload(payload) && !(await kakaoQaRequestAllowed(request, env))) {
    abMonitorOutcome(env, "fallback");
    rememberSkillEvent({ kind: "qa_payload_blocked", user_key: userKey, utterance: loggedUtteranceV229154, detail: "production skill rejected a QA identity" });
    return kakaoText(kakaoSkillSafeFallbackText(origin));
  }

  // Automatic room access requires real Skill authentication even when the legacy
  // diagnostic mode is observe/off. Check before repeat caches and every command.
  const authenticatedGroupKey = getKakaoBotGroupKey(payload);
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY && authenticatedGroupKey &&
      !(trustedChatFirstSkillCaller(request, env) && hasChatFirstKakaoIdentity(payload, userKey))) {
    const scope = await readKakaoGroupFirstSnapshot(env, authenticatedGroupKey);
    if ((scope.done || scope.marker)?.candidate_id === scope.link?.household_id && scope.link) {
      return kakaoGroupCompatibleResponse(kakaoText("이 방의 공동 가계부는 인증된 카카오 요청에서만 사용할 수 있어요. 이 요청으로 기록을 읽거나 저장하지 않았어요. 봇을 다시 호출해 주세요."), payload, origin);
    }
  }

  // V22.9.168 검토 R1-13: 1,500자를 넘는 말인지 인증 뒤 이 입구에서 한 번 정한다(request-guards.js kakaoTooLongV229168). 반복 방지(해석기를 부르지 않는다)·라우터(짧은 안내)·
  // 늦은 답(같은 안내)·NLU 지표의 DB 쓰기(record_nlu_metric 을 부르지 않는다 — 요청 전체 DB 0)가 이 결정을 같이 쓴다. 예전에는 반복 방지가 ‘초대’ 낱말이 든 긴 글을 먼저 해석했고,
  // 늦은 답은 해석 뒤 저장 확인을 기다리라고 답했고, 지표 쓰기가 한 번 나갔다.
  const tooLongV229168 = kakaoTooLongV229168(utterance);
  const skillStartedAt = Date.now();
  const requestId = (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") ? globalThis.crypto.randomUUID() : randomEntityId("req");
  // V22.9.168 검토 R2-13(b)(Codex 재검토): 1,500자를 넘는 말은 자연어 의도 찾기를 부르지 않는다 — 길이를 정한 뒤에도 원문 전체를 찾아 2,400·4,800·9,600자 글에서 약 6·22·91 ms 를
  // 썼다(Codex 잰 값 — 답은 길이 안내라 의도를 쓰지 않는다). 의도는 있는 이름 ‘알 수 없음’(UNKNOWN, 확신 0 — intent-nlu.js 의 규칙 없음과 같은 값)으로 둔다. 지표의 의도(metricIntent)도
  // UNKNOWN 이다(길이 안내의 표지 record_guard 에는 의도 이름이 없다 — 예전에는 ‘도움말’ 로 시작하는 긴 글이 HELP 로 셌다). NLU 지표의 DB 쓰기는 하지 않는다(R1-13).
  // UNKNOWN 은 메모리 표본·관제의 의도 이름 목록(ops-telemetry.js nluDiagnosticFields)에 있는 이름이다.
  const intentMatch = tooLongV229168 ? { intent: "UNKNOWN", confidence: 0, normalized: "", reason: "no-rule" } : detectKakaoNaturalIntent(loggedUtteranceV229154);
  const blockName = String(payload?.userRequest?.block?.name || payload?.intent?.name || "").slice(0, 100);
  rememberSkillEvent({ kind: "received", user_key: userKey, utterance: loggedUtteranceV229154, detail: `request_id=${requestId}; version=${APP_VERSION}; intent=${intentMatch.intent}; confidence=${intentMatch.confidence}` });

  const rate = checkSkillRateLimit(userKey, env);
  if (!rate.ok) {
    abMonitorOutcome(env, "fallback");
    rememberSkillEvent({ kind: "rate_limited", user_key: userKey, utterance: loggedUtteranceV229154, detail: `${rate.count}/${rate.limit}` });
    return kakaoGroupCompatibleResponse(rateLimitedKakaoText(origin), payload, origin);
  }

  const repeat = checkKakaoRepeatGuard(userKey, utterance, env, payload, { tooLong: tooLongV229168 });
  if (!repeat.ok) {
    abMonitorOutcome(env, "ok");
    rememberSkillEvent({ kind: "repeat_guard", user_key: userKey, utterance: loggedUtteranceV229154, detail: `${repeat.elapsedMs}ms` });
    rememberDuplicateEvent({ kind: "kakao_repeat", source: "kakao_skill", user_id: userKey, detail: loggedUtteranceV229154, path: "/skill", method: "POST" });
    return kakaoGroupCompatibleResponse(kakaoText(maskedReauthV229181 ? roomReauthGuardTextV229154("busy") : kakaoRepeatGuardText(origin, utterance, { inRoom: !!getKakaoBotGroupKey(payload) })), payload, origin);
  }

  // V22.9.44: 카카오는 5초 안에 답이 없으면 '스킬 서버 연결 오류'(폴백 블록 오류 알림)로 끝낸다. 처리가 응답 예산(기본 4초)을
  // 넘기면 먼저 '처리 중' 답을 보내고 같은 처리는 ctx.waitUntil 로 끝까지 마친다. 중복 저장을 막는 처리 중 표시는 그 처리가
  // 끝날 때 내려가고, 관제 지표에는 실제로 걸린 시간과 결과를 남긴다.
  const canDeferSave = typeof ctx?.waitUntil === "function";
  if (env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.enabled = canDeferSave;
  // V22.9.90: 관제 이용 현황의 카카오 기능 순위(record_nlu_metric)는 메뉴 낱말 판별(detectKakaoNaturalIntent)만 써서 기록 글("점심 12000원")과
  // 고치기 명령을 ‘알 수 없음’으로 셌다(10-30 관제 확인: 129회 중 53회). 처리기가 기록·고치기로 읽은 글이면 그 이름(usage.intent)을 쓴다.
  // V22.9.148: 답을 만든 곳이 표시를 남긴 답(못 알아들음·금액 없음·인사·첫 안내 — runtime/ops-telemetry.js markKakaoNluOutcomeV229148)은 그 이름(usage.markedIntent)이 먼저다.
  const usage = {};
  // 낱말이 없는 말(‘?’·‘…’ — 판별은 EMPTY)도 못 알아들음 답을 받았으면 그 이름이다(독립 검토: 단톡방의 빈 부름 EMPTY/ok 와 한 줄에 섞였다).
  // V22.9.178(결정 D-3): 기간 정산 말(‘정산 12/20~12/22’·‘12/20~22 정산 완료’ — kakao/settle-commands-v229173.js)은 판별 이름(정산)과 따로 센다 — 시간별 합계 표의 새 이름 SETTLEMENT_RANGE.
  const metricIntent = () => (usage.intent === "SETTLEMENT_RANGE" && usage.intent) || (intentMatch.intent === "UNKNOWN" && (usage.markedIntent || usage.intent))
    || (intentMatch.intent === "EMPTY" && usage.markedIntent) || intentMatch.intent;
  const work = (async () => { try {
    const headers = new Headers(request.headers || {});
    headers.delete("content-length");
    headers.set("content-type", "application/json; charset=utf-8");
    const cloned = new Request(request.url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload || {}),
    });
    let response;
    try { response = await handleKakaoSkill(cloned, env, { canDeferSave, usage, receivedAtMs: receivedAtMsV229153, tooLong: tooLongV229168 }); }
    finally { await finishKakaoMessageLeases(env); }
    // V22.9.115: 방 명령을 처리하다 그 자리에서 이 방 가계부에 들였으면(또는 첫 호출자로 공동 가계부를 준비했으면) 답 맨 앞에 한 줄로 알린다(답 모양과 무관).
    response = await prependKakaoRoomJoinNoticeV229115(response, env);
    const normalizedResponse = await normalizeKakaoSkillResponse(response, origin);
    // V22.9.118 P-3: 처음 계정(개인 가계부)이 만들어지거나 처음 이 방 가계부에 들어간 답이면 약관 안내 한 줄 + 링크 단추(response-builders.js). 그 밖의 답은 그대로.
    // 독립 검토 P2: 단톡방의 빈 멘션·설명서 첫 화면 답에는 늘 단다(payload 로 단톡방인지 본다).
    const noticedResponse = await kakaoTermsNoticeResponseV229118(await kakaoGroupCompatibleResponse(normalizedResponse, payload, origin), env, origin, payload);
    // V22.9.129: 단톡방 답의 ‘웹가계부’ 링크 단추에 이 방 가계부 표식을 싣는다(그런 단추가 있는 답만, 답 예산이 남았을 때만 — 아래 함수 설명).
    const safeResponse = await kakaoRoomLedgerLinksResponseV229129(noticedResponse, env, origin, payload, {
      trusted: trustedChatFirstSkillCaller(request, env),
      deadlineAt: requestStartedAt + boundedRuntimeNumber(env.KAKAO_RESPONSE_BUDGET_MS, 4000, 200, 4700),
    });
    const latencyMs = Date.now() - skillStartedAt;
    const responsePreview = await safeResponse.clone().text();
    const nluMark = kakaoNluMarkV229148(env);
    // V22.9.148(Codex 6차 검토 — V148:C-65): 단톡방인지는 답을 단톡방 꼴로 바꾸는 곳(response-builders.js kakaoGroupCompatibleResponse)과 같은 기준으로 넘긴다.
    // V22.9.148(Codex 7차 검토 — V148:C-76): 주소가 든 답은 보낼 때의 주소(origin)로 만든 꼴의 첫 줄로도 견준다(같은 origin 으로 링크를 옮겼다).
    const outcome = nluOutcomeFromKakaoResponse(responsePreview, nluMark, { room: !!getKakaoBotGroupKey(payload), origin });
    if (outcome.marked) usage.markedIntent = nluMark.intent;
    armKakaoRepeatGuard(repeat.key, responsePreview);
    clearKakaoInFlight(repeat.key);
    rememberSkillLatency(latencyMs, { intent: metricIntent(), result: outcome.result });
    const nluEvent = { at: new Date().toISOString(), request_id: requestId, intent: metricIntent(), confidence: intentMatch.confidence, result: outcome.result, reason: outcome.reason, latency_ms: latencyMs, block: blockName, version: APP_VERSION, utterance: loggedUtteranceV229154 };
    rememberNluRuntimeEvent(nluEvent, env);
    // V22.9.168 검토 R1-13: 1,500자를 넘는 말은 지표를 DB 에 쓰지 않는다(이 Worker 메모리의 집계에는 남는다).
    if (!tooLongV229168) scheduleNluOpsPersistence(ctx, env, nluEvent);
    rememberSkillEvent({ kind: "ok", user_key: userKey, utterance: loggedUtteranceV229154, detail: `request_id=${requestId}; intent=${metricIntent()}; result=${outcome.result}; status=${response.status}; normalized=${safeResponse.status}; latency_ms=${latencyMs}; db_retries=${env.__AB_MONITOR_REQUEST?.db_retries || 0}` });
    const safeHeaders = new Headers(safeResponse.headers || {});
    safeHeaders.set("x-kakao-skill-latency-ms", String(latencyMs));
    safeHeaders.set("x-accountbook-latency-ms", String(latencyMs));
    safeHeaders.set("x-accountbook-version", APP_VERSION);
    safeHeaders.set("x-accountbook-intent", metricIntent());
    safeHeaders.set("x-accountbook-nlu-result", outcome.result);
    safeHeaders.set("x-accountbook-request-id", requestId);
    return new Response(safeResponse.body, { status: safeResponse.status, statusText: safeResponse.statusText, headers: safeHeaders });
  } catch (err) {
    // V22.9.122 KR-3: 아래 진단 저장이 쓰기를 보내기 전에, 이 요청이 내용 쓰기를 보냈는지 먼저 읽어 둔다(data/supabase-client.js 표시, 없으면 모름).
    const contentWriteV229122 = env.__AB_KAKAO_REQUEST ? env.__AB_KAKAO_REQUEST.contentWriteV229122 || "" : "unknown";
    settleKakaoShownV229191(env, false); // V22.9.191: 오류 답이 나간다 — 만들던 답의 번호는 아무도 보지 못했다
    const latencyMs = Date.now() - skillStartedAt;
    const nluEvent = { at: new Date().toISOString(), request_id: requestId, intent: metricIntent(), confidence: intentMatch.confidence, result: "error", reason: safeError(err), latency_ms: latencyMs, block: blockName, version: APP_VERSION, utterance: loggedUtteranceV229154 };
    rememberNluRuntimeEvent(nluEvent, env);
    if (!tooLongV229168) scheduleNluOpsPersistence(ctx, env, nluEvent);
    // V22.9.148(Codex 6차 검토 — V148:C-61): 걸린 시간을 DB 오류 글 앞에 둔다 — 관제 가리기는 첫 ‘Supabase 상태: ’ 뒤를 글 끝까지 응답 본문으로 본다(앞 순서에서는
    // 본문이 ‘; latency_ms=숫자’ 꼴로 끝나면 그 숫자가 남았다).
    rememberSkillEvent({ kind: "error", user_key: userKey, utterance: loggedUtteranceV229154, detail: `request_id=${requestId}; intent=${metricIntent()}; latency_ms=${latencyMs}; ${safeError(err)}` }, env);
    clearKakaoInFlight(repeat.key);
    rememberSkillLatency(latencyMs, { intent: metricIntent(), result: "error" });
    // V22.9.76 감사 B-6: 식별 별칭 저장이 동시 요청으로 바빠 실패하면 기록하기 전에 멈춘 것이다. "다시 보내주세요" 예시만 주던
    // 일반 안내 대신, 저장하지 않았으니 같은 내용을 다시 보내라고 분명히 말한다.
    const busyIdentity = String(err?.code || "") === "identity_alias_persistence_failed";
    // V22.9.122 KR-3(출시 전 점검 2026-11-14): 저장소 오류(5xx·408·조회 시한·연결 끊김·잠금 함수 없음·결과 불확실 쓰기)가 여기까지 올라오면 ‘아래처럼 다시 보내주세요’
    // 예시만 줬다(‘점심 12000원’을 그대로 보냈어도). 이 요청이 내용 쓰기를 보내지 않았으면(data/supabase-client.js 표시) 저장하지 않았다고 분명히 답하고,
    // 보냈으면(또는 모르면) 저장 기록 확인 안내(transaction-save.js 와 같은 문장)를 낸다. 불확실 판정은 isUncertainStorageWrite 와 같은 원인 사슬 검사다. 그 밖의 오류는 예전 안내.
    const errorChain = [];
    for (let current = err, depth = 0; current && typeof current === "object" && depth < 8; current = current.cause, depth += 1) errorChain.push(current);
    const storageFailed = errorChain.some((item) => item.uncertain_write === true || item.code === "supabase_write_result_unknown" || item.name === "AbortError" ||
      /^(?:Supabase (?:5\d\d|408)\b|supabase_read_timeout\b|database operation lease is unavailable$)/.test(String(item.message || "")) ||
      item instanceof TypeError && /fetch|network|connection/i.test(String(item.message || "")));
    // 독립 검토 2: 내용 쓰기가 없을 때의 답은 ‘기록은 저장하지 않았어요’ 로 좁혀 말한다(가계부 만들기 확인 단계에서는 가계부 행이 이미 생겼을 수 있다). 거래가 아닌 쓰기(예산 등)는
    // ‘중복될 수 있으니 기다리라’ 대신 결과를 확인해 보라고 한다(예산 저장은 다시 보내도 겹치지 않고, 실패했으면 기다려도 저장되지 않는다).
    const storageText = !storageFailed ? "" : !contentWriteV229122 ? "일시적인 오류로 이번 요청을 끝내지 못했어요. 기록은 저장하지 않았어요. 잠시 뒤 같은 내용을 다시 보내 주세요."
      : contentWriteV229122 === "other" ? "저장됐는지 확인하지 못했어요. 잠시 뒤 결과를 확인해 보고, 반영되지 않았으면 같은 내용을 다시 보내 주세요."
      : "지금은 저장 확인이 지연되고 있어요. 중복될 수 있으니 같은 내용을 다시 보내지 말고 기다려 주세요.\n‘오늘기록’에서 확인해 주세요. 목록에 없어도 아직 저장 중일 수 있어요.";
    const fallback = await kakaoGroupCompatibleResponse(kakaoText(busyIdentity ? "요청이 한꺼번에 몰려 이번 내용은 저장하지 못했어요.\n잠시 뒤 같은 내용을 한 번 더 보내 주세요." : storageText || kakaoSkillSafeFallbackText(origin)), payload, origin);
    const headers = new Headers(fallback.headers || {});
    headers.set("x-accountbook-version", APP_VERSION);
    headers.set("x-accountbook-intent", metricIntent());
    headers.set("x-accountbook-nlu-result", "error");
    headers.set("x-accountbook-request-id", requestId);
    headers.set("x-accountbook-latency-ms", String(latencyMs));
    return new Response(fallback.body, { status: fallback.status, statusText: fallback.statusText, headers });
  } })();
  // V22.9.91 계정 잇기: 답 처리 중 모아 둔 잇기 제안과 appUserId 도착 진단을 답 처리가 끝난 뒤 쓴다(auth/kakao-account-link.js).
  // 답을 늦추지 않게 waitUntil 로 미루고, 이 요청의 DB 호출 여유가 있을 때만 쓴다. 실패해도 답에는 영향이 없다.
  // V22.9.168 검토 R2-11(Codex 재검토): 1,500자를 넘는 말(길이 안내 — 요청 전체 DB 0)은 답 뒤 appUserId 도착 진단(noteKakaoAppUserIdProbe — 설정 줄 쓰기)을 남기지 않는다. 웹 카카오
  // 로그인이 켜진 곳에서는 그 진단의 한 시간 기억(isolate·칸마다)이 빈 때 온 긴 글에도 설정 줄 쓰기 하나가 나갔다. 모아 둔 잇기 제안 쓰기(flushKakaoAccountLinkOffers)는 그대로다
  // (길이 안내는 제안을 모으지 않는다).
  if (canDeferSave) ctx.waitUntil(work.then(() => {}, () => {}).then(() => runKakaoAfterReply(env)).then(() => afterKakaoSkillIdentityWork(env, payload, !tooLongV229168 && trustedChatFirstSkillCaller(request, env))).catch(() => {}));
  // V22.9.191: 이 답을 돌려줄 때에만 답에 적은 번호를 본 번호로 기억한다(shown-number-v229191.js). 늦은 답이 나가면 버린다.
  if (!canDeferSave) { const done = await work; settleKakaoShownV229191(env); return done; }
  const budgetMs = boundedRuntimeNumber(env.KAKAO_RESPONSE_BUDGET_MS, 4000, 200, 4700);
  let deadlineTimer = null;
  const first = await Promise.race([work, new Promise((resolve) => { deadlineTimer = setTimeout(() => resolve(null), Math.max(0, budgetMs - (Date.now() - requestStartedAt))); })]);
  if (deadlineTimer) clearTimeout(deadlineTimer);
  if (first) { settleKakaoShownV229191(env); return first; }
  if (env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.lateV229173 = true; // V22.9.173: 이제 본 처리의 답을 볼 사람이 없다 — 되묻는 확인을 열지 않는다(settle-commands-v229173.js).
  ctx.waitUntil(work.then(() => {}, () => {}));
  abMonitorOutcome(env, "deferred", work); // V22.9.77(G-5): 뒤 작업이 끝나면 관제에 최종 결과 표본을 한 번 더 보낸다.
  rememberSkillEvent({ kind: "deferred", user_key: userKey, utterance: loggedUtteranceV229154, detail: `request_id=${requestId}; budget_ms=${budgetMs}` });
  // V22.9.72: 짧은 안내 + 다시 묻는 버튼(기록이면 ‘오늘기록’ 확인, 조회·명령이면 같은 명령). 2026-10-20 디자이너 피드백.
  // V22.9.118 P-3: 지연 답도 그때까지 첫 사용(계정·참여)이 정해졌으면 같은 약관 안내를 단다(정해지기 전에 4초가 지나면 이 답에는 없다).
  // V22.9.153(Codex 검토 P2): 늦은 답의 해석·안전망·확인 명령 날짜는 받은 때의 날로 본다(본 처리가 저장·판정한 날과 같게 — nlu/date-payment.js withKstNowAtV229153).
  // V22.9.168 검토 R2-12(a)(Codex 재검토): 길이 결정이 본인 확인 명령보다 먼저다(라우터와 같은 차례 — 1,500자를 넘는 ‘본인 … 확인 123456’ 의 늦은 답도 길이 안내).
  const deferredReplyV229153 = roomReauthCommandV229154 && !tooLongV229168 ? kakaoText(roomReauthGuardTextV229154("deferred"))
    : withKstNowAtV229153(receivedAtMsV229153, () => kakaoDeferredReply(utterance, payload, { tooLong: tooLongV229168, rangeOn: kakaoRangeSettleOnV229178(env), ask: env.__AB_KAKAO_REQUEST?.bulkAskV229178 || null, fxOn: kakaoFxOnV229188(env) }));
  const deferred = await kakaoTermsNoticeResponseV229118(await kakaoGroupCompatibleResponse(deferredReplyV229153, payload, origin), env, origin, payload);
  // V22.9.118 독립 검토 P3: 4초 뒤에 첫 사용이 정해져 이 지연 답에 안내가 없었으면 다음 답에도 오지 않는다 — 동작은 그대로 두고 운영 이벤트 한 건만 남긴다.
  const noticeInDeferred = (await deferred.clone().text()).includes(KAKAO_TERMS_NOTICE_LINE_V229118);
  if (!noticeInDeferred) ctx.waitUntil(work.then(() => { if (env.__AB_KAKAO_REQUEST?.termsNoticeV229118) noteKakaoTermsNoticeDroppedV229118(env, "deferred"); }, () => {}));
  const deferredHeaders = new Headers(deferred.headers || {});
  deferredHeaders.set("x-accountbook-version", APP_VERSION);
  deferredHeaders.set("x-accountbook-intent", metricIntent());
  deferredHeaders.set("x-accountbook-nlu-result", "deferred");
  deferredHeaders.set("x-accountbook-request-id", requestId);
  deferredHeaders.set("x-accountbook-latency-ms", String(Date.now() - skillStartedAt));
  return new Response(deferred.body, { status: deferred.status, statusText: deferred.statusText, headers: deferredHeaders });
}

// V22.9.115: 방 명령 처리 중 들인 사실(skill-handler 본문이 env.__AB_KAKAO_REQUEST.roomJoinNotice 에 적음)을 답 맨 앞 simpleText 한 줄로 끼운다.
// 출력이 이미 셋(카카오 상한)이거나 JSON 답이 아니면 그대로 둔다. 시작·도움말·웹가계부는 자기 답에 상태를 넣으므로 이 줄을 쓰지 않는다.
async function prependKakaoRoomJoinNoticeV229115(response, env) {
  const notice = String(env?.__AB_KAKAO_REQUEST?.roomJoinNotice || "").trim();
  if (!notice || !response || response.status !== 200) return response;
  try {
    const body = await response.clone().json();
    const outputs = body?.template?.outputs;
    if (!Array.isArray(outputs) || !outputs.length || outputs.length >= 3) return response;
    return jsonResponse({ ...body, template: { ...body.template, outputs: [{ simpleText: { text: notice } }, ...outputs] } }, 200);
  } catch (_) {
    return response;
  }
}

// V22.9.129 W-3·W-4: 단톡방 답의 ‘웹가계부’ 링크 단추(주소가 정확히 <origin>/my 인 것 — 설명서 카드·바꾼 바로가기·글 속 주소에서 옮긴 단추)에 이 방
// 가계부를 가리키는 표식(/my?room=<번호>)을 싣는다. 카카오가 식별 값을 붙이지 않는 PC 카카오톡으로 눌러도 그 단추가 이 방 가계부로 이어지게 하려는 것이다
// (auth/kakao-room-open.js kakaoRoomEntryResponse). ‘웹가계부’ 답은 자기 단추에 이미 표식을 실어 온다(kakaoWebLedgerReply).
//  · 그런 단추가 없는 답(대부분의 답)은 건드리지 않고 읽기도 하지 않는다.
//  · 가계부 번호는 이 요청이 이미 알아낸 값(roomHouseholdIdV229129)을 쓰고, 없으면 방 연결 한 줄을 한 번 읽는다 — Secret 으로 확인된 요청 + 명시된
//    botGroupKey 일 때만, 답 예산(deadlineAt)과 DB 호출 여유가 남았을 때만, 많아야 0.7초. 못 읽으면 예전 주소 그대로 답한다.
//    방별 연결 한 줄만 읽는다 — 옛 통합 맵에만 남은 방은 표식 없이 예전 주소로 나간다(그 맵은 사용자마다 커지는 한 줄이라 여기서 읽지 않는다).
//  · 누가 불렀는지는 가리지 않는다(구성원이 아니거나 이용 제한된 사람의 답에도 실린다). 방의 답 카드는 방 참여자 모두가 보고, 표식은 권한이 아니다.
//  · 표식은 권한이 아니다(읽을 수 있는 사람에게만 그 가계부가 열린다). 답 글·카드 모양은 바꾸지 않는다.
const KAKAO_ROOM_LEDGER_LINK_READ_MS_V229129 = 700;
const KAKAO_ROOM_LEDGER_LINK_TAIL_MS_V229129 = 400;
async function kakaoRoomLedgerLinksResponseV229129(response, env, origin = "", payload = {}, { trusted = false, deadlineAt = 0 } = {}) {
  try {
    const groupKey = getKakaoBotGroupKey(payload);
    if (!origin || !groupKey || !response || response.status !== 200) return response;
    const raw = await response.clone().text();
    if (!raw.includes(JSON.stringify(`${origin}/my`))) return response;
    const data = JSON.parse(raw);
    const outputs = data?.template?.outputs;
    if (!Array.isArray(outputs)) return response;
    let householdId = String(env?.__AB_KAKAO_REQUEST?.roomHouseholdIdV229129 || "").trim();
    if (!householdId) {
      if (!trusted || getExplicitKakaoBotGroupKey(payload) !== groupKey || !env?.SUPABASE_URL || !env?.SUPABASE_SERVICE_ROLE_KEY) return response;
      // 독립 검토 P3: 읽기 뒤에도 답을 마무리할 몫(0.4초)을 남긴다 — 남은 시간이 그보다 0.15초도 더 없으면 읽지 않고, 있으면 그만큼만(많아야 0.7초) 기다린다.
      const waitMs = deadlineAt ? Math.min(KAKAO_ROOM_LEDGER_LINK_READ_MS_V229129, deadlineAt - Date.now() - KAKAO_ROOM_LEDGER_LINK_TAIL_MS_V229129) : KAKAO_ROOM_LEDGER_LINK_READ_MS_V229129;
      if (waitMs < 150) return response;
      const budget = env.__AB_DB_BUDGET;
      const queued = (env.__AB_KAKAO_REQUEST?.afterReply || []).reduce((sum, item) => sum + Number(item?.cost || 0), 0);
      if (budget && Number(budget.used || 0) + 1 + queued + Number(budget.reserved || 0) > Number(budget.limit || 50)) return response;
      const read = getSettingValueStrict(env, kakaoGroupLinkItemSettingsKey(groupKey));
      read.catch(() => {});
      let timer = null;
      const value = await Promise.race([read, new Promise((resolve) => { timer = setTimeout(() => resolve(undefined), waitMs); })]);
      if (timer) clearTimeout(timer);
      householdId = value === undefined ? "" : String(normalizeKakaoGroupLinkItem(value, groupKey)?.household_id || "").trim();
    }
    const next = householdId ? kakaoRoomLedgerLinkOutputsV229129(outputs, origin, householdId) : null;
    if (!next) return response;
    const headers = new Headers(response.headers || {});
    headers.set("content-type", "application/json; charset=utf-8");
    return new Response(JSON.stringify({ ...data, template: { ...data.template, outputs: next } }), { status: response.status, statusText: response.statusText, headers });
  } catch (_) {
    return response;
  }
}

// V22.9.67: 단톡방 메시지 버튼은 messageText 가 아니라 버튼 이름을 그대로 보낸다(2026-10-19 운영 확인).
// 예전 말풍선에 남은 버튼 이름(이모지 포함)을 원래 명령으로 바꿔, 같은 질문을 되풀이하는 일을 막는다.
const KAKAO_LEGACY_BUTTON_LABELS = Object.freeze({
  "카테고리별": "카테고리별 예산", "지난달 복사": "지난달 예산 복사", "예산 현황": "남은 예산",
  "다른 예산": "예산 설정", "다른 카테고리": "예산 설정", "카테고리 선택": "예산 설정",
  "의료·병원": "의료/병원", "교육·학습": "교육/학습", "문화·여가": "문화/여가", "부부·커플": "부부 커플",
  "첫 기록 방법": "기록 방법", "첫 기록 남기기": "기록 방법", "초대코드 보기": "초대코드", "초대코드 참여": "초대코드로 참여",
  "코드로 참여": "초대코드로 참여", "새로 만들기": "새 가계부 만들기", "새 가계부": "새 가계부 만들기", "가계부 선택": "가계부 전환",
  "연결 방법": "단톡방 연결", "내 표시 이름": "내 이름 설정", "내 이름 변경": "내 이름 설정", "가계부 이름": "가계부 관리",
  // V22.9.72: 띄어쓰기 없는 짧은 버튼 이름(2026-10-20 디자이너 피드백). 단톡방 ‘도움말’은 OpenBuilder 가 가로채므로
  // 버튼 이름은 ‘도움말 보기’이고 여기서 ‘도움말’로 읽는다. 설명서 화면 이름은 KAKAO_MANUAL_TRIGGERS 가 직접 읽는다.
  "도움말 보기": "도움말", "도움말보기": "도움말", "오늘기록": "오늘 기록 보기", "이번달요약": "이번 달 요약", "남은예산": "남은 예산",
  "예산설정": "예산 설정", "웹가계부": "웹 가계부 열기", "이름설정": "내 이름 설정", "가계부만들기": "새 가계부 만들기",
  "초대코드참여": "초대코드로 참여", "단톡방연결": "단톡방 연결", "가계부전환": "가계부 전환",
});

function normalizeKakaoButtonLabel(text = "") {
  const stripped = String(text || "").replace(/^[\p{Extended_Pictographic}\u{FE0F}\u{20E3}\u{200D}\s]+/u, "").trim();
  const base = stripped || String(text || "").trim();
  return KAKAO_LEGACY_BUTTON_LABELS[base] || base;
}

// V22.9.176(Codex 처음 검토 P1-1): 혼자 쓰는 방의 정산 답 단추 [나도 정산](simple-commands.js KAKAO_SETTLEMENT_JOIN_WORD_V229176)은 단톡방에서 이름을 그대로 보낸다. 그 말은 정산으로
// 읽지만(isSettlementCommand) 단계 흐름을 끊는 명령 목록(guided-flow-state.js isExplicitKakaoTopLevelCommandV2254)에는 없어, 이름 설정·가계부 만들기 도중에 누르면 그 단계의 값으로
// 받았다(내 이름이 ‘나도 정산’ 으로 저장됐다). 단톡방에서 온 말이 정확히 그 단추 이름이면 라우터 입구에서 ‘정산’ 으로 읽는다 — 그 뒤의 판정(단계 흐름·열린 수정 창·분류 단계)이
// 모두 ‘정산’ 과 같은 길을 간다. 흐름 밖에서 받는 답은 예전과 글자까지 같다(둘째 사람은 방 가계부에 들어오고 나눈 정산을 받는다 — ‘정산’ 을 보낸 것과 같다).
// 1:1 채팅과 그 밖의 말(‘나도정산’·‘내 이름 나도 정산’)은 그대로다.
function kakaoSettlementJoinTapV229176(utterance = "", payload = {}) {
  return utterance === KAKAO_SETTLEMENT_JOIN_WORD_V229176 && getKakaoBotGroupKey(payload) ? "정산" : utterance;
}

// V22.9.76 카카오 감사 1: 수입 낱말과 쓰는 말이 함께 있으면 저장하지 않고 구분을 묻는다. 단톡방은 바로답장 버튼을
// 버리므로 글로도 다시 보낼 문장을 알려 준다.
// V22.9.76 감사 B-4: 열린 수정 세션이 날짜별 목록 보기 같은 조회·이동 명령을 ‘내용 변경’ 값으로 삼켰다(‘네’ 하면 메모가 바뀜).
// 목록·요약·정산·예산·가계부 전환·메뉴 명령은 세션을 비켜 가서 원래 답을 받는다. 세션 값이 될 수 있는 말
// (‘금액 13000’, 번호, ‘취소’, ‘도움말’, ‘어제’ 같은 날짜 값)은 여기에 들지 않는다.
// V22.9.180(Codex 처음 검토 P2-2): ‘예산’ 바로 뒤(붙여 쓰거나 한 칸 띄운)에 정하는 말이 있는 꼴 — 아래 비켜 가기가 정하는 말을 적은 예산 명령만 고르게 한다.
// V22.9.181 R1: 정하는 말 뒤의 조사(‘예산설정은 50만원’)도 같은 꼴이다.
const KAKAO_BUDGET_SET_VERB_V229180 = /예산\s?(?:설정|저장|등록|변경|수정)(?:은|는|을|를)?(?=\s|$)/;
function isKakaoEditSessionBypassCommand(text = "") {
  const t = normalizeText(text);
  // V22.9.159(Codex 재검토 — 예산 단추): 예산 금액 되묻기 단추의 흐름 전용 말(‘예산으로 정하기’·‘기록으로 하기’)은 열린 수정 세션의 값이 아니다 — 세션을
  // 비켜 가 예산 단추 처리(answerKakaoBudgetAskTokenV229159)로 간다. 그 되묻기가 살아 있지 않으면 거기서 아무것도 쓰지 않고 답한다(세션은 그대로 남는다).
  // 예전에는 지난 단추를 수정 세션의 ‘내용’ 단계에서 누르면 기록의 메모가 단추 말로 바뀌었다.
  if (isKakaoBudgetAskTokenV229159(t)) return true;
  // V22.9.144 독립 검토 F3: 해 말·연도로 시작하는 금액 있는 예산 설정 명령(‘내년 1월 식비 예산 22만원’)은 아래 칸 이름 판정보다 먼저 비켜 간다.
  // ‘내년’·‘금년’ 은 칸 이름 ‘내용’·‘금액’ 과 한 글자 차이라 오타 판정이 그 칸의 값으로 잡았다(‘혹시 내용을 … 바꾸는 건가요?’ 에 ‘네’ 하면 메모가
  // 바뀜). 칸 이름을 먼저 적은 말(‘내용 내년 1월 …’)은 해 말로 시작하지 않으므로 예전처럼 세션 값이다.
  if (isKakaoBudgetYearMonthCommand(t, { leading: true })) return true;
  // V22.9.173: 지출자 한꺼번에 바꾸기·되돌리기와 그 확인 단추(‘11월 민지→준호 바꾸기’)는 기록 하나를 고치는 창의 값이 아니다(‘지출자 준호로 바꿔줘’·‘바꾸기’ 는 예전처럼 창의 값이다).
  if (isKakaoSettleBulkOverEditV229173(text)) return true;
  if (!t || startsWithKakaoEditField(t) || /^\d+\s*번?$/.test(t)) return false;
  // V22.9.164 K8(AGY A5-3a): V22.9.162 분류 물음의 정확한 꼴(‘이번 달 외식’·‘외식 얼마 썼어’·‘식비 얼마 남았어’ — parseKakaoCategoryAskV229162)은 세션 값이
  // 아니다. 예전에는 열린 수정 창이 ‘혹시 내용을 '이번 달 외식'으로 바꾸는 건가요?’ 로 받아 ‘네’ 하면 메모가 바뀌었다. 칸 이름으로 시작한 말(‘내용 이번 달 외식’)은
  // 위에서 세션 값으로 남는다. 날짜 낱말 규칙(아래)보다 먼저 본다 — 그 규칙의 말(‘이번 달’ 한 낱말)은 분류 물음 꼴이 아니라 겹치지 않는다.
  // V22.9.167 K8 L: 분류 물음의 짧은 꼴(‘식비 얼마’)은 여기서 명령으로 보지 않는다 — 예전처럼 창의 값이다(옛 꼴만 비켜 간다).
  if (parseKakaoCategoryAskV229162(t, { short: false })) return true;
  // ‘오늘’·‘어제’ 한 낱말은 요약 명령이기도 하지만, 세션 안에서는 날짜 값(1. 오늘 2. 어제 3. 그제)이다.
  if (/^(?:오늘|어제|그제|그저께|엊그제|이번\s*주|지난\s*주|이번\s*달|지난\s*달)$/.test(t)) return false;
  // V22.9.144 독립 검토 F3: 해 말·연도 + N월을 적은 금액 있는 예산 설정 명령(‘내년 1월 식비 예산 22만원’)도 예산 명령으로 비켜 간다. 예전에는
  // 기록 길의 달력 답이 먼저 받아 세션까지 오지 않았고, 이제 그 답을 건너뛰므로 세션이 ‘내용’ 값으로 삼키지 않게 한다(세션은 남는다).
  // V22.9.180(Codex 처음 검토 P2-2): 정하는 말을 적은 금액 있는 예산 설정 명령(‘예산설정 50만원’·‘예산 설정 50만원’·‘식비 예산설정 30만원’ — 예산 낱말이 들고
  // 아래 예산 처리기가 설정으로 읽는 것)도 해 말 예산 명령처럼 비켜 간다(세션은 남아 이어서 고칠 수 있다). 예전에는 붙여 쓴 꼴은 강한 기록이라 세션을 말없이
  // 끝냈고(이 판부터 예산이 되며 끝냈다는 안내도 빠졌다), 띄어 쓴 꼴은 세션이 새 기록인지 묻거나 금액을 못 알아들었다고 답했다. 정하는 말이 없는 꼴(‘예산 100만원’ —
  // V22.9.167 K1 에서 ‘내용’ 칸의 값)은 예전처럼 세션의 말이다.
  // V22.9.181 R1: 예산 낱말로 보지 않는 꼴(‘이번 달예산설정 50만원’·‘모임비예산 설정 5만원’)도 정하는 말이 있고 아래 예산 처리기가 읽으면 같다 — 예전에는 창의 값으로 물었다.
  return isKakaoDailyListCommand(t) || isRecentCommand(t) || isSummaryCommand(t) || !!parseKakaoSummaryRange(t) ||
    isSettlementCommand(t) || isBudgetCommand(t) || isKakaoBudgetSetupCommand(t) || isHouseholdSwitchCommand(t) || isCommandMenuCommand(t) ||
    isKakaoBudgetYearMonthCommand(t) || (KAKAO_BUDGET_SET_VERB_V229180.test(t) && !!parseDirectBudgetSetCommand(t));
}

// V22.9.167 K8 L: 분류 물음의 짧은 꼴보다 먼저 볼 조회 말(DB 를 부르지 않는다).
function kakaoReadCommandFirstV229167(text = "") {
  return isBudgetCommand(text) || isSettlementCommand(text) || !!parseKakaoSummaryRange(text) || isSummaryCommand(text) || isRecentCommand(text);
}

// V22.9.79 감사 A-18: ‘오늘 뭐 썼어’·‘어제 뭐 썼어’·‘오늘 기록 보여줘’·‘7월 3일 뭐 썼어’처럼 하루를 가리킨 조회가 그 날짜와 상관없이
// 방금 입력한 5건을 보여 줬다(헤더만 ‘최근 입력 내역’). 이런 말은 ‘그날 기록 보기’와 같은 목록(그날 KST 의 내 기록을 번호와 함께, 빈
// 날은 같은 짧은 안내)으로 답한다 — 아래 수정 명령 라우터에 ‘N일 기록 보기’ 꼴로 바꿔 넘긴다. 하루를 가리키지 않은 ‘최근 기록’·‘마지막’·
// ‘내 기록’·‘이번 주 뭐 썼어’는 예전처럼 최근 5건이고, 날짜 말이 둘 이상이면(‘어제 오늘 뭐 썼어’) 어느 날인지 몰라 바꾸지 않는다.
function kakaoRecentDayListUtterance(text = "") {
  if (!isRecentCommand(text)) return "";
  const t = normalizeText(text);
  const words = [...new Set(t.match(/오늘|어제|그저께|그제/g) || [])];
  const dates = [...new Set((t.match(/(?:20\d{2}\s*[.\-/년]\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일/g) || []).map((item) => item.trim()))];
  if (words.length + dates.length !== 1) return "";
  return `${words[0] || dates[0]} 기록 보기`;
}

// V22.9.79 감사 B-10: 연결된 방에서 아직 구성원이 아닌 사람(참여 전·승인 대기)이 조회·명령을 보냈을 때의 안내. 이 방 가계부는 승인 없이
// 거래를 한 번 보내면 구성원이 된다(V22.9.43, 승인 대기도 같다). 예전에는 승인 대기 사람에게 "관리자가 참여자를 승인해야"라고 해서 이미
// 쓸 수 있는 길을 막았고, 이 가계부에서 나간 이력이 있는 사람에게도 "기록을 보내면 바로 참여돼요"라고 했다(실제로는 자동으로 다시 참여하지
// 않는다 — group-links-first-record.js). 나간 이력은 이 두 경우에만 한 번 읽는다(읽지 못하면 이력 없음으로 본다).
async function kakaoRoomJoinGuideReply(env, { payload, groupKey = "", user = {}, household = {}, role = "" } = {}) {
  const departed = await kakaoRoomDepartedFromHousehold(env, groupKey, user.id, household.id);
  if (departed) {
    return kakaoText(role === "pending"
      ? "이 방 가계부 참여 승인을 기다리는 중이에요.\n이 가계부에서 나간 이력이 있어 기록을 보내도 자동으로 참여하지 않아요.\n소유자·관리자가 승인해야 기록할 수 있어요."
      : "이 가계부에서 나간 이력이 있어 이 방에서 기록을 보내도 자동으로 참여하지 않아요.\n다시 참여하려면 개인 대화에서 초대코드를 사용해 주세요.");
  }
  return kakaoNextStepReply(role === "pending"
    ? "이 방 가계부에 참여 대기 중이에요.\n승인 없이 기록을 한 번 보내면 바로 참여돼요.\n예) @말해가계부 커피 4500원"
    : "아직 이 방 가계부에 참여 전이에요.\n기록을 한 번 보내면 바로 참여돼요.\n예) @말해가계부 커피 4500원", payload);
}

// V22.9.148: 가계부가 하나도 없는 사람에게 보내는 첫 안내 — 관제는 ‘첫 안내’(FIRST_CONTACT)의 되묻기(clarify)로 센다(예전에는 ‘알 수 없음’의 ok 에
// 섞였다 — 아직 기록이 안 된 안내 단계라 성공으로 세지 않는다). 답은 그대로다.
// V22.9.182: 처음 온 사람이 보낸 글에 읽지 못하는 꼴의 금액(‘보험 12만3,400원’)이 있으면 첫 안내의 글 대신 왜 저장하지 않았는지 말한다 — 고쳐 보낸 글이 바로 첫 기록이 된다. 이름·초대·도움말처럼
// 알아듣지 못한 말의 답(reply-texts.js kakaoNoMatchGuide)이 금액 까닭을 말하지 않는 말에는 여기서도 말하지 않는다(Codex 재검토 P2-3).
function kakaoFirstContactReplyV229148(env, utterance = "", origin = "") {
  const cut = kakaoManCommaAmountTextV229182(utterance, origin);
  const text = cut && kakaoNoMatchGuide(utterance, origin).text === cut ? cut : kakaoStartText(false);
  markKakaoNluOutcomeV229148(env, "first_contact", text);
  return kakaoText(text, kakaoStartQuickReplies(false));
}

// V22.9.167 검토 R1-29·R1-30: 예문·단추 글은 nlu/transaction-parser.js kakaoTypeChoiceExamplesV229167 이 만든다 — 한 건 글은 줄머리 목록 표식을 뗀 글 앞에 구분(예전 그대로의 글),
// 여러 건 글은 묻던 조각 앞에만 구분을 붙여 다시 읽어 본 글(‘점심 8000, 지출 환불 신청 15000’ — 예전에는 글 전체 앞에 붙여 ‘수입 …’ 단추가 묻지 않던 점심까지 수입으로 저장했다).
// 다시 읽어 맞지 않으면 예문·단추 없이 한 건씩 보내 달라고 한다(안전망의 여러 건 구분 되묻기 — request-guards.js kakaoGuardTypeConflictReplyV229126 — 와 같은 줄). 본문 예문은
// 44자(한 건 글의 40자 + 구분 낱말·쉼표)까지만 보이고 그보다 길면 한 건씩 보내 달라는 줄을 쓴다 — 단추는 80자까지 그대로 둔다.
const KAKAO_TYPE_CHOICE_MULTI_V229167 = (expense, income) => `쓴 돈이면 ‘${expense}’, 들어온 돈이면 ‘${income}’처럼 헷갈린 기록 앞에만 구분을 붙여 다시 보내 주세요.`;
const KAKAO_TYPE_CHOICE_ONE_BY_ONE_V229167 = "기록을 한 건씩, 앞에 ‘지출’ 이나 ‘수입’ 을 붙여 다시 보내 주세요.";
// V22.9.167 검토 R2-23: 여러 건 글의 예문·단추는 그 글을 다시 보냈을 때와 같은 판정(해석기 + 저장 직전 안전망 + 원 요청의 엔티티)을 지날 때만 낸다 — 만든 글에 안전망이 걸리거나
// (‘용돈 10만원, 수입 받음 신발 …’ 은 다시 구분을 묻는다), 원 요청 글에 구분 말고 다른 안전망 되묻기가 걸리면(‘2080 치약 4500 환불 신청 15000’ 은 맨 금액 ‘2080’ — 만든 글은 쉼표로
// 나뉘어 2,080원이 따로 저장됐다), 요청이 기록 엔티티를 실어 왔으면(nlu 쪽에서 본다) 예문 없이 한 건씩 보내 달라고 한다. 판정 날은 받은 때의 날이다(라우터의 안전망과 같다).
// V22.9.167 검토 R2-24: 만든 글이 본문(44자)·단추(80자, 줄바꿈 글은 단추 없음) 어디에도 실릴 수 없으면 만들지 않는다(그 상한을 nlu 쪽에 준다).
function kakaoMixedTypeConfirmationReply(utterance = "", payload = {}, receivedAtMs = 0) {
  const lined = /\n/.test(String(utterance || ""));
  const choice = withKstNowAtV229153(receivedAtMs, () => {
    const today = formatDate(nowKstDate());
    const check = (example, rows) => {
      if (kakaoRecordGuardV229120(example, rows, today)) return false;
      const first = kakaoRecordGuardV229120(utterance, rows, today);
      return !first || first.kind === "type_conflict";
    };
    return kakaoTypeChoiceExamplesV229167(utterance, { payload, max: lined ? 44 : KAKAO_QR_MESSAGE_MAX_V229127, check });
  });
  if (choice && choice.one) {
    const text = choice.text;
    // V22.9.127: 단추가 보내는 글(‘지출 …’·‘수입 …’, 앞말 석 자)이 바로가기에 온전히 실릴 때만 단추를 만든다(response-builders.js kakaoQr 는 그보다 긴 글을 자른다 —
    // 잘린 글이 그대로 저장으로 이어져 금액이 달라졌다). request-guards.js kakaoGuardTypeConflictReplyV229126 과 같은 조건이다.
    const replies = text.length + 3 <= KAKAO_QR_MESSAGE_MAX_V229127 && !lined ? [["지출로 기록", `지출 ${text}`], ["수입으로 기록", `수입 ${text}`]] : [];
    // 글은 response-builders.js kakaoTypeChoiceAskTextV229127 — 40자를 넘는 문장은 잘린 예시를 보여 주지 않는다.
    return kakaoText(kakaoTypeChoiceAskTextV229127(text), replies);
  }
  const head = kakaoTypeChoiceAskTextV229127("").split("\n")[0];
  if (!choice) return kakaoText(`${head}\n${KAKAO_TYPE_CHOICE_ONE_BY_ONE_V229167}`, []);
  const longest = Math.max(choice.expense.length, choice.income.length);
  const replies = longest <= KAKAO_QR_MESSAGE_MAX_V229127 && !lined ? [["지출로 기록", choice.expense], ["수입으로 기록", choice.income]] : [];
  return kakaoText(`${head}\n${longest <= 44 ? KAKAO_TYPE_CHOICE_MULTI_V229167(choice.expense, choice.income) : KAKAO_TYPE_CHOICE_ONE_BY_ONE_V229167}`, replies);
}

// V22.9.159(제보 점검 2026-12-05 — K2b): 예산 설정이 열린 채 기록을 저장해 그 흐름을 닫았을 때 저장한 답 끝에 붙이는 한 줄.
const KAKAO_BUDGET_FLOW_STOPPED_V229159 = "예산 설정은 멈췄어요. 다시 하려면 ‘예산설정’을 보내 주세요.";

// V22.9.159(제보 점검 2026-12-05 — K2a): 예산 금액·확인 단계에서 온 강한 기록의 되묻기. 어느 쪽으로도 저장하지 않는다.
//  한 건(한 줄): 흐름은 금액 단계로 둔다(확인 단계였으면 금액 단계로 되돌린다).
//  여러 건·여러 줄: 예산 여럿을 한 번에 적은 것일 수도 있어 저장하지 않고, 흐름을 닫은 뒤 다시 보내 달라고 한다(다시 보내면 기록으로 저장된다).
// Codex 처음 검토(2026-12-05) #5: 단추는 흐름 안에서만 뜻이 있는 말을 보낸다 — [예산으로 정하기](그 흐름의 확인 단계로)·[기록으로 하기](예산 설정을 멈추고
//  다시 보내 달라고)·[취소]. 예전 단추(‘전체 예산 90만원’·‘지출 <원문>’)는 흐름 밖에서도 바로 저장되는 말이라 만료 뒤·다른 가계부·다음 달에 눌러도 그대로
//  쓰였다. 되묻기 때의 금액·달을 흐름 상태(data.ask_v229159)에 남기고, 단추를 받는 곳(guided-flows.js answerKakaoBudgetAskTokenV229159)이 흐름·가계부·달을 본다.
//  앞에 ‘지출’·‘수입’ 을 붙여 직접 보낸 한 줄은 예전처럼 그 구분대로 저장되고 흐름을 닫는다(K2b — 사람이 지금 보낸 말이다).
//  흐름을 닫을 때는 읽었던 상태가 그대로일 때만 닫는다(#9 — clearKakaoFlowStateIfUnchangedV229159).
// V22.9.181(Codex 재검토 P2-02): currentHouseholdId(지금 고른 가계부·방 가계부 — 모르면 빈 글)가 그 단계의 가계부와 다르면 한 줄도 묻지 않고 단계를 닫는다. 예전에는 옛 가계부의 단계에 다시 물었다.
async function kakaoBudgetFlowRecordAskV229159(env, { state, utterance, parsedList, user, payload, currentHouseholdId = "" } = {}) {
  const rows = Array.isArray(parsedList) ? parsedList : [];
  const text = String(utterance || "").trim();
  const moved = !!currentHouseholdId && !!state?.data?.household_id && String(state.data.household_id) !== String(currentHouseholdId);
  if (moved || rows.length !== 1 || /\n/.test(text)) {
    const closed = await clearKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state);
    const reply = [moved ? "그사이 가계부가 바뀌어 예산 설정을 멈췄어요. 이번 내용은 저장하지 않았어요." : closed ? "예산 금액을 묻는 중이라 아직 저장하지 않았어요. 예산 설정은 멈췄어요." : "예산 금액을 묻는 중이라 아직 저장하지 않았어요.", "예산이면 ‘식비 예산 30만원’처럼 한 줄에 하나씩 보내 주세요.", "기록이면 같은 내용을 다시 보내 주세요."].join("\n");
    markKakaoNluOutcomeV229148(env, "flow_question", reply);
    return { text: reply, quickReplies: [["예산설정", "예산설정"], ["오늘기록", "오늘기록"]] };
  }
  const row = rows[0];
  const amount = Math.trunc(Number(row.amount || 0));
  const category = String(state?.data?.category || "__total");
  const won = amount % 10000 === 0 ? `${amount / 10000}만원` : `${amount}원`;
  await saveKakaoFlowState(env, user.id, payload, {
    flow: "budget_setup",
    step: "amount",
    data: { household_id: state?.data?.household_id, month: state?.data?.month, category, ask_v229159: { amount, month: currentMonthKst() } },
    attempts: Number(state?.attempts || 0),
  });
  const reply = [
    "예산 금액을 묻는 중이라 아직 저장하지 않았어요.",
    `${category === "__total" ? "전체" : category} 예산을 ${won}으로 정하려면 ‘${KAKAO_BUDGET_ASK_SET_V229159}’를 눌러 주세요.`,
    `${row.type === "income" ? "들어온" : "쓴"} 돈 기록이면 ‘${KAKAO_BUDGET_ASK_RECORD_V229159}’를 누른 뒤 같은 내용을 다시 보내 주세요.`,
  ].join("\n");
  markKakaoNluOutcomeV229148(env, "flow_question", reply);
  return { text: reply, quickReplies: [[KAKAO_BUDGET_ASK_SET_V229159, KAKAO_BUDGET_ASK_SET_V229159], [KAKAO_BUDGET_ASK_RECORD_V229159, KAKAO_BUDGET_ASK_RECORD_V229159], ["취소", "취소"]] };
}

// V22.9.181 R1: 열린 흐름이 있어도 예산 처리기로 바로 보낼 예산 명령인가(DB 를 부르지 않는다). 이름 단계 = 예산 명령이면 모두. 예산 설정 단계 = 정하는 말(설정·저장·등록·변경·수정)이
// 있고, 한 분류의 금액을 묻는 중이면 그 명령이 분류나 ‘전체’ 를 적었을 때만. 그 밖의 흐름(만들기·참여·고르기)은 부르는 곳이 먼저 끊는다.
function kakaoBudgetPassesFlowV229181(facts = {}, state = null) {
  if (!facts.exactBudget || !state) return false;
  if (state.flow === "member_alias") return true;
  // V22.9.185 N2: 금액을 아직 묻지 않은 단계(무엇을 정할지·어느 분류인지)에서는 정하는 말이 없는 예산 명령(‘예산 50만원’·‘식비 예산 30만원’)도 뜻이 하나다. 예전에는 버튼을 누르라거나 분류를 못 찾았다고 답했다.
  if (state.flow === "budget_setup" && ["root", "category", "category_custom"].includes(String(state.step || ""))) return true;
  if (state.flow !== "budget_setup" || !KAKAO_BUDGET_SET_VERB_V229180.test(normalizeText(facts.utterance))) return false;
  const asked = String(state.data?.category || "__total");
  if (!["amount", "confirm"].includes(String(state.step || "")) || asked === "__total") return true;
  return parseDirectBudgetSetCommand(facts.utterance)?.category !== "__total" || /전체|총/.test(facts.utterance);
}

// V22.9.181 R1: 저장하지 않고 답하는 명령 판정(kakao/command-guard-v229181.js)의 답. 예산 금액을 묻는 중이면 그 단계의 답(V22.9.159)이 먼저다 — 여러 줄 글은 저장하지 않고 단계를 닫은 뒤 한 줄씩
// 다시 받고, 분류를 적지 않은 한 줄(‘예산정하기 20만원’)은 그 금액으로 정할지 단추로 묻는다. 그 밖에는 열린 수정 창·흐름을 그대로 두고 아무것도 만들거나 쓰지 않는다(처음 온 사람의
// 계정·방 가계부도 만들지 않는다).
async function kakaoCommandGuardReplyV229181(env, { kind = "", utterance = "", payload = {}, trustedKakaoCaller = false } = {}) {
  const lines = String(utterance || "").split(/\r?\n/).filter((line) => line.trim()).length;
  const senderKey = getKakaoUserKey(payload);
  const flowFirst = lines > 1 ? !["reauth", "reauth_mixed"].includes(kind) : kind === "budget_guide" && /^예산/.test(normalizeText(utterance));
  if (flowFirst && senderKey && env?.SUPABASE_URL && env?.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const user = await ensureUser(env, senderKey, getKakaoNickname(payload), getKakaoIdentityAliases(payload, senderKey), { seedChatFirst: false, create: false, trustedKakaoCaller });
      const state = user?.id ? await getKakaoFlowState(env, user.id, payload) : null;
      if (state?.flow === "budget_setup" && ["amount", "confirm"].includes(String(state.step || ""))) {
        const parsedList = lines > 1 ? [] : parseMultipleTransactions(normalizeText(utterance), payload);
        const groupKey = getKakaoBotGroupKey(payload);
        const currentHouseholdId = lines > 1 ? "" : groupKey ? String((await readKakaoGroupFirstSnapshot(env, groupKey)).link?.household_id || "") : await getKakaoSelectedHouseholdId(env, user.id);
        const ask = await kakaoBudgetFlowRecordAskV229159(env, { state, utterance, parsedList, user, payload, currentHouseholdId });
        return kakaoText(ask.text, ask.quickReplies || []);
      }
    } catch (_) {
      // 흐름을 읽지 못해도 아래 답은 맞다(아무것도 저장하지 않았다).
    }
  }
  const text = kakaoCommandGuardTextV229181(kind);
  markKakaoNluOutcomeV229148(env, "record_guard", text);
  return kakaoText(text, kakaoCommandGuardQuickRepliesV229181(kind));
}

// V22.9.162 ②: 분류 물음의 앞 낱말이 그 가계부의 지출 분류 이름과 정확히 같은지(정규화한 글자 같음). 기본 분류(수입 이름 뺌)와 카카오 기본 ‘기타지출’ 은 읽지 않고 보고,
// 아니면 사용자 분류(분류 표·저장 목록·키워드 카드 — 저장 길이 분류로 쓰는 이름)를 한 번 읽는다. 기간·예산 같은 흔한 앞 낱말과 명령 낱말(이번 달 요약·정산·기록 등 — 같은 이름의 사용자 분류가 있어도 그 명령이 이긴다)은 읽지 않고 예전 길로 보낸다.
const KAKAO_CATEGORY_ASK_SKIP_WORDS_V229162 = new Set(["이번달", "이번", "이달", "요번달", "지난달", "저번달", "지지난달", "저저번달", "오늘", "어제", "그제", "그저께", "내일", "이번주", "지난주", "저번주", "주말", "올해", "작년", "요즘", "최근", "방금", "아까", "총", "전체", "모두", "다", "돈", "나", "내가", "우리", "합계", "예산", "남은", "잔액", "지출", "수입", "요약", "정산", "기록", "내역", "목록", "리포트", "보고서", "분석", "현황", "통계", "분류", "카테고리", "결산", "예산현황", "잔고", "남은돈", "가계부", "도움말", "설명서", "메뉴", "수입내역", "지출내역", "전체요약", "월간", "주간"]);
const KAKAO_INCOME_DEFAULT_CATEGORIES_V229162 = new Set(["급여", "상여/보너스", "용돈수입", "환급", "이자배당", "부업/매출"]);
async function resolveKakaoAskCategoryV229162(env, householdId = "", input = "", { short = false } = {}) {
  const key = normalizeText(input);
  if (!key || KAKAO_CATEGORY_ASK_SKIP_WORDS_V229162.has(key)) return "";
  const defaults = [...DEFAULT_CATEGORIES.filter((name) => !KAKAO_INCOME_DEFAULT_CATEGORIES_V229162.has(name)), "기타지출"];
  const hit = defaults.find((name) => normalizeText(name) === key);
  if (hit) return hit;
  // V22.9.167 K8(L — 결정 5): 예산 명령과 같은 분류 별칭(household-budget-commands.js — ‘카페’ → ‘카페/간식’)도 본다. 같은 이름의 사용자 분류가 있으면 그 이름이
  // 먼저다(사용자 분류를 읽은 뒤에 별칭을 본다 — 읽기 수는 예전과 같다). 예전에는 ‘카페 얼마 썼어’ 가 이번 달 요약, ‘카페 얼마’ 가 못 알아들음이었다.
  const alias = normalizeText(kakaoCategoryAliasV229167(key));
  const aliasHit = alias !== key ? defaults.find((name) => normalizeText(name) === alias) || "" : "";
  // 짧은 꼴(‘식비 얼마’ — parseKakaoCategoryAskV229162 의 short)은 기본 분류 이름(위)·별칭일 때만 받는다. 그 밖의 낱말(‘커피 얼마’·‘이거 얼마’)은 사용자 분류를
  // 읽지 않고 빈 값 — 부르는 곳이 예전 답으로 간다(같은 답에 DB 호출이 늘지 않게). 사용자 분류 이름의 물음은 긴 꼴(‘모임비 얼마 썼어’)이 받는다.
  if (short && !aliasHit) return "";
  if (!householdId || !hasDatabaseRoom(env, 2)) return aliasHit;
  try {
    const rows = await fetchCustomCategories(env, householdId, { includeKeywordCards: true });
    const names = safeArray(rows).filter((row) => row?.type !== "income").map((row) => String(row?.name || "").trim()).filter(Boolean);
    return names.find((name) => normalizeText(name) === key) || aliasHit || (alias !== key ? names.find((name) => normalizeText(name) === alias) : "") || "";
  } catch (_) {
    return aliasHit;
  }
}

// V22.9.162 ②: 그 분류 한 장(domain/budgets.js kakaoCategoryAskTextV229162). 읽기는 저장 답 한 줄(①)과 같은 함수다(예산 1·그 달 기록 1, 환불은 플래그가 켜진 곳만).
// 기록이 1,000행에 닿으면 숫자 대신 안내 한 줄. 단추는 이미 있는 명령이다.
async function kakaoCategoryAskReplyV229162(env, household = {}, ask = {}) {
  const last = ask.month === "last";
  const month = last ? shiftMonthString(currentMonthKst(), -1) : currentMonthKst();
  const label = last ? "지난달" : "이번 달";
  const buttons = last ? [["지난달 요약", "지난달 요약"], ["이번달요약", "이번달요약"]] : [["남은예산", "남은예산"], ["이번달요약", "이번달요약"]];
  let result;
  try { result = await kakaoCategoryMonthDataV229162(env, household.id, month); } catch (_) { result = { status: "failed" }; }
  let text;
  if (result?.status === "capped") text = `${label} 기록이 많아 웹 가계부에서 확인해 주세요.`;
  else if (result?.status !== "ok") {
    // 실패 문장에는 분류 이름을 넣지 않는다 — 관제 판정은 표시(read_failed)로 하지만, 판정 낱말이 든 답 글 줄에 사용자가 지은 이름을 끼우지 않는다(validate-v229148-first-record 6-b″).
    text = "지금은 지출을 불러오지 못했어요. 잠시 후 다시 물어봐 주세요.";
    markKakaoNluOutcomeV229148(env, "read_failed", text);
    return kakaoText(text, buttons);
  } else {
    const usage = kakaoCategoryUsageV229162(result.data.rows, result.data.budgets, ask.category, { refundDeductions: result.data.refundDeductions });
    text = kakaoCategoryAskTextV229162(usage, label);
    // V22.9.185 N9: 그 분류의 기록이 하나도 없으면, 그 말이 든 다른 분류의 기록이 있는지 한 번 더 읽어 알린다(택시를 교통으로 적어 온 가계부의 ‘택시 0원’).
    const other = usage.count ? "" : await kakaoAskOtherCategoryLineV229185(env, household.id, { word: ask.category, month });
    if (other) text += `\n${other}`;
  }
  markKakaoNluOutcomeV229148(env, "handled", text);
  return kakaoText(text, buttons);
}

// 안내 주제의 답(V22.9.167 K8 M 의 글 그대로 — V22.9.185 에 두 곳이 함께 쓰려고 뺐다).
// V22.9.167 검토 R2-17: 조회 전용 구성원에게는 기록을 지우거나 고치는 예문 줄(‘예) 삭제 01번’·‘예) 수정 01번 분류 외식’)을 싣지 않는다 — 그대로 보내면 권한 막음 글이다(R1-15 로
// 이 안내가 조회 전용 구성원에게도 보이게 됐다). 나머지 줄은 그대로다.
function kakaoHelpTopicReplyV229185(env, topic, accessRole = "") {
  const text = accessRole === "viewer" ? topic.text.split("\n").filter((line) => !line.startsWith("예) ")).join("\n") : topic.text;
  markKakaoNluOutcomeV229148(env, "hint", text);
  return kakaoText(text, KAKAO_HELP_TOPIC_QUICK_V229167);
}

// V22.9.185 N9: 대상을 적은 지출 물음의 답. 이번 달·지난달의 기본 분류 하나(‘식비로 얼마 썼어’)는 위 분류 한 장(예산이 든 답)과 같은 답이고, 그 밖은 물은 것만 센 글이다
// (ask-target-v229185.js — 읽기 둘). 예전 요약이 나은 물음(혼자 쓰는 가계부의 ‘내가 얼마 썼어’)은 null.
async function kakaoAskTargetReplyV229185(env, household = {}, user = {}, ask = {}) {
  const defaults = [...DEFAULT_CATEGORIES.filter((name) => !KAKAO_INCOME_DEFAULT_CATEGORIES_V229162.has(name)), "기타지출"];
  const categoryOf = (word) => { const key = normalizeText(word), alias = normalizeText(kakaoCategoryAliasV229167(key)); return defaults.find((name) => normalizeText(name) === key) || defaults.find((name) => normalizeText(name) === alias) || ""; };
  const words = safeArray(ask.words), category = !ask.me && words.length ? categoryOf(words.join(" ")) || categoryOf(kakaoAskWordFormsV229185(words.join(" ")).at(-1).label) : "";
  const thisMonth = currentMonthKst(), lastMonth = shiftMonthString(thisMonth, -1);
  const month = [thisMonth, lastMonth].find((value) => ask.range.start === `${value}-01` && ask.range.end === nextMonthStart(value));
  if (category && month) return kakaoCategoryAskReplyV229162(env, household, { category, month: month === lastMonth ? "last" : "this" });
  const text = await kakaoAskTargetReplyTextV229185(env, household, user, ask, { categoryOf });
  if (!text) return null;
  markKakaoNluOutcomeV229148(env, "handled", text);
  return kakaoText(text, month === thisMonth ? [["남은예산", "남은예산"], ["이번달요약", "이번달요약"]] : [["이번달요약", "이번달요약"]]);
}

// V22.9.165 Codex 처음 검토 K1-①: 라우터(handleKakaoSkill) 앞머리의 판정을 한 함수로 모은다 — 라우터와 분류 단계 단추(edit-flow-v4.js openKakaoCategoryStepV229165 — 단추 글이
// 열린 창의 분류 고르기로 그대로 닿는 이름만 단추로 낸다, kakaoCategoryStepButtonReachesV229165)가 같은 판정을 쓴다. DB 를 부르지 않는다. 판정·순서는 예전 라우터 그대로다
// (본인 확인 번호·되묻기 앞 거절 셋(early)이면 그 뒤 판정은 하지 않는다 — 라우터가 바로 답한다).
// V22.9.188: fxOn = 외화 한 줄(fx-line-v229188.js)이 켜져 있는가 — 읽히는 외화 말은 기록 0건으로 두고(facts.fxV229188) 모르는 말과 같은 길로 보낸다.
function kakaoRouteFactsV229165(rawText = "", payload = {}, receivedAtMs = 0, { tooLong, fxOn = false } = {}) {
  const raw = String(rawText || "");
  let utterance = kakaoSettlementJoinTapV229176(normalizeKakaoButtonLabel(stripLeadingCommand(raw.trim())), payload);
  // V22.9.168 T5: 저장 직전 안전망의 길이 상한(1,500자)보다 긴 말은 해석·본인 확인 번호·흐름보다 먼저 짧은 안내로 답한다(request-guards.js kakaoTooLongV229168 —
  // 예전에는 안전망이 판정하지 않아 그대로 저장됐다). 라우터가 바로 답한다 — DB 를 부르지 않는다.
  // V22.9.168 검토 R1-12·R1-13: 길이는 단추 이름 다듬기(앞 그림 글자 떼기) 전의 받은 글로 잰다(kakaoTooLongV229168 이 봇 부르기·명령 머리만 뗀다 — 예전에는 다듬은 뒤에 재
  // ‘😀 + 1,500자’ 가 지나갔다). 공통 입구(handleKakaoSkillStable)가 정한 결정을 받으면 그대로 쓴다 — 반복 방지·늦은 답·지표 쓰기와 같은 결정이다(결정을 받지 않고 부르는 곳 —
  // 분류 단계 단추의 판정 — 은 같은 함수로 같은 글을 잰다).
  if (typeof tooLong === "boolean" ? tooLong : kakaoTooLongV229168(raw)) return { raw, utterance, roomReauth: null, early: "too_long", commandText: "", preParsedList: [] };
  // V22.9.181 R3: 예산 설정 단계의 전용 단추(글 전체가 정확히 ‘예산 금액 30만원’·‘설정하기(kqmtb)’ 꼴 — budget-buttons-v229181.js)는 해석·수정 창·다른 단계·첫 기록보다 먼저 받는다.
  const budgetButtonV229181 = parseKakaoBudgetButtonV229181(raw);
  if (budgetButtonV229181) return { raw, utterance, roomReauth: null, early: "budget_button", budgetButtonV229181, commandText: "", preParsedList: [] };
  // V22.9.154: ‘본인확인 123456’(웹 화면에서 받은 번호를 채팅으로 보내는 본인 확인)은 기록 해석·수정 창·흐름보다 먼저 받는다 — 번호가 금액으로
  // 저장되지 않게. 1:1·방 같은 길이고, 방 들이기·사용자 만들기도 하지 않는다(auth/room-reauth.js).
  // Codex 검토(P1): 해석은 카카오가 보낸 원문으로 한다 — ‘기록 본인확인 …’ 처럼 기록 머리를 붙인 말은 명령이 아니다(예전 길).
  const roomReauth = parseRoomReauthUtteranceV229154(raw);
  if (roomReauth) return { raw, utterance, roomReauth, early: "room_reauth", commandText: "", preParsedList: [] };
  // V22.9.141 (독립 검토 1): 사람이 ‘수정 NN번 …’ 으로 보낸 한 줄 명령인지 — stripLeadingCommand 가 ‘수정’ 을 떼어 ‘NN번 …’ 이 되므로 원문에서 본다.
  // 수정 창의 ‘선택’ 단계는 이 명령을 예전처럼 기록 경로로 넘기고, ‘수정’ 없이 온 ‘N번 …’ 은 그 창의 답으로 보아 붙잡는다.
  const explicitEdit = /^\/?수정\s+\d{1,3}\s*번/.test(stripKakaoBotMention(raw.trim()));
  // V22.9.93 Q-35: 고치고 지우는 말은 전각 숫자와 끝 문장부호를 다듬어 읽는다(저장 원문은 utterance 그대로다).
  let commandText = kakaoEditInputTextV4(utterance);
  const separatePurchaseCommand = parseKakaoSeparatePurchaseCommand(utterance);
  // V22.9.173: 여러 기록을 한꺼번에 바꾸는 말과 그 확인 단추(settle-commands-v229173.js)는 기록으로 읽지 않는다 — 이름에 든 수(‘지수 10 지출 모두 …’)가 금액으로 읽혀
  // 방 기록·첫 기록 길이 명령보다 먼저 저장했다. 그 꼴은 글 전체가 맞아야 하고, 금액이 든 말(‘정산 완료 3만원’)은 그 꼴이 아니다.
  const settleBulkCommand = !separatePurchaseCommand && (isKakaoSettleBulkCommandV229173(utterance) || isKakaoBulkButtonWordV229173(utterance));
  const notRecord = !!separatePurchaseCommand || settleBulkCommand;
  // V22.9.181 R1: 정확한 꼴이 아닌 본인 확인 번호(‘본인확인:123456’)와, 명령에 가깝지만 처리기가 읽지 못하는 말(‘예산정하기 20만원’·‘01번금액5000원’)과 명령·기록이 한 메시지에 섞인 글은 기록 해석보다 먼저 가린다 — 라우터가 아무것도
  // 저장하지 않고 답한다. 받은 글(raw)로 본다(‘수정’ 머리·줄 바꿈이 있어야 한다). exactBudget = 예산 처리기가 읽는 명령 하나 — 아래 라우터가 첫 기록·방 기록과 이름·만들기 흐름에
  // 넘기지 않는다. 기록 해석(preParsedList)과 강한 기록 판정은 그대로 둔다(그 값으로 고르는 길 — 열린 수정 창·읽기 묶음 — 이 바뀌지 않게).
  const commandGuardV229181 = notRecord ? { kind: "" } : kakaoCommandGuardV229181(raw);
  if (commandGuardV229181.kind) return { raw, utterance, roomReauth: null, early: "command_guard", commandGuardV229181: commandGuardV229181.kind, commandText, preParsedList: [] };
  const exactBudget = !!commandGuardV229181.budget;
  // V22.9.153 적용 3(Codex 재검토 P1): 본 처리의 해석·안전망도 늦은 답과 같은 요청 기준 시각(받은 때 — handleKakaoSkillStable 이 본문을 읽기 전에 잡는다)으로 본다.
  // 늦은 답에만 받은 때를 써서, 12월 31일 23:59:59 에 받고 본문을 읽는 사이 자정을 넘기면 저장일은 1월 1일·늦은 답 단추는 12월 31일이었다. 동기 작업 한 번 동안만
  // 쓰고 되돌린다(nlu/date-payment.js withKstNowAtV229153 — 다른 요청·비동기 뒤로 새지 않는다).
  const atReceivedV229153 = (task) => withKstNowAtV229153(receivedAtMs, task);
  // V22.9.188: 읽히는 외화 한 건(‘라멘 2400엔’·‘호텔 $180’)이면 이 말로 저장할 기록은 없다. 기호는 낱말로 바꿔 두 꼴이 같은 길로 간다. 열린 수정 창·예산 단계·새 사람의 첫 안내는 예전처럼 먼저 받는다.
  const fxV229188 = fxOn && !notRecord && !exactBudget ? readKakaoFxV229188(utterance) : null;
  if (fxV229188) { utterance = kakaoFxWordTextV229188(fxV229188, utterance); commandText = kakaoEditInputTextV4(utterance); }
  const preParsedList = notRecord || fxV229188 ? [] : atReceivedV229153(() => parseMultipleTransactions(utterance, payload));
  // V22.9.76 카카오 감사 3: "어제수정 01번 금액 5000"·"10월20일수정 …"처럼 날짜와 수정 명령을 붙여 쓴 말은 아래 두
  // 기록 거절 안내가 아니라 수정 흐름으로 보낸다.
  const editLikeUtterance = !notRecord && looksLikeKakaoEditCommandV4(commandText);
  const facts = { raw, utterance, roomReauth: null, explicitEdit, commandText, separatePurchaseCommand, settleBulkCommand, preParsedList, editLikeUtterance, exactBudget, fxV229188, early: "" };
  // 한 건 해석(parseTransaction)은 아래 두 거절 판정이 같은 결과를 본다 — 한 번만 읽는다.
  let alone = null;
  const parsedAlone = () => (alone ||= atReceivedV229153(() => parseTransaction(utterance, payload)));
  if (!notRecord && !editLikeUtterance && (preParsedList.blocked?.message === "transaction_type_confirmation_required" || (!preParsedList.length && parsedAlone().message === "transaction_type_confirmation_required"))) {
    // V22.9.168 검토 R1-15: 기록하지 말라는 말·예시라는 말이 든 글(request-guards.js kakaoNoRecordGuardV229168 — 저장 직전 안전망의 no_record 와 같은 판정)은 구분 되묻기보다 그 안내가
    // 먼저다. 예전에는 ‘환불 아직 15000원 기록하지 마’ 에 ‘지출 환불 아직 15000원 기록하지 마’ 를 예문으로 주고, 그 예문을 보내면 다시 안전망이 막아 0건이었다. DB 를 부르지 않는다.
    const noRecord = kakaoNoRecordGuardV229168(utterance);
    if (noRecord) return Object.assign(facts, { early: "no_record", noRecordGuard: noRecord });
    facts.early = preParsedList.blocked?.reason === "mixed_cues" ? "type_mixed" : "type_cancel";
    return facts;
  }
  // V22.9.144 V122:K-5: ‘내년 1월 식비 예산 22만원’·‘2027년 1월 식비 예산 22만원’ 은 기록 파서가 해 말·연도 + 달(날 없음)을 ‘달력에 없는 날짜’ 로
  // 보아 아래 예산 처리기(parseDirectBudgetSetCommand)까지 가지 못했다. 그 달 말 하나 때문에 이 답이 되는 금액 있는 예산 설정 명령이면 건너뛴다
  // (isKakaoBudgetYearMonthCommand — 그 꼴을 떼고 남은 말을 기록 파서의 날짜 말 판정으로 다시 본다). 그 말은 열린 수정 창·단계 흐름도 비켜 가
  // 아래 예산 처리기가 받고, 기록으로 저장하지 않는다. 날을 적은 말(‘2월 30일 …’·‘2월 30 예산’·‘내년 2월 30 …’·‘2/30 …’·‘2.30 …’)과
  // 1~12 밖의 달(‘2027년 13월 …’)은 예전처럼 이 답이다(독립 검토 F1·F2). 예산 명령 판정은 그 말을 받는 아래 예산 처리기와 같은 때(지금)로 본다(V22.9.153 적용 3).
  // V22.9.181 R4: 판정은 늦은 답과 같은 함수다(request-guards.js kakaoInvalidDateV229181).
  if (!notRecord && !editLikeUtterance && kakaoInvalidDateV229181(utterance, preParsedList, parsedAlone, exactBudget)) {
    facts.early = "invalid_date";
    return facts;
  }
  // V22.9.95 R-20: 외화 금액(‘커피 $100’·‘USD 100 커피’)이 하나라도 있는 말은 금액을 읽지 않고 되묻는다(직접·방 같은 입구). 예전에는 $ 를 지운
  // 숫자가 원화로 저장됐다(100원). 고치는 말·예산 말도 같다. 열린 수정 세션·단계 흐름은 그대로 두므로 원화로 다시 보내면 이어진다.
  // V22.9.188: 서버가 만든 무작위 값(확인 번호·초대코드·단추 표식)에 든 ‘5cad’ 는 돈이 아니다.
  if (!settleBulkCommand && foreignCurrencyAmountIn(kakaoFxWithoutCodesV229188(utterance))) { facts.early = "foreign"; return facts; }
  // V22.9.181 R5: 이어 쓴 금액을 일부만 읽을 기록(‘적금 2천만3천원’·‘커피 500 000원’)은 날짜를 못 읽은 글처럼 먼저 되묻는다 — 열린 수정 창이 그 글을 값으로 읽지 않게.
  if (!notRecord && !editLikeUtterance && kakaoCutAmountV229181(utterance, preParsedList, { named: true })) { facts.early = "amount_cut"; return facts; }
  const strongTransactionInput = isStrongKakaoTransactionInput(commandText, preParsedList);
  // V22.9.120: 저장 직전 안전망(request-guards.js kakaoRecordGuardV229120). DB 를 읽지 않는 판정이라 여기서 한 번 보고, 아래 저장 직전 세 곳에서만 쓴다.
  // V22.9.120 통합 수정: 판정한 오늘을 이 요청에 남겨, 같은 요청의 거절 답 예시(V22.9.119, response-builders.js)를 안전망으로 다시 볼 때 같은 날을 쓴다.
  const guardTodayV229120 = atReceivedV229153(() => formatDate(nowKstDate()));
  // V22.9.181 R3: 단톡방의 맨 ‘30만원’·‘50만원’·‘100만원’(앞 판의 예산 금액 단추가 보내던 글)도 저장하기 직전에 한 번 묻는다(budget-buttons-v229181.js).
  let recordGuard = !notRecord ? kakaoRoomBareAmountAskV229181(raw, payload) || atReceivedV229153(() => kakaoRecordGuardV229120(utterance, preParsedList, guardTodayV229120)) : null;
  // V22.9.188: ‘커피 60 리라’·‘딤섬 150 홍콩달러, 커피 20 홍콩달러’ 의 작은 수는 외화라서 막은 것으로 답한다(‘정말 60원이면 원을 붙여 달라’ 가 아니다).
  if (fxOn && recordGuard?.kind === "small_amount" && foreignCurrencyAmountIn(utterance, { words: true })) recordGuard = { ...recordGuard, kind: "currency" };
  // V22.9.133(사용자 2026-11-20 "한 번 눌러 새로 시작"): 가계부가 삭제·해제된 방의 ‘이 방에서 새로 시작’ — 정확히 그 말일 때만이다. ‘시작’ 이 든 말이라
  // 설명서·시작·공개 안내·열린 수정 창 판별보다 먼저 가려 두고, 처리는 사용자 행을 얻은 뒤(아래 시작 명령 앞)에서 한다.
  const roomRestartCommand = !strongTransactionInput && !separatePurchaseCommand && !editLikeUtterance && isKakaoRoomRestartCommandV229133(utterance);
  // 설명서 낱말(아래 라우터의 manualTopic — 빈 말이 아닐 때만 쓰인다)도 같은 판정이다.
  const manualTopic = strongTransactionInput || roomRestartCommand ? ""
    : kakaoManualTopic(raw) || kakaoManualTopic(utterance) || (isInputExampleCommand(utterance) ? "record" : "");
  return Object.assign(facts, { strongTransactionInput, guardToday: guardTodayV229120, recordGuard, roomRestartCommand, manualTopic: utterance ? manualTopic : "" });
}

// V22.9.188: 외화 답의 단추가 보낼 문장이 라우터에서 되묻기·명령·안내로 빠지지 않고 한 건의 기록으로 읽히면 그 기록, 아니면 null(저장 직전 안전망까지 같은 판정이다. DB 를 부르지 않는다).
function kakaoRecordSentenceRowV229188(sentence = "", payload = {}, receivedAtMs = 0) {
  const facts = kakaoRouteFactsV229165(sentence, payload, receivedAtMs);
  if (facts.early || facts.roomReauth || facts.recordGuard || facts.manualTopic || facts.exactBudget || facts.editLikeUtterance || facts.separatePurchaseCommand || facts.settleBulkCommand) return null;
  return facts.preParsedList.length === 1 && !facts.preParsedList.blocked ? facts.preParsedList[0] : null;
}

// V22.9.181 R2: 열린 수정 창을 닫지 못해 새 물음을 열지 않은 답.
function kakaoEditWindowStuckReplyV229181(env) {
  markKakaoNluOutcomeV229148(env, "read_failed", KAKAO_EDIT_WINDOW_STUCK_TEXT_V229181);
  return kakaoText(KAKAO_EDIT_WINDOW_STUCK_TEXT_V229181, [["취소", "취소"]]);
}

// V22.9.165 Codex 처음 검토 K1-①: 열린 수정 창이 이 말을 받는가(예전 라우터의 조건 그대로 — 설명은 라우터의 그 자리). 라우터와 분류 단계 단추가 같은 판정을 쓴다.
// V22.9.185 N5: ‘수정 02번 금액 12000’ 처럼 ‘수정’ 과 번호를 적은 한 줄은 열린 창의 답이 아니라 그 기록을 고치는 명령이다 — 창이 없을 때와 같은 길로 보낸다(그 길이 창을 닫거나 새 기록의 창으로
// 바꾼다). 예전에는 붙여 쓴 ‘수정02번 …’ 만 그랬고, 띄어 쓴 꼴은 ‘지금은 01번 기록을 고치고 있어요’ 로 막았다(같은 번호여도). ‘수정’ 없이 온 ‘02번 12000원으로 바꿔줘’ 는 예전처럼 창이 받아 다른 기록이라고 알린다(V93:Q-42).
const kakaoExplicitEditLineV229185 = (facts = {}) => !!facts.explicitEdit && Number(parseKakaoEditCommandV4(String(facts.commandText || ""))?.seq) > 0;
function kakaoEditSessionTakesV229165(facts = {}) {
  if (kakaoExplicitEditLineV229185(facts)) return false;
  const utterance = String(facts.utterance || ""), commandText = String(facts.commandText || "");
  return !facts.separatePurchaseCommand && !facts.roomRestartCommand && !isKakaoEditSessionBypassCommand(utterance) && !parseKakaoGuardedCategoryEditV229162(commandText, { original: utterance }) && !parseKakaoCategoryStepOpenV229165(commandText) && (!!facts.strongTransactionInput || !kakaoCategoryButtonLikeV229163(commandText, { original: utterance })) &&
    (isKakaoSessionSeqReplyV4(commandText) || (!parseKakaoEditCommandV4(commandText) && !parseKakaoDeleteCommandV4(commandText) && !parseKakaoRestoreCommandV4(commandText)));
}

// V22.9.165 Codex 처음 검토 K1-①: 분류 단계 단추 글(‘외식(01번)’ — edit-session-v4.js kakaoCategoryStepPickTextV229165)이 라우터를 지나 열린 창의 분류 고르기로 그대로
// 닿는가. 본인 확인 번호·되묻기 앞 거절·설명서·창을 비켜 가는 말(목록·요약 명령, 수정·삭제·복구 명령, 분류 단추 꼴 …)이 되거나, 기록으로 읽히거나(창이 닫힌 뒤 누르면
// 저장될 수 있다), 창에 닿는 글이 단추 꼴 그대로가 아니면 그 이름은 단추로 내지 않는다 — 예전에는 분류 이름 ‘복구’ 단추가 다른 기록을 되살렸다. 사람이 그 이름을 치면
// 예전처럼 그 말의 길이다(추적표). 라우터와 같은 함수로 보므로 어긋날 수 없다. DB 를 부르지 않는다.
// 라우터는 같은 판정(kakaoCategoryStepPickFactsV229165)으로, 창이 받지 않은(창이 없거나 끝난) 단추 글에 아무것도 하지 않고 답한다 — 단추로 낸 글은 그 밖의 길에 가지 않는다.
function kakaoCategoryStepPickFactsV229165(facts = {}) {
  if (!facts.utterance || facts.early || facts.manualTopic || facts.preParsedList?.length || facts.preParsedList?.blocked || !kakaoEditSessionTakesV229165(facts)) return null;
  // 단톡방은 봇 부르기를 앞에 붙여 보낼 수 있다 — 봇 부르기만 떼고 본다(explicitEdit 와 같은 다듬기). 그 밖의 글자가 더 있으면 단추 글이 아니다.
  const own = parseKakaoCategoryStepPickV229165(stripKakaoBotMention(String(facts.raw || "").trim()));
  const sent = parseKakaoCategoryStepPickV229165(kakaoEditSessionTextV4(facts.utterance) || facts.utterance);
  return own && sent && own.name === sent.name && own.seq === sent.seq && own.mark === sent.mark ? own : null;
}
// Codex 재검토 R2-K3: 단추로 낼 글은 라우터가 창에 넘길 글(kakaoEditSessionTextV4(utterance) || utterance)이 그 글 그대로일 때만이다. 예전에는 두 쪽에서 봇 부르기를
// 떼고 이름·번호만 견줘, 분류 ‘말해가계부 외식’ 의 단추 글이 1:1 에서는 ‘외식(01번)’ 으로 창에 닿아 다른 분류 ‘외식’ 이 되었다(단톡방에서는 ‘말해가계부 외식’ — 같은
// 단추가 대화마다 다른 분류). 이제 그런 이름은 단추가 없다(이름을 치면 예전 길). 봇 부르기를 붙여 오는 꼴(‘@말해가계부 ’ + 글)은 따로 보지 않아도 같다 — 창에 넘길 글이
// 보낸 글 그대로라면 그 글에는 뗄 봇 부르기가 없고(stripKakaoBotMention 이 바꾸지 않는다), 봇 부르기를 붙인 글은 한 번 떼면 이 글이 되어 같은 판정을 지난다(검사가 두 꼴을 함께 본다).
function kakaoCategoryStepButtonReachesV229165(text = "") {
  const facts = kakaoRouteFactsV229165(text);
  return !!kakaoCategoryStepPickFactsV229165(facts) && (kakaoEditSessionTextV4(facts.utterance) || facts.utterance) === String(text);
}

async function handleKakaoSkill(request, env, { canDeferSave = false, usage = null, receivedAtMs = 0, tooLong } = {}) {
  const handlerStartedAt = Date.now();
  const payload = await readJson(request);
  const origin = publicBaseUrl(env, new URL(request.url));
  // V22.9.165 Codex 처음 검토 K1-①: 앞머리 판정(본인 확인 번호·기록 해석·되묻기 앞 거절 셋·저장 직전 안전망·방 새로 시작·설명서)은 kakaoRouteFactsV229165 한 곳에서
  // 한다 — 분류 단계 단추(edit-flow-v4.js)가 같은 판정으로 단추 글이 열린 창에 닿는지 본다. 판정·답·순서는 예전 그대로다(설명은 그 함수에 옮겼다).
  // V22.9.168 검토 R1-13: 공통 입구가 정한 길이 결정(tooLong)을 넘긴다.
  const routeFacts = kakaoRouteFactsV229165(String(payload?.userRequest?.utterance || payload?.utterance || ""), payload, receivedAtMs, { tooLong, fxOn: kakaoFxOnV229188(env) });
  if (routeFacts.fxV229188 && env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.fxV229188 = { fx: routeFacts.fxV229188, receivedAtMs };
  const { utterance, commandText, separatePurchaseCommand, preParsedList, editLikeUtterance } = routeFacts;
  // V22.9.168 T5: 1,500자를 넘는 말은 읽지 않고 나눠 보내 달라고만 답한다(저장 직전 안전망의 되묻기와 같은 표시 — 되묻기로 센다).
  if (routeFacts.early === "too_long") {
    markKakaoNluOutcomeV229148(env, "record_guard", KAKAO_TOO_LONG_TEXT_V229168);
    return kakaoText(KAKAO_TOO_LONG_TEXT_V229168);
  }
  if (routeFacts.roomReauth) return kakaoRoomReauthReplyV229154(request, env, payload, routeFacts.roomReauth);
  if (routeFacts.early === "budget_button") {
    if (usage) usage.intent = "BUDGET_SETUP";
    const answer = await answerKakaoBudgetButtonV229181(env, { button: routeFacts.budgetButtonV229181, payload, origin, trustedKakaoCaller: trustedChatFirstSkillCaller(request, env) });
    return kakaoText(answer.text, answer.quickReplies || []);
  }
  if (routeFacts.early === "command_guard") {
    if (usage) usage.intent = ["edit", "commands_many"].includes(routeFacts.commandGuardV229181) ? "EDIT" : "";
    return kakaoCommandGuardReplyV229181(env, { kind: routeFacts.commandGuardV229181, utterance, payload, trustedKakaoCaller: trustedChatFirstSkillCaller(request, env) });
  }
  const explicitEditCommandV229141 = routeFacts.explicitEdit;
  // V22.9.90: 관제 기능 순위용 이름(부른 쪽은 메뉴 낱말 판별이 UNKNOWN 일 때만 쓴다). 기록으로 읽힌 글은 TRANSACTION, 고치기 명령 꼴은 EDIT.
  if (usage) usage.intent = editLikeUtterance || looksLikeKakaoChangeRequest(commandText) ? "EDIT" : separatePurchaseCommand || preParsedList.length ? "TRANSACTION" : "";
  // V22.9.168 검토 R1-15: 구분 되묻기 자리의 기록하지 말라는 말·예시(라우터가 먼저 가린다)는 저장 직전 안전망의 같은 안내로 답한다(되묻기로 센다).
  if (routeFacts.early === "no_record") return kakaoRecordGuardReplyV229120(routeFacts.noRecordGuard, "", env);
  if (routeFacts.early === "type_mixed") return kakaoMixedTypeConfirmationReply(utterance, payload, receivedAtMs);
  // V22.9.167 K9: 알림 문자의 취소 안내와 같은 글(request-guards.js KAKAO_CANCEL_NOTICE_TEXT_V229122 — ‘삭제 NN번’·‘환불 15000’·앞에 ‘지출’). 번호를 보라는 말이 있어
  // 그 안내처럼 [오늘기록] 바로답을 단다.
  // V22.9.167 검토 R1-13: 돌려받은 돈의 예문은 글의 금액이 하나뿐일 때 그 금액이다(kakaoCancelNoticeTextV229167 — 아니면 금액 없는 안내).
  if (routeFacts.early === "type_cancel") return kakaoText(kakaoCancelNoticeTextV229167(utterance), [["오늘기록", "오늘기록"]]);
  // V22.9.167 K3: 달력에 없는 수만 쓴 점 꼴(‘생수 2.0 1000’·‘콜라 0.5 2800’)은 점으로 쓴 날짜의 되묻기와 같은 글로 답한다(request-guards.js kakaoDotQuantityAskTextV229167).
  // 그 밖의 달력에 없는 날짜는 예전 글 그대로다.
  const dotQuantityAskV229167 = routeFacts.early === "invalid_date" ? kakaoDotQuantityAskTextV229167(routeFacts.utterance) : "";
  if (dotQuantityAskV229167) return kakaoText(dotQuantityAskV229167);
  // V22.9.181 R4: 날짜를 끝까지 읽지 못한 글은 달력 이야기 대신 연·월·일을 적어 달라고 한다(되묻기로 센다 — 예전에는 틀린 날에 저장되던 글이다).
  if (routeFacts.early === "invalid_date") {
    const text = withKstNowAtV229153(receivedAtMs, () => kakaoInvalidDateTextV229181(routeFacts.utterance));
    if (text.startsWith("날짜를")) markKakaoNluOutcomeV229148(env, "record_guard", text);
    return kakaoText(text);
  }
  // V22.9.188: 고치는 말·예산 말의 외화는 예전 글, 기록하려던 말이면 외화 한 줄의 쓰는 법이다.
  if (routeFacts.early === "foreign") return kakaoFxOnV229188(env) && !editLikeUtterance && !/예산/.test(utterance) ? kakaoFxAskReplyV229188(env, { room: !!getKakaoBotGroupKey(payload) }) : kakaoText(kakaoForeignAmountText(origin));
  if (routeFacts.early === "amount_cut") return kakaoRecordGuardReplyV229120(kakaoCutAmountGuardV229181(utterance), "", env);
  const { strongTransactionInput, recordGuard, roomRestartCommand, guardToday: guardTodayV229120 } = routeFacts;
  if (env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.todayV229120 = guardTodayV229120;
  // V22.9.63 감사(1:1 2): 가계부가 없는 사람의 첫 기록은 "밥 4500원"처럼 한 글자 내용도 받는다. 아래 두 자동 준비 길에만 쓴다.
  // V22.9.167 K1: 예산 낱말이 든 강한 기록 입력(‘예산을 100만원으로’)은 첫 기록·방 기록으로 보내지 않는다 — isKakaoFirstRecordInput 이 강한 기록 입력 판정보다 먼저 뺀다
  // (그 밖의 말은 예전 ‘강한 기록 입력 || 첫 기록 꼴’ 과 같다 — 그 함수가 강한 기록 입력이면 참으로 시작한다).
  // V22.9.180(Codex 재검토 P1): 여러 건 글인지 셀 받은 글(commandText 는 줄 바꿈이 빈칸이 된 글)을 함께 넘긴다.
  // V22.9.181 R1: 예산 처리기가 읽는 명령(exactBudget)이면 첫 기록이 아니다 — 예전에는 예산 낱말로 보지 않는 꼴(‘이번 달예산설정 50만원’·‘예산설정은 50만원’)이 1:1 에서는 예산,
  // 단톡방과 새 1:1 에서는 그 금액의 지출이 됐다. 두 판정이 같은 처리기 결과를 본다.
  const firstRecordInput = !routeFacts.exactBudget && isKakaoFirstRecordInput(commandText, preParsedList, { rawText: utterance });
  const kakaoUserKey = getKakaoUserKey(payload);
  const nickname = getKakaoNickname(payload);
  const skillConfigured = !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
  const botGroupKey = getKakaoBotGroupKey(payload);
  // V22.9.77 감사 B-7: Secret 으로 확인된 요청만 appUserId 로 기존 웹 계정을 찾는다(ensureUser 의 trustedKakaoCaller).
  const trustedKakaoCaller = trustedChatFirstSkillCaller(request, env);
  const trustedIdentity = trustedKakaoCaller && hasChatFirstKakaoIdentity(payload, kakaoUserKey);
  // V22.9.115(사용자 결정 2026-11-09): 단톡방에서 봇을 부르기만 해도 이 방 가계부의 구성원으로 들이고, 가계부가 없는 방이면 첫 호출자를 소유자로 공동 가계부를
  // 준비한다(group-links-first-record.js joinKakaoRoomOnCallV229115). Secret 으로 확인된 요청 + 명시된 botGroupKey 일 때만(위조·추정 키 제외, 기록 경로와 같은 조건).
  // 설명서·빈 멘션은 답을 늦추지 않도록 답 뒤(deferKakaoAfterReply)에서, 웹가계부·시작·도움말·그 밖의 명령은 답 내용이 달라지므로 그 자리에서 들인다.
  // 들이지 않는 경우(나간 이력·해제된 방·조회 전용·이용 제한·실패)는 예전 안내가 그대로 답한다. 기록(groupFirstRecord)은 예전 경로 그대로다.
  const roomJoinEligible = skillConfigured && !!botGroupKey && trustedIdentity && getExplicitKakaoBotGroupKey(payload) === botGroupKey;
  const joinRoomOnCallSync = async ({ user: knownUser = null, role, source = "command" } = {}) => {
    if (!roomJoinEligible) return null;
    try {
      const joiner = knownUser || await ensureUser(env, kakaoUserKey, nickname, getKakaoIdentityAliases(payload, kakaoUserKey), { seedChatFirst: false, create: trustedKakaoCaller, trustedKakaoCaller });
      if (!joiner?.id) return null;
      return await joinKakaoRoomOnCallV229115(env, { payload, user: joiner, kakaoUserKey, nickname, origin, utterance, groupKey: botGroupKey, role, source });
    } catch (err) {
      rememberOpsEvent({ kind: "kakao_room_join_failed", severity: "warn", path: "/skill", method: "POST", detail: `${source}:${safeError(err)}` });
      return null;
    }
  };
  // V22.9.118 독립 검토: 빈 멘션·설명서 첫 화면 답은 약관 안내를 늘 달지만(noticeShown), 설명서의 다른 화면(기록하는 법·예산정하기 …)으로 처음 불러 답 뒤에
  // 들인 사람은 그 답에 안내가 없었다 — 동작은 그대로 두고 운영 이벤트 한 건만 남긴다(답 뒤에 도는 경우만; ctx 없는 실행은 들인 뒤 답하므로 안내가 붙는다).
  const deferRoomJoinOnCall = async (source, { noticeShown = false } = {}) => {
    if (!roomJoinEligible) return;
    const afterReply = !!env.__AB_KAKAO_REQUEST?.enabled;
    await deferKakaoAfterReply(env, async () => {
      const joined = await joinRoomOnCallSync({ source });
      if (afterReply && !noticeShown && (joined?.joinedNow || joined?.roomCreatedNow)) noteKakaoTermsNoticeDroppedV229118(env, "after_reply");
      return joined;
    }, { cost: 26 });
  };
  // V22.9.163 ①: 방 사람 모두가 읽는 답이라 ‘첫 호출자인 내가’ 를 ‘방금 부른 분이’ 로 쓴다(누구나 함께 기록할 수 있다는 것도). 이 줄은 이 요청이 방 가계부를
  // 막 준비했을 때(roomCreatedNow — 부른 사람이 소유자일 때만 참)만 나간다. Codex 처음 검토 P2-2: ‘처음 부른 분’ 은 틀릴 수 있다 — 가계부를 준비하지 않는 말
  // (‘개인정보’·‘가계부만들기’ 등)로 먼저 부른 사람은 소유자가 아니다. 묻기만 하고 참여한 답은 예전 그대로다(Codex P2-5 — 이 길은 그 가계부 별명을 읽지 않아
  // 이미 이름을 정한 사람에게도 이름 줄을 붙였다. 사람 수도 말하지 않는다 — 명단을 읽지 않는다).
  // V22.9.187: 준비한 답의 글은 첫 기록 답과 같은 한 줄이다(first-minutes-v229187.js — ‘이 방 누구나 함께’ 는 첫 카드와 첫 기록 답이 말한다).
  const roomJoinNoticeLine = (joined) => !joined?.ok || joined.skipped ? ""
    : joined.roomCreatedNow ? KAKAO_ROOM_MADE_LINE_V229187
    : joined.joinedNow ? `이 방 가계부 ‘${joined.household?.name || "가계부"}’에 참여했어요.` : "";
  const roomJoinStatusLine = (joined) => joined.roomCreatedNow ? "방금 부른 분이 소유자예요. 이 방에서 봇을 부르거나 기록하는 사람은 자동으로 구성원이 돼요."
    : joined.joinedNow ? `내 권한: ${userHouseholdRoleLabel(joined.role)} · 방금 이 방 가계부에 참여했어요.`
    : `내 권한: ${userHouseholdRoleLabel(joined.role)}`;
  const roomJoinedResult = (joined) => !!(joined?.ok && !joined.skipped && joined.household?.id);
  // V22.9.187(첫 10분 설계서 3-1): 아직 기록이 없는 방의 도움말·시작은 메뉴 대신 ‘한 줄 보내 보세요’ 카드다. 부른 분이 기록할 수 있는지(소유자·관리자·구성원이거나 방금 참여함)를 먼저 본다 —
  // 연결이 없는 방·나간 이력·조회 전용·이용 제한·참여 실패는 예전 안내 그대로다. 이 요청이 막 준비한 방은 더 읽지 않고, 이미 있는 방은 기록 한 줄이 있는지만 읽는다(못 읽으면 예전 답).
  // 도움말은 열린 단계(가계부 하나 더 만들기·초대코드 참여 등)를 닫지 않아 다음 한 줄이 그 단계의 답이 된다 — openFlow 를 주면(도움말만) 그 단계가 열려 있거나 읽지 못했을 때 예전 도움말로 답한다.
  const readOpenFlowV229187 = (userId) => hasDatabaseRoom(env, 2) ? optionalWithin(getKakaoFlowState(env, userId, payload), 700, "unknown") : "unknown";
  const roomFirstCardV229187 = async (joined, linked = null, role = "", openFlow = null) => {
    if (!roomJoinEligible || !kakaoFirstCardOnV229187(env)) return null;
    const joinedRoom = roomJoinedResult(joined);
    const household = joinedRoom ? joined.household : linked;
    if (!household?.id || !["owner", "admin", "member"].includes(String((joinedRoom ? joined.role : role) || ""))) return null;
    if (!(joinedRoom && joined.roomCreatedNow) && !(await kakaoRoomEmptyV229187(env, household.id))) return null;
    if (openFlow && await openFlow()) return null;
    return kakaoFirstCardReplyV229187(env, "start", { notice: roomJoinNoticeLine(joined) || `이 방 가계부: ${household.name || "가계부"}` });
  };

  if (!utterance) {
    if (hasKakaoImageAttachment(payload)) return kakaoText(kakaoImageNotSupportedText(origin));
    // 단톡방에서 봇만 멘션한 빈 발화: 짧은 안내 + 도움말·챗봇 멘션하기 버튼으로 다음 발화를 유도한다. V22.9.115: 부른 사람을 답 뒤에 이 방 가계부에 들인다.
    // V22.9.118: 인사 카드 안에 약관 안내 한 줄과 ‘이용약관’ 링크 단추를 담는다(말풍선 하나, origin 은 단추 주소에만).
    if (botGroupKey) { await deferRoomJoinOnCall("mention", { noticeShown: true }); return kakaoGroupEmptyMentionReply(origin); }
    return kakaoManualReply("home", { group: false });
  }

  // V22.9.65: 버튼형 사용 설명서. 읽기 전용이라 사용자·가계부 행을 만들지 않고 바로 답한다.
  // 진행 중인 단계형 흐름·수정 세션은 그대로 두므로 설명서를 본 뒤 이어서 입력할 수 있다.
  // "입력 예시"는 앞의 "입력"이 명령 접두어로 벗겨져 "예시"가 되므로, 멘션만 뺀 원문으로 먼저 판별한다.
  const manualTopic = routeFacts.manualTopic;
  // V22.9.115: 설명서를 부른 사람도 답 뒤에 이 방 가계부에 들인다(답은 예전처럼 바로).
  // V22.9.176: 단톡방의 ‘함께쓰기’ 카드에는 ‘다른 방에서도 쓰기’ 를 단다(운영 변수로 껐으면 예전 단추 — manual-guides.js).
  // V22.9.187: 화면마다 관제 이름을 준다(예전에는 리포트보기·함께쓰기·웹관리하기·고치기·정기지출이 모두 ‘알 수 없음’ 에 섞였다 — manual-guides.js KAKAO_MANUAL_INTENTS_V229187).
  if (manualTopic) {
    if (usage) usage.intent = KAKAO_MANUAL_INTENTS_V229187[manualTopic] || usage.intent;
    // [예시보기] 는 보기만 하는 화면이라 이 말로는 방 가계부를 준비하지도 참여시키지도 않는다(이용약관 3절의 ‘안내만 보는 일부 명령’). 기록이 없는 방의 첫 카드에 이 단추가 있어, 아직 참여하지 않은 분이
    // 누르면 답 뒤에 들어가면서 약관 안내를 받지 못했다(앞 판은 모르는 말이라 들이며 안내를 붙였다). 준비·참여와 약관 안내는 그다음 말의 답이 한다.
    if (manualTopic !== "example") await deferRoomJoinOnCall("manual", { noticeShown: manualTopic === "home" });
    return kakaoManualReply(manualTopic, { group: !!botGroupKey, invite: kakaoInviteButtonOnV229176(env) });
  }

  // V22.9.126 FC-11: ‘수정 01번 내용 자동차보험’ 처럼 고치기 명령으로 읽히는 말은 값의 낱말(자동차보험·홈페이지·개인정보 …)로 공개 안내를 내지 않고 고치기로 보낸다.
  const bypassPublic = roomRestartCommand || !!separatePurchaseCommand || editLikeUtterance || isKakaoStartCommand(utterance) || isHelpCommand(utterance) || isCommandMenuCommand(utterance) ||
    isKakaoCreateFlowCommand(utterance) || isKakaoJoinFlowCommand(utterance) || isKakaoBudgetSetupCommand(utterance) ||
    isKakaoMemberAliasCommand(utterance) || !!parseKakaoSummaryRange(utterance) || !!parseKakaoMemberPolicyCommand(utterance) ||
    isKakaoSettleBulkCommandV229173(utterance); // V22.9.173: ‘이번 달 민지 기록 모두 … 수정해줘’ 가 수정 가이드로 끝나지 않게
  const earlyReply = strongTransactionInput || bypassPublic ? "" : kakaoPublicCommandReply(utterance, origin, env);
  const seedChatFirst = !botGroupKey && trustedIdentity;
  const groupFirstRecord = !!botGroupKey && trustedIdentity && firstRecordInput && getExplicitKakaoBotGroupKey(payload) === botGroupKey;
  const roomRecordRead = !!botGroupKey && trustedIdentity && preParsedList.length > 0 && !earlyReply && getExplicitKakaoBotGroupKey(payload) === botGroupKey;
  const roomSnapshotPromise = roomRecordRead && skillConfigured && env.__AB_KAKAO_REQUEST
    ? readKakaoRoomRoutingSnapshot(env, botGroupKey, kakaoUserKey, payload) : null;
  roomSnapshotPromise?.catch(() => {});

  // V22.9.16: 사용자 행 조회는 수정 세션 확인과 서로 필요 없다. 먼저 던져 두고 아래에서 받는다.
  // 공개 응답으로 끝나는 발화는 예전처럼 사용자 행을 만들지 않도록 여기서는 던지지 않는다.
  // V22.9.165 Codex 재검토 R2-K5: 분류 단계 단추 글(‘외식(01번·ab)’ — 아래 staleCategoryPick 과 같은 판정)도 던지지 않는다. 그 글은 열린 창이 받거나(창은 저장된 창의
  // 사용자로 쓴다 — 사용자 행을 읽지 않는다) 아무것도 바꾸지 않고 알리는 글이라 사용자 행이 쓰이지 않는다. 예전에는 처음 온 사람이 지난 단추를 누르면 답은 ‘아무것도 바꾸지
  // 않았어요’ 인데 사용자 행·설정 줄이 만들어졌다(쓰기 넷). 이제 이 글의 길은 창 읽기뿐이다(창이 끝났으면 예전처럼 그 창 줄을 비운다).
  const categoryStepPick = kakaoCategoryStepPickFactsV229165(routeFacts);
  const earlyUserPromise = skillConfigured && kakaoUserKey && !earlyReply && !categoryStepPick
    ? ensureUser(env, kakaoUserKey, nickname, getKakaoIdentityAliases(payload, kakaoUserKey), { seedChatFirst, create: trustedKakaoCaller, trustedKakaoCaller }).then((user) => ({ user }), (error) => ({ error }))
    : null;

  // V22.8.16 지침서 3장 3단계: 유효한 수정 세션이 있으면 메시지 전체를
  // handleEditMessage가 소비하고 다른 어떤 핸들러로도 보내지 않는다.
  // (새 "수정/삭제/복구 NN번" 명령은 아래 본 라우터의 1·2단계에서 새로 시작한다.)
  let editSessionNotice = "";
  let routingSnapshot = null, routingHouseholdsPromise = null;
  let roomContext = null;
  if (roomSnapshotPromise) { roomContext = await roomSnapshotPromise; routingSnapshot = { edit: roomContext.edit }; }
  // One request-local snapshot replaces three independent routing reads. It is
  // never retained across messages; the mutation-sensitive pending marker below
  // is protected separately by an atomic compare-and-set under the writer lease.
  // V22.9.181 첫 기록 고침: 한 글자 품목의 첫 기록(‘밥 4500원’ — 강한 기록 입력은 아니지만 첫 기록으로는 받는 말)도 같은 묶음 조회를 쓴다. 예전에는 그런 말만 수정 창·고른 가계부·진행 중인
  // 흐름을 따로 세 번 읽어, 새 1:1 사용자의 첫 기록이 DB 한도(50)에 닿았다. 읽는 값과 그 뒤 판정은 같다(열린 수정 창은 예전처럼 그 말을 먼저 받는다).
  if ((strongTransactionInput || firstRecordInput) && !botGroupKey && earlyUserPromise) {
    const resolved = await earlyUserPromise;
    if (resolved.error) throw resolved.error;
    if (resolved.user?.id) {
      const uid = resolved.user.id;
      // 가계부 목록은 강한 기록 입력일 때만 나란히 던진다 — 열린 수정 창이 받는 말(‘밥 5000원’ → 두 길 안내)은 목록을 쓰지 않아 호출이 하나 늘었다(목록이 필요한 길은 아래에서 읽는다).
      if (strongTransactionInput) routingHouseholdsPromise = fetchUserHouseholds(env, uid).then(value => ({value}), error => ({error}));
      const firstKeysV229181 = seedChatFirst && firstRecordInput ? await kakaoChatFirstPrereadKeysV229181(env,kakaoUserKey,uid) : [];
      const keys = [kakaoEditSessionKeyV4(kakaoUserKey,payload),kakaoSelectedHouseholdKey(uid),kakaoFlowStateKey(uid,payload),...firstKeysV229181];
      const rows = await supabase(env, `/rest/v1/accountbook_settings?key=in.(${keys.map(encodeURIComponent).join(",")})&select=key,value`, {method:"GET"});
      if (!Array.isArray(rows) || rows.some(row=>!keys.includes(row.key)) || new Set(rows.map(row=>row.key)).size!==rows.length) throw new Error("kakao_routing_settings_invalid");
      const values = new Map(rows.map(row=>[row.key,row.value]));
      routingSnapshot = {edit:values.get(keys[0]) ?? null,selected:values.get(keys[1]) ?? null,flow:values.get(keys[2]) ?? null,chatFirst:firstKeysV229181.length ? values : null};
    }
  }
  // V22.9.76 감사 B-2: 수정 세션의 메뉴·선택지에 "1번"·"6번 WIFI♥"로 답하면 옛 문법(‘N번 …’ = 오늘의 N번 기록 수정)이
  // 먼저 잡아 다른 기록을 바꿨다. 수정·삭제·복구 말이 없는 "N번…"은 열린 세션에 먼저 넘긴다(세션이 없으면 예전 경로).
  // 감사 B-4: 목록·요약·정산·예산·가계부 전환·메뉴 명령은 세션을 비켜 간다(세션은 남아 있어 이어서 고칠 수 있다).
  // V22.9.162(Codex 재검토 N1): 분류 단추 글(단톡방 ‘10번 모모 분류 외식’·1:1 ‘12월 5일 수정 10번 모모 분류 외식’ — parseKakaoGuardedCategoryEditV229162 의 정확한 꼴)은
  // 열린 창에 넘기지 않고 아래 단추 길(handleKakaoEditCommandV4 — 그 날짜·번호 기록이 같은 낱말을 내고 아직 기타지출일 때만)로 보낸다. 예전에는 단톡방 단추 글이
  // ‘N번 …’ 이라 세션 답(isKakaoSessionSeqReplyV4)으로 읽혀, ‘수정 02번 내용’ 으로 연 창이 단추 글 전체를 02번 메모로 저장했다. 열린 창은 단추 길이 답을 낼 때 닫는다.
  // V22.9.163(Codex 처음 검토 P1-3): 분류 단추를 닮았지만 받는 꼴이 아닌 말(kakaoCategoryButtonLikeV229163)도 열린 창에 넘기지 않는다 — 아래 고치기 길이
  // 아무것도 바꾸지 않고 다시 하는 법을 답한다(열린 창이 ‘01번 메모장 99999999999원 분류 외식’ 을 번호 답으로 읽지 않게).
  // 기록으로 읽히는 말(strongTransactionInput — ‘수정’ 없는 ‘2번 모모네 13000원 분류 외식’)은 예전처럼 창이 받는다(‘새로 기록할까요?’ 를 묻고 쓰지 않음).
  // 아래 고치기 길은 기록으로 읽힌 말을 받지 않아(안전한 답 없음) 비켜 가면 묻지 않고 새 기록으로 저장됐다.
  // Codex 재검토(R2-3): 두 판정에 다듬기 전 원문(utterance)을 넘긴다 — 1:1 단추의 새 꼴은 원문이 단추 글과 같을 때만 받는다. R2-2: 여기서는 단추를 닮은 말의 좁은
  // 꼴(wide 없음)만 본다 — 고치는 곳의 안전한 답만 띄어 쓴 금액·한글 단위 금액까지 넓힌다(비켜 가기는 넓히지 않는다 — 추가-8).
  // V22.9.165 K1: 단톡방 분류 첫 걸음 단추 글(‘01번 모모 분류’ — parseKakaoCategoryStepOpenV229165 의 정확한 꼴)도 열린 창에 넘기지 않고 아래 고치기 길이 받는다
  // (그 기록의 분류 단계를 새로 연다 — 앞 창은 새 창이 덮는다). 넘기면 열린 창이 ‘01번 …’ 을 다른 기록의 번호 답으로 읽어 실패로 셌다.
  // V22.9.165 Codex 처음 검토 K1-①: 조건은 kakaoEditSessionTakesV229165(분류 단계 단추가 같은 판정을 쓴다).
  if (skillConfigured && kakaoUserKey && kakaoEditSessionTakesV229165(routeFacts)) {
    // T6: 분명한 새 기록이면 세션만 끝나고(passThrough) 아래 기록 경로로 이어진다.
    const editSessionReply = await handleKakaoEditSessionMessageV4(env, { utterance: kakaoEditSessionTextV4(utterance) || utterance, kakaoUserKey, payload, origin, newTransaction: strongTransactionInput, recordGuardKind: String(recordGuard?.kind || ""), sessionRaw: routingSnapshot?.edit, explicitEdit: explicitEditCommandV229141 });
    if (editSessionReply?.passThrough) editSessionNotice = String(editSessionReply.notice || "");
    else if (editSessionReply) {
      // V22.9.90 독립 검토: 열린 수정 세션이 받은 답("금액 13000"·"1번")은 위 미리 읽기가 기록으로 보았어도 관제 기능 순위에서는 고치기(EDIT)다.
      if (usage) usage.intent = "EDIT";
      return editSessionReply;
    }
  }
  // V22.9.181 R2: 아래에서 다음 말을 받을 물음(예산 메뉴·가계부 고르기)을 열기 전에 열린 수정 창을 닫는다(edit-session-v4.js closeKakaoEditWindowV229181). 이 말을 열린 창에
  // 이미 물었으면(위) 여기까지 온 것은 창이 없거나 닫힌 것이라 다시 읽지 않는다(빈 글) — 창을 비켜 가는 말(목록·요약·예산·가계부 전환 명령)만 읽는다.
  const editWindowKeyV229181 = kakaoEditSessionTakesV229165(routeFacts) ? "" : kakaoUserKey;
  // V22.9.165 Codex 처음 검토 K1-②: 분류 단계 단추 글 ‘이름(NN번)’ 을 받을 창이 없으면(끝났거나 5분이 지남 — 단톡방의 다른 사람이 누른 것도) 아무것도 바꾸지 않고
  // 알린다(다시 고르는 법은 그 기록의 첫 걸음 단추 — 날짜가 다른 같은 번호를 가리킬 수 있는 한 줄 명령은 권하지 않는다). 단추는 이 판정을 지나는 글만 내므로(kakaoCategoryStepButtonReachesV229165) 단추 글이 다른 명령(‘예산’·‘취소’ 같은 분류 이름)으로 가지 않는다. DB 를 부르지 않는다.
  const staleCategoryPick = categoryStepPick;
  if (staleCategoryPick) {
    if (usage) usage.intent = "EDIT";
    return kakaoText(`‘${staleCategoryPick.name}’ 단추는 ${staleCategoryPick.entryNo}번 기록의 분류 고르기예요. 지금 열린 분류 고르기가 없어 아무것도 바꾸지 않았어요.\n다시 고르려면 저장 답의 ‘${staleCategoryPick.entryNo}번 … 분류’ 단추를 눌러 주세요.`);
  }

  if (earlyReply) {
    if (usage && isLinkCommand(utterance)) usage.intent = "WEB_LINK"; // V22.9.187: ‘웹가계부’ 도 관제에서 웹 링크로 센다(예전에는 ‘알 수 없음’)
    // V22.9.88(Y-7): 단톡방 ‘웹가계부’는 웹 가계부를 바로 여는 링크 버튼 카드로 답한다(카카오 심사: 답 글에 주소를 넣지 않는다).
    if (skillConfigured && botGroupKey && isLinkCommand(utterance)) {
      // V22.9.115: 누르기 전에 이 방 가계부 구성원으로 들인다(가계부 없는 방은 첫 호출자가 소유자). 그래야 단추가 로그인 화면 없이 이 방 가계부 홈을 연다(V22.9.105 R-1).
      const linkJoined = await joinRoomOnCallSync({ source: "link" });
      const lead = roomJoinNoticeLine(linkJoined);
      // V22.9.118 P-3: 참여 한 줄이 있으면 약관 안내를 그 말풍선에 합치도록 알려 둔다(kakaoTermsNoticeResponseV229118).
      if (lead && env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.termsNoticeLeadV229118 = lead;
      // V22.9.129: 단추 주소에 이 방 가계부를 가리키는 표식을 싣는다(들이기 단계가 이 방 가계부 번호를 알아낸 때 — 이용 제한된 사람의 답에도 실린다.
      // 표식은 권한이 아니다). 카카오가 식별 값을 붙이지 않는 PC 카카오톡으로 눌러도
      // 로그인 뒤 이 방 가계부가 열리고, 그 브라우저에 카카오 로그인이 돼 있으면 화면 없이 들어온다(auth/kakao-room-open.js kakaoRoomEntryResponse).
      const roomHouseholdId = linkJoined?.ok ? String(linkJoined.household?.id || linkJoined.householdId || "") : "";
      return kakaoWebLedgerReply(origin, lead, roomHouseholdId);
    }
    if (skillConfigured && isLinkCommand(utterance)) return kakaoText(await kakaoPrivateWebLinkReply(request, env, payload, kakaoUserKey, nickname, origin));
    return kakaoText(earlyReply);
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    if (!strongTransactionInput && isCommandMenuCommand(utterance)) return kakaoManualReply("home", { group: !!botGroupKey });
    if (!strongTransactionInput && isKakaoStartCommand(utterance)) return kakaoManualReply("home", { group: !!botGroupKey });
    if (isHelpCommand(utterance)) return kakaoManualReply("home", { group: !!botGroupKey });
    if (!strongTransactionInput && isBudgetCommand(utterance) || isKakaoBudgetSetupCommand(utterance)) return kakaoText(kakaoBudgetGuideText(origin));
    return kakaoText(kakaoSkillSafeFallbackText(origin));
  }

  if (!kakaoUserKey) {
    return kakaoText("사용자 식별정보를 확인하지 못했어요. 봇을 다시 호출해 주세요. 같은 문제가 계속되면 관리자에게 요청 ID와 함께 문의해 주세요.");
  }
  const earlyUser = earlyUserPromise ? await earlyUserPromise : null;
  if (earlyUser?.error) throw earlyUser.error;
  const user = earlyUser?.user || await ensureUser(env, kakaoUserKey, nickname, getKakaoIdentityAliases(payload, kakaoUserKey), { seedChatFirst, create: trustedKakaoCaller, trustedKakaoCaller });
  if (!user?.id) return kakaoText("skill_identity_untrusted: \uC778\uC99D\uB41C \uCE74\uCE74\uC624 \uC694\uCCAD\uC5D0\uC11C \uCC98\uC74C \uAE30\uB85D\uC744 \uC2DC\uC791\uD574 \uC8FC\uC138\uC694.");
  // Ordinary parsed records can reuse a connected room, but cannot gain first-
  // record onboarding eligibility or automatically join an unlinked room.
  if (roomContext && !groupFirstRecord && !roomContext.observed.link) roomContext = null;
  if (roomContext) roomContext = startKakaoRoomRecordSnapshot(env, roomContext, user, payload);

  // V22.9.16: 가계부 목록·단톡방 연결·선택 가계부는 거의 모든 발화가 결국 읽는다. 흐름 상태
  // 조회와 나란히 던져 두고 필요한 자리에서 받는다. 가계부를 바꾸는 길(만들기·참여·연결)은
  // 전부 아래 사용 지점 전에 응답하고 끝나므로 미리 읽은 값이 낡을 일이 없다.
  // V22.9.133: ‘이 방에서 새로 시작’ 은 가계부 목록·방 연결을 여기서 미리 읽지 않는다(그 처리가 방 잠금 안에서 방 상태를 읽는다 — 저장소 요청 수를 줄인다).
  const householdsPromise = roomRestartCommand ? Promise.resolve({ value: [] })
    : roomContext ? roomContext.membershipPromise.then(value => ({ value: value.households }), error => ({ error }))
    : routingHouseholdsPromise || fetchUserHouseholds(env, user.id).then((rows) => ({ value: rows }), (error) => ({ error }));
  const linkedGroupPromise = botGroupKey && !groupFirstRecord && !roomRestartCommand
    ? (roomContext ? roomContext.membershipPromise.then(snapshot => snapshot.household || getLinkedKakaoGroupHousehold(env, botGroupKey)) : getLinkedKakaoGroupHousehold(env, botGroupKey)).then((value) => ({ value }), (error) => ({ error }))
    : Promise.resolve({ value: null });
  const selectedHouseholdIdPromise = botGroupKey
    ? Promise.resolve({ value: "" })
    : routingSnapshot ? Promise.resolve({value:String(routingSnapshot.selected || "").trim()})
      : getKakaoSelectedHouseholdId(env, user.id).then((value) => ({ value }), (error) => ({ error }));
  const settle = async (promise) => { const result = await promise; if (result.error) throw result.error; return result.value; };
  // V22.9.63 감사(단톡방 2): 연결 전 방 안내는 방의 실제 상태를 따른다. 해제·삭제된 방은 "기록을 보내면 자동으로 준비해요"라고
  // 하지 않고, 기록이 아닌 말에는 "방금 입력한 기록은 저장하지 않았어요"라고 하지 않는다(읽기 실패는 연결 전 방 기본 안내).
  // V22.9.79 감사 B-10: 첫 기록으로 가계부를 만드는 중인 방(preparing)도 따로 알려, 안내가 "기록하면 만들어져요"라고 하지 않게 한다.
  const unlinkedRoomTextOptions = async (writeRejected = false) => {
    let phase = "never";
    if (botGroupKey) {
      try { phase = kakaoRoomPhaseOf(await readKakaoGroupFirstSnapshot(env, botGroupKey)); } catch (_) {}
    }
    return { writeRejected: !!writeRejected, retired: phase === "retired", preparing: phase === "preparing" };
  };
  // 시작·도움말 첫 화면의 상태 한 줄. 한 번도 연결된 적 없는 방은 예전 문구 그대로, 만드는 중인 방은 V22.9.79 부터 따로 말한다.
  // V22.9.132 G-1: 해제·삭제된 방(retired)에는 새로 시작하는 길(‘가계부만들기’)도 적는다 — 예전에는 쓰던 가계부를 붙이는 길만 적었다.
  const unlinkedRoomStatusLine = (options) => options.retired
    ? `이 방에서 쓰던 가계부가 삭제됐거나 연결이 해제되어, 기록을 보내도 자동으로 다시 만들지 않아요. 새로 시작하려면 ‘${KAKAO_ROOM_RESTART_COMMAND_V229133}’, 쓰던 가계부를 붙이려면 주인·관리자가 ‘단톡방연결 초대코드’를 보내 주세요.`
    : options.preparing ? "이 방의 공동 가계부를 만드는 중이에요. 잠시 뒤 다시 확인해 주세요."
    : "이 방은 아직 가계부가 없어요. 첫 기록을 보내면 바로 만들어져요.";
  // 연결이 없는 방의 조회 답에 다는 단추. V22.9.133: 삭제·해제된 방에는 ‘이 방에서 새로 시작’ 을 맨 앞에 둔다(그 밖의 방은 예전 그대로).
  const unlinkedRoomQuickReplies = (options) => dedupeQuickReplies(options.retired
    ? [[KAKAO_ROOM_RESTART_COMMAND_V229133, KAKAO_ROOM_RESTART_COMMAND_V229133], ["단톡방연결", "단톡방연결"], ["가계부전환", "가계부전환"]]
    : [["가계부전환", "가계부전환"], ["단톡방연결", "단톡방연결"], ["가계부만들기", "가계부만들기"]]);

  // V22.9.133(사용자 2026-11-20 물음 창 "한 번 눌러 새로 시작"): 가계부가 삭제됐거나 연결이 해제된 방에서 ‘이 방에서 새로 시작’ 을 누르면 새 가계부를 만들고
  // 이 방에 연결한다(group-links-first-record.js restartKakaoRoomV229133 — 누른 사람이 소유자). 확인된 단톡방 요청에서만 한다(첫 기록 자동 준비와 같은 조건).
  // 기록을 보내는 것만으로는 여전히 다시 만들지 않는다. 연결된 방에서는 아무것도 하지 않고, 한 번도 연결된 적 없는 방에서는 ‘시작’ 과 같게 답한다.
  if (roomRestartCommand) {
    if (!botGroupKey) return kakaoText(`‘${KAKAO_ROOM_RESTART_COMMAND_V229133}’ 은 가계부를 지웠거나 연결을 끊은 단톡방에서 쓰는 말이에요. 그 단톡방에서 봇을 불러 보내 주세요.`, [["시작", "시작"]]);
    if (!roomJoinEligible) return kakaoText("이 요청으로는 이 방의 가계부를 새로 시작할 수 없어요. 단톡방에서 봇을 불러 다시 보내 주세요.", [["시작", "시작"]]);
    await clearKakaoFlowState(env, user.id, payload);
    const restartButton = [KAKAO_ROOM_RESTART_COMMAND_V229133, KAKAO_ROOM_RESTART_COMMAND_V229133];
    const restartBusyText = "이 방의 공동 가계부를 준비하거나 바꾸는 요청이 처리 중이에요. 잠시 뒤 다시 눌러 주세요.";
    let restarted = null;
    try { restarted = await restartKakaoRoomV229133(env, { user, groupKey: botGroupKey, nickname }); }
    catch (err) {
      const reason = safeError(err);
      // 다른 요청이 이 방·이 사람의 잠금을 쥐고 있을 때(함께 누름)와 그 사이 범위가 바뀐 때는 고장이 아니다 — 처리 중이라고 답한다.
      if (/settings_rmw_busy|household_create_busy|scope_changed/.test(reason)) return kakaoText(restartBusyText, [restartButton]);
      rememberOpsEvent({ kind: "kakao_room_restart_failed", severity: "warn", path: "/skill", method: "POST", detail: reason });
      // 다시 눌러도 된다: 만들다 만 가계부가 있으면 누른 사람이 그것으로 이어 한다(group-links-first-record.js 의 이어 하기 표식).
      return kakaoText("이 방의 가계부를 새로 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요.", [restartButton]);
    }
    if (restarted?.ok) {
      // 누른 사람이 이 방의 새 가계부에 처음 들어온 것이다 — 약관 안내 한 줄을 단다(첫 기록·첫 호출로 들어올 때와 같다, V22.9.118).
      if (env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.termsNoticeV229118 = true;
      return kakaoText([
        "✅ 이 방의 가계부를 새로 시작했어요.",
        // V22.9.163(Codex 처음 검토 P2-2): 방 사람 모두가 읽는 답이라 ‘나’ 대신 누른 분을 말한다(예전 ‘소유자는 방금 누른 나예요.’).
        `가계부: ${restarted.household?.name || "이 방의 공동 가계부"} · 방금 ‘${KAKAO_ROOM_RESTART_COMMAND_V229133}’ 을 누른 분이 소유자예요.`,
        "",
        "이제 이 방의 기록은 새 가계부에 저장되고, 이 방에서 봇을 부르거나 거래를 보내는 참여자는 승인 없이 구성원이 돼요.",
        "예전 가계부의 기록은 새 가계부로 옮겨지지 않아요. 저장하지 못한 기록은 다시 보내 주세요.",
      ].join("\n"), [["기록방법", "기록방법"], ["이번달요약", "이번달요약"]]);
    }
    if (restarted?.reason === "linked") {
      return kakaoText(`이 방은 이미 ‘${restarted.household?.name || "가계부"}’ 가계부에 연결돼 있어요. 새로 시작하지 않았어요.`, [["이번달요약", "이번달요약"], ["기록방법", "기록방법"]]);
    }
    if (restarted?.reason === "merged") {
      return kakaoText("계정 통합으로 사용자 정보가 바뀌어 새로 시작하지 않았어요. 봇을 다시 불러 눌러 주세요.", [restartButton]);
    }
    if (restarted?.reason === "pending_other") {
      // 다른 사람이 방금 이 방의 새 가계부를 만들었는데 연결이 끝나지 않았다 — 여기서 또 만들지 않는다(그 사람이 다시 누르면 이어지고, 30분 뒤에는 누구나 새로 시작한다).
      return kakaoText(`다른 분이 이 방의 새 가계부를 만드는 중이에요(연결이 아직 끝나지 않았어요).
그분이 ‘${KAKAO_ROOM_RESTART_COMMAND_V229133}’ 을 다시 누르면 이어서 연결돼요. 30분이 지나면 다른 분도 새로 시작할 수 있어요.`, [restartButton]);
    }
    if (restarted?.reason === "bind_failed") {
      return kakaoText([
        `새 가계부 ‘${restarted.household?.name || "이 방의 공동 가계부"}’ 는 만들었지만 이 방에 연결하지 못했어요.`,
        `‘${KAKAO_ROOM_RESTART_COMMAND_V229133}’ 을 다시 눌러 주세요. 누른 분이 30분 안에 다시 누르면 같은 가계부로 이어서 연결해요.`,
      ].join("\n"), [restartButton, ["단톡방연결", "단톡방연결"]]);
    }
    if (restarted?.reason === "never" || restarted?.reason === "preparing") {
      // 지운 가계부가 없는 방(한 번도 연결된 적 없음·만드는 중): ‘시작’ 과 같다 — 부른 사람을 들이고(가계부 없는 방은 첫 호출자가 소유자로 준비, 만들다 멈춘
      // 준비는 이어서 끝낸다) 상태를 말한다.
      const joined = await joinRoomOnCallSync({ user, source: "restart" });
      const restartFirstCard = await roomFirstCardV229187(joined);
      if (restartFirstCard) return restartFirstCard;
      if (roomJoinedResult(joined)) return kakaoManualReply("home", { group: true, statusLine: [`이 방 가계부: ${joined.household.name}`, roomJoinStatusLine(joined)].join("\n") });
      return kakaoManualReply("home", { group: true, statusLine: unlinkedRoomStatusLine(await unlinkedRoomTextOptions(false)) });
    }
    return kakaoText(restartBusyText, [restartButton]);
  }

  if (!strongTransactionInput && isCommandMenuCommand(utterance)) {
    return kakaoManualReply("home", { group: !!botGroupKey });
  }

  if (!strongTransactionInput && isKakaoStartCommand(utterance)) {
    const [households, linkedGroupHousehold, selectedHouseholdId] = await Promise.all([
      settle(householdsPromise),
      settle(linkedGroupPromise),
      settle(selectedHouseholdIdPromise),
    ]);
    const active = kakaoActiveHouseholds(households);
    // V22.9.162(Codex 처음 검토 P2): 1:1 에서 고른 가계부가 없으면 흐름을 지우기 전에 좁은 자동 선택(K3)을 본다 — 잠금 안 다시 보기가 요청이 들어올 때의 흐름을
    // 읽는다. 예전에는 흐름을 먼저 지워, ‘초대코드’ 가 연 가계부 고르기 목록에서 ‘시작’ 을 보내면 다시 보기가 지워진 흐름을 읽고 묻지 않고 골랐다(고르기 목록이 열린
    // 채 온 요청은 고르지 않는다 — K3 2절). 흐름 지우기는 그 뒤에 한 번(쓰기 수 같음), 고르지 못하면 그다음에 고르기 목록을 연다. 나간 가계부의 옛 선택은 읽은 값일
    // 때만 비운다(clearKakaoSelectedHousehold ifValue). 그 밖의 시작은 읽기 뒤에 흐름을 지우고 예전과 같다.
    const startCurrent = !botGroupKey && active.length ? active.find((h) => String(h.id) === String(selectedHouseholdId || "")) || null : null;
    if (!botGroupKey && active.length && !startCurrent) {
      if (selectedHouseholdId) await clearKakaoSelectedHousehold(env, user.id, { ifValue: selectedHouseholdId });
      const sole = await kakaoAutoSelectSoleCandidateV229162(env, active);
      const picked = sole ? await kakaoAutoSelectSoleHouseholdV229162(env, { user, payload, household: sole }) : null;
      await clearKakaoFlowState(env, user.id, payload);
      if (picked?.ok) return kakaoManualReply("home", { group: false, statusLine: `지금 가계부: ${(picked.household || sole).name}` });
      const choice = await beginKakaoHouseholdChoice(env, { user, payload, households: active, action: "select", origin, forceChoice: true, editWindowKey: editWindowKeyV229181 });
      return kakaoText(choice.text, choice.quickReplies || []);
    }
    await clearKakaoFlowState(env, user.id, payload);
    if (botGroupKey) {
      // V22.9.115: 시작을 부른 사람도 이 방 가계부에 들인다(가계부 없는 방은 첫 호출자가 소유자로 준비). 들였으면 그 상태를 한 줄로 말하고, 못 들인 경우(나간 이력·해제된 방·실패)는 예전 안내.
      const startRole = linkedGroupHousehold?.id ? String(households.find((h) => String(h.id) === String(linkedGroupHousehold.id))?.role || "") : "";
      const startJoined = !linkedGroupHousehold?.id || !startRole || startRole === "pending" ? await joinRoomOnCallSync({ user, role: linkedGroupHousehold?.id ? startRole : undefined, source: "start" }) : null;
      const startFirstCard = await roomFirstCardV229187(startJoined, linkedGroupHousehold, startRole);
      if (startFirstCard) return startFirstCard;
      if (roomJoinedResult(startJoined)) {
        return kakaoManualReply("home", { group: true, statusLine: [`이 방 가계부: ${startJoined.household.name}`, roomJoinStatusLine(startJoined)].join("\n") });
      }
      // V22.9.68: 시작은 버튼형 사용 설명서 첫 화면으로 답하고, 지금 상태를 한 줄로 알려 준다.
      if (!linkedGroupHousehold?.id) {
        return kakaoManualReply("home", { group: true, statusLine: unlinkedRoomStatusLine(await unlinkedRoomTextOptions(false)) });
      }
      // V22.9.43: 참여 전이거나 승인 대기면 이 방에서 거래 한 번으로 바로 참여한다고 알린다(예전에는 승인대기로만 보였다).
      const membership = households.find((h) => String(h.id) === String(linkedGroupHousehold.id));
      const myRole = String(membership?.role || "");
      const departureSnapshot = !myRole || myRole === "pending" ? await readKakaoGroupFirstSnapshot(env,botGroupKey,user.id) : null;
      const departed = !!departureSnapshot?.departures.households[await sha256Hex(linkedGroupHousehold.id)];
      const roleLine = departed ? "나간 이력이 있어 자동 참여하지 않아요. 초대코드로 참여를 요청해 주세요."
        : !myRole || myRole === "pending" ? "기록을 한 번 보내면 자동으로 참여해요."
          : `내 권한: ${userHouseholdRoleLabel(myRole)}`;
      return kakaoManualReply("home", { group: true, statusLine: [`이 방 가계부: ${linkedGroupHousehold.name}`, roleLine].join("\n") });
    }
    if (!active.length) return kakaoManualReply("home", { group: false, statusLine: "첫 기록을 보내면 내 가계부가 바로 만들어져요." });
    // V22.9.162 ⑤ K3: 고른 가계부가 없는 1:1 시작의 좁은 자동 선택은 위(흐름을 지우기 전)에서 했다.
    return kakaoManualReply("home", { group: false, statusLine: `지금 가계부: ${startCurrent.name}` });
  }

  if (isHelpCommand(utterance)) {
    const [households, linkedGroupHousehold] = await Promise.all([
      settle(householdsPromise),
      settle(linkedGroupPromise),
    ]);
    const active = kakaoActiveHouseholds(households);
    // V22.9.65: 도움말·사용법은 버튼형 사용 설명서 첫 화면으로 답하고, 지금 상태를 한 줄로 알려 준다.
    if (botGroupKey) {
      // V22.9.115: 도움말을 부른 사람도 이 방 가계부에 들인다(시작과 같다).
      const helpRole = linkedGroupHousehold?.id ? String(households.find((h) => String(h.id) === String(linkedGroupHousehold.id))?.role || "") : "";
      const helpJoins = !linkedGroupHousehold?.id || !helpRole || helpRole === "pending";
      // V22.9.187: 들이는 요청은 순차 단계가 길어 열린 단계를 그동안 나란히 읽는다. 이미 구성원이면 기록이 없는 방일 때만 읽는다(기록이 있는 방의 도움말은 읽기가 늘지 않는다).
      const helpFlow = helpJoins && roomJoinEligible && kakaoFirstCardOnV229187(env) ? readOpenFlowV229187(user.id) : null;
      const helpJoined = helpJoins ? await joinRoomOnCallSync({ user, role: linkedGroupHousehold?.id ? helpRole : undefined, source: "help" }) : null;
      const helpFirstCard = await roomFirstCardV229187(helpJoined, linkedGroupHousehold, helpRole, () => helpFlow ?? readOpenFlowV229187(user.id));
      if (helpFirstCard) return helpFirstCard;
      if (roomJoinedResult(helpJoined)) {
        return kakaoManualReply("home", { group: true, statusLine: [`이 방 가계부: ${helpJoined.household.name}`, roomJoinStatusLine(helpJoined)].join("\n") });
      }
    }
    if (botGroupKey && !linkedGroupHousehold?.id) {
      // V22.9.68 감사(단톡방 2): 해제·삭제된 방에는 "첫 기록을 보내면 만들어져요"라고 하지 않는다.
      return kakaoManualReply("home", { group: true, statusLine: unlinkedRoomStatusLine(await unlinkedRoomTextOptions(false)) });
    }
    if (botGroupKey && linkedGroupHousehold?.id) {
      return kakaoManualReply("home", { group: true, statusLine: `이 방 가계부: ${linkedGroupHousehold.name}` });
    }
    return kakaoManualReply("home", { group: false, statusLine: active.length ? "" : "첫 기록을 보내면 내 가계부가 바로 만들어져요." });
  }

  const flowSnapshot = roomContext ? (await roomContext.settingsPromise).get(roomContext.flowKey) ?? null : routingSnapshot?.flow;
  const activeFlowBeforeRouting = await getKakaoFlowState(env, user.id, payload, flowSnapshot);
  // V22.9.159(Codex 처음 검토 #5): 예산 금액 되묻기(K2a) 단추가 보내는 흐름 전용 말(‘예산으로 정하기’·‘기록으로 하기’). 그 되묻기를 남긴 흐름이 살아 있고 가계부·달이 같을 때만 뜻이 있다
  // (예전 단추는 흐름 밖에서도 바로 저장되는 예산 명령이라, 만료 뒤·다른 가계부·다음 달에 눌러도 확인 없이 예산이 바뀌었다).
  // 지금 가계부(1:1 고른 가계부·방 연결 가계부 — 이미 던져 둔 조회를 받는다. 방의 기록 꼴 말은 연결 조회를 던지지 않으므로 맨 처음 읽은 방 상태의 연결을 본다. 읽지 못하면 빈 글).
  const currentHouseholdIdV229181 = async () => {
    try {
      if (!botGroupKey) return String(await settle(selectedHouseholdIdPromise) || "");
      return String(roomContext?.observed?.link?.household_id || (await settle(linkedGroupPromise))?.id || "");
    } catch (_) { return ""; }
  };
  if (isKakaoBudgetAskTokenV229159(utterance)) {
    const answer = await answerKakaoBudgetAskTokenV229159(env, { utterance, state: activeFlowBeforeRouting, user, payload, currentHouseholdId: await currentHouseholdIdV229181() });
    return kakaoText(answer.text, answer.quickReplies || []);
  }
  if (activeFlowBeforeRouting && ["create_household", "join_household", "household_choice"].includes(activeFlowBeforeRouting.flow)) {
    // V22.9.144 독립 검토 F3: 해 말·연도 + N월을 적은 금액 있는 예산 설정 명령은 새 가계부 이름·가계부 고르기 단계의 입력값이 아니다(예전에는
    // 달력 답이 먼저 받았다). 흐름을 끊고 아래 길로 보낸다.
    // V22.9.181 R1: 해 말이 없어도 예산 명령 하나(전체·기본 분류 — ‘예산설정 50만원’·‘식비 예산 30만원’)면 같다. 예전에는 새 가계부 이름이 ‘예산설정 50만원’ 이 되거나(만들지 물음)
    // 코드·가계부 고르기를 다시 묻기만 했다. 사용자 분류일 수 있는 이름(‘우리집 예산 50만원’)은 예전처럼 흐름이 받는다.
    if (shouldInterruptKakaoFlowV2254(activeFlowBeforeRouting, utterance, stripKakaoBotMention(routeFacts.raw)) || isKakaoBudgetYearMonthCommand(utterance) || (routeFacts.exactBudget && isKakaoBudgetPlainTargetV229181(utterance))) {
      await clearKakaoFlowState(env, user.id, payload);
    } else {
      const activePreFlow = await handlePreHouseholdGuidedFlow(env, { utterance, user, payload, nickname, origin, roomLinkPromise: linkedGroupPromise, recordLike: firstRecordInput });
      if (activePreFlow) return kakaoText(activePreFlow.text, activePreFlow.quickReplies || []);
    }
  }
  // V22.9.159(제보 점검 2026-12-05 — K2a): 예산 설정의 금액·확인 단계에서 온 ‘강한 기록’(‘식비로 90만원’·‘식비 90만원’·‘전체 90만원’)은 저장하지 않고 되묻는다.
  // 예전에는 강한 기록이라 흐름을 건너뛰어 900,000원 지출로 저장됐다. 앞에 ‘지출’·‘수입’ 을 붙인 말(되묻기 단추가 보내는 글)은 묻지 않고 그 구분대로 저장한다
  // (저장한 답 끝에서 흐름을 닫는다 — K2b). 1:1·단톡방 같은 길이고, 흐름이 없거나 다른 단계면 예전 그대로다.
  // 단톡방은 강한 기록이 아니어도 기록으로 읽힌 말(groupFirstRecord — ‘월 90만원’)을 흐름보다 먼저 저장하므로 그 말도 같이 되묻는다(1:1 은 그런 말을 흐름이 받는다).
  // Codex 처음 검토(2026-12-05) 고침:
  //  #7 금액·확인 단계에서는 여러 줄인지 먼저 본다. 금액이 든 여러 줄은 앞말(‘지출’·‘수입’)이 있어도 어느 쪽으로도 쓰지 않고 흐름을 닫은 뒤 다시 받는다(예전에는
  //     첫 줄의 ‘지출’ 이 묶음 전체를 되묻기에서 빼 예산 줄까지 지출로 저장됐고, 반대로 기록 한 줄을 예산 금액으로 묻기도 했다). 앞말 예외는 한 줄일 때만이다.
  //  #6 받은 돈·내 계좌 이체처럼 저장 직전 안전망(recordGuard)에 걸리는 한 줄은 이 되묻기 대신 그 안전망 답을 받는다(아래 저장 지점) — 방향이 불확실한 말로
  //     예산·기록을 고르는 단추를 만들지 않는다.
  // V22.9.181 R1: 정하는 말까지 적은 예산 명령 하나(‘예산설정 60만원’)는 뜻이 하나라 되묻지 않고 바로 정한다(아래 예산 처리기 — 정한 뒤 흐름을 닫는다). 한 분류의 금액을 묻는 중에 온 전체
  // 예산 명령(‘식비’ 단계의 ‘예산설정 30만원’)은 어느 예산인지 갈려 예전처럼 되묻는다. 정하는 말이 없는 꼴(‘예산은 30만원’)도 예전 그대로다.
  const budgetPassV229181 = kakaoBudgetPassesFlowV229181(routeFacts, activeFlowBeforeRouting);
  const budgetAmountStepV229159 = !budgetPassV229181 && activeFlowBeforeRouting?.flow === "budget_setup" && ["amount", "confirm"].includes(String(activeFlowBeforeRouting.step || ""));
  const multiLineV229159 = String(utterance || "").split(/\r?\n/).filter((line) => line.trim()).length > 1;
  // V22.9.178(Codex 처음 검토 P2-5): 한꺼번에 바꾸기·기간 정산 말(여러 줄로 보낸 ‘정산\n12/20~12/22’)은 금액 단계의 값이 아니다 — 한 줄로 보낸 같은 말처럼 그 처리기가 받는다.
  if (budgetAmountStepV229159 && multiLineV229159 && !routeFacts.settleBulkCommand && (preParsedList.length || parseAmountValue(utterance) > 0)) {
    const budgetAsk = await kakaoBudgetFlowRecordAskV229159(env, { state: activeFlowBeforeRouting, utterance, parsedList: preParsedList, user, payload });
    return kakaoText(budgetAsk.text, budgetAsk.quickReplies || []);
  }
  if (budgetAmountStepV229159 && !recordGuard
    && (strongTransactionInput || groupFirstRecord) && preParsedList.length && !/^(?:지출|수입)(?=\s|[:：]|$)/.test(normalizeText(utterance))) {
    const budgetAsk = await kakaoBudgetFlowRecordAskV229159(env, { state: activeFlowBeforeRouting, utterance, parsedList: preParsedList, user, payload, currentHouseholdId: await currentHouseholdIdV229181() });
    return kakaoText(budgetAsk.text, budgetAsk.quickReplies || []);
  }
  // V22.9.159(K2b): 예산 설정이 열린 채 기록을 저장하면 저장한 답 끝에서 그 흐름을 닫는다(transaction-save.js — 저장 세 곳에 같은 함수를 넘긴다).
  // Codex 처음 검토 #9: 읽었던 흐름 상태가 그대로일 때만 닫는다(그사이 다른 요청이 연 새 흐름을 지우지 않게). 실제 새 저장이 있을 때만 부른다(transaction-save.js).
  const stopFlowV229159 = activeFlowBeforeRouting?.flow === "budget_setup"
    ? async () => ((await clearKakaoFlowStateIfUnchangedV229159(env, user.id, payload, activeFlowBeforeRouting)) ? KAKAO_BUDGET_FLOW_STOPPED_V229159 : "")
    : null;

  // V22.9.187(첫 10분 설계서 3-6): 아직 기록이 없는 방에서 ‘가계부’·‘가계부 만들기’(글자가 딱 여섯 — first-minutes-v229187.js)를 보내면 따로 만들지 않아도 된다고 알린다. 예전에는 그 방 가계부가
  // 이미 있거나 이 말로 막 준비할 수 있는데도 종류 → 이름 → 확인 → 연결까지 물었고, 그사이 보낸 기록은 저장되지 않았다. 새로 만들고 싶으면 카드의 [가계부 하나 더 만들기] 가 예전 흐름을 연다.
  // 열린 단계가 있으면(이름을 적는 중 등) 그 단계가 먼저다. 연결된 방은 기록이 있는지부터 읽는다 — 있으면 여기서 들이지 않고 예전 길로 간다(조회 전용·이용 제한도 같다).
  // 여섯 가운데 만들기 명령 셋(‘가계부 만들기’ 꼴)으로는 예전처럼 방 가계부를 준비하지도 참여시키지도 않는다 — 이용약관 3절이 그렇게 적고 있다. 지금 한 줄을 보내면 저장되는 방·분인지만
  // 읽고(kakaoRoomOpenToV229187) 같은 카드로 답한다. 준비·참여와 약관 안내는 그다음 첫 기록의 답이 한다. 나머지 셋(‘가계부’ 등)은 예전에도 이 방에 들였다.
  let ledgerTriedV229187 = null; // 이 말로 들이려다 못 들인 결과 — 아래 보통 길이 같은 참여를 한 번 더 하지 않게 넘긴다(실패한 요청의 DB 호출이 두 배가 됐다)
  if (roomJoinEligible && !strongTransactionInput && !activeFlowBeforeRouting && kakaoFirstCardOnV229187(env) && isKakaoLedgerWordV229187(routeFacts.raw)) {
    const [ledgerHouseholds, ledgerRoom] = await Promise.all([settle(householdsPromise), settle(linkedGroupPromise)]);
    const ledgerRole = ledgerRoom?.id ? String(ledgerHouseholds.find((h) => String(h.id) === String(ledgerRoom.id))?.role || "") : "";
    const ledgerMember = ["owner", "admin", "member"].includes(ledgerRole), ledgerAskOnly = isKakaoCreateFlowCommand(utterance);
    if ((ledgerMember || !ledgerRole || ledgerRole === "pending") && (!ledgerRoom?.id || await kakaoRoomEmptyV229187(env, ledgerRoom.id))
      && (ledgerMember || !ledgerAskOnly || await kakaoRoomOpenToV229187(env, botGroupKey, user.id, ledgerRoom?.id || "", ledgerRole))) {
      const ledgerJoined = ledgerMember || ledgerAskOnly ? null : await joinRoomOnCallSync({ user, role: ledgerRoom?.id ? ledgerRole : undefined, source: "ledger_word" });
      if (!ledgerMember && !ledgerAskOnly) ledgerTriedV229187 = { joined: ledgerJoined };
      if (ledgerMember || ledgerAskOnly || roomJoinedResult(ledgerJoined)) {
        if (usage) usage.intent = "CREATE_HOUSEHOLD";
        // 막 준비했거나 방금 참여했으면 그 한 줄이 앞 말풍선(약관과 함께)이고, 아니면 말풍선은 이 카드 하나다(방 가계부가 있으면 글 첫 줄이 그 이름).
        const ledgerNotice = roomJoinNoticeLine(ledgerJoined), ledgerBook = ledgerJoined?.household || ledgerRoom;
        return kakaoFirstCardReplyV229187(env, "create", { notice: ledgerNotice, lead: ledgerNotice || !ledgerBook?.id ? "" : `이 방 가계부: ${ledgerBook.name || "가계부"}` });
      }
    }
  }

  if (!strongTransactionInput && isKakaoCreateFlowCommand(utterance)) {
    const directName = sanitizeHouseholdNameInput(parseCreateHouseholdCommand(utterance));
    if (directName) {
      const kind = inferKakaoCreateKind(directName) || "직접 입력";
      await saveKakaoFlowState(env, user.id, payload, { flow: "create_household", step: "confirm_name", data: { kind, name: directName }, attempts: 0 });
      return kakaoText([`가계부 이름: ${directName}`, kind !== "직접 입력" ? `용도: ${kind}` : "", "", "이 이름으로 만들까요?"].filter(Boolean).join("\n"), dedupeQuickReplies([["이 이름으로 만들기", "이 이름으로 만들기"], ["이름 다시 입력", "이름 다시 입력"], ["취소", "취소"]]));
    }
    await saveKakaoFlowState(env, user.id, payload, { flow: "create_household", step: "kind", data: {} });
    return kakaoText(kakaoCreateKindPromptText(), kakaoCreateKindQuickReplies());
  }

  // V22.9.37 감사 H3: 앱이 복사해 주는 초대 문구 "가계부 참여 CODE"는 참여 흐름 안내가 아니라 그 코드로 바로 참여다(아래 joinCode 경로).
  if (!strongTransactionInput && isKakaoJoinFlowCommand(utterance) && !parseJoinCode(utterance)) {
    await saveKakaoFlowState(env, user.id, payload, { flow: "join_household", step: "code", data: {} });
    return kakaoText("초대코드를 입력해 주세요.\n예: ABC123", [["취소", "취소"]]);
  }

  const createHouseholdName = sanitizeHouseholdNameInput(parseCreateHouseholdCommand(utterance));
  if (createHouseholdName) {
    const kind = inferKakaoCreateKind(createHouseholdName) || "직접 입력";
    await saveKakaoFlowState(env, user.id, payload, { flow: "create_household", step: "confirm_name", data: { kind, name: createHouseholdName }, attempts: 0 });
    return kakaoText([`가계부 이름: ${createHouseholdName}`, kind !== "직접 입력" ? `용도: ${kind}` : "", "", "이 이름으로 만들까요?"].filter(Boolean).join("\n"), [["이 이름으로 만들기", "이 이름으로 만들기"], ["이름 다시 입력", "이름 다시 입력"], ["취소", "취소"]]);
  }

  if (!strongTransactionInput && isHouseholdSwitchCommand(utterance)) {
    const households = await settle(householdsPromise);
    // V22.9.159(Codex 처음 검토 — K3 #4, 바탕 동작이지만 함께 고침): 1:1 에서 후보가 하나여도 그 가계부에 단톡방 흔적이 있으면(읽기 실패 포함) 바로 고르지 않고
    // 목록을 보여 번호·이름으로 고르게 한다(예전에는 방 가계부를 바로 골라 다음 1:1 기록이 방 가계부에 들어갔다). 흔적이 없는 하나는 예전처럼 바로 고른다.
    // V22.9.162 ⑤ K3 #4: 흔적 확인과 선택 쓰기를 한 가계부 잠금 안으로 옮겼다(beginKakaoHouseholdChoice → kakaoPickSoleHouseholdV229162 — 처음 읽은 선택 값
    // 그대로일 때만 쓴다). 흔적을 읽은 뒤 쓰기 전에 방 연결이 끝나 묻지 않고 방 가계부를 고르던 틈(재검토 P1 #4)을 막는다.
    // 처음 읽은 선택 값을 모르면(읽기 실패) 바로 고르지 않고 목록으로 묻는다.
    let switchSelected = "";
    if (!botGroupKey) { try { switchSelected = await settle(selectedHouseholdIdPromise); } catch (_) { switchSelected = null; } }
    const choice = await beginKakaoHouseholdChoice(env, {
      user, payload, households, action: botGroupKey ? "bind" : "select", origin, groupKey: botGroupKey, forceChoice: !!botGroupKey || switchSelected === null,
      selectedHouseholdId: switchSelected || "", editWindowKey: editWindowKeyV229181,
    });
    return kakaoText(choice.text, choice.quickReplies || []);
  }

  const groupBindCode = parseGroupBindCommand(utterance);
  if (groupBindCode) {
    const result = await bindKakaoGroupByInviteCode(env, user, botGroupKey, groupBindCode);
    if (!result.ok) {
      if (result.error === "no_group_key") return kakaoText("👥 단톡방 연결은 그룹 채팅방 안에서만 사용할 수 있어요.\n\n단톡방에 봇을 추가한 뒤 아래처럼 보내주세요.\n단톡방 연결 ABC123");
      if (result.error === "not_found") return kakaoText(`초대코드 ${groupBindCode}를 찾지 못했어요. 코드를 다시 확인해 주세요.`);
      if (result.error === "not_allowed") return kakaoText("단톡방 연결은 해당 가계부의 소유자 또는 관리자만 할 수 있어요. 웹 로그인 계정과 카카오 계정이 분리되어 있다면 계정 감사 화면에서 먼저 확인해 주세요.");
      if (result.error === "not_allowed_current") return kakaoText(`이 단톡방은 현재 ‘${result.current?.name || "다른 가계부"}’에 연결되어 있어요. 연결을 바꾸려면 현재 연결 가계부와 새 가계부 양쪽에서 소유자 또는 관리자 권한이 필요해요.`);
      if (result.error === "replace_confirmation_required") {
        const editWindow = await closeKakaoEditWindowV229181(env, editWindowKeyV229181, payload); // V22.9.181 R2
        if (!editWindow.ok) return kakaoEditWindowStuckReplyV229181(env);
        await saveKakaoFlowState(env, user.id, payload, { flow: "household_choice", step: "confirm_bind", data: { action: "bind", group_key: botGroupKey, target_household_id: result.household?.id || "", current_household_id: result.current?.id || "" } });
        // V22.9.79 감사 N-5: 현재 연결과 바꿀 가계부의 이름이 같으면 역할·만든 날(·시각)로 구별해 보여 준다(이름이 다르면 예전과 같다).
        const bindCurrent = result.current?.id ? { ...result.current, role: result.current_role } : null;
        const bindTarget = { ...(result.household || {}), role: result.role };
        return kakaoText(["단톡방 연결을 변경할까요?", bindCurrent?.name ? `현재: ${kakaoHouseholdReplyName(bindCurrent, [bindTarget])}` : "현재: 연결되지 않음", `변경: ${bindCurrent ? kakaoHouseholdReplyName(bindTarget, [bindCurrent]) : (result.household?.name || "가계부")}`, kakaoRoomBindConfirmLine(result.household?.name), "", "연결하려면 ‘응’ 또는 ‘연결하기’를 입력해 주세요."].join("\n"), [["연결하기", "연결하기"], ["취소", "취소"]]);
      }
      return kakaoText("단톡방 연결을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
    if (result.already_linked) return kakaoText(`이 단톡방은 이미 ‘${result.household.name}’ 가계부에 연결되어 있어요.`, kakaoStartQuickReplies(true));
    return kakaoText(await kakaoRoomBindDoneText(env, result.household), [["기록방법", "기록방법"], ["예산설정", "예산설정"], ["이번달요약", "이번달요약"]]);
  }

  if (!strongTransactionInput && isGroupLinkInfoCommand(utterance)) {
    // V22.9.63: 단톡방에서 소유자·관리자가 ‘단톡방연결’을 보내면 안내문이 아니라 연결할 가계부 선택으로 바로 간다. 예전 안내문은
    // 빠른 답장이 다시 ‘단톡방연결’이라 같은 안내만 돌았고, 초대코드를 직접 쳐야만 연결이 바뀌었다(2026-10-19 운영 보고).
    // ‘단톡방 정보’처럼 연결이라는 말이 없는 요청과, 관리할 가계부가 없는 사람에게는 예전처럼 상태만 보여 준다.
    if (botGroupKey && /연결/.test(String(utterance || ""))) {
      const [households, linkedGroupHousehold] = await Promise.all([settle(householdsPromise), settle(linkedGroupPromise)]);
      if (kakaoManageableHouseholds(households).length) {
        const choice = await beginKakaoHouseholdChoice(env, { user, payload, households, action: "bind", origin, groupKey: botGroupKey, forceChoice: true, editWindowKey: editWindowKeyV229181 });
        if (choice.stuckV229181) return kakaoText(choice.text, choice.quickReplies || []);
        // V22.9.79 감사 N-5: 내 가계부 중에 같은 이름이 또 있으면 현재 연결도 역할·만든 날(·시각)로 구별해 보인다.
        const currentLine = linkedGroupHousehold?.id ? `현재 연결: ${kakaoHouseholdReplyName({ ...linkedGroupHousehold, role: households.find((h) => String(h.id) === String(linkedGroupHousehold.id))?.role }, households)}` : "현재 연결: 없음";
        return kakaoText(`${currentLine}\n${choice.text}`, choice.quickReplies || []);
      }
    }
    const groupInfoText = await kakaoGroupInfoText(env, payload, origin, user);
    // V22.9.133: 삭제·해제된 방의 안내에는 ‘이 방에서 새로 시작’ 줄이 있다 — 그 단추를 맨 앞에 단다(그 밖의 방은 예전 단추 그대로).
    return kakaoText(groupInfoText, groupInfoText.includes(`‘${KAKAO_ROOM_RESTART_COMMAND_V229133}’`)
      ? [[KAKAO_ROOM_RESTART_COMMAND_V229133, KAKAO_ROOM_RESTART_COMMAND_V229133], ["가계부만들기", "가계부만들기"], ["초대코드", "초대코드"]]
      : [["가계부만들기", "가계부만들기"], ["초대코드", "초대코드"]]);
  }

  // V22.9.122 AZ-1(출시 전 점검 2026-11-14): ‘초대코드 CODE’·‘참여코드 CODE’도 ‘참여 CODE’와 같은 참여 길로 보낸다(아래 초대코드 보기·방 자동 참여보다 먼저, 승인 대기 규칙 그대로).
  const joinCode = strongTransactionInput ? "" : (parseJoinCode(utterance) || parseInviteCodeJoinCommand(utterance));
  if (joinCode) {
    try {
      const joined = await joinHouseholdByCode(env, user.id, joinCode);
      if (!joined) return kakaoText(`초대코드 ${joinCode}를 찾지 못했어요. 코드를 다시 확인해 주세요.`);
      // V22.9.37 감사 H2: 단톡방에서 보낸 참여 명령은 1:1 개인 가계부 선택을 바꾸지 않는다.
      // V22.9.162(Codex 재검토 N6): 고르기는 목록에서 고르는 길과 같은 함수(그 가계부 잠금 안에서 선택 쓰기 → 표시 지우기)다. 잠금을 잡지 못하면 참여는 그대로이고
      // 고르지 못했다고 알린다(같은 말을 다시 보내면 이미 참여한 가계부를 다시 고른다).
      if (!botGroupKey && !["pending","blocked"].includes(joined.join_role) && !(await setKakaoSelectedHouseholdLockedV229162(env, user.id, joined.id))) {
        const text = `✅ ‘${joined.name}’ 가계부에 참여했어요.
${KAKAO_JOIN_PICK_BUSY_V229162}`;
        markKakaoNluOutcomeV229148(env, "flow_question", text);
        return kakaoText(text, [["가계부전환", "가계부전환"]]);
      }
      // V22.9.122 AZ-2(출시 전 점검 2026-11-14): 단톡방에서 참여해도 이 방은 그 가계부에 연결되지 않는데 ‘이제 … 바로 기록할 수 있어요’라고 했다(다음 방 기록은 ‘이 방의 공동 가계부’로 감).
      // 이 방이 그 가계부에 연결돼 있지 않으면 참여 범위(개인 대화·웹)와 ‘단톡방 연결 CODE’를 적는다. 방 연결은 위에서 이미 던져 둔 읽기를 받는다(조회 추가 없음).
      const roomNote = botGroupKey ? kakaoRoomJoinScopeNoteV229122(joined, joinCode, (await linkedGroupPromise)?.value) : "";
      if (["pending","blocked","viewer"].includes(joined.join_role)) return kakaoText((roleBlockedMessage(joined.join_role, joined.name) || `🕒 ‘${joined.name}’ 참여 요청을 보냈어요.`) + (joined.join_role === "pending" && roomNote ? `\n\n${roomNote}` : ""));
      return kakaoText(`✅ ‘${joined.name}’ 가계부에 참여했어요.\n\n${roomNote || "이제 ‘점심 12000원 국민카드’처럼 바로 기록할 수 있어요."}`, kakaoStartQuickReplies(true));
    } catch (err) {
      return kakaoText("초대코드 확인이 잠시 지연되고 있어요. 잠시 후 다시 시도해 주세요.");
    }
  }

  // V22.9.31: a trusted, explicit room record is its own lifecycle operation. Public
  // conversation and manual creation/join/bind flows above never grant automatic membership.
  if (groupFirstRecord) {
    const limit = boundedRuntimeNumber(env.KAKAO_BULK_LIMIT, 25, 1, 80);
    if (preParsedList.length > limit) return kakaoText(`한 번에 ${limit}건까지 입력할 수 있어요. ${preParsedList.length}건 모두 저장하지 않았어요. 내용을 나눠 다시 보내 주세요.`);
    // V22.9.120 후속(독립 검토 P3): 금액 상한 검사를 안전망 뒤로 옮겨 세 저장 지점(방·1:1 첫 기록·1:1)이 같은 순서(안전망 → 금액 상한)로 답한다
    // (‘올해 목표 30억 모으기’ 는 어디서나 계획 안내). 방 정보는 위에서 이미 읽기 시작했으므로 DB 호출은 늘지 않는다. 조회 전용·이용 제한은 예전처럼 금액 상한을 먼저 알린다.
    const tooLarge = preParsedList.find((parsed) => Number(parsed.amount || 0) > MAX_TRANSACTION_AMOUNT);
    const tooLargeReply = () => kakaoText(`금액이 너무 커서 저장하지 않았어요.\n입력 금액: ${numberWithCommas(tooLarge.amount)}원\n최대 ${numberWithCommas(MAX_TRANSACTION_AMOUNT)}원까지 기록할 수 있어요. 금액을 확인해 다시 보내 주세요.`);
    // V22.9.120 후속 3(재검토 P3): 안전망에 걸리지 않은 말의 금액 상한 안내는 방 정보 읽기를 기다리지 않는다(예전처럼 읽기 전에 답하므로 읽기가 실패해도 상한 안내).
    if (!recordGuard && tooLarge) return tooLargeReply();
    // V22.9.79 감사 N-5: 방 기록의 저장 답장도 같은 이름 가계부를 구별한다 — 이미 던져 둔 내 가계부 목록을 답장 만들 때 쓰도록 넘긴다(조회는 늘지 않는다).
    const room = roomContext ? await roomContext.ready : null;
    const common = { payload, user, kakaoUserKey, nickname, origin, utterance, parsedList: preParsedList, handlerStartedAt, canDeferSave, groupKey: botGroupKey, editSessionNotice, householdRowsPromise: householdsPromise.then((result) => result.value || null), ...(room || {}), stopFlowV229159 };
    const mergedV229187 = !!room?.redirectValue || String(user.kakao_user_key || "").startsWith("merged:") || /\(통합됨\)\s*$/.test(String(user.nickname || ""));
    if (room?.observed.link && (room.observed.done || !room.observed.marker) && room.membership.household && !mergedV229187) {
      const role = bestRoleFromRows(room.membership.roomRows.filter(row => String(row.user_id) === String(user.id)));
      if (["owner", "admin", "member"].includes(role)) {
        if (recordGuard) return kakaoRecordGuardReplyV229120(recordGuard, editSessionNotice, env);
        if (tooLarge) return tooLargeReply();
        const household = { ...room.membership.household, role, from_group_link: true, bot_group_key: botGroupKey };
        return await saveKakaoParsedTransactionsReply(env, { ...common, household, householdLabel: kakaoHouseholdReplyName(household, room.membership.households), firstNotice: editSessionNotice });
      }
      if (["viewer", "blocked"].includes(role)) return tooLarge ? tooLargeReply() : kakaoText(roleBlockedMessage(role, room.membership.household.name));
    }
    // V22.9.120: 저장하지 않고 되묻는 말도 이 방을 부른 것이므로 V22.9.115 처럼 답 뒤에 이 방 가계부에 들인다(설명서·빈 멘션과 같은 길).
    // V22.9.187: 이렇게 들어온 분은 다음 말부터 이미 구성원이라 약관 안내를 받을 자리가 이 답뿐이다 — 맨 앞 말풍선에 단다. 예전에는 안내 없이 들이고 운영 이벤트만 남겼는데(V22.9.118·120),
    // 앞 판에서 저장되며 안내가 나가던 ‘커피 45’ 같은 첫 말이 이 판부터 되묻는 말이다. 들이지 않는 때(해제·삭제된 방, 이 가계부에서 나간 분)와 이미 쓰던 분(합쳐진 계정)에게는 달지 않는다.
    if (recordGuard) {
      if (roomJoinEligible) {
        const joining = !mergedV229187 && kakaoRoomPhaseOf(room?.observed || {}) !== "retired" && !await kakaoRoomDepartedFromHousehold(env, botGroupKey, user.id, room?.observed.link?.household_id);
        if (joining && env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.termsNoticeV229118 = true;
        await deferKakaoAfterReply(env, () => joinRoomOnCallSync({ user, source: "record_guard" }), { cost: 26 });
      }
      return kakaoRecordGuardReplyV229120(recordGuard, editSessionNotice, env);
    }
    if (tooLarge) return tooLargeReply();
    return await tryKakaoGroupFirstRecord(env, common);
  }

  // V21.5.1: 회원목록과 그룹 연결을 병렬 조회하고 결과를 재사용해 중복 Supabase 왕복을 줄입니다.
  // V22.9.16: 그 조회는 이미 위에서 흐름 상태와 나란히 던져 두었다. 여기서는 받기만 한다.
  let [households, linkedGroupHousehold, selectedHouseholdId] = await Promise.all([
    settle(householdsPromise),
    settle(linkedGroupPromise),
    settle(selectedHouseholdIdPromise),
  ]);
  const pendingHousehold = households.find((h) => String(h.role || "") === "pending") || null;
  let activeHouseholds = households.filter((h) => !["pending", "blocked"].includes(String(h.role || "member")));
  // V22.9.37 감사 H15: 승인 대기 중인 사람은 자기 참여 요청을 거둘 수 있다. 내 pending 행 하나만 지우고 확인된 뒤에만 알린다.
  if (!strongTransactionInput && isJoinCancelCommand(utterance)) {
    const pendingRows = households.filter((h) => String(h.role || "") === "pending");
    if (!pendingRows.length) return kakaoText("취소할 참여 요청이 없어요. 승인 대기 중인 가계부가 없습니다.");
    if (pendingRows.length > 1) return kakaoText([`승인 대기 중인 가계부가 ${pendingRows.length}개예요.`, ...pendingRows.slice(0, 5).map((h, index) => `${index + 1}. ${h.name || "가계부"}`), "", `취소할 가계부는 웹 가계부 관리에서 골라 주세요.\n${origin}/my/households`].join("\n"));
    try {
      const cancelled = await cancelPendingHouseholdJoin(env, user.id, pendingRows[0].id);
      if (!cancelled.cancelled) return kakaoText(`‘${pendingRows[0].name}’ 참여 요청을 취소하지 못했어요. 승인 대기 상태는 그대로예요. 잠시 뒤 다시 시도해 주세요.`);
    } catch (err) {
      return kakaoText(`‘${pendingRows[0].name}’ 참여 요청 취소 결과를 확인하지 못했어요. ‘시작’으로 현재 상태를 먼저 확인해 주세요.`);
    }
    return kakaoText(`✅ ‘${pendingRows[0].name}’ 참여 요청을 취소했어요.\n다시 참여하려면 초대코드를 다시 보내 주세요.`);
  }
  // V22.9.115: 단톡방에서 봇을 부르기만 해도 이 방 가계부의 구성원으로 들이고(승인 대기도 구성원으로), 가계부가 없는 방이면 첫 호출자를 소유자로 공동 가계부를 준비해
  // 그 가계부로 명령을 잇는다(답 맨 앞 한 줄은 래퍼 prependKakaoRoomJoinNoticeV229115). ‘초대’(초대코드 보기·구성원 초대)는 가계부 없는 방에서만 예전처럼 둔다(그 사람은 자기 가계부를 이 방에 연결하려는 것일 수 있다); 연결된 방에서는 들인 뒤 처리한다. 나간 이력·해제된 방·
  // 조회 전용·이용 제한·실패는 아래 예전 안내가 그대로 답한다.
  // V22.9.126 D-7(최종 점검): 금액이 분명한 기록 문장(‘초대권 15000원’)은 ‘초대’ 낱말이 있어도 초대 명령으로 보지 않는다(아래 세 곳도 같다).
  const inviteCommandV229126 = !strongTransactionInput && isInviteCommand(utterance);
  // V22.9.187: 이 말로 방 가계부가 막 준비됐는지(created), 막 참여했는지(joined). 준비됐으면 인사·모르는 말의 답이 첫 카드이고, 이 길로 저장되는 숫자만 보낸 첫 기록(‘12000’)도 첫 기록 답이다(transaction-save.js).
  let roomFirstV229187 = "";
  if (roomJoinEligible && (linkedGroupHousehold?.id || !inviteCommandV229126)) {
    const roomRole = linkedGroupHousehold?.id ? String(households.find((h) => String(h.id) === String(linkedGroupHousehold.id))?.role || "") : "";
    if (!linkedGroupHousehold?.id || !roomRole || roomRole === "pending") {
      const joined = ledgerTriedV229187 ? ledgerTriedV229187.joined : await joinRoomOnCallSync({ user, role: linkedGroupHousehold?.id ? roomRole : undefined, source: "command" });
      if (roomJoinedResult(joined)) {
        linkedGroupHousehold = joined.household;
        households = [...households.filter((h) => String(h.id) !== String(joined.household.id)), { ...joined.household, role: joined.role }];
        activeHouseholds = households.filter((h) => !["pending", "blocked"].includes(String(h.role || "member")));
        roomFirstV229187 = joined.roomCreatedNow ? "created" : joined.joinedNow ? "joined" : "";
        if (env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.roomJoinNotice = roomJoinNoticeLine(joined);
      }
    }
  }
  if (botGroupKey && !linkedGroupHousehold?.id && !inviteCommandV229126) {
    const unlinkedOptions = await unlinkedRoomTextOptions(strongTransactionInput);
    return kakaoText(kakaoUnlinkedGroupStartText(activeHouseholds, origin, unlinkedOptions), unlinkedRoomQuickReplies(unlinkedOptions));
  }
  // V22.9.79 감사 B-10: 연결된 방에서는 이 안내를 하지 않는다. 내 승인 대기 가계부는 이 방 가계부와 다른 것일 수 있고(남의 가계부 이름이 방에
  // 나갔다), 이 방 가계부의 승인 대기는 승인 없이 기록 한 번으로 참여되므로 "관리자가 승인해야"가 틀리다. 아래 방 분기가 방 기준으로 답한다.
  if (pendingHousehold && !activeHouseholds.length && !botGroupKey && !isHelpCommand(utterance) && !isLinkCommand(utterance) && !inviteCommandV229126) {
    return kakaoText(`🕒 아직 승인 대기 중입니다.\n가계부: ${pendingHousehold.name}\n\n관리자가 참여자를 승인해야 기록할 수 있어요.`);
  }
  if (!botGroupKey && seedChatFirst && firstRecordInput && !selectedHouseholdId &&
      (!households.length || (households.length === 1 && households[0].role === "owner"))) {
    if (recordGuard) return kakaoRecordGuardReplyV229120(recordGuard, editSessionNotice, env); // V22.9.120 후속: 안전망 → 금액 상한(세 저장 지점 같은 순서)
    const tooLarge = preParsedList.slice(0, boundedRuntimeNumber(env.KAKAO_BULK_LIMIT, 25, 1, 80)).find((parsed) => Number(parsed.amount || 0) > MAX_TRANSACTION_AMOUNT);
    if (tooLarge) return kakaoText(`금액이 너무 커서 저장하지 않았어요.\n입력 금액: ${numberWithCommas(tooLarge.amount)}원\n최대 ${numberWithCommas(MAX_TRANSACTION_AMOUNT)}원까지 기록할 수 있어요. 금액을 확인해 다시 보내 주세요.`);
    const firstReply = await tryKakaoChatFirstRecord(env, { payload, user, kakaoUserKey, nickname, origin, utterance, parsedList: preParsedList, handlerStartedAt, canDeferSave, selectedHouseholdId, prereadV229181: routingSnapshot?.chatFirst || null });
    if (firstReply) return firstReply;
    // A queued first request may have published the one personal household meanwhile.
    [households, selectedHouseholdId] = await Promise.all([fetchUserHouseholds(env, user.id), getKakaoSelectedHouseholdId(env, user.id)]);
    activeHouseholds = households.filter((h) => !["pending", "blocked"].includes(String(h.role || "member")));
  }
  // V22.9.43: 연결된 단톡방에서는 가계부가 하나도 없는 사람도 아래 방 분기에서 ‘거래 한 번이면 참여’ 안내를 받는다.
  if (!households.length && !(botGroupKey && linkedGroupHousehold?.id)) return kakaoFirstContactReplyV229148(env, utterance, origin);

  let household = null;
  let accessRole = "";
  let autoSelectAtSaveV229162 = null; // V22.9.162 ⑤ K3: 저장 지점에서 잠금 안에 고를 가계부(아래 일반 길)
  if (botGroupKey) {
    if (!linkedGroupHousehold?.id) {
      if (!strongTransactionInput && isInviteCommand(utterance)) {
        const choice = await beginKakaoHouseholdChoice(env, { user, payload, households: activeHouseholds, action: "invite", origin, groupKey: botGroupKey, editWindowKey: editWindowKeyV229181 });
        return kakaoText(choice.text, choice.quickReplies || []);
      }
      const unlinkedOptions = await unlinkedRoomTextOptions(strongTransactionInput);
      return kakaoText(kakaoUnlinkedGroupStartText(activeHouseholds, origin, unlinkedOptions), unlinkedRoomQuickReplies(unlinkedOptions));
    }
    household = { ...linkedGroupHousehold, from_group_link: true, bot_group_key: botGroupKey };
    // V22.9.129: 이 방 가계부 번호를 답 마무리(kakaoRoomLedgerLinksResponseV229129)에 넘겨, ‘웹가계부’ 링크 단추가 있는 답이 방 연결을 다시 읽지 않게 한다.
    if (roomJoinEligible && env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.roomHouseholdIdV229129 = String(linkedGroupHousehold.id);
    const membership = households.find((h) => String(h.id) === String(linkedGroupHousehold.id));
    accessRole = membership?.role || "";
    // V22.9.43: \uC5F0\uACB0\uB41C \uBC29\uC740 \uC2B9\uC778 \uC5C6\uC774 \uAC70\uB798 \uD55C \uBC88\uC73C\uB85C \uCC38\uC5EC\uD55C\uB2E4(group-links-first-record.js). \uAE30\uB85D\uC774 \uC544\uB2CC \uB9D0\uC5D0\uB294 \uADF8 \uBC29\uBC95\uC744 \uC54C\uB9B0\uB2E4.
    // V22.9.72: \uCC38\uC5EC \uC804 \uC548\uB0B4\uB294 \uC138 \uC904\uB85C \uC904\uC774\uACE0 \uB9E8 \uC544\uB798 \u2018\uAE30\uB85D\uD558\uAE30\u2019(\uBA58\uC158) \uBC84\uD2BC\uC73C\uB85C \uB2E4\uC74C \uD589\uB3D9\uC744 \uC787\uB294\uB2E4(2026-10-20 \uB514\uC790\uC774\uB108 \uD53C\uB4DC\uBC31).
    // \uB098\uAC04 \uC774\uB825\uC774 \uC788\uB294 \uC0AC\uB78C\uC740 \uC2E4\uC81C \uAE30\uB85D \uC2DC\uB3C4\uC5D0\uC11C group-links-first-record.js \uAC00 \uCD08\uB300\uCF54\uB4DC \uC548\uB0B4\uB85C \uAC70\uC808\uD55C\uB2E4.
    // V22.9.79 감사 B-10: 나간 이력이 있는 사람에게는 "기록을 보내면 바로 참여돼요"라고 하지 않는다(실제로는 자동으로 다시 참여하지 않는다).
    if (!accessRole) return await kakaoRoomJoinGuideReply(env, { payload, groupKey: botGroupKey, user, household, role: "" });
  } else {
    household = activeHouseholds.find((h) => String(h.id) === String(selectedHouseholdId || "")) || null;
    // V22.9.162(Codex 처음 검토 P2): 나간 가계부의 옛 선택은 읽은 값일 때만 비운다(그사이 다른 요청이 새로 고른 선택을 덮지 않는다).
    if (!household && selectedHouseholdId) await clearKakaoSelectedHousehold(env, user.id, { ifValue: selectedHouseholdId });
    // V22.9.162 ⑤ K3(사용자 12-05 ‘좁게 자동 선택 + 안내’): 고른 가계부가 없는 1:1 사용자 중 좁은 경우만 묻지 않고 고른다(조건은 household-budget-commands.js
    // kakaoAutoSelectSoleCandidateV229162 위 설명 — 초대·연결·가계부 바꾸기·따로 산 것 나누기 명령은 고르지 않는다, 고르기 목록이 열린 채 온 요청도 고르지 않는다).
    // 기록으로 읽히는 말은 여기서 쓰지 않고 저장 지점에서 가계부 잠금을 잡은 채 다시 보고 쓴 뒤 INSERT 한다(autoSelectAtSaveV229162 — 2-1). 그 밖의 말은
    // 잠금 안에서 다시 보고 지금 고른다. 고르지 못하면 아래 예전 물음(‘아직 저장하지 않았어요 …’)이다.
    // 어느 말을 어느 길로 고르는지(거래 INSERT 가 잠금 밖에서 나지 않게):
    //  · 저장 지점에서 고름(autoSelectAtSaveV229162) = 첫 기록으로 읽히는 말(firstRecordInput). 예산 명령 꼴(‘식비예산 4500원’ — 아래 예산 처리기가 받는다)은
    //    빼고, 강한 기록이 아니면(한 글자 내용 ‘밥 4500원’) 열린 단계 흐름이 없을 때만 — 그래야 저장 지점 말고 다른 길이 이 가계부에 쓰지 않는다
    //    (강한 기록은 위아래의 다른 명령 길을 모두 비켜 간다).
    //  · 지금 고름 = 기록으로 읽히지 않는 말(해석 결과 없음 — 저장 지점에 와도 INSERT 가 없다)과 예산 명령 꼴(예산 처리기가 받아 저장 지점에 오지 않는다).
    //  · 그 밖의 말(해석은 됐지만 첫 기록 꼴이 아닌 말 등)은 고르지 않고 예전처럼 묻는다.
    if (!household && activeHouseholds.length) {
      const autoBlocked = inviteCommandV229126 || isInviteCommand(utterance) || isLinkCommand(utterance) || isGroupLinkInfoCommand(utterance)
        || !!parseGroupBindCommand(utterance) || isHouseholdSwitchCommand(utterance) || !!separatePurchaseCommand;
      const budgetCommandV229162 = !!parseDirectBudgetSetCommand(utterance);
      const autoAtSave = firstRecordInput && !budgetCommandV229162 && (strongTransactionInput || !activeFlowBeforeRouting);
      const autoNow = !preParsedList.length || budgetCommandV229162;
      const sole = autoAtSave || autoNow
        ? await kakaoAutoSelectSoleCandidateV229162(env, activeHouseholds, { blocked: autoBlocked, flowOpen: activeFlowBeforeRouting?.flow === "household_choice" })
        : null;
      // Codex 처음 검토(P1): 지금 고른 갈래는 잠금 안에서 다시 읽은 그 가계부 줄(역할 포함)로 잇는다 — 아래 권한 판정(조회 전용이면 예산 명령 등 쓰기 막음)이 그 역할을 본다.
      const picked = sole && !autoAtSave ? await kakaoAutoSelectSoleHouseholdV229162(env, { user, payload, household: sole }) : null;
      if (sole && autoAtSave) {
        household = sole;
        autoSelectAtSaveV229162 = sole;
      } else if (picked?.ok) {
        household = picked.household || sole;
      }
    }
    if (!household && activeHouseholds.length) {
      const choice = await beginKakaoHouseholdChoice(env, {
        user, payload, households: activeHouseholds,
        action: inviteCommandV229126 ? "invite" : "select",
        origin, forceChoice: true, editWindowKey: editWindowKeyV229181,
      });
      if (choice.stuckV229181) return kakaoText(choice.text, choice.quickReplies || []);
      // V22.9.159(K3 ②): 기록으로 읽히는 말이 이 물음을 불렀으면 저장하지 않았다고 먼저 알린다(예전에는 선택 물음만 나가 기록이 버려진 줄 몰랐다).
      if (firstRecordInput && !inviteCommandV229126) {
        const text = `${KAKAO_CHOICE_NOT_SAVED_V229159}\n\n${choice.text}`;
        markKakaoNluOutcomeV229148(env, "flow_question", text);
        return kakaoText(text, choice.quickReplies || []);
      }
      return kakaoText(choice.text, choice.quickReplies || []);
    }
    accessRole = household?.role || "";
  }
  if (!household) return kakaoFirstContactReplyV229148(env);

  // pending/blocked는 어떤 데이터 조회도 허용하지 않는다. viewer는 조회 명령만 허용한다.
  if (["pending", "blocked"].includes(accessRole)) {
    // V22.9.79 감사 B-10: 연결된 방의 승인 대기는 승인 없이 기록 한 번으로 참여된다(V22.9.43). 나간 이력이 있을 때만 승인을 기다려야 한다.
    if (botGroupKey && accessRole === "pending") return await kakaoRoomJoinGuideReply(env, { payload, groupKey: botGroupKey, user, household, role: "pending" });
    return kakaoText(roleBlockedMessage(accessRole, household.name));
  }
  if (accessRole === "viewer") {
    // V22.9.79: 조회 전용도 "어제 기록 보기"·"7월 3일 기록 보기"를 볼 수 있다. "오늘 기록 보기"는 최근 기록 낱말로 통과했는데 다른 날짜의 같은
    // 목록은 막혀 "요약/최근 조회는 가능하지만"이라는 안내와 맞지 않았다. 이 목록은 읽기뿐이고(내 기록을 번호로 보일 뿐), 수정·삭제·복구 말은
    // 날짜 목록 말이 아니라서 아래 막는 길을 그대로 지난다.
    const viewerReadCommand = isHelpCommand(utterance)
      || isSummaryCommand(utterance)
      || isRecentCommand(utterance)
      || isKakaoDailyListCommand(utterance)
      || isBudgetCommand(utterance)
      || isSettlementCommand(utterance) // V22.9.178: 기간 정산 말(‘정산 12/20~12/22’·‘12/20~22 정산 완료’)도 이 판정에 든다(완료 말은 정산 처리기가 소유자·관리자만 받는다)
      || !!parseKakaoSummaryRange(utterance)
      || !!parseKakaoCategoryAskV229162(utterance, { short: true }) // V22.9.167 K8 L: 짧은 꼴(‘식비 얼마’)도 조회다
      // V22.9.167 검토 R1-15: 안내 없는 말의 안내 줄(백업·탈퇴·초기화·분류 바꾸기·문의·로그인 — kakaoHelpTopicV229167)도 읽기다 — 조회 전용 구성원에게도 보인다(쓰기 0).
      // 예전(K8)에는 권한 막음 글로 끝났다. 답은 아래 같은 안내 줄 자리에서 나간다(그 앞 길은 이 말들을 받지 않는다).
      || !!kakaoHelpTopicV229167(utterance, origin)
      || isHouseholdSwitchCommand(utterance);
    // V22.9.79 통합 검토(T-44): 아래 길은 쓰는 말(새 기록·별도 구매·내 이름)을 조회 말보다 먼저 본다. 그래서 ‘요약 커피 4500’·‘정산 커피 4500’·
    // ‘8월 요약 커피 4500’·‘내 이름 설정 요약’이 위 조회 판정을 지나 저장됐다(V22.9.78 운영에도 있음). 쓰는 말로 읽히면 조회 낱말이 있어도 막는다.
    const viewerWriteInput = strongTransactionInput || !!separatePurchaseCommand || !!parseDirectMemberAliasCommand(utterance) || isKakaoMemberAliasCommand(utterance);
    if (!viewerReadCommand || viewerWriteInput) return kakaoText(roleBlockedMessage(accessRole, household.name));
  }

  // V22.9.43: 구성원 권한(기록만/기록·수정) 보기·바꾸기. 바꾸기는 소유자만 한다(kakaoMemberPolicyReply).
  if (separatePurchaseCommand) return handleKakaoSeparatePurchase(env, {command:separatePurchaseCommand,household,user,kakaoUserKey,payload});
  // V22.9.173: 정산 완료로 표시하기·미정산 내역·지출자 한꺼번에 바꾸기·되돌리기와 그 확인(settle-commands-v229173.js). 그 꼴이 아니면 null — 아래는 예전 길이다.
  const settleBulkReply = await handleKakaoSettleBulkV229173(env, {
    utterance, payload, user, kakaoUserKey, household, role: accessRole, state: activeFlowBeforeRouting, usage,
    householdLabel: !botGroupKey && activeHouseholds.length > 1 ? householdChoiceLabelV229118(household, activeHouseholds) || household.name || "" : "",
  });
  if (settleBulkReply) return settleBulkReply;
  const memberPolicyCommand = strongTransactionInput ? null : parseKakaoMemberPolicyCommand(utterance);
  if (memberPolicyCommand) return kakaoText(await kakaoMemberPolicyReply(env, { household, user, role: accessRole, command: memberPolicyCommand }));

  // V22.1: 짧고 모호한 표현은 임의 실행하지 않고 관련 선택지로 한 번만 명확화합니다.
  const ambiguityReply = kakaoAmbiguityGuide(utterance, origin);
  if (ambiguityReply) {
    rememberSkillEvent({ kind: "clarify", user_key: kakaoUserKey, utterance, detail: `reason=${ambiguityReply.reason || "unknown"}` }, env);
    return kakaoText(ambiguityReply.text, ambiguityReply.quickReplies || []);
  }

  // V22.9.152 검토: 이름을 묻는 흐름이 열려 있으면 명령째 보낸 답(‘내 이름 엄마’)도 그 흐름이 받는다(아래 handleHouseholdGuidedFlow) — 예전에는 이 길이
  // 먼저 흐름을 새로 저장해 다시 묻는 횟수가 늘 처음으로 돌아갔다(다른 분이 쓰는 이름을 세 번 보내도 계속 물었다).
  const memberAliasFlowOpen = activeFlowBeforeRouting?.flow === "member_alias";
  const directAlias = strongTransactionInput || memberAliasFlowOpen ? "" : parseDirectMemberAliasCommand(utterance);
  if (directAlias) {
    // V22.9.152: 바로 저장하는 길도 단계형 흐름과 같은 이름 검사(두 글자 이상·명령어·코드·금액이 아닌 말)를 거친다 — 예전에는 검사 없이 저장해
    // ‘내 이름 정산’·‘내 이름 취소’ 도 이름이 됐다(‘내 이름 5000원’ 은 이름 명령보다 기록 판정이 먼저라 앞 판부터 기록이다). 걸리거나 같은 가계부의 다른 분이 쓰는 이름·기본 이름 꼴이면 저장하지 않고 이름을 묻는 단계로 넘긴다.
    const askAliasAgain = async (text) => {
      await saveKakaoFlowState(env, user.id, payload, { flow: "member_alias", step: "name", data: { household_id: household.id } });
      return kakaoText(text, kakaoMemberAliasQuickRepliesV229152(nickname));
    };
    if (directAlias.length < 2 || isKakaoGuidedCommand(directAlias) || isUnsafeKakaoMemberAliasInputV229152(directAlias)) return askAliasAgain("가계부에서 표시할 내 이름을 입력해 주세요.\n예: 민지, 엄마, 아빠");
    let savedAliases;
    try {
      savedAliases = await saveMemberAlias(env, household.id, user.id, directAlias);
    } catch (err) {
      if (isKakaoMemberAliasRosterUnavailableV229152(err)) return kakaoText(KAKAO_MEMBER_ALIAS_ROSTER_UNAVAILABLE_TEXT_V229152, [["이번달요약", "이번달요약"]]);
      const again = kakaoMemberAliasRejectedTextV229152(err);
      if (!again) throw err;
      return askAliasAgain(again);
    }
    const cleanupNotice = await completeKakaoFlowState(env, user.id, payload);
    return kakaoText(`✅ 가계부: ${household.name}
${kakaoMemberAliasChangedHeadV229152(directAlias, "변경")}\n\n${kakaoMemberAliasSavedLineV229152(directAlias, savedAliases?.othersRenamedV229152 === true)}` + cleanupNotice, [["이번달요약", "이번달요약"], ["기록방법", "기록방법"]]);
  }

  // V22.9.152 검토: 열린 이름 흐름에 명령째 보낸 답(‘내 이름 엄마’)은 위처럼 흐름이 받는다 — 이 길이 흐름을 새로 열어 이름을 다시 묻지 않게.
  // 재검토: 이름 없는 바꾸기 요청(‘내 이름 바꿔줘’)도 열린 흐름이 받는다 — 이 길이 흐름을 새로 저장해 다시 묻는 횟수가 늘 처음으로 돌아갔다(세 번 보내도
  // 계속 처음 질문). 메뉴 명령(‘이름설정’)은 예전처럼 처음부터 다시 묻는다(열린 흐름은 그 말을 명령으로 끊는다).
  if (!strongTransactionInput && !(memberAliasFlowOpen && !isExplicitKakaoTopLevelCommandV2254(utterance)) && isKakaoMemberAliasCommand(utterance)) {
    await saveKakaoFlowState(env, user.id, payload, { flow: "member_alias", step: "name", data: { household_id: household.id } });
    return kakaoText("가계부에서 표시할 내 이름을 입력해 주세요.\n예: 민지, 엄마, 아빠", kakaoMemberAliasQuickRepliesV229152(nickname));
  }

  if (!strongTransactionInput && isKakaoBudgetSetupCommand(utterance)) {
    if (!["owner","admin"].includes(accessRole)) return kakaoText("예산은 가계부 소유자 또는 관리자만 설정할 수 있어요.", [["남은예산", "남은예산"]]);
    // V22.9.181 R2(A5-02·A7-04): 메뉴를 열기 전에 열린 수정 창을 닫는다 — 예전에는 다음 말(‘전체 월 예산’)을 그 창이 받아 기록의 내용이 바뀌었다. 닫지 못하면 메뉴를 열지 않는다.
    const editWindow = await closeKakaoEditWindowV229181(env, editWindowKeyV229181, payload);
    if (!editWindow.ok) return kakaoEditWindowStuckReplyV229181(env);
    await saveKakaoFlowState(env, user.id, payload, { flow: "budget_setup", step: "root", data: { household_id: household.id, month: currentMonthKst() } });
    return kakaoText(["어떤 예산을 설정할까요?", editWindow.line].filter(Boolean).join("\n"), kakaoBudgetRootQuickReplies());
  }

  // V22.9.181 R1: 이름을 묻는 중에 온 예산 명령(‘예산 설정 50만원’·‘예산 50만원’)은 이름이 아니다 — 흐름은 열어 둔 채 아래 예산 처리기로 보낸다(다음 말을 이름으로 받는다). 예전에는 붙여 쓴
  // ‘예산설정 65만원’ 만 비켜 갔고, 띄어 쓴 꼴은 표시 이름이 됐다.
  if (!strongTransactionInput && !budgetPassV229181) {
    const guided = await handleHouseholdGuidedFlow(env, { utterance, user, payload, household, nickname, origin });
    if (guided) return kakaoText(guided.text, guided.quickReplies || []);
  }

  const budgetShift = kakaoBudgetShiftV229188(utterance);
  const directBudget = budgetShift ? budgetShift.command : parseDirectBudgetSetCommand(utterance);
  if (directBudget) {
    // V22.9.113(Gemini ① 재확인 안내): ‘동아리 예산 회식 50000원’처럼 ‘예산’ 앞뒤에 말이 더 붙어 분류가 두 낱말 이상이면 지출을 적으려던 말일 수 있다.
    // 설계대로 저장하지 않되(지출로 짐작해 저장하면 ‘식비 예산 매달 30만원’이 30만원 지출이 된다 — 픽스처 대조) 되돌아갈 길을 한 줄 덧붙인다.
    // 분류가 한 낱말이면(‘식비 예산 30만원’) 답은 예전과 같다.
    const expenseRetryHint = /\s/.test(String(directBudget.category || "")) ? "\n지출을 기록하려던 거라면 ‘예산’ 말을 빼고 ‘점심 12000원’처럼 보내 주세요." : "";
    if (!["owner","admin"].includes(accessRole)) return kakaoText(`예산은 가계부 소유자 또는 관리자만 설정할 수 있어요.${expenseRetryHint}`);
    // V22.9.37 감사 NEW-8: "예산 50억"도 웹 예산 저장과 같은 20억 상한에서 거절한다.
    if (directBudget.amount > MAX_TRANSACTION_AMOUNT) return kakaoText(kakaoBudgetAmountTooLargeText(directBudget.amount));
    // V22.9.167 검토 R1-2: 명령이 적은 분류 이름(별칭을 쓰기 전)을 넘긴다 — 그 가계부에 같은 이름의 분류(사용자 분류 ‘카페’)가 있으면 그 분류가 먼저다.
    const category = await resolveBudgetCategoryName(env, household.id, kakaoBudgetCategoryWordsOfV229167(directBudget) || directBudget.category);
    if (!category) return kakaoText(`등록된 카테고리를 찾지 못했어요.${expenseRetryHint}\n‘예산설정’을 입력해 단계별로 선택해 주세요.`, [["예산설정", "예산설정"]]);
    // V22.9.188: ‘예산 10만원 올려줘’ 는 정하지 않고 지금 예산과 함께 되묻는다(예전에는 예산이 10만 원으로 덮였다).
    const shiftAsk = budgetShift ? await kakaoBudgetShiftReplyV229188(env, { householdId: household.id, shift: budgetShift, category, room: !!botGroupKey }) : null;
    if (shiftAsk) return kakaoText(shiftAsk.text, shiftAsk.quickReplies);
    await saveKakaoBudget(env, household.id, directBudget.month, category, directBudget.amount);
    // V22.9.180(Codex 처음 검토 P2-1): 예산 설정 단계가 열린 채 금액 있는 예산 명령으로 예산을 정했으면 그 단계를 닫는다(읽었던 흐름 상태가 그대로일 때만 — V22.9.159 와 같은 함수).
    // 예전에는 붙여 쓴 ‘예산설정 50만원’ 이 지출로 저장되며 그 저장 답이 단계를 닫았고, 이 판에서 예산이 되면서 단계가 남아 다음 말(‘식비’)을 옛 단계가 받았다. 단계가 없으면 DB 를 부르지 않는다.
    // Codex 재검토 P2: 닫기가 실패해도(설정 줄 쓰기 오류) 이미 저장한 예산의 답을 깨뜨리지 않는다 — 단계는 남고(다음 말을 그 단계가 받는다 — 잘못 쓰는 것 없음) 예산 답은 그대로다.
    if (activeFlowBeforeRouting?.flow === "budget_setup") await clearKakaoFlowStateIfUnchangedV229159(env, user.id, payload, activeFlowBeforeRouting).catch(() => false);
    const totalNote = category === "__total" ? await kakaoTotalBudgetNote(env, household.id, directBudget.month) : "";
    return kakaoText(`✅ ${directBudget.month} ${category === "__total" ? "전체 월" : category} 예산을 설정했어요.\n\n설정 금액: ${numberWithCommas(directBudget.amount)}원${totalNote}`, [["남은예산", "남은예산"], ["예산설정", "예산설정"], ...(botGroupKey ? [{ ...KAKAO_RECORD_MENTION_BUTTON }] : [])]); // V22.9.187: 단톡방의 예산을 정한 답도 [기록하기] 로 끝난다
  }

  // V22.8.16 지침서 3장 1·2단계: "수정 NN번"·"삭제 NN번"·"복구"·기록 조회.
  // isStrongKakaoTransactionInput이 수정 명령 패턴을 이미 제외하므로 게이트 불필요.
  // V22.9.113: 이 백스톱은 넓은 그대로 둔다(‘예산’+금액인데 파서가 못 받은 말은 저장하지 않고 안내). ‘예산 바로 뒤 숫자’로 좁히는 안(Gemini ①)은
  // ‘식비 예산 매달 30만원’ 같은 예산 말이 30만원 지출로 저장되는 회귀가 있어 넣지 않았다(픽스처 대조).
  // V22.9.167 K1: 예산 낱말은 조사·붙여 쓴 이름까지 본다(‘예산을 초과한 회식 50000’ 도 이제 기록이 아니라 안내 — 사용자 결정 4, 2026-12-11).
  if (!directBudget && moneyTokenSpans(utterance).length && hasKakaoBudgetWordV229167(utterance)) return kakaoText(kakaoBudgetGuideText(origin));
  // V22.9.185 N27: ‘오늘 기록 다 지워줘’ 는 목록만 보이지 않고 번호로 한 건씩 지운다고 말한다(아래 안내 주제와 같은 글 — 지우지 않는다).
  if (!strongTransactionInput && isKakaoWipeTalkV229185(utterance)) return kakaoHelpTopicReplyV229185(env, kakaoHelpTopicV229167(utterance, origin), accessRole);
  // V22.9.79 감사 A-18: 하루를 가리킨 ‘뭐 썼어’류 조회는 그날의 번호 있는 기록 목록으로 답한다(아래 최근 5건 답은 날짜 없는 ‘최근’용).
  const kakaoEditCommandReply = strongTransactionInput ? null : await handleKakaoEditCommandV4(env, { utterance: kakaoRecentDayListUtterance(utterance) || commandText || utterance, originalUtteranceV229163: utterance, household, user, kakaoUserKey, payload, origin, role: accessRole,
    // V22.9.179(답 줄이기 설계서 4-3): 목록 답의 가계부 줄(가계부 둘 이상일 때만)을 정할 값 — 이미 읽은 목록(새 읽기 없음).
    multipleHouseholdsV229179: activeHouseholds.length > 1 });
  if (kakaoEditCommandReply) return kakaoEditCommandReply;

  if (!strongTransactionInput && isLinkCommand(utterance)) return kakaoText(linkText(origin, household.invite_code));

  if (!strongTransactionInput && isInviteCommand(utterance)) {
    // V22.9.37 감사 H10: 초대코드는 웹 참여자 화면처럼 소유자·관리자만 본다.
    if (!canManageMyHousehold(accessRole)) return kakaoText(kakaoInviteNotAllowedText(household), [["도움말 보기", "도움말 보기"]]);
    return kakaoText(kakaoInviteManagementText(household, origin), [["단톡방연결", "단톡방연결"], ["도움말 보기", "도움말 보기"]]);
  }

  // V22.9.162 ②: ‘식비 얼마 썼어’·‘이번 달 식비’·‘식비 남은 예산’·‘지난달 식비 얼마 썼어’ — 앞 낱말이 그 가계부의 분류 이름과 정확히 같을 때만 그 분류 한 장으로 답한다.
  // 분류 이름이 아니면(‘커피 얼마 나갔어’) 아래 예전 길(이번 달 요약·예산 현황·못 알아들음) 그대로다.
  const categoryAskV229162 = strongTransactionInput ? null : parseKakaoCategoryAskV229162(utterance, { short: true });
  // V22.9.167 K8 L: 짧은 꼴(‘식비 얼마’)은 다른 조회 말(예산·정산·기간 요약·이번 달 요약·최근 내역)이 이미 답하는 글이면 그 답이 먼저다(분류 목록을 읽지 않는다 —
  // ‘월급 얼마’ = 수입 요약·‘더치페이 얼마’ = 정산 그대로).
  if (categoryAskV229162 && !(categoryAskV229162.short && kakaoReadCommandFirstV229167(utterance))) {
    const askCategory = await resolveKakaoAskCategoryV229162(env, household.id, categoryAskV229162.category, { short: !!categoryAskV229162.short });
    if (askCategory) return kakaoCategoryAskReplyV229162(env, household, { ...categoryAskV229162, category: askCategory });
  }

  // V22.9.72: 빈 결과(예산 없음·정산할 지출 없음·기록 없음)는 짧게 알리고 다음 행동 버튼(예산설정·기록하기)으로 잇는다.
  if (!strongTransactionInput && isBudgetCommand(utterance)) {
    const canManageBudget = ["owner","admin"].includes(accessRole);
    // V22.9.122 T-2(출시 전 점검 2026-11-14): ‘지난달 예산 현황’·‘12월 예산 현황’도 늘 이번 달로 답했다(1월 1일에 12월 예산이 있어도 ‘아직 예산이 없어요’).
    // 예산 설정 명령과 같은 달 읽기(parseBudgetMonthHint: 지난달·다음 달·N월은 가장 가까운 해)로 물은 달을 보여 준다. 달 말이 없거나 읽지 못하면 예전처럼 이번 달이고, 어느 달인지는 머리줄에 적힌다.
    const budgetMonth = parseBudgetMonthHint(utterance);
    const budgetStatus = await kakaoBudgetStatusParts(env, household.id, budgetMonth, origin, household.name, { canManage: canManageBudget });
    // 독립 검토 2: ‘예산설정’ 단추는 이번 달 예산을 정하므로 다른 달을 물은 답에는 달지 않는다.
    if (budgetStatus.noBudget) return kakaoNextStepReply(budgetStatus.text, payload, canManageBudget && budgetMonth === currentMonthKst() ? [["예산설정", "예산설정"]] : []);
    return kakaoText(budgetStatus.text);
  }

  if (!strongTransactionInput && isSettlementCommand(utterance)) {
    // V22.9.164 K7(AGY A3-1): 물은 달로 계산한다(‘지난달 정산’·‘11월 정산’·‘2026년 11월 정산’ — 읽는 일은 이번 달과 같다). 달을 정하지 못하는 때 말
    // (‘지난주 정산’·‘작년 정산’)이 든 정산 말은 이번 달로 답하지 않고 달마다 볼 수 있다고 알린다(DB 를 읽지 않는다 — 되묻기 표시).
    const settlementMonth = parseKakaoSettlementMonthV229164(utterance);
    if (settlementMonth?.unsupported) {
      // V22.9.178: 기간 정산이 켜져 있으면 기간을 보내는 꼴 한 줄을 더한다(운영 변수 KAKAO_RANGE_SETTLE_DISABLED=1 이면 예전 글).
      const guide = kakaoSettlementMonthGuideTextV229164({ range: kakaoRangeSettleOnV229178(env) });
      markKakaoNluOutcomeV229148(env, "flow_question", guide);
      return kakaoText(guide);
    }
    // V22.9.173: 정산 완료로 표시한 기록은 빼고 계산하고, 소유자·관리자에게는 그 달을 정산 완료로 표시하는 단추를 단다.
    return kakaoSettlementReplyV229173(env, household, { month: settlementMonth?.month || "", canManage: canManageMyHousehold(accessRole), payload });
  }

  // V22.9.185 N9: 대상을 적은 지출 물음(‘스타벅스 얼마 썼어’·‘민지 얼마 썼어’·‘12월 식비 얼마 썼어’)은 그 기간에서 물은 것만 세어 답한다 — 예전에는 대상을 버리고 전체 합계로 답했다.
  // 대상이 없으면 아래 예전 요약 그대로다. 읽지 못하는 기간(‘월급날부터’)은 아래 안내로 간다(예전에는 이번 달 전체).
  const askTargetV229185 = strongTransactionInput ? null : parseKakaoAskTargetV229185(utterance);
  if (askTargetV229185 && !askTargetV229185.unreadable) {
    const reply = await kakaoAskTargetReplyV229185(env, household, user, askTargetV229185);
    if (reply) return reply;
  }
  const summaryRange = askTargetV229185?.unreadable ? { unreadable: true, text: askTargetV229185.unreadable } : parseKakaoSummaryRange(utterance);
  // V22.9.81 U-25: 달력에 없는 날은 다른 날로 넘겨 요약하지 않는다(제목·분석 링크도 만들지 않는다). 날짜 기록 목록의 안내와 같은 말을 쓴다.
  if (summaryRange?.invalidDate) return kakaoText(`‘${summaryRange.text}’은 달력에 없는 날짜라서 요약하지 않았어요.\n이렇게 보내 주세요: 어제 요약 · 7월 10일 요약 · 9월 요약`);
  // V22.9.76 감사 A-13: 읽지 못한 기간을 이번 달로 바꿔 답하지 않는다.
  // V22.9.159(N1): 기간을 다시 묻는 답의 결과 머리는 ‘되물음’(clarify)이다(예전에는 글에 고르는 말이 없어 ok 로 셌다).
  if (summaryRange?.unreadable) {
    const text = `요약할 기간을 읽지 못했어요${summaryRange.text ? `: ‘${summaryRange.text}’` : ""}.\n이렇게 보내 주세요: 이번 달 요약 · 지난달 요약 · 9월 요약 · 어제 요약 · 이번 주 요약`;
    markKakaoNluOutcomeV229148(env, "flow_question", text);
    return kakaoText(text);
  }
  if (summaryRange) {
    const dateSummary = await kakaoDateSummaryParts(env, household, user, summaryRange, origin);
    if (dateSummary.empty) return kakaoNextStepReply(dateSummary.text, payload);
    // V22.9.176: 단톡방에서 [상세 분석 보기] 가 함께 나가는 요약 답(지출을 적은 사람이 둘 이상)에는 그 아래 ‘다른 방에서도 쓰기’ 를 단다. 1:1 답과 끈 때는 예전 그대로다.
    // Codex 처음 검토 P2-2: 주소 단추와 함께일 때만 다는 꼴로 싣는다 — 긴 요약의 글이 잘려 분석 주소가 빠진 답에는 달지 않는다(response-builders.js kakaoGroupPluginButtonsV229176).
    return kakaoText(dateSummary.text, dateSummary.invite && botGroupKey && kakaoInviteButtonOnV229176(env) ? [{ ...KAKAO_INVITE_ROOM_WITH_LINK_BUTTON_V229176 }] : null);
  }

  if (!strongTransactionInput && isSummaryCommand(utterance)) {
    // V22.9.80 V76 M-7: 연결한 환불 차감을 기록과 같은 단계에서 읽어 지출·수입·상위 분류에 반영한다(플래그가 꺼져 있으면 요청 없음).
    const summaryMonth = currentMonthKst();
    const [rawSummary, refund] = await Promise.all([
      getMonthSummary(env, household.id, summaryMonth),
      loadRefundDeductions(env, { householdId: household.id, start: `${summaryMonth}-01`, end: nextMonthStart(summaryMonth) }),
    ]);
    const summary = refundAdjustedStats(rawSummary, refund.entries || []);
    if (!Number(rawSummary?.totals?.income || 0) && !Number(rawSummary?.totals?.expense || 0)) {
      return kakaoNextStepReply([`📊 ${currentMonthKst()} 요약`, `가계부: ${household.name}`, "", "아직 이번 달 기록이 없어요.", "지금 내역을 기록해 보세요.", "예) @말해가계부 커피 4500원"].join("\n"), payload);
    }
    const reserveLine = await kakaoReserveAlert(env, household.id);
    return kakaoText(`${formatSummary(summary, currentMonthKst())}${refund.failed ? "\n환불 차감은 확인하지 못해 기록 그대로예요." : ""}
가계부: ${household.name}${reserveLine}`);
  }

  if (!strongTransactionInput && isRecentCommand(utterance)) {
    const rows = await getRecentKakaoOwnedTransactionsV2254(env, household.id, user.id, kakaoUserKey, 5);
    if (!rows.length) return kakaoNextStepReply(`📒 가계부: ${household.name}\n\n아직 내가 기록한 내역이 없어요.\n지금 내역을 기록해 보세요.\n예) @말해가계부 커피 4500원`, payload);
    return kakaoText(`📒 가계부: ${household.name}
${formatRecentTransactions(rows)}`);
  }

  if (!strongTransactionInput && isUndoCommand(commandText)) {
    // V22.9.179(답 줄이기 설계서 6절 F2): 단톡방에서는 ‘ → ’ 뒤 명령에도 봇 부르기를 직접 적는다(단톡방 변환은 ‘예: ’ 뒤 첫 명령에만 붙였다).
    const mentionV229179 = getKakaoBotGroupKey(payload) ? `${KAKAO_GROUP_MENTION_V229134} ` : "";
    return kakaoText(`삭제할 기록의 번호를 먼저 확인해 주세요.\n예: ${mentionV229179}오늘 기록 보기 → ${mentionV229179}삭제 01번\n\n방금 입력을 지우려면 ‘방금 삭제’라고 입력해 주세요.\n삭제한 기록은 ‘복구’로 되돌릴 수 있어요.`);
  }

  if (!preParsedList.length && preParsedList.blocked?.message === "amount_unit_required") {
    // V22.9.34 감사 N11: 가계부 선택 같은 흐름을 먼저 본 뒤, 저장 직전에 한 자리 금액을 다시 묻는다.
    const small = preParsedList.blocked.amount;
    // V22.9.188: ‘커피 60 리라’ 에 ‘60원이면 원을 붙여 달라’ 고 하지 않는다.
    if (kakaoFxOnV229188(env) && foreignCurrencyAmountIn(utterance, { words: true })) return kakaoFxAskReplyV229188(env, { room: !!botGroupKey });
    return kakaoText(kakaoPlainAmountHintV229185(utterance) || `금액이 ${small}원으로 읽혀 저장하지 않았어요. 정말 ${small}원이면 "${small}원"처럼 원을 붙여 다시 보내 주세요.`);
  }
  // V22.9.181 R5: 금액만 보낸 답(‘2천만 3천원’)인데 받을 단계가 없으면 여기서 되묻는다(고치는 말은 아래가 제 말로 답한다).
  if (!looksLikeKakaoEditCommandV4(commandText) && kakaoCutAmountV229181(utterance, preParsedList)) return kakaoRecordGuardReplyV229120(kakaoCutAmountGuardV229181(utterance), editSessionNotice, env);
  // D3: 날짜를 읽지 못한 수정·삭제 명령("지난주 금요일 01번 금액 5000")이 여기까지 오면 새 기록으로 저장하지 않는다.
  if (looksLikeKakaoEditCommandV4(commandText)) return kakaoText("수정·삭제 명령으로 보여서 새 기록으로 저장하지 않았어요.\n날짜는 이렇게 붙여 주세요.\n어제 수정 01번 금액 13000\n7월 10일 삭제 01번");
  // V22.9.167 K8 M: ‘계정 삭제’·‘전체 삭제’·‘데이터 삭제’·‘분류 추가’·‘분류 목록’·‘분류 바꾸고 싶어’ 는 고치는 말 판정(아래 — ‘기록을 고치거나 지우려는 말로 보여서…’)보다
  // 먼저 그 일의 안내로 답한다(reply-texts.js KAKAO_HELP_TOPIC_TEXTS_V229167). 안내만이다 — 지우거나 바꾸지 않고 그런 단추도 없다. 금액이 든 말은 이 꼴이 아니다.
  const helpTopicV229167 = kakaoHelpTopicV229167(utterance, origin);
  if (helpTopicV229167) return kakaoHelpTopicReplyV229185(env, helpTopicV229167, accessRole);
  if (looksLikeKakaoChangeRequest(commandText) || (!preParsedList.length && isKakaoCancelOneV229185(commandText))) return kakaoChangeRequestReply(utterance); // V22.9.185 N27: ‘커피 취소’
  // T-44: 조회 전용은 위 판정에서 막는다. 조회 판정이 넓어져도 새 기록 저장에는 닿지 않게 저장 바로 앞에서 한 번 더 본다.
  if (accessRole === "viewer") return kakaoText(roleBlockedMessage(accessRole, household.name));
  if (recordGuard) return kakaoRecordGuardReplyV229120(recordGuard, editSessionNotice, env);
  // V22.9.43: 단톡방 연결 가계부에는 역할이 실려 있지 않다. 저장 안내가 구성원 권한(기록만)을 알 수 있게 실제 역할을 붙인다.
  // V22.9.77 감사 D-6: 같은 이름의 가계부가 내 목록에 또 있으면 답장의 ‘가계부:’ 줄에 역할·만든 날을 붙인다(이미 읽은 목록이라 조회는 늘지 않는다).
  const savedHousehold = household.role ? household : { ...household, role: accessRole };
  const roomSave = roomContext?.householdId === savedHousehold.id ? await roomContext.ready : null;
  const joinedMembersV229187 = roomFirstV229187 === "joined" && Array.isArray(roomSave?.members) ? { members: kakaoMembersWithV229187(roomSave.members, user, savedHousehold.role, roomSave.inputSettings?.aliases, nickname) } : {};
  const saveContext = { ...(roomSave || {}), ...joinedMembersV229187, household: savedHousehold, householdLabel: kakaoHouseholdReplyName(savedHousehold, activeHouseholds), multipleHouseholdsV229179: activeHouseholds.length > 1, user, kakaoUserKey, nickname, origin, utterance, parsedList: preParsedList, handlerStartedAt, canDeferSave, firstNotice: editSessionNotice, groupKey: botGroupKey, stopFlowV229159, roomFirstV229187, soleMember: roomFirstV229187 === "created" };
  // V22.9.162 ⑤ K3 2-1: 이 요청이 자동 선택에 기대는 첫 기록이면 그 가계부 잠금(방 연결과 같은 잠금)을 잡고 조건을 모두 다시 본 뒤 선택을 (처음 읽은 값 그대로일
  // 때만) 쓰고, 같은 잠금을 쥔 채 거래를 INSERT 한다(저장 길에 assertFresh 를 넘긴다). 다시 본 조건이 어긋났거나 잠금을 잡지 못하면(방 연결 중) 어디에도 저장하지
  // 않고 V22.9.159 의 ‘아직 저장하지 않았어요 …’ 와 선택 목록으로 묻는다.
  if (autoSelectAtSaveV229162 && String(autoSelectAtSaveV229162.id) === String(savedHousehold.id) && preParsedList.length) {
    // Codex 처음 검토(P1): 저장에는 잠금 안에서 다시 읽은 그 가계부 줄(역할·이름)과 목록으로 만든 맥락을 넘긴다. 다시 읽은 역할이 조회 전용·승인 대기·막힘이면
    // 저장하지 않고 그 권한 안내로 답한다(예전에는 그사이 같은 가계부가 이미 골라진 갈래가 역할을 보지 않고 처음 읽은 소유자 맥락으로 저장했다).
    const auto = await kakaoAutoSelectThenSaveV229162(env, {
      user, payload, household: savedHousehold,
      save: (assertFresh, fresh = {}) => {
        const freshHousehold = fresh.household ? { ...fresh.household, role: String(fresh.household.role || "") } : savedHousehold;
        const freshList = Array.isArray(fresh.households) && fresh.households.length ? fresh.households : activeHouseholds;
        return saveKakaoParsedTransactionsReply(env, { ...saveContext, household: freshHousehold, householdLabel: kakaoHouseholdReplyName(freshHousehold, freshList), multipleHouseholdsV229179: freshList.length > 1, assertFresh });
      },
    });
    if (auto.ok) return auto.reply;
    if (auto.reason === "role" && auto.household) return kakaoText(roleBlockedMessage(auto.household.role, auto.household.name));
    const choice = await beginKakaoHouseholdChoice(env, { user, payload, households: auto.households?.length ? auto.households : activeHouseholds, action: "select", origin, forceChoice: true });
    const text = `${KAKAO_CHOICE_NOT_SAVED_V229159}\n\n${choice.text}`;
    markKakaoNluOutcomeV229148(env, "flow_question", text);
    return kakaoText(text, choice.quickReplies || []);
  }
  return await saveKakaoParsedTransactionsReply(env, saveContext);
}
// @build:exports-start
export {
  handleKakaoSkillStable, kakaoCategoryStepButtonReachesV229165, kakaoRecordSentenceRowV229188,
  normalizeKakaoButtonLabel,
};
// @build:exports-end
