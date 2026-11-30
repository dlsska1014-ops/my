// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import {
  parseStrictSettingsArray, safeError, withHouseholdSettingsRmw,
} from "../runtime/leases.js";
import { htmlResponse, redirectResponse } from "../runtime/http.js";
import { randomEntityId, verifyAdminSession } from "../auth/crypto-admin-session.js";
import { MAX_TRANSACTION_AMOUNT } from "../admin/transactions-households.js";
import { fetchCustomCategories } from "./categories-keywords.js";
import { fetchPaymentAssets } from "./payment-assets.js";
import {
  fetchAdminRowsRange, fetchHouseholdMembers, getScopedHouseholdsForPage, renderSpenderOptions,
  selectRequestedScopedHousehold,
} from "../data/households-members-rows.js";
import { getSettingValue, getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import { verifyUserSession } from "../auth/user-session.js";
import { recurringSpenderEligible } from "../cron/recurring-auto-apply.js";
import { RECURRING_INCOME_CATEGORIES } from "../my/settings-page.js";
import { householdChoiceLabelV229118 } from "../my/access-control.js";
import {
  budgetPlanMessage, fetchRecurringMarkerRows, fetchRecurringStrict,
} from "../domain/budgets.js";
import {
  recurringMarkerSet, recurringRuleAppliedInMonth, spenderEligibleAsJob,
} from "../domain/spending-outlook.js";
import { detectRecurringCandidates } from "../admin/pc-analysis-calendar.js";
import { moneyPlanTabsCss, renderMoneyPlanTabs } from "../my/money-plan-home-layout.js";
import { addMonthsYm } from "../domain/analytics.js";
import { DEFAULT_CATEGORIES, DEFAULT_PAYMENTS } from "../admin/dashboard-fragments.js";
import { formatMessage, mergedOptions } from "../kakao/reply-texts.js";
import { readHouseholdRoleOrFailure } from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText, parseSingleAmountFieldV229122 } from "../nlu/amount-parser.js";
import { currentMonthKst, formatDate, nowKstDate, validMonth } from "../nlu/date-payment.js";
import { escapeHtml, nextMonthStart, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

function reservePlansKey(householdId = "") {
  return `reserve_plans:${String(householdId || "default").trim() || "default"}`;
}

function normalizeReservePlanList(value, householdId = "", options = {}) {
  let raw = value;
  if (options.strict === true) raw = parseStrictSettingsArray(raw, "reserve_plans", { allowItemsObject: true });
  else {
    if (typeof raw === "string") {
      try { raw = raw ? JSON.parse(raw) : []; } catch (_) { raw = []; }
    }
    if (raw && !Array.isArray(raw) && Array.isArray(raw.items)) raw = raw.items;
  }
  const arr = Array.isArray(raw) ? raw : [];
  return arr.map((x, i) => {
    const item = safeObject(x);
    const name = String(item.name || "").trim().slice(0, 80);
    if (!name) return null;
    const recurrence = ["annual","semiannual","quarterly","monthly"].includes(item.recurrence) ? item.recurrence : "annual";
    // V22.8.79: 예전 항목에는 이 두 값이 없다. 없으면 지출·반복주기에서 파생해
    // 예전과 똑같이 동작시킨다(하위호환). 저장 JSON 에 필드만 늘린다.
    const type = String(item.type || "") === "income" ? "income" : "expense";
    const isRecurring = item.is_recurring === undefined || item.is_recurring === null
      ? recurrence === "monthly"
      : !!item.is_recurring;
    let dueMonths = Array.isArray(item.due_months) ? item.due_months : String(item.due_months || item.due_month || "").split(/[,\s]+/);
    dueMonths = dueMonths.map((m) => Math.max(1, Math.min(12, Number(m || 0)))).filter(Boolean);
    if (!dueMonths.length) dueMonths = recurrence === "semiannual" ? [6, 12] : recurrence === "quarterly" ? [3, 6, 9, 12] : [12];
    dueMonths = [...new Set(dueMonths)].sort((a, b) => a - b);
    const alertDays = Array.isArray(item.alert_days) ? item.alert_days : String(item.alert_days || "90,60,30").split(/[,\s]+/);
    // V22.9.79 W-3: V22.9.76 배포 전에는 분류를 비운 정기 항목을 구분과 상관없이 ‘세금/수수료’로 저장했다. 그때 만든 수입 항목의
    // 이 분류는 고른 값이 아니라 지출 기본값이므로 수입 기본 분류(‘기타수입’)로 읽는다(화면·홈·백업이 모두 이 함수로 읽고, 다음
    // 저장 때 그 값으로 남는다). 그 뒤에 만든 수입 항목은 비우면 ‘기타수입’이 되므로 ‘세금/수수료’는 사용자가 고른 값이라 둔다.
    // 수정 화면에서 저장한 항목(category_chosen)은 사용자가 분류를 보고 고른 것이므로 옛 항목이라도 그대로 둔다.
    const categoryChosen = item.category_chosen === true;
    const legacyIncomeDefault = type === "income" && !categoryChosen && String(item.category || "").trim() === "세금/수수료" && reservePlanBeforeIncomeDefault(item.created_at);
    return {
      id: String(item.id || `reserve_${i}_${name}`).replace(/[^\w가-힣:-]/g, "_").slice(0, 120),
      household_id: item.household_id || householdId || "",
      name,
      amount: Math.max(0, Math.round(Number(item.amount || 0))),
      type,
      is_recurring: isRecurring,
      category: String((legacyIncomeDefault ? "" : item.category) || defaultReservePlanCategory(type)).trim().slice(0, 80),
      payment_method: String(item.payment_method || "").trim().slice(0, 80),
      recurrence,
      due_months: dueMonths,
      // V22.9.37 감사 N10: 저장값이 숫자가 아니면 NaN(JSON 에서는 null)이 아니라 기본값 1 로 읽는다.
      due_day: Number.isFinite(Number(item.due_day)) && Number(item.due_day) > 0 ? Math.max(1, Math.min(28, Math.round(Number(item.due_day)))) : 1,
      alert_days: [...new Set(alertDays.map((d) => Math.max(1, Math.min(365, Number(d || 0)))).filter(Boolean))].sort((a, b) => b - a),
      memo: String(item.memo || "").trim().slice(0, 160),
      created_at: item.created_at || new Date(0).toISOString(),
      ...(categoryChosen ? { category_chosen: true } : {}),
    };
  }).filter(Boolean);
}

async function fetchReservePlans(env, householdId = "", options = {}) {
  const strict = options.strict === true;
  try {
    const key = reservePlansKey(householdId);
    const value = strict ? await getSettingValueStrict(env, key) : await getSettingValue(env, key);
    return normalizeReservePlanList(value, householdId, { strict });
  } catch (err) {
    if (strict) throw err;
    return [];
  }
}

async function saveReservePlans(env, householdId = "", plans = []) {
  const cleaned = normalizeReservePlanList(plans, householdId);
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: reservePlansKey(householdId), value: JSON.stringify(cleaned) }),
  });
  return cleaned;
}

const RESERVE_RECURRENCES = ["annual", "semiannual", "quarterly", "monthly"];

// V22.9.37 감사 N10: 월·일·반복주기는 깎거나 기본값으로 바꾸지 않고 틀리면 거절한다(NaN 을 저장하지 않는다). 빈 값만 기본값이다.
function readReserveRecurrence(value, fallback = "annual") {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  if (!RESERVE_RECURRENCES.includes(raw)) throw new Error("reserve_recurrence_invalid");
  return raw;
}

function readReserveDueDay(value, fallback = 1) {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  if (!/^\d{1,2}$/.test(raw) || Number(raw) < 1 || Number(raw) > 28) throw new Error("reserve_due_day_invalid");
  return Number(raw);
}

function readReserveDueMonths(values) {
  const list = Array.isArray(values) ? values : String(values ?? "").split(/[,\s]+/);
  const months = [];
  for (const value of list) {
    const raw = String(value ?? "").trim();
    if (!raw) continue;
    if (!/^\d{1,2}$/.test(raw) || Number(raw) < 1 || Number(raw) > 12) throw new Error("reserve_due_month_invalid");
    months.push(Number(raw));
  }
  return [...new Set(months)].sort((a, b) => a - b);
}

function defaultReserveDueMonths(recurrence = "annual") {
  if (recurrence === "monthly") return Array.from({ length: 12 }, (_, i) => i + 1);
  return recurrence === "semiannual" ? [6, 12] : recurrence === "quarterly" ? [3, 6, 9, 12] : [12];
}

async function addReservePlan(env, householdId = "", data = {}) {
  const hid = String(householdId || "").trim();
  const name = String(data.name || "").trim().slice(0, 80);
  const amount = Math.max(0, Math.round(Number(data.amount || 0)));
  // V22.9.126 FC-14: 기록 한 건의 상한(MAX_TRANSACTION_AMOUNT)을 넘는 금액은 기록과 같이 받지 않는다(예전에는 999조 원도 저장돼 홈·분석에 그대로 보였다).
  if (!name || !amount || amount > MAX_TRANSACTION_AMOUNT) throw new Error("이름과 금액을 입력해주세요.");
  const recurrence = readReserveRecurrence(data.recurrence, "annual");
  let dueMonths = readReserveDueMonths(safeArray(data.due_months));
  if (!dueMonths.length) dueMonths = defaultReserveDueMonths(recurrence);
  const dueDay = readReserveDueDay(data.due_day, 1);
  return withHouseholdSettingsRmw(env, hid, async ({ assertFresh }) => {
    const current = await fetchReservePlans(env, hid, { strict: true });
    // V22.9.37 감사 SIM-3: 같은 이름이 이미 있으면 바꿔 끼우지 않고 거절한다. 예전에는 기존 항목을 지우고 새 항목을 넣어
    // id·알림 설정이 사라졌다. 같은 이름 두 개를 두지도 않는다 — 수정·삭제는 id 로 찾더라도 사람은 이름으로 구분한다.
    if (current.some((p) => normalizeText(p.name) === normalizeText(name))) throw new Error("reserve_name_duplicate");
    const type = String(data.type || "") === "income" ? "income" : "expense";
    const next = [
      ...current,
      {
        id: randomEntityId("reserve"),
        household_id: hid,
        name,
        amount,
        type,
        is_recurring: data.is_recurring === undefined ? recurrence === "monthly" : !!data.is_recurring,
        category: String(data.category || defaultReservePlanCategory(type)).trim().slice(0, 80),
        payment_method: String(data.payment_method || "").trim().slice(0, 80),
        recurrence,
        due_months: dueMonths,
        due_day: dueDay,
        alert_days: safeArray(data.alert_days).length ? data.alert_days : [90, 60, 30],
        memo: String(data.memo || "").trim().slice(0, 160),
        created_at: new Date().toISOString(),
      },
    ];
    assertFresh();
    await saveReservePlans(env, hid, next);
    return { ok: true };
  });
}

async function updateReservePlan(env, householdId = "", id = "", data = {}) {
  // V22.9.26: 수정·삭제도 strict 읽기 — 읽기 실패를 빈 목록으로 보면 나머지 항목이 모두 지워진다.
  const hid = String(householdId || "").trim();
  const name = String(data.name || "").trim().slice(0, 80);
  const amount = Math.max(0, Math.round(Number(data.amount || 0)));
  // V22.9.126 FC-14: 추가와 같은 상한이다.
  if (!name || !amount || amount > MAX_TRANSACTION_AMOUNT) throw new Error("이름과 금액을 입력해주세요.");
  // V22.9.37 감사 N10: 월·일·반복주기는 항목을 찾기 전에 검증해 틀린 값을 조용히 깎지 않는다.
  const requestedRecurrence = readReserveRecurrence(data.recurrence, "");
  const requestedDueMonths = readReserveDueMonths(safeArray(data.due_months));
  const requestedDueDay = readReserveDueDay(data.due_day, 0);
  return withHouseholdSettingsRmw(env, hid, async ({ assertFresh }) => {
    const current = await fetchReservePlans(env, hid, { strict: true });
    const target = current.find((p) => String(p.id) === String(id));
    if (!target) throw new Error("수정할 항목을 찾지 못했습니다.");
    const recurrence = requestedRecurrence || target.recurrence;
    let dueMonths = requestedDueMonths;
    if (!dueMonths.length) dueMonths = recurrence === "monthly" ? Array.from({ length: 12 }, (_, i) => i + 1) : safeArray(target.due_months);
    // V22.9.37 감사 SIM-3: 다른 항목과 같은 이름으로 바꾸면 거절한다. 예전에는 이름이 겹치는 다른 항목을 "정리"해 지웠다.
    if (current.some((p) => String(p.id) !== String(id) && normalizeText(p.name) === normalizeText(name))) throw new Error("reserve_name_duplicate");
    const nextType = String(data.type || "") === "income" ? "income" : "expense";
    const next = current
      .map((p) => String(p.id) !== String(id) ? p : {
        ...p,
        name,
        amount,
        type: nextType,
        is_recurring: data.is_recurring === undefined ? recurrence === "monthly" : !!data.is_recurring,
        category: updatedReservePlanCategory(p, nextType, data.category),
        // V22.9.79 W-3: 수정 화면에서 저장한 분류는 고른 값이다(옛 수입 항목의 ‘세금/수수료’도 다시 고르면 그대로 남는다).
        category_chosen: true,
        payment_method: String(data.payment_method ?? p.payment_method ?? "").trim().slice(0, 80),
        recurrence,
        due_months: dueMonths,
        due_day: requestedDueDay || Number(p.due_day || 1),
        memo: String(data.memo ?? p.memo ?? "").trim().slice(0, 160),
      });
    assertFresh();
    // Legacy contract: `await saveReservePlans(env, householdId, next);` still uses this same save path;
    // `hid` is the validated household id held by the settings lease.
    await saveReservePlans(env, hid, next);
    return { ok: true };
  });
}

async function deleteReservePlan(env, householdId = "", id = "") {
  const hid = String(householdId || "").trim();
  return withHouseholdSettingsRmw(env, hid, async ({ assertFresh }) => {
    const current = await fetchReservePlans(env, hid, { strict: true });
    const next = current.filter((p) => String(p.id) !== String(id));
    if (next.length === current.length) throw new Error("reserve_plan_not_found");
    assertFresh();
    await saveReservePlans(env, hid, next);
    return { ok: true };
  });
}

function recurrenceLabel(v = "") {
  return { annual: "연 1회", semiannual: "반기", quarterly: "분기", monthly: "매월" }[v] || "연 1회";
}

function reserveCycleMonths(plan = {}) {
  if (plan.recurrence === "monthly") return 1;
  if (plan.recurrence === "quarterly") return 3;
  if (plan.recurrence === "semiannual") return 6;
  return 12;
}

function dateOnly(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function daysBetween(a, b) {
  return Math.ceil((dateOnly(b).getTime() - dateOnly(a).getTime()) / 86400000);
}

function nextReserveDue(plan = {}, fromDate = nowKstDate()) {
  const base = dateOnly(fromDate);
  const year = base.getFullYear();
  const candidates = [];
  const months = safeArray(plan.due_months).length ? safeArray(plan.due_months) : [12];
  for (const y of [year, year + 1]) {
    for (const m of months) {
      const d = new Date(y, Number(m) - 1, Math.max(1, Math.min(28, Number(plan.due_day || 1))));
      if (d >= base) candidates.push(d);
    }
  }
  candidates.sort((a, b) => a - b);
  return candidates[0] || new Date(year + 1, 11, 1);
}

// V22.9.76 감사 D-23: 그 달(YYYY-MM)에 돌아오는 납부·입금일. 없으면 "". 날짜 규칙은 nextReserveDue 와 같다
// (납부 월이 없으면 12월, 날짜는 1~28일).
function reserveDueDateInMonth(plan = {}, month = "") {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) return "";
  const months = safeArray(plan.due_months).length ? safeArray(plan.due_months) : [12];
  if (!months.map(Number).includes(Number(month.slice(5, 7)))) return "";
  return `${month}-${String(Math.max(1, Math.min(28, Number(plan.due_day || 1)))).padStart(2, "0")}`;
}

function reservePlanStatus(plan = {}, fromDate = nowKstDate()) {
  const due = nextReserveDue(plan, fromDate);
  const daysLeft = Math.max(0, daysBetween(fromDate, due));
  const cycle = reserveCycleMonths(plan);
  const monthlyReserve = cycle ? Math.ceil(Number(plan.amount || 0) / cycle) : Number(plan.amount || 0);
  const monthsLeft = Math.max(1, Math.ceil(daysLeft / 30));
  const catchupMonthly = Math.ceil(Number(plan.amount || 0) / monthsLeft);
  const maxAlert = Math.max(...safeArray(plan.alert_days || [90,60,30]).map(Number), 0);
  // V22.8.82: 알림 창이 주기보다 길면 알림이 영원히 켜져 있다.
  //   매월 항목은 다음 납부일이 늘 30일 안이라 기본값 90일 기준에서 100% 참이었고,
  //   그 결과 "준비 알림 9건 / 등록 항목 9개" 처럼 목록 전체가 강조로 칠해졌다.
  //   전부가 강조면 강조가 아니다. 창을 주기의 1/3 로 좁히되 최소 7일은 남긴다.
  //   연 1회(360일)는 90일 그대로라 재산세·자동차보험의 원래 설계는 바뀌지 않는다.
  const alertWindow = cycle ? Math.min(maxAlert, Math.max(7, Math.round(cycle * 30 / 3))) : maxAlert;
  const alert = daysLeft <= alertWindow;
  return {
    plan,
    due_date: formatDate(due),
    days_left: daysLeft,
    cycle_months: cycle,
    monthly_reserve: monthlyReserve,
    catchup_monthly: catchupMonthly,
    alert_window_days: alertWindow,
    alert,
  };
}

// V22.9.76: 분류를 비운 정기 항목의 기본 분류. 수입 항목(예: 수당)이 "세금/수수료"로 저장되던 것을 막는다.
function defaultReservePlanCategory(type = "expense") {
  return String(type) === "income" ? "기타수입" : "세금/수수료";
}

// V22.9.79 W-3: V22.9.76 이 운영에 나간 때(2026-10-22 19:32 KST). 그 전에 만든 항목(만든 시각이 없는 옛 항목 포함)은 분류를 비우면
// 구분과 상관없이 ‘세금/수수료’가 들어갔다.
const RESERVE_INCOME_DEFAULT_SINCE_MS = Date.parse("2026-10-22T19:32:00+09:00");
function reservePlanBeforeIncomeDefault(createdAt) {
  const ms = Date.parse(String(createdAt || ""));
  return !Number.isFinite(ms) || ms < RESERVE_INCOME_DEFAULT_SINCE_MS;
}

// 수정할 때의 분류. 비우면 기존 분류를 쓰되, 구분을 바꿨는데 분류가 예전 구분의 기본값 그대로면 새 구분의 기본값으로
// 바꾼다(지출 기본값 "세금/수수료"가 수입으로 바꾼 항목에 남지 않게). 사용자가 고른 분류는 그대로 둔다.
function updatedReservePlanCategory(plan = {}, nextType = "expense", requested = "") {
  const previousType = String(plan?.type || "") === "income" ? "income" : "expense";
  const category = String(requested || plan?.category || "").trim().slice(0, 80);
  if (!category) return defaultReservePlanCategory(nextType);
  if (previousType !== nextType && category === defaultReservePlanCategory(previousType)) return defaultReservePlanCategory(nextType);
  return category;
}

// V22.9.76: 정기 항목이 수입인지는 이 함수 하나로 판별한다. 화면마다 따로 판별하다가 알림센터·홈·리포트가
// 수입 항목(예: 수당)을 "납부 N일 전 · 월 준비"로 안내했다.
function isIncomeReservePlan(plan = {}) {
  return String(plan?.type || "expense") === "income";
}

function reserveDashboard(plans = [], fromDate = nowKstDate()) {
  const statuses = safeArray(plans).map((p) => reservePlanStatus(p, fromDate)).sort((a, b) => a.days_left - b.days_left);
  const upcoming = statuses.filter((s) => s.alert);
  const isIncome = (s) => String(s.plan?.type || "expense") === "income";
  const monthlyReserveTotal = statuses.filter((s) => !isIncome(s)).reduce((a, s) => a + Number(s.monthly_reserve || 0), 0);
  const monthlyIncomeTotal = statuses.filter(isIncome).reduce((a, s) => a + Number(s.monthly_reserve || 0), 0);
  const monthlyNetTotal = monthlyIncomeTotal - monthlyReserveTotal;
  // V22.9.76: "준비 알림"·"나갈 돈"은 지출 항목만 센다. 수입 항목은 "입금 예정"으로 따로 보여 준다.
  const upcomingExpense = upcoming.filter((s) => !isIncome(s));
  const upcomingIncome = upcoming.filter(isIncome);
  const incomeCount = statuses.filter(isIncome).length;
  const expenseCount = statuses.length - incomeCount;
  return { statuses, upcoming, upcomingExpense, upcomingIncome, expenseCount, incomeCount, monthlyReserveTotal, monthlyIncomeTotal, monthlyNetTotal };
}

