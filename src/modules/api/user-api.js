// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { safeError, withHouseholdSettingsRmw } from "../runtime/leases.js";
import { jsonResponse } from "../runtime/http.js";
import {
  MAX_TRANSACTION_AMOUNT, isValidTransactionDateString,
} from "../admin/transactions-households.js";
import { fetchMembersWithCategoryNamesV229173 } from "../settings/categories-keywords.js";
import { resolveManualInputClassification } from "../settings/payment-assets.js";
import {
  fetchReservePlans, isIncomeReservePlan, reserveDashboard,
} from "../settings/reserve-plans.js";
import {
  attachSpenderNames, attachSpenderNamesWithHistory, fetchAdminRows, fetchAdminRowsRange,
  fetchHouseholdMembers, fetchPostgrestRows, getScopedHouseholdsForPage, isRowLimitExceededError,
  memberNameMap, selectRequestedScopedHousehold,
} from "../data/households-members-rows.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import { buildBudgetAlertPolishModel } from "../features/budget-alerts-annual-goals.js";
import { refundDeductionNote } from "../domain/refund-links.js";
import { loadRefundDeductions } from "../features/settlement-refund-links.js";
import { parseJsonArraySettingStrict, saveSettingValue } from "../my/reports-premium.js";
import {
  canChangeMyHouseholdRecordsForView, canManageMyHousehold, canManageMyRecord, canWriteMyHousehold,
  memberRecordChangeError, memberRecordChangeMessage,
} from "../my/access-control.js";
import { memberCanBeSpender } from "../my/transactions.js";
import {
  fetchBudgets, fetchObservationMonthRows, fetchRecurringStrict,
} from "../domain/budgets.js";
import { transactionTitlePrivacyV229160 } from "../my/home-v2-render-v229150.js";
import { detectRecurringCandidates } from "../admin/pc-analysis-calendar.js";
import { roomViewLinkOpensV229136 } from "../auth/kakao-room-open.js";
import { addMonthsYm } from "../domain/analytics.js";
import { DEFAULT_CATEGORIES, DEFAULT_PAYMENTS } from "../admin/dashboard-fragments.js";
import { formatMessage, isMissingCategory, mergedOptions } from "../kakao/reply-texts.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { readJson } from "./admin-api.js";
import { supabase } from "../data/supabase-client.js";
import { currentMonthKst, formatDate, nowKstDate, validMonth } from "../nlu/date-payment.js";
import {
  filterNeedleTokens, filterRowMatchesToken, nextMonthStart, numberWithCommas,
} from "../domain/transactions-core.js";
// @build:imports-end

async function handleUserQuickInputClassification(request, env) {
  const body=await readJson(request);
  const householdId=String(body?.household_id || "").trim();
  if(!householdId || householdId.length>120 || !["income","expense"].includes(body?.type) || [body?.raw_text,body?.memo].some(value=>value!==undefined && (typeof value!=="string" || value.length>1000))) return jsonResponse({ok:false,error:"invalid_input"},400);
  const scope=await getScopedHouseholdsForPage(request,env);
  if(scope.scope==="none")return jsonResponse({ok:false,error:"unauthorized"},401);
  const household=selectRequestedScopedHousehold(scope.households,householdId);
  if(!household)return jsonResponse({ok:false,error:"no_household"},404);
  if(scope.scope!=="admin" && !canWriteMyHousehold(household.role))return jsonResponse({ok:false,error:"forbidden"},403);
  const result=await resolveManualInputClassification(env,household.id,body.type,{raw_text:body.raw_text || "",memo:body.memo || ""});
  return jsonResponse({ok:true,household_id:household.id,category:result.category});
}

// A scoped exact-ID read reports current presence, never the outcome of a previous write.
async function handleUserTransactionPresence(request, env, url) {
  const householdId = String(url.searchParams.get("household_id") || "").trim();
  const id = String(url.searchParams.get("id") || "").trim();
  if (!householdId || !id || householdId.length > 120 || id.length > 120) {
    return jsonResponse({ ok: false, error: "invalid_scope", message: "가계부와 거래 ID를 확인해 주세요." }, 400);
  }
  const scope = await getScopedHouseholdsForPage(request, env);
  if (scope.scope === "none") return jsonResponse({ ok: false, error: "unauthorized", message: "다시 로그인해 주세요." }, 401);
  const household = selectRequestedScopedHousehold(scope.households, householdId);
  if (!household) return jsonResponse({ ok: false, error: "no_household", message: "이 가계부를 조회할 수 없습니다." }, 404);
  try {
    const rows = await supabase(env, `/rest/v1/transactions?household_id=eq.${encodeURIComponent(household.id)}&id=eq.${encodeURIComponent(id)}&select=id&limit=1`, { method: "GET" });
    if (!Array.isArray(rows) || rows.length > 1 || (rows.length && String(rows[0]?.id || "") !== id)) throw new Error("invalid_presence_response");
    return jsonResponse({ ok: true, household_id: household.id, transaction_id: id, exists: rows.length === 1 });
  } catch (_error) {
    return jsonResponse({ ok: false, error: "lookup_failed", message: "현재 기록의 존재 여부를 확인하지 못했습니다." }, 503);
  }
}

// V22.8.25 V5 통합 검색: user 세션 스코프로 활성 가계부의 전 기간 거래를 검색한다.
// 기존 admin 전용 /api/* 와 분리된 user 스코프 엔드포인트.
async function handleUserTxSearch(request, env, url) {
  const scope = await getScopedHouseholdsForPage(request, env);
  if (scope.scope === "none" || !safeArray(scope.households).length) {
    return jsonResponse({ ok: false, error: "unauthorized", reason: "unauthorized", message: "로그인이 필요합니다. 다시 로그인해 주세요." }, 401);
  }
  const q = String(url.searchParams.get("q") || "").trim();
  const requestedHousehold = String(url.searchParams.get("household") || url.searchParams.get("household_id") || "").trim();
  const household = selectRequestedScopedHousehold(scope.households, requestedHousehold);
  if (!household) {
    return jsonResponse({ ok: false, error: "no_household", reason: "no_household", message: "가계부를 찾지 못했습니다." }, 404);
  }
  if (!q) {
    return jsonResponse({ ok: true, q: "", household_id: household.id, count: 0, results: [] });
  }
  const members = await fetchHouseholdMembers(env, household.id);
  let rowsRaw;
  try {
    rowsRaw = await fetchAdminRowsRange(env, { householdId: household.id, type: "all", limit: 40000 });
  } catch (err) {
    if (!isRowLimitExceededError(err)) throw err;
    // 일부 기록만 훑으면 오래된 기록이 조용히 빠진다(QA B05).
    return jsonResponse({ ok: false, error: "too_many_rows", reason: "search_row_limit", message: "기록이 너무 많아 전체 기간을 한 번에 검색하지 못했습니다. 거래 화면에서 월을 골라 찾아 주세요." }, 422);
  }
  // V22.9.37 감사 H11: 나간 사람의 기록도 기록 당시 이름으로 보여 준다.
  const rows = await attachSpenderNamesWithHistory(env, rowsRaw, members);
  // V22.9.109 G-1·G-7(Gemini ①): 홈·기록 탭 필터와 같은 낱말 규칙(domain/transactions-core.js) — 띄어쓰기 낱말(최대 8개)마다 맞추고 모두 맞아야 하며,
  // 숫자 낱말은 금액 완전 일치다. 예전에는 검색어 전체를 한 덩어리로 대고 숫자를 이어 붙여 금액 부분 일치를 OR 로 더해 ‘점심 12000’ 이
  // 112,000원 거래까지 돌려줬다. 읽는 범위(전체 기간, 40,000행 상한)와 결과 50건 상한은 그대로다.
  const tokens = filterNeedleTokens(q);
  const matched = [];
  let hasMore = false;
  for (const t of rows) {
    if (!tokens.length || !tokens.every((token) => filterRowMatchesToken(t, token))) continue;
    if (matched.length >= 50) { hasMore = true; break; }
    matched.push({
      id: t.id,
      type: t.type,
      amount: Number(t.amount || 0),
      category: t.category || "",
      memo: t.memo || t.raw_text || "",
      payment_method: t.payment_method || "",
      transaction_date: t.transaction_date || "",
      month: String(t.transaction_date || "").slice(0, 7),
      member: t.spender_name || "",
      // V22.9.160 W6: 제목(메모·원문)에 금액 낱말이 있으면 금액 가리기를 켰을 때 보일 제목(분류명)을 함께 보낸다. 없으면 빈 글이다(홈·거래내역 행과 같은 규칙).
      privacy_title: transactionTitlePrivacyV229160(t.memo || t.raw_text || "", t),
    });
  }
  return jsonResponse({ ok: true, q, household_id: household.id, count: matched.length, count_is_total: !hasMore, has_more: hasMore, result_limit: 50, results: matched });
}

