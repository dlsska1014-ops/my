// @build:imports-start
import { markKakaoNluOutcomeV229148, rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { moneyTokenSpans } from "../client/shared-input-parsers.js";
import { safeError } from "../runtime/leases.js";
import { MAX_TRANSACTION_AMOUNT } from "../admin/transactions-households.js";
import {
  isDefaultMemberNameShapeV229152, saveMemberAlias,
} from "../data/households-members-rows.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import {
  createUserHousehold, fetchUserHouseholds, withHouseholdCreateLock,
} from "../data/users-household-create.js";
import { canManageMyHousehold } from "../my/access-control.js";
import { isHouseholdSwitchCommand } from "./intent-nlu.js";
import { KAKAO_RECORD_MENTION_BUTTON, dedupeQuickReplies, kakaoQr } from "./response-builders.js";
import { josa } from "./edit-state-machine.js";
import { kakaoForeignAmountWordV229164, stripKakaoBotMention } from "./request-guards.js";
import {
  clearKakaoFlowState, clearKakaoFlowStateIfUnchangedV229159, completeKakaoFlowState,
  getKakaoFlowState, isExplicitKakaoFlowCancelCommandV2254, isKakaoGuidedCommand,
  isMemberAliasCommandFragmentV229152, isUnsafeKakaoMemberAliasInputV229152,
  kakaoBudgetAmountQuickReplies, kakaoBudgetCategoryQuickReplies, kakaoBudgetRootQuickReplies,
  kakaoCreateKindQuickReplies, kakaoStartQuickReplies, parseMemberAliasAnswerV229152,
  sameKakaoFlowQuestionV229181, saveKakaoFlowState, saveKakaoFlowStateIfUnchangedV229159,
  shouldInterruptKakaoFlowV2254,
} from "./guided-flow-state.js";
import {
  KAKAO_JOIN_PICK_BUSY_V229162, copyKakaoBudgetsFromPreviousMonth,
  findExistingKakaoHouseholdByNameV2254, getHouseholdById, getKakaoSelectedHouseholdId,
  inferKakaoCreateKind, isKakaoBudgetYearMonthCommand, isKakaoCreateConfirmNo,
  isKakaoCreateConfirmYes, isKakaoCreateKindOptionsRequest, isKakaoPlainYesV229181,
  kakaoBudgetAmountTooLargeText, kakaoCreateKindPromptText, kakaoHouseholdChoiceQuickReplies,
  kakaoHouseholdLabelParts, kakaoHouseholdListLines, kakaoHouseholdReplyName,
  kakaoInviteManagementText, kakaoInviteNotAllowedText, kakaoManageableHouseholds,
  kakaoTotalBudgetNote, maybeKakaoCta, parseBareInviteCode, parseKakaoCreateKind,
  parseKakaoHouseholdChoice, plausibleHouseholdNameAtKindStep, resolveBudgetCategoryName,
  sanitizeHouseholdNameInput, saveKakaoBudget, setKakaoSelectedHousehold,
  setKakaoSelectedHouseholdLockedV229162, suggestedHouseholdName,
} from "./household-budget-commands.js";
import {
  bindKakaoGroupByInviteCode, getKakaoBotGroupKey, getLinkedKakaoGroupHousehold,
  kakaoRoomBindConfirmLine, kakaoRoomBindDoneText, readKakaoGroupFirstSnapshot,
} from "./group-links-first-record.js";
import {
  getKakaoIdentityAliases, getKakaoNickname, getKakaoUserKey,
} from "./identity-chat-first.js";
import {
  KAKAO_ROLE_CHECK_FAILED_TEXT, ensureUser, joinHouseholdByCode, readHouseholdRoleOrFailure,
  roleBlockedMessage,
} from "../domain/users-households.js";
import { isInviteCommand, parseJoinCode } from "./simple-commands.js";
import {
  kakaoBudgetConfirmWordV229181, kakaoBudgetQuestionMarkV229181,
} from "./budget-buttons-v229181.js";
import { normalizeText, parseSingleAmountFieldV229122 } from "../nlu/amount-parser.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.67: 같은 단계에서 알아듣지 못한 답이 두 번 이어지면 흐름을 끝내 같은 질문의 무한 반복을 막는다.
async function kakaoFlowRetryOrExit(env, user, payload, state, reply, exitReply) {
  const attempts = Number(state?.attempts || 0);
  if (attempts >= 1) {
    await clearKakaoFlowState(env, user.id, payload);
    return exitReply;
  }
  const next = { flow: state.flow, step: state.step, data: state.data || {}, attempts: attempts + 1 };
  // V22.9.181(Codex 재검토 P1-02): 예산 단계의 다시 묻기는 읽은 단계가 그대로일 때만 적는다 — 그사이 정한 예산(확인 단추)이 닫은 단계를 되살리면 이미 쓴 단추가 다시 예산을 바꾼다. 같은 질문이
  // 열려 있으면(같은 말을 두 번 보냄) 그대로 다시 보인다.
  if (state.flow === "budget_setup" && !(await saveKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state, next))) {
    return sameKakaoFlowQuestionV229181(await getKakaoFlowState(env, user.id, payload), state) ? reply : kakaoBudgetStepGoneV229181(env);
  }
  if (state.flow !== "budget_setup") await saveKakaoFlowState(env, user.id, payload, next);
  return reply;
}

// V22.9.185 N3·N4: 가계부를 만들거나 초대코드를 기다리는 중에 온 기록은 저장하지 않는다 — 어느 가계부에 적을지 아직 정해지지 않았다(가계부 고르기의 V22.9.159 K3 ②와 같은 까닭).
// 예전에는 ‘김밥 3500원’ 을 가계부 이름으로 물었고, 초대코드 단계는 까닭 없이 코드만 다시 물어 기록이 버려진 줄 몰랐다. 저장하지 않았다고 먼저 알리고 같은 물음을 다시 보인다. 두 번째에는
// 물음을 닫고, 같은 말을 한 번 더 보내면 저장된다고 알린다. 이름을 묻는 자리에서는 금액 단위(원·만·천·억)가 있고 모으기·저축처럼 이름에 쓰는 말이 없을 때만 기록으로 본다(‘2026 제주여행’·‘100만원 모으기’ 는 이름).
const KAKAO_NAME_GOAL_V229185 = /모으|모을|모아|모음|저축|저금|적금|통장|챌린지|도전|프로젝트|목표|만들기|갚기|펀드/;
const KAKAO_MONEY_UNIT_V229185 = /\d[\d,.]*\s*(?:억|만|천|백)?\s*원(?![가-힣])|\d[\d,.]*\s*(?:억|만|천)(?=\s|$)|(?:^|\s)[일이삼사오육칠팔구십백천만억]+\s*원(?=\s|$)/;
function isKakaoRecordAtFlowV229185(state = {}, utterance = "", recordLike = false) {
  if (!recordLike) return false;
  if (state.flow === "join_household") return !parseBareInviteCode(utterance) && !parseJoinCode(utterance);
  const t = normalizeText(utterance).trim();
  return state.flow === "create_household" && KAKAO_MONEY_UNIT_V229185.test(t) && !KAKAO_NAME_GOAL_V229185.test(t) && !/^(?:가계부\s*이름|이름|제목)\s/.test(t);
}
async function kakaoRecordAtFlowReplyV229185(env, user, payload, state, { nickname = "" } = {}) {
  const joining = state.flow === "join_household";
  const kind = String(state.data?.kind || "직접 입력"), name = String(state.data?.name || "").trim();
  const head = `아직 저장하지 않았어요. 지금은 ${joining ? "초대코드를 기다리는" : "새 가계부를 만드는"} 중이에요.\n기록하려면 ‘취소’를 보낸 뒤 같은 내용을 다시 보내 주세요.`;
  const nameHint = "가계부 이름이라면 ‘이름 우리집 생활비’처럼 앞에 ‘이름’을 붙여 주세요.";
  const suggestion = suggestedHouseholdName(kind, nickname);
  const ask = joining ? { text: "참여하려면 초대코드를 보내 주세요.\n예: ABC123", quickReplies: [["취소", "취소"]] }
    : state.step === "kind" ? { text: kakaoCreateKindPromptText(), quickReplies: kakaoCreateKindQuickReplies() }
    : state.step === "confirm_name" ? { text: `${nameHint}\n\n가계부 이름: ${name}\n이 이름으로 만들까요?`, quickReplies: [["이 이름으로 만들기", "이 이름으로 만들기"], ["이름 다시 입력", "이름 다시 입력"], ["취소", "취소"]] }
    : { text: `${nameHint}\n\n가계부 이름을 정해 주세요.\n예: ${suggestion}`, quickReplies: [["종류 다시 선택", "종류 다시 선택"], ["취소", "취소"]] };
  const text = `${head}\n\n${ask.text}`;
  const exitText = `${joining ? "참여를" : "가계부 만들기를"} 멈췄어요. 방금 보낸 내용은 아직 저장하지 않았어요.\n같은 내용을 한 번 더 보내면 기록으로 저장돼요.`;
  markKakaoNluOutcomeV229148(env, "flow_question", Number(state.attempts || 0) >= 1 ? exitText : text);
  return kakaoFlowRetryOrExit(env, user, payload, state, { text, quickReplies: ask.quickReplies }, { text: exitText, quickReplies: joining ? [["초대코드참여", "초대코드참여"]] : [["가계부만들기", "가계부만들기"]] });
}

// V22.9.152: 이름 명령의 답. 저장한 뒤의 말은 실제와 같게 쓴다 — 기록에는 사람 id 만 있어 내가 전에 남긴 기록도 새 이름으로 보이고, 번호 규칙이
// 바뀌어 다른 사람 이름은 그대로다(예전 답 ‘앞으로 내가 기록한 수입·지출은 … 집계됩니다’ 는 지난 기록이 그대로인 것처럼 읽혔다).
// 첫 줄의 조사는 이름의 받침으로 고른다(‘서연’으로·‘민지’로 — V146:S-2, 예전에는 늘 ‘로’).
function kakaoMemberAliasChangedHeadV229152(alias = "", verb = "변경") {
  return `이 가계부에서 내 이름을 ‘${alias}’${josa(alias, "으로로")} ${verb}했어요.`;
}

// V22.9.152 검토: ‘다른 분 이름은 그대로’ 는 저장할 때 명단으로 견줘 본 결과(saveMemberAlias 의 othersRenamedV229152)가 그럴 때만 말한다 — 예전 판에서
// 둘이 같은 별명(‘민지’)을 저장해 ‘민지 1·2’ 로 보이던 방에서 한 사람이 이름을 바꾸면 다른 사람은 ‘민지’ 가 된다.
function kakaoMemberAliasSavedLineV229152(alias = "", othersRenamed = false) {
  const mine = `내가 전에 남긴 기록도 ‘${alias}’ 이름으로 보여요.`;
  // 재검토: 번호가 바뀐 분이 꼭 ‘나와 같은 이름’ 이던 분은 아니다(예전 별명 ‘민지 1’·‘민지’·‘민지’ 에서 첫 분이 바꾸면 뒤 두 분의 번호가 바뀐다).
  return othersRenamed ? `${mine}
다른 참여자의 이름 뒤 번호도 바뀌었어요.` : `${mine} 다른 분 이름은 그대로예요.`;
}