function reserveAlertText(plans = [], limit = 3) {
  const d = reserveDashboard(plans);
  if (!d.upcoming.length) return "";
  const lines = d.upcoming.slice(0, limit).map((s) => {
    const p = s.plan;
    // V22.9.76: 기한 당일은 "0일 후"가 아니라 "오늘"이다(알림센터·홈과 같은 말).
    const when = Number(s.days_left) > 0 ? `${s.days_left}일 후` : "오늘";
    // 수입 항목에 "준비" 라고 하면 말이 안 된다. 나갈 돈과 들어올 돈을 나눠 쓴다.
    if (isIncomeReservePlan(p)) {
      return `- ${p.name}: ${when} ${numberWithCommas(p.amount)}원 들어올 예정`;
    }
    return `- ${p.name}: ${when} ${numberWithCommas(p.amount)}원\n  준비 권장: 월 ${numberWithCommas(s.monthly_reserve)}원`;
  });
  return `\n\n🔔 다가오는 정기 수입·지출\n${lines.join("\n")}`;
}

async function kakaoReserveAlert(env, householdId) {
  try {
    const plans = await fetchReservePlans(env, householdId);
    return reserveAlertText(plans, 3);
  } catch (err) {
    return "";
  }
}

function reservePlanTypeRadios(name = "type", value = "expense", idPrefix = "") {
  const income = String(value) === "income";
  return `<span class="reserveTypeSeg"><label><input type="radio" name="${escapeHtml(name)}" value="expense"${income ? "" : " checked"}/><span>지출</span></label><label><input type="radio" name="${escapeHtml(name)}" value="income"${income ? " checked" : ""}/><span>수입</span></label></span>`;
}

function renderReservePlanEditForm(plan = {}) {
  const p = safeObject(plan);
  const dues = safeArray(p.due_months);
  const monthOption = (slot) => Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"${Number(dues[slot]) === i + 1 ? " selected" : ""}>${i + 1}월</option>`).join("");
  const rec = String(p.recurrence || "monthly");
  const recOption = (value, label) => `<option value="${value}"${rec === value ? " selected" : ""}>${label}</option>`;
  return `<form class="formGrid reserveEditForm" method="post" action="/admin/reserve-plan/update"><input type="hidden" name="household_id" value="${escapeHtml(p.household_id || "")}"/><input type="hidden" name="id" value="${escapeHtml(p.id || "")}"/><label>수입·지출${reservePlanTypeRadios("type", p.type)}</label><label>항목명<input name="name" value="${escapeHtml(p.name || "")}"/></label><label>금액<input name="amount" inputmode="numeric" value="${Number(p.amount || 0) || ""}"/></label><label class="reserveRepeat"><input type="checkbox" name="is_recurring" value="1"${p.is_recurring ? " checked" : ""}/><span>매월 반복</span></label><label>반복주기<select name="recurrence" class="jsRecurrence">${recOption("monthly", "매월")}${recOption("annual", "연 1회")}${recOption("semiannual", "반기")}${recOption("quarterly", "분기")}</select></label><label class="dueMonth due1">납부·입금월 1<select name="due_month_1"><option value="">선택</option>${monthOption(0)}</select></label><label class="dueMonth due2">납부·입금월 2<select name="due_month_2"><option value="">선택</option>${monthOption(1)}</select></label><label class="dueMonth due3">납부·입금월 3<select name="due_month_3"><option value="">선택</option>${monthOption(2)}</select></label><label class="dueMonth due4">납부·입금월 4<select name="due_month_4"><option value="">선택</option>${monthOption(3)}</select></label><label>납부·입금일<input name="due_day" inputmode="numeric" value="${Number(p.due_day || 1)}"/></label><label>분류<input name="category" list="reserveCategoryList" value="${escapeHtml(p.category || "")}"/></label><label>결제수단<input name="payment_method" value="${escapeHtml(p.payment_method || "")}"/></label><label>메모<input name="memo" value="${escapeHtml(p.memo || "")}"/></label><button type="submit">수정 저장</button></form>`;
}

// 납부·입금 날짜는 ‘8월 1일’ 처럼 쓴다(올해가 아니면 ‘2027년 3월 1일’) — 화면에 ISO 날짜를 쓰지 않는다(디자인 시스템 2판, V22.9.149).
function reserveDueLabelV229149(iso, thisYear = currentMonthKst().slice(0, 4)) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").slice(0, 10));
  if (!m) return String(iso || "");
  return `${m[1] === thisYear ? "" : `${m[1]}년 `}${Number(m[2])}월 ${Number(m[3])}일`;
}

function renderReserveStatusCards(statuses = [], canManage = true) {
  if (!statuses.length) return `<div class="empty"><b>아직 등록한 납부·입금 일정이 없어요.</b><span>보험료·세금처럼 큰 지출이나 수당처럼 정해진 날 들어오는 돈부터 하나만 등록해 보세요.</span>${canManage ? `<a class="btn light" href="#reserveAdd">첫 항목 추가</a>` : ""}</div>`;
  return statuses.map((s) => {
    const p = s.plan;
    const isIncome = isIncomeReservePlan(p);
    const sign = isIncome ? "+" : "-";
    return `<div class="reserveCard ${s.alert ? "alert" : ""} ${isIncome ? "isIncome" : ""}"><div><b>${escapeHtml(p.name)}</b><span><em class="reserveKind ${isIncome ? "kindIncome" : "kindExpense"}">${isIncome ? "수입" : "지출"}</em>${p.is_recurring ? `<em class="reserveKind kindRepeat">매월 반복</em>` : ""} ${escapeHtml(recurrenceLabel(p.recurrence))} · ${escapeHtml(p.category || "")}</span><span>다음 ${isIncome ? "입금" : "납부"}일 ${escapeHtml(reserveDueLabelV229149(s.due_date))} · ${Number(s.days_left) > 0 ? `${numberWithCommas(s.days_left)}일 남음` : "오늘"}</span></div><div class="reserveAmt"><strong class="${isIncome ? "amtIncome" : "amtExpense"}">${sign}${numberWithCommas(p.amount)}원</strong><small>${isIncome ? "월 환산" : "월 준비"} ${numberWithCommas(s.monthly_reserve)}원</small>${isIncome ? "" : `<small>지금부터 준비 ${numberWithCommas(s.catchup_monthly)}원/월</small>`}</div>${canManage ? `<div class="reserveActions"><details class="reserveEdit"><summary>수정</summary>${renderReservePlanEditForm(p)}</details><form method="post" action="/admin/reserve-plan/delete" onsubmit="return confirm('이 정기 항목을 삭제할까요? 이미 기록된 거래는 삭제되지 않습니다.')"><input type="hidden" name="household_id" value="${escapeHtml(p.household_id || "")}"/><input type="hidden" name="id" value="${escapeHtml(p.id)}"/><button class="danger" type="submit">삭제</button></form></div>` : ""}</div>`;
  }).join("");
}

// V22.9.149 정기 수입·지출 화면 개편(사용자 2026-11-30 “정기 수입·지출 화면부터 개편 … 고정지출이나 정기수입같은 항목들도 너무 기입하기 복잡하고 어려워”):
// 매달 같은 돈은 세 칸(이름·금액·매달 며칠)으로 넣는다. 분류·결제수단·지출자는 접힌 ‘더 정하기’ 안에 두고(지출자는 넣는 사람이 기본),
// 자주 쓰는 이름은 단추 한 번으로 채우며, 저장하기 전에 어떻게 기록되는지 한 문장으로 보인다. 목록은 날짜순으로 이번 달 상태(기록됨·오늘·n일 뒤)를
// 함께 보이고, 위에는 한 달 흐름 막대·이번 달 기록 진행·정기 수입 대비 정기 지출 비율을 둔다. 지난 기록에서 찾은 반복 지출(스마트 도구와 같은 판정·
// 같은 확정 경로 /my/recurring/from-candidate)도 이 화면에서 바로 더한다. 저장 경로·서버 검사·자동 반영 규칙은 그대로다(/admin/recurring/save).
// 연 1회·반기·분기 납부 일정(기록 없이 알림만)은 아래 접힌 칸으로 옮겼다. 화면 전용 스타일·스크립트는 이 화면 안에만 있다(1년 캐시 자산 그대로).
const RECURRING_PRESETS_V229149 = [
  { memo: "월세", type: "expense", category: "주거/월세" },
  { memo: "관리비", type: "expense", category: "관리비" },
  { memo: "통신비", type: "expense", category: "통신비" },
  { memo: "구독", type: "expense", category: "구독" },
  { memo: "보험", type: "expense", category: "보험" },
  { memo: "대출 이자", type: "expense", category: "대출/이자" },
  { memo: "용돈", type: "expense", category: "가족/용돈" },
  { memo: "월급", type: "income", category: "급여" },
  { memo: "부수입", type: "income", category: "부업/매출" },
];

function recurringDayLabelV229149(day) {
  const value = Math.round(Number(day) || 1);
  return value >= 31 ? "말일" : `${Math.max(1, value)}일`;
}

function recurringDayOptionsV229149(selected) {
  const chosen = Math.min(31, Math.max(1, Math.round(Number(selected) || 1)));
  return Array.from({ length: 31 }, (_, index) => index + 1).map((day) => `<option value="${day}"${day === chosen ? " selected" : ""}>${day === 31 ? "말일" : `${day}일`}</option>`).join("");
}

function recurringMonthLastDayV229149(month) {
  const [year, mon] = String(month || "").split("-").map(Number);
  return year && mon ? new Date(Date.UTC(year, mon, 0)).getUTCDate() : 31;
}

// 자동 반영과 같은 날 계산: 그달에 없는 날(31일·30일·29일)은 그달 말일이다(recurring-auto-apply 의 dueDay 와 같다).
function recurringDueDayV229149(rule, lastDay) {
  return Math.min(lastDay, Math.max(1, Math.round(Number(rule?.day_of_month) || 1)));
}

// 보고 있는 달에 실제로 기록되는 날의 이름. 지정일이 그달에 없으면(2월의 30일) 그달 말일에 기록되므로 ‘28일(말일)’ 이다 — 흐름 막대의 점·이름표·목록·다음 기록이
// 같은 날을 말한다(고치기 칸에는 원래 지정일이 그대로 있다). 31일 규칙도 그달의 날을 함께 적는다(‘30일(말일)’·‘31일(말일)’) — 예전에는 ‘말일’ 만
// 적어 다른 날과 달리 며칠인지 보이지 않았다(V149 Codex 재검토).
function recurringDayInMonthLabelV229149(rule, lastDay = 31) {
  const wanted = Math.round(Number(rule?.day_of_month) || 1);
  const day = recurringDueDayV229149(rule, lastDay);
  return wanted >= 31 || day < wanted ? `${day}일(말일)` : `${day}일`;
}

// 규칙을 만든 달(KST). 지난달 화면에서 그 뒤에 만든 규칙을 ‘기록 안 됨’ 으로 세지 않으려고 쓴다. 모르면 빈 문자열(예전처럼 센다).
function recurringCreatedMonthV229149(rule) {
  const at = Date.parse(String(rule?.created_at || ""));
  return Number.isFinite(at) ? new Date(at + 9 * 3600 * 1000).toISOString().slice(0, 7) : "";
}

// 목록·흐름 막대의 상태 이름. 반영 판정(applied)은 화면 위 요약·홈 정기 카드와 같은 appliedThisMonth 다.
// eligible = 지출자가 자동 반영의 자격(소유자·관리자·구성원)인가 — 아니면 자동·수동 반영이 건너뛴다(목록의 ‘지출자 확인 필요’ 와 같은 뜻).
// existed = 그달에 이미 있던 규칙인가 — 지난달 화면에서 그 뒤에 만든 규칙은 기록 안 된 것으로 세지 않는다(그달 기록이 있으면 위 applied 가 먼저다).
// 지난달은 그달에 실제로 있었던 일로 적는다 — 그달 기록이 있으면 지금 꺼 두었어도 ‘기록됨’ 이다(지금 상태로 지난달을 다시 쓰지 않는다, V149 Codex 재검토).
// 지출자 자격도 지난달에는 묻지 않는다(부르는 쪽이 eligible 을 넘기지 않는다) — 그 뒤에 나간 사람 때문에 그달 몫이 ‘건너뜀’ 이 되지 않는다.
function recurringRuleStateV229149(rule, { month = "", thisMonth = "", todayDay = 1, lastDay = 31, applied = false, eligible = true, existed = true } = {}) {
  if (applied && month < thisMonth) return { key: "done", text: "기록됨" };
  if (rule?.is_active === false || String(rule?.is_active) === "false") return { key: "off", text: "꺼짐" };
  if (applied) return { key: "done", text: "기록됨" };
  if (!existed) return { key: "none", text: "그 뒤에 추가" };
  if (!eligible) return { key: "skip", text: "건너뜀" };
  if (month < thisMonth) return { key: "miss", text: "기록 안 됨" };
  if (month > thisMonth) return { key: "next", text: "예정" };
  const gap = recurringDueDayV229149(rule, lastDay) - todayDay;
  if (gap > 1) return { key: "next", text: `${gap}일 뒤` };
  if (gap === 1) return { key: "next", text: "내일" };
  if (gap === 0) return { key: "today", text: "오늘" };
  // 지정일이 지났는데 아직 없는 몫은 다음 예약 실행(매일 09:10)이 넣는다 — ‘다음 기록’ 의 첫 후보다.
  return { key: "wait", text: "반영 대기" };
}

function recurringPreviewTextV229149({ memo = "", amount = 0, day = 1, type = "expense" } = {}) {
  return `매달 ${recurringDayLabelV229149(day)}에 ‘${String(memo || "").trim()}’ ${numberWithCommas(Math.round(Number(amount) || 0))}원을 ${type === "income" ? "수입으로" : "지출로"} 기록해요.`;
}

// 추가·고치기가 같은 모양의 칸이다. 새 항목의 지출자는 넣는 사람(활성 참여자일 때)이 기본이고, 고를 사람이 한 명이면 칸을 그리지 않는다.
// 고치기는 원래 지출자를 그대로 보낸다. 원래 지출자가 더는 자격이 없으면(나간 사람 등) 남은 사람으로 바꿔 보내지 않고 칸을 펼쳐 새로 고르게 한다 —
// 한 명만 남았다고 그 사람을 숨은 값으로 보내면 이름만 고친 저장이 지출자까지 바꿨다(V149 Codex 검토 P1).
// 고를 사람이 없을 때만 ‘더 정하기’를 펼치고 지출자를 필수로 둔다 — 접힌 칸 안의 필수 칸은 막히기만 하고 보이지 않는다.
function renderRecurringItemFormV229149({ row = null, householdId = "", month = "", spenders = [], defaultSpender = "", paymentNames = [], todayDay = 1, key = "add" } = {}) {
  const editing = Boolean(row && row.id);
  const type = editing && row.type === "income" ? "income" : "expense";
  const word = type === "income" ? "수입자" : "지출자";
  const eligible = (id) => Boolean(id) && recurringSpenderEligible(spenders, id);
  const original = editing ? String(row.user_id || "") : "";
  const originalOk = editing && eligible(original);
  const only = spenders.length === 1 ? String(spenders[0].user_id || "") : "";
  const chosen = editing ? (originalOk ? original : "") : (eligible(defaultSpender) ? String(defaultSpender) : only);
  const needPick = !chosen && spenders.length > 0;
  const lost = editing && !originalOk && spenders.length > 0;
  const spenderField = spenders.length > 1 || lost
    ? `<label class="rp2Field"><span class="rp2Label" data-rp2-person>${word}</span><select name="user_id"${needPick ? " required" : ""}>${renderSpenderOptions(spenders, chosen, `${word} 선택`)}</select>${lost ? `<small class="rp2Fine is-warn">원래 <span data-rp2-person>${word}</span>는 이 가계부에서 더 기록할 수 없어요. 새로 골라야 저장돼요.</small>` : ""}</label>`
    : chosen ? `<input type="hidden" name="user_id" value="${escapeHtml(chosen)}"/>` : "";
  const payment = editing ? String(row.payment_method || "") : "";
  const paymentList = payment && !paymentNames.includes(payment) ? [payment, ...paymentNames] : paymentNames;
  const paymentOptions = paymentList.map((name) => `<option value="${escapeHtml(name)}"${name === payment ? " selected" : ""}>${escapeHtml(name)}</option>`).join("");
  const rawAmount = editing ? Math.round(Number(row.amount) || 0) : 0;
  // 고칠 때의 금액은 읽기 쉽게 쉼표를 넣어 보인다(저장은 parseBudgetFormAmount 가 "180,000"·"18만" 을 그대로 읽는다).
  const amount = rawAmount > 0 ? numberWithCommas(rawAmount) : "";
  // 이름이 빈 옛 항목(예전 정기 화면은 이름 없이도 저장했고 목록은 분류로 불렀다)은 분류를 이름 칸에 미리 넣는다. 이름은 이제 꼭 넣는 칸이다.
  const memo = editing ? (String(row.memo || "").trim() || String(row.category || "").trim()) : "";
  const day = editing ? row.day_of_month : todayDay;
  const previewId = `rp2Preview-${key}`;
  // 처음 글(스크립트 없이도 보이는 글)은 저장된 금액 숫자로 만든다 — 쉼표 든 표시 글을 Number() 로 읽으면 NaN 이라 ‘이름과 금액을 넣으면 …’ 이 나왔다.
  const preview = editing && memo && rawAmount > 0 ? recurringPreviewTextV229149({ memo, amount: rawAmount, day, type }) : "이름과 금액을 넣으면 어떻게 기록되는지 여기에 보여 드려요.";
  const off = editing && (row.is_active === false || String(row.is_active) === "false");
  const chips = editing ? "" : `<div class="rp2Chips" data-rp2-chips hidden><p class="rp2Label" id="rp2ChipsLabel">자주 쓰는 항목</p><div class="rp2ChipRow" role="group" aria-labelledby="rp2ChipsLabel">${RECURRING_PRESETS_V229149.map((preset) => `<button type="button" class="rp2Chip${preset.type === "income" ? " is-in" : ""}" data-rp2-preset data-memo="${escapeHtml(preset.memo)}" data-type="${preset.type}" data-category="${escapeHtml(preset.category)}" aria-pressed="false">${escapeHtml(preset.memo)}</button>`).join("")}</div></div>`;
  const hidden = `<input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/>${editing ? `<input type="hidden" name="id" value="${escapeHtml(row.id)}"/><input type="hidden" name="return_to" value="/reserve-plans?month=${escapeHtml(month)}&amp;household_id=${escapeHtml(householdId)}#rp-${escapeHtml(row.id)}"/>` : ""}`;
  // 꺼 둔 항목은 고쳐도 꺼 둔 채다(처리기가 지킨다). 다시 켜기는 따로 고른다.
  const offNote = off ? `<p class="rp2Fine is-warn">꺼 둔 항목이에요. 고친 내용만 저장하고, 아래 ‘다시 켜기’를 고르지 않으면 계속 꺼 둡니다.</p>` : "";
  const reactivate = off ? `<label class="rp2Check"><input type="checkbox" name="reactivate" value="1"/><span>저장하면서 다시 켜기<small>켜면 매달 자동 기록이 다시 시작돼요</small></span></label>` : "";
  const categoryList = type === "income" ? "rp2IncomeCategoryList" : "reserveCategoryList";
  return `<form class="rp2Form" method="post" action="/admin/recurring/save" data-rp2-form>${hidden}${offNote}${chips}<fieldset class="rp2Kind"><legend class="rp2Sr">지출·수입</legend><label><input type="radio" name="type" value="expense"${type === "expense" ? " checked" : ""}/><span>지출</span></label><label><input type="radio" name="type" value="income"${type === "income" ? " checked" : ""}/><span>수입</span></label></fieldset><div class="rp2Fields"><label class="rp2Field rp2FieldName"><span class="rp2Label">이름</span><input name="memo" value="${escapeHtml(memo)}" maxlength="80" autocomplete="off" placeholder="예: 관리비" required/></label><label class="rp2Field"><span class="rp2Label">금액</span><span class="rp2Money"><input name="amount" value="${escapeHtml(amount)}" inputmode="numeric" autocomplete="off" placeholder="예: 180000" required/><span class="rp2Unit" aria-hidden="true">원</span></span></label><label class="rp2Field"><span class="rp2Label">매달 며칠</span><select name="day_of_month">${recurringDayOptionsV229149(day)}</select></label></div><details class="rp2More"${needPick ? " open" : ""}><summary><span>더 정하기</span><small>안 골라도 돼요 · 분류·결제수단${spenders.length > 1 || lost ? `·<span data-rp2-person>${word}</span>` : ""}</small></summary><div class="rp2MoreBody"><label class="rp2Field"><span class="rp2Label">분류</span><input name="category" list="${categoryList}" value="${escapeHtml(editing ? row.category || "" : "")}" autocomplete="off" placeholder="${type === "income" ? "비워 두면 ‘기타수입’" : "비워 두면 ‘기타’"}"/></label><label class="rp2Field"><span class="rp2Label">결제수단</span><select name="payment_method"><option value="">고르지 않음</option>${paymentOptions}</select></label>${spenderField}</div></details>${reactivate}<p class="rp2Preview" id="${previewId}" data-rp2-preview>${escapeHtml(preview)}</p><button type="submit" class="rp2Submit" aria-describedby="${previewId}">${editing ? "고친 내용 저장" : "매달 기록에 추가"}</button>${editing ? `<p class="rp2Fine">이미 들어간 기록은 그대로 두고, 고친 내용은 다음 기록부터 씁니다.</p>` : ""}</form>`;
}

