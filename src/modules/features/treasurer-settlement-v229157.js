// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { SETTLEMENT_COPY_SIGNATURE_V229192, appName } from "../public/site-config.js";
import { safeError, withHouseholdSettingsRmw } from "../runtime/leases.js";
import { htmlResponse, redirectResponse } from "../runtime/http.js";
import { sha256Hex } from "../auth/crypto-admin-session.js";
import { isValidTransactionDateString } from "../admin/transactions-households.js";
import {
  dedupeMemberRowsByKey, fetchRowsByPlainIds, householdPersonLabels, memberAliasSettingsKey,
  memberNameMap, normalizeMemberAliasMap, settleAllInOrderV229158, usableMemberAliasV229152,
} from "../data/households-members-rows.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import { userHouseholdRoleLabel } from "../admin/ops-diagnostics-pages.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import {
  isSettingsVersionConflictV229158, readSettlementHistoryV229158, renderTransferRows,
  settlementBaseParticipant, settlementCompletedDayKst, settlementHistoryForSave,
  settlementHistoryKey, settlementHistoryWriteUncertainV229158, writeSettlementHistoryV229158,
} from "./settlement-ops-pages.js";
import { refundLinksEnabled } from "../domain/refund-links.js";
import { verifyUserSession } from "../auth/user-session.js";
import {
  AB_POSTGREST_EMBED_SUPPORT, fetchUserById, isPostgrestEmbedRejection,
} from "../data/users-household-create.js";
import { fetchSettingValuesByKeysV22995 } from "../my/supporters.js";
import { parseJsonArraySettingStrict, saveSettingValue } from "../my/reports-premium.js";
import {
  canManageMyHousehold, getMySelectedHousehold, householdChoiceLabelV229118, myAccessStatusResponse,
} from "../my/access-control.js";
import { getHouseholdMemberRoleStrict } from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import {
  currentMonthKst, formatDate, nowKstDate, qaFixedNowMs, validMonth,
} from "../nlu/date-payment.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.157 총무 정산(1단계 — 사용자 2026-12-04 “총무 기능 관련해서도 진행”, 물음 창: 총무 첫 판 = 정산 확장, 공개 = 가계부별 스위치).
// 운영자가 관리 화면 가계부 상세(/admin/households/<id>)에서 켠 가계부에만 웹 정산 화면 머리 아래 ‘총무 정산’ 카드와 새 화면
// /settlement-summary/treasurer 가 생긴다. 꺼진 가계부는 정산 화면 응답이 바이트까지 같고(카드 자리에 빈 글), 카카오 답·내비·홈·전체 메뉴는 스위치를
// 읽지 않는다. 지금 네 방식(동일·비율·인원수·품목별)과 그 완료 이력·환불 연결은 그대로다 — 이 판은 정산 이력 줄(settlement_history:<가계부>)에 쓰지 않는다
// (완료·취소·지우기는 다음 판).
//
// ── 저장(DB 표·칸 그대로 — 설정 표 accountbook_settings 의 줄 둘) ──
//  스위치  treasurer_v229157:<가계부>           {"v":1,"on":true,"source":"admin","by":"admin","at":"<UTC ISO>"} — 관리 화면 POST 만 쓴다(같은 출처 증거·가계부
//          잠금·처리 기록). 읽는 함수는 treasurerStateV229157 하나이고 줄 없음·읽기 실패·꼴 틀림(JSON 아님·객체 아님·v≠1·on 이 불리언 아님·1 KB 넘음)·
//          until 이 지났거나 꼴이 틀림 = 꺼짐이다. until 은 이 판이 쓰지 않지만 읽는다(나중 판이 기간을 단 줄을 쓴 뒤 이 판으로 되돌려도 지난 스위치를 켜진 것으로
//          읽지 않게).
//  기본값  treasurer_defaults_v229157:<가계부>  {"v":1,"exclude":[…],"include":[…],"basis":"equal|share","weights":{"<사용자>":"1.5"},"saved_by","saved_at"} —
//          소유자·관리자가 총무 화면에서 저장한다(가계부 잠금 안에서 스위치를 다시 읽고 꺼졌으면 쓰지 않는다). exclude = 기본에서 뺄 지금 구성원(뒤에 들어온
//          구성원은 기본으로 고른다), include = 고른 조회 전용(조회 전용은 원래 기본 참여자가 아니라 ‘이 선택’ 을 그대로 되살리려고 적는다), weights = 1 이
//          아닌 몫. 정해진 금액·면제는 담지 않는다.
//  둘 다 가계부 삭제 뒤 정리(my/households-lifecycle.js householdScreenRowsLogicV229154 의 or 식 — 호출 수 그대로)가 지우고, 백업·가져오기에는 들지 않는다.
//
// ── 계산(treasurerModelV229157 — 지금 정산 buildSettlementModel 과 같은 규칙) ──
//  ① 정해진 금액의 합 F 를 나눌 지출 T 에서 먼저 뺀다(F > T 면 오류) ② 남은 돈 R 을 ‘나누기’ 사람(후보 순서)에게 몫대로 BigInt 로 나눈다 — 앞사람은 내림,
//  나누는 사람 가운데 맨 뒤가 남는 원을 모두 갖는다(지금 정산의 allocate 와 같은 끝전 규칙, 사용자 결정 A) ③ 면제 = 0, 참여하지 않은 지출자 = 0(낸 돈만
//  돌려받음 — 사용자 결정) ④ 사람 목록은 낸 돈이 큰 순, 송금은 남은 금액이 큰 순으로 짝짓는다. 기본 참여자·정해진 금액 없음·똑같이(또는 소수 첫째 자리 몫)면
//  사람별 금액·송금 줄까지 지금 정산과 같다(검사가 무작위로 대조한다).
// ── 권한 ──  보기·계산 = 지금 정산과 같다(그 가계부의 소유자·관리자·구성원·조회 전용). 기본값 저장·지우기 = 소유자·관리자. 단톡방 전용 보기 세션은 들어오지 못한다
//  (auth/kakao-room-open.js 의 허용 주소에 없다).
// 화면 글에는 값·결제 말이나 앞날 약속을 쓰지 않는다(검사가 훑는다).
//
// ── V22.9.158 둘째 몫: 완료·취소·지우기·이력(설계 2.4·3.3·6.2·6.3) ──
//  완료  POST /my/settlement/treasurer-complete — 총무 화면 결과 아래의 폼(소유자·관리자만, 금액을 보인 화면에만)이 숨은 조건 전부(그 화면의 계산을 되살리는
//        set 주소 칸)·미리 본 지문(preview_digest)·메모·확인 체크를 보낸다. 차례: 사이트 공통 출처(라우터) → 사용자 세션 → 그 가계부 구성원 → 스위치(잠금 밖,
//        꺼졌으면 읽지 않고 정산 화면으로) → 소유자·관리자 → 가계부 잠금 → 잠금 안에서 스위치(strict)·요청자 역할·정산 이력·명단·지출을 함께 다시 읽고 →
//        꺼짐이면 쓰지 않음 → 같은 판독기·같은 계산으로 다시 계산 → 지문 대조(다르면 ‘바뀜’, 다시 계산한 화면으로) → 중복(완료 상태 총무 항목의 지문이 같음)
//        → 항목 32 KB 상한 → settlementHistoryForSave 로 저장. 이력 줄은 지금 정산과 같은 settlement_history:<가계부> 이고 항목 꼴은 설계 2.4 다 — month 칸이
//        없다(환불 잠금·완료 달 표식·5분 중복은 month 로만 보므로 총무 항목은 어느 쪽에도 걸리지 않는다).
//  취소·지우기  POST /my/settlement/treasurer-history — 총무 항목만. 완료 → 취소(status cancelled + cancelled_by·cancelled_at), 취소 → 지우기(배열에서 뺀다).
//        지금 달 정산 항목·표식은 거절한다. 확인 순서·잠금·스위치 다시 읽기는 완료와 같다.
//  이력  총무 화면 아래 최근 10건(취소·지우기 단추는 소유자·관리자만, 단추마다 확인 체크) · 지금 정산 화면 이력 표의 총무 항목 줄(대상 월 칸 = 기간,
//        방식 칸 = ‘총무 정산’·‘총무 정산(취소)’ — 총무 항목이 없으면 그 표는 바이트까지 예전과 같다) · 고른 기간과 겹치는 완료 정산 알림(막지 않음, 3개까지).

const TREASURER_SWITCH_PREFIX_V229157 = "treasurer_v229157:";
const TREASURER_DEFAULTS_PREFIX_V229157 = "treasurer_defaults_v229157:";
const TREASURER_SWITCH_MAX_BYTES_V229157 = 1024;
// 기본값 줄: 뺄 사람은 명단 한 번 읽기(1,000줄)까지 — 참여자는 한 정산에 50명까지라 51명 넘는 방에서 고른 기본값은 뺄 사람이 50명을 넘는다(설계 2.5 의
// 50개·4 KB 를 넓혔다). 고른 조회 전용·몫은 참여자 상한(50)까지. 1,000개 × 사용자 id(36자) ≈ 39 KB 라 줄 상한은 48 KB.
const TREASURER_DEFAULTS_MAX_BYTES_V229157 = 49152;
const TREASURER_DEFAULTS_MAX_EXCLUDE_V229157 = 1000;
const TREASURER_MAX_PARTICIPANTS_V229157 = 50;
const TREASURER_MAX_EVENT_ROWS_V229157 = 100;
const TREASURER_MAX_PERIOD_DAYS_V229157 = 366;
// V22.9.157 (Codex 재검토 R2-1·R2-2): 금액을 내는 자료(이 범위의 지출·구성원 명단)는 저장소 요청 하나(= SQL 문 하나 = 한 시점)로 읽은 것만 쓴다. 그 요청에
// Prefer: count=exact 를 실어 돌아온 줄 수가 정확한 전체 건수와 같을 때만 완전하다. 한 요청에 받는 줄은 운영 저장소의 쪽 상한(max-rows)과 같은 1,000줄이다
// (저장소가 그보다 적게 잘라도 건수와 견주어 알아챈다). 넘으면 금액·송금표를 보이지 않는다.
const TREASURER_ONE_READ_ROWS_V229157 = 1000;
const TREASURER_EVENT_NAME_MAX_V229157 = 40;
const TREASURER_FIXED_MAX_V229157 = 1000000000;
const TREASURER_MAX_PARAMS_V229157 = 1200;
// V22.9.157 (Codex 처음 검토 9번): 한 화면의 후보(지금 구성원·이 범위 지출자·조회 전용) 상한. 넘으면 이름을 읽기 전에 멈추고 기간·행사를 줄이라고 알린다
// (나간 지출자 5,000명이면 이름 조회가 몫 50 중 39를 쓰고 4 MB 응답·송금 5,000줄이 ‘이전 구성원 N’ 이었다). 200명이면 모두 고른 채 [계산하기]를 눌러도
// 주소(사용자 id 36자 × 200 + 행사 지출 100건)가 12 KB 남짓이라 Cloudflare 주소 상한(16 KB) 안이다. 한 정산의 참여자는 50명까지다.
const TREASURER_MAX_CANDIDATES_V229157 = 200;
// 응답 본문의 바이트 상한(후보 상한 안에서 이름이 아주 긴 경우의 마지막 막음). 넘으면 계산 결과 대신 줄이라는 안내만 보낸다.
// V22.9.157 (Codex 재검토 R2-9): 상한은 공통 마무리(htmlResponse 의 화면 공통 스크립트·꼬리말)를 붙인 본문으로 재고, 라우터가 그 뒤에 붙이는 띠·색
// (worker/router.js — 공지·가계부 설정 띠. 지금은 이 주소에 붙는 것이 없다)의 몫으로 TREASURER_RESPONSE_SLACK 을 남긴다. 예전에는 그리기 전 글을 재어 최종 본문이 1,010,129
// 바이트였다.
const TREASURER_MAX_RESPONSE_BYTES_V229157 = 1000000;
const TREASURER_RESPONSE_SLACK_V229157 = 8192;
// 기본값 POST 가 돌려보내는 주소(Location)의 바이트 상한(인코딩한 뒤). 넘으면 같은 계산을 되살리는 칸만 남긴 짧은 주소(저장 성공 때), 그래도 넘으면
// ‘다시 골라 주세요’ 만 보이는 주소(hold=1)로 보낸다 — 저장 전과 다른 계산을 보이는 주소는 만들지 않는다(Codex 재검토 R2-5).
const TREASURER_MAX_LOCATION_BYTES_V229157 = 15000;
// 한 값만 오는 칸(되풀이 = 고른 값 오류). 범위 칸이 되풀이면 범위 오류(기록을 읽지 않는다). p·e 는 여러 번 오는 칸이다.
const TREASURER_RANGE_KEYS_V229157 = new Set(["household_id", "unit", "month", "start", "end", "event"]);
const TREASURER_SINGLE_KEYS_V229157 = new Set(["set", "basis", "cv", "defaults", "hold", "reset"]);
// 사용자 줄 이름 조회(data/households-members-rows.js fetchRowsByPlainIds)가 100명씩 한 번에 묻는 id 꼴 — 이 꼴이 아닌 id 는 한 명에 한 번이다(호출 수 셈에만 쓴다).
const TREASURER_BULK_ID_RE_V229157 = /^[A-Za-z0-9_-]{1,160}$/;
const TREASURER_ID_MAX_V229157 = 160;
// V22.9.157 (Codex 처음 검토 6번): until 은 꼴뿐 아니라 연·월·일·시·분·초가 그대로 되살아나는 실제 UTC 시각이어야 한다(2027-02-31 = 꺼짐).
const TREASURER_ISO_UTC_RE_V229157 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;

const TREASURER_MESSAGES_V229157 = {
  no_participants: "참여자를 한 명 이상 고르세요.",
  date: "시작 날짜와 끝 날짜를 달력에 있는 날로 넣어 주세요.",
  date_order: "끝 날짜가 시작 날짜보다 빨라요.",
  date_span: `기간은 ${TREASURER_MAX_PERIOD_DAYS_V229157}일까지 고를 수 있어요.`,
  event_name: `행사 이름을 1~${TREASURER_EVENT_NAME_MAX_V229157}자로 적어 주세요.`,
  event_rows: `이 기간의 지출이 ${TREASURER_MAX_EVENT_ROWS_V229157}건을 넘어 행사로 고를 수 없어요. 기간을 줄이거나 ‘기간’으로 나누세요.`,
  // V22.9.157 (Codex 재검토 R2-13): 안내는 확인한 사실만 적는다(‘바뀌는 중’·‘1,000명을 넘어’·‘앞 1,000명만’ 처럼 원인을 짐작하지 않는다).
  rows_incomplete: "이 범위의 기록을 한 번에 다 확인하지 못했어요. 기간을 줄이거나 행사로 지출을 골라 주세요.",
  roster_incomplete: "구성원 명단을 한 번에 다 확인하지 못했어요. 이 가계부는 지금 정산 화면을 써 주세요.",
  names_failed: "이름을 읽지 못했어요 — 다시 열어 주세요.",
  stale: "화면을 연 뒤 구성원이 바뀌어 처음 조건으로 다시 보여 드려요.",
  hold: "고른 조건이 길어 다시 보여 드리지 못했어요. 참여자와 지출을 다시 고른 뒤 [계산하기]를 눌러 주세요.",
  too_many_people: `구성원과 이 범위의 지출자가 너무 많아 계산하지 않았어요(한 화면에 ${TREASURER_MAX_CANDIDATES_V229157}명까지). 기간을 줄이거나 행사로 나눠 주세요.`,
  too_many_members: `구성원이 ${TREASURER_MAX_CANDIDATES_V229157}명을 넘는 가계부는 총무 정산으로 계산하지 않아요. 지금 정산 화면을 써 주세요.`,
  too_large: "보여 줄 내용이 너무 많아 계산하지 않았어요. 기간을 줄이거나 행사로 나눠 주세요.",
  weight: "몫은 0.1부터 1000까지, 소수 첫째 자리까지 적어 주세요(예: 1, 1.5, 2).",
  amount_empty: "정해진 금액을 숫자로 적어 주세요(예: 10000).",
  unknown_person: "이 가계부에 없는 사람이 들어 있어 계산하지 않았어요. 화면을 새로 열어 주세요.",
  form: "고른 값을 읽지 못해 계산하지 않았어요. 화면을 새로 열어 주세요.",
  empty: "나눌 지출이 없어요.",
  defaults_saved: "이 선택을 기본값으로 저장했어요.",
  defaults_cleared: "기본값을 지웠어요.",
  defaults_manage: "기본값은 소유자·관리자만 저장할 수 있어요.",
  defaults_invalid: "고른 값에 읽지 못한 것이 있어 기본값으로 저장하지 않았어요.",
  defaults_too_large: "기본값이 너무 커서 저장하지 않았어요.",
  defaults_too_many: `참여자가 ${TREASURER_MAX_PARTICIPANTS_V229157}명을 넘는 선택은 기본값으로 저장하지 않아요.`,
  defaults_busy: "다른 저장이 진행 중이에요. 잠시 뒤 다시 해 주세요.",
  defaults_failed: "기본값을 저장하지 못했어요. 잠시 뒤 다시 해 주세요.",
  defaults_unreadable: "기본값을 읽지 못해 쓰지 않았어요.",
  defaults_none: "지금 구성원을 한 명 이상 고른 뒤 저장해 주세요.",
  defaults_unknown: "이 가계부에 없는 사람이 들어 있어 기본값으로 저장하지 않았어요. 화면을 새로 열어 주세요.",
  defaults_changed: "화면을 연 뒤 구성원이 바뀌어 기본값으로 저장하지 않았어요. 화면을 새로 열어 다시 저장해 주세요.",
  defaults_unchecked: "구성원 명단을 확인할 수 없는 화면이라 기본값으로 저장하지 않았어요. 화면을 새로 열어 다시 저장해 주세요.",
  defaults_roster_incomplete: "구성원 명단을 한 번에 다 확인하지 못해 기본값으로 저장하지 않았어요.",
  defaults_unavailable: "고른 범위의 기록을 한 번에 다 확인하지 못해 기본값으로 저장하지 않았어요. 기간을 줄이거나 행사로 지출을 골라 주세요.",
  defaults_range: "이 범위는 총무 정산으로 계산할 수 없어 기본값으로 저장하지 않았어요. 범위를 줄여 다시 열어 주세요.",
  refund_flag: "환불 연결은 총무 정산 계산에 들어가지 않아요.",
};
// 범위 폼을 고쳐 다시 보면 풀릴 수 있는 범위 오류(이때만 ‘위 범위를 고친 뒤 …’ 를 붙인다 — 명단·이름을 못 읽은 것은 범위로 풀리지 않는다).
const TREASURER_RANGE_FIXABLE_V229157 = new Set(["form", "date", "date_order", "date_span", "event_name", "event_rows", "rows_incomplete", "too_many_people", "too_large"]);

// ── V22.9.158 완료 이력 ──
// 항목의 kind 는 설계 2.4 대로 이 기능의 이름표(콜론 없음 — 스위치·기본값 줄 키와 다르다)다.
const TREASURER_HISTORY_KIND_V229158 = "treasurer_v229157";
const TREASURER_HISTORY_SCHEMA_V229158 = 1;
// 이력 항목 하나의 상한(설계 2.5 — 50명·뺀 지출 100건·메모 160자·송금 49줄이 27.5 KB). 참여하지 않은 지출자까지 사람별 줄에 들어 넘을 수 있다 — 넘으면 저장하지 않는다.
const TREASURER_HISTORY_MAX_BYTES_V229158 = 32768;
// V22.9.158 (Codex 처음 검토 P2-4): 취소가 붙이는 칸(cancelled_by·cancelled_at)의 자리. 완료할 때 상한에서 이만큼 빼 두어 취소한 뒤에도 32 KB 안이다(취소는
// 크기로 거절하지 않는다). 사용자 id 는 이 화면이 다루는 가장 긴 꼴(160자 — 글자마다 UTF-8 3바이트로 셈, 운영 id 는 uuid 36자), 시각은 ISO 24자.
// status 는 completed → cancelled 로 글자 수가 같다.
const TREASURER_CANCEL_ROOM_V229158 = new TextEncoder().encode(`,"cancelled_by":${JSON.stringify("가".repeat(TREASURER_ID_MAX_V229157))},"cancelled_at":"2026-01-01T00:00:00.000Z"`).length;
const TREASURER_NOTE_MAX_V229158 = 160;
const TREASURER_HISTORY_SHOWN_V229158 = 10;
const TREASURER_OVERLAP_MAX_V229158 = 3;
// 미리 본 지문(설계 6.3)의 머리표와 계산식 표지 — 계산 규칙(treasurerModelV229157: 정해진 금액 먼저, 나누는 사람에게 BigInt 내림 + 맨 뒤가 끝전)을 바꾸면 표지도 바꾼다.
const TREASURER_DIGEST_HEAD_V229158 = "treasurer-v229157";
const TREASURER_FORMULA_V229158 = "fixed-first-floor-last-bigint-v229157";
// 완료·취소·지우기가 잠금 안에서 마지막에 쓰는 DB 호출(이력 쓰기 1 + 잠금 풀기 1) — 잠금을 잡은 작업이 처음부터 예약해 둔다(treasurerWithTailReserveV229158).
const TREASURER_COMPLETE_TAIL_CALLS_V229158 = 2;
// 완료 POST 의 잠금 밖 확인(세션 1·가계부 1·스위치 1 — 저장소가 결합 조회를 받는 보통 길), 잠금 잡기·가계부 확인(runtime/leases.js withSettingsRmwLease)과 잠금 안
// 읽기(스위치·역할·이력·지출·명단·별명) 호출 수 — treasurerCompleteCallsV229158(Codex 재검토 P2-d 부터 잠금 밖 몫도 정해진 수).
const TREASURER_COMPLETE_PRELOCK_CALLS_V229158 = 3;
const TREASURER_COMPLETE_LOCK_CALLS_V229158 = 2;
const TREASURER_COMPLETE_READ_CALLS_V229158 = 6;

