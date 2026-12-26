// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { appName } from "../public/site-config.js";
import {
  assertSettingsLeaseFresh, claimOperationLease, operationLeaseOwner, parseStrictSettingsObject,
  releaseOperationLease, safeError, settingsDataError, withHouseholdDatabaseLease,
  withHouseholdSettingsRmw, withSettingsRmwLease,
} from "../runtime/leases.js";
import { htmlResponse, redirectResponse, redirectResponseWithCookies } from "../runtime/http.js";
import {
  categoryKeywordsSettingsKey, categorySettingsKey,
} from "../settings/categories-keywords.js";
import { assetHistoryKey, paymentAssetsKey } from "../settings/payment-assets.js";
import { reservePlansKey } from "../settings/reserve-plans.js";
import { returnLocation, safeUserReturnPath } from "../admin/bulk-and-return-paths.js";
import {
  fetchHouseholdMembers, fetchMemberAliasMap, fetchPostgrestRows, isDefaultMemberNameShapeV229152,
  memberAliasSettingsKey, saveMemberAlias,
} from "../data/households-members-rows.js";
import { safeObject } from "../admin/backup-compare.js";
import { userHouseholdRoleLabel } from "../admin/ops-diagnostics-pages.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import { settlementHistoryKey } from "../features/settlement-ops-pages.js";
import {
  treasurerDefaultsKeyV229157, treasurerSwitchKeyV229157,
} from "../features/treasurer-settlement-v229157.js";
import {
  firstPasswordConsequenceTextV229131, mergedMarkerFreeName, verifyUserSession,
} from "../auth/user-session.js";
import {
  clearHouseholdDeleteReauthCookie, hasBackupLoginIdentity, hasKakaoLoginIdentity,
  identityLinksLoaderV229154, passwordReauthErrorCodeV229126, verifyHouseholdDeleteReauth,
  verifyPasswordReauth,
} from "../auth/identity-reauth.js";
import { handleMyLogout } from "../auth/kakao-oauth.js";
import {
  createUserHousehold, fetchUserById, fetchUserHouseholds, withHouseholdCreateLock,
  withKakaoUserLifecycleLease,
} from "../data/users-household-create.js";
import { householdMyImportSources } from "./backup-import.js";
import { monthlyBudgetKeysV229183 } from "./monthly-budget-v229183.js";
import { reportChallengeSettingsKey } from "./report-challenge.js";
import { cardTargetsKey, freeReportPreferenceKey, saveSettingValue } from "./reports-premium.js";
import {
  canManageMyHousehold, canReadMyHousehold, getMySelectedHousehold, householdChoiceLabelV229118,
  householdIdWasRemembered, householdNotFoundResponse, memberPolicySettingsKey,
  myAccessStatusResponse,
} from "./access-control.js";
import { transactionEditHistoryKey } from "./transactions.js";
import { addQueryToUrl, renderMyStartChoiceHtml } from "../auth/local-login-pages.js";
import { kakaoAccountLinkPrompt } from "../auth/kakao-account-link.js";
import { myNavCss, renderUserLoginHtml } from "../web/login-page-side-nav.js";
import { MY_LOGIN_REQUIRED_REASON_V229152 } from "../auth/kakao-start-screen.js";
import {
  householdReauthViaRoomV229154, roomReauthHouseholdRowsLogicV229154, roomReauthMessageTextV229154,
  roomReauthOpenChatNoteV229154, roomReauthReachableV229154, roomReauthStartFormV229154,
} from "../auth/room-reauth.js";
import { formatMessage, formatMessageText } from "../kakao/reply-texts.js";
import { isDefiniteStorageFailure, isUncertainStorageWrite } from "../kakao/response-builders.js";
import { kakaoEditUndoItemsV4, postgrestQuotedValueV22979 } from "../kakao/edit-session-v4.js";
import {
  clearKakaoSelectedHousehold, findExistingKakaoHouseholdByNameV2254, getKakaoSelectedHouseholdId,
  parseBareInviteCode, sanitizeWebHouseholdNameInput,
} from "../kakao/household-budget-commands.js";
import { goalsKey } from "../api/user-api.js";
import {
  fetchLegacyKakaoGroupLinkMap, kakaoGroupFirstKeys, kakaoGroupLinksSettingsKey,
  markKakaoGroupDeparture, normalizeKakaoGroupLinkItem, parseKakaoGroupFirstMarker,
  removeKakaoGroupLink, withKakaoGroupLifecycleLease,
} from "../kakao/group-links-first-record.js";
import {
  markKakaoChatFirstHistory, markKakaoChatFirstHistoryBatch, parseKakaoChatFirstMarker,
} from "../kakao/identity-chat-first.js";
import {
  cancelPendingHouseholdJoin, getHouseholdMemberRoleStrict, isHouseholdRoleCheckFailure,
  joinHouseholdByCode,
} from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import { parseJoinCode } from "../kakao/simple-commands.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

function householdTemplatePreset(key = "") {
  const presets = {
    household: { name: "우리집 생활비", label: "생활비" },
    travel: { name: "우리 여행 경비", label: "여행" },
    meeting: { name: "우리 모임 회비", label: "모임" },
    settlement: { name: "단발성 정산", label: "정산" },
    family_event: { name: "가족 행사비", label: "가족 행사" },
  };
  return presets[String(key || "").trim()] || null;
}

// V22.9.94 R-6: 단톡방 ‘웹가계부’ 버튼 → /my → 카카오 로그인은 채팅과 다른 계정이라(앱 1489689 가 채널에 안 붙어 있음) 가계부 0개인 이 화면으로 온다.
// 여기서 ‘새 가계부 만들기’ 를 누르면 두 번째 계정이 생긴다. 가계부가 하나도 없을 때만 1:1 ‘웹 가계부 열기’ 코드 길(/my/kakao-claim)을 보여 준다.
function kakaoRecordHintCardV22994() {
  return `<div class="card" id="kakao-record-link" style="grid-column:1/-1"><span class="eyebrow">카카오톡에서 이미 기록했다면</span><h2>카카오톡에서 이미 기록하고 있었나요?</h2><p class="muted">단톡방이나 봇과의 1:1 채팅에서 남긴 기록은 이 웹 계정이 아니라 카카오 기록 계정에 있어요. 새 가계부를 만들지 말고 같은 기록을 이어 여세요. 단톡방의 ‘웹가계부’ 버튼으로 들어왔는데 가계부가 비어 있을 때가 바로 이 경우예요.</p><ol class="muted" style="margin:0 0 12px;padding-left:20px;line-height:1.7"><li>카카오톡에서 봇과의 1:1 채팅을 열고 <b>웹 가계부 열기</b>라고 보냅니다.</li><li>받은 웹 연결 코드를 아래 버튼을 눌러 붙여 넣습니다(10분 동안 1회).</li></ol><a class="primaryButton" href="/my/kakao-claim" style="background:#eef2ff;color:#3730a3!important">카카오 기록 이어 열기</a></div>`;
}

function householdPageMessage(code = "") {
  const map = {
    created: "가계부를 만들었습니다. 이제 초대코드를 공유하세요.",
    household_duplicate_selected: "같은 이름의 기존 가계부를 선택했습니다.",
    joined: "이미 참여 중인 가계부를 열었습니다.",
    household_memory_stale: "마지막에 열었던 가계부를 더는 열 수 없어요(삭제됐거나 나온 가계부). 아래에서 열 가계부를 고르세요.",
    joined_viewer: "조회 전용으로 참여 중인 가계부입니다. 기록은 볼 수 있지만 저장·수정·삭제할 수 없습니다.",
    join_blocked: "이 가계부에서는 참여가 차단되어 있습니다. 초대코드를 다시 입력해도 권한은 바뀌지 않습니다. 소유자에게 확인해 주세요.",
    db_write_unknown: "처리 결과를 아직 확인하지 못했습니다. 기록·목표·참여 목록을 새로고침해 결과를 먼저 확인하고 같은 요청을 반복하지 마세요.",
    approval_pending: "참여 요청을 보냈습니다. 관리자가 승인하면 열 수 있습니다.",
    household_updated: "가계부 이름을 변경했습니다.",
    household_deleted: "가계부와 모든 기록을 삭제했습니다. 연결된 단톡방도 해제되어 이후 입력은 저장되지 않습니다.",
    household_deleted_import_cleanup_pending: "가계부와 거래 기록을 삭제했지만 일부 가져오기 상태의 정리를 확인하지 못했습니다. 거래를 다시 가져오지 말고 고객지원에 정리 여부를 확인해 주세요.",
    // V22.9.154 재검토 #6·#8: 삭제는 끝났는데 뒤따르는 정리(화면 기억·본인 확인·권한·채팅방 연결 표시 줄 등) 가운데 지우지 못한 것이 남았다.
    // 운영 사건(household_cleanup_pending)에 가계부 번호를 남겨 운영자가 관리 화면의 ‘남은 줄 정리’ 로 다시 지운다.
    household_deleted_cleanup_pending: "가계부와 모든 기록을 삭제했습니다. 다만 일부 정리 항목(화면 설정·채팅방 연결 표시 등)을 지우지 못해 운영 기록에 남겼습니다. 다시 삭제하지 않아도 되며, 궁금한 점은 고객지원에 알려 주세요.",
    household_import_pending: "이전에 시작한 가져오기의 저장 결과를 확인하지 못해 가계부 삭제를 중단했습니다. 원래 미리보기와 기록을 보관하고 저장 결과를 먼저 확인해 주세요.",
    household_import_busy: "다른 가져오기를 처리하고 있어 가계부를 삭제하지 않았습니다. 처리가 끝난 뒤 저장 결과를 확인하고 다시 시도해 주세요.",
    household_left: "가계부에서 나왔습니다. 기존 기록은 정산·감사를 위해 지출 당시 이름과 함께 유지됩니다.",
    backup_login_saved: "내 계정 로그인 비밀번호를 안전하게 변경했습니다.",
    household_name_invalid: "가계부 이름은 의미 있는 2~40자로 입력하세요.",
    display_name_required: "이 가계부에서 사용할 내 이름을 입력하세요.",
    personal_password_invalid: "내 계정 로그인 비밀번호가 맞지 않습니다. 다시 확인하거나 계정·보안에서 변경하세요.",
    personal_password_short: "내 계정 로그인 비밀번호는 8자리 이상으로 입력하세요.",
    personal_password_mismatch: "내 계정 로그인 비밀번호 확인이 일치하지 않습니다.",
    account_reauth_required: "영구 삭제 전에 내 계정으로 본인 확인을 완료하세요.",
    kakao_reauth_verified: "카카오 계정 본인 확인을 완료했습니다. 5분 안에 삭제 확인을 마치세요.",
    kakao_reauth_cancelled: "카카오 계정 본인 확인을 취소했습니다. 가계부는 변경되지 않았습니다.",
    kakao_reauth_failed: "카카오 계정 본인 확인을 완료하지 못했습니다. 가계부는 변경되지 않았습니다.",
    kakao_reauth_account_mismatch: "현재 가계부 계정과 다른 카카오 계정입니다. 원래 연결한 카카오 계정으로 다시 확인하세요.",
    kakao_reauth_unavailable: "카카오 본인 확인을 사용할 수 없습니다. 계정·보안에서 로그인 비밀번호를 설정한 뒤 확인하세요.",
    // V22.9.126 FC-15: 비밀번호 재확인이 시도 제한에 막혔거나(15분 창) 제한 기능에 닿지 못했을 때. 예전에는 둘 다 ‘비밀번호가 맞지 않습니다’ 였다.
    password_reauth_limited: "본인 확인 시도가 많아 잠시 막혔습니다. 15분쯤 뒤 다시 시도해 주세요. 가계부는 바뀌지 않았습니다.",
    password_reauth_unavailable: "본인 확인을 지금 하지 못했습니다. 잠시 후 다시 시도해 주세요. 가계부는 바뀌지 않았습니다.",
    // V22.9.126 FC-15: 로그인·가입은 됐고 초대 참여만 안 된 경우. 예전에는 문장을 주소에 실어 보내 표에 없는 값의 일반 오류 문장이 보였다.
    // 로그인 쪽은 가입의 signup_created_invite_missing 처럼 안내(msg)로 보인다.
    login_invite_code_not_found: "로그인은 완료되었습니다. 입력한 초대코드는 찾지 못했습니다. 영문·숫자를 다시 확인한 뒤 ‘초대코드로 참여’ 에서 다시 입력해 주세요.",
    signup_invite_join_failed: "계정은 생성되었지만 초대 참여를 완료하지 못했습니다. 가계부 전환·추가에서 다시 참여해 주세요.",
    household_manage_not_allowed: "이 가계부의 설정을 변경할 권한이 없습니다.",
    // V22.9.76 감사 D-27: 역할 조회 실패를 '권한 없음'과 구분한다. 참여자 화면(/my/members)·운영 화면도 이 표를 쓴다.
    household_role_check_failed: "권한을 확인하지 못해 아무것도 바꾸지 않았습니다. 잠시 후 다시 시도해 주세요.",
    member_manage_not_allowed: "참여자를 바꿀 권한이 없습니다. 가계부 소유자나 관리자에게 요청해 주세요.",
    member_role_save_failed: "참여자 권한을 저장하지 못했습니다. 기존 권한은 유지됩니다. 잠시 후 다시 시도하세요.",
    member_role_rule_rejected: "현재 데이터베이스 역할 규칙에서 선택한 권한을 저장할 수 없습니다. 기존 권한은 유지됩니다.",
    member_remove_failed: "참여자 목록을 확인하지 못해 내보내지 않았습니다. 잠시 후 다시 시도하세요.",
    member_alias_save_failed: "참여자 이름을 저장하지 못했습니다. 기존 이름은 그대로입니다. 잠시 후 다시 시도하세요.",
    household_update_failed: "가계부 이름을 저장하지 못했습니다. 기존 이름은 유지됩니다.",
    household_delete_owner_only: "가계부 영구 삭제는 소유자만 할 수 있습니다.",
    household_delete_name_mismatch: "확인용 가계부 이름이 현재 이름과 일치하지 않습니다.",
    household_delete_ack_required: "참여자와 모든 기록이 삭제된다는 확인이 필요합니다.",
    household_delete_failed: "가계부 삭제를 완료하지 못했습니다. 데이터는 임의로 숨기지 않았습니다.",
    // V22.9.76 감사 G-2: 연결된 단톡방이 아주 많으면 한 요청의 저장소 호출 한도(50회) 안에 끝낼 수 없어 시작하지 않는다.
    household_delete_too_large: "연결된 단톡방이나 정리할 항목이 많아 한 번에 삭제할 수 없습니다. 아무것도 지우지 않았습니다. 운영자에게 알려 주시면 정리를 도와드릴게요.",
    // V22.9.154 재검토 #27: 시작하지 않은 까닭을 가른다 — 위는 이 요청의 호출 몫, 아래 둘은 한 번에 읽을 수 있는 줄 수(참여자·첫 기록 표식 1,000줄)와
    // 지울 범위(이어진 단톡방·가져오기 기록 1,000개)다. 셋 모두 아무것도 지우지 않았다.
    household_delete_rows_too_many: "참여자나 첫 기록 표식이 1,000개를 넘어 한 번에 삭제할 수 없습니다. 아무것도 지우지 않았습니다. 운영자에게 알려 주시면 정리를 도와드릴게요.",
    household_delete_scope_too_large: "연결된 단톡방이나 가져오기 기록이 1,000개를 넘어 한 번에 삭제할 수 없습니다. 아무것도 지우지 않았습니다. 운영자에게 알려 주시면 정리를 도와드릴게요.",
    household_leave_owner_blocked: "소유자는 바로 나갈 수 없습니다. 참여자·초대 화면에서 다른 참여자에게 소유자를 양도한 뒤 나가거나, 가계부를 삭제해 주세요.",
    // V22.9.115: 소유자 양도(참여자·초대 화면 POST /my/household/transfer-owner).
    owner_transferred: "소유자를 양도했습니다. 나는 이제 이 가계부의 관리자입니다.",
    owner_transfer_not_owner: "소유자 양도는 가계부 소유자만 할 수 있습니다.",
    owner_transfer_target_invalid: "양도할 참여자를 찾지 못했거나 관리자·구성원이 아닙니다. 승인 대기·조회 전용·이용 제한인 참여자는 먼저 권한을 바꿔 주세요.",
    owner_transfer_self: "나 자신에게는 소유자를 양도할 수 없습니다.",
    owner_transfer_partial: "상대를 소유자로 올렸지만 내 권한을 관리자로 바꾸지 못해 소유자가 둘인 상태입니다. 같은 참여자에게 ‘소유자 양도’를 한 번 더 누르면 내 권한만 관리자로 바뀝니다.",
    owner_transfer_failed: "소유자를 양도하지 못했습니다. 권한은 그대로입니다. 잠시 후 다시 시도하세요.",
    // V22.9.126 FC-9: 양도도 가계부 삭제처럼 내 계정 본인 확인(로그인 비밀번호 또는 카카오 본인 확인)을 받는다.
    owner_transfer_reauth_required: "소유자 양도 전에 내 계정으로 본인 확인을 완료하세요. 권한은 그대로입니다.",
    kakao_reauth_verified_transfer: "카카오 계정 본인 확인을 완료했습니다. 5분 안에 소유자 양도를 마치세요.",
    household_leave_not_member: "현재 이 가계부의 참여자가 아닙니다.",
    household_leave_ack_required: "가계부에서 나가기 전 확인 항목에 동의해 주세요.",
    household_leave_failed: "가계부에서 나오지 못했습니다. 참여 상태는 그대로 유지됩니다.",
    household_create_failed: "가계부를 만들지 못했습니다. 같은 버튼을 반복해서 누르지 말고 잠시 후 다시 시도하세요.",
    household_create_busy: "같은 이름의 가계부를 다른 곳에서 만드는 중입니다. 잠시 후 다시 시도하면 기존 가계부가 선택됩니다.",
    join_request_cancelled: "참여 요청을 취소했습니다. 다시 참여하려면 초대코드를 다시 입력하세요.",
    join_cancel_failed: "참여 요청을 취소하지 못했습니다. 승인 대기 상태는 그대로입니다.",
    // V22.9.43: 참여자 화면의 구성원 권한(기록만/기록·수정) 저장 결과.
    member_policy_saved: "구성원 권한을 저장했습니다. 새로 참여하는 사람과 기존 구성원 모두에게 바로 적용됩니다.",
    member_policy_owner_only: "구성원 권한은 가계부 소유자만 바꿀 수 있습니다.",
    member_policy_failed: "구성원 권한을 저장하지 못했습니다. 기존 권한은 그대로입니다. 잠시 후 다시 시도하세요.",
  };
  // V22.9.76 감사 C-3: 표에 직접 적은 코드만 찾는다(?msg=constructor 가 /my/members 에 함수 본문을 보였다).
  const key = String(code || "");
  // V22.9.154: 카카오톡 본인 확인(auth/room-reauth.js)의 안내는 그 모듈의 표에서 찾는다(세 화면이 같은 문장).
  return (Object.hasOwn(map, key) && map[key]) || roomReauthMessageTextV229154(key) || formatMessageText(code || "");
}

