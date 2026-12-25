// @build:imports-start
import { appName } from "../public/site-config.js";
import { detectKakaoNaturalIntent, normalizeKakaoIntentText } from "./intent-nlu.js";
import { KAKAO_RECORD_MENTION_BUTTON } from "./response-builders.js";
import {
  kakaoCutAmountGuardV229181, kakaoManCommaAmountV229182, stripKakaoBotMention,
} from "./request-guards.js";
import { isKakaoWipeTalkV229185, kakaoPlainAmountHintV229185 } from "./plain-talk-v229185.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { RECORD_EDIT_CONFLICT_MESSAGE_V229104, escapeHtml } from "../domain/transactions-core.js";
// @build:imports-end

function mergedOptions(base, extra) {
  const seen = new Set();
  const out = [];
  for (const v of [...base, ...extra]) {
    const s = String(v || "").trim();
    if (!s || seen.has(s)) continue;
    seen.add(s); out.push(s);
  }
  return out;
}

// V22.9.93 X-13: 부르는 쪽이 직접 이스케이프하는 화면은 평문을 받는다(이스케이프한 값을 한 번 더 이스케이프하면 &quot; 가 그대로 보인다).
function formatMessageText(msg) {
  if (msg === "signup_created_invite_missing") return "계정을 만들고 로그인했습니다. 입력한 초대코드는 찾지 못했습니다. 가입을 다시 누르지 말고 아래에서 가계부를 만들거나 초대코드로 참여하세요.";
  if (msg === "import_preview_expired") return "가져오기 미리보기가 만료되었거나 현재 계정·가계부와 맞지 않습니다. 원본은 저장되지 않았으니 파일을 다시 선택해 미리보기를 만들어 주세요.";
  if (msg === "member_alias_updated") return "참여자 이름을 수정했습니다.";
  const friendly = {
    backup_login_saved: "내 계정 로그인 비밀번호를 저장했습니다. 이전에 보던 화면으로 돌아왔습니다.",
    // V22.9.88 Y-3: 비밀번호는 바뀌었지만 이 기기의 새 로그인을 만들지 못했을 때(예전 로그인은 모두 끊겼다).
    backup_login_saved_relogin: "내 계정 로그인 비밀번호를 바꿨습니다. 보안을 위해 이 기기의 로그인도 끝났어요. 새 비밀번호로 다시 로그인해 주세요.",
    confirmation_required: "처리 내용을 확인하는 항목에 동의해 주세요.",
    current_password_wrong: "현재 관리자 비밀번호가 맞지 않습니다.",
    delete_confirm_required: "삭제 전 확인 문구를 정확히 입력해 주세요.",
    display_name_required: "이 가계부에서 사용할 내 이름을 입력해 주세요.",
    household_deleted: "가계부와 연결된 기록을 안전하게 삭제했습니다.",
    household_role_check_failed: "권한을 확인하지 못해 아무것도 바꾸지 않았습니다. 잠시 후 다시 시도해 주세요.",
    // V22.9.80 T-34: 기록 입력·수정·삭제 거절의 이유(역할별)와 홈 구성·표시 설정의 가계부 범위 거절. 예전에는 자유 문장을 주소에 실어 보내
    // 이 표가 모르는 글이라 ‘입력값을 확인한 뒤 다시 시도해 주세요’로 닫혔다(조회 전용·이용 제한이 입력 오류처럼 보였다).
    // V22.9.119 O-1 후속(독립 검토 G): 웹 수정이 운영 유니크 인덱스(같은 날·같은 문장·같은 금액의 내 카카오 기록)에 걸렸을 때. 다시 해도 같다.
    record_same_kakao_text: "같은 날·같은 문장·같은 금액의 카카오 기록이 이미 있어 바꾸지 못했습니다. 기존 기록은 그대로입니다.",
    write_denied_viewer: "조회 전용 권한이라 기록을 추가·수정·삭제할 수 없습니다. 소유자 또는 관리자에게 권한을 요청해 주세요.",
    write_denied_pending: "참여 승인을 기다리는 중이라 기록을 바꿀 수 없습니다. 관리자가 승인하면 사용할 수 있어요.",
    write_denied_blocked: "이 가계부의 이용이 제한되어 기록을 바꿀 수 없습니다. 소유자에게 확인해 주세요.",
    write_denied_not_member: "이 가계부의 참여자가 아니어서 기록을 바꿀 수 없습니다. 가계부 전환에서 참여 중인 가계부를 골라 주세요.",
    household_scope: "이 가계부의 참여자가 아니거나 승인 대기·이용 제한 상태여서 설정을 저장하지 않았습니다. 가계부 전환에서 확인해 주세요.",
    household_left: "가계부에서 나왔습니다. 기존 기록의 지출자 이름은 유지됩니다.",
    household_required: "먼저 사용할 가계부를 선택해 주세요.",
    household_updated: "가계부 이름을 변경했습니다.",
    invalid_date: "날짜를 확인해 주세요. 기록은 변경되지 않았습니다.",
    invalid_mode: "지원하지 않는 정산 방식입니다. 방식을 다시 선택해 주세요.",
    login_required: "이 기능을 사용하려면 먼저 로그인해 주세요.",
    manage_required: "가계부 소유자 또는 관리자만 변경할 수 있습니다.",
    member_missing: "변경할 참여자를 찾지 못했습니다. 목록을 새로 열어 다시 선택해 주세요.",
    // V22.9.152: 참여자 이름을 저장하지 않은 이유(saveMemberAlias 의 err.code). 기존 이름은 그대로다.
    member_alias_taken: "같은 가계부의 다른 참여자가 이미 쓰는 이름이라 저장하지 않았습니다. 다른 이름으로 다시 저장해 주세요.",
    member_alias_default_name: "‘카카오사용자 2’·‘구성원’ 같은 기본 이름이나 ‘(나간 구성원)’ 이 붙은 이름은 다른 참여자와 헷갈려 저장하지 않았습니다. 다른 이름으로 다시 저장해 주세요.",
    member_alias_roster_unavailable: "참여자가 1,000명 이상인 가계부라 같은 이름이 있는지 다 확인하지 못해 저장하지 않았습니다.",
    member_alias_invite_code: "이 가계부의 초대코드와 같은 이름이라 저장하지 않았습니다. 다른 이름으로 다시 저장해 주세요.",
    nickname_missing: "표시 이름을 입력해 주세요.",
    password_mismatch: "새 비밀번호 확인이 일치하지 않습니다.",
    password_too_short: "관리자 비밀번호는 10자리 이상으로 설정해 주세요.",
    personal_password_invalid: "내 계정 로그인 비밀번호가 맞지 않습니다.",
    personal_password_mismatch: "내 계정 로그인 비밀번호 확인이 일치하지 않습니다.",
    personal_password_short: "내 계정 로그인 비밀번호는 8자리 이상으로 입력해 주세요.",
    preference_saved: "설정을 저장했습니다.",
    recurring_exists: "같은 반복 항목이 이미 등록되어 있어 중복 저장하지 않았습니다.",
    // V22.9.102: 다른 참여자 이름의 같은 기록은 ‘이미 반영됨’이 아니다(규칙 지출자의 기록만 센다). 중복이면 사용자가 고른다.
    // V22.9.169 R-1(12-13 Codex 정밀 검토 R01): 예전 안내의 ‘그 기록(의 지출자)을 맞추는’ 길은 이번 달 반영 표식을 바꾸지 않아 다음 자동 반영이 같은 달을 또 넣었다.
    // 이 항목의 지출자를 고치는 길(고치기 저장이 고친 뒤의 지출자로 이번 달 확인을 다시 한다 — settings-page.js markRecurringAppliedOnEditV229169) 하나만 권한다.
    // V22.9.169 R-1(Codex 재검토 P3): 수입 항목에도 맞게 ‘같은 거래이면’·‘지출자·수입자’ 로 쓴다(화면의 사람 칸은 수입 항목에서 ‘수입자’ 다).
    recurring_saved_other_recorded: "정기 항목을 저장했어요. 이번 달 같은 금액·내용의 기록이 다른 참여자 이름으로 있어 이번 달 자동 반영은 그대로 진행돼요. 같은 거래이면 이 항목의 지출자·수입자를 그 기록과 같게 고쳐 주세요.",
    // V22.9.169 R-1(Codex 처음 검토 P2): 그 기록을 남긴 분을 지금 이 항목의 지출자로 고를 수 없을 때(조회 전용·나간 분) — 지출자를 고치라고 하지 않는다.
    // V22.9.169 R-1(Codex 재검토 P2): 그 분을 고를 수 있는지 확인하지 못한 때(참여자 읽기 실패)도 이 안내다 — 까닭은 적지 않는다.
    recurring_saved_other_recorded_keep: "정기 항목을 저장했어요. 이번 달 같은 금액·내용의 기록이 다른 참여자 이름으로 있어요. 이 항목의 이번 달 자동 반영은 그대로 진행되니, 같은 거래이면 자동 반영된 뒤 두 기록 가운데 하나를 지워 주세요.",
    // V22.9.169 R-1(Codex 재검토 P2): 말일에 저장 직후 이번 달 몫이 이미 들어간 때 — 지출자를 고쳐도 두 기록이 남는다.
    recurring_saved_other_recorded_applied: "정기 항목을 저장했어요. 이번 달 몫은 바로 반영됐는데, 같은 금액·내용의 기록이 다른 참여자 이름으로도 있어요. 같은 거래이면 두 기록 가운데 하나를 지워 주세요.",
    // V22.9.185: 이름·금액이 같은 이번 달 기록이 있어 새 항목의 이번 달 몫을 넣지 않을 때.
    recurring_saved_month_recorded: "정기 항목을 저장했어요. 이번 달에는 이름과 금액이 같은 기록이 이미 있어 이번 달 몫은 넣지 않아요. 다른 거래이면 이번 달 것만 직접 기록해 주세요.",
    account_reauth_verified: "본인 확인이 끝났어요. 5분 안에 카카오 로그인 연결을 진행해 주세요.",
    // V22.9.152: 카카오 계정으로 본인 확인(로그인 이름·비밀번호를 정하는 길)을 마친 뒤. 예전에는 위 문장(비밀번호로 확인한 뒤 카카오를 잇는 길)을 같이 써
    // 1번 칸의 ‘2번에서 정하세요’ 와 어긋났다.
    kakao_reauth_credential_verified: "카카오 계정으로 본인 확인을 마쳤어요. 5분 안에 아래 2번에서 로그인 이름과 비밀번호를 정해 저장하세요.",
    recurring_registered: "반복 항목을 등록했습니다.",
    recurring_save_failed: "반복 항목을 저장하지 못했습니다. 기존 데이터는 유지됩니다.",
    recurring_not_found: "삭제할 반복 항목을 찾지 못했습니다. 이미 지워졌거나 이 가계부의 항목이 아닙니다.",
    regenerated: "초대코드를 새로 만들었습니다. 이전 코드는 더 이상 사용할 수 없습니다.",
    save_failed: "저장하지 못했습니다. 기존 데이터는 유지되므로 잠시 후 다시 시도해 주세요.",
    already_saved: "이미 저장된 기록이에요. 같은 기록을 한 번 더 만들지 않았어요.",
    request_conflict: "같은 요청으로 저장된 기록이 이미 있어요. 내용을 바꾸려면 그 기록을 수정해 주세요.",
    edit_busy: "이 기록을 다른 곳에서 저장하는 중이에요. 잠시 후 다시 저장해 주세요.",
    edit_unknown: "수정 결과를 확인하지 못했어요. 기록을 다시 열어 바뀌었는지 먼저 확인해 주세요.",
    "거래내역을 저장하지 못했습니다. 기존 데이터는 변경되지 않았습니다.": "거래내역을 저장하지 못했습니다. 기존 데이터는 변경되지 않았습니다.",
    settings_table_required: "보안 설정 저장 공간을 확인해야 합니다. 관리자에게 배포 상태 확인을 요청해 주세요.",
    settlement_already_completed: "같은 조건의 정산 완료 이력이 이미 있습니다.",
    settlement_busy: "다른 정산 저장이 진행 중입니다. 잠시 후 한 번만 다시 시도해 주세요.",
    settlement_completed: "정산 완료 이력을 저장했습니다.",
    budget_read_failed: "지금 예산을 불러오지 못해 저장하지 않았습니다. 저장된 예산은 그대로입니다. 잠시 뒤 새로고침한 다음 다시 저장해 주세요.",
    budget_changed: "이 화면을 연 뒤 다른 곳에서 이번 달 예산이 바뀌어 덮어쓰지 않았습니다. 새로고침해 최신 예산을 확인한 뒤 다시 저장해 주세요.",
    budget_form_stale: "예전에 열어 둔 예산 화면이라 저장하지 않았습니다. 새로고침한 뒤 다시 저장해 주세요.",
    budget_busy: "다른 예산 저장이 진행 중입니다. 잠시 뒤 다시 저장해 주세요.",
    keyword_form_stale: "예전에 열어 둔 키워드 화면이라 저장하지 않았습니다. 새로고침한 뒤 다시 저장해 주세요.",
    category_keywords_conflict: "이 화면을 연 뒤 다른 곳에서 같은 분류의 키워드가 바뀌어 저장하지 않았습니다. 새로고침해 최신 키워드를 확인한 뒤 다시 저장해 주세요.",
    category_keywords_partly_conflict: "바꾼 키워드 중 일부만 저장했습니다. 화면을 연 뒤 다른 곳에서 먼저 바뀐 분류는 덮어쓰지 않았으니 새로고침해 확인해 주세요.",
    category_keywords_unchanged: "바뀐 키워드가 없어 저장하지 않았습니다.",
    ambiguous_field: "같은 항목에 서로 다른 값이 함께 와서 저장하지 않았습니다. 화면을 새로고침한 뒤 다시 저장해 주세요.",
    edit_conflict: "다른 곳에서 이 기록이 먼저 바뀌어 저장하지 않았습니다. 지금 값을 확인하고 다시 저장해 주세요.",
    // V22.9.104 J-9: 구성원이 고치거나 지우는 사이 다른 사람이 그 기록을 먼저 바꿈(지출자 바뀜 포함) — 저장·삭제하지 않았다.
    record_edit_conflict: RECORD_EDIT_CONFLICT_MESSAGE_V229104,
    record_not_found: "기록을 찾지 못했습니다. 이미 삭제됐을 수 있으니 목록을 새로고침해 주세요.",
    amount_unit_required: "금액이 단위 없는 한 자리 숫자로만 읽혀 저장하지 않았습니다. 정말 그 금액이면 \"7원\"처럼 원을 붙이거나 금액 칸을 직접 고쳐 주세요.",
    // V22.9.165 W5(F-27): 웹 거래 추가 서버가 화면 빠른 입력과 같은 판정으로 막은 외화 금액·수입으로 고른 대출 꼴 이자(admin/transactions-households.js).
    foreign_amount_required: "외화 금액은 원화로 바꿔 적어 주세요(예: 커피 130000원). 금액 칸에 원화 금액을 직접 넣어도 돼요. 입력 내용은 저장되지 않았습니다.",
    loan_interest_type_required: "대출 이자는 수입인지 지출인지 헷갈려 저장하지 않았습니다. 수입 또는 지출을 직접 선택한 뒤 저장해 주세요.",
    // V22.9.167 W2: 웹 거래 추가 서버가 화면 빠른 입력과 같은 판정으로 막은 ‘환불’ 의 부정·대기 꼴(‘환불 불가 15000’·‘환불 신청 15000’ — admin/transactions-households.js).
    refund_type_required: "돌려받은 돈인지, 내가 돌려준 돈인지, 아직 진행 중인지 몰라 저장하지 않았습니다. 수입 또는 지출을 직접 선택한 뒤 저장해 주세요.",
    mixed_type_required: "수입인지 지출인지 헷갈려 저장하지 않았습니다. 수입 또는 지출을 직접 선택한 뒤 저장해 주세요.", // V22.9.185: ‘수입 과일 9000’·‘월급 받고 치킨 20000’
    // V22.9.167 검토 R1-32: 웹 거래 추가 서버의 취소 막음(결제·승인 취소·‘취소’ 로 끝나는 지출 글 — admin/transactions-households.js). 예전에는 자유 문장이라 일반 안내가 보였다.
    cancel_type_required: "취소 내역은 수입인지 지출인지 헷갈려 저장하지 않았습니다. 수입 또는 지출을 직접 선택한 뒤 저장해 주세요.",
    backup_too_large: "기록이 많아 이 범위를 한 파일로 내려받을 수 없습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 월별 CSV로 나눠 내려받아 주세요.",
    // V22.9.153 (Codex 재검토 P2): 고른 범위와 넘은 한도를 알린다 — 한 달 CSV 에 ‘월별 CSV로 나눠’ 라고 하지 않는다(이 화면은 한 달보다 작게 나눌 수 없다).
    backup_too_large_month: "선택한 달의 기록이 많아 한 번에 읽을 수 있는 양을 넘어 CSV 파일을 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 이 화면에서는 한 달보다 작게 나눠 내려받을 수 없습니다.",
    backup_too_large_all: "전체 기간 기록이 4만 건을 넘어 한 CSV 파일로 내려받을 수 없습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 월별 CSV로 나눠 내려받아 주세요.",
    // V22.9.131: 내보내는 동안 기록이 더해지거나 지워져 겹치거나 빠진 파일이 될 뻔했다(다시 읽어도 맞지 않음). 파일을 만들지 않았다.
    backup_rows_changed: "내려받는 동안 기록이 바뀌어 백업 파일을 만들지 않았습니다. 겹치거나 빠진 파일을 내려보내지 않았습니다. 잠시 후 다시 내려받아 주세요.",
    spender_not_member: "지출자는 현재 가계부 참여자 중에서 선택해 주세요.",
    // V22.9.79 D-5: 환불 연결 트리거가 막은 수정(연결된 기록의 종류·금액·환급 분류·날짜 변경).
    refund_link_locked: "환불과 연결된 기록이라 이 변경은 저장하지 않았습니다. 정산 화면의 ‘환불·환급’에서 연결을 먼저 풀어 주세요.",
    // V22.9.80 T-12: 트리거가 알려 준 이유별 문구(refund_link_locked_<이유>). 웹 수정·관리자 수정이 이 코드로 돌아온다.
    refund_link_locked_kind: "환불과 연결된 기록이라 수입·지출 구분이나 가계부를 바꾸지 않았습니다. 정산 화면의 ‘환불·환급’에서 연결을 먼저 풀어 주세요.",
    refund_link_locked_amount: "환불과 연결된 기록이라 금액을 연결한 금액보다 작게 바꾸지 않았습니다. 정산 화면의 ‘환불·환급’에서 연결을 먼저 풀어 주세요.",
    refund_link_locked_category: "환불과 연결된 환급 기록이라 분류를 바꾸지 않았습니다. 정산 화면의 ‘환불·환급’에서 연결을 먼저 풀어 주세요.",
    refund_link_locked_date: "환불과 연결된 기록이라 날짜를 바꾸지 않았습니다. 원래 지출은 환급보다 늦을 수 없고 둘 사이는 365일 안이어야 합니다. 정산 화면의 ‘환불·환급’에서 연결을 먼저 풀어 주세요.",
    payment_asset_saved_snapshot_deferred: "자산·결제수단은 저장했습니다. 이번 달 순자산 기록 갱신은 잠시 후 다시 시도해 주세요.",
    payment_asset_updated_snapshot_deferred: "자산 정보는 수정했습니다. 이번 달 순자산 기록 갱신은 잠시 후 다시 시도해 주세요.",
    payment_asset_balance_updated_snapshot_deferred: "현재 잔액은 저장했습니다. 이번 달 순자산 기록 갱신은 잠시 후 다시 시도해 주세요.",
    payment_asset_deleted_snapshot_deferred: "자산·결제수단은 삭제했습니다. 이번 달 순자산 기록 갱신은 잠시 후 다시 시도해 주세요.",
    // V22.9.81 U-2: 자산·결제수단 화면(/payment-methods)의 오류 코드. 예전에 err 에 그대로 싣던 문장이다.
    payment_asset_manage_required: "자산·결제수단 관리는 가계부 소유자와 관리자만 할 수 있습니다.",
    payment_asset_balance_invalid: "잔액을 숫자로 입력해 주세요(예: 500000, 1,500,000, 150만원). 입력 내용은 저장되지 않았습니다.",
    payment_asset_balance_required: "잔액을 입력해 주세요. 입력 내용은 저장되지 않았습니다.",
    payment_asset_negative_balance: "음수 잔액은 대출·부채와 신용카드에서만 입력할 수 있습니다. 자산 잔액은 0 이상으로 입력해 주세요. 입력 내용은 저장되지 않았습니다.",
    payment_asset_name_required: "이름을 입력해 주세요. 입력 내용은 저장되지 않았습니다.",
    payment_asset_sensitive_number: "계좌번호·카드번호 전체는 저장할 수 없습니다. 알아볼 수 있는 별칭만 입력해 주세요.",
    payment_asset_name_invalid: "이름이 비어 있거나 계좌번호·카드번호 전체가 들어 있어 저장하지 않았습니다. 알아볼 수 있는 별칭을 입력해 주세요.",
    payment_asset_name_duplicate: "같은 이름의 자산·결제수단이 이미 있습니다. 다른 이름을 쓰거나 기존 항목을 수정해 주세요.",
    payment_asset_not_found: "자산·결제수단 항목을 찾지 못했습니다. 이미 지워졌을 수 있으니 화면을 새로고침해 주세요.",
    payment_asset_busy: "다른 자산 변경을 처리 중입니다. 잠시 후 다시 시도해 주세요.",
    payment_asset_save_failed: "자산 저장을 완료하지 못했습니다. 기존 자산은 변경되지 않았습니다.",
    payment_asset_update_failed: "자산 수정을 완료하지 못했습니다. 기존 값은 유지됩니다.",
    payment_asset_delete_failed: "자산 삭제를 완료하지 못했습니다. 기존 항목은 유지됩니다.",
    // V22.9.81 U-3: 정기 수입·지출 화면의 고정항목 반영 실패 코드(예전에는 err 에 문장으로 실어 일반 안내로 보였다).
    recurring_spender_required: "지출자가 정해지지 않은 고정항목이 있어 반영하지 않았습니다. 고정항목의 지출자를 먼저 지정해 주세요.",
    recurring_apply_failed: "고정항목 반영을 완료하지 못했습니다. 기존 기록은 변경하지 않았습니다.",
    // V22.9.171 C-2: 분류·키워드 화면 ‘내 분류’ 더하기·지우기 결과.
    category_added: "분류를 더했습니다. 기록에 분류 이름을 그대로 적거나, 아래 키워드 카드에 넣은 낱말을 적으면 그 기록이 이 분류로 들어가요.",
    category_added_moved: "분류를 더했습니다. 다른 분류에 있던 같은 키워드는 이 분류로 옮겼습니다.",
    category_added_keywords_failed: "분류는 더했지만 키워드를 저장하지 못했습니다. 아래 키워드 카드에서 다시 더해 주세요.",
    category_deleted: "분류를 지웠습니다. 지난 기록의 분류 이름은 그대로 남아 있습니다.",
    // V22.9.183: 매달 같은 예산에도 그 이름의 줄이 있어 함께 뺀 때(다음 달에 넣는 값 — 이미 들어 있는 예산은 아니다).
    category_deleted_monthly: "분류를 지웠습니다. ‘매달 같은 예산’에서도 이 분류의 줄을 뺐습니다. 지난 기록의 분류 이름은 그대로 남아 있습니다.",
    category_deleted_monthly_off: "분류를 지웠습니다. ‘매달 같은 예산’에 남는 줄이 없어 그것도 꺼졌습니다. 지난 기록의 분류 이름은 그대로 남아 있습니다.",
    category_delete_partial: "분류의 키워드는 비웠지만 분류는 지우지 못했습니다. 잠시 뒤 다시 지워 주세요.",
    category_delete_partial_monthly: "분류의 키워드와 ‘매달 같은 예산’의 이 분류 줄은 비웠지만 분류는 지우지 못했습니다. 잠시 뒤 다시 지워 주세요.",
    category_name_missing: "분류 이름을 적어 주세요. 아무것도 저장하지 않았습니다.",
    category_name_too_long: "분류 이름은 80자까지 쓸 수 있어요. 저장하지 않았습니다.",
    category_name_invalid: "분류 이름에는 글자가 하나 이상 있어야 하고, __ 로 시작하는 이름과 constructor·prototype 은 쓸 수 없어요. 저장하지 않았습니다.",
    category_name_amount: "기록에서 금액으로 읽히는 이름(예: ‘출장비 2026’)은 분류 이름으로 쓸 수 없어요. 숫자를 빼고 다시 적어 주세요. 저장하지 않았습니다.",
    category_name_payment: "결제수단 이름(카드·현금·○○페이 등)만으로 된 이름은 분류로 쓸 수 없어요. 그 낱말은 결제수단으로 읽혀요. 저장하지 않았습니다.",
    category_keywords_limit: "키워드는 30개까지, 낱말 하나는 40자까지 넣을 수 있어요(같은 이름의 키워드 카드에 이미 있던 키워드도 함께 셉니다). 저장하지 않았습니다.",
    category_keyword_is_category: "적은 키워드 가운데 같은 구분의 다른 분류 이름과 같은 낱말이 있어 더하지 않았습니다. 그 낱말을 적은 기록은 그 이름의 분류로 들어가요. 그 낱말을 빼고 다시 더해 주세요.",
    category_exists_default: "기본 분류(또는 카톡이 아는 분류 이름)와 같은 이름이라 더하지 않았습니다. 빈칸·대소문자만 다른 이름도 같은 이름으로 봅니다. 기본 분류는 그대로 고를 수 있어요.",
    category_exists: "같은 이름의 분류가 이미 있어 더하지 않았습니다. 빈칸·대소문자만 다른 이름도 같은 이름으로 봅니다.",
    category_limit: "분류는 30개까지 더할 수 있어요. 쓰지 않는 분류를 지운 뒤 더해 주세요.",
    category_gone: "지우려던 분류가 이미 없습니다. 지금 목록을 확인해 주세요.",
    category_in_budget: "이번 달 이후 예산에 같은 이름의 줄이 있어 지우지 않았습니다. 예산 화면에서 그 줄을 먼저 지운 뒤 다시 지워 주세요. 빈칸·대소문자만 다른 줄도 같은 이름으로 봅니다.",
    category_budget_unchecked: "이번 달 이후 예산 줄이 많아 이 분류를 쓰는 줄이 있는지 다 확인하지 못해 지우지 않았습니다. 쓰지 않는 달의 예산을 정리한 뒤 다시 지워 주세요.",
    category_manage_only: "분류 더하기·지우기는 가계부 소유자·관리자만 할 수 있습니다. 지금 분류는 그대로 볼 수 있습니다.",
    category_busy: "다른 저장이 끝나는 중이라 바꾸지 않았습니다. 잠시 뒤 다시 시도해 주세요.",
    category_save_failed: "분류를 저장하지 못했습니다. 저장된 분류는 그대로입니다. 잠시 뒤 다시 시도해 주세요.",
    category_change_unknown: "분류가 바뀌었는지 확인하지 못했습니다. 같은 요청을 다시 보내기 전에 이 화면을 새로고침해 ‘내 분류’ 목록을 먼저 확인해 주세요.",
  };
  // V22.9.76 감사 C-3: 표에 직접 적은 코드만 찾는다(?msg=constructor 가 Object 의 함수 본문을 보였다).
  if (Object.hasOwn(friendly, String(msg)) && friendly[msg]) return friendly[msg];
  const map = { member_record_only: "소유자가 구성원 권한을 ‘기록만’으로 정해 기록을 수정·삭제할 수 없습니다. 소유자나 관리자에게 요청하세요.", member_policy_unavailable: "구성원 권한을 확인하지 못해 기록을 바꾸지 않았습니다. 잠시 후 다시 시도하세요.",
    no_household: "현재 열 수 있는 가계부가 없습니다. 새 가계부를 만들거나 받은 초대코드로 참여해 주세요.", joined: "가계부 참여가 완료되었습니다. 가계부 목록에서 선택해 기록을 확인하세요.",
    joined_viewer: "조회 전용으로 참여 중인 가계부입니다. 기록은 볼 수 있지만 저장·수정·삭제할 수 없습니다.",
    join_blocked: "이 가계부에서는 참여가 차단되어 있습니다. 초대코드를 다시 입력해도 권한은 바뀌지 않습니다. 소유자에게 확인해 주세요.",
    db_write_unknown: "처리 결과를 아직 확인하지 못했습니다. 기록·목표·참여 목록을 새로고침해 결과를 먼저 확인하고 같은 요청을 반복하지 마세요.", amount_required: "0원보다 큰 금액을 입력해 주세요. 입력 내용은 저장되지 않았습니다.", amount_too_large: "금액이 너무 큽니다. 20억 원 이하로 입력해 주세요. 입력 내용은 저장되지 않았습니다.", record_not_found: "수정할 기록을 찾지 못했습니다. 기록 목록을 새로 열어 다시 선택해 주세요.", not_my_record: "이 기록을 바꿀 권한이 없습니다. 지금 가계부의 기록인지 확인하거나 소유자·관리자에게 요청해 주세요.", budget_save_failed: "예산을 저장하지 못했습니다. 기존 값은 유지되므로 잠시 후 한 번만 다시 시도해 주세요.", budget_amount_invalid: "예산 금액을 숫자로 입력해 주세요. 기존 예산은 그대로 유지됩니다.", budget_plan_too_many: "예산 항목은 한 번에 100개까지 저장할 수 있습니다. 101번째 이후 항목을 줄인 뒤 다시 저장해 주세요. 기존 예산은 유지됩니다.", category_missing: "분류 이름을 입력해 주세요. 다른 입력값은 저장되지 않았습니다.", category_keywords_save_failed: "분류 키워드를 저장하지 못했습니다. 기존 설정은 유지되므로 잠시 후 다시 시도해 주세요.", category_created_keywords_pending: "분류는 추가했지만 키워드는 저장하지 못했습니다. 분류 목록에서 키워드만 다시 저장해 주세요.", keyword_manage_only: "분류 키워드 저장은 가계부 소유자·관리자만 할 수 있습니다. 현재 설정은 그대로 확인할 수 있습니다.", recurring_missing: "정기항목의 내용과 0원보다 큰 금액을 입력해 주세요.", recurring_table_required: "정기항목 저장 공간을 사용할 수 없습니다. 입력값은 저장되지 않았으니 관리자에게 운영 상태 확인을 요청해 주세요.", recurring_delete_failed: "정기항목을 삭제하지 못했습니다. 기존 항목은 유지되므로 새로고침 후 다시 시도해 주세요.", recurring_manual_month_end_blocked: "29~31일 고정항목은 현재 수동 반영에서 안전하게 처리할 수 없어 저장하지 않았습니다. 예약 실행은 실제 말일에 맞춰 처리하며, 수동 반영 RPC 확인과 별도 SQL 보완 승인이 필요합니다.", record_update_failed: "기록을 수정하지 못했습니다. 기존 기록은 유지되므로 새로고침 후 다시 시도해 주세요.", record_delete_failed: "기록을 삭제하지 못했습니다. 기존 기록은 유지되므로 새로고침 후 다시 시도해 주세요.", empty_import: "가져올 내용이 비어 있습니다. 파일을 다시 선택하거나 표·자연어 기록을 붙여넣어 주세요.", write_not_allowed: "현재 권한은 조회 전용이라 기록을 변경하거나 가져올 수 없습니다. 소유자 또는 관리자에게 권한을 요청해 주세요.", excel_conversion_required: "엑셀 파일을 텍스트 표로 변환하지 못했습니다. 이 화면에서 다시 선택해 변환을 기다리거나 CSV로 저장해 올려 주세요.", import_file_too_large: "한 번에 분석할 수 있는 파일 크기를 넘었습니다. 원본은 바뀌지 않았으니 월별 또는 시트별로 나눠 다시 가져와 주세요.", import_file_read_failed: "파일을 읽지 못했습니다. 파일이 열리는지 확인한 뒤 CSV·TSV·TXT로 저장하거나 내용을 붙여넣어 주세요.", added: "거래내역을 추가했습니다.", deleted: "거래내역을 삭제했습니다.", undone: "방금 기록을 지우고 예산을 되돌렸어요.", undo_expired: "실행 취소할 수 있는 시간이 지나 기록을 그대로 두었습니다. 지우려면 기록을 눌러 수정·삭제 화면에서 지워 주세요.", undo_changed: "저장한 뒤 바뀐 기록이라 실행 취소하지 않았습니다. 기록을 눌러 수정·삭제 화면에서 확인해 주세요.", restored: "지운 기록을 되살렸어요.", restore_expired: "되돌릴 수 있는 시간이 지나 기록을 되살리지 않았습니다. 필요하면 새로 기록해 주세요.", restore_failed: "지운 기록을 되살리지 못했습니다. 목록을 새로고침해 기록이 있는지 확인해 주세요.", restore_changed: "그 뒤에 다시 지운 기록이라 이 되돌리기로는 되살리지 않았습니다. 목록을 새로고침해 확인해 주세요.",updated: "거래내역을 수정했습니다.", bulk_updated: "선택 항목을 일괄 수정했습니다.", bulk_deleted: "선택 항목을 삭제했습니다.", created: "새 가계부를 만들었습니다. 이제 초대·단톡방 연결 → 기록 방법 → 첫 기록 순서로 진행해 보세요.", household_duplicate_selected: "같은 이름의 가계부가 이미 있어 중복 생성하지 않고 기존 가계부를 선택했습니다.", household_name_invalid: "가계부 이름은 2~40자의 일반 이름으로 입력해 주세요. 명령어·전화번호·초대코드·금액만 있는 이름은 사용할 수 없습니다.", household_create_failed: "가계부 생성을 완료하지 못했습니다. 중간 생성 데이터는 정리했으니 잠시 후 한 번만 다시 시도해 주세요.", household_create_busy: "같은 이름의 가계부를 다른 곳에서 만드는 중입니다. 잠시 후 다시 시도하면 기존 가계부가 선택됩니다.", duplicate_skipped: "방금 같은 내용의 기록이 있어 중복 저장을 막았습니다.", db_delay: "저장소 응답이 잠시 지연되고 있습니다. 잠시 후 다시 시도해주세요.", invite_code_not_found: "초대코드를 찾지 못했습니다. 영문·숫자를 다시 확인하고, 계속 안 되면 초대한 사람에게 최신 코드를 요청해 주세요.", invite_code_missing: "초대코드를 입력해주세요.", approval_pending: "참여 요청이 접수되었습니다. 같은 코드를 반복 입력하지 말고 관리자 승인 후 다시 열어 주세요.", join_failed: "참여 요청을 안전하게 저장하지 못했습니다. 권한은 자동으로 열리지 않았습니다. 잠시 후 한 번만 다시 시도해 주세요.", member_updated: "참여자 권한을 수정했습니다.", member_removed: "참여자를 방출했습니다.", nickname_updated: "닉네임을 수정했습니다.", category_created: "분류를 추가했습니다.", category_created_fallback: "분류를 저장했습니다.", category_deleted: "분류를 삭제했습니다.", category_deleted_fallback: "분류를 삭제했습니다.", category_keywords_saved: "분류 키워드를 저장했습니다.", payment_asset_saved: "자산·결제수단을 저장했습니다.", payment_asset_updated: "자산·결제수단 정보를 수정했습니다.", payment_asset_balance_updated: "현재 잔액을 저장하고 이번 달 순자산 기록을 갱신했습니다.", payment_asset_deleted: "자산·결제수단을 삭제하고 순자산 기록을 갱신했습니다.", reserve_saved: "정기 수입·지출 항목을 저장했습니다.",
  reserve_updated: "정기 수입·지출 항목을 수정했습니다.", reserve_deleted: "정기 수입·지출 항목을 삭제했습니다.", budget_saved: "예산을 저장했습니다.", budget_month_invalid: "월 형식이 올바르지 않아 저장하지 않았습니다(예: 2026-07). 다른 달의 예산도 바꾸지 않았습니다.", budget_duplicate_category: "같은 분류가 두 줄 이상 서로 다른 금액으로 들어 있어 저장하지 않았습니다. 한 줄만 남기고 다시 저장해 주세요. 기존 예산은 그대로입니다.", reserve_name_duplicate: "같은 이름의 정기 항목이 이미 있어 저장하지 않았습니다. 기존 항목을 수정하거나 다른 이름을 써 주세요. 두 항목 모두 그대로 있습니다.", reserve_due_day_invalid: "납부·입금일은 1~28 사이 숫자로 입력해 주세요. 저장하지 않았습니다.", reserve_due_month_invalid: "납부·입금월은 1~12월 중에서 골라 주세요. 저장하지 않았습니다.", reserve_recurrence_invalid: "반복주기는 매월·연 1회·반기·분기 중 하나여야 합니다. 저장하지 않았습니다.", recurring_spender_ineligible: "고정항목의 지출자는 이 가계부의 소유자·관리자·구성원 중에서 골라야 합니다. 조회 전용·승인 대기·차단·나간 참여자의 규칙은 반영되지 않아 저장하지 않았습니다.", budget_deleted: "예산을 삭제했습니다.", budget_over: "저장했습니다. 예산을 초과했습니다.", recurring_saved: "고정항목을 저장했습니다.", recurring_deleted: "고정항목을 삭제했습니다.", password_updated: "비밀번호를 변경했습니다.", meme_saved: "밈카드를 도감에 저장했습니다.", meme_deleted: "밈카드를 삭제했습니다.", meme_liked: "좋아요를 반영했습니다.", meme_shared: "공유 횟수를 반영했습니다.", kakao_linked: "카카오 계정 연동이 완료되었습니다.", account_linked: "카카오톡 방 가계부와 웹 계정을 하나로 이었습니다. 이제 카카오톡과 웹에서 같은 가계부를 봅니다.",
};
  const generic = "요청을 처리하지 못했습니다. 입력값을 확인한 뒤 다시 시도해 주세요.";
  // 쿼리 문자열은 사용자가 직접 만들 수 있다. 정확히 열거한 코드만 사용자 안내로 바꾸고,
  // 코드가 아닌 자유 문장(짧은 한국어 포함)은 출처를 증명할 수 없으므로 일반 안내로 닫는다.
  return (Object.hasOwn(map, String(msg)) && map[msg]) || generic;
}

