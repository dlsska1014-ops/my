// @build:imports-start
import {
  adminSameOriginProofV229154, csrfRejectedResponse, opsEventPathV229154, rememberOpsEvent,
} from "../runtime/ops-telemetry.js";
import { safeError, withHouseholdDatabaseLease } from "../runtime/leases.js";
import { csvResponse, htmlResponse, redirectResponse } from "../runtime/http.js";
import { adminLoginLocation, verifyAdminSession } from "../auth/crypto-admin-session.js";
import { handleAdminMemberRemove, handleAdminMemberUpdate } from "./transactions-households.js";
import {
  adminExactCountV229154, attachSpenderNames, bestRoleFromRows, completeSpenderMembersV229154,
  dedupeMemberRowsByKey, fetchAdminRowsRange, fetchHouseholdMembers, fetchMemberAliasMap,
  fetchPostgrestRows, fetchRowsByPlainIds, isRowLimitExceededError, isRowsChangedDuringReadError,
  memberNameMap, usableMemberAliasV229152,
} from "../data/households-members-rows.js";
import { safeArray } from "./backup-compare.js";
import { identityTypeLabel, maskKey, userHouseholdRoleLabel } from "./ops-diagnostics-pages.js";
import {
  treasurerStateV229157, treasurerSwitchKeyV229157, treasurerSwitchValueV229157,
} from "../features/treasurer-settlement-v229157.js";
import { normalizeLocalLoginName } from "../auth/identity-reauth.js";
import { withKakaoUserLifecycleLease } from "../data/users-household-create.js";
import { buildReadableTransactionsCsv } from "../import/csv-duplicates.js";
import {
  memberCodeCandidatesV229154, memberCodeForUserV229121, memberCodesForUsersV229121,
  normalizeMemberCodeV229121,
} from "../my/member-code.js";
import { saveSettingValue } from "../my/reports-premium.js";
import {
  cleanupDeletedHouseholdLeftoversV229154, householdPageMessage, householdPurgeRefusalCodeV229154,
  purgeHouseholdData,
} from "../my/households-lifecycle.js";
import { hasDatabaseRoom } from "../auth/kakao-account-link.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import {
  fetchLegacyKakaoGroupLinkMap, kakaoGroupLinkItemSettingsKey, normalizeKakaoGroupLinkItem,
} from "../kakao/group-links-first-record.js";
import { markKakaoChatFirstHistory } from "../kakao/identity-chat-first.js";
import { isHouseholdRoleCheckFailure } from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import { escapeHtml } from "../domain/transactions-core.js";
import { renderAdminConsoleNavV229154 } from "../web/admin-console-nav-v229154.js";
import {
  adminChooserHrefV229155, adminChooserLabelV229155, adminChooserTargetV229155,
  adminHouseholdChoiceV229156, adminRequestHouseholdChoiceV229156,
} from "./admin-home-v229155.js";
// @build:imports-end
// V22.9.154 관리 화면(문의 처리): 운영자가 매일 받는 문의(가계부 삭제·소유자 바꾸기·계정 찾기)를 한 곳에서 처리한다.
// 예전에는 /households 가 모든 가계부를 오래된 순으로 한도 없이 읽어 운영 API 가 1,000줄에서 잘랐고(그 뒤에 만든 가계부는 고를 수 없었다),
// 이름이 같은 ‘이 방의 공동 가계부’ 수십 개를 가를 표시가 없었으며, 사용자 로그인이 함께 있는 운영자 브라우저에서는 사용자 화면이 먼저 열렸다.
// 새 주소: /admin/find(통합 찾기) · /admin/households(최근 순·쪽 나눔) · /admin/households/<id>(id 로 바로 읽는 상세·처리) ·
// /admin/users · /admin/users/<id|회원 번호>. 모두 관리자 세션을 먼저 본다(routeAdminConsoleV229154). POST 는 라우터 앞단의 같은 출처 확인에 더해
// 이 화면의 더 좁은 확인(같은 출처라는 적극적 증거 — Origin 이 같은 출처이거나 Sec-Fetch-Site: same-origin, Bearer 예외 없음)을 지난다.
// DB 표·칸은 그대로다. 처리 기록은 설정 표(accountbook_settings)에 한 줄씩(값에는 id·역할만) 남기고, 늘 그 가계부 잠금 안에서 쓴다(지우기와 겹치지 않게).

const ADMIN_CONSOLE_PAGE_SIZE_V229154 = 30;
// 상세의 참여자 표는 참여 순서로 앞 100명 + 소유자(20명까지) + 승인 대기(50명까지)만 그린다 — 참여자가 1,000명을 넘는 방도 한 요청에 그린다.
const ADMIN_CONSOLE_MEMBER_SHOW_V229154 = 100;
const ADMIN_CONSOLE_OWNER_READ_LIMIT_V229154 = 20;
const ADMIN_CONSOLE_PENDING_SHOW_V229154 = 50;
// V22.9.156 D: 가계부 상세가 ‘이어진 단톡방’ 을 셀 때 옛 연결표의 방을 대조하는 횟수 상한(한 번에 100곳). 상세 한 번의 다른 읽기(관리자 세션·가계부·참여자·
// 기록 수·마지막 기록·처리 기록·로그인 수단·회원 번호)를 다 하고도 요청당 DB 몫(50)이 남게 둔다 — 상한에 닿으면 ‘N곳 이상(끝까지 세지 않았어요)’.
const ADMIN_CONSOLE_DETAIL_ROOM_CHUNKS_V229156 = 10;
// 정확한 수를 세지 못했을 때 여는 마지막 쪽(Codex 재검토 P2 #22 — 이 쪽에서는 ‘다음 쪽’ 을 두지 않고 까닭을 적는다).
const ADMIN_CONSOLE_UNCOUNTED_LAST_PAGE_V229154 = 1000;
// 붙여 넣은 글을 읽는 길이(Codex 재검토 P2 #21·#9): 어떤 정규식보다 먼저 이 길이로 자른다. 주소에 긴 채팅 키가 붙어도 2,000자면 충분하다.
const ADMIN_CONSOLE_TEXT_CAP_V229154 = 2000;
// 알려진 채팅 키 이름(소문자 비교). 이 이름이 든 글은 주소 꼴로 보고, 이 칸의 값은 값이 무엇이든 어디에도 옮기지 않는다.
const ADMIN_CONSOLE_SECRET_NAMES_V229154 = ["botuserkey", "botgroupkey", "appuserid", "plusfrienduserkey", "kakao_user_key"];
// 붙여 넣은 주소에서 읽는 칸: 가계부·방·사용자 id(uuid 전체가 정확히 맞을 때만)와 회원 번호. 다른 칸은 값이 uuid 꼴이어도 읽지 않는다.
const ADMIN_CONSOLE_URL_ID_FIELDS_V229154 = new Set(["household_id", "room", "id", "user_id"]);
const ADMIN_CONSOLE_URL_CODE_FIELDS_V229154 = new Set(["member_code", "id", "user_id"]);
const ADMIN_CONSOLE_UUID_G_RE_V229154 = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const ADMIN_CONSOLE_LOG_PREFIX_V229154 = "admin_log_v229154:";
const ADMIN_CONSOLE_LOG_LIMIT_V229154 = 20;
const ADMIN_CONSOLE_ROOM_NAME_V229154 = "이 방의 공동 가계부";
const ADMIN_CONSOLE_PERSONAL_NAME_V229154 = "내 개인 가계부";
const ADMIN_CONSOLE_ID_RE_V229154 = /^[A-Za-z0-9_-]{1,160}$/;
const ADMIN_CONSOLE_UUID_RE_V229154 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 단톡방 첫 기록이 만드는 가계부 id 는 방 키의 해시로 만든 꼴(셋째 묶음이 5, 넷째 묶음이 8 로 시작 — kakaoGroupCandidateId)이다.
const ADMIN_CONSOLE_ROOM_ID_RE_V229154 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/i;
const ADMIN_CONSOLE_ROLE_ORDER_V229154 = ["owner", "admin", "member", "viewer", "pending", "blocked"];
const ADMIN_CONSOLE_KIND_LABELS_V229154 = { room: "단톡방", personal: "1:1 개인", web: "웹" };
const ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154 = "/admin/households?err=admin_household_not_found";
// V22.9.156 Codex 재검토(P1): 가계부가 둘 이상 실린 요청 — 여는 것(상세 기록 CSV·회원 번호 넣기 확인·?id= 바로 가기)과 쓰기 폼은 목록으로, 안내만 다르다.
const ADMIN_CONSOLE_MANY_REDIRECT_V229156 = "/admin/households?err=admin_household_many";
const ADMIN_CONSOLE_MANY_WRITE_REDIRECT_V229156 = "/admin/households?err=admin_household_many_write";

const ADMIN_CONSOLE_MESSAGES_V229154 = {
  renamed: "가계부 이름을 바꿨어요.",
  owner_changed: "소유자를 바꿨어요. 전 소유자는 관리자가 됐어요.",
  member_added: "회원 번호의 사람을 넣었어요.",
  member_updated: "역할을 바꿨어요.",
  member_removed: "참여자를 내보냈어요.",
  deleted: "가계부를 영구 삭제했어요.",
  admin_name_required: "새 이름을 적어 주세요.",
  admin_delete_name_mismatch: "가계부 이름이 맞지 않아 지우지 않았어요. 이름을 그대로 적어 주세요.",
  admin_delete_id_mismatch: "id 앞 8자리가 맞지 않아 지우지 않았어요. 이름이 없는 가계부는 id 앞 8자리를 적어 주세요.",
  household_delete_name_changed: "확인하는 사이 가계부 이름이 바뀌어 지우지 않았어요. 화면을 새로 열고 이름을 다시 확인해 주세요.",
  admin_owner_target_invalid: "소유자로 고를 수 없는 사람이에요. 승인 대기·차단이면 먼저 역할을 바꿔 주세요.",
  admin_owner_retry: "그 사이 소유자가 바뀌었어요. 화면을 새로 열고 다시 해 주세요.",
  admin_owner_same: "이미 이 사람이 소유자예요.",
  admin_member_blocked: "이 가계부에서 차단된 사람이에요. 참여자 표에서 역할을 먼저 바꿔 주세요.",
  admin_member_merged: "통합된 이전 계정이에요. 통합된 쪽 계정의 회원 번호로 넣어 주세요.",
  admin_member_user_missing: "그 사람의 계정을 찾지 못했어요. 회원 번호를 다시 받아 주세요.",
  admin_member_is_owner: "이미 소유자예요. 소유자 역할은 ‘소유자 바꾸기’ 로 옮겨 주세요.",
  admin_member_exists: "이미 같은 역할로 참여 중이에요.",
  admin_member_code_not_found: "그 회원 번호의 사람을 찾지 못했어요. 회원 번호는 그 사람이 ‘내 계정·보안’ 화면을 연 뒤이거나 최근 가입한 500명 안일 때만 찾을 수 있어요. 그 사람에게 ‘내 계정·보안’ 화면을 한 번 열어 달라고 한 뒤 다시 찾아 주세요.",
  admin_member_code_ambiguous: "이 회원 번호에 맞는 사람이 둘 이상이에요. 번호만으로는 넣지 않아요 — 사용자 화면에서 이름·가입일로 사람을 확인해 주세요.",
  admin_member_code_mismatch: "확인한 사람과 회원 번호가 맞지 않아 넣지 않았어요. 회원 번호로 다시 찾아 주세요.",
  admin_role_invalid: "고를 수 없는 역할이에요.",
  admin_find_url_no_id: "붙여 넣은 주소에서 가계부 id·회원 번호를 찾지 못했어요. 주소의 채팅 키로는 찾지 않아요.",
  admin_logs_cleared: "지운 가계부에 남아 있던 줄을 정리했어요.",
  deleted_logs_left: "가계부는 영구 삭제했어요. 다만 이 가계부의 처리 기록 줄(참여자 id 가 들어 있어요)을 지우지 못했어요 — 아래 ‘남은 처리 기록 지우기’ 를 눌러 주세요.",
  owner_transfer_rolled_back: "소유자를 바꾸지 못해 원래대로 돌려놓았어요. 잠시 뒤 다시 해 주세요.",
  member_code_invalid: "회원 번호는 MB-XXXX-XXXX 꼴이에요.",
  member_code_unavailable: "회원 번호를 계산할 수 없어요. 운영 설정을 확인해 주세요.",
  member_code_lookup_failed: "회원 번호로 찾다가 기억해 둔 번호나 최근 사용자 목록을 읽지 못해, 같은 번호의 다른 사람이 없는지 확인할 수 없어요. 잠시 뒤 다시 해 주세요.",
  admin_household_not_found: "그 가계부를 찾지 못했어요. 이미 지웠거나 id 가 틀렸어요.",
  admin_action_failed: "처리하지 못했어요. 잠시 뒤 다시 해 주세요.",
  admin_busy: "이 가계부나 사람에 다른 처리가 진행 중이에요. 잠시 뒤 다시 해 주세요.",
  backup_rows_changed: "백업을 읽는 사이 기록이 바뀌었어요. 다시 받아 주세요.",
  backup_too_large: "기록이 4만 건을 넘어 CSV 한 파일로 만들 수 없어요. 백업센터에서 연도별 백업(JSON)으로 나눠 받아 주세요.",
  owner_transfer_partial: "소유자 바꾸기가 끝까지 되지 않아 지금 소유자가 여러 명이에요. 아래 ‘소유자 바꾸기’ 에서 남길 한 사람을 골라 주세요.",
  owner_transfer_unknown: "소유자 바꾸기 결과를 확인하지 못했어요. 화면을 새로 열어 소유자를 확인해 주세요 — 소유자가 여러 명이면 아래 ‘소유자 바꾸기’ 에서 남길 한 사람을 골라 주세요.",
  owner_transfer_unverified: "소유자를 바꿨지만 마지막 확인에서 소유자 목록을 읽지 못했어요. 화면을 새로 열어 소유자가 한 명인지 확인해 주세요.",
  admin_member_left_admin: "소유자로 넣지 못했어요. 넣는 중에 준 관리자 역할을 되돌리지 못했거나 되돌렸는지 확인하지 못했어요 — 참여자 표에서 그 사람의 역할을 보고, 관리자로 남아 있으면 내보내거나 역할을 바꿔 주세요.",
  household_delete_too_large: "이어진 단톡방·첫 기록 표식이 많아 한 요청의 저장소 호출 한도(50번) 안에서 지울 수 없어요. 가계부는 지우지 않았어요. 다시 눌러도 같은 이유로 멈추니, 이 가계부 id 를 적어 두고 따로 정리해야 해요.",
  // V22.9.154 재검토 #27: 지우지 않은 까닭을 가른다 — 위는 이 요청의 호출 몫, 아래 둘은 한 번에 읽을 수 있는 줄 수와 지울 범위.
  household_delete_rows_too_many: "참여자나 첫 기록 표식이 1,000개를 넘어 한 번에 다 읽을 수 없어요. 가계부는 지우지 않았어요. 다시 눌러도 같은 이유로 멈추니, 이 가계부 id 를 적어 두고 따로 정리해야 해요.",
  household_delete_scope_too_large: "이어진 단톡방이나 가져오기 기록이 1,000개를 넘어 한 번에 지울 수 없어요. 가계부는 지우지 않았어요. 다시 눌러도 같은 이유로 멈추니, 이 가계부 id 를 적어 두고 따로 정리해야 해요.",
  // V22.9.154 재검토 #6·#8: 삭제는 끝났는데 뒤따르는 정리 가운데 지우지 못한 줄이 남았다(공용 삭제 결과 cleanupPending).
  deleted_cleanup_left: "가계부는 지웠지만 정리하지 못한 줄이 남았어요(화면 기억·카카오톡 본인 확인·권한·채팅방 연결 표시 가운데). 아래 ‘남은 줄 정리’ 를 눌러 주세요.",
  // V22.9.154 재검토 #27: CSV — 4만 건을 넘은 것(backup_too_large)과 이 요청의 호출 몫이 모자란 것을 가른다.
  backup_budget: "한 요청의 저장소 호출 한도(50번) 안에서 기록을 끝까지 읽지 못해 CSV 를 만들지 않았어요. 백업센터에서 연도별 백업(JSON)으로 나눠 받아 주세요.",
  // V22.9.155: 가계부를 고르지 않은 기록 CSV(/admin/csv)는 모든 가계부를 내보내지 않고 기록 관리의 가계부 고르기로 돌려보낸다.
  admin_csv_household_required: "기록 CSV 는 가계부를 하나 고른 뒤 받을 수 있어요. 모든 가계부의 기록을 한꺼번에 내보내지 않아요.",
  // V22.9.155 Codex 처음 검토: 가계부를 고르지 않은 가져오기 이력 CSV 도 막고 그 화면의 가계부 고르기로 돌려보낸다.
  admin_import_csv_household_required: "가져오기 이력 CSV 는 가계부를 하나 고른 뒤 받을 수 있어요. 모든 가계부의 가져온 기록을 한꺼번에 내보내지 않아요.",
  // V22.9.156 C: 가계부를 고르지 않은 백업 파일(JSON) 주소도 모든 가계부를 내보내지 않고 백업 화면의 가계부 고르기로 돌려보낸다.
  admin_backup_household_required: "백업 파일(JSON)은 가계부를 하나 고른 뒤 받을 수 있어요. 모든 가계부를 한 파일로 내보내지 않아요.",
  // V22.9.156 Codex 처음 검토(P1): 주소에 서로 다른 가계부가 둘 이상 실린 화면·파일 요청(adminHouseholdChoiceV229156 의 many)은 어느 가계부도 읽지 않고
  // 그 화면의 가계부 고르기로 돌려보낸다(V22.9.155 관리 쓰기의 FORM_HOUSEHOLD_MANY_ERROR_V229155 와 같은 말투).
  admin_household_many: "가계부가 둘 이상 실려 열지 않았습니다. 가계부를 하나만 골라 주세요.",
  // V22.9.156 Codex 재검토(P1): 관리 상세의 쓰기 폼(이름·소유자·역할·내보내기·회원 번호로 넣기·영구 삭제·남은 줄 정리)에 주소·폼을 합쳐 서로 다른 가계부가
  // 둘 이상 실렸다 — 어느 가계부도 읽거나 바꾸지 않고 목록으로 돌려보낸다(어느 가계부의 상세로 돌아갈지 모른다).
  admin_household_many_write: "가계부가 둘 이상 실려 아무것도 바꾸지 않았습니다. 목록에서 가계부를 하나 골라 다시 해 주세요.",
  // V22.9.157 총무 기능 스위치(가계부 상세의 ‘총무 기능’ 판 — features/treasurer-settlement-v229157.js).
  treasurer_on: "총무 기능을 켰어요.",
  treasurer_off: "총무 기능을 껐어요.",
  treasurer_same: "이미 그 상태예요.",
  treasurer_unreadable: "총무 기능 상태를 읽지 못해 바꾸지 않았어요.",
  treasurer_failed: "총무 기능을 바꾸지 못했어요. 잠시 뒤 다시 해 주세요.",
};

const ADMIN_CONSOLE_LOG_LABELS_V229154 = {
  rename: "이름 바꿈", owner: "소유자 바꿈", owner_partial: "소유자 바꾸기(끝나지 않음)", owner_unknown: "소유자 바꾸기(결과 확인 못 함)",
  owner_unverified: "소유자 바꿈(마지막 확인 못 함)", add: "회원 번호로 넣음", role: "역할 바꿈", remove: "내보냄", delete: "영구 삭제",
  treasurer_on: "총무 기능 켬", treasurer_off: "총무 기능 끔",
};

// 화면 안 style(새 1년 캐시 자산 없음). 좁은 화면(720px 이하)에서는 표 한 줄이 카드 한 장이 되고 칸 이름이 앞에 붙는다.
const ADMIN_CONSOLE_PAGE_STYLE_V229154 = `<style id="adcPageStyleV229154">`
  + `body.adcPage{margin:0;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;font-size:15px;line-height:1.5;-webkit-text-size-adjust:100%}`
  + `.adcMain{max-width:1180px;margin:0 auto;padding:20px 24px 56px;box-sizing:border-box}`
  + `.adcMain h1{margin:6px 0 4px;font-size:22px;line-height:1.3;word-break:keep-all;overflow-wrap:anywhere}`
  + `.adcMain h2{margin:0 0 10px;font-size:16px}`
  + `.adcLead{margin:0 0 16px;color:#475569}`
  + `.adcPanel{margin:0 0 16px;padding:16px 18px;border:1px solid #e2e8f0;border-radius:14px;background:#fff;box-sizing:border-box;min-width:0}`
  + `.adcPanel.danger{border-color:#fecaca;background:#fffafa}`
  + `.adcGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;margin:0 0 16px}`
  + `.adcGrid>.adcPanel{margin:0}`
  + `.adcNotice{margin:0 0 14px;padding:10px 14px;border-radius:10px;font-weight:600}`
  + `.adcNotice.adcOk{border:1px solid #a7f3d0;background:#ecfdf5;color:#065f46}`
  + `.adcNotice.adcErr{border:1px solid #fecaca;background:#fef2f2;color:#991b1b}`
  + `.adcNotice.adcInfo{border:1px solid #bfdbfe;background:#eff6ff;color:#1e3a8a;font-weight:500}`
  + `.adcFilters{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}`
  + `.adcFilters label,.adcField{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:13px;font-weight:600;color:#475569}`
  + `.adcMain input[type=text],.adcMain input[type=search],.adcMain input[type=date],.adcMain select{height:40px;min-height:40px;margin:0;padding:0 10px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#0f172a;font:inherit;font-size:15px;box-sizing:border-box;max-width:100%}`
  + `.adcBtn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;margin:0;padding:0 14px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#0f172a;font:inherit;font-size:14px;font-weight:700;text-decoration:none;white-space:nowrap;cursor:pointer;box-sizing:border-box}`
  + `.adcBtn.primary{border-color:#2563eb;background:#2563eb;color:#fff}`
  + `.adcBtn.danger{border-color:#dc2626;background:#dc2626;color:#fff}`
  + `.adcBtn.small{min-height:34px;padding:0 10px;font-size:13px}`
  + `.adcInline{display:flex;flex-wrap:wrap;gap:8px;align-items:center}`
  + `.adcInline>input[type=text]{flex:1 1 200px;min-width:0}`
  + `.adcTableWrap{overflow-x:auto}`
  + `.adcTable{width:100%;border-collapse:collapse;font-size:14px}`
  + `.adcTable th{padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:12px;font-weight:700;text-align:left;white-space:nowrap}`
  + `.adcTable td{padding:10px;border-bottom:1px solid #f1f5f9;vertical-align:top;overflow-wrap:anywhere}`
  + `.adcTable tr.adcOwner td{background:#f8fbff}`
  + `.adcTable a{color:#1d4ed8;font-weight:700;text-decoration:none}`
  + `.adcTable a:hover{text-decoration:underline}`
  + `.adcBadge{display:inline-block;margin:0 0 0 6px;padding:1px 8px;border-radius:999px;font-size:12px;font-weight:700;vertical-align:1px;white-space:nowrap}`
  + `.adcBadge.room{background:#dbeafe;color:#1e40af}.adcBadge.personal{background:#dcfce7;color:#166534}.adcBadge.web{background:#f1f5f9;color:#334155}.adcBadge.role{background:#fef3c7;color:#92400e}`
  + `.adcMono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;color:#475569}`
  + `.adcMuted{color:#64748b;font-size:13px}`
  + `.adcFacts{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 14px;margin:0}`
  + `.adcFacts dt{color:#64748b;font-size:13px}`
  + `.adcFacts dd{margin:0;min-width:0;overflow-wrap:anywhere}`
  + `.adcPager{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin:12px 0 0}`
  + `.adcRowForms{display:flex;flex-wrap:wrap;gap:6px;align-items:center}`
  + `.adcRowForms form{display:flex;gap:6px;align-items:center;margin:0}`
  + `.adcRowForms select{height:34px;min-height:34px;font-size:13px}`
  + `.adcHelp{margin:8px 0 0;padding:0 0 0 18px;color:#475569;font-size:14px}`
  + `@media (max-width:720px){`
  + `.adcMain{padding:14px 12px 48px}`
  + `.adcPanel{padding:14px}`
  + `.adcTable thead{display:none}`
  + `.adcTable,.adcTable tbody,.adcTable tr,.adcTable td{display:block;width:100%;box-sizing:border-box}`
  + `.adcTable tr{margin:0 0 10px;padding:8px 10px;border:1px solid #e2e8f0;border-radius:12px;background:#fff}`
  + `.adcTable td{display:flex;gap:10px;justify-content:space-between;align-items:flex-start;padding:5px 0;border:0;text-align:right}`
  + `.adcTable td::before{content:attr(data-label);flex:0 0 auto;color:#64748b;font-size:12px;font-weight:700;text-align:left}`
  + `.adcTable td.adcMainCell{display:block;text-align:left}`
  + `.adcTable td.adcMainCell::before{content:none}`
  + `.adcFacts{grid-template-columns:1fr;gap:2px}`
  + `.adcFacts dd{margin:0 0 8px}`
  + `.adcFilters>label{flex:1 1 140px}`
  + `}`
  + `</style>`;