// 한 달 흐름 막대: 1일~말일 위에 정기 항목을 점으로 놓는다(같은 날·이웃한 날은 줄을 바꿔 겹치지 않게). 읽는 프로그램에는 한 문장으로 준다 —
// 같은 내용은 아래 목록에 모두 있다. 점은 마우스·손가락용 도우미라 초점을 받지 않는다(누르면 그 줄로 간다).
function renderRecurringRailV229149({ rules = [], lastDay = 31, todayDay = 0, stateOf = () => ({ key: "next", text: "" }), addedId = "" } = {}) {
  if (!rules.length) return "";
  // 같은 날(그달에 실제로 기록되는 날)의 항목은 점 하나로 묶는다 — 점 위 숫자가 건수이고 이름표에 모두 적힌다. 예전에는 날마다 점을 따로 두어
  // 같은 날 다섯 번째 점이 네 번째를 덮었다(V149 Codex 검토). 한 날에 점이 하나라 바로 이웃한 날만 줄을 바꾸면 된다(줄은 둘).
  const byDay = new Map();
  for (const rule of rules) {
    const day = recurringDueDayV229149(rule, lastDay);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(rule);
  }
  // 점 모양은 그날 항목 가운데 먼저 알아야 할 상태를 따른다(오늘 → 반영 대기 → 곧 → 건너뜀 → 기록 안 됨 → 기록됨).
  const rank = { today: 0, wait: 1, next: 2, skip: 3, miss: 4, done: 5, none: 6, off: 7 };
  let prevDay = -9;
  let prevLane = 1;
  const placed = [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([day, group]) => {
    const lane = day - prevDay < 2 && prevLane === 0 ? 1 : 0;
    prevDay = day;
    prevLane = lane;
    return { day, group, lane };
  });
  const dots = placed.map(({ day, group, lane }) => {
    const states = group.map((rule) => stateOf(rule));
    const lead = states.slice().sort((a, b) => (rank[a.key] ?? 9) - (rank[b.key] ?? 9))[0];
    const allIn = group.every((rule) => rule.type === "income");
    const added = addedId ? group.find((rule) => String(rule.id) === addedId) : null;
    // 이름표는 세 줄까지만 적고 나머지는 ‘외 N건’ 이다 — 요약 칸은 넘친 부분을 잘라 내므로(overflow:hidden) 같은 날 항목이 많으면 이름표 위쪽이 잘렸다
    // (V149 Codex 재검토). 먼저 알아야 할 상태(오늘·반영 대기 …)부터 적고, 긴 이름은 줄인다. 모든 항목은 아래 목록과 읽는 프로그램용 문장에 있다.
    const ordered = group.map((rule, index) => ({ rule, state: states[index] })).sort((a, b) => (rank[a.state.key] ?? 9) - (rank[b.state.key] ?? 9));
    const short = (text) => (Array.from(text).length > 12 ? `${Array.from(text).slice(0, 11).join("")}…` : text);
    const lines = ordered.slice(0, 3).map(({ rule, state }) => `${short(String(rule.memo || rule.category || "정기 항목"))} ${rule.type === "income" ? "+" : ""}${numberWithCommas(rule.amount)}원 · ${state.text}`);
    const more = group.length - lines.length;
    const tip = `${recurringDayInMonthLabelV229149(group[0], lastDay)}${group.length > 1 ? ` · ${numberWithCommas(group.length)}건` : ""}\n${lines.join("\n")}${more > 0 ? `\n외 ${numberWithCommas(more)}건` : ""}`;
    return `<span class="rp2Dot${allIn ? " is-in" : ""} is-${lead.key}${added ? " is-added" : ""}${group.length > 1 ? " is-many" : ""}" style="--d:${day};--lane:${lane}" data-rp2-target="rp-${escapeHtml((added || group[0]).id)}" data-tip="${escapeHtml(tip)}"${group.length > 1 ? ` data-count="${group.length}"` : ""}></span>`;
  }).join("");
  const lanes = Math.max(0, ...placed.map((item) => item.lane));
  const label = `한 달 흐름: ${rules.map((rule) => `${recurringDayInMonthLabelV229149(rule, lastDay)} ${rule.memo || rule.category || "정기 항목"} ${rule.type === "income" ? "+" : ""}${numberWithCommas(rule.amount)}원`).join(", ")}`;
  return `<div class="rp2Rail" data-rp2-rail style="--days:${lastDay};--lanes:${lanes}" role="img" aria-label="${escapeHtml(label)}"><span class="rp2RailLine"></span>${todayDay ? `<span class="rp2RailToday" style="--d:${todayDay}"><i>오늘</i></span>` : ""}${dots}<span class="rp2RailTicks">${[...new Set([1, 10, 20, lastDay])].map((day) => `<i style="--d:${day}">${day}</i>`).join("")}</span><span class="rp2Tip" data-rp2-tip hidden></span></div>`;
}

function renderRecurringHeroV229149({ month = "", householdId = "", thisMonth = "", unavailable = false, rulesOn = [], rulesOut = [], outTotal = 0, inTotal = 0, appliedOf = () => false, stateOf, lastDay = 31, todayDay = 0, added = null, offCount = 0, laterCount = 0 } = {}) {
  const year = Number(month.slice(0, 4));
  const monthNo = Number(month.slice(5, 7));
  const hh = `household_id=${encodeURIComponent(householdId)}`;
  const step = (target, back) => `<a class="rp2Step" href="/reserve-plans?month=${encodeURIComponent(target)}&amp;${hh}" aria-label="${Number(target.slice(0, 4))}년 ${Number(target.slice(5, 7))}월 보기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${back ? "M14.5 5.5 8 12l6.5 6.5" : "M9.5 5.5 16 12l-6.5 6.5"}"/></svg></a>`;
  const top = `<div class="rp2HeroTop">${step(addMonthsYm(month, -1), true)}<h2 id="rp2HeroTitle">${year}년 ${monthNo}월<span class="rp2Sr"> 정기 수입·지출 요약</span></h2>${step(addMonthsYm(month, 1), false)}</div>`;
  // 꾸밈(빛 둘·점 격자): 읽는 프로그램에는 없다. 제자리에 있다가 마우스가 있으면 그 자리 둘레만 밝아진다(반응만 하고 혼자 돌지 않는다 — 움직임은 상태·공간을 설명할 때만).
  const deco = `<span class="rp2Orb" aria-hidden="true"></span><span class="rp2Orb is-b" aria-hidden="true"></span><span class="rp2Mesh" aria-hidden="true"></span>`;
  if (unavailable) return `<section class="rp2Hero rp2Lit" aria-labelledby="rp2HeroTitle" data-rp2-hero>${deco}${top}<p class="rp2Insight" role="status">정기 항목 목록을 불러오지 못했어요. 새로고침해 다시 확인해 주세요.</p></section>`;
  // rulesOn·rulesOut 은 이 달에 센다 — 켜져 있고 금액이 있으며, 지난달이면 그달에 이미 있던(또는 그달 기록이 있는) 규칙이다(부르는 쪽이 거른다).
  const inCount = rulesOn.length - rulesOut.length;
  const done = rulesOut.filter(appliedOf).length;
  const waiting = rulesOut.filter((rule) => !appliedOf(rule));
  const pct = rulesOut.length ? Math.round((done / rulesOut.length) * 100) : 0;
  // 방금 추가한 항목이 있으면 그 전 값(서버가 계산)을 함께 싣는다 — 스크립트가 그 값에서 지금 값으로 굴린다(값이 바뀐 때만 움직인다, V22.8.93 9.2).
  // 스크립트가 없거나 늦어도 화면의 글자는 처음부터 지금 값이다.
  const addedOut = added && rulesOut.includes(added);
  const addedIn = added && !addedOut && rulesOn.includes(added);
  const prevOut = addedOut ? Math.max(0, outTotal - Number(added.amount || 0)) : null;
  const prevIn = addedIn ? Math.max(0, inTotal - Number(added.amount || 0)) : null;
  const prevTotal = addedOut ? rulesOut.length - 1 : 0;
  const prevPct = addedOut ? (prevTotal ? Math.round(((done - (appliedOf(added) ? 1 : 0)) / prevTotal) * 100) : 0) : null;
  const full = rulesOut.length > 0 && !waiting.length;
  const count = numberWithCommas(rulesOut.length);
  const doneText = numberWithCommas(done);
  // 지출자가 기록할 수 없는 규칙(상태 ‘건너뜀’ — 이번 달·다음 달만 그렇게 판정한다)은 ‘남은·예정’ 에 넣지 않고 따로 말한다. 예전에는 다음 달 화면이
  // 그 규칙까지 ‘그달 지정일에 기록돼요’ 라 했고, 이번 달도 ‘남은 N건 …원’ 에 넣었다(목록·흐름 막대는 ‘건너뜀’, V149 Codex 재검토).
  const skipped = waiting.filter((rule) => stateOf(rule).key === "skip");
  const pending = waiting.filter((rule) => !skipped.includes(rule));
  const pendingSum = pending.reduce((sum, rule) => sum + Number(rule.amount || 0), 0);
  const skipText = skipped.length ? ` · ${numberWithCommas(skipped.length)}건은 지출자 확인이 필요해 기록되지 않아요` : "";
  // 다음 달 이후: 미리 기록한 몫(‘이번 달분 지금 기록하기’ 를 그달 화면에서 누른 것)이 있으면 막대와 같은 수를 말한다.
  const progressText = month > thisMonth
    ? full
      ? `${monthNo}월 고정지출 ${count}건을 모두 미리 기록했어요`
      : `${done ? `지출 ${count}건 중 ${doneText}건 미리 기록됨` : `지출 ${count}건`}${pending.length ? done ? ` · 남은 ${numberWithCommas(pending.length)}건 ${numberWithCommas(pendingSum)}원은 그달 지정일에 기록돼요` : `${skipped.length ? ` 중 ${numberWithCommas(pending.length)}건` : ""} 예정 · 그달 지정일마다 기록돼요` : ""}${skipText}`
    : full
      ? `${month === thisMonth ? "이번 달" : `${monthNo}월`} 고정지출 ${count}건을 모두 기록했어요`
      : `지출 ${count}건 중 ${doneText}건 기록됨${pending.length ? ` · ${month === thisMonth ? "남은" : "기록 안 된"} ${numberWithCommas(pending.length)}건 ${numberWithCommas(pendingSum)}원` : ""}${skipText}`;
  const icon = (kind) => kind === "ratio"
    ? `<i class="rp2InsightIcon is-ratio" aria-hidden="true"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7"/><path d="M10 3v7h7"/></svg></i>`
    : `<i class="rp2InsightIcon is-next" aria-hidden="true"><svg viewBox="0 0 20 20"><rect x="3" y="4.5" width="14" height="12" rx="3"/><path d="M3 8.5h14M7 3v3M13 3v3"/></svg></i>`;
  // 다음 기록 = 이번 달에 아직 안 들어간 것 가운데 가장 이른 것 — 지정일이 지나 다음 예약 실행을 기다리는 몫(반영 대기)이 먼저고, 지출자가 자격이 없어
  // 건너뛸 규칙(건너뜀)은 고르지 않는다. 날은 그달에 실제로 기록되는 날이다(2월의 30일 규칙 = 28일·말일).
  const upcoming = month === thisMonth ? rulesOn.find((rule) => ["wait", "today", "next"].includes(stateOf(rule).key)) : null;
  const insights = [];
  if (upcoming) insights.push(`<span class="rp2InsightRow">${icon("next")}<span>다음 기록 · <b>${escapeHtml(stateOf(upcoming).text)}(${escapeHtml(recurringDayInMonthLabelV229149(upcoming, lastDay).replace("(말일)", "·말일"))}) ${escapeHtml(upcoming.memo || upcoming.category || "정기 항목")}</b> ${upcoming.type === "income" ? "+" : ""}${numberWithCommas(upcoming.amount)}원</span></span>`);
  if (inTotal > 0) insights.push(`<span class="rp2InsightRow">${icon("ratio")}<span>${outTotal <= inTotal ? `등록한 정기 수입의 <b class="rp2Mk">${Math.round((outTotal / inTotal) * 100)}%</b>가 고정지출로 나가고, <b>${numberWithCommas(inTotal - outTotal)}원</b>이 남아요.` : `고정지출이 등록한 정기 수입보다 <b class="rp2Mk">${numberWithCommas(outTotal - inTotal)}원</b> 많아요.`}</span></span>`);
  else if (outTotal > 0) insights.push(`<span class="rp2InsightRow">${icon("ratio")}<span>월급처럼 매달 들어오는 돈도 넣으면 고정지출이 그 수입의 몇 %인지 보여 드려요.</span></span>`);
  if (!rulesOn.length) {
    // 지난달에 그 뒤에 넣은 항목이 있으면 그것부터 말한다(켜 둔 항목은 있다). 꺼 둔 항목만 있으면 그렇게 말한다.
    const empty = laterCount
      ? `이 달에는 등록된 항목이 없었어요. 그 뒤에 넣은 항목 ${numberWithCommas(laterCount)}건은 아래 목록에 있어요.`
      : offCount
        ? `켜 둔 항목이 없어요. 꺼 둔 항목 ${numberWithCommas(offCount)}건은 아래 목록에 있어요.`
        : "아직 등록한 항목이 없어요. 월세·통신비·월급처럼 매달 같은 돈을 한 번 넣어 보세요.";
    insights.push(`<span class="rp2InsightRow">${icon("next")}<span>${empty}</span></span>`);
  }
  // 금액 가리기(눈 단추)가 숫자만 든 칸도 찾도록 data-ab-num-unit="원" 을 단다(홈 숫자 칸과 같은 표시). data-ab-num 은 number-flow 굴림의 출발·도착 값이다.
  const num = (value, label, prev) => `<b data-ab-num="${Math.round(value)}" data-ab-num-unit="원" data-ab-num-label="${label}"${prev === null ? "" : ` data-rp2-prev="${Math.round(prev)}"`}>${numberWithCommas(value)}</b>`;
  // 방금 추가했으면 바뀐 만큼을 요약 칸의 건수 옆에 잠깐 보인다(숫자가 굴러갈 때 한 번 — 움직임 줄이기 설정이면 그대로 둔다). 읽는 프로그램은 위 안내 줄(추가했어요 …)로 듣는다.
  const delta = (value, prev) => (prev === null || Math.round(value) === Math.round(prev) ? "" : `<i class="rp2Delta" aria-hidden="true">${value > prev ? "+" : "−"}${numberWithCommas(Math.abs(Math.round(value) - Math.round(prev)))}원</i>`);
  const stats = `<dl class="rp2Stats"><div><dt>매달 나가는 돈</dt><dd>${num(outTotal, "매달 나가는 돈", prevOut)}원<small>${count}건${delta(outTotal, prevOut)}</small></dd></div><div><dt>매달 들어오는 돈</dt><dd class="is-in">${num(inTotal, "매달 들어오는 돈", prevIn)}원<small>${numberWithCommas(inCount)}건${delta(inTotal, prevIn)}</small></dd></div></dl>`;
  const progress = rulesOut.length ? `<div class="rp2Progress${full ? " is-full" : ""}"><div class="rp2Bar" role="progressbar" aria-valuemin="0" aria-valuemax="${rulesOut.length}" aria-valuenow="${done}" aria-valuetext="${escapeHtml(progressText)}" aria-label="${monthNo}월 고정지출 기록"><i style="--p:${pct / 100}"${prevPct === null ? "" : ` data-rp2-prev="${prevPct / 100}"`}></i></div><p>${escapeHtml(progressText)}</p></div>` : "";
  return `<section class="rp2Hero rp2Lit" aria-labelledby="rp2HeroTitle" data-rp2-hero>${deco}${top}${stats}${progress}${renderRecurringRailV229149({ rules: rulesOn, lastDay, todayDay: month === thisMonth ? todayDay : 0, stateOf, addedId: added ? String(added.id) : "" })}${insights.length ? `<div class="rp2Insight">${insights.join("")}</div>` : ""}</section>`;
}

function renderRecurringFoundV229149({ asked = false, failed = false, candidates = [], householdId = "", month = "", tries = 0, capped = false } = {}) {
  // 지난 기록에서 찾기는 누른 때만 읽는다(find=1 — 화면을 열 때마다 최근 3개월 지출을 읽지 않는다). 누르기 전에는 찾는 단추 하나다.
  // 찾는 기준은 detectRecurringCandidates 그대로다: 이번 달을 넣은 최근 3개월, 메모(빈칸 없이)·금액이 같고 1,000원 이상, 두 달 이상(months.size ≥ 2) —
  // 그래서 문구는 ‘두 달 넘게’ 가 아니라 ‘두 달 이상’ 이다(V149 Codex 재검토).
  const head = (title) => `<h2 id="rp2FoundTitle"><span class="rp2Spark" aria-hidden="true"></span>${title}</h2>`;
  const base = `/reserve-plans?month=${encodeURIComponent(month)}&amp;household_id=${encodeURIComponent(householdId)}&amp;find=1`;
  const findHref = `${base}#rp2Found`;
  // 다시 찾기는 주소를 바꿔(retry=횟수) 새로 읽게 한다 — 지금 주소와 #rp2Found 만 다른 링크는 브라우저가 그 자리로 옮기기만 하고 다시 읽지 않았다(V149 Codex 재검토).
  const retryHref = `${base}&amp;retry=${Math.min(99, Math.max(0, Math.round(Number(tries) || 0))) + 1}#rp2Found`;
  // 읽는 줄 수에 상한(최근 것부터 6,000건)이 있다 — 다 찼으면 더 오래된 기록은 보지 못했다고 함께 적는다.
  const cap = capped ? " 기록이 많아 가장 최근 6,000건까지만 살폈어요." : "";
  const card = (extra, body) => `<section class="rp2Card rp2Found rp2Lit${extra}" id="rp2Found" aria-labelledby="rp2FoundTitle">${body}</section>`;
  if (!asked) return card(" is-ask", `${head("지난 기록에서 찾기")}<p class="rp2Lead">최근 3개월 동안 같은 이름·같은 금액으로 두 달 이상 나간 지출을 찾아, 단추 한 번으로 매달 기록에 넣게 보여 드려요.</p><a class="rp2Mini rp2FindBtn" href="${findHref}">지난 기록에서 찾아보기</a>`);
  if (failed) return card(" is-ask", `${head("지난 기록에서 찾기")}<p class="rp2Lead">지난 기록을 읽지 못했어요. 잠시 뒤 다시 찾아보세요.</p><a class="rp2Mini rp2FindBtn" href="${retryHref}">다시 찾아보기</a>`);
  if (!candidates.length) return card(" is-ask", `${head("지난 기록에서 찾기")}<p class="rp2Lead">최근 3개월에서 같은 이름·같은 금액으로 두 달 이상 나간 새 지출은 없었어요.${cap} 메모를 같은 이름으로 적어 두면 다음에 더 잘 찾아요.</p>`);
  return card("", `${head("지난 기록에서 찾았어요")}<p class="rp2Lead">최근 3개월 동안 같은 이름·같은 금액으로 두 달 이상 기록된 지출이에요.${cap} 추가하면 매달 그날 자동으로 기록돼요.</p><ul class="rp2FoundList">${candidates.map((candidate, index) => {
    // 지정일은 1~31 그대로 보낸다(31 = 말일). 예전 28 상한은 31일에 나가던 지출을 31일까지 있는 달에도 사흘 일찍 넣었다 — 그달에 없는 날은 자동 반영이 말일로 맞춘다.
    const day = Math.min(31, Math.max(1, Math.round(Number(candidate.dayOfMonth || 1))));
    const hidden = `<input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="memo" value="${escapeHtml(candidate.memo || "정기지출")}"/><input type="hidden" name="amount" value="${escapeHtml(candidate.amount || 0)}"/><input type="hidden" name="category" value="${escapeHtml(candidate.category || "정기지출")}"/><input type="hidden" name="payment_method" value="${escapeHtml(candidate.paymentMethod || "")}"/><input type="hidden" name="day_of_month" value="${escapeHtml(day)}"/><input type="hidden" name="return" value="reserve-plans"/>`;
    return `<li class="rp2FoundItem" style="--i:${Math.min(index, 8)}"><span class="rp2Main"><b>${escapeHtml(candidate.memo || "이름 없음")}</b><small>매달 ${recurringDayLabelV229149(day)} 무렵 · ${numberWithCommas(candidate.hitMonths)}개월 반복${candidate.category ? ` · ${escapeHtml(candidate.category)}` : ""}</small></span><strong class="rp2Amt">${numberWithCommas(candidate.amount)}원</strong><form method="post" action="/my/recurring/from-candidate">${hidden}<button type="submit" class="rp2Mini secondary" name="confirmed" value="yes">매달 기록에 추가</button></form></li>`;
  }).join("")}</ul>`);
}