async function fetchRecentTransactionRows(env, householdId, month, limit = 80) {
  const params = new URLSearchParams();
  params.set("select", "id,household_id,user_id,type,amount,category,memo,payment_method,transaction_date,source,raw_text,created_at");
  params.set("household_id", `eq.${String(householdId || "")}`);
  params.set("transaction_date", `gte.${month}-01`);
  params.append("transaction_date", `lt.${nextMonthStart(month)}`);
  params.set("order", "transaction_date.desc,created_at.desc,id.desc");
  const bounded = Math.max(1, Math.min(80, Number(limit || 80)));
  return fetchPostgrestRows(env, `/rest/v1/transactions?${params.toString()}`, { pageSize: bounded + 1, limit: bounded + 1, maxRows: 1000 });
}

// V22.8.59: 홈 우측 최근 기록은 월 전체를 읽은 뒤 자르지 않고 DB에서 81건만 조회한다.
// 선택 가계부는 로그인 세션이 실제로 참여한 범위 안에서만 결정하며 쓰기 작업은 하지 않는다.
async function handleUserRecentTransactions(request, env, url) {
  const scope = await getScopedHouseholdsForPage(request, env);
  if (scope.scope === "none" || !safeArray(scope.households).length) {
    return jsonResponse({ ok: false, error: "unauthorized", reason: "unauthorized", message: "로그인이 필요합니다. 다시 로그인해 주세요." }, 401);
  }
  const month = validMonth(String(url.searchParams.get("month") || "")) || currentMonthKst();
  const requested = String(url.searchParams.get("household") || url.searchParams.get("household_id") || "").trim();
  const household = selectRequestedScopedHousehold(scope.households, requested);
  if (!household) {
    return jsonResponse({ ok: false, error: "no_household", reason: "no_household", message: "가계부를 찾지 못했습니다." }, 404);
  }
  const [members, fetchedRows] = await Promise.all([
    fetchHouseholdMembers(env, household.id),
    fetchRecentTransactionRows(env, household.id, month, 80),
  ]);
  const hasMore = fetchedRows.length > 80;
  const rawRows = fetchedRows.slice(0, 80);
  const rows = await attachSpenderNamesWithHistory(env, rawRows, members);
  // V22.9.26: nowKstDate() 는 KST 날짜 부품으로 만든 로컬 Date 라 getDay() 가 어디서나 KST 요일이다.
  const todayDate = nowKstDate();
  const today = formatDate(todayDate);
  const weekOffset = todayDate.getDay() === 0 ? -6 : 1 - todayDate.getDay();
  todayDate.setDate(todayDate.getDate() + weekOffset);
  const weekStart = formatDate(todayDate);
  let income = 0;
  let expense = 0;
  for (const row of rows) {
    if (row.type === "income") income += Number(row.amount || 0);
    else expense += Number(row.amount || 0);
  }
  const displayed = rows.map((row) => ({
    id: String(row.id || ""),
    type: row.type === "income" ? "income" : "expense",
    amount: Number(row.amount || 0),
    memo: String(row.memo || row.raw_text || row.category || "기록").slice(0, 100),
    // V22.9.160 (Codex 1차 C15): 홈 행처럼 활동 목록도 금액 가리기를 켜면 금액 낱말이 든 제목을 분류명으로 보인다(home-v2-render transactionTitlePrivacyV229160).
    privacy_title: transactionTitlePrivacyV229160(String(row.memo || row.raw_text || "").slice(0, 100), row),
    category: String(row.category || (row.type === "income" ? "수입" : "미분류")).slice(0, 60),
    payment_method: String(row.payment_method || "").slice(0, 60),
    member: String(row.spender_name || "").slice(0, 60),
    transaction_date: String(row.transaction_date || "").slice(0, 10),
    created_at: String(row.created_at || ""),
  }));
  return jsonResponse({
    ok: true,
    household_id: household.id,
    household_name: String(household.name || "가계부"),
    month,
    today,
    week_start: weekStart,
    totals: { income, expense, balance: income - expense },
    count: rows.length,
    displayed_count: displayed.length,
    has_more: hasMore,
    rows: displayed,
  });
}

// V22.8.48 UI/UX stage 2: 날짜 클릭 팝업용 사용자 범위 읽기 전용 API.
// V22.8.49 UI/UX stage 3: 기록 입력은 기존 폼과 저장 경로를 그대로 재사용하며 별도 쓰기 API를 추가하지 않는다.
// V22.8.50 UI/UX stage 4: 빠른 실행 독과 저장 피드백·날짜 복귀만 가산하며 거래 쓰기 계약은 변경하지 않는다.
// user/admin 세션이 실제 참여한 가계부만 선택하고, 선택 날짜의 거래만 반환한다.
async function handleUserDayTransactions(request, env, url) {
  const scope = await getScopedHouseholdsForPage(request, env);
  if (scope.scope === "none" || !safeArray(scope.households).length) {
    return jsonResponse({ ok: false, error: "unauthorized", reason: "unauthorized", message: "로그인이 필요합니다. 다시 로그인해 주세요." }, 401);
  }
  const date = String(url.searchParams.get("date") || "").trim();
  if (!isValidTransactionDateString(date)) {
    return jsonResponse({ ok: false, error: "invalid_date", reason: "invalid_date", message: "조회할 날짜를 확인해 주세요." }, 400);
  }
  const requested = String(url.searchParams.get("household") || url.searchParams.get("household_id") || "").trim();
  const household = selectRequestedScopedHousehold(scope.households, requested);
  if (!household) {
    return jsonResponse({ ok: false, error: "no_household", reason: "no_household", message: "가계부를 찾지 못했습니다." }, 404);
  }
  const month = date.slice(0, 7);
  const role = String(household.role || "").toLowerCase();
  // V22.9.43: 구성원 권한(기록만)은 같은 단계에서 함께 읽는다. 구성원일 때만 조회하고, 읽지 못하면 수정·삭제 단추를 끈다.
  const [{ members, categoryNames }, rawRows, recordChangeAllowed] = await Promise.all([
    fetchMembersWithCategoryNamesV229173(env, household.id),
    fetchAdminRows(env, { month, householdId: household.id, type: "all", date }),
    scope.adminOk ? true : canChangeMyHouseholdRecordsForView(env, role, household.id),
  ]);
  const rows = await attachSpenderNamesWithHistory(env, rawRows, members);
  const canWrite = !!scope.adminOk || canWriteMyHousehold(role);
  const canManageSpender = !!scope.adminOk || canManageMyHousehold(role);
  const activeMembers = safeArray(members).filter(memberCanBeSpender);
  const spenderNames = memberNameMap(members);
  let expense = 0;
  let income = 0;
  for (const row of rows) {
    if (row.type === "income") income += Number(row.amount || 0);
    else expense += Number(row.amount || 0);
  }
  const displayLimit = 250;
  const items = rows.slice(0, displayLimit).map((row) => {
    const canEdit = canWrite && recordChangeAllowed && (!!scope.adminOk || canManageMyRecord(role, row, scope.userId));
    return {
      id: String(row.id || ""),
      user_id: String(row.user_id || ""),
      type: row.type === "income" ? "income" : "expense",
      amount: Math.max(0, Number(row.amount || 0)),
      category: String(row.category || ""),
      memo: String(row.memo || row.raw_text || ""),
      // V22.9.160 (Codex 1차 C15): 날짜 상세도 금액 가리기를 켜면 금액 낱말이 든 제목을 분류명으로 보인다.
      privacy_title: transactionTitlePrivacyV229160(String(row.memo || row.raw_text || ""), row),
      // V22.9.34 2차 점검 B14: 날짜 시트의 수정 폼은 저장된 메모 그대로를 칸 값과 원래 값(orig_memo)으로 쓴다.
      // 보여 주기용 memo 는 비어 있으면 원문이라, 그대로 저장하면 금액만 고쳐도 원문이 메모가 됐다.
      memo_raw: String(row.memo || ""),
      payment_method: String(row.payment_method || ""),
      member: String(row.spender_name || ""),
      transaction_date: String(row.transaction_date || "").slice(0, 10),
      can_edit: canEdit,
      can_delete: canEdit,
    };
  });
  return jsonResponse({
    ok: true,
    household_id: household.id,
    household_name: household.name || "가계부",
    date,
    can_write: canWrite,
    can_manage_spender: canManageSpender,
    // V22.9.90(사용자 피드백 2026-10-30): 로그인 사용자(관리자 세션 아님)의 삭제는 돌아간 홈 알림에 ‘되돌리기’가 있다. 날짜 시트 삭제 폼은
    // 그때만 data-ab-delete-restorable 을 달아 묻지 않고 바로 지운다(삭제 스크립트 lucian-b-mains.js). 관리자 세션은 예전처럼 먼저 묻는다.
    restorable_delete: !scope.adminOk && !!scope.userId,
    // V22.9.79 V44 F-3: 날짜 시트 수정 칸의 분류·결제수단 제안 목록. 기본 목록에 그날 기록의 값만 더한다(새 조회 없음).
    // V22.9.173(V171:F-27): 분류에는 ‘내 분류’ 이름도 넣는다(이름표와 함께 읽어 조회 수는 그대로).
    // 수정 폼을 쓸 수 없는 역할에는 비워 보낸다.
    categories: canWrite ? mergedOptions(DEFAULT_CATEGORIES, [...categoryNames, ...items.map((item) => item.category)]) : [],
    payments: canWrite ? mergedOptions(DEFAULT_PAYMENTS, items.map((item) => item.payment_method)) : [],
    // V22.9.79 감사 N-4: 날짜 시트의 지출자 고르기 이름도 같은 날 목록의 지출자(item.member)·요약·정산·카카오 저장 답장과 같은 규칙이다.
    // 이름이 같은 구성원(‘카카오사용자’ 여럿)이 목록에서는 ‘카카오사용자 1·2’인데 여기서는 둘 다 ‘카카오사용자’여서 고를 수 없었다.
    members: canManageSpender ? activeMembers.map((member) => ({ user_id: String(member.user_id || ""), nickname: String(spenderNames[member.user_id] || member.nickname || "구성원"), role: String(member.role || "member") })) : [],
    count: rows.length,
    displayed_count: items.length,
    has_more: rows.length > items.length,
    expense,
    income,
    items,
  });
}