// V22.9.152 검토: 참여자가 1,000명 이상이라 같은 이름이 있는지 다 확인하지 못했을 때(saveMemberAlias 의 member_alias_roster_unavailable) — 다시 물어도
// 같으니 묻지 않고 흐름을 닫는다.
const KAKAO_MEMBER_ALIAS_ROSTER_UNAVAILABLE_TEXT_V229152 = "참여자가 1,000명 이상인 가계부라 같은 이름이 있는지 다 확인하지 못해 이름을 바꾸지 않았어요. 웹 가계부의 참여자 관리에서도 같아요.";
function isKakaoMemberAliasRosterUnavailableV229152(err) {
  return String(err?.code || "") === "member_alias_roster_unavailable";
}

// 저장하지 않은 이유(saveMemberAlias 의 err.code) → 그 이유 한 줄. 그 밖의 오류면 빈 글(부르는 곳이 오류를 그대로 던진다).
function kakaoMemberAliasRejectedReasonV229152(err) {
  const code = String(err?.code || "");
  const name = String(err?.memberAlias || "").trim().slice(0, 20);
  if (code === "member_alias_taken") return `‘${name}’ 이름은 이 가계부의 다른 분이 쓰고 있어서 바꾸지 않았어요.`;
  if (code === "member_alias_default_name") return `‘${name}’ 이름은 기본 이름(카카오사용자·구성원 등)이나 ‘(나간 구성원)’ 이 붙은 이름과 헷갈려서 쓸 수 없어요.`;
  // V22.9.152 재검토: 초대코드는 되풀이하지 않는다(방 답에 코드를 한 번 더 싣지 않게).
  if (code === "member_alias_invite_code") return "보내 주신 이름은 이 가계부의 초대코드와 같아서 쓸 수 없어요.";
  return "";
}

// 다시 묻는 말(이유 + 다른 이름을 입력해 달라는 말). 이유가 없으면 빈 글. 이유 줄은 사용자가 보낸 이름으로 시작하므로 되묻는 말은 따로 한 줄에 둔다
// (이름이 ‘예: …’ 꼴이어도 관제가 그 줄을 예시 줄로 빼며 되묻기 판정을 놓치지 않게 — validate-v229148-first-record 6-b″).
function kakaoMemberAliasRejectedTextV229152(err) {
  const reason = kakaoMemberAliasRejectedReasonV229152(err);
  return reason ? `${reason}\n다른 이름을 입력해 주세요.\n예: 민지, 엄마, 아빠` : "";
}

// 이름을 묻는 답의 바로 답 단추. 카카오 이름이 기본 이름 꼴(단톡방의 ‘카카오사용자’)이면 그 단추를 두지 않는다(누르면 저장되지 않는 이름이다).
function kakaoMemberAliasQuickRepliesV229152(nickname = "") {
  const name = String(nickname || "").trim();
  return name && !isDefaultMemberNameShapeV229152(name) ? [[name.slice(0, 14), name], ["취소", "취소"]] : [["취소", "취소"]];
}

const KAKAO_BUDGET_FLOW_EXIT = Object.freeze({ text: "예산 설정을 멈췄어요. 다시 하려면 ‘예산설정’을 눌러 주세요.", quickReplies: [["예산설정", "예산설정"], ["남은예산", "남은예산"]] });

// V22.9.63: 단톡방에서 새 가계부를 만든 직후 이 방의 연결을 새 가계부로 바꿀지 묻는다. 현재 연결 가계부의 소유자·관리자가 아니면
// 바꿀 수 없으니 묻지 않는다. 질문 상태는 가계부 선택 흐름의 confirm_bind 와 같은 모양이라 답은 그 처리기가 받고, 실제 연결 변경은
// 예전과 같이 bindKakaoGroupByInviteCode(권한 재확인·방 잠금) 한 곳에서만 일어난다.
async function offerKakaoRoomRebindAfterCreate(env, { user, payload, groupKey = "", household = {}, linked = null }) {
  if (!groupKey || !household?.id) return null;
  if (linked?.id) {
    if (String(linked.id) === String(household.id)) return null;
    // V22.9.81 U-4: 지금 연결 가계부의 역할을 읽지 못하면 ‘그 가계부의 소유자·관리자가 바꿔야 해요’(권한 없음 안내)로 넘어가지 않는다.
    // 확인하지 못해 묻지 않았다고 알리고, 질문 상태는 만들지 않는다(연결은 그대로).
    const current = await readHouseholdRoleOrFailure(env, user.id, linked.id, { path: "/skill" });
    if (current.failed) {
      return {
        lines: [
          `이 단톡방의 기록은 아직 ‘${linked.name}’ 가계부에 저장돼요.`,
          `연결을 바꿀 권한을 확인하지 못해 바꿀지 묻지 않았어요. ‘${household.name}’ 가계부로 바꾸려면 잠시 뒤 ‘가계부전환’을 입력해 주세요.`,
        ],
        quickReplies: [["가계부전환", "가계부전환"]],
      };
    }
    if (!["owner", "admin"].includes(current.role)) return null;
  }
  await saveKakaoFlowState(env, user.id, payload, {
    flow: "household_choice",
    step: "confirm_bind",
    attempts: 0,
    data: {
      action: "bind",
      origin: "create",
      group_key: groupKey,
      target_household_id: household.id,
      target_household_name: String(household.name || ""),
      current_household_id: linked?.id || "",
      current_household_name: String(linked?.name || ""),
    },
  });
  return {
    lines: [
      linked?.id ? `이 단톡방의 기록은 아직 ‘${linked.name}’ 가계부에 저장돼요.` : "이 단톡방은 아직 어떤 가계부에도 연결되지 않았어요.",
      `이 단톡방을 ‘${household.name}’ 가계부로 ${linked?.id ? "바꿀까요" : "연결할까요"}?`,
      kakaoRoomBindConfirmLine(household.name),
      `${linked?.id ? "바꾸려면" : "연결하려면"} ‘연결하기’, ${linked?.id ? `계속 ‘${linked.name}’에 기록하려면` : "나중에 연결하려면"} ‘아니요’를 입력해 주세요.`,
    ],
    quickReplies: [["연결하기", "연결하기"], ["아니요", "아니요"]],
  };
}

// V22.9.122 AZ-2(출시 전 점검 2026-11-14): 단톡방에서 ‘가계부 참여 CODE’로 참여해도 이 방은 그 가계부에 연결되지 않는다(이 방 다음 기록은 ‘이 방의 공동 가계부’로 간다).
// 그런데 답은 ‘이제 … 바로 기록할 수 있어요’라고 해서 이 방 기록이 그 가계부로 가는 것처럼 읽혔다. 이 방이 그 가계부에 연결돼 있지 않으면(연결을 읽지 못했어도) 참여는 개인 대화·웹에
// 적용되고 이 방 연결은 소유자·관리자의 ‘단톡방 연결 CODE’라고 적는다(누가 참여하고 무엇이 연결되는지는 그대로, 문구만). 승인 대기·구성원 답에만 붙인다.
function kakaoRoomJoinScopeNoteV229122(joined = {}, code = "", linkedHousehold = null) {
  if (linkedHousehold?.id && String(linkedHousehold.id) === String(joined?.id || "")) return "";
  const name = String(joined?.name || "가계부");
  // 독립 검토 2: 참여해도 개인 대화의 선택 가계부는 바뀌지 않으므로 ‘고를 수 있어요’ 라고 하고, 이 방이 이미 다른 가계부에 연결돼 있으면 연결을 바꾸는 조건(두 가계부 모두의 소유자·관리자)을 알린다.
  const upper = String(code || "").toUpperCase();
  return [
    `${joined?.join_role === "pending" ? "승인되면 개인 대화와 웹 가계부에서 이 가계부를 고를 수 있어요." : "이제 개인 대화와 웹 가계부에서 이 가계부를 고를 수 있어요."} 이 방에서 보내는 기록은 이 방이 ‘${name}’에 연결돼 있을 때만 그 가계부에 저장돼요.`,
    linkedHousehold?.id
      ? `이 방은 지금 다른 가계부에 연결돼 있어요. 연결을 바꾸려면 두 가계부 모두에서 소유자·관리자인 사람이 이 방에서 ‘단톡방 연결 ${upper}’처럼 보내야 해요.`
      : `이 방을 연결하려면 소유자·관리자가 이 방에서 ‘단톡방 연결 ${upper}’처럼 보내 주세요.`,
  ].join("\n");
}

// V22.9.159(K3 ②): 가계부를 고르기 전에 온 기록 말에 붙이는 첫 줄(skill-handler 의 첫 선택 물음과 고르는 단계가 같이 쓴다).
const KAKAO_CHOICE_NOT_SAVED_V229159 = "아직 저장하지 않았어요. 아래에서 가계부를 고른 뒤 다시 보내 주세요.";
// V22.9.162(Codex 처음 검토 P2): 고른 가계부의 잠금을 잡지 못했을 때(그 가계부를 단톡방에 연결하거나 설정을 바꾸는 중 — 몇 초 안에 풀린다).
const KAKAO_HOUSEHOLD_PICK_BUSY_V229162 = "그 가계부의 설정을 바꾸는 중이라 지금은 고르지 못했어요. 잠시 후 아래에서 다시 선택해 주세요.";
const KAKAO_HOUSEHOLD_PICK_BUSY_SHORT_V229162 = "그 가계부의 설정을 바꾸는 중이라 지금 가계부로 고르지 못했어요. 잠시 후 ‘가계부전환’ 으로 골라 주세요.";