// id 복사 단추(상세 화면). 클립보드가 막히면 글을 골라 둔다.
const ADMIN_CONSOLE_COPY_SCRIPT_V229154 = `<script id="adcCopyRuntime">(function(){document.addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("[data-adc-copy]");if(!b)return;var t=b.getAttribute("data-adc-copy")||"",s=document.getElementById("adcCopyStatus");function done(m){if(s)s.textContent=m;}function pick(){var el=document.getElementById("adcFullId");if(!el)return;var r=document.createRange();r.selectNodeContents(el);var sel=window.getSelection();sel.removeAllRanges();sel.addRange(r);done("id 를 골라 두었어요. 복사해 주세요.");}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(function(){done("복사했어요.");},pick);}else pick();});})();</script>`;

function adminConsoleKstV229154(value = "", withTime = true) {
  const time = Date.parse(String(value || ""));
  if (!Number.isFinite(time)) return "";
  const iso = new Date(time + 9 * 3600 * 1000).toISOString();
  return withTime ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

// 한국 날짜(YYYY-MM-DD)의 0시를 UTC 시각 글자로. dayOffset 1 이면 다음 날 0시(‘까지’ 를 그날 끝까지로 읽는다).
function adminConsoleKstDayStartIsoV229154(ymd = "", dayOffset = 0) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ""))) return "";
  const time = Date.parse(`${ymd}T00:00:00+09:00`);
  if (!Number.isFinite(time)) return "";
  return new Date(time + dayOffset * 86400000).toISOString();
}

function adminConsoleShortIdV229154(id = "") {
  return String(id || "").slice(0, 8);
}

// 종류: 단톡방 첫 기록이 만든 가계부(방 키로 만든 id 꼴 또는 ‘이 방의 공동 가계부’ 이름, 상세에서는 이어진 방이 있으면), 1:1 채팅 첫 기록이 만든
// ‘내 개인 가계부’, 그 밖(웹에서 만들었거나 이름을 바꾼 가계부)은 웹. 이름을 바꾼 1:1 가계부는 웹으로 보인다 — 목록 안내에 적는다.
function adminConsoleHouseholdKindV229154(household = {}, roomLinks = 0) {
  const id = String(household?.id || "");
  const name = String(household?.name || "").trim();
  if (ADMIN_CONSOLE_ROOM_ID_RE_V229154.test(id) || name === ADMIN_CONSOLE_ROOM_NAME_V229154 || Number(roomLinks || 0) > 0) return "room";
  if (name === ADMIN_CONSOLE_PERSONAL_NAME_V229154) return "personal";
  return "web";
}

function adminConsoleKindBadgeV229154(kind = "web") {
  const key = Object.hasOwn(ADMIN_CONSOLE_KIND_LABELS_V229154, kind) ? kind : "web";
  return `<span class="adcBadge ${key}">${escapeHtml(ADMIN_CONSOLE_KIND_LABELS_V229154[key])}</span>`;
}

// 계정 종류: 사용자 키의 머리(카카오 로그인·웹 계정·통합된 이전 계정 …, 머리 없는 채팅 키는 이 가계부의 종류로 단톡방·1:1 채팅) + 로그인 수단 표.
function adminConsoleAccountKindsV229154(key = "", providers = new Set(), householdKind = "") {
  const raw = String(key || "");
  const kinds = [];
  if (!raw) kinds.push("키 없음");
  else if (/^(?:kakao_login|local_web|app_user|plusfriend|merged):/.test(raw)) kinds.push(identityTypeLabel(raw));
  else kinds.push(householdKind === "room" ? "단톡방 채팅" : householdKind === "personal" ? "1:1 채팅" : "카톡 채팅");
  if (providers.has("kakao") && !kinds.includes("카카오 웹 로그인")) kinds.push("카카오 로그인");
  if (providers.has("local")) kinds.push("비밀번호");
  return kinds;
}

function adminConsoleMessageV229154(code = "") {
  const key = String(code || "").trim();
  if (!key) return "";
  if (Object.hasOwn(ADMIN_CONSOLE_MESSAGES_V229154, key)) return ADMIN_CONSOLE_MESSAGES_V229154[key];
  // 옛 처리기(역할 바꾸기·내보내기)가 돌려주는 한국어 안내는 그대로, 코드면 가계부 화면의 안내 표를 쓴다.
  if (/[가-힣]/.test(key)) return key.slice(0, 200);
  if (/^[a-z0-9_]{1,60}$/.test(key)) return householdPageMessage(key) || ADMIN_CONSOLE_MESSAGES_V229154.admin_action_failed;
  return ADMIN_CONSOLE_MESSAGES_V229154.admin_action_failed;
}

function adminConsoleNoticeV229154(url) {
  const msg = adminConsoleMessageV229154(url?.searchParams?.get("msg") || "");
  const err = adminConsoleMessageV229154(url?.searchParams?.get("err") || "");
  // 처리는 됐는데 처리 기록 줄을 못 쓴 때(요청의 DB 호출 몫이 모자랐거나 저장 실패) — 운영자가 ‘기록 없음’ 과 ‘안 함’ 을 가르게 따로 알린다.
  const logMissed = url?.searchParams?.get("log") === "missed"
    ? `<div class="adcNotice adcInfo" role="status">처리는 끝났지만 처리 기록 줄을 남기지 못했어요(요청 한도 또는 저장 실패). 운영 사건(admin_console_log_missed)에 남겼어요.</div>` : "";
  return `${msg ? `<div class="adcNotice adcOk" role="status">${escapeHtml(msg)}</div>` : ""}${err ? `<div class="adcNotice adcErr" role="alert">${escapeHtml(err)}</div>` : ""}${logMissed}`;
}

// head: 화면 하나만 쓰는 style 을 틀 style 뒤에 더한다(V22.9.155 관리 홈·가계부 고르기).
function adminConsolePageV229154({ title = "관리", active = "find", householdId = "", query = "", lead = "", body = "", url = null, extraScript = "", head = "" } = {}) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>`
    + `<meta name="robots" content="noindex,nofollow"/><meta name="color-scheme" content="light"/><title>${escapeHtml(title)} · 관리</title>${ADMIN_CONSOLE_PAGE_STYLE_V229154}${head}</head>`
    + `<body class="adcPage">${renderAdminConsoleNavV229154(active, { scope: "admin", householdId, adminQuery: query })}`
    + `<main class="adcMain" id="adcMain"><h1>${escapeHtml(title)}</h1>${lead ? `<p class="adcLead">${lead}</p>` : ""}${adminConsoleNoticeV229154(url)}${body}</main>${extraScript}</body></html>`;
}

function adminConsoleErrorPageV229154(url, title, text, status = 503, active = "find") {
  return htmlResponse(adminConsolePageV229154({ title, active, url, body: `<div class="adcNotice adcErr" role="alert">${escapeHtml(text)}</div><p><a class="adcBtn" href="/admin/find">찾기로</a> <a class="adcBtn" href="/admin/households">가계부 목록</a></p>` }), status);
}

// 정확한 수(HEAD + count=exact) 한 번. 응답에 수가 없으면 null — 예전 셈 함수처럼 목록 전체를 다시 읽지 않는다(요청당 DB 호출 상한).
function adminConsoleCountV229154(env, path) {
  return adminExactCountV229154(env, path);
}

// PostgREST ilike 글: 패턴 기호(*·%)·목록 기호는 빼고, 한 글자 기호(_)는 글자 그대로 찾게 \_ 로(Codex 처음 검토 P2 — ‘a_b’ 가 ‘axb’ 에 걸렸다).
function adminConsoleNameTextV229154(raw = "") {
  return String(raw || "").replace(/[*%,()"\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
}

function adminConsoleIlikeV229154(name = "") {
  return encodeURIComponent(`*${String(name || "").replace(/_/g, "\\_")}*`);
}

// 붙여 넣은 글은 어떤 정규식보다 먼저 이 길이로 자른다(Codex 재검토 P2 #21·#9).
function adminConsoleCapV229154(text = "") {
  return String(text ?? "").slice(0, ADMIN_CONSOLE_TEXT_CAP_V229154);
}

// 값이 uuid 전체와 정확히 같을 때만 소문자 uuid, 회원 번호 꼴 전체일 때만 표준 회원 번호(MB-XXXX-XXXX). 글 안의 일부는 읽지 않는다.
function adminConsoleExactUuidV229154(value = "") {
  const raw = String(value ?? "").trim();
  return raw.length === 36 && ADMIN_CONSOLE_UUID_RE_V229154.test(raw) ? raw.toLowerCase() : "";
}

function adminConsoleExactMemberCodeV229154(value = "") {
  const raw = String(value ?? "").trim();
  if (raw.length > 14 || !/^MB[-\s]?[0-9A-Za-z]{4}[-\s]?[0-9A-Za-z]{4}$/i.test(raw)) return "";
  return normalizeMemberCodeV229121(raw) || "";
}

// 붙여 넣은 주소에는 채팅 키(botUserKey·botGroupKey …)가 함께 올 수 있다(Codex 처음 검토 P1). 주소 꼴이면 허용한 식별자만 새로 골라 찾기 칸·결과 화면·
// 브라우저 기록·로그인 복귀 주소에 원문이 남지 않게 한다. 판별은 선형이다(Codex 재검토 P2 #21·#9 — 예전 정규식은 가변 길이 영문 구간 둘을 겹쳐 되짚었고,
// ‘chatmonkey’ 같은 보통 낱말도 ‘chat…key’ 로 주소 꼴이 되어 로그인 이름 찾기 전에 버려졌다): 길이를 먼저 자르고, 고정된 글자 찾기(://·malhaebook.com·
// www.·/ 로 시작·알려진 채팅 키 이름)와 경계가 정해진 짧은 식 하나(맨 앞이나 공백·?·& 뒤의 이름=값)만 본다.
function adminConsoleLooksLikeUrlV229154(text = "") {
  const lower = adminConsoleCapV229154(text).toLowerCase();
  if (lower.includes("://") || lower.includes("malhaebook.com")) return true;
  const lead = lower.trimStart();
  if (lead.startsWith("www.") || lead.startsWith("/")) return true;
  if (ADMIN_CONSOLE_SECRET_NAMES_V229154.some((name) => lower.includes(name))) return true;
  return /(?:^|[\s?&])[a-z_][a-z0-9_.-]{0,40}=/.test(lower);
}

// 낱말 하나를 주소로 읽는다: 경로와 칸(이름·값 쌍). 주소 꼴 낱말이 아니면 null, 읽을 수 없으면 빈 결과.
function adminConsoleParseUrlTokenV229154(token = "") {
  const text = String(token || "");
  const lower = text.toLowerCase();
  const urlish = lower.includes("://") || lower.startsWith("www.") || lower.startsWith("/") || lower.includes("malhaebook.com") || text.includes("?") || text.includes("=");
  if (!urlish) return null;
  let parsed = null;
  try {
    if (lower.includes("://")) parsed = new URL(text);
    else if (lower.startsWith("/")) parsed = new URL(text, "https://malhaebook.com");
    else if (text.includes("?") || lower.startsWith("www.") || lower.includes("malhaebook.com")) parsed = new URL(`https://${text}`);
  } catch (_) {
    parsed = null;
  }
  if (parsed) return { path: parsed.pathname, params: [...parsed.searchParams] };
  // 이름=값 만 붙여 넣은 글(household_id=…&month=…).
  if (text.includes("=")) {
    try { return { path: "", params: [...new URLSearchParams(text.startsWith("?") ? text.slice(1) : text)] }; } catch (_) { return { path: "", params: [] }; }
  }
  return { path: "", params: [] };
}

// 주소 꼴 글에서 찾을 값만 새로 만든다(Codex 재검토 P1 #9 — 예전에는 원문 어디서나 uuid 꼴을 뽑아 다른 칸(채팅 키 칸 포함)에 든 uuid 꼴 값도 결과 주소에
// 옮겼다): 주소 낱말은 허용한 칸(household_id·room·id·user_id 는 uuid 전체, member_code·id·user_id 는 회원 번호 전체)과 관리 화면 경로
// (/admin/households/<uuid>·/admin/users/<uuid 또는 회원 번호>)만 읽는다. 주소가 아닌 낱말은 낱말 전체가 uuid·회원 번호일 때만 읽고, 채팅 키 이름이 든
// 낱말과 그 바로 뒤 낱말(‘botUserKey: …’)은 읽지 않는다. id 5개·회원 번호 2개까지.
function adminConsoleSafeQueryV229154(raw = "") {
  const text = adminConsoleCapV229154(raw).trim();
  if (!text || !adminConsoleLooksLikeUrlV229154(text)) return text.slice(0, 300);
  const ids = [];
  const codes = [];
  const addId = (value) => { const id = adminConsoleExactUuidV229154(value); if (id && !ids.includes(id)) ids.push(id); return Boolean(id); };
  const addCode = (value) => { const code = adminConsoleExactMemberCodeV229154(value); if (code && !codes.includes(code)) codes.push(code); return Boolean(code); };
  let previousSecret = false;
  for (const token of text.split(/\s+/)) {
    if (!token) continue;
    const lower = token.toLowerCase();
    const secret = ADMIN_CONSOLE_SECRET_NAMES_V229154.some((name) => lower.includes(name));
    const parsed = adminConsoleParseUrlTokenV229154(token);
    if (parsed) {
      for (const [name, value] of parsed.params) {
        const field = String(name || "").toLowerCase();
        if (ADMIN_CONSOLE_URL_ID_FIELDS_V229154.has(field) && addId(value)) continue;
        if (ADMIN_CONSOLE_URL_CODE_FIELDS_V229154.has(field)) addCode(value);
      }
      const parts = parsed.path.split("/");
      if (parts.length === 4 && parts[0] === "" && parts[1] === "admin" && (parts[2] === "households" || parts[2] === "users")) {
        let segment = "";
        try { segment = decodeURIComponent(parts[3]); } catch (_) { segment = ""; }
        if (!addId(segment) && parts[2] === "users") addCode(segment);
      }
    } else if (!secret && !previousSecret && !addId(token)) {
      addCode(token);
    }
    previousSecret = secret;
  }
  return [...ids.slice(0, 5), ...codes.slice(0, 2)].join(" ");
}

// uuid 앞자리 → id 범위. uuid 는 바이트 순서 = 16진 글자 순서라 앞자리를 0 과 f 로 채운 두 값 사이가 그 앞자리로 시작하는 id 다.
function adminConsoleUuidRangeV229154(prefix = "") {
  const raw = String(prefix || "").trim().toLowerCase();
  if (!/^[0-9a-f-]{6,35}$/.test(raw)) return null;
  // 줄표는 uuid 의 자리(8·13·18·23번째)에만 올 수 있다.
  for (let i = 0; i < raw.length; i += 1) if ((raw[i] === "-") !== [8, 13, 18, 23].includes(i)) return null;
  const hex = raw.replace(/-/g, "");
  if (hex.length < 6 || hex.length >= 32) return null;
  const shape = (value) => `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20, 32)}`;
  return { low: shape(hex.padEnd(32, "0")), high: shape(hex.padEnd(32, "f")) };
}

// 찾기 칸의 글을 읽는다: uuid 전체(주소에서 줄인 것 포함), uuid 앞자리, 회원 번호(MB-XXXX-XXXX), 초대코드, 로그인 이름, 이름 일부.
// 주소 꼴 글은 여기 오기 전에 adminConsoleSafeQueryV229154 로 uuid·회원 번호만 남는다(그때 url: true — 로그인 이름·이름으로는 찾지 않는다).
function adminConsoleFindTargetsV229154(raw = "", { url = false } = {}) {
  const q = String(raw || "").trim().slice(0, 300);
  const out = { q, ids: [], prefix: "", member: "", invite: "", name: "", login: "", url };
  if (!q) return out;
  // 가계부·사용자 번호 칸은 uuid 형이라 uuid 꼴만 읽는다(다른 글자는 저장소가 형 변환 오류로 답한다). 주소 안의 household_id=·room=·경로의 번호가 모두 이 꼴이다.
  out.ids = [...new Set((q.match(ADMIN_CONSOLE_UUID_G_RE_V229154) || []).map((id) => id.toLowerCase()))].slice(0, 5);
  const memberMatch = q.match(/\bMB[-\s]?[0-9A-Za-z]{4}[-\s]?[0-9A-Za-z]{4}\b/i) || q.match(/^[0-9A-Za-z]{4}-[0-9A-Za-z]{4}$/);
  if (memberMatch) out.member = normalizeMemberCodeV229121(memberMatch[0]);
  if (url) return out;
  // 로그인 이름은 등록과 같은 정규화(NFKC·공백 하나·소문자, 2~80자)로 정확히 찾는다 — 한글·공백이 든 이름과 회원 번호·uuid 꼴 이름도(Codex 처음 검토 P2).
  const login = normalizeLocalLoginName(q);
  if (login.length >= 2) out.login = login;
  if (out.ids.length || out.member) return out;
  if (adminConsoleUuidRangeV229154(q)) out.prefix = q.toLowerCase();
  const invite = q.replace(/^가계부\s*연결\s*/, "").trim();
  if (/^[A-Za-z0-9]{6,12}$/.test(invite)) out.invite = invite.toUpperCase();
  const name = adminConsoleNameTextV229154(q);
  if (name) out.name = name;
  return out;
}

// hrefOf(id): 가계부 줄이 갈 주소(V22.9.155 가계부 고르기·찾기 for — 그 옛 탭). 없으면 가계부 상세.
function adminConsoleHouseholdRowsHtmlV229154(rows = [], { owners = new Map(), counts = null, codes = new Map(), hrefOf = null } = {}) {
  return rows.map((h) => {
    const id = String(h.id || "");
    const href = typeof hrefOf === "function" ? escapeHtml(hrefOf(id)) : `/admin/households/${encodeURIComponent(id)}`;
    const kind = adminConsoleHouseholdKindV229154(h);
    const owner = owners.get(id);
    const ownerHtml = owner
      ? `${escapeHtml(owner.nickname || "이름 없음")}${owner.more ? ` <span class="adcMuted">외 ${owner.more}명</span>` : ""}${codes.get(owner.id) ? `<br/><span class="adcMono">${escapeHtml(codes.get(owner.id))}</span>` : ""}`
      : `<span class="adcMuted">${owners.size || counts ? "없음" : "-"}</span>`;
    const count = counts ? (Object.hasOwn(counts, id) ? `${counts[id]}명` : "-") : "-";
    return `<tr><td class="adcMainCell" data-label="가계부"><a href="${href}">${escapeHtml(h.name || "이름 없음")}</a>${adminConsoleKindBadgeV229154(kind)}<br/><span class="adcMono" title="${escapeHtml(id)}">${escapeHtml(adminConsoleShortIdV229154(id))}</span>${h.invite_code ? ` <span class="adcMuted">초대 ${escapeHtml(h.invite_code)}</span>` : ""}</td>`
      + `<td data-label="만든 날">${escapeHtml(adminConsoleKstV229154(h.created_at)) || "-"}</td><td data-label="소유자">${ownerHtml}</td><td data-label="참여자">${escapeHtml(count)}</td></tr>`;
  }).join("");
}

function adminConsoleHouseholdTableV229154(rows = [], extra = {}) {
  if (!rows.length) return `<p class="adcMuted">맞는 가계부가 없어요.</p>`;
  return `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>가계부</th><th>만든 날</th><th>소유자</th><th>참여자</th></tr></thead><tbody>${adminConsoleHouseholdRowsHtmlV229154(rows, extra)}</tbody></table></div>`;
}

