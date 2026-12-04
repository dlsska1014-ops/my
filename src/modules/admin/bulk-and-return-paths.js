// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { safeError } from "../runtime/leases.js";
import { redirectResponse } from "../runtime/http.js";
import { safeAdminReturnPath, verifyAdminSession } from "../auth/crypto-admin-session.js";
import {
  FORM_HOUSEHOLD_MANY_ERROR_V229155, fetchTransactionRowsByIds, formHouseholdChoiceV229155,
  isValidTransactionDateString, transactionReturnFallback,
} from "./transactions-households.js";
import { fetchHouseholdMembers } from "../data/households-members-rows.js";
import { refundLinkLockedReason } from "../domain/refund-links.js";
import { bulkUpdateSkippingRefundLocks } from "../features/settlement-refund-links.js";
import { activeSpenderExists } from "../my/transactions.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { supabase } from "../data/supabase-client.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { bulkTransactionsAtomic } from "../domain/transactions-core.js";
// @build:imports-end

async function handleAdminBulkUpdate(request, env) {
  let form = null;
  let month = currentMonthKst();
  let householdId = "";
  try {
    if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
    form = await request.formData();
    const ids = [...new Set(form.getAll("ids").map((x) => String(x || "").trim()).filter(Boolean))];
    month = validMonth(String(form.get("month") || "")) || currentMonthKst();
    // V22.9.155 Codex 재검토(P2): 가계부 칸은 기록 하나 수정·삭제·빠른 기록과 같은 규칙(formHouseholdChoiceV229155)으로 한 번만 정한다 — 서로 다른 값이
    // 둘 이상이면 일괄 함수 전에 거절한다(예전에는 첫 값으로 진행했다).
    const householdChoice = formHouseholdChoiceV229155(form);
    householdId = householdChoice.id;

    if (!ids.length) {
      return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: "선택된 거래가 없습니다." }), { err: "선택된 거래가 없습니다." }));
    }
    if (householdChoice.many) {
      return redirectResponse(returnLocation(form, transactionReturnFallback(month, "", { err: FORM_HOUSEHOLD_MANY_ERROR_V229155 }), { err: FORM_HOUSEHOLD_MANY_ERROR_V229155 }));
    }
    if (!householdId) {
      return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: "가계부를 먼저 선택하세요." }), { err: "가계부를 먼저 선택하세요." }));
    }
    const targets = await fetchTransactionRowsByIds(env, ids);
    if (targets.length !== ids.length || targets.some((row) => String(row.household_id || "") !== householdId)) {
      return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: "선택 거래에 다른 가계부 기록이 섞여 있어 작업을 취소했습니다." }), { err: "선택 거래에 다른 가계부 기록이 섞여 있어 작업을 취소했습니다." }));
    }

    if (String(form.get("bulk_delete") || "") === "1") {
      await bulkTransactionsAtomic(env, ids, householdId, {}, { actorKind: "admin_bulk", delete: true });
      // V22.9.81 U-18: 성공 안내는 코드로 보낸다. 예전에는 ‘N건 삭제 완료’ 자유 문장이 코드를 덮어써, 화면의 formatMessage 가 모르는 값으로 읽고
      // ‘요청을 처리하지 못했습니다’(실패 문장)를 초록 성공 칸에 보였다.
      return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { msg: "bulk_deleted" }), { msg: "bulk_deleted" }));
    }

    const patch = {};
    const bulkType = String(form.get("bulk_quick_type") || form.get("bulk_type") || "").trim();
    const category = String(form.get("bulk_category") || "").trim();
    const payment = String(form.get("bulk_payment_method") || "").trim();
    const date = String(form.get("bulk_transaction_date") || "").trim();
    const userId = String(form.get("bulk_user_id") || "").trim();
    if (bulkType === "income" || bulkType === "expense") patch.type = bulkType;
    if (category) patch.category = category;
    if (payment || String(form.get("clear_payment_method") || "") === "1") patch.payment_method = payment;
    if (date) {
      if (!isValidTransactionDateString(date)) {
        return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: "날짜 형식이 올바르지 않습니다." }), { err: "날짜 형식이 올바르지 않습니다." }));
      }
      patch.transaction_date = date;
    }
    if (userId) {
      const members = await fetchHouseholdMembers(env, householdId);
      if (!activeSpenderExists(members, userId)) {
        return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: "선택한 지출자가 이 가계부의 참여자가 아닙니다." }), { err: "선택한 지출자가 이 가계부의 참여자가 아닙니다." }));
      }
      patch.user_id = userId;
    }

    if (!Object.keys(patch).length) {
      return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: "변경할 값이 없습니다." }), { err: "변경할 값이 없습니다." }));
    }

    // V22.9.80 T-12: 환불과 연결돼 트리거가 막는 기록은 빼고 나머지만 고친다. 연결된 기록이 없으면 예전과 같은 한 번의 요청이다.
    const outcome = await bulkUpdateSkippingRefundLocks(env, ids, householdId, patch, { actorKind: "admin_bulk" });
    if (outcome.skipped.length) {
      const note = `선택한 ${ids.length}건 중 ${outcome.updatedIds.length}건을 수정했습니다. 환불과 연결돼 바꿀 수 없는 ${outcome.skipped.length}건은 그대로 두었습니다. 연결은 정산 화면의 ‘환불·환급’에서 풀 수 있습니다.`;
      return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: note }), { err: note }));
    }
    // V22.9.81 U-18: 일괄 수정 성공도 코드(bulk_updated)로 보낸다(자유 문장 ‘N건 일괄 수정 완료’는 화면에서 실패 문장으로 보였다).
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { msg: "bulk_updated" }), { msg: "bulk_updated" }));
  } catch (err) {
    rememberOpsEvent({ kind: "transaction_bulk_update_failed", severity: "warn", path: "/admin/transactions/bulk", method: "POST", detail: safeError(err) });
    // V22.9.80 T-12: 트리거가 막았는데 막힌 기록을 가려내지 못했거나 모두 막혔으면 아무것도 바뀌지 않았다. 이유를 그대로 알린다.
    // V22.9.94 C-11(외부 검토): 결과를 모르는 실패(응답 없음·시한·5xx — 저장소는 이미 지웠거나 바꿨을 수 있다)에도 ‘기존 기록은 유지됩니다’라고 했고,
    // 일괄 삭제에도 ‘수정하지 못했습니다’라고 했다. 이제 결과 모름은 다시 보내지 말고 목록부터 확인하라고 알리고(이 화면으로 돌아오면 목록을 새로 읽는다),
    // 거절(4xx·검증)만 ‘기존 기록은 유지됩니다’다. 삭제와 수정 문장을 나눈다.
    const isDelete = String(form?.get?.("bulk_delete") || "") === "1";
    const message = refundLinkLockedReason(err)
      ? "환불과 연결된 기록이 있어 아무것도 바꾸지 않았습니다. 연결은 정산 화면의 ‘환불·환급’에서 먼저 풀어 주세요."
      : isUncertainStorageWrite(err)
        ? (isDelete
          ? "삭제 결과를 확인하지 못했습니다. 같은 요청을 다시 보내지 말고, 목록을 새로 고쳐 선택한 기록이 지워졌는지 먼저 확인해 주세요."
          : "일괄 수정 결과를 확인하지 못했습니다. 같은 요청을 다시 보내지 말고, 목록을 새로 고쳐 바뀌었는지 먼저 확인해 주세요.")
        : isDelete
          ? "선택한 거래내역을 삭제하지 못했습니다. 기존 기록은 유지됩니다."
          : "선택한 거래내역을 수정하지 못했습니다. 기존 기록은 유지됩니다.";
    const fallback = transactionReturnFallback(month, householdId, { err: message });
    return redirectResponse(form ? returnLocation(form, fallback, { err: message }) : fallback);
  }
}