function formatMessage(msg) {
  return escapeHtml(formatMessageText(msg));
}

function isMissingCategory(value) {
  const v = String(value || "").trim();
  return !v || ["기타", "기타지출", "기타수입", "미분류", "분류없음", "없음", "-"].includes(v);
}

function isMissingPayment(value) {
  const v = String(value || "").trim();
  return !v || ["미입력", "없음", "-", "결제수단없음"].includes(v);
}

function renderQualityOptions(selected) {
  const opts = [["all","정리상태 전체"],["missing_any","정리 필요"],["missing_category","카테고리 미분류"],["missing_payment","결제수단 미입력"],["kakao_only","카카오 입력"],["web_only","웹 직접 입력"]];
  return opts.map(([v,l]) => `<option value="${v}"${selected === v ? " selected" : ""}>${l}</option>`).join("");
}

function renderGroupOptions(selected) {
  const opts = [["category","분류별"],["payment_method","결제수단별"],["transaction_date","날짜별"],["weekday","요일별"],["type","기록 유형별"],["source","입력경로별"]];
  return opts.map(([v,l]) => `<option value="${v}"${selected === v ? " selected" : ""}>통계: ${l}</option>`).join("");
}

function groupLabel(groupBy) {
  return { category: "분류별", payment_method: "결제수단별", transaction_date: "날짜별", weekday: "요일별", type: "기록 유형별", source: "입력경로별" }[groupBy] || "분류별";
}

