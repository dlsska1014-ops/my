// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { quickInputDate } from "../client/shared-input-parsers.js";
import { foldInputWidth } from "../client/shared-input-nlu.js";
import { parseStrictSettingsObject, safeError, withSettingsRmwLease } from "../runtime/leases.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import { refundLinkCountForRow } from "../features/settlement-refund-links.js";
import { canManageMyHousehold } from "../my/access-control.js";
import {
  KAKAO_QR_MESSAGE_MAX_V229127, isDefiniteStorageFailure, isUncertainStorageWrite,
} from "./response-builders.js";
import {
  KAKAO_DELETE_WORD_V4, KAKAO_EDIT_AMOUNT_V4, KAKAO_EDIT_JOSA_VERB_V4, KAKAO_EDIT_ORDER_VERB_V4,
  KAKAO_EDIT_VERB_V4,
} from "./edit-vocabulary.js";
import {
  kakaoNumberAmountDeleteV229185, kakaoShiftedTargetV229185, stripKakaoNowNumberV229185,
} from "./shifted-number-v229185.js";
import { kakaoMovedIdsV229194 } from "./moved-number-v229194.js";
import {
  KAKAO_EDIT_RO_WORD, KAKAO_EDIT_TWO_AMOUNTS, SESSION_TTL_MS, compact, isExactKakaoEditFieldStart,
  isKakaoClearAmount, isSessionExpired, startsWithKakaoEditField,
} from "./edit-state-machine.js";
import { getKakaoBotGroupKey } from "./group-links-first-record.js";
import { stableShortHash } from "./identity-chat-first.js";
import { supabase } from "../data/supabase-client.js";
import { isKakaoDayListTalkV229185, isKakaoStopTalkV229185 } from "./plain-talk-v229185.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { addDays, detectPaymentMethod, formatDate, nowKstDate } from "../nlu/date-payment.js";
import {
  TX_CONDITIONAL_EDIT_COLUMNS_V22994, deleteTransactionIfUnchanged, deleteTransactionWithAudit,
  numberWithCommas, txConditionalEditSameV22994,
} from "../domain/transactions-core.js";
// @build:imports-end

function kakaoEditConversationScope(payload = {}) {
  return getKakaoBotGroupKey(payload) || "direct";
}

// 세션 키는 방(단톡방 또는 1:1)과 카카오 사용자 조합. 같은 방의 다른 가족이
// 동시에 다른 항목을 수정해도 세션이 충돌하지 않는다.
function kakaoEditSessionKeyV4(kakaoUserKey = "", payload = {}) {
  return `kakao_edit_v4:${stableShortHash(kakaoEditConversationScope(payload))}:${String(kakaoUserKey || "").slice(0, 120)}`;
}

// 반복 가드(checkKakaoRepeatGuard)가 세션 중 입력을 삼키지 않도록 하는
// 인메모리 힌트. 가드 맵과 같은 isolate 수명을 가지므로 신뢰 수준이 동일하다.
const AB_KAKAO_EDIT_SESSION_HINTS = new Map();

function kakaoEditSessionHintKey(kakaoUserKey = "", payload = {}) {
  return `${String(kakaoUserKey || "").slice(0, 80)}|${stableShortHash(kakaoEditConversationScope(payload))}`;
}

function hasKakaoEditSessionHint(kakaoUserKey = "", payload = {}) {
  const at = AB_KAKAO_EDIT_SESSION_HINTS.get(kakaoEditSessionHintKey(kakaoUserKey, payload)) || 0;
  return !!at && Date.now() - at < SESSION_TTL_MS + 60 * 1000;
}

async function getKakaoEditSessionV4(env, kakaoUserKey = "", payload = {}, snapshotRaw = undefined) {
  // Failed state reads must not reroute a numeric edit reply into a new transaction.
  const raw = snapshotRaw === undefined ? await getSettingValueStrict(env, kakaoEditSessionKeyV4(kakaoUserKey, payload)) : snapshotRaw;
  if (!raw) return null;
  try {
    const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || !obj.entryNo || !obj.entryId || !obj.step) return null;
    // T6: 시간이 지난 세션은 반복 가드를 끄는 힌트를 다시 켜지 않는다. 호출부가 없는 것으로 보고 지운다.
    if (!isSessionExpired(obj)) AB_KAKAO_EDIT_SESSION_HINTS.set(kakaoEditSessionHintKey(kakaoUserKey, payload), Date.now());
    return obj;
  } catch (err) {
    return null;
  }
}

// V22.9.126 FC-19(3차 검토): 저장된 세션이 없어 정리 쓰기를 건너뛸 때도 이 isolate 의 힌트는 쓰기 때처럼 지운다(반복 방지·늦은 답 판정이 예전과 같다).
function clearKakaoEditSessionHintV229126(kakaoUserKey = "", payload = {}) {
  AB_KAKAO_EDIT_SESSION_HINTS.delete(kakaoEditSessionHintKey(kakaoUserKey, payload));
}

// I6: reply 전송과 세션 저장은 원자적 쌍 — 저장 실패를 조용히 삼키면
// lastBotMsg·repeatCount가 무력화되어 루프가 재발하므로 여기서는 throw를 허용한다.
// V22.9.181(Codex 재검토 P1-05): 창을 적을 때마다 새 식별값(rev)을 싣는다 — 아래 조건부 쓰기가 ‘읽은 그 창’ 을 이것으로 안다. 예전에는 마지막으로 쓴 시각만 봐서, 시각을 그대로 두는 쓰기(지운
// 분류를 뺀 목록 갱신)나 같은 밀리초의 쓰기 뒤에도 늦은 요청이 앞 목록·단계로 덮었다(새 목록의 ‘3’ 이 다른 분류가 됐다). 앞 판은 이 칸을 읽지 않는다.
const kakaoEditWindowValueV229181 = (session) => JSON.stringify({ ...session, rev: crypto.randomUUID().slice(0, 8) });

async function saveKakaoEditSessionV4(env, kakaoUserKey = "", payload = {}, session = null) {
  const hintKey = kakaoEditSessionHintKey(kakaoUserKey, payload);
  if (session) AB_KAKAO_EDIT_SESSION_HINTS.set(hintKey, Date.now());
  else AB_KAKAO_EDIT_SESSION_HINTS.delete(hintKey);
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: kakaoEditSessionKeyV4(kakaoUserKey, payload), value: session ? kakaoEditWindowValueV229181(session) : "" }),
  });
}

// V22.9.181 R2: 이 요청이 읽은 그 창이 그대로인가를 묻는 조건(주소). 창의 글 전체를 싣지 않는다(기록 줄·지난 답이 들어 길다) — 창마다 다른 기록 id 와 마지막으로 쓴 시각(ms), 쓰기마다 다른 식별값(rev — 앞 판이 연 창에는 없다)을 본다.
function kakaoEditWindowFilterV229181(kakaoUserKey = "", payload = {}, session = {}) {
  const params = new URLSearchParams({ key: `eq.${kakaoEditSessionKeyV4(kakaoUserKey, payload)}` });
  params.append("value", `like.*"entryId":${JSON.stringify(String(session.entryId))}*`);
  if (Number(session.updatedAt) > 0) params.append("value", `like.*"updatedAt":${Number(session.updatedAt)}*`);
  if (/^[0-9a-f]{8}$/.test(String(session.rev || ""))) params.append("value", `like.*"rev":"${session.rev}"*`);
  return params;
}

// V22.9.181(Codex 처음 검토 P1-03): 열린 창의 다음 단계는 이 요청이 읽은 그 창이 그대로일 때만 적는다(쓰기 한 번 — 호출 수는 예전과 같다). 예전에는 조건 없이 적어, 그사이 다른 요청
// (‘예산설정’)이 닫은 창을 되살렸고, 이어서 고른 ‘전체 월 예산’ 이 그 기록의 내용이 됐다. 적었으면 true, 창이 닫혔거나 바뀌었으면 false(쓰지 않는다). 저장소 실패는 예전처럼 던진다.
async function saveKakaoEditStepV229181(env, kakaoUserKey = "", payload = {}, stored = {}, session = {}) {
  const rows = await supabase(env, `/rest/v1/accountbook_settings?${kakaoEditWindowFilterV229181(kakaoUserKey, payload, stored)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value: kakaoEditWindowValueV229181(session) }) });
  if (Array.isArray(rows) && rows.length) { AB_KAKAO_EDIT_SESSION_HINTS.set(kakaoEditSessionHintKey(kakaoUserKey, payload), Date.now()); return true; }
  // 같은 단추를 두 번 눌러 먼저 온 쪽이 같은 물음을 이미 적어 두었으면(같은 기록·단계·칸·확인할 값·글·목록 — Codex 재검토 P2-04: 확인할 값이 다르면 ‘네’ 가 다른 값을 적는다) 그 물음이 열려 있는 것이다 — 예전처럼 같은 물음을 보인다. 이 읽기는 적지 못했을 때만 한다.
  const now = await getKakaoEditSessionV4(env, kakaoUserKey, payload).catch(() => null);
  const asked = (window) => JSON.stringify([String(window?.entryId || ""), window?.step || "", window?.field || "", window?.pendingField || "", window?.pendingValue ?? null, window?.askedText || "", window?.lastBotMsg || "", window?.valueOptions || null]);
  return !!now && asked(now) === asked(session);
}

// V22.9.181 R2(A5-02·A7-04·A7-10): 다음 말을 받을 물음(예산 메뉴·가계부 고르기·예산 확인)을 열기 전에 이 대화의 열린 수정 창을 닫는다. 예전에는 창이 남아 그 물음의 답을 먼저
// 받았다 — ‘예산설정 → 전체 월 예산’ 이 01번 내용이 되고, ‘가계부전환 → 7’ 이 01번을 지웠다. 읽은 그 창일 때만 비운다(그사이 다른 기록의 창이 열렸으면 그 창을 지우지 않는다).
// 시간이 지난 창도 비운다(남아 있으면 가계부 고르기의 ‘1번’ 을 지난 수정의 답으로 알렸다). 읽지 못했거나 닫지 못했으면 ok: false — 부르는 곳은 새 물음을 열지 않고
// 아래 글로 답한다. line = 아직 살아 있던 창을 닫았을 때 그 물음에 붙일 한 줄. DB 는 읽기 한 번, 창이 있으면 쓰기 한 번. kakaoUserKey 가 빈 글이면 볼 것이 없다(이 말을
// 열린 창에 이미 물은 길 — skill-handler.js).
const KAKAO_EDIT_WINDOW_STUCK_TEXT_V229181 = "수정 창을 닫지 못해 다음 단계로 넘어가지 않았어요. ‘취소’를 보낸 뒤 다시 시도해 주세요.";
async function closeKakaoEditWindowV229181(env, kakaoUserKey = "", payload = {}) {
  if (!kakaoUserKey) return { ok: true, line: "" };
  try {
    const session = await getKakaoEditSessionV4(env, kakaoUserKey, payload);
    if (session) {
      const rows = await supabase(env, `/rest/v1/accountbook_settings?${kakaoEditWindowFilterV229181(kakaoUserKey, payload, session)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value: "" }) });
      if (!Array.isArray(rows) || !rows.length) return { ok: false, line: "" };
    }
    clearKakaoEditSessionHintV229126(kakaoUserKey, payload);
    return { ok: true, line: session && !isSessionExpired(session) ? `열려 있던 ${session.entryNo}번 수정은 닫았어요.` : "" };
  } catch (_) {
    return { ok: false, line: "" };
  }
}

// V22.9.181 R2(A5-04·A7-11): 수정 창은 열 때 본 기록(일곱 칸과 고친 시각)을 들고 있다가, 고치거나 지우기 직전에 지금 기록과 견준다. 예전에는 고칠 때만 금액·고친 시각을 보고
// 지울 때는 보지 않아, 창을 연 뒤 남이 바꾼 기록을 ‘7’ 로 지웠다. 금액은 수로, 빈 값(null)과 빈 글("")은 다른 값으로 본다(저장소의 조건과 같은 기준).
function kakaoEditSeenV229181(row = {}, seq = 0) {
  return {
    originalLabel: kakaoRowLabel(row, seq),
    originalAmount: row.amount,
    originalRevision: row.updated_at || "",
    originalRow: Object.fromEntries(TX_CONDITIONAL_EDIT_COLUMNS_V22994.map((key) => [key, row[key] ?? null])),
  };
}
// "same" · "changed" · "unknown"(앞 판에서 연 창인데 견줄 값이 없다 — 배포 뒤 5분 동안만 있을 수 있다. 앞 판의 창도 고친 시각이 있으면 그것으로 견준다: 고칠 때마다 바뀐다).
function kakaoEditSeenStateV229181(session = {}, row = {}) {
  const revision = String(session.originalRevision || "");
  if (revision && String(row.updated_at || "") !== revision) return "changed";
  if (session.originalAmount != null && Number(row.amount) !== Number(session.originalAmount)) return "changed";
  const seen = session.originalRow;
  if (!seen || typeof seen !== "object") return revision ? "same" : "unknown";
  return TX_CONDITIONAL_EDIT_COLUMNS_V22994.every((key) => txConditionalEditSameV22994(key, row[key], seen[key])) ? "same" : "changed";
}

function kakaoEditUndoKeyV4(kakaoUserKey = "", payload = {}) {
  return `kakao_edit_undo_v4:${stableShortHash(kakaoEditConversationScope(payload))}:${String(kakaoUserKey || "").slice(0, 120)}`;
}

const KAKAO_EDIT_UNDO_TTL_MS = 24 * 60 * 60 * 1000;
// 삭제할 때마다 "복구 NN번"이라고 안내하므로, 여러 건을 지운 사람은 안내받은 번호를
// 하나씩 되돌릴 수 있다고 믿는다. 버퍼가 한 칸이면 두 번째 삭제가 첫 번째를 덮어써
// 첫 기록이 안내와 달리 영영 복구되지 않는다. 최근 삭제분을 쌓아 둔다.
const KAKAO_EDIT_UNDO_MAX = 10;
// V22.9.37 감사 NEW-4·NEW-9: 카카오 수정·삭제도 웹과 같은 감사 RPC 를 타며, 행위자는 요청한 사용자이고 종류는 "kakao" 다.
// (웹은 "user"·"admin", 예전 카카오 수정은 행위자 없는 "system" 이었다.)
const KAKAO_AUDIT_ACTOR_KIND = "kakao";
// T12: 복구는 지울 때 읽은 칸으로 행을 다시 만든다. source·household_id 가 빠지면 되살린 행의 출처가 사라진다.
const KAKAO_TX_SELECT_V4 = "id,household_id,user_id,source,source_user_key,type,amount,category,memo,payment_method,transaction_date,created_at,raw_text";
const KAKAO_TX_RESTORE_COLUMNS_V4 = KAKAO_TX_SELECT_V4.split(",");
// V22.9.141 (독립 검토 3): 수정 창이 기록을 읽는 곳(그날 목록·번호로 읽기·‘방금’ 대상)은 updated_at(운영 DB 의 set_transactions_updated_at 트리거가
// 고칠 때마다 now() 로 적는다)도 받는다. 첫 작업본은 이 칸을 읽지 않아 연 때의 고친 시각(originalRevision)이 늘 빈 값이었고, 쓰는 순간의 조건(strictExpected)에도
// updated_at 이 붙지 않아 금액만 견줬다 — 창을 연 사이 다른 사람이 내용·분류를 바꾸면 덮어썼다. 되살리기 칸(KAKAO_TX_RESTORE_COLUMNS_V4)에는 넣지 않는다.
const KAKAO_TX_EDIT_SELECT_V229141 = `${KAKAO_TX_SELECT_V4},updated_at`;

// 옛 버퍼는 `{ row, seq }` 한 건이었다. 배포 직후에도 그 값이 남아 있으므로 함께 읽는다.
function kakaoEditUndoItemsV4(obj) {
  if (!obj) return [];
  if (Array.isArray(obj.items)) return obj.items.filter((item) => item?.row?.id);
  return obj?.row?.id ? [{ row: obj.row, seq: Number(obj.seq || 0), expires_at: Number(obj.expires_at || 0) }] : [];
}

