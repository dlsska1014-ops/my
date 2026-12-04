// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { appName } from "../public/site-config.js";
import { constantTimeTextEqual, jsonResponse } from "../runtime/http.js";
import { verifyAdminSession } from "../auth/crypto-admin-session.js";
import {
  MAX_TRANSACTION_AMOUNT, fetchTransactionRowById, fetchTransactionRowsByIds,
  isValidTransactionDateString,
} from "../admin/transactions-households.js";
import { fetchHouseholdMembers } from "../data/households-members-rows.js";
import { refundLinkLockedReason } from "../domain/refund-links.js";
import { bulkUpdateSkippingRefundLocks } from "../features/settlement-refund-links.js";
import { activeSpenderExists } from "../my/transactions.js";
import { formatMessageText } from "../kakao/reply-texts.js";
import { isKakaoRequestUniqueConflictV229119 } from "../kakao/response-builders.js";
import { supabase } from "../data/supabase-client.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import {
  createManualTransaction, deleteTransactionWithAudit, getCalendar, getStats, listTransactions,
  numberWithCommas, updateTransaction,
} from "../domain/transactions-core.js";
import { parseStrictAmount } from "../domain/strict-input.js";
// @build:imports-end

// V22.9.119 O-1 후속 2(재검토 P3): 카카오 기록의 날짜·금액·구분을 바꿔 같은 날·같은 문장·같은 금액의 내 카카오 기록이 둘이 되면 운영 유니크 인덱스
// (transactions_kakao_request_unique_idx)가 거절한다(일괄 수정 함수는 한 트랜잭션이라 아무것도 바뀌지 않는다). 예전에는 처리하지 못한 오류(500 ‘잠시 후
// 다시 시도해 주세요’)로 나갔다 — 다시 해도 같으므로 웹 수정(/my/update)과 같은 코드·문장(record_same_kakao_text)의 409 로 답한다. 다른 오류는 그대로 던진다.
function adminApiSameKakaoTextV229119(err, detail = "") {
  if (!isKakaoRequestUniqueConflictV229119(err)) return null;
  rememberOpsEvent({ kind: "transaction_update_failed", severity: "warn", path: "/api/transactions", method: "PATCH", detail: `record_same_kakao_text:${detail}` });
  return jsonResponse({ ok: false, error: "record_same_kakao_text", reason: "record_same_kakao_text", message: formatMessageText("record_same_kakao_text") }, 409);
}

// V22.9.156 B(추적표 V155:F-6): 관리자 JSON API 의 가계부 범위. 예전에는 가계부를 고르지 않은 읽기(bootstrap 통계·기록 목록·통계·달력)가 모든 가계부를
// 합쳐 읽었고, bootstrap 은 모든 가계부를 오래된 순으로 개수 제한 없이 읽었으며(PostgREST 1,000줄에서 잘림), 일괄 수정은 대상들이 한 가계부에 속하는지만
// 봤다(어느 가계부인지는 묻지 않았다). 이제 가계부를 하나 고른 요청만 읽고 고친다 — V22.9.155 관리 화면(가계부 고르기·기록 하나 수정·삭제·일괄)과 같은 규칙.
//  · 가계부 칸 = 주소의 household_id(여럿일 수 있다)와 본문의 household_id. 공백을 뗀 서로 다른 값이 정확히 하나일 때만 그 가계부, 없으면 400
//    household_required, 둘 이상이면 400 household_many(어느 것도 읽거나 쓰지 않는다 — formHouseholdChoiceV229155 와 같은 규칙).
//  · bootstrap 의 가계부 목록 = 관리 화면 가계부 목록과 같은 꼴(만든 시각 → 같으면 id, 새것부터) ADMIN_API_HOUSEHOLD_LIMIT_V229156 곳(더 있으면
//    households_more). 가계부를 고르지 않은 bootstrap 은 통계 없이 400 이고 이 목록을 함께 싣는다(화면의 가계부 고르기와 같은 몫).
//  · 일괄 수정은 고른 가계부의 기록일 때만 — 없는 기록과 다른 가계부의 기록은 같은 답(409 household_scope_mismatch, 같은 안내)이다.
const ADMIN_API_HOUSEHOLD_LIMIT_V229156 = 30;
const ADMIN_API_HOUSEHOLD_REQUIRED_V229156 = "가계부를 하나 고른 뒤 다시 요청해 주세요(household_id). 모든 가계부를 합쳐 읽거나 고치지 않아요.";
const ADMIN_API_HOUSEHOLD_MANY_V229156 = "가계부가 둘 이상 실려 처리하지 않았습니다. 요청에 가계부(household_id)를 하나만 실어 주세요.";
const ADMIN_API_SCOPE_MISMATCH_V229156 = "고른 가계부에서 찾지 못한 기록이 있어 아무것도 바꾸지 않았습니다. 기록 목록을 새로 읽은 뒤 다시 골라 주세요.";