function adminConsoleUserTableV229154(users = [], codes = new Map()) {
  if (!users.length) return `<p class="adcMuted">맞는 사용자가 없어요.</p>`;
  const rows = users.map((u) => {
    const id = String(u.id || "");
    return `<tr><td class="adcMainCell" data-label="사용자"><a href="/admin/users/${encodeURIComponent(id)}">${escapeHtml(u.nickname || "이름 없음")}</a><br/><span class="adcMono">${escapeHtml(adminConsoleShortIdV229154(id))}</span></td>`
      + `<td data-label="회원 번호"><span class="adcMono">${escapeHtml(codes.get(id) || "-")}</span></td><td data-label="계정">${escapeHtml(identityTypeLabel(String(u.kakao_user_key || "")))}</td><td data-label="가입">${escapeHtml(adminConsoleKstV229154(u.created_at, false)) || "-"}</td></tr>`;
  }).join("");
  return `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>사용자</th><th>회원 번호</th><th>계정</th><th>가입</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

const ADMIN_CONSOLE_FIND_HELP_V229154 = `<ul class="adcHelp"><li>사용자가 보낸 주소를 그대로 붙여 넣어도 돼요(…household_id=… · …/my?room=…).</li>`
  + `<li>가계부 id 전체 또는 앞 8자리, 회원 번호(MB-XXXX-XXXX), 초대코드, 로그인 이름</li>`
  + `<li>가계부 이름·사용자 이름의 일부(가계부 안에서 붙는 ‘카카오사용자 1’ 같은 번호 이름은 저장된 이름이 아니라 찾지 못해요)</li></ul>`;

// 찾기 칸(맨 위 머리줄·사용자 화면)은 POST 로 보낸다 — 붙여 넣은 주소 원문이 주소창·브라우저 기록에 남지 않게 서버가 허용한 식별자만 남겨 GET 으로 넘긴다.
// V22.9.155: 가계부 고르기 화면(옛 탭)에서 온 찾기는 숨은 칸 for=<탭>(허용 목록만)을 GET 으로 이어 준다. 찾을 것이 없으면 그 고르기로 돌아간다.
async function handleAdminFindPostV229154(request) {
  let raw = "";
  let forTab = "";
  try {
    const form = await request.formData();
    raw = adminConsoleCapV229154(form.get("q") || "");
    forTab = adminChooserTargetV229155(form.get("for"));
  } catch (_) { raw = ""; forTab = ""; }
  const fromUrl = adminConsoleLooksLikeUrlV229154(raw);
  const safe = adminConsoleSafeQueryV229154(raw);
  if (!safe && forTab) return redirectResponse(adminChooserHrefV229155(forTab, "", "", fromUrl ? { err: "admin_find_url_no_id" } : {}));
  if (!safe) return redirectResponse(fromUrl ? "/admin/find?err=admin_find_url_no_id" : "/admin/find");
  return redirectResponse(`/admin/find?q=${encodeURIComponent(safe)}${fromUrl ? "&from=url" : ""}${forTab ? `&for=${forTab}` : ""}`);
}

async function handleAdminFindV229154(request, env, url) {
  const rawQ = adminConsoleCapV229154(url.searchParams.get("q") || "");
  // V22.9.155: for=<탭>(가계부 고르기에서 온 찾기) — 가계부 하나만 맞으면 상세 대신 그 탭으로, 여럿이면 결과 표의 가계부 링크가 그 탭으로 간다(사용자 결과는 그대로).
  const forTab = adminChooserTargetV229155(url.searchParams.get("for"));
  const forPart = forTab ? `&for=${forTab}` : "";
  // GET 으로 온 주소 꼴 글(즐겨찾기·직접 친 주소)도 같은 규칙으로 줄인 주소로 다시 보낸다 — 원문은 이 화면에 그리지 않는다.
  if (adminConsoleLooksLikeUrlV229154(rawQ)) {
    const safe = adminConsoleSafeQueryV229154(rawQ);
    if (!safe && forTab) return redirectResponse(adminChooserHrefV229155(forTab, "", "", { err: "admin_find_url_no_id" }));
    return redirectResponse(safe ? `/admin/find?q=${encodeURIComponent(safe)}&from=url${forPart}` : "/admin/find?err=admin_find_url_no_id");
  }
  const target = adminConsoleFindTargetsV229154(rawQ, { url: url.searchParams.get("from") === "url" });
  if (!target.q && forTab) {
    const err = String(url.searchParams.get("err") || "");
    return redirectResponse(adminChooserHrefV229155(forTab, "", "", { err }));
  }
  if (!target.q) {
    return htmlResponse(adminConsolePageV229154({ title: "찾기", active: "find", url, lead: "문의에 적힌 무엇이든 위 찾기 칸에 넣으세요.", body: `<section class="adcPanel"><h2>이렇게 찾을 수 있어요</h2>${ADMIN_CONSOLE_FIND_HELP_V229154}</section><p><a class="adcBtn" href="/admin/households">최근 가계부 보기</a> <a class="adcBtn" href="/admin/users">최근 사용자 보기</a></p>` }));
  }
  const households = new Map();
  const users = new Map();
  const notes = [];
  const hints = [];
  const addHouseholds = (rows) => { for (const row of safeArray(rows)) if (row?.id && !households.has(String(row.id))) households.set(String(row.id), row); };
  const addUsers = (rows) => { for (const row of safeArray(rows)) if (row?.id && !users.has(String(row.id))) users.set(String(row.id), row); };
  const read = (path) => supabase(env, path, { method: "GET" });
  const tasks = [];
  const hhSelect = "select=id,name,invite_code,created_at";
  const userSelect = "select=id,nickname,kakao_user_key,created_at";
  if (target.ids.length) {
    const list = target.ids.map((id) => encodeURIComponent(id)).join(",");
    tasks.push(read(`/rest/v1/households?id=in.(${list})&${hhSelect}`).then(addHouseholds));
    tasks.push(read(`/rest/v1/users?id=in.(${list})&${userSelect}`).then(addUsers));
  }
  const range = target.prefix ? adminConsoleUuidRangeV229154(target.prefix) : null;
  if (range) {
    const filter = `id=gte.${encodeURIComponent(range.low)}&id=lte.${encodeURIComponent(range.high)}&order=id.asc&limit=20`;
    tasks.push(read(`/rest/v1/households?${filter}&${hhSelect}`).then(addHouseholds));
    tasks.push(read(`/rest/v1/users?${filter}&${userSelect}`).then(addUsers));
  }
  if (target.member) {
    // 맞는 사람을 모두 본다(번호가 겹치면 둘 다 보이고 바로 넘어가지 않는다 — Codex 처음 검토 P1).
    tasks.push(memberCodeCandidatesV229154(env, target.member).then(async (found) => {
      if (!found.available) { notes.push(ADMIN_CONSOLE_MESSAGES_V229154.member_code_unavailable); return; }
      // 기억 줄이나 최근 500명 중 하나라도 읽지 못했으면 같은 번호의 다른 사람이 빠졌을 수 있다(Codex 재검토 P1 #3) — 알리고 한 사람으로 바로 넘어가지 않는다.
      if (found.incomplete) notes.push(ADMIN_CONSOLE_MESSAGES_V229154.member_code_lookup_failed);
      if (found.userIds.length > 1) notes.push("이 회원 번호에 맞는 사람이 둘 이상이에요. 이름·가입일·로그인 수단으로 확인해 주세요.");
      if (found.userIds.length) addUsers(await read(`/rest/v1/users?id=in.(${found.userIds.map((id) => encodeURIComponent(id)).join(",")})&${userSelect}`));
      else if (!found.incomplete) hints.push(ADMIN_CONSOLE_MESSAGES_V229154.admin_member_code_not_found);
    }));
  }
  if (target.invite) tasks.push(read(`/rest/v1/households?invite_code=eq.${encodeURIComponent(target.invite)}&${hhSelect}&limit=5`).then(addHouseholds));
  if (target.login) {
    tasks.push(read(`/rest/v1/accountbook_user_identities?provider=eq.local&provider_subject=eq.${encodeURIComponent(target.login)}&select=user_id&limit=2`).then(async (rows) => {
      const ids = [...new Set(safeArray(rows).map((row) => String(row?.user_id || "")).filter((id) => ADMIN_CONSOLE_ID_RE_V229154.test(id)))];
      if (ids.length) addUsers(await read(`/rest/v1/users?id=in.(${ids.map(encodeURIComponent).join(",")})&${userSelect}`));
    }));
  }
  if (target.name) {
    const pattern = adminConsoleIlikeV229154(target.name);
    tasks.push(read(`/rest/v1/households?name=ilike.${pattern}&${hhSelect}&order=created_at.desc,id.desc&limit=20`).then(addHouseholds));
    tasks.push(read(`/rest/v1/users?nickname=ilike.${pattern}&${userSelect}&order=created_at.desc,id.desc&limit=20`).then(addUsers));
  }
  const settled = await Promise.allSettled(tasks);
  if (settled.some((item) => item.status === "rejected")) notes.push("일부 찾기를 읽지 못했어요. 결과가 빠졌을 수 있어요.");
  const total = households.size + users.size;
  if (total === 1 && !notes.length) {
    if (households.size && forTab) return redirectResponse(adminChooserHrefV229155(forTab, [...households.keys()][0]));
    if (households.size) return redirectResponse(`/admin/households/${encodeURIComponent([...households.keys()][0])}`);
    return redirectResponse(`/admin/users/${encodeURIComponent([...users.keys()][0])}`);
  }
  const householdList = [...households.values()].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const userList = [...users.values()].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const codes = await memberCodesForUsersV229121(env, userList.map((u) => u.id));
  // 이름이 같은 가계부가 여럿 나오면 소유자·참여자 수로 가른다(목록과 같은 읽기 — 못 읽으면 그 칸만 비운다).
  let memberInfo = {};
  if (householdList.length) {
    try { memberInfo = await adminConsolePageMembersV229154(env, householdList); } catch (_) { memberInfo = {}; }
  }
  const how = [target.url ? "주소" : "", target.ids.length ? "id" : "", range ? "id 앞자리" : "", target.member ? "회원 번호" : "", target.invite ? "초대코드" : "", target.login ? "로그인 이름" : "", target.name ? "이름" : ""].filter(Boolean).join("·");
  const forNote = forTab ? `<div class="adcNotice adcInfo" role="status">가계부를 누르면 그 가계부의 ‘${escapeHtml(adminChooserLabelV229155(forTab))}’ 화면으로 가요.</div>` : "";
  const householdExtra = forTab ? { ...memberInfo, hrefOf: (id) => adminChooserHrefV229155(forTab, id) } : memberInfo;
  const body = `${notes.map((note) => `<div class="adcNotice adcErr" role="alert">${escapeHtml(note)}</div>`).join("")}${forNote}`
    + `<section class="adcPanel"><h2>가계부 ${households.size}곳</h2>${adminConsoleHouseholdTableV229154(householdList, householdExtra)}${households.size >= 20 ? `<p class="adcMuted">많이 맞아서 앞 20곳만 보여요. 더 길게 적거나 <a href="/admin/households?name=${encodeURIComponent(target.name)}">가계부 목록에서 거르세요</a>.</p>` : ""}</section>`
    + `<section class="adcPanel"><h2>사용자 ${users.size}명</h2>${adminConsoleUserTableV229154(userList, codes)}</section>`
    + (total ? "" : `<section class="adcPanel"><h2>찾지 못했어요</h2>${hints.map((hint) => `<div class="adcNotice adcInfo" role="status">${escapeHtml(hint)}</div>`).join("")}${ADMIN_CONSOLE_FIND_HELP_V229154}</section>`);
  return htmlResponse(adminConsolePageV229154({ title: "찾기 결과", active: "find", url, query: target.q, lead: `‘${escapeHtml(target.q)}’ 를 ${escapeHtml(how || "이름")}(으)로 찾았어요.`, body }));
}

// 목록 쪽 범위: 정확한 전체 수를 먼저 세어 마지막 쪽을 정하고, 넘친 쪽은 줄을 읽지 않고 안내한다(Codex 처음 검토 P2 — 예전에는 1,000쪽까지 빈 쪽이 열렸다).
// 셀 수 없으면 1,000쪽까지만 열고 다음 쪽은 한 줄 더 읽어 정한다. 1,000쪽에서는 ‘다음 쪽’ 을 두지 않고 까닭을 적는다(Codex 재검토 P2 #22 — 예전에는
// 1,000쪽에도 ‘다음 쪽’ 이 생겨 1,001쪽을 누르면 같은 1,000쪽이 다시 열렸다). capped: 셀 수 없어 마지막으로 여는 쪽, clamped: 그보다 뒤를 달라고 했다.
function adminConsolePagePlanV229154(requested, total) {
  const lastPage = Number.isFinite(total) ? Math.max(1, Math.ceil(total / ADMIN_CONSOLE_PAGE_SIZE_V229154)) : null;
  const page = lastPage === null ? Math.min(ADMIN_CONSOLE_UNCOUNTED_LAST_PAGE_V229154, requested) : requested;
  return {
    page,
    lastPage,
    overflow: lastPage !== null && page > lastPage,
    offset: (page - 1) * ADMIN_CONSOLE_PAGE_SIZE_V229154,
    capped: lastPage === null && page >= ADMIN_CONSOLE_UNCOUNTED_LAST_PAGE_V229154,
    clamped: lastPage === null && requested > ADMIN_CONSOLE_UNCOUNTED_LAST_PAGE_V229154,
  };
}

// 다음 쪽이 있는지: 정확한 수가 있으면 그 수로, 없으면 한 줄 더 읽은 결과로 — 셀 수 없어 마지막으로 여는 쪽(1,000쪽)에서는 두지 않는다.
function adminConsoleHasNextPageV229154(plan, fetched) {
  if (plan.lastPage !== null) return plan.page < plan.lastPage;
  return !plan.capped && fetched > ADMIN_CONSOLE_PAGE_SIZE_V229154;
}

// 셀 수 없어 1,000쪽에서 멈췄을 때의 안내(뒤에 더 있거나 그보다 뒤 쪽을 달라고 했을 때만).
function adminConsoleCappedNoteV229154(plan, fetched, where) {
  if (!plan.capped || !(fetched > ADMIN_CONSOLE_PAGE_SIZE_V229154 || plan.clamped)) return "";
  const last = ADMIN_CONSOLE_UNCOUNTED_LAST_PAGE_V229154.toLocaleString("ko-KR");
  return `<div class="adcNotice adcInfo" role="status">${escapeHtml(`전체 수를 세지 못해 ${last}쪽까지만 열어요${plan.clamped ? ` — ${plan.page.toLocaleString("ko-KR")}쪽을 보여요` : ""}. ${where}`)}</div>`;
}

function adminConsoleOverflowHtmlV229154(plan, total, unit, href) {
  const text = total ? `${plan.page.toLocaleString("ko-KR")}쪽은 없어요. 전체 ${total.toLocaleString("ko-KR")}${unit}은 ${plan.lastPage.toLocaleString("ko-KR")}쪽까지예요.` : `${plan.page.toLocaleString("ko-KR")}쪽은 없어요. 맞는 것이 없어요.`;
  return `<div class="adcNotice adcInfo" role="status">${escapeHtml(text)}</div><p class="adcInline">${total ? `<a class="adcBtn primary" href="${escapeHtml(href(plan.lastPage))}">마지막 쪽(${plan.lastPage.toLocaleString("ko-KR")}쪽)</a>` : ""}<a class="adcBtn" href="${escapeHtml(href(1))}">첫 쪽</a></p>`;
}

// 쪽 하나의 소유자·참여자 수: 그 쪽 가계부들의 참여 행을 한 번(1,000줄 넘으면 다음 쪽)에 읽는다.
async function adminConsolePageMembersV229154(env, households = []) {
  const ids = households.map((h) => String(h.id || "")).filter((id) => ADMIN_CONSOLE_ID_RE_V229154.test(id));
  const counts = Object.create(null);
  const ownerIds = new Map();
  if (!ids.length) return { counts, owners: new Map(), codes: new Map() };
  for (const id of ids) counts[id] = 0;
  const rows = await fetchPostgrestRows(env, `/rest/v1/household_members?household_id=in.(${ids.join(",")})&select=household_id,user_id,role,created_at&order=household_id.asc,created_at.asc,user_id.asc`, { pageSize: 1000, maxRows: 5000 });
  const seen = new Set();
  for (const row of safeArray(rows)) {
    const hid = String(row?.household_id || "");
    const uid = String(row?.user_id || "");
    if (!hid || !uid || seen.has(`${hid}|${uid}`) || !Object.hasOwn(counts, hid)) continue;
    seen.add(`${hid}|${uid}`);
    counts[hid] += 1;
    if (String(row.role || "") === "owner") {
      if (!ownerIds.has(hid)) ownerIds.set(hid, []);
      ownerIds.get(hid).push(uid);
    }
  }
  const allOwnerIds = [...new Set([...ownerIds.values()].flat())];
  const userRows = allOwnerIds.length ? await fetchRowsByPlainIds(env, "users", allOwnerIds, "id,nickname,kakao_user_key") : [];
  const usersById = new Map(safeArray(userRows).map((user) => [String(user.id || ""), user]));
  const owners = new Map();
  for (const [hid, list] of ownerIds) {
    const user = usersById.get(list[0]) || { id: list[0], nickname: "" };
    owners.set(hid, { id: list[0], nickname: user.nickname || "", more: list.length - 1 });
  }
  const codes = await memberCodesForUsersV229121(env, allOwnerIds);
  return { counts, owners, codes };
}

// 가계부 목록 거르기 폼(POST): 받은 칸을 확인한 GET 주소로 보낸다 — 이름 칸에 붙여 넣은 주소(채팅 키가 함께 올 수 있다)가 주소창·브라우저 기록에 남지 않게
// 찾기 칸과 같이 POST 로 받는다(Codex 처음 검토 P1). 주소 꼴이면 허용한 식별자만 남겨 찾기로 보낸다.
async function handleAdminHouseholdListPostV229154(request) {
  let form = null;
  try { form = await request.formData(); } catch (_) { form = null; }
  const rawName = adminConsoleCapV229154(form?.get("name") || "");
  if (adminConsoleLooksLikeUrlV229154(rawName)) {
    const safe = adminConsoleSafeQueryV229154(rawName);
    return redirectResponse(safe ? `/admin/find?q=${encodeURIComponent(safe)}&from=url` : "/admin/find?err=admin_find_url_no_id");
  }
  const params = new URLSearchParams();
  const name = adminConsoleNameTextV229154(rawName);
  if (name) params.set("name", name);
  for (const key of ["from", "to"]) {
    const value = String(form?.get(key) || "");
    if (adminConsoleKstDayStartIsoV229154(value)) params.set(key, value);
  }
  const kind = String(form?.get("kind") || "");
  if (Object.hasOwn(ADMIN_CONSOLE_KIND_LABELS_V229154, kind)) params.set("kind", kind);
  const text = params.toString();
  return redirectResponse(`/admin/households${text ? `?${text}` : ""}`);
}

async function handleAdminHouseholdListV229154(request, env, url) {
  const rawName = adminConsoleCapV229154(url.searchParams.get("name") || "");
  // 이름 칸에 붙여 넣은 주소(채팅 키가 함께 올 수 있다)는 이 화면에 그리지 않고 찾기로 넘긴다(허용한 식별자만 남긴 주소).
  if (adminConsoleLooksLikeUrlV229154(rawName)) {
    const safe = adminConsoleSafeQueryV229154(rawName);
    return redirectResponse(safe ? `/admin/find?q=${encodeURIComponent(safe)}&from=url` : "/admin/find?err=admin_find_url_no_id");
  }
  const requested = Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1)) || 1);
  const name = adminConsoleNameTextV229154(rawName);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(url.searchParams.get("from") || "")) ? String(url.searchParams.get("from")) : "";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(url.searchParams.get("to") || "")) ? String(url.searchParams.get("to")) : "";
  const kindParam = String(url.searchParams.get("kind") || "");
  const kind = Object.hasOwn(ADMIN_CONSOLE_KIND_LABELS_V229154, kindParam) ? kindParam : "";
  const filters = [];
  if (name) filters.push(`name=ilike.${adminConsoleIlikeV229154(name)}`);
  if (from) filters.push(`created_at=gte.${encodeURIComponent(adminConsoleKstDayStartIsoV229154(from))}`);
  if (to) filters.push(`created_at=lt.${encodeURIComponent(adminConsoleKstDayStartIsoV229154(to, 1))}`);
  const filterQuery = filters.map((item) => `&${item}`).join("");
  const total = await adminConsoleCountV229154(env, `/rest/v1/households?select=id${filterQuery}&limit=1`);
  const plan = adminConsolePagePlanV229154(requested, total);
  const page = plan.page;
  const keep = (overrides = {}) => {
    const params = new URLSearchParams();
    const values = { name, from, to, kind, page: String(page), ...overrides };
    for (const [key, value] of Object.entries(values)) if (value && !(key === "page" && value === "1")) params.set(key, value);
    const text = params.toString();
    return `/admin/households${text ? `?${text}` : ""}`;
  };
  const option = (value, label) => `<option value="${value}"${kind === value ? " selected" : ""}>${label}</option>`;
  const filtersHtml = `<form class="adcFilters" method="post" action="/admin/households"><label>이름에 든 글자<input type="search" name="name" value="${escapeHtml(name)}" placeholder="예: 공동, 여행"/></label>`
    + `<label>만든 날부터<input type="date" name="from" value="${escapeHtml(from)}"/></label><label>까지<input type="date" name="to" value="${escapeHtml(to)}"/></label>`
    + `<label>종류<select name="kind">${option("", "전체")}${option("room", "단톡방")}${option("personal", "1:1 개인")}${option("web", "웹")}</select></label>`
    + `<button class="adcBtn primary" type="submit">거르기</button>${name || from || to || kind ? ` <a class="adcBtn" href="/admin/households">처음으로</a>` : ""}</form>`
    + `<p class="adcMuted">종류는 이 쪽(${ADMIN_CONSOLE_PAGE_SIZE_V229154}곳) 안에서만 걸러요 — 만든 길(단톡방 첫 기록의 id 꼴·처음 이름)로 가려서, 이름을 바꾼 1:1 가계부는 웹으로 보여요. 이름·기간은 전체에서 걸러요.</p>`;
  const lead = "최근에 만든 가계부부터 보여요. 이름이 같아도 종류·id 앞자리·만든 날·소유자로 가를 수 있어요.";
  if (plan.overflow) {
    const body = `<section class="adcPanel">${filtersHtml}</section><section class="adcPanel">${adminConsoleOverflowHtmlV229154(plan, total, "곳", (p) => keep({ page: String(p) }))}</section>`;
    return htmlResponse(adminConsolePageV229154({ title: "가계부", active: "households", url, lead, body }));
  }
  let rows;
  try {
    // 최근 순(만든 시각 → 같은 시각이면 id)으로 한 쪽 + 1줄(셀 수 없을 때 다음 쪽이 있는지). 쪽마다 따로 읽으니 1,000줄 상한에 걸리지 않는다.
    rows = await supabase(env, `/rest/v1/households?select=id,name,invite_code,created_at${filterQuery}&order=created_at.desc,id.desc&limit=${ADMIN_CONSOLE_PAGE_SIZE_V229154 + 1}&offset=${plan.offset}`, { method: "GET" });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_list_failed", severity: "warn", path: "/admin/households", method: "GET", detail: safeError(err) });
    return adminConsoleErrorPageV229154(url, "가계부", "가계부 목록을 읽지 못했어요. 잠시 뒤 다시 열어 주세요.", 503, "households");
  }
  const all = safeArray(rows);
  const pageRows = all.slice(0, ADMIN_CONSOLE_PAGE_SIZE_V229154);
  const hasNext = adminConsoleHasNextPageV229154(plan, all.length);
  const cappedNote = adminConsoleCappedNoteV229154(plan, all.length, "더 뒤의 가계부는 이름·만든 날로 걸러 찾아 주세요.");
  const shown = kind ? pageRows.filter((h) => adminConsoleHouseholdKindV229154(h) === kind) : pageRows;
  let extra = { owners: new Map(), counts: null, codes: new Map() };
  let memberNote = "";
  try {
    extra = await adminConsolePageMembersV229154(env, shown);
  } catch (err) {
    memberNote = `<div class="adcNotice adcErr" role="alert">소유자·참여자 수를 읽지 못했어요. 목록만 보여요.</div>`;
  }
  const start = pageRows.length ? plan.offset + 1 : 0;
  const end = plan.offset + pageRows.length;
  const totalText = Number.isFinite(total)
    ? `전체 ${total.toLocaleString("ko-KR")}곳 중 ${start.toLocaleString("ko-KR")}–${end.toLocaleString("ko-KR")} · ${page.toLocaleString("ko-KR")}/${plan.lastPage.toLocaleString("ko-KR")}쪽`
    : `${start}–${end}번째`;
  const pager = `<div class="adcPager"><span class="adcMuted">${escapeHtml(totalText)}${kind ? ` · 이 쪽에서 ${escapeHtml(ADMIN_CONSOLE_KIND_LABELS_V229154[kind])} ${shown.length}곳` : ""}</span><span class="adcInline">`
    + `${page > 1 ? `<a class="adcBtn" href="${escapeHtml(keep({ page: String(page - 1) }))}">이전 쪽</a>` : ""}${hasNext ? `<a class="adcBtn" href="${escapeHtml(keep({ page: String(page + 1) }))}">다음 쪽</a>` : ""}</span></div>`;
  const body = `<section class="adcPanel">${filtersHtml}</section>${memberNote}<section class="adcPanel">${adminConsoleHouseholdTableV229154(shown, extra)}${pager}${cappedNote}</section>`;
  return htmlResponse(adminConsolePageV229154({ title: "가계부", active: "households", url, lead, body }));
}

async function adminConsoleReadLogsV229154(env, householdId) {
  try {
    const rows = await supabase(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent(`${ADMIN_CONSOLE_LOG_PREFIX_V229154}${householdId}:*`)}&select=key,value&order=key.desc&limit=${ADMIN_CONSOLE_LOG_LIMIT_V229154}`, { method: "GET" });
    return safeArray(rows).map((row) => {
      let value = {};
      try { value = typeof row.value === "string" ? JSON.parse(row.value) : (row.value || {}); } catch (_) { value = {}; }
      return { key: String(row.key || ""), at: String(value.at || ""), action: String(value.action || ""), target: String(value.target || ""), role: String(value.role || "") };
    });
  } catch (_) {
    return null;
  }
}