function renderRecurringListV229149({ rules = [], unavailable = false, canManage = false, month = "", householdId = "", spenders = [], paymentNames = [], stateOf, addedId = "", appliedCount = 0, thisMonth = "", lastDay = 31, spenderOk = (rule) => recurringSpenderEligible(spenders, rule.user_id) } = {}) {
  const monthNo = Number(month.slice(5, 7));
  // 휴대폰에서는 새 항목 칸이 목록 아래에 있다 — 목록 머리의 ‘+ 추가’가 그 칸으로 데려가 이름 칸에 초점을 둔다(PC 는 칸이 옆에 보여 숨긴다).
  const jump = canManage && !unavailable ? `<a class="rp2AddJump" href="#add-recurring" data-rp2-addjump><span aria-hidden="true">+</span> 추가</a>` : "";
  const head = `<div class="rp2ListHead"><h2 id="rp2ListTitle">매달 자동 기록</h2><span class="rp2ListTools">${unavailable ? "" : `<span class="rp2Count">${numberWithCommas(rules.length)}건</span>`}${jump}</span></div>`;
  if (unavailable) return `<section class="rp2Card rp2List rp2Lit" id="fixed" aria-labelledby="rp2ListTitle">${head}<p class="rp2Lead" role="status">매달 자동 기록 목록을 불러오지 못했어요. 이미 등록한 항목이 있을 수 있으니 새로고침해 목록을 확인한 뒤 추가해 주세요.</p></section>`;
  if (!rules.length) return `<section class="rp2Card rp2List rp2Lit" id="fixed" aria-labelledby="rp2ListTitle">${head}<div class="rp2Empty"><svg class="rp2EmptyArt" viewBox="0 0 160 96" aria-hidden="true"><rect class="rp2EmptyCal" x="34" y="14" width="92" height="70" rx="14"/><path class="rp2EmptyTop" d="M34 30h92"/><circle class="rp2EmptyDot a" cx="58" cy="50" r="5"/><circle class="rp2EmptyDot b" cx="80" cy="62" r="5"/><circle class="rp2EmptyDot c" cx="102" cy="50" r="5"/><circle class="rp2EmptyCoin" cx="132" cy="22" r="11"/><path class="rp2EmptyCoinMark" d="M128 22h8M132 18v8"/></svg><p><b>아직 정기 항목이 없어요</b><span>월세·통신비·월급처럼 매달 같은 날 같은 돈을 한 번 넣어 두면, 그날 기록에 자동으로 들어갑니다.</span></p></div>${canManage ? "" : `<p class="rp2Fine">추가·고치기는 가계부 소유자·관리자만 할 수 있어요.</p>`}</section>`;
  const rows = rules.map((rule, index) => {
    const income = rule.type === "income";
    const word = income ? "수입자" : "지출자";
    const state = stateOf(rule);
    // 날 표시는 보고 있는 달에 실제로 기록되는 날이다(2월의 30일 규칙 = 말일). 고치기 칸에는 원래 지정일이 그대로 있다.
    const wanted = Math.round(Number(rule.day_of_month) || 1);
    const day = recurringDueDayV229149(rule, lastDay);
    const dayBadge = wanted >= 31 || day < wanted ? `<b>말일</b>` : `<b>${day}</b><small>일</small>`;
    const name = rule.memo || rule.category || "-";
    const warn = spenderOk(rule) ? "" : `<small class="rp2Warn">${word} 확인 필요 · ${word}가 활성 참여자(소유자·관리자·구성원)가 아니어서 자동·수동 반영에서 건너뜁니다. 수정에서 ${word}를 다시 고르세요.</small>`;
    // 방금 추가한 줄(서버가 확인한 added — 저장 결과이고 10분 안에 만든 규칙)에는 글자로 ‘방금 추가’ 를 단다(읽는 프로그램도 듣는다).
    const isNew = addedId && String(rule.id) === String(addedId);
    const inner = `<span class="rp2Day${income ? " is-in" : ""}">${dayBadge}</span><span class="rp2Main"><b>${escapeHtml(name)}${isNew ? `<span class="rp2NewTag">방금 추가</span>` : ""}</b><small>${income ? "수입" : "지출"} · ${escapeHtml(rule.category || (income ? "기타수입" : "기타"))}${rule.payment_method ? ` · ${escapeHtml(rule.payment_method)}` : ""}</small>${warn}</span><span class="rp2Side"><strong class="rp2Amt${income ? " is-in" : ""}">${income ? "+" : "-"}${numberWithCommas(rule.amount)}원</strong><em class="rp2State is-${state.key}">${escapeHtml(state.text)}</em></span>`;
    // 새 항목 칸이 같은 이름을 알아보는 값(빈칸 없이 소문자) — 같은 이름을 또 넣으면 둘 다 매달 기록되니 넣기 전에 알린다(화면 스크립트).
    const nameKey = String(name === "-" ? "" : name).toLowerCase().replace(/\s+/g, "");
    const sum = `매달 ${recurringDayLabelV229149(rule.day_of_month)} ${numberWithCommas(rule.amount)}원`;
    const attrs = `class="rp2Item${isNew ? " is-new" : ""}" id="rp-${escapeHtml(rule.id)}" data-rp2-state="${state.key}"${nameKey ? ` data-rp2-key="${escapeHtml(nameKey)}" data-rp2-sum="${escapeHtml(sum)}"` : ""} style="--i:${Math.min(index, 8)}"`;
    if (!canManage) return `<li ${attrs}><div class="rp2Row">${inner}</div></li>`;
    const del = `<form method="post" action="/admin/recurring/delete" class="rp2Del" onsubmit="return confirm('이 ${income ? "고정 수입" : "고정지출"} 항목을 삭제할까요? 이미 기록된 거래는 삭제되지 않습니다.')"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="id" value="${escapeHtml(rule.id)}"/><button class="danger rp2DelBtn" type="submit">삭제</button></form>`;
    return `<li ${attrs}><details class="rp2Fold"><summary class="rp2Row" aria-label="${escapeHtml(`${isNew ? "방금 추가 · " : ""}${recurringDayInMonthLabelV229149(rule, lastDay)} ${name} ${income ? "+" : "-"}${numberWithCommas(rule.amount)}원 ${state.text} · 눌러서 고치기`)}">${inner}<span class="rp2Chev" aria-hidden="true"></span></summary><div class="rp2Edit">${renderRecurringItemFormV229149({ row: rule, householdId, month, spenders, paymentNames, key: `e${index}` })}${del}</div></details></li>`;
  }).join("");
  const apply = canManage ? `<form method="post" action="/admin/recurring/apply" class="rp2Apply"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><button type="submit" class="rp2Ghost secondary">${month === thisMonth ? "이번 달분 지금 기록하기" : `${Number(month.slice(0, 4))}년 ${monthNo}월분 기록하기`}${appliedCount ? ` (${numberWithCommas(appliedCount)}건 반영됨)` : ""}</button><p class="rp2Fine">지정일 전에 넣고 싶을 때 누르세요(기록 날짜는 지정일). 같은 달에 여러 번 눌러도 이미 반영된 항목은 다시 들어가지 않습니다.</p></form>` : `<p class="rp2Fine">매달 자동 기록의 추가·반영·삭제는 가계부 소유자·관리자만 할 수 있습니다.</p>`;
  return `<section class="rp2Card rp2List rp2Lit" id="fixed" aria-labelledby="rp2ListTitle">${head}<ul class="rp2Rows">${rows}</ul>${apply}</section>`;
}