// recordLike(V22.9.159): 이 말이 기록으로 읽히는지(skill-handler 의 firstRecordInput). 고르는 단계에서만 쓴다.
async function handlePreHouseholdGuidedFlow(env, { utterance, user, payload, nickname, origin, roomLinkPromise = null, recordLike = false }) {
  let state = await getKakaoFlowState(env, user.id, payload);
  if (!state || !["create_household", "join_household", "household_choice"].includes(state.flow)) return null;
  if (isExplicitKakaoFlowCancelCommandV2254(utterance)) {
    await clearKakaoFlowState(env, user.id, payload);
    return { text: "진행 중인 설정을 취소했어요.", quickReplies: kakaoStartQuickReplies(false) };
  }
  if (isKakaoRecordAtFlowV229185(state, utterance, recordLike)) return kakaoRecordAtFlowReplyV229185(env, user, payload, state, { nickname });
  if (state.flow === "household_choice") {
    if (state.step === "confirm_bind") {
      const t = normalizeText(utterance);
      // V22.9.63: 새 가계부를 만든 직후의 질문(origin=create)은 ‘아니요’가 취소가 아니라 "현재 가계부 유지"다. 답하기 전에 보낸
      // 다른 말(기록 포함)은 저장하지 않고 같은 질문을 다시 보여 준다 — 어느 가계부에 쌓일지 정해지기 전에는 쓰지 않는다.
      const fromCreate = String(state.data?.origin || "") === "create";
      const targetName = String(state.data?.target_household_name || "").trim();
      const currentName = String(state.data?.current_household_name || "").trim();
      if (isKakaoCreateConfirmNo(t)) {
        await clearKakaoFlowState(env, user.id, payload);
        if (fromCreate) {
          return {
            text: [
              `알겠어요. ‘${targetName || "새"}’ 가계부는 만들어졌고, 이 단톡방의 기록은 ${currentName ? `계속 ‘${currentName}’ 가계부에 저장돼요.` : "연결 전이라 저장되지 않아요."}`,
              `나중에 이 단톡방을 ‘${targetName || "새"}’ 가계부로 ${currentName ? "바꾸려면" : "연결하려면"} ‘가계부전환’을 입력해 주세요.`,
            ].join("\n"),
            quickReplies: [["가계부전환", "가계부전환"], ["기록방법", "기록방법"]],
          };
        }
        return { text: "단톡방 연결 변경을 취소했어요.", quickReplies: [["시작", "시작"]] };
      }
      if (!isKakaoPlainYesV229181(t) && !/^(연결하기|연결)$/i.test(t)) { // V22.9.181 R3: 가계부 만들기 확정 말은 연결의 승낙이 아니다
        // V22.9.68 감사: 새 가계부를 만든 직후의 질문은 답하기 전 보낸 말(기록 포함)을 저장하지 않고 질문을 되풀이한다. V22.9.67 의
        // 반복 방지(두 번 못 알아들으면 흐름 종료)는 그대로 따르되, 종료 안내에 기록이 어디로 가는지와 다시 바꾸는 길을 적는다.
        if (fromCreate) {
          return kakaoFlowRetryOrExit(env, user, payload, state, {
            text: [
              `아직 이 단톡방을 ‘${targetName || "새"}’ 가계부로 ${currentName ? "바꿀지" : "연결할지"} 답하지 않았어요. 방금 보낸 내용은 저장하지 않았어요.`,
              `${currentName ? "바꾸려면" : "연결하려면"} ‘연결하기’, ${currentName ? `계속 ‘${currentName}’에 기록하려면` : "나중에 연결하려면"} ‘아니요’를 눌러 주세요.`,
            ].join("\n"),
            quickReplies: [["연결하기", "연결하기"], ["아니요", "아니요"]],
          }, {
            text: [
              // V22.9.185: 질문을 닫게 한 말(기록일 수 있다)은 저장하지 않았다고 알린다 — 예전에는 ‘계속 … 저장돼요’ 만 나가 방금 보낸 것도 저장된 줄 알기 쉬웠다.
              "연결 질문을 닫았어요. 방금 보낸 내용은 저장하지 않았어요.",
              `이 단톡방의 기록은 ${currentName ? `계속 ‘${currentName}’ 가계부에 저장돼요. 기록하려면 같은 내용을 다시 보내 주세요.` : "연결 전이라 저장되지 않아요."}`,
              `‘${targetName || "새"}’ 가계부로 ${currentName ? "바꾸려면" : "연결하려면"} ‘가계부전환’을 눌러 주세요.`,
            ].join("\n"),
            quickReplies: [["가계부전환", "가계부전환"], ["기록방법", "기록방법"]],
          });
        }
        return kakaoFlowRetryOrExit(env, user, payload, state, { text: "연결하려면 ‘연결하기’를 눌러 주세요.", quickReplies: [["연결하기", "연결하기"], ["취소", "취소"]] }, { text: "단톡방 연결을 멈췄어요. 다시 하려면 ‘단톡방연결’을 눌러 주세요.", quickReplies: [["단톡방연결", "단톡방연결"]] });
      }
      const targetId = String(state.data?.target_household_id || "");
      const all = kakaoManageableHouseholds(await fetchUserHouseholds(env, user.id));
      const target = all.find((h) => String(h.id) === targetId);
      if (!target) {
        await clearKakaoFlowState(env, user.id, payload);
        return { text: "연결할 가계부가 삭제되었거나 관리 권한이 없어졌어요. ‘단톡방연결’을 다시 진행해 주세요.", quickReplies: [["단톡방연결", "단톡방연결"]] };
      }
      const groupKey = String(state.data?.group_key || getKakaoBotGroupKey(payload) || "");
      const result = await bindKakaoGroupByInviteCode(env, user, groupKey, target.invite_code || "", { allowReplace: true });
      if (result.ok) {
        const cleanupNotice = await completeKakaoFlowState(env, user.id, payload);
        return { text: (await kakaoRoomBindDoneText(env, target)) + cleanupNotice, quickReplies: [["기록방법", "기록방법"], ["이번달요약", "이번달요약"]] };
      }
      // V22.9.81 U-4: 역할 조회가 실패했으면 ‘소유자·관리자 계정에서 진행해 주세요’(권한 없음)가 아니다. 연결은 그대로이고 질문 상태도 그대로 두어 ‘연결하기’를 다시 보내면 이어진다.
      if (result.error === "household_role_check_failed") return { text: KAKAO_ROLE_CHECK_FAILED_TEXT, quickReplies: [["연결하기", "연결하기"], ["취소", "취소"]] };
      await clearKakaoFlowState(env, user.id, payload);
      return { text: "단톡방 연결 권한을 확인하지 못했어요. 가계부 소유자 또는 관리자로 등록된 카카오 계정에서 진행해 주세요.", quickReplies: [["단톡방연결", "단톡방연결"]] };
    }
    const all = await fetchUserHouseholds(env, user.id);
    const ids = safeArray(state.data?.household_ids).map(String);
    // V22.9.185: 번호는 목록을 보여 줄 때의 차례(household_ids)로 푼다. 예전에는 지금 목록에서 다시 세어, 그 사이 웹에서 나갔거나 없어진 가계부가 앞에 있으면
    // [2. 캠핑모임] 단추가 셋째 가계부를 골랐다(이후 기록이 다른 가계부에 쌓인다). 없어진 자리의 번호는 아무것도 고르지 않고 새 목록으로 다시 묻는다.
    const activeById = new Map(all.filter((h) => !["pending", "blocked"].includes(String(h.role || "member"))).map((h) => [String(h.id), h]));
    const slots = ids.map((id) => activeById.get(id) || null);
    const candidates = slots.filter(Boolean);
    // 목록을 다시 보일 때는 번호가 새로 매겨진다 — 자리가 빠졌으면 그 차례를 함께 적는다(그대로면 쓰지 않는다).
    const listedV229185 = (patch = null) => ({ ...state, data: { ...safeObject(state.data), household_ids: candidates.map((h) => h.id), ...safeObject(patch) } });
    const relistV229185 = async (patch = null) => {
      if (!patch && candidates.length === ids.length) return;
      await saveKakaoFlowState(env, user.id, payload, listedV229185(patch));
    };
    if (!candidates.length) {
      await clearKakaoFlowState(env, user.id, payload);
      return { text: "선택하려던 가계부가 삭제되었거나 권한이 변경됐어요. ‘시작’을 입력해 현재 목록을 다시 확인해 주세요.", quickReplies: [["시작", "시작"]] };
    }
    const chosen = parseKakaoHouseholdChoice(utterance, slots);
    // V22.9.76 감사 D-6: 같은 이름의 가계부가 여럿이면 묻지 않고 첫 번째를 고르던 것을, 역할·만든 날을 붙인 목록에서 번호로 고르게 한다.
    if (chosen?.ambiguous) {
      await relistV229185();
      return {
        text: [`‘${chosen.name}’ 이름의 가계부가 ${chosen.count}개예요. 어느 가계부인지 번호로 골라 주세요.`, "", ...kakaoHouseholdListLines(candidates)].join("\n"),
        quickReplies: [...kakaoHouseholdChoiceQuickReplies(candidates), kakaoQr("취소", "취소")].filter(Boolean),
      };
    }
    if (!chosen && isInviteCommand(utterance)) {
      await relistV229185({ action: "invite" });
      return {
        text: ["초대코드를 확인할 가계부를 먼저 선택해 주세요.", "", ...kakaoHouseholdListLines(candidates), "", "번호 또는 가계부 이름을 입력해 주세요."].join("\n"),
        quickReplies: [...kakaoHouseholdChoiceQuickReplies(candidates), kakaoQr("취소", "취소")].filter(Boolean),
      };
    }
    if (!chosen && isHouseholdSwitchCommand(utterance)) {
      // V22.9.63 감사(단톡방 1): 단톡방에서 시작한 연결 선택이 "가계부 바꾸기" 같은 말에 1:1 선택으로 바뀌어, 방에서 고른 가계부가
      // 개인 대화의 선택 가계부가 되고 "이후 기록은 이 가계부 기준"이라는 틀린 안내가 나갔다. 방에서는 연결(bind)만 있다(V22.9.37 H2).
      const roomChoice = !!(state.data?.group_key || getKakaoBotGroupKey(payload));
      await relistV229185({ action: roomChoice ? "bind" : "select" });
      return {
        text: [roomChoice ? "이 단톡방에 연결할 가계부를 선택해 주세요." : "사용할 가계부를 선택해 주세요.", "", ...kakaoHouseholdListLines(candidates), "", "번호 또는 가계부 이름을 입력해 주세요."].join("\n"),
        quickReplies: [...kakaoHouseholdChoiceQuickReplies(candidates), kakaoQr("취소", "취소")].filter(Boolean),
      };
    }
    if (!chosen) {
      // V22.9.159(제보 점검 2026-12-05 — K3 ②): 고르는 중 온 기록 말은 어느 가계부에도 쓰지 않는다. 저장하지 않았다고 알리고 같은 목록을 다시 보인다
      // (예전에는 ‘가계부를 찾지 못했어요’ 만 나가 기록이 버려진 줄 몰랐다). 고르기 실패로 세지 않는다 — 두 번째 기록에 선택이 멈추지 않는다.
      if (recordLike) {
        await relistV229185();
        const text = [KAKAO_CHOICE_NOT_SAVED_V229159, "", ...kakaoHouseholdListLines(candidates)].join("\n");
        markKakaoNluOutcomeV229148(env, "flow_question", text);
        return { text, quickReplies: [...kakaoHouseholdChoiceQuickReplies(candidates), kakaoQr("취소", "취소")].filter(Boolean) };
      }
      // V22.9.159(N1): 다시 묻는 답의 결과 머리는 ‘되물음’(clarify)이다(예전에는 글에 고르는 말이 없어 ok 로 셌다).
      // V22.9.185: 이름이 적힌 목록도 함께 보인다 — 단톡방 단추에는 번호만 있고, 가계부가 하나 빠졌으면 번호가 새로 매겨져 앞에서 본 목록의 번호를 누르면 다른 가계부가 골라진다.
      const retry = {
        text: ["가계부를 찾지 못했어요. 아래에서 눌러 골라 주세요.", "", ...kakaoHouseholdListLines(candidates)].join("\n"),
        quickReplies: [...kakaoHouseholdChoiceQuickReplies(candidates), kakaoQr("취소", "취소")].filter(Boolean),
      };
      markKakaoNluOutcomeV229148(env, "flow_question", retry.text);
      return kakaoFlowRetryOrExit(env, user, payload, listedV229185(), retry, { text: "가계부 선택을 멈췄어요. 다시 하려면 ‘가계부전환’을 눌러 주세요.", quickReplies: [["가계부전환", "가계부전환"]] });
    }
    const storedAction = String(state.data?.action || "select");
    // 단톡방 안에서는 어떤 경로로 왔든 1:1 선택을 바꾸지 않는다. 방의 가계부는 연결로만 정해진다.
    const action = storedAction === "select" && (state.data?.group_key || getKakaoBotGroupKey(payload)) ? "bind" : storedAction;
    if (action === "select") {
      // V22.9.162(Codex 처음 검토 P2): 그 가계부 잠금 안에서 고른다(setKakaoSelectedHouseholdLockedV229162 — 방 연결 정리와 겹치지 않게). 잠금을 잡지 못하면 흐름을
      // 열어 둔 채 같은 목록으로 다시 고르게 한다(되물음 — 고르기 실패로 세지 않는다).
      if (!(await setKakaoSelectedHouseholdLockedV229162(env, user.id, chosen.id))) {
        await relistV229185();
        const text = [KAKAO_HOUSEHOLD_PICK_BUSY_V229162, "", ...kakaoHouseholdListLines(candidates)].join("\n");
        markKakaoNluOutcomeV229148(env, "flow_question", text);
        return { text, quickReplies: [...kakaoHouseholdChoiceQuickReplies(candidates), kakaoQr("취소", "취소")].filter(Boolean) };
      }
      const cleanupNotice = await completeKakaoFlowState(env, user.id, payload);
      // V22.9.79 감사 N-5: 이름이 같은 가계부 중 역할도 같으면 역할만으로는 어느 쪽인지 몰라 만든 날·시각까지 적는다(역할만 다르면 예전처럼 역할).
      const twinParts = kakaoHouseholdLabelParts(chosen, candidates, { roleOnlyWhenUnique: true });
      const roleNote = twinParts ? `(${twinParts})` : "";
      return { text: `✅ ‘${chosen.name}’${roleNote} 가계부를 선택했어요.\n\n이후 기록·예산·요약은 이 가계부 기준으로 처리합니다.` + cleanupNotice, quickReplies: kakaoStartQuickReplies(true) };
    }
    await clearKakaoFlowState(env, user.id, payload);
    // V22.9.37 감사 H10: 고른 가계부에서 소유자·관리자가 아니면 초대코드를 보여 주지 않는다.
    if (action === "invite") return canManageMyHousehold(chosen.role) ? { text: kakaoInviteManagementText(chosen, origin), quickReplies: [["단톡방연결", "단톡방연결"], ["도움말 보기", "도움말 보기"]] } : { text: kakaoInviteNotAllowedText(chosen), quickReplies: [["도움말 보기", "도움말 보기"]] };
    if (action === "bind") {
      const groupKey = String(state.data?.group_key || getKakaoBotGroupKey(payload) || "");
      const current = await getLinkedKakaoGroupHousehold(env, groupKey);
      if (current?.id && String(current.id) === String(chosen.id)) return { text: `이 단톡방은 이미 ‘${chosen.name}’ 가계부에 연결되어 있어요.`, quickReplies: kakaoStartQuickReplies(true) };
      await saveKakaoFlowState(env, user.id, payload, { flow: "household_choice", step: "confirm_bind", data: { action: "bind", group_key: groupKey, target_household_id: chosen.id, current_household_id: current?.id || "" } });
      // V22.9.79 감사 N-5: 현재 연결과 바꿀 가계부의 이름이 같으면 "현재: 우리집 생활비 / 변경: 우리집 생활비"로는 무엇이 바뀌는지 알 수 없다.
      // 둘이 같은 이름일 때만 역할·만든 날(·시각)을 붙여 구별한다.
      const currentRow = current?.id ? { ...current, role: all.find((h) => String(h.id) === String(current.id))?.role } : null;
      const currentLabel = currentRow ? kakaoHouseholdReplyName(currentRow, [chosen]) : "";
      return { text: ["단톡방 연결을 변경할까요?", current?.name ? `현재: ${currentLabel || current.name}` : "현재: 연결되지 않음", `변경: ${currentRow ? kakaoHouseholdReplyName(chosen, [currentRow]) : chosen.name}`, kakaoRoomBindConfirmLine(chosen.name), "", "연결하려면 ‘응’ 또는 ‘연결하기’를 입력해 주세요."].join("\n"), quickReplies: [["연결하기", "연결하기"], ["취소", "취소"]] };
    }
  }
  if (state.flow === "create_household") {
    const finishCreate = async (name, kind = "직접 입력") => {
      const result = await withHouseholdCreateLock(env, user.id, name, async (lifecycleOptions) => {
        const existing = await findExistingKakaoHouseholdByNameV2254(env, user.id, name);
        if (existing) return { household: existing, existed: true };
        return { household: await createUserHousehold(env, user.id, name, nickname, lifecycleOptions), existed: false };
      });
      const existing = result.existed ? result.household : null;
      const groupKey = getKakaoBotGroupKey(payload);
      if (existing) {
        // V22.9.162(Codex 처음 검토 P2): 같은 이름의 기존 가계부를 고르는 것도 그 가계부 잠금 안에서(위 가계부 고르기와 같다). 잠금을 잡지 못하면 흐름을 닫고
        // 고르지 않았다고 알린다(만들지 않았다 — ‘가계부전환’ 으로 다시 고른다).
        if (!groupKey && !(await setKakaoSelectedHouseholdLockedV229162(env, user.id, existing.id))) {
          const cleanupNotice = await completeKakaoFlowState(env, user.id, payload);
          return { text: [`같은 이름의 가계부가 이미 있어 새로 만들지 않았어요.`, `가계부: ${existing.name}`, KAKAO_HOUSEHOLD_PICK_BUSY_SHORT_V229162].join("\n") + cleanupNotice, quickReplies: [["가계부전환", "가계부전환"]] };
        }
        const cleanupNotice = await completeKakaoFlowState(env, user.id, payload);
        return {
          text: [`같은 이름의 가계부가 이미 있어 새로 만들지 않았어요.`, `가계부: ${existing.name}`, groupKey ? "현재 단톡방 연결은 자동으로 바뀌지 않습니다." : "기존 가계부를 현재 가계부로 선택했어요."].join("\n") + cleanupNotice,
          quickReplies: groupKey ? [["단톡방연결", "단톡방연결"], ["가계부전환", "가계부전환"]] : kakaoStartQuickReplies(true),
        };
      }
      const household = result.household;
      if (!groupKey) await setKakaoSelectedHousehold(env, user.id, household.id);
      const cleanupNotice = await completeKakaoFlowState(env, user.id, payload);
      const linked = groupKey ? await getLinkedKakaoGroupHousehold(env, groupKey) : null;
      // V22.9.88(Y-7): 버튼 이름이 연결하는 화면과 맞게(예전 기본값 ‘상세 분석 보기’ 로 가계부 관리가 열렸다).
      const cta = await maybeKakaoCta(env, user.id, household.id, origin, "household", `${origin}/my/households`, "가계부 관리");
      const headLines = [
        `✅ ‘${household.name}’ 가계부를 만들었어요.`,
        kind && kind !== "직접 입력" ? `용도: ${kind}` : "",
        "",
        `초대코드: ${household.invite_code}`,
        "구성원에게 초대코드를 보내면 같은 가계부에 참여할 수 있어요.",
      ];
      // V22.9.63: 단톡방에서 새 가계부를 만든 사람은 거의 늘 이 방의 기록을 새 가계부에 쌓으려는 것이다. 예전에는 방 연결이
      // 그대로라 다음 기록부터 옛 가계부에 계속 쌓였고, 안내한 ‘단톡방연결’은 안내문만 보여 줘 바꿀 길이 없었다(2026-10-19 운영 보고).
      // 연결을 바꿀 권한이 있으면 바로 묻는다. 답하기 전에는 연결도 바꾸지 않고 이 방의 기록도 저장하지 않는다(V22.9.37 H2 유지).
      const rebind = groupKey ? await offerKakaoRoomRebindAfterCreate(env, { user, payload, groupKey, household, linked }) : null;
      if (rebind) {
        return { text: [...headLines, ...rebind.lines].filter(Boolean).join("\n") + cta + cleanupNotice, quickReplies: rebind.quickReplies };
      }
      return {
        text: [
          ...headLines,
          groupKey
            ? (linked?.id
              ? `이 단톡방의 기록은 계속 ‘${linked.name}’ 가계부에 저장돼요. 새 가계부로 바꾸려면 ‘${linked.name}’의 소유자·관리자가 ‘가계부전환’을 입력해야 해요.`
              : "새 가계부가 이 단톡방에 자동 연결되지는 않아요. 연결하려면 ‘가계부전환’을 입력해 주세요.")
            : "단톡방에서는 소유자 또는 관리자가 한 번 연결해 주세요.",
        ].filter(Boolean).join("\n") + cta + cleanupNotice,
        quickReplies: dedupeQuickReplies([["초대코드", "초대코드"], ["단톡방연결", "단톡방연결"], ["기록방법", "기록방법"]]),
      };
    };

    if (state.step === "kind") {
      if (isKakaoCreateKindOptionsRequest(utterance)) {
        await saveKakaoFlowState(env, user.id, payload, { ...state, attempts: 0 });
        return { text: kakaoCreateKindPromptText("선택할 수 있는 가계부 종류를 알려드릴게요."), quickReplies: kakaoCreateKindQuickReplies() };
      }
      const explicitKind = parseKakaoCreateKind(utterance);
      const inferredKind = explicitKind || inferKakaoCreateKind(utterance);
      // V22.9.185 N3: 연도가 든 이름(‘2026 제주여행’)은 수가 금액으로 읽혀 종류 단계가 이름으로 받지 않고 같은 물음만 되풀이했다.
      const possibleName = plausibleHouseholdNameAtKindStep(utterance) || (/(?:^|\s)20\d{2}(?=\s|$)/.test(normalizeText(utterance)) ? sanitizeHouseholdNameInput(utterance) : "");

      if (explicitKind || (inferredKind && !possibleName)) {
        const kind = explicitKind || inferredKind;
        await saveKakaoFlowState(env, user.id, payload, { flow: "create_household", step: "name", data: { kind }, attempts: 0 });
        const suggestion = suggestedHouseholdName(kind, nickname);
        return {
          text: [`좋아요! ${kind} 가계부를 만들게요.`, "", "가계부 이름을 정해 주세요.", `예: ${suggestion}`].join("\n"),
          quickReplies: dedupeQuickReplies([[suggestion.slice(0,14), suggestion], ["종류 다시 선택", "종류 다시 선택"], ["취소", "취소"]]),
        };
      }

      if (possibleName) {
        const kind = inferredKind || "직접 입력";
        await saveKakaoFlowState(env, user.id, payload, { flow: "create_household", step: "confirm_name", data: { kind, name: possibleName }, attempts: 0 });
        return {
          text: [`가계부 이름을 ‘${possibleName}’${josa(possibleName, "으로로")} 이해했어요.`, kind !== "직접 입력" ? `용도는 ${kind}로 분류할게요.` : "일반 가계부로 만들 수 있어요.", "", "이 이름으로 만들까요?"].filter(Boolean).join("\n"),
          quickReplies: dedupeQuickReplies([["이 이름으로 만들기", "이 이름으로 만들기"], ["이름 다시 입력", "이름 다시 입력"], ["종류 다시 선택", "종류 다시 선택"], ["취소", "취소"]]),
        };
      }

      const attempts = Math.min(3, Number(state.attempts || 0) + 1);
      await saveKakaoFlowState(env, user.id, payload, { ...state, attempts });
      return { text: kakaoCreateKindPromptText(attempts >= 2 ? "종류를 고르지 않아도 괜찮아요. 원하는 가계부 이름을 바로 보내주세요." : "입력하신 내용을 종류나 이름으로 구분하기 어려웠어요."), quickReplies: kakaoCreateKindQuickReplies() };
    }

    if (state.step === "confirm_name") {
      const t = normalizeText(utterance);
      const name = String(state.data?.name || "").trim();
      const kind = String(state.data?.kind || "직접 입력").trim() || "직접 입력";
      if (isKakaoCreateConfirmYes(t) && name) return finishCreate(name, kind);
      if (isKakaoCreateConfirmNo(t) || /^(이름 다시 입력|이름 바꾸기|다른 이름|이름 수정)$/.test(t)) {
        await saveKakaoFlowState(env, user.id, payload, { flow: "create_household", step: "name", data: { kind }, attempts: 0 });
        return { text: "새 가계부 이름을 입력해 주세요.\n예: 우리집 생활비", quickReplies: dedupeQuickReplies([[suggestedHouseholdName(kind, nickname).slice(0,14), suggestedHouseholdName(kind, nickname)], ["취소", "취소"]]) };
      }
      if (/^(종류 다시 선택|종류 선택|다시 선택)$/.test(t) || isKakaoCreateKindOptionsRequest(t)) {
        await saveKakaoFlowState(env, user.id, payload, { flow: "create_household", step: "kind", data: {}, attempts: 0 });
        return { text: kakaoCreateKindPromptText(), quickReplies: kakaoCreateKindQuickReplies() };
      }
      const changedName = plausibleHouseholdNameAtKindStep(utterance) || sanitizeHouseholdNameInput(utterance);
      if (changedName) {
        const changedKind = inferKakaoCreateKind(changedName) || kind;
        await saveKakaoFlowState(env, user.id, payload, { flow: "create_household", step: "confirm_name", data: { kind: changedKind, name: changedName }, attempts: 0 });
        return { text: `가계부 이름을 ‘${changedName}’${josa(changedName, "으로로")} 바꿔서 만들까요?`, quickReplies: dedupeQuickReplies([["이 이름으로 만들기", "이 이름으로 만들기"], ["이름 다시 입력", "이름 다시 입력"], ["종류 다시 선택", "종류 다시 선택"], ["취소", "취소"]]) };
      }
      return { text: `‘${name}’${josa(name, "으로로")} 만들려면 “응” 또는 “만들어줘”라고 입력해 주세요. 이름을 바꾸려면 “아니”라고 입력해 주세요.`, quickReplies: dedupeQuickReplies([["이 이름으로 만들기", "이 이름으로 만들기"], ["이름 다시 입력", "이름 다시 입력"], ["종류 다시 선택", "종류 다시 선택"], ["취소", "취소"]]) };
    }

    if (state.step === "name") {
      if (/^(종류 다시 선택|종류 선택|다시 선택)$/.test(normalizeText(utterance)) || isKakaoCreateKindOptionsRequest(utterance)) {
        await saveKakaoFlowState(env, user.id, payload, { flow: "create_household", step: "kind", data: {}, attempts: 0 });
        return { text: kakaoCreateKindPromptText(), quickReplies: kakaoCreateKindQuickReplies() };
      }
      const name = sanitizeHouseholdNameInput(utterance);
      if (!name) return { text: "가계부 이름을 2~40자로 입력해 주세요.\n예: 우리집 생활비\n\n종류를 다시 고르려면 ‘종류 다시 선택’이라고 입력해 주세요.", quickReplies: [["종류 다시 선택", "종류 다시 선택"], ["취소", "취소"]] };
      const kind = String(state.data?.kind || "직접 입력").trim() || "직접 입력";
      await saveKakaoFlowState(env, user.id, payload, { flow: "create_household", step: "confirm_name", data: { kind, name }, attempts: 0 });
      return {
        text: [`가계부 이름: ${name}`, kind !== "직접 입력" ? `용도: ${kind}` : "", "", "이 이름으로 만들까요?"].filter(Boolean).join("\n"),
        quickReplies: dedupeQuickReplies([["이 이름으로 만들기", "이 이름으로 만들기"], ["이름 다시 입력", "이름 다시 입력"], ["종류 다시 선택", "종류 다시 선택"], ["취소", "취소"]]),
      };
    }
  }
  if (state.flow === "join_household") {
    const code = parseBareInviteCode(utterance) || parseJoinCode(utterance);
    if (!code) return kakaoFlowRetryOrExit(env, user, payload, state, { text: "초대코드를 입력해 주세요.\n예: ABC123", quickReplies: [["취소", "취소"]] }, { text: "참여를 멈췄어요. 다시 하려면 ‘초대코드참여’를 눌러 주세요.", quickReplies: [["초대코드참여", "초대코드참여"]] });
    const joined = await joinHouseholdByCode(env, user.id, code);
    if (!joined) return kakaoFlowRetryOrExit(env, user, payload, state, { text: `초대코드 ${code}를 찾지 못했어요. 다시 확인해 주세요.`, quickReplies: [["취소", "취소"]] }, { text: "초대코드를 찾지 못해 참여를 멈췄어요. 코드를 확인한 뒤 ‘초대코드참여’를 다시 눌러 주세요.", quickReplies: [["초대코드참여", "초대코드참여"]] });
    const cleanupNotice = await completeKakaoFlowState(env, user.id, payload);
    // V22.9.37 감사 H2: 단톡방에서 보낸 참여는 1:1 개인 가계부 선택을 바꾸지 않는다. 방의 가계부는 연결로만 정해진다.
    // V22.9.162(Codex 재검토 N6): 고르기는 목록에서 고르는 길과 같은 함수(그 가계부 잠금 안)다. 잠금을 잡지 못하면 참여는 그대로이고 고르지 못했다고 알린다.
    if (!getKakaoBotGroupKey(payload) && !["pending","blocked"].includes(joined.join_role) && !(await setKakaoSelectedHouseholdLockedV229162(env, user.id, joined.id))) {
      const text = `✅ ‘${joined.name}’ 가계부에 참여했어요.
${KAKAO_JOIN_PICK_BUSY_V229162}` + cleanupNotice;
      markKakaoNluOutcomeV229148(env, "flow_question", text);
      return { text, quickReplies: [["가계부전환", "가계부전환"]] };
    }
    // V22.9.122 AZ-2: 단톡방 참여 답은 이 방이 그 가계부에 연결돼 있지 않으면 범위 안내로 바꾼다(위 kakaoRoomJoinScopeNoteV229122; 방 연결은 이미 던져 둔 읽기를 받는다).
    const roomNote = getKakaoBotGroupKey(payload) ? kakaoRoomJoinScopeNoteV229122(joined, code, roomLinkPromise ? (await roomLinkPromise)?.value : null) : "";
    if (["pending","blocked","viewer"].includes(joined.join_role)) return { text: (roleBlockedMessage(joined.join_role, joined.name) || `🕒 ‘${joined.name}’ 참여 요청을 보냈어요.`) + (joined.join_role === "pending" && roomNote ? `\n\n${roomNote}` : "") + cleanupNotice, quickReplies: [["도움말 보기", "도움말 보기"]] };
    return { text: `✅ ‘${joined.name}’ 가계부에 참여했어요.\n\n${roomNote || "이제 ‘점심 12000원 국민카드’처럼 바로 기록할 수 있어요."}` + cleanupNotice, quickReplies: kakaoStartQuickReplies(true) };
  }
  return null;
}