const TREASURER_MESSAGES_V229158 = {
  complete_saved: "총무 정산을 완료로 저장했어요.",
  complete_changed: "화면을 연 뒤 지출 기록이나 참여자가 바뀌어 저장하지 않았어요. 다시 계산된 금액을 확인한 뒤 완료해 주세요.",
  complete_duplicate: "같은 조건의 총무 정산이 이미 완료돼 있어 다시 저장하지 않았어요.",
  complete_confirm: "‘금액을 확인했어요’를 체크해 주세요.",
  complete_busy: "다른 정산 저장이 진행 중이에요. 같은 단추를 반복해서 누르지 말고 잠시 뒤 이력을 확인해 주세요.",
  complete_member: "소유자·관리자가 완료할 수 있어요.",
  complete_manage: "총무 정산 완료는 소유자·관리자만 저장할 수 있어요.",
  complete_invalid: "고른 값을 읽지 못해 완료로 저장하지 않았어요. 화면을 새로 열어 주세요.",
  complete_unavailable: "이 범위의 기록이나 구성원 명단을 한 번에 다 확인하지 못해 완료로 저장하지 않았어요.",
  complete_too_large: "완료 기록이 너무 커서 저장하지 않았어요. 기간을 줄이거나 행사로 나눠 주세요.",
  complete_failed: "총무 정산을 저장하지 못했어요. 같은 단추를 반복하지 말고 잠시 뒤 이력을 확인해 주세요.",
  // V22.9.158 (Codex 처음 검토 P1-2·P2-3·P2-6·P2-2)
  complete_conflict: "정산 이력이 방금 바뀌어 저장하지 않았어요. 아래 이력을 확인한 뒤 다시 완료해 주세요.",
  complete_uncertain: "처리 결과를 확인하지 못했어요. 이력을 먼저 확인해 주세요.",
  complete_unrecognized: "정산 이력에 읽을 수 없는 항목이 있어 저장하지 않았어요. 이력은 그대로 두었어요.",
  complete_note: "완료하면 아래 총무 정산 이력과 정산 화면의 완료 이력에 남아요.",
  complete_hidden_error: "계산 오류를 고친 뒤 완료할 수 있어요.",
  complete_hidden_empty: "나눌 지출이 없어 완료할 수 없어요.",
  complete_hidden_unshown: "금액을 모두 보인 화면에서만 완료할 수 있어요.",
  complete_hidden_history: "총무 정산 이력을 읽지 못해 지금은 완료할 수 없어요. 화면을 새로 열어 주세요.",
  complete_hidden_budget: "이 범위는 한 번에 완료할 수 없어요. 기간을 줄여 다시 계산해 주세요.",
  // V22.9.158 (Codex 재검토 P2-d): 명단 몫만으로 넘는 가계부(결합 조회를 쓸 수 없어 구성원마다 사용자 줄을 묻는 곳) — 기간과 상관없다.
  complete_hidden_roster: "이 가계부는 구성원이 많아 한 번에 완료할 수 없어요.",
  history_cancelled: "총무 정산을 취소했어요.",
  history_deleted: "취소한 총무 정산을 지웠어요.",
  history_confirm: "단추 옆의 확인 칸을 체크한 뒤 눌러 주세요.",
  history_manage: "총무 정산 이력은 소유자·관리자만 취소하거나 지울 수 있어요.",
  history_invalid: "요청을 읽지 못해 이력을 바꾸지 않았어요. 화면을 새로 열어 주세요.",
  history_missing: "그 총무 정산을 이력에서 찾지 못했어요. 화면을 새로 열어 주세요.",
  history_month: "달 정산 이력은 여기서 취소하거나 지울 수 없어요.",
  history_cancel_state: "이미 취소한 총무 정산이에요.",
  history_delete_state: "완료 상태인 총무 정산은 먼저 취소한 뒤 지울 수 있어요.",
  history_busy: "다른 정산 저장이 진행 중이에요. 같은 단추를 반복해서 누르지 말고 잠시 뒤 이력을 확인해 주세요.",
  history_failed: "이력을 바꾸지 못했어요. 같은 단추를 반복하지 말고 잠시 뒤 이력을 확인해 주세요.",
  // V22.9.158 (Codex 처음 검토 P1-2·P2-3·P2-6)
  history_conflict: "정산 이력이 방금 바뀌어 바꾸지 않았어요. 아래 이력을 확인한 뒤 다시 눌러 주세요.",
  history_uncertain: "처리 결과를 확인하지 못했어요. 이력을 먼저 확인해 주세요.",
  history_unrecognized: "정산 이력에 읽을 수 없는 항목이 있어 바꾸지 않았어요. 이력은 그대로 두었어요.",
  history_unreadable: "총무 정산 이력을 읽지 못했어요. 화면을 새로 열어 주세요.",
  history_empty: "완료한 총무 정산이 아직 없어요.",
  // V22.9.158 (Codex 처음 검토 P2-5): 최근 10건 뒤의 총무 정산도 아래 접힌 칸에서 같은 단추로 닿는다.
  history_hint: "취소한 정산만 지울 수 있어요.",
};
// 돌아온 화면의 알림(msg = 알림, err = 오류) — 주소의 코드 → 위 문장.
const TREASURER_FLASH_OK_V229158 = new Set(["complete_saved", "complete_duplicate", "history_cancelled", "history_deleted"]);
const TREASURER_FLASH_ERR_V229158 = new Set([
  "complete_changed", "complete_confirm", "complete_busy", "complete_manage", "complete_invalid", "complete_unavailable", "complete_too_large", "complete_failed",
  "complete_conflict", "complete_uncertain", "complete_unrecognized",
  "history_confirm", "history_manage", "history_invalid", "history_missing", "history_month", "history_cancel_state", "history_delete_state", "history_busy", "history_failed",
  "history_conflict", "history_uncertain", "history_unrecognized",
]);

function treasurerSwitchKeyV229157(householdId = "") {
  return `${TREASURER_SWITCH_PREFIX_V229157}${String(householdId || "").trim()}`.slice(0, 180);
}

function treasurerDefaultsKeyV229157(householdId = "") {
  return `${TREASURER_DEFAULTS_PREFIX_V229157}${String(householdId || "").trim()}`.slice(0, 180);
}

function treasurerByteLengthV229157(text = "") {
  return new TextEncoder().encode(String(text)).length;
}

// V22.9.157 (Codex 재검토 R2-11): 화면에 내보내는 id(참여자 체크·몫·규칙 칸, 행사 지출 체크)와 받는 id 가 같은 판정 하나다. 지금 정산 화면처럼 저장된 id 를
// 그대로 쓰되(점·@ 등도 받는다 — 예전에는 영문·숫자·_·- 만 받아 화면이 내보낸 점 든 id 를 제출하면 ‘없는 사람’ 이었다) 1~160자, 앞뒤 공백 없음, 제어 글자·
// 줄 나눔(U+2028·U+2029)·짝 없는 서로게이트 없음일 때만. 받을 수 없는 id 는 고를 칸을 만들지 않고 기본 포함 규칙대로 둔다(운영 id 는 uuid).
function treasurerIdAcceptableV229157(id) {
  if (typeof id !== "string" || !id.length || id.length > TREASURER_ID_MAX_V229157 || id !== id.trim()) return false;
  for (let i = 0; i < id.length; i += 1) {
    const code = id.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x2028 || code === 0x2029) return false;
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = id.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}

// V22.9.157 (Codex 처음 검토 6번): 예전에는 자릿수만 보고 Date.parse 를 그대로 써서 없는 날(2027-02-31 → 3월 3일)·없는 시각이 보정돼 켜짐으로 읽혔다.
// 이제 Date.UTC 로 만든 시각의 연·월·일·시·분·초(·밀리초)가 적힌 값과 모두 같을 때만 그 시각이다(아니면 NaN — 부르는 쪽이 꺼짐으로 본다).
function treasurerIsoMsV229157(value) {
  const match = typeof value === "string" ? TREASURER_ISO_UTC_RE_V229157.exec(value) : null;
  if (!match) return NaN;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
  const milli = match[7] ? Number(match[7].padEnd(3, "0")) : 0;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second, milli);
  const at = new Date(ms);
  const exact = Number.isFinite(ms) && at.getUTCFullYear() === year && at.getUTCMonth() === month - 1 && at.getUTCDate() === day
    && at.getUTCHours() === hour && at.getUTCMinutes() === minute && at.getUTCSeconds() === second && at.getUTCMilliseconds() === milli;
  return exact ? ms : NaN;
}

// 스위치 줄 값 → { on, exists, valid, expired, row }. 켜짐은 v === 1 · on === true(불리언) · until 이 없거나(칸 자체가 없음) 지금보다 뒤인 UTC ISO 시각일 때뿐이다.
function treasurerSwitchFromValueV229157(value, nowMs = qaFixedNowMs()) {
  const text = typeof value === "string" ? value : value === null || value === undefined ? "" : JSON.stringify(value);
  if (!text) return { on: false, exists: false, valid: true, expired: false, row: null };
  const broken = { on: false, exists: true, valid: false, expired: false, row: null };
  if (treasurerByteLengthV229157(text) > TREASURER_SWITCH_MAX_BYTES_V229157) return broken;
  let row;
  try { row = JSON.parse(text); } catch (_) { return broken; }
  if (!row || typeof row !== "object" || Array.isArray(row) || row.v !== 1 || typeof row.on !== "boolean") return broken;
  if (Object.hasOwn(row, "until")) {
    const until = treasurerIsoMsV229157(row.until);
    if (!Number.isFinite(until)) return { ...broken, row };
    if (until <= nowMs) return { on: false, exists: true, valid: true, expired: true, row };
  }
  return { on: row.on === true, exists: true, valid: true, expired: false, row };
}

// 스위치를 판단하는 곳은 모두 이 함수다(정산 화면의 카드·총무 화면의 문·기본값 POST 의 잠금 안 확인·관리 상세의 상태 칸·관리 POST).
// strict 가 아니면 읽기 실패 = 꺼짐(readable: false), strict 면 실패를 던진다(쓰기 전 확인 — 못 읽으면 쓰지 않는다).
async function treasurerStateV229157(env, householdId = "", { strict = false } = {}) {
  const hid = String(householdId || "").trim();
  if (!hid) return { on: false, readable: true, exists: false, valid: true, expired: false, row: null };
  let value;
  try {
    value = await getSettingValueStrict(env, treasurerSwitchKeyV229157(hid));
  } catch (err) {
    if (strict) throw err;
    return { on: false, readable: false, exists: false, valid: false, expired: false, row: null };
  }
  return { ...treasurerSwitchFromValueV229157(value), readable: true };
}

async function treasurerEnabledV229157(env, householdId = "") {
  return (await treasurerStateV229157(env, householdId)).on === true;
}

// V22.9.157 (Codex 처음 검토 1번): 지금 정산 화면(features/settlement-ops-pages.js handleSettlementSummaryPage)은 이미 읽던 정산 이력 줄
// (settlement_history:<가계부>)과 스위치 줄을 key=in.(…) 한 번으로 함께 읽는다 — 꺼진 가계부의 정산 화면은 DB 호출 수가 바탕(이 판 전)과 같다. 예전에는
// 스위치를 따로 한 번 더 읽어, 바탕이 요청당 몫(50)을 마지막 호출까지 쓰는 화면(7월 지출 44,001건)이 500 이 되고, 나간 지출자 4,000명의 이름 조회가
// 몫이 모자라 모두 ‘이전 구성원 N’ 이 됐다. 읽기는 이미 쓰는 여러 줄 읽기(my/supporters.js fetchSettingValuesByKeysV22995 — 메뉴 화면도 쓴다)다.
// 이력은 바탕의 읽기(getSettingValue — 실패하면 빈 글, 줄이 없거나 값이 비면 빈 글)와 같은 뜻이고, 스위치는 같은 응답에서 판단한다(읽지 못함 = 꺼짐).
// V22.9.173: 정산 화면이 함께 쓰는 줄(extraKeys — 정산 완료 표시)도 이 한 번에 읽어 extra(키 → 값)로 돌려준다. 읽지 못하면 extra 가 null 이다(‘표시 없음’ 과
// 가려야 이미 정산한 기록을 다시 계산에 넣지 않는다). 이력·스위치는 예전처럼 못 읽으면 빈 값·꺼짐이다.
async function treasurerSettlementSettingsV229157(env, householdId = "", historyKey = "", extraKeys = []) {
  const hid = String(householdId || "").trim();
  const history = String(historyKey || "");
  const switchKey = treasurerSwitchKeyV229157(hid);
  let failed = false;
  const values = await fetchSettingValuesByKeysV22995(env, [history, switchKey, ...extraKeys], { onFailure: () => { failed = true; } });
  return { historyValue: values.get(history) || "", treasurerOn: Boolean(hid) && treasurerSwitchFromValueV229157(values.get(switchKey)).on === true, extra: failed ? null : new Map(extraKeys.map((key) => [key, values.get(key) || ""])) };
}

// 관리 화면이 쓰는 줄 값(켜기·끄기 모두 줄을 남긴다 — 끈 때도 ‘마지막으로 끈 때’ 가 보이게).
function treasurerSwitchValueV229157(on, at = new Date().toISOString()) {
  return JSON.stringify({ v: 1, on: on === true, source: "admin", by: "admin", at: String(at) });
}

// ── 값 읽기(꼴이 정확히 맞을 때만 — 잘라 고쳐 읽지 않는다) ──
// 몫: 0.1~1000, 소수 첫째 자리까지 → 10분의 1 단위 정수(1.5 → 15). 아니면 null.
function treasurerWeightTenthsV229157(text) {
  const match = /^(\d{1,4})(?:\.(\d))?$/.exec(String(text ?? "").trim());
  if (!match) return null;
  const tenths = Number(match[1]) * 10 + Number(match[2] || 0);
  return tenths >= 1 && tenths <= 10000 ? tenths : null;
}

function treasurerTenthsTextV229157(tenths = 10) {
  const value = Math.round(Number(tenths) || 0);
  return value % 10 === 0 ? String(value / 10) : `${Math.floor(value / 10)}.${value % 10}`;
}

// 정해진 금액: 숫자만(쉼표는 세 자리마다만), 0~10억 원. ‘만·원·소수’ 는 받지 않는다. 아니면 null.
function treasurerFixedAmountV229157(text) {
  const value = String(text ?? "").trim();
  if (!/^\d{1,10}$/.test(value) && !/^\d{1,3}(?:,\d{3})+$/.test(value)) return null;
  const amount = Number(value.replaceAll(",", ""));
  return Number.isSafeInteger(amount) && amount <= TREASURER_FIXED_MAX_V229157 ? amount : null;
}

function treasurerEventNameV229157(text) {
  const value = String(text ?? "").trim();
  const chars = [...value];
  // 제어 글자·줄 나눔(U+2028·U+2029 포함)은 받지 않는다.
  const bad = chars.some((ch) => { const code = ch.codePointAt(0); return code < 0x20 || code === 0x7f || code === 0x2028 || code === 0x2029; });
  if (!chars.length || chars.length > TREASURER_EVENT_NAME_MAX_V229157 || bad) return null;
  return value;
}

function treasurerDayMsV229157(ymd = "") {
  return Date.parse(`${ymd}T00:00:00Z`);
}

function treasurerNextDayV229157(ymd = "") {
  return new Date(treasurerDayMsV229157(ymd) + 86400000).toISOString().slice(0, 10);
}