async function handleMyHouseholdsPage(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const user = await fetchUserById(env, userId);
  if (!user) return handleMyLogout();
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const households = await fetchUserHouseholds(env, userId);
  const requestedId = String(url.searchParams.get("manage") || url.searchParams.get("household_id") || "").trim();
  const selected = requestedId
    ? households.find((h) => String(h.id) === requestedId) || null
    : households.find((h) => canReadMyHousehold(h.role)) || households[0] || null;
  const msg = url.searchParams.get("msg") || "";
  const err = url.searchParams.get("err") || "";
  const step = url.searchParams.get("step") || "";
  const preset = householdTemplatePreset(url.searchParams.get("template") || "");
  const identityLookup = {};
  // V22.9.154(Codex 검토 P2): 이 화면의 로그인 수단 판정(비밀번호·카카오 로그인·카카오톡 본인 확인)은 전역 식별 링크 표를 한 번만 읽는다.
  const identityLinksV229154 = identityLinksLoaderV229154(env, user?.id);
  const [hasLocalLogin, hasKakaoLogin, selectedMembers] = await Promise.all([
    hasBackupLoginIdentity(env, user, identityLookup, { identityLinks: identityLinksV229154 }),
    hasKakaoLoginIdentity(env, user, identityLookup, { identityLinks: identityLinksV229154 }),
    selected?.id ? fetchHouseholdMembers(env, selected.id) : Promise.resolve([]),
  ]);
  const kakaoReauthVerified = selected?.id && selected.role === "owner"
    ? await verifyHouseholdDeleteReauth(request, env, userId, selected.id)
    : false;
  const qsFor = (h) => `month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(h.id)}`;
  const cards = households.map((h) => {
    const active = selected?.id === h.id;
    const readable = canReadMyHousehold(h.role);
    const manageable = canManageMyHousehold(h.role);
    const status = h.role === "pending" ? "승인 대기" : h.role === "blocked" ? "이용 제한" : userHouseholdRoleLabel(h.role || "member");
    // V22.9.37 감사 H15: 승인 대기 중인 사람은 자기 참여 요청을 거둘 수 있다(내 pending 행만 지운다).
    const cancelJoin = h.role === "pending"
      ? `<form method="post" action="/my/household/leave" class="cancelJoin" onsubmit="return confirm('이 가계부 참여 요청을 취소할까요? 다시 참여하려면 초대코드를 다시 입력해야 합니다.')"><input type="hidden" name="household_id" value="${escapeHtml(h.id)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="cancel_pending" value="1"/><button class="cancelJoinButton" type="submit">참여 요청 취소</button></form>`
      : "";
    const actions = readable
      ? `<a class="primary" href="/app?${qsFor(h)}">열기</a><a href="/my/households?${qsFor(h)}&manage=${encodeURIComponent(h.id)}#manage">옵션</a>${manageable ? `<a href="/my/members?${qsFor(h)}">멤버</a>` : ""}`
      : `<a href="/my?household_id=${encodeURIComponent(h.id)}">상태 확인</a>${cancelJoin}`;
    const invite = manageable && h.invite_code
      ? `<details class="inviteFold"><summary>초대코드 보기</summary><div><code>가계부 참여 <b>${escapeHtml(h.invite_code)}</b></code><button type="button" data-copy="가계부 참여 ${escapeHtml(h.invite_code)}">복사</button></div></details>`
      : "";
    // V22.9.118 U-1a: 고른 카드의 인라인 색(!important)은 셸 다크 규칙보다 앞서 다크에서도 밝은 민트 바탕에 밝은 글씨(1.10:1)였다.
    // 색은 변수로 받고(라이트는 기본값이라 모양 그대로) 다크에서만 아래 <style> 이 변수를 다크 토큰으로 바꾼다.
    return `<article class="hhCard ${active ? "active" : ""}"${active ? ' style="background:var(--abHhActiveBg,#f0fdfa)!important;border-color:var(--abHhActiveLine,#0f766e)!important;box-shadow:inset 0 0 0 2px var(--abHhActiveLine,#0f766e)!important"' : ""}><div class="hhMain"><div><b>${escapeHtml(h.name || "가계부")}</b><span>${escapeHtml(status)} · ${escapeHtml(formatDateKorean(h.joined_at || h.created_at || ""))}</span></div>${active ? `<em>선택됨</em>` : ""}</div><div class="hhActions">${actions}</div>${invite}</article>`;
  }).join("") || `<div class="empty">아직 가계부가 없습니다. 아래 1단계부터 시작하세요.</div>`;

  const inviteStage = step === "invite" && selected && canManageMyHousehold(selected.role)
    ? `<section class="inviteStage"><span class="stepBadge">3단계 · 초대</span><h2>${escapeHtml(selected.name)} 생성 완료</h2><p>가계부가 준비됐습니다. 이 가계부에는 별도 비밀번호가 없으며, 참여자는 아래 초대코드와 자기 계정으로 들어옵니다.</p><div class="inviteCode">가계부 참여 <b>${escapeHtml(selected.invite_code || "")}</b></div><div class="stageActions"><button type="button" data-copy="가계부 참여 ${escapeHtml(selected.invite_code || "")}">초대 문구 복사</button><a href="/my/members?${qsFor(selected)}">참여자 관리</a><a href="/app?${qsFor(selected)}">홈으로</a></div><p class="exitGuide">지금 초대하지 않아도 가계부 옵션에서 언제든 다시 확인할 수 있습니다.</p></section>`
    : "";

  const securityReturn = `/my/households?month=${encodeURIComponent(month)}${selected?.id ? `&household_id=${encodeURIComponent(selected.id)}&manage=${encodeURIComponent(selected.id)}#manage` : ""}`;
  const loginMethodLabel = hasKakaoLogin && hasLocalLogin ? "카카오 로그인 + 계정 로그인 비밀번호" : hasKakaoLogin ? "카카오 로그인" : hasLocalLogin ? "계정 로그인 비밀번호" : "추가 로그인 수단 미설정";
  const accountSecurityCard = `<section class="accountSecurity"><div><b>가계부 비밀번호는 없습니다</b><span>현재 내 계정 접속 방식: ${escapeHtml(loginMethodLabel)}. 계정 보안은 모든 가계부에 공통으로 적용됩니다.</span></div><a href="/my/backup-login?return_to=${encodeURIComponent(securityReturn)}">내 계정·보안</a></section>`;

  const leaveForm = selected && selected.role !== "owner"
    ? `<form method="post" action="/my/household/leave" class="dangerZone" onsubmit="return confirm('이 가계부에서 나갈까요? 기존 기록은 지출자 정보와 함께 유지됩니다.')"><input type="hidden" name="household_id" value="${escapeHtml(selected.id)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><h3>가계부에서 나가기</h3><p>현재 로그인한 내 계정의 참여 권한만 해제됩니다. 별도 가계부 비밀번호는 필요하지 않으며, 이미 남긴 기록은 공동 정산과 변경 이력을 위해 삭제되지 않습니다.</p><label class="check"><input name="understand_history" type="checkbox" value="1" required/> 기존 기록은 지출 당시 참여자 기록으로 유지됨을 이해했습니다.</label><button class="danger" type="submit">이 가계부에서 나가기</button></form>`
    : "";

  const deleteBack = selected?.id ? `/my/households?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(selected.id)}&manage=${encodeURIComponent(selected.id)}#manage` : "/my/households";
  const kakaoReauthUrl = selected?.id ? `/auth/kakao/start?reauth=household-delete&household_id=${encodeURIComponent(selected.id)}&return_to=${encodeURIComponent(deleteBack)}` : "";
  const kakaoReauthButton = hasKakaoLogin && kakaoReauthUrl ? `<a class="reauthButton" href="${escapeHtml(kakaoReauthUrl)}">카카오 계정으로 본인 확인</a>` : "";
  const deleteFields = selected ? `<input type="hidden" name="household_id" value="${escapeHtml(selected.id)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><h3>가계부 영구 삭제</h3><p>먼저 <a href="/my/backup?${qsFor(selected)}">CSV 백업</a>을 권장합니다. 삭제하면 참여자·기록·설정·단톡방 연결이 함께 제거되며 복구할 수 없습니다.</p><label>가계부 이름을 그대로 입력<input name="confirm_name" placeholder="${escapeHtml(selected.name || "")}" autocomplete="off" required/></label>` : "";
  let ownerDeletePanel = "";
  if (selected?.role === "owner") {
    // V22.9.154(사용자 결정 2026-12-03): 카카오톡 채팅으로 기록하는 계정이면 ‘카카오톡에서 본인 확인’(번호를 받아 단톡방·1:1 에서 보내기)을 둔다.
    // 비밀번호·카카오 로그인이 없는 방 계정(오픈채팅방 소유자 등)에는 이것이 첫 길이다(auth/room-reauth.js). 확인을 마친 칸에는 그리지 않는다.
    const roomReach = {};
    const roomReauthOk = !kakaoReauthVerified && await roomReauthReachableV229154(env, user, roomReach, { identityLinks: identityLinksV229154 });
    const roomStart = (formId = "") => roomReauthStartFormV229154({ purpose: "household-delete", householdId: selected.id, returnTo: deleteBack, formId });
    if (kakaoReauthVerified || hasLocalLogin) {
      // 삭제 폼 안에는 폼을 둘 수 없어, 단추가 폼 밖의 숨긴 시작 폼을 보낸다(form 속성).
      const roomButton = roomReauthOk ? `<div class="orText">또는</div><button class="reauthButton roomReauthButton" type="submit" form="roomReauthDeleteStart">카카오톡에서 본인 확인</button>` : "";
      const verificationField = kakaoReauthVerified
        ? `<div class="reauthOk">${householdReauthViaRoomV229154(request) ? "카카오톡 본인 확인 완료" : "카카오 계정 본인 확인 완료"} · 5분 동안 유효</div>`
        : `<label>내 계정 로그인 비밀번호<input name="access_code" type="password" autocomplete="current-password" required/></label>${kakaoReauthButton ? `<div class="orText">또는</div>${kakaoReauthButton}` : ""}${roomButton}`;
      ownerDeletePanel = `<form method="post" action="/my/household/delete" class="dangerZone" onsubmit="return confirm('이 가계부의 모든 기록과 설정을 영구 삭제할까요?')">${deleteFields}${verificationField}<label class="check"><input name="understand_members" type="checkbox" value="1" required/> 참여자 ${numberWithCommas(selectedMembers.length)}명과 모든 기록이 삭제됨을 이해했습니다.</label><button type="submit">이 가계부 영구 삭제</button></form>${roomButton ? roomStart("roomReauthDeleteStart") : ""}`;
    } else if (hasKakaoLogin) {
      ownerDeletePanel = `<div class="dangerZone"><h3>가계부 영구 삭제</h3><p>가계부 비밀번호를 요구하지 않습니다. 먼저 이 계정에 연결된 카카오 계정으로 본인 확인을 완료하세요. 확인 후 삭제 입력란이 열립니다.</p>${kakaoReauthButton}${roomReauthOk ? `<div class="orText">또는</div>${roomStart()}` : ""}</div>`;
    } else if (identityLookup.unavailable || roomReach.unavailable) {
      // V22.9.126 FC-9 3차: 로그인 수단을 읽지 못했으면 비밀번호가 있을 수도 있는 소유자에게 아래 웹 연결 코드 길을 그리지 않는다.
      // V22.9.154: 카카오톡 본인 확인보다 먼저다 — 읽기 실패 때는 양도 칸과 같이 새로고침 한 줄(두 칸이 같은 수단).
      ownerDeletePanel = `<div class="dangerZone"><h3>가계부 영구 삭제</h3><p>로그인 수단을 지금 확인하지 못했어요. 잠시 후 이 화면을 새로고침해 주세요.</p></div>`;
    } else if (roomReauthOk) {
      // Codex 검토(P2): 확인하는 것은 보낸 사람의 카카오톡 계정이다(같은 계정으로 기록하는 방이면 어느 방이든) — 안내도 그 사실대로.
      ownerDeletePanel = `<div class="dangerZone"><h3>가계부 영구 삭제</h3><p>먼저 본인 확인을 해요. 아래 단추를 누르면 6자리 번호가 나와요. 이 계정으로 기록하는 카카오톡 채팅방에서 ‘@말해가계부 본인확인 번호’ 를 보내고 돌아와 확인을 누르면 삭제 입력란이 열려요. ${escapeHtml(roomReauthOpenChatNoteV229154())} 가계부 비밀번호는 없어요.</p>${roomStart()}</div>`;
    } else {
      // V22.9.126 FC-9 3차: 채팅만 쓰는 소유자의 예전 안내(내 계정·보안 열기)는 본인 확인 표가 없어 막다른 길이었다. 양도 칸과 같은 길로 보낸다 —
      // 웹 연결 코드(5분 본인 확인) → 내 계정·보안에서 첫 비밀번호 저장 → 이 삭제 칸으로 돌아와 그 비밀번호로 삭제.
      const deleteClaimUrl = `/my/kakao-claim?auto=0&return_to=${encodeURIComponent(`/my/backup-login?return_to=${encodeURIComponent(deleteBack)}`)}#kakao-claim-start`;
      ownerDeletePanel = `<div class="dangerZone"><h3>가계부 영구 삭제</h3><p>가계부를 영구 삭제하려면 내 계정 로그인 비밀번호가 필요해요. 카카오 1:1 채팅에서 ‘웹 가계부 열기’를 보내 웹 연결 코드를 받은 뒤, 아래 ‘웹 연결 코드 넣기’에서 코드를 붙여 넣으세요. 이어서 열리는 ‘내 계정·보안’에서 5분 안에 로그인 이름과 비밀번호를 저장하면 이 화면으로 돌아와 그 비밀번호로 삭제할 수 있어요. ${firstPasswordConsequenceTextV229131(env)}</p><a class="reauthButton" href="${escapeHtml(deleteClaimUrl)}">웹 연결 코드 넣기</a></div>`;
    }
  }

  // V22.9.79 V44 F-6: 참여자·초대·수입·예산·단톡방 연결은 소유자·관리자만 열 수 있어(403) 구성원·조회 전용에게는 그리지 않고, 볼 수 있는 예산 현황으로 바꿔 둔다.
  const selectedManage = selected && canReadMyHousehold(selected.role) ? `
    <section class="card manageCard" id="manage">
      <div class="sectionHead"><div><span class="eyebrow">가계부별 옵션</span><h2>${escapeHtml(selected.name)}</h2><p>${escapeHtml(userHouseholdRoleLabel(selected.role || "member"))} · 참여자 ${numberWithCommas(selectedMembers.filter((m) => m.role !== "blocked").length)}명</p></div><a class="closeLink" href="/my/households?month=${encodeURIComponent(month)}">목록만 보기</a></div>
      <div class="optionGrid">${canManageMyHousehold(selected.role) ? `<a href="/my/members?${qsFor(selected)}"><b>참여자·초대</b><span>초대코드와 멤버 확인</span></a><a href="/budgets?${qsFor(selected)}"><b>수입·예산</b><span>분류별 합계 설정</span></a>` : `<a href="/budgets?${qsFor(selected)}"><b>예산 현황</b><span>이번 달 예산 보기</span></a>`}<a href="/my/backup?${qsFor(selected)}"><b>백업·가져오기</b><span>삭제 전 CSV 보관</span></a>${canManageMyHousehold(selected.role) ? `<a href="/my/groups?${qsFor(selected)}"><b>단톡방 연결</b><span>가계부별 연결 확인</span></a>` : ""}<a href="/app?${qsFor(selected)}"><b>가계부 열기</b><span>홈과 기록으로 이동</span></a></div>
      ${canManageMyHousehold(selected.role) ? `<div class="manageGrid"><form method="post" action="/my/household/update" class="settingsForm"><input type="hidden" name="household_id" value="${escapeHtml(selected.id)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><h3>가계부 이름 변경</h3><label>새 이름<input name="household_name" value="${escapeHtml(selected.name || "")}" minlength="2" maxlength="40" required/></label><button type="submit">이름 저장</button></form>${ownerDeletePanel}</div>` : `<div class="readOnlyNote">이름·멤버·삭제 관리는 가계부 소유자 또는 관리자만 할 수 있습니다.</div>`}
      ${leaveForm}
    </section>` : "";

  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 가계부 전환·관리</title><style>${myNavCss()}*,*:before,*:after{box-sizing:border-box}html,body{max-width:100%;overflow-x:hidden}body{margin:0;background:#f6f7fb;color:#101828;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1120px;margin:0 auto;padding:16px 16px 120px}.hero,.card,.inviteStage,.accountSecurity{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:20px;margin:12px 0;box-shadow:0 12px 30px rgba(15,23,42,.055)}.hero h1{margin:0 0 7px;font-size:25px}.hero p,.muted,.inlineHelp,.sectionHead p{color:#5f6b7a;line-height:1.6}.flow{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.flow span,.stepBadge,.eyebrow{display:inline-flex;border-radius:999px;background:#fff7cc;color:#5c4700;padding:6px 10px;font-size:12px;font-weight:500}.ok,.error{border-radius:14px;padding:11px;margin:10px 0;line-height:1.55}.ok{background:#ecfdf5;color:#166534;border:1px solid #bbf7d0}.error{background:#fef2f2;color:#b91c1c;border:1px solid #fecaca}.createJoin{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(280px,.8fr);gap:12px}.field{display:grid;gap:8px;margin:12px 0}.field label,.settingsForm label,.dangerZone label{display:grid;gap:8px;font-size:13px;font-weight:1000;color:#475467}.field small{font-weight:700;color:#667085}.field input,.settingsForm input,.dangerZone input{width:100%;height:48px;border:1px solid #d0d5dd;border-radius:14px;padding:0 13px;font:inherit;background:#fff}.primaryButton,button,.hhActions a,.stageActions a,.stageActions button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;border:0;border-radius:13px;background:#111827;color:#fff!important;text-decoration:none;font-weight:700;padding:0 12px;cursor:pointer}.primaryButton{width:100%}.inlineHelp a,.dangerZone a{color:#1d4ed8;font-weight:600}.list{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px}.hhCard{background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:14px;display:grid;gap:10px;min-width:0}.hhCard.active{border-color:#0f766e;box-shadow:0 0 0 3px rgba(15,118,110,.1);background:#f0fdfa}.hhMain{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}.hhMain b{display:block;font-size:18px;word-break:break-word}.hhMain span{display:block;color:#667085;font-size:12px;margin-top:4px}.hhMain em{font-style:normal;background:#ccfbf1;color:#115e59;border-radius:999px;padding:4px 8px;font-size:11px;font-weight:500;white-space:nowrap}.hhActions{display:flex;gap:8px;flex-wrap:wrap}.hhActions a{background:#eef2f7;color:#191f28!important;min-height:39px}.hhActions a.primary{background:#111827;color:#fff!important}.hhActions .cancelJoin{display:contents}.hhActions .cancelJoinButton{background:#fee2e2;color:#991b1b!important;min-height:39px}.inviteFold{border-top:1px solid #edf0f4;padding-top:8px}.inviteFold summary{cursor:pointer;font-weight:700;color:#475467}.inviteFold div{display:flex;gap:8px;align-items:center;margin-top:8px}.inviteFold code,.inviteCode{background:#fff7cc;border:1px solid #fde68a;border-radius:13px;padding:12px;font-family:inherit;font-size:14px;font-weight:400;color:#854d0e;word-break:keep-all}.inviteFold code b,.inviteCode b{display:inline-block;font-family:ui-monospace,"SFMono-Regular",Menlo,Consolas,"Liberation Mono",monospace;font-size:20px;line-height:1.2;font-weight:700;letter-spacing:.16em;color:#191f28;background:#fff;border:1px dashed #e4c45a;border-radius:10px;padding:4px 10px 4px 12px;margin-left:4px;overflow-wrap:anywhere}.inviteFold button{min-height:38px}.inviteStage{border-color:#fde68a;background:linear-gradient(180deg,#fffef5,#fff)}.inviteStage h2{margin:11px 0 4px}.stageActions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.stageActions a{background:#eef2f7;color:#111827!important}.exitGuide{color:#667085;font-size:13px}.sectionHead{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}.sectionHead h2{margin:8px 0 0}.closeLink{color:#475467;font-weight:600}.optionGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:14px 0}.optionGrid a{display:block;text-decoration:none;color:#101828;background:#f8fafc;border:1px solid #e5e7eb;border-radius:16px;padding:12px;min-width:0}.optionGrid b,.optionGrid span{display:block}.optionGrid span{color:#5f6b7a;font-size:12px;margin-top:4px;line-height:1.45}.manageGrid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.settingsForm,.dangerZone{border:1px solid #e5e7eb;border-radius:18px;padding:14px}.settingsForm h3,.dangerZone h3{margin:0 0 10px}.dangerZone{background:#fff7f7;border-color:#fecaca}.dangerZone button{background:#b91c1c;width:100%;margin-top:10px}.dangerZone p{color:#991b1b;font-size:13px;line-height:1.55}.dangerZone .check{grid-template-columns:auto 1fr;align-items:start}.dangerZone .check input{width:20px;height:20px}.accountSecurity{display:flex;align-items:center;justify-content:space-between;gap:14px}.accountSecurity b,.accountSecurity span{display:block}.accountSecurity span{color:#5f6b7a;font-size:13px;line-height:1.55;margin-top:4px}.accountSecurity>a,.reauthButton{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border-radius:13px;background:#eef2ff;color:#3730a3!important;text-decoration:none;font-weight:600;padding:0 12px}.dangerZone .reauthButton{background:#eef2ff;width:100%;margin-top:0;border:0}.roomReauthStart{margin:0}.reauthOk{background:#ecfdf5;border:1px solid #a7f3d0;color:#166534;border-radius:13px;padding:11px;margin:10px 0;font-weight:900}.orText{text-align:center;color:#667085;font-size:12px;font-weight:900;margin:8px 0}.readOnlyNote,.empty{background:#f8fafc;border:1px dashed #cbd5e1;border-radius:16px;padding:14px;color:#667085}@media(max-width:760px){.wrap{padding:10px 10px 128px}.createJoin,.manageGrid{grid-template-columns:1fr}.list{grid-template-columns:1fr}.optionGrid{grid-template-columns:1fr 1fr}.hero,.card,.inviteStage{border-radius:19px;padding:16px}.hero h1{font-size:22px}.field input,.settingsForm input,.dangerZone input{font-size:16px}.sectionHead{display:block}.closeLink{display:inline-block;margin-top:8px}.stageActions>*{width:100%}.accountSecurity{display:grid}.accountSecurity>a,.reauthButton{width:100%}}@media(max-width:390px){.optionGrid{grid-template-columns:1fr}}html[data-ab-resolved-theme="dark"] .hhCard.active{--abHhActiveBg:var(--ab12-accent-soft,#1d2c42);--abHhActiveLine:var(--ab12-accent,#93c5fd)}html[data-ab-resolved-theme="dark"] :is(.inviteFold code b,.inviteCode b){background:var(--ab12-surface,#1e2026);color:var(--ab12-warn-text,#fcd34d);border-color:var(--ab12-warn-line,#765b26)}</style></head><body>${renderUnifiedNav("my-households", { month, householdId: selected?.id || "", householdName: householdChoiceLabelV229118(selected, households) || selected?.name || "", role: String(selected?.role || "") })}<main class="wrap"><section class="hero"><h1>가계부 전환·관리</h1><p>가계부마다 이름·참여자·초대코드·단톡방·백업·예산을 따로 관리합니다. 가계부 자체에는 비밀번호가 없고, 로그인 보안은 내 계정에 한 번만 설정합니다.</p><div class="flow"><span>1 이름 입력</span><span>2 가계부 생성</span><span>3 초대·단톡방 연결</span></div></section>${msg ? `<div class="ok">${escapeHtml(householdPageMessage(msg))}</div>` : ""}${err ? `<div class="error">${escapeHtml(householdPageMessage(err))}</div>` : ""}${accountSecurityCard}${inviteStage}<section class="createJoin"><div class="card" id="create"><span class="eyebrow">1단계 · 이름</span><h2>${preset ? `${escapeHtml(preset.label)} 템플릿으로 만들기` : "새 가계부 만들기"}</h2><p class="muted">가계부 이름과 이 가계부에서 보일 내 이름만 확인하면 됩니다. 비밀번호를 새로 만들거나 다시 입력하지 않습니다.</p><form method="post" action="/my/create"><input type="hidden" name="template" value="${escapeHtml(url.searchParams.get("template") || "")}"/><div class="field"><label>가계부 이름</label><input name="household_name" value="${escapeHtml(url.searchParams.get("household_name") ?? preset?.name ?? "")}" placeholder="예: 우리집 생활비, 제주 여행 경비" minlength="2" maxlength="40" required/></div><div class="field"><label>이 가계부에서 보일 내 이름</label><input name="display_name" value="${escapeHtml(user.nickname || "카카오사용자")}" autocomplete="nickname" maxlength="40" required/></div><button class="primaryButton" type="submit">가계부 만들기</button></form></div><div class="card"><span class="eyebrow">이미 초대받았나요?</span><h2>초대코드로 참여</h2><p class="muted">받은 코드를 입력하면 참여 요청이 접수됩니다. 승인 대기 중에는 같은 코드를 반복 입력할 필요가 없습니다.</p><form method="post" action="/my/join"><input type="hidden" name="return_to" value="/my/households"/><div class="field"><label>초대코드</label><input name="invite_code" placeholder="예: ABCD1234" autocomplete="off" required/></div><button class="primaryButton" type="submit">참여 요청 보내기</button></form></div>${households.length ? "" : kakaoRecordHintCardV22994()}</section><section class="card"><h2>내 가계부 ${numberWithCommas(households.length)}개</h2><p class="muted">카드를 열지 않아도 핵심 작업을 바로 선택할 수 있습니다.</p><div class="list">${cards}</div></section>${selectedManage}</main><script>(function(){document.querySelectorAll('[data-copy]').forEach(function(button){button.addEventListener('click',function(){var text=button.getAttribute('data-copy')||'';var done=function(){button.textContent='복사됨';setTimeout(function(){button.textContent='복사';},1400)};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(done).catch(function(){window.prompt('복사하세요',text)});}else{window.prompt('복사하세요',text);}});});})();</script></body></html>`);
}