function kakaoSkillSafeFallbackText(origin = "") {
  return [
    "잠시 처리 흐름을 정리하고 있어요 😊",
    "",
    "아래처럼 다시 보내주세요.",
    "• 점심 12000원 국민카드",
    "• 월급 250만원",
    "• 이번 달 요약",
    "• 도움말",
  ].join("\n");
}

// V22.9.167 K8 M(12-09 후보 재현 — 사용자 결정 6, 2026-12-11): 안내가 없던 말(백업·엑셀·탈퇴·초기화·분류 바꾸기·문의·로그인)의 안내 글. 사용자 확인 전 초안이라 글만
// 바꿀 수 있게 이 한곳에 모은다(판 폴더 M-TEXTS.txt). 안내만 한다 — 어떤 말도 지우거나 바꾸는 일로 잇지 않는다(‘전체 삭제’·‘데이터 삭제’·‘초기화’ 포함, 단추도 없음).
// 화면 이름·주소는 지금 코드에 있는 그대로다:
//   백업 = /my/backup(제목 ‘백업/가져오기’, ‘백업 다운로드’ 절의 ‘CSV 다운로드’ — my/backup-import.js)
//   계정 탈퇴 = 화면 기능 없음(개인정보처리방침에 적힌 문의 경로 — kakaoDataPolicyText·/contact 와 같은 사실, 웹 계정 화면에는 탈퇴 칸이 없다)
//   기록 지우기 = ‘삭제 NN번’(번호는 ‘오늘기록’), 가계부 전체 삭제 = 가계부 소유자만 ‘가계부 전환·관리’(/my/households — my/households-lifecycle.js ‘가계부 영구 삭제’)
//   분류 = ‘수정 NN번 분류 …’ 와 키워드 화면(/my/settings?view=keywords → /keyword-guide ‘키워드 안내·설정’ — kakaoKeywordGuideText 와 같은 주소·단추 이름)
//   V22.9.171 C-5: 그 화면에 ‘내 분류’(사용자 분류 더하기·지우기 — 소유자·관리자)가 생겨, 분류 글의 셋째 줄이 더하고 지우는 곳도 말한다(단추 이름·주소는 그대로).
//   문의 = /contact(‘문의 안내’ — public/guide-content.js), 로그인 이름·비밀번호 = /my/backup-login(‘내 계정·보안’)
// 주소 줄 바로 앞 줄이 링크 단추 이름이다(response-builders.js kakaoTextLinks — 14자 이하·문장부호 없음). 주소를 모르면(origin 없음) 그 두 줄을 뺀다. 예문은 ‘예) ’ 로
// 시작하는 줄에 따로 둔다 — 단톡방 답은 그 줄에 봇 부르기를 넣는다(response-builders.js KAKAO_GROUP_HINT_LEAD_LINE_V229134).
const KAKAO_HELP_TOPIC_TEXTS_V229167 = Object.freeze({
  backup: Object.freeze({ lines: ["기록 백업은 웹 가계부의 ‘백업/가져오기’ 화면에서 CSV 파일로 받을 수 있어요."], link: ["백업 화면 열기", "/my/backup"] }),
  account: Object.freeze({ lines: ["화면에서 바로 하는 계정 탈퇴 기능은 없어요.", "개인정보 삭제는 개인정보처리방침에 적힌 문의 경로로 요청해 주세요."], link: ["개인정보처리방침", "/privacy"] }),
  reset: Object.freeze({ lines: ["카카오톡에서는 기록을 번호로 한 건씩 지워요. 번호는 ‘오늘기록’ 으로 확인해 주세요.", "예) 삭제 01번", "가계부 전체 삭제는 가계부 소유자만 웹의 ‘가계부 전환·관리’ 화면에서 할 수 있어요."], link: null }),
  category: Object.freeze({ lines: ["저장한 기록의 분류는 번호로 바꿀 수 있어요.", "예) 수정 01번 분류 외식", "분류를 더하거나 지우는 일과 낱말마다 들어갈 분류는 웹 가계부 ‘분류·키워드’ 화면에서 할 수 있어요."], link: ["키워드 화면 열기", "/my/settings?view=keywords"] }),
  contact: Object.freeze({ lines: ["문의는 웹의 ‘문의 안내’ 화면에 적힌 경로로 보내 주세요."], link: ["문의 안내", "/contact"] }),
  login: Object.freeze({ lines: ["웹 가계부 로그인 이름과 비밀번호는 ‘내 계정·보안’ 화면에서 정하거나 바꿀 수 있어요."], link: ["내 계정·보안", "/my/backup-login"] }),
});
// 받는 말: 금액 없는 정확한 꼴만(끝 물음표·마침표는 뗀다). 이 꼴의 말은 예전에 못 알아들음·기록 안내·고치는 말 안내로 끝났다 — 앞서 다른 답을 받던 말(‘분류 설정’ = 키워드
// 안내, ‘기록 삭제’ = 수정 안내 등)은 부르는 곳이 그 답을 먼저 보므로 그대로다. 고치는 말의 칸 이름·명령 낱말로 시작하는 ‘X 분류’ 는 분류 물음으로 보지 않는다.
const KAKAO_HELP_TOPIC_ASK_TAIL_V229167 = "(?:\\s?(?:방법|하는\\s?(?:법|방법)|어떻게\\s?(?:해|해요|하나요|하지|하죠)|하고\\s?싶어요?|하기|할래(?:요)?|해\\s?줘(?:요)?))?";
const KAKAO_HELP_TOPIC_MATCH_V229167 = Object.freeze([
  ["backup", new RegExp(`^(?:(?:데이터|기록|내역)\\s?)?(?:백업|내보내기|엑셀|csv)(?:\\s?파일)?(?:\\s?(?:다운로드|다운|받기)|${KAKAO_HELP_TOPIC_ASK_TAIL_V229167})$|^(?:엑셀|csv)(?:\\s?파일)?(?:로|으로)\\s?(?:내보내기|받기|받고\\s?싶어요?|다운로드|다운|저장)$`, "i")],
  ["account", new RegExp(`^(?:(?:회원|계정)\\s?)?탈퇴${KAKAO_HELP_TOPIC_ASK_TAIL_V229167}$|^계정\\s?(?:삭제|지우기|없애기)${KAKAO_HELP_TOPIC_ASK_TAIL_V229167}$`)],
  ["reset", new RegExp(`^(?:(?:데이터|기록|내역|가계부)\\s?)?(?:전체|전부|모두)\\s?삭제(?:\\s?해\\s?줘(?:요)?)?$|^(?:데이터|가계부)\\s?(?:삭제|지우기)(?:\\s?해\\s?줘(?:요)?)?$|^(?:(?:데이터|기록|가계부)\\s?)?초기화${KAKAO_HELP_TOPIC_ASK_TAIL_V229167}$`)],
  ["category", new RegExp(`^(?:카테고리|분류)(?:\\s?(?:변경|수정|추가|목록|바꾸기|바꾸고\\s?싶어요?|바꿔\\s?줘(?:요)?|보기|보여\\s?줘(?:요)?)${KAKAO_HELP_TOPIC_ASK_TAIL_V229167})?$|^(?!(?:금액|가격|내용|분류|카테고리|결제수단|날짜|메모|지출자|수입자|구분|수정|삭제|복구)(?:은|는|이|가)?(?:\\s|$))[^\\s\\d][^\\s\\d]{0,19}(?:은|는|이|가)?\\s?(?:(?:무슨|어떤|어느)\\s?(?:분류|카테고리)(?:야|예요|에요|임|일까|인가요?)?|(?:분류|카테고리)(?:\\s?(?:뭐야|뭐예요|뭐에요|뭐임|뭘까))?|어디로\\s?분류(?:돼|돼요|되나요?|되는지|됨)?)$`)],
  ["contact", /^(?:문의(?:\s?(?:하기|방법|처|하고\s?싶어요?))?|고객\s?센터|고객\s?문의)$/],
  ["login", /^(?:웹\s?)?(?:로그인|비밀번호|비번)(?:\s?(?:방법|하는\s?법|변경|바꾸기|설정))?$/],
]);
function kakaoHelpTopicV229167(utterance = "", origin = "") {
  const t = normalizeText(stripKakaoBotMention(String(utterance || ""))).replace(/\s*[?？!.~]+$/, "").trim();
  if (!t || t.length > 40) return null;
  const hit = KAKAO_HELP_TOPIC_MATCH_V229167.find(([, pattern]) => pattern.test(t)) || (isKakaoWipeTalkV229185(t) ? ["reset"] : null);
  if (!hit) return null;
  const { lines, link } = KAKAO_HELP_TOPIC_TEXTS_V229167[hit[0]];
  const base = String(origin || "").replace(/\/+$/, "");
  return { topic: hit[0], text: [...lines, ...(link && base ? [link[0], base + link[1]] : [])].join("\n") };
}
// 안내 답의 바로답(도움말 하나 — 지우거나 바꾸는 단추를 달지 않는다).
const KAKAO_HELP_TOPIC_QUICK_V229167 = Object.freeze([["도움말 보기", "도움말 보기"]]);