function treasurerMonthEndV229157(month = "") {
  const [year, mon] = String(month).split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(year, mon, 0)).getUTCDate()).padStart(2, "0")}`;
}

// ── 계산 ──
// rows: 이 단위의 지출 행(행사면 고른 행만). order: 후보 순서(사용자 id). participants: 참여자(순서는 order 로 다시 놓는다).
// rules: 사용자 id → { t: "share", tenths } | { t: "fixed", amount } | { t: "exempt" } (없으면 나누기·몫 1). basis: "equal"(모두 몫 1) | "share".
// 돌려주는 값의 people·transfers 는 사용자 id 로 적는다(이름은 그리는 쪽이 붙인다). 오류면 { error: { code, … } } 이고 사람별 금액이 없다.
function treasurerModelV229157({ rows = [], order = [], participants = [], basis = "equal", rules = null } = {}) {
  const mode = basis === "share" ? "share" : "equal";
  const ruleOf = (id) => (rules && Object.hasOwn(rules, id) && rules[id]) || { t: "share", tenths: 10 };
  const paidBy = Object.create(null);
  const payers = [];
  let total = 0;
  let unknownPaid = 0;
  let itemCount = 0;
  for (const row of safeArray(rows)) {
    if (!row || row.type === "income") continue;
    const amount = Math.round(Number(row.amount || 0));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const uid = String(row.user_id || "").trim();
    if (!uid) { unknownPaid += amount; continue; }
    total += amount;
    itemCount += 1;
    if (!(uid in paidBy)) { paidBy[uid] = 0; payers.push(uid); }
    paidBy[uid] += amount;
  }
  const ids = [];
  const seen = new Set();
  for (const raw of safeArray(order)) {
    const id = String(raw ?? "").trim();
    if (id && !seen.has(id)) { seen.add(id); ids.push(id); }
  }
  for (const id of payers) if (!seen.has(id)) { seen.add(id); ids.push(id); }
  const chosen = new Set(safeArray(participants).map((id) => String(id ?? "").trim()));
  const joined = ids.filter((id) => chosen.has(id));
  const joinedSet = new Set(joined);
  const head = { basis: mode, total, unknownPaid, itemCount, participantCount: joined.length };
  if (!joined.length) return { ...head, error: { code: "no_participants" } };
  if (joined.length > TREASURER_MAX_PARTICIPANTS_V229157) return { ...head, error: { code: "too_many_participants", count: joined.length } };
  let fixedTotal = 0;
  for (const id of joined) {
    const rule = ruleOf(id);
    if (rule.t === "fixed") fixedTotal += Math.round(Number(rule.amount) || 0);
  }
  if (fixedTotal > total) return { ...head, fixedTotal, error: { code: "fixed_over", fixed: fixedTotal, total } };
  const rest = total - fixedTotal;
  const sharers = joined.filter((id) => ruleOf(id).t === "share");
  if (!sharers.length && rest > 0) return { ...head, fixedTotal, rest, error: { code: "no_sharers", rest } };
  const units = sharers.map((id) => BigInt(mode === "equal" ? 10 : ruleOf(id).tenths));
  const unitTotal = units.reduce((sum, unit) => sum + unit, 0n);
  const restBig = BigInt(rest);
  const shareOf = Object.create(null);
  const detailOf = Object.create(null);
  let allocated = 0n;
  sharers.forEach((id, index) => {
    const product = restBig * units[index];
    const floor = unitTotal > 0n ? product / unitTotal : 0n;
    const value = index === sharers.length - 1 ? restBig - allocated : floor;
    allocated += value;
    shareOf[id] = Number(value);
    detailOf[id] = { floor: Number(floor), extra: Number(value - floor), exact: unitTotal > 0n ? product % unitTotal === 0n : true, units: Number(units[index]) };
  });
  const people = ids.filter((id) => joinedSet.has(id) || id in paidBy).map((id) => {
    const paid = paidBy[id] || 0;
    if (!joinedSet.has(id)) return { user_id: id, paid, share: 0, balance: paid, rule: "absent", tenths: null, amount: null, detail: null };
    const rule = ruleOf(id);
    const share = rule.t === "fixed" ? Math.round(Number(rule.amount) || 0) : rule.t === "exempt" ? 0 : shareOf[id];
    return {
      user_id: id, paid, share, balance: paid - share, rule: rule.t === "fixed" || rule.t === "exempt" ? rule.t : "share",
      tenths: rule.t === "fixed" || rule.t === "exempt" ? null : mode === "equal" ? 10 : rule.tenths,
      amount: rule.t === "fixed" ? share : null, detail: detailOf[id] || null,
    };
  }).sort((a, b) => b.paid - a.paid);
  const shareSum = people.reduce((sum, person) => sum + person.share, 0);
  if (shareSum !== total) throw new Error("treasurer_share_sum_mismatch");
  // 송금: 지금 정산(buildSettlementModel)과 같은 짝짓기 — 받을·보낼 사람을 남은 금액이 큰 순(같으면 위 목록 순서)으로 놓고 큰 쪽끼리 맞춘다.
  const creditors = people.filter((p) => p.balance > 0).map((p) => ({ id: p.user_id, remain: p.balance })).sort((a, b) => b.remain - a.remain);
  const debtors = people.filter((p) => p.balance < 0).map((p) => ({ id: p.user_id, remain: -p.balance })).sort((a, b) => b.remain - a.remain);
  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].remain, creditors[j].remain);
    if (amount > 0) transfers.push({ from: debtors[i].id, to: creditors[j].id, amount: Math.round(amount) });
    debtors[i].remain -= amount;
    creditors[j].remain -= amount;
    if (debtors[i].remain <= 0) i++;
    if (creditors[j].remain <= 0) j++;
  }
  return { ...head, fixedTotal, rest, sharerCount: sharers.length, unitTotal: Number(unitTotal), people, transfers, absent: people.filter((p) => p.rule === "absent") };
}

// 사람마다 계산 근거 한 줄(서버가 정수로 만든 값만 쓴다).
function treasurerReasonV229157(person = {}, model = {}) {
  const won = (value) => `${numberWithCommas(value)}원`;
  if (person.rule === "absent") return `참여 안 함 — 낸 ${won(person.paid)}을 돌려받음`;
  if (person.rule === "exempt") return "면제";
  if (person.rule === "fixed") return `정해진 금액 ${won(person.amount)}`;
  const detail = person.detail || { floor: person.share, extra: 0, exact: true, units: 10 };
  const pool = model.fixedTotal > 0 ? `남은 돈 ${won(model.rest)}(${won(model.total)} − 정해진 금액 ${won(model.fixedTotal)})` : won(model.rest);
  const head = model.basis === "share"
    ? `${pool} × ${treasurerTenthsTextV229157(detail.units)}/${treasurerTenthsTextV229157(model.unitTotal)}몫 = ${won(detail.floor)}`
    : `${pool} ÷ ${numberWithCommas(model.sharerCount)}명 = ${won(detail.floor)}`;
  return `${head}${detail.exact ? "" : "(원 아래 버림)"}${detail.extra > 0 ? ` + 끝전 ${won(detail.extra)}(나누는 사람 가운데 맨 뒤)` : ""}`;
}

function treasurerModelErrorTextV229157(error = {}) {
  const won = (value) => `${numberWithCommas(value)}원`;
  if (error.code === "too_many_participants") return `한 정산의 참여자는 ${TREASURER_MAX_PARTICIPANTS_V229157}명까지예요(지금 ${numberWithCommas(error.count)}명).`;
  if (error.code === "fixed_over") return `정해진 금액의 합(${won(error.fixed)})이 나눌 지출(${won(error.total)})보다 많아요. 정해진 금액을 줄이거나 지출을 더 고르세요.`;
  if (error.code === "no_sharers") return `정해진 금액과 면제를 빼고 남은 ${won(error.rest)}을 나눌 사람이 없어요. 한 명 이상을 ‘나누기’로 두세요.`;
  if (error.code === "amount") return `‘${String(error.value ?? "").slice(0, 20)}’은 금액으로 읽지 못했어요. 숫자만 적어 주세요(예: 10000).`;
  return TREASURER_MESSAGES_V229157[error.code] || TREASURER_MESSAGES_V229157.form;
}

// ── 후보·기본값 ──
// 후보 순서(표 순서이자 끝전의 ‘맨 뒤’ 기준) — 지금 정산의 참여자 순서와 같게: ① 기본 참여자(구성원 명단 순서 — settlementBaseParticipant)
// ② 이 범위 지출자 가운데 ①에 없는 사람(기록 순서, 역할과 상관없이 — 나간 사람·조회 전용·승인 대기·차단도 지금 정산처럼 넣는다) ③ 지출을 내지 않은 조회 전용(명단 순서).
// 지출을 내지 않은 승인 대기·차단은 후보가 아니다. base = ①, payers = ②까지의 지출자.
function treasurerCandidatesV229157(members = [], rows = []) {
  const order = [];
  const seen = new Set();
  const add = (raw) => {
    const id = String(raw ?? "").trim();
    if (id && !seen.has(id)) { seen.add(id); order.push(id); }
  };
  const base = new Set();
  for (const member of safeArray(members)) {
    if (!settlementBaseParticipant(member)) continue;
    add(member.user_id);
    base.add(String(member.user_id).trim());
  }
  const payers = new Set();
  for (const row of safeArray(rows)) {
    if (!row || row.type === "income") continue;
    const amount = Math.round(Number(row.amount || 0));
    const uid = String(row.user_id || "").trim();
    if (!Number.isFinite(amount) || amount <= 0 || !uid) continue;
    payers.add(uid);
    add(uid);
  }
  for (const member of safeArray(members)) if (member?.user_id && String(member.role || "").toLowerCase() === "viewer") add(member.user_id);
  return { order, base, payers };
}

// 기본값 줄 값 → { exclude:Set, include:Set, basis, weights(id → 10분의 1 단위) } 또는 null(없음). 꼴이 틀리면 { invalid: true }(기본값 없음으로 보고 알린다).
function treasurerDefaultsFromValueV229157(value) {
  const text = typeof value === "string" ? value : value === null || value === undefined ? "" : JSON.stringify(value);
  if (!text) return null;
  if (treasurerByteLengthV229157(text) > TREASURER_DEFAULTS_MAX_BYTES_V229157) return { invalid: true };
  let row;
  try { row = JSON.parse(text); } catch (_) { return { invalid: true }; }
  if (!row || typeof row !== "object" || Array.isArray(row) || row.v !== 1) return { invalid: true };
  const excludeList = row.exclude === undefined ? [] : row.exclude;
  const includeList = row.include === undefined ? [] : row.include;
  const weightMap = row.weights === undefined ? {} : row.weights;
  if (!Array.isArray(excludeList) || excludeList.length > TREASURER_DEFAULTS_MAX_EXCLUDE_V229157) return { invalid: true };
  if (!Array.isArray(includeList) || includeList.length > TREASURER_MAX_PARTICIPANTS_V229157) return { invalid: true };
  if (!weightMap || typeof weightMap !== "object" || Array.isArray(weightMap)) return { invalid: true };
  if (row.basis !== undefined && row.basis !== "equal" && row.basis !== "share") return { invalid: true };
  const idSet = (list) => {
    const set = new Set();
    for (const id of list) {
      if (!treasurerIdAcceptableV229157(id)) return null;
      set.add(id);
    }
    return set;
  };
  const exclude = idSet(excludeList);
  const include = idSet(includeList);
  if (!exclude || !include) return { invalid: true };
  const weights = Object.create(null);
  const weightEntries = Object.entries(weightMap);
  if (weightEntries.length > TREASURER_MAX_PARTICIPANTS_V229157) return { invalid: true };
  for (const [id, raw] of weightEntries) {
    const tenths = typeof raw === "string" ? treasurerWeightTenthsV229157(raw) : null;
    if (!treasurerIdAcceptableV229157(id) || tenths === null) return { invalid: true };
    weights[id] = tenths;
  }
  return { exclude, include, basis: row.basis === "share" ? "share" : "equal", weights };
}

// 처음 고른 참여자 = (기본 참여자 ∪ 이 범위 지출자 − exclude) ∪ (include 가운데 후보), 후보 순서. 기본값이 없으면 지금 정산의 참여자와 같은 사람들이다.
function treasurerDefaultPeopleV229157(order = [], base = new Set(), payers = new Set(), defaults = null) {
  return safeArray(order).filter((id) => ((base.has(id) || payers.has(id)) && !defaults?.exclude?.has(id)) || Boolean(defaults?.include?.has(id)));
}

// ── 주소 읽기 ──
// unit(month|period|event)·month·start·end·event 와 set=1(계산 폼으로 보냄 — 없으면 기본값을 쓴다)·basis·p(참여자, 여러 번)·w_<id>(몫)·r_<id>(share|fixed|exempt)·
// f_<id>(정해진 금액)·e(행사에 넣을 기록, 여러 번 — 체크된 것만 오므로 ‘넣을’ 기록을 싣는다. 설계의 x(뺀 기록)는 스크립트 없이 보낼 수 없어 바꿨다)·
// cv(폼을 그릴 때의 명단 지문 — 기본값 저장만 쓴다)·defaults(기본값 POST 의 save|clear).
// 날짜·이름은 꼴이 맞을 때만 받는다. 오류의 scope: range = 범위를 못 읽음(기록을 읽지 않는다), set = 고른 값을 못 읽음(범위는 그대로 보인다).
// 사람 id 를 후보와 대조하는 일은 후보를 안 뒤(아래 treasurerPeopleV229157)에 한다.
// V22.9.157 (Codex 처음 검토 7·12·14번): 화면 GET 과 기본값 POST 가 이 판독기 하나를 쓴다(POST 는 폼을 treasurerFormParamsV229157 로 옮긴 뒤). 한 값만 오는
// 칸(TREASURER_RANGE_KEYS·SINGLE_KEYS·w_·r_·f_)이 두 번 오면 오류다 — 예전에는 GET 이 마지막 값, POST 가 첫 값을 써서 저장 직후 화면(몫 3)과 새로 연 화면
// (몫 2)이 달랐다. 칸 수는 세면서 상한을 넘는 그 자리에서 멈춘다(예전에는 모두 배열로 옮긴 뒤 셌다). 날짜 두 칸이 모두 비었으면(달 화면의 범위 폼은 날짜를
// 비워 보낸다) 고른 단위의 처음 날짜로 연다 — 달 화면에서 ‘행사’ 로 바꾸면 이달 1일~오늘이 아니라 행사의 처음 날짜(오늘)다. 직접 넣은 날짜는 그대로 쓴다.
function treasurerAskV229157(params, { month = "", today = "" } = {}) {
  const ask = { unit: "month", month, start: "", end: "", event: "", eventText: "", set: false, hold: false, reset: false, basis: "", people: [], weights: Object.create(null), rules: Object.create(null), amounts: Object.create(null), included: [], ids: new Set(), rosterDigest: "", action: "", error: null };
  const fail = (scope, code) => {
    ask.error = { scope, code };
    return ask;
  };
  const entries = [];
  for (const entry of params) {
    entries.push(entry);
    if (entries.length > TREASURER_MAX_PARAMS_V229157) return fail("range", "form");
  }
  // 범위 칸이 두 번 오면 범위를 못 읽은 것(기록을 읽지 않는다). 고른 값 칸이 두 번 오면 범위는 그대로 읽어 보이고 고른 값 오류로 끝낸다(기본값 POST 의 동작도
  // 읽지 않는다 — 저장·지우기 모두 거절).
  const seen = new Set();
  let setDuplicate = false;
  for (const [key] of entries) {
    const range = TREASURER_RANGE_KEYS_V229157.has(key);
    if (!range && !TREASURER_SINGLE_KEYS_V229157.has(key) && !/^[wrf]_/.test(key)) continue;
    if (seen.has(key)) {
      if (range) return fail("range", "form");
      setDuplicate = true;
    }
    seen.add(key);
  }
  ask.set = params.get("set") === "1";
  // hold=1: 기본값 POST 가 고른 조건을 주소에 다 싣지 못했을 때의 돌아갈 주소(금액·송금표 없이 다시 고르라는 안내만). reset=1: 계산 폼의 ‘모두 빼고 다시
  // 고르기’ 단추(같은 폼의 단위·날짜·행사 지출은 그대로, 참여자·규칙만 비운다 — Codex 재검토 R2-12).
  ask.hold = params.get("hold") === "1";
  ask.reset = params.get("reset") === "1";
  ask.action = setDuplicate ? "" : String(params.get("defaults") ?? "");
  const digest = String(params.get("cv") ?? "");
  ask.rosterDigest = /^[0-9a-f]{16}$/.test(digest) ? digest : "";
  const unit = params.get("unit");
  if (unit !== null && !["month", "period", "event"].includes(unit)) return fail("range", "form");
  ask.unit = unit || "month";
  ask.eventText = String(params.get("event") ?? "").slice(0, 200);
  if (ask.unit !== "month") {
    const startRaw = String(params.get("start") ?? "").trim();
    const endRaw = String(params.get("end") ?? "").trim();
    if (!startRaw && !endRaw && !ask.set) {
      const current = month === String(today).slice(0, 7);
      ask.start = ask.unit === "period" ? `${month}-01` : current ? today : `${month}-01`;
      ask.end = ask.unit === "period" ? (current ? today : treasurerMonthEndV229157(month)) : ask.start;
    } else {
      ask.start = startRaw;
      ask.end = endRaw;
      if (!isValidTransactionDateString(ask.start) || !isValidTransactionDateString(ask.end)) return fail("range", "date");
      const span = (treasurerDayMsV229157(ask.end) - treasurerDayMsV229157(ask.start)) / 86400000;
      if (span < 0) return fail("range", "date_order");
      if (span + 1 > TREASURER_MAX_PERIOD_DAYS_V229157) return fail("range", "date_span");
    }
    if (ask.unit === "event") {
      const name = treasurerEventNameV229157(params.get("event"));
      if (name === null) return fail("range", "event_name");
      ask.event = name;
    }
  }
  if (setDuplicate) return fail("set", "form");
  if (!ask.set) return ask;
  const basis = params.get("basis");
  if (basis !== "equal" && basis !== "share") return fail("set", "form");
  ask.basis = basis;
  // V22.9.157 (Codex 재검토 R2-3): 값은 원본 전체에서 앞뒤 공백만 뗀 뒤 꼴·길이를 본다 — 자르지 않는다(예전에는 몫·금액을 먼저 64자로 잘라 ‘공백 64개 + 9’
  // 가 빈 몫(1)으로, ‘2 + 공백 + x’ 가 몫 2 로 읽혔다). 긴 값은 아래 꼴 확인에서 오류다. 화면에 다시 보일 글만 그리는 쪽이 따로 줄인다.
  // 사람·기록 id 도 앞뒤 공백을 뗀 뒤 화면이 내보내는 id 와 같은 판정(treasurerIdAcceptableV229157)으로 본다. 되풀이 판정은 Set 이다(CPU — 예전에는 칸마다
  // 배열 includes 로 1,198칸이면 비교 717,003번).
  const peopleSeen = new Set();
  const includedSeen = new Set();
  for (const [key, raw] of entries) {
    const text = String(raw ?? "");
    if (key === "p") {
      const id = text.trim();
      if (!treasurerIdAcceptableV229157(id)) return fail("set", "unknown_person");
      if (!peopleSeen.has(id)) { peopleSeen.add(id); ask.people.push(id); }
      ask.ids.add(id);
      continue;
    }
    if (key === "e") {
      const id = text.trim();
      if (!treasurerIdAcceptableV229157(id)) return fail("set", "form");
      if (!includedSeen.has(id)) { includedSeen.add(id); ask.included.push(id); }
      if (ask.included.length > TREASURER_MAX_EVENT_ROWS_V229157) return fail("set", "form");
      continue;
    }
    const field = /^([wrf])_([\s\S]+)$/.exec(key);
    if (!field) continue;
    const id = field[2];
    if (!treasurerIdAcceptableV229157(id)) return fail("set", "unknown_person");
    const value = text.trim();
    ask.ids.add(id);
    if (field[1] === "w") ask.weights[id] = value;
    else if (field[1] === "r") {
      if (!["share", "fixed", "exempt"].includes(value)) return fail("set", "form");
      ask.rules[id] = value;
    } else ask.amounts[id] = value;
  }
  return ask;
}

// 기본값 POST 의 폼 → 판독기가 읽는 칸 목록(글 값만, 상한 + 1칸에서 멈춘다 — 판독기가 상한 오류로 본다). 파일 칸이 있으면 null(고른 값 오류).
// 본문 크기는 라우터가 먼저 막는다(worker/router.js 의 boundedFormRequest — /import 밖의 POST 는 64 KB, 넘으면 413).
function treasurerFormParamsV229157(form) {
  const params = new URLSearchParams();
  let count = 0;
  for (const [key, value] of form) {
    if (typeof value !== "string") return null;
    params.append(key, value);
    count += 1;
    if (count > TREASURER_MAX_PARAMS_V229157) break;
  }
  return params;
}

// 범위만 담은 주소 칸(계산 폼의 숨은 칸·다시 여는 주소).
function treasurerRangeQueryV229157(householdId, ask) {
  const params = new URLSearchParams();
  params.set("household_id", householdId);
  params.set("unit", ask.unit);
  params.set("month", ask.month);
  if (ask.unit !== "month") { params.set("start", ask.start); params.set("end", ask.end); }
  if (ask.unit === "event") params.set("event", ask.event);
  return params;
}

// 고른 값 칸(set·basis·cv·p·w_·r_·f_·e). compact 면 같은 계산을 되살리는 데 쓰이지 않는 칸을 뺀다(Codex 재검토 R2-5) — 저장에 성공한 폼에만 쓴다(그때는
// id 가 모두 그 범위의 후보이고 고른 값을 읽었다). 빼는 칸: 고르지 않은 사람의 몫·규칙·금액 칸(계산에 들지 않는다), ‘나누기’(기본 규칙)인 규칙 칸, 정해진
// 금액이 아닌 사람의 금액 칸, ‘똑같이’ 이거나 ‘나누기’ 가 아닌 사람의 몫 칸·비었거나 1 인 몫 칸(기본 몫). 읽을 수 있는 몫은 같은 값의 짧은 꼴(0001.5 → 1.5)로
// 싣고, 읽지 못하는 몫·금액은 그대로 싣는다(되돌아간 화면이 같은 오류를 보인다). p·e 는 모두 싣는다.
function treasurerSetQueryV229157(range, ask, compact = false) {
  const query = new URLSearchParams(range);
  query.set("set", "1");
  query.set("basis", ask.basis);
  if (ask.rosterDigest) query.set("cv", ask.rosterDigest);
  for (const id of ask.people) query.append("p", id);
  const picked = new Set(ask.people);
  for (const [prefix, map] of [["w", ask.weights], ["r", ask.rules], ["f", ask.amounts]]) {
    for (const id of Object.keys(map)) {
      let value = map[id];
      if (compact) {
        const rule = ask.rules[id] || "share";
        if (!picked.has(id)) continue;
        if (prefix === "w") {
          if (ask.basis !== "share" || rule !== "share" || value === "") continue;
          const tenths = treasurerWeightTenthsV229157(value);
          if (tenths === 10) continue;
          if (tenths !== null) value = treasurerTenthsTextV229157(tenths);
        } else if (prefix === "r") {
          if (value === "share") continue;
        } else if (rule !== "fixed") continue;
      }
      query.set(`${prefix}_${id}`, value);
    }
  }
  for (const id of ask.included) query.append("e", id);
  return query;
}

// 기본값 POST 가 돌려보내는 주소: 판독기가 읽은 값(저장에 쓴 것과 같은 결과)으로 다시 만든다 — 범위 + (고른 값을 읽었으면) 고른 값 칸.
// 인코딩한 주소가 TREASURER_MAX_LOCATION_BYTES 를 넘으면 ① (저장 성공이면) 같은 계산을 되살리는 칸만 남긴 주소 ② 그래도 넘으면 범위 + hold=1(그 화면은
// 금액·송금표 없이 다시 고르라는 안내만 — 저장 전과 다른 계산을 보이지 않는다. Codex 재검토 R2-5: 예전에는 범위만 남겨 행사 지출을 모두 고른 다른 계산
// (9,900 → 59,900원)을 보였다). 고른 값을 읽지 못했거나 고른 값이 없는 폼은 범위만, 범위를 못 읽었으면 가계부·달만.
function treasurerBackLocationV229157(householdId, ask, month, extra = "", { compact = false } = {}) {
  const tail = extra ? `&${extra}` : "";
  const at = (query) => `/settlement-summary/treasurer?${query.toString()}${tail}`;
  const fits = (location) => treasurerByteLengthV229157(location) <= TREASURER_MAX_LOCATION_BYTES_V229157;
  const bare = `/settlement-summary/treasurer?household_id=${encodeURIComponent(householdId)}&month=${encodeURIComponent(month)}${tail}`;
  if (!ask || ask.error?.scope === "range") return bare;
  const range = treasurerRangeQueryV229157(householdId, ask);
  const rangeOnly = at(range);
  if (ask.error || !ask.set) return fits(rangeOnly) ? rangeOnly : bare;
  const full = at(treasurerSetQueryV229157(range, ask, false));
  if (fits(full)) return full;
  if (compact) {
    const short = at(treasurerSetQueryV229157(range, ask, true));
    if (fits(short)) return short;
  }
  const hold = new URLSearchParams(range);
  hold.set("hold", "1");
  return fits(at(hold)) ? at(hold) : bare;
}

// ── 화면 ──
// 지금 정산 화면(features/settlement-ops-pages.js handleSettlementSummaryPage)이 켜진 가계부에만 머리 아래에 넣는 카드. 꺼진 가계부는 빈 글이다(부르는 쪽).
function treasurerEntryCardV229157({ householdId = "", month = "" } = {}) {
  const href = `/settlement-summary/treasurer?household_id=${encodeURIComponent(householdId)}&month=${encodeURIComponent(month)}`;
  return `<section class="card"><h2>총무 정산</h2><p class="note">기간이나 행사로 묶고, 참여자·몫·정해진 금액·면제를 정해 나눕니다. 아래 정산 방식(동일·비율·인원수·품목별)은 그대로입니다.</p><p><a class="btn" href="${escapeHtml(href)}">총무 정산 열기</a></p></section>`;
}

const TREASURER_PAGE_STYLE_V229157 = `<style>*{box-sizing:border-box}body{margin:0;background:#f7f8fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1180px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:24px;padding:20px;margin:12px 0;box-shadow:0 12px 30px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0f766e));color:#fff}.hero p{color:#ccfbf1;line-height:1.6}.hero a{color:inherit}h2{font-size:18px;margin:0 0 10px}h3{font-size:15px;margin:14px 0 8px}.tsCols{display:grid;gap:0 16px}.tsCols>div{min-width:0}@media(min-width:960px){.tsCols{grid-template-columns:380px minmax(0,1fr);align-items:start}}.tsChoices{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px;border:0;padding:0}.tsChoices legend{font-weight:900;margin-bottom:8px;padding:0}.tsChoices label{display:inline-flex;align-items:center;gap:6px;min-height:40px;border:1px solid #e5e7eb;border-radius:999px;padding:6px 12px;background:#f8fafc}.tsField{display:grid;gap:6px;margin:10px 0}.tsField span{font-size:13px;font-weight:900;color:#475467}.tsDates{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}.tsDates .tsHint{grid-column:1/-1;margin:0;font-size:13px}input[type=text],input[type=date],input[type=month],input[type=number]{width:100%;min-width:0;height:44px;border:1px solid #d1d5db;border-radius:14px;background:#fff;padding:0 11px;font:inherit}.tsPeople{display:grid;gap:8px}.tsPerson{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border:1px solid #e5e7eb;border-radius:16px;padding:10px 12px}.tsPerson label{display:inline-flex;align-items:center;gap:8px}.tsPerson small,.tsMuted{color:#64748b}.tsWeight{display:inline-flex;align-items:center;gap:6px}.tsWeight input{width:96px}.tsMore{border:1px solid #e5e7eb;border-radius:16px;padding:10px 12px;margin:10px 0}.tsMore summary{cursor:pointer;font-weight:900;min-height:32px}.tsRule{border:1px solid #e5e7eb;border-radius:14px;padding:10px;margin:8px 0}.tsRule legend{font-weight:900;padding:0 4px}.tsRule label{display:inline-flex;align-items:center;gap:6px;margin:4px 10px 4px 0}.tsRule input[type=text]{width:140px;height:40px}.tsRows label{display:flex;gap:8px;align-items:flex-start;padding:6px 0;border-bottom:1px solid #f1f5f9}.tsMuted a{color:inherit;font-weight:900}.tsActions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.btn,button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border-radius:13px;padding:0 14px;text-decoration:none;border:0;background:#111827;color:#fff!important;font:inherit;font-weight:1000;cursor:pointer}.light{background:#eff6ff!important;color:#1e3a8a!important}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e8edf4;border-radius:19px;padding:15px}.metric span{display:block;color:#64748b;font-size:12px;font-weight:900}.metric b{display:block;font-size:21px;margin-top:4px}.tableWrap{overflow:auto;border:1px solid #e8edf4;border-radius:18px}table{width:100%;border-collapse:collapse;min-width:680px}td,th{border-bottom:1px solid #e8edf4;padding:10px;text-align:left;font-size:13px;vertical-align:top}.tsReason{color:#475467;font-size:12px;line-height:1.5}.plus{color:#166534;font-weight:700}.minus{color:#b91c1c;font-weight:700}.zero{color:#64748b;font-weight:1000}.note,.copy,.ok,.error{border-radius:16px;padding:12px;line-height:1.6;margin:8px 0}.note,.copy{background:#f8fafc;border:1px solid #e5e7eb;color:#475467;overflow-wrap:anywhere}.ok{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46}.error{background:#fef2f2;border:1px solid #fecaca;color:#991b1b}.tsRange:has(#tsUnitMonth:checked) :is(.tsDates,.tsEventName){display:none}.tsRange:has(#tsUnitPeriod:checked) :is(.tsMonth,.tsEventName){display:none}.tsRange:has(#tsUnitEvent:checked) .tsMonth{display:none}.tsSplit:has(#tsBasisEqual:checked) .tsWeight{display:none}.tsCheck{display:flex;align-items:center;gap:8px;margin:10px 0;font-weight:900}.tsCheck input,.tsHistoryAct input{width:20px;height:20px}.tsHistoryAct{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.tsHistoryAct label{display:inline-flex;align-items:center;gap:6px;font-size:13px}.tsHistoryAct button{min-height:36px}.tsHistory table{min-width:560px}html[data-ab-resolved-theme="dark"] :is(.tsPerson,.tsChoices label,.tsMore,.tsRule){background:var(--ab12-surface-raised,#1e2026);color:var(--ab12-text,#edeff3);border-color:var(--ab12-line,#3b475a)}html[data-ab-resolved-theme="dark"] :is(.tsReason,.tsMuted,.tsPerson small,.tsField span){color:var(--ab12-text-muted,#aeb6c8)}@media(max-width:760px){.wrap{padding:12px}.btn,button{width:100%}.hero h1{font-size:25px}}</style>`;

function treasurerRuleLabelV229157(person = {}, basis = "equal") {
  if (person.rule === "absent") return "참여 안 함";
  if (person.rule === "exempt") return "면제";
  if (person.rule === "fixed") return "정해진 금액";
  return basis === "share" ? `나누기 · 몫 ${treasurerTenthsTextV229157(person.tenths)}` : "나누기";
}

function treasurerRangeLabelV229157(ask = {}) {
  if (ask.unit === "month") return ask.month;
  const range = ask.start === ask.end ? ask.start : `${ask.start}~${ask.end}`;
  return ask.unit === "event" ? `${ask.event} (${range})` : range;
}

// V22.9.157 (Codex 재검토 R2-1·R2-2): 저장소 요청 하나로 읽기. 한 번의 GET(= SQL 문 하나 = 한 시점)에 Prefer: count=exact 를 싣고, 돌아온 범위
// (Content-Range)·건수 단위(Range-Unit)·적용된 셈(Preference-Applied)·상태를 data/households-members-rows.js 의 바뀜 표식(stableReadMarkV229153)과 같은
// 규칙으로 본다. total = 그 규칙을 모두 만족한 정확한 건수(아니면 null), complete = 받은 줄 수가 그 건수와 같음. 저장소가 줄을 잘랐거나(쪽 상한·max-rows)
// 건수를 주지 않았거나 추정 건수면 complete 가 아니다 — 부르는 쪽이 금액을 보이지 않는다. 쪽을 나눠 읽지 않으므로 읽는 사이의 쓰기가 섞이지 않는다
// (예전 여러 쪽 읽기는 건수가 같은 두 고침이 쪽 사이에 끼면 실제로 없던 합계 100,300원을 냈다).
async function treasurerOneReadV229157(env, path) {
  const parsed = new URL(String(path || ""), "https://postgrest.local");
  parsed.searchParams.set("limit", String(TREASURER_ONE_READ_ROWS_V229157));
  parsed.searchParams.delete("offset");
  const response = await supabase(env, `${parsed.pathname}${parsed.search}`, { method: "GET", analysisGetResponse: true, headers: { prefer: "count=exact" } });
  const data = response?.data;
  if (!Array.isArray(data)) throw new Error("PostgREST 목록 응답 형식이 올바르지 않습니다.");
  const meta = response.meta || {};
  const match = /^(?:(\d+)-(\d+)|\*)\/(\d+)$/.exec(String(meta.contentRange || ""));
  let total = match ? Number(match[3]) : null;
  if (total !== null && (!Number.isSafeInteger(total)
    || (data.length ? Number(match[1]) !== 0 || Number(match[2]) !== data.length - 1 : match[1] !== undefined)
    || data.length > total
    || (meta.rangeUnit && meta.rangeUnit !== "items")
    || (meta.preferenceApplied && /count=(?!exact\b)/i.test(meta.preferenceApplied))
    || ![200, 206].includes(meta.status))) total = null;
  return { rows: data, total, complete: total !== null && data.length === total };
}

// 이 범위의 지출 — 총무 화면과 기본값 POST 가 같게 쓴다. 조건·차례는 지금 정산·관리 화면의 기록 읽기(fetchAdminRowsRange)와 같고, 계산·화면에 쓰는 칸만
// 읽는다. 한 요청(treasurerOneReadV229157)으로 다 읽지 못하면 rows_incomplete(금액·송금표를 보이지 않는다). 행사는 정확한 건수가 100건을 넘으면 그 사실
// (event_rows)을 먼저 알린다. 달·기간·행사 모두 같은 규칙이다(예전 6,000건 상한·여러 쪽 일관성 읽기는 뺐다).
async function treasurerReadRowsV229157(env, hid, ask = {}) {
  const start = ask.unit === "month" ? `${ask.month}-01` : ask.start;
  const last = ask.unit === "month" ? treasurerMonthEndV229157(ask.month) : ask.end;
  const params = new URLSearchParams();
  params.set("select", "id,user_id,type,amount,category,memo,transaction_date,created_at");
  params.set("transaction_date", `gte.${start}`);
  params.append("transaction_date", `lt.${treasurerNextDayV229157(last)}`);
  params.set("household_id", `eq.${hid}`);
  params.set("type", "eq.expense");
  params.set("order", "transaction_date.desc,created_at.desc,id.desc");
  const read = await treasurerOneReadV229157(env, `/rest/v1/transactions?${params.toString()}`);
  if (ask.unit === "event" && read.total !== null && read.total > TREASURER_MAX_EVENT_ROWS_V229157) return { error: "event_rows" };
  if (!read.complete) return { error: "rows_incomplete" };
  return { rows: read.rows.filter((row) => row && row.type !== "income" && Math.round(Number(row.amount || 0)) > 0) };
}

// V22.9.157 (Codex 재검토 R2-2): 구성원 명단 — 한 요청(treasurerOneReadV229157)으로 읽어 complete 일 때만 쓴다. 1,000줄 넘는 명단(승인 대기 줄 포함)·저장소가
// 자른 명단은 불완전하다(예전에는 1,000줄에서 잘린 명단의 1,001째 지금 구성원이 지출이 없으면 후보에서 빠지고, 저장소가 100줄에서 자르면 지금 구성원이 ‘나간
// 구성원’ 으로 보였다). 줄 모양은 data/households-members-rows.js householdMemberEntriesV229154 와 같다(검사가 견준다) — 그 함수가 붙이는 숨은 값
// (정기 지출자 자격·저장된 별명)은 이 화면이 쓰지 않아 만들지 않는다(CPU). names 면 사용자 줄(이름)을 함께 읽고(같은 요청 — 외래키가 없는 곳이면 사용자 줄을
// 따로) 별명을 읽는다. 별명을 못 읽으면 namesFailed(이름이 다를 수 있어 송금표를 보이지 않는다). names 가 아니면(기본값 저장의 잠금 안) id·역할만 읽는다.
// V22.9.158: embedded = 명단을 사용자 줄과 한 요청으로 읽었는지(아니면 사용자 줄 조회가 더 든다 — 완료 호출 수 셈 treasurerCompleteCallsV229158).
async function treasurerRosterV229157(env, hid, { names = true } = {}) {
  const memberPath = `/rest/v1/household_members?household_id=eq.${encodeURIComponent(hid)}`;
  const order = "order=created_at.asc,user_id.asc";
  const embedKey = "household_members_users";
  const aliasRead = names
    ? getSettingValueStrict(env, memberAliasSettingsKey(hid)).then((value) => ({ aliases: normalizeMemberAliasMap(value) }), () => ({ failed: true }))
    : Promise.resolve({ aliases: Object.create(null) });
  let read = null;
  let embedded = false;
  try {
    if (names && AB_POSTGREST_EMBED_SUPPORT[embedKey] !== false) {
      try {
        read = await treasurerOneReadV229157(env, `${memberPath}&select=user_id,role,created_at,users(id,nickname,kakao_user_key,created_at)&${order}`);
        embedded = true;
      } catch (err) {
        if (!isPostgrestEmbedRejection(err)) throw err;
        AB_POSTGREST_EMBED_SUPPORT[embedKey] = false;
        rememberOpsEvent({ kind: "postgrest_embed_unavailable", severity: "warn", path: "/rest/v1/household_members", method: "GET", detail: `${embedKey}: ${safeError(err)}` });
      }
    }
    if (!read) read = await treasurerOneReadV229157(env, `${memberPath}&select=user_id,role,created_at&${order}`);
  } catch (err) {
    // V22.9.158 (Codex 재검토 P2-a): 명단 읽기가 실패해도 함께 보낸 별명 읽기가 끝난 뒤에 던진다(별명 읽기는 실패를 { failed } 로 바꿔 던지지 않는다).
    await aliasRead;
    throw err;
  }
  const { aliases = Object.create(null), failed = false } = await aliasRead;
  if (!read.complete) return { members: [], complete: false, namesFailed: failed, embedded };
  const rows = dedupeMemberRowsByKey(read.rows, "user_id");
  const userRows = !names ? [] : embedded
    ? rows.map((member) => member.users).filter((user) => user && user.id)
    : await fetchRowsByPlainIds(env, "users", rows.map((member) => member.user_id), "id,nickname,kakao_user_key,created_at", { settleAll: true });
  const usersById = new Map(safeArray(userRows).map((user) => [String(user.id || ""), user]));
  const members = rows.map((m) => {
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
    };
  });
  return { members, complete: true, namesFailed: failed, embedded };
}