// V22.8.27 V5 알림센터: user 세션 스코프로 예산·분류·미분류·정기·준비 규칙을 평가한다.
// 기존 검증된 헬퍼(buildBudgetAlertPolishModel/reserveDashboard/isMissingCategory) 재사용.
async function handleUserNotifications(request, env, url) {
  const scope = await getScopedHouseholdsForPage(request, env);
  if (scope.scope === "none" || !safeArray(scope.households).length) {
    return jsonResponse({ ok: false, error: "unauthorized", reason: "unauthorized", message: "로그인이 필요합니다. 다시 로그인해 주세요." }, 401);
  }
  const requested = String(url.searchParams.get("household") || url.searchParams.get("household_id") || "").trim();
  const household = selectRequestedScopedHousehold(scope.households, requested);
  if (!household) {
    return jsonResponse({ ok: false, error: "no_household", reason: "no_household", message: "가계부를 찾지 못했습니다." }, 404);
  }
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const members = await fetchHouseholdMembers(env, household.id);
  const rows = attachSpenderNames(await fetchObservationMonthRows(env, household.id, month), members);
  const budgets = await fetchBudgets(env, household.id, month, { strict: true });
  const recurring = await fetchRecurringStrict(env, household.id).catch(() => null);
  // V22.9.79 V76 W-7: 월말 예상에 남은 정기지출 납부가 들어가므로 못 읽은 정기지출 항목을 0건으로 바꾸지 않는다(null → 그 몫을 빼고 계산).
  // V22.9.80 V76 M-7: 연결한 환불 차감은 정기지출 항목과 같은 단계에서 읽는다(플래그가 꺼져 있으면 요청 없음).
  const [plans, refund] = await Promise.all([
    fetchReservePlans(env, household.id, { strict: true }).catch(() => null),
    loadRefundDeductions(env, { householdId: household.id, start: `${month}-01`, end: nextMonthStart(month) }),
  ]);
  // V22.9.126 FC-21: 예산 알림 화면과 같은 참여자 목록(위에서 읽음)을 넘겨, 지출자 자격이 없는 규칙을 같은 기준으로 대기·월말 예상에서 뺀다.
  const model = buildBudgetAlertPolishModel({ month, selectedHousehold: household, rows, budgets, recurring, plans, refundDeductions: refund.entries || [], members });
  const refundTail = model.budget.refund?.applied ? ` · ${refundDeductionNote(model.budget.refund)}` : refund.failed ? " · 환불 차감 확인 불가" : "";
  const hh = `&household_id=${encodeURIComponent(household.id)}`;
  const mq = encodeURIComponent(month);
  // V22.9.37 감사 U5: 알림 키에 월(납부 알림은 기한)을 붙인다. 달이 없는 키는 한 번 닫으면 다음 달에 같은 알림이 생겨도 숨었다.
  const notifs = [];

  // 1) 총 예산 상태 (danger: 초과 / warn: 월말초과·85%↑)
  if (model.totalBudget) {
    if (model.status === "over") {
      notifs.push({ key: `budget-over:${month}`, level: "danger", banner: true, title: "선택 월 전체 등록액이 예산을 초과했어요",
        body: `미래 날짜 기록 포함 월 전체 등록액 ${numberWithCommas(model.spent)}원 / 예산 ${numberWithCommas(model.totalBudget)}원 (${numberWithCommas(model.rate)}%)${refundTail}`,
        href: `/budget-alerts?month=${mq}${hh}` });
    } else if (model.status === "forecast" || model.status === "warning") {
      notifs.push({ key: `budget-warn:${month}`, level: "warn", banner: true,
        title: model.status === "forecast" ? "이대로면 월말 예산 초과 예상" : "월 전체 등록액이 예산의 85% 이상이에요",
        body: model.status === "forecast" ? `남은 고정지출까지 더한 월말 예상 ${numberWithCommas(model.forecastExpense)}원 / 예산 ${numberWithCommas(model.totalBudget)}원${refundTail}` : `미래 날짜 기록 포함 월 전체 등록액 ${numberWithCommas(model.spent)}원 / 예산 ${numberWithCommas(model.totalBudget)}원${refundTail}`,
        href: `/budget-alerts?month=${mq}${hh}` });
    }
  }

  // 2) 분류별 예산 초과 (상위 3)
  safeArray(model.dangerCategories).slice(0, 3).forEach((c) => {
    notifs.push({ key: `cat-${c.category}:${month}`, level: "danger", title: `${c.category || "미분류"} 예산 초과`,
      body: `미래 날짜 기록 포함 월 전체 등록액 ${numberWithCommas(c.spent)}원 / 예산 ${numberWithCommas(c.budget)}원 (${numberWithCommas(c.rate)}%)`,
      href: `/app?month=${mq}${hh}&type=expense&category=${encodeURIComponent(c.category || "")}&feed=all#feed` });
  });

  // 3) 미분류 지출
  // V22.9.76: 지출만 세므로 링크도 지출만 거른다. 예전 링크는 미분류 수입까지 보여 "1건" 알림을 눌러 2건이 나왔다.
  const uncategorized = rows.filter((t) => t.type === "expense" && isMissingCategory(t.category));
  if (uncategorized.length) {
    notifs.push({ key: `uncat:${month}`, level: "info", title: `분류가 필요한 지출 ${uncategorized.length}건`,
      body: "미분류 지출을 정리하면 예산·리포트가 정확해져요.",
      href: `/app?month=${mq}${hh}&type=expense&quality=missing_category&feed=all#feed` });
  }

  // 4) 이번 달 반영 대기 고정지출
  // V22.9.79 V78 S-2: 홈 ‘앞으로 나갈 돈’과 같은 판정(표식 또는 그 달 기록이 있으면 반영됨)·같은 이름(고정지출)이다.
  const pending = safeArray(model.pendingRecurring);
  if (pending.length) {
    notifs.push({ key: `recurring-pending:${month}`, level: "info", title: `이번 달 반영 대기 고정지출 ${pending.length}건`,
      body: `예상 ${numberWithCommas(model.pendingRecurringTotal)}원 · 한 번에 반영할 수 있어요.`,
      href: `/reserve-plans?month=${mq}${hh}` });
  }
  // V22.9.126 FC-21: 지출자 자격이 없어 자동·수동 반영이 건너뛰는 규칙은 위 대기 알림에서 빠지므로 달마다 따로 알린다(예산 밖 분류도 함께 센다).
  const spenderCheck = safeArray(model.spenderCheckRecurring);
  const spenderCheckAll = [...spenderCheck, ...safeArray(model.outsideSpenderCheckRecurring)];
  if (spenderCheckAll.length) {
    notifs.push({ key: `recurring-spender-check:${month}`, level: "info", title: `지출자 확인이 필요한 정기 항목 ${spenderCheckAll.length}건`,
      body: `${numberWithCommas(Number(model.spenderCheckTotal || 0) + Number(model.outsideSpenderCheckTotal || 0))}원 · 자동·수동 반영에서 건너뛰어 반영 대기에서 뺐어요. 지출자를 확인해 주세요.`,
      href: `/reserve-plans?month=${mq}${hh}` });
  }

  // 4b) 반복 지출 자동감지 (§3.4): 최근 3개월 반복 메모 → 정기지출 후보 추천 (기존 detectRecurringCandidates 재사용)
  const detectStart = `${addMonthsYm(month, -2)}-01`;
  const detectEnd = nextMonthStart(month);
  const historyRows = await fetchAdminRowsRange(env, { householdId: household.id, start: detectStart, end: detectEnd, limit: 8000, complete: false }).catch(() => []);
  const candidates = detectRecurringCandidates(historyRows, month, recurring);
  if (candidates.length) {
    const names = candidates.slice(0, 3).map((c) => String(c.memo || "").trim()).filter(Boolean).join(", ");
    notifs.push({ key: `recurring-detect:${month}`, level: "info", title: `반복되는 지출 ${candidates.length}건이 감지됐어요`,
      body: `${names}${candidates.length > 3 ? " 외" : ""} · 정기지출로 등록하면 예산 예측이 정확해져요.`,
      href: `/reserve-plans?month=${mq}${hh}` });
  }

  // 5) 정기 항목 기한 임박 (상위 3)
  // V22.9.76: 수입 항목(예: 수당)은 "납부 N일 전 · 월 준비"가 아니라 입금 예정으로 알리고 경고 등급을 쓰지 않는다.
  const dash = reserveDashboard(safeArray(plans));
  safeArray(dash.upcoming).slice(0, 3).forEach((s, idx) => {
    const income = isIncomeReservePlan(s.plan);
    const when = Number(s.days_left) > 0 ? `${s.days_left}일 전` : "오늘";
    notifs.push({ key: `reserve-${s.plan?.id || idx}:${s.due_date || month}`, level: !income && s.days_left <= 7 ? "warn" : "info",
      title: income ? `${s.plan?.name || "정기 수입"} 입금 ${when}` : `${s.plan?.name || "정기지출"} 납부 ${when}`,
      body: income
        ? `${numberWithCommas(s.plan?.amount || 0)}원 · ${s.due_date} 들어올 예정`
        : `${numberWithCommas(s.plan?.amount || 0)}원 · ${s.due_date} 예정 · 월 준비 ${numberWithCommas(s.monthly_reserve)}원`,
      href: `/reserve-plans?month=${mq}${hh}` });
  });

  // V22.9.138 V136:S-9: 방 전용 보기(env.__AB_ROOM_VIEW — 그 방 가계부만·보기 전용 세션)로 부른 알림은 그 세션으로 열 수 없는 화면의 링크에 closed: true 를 단다.
  // 기준은 화면 HTML 의 링크 표시(markRoomViewClosedLinksV229136)와 같은 함수다. 알림 패널·배너가 화면의 다른 링크처럼 흐리게 표시한다. 보통 세션의 응답은 그대로다.
  if (env?.__AB_ROOM_VIEW) {
    for (const notif of notifs) {
      let pathname = "";
      try { pathname = new URL(String(notif.href || ""), "https://room-view.invalid").pathname; } catch (_) { pathname = ""; }
      if (!roomViewLinkOpensV229136(pathname)) notif.closed = true;
    }
  }
  return jsonResponse({ ok: true, household_id: household.id, month, count: notifs.length, notifications: notifs,
    // V22.9.79 V76 W-7: 키는 그대로 두고 forecast 를 월말 예상(기록 + 남은 고정·정기 + 남은 날 예상)으로 바꿨다. 내역은 expected_parts.
    // after_pending_assumption 은 한 판 동안 forecast 와 같은 값으로 남긴다(반영 대기를 모르면 null).
    // V22.9.126 FC-21: spender_check_count·total 은 pending_total 과 같은 예산 범위에서 대기에서 뺀 규칙이다(알림은 예산 밖까지 센다).
    // 대기를 모르거나 참여자 목록을 모르면(비었으면) 0 이 아니라 null 이다.
    budget_observation: { status: model.observation.status, observed_spent: model.observedSpent, average: model.avgDaily, forecast: model.forecastExpense, pending_state: model.pendingState, pending_total: model.pendingRecurringTotal,
      spender_check_count: model.pendingRecurringTotal == null || !model.spenderKnown ? null : spenderCheck.length, spender_check_total: model.pendingRecurringTotal == null || !model.spenderKnown ? null : model.spenderCheckTotal, after_pending_assumption: model.afterPendingForecast,
      expected_parts: model.forecastExpense == null || !model.outlook.expected ? null : { recorded: model.outlook.expected.recorded, fixed_remaining: model.outlook.expected.fixedRemaining, pace: model.outlook.expected.pace, remaining_days: model.outlook.remainingDays, reserve_state: model.reserveState, partial: model.outlook.expected.partial } } });
}