// V22.9.148(Codex 4차 검토 — V148:C-40): 분류 예산의 금액 물음은 분류 이름(사용자가 정한 값)으로 줄이 시작한다. 이름이 ‘예: 점심’·‘가계부: 점심’ 이면
// 관제가 그 줄을 예시·이름 줄로 빼 되묻기를 ok 로 셌다(이름이 ‘점심 / 5,000원 / 카드’ 면 기록 줄로). 만든 곳이 되묻기로 적는다(이름은 그대로 — 빈 이름 표시).
// 답 글은 예전과 같다.
// V22.9.159(K2b): 예산 금액 단계에서 ‘수가 없는 말’ — 아라비아 숫자도 한글 수 금액(공용 금액 찾기 moneyTokenSpans)도 없는 말. 이 단계의 단추 말은 뺀다.
function kakaoBudgetAmountNumberlessV229159(utterance = "") {
  const t = normalizeText(utterance);
  if (!t || /^(?:다시 입력|설정하기)$/.test(t)) return false;
  return !/[0-9０-９]/.test(t) && !moneyTokenSpans(t).length;
}

function kakaoBudgetAmountQuestionV229148(env, category = "", head = "") {
  const text = `${head}${category} 예산을 얼마로 설정할까요?`;
  markKakaoNluOutcomeV229148(env, "flow_question", text);
  return { text, quickReplies: kakaoBudgetAmountQuickReplies() };
}