async function handleMyHouseholdsPageLegacyV2264(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const user = await fetchUserById(env, userId);
  if (!user) return handleMyLogout();
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const households = await fetchUserHouseholds(env, userId);
  const requestedId = String(url.searchParams.get("household_id") || "").trim();
  const selected = requestedId
    ? households.find((h) => String(h.id) === requestedId) || null
    : households.find((h) => canReadMyHousehold(h.role)) || households[0] || null;
  const msg = url.searchParams.get("msg") || "";
  const err = url.searchParams.get("err") || "";
  const rows = households.map((h) => {
    const active = selected?.id === h.id;
    const readable = canReadMyHousehold(h.role);
    const manageable = canManageMyHousehold(h.role);
    const invite = manageable && h.invite_code ? `가계부 참여 ${h.invite_code}` : h.role === "pending" ? "관리자 승인 후 열 수 있습니다." : h.role === "blocked" ? "관리자에게 이용 제한 해제를 요청하세요." : "초대코드는 소유자·관리자만 확인할 수 있습니다.";
    const actions = readable ? `<a href="/app?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(h.id)}">열기</a><a class="soft" href="/my/households?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(h.id)}">선택</a>` : `<a class="soft" href="/my?household_id=${encodeURIComponent(h.id)}">상태 확인</a>`;
    return `<article class="hhCard ${active ? "active" : ""}"${active ? ' style="background:#f0fdfa!important;border-color:#0f766e!important;box-shadow:inset 0 0 0 2px #0f766e!important"' : ""}><div><b>${escapeHtml(h.name || "가계부")}</b><span>${escapeHtml(userHouseholdRoleLabel(h.role || "member"))} · ${escapeHtml(formatDateKorean(h.joined_at || h.created_at || ""))}</span></div><div class="hhActions">${actions}</div><p class="inviteText">${escapeHtml(invite)}</p></article>`;
  }).join("") || `<div class="empty">아직 참여 중인 가계부가 없습니다. 아래에서 새로 만들거나 초대코드로 참여하세요.</div>`;
  const selectedInvite = canManageMyHousehold(selected?.role) && selected?.invite_code ? `가계부 참여 ${selected.invite_code}` : selected?.role === "pending" ? "참여 승인 대기 중입니다. 관리자가 승인하면 이용할 수 있습니다." : selected?.role === "blocked" ? "이용이 제한된 가계부입니다. 관리자에게 권한을 확인해 주세요." : "초대 문구는 소유자·관리자만 확인할 수 있습니다.";
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 가계부 전환·추가</title><style>*,*:before,*:after{box-sizing:border-box}body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1080px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:26px;padding:20px;margin:12px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0f766e));color:#fff}.hero p{color:#ccfbf1;line-height:1.6}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.list{display:grid;gap:10px}.hhCard{background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:15px;display:grid;gap:9px}.hhCard.active{border-color:#0f766e;box-shadow:0 0 0 3px rgba(15,118,110,.12);background:#f0fdfa}.hhCard b{font-size:18px}.hhCard span,.muted,.inviteText{display:block;color:#64748b;line-height:1.45;font-size:13px}.hhActions{display:flex;gap:8px;flex-wrap:wrap}.hhActions a,.btn,button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border:0;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 12px}.hhActions a.soft,.soft{background:#eef2f7!important;color:#111827!important}.field{display:grid;gap:7px;margin:10px 0}.field label{font-size:12px;color:#475569;font-weight:1000}.field input{height:46px;border:1px solid #d1d5db;border-radius:14px;padding:0 12px;font:inherit;background:#fff}.tip{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:16px;padding:12px;line-height:1.55}.warn{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:16px;padding:12px;line-height:1.55}.ok{background:#ecfdf5;border:1px solid #86efac;color:#166534;border-radius:14px;padding:10px;margin:10px 0}.error{background:#fef2f2;border:1px solid #fecaca;color:#991b1b;border-radius:14px;padding:10px;margin:10px 0}.empty{background:#f8fafc;border:1px dashed #cbd5e1;border-radius:18px;padding:16px;color:#64748b}@media(max-width:760px){.wrap{padding:12px 10px 96px}.hero{border-radius:22px}.grid{grid-template-columns:1fr}.hero h1{font-size:24px}.field input,button,.btn{width:100%;font-size:16px;min-height:46px}}</style></head><body>${renderUnifiedNav("my-households", { month, householdId: selected?.id || "", householdName: householdChoiceLabelV229118(selected, households) || selected?.name || "", role: String(selected?.role || "") })}<main class="wrap"><section class="hero"><h1>가계부 전환·추가</h1><p>우리집, 모임, 여행, 단발성 정산 가계부를 분리해서 운영합니다. 이 화면에서는 내가 참여한 가계부만 보이고, 새 가계부 생성과 초대코드 참여를 바로 할 수 있습니다.</p><p><a class="btn soft" href="/households?month=${encodeURIComponent(month)}${selected?.id ? `&household_id=${encodeURIComponent(selected.id)}` : ""}">참여자 관리</a><a class="btn soft" href="/household-create-join">생성·참여 가이드</a></p></section>${msg ? `<div class="ok">${formatMessage(msg)}</div>` : ""}${err ? `<div class="error">${formatMessage(err)}</div>` : ""}<section class="grid"><div class="card"><h2>새 가계부 만들기</h2><p class="muted">기존 가계부가 있어도 여행/모임/단발성 정산용 가계부를 새로 만들 수 있습니다.</p><form method="post" action="/my/create"><input type="hidden" name="return_to" value="/my/households"/><div class="field"><label>가계부 이름</label><input name="household_name" placeholder="예: 7월 제주여행, 회사 점심모임" required/></div><button type="submit">새 가계부 만들기</button></form></div><div class="card"><h2>초대코드로 참여하기</h2><p class="muted">가족, 모임장, 여행 총무에게 받은 초대코드를 입력하면 해당 가계부에 참여합니다.</p><form method="post" action="/my/join"><input type="hidden" name="return_to" value="/my/households"/><div class="field"><label>초대코드</label><input name="invite_code" placeholder="예: ABCD1234" autocomplete="off" required/></div><button class="soft" type="submit">초대코드로 참여하기</button></form></div></section><section class="card"><h2>내 가계부 목록</h2><div class="list">${rows}</div></section><section class="card"><h2>선택 가계부 초대 문구</h2><div class="tip"><b>${escapeHtml(selected?.name || "선택된 가계부 없음")}</b><br/>${escapeHtml(selectedInvite)}</div><p class="muted">초대 문구를 카카오톡으로 보내면 다른 사용자가 /my에서 로그인 후 초대코드로 참여할 수 있습니다.</p></section><section class="card"><h2>권한 기준</h2><div class="warn">owner/admin은 전체 관리, member는 가계부 기록 수정·삭제(‘기록만’ 정책이면 기록만), viewer는 조회 전용입니다. 참여 후에도 모든 화면은 user household scope로 제한되어 다른 가계부는 보이지 않습니다.</div></section></main></body></html>`);
}