// V22.9.157 (Codex 재검토 R2-10): 이 범위 지출자 가운데 (완전한) 명단에 없는 사람 = 나간 구성원의 이름. 지금 정산의 조회(fetchFormerSpenderMembers)와 같은
// 읽기이지만 실패를 빈 목록으로 바꾸지 않고 올린다 — 부르는 쪽이 ‘이름을 읽지 못했어요’ 로 알리고 송금표를 보이지 않는다(예전에는 503 이어도 송금표에
// ‘이전 구성원 1·2’ 가 나왔다). 사용자 줄이 정말 없거나 이름이 비면 그 사람은 ‘이전 구성원’ 이다(지금 정산과 같다).
async function treasurerFormerNamesV229157(env, rows = [], members = []) {
  const known = memberNameMap(members);
  const missing = [...new Set(safeArray(rows).map((t) => String(t?.user_id || "").trim()).filter((id) => id && !known[id]))];
  if (!missing.length) return [];
  // V22.9.158 (Codex 재검토 P2-a): 한 사람씩 묻는 조회가 하나 실패해도 나머지가 모두 끝난 뒤에 던진다(잠금 안 완료 POST 가 부른다).
  const users = await fetchRowsByPlainIds(env, "users", missing, "id,nickname", { settleAll: true });
  return safeArray(users)
    .filter((user) => user?.id && String(user.nickname || "").trim())
    .map((user) => ({ user_id: String(user.id), nickname: String(user.nickname).trim(), role: "left" }));
}

// 기본값의 ‘뺄 사람’ 을 정하는 지금 구성원(승인 대기·차단 밖).
function treasurerCurrentMembersV229157(members = []) {
  return safeArray(members).filter((m) => m?.user_id && !["pending", "blocked"].includes(String(m.role || "").toLowerCase()));
}

// 고른 참여자(후보 순서) — 계산(treasurerModelV229157 의 joined)과 기본값 저장이 같은 판정으로 50명 상한을 본다(Codex 재검토 R2-7).
function treasurerJoinedV229157(order = [], people = []) {
  const chosen = new Set(safeArray(people));
  return safeArray(order).filter((id) => chosen.has(id));
}

// V22.9.157 (Codex 처음 검토 11번): 명단 지문 — 지금 구성원 id 를 정렬해 이은 글의 SHA-256 앞 16자리. 계산 폼이 그릴 때의 지문(cv)을 싣고, 기본값 저장은 잠금
// 안에서 다시 읽은 명단의 지문과 같을 때만 쓴다. 다르면(폼을 연 사이 들어오거나 나간 사람) 저장하지 않고 범위만 다시 연다 — 새 사람은 그 화면에서 기본값대로
// 고른 채 보인다. 보인 후보 목록 전체를 폼에 싣는 방법은 [계산하기](GET) 주소가 후보 200명이면 Cloudflare 주소 상한(16 KB)을 넘어 쓰지 않았다.
async function treasurerRosterDigestV229157(members = []) {
  const ids = [...new Set(treasurerCurrentMembersV229157(members).map((m) => String(m.user_id).trim()))].sort();
  return (await sha256Hex(`treasurer-roster-v1\n${ids.join("\n")}`)).slice(0, 16);
}

// 이 요청에 남은 DB 호출 몫(router.js 가 요청마다 둔다 — 없으면 셀 수 없음).
function treasurerBudgetLeftV229157(env) {
  const budget = env?.__AB_DB_BUDGET;
  return budget ? Number(budget.limit || 50) - Math.max(0, Number(budget.reserved || 0)) - Number(budget.used || 0) : Infinity;
}

// V22.9.158 (Codex 처음 검토 P2-2): 사용자 줄 조회(data/households-members-rows.js fetchRowsByPlainIds)에 드는 호출 — 앞뒤 공백을 뗀 빈 것 아닌 id 를 한 번씩,
// 묶음 꼴(TREASURER_BULK_ID_RE_V229157)은 100명에 한 번, 그 밖의 꼴은 한 명에 한 번.
function treasurerLookupCallsV229158(ids = []) {
  const clean = [...new Set(safeArray(ids).map((id) => String(id || "").trim()).filter(Boolean))];
  const bulk = clean.filter((id) => TREASURER_BULK_ID_RE_V229157.test(id)).length;
  return Math.ceil(bulk / 100) + (clean.length - bulk);
}

// V22.9.158 (Codex 처음 검토 P2-2): 완료 POST 한 번의 DB 호출 수(설계 6.2 차례) — 잠금 밖 확인 3(세션·가계부·스위치), 잠금 잡기·가계부 확인 2, 잠금 안
// 읽기 6(스위치·역할·이력·지출·명단·별명 — 명단을 사용자 줄과 함께 읽지 못하는 곳이면 그 사용자 줄 조회가 더), 나간 지출자 이름 조회, 이력 쓰기·잠금 풀기 2.
// 총무 화면 GET(폼을 보일지)과 완료 POST(이름을 찾기 전)가 이 함수 하나로 센다 — 몫(treasurerCompleteLimitV229158)을 넘으면 GET 은 폼 대신 까닭 한 줄,
// POST 는 ‘확인하지 못함’ 으로 거절한다.
// V22.9.158 (Codex 재검토 P2-d): 실제로 쓴 호출 수가 아니라 정해진 식(고정 몫 + 명단 조회 수 + 이름 조회 수)으로 센다 — 예전에는 잠금 밖 확인의 몫을 그 요청이
// 실제로 쓴 수로 재어, 화면 GET 에서만 생긴 조회 재시도가 다음 POST 의 예상 비용에 섞여 저장할 수 있는 폼을 숨겼다. 완료 POST 의 실제 몫은 그 POST 의 남은 몫
// 확인(treasurerBudgetLeftV229157)과 끝 몫 예약(treasurerWithTailReserveV229158)이 지킨다.
function treasurerCompleteCallsV229158({ embedded = true, memberIds = [], unnamedIds = [] } = {}) {
  return TREASURER_COMPLETE_PRELOCK_CALLS_V229158 + TREASURER_COMPLETE_LOCK_CALLS_V229158 + TREASURER_COMPLETE_READ_CALLS_V229158
    + (embedded ? 0 : treasurerLookupCallsV229158(memberIds)) + treasurerLookupCallsV229158(unnamedIds) + TREASURER_COMPLETE_TAIL_CALLS_V229158;
}

function treasurerCompleteLimitV229158(env) {
  const budget = env?.__AB_DB_BUDGET;
  return budget ? Number(budget.limit || 50) : Infinity;
}

// V22.9.158 (Codex 처음 검토 P2-1): 잠금을 잡은 작업이 처음부터 끝 몫(이력 쓰기 1 + 잠금 풀기 1)을 요청의 DB 호출 몫에 실제로 예약한다(runtime/leases.js
// withSettingsRmwLease 의 reserveRelease 와 같은 꼴). 그 뒤의 모든 읽기(명단 대체 조회·나간 지출자 이름·조회 재시도)는 남은 몫을 넘으면 보내기 전에 막힌다
// (supabase_subrequest_budget_before_dispatch — 부르는 쪽이 ‘확인하지 못함’ 으로 거절). 쓰기 직전에 spendWrite() 로 쓰기 몫을, 작업이 끝날 때(finally) 남은 몫(잠금
// 풀기)을 돌려준다 — 감싼 잠금 함수가 그 몫으로 잠금을 푼다. 예산 객체가 없으면 아무것도 하지 않는다.
async function treasurerWithTailReserveV229158(env, task) {
  const budget = env?.__AB_DB_BUDGET;
  if (!budget) return task({ spendWrite() {} });
  let held = TREASURER_COMPLETE_TAIL_CALLS_V229158;
  budget.reserved = Math.max(0, Number(budget.reserved || 0)) + held;
  const giveBack = (count) => {
    const back = Math.min(count, held);
    held -= back;
    budget.reserved = Math.max(0, Number(budget.reserved || 0) - back);
  };
  try {
    return await task({ spendWrite: () => giveBack(1) });
  } finally {
    giveBack(held);
  }
}

// 기본값 줄의 새 값 — 명단(잠금 안에서 다시 읽은 것)과 판독기가 읽은 고른 값으로 만든다. 고른 지금 구성원이 없으면(빈 선택·나간 지출자만) ‘모두 빼기’ 로
// 저장하지 않는다(Codex 처음 검토 7번). 참여자 50명 상한은 부르는 쪽이 계산과 같은 판정(treasurerJoinedV229157 — 나간 지출자까지 센 전체 선택)으로 먼저
// 본다(Codex 재검토 R2-7 — 예전에는 여기서 지금 구성원만 세어 계산이 거절한 51명 선택을 저장했다). 받을 수 없는 꼴의 id(treasurerIdAcceptableV229157)는
// 담지 않는다 — 그런 사람은 고를 칸이 없고 늘 기본 포함 규칙대로다.
function treasurerDefaultsValueV229157(members = [], ask = {}, userId = "") {
  const picked = new Set(safeArray(ask.people));
  const current = treasurerCurrentMembersV229157(members);
  const currentIds = [...new Set(current.map((m) => String(m.user_id).trim()))].filter(treasurerIdAcceptableV229157);
  const viewers = new Set(current.filter((m) => String(m.role || "").toLowerCase() === "viewer").map((m) => String(m.user_id).trim()));
  const chosen = currentIds.filter((id) => picked.has(id));
  if (!chosen.length) return { error: "none" };
  const exclude = currentIds.filter((id) => !picked.has(id));
  const include = currentIds.filter((id) => viewers.has(id) && picked.has(id));
  const weights = Object.create(null);
  if (ask.basis === "share") {
    for (const id of chosen) {
      const raw = ask.weights?.[id];
      if (raw === undefined || String(raw).trim() === "") continue;
      const tenths = treasurerWeightTenthsV229157(raw);
      if (tenths === null) return { error: "invalid" };
      if (tenths !== 10) weights[id] = treasurerTenthsTextV229157(tenths);
    }
  }
  if (exclude.length > TREASURER_DEFAULTS_MAX_EXCLUDE_V229157) return { error: "too_large" };
  const value = JSON.stringify({ v: 1, exclude, include, basis: ask.basis === "share" ? "share" : "equal", weights, saved_by: userId, saved_at: new Date().toISOString() });
  if (treasurerByteLengthV229157(value) > TREASURER_DEFAULTS_MAX_BYTES_V229157) return { error: "too_large" };
  return { value };
}