// V22.9.159(Codex 처음 검토 #5): 예산 금액 되묻기(K2a, skill-handler.js kakaoBudgetFlowRecordAskV229159) 단추가 보내는 흐름 전용 말. 흐름 밖에서는 뜻이 없다.
// 단톡방 단추는 이름을 보내므로 이름 = 보낼 글이고 14자 안이다. 기록 해석·다른 명령에 걸리지 않는 말이다(금액 없음, 고정 명령 아님).
const KAKAO_BUDGET_ASK_SET_V229159 = "예산으로 정하기";
const KAKAO_BUDGET_ASK_RECORD_V229159 = "기록으로 하기";
function isKakaoBudgetAskTokenV229159(utterance = "") {
  const t = normalizeText(utterance);
  return t === KAKAO_BUDGET_ASK_SET_V229159 || t === KAKAO_BUDGET_ASK_RECORD_V229159;
}
// 단추 말을 받는다. 그 되묻기를 남긴 예산 흐름이 살아 있고(금액 단계·되묻기 때 금액이 남아 있음) 지금 가계부(1:1 고른 가계부·방 연결 가계부)와 흐름의
// 가계부가 같고 흐름의 달·되묻기 때의 달이 지금 달과 같을 때만 뜻대로 한다 — [예산으로 정하기] 는 그 금액으로 확인 단계(‘설정하기’ 를 눌러야 저장),
// [기록으로 하기] 는 예산 설정을 멈추고(읽은 상태 그대로일 때만) 다시 보내 달라고 한다. 아니면 아무것도 쓰지 않고 다시 시작하라고 한다.
async function answerKakaoBudgetAskTokenV229159(env, { utterance, state, user, payload, currentHouseholdId = "" } = {}) {
  const t = normalizeText(utterance);
  const ask = state?.flow === "budget_setup" && state.step === "amount" ? safeObject(state.data?.ask_v229159) : null;
  const amount = Math.trunc(Number(ask?.amount || 0));
  const flowHouseholdId = String(state?.data?.household_id || "");
  const nowMonth = currentMonthKst();
  const valid = !!ask && amount > 0 && amount <= MAX_TRANSACTION_AMOUNT && !!flowHouseholdId && flowHouseholdId === String(currentHouseholdId || "")
    && String(ask.month || "") === nowMonth && validMonth(state.data?.month) === nowMonth;
  const restart = () => kakaoBudgetStepGoneV229181(env);
  if (!valid) return restart();
  // 두 단추 모두 그 가계부의 지금 역할을 먼저 본다(실패하면 아무것도 바꾸지 않고 알린다). Codex 재검토: 흐름을 닫거나 바꾸는 쓰기는 읽은 상태 그대로일
  // 때만 한다 — 그사이 다른 요청이 연 흐름(‘이름설정’ 등)을 덮지 않는다(바뀌었으면 아무것도 바꾸지 않았다고 답한다).
  const { role, failed } = await readHouseholdRoleOrFailure(env, user.id, flowHouseholdId, { path: "/skill" });
  if (failed) return { text: KAKAO_ROLE_CHECK_FAILED_TEXT, quickReplies: [["취소", "취소"]] };
  if (t === KAKAO_BUDGET_ASK_RECORD_V229159) {
    if (!(await clearKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state))) return restart();
    // Codex 재검토: 되묻기 뒤 조회 전용 등으로 바뀐 사람에게 ‘다시 보내면 저장돼요’ 라고 하지 않는다(다시 보내도 권한 거절이다).
    const writable = ["owner", "admin", "member"].includes(String(role || ""));
    const text = writable
      ? "예산 설정은 멈췄어요. 아직 아무것도 저장하지 않았어요.\n같은 내용을 다시 보내면 기록으로 저장돼요."
      : "예산 설정은 멈췄어요. 아직 아무것도 저장하지 않았어요.\n지금 권한으로는 이 가계부에 기록을 남길 수 없어요. 가계부 소유자나 관리자에게 권한을 확인해 주세요.";
    markKakaoNluOutcomeV229148(env, "flow_question", text);
    return { text, quickReplies: [["오늘기록", "오늘기록"]] };
  }
  // 예산: 흐름의 다른 단계와 같은 역할 확인 뒤 그 금액으로 확인 단계.
  if (!["owner", "admin"].includes(role)) {
    await clearKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state);
    return { text: "예산은 가계부 주인·관리자만 정할 수 있어요.", quickReplies: [["남은예산", "남은예산"]] };
  }
  const category = String(state.data?.category || "__total");
  const next = kakaoBudgetConfirmStepV229181({ householdId: flowHouseholdId, month: nowMonth, category, amount });
  if (!(await saveKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state, next))) return restart();
  return kakaoBudgetConfirmQuestionV229181(next.data);
}