function formatDateKorean(value = "") {
  const v = String(value || "").slice(0, 10);
  return /^20\d{2}-\d{2}-\d{2}$/.test(v) ? v : "참여일 미상";
}

// V22.9.104 L-1: 가계부 만들기 한 덩어리(같은 이름 잠금 → 같은 이름 기존 가계부면 그것 → 없으면 새로 만듦). /my/create 폼과
// 카카오 첫 로그인의 기본 가계부(auth/kakao-oauth.js)가 같은 순서를 쓴다. 새 SQL 없음.
async function createHouseholdForUserV229104(env, userId, name, displayName) {
  return withHouseholdCreateLock(env, userId, name, async (lifecycleOptions) => {
    const existing = await findExistingKakaoHouseholdByNameV2254(env, userId, name);
    if (existing) return { household: existing, existed: true };
    return { household: await createUserHousehold(env, userId, name, displayName, lifecycleOptions), existed: false };
  });
}

async function handleMyCreate(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  let user = await fetchUserById(env, userId);
  if (!user) return handleMyLogout();
  const form = await request.formData();
  const attemptedName = String(form.get("household_name") || "").trim().slice(0,80);
  const name = sanitizeWebHouseholdNameInput(attemptedName);
  const displayName = mergedMarkerFreeName(String(form.get("display_name") || user.nickname || ""), 40);
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  if (!name) return redirectResponse(`/my/households?month=${encodeURIComponent(month)}&err=household_name_invalid&household_name=${encodeURIComponent(attemptedName)}#create`);
  if (!displayName) return redirectResponse(`/my/households?month=${encodeURIComponent(month)}&err=display_name_required#create`);
  try {
    const result = await createHouseholdForUserV229104(env, userId, name, displayName);
    const household = result.household;
    // V22.9.37 감사 H14: 폼의 "이 가계부에서 보일 내 이름"은 새 가계부의 내 이름표(member_aliases)다. 계정 전체 닉네임
    // (users.nickname)과 다른 가계부의 이름표는 바꾸지 않는다. 이름표 저장 실패는 생성 결과를 뒤집지 않는다.
    // V22.9.152: 기본 이름 꼴(‘카카오사용자’·‘구성원 2’ 등)이면 이름표를 저장하지 않는다 — 저장하지 않아도 같은 기본 이름으로 보이고, saveMemberAlias 도 거절한다.
    if (!result.existed && displayName !== String(user.nickname || "") && !isDefaultMemberNameShapeV229152(displayName)) {
      try { await saveMemberAlias(env, household.id, userId, displayName); }
      catch (aliasErr) { rememberOpsEvent({ kind: "household_create_alias_pending", severity: "warn", path: "/my/create", method: "POST", detail: safeError(aliasErr) }); }
    }
    const msg = result.existed ? "household_duplicate_selected" : "created";
    const step = result.existed ? "manage" : "invite";
    return redirectResponse(`/my/households?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(household.id)}&manage=${encodeURIComponent(household.id)}&step=${step}&msg=${msg}#${result.existed ? "manage" : "top"}`);
  } catch (err) {
    // 잠금을 못 잡은 것은 "고장"이 아니라 "지금은 다른 곳에서 만드는 중"이다.
    // 둘을 같은 문구로 묶으면 다시 눌러도 되는 상황인지 알 수 없다.
    const busy = String(err?.message || "") === "household_create_busy";
    rememberOpsEvent({ kind: busy ? "household_create_busy" : "household_create_failed", severity: busy ? "warn" : "error", path: "/my/create", method: "POST", detail: safeError(err) });
    return redirectResponse(`/my/households?month=${encodeURIComponent(month)}&err=${busy ? "household_create_busy" : "household_create_failed"}#create`);
  }
}

