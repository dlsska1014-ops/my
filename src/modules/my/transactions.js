// @build:imports-start
import {
  duplicateSkippedReturnLocation, isDatabaseBusyError, rememberOpsEvent, userSafeErrorCode,
} from "../runtime/ops-telemetry.js";
import {
  parseStrictSettingsObject, safeError, withHouseholdSettingsRmw,
} from "../runtime/leases.js";
import { redirectResponse } from "../runtime/http.js";
import {
  MAX_TRANSACTION_AMOUNT, isValidTransactionDateString, normalizeTransactionType,
  parseFormAmountValue,
} from "../admin/transactions-households.js";
import { resolveManualInputClassification } from "../settings/payment-assets.js";
import { safeUserReturnPath } from "../admin/bulk-and-return-paths.js";
import { fetchHouseholdMembers, memberNameMap } from "../data/households-members-rows.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import { refundLinkLockedCode } from "../domain/refund-links.js";
import { verifyUserSession } from "../auth/user-session.js";
import {
  quickUndoFingerprint, readDeleteRestoreTicket, readQuickUndoTicket,
} from "../auth/identity-reauth.js";
import {
  canManageMyRecord, canWriteMyHousehold, getMySelectedHousehold, memberRecordChangeError,
  myReturnLocation,
} from "./access-control.js";
import {
  isKakaoRequestUniqueConflictV229119, isUncertainStorageWrite,
} from "../kakao/response-builders.js";
import { KAKAO_TX_SELECT_V4 } from "../kakao/edit-session-v4.js";
import { supabase } from "../data/supabase-client.js";
import { currentMonthKst, formatDate, nowKstDate, validMonth } from "../nlu/date-payment.js";
import {
  createManualTransaction, deleteTransactionIfUnchanged, deleteTransactionWithAudit,
  fetchDeletedTransactionAudit, reinsertDeletedTransaction, updateTransactionIfUnchangedV22994,
} from "../domain/transactions-core.js";
// @build:imports-end

function transactionEditHistoryKey(householdId = "") {
  return `transaction_edit_history:${String(householdId || "default").trim() || "default"}`;
}

// 표시용 수정 이력은 가계부마다 설정 JSON 하나에 모인다. 읽기 실패나 깨진 JSON 을 빈 값으로 보고 새 항목만
// 저장하면 가계부 전체의 이력이 사라진다(QA B06). 그래서 잠금 안에서 엄격하게 읽어 병합하고, 읽지 못하면
// 쓰지 않는다. 거래 수정 자체는 이미 원자적 RPC 와 DB 감사에 반영됐으므로 호출부가 이력 실패만 따로 기록한다.
async function fetchTransactionEditHistoryMap(env, householdId = "") {
  const parsed = parseStrictSettingsObject(await getSettingValueStrict(env, transactionEditHistoryKey(householdId)), "transaction_edit_history");
  const out = Object.create(null);
  for (const [id, list] of Object.entries(parsed)) {
    if (id && Array.isArray(list)) out[id] = list.slice(-20);
  }
  return out;
}

function transactionAuditFields() {
  return [
    ["user_id", "지출자"],
    ["type", "구분"],
    ["transaction_date", "날짜"],
    ["amount", "금액"],
    ["memo", "내용"],
    ["category", "분류"],
    ["payment_method", "결제수단"],
  ];
}

function valueForAudit(row = {}, key = "", memberMap = {}) {
  if (key === "user_id") return memberMap[String(row.user_id || "")] || row.user_id || "미지정";
  if (key === "type") return row.type === "income" ? "수입" : "지출";
  if (key === "amount") return `${Number(row.amount || 0).toLocaleString("ko-KR")}원`;
  return String(row[key] ?? "");
}

function buildTransactionChanges(before = {}, after = {}, memberMap = {}) {
  const changes = [];
  for (const [key, label] of transactionAuditFields()) {
    const bRaw = key === "amount" ? Math.round(Number(before[key] || 0)) : String(before[key] ?? "");
    const aRaw = key === "amount" ? Math.round(Number(after[key] || 0)) : String(after[key] ?? "");
    if (String(bRaw) === String(aRaw)) continue;
    changes.push({ field: key, label, before: valueForAudit(before, key, memberMap), after: valueForAudit(after, key, memberMap) });
  }
  return changes;
}