async function bulkDeleteTransactions(env, ids) {
  const cleanIds = [...new Set((ids || []).map((id) => String(id || "").trim()).filter((id) => /^[0-9a-fA-F-]{20,80}$/.test(id)))];
  if (!cleanIds.length) return { deleted: 0, failed: ids.length, error: "삭제 가능한 거래 ID가 없습니다." };

  let deleted = 0;
  let failed = 0;
  let lastError = "";

  for (let i = 0; i < cleanIds.length; i += 80) {
    const chunk = cleanIds.slice(i, i + 80);
    const params = new URLSearchParams();
    params.set("id", `in.(${chunk.join(",")})`);
    try {
      await supabase(env, `/rest/v1/transactions?${params.toString()}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
      deleted += chunk.length;
    } catch (err) {
      lastError = safeError(err);
      for (const id of chunk) {
        try {
          await supabase(env, `/rest/v1/transactions?id=eq.${encodeURIComponent(id)}`, {
            method: "DELETE",
            headers: { Prefer: "return=minimal" },
          });
          deleted += 1;
        } catch (innerErr) {
          failed += 1;
          lastError = safeError(innerErr);
        }
      }
    }
  }
  return { deleted, failed, error: lastError };
}

function returnLocation(form, fallback, extra = {}) {
  const raw = String(form.get("return_to") || "");
  // V22.9.76 감사 C-2: 정규화 전 문자열만 보면 "/.//x"(정규화하면 "//x")나 "/\x"·중간에 탭이 낀 경로(브라우저가 "//x"로 읽음)가
  // 다른 사이트 주소로 나갈 수 있었다. 정규화한 뒤에도 같은 사이트 경로인지 보는 관리자 복귀 경로 검사를 통과해야 쓴다.
  let path = raw && safeAdminReturnPath(raw, "") ? raw : fallback;
  if (Object.keys(extra).length) {
    const u = new URL(path, "https://dummy.local");
    for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== null && String(v) !== "") u.searchParams.set(k, String(v));
    path = u.pathname + u.search + u.hash;
  }
  return path;
}

function safeUserReturnPath(raw = "", fallback = "/my/households") {
  const value = String(raw || "").trim();
  if (!value.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value)) return fallback;
  let parsed;
  try { parsed = new URL(value, "https://accountbook.local"); }
  catch (err) { return fallback; }
  const allowed = [
    "/my", "/app", "/menu", "/budgets", "/settlement-summary", "/keyword-guide",
    "/reserve-plans", "/budget-alerts", "/meeting-households", "/household-create-join",
  ];
  const ok = allowed.some((prefix) => parsed.pathname === prefix || parsed.pathname.startsWith(prefix + "/"));
  return ok ? `${parsed.pathname}${parsed.search}${parsed.hash}` : fallback;
}
// @build:exports-start
export { handleAdminBulkUpdate, returnLocation, safeUserReturnPath };
// @build:exports-end