// V22.9.181 R3: 예산 확인 질문 하나 — 저장할 단계와 글·단추를 한 곳에서 만든다. 확인 단추는 그 질문의 표식을 싣는다(budget-buttons-v229181.js).
function kakaoBudgetConfirmStepV229181({ householdId, month, category, amount }) {
  const mark = kakaoBudgetQuestionMarkV229181(householdId, month, category, amount, Date.now());
  return { flow: "budget_setup", step: "confirm", data: { household_id: householdId, month, category, amount, mark_v229181: mark } };
}
function kakaoBudgetConfirmQuestionV229181({ month, category, amount, mark_v229181: mark }) {
  const word = kakaoBudgetConfirmWordV229181(mark);
  return { text: `${month} ${category === "__total" ? "전체 월" : category} 예산을\n${numberWithCommas(amount)}원으로 설정할까요?`, quickReplies: [[word, word], ["다시 입력", "다시 입력"], ["취소", "취소"]] };
}
// 지금 묻는 예산의 승낙이 아닌 말(다른 질문의 확인 단추·가계부 만들기 단추 등)의 답: 저장하지 않고 지금 질문을 그대로 다시 보인다.
function kakaoBudgetConfirmAgainV229181(env, data = {}) {
  const question = kakaoBudgetConfirmQuestionV229181(data);
  const text = `아직 예산을 정하지 않았어요. 지금 묻는 예산은 이거예요.\n${question.text}`;
  markKakaoNluOutcomeV229148(env, "flow_question", text);
  return { ...question, text };
}
function kakaoBudgetStepGoneV229181(env) {
  const text = "예산 설정이 끝났거나 가계부·달이 바뀌어서 아무것도 바꾸지 않았어요.\n예산을 정하려면 ‘예산설정’을 다시 보내 주세요.";
  markKakaoNluOutcomeV229148(env, "flow_question", text);
  return { text, quickReplies: [["예산설정", "예산설정"], ["오늘기록", "오늘기록"]] };
}
// 확인한 예산을 저장하고 단계를 닫는다(확인 단추와 말로 한 승낙이 같이 쓴다). 닫는 것은 승낙한 그 질문(state)뿐이다 — 저장하는 사이 다른 금액 단추로 새로 물었으면 그 질문은 남아 이어진다.
async function saveConfirmedKakaoBudgetV229181(env, { user, payload, state, householdId, month, category, amount, origin }) {
  await saveKakaoBudget(env, householdId, month, category, amount);
  const totalNote = category === "__total" ? await kakaoTotalBudgetNote(env, householdId, month) : "";
  const cleanupNotice = await completeKakaoFlowState(env, user.id, payload, state);
  // V22.9.88(Y-7): 버튼 이름이 연결하는 화면과 맞게(예전 기본값 ‘상세 분석 보기’ 로 설정이 열렸다).
  const cta = await maybeKakaoCta(env, user.id, householdId, origin, "budget", `${origin}/my/settings?household_id=${encodeURIComponent(householdId)}&month=${encodeURIComponent(month)}`, "예산 설정 열기");
  return {
    text: [`✅ ${category === "__total" ? "전체 월" : category} 예산을 설정했어요.`, "", `설정 금액: ${numberWithCommas(amount)}원`].join("\n") + totalNote + cta + cleanupNotice,
    // V22.9.187(첫 10분 설계서 3-5): 단톡방의 예산을 정한 답도 [기록하기](입력창에 봇 부르기를 넣는 단추)로 끝난다. 1:1 은 그대로다.
    quickReplies: [["예산설정", "예산설정"], ["남은예산", "남은예산"], ...(getKakaoBotGroupKey(payload) ? [{ ...KAKAO_RECORD_MENTION_BUTTON }] : [])],
  };
}

// V22.9.181 R3(A8-06·B10-13): 예산 설정의 전용 단추(budget-buttons-v229181.js)를 받는다. 라우터가 다른 모든 길보다 먼저 부른다 — 처음 온 사람의 계정·방 가계부·참여를 만들지 않고,
// 열린 수정 창·다른 단계는 그대로 둔다. 이 사람이 이 대화에서 연 예산 단계가 살아 있고 지금 가계부(1:1 고른 가계부·방 연결 가계부)가 그 단계의 가계부와 같을 때만 뜻대로 한다
// (‘예산으로 정하기’ 와 같은 조건 — 말로 이어 가는 답도 같다: handleHouseholdGuidedFlow).
//  금액 단추: 금액을 묻는 중이거나 확인을 묻는 중이면(앞 카드의 다른 금액으로 바꿔 누른 것 — 늦은 답 뒤 다시 누른 것도) 그 금액으로 확인 질문을 새로 한다. 저장하지 않는다.
//  확인 단추: 지금 묻는 질문의 표식과 같을 때만 저장한다. 다른 질문의 단추면 지금 질문을, 금액을 다시 묻는 중이면 그 물음을 다시 보인다(쓰기 없음).
async function answerKakaoBudgetButtonV229181(env, { button = null, payload = {}, origin = "", trustedKakaoCaller = false } = {}) {
  const gone = () => kakaoBudgetStepGoneV229181(env);
  const key = getKakaoUserKey(payload);
  if (!button || !key || !env?.SUPABASE_URL || !env?.SUPABASE_SERVICE_ROLE_KEY) return gone();
  const user = await ensureUser(env, key, getKakaoNickname(payload), getKakaoIdentityAliases(payload, key), { seedChatFirst: false, create: false, trustedKakaoCaller });
  const state = user?.id ? await getKakaoFlowState(env, user.id, payload) : null;
  if (state?.flow !== "budget_setup" || !["amount", "confirm"].includes(state.step)) return gone();
  const householdId = String(state.data?.household_id || ""), month = validMonth(state.data?.month), category = String(state.data?.category || "__total");
  const groupKey = getKakaoBotGroupKey(payload);
  const current = groupKey ? String((await readKakaoGroupFirstSnapshot(env, groupKey)).link?.household_id || "") : await getKakaoSelectedHouseholdId(env, user.id);
  if (!householdId || householdId !== current || !month || (button.kind === "amount" && month !== currentMonthKst())) {
    // Codex 재검토 P2-02: 가계부나 달이 바뀐 단계는 쓸 수 없으니 닫는다(읽은 그대로일 때만) — 예전에는 ‘끝났다’ 고 답하고 남겨, 다음 말을 옛 가계부의 금액으로 다시 물었다.
    await clearKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state).catch(() => false);
    return gone();
  }
  if (button.kind === "confirm" && state.step === "amount") return kakaoBudgetAmountQuestionV229148(env, category === "__total" ? "전체 월" : category, "아직 예산을 정하지 않았어요.\n");
  if (button.kind === "confirm" && state.data?.mark_v229181 !== button.mark) return kakaoBudgetConfirmAgainV229181(env, { ...state.data, month, category });
  const { role, failed } = await readHouseholdRoleOrFailure(env, user.id, householdId, { path: "/skill" });
  if (failed) return { text: KAKAO_ROLE_CHECK_FAILED_TEXT, quickReplies: [["취소", "취소"]] };
  if (!["owner", "admin"].includes(role)) {
    await clearKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state);
    return { text: "예산은 가계부 주인·관리자만 정할 수 있어요.", quickReplies: [["남은예산", "남은예산"]] };
  }
  if (button.kind === "confirm") {
    const amount = Number(state.data?.amount || 0);
    return amount > 0 && amount <= MAX_TRANSACTION_AMOUNT ? saveConfirmedKakaoBudgetV229181(env, { user, payload, state, householdId, month, category, amount, origin }) : gone();
  }
  const next = kakaoBudgetConfirmStepV229181({ householdId, month, category, amount: button.amount });
  if (await saveKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state, next)) return kakaoBudgetConfirmQuestionV229181(next.data);
  // 그사이 단계가 바뀌었다. 같은 단추를 연달아 눌러 앞 요청이 이미 물었으면 그 질문을 그대로 보인다(쓰기 없음).
  const latest = await getKakaoFlowState(env, user.id, payload);
  return latest?.flow === "budget_setup" && latest.step === "confirm" && latest.data?.mark_v229181 ? kakaoBudgetConfirmQuestionV229181(latest.data) : gone();
}