async function handleMyCreateLegacyV2264(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const user = await fetchUserById(env, userId);
  const form = await request.formData();
  const rawName = String(form.get("household_name") || "").trim();
  const name = sanitizeWebHouseholdNameInput(rawName);
  if (!name) return redirectResponse(returnLocation(form, "/my/households", { err: "household_name_invalid" }));
  try {
    const result = await withHouseholdCreateLock(env, userId, name, async (lifecycleOptions) => {
      const existing = await findExistingKakaoHouseholdByNameV2254(env, userId, name);
      if (existing) return { household: existing, existed: true };
      return { household: await createUserHousehold(env, userId, name, user?.nickname || "내", lifecycleOptions), existed: false };
    });
    const household = result.household;
    const msg = result.existed ? "household_duplicate_selected" : "created";
    const fallback = `/my/households?household_id=${encodeURIComponent(household.id)}&msg=${msg}`;
    return redirectResponse(returnLocation(form, fallback, { household_id: household.id, msg }));
  } catch (err) {
    const busy = String(err?.message || "") === "household_create_busy";
    rememberOpsEvent({ kind: busy ? "household_create_busy" : "household_create_failed", severity: busy ? "warn" : "error", path: "/my/create", method: "POST", detail: safeError(err) });
    return redirectResponse(returnLocation(form, "/my/households", { err: busy ? "household_create_busy" : "household_create_failed" }));
  }
}

async function handleMyHouseholdUpdate(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const name = sanitizeWebHouseholdNameInput(String(form.get("household_name") || "").trim());
  const back = `/my/households?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}&manage=${encodeURIComponent(householdId)}#manage`;
  if (!householdId || !name) return redirectResponse(addQueryToUrl(back, { err: "household_name_invalid" }));
  let role = "";
  try {
    role = await getHouseholdMemberRoleStrict(env, userId, householdId);
  } catch (err) {
    rememberOpsEvent({ kind: "household_role_check_failed", severity: "warn", path: "/my/household/update", method: "POST", detail: safeError(err) });
    return redirectResponse(addQueryToUrl(back, { err: "household_role_check_failed" }));
  }
  if (!canManageMyHousehold(role)) return redirectResponse(addQueryToUrl(back, { err: "household_manage_not_allowed" }));
  // V22.9.154 재검토 #5: 이름 바꾸기도 삭제·관리 화면 이름 바꾸기와 같은 가계부 잠금(household-settings-rmw:<표준 번호>) 안에서 한다. 관리 화면 삭제는 잠금
  // 안에서 이름을 다시 대 본 뒤 지우는데, 잠금 없이 바꾸는 길이 있으면 그 사이에 이름이 바뀐 가계부를 지울 수 있었다. 잠금 키는 표준 번호다(대문자로 온 번호도 같은 잠금).
  const hid = canonicalHouseholdIdV229154(householdId);
  try {
    await withHouseholdDatabaseLease(env, hid, async ({ assertFresh }) => {
      assertFresh();
      await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(hid)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ name }),
      });
    });
    return redirectResponse(addQueryToUrl(back, { msg: "household_updated" }));
  } catch (err) {
    rememberOpsEvent({ kind: "household_update_failed", severity: "warn", path: "/my/household/update", method: "POST", detail: safeError(err) });
    return redirectResponse(addQueryToUrl(back, { err: "household_update_failed" }));
  }
}

function householdSettingsKeys(householdId = "") {
  const hid = String(householdId || "").trim();
  return [
    categorySettingsKey(hid), categoryKeywordsSettingsKey(hid), paymentAssetsKey(hid), assetHistoryKey(hid),
    reservePlansKey(hid), memberAliasSettingsKey(hid), transactionEditHistoryKey(hid), settlementHistoryKey(hid),
    reportChallengeSettingsKey(hid), goalsKey(hid), freeReportPreferenceKey(hid),
  ];
}

// V22.9.76 감사 G-2: 단톡방 2개 이상에 연결된 가계부를 지우면 저장소 호출이 한 요청 한도(50회)를 넘어, 잠금 해제와
// 방 연결 정리가 빠진 채 "삭제됨"으로 끝났다(방마다 잠금을 다시 잡고 표식·연결 행·옛 연결표를 하나씩 고쳤다).
// 이제 (1) 방 은퇴 표식은 한 번에 쓰고, (2) 방 연결 행은 이미 잡은 방 잠금 안에서 한 번에 지우고, 옛 연결표도 한 번만
// 고친다. (3) 남은 호출 수가 모자라면 잠금을 하나도 잡기 전에 거절하고, 되돌릴 수 없는 삭제 직전에 한 번 더 본다.
// 측정(가짜 저장소, 웹 삭제 요청 전체): 방 0개 28회, 방 n개 35 + 2n회(옛 연결표 정리 포함) — 방 2개 39회, 방 5개 45회
// (이전: 방 0개 29회, 1개 43회, 2개 이상 51회에서 한도 초과). 방과 자동 준비 사용자마다 잠금 잡기·풀기 2회가 든다.
// 잠금을 잡은 뒤 남은 고정 호출은 22회이고, 저장소가 아닌 하위 요청(운영 알림) 몫으로 2회를 더 남긴다.
const HOUSEHOLD_PURGE_FIXED_REQUESTS = 24;

async function markKakaoGroupsRetiredBatch(env, groupKeys = [], assertFresh = () => {}) {
  const keys = [...new Set((groupKeys || []).map(String).filter(Boolean))].sort();
  if (!keys.length) return;
  const rows = [];
  for (const groupKey of keys) {
    const firstKeys = await kakaoGroupFirstKeys(groupKey);
    rows.push({ key: firstKeys.retired, value: JSON.stringify({ version: 1, group_hash: firstKeys.hash }) });
  }
  assertFresh();
  let inserted = null;
  try {
    // 은퇴 표식은 바뀌지 않는 행이다. 이미 있으면 그대로 두고(ignore-duplicates) 없는 것만 넣는다.
    inserted = await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
      method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify(rows),
    });
  } catch (err) {
    if (isDefiniteStorageFailure(err)) throw err;
    inserted = null; // 응답을 잃었으면 아래에서 다시 읽어 확인한다.
  }
  const confirmed = new Set(Array.isArray(inserted) ? inserted.filter((row) => row?.key && row?.value).map((row) => String(row.key)) : []);
  const unconfirmed = rows.map((row) => row.key).filter((key) => !confirmed.has(key));
  if (!unconfirmed.length) return;
  const present = await supabase(env, `/rest/v1/accountbook_settings?key=in.(${unconfirmed.map((key) => encodeURIComponent(`"${key}"`)).join(",")})&select=key,value`, { method: "GET" });
  const seen = new Set(Array.isArray(present) ? present.filter((row) => row?.key && String(row.value || "").trim()).map((row) => String(row.key)) : []);
  if (unconfirmed.some((key) => !seen.has(key))) throw new Error("household_purge_room_retire_unconfirmed");
}