// 처리 기록 한 줄. 값에는 한 일·대상 id·역할만 둔다(이름·채팅 글은 두지 않는다). 키는 시각 순으로 정렬되는 꼴이라 최근 20줄을 키 순서로 읽는다.
// 늘 그 가계부 잠금 안에서 부른다(지우기와 겹치지 않게 — 지우기도 같은 잠금 안에서 이 줄들을 지운다). reserve 는 이 줄 1 + 아직 풀지 않은 잠금 수다.
// 못 쓰면(요청의 DB 호출 몫이 모자라거나 저장 실패) 운영 사건 admin_console_log_missed 를 남기고 false — 화면은 ‘기록을 남기지 못했어요’ 를 띄운다.
async function adminConsoleLogV229154(env, householdId, entry = {}, reserve = 1) {
  const hid = String(householdId || "");
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(hid)) return false;
  if (!hasDatabaseRoom(env, reserve)) {
    rememberOpsEvent({ kind: "admin_console_log_missed", severity: "warn", path: "/admin/households", method: "POST", detail: `db call budget (${String(entry.action || "")})` });
    return false;
  }
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:.TZ]/g, "").slice(0, 17);
  const key = `${ADMIN_CONSOLE_LOG_PREFIX_V229154}${hid}:${stamp}-${crypto.randomUUID().slice(0, 8)}`;
  const value = { at: now.toISOString(), action: String(entry.action || ""), ...(entry.target ? { target: String(entry.target) } : {}), ...(entry.role ? { role: String(entry.role) } : {}) };
  try {
    await supabase(env, "/rest/v1/accountbook_settings", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ key, value: JSON.stringify(value) }) });
    return true;
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_log_missed", severity: "warn", path: "/admin/households", method: "POST", detail: safeError(err) });
    return false;
  }
}

function adminConsoleLogTableV229154(logs) {
  if (logs === null) return `<p class="adcMuted">처리 기록을 읽지 못했어요.</p>`;
  if (!logs.length) return `<p class="adcMuted">아직 관리자가 이 가계부에 한 일이 없어요.</p>`;
  const rows = logs.map((log) => `<tr><td data-label="시각">${escapeHtml(adminConsoleKstV229154(log.at)) || "-"}</td><td data-label="한 일">${escapeHtml(ADMIN_CONSOLE_LOG_LABELS_V229154[log.action] || log.action || "-")}${log.role ? ` <span class="adcBadge role">${escapeHtml(userHouseholdRoleLabel(log.role))}</span>` : ""}</td>`
    + `<td data-label="대상">${log.target ? `<a class="adcMono" href="/admin/users/${encodeURIComponent(log.target)}">${escapeHtml(adminConsoleShortIdV229154(log.target))}</a>` : "-"}</td></tr>`).join("");
  return `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>시각</th><th>한 일</th><th>대상</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function adminConsoleRoleSortV229154(a, b) {
  return ADMIN_CONSOLE_ROLE_ORDER_V229154.indexOf(a) - ADMIN_CONSOLE_ROLE_ORDER_V229154.indexOf(b);
}

// 상세의 참여자(Codex 처음 검토 P1 — 예전에는 참여 줄 전체를 한 번에 읽어 운영 API 가 1,000줄에서 잘랐고, 잘린 명단을 전체처럼 보였다):
// 정확한 수(HEAD) + 참여 순서 앞 100명 + 소유자(20명까지) + 승인 대기(50명까지)만 읽는다. 1,000명을 넘는 방도 소유자·승인 대기는 늘 보인다.
// 줄 모양은 fetchHouseholdMembers 와 같다(이름표 규칙 memberNameMap 이 같은 칸을 읽는다). 앞 100명 밖에서 온 줄은 beyond 표시.
async function adminConsoleDetailMembersV229154(env, householdId) {
  const base = `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}`;
  const select = "select=user_id,role,created_at&order=created_at.asc,user_id.asc";
  // 소유자·승인 대기는 보이는 수보다 한 줄 더 읽어 정말 넘쳤는지 가른다(Codex 재검토 P3 #1 — 예전에는 정확히 20명·50명이어도 ‘넘었다’ 고 했다).
  const [total, first, ownerRead, pendingRead, aliases] = await Promise.all([
    adminConsoleCountV229154(env, `${base}&select=user_id&limit=1`),
    supabase(env, `${base}&${select}&limit=${ADMIN_CONSOLE_MEMBER_SHOW_V229154}`, { method: "GET" }),
    supabase(env, `${base}&role=eq.owner&${select}&limit=${ADMIN_CONSOLE_OWNER_READ_LIMIT_V229154 + 1}`, { method: "GET" }),
    supabase(env, `${base}&role=eq.pending&${select}&limit=${ADMIN_CONSOLE_PENDING_SHOW_V229154 + 1}`, { method: "GET" }),
    fetchMemberAliasMap(env, householdId),
  ]);
  if (!Array.isArray(first) || !Array.isArray(ownerRead) || !Array.isArray(pendingRead)) throw new Error("admin_member_rows_invalid");
  const owners = ownerRead.slice(0, ADMIN_CONSOLE_OWNER_READ_LIMIT_V229154);
  const pending = pendingRead.slice(0, ADMIN_CONSOLE_PENDING_SHOW_V229154);
  const windowFull = first.length >= ADMIN_CONSOLE_MEMBER_SHOW_V229154;
  const firstIds = new Set(first.map((row) => String(row?.user_id || "")));
  const rows = dedupeMemberRowsByKey([...first, ...owners, ...pending], "user_id");
  const ids = rows.map((row) => String(row.user_id || "")).filter((uid) => ADMIN_CONSOLE_ID_RE_V229154.test(uid));
  const users = ids.length ? await fetchRowsByPlainIds(env, "users", ids, "id,nickname,kakao_user_key,created_at") : [];
  const usersById = new Map(safeArray(users).map((user) => [String(user.id || ""), user]));
  const list = rows.map((m) => {
    const user = usersById.get(String(m.user_id || "")) || {};
    const alias = usableMemberAliasV229152(aliases[m.user_id]);
    return {
      user_id: m.user_id || "",
      role: m.role || "member",
      nickname: alias || user.nickname || (m.role === "owner" ? "관리자" : "구성원"),
      base_nickname: user.nickname || "",
      display_alias: alias,
      kakao_user_key: user.kakao_user_key || "",
      created_at: m.created_at || user.created_at || "",
      beyond: windowFull && !firstIds.has(String(m.user_id || "")),
    };
  });
  const truncated = Number.isFinite(total) ? total > list.length : windowFull;
  return { total, list, truncated, ownerCapped: ownerRead.length > ADMIN_CONSOLE_OWNER_READ_LIMIT_V229154, pendingCapped: pendingRead.length > ADMIN_CONSOLE_PENDING_SHOW_V229154 };
}

// 이어진 단톡방 수(Codex 처음 검토 P2·재검토 P2 #25): 봇이 방 하나의 가계부를 고르는 규칙(getLinkedKakaoGroupHousehold·readKakaoGroupFirstSnapshot)과
// 같게 센다 — 그 방의 새 연결 줄을 방 키로 보완해 읽고(normalizeKakaoGroupLinkItem(값, 방 키) — 줄에 group_key 가 빠진 호환 꼴도 읽힌다), 줄이 있는데
// 읽을 수 없으면 그 방은 어디로도 가지 않고, 줄이 없을 때만 옛 연결표를 본다. 같은 방은 한 번. 못 읽으면 던진다(‘읽지 못함’).
//  · 새 연결 줄 키는 방 키의 해시라, group_key 가 빠진 줄은 옛 연결표의 방 키를 해시해 맞춰 본다. 어느 방 키인지 모르는 그런 줄도 그 방에서는 봇이
//    값의 가계부로 가므로(빠진 group_key 를 그 방 키로 채운다) 한 방으로 센다.
//  · 옛 연결표에서 이 가계부로 가는 방은 그 방의 새 연결 줄(값까지)을 읽어 같은 규칙으로 판정한다.
// V22.9.155 Codex 재검토(P1): 가계부를 고른 옛 관리 화면의 고정 머리는 종류(단톡방에 이어졌는지)만 알면 된다 — stopAtFirst 면 이어진 방을 하나 찾는
// 대로 끝내고, 옛 연결표의 방을 maxChunks 번(100곳씩) 대조해도 정하지 못하면 null(‘확인 못 함’)을 돌려 뒤의 기록 읽기 몫(요청당 DB 50)을 남긴다.
// 옵션 없이 부르는 가계부 상세는 예전처럼 끝까지 센다(판정 차례만 바뀌고 같은 수).
// V22.9.156 D: 셈은 adminConsoleRoomLinkTallyV229156 이 하고 { count, capped } 를 돌려준다 — capped = maxChunks 번 대조해도 옛 연결표의 방이 남아 끝까지
// 세지 않았다(count 는 그때까지 이 가계부로 간다고 정한 방 수 = 실제 수의 아래 끝). 이 함수는 예전 약속 그대로(상한에 닿으면 null) 고정 머리가 쓰고,
// 가계부 상세는 상한을 두고 셈을 직접 받아 ‘N곳 이상(끝까지 세지 않았어요)’ 로 보인다(예전에는 상한 없이 끝까지 세어 옛 연결이 아주 많은 가계부에서
// 요청당 DB 몫 50 을 다 써 500 이 날 수 있었다).
async function adminConsoleRoomLinkCountV229154(env, householdId, options = {}) {
  const tally = await adminConsoleRoomLinkTallyV229156(env, householdId, options);
  return tally.capped ? null : tally.count;
}

// V22.9.156 Codex 처음 검토(P1): 새 연결 줄(이 가계부 id 가 값에 든 줄)은 앞 1,000줄 + 그다음 줄이 있는지만 읽는다(ADMIN_CONSOLE_ROOM_NEW_ROWS_V229156).
// 예전에는 1,001줄째가 있으면 읽기가 예외를 던져 앞의 1,000줄까지 버리고 ‘읽지 못함’·종류 ‘웹’ 이 됐다. 이제 1,000줄 안에서 이 가계부로 가는 방을
// 같은 규칙으로 세고, 줄이 더 있었으면 capped(센 수 = 아래 끝)를 함께 돌려준다 — 옛 연결표 대조의 상한과 같은 표시(‘N곳 이상(끝까지 세지 않았어요)’).
const ADMIN_CONSOLE_ROOM_NEW_ROWS_V229156 = 1000;

async function adminConsoleRoomLinkTallyV229156(env, householdId, { stopAtFirst = false, maxChunks = Infinity } = {}) {
  const [newRead, legacy] = await Promise.all([
    fetchPostgrestRows(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent("kakao_group_link_v2254:*")}&value=like.${encodeURIComponent(`*${householdId}*`)}&select=key,value&order=key.asc`, { limit: ADMIN_CONSOLE_ROOM_NEW_ROWS_V229156 + 1 }),
    fetchLegacyKakaoGroupLinkMap(env, true),
  ]);
  const newCapped = safeArray(newRead).length > ADMIN_CONSOLE_ROOM_NEW_ROWS_V229156;
  const rows = safeArray(newRead).slice(0, ADMIN_CONSOLE_ROOM_NEW_ROWS_V229156);
  const legacyKeys = Object.keys(legacy);
  let legacyByItemKey = null;
  const legacyKeyOf = (itemKey) => {
    if (!legacyByItemKey) legacyByItemKey = new Map(legacyKeys.map((groupKey) => [kakaoGroupLinkItemSettingsKey(groupKey), groupKey]));
    return legacyByItemKey.get(itemKey) || "";
  };
  // 봇의 판정 한 번: 방 키(모르면 ""), 그 방의 새 연결 줄 값(없으면 undefined) → 이 가계부로 가는가.
  const routesHere = (groupKey, itemValue) => {
    if (itemValue !== undefined && itemValue !== null && itemValue !== "") {
      const primary = normalizeKakaoGroupLinkItem(itemValue, groupKey);
      return primary?.household_id === householdId;
    }
    return legacy[groupKey]?.household_id === householdId;
  };
  const rooms = new Set();
  const itemValueByKey = new Map();
  for (const row of safeArray(rows)) {
    const itemKey = String(row?.key || "");
    if (!itemKey) continue;
    itemValueByKey.set(itemKey, row?.value);
    let stated = "";
    try {
      const item = typeof row?.value === "string" ? JSON.parse(row.value || "{}") : row?.value;
      stated = item && typeof item === "object" && !Array.isArray(item) ? String(item.group_key || "").trim() : "";
    } catch (_) {
      stated = "";
    }
    if (stated) {
      // 값에 방 키가 있으면 그 방의 줄일 때만(봇은 방 키를 해시한 키의 줄을 읽는다).
      if (kakaoGroupLinkItemSettingsKey(stated) === itemKey && routesHere(stated, row?.value)) rooms.add(`room:${stated}`);
      continue;
    }
    const known = legacyKeyOf(itemKey);
    if (known) {
      if (routesHere(known, row?.value)) rooms.add(`room:${known}`);
    } else if (normalizeKakaoGroupLinkItem(row?.value, itemKey)?.household_id === householdId) {
      // 방 키를 모르는 호환 꼴 줄: 그 방에서 봇은 빠진 group_key 를 방 키로 채워 값의 가계부로 간다.
      rooms.add(`row:${itemKey}`);
    }
  }
  if (stopAtFirst && rooms.size) return { count: rooms.size, capped: false };
  const legacyHere = legacyKeys.filter((groupKey) => legacy[groupKey]?.household_id === householdId && !rooms.has(`room:${groupKey}`));
  const unread = legacyHere.filter((groupKey) => !itemValueByKey.has(kakaoGroupLinkItemSettingsKey(groupKey)));
  // 방마다 그 방의 새 연결 줄(읽은 값)만 보고 정한다 — 이미 읽은 방부터 정하고, 나머지는 100곳씩 읽어 가며 정한다(차례가 달라도 셈은 같다).
  const decide = (groupKey) => {
    const itemKey = kakaoGroupLinkItemSettingsKey(groupKey);
    if (routesHere(groupKey, itemValueByKey.has(itemKey) ? itemValueByKey.get(itemKey) : undefined)) rooms.add(`room:${groupKey}`);
  };
  const unreadSet = new Set(unread);
  for (const groupKey of legacyHere) if (!unreadSet.has(groupKey)) decide(groupKey);
  if (stopAtFirst && rooms.size) return { count: rooms.size, capped: false };
  for (let start = 0, chunks = 0; start < unread.length; start += 100, chunks += 1) {
    if (chunks >= maxChunks) return { count: rooms.size, capped: true };
    const chunk = unread.slice(start, start + 100);
    const keys = chunk.map((groupKey) => kakaoGroupLinkItemSettingsKey(groupKey));
    const present = await supabase(env, `/rest/v1/accountbook_settings?key=in.(${keys.map((key) => encodeURIComponent(`"${key}"`)).join(",")})&select=key,value`, { method: "GET" });
    if (!Array.isArray(present)) throw new Error("admin_room_links_invalid");
    for (const row of present) itemValueByKey.set(String(row?.key || ""), row?.value);
    for (const groupKey of chunk) decide(groupKey);
    if (stopAtFirst && rooms.size) return { count: rooms.size, capped: false };
  }
  return { count: rooms.size, capped: newCapped };
}

// 로그인 수단·계정 글(상세·확인 화면이 같이 쓴다). 채팅 키는 가려서만 보인다.
function adminConsoleLoginTextV229154(user = {}, identities = null) {
  const key = String(user?.kakao_user_key || "");
  const list = safeArray(identities);
  const logins = [];
  if (key.startsWith("kakao_login:") || list.some((row) => row?.provider === "kakao")) logins.push("카카오 로그인");
  for (const row of list.filter((item) => item?.provider === "local")) logins.push(`비밀번호(로그인 이름 ${escapeHtml(String(row.provider_subject || ""))})`);
  return logins.length ? logins.join(" · ") : identities === null ? "읽지 못함" : "없음(채팅만)";
}

function adminConsoleKeyTextV229154(key = "") {
  const raw = String(key || "");
  if (!raw) return "-";
  if (/^(?:kakao_login|local_web|app_user|plusfriend|merged):/.test(raw)) return escapeHtml(identityTypeLabel(raw));
  return `카톡 채팅 키 <span class="adcMono">${escapeHtml(maskKey(raw))}</span>`;
}

// 다른 계정으로 합쳐진 계정 — supporterAdminMergedV229121 과 같은 규칙(합치기가 키를 merged: 로 바꾸고 이름 끝에 ‘(통합됨)’ 을 붙인다).
function adminConsoleMergedUserV229154(user) {
  return String(user?.kakao_user_key || "").startsWith("merged:") || /\(통합됨\)\s*$/.test(String(user?.nickname || ""));
}

function adminConsoleUuidLowerV229154(id = "") {
  const raw = String(id || "").trim();
  return ADMIN_CONSOLE_UUID_RE_V229154.test(raw) ? raw.toLowerCase() : raw;
}

// 가계부 한 줄을 id 로 읽는다 — 이 뒤의 잠금·쓰기·기록·삭제는 DB 가 돌려준 표준 id(소문자 uuid)로 한다(Codex 처음 검토 P1: 대문자로 보낸 id 가
// 다른 잠금 키·다른 기록 키가 되어 같은 가계부의 잠금을 비켜 갔다). 없으면 null, 읽기 실패는 던진다(uuid 꼴이 아닌 번호는 없는 가계부).
async function adminConsoleHouseholdRowV229154(env, rawId = "") {
  const id = String(rawId || "").trim();
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(id)) return null;
  let rows;
  try {
    rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(id)}&select=id,name,invite_code,created_at&limit=1`, { method: "GET" });
  } catch (err) {
    if (!ADMIN_CONSOLE_UUID_RE_V229154.test(id)) return null;
    throw err;
  }
  const row = safeArray(rows)[0];
  return row?.id ? row : null;
}

// 없는 가계부의 상세: 지울 때 정리하지 못한 처리 기록 줄(사용자 id 가 들어 있다)이 남아 있으면 지우는 단추를 보인다(POST — 화면을 연 것만으로 지우지 않는다).
async function adminConsoleMissingHouseholdPageV229154(env, url, id) {
  let orphan = false;
  if (ADMIN_CONSOLE_UUID_RE_V229154.test(id)) {
    try {
      const rows = await supabase(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent(`${ADMIN_CONSOLE_LOG_PREFIX_V229154}${id}:*`)}&select=key&limit=1`, { method: "GET" });
      orphan = safeArray(rows).length > 0;
    } catch (_) {
      orphan = false;
    }
  }
  const extra = orphan
    ? `<section class="adcPanel"><h2>남은 처리 기록</h2><p class="adcMuted">이 id 의 가계부는 없는데 관리자 처리 기록 줄이 남아 있어요(지울 때 정리하지 못한 줄). 참여자 id 가 들어 있으니 지워 주세요.</p><form method="post" action="/admin/households/clear-logs" class="adcInline"><input type="hidden" name="household_id" value="${escapeHtml(id)}"/><button class="adcBtn danger" type="submit">남은 처리 기록 지우기</button></form></section>`
    : "";
  // 방금 지운 가계부(삭제 뒤 기록 줄 정리가 실패해 이 주소로 온 때)면 삭제는 끝났다고, 그 사이 기록 줄을 지웠으면 ‘영구 삭제했어요’ 만 알린다.
  const justDeleted = url.searchParams.get("msg") === "deleted_logs_left";
  // V22.9.154 재검토 #6·#8: 처리 기록 밖의 정리(화면 기억·본인 확인·권한·채팅방 연결 표시 …)가 남아 이 주소로 왔으면 그렇다고 알리고 [남은 줄 정리] 를 둔다
  // (모든 단계를 같은 조건으로 다시 한다 — 이미 정리됐으면 그대로 끝난다). 화면을 연 것만으로는 지우지 않는다(POST).
  const cleanupLeft = url.searchParams.get("msg") === "deleted_cleanup_left";
  const cleanupForm = cleanupLeft && ADMIN_CONSOLE_UUID_RE_V229154.test(id)
    ? `<section class="adcPanel"><h2>남은 줄 정리</h2><p class="adcMuted">가계부를 지운 뒤 정리하지 못한 줄을 같은 조건으로 다시 지워요. 이 id 의 가계부가 다시 있으면 아무것도 지우지 않아요.</p><form method="post" action="/admin/households/clear-logs" class="adcInline"><input type="hidden" name="household_id" value="${escapeHtml(id)}"/><button class="adcBtn danger" type="submit">남은 줄 정리</button></form></section>`
    : "";
  const lead = cleanupLeft
    ? `<div class="adcNotice adcInfo" role="status">${escapeHtml(ADMIN_CONSOLE_MESSAGES_V229154.deleted_cleanup_left)}</div>`
    : justDeleted
    ? `<div class="adcNotice ${orphan ? "adcInfo" : "adcOk"}" role="status">${escapeHtml(ADMIN_CONSOLE_MESSAGES_V229154[orphan ? "deleted_logs_left" : "deleted"])}</div>`
    : `<div class="adcNotice adcErr" role="alert">${escapeHtml(ADMIN_CONSOLE_MESSAGES_V229154.admin_household_not_found)}</div>`;
  // 주소의 msg·err 안내는 위 한 줄이 대신한다 — 틀(adminConsoleNoticeV229154)이 같은 글을 한 번 더 그리지 않게 뺀 주소를 넘긴다.
  const plain = new URL(url.toString());
  for (const key of ["msg", "err", "log"]) plain.searchParams.delete(key);
  return htmlResponse(adminConsolePageV229154({ title: "가계부", active: "households", url: plain, body: `${lead}${cleanupForm || extra}<p><a class="adcBtn" href="/admin/find">찾기로</a> <a class="adcBtn" href="/admin/households">가계부 목록</a></p>` }), 404);
}