// 요청의 가계부 칸(주소 + 본문). 본문의 household_id 가 글자가 아니면(숫자·배열·객체) 가계부가 없는 요청으로 본다(invalid).
function adminApiHouseholdChoiceV229156(url, body = null) {
  const values = url.searchParams.getAll("household_id");
  let invalid = false;
  if (body && Object.hasOwn(body, "household_id") && body.household_id !== undefined && body.household_id !== null) {
    if (typeof body.household_id === "string") values.push(body.household_id);
    else invalid = true;
  }
  const ids = [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
  return { id: !invalid && ids.length === 1 ? ids[0] : "", many: ids.length > 1, invalid };
}

// 가계부 칸이 하나가 아니면 그 답(400), 하나면 null. extra = 답에 함께 실을 칸(bootstrap 의 가계부 목록).
function adminApiHouseholdErrorV229156(choice, extra = {}) {
  if (choice.many && !choice.invalid) return jsonResponse({ ok: false, error: "household_many", reason: "household_many", message: ADMIN_API_HOUSEHOLD_MANY_V229156, ...extra }, 400);
  if (!choice.id) return jsonResponse({ ok: false, error: "household_required", reason: "household_required", message: ADMIN_API_HOUSEHOLD_REQUIRED_V229156, ...extra }, 400);
  return null;
}

async function handleApi(request, env, url) {
  if (!isAdmin(request, env) && !(await verifyAdminSession(request, env))) {
    return jsonResponse({ ok: false, error: "unauthorized", reason: "unauthorized", message: "로그인이 필요합니다. 다시 로그인해 주세요." }, 401);
  }

  const method = request.method;
  const path = url.pathname;

  if (path === "/api/bootstrap" && method === "GET") {
    const read = safeArrayV229156(await supabase(env, `/rest/v1/households?select=id,name,invite_code,created_at&order=created_at.desc,id.desc&limit=${ADMIN_API_HOUSEHOLD_LIMIT_V229156 + 1}`, { method: "GET" }));
    const households = read.slice(0, ADMIN_API_HOUSEHOLD_LIMIT_V229156);
    const listing = { households, households_limit: ADMIN_API_HOUSEHOLD_LIMIT_V229156, households_more: read.length > ADMIN_API_HOUSEHOLD_LIMIT_V229156 };
    const choice = adminApiHouseholdChoiceV229156(url);
    const scopeError = adminApiHouseholdErrorV229156(choice, listing);
    if (scopeError) return scopeError;
    const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
    const householdId = choice.id;
    const stats = await getStats(env, householdId, month);
    // default_household_id 는 고른 가계부다(예전 = 가장 먼저 만든 가계부 — 가계부를 고르지 않은 요청이 그 가계부를 기본으로 삼지 않게).
    return jsonResponse({ ok: true, app: appName(env), month, selected_household_id: householdId, default_household_id: householdId, ...listing, summary: { total_balance: stats.totals.balance, month_income: stats.totals.income, month_expense: stats.totals.expense }, stats });
  }

  if (path === "/api/transactions" && method === "GET") {
    const choice = adminApiHouseholdChoiceV229156(url);
    const scopeError = adminApiHouseholdErrorV229156(choice);
    if (scopeError) return scopeError;
    // 목록 읽기(listTransactions)는 주소의 household_id 를 그대로 쓰므로 다듬은 값 하나로 바꿔 넘긴다.
    const scoped = new URL(url.toString());
    scoped.searchParams.set("household_id", choice.id);
    return listTransactions(env, scoped);
  }

  if (path === "/api/transactions" && method === "POST") {
    const parsed = await readAdminApiJson(request);
    if (!parsed.ok) return parsed.response;
    const invalid = validateAdminApiTransactionBody(parsed.body, false);
    if (invalid) return invalid;
    // V22.9.156: 본문의 가계부와 주소의 가계부가 다르면(가계부 칸이 둘) 쓰지 않는다. 쓰는 가계부는 앞뒤 빈칸을 뗀 값이다.
    const choice = adminApiHouseholdChoiceV229156(url, parsed.body);
    const scopeError = adminApiHouseholdErrorV229156(choice);
    if (scopeError) return scopeError;
    const body = normalizeApiTransactionBody(parsed.body);
    body.household_id = choice.id;
    const members = await fetchHouseholdMembers(env, body.household_id);
    if (!activeSpenderExists(members, body.user_id)) return jsonResponse({ ok: false, error: "spender_not_household_member", reason: "spender_not_household_member", message: "선택한 지출자가 이 가계부의 활성 참여자가 아닙니다." }, 400);
    const created = await createManualTransaction(env, body);
    return jsonResponse({ ok: true, item: created });
  }

  if (path === "/api/transactions/batch" && method === "PATCH") {
    const parsed = await readAdminApiJson(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body;
    const ids = [...new Set((body.ids || []).map((x) => String(x || "").trim()).filter(Boolean))];
    if (!ids.length) return jsonResponse({ ok: false, error: "ids_required", reason: "ids_required", message: "처리할 기록을 먼저 선택해 주세요." }, 400);
    if (ids.length > 500) return jsonResponse({ ok: false, error: "too_many_ids", reason: "too_many_ids", message: "한 번에 최대 500건까지 처리할 수 있습니다." }, 400);
    // V22.9.156: 일괄 수정은 요청이 고른 가계부(주소·본문의 household_id — 하나만)의 기록만 고친다. 본문의 household_id 는 바꿀 칸이 아니라 범위다
    // (바꿀 칸 검사에는 넣지 않는다 — 출처 source 는 예전처럼 바꿀 수 없는 칸).
    const choice = adminApiHouseholdChoiceV229156(url, body);
    const scopeError = adminApiHouseholdErrorV229156(choice);
    if (scopeError) return scopeError;
    const { household_id: _scopeHouseholdId, ...patchBody } = body;
    const invalid = validateAdminApiTransactionBody(patchBody, true);
    if (invalid) return invalid;
    const patch = normalizeApiTransactionBody(patchBody, true);
    if (!Object.keys(patch).length) return jsonResponse({ ok: false, error: "empty_patch", reason: "empty_patch", message: "변경할 내용이 없습니다." }, 400);
    const targets = await fetchTransactionRowsByIds(env, ids);
    // 없는 기록과 다른 가계부의 기록은 같은 답(V22.9.155 관리자 기록 하나 수정·삭제와 같은 규칙 — 둘을 가를 수 없게).
    if (targets.length !== ids.length || targets.some((row) => String(row?.household_id || "") !== choice.id)) return jsonResponse({ ok: false, error: "household_scope_mismatch", reason: "household_scope_mismatch", message: ADMIN_API_SCOPE_MISMATCH_V229156 }, 409);
    if (patch.user_id) {
      const members = await fetchHouseholdMembers(env, choice.id);
      if (!activeSpenderExists(members, patch.user_id)) return jsonResponse({ ok: false, error: "spender_not_household_member", reason: "spender_not_household_member", message: "선택한 지출자가 이 가계부의 활성 참여자가 아닙니다." }, 400);
    }
    // V22.9.80 T-12: 환불과 연결돼 트리거가 막는 기록은 빼고 나머지만 고친다(빠진 기록은 skipped 로 알린다).
    let outcome;
    try {
      outcome = await bulkUpdateSkippingRefundLocks(env, ids, choice.id, patch, { actorKind: "admin_api_bulk" });
    } catch (err) {
      const reason = refundLinkLockedReason(err);
      if (!reason) { const same = adminApiSameKakaoTextV229119(err, "batch"); if (same) return same; throw err; }
      return jsonResponse({ ok: false, error: "refund_link_locked", reason, message: "환불과 연결된 기록이 있어 아무것도 바꾸지 않았습니다. 연결은 정산 화면의 ‘환불·환급’에서 먼저 풀어 주세요.", ...(err.refundLinkSkipped ? { skipped: err.refundLinkSkipped } : {}) }, 409);
    }
    if (outcome.skipped.length) {
      return jsonResponse({ ok: true, updatedCount: outcome.updatedIds.length, skippedCount: outcome.skipped.length, skipped: outcome.skipped, message: `환불과 연결돼 바꿀 수 없는 ${outcome.skipped.length}건은 그대로 두고 ${outcome.updatedIds.length}건을 수정했습니다.` });
    }
    return jsonResponse({ ok: true, updatedCount: ids.length });
  }

  const txMatch = path.match(/^\/api\/transactions\/([0-9a-fA-F-]{32,36})$/);
  if (txMatch && method === "PATCH") {
    const parsed = await readAdminApiJson(request);
    if (!parsed.ok) return parsed.response;
    const invalid = validateAdminApiTransactionBody(parsed.body, true);
    if (invalid) return invalid;
    const body = normalizeApiTransactionBody(parsed.body, true);
    if (!Object.keys(body).length) return jsonResponse({ ok: false, error: "empty_patch", reason: "empty_patch", message: "변경할 내용이 없습니다." }, 400);
    const target = await fetchTransactionRowById(env, txMatch[1]);
    if (!target) return jsonResponse({ ok: false, error: "not_found", reason: "not_found", message: "요청한 내용을 찾지 못했습니다." }, 404);
    if (body.user_id) {
      const members = await fetchHouseholdMembers(env, target.household_id);
      if (!activeSpenderExists(members, body.user_id)) return jsonResponse({ ok: false, error: "spender_not_household_member", reason: "spender_not_household_member", message: "선택한 지출자가 이 가계부의 활성 참여자가 아닙니다." }, 400);
    }
    let updated;
    try {
      updated = await updateTransaction(env, txMatch[1], body, { householdId: target.household_id, actorKind: "admin_api" });
    } catch (err) {
      // V22.9.80 T-12: 환불 연결 보호 트리거가 막은 수정은 일반 오류(500)가 아니라 이유와 함께 409 로 답한다.
      const reason = refundLinkLockedReason(err);
      if (!reason) { const same = adminApiSameKakaoTextV229119(err, "single"); if (same) return same; throw err; }
      return jsonResponse({ ok: false, error: "refund_link_locked", reason, message: "환불과 연결된 기록이라 이 변경은 저장하지 않았습니다. 정산 화면의 ‘환불·환급’에서 연결을 먼저 풀어 주세요." }, 409);
    }
    return jsonResponse({ ok: true, item: updated });
  }

  if (txMatch && method === "DELETE") {
    const target = await fetchTransactionRowById(env, txMatch[1]);
    if (!target) return jsonResponse({ ok: false, error: "not_found", reason: "not_found", message: "요청한 내용을 찾지 못했습니다." }, 404);
    await deleteTransactionWithAudit(env, txMatch[1], target.household_id, { actorKind: "admin_api" });
    return jsonResponse({ ok: true });
  }

  // V22.9.156: 통계·달력도 가계부를 고르지 않으면 모든 가계부를 합치지 않고 400 이다(bootstrap·기록 목록과 같은 규칙).
  if (path === "/api/stats" && method === "GET") {
    const choice = adminApiHouseholdChoiceV229156(url);
    const scopeError = adminApiHouseholdErrorV229156(choice);
    if (scopeError) return scopeError;
    const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
    const stats = await getStats(env, choice.id, month);
    return jsonResponse({ ok: true, month, ...stats });
  }

  if (path === "/api/calendar" && method === "GET") {
    const choice = adminApiHouseholdChoiceV229156(url);
    const scopeError = adminApiHouseholdErrorV229156(choice);
    if (scopeError) return scopeError;
    const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
    const calendar = await getCalendar(env, choice.id, month);
    return jsonResponse({ ok: true, month, days: calendar });
  }

  return jsonResponse({ ok: false, error: "api_not_found", reason: "api_not_found", message: "요청한 API를 찾지 못했습니다." }, 404);
}

function normalizeApiTransactionBody(body = {}, partial = false) {
  const out = Object.create(null);
  const map = {
    household_id: body.household_id,
    user_id: body.user_id,
    type: body.type,
    amount: parseStrictAmount(body.amount, { min: 1 }),
    category: body.category,
    memo: body.memo ?? body.description,
    payment_method: body.payment_method ?? body.method,
    transaction_date: body.transaction_date ?? body.date,
    source: body.source || "ledger_live",
  };
  // V22.9.88 Y-5(Codex 지적): 부분 수정에서 메모·결제수단을 빈 값("" 또는 null)으로 보내면 지운다. 예전에는 빈 값을 ‘보내지 않음’과 같이 보고
  // 빼서 지울 길이 없었다. 보내지 않은 칸(키 없음)과 분류·구분·금액·날짜·지출자의 빈 값은 예전처럼 바꾸지 않는다.
  // 출처는 부분 수정에서 바꿀 수 없는 칸이라(validateAdminApiTransactionBody 가 거절) 넣지 않는다 — 예전에는 늘 기본값이 들어가 빈 수정도
  // ‘변경할 내용이 없습니다’(empty_patch)가 아니라 바꾸는 것 없는 수정·감사 기록이 됐다.
  const clearable = { memo: ["memo", "description"], payment_method: ["payment_method", "method"] };
  for (const [k, v] of Object.entries(map)) {
    if (partial && k === "source") continue;
    if (partial && (v === undefined || v === null || v === "")) {
      if (clearable[k]?.some((key) => Object.hasOwn(body, key))) out[k] = "";
      continue;
    }
    out[k] = v;
  }
  return out;
}

async function readAdminApiJson(request) {
  const text = await request.text();
  if (!text.trim()) return { ok: false, response: jsonResponse({ ok: false, error: "json_required", reason: "json_required", message: "JSON 요청 본문이 필요합니다." }, 400) };
  try {
    const body = JSON.parse(text);
    if (!body || Array.isArray(body) || typeof body !== "object") throw new Error("json_object_required");
    return { ok: true, body };
  } catch (err) {
    return { ok: false, response: jsonResponse({ ok: false, error: "invalid_json", reason: "invalid_json", message: "올바른 JSON 객체를 보내 주세요." }, 400) };
  }
}

function validateAdminApiTransactionBody(body = {}, partial = false) {
  // V22.9.37 감사 N13: ID·글자 칸은 문자열만, 금액은 공용 엄격 검증기(정수·범위)만 받는다. Number("0x10")=16,
  // Number("1e3")=1000, Number(true)=1 처럼 조용히 바뀌는 값과 객체·배열은 400 이다.
  const isText = (value) => typeof value === "string";
  if (!partial && !(isText(body.household_id) && body.household_id.trim())) return jsonResponse({ ok: false, error: "household_required", reason: "household_required", message: "가계부 ID가 필요합니다." }, 400);
  if (!partial && !(isText(body.user_id) && body.user_id.trim())) return jsonResponse({ ok: false, error: "spender_required", reason: "spender_required", message: "지출자 ID가 필요합니다." }, 400);
  if (partial && body.user_id !== undefined && body.user_id !== null && body.user_id !== "" && !isText(body.user_id)) return jsonResponse({ ok: false, error: "spender_required", reason: "spender_required", message: "지출자 ID는 문자열이어야 합니다." }, 400);
  if (partial && (Object.hasOwn(body, "household_id") || Object.hasOwn(body, "source"))) return jsonResponse({ ok: false, error: "immutable_field", reason: "immutable_field", message: "수정 요청에서 가계부와 원본 출처는 변경할 수 없습니다." }, 400);
  if ((!partial || Object.hasOwn(body, "type")) && !(isText(body.type) && ["expense", "income"].includes(body.type))) return jsonResponse({ ok: false, error: "invalid_type", reason: "invalid_type", message: "구분은 expense 또는 income이어야 합니다." }, 400);
  if ((!partial || Object.hasOwn(body, "amount")) && parseStrictAmount(body.amount, { min: 1 }) === null) return jsonResponse({ ok: false, error: "invalid_amount", reason: "invalid_amount", message: `금액은 1원 이상 ${numberWithCommas(MAX_TRANSACTION_AMOUNT)}원 이하의 정수여야 합니다.` }, 400);
  for (const key of ["category", "memo", "description", "payment_method", "method", "source"]) {
    if (body[key] !== undefined && body[key] !== null && !isText(body[key])) return jsonResponse({ ok: false, error: "invalid_text", reason: "invalid_text", message: "분류·내용·결제수단·출처는 문자열이어야 합니다." }, 400);
  }
  const date = body.transaction_date ?? body.date;
  if ((!partial || date !== undefined) && !(isText(date) && isValidTransactionDateString(date))) return jsonResponse({ ok: false, error: "invalid_date", reason: "invalid_date", message: "날짜는 실제 존재하는 YYYY-MM-DD 형식이어야 합니다." }, 400);
  return null;
}

function safeArrayV229156(value) {
  return Array.isArray(value) ? value : [];
}

function isAdmin(request, env) {
  const expected = String(env.ADMIN_API_TOKEN || "").trim();
  if (!expected) return false;
  const auth = request.headers.get("authorization") || "";
  return constantTimeTextEqual(auth, `Bearer ${expected}`);
}

async function readJson(request) {
  const text = await request.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch (_) {
    return {};
  }
}
// @build:exports-start
export { handleApi, readJson };
// @build:exports-end