// S1: 복구 버퍼는 엄격하게 읽는다. 읽기 실패나 깨진 값을 빈 버퍼로 보면 다음 삭제가 버퍼를 새 항목
// 하나로 덮어써, 앞서 지운 기록을 되살릴 길이 사라진다(카카오 삭제는 실제 DELETE 다). 실패는 호출자까지 올린다.
async function readKakaoEditUndoItemsV4(env, kakaoUserKey = "", payload = {}) {
  const raw = await getSettingValueStrict(env, kakaoEditUndoKeyV4(kakaoUserKey, payload));
  const obj = parseStrictSettingsObject(raw, "kakao_edit_undo");
  const now = Date.now();
  return kakaoEditUndoItemsV4(obj).filter((item) => {
    const expires = Number(item.expires_at || obj?.expires_at || 0);
    return !expires || now <= expires;
  });
}

// S1: 같은 사람·같은 방의 삭제와 복구는 버퍼 하나를 읽고-고쳐-쓴다. 잠금 없이 두 삭제가 겹치면 한 건이 버퍼에서 빠진다.
function withKakaoEditUndoLeaseV4(env, kakaoUserKey = "", payload = {}, task) {
  return withSettingsRmwLease(env, `kakao-edit-undo-rmw:${stableShortHash(kakaoEditConversationScope(payload))}:${String(kakaoUserKey || "").slice(0, 120)}`, task);
}