// ── V22.9.158 고른 값·지문·완료 이력 ──
// 화면 GET 과 완료 POST 가 같은 고른 값(나누는 법·참여자·몫·규칙·행사에 넣을 지출)을 만든다 — 157 화면 GET 의 계산 앞부분을 그대로 옮겼다(완료가 화면과 다른
// 규칙으로 다시 계산하지 않게). useSet = 계산 폼으로 보낸 값을 쓴다(아니면 기본값 줄 defaultsRead — { value } | { failed }). 기본값 알림은 notices 로 돌려준다.
// 받을 수 없는 꼴의 id(고를 칸이 없다 — R2-11)는 늘 기본 포함 규칙(기본 참여자·이 범위 지출자)대로 ‘나누기’·몫 1 이다.
function treasurerSelectionV229158({ ask, order = [], base = new Set(), payers = new Set(), roleOf = new Map(), expenseRows = [], useSet = false, defaultsRead = null, inputError: initialError = null } = {}) {
  const notices = [];
  const orderSet = new Set(order);
  const defaultIncluded = (id) => base.has(id) || payers.has(id);
  let basis = "equal";
  let people = [];
  const weightTenths = Object.create(null);
  const rules = Object.create(null);
  let inputError = initialError;
  if (useSet) {
    basis = ask.basis || "equal";
    const reset = ask.reset && !ask.error;
    const asked = new Set(ask.people);
    people = order.filter((id) => (treasurerIdAcceptableV229157(id) ? !reset && asked.has(id) : defaultIncluded(id)));
    if (!reset && !inputError && [...ask.ids].some((id) => !orderSet.has(id))) inputError = { scope: "set", code: "unknown_person" };
    for (const id of people) {
      if (reset || !treasurerIdAcceptableV229157(id)) {
        weightTenths[id] = 10;
        rules[id] = { t: "share", tenths: 10 };
        continue;
      }
      const choice = ask.rules[id] || "share";
      const rawWeight = ask.weights[id];
      const parsedWeight = rawWeight === undefined || String(rawWeight).trim() === "" ? 10 : treasurerWeightTenthsV229157(rawWeight);
      weightTenths[id] = parsedWeight ?? 10;
      if (choice === "exempt") rules[id] = { t: "exempt" };
      else if (choice === "fixed") {
        const raw = String(ask.amounts[id] ?? "").trim();
        const amount = treasurerFixedAmountV229157(raw);
        if (amount === null && !inputError) inputError = raw ? { scope: "set", code: "amount", value: raw } : { scope: "set", code: "amount_empty" };
        rules[id] = { t: "fixed", amount: amount ?? 0, text: raw };
      } else {
        // ‘똑같이’ 면 몫 칸은 숨겨진 채 오므로 읽지 않는다(꼴이 틀려도 오류가 아니다).
        if (basis === "share" && parsedWeight === null && !inputError) inputError = { scope: "set", code: "weight" };
        rules[id] = { t: "share", tenths: basis === "share" ? parsedWeight ?? 10 : 10 };
      }
    }
  } else {
    const defaults = !defaultsRead || defaultsRead.failed ? null : treasurerDefaultsFromValueV229157(defaultsRead.value);
    if (defaultsRead?.failed || defaults?.invalid) notices.push(TREASURER_MESSAGES_V229157.defaults_unreadable);
    const usable = defaults && !defaults.invalid ? defaults : null;
    basis = usable?.basis || "equal";
    people = treasurerDefaultPeopleV229157(order, base, payers, usable);
    if (usable) {
      const known = new Set([...roleOf.keys(), ...order]);
      const gone = new Set([...usable.exclude, ...usable.include, ...Object.keys(usable.weights)].filter((id) => !known.has(id)));
      if (gone.size) notices.push(`기본값의 ${numberWithCommas(gone.size)}명은 지금 구성원이 아니어서 뺐어요.`);
    }
    const joined = new Set(people);
    for (const id of order) {
      const tenths = usable && Object.hasOwn(usable.weights, id) ? usable.weights[id] : 10;
      weightTenths[id] = tenths;
      if (joined.has(id)) rules[id] = { t: "share", tenths: basis === "share" ? tenths : 10 };
    }
  }
  // 행사: 계산 폼으로 보냈으면 고른 기록(e)과 고를 칸이 없는 기록(받을 수 없는 꼴의 id — 늘 넣는다), 처음 열면 그 기간의 지출 모두.
  const pickedRows = ask.unit === "event" && useSet ? new Set(ask.included) : null;
  const calcRows = pickedRows ? safeArray(expenseRows).filter((row) => pickedRows.has(String(row.id)) || !treasurerIdAcceptableV229157(String(row.id))) : safeArray(expenseRows);
  return { basis, people, weightTenths, rules, inputError, calcRows, notices };
}

// 고른 범위의 첫날·끝날(달 = 그 달 1일~말일).
function treasurerSpanV229158(ask = {}) {
  return ask.unit === "month" ? { start: `${ask.month}-01`, end: treasurerMonthEndV229157(ask.month) } : { start: String(ask.start || ""), end: String(ask.end || "") };
}

// 행사에서 뺀 기록 — 그 범위 행 가운데 계산에 넣지 않은 것(범위 행과의 교집합만, 설계 6.3). 달·기간은 늘 빈 목록이다.
function treasurerExcludedRowsV229158(ask = {}, expenseRows = [], calcRows = []) {
  if (ask.unit !== "event") return [];
  const counted = new Set(safeArray(calcRows).map((row) => String(row.id)));
  return [...new Set(safeArray(expenseRows).map((row) => String(row.id)).filter((id) => !counted.has(id)))].sort();
}

// 미리 본 지문(설계 6.3): 머리표 · 단위·기간·이름·방식 · 참여자(후보 순서) · 규칙·몫 · 뺀 기록 · 계산에 넣은 행(id·금액·지출자·날짜) · 후보(id·역할) · 계산식
// 표지. 화면을 그린 때와 완료할 때 하나라도 다르면 완료하지 않는다. 지금 정산 지문(settlementPreviewDigest — ["YYYY-MM","equal",…)과 꼴이 겹치지 않는다.
async function treasurerPreviewDigestV229158({ ask = {}, order = [], roleOf = new Map(), people = [], rules = null, basis = "equal", calcRows = [], expenseRows = [] } = {}) {
  const span = treasurerSpanV229158(ask);
  const mode = basis === "share" ? "share" : "equal";
  const joined = treasurerJoinedV229157(order, people);
  const ruleOf = (id) => (rules && Object.hasOwn(rules, id) && rules[id]) || { t: "share", tenths: 10 };
  const rowKeys = safeArray(calcRows).map((row) => [String(row.id), Math.round(Number(row.amount || 0)), String(row.user_id || "").trim(), String(row.transaction_date || "").slice(0, 10)])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const canonical = JSON.stringify([
    TREASURER_DIGEST_HEAD_V229158,
    ask.unit, span.start, span.end, ask.unit === "event" ? String(ask.event || "") : "", mode,
    joined,
    joined.map((id) => {
      const rule = ruleOf(id);
      if (rule.t === "fixed") return [id, "fixed", Math.round(Number(rule.amount) || 0)];
      if (rule.t === "exempt") return [id, "exempt"];
      return [id, "share", mode === "share" ? Number(rule.tenths) || 10 : 10];
    }),
    treasurerExcludedRowsV229158(ask, expenseRows, calcRows),
    rowKeys,
    safeArray(order).map((id) => [id, roleOf.get(id) || ""]),
    TREASURER_FORMULA_V229158,
  ]);
  return (await sha256Hex(canonical)).slice(0, 32);
}

// 완료 폼의 숨은 칸 — 이 화면의 계산을 그대로 되살리는 계산 주소 칸(범위 + set·basis·cv·p·w_·r_·f_·e). 기본값으로 연 화면도 고른 값으로 적는다(완료 POST 는
// 계산 폼과 같은 판독기로 읽는다). 받을 수 없는 꼴의 id 는 칸이 없다(늘 기본 포함 규칙대로라 다시 읽어도 같다).
function treasurerCompletionQueryV229158(householdId, ask, { people = [], rules = null, basis = "equal", calcRows = [], rosterDigest = "" } = {}) {
  const mode = basis === "share" ? "share" : "equal";
  const shown = {
    basis: mode, rosterDigest, people: safeArray(people).filter(treasurerIdAcceptableV229157),
    weights: Object.create(null), rules: Object.create(null), amounts: Object.create(null),
    included: ask.unit === "event" ? safeArray(calcRows).map((row) => String(row.id)).filter(treasurerIdAcceptableV229157) : [],
  };
  for (const id of shown.people) {
    const rule = (rules && Object.hasOwn(rules, id) && rules[id]) || { t: "share", tenths: 10 };
    if (rule.t === "fixed") {
      shown.rules[id] = "fixed";
      shown.amounts[id] = String(Math.round(Number(rule.amount) || 0));
    } else if (rule.t === "exempt") shown.rules[id] = "exempt";
    else if (mode === "share") shown.weights[id] = treasurerTenthsTextV229157(rule.tenths);
  }
  return treasurerSetQueryV229157(treasurerRangeQueryV229157(householdId, ask), shown, false);
}

function treasurerHistoryItemV229158(item) {
  return Boolean(item) && typeof item === "object" && item.kind === TREASURER_HISTORY_KIND_V229158;
}

// V22.9.158 (Codex 처음 검토 P1-3): 취소·지우기의 대상, 이력 칸의 단추 있는 줄, 겹침 알림·중복 판정에 드는 총무 항목 — 아래를 모두 만족해야 한다. 총무 표지만
// 보던 예전 판정은 month 칸이 붙은 손상 항목(환불 잠금 settlementMonthCompleted 는 month 만 본다)을 취소·지우기로 다뤄 그 달의 잠금을 풀 수 있었다.
// 이 판정에 들지 않는 총무 표지 항목은 이력 칸·지금 정산 이력 표에 단추 없이 보이고, 겹침 알림·중복 판정에 쓰지 않는다.
// V22.9.158 (Codex 재검토 P2-g): id 는 이력 칸의 단추와 같은 검사(treasurerIdAcceptableV229157 — 앞뒤 공백·제어 글자·짝 없는 대리 글자·160자 넘음 = 아님)를
// 지나야 한다. 예전에는 id " " 인 완료 항목이 같은 지문의 새 완료를 막는데도 단추가 없어 취소할 수 없었다(이제 알아볼 수 없는 원소 — 총무 쓰기를 하지 않는다).
function treasurerHistoryStrictV229158(item) {
  return treasurerHistoryItemV229158(item) && !Array.isArray(item) && !Object.prototype.hasOwnProperty.call(item, "month")
    && item.treasurer_schema === TREASURER_HISTORY_SCHEMA_V229158 && item.mode === "treasurer"
    && (item.status === "completed" || item.status === "cancelled") && treasurerIdAcceptableV229157(item.id);
}

// V22.9.158 (Codex 처음 검토 P2-6): 총무 완료·취소·지우기가 알아보는 이력 원소 — 지금 달 정산 항목(객체 + validMonth 에 맞는 month 글), 완료 달 표식,
// 위 판정의 총무 항목. 그 밖의 원소(null·숫자·글·배열·다른 객체)가 하나라도 있으면 쓰지 않는다 — 예전에는 그런 원소가 30건 보관 자리를 차지해 정상 항목이 잘렸다.
// V22.9.158 (Codex 재검토 P2-g): 완료 달 표식도 유효한 month 글이 있어야 한다 — 30건 정리(settlementHistoryForSave)는 그런 표식만 남기므로, 예전에는 month 없는
// 표식이 쓰기 전 검사를 지난 뒤 31번째 저장에서 사라졌다.
function treasurerHistoryRecognizedV229158(item) {
  if (treasurerHistoryStrictV229158(item)) return true;
  // 지금 달 정산 항목과 완료 달 표식(kind settlement_month_completed) 모두 이 줄로 본다 — 유효한 month 글이 있는 객체.
  return Boolean(item) && typeof item === "object" && !Array.isArray(item) && typeof item.month === "string" && Boolean(validMonth(item.month));
}

// V22.9.158 (Codex 처음 검토 P2-3): 잠금 안 작업의 실패 갈래(완료·취소/지우기 공통 — 앞말 complete_/history_ 는 부르는 쪽이 붙인다). writing = 이력 쓰기를
// 보낸 뒤(그 쓰기의 결과를 모를 때만 ‘결과 모름’ — 잠금 잡기 RPC 의 결과 모름은 이력을 쓰지 않은 것이다).
function treasurerFailureCodeV229158(err, { writing = false, budgetCode = "failed" } = {}) {
  if (/settings_rmw_busy/.test(safeError(err))) return "busy";
  if (String(err?.code || "") === "supabase_subrequest_budget_before_dispatch") return budgetCode;
  if (isSettingsVersionConflictV229158(err)) return "conflict";
  if (writing && settlementHistoryWriteUncertainV229158(err)) return "uncertain";
  return "failed";
}

// 저장된 총무 항목의 범위 — 꼴이 틀리면 null(그 항목은 겹침 알림에 쓰지 않고 이름 칸을 비운다).
function treasurerEntryRangeV229158(item) {
  if (!treasurerHistoryItemV229158(item)) return null;
  const start = String(item.period?.start || "");
  const end = String(item.period?.end || "");
  if (!isValidTransactionDateString(start) || !isValidTransactionDateString(end) || start > end) return null;
  const unit = ["month", "period", "event"].includes(item.unit) ? item.unit : "period";
  return { unit, start, end, name: unit === "event" ? String(item.event_name || "").slice(0, 80) : "" };
}

// 기간 글: 같은 해면 ‘11/01~11/15’(하루면 ‘11/14’), 해가 다르면 날짜 전체.
function treasurerPeriodTextV229158(start = "", end = "") {
  const short = (ymd) => `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;
  if (start.slice(0, 4) !== end.slice(0, 4)) return `${start}~${end}`;
  return start === end ? short(start) : `${short(start)}~${short(end)}`;
}

// 이름(설계 3.3): 행사 = 행사 이름, 달 = ‘2026-11’, 기간 = ‘11/01~11/15’.
function treasurerEntryNameV229158(range) {
  if (!range) return "";
  if (range.unit === "event") return range.name;
  return range.unit === "month" ? range.start.slice(0, 7) : treasurerPeriodTextV229158(range.start, range.end);
}

// 지금 정산 화면 이력 표의 대상 월 칸(설계 3.3): 기간, 행사면 ‘이름 · 기간’.
function treasurerHistoryTargetV229158(item) {
  const range = treasurerEntryRangeV229158(item);
  if (!range) return "";
  return range.unit === "event" ? `${range.name} · ${treasurerPeriodTextV229158(range.start, range.end)}` : treasurerEntryNameV229158(range);
}

// 지금 정산 화면(settlement-ops-pages.js renderSettlementHistory)의 총무 항목 한 줄 — 칸은 지금 줄과 같다(완료일·대상 월·방식·총 지출·부담액·메모).
// 단추는 없다(취소·지우기는 총무 화면에서만 — 꺼진 가계부에서도 줄로 보인다). day = 부르는 쪽이 지금 줄과 같은 규칙으로 만든 한국 날짜.
function treasurerSettlementHistoryRowV229158(item = {}, day = "") {
  const shares = Array.isArray(item.shares) && item.shares.length
    ? item.shares.map((share) => `${escapeHtml(share?.name || "구성원")} ${numberWithCommas(share?.share)}원`).join(" · ")
    : "-";
  return `<tr><td>${escapeHtml(day)}</td><td>${escapeHtml(treasurerHistoryTargetV229158(item))}</td><td>${escapeHtml(item.status === "cancelled" ? "총무 정산(취소)" : "총무 정산")}</td><td>${numberWithCommas(item.total_expense)}원</td><td>${shares}</td><td>${escapeHtml(item.note || "-")}</td></tr>`;
}

// 화면 GET 의 정산 이력 읽기(완료 POST 는 잠금 안에서 따로 엄격히 읽는다). 못 읽거나 꼴이 틀리면 { failed } — 이력 칸은 그 사실만 알리고 완료 폼을 숨긴다.
// V22.9.158 (Codex 재검토 P2-f): 완료 POST 와 같은 엄격한 읽기(readSettlementHistoryV229158 — 응답이 줄 배열이 아니거나 줄의 꼴이 틀리면 던진다)를 쓴다. 예전
// 읽기(getSettingValueStrict)는 HTTP 200 의 깨진 본문을 ‘줄 없음’ 으로 보아, 이력이 있는 가계부에 ‘아직 없어요’ 와 완료 폼을 함께 보였다(‘결과를 확인하지
// 못했어요 — 이력을 먼저 확인’ 을 따라온 사람이 반영 여부를 잘못 볼 수 있었다). 호출 수는 같다(읽기 1).
async function treasurerHistoryReadV229158(env, hid) {
  try {
    const read = await readSettlementHistoryV229158(env, settlementHistoryKey(hid));
    return { list: parseJsonArraySettingStrict(read.value, "settlement_history_json_invalid").filter((item) => item && typeof item === "object") };
  } catch (_) {
    return { failed: true };
  }
}

// 겹치는 완료 정산 알림(설계 3.3 — 막지 않는다, 3개까지): 고른 기간과 날이 겹치는 완료한 달 정산(완료 달 표식 포함, 달 순)과 기간이 겹치는 완료한 다른 총무
// 정산(최근 순 — V22.9.158 Codex 처음 검토 P1-3 부터 엄격한 판정 treasurerHistoryStrictV229158 의 항목만). 지금 화면과 지문이 같은 총무 항목(방금 완료한 이 정산)은
// ‘다른’ 정산이 아니라 뺀다.
function treasurerOverlapTextV229158(list = [], ask = {}, ownDigest = "") {
  const span = treasurerSpanV229158(ask);
  if (!isValidTransactionDateString(span.start) || !isValidTransactionDateString(span.end)) return "";
  const months = new Set();
  for (const item of safeArray(list)) {
    if (!item || typeof item !== "object" || treasurerHistoryItemV229158(item)) continue;
    const month = validMonth(item.month);
    if (!month || (item.status !== undefined && item.status !== "completed")) continue;
    if (`${month}-01` <= span.end && treasurerMonthEndV229157(month) >= span.start) months.add(month);
  }
  const parts = [...months].sort().map((month) => `${month} 정산`);
  for (const item of [...safeArray(list)].reverse()) {
    if (!treasurerHistoryStrictV229158(item) || item.status !== "completed" || (ownDigest && item.rows_digest === ownDigest)) continue;
    const range = treasurerEntryRangeV229158(item);
    if (!range || range.start > span.end || range.end < span.start) continue;
    parts.push(range.unit === "event" ? `총무 정산 ‘${range.name}’(${treasurerPeriodTextV229158(range.start, range.end)})` : `총무 정산(${treasurerEntryNameV229158(range)})`);
  }
  const shown = parts.slice(0, TREASURER_OVERLAP_MAX_V229158);
  return shown.length ? `이 기간과 겹치는 완료 정산이 있어요: ${shown.join(", ")}.` : "";
}

// 완료 이력 항목(설계 2.4) — month 칸을 두지 않는다. 사람별·송금 줄은 지금 항목과 같은 칸 이름(이름은 저장할 때의 이름)에 rule·weight 를 더한다.
function treasurerHistoryEntryV229158({ ask = {}, model = {}, order = [], people = [], rules = null, calcRows = [], expenseRows = [], nameOf = () => "구성원", digest = "", note = "", userId = "" } = {}) {
  const span = treasurerSpanV229158(ask);
  const joined = treasurerJoinedV229157(order, people);
  const ruleOf = (id) => (rules && Object.hasOwn(rules, id) && rules[id]) || { t: "share", tenths: 10 };
  const ruleConditions = Object.create(null);
  const weightConditions = Object.create(null);
  for (const id of joined) {
    const rule = ruleOf(id);
    if (rule.t === "fixed") ruleConditions[id] = { t: "fixed", amount: Math.round(Number(rule.amount) || 0) };
    else if (rule.t === "exempt") ruleConditions[id] = { t: "exempt" };
    else if (model.basis === "share" && Number(rule.tenths) !== 10) weightConditions[id] = treasurerTenthsTextV229157(rule.tenths);
  }
  return {
    id: crypto.randomUUID(),
    kind: TREASURER_HISTORY_KIND_V229158,
    treasurer_schema: TREASURER_HISTORY_SCHEMA_V229158,
    mode: "treasurer",
    unit: ask.unit,
    period: { start: span.start, end: span.end },
    event_name: ask.unit === "event" ? String(ask.event || "") : "",
    basis: model.basis,
    conditions: { participants: joined, rules: ruleConditions, weights: weightConditions, excluded_rows: treasurerExcludedRowsV229158(ask, expenseRows, calcRows) },
    row_count: model.itemCount,
    total_expense: model.total,
    fixed_total: model.fixedTotal,
    unknown_paid: model.unknownPaid,
    participant_count: model.participantCount,
    shares: safeArray(model.people).map((p) => ({ user_id: p.user_id, name: nameOf(p.user_id), paid: p.paid, share: p.share, balance: p.balance, rule: p.rule, weight: p.rule === "share" ? treasurerTenthsTextV229157(p.tenths) : null })),
    transfers: safeArray(model.transfers).map((t) => ({ from: nameOf(t.from), to: nameOf(t.to), amount: t.amount })),
    rows_digest: digest,
    note,
    completed_by: userId,
    completed_at: new Date().toISOString(),
    status: "completed",
  };
}

// 메모: 앞뒤 공백을 떼고 UTF-16 160 단위까지 — 브라우저 maxlength="160" 과 같은 단위(V22.9.158 Codex 처음 검토 P2-7 — 예전에는 글자 단위라 BMP 밖 글자가
// 섞이면 브라우저보다 길게 남았다). 대리 쌍은 가르지 않는다: 160번째 단위가 쌍의 앞 반이면 그 글자를 뺀다.
function treasurerNoteV229158(text = "") {
  const trimmed = String(text).trim();
  if (trimmed.length <= TREASURER_NOTE_MAX_V229158) return trimmed;
  let end = TREASURER_NOTE_MAX_V229158;
  const last = trimmed.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return trimmed.slice(0, end);
}

// 폼에서 한 번만 오는 칸(되풀이 = null — 부르는 쪽이 고른 값 오류로 본다).
function treasurerSingleV229158(params, key) {
  const all = params.getAll(key);
  return all.length > 1 ? null : String(all[0] ?? "");
}

function treasurerFlashV229158(msg = "", err = "") {
  const pick = (code, allowed) => {
    const key = String(code || "").replace(/^treasurer_/, "");
    return String(code || "").startsWith("treasurer_") && allowed.has(key) ? TREASURER_MESSAGES_V229158[key] : "";
  };
  return { ok: pick(msg, TREASURER_FLASH_OK_V229158), error: pick(err, TREASURER_FLASH_ERR_V229158) };
}

// 결과 아래 완료 칸(설계 3.3). 소유자·관리자에게만 폼 — 금액을 보이지 않았거나(범위·명단·hold) 계산 오류·나눌 지출 0원·이력을 못 읽은 화면은 폼 대신 까닭 한 줄.
function treasurerCompleteCardV229158(view = {}, reason = "") {
  const M = TREASURER_MESSAGES_V229158;
  const card = (body) => `<section class="card abV5SectionCard tsComplete"><h2>총무 정산 완료</h2>${body}</section>`;
  if (!view.canManage) return card(`<p class="tsMuted">${escapeHtml(M.complete_member)}</p>`);
  if (reason || !view.completion) return card(`<p class="tsMuted">${escapeHtml(reason || M.complete_hidden_unshown)}</p>`);
  const hidden = [...view.completion.query].map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}"/>`).join("");
  return card(`<form class="tsCompleteForm" method="post" action="/my/settlement/treasurer-complete">${hidden}<input type="hidden" name="preview_digest" value="${escapeHtml(view.completion.digest)}"/>`
    + `<label class="tsField"><span>메모</span><input type="text" name="note" maxlength="${TREASURER_NOTE_MAX_V229158}" placeholder="예: 11월 MT 정산 완료"/></label>`
    + `<label class="tsCheck"><input type="checkbox" name="confirmed" value="yes" required/> 금액을 확인했어요</label>`
    + `<div class="tsActions"><button type="submit">총무 정산 완료로 저장</button></div><p class="tsMuted">${escapeHtml(M.complete_note)}</p></form>`);
}