// V22.9.187(첫 10분 설계서 3-3): 금액 없이 산 것·들어온 것의 이름 한 낱말만 보낸 말(‘커피’)에는 그 낱말을 넣은 예문으로 답한다 — 예전에는 무엇을 보냈든 ‘점심 12000원 국민카드’ 였다. 어떤 말을
// 금액 없는 말로 볼지는 넓히지 않는다: 아래 kakaoNoMatchGuideText 가 이미 금액 없음으로 본 말 가운데 열 자까지의 한 낱말이 이름으로 끝나거나(‘이마트’·‘영어학원’) 거기에 값·비·료가 붙었을
// 때(‘택시비’)만이다. 이름 뒤에 다른 말이 붙으면 예전 글 그대로다 — 그 말을 넣은 예문이 어긋난다(‘커피만원’ 은 이미 금액을 적었고, ‘커피삭제’ 는 시키는 말이고, ‘커피환불 12000원’ 은 지출이
// 된다). 구분·결제·시키는 말이나 한글 금액이 앞에 붙은 말(‘지출점심’·‘만원커피’)도 같다. 예문은 ‘예) ’ 줄에 둔다 — 단톡방 답은 그 줄에 봇 부르기를 넣는다.
const KAKAO_NO_AMOUNT_ITEM_V229187 = /^(?!.*(?:지출|수입|결제|카드|현금|페이|계좌|이체|삭제|취소|수정|환불|반품|[백천만]원))[가-힣A-Za-z]*(?:점심|커피|마트|병원|월급|주유|택시|보험|세금|학원|공원|의원|유치원|동물원)(?:값|비용?|료|식사)?$/;
function kakaoNoAmountItemTextV229187(utterance = "") {
  const word = normalizeText(stripKakaoBotMention(String(utterance || ""))).replace(/[\s!.~]+$/, "");
  if (word.length > 10 || !KAKAO_NO_AMOUNT_ITEM_V229187.test(word)) return "";
  return `‘${word}’ 뒤에 금액을 붙여 한 줄로 보내면 저장돼요.\n예) ${word} ${word.includes("월급") ? "250만원" : "12000원"}`;
}