function recurringScreenCssV229149() {
  return `
@property --rp-a{syntax:"<angle>";inherits:false;initial-value:0deg}
.rp2{--rp-in:var(--pos,#087a55);--rp-in-soft:color-mix(in srgb,var(--pos,#087a55) 10%,var(--ab12-surface,#fff));--rp-warn:var(--ab12-warn-text,#9a3412);--rp-neon-a:color-mix(in srgb,var(--ab12-brand,#3182f6) 95%,transparent);--rp-neon-b:color-mix(in srgb,var(--pos,#087a55) 70%,transparent);--rp-glow:0 0 0 1px var(--ab12-brand,#3182f6),0 0 18px color-mix(in srgb,var(--ab12-brand,#3182f6) 28%,transparent);--rp-mark:color-mix(in srgb,var(--ab12-accent,#1d4ed8) 24%,transparent);--rp-ease:var(--ab12-ease,cubic-bezier(.2,.8,.2,1));--rp-spring:cubic-bezier(.34,1.56,.64,1);color:var(--ab12-text,#191f28)}
[data-ab-resolved-theme="dark"] .rp2{--rp-neon-a:var(--ab12-brand,#4e96fa);--rp-neon-b:color-mix(in srgb,var(--pos,#6ee7b7) 85%,transparent);--rp-glow:0 0 0 1px var(--ab12-brand,#4e96fa),0 0 24px color-mix(in srgb,var(--ab12-brand,#4e96fa) 45%,transparent);--rp-mark:color-mix(in srgb,var(--ab12-accent,#93c5fd) 30%,transparent)}
body.abV22812Shell{background:var(--ab12-bg,#f2f4f6)}
.rp2 .rp2Sr{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.rp2HouseForm{display:flex;gap:8px;align-items:center;margin-top:12px}
.rp2HouseForm select{flex:1 1 auto;max-width:320px}
.rp2HouseForm select,.rp2HouseForm button{min-height:44px;border-radius:12px;border:1px solid var(--ab12-line,#e9ebee);background:var(--ab12-input-bg,#fff);color:var(--ab12-text,#191f28);padding:0 12px;font:inherit}
.rp2Card{position:relative;background:var(--ab12-surface,#fff);border:1px solid var(--ab12-line,#e9ebee);border-radius:20px;padding:16px;margin:0 0 12px;box-shadow:var(--ab12-elev-card,0 1px 2px rgba(0,0,0,.04))}
.rp2Card h2,.rp2Hero h2{margin:0;font-size:16px;line-height:1.35;font-weight:700;color:var(--ab12-text,#191f28)}
.rp2Lead{margin:4px 0 12px;color:var(--ab12-muted,#5f6b7a);font-size:14px;line-height:1.5}
.rp2Fine{margin:8px 0 0;color:var(--ab12-muted,#5f6b7a);font-size:12px;line-height:1.5}
.rp2Hero{position:relative;overflow:hidden;isolation:isolate;background:var(--ab12-surface,#fff);border:1px solid var(--ab12-line,#e9ebee);border-radius:24px;padding:8px 12px 16px;margin:0 0 12px;box-shadow:var(--ab12-elev-card,0 1px 2px rgba(0,0,0,.04));view-transition-name:rp2Hero}
.rp2Orb{position:absolute;z-index:-1;width:220px;height:220px;right:-70px;top:-90px;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--ab12-brand,#3182f6) 16%,transparent),transparent);transform:translate3d(var(--mx,0px),var(--my,0px),0);transition:transform var(--ab12-dur-slow,320ms) var(--rp-ease);pointer-events:none}
.rp2Orb.is-b{width:180px;height:180px;left:-60px;right:auto;top:auto;bottom:-90px;background:radial-gradient(closest-side,color-mix(in srgb,var(--pos,#087a55) 12%,transparent),transparent)}
.rp2Mesh{position:absolute;inset:0;z-index:-1;pointer-events:none;background-image:radial-gradient(circle,color-mix(in srgb,var(--ab12-brand,#3182f6) 50%,transparent) 1.1px,transparent 1.6px);background-size:18px 18px;background-position:9px 9px;-webkit-mask-image:radial-gradient(260px circle at var(--sx,88%) var(--sy,0%),#000,transparent 72%);mask-image:radial-gradient(260px circle at var(--sx,88%) var(--sy,0%),#000,transparent 72%);opacity:.45;transition:opacity var(--ab12-dur-slow,320ms) var(--rp-ease)}
[data-ab-resolved-theme="dark"] .rp2Mesh{background-image:radial-gradient(circle,color-mix(in srgb,var(--ab12-brand,#4e96fa) 55%,transparent) 1.1px,transparent 1.6px)}
@media (hover:hover) and (pointer:fine){.rp2Hero:hover .rp2Mesh{opacity:.85}}
.rp2Hero::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;background:conic-gradient(from var(--rp-a),transparent 0deg 250deg,var(--rp-neon-b) 300deg,var(--rp-neon-a) 340deg,transparent 360deg);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);opacity:0;pointer-events:none;z-index:1}
.rp2Intro .rp2Hero::before{animation:rp2Beam 2.4s var(--rp-ease) .25s 1 both}
.rp2HeroTop{display:flex;align-items:center;justify-content:center;gap:4px}
.rp2HeroTop h2{flex:0 1 auto;min-width:7.5em;text-align:center;font-variant-numeric:tabular-nums}
.rp2Step{display:inline-grid;place-items:center;width:44px;height:44px;border-radius:50%;border:1px solid transparent;color:var(--ab12-text,#191f28);text-decoration:none}
.rp2Step svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.rp2Stats{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:4px 0 0}
.rp2Stats>div{position:relative;background:var(--ab12-surface-raised,#f4f6f8);border-radius:16px;padding:12px}
.rp2Delta{display:inline-block;margin-left:6px;vertical-align:1px;padding:0 7px;border-radius:999px;font-style:normal;font-size:12px;font-weight:700;line-height:1.5;font-variant-numeric:tabular-nums;color:var(--ab12-action,#2563eb);background:var(--ab12-accent-soft,#e8f3ff)}
.rp2Stats>div:last-child .rp2Delta{color:var(--rp-in);background:color-mix(in srgb,var(--rp-in) 10%,transparent)}
[data-ab-resolved-theme="dark"] .rp2Delta{color:var(--ab12-accent,#93c5fd)}
[data-ab-resolved-theme="dark"] .rp2Stats>div:last-child .rp2Delta{background:color-mix(in srgb,var(--rp-in) 18%,transparent)}
.rp2Js .rp2Delta{opacity:0}
.rp2Js .rp2Delta.is-on{animation:rp2DeltaIn 2.8s var(--rp-ease) both}
.rp2Stats dt{font-size:12px;font-weight:500;color:var(--ab12-muted,#5f6b7a)}
.rp2Stats dd{margin:4px 0 0;font-size:14px;font-weight:600;color:var(--ab12-text,#191f28);font-variant-numeric:tabular-nums}
.rp2Stats dd b{font-size:20px;font-weight:700;letter-spacing:-.01em}
.rp2Stats dd.is-in{color:var(--rp-in)}
.rp2Stats dd small{display:block;margin-top:2px;font-size:12px;font-weight:500;color:var(--ab12-muted,#5f6b7a)}
.rp2Progress{margin:12px 0 0}
.rp2Bar{position:relative;height:8px;border-radius:999px;background:var(--ab12-surface-raised,#f4f6f8);overflow:hidden}
.rp2Bar i{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--ab12-brand,#3182f6),var(--ab12-action,#1d4ed8));transform-origin:0 50%;transform:scaleX(var(--p,0));transition:transform var(--ab12-dur-gauge,620ms) var(--ab12-ease-gauge,cubic-bezier(.2,.8,.2,1))}
.rp2Intro .rp2Bar i{animation:rp2Fill var(--ab12-dur-gauge,620ms) var(--ab12-ease-gauge,cubic-bezier(.2,.8,.2,1)) .2s both}
.rp2Progress p{margin:6px 0 0;font-size:12px;font-weight:500;color:var(--ab12-muted,#5f6b7a)}
.rp2Progress.is-full .rp2Bar i{background:linear-gradient(90deg,var(--rp-in),var(--ab12-brand,#3182f6))}
.rp2Progress.is-full .rp2Bar::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 20%,rgba(255,255,255,.7) 50%,transparent 80%);transform:translateX(-100%);animation:rp2Shine 1.2s var(--rp-ease) .9s 2}
.rp2Progress.is-full p{color:var(--rp-in);font-weight:600}
.rp2Rail{position:relative;height:calc(40px + var(--lanes,0) * 14px);margin:20px 6px 4px}
.rp2RailLine{position:absolute;left:0;right:0;bottom:18px;height:2px;border-radius:2px;background:var(--ab12-line,#e9ebee)}
.rp2RailTicks i{position:absolute;bottom:0;left:calc((var(--d) - 1) / (var(--days) - 1) * 100%);transform:translateX(-50%);font-style:normal;font-size:12px;line-height:14px;color:var(--ab12-muted,#5f6b7a);font-variant-numeric:tabular-nums}
.rp2RailToday{position:absolute;bottom:14px;top:0;left:calc((var(--d) - 1) / (var(--days) - 1) * 100%);width:2px;margin-left:-1px;background:var(--ab12-action,#1d4ed8);border-radius:2px;transform-origin:50% 100%}
.rp2RailToday i{position:absolute;top:-2px;left:50%;transform:translate(-50%,-100%);font-style:normal;font-size:12px;font-weight:600;color:var(--ab12-action,#1d4ed8);white-space:nowrap}
.rp2Dot{position:absolute;bottom:calc(13px + var(--lane,0) * 14px);left:calc((var(--d) - 1) / (var(--days) - 1) * 100%);width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--ab12-surface,#fff);border:2px solid var(--ab12-text,#191f28);cursor:pointer;transition:transform var(--ab12-dur-fast,120ms) var(--rp-ease),box-shadow var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Dot::after{content:"";position:absolute;inset:-10px;border-radius:50%}
.rp2Dot.is-in{border-color:var(--rp-in)}
.rp2Dot.is-done{background:var(--ab12-text,#191f28)}
.rp2Dot.is-in.is-done{background:var(--rp-in)}
.rp2Dot.is-today{box-shadow:0 0 0 3px var(--ab12-accent-soft,#e8f3ff)}
.rp2Dot.is-wait,.rp2Dot.is-miss{border-color:var(--rp-warn)}
.rp2Dot.is-skip{border-style:dashed}
.rp2Dot.is-many{width:14px;height:14px;margin-left:-7px}
.rp2Dot.is-many::before{content:attr(data-count);position:absolute;left:50%;bottom:calc(100% + 3px);transform:translateX(-50%);font-size:11px;font-weight:700;line-height:1;color:var(--ab12-muted,#5f6b7a);font-variant-numeric:tabular-nums;pointer-events:none}
.rp2Intro .rp2Dot{animation:rp2DotIn .44s var(--rp-spring) calc(180ms + var(--d) * 16ms) both}
.rp2Intro .rp2Dot.is-today{animation:rp2DotIn .44s var(--rp-spring) calc(180ms + var(--d) * 16ms) both,rp2Ping 1.6s var(--rp-ease) 1.2s 2}
.rp2Dot.is-added{animation:rp2DotIn .5s var(--rp-spring) .35s both,rp2Ping 1.4s var(--rp-ease) .9s 2}
.rp2Intro .rp2RailToday{animation:rp2Rise .5s var(--rp-ease) .1s both}
.rp2Dot:hover,.rp2Dot.is-hot{transform:scale(1.35);box-shadow:var(--rp-glow)}
.rp2Tip{position:absolute;bottom:calc(100% + 4px);left:0;transform:translateX(-50%);max-width:260px;padding:6px 10px;border-radius:10px;background:var(--ab12-text,#191f28);color:var(--ab12-surface,#fff);font-size:12px;line-height:1.4;white-space:pre-line;width:max-content;pointer-events:none;box-shadow:var(--ab12-elev-float,0 8px 24px rgba(0,0,0,.12));z-index:2;animation:rp2Pop var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Insight{display:grid;gap:8px;margin:12px 0 0;padding:12px;border-radius:16px;background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-text,#191f28);font-size:14px;line-height:1.5}
.rp2InsightRow{display:flex;align-items:flex-start;gap:8px}
.rp2Insight b{font-weight:700}
.rp2InsightIcon{flex:none;display:inline-grid;place-items:center;width:20px;height:20px;margin-top:1px}
.rp2InsightIcon svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.rp2InsightIcon.is-next{color:var(--ab12-action,#1d4ed8)}
.rp2InsightIcon.is-ratio{color:var(--rp-in)}
[data-ab-resolved-theme="dark"] .rp2InsightIcon.is-next{color:var(--ab12-accent,#93c5fd)}
.rp2Spark{display:inline-block;width:10px;height:10px;margin-right:8px;border-radius:3px;background:linear-gradient(135deg,var(--ab12-brand,#3182f6),var(--rp-in));transform:rotate(45deg);vertical-align:1px}
.rp2Intro .rp2Spark{animation:rp2Twinkle 2.6s ease-in-out 2}
.rp2FoundList,.rp2Rows{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.rp2FoundItem{display:grid;grid-template-columns:1fr auto;gap:4px 12px;align-items:center;padding:12px;border:1px solid var(--ab12-line,#e9ebee);border-radius:16px;background:var(--ab12-surface,#fff)}
.rp2Intro .rp2FoundItem{animation:rp2In var(--ab12-dur-slow,320ms) var(--rp-ease) both;animation-delay:calc(var(--i,0) * 50ms)}
.rp2FoundItem form{grid-column:1/-1}
.rp2Main{display:grid;gap:2px;min-width:0}
.rp2Main b{font-size:16px;font-weight:600;line-height:1.35;overflow-wrap:anywhere}
.rp2Main small{font-size:12px;color:var(--ab12-muted,#5f6b7a);line-height:1.45}
.rp2Main .rp2Warn{color:var(--rp-warn);font-weight:500}
.rp2Amt{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--ab12-text,#191f28)}
.rp2Amt.is-in{color:var(--rp-in)}
.rp2Mini,.rp2Ghost,.rp2Submit,.rp2DelBtn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 16px;border-radius:14px;font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.rp2Mini{width:100%}
.rp2Submit{width:100%;min-height:52px;border:0;background:var(--ab12-action,#1d4ed8);color:#fff;font-size:16px}
.rp2DelBtn{border:1px solid transparent;background:transparent;color:var(--ab12-gauge-over,#b91c1c);padding:0 12px}
body.abV22812Shell main.rp2 button.rp2Mini{background:var(--ab12-accent-soft,#e8f3ff)!important;color:var(--ab12-action,#1d4ed8)!important;border:1px solid transparent!important}
[data-ab-resolved-theme="dark"] body.abV22812Shell main.rp2 button.rp2Mini{color:var(--ab12-accent,#93c5fd)!important}
body.abV22812Shell main.rp2 button.rp2Ghost{width:100%;background:var(--ab12-surface-raised,#f4f6f8)!important;color:var(--ab12-text,#191f28)!important;border:1px solid var(--ab12-line,#e9ebee)!important}
body.abV22812Shell main.rp2 button.rp2Chip{border-radius:999px!important}
.rp2Form{display:grid;gap:12px}
.rp2Chips{display:grid;gap:8px}
.rp2Label{display:block;margin:0;font-size:12px;font-weight:500;color:var(--ab12-muted,#5f6b7a)}
.rp2ChipRow{display:flex;flex-wrap:wrap;gap:8px}
.rp2Chip{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 14px;border-radius:999px;border:1px solid var(--ab12-line,#e9ebee);background:var(--ab12-surface,#fff);color:var(--ab12-text,#191f28);font:inherit;font-size:14px;font-weight:500;cursor:pointer}
.rp2Chip::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--ab12-muted,#5f6b7a);transition:transform var(--ab12-dur,180ms) var(--rp-spring),background var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Chip.is-in::before{background:var(--rp-in)}
.rp2Chip[aria-pressed="true"]{border-color:var(--ab12-brand,#3182f6);background:var(--ab12-accent-soft,#e8f3ff);font-weight:600}
.rp2Chip[aria-pressed="true"]::before{background:var(--ab12-brand,#3182f6);transform:scale(1.6)}
.rp2Kind{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:0;padding:4px;border:0;border-radius:14px;background:var(--ab12-surface-raised,#f4f6f8);min-width:0}
.rp2Kind label{position:relative;z-index:1;margin:0}
.rp2Kind input{position:absolute;opacity:0;inset:0;margin:0;width:100%;height:100%;cursor:pointer}
.rp2Kind span{display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:10px;font-size:14px;font-weight:500;color:var(--ab12-muted,#5f6b7a);transition:color var(--ab12-dur,180ms) var(--rp-ease),background var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Kind input:checked+span{background:var(--ab12-surface,#fff);color:var(--ab12-text,#191f28);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.rp2Kind input[value="income"]:checked+span{color:var(--rp-in)}
.rp2Kind input:focus-visible+span{outline:3px solid var(--ab12-accent,#1d4ed8);outline-offset:2px}
@supports selector(:has(*)){.rp2Kind::before{content:"";position:absolute;top:4px;bottom:4px;left:4px;width:calc(50% - 6px);border-radius:10px;background:var(--ab12-surface,#fff);box-shadow:0 1px 3px rgba(0,0,0,.08);transition:transform var(--ab12-dur-slow,320ms) var(--rp-spring)}.rp2Kind:has(input[value="income"]:checked)::before{transform:translateX(calc(100% + 4px))}.rp2Kind input:checked+span{background:transparent;box-shadow:none}}
.rp2Fields{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.rp2FieldName{grid-column:1/-1}
.rp2Field{display:grid;gap:6px;min-width:0;margin:0}
.rp2Field input,.rp2Field select{width:100%;min-height:48px;border:1px solid var(--ab12-line,#e9ebee);border-radius:12px;background:var(--ab12-input-bg,#fff);color:var(--ab12-text,#191f28);padding:0 12px;font:inherit;font-size:16px;transition:border-color var(--ab12-dur-fast,120ms) var(--rp-ease),box-shadow var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Field input::placeholder{color:var(--ab12-placeholder,#52606f)}
.rp2Field input:focus,.rp2Field select:focus{outline:none;border-color:var(--ab12-accent,#1d4ed8);box-shadow:0 0 0 4px color-mix(in srgb,var(--ab12-accent,#1d4ed8) 22%,transparent)}
.rp2Money{position:relative;display:block}
.rp2Money input{padding-right:34px;font-variant-numeric:tabular-nums}
.rp2Unit{position:absolute;right:12px;top:50%;transform:translateY(-50%);font-size:14px;color:var(--ab12-muted,#5f6b7a);pointer-events:none}
.rp2More{border:1px solid var(--ab12-line,#e9ebee);border-radius:14px;padding:0 8px}
.rp2More>summary{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:48px;padding:0 4px;cursor:pointer;list-style:none;font-size:14px;font-weight:600}
.rp2More>summary::-webkit-details-marker{display:none}
.rp2More>summary small{flex:1;font-size:12px;font-weight:400;color:var(--ab12-muted,#5f6b7a);text-align:right}
.rp2More>summary::after{content:"";flex:none;width:8px;height:8px;margin:0 2px 0 4px;border-right:2px solid var(--ab12-muted,#5f6b7a);border-bottom:2px solid var(--ab12-muted,#5f6b7a);transform:rotate(45deg) translateY(-2px);transition:transform var(--ab12-dur,180ms) var(--rp-ease)}
.rp2More[open]>summary::after{transform:rotate(-135deg) translateY(-2px)}
.rp2MoreBody{display:grid;gap:12px;padding:4px 4px 12px}
.rp2Preview{margin:0;padding:12px;border-radius:14px;background:var(--ab12-surface-raised,#f4f6f8);font-size:14px;line-height:1.5;color:var(--ab12-muted,#5f6b7a);transition:background var(--ab12-dur,180ms) var(--rp-ease),color var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Preview.is-ready{background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-text,#191f28);font-weight:500}
.rp2Preview.is-bump{animation:rp2Bump var(--ab12-dur-slow,320ms) var(--rp-ease)}
.rp2ListHead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 12px}
.rp2ListTools{display:flex;align-items:center;gap:8px}
.rp2Count{min-height:28px;display:inline-flex;align-items:center;padding:0 10px;border-radius:999px;background:var(--ab12-surface-raised,#f4f6f8);font-size:12px;font-weight:600;color:var(--ab12-muted,#5f6b7a)}
.rp2AddJump{display:inline-flex;align-items:center;gap:4px;min-height:44px;padding:0 14px;border-radius:999px;background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-action,#1d4ed8);font-size:14px;font-weight:600;text-decoration:none}
[data-ab-resolved-theme="dark"] .rp2AddJump{color:var(--ab12-accent,#93c5fd)}
.rp2Intro .rp2Item{animation:rp2In var(--ab12-dur-slow,320ms) var(--rp-ease) both;animation-delay:calc(var(--i,0) * 40ms)}
.rp2Row{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:12px;align-items:center;min-height:64px;padding:10px 12px;border:1px solid var(--ab12-line,#e9ebee);border-radius:16px;background:var(--ab12-surface,#fff);list-style:none;transition:border-color var(--ab12-dur-fast,120ms) var(--rp-ease),box-shadow var(--ab12-dur,180ms) var(--rp-ease),transform var(--ab12-dur-fast,120ms) var(--rp-ease)}
summary.rp2Row{cursor:pointer;grid-template-columns:44px minmax(0,1fr) auto 12px}
summary.rp2Row::-webkit-details-marker{display:none}
.rp2Day{display:grid;place-items:center;align-content:center;width:44px;height:44px;border-radius:12px;background:var(--ab12-surface-raised,#f4f6f8);color:var(--ab12-text,#191f28);line-height:1}
.rp2Day b{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
.rp2Day small{font-size:12px;color:var(--ab12-muted,#5f6b7a);margin-top:2px}
.rp2Day.is-in{background:var(--rp-in-soft);color:var(--rp-in)}
.rp2Item[data-rp2-state="next"] .rp2Day,.rp2Item[data-rp2-state="today"] .rp2Day{background:transparent;outline:1.5px dashed var(--ab12-muted,#5f6b7a);outline-offset:-1.5px}
.rp2Item[data-rp2-state="next"] .rp2Day.is-in{outline-color:var(--rp-in)}
.rp2Item[data-rp2-state="today"] .rp2Day{outline-color:var(--ab12-action,#1d4ed8);color:var(--ab12-action,#1d4ed8)}
.rp2Side{display:grid;justify-items:end;gap:4px}
.rp2State{display:inline-flex;align-items:center;gap:4px;min-height:24px;padding:0 8px;border-radius:999px;font-style:normal;font-size:12px;font-weight:600;white-space:nowrap;background:var(--ab12-surface-raised,#f4f6f8);color:var(--ab12-muted,#5f6b7a)}
.rp2State.is-done{background:var(--rp-in-soft);color:var(--rp-in)}
.rp2State.is-done::before{content:"";width:8px;height:5px;border-left:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg) translateY(-1px)}
.rp2State.is-today{background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-action,#1d4ed8)}
.rp2State.is-wait,.rp2State.is-miss,.rp2State.is-skip{background:var(--ab12-warn-bg,#fff7ed);color:var(--ab12-warn-text,#9a3412)}
.rp2Chev{width:8px;height:8px;border-right:2px solid var(--ab12-muted,#5f6b7a);border-bottom:2px solid var(--ab12-muted,#5f6b7a);transform:rotate(-45deg);transition:transform var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Fold[open]>.rp2Row .rp2Chev{transform:rotate(45deg)}
.rp2Fold[open]>.rp2Row{border-color:var(--ab12-brand,#3182f6);border-bottom-left-radius:4px;border-bottom-right-radius:4px}
.rp2Edit{margin:4px 0 0;padding:12px;border:1px solid var(--ab12-line,#e9ebee);border-radius:4px 4px 16px 16px;background:var(--ab12-surface,#fff);display:grid;gap:8px}
.rp2Del{display:flex;justify-content:flex-end}
.rp2Item.is-new .rp2Row{animation:rp2Glow 1.4s var(--rp-ease) 2}
.rp2NewTag{display:inline-flex;align-items:center;margin-left:6px;padding:2px 8px;border-radius:999px;background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-action,#1d4ed8);font-size:12px;font-weight:600;vertical-align:2px}
.rp2Item.is-jump .rp2Row{animation:rp2Glow 1.4s var(--rp-ease) 1}
.rp2Mk,.rp2Item.is-new .rp2Amt{background:linear-gradient(var(--rp-mark),var(--rp-mark)) no-repeat 0 72%/100% 58%;border-radius:3px;padding:0 2px;margin:0 -2px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.rp2Item.is-new .rp2Amt{animation:rp2Sweep 460ms cubic-bezier(.16,1,.3,1) .35s both}
.rp2Apply{margin:12px 0 0}
.rp2Empty{display:grid;justify-items:center;text-align:center;gap:8px;padding:8px 0 4px}
.rp2Empty p{margin:0;display:grid;gap:4px}
.rp2Empty b{font-size:16px;font-weight:700}
.rp2Empty span{font-size:14px;color:var(--ab12-muted,#5f6b7a);line-height:1.55;max-width:320px}
.rp2EmptyArt{width:160px;height:96px;overflow:visible}
.rp2EmptyCal{fill:var(--ab12-surface-raised,#f4f6f8);stroke:var(--ab12-line,#e9ebee);stroke-width:2}
.rp2EmptyTop{stroke:var(--ab12-line,#e9ebee);stroke-width:2}
.rp2EmptyDot{fill:var(--ab12-brand,#3182f6);transform-box:fill-box;transform-origin:center}
.rp2EmptyDot.b{fill:var(--rp-in)}
.rp2EmptyDot.c{fill:var(--ab12-muted,#5f6b7a)}
.rp2EmptyCoin{fill:#fbbf24;stroke:#d97706;stroke-width:2;transform-box:fill-box;transform-origin:center}
.rp2Intro .rp2EmptyDot{animation:rp2Float 3.2s ease-in-out 3}
.rp2Intro .rp2EmptyDot.b{animation-delay:-.8s}
.rp2Intro .rp2EmptyDot.c{animation-delay:-1.6s}
.rp2Intro .rp2EmptyCoin{animation:rp2Float 4s ease-in-out 3 reverse}
.rp2EmptyCoinMark{stroke:#92400e;stroke-width:2;stroke-linecap:round}
.rp2Sched>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;cursor:pointer;list-style:none}
.rp2Sched>summary::-webkit-details-marker{display:none}
.rp2Sched>summary b{display:block;font-size:16px;font-weight:700}
.rp2Sched>summary small{display:block;margin-top:2px;font-size:12px;color:var(--ab12-muted,#5f6b7a);line-height:1.45}
.rp2Sched>summary em{flex:none;display:inline-flex;align-items:center;gap:8px;font-style:normal;font-size:12px;font-weight:600;color:var(--ab12-muted,#5f6b7a)}
.rp2Sched>summary em::after{content:"";width:8px;height:8px;border-right:2px solid var(--ab12-muted,#5f6b7a);border-bottom:2px solid var(--ab12-muted,#5f6b7a);transform:rotate(45deg) translateY(-2px);transition:transform var(--ab12-dur,180ms) var(--rp-ease)}
.rp2Sched[open]>summary em::after{transform:rotate(-135deg) translateY(-2px)}
.rp2Sched>summary small.rp2SchedNext{display:flex;align-items:center;gap:6px;margin-top:8px;font-weight:600;color:var(--ab12-text,#191f28)}
.rp2SchedNext::before{content:"";flex:none;width:8px;height:8px;border-radius:50%;background:var(--ab12-muted,#5f6b7a)}
.rp2SchedNext.is-alert::before{background:var(--ab12-warn-text,#9a3412);box-shadow:0 0 0 3px var(--ab12-warn-bg,#fff7ed)}
.rp2SchedBody{padding:0 4px 4px}
.rp2SchedBody .card{border:0;box-shadow:none;padding:12px 0 0;margin:0;background:transparent}
.rp2SchedBody .reserveOptional>summary{min-height:44px;padding:10px 0;box-sizing:border-box;cursor:pointer;color:var(--ab12-muted,#5f6b7a)}
.rp2SchedAdd{margin:12px 0 0;border:1px dashed var(--ab12-line,#e9ebee);border-radius:16px;padding:0 12px}
.rp2SchedAdd>summary{display:flex;align-items:center;gap:8px;min-height:48px;cursor:pointer;list-style:none;font-size:14px;font-weight:600;color:var(--ab12-action,#1d4ed8)}
[data-ab-resolved-theme="dark"] .rp2SchedAdd>summary{color:var(--ab12-accent,#93c5fd)}
.rp2SchedAdd>summary::-webkit-details-marker{display:none}
.rp2SchedAdd>summary::before{content:"+";display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--ab12-accent-soft,#e8f3ff);font-weight:700;line-height:1}
.rp2SchedAdd[open]>summary::before{content:"−"}
.rp2SchedAdd .card>h2{display:none}
.rp2SchedAdd .card{padding:0 0 12px}
.rp2Toast{display:flex;align-items:center;gap:10px;animation:rp2Drop var(--ab12-dur-slow,320ms) var(--rp-ease) both}
.rp2Toast svg{flex:none;width:22px;height:22px}
.rp2Toast path{fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:24;stroke-dashoffset:24;animation:rp2Draw .42s var(--rp-ease) .12s forwards}
.rp2 :focus-visible{outline:3px solid var(--ab12-accent,#1d4ed8);outline-offset:3px}
.rp2Chip:active,.rp2Row:active,.rp2Mini:active,.rp2Ghost:active,.rp2Submit:active,.rp2Step:active,.rp2AddJump:active{transform:scale(.97)}
.rp2Row:active{transform:scale(.99)}
@media (hover:hover){.rp2Chip:hover,.rp2Row:hover,.rp2FoundItem:hover,.rp2Step:hover,.rp2Ghost:hover,.rp2Mini:hover,.rp2AddJump:hover,.rp2More>summary:hover,.rp2SchedAdd>summary:hover{border-color:var(--ab12-brand,#3182f6);box-shadow:var(--rp-glow)}.rp2Row:hover{transform:translateY(-1px)}.rp2Submit:hover{box-shadow:0 0 0 1px var(--ab12-action,#1d4ed8),0 8px 22px color-mix(in srgb,var(--ab12-action,#1d4ed8) 32%,transparent)}.rp2DelBtn:hover{background:var(--ab12-warn-bg,#fff7ed)}.rp2Chip,.rp2FoundItem,.rp2Step,.rp2Ghost,.rp2Mini,.rp2Submit,.rp2AddJump,.rp2More>summary,.rp2SchedAdd>summary{transition:border-color var(--ab12-dur-fast,120ms) var(--rp-ease),box-shadow var(--ab12-dur,180ms) var(--rp-ease),transform var(--ab12-dur-fast,120ms) var(--rp-ease),background var(--ab12-dur,180ms) var(--rp-ease)}}
@media (hover:hover) and (pointer:fine){.rp2Lit::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;background:radial-gradient(300px circle at var(--sx,50%) var(--sy,-30%),var(--rp-neon-a),var(--rp-neon-b) 38%,transparent 68%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);opacity:0;transition:opacity var(--ab12-dur-slow,320ms) var(--rp-ease);pointer-events:none;z-index:1}.rp2Lit:hover::after{opacity:1}}
@keyframes rp2In{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes rp2Drop{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}
@keyframes rp2Draw{to{stroke-dashoffset:0}}
@keyframes rp2Bump{0%{transform:scale(1)}40%{transform:scale(1.012)}100%{transform:scale(1)}}
@keyframes rp2Glow{0%,100%{box-shadow:none}35%{border-color:var(--ab12-brand,#3182f6);box-shadow:var(--rp-glow)}}
@keyframes rp2Ping{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--ab12-brand,#3182f6) 45%,transparent)}100%{box-shadow:0 0 0 10px transparent}}
@keyframes rp2Sweep{from{background-size:0% 58%}to{background-size:100% 58%}}
@keyframes rp2Float{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes rp2Fill{from{transform:scaleX(0)}}
@keyframes rp2DeltaIn{0%{opacity:0;transform:translateY(6px)}12%{opacity:1;transform:none}80%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-4px)}}
@keyframes rp2Beam{0%{opacity:0;--rp-a:0deg}12%{opacity:1}82%{opacity:1}100%{opacity:0;--rp-a:360deg}}
@keyframes rp2Shine{to{transform:translateX(100%)}}
@keyframes rp2DotIn{from{opacity:0;scale:.2}to{opacity:1;scale:1}}
@keyframes rp2Rise{from{scale:1 0}to{scale:1 1}}
@keyframes rp2Pop{from{opacity:0;translate:0 4px}to{opacity:1;translate:0 0}}
@keyframes rp2Twinkle{0%,100%{rotate:0deg;scale:1}50%{rotate:90deg;scale:.82}}
@media (max-width:759px){.rp2ChipRow{flex-wrap:nowrap;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x proximity;scrollbar-width:none;margin:-7px -16px;padding:7px 16px;-webkit-mask-image:linear-gradient(90deg,transparent,#000 12px,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,transparent,#000 12px,#000 calc(100% - 28px),transparent)}.rp2ChipRow::-webkit-scrollbar{display:none}.rp2Chip{flex:none;scroll-snap-align:start}}
@media (min-width:760px){.rp2Hero{padding:12px 20px 20px}.rp2Stats dd b{font-size:24px}.rp2Fields{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,.8fr)}.rp2FieldName{grid-column:auto}.rp2FoundItem{grid-template-columns:1fr auto auto}.rp2FoundItem form{grid-column:auto}.rp2Mini{width:auto}}
@media (min-width:960px){.rp2Grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);grid-template-areas:"found list" "add list";gap:0 16px;align-items:start}.rp2Grid>.rp2Found{grid-area:found}.rp2Grid>.rp2List{grid-area:list}.rp2Grid>.rp2Add{grid-area:add;position:sticky;top:12px}.rp2Fields{grid-template-columns:1fr 1fr}.rp2FieldName{grid-column:1/-1}.rp2FoundItem{grid-template-columns:1fr auto}.rp2FoundItem form{grid-column:1/-1}.rp2Mini{width:100%}.rp2AddJump{display:none}}
@media (prefers-reduced-motion:no-preference){.rp2{interpolate-size:allow-keywords}@supports selector(::details-content){.rp2 :is(.rp2Fold,.rp2More,.rp2Sched,.rp2SchedAdd)::details-content{height:0;overflow:hidden;opacity:0;transition:height var(--ab12-dur-slow,320ms) var(--rp-ease),opacity var(--ab12-dur,180ms) var(--rp-ease),content-visibility var(--ab12-dur-slow,320ms) allow-discrete}.rp2 :is(.rp2Fold,.rp2More,.rp2Sched,.rp2SchedAdd)[open]::details-content{height:auto;opacity:1}}}
@media (prefers-reduced-motion:reduce){.rp2 *,.rp2 *::before,.rp2 *::after{animation:none!important;transition:none!important}.rp2Js .rp2Delta{opacity:1}.rp2Orb{transform:none!important}.rp2Js .rp2Bar i{transform:scaleX(var(--p,0))}.rp2Hero::before{opacity:0!important}}
html[data-ab-hide-amounts] .rp2 number-flow{filter:blur(10px)}html[data-ab-hide-amounts] .rp2Bar i{animation:none;transition:none}
@media (max-width:359px){.rp2Stats{grid-template-columns:1fr}}
.rp2Fine.is-warn{color:var(--rp-warn);font-weight:500}
.rp2Preview.is-dup{background:var(--ab12-warn-bg,#fff7ed);color:var(--ab12-text,#191f28)}
.rp2PreviewNote{display:block;margin-top:6px;color:var(--rp-warn);font-size:13px;font-weight:600;line-height:1.5}
.rp2Preview.is-bad{background:var(--ab12-warn-bg,#fff7ed);color:var(--ab12-warn-text,#9a3412)}
.rp2Check{display:flex;align-items:flex-start;gap:10px;min-height:44px;padding:10px 12px;border:1px solid var(--ab12-line,#e9ebee);border-radius:14px;cursor:pointer}
.rp2Check input[type=checkbox]{width:20px!important;height:20px!important;min-height:0!important;margin:1px 0 0;flex:none;accent-color:var(--ab12-action,#1d4ed8)}
.rp2Check span{display:grid;gap:2px;font-size:14px;font-weight:600;line-height:1.4}
.rp2Check small{font-size:12px;font-weight:400;color:var(--ab12-muted,#5f6b7a)}
body.abV22812Shell main.rp2 a.rp2FindBtn{background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-action,#1d4ed8);border:1px solid transparent;text-decoration:none}
[data-ab-resolved-theme="dark"] body.abV22812Shell main.rp2 a.rp2FindBtn{color:var(--ab12-accent,#93c5fd)}
.rp2SchedBody>.rp2Feedback{margin:0 0 12px}
.rp2ToastNote{display:block;margin-top:4px;font-size:13px;font-weight:400;line-height:1.5}
.rp2 button,.rp2 summary,.rp2 a,.rp2 select,.rp2 label,.rp2Rail{touch-action:manipulation}`;
}