// 총무 정산 이력(설계 3.3 — 화면 아래). 이력을 읽지 않은 화면(범위를 못 읽은 화면)은 그리지 않는다.
// V22.9.158 (Codex 처음 검토 P2-5): 최근 10건은 표로, 그 앞 것은 아래 접힌 칸(기본 <details> — 같은 줄·같은 단추)에 모두 둔다. 예전에는 10건에서 잘라 11번째
// 총무 정산이 새 완료를 중복으로 막는데도 화면에서 취소할 수 없었다(이력은 30건으로 잘리므로 총무 항목은 많아야 30건). 중복으로 돌아온 화면에서 그 항목이 접힌
// 칸에 있으면 칸을 펼친다(view.openOlder). 단추는 엄격한 판정(treasurerHistoryStrictV229158)의 항목에만 — 다른 총무 표지 항목은 단추 없이 보인다.
function treasurerHistoryCardV229158(view = {}) {
  const M = TREASURER_MESSAGES_V229158;
  const history = view.history;
  if (!history) return "";
  const head = `<section class="card abV5SectionCard tsHistory"><h2>총무 정산 이력</h2>`;
  if (history.failed) return `${head}<p class="tsMuted">${escapeHtml(M.history_unreadable)}</p></section>`;
  const items = safeArray(history.list).filter(treasurerHistoryItemV229158).reverse();
  if (!items.length) return `${head}<p class="tsMuted">${escapeHtml(M.history_empty)}</p></section>`;
  const rangeHidden = view.canManage ? [...treasurerRangeQueryV229157(view.hid, view.ask)].map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}"/>`).join("") : "";
  const act = (item) => {
    const id = typeof item.id === "string" ? item.id : "";
    if (!view.canManage || !treasurerHistoryStrictV229158(item) || !treasurerIdAcceptableV229157(id)) return "";
    const [action, label] = item.status === "completed" ? ["cancel", "취소"] : ["delete", "지우기"];
    return `<form class="tsHistoryAct" method="post" action="/my/settlement/treasurer-history">${rangeHidden}<input type="hidden" name="entry" value="${escapeHtml(id)}"/><input type="hidden" name="action" value="${action}"/><label><input type="checkbox" name="confirmed" value="yes" required/> ${label} 확인</label><button type="submit" class="light">${label}</button></form>`;
  };
  const rowOf = (item) => {
    const range = treasurerEntryRangeV229158(item);
    const name = treasurerEntryNameV229158(range) || "-";
    const when = range && range.unit === "event" ? ` <small class="tsMuted">${escapeHtml(treasurerPeriodTextV229158(range.start, range.end))}</small>` : "";
    const state = item.status === "cancelled" ? "취소됨" : item.status === "completed" ? "완료" : "-";
    return `<tr><td data-label="완료일">${escapeHtml(settlementCompletedDayKst(item.completed_at))}</td><td data-label="이름">${escapeHtml(name)}${when}</td><td data-label="총 지출">${numberWithCommas(item.total_expense)}원</td><td data-label="참여자">${numberWithCommas(item.participant_count)}명</td><td data-label="상태">${state}</td>${view.canManage ? `<td data-label="바꾸기">${act(item)}</td>` : ""}</tr>`;
  };
  const table = (list) => `<div class="tableWrap abStackWrap"><table class="abStackTable"><thead><tr><th>완료일</th><th>이름</th><th>총 지출</th><th>참여자</th><th>상태</th>${view.canManage ? "<th>바꾸기</th>" : ""}</tr></thead><tbody>${list.map(rowOf).join("")}</tbody></table></div>`;
  const older = items.slice(TREASURER_HISTORY_SHOWN_V229158);
  const olderHtml = older.length
    ? `<details class="tsMore tsHistoryOlder"${view.openOlder ? " open" : ""}><summary>이전 총무 정산 ${numberWithCommas(older.length)}건</summary>${table(older)}</details>`
    : "";
  return `${head}${table(items.slice(0, TREASURER_HISTORY_SHOWN_V229158))}${olderHtml}<p class="tsMuted">${escapeHtml(M.history_hint)}</p></section>`;
}

// V22.9.158 (Codex 처음 검토 P2-5): 중복으로 돌아온 화면에서 이미 있는 그 정산을 알아보게 한다 — 그 총무 항목(엄격한 판정)의 기간·이름(지금 정산 이력 표의
// 대상 칸과 같은 글 — 행사면 ‘이름 · 기간’)·완료일과, 그 항목이 이력 칸의 접힌 칸(최근 10건 뒤)에 있는지.
// V22.9.158 (Codex 재검토 P2-e): 항목은 완료 POST 가 중복으로 찾은 그 id(돌아갈 주소의 dup)로 찾는다. 예전에는 돌아온 화면이 다시 계산한 지문으로 찾아, POST 와
// GET 사이에 기록이 바뀌면 다른 항목의 완료일을 알렸고 hold=1(계산하지 않는 화면)이면 알리지도 펼치지도 않았다. 찾지 못하면 null(일반 문장만).
function treasurerDuplicateOfV229158(list = [], entryId = "") {
  if (!treasurerIdAcceptableV229157(entryId)) return null;
  const items = safeArray(list).filter(treasurerHistoryItemV229158).reverse();
  const at = items.findIndex((item) => treasurerHistoryStrictV229158(item) && item.id === entryId);
  if (at < 0) return null;
  const item = items[at];
  const target = treasurerHistoryTargetV229158(item) || "-";
  return { text: `이미 있는 정산: ‘${target}’ · 완료일 ${settlementCompletedDayKst(item.completed_at)}.`, older: at >= TREASURER_HISTORY_SHOWN_V229158 };
}

// GET /settlement-summary/treasurer — 켜진 가계부만(꺼짐·못 읽음 = 지금 정산 화면으로 303, 알림 없음). 자바스크립트 없이 두 GET 폼(범위·계산)으로 돈다.
// 가계부 id 없이 열면 지금 정산과 같은 가계부 기억(runtime/config-readiness.js AB_HOUSEHOLD_MEMORY_PATHS — Codex 처음 검토 13번)을 쓴다. household_id 가
// 두 번 이상 오면(빈 값 포함) 기억을 채우지 않고(Codex 재검토 R2-8) 판독기가 범위 오류로 본다.
// 금액은 완전한 한 시점의 자료로만 낸다(Codex 재검토 R2-1·R2-2·R2-10): 지출·명단을 각각 한 요청으로 다 읽었고 이름을 읽었을 때만 계산한다.
async function handleTreasurerSettlementPageV229157(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const user = await fetchUserById(env, userId);
  const access = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
  if (access.restricted) return myAccessStatusResponse({ env, user, household: access.restricted, role: access.restricted.role, month });
  if (!access.selected) return redirectResponse("/my?err=household_required");
  const selected = access.selected;
  const hid = String(selected.id);
  const settlementHref = `/settlement-summary?household_id=${encodeURIComponent(hid)}&month=${encodeURIComponent(month)}`;
  // 스위치부터 본다 — 꺼졌으면 기록·명단을 읽지 않는다.
  if (!(await treasurerEnabledV229157(env, hid))) return redirectResponse(settlementHref);
  const today = formatDate(nowKstDate());
  const ask = treasurerAskV229157(url.searchParams, { month, today });
  const view = {
    env, url, ask, month, today, hid, settlementHref, role: String(selected.role || ""), canManage: canManageMyHousehold(selected.role),
    householdName: householdChoiceLabelV229118(selected, access.households) || selected.name || "가계부", notices: [],
  };
  if (refundLinksEnabled(env)) view.notices.push(TREASURER_MESSAGES_V229157.refund_flag);
  const rangePage = (rangeError) => htmlResponse(renderTreasurerPageV229157({ ...view, rangeError }));
  if (ask.error?.scope === "range") return rangePage(ask.error);
  // V22.9.158: 총무 정산 이력(지금 정산과 같은 settlement_history:<가계부> 줄)을 함께 읽는다 — 이력 칸·겹침 알림·완료 폼(못 읽으면 숨김). 한 번 더 읽는다(설계 6.6).
  const [roster, defaultsRead, rowsRead, historyRead] = await Promise.all([
    treasurerRosterV229157(env, hid),
    getSettingValueStrict(env, treasurerDefaultsKeyV229157(hid)).then((value) => ({ value }), () => ({ failed: true })),
    treasurerReadRowsV229157(env, hid, ask),
    treasurerHistoryReadV229158(env, hid),
  ]);
  // 범위를 읽은 뒤의 안내 화면(범위 오류 포함)에도 이력 칸을 보인다(rangePage 가 부를 때의 view 를 쓴다).
  view.history = historyRead;
  // V22.9.158 (Codex 처음 검토 P2-5 · 재검토 P2-e): 중복으로 돌아온 화면 — 완료 POST 가 찾은 그 항목(dup = 항목 id)의 이름·완료일을 알림에 붙이고, 접힌 칸에
  // 있으면 펼친다. 계산 여부와 상관없이(hold=1·범위 안내 화면 포함) 이력만으로 찾는다. 못 찾으면 일반 문장만.
  const dupIds = url.searchParams.getAll("dup");
  if (String(url.searchParams.get("msg") || "") === "treasurer_complete_duplicate" && dupIds.length === 1 && !historyRead.failed) {
    const duplicate = treasurerDuplicateOfV229158(historyRead.list, dupIds[0]);
    if (duplicate) {
      view.duplicateText = duplicate.text;
      view.openOlder = duplicate.older;
    }
  }
  if (rowsRead.error) return rangePage({ scope: "range", code: rowsRead.error });
  if (!roster.complete) return rangePage({ scope: "range", code: "roster_incomplete" });
  const members = roster.members;
  const expenseRows = rowsRead.rows;
  // V22.9.157 (Codex 처음 검토 9번): 후보가 상한을 넘으면 이름을 읽기 전에 멈춘다(이름 조회·송금표를 만들지 않는다).
  const { order, base, payers } = treasurerCandidatesV229157(members, expenseRows);
  if (order.length > TREASURER_MAX_CANDIDATES_V229157) {
    const membersOnly = treasurerCandidatesV229157(members, []).order.length;
    return rangePage({ scope: "range", code: membersOnly > TREASURER_MAX_CANDIDATES_V229157 ? "too_many_members" : "too_many_people" });
  }
  if (roster.namesFailed) return rangePage({ scope: "range", code: "names_failed" });
  // V22.9.157 (Codex 처음 검토 9번): 나간 지출자의 이름 조회(사용자 줄 — 100명에 한 번, 꼴이 다른 id 는 한 명에 한 번)에 드는 호출을 먼저 센다. 남은 몫이
  // 모자라면 이름 없는 송금표를 그리지 않고 범위를 줄이라고 알린다.
  const named = memberNameMap(members);
  const unnamed = [...new Set(expenseRows.map((row) => String(row?.user_id || "").trim()).filter((id) => id && !named[id]))];
  const bulk = unnamed.filter((id) => TREASURER_BULK_ID_RE_V229157.test(id)).length;
  if (Math.ceil(bulk / 100) + (unnamed.length - bulk) > treasurerBudgetLeftV229157(env)) return rangePage({ scope: "range", code: "too_large" });
  let former;
  try {
    former = await treasurerFormerNamesV229157(env, expenseRows, members);
  } catch (err) {
    if (String(err?.code || "") === "supabase_subrequest_budget_before_dispatch") return rangePage({ scope: "range", code: "too_large" });
    rememberOpsEvent({ kind: "treasurer_names_failed", severity: "warn", path: "/settlement-summary/treasurer", method: "GET", detail: safeError(err) });
    return rangePage({ scope: "range", code: "names_failed" });
  }
  const names = householdPersonLabels(members, former, order);
  const nameOf = (id) => names.get(id) || "구성원";
  const roleOf = new Map(safeArray(members).filter((m) => m?.user_id).map((m) => [String(m.user_id).trim(), String(m.role || "member").toLowerCase()]));
  // V22.9.158 (Codex 처음 검토 P2-2): 이 범위를 완료하는 POST 에 들 DB 호출 수(완료 POST 와 같은 함수) — 몫을 넘으면 폼 대신 까닭 한 줄(금액은 그대로 보인다).
  // V22.9.158 (Codex 재검토 P2-d): 명단 몫만으로(이 범위의 나간 지출자 이름 조회 없이) 넘으면 기간을 줄여도 풀리지 않는다 — 그 까닭을 따로 알린다.
  const memberIds = members.map((m) => m.user_id);
  const rosterCalls = treasurerCompleteCallsV229158({ embedded: roster.embedded, memberIds });
  const completeCalls = treasurerCompleteCallsV229158({ embedded: roster.embedded, memberIds, unnamedIds: unnamed });
  // V22.9.157 (Codex 재검토 R2-4): 계산 폼(set=1)이 실은 명단 지문(cv)이 지금 명단과 다르면 그 폼의 선택을 다시 쓰지 않는다 — 새 구성원을 기본 포함한 처음
  // 화면과 알림(폼의 cv 는 새 값). 예전에는 이전 선택으로 계산하면서 cv 만 새 값으로 바꿔, 이어 누른 [이 선택을 기본값으로]가 새 구성원을 ‘뺄 사람’ 으로
  // 저장했다. cv 없이 온 계산 주소는 그대로 계산하되 폼의 cv 를 비운다(어느 명단에서 고른 것인지 모르므로 그 폼으로는 기본값을 저장하지 않는다).
  const rosterDigest = await treasurerRosterDigestV229157(members);
  const stale = ask.set && !ask.hold && Boolean(ask.rosterDigest) && ask.rosterDigest !== rosterDigest;
  if (stale) view.notices.push(TREASURER_MESSAGES_V229157.stale);
  const useSet = ask.set && !ask.hold && !stale;
  const formDigest = useSet && !ask.rosterDigest ? "" : rosterDigest;
  // 고른 값(V22.9.158 부터 완료 POST 와 같은 함수 — treasurerSelectionV229158): 계산 폼으로 보냈으면(set=1) 그 값, 아니면 기본값 줄(없으면 지금 정산과 같은
  // 참여자 — 기본 참여자 + 이 범위 지출자, 모두 ‘나누기’·몫 1).
  const selection = treasurerSelectionV229158({ ask, order, base, payers, roleOf, expenseRows, useSet, defaultsRead, inputError: stale || ask.hold ? null : ask.error });
  view.notices.push(...selection.notices);
  const { basis, people, weightTenths, rules, inputError, calcRows } = selection;
  // hold(돌아갈 주소에 고른 조건을 다 싣지 못함 — R2-5)면 계산하지 않는다.
  const model = inputError || ask.hold ? null : treasurerModelV229157({ rows: calcRows, order, participants: people, basis, rules });
  const error = inputError ? treasurerModelErrorTextV229157(inputError) : model?.error ? treasurerModelErrorTextV229157(model.error) : "";
  // V22.9.158: 미리 본 지문·겹치는 완료 정산 알림·완료 폼. 완료 폼은 금액을 보인 화면(계산 오류 없음·나눌 지출이 있음)이고 이력을 읽었을 때만 — 아니면 까닭 한 줄.
  let completion = null;
  let completionReason = "";
  if (!ask.hold) {
    const digest = await treasurerPreviewDigestV229158({ ask, order, roleOf, people, rules, basis, calcRows, expenseRows });
    if (!historyRead.failed) {
      const overlap = treasurerOverlapTextV229158(historyRead.list, ask, digest);
      if (overlap) view.notices.push(overlap);
    }
    if (error) completionReason = TREASURER_MESSAGES_V229158.complete_hidden_error;
    else if (!model || !(model.total > 0)) completionReason = TREASURER_MESSAGES_V229158.complete_hidden_empty;
    else if (historyRead.failed) completionReason = TREASURER_MESSAGES_V229158.complete_hidden_history;
    else if (rosterCalls > treasurerCompleteLimitV229158(env)) completionReason = TREASURER_MESSAGES_V229158.complete_hidden_roster;
    else if (completeCalls > treasurerCompleteLimitV229158(env)) completionReason = TREASURER_MESSAGES_V229158.complete_hidden_budget;
    else completion = { digest, query: treasurerCompletionQueryV229158(hid, ask, { people, rules, basis, calcRows, rosterDigest }) };
  }
  const html = renderTreasurerPageV229157({ ...view, order, people, basis, rules, weightTenths, nameOf, roleOf, expenseRows, calcRows, model, error, inputError, rosterDigest: formDigest, hold: ask.hold, completion, completionReason });
  // V22.9.157 (Codex 처음 검토 9번 · 재검토 R2-9): 마지막 막음 — 공통 마무리를 붙인 최종 본문이 상한(라우터가 붙일 몫을 남긴 값)을 넘으면 결과 대신 줄이라는
  // 안내만 보낸다.
  const response = htmlResponse(html);
  const size = (await response.clone().arrayBuffer()).byteLength;
  if (size > TREASURER_MAX_RESPONSE_BYTES_V229157 - TREASURER_RESPONSE_SLACK_V229157) return rangePage({ scope: "range", code: "too_large" });
  return response;
}