async function handleAdminHouseholdDetailV229154(request, env, url, rawId = "") {
  let id = String(rawId || "").trim();
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(id)) return adminConsoleErrorPageV229154(url, "가계부", ADMIN_CONSOLE_MESSAGES_V229154.admin_household_not_found, 404, "households");
  // 가계부 번호 칸은 uuid 형이다 — 대문자로 붙여 넣은 번호도 같은 가계부로(방 연결 글자 찾기는 소문자로 저장돼 있다).
  id = adminConsoleUuidLowerV229154(id);
  let household;
  try {
    // 목록을 읽지 않고 id 로 바로 읽는다(1,000곳 밖이어도 열린다).
    household = await adminConsoleHouseholdRowV229154(env, id);
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_detail_failed", severity: "warn", path: "/admin/households", method: "GET", detail: safeError(err) });
    return adminConsoleErrorPageV229154(url, "가계부", "가계부를 읽지 못했어요. 잠시 뒤 다시 열어 주세요.", 503, "households");
  }
  if (!household) return adminConsoleMissingHouseholdPageV229154(env, url, id);
  const hid = String(household.id);
  let memberInfo;
  let txCount;
  let lastTx;
  let roomTally;
  let logs;
  let treasurer;
  try {
    [memberInfo, txCount, lastTx, roomTally, logs, treasurer] = await Promise.all([
      adminConsoleDetailMembersV229154(env, hid),
      adminConsoleCountV229154(env, `/rest/v1/transactions?household_id=eq.${encodeURIComponent(hid)}&select=id&limit=1`),
      supabase(env, `/rest/v1/transactions?household_id=eq.${encodeURIComponent(hid)}&select=transaction_date,created_at&order=created_at.desc&limit=1`, { method: "GET" }).catch(() => null),
      adminConsoleRoomLinkTallyV229156(env, hid, { maxChunks: ADMIN_CONSOLE_DETAIL_ROOM_CHUNKS_V229156 }).catch(() => null),
      adminConsoleReadLogsV229154(env, hid),
      // V22.9.157 총무 기능 스위치 상태(못 읽으면 ‘읽지 못함’ — 이 읽기로 상세가 실패하지 않는다).
      treasurerStateV229157(env, hid),
    ]);
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_detail_failed", severity: "warn", path: "/admin/households", method: "GET", detail: safeError(err) });
    return adminConsoleErrorPageV229154(url, "가계부", "가계부를 읽지 못했어요. 잠시 뒤 다시 열어 주세요.", 503, "households");
  }
  // V22.9.156 D: roomLinks = 이어진 단톡방 수(못 읽으면 null — 예전처럼 ‘읽지 못함’, 종류는 id·이름으로). 상한에 닿아 끝까지 세지 않았으면(roomCapped) 센 수는
  // 아래 끝이다 — 하나라도 찾았으면 단톡방, 하나도 못 찾았으면 id·이름으로 단톡방일 때만 단톡방이고 아니면 종류를 정하지 않는다(웹으로 보이지 않는다).
  // Codex 처음 검토(P1): 못 읽었을 때(roomTally null)도 같다 — 예전에는 ‘읽지 못함’ 이면서 종류를 0곳처럼 ‘웹’ 으로 보였다. 이제 id·이름으로 단톡방일
  // 때만 단톡방이고 아니면 ‘종류 확인 못 함’ 이다(기록 관리 고정 머리 adminLedgerFixedHouseholdV229155 와 같은 규칙).
  const roomLinks = roomTally ? roomTally.count : null;
  const roomCapped = Boolean(roomTally?.capped);
  const kind = roomLinks === null || (roomCapped && !roomLinks)
    ? (adminConsoleHouseholdKindV229154(household, 0) === "room" ? "room" : "")
    : adminConsoleHouseholdKindV229154(household, roomLinks || 0);
  const memberList = memberInfo.list;
  const memberIds = memberList.map((m) => String(m.user_id || "")).filter((uid) => ADMIN_CONSOLE_ID_RE_V229154.test(uid));
  const identityChunks = [];
  for (let start = 0; start < memberIds.length; start += 100) identityChunks.push(memberIds.slice(start, start + 100));
  const [identityRows, codes] = await Promise.all([
    Promise.all(identityChunks.map((chunk) => supabase(env, `/rest/v1/accountbook_user_identities?user_id=in.(${chunk.join(",")})&select=user_id,provider`, { method: "GET" }).catch(() => null)))
      .then((parts) => (parts.some((part) => !Array.isArray(part)) ? null : parts.flat())),
    memberCodesForUsersV229121(env, memberIds),
  ]);
  const providers = new Map();
  for (const row of safeArray(identityRows)) {
    const uid = String(row?.user_id || "");
    if (!providers.has(uid)) providers.set(uid, new Set());
    providers.get(uid).add(String(row?.provider || ""));
  }
  const labels = memberNameMap(memberList);
  // 앞 100명 밖에서 온 소유자·승인 대기는 번호 이름을 매기지 않는다(앞사람을 다 보지 않아 봇이 부르는 번호와 다를 수 있다).
  const labelOf = (m) => (m.beyond ? m.nickname || "구성원" : labels[m.user_id] || m.nickname || "구성원");
  const hidField = `<input type="hidden" name="household_id" value="${escapeHtml(hid)}"/>`;
  const back = `/admin/households/${encodeURIComponent(hid)}`;
  const returnField = `<input type="hidden" name="return_to" value="${escapeHtml(back)}"/>`;
  const roleOption = (value, current) => `<option value="${value}"${value === current ? " selected" : ""}>${escapeHtml(userHouseholdRoleLabel(value))}</option>`;
  const memberRows = memberList.map((m) => {
    const uid = String(m.user_id || "");
    const role = String(m.role || "member");
    const label = labelOf(m);
    const base = String(m.base_nickname || "");
    const kinds = adminConsoleAccountKindsV229154(m.kakao_user_key, providers.get(uid) || new Set(), kind);
    let actions = "";
    if (role === "owner") {
      actions = `<span class="adcMuted">소유자는 아래 ‘소유자 바꾸기’ 로</span>`;
    } else if (role === "pending") {
      actions = `<form method="post" action="/admin/households/member-role">${hidField}${returnField}<input type="hidden" name="user_id" value="${escapeHtml(uid)}"/><input type="hidden" name="role" value="member"/><button class="adcBtn small primary" type="submit">승인</button></form>`
        + `<form method="post" action="/admin/households/remove-member">${hidField}${returnField}<input type="hidden" name="user_id" value="${escapeHtml(uid)}"/><button class="adcBtn small" type="submit">거절</button></form>`;
    } else {
      actions = `<form method="post" action="/admin/households/member-role">${hidField}${returnField}<input type="hidden" name="user_id" value="${escapeHtml(uid)}"/><label class="adcSr" for="adcRole-${escapeHtml(uid)}">${escapeHtml(label)} 역할</label><select id="adcRole-${escapeHtml(uid)}" name="role">${["admin", "member", "viewer", "blocked"].map((value) => roleOption(value, role)).join("")}</select><button class="adcBtn small" type="submit">역할 저장</button></form>`
        + `<form method="post" action="/admin/households/remove-member">${hidField}${returnField}<input type="hidden" name="user_id" value="${escapeHtml(uid)}"/><button class="adcBtn small" type="submit">내보내기</button></form>`;
    }
    return `<tr${role === "owner" ? ' class="adcOwner"' : ""}><td class="adcMainCell" data-label="이름"><a href="/admin/users/${encodeURIComponent(uid)}">${escapeHtml(label)}</a>${base && base !== label ? ` <span class="adcMuted">(저장 이름 ${escapeHtml(base)})</span>` : ""}${m.beyond ? ` <span class="adcBadge web">앞 ${ADMIN_CONSOLE_MEMBER_SHOW_V229154}명 밖</span>` : ""}<br/><span class="adcMono">${escapeHtml(adminConsoleShortIdV229154(uid))}</span></td>`
      + `<td data-label="역할"><span class="adcBadge role">${escapeHtml(userHouseholdRoleLabel(role))}</span></td><td data-label="계정">${escapeHtml(kinds.join(" · "))}</td>`
      + `<td data-label="회원 번호"><span class="adcMono">${escapeHtml(codes.get(uid) || "-")}</span></td><td data-label="참여일">${escapeHtml(adminConsoleKstV229154(m.created_at, false)) || "-"}</td>`
      + `<td data-label="처리"><div class="adcRowForms">${actions}</div></td></tr>`;
  }).join("");
  const owners = memberList.filter((m) => String(m.role || "") === "owner");
  const ownerCandidates = memberList.filter((m) => ["admin", "member", "viewer"].includes(String(m.role || "")))
    .sort((a, b) => adminConsoleRoleSortV229154(String(a.role), String(b.role)));
  // 소유자가 여럿이면(소유자 바꾸기가 끝까지 되지 않은 가계부) 지금 소유자도 고를 수 있게 앞에 둔다 — 고른 사람만 남고 나머지 소유자는 관리자가 된다.
  const ownerChoices = owners.length > 1 ? [...owners, ...ownerCandidates] : ownerCandidates;
  const ownerNames = owners.map((m) => labelOf(m)).join(", ");
  const lastRecord = safeArray(lastTx)[0];
  const memberTotal = memberInfo.total;
  const facts = [
    ["종류", kind ? `${adminConsoleKindBadgeV229154(kind)}` : `<span class="adcBadge role" title="${roomLinks === null ? "이어진 단톡방을 읽지 못해 종류를 정하지 못했어요." : "이어진 단톡방을 끝까지 세지 않아 종류를 정하지 못했어요."}">종류 확인 못 함</span>`],
    ["id", `<span class="adcMono" id="adcFullId">${escapeHtml(hid)}</span> <button class="adcBtn small" type="button" data-adc-copy="${escapeHtml(hid)}">id 복사</button> <span class="adcMuted" id="adcCopyStatus" aria-live="polite"></span>`],
    ["만든 날", escapeHtml(adminConsoleKstV229154(household.created_at)) || "-"],
    ["초대코드", household.invite_code ? `<span class="adcMono">${escapeHtml(household.invite_code)}</span>` : "-"],
    ["이어진 단톡방", roomLinks === null ? "읽지 못함" : roomCapped ? (roomLinks ? `${roomLinks.toLocaleString("ko-KR")}곳 이상(끝까지 세지 않았어요)` : "확인 못 함(끝까지 세지 않았어요)") : `${roomLinks}곳`],
    ["기록", txCount === null ? "셀 수 없음" : `${Number(txCount).toLocaleString("ko-KR")}건`],
    ["마지막 기록", lastRecord ? `${escapeHtml(adminConsoleKstV229154(lastRecord.created_at))} 저장 <span class="adcMuted">(쓴 날 ${escapeHtml(String(lastRecord.transaction_date || "-"))})</span>` : "없음"],
    ["소유자", owners.length ? `${escapeHtml(ownerNames)}${owners.length > 1 ? ` <span class="adcBadge role">소유자 ${owners.length}명 — 한 명으로 정리하세요</span>` : ""}` : `<span class="adcBadge role">소유자 없음</span>`],
  ];
  const treasurerAt = treasurer?.row?.at ? escapeHtml(adminConsoleKstV229154(String(treasurer.row.at))) : "";
  facts.push(["총무 기능", !treasurer?.readable ? "읽지 못함"
    : treasurer.on ? `<span class="adcBadge role">켜짐</span>${treasurerAt ? ` <span class="adcMuted">${treasurerAt} 관리자가 켬</span>` : ""}`
    : treasurer.expired ? `꺼짐 <span class="adcMuted">(기간이 지남)</span>`
    : treasurer.exists && !treasurer.valid ? `꺼짐 <span class="adcMuted">(저장된 값을 읽지 못함 — 켜면 새로 써요)</span>`
    : treasurer.exists && treasurerAt ? `꺼짐 <span class="adcMuted">(${treasurerAt} 끔)</span>` : "꺼짐"]);
  const treasurerButton = (turn, label, primary) => `<form method="post" action="/admin/households/treasurer" class="adcInline">${hidField}<input type="hidden" name="turn" value="${turn}"/><button class="adcBtn${primary ? " primary" : ""}" type="submit">${label}</button></form>`;
  const treasurerPanel = `<section class="adcPanel"><h2>총무 기능</h2><p class="adcMuted">켜면 이 가계부의 웹 정산 화면에 ‘총무 정산’(기간·행사 단위, 참여자·몫·정해진 금액·면제)이 보여요. 지금 정산 방식과 카카오 답은 그대로예요.</p>`
    + `<p>지금: <b>${!treasurer?.readable ? "읽지 못함" : treasurer.on ? "켜짐" : "꺼짐"}</b></p>`
    + `${!treasurer?.readable ? `${treasurerButton("on", "총무 기능 켜기", true)}${treasurerButton("off", "총무 기능 끄기", false)}` : treasurer.on ? treasurerButton("off", "총무 기능 끄기", false) : treasurerButton("on", "총무 기능 켜기", true)}</section>`;
  const factsHtml = `<dl class="adcFacts">${facts.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${v}</dd>`).join("")}</dl>`;
  const ownerLead = owners.length > 1
    ? `<div class="adcNotice adcErr" role="alert">소유자가 ${owners.length}명이에요. 남길 한 사람을 고르면 나머지 소유자는 관리자가 돼요.</div>`
    : `<p class="adcMuted">소유자는 늘 한 명이에요. 지금 소유자는 관리자가 돼요.</p>`;
  const ownerForm = ownerChoices.length
    ? `<form method="post" action="/admin/households/owner" class="adcInline">${hidField}<label class="adcSr" for="adcOwnerTarget">새 소유자</label><select id="adcOwnerTarget" name="user_id">${ownerChoices.map((m) => `<option value="${escapeHtml(m.user_id)}">${escapeHtml(labelOf(m))} · ${escapeHtml(m.role === "owner" ? "지금 소유자" : userHouseholdRoleLabel(m.role))}${codes.get(String(m.user_id)) ? ` · ${escapeHtml(codes.get(String(m.user_id)))}` : ""}</option>`).join("")}</select><button class="adcBtn primary" type="submit">${owners.length > 1 ? "이 사람만 소유자로" : "소유자 바꾸기"}</button></form>`
    : `<p class="adcMuted">고를 참여자가 없어요. 아래 ‘회원 번호로 사람 넣기’ 에서 소유자로 넣을 수 있어요.</p>`;
  const memberHeading = Number.isFinite(memberTotal) ? `참여자 ${memberTotal.toLocaleString("ko-KR")}명` : "참여자 (수를 세지 못함)";
  const memberNotes = [
    memberInfo.truncated ? `참여 순서로 앞 ${ADMIN_CONSOLE_MEMBER_SHOW_V229154}명과 소유자·승인 대기만 보여요. 그 밖의 사람은 위 찾기(회원 번호·이름)로 찾아 주세요. ‘카카오사용자 2’ 같은 번호 이름은 보이는 사람끼리 매긴 번호라 봇이 부르는 번호와 다를 수 있어요.` : "",
    memberInfo.ownerCapped ? `소유자가 ${ADMIN_CONSOLE_OWNER_READ_LIMIT_V229154}명을 넘어 앞 ${ADMIN_CONSOLE_OWNER_READ_LIMIT_V229154}명만 보여요.` : "",
    memberInfo.pendingCapped ? `승인 대기가 ${ADMIN_CONSOLE_PENDING_SHOW_V229154}명을 넘어 앞 ${ADMIN_CONSOLE_PENDING_SHOW_V229154}명만 보여요.` : "",
    identityRows === null && memberIds.length ? "로그인 수단을 읽지 못해 계정 칸이 빠졌을 수 있어요." : "",
  ].filter(Boolean).map((text) => `<p class="adcMuted">${escapeHtml(text)}</p>`).join("");
  const trimmedName = String(household.name || "").trim();
  const shortId = adminConsoleShortIdV229154(hid);
  const deleteHelp = trimmedName
    ? `지우려면 아래 칸에 가계부 이름(<b>${escapeHtml(trimmedName)}</b>)을 그대로 적으세요.`
    : `이름이 없는 가계부예요. 지우려면 아래 칸에 id 앞 8자리(<b class="adcMono">${escapeHtml(shortId)}</b>)를 적으세요.`;
  const body = `<section class="adcPanel">${factsHtml}<p class="adcInline" style="margin:14px 0 0"><a class="adcBtn" href="/admin/households/backup.csv?household_id=${encodeURIComponent(hid)}">기록 CSV 받기</a><a class="adcBtn" href="/admin/export/json?household_id=${encodeURIComponent(hid)}&amp;range=all">전체 백업(JSON) 받기</a><a class="adcBtn" href="/backup?household_id=${encodeURIComponent(hid)}">백업센터(연도별)</a><a class="adcBtn" href="/?legacy=1&amp;tab=transactions&amp;household_id=${encodeURIComponent(hid)}">기록 관리</a></p></section>`
    + `<section class="adcPanel"><h2>${escapeHtml(memberHeading)}</h2>${memberList.length ? `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>이름</th><th>역할</th><th>계정</th><th>회원 번호</th><th>참여일</th><th>처리</th></tr></thead><tbody>${memberRows}</tbody></table></div>` : `<p class="adcMuted">참여자가 없어요.</p>`}${memberNotes}</section>`
    + `<div class="adcGrid"><section class="adcPanel"><h2>소유자 바꾸기</h2>${ownerLead}${ownerForm}${memberInfo.truncated ? `<p class="adcMuted">앞 ${ADMIN_CONSOLE_MEMBER_SHOW_V229154}명 밖의 사람은 ‘회원 번호로 사람 넣기’ 에서 소유자로 고르세요.</p>` : ""}</section>`
    + `<section class="adcPanel"><h2>회원 번호로 사람 넣기</h2><p class="adcMuted">같은 사람의 다른 계정(1:1 채팅·웹)으로 넘길 때 그 계정의 회원 번호를 받아 넣으세요. 다음 화면에서 사람을 확인한 뒤 넣어요.</p><form method="post" action="/admin/households/add-member" class="adcInline">${hidField}<label class="adcSr" for="adcAddCode">회원 번호</label><input id="adcAddCode" type="text" name="member_code" placeholder="MB-XXXX-XXXX" autocomplete="off" spellcheck="false" required/><label class="adcSr" for="adcAddRole">역할</label><select id="adcAddRole" name="role"><option value="member">구성원</option><option value="admin">관리자</option><option value="owner">소유자</option></select><button class="adcBtn primary" type="submit">사람 확인</button></form></section>`
    + `<section class="adcPanel"><h2>이름 바꾸기</h2><form method="post" action="/admin/households/rename" class="adcInline">${hidField}<label class="adcSr" for="adcRename">새 이름</label><input id="adcRename" type="text" name="name" value="${escapeHtml(household.name || "")}" maxlength="80" required/><button class="adcBtn" type="submit">이름 저장</button></form></section>${treasurerPanel}</div>`
    + `<section class="adcPanel"><h2>처리 기록</h2>${adminConsoleLogTableV229154(logs)}</section>`
    + `<section class="adcPanel danger"><h2>영구 삭제</h2><p class="adcMuted">기록·참여자·단톡방 연결이 모두 지워지고 되돌릴 수 없어요. 먼저 백업을 받아 두세요. ${deleteHelp}</p><form method="post" action="/admin/households/delete" class="adcInline">${hidField}<label class="adcSr" for="adcDeleteName">${trimmedName ? "가계부 이름" : "id 앞 8자리"}</label><input id="adcDeleteName" type="text" name="confirm_name" placeholder="${trimmedName ? "가계부 이름" : "id 앞 8자리"}" autocomplete="off" required/><button class="adcBtn danger" type="submit">영구 삭제</button></form></section>`;
  return htmlResponse(adminConsolePageV229154({ title: household.name || "이름 없는 가계부", active: "households", householdId: hid, url, lead: `<a href="/admin/households">가계부 목록</a> · 만든 날 ${escapeHtml(adminConsoleKstV229154(household.created_at, false)) || "-"}`, body, extraScript: ADMIN_CONSOLE_COPY_SCRIPT_V229154 }));
}

// 관리자용 기록 CSV — 사용자 백업 CSV(/my/backup.csv?range=all)와 같은 읽기·같은 열이다. 4만 건을 넘거나 읽는 사이 바뀌면 파일을 만들지 않는다.
async function handleAdminHouseholdCsvV229154(request, env, url) {
  // V22.9.156 Codex 재검토(P1): 주소의 가계부 칸은 모두 모아 본다(adminHouseholdChoiceV229156) — 서로 다른 값이 둘 이상이면 가계부·명단·기록을 읽기 전에
  // 목록으로 돌려보내 알린다(예전에는 첫 값의 가계부로 전체 기간 CSV 를 만들었다).
  const householdChoice = adminHouseholdChoiceV229156(url.searchParams);
  if (householdChoice.many) return redirectResponse(ADMIN_CONSOLE_MANY_REDIRECT_V229156);
  const rawId = householdChoice.id;
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(rawId)) return redirectResponse("/admin/households?err=admin_household_not_found");
  let household;
  let members;
  let rawRows;
  let hid = adminConsoleUuidLowerV229154(rawId);
  const back = (code) => redirectResponse(`/admin/households/${encodeURIComponent(hid)}?err=${code}`);
  try {
    household = await adminConsoleHouseholdRowV229154(env, rawId);
    if (!household) return redirectResponse("/admin/households?err=admin_household_not_found");
    hid = String(household.id);
    members = await fetchHouseholdMembers(env, hid);
    rawRows = await fetchAdminRowsRange(env, { householdId: hid, start: "2000-01-01", end: "2100-01-01", type: "all", limit: 40000, stable: true });
    // V22.9.154 재검토 #1: 명단(1,000줄에서 잘림) 밖의 지금 참여자가 ‘이전 구성원’ 으로 나가지 않게, 기록에 나온 그런 사람의 참여 줄을 따로 읽는다(잘렸을 때만).
    members = await completeSpenderMembersV229154(env, hid, rawRows, members);
  } catch (err) {
    if (isRowsChangedDuringReadError(err)) return back("backup_rows_changed");
    // V22.9.154 재검토 #27: 4만 건 한도를 넘은 것과 이 요청의 호출 몫이 모자란 것(4만 건 이하여도)을 가른다.
    if (isRowLimitExceededError(err)) return back(err?.budget ? "backup_budget" : "backup_too_large");
    if (String(err?.code || "") === "supabase_subrequest_budget_before_dispatch") return back("backup_budget");
    rememberOpsEvent({ kind: "admin_console_csv_failed", severity: "warn", path: "/admin/households/backup.csv", method: "GET", detail: safeError(err) });
    return back("admin_action_failed");
  }
  const csv = buildReadableTransactionsCsv(attachSpenderNames(rawRows, members));
  return csvResponse(csv, `accountbook_all_${String(household.name || "backup").replace(/[^\w가-힣-]+/g, "_")}_${adminConsoleShortIdV229154(hid)}.csv`);
}

async function handleAdminUserListV229154(request, env, url) {
  const requested = Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1)) || 1);
  const total = await adminConsoleCountV229154(env, "/rest/v1/users?select=id&limit=1");
  const plan = adminConsolePagePlanV229154(requested, total);
  const page = plan.page;
  const href = (p) => `/admin/users${p > 1 ? `?page=${p}` : ""}`;
  const findForm = `<section class="adcPanel"><form class="adcFilters" method="post" action="/admin/find"><label>회원 번호·이름·로그인 이름<input type="search" name="q" placeholder="MB-XXXX-XXXX"/></label><button class="adcBtn primary" type="submit">찾기</button></form></section>`;
  const lead = "회원 번호(MB-XXXX-XXXX)는 사용자가 ‘내 계정·보안’ 화면에서 보고 알려 주는 번호예요.";
  if (plan.overflow) {
    return htmlResponse(adminConsolePageV229154({ title: "사용자·회원 번호", active: "users", url, lead, body: `${findForm}<section class="adcPanel">${adminConsoleOverflowHtmlV229154(plan, total, "명", href)}</section>` }));
  }
  let rows;
  try {
    rows = await supabase(env, `/rest/v1/users?select=id,nickname,kakao_user_key,created_at&order=created_at.desc,id.desc&limit=${ADMIN_CONSOLE_PAGE_SIZE_V229154 + 1}&offset=${plan.offset}`, { method: "GET" });
  } catch (err) {
    return adminConsoleErrorPageV229154(url, "사용자", "사용자 목록을 읽지 못했어요. 잠시 뒤 다시 열어 주세요.", 503, "users");
  }
  const all = safeArray(rows);
  const list = all.slice(0, ADMIN_CONSOLE_PAGE_SIZE_V229154);
  const hasNext = adminConsoleHasNextPageV229154(plan, all.length);
  const cappedNote = adminConsoleCappedNoteV229154(plan, all.length, "더 뒤의 사용자는 위 찾기(회원 번호·이름)로 찾아 주세요.");
  const codes = await memberCodesForUsersV229121(env, list.map((u) => u.id));
  const end = plan.offset + list.length;
  const range = `${list.length ? plan.offset + 1 : 0}–${end}`;
  const pager = `<div class="adcPager"><span class="adcMuted">${Number.isFinite(total) ? `전체 ${total.toLocaleString("ko-KR")}명 중 ${range} · ${page}/${plan.lastPage}쪽` : range}</span><span class="adcInline">${page > 1 ? `<a class="adcBtn" href="${href(page - 1)}">이전 쪽</a>` : ""}${hasNext ? `<a class="adcBtn" href="${href(page + 1)}">다음 쪽</a>` : ""}</span></div>`;
  const body = `${findForm}<section class="adcPanel"><h2>최근 가입</h2>${adminConsoleUserTableV229154(list, codes)}${pager}${cappedNote}</section>`;
  return htmlResponse(adminConsolePageV229154({ title: "사용자·회원 번호", active: "users", url, lead, body }));
}

async function handleAdminUserDetailV229154(request, env, url, rawId = "") {
  let id = String(rawId || "").trim();
  // 회원 번호로 연 주소(/admin/users/MB-XXXX-XXXX): 맞는 사람이 꼭 한 명일 때만 그 사람 주소로 보낸다. 겹치거나 훑기가 실패했으면 찾기 결과로(둘 다·안내가 보인다).
  if (/^MB[-\s]?[0-9A-Za-z]{4}[-\s]?[0-9A-Za-z]{4}$/i.test(id)) {
    const code = normalizeMemberCodeV229121(id);
    if (!code) return adminConsoleErrorPageV229154(url, "사용자", ADMIN_CONSOLE_MESSAGES_V229154.member_code_invalid, 404, "users");
    const found = await memberCodeCandidatesV229154(env, code);
    if (!found.available) return adminConsoleErrorPageV229154(url, "사용자", ADMIN_CONSOLE_MESSAGES_V229154.member_code_unavailable, 503, "users");
    if (found.userIds.length === 1 && !found.incomplete) return redirectResponse(`/admin/users/${encodeURIComponent(found.userIds[0])}`);
    if (found.userIds.length || found.incomplete) return redirectResponse(`/admin/find?q=${encodeURIComponent(code)}`);
    return adminConsoleErrorPageV229154(url, "사용자", ADMIN_CONSOLE_MESSAGES_V229154.admin_member_code_not_found, 404, "users");
  }
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(id)) return adminConsoleErrorPageV229154(url, "사용자", "그 사용자를 찾지 못했어요.", 404, "users");
  id = adminConsoleUuidLowerV229154(id);
  let user;
  let identities;
  let memberships;
  let membershipTotal = null;
  let households = [];
  try {
    const rows = await supabase(env, `/rest/v1/users?id=eq.${encodeURIComponent(id)}&select=id,nickname,kakao_user_key,created_at&limit=1`, { method: "GET" });
    user = safeArray(rows)[0];
    if (!user?.id) return adminConsoleErrorPageV229154(url, "사용자", "그 사용자를 찾지 못했어요.", 404, "users");
    id = String(user.id);
    [identities, memberships, membershipTotal] = await Promise.all([
      supabase(env, `/rest/v1/accountbook_user_identities?user_id=eq.${encodeURIComponent(id)}&select=provider,provider_subject`, { method: "GET" }).catch(() => null),
      supabase(env, `/rest/v1/household_members?user_id=eq.${encodeURIComponent(id)}&select=household_id,role,created_at&order=created_at.desc&limit=200`, { method: "GET" }),
      adminConsoleCountV229154(env, `/rest/v1/household_members?user_id=eq.${encodeURIComponent(id)}&select=household_id&limit=1`),
    ]);
    const ids = [...new Set(safeArray(memberships).map((m) => String(m?.household_id || "")).filter((hid) => ADMIN_CONSOLE_ID_RE_V229154.test(hid)))];
    households = ids.length ? await fetchRowsByPlainIds(env, "households", ids, "id,name,invite_code,created_at") : [];
  } catch (err) {
    if (!ADMIN_CONSOLE_UUID_RE_V229154.test(id)) return adminConsoleErrorPageV229154(url, "사용자", "그 사용자를 찾지 못했어요.", 404, "users");
    rememberOpsEvent({ kind: "admin_console_user_failed", severity: "warn", path: "/admin/users", method: "GET", detail: safeError(err) });
    return adminConsoleErrorPageV229154(url, "사용자", "사용자를 읽지 못했어요. 잠시 뒤 다시 열어 주세요.", 503, "users");
  }
  const codes = await memberCodesForUsersV229121(env, [id]);
  const key = String(user.kakao_user_key || "");
  const mergedInto = key.startsWith("merged:") ? key.slice("merged:".length) : "";
  const byId = new Map(safeArray(households).map((h) => [String(h.id || ""), h]));
  const shownMemberships = safeArray(memberships);
  const rows = shownMemberships.map((m) => {
    const hid = String(m?.household_id || "");
    const h = byId.get(hid);
    if (!h) return "";
    return `<tr><td class="adcMainCell" data-label="가계부"><a href="/admin/households/${encodeURIComponent(hid)}">${escapeHtml(h.name || "이름 없음")}</a>${adminConsoleKindBadgeV229154(adminConsoleHouseholdKindV229154(h))}<br/><span class="adcMono">${escapeHtml(adminConsoleShortIdV229154(hid))}</span></td>`
      + `<td data-label="역할"><span class="adcBadge role">${escapeHtml(userHouseholdRoleLabel(String(m.role || "")))}</span></td><td data-label="참여일">${escapeHtml(adminConsoleKstV229154(m.created_at, false)) || "-"}</td><td data-label="만든 날">${escapeHtml(adminConsoleKstV229154(h.created_at, false)) || "-"}</td></tr>`;
  }).join("");
  const facts = [
    ["회원 번호", `<span class="adcMono">${escapeHtml(codes.get(id) || "계산할 수 없음")}</span>`],
    ["id", `<span class="adcMono" id="adcFullId">${escapeHtml(id)}</span> <button class="adcBtn small" type="button" data-adc-copy="${escapeHtml(id)}">id 복사</button> <span class="adcMuted" id="adcCopyStatus" aria-live="polite"></span>`],
    ["가입", escapeHtml(adminConsoleKstV229154(user.created_at)) || "-"],
    ["계정", adminConsoleKeyTextV229154(key)],
    ["로그인 수단", adminConsoleLoginTextV229154(user, identities)],
  ];
  if (mergedInto && ADMIN_CONSOLE_ID_RE_V229154.test(mergedInto)) facts.push(["통합된 곳", `<a class="adcMono" href="/admin/users/${encodeURIComponent(mergedInto)}">${escapeHtml(mergedInto)}</a>`]);
  // 참여한 가계부 수는 정확한 수(HEAD)다 — 표는 최근 참여 200곳까지만 그린다(Codex 처음 검토 P2: 예전에는 그린 줄 수를 전체 수로 보였다).
  const membershipCount = Number.isFinite(membershipTotal) ? membershipTotal : shownMemberships.length;
  const membershipNote = membershipCount > shownMemberships.length ? `<p class="adcMuted">최근 참여한 ${shownMemberships.length.toLocaleString("ko-KR")}곳만 보여요.</p>` : "";
  const body = `<section class="adcPanel"><dl class="adcFacts">${facts.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${v}</dd>`).join("")}</dl></section>`
    + `<section class="adcPanel"><h2>참여한 가계부 ${membershipCount.toLocaleString("ko-KR")}곳${Number.isFinite(membershipTotal) || shownMemberships.length < 200 ? "" : " 이상"}</h2>${rows ? `<div class="adcTableWrap"><table class="adcTable"><thead><tr><th>가계부</th><th>역할</th><th>참여일</th><th>만든 날</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="adcMuted">참여한 가계부가 없어요.</p>`}${membershipNote}</section>`;
  return htmlResponse(adminConsolePageV229154({ title: user.nickname || "이름 없는 사용자", active: "users", url, lead: `<a href="/admin/users">사용자 목록</a>`, body, extraScript: ADMIN_CONSOLE_COPY_SCRIPT_V229154 }));
}