// 화면 스크립트: 자주 쓰는 항목 단추·미리 보기 문장·지출자/수입자 말·숫자 올라가기·흐름 막대 말풍선·방금 추가한 줄 표시.
// 스크립트가 없어도 화면과 저장은 그대로 된다(단추 줄은 hidden 으로 시작하고 스크립트가 연다).
function recurringScreenScriptV229149() {
  // 금액 읽기는 서버(parseBudgetFormAmount — 앞뒤 빈칸만 떼고 정수·쉼표·₩·원, 그다음 한국어 단위)와 같은 값이 나오는 모양만 바로 읽는다(숫자 사이 빈칸을 지우지 않는다 —
  // ‘18 0000’ 을 18만으로 보여 주고 서버는 거절하던 어긋남, V149 Codex 검토). ‘18만’·‘18만 5천’·‘18만5000’·‘18만5’(= 18만 5천 — 서버와 같다. ‘18만5원’ 은 서버가
  // 180,005 로 읽어 여기서는 읽지 않는다)·‘5천’ 은 서버와 같은 값을 보인다. 저장 전에 막는 것은 서버가 틀림없이 거절하는 것뿐이다 — 0원, 20억원을 넘는 수(저장 처리의
  // MAX_TRANSACTION_AMOUNT), 숫자 모양이 아니면서 단위 글자(십·백·천·만·억)도 없는 글. 단위 글자가 든 나머지(두만원·1억·18.5만 …)는 저장할 때 서버가 읽는다는
  // 중립 안내만 한다 — 예전에는 서버가 받는 ‘두만원’·‘다섯만원’ 을 막고, 20억원을 넘는 수를 저장될 값처럼 보였다(V149 Codex 재검토). 이 규칙은 check-won.mjs 가
  // 서버 함수와 수만 개의 글로 대조한다(화면이 값을 보이면 서버도 같은 값을 받고, 화면이 막으면 서버도 거절한다).
  // 움직임 줄이기는 그때그때 다시 묻는다(화면을 연 뒤 바꿔도 따른다). 금액 가리기가 켜져 있으면 숫자 굴림(number-flow — 그림자 DOM 이라 가리기가 감싸지 못한다)을
  // 하지 않고, 스크립트가 띄우는 글(흐름 막대 이름표·같은 이름 알림)의 금액도 가린다.
  return `<script>(function(){try{
var root=document.querySelector('.rp2');if(!root)return;root.classList.add('rp2Js');
function mq(q){return !!(window.matchMedia&&window.matchMedia(q).matches);}
function still(){return mq('(prefers-reduced-motion: reduce)');}
var fine=mq('(hover: hover) and (pointer: fine)');
function masked(){return document.documentElement.hasAttribute('data-ab-hide-amounts');}
function hideWon(t){t=String(t==null?'':t);return masked()?t.replace(/[+−-]?\\d[\\d,]*원/g,'•••원'):t;}
var MAXW=2000000000;
function won(v){v=String(v==null?'':v).trim();var m=v.match(/^(?:[₩￦]\\s*)?(\\d+|\\d{1,3}(?:,\\d{3})+)\\s*원?$/);if(m)return Number(m[1].replace(/,/g,''));m=v.match(/^(\\d+)\\s*만(?:\\s*([1-9])\\s*천|\\s*(\\d{4}))?\\s*원?$/);if(m)return Number(m[1])*10000+(m[2]?Number(m[2])*1000:m[3]?Number(m[3]):0);m=v.match(/^(\\d+)만 ?(\\d)$/);if(m)return Number(m[1])*10000+Number(m[2])*1000;m=v.match(/^([1-9])\\s*천\\s*원?$/);if(m)return Number(m[1])*1000;return NaN;}
function judge(v){var raw=String(v==null?'':v).trim(),n=won(raw),ok=n>0&&n<=MAXW&&Math.floor(n)===n,bad=Boolean(raw)&&!ok&&(n===n||!/[십백천만억]/.test(raw));return {raw:raw,n:n,ok:ok,bad:bad,why:n===0?'금액은 1원 이상으로 넣어 주세요.':n>MAXW?'금액은 20억원까지 넣을 수 있어요.':'금액은 숫자로 넣어 주세요. 예: 180000 또는 18만'};}
function money(n){return Number(n).toLocaleString('ko-KR');}
function dayLabel(v){return String(v)==='31'?'말일':String(v)+'일';}
var LISTS={income:'rp2IncomeCategoryList',expense:'reserveCategoryList'};
function nameKey(v){return String(v||'').toLowerCase().replace(/\\s+/g,'');}
function sameName(k){var hit=null;if(!k)return null;[].forEach.call(root.querySelectorAll('.rp2Item[data-rp2-key]'),function(li){if(!hit&&li.getAttribute('data-rp2-key')===k)hit=li;});return hit;}
[].forEach.call(root.querySelectorAll('[data-rp2-form]'),function(f){
var out=f.querySelector('[data-rp2-preview]'),chips=f.querySelector('[data-rp2-chips]'),last='',was='',adding=!f.elements.id;
if(chips)chips.hidden=false;
function kind(){var r=f.querySelector('input[name="type"]:checked');return r&&r.value==='income'?'income':'expense';}
function sync(){var k=kind(),memo=f.elements.memo,amountEl=f.elements.amount,name=(memo&&memo.value||'').trim(),j=judge(amountEl&&amountEl.value),raw=j.raw,n=j.n,ok=j.ok,bad=j.bad,why=j.why,d=f.elements.day_of_month?f.elements.day_of_month.value:'1';
[].forEach.call(f.querySelectorAll('[data-rp2-person]'),function(el){el.textContent=k==='income'?'수입자':'지출자';});
var c=f.elements.category;if(c){c.placeholder=k==='income'?'비워 두면 ‘기타수입’':'비워 두면 ‘기타’';c.setAttribute('list',LISTS[k]);if(was&&was!==k&&f.dataset.chipCategory&&c.value===f.dataset.chipCategory){c.value='';delete f.dataset.chipCategory;}}
was=k;
var u=f.elements.user_id;if(u&&u.options&&u.options[0]&&!u.options[0].value)u.options[0].text=(k==='income'?'수입자':'지출자')+' 선택';
if(memo)memo.setCustomValidity(memo.value&&!name?'이름을 넣어 주세요.':'');
if(amountEl)amountEl.setCustomValidity(bad?why:'');
if(!out)return;
var text=name&&ok?'매달 '+dayLabel(d)+'에 ‘'+name+'’ '+money(n)+'원을 '+(k==='income'?'수입으로':'지출로')+' 기록해요.':bad?why:raw&&!ok?'금액 ‘'+raw+'’ · 저장할 때 숫자로 읽어 확인해요. 180000·18만처럼 넣으면 여기서 바로 보여 드려요.':'이름과 금액을 넣으면 어떻게 기록되는지 여기에 보여 드려요.';
var dup=adding?sameName(nameKey(name)):null,note=dup?(dup.getAttribute('data-rp2-state')==='off'?'같은 이름의 꺼 둔 항목이 있어요. 새로 넣는 대신 목록에서 그 항목을 눌러 다시 켤 수 있어요.':'같은 이름의 항목이 이미 있어요('+hideWon(dup.getAttribute('data-rp2-sum')||'')+'). 같은 돈이면 새로 넣지 말고 목록에서 그 항목을 고쳐 주세요.'):'';
if(text+note!==last){out.textContent=text;if(note){var sm=document.createElement('small');sm.className='rp2PreviewNote';sm.textContent=note;out.appendChild(sm);}out.classList.toggle('is-ready',Boolean(name&&ok)&&!note);out.classList.toggle('is-bad',bad);out.classList.toggle('is-dup',Boolean(note));if(!still()&&last){out.classList.remove('is-bump');void out.offsetWidth;out.classList.add('is-bump');}last=text+note;}}
if(chips)chips.addEventListener('click',function(e){var b=e.target.closest('[data-rp2-preset]');if(!b)return;
f.elements.memo.value=b.getAttribute('data-memo');var r=f.querySelector('input[name="type"][value="'+b.getAttribute('data-type')+'"]');if(r)r.checked=true;
var cat=b.getAttribute('data-category')||'';if(f.elements.category){f.elements.category.value=cat;if(cat)f.dataset.chipCategory=cat;else delete f.dataset.chipCategory;}
was=kind();
[].forEach.call(chips.querySelectorAll('[data-rp2-preset]'),function(x){x.setAttribute('aria-pressed',x===b?'true':'false');});
if(b.scrollIntoView&&b.parentNode&&b.parentNode.scrollWidth>b.parentNode.clientWidth){try{b.scrollIntoView({behavior:still()?'auto':'smooth',block:'nearest',inline:'center'});}catch(_){}}
sync();if(f.elements.amount){f.elements.amount.focus({preventScroll:true});}});
var catEl=f.elements.category;if(catEl)catEl.addEventListener('input',function(){delete f.dataset.chipCategory;});
var amount=f.elements.amount;if(amount)amount.addEventListener('blur',function(){var j=judge(amount.value);if(j.ok&&amount.value!==money(j.n)){amount.value=money(j.n);sync();}});
f.addEventListener('input',sync);f.addEventListener('change',sync);sync();});
var hero=root.querySelector('[data-rp2-hero]');
if(hero&&fine){var deco=hero.querySelectorAll('.rp2Orb'),depth=[22,-14];hero.addEventListener('pointermove',function(e){if(still())return;var r=hero.getBoundingClientRect();var x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;[].forEach.call(deco,function(o,i){var s=depth[i]||12;o.style.setProperty('--mx',(x*s).toFixed(1)+'px');o.style.setProperty('--my',(y*s).toFixed(1)+'px');});});hero.addEventListener('pointerleave',function(){[].forEach.call(deco,function(o){o.style.setProperty('--mx','0px');o.style.setProperty('--my','0px');});hero.style.removeProperty('--sx');hero.style.removeProperty('--sy');});}
if(fine){root.addEventListener('pointermove',function(e){if(still())return;var c=e.target&&e.target.closest&&e.target.closest('.rp2Lit');if(!c)return;var r=c.getBoundingClientRect();c.style.setProperty('--sx',Math.round(e.clientX-r.left)+'px');c.style.setProperty('--sy',Math.round(e.clientY-r.top)+'px');},{passive:true});}
var bar=root.querySelector('.rp2Bar i[data-rp2-prev]'),barTo=bar?bar.style.getPropertyValue('--p'):'';
if(bar&&!still()&&!masked()){bar.style.transition='none';bar.style.setProperty('--p',bar.getAttribute('data-rp2-prev'));void bar.offsetWidth;bar.style.transition='';}
function changed(){if(bar){if(masked())bar.style.transition='none';requestAnimationFrame(function(){bar.style.setProperty('--p',barTo);});}if(still()||masked())return;[].forEach.call(root.querySelectorAll('.rp2Delta'),function(d){d.classList.add('is-on');});
if(window.abSetNumber)[].forEach.call(root.querySelectorAll('.rp2Stats [data-rp2-prev]'),function(el){var to=Number(el.getAttribute('data-ab-num')),from=Number(el.getAttribute('data-rp2-prev'));if(!isFinite(to)||!isFinite(from)||to===from)return;el.setAttribute('data-ab-num',String(from));window.abSetNumber(el,to);});}
var stats=root.querySelector('.rp2Stats');if(stats&&(bar||stats.querySelector('[data-rp2-prev],.rp2Delta'))){if(window.IntersectionObserver){var seen=new IntersectionObserver(function(list){if(list.some(function(x){return x.isIntersecting;})){seen.disconnect();setTimeout(changed,180);}},{threshold:.6});seen.observe(stats);}else changed();}
var rail=root.querySelector('[data-rp2-rail]'),tip=rail&&rail.querySelector('[data-rp2-tip]'),hot=null,armed=null,ptype='mouse';
function nearest(e){var best=null,dist=1e9;[].forEach.call(rail.querySelectorAll('.rp2Dot'),function(d){var r=d.getBoundingClientRect(),dx=r.left+r.width/2-e.clientX,dy=r.top+r.height/2-e.clientY,dd=Math.sqrt(dx*dx+dy*dy);if(dd<dist){dist=dd;best=d;}});return dist<=24?best:null;}
function showTip(dot){if(!tip)return;if(hot&&hot!==dot)hot.classList.remove('is-hot');hot=dot;dot.classList.add('is-hot');tip.textContent=hideWon(dot.getAttribute('data-tip'));tip.hidden=false;var rr=rail.getBoundingClientRect(),dr=dot.getBoundingClientRect(),w=tip.offsetWidth;var x=dr.left+dr.width/2-rr.left;x=Math.max(w/2,Math.min(rr.width-w/2,x));tip.style.left=x+'px';tip.style.bottom=(rr.bottom-dr.top+6)+'px';}
function hideTip(){if(tip)tip.hidden=true;if(hot){hot.classList.remove('is-hot');hot=null;}armed=null;}
function goRow(id){var row=document.getElementById(id);if(!row)return;row.scrollIntoView({behavior:still()?'auto':'smooth',block:'center'});row.classList.remove('is-jump');void row.offsetWidth;row.classList.add('is-jump');setTimeout(function(){row.classList.remove('is-jump');},1900);}
if(rail){document.addEventListener('pointerdown',function(e){ptype=e.pointerType||'mouse';if(!rail.contains(e.target))hideTip();},true);
rail.addEventListener('pointermove',function(e){if(e.pointerType!=='mouse')return;var d=nearest(e);if(d)showTip(d);else hideTip();});
rail.addEventListener('pointerleave',function(e){if(e.pointerType==='mouse')hideTip();});
rail.addEventListener('click',function(e){var d=nearest(e);if(!d){hideTip();return;}if(ptype==='mouse'||armed===d){var id=d.getAttribute('data-rp2-target');hideTip();goRow(id);return;}showTip(d);armed=d;});}
var house=root.querySelector('[data-rp2-house]');if(house){var hb=house.querySelector('button');if(hb)hb.hidden=true;house.addEventListener('change',function(){house.submit();});}
var jump=root.querySelector('[data-rp2-addjump]');if(jump)jump.addEventListener('click',function(e){var card=document.getElementById('add-recurring');if(!card)return;e.preventDefault();card.scrollIntoView({behavior:still()?'auto':'smooth',block:'start'});var m=card.querySelector('input[name="memo"]');if(m)setTimeout(function(){m.focus({preventScroll:true});},still()?0:450);});
var sched=root.querySelector('[data-rp2-sched-result]');if(sched&&!location.hash)setTimeout(function(){sched.scrollIntoView({behavior:still()?'auto':'smooth',block:'center'});},60);
var q=new URLSearchParams(location.search);if(q.has('added')){var row=document.querySelector('.rp2Item.is-new');if(row&&!location.hash)row.scrollIntoView({block:'center'});q.delete('added');try{history.replaceState(null,'',location.pathname+(q.toString()?'?'+q.toString():'')+location.hash);}catch(_){}}
}catch(_){}})();</script>`;
}