function renderTreasurerPageV229157(view) {
  const { env, url, ask, month, today, hid, householdName, role, canManage, settlementHref, notices = [], rangeError = null } = view;
  const won = (value) => `${numberWithCommas(value)}원`;
  const msg = String(url.searchParams.get("msg") || "");
  const err = String(url.searchParams.get("err") || "");
  const flashOk = msg === "treasurer_defaults_saved" ? TREASURER_MESSAGES_V229157.defaults_saved : msg === "treasurer_defaults_cleared" ? TREASURER_MESSAGES_V229157.defaults_cleared : "";
  const flashErr = /^treasurer_defaults_(manage|invalid|too_large|too_many|busy|failed|none|unknown|changed|unchecked|roster_incomplete|unavailable|range)$/.test(err) ? TREASURER_MESSAGES_V229157[err.replace("treasurer_", "")] : "";
  // V22.9.158: 완료·취소·지우기 POST 가 돌려보낸 알림(코드는 treasurer_complete_*·treasurer_history_*).
  const flash158 = treasurerFlashV229158(msg, err);
  // V22.9.158 (Codex 처음 검토 P2-5): 중복 알림에는 이미 있는 그 정산의 기간·이름·완료일을 붙인다(화면이 같은 지문의 항목을 찾았을 때).
  const okText = flashOk || (flash158.ok && msg === "treasurer_complete_duplicate" && view.duplicateText ? `${flash158.ok} ${view.duplicateText}` : flash158.ok);
  const errText = flashErr || flash158.error;
  const flash = `${okText ? `<div class="ok" role="status">${escapeHtml(okText)}</div>` : ""}${errText ? `<div class="error" role="alert">${escapeHtml(errText)}</div>` : ""}`;
  const unitRadio = (value, id, label) => `<label><input type="radio" id="${id}" name="unit" value="${value}"${ask.unit === value ? " checked" : ""}/> ${label}</label>`;
  // V22.9.157 (Codex 처음 검토 14번): 달 화면의 날짜 칸은 비워 둔다 — 비운 채 ‘기간’·‘행사’ 로 바꾸면 그 단위의 처음 날짜(기간 = 이 달 1일~오늘·말일,
  // 행사 = 오늘 하루)로 연다(treasurerAskV229157). 예전에는 이 달 1일~오늘을 채워 두어 행사로 바꾸면 한 달치를 행사로 읽었다. 기간·행사 화면은 그 날짜 그대로.
  const validDay = (value) => (isValidTransactionDateString(value) ? value : "");
  const startValue = ask.unit === "month" ? "" : validDay(ask.start);
  const endValue = ask.unit === "month" ? "" : validDay(ask.end);
  const datesHint = ask.unit === "month" ? `<p class="tsMuted tsHint">날짜를 비워 두면 기간은 이 달 1일부터(이번 달이면 오늘까지), 행사는 하루로 열어요.</p>` : "";
  // 확인 필요(Codex 처음 검토): 숨을 수 있는 칸이 있어 두 폼 모두 브라우저 검사를 끈다(novalidate) — 검사는 서버가 한다.
  const rangeForm = `<section class="card abV5SectionCard"><h2>① 무엇을 나눌까요</h2><form class="tsRange" method="get" action="/settlement-summary/treasurer" novalidate><input type="hidden" name="household_id" value="${escapeHtml(hid)}"/>`
    + `<fieldset class="tsChoices"><legend class="tsMuted">단위</legend>${unitRadio("month", "tsUnitMonth", "달")}${unitRadio("period", "tsUnitPeriod", "기간")}${unitRadio("event", "tsUnitEvent", "행사")}</fieldset>`
    + `<label class="tsField tsMonth"><span>달</span><input type="month" name="month" value="${escapeHtml(month)}"/></label>`
    + `<div class="tsDates"><label class="tsField"><span>시작 날짜</span><input type="date" name="start" value="${escapeHtml(startValue)}"/></label><label class="tsField"><span>끝 날짜</span><input type="date" name="end" value="${escapeHtml(endValue)}"/></label>${datesHint}</div>`
    + `<label class="tsField tsEventName"><span>행사 이름</span><input type="text" name="event" value="${escapeHtml(ask.event || ask.eventText)}" maxlength="${TREASURER_EVENT_NAME_MAX_V229157}" placeholder="예: 11월 MT"/></label>`
    + `<div class="tsActions"><button type="submit">이 범위로 보기</button></div><p class="tsMuted">범위를 바꾸면 참여자와 몫은 기본값으로 다시 시작해요.</p></form></section>`;
  const noticeHtml = notices.map((text) => `<div class="note">${escapeHtml(text)}</div>`).join("");
  const head = `<section class="hero abV5PageHeader"><div class="abV5PageHeaderTop"><div class="abV5PageTitle"><h1>총무 정산</h1><p>${escapeHtml(householdName)} · <a href="${escapeHtml(settlementHref)}">‹ 정산으로 돌아가기</a></p></div></div></section>`;
  let splitForm;
  let resultHtml;
  let transferHtml = "";
  let copyHtml = "";
  if (rangeError) {
    // V22.9.157 (Codex 재검토 R2-13): ‘위 범위를 고친 뒤 …’ 는 범위로 풀리는 오류에만 붙인다.
    splitForm = `<section class="card abV5SectionCard"><h2>② 어떻게 나눌까요</h2>${TREASURER_RANGE_FIXABLE_V229157.has(rangeError.code) ? `<p class="tsMuted">위 범위를 고친 뒤 [이 범위로 보기]를 눌러 주세요.</p>` : ""}</section>`;
    resultHtml = `<section class="card abV5SectionCard"><h2>결과</h2>${noticeHtml}<div class="error" role="alert">${escapeHtml(treasurerModelErrorTextV229157(rangeError))}</div><p class="tsMuted">계산하지 않았어요.</p></section>`;
  } else {
    const { order, people, basis, rules, weightTenths, nameOf, roleOf, expenseRows, calcRows, model, error, inputError, rosterDigest = "", hold = false } = view;
    const joined = new Set(people);
    const counted = new Set(calcRows);
    const pickable = treasurerIdAcceptableV229157;
    const rangeQuery = treasurerRangeQueryV229157(hid, ask);
    const rangeHidden = [...rangeQuery].map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}"/>`).join("");
    const basisRadio = (value, id, label) => `<label><input type="radio" id="${id}" name="basis" value="${value}"${basis === value ? " checked" : ""}/> ${label}</label>`;
    const paidIn = Object.create(null);
    for (const row of safeArray(calcRows)) {
      const uid = String(row.user_id || "").trim();
      if (uid) paidIn[uid] = (paidIn[uid] || 0) + Math.round(Number(row.amount || 0));
    }
    // 참여자가 상한을 넘으면 몫·규칙 칸을 그리지 않는다(주소가 너무 길어지지 않게 — 줄인 뒤 [계산하기]를 누르면 생긴다).
    const showInputs = people.length <= TREASURER_MAX_PARTICIPANTS_V229157;
    const personRows = order.map((id) => {
      const name = nameOf(id);
      // V22.9.157 (Codex 재검토 R2-11): 받을 수 없는 꼴의 id 는 고를 칸·몫 칸을 만들지 않는다(늘 기본 포함 규칙대로).
      if (!pickable(id)) {
        const fixedFacts = [roleOf.has(id) ? userHouseholdRoleLabel(roleOf.get(id)) : "", paidIn[id] ? `낸 ${won(paidIn[id])}` : "", `고를 수 없음 · ${joined.has(id) ? "참여" : "참여 안 함"}`].filter(Boolean).join(" · ");
        return `<div class="tsPerson"><span><b>${escapeHtml(name)}</b> <small>${escapeHtml(fixedFacts)}</small></span></div>`;
      }
      // 확인 필요(Codex 처음 검토): ‘똑같이’ 면 CSS 로만 숨는 칸이라 브라우저 제약(min·max·step)을 두지 않는다 — 숫자 자판만 띄우고 검사는 서버가 한다.
      const weightInput = joined.has(id) && showInputs ? `<label class="tsWeight"><span class="tsMuted">몫</span><input type="text" inputmode="decimal" name="w_${escapeHtml(id)}" value="${escapeHtml(treasurerTenthsTextV229157(weightTenths[id] ?? 10))}" aria-label="${escapeHtml(name)} 몫"/></label>` : "";
      const facts = [roleOf.has(id) ? userHouseholdRoleLabel(roleOf.get(id)) : "", paidIn[id] ? `낸 ${won(paidIn[id])}` : ""].filter(Boolean).join(" · ");
      return `<div class="tsPerson"><label><input type="checkbox" name="p" value="${escapeHtml(id)}"${joined.has(id) ? " checked" : ""}/> <b>${escapeHtml(name)}</b>${facts ? ` <small>${escapeHtml(facts)}</small>` : ""}</label>${weightInput}</div>`;
    }).join("");
    const ruleRows = showInputs ? people.filter(pickable).map((id) => {
      const name = nameOf(id);
      const rule = rules[id] || { t: "share" };
      // 다시 보일 금액 글은 64자까지(그보다 긴 글은 어차피 금액이 아니다 — 잘라 보이면 다른 값으로 다시 제출될 수 있어 비운다. Codex 재검토 R2-3).
      const fixedText = rule.t === "fixed" ? String(rule.text ?? rule.amount ?? "") : "";
      const fixedValue = fixedText.length > 64 ? "" : fixedText;
      const radio = (value, label) => `<label><input type="radio" name="r_${escapeHtml(id)}" value="${value}"${rule.t === value ? " checked" : ""}/> ${label}</label>`;
      return `<fieldset class="tsRule"><legend>${escapeHtml(name)}</legend>${radio("share", "나누기")}${radio("fixed", "정해진 금액")}<input type="text" inputmode="numeric" name="f_${escapeHtml(id)}" value="${escapeHtml(fixedValue)}" maxlength="16" placeholder="예: 10000" aria-label="${escapeHtml(name)} 정해진 금액"/>원 ${radio("exempt", "면제")}</fieldset>`;
    }).join("") : "";
    const moreOpen = people.some((id) => rules[id] && rules[id].t !== "share") || ["amount", "amount_empty"].includes(inputError?.code);
    const moreBlock = ruleRows ? `<details class="tsMore"${moreOpen ? " open" : ""}><summary>더 자세히 — 정해진 금액·면제</summary><p class="tsMuted">정해진 금액은 먼저 빼고, 남은 돈을 ‘나누기’ 사람끼리 나눠요. 면제는 부담이 없어요. 참여자를 바꾼 뒤에는 [계산하기]를 누르면 그 사람의 칸이 생겨요.</p>${ruleRows}</details>` : "";
    const eventBlock = ask.unit === "event" ? `<details class="tsMore tsRows" open><summary>행사에 넣을 지출 — ${numberWithCommas(expenseRows.length)}건 중 ${numberWithCommas(calcRows.length)}건</summary>${expenseRows.map((row) => {
      const uid = String(row.user_id || "").trim();
      const day = String(row.transaction_date || "").slice(5).replace("-", "/");
      if (!pickable(String(row.id))) return `<label><span>${escapeHtml(day)} ${escapeHtml(row.memo || row.category || "지출")} · ${escapeHtml(uid ? nameOf(uid) : "지출자 미지정")} · ${won(Math.round(Number(row.amount || 0)))} · 고를 수 없음(늘 넣음)</span></label>`;
      return `<label><input type="checkbox" name="e" value="${escapeHtml(row.id)}"${counted.has(row) ? " checked" : ""}/> <span>${escapeHtml(day)} ${escapeHtml(row.memo || row.category || "지출")} · ${escapeHtml(uid ? nameOf(uid) : "지출자 미지정")} · ${won(Math.round(Number(row.amount || 0)))}</span></label>`;
    }).join("") || `<p class="tsMuted">이 기간에 지출 기록이 없어요.</p>`}</details>` : "";
    // V22.9.157 (Codex 처음 검토 10번 · 재검토 R2-12): 참여자·규칙만 비우고 단위·날짜와 행사에 고른 지출(e)은 그대로 둔다 — 같은 폼의 제출 단추라 누른 때의 체크
    // (방금 바꾼 행사 지출 포함)가 함께 간다. 예전 링크는 그린 때의 e 를 실어 방금 바꾼 체크를 되돌렸다. Enter 는 첫 제출 단추([계산하기])를 누르므로 그 뒤에 둔다.
    const pickNone = order.length > 10 || people.length > TREASURER_MAX_PARTICIPANTS_V229157 ? `<button type="submit" class="light" name="reset" value="1">모두 빼고 다시 고르기</button>` : "";
    const manageButtons = canManage
      ? `<button type="submit" class="light" formmethod="post" formaction="/my/settlement/treasurer-defaults" name="defaults" value="save">이 선택을 기본값으로</button><button type="submit" class="light" formmethod="post" formaction="/my/settlement/treasurer-defaults" name="defaults" value="clear">기본값 지우기</button>`
      : "";
    splitForm = `<section class="card abV5SectionCard"><form class="tsSplit" method="get" action="/settlement-summary/treasurer" novalidate>${rangeHidden}<input type="hidden" name="set" value="1"/><input type="hidden" name="cv" value="${escapeHtml(rosterDigest)}"/>`
      + `<h2>② 어떻게 나눌까요</h2><fieldset class="tsChoices"><legend class="tsMuted">나누는 법</legend>${basisRadio("equal", "tsBasisEqual", "똑같이")}${basisRadio("share", "tsBasisShare", "몫")}</fieldset>`
      + `<h2>③ 누가 나눌까요 — ${numberWithCommas(order.length)}명 중 ${numberWithCommas(people.length)}명</h2><div class="tsPeople">${personRows || `<p class="tsMuted">후보가 없어요. 참여자·초대 화면에서 구성원을 확인해 주세요.</p>`}</div>`
      + `${moreBlock}${eventBlock}<div class="tsActions"><button type="submit">계산하기</button>${pickNone}${manageButtons}</div>`
      + `${canManage ? "" : `<p class="tsMuted">기본값은 소유자·관리자가 저장할 수 있어요.</p>`}</form></section>`;
    if (hold) {
      // V22.9.157 (Codex 재검토 R2-5): 기본값 POST 가 고른 조건을 주소에 다 싣지 못하고 돌아온 화면 — 저장 전과 다른 계산을 보이지 않게 금액·송금표를 그리지 않는다.
      resultHtml = `<section class="card abV5SectionCard"><h2>결과</h2>${noticeHtml}<div class="note">${escapeHtml(TREASURER_MESSAGES_V229157.hold)}</div></section>`;
    } else if (error) {
      resultHtml = `<section class="card abV5SectionCard"><h2>결과</h2>${noticeHtml}<div class="error" role="alert">${escapeHtml(error)}</div><p class="tsMuted">계산하지 않았어요. 조건을 고친 뒤 [계산하기]를 눌러 주세요.</p></section>`;
    } else {
      const extra = [
        model.unknownPaid ? `지출자 미지정 ${won(model.unknownPaid)}은 정산에서 뺐어요. 기록 화면에서 지출자를 정한 뒤 다시 계산하세요.` : "",
        ...model.absent.filter((p) => p.paid > 0).map((p) => `${nameOf(p.user_id)} 님은 이번 정산에 참여하지 않아 낸 ${won(p.paid)}을 모두 돌려받아요.`),
        model.total ? "" : TREASURER_MESSAGES_V229157.empty,
      ].filter(Boolean).map((text) => `<div class="note">${escapeHtml(text)}</div>`).join("");
      const tableRows = model.people.map((p) => {
        const cls = p.balance > 0 ? "plus" : p.balance < 0 ? "minus" : "zero";
        const state = p.balance > 0 ? `받을 금액 ${won(p.balance)}` : p.balance < 0 ? `보낼 금액 ${won(Math.abs(p.balance))}` : "정산 차액 없음";
        return `<tr><td data-label="참여자"><b>${escapeHtml(nameOf(p.user_id))}</b></td><td data-label="정하기">${escapeHtml(treasurerRuleLabelV229157(p, model.basis))}</td><td data-label="낸 금액">${won(p.paid)}</td><td data-label="부담액">${won(p.share)}</td><td data-label="정산 상태" class="${cls}">${state}</td><td data-label="근거" class="tsReason">${escapeHtml(treasurerReasonV229157(p, model))}</td></tr>`;
      }).join("");
      resultHtml = `<section class="card abV5SectionCard"><h2>결과 — ${escapeHtml(treasurerRangeLabelV229157(ask))}</h2>${noticeHtml}`
        + `<div class="grid abV5KpiGrid"><div class="metric abV5Kpi"><span>나눌 지출</span><b>${won(model.total)}</b><small class="tsMuted">${numberWithCommas(model.itemCount)}건</small></div><div class="metric abV5Kpi"><span>참여자</span><b>${numberWithCommas(model.participantCount)}명</b></div><div class="metric abV5Kpi"><span>정해진 금액</span><b>${won(model.fixedTotal)}</b></div><div class="metric abV5Kpi"><span>${model.basis === "share" ? "몫으로 나눈 돈" : "똑같이 나눈 돈"}</span><b>${won(model.rest)}</b></div></div>`
        + `${extra}<h3>사람별</h3><div class="tableWrap abStackWrap"><table class="abStackTable"><thead><tr><th>참여자</th><th>정하기</th><th>낸 금액</th><th>부담액</th><th>정산 상태</th><th>근거</th></tr></thead><tbody>${tableRows || `<tr><td colspan="6">정산할 참여자가 없어요.</td></tr>`}</tbody></table></div></section>`;
      const named = model.transfers.map((t) => ({ from: nameOf(t.from), to: nameOf(t.to), amount: t.amount }));
      transferHtml = `<section class="card abV5SectionCard"><h2>송금 제안</h2><div class="tableWrap abStackWrap"><table class="abStackTable"><thead><tr><th>보낼 사람</th><th>받을 사람</th><th>금액</th></tr></thead><tbody>${renderTransferRows(named)}</tbody></table></div><p class="tsMuted">받을 금액과 보낼 금액을 큰 순서로 맞춰 송금 횟수를 줄였어요. 실제 송금 전에 참여자와 금액을 확인하세요.</p></section>`;
      const transferText = named.map((t) => `${t.from} → ${t.to} ${won(t.amount)}`).join("\n") || "송금 제안 없음";
      const copyText = [
        `${householdName} 총무 정산 · ${treasurerRangeLabelV229157(ask)}`,
        `나누는 법: ${model.basis === "share" ? "몫" : "똑같이"}`,
        `나눌 지출: ${won(model.total)}(${numberWithCommas(model.itemCount)}건)`,
        `참여자: ${numberWithCommas(model.participantCount)}명`,
        ...(model.fixedTotal ? [`정해진 금액: ${won(model.fixedTotal)}`] : []),
        "",
        transferText,
        "",
        SETTLEMENT_COPY_SIGNATURE_V229192,
      ].join("\n");
      copyHtml = `<section class="card abV5SectionCard"><h2>공유 문구</h2><div class="copy" id="treasurerCopy">${escapeHtml(copyText).replace(/\n/g, "<br/>")}</div><p><button type="button" id="copyTreasurer">문구 복사</button></p></section>`;
    }
  }
  // V22.9.158: 결과 아래 완료 칸(소유자·관리자에게만 폼 — 금액을 보이지 않은 화면은 까닭 한 줄)·화면 아래 총무 정산 이력.
  const completeHtml = treasurerCompleteCardV229158(rangeError ? { ...view, completion: null, completionReason: "" } : view, rangeError ? "" : view.completionReason || "");
  const historyHtml = treasurerHistoryCardV229158(view);
  const script = copyHtml ? `<script>(function(){var b=document.getElementById('copyTreasurer'),box=document.getElementById('treasurerCopy');if(!b||!box)return;b.addEventListener('click',function(){var text=box.innerText;var done=function(){b.textContent='복사됨';};if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done);else{window.prompt('복사하세요',text);}});})();</script>` : "";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><meta name="robots" content="noindex,nofollow"/><title>${escapeHtml(appName(env))} · 총무 정산</title>${TREASURER_PAGE_STYLE_V229157}</head><body>${renderUnifiedNav("settlement", { month, householdId: hid, householdName, role })}<main class="wrap">${flash}${head}<div class="tsCols"><div>${rangeForm}${splitForm}</div><div>${resultHtml}${transferHtml}${copyHtml}${completeHtml}</div></div>${historyHtml}</main>${script}</body></html>`;
}

// ── 기본값 저장·지우기(POST /my/settlement/treasurer-defaults — 총무 화면 계산 폼의 두 단추가 formaction 으로 보낸다) ──
// 소유자·관리자만. 같은 출처 확인은 라우터 앞단의 csrfOriginAllowed 다 — 정산 완료(/my/settlement/save)·가계부 삭제·소유권 넘기기·참여 방식 같은 사용자 쪽
// 소유자 전용 POST 가 모두 이 공통 확인만 쓴다(Codex 처음 검토 5번 — 관리자 경로의 엄격한 확인은 카카오톡 안 브라우저처럼 Origin 이 null 이거나 빠진 정상
// 요청을 막는다. 다른 사이트에서 보낸 요청은 공통 확인이 403 으로 막는다). 본문은 라우터가 먼저 64 KB 로 막는다(boundedFormRequest — 넘으면 413).
// 폼은 화면 GET 과 같은 판독기(treasurerAskV229157)로 읽고, 저장과 돌아갈 주소가 그 한 결과를 쓴다(Codex 처음 검토 7·12번 — 한 값 칸이 되풀이되면 저장하지
// 않는다). 차례(Codex 재검토 R2-4·R2-6·R2-7):
//  ① 스위치(잠금 밖, 못 읽음 = 꺼짐) — 꺼졌으면 기록·명단을 읽지 않고 지금 정산 화면으로 ② 요청자 역할 ③ 동작 ④ (저장) 고른 값을 읽었는지·명단 지문(cv)이
//  있는지·고른 사람이 있는지 ⑤ 이 범위의 지출(화면과 같은 한 요청 읽기 — 다 읽지 못하면 저장하지 않는다. 지출은 설정 잠금 밖의 표라 잠금을 짧게 두려고 잠금
//  밖에서 읽는다 — 지출로는 후보 확인만 하고 저장 값은 잠금 안의 명단으로 만든다) ⑥ 가계부 잠금 안에서 스위치·요청자의 지금 역할(Codex 처음 검토 4번 —
//  지우기도)·명단(한 요청, id·역할만)을 읽어: 꺼짐 → 지금 정산 화면, 소유자·관리자가 아님 → 거절, 명단 불완전 → 거절(기존 기본값 그대로), 명단 지문이 폼과
//  다름 → 거절(후보 확인보다 먼저 — 폼을 연 뒤 들어오거나 나간 사람), 후보 200명 초과 → 거절, 후보가 아닌 id → 거절, 계산과 같은 판정의 50명 초과 → 거절.
// 명단은 잠금 안에서 한 번만 읽는다(CPU — 예전에는 잠금 밖·안 두 번). 기본값 = 뺄 사람(지금 구성원 가운데 고르지 않은 사람)·고른 조회 전용·나누는 법·1 이
// 아닌 몫(고른 지금 구성원만). 나간 사람·다른 가계부 id 는 담지 않는다.
async function handleTreasurerDefaultsPostV229157(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const params = treasurerFormParamsV229157(await request.formData());
  const householdId = String(params?.get("household_id") || "").trim();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!params || !selected || String(selected.id) !== householdId) return redirectResponse("/my?err=no_household");
  const hid = String(selected.id);
  const month = validMonth(String(params.get("month") || "")) || currentMonthKst();
  const settlementHref = `/settlement-summary?household_id=${encodeURIComponent(hid)}&month=${encodeURIComponent(month)}`;
  if (!(await treasurerEnabledV229157(env, hid))) return redirectResponse(settlementHref);
  const ask = treasurerAskV229157(params, { month, today: formatDate(nowKstDate()) });
  // mode: full = 고른 값 그대로(넘치면 hold), range = 범위만(새 화면), saved = 저장 성공(넘치면 같은 계산을 되살리는 짧은 주소, 그래도 넘치면 hold).
  const backTo = (extra, mode = "full") => redirectResponse(treasurerBackLocationV229157(hid, mode === "range" ? { ...ask, set: false } : ask, month, extra, { compact: mode === "saved" }));
  if (!canManageMyHousehold(selected.role)) return backTo("err=treasurer_defaults_manage");
  const action = ask.action;
  if (action !== "save" && action !== "clear") return backTo("err=treasurer_defaults_invalid");
  let rows = null;
  if (action === "save") {
    if (ask.error || !ask.set) return backTo("err=treasurer_defaults_invalid");
    if (!ask.rosterDigest) return backTo("err=treasurer_defaults_unchecked", "range");
    if (!ask.people.length) return backTo("err=treasurer_defaults_none");
    const rowsRead = await treasurerReadRowsV229157(env, hid, ask);
    if (rowsRead.error === "event_rows") return backTo("err=treasurer_defaults_range");
    if (rowsRead.error) return backTo("err=treasurer_defaults_unavailable");
    rows = rowsRead.rows;
  }
  let outcome;
  try {
    outcome = await withHouseholdSettingsRmw(env, hid, async ({ assertFresh }) => {
      const [state, role, roster] = await Promise.all([
        treasurerStateV229157(env, hid, { strict: true }),
        getHouseholdMemberRoleStrict(env, userId, hid),
        action === "save" ? treasurerRosterV229157(env, hid, { names: false }) : null,
      ]);
      if (!state.on) return { off: true };
      if (!canManageMyHousehold(role)) return { refused: "manage" };
      let value = "";
      if (action === "save") {
        if (!roster.complete) return { refused: "roster_incomplete" };
        if (ask.rosterDigest !== await treasurerRosterDigestV229157(roster.members)) return { refused: "changed" };
        const { order } = treasurerCandidatesV229157(roster.members, rows);
        if (order.length > TREASURER_MAX_CANDIDATES_V229157) return { refused: "range" };
        const candidates = new Set(order);
        if ([...ask.ids].some((id) => !candidates.has(id))) return { refused: "unknown" };
        if (treasurerJoinedV229157(order, ask.people).length > TREASURER_MAX_PARTICIPANTS_V229157) return { refused: "too_many" };
        const built = treasurerDefaultsValueV229157(roster.members, ask, userId);
        if (built.error) return { refused: built.error };
        value = built.value;
      }
      assertFresh();
      await saveSettingValue(env, treasurerDefaultsKeyV229157(hid), value);
      return { saved: true };
    });
  } catch (err) {
    rememberOpsEvent({ kind: "treasurer_defaults_save_failed", severity: "warn", path: "/my/settlement/treasurer-defaults", method: "POST", detail: safeError(err) });
    return backTo(/settings_rmw_busy/.test(safeError(err)) ? "err=treasurer_defaults_busy" : "err=treasurer_defaults_failed");
  }
  if (outcome?.off) return redirectResponse(settlementHref);
  if (outcome?.refused) return backTo(`err=treasurer_defaults_${outcome.refused}`, outcome.refused === "changed" ? "range" : "full");
  return backTo(`msg=${action === "save" ? "treasurer_defaults_saved" : "treasurer_defaults_cleared"}`, action === "save" ? "saved" : "full");
}

// ── V22.9.158 완료(POST /my/settlement/treasurer-complete — 총무 화면 결과 아래의 폼) ──
// 같은 출처 확인은 라우터 앞단의 csrfOriginAllowed 다(기본값 POST·지금 정산 완료와 같다). 폼은 화면 GET 과 같은 판독기(treasurerAskV229157)로 읽는다 — 가계부
// 값(범위 칸)이 되풀이되면 범위 오류라 아무것도 쓰지 않는다. 차례(설계 6.2):
//  ① 사용자 세션 ② 그 가계부 구성원(폼의 첫 가계부 값 = 고른 가계부) ③ 스위치(잠금 밖, 못 읽음 = 꺼짐 — 꺼졌으면 읽지 않고 지금 정산 화면으로) ④ 소유자·관리자
//  ⑤ 고른 값(set=1·hold·reset 아님·오류 없음)·미리 본 지문 꼴·확인 체크 ⑥ 가계부 잠금 안에서 스위치(strict)·요청자의 지금 역할·정산 이력(strict)·명단(이름까지)·
//  이 범위의 지출을 함께 다시 읽어: 꺼짐 → 쓰지 않고 지금 정산 화면으로, 역할 → 거절, 이력 꼴 틀림 → 실패(쓰지 않음), 지출·명단을 다 읽지 못함 → 거절, 명단 지문(cv)이
//  다름 → 바뀜, 화면과 같은 함수(treasurerSelectionV229158·treasurerModelV229157)로 다시 계산 → 지문이 다름 → 바뀜(다시 계산한 화면으로), 계산 오류·0원 → 거절,
//  완료 상태 총무 항목의 지문이 같음 → 중복(다시 쓰지 않음), 항목 32 KB 넘음 → 거절, 아니면 settlementHistoryForSave 로 저장.
async function handleTreasurerCompletePostV229158(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const params = treasurerFormParamsV229157(await request.formData());
  const householdId = String(params?.get("household_id") || "").trim();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!params || !selected || String(selected.id) !== householdId) return redirectResponse("/my?err=no_household");
  const hid = String(selected.id);
  const month = validMonth(String(params.get("month") || "")) || currentMonthKst();
  const settlementHref = `/settlement-summary?household_id=${encodeURIComponent(hid)}&month=${encodeURIComponent(month)}`;
  if (!(await treasurerEnabledV229157(env, hid))) return redirectResponse(settlementHref);
  const ask = treasurerAskV229157(params, { month, today: formatDate(nowKstDate()) });
  // 돌아갈 주소 = 보낸 계산 그대로(바뀜이면 그 화면이 지금 기록으로 다시 계산한다). 저장·중복이면 같은 계산을 되살리는 짧은 주소까지 쓴다.
  const backTo = (extra, mode = "full") => redirectResponse(treasurerBackLocationV229157(hid, ask, month, extra, { compact: mode === "saved" }));
  if (!canManageMyHousehold(selected.role)) return backTo("err=treasurer_complete_manage");
  const previewDigest = treasurerSingleV229158(params, "preview_digest");
  const confirmed = treasurerSingleV229158(params, "confirmed");
  const noteText = treasurerSingleV229158(params, "note");
  if (ask.error || !ask.set || ask.hold || ask.reset || previewDigest === null || confirmed === null || noteText === null || !/^[0-9a-f]{32}$/.test(previewDigest)) {
    return backTo("err=treasurer_complete_invalid");
  }
  if (confirmed !== "yes") return backTo("err=treasurer_complete_confirm");
  const note = treasurerNoteV229158(noteText);
  let outcome;
  // 이력 쓰기를 보낸 뒤인지(그 쓰기의 결과를 모를 때만 ‘결과 모름’ — P2-3).
  let writing = false;
  try {
    // V22.9.158 (Codex 처음 검토 P2-1): 잠금을 잡은 작업이 처음부터 이력 쓰기·잠금 풀기 몫을 예약한다(treasurerWithTailReserveV229158).
    // V22.9.158 (Codex 재검토 P1): 이력 쓰기를 보낸 뒤 결과를 모르면 잠금을 풀지 않고 시한(90초)에 맡긴다(keepLeaseOnError — 그동안 가계부 지우기는 바쁨).
    outcome = await withHouseholdSettingsRmw(env, hid, ({ assertFresh }) => treasurerWithTailReserveV229158(env, async ({ spendWrite }) => {
      // V22.9.158 (Codex 처음 검토 P1-1·P1-2): 이력은 버전 확인으로 읽고(깨진 응답은 던진다) 아래에서 읽은 버전 그대로일 때만 쓴다.
      // V22.9.158 (Codex 재검토 P2-a): 다섯 갈래가 모두 끝난 뒤에 첫 실패를 던진다(settleAllInOrderV229158) — 하나가 먼저 실패해도 남은 조회(다시 보내기 포함)가
      // 끝 몫 예약이 살아 있는 동안 끝나, 작업이 끝난 뒤 날아가는 조회가 잠금 풀기 몫을 쓰지 않는다. 보내는 차례·호출 수는 예전과 같다.
      const [state, role, historyRead, roster, rowsRead] = await settleAllInOrderV229158([
        treasurerStateV229157(env, hid, { strict: true }),
        getHouseholdMemberRoleStrict(env, userId, hid),
        readSettlementHistoryV229158(env, settlementHistoryKey(hid)),
        treasurerRosterV229157(env, hid),
        treasurerReadRowsV229157(env, hid, ask),
      ]);
      if (!state.on) return { off: true };
      if (!canManageMyHousehold(role)) return { refused: "manage" };
      const history = parseJsonArraySettingStrict(historyRead.value, "settlement_history_json_invalid");
      // V22.9.158 (Codex 처음 검토 P2-6): 알아볼 수 없는 원소가 있으면 쓰지 않는다(원본 그대로).
      if (!history.every(treasurerHistoryRecognizedV229158)) return { refused: "unrecognized" };
      if (rowsRead.error === "event_rows") return { refused: "changed" };
      if (rowsRead.error || !roster.complete || roster.namesFailed) return { refused: "unavailable" };
      const members = roster.members;
      const expenseRows = rowsRead.rows;
      const { order, base, payers } = treasurerCandidatesV229157(members, expenseRows);
      if (order.length > TREASURER_MAX_CANDIDATES_V229157) return { refused: "changed" };
      if (ask.rosterDigest && ask.rosterDigest !== await treasurerRosterDigestV229157(members)) return { refused: "changed" };
      // 나간 지출자의 이름(저장할 사람별·송금 줄의 이름) — 이름을 찾기 전에 이 완료의 호출 수를 화면과 같은 함수로 세고(P2-2), 지금 남은 몫(쓰기·잠금 풀기 몫은
      // 이미 예약됨 — P2-1)도 본다. 넘으면 ‘확인하지 못함’. 그 뒤 조회 재시도 같은 뜻밖의 호출은 예약 덕에 보내기 전에 막혀 잠금은 그대로 풀린다.
      const named = memberNameMap(members);
      const unnamed = [...new Set(expenseRows.map((row) => String(row?.user_id || "").trim()).filter((id) => id && !named[id]))];
      const calls = treasurerCompleteCallsV229158({ embedded: roster.embedded, memberIds: members.map((m) => m.user_id), unnamedIds: unnamed });
      if (calls > treasurerCompleteLimitV229158(env) || treasurerLookupCallsV229158(unnamed) > treasurerBudgetLeftV229157(env)) return { refused: "unavailable" };
      const former = await treasurerFormerNamesV229157(env, expenseRows, members);
      const names = householdPersonLabels(members, former, order);
      const nameOf = (id) => names.get(id) || "구성원";
      const roleOf = new Map(safeArray(members).filter((m) => m?.user_id).map((m) => [String(m.user_id).trim(), String(m.role || "member").toLowerCase()]));
      const selection = treasurerSelectionV229158({ ask, order, base, payers, roleOf, expenseRows, useSet: true, inputError: null });
      // 폼을 연 뒤 후보에서 빠진 사람(나간 구성원 등)은 ‘바뀜’, 꼴이 틀린 값은 고른 값 오류다.
      if (selection.inputError) return { refused: selection.inputError.code === "unknown_person" ? "changed" : "invalid" };
      const { people, rules, basis, calcRows } = selection;
      const model = treasurerModelV229157({ rows: calcRows, order, participants: people, basis, rules });
      const digest = await treasurerPreviewDigestV229158({ ask, order, roleOf, people, rules, basis, calcRows, expenseRows });
      if (digest !== previewDigest) return { refused: "changed" };
      if (model.error || !(model.total > 0)) return { refused: "invalid" };
      // V22.9.158 (Codex 재검토 P2-e): 찾은 항목(가장 최근 것)의 id 를 돌아갈 주소에 싣는다 — 돌아온 화면이 그 항목을 알리고 펼친다.
      const same = [...history].reverse().find((item) => treasurerHistoryStrictV229158(item) && item.status === "completed" && item.rows_digest === digest);
      if (same) return { duplicate: true, id: same.id };
      const entry = treasurerHistoryEntryV229158({ ask, model, order, people, rules, calcRows, expenseRows, nameOf, digest, note, userId });
      // V22.9.158 (Codex 처음 검토 P2-4): 취소 칸이 붙을 자리를 남긴 상한 — 취소한 뒤에도 32 KB 안이다.
      if (treasurerByteLengthV229157(JSON.stringify(entry)) > TREASURER_HISTORY_MAX_BYTES_V229158 - TREASURER_CANCEL_ROOM_V229158) return { refused: "too_large" };
      assertFresh();
      spendWrite();
      writing = true;
      await writeSettlementHistoryV229158(env, settlementHistoryKey(hid), historyRead, settlementHistoryForSave([...history, entry]));
      return { saved: true };
    }), { keepLeaseOnError: (err) => writing && settlementHistoryWriteUncertainV229158(err) });
  } catch (err) {
    rememberOpsEvent({ kind: "treasurer_complete_failed", severity: "warn", path: "/my/settlement/treasurer-complete", method: "POST", detail: safeError(err) });
    // V22.9.158 (Codex 처음 검토 P2-3·P1-2·P2-1): 잠금 바쁨·몫 막힘(확인하지 못함)·겹침·결과 모름·그 밖의 실패를 나눈다.
    return backTo(`err=treasurer_complete_${treasurerFailureCodeV229158(err, { writing, budgetCode: "unavailable" })}`);
  }
  if (outcome?.off) return redirectResponse(settlementHref);
  if (outcome?.duplicate) return backTo(`msg=treasurer_complete_duplicate&dup=${encodeURIComponent(outcome.id)}`, "saved");
  if (outcome?.refused) return backTo(`err=treasurer_complete_${outcome.refused}`);
  return backTo("msg=treasurer_complete_saved", "saved");
}

// ── V22.9.158 취소·지우기(POST /my/settlement/treasurer-history — 총무 정산 이력 줄의 단추) ──
// 총무 항목만: 완료 → 취소(status cancelled + cancelled_by·cancelled_at), 취소 → 지우기(배열에서 뺀다). 지금 달 정산 항목·표식은 거절한다(환불 잠금을 지킨다).
// 확인 순서·잠금·잠금 안 스위치 다시 읽기는 완료와 같다. 폼은 범위 칸(돌아갈 화면)·항목 id·동작·확인 체크만 싣는다.
async function handleTreasurerHistoryPostV229158(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const params = treasurerFormParamsV229157(await request.formData());
  const householdId = String(params?.get("household_id") || "").trim();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!params || !selected || String(selected.id) !== householdId) return redirectResponse("/my?err=no_household");
  const hid = String(selected.id);
  const month = validMonth(String(params.get("month") || "")) || currentMonthKst();
  const settlementHref = `/settlement-summary?household_id=${encodeURIComponent(hid)}&month=${encodeURIComponent(month)}`;
  if (!(await treasurerEnabledV229157(env, hid))) return redirectResponse(settlementHref);
  const ask = treasurerAskV229157(params, { month, today: formatDate(nowKstDate()) });
  const backTo = (extra) => redirectResponse(treasurerBackLocationV229157(hid, { ...ask, set: false }, month, extra));
  if (!canManageMyHousehold(selected.role)) return backTo("err=treasurer_history_manage");
  const action = treasurerSingleV229158(params, "action");
  const entryId = treasurerSingleV229158(params, "entry");
  const confirmed = treasurerSingleV229158(params, "confirmed");
  if (ask.error || action === null || entryId === null || confirmed === null || !["cancel", "delete"].includes(action) || !treasurerIdAcceptableV229157(entryId)) {
    return backTo("err=treasurer_history_invalid");
  }
  if (confirmed !== "yes") return backTo("err=treasurer_history_confirm");
  let outcome;
  // 이력 쓰기를 보낸 뒤인지(그 쓰기의 결과를 모를 때만 ‘결과 모름’ — P2-3).
  let writing = false;
  try {
    // V22.9.158 (Codex 처음 검토 P2-1): 완료와 같이 잠금을 잡은 작업이 처음부터 이력 쓰기·잠금 풀기 몫을 예약한다. 결과 모름이면 잠금을 시한에 맡긴다(재검토 P1).
    outcome = await withHouseholdSettingsRmw(env, hid, ({ assertFresh }) => treasurerWithTailReserveV229158(env, async ({ spendWrite }) => {
      // V22.9.158 (Codex 처음 검토 P1-1·P1-2): 버전 확인 읽기 — 아래 쓰기는 읽은 버전 그대로일 때만. 세 갈래가 모두 끝난 뒤에 첫 실패를 던진다(재검토 P2-a).
      const [state, role, historyRead] = await settleAllInOrderV229158([
        treasurerStateV229157(env, hid, { strict: true }),
        getHouseholdMemberRoleStrict(env, userId, hid),
        readSettlementHistoryV229158(env, settlementHistoryKey(hid)),
      ]);
      if (!state.on) return { off: true };
      if (!canManageMyHousehold(role)) return { refused: "manage" };
      const history = parseJsonArraySettingStrict(historyRead.value, "settlement_history_json_invalid");
      // V22.9.158 (Codex 처음 검토 P2-6): 알아볼 수 없는 원소가 있으면 쓰지 않는다(원본 그대로).
      if (!history.every(treasurerHistoryRecognizedV229158)) return { refused: "unrecognized" };
      const found = [];
      history.forEach((item, index) => { if (item && typeof item === "object" && item.id === entryId) found.push(index); });
      if (found.length !== 1) return { refused: "missing" };
      const index = found[0];
      const item = history[index];
      // V22.9.158 (Codex 처음 검토 P1-3): 엄격한 판정의 총무 항목만 — month 칸이 붙은 항목 등은 달 정산처럼 거절한다(환불 잠금을 지킨다).
      if (!treasurerHistoryStrictV229158(item)) return { refused: "month" };
      let next;
      if (action === "cancel") {
        if (item.status !== "completed") return { refused: "cancel_state" };
        // 취소는 크기로 거절하지 않는다 — 완료할 때 취소 칸 자리를 남겨 두었다(P2-4).
        next = history.map((value, at) => (at === index ? { ...item, status: "cancelled", cancelled_by: userId, cancelled_at: new Date().toISOString() } : value));
      } else {
        if (item.status !== "cancelled") return { refused: "delete_state" };
        next = history.filter((_, at) => at !== index);
      }
      assertFresh();
      spendWrite();
      writing = true;
      await writeSettlementHistoryV229158(env, settlementHistoryKey(hid), historyRead, settlementHistoryForSave(next));
      return { done: action };
    }), { keepLeaseOnError: (err) => writing && settlementHistoryWriteUncertainV229158(err) });
  } catch (err) {
    rememberOpsEvent({ kind: "treasurer_history_failed", severity: "warn", path: "/my/settlement/treasurer-history", method: "POST", detail: safeError(err) });
    // V22.9.158 (Codex 처음 검토 P2-3·P1-2): 잠금 바쁨·겹침·결과 모름·그 밖의 실패를 나눈다(몫 막힘은 ‘바꾸지 못함’).
    return backTo(`err=treasurer_history_${treasurerFailureCodeV229158(err, { writing, budgetCode: "failed" })}`);
  }
  if (outcome?.off) return redirectResponse(settlementHref);
  if (outcome?.refused) return backTo(`err=treasurer_history_${outcome.refused}`);
  return backTo(outcome?.done === "cancel" ? "msg=treasurer_history_cancelled" : "msg=treasurer_history_deleted");
}
// @build:exports-start
export {
  handleTreasurerCompletePostV229158, handleTreasurerDefaultsPostV229157,
  handleTreasurerHistoryPostV229158, handleTreasurerSettlementPageV229157,
  treasurerDefaultsKeyV229157, treasurerEntryCardV229157, treasurerHistoryItemV229158,
  treasurerSettlementHistoryRowV229158, treasurerSettlementSettingsV229157, treasurerStateV229157,
  treasurerSwitchKeyV229157, treasurerSwitchValueV229157,
};
// @build:exports-end