// V22.9.181(Codex 재검토 P1-01): 값 맨 앞에 쓰기마다 다른 표식(mark — 앞 판은 읽지 않는다)을 싣고 돌려준다. onlyMark 를 넘기면 그 표식의 목록이 그대로일 때만 바꾼다 — 삭제가 거절된 뒤 앞
// 목록으로 되돌리는 쓰기가 늦게 반영되면(답을 잃고 잠금이 풀린 뒤) 그사이 지운 다른 기록의 복구 정보를 덮어 ‘복구할 삭제 기록이 없어요’ 가 됐다. 호출 수는 같다.
async function writeKakaoEditUndoItemsV4(env, kakaoUserKey = "", payload = {}, items = [], { onlyMark = "" } = {}) {
  const key = kakaoEditUndoKeyV4(kakaoUserKey, payload), mark = crypto.randomUUID().slice(0, 8);
  const value = items.length ? JSON.stringify({ mark, items, expires_at: Date.now() + KAKAO_EDIT_UNDO_TTL_MS }) : "";
  if (onlyMark) {
    const params = new URLSearchParams({ key: `eq.${key}`, value: `like.{"mark":"${onlyMark}",*` });
    await supabase(env, `/rest/v1/accountbook_settings?${params}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ value }) });
    return mark;
  }
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key, value }),
  });
  return mark;
}

// S1: 잠금 안에서 버퍼에 먼저 담고, 담긴 것을 확인한 뒤에만 지운다. 버퍼를 읽거나 쓰지 못하면 지우지 않는다.
// DELETE 단계의 오류에는 kakaoDeletePhase 를 달아 "결과 모름"과 "지우지 않음"을 호출부가 구분하게 한다.
// V22.9.104 J-9(Codex 검토 V102): role 은 지우는 사람의 지금 가계부 역할이다. 소유자·관리자가 아니고 카카오 기록 표시(source_user_key)가 없는
// 기록(웹에서 만든 내 기록 — 지출자로 내 기록을 가린다)은 위에서 읽은 일곱 칸(지출자 포함)이 그대로일 때만 지운다(조건부 삭제 함수, DB 요청 수 같음).
// 읽은 뒤 관리자가 지출자를 바꿨거나 다른 사람이 고쳤으면 지우지 않고, 버퍼를 앞의 값으로 되돌린 뒤 kakaoDeleteConflict 오류를 올린다.
// 카카오로 쓴 기록(source_user_key 있음)은 지출자가 바뀌어도 쓴 사람의 기록이라(isKakaoRowOwnedByRequesterV2254) 예전처럼 감사 삭제 함수로 지운다.
// role 을 모르면(빈 값) 구성원처럼 조건부로 지운다.
// V22.9.135 N-2(운영자 2026-11-21 — ‘구성원 누구나’): 구성원도 번호로 다른 사람의 기록을 지운다. 판정은 그대로다 — 웹에서 만든 기록은 누구 것이든 읽은 일곱 칸
// (지출자 = 읽은 사람)이 그대로일 때만 지우고, 카카오로 쓴 기록은 누구 것이든 소유자·관리자처럼 감사 삭제 함수로 지운다. 버퍼(되돌리기)는 지운 사람의 것이다.
// V22.9.181 R2: onlyUnchanged(수정 창의 삭제)면 누구 기록이든 읽은 일곱 칸 그대로일 때만 지운다 — 조건부 삭제 함수만 쓰고, 그 함수가 없으면 지우지 않는다.
// V22.9.185 N23: shift({ rows, householdId, date, seq, seenAt } — 번호로 지우는 말만)를 넘기면, 버퍼를 읽은 뒤·쓰기 전에 지우기 전 번호로 센 말인지 본다(shifted-number-v229185.js).
// 그러면 아무것도 쓰거나 지우지 않고 kakaoDeleteShifted 오류를 올린다 — 부르는 곳이 어느 기록인지 묻는다. 잠금 안의 읽기를 그대로 쓰므로 DB 호출이 늘지 않는다.
// V22.9.194: untoldV229194 = 지운 답이 그 번호를 이어받은 기록을 알리지 않는다(수정 창의 삭제·끝 번호). 복구 목록에 적어 두면, 뒤이어 같은 번호로 보낸 말에 다른 Worker 도 먼저 묻는다(moved-number-v229194.js).
async function deleteKakaoRowWithUndoV4(env, { kakaoUserKey = "", payload = {}, householdId = "", householdName = "", userId = "", role = "", onlyUnchanged = false, shift = null, untoldV229194 = false } = {}, row = {}, seq = 0) {
  return withKakaoEditUndoLeaseV4(env, kakaoUserKey, payload, async ({ assertFresh }) => {
    // V22.9.80 T-13: 환불 연결이 켜져 있으면 지우기 전에 이 기록의 연결 수를 함께 읽어 버퍼에 적는다(같은 단계라 왕복이 늘지 않는다).
    // 지우면 연결은 함께 지워지고 복구해도 되살아나지 않으므로 삭제·복구 답장이 그 사실을 말한다. 플래그가 꺼져 있으면 칸이 없다.
    const [previous, refundLinks] = await Promise.all([
      readKakaoEditUndoItemsV4(env, kakaoUserKey, payload),
      refundLinkCountForRow(env, String(row.household_id || householdId), row),
    ]);
    const shifted = shift ? kakaoShiftedByUndoV229185(previous, { ...shift, repeat: true }) : null;
    if (shifted) throw Object.assign(new Error("kakao_delete_shifted"), { kakaoDeleteShifted: shifted });
    // V22.9.191: 다른 분이 지웠거나 날짜를 옮겨 당겨진 번호(shownV229191), 이 대화가 보인 적이 없는 기록을 번호와 금액으로 지우는 말(unseenV229191)
    if (shift?.shownV229191 || shift?.unseenV229191) throw Object.assign(new Error("kakao_delete_shown"), { kakaoDeleteShifted: { shownV229191: shift.shownV229191, unseenV229191: shift.unseenV229191 === true } });
    // V22.9.194: 이 Worker 의 기억에는 없지만 최근 10분의 이력을 보면 그 번호가 다른 기록이었다(날짜를 옮김·다른 분이나 웹이 지움)
    const moved = shift?.movesV229194 ? kakaoMovedIdsV229194({ ...shift, moves: shift.movesV229194, items: previous }) : [];
    if (moved.length) throw Object.assign(new Error("kakao_delete_moved"), { kakaoDeleteShifted: { shownV229191: { ids: moved } } });
    const entry = { row: { ...row, household_id: row.household_id || householdId }, seq: Number(seq || 0), household_name: String(householdName || "").slice(0, 60), expires_at: Date.now() + KAKAO_EDIT_UNDO_TTL_MS, ...(untoldV229194 ? { untold: true } : {}), ...(refundLinks === undefined ? {} : { refund_links: refundLinks }) };
    // 같은 기록을 두 번 담지 않는다. 나머지는 최근 삭제가 앞에 오도록 쌓는다.
    const items = [entry, ...previous.filter((item) => String(item?.row?.id || "") !== String(row.id || ""))].slice(0, KAKAO_EDIT_UNDO_MAX);
    assertFresh();
    const mark = await writeKakaoEditUndoItemsV4(env, kakaoUserKey, payload, items);
    assertFresh();
    const guardSpender = onlyUnchanged || (!canManageMyHousehold(role) && !String(row.source_user_key || "").trim());
    let outcome = "deleted";
    try {
      // V22.9.37 감사 NEW-4: 직접 DELETE 대신 웹과 같은 감사 RPC 로 지운다. accountbook_transaction_audit 에 지운 행과
      // 행위자가 남는다. RPC 도 실제 DELETE 이므로 복구는 예전처럼 버퍼의 행을 같은 id 로 다시 넣는다.
      if (guardSpender) outcome = await deleteTransactionIfUnchanged(env, row, String(row.household_id || householdId), { actorUserId: userId || null, actorKind: KAKAO_AUDIT_ACTOR_KIND, onlyConditional: onlyUnchanged });
      else await deleteTransactionWithAudit(env, row.id, String(row.household_id || householdId), { actorUserId: userId || null, actorKind: KAKAO_AUDIT_ACTOR_KIND });
    } catch (err) {
      // V22.9.181(Codex 처음 검토 P2-02): 저장소가 분명히 거절해 지우지 않았으면 먼저 담아 둔 이 기록을 복구 목록에서 뺀다. 예전에는 남아, 이어서 보낸 ‘복구’ 가 지우지 않은 이 기록을
      // 되살렸다고 답하고 앞서 지운 기록은 그대로였다. 결과를 모르면(시간 초과·끊김) 지웠을 수 있으므로 남긴다. 되돌리는 쓰기는 방금 쓴 목록이 그대로일 때만 바꾼다(위 onlyMark).
      if (isDefiniteStorageFailure(err)) { try { assertFresh(); await writeKakaoEditUndoItemsV4(env, kakaoUserKey, payload, previous, { onlyMark: mark }); } catch (_) {} }
      throw Object.assign(new Error(`kakao_delete_failed: ${safeError(err)}`, { cause: err }), { kakaoDeletePhase: true });
    }
    if (outcome === "changed") {
      // V22.9.104 J-9: 지우지 않은 기록을 복구 목록에 남기지 않는다(‘복구’가 지금 기록을 옛 값으로 되돌리지 않게). 되돌리지 못해도 기록은 그대로다.
      try {
        assertFresh();
        await writeKakaoEditUndoItemsV4(env, kakaoUserKey, payload, previous, { onlyMark: mark });
      } catch (_) {}
      rememberOpsEvent({ kind: "record_edit_conflict", severity: "info", path: "/skill", method: "POST", detail: "kakao_delete_changed" });
      throw Object.assign(new Error("kakao_delete_conflict"), { kakaoDeleteConflict: true });
    }
    return entry;
  });
}

// V22.9.185 N23: 복구 목록으로 되짚은 ‘지우기 전 번호’ 판정(시계·되돌리기 기한은 여기서 붙인다).
function kakaoShiftedByUndoV229185(items = [], shift = {}) {
  return kakaoShiftedTargetV229185({ ...shift, items, now: Date.now(), ttlMs: KAKAO_EDIT_UNDO_TTL_MS });
}

function twoDigitSeq(n = 0) {
  return String(Math.max(0, Number(n || 0))).padStart(2, "0");
}

// T2: 오늘이 아닌 기록은 번호 앞에 날짜를 붙여 안내한다. 수정·삭제 명령이 이 접두를 그대로 받아들인다.
function kakaoEditDayPrefixV4(date = "") {
  const today = formatDate(nowKstDate());
  const m = String(date || "").match(/^(20\d{2})-(\d{2})-(\d{2})$/);
  if (!m || date === today) return "";
  // V22.9.179 Codex 처음 검토(제품 P1-2): 해를 빼는 것은 그 글을 이 명령 해석기(resolveKakaoEditDateV4 — 해 없는 날짜가 오늘보다 183일 넘게 뒤면 작년)로 다시 읽어
  // 같은 날일 때만이다(kakaoDayLabelV229179). 예전에는 올해이기만 하면 뺐다 — 1월에 올해 12월 15일 기록의 안내 ‘12월 15일 삭제 01번’ 이 작년 12월 15일의 01번을 지웠다.
  return `${kakaoDayLabelV229179(date)} `;
}

// V22.9.185 N31: 수정 창을 끝내며 알려 주는 한 줄 명령(‘👉 수정 01번 금액 13000’)에도 그 기록의 날짜를 붙인다. 예전에는 날짜가 빠져, 12월 20일 01번을 고치던 사람이 그대로 보내면 오늘의 01번이 바뀌었다.
function kakaoEditCommandHeadV229185(session = {}) {
  return `${kakaoEditDayPrefixV4(session.entryDate)}수정 ${session.entryNo}번`;
}

// N1·D4: 풀리지 않는 날짜 접두와 01 미만 번호는 아무것도 바꾸지 않고 거절한다.
function kakaoEditTargetRejectTextV4(target = {}) {
  if (target.dateError) return `‘${target.prefix || "날짜"}’ 날짜를 알아듣지 못해서 아무것도 바꾸지 않았어요.\n달력에 있는 날짜로 다시 보내 주세요.\n예: 그제 삭제 01번 · 7월 13일 수정 01번 금액 13000`;
  if (!target.latest && !(Number(target.seq) >= 1)) return "번호는 01번부터예요. 아무것도 바꾸지 않았어요.\n‘오늘기록’으로 번호를 확인해 주세요.";
  return "";
}

// T2: 무엇을 지웠는지 답장에 적는다. 번호는 지운 뒤 밀리므로 이름이 있어야 확인할 수 있다.
// V22.9.135 N-2: ownerSuffix — 다른 사람의 기록을 지웠으면 기록 줄 끝에 그 기록의 지출자(수입자) 이름 ‘ (이름)’ 을 붙인다(kakaoRowOwnerSuffixV229135).
// V22.9.185 N23: nextRow — 지운 번호를 이어받은 다음 기록(그날 목록의 바로 뒤). 있으면 번호가 당겨졌다고 끝 줄로 알린다.
function kakaoEditDeletedTextV4(row = {}, seq = 0, refundLinks = undefined, ownerSuffix = "", nextRow = null) {
  // V22.9.81 U-13: 번호를 모르는 기록(그날 목록 밖의 ‘방금 삭제’)은 번호 없이 적고 번호 없는 ‘복구’(가장 최근 삭제)로 안내한다.
  const numbered = Number(seq) >= 1;
  return `🗑️ ${kakaoEditDayPrefixV4(row.transaction_date)}${numbered ? `${twoDigitSeq(seq)}번 ` : ""}기록을 삭제했어요.\n${kakaoRowLabel(row, seq)}${ownerSuffix}\n되돌리려면: ${numbered ? `복구 ${twoDigitSeq(seq)}번` : "복구"}${kakaoRefundLinkUndoNoteV4(refundLinks, "delete")}${numbered ? kakaoShiftLineV229185(nextRow, seq) : ""}`;
}

// V22.9.185 N23: ‘번호가 하나씩 당겨졌어요 — 지금 01번 택시 · 5,600원’. 금액으로 끝나는 꼴이라 단톡방 변환이 기록을 되풀이한 줄로 알아본다(메모 속 명령에 봇 부르기를 붙이지 않는다).
function kakaoShiftLineV229185(nextRow = null, seq = 0) {
  return nextRow ? `\n번호가 하나씩 당겨졌어요 — 지금 ${twoDigitSeq(seq)}번 ${kakaoRowShortV229185(nextRow)}` : "";
}
// 기록 하나를 짧게: ‘메모 · 금액원’(메모는 20자까지).
function kakaoRowShortV229185(row = {}) {
  const memo = String(row.memo || row.raw_text || row.category || "").replace(/\s+/g, " ").trim() || "기록";
  return `${memo.length > 20 ? `${memo.slice(0, 19)}…` : memo} · ${kakaoIncomeMarkV4(row)}${numberWithCommas(row.amount)}원`;
}

// V22.9.80 T-13: 버퍼에 적은 환불 연결 수(refund_links)로 삭제·복구 답장에 붙일 한 줄. 칸이 없거나 0 이면 "".
function kakaoRefundLinkUndoNoteV4(refundLinks = undefined, phase = "delete") {
  if (refundLinks === undefined || refundLinks === 0) return "";
  if (refundLinks === null) {
    return phase === "delete"
      ? "\n환불 연결이 있었는지 확인하지 못했어요. 연결이 있었다면 함께 풀렸어요."
      : "\n환불 연결은 확인 불가예요. 연결이 있었다면 웹 정산 화면의 ‘환불·환급’에서 다시 연결해 주세요.";
  }
  const count = Math.max(0, Number(refundLinks) || 0);
  if (!count) return "";
  return phase === "delete"
    ? `\n이 기록에 있던 환불 연결 ${count}건도 함께 풀렸어요. 복구해도 연결은 되살아나지 않아요.`
    : `\n이 기록에 있던 환불 연결 ${count}건은 되살리지 않았어요. 웹 정산 화면의 ‘환불·환급’에서 다시 연결해 주세요.`;
}

// T2·S1: DELETE 결과를 모르면 다시 보내라고 하지 않는다. 다시 보내면 밀린 다음 번호가 지워진다.
// V22.9.148(6차 고침 중 찾은 것 — V148:C-73): 답 글과 관제 결과를 갈래마다 함께 돌려준다(부르는 곳은 nlu 를 그대로 넘긴다). 저장소가 거절했거나 되돌릴
// 준비를 하지 못했으면 저장 실패(delete_failed), 지웠는지 모르면 결과 모름(delete_uncertain), 다른 사람이 먼저 바꿔 지우지 않았으면 수정 창의 ‘그사이 바뀐
// 기록’ 처럼 처리함(handled). 앞 판들은 이 답들을 모두 ok 로 셌다(글에 ‘저장하지 못했어요’·‘저장 확인이 지연’ 이 없다). 답 글은 그대로다.
function kakaoEditDeleteFailedReplyV229148(err, row = {}, seq = 0) {
  const listCommand = `${kakaoEditDayPrefixV4(row.transaction_date) || "오늘 "}기록 보기`;
  // V22.9.104 J-9: 읽은 뒤 다른 사람이 이 기록을 바꿔(지출자 바뀜 포함) 지우지 않았다. 지워진 것이 없으니 ‘복구’ 를 권하지 않는다.
  if (err?.kakaoDeleteConflict) return { reply: `다른 사람이 이 기록을 먼저 바꿔서 지우지 않았어요.\n${kakaoRowLabel(row, seq)}\n‘${listCommand}’로 지금 기록을 확인해 주세요.`, nlu: "handled" };
  if (err?.kakaoDeletePhase && isUncertainStorageWrite(err)) {
    return { reply: `삭제 결과를 확인하지 못했어요.\n${kakaoRowLabel(row, seq)}\n같은 명령을 다시 보내면 다른 기록이 지워질 수 있어요. ‘${listCommand}’로 먼저 확인해 주세요.\n지워져 있으면 ‘${Number(seq) >= 1 ? `복구 ${twoDigitSeq(seq)}번` : "복구"}’로 되돌릴 수 있어요.`, nlu: "delete_uncertain" };
  }
  // NEW-4: 감사 RPC 가 분명히 거절(4xx)했으면 지워진 것이 없다. 버퍼 준비 실패와 구분해 말한다.
  if (err?.kakaoDeletePhase) {
    return { reply: `기록을 지우지 않았어요. 저장소가 삭제 요청을 거절했어요.\n${kakaoRowLabel(row, seq)}\n잠시 뒤 ‘${listCommand}’로 번호를 확인하고 다시 보내 주세요.`, nlu: "delete_failed" };
  }
  return { reply: `기록을 지우지 않았어요. 삭제를 되돌릴 준비를 하지 못했어요.\n잠시 뒤 ‘${listCommand}’로 번호를 확인하고 다시 보내 주세요.`, nlu: "delete_failed" };
}

// V22.9.148(Codex 7차 검토 — V148:C-77): 복구하지 못한 답의 관제 결과(답 글은 kakao/edit-flow-v4.js kakaoRestoreDelayedTextV4 — 그대로). 저장소가 넣기를 거절했거나
// 잠금이 겹쳐 이번 요청을 처리하지 않았으면 저장 실패(restore_failed), 넣었는지 모르는 쓰기는 결과 모름(restore_uncertain) — 위 삭제와 같은 결과다. 앞 판들은 이 답을
// ok 로 셌고(글에 판정 낱말이 없다), 6차 고침은 ‘처리함’ 으로 적었다.
// V22.9.148(Codex 8차 검토 — V148:C-91): 결과는 넣기의 단계로 정한다 — 복구 흐름이 실패한 결과마다 넣기의 결과를 모르는지(writeUnknown)를 적는다. 7차 고침은 마지막
// 오류로 정해 잠금 함수의 503(넣기를 시작하지 않음)을 결과 모름으로, 넣기의 결과를 모르는 채 다시 읽기까지 실패한 것을 그 읽기 오류로 저장 실패로 셌다.
function kakaoRestoreFailedNluV229148(outcome = {}) {
  return outcome.writeUnknown === true ? "restore_uncertain" : "restore_failed";
}

// T2: 수정 답장에 바뀐 기록을 적는다.
// V22.9.179(답 줄이기 설계서 4-0): ‘기록: 메모 · 금액원 · 12월 16일’ — 아래 기록 줄과 같은 가름(‘ · ’)이고 날짜는 명령과 같은 ‘월 일’ 꼴이다(해가 다르면 해까지).
function kakaoEditRecordLineV4(row = {}) {
  const memo = String(row.memo || row.raw_text || row.category || "").replace(/\s+/g, " ").trim() || "기록";
  const day = kakaoDayLabelV229179(row.transaction_date);
  return `기록: ${memo} · ${kakaoIncomeMarkV4(row)}${numberWithCommas(row.amount)}원${day ? ` · ${day}` : ""}`;
}

// V22.9.179: 날짜를 ‘12월 16일’(올해)·‘2025년 12월 16일’(다른 해)로 적는다. 오늘이어도 적는다(오늘이면 빈 글인 kakaoEditDayPrefixV4 와 다르다). 날짜 꼴이 아니면 "".
// V22.9.179 Codex 처음 검토(제품 P1-2): 해는 올해이고 해를 뺀 글(‘12월 15일’)을 수정·삭제·목록 명령의 해석기로 다시 읽어 같은 날일 때만 뺀다 — 해 없는 날짜는
// 오늘보다 183일 넘게 뒤면 작년으로 읽히므로(client/shared-input-parsers.js quickInputDate), 1월에 적은 올해 12월 기록은 ‘2026년 12월 15일’ 로 적는다.
// V22.9.179 Codex 재검토(제품 P1-1): 안내는 나중에 보낸다 — 오늘만이 아니라 오늘부터 30일 뒤(KAKAO_DAY_LABEL_SHELF_DAYS_V229179)에 보내도 같은 날로 읽힐 때만 해를 뺀다.
// 12월 31일에 적은 올해 1월 1일 기록의 안내 ‘1월 1일 삭제 01번’ 을 다음 날 보내면 새해 1월 1일의 01번을 지웠다. 해석은 오늘에서 멀어질수록 한쪽으로만 바뀌므로
// (해가 바뀌면 그해 날짜로, 183일 안으로 들어오면 그해로) 두 끝이 같으면 그 사이 날도 같다. 30일 뒤에 보내는 안내는 드물다(그 뒤로는 해를 붙인 목록 제목이 같은 날을 가리킨다).
const KAKAO_DAY_LABEL_SHELF_DAYS_V229179 = 30;
function kakaoDayLabelV229179(date = "") {
  const m = String(date || "").match(/^(20\d{2})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  const short = `${Number(m[2])}월 ${Number(m[3])}일`;
  const now = nowKstDate(), today = formatDate(now);
  const readsAs = (day) => quickInputDate(foldInputWidth(short), day) === date;
  return m[1] === today.slice(0, 4) && readsAs(today) && readsAs(formatDate(addDays(now, KAKAO_DAY_LABEL_SHELF_DAYS_V229179))) ? short : `${m[1]}년 ${short}`;
}

// T12: 지울 때 읽은 칸으로 행을 다시 만든다. 예전 버퍼에 source 가 없으면 카카오 기록으로 본다.
function kakaoRestoreRowV4(row = {}, fallbackHouseholdId = "") {
  const out = Object.create(null);
  for (const key of KAKAO_TX_RESTORE_COLUMNS_V4) if (row[key] !== undefined && row[key] !== null) out[key] = row[key];
  out.household_id = String(row.household_id || fallbackHouseholdId);
  out.source = String(row.source || "kakao_skill");
  return out;
}

// V22.9.76 카카오 감사 12: 목록 줄에서 수입을 지출과 구별한다. 예전에는 "01번 - 월급 / 2,500,000원 / - / 급여"처럼
// 지출과 똑같이 보였다. 금액 칸에 ‘수입’을 붙인다("01번 - 월급 / 수입 2,500,000원 / - / 급여"). 지출 줄의 모양은 그대로다.
function kakaoIncomeMarkV4(row = {}) { return row.type === "income" ? "수입 " : ""; }

// V22.9.179(사용자 2026-12-20 ‘톡방 답이 지저분하고 길다’ → 설계서 review 4-0·9-1 추천안): 기록 줄은 ‘01번 커피 · 4,500원 · 카드 · 카페/간식’ 이다.
// 예전 꼴 ‘01번 - 커피 / 4,500원 / - / 카페/간식’ 의 ‘ - ’·‘ / ’ 와 빈 칸(‘-’)을 뺐다. 결제수단은 적혀 있을 때만, 분류는 메모와 글자가 똑같으면 한 번만 적는다
// (분류가 없으면 ‘지출’·‘수입’ 을 채우지 않는다 — 수입은 금액 앞의 ‘수입 ’ 이 알린다). 메모와 금액 사이의 ‘ · ’ 는 숫자로 끝나는 메모(‘아이폰 16’)와 금액을
// 가르고, 단톡방 변환이 이 줄을 사용자 글로 알아보는 표식이다(response-builders.js KAKAO_GROUP_ECHO_LINE_V229134 — 메모 속 ‘삭제 01번’ 에 봇 부르기를 붙이지 않는다).
// V22.9.179 Codex 처음 검토(제품 P2-10): 메모·결제수단·분류의 줄바꿈과 겹친 빈칸은 빈칸 하나로 접는다 — 웹에서 줄을 바꿔 적은 메모(‘다시 보내⏎삭제 01번⏎차’)가
// 여러 줄이 되면 금액이 없는 앞 줄을 단톡방 변환이 봇 말로 읽어 ‘@말해가계부 삭제 01번’ 처럼 바꿨다(그날 목록은 이미 줄을 접었다).
function kakaoRowCoreV229179(row = {}) {
  const flat = (value) => String(value || "").replace(/\s+/g, " ").trim();
  const memo = flat(row.memo || row.raw_text || row.category) || "기록";
  const pay = flat(row.payment_method);
  const cat = flat(row.category);
  return `${memo} · ${kakaoIncomeMarkV4(row)}${numberWithCommas(row.amount)}원${pay && pay !== "-" ? ` · ${pay}` : ""}${cat && cat !== memo ? ` · ${cat}` : ""}`;
}

function kakaoRowLabel(row = {}, seq = 0) {
  // V22.9.81 U-13: 번호를 모르면(0) ‘00번’을 붙이지 않고 번호 없이 적는다.
  return `${Number(seq) >= 1 ? `${twoDigitSeq(seq)}번 ` : ""}${kakaoRowCoreV229179(row)}`;
}

// V22.9.148(Codex 7차 검토 — V148:C-82): 저장한 답(kakao/transaction-save.js)의 기록 줄 — 여러 건 저장의 줄과 번호를 모르는 한 건의 줄. 메모·결제수단·분류는
// 사용자가 정한 값이라 이 줄이 든 답은 만든 곳의 표시(saved)로 센다. 기록 줄 꼴(V22.9.179 부터 ‘… · 금액원 · …’)을 내는 함수는 이 모듈의 넷(kakaoRowLabel·
// kakaoEditRecordLineV4·아래 둘)과 그 바탕(kakaoRowCoreV229179)뿐이다 — 검사(validate-v229148-first-record 6-k C-64)가 이 함수들의 쓰임을 모두 따라가 답마다 결과를 적었는지 본다.
// V22.9.179: 여러 건 저장의 줄은 ‘• 커피 · 4,500원’(오늘이 아니면 ‘• 12월 15일 택시 · 12,000원’)이다 — 예전 ‘2026-12-16 · 지출 · 커피 / 4,500원 / -’ 에서 오늘 날짜·구분·
// 빈 결제수단을 뺐다. 수입은 금액 앞의 ‘수입 ’ 으로 알린다. 번호 없는 한 건의 줄은 목록 줄에서 번호만 뺀 것이다(예전에는 수입 표시가 없었다).
function kakaoSavedBulkRowLineV229148(row = {}) {
  // V22.9.179 Codex 처음 검토(제품 P2-10): 메모의 줄바꿈은 빈칸 하나로(kakaoRowCoreV229179 와 같다).
  const memo = String(row.memo || row.raw_text || row.category || "").replace(/\s+/g, " ").trim() || "기록";
  return `• ${kakaoEditDayPrefixV4(row.transaction_date)}${memo} · ${kakaoIncomeMarkV4(row)}${numberWithCommas(row.amount)}원`;
}
function kakaoSavedRowLineV229148(saved = {}) {
  return kakaoRowCoreV229179(saved);
}

function isKakaoRowOwnedByRequesterV2254(row = {}, userId = "", kakaoUserKey = "") {
  const sourceKey = String(row?.source_user_key || "").trim();
  if (sourceKey) return !!kakaoUserKey && sourceKey === String(kakaoUserKey);
  return String(row?.user_id || "") === String(userId || "");
}

// V22.9.80 T-10: 그날 가계부 기록을 오래된 순으로 500건까지만 읽는다(V22.9.134 까지는 내 기록만 읽은 뒤 걸렀다). 정확히 500건이 돌아오면 그날 뒤쪽 기록이 목록에
// 없을 수 있으므로, 돌려주는 배열의 dailyLimit 에 그 한도(500)를 달아 답장이 한 줄로 말하게 한다 — 더 읽는 요청은 하지 않는다(답장 4초 안).
const KAKAO_DAILY_ROW_LIMIT_V22980 = 500;
// V22.9.135 N-2(운영자 2026-11-21 — ‘구성원 누구나’): 하루 번호는 그날 가계부 기록 전체의 저장 순서다. 예전(V22.9.76~134)에는 기록한 사람마다
// 01번부터 따로 매겨, 다른 사람의 저장 답에 적힌 ‘삭제 02번’ 을 따라 보낸 사람에게는 다른 기록(또는 없는 번호)이었다. 이제 같은 가계부의 누구든
// 같은 번호로 같은 기록을 가리킨다. 고치고 지울 수 있는지는 부르는 곳이 역할과 구성원 권한(‘기록만’)으로 본다.
// userId·kakaoUserKey 는 더 이상 거르는 데 쓰지 않는다(부르는 곳의 꼴을 그대로 두려고 받기만 한다).
async function getDailyKakaoRows(env, householdId, userId, kakaoUserKey, date) {
  const rows = await getDailyKakaoRawRows(env, householdId, date);
  const all = rows.slice();
  all.dailyLimit = rows.length >= KAKAO_DAILY_ROW_LIMIT_V22980 ? KAKAO_DAILY_ROW_LIMIT_V22980 : 0;
  return all;
}

async function getDailyKakaoRawRows(env, householdId, date) {
  const params = new URLSearchParams();
  params.set("select", KAKAO_TX_EDIT_SELECT_V229141);
  params.set("household_id", `eq.${householdId}`);
  params.set("transaction_date", `eq.${date}`);
  params.set("order", "created_at.asc,id.asc");
  params.set("limit", String(KAKAO_DAILY_ROW_LIMIT_V22980));
  const rows = await supabase(env, `/rest/v1/transactions?${params.toString()}`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("kakao_daily_rows_invalid");
  return rows;
}

// V22.9.135 N-2: 그날 가계부 기록 전체에서의 번호(저장 순서). 0 = 목록에 없다.
function kakaoDailySeqFromRows(rows, row) {
  const all = safeArray(rows).slice();
  all.sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || String(a.id).localeCompare(String(b.id)));
  const index = all.findIndex(item => String(item.id) === String(row.id));
  return index >= 0 ? index + 1 : 0;
}

// V22.9.135: 그날 내 기록만 센 순서(V22.9.134 까지의 번호). 오늘의 첫 기록 답의 요약 단추(V22.9.123)를 사람마다 그날 첫 기록에 붙이는 데만 쓴다.
function kakaoOwnDailySeqFromRowsV229135(rows, row, userId, kakaoUserKey) {
  return kakaoDailySeqFromRows(safeArray(rows).filter((item) => isKakaoRowOwnedByRequesterV2254(item, userId, kakaoUserKey)), row);
}

// V22.9.135 N-2: 이 가계부의 기록이면 누가 남겼든 돌려준다. 고치기·지우기·되살리기를 해도 되는지는 부르는 곳이 역할과 구성원 권한으로 이미 봤다
// (예전에는 남이 남긴 기록이면 null 이라, 열어 둔 수정 창·복구가 ‘찾지 못했어요’ 로 끝났다). userId·kakaoUserKey 는 받기만 한다.
async function getKakaoRowById(env, householdId, userId, kakaoUserKey, id) {
  const params = new URLSearchParams();
  params.set("select", KAKAO_TX_EDIT_SELECT_V229141);
  params.set("id", `eq.${id}`);
  params.set("household_id", `eq.${householdId}`);
  params.set("limit", "1");
  const rows = (await supabase(env, `/rest/v1/transactions?${params.toString()}`, { method: "GET" })) || [];
  return rows[0] || null;
}

async function findDailyKakaoRowBySeq(env, householdId, userId, kakaoUserKey, date, seq) {
  // N1: 번호는 01 부터다. 00번을 01번으로, 빈 날짜를 오늘로 읽지 않는다.
  if (!(Number(seq) >= 1) || !date) return { row: null, rows: [] };
  const rows = await getDailyKakaoRows(env, householdId, userId, kakaoUserKey, date);
  return { row: rows[Number(seq) - 1] || null, rows };
}

async function dailySeqForKakaoRow(env, householdId, userId, kakaoUserKey, row = {}) {
  const rows = await getDailyKakaoRows(env, householdId, userId, kakaoUserKey, row.transaction_date || formatDate(nowKstDate()));
  return kakaoDailySeqFromRows(rows, row);
}

// V22.9.135: 저장 답의 번호. seq = 가계부 전체 번호, ownSeq = 내 기록만 센 번호(오늘의 첫 기록 판단에만 쓴다).
// 저장 답은 저장 전에 읽은 그날 목록(중복 확인용)을 넘기고, 그 목록이 없을 때만 저장한 뒤 읽는다(kakaoDailySeqPairV229135 — 저장소 호출 수는 V22.9.134 와 같다).
// 저장 전 읽기와 저장 사이에 다른 사람이 저장하면 seq 가 하나 어긋날 수 있다(transaction-save.js 의 설명 — 알고 둔 한계).
// 그날 읽은 범위가 한도(500건)에 닿았으면 둘 다 0 이다(번호를 모른다 — 예전과 같다). 읽은 목록에 그 기록이 없으면 끝에 더해 센다.
function kakaoDailySeqPairFromRowsV229135(rows, row = {}, userId = "", kakaoUserKey = "") {
  const list = safeArray(rows);
  if (list.length >= KAKAO_DAILY_ROW_LIMIT_V22980) return { seq: 0, ownSeq: 0 };
  const full = list.some((item) => String(item.id) === String(row.id)) ? list : [...list, row];
  return { seq: kakaoDailySeqFromRows(full, row), ownSeq: kakaoOwnDailySeqFromRowsV229135(full, row, userId, kakaoUserKey) };
}
async function kakaoDailySeqPairV229135(env, householdId, userId, kakaoUserKey, row = {}) {
  const rows = await getDailyKakaoRawRows(env, householdId, row.transaction_date || formatDate(nowKstDate()));
  return kakaoDailySeqPairFromRowsV229135(rows, row, userId, kakaoUserKey);
}

// V22.9.135 N-2: 기록 줄 끝에 붙이는 지출자(수입은 수입자) 이름 ‘ (이름)’. 이름표(memberNameMap)에 없으면 붙이지 않는다.
function kakaoRowOwnerSuffixV229135(row = {}, names = null) {
  const name = names ? String(names[String(row?.user_id || "")] || "").replace(/\s+/g, " ").trim() : "";
  return name ? ` (${name})` : "";
}

// V22.9.79: PostgREST 논리 조건의 값은 큰따옴표로 감싼다(쉼표·점·콜론·괄호가 든 키도 값 그대로 읽힌다). 따옴표와 역슬래시만 이스케이프한다.
function postgrestQuotedValueV22979(value = "") {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;
}

// V22.9.79: isKakaoRowOwnedByRequesterV2254 와 같은 규칙을 서버 조건으로 쓴다 — 기록에 source_user_key 가 있으면 그 키가 내 카카오 키일 때만 내 것이고,
// source_user_key 가 비어 있으면(null 또는 빈 문자열) user_id 가 나일 때 내 것이다. 서버 쪽 조건이라 limit 이 내 기록에만 걸린다.
// 반환은 [쿼리 이름, 값] 이거나, 가릴 기준이 하나도 없으면 null 이다(그때는 예전처럼 서버가 거르지 않는다).
function kakaoOwnerFilterV22979(userId = "", kakaoUserKey = "") {
  const byUser = userId ? `user_id.eq.${postgrestQuotedValueV22979(userId)},or(source_user_key.is.null,source_user_key.eq."")` : "";
  if (kakaoUserKey) return ["or", `(source_user_key.eq.${postgrestQuotedValueV22979(kakaoUserKey)}${byUser ? `,and(${byUser})` : ""})`];
  return byUser ? ["and", `(${byUser})`] : null;
}

// V22.9.79: 최근 기록 조회('최근 기록'·'내 기록'·'마지막', '방금 삭제·수정·지출자 변경'의 대상). 예전에는 가계부 전체의 최근 max(20, 5×개수)건을
// 읽은 뒤 내 것만 걸러서, 같은 가계부의 다른 구성원이 그 뒤로 20~50건을 넘게 저장했으면 내 기록이 창 밖이라 "아직 내가 기록한 내역이 없어요"/
// "삭제할 최근 기록이 없어요"가 나왔다. 이제 내 기록만 서버가 거르고 limit 이 그 위에 걸린다 — 조회는 한 번 그대로이고 읽는 줄은 더 적다.
// 서버가 조건을 거절하면(4xx — 운영 PostgREST 에서 이 문법을 실제로 돌려 본 적이 없다) 운영 이벤트를 남기고 예전 조회로 한 번 더 읽는다.
// 어느 쪽이든 마지막에 같은 규칙으로 한 번 더 거른다(서버 조건과 어긋난 줄이 있어도 남의 기록이 나가지 않는다).
// V22.9.116: touched = true 이면 저장 순서가 아니라 마지막으로 바뀐 순서(updated_at — 운영 DB 의 set_transactions_updated_at 트리거가
// 고칠 때마다 now() 로 적는다)로 읽고 그 칸을 함께 받는다. ‘방금’ 이 가리키는 기록을 정할 때만 쓴다(edit-flow-v4 resolveKakaoEditTargetRowV4).
// V22.9.141: 그 칸은 이제 늘 받는다(KAKAO_TX_EDIT_SELECT_V229141 — 이 줄로 연 수정 창도 연 때의 고친 시각을 기억한다). 순서만 touched 로 정한다.
async function getRecentKakaoOwnedTransactionsV2254(env, householdId, userId, kakaoUserKey, limit = 5, { touched = false } = {}) {
  const wanted = Math.max(1, Number(limit || 5));
  const query = (extra) => {
    const params = new URLSearchParams();
    params.set("select", KAKAO_TX_EDIT_SELECT_V229141);
    params.set("household_id", `eq.${householdId}`);
    params.set("order", touched ? "updated_at.desc" : "created_at.desc");
    if (extra) params.set(extra[0], extra[1]);
    params.set("limit", String(extra ? wanted : Math.max(20, wanted * 10)));
    return `/rest/v1/transactions?${params.toString()}`;
  };
  const ownerFilter = kakaoOwnerFilterV22979(userId, kakaoUserKey);
  let rows;
  try {
    rows = (await supabase(env, query(ownerFilter), { method: "GET" })) || [];
  } catch (error) {
    if (!ownerFilter || !isDefiniteStorageFailure(error)) throw error;
    rememberOpsEvent({ kind: "kakao_recent_owner_filter_rejected", severity: "warn", path: "/skill", method: "GET", detail: safeError(error) });
    rows = (await supabase(env, query(null), { method: "GET" })) || [];
  }
  return rows.filter((row) => isKakaoRowOwnedByRequesterV2254(row, userId, kakaoUserKey)).slice(0, wanted);
}

// V22.9.135 N-2: 이 사람이 이 가계부에서 마지막으로 고친 기록(누가 남긴 기록이든). 구성원도 다른 사람의 기록을 고치게 되어, 위의 touched(내 기록만)로는
// ‘수정 03번 금액 5000’ 으로 남의 기록을 고친 직후의 ‘방금 거 지워줘’ 를 알아보지 못한다 — V22.9.116 이 막은 일(고친 기록이 아니라 마지막에 저장한
// 기록을 묻지 않고 지움)이 남의 기록에서 다시 생긴다. 고치는 모든 길(카카오·웹, 감사 RPC accountbook_update_transaction_v227 와 조건부 저장)이 감사 기록에
// action 'update'·행위자·고친 기록 번호를 남기므로 그 최근 줄을 읽는다(색인 household_id, created_at desc).
// 그 뒤 지워진 기록은 ‘방금’ 의 후보가 아니다(내 기록의 바뀐 순서(V22.9.116)도 지운 기록은 세지 않는다 — 독립 검토 2026-11-21 2차: 고친 남의 기록이 지워진 뒤에도
// 다시 저장할 때까지 ‘방금’ 이 늘 물었다). 그래서 최근 감사 줄 몇 개(KAKAO_LATEST_EDIT_ROWS_V229135)를 읽고, 그 기록들이 지금도 이 가계부에 있는지
// 한 번에 다시 읽어(읽기 둘 — 이어서) 있는 것 가운데 가장 늦게 고친 기록을 지금 행으로 돌려준다(그 뒤 누가 또 고쳤거나 날짜를 바꿨어도 지금 값·날짜·번호로
// 보인다). 감사 줄에 적힌 고친 뒤의 값(after_value)은 쓰지 않는다 — 이 가계부에서 다시 읽어 찾은 기록만 믿는다.
// { row: 그 기록의 지금 행, at: 고친 시각 } 이고, 없으면 null 이다. 부르는 곳이 실패·늦음을 null 로 다룬다(그때는 V22.9.134 와 같다).
const KAKAO_LATEST_EDIT_ROWS_V229135 = 10;
async function getLatestKakaoEditByRequesterV229135(env, householdId = "", userId = "") {
  if (!householdId || !userId) return null;
  const params = new URLSearchParams();
  params.set("select", "transaction_id,created_at");
  params.set("household_id", `eq.${householdId}`);
  params.set("actor_user_id", `eq.${userId}`);
  params.set("action", "eq.update");
  params.set("order", "created_at.desc,id.desc");
  params.set("limit", String(KAKAO_LATEST_EDIT_ROWS_V229135));
  const rows = await supabase(env, `/rest/v1/accountbook_transaction_audit?${params.toString()}`, { method: "GET" });
  // 기록 번호(uuid)만 받는다 — 아래 in.(…) 목록에 그대로 넣기 때문이다.
  const edits = (Array.isArray(rows) ? rows : []).filter((entry) => /^[\w-]{1,64}$/.test(String(entry?.transaction_id || "")));
  if (!edits.length) return null;
  const ids = [...new Set(edits.map((entry) => String(entry.transaction_id)))];
  const live = new URLSearchParams({ select: KAKAO_TX_EDIT_SELECT_V229141, household_id: `eq.${householdId}`, id: `in.(${ids.join(",")})`, limit: String(ids.length) });
  const found = await supabase(env, `/rest/v1/transactions?${live.toString()}`, { method: "GET" });
  const byId = new Map((Array.isArray(found) ? found : []).map((row) => [String(row.id), row]));
  const latest = edits.find((entry) => byId.has(String(entry.transaction_id)));
  return latest ? { row: byId.get(String(latest.transaction_id)), at: String(latest.created_at || "") } : null;
}

// V22.9.159(제보 점검 2026-12-05 — K1): 하루 목록 말 끝의 ‘보여줘·알려줘’(‘어제 기록 보여줘’)도 받는다(예전에는 ‘보기’ 만 — 못 알아들음).
function isKakaoDailyListCommand(text = "") {
  const raw = normalizeText(text);
  if (isKakaoDayListTalkV229185(raw)) return true; // V22.9.185 N22: ‘어제 쓴 거 보여줘’·‘12/20 기록’·‘20일 기록’
  return /^(오늘|어제|그제|그저께|이번\s*달\s*\d{1,2}일|이달\s*\d{1,2}일|\d{1,2}\s*월\s*\d{1,2}\s*일?|20\d{2}[.\-/년\s]+\d{1,2}[.\-/월\s]+\d{1,2}일?)\s*(기록|내역|목록)(?:\s*(?:보기|보여줘|알려줘))?$/.test(raw) || /^(오늘기록보기|오늘기록|오늘내역|어제기록보기|어제기록|어제내역)$/.test(raw.replace(/\s+/g, ""));
}

function isKakaoEditGuideCommand(text = "") {
  return /^(수정가이드|수정 가이드|번호수정|번호 수정|챗봇수정|챗봇 수정)$/i.test(normalizeText(text));
}

// V22.9.93 Q-35: 고치는 말의 입구. 전각 숫자(‘０１번’)·점 자릿수(‘12.000원’)는 거래 문장과 같이 읽고, 끝 문장부호와 웃음 자모(‘바꿔줘.’·‘지워줘!!’·‘바꿔줘ㅠㅠ’)는 뗀다.
// 저장하는 원문은 받은 그대로 두려고 기록 해석에는 쓰지 않는다.
function kakaoEditInputTextV4(text = "") {
  return normalizeText(kakaoEditSessionTextV4(text)).replace(/[\s.!~…ㅠㅜㅎㅋ]+$/, "");
}

// V22.9.93 Q-64: 세션 답은 저장될 값이라 문장부호를 지우지 않는다. 지운 글을 넘겨 ‘H&M’ 이 ‘H M’, ‘신한카드(1234)’ 가 ‘신한카드’ 가 됐고 등록된 이름 ‘지훈(아빠)’ 을 찾지 못했다.
function kakaoEditSessionTextV4(text = "") {
  return String(text || "").replace(/[０-９，．：／－＋％（）]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/[\s.!~…ㅠㅜㅎㅋ]+$/, "");
}

function isKakaoEditCancelCommand(text = "") {
  return /^(취소|수정취소|수정 취소|그만|취소취소|선택취소|선택 취소)$/i.test(normalizeText(text)) || isKakaoStopTalkV229185(text); // V22.9.185 N25: 취소하는 말 한 벌
}

// ---- V4 최상위 명령 파서 (지침서 3장 1·2단계) ----
// "수정 NN번 [나머지]"가 표준 문법이고, 안내되어 온 레거시 "NN번 [나머지]"와
// 날짜 접두("어제 01번 …")도 같은 단일 경로로 흡수한다.

// V22.9.76 카카오 감사 3: "어제수정 01번 금액 5000"·"그제삭제 01번"·"10월20일수정 01번 …"처럼 띄어 쓰지 않은 날짜 접두도
// 뗀다. 예전에는 날짜를 못 떼서 수정 명령으로 알아보지 못했고, 금액이 있으면 새 지출로 저장됐다. 날짜 숫자 바로 뒤에
// 번호가 붙은 "10월 12번 삭제"는 "10월 1" + "2번"으로 잘못 떼지 않도록 일·띄어쓰기·수정 낱말이 있을 때만 뗀다.
function stripKakaoEditDatePrefixV4(text = "") {
  return normalizeText(text)
    .replace(/^(오늘|어제|그제|그저께|엊그제)\s+/, "")
    .replace(/^(오늘|어제|그제|그저께|엊그제)(?=수정|삭제|복구|\d{1,2}\s*번)/, "")
    .replace(/^(?:20\d{2}[.\-/년\s]+)?\d{1,2}\s*[월.\-/]\s*\d{1,2}(?:\s*일\s*|\s+|(?=수정|삭제|복구))(?=수정|삭제|복구|\d{1,2}\s*번)/, "")
    .trim();
}

// 날짜 힌트는 명령 "앞"에 붙은 접두부에서만 읽는다. 문장 전체에서 읽으면
// "수정 01번 날짜 어제"의 `어제`가 바꿀 값이 아니라 대상 기록의 날짜로 잡혀
// 어제의 01번을 건드리고도 "변경했어요"라고 답한다.
// N1·D4·N4: 날짜 접두와 수정 날짜 값은 같은 엄격한 해석기로 푼다. 달력에 없거나("6월 31일") 모르는 말
// ("엊그제", "7-10")이면 ""이다. 호출부는 ""를 오늘로 바꾸지 않고 거절하거나 다시 묻는다.
// V22.9.34: 새 기록은 "엊그제"를 이틀 전으로 읽지만, 기록을 고치거나 지우는 명령에서는 날짜가 모호하면
// 다른 날의 기록을 건드린다. 수정·삭제·복구의 날짜로는 "엊그제"를 받지 않고 다시 묻는다.
function resolveKakaoEditDateV4(text = "") {
  const raw = normalizeText(text);
  if (!raw || /엊그제/.test(raw)) return "";
  // V22.9.93 Q-86: 수정 날짜도 입구의 접기를 지난다(‘3일 전에’ 가 3일이 되고 ‘오늘 말고 어제’ 가 오늘이 됐다).
  return quickInputDate(foldInputWidth(raw), formatDate(nowKstDate()));
}

function splitKakaoEditDatePrefixV4(text = "") {
  const raw = normalizeText(text);
  const body = stripKakaoEditDatePrefixV4(raw);
  const prefix = body && raw.endsWith(body) ? raw.slice(0, raw.length - body.length).trim() : "";
  const date = prefix ? resolveKakaoEditDateV4(prefix) : "";
  return { body, prefix, date, dateError: !!prefix && !date };
}

// V22.9.185 N23: 번호 앞에 ‘지금’ 이 붙은 말(‘지금 삭제 02번’·‘지금 수정 02번 금액 5000’)의 ‘지금’ 은 떼고 읽고 그 표시(nowNumberV229185)를 남긴다. V22.9.191 부터 지우는 말과 고치는 말 모두 바로 앞 물음에
// 보인 그 기록일 때만 바꾸고, 아니면 지금 그 번호의 기록을 보이고 한 번 묻는다(edit-flow-v4.js kakaoConfirmedNumberV229191).
function parseKakaoDeleteCommandV4(text = "") {
  const said = normalizeText(text), raw = stripKakaoNowNumberV229185(said);
  if (!raw) return null;
  const { body, prefix, date: explicitDate, dateError } = splitKakaoEditDatePrefixV4(raw);
  const date = dateError ? "" : (explicitDate || formatDate(nowKstDate()));
  // V22.9.93 Q-25: 안내의 ‘삭제 01번’ 에서 ‘번’ 을 뺀 ‘삭제 01’ 이 ‘금액이 1원으로 읽혀’ 라는 답을 받았다.
  const m = body.match(/^(?:삭제|지워|지우기)\s*(\d{1,2})\s*번?$/) || body.match(KAKAO_SEQ_DELETE_V4);
  if (m) return { seq: Number(m[1]), latest: false, date, prefix, dateError, ...(raw === said ? {} : { nowNumberV229185: true }) };
  const priced = kakaoNumberAmountDeleteV229185(body); // ‘02번 9000원 삭제’ — 번호와 금액으로 지우는 말(shifted-number-v229185.js)
  if (priced) return { seq: priced.seq, latest: false, date, prefix, dateError, amountV229185: priced.amount };
  // V22.9.93 Q-25: ‘방금 거 지워줘’·‘방금꺼 삭제’·‘마지막 거 삭제해줘’·‘아까 거 삭제’·‘최근 기록 삭제’ 도 ‘방금 삭제’ 다(지운 기록은 ‘복구’ 로 되돌린다). ‘취소’ 는 지우지 않고 안내한다(isUndoCommand).
  if (KAKAO_LATEST_DELETE_V4.test(body)) {
    return { seq: 0, latest: true, latestWord: kakaoLatestWordV229167(body), date, prefix, dateError };
  }
  return null;
}

function parseKakaoRestoreCommandV4(text = "") {
  // V22.9.93 Q-25: 지운 뒤 바로 쓰는 ‘복구해줘’·‘방금 거 복구’·‘되돌려줘’ 도 ‘복구’ 다. 예전에는 ‘이해하지 못했어요’ 였다.
  const raw = normalizeText(text)
    // V22.9.185 N27: ‘되살려줘’·‘지운 거 복구해줘’·‘지운 거 살려줘’ 도 ‘복구’ 다(맨 ‘살려줘’ 는 우스갯말일 수 있어 받지 않는다).
    .replace(/^(?:방금|아까|마지막)?\s*(?:(?:지운|삭제한)\s*)?(?:거래|내역|거|것|건|꺼|기록|입력)?\s*(?:다시\s*)?(?=복구|되돌려|되살려)/, "")
    .replace(/^(?:다시|(?:방금|아까|마지막)?\s*(?:지운|삭제한)\s*(?:거래|내역|거|것|건|꺼|기록)?)\s*살려/, "복구")
    .replace(/^(?:되돌려|되살려)/, "복구")
    .replace(/\s*(?:해\s*)?(?:줘요?|주세요)$/, "");
  const m = raw.match(/^복구\s*(\d{1,2})?\s*번?$/) || raw.match(/^(\d{1,2})\s*번\s*복구$/);
  if (!m) return null;
  // "복구"만 보내면 가장 최근 삭제다. "복구 00번"은 그 뜻이 아니므로 따로 표시한다.
  return { seq: m[1] ? Number(m[1]) : 0, invalidSeq: m[1] !== undefined && !(Number(m[1]) >= 1) };
}

// V22.9.76 감사 B-2: 수정 세션의 메뉴·선택지에 "1번"·"6번 WIFI♥"·"1번 13000"처럼 답하는 말인지 본다.
// 옛 문법("N번 …" = 오늘의 N번 기록 수정)과 모양이 같아서, 열린 세션이 있으면 이 말을 세션에 먼저 넘긴다.
// 수정·삭제·복구 말이 들어 있거나 날짜로 시작하는 말은 기록을 고르는 명령이라 여기에 들지 않는다.
function isKakaoSessionSeqReplyV4(text = "") {
  const raw = normalizeText(text);
  return /^\d{1,2}\s*번(?:\s|$)/.test(raw) && !/(?:수정|삭제|제거|지워|지우기|복구)/.test(raw);
}

// V22.9.93 Q-24·Q-30: 끝맺음(KAKAO_EDIT_VERB_V4)과 금액 꼴(KAKAO_EDIT_AMOUNT_V4)은 edit-vocabulary 의 표를 쓴다.
const KAKAO_EDIT_VERB_ONLY_V4 = new RegExp(String.raw`^(?:내용\s*수정|${KAKAO_EDIT_VERB_V4})$`);
const KAKAO_EDIT_VERB_TAIL_V4 = new RegExp(String.raw`^(.+?)\s+${KAKAO_EDIT_VERB_V4}$`);
const KAKAO_EDIT_JOSA_VERB_TAIL_V4 = new RegExp(String.raw`^(.+?(?:으로|로))\s*${KAKAO_EDIT_JOSA_VERB_V4}$`);
// ‘01번 5000원 수정’ 처럼 ‘으로’ 가 없어도 고치는 말이다. 뒤에 다른 말이 이어지면(‘2번 만원으로 먹음’) 기록이다.
const KAKAO_SEQ_AMOUNT_EDIT_V4 = new RegExp(String.raw`^\d+\s*번(?:을|를)?\s*${KAKAO_EDIT_AMOUNT_V4}(?:\s*(?:으로|로)(?:\s*${KAKAO_EDIT_JOSA_VERB_V4})?|\s*${KAKAO_EDIT_VERB_V4})$`);
const KAKAO_AMOUNT_CHANGE_TAIL_V4 = new RegExp(String.raw`(?:[\d십백천만억]\s*원|\d|[만천])\s*(?:(?:으로|로)\s*(?:${KAKAO_EDIT_VERB_V4}|${KAKAO_EDIT_ORDER_VERB_V4}|다시(?:\s*(?:적어|써|넣어|입력해|기록해)\s*(?:줘요?|주세요)?)?|좀\s*부탁)|${KAKAO_EDIT_VERB_V4})$`);
// V22.9.93 Q-22·Q-30: ‘방금 12000원으로 바꿔줘’·‘마지막 거 13000원으로’·‘방금 거 5000원’ 은 방금 기록의 금액 고치기다. ‘방금 5000원’ 과 뒤에 다른 말이 이어지는 ‘방금 5000원으로 밥 먹음’ 은 기록이다.
const KAKAO_LATEST_AMOUNT_EDIT_V4 = new RegExp(String.raw`^(?:방금|아까|최근|마지막)\s*(?:(?:거|것|건|꺼|기록|입력)\s*${KAKAO_EDIT_AMOUNT_V4}(?:\s*(?:으로|로))?(?:\s*${KAKAO_EDIT_JOSA_VERB_V4})?|${KAKAO_EDIT_AMOUNT_V4}(?:\s*(?:으로|로)(?:\s*${KAKAO_EDIT_JOSA_VERB_V4})?|\s*${KAKAO_EDIT_VERB_V4}))$`);
// ‘방금 커피 5000원으로 수정’ 처럼 내용까지 말한 꼴. 앞을 짧게 잡아 ‘커피 1만 2천원으로’ 의 금액을 끝 낱말 ‘2천원’ 으로 자르지 않는다(Q-61).
const KAKAO_NAMED_AMOUNT_V4 = new RegExp(String.raw`^\S.*?\s(${KAKAO_EDIT_AMOUNT_V4})(?:\s*(?:으로|로))?$`);
const KAKAO_WHOLE_AMOUNT_V4 = new RegExp(String.raw`^${KAKAO_EDIT_AMOUNT_V4}(?:\s*(?:으로|로))?$`);
const KAKAO_EDIT_AMOUNT_VALUE_V4 = new RegExp(String.raw`^((?:금액|가격|얼마|액수|돈|값)\s+)?(${KAKAO_EDIT_AMOUNT_V4})\s*(?:으로|로)$`);
const KAKAO_SEQ_DELETE_V4 = new RegExp(String.raw`^(\d{1,2})\s*번(?:\s*(?:거|것|꺼|건|기록|입력))?(?:을|를)?\s*${KAKAO_DELETE_WORD_V4}$`);
const KAKAO_LATEST_DELETE_V4 = new RegExp(String.raw`^(?:(?:방금|마지막)\s*(?:거래|내역|거|것|건|꺼|기록|입력)?|(?:아까|최근)\s*(?:거래|내역|거|것|건|꺼|기록|입력))(?:을|를)?\s*${KAKAO_DELETE_WORD_V4}$`);
// V22.9.93 Q-23: ‘방금 거 카드로’·‘방금 거 외식으로’ 처럼 값만 있는 말도 방금 기록을 고치는 말이다.
const KAKAO_LATEST_VALUE_EDIT_V4 = /^(?:방금|아까|최근|마지막)\s*(?:거|것|건|꺼|기록|입력)\s+\S+(?:으로|로)$/;
// ‘아까’ 는 뒤에 ‘거’·‘기록’ 이 있을 때만 기록을 가리킨다(‘아까 내용 뭐였지’ 를 내용 고치기로 읽으면 안 된다).
const KAKAO_LATEST_HEAD_V4 = /^(?:방금|최근|마지막|아까\s*(?:거래|내역|거|것|건|꺼|기록|입력)(?=\s|$))/;

// V22.9.93 Q-36: ‘으로’ 를 ‘원’ 으로 바꾸는 일은 금액 꼴에만 한다. 끝 글자만 보고 바꿔 ‘세트1로’·‘7/3으로’·‘2로’ 에 ‘원’ 이 붙었다.
function kakaoEditAmountRestV4(rest = "") {
  const found = rest.match(KAKAO_EDIT_AMOUNT_VALUE_V4);
  if (!found) return rest;
  const head = found[1] || "", value = found[2].trim();
  if (!head && /^\d{1,2}(?:[./]\d{1,2})?$/.test(value)) return rest;
  return `${head}${value.replace(/\s*원$/, "")}원`;
}

// V22.9.93 Q-24: ‘01번을 12000원으로 수정’ 의 조사도 받는다. Q-45: ‘1번 기록 수정’·‘1번 거 금액 5000원’ 의 ‘기록’·‘거’ 도 번호의 일부다.
function kakaoEditSeqHeadV229185(body = "") {
  return body.match(/^수정\s*(\d{1,2})(?:\s*번(?:\s*(?:거|것|꺼|건|기록|입력)(?=\s|을|를|$))?(?:을|를)?\s*|\s+|$)(.*)$/) || body.match(/^(\d{1,2})\s*번(?:\s*(?:거|것|꺼|건|기록|입력)(?=\s|을|를|$))?(?:을|를|(?:은|는)(?=\s|$))?\s*(.*)$/);
}
// V22.9.185 N23: 번호로 고치는 말에서 번호 뒤의 글(‘어제 수정 02번 금액 5000’ → ‘금액 5000’).
const kakaoNumberEditRestV229185 = (text = "") => kakaoEditSeqHeadV229185(splitKakaoEditDatePrefixV4(stripKakaoNowNumberV229185(normalizeText(text))).body)?.[2]?.trim() || "";
// V22.9.191: 어느 기록인지 물은 답의 예문 — 받은 말을 그 기록의 지금 번호로 다시 적는다(날짜·‘지금’ 머리는 부르는 곳이 붙인다). 40자가 넘는 말은 옮기지 않고 수정 창을 여는 ‘수정 02번’ 만 적는다.
function kakaoEditAgainV229191(text = "", seq = 0) {
  const said = kakaoNumberEditRestV229185(text);
  return `수정 ${twoDigitSeq(seq)}번${said && said.length <= 40 ? ` ${said}` : ""}`;
}

// V22.9.186 K4: 되묻는 답의 단추 ‘방금 점심 8000 수정’(방금 + 내용 + 숫자 + 수정, 이 꼴만). 지우기·칸 이름보다 먼저 읽는다 — ‘메모장’·‘지우개’ 처럼 칸 이름이나 지우는 말로 시작하는 내용이 다른 뜻이 되지 않게(Codex 검토 P1-01).
// 내용이 칸 이름 그대로이거나(‘방금 금액 8000 수정’) 기록을 가리키는 말이거나(‘방금 거 8000 수정’) 번호면 예전처럼 읽는다. 바로 앞 기록의 내용이 그 말일 때만 고친다(edit-flow-v4.js handleKakaoEditCommandV4).
function parseKakaoLatestNamedFixV229186(raw = "") {
  const m = /^방금 (\S(?:.{0,18}\S)?) (\d{2,9}) 수정$/.exec(raw);
  if (!m || isExactKakaoEditFieldStart(m[1]) || /^(?:거래|내역|거|것|건|꺼|기록|입력)(?:을|를|은|는|이|가)?(?:\s|$)|^\d{1,3}\s?번/.test(m[1])) return null;
  return { seq: 0, latest: true, latestWord: "방금", date: formatDate(nowKstDate()), prefix: "", dateError: "", rest: `금액 ${Number(m[2])}`, multi: false, namedWord: m[1], directed: true };
}

function parseKakaoEditCommandV4(text = "") {
  const said = normalizeText(text), raw = stripKakaoNowNumberV229185(said), namedFix = parseKakaoLatestNamedFixV229186(said);
  if (namedFix) return namedFix;
  if (!raw || parseKakaoDeleteCommandV4(raw) || parseKakaoRestoreCommandV4(raw)) return null;
  const { body, prefix, date: explicitDate, dateError } = splitKakaoEditDatePrefixV4(raw);
  let seq = 0;
  let latest = false;
  let latestWord = "";
  let rest = "";
  const m = kakaoEditSeqHeadV229185(body);
  if (m) {
    seq = Number(m[1]);
    rest = m[2] || "";
  } else if ((KAKAO_LATEST_HEAD_V4.test(body) && /(수정|변경|바꿔|고쳐|금액|가격|분류|카테고리|결제수단|내용|메모|날짜|일자|지출자|결제자|수입자|구분)/.test(body)) || KAKAO_LATEST_AMOUNT_EDIT_V4.test(body) || KAKAO_LATEST_VALUE_EDIT_V4.test(body)) {
    latest = true;
    latestWord = kakaoLatestWordV229167(body);
    // V22.9.93 Q-73: 낱말 경계를 본다(‘방금 거래 수정’ 의 ‘거’ 만 떼고 ‘래’ 를 내용으로 물었다).
    rest = body.replace(/^(방금|아까|최근|마지막)\s*(?:(?:거래(?:\s*내역)?|내역|거|것|건|꺼|기록|입력)(?=\s|을|를|$)(?:을|를)?)?\s*/, "");
  } else {
    return null;
  }
  // "01번 수정해줘"류의 동사만 남은 나머지는 메뉴 요청으로 정규화한다.
  rest = normalizeText(rest).replace(KAKAO_EDIT_VERB_ONLY_V4, "");
  // V22.9.63 감사(1:1 1): "금액을 13000원으로 바꿔줘", "가격 13200", "13300원으로"처럼 조사·동사가 붙은 한 줄 수정도 값으로 읽는다.
  const spokenRest = normalizeText(rest);
  const fieldRest = spokenRest.replace(/^(금액|가격|얼마|액수|돈|값|분류|카테고리|항목|결제수단|결재수단|수단|지불수단|지불방법|결제방법|내용|이름|품목|제목|메모|날짜|일자|날자|지출자|결제자|결재자|지불자|수입자|구분)(?:을|를|은|는|이|가)(?=\s|$)/, "$1");
  const verbless = fieldRest.replace(KAKAO_EDIT_JOSA_VERB_TAIL_V4, "$1").replace(KAKAO_EDIT_VERB_TAIL_V4, "$1");
  rest = kakaoEditAmountRestV4(verbless);
  // V22.9.93 Q-30: 내용까지 말한 금액 고치기. 번호가 있으면 그 기록이 대상이다. ‘방금 커피 5000원으로 수정’ 은 방금 기록이 커피라는 보장이 없어 고치지 않고 저장 전 가드가 안내한다.
  // ‘수정 01번 점심 5000원’ 처럼 고치는 말이 없으면 무엇을 바꾸려는지 몰라 예전처럼 되묻는다.
  const spoken = rest !== spokenRest || /(?:으로|로)$/.test(rest);
  // V22.9.93 Q-62: 번호가 또 있으면 명령이 둘이다(‘01번 5000원으로 02번 3000원으로’ 의 01번이 3,000원이 됐다). 금액이 둘이거나 금액이 분명하지 않으면 내용으로 읽지 않는다(‘01번 세트 2로 바꿔줘’·‘아이폰 15로’ 가 금액이 됐다).
  const fieldFirst = startsWithKakaoEditField(rest);
  const multi = spoken && !fieldFirst && /\s\d{1,2}\s*번(?=\s|$)/.test(rest);
  const found = !spoken || fieldFirst || multi || KAKAO_EDIT_TWO_AMOUNTS.test(rest) || KAKAO_WHOLE_AMOUNT_V4.test(rest) ? null : rest.match(KAKAO_NAMED_AMOUNT_V4);
  const named = found && isKakaoClearAmount(found[1]) ? found : null;
  if (named && latest) return null;
  const namedWord = named ? rest.slice(0, rest.lastIndexOf(named[1])).trim() : "";
  if (named) rest = `금액 ${named[1].trim()}`;
  // ‘로’ 는 고치는 말이 있을 때만 조사다(Q-70, edit-state-machine 의 stripKakaoEditDirection).
  const directed = verbless !== fieldRest || /으로$/.test(verbless);
  return { seq, latest, latestWord, date: dateError ? "" : (explicitDate || formatDate(nowKstDate())), prefix, dateError, rest: normalizeText(rest), multi, namedWord, directed, ...(raw === said ? {} : { nowNumberV229185: true }) };
}

// V22.9.167 K4(E — 12-09 후보 재현, 사용자 결정 1): 마지막 기록을 가리키는 말 가운데 무엇으로 시작했는가(‘방금’·‘아까’·‘최근’·‘마지막’ — 날짜 머리를 뗀 글).
// 대상 고르기(edit-flow-v4.js resolveKakaoEditTargetRowV4)가 ‘방금·아까’ 일 때만 저장 시각(24시간)을 본다 — ‘마지막·최근’ 은 예전처럼 마지막 저장 기록이다.
function kakaoLatestWordV229167(text = "") {
  const m = /^(방금|아까|최근|마지막)/.exec(stripKakaoEditDatePrefixV4(normalizeText(text)));
  return m ? m[1] : "";
}

function isKakaoTransactionSpenderChangeCommand(text = "") {
  const t = normalizeText(text).replace(/\s+/g, " ").trim();
  return /(?:^|\s)(지출자|결제자|수입자)(?:\s*이름)?\s*(?:변경|수정|바꾸기|바꿔|바꿔줘|변경해줘|수정해줘)(?:\s|$)/.test(t) || /(?:^|\s)(지출자|결제자|수입자)(?:\s*이름)?\s+[가-힣A-Za-z0-9._-]{1,30}(?:\s*(?:으로|로))?(?:\s*(?:변경|수정|바꿔|바꿔줘|해줘))?$/.test(t);
}

function parseKakaoSpenderChoiceValue(text = "") {
  let t = normalizeText(text).replace(/\s+/g, " ").trim();
  t = t.replace(/(?:^|\s)\d{1,2}\s*번/g, " ").replace(/방금|최근|마지막/g, " ");
  t = t.replace(/^(?:지출자|결제자|수입자)(?:\s*이름)?\s*/, "");
  t = t.replace(/(?:지출자|결제자|수입자)(?:\s*이름)?\s*/, "");
  t = t.replace(/\s*(?:으로|로)?\s*(?:변경|수정|바꾸기|바꿔|바꿔줘|변경해줘|수정해줘|해줘|해주세요)\s*$/g, "");
  return t.trim();
}

function kakaoActiveSpenderMembers(members = []) {
  return safeArray(members).filter((m) => m?.user_id && ["owner", "admin", "member"].includes(String(m.role || "member")));
}

// V4 메뉴 (지침서 1-1장): 안내되는 모든 예시 입력은 selfTest 케이스에 존재한다.
// V22.9.76 카카오 감사 8: 수입 기록의 메뉴는 ‘수입자’라고 쓴다(‘지출자’라고 보내도 같은 칸이다).
// V22.9.77 감사 K-4: 8번 ‘구분’으로 수입↔지출을 바꾼다(예전에는 지우고 다시 기록해야 했다). 1~7번은 그대로다.
function kakaoEditMenuTextV4(row = {}, seq = 0) {
  const person = row.type === "income" ? "수입자" : "지출자";
  const other = row.type === "income" ? "지출" : "수입";
  return [
    kakaoRowLabel(row, seq),
    "무엇을 바꿀까요? 번호를 보내주세요.",
    `1. 금액  2. 분류  3. 결제수단  4. 내용  5. 날짜  6. ${person}  7. 삭제  8. 구분(수입↔지출)`,
    `한 줄로도 돼요: ${person} 엄마 / 금액 13000 / 구분 ${other}`,
    "(그만하려면: 취소)",
  ].join("\n");
}

function kakaoEditGuideText(origin = "") {
  return [
    "✏️ 챗봇 수정 방법",
    "",
    "저장된 기록은 매일 00시 기준으로 01번부터 번호가 붙습니다.",
    "번호는 ‘오늘기록’으로 확인해요.",
    "",
    "메뉴로 차근차근:",
    "수정 01번",
    "",
    "한 줄로 바로:",
    "수정 01번 금액 13000",
    "수정 01번 분류 카페/간식",
    "수정 01번 결제수단 현금",
    "수정 01번 내용 점심",
    "수정 01번 날짜 어제",
    "수정 01번 지출자 엄마",
    "(수입 기록은 ‘수정 01번 수입자 엄마’)",
    "수정 01번 구분 수입  ← 지출을 수입으로(반대는 ‘구분 지출’)",
    "",
    "삭제: 삭제 01번",
    "되돌리기: 복구 01번",
    "",
    "날짜가 다르면 이렇게 입력하세요.",
    "어제 01번 금액 13000",
    "",
    origin ? `자세한 가이드\n${origin}/chatbot-edit-guide` : "",
  ].filter(Boolean).join("\n");
}

// V22.9.162 ③(2026-12-05 사용자 결정 — 고친 분류를 가계부 키워드로 기억 + 기타지출 답에 분류 단추)
// 메모의 낱말 고르기. 메모를 띄어쓰기로 나눈 뒤 끼니 말(아침·점심·저녁·야식·간식·브런치)·결제수단 말(결제수단 판정이 받는 말·등록 결제수단 이름·‘…카드’·‘…페이’)·
// 금액 말·날짜 말을 빼고, 세 글자 이상 낱말 끝의 조사(받침에 맞는 을/를·은/는·이랑/랑·으로/로, 그리고 에·에서·하고)를 뗀다. 기호는 띄어쓰기로 본다.
//   kakaoKeywordWordsV229162 = 남은 낱말들
//   kakaoKeywordCandidateV229162 = 정확히 한 낱말이 남고, 그 낱말이 두 글자 이상·숫자 없음·막을 말 아님·바꾼 분류 이름과 다를 때만 그 낱말(아니면 "")
//   kakaoCategoryGuardWordV229162 = 분류 단추 글에 넣어 그 기록을 가릴 낱말 — 기억할 낱말이 있으면 그것, 없으면 남은 낱말 가운데 가장 긴 것(같으면 뒤의 것)
const KAKAO_KEYWORD_MEAL_WORDS_V229162 = new Set(["아침", "점심", "저녁", "야식", "간식", "브런치"]);
const KAKAO_KEYWORD_DATE_WORDS_V229162 = new Set(["오늘", "어제", "그제", "그저께", "엊그제", "내일", "모레", "아까", "방금", "지난주", "이번주", "저번주", "주말", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일"]);
const KAKAO_KEYWORD_PAY_WORDS_V229162 = new Set(["현금", "카드", "체크", "이체", "계좌", "송금", "신용", "할부", "일시불", "자동이체", "계좌이체"]);
const KAKAO_KEYWORD_BLOCK_WORDS_V229162 = new Set(["결제", "구매", "구입", "지출", "기타", "기타지출", "돈", "사용", "주문", "계산", "비용", "요금", "금액", "값", "물건", "이것", "그것", "저것", "거", "것", "뭐", "등", "외", "및", "그리고", "또"]);
const KAKAO_KEYWORD_AMOUNT_WORD_V229162 = /^(?:[\d,.]*\d[\d,.]*(?:원|만원|천원|만|천|백)?|[일이삼사오육칠팔구십백천만억]+원)$/;
const KAKAO_KEYWORD_DATE_WORD_V229162 = /^(?:\d{1,2}월\d{1,2}일|\d{1,2}월|\d{1,2}일|\d{1,2}[/.]\d{1,2})$/;
const KAKAO_KEYWORD_WORD_V229162 = /^[A-Za-z가-힣][0-9A-Za-z가-힣]{0,19}$/;
function kakaoKeywordFinalV229162(syllable = "") {
  const code = String(syllable || "").charCodeAt(0) - 0xAC00;
  return code >= 0 && code < 11172 ? code % 28 : -1;
}
function stripKakaoKeywordParticleV229162(word = "") {
  if (word.length < 3) return word;
  for (const [tail, rule] of [["에서", "any"], ["하고", "any"], ["이랑", "final"], ["으로", "final_not_l"], ["을", "final"], ["를", "open"], ["은", "final"], ["는", "open"], ["랑", "open"], ["로", "open_or_l"], ["에", "any"]]) {
    if (!word.endsWith(tail) || word.length - tail.length < 2) continue;
    const stem = word.slice(0, word.length - tail.length);
    const final = kakaoKeywordFinalV229162(stem.slice(-1));
    const ok = rule === "any" || (final >= 0 && (rule === "final" ? final > 0 : rule === "open" ? final === 0 : rule === "final_not_l" ? final > 0 && final !== 8 : final === 0 || final === 8));
    if (!ok) continue;
    if (tail === "로" && KAKAO_EDIT_RO_WORD.test(word)) continue;
    return stem;
  }
  return word;
}
function kakaoKeywordPayWordV229162(word = "", methods = []) {
  const c = compact(word);
  if (!c) return false;
  if (KAKAO_KEYWORD_PAY_WORDS_V229162.has(c) || /(?:카드|페이)$/.test(c)) return true;
  if (safeArray(methods).some((name) => compact(name) === c)) return true;
  return !!detectPaymentMethod(word);
}
function kakaoKeywordWordsV229162(memo = "", { methods = [] } = {}) {
  const tokens = String(memo || "").normalize("NFC").replace(/[^0-9A-Za-z가-힣/.,\s]/g, " ").split(/\s+/).filter(Boolean);
  const left = [];
  for (const token of tokens) {
    if (KAKAO_KEYWORD_AMOUNT_WORD_V229162.test(token) || KAKAO_KEYWORD_DATE_WORD_V229162.test(token)) continue;
    // 금액·날짜 꼴이 아닌 덩어리의 ‘/’·‘.’·‘,’ 는 낱말 사이로 본다(‘편의점/약국’ = 두 낱말).
    for (const piece of token.split(/[/.,]+/).filter(Boolean)) {
      const word = stripKakaoKeywordParticleV229162(piece);
      if (!word || KAKAO_KEYWORD_MEAL_WORDS_V229162.has(word) || KAKAO_KEYWORD_DATE_WORDS_V229162.has(word) || KAKAO_KEYWORD_AMOUNT_WORD_V229162.test(word)) continue;
      if (kakaoKeywordPayWordV229162(word, methods)) continue;
      left.push(word);
    }
  }
  return left;
}
function kakaoKeywordCandidateV229162(memo = "", { methods = [], category = "" } = {}) {
  const left = kakaoKeywordWordsV229162(memo, { methods });
  if (left.length !== 1) return "";
  const word = left[0];
  // 칸 이름 그대로인 낱말(‘메모’·‘가격’·‘이름’ 등)은 기억하지도, 단추 글에 넣지도 않는다 — 단추 글을 받는 꼴(parseKakaoGuardedCategoryEditV229162)이 그런 낱말은 예전 길로 보낸다.
  if (word.length < 2 || /\d/.test(word) || !KAKAO_KEYWORD_WORD_V229162.test(word) || KAKAO_KEYWORD_BLOCK_WORDS_V229162.has(word) || isExactKakaoEditFieldStart(word)) return "";
  if (category && compact(word) === compact(category)) return "";
  return word;
}
function kakaoCategoryGuardWordV229162(memo = "", { methods = [] } = {}) {
  const remembered = kakaoKeywordCandidateV229162(memo, { methods });
  if (remembered) return remembered;
  let best = "";
  for (const word of kakaoKeywordWordsV229162(memo, { methods })) {
    if (word.length < 2 || !KAKAO_KEYWORD_WORD_V229162.test(word) || KAKAO_KEYWORD_BLOCK_WORDS_V229162.has(word) || isExactKakaoEditFieldStart(word)) continue;
    if (word.length >= best.length) best = word;
  }
  return best;
}

// 분류 단추가 보내는 글. 1:1 = ‘<날짜> 수정 01번 포케 분류 외식’(오늘 기록도 날짜를 넣는다 — ‘12월 5일 수정 01번 …’, 해가 다르면 해까지), 단톡방 = ‘01번 포케 분류 외식’
// (오늘 기록만 — 단톡방 단추는 보이는 글을 보내므로 14자 안일 때만, 날짜를 넣을 자리가 없다). 그 밖은 "".
// V22.9.162(Codex 처음 검토 P1·P2): 날짜를 묶는다 — 예전 1:1 단추는 오늘 기록에 날짜가 없어 자정이 지나면 다음 날의 같은 번호를 고쳤다. 번호는 받는 꼴과 같은
// 범위(01~99 — 그날 목록 명령과 같다)만 낸다(예전에는 100번 이상 단추를 내고 받는 꼴은 두 자리까지만 받았다). 분류 이름에 띄어쓰기가 있으면 받는 꼴이 한 덩어리만
// 받으므로 단추를 만들지 않는다.
// V22.9.163 ⑤(V162 남김 F-2·F-1): 1:1 단추 글은 늘 해를 넣고(‘2026년 12월 7일 …’ — 예전에는 올해 기록이면 해를 뺐다, F-2) 그 기록의 금액을 쉼표 없는 숫자 +
// ‘원’ 으로 넣는다(‘2026년 12월 7일 수정 01번 포케 12000원 분류 외식’). 받는 쪽은 금액이 든 꼴이면 그 기록의 금액이 같을 때만 고친다 — 메모가 같은 두 기록에서 앞
// 기록을 지워 번호가 당겨지면 옛 단추가 다른 기록을 고쳤다(F-1). 금액이 양의 정수(열 자리 안 — 받는 꼴과 같은 범위)가 아니면 단추를 만들지 않는다. 단톡방 단추는
// 그대로다(보이는 글을 보내므로 14자 안 — 금액을 넣을 자리가 없다).
// V22.9.163(Codex 처음 검토 P1-1·P1-2): 1:1 단추 글 끝에 그 기록의 표식(‘#’ + 여섯 글자 — kakaoCategoryButtonMarkV229163)을 붙인다
// (‘2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #k3x9q0’). 받는 쪽은 지금 그 날짜·번호 기록의 표식이 같을 때만 고친다 — 단추를 받은 뒤 다른 가계부를 고르고
// 누르거나(그 가계부에 같은 날짜·번호·낱말·금액의 기타지출이 있었다), 앞 기록을 지워 메모·금액이 같은 뒤 기록이 그 번호로 당겨지면 옛 단추가 그 기록을 고쳤다.
// 칸 이름으로 읽힐 수 있는 낱말(같거나 그것으로 시작 — ‘메모장’, 한 글자 다른 오타 — ‘모모’≈메모 — startsWithKakaoEditField)은 1:1 단추를 만들지 않는다: 앞 판
// (V22.9.162)은 금액이 든 꼴을 단추 글로 읽지 못해 예전 고치기 길로 보내고, 그 길은 그런 낱말을 칸 이름으로 읽어 메모를 바꾼다(되돌린 뒤 정상 단추가 메모를 덮어썼다).
// 단추 글이 바로답 글 한도(80자)를 넘으면 만들지 않는다(잘리면 표식이 빠진다). 기록 id 를 모르면 만들지 않는다. 단톡방 단추는 그대로다(앞 판도 단추 길로 읽는
// V22.9.162 꼴 — 보이는 글을 보내는 14자 단추라 표식을 넣을 자리가 없다).
const KAKAO_ROOM_BUTTON_TEXT_MAX_V229162 = 14;
const KAKAO_CATEGORY_BUTTON_SEQ_MAX_V229162 = 99;
function kakaoEditYearDatedPrefixV229163(date = "") {
  const m = String(date || "").match(/^(20\d{2})-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일 ` : "";
}
// 기록 표식: 기록 id 의 짧은 해시(base36 끝 여섯 글자 — 운영 id 는 uuid, 시험 픽스처 id 는 앞이 같은 ‘transactions-N’ 이라 앞 글자를 떼지 않고 해시한다). id 가 없으면 "".
// Codex 재검토(R2-1): 예전 네 글자(36^4 ≈ 168만 칸)는 서로 다른 두 uuid 가 같은 표식이 되는 일이 실제로 있었다(…-00000000001d·…-000000000928 = ‘p6p8’).
// 여섯 글자(36^6 ≈ 21.8억 칸 — 32비트 해시 값 거의 그대로)로 늘린다. 기록 id 를 그대로(36자) 싣지 않는 것은 바로답 글 한도(80자) 때문이다. 표식이 같아도
// 날짜·번호·낱말·금액이 모두 같아야 고친다(kakaoGuardedCategoryRowStatusV229162).
function kakaoCategoryButtonMarkV229163(id = "") {
  const text = String(id ?? "").trim();
  return text ? stableShortHash(`kakao-category-button:v229163:${text}`).padStart(6, "0").slice(-6) : "";
}
// Codex 재검토(R2-3): 새 꼴은 다듬기 전 원문 전체가 단추가 내는 글과 같을 때만 받는다. 들어오는 말을 다듬으면(normalizeText) ‘#’·‘!’ 같은 문장부호가 띄어쓰기가
// 되어, 끝의 ‘ #k3x9q0’ 을 ‘ k3x9q0’·‘ !!k3x9q0’ 으로 바꾼 글도 같은 글로 읽혔다. 원문 = skill-handler 의 utterance(카카오가 보낸 말에서 봇 부르기·앞 ‘/’·
// ‘기록’ 같은 머리말·앞 그림 글자만 뗀 것 — stripLeadingCommand·normalizeKakaoButtonLabel. 문장부호·띄어쓰기는 그대로다). 원문을 넘기지 않으면 받는 글 자체를
// 원문으로 본다(다듬은 글을 넘기면 ‘#’ 이 없어 새 꼴은 받지 않는다 — 안전한 쪽).
function kakaoCategoryButtonOriginalMatchesV229163(original = "", button = [], explicitDate = "") {
  const expected = `${kakaoEditYearDatedPrefixV229163(explicitDate)}수정 ${button[1]}번 ${button[2]} ${button[3]}원 분류 ${button[4]} #${button[5]}`;
  return String(original ?? "").trim() === expected;
}
function kakaoCategoryButtonTextV229162({ seq = 0, word = "", category = "", date = "", room = false, amount = 0, id = "" } = {}) {
  const name = String(category || "").trim();
  const n = Number(seq);
  if (!Number.isInteger(n) || n < 1 || n > KAKAO_CATEGORY_BUTTON_SEQ_MAX_V229162 || !KAKAO_KEYWORD_WORD_V229162.test(String(word || "")) || !name || /\s/.test(name) || name.length > 20) return "";
  if (room) {
    if (String(date || "") !== formatDate(nowKstDate())) return "";
    const text = `${twoDigitSeq(n)}번 ${word} 분류 ${name}`;
    return text.length <= KAKAO_ROOM_BUTTON_TEXT_MAX_V229162 ? text : "";
  }
  const head = kakaoEditYearDatedPrefixV229163(date);
  const won = Number(amount);
  const mark = kakaoCategoryButtonMarkV229163(id);
  if (!head || !mark || !Number.isSafeInteger(won) || won < 1 || String(won).length > 10 || startsWithKakaoEditField(word)) return "";
  const text = `${head}수정 ${twoDigitSeq(n)}번 ${word} ${won}원 분류 ${name} #${mark}`;
  if (text.length > KAKAO_QR_MESSAGE_MAX_V229127) return "";
  // V22.9.165 Codex 재검토 R2-K4: 받는 쪽(parseKakaoGuardedCategoryEditV229162 — 표식만 원문에서 되살리고 나머지 칸은 다듬은 글과 원문이 같아야 받는다)이 이 글을 같은 기록·같은
  // 분류로 읽을 때만 단추로 낸다. 다듬기가 바꾸는 글자가 든 분류(‘간식!’ — 다듬으면 ‘간식’)는 V22.9.164 도 눌러도 받지 않는 단추였다(같은 판정 — 단추를 내지 않는다).
  const back = parseKakaoGuardedCategoryEditV229162(text);
  return back && back.category === name && back.word === String(word) && back.amount === won && back.mark === mark && back.seq === n && back.date === String(date || "") ? text : "";
}
// 단추 낱말을 고를 때 빼는 결제수단 이름(등록 결제수단 — 앞뒤 공백 뺀 이름, 같은 이름은 한 번). 단추를 만드는 저장 답과 단추를 받는 고치기가 같은 목록을 쓴다.
function kakaoKeywordMethodNamesV229162(paymentAssets = []) {
  const names = [];
  for (const asset of safeArray(paymentAssets)) {
    const name = String(asset?.name || "").trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

// 분류 단추 글(과 같은 꼴로 직접 쓴 말)을 받는다. 정확한 꼴만: ‘[날짜 ][수정 ]NN번 <낱말> 분류 <분류>’ — 낱말은 숫자로 시작하지 않는 한 덩어리,
// 분류는 띄어쓰기 없는 한 덩어리(낱말이 칸 이름 그대로면 — ‘수정 01번 메모 분류 외식’ — 예전 길이다. 오타 맞춤(‘모모’ ≈ 메모)은 보지 않는다). 날짜가 없으면 오늘이다.
// 고치는 곳(edit-flow-v4 handleKakaoEditCommandV4)은 그 날짜·번호 기록이 단추를 만들 때와 같은 낱말을 내고 아직 기타지출일 때만 분류를 바꾼다(아래 상태).
// V22.9.163 ⑤: 1:1 단추의 새 꼴 ‘2026년 12월 7일 수정 01번 포케 12000원 분류 외식 #k3x9q0’ 을 더 받는다. 금액과 표식은 고칠 값이 아니라 그 기록을 가리는 표지다
// (amount·mark — 예전 꼴은 null·""). Codex 처음 검토 P1-4: 이 꼴은 단추가 내는 그대로만 받는다 — 해까지 든 날짜(단추와 같은 쓰기 — kakaoEditYearDatedPrefixV229163),
// ‘수정’, 두 자리 번호, 금액(0 으로 시작하지 않는 열 자리 안의 숫자 + ‘원’, 쉼표·단위 말 없음), 표식(여섯 글자 — 들어오는 말을 다듬을 때 ‘#’ 은 띄어쓰기가 된다).
// Codex 재검토(R2-3): 다듬기 전 원문(original — 넘기지 않으면 text) 전체가 단추 글과 글자까지 같아야 한다(kakaoCategoryButtonOriginalMatchesV229163 — ‘#’ 을 지우거나
// ‘!!’ 로 바꾼 글, 띄어쓰기·문장부호를 더한 글은 받지 않는다 → 고치는 곳의 안전한 답).
// 예전(f4cc0501 까지 — 배포 전)에는 해·날짜·‘수정’ 이 모두 없어도 받아 ‘01번 모모네 13000원 분류 외식’ 이 오늘 01번을 고치고 키워드를 기억했다. 칸 이름으로 읽힐
// 수 있는 낱말은 단추가 내지 않으므로 받지 않는다. 금액 없는 꼴은 V22.9.162 그대로다(채팅에 남은 앞 판 단추·단톡방 단추).
const KAKAO_GUARDED_CATEGORY_EDIT_V229162 = /^(?:수정\s*)?(\d{1,2})\s*번\s+([A-Za-z가-힣][0-9A-Za-z가-힣]{0,19})\s+분류\s+(\S{1,20})$/;
const KAKAO_CATEGORY_BUTTON_EDIT_V229163 = /^수정 (\d{2})번 ([A-Za-z가-힣][0-9A-Za-z가-힣]{0,19}) ([1-9]\d{0,9})원 분류 (\S{1,20}) ([0-9a-z]{6})$/;
// V22.9.165(main CI 흔들림 — 1:1 단추 표식): 다듬기(normalizeText — 카드 번호 가리기 ‘xx’ + 숫자 지우기, client/shared-input-nlu.js)가 표식 ‘#xa87xx’·‘#xx51aj’·
// ‘#r0xx05’ 의 일부를 지워, 그런 표식(무작위 기록 id 의 약 0.035%)의 1:1 단추가 ‘단추의 글과 달라’ 답으로 듣지 않았다(V22.9.163~ 운영도 같다).
// Codex 재검토 R2-K4: 원문에서는 가려질 수 있는 표식(끝의 ‘ #’ + 여섯 글자)만 되살린다 — 그 자리에 다듬기가 바꾸지 않는 자리표시(‘aaaaaa’)를 넣은 글을 아래 예전 길(다듬은
// 글로 읽고, 다듬기 전 원문 전체가 단추 글과 같은지 — kakaoCategoryButtonOriginalMatchesV229163)로 읽고, 받으면 표식만 원문의 것으로 돌린다. 날짜·번호·낱말·금액·분류는 예전
// 일치 검사 그대로다. 첫 고침은 원문을 정확한 꼴로 따로 읽어 분류 칸의 아무 글자나 받았다 — 정상 단추의 분류만 ‘간식!’ 으로 바꾼 글이 거래를 바꾸고 키워드까지 기억했다(V22.9.164
// 는 다듬은 ‘간식’ 과 원문이 달라 받지 않았다 — 이제 다시 그렇다). 자리표시로 읽지 못하면 원래 글로 예전 길 그대로 읽는다(V22.9.164 와 같은 결과).
const KAKAO_CATEGORY_BUTTON_MARK_TAIL_V229165 = / #([0-9a-z]{6})$/;
const KAKAO_CATEGORY_BUTTON_MARK_STAND_IN_V229165 = "aaaaaa";
function parseKakaoGuardedCategoryEditV229162(text = "", { original } = {}) {
  const source = String(original ?? text).trim();
  const tail = source.match(KAKAO_CATEGORY_BUTTON_MARK_TAIL_V229165);
  if (tail) {
    const standIn = source.replace(KAKAO_CATEGORY_BUTTON_MARK_TAIL_V229165, ` #${KAKAO_CATEGORY_BUTTON_MARK_STAND_IN_V229165}`);
    const read = kakaoGuardedCategoryEditReadV229165(standIn, { original: standIn });
    if (read?.mark === KAKAO_CATEGORY_BUTTON_MARK_STAND_IN_V229165) return { ...read, mark: tail[1] };
  }
  return kakaoGuardedCategoryEditReadV229165(text, { original });
}
function kakaoGuardedCategoryEditReadV229165(text = "", { original } = {}) {
  const raw = normalizeText(text);
  if (!raw) return null;
  const { body, prefix, date: explicitDate, dateError } = splitKakaoEditDatePrefixV4(raw);
  const button = String(body || "").match(KAKAO_CATEGORY_BUTTON_EDIT_V229163);
  if (button) {
    if (dateError || !explicitDate || kakaoEditYearDatedPrefixV229163(explicitDate) !== `${prefix} ` || startsWithKakaoEditField(button[2])
      || !kakaoCategoryButtonOriginalMatchesV229163(original ?? text, button, explicitDate)) return null;
    return { seq: Number(button[1]), word: button[2], category: button[4], amount: Number(button[3]), mark: button[5], latest: false, date: explicitDate, prefix, dateError: false, rest: `분류 ${button[4]}`, multi: false, namedWord: "", directed: false };
  }
  const m = String(body || "").match(KAKAO_GUARDED_CATEGORY_EDIT_V229162);
  if (!m || isExactKakaoEditFieldStart(m[2])) return null;
  return { seq: Number(m[1]), word: m[2], category: m[3], amount: null, mark: "", latest: false, date: dateError ? "" : (explicitDate || formatDate(nowKstDate())), prefix, dateError, rest: `분류 ${m[3]}`, multi: false, namedWord: "", directed: false };
}
// V22.9.163(Codex 처음 검토 P1-3): 분류 단추를 닮았지만 위 두 꼴이 아닌 말 — 낱말 뒤에 숫자가 든 금액(‘…원’)과 ‘분류’ 가 오는 꼴(범위 밖 금액·쉼표 금액, 해·날짜·
// ‘수정’·표식이 빠지거나 다른 꼴, 칸 이름으로 읽히는 낱말). 예전 고치기 길로 넘기면 그 길이 낱말을 칸 이름으로 읽어(‘메모장’ → 내용) 메모를 바꿨다(‘2026년 12월
// 9일 수정 01번 메모장 99999999999원 분류 외식’ → 메모 ‘99999999999원 분류 외식’). 고치는 곳(edit-flow-v4)은 이 말에 아무것도 바꾸지 않고 다시 하는 법만 답하고,
// 열린 수정 창도 이 말을 받지 않는다(skill-handler). 낱말이 칸 이름 그대로인 말(‘수정 01번 금액 13000원 분류 외식’)은 단추가 내지 않는 꼴이라 예전 길 그대로다.
// Codex 재검토(R2-4): ‘분류’ 는 한 낱말일 때만 본다(뒤가 띄어쓰기·끝) — ‘수정 01번 메모장 13000원 분류표 구입’·‘… 분류함 구매’ 는 단추를 닮은 말이 아니다(예전 길 그대로).
// Codex 재검토(R2-2): 고치는 곳의 안전한 답(wide)은 금액과 ‘원’ 사이를 띄운 말(‘99999999999 원’·‘13000 원’)과 한글 단위 금액(‘1만 3천원’ — 숫자·쉼표·점·한글 수 낱말이
// 띄어쓰기로 이어진 덩어리 + ‘원’)도 단추를 닮은 말로 본다 — 예전에는 이 말이 예전 고치기 길로 가 메모를 덮어썼다. 이 판정은 저장하지 않는 쪽(되묻기·거절)이라 금액
// 읽기를 넓히는 일이 아니다. 열린 수정 창 비켜 가기(skill-handler — wide 없음)는 예전 좁은 꼴 그대로다(Codex 처음 검토 추가-8: 비켜 가기를 넓히지 않는다).
// original = 다듬기 전 원문(받는 꼴 거르기에 넘긴다 — 넘기지 않으면 text). 돌려주는 값 = null 또는 { seq, category, prefix, dateError }.
const KAKAO_CATEGORY_BUTTON_LIKE_V229163 = /^(?:수정\s*)?(\d+)\s*번\s+(\S+)\s+\S*\d\S*원\s+분류(?=\s|$)(?:\s+(\S+))?/;
const KAKAO_CATEGORY_BUTTON_LIKE_WIDE_V229163 = /^(?:수정\s*)?(\d+)\s*번\s+(\S+)\s+(?:\S*\d\S*원|[0-9,.일이삼사오육칠팔구십백천만억]+(?:\s+[0-9,.일이삼사오육칠팔구십백천만억]+)*\s*원)\s+분류(?=\s|$)(?:\s+(\S+))?/;
function kakaoCategoryButtonLikeV229163(text = "", { original, wide = false } = {}) {
  const raw = normalizeText(text);
  if (!raw || parseKakaoGuardedCategoryEditV229162(raw, { original: original ?? text })) return null;
  const { body, prefix, dateError } = splitKakaoEditDatePrefixV4(raw);
  const m = String(body || "").match(wide ? KAKAO_CATEGORY_BUTTON_LIKE_WIDE_V229163 : KAKAO_CATEGORY_BUTTON_LIKE_V229163);
  if (!m || isExactKakaoEditFieldStart(m[2])) return null;
  return { seq: Number(m[1]), category: m[3] || "", prefix, dateError };
}
// 그 번호 기록이 단추가 가리키던 기록인지: "match"(그 기록의 메모에서 단추를 만들 때와 같은 함수·같은 결제수단 이름으로 뽑은 낱말이 단추 낱말과 정확히 같고 아직
// 기타지출인 지출) · "category"(낱말은 같지만 이미 다른 분류 — 이미 고친 기록이거나 다른 기록) · "word"(낱말이 다름 — 번호가 바뀜). 예전에는 메모에 낱말이 ‘들어
// 있기만’ 하면 고쳐, 당겨진 번호의 ‘모모상점’ 을 단추 ‘모모’ 가 고치고 ‘모모상점’ 을 기억했다(Codex 처음 검토 P1).
// V22.9.163 ⑤(F-1): 단추 글에 금액이 있으면(amount) 그 기록의 금액도 같아야 한다 — 다르면 번호가 바뀐 것과 같이 "word" 다(아무것도 바꾸지 않는다).
// Codex 처음 검토 P1-2: 단추 글에 기록 표식이 있으면(mark) 그 기록 id 의 표식도 같아야 한다 — 다른 가계부의 같은 날짜·번호 기록, 앞 기록을 지워 당겨진 메모·금액이
// 같은 기록은 "word" 다.
function kakaoGuardedCategoryRowStatusV229162(row = {}, word = "", { methods = [], amount = null, mark = "" } = {}) {
  const said = String(word || "");
  if (!said || !row || row.type === "income" || kakaoCategoryGuardWordV229162(row.memo || "", { methods }) !== said) return "word";
  if (amount !== null && amount !== undefined && Number(row.amount) !== Number(amount)) return "word";
  if (mark && kakaoCategoryButtonMarkV229163(row.id) !== String(mark)) return "word";
  return String(row.category || "") === "기타지출" ? "match" : "category";
}
// V22.9.165 K1(AGY 검토 12-07 A1-1 = V162:F-14·V163:F-1, N4·N6 — 2026-12-08): 단톡방 분류 단추의 두 걸음 가운데 첫 걸음. 단톡방 단추는 보이는 글을 보내므로 14자 안이라
// ‘01번 모모 분류 카페/간식’ 처럼 다섯 글자 넘는 분류(카페/간식·의료/병원 등 13개)는 단추가 될 수 없었고, 표식·금액이 없어 같은 메모 두 기록에서 앞 기록을 지우면 옛 단추가
// 당겨진 기록을 묻지 않고 고쳤다. 이제 단톡방 기타지출 저장 카드는 분류를 고르지 않은 단추 ‘01번 모모 분류’(7 + 낱말, 14자 안 — 넘으면 단추 없음)를 내고, 받는 쪽은 그날
// 그 번호 기록이 같은 낱말을 내고 아직 기타지출일 때만 수정 창의 분류 단계를 그 기록(금액·메모를 보여 줌)으로 연다 — 분류는 둘째 걸음에서 이름으로 고른다(edit-flow-v4).
// 받는 꼴 = ‘[수정 ]NN번 <낱말> 분류’ 정확히(낱말은 단추 낱말과 같은 꼴, 칸 이름 그대로인 낱말은 예전 길). 날짜 머리는 받지 않는다(단톡방 단추는 오늘 기록만 — 날짜가
// 없으면 오늘). 1:1 단추는 그대로다(해·금액·표식이 든 한 번 단추).
const KAKAO_CATEGORY_STEP_OPEN_V229165 = /^(?:수정\s*)?(\d{1,2})\s*번\s+([A-Za-z가-힣][0-9A-Za-z가-힣]{0,19})\s+분류$/;
function parseKakaoCategoryStepOpenV229165(text = "") {
  const m = normalizeText(text).match(KAKAO_CATEGORY_STEP_OPEN_V229165);
  if (!m || isExactKakaoEditFieldStart(m[2])) return null;
  return { seq: Number(m[1]), word: m[2], latest: false, date: formatDate(nowKstDate()), prefix: "", dateError: false };
}
function kakaoCategoryStepButtonTextV229165({ seq = 0, word = "", date = "" } = {}) {
  const n = Number(seq);
  if (!Number.isInteger(n) || n < 1 || n > KAKAO_CATEGORY_BUTTON_SEQ_MAX_V229162 || !KAKAO_KEYWORD_WORD_V229162.test(String(word || "")) || isExactKakaoEditFieldStart(String(word || ""))) return "";
  if (String(date || "") !== formatDate(nowKstDate())) return "";
  const text = `${twoDigitSeq(n)}번 ${word} 분류`;
  return text.length <= KAKAO_ROOM_BUTTON_TEXT_MAX_V229162 ? text : "";
}
// V22.9.165 Codex 처음 검토 K1-②: 분류 단계(둘째 걸음) 단추가 보내는 글 ‘이름(NN번)’ — 그 카드의 기록 번호를 싣는다(예전에는 이름만 보내 두 카드의 같은 이름 단추가 같은
// 글이었고, 뒤에 연 창의 기록이 바뀌었다). 번호를 앞에 두면(‘01번 외식’) 열린 창이 기록 번호 답으로 읽으므로 뒤 괄호에 둔다. 단톡방 단추는 이름 = 보내는 글이고 14자 안이어야
// 그 글을 보내므로(response-builders.js kakaoGroupChoiceButtons) 14자를 넘는 글은 만들지 않는다(그 분류는 이름을 치면 창이 받는다). 1:1 도 같은 글이다.
// Codex 재검토 R2-K1: 번호만으로는 그 카드의 기록을 가리지 못한다 — 어제 연 01번 카드·같은 날 앞 기록을 지워 당겨진 01번·다른 사람의 01번 카드, 다른 가계부(1:1)의 01번 창이
// 모두 같은 ‘외식(01번)’ 을 보내 지금 열린 01번 창의 기록을 바꾸고 키워드까지 기억했다. 이제 글에 그 기록 id 의 표식을 싣는다 — ‘이름(NN번·표식)’. 창은 받은 글이 자기
// 기록(번호·표식)으로 자기가 낼 글과 글자까지 같을 때만 고른다(edit-flow-v4 handleKakaoEditSessionMessageV4 — 아니면 쓰기 0 으로 알린다). 표식 글자는 영문 소문자 22자
// (KAKAO_CATEGORY_STEP_MARK_LETTERS_V229165 — 다듬기의 카드 번호 가리기가 지우는 ‘x’ 와 헷갈리는 i·l·o, 숫자를 뺐다 — 1:1 표식 결함(12-08)과 같은 함정을 피한다).
// 단톡방 단추는 이름 = 보내는 글이고 14자 안이어야 하므로 표식은 남는 자리만큼(여섯 글자까지, 두 글자 이상) 앞에서 자른다 — 두 글자도 남지 않는 이름(일곱 글자 이상)은 단추가
// 없다(이름을 치면 창이 받는다). 1:1 은 단추 이름이 분류 이름(14자 안)이고 보내는 글에 여섯 글자를 다 싣는다. 표식 없는 글·다른 표식의 글도 단추 글 꼴로 읽어(mark) 쓰기 없이
// 알린다. V22.9.165 는 아직 배포 전이라 첫 고침의 ‘이름(NN번)’ 꼴과 맞추지 않는다.
const KAKAO_CATEGORY_STEP_PICK_V229165 = /^([^\r\n()]{1,14}?)\s?\((\d{2})번(?:·([a-z]{1,6}))?\)$/;
const KAKAO_CATEGORY_STEP_MARK_LETTERS_V229165 = "abcdefghjkmnpqrstuvwyz";
const KAKAO_CATEGORY_STEP_MARK_LENGTH_V229165 = 6;
const KAKAO_CATEGORY_STEP_MARK_MIN_V229165 = 2;
function kakaoCategoryStepMarkV229165(id = "") {
  const text = String(id ?? "").trim();
  if (!text) return "";
  const letters = KAKAO_CATEGORY_STEP_MARK_LETTERS_V229165;
  let n = parseInt(stableShortHash(`kakao-category-step:v229165:${text}`), 36);
  let mark = "";
  for (let k = 0; k < KAKAO_CATEGORY_STEP_MARK_LENGTH_V229165; k += 1) { mark += letters[n % letters.length]; n = Math.floor(n / letters.length); }
  return mark;
}
function kakaoCategoryStepPickTextV229165(name = "", entryNo = "", { id = "", room = false } = {}) {
  const label = String(name || "").trim();
  const no = String(entryNo || "");
  const mark = kakaoCategoryStepMarkV229165(id);
  if (!label || label.length > KAKAO_ROOM_BUTTON_TEXT_MAX_V229162 || /[\r\n()]/.test(label) || !/^\d{2}$/.test(no) || !mark) return "";
  const keep = room ? Math.min(mark.length, KAKAO_ROOM_BUTTON_TEXT_MAX_V229162 - label.length - `(${no}번·)`.length) : mark.length;
  return keep >= KAKAO_CATEGORY_STEP_MARK_MIN_V229165 ? `${label}(${no}번·${mark.slice(0, keep)})` : "";
}
function parseKakaoCategoryStepPickV229165(text = "") {
  const m = String(text || "").trim().match(KAKAO_CATEGORY_STEP_PICK_V229165);
  const name = m ? m[1].trim() : "";
  return name ? { name, seq: Number(m[2]), entryNo: m[2], mark: m[3] || "" } : null;
}
// @build:exports-start
export {
  KAKAO_AMOUNT_CHANGE_TAIL_V4, KAKAO_AUDIT_ACTOR_KIND, KAKAO_DAILY_ROW_LIMIT_V22980,
  KAKAO_EDIT_WINDOW_STUCK_TEXT_V229181, KAKAO_LATEST_AMOUNT_EDIT_V4, KAKAO_SEQ_AMOUNT_EDIT_V4,
  KAKAO_TX_SELECT_V4, clearKakaoEditSessionHintV229126, closeKakaoEditWindowV229181,
  dailySeqForKakaoRow, deleteKakaoRowWithUndoV4, findDailyKakaoRowBySeq, getDailyKakaoRawRows,
  getDailyKakaoRows, getKakaoEditSessionV4, getKakaoRowById, getLatestKakaoEditByRequesterV229135,
  getRecentKakaoOwnedTransactionsV2254, hasKakaoEditSessionHint, isKakaoDailyListCommand,
  isKakaoEditCancelCommand, isKakaoEditGuideCommand, isKakaoRowOwnedByRequesterV2254,
  isKakaoSessionSeqReplyV4, isKakaoTransactionSpenderChangeCommand, kakaoActiveSpenderMembers,
  kakaoCategoryButtonLikeV229163, kakaoCategoryButtonTextV229162, kakaoCategoryGuardWordV229162,
  kakaoCategoryStepButtonTextV229165, kakaoCategoryStepPickTextV229165,
  kakaoDailySeqPairFromRowsV229135, kakaoDailySeqPairV229135, kakaoDayLabelV229179,
  kakaoEditAgainV229191, kakaoEditCommandHeadV229185, kakaoEditDayPrefixV4,
  kakaoEditDeleteFailedReplyV229148, kakaoEditDeletedTextV4, kakaoEditGuideText,
  kakaoEditInputTextV4, kakaoEditMenuTextV4, kakaoEditRecordLineV4, kakaoEditSeenStateV229181,
  kakaoEditSeenV229181, kakaoEditSessionKeyV4, kakaoEditSessionTextV4, kakaoEditTargetRejectTextV4,
  kakaoEditUndoItemsV4, kakaoGuardedCategoryRowStatusV229162, kakaoKeywordCandidateV229162,
  kakaoKeywordMethodNamesV229162, kakaoLatestWordV229167, kakaoRefundLinkUndoNoteV4,
  kakaoRestoreFailedNluV229148, kakaoRestoreRowV4, kakaoRowLabel, kakaoRowOwnerSuffixV229135,
  kakaoRowShortV229185, kakaoSavedBulkRowLineV229148, kakaoSavedRowLineV229148,
  kakaoShiftedByUndoV229185, parseKakaoCategoryStepOpenV229165, parseKakaoCategoryStepPickV229165,
  parseKakaoDeleteCommandV4, parseKakaoEditCommandV4, parseKakaoGuardedCategoryEditV229162,
  parseKakaoRestoreCommandV4, parseKakaoSpenderChoiceValue, postgrestQuotedValueV22979,
  readKakaoEditUndoItemsV4, resolveKakaoEditDateV4, saveKakaoEditSessionV4,
  saveKakaoEditStepV229181, splitKakaoEditDatePrefixV4, stripKakaoEditDatePrefixV4, twoDigitSeq,
  withKakaoEditUndoLeaseV4, writeKakaoEditUndoItemsV4,
};
// @build:exports-end