// V22.9.154 재검토 #7: 가계부 번호(uuid)의 표준형 — 소문자·하이픈 8-4-4-4-12. DB 의 uuid 칸은 대문자·하이픈을 뺀 꼴·중괄호도 같은 가계부로 받지만, 방 연결·
// 처리 기록·화면 기억 줄의 글자 키와 잠금 키는 표준형으로만 맞는다(예전 관리자 삭제는 폼의 번호를 그대로 넘겨, 대문자 번호면 잠금과 글자 키 정리가 다른 대상을
// 봤다). uuid 가 아닌 번호(옛 시험 번호)는 앞뒤 빈칸만 뗀다. 글자만 바꾸므로 저장소를 부르지 않는다.
function canonicalHouseholdIdV229154(householdId = "") {
  const raw = String(householdId ?? "").trim();
  const bare = raw.replace(/^\{([\s\S]*)\}$/, "$1").replace(/-/g, "");
  if (!/^[0-9a-fA-F]{32}$/.test(bare)) return raw;
  const hex = bare.toLowerCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// V22.9.154 재검토 #27: 삭제를 시작하지 않은 까닭을 셋으로 가른다 — 한 번에 읽을 수 있는 줄 수(참여자·첫 기록 표식이 1,000줄을 넘음, row_limit_exceeded),
// 지울 범위(이어진 단톡방·가져오기 기록이 1,000개를 넘음, household_purge_scope_too_large — 앱과 삭제 함수 둘 다 낸다), 이 요청의 저장소 호출 몫
// (household_purge_too_large·호출 전 몫 부족). 셋 모두 가계부를 지우기 전에 멈춘 것이다. 셋이 아니면 ""(부르는 쪽의 예전 판정 — 진행 중 가져오기·결과 모름·실패).
function householdPurgeRefusalCodeV229154(err) {
  const message = String(err?.message || "");
  const code = String(err?.code || "");
  if (/household_purge_scope_too_large/.test(`${message} ${safeError(err)}`)) return "household_delete_scope_too_large";
  if (message === "household_purge_too_large" || code === "supabase_subrequest_budget_before_dispatch" || (code === "row_limit_exceeded" && err?.budget)) return "household_delete_too_large";
  if (code === "row_limit_exceeded") return "household_delete_rows_too_many";
  return "";
}

// V22.9.154 재검토 #5·#8: 화면 기억 줄 둘(cursor:v1·home-layout:v1 — <접두>:<가계부>:<사용자>)과 이 가계부를 가리키는 카카오톡 본인 확인 줄(V22.9.157 부터 총무 정산 줄 둘도)을 고르는 PostgREST
// or 식(한 번의 DELETE). 큰따옴표로 감싼 값 안의 와일드카드는 * 가 아니라 % 로 보낸다(저장소 규칙 — admin/supporters-admin.js: 따옴표 안에서도 * 가 % 로
// 바뀌는지 공식 문서로 확인되지 않았다). 접두와 번호([A-Za-z0-9-] 만 — 부르는 쪽이 확인)에는 _ 가 없어 LIKE 의 한 글자 와일드카드로 읽힐 글자가 없다.
function householdScreenRowsLogicV229154(hid = "") {
  return [
    // V22.9.173: 정산 완료 표시 줄(settled-marks:v1:<가계부>:<달>)과 한꺼번에 바꾼 일의 되돌리기 줄(bulk-undo:v1:<가계부>:<사용자>)도 같은 DELETE 한 번에 지운다(features/settled-marks-v229173.js).
    // V22.9.184: 월급날 기준 보기 줄(payday-view:v1:<가계부>:<사용자> — my/payday-view-v229184.js)도 같다.
    ...["cursor:v1", "home-layout:v1", "settled-marks:v1", "bulk-undo:v1", "payday-view:v1"].map((prefix) => `key.like.${encodeURIComponent(postgrestQuotedValueV22979(`${prefix}:${hid}:%`))}`),
    roomReauthHouseholdRowsLogicV229154(hid),
    // V22.9.185 L1: 이 가계부의 기록을 고치던 카카오 수정 창(kakao_edit_v4:<대화>:<사람> — 값에 기록 내용·금액과 가계부 번호)도 지운다. 지운 기록의 되살리기 자료는 다른 가계부의
    // 몫이 함께 들어 있을 수 있어 아래 sweepDeletedHouseholdRowsV229154 가 이 가계부 몫만 뺀다.
    `and(key.like.${encodeURIComponent(postgrestQuotedValueV22979("kakao_edit_v4:%"))},value.like.${encodeURIComponent(postgrestQuotedValueV22979(`%"householdId":"${hid}"%`))})`,
    // V22.9.157 총무 정산의 스위치·기본값 줄(값에 사용자 id) — 정확히 같은 키(eq)라 와일드카드가 없다. 같은 DELETE 한 번에 들어 호출 수는 그대로다.
    // V22.9.183 매달 같은 예산의 두 줄도 같은 방식이다(남으면 예약 실행이 ‘지운 가계부’ 로 보고 치운다).
    ...[treasurerSwitchKeyV229157(hid), treasurerDefaultsKeyV229157(hid), ...Object.values(monthlyBudgetKeysV229183(hid))].map((key) => `key.eq.${encodeURIComponent(postgrestQuotedValueV22979(key))}`),
  ].filter(Boolean).join(",");
}

// V22.9.185 L1: 카카오 되살리기 자료(kakao_edit_undo_v4: — 지운 기록 최대 10건의 내용·금액)에서 지운 가계부의 몫을 뺀 값. 그 가계부 몫이 없으면 null(고치지 않는다), 남는 몫이
// 없으면 빈 값이다. 예전에는 가계부를 영구 삭제해도 그 사람이 다음에 카톡에서 기록을 지울 때까지 남았다(처리방침 = 가계부 데이터는 영구 삭제할 때까지).
function kakaoUndoWithoutHouseholdV229185(value = "", hid = "") {
  let saved = null;
  try { saved = JSON.parse(String(value || "")); } catch (_) { return null; }
  const items = kakaoEditUndoItemsV4(saved), left = items.filter((item) => String(item?.row?.household_id || "") !== hid);
  if (left.length === items.length) return null;
  return left.length ? JSON.stringify({ mark: crypto.randomUUID().slice(0, 8), items: left, expires_at: saved.expires_at }) : "";
}

// 되살리기 자료 한 줄에서 지운 가계부의 몫을 뺀다. 읽은 그 목록(mark — 쓰기마다 다르다)이 그대로일 때만 바꾸고, 그사이 그 사람이 다른 가계부의 기록을 지워 목록이 바뀌었으면 다시 읽어 뺀다
// (V22.9.185 Codex ⑧: 읽은 값으로 덮어쓰면 방금 지운 기록의 되살리기 자료가 사라졌다). 남은 몫이 없으면 빈 값이다. 세 번 어긋나도 마지막에 읽은 값에 이 가계부 몫이 없으면 끝난 것이다(재검토 P2-08).
async function dropHouseholdFromUndoV229185(env, row = {}, hid = "") {
  let value = row.value;
  for (let tries = 0; ; tries += 1) {
    const next = kakaoUndoWithoutHouseholdV229185(value, hid);
    if (next === null) return;
    if (tries >= 3) throw new Error("kakao_undo_cleanup_busy");
    const mark = String(JSON.parse(value).mark || "");
    const params = new URLSearchParams({ key: `eq.${row.key}`, value: /^[0-9a-f-]{1,40}$/.test(mark) ? `like.{"mark":"${mark}",*` : `eq.${value}` });
    const changed = await supabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value: next }) });
    if (Array.isArray(changed) && changed.length) return;
    value = (await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(row.key)}&select=value`))?.[0]?.value;
    if (!value) return;
  }
}

// V22.9.154 재검토 #6·#8: 지운 가계부를 가리키는 줄의 정리(가계부 잠금 밖) — 삭제 직후(purgeHouseholdData)와 관리 화면 ‘남은 줄 정리’
// (cleanupDeletedHouseholdLeftoversV229154)가 같은 단계·같은 조건으로 쓴다. 지우지 못한 단계는 pending(Set)에 이름을 더하고 운영 사건을 남긴다(삭제는 이미
// 끝났으니 던지지 않는다). 호출: 화면 기억·본인 확인 1 + 권한 줄 1 + 방 연결 조회 1(+ 남은 방마다 약 10) + 1:1 선택 조회 1(+ 비우기 1) — 예전 삭제 뒤 정리와 같다.
// 방 연결은 이 가계부를 가리키는 줄을 모두 다시 읽어 지우므로, 끝까지 지웠으면 앞서(잠금 안에서) 실패한 방 연결 정리도 끝난 것이다.
async function sweepDeletedHouseholdRowsV229154(env, hid = "", pending = new Set(), path = "/my/household/delete") {
  if (/^[A-Za-z0-9-]+$/.test(hid)) {
    try { await supabase(env, `/rest/v1/accountbook_settings?or=(${householdScreenRowsLogicV229154(hid)})`, { method: "DELETE", headers: { Prefer: "return=minimal" } }); }
    catch (error) { pending.add("screen_rows"); rememberOpsEvent({ kind: "household_preference_cleanup_pending", severity: "warn", path, method: "POST", detail: safeError(error) }); }
    // V22.9.43: 가계부마다 하나인 구성원 권한 줄도 지운다(소유자 사용자 ID 가 남지 않게).
    try { await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(memberPolicySettingsKey(hid))}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }); }
    catch (error) { pending.add("member_policy"); rememberOpsEvent({ kind: "household_preference_cleanup_pending", severity: "warn", path, method: "POST", detail: safeError(error) }); }
  }
  // Relational data is already committed atomically. External lookup mappings
  // are cleaned afterwards and never make the successful deletion look failed.
  // V22.9.76 감사 G-2: 방 연결은 잠금 안에서 이미 지웠다. 그사이 새로 연결된 방만 한 번의 조회로 찾아 정리한다
  // (예전에는 모든 방의 연결 행 5,000줄과 옛 연결표를 다시 읽고 방마다 잠금을 잡았다).
  try {
    const late = await fetchPostgrestRows(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent("kakao_group_link_v2254:*")}&value=like.${encodeURIComponent(`*${hid}*`)}&select=key,value&order=key.asc`, { maxRows: 1000 });
    for (const row of late) {
      const link = normalizeKakaoGroupLinkItem(row.value);
      if (link?.household_id !== hid) continue;
      // 방 하나를 정리하는 데 약 10회, 뒤의 선택 정리와 잠금 해제에 3회가 든다. 모자라면 남겨 두고 기록만 한다.
      const budget = env.__AB_DB_BUDGET;
      if (budget && budget.limit - budget.used < 14) throw new Error("household_link_cleanup_budget");
      await removeKakaoGroupLink(env, link.group_key, { expectedHouseholdId: hid });
    }
    pending.delete("group_links");
  } catch (err) {
    pending.add("group_links");
    rememberOpsEvent({ kind: "household_group_link_cleanup_failed", severity: "warn", path, method: "POST", detail: "deleted household link cleanup pending" });
  }
  // V22.9.37 감사 H5: 참여자마다 선택 상태를 읽고 지우던 왕복(참여자 수에 비례)을 조회 한 번·upsert 한 번으로 줄인다.
  // purge RPC 가 같은 행을 지우므로 여기서는 늦게 남은 행만 비운다.
  // V22.9.185 L1: 같은 조회로 카카오 되살리기 자료도 찾아 이 가계부 몫을 뺀다(그런 자료가 있을 때만 줄마다 조건부 쓰기 한 번 — 위 dropHouseholdFromUndoV229185).
  // LIKE 의 밑줄은 아무 글자 하나와도 맞지만, 이 두 접두와 한 글자만 다른 키는 코드 어디에도 없다(kakao-edit-undo-rmw: 는 뒤가 다르다).
  try {
    const quoted = (text) => encodeURIComponent(postgrestQuotedValueV22979(text));
    const found = await fetchPostgrestRows(env, `/rest/v1/accountbook_settings?or=(and(key.like.${quoted("kakao_selected_household_v2251:%")},value.eq.${quoted(hid)}),and(key.like.${quoted("kakao_edit_undo_v4:%")},value.like.${quoted(`%${hid}%`)}))&select=key,value&order=key.asc`, { maxRows: 1000 });
    const undoRows = found.filter((row) => String(row.key || "").startsWith("kakao_edit_undo_v4:"));
    const selections = found.filter((row) => !undoRows.includes(row)).map((row) => ({ key: String(row.key || ""), value: "" }));
    if (selections.length) {
      await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(selections),
      });
    }
    let failed = null; // 한 줄이 어긋나도 다른 사람의 줄은 마저 정리하고, 남은 것이 있으면 끝에 알린다.
    for (const row of undoRows) await dropHouseholdFromUndoV229185(env, row, hid).catch((error) => { failed = error; });
    if (failed) throw failed;
  } catch (err) {
    pending.add("kakao_selection");
    rememberOpsEvent({ kind: "household_selection_cleanup_failed", severity: "warn", path, method: "POST", detail: "deleted household selection cleanup pending" });
  }
  return pending;
}

// 정리가 남았으면 운영 사건 하나에 가계부 번호(label — 운영 사건의 상세는 uuid 를 가리므로 따로 둔다)와 남은 단계 이름을 남긴다. 사용자 ID 는 남기지 않는다
// (V22.9.43 — 지운 가계부의 사용자 ID 를 남기지 않는다). 운영자는 이 번호로 관리 화면 /admin/households/<번호> 를 열어 ‘남은 줄 정리’ 를 누른다.
function rememberHouseholdCleanupPendingV229154(hid = "", steps = [], path = "/my/household/delete") {
  if (!steps.length) return;
  rememberOpsEvent({ kind: "household_cleanup_pending", severity: "warn", path, method: "POST", label: `가계부 ${hid}`, detail: `steps ${steps.join(",")}` });
}