// 소유자 줄만 읽는다(Codex 처음 검토 P1 — 예전에는 쓰기 전에 참여 줄 전체를 한 번에 읽어 1,000줄에서 잘렸다: 잘린 뒤의 소유자는 잠그지도 내리지도 못했다).
// 소유자는 늘 몇 명이라 한 번에 다 읽는다 — 100줄이 차면 다 읽었다고 믿지 않고 멈춘다.
async function adminConsoleOwnerRowsV229154(env, householdId) {
  const rows = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&role=eq.owner&select=user_id,role&order=user_id.asc&limit=100`, { method: "GET" });
  if (!Array.isArray(rows) || rows.length >= 100) throw new Error("admin_owner_rows_invalid");
  return rows.map((row) => ({ user_id: String(row?.user_id || ""), role: String(row?.role || "") })).filter((row) => row.user_id && row.role === "owner");
}

// 대상 한 사람의 참여 줄(없으면 빈 목록). 실패를 빈 목록으로 보지 않는다(권한 작업).
async function adminConsoleTargetRowsV229154(env, householdId, userId) {
  const rows = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=eq.${encodeURIComponent(userId)}&select=user_id,role`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("admin_member_rows_invalid");
  return rows.map((row) => ({ user_id: String(row?.user_id || ""), role: String(row?.role || "") })).filter((row) => row.user_id === userId);
}

async function adminConsolePatchRoleV229154(env, householdId, userId, condition, role) {
  const rows = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=eq.${encodeURIComponent(userId)}${condition}&select=user_id,role`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ role }),
  });
  return Array.isArray(rows) && rows.length >= 1 && rows.every((row) => String(row?.user_id || "") === userId && String(row?.role || "") === role);
}

function adminConsoleOwnerIdsV229154(rows = []) {
  return [...new Set(rows.filter((row) => row.role === "owner").map((row) => row.user_id))];
}

// 한 사람의 지금 역할(줄이 없으면 ""). 읽지 못하면 null — 던지지 않는다(되돌리기 판정에 쓴다).
async function adminConsoleReadRoleV229154(env, householdId, userId) {
  try { return bestRoleFromRows(await adminConsoleTargetRowsV229154(env, householdId, userId)) || ""; } catch (_) { return null; }
}

// 지금 소유자 id(정렬). 읽지 못하면 null.
async function adminConsoleReadOwnersV229154(env, householdId) {
  try { return adminConsoleOwnerIdsV229154(await adminConsoleOwnerRowsV229154(env, householdId)).sort(); } catch (_) { return null; }
}

// 결과를 모르는 쓰기를 부르는 곳에 알린다(처리기는 db_write_unknown 으로 안내한다 — ‘다시 보내지 말고 먼저 확인’).
function adminConsoleUnknownWriteErrorV229154(detail = "") {
  const err = new Error(`supabase_write_result_unknown: ${detail}`);
  err.code = "supabase_write_result_unknown";
  err.uncertain_write = true;
  return err;
}

// 조건부 역할 쓰기 한 번(던지지 않는다). "applied": 바뀐 것을 확인, "not_applied": 바뀌지 않은 것이 분명(4xx·맞는 줄 없음·보내지 못함),
// "unknown": 보냈지만 결과를 모른다(응답이 끊겼거나 시한에 걸렸다 — 다시 읽어도 아직 그대로면 늦게 반영될 수 있다).
// 예전에는 결과를 모르는 쓰기를 ‘안 됨’ 으로 보고 되돌리기에서 빠뜨려, 실제로 내려간 소유자를 다시 올리지 않은 채 새 소유자까지 내렸다(Codex 재검토 P1 #2).
async function adminConsoleRoleWriteV229154(env, householdId, userId, fromRole, toRole) {
  let rows;
  try {
    rows = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=eq.${encodeURIComponent(userId)}&role=eq.${encodeURIComponent(fromRole)}&select=user_id,role`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ role: toRole }),
    });
  } catch (err) {
    if (!isUncertainStorageWrite(err)) return "not_applied";
    return (await adminConsoleReadRoleV229154(env, householdId, userId)) === toRole ? "applied" : "unknown";
  }
  if (Array.isArray(rows) && rows.length >= 1 && rows.every((row) => String(row?.user_id || "") === userId && String(row?.role || "") === toRole)) return "applied";
  if (Array.isArray(rows) && !rows.length) return "not_applied";
  // 성공 응답인데 본문이 뜻밖이면(요청은 끝났다) 다시 읽어 가른다.
  const role = await adminConsoleReadRoleV229154(env, householdId, userId);
  return role === toRole ? "applied" : role === null ? "unknown" : "not_applied";
}

// 소유자 바꾸기 결과를 모를 때: 운영 사건 + ‘결과 확인 못 함’(바뀐 것이 있을 수 있어 처리 기록에 남긴다).
function adminConsoleOwnerUnknownV229154(detail = "") {
  rememberOpsEvent({ kind: "owner_transfer_unknown", severity: "error", path: "/admin/households/owner", method: "POST", detail });
  return { code: "owner_transfer_unknown", applied: true };
}

// 소유자 옮기기(잠금 안): 새 소유자를 먼저 올리고(조건부 — 그 사이 역할이 바뀌었으면 안 바뀐다) 다른 소유자를 관리자로 내린 뒤 다시 읽어
// 소유자가 정확히 그 한 명인지 본다. 반대 순서(먼저 내림)는 실패 때 소유자 없는 가계부를 남겨 쓰지 않는다(handleMyOwnerTransfer 와 같은 순서).
// 저장소에 소유자 옮기기 한 번짜리 함수가 없어(사용자 쪽 양도도 같은 두 단계) 내리기가 끝까지 되지 않으면 맞춰 되돌린다(Codex 처음 검토 P1).
// 결과를 모르는 쓰기는 따로 다룬다(Codex 재검토 P1·P2 #2): 올리기 결과를 모르면 아무도 내리지 않고 ‘결과 확인 못 함’, 마지막 확인 읽기가 실패하면
// ‘마지막 확인 못 함’ 으로 기록한다. 새 소유자를 올린 뒤에는 던지지 않는다(바뀐 것이 있는데 기록 없이 실패로 끝나지 않게).
async function adminConsoleOwnerStepsV229154(env, householdId, targetId, rows, assertFresh) {
  const targetRole = bestRoleFromRows(rows.filter((row) => row.user_id === targetId));
  if (!["owner", "admin", "member", "viewer"].includes(targetRole)) return { code: "admin_owner_target_invalid" };
  const originalOwners = adminConsoleOwnerIdsV229154(rows);
  const others = originalOwners.filter((uid) => uid !== targetId);
  if (targetRole === "owner" && !others.length) return { code: "admin_owner_same" };
  assertFresh();
  if (targetRole !== "owner") {
    await markKakaoChatFirstHistory(env, targetId);
    assertFresh();
    const promoted = await adminConsoleRoleWriteV229154(env, householdId, targetId, targetRole, "owner");
    if (promoted === "not_applied") throw new Error("admin_owner_promote_not_applied");
    if (promoted === "unknown") return adminConsoleOwnerUnknownV229154("admin_promote_unknown");
  }
  const attempts = new Map();
  for (const uid of others) {
    try {
      assertFresh();
    } catch (err) {
      // 아직 아무것도 바꾸지 않았으면 예전처럼 실패로. 바꾼 뒤에 잠금을 잃었으면 더 쓰지 않는다(지금 소유자는 새 소유자 + 아직 안 내린 사람).
      if (targetRole === "owner" && !attempts.size) throw err;
      return adminConsoleOwnerUnknownV229154("admin_owner_lease_lost");
    }
    const result = await adminConsoleRoleWriteV229154(env, householdId, uid, "owner", "admin");
    attempts.set(uid, result);
    if (result !== "applied") return adminConsoleOwnerReconcileV229154(env, householdId, { targetId, targetRole, others, attempts });
  }
  const finalOwners = await adminConsoleReadOwnersV229154(env, householdId);
  if (!finalOwners) {
    rememberOpsEvent({ kind: "owner_transfer_unverified", severity: "warn", path: "/admin/households/owner", method: "POST", detail: "admin_owner_final_read_failed" });
    return { code: "owner_transfer_unverified", applied: true };
  }
  if (finalOwners.length !== 1 || finalOwners[0] !== targetId) {
    rememberOpsEvent({ kind: "owner_transfer_partial", severity: "error", path: "/admin/households/owner", method: "POST", detail: "admin_owner_count_after_transfer" });
    // 올리기·내리기는 됐는데 다시 읽은 소유자가 그 한 명이 아니다 — 바뀐 것이 있으니 ‘끝나지 않음’ 으로 기록한다(실제 결과로 쓴다).
    return { code: "owner_transfer_partial", applied: true };
  }
  return { code: "owner_changed" };
}

// 다른 소유자를 내리다 멈췄을 때(Codex 재검토 P1 #2): 잠금 안에서 원래 소유자들의 실제 역할을 다시 읽어, 내렸거나 내렸을 수 있는 사람이 소유자가
// 아니면 다시 소유자로 올린다. 그다음 다시 읽어 원래 소유자 한 명이 소유자인 것을 확인한 뒤에만 새 소유자를 원래 역할로 내린다. 결과를 모르는 내리기를
// 받은 사람은(늦게 반영될 수 있다) 지금 소유자로 읽혀도 그 확인에 쓰지 않는다. 확인하지 못하면 새 소유자를 그대로 둔다 — 소유자 0명이 되는 길이 없다.
// 결과: 처음과 같으면 ‘원래대로’, 소유자가 여러 명이면 ‘끝나지 않음’, 그 밖(읽기 실패·늦게 반영될 쓰기가 남음)은 ‘결과 확인 못 함’.
async function adminConsoleOwnerReconcileV229154(env, householdId, { targetId, targetRole, others, attempts }) {
  const originalOwners = [...others, ...(targetRole === "owner" ? [targetId] : [])].sort();
  let now = await adminConsoleReadOwnersV229154(env, householdId);
  if (!now) return adminConsoleOwnerUnknownV229154("admin_owner_reconcile_read_failed");
  const landed = new Set();
  let outstanding = false;
  for (const uid of others) {
    const tried = attempts.get(uid);
    if (now.includes(uid) || (tried !== "applied" && tried !== "unknown")) continue;
    // 지금 소유자가 아니다 — 이번 내리기가 반영됐다(더 늦게 반영될 내리기는 없다). 다시 소유자로(조건부 admin → owner).
    landed.add(uid);
    if ((await adminConsoleRoleWriteV229154(env, householdId, uid, "admin", "owner")) === "unknown") outstanding = true;
  }
  if ([...attempts].some(([uid, result]) => result === "unknown" && !landed.has(uid))) outstanding = true;
  now = await adminConsoleReadOwnersV229154(env, householdId);
  if (!now) return adminConsoleOwnerUnknownV229154("admin_owner_restore_read_failed");
  const restored = others.some((uid) => now.includes(uid) && (attempts.get(uid) !== "unknown" || landed.has(uid)));
  if (restored && targetRole !== "owner") {
    if ((await adminConsoleRoleWriteV229154(env, householdId, targetId, "owner", targetRole)) === "unknown") outstanding = true;
    now = await adminConsoleReadOwnersV229154(env, householdId);
    if (!now) return adminConsoleOwnerUnknownV229154("admin_owner_rollback_read_failed");
  }
  if (!outstanding && now.join(",") === originalOwners.join(",")) {
    rememberOpsEvent({ kind: "owner_transfer_rolled_back", severity: "warn", path: "/admin/households/owner", method: "POST", detail: "admin_demote_not_applied" });
    return { code: "owner_transfer_rolled_back" };
  }
  if (!outstanding && now.length >= 2) {
    rememberOpsEvent({ kind: "owner_transfer_partial", severity: "error", path: "/admin/households/owner", method: "POST", detail: restored ? "admin_demote_not_applied" : "admin_owner_restore_unconfirmed" });
    return { code: "owner_transfer_partial", applied: true };
  }
  return adminConsoleOwnerUnknownV229154(restored ? "admin_owner_write_unknown" : "admin_owner_restore_unconfirmed");
}

// 가계부 잠금 + 관련 사람(새 소유자·지금 소유자들·넣을 사람)의 계정 잠금 안에서 일한다. 잠금 밖에서 읽은 소유자와 잠금 안에서 읽은 소유자가 하나라도
// 다르면(새로 생겼거나 빠졌거나 대상이 소유자가 됐으면) 다시 하게 한다(Codex 재검토 P2 #2 — 예전에는 새로 생긴 소유자만 봤다).
// 잠금 안에서는 소유자 줄과 대상 사람의 줄만 다시 읽는다(전체 명단을 읽지 않는다). task 에는 아직 풀지 않은 잠금 수(pendingReleases)를 넘긴다(처리 기록 몫).
async function adminConsoleLockedV229154(env, householdId, userIds, task) {
  const beforeOwners = adminConsoleOwnerIdsV229154(await adminConsoleOwnerRowsV229154(env, householdId)).sort();
  const lockIds = [...new Set([...userIds, ...beforeOwners].filter(Boolean))].sort();
  return withKakaoUserLifecycleLease(env, lockIds, async ({ assertFresh: lifecycleFresh }) => withHouseholdDatabaseLease(env, householdId, async ({ assertFresh: householdFresh }) => {
    const assertFresh = () => { lifecycleFresh(); householdFresh(); };
    const [owners, ...targets] = await Promise.all([
      adminConsoleOwnerRowsV229154(env, householdId),
      ...userIds.map((uid) => adminConsoleTargetRowsV229154(env, householdId, uid)),
    ]);
    if (adminConsoleOwnerIdsV229154(owners).sort().join(",") !== beforeOwners.join(",")) return { code: "admin_owner_retry" };
    return task({ rows: [...owners, ...targets.flat()], assertFresh, pendingReleases: lockIds.length + 1 });
  }));
}

// 소유자 바꾸기 결과 → 처리 기록 이름(끝까지 됨·여러 명·결과 모름·마지막 확인 못 함). 그 밖은 fallback.
function adminConsoleOwnerLogActionV229154(code = "", fallback = "owner") {
  return { owner_changed: "owner", owner_transfer_partial: "owner_partial", owner_transfer_unknown: "owner_unknown", owner_transfer_unverified: "owner_unverified" }[code] || fallback;
}

function adminConsoleErrorCodeV229154(err) {
  const text = safeError(err);
  if (/settings_rmw_household_missing/.test(text)) return "admin_household_not_found";
  if (isUncertainStorageWrite(err)) return "db_write_unknown";
  if (isHouseholdRoleCheckFailure(err)) return "household_role_check_failed";
  if (/lease|busy|claim/i.test(String(err?.code || err?.message || ""))) return "admin_busy";
  return "admin_action_failed";
}