// V22.9.37 감사 H1: 저장(목표·즐겨찾기)은 가계부를 반드시 받는다. 가계부 없는 저장이 "첫 가계부"로 가서 화면과 다른
// 가계부에 쌓였다. 조회는 옛 캐시 번들을 위해 예전 규칙(첫 가계부)을 유지한다 — 새 번들은 늘 가계부를 싣는다.
const HOUSEHOLD_REQUIRED = { ok: false, error: "household_required", reason: "household_required", message: "저장할 가계부를 알 수 없습니다. 화면을 새로고침한 뒤 다시 시도해 주세요." };

// V22.8.28 V5 즐겨찾기: 스키마 없이 accountbook_settings 키-값 저장소에 (가계부·사용자)별 스냅샷 보관.
function favoritesKey(householdId, userKey) {
  return `favorites:v5:${String(householdId || "default").trim() || "default"}:${String(userKey || "shared").trim() || "shared"}`;
}
// V22.9.37 감사 N12: 즐겨찾기의 날짜·월은 저장 전에 검증한다("2026-02-30", "2026-7" 이 그대로 저장됐다).
// 읽기 경로는 저장된 값을 그대로 둔다 — 기존 즐겨찾기를 조용히 지우지 않는다.
function invalidFavoriteDateReason(x) {
  const o = safeObject(x);
  const date = String(o.transaction_date || "").trim();
  if (date && !isValidTransactionDateString(date)) return "invalid_date";
  const month = String(o.month || "").trim();
  if (month && !validMonth(month)) return "invalid_month";
  return "";
}
// V22.9.131 (Codex 점검 2026-11-19 7번): 화면이 보내는 즐겨찾기 표식은 ‘날짜|구분|금액|메모’ 라 메모가 길면 64자를 넘는다. 저장할 때 64자로 잘라서
// 화면이 만든 표식(전체)과 저장된 표식(잘린 것)이 달랐고, 그런 기록은 별이 켜진 것으로 보이지도 않고 지워지지도 않았다. 메모(160자)·원문(500자)이
// 다 들어가는 길이까지 받는다. 예전에 잘려 저장된 표식(정확히 64자)은 읽을 때 스냅숏으로 화면의 표식을 다시 만들어 그 앞머리와 같으면 바꿔 준다.
const FAVORITE_ID_MAX_V229131 = 600;
const FAVORITE_ID_LEGACY_MAX_V229131 = 64;
// 예전 스냅숏은 메모를 200자에서 잘랐다. 그 길이에 닿은 메모로는 화면의 표식을 다시 만들 수 없다(독립 검토 2 — 잘린 메모로 만든 표식은 화면의 표식과 달라
// 별이 꺼진 채였고, 별을 다시 누르면 같은 기록이 두 항목이 됐다). 그런 옛 항목은 그대로 두고, 별을 다시 누를 때 새 표식의 항목으로 바꾼다(favoriteLegacyTwinV229131).
const FAVORITE_MEMO_LEGACY_MAX_V229131 = 200;
// 화면(client/nav-search-notif-mains.js favKeyOf)과 같은 식이다.
function favoriteScreenKeyV229131(s = {}) {
  return `${s.transaction_date || ""}|${s.type || "expense"}|${s.amount || 0}|${String(s.memo || s.category || "").trim()}`;
}
// 잘려 저장된 옛 표식(정확히 64자)이 넘겨받은 표식(더 긴 것)의 앞머리인가.
function favoriteCutPrefixV229131(storedId = "", id = "") {
  return storedId.length === FAVORITE_ID_LEGACY_MAX_V229131 && id.length > FAVORITE_ID_LEGACY_MAX_V229131 && id.startsWith(storedId);
}
// V22.9.160 (Codex 재검토 R1): 옛 서버(V22.9.131 전)는 표식을 다듬은(trim) 뒤 64자에서 잘라 저장했다 — 64번째 글자가 공백이면 저장된 표식이 공백으로 끝난다.
// 화면의 표식은 다듬은 메모로 만들어 공백으로 끝나지 않으므로, 공백으로 끝나는 64자 표식은 잘린 표식이다. 그 끝 공백을 지우면 63자가 되어 메모가 짧은
// 다른 기록의 온전한 표식처럼 보였다(‘…|A ’ → ‘…|A’ — 메모 ‘A’ 기록의 번호를 붙였다). 그런 표식은 끝 공백을 그대로 둔다(앞 공백만 지운다).
function favoriteStoredIdV229160(value = "") {
  const id = String(value || "").trimStart();
  return id.length === FAVORITE_ID_LEGACY_MAX_V229131 && id.trimEnd() !== id ? id : id.trim();
}
// V22.9.131~159 는 목록을 다시 쓸 때 그 끝 공백을 이미 지웠다(63자로 저장됨). 스냅숏으로 만든 화면의 표식(key)이 64자보다 길고, 그 앞 64자가 공백으로 끝나며
// 끝 공백을 지운 것이 저장된 표식과 같으면 64자에서 잘린 뒤 끝 공백이 지워진 표식이다.
function favoriteTrimmedCutV229160(storedId = "", key = "") {
  const head = key.slice(0, FAVORITE_ID_LEGACY_MAX_V229131);
  return storedId.length < FAVORITE_ID_LEGACY_MAX_V229131 && key.length > FAVORITE_ID_LEGACY_MAX_V229131 && head !== storedId && head.trimEnd() === storedId;
}
// 다시 만들지 못한 옛 항목인가 — 지우거나 덮을 때만 쓴다. 표식이 정확히 64자여도 스냅숏으로 만든 화면의 표식이 그 표식과 같으면 온전한 표식이다
// (메모가 꼭 그 길이인 기록 — 독립 검토 1: 이런 기록의 별이 더 긴 메모의 다른 기록을 켜고 끌 때 함께 지워졌다).
function favoriteLegacyTwinV229131(stored = {}, id = "") {
  return favoriteCutPrefixV229131(String(stored.id || ""), id) && favoriteScreenKeyV229131(stored) !== stored.id;
}
// V22.9.160 W1: 즐겨찾기 표식이 ‘날짜|구분|금액|메모’ 뿐이라 같은 날·같은 금액·같은 메모 두 건이 함께 별이 켜지고, 즐겨찾기에서 다시 열면 엉뚱한
// 행이 강조됐다. 이제 화면은 기록 번호(record_id)를 함께 보내고, 그 항목의 표식은 기록 번호다. 기록 번호가 없는 옛 항목(옛 화면이 보낸 것)은 예전 그대로
// 읽고, 응답에서만 같은 가계부의 기록과 맞춰 본다(favoriteDescribeV229160 — 꼭 하나면 그 번호를 붙이고, 여럿·없음이면 그 수만 알린다).
const FAVORITE_RECORD_ID_V229160 = /^[A-Za-z0-9_-]{1,120}$/;
function normalizeFavoriteSnapshot(x) {
  const o = safeObject(x);
  const recordId = String(o.record_id || "").trim();
  const record = FAVORITE_RECORD_ID_V229160.test(recordId) ? recordId : "";
  const id = record || favoriteStoredIdV229160(o.id);
  if (!id) return null;
  const snapshot = {
    id: id.slice(0, FAVORITE_ID_MAX_V229131),
    ...(record ? { record_id: record } : {}),
    type: o.type === "income" ? "income" : "expense",
    amount: Math.max(0, Math.round(Number(o.amount || 0))),
    category: String(o.category || "").slice(0, 80),
    // V22.9.131 (독립 검토 1): 화면은 스냅숏의 메모로 표식을 다시 만든다. 200자에서 자르면 원문이 긴 기록(메모 없이 원문 500자까지)의 표식이 달라진다.
    memo: String(o.memo || "").slice(0, 500),
    payment_method: String(o.payment_method || "").slice(0, 80),
    transaction_date: String(o.transaction_date || "").slice(0, 10),
    month: String(o.month || String(o.transaction_date || "").slice(0, 7)).slice(0, 7),
  };
  const screenKey = favoriteScreenKeyV229131(snapshot);
  // 잘린 옛 표식은 온전한 스냅숏(메모 200자 미만)으로 화면의 표식을 다시 만들어 바꾼다 — 끝 공백을 지킨 64자(favoriteCutPrefixV229131)와 끝 공백이 이미 지워진
  // 63자(favoriteTrimmedCutV229160, Codex 재검토 R1) 모두.
  if (!record && snapshot.memo.length < FAVORITE_MEMO_LEGACY_MAX_V229131 && (favoriteCutPrefixV229131(snapshot.id, screenKey) || favoriteTrimmedCutV229160(snapshot.id, screenKey))) snapshot.id = screenKey.slice(0, FAVORITE_ID_MAX_V229131);
  return snapshot;
}
// 옛 항목(기록 번호 없음)과 견줄 기록 한 줄의 표식 — 화면(검색 결과 r: memo = 메모 || 원문)이 만들던 표식 그대로 기록에서 다시 만든다.
function favoriteLegacyRowKeyV229160(row = {}) {
  return `${row.transaction_date || ""}|${row.type || "expense"}|${Number(row.amount || 0) || 0}|${String(row.memo || row.raw_text || row.category || "").trim()}`;
}
// V22.9.160 (Codex 1차 C9): 기록을 한 번만 돌아 표식별 후보 수와 꼭 하나일 때의 번호를 모은다. 옛 항목마다 기록 전체를 다시 돌며 표식을 만들면
// 항목 100 × 기록 5,000 = 50만 번이었다. cut 은 64자보다 긴 표식의 앞 64자다(64자에서 잘려 저장된 옛 표식의 후보).
// V22.9.160 (Codex 재검토 R1): cutTrim 은 그 앞 64자가 공백으로 끝날 때 끝 공백을 지운 것이다(끝 공백이 지워진 옛 표식의 후보).
function favoriteLegacyIndexV229160(rows = []) {
  const exact = new Map(), cut = new Map(), cutTrim = new Map();
  const bump = (map, key, id) => { const hit = map.get(key); if (hit) hit.count += 1; else map.set(key, { count: 1, id }); };
  for (const row of rows) {
    if (!row) continue;
    const key = favoriteLegacyRowKeyV229160(row);
    const id = String(row.id || "");
    bump(exact, key, id);
    if (key.length > FAVORITE_ID_LEGACY_MAX_V229131) {
      const head = key.slice(0, FAVORITE_ID_LEGACY_MAX_V229131);
      bump(cut, head, id);
      if (head.trimEnd() !== head) bump(cutTrim, head.trimEnd(), id);
    }
  }
  return { exact, cut, cutTrim };
}
// V22.9.160 (Codex 1차 C2): 정확히 64자인 표식은 온전한 표식일 수도, 64자에서 잘린 표식일 수도 있다. 항목의 스냅숏으로 화면의 표식을 다시 만들어
// 그 표식과 같으면 온전한 표식이라 전체 일치만 본다 — 그 기록을 지운 뒤 메모 끝에 ‘ 추가’ 가 붙은 다른 기록 하나만 남아도 그 기록을 가리키지 않는다.
// 다시 만들 수 없으면(잘렸을 수 있음 — maybeCut) 앞머리가 같은 기록까지 후보로 세되 기록 번호는 붙이지 않는다. 틀린 기록을 가리키는 것보다
// ‘어느 기록인지 확인할 수 없어요’ 가 낫다. 지우거나 덮을 때 쓰는 favoriteLegacyTwinV229131 과 같은 기준이다.
// V22.9.160 (Codex 재검토 R1): 기록 번호는 스냅숏으로 다시 만든 화면의 표식이 저장된 표식과 꼭 같을 때만 붙인다 — 다르면(잘렸을 수 있음·끝 공백이 지워짐·
// 스냅숏으로 다시 만들 수 없음) 짧은 표식만으로 번호를 붙이지 않는다(의심스러우면 붙이지 않는다 — ‘어느 기록인지 확인할 수 없어요’). 끝 공백이 지워진 표식은
// 그 표식과 꼭 같은 기록(메모가 더 짧은 다른 기록)을 후보로 세지 않고, 앞 64자의 끝 공백을 지운 것이 같은 기록만 센다.
function favoriteLegacyLookupV229160(index, entry = {}) {
  const id = String(entry.id || "");
  const key = favoriteScreenKeyV229131(entry);
  const whole = key === id;
  const trimmed = !whole && favoriteTrimmedCutV229160(id, key);
  const exact = trimmed ? null : index.exact.get(id);
  const cut = whole ? null : id.length === FAVORITE_ID_LEGACY_MAX_V229131 ? index.cut.get(id) : trimmed ? index.cutTrim.get(id) : null;
  const candidates = (exact ? exact.count : 0) + (cut ? cut.count : 0);
  const recordId = whole && exact && exact.count === 1 && FAVORITE_RECORD_ID_V229160.test(exact.id) ? exact.id : "";
  return { candidates, recordId, maybeCut: !whole };
}
// 응답에 싣는 즐겨찾기: 저장한 그대로에 금액 가리기용 제목(privacy_title)을 붙이고, 옛 항목은 같은 가계부의 그날 기록과 맞춰 본다
// (legacy: true, candidates = 맞는 기록 수 — 꼭 하나면 record_id 를 붙인다. 읽지 못하면 candidates 는 null). 저장하는 값은 바꾸지 않는다.
async function favoriteDescribeV229160(env, householdId, list = []) {
  const legacy = list.filter((f) => !f.record_id);
  let rows = null;
  if (legacy.length) {
    const dates = [...new Set(legacy.map((f) => String(f.transaction_date || "")).filter((d) => isValidTransactionDateString(d)))].sort();
    if (!dates.length) rows = [];
    else {
      try {
        const params = new URLSearchParams();
        params.set("select", "id,type,amount,category,memo,raw_text,transaction_date");
        params.set("household_id", `eq.${householdId}`);
        params.set("transaction_date", `in.(${dates.join(",")})`);
        params.set("order", "id.asc");
        rows = await fetchPostgrestRows(env, `/rest/v1/transactions?${params.toString()}`, { maxRows: 5000 });
      } catch (err) {
        rememberOpsEvent({ kind: "favorite_legacy_match_failed", severity: "warn", path: "/u/api/favorites", detail: safeError(err) });
        rows = null;
      }
    }
  }
  return favoriteDescribeRowsV229160(list, rows);
}
// 읽은 기록(rows — 읽지 못했으면 null)으로 항목마다 화면에 줄 값을 붙인다. 기록은 한 번만 돈다(Codex 1차 C9 — 검사가 기록을 읽는 횟수를 센다).
function favoriteDescribeRowsV229160(list = [], rows = null) {
  const index = Array.isArray(rows) ? favoriteLegacyIndexV229160(rows) : null;
  return list.map((f) => {
    const out = { ...f, privacy_title: transactionTitlePrivacyV229160(f.memo || f.category || "", f) };
    if (f.record_id) return out;
    out.legacy = true;
    if (!index) { out.candidates = null; return out; }
    const found = favoriteLegacyLookupV229160(index, f);
    out.candidates = found.candidates;
    if (found.maybeCut) out.cut = true;
    if (found.recordId) out.record_id = found.recordId;
    return out;
  });
}
function normalizeFavoriteList(value) {
  let raw = value;
  if (typeof raw === "string") { try { raw = raw ? JSON.parse(raw) : []; } catch (e) { raw = []; } }
  const arr = Array.isArray(raw) ? raw : [];
  const seen = Object.create(null);
  const out = [];
  for (const x of arr) {
    const s = normalizeFavoriteSnapshot(x);
    if (!s || seen[s.id]) continue;
    seen[s.id] = true;
    out.push(s);
    if (out.length >= 100) break;
  }
  return out;
}
async function handleUserFavorites(request, env, url) {
  const scope = await getScopedHouseholdsForPage(request, env);
  if (scope.scope === "none" || !safeArray(scope.households).length) {
    return jsonResponse({ ok: false, error: "unauthorized", reason: "unauthorized", message: "로그인이 필요합니다. 다시 로그인해 주세요." }, 401);
  }
  const method = request.method;
  // V22.9.122 INJ-2(출시 전 점검 2026-11-14): 본문이 JSON null·배열·글자면 body.household 에서 예외가 나 500 이었다. 객체가 아니면 빈 객체로 보고 400(가계부 필요)으로 답한다.
  const posted = method === "POST" ? await readJson(request) : {};
  const body = posted && typeof posted === "object" && !Array.isArray(posted) ? posted : {};
  const requested = String((method === "POST" ? body.household : url.searchParams.get("household")) || url.searchParams.get("household") || url.searchParams.get("household_id") || "").trim();
  if (method === "POST" && !requested) return jsonResponse(HOUSEHOLD_REQUIRED, 400);
  const household = selectRequestedScopedHousehold(scope.households, requested);
  if (!household) {
    return jsonResponse({ ok: false, error: "no_household", reason: "no_household", message: "가계부를 찾지 못했습니다." }, 404);
  }
  const key = favoritesKey(household.id, scope.userId || "shared");
  const payload = async (list) => jsonResponse({ ok: true, household_id: household.id, count: list.length, ids: list.map((f) => f.id), favorites: await favoriteDescribeV229160(env, household.id, list) });
  // 읽기 실패나 깨진 JSON 을 빈 목록으로 보고 새 항목만 저장하면 기존 즐겨찾기가 통째로 사라진다(QA B02).
  // 그래서 엄격하게 읽고, 바꾸는 요청은 가계부 설정 잠금 안에서 읽기·병합·쓰기를 한다.
  const readFavorites = async () => normalizeFavoriteList(parseJsonArraySettingStrict(await getSettingValueStrict(env, key), "favorite_settings_json_invalid"));
  if (method !== "POST") {
    let current;
    try {
      current = await readFavorites();
    } catch (err) {
      rememberOpsEvent({ kind: "favorite_settings_read_failed", severity: "warn", path: "/u/api/favorites", method: "GET", detail: `${household.id}:${safeError(err)}` });
      return jsonResponse({ ok: false, error: "read_failed", reason: "favorite_read_failed", message: "즐겨찾기를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." }, 503);
    }
    return payload(current);
  }
  // 끝 공백을 지킨 64자 옛 표식(favoriteStoredIdV229160)은 보낸 그대로 견준다 — 즐겨찾기 목록에서 별을 끄면 그 표식이 온다.
  const id = favoriteStoredIdV229160(body.id || (body.tx && body.tx.id) || "").slice(0, FAVORITE_ID_MAX_V229131);
  if (!id) return jsonResponse({ ok: false, error: "id_required", reason: "id_required", message: "거래를 찾지 못했습니다." }, 400);
  const dateProblem = body.remove ? "" : invalidFavoriteDateReason(body.tx || body);
  if (dateProblem) return jsonResponse({ ok: false, error: dateProblem, reason: dateProblem, message: "즐겨찾기할 거래의 날짜가 올바르지 않습니다." }, 400);
  const snap = body.remove ? null : normalizeFavoriteSnapshot(body.tx || body);
  if (!body.remove && !snap) return jsonResponse({ ok: false, error: "invalid_tx", reason: "invalid_tx", message: "즐겨찾기할 거래 정보가 부족합니다." }, 400);
  // V22.9.160: 응답을 만들다 생긴 문제(옛 항목 맞춰 보기)는 저장 실패로 알리지 않는다 — 저장은 잠금 안에서 끝났다.
  let saved = null;
  try {
    const list = await withHouseholdSettingsRmw(env, household.id, async ({ assertFresh }) => {
      const current = await readFavorites();
      // V22.9.131: 다시 만들지 못한 옛 표식(64자에서 잘린 것)도 같은 기록이면 함께 지우고, 새로 켤 때는 그 자리를 새 표식으로 바꾼다.
      // V22.9.160 W1: 기록 번호로 켜면 같은 표식(날짜|구분|금액|메모)의 옛 항목을 그 기록의 항목으로 바꾼다(옛 항목이 어느 기록인지 모를 때도 — 사용자가 고른 기록이 정답이다).
      const screenKey = snap && snap.record_id ? favoriteScreenKeyV229131(snap) : "";
      const replaced = (f) => f.id === snap.id || (screenKey
        ? !f.record_id && (f.id === screenKey || favoriteLegacyTwinV229131(f, screenKey))
        : favoriteLegacyTwinV229131(f, snap.id));
      const next = body.remove ? current.filter((f) => f.id !== id && !favoriteLegacyTwinV229131(f, id)) : [snap, ...current.filter((f) => !replaced(f))].slice(0, 100);
      assertFresh();
      await saveSettingValue(env, key, JSON.stringify(next));
      return next;
    });
    saved = list;
  } catch (err) {
    rememberOpsEvent({ kind: "favorite_settings_write_failed", severity: "warn", path: "/u/api/favorites", method: "POST", detail: `${household.id}:${safeError(err)}` });
    if (String(err?.message || "") === "settings_rmw_busy") return jsonResponse({ ok: false, error: "busy", reason: "favorite_write_in_progress", message: "다른 변경을 처리 중입니다. 잠시 후 다시 시도해 주세요." }, 409);
    if (isUncertainStorageWrite(err)) return jsonResponse({ ok: false, error: "db_write_unknown", reason: "db_write_unknown", uncertain: true, message: formatMessage("db_write_unknown") }, 503);
    return jsonResponse({ ok: false, error: "save_failed", reason: "favorite_save_failed", message: "즐겨찾기를 바꾸지 못했습니다. 기존 즐겨찾기는 그대로입니다. 잠시 후 다시 시도해 주세요." }, 503);
  }
  return payload(saved);
}