// V22.9.154 재검토 #6·#8: 이미 지운 가계부의 남은 줄을 다시 정리한다(관리 화면 ‘남은 줄 정리’ — admin/admin-console-v229154.js). 가계부가 아직 있거나 있는지
// 읽지 못하면 아무것도 지우지 않는다(있는 가계부의 줄은 삭제만 지운다). 단계는 삭제 뒤 정리와 같은 조건(이 가계부를 가리키는 줄만)이고 다시 해도 되는 일이다.
// 돌려주는 값: { status, cleanupPending } — status 는 invalid(번호 꼴이 아님)·exists(가계부가 있음)·unreadable(있는지 읽지 못함)·done(정리함), cleanupPending 은
// done 일 때 아직 남은 단계 이름(다 지웠으면 빈 배열 — 삭제 결과와 같은 이름). 호출: 확인 1 + 카드 목표 1 + 처리 기록 1 + 옛 연결표 3(+저장 1) + 위 정리 4
// (+ 남은 방마다 약 10 — 몫이 모자라면 남기고 group_links) = 남은 줄이 없으면 10회로 한 요청의 한도(50회) 안이다.
async function cleanupDeletedHouseholdLeftoversV229154(env, householdId = "", options = {}) {
  const hid = canonicalHouseholdIdV229154(householdId);
  if (!/^[A-Za-z0-9-]+$/.test(hid)) return { status: "invalid", cleanupPending: [] };
  const path = String(options.opsPath || "/admin/households/clear-logs");
  let rows;
  try { rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(hid)}&select=id&limit=1`, { method: "GET" }); }
  catch (_) { return { status: "unreadable", cleanupPending: [] }; }
  if (!Array.isArray(rows)) return { status: "unreadable", cleanupPending: [] };
  if (rows.length) return { status: "exists", cleanupPending: [] };
  const pending = new Set();
  try { await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(cardTargetsKey(hid))}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }); }
  catch (error) { pending.add("card_targets"); rememberOpsEvent({ kind: "household_preference_cleanup_pending", severity: "warn", path, method: "POST", detail: safeError(error) }); }
  // 관리 처리 기록 줄(값에 참여자 사용자 ID) — 삭제가 잠금 안에서 지우는 것과 같은 조건.
  try { await supabase(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent(`admin_log_v229154:${hid}:*`)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }); }
  catch (error) { pending.add("admin_logs"); rememberOpsEvent({ kind: "admin_log_cleanup_pending", severity: "warn", path, method: "POST", detail: safeError(error) }); }
  // 옛 연결표(방 키 → 가계부)에서 이 가계부를 가리키는 항목 — 삭제가 잠금 안에서 고치는 것과 같다. 고칠 것이 없으면 저장하지 않는다.
  try {
    await withSettingsRmwLease(env, "settings-rmw:kakao_group_links", async ({ assertFresh }) => {
      const map = await fetchLegacyKakaoGroupLinkMap(env, true);
      const stale = Object.keys(map).filter((key) => String(map[key]?.household_id || "") === hid);
      if (!stale.length) return;
      for (const key of stale) delete map[key];
      assertFresh();
      await saveSettingValue(env, kakaoGroupLinksSettingsKey(), JSON.stringify(map));
    });
  } catch (error) { pending.add("legacy_group_links"); rememberOpsEvent({ kind: "household_group_link_cleanup_failed", severity: "warn", path, method: "POST", detail: "deleted household link cleanup pending" }); }
  await sweepDeletedHouseholdRowsV229154(env, hid, pending, path);
  const cleanupPending = [...pending];
  rememberHouseholdCleanupPendingV229154(hid, cleanupPending, path);
  return { status: "done", cleanupPending };
}

// V22.9.154 관리 화면(Codex 처음 검토 P1): options.expectedName 을 주면 되돌릴 수 없는 일(표식·삭제)을 하기 전에, 가계부 잠금 안에서 지금 이름을 다시 읽어
// 그 값과 똑같을 때만 지운다(다르면 household_delete_name_changed). 관리 화면의 이름 바꾸기도 같은 가계부 잠금을 잡으므로 확인과 삭제 사이에 끼지 못한다.
// V22.9.154 재검토 #6·#8: 돌려주는 값에 cleanupPending(지우지 못한 정리 단계 이름 — 다 지웠으면 빈 배열)을 담는다. 삭제는 끝났으니 정리 실패로 던지지 않고,
// 부르는 쪽이 ‘삭제했지만 남은 줄이 있다’ 로 알린다(사용자: household_deleted_cleanup_pending, 관리 화면: 남은 줄 정리 단추). options.opsPath 는 운영 사건의 경로.
async function purgeHouseholdData(env, householdId = "", options = {}) {
  // V22.9.154 재검토 #7: 첫 잠금(가져오기 잠금) 전에 표준 번호로 바꾼다 — 사용자 삭제·관리 화면·예전 관리자 화면이 모두 같은 잠금·같은 줄을 정리한다.
  const hid = canonicalHouseholdIdV229154(householdId);
  if (!hid) throw new Error("household_id_required");
  const lease = await claimOperationLease(env, { key: `transaction-import:${hid}`, owner: operationLeaseOwner("household-import-purge"), leaseSeconds: 60 });
  if (!lease.acquired) throw new Error("household_import_busy");
  try { return await purgeHouseholdDataWithImportLease(env, hid, lease, options); }
  finally { await releaseOperationLease(env, lease); }
}

async function purgeHouseholdDataWithImportLease(env, householdId, importLease, options = {}) {
  const hid = String(householdId || "").trim();
  if (!hid) throw new Error("household_id_required");
  // V22.9.154 재검토 #6·#8: 삭제(RPC) 뒤 지우지 못한 정리 단계 이름. 운영 사건의 경로는 부르는 화면(사용자 삭제·관리 화면·예전 관리자 화면)을 따른다.
  const opsPath = String(options.opsPath || "/my/household/delete");
  const pending = new Set();
  const readPurgeScope = async () => {
    const [members, markers, roomRows, linkRows, legacy] = await Promise.all([
      fetchPostgrestRows(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(hid)}&select=user_id&order=user_id.asc`, { maxRows: 1000 }),
      fetchPostgrestRows(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent("kakao_first_record_v22928:*")}&value=like.${encodeURIComponent(`*${hid}*`)}&select=key,value&order=key.asc`, { maxRows: 1000 }),
      fetchPostgrestRows(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent("kakao_group_first*")}&value=like.${encodeURIComponent(`*${hid}*`)}&select=key,value&order=key.asc`, { maxRows: 1000 }),
      fetchPostgrestRows(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent("kakao_group_link_v2254:*")}&value=like.${encodeURIComponent(`*${hid}*`)}&select=key,value&order=key.asc`, { maxRows: 1000 }),
      fetchLegacyKakaoGroupLinkMap(env, true),
    ]);
    const candidateUsers = markers.map((row) => parseKakaoChatFirstMarker(row.value)).filter((item) => item?.candidate_id === hid && item.user_id).map((item) => String(item.user_id));
    const roomMarkers = roomRows.map(row => { const raw = parseStrictSettingsObject(row.value, "kakao_group_first"); return parseKakaoGroupFirstMarker(raw, raw.group_key, row.key.startsWith("kakao_group_first_done_v22931:")); }).filter(item => item?.candidate_id === hid);
    const links = linkRows.map(row => { const link = normalizeKakaoGroupLinkItem(row.value); if (!link) throw settingsDataError("kakao_group_link", "invalid_shape"); return link; });
    // V22.9.76 감사 G-2: 지울 방 연결 행과 옛 연결표 항목을 범위와 함께 기억해 잠금 안에서 한 번에 정리한다.
    const linkKeys = linkRows.filter((row, index) => links[index].household_id === hid).map((row) => String(row.key)).sort();
    const legacyKeys = Object.entries(legacy).filter(([, item]) => item.household_id === hid).map(([key]) => key).sort();
    const groupKeys = [...new Set([...roomMarkers.map(item => item.group_key), ...links.filter(item => item.household_id === hid).map(item => item.group_key), ...Object.entries(legacy).filter(([, item]) => item.household_id === hid).map(([key]) => key)])].sort();
    if (groupKeys.length > 1000) throw new Error("household_purge_scope_too_large");
    return {
      members, groupKeys, linkKeys, legacyKeys,
      userIds: [...new Set([...members.map((member) => String(member.user_id || "")), ...candidateUsers, ...roomMarkers.map(item => item.owner_id)].filter(Boolean))].sort(),
      // V22.9.37 감사 H5: 사용자 잠금은 자동 준비 흐름이 잡는 사용자(개인 첫 기록 후보·방 표식 소유자)에만 잡는다.
      leaseUserIds: [...new Set([...candidateUsers, ...roomMarkers.map(item => String(item.owner_id || ""))].filter(Boolean))].sort(),
    };
  };
  let purge;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const before = await readPurgeScope();
    const budget = env.__AB_DB_BUDGET;
    const expectName = typeof options.expectedName === "string";
    const projected = HOUSEHOLD_PURGE_FIXED_REQUESTS + 2 * (before.groupKeys.length + before.leaseUserIds.length) + (before.legacyKeys.length ? 4 : 0) + (expectName ? 1 : 0);
    if (budget && budget.used + projected > budget.limit) throw new Error("household_purge_too_large");
    const work = async ({ assertFresh: lifecycleFresh }) => withKakaoGroupLifecycleLease(env, before.groupKeys, async ({ assertFresh: roomFresh }) => withHouseholdSettingsRmw(env, hid, async ({ assertFresh: householdFresh }) => {
      const assertFresh = () => { assertSettingsLeaseFresh(importLease); lifecycleFresh(); roomFresh(); householdFresh(); };
      const current = await readPurgeScope();
      if (JSON.stringify(current.userIds) !== JSON.stringify(before.userIds) || JSON.stringify(current.groupKeys) !== JSON.stringify(before.groupKeys)) throw new Error("household_purge_scope_changed");
      if (expectName) {
        const named = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(hid)}&select=id,name&limit=1`, { method: "GET" });
        if (!Array.isArray(named) || !named[0] || String(named[0].name ?? "") !== options.expectedName) throw new Error("household_delete_name_changed");
      }
      assertFresh();
      await householdMyImportSources(env, hid, assertFresh);
      assertFresh();
      // Actual members and server-confirmed provisional candidates are explicitly retired.
      // V22.9.37 감사 H5: 표식은 한 번의 upsert 로 쓴다. 참여자마다 한 건씩 쓰면 하위 요청이 참여자 수에 비례해 늘어난다.
      await markKakaoChatFirstHistoryBatch(env, current.userIds);
      await markKakaoGroupsRetiredBatch(env, current.groupKeys, assertFresh);
      assertFresh();
      // V22.9.76 감사 G-2: 가져오기 기록 정리 등으로 예상보다 많이 썼으면 지우기 전에 멈춘다. 멈춰도 잠금을 풀 몫은 남아 있다.
      // 남은 일: 삭제 1 + 설정 정리 1 + 연결 행 1 + 옛 연결표 4 + 잠금 풀기(방·사용자·가계부) + 접두 정리 2 + 권한 줄 1 + 늦은 연결 1
      // + 1:1 선택 2 + 가져오기 잠금 1, 그리고 저장소가 아닌 하위 요청 몫 2. V22.9.154: 접두 정리 2 = 관리 처리 기록 줄(잠금 안) 1 + 화면 기억 줄 둘과
      // 카카오톡 본인 확인 줄을 한 번에 1 — V22.9.153 과 같은 몫이라 방 6개에 이어진 가계부도 그대로 지운다.
      const tail = 11 + current.groupKeys.length + current.leaseUserIds.length + (current.legacyKeys.length ? 4 : 0) + 2;
      if (budget && budget.limit - budget.used < tail) throw new Error("household_purge_too_large");
      const result = await supabase(env, "/rest/v1/rpc/accountbook_purge_household_v22960", {
        method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ p_household_id: hid }),
      });
      const summary = Array.isArray(result) ? result[0] : result;
      if (!summary?.deleted) throw new Error("household_delete_not_confirmed");
      // New settings are cleaned under the same lease that guards their writers.
      try { await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(cardTargetsKey(hid))}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }); }
      catch (error) { pending.add("card_targets"); rememberOpsEvent({ kind: "household_preference_cleanup_pending", severity: "warn", path: opsPath, method: "POST", detail: safeError(error) }); }
      // V22.9.154: 관리 화면의 처리 기록 줄(admin_log_v229154:<가계부>:<시각> — 값에 참여자 사용자 ID)도 같은 잠금 안에서 지운다. 관리 화면은 기록을 이 가계부
      // 잠금 안에서만 쓰므로(admin/admin-console-v229154.js) 지운 뒤에 늦게 생기는 줄이 없다. 실패하면 운영 사건(정리 남음)으로 남긴다(호출 몫은 예전과 같다 — 옮겼을 뿐).
      if (/^[A-Za-z0-9-]+$/.test(hid)) {
        try { await supabase(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent(`admin_log_v229154:${hid}:*`)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }); }
        catch (error) { pending.add("admin_logs"); rememberOpsEvent({ kind: "admin_log_cleanup_pending", severity: "warn", path: opsPath, method: "POST", detail: safeError(error) }); }
      }
      // V22.9.76 감사 G-2: 방 연결 행은 이미 잡은 방 잠금 안에서 한 번에 지운다. 값에 이 가계부가 적힌 행만 지우므로
      // 그사이 다른 가계부로 다시 연결된 방은 건드리지 않는다. 실패해도 삭제는 이미 끝났으니 기록만 남긴다
      // (남은 연결은 그 방의 다음 메시지가 가계부 없음을 보고 지운다).
      // V22.9.154 재검토 #6·#8: 실패한 단계 이름을 남긴다 — 방 연결 줄(group_links)은 아래 늦은 연결 정리가 이 가계부를 가리키는 줄을 모두 다시 읽어 지우면 풀린다.
      const linkCleanupPending = (step) => { pending.add(step); rememberOpsEvent({ kind: "household_group_link_cleanup_failed", severity: "warn", path: opsPath, method: "POST", detail: "deleted household link cleanup pending" }); };
      if (current.linkKeys.length) {
        try {
          await supabase(env, `/rest/v1/accountbook_settings?key=in.(${current.linkKeys.map((key) => encodeURIComponent(`"${key}"`)).join(",")})&value=like.${encodeURIComponent(`*${hid}*`)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
        } catch (error) { linkCleanupPending("group_links"); }
      }
      if (current.legacyKeys.length) {
        try {
          await withSettingsRmwLease(env, "settings-rmw:kakao_group_links", async ({ assertFresh: mapFresh }) => {
            const map = await fetchLegacyKakaoGroupLinkMap(env, true);
            const stale = Object.keys(map).filter((key) => String(map[key]?.household_id || "") === hid);
            if (!stale.length) return;
            for (const key of stale) delete map[key];
            assertFresh(); mapFresh();
            await saveSettingValue(env, kakaoGroupLinksSettingsKey(), JSON.stringify(map));
          });
        } catch (error) { linkCleanupPending("legacy_group_links"); }
      }
      return { summary: { ...summary, importCleanupPending: false }, affectedMembers: current.members };
    }));
    try {
      // V22.9.37 감사 H5: 참여자 한 명마다 사용자 잠금을 잡고 풀면 저장소 요청이 둘씩 늘어 17명부터 삭제가 되지 않고
      // 15명부터 잠금이 남았다. 일반 참여자는 가계부 잠금 하나 안에서 표식만 한 번에 쓰고, 사용자 잠금은 자동 준비
      // 후보(개인 첫 기록 표식의 사용자·방 표식 소유자)에만 잡아 진행 중인 첫 기록과 계속 직렬화한다.
      purge = before.leaseUserIds.length ? await withKakaoUserLifecycleLease(env, before.leaseUserIds, work) : await work({ assertFresh() {} });
      break;
    } catch (err) {
      if (!/household_purge_scope_changed/.test(safeError(err)) || attempt === 2) throw err;
    }
  }
  if (!purge) throw new Error("household_delete_not_confirmed");
  // V22.9.154: 관리 화면의 처리 기록 줄은 위 잠금 안에서 지웠다(삭제와 함께).
  // V22.9.154 통합: 화면 기억 줄 둘(cursor:v1·home-layout:v1)과 이 가계부를 가리키는 카카오톡 본인 확인 줄(auth/room-reauth.js — 사용자 ID·가계부 번호가 든 줄,
  // Codex 처음 검토 P1)을 한 번의 DELETE(PostgREST or 식)로 지운다. 따로 지우면 호출이 둘 늘어 방 6개에 이어진 가계부를 지우지 못했다(V22.9.153 은 6개까지).
  // 이어서 권한 줄·늦게 생긴 방 연결·1:1 선택을 정리한다. 실패해도 삭제는 끝났으니 던지지 않고 단계 이름을 남긴다(재검토 #6·#8 — sweepDeletedHouseholdRowsV229154,
  // 관리 화면 ‘남은 줄 정리’ 와 같은 함수). 호출 수는 예전과 같다(운영 사건은 메모리에만 남는다).
  await sweepDeletedHouseholdRowsV229154(env, hid, pending, opsPath);
  const cleanupPending = [...pending];
  rememberHouseholdCleanupPendingV229154(hid, cleanupPending, opsPath);
  return { ...safeObject(purge.summary), affectedMembers: purge.affectedMembers.length, cleanupPending };
}

async function handleMyHouseholdDelete(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const confirmName = String(form.get("confirm_name") || "").trim();
  const accessCode = String(form.get("access_code") || "").trim();
  const understood = String(form.get("understand_members") || "") === "1";
  const back = `/my/households?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}&manage=${encodeURIComponent(householdId)}#manage`;
  const memberships = await fetchUserHouseholds(env, userId);
  const household = memberships.find((h) => String(h.id) === householdId) || null;
  if (!household || household.role !== "owner") return redirectResponse(addQueryToUrl(back, { err: "household_delete_owner_only" }));
  if (confirmName !== String(household.name || "").trim()) return redirectResponse(addQueryToUrl(back, { err: "household_delete_name_mismatch" }));
  if (!understood) return redirectResponse(addQueryToUrl(back, { err: "household_delete_ack_required" }));
  const user = await fetchUserById(env, userId);
  const [hasLocalLogin, kakaoReauthVerified] = await Promise.all([
    hasBackupLoginIdentity(env, user),
    verifyHouseholdDeleteReauth(request, env, userId, householdId),
  ]);
  const reauthWhy = {};
  const localVerified = hasLocalLogin && accessCode ? await verifyPasswordReauth(request, env, userId, accessCode, reauthWhy) : false;
  if (!localVerified && !kakaoReauthVerified) {
    // V22.9.126 FC-15: 시도 제한 막힘·장애는 ‘비밀번호가 맞지 않습니다’ 가 아니라 그 이유를 알린다(틀린 비밀번호의 안내는 그대로).
    const code = hasLocalLogin && accessCode ? passwordReauthErrorCodeV229126(reauthWhy.reason) : "account_reauth_required";
    return redirectResponse(addQueryToUrl(back, { err: code }));
  }
  try {
    const result = await purgeHouseholdData(env, householdId);
    // V22.9.154 재검토 #6·#8: 삭제 뒤 정리가 남았으면 ‘삭제했지만 일부 정리 항목을 지우지 못했다’ 로 알린다(운영 사건에 가계부 번호가 남는다).
    const message = result.importCleanupPending ? "household_deleted_import_cleanup_pending" : result.cleanupPending?.length ? "household_deleted_cleanup_pending" : "household_deleted";
    return redirectResponseWithCookies(`/my/households?month=${encodeURIComponent(month)}&msg=${message}`, [clearHouseholdDeleteReauthCookie()]);
  } catch (err) {
    rememberOpsEvent({ kind: "household_delete_failed", severity: "error", path: "/my/household/delete", method: "POST", detail: safeError(err) });
    const detail = String(err?.message || "");
    // V22.9.154 재검토 #27: 시작하지 않은 까닭(줄 수·범위·호출 몫)을 갈라 알린다.
    const refusal = householdPurgeRefusalCodeV229154(err);
    return redirectResponse(addQueryToUrl(back, { err: /^(household_import_pending|household_import_busy)$/.test(detail) ? detail : refusal ? refusal : isUncertainStorageWrite(err) ? "db_write_unknown" : "household_delete_failed" }));
  }
}

// V22.9.188: held = 부르는 쪽이 이미 쥔 같은 가계부 잠금({ assertFresh }). 잠금 안에서 부르면서 다시 잡으려 하면 늘 ‘바쁨’ 이라 별명이 남았다(관리 화면의 내보내기).
async function removeMemberAlias(env, householdId = "", userId = "", held = null) {
  const hid = String(householdId || "").trim();
  const uid = String(userId || "").trim();
  if (!hid || !uid) return false;
  const remove = async ({ assertFresh }) => {
    const aliases = await fetchMemberAliasMap(env, hid, { strict: true });
    if (!Object.prototype.hasOwnProperty.call(aliases, uid)) return false;
    delete aliases[uid];
    assertFresh();
    await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ key: memberAliasSettingsKey(hid), value: JSON.stringify(aliases) }),
    });
    return true;
  };
  return held ? remove(held) : withHouseholdSettingsRmw(env, hid, remove, { missingHousehold: "noop", missingResult: false });
}