// V22.9.148: 글과 함께 어떤 갈래의 답인지(kind)를 돌려준다 — 관제가 못 알아들음(no_match)·금액 없음(no_amount)·단추 이름만(button_label)·
// 이름·초대 안내(hint)를 따로 센다(runtime/ops-telemetry.js markKakaoNluOutcomeV229148). 답 글은 그대로다.
function kakaoNoMatchGuideText(utterance = "", origin = "") {
  const t = normalizeText(utterance);
  // V22.9.127: 단톡방의 메시지 단추는 단추 이름을 그대로 보낸다. 예전 답 카드에 남은 [지출로 기록]·[수입으로 기록] 을 누르면 그 이름만 오므로,
  // 일반 입력 안내 대신 무엇을 다시 보내면 되는지 알려 준다(새 답은 단톡방에 이 단추를 내지 않는다 — response-builders.js kakaoGroupChoiceButtons).
  if (/^(?:지출로|수입으로)\s?기록$/.test(t)) {
    return { kind: "button_label", text: [
      "이 단추만으로는 어떤 기록인지 알 수 없어요.",
      "앞에 ‘지출’ 이나 ‘수입’ 을 붙여 한 문장으로 다시 보내 주세요.",
      "예) 수입 지원금 30만원",
    ].join("\n") };
  }
  // V22.9.167 K8 M: 안내가 없던 말(위 KAKAO_HELP_TOPIC_TEXTS_V229167)은 그 일의 안내로 답한다(관제 갈래 hint — 이름·초대 안내와 같다).
  const topicV229167 = kakaoHelpTopicV229167(utterance, origin);
  if (topicV229167) return { kind: "hint", text: topicV229167.text, topic: topicV229167.topic };
  if (/(닉네임|별명|표시명|내 이름|이름 수정|이름 변경)/.test(t)) {
    return { kind: "hint", text: [
      "이 가계부에서 표시할 이름을 바꾸려는 것으로 이해했어요 😊",
      "",
      "아래처럼 보내주세요.",
      "• 내 이름 설정",
      "• 내 이름을 민지로 변경",
    ].join("\n") };
  }
  if (/(초대|코드|구성원|멤버)/.test(t)) {
    return { kind: "hint", text: [
      "구성원 초대 또는 초대코드 확인으로 이해했어요 😊",
      "",
      "아래처럼 보내주세요.",
      "• 초대코드",
      "• 구성원 초대",
      "• 초대코드로 참여",
    ].join("\n") };
  }
  const maybeHasMoneyWord = /(원|만원|천원|카드|현금|페이|계좌|점심|커피|마트|병원|월급|수입|지출|결제|주유|택시|보험|세금)/.test(t);
  const firstLine = maybeHasMoneyWord
    ? "내용과 금액을 한 문장으로 보내면 바로 기록돼요."
    : "무슨 뜻인지 이해하지 못했어요. 아래처럼 보내 주세요.";
  const itemTextV229187 = maybeHasMoneyWord ? kakaoNoAmountItemTextV229187(utterance) : "";
  if (itemTextV229187) return { kind: "no_amount", text: itemTextV229187 };
  // V22.9.67: 알아듣지 못했을 때도 짧게 답하고 버튼으로 다음 행동을 고르게 한다.
  return { kind: maybeHasMoneyWord ? "no_amount" : "no_match", text: [
    firstLine,
    "예) 점심 12000원 국민카드",
  ].filter(Boolean).join("\n") };
}