// V22.9.156 Codex 재검토(P1): 가계부 칸은 주소와 폼의 household_id 를 모두 모아 공용 판정(adminRequestHouseholdChoiceV229156)으로 본다 — 서로 다른 값이
// 둘 이상이면 many(valid 아님 — 부르는 곳이 가계부를 읽기 전에 목록으로). 예전에는 폼의 첫 값만 읽어 [A, B] 는 A 를, 주소 B·폼 A 는 A 를 바꿨다.
async function adminConsoleFormV229154(request) {
  const form = await request.formData();
  const choice = adminRequestHouseholdChoiceV229156(request, form);
  const householdId = choice.id;
  return { form, householdId, many: choice.many, valid: !choice.many && ADMIN_CONSOLE_ID_RE_V229154.test(householdId) };
}

function adminConsoleBackV229154(householdId, query = "") {
  return redirectResponse(`/admin/households/${encodeURIComponent(householdId)}${query ? `?${query}` : ""}`);
}

// 처리한 뒤 상세로: 처리 기록 줄을 못 썼으면 log=missed 를 붙여 화면이 알린다(Codex 처음 검토 P2).
function adminConsoleDoneV229154(householdId, msg, logged) {
  return adminConsoleBackV229154(householdId, `msg=${msg}${logged === false ? "&log=missed" : ""}`);
}

// 쓰기 POST 의 공통 앞부분: 보낸 id 로 가계부를 읽어 표준 id 를 얻는다. { household } 또는 { response }(없음·읽기 실패).
async function adminConsoleMutationTargetV229154(env, rawId = "") {
  try {
    const household = await adminConsoleHouseholdRowV229154(env, rawId);
    if (!household) return { response: redirectResponse(ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154) };
    return { household, hid: String(household.id) };
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_read_failed", severity: "warn", path: "/admin/households", method: "POST", detail: safeError(err) });
    return { response: adminConsoleBackV229154(adminConsoleUuidLowerV229154(rawId), "err=admin_action_failed") };
  }
}