async function handleMyHouseholdLeave(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const understood = String(form.get("understand_history") || "") === "1";
  const back = `/my/households?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}&manage=${encodeURIComponent(householdId)}#manage`;
  let role = "";
  try {
    role = await getHouseholdMemberRoleStrict(env, userId, householdId);
  } catch (err) {
    rememberOpsEvent({ kind: "household_role_check_failed", severity: "warn", path: "/my/household/leave", method: "POST", detail: safeError(err) });
    return redirectResponse(addQueryToUrl(back, { err: "household_role_check_failed" }));
  }
  if (!role) return redirectResponse(addQueryToUrl(back, { err: "household_leave_not_member" }));
  if (role === "owner") return redirectResponse(addQueryToUrl(back, { err: "household_leave_owner_blocked" }));
  if (role === "blocked") return redirectResponse(addQueryToUrl(back, { err: "join_blocked" }));
  if (role === "pending") {
    // V22.9.37 감사 H15: 승인 대기 중인 사람은 기록도 이력도 없다. 확인 항목 없이 자기 요청 행만 거둔다.
    try {
      const result = await cancelPendingHouseholdJoin(env, userId, householdId);
      if (!result.cancelled) return redirectResponse(addQueryToUrl(back, { err: "join_cancel_failed" }));
      return redirectResponse(`/my/households?month=${encodeURIComponent(month)}&msg=join_request_cancelled`);
    } catch (err) {
      rememberOpsEvent({ kind: "household_join_cancel_failed", severity: "warn", path: "/my/household/leave", method: "POST", detail: safeError(err) });
      return redirectResponse(addQueryToUrl(back, { err: isUncertainStorageWrite(err) ? "db_write_unknown" : "join_cancel_failed" }));
    }
  }
  if (!understood) return redirectResponse(addQueryToUrl(back, { err: "household_leave_ack_required" }));
  try {
    const result = await withKakaoUserLifecycleLease(env, userId, async ({ assertFresh: lifecycleFresh }) => withHouseholdDatabaseLease(env, householdId, async ({ assertFresh: householdFresh }) => {
      const assertFresh = () => { lifecycleFresh(); householdFresh(); };
      const freshRole = await getHouseholdMemberRoleStrict(env, userId, householdId);
      if (!freshRole) throw new Error("household_leave_not_member");
      if (freshRole === "owner") throw new Error("household_owner_cannot_leave");
      if (freshRole === "blocked") throw new Error("household_blocked_member_cannot_leave");
      assertFresh();
      await markKakaoChatFirstHistory(env, userId);
      assertFresh();
      await markKakaoGroupDeparture(env, userId, householdId, assertFresh);
      assertFresh();
      return supabase(env, "/rest/v1/rpc/accountbook_leave_household_v227", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ p_household_id: householdId, p_user_id: userId }) });
    }));
    const summary = Array.isArray(result) ? result[0] : result;
    if (!summary?.left) throw new Error("household_leave_not_confirmed");
    try {
      const selectedId = await getKakaoSelectedHouseholdId(env, userId);
      // V22.9.162(Codex 처음 검토 P2 — 같은 꼴을 더 찾음): 읽은 값일 때만 비운다(그사이 카카오에서 새로 고른 선택을 덮지 않는다).
      if (String(selectedId) === householdId) await clearKakaoSelectedHousehold(env, userId, { ifValue: householdId });
      await removeMemberAlias(env, householdId, userId);
    } catch (cleanupErr) {
      rememberOpsEvent({ kind: "household_leave_cleanup_pending", severity: "warn", path: "/my/household/leave", method: "POST", detail: "selection or alias cleanup pending" });
    }
    return redirectResponse(`/my/households?month=${encodeURIComponent(month)}&msg=household_left`);
  } catch (err) {
    const code = isUncertainStorageWrite(err) ? "db_write_unknown" : /household_owner_cannot_leave/.test(safeError(err)) ? "household_leave_owner_blocked" : isHouseholdRoleCheckFailure(err) ? "household_role_check_failed" : "household_leave_failed";
    rememberOpsEvent({ kind: "household_leave_failed", severity: "warn", path: "/my/household/leave", method: "POST", detail: safeError(err) });
    return redirectResponse(addQueryToUrl(back, { err: code }));
  }
}

function householdJoinFeedback(joined) {
  const role = String(joined?.join_role || "");
  if (role === "blocked") return { err: "join_blocked" };
  if (!["owner", "admin", "member", "viewer", "pending"].includes(role)) return { err: "join_failed" };
  return { household_id: String(joined.id || ""), msg: role === "pending" ? "approval_pending" : role === "viewer" ? "joined_viewer" : "joined" };
}

async function handleMyJoin(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  // V22.9.37 감사 H3: 앱이 복사해 주는 "가계부 참여 CODE"·"초대코드 CODE"를 그대로 붙여 넣어도 코드만 읽는다.
  const rawCode = String(form.get("invite_code") || "").trim();
  const code = String(parseJoinCode(rawCode) || parseBareInviteCode(rawCode) || rawCode).toUpperCase();
  if (!code) return redirectResponse(returnLocation(form, "/my/households", { err: "invite_code_missing" }));
  try {
    const joined = await joinHouseholdByCode(env, userId, code);
    if (!joined) return redirectResponse(returnLocation(form, "/my/households", { err: "invite_code_not_found" }));
    const feedback = householdJoinFeedback(joined);
    const fallback = addQueryToUrl("/my/households", feedback);
    return redirectResponse(returnLocation(form, fallback, feedback));
  } catch (err) {
    rememberOpsEvent({ kind: "household_join_failed", severity: "warn", path: "/my/join", method: "POST", detail: safeError(err) });
    return redirectResponse(returnLocation(form, "/my/households", { err: isUncertainStorageWrite(err) ? "db_write_unknown" : "join_failed" }));
  }
}

async function handleMyPage(request, env, url) {
  const userId = await verifyUserSession(request, env);
  // V22.9.104 L-1: 시작 화면의 ‘로그인 이름으로 로그인’(login=1)은 로그인 이름 칸을 연 전체 로그인 화면이다.
  // V22.9.152 검토: 로그인이 끝난 채 본인 확인·카카오 연결을 시작한 사람(auth/kakao-oauth 의 err=login_required)에게 그 이유를 로그인 화면에서 알린다.
  // 예전에는 이 코드를 읽는 화면이 없어(본인 확인은 돌아갈 화면에 코드를 붙였는데 그 화면도 로그인을 요구해 /my 로 넘겼다) 아무 말 없이 로그인 화면만 보였다.
  const loginReason = url.searchParams.get("err") === "login_required" ? MY_LOGIN_REQUIRED_REASON_V229152 : "";
  if (!userId) return htmlResponse(renderUserLoginHtml(env, loginReason, safeUserReturnPath(url.searchParams.get("return_to") || "", ""), url.searchParams.get("login") === "1" ? "login_local" : "login"));
  // V22.9.91 계정 잇기: 이 사람의 카카오톡 방 기록 계정과 웹 계정이 갈라져 있으면(잇기 제안) 가계부보다 확인 화면을 먼저 보인다.
  // ‘나중에’를 골랐거나 방금 이은 뒤(msg=account_linked)는 묻지 않는다.
  // V22.9.130: 방 전용 보기(가계부 하나·보기 전용 세션)에서는 계정 잇기 확인 화면으로 보내지 않는다 — 그 화면은 로그인해야 열린다.
  if (url.searchParams.get("msg") !== "account_linked" && !env?.__AB_ROOM_VIEW) {
    const linkPrompt = await kakaoAccountLinkPrompt(request, env, userId);
    if (linkPrompt) return linkPrompt;
  }
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const access = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
  if (access.restricted) {
    const user = await fetchUserById(env, userId);
    if (!user) return handleMyLogout();
    return myAccessStatusResponse({ env, user, household: access.restricted, role: access.restricted.role, month });
  }
  const households = access.households;
  if (!access.memberships?.length) {
    const msg = url.searchParams.get("msg") || "";
    const err = url.searchParams.get("err") || "";
    const qs = new URLSearchParams();
    if (msg) qs.set("msg", msg);
    if (err) qs.set("err", err);
    return redirectResponse(`/my/households${qs.toString() ? `?${qs.toString()}` : ""}#create`);
  }
  // V22.9.63 감사(웹 2): 내 가계부가 아닌 ID 는 시작 화면이 아니라 찾을 수 없음(404)으로 답한다(V22.9.37 H9, /menu 와 같다).
  if (access.invalidRequested && !householdIdWasRemembered(request)) {
    const user = await fetchUserById(env, userId);
    if (!user) return handleMyLogout();
    return householdNotFoundResponse({ env, user, requestedId: access.invalidRequested });
  }
  const selectedHousehold = access.selected;
  if (selectedHousehold) {
    // V22.9.81 U-20: 결과 안내(msg·err)를 버리지 않고 /app 으로 넘긴다. /my/update·/my/delete(myReturnLocation)·카카오 연결·가계부 확인 실패가
    // /my?msg=…·/my?err=… 로 돌아오는데, 예전에는 이 넘김에서 둘 다 빠져 저장·거절·막힌 이유(V22.9.80 T-12)가 화면에 보이지 않았다.
    // /app 은 formatMessage 표의 코드만 안내로 바꾼다(모르는 값은 일반 안내). 둘 다 없으면 주소는 예전과 같다.
    // 다른 화면이 고른 가계부를 열지 못해 보낸 ‘열 수 있는 가계부가 없습니다’(no_household·household_required)는 지금 가계부를 여는 /app 에서는
    // 사실과 달라(가계부가 있다) 예전처럼 넘기지 않는다.
    // V22.9.90: 웹 삭제의 되살리기 표(restore)도 지운 알림(msg=deleted)과 함께 넘긴다. 표의 서명·사용자·가계부는 /app 이 다시 확인한다.
    const notices = ["msg", "err"].map((key) => [key, url.searchParams.get(key) || ""])
      .filter(([key, value]) => value && !(key === "err" && ["no_household", "household_required"].includes(value)))
      .map(([key, value]) => `&${key}=${encodeURIComponent(value)}`).join("");
    const restore = url.searchParams.get("msg") === "deleted" ? String(url.searchParams.get("restore") || "") : "";
    return redirectResponse(`/app?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(selectedHousehold.id)}${notices}${restore ? `&restore=${encodeURIComponent(restore)}` : ""}`);
  }
  const user = await fetchUserById(env, userId);
  if (!user) return handleMyLogout();
  return htmlResponse(renderMyStartChoiceHtml({ env, user, msg: url.searchParams.get("msg") || "", err: url.searchParams.get("err") || "" }));
}
// @build:exports-start
export {
  canonicalHouseholdIdV229154, cleanupDeletedHouseholdLeftoversV229154,
  createHouseholdForUserV229104, handleMyCreate, handleMyHouseholdDelete, handleMyHouseholdLeave,
  handleMyHouseholdUpdate, handleMyHouseholdsPage, handleMyJoin, handleMyPage,
  householdJoinFeedback, householdPageMessage, householdPurgeRefusalCodeV229154, purgeHouseholdData,
  removeMemberAlias,
};
// @build:exports-end