async function appendTransactionEditHistory(env, householdId = "", transactionId = "", before = {}, after = {}, editedBy = "", members = []) {
  if (!householdId || !transactionId) return [];
  const memberMap = memberNameMap(members || []);
  const changes = buildTransactionChanges(before, after, memberMap);
  if (!changes.length) return [];
  return withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
    const map = await fetchTransactionEditHistoryMap(env, householdId);
    const list = Array.isArray(map[transactionId]) ? map[transactionId] : [];
    list.push({ at: new Date().toISOString(), edited_by: editedBy || "", edited_by_name: memberMap[String(editedBy || "")] || "", changes });
    map[transactionId] = list.slice(-20);
    assertFresh();
    await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ key: transactionEditHistoryKey(householdId), value: JSON.stringify(map) }),
    });
    return map[transactionId];
  });
}

function memberExists(members = [], userId = "") {
  return safeArray(members).some((m) => String(m.user_id || "") === String(userId || ""));
}

function memberCanBeSpender(member = {}) {
  return !!String(member?.user_id || "").trim() && !["pending", "blocked"].includes(String(member?.role || "member").toLowerCase());
}

function activeSpenderExists(members = [], userId = "") {
  return safeArray(members).some((member) => memberCanBeSpender(member) && String(member.user_id || "") === String(userId || ""));
}

function canManageAllRecords(role = "") {
  return ["owner", "admin"].includes(String(role || ""));
}

async function getTransactionForUserEdit(env, id, householdId) {
  if (!id || !householdId) return null;
  const params = new URLSearchParams();
  params.set("select", "id,household_id,user_id,type,amount,category,memo,payment_method,transaction_date,source,raw_text,created_at");
  params.set("id", `eq.${id}`);
  params.set("household_id", `eq.${householdId}`);
  params.set("limit", "1");
  const rows = await supabase(env, `/rest/v1/transactions?${params.toString()}`, { method: "GET" }) || [];
  return rows[0] || null;
}

function parseMyAmount(form) {
  return parseFormAmountValue(form.get("amount"));
}

async function handleMyAddTransaction(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const householdId = String(form.get("household_id") || "").trim();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  if (!canWriteMyHousehold(selected.role)) return redirectResponse(myReturnLocation(month, selected.id, { err: "write_not_allowed" }));
  const type = normalizeTransactionType(String(form.get("type") || "expense"));
  // V22.9.181 A2-03: 빈 채로 보낸 날짜는 오늘로 채우지 않고 거절한다(invalid_date). 날짜 칸이 아예 없는 요청만 예전처럼 오늘이다.
  const transactionDate = String(form.get("transaction_date") ?? formatDate(nowKstDate())).trim();
  const amount = parseMyAmount(form);
  if (!amount || amount <= 0) return redirectResponse(myReturnLocation(month, selected.id, { err: "amount_required" }));
  if (amount > MAX_TRANSACTION_AMOUNT) return redirectResponse(myReturnLocation(month, selected.id, { err: "amount_too_large" }));
  if (!isValidTransactionDateString(transactionDate)) return redirectResponse(myReturnLocation(month, selected.id, { err: "invalid_date" }));
  const members = await fetchHouseholdMembers(env, selected.id);
  const requestedUserId = String(form.get("user_id") || "").trim();
  if (requestedUserId && !activeSpenderExists(members, requestedUserId)) return redirectResponse(myReturnLocation(month, selected.id, { err: "spender_not_member" }));
  const spenderUserId = canManageAllRecords(selected.role) && requestedUserId && activeSpenderExists(members, requestedUserId) ? requestedUserId : userId;
  const rawText = String(form.get("raw_text") || "").trim();
  const memoText = String(form.get("memo") || "").trim();
  const manualClass = await resolveManualInputClassification(env, selected.id, type, {
    raw_text: rawText,
    memo: memoText,
    category: String(form.get("category") || "").trim(),
    payment_method: String(form.get("payment_method") || "").trim(),
    manual_category: form.get("quick_manual_category") === "1",
    manual_payment: form.get("quick_manual_payment") === "1",
    // V22.9.80 T-18: 빠른 입력이 문장에서 채운 메모("0")는 분류 판정에 다시 넣지 않는다(표식이 없으면 예전처럼 넣는다).
    manual_memo: form.get("quick_manual_memo") === null ? undefined : form.get("quick_manual_memo") === "1",
  });
  const body = {
    household_id: selected.id,
    user_id: spenderUserId,
    type,
    transaction_date: transactionDate,
    amount,
    memo: memoText,
    category: manualClass.category,
    payment_method: manualClass.payment_method,
    source: "my_web",
    raw_text: rawText,
  };
  try {
    const created = await createManualTransaction(env, body, { requestId: String(form.get("request_id") || ""), preserveEmptyCategory: form.get("quick_manual_category") === "1" && manualClass.category === "", autoMemo: form.get("quick_manual_memo") === "0" && rawText !== "" });
    if (created?.__duplicate_skipped) {
      return redirectResponse(duplicateSkippedReturnLocation(String(transactionDate).slice(0, 7) || month, selected.id));
    }
    return redirectResponse(myReturnLocation(String(transactionDate).slice(0, 7) || month, selected.id, { msg: "created" }));
  } catch (err) {
    rememberOpsEvent({ kind: "save_error", severity: isDatabaseBusyError(err) ? "warn" : "error", path: "/my/transactions", method: "POST", detail: safeError(err) });
    return redirectResponse(myReturnLocation(month, selected.id, { err: userSafeErrorCode(err) }));
  }
}