// 결과 안내는 .rp2Feedback 로 감싼다 — 공용 스크립트(legacy-ui-runtime 의 결과 옮기기)는 main 바로 아래의 .ok·.error 만 찾아, 보낸 폼과 같은 주소의 폼이
// 하나뿐이면 그 안으로 옮긴다. 이 화면에서는 그 폼이 닫힌 일정 추가 칸이거나 남은 다른 후보의 폼이라 결과가 숨거나 엉뚱한 곳에 붙었다(V149 Codex 검토).
// 일정 칸의 결과(sched)는 펼친 일정 칸 맨 위에 두고, 스크립트가 그 자리로 데려간다(일정 처리기의 복귀 주소는 그대로라 #schedule 이 없다).
function recurringFeedbackV229149({ code = "", isError = false, addedRule = null, sched = false } = {}) {
  if (!code) return "";
  const wrap = (inner) => `<div class="rp2Feedback"${sched ? " data-rp2-sched-result" : ""}>${inner}</div>`;
  // 일정 고치기의 금액·이름 거절은 처리기가 저장 함수의 문장을 그대로 돌려보낸다. formatMessage 는 주소에 실린 자유 문장을 일반 안내(‘요청을 처리하지 못했습니다 …’)로
  // 닫으므로, 이 문장 하나만 정해 둔 안내로 바꾼다(주소의 글을 그대로 싣지 않는다 — 같은 글일 때만, V149 Codex 재검토).
  const scheduleInputMessage = code === "이름과 금액을 입력해주세요." ? "일정 이름과 금액(1원부터 20억원까지)을 넣어 주세요." : "";
  if (isError) return wrap(`<div class="error" role="status">${scheduleInputMessage || budgetPlanMessage(code) || formatMessage(code)}</div>`);
  // 다른 참여자 이름의 같은 기록이 있으면(recurring_saved_other_recorded) ‘추가했어요’ 아래에 그 안내를 함께 둔다 — 추가 결과 한 줄로 바꾸면 이 경고가 사라졌다.
  const base = budgetPlanMessage(code) || formatMessage(code);
  const note = code === "recurring_saved_other_recorded" ? `<small class="rp2ToastNote">${escapeHtml(String(base).replace(/^정기 항목을 저장했어요\.\s*/, ""))}</small>` : "";
  const text = addedRule ? `추가했어요 · <b>${escapeHtml(addedRule.memo || addedRule.category || "정기 항목")}</b> 매달 ${escapeHtml(recurringDayLabelV229149(addedRule.day_of_month))} ${addedRule.type === "income" ? "+" : ""}${numberWithCommas(addedRule.amount)}원${note}` : base;
  return wrap(`<div class="ok rp2Toast" role="status"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg><span>${text}</span></div>`);
}

async function handleReservePlansPage(request, env, url) {
  const scoped = await getScopedHouseholdsForPage(request, env);
  if (scoped.scope === "none") return redirectResponse("/my");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const households = scoped.households;
  const requestedHouseholdId = String(url.searchParams.get("household_id") || "").trim();
  const selected = selectRequestedScopedHousehold(households, requestedHouseholdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  const householdId = selected?.id || "";
  // V22.9.79 V78 S-2: ‘반영 완료’는 홈·예산 알림과 같은 판정(그 달 표식 또는 그 달 기록)이다. 그 달 반영 표식이 달린 기록만
  // 아래 묶음과 같은 때 읽는다(+1, 직렬 깊이 그대로). 못 읽으면 예전처럼 표식(last_applied_month)만으로 센다.
  const markerRowsPromise = fetchRecurringMarkerRows(env, householdId, month).catch(() => null);
  const canManage = scoped.scope === "admin" || scoped.adminOk || ["owner", "admin"].includes(String(selected?.role || "").toLowerCase());
  // V22.9.149: 지난 기록에서 찾은 반복 지출 후보(스마트 도구와 같은 판정 detectRecurringCandidates). 확정 경로(/my/recurring/from-candidate)는 넣는 사람 자신의
  // 역할(소유자·관리자)을 보므로 그런 사용자가 이번 달을 볼 때만 칸을 둔다 — 관리자 세션이 함께 있는 구성원에게 보이면 누르는 순간 막혔다(V149 Codex 검토).
  // 최근 3개월 지출(최대 6000줄)은 ‘지난 기록에서 찾아보기’ 를 누른 때(find=1)만 읽는다 — 화면을 열 때마다 읽고 판정하지 않는다(요청당 CPU·조회 수).
  // 읽을 때는 아래 다섯 조회와 함께 던진다(직렬 깊이 그대로). 못 읽으면 다시 찾게 둔다.
  const canFind = Boolean(scoped.userId) && ["owner", "admin"].includes(String(selected?.role || "").toLowerCase()) && month === currentMonthKst();
  const findAsked = canFind && url.searchParams.get("find") === "1";
  const candidateRowsPromise = findAsked ? fetchAdminRowsRange(env, { householdId, start: `${addMonthsYm(month, -2)}-01`, end: nextMonthStart(month), type: "expense", limit: 6000, complete: false }).catch(() => null) : Promise.resolve(null);
  const feedbackCode = String(url.searchParams.get("err") || url.searchParams.get("msg") || "");
  // V22.8.79-1: 고정지출(accountbook_recurring)은 홈에서 진입점을 잃었다. 여기로 합친다.
  // 라우트(/admin/recurring/*)와 반영 RPC 는 그대로 두고 화면만 옮긴다.
  // V22.9.16: 다섯 조회가 서로 필요 없다. 한 번에 던진다.
  const [customCategoryRows, paymentAssetRows, plans, recurringRows, householdMemberRows] = await Promise.all([
    fetchCustomCategories(env, householdId),
    fetchPaymentAssets(env, householdId),
    fetchReservePlans(env, householdId),
    // V22.9.79 D-25: 고정 항목 목록을 못 읽으면 null 이다. 예전에는 빈 목록으로 읽어 ‘등록된 항목 없음’이 나와, 이미 있는 항목을
    // 다시 추가하게 했다(같은 항목 규칙이 둘이면 다달이 두 번 기록된다).
    fetchRecurringStrict(env, householdId).catch(() => null),
    fetchHouseholdMembers(env, householdId),
  ]);
  // V22.9.37 감사 SIM-5: 고정지출의 지출자 후보는 자동 반영이 실제로 반영하는 참여자(소유자·관리자·구성원)만이다.
  // V22.9.149: 판정은 예약 실행과 같은 spenderEligibleAsJob 이다 — 참여자 읽기는 저장된 역할이 비면 화면용으로 ‘구성원’ 이라 적지만 예약 실행은
  // 그 사람의 규칙을 건너뛴다. 보정한 역할로 고르면 그 사람이 후보·기본값이 되고 상태는 ‘예정’ 인데 기록은 생기지 않았다(V149 Codex 재검토).
  const recurringMembers = householdMemberRows.filter((member) => spenderEligibleAsJob(householdMemberRows, member.user_id));
  const recurringUnavailable = recurringRows === null;
  const recurring = safeArray(recurringRows);
  const recurringExpense = recurring.filter((r) => r.type !== "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const recurringIncome = recurring.filter((r) => r.type === "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const appliedMarkers = recurringMarkerSet(safeArray(await markerRowsPromise));
  const appliedThisMonth = (rule) => recurringRuleAppliedInMonth(rule, month, appliedMarkers);
  const recurringApplied = recurring.filter(appliedThisMonth).length;
  const dashboard = reserveDashboard(plans);
  // V22.9.76 감사 D-23: "이번 달 나갈 정기지출"은 보고 있는 달에 돌아오는 항목으로 센다. 오늘 기준 '다음 납부일'로 거르면
  // 12월을 봐도 10·11월 날짜만 나와 0원이었고, 이번 달도 납부일이 지난 항목은 빠졌다.
  const monthDue = safeArray(plans)
    .map((plan) => ({ plan, due_date: reserveDueDateInMonth(plan, month) }))
    .filter((st) => st.due_date)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const monthDueExpense = monthDue.filter((st) => String(st.plan?.type || "expense") !== "income").reduce((a, st) => a + Number(st.plan?.amount || 0), 0);
  const monthDueIncome = monthDue.filter((st) => String(st.plan?.type || "expense") === "income").reduce((a, st) => a + Number(st.plan?.amount || 0), 0);
  const monthDueTotal = monthDueExpense;
  const monthDueNet = monthDueIncome - monthDueExpense;
  // V22.9.76: "이번 달 나갈 정기지출" 아래 건수·이름에는 지출 항목만 쓴다(수당이 나갈 돈으로 적혔다).
  const monthDueOut = monthDue.filter((st) => !isIncomeReservePlan(st.plan));
  const householdOptions = households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}"${h.id === householdId ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name)}</option>`).join("");
  const categoryOptions = mergedOptions(DEFAULT_CATEGORIES, customCategoryRows.map((c) => c.name)).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  const paymentOptions = mergedOptions(DEFAULT_PAYMENTS, paymentAssetRows.map((p) => p.name)).map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("");
  // V22.9.89 U-07(V2, 사용자 결정 D-9 2026-10-29: 정기 수입·지출 = 매월 고정적으로 나가거나 들어오는 돈의 기록): 위 요약은 매달 자동 기록부터
  // 센다 — 홈 정기 카드와 같은 기준(꺼지지 않았고 금액이 있는 규칙, 반영 판정은 위 appliedThisMonth). 납부·입금 일정의 수치(이번 달 납부 일정·
  // 월 준비 권장액·준비 알림)는 그 칸 안으로 옮기고, 칸 순서는 ‘매달 자동 기록’ → ‘다가오는 납부·입금’ → 추가 폼이다. 예전 요약은 납부·입금
  // 일정만 세서 매달 나가는 월세가 있어도 "등록 항목 1개 · 이번 달 나갈 항목 없음"이었다.
  // 고정 항목 목록을 못 읽으면(D-25) 세 칸 모두 ‘확인 불가’다 — 첫 칸도 ‘매달 0’이라 하지 않는다(독립 검토).
  const ruleUsable = (r) => !!r && !(r.is_active === false || String(r.is_active) === "false") && Number(r.amount || 0) > 0;
  const rulesOn = recurring.filter(ruleUsable);
  const rulesOut = rulesOn.filter((r) => r.type !== "income");
  const rulesOutTotal = rulesOut.reduce((a, r) => a + Number(r.amount || 0), 0);
  const rulesInTotal = rulesOn.filter((r) => r.type === "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const rulesWaiting = rulesOut.filter((r) => !appliedThisMonth(r));
  const waitingLabel = month === currentMonthKst() ? "이번 달 아직 안 나감" : `${Number(month.slice(5, 7))}월에 아직 기록 안 됨`;
  const metricNote = (html, color = "#5f6b7a") => `<small style="display:block;color:${color};margin-top:4px">${html}</small>`;
  const scheduleSectionHtml = `<section class="card"><h2>다가오는 납부·입금</h2><section class="metricGrid"><div class="metric"><span>이번 달 납부 일정</span><b>${numberWithCommas(monthDueTotal)}원</b>${monthDueIncome ? `<small style="display:block;color:#059669;margin-top:3px">이번 달 정기수입 +${numberWithCommas(monthDueIncome)}원 · 순액 ${monthDueNet >= 0 ? "+" : "-"}${numberWithCommas(Math.abs(monthDueNet))}원</small>` : ""}${monthDueOut.length ? `<small style="display:block;color:#64748b;margin-top:3px">${numberWithCommas(monthDueOut.length)}건 · ${escapeHtml(monthDueOut.slice(0,2).map((st)=>st.plan?.name||"").filter(Boolean).join(", "))}${monthDueOut.length>2 ? " 외" : ""}</small>` : `<small style="display:block;color:#64748b;margin-top:3px">이번 달 나갈 항목 없음</small>`}</div><div class="metric"><span>월 준비 권장액</span><b>${numberWithCommas(dashboard.monthlyReserveTotal)}원</b>${dashboard.monthlyIncomeTotal ? `<small style="display:block;color:#059669;margin-top:3px">정기수입 월 환산 +${numberWithCommas(dashboard.monthlyIncomeTotal)}원 · 순액 ${dashboard.monthlyNetTotal >= 0 ? "+" : "-"}${numberWithCommas(Math.abs(dashboard.monthlyNetTotal))}원</small>` : ""}</div><div class="metric"><span>준비 알림</span><b>${numberWithCommas(dashboard.upcomingExpense.length)}건</b>${dashboard.upcomingIncome.length ? `<small style="display:block;color:#059669;margin-top:3px">입금 예정 ${numberWithCommas(dashboard.upcomingIncome.length)}건</small>` : ""}</div></section><div>${renderReserveStatusCards(dashboard.statuses, canManage)}</div></section>`;
  // V22.9.118 U-4: ‘매월 반복’ 체크(is_recurring)는 계산에 쓰이지 않고 카드의 ‘매월 반복’ 표시에만 쓰이며, 값이 없으면 반복주기 ‘매월’에서 파생되는
  // 같은 뜻이다(V22.8.79). 반복주기는 ‘매월’인데 체크는 꺼진 채로 보여 상충해 보였다 — 추가·수정 폼에서 체크 칸만 화면에서 숨긴다(.reserveRepeat).
  // 칸은 폼에 그대로 있어 새 항목은 예전처럼 꺼짐으로, 수정은 기존 값 그대로 저장된다(저장 값 변화 없음).
  // V22.9.79 V44 F-6: 예산 화면과 같다 — 구성원·조회 전용에게는 설정 한눈에 탭을 그리지 않고 내비에 역할을 넘긴다.
  // V22.9.149: 화면 순서 = 이름·가계부 고르기 → 한 달 요약(나가는 돈·들어오는 돈·기록 진행·흐름 막대·알림 두 줄) → 지난 기록에서 찾은 항목 → 날짜순 목록
  // → 새 정기 항목(PC 는 왼쪽에 찾은 항목·새 항목, 오른쪽에 목록) → 접힌 납부·입금 일정(연 1회·분기 — 기록 없이 알림만) → 계산표.
  // 상태 이름은 위 appliedThisMonth(홈·예산 알림과 같은 반영 판정)를 쓴다.
  const thisMonth = currentMonthKst();
  const todayDay = Number(formatDate(nowKstDate()).slice(8, 10)) || 1;
  const lastDay = recurringMonthLastDayV229149(month);
  // 지출자 자격은 예약 실행과 같은 판정이다(spenderEligibleAsJob). 참여자 목록이 비었으면(못 읽음) 모른다 — 건너뜀으로 적지 않는다(knownSpenderMembers 와 같은 뜻).
  // 예전에는 이미 거른 후보 목록이 비었는지를 보아, 참여자가 모두 조회 전용이면 모든 규칙이 ‘예정’ 이었다(V149 Codex 재검토).
  const knownMembers = householdMemberRows.length ? householdMemberRows : null;
  const spenderOk = (rule) => !knownMembers || spenderEligibleAsJob(knownMembers, rule.user_id);
  // 지난달 화면: 그달 뒤에 만든 규칙은 그달 몫이 없다 — 요약·흐름 막대에서 빼고 목록에는 ‘그 뒤에 추가’ 로 적는다(그달 기록이 있으면 센다).
  const existedIn = (rule) => { if (month >= thisMonth) return true; const created = recurringCreatedMonthV229149(rule); return !created || created <= month; };
  // 지난달은 지금의 지출자 자격을 묻지 않는다 — 그달에는 기록할 수 있던 사람이 그 뒤에 나갔어도 그달 몫은 ‘기록 안 됨’ 이다(목록의 ‘지출자 확인 필요’ 는
  // 규칙을 고치라는 안내라 그대로 둔다).
  const stateOf = (rule) => recurringRuleStateV229149(rule, { month, thisMonth, todayDay, lastDay, applied: appliedThisMonth(rule), eligible: month < thisMonth || spenderOk(rule), existed: existedIn(rule) });
  const sortedRules = recurring.slice().sort((a, b) => recurringDueDayV229149(a, 31) - recurringDueDayV229149(b, 31) || Number(b.type === "income") - Number(a.type === "income") || String(a.memo || "").localeCompare(String(b.memo || ""), "ko"));
  // 요약·흐름 막대에 세는 규칙: 금액이 있고, 이번 달·다음 달은 켜 둔 규칙(홈 정기 카드와 같은 기준), 지난달은 그달 기록이 있거나(지금 꺼 두었어도 —
  // 그달에는 나간 돈이다) 켜 둔 채 그달에 이미 있던 규칙이다. 예전에는 지금 꺼 둔 규칙을 지난달 요약에서도 빼, 그달 기록이 있는데 ‘기록됨’ 수가 모자랐다.
  const ruleOff = (r) => r?.is_active === false || String(r?.is_active) === "false";
  const countable = (r) => Number(r?.amount || 0) > 0 && (month < thisMonth ? appliedThisMonth(r) || (!ruleOff(r) && existedIn(r)) : !ruleOff(r));
  const railRules = sortedRules.filter(countable);
  const heroOutRules = railRules.filter((r) => r.type !== "income");
  const heroOutTotal = heroOutRules.reduce((a, r) => a + Number(r.amount || 0), 0);
  const heroInTotal = railRules.filter((r) => r.type === "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const offCount = recurring.filter((r) => r.is_active === false || String(r.is_active) === "false").length;
  const laterCount = sortedRules.filter((r) => ruleUsable(r) && !countable(r)).length;
  const paymentNames = mergedOptions(DEFAULT_PAYMENTS, paymentAssetRows.map((p) => p.name));
  // 새 항목의 지출자는 넣는 사람이다(활성 참여자일 때 — /my/settings 의 정기 항목 저장과 같은 규칙). 관리자 화면처럼 넣는 사람이 없으면 고르게 둔다.
  const defaultSpender = scoped.userId && recurringMembers.some((member) => String(member.user_id || "") === String(scoped.userId)) ? scoped.userId : "";
  const candidateRows = await candidateRowsPromise;
  const candidates = candidateRows && !recurringUnavailable ? detectRecurringCandidates(candidateRows, month, recurring).slice(0, 3) : [];
  // ‘방금 추가’ 는 저장 처리기가 돌려보낸 결과(추가 결과 이름·오류 없음)이고 그 규칙이 10분 안에 만들어졌을 때만 믿는다 — 주소의 added 만 바꿔
  // 오래된 줄을 ‘방금 추가’ 로 보이게 하거나 요약 숫자를 굴리지 못한다(V149 Codex 검토). 만든 시각(created_at — 표의 기본값 now(), 늘 있다)이 없거나
  // 앞날이면 믿지 않는다 — 예전에는 시각을 모르면 따랐고 앞날 시각도 ‘10분 안’ 으로 셌다(V149 Codex 재검토). DB 와 Worker 시계가 조금 어긋나도 되게 2분은 둔다.
  const addedId = String(url.searchParams.get("added") || "").trim();
  const addedFromSave = ["recurring_saved", "recurring_saved_other_recorded", "recurring_registered"].includes(String(url.searchParams.get("msg") || "")) && !url.searchParams.get("err");
  const addedCandidate = addedId && addedFromSave ? recurring.find((r) => String(r.id) === addedId) || null : null;
  const addedAgo = Date.now() - Date.parse(String(addedCandidate?.created_at || ""));
  const addedRule = addedCandidate && Number.isFinite(addedAgo) && addedAgo >= -2 * 60 * 1000 && addedAgo <= 10 * 60 * 1000 ? addedCandidate : null;
  // 일정 칸의 일을 하고 돌아왔을 때(결과 reserve_*·그 칸 처리기의 오류 문장)는 결과를 펼친 일정 칸 안에 둔다. 나머지는 화면 위다.
  // 일정 고치기가 금액 0 등으로 막히면 처리기는 저장 함수의 문장(‘이름과 금액을 입력해주세요.’)을 그대로 돌려보낸다 — 그 문장도 일정 칸의 결과다
  // (예전에는 이 문장만 빠져 일정 칸이 접힌 채 화면 위에 떴다, V149 Codex 재검토).
  const scheduleFeedback = /^reserve_/.test(feedbackCode) || /정기 항목|항목을 찾지 못했습니다|이름과 금액을 입력해주세요/.test(feedbackCode);
  const feedbackHtml = recurringFeedbackV229149({ code: feedbackCode, isError: Boolean(url.searchParams.get("err")), addedRule, sched: scheduleFeedback });
  const houseForm = households.length > 1 ? `<form class="rp2HouseForm" method="get" action="/reserve-plans" data-rp2-house><input type="hidden" name="month" value="${escapeHtml(month)}"/><label class="rp2Sr" for="rp2House">가계부</label><select id="rp2House" name="household_id">${householdOptions}</select><button type="submit">보기</button></form>` : "";
  // 머리글은 다른 화면과 같은 공용 V5 머리글이다(html-postprocess 가 .hero 에 abV5PageHeader 를 달고, 설명 문단에 ‘접기’ 를 붙여 그 브라우저에 기억한다).
  // 설명은 두 기능의 이름(매달 자동 기록·납부·입금 일정)과 차이를 한 번에 밝힌다(V22.9.83 이름 그대로).
  const headHtml = `<section class="hero rp2Head"><h1>정기 수입·지출</h1><p>월급·월세처럼 매달 같은 날 같은 돈은 한 번 넣어 두면 그날 기록에 자동으로 들어가요(매달 자동 기록). 보험료·세금처럼 띄엄띄엄 오는 돈은 아래 ‘납부·입금 일정’이 미리 알려 줘요.</p>${houseForm}</section>`;
  const heroHtml = renderRecurringHeroV229149({ month, householdId, thisMonth, unavailable: recurringUnavailable, rulesOn: railRules, rulesOut: heroOutRules, outTotal: heroOutTotal, inTotal: heroInTotal, appliedOf: appliedThisMonth, stateOf, lastDay, todayDay, added: addedRule && railRules.includes(addedRule) ? addedRule : null, offCount, laterCount });
  const foundHtml = canFind ? renderRecurringFoundV229149({ asked: findAsked, failed: findAsked && (candidateRows === null || recurringUnavailable), candidates, householdId, month, tries: Number(url.searchParams.get("retry")) || 0, capped: Array.isArray(candidateRows) && candidateRows.length >= 6000 }) : "";
  const addHtml = canManage ? `<section class="rp2Card rp2Add rp2Lit" id="add-recurring" aria-labelledby="rp2AddTitle"><h2 id="rp2AddTitle">새 정기 항목</h2><p class="rp2Lead">이름·금액·날짜 세 가지면 됩니다. ${recurringUnavailable ? "목록을 불러오지 못했으니 새로고침해 이미 있는 항목인지 먼저 확인해 주세요." : "그날이 되면 그달 기록에 한 번 들어갑니다."}</p>${renderRecurringItemFormV229149({ householdId, month, spenders: recurringMembers, defaultSpender, paymentNames, todayDay: month === thisMonth ? todayDay : 1 })}<datalist id="rp2IncomeCategoryList">${RECURRING_INCOME_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("")}</datalist></section>` : "";
  const listHtml = renderRecurringListV229149({ rules: sortedRules, unavailable: recurringUnavailable, canManage, month, householdId, spenders: recurringMembers, paymentNames, stateOf, addedId: addedRule ? addedId : "", appliedCount: recurringApplied, thisMonth, lastDay, spenderOk });
  const gridHtml = foundHtml || addHtml ? `<div class="rp2Grid">${foundHtml}${listHtml}${addHtml}</div>` : listHtml;
  const scheduleAddHtml = canManage ? `<section class="card"><h2>납부·입금 일정 추가</h2><p class="guideLine"><b>입력 기준</b><br/>매월은 납부일만 입력합니다. 연 1회는 납부월 1개, 반기는 납부월 2개, 분기는 납부월 4개를 선택합니다.</p><form class="formGrid reserveSmartForm" method="post" action="/admin/reserve-plan/create"><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><label>수입·지출${reservePlanTypeRadios("type", "expense")}</label><label>항목명<input name="name" placeholder="예: 재산세, 자동차보험"/></label><label>금액<input name="amount" inputmode="numeric" placeholder="예: 850000"/></label><label class="reserveRepeat"><input type="checkbox" name="is_recurring" value="1"/><span>매월 반복</span></label><label>반복주기<select name="recurrence" class="jsRecurrence"><option value="monthly">매월</option><option value="annual">연 1회</option><option value="semiannual">반기</option><option value="quarterly">분기</option></select></label><label class="dueMonth due1">납부·입금월 1<select name="due_month_1"><option value="">선택</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1}월</option>`).join("")}</select></label><label class="dueMonth due2">납부·입금월 2<select name="due_month_2"><option value="">선택</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1}월</option>`).join("")}</select></label><label class="dueMonth due3">납부·입금월 3<select name="due_month_3"><option value="">선택</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1}월</option>`).join("")}</select></label><label class="dueMonth due4">납부·입금월 4<select name="due_month_4"><option value="">선택</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1}월</option>`).join("")}</select></label><label>납부·입금일<input name="due_day" inputmode="numeric" placeholder="예: 16"/></label><label>분류<input name="category" list="reserveCategoryList" placeholder="예: 보험, 세금/수수료, 용돈수입"/></label><datalist id="reserveCategoryList">${categoryOptions}</datalist><label>결제수단<select name="payment_method"><option value="">결제수단 선택 안 함</option>${paymentOptions}</select></label><label>메모<input name="memo" placeholder="메모"/></label><button type="submit">저장</button></form><p class="tip">예: 재산세는 반기 7월/9월, 자동차보험은 연 1회 만기월, 통신비는 매월 납부일만 입력하면 됩니다.</p><script>document.querySelectorAll(".reserveSmartForm,.reserveEditForm").forEach((form)=>{const sel=form.querySelector(".jsRecurrence");const months=[...form.querySelectorAll(".dueMonth")];function sync(){const v=sel?.value||"monthly";const need=v==="monthly"?0:v==="annual"?1:v==="semiannual"?2:4;months.forEach((el,i)=>{const on=i<need;el.hidden=!on;const s=el.querySelector("select");if(s){s.disabled=!on;if(!on)s.value="";}});}sel&&sel.addEventListener("change",sync);sync();});</script></section>` : `<section class="card"><h2>납부·입금 일정 추가</h2><p class="note">납부·입금 일정 추가·삭제는 가계부 소유자·관리자만 할 수 있습니다.</p></section>`;
  // 납부·입금 일정은 접어 둔다. 접힌 머리에 가장 가까운 일정 한 줄을 보이고(준비 알림 창 안이면 주황 점), 그 칸의 일을 하고 돌아왔을 때만 펼친다
  // (결과 reserve_*·그 칸 처리기의 오류 문장). 추가 칸은 한 번 더 접는다 — 저장 오류(err=reserve_*)로 돌아오면 펼친다.
  // 가장 가까운 일정은 남은 날이 가장 적은 것이다(statuses 는 남은 날 순). 예전에는 준비 알림 창 안의 것을 먼저 골라 더 먼 날을 ‘가까운 일정’ 이라 했다.
  const scheduleNext = dashboard.statuses[0] || null;
  const scheduleNextHtml = scheduleNext ? `<small class="rp2SchedNext${scheduleNext.alert ? " is-alert" : ""}">가까운 일정 · ${escapeHtml(scheduleNext.plan?.name || "일정")} ${escapeHtml(reserveDueLabelV229149(scheduleNext.due_date))}(${Number(scheduleNext.days_left) > 0 ? `${numberWithCommas(scheduleNext.days_left)}일 남음` : "오늘"}) ${isIncomeReservePlan(scheduleNext.plan) ? "+" : "-"}${numberWithCommas(scheduleNext.plan?.amount || 0)}원</small>` : "";
  const scheduleAddFold = canManage ? `<details class="rp2SchedAdd"${url.searchParams.get("err") && /^reserve_/.test(feedbackCode) ? " open" : ""}><summary>납부·입금 일정 추가</summary>${scheduleAddHtml}</details>` : scheduleAddHtml;
  const scheduleHtml = `<details class="rp2Card rp2Sched rp2Lit" id="schedule"${scheduleFeedback ? " open" : ""}><summary><span><b>납부·입금 일정</b><small>연 1회·반기·분기처럼 띄엄띄엄 오는 돈 · 기록은 만들지 않고 날짜가 다가오면 알려만 줘요</small>${scheduleNextHtml}</span><em>${numberWithCommas(plans.length)}건</em></summary><div class="rp2SchedBody">${scheduleFeedback ? feedbackHtml : ""}${scheduleSectionHtml}${scheduleAddFold}</div></details>`;
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>정기 수입·지출</title><style>${moneyPlanTabsCss()}*,*::before,*::after{box-sizing:border-box}body{margin:0;background:#f6f7fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1120px;margin:0 auto;padding:16px}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#b45309));color:#fff;border-radius:28px;padding:22px;margin:12px 0;box-shadow:0 18px 42px rgba(15,23,42,.18)}.hero h1{margin:0;font-size:28px}.hero p{line-height:1.55;opacity:.92}.filters,.formGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-top:12px}.filters select,.filters input,.filters button,.formGrid input,.formGrid select,.formGrid button{height:44px;border:1px solid #d1d5db;border-radius:14px;padding:0 12px;background:#fff;font:inherit}.formGrid label{display:grid;gap:6px;font-size:12px;font-weight:1000;color:#475569}.formGrid label input,.formGrid label select{width:100%}.filters button,.formGrid button{background:#111827;color:#fff;font-weight:1000}.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:18px;margin:12px 0;box-shadow:0 10px 28px rgba(15,23,42,.055)}.metricGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:15px}.metric span{display:block;color:#64748b}.metric b{display:block;font-size:24px;margin-top:4px}.reserveCard{display:grid;grid-template-columns:1fr auto auto;gap:10px;align-items:center;background:#f8fafc;border:1px solid #e5e7eb;border-radius:20px;padding:14px;margin:8px 0}.reserveCard.alert{background:#fff7ed;border-color:#fdba74}.reserveCard b{display:block;font-size:18px}.reserveCard span:not(.reserveEdit *),.reserveAmt small,.note{display:block;color:#5f6b7a;font-size:13px;line-height:1.45}.reserveAmt{text-align:right}.reserveAmt strong{display:block;font-size:18px}.reserveCard button{height:34px;border:0;border-radius:11px;background:#fee2e2;color:#991b1b;font-weight:900;padding:0 12px}.tip,.ok{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:16px;padding:12px;line-height:1.55}.error{background:#fef2f2;border:1px solid #fecaca;color:#991b1b;border-radius:16px;padding:12px;line-height:1.55}.guideLine{background:#fffdf3;border:1px solid #fde68a;color:#854d0e;border-radius:16px;padding:12px;line-height:1.55;margin:10px 0}.suggestBox{margin:8px 0}.suggestBox strong{display:block;font-size:12px;color:#64748b;margin:0 0 4px}.sectionHeadRow{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.sectionHeadRow h2{margin:0}.fixedSum{color:#5f6b7a;font-size:13px;font-weight:500}.reserveKind{font-style:normal;display:inline-flex;align-items:center;border-radius:999px;padding:4px 8px;font-size:11px;font-weight:500;margin-right:4px}.kindExpense{background:#fee2e2;color:#991b1b}.kindIncome{background:#dcfce7;color:#166534}.kindRepeat{background:#eef2ff;color:#3730a3}.amtIncome{color:#059669}.amtExpense{color:#b91c1c}.reserveActions{display:grid;gap:8px;align-content:start}.reserveEdit summary{cursor:pointer;list-style:none;height:34px;display:inline-flex;align-items:center;justify-content:center;border-radius:11px;background:#eef2ff;color:#1e3a8a;font-weight:600;padding:0 12px;font-size:13px}.reserveEdit summary::-webkit-details-marker{display:none}.reserveEdit[open]{grid-column:1/-1;background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:12px;margin-top:4px}.reserveEdit .formGrid{margin-top:10px}.reserveTypeSeg{display:flex;gap:6px}.reserveTypeSeg label{flex:1;margin:0;position:relative}.formGrid .reserveTypeSeg input[type=radio],.reserveTypeSeg input[type=radio]{position:absolute;inset:0;opacity:0;width:100%;height:100%;min-height:0;margin:0;cursor:pointer}.reserveTypeSeg input:focus-visible+span{outline:3px solid #2563eb;outline-offset:2px}.reserveTypeSeg span{display:flex;align-items:center;justify-content:center;height:44px;border-radius:14px;background:#f1f5f9;color:#475467;font-weight:400;cursor:pointer}.reserveTypeSeg input:checked+span{background:#111827;color:#fff}.reserveRepeat{display:none!important}.reserveRepeat input{width:20px!important;height:20px!important;min-height:0!important;flex:none}.fixedAdd{margin-top:12px;border:1px solid var(--line,#e5e7eb);border-radius:14px;padding:0 14px}.fixedAdd>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;gap:6px;font-weight:600;list-style:none}.fixedAdd>summary::-webkit-details-marker{display:none}.fixedAdd>summary::before{content:"+";font-weight:900}.fixedAdd[open]>summary::before{content:"−"}.fixedAdd[open]{padding-bottom:14px}@media(max-width:760px){body{overflow-x:hidden}.wrap{padding:12px 10px 96px}.hero{border-radius:22px;padding:18px}.hero h1{font-size:24px;line-height:1.25}.formGrid,.filters{grid-template-columns:1fr}.formGrid input,.formGrid select,.formGrid button,.filters input,.filters select,.filters button{width:100%;font-size:16px;min-height:46px}.card{border-radius:20px;padding:16px}.metricGrid{grid-template-columns:1fr}.reserveCard{grid-template-columns:1fr}.reserveAmt{text-align:left}.guideLine,.tip{font-size:13px}}${recurringScreenCssV229149()}</style></head><body>${renderUnifiedNav("reserve-plans", { month, householdId, householdName: householdChoiceLabelV229118((households.find((h)=>h.id===householdId)||{}), households) || (households.find((h)=>h.id===householdId)||{}).name, role: String(selected?.role || "") })}<main class="wrap rp2"><script>(function(){try{var m=document.currentScript&&document.currentScript.parentNode;if(!m||!window.sessionStorage||sessionStorage.getItem('rp2:intro'))return;sessionStorage.setItem('rp2:intro','1');m.classList.add('rp2Intro');}catch(_){}})();</script>${renderMoneyPlanTabs("reserve-plans", { month, householdId, canManage })}${scheduleFeedback ? "" : feedbackHtml}${headHtml}${heroHtml}${gridHtml}${scheduleHtml}<section class="card"><h2>비정기 지출·고정비 참고 계산표</h2><p class="note">납부일까지 남은 적립 회차 계산이나 필수 생활비 기반 비상금·구독 해지 점검은 공개 계산표에서 바로 확인할 수 있습니다.</p><p class="abLinkRow"><a href="/sinking-fund-annual-expenses">비정기 지출 적립 계산표</a> · <a href="/emergency-fund-basics">비상금 목표·적립 계산표</a> · <a href="/subscription-cleanup">구독 해지·갱신 계산표</a></p></section></main>${recurringScreenScriptV229149()}</body></html>`);
}