function detectKakaoAmbiguity(utterance = "") {
  const raw = normalizeText(stripKakaoBotMention(utterance));
  const normalized = normalizeKakaoIntentText(utterance);
  const compact = normalized.replace(/\s+/g, "");
  if (!normalized) return null;

  if (/^(이름변경|이름수정|이름바꾸기|이름바꿔|이름고치기)$/.test(compact)) {
    return { type: "name_target", confidence: 0.99 };
  }
  if (/^(초대|초대하기|초대해줘)$/.test(compact)) {
    return { type: "invite_action", confidence: 0.99 };
  }
  if (/^(예산|예산좀|예산관리)$/.test(compact)) {
    return { type: "budget_action", confidence: 0.99 };
  }
  if (/^(가계부|장부)$/.test(compact)) {
    return { type: "household_action", confidence: 0.99 };
  }

  // V22.8.76: "주유 5만원"·"카페 4500" 처럼 분류 이름과 금액만 온 말은 더 이상
  // 되묻지 않고 지출로 바로 기록한다. 되묻는 기준이 21개 단어 목록이라
  // "카페 4500"은 묻고 "커피 4500"은 안 묻는 식이라 규칙을 알 수 없었다.
  // 대부분은 지출이라는 뜻이고, 예산은 "식비 예산 30만원"으로 말하면 된다.
  return null;
}