async function handleMyUpdateTransaction(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const id = String(form.get("id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const householdId = String(form.get("household_id") || "").trim();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  if (!canWriteMyHousehold(selected.role)) return redirectResponse(myReturnLocation(month, selected.id, { err: "write_not_allowed" }));
  const row = await getTransactionForUserEdit(env, id, selected.id);
  if (!row) return redirectResponse(myReturnLocation(month, selected.id, { err: "record_not_found" }));
  if (!canManageMyRecord(selected.role, row, userId)) return redirectResponse(myReturnLocation(month, selected.id, { err: "not_my_record" }));
  // V22.9.43: 구성원 권한이 ‘기록만’이면 누구의 기록이든(자기 기록이어도) 고치거나 지우지 못한다.
  const policyError = await memberRecordChangeError(env, selected.role, selected.id);
  if (policyError) return redirectResponse(myReturnLocation(month, selected.id, { err: policyError }));
  // V22.9.181 A2-03: 빈 채로 보낸 날짜는 거절한다 — 예전에는 날짜만 그대로 두고 다른 칸을 저장했다. 날짜 칸이 없는 요청은 원래 날짜 그대로다.
  const transactionDate = String(form.get("transaction_date") ?? (row.transaction_date || formatDate(nowKstDate()))).trim();
  const amount = parseMyAmount(form);
  if (!amount || amount <= 0) return redirectResponse(myReturnLocation(month, selected.id, { err: "amount_required" }));
  if (amount > MAX_TRANSACTION_AMOUNT) return redirectResponse(myReturnLocation(month, selected.id, { err: "amount_too_large" }));
  if (!isValidTransactionDateString(transactionDate)) return redirectResponse(myReturnLocation(month, selected.id, { err: "invalid_date" }));
  const members = await fetchHouseholdMembers(env, selected.id);
  const requestedUserId = String(form.get("user_id") || "").trim();
  if (requestedUserId && !activeSpenderExists(members, requestedUserId)) return redirectResponse(myReturnLocation(month, selected.id, { err: "spender_not_member" }));
  const patch = {
    type: normalizeTransactionType(String(form.get("type") || row.type || "expense")),
    transaction_date: transactionDate,
    amount,
    memo: String(form.get("memo") || "").trim(),
    category: String(form.get("category") || "").trim(),
    payment_method: String(form.get("payment_method") || "").trim(),
    user_id: canManageAllRecords(selected.role) && requestedUserId && activeSpenderExists(members, requestedUserId) ? requestedUserId : row.user_id,
  };
  try {
    // V22.9.94 C-9(외부 검토): 위에서 읽은 행(row)과 저장 사이에 다른 곳(카카오 수정·홈 수정·관리 API)이 저장하면 예전에는 일곱 칸을 모두 이 폼 값으로
    // 덮어썼다. 이제 읽은 값을 건 조건부 저장이라, 그 사이 바뀐 기록은 저장하지 않고 충돌(edit_conflict)을, 지워진 기록은 record_not_found 를 알린다.
    // 이 경로의 폼에는 원래 값(orig_*)이 없어, 읽기 전에 이미 바뀐 기록(옛 화면에서 보낸 값)은 가려내지 못한다 — 화면의 수정 폼은 /admin/update 를 쓴다.
    // V22.9.104 J-9: 구성원 저장에는 ‘지출자 = 나’ 조건도 건다(requireUserId, 같은 PATCH). 읽은 뒤 관리자가 지출자를 바꿨으면 저장하지 않고
    // record_edit_conflict 로 알린다. 소유자·관리자는 예전 그대로다.
    // V22.9.135 N-2: 구성원도 다른 사람의 기록을 고치므로 조건은 ‘지출자 = 위에서 읽은 사람’ 이다(그사이 지출자가 바뀌었으면 예전처럼 record_edit_conflict).
    const requireUserId = canManageAllRecords(selected.role) ? "" : String(row.user_id || "");
    const outcome = await updateTransactionIfUnchangedV22994(env, id, patch, row, { householdId: selected.id, actorUserId: userId, actorKind: "user", path: "/my/update", requireUserId });
    if (outcome.status === "missing") return redirectResponse(myReturnLocation(month, selected.id, { err: "record_not_found" }));
    if (outcome.status === "spender_changed") {
      rememberOpsEvent({ kind: "record_edit_conflict", severity: "info", path: "/my/update", method: "POST", detail: "spender_changed" });
      return redirectResponse(myReturnLocation(month, selected.id, { err: "record_edit_conflict" }));
    }
    if (outcome.status === "changed") return redirectResponse(myReturnLocation(month, selected.id, { err: "edit_conflict" }));
    try {
      await appendTransactionEditHistory(env, selected.id, id, row, { ...row, ...patch }, userId, members);
    } catch (historyError) {
      // The conditional save above already committed the edit (and its database
      // audit row). A secondary display-history failure must not tell the user that
      // the transaction itself failed or encourage a duplicate retry.
      rememberOpsEvent({ kind: "transaction_edit_history_save_failed", severity: "warn", path: "/my/update", method: "POST", detail: safeError(historyError) });
    }
    return redirectResponse(myReturnLocation(String(transactionDate).slice(0, 7) || month, selected.id, { msg: "updated" }));
  } catch (err) {
    rememberOpsEvent({ kind: "my_record_update_failed", severity: "warn", path: "/my/update", method: "POST", detail: safeError(err) });
    // V22.9.79 D-5: 환불과 연결된 기록의 종류·금액·환급 분류·날짜를 바꾸면 DB 트리거(refund_link_guard_v22979)가 막는다.
    // V22.9.80 T-12: 트리거가 알려 준 이유(종류·금액·환급 분류·날짜)별 코드로 돌려보낸다. 이유를 모르면 refund_link_locked.
    const refundLocked = refundLinkLockedCode(err);
    // V22.9.119 O-1 후속(독립 검토 G): 카카오 기록의 날짜·금액·구분을 바꿔 같은 날·같은 문장·같은 금액의 내 카카오 기록이 둘이 되면 운영 유니크
    // 인덱스가 거절한다. 다시 해도 같으므로 ‘새로고침 후 다시 시도’(record_update_failed) 대신 그 사실을 알린다.
    return redirectResponse(myReturnLocation(month, selected.id, { err: isUncertainStorageWrite(err) ? "db_write_unknown" : refundLocked || (isKakaoRequestUniqueConflictV229119(err) ? "record_same_kakao_text" : "record_update_failed") }));
  }
}

async function handleMyDeleteTransaction(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const id = String(form.get("id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const householdId = String(form.get("household_id") || "").trim();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  if (!canWriteMyHousehold(selected.role)) return redirectResponse(myReturnLocation(month, selected.id, { err: "write_not_allowed" }));
  const row = await getTransactionForUserEdit(env, id, selected.id);
  if (!row) return redirectResponse(myReturnLocation(month, selected.id, { err: "record_not_found" }));
  if (!canManageMyRecord(selected.role, row, userId)) return redirectResponse(myReturnLocation(month, selected.id, { err: "not_my_record" }));
  // V22.9.43: 구성원 권한이 ‘기록만’이면 누구의 기록이든(자기 기록이어도) 고치거나 지우지 못한다.
  const policyError = await memberRecordChangeError(env, selected.role, selected.id);
  if (policyError) return redirectResponse(myReturnLocation(month, selected.id, { err: policyError }));
  try {
    // V22.9.104 J-9: 구성원 삭제는 위에서 읽은 일곱 칸(지출자 포함)이 그대로일 때만 지운다(조건부 삭제 함수 — 감사 삭제 함수 대신이라 DB 요청 수 같음).
    // 읽은 뒤 관리자가 지출자를 바꿨거나 다른 사람이 고쳤으면 지우지 않고 record_edit_conflict 로 알린다. 소유자·관리자는 예전 그대로다.
    if (canManageAllRecords(selected.role)) {
      await deleteTransactionWithAudit(env, id, selected.id, { actorUserId: userId, actorKind: "user" });
    } else if (await deleteTransactionIfUnchanged(env, row, selected.id, { actorUserId: userId, actorKind: "user" }) === "changed") {
      rememberOpsEvent({ kind: "record_edit_conflict", severity: "info", path: "/my/delete", method: "POST", detail: "delete_changed" });
      return redirectResponse(myReturnLocation(month, selected.id, { err: "record_edit_conflict" }));
    }
    return redirectResponse(myReturnLocation(month, selected.id, { msg: "deleted" }));
  } catch (err) {
    rememberOpsEvent({ kind: "my_record_delete_failed", severity: "warn", path: "/my/delete", method: "POST", detail: safeError(err) });
    return redirectResponse(myReturnLocation(month, selected.id, { err: isUncertainStorageWrite(err) ? "db_write_unknown" : "record_delete_failed" }));
  }
}

// V22.9.87 T-16(디자인 작업 지시서, 사용자 결정 2026-10-29): 저장 알림의 ‘실행 취소’. 서버가 서명한 표(readQuickUndoTicket — 이 로그인 사용자 것,
// 60초 안)가 있어야 하고, 지울 기록 번호·가계부는 주소가 아니라 표에서 읽는다. 그다음은 위 /my/delete 와 같은 검사(가계부 쓰기 권한·내 기록이거나
// 소유자·관리자·구성원 ‘기록만’ 정책)이고, 저장한 뒤 바뀐 기록(지문이 다르면)은 지우지 않는다. 같은 출처 검사는 라우터 전역(csrfOriginAllowed)이 한다.
// 감사 기록은 보통 삭제와 같은 actor_kind "user" 다(DB 함수가 받는 값을 늘리지 않는다). 돌아갈 곳은 저장했던 화면(return_to)이고 msg=undone 을 붙인다.
async function handleMyQuickUndo(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const back = (householdId, extra) => {
    const fallback = `/app?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}`;
    const target = new URL(safeUserReturnPath(String(form.get("return_to") || ""), fallback), "https://accountbook.local");
    for (const key of ["msg", "err", "balert", "saved_rid", "saved_qd", "undo", "restore", "quick", "day_detail", "rid"]) target.searchParams.delete(key);
    for (const [key, value] of Object.entries(extra)) target.searchParams.set(key, value);
    return `${target.pathname}${target.search}${target.hash}`;
  };
  const ticket = await readQuickUndoTicket(env, form.get("ticket"), userId);
  if (!ticket) return redirectResponse(back("", { err: "undo_expired" }));
  const { selected } = await getMySelectedHousehold(env, userId, ticket.h);
  if (!selected || String(selected.id) !== String(ticket.h)) return redirectResponse(back("", { err: "undo_expired" }));
  if (!canWriteMyHousehold(selected.role)) return redirectResponse(back(selected.id, { err: "write_not_allowed" }));
  const row = await getTransactionForUserEdit(env, ticket.r, selected.id);
  if (!row) return redirectResponse(back(selected.id, { err: "record_not_found" }));
  if (!canManageMyRecord(selected.role, row, userId)) return redirectResponse(back(selected.id, { err: "not_my_record" }));
  const policyError = await memberRecordChangeError(env, selected.role, selected.id);
  if (policyError) return redirectResponse(back(selected.id, { err: policyError }));
  if (await quickUndoFingerprint(row) !== ticket.f) return redirectResponse(back(selected.id, { err: "undo_changed" }));
  try {
    // V22.9.88 Y-2: 위 비교와 지우기 사이에 바뀐 기록은 DB 가 잠근 채 다시 견줘 지우지 않는다(deleteTransactionIfUnchanged).
    const outcome = await deleteTransactionIfUnchanged(env, row, selected.id, { actorUserId: userId, actorKind: "user" });
    if (outcome === "changed") return redirectResponse(back(selected.id, { err: "undo_changed" }));
    return redirectResponse(back(selected.id, { msg: "undone" }));
  } catch (err) {
    rememberOpsEvent({ kind: "my_record_undo_failed", severity: "warn", path: "/my/undo", method: "POST", detail: safeError(err) });
    return redirectResponse(back(selected.id, { err: isUncertainStorageWrite(err) ? "db_write_unknown" : "record_delete_failed" }));
  }
}

// V22.9.90(사용자 피드백 2026-10-30 "삭제하면 5초뒤 삭제되는데 바로 삭제되게하고 되돌리기를 5초 유지해줘"): 웹 삭제의 ‘되돌리기’. 삭제는 누르는 즉시
// 하고, 돌아간 홈 알림(msg=deleted)에 이 경로로 보내는 ‘되돌리기’ 폼 단추를 둔다(알림은 5초 보인다). 서버가 서명한 표(readDeleteRestoreTicket — 이 로그인
// 사용자 것, 60초 안)가 있어야 하고, 되살릴 기록 번호·가계부는 주소가 아니라 표에서 읽는다. 되살릴 값은 DB 감사 기록(이 사용자가 표를 받기 직전에 지운
// 그 행 전체)이고 카카오 ‘복구’와 같은 칸·같은 기록 번호로 다시 넣는다(reinsertDeletedTransaction). 검사는 /my/undo 와 같다(가계부 쓰기 권한·내 기록이거나
// 소유자·관리자·구성원 ‘기록만’ 정책). 이미 있으면(앞선 되돌리기가 응답만 잃었으면) 다시 넣지 않고 되살린 것으로 본다. 같은 출처 검사는 라우터 전역이 한다.
// 돌아갈 곳은 지운 화면(return_to)이고 msg=restored 를 붙인다.
async function handleMyDeleteRestore(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const back = (householdId, extra) => {
    const fallback = `/app?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}`;
    const target = new URL(safeUserReturnPath(String(form.get("return_to") || ""), fallback), "https://accountbook.local");
    for (const key of ["msg", "err", "balert", "saved_rid", "saved_qd", "undo", "restore", "quick", "day_detail", "rid"]) target.searchParams.delete(key);
    for (const [key, value] of Object.entries(extra)) target.searchParams.set(key, value);
    return `${target.pathname}${target.search}${target.hash}`;
  };
  const ticket = await readDeleteRestoreTicket(env, form.get("ticket"), userId);
  if (!ticket) return redirectResponse(back("", { err: "restore_expired" }));
  const { selected } = await getMySelectedHousehold(env, userId, ticket.h);
  if (!selected || String(selected.id) !== String(ticket.h)) return redirectResponse(back("", { err: "restore_expired" }));
  if (!canWriteMyHousehold(selected.role)) return redirectResponse(back(selected.id, { err: "write_not_allowed" }));
  const findById = async (id) => {
    const rows = await supabase(env, `/rest/v1/transactions?select=${KAKAO_TX_SELECT_V4}&id=eq.${encodeURIComponent(id)}&household_id=eq.${encodeURIComponent(selected.id)}&limit=1`, { method: "GET" }) || [];
    return Array.isArray(rows) ? rows[0] || null : null;
  };
  try {
    if (await findById(ticket.r)) return redirectResponse(back(selected.id, { msg: "restored" }));
    // 표를 받은 그 삭제의 행만 쓴다. 그 뒤 다시 지운 기록(다른 사람이든 나든, 몇 초 뒤든)이면 restore_changed 로 거절한다 — V22.9.94 C-4: 표의 감사
    // 기록 번호(a)와 가장 최근 삭제 감사의 번호를 견준다(fetchDeletedTransactionAudit).
    const { row, reason } = await fetchDeletedTransactionAudit(env, { transactionId: ticket.r, householdId: selected.id, userId, deletedAt: ticket.d, auditId: ticket.a });
    if (!row) return redirectResponse(back(selected.id, { err: reason === "changed" ? "restore_changed" : "restore_expired" }));
    if (!canManageMyRecord(selected.role, row, userId)) return redirectResponse(back(selected.id, { err: "not_my_record" }));
    const policyError = await memberRecordChangeError(env, selected.role, selected.id);
    if (policyError) return redirectResponse(back(selected.id, { err: policyError }));
    await reinsertDeletedTransaction(env, selected.id, row, findById);
    return redirectResponse(back(selected.id, { msg: "restored" }));
  } catch (err) {
    rememberOpsEvent({ kind: "my_record_restore_failed", severity: "warn", path: "/my/restore", method: "POST", detail: safeError(err) });
    return redirectResponse(back(selected.id, { err: isUncertainStorageWrite(err) ? "db_write_unknown" : "restore_failed" }));
  }
}
// @build:exports-start
export {
  activeSpenderExists, getTransactionForUserEdit, handleMyAddTransaction, handleMyDeleteRestore,
  handleMyDeleteTransaction, handleMyQuickUndo, handleMyUpdateTransaction, memberCanBeSpender,
  transactionEditHistoryKey,
};
// @build:exports-end