// 이름 바꾸기: 삭제와 같은 가계부 잠금 안에서 바꾸고 기록한다(Codex 처음 검토 P1 — 삭제가 이름을 확인한 뒤 지우기 전에 이름이 바뀌는 틈을 막는다).
async function handleAdminHouseholdRenameV229154(request, env) {
  const { form, householdId, valid, many } = await adminConsoleFormV229154(request);
  if (!valid) return redirectResponse(many ? ADMIN_CONSOLE_MANY_WRITE_REDIRECT_V229156 : ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
  const target = await adminConsoleMutationTargetV229154(env, householdId);
  if (target.response) return target.response;
  const hid = target.hid;
  const name = String(form.get("name") || "").trim().slice(0, 80);
  if (!name) return adminConsoleBackV229154(hid, "err=admin_name_required");
  let outcome;
  try {
    outcome = await withHouseholdDatabaseLease(env, hid, async ({ assertFresh }) => {
      assertFresh();
      const rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(hid)}&select=id,name`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ name }) });
      if (!safeArray(rows).length) return { code: "admin_household_not_found" };
      return { code: "renamed", logged: await adminConsoleLogV229154(env, hid, { action: "rename" }, 2) };
    });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_rename_failed", severity: "warn", path: "/admin/households/rename", method: "POST", detail: safeError(err) });
    const code = adminConsoleErrorCodeV229154(err);
    if (code === "admin_household_not_found") return redirectResponse(ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
    return adminConsoleBackV229154(hid, `err=${code === "admin_action_failed" ? "household_update_failed" : code}`);
  }
  if (outcome.code !== "renamed") return redirectResponse(ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
  return adminConsoleDoneV229154(hid, "renamed", outcome.logged);
}

// V22.9.157 총무 기능 켜기·끄기(features/treasurer-settlement-v229157.js 의 스위치 줄). 이름 바꾸기와 같은 가계부 잠금 안에서 지금 상태를 엄격하게 다시 읽고
// (못 읽으면 바꾸지 않는다), 이미 그 상태면 쓰지도 기록하지도 않는다. 끌 때도 줄을 지우지 않고 on:false 로 덮는다(상세에 끈 때가 남는다). 가계부가 없으면 잠금이
// 멈춰(settings_rmw_household_missing) 지운 가계부에 줄이 되살아나지 않는다.
async function handleAdminHouseholdTreasurerV229157(request, env) {
  // V22.9.156 의 관리 쓰기 폼 일곱과 같다: 주소·폼에 서로 다른 가계부가 둘 이상이면 아무것도 읽거나 바꾸지 않고 목록과 그 안내로.
  const { form, householdId, valid, many } = await adminConsoleFormV229154(request);
  if (!valid) return redirectResponse(many ? ADMIN_CONSOLE_MANY_WRITE_REDIRECT_V229156 : ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
  const target = await adminConsoleMutationTargetV229154(env, householdId);
  if (target.response) return target.response;
  const hid = target.hid;
  const turn = String(form.get("turn") || "");
  if (turn !== "on" && turn !== "off") return adminConsoleBackV229154(hid, "err=treasurer_failed");
  let outcome;
  try {
    outcome = await withHouseholdDatabaseLease(env, hid, async ({ assertFresh }) => {
      let state;
      try { state = await treasurerStateV229157(env, hid, { strict: true }); } catch (_) { return { code: "treasurer_unreadable" }; }
      if (state.on === (turn === "on")) return { code: "treasurer_same" };
      assertFresh();
      await saveSettingValue(env, treasurerSwitchKeyV229157(hid), treasurerSwitchValueV229157(turn === "on"));
      const action = turn === "on" ? "treasurer_on" : "treasurer_off";
      return { code: action, logged: await adminConsoleLogV229154(env, hid, { action }, 2) };
    });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_treasurer_failed", severity: "warn", path: "/admin/households/treasurer", method: "POST", detail: safeError(err) });
    const code = adminConsoleErrorCodeV229154(err);
    if (code === "admin_household_not_found") return redirectResponse(ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
    return adminConsoleBackV229154(hid, `err=${code === "admin_action_failed" ? "treasurer_failed" : code}`);
  }
  if (outcome.code === "treasurer_unreadable") return adminConsoleBackV229154(hid, "err=treasurer_unreadable");
  if (outcome.code === "treasurer_same") return adminConsoleBackV229154(hid, "msg=treasurer_same");
  return adminConsoleDoneV229154(hid, outcome.code, outcome.logged);
}

async function handleAdminHouseholdOwnerV229154(request, env) {
  const { form, householdId, valid, many } = await adminConsoleFormV229154(request);
  if (!valid) return redirectResponse(many ? ADMIN_CONSOLE_MANY_WRITE_REDIRECT_V229156 : ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
  const target = await adminConsoleMutationTargetV229154(env, householdId);
  if (target.response) return target.response;
  const hid = target.hid;
  const targetId = adminConsoleUuidLowerV229154(String(form.get("user_id") || "").trim());
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(targetId)) return adminConsoleBackV229154(hid, "err=admin_owner_target_invalid");
  let outcome;
  try {
    outcome = await adminConsoleLockedV229154(env, hid, [targetId], async ({ rows, assertFresh, pendingReleases }) => {
      const result = await adminConsoleOwnerStepsV229154(env, hid, targetId, rows, assertFresh);
      // 처리 기록은 같은 잠금 안에서, 처리기가 돌려준 실제 결과로 쓴다(끝까지 됐으면 ‘소유자 바꿈’, 여러 명이 남았으면 ‘끝나지 않음’,
      // 결과를 모르면 ‘결과 확인 못 함’, 마지막 확인 읽기만 실패했으면 ‘마지막 확인 못 함’).
      if (result.code === "owner_changed" || result.applied) {
        result.logged = await adminConsoleLogV229154(env, hid, { action: adminConsoleOwnerLogActionV229154(result.code, "owner_partial"), target: targetId, role: "owner" }, 1 + pendingReleases);
      }
      return result;
    });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_owner_failed", severity: "warn", path: "/admin/households/owner", method: "POST", detail: safeError(err) });
    const code = adminConsoleErrorCodeV229154(err);
    if (code === "admin_household_not_found") return redirectResponse(ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
    return adminConsoleBackV229154(hid, `err=${code}`);
  }
  if (outcome.code !== "owner_changed") return adminConsoleBackV229154(hid, `err=${outcome.code}${outcome.logged === false ? "&log=missed" : ""}`);
  return adminConsoleDoneV229154(hid, "owner_changed", outcome.logged);
}

// 회원 번호로 사람 넣기 1단계(GET): 번호로 찾은 사람(이름·가입일·로그인 수단·이 가계부의 지금 역할)을 보여 주고 확인을 받는다.
// 번호는 40비트라 다른 두 사람이 같은 번호일 수 있다 — 맞는 사람이 둘 이상이면 넣지 않는다(Codex 처음 검토 P1). 훑기가 실패했으면 겹치는지 몰라 넣지 않는다.
async function handleAdminHouseholdAddConfirmV229154(request, env, url) {
  // V22.9.156 Codex 재검토(P1): 주소에 서로 다른 가계부가 둘 이상이면 가계부·사람을 읽기 전에 목록으로(예전에는 첫 값의 가계부로 확인 화면을 그렸다).
  const householdChoice = adminHouseholdChoiceV229156(url.searchParams);
  if (householdChoice.many) return redirectResponse(ADMIN_CONSOLE_MANY_REDIRECT_V229156);
  const rawHid = householdChoice.id;
  const role = String(url.searchParams.get("role") || "member").trim();
  const code = normalizeMemberCodeV229121(String(url.searchParams.get("member_code") || ""));
  let household;
  try { household = await adminConsoleHouseholdRowV229154(env, rawHid); } catch (err) {
    return adminConsoleErrorPageV229154(url, "회원 번호로 넣기", "가계부를 읽지 못했어요. 잠시 뒤 다시 열어 주세요.", 503, "households");
  }
  if (!household) return adminConsoleErrorPageV229154(url, "회원 번호로 넣기", ADMIN_CONSOLE_MESSAGES_V229154.admin_household_not_found, 404, "households");
  const hid = String(household.id);
  if (!["member", "admin", "owner"].includes(role)) return adminConsoleBackV229154(hid, "err=admin_role_invalid");
  if (!code) return adminConsoleBackV229154(hid, "err=member_code_invalid");
  let found;
  try { found = await memberCodeCandidatesV229154(env, code); } catch (_) { found = { userIds: [], available: true, scanFailed: true, incomplete: true }; }
  if (!found.available) return adminConsoleBackV229154(hid, "err=member_code_unavailable");
  if (found.userIds.length > 1) return adminConsoleBackV229154(hid, "err=admin_member_code_ambiguous");
  // 두 자료원(기억 줄·최근 500명) 중 하나라도 읽지 못했으면 같은 번호의 다른 사람이 없는지 모른다 — 권한을 주는 화면으로 가지 않는다(Codex 재검토 P1 #3).
  if (found.incomplete) return adminConsoleBackV229154(hid, "err=member_code_lookup_failed");
  if (!found.userIds.length) return adminConsoleBackV229154(hid, "err=admin_member_code_not_found");
  const userId = found.userIds[0];
  let user;
  let identities;
  let membership;
  try {
    [user, identities, membership] = await Promise.all([
      supabase(env, `/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=id,nickname,kakao_user_key,created_at&limit=1`, { method: "GET" }).then((rows) => safeArray(rows)[0] || null),
      supabase(env, `/rest/v1/accountbook_user_identities?user_id=eq.${encodeURIComponent(userId)}&select=provider,provider_subject`, { method: "GET" }).catch(() => null),
      adminConsoleTargetRowsV229154(env, hid, userId),
    ]);
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_add_lookup_failed", severity: "warn", path: "/admin/households/add-member", method: "GET", detail: safeError(err) });
    return adminConsoleBackV229154(hid, "err=member_code_lookup_failed");
  }
  if (!user?.id) return adminConsoleBackV229154(hid, "err=admin_member_code_not_found");
  const currentRole = bestRoleFromRows(membership);
  const roleLabel = { member: "구성원", admin: "관리자", owner: "소유자" }[role];
  const blocker = adminConsoleMergedUserV229154(user) ? "admin_member_merged"
    : currentRole === "blocked" ? "admin_member_blocked"
      : currentRole === "owner" && role !== "owner" ? "admin_member_is_owner"
        : currentRole && currentRole === role ? "admin_member_exists" : "";
  const facts = [
    ["이름", escapeHtml(user.nickname || "이름 없음")],
    ["회원 번호", `<span class="adcMono">${escapeHtml(code)}</span>`],
    ["가입", escapeHtml(adminConsoleKstV229154(user.created_at)) || "-"],
    ["로그인 수단", adminConsoleLoginTextV229154(user, identities)],
    ["계정", adminConsoleKeyTextV229154(user.kakao_user_key)],
    ["이 가계부에서 지금", currentRole ? `<span class="adcBadge role">${escapeHtml(userHouseholdRoleLabel(currentRole))}</span>` : "참여 안 함"],
    ["넣을 역할", `<span class="adcBadge role">${escapeHtml(roleLabel)}</span>${role === "owner" ? ` <span class="adcMuted">(지금 소유자는 관리자가 돼요)</span>` : ""}`],
  ];
  const back = `/admin/households/${encodeURIComponent(hid)}`;
  const action = blocker
    ? `<div class="adcNotice ${blocker === "admin_member_exists" ? "adcInfo" : "adcErr"}" role="status">${escapeHtml(ADMIN_CONSOLE_MESSAGES_V229154[blocker])}</div><p><a class="adcBtn" href="${escapeHtml(back)}">가계부로 돌아가기</a></p>`
    : `<form method="post" action="/admin/households/add-member" class="adcInline"><input type="hidden" name="household_id" value="${escapeHtml(hid)}"/><input type="hidden" name="user_id" value="${escapeHtml(String(user.id))}"/><input type="hidden" name="member_code" value="${escapeHtml(code)}"/><input type="hidden" name="role" value="${escapeHtml(role)}"/><button class="adcBtn primary" type="submit">이 사람을 ${escapeHtml(roleLabel)}(으)로 넣기</button><a class="adcBtn" href="${escapeHtml(back)}">취소</a></form>`;
  const body = `<section class="adcPanel"><h2>이 사람이 맞는지 확인하세요</h2><dl class="adcFacts">${facts.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${v}</dd>`).join("")}</dl><p class="adcMuted">문의한 사람이 알려 준 이름·가입 시기·로그인 수단과 맞을 때만 넣으세요.</p>${action}</section>`;
  return htmlResponse(adminConsolePageV229154({ title: "회원 번호로 넣기", active: "households", householdId: hid, url, lead: `<a href="${escapeHtml(back)}">${escapeHtml(household.name || "이름 없는 가계부")}</a> 에 넣기 전에 사람을 확인해요.`, body }));
}

// 넣기 판정(잠금 안): 없으면 넣고(소유자면 관리자로 넣은 뒤 소유자 옮기기), 승인 대기면 그 역할로 올리고, 이미 있으면 역할만 맞춘다. 차단된 사람은 넣지 않는다.
// 넣기는 겹치면 건너뛴다(ignore-duplicates) — 예전 merge-duplicates 는 확인한 뒤 그 사이 생긴 줄(차단 포함)의 역할을 덮어썼다(Codex 처음 검토 P1).
// 겹쳤으면 그 사람 줄을 다시 읽어 지금 역할로 다시 판정한다. logRole: 바꾼 것이 있으면 처리 기록에 남길 역할.
// 소유자로 넣을 때는 넣기 전 상태(prior: "none" = 이번에 줄을 만들었다, "pending" = 승인 대기를 관리자로 올렸다)를 들고 있다가, 소유자 옮기기가
// 되지 않으면 그 상태로 되돌린다(Codex 재검토 P1 #2 — 예전에는 관리자로 남겨 둔 채 ‘원래대로 돌려놓았어요’ 라고 했다).
async function adminConsoleAddStepsV229154(env, householdId, userId, role, rows, assertFresh) {
  let current = rows;
  let existing = bestRoleFromRows(current.filter((row) => row.user_id === userId));
  let prior = "";
  if (!existing) {
    assertFresh();
    await markKakaoChatFirstHistory(env, userId);
    assertFresh();
    const startRole = role === "owner" ? "admin" : role;
    const inserted = await supabase(env, "/rest/v1/household_members?on_conflict=household_id,user_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ household_id: householdId, user_id: userId, role: startRole }),
    });
    if (Array.isArray(inserted) && inserted.some((row) => String(row?.user_id || "") === userId)) {
      if (role !== "owner") return { code: "member_added", logRole: role };
      existing = startRole;
      prior = "none";
      current = [...current.filter((row) => row.user_id !== userId), { user_id: userId, role: startRole }];
    } else {
      const again = await adminConsoleTargetRowsV229154(env, householdId, userId);
      existing = bestRoleFromRows(again);
      if (!existing) throw new Error("admin_member_insert_not_applied");
      current = [...current.filter((row) => row.user_id !== userId), ...again];
    }
  }
  if (!prior) {
    if (existing === "blocked") return { code: "admin_member_blocked" };
    if (existing === "owner" && role !== "owner") return { code: "admin_member_is_owner" };
    if (role !== "owner") {
      if (existing === role) return { code: "admin_member_exists" };
      assertFresh();
      await markKakaoChatFirstHistory(env, userId);
      assertFresh();
      if (!(await adminConsolePatchRoleV229154(env, householdId, userId, `&role=eq.${encodeURIComponent(existing)}`, role))) throw new Error("admin_member_role_not_applied");
      return { code: "member_added", logRole: role };
    }
    if (existing === "pending") {
      assertFresh();
      const raised = await adminConsoleRoleWriteV229154(env, householdId, userId, "pending", "admin");
      if (raised === "not_applied") throw new Error("admin_member_role_not_applied");
      // 올렸는지 모르면 소유자로 옮기지 않는다(늦게 관리자가 될 수 있다 — ‘결과를 확인하지 못함’ 으로 안내).
      if (raised === "unknown") throw adminConsoleUnknownWriteErrorV229154("admin_member_pending_raise_unknown");
      prior = "pending";
      current = [...current.filter((row) => row.user_id !== userId), { user_id: userId, role: "admin" }];
    }
  }
  let moved;
  try {
    moved = await adminConsoleOwnerStepsV229154(env, householdId, userId, current, assertFresh);
  } catch (err) {
    // 소유자로 올리기 전에 멈췄다(소유자는 그대로) — 이번에 넣거나 올린 것을 되돌린 것을 확인했으면 예전처럼 실패로 알린다.
    if (!prior || (await adminConsoleUndoAddV229154(env, householdId, userId, prior))) throw err;
    return { code: "admin_member_left_admin", logRole: "admin" };
  }
  if (moved.code === "owner_changed") return { code: "member_added", logRole: "owner" };
  if (moved.code === "admin_owner_same") return { code: "admin_member_exists" };
  // 소유자로 올라갔거나 올라갔을 수 있다(여러 명·결과 모름·마지막 확인 못 함) — 그대로 두고 그 결과로 기록한다.
  if (moved.applied) return { ...moved, logRole: "owner" };
  // 소유자로 올리지 못하고 원래대로 돌렸다 — 넣기 전 상태(참여 안 함·승인 대기)까지 되돌린다. 되돌린 것을 확인하지 못하면 관리자로 남았을 수 있다고 알린다.
  if (!prior || (await adminConsoleUndoAddV229154(env, householdId, userId, prior))) return moved;
  return { code: "admin_member_left_admin", logRole: "admin" };
}

// 소유자로 넣다 멈췄을 때 넣기 전 상태로: 이번에 만든 줄은 관리자일 때만 지우고(조건부 DELETE), 승인 대기였던 사람은 관리자일 때만 승인 대기로 돌린다.
// 다시 읽어 넣기 전과 같으면 true. 쓰기나 읽기가 실패하면 false(운영 사건).
async function adminConsoleUndoAddV229154(env, householdId, userId, prior) {
  try {
    if (prior === "none") {
      await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=eq.${encodeURIComponent(userId)}&role=eq.admin`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    } else {
      await adminConsoleRoleWriteV229154(env, householdId, userId, "admin", "pending");
    }
  } catch (_) {
    /* 아래에서 다시 읽어 판정한다 */
  }
  const role = await adminConsoleReadRoleV229154(env, householdId, userId);
  const undone = role === (prior === "none" ? "" : "pending");
  if (!undone) rememberOpsEvent({ kind: "admin_member_add_undo_failed", severity: "error", path: "/admin/households/add-member", method: "POST", detail: `prior_${prior}` });
  return undone;
}

// 회원 번호로 사람 넣기 2단계(POST): 확인 화면이 실어 보낸 사용자 id 의 회원 번호를 서버가 다시 계산해 맞을 때만 넣는다(확인 뒤 다른 사람 id 로 바꾼 요청을 막는다).
async function handleAdminHouseholdAddMemberV229154(request, env) {
  const { form, householdId, valid, many } = await adminConsoleFormV229154(request);
  if (!valid) return redirectResponse(many ? ADMIN_CONSOLE_MANY_WRITE_REDIRECT_V229156 : ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
  const role = String(form.get("role") || "member").trim();
  const rawCode = String(form.get("member_code") || "").trim().slice(0, 40);
  const userId = adminConsoleUuidLowerV229154(String(form.get("user_id") || "").trim());
  const target = await adminConsoleMutationTargetV229154(env, householdId);
  if (target.response) return target.response;
  const hid = target.hid;
  if (!["member", "admin", "owner"].includes(role)) return adminConsoleBackV229154(hid, "err=admin_role_invalid");
  const code = normalizeMemberCodeV229121(rawCode);
  if (!code) return adminConsoleBackV229154(hid, "err=member_code_invalid");
  // 처음 입력(상세 화면의 회원 번호 칸)과 확인 화면을 거치지 않은 POST 는 확인 화면으로 보낸다 — 권한은 사람을 보고 확인한 뒤에만 준다. 확인 주소에는
  // 다시 만든 값(저장소의 가계부 id·표준 회원 번호·고른 역할)만 싣는다(Codex 재검토 P1 #9 — 예전 상세 폼은 GET 이라 잘못 붙여 넣은 글이 검사 전에
  // 브라우저 기록에 남았고, 이 길도 받은 원문을 Location 에 옮겨 적었다).
  if (!userId) return redirectResponse(`/admin/households/add-member?household_id=${encodeURIComponent(hid)}&member_code=${encodeURIComponent(code)}&role=${encodeURIComponent(role)}`);
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(userId)) return adminConsoleBackV229154(hid, "err=admin_member_code_mismatch");
  const expected = await memberCodeForUserV229121(env, userId);
  if (!expected) return adminConsoleBackV229154(hid, "err=member_code_unavailable");
  if (expected !== code) return adminConsoleBackV229154(hid, "err=admin_member_code_mismatch");
  // 확인 화면과 같은 찾기를 한 번 더 — 그 번호에 맞는 사람이 이 사람 하나일 때만 넣는다(겹치는 번호는 확인 화면을 거치지 않은 요청이어도 넣지 않는다).
  let found;
  try { found = await memberCodeCandidatesV229154(env, code); } catch (_) { found = { userIds: [], available: true, scanFailed: true, incomplete: true }; }
  if (!found.available) return adminConsoleBackV229154(hid, "err=member_code_unavailable");
  if (found.userIds.length > 1) return adminConsoleBackV229154(hid, "err=admin_member_code_ambiguous");
  if (found.incomplete) return adminConsoleBackV229154(hid, "err=member_code_lookup_failed");
  if (found.userIds[0] !== userId) return adminConsoleBackV229154(hid, "err=admin_member_code_not_found");
  let outcome;
  try {
    outcome = await adminConsoleLockedV229154(env, hid, [userId], async ({ rows, assertFresh, pendingReleases }) => {
      // 잠금 안에서 사람 줄을 다시 읽는다 — 확인한 뒤 계정 통합(같은 사용자 잠금을 잡는다)으로 이전 계정이 됐으면 넣지 않는다(Codex 처음 검토 P1).
      const users = await supabase(env, `/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=id,nickname,kakao_user_key&limit=1`, { method: "GET" });
      if (!Array.isArray(users)) throw new Error("admin_member_user_read_invalid");
      const user = users[0];
      if (!user?.id) return { code: "admin_member_user_missing" };
      if (adminConsoleMergedUserV229154(user)) return { code: "admin_member_merged" };
      const result = await adminConsoleAddStepsV229154(env, hid, userId, role, rows, assertFresh);
      if (result.logRole) {
        result.logged = await adminConsoleLogV229154(env, hid, { action: result.code === "member_added" ? "add" : adminConsoleOwnerLogActionV229154(result.code, "add"), target: userId, role: result.logRole }, 1 + pendingReleases);
      }
      return result;
    });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_console_add_failed", severity: "warn", path: "/admin/households/add-member", method: "POST", detail: safeError(err) });
    const code2 = adminConsoleErrorCodeV229154(err);
    if (code2 === "admin_household_not_found") return redirectResponse(ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
    return adminConsoleBackV229154(hid, `err=${code2}`);
  }
  if (outcome.code !== "member_added") return adminConsoleBackV229154(hid, `${outcome.code === "admin_member_exists" ? "msg" : "err"}=${outcome.code}${outcome.logged === false ? "&log=missed" : ""}`);
  return adminConsoleDoneV229154(hid, "member_added", outcome.logged);
}

// 역할 바꾸기·승인·내보내기는 예전 관리자 처리기(잠금·마지막 소유자 막기·뒷정리)를 그대로 쓴다. DB 가 돌려준 표준 id 와 이 화면으로 돌아올 주소를
// 실어 보내고(대소문자가 다른 id 로 다른 잠금 키를 잡지 않게 — Codex 처음 검토 P1), 처리기가 실제로 바꾼 뒤 같은 잠금 안에서 부르는 onApplied 로
// 처리 기록을 쓴다(예전에는 복귀 주소의 글자로 성공을 짐작했다). 소유자 역할은 여기서 바꾸지 않는다(‘소유자 바꾸기’ 로).
async function handleAdminHouseholdMemberProxyV229154(request, env, action) {
  const peek = await request.clone().formData();
  // V22.9.156 Codex 재검토(P1): 주소·폼의 가계부 칸을 모두 본다 — 서로 다른 값이 둘 이상이면 넘기지 않고 목록으로(예전에는 폼의 첫 값만 넘겼다).
  const choice = adminRequestHouseholdChoiceV229156(request, peek);
  if (choice.many) return redirectResponse(ADMIN_CONSOLE_MANY_WRITE_REDIRECT_V229156);
  const rawHid = choice.id;
  if (!ADMIN_CONSOLE_ID_RE_V229154.test(rawHid)) return redirectResponse(ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
  const target = await adminConsoleMutationTargetV229154(env, rawHid);
  if (target.response) return target.response;
  const hid = target.hid;
  const userId = adminConsoleUuidLowerV229154(String(peek.get("user_id") || "").trim());
  const role = String(peek.get("role") || "").trim().toLowerCase();
  if (action === "role" && role === "owner") return adminConsoleBackV229154(hid, "err=admin_member_is_owner");
  const body = new URLSearchParams();
  for (const [key, value] of peek.entries()) if (typeof value === "string" && !["household_id", "user_id", "return_to"].includes(key)) body.append(key, value);
  body.set("household_id", hid);
  body.set("user_id", userId);
  body.set("return_to", `/admin/households/${encodeURIComponent(hid)}`);
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  headers.set("content-type", "application/x-www-form-urlencoded;charset=UTF-8");
  const proxied = new Request(request.url, { method: "POST", headers, body: body.toString() });
  let logged = null;
  // 잠금은 예전 처리기가 잡은 사용자 하나 + 가계부 하나 — 처리 기록 1 + 풀기 2 몫을 남겨 둔다.
  const hooks = { onApplied: async () => { logged = await adminConsoleLogV229154(env, hid, { action, target: userId, ...(action === "role" && role ? { role } : {}) }, 3); } };
  const response = action === "role" ? await handleAdminMemberUpdate(proxied, env, hooks) : await handleAdminMemberRemove(proxied, env, hooks);
  if (logged !== false) return response;
  let location = String(response.headers.get("location") || "");
  try {
    const next = new URL(location, "https://admin.local");
    next.searchParams.set("log", "missed");
    location = `${next.pathname}${next.search}`;
  } catch (_) { return response; }
  return redirectResponse(location);
}

// 영구 삭제: 가계부 이름을 그대로 적어야 지운다(이름이 빈 가계부는 id 앞 8자리 — ‘삭제’ 는 아무 가계부에나 맞는 글이라 받지 않는다).
// 확인한 이름은 지우기 직전(가계부 잠금 안)에 다시 대 본다 — 그 사이 이름이 바뀌었으면 지우지 않는다(Codex 처음 검토 P1, purgeHouseholdData 의 expectedName).
// 예전 관리자 화면(/admin/household/delete)의 ‘삭제’ 입력은 그 화면에서만 계속 받는다(즐겨찾기·옛 화면 호환).
async function handleAdminHouseholdDeleteV229154(request, env) {
  const { form, householdId, valid, many } = await adminConsoleFormV229154(request);
  if (!valid) return redirectResponse(many ? ADMIN_CONSOLE_MANY_WRITE_REDIRECT_V229156 : ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
  const typed = String(form.get("confirm_name") || "").trim();
  const target = await adminConsoleMutationTargetV229154(env, householdId);
  if (target.response) return target.response;
  const hid = target.hid;
  const storedName = String(target.household.name ?? "");
  const expected = storedName.trim();
  if (expected) {
    if (!typed || typed !== expected) return adminConsoleBackV229154(hid, "err=admin_delete_name_mismatch");
  } else if (!typed || typed.toLowerCase() !== adminConsoleShortIdV229154(hid).toLowerCase()) {
    return adminConsoleBackV229154(hid, "err=admin_delete_id_mismatch");
  }
  let result;
  try {
    result = await purgeHouseholdData(env, hid, { expectedName: storedName, opsPath: "/admin/households/delete" });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_household_delete_failed", severity: "error", path: "/admin/households/delete", method: "POST", detail: safeError(err) });
    const detail = String(err?.message || "");
    if (/settings_rmw_household_missing/.test(safeError(err))) return redirectResponse(ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
    // V22.9.154 재검토 #27: 시작하지 않은 까닭(줄 수·범위·호출 몫)을 갈라 알린다.
    const refusal = householdPurgeRefusalCodeV229154(err);
    const code = /^(household_import_pending|household_import_busy|household_delete_name_changed)$/.test(detail) ? detail
      : refusal ? refusal
        : isUncertainStorageWrite(err) ? "db_write_unknown"
          : /settings_rmw_busy/.test(detail) ? "admin_busy" : "household_delete_failed";
    return adminConsoleBackV229154(hid, `err=${code}`);
  }
  // 지운 가계부에는 처리 기록 줄을 새로 쓰지 않는다(삭제가 그 가계부의 기록 줄을 잠금 안에서 모두 지웠고 상세도 열리지 않는다). 운영 사건에만 남긴다.
  rememberOpsEvent({ kind: "admin_household_deleted", severity: "info", path: "/admin/households/delete", method: "POST", detail: "admin console delete" });
  // V22.9.154 재검토 #6·#8: 지운 뒤의 정리 결과는 공용 삭제가 돌려준다(cleanupPending — 지우지 못한 단계 이름). 남았으면 그 id 의 주소로 보내 그 자리에서 알리고
  // [남은 줄 정리]·[남은 처리 기록 지우기] 단추를 둔다(운영 사건 household_cleanup_pending 에도 가계부 id 가 남는다). 예전처럼 지운 뒤 처리 기록 줄을 다시 읽지
  // 않는다 — 읽기가 실패하거나 호출 몫이 없으면 남은 줄을 알리지 못했고, 처리 기록 밖의 정리(화면 기억·본인 확인·권한 줄)는 보지 않았다.
  const pendingSteps = safeArray(result?.cleanupPending);
  if (pendingSteps.length) return adminConsoleBackV229154(hid, `msg=${pendingSteps.every((step) => step === "admin_logs") ? "deleted_logs_left" : "deleted_cleanup_left"}`);
  return redirectResponse("/admin/households?msg=deleted");
}

// 없는 가계부에 남은 줄 정리(지울 때 정리하지 못한 줄 — 운영 사건 household_cleanup_pending·admin_log_cleanup_pending). 가계부가 있거나 있는지 읽지 못하면
// 아무것도 지우지 않는다. V22.9.154 재검토 #6·#8: 처리 기록 줄만이 아니라 삭제 뒤 정리의 모든 단계(cleanupDeletedHouseholdLeftoversV229154 — 처리 기록·화면 기억·
// 카카오톡 본인 확인·권한·카드 목표·채팅방 연결 표시·1:1 선택)를 같은 조건으로 다시 한다. 다 지우면 목록으로, 남으면 그 id 의 주소로 돌아가 다시 알린다.
async function handleAdminHouseholdClearLogsV229154(request, env) {
  const { householdId, many } = await adminConsoleFormV229154(request);
  if (many) return redirectResponse(ADMIN_CONSOLE_MANY_WRITE_REDIRECT_V229156);
  const id = adminConsoleUuidLowerV229154(householdId);
  if (!ADMIN_CONSOLE_UUID_RE_V229154.test(id)) return redirectResponse(ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
  let outcome;
  try {
    outcome = await cleanupDeletedHouseholdLeftoversV229154(env, id, { opsPath: "/admin/households/clear-logs" });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_log_cleanup_pending", severity: "warn", path: "/admin/households/clear-logs", method: "POST", detail: safeError(err) });
    return adminConsoleBackV229154(id, "err=admin_action_failed");
  }
  if (outcome?.status === "exists") return adminConsoleBackV229154(id);
  if (outcome?.status !== "done") return adminConsoleBackV229154(id, "err=admin_action_failed");
  const left = safeArray(outcome.cleanupPending);
  if (left.length) return adminConsoleBackV229154(id, `msg=${left.every((step) => step === "admin_logs") ? "deleted_logs_left" : "deleted_cleanup_left"}`);
  return redirectResponse("/admin/households?msg=admin_logs_cleared");
}

// 경로 끝의 / 를 끝에서부터 한 번만 훑어 뗀다(Codex 처음 검토 P2 — 예전 정규식 /\/+$/ 는 가운데에 / 가 길게 이어진 경로에서 자리마다 다시 훑었다).
function adminConsoleTrimPathV229154(pathname = "") {
  const raw = String(pathname || "");
  let end = raw.length;
  while (end > 1 && raw.charCodeAt(end - 1) === 47) end -= 1;
  return raw.slice(0, end);
}

// V22.9.156 Codex 재검토(P1): 가계부를 여는 GET 주소에 서로 다른 가계부가 둘 이상 실렸는지 — 목록(/admin/households)은 ?id= 와 ?household_id= 를 함께,
// 상세 기록 CSV·회원 번호 넣기 확인은 ?household_id= 를 공용 판정(adminHouseholdChoiceV229156)으로 본다. 다른 주소는 false.
function adminConsoleHouseholdManyV229156(url, path = "") {
  if (path !== "/admin/households" && path !== "/admin/households/backup.csv" && path !== "/admin/households/add-member") return false;
  const params = new URLSearchParams();
  for (const key of path === "/admin/households" ? ["id", "household_id"] : ["household_id"]) for (const value of url.searchParams.getAll(key)) params.append("household_id", value);
  return adminHouseholdChoiceV229156(params).many;
}

// 로그인으로 돌려보낼 때의 복귀 주소(Codex 재검토 P1 #9): 원문 주소를 고쳐 쓰지 않고 경로마다 허용한 칸 이름과 값 꼴로 새로 만든다 — 그 밖의 칸
// (botUserKey 처럼 이름 자체가 민감한 칸 포함)은 값이 평범해도 남기지 않는다(예전에는 칸의 값만 보고 주소 꼴이 아니면 남겼다). 찾기 글에 붙여 넣은
// 주소는 허용한 식별자만, 목록 이름 칸의 주소는 빼고, id 칸은 uuid(사용자 쪽은 회원 번호도) 꼴만 남긴다. 모르는 하위 경로는 그 목록으로.
function adminConsoleLoginReturnUrlV229154(url) {
  const path = adminConsoleTrimPathV229154(url.pathname);
  const read = (key) => adminConsoleCapV229154(url.searchParams.get(key) || "").trim();
  const out = new URLSearchParams();
  const put = (key, value) => { if (value) out.set(key, value); };
  const code = (key) => { const value = read(key); if (/^[a-z0-9_]{1,60}$/.test(value)) put(key, value); };
  const notices = () => { code("msg"); code("err"); if (read("log") === "missed") put("log", "missed"); };
  const householdMany = adminConsoleHouseholdManyV229156(url, path);
  const page = () => { const value = read("page"); if (/^[1-9][0-9]{0,8}$/.test(value)) put("page", value); };
  let target = path;
  if (path === "/admin/find") {
    const q = read("q");
    if (adminConsoleLooksLikeUrlV229154(q)) {
      const safe = adminConsoleSafeQueryV229154(q);
      if (safe) { put("q", safe); put("from", "url"); }
    } else {
      put("q", q.slice(0, 300));
      if (read("from") === "url") put("from", "url");
    }
    code("err");
    // V22.9.155: 가계부 고르기에서 온 찾기의 탭(허용 목록만).
    put("for", adminChooserTargetV229155(read("for")));
  } else if (householdMany) {
    // V22.9.156 Codex 재검토(P1): 가계부가 둘 이상 실린 주소(목록의 ?id=·?household_id=, 상세 기록 CSV, 회원 번호 넣기 확인)는 첫 값을 남기지 않고 목록과
    // 그 안내로 돌아간다 — 로그인 뒤에도 그 요청을 첫 값의 가계부로 열지 않는다.
    target = "/admin/households";
    put("err", "admin_household_many");
  } else if (path === "/admin/households") {
    put("id", adminConsoleExactUuidV229154(read("id") || read("household_id")));
    const name = read("name");
    if (!adminConsoleLooksLikeUrlV229154(name)) put("name", adminConsoleNameTextV229154(name));
    for (const key of ["from", "to"]) { const value = read(key); if (/^\d{4}-\d{2}-\d{2}$/.test(value)) put(key, value); }
    const kind = read("kind");
    if (Object.hasOwn(ADMIN_CONSOLE_KIND_LABELS_V229154, kind)) put("kind", kind);
    page();
    notices();
  } else if (path === "/admin/users") {
    const direct = read("id") || read("user_id");
    put("id", adminConsoleExactUuidV229154(direct) || adminConsoleExactMemberCodeV229154(direct));
    page();
  } else if (path === "/admin/households/backup.csv") {
    put("household_id", adminConsoleExactUuidV229154(read("household_id")));
  } else if (path === "/admin/households/add-member") {
    put("household_id", adminConsoleExactUuidV229154(read("household_id")));
    put("member_code", normalizeMemberCodeV229121(read("member_code").slice(0, 40)));
    const role = read("role");
    if (["member", "admin", "owner"].includes(role)) put("role", role);
  } else if (path.startsWith("/admin/households/") || path.startsWith("/admin/users/")) {
    const users = path.startsWith("/admin/users/");
    let segment = "";
    try { segment = decodeURIComponent(path.slice(path.lastIndexOf("/") + 1)); } catch (_) { segment = ""; }
    const id = adminConsoleExactUuidV229154(segment) || (users ? adminConsoleExactMemberCodeV229154(segment) : "");
    target = id ? `${users ? "/admin/users/" : "/admin/households/"}${id}` : users ? "/admin/users" : "/admin/households";
    if (id) notices();
  } else {
    target = "/admin/find";
  }
  const text = out.toString();
  return new URL(`${target}${text ? `?${text}` : ""}`, url.origin);
}

// 라우터에서 부른다: 관리자 세션을 먼저 본다(사용자 세션이 함께 있어도 관리 화면이 열린다). 모르는 하위 주소는 null(아래 경로가 404 로).
// ?id= 로 온 값은 꼴을 보고 새로 만든 상세 주소로(Codex 재검토 P1 #9): uuid 전체면 소문자 uuid, 사용자 쪽은 회원 번호도 표준 꼴로. 주소 꼴(채팅 키가 함께
// 올 수 있다)이면 찾기 규칙으로 줄인 주소로 — 원문을 경로에 옮겨 적지 않는다. 그 밖의 짧은 id 꼴은 예전처럼 그 상세로(없으면 ‘찾지 못함’), 다른 글은 목록으로.
function adminConsoleDirectRedirectV229154(direct, base) {
  const raw = adminConsoleCapV229154(direct).trim();
  if (adminConsoleLooksLikeUrlV229154(raw)) {
    const safe = adminConsoleSafeQueryV229154(raw);
    return redirectResponse(safe ? `/admin/find?q=${encodeURIComponent(safe)}&from=url` : "/admin/find?err=admin_find_url_no_id");
  }
  const users = base === "/admin/users/";
  const id = adminConsoleExactUuidV229154(raw) || (users ? adminConsoleExactMemberCodeV229154(raw) : "");
  if (id) return redirectResponse(`${base}${id}`);
  if (ADMIN_CONSOLE_ID_RE_V229154.test(raw)) return redirectResponse(`${base}${encodeURIComponent(raw)}`);
  return redirectResponse(users ? "/admin/users" : ADMIN_CONSOLE_NOT_FOUND_REDIRECT_V229154);
}

async function routeAdminConsoleV229154(request, env, url) {
  const path = adminConsoleTrimPathV229154(url.pathname);
  const method = request.method;
  const isGet = method === "GET" || method === "HEAD";
  if (!isGet && method !== "POST") return null;
  const known = path === "/admin/find" || path === "/admin/households" || path === "/admin/users" || /^\/admin\/(?:households|users)\/[^/]+$/.test(path);
  if (!known) return null;
  // 관리 화면 POST 는 같은 출처라는 적극적 증거를 요구한다(Codex 처음 검토 — 판정은 라우터 앞단의 관리자 전용 확인과 같은 함수). 사이트 공통 확인
  // (csrfOriginAllowed)의 Bearer·same-site·none·머리 없음 예외는 여기서 쓰지 않는다. 사건에는 고정된 경로 이름만 남긴다(Codex 재검토 P1 #9).
  if (!isGet && !adminSameOriginProofV229154(request, url)) {
    rememberOpsEvent({ kind: "admin_console_origin_blocked", severity: "warn", path: opsEventPathV229154(path), method, detail: "admin console post without same-origin proof" });
    return csrfRejectedResponse(url, request);
  }
  if (!(await verifyAdminSession(request, env))) {
    if (isGet) return redirectResponse(adminLoginLocation(adminConsoleLoginReturnUrlV229154(url)));
    // V22.9.155 Codex 처음 검토(P2): 가계부 고르기를 열어 둔 사이 세션이 끝나 찾기를 보내면, 로그인 뒤 그 화면의 고르기로 돌아오게 한다
    // (찾던 글은 복귀 주소에 싣지 않는다 — for 는 허용 목록만).
    if (path === "/admin/find") {
      let forTab = "";
      try { forTab = adminChooserTargetV229155((await request.formData()).get("for")); } catch (_) { forTab = ""; }
      // adminLoginLocation 은 URL 객체를 받는다(pathname·search) — 고르기 주소를 이 요청의 출처로 풀어 넘긴다.
      if (forTab) return redirectResponse(adminLoginLocation(new URL(adminChooserHrefV229155(forTab), url)));
    }
    return redirectResponse("/admin-view");
  }
  if (isGet) {
    if (path === "/admin/find") return handleAdminFindV229154(request, env, url);
    if (path === "/admin/households") {
      // V22.9.156 Codex 재검토(P1): ?id=·?household_id= 에 서로 다른 가계부가 둘 이상이면 어느 상세로도 가지 않고 목록과 안내로(예전에는 첫 값의 상세로).
      if (adminConsoleHouseholdManyV229156(url, path)) return redirectResponse(ADMIN_CONSOLE_MANY_REDIRECT_V229156);
      const direct = String(url.searchParams.get("id") || url.searchParams.get("household_id") || "").trim();
      if (direct) return adminConsoleDirectRedirectV229154(direct, "/admin/households/");
      return handleAdminHouseholdListV229154(request, env, url);
    }
    if (path === "/admin/households/backup.csv") return handleAdminHouseholdCsvV229154(request, env, url);
    if (path === "/admin/households/add-member") return handleAdminHouseholdAddConfirmV229154(request, env, url);
    if (path === "/admin/users") {
      const direct = String(url.searchParams.get("id") || url.searchParams.get("user_id") || "").trim();
      if (direct) return adminConsoleDirectRedirectV229154(direct, "/admin/users/");
      return handleAdminUserListV229154(request, env, url);
    }
    let segment = "";
    try { segment = decodeURIComponent(path.slice(path.lastIndexOf("/") + 1)); } catch (_) { segment = ""; }
    if (path.startsWith("/admin/households/")) return handleAdminHouseholdDetailV229154(request, env, url, segment);
    return handleAdminUserDetailV229154(request, env, url, segment);
  }
  if (path === "/admin/find") return handleAdminFindPostV229154(request);
  if (path === "/admin/households") return handleAdminHouseholdListPostV229154(request);
  if (path === "/admin/households/rename") return handleAdminHouseholdRenameV229154(request, env);
  if (path === "/admin/households/owner") return handleAdminHouseholdOwnerV229154(request, env);
  if (path === "/admin/households/add-member") return handleAdminHouseholdAddMemberV229154(request, env);
  if (path === "/admin/households/member-role") return handleAdminHouseholdMemberProxyV229154(request, env, "role");
  if (path === "/admin/households/remove-member") return handleAdminHouseholdMemberProxyV229154(request, env, "remove");
  if (path === "/admin/households/delete") return handleAdminHouseholdDeleteV229154(request, env);
  if (path === "/admin/households/clear-logs") return handleAdminHouseholdClearLogsV229154(request, env);
  if (path === "/admin/households/treasurer") return handleAdminHouseholdTreasurerV229157(request, env);
  return null;
}
// @build:exports-start
export {
  ADMIN_CONSOLE_ID_RE_V229154, ADMIN_CONSOLE_KIND_LABELS_V229154, ADMIN_CONSOLE_LOG_LABELS_V229154,
  ADMIN_CONSOLE_LOG_PREFIX_V229154, adminConsoleCountV229154, adminConsoleHouseholdKindV229154,
  adminConsoleHouseholdTableV229154, adminConsoleKstDayStartIsoV229154, adminConsoleKstV229154,
  adminConsolePageMembersV229154, adminConsolePageV229154, adminConsoleRoomLinkCountV229154,
  adminConsoleShortIdV229154, routeAdminConsoleV229154,
};
// @build:exports-end