function kakaoAmbiguityGuide(utterance = "", origin = "") {
  const ambiguity = detectKakaoAmbiguity(utterance);
  if (!ambiguity) return null;
  if (ambiguity.type === "name_target") {
    return {
      text: "어떤 이름을 바꾸시려는 건가요?",
      quickReplies: [["이름설정", "이름설정"], ["가계부 이름", "가계부 관리"]],
      reason: ambiguity.type,
    };
  }
  if (ambiguity.type === "invite_action") {
    return {
      text: "구성원을 초대할까요, 받은 초대코드로 참여할까요?",
      quickReplies: [["초대코드", "초대코드"], ["코드로 참여", "초대코드로 참여"]],
      reason: ambiguity.type,
    };
  }
  if (ambiguity.type === "budget_action") {
    return {
      text: "예산을 새로 설정할까요, 현재 예산을 확인할까요?",
      quickReplies: [["예산설정", "예산설정"], ["남은예산", "남은예산"]],
      reason: ambiguity.type,
    };
  }
  if (ambiguity.type === "household_action") {
    return {
      text: "가계부에서 무엇을 하시려는 건가요?",
      quickReplies: [["새로 만들기", "새 가계부 만들기"], ["코드로 참여", "초대코드로 참여"], ["가계부전환", "가계부전환"]],
      reason: ambiguity.type,
    };
  }
  return null;
}

// V22.9.17: "안녕"·"고마워" 같은 인사에 "이해하지 못했어요"로 답하고 있었다. 첫 인사가 오류 문구면
// 안 된다. 짧은 인사로 받고 다음 행동만 짚어 준다. 금액이 섞인 문장은 인사로 보지 않는다.
const KAKAO_GREETING_PATTERN = /^(안녕|안녕하세요|안녕하십니까|하이|헬로|반가워|반갑습니다|ㅎㅇ|좋은\s*아침|굿모닝|굿나잇|잘\s*자|고마워|고맙습니다|감사|감사합니다|땡큐|수고|수고했어|잘\s*했어|최고|짱|ㅋㅋ+|ㅎㅎ+)[!~.^\s]*$/;

function isKakaoGreetingUtterance(utterance = "") {
  const t = normalizeText(utterance);
  if (!t || /\d/.test(t)) return false;
  return KAKAO_GREETING_PATTERN.test(t);
}

function kakaoGreetingReply(utterance = "") {
  const t = normalizeText(utterance);
  const thanks = /(고마|감사|땡큐|수고|잘\s*했|최고|짱)/.test(t);
  const text = thanks
    ? "저도 고마워요 😊 오늘 쓴 돈이 있으면 바로 적어 주세요.\n예: 커피 4500원"
    : "안녕하세요 😊 무엇을 도와드릴까요?\n\n지출은 이렇게 보내면 바로 기록돼요.\n• 점심 12000원 국민카드\n• 어제 병원 15000원";
  return { text, quickReplies: [["기록방법", "기록방법"], ["이번달요약", "이번달요약"], ["도움말 보기", "도움말 보기"]], thanksV229187: thanks };
}

// V22.9.95 R-14: 금액을 못 읽어 되묻는 답(아래 kakaoNoMatchGuide)과 외화 되묻기(kakaoForeignAmountText)에 붙이는 ‘입력 예시 보기’ 버튼.
// 답 글에는 주소를 넣지 않는다(Y-7) — ‘버튼 이름 줄 + 우리 주소 줄’ 은 응답 마무리(response-builders.js kakaoTextLinks)가 링크 버튼(webLink)으로 옮기고 글에서 지운다.
function kakaoInputExampleLink(origin = "") {
  return origin ? "\n\n입력 예시 보기\n" + String(origin).replace(/\/+$/, "") + "/kakao-guide" : "";
}

// V22.9.95 R-20: 외화 금액이 있는 말(foreignCurrencyAmountIn)은 저장도 수정도 하지 않고 원화로 다시 적게 한다.
function kakaoForeignAmountText(origin = "") {
  return "외화 금액은 원화로 바꿔 적어 주세요(예: 커피 130000원)\n이번 메시지는 저장하지 않았어요." + kakaoInputExampleLink(origin);
}

// V22.9.182: ‘만’ 뒤를 쉼표로 적어 읽지 못한 금액(request-guards.js kakaoManCommaAmountV229182)이 든 글에 답할 글 — V22.9.181 의 ‘금액을 끝까지 읽지 못해…’ 와 입력 예시 링크. 그 꼴이 아니면 빈 글.
// 알아듣지 못한 말의 답(아래)과 처음 온 사람의 첫 안내(skill-handler.js kakaoFirstContactReplyV229148)가 글만 이것으로 바꾼다 — 바로답과 관제 갈래는 원래 답의 것 그대로다.
function kakaoManCommaAmountTextV229182(utterance = "", origin = "") {
  return kakaoManCommaAmountV229182(utterance) ? kakaoCutAmountGuardV229181(utterance).text + kakaoInputExampleLink(origin) : "";
}

// V22.9.148: 돌려주는 kind 로 관제가 갈래를 센다(인사 greeting, 이름·초대·예산·가계부 안내 hint, 그 밖은 kakaoNoMatchGuideText 의 갈래).
// V22.9.187(첫 10분 설계서 3-2·3-3): 단톡방(room)의 인사·모르는 말·금액 없는 말은 ‘기록하기’(봇 부르기 단추)로 끝난다. 모르는 말·금액 없는 말에서는 웹으로 나가던 ‘입력 예시 보기’ 를 뺐다
// ([기록방법] 이 같은 것을 채팅에서 알려 준다). 글은 그대로다. 1:1 은 예전 그대로다(봇 부르기 단추가 없는 곳이다).
// plainV229187 = 까닭이나 다음 할 일을 따로 말하지 않는 답(인사·모르는 말·금액 없는 말의 기본 글)인가 — 방 가계부가 막 준비된 답에서 첫 카드로 바꿀 답을 고를 때 쓴다(first-minutes-v229187.js).
function kakaoNoMatchGuide(utterance = "", origin = "", { room = false } = {}) {
  const record = room ? [{ ...KAKAO_RECORD_MENTION_BUTTON }] : [];
  if (isKakaoGreetingUtterance(utterance)) {
    const greeting = kakaoGreetingReply(utterance);
    return { ...greeting, quickReplies: [...greeting.quickReplies, ...record], kind: "greeting", plainV229187: true };
  }
  const nlu = detectKakaoNaturalIntent(utterance);
  const { text, kind, topic } = kakaoNoMatchGuideText(utterance, origin);
  // V22.9.167 K8 M: 안내 글은 아래 이름·초대·예산·가계부 안내가 덮지 않는다(‘가계부 초기화’ 는 가계부 고르기 안내가 아니라 지우기 안내).
  if (topic) return { text, quickReplies: KAKAO_HELP_TOPIC_QUICK_V229167, kind };
  if (nlu.intent === "MEMBER_ALIAS_CHANGE") return { text, quickReplies: [["이름설정", "이름설정"], ["취소", "취소"]], kind };
  if (["INVITE_CODE_SHOW","INVITE_MEMBER"].includes(nlu.intent) || /(초대|코드|구성원|멤버)/.test(nlu.normalized)) {
    return { text, quickReplies: [["초대코드", "초대코드"], ["코드로 참여", "초대코드로 참여"]], kind };
  }
  // V22.9.182: ‘보험 12만3,400원’ 처럼 읽지 못하는 꼴의 금액이 있으면 아래 안내들의 글(‘내용과 금액을…’·‘예산을 설정할까요…’) 대신 왜 저장하지 않았는지 말한다. 이름 바꾸기 안내(hint)는 그대로다.
  // V22.9.185 N12·N18: 이음표(‘커피 - 4500’)·곱하기(‘입장료 15000*2’)로 적은 금액도 왜 저장하지 않았는지 말한다.
  const cutV229182 = (link) => kind === "hint" ? "" : kakaoManCommaAmountTextV229182(utterance, link) || kakaoPlainAmountHintV229185(utterance);
  if (["BUDGET_SETUP","BUDGET_STATUS"].includes(nlu.intent) || /예산/.test(nlu.normalized)) {
    return { text: cutV229182(origin) || "예산을 설정할까요, 현재 예산을 확인할까요?", quickReplies: [["예산설정", "예산설정"], ["남은예산", "남은예산"]], kind: "hint" };
  }
  if (/가계부/.test(nlu.normalized)) {
    return { text: cutV229182(origin) || "가계부를 새로 만들거나, 초대코드로 참여하거나, 다른 가계부로 전환할 수 있어요.", quickReplies: [["새 가계부", "새 가계부 만들기"], ["코드로 참여", "초대코드로 참여"], ["가계부전환", "가계부전환"]], kind: "hint" };
  }
  // V22.9.95 R-14: 금액을 못 읽은 기본 답(‘내용과 금액을…’·‘무슨 뜻인지…’)에만 버튼을 붙인다. 이름·초대 안내는 그대로다.
  const cut = cutV229182(room ? "" : origin), example = !room && (kind === "no_amount" || kind === "no_match") ? kakaoInputExampleLink(origin) : "";
  // V22.9.148(첫 기록): 못 알아들은 뒤의 바로답은 [기록방법]·[도움말 보기]. 예전의 [오늘기록] 은 첫 기록 전에는 ‘아직 기록이 없어요’ 만 보였다.
  return { text: cut || text + example, quickReplies: [["기록방법", "기록방법"], ["도움말 보기", "도움말 보기"], ...record], kind, plainV229187: !cut };
}