async function handleReservePlanCreate(request, env) {
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const adminOk = await verifyAdminSession(request, env);
  const userId = adminOk ? "" : await verifyUserSession(request, env);
  if (!adminOk) {
    // V22.9.80 T-35: 역할 조회 실패는 ‘권한 없음’이 아니라 ‘확인하지 못함’(household_role_check_failed)이다. 진짜 거절은 코드(manage_required, T-34)로 보낸다 —
    // 이 화면의 formatMessage 는 코드만 안내로 바꾸고 자유 문장은 ‘입력값을 확인한 뒤 다시 시도해 주세요’로 닫았다.
    const { role, failed } = await readHouseholdRoleOrFailure(env, userId, householdId, { path: "/admin/reserve-plan/create" });
    if (failed) return redirectResponse(`/reserve-plans?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}&err=household_role_check_failed`);
    if (!["owner", "admin"].includes(role)) return redirectResponse(`/reserve-plans?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}&err=manage_required`);
  }
  const recurrence = String(form.get("recurrence") || "monthly");
  // V22.9.37 감사 N10: 선택값을 숫자로 바꾸지 않고 그대로 넘겨 저장 함수가 1~12 를 검증한다(틀린 값을 조용히 버리지 않는다).
  let dueMonths = [form.get("due_month_1"), form.get("due_month_2"), form.get("due_month_3"), form.get("due_month_4")].map((v) => String(v ?? "").trim()).filter(Boolean);
  if (recurrence === "monthly") dueMonths = Array.from({length:12},(_,i)=>i+1);
  try {
    await addReservePlan(env, householdId, {
      name: form.get("name"),
      amount: parseSingleAmountFieldV229122(form.get("amount") || "0"),
      type: String(form.get("type") || "expense"),
      is_recurring: form.get("is_recurring") === "1",
      recurrence,
      due_months: dueMonths,
      due_day: form.get("due_day") || 1,
      // V22.9.76: 비운 분류는 저장 함수가 구분(수입·지출)에 맞춰 채운다. 여기서 "세금/수수료"를 넣으면 수입 항목도 그 분류가 됐다.
      category: form.get("category") || "",
      payment_method: form.get("payment_method") || "",
      alert_days: [90, 60, 30],
      memo: form.get("memo") || "",
    });
    return redirectResponse(`/reserve-plans?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}&msg=reserve_saved`);
  } catch (err) {
    // 검증·중복 이름 거절은 코드 그대로 돌려보내 화면이 이유를 말하게 한다. 그 밖의 실패는 예전 문구다.
    const code = safeError(err);
    return redirectResponse(`/reserve-plans?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}&err=${encodeURIComponent(/^reserve_[a-z_]+$/.test(code) ? code : "정기 항목 저장을 완료하지 못했습니다.")}`);
  }
}

async function handleReservePlanUpdate(request, env) {
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const back = `/reserve-plans?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}`;
  const adminOk = await verifyAdminSession(request, env);
  const userId = adminOk ? "" : await verifyUserSession(request, env);
  if (!adminOk) {
    // V22.9.80 T-35·T-34: 생성과 같다.
    const { role, failed } = await readHouseholdRoleOrFailure(env, userId, householdId, { path: "/admin/reserve-plan/update" });
    if (failed) return redirectResponse(`${back}&err=household_role_check_failed`);
    if (!["owner", "admin"].includes(role)) return redirectResponse(`${back}&err=manage_required`);
  }
  const id = String(form.get("id") || "").trim();
  if (!id) return redirectResponse(`${back}&err=${encodeURIComponent("수정할 항목을 찾지 못했습니다.")}`);
  const recurrence = String(form.get("recurrence") || "monthly");
  // V22.9.37 감사 N10: 선택값을 그대로 넘겨 저장 함수가 1~12 를 검증한다.
  let dueMonths = [form.get("due_month_1"), form.get("due_month_2"), form.get("due_month_3"), form.get("due_month_4")].map((v) => String(v ?? "").trim()).filter(Boolean);
  if (recurrence === "monthly") dueMonths = Array.from({ length: 12 }, (_, i) => i + 1);
  try {
    await updateReservePlan(env, householdId, id, {
      name: form.get("name"),
      amount: parseSingleAmountFieldV229122(form.get("amount") || "0"),
      type: String(form.get("type") || "expense"),
      is_recurring: form.get("is_recurring") === "1",
      recurrence,
      due_months: dueMonths,
      due_day: form.get("due_day") || 1,
      category: form.get("category") || "",
      payment_method: form.get("payment_method") || "",
      memo: form.get("memo") || "",
    });
    return redirectResponse(`${back}&msg=reserve_updated`);
  } catch (err) {
    return redirectResponse(`${back}&err=${encodeURIComponent(safeError(err).slice(0, 80) || "정기 항목 수정을 완료하지 못했습니다.")}`);
  }
}

async function handleReservePlanDelete(request, env) {
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const adminOk = await verifyAdminSession(request, env);
  const userId = adminOk ? "" : await verifyUserSession(request, env);
  if (!adminOk) {
    // V22.9.80 T-35·T-34: 생성과 같다.
    const { role, failed } = await readHouseholdRoleOrFailure(env, userId, householdId, { path: "/admin/reserve-plan/delete" });
    if (failed) return redirectResponse(`/reserve-plans?household_id=${encodeURIComponent(householdId)}&err=household_role_check_failed`);
    if (!["owner", "admin"].includes(role)) return redirectResponse(`/reserve-plans?household_id=${encodeURIComponent(householdId)}&err=manage_required`);
  }
  const id = String(form.get("id") || "").trim();
  if (!id) return redirectResponse(`/reserve-plans?household_id=${encodeURIComponent(householdId)}&err=${encodeURIComponent("삭제할 정기 항목을 찾지 못했습니다.")}`);
  try {
    await deleteReservePlan(env, householdId, id);
    return redirectResponse(`/reserve-plans?household_id=${encodeURIComponent(householdId)}&msg=reserve_deleted`);
  } catch (err) {
    rememberOpsEvent({ kind: "reserve_plan_delete_failed", severity: "warn", path: "/admin/reserve-plan/delete", method: "POST", detail: safeError(err) });
    return redirectResponse(`/reserve-plans?household_id=${encodeURIComponent(householdId)}&err=${encodeURIComponent("정기 항목 삭제를 완료하지 못했습니다. 기존 항목은 유지됩니다.")}`);
  }
}
// @build:exports-start
export {
  addReservePlan, deleteReservePlan, fetchReservePlans, handleReservePlanCreate,
  handleReservePlanDelete, handleReservePlanUpdate, handleReservePlansPage, isIncomeReservePlan,
  kakaoReserveAlert, normalizeReservePlanList, reserveDashboard, reserveDueDateInMonth,
  reservePlanStatus, reservePlansKey, updateReservePlan,
};
// @build:exports-end