async function handleHouseholdGuidedFlow(env, { utterance, user, payload, household, nickname, origin }) {
  let state = await getKakaoFlowState(env, user.id, payload);
  if (!state || !["budget_setup", "member_alias"].includes(state.flow)) return null;
  if (isExplicitKakaoFlowCancelCommandV2254(utterance)) {
    await clearKakaoFlowState(env, user.id, payload);
    return { text: "진행 중인 설정을 취소했어요.", quickReplies: kakaoStartQuickReplies(true) };
  }
  // V22.9.144 독립 검토 F3: 해 말·연도 + N월을 적은 금액 있는 예산 설정 명령(‘내년 1월 식비 예산 22만원’)은 예산 설정 흐름의 금액·분류 값이나
  // 이름 값이 아니다 — 흐름을 끊고 예산 처리기로 보낸다(예전에는 기록 길의 달력 답이 먼저 받아 흐름까지 오지 않았다. 흐름이 받으면 그 흐름의 달
  // = 이번 달로 저장됐다).
  if (shouldInterruptKakaoFlowV2254(state, utterance, stripKakaoBotMention(payload?.userRequest?.utterance || payload?.utterance || utterance)) || isKakaoBudgetYearMonthCommand(utterance)) {
    await clearKakaoFlowState(env, user.id, payload);
    return null;
  }
  if (state.data?.household_id && state.data.household_id !== household.id) {
    // V22.9.181(Codex 처음 검토 P1-09): 예산 질문에는 가계부 이름이 없다. 그사이 가계부가 바뀌었으면 말로 한 승낙·금액도 전용 단추(answerKakaoBudgetButtonV229181)처럼 받지 않는다 —
    // 예전에는 ‘네’ 가 앞서 고른 가계부의 예산을 바꿨다.
    if (state.flow === "budget_setup") {
      await clearKakaoFlowStateIfUnchangedV229159(env, user.id, payload, state);
      return kakaoBudgetStepGoneV229181(env);
    }
    const savedHousehold = await getHouseholdById(env, state.data.household_id);
    if (!savedHousehold) {
      await clearKakaoFlowState(env, user.id, payload);
      return { text: "설정하던 가계부를 찾을 수 없어 설정을 중단했어요. 변경 사항은 저장하지 않았어요. ‘시작’을 입력해 가계부를 다시 선택해 주세요.", quickReplies: [["시작", "시작"]] };
    }
    household = savedHousehold;
  }
  if (state.flow === "member_alias") {
    // V22.9.152: 답에서 이름만 꺼낸다(‘내 이름 민지로 바꿔줘’·‘민지로 바꿔줘’ → 민지 — parseMemberAliasAnswerV229152).
    const alias = parseMemberAliasAnswerV229152(utterance);
    // V22.9.81 U-4: 역할 조회가 실패하면 ‘활성 구성원이 아니어서’라고 하지 않는다. 확인하지 못했다고 알리고 이름도 흐름 상태도 바꾸지 않는다(같은 이름을 다시 보내면 이어진다).
    const aliasLookup = await readHouseholdRoleOrFailure(env, user.id, household.id, { path: "/skill" });
    if (aliasLookup.failed) return { text: KAKAO_ROLE_CHECK_FAILED_TEXT, quickReplies: [["취소", "취소"]] };
    const aliasRole = aliasLookup.role;
    if (!aliasRole || ["pending", "blocked"].includes(aliasRole)) {
      await clearKakaoFlowState(env, user.id, payload);
      return { text: "이 가계부의 활성 구성원이 아니어서 이름을 변경할 수 없어요. ‘시작’을 입력해 현재 가계부를 다시 확인해 주세요.", quickReplies: [["시작", "시작"]] };
    }
    // V22.9.79 통합 검토(T-44): 조회 전용은 이름을 바꾸지 못한다. 이름 입력 중에 조회 전용이 됐으면 흐름만 닫고 이 말은 조회로 넘긴다
    // (조회 말이 아니면 skill-handler 의 조회 전용 판정이 이미 막았다). 전에는 ‘정산담당’·‘요약 민지’가 그 판정을 지나 이름으로 저장됐다.
    if (aliasRole === "viewer") {
      await clearKakaoFlowState(env, user.id, payload);
      return null;
    }
    const aliasExit = { text: "이름 설정을 멈췄어요. 다시 하려면 ‘이름설정’을 눌러 주세요.", quickReplies: [["이름설정", "이름설정"]] };
    // V22.9.152: ‘바꿔줘’ 같은 명령의 일부도 이름으로 받지 않는다(isMemberAliasCommandFragmentV229152).
    if (!alias || alias.length < 2 || isKakaoGuidedCommand(alias) || isUnsafeKakaoMemberAliasInputV229152(alias) || isMemberAliasCommandFragmentV229152(alias)) return kakaoFlowRetryOrExit(env, user, payload, state, { text: "이름을 2~20자로 입력해 주세요.\n예: 민지, 엄마, 아빠", quickReplies: kakaoMemberAliasQuickRepliesV229152(nickname) }, aliasExit);
    // V22.9.152: 같은 가계부의 다른 분이 쓰는 이름·기본 이름 꼴이면 저장하지 않고 한 번 더 묻는다(두 번째도 그러면 흐름을 멈춘다 — 다른 단계와 같다).
    let savedAliases;
    try {
      savedAliases = await saveMemberAlias(env, household.id, user.id, alias);
    } catch (err) {
      if (isKakaoMemberAliasRosterUnavailableV229152(err)) {
        await clearKakaoFlowState(env, user.id, payload);
        return { text: KAKAO_MEMBER_ALIAS_ROSTER_UNAVAILABLE_TEXT_V229152, quickReplies: [["이번달요약", "이번달요약"]] };
      }
      const again = kakaoMemberAliasRejectedTextV229152(err);
      if (!again) throw err;
      // 두 번째에도 거르면 흐름을 멈추되, 멈추는 말 앞에 이번 이름을 쓰지 않은 이유를 붙인다(이유 없이 ‘멈췄어요’ 만 보이지 않게).
      return kakaoFlowRetryOrExit(env, user, payload, state, { text: again, quickReplies: kakaoMemberAliasQuickRepliesV229152(nickname) }, { ...aliasExit, text: `${kakaoMemberAliasRejectedReasonV229152(err)}\n${aliasExit.text}` });
    }
    const cleanupNotice = await completeKakaoFlowState(env, user.id, payload);
    return { text: `✅ ${kakaoMemberAliasChangedHeadV229152(alias, "설정")}\n\n${kakaoMemberAliasSavedLineV229152(alias, savedAliases?.othersRenamedV229152 === true)}` + cleanupNotice, quickReplies: [["기록방법", "기록방법"], ["이번달요약", "이번달요약"]] };
  }
  if (state.flow === "budget_setup") {
    // V22.9.81 U-4: 역할 조회가 실패하면 ‘예산은 주인·관리자만’이라 거절하고 흐름을 닫지 않는다(권한이 있는 사람에게 없다고 말했다). V22.9.80 T-35(웹)와 같다:
    // 확인하지 못했다고 알리고 예산도 흐름 상태도 바꾸지 않아, 같은 답을 다시 보내면 그 단계에서 이어진다. 조회는 예전처럼 한 번이다.
    const { role, failed } = await readHouseholdRoleOrFailure(env, user.id, household.id, { path: "/skill" });
    if (failed) return { text: KAKAO_ROLE_CHECK_FAILED_TEXT, quickReplies: [["취소", "취소"]] };
    if (!["owner","admin"].includes(role)) {
      await clearKakaoFlowState(env, user.id, payload);
      return { text: "예산은 가계부 주인·관리자만 정할 수 있어요.", quickReplies: [["남은예산", "남은예산"]] };
    }
    const month = validMonth(state.data?.month) || currentMonthKst();
    if (state.step === "root") {
      const t = normalizeText(utterance);
      if (t === "전체 월 예산") {
        await saveKakaoFlowState(env, user.id, payload, { flow: "budget_setup", step: "amount", data: { household_id: household.id, month, category: "__total" } });
        return { text: "전체 월 예산을 얼마로 설정할까요?", quickReplies: kakaoBudgetAmountQuickReplies() };
      }
      // V22.9.159(제보 점검 2026-12-05 — N3): ‘분류별 예산’ 은 ‘카테고리별 예산’ 과 같다(정확한 말만 — 예전에는 ‘아래 버튼 중 하나를 눌러 주세요’).
      if (t === "카테고리별 예산" || t === "분류별 예산") {
        await saveKakaoFlowState(env, user.id, payload, { flow: "budget_setup", step: "category", data: { household_id: household.id, month } });
        return { text: "예산을 설정할 카테고리를 선택해 주세요.", quickReplies: kakaoBudgetCategoryQuickReplies() };
      }
      if (t === "지난달 예산 복사") {
        let copied;
        try {
          copied = await copyKakaoBudgetsFromPreviousMonth(env, household.id, month);
        } catch (err) {
          // V22.9.34 감사 S6: 이미 정한 이번 달 예산은 덮어쓰지 않고, 확인하지 못했을 때도 복사하지 않는다.
          const configured = /budget_copy_current_configured/.test(safeError(err));
          if (!configured) rememberOpsEvent({ kind: "kakao_budget_copy_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
          // V22.9.182: 저장소의 답을 받지 못해 넣었는지 모를 때는 ‘복사하지 않았어요’ 라고 하지 않는다. 확인할 달을 말과 단추에 적는다 — 이 단계의 달은 시작할 때 정해져, 그사이 달이 바뀌면
          // 맨 ‘남은예산’ 은 다른 달을 보인다.
          if (/budget_copy_unconfirmed/.test(safeError(err))) {
            const ask = `${Number(month.slice(5, 7))}월 남은예산`;
            return { text: `${month} 예산을 복사했는지 확인하지 못했어요. ‘${ask}’으로 확인해 주세요.`, quickReplies: [[ask, ask]] };
          }
          return {
            text: configured
              ? `${month} 예산이 이미 있어 지난달 예산을 복사하지 않았어요. 바꾸려면 웹의 예산 화면에서 고쳐 주세요.`
              : "지금 예산을 확인하지 못해 복사하지 않았어요. 잠시 뒤 다시 시도해 주세요.",
            quickReplies: kakaoBudgetRootQuickReplies(),
          };
        }
        const cleanupNotice = await completeKakaoFlowState(env, user.id, payload);
        return { text: (copied.count ? `✅ ${copied.previous} 예산 ${copied.count}개를 ${month}로 복사했어요.\n${[copied.categoryCount ? `분류별 예산 ${copied.categoryCount}개` : "", copied.totalCount ? "전체 예산" : "", copied.incomeCount ? `수입 목표 ${copied.incomeCount}개` : ""].filter(Boolean).join(" · ")}` : `${copied.previous}에 복사할 예산이 없어요.`) + cleanupNotice, quickReplies: [["남은예산", "남은예산"], ["예산설정", "예산설정"]] };
      }
      return kakaoFlowRetryOrExit(env, user, payload, state, { text: "아래 버튼 중 하나를 눌러 주세요.", quickReplies: kakaoBudgetRootQuickReplies() }, KAKAO_BUDGET_FLOW_EXIT);
    }
    if (state.step === "category") {
      let rawCategory = normalizeText(utterance).replace(/^예산 카테고리\s*/, "");
      if (rawCategory === "직접 입력") {
        await saveKakaoFlowState(env, user.id, payload, { flow: "budget_setup", step: "category_custom", data: { household_id: household.id, month } });
        return { text: "예산을 설정할 카테고리 이름을 입력해 주세요.\n예: 육아/자녀", quickReplies: [["취소", "취소"]] };
      }
      const category = await resolveBudgetCategoryName(env, household.id, rawCategory);
      if (!category && rawCategory === "정산") return clearKakaoFlowState(env, user.id, payload).then(() => null); // V22.9.185 N2: 그런 분류가 없으면 정산 명령이다.
      if (!category) return kakaoFlowRetryOrExit(env, user, payload, state, { text: "카테고리를 찾지 못했어요. 버튼에서 골라 주세요.", quickReplies: kakaoBudgetCategoryQuickReplies() }, KAKAO_BUDGET_FLOW_EXIT);
      await saveKakaoFlowState(env, user.id, payload, { flow: "budget_setup", step: "amount", data: { household_id: household.id, month, category } });
      return kakaoBudgetAmountQuestionV229148(env, category);
    }
    if (state.step === "category_custom") {
      const category = await resolveBudgetCategoryName(env, household.id, utterance);
      if (!category && normalizeText(utterance) === "정산") return clearKakaoFlowState(env, user.id, payload).then(() => null);
      if (!category) return kakaoFlowRetryOrExit(env, user, payload, state, { text: "카테고리 이름을 다시 입력해 주세요.\n예: 외식, 육아/자녀", quickReplies: [["취소", "취소"]] }, KAKAO_BUDGET_FLOW_EXIT);
      await saveKakaoFlowState(env, user.id, payload, { flow: "budget_setup", step: "amount", data: { household_id: household.id, month, category } });
      return kakaoBudgetAmountQuestionV229148(env, category);
    }
    if (state.step === "amount") {
      if (normalizeText(utterance) === "직접 입력") return { text: "금액을 직접 입력해 주세요.\n예: 80만원", quickReplies: [["취소", "취소"]] };
      // V22.9.181 R5: 금액이 하나로 끝까지 읽힐 때만 받는다(nlu/amount-parser.js parseSingleAmountFieldV229122). 예전에는 첫 금액만 써서 ‘500 000원’ 이 500원 예산이 됐다.
      // ‘월 90만원’·‘90만원으로’ 처럼 덧말만 붙은 답은 예전 그대로다.
      const amount = parseSingleAmountFieldV229122(utterance);
      if (!amount) {
        // V22.9.159(제보 점검 2026-12-05 — K2b): 수가 하나도 없는 말(‘얼마 남았어’ 같은 물음·다른 명령)은 금액 답이 아니다. 실패로 세지 않고 흐름을 닫은 뒤
        // 원래 처리로 보낸다(예전에는 ‘금액을 확인하지 못했어요’ 로 물음을 삼켰다). 이 단계의 단추 말(‘다시 입력’·‘설정하기’)은 예전처럼 다시 묻는다.
        if (kakaoBudgetAmountNumberlessV229159(utterance)) {
          await clearKakaoFlowState(env, user.id, payload);
          return null;
        }
        // V22.9.159(N1): 다시 묻는 답의 결과 머리는 ‘되물음’(clarify)이다.
        const retry = { text: "금액을 확인하지 못했어요.\n예: 50만원", quickReplies: kakaoBudgetAmountQuickReplies() };
        markKakaoNluOutcomeV229148(env, "flow_question", retry.text);
        return kakaoFlowRetryOrExit(env, user, payload, state, retry, KAKAO_BUDGET_FLOW_EXIT);
      }
      // V22.9.164 K2(AGY A4-2b): 외화로 보이는 금액(‘100 불’·‘50만 동’·‘100 유로’)은 원으로 읽어 예산을 정하지 않는다 — 기록 안전망과 같은 판정이다
      // (request-guards.js kakaoForeignAmountWordV229164). 예전에는 ‘100 불’ 이 100원, ‘50만 동’ 이 500,000원 예산이 됐다. 다시 묻는 횟수는 금액을 못 읽은 때와 같이 센다.
      if (kakaoForeignAmountWordV229164(utterance)) {
        const retry = { text: "원화가 아닌 금액으로 보여서 예산을 정하지 않았어요.\n원으로 바꾼 금액으로 다시 보내 주세요.\n예: 50만원", quickReplies: kakaoBudgetAmountQuickReplies() };
        markKakaoNluOutcomeV229148(env, "flow_question", retry.text);
        return kakaoFlowRetryOrExit(env, user, payload, state, retry, KAKAO_BUDGET_FLOW_EXIT);
      }
      // V22.9.37 감사 NEW-8: "50억"은 예산으로 저장하지 않고 상한을 알리고 다시 묻는다(웹 예산 저장과 같은 20억 상한).
      if (amount > MAX_TRANSACTION_AMOUNT) return { text: kakaoBudgetAmountTooLargeText(amount), quickReplies: kakaoBudgetAmountQuickReplies() };
      const category = state.data?.category || "__total";
      const confirm = kakaoBudgetConfirmStepV229181({ householdId: household.id, month, category, amount });
      await saveKakaoFlowState(env, user.id, payload, confirm);
      return kakaoBudgetConfirmQuestionV229181(confirm.data);
    }
    if (state.step === "confirm") {
      const t = normalizeText(utterance);
      if (t === "다시 입력") {
        await saveKakaoFlowState(env, user.id, payload, { flow: "budget_setup", step: "amount", data: state.data });
        return { text: "금액을 다시 입력해 주세요.", quickReplies: kakaoBudgetAmountQuickReplies() };
      }
      if (isKakaoCreateConfirmNo(t)) {
        await saveKakaoFlowState(env, user.id, payload, { flow: "budget_setup", step: "amount", data: state.data });
        return { text: "금액을 다시 입력해 주세요.", quickReplies: kakaoBudgetAmountQuickReplies() };
      }
      const category = state.data?.category || "__total";
      const amount = Number(state.data?.amount || 0);
      // V22.9.181 R3(B10-12·B10-13): 표식 없는 ‘설정하기’ 는 어느 질문의 단추인지 알 수 없다(앞 판이 보낸 단추) — 지금 질문이 표식을 실었으면 저장하지 않고 그 질문을 다시 보인다(횟수로 세지
      // 않는다). ‘네’·‘좋아요’ 처럼 말로 한 승낙은 예전처럼 받는다. 가계부 만들기에만 뜻이 있는 말은 승낙이 아니다.
      const question = { ...state.data, month, category, amount };
      if (t === "설정하기" && state.data?.mark_v229181) return kakaoBudgetConfirmAgainV229181(env, question);
      if (t !== "설정하기" && !isKakaoPlainYesV229181(t)) return kakaoFlowRetryOrExit(env, user, payload, state, kakaoBudgetConfirmAgainV229181(env, question), KAKAO_BUDGET_FLOW_EXIT);
      if (amount > MAX_TRANSACTION_AMOUNT) {
        await saveKakaoFlowState(env, user.id, payload, { flow: "budget_setup", step: "amount", data: { household_id: household.id, month, category } });
        return { text: kakaoBudgetAmountTooLargeText(amount), quickReplies: kakaoBudgetAmountQuickReplies() };
      }
      return saveConfirmedKakaoBudgetV229181(env, { user, payload, state, householdId: household.id, month, category, amount, origin });
    }
  }
  return null;
}

const KAKAO_SKILL_MAX_BODY_BYTES = 256 * 1024;

async function readRequestTextBounded(request, maxBytes = KAKAO_SKILL_MAX_BODY_BYTES) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) throw new Error("skill_request_too_large");
  if (!request.body || typeof request.body.getReader !== "function") return request.text();
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    if (!part.value) continue;
    total += part.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel("skill_request_too_large");
      throw new Error("skill_request_too_large");
    }
    chunks.push(part.value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}
// @build:exports-start
export {
  KAKAO_BUDGET_ASK_RECORD_V229159, KAKAO_BUDGET_ASK_SET_V229159, KAKAO_CHOICE_NOT_SAVED_V229159,
  KAKAO_MEMBER_ALIAS_ROSTER_UNAVAILABLE_TEXT_V229152, KAKAO_SKILL_MAX_BODY_BYTES,
  answerKakaoBudgetAskTokenV229159, answerKakaoBudgetButtonV229181, handleHouseholdGuidedFlow,
  handlePreHouseholdGuidedFlow, isKakaoBudgetAskTokenV229159,
  isKakaoMemberAliasRosterUnavailableV229152, kakaoMemberAliasChangedHeadV229152,
  kakaoMemberAliasQuickRepliesV229152, kakaoMemberAliasRejectedTextV229152,
  kakaoMemberAliasSavedLineV229152, kakaoRoomJoinScopeNoteV229122, readRequestTextBounded,
};
// @build:exports-end