function kakaoInputExampleText(origin = "") {
  return [
    "📝 입력 예시",
    "",
    "지출",
    "• 점심 12000원 국민카드",
    "• 커피 5000원 현금",
    "• 어제 병원 15000원",
    "• 7월 2일 주유 70000원",
    "",
    "수입",
    "• 월급 250만원",
    "• 부수입 30000원",
    "",
    "확인/수정",
    "• 오늘 기록",
    "• 수정 01번 금액 13000원",
    "• 수정 01번 삭제",
    "",
    // V22.9.95 R-14: 여러 건과 단위 안내 두 줄.
    "• 여러 건은 쉼표로 나눠 적어요",
    "• 금액 뒤에 ‘원’ 을 붙이면 더 정확해요",
  ].join("\n");
}

function kakaoKeywordGuideText(origin = "") {
  return [
    "🔎 키워드 안내",
    "",
    "자주 쓰는 상호명이나 표현을 분류 키워드로 등록할 수 있어요.",
    "",
    "예시",
    "• 스타벅스, 스벅, 커피 → 카페/간식",
    "• 주유 → 주유/충전 · 하이패스 → 차량관리",
    "• 병원, 치과 → 의료/병원 · 약국 → 약국",
    "",
    // V22.9.76 카카오 감사 16: 이 답장이 ‘키워드 안내’ 요청의 답인데 "요청했을 때만 연결해 드려요"라고 해 앞뒤가 맞지 않았다.
    // V22.9.164 W7(AGY 검토 D C5-b): 예전 글·단추(‘설정 화면’·[설정 열기] → /my/settings)는 키워드 칸이 없는 예산 화면으로 갔다. 키워드 화면으로 보낸다 —
    // 주소는 /my 아래(/my/settings?view=keywords → /keyword-guide)라 단톡방 단추의 방 열기와 카카오톡 안 자동 로그인이 그대로 이어진다. 단추 이름은 주소 바로 앞
    // 줄이다(response-builders.js kakaoTextLinks — 14자 이하·문장부호 없음).
    "키워드 등록·수정은 웹 가계부 키워드 화면에서 할 수 있어요.",
    ...(origin ? ["키워드 화면 열기", `${origin}/my/settings?view=keywords`] : []),
  ].join("\n");
}

function kakaoEditSimpleGuideText(origin = "") {
  return [
    "✏️ 수정가이드",
    "",
    "먼저 ‘오늘기록’을 입력해 번호를 확인해 주세요.",
    "",
    "예시",
    "• 수정 01번  ← 메뉴로 하나씩 선택",
    "• 수정 01번 금액 13000",
    "• 수정 01번 지출자 엄마",
    "• 수정 01번 구분 수입  ← 지출↔수입 바꾸기",
    "• 삭제 01번",
  ].join("\n");
}

function kakaoReserveSimpleGuideText(origin = "") {
  // V22.9.76 (감사 A-11): 예전 입력 예시("자동차보험 120만원 8월")를 그대로 보내면 정기 항목이 아니라
  //   오늘 날짜 지출 1,200,000원이 저장됐다. 정기 항목 등록은 웹에서만 되므로 카카오에서 되는 일만 적는다.
  return [
    "📌 정기 수입·지출",
    "",
    "재산세·자동차보험처럼 정해진 달에 나가는 돈과",
    "수당·월세처럼 정해진 날 들어오는 돈은",
    "웹 > 예산 > 정기 수입·지출에 등록해 두세요.",
    "기한이 다가오면 ‘이번달요약’과 웹 알림에서 알려 드려요.",
    "",
    "카카오톡으로 금액을 보내면 오늘 실제로 쓰거나 받은 돈으로 저장돼요.",
    "예) 자동차보험 120만원 → 오늘 지출 1,200,000원",
  ].join("\n");
}

function kakaoBudgetGuideText(origin = "") {
  return [
    "💰 예산 사용법",
    "",
    "설정: ‘예산설정’ 또는 ‘/예산설정’",
    "직접 설정: ‘외식 예산설정 100만원’",
    "확인: ‘남은예산’ 또는 ‘예산 현황’",
  ].join("\n");
}

function kakaoOpenBuilderGuideText(origin = "") {
  return [
    "🧩 카카오 오픈빌더 설정 안내",
    "",
    "카카오톡에서 기본 응답으로 빠지면 대부분 Worker가 아니라 오픈빌더 블록/폴백이 /skill로 전달되지 않는 상태예요.",
    "",
    "필수 연결",
    // V22.9.88(Y-7): 답 글에 주소를 넣지 않는다. 스킬 주소는 아래 ‘설정 가이드’ 화면에 있다.
    "Skill URL: 아래 ‘설정 가이드’에서 복사",
    "",
    "반드시 /skill로 연결할 발화",
    "• 도움말 / 처음 / 메뉴",
    "• 입력 예시",
    "• 요약",
    "• 남은 예산 / 예산 확인 / 남은 돈",
    "• 최근 / 오늘 기록",
    "• 수정가이드",
    "• 키워드 안내",
    "• 정기지출",
    "• 링크",
    "• 폴백",
    "",
    origin ? `설정 가이드\n${origin}/openbuilder-guide\n\n운영점검\n${origin}/openbuilder-report` : "",
  ].filter(Boolean).join("\n");
}

function kakaoBrandGuideText(origin = "", env = {}) {
  const name = appName(env);
  return [
    `📒 ${name}`,
    "",
    "말하면 알아서 정리되는 우리집 가계부",
    "",
    "브랜드 원칙",
    "• 카카오/카톡/공식 명칭처럼 보이지 않기",
    "• 금융사·투자·대출 서비스처럼 보이지 않기",
    "• 가족 생활비 기록 도우미로 설명하기",
    "",
    origin ? `브랜드/심사 문구\n${origin}/brand-kit` : "",
  ].filter(Boolean).join("\n");
}

function kakaoDataPolicyText(origin = "") {
  return [
    "🔐 개인정보·데이터 안내",
    "",
    "말해가계부는 단톡방 전체 대화를 읽거나 학습하지 않습니다.",
    "봇에게 직접 보낸 명령어와 가계부 기록에 필요한 데이터만 처리합니다.",
    "",
    "저장되는 정보",
    "• 입력한 수입/지출 기록",
    "• 가계부 참여/권한 정보",
    "• 표시명과 설정값",
    "",
    "보관 기준",
    "• 가계부 이용 중에는 보관합니다.",
    // V22.9.94 R-7: 회원 탈퇴 기능이 없는데 ‘탈퇴하면 더 이상 보관하지 않는다’ 고 했다. 실제로 있는 길(웹의 기록 삭제, 소유자의 가계부 영구 삭제)만
    // 적고 개인정보 처리방침(/privacy 3절)과 같게 쓴다.
    "• 기록은 웹에서 직접 삭제할 수 있고, 가계부 소유자가 가계부를 영구 삭제하면 그 가계부의 기록도 삭제합니다.",
    "• 가계부에서 나가도 함께 쓴 기록은 남습니다.",
    // V22.9.118 P-14: ‘아직’ 은 생길 것이라는 약속으로 읽혀(사용자 원칙: 미래 약속 금지) 지금 사실만 적는다.
    "• 화면에서 바로 하는 계정 탈퇴 기능은 없습니다. 개인정보 삭제는 개인정보처리방침에 적힌 문의 경로로 요청해 주세요.",
    "",
    origin ? `자세히 보기\n${origin}/privacy` : "",
  ].filter(Boolean).join("\n");
}
// @build:exports-start
export {
  KAKAO_HELP_TOPIC_QUICK_V229167, detectKakaoAmbiguity, formatMessage, formatMessageText,
  groupLabel, isMissingCategory, isMissingPayment, kakaoAmbiguityGuide, kakaoBrandGuideText,
  kakaoBudgetGuideText, kakaoDataPolicyText, kakaoEditSimpleGuideText, kakaoForeignAmountText,
  kakaoHelpTopicV229167, kakaoInputExampleText, kakaoKeywordGuideText,
  kakaoManCommaAmountTextV229182, kakaoNoMatchGuide, kakaoOpenBuilderGuideText,
  kakaoReserveSimpleGuideText, kakaoSkillSafeFallbackText, mergedOptions, renderGroupOptions,
  renderQualityOptions,
};
// @build:exports-end