// V22.8.31 V5 저축·목표(§3.7) — 스키마 없이 accountbook_settings 키-값 저장소에 가계부별 목표 보관.
function goalsKey(householdId) {
  return `goals:v5:${String(householdId || "default").trim() || "default"}`;
}
// 목표 금액·모은 금액은 0 이상 정수 원이며 1,000억 원을 넘지 않는다. Number("1e309") 는 Infinity 라
// "> 0" 검사를 통과한 뒤 JSON 에서 null 이 되어 다음 조회 때 0원이 된다(QA B01). 그래서 입력은 숫자
// 문자열(쉼표·공백·끝의 "원" 허용)이나 안전한 정수만 받고, 지수·소수·음수·상한 초과는 저장 전에 거부한다.
// V22.9.93 Q-7: 화면이 숫자만 남기던 때 저장되던 꼴 가운데 뜻이 분명한 앞의 ₩ 와 세 자리 점 묶음(1.000.000)은 그대로 받는다.
const MAX_GOAL_AMOUNT = 100_000_000_000;
function parseGoalAmountInput(value, { allowZero = true, max = MAX_GOAL_AMOUNT } = {}) {
  if (value === undefined || value === null || value === "") return allowZero ? 0 : null;
  let amount;
  if (typeof value === "number") amount = value;
  else {
    const typed = String(value).replace(/[,\s]/g, "").replace(/^[₩￦]/, "").replace(/원$/, "");
    const text = /^[1-9]\d{0,2}(?:\.\d{3})+$/.test(typed) ? typed.split(".").join("") : typed;
    if (!/^\d{1,15}$/.test(text)) return null;
    amount = Number(text);
  }
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > max) return null;
  if (!allowZero && amount === 0) return null;
  return amount;
}
function storedGoalAmount(value) {
  const amount = Math.round(Number(value || 0));
  return Number.isFinite(amount) && amount > 0 ? Math.min(amount, MAX_GOAL_AMOUNT) : 0;
}
function goalAmountsFromInput(source = {}, fallback = {}) {
  const pick = (key) => (source[key] == null ? fallback[key] : source[key]);
  const target = parseGoalAmountInput(pick("target"), { allowZero: false });
  const saved = parseGoalAmountInput(pick("saved"));
  const monthly = parseGoalAmountInput(pick("monthly"));
  return target === null || saved === null || monthly === null ? null : { target, saved, monthly };
}
const GOAL_AMOUNT_INVALID = { ok: false, error: "invalid_amount", reason: "invalid_amount", message: "금액은 숫자로만 입력해 주세요(‘100만’ 같은 한글 단위는 쓸 수 없습니다). 목표 금액은 1원부터 1,000억 원까지입니다." };
// V22.9.37 감사 N12: 마감월은 실제 YYYY-MM 만 받는다. "2026-13" 이 그대로 저장돼 남은 달 계산이 틀렸다. 비우는 것은 된다.
const GOAL_DEADLINE_INVALID = { ok: false, error: "invalid_deadline", reason: "invalid_deadline", message: "마감월은 YYYY-MM 형식의 실제 월로 입력해 주세요." };
function invalidGoalDeadline(value) {
  if (value === undefined || value === null) return false;
  const text = String(value).trim();
  return !!text && !validMonth(text);
}
function normalizeGoal(x) {
  const o = safeObject(x);
  const name = String(o.name || "").trim().slice(0, 60);
  if (!name) return null;
  return {
    id: String(o.id || `goal_${crypto.randomUUID()}`).replace(/[^\w가-힣:-]/g, "_").slice(0, 64),
    name,
    emoji: String(o.emoji || "🎯").slice(0, 8),
    target: storedGoalAmount(o.target),
    saved: storedGoalAmount(o.saved),
    monthly: storedGoalAmount(o.monthly),
    deadline: validMonth(String(o.deadline || "").trim()) || "",
    created_at: o.created_at || new Date().toISOString(),
  };
}
function normalizeGoalList(value) {
  let raw = value;
  if (typeof raw === "string") { try { raw = raw ? JSON.parse(raw) : []; } catch (e) { raw = []; } }
  const arr = Array.isArray(raw) ? raw : [];
  const seen = Object.create(null);
  const out = [];
  for (const x of arr) {
    const g = normalizeGoal(x);
    if (!g || seen[g.id]) continue;
    seen[g.id] = true;
    out.push(g);
    if (out.length >= 50) break;
  }
  return out;
}
function enrichGoal(g) {
  const progress = g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0;
  const remaining = Math.max(0, g.target - g.saved);
  let monthsLeft = null, neededMonthly = null, status, overdue = false;
  if (g.target > 0 && g.saved >= g.target) {
    status = "done";
  } else if (g.deadline) {
    const [ny, nm] = currentMonthKst().split("-").map(Number);
    const [dy, dm] = g.deadline.split("-").map(Number);
    const left = (dy - ny) * 12 + (dm - nm) + 1;
    if (left < 1) {
      // V22.9.76 감사 D-22: 마감월이 지난 목표는 "남은 1개월"이 아니다(예전에는 1개월로 올려 셌다).
      // 남은 달·월 필요액을 비워 화면에서 빼고, 상태는 '부족'으로 둔다.
      overdue = true;
      status = "behind";
    } else {
      monthsLeft = left;
      neededMonthly = Math.ceil(remaining / monthsLeft);
      status = g.monthly >= neededMonthly ? "onTrack" : "behind";
    }
  } else {
    status = g.monthly > 0 ? "onTrack" : "behind";
  }
  return { ...g, progress, remaining, monthsLeft, neededMonthly, status, overdue };
}
function goalsPayload(householdId, list) {
  const goals = list.map(enrichGoal);
  const totalTarget = goals.reduce((a, g) => a + g.target, 0);
  const totalSaved = goals.reduce((a, g) => a + g.saved, 0);
  // V22.9.76 감사 D-22: 전체 진행률은 목표마다 목표액까지만 센다. 한 목표에 넘치게 모은 돈이 다른 목표의 빈 몫을
  // 채워 "100%"가 되던 것(비상금 200% + 휴가 0% → 100%)을 막는다. 모은 돈 합계(total_saved)는 그대로다.
  const totalCountedSaved = goals.reduce((a, g) => a + Math.min(Math.max(0, Number(g.saved || 0)), Math.max(0, Number(g.target || 0))), 0);
  return {
    ok: true, household_id: householdId, count: goals.length,
    total_target: totalTarget, total_saved: totalSaved,
    overall_progress: totalTarget > 0 ? Math.min(100, Math.round((totalCountedSaved / totalTarget) * 100)) : 0,
    goals,
  };
}
async function handleUserGoals(request, env, url) {
  const scope = await getScopedHouseholdsForPage(request, env);
  if (scope.scope === "none" || !safeArray(scope.households).length) {
    return jsonResponse({ ok: false, error: "unauthorized", reason: "unauthorized", message: "로그인이 필요합니다. 다시 로그인해 주세요." }, 401);
  }
  const method = request.method;
  // V22.9.122 INJ-2(출시 전 점검 2026-11-14): 본문이 JSON null·배열·글자면 body.household 에서 예외가 나 500 이었다. 객체가 아니면 빈 객체로 보고 400(가계부 필요)으로 답한다.
  const posted = method === "POST" ? await readJson(request) : {};
  const body = posted && typeof posted === "object" && !Array.isArray(posted) ? posted : {};
  const requested = String((method === "POST" ? body.household : url.searchParams.get("household")) || url.searchParams.get("household") || url.searchParams.get("household_id") || "").trim();
  if (method === "POST" && !requested) return jsonResponse(HOUSEHOLD_REQUIRED, 400);
  const household = selectRequestedScopedHousehold(scope.households, requested);
  if (!household) {
    return jsonResponse({ ok: false, error: "no_household", reason: "no_household", message: "가계부를 찾지 못했습니다." }, 404);
  }
  const canWrite = scope.scope === "admin" || canWriteMyHousehold(household.role);
  // V22.9.43: 구성원 권한이 ‘기록만’이면 구성원은 공동 목표를 바꾸지 못한다. 권한을 읽지 못해도 바꾸지 않는다.
  const policyError = scope.scope === "admin" || !canWrite ? "" : await memberRecordChangeError(env, household.role, household.id);
  const key = goalsKey(household.id);
  if (method !== "POST") {
    try {
      const list = normalizeGoalList(parseJsonArraySettingStrict(await getSettingValueStrict(env, key), "goal_settings_json_invalid"));
      return jsonResponse({ ...goalsPayload(household.id, list), can_write: canWrite && !policyError });
    } catch (err) {
      rememberOpsEvent({ kind: "goal_settings_read_failed", severity: "warn", path: "/u/api/goals", method: "GET", detail: `${household.id}:${safeError(err)}` });
      return jsonResponse({ ok: false, error: "read_failed", reason: "goal_read_failed", message: "목표를 불러오지 못했습니다. 기존 목표는 변경되지 않았으니 잠시 후 다시 시도해 주세요." }, 503);
    }
  }
  if (!canWrite) {
    return jsonResponse({ ok: false, error: "forbidden", reason: "viewer_read_only", message: "조회 전용 참여자는 목표를 변경할 수 없습니다." }, 403);
  }
  if (policyError) {
    return jsonResponse({ ok: false, error: "forbidden", reason: policyError, message: memberRecordChangeMessage(policyError) }, 403);
  }
  try {
    // V22.9.34 감사 S9: 목표 저장은 가계부 설정 잠금(가계부 삭제와 같은 잠금)을 쓴다. 따로 쓰던 goals-write
    // 잠금은 삭제와 직렬화되지 않아, 삭제 직후 도착한 저장이 지운 가계부의 목표를 되살렸다.
    // 이 잠금은 안에서 가계부가 아직 있는지도 확인한다.
    return await withHouseholdSettingsRmw(env, household.id, async ({ assertFresh }) => {
      let list = normalizeGoalList(parseJsonArraySettingStrict(await getSettingValueStrict(env, key), "goal_settings_json_invalid"));
      const action = String(body.action || "").trim();
      if (action === "create") {
        const amounts = goalAmountsFromInput(body);
        if (!amounts) return jsonResponse(GOAL_AMOUNT_INVALID, 400);
        if (invalidGoalDeadline(body.deadline)) return jsonResponse(GOAL_DEADLINE_INVALID, 400);
        const g = normalizeGoal({ name: body.name, emoji: body.emoji, ...amounts, deadline: body.deadline });
        if (!g || !(g.target > 0)) return jsonResponse({ ok: false, error: "invalid_goal", reason: "invalid_goal", message: "목표 이름과 0원보다 큰 목표 금액을 확인해 주세요." }, 400);
        if (list.length >= 50) return jsonResponse({ok:false,error:"goal_limit",message:"\uBAA9\uD45C\uB294 50\uAC1C\uAE4C\uC9C0 \uC800\uC7A5\uD560 \uC218 \uC788\uC2B5\uB2C8\uB2E4."},400);
        // V22.9.93 Q-8: 진행 중인 같은 이름 목표를 또 만들지 않는다(버튼을 두 번 눌러도 둘이 생겼다). 다 모은 목표는 같은 이름으로 다시 시작할 수 있다.
        if (list.some((x) => x.name === g.name && x.saved < x.target)) return jsonResponse({ ok: false, error: "duplicate_goal", reason: "duplicate_goal", message: "같은 이름의 목표가 이미 있습니다. 다른 이름으로 만들거나 기존 목표에 납입해 주세요." }, 409);
        list = [...list, g];
      } else if (action === "restore") {
        const amounts = goalAmountsFromInput(safeObject(body.goal));
        if (!amounts) return jsonResponse(GOAL_AMOUNT_INVALID, 400);
        if (invalidGoalDeadline(safeObject(body.goal).deadline)) return jsonResponse(GOAL_DEADLINE_INVALID, 400);
        const g = normalizeGoal({ ...safeObject(body.goal), ...amounts });
        if (!g || !(g.target > 0)) return jsonResponse({ ok: false, error: "invalid_goal", reason: "invalid_goal", message: "복구할 목표 정보를 확인해 주세요." }, 400);
        const remaining = list.filter(x=>x.id!==g.id);
        if (remaining.length >= 50) return jsonResponse({ok:false,error:"goal_limit"},400);
        list = [...remaining,g];
      } else if (action === "fund" || action === "update" || action === "delete") {
        const id = String(body.id || "").trim();
        const idx = list.findIndex((x) => x.id === id);
        if (idx < 0) return jsonResponse({ ok: false, error: "not_found", reason: "not_found", message: "목표를 찾지 못했습니다." }, 404);
        if (action === "delete") {
          list = list.filter((x) => x.id !== id);
        } else if (action === "fund") {
          const delta = parseGoalAmountInput(body.amount, { allowZero: false, max: MAX_TRANSACTION_AMOUNT });
          if (delta === null) return jsonResponse({ ok: false, error: "invalid_amount", reason: "invalid_amount", message: "납입 금액을 확인해 주세요." }, 400);
          const nextSaved = list[idx].saved + delta;
          if (!Number.isSafeInteger(nextSaved) || nextSaved > MAX_GOAL_AMOUNT) return jsonResponse({ ok: false, error: "invalid_amount", reason: "goal_saved_limit", message: "모은 금액이 1,000억 원을 넘을 수 없습니다." }, 400);
          list[idx] = normalizeGoal({ ...list[idx], saved: nextSaved });
        } else {
          const amounts = goalAmountsFromInput({ target: body.target, monthly: body.monthly }, list[idx]);
          if (!amounts) return jsonResponse(GOAL_AMOUNT_INVALID, 400);
          if (invalidGoalDeadline(body.deadline)) return jsonResponse(GOAL_DEADLINE_INVALID, 400);
          const updated = normalizeGoal({ ...list[idx], name: body.name ?? list[idx].name, emoji: body.emoji ?? list[idx].emoji, target: amounts.target, monthly: amounts.monthly, deadline: body.deadline ?? list[idx].deadline });
          if (!updated || !(updated.target > 0)) return jsonResponse({ ok: false, error: "invalid_goal", reason: "invalid_goal", message: "목표 이름과 금액을 확인해 주세요." }, 400);
          list[idx] = updated;
        }
      } else {
        return jsonResponse({ ok: false, error: "bad_action", reason: "bad_action", message: "지원하지 않는 요청입니다." }, 400);
      }
      assertFresh();
      await saveSettingValue(env, key, JSON.stringify(list));
      return jsonResponse({ ...goalsPayload(household.id, list), can_write: true });
    });
  } catch (err) {
    if (/settings_rmw_busy/.test(safeError(err))) {
      return jsonResponse({ ok: false, error: "busy", reason: "goal_write_in_progress", message: "다른 목표 변경을 처리 중입니다. 잠시 후 다시 시도해 주세요." }, 409);
    }
    if (/settings_rmw_household_missing/.test(safeError(err))) {
      return jsonResponse({ ok: false, error: "not_found", reason: "household_missing", message: "가계부를 찾지 못했습니다. 화면을 새로고침해 주세요." }, 404);
    }
    rememberOpsEvent({ kind: "goal_settings_write_failed", severity: "warn", path: "/u/api/goals", method: "POST", detail: `${household.id}:${safeError(err)}` });
    if (isUncertainStorageWrite(err)) return jsonResponse({ ok: false, error: "db_write_unknown", reason: "db_write_unknown", uncertain: true, message: formatMessage("db_write_unknown") }, 503);
    return jsonResponse({ ok: false, error: "save_failed", reason: "goal_save_failed", message: "목표 변경을 저장하지 못했습니다. 기존 목표는 유지됩니다. 잠시 후 다시 시도해 주세요." }, 503);
  }
}
// @build:exports-start
export {
  goalsKey, handleUserDayTransactions, handleUserFavorites, handleUserGoals,
  handleUserNotifications, handleUserQuickInputClassification, handleUserRecentTransactions,
  handleUserTransactionPresence, handleUserTxSearch,
};
// @build:exports-end
