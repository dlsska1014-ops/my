// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { appName } from "../public/site-config.js";
import { safeError, withHouseholdDatabaseLease } from "../runtime/leases.js";
import { htmlResponse, redirectResponse } from "../runtime/http.js";
import { safeAdminReturnPath, verifyAdminSession } from "../auth/crypto-admin-session.js";
import { MAX_TRANSACTION_AMOUNT, resolveTransactionAccess } from "./transactions-households.js";
import { fetchCustomCategories } from "../settings/categories-keywords.js";
import {
  attachSpenderNames, fetchAdminHouseholds, fetchAdminRows, fetchHouseholdMembers,
  renderSpenderOptions, selectRequestedScopedHousehold,
} from "../data/households-members-rows.js";
import { safeArray } from "./backup-compare.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import { refundDeductionNote } from "../domain/refund-links.js";
import { loadRefundDeductions } from "../features/settlement-refund-links.js";
import { verifyUserSession } from "../auth/user-session.js";
import { fetchRawHouseholdMembers, fetchUserById } from "../data/users-household-create.js";
import {
  applyRecurringRulesForMonthBatched, eligibleRecurringSpenders, recurringDateForMonth,
  recurringSpenderEligible, refreshRecurringReports, settleRecurringBeforeEdit,
  settleRecurringMonthEndAfterSave,
} from "../cron/recurring-auto-apply.js";
import {
  defaultExpenseBudgetNames, defaultIncomeBudgetNames, expenseBudgetRows, incomeBudgetRows,
  parseBudgetFormAmount,
} from "../my/groups-budget-bulk.js";
import {
  findRecentDuplicateRecurringRule, markRecurringAppliedIfRecordedThisMonth, recurringFormProblem,
} from "../my/settings-page.js";
import {
  getMySelectedHousehold, householdChoiceLabelV229118, myAccessStatusResponse,
} from "../my/access-control.js";
import { householdPageMessage } from "../my/households-lifecycle.js";
import { budgetDraftRows, renderBudgetPlanPreview } from "../client/lucian-d-budget.js";
import {
  budgetCenterSummary, budgetPlanFingerprint, budgetPlanMessage, budgetStatusLabel, fetchBudgets,
  fetchRecurringRuleByIdStrict, fetchRecurringStrict,
} from "../domain/budgets.js";
import { spenderEligibleAsJob } from "../domain/spending-outlook.js";
import { moneyPlanTabsCss, renderMoneyPlanTabs } from "../my/money-plan-home-layout.js";
import { addQueryToUrl } from "../auth/local-login-pages.js";
import { addMonthsYm, viewedMonthLabel } from "../domain/analytics.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { escapeHtml, nextMonthStart, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.119 N-13: 지난 달을 보면 ‘이번 달 남은 예산’·‘이번 달 지출’·계획 폼 안내의 ‘이번 달 전체 지출 예산’ 대신 그 달 이름(‘10월 남은 예산’)이다(budgetMonthLabel).
// N-7: 예산이 없으면 지출 칸 아래를 ‘예산 사용 0%’ 가 아니라 ‘예산 미설정’ 으로 적는다. 0원 예산 행은 단건 저장(/admin/budget/save)으로 남을 수 있지만
// 계산(budgetCategoryScope)이 예산으로 세지 않아 합계가 0이므로 0 = 없음이다(일괄 저장은 0원 행을 저장하지 않는다).
async function handleBudgetCenterPage(request, env, url, budgetDraft = null) {
  // V22.9.16: 세션 두 종류, 사용자 행과 가계부 목록, 화면 데이터 네 가지를 각각 함께 던진다.
  const [userId, adminOk] = await Promise.all([
    verifyUserSession(request, env),
    verifyAdminSession(request, env),
  ]);
  if (!userId && !adminOk) return redirectResponse("/my");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const budgetMonthLabel = viewedMonthLabel(month);
  let households = [];
  let householdId = "";
  let selected = null;
  if (userId) {
    const [user, access] = await Promise.all([
      fetchUserById(env, userId),
      getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || ""),
    ]);
    if (access.restricted) return myAccessStatusResponse({ env, user, household: access.restricted, role: access.restricted.role, month });
    households = access.households;
    selected = access.selected;
    householdId = selected?.id || "";
  } else {
    households = await fetchAdminHouseholds(env);
    selected = selectRequestedScopedHousehold(households, url.searchParams.get("household_id") || "");
    householdId = selected?.id || "";
  }
  if (!selected) return redirectResponse(userId ? "/my/households?err=no_household" : "/?legacy=1");
  const canManage = adminOk || ["owner", "admin"].includes(String(selected.role || "").toLowerCase());
  const [members, rawRows, budgetRead, customCategories, refund] = await Promise.all([
    fetchHouseholdMembers(env, householdId),
    fetchAdminRows(env, { month, householdId, type: "all" }),
    // V22.9.34 감사 S3: 계획 폼은 엄격하게 읽는다. 못 읽으면 빈 폼을 그리지 않는다.
    fetchBudgets(env, householdId, month, { strict: true }).then(async (list) => ({ ok: true, rows: list, fingerprint: await budgetPlanFingerprint(list) })).catch((error) => ({ ok: false, rows: [], error })),
    fetchCustomCategories(env, householdId),
    // V22.9.80 V76 M-7: 연결한 환불 차감(플래그가 꺼져 있으면 요청 없음). 같은 단계라 직렬 깊이는 그대로다.
    loadRefundDeductions(env, { householdId, start: `${month}-01`, end: nextMonthStart(month) }),
  ]);
  if (!budgetRead.ok) rememberOpsEvent({ kind: "budget_plan_read_failed", severity: "warn", path: "/budgets", method: "GET", detail: safeError(budgetRead.error) });
  const budgets = budgetRead.rows;
  const planFingerprint = budgetRead.ok ? budgetRead.fingerprint : "";
  const rows = attachSpenderNames(rawRows, members);
  const center = budgetCenterSummary(rows, budgets, { refundDeductions: refund.entries || [] });
  const budgetRefundNote = refundDeductionNote(center.budget.refund, { failed: refund.failed });
  const incomePlans = incomeBudgetRows(budgets).filter((row) => Number(row.amount || 0) > 0);
  const editIncomes = budgetDraft ? budgetDraftRows(budgetDraft, "income") : incomeBudgetRows(budgets).filter(row => row.stored);
  while (!budgetDraft && editIncomes.length < 2) editIncomes.push({ name: defaultIncomeBudgetNames()[editIncomes.length] || "기타수입", amount: 0 });
  const expensePlans = expenseBudgetRows(budgets, customCategories).filter((row) => Number(row.amount || 0) > 0);
  const savedEditRows = expenseBudgetRows(budgets, customCategories).filter(row => row.stored);
  const editExpenses = budgetDraft ? budgetDraftRows(budgetDraft, "expense") : savedEditRows.length ? savedEditRows : ["외식", "교통", "생활용품", "보험", "카페/간식"].map((name) => ({ name, amount: 0 }));
  const incomeOptions = [`<option value="">직접입력</option>`, ...defaultIncomeBudgetNames().map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)].join("");
  const categoryNames = defaultExpenseBudgetNames(customCategories);
  const categoryOptions = [`<option value="">직접입력</option>`, ...categoryNames.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)].join("");
  const incomeInputs = editIncomes.map((row) => `<div class="planLine"><label>수입 종류<input name="income_name" value="${escapeHtml(row.name)}" placeholder="예: 급여, 상여, 부수입"/></label><label>빠른 선택<select class="pickValue">${incomeOptions}</select></label><label>예상 금액<input name="income_amount" inputmode="numeric" value="${escapeHtml(typeof row.amount === "number" ? String(row.amount || "") : String(row.amount ?? ""))}" placeholder="예: 2500000"/></label></div>`).join("");
  const expenseInputs = editExpenses.map((row) => `<div class="planLine"><label>지출 분류<input name="budget_category" value="${escapeHtml(row.name)}" placeholder="예: 외식, 교통"/></label><label>빠른 선택<select class="pickValue">${categoryOptions}</select></label><label>한도 금액<input name="budget_amount" inputmode="numeric" value="${escapeHtml(typeof row.amount === "number" ? String(row.amount || "") : String(row.amount ?? ""))}" placeholder="예: 500000"/></label></div>`).join("");
  const actualIncomeRows = center.actualIncomeCategories.length
    ? center.actualIncomeCategories.map((item) => `<li><span><b>${escapeHtml(item.category)}</b><small>${numberWithCommas(item.count)}건</small></span><strong>${numberWithCommas(item.amount)}원</strong></li>`).join("")
    : `<li class="empty">아직 ${escapeHtml(budgetMonthLabel)} 수입 기록이 없습니다.</li>`;
  const planIncomeRows = incomePlans.filter((row) => Number(row.amount || 0) > 0).length
    ? incomePlans.filter((row) => Number(row.amount || 0) > 0).map((row) => `<li><span><b>${escapeHtml(row.name)}</b><small>예상</small></span><strong>${numberWithCommas(row.amount)}원</strong></li>`).join("")
    : `<li class="empty">예상 수입을 종류별로 입력하면 여기에 합산됩니다.</li>`;
  const usageCards = expensePlans.length ? expensePlans.map((row) => {
    const usage = center.budget.categoryAlerts.find((item) => item.category === row.name)
      || center.budget.categoryAlerts.find((item) => normalizeText(item.category) === normalizeText(row.name)) || { spent: 0, rate: 0 };
    const remain = Math.max(0, Number(row.amount || 0) - Number(usage.spent || 0));
    // 홈 게이지와 같은 규칙: 막대는 100% 에서 멈추므로 1,019% 와 100% 가 같은 길이다.
    // 글자 배지(초과/여유)는 이미 다르게 말하고 있었는데 막대 색은 늘 강조색이었다.
    // V22.9.37 감사 D11: 초과는 반올림 사용률이 아니라 실제 금액으로 판정한다(99.6% 는 100% 로 반올림돼도 초과가 아니다).
    const isOver = Number(usage.spent || 0) > Number(row.amount || 0);
    const usageState = isOver ? " isOver" : Number(usage.rate || 0) >= 85 ? " isWarn" : "";
    const usageLabel = isOver ? "초과" : Number(usage.spent || 0) === Number(row.amount || 0) ? "소진" : budgetStatusLabel(Math.min(99, Number(usage.rate || 0)));
    return `<article class="usageCard${usageState}"><div><b>${escapeHtml(row.name)}</b><span>${usageLabel}</span></div><dl><div><dt>예산</dt><dd>${numberWithCommas(row.amount)}원</dd></div><div><dt>사용</dt><dd>${numberWithCommas(usage.spent)}원</dd></div><div><dt>남음</dt><dd>${numberWithCommas(remain)}원</dd></div></dl><div class="miniBar"><i style="width:${Math.min(100, Math.max(0, usage.rate || 0))}%"></i></div><small>사용률 ${numberWithCommas(usage.rate || 0)}%</small></article>`;
  }).join("") : `<div class="empty">지출 분류별 한도를 저장하면 사용 현황이 표시됩니다.</div>`;
  const legacyTotal = budgets.find((b) => String(b.category || "") === "__total") || null;
  const householdOptions = households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}"${String(h.id) === String(householdId) ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}</option>`).join("");
  const msg = url.searchParams.get("msg") || "";
  const err = url.searchParams.get("err") || "";
  const planForm = canManage && userId && !budgetRead.ok && !budgetDraft ? `<section class="card" id="plan"><h2>예상 수입과 지출 예산</h2><p class="warn" role="alert">예산을 불러오지 못해 지금은 편집할 수 없습니다. 저장된 예산은 그대로이니 잠시 뒤 새로고침해 주세요.</p></section>` : canManage && userId ? `<section class="card" id="plan"><div class="sectionHead"><div><span class="eyebrow">종류·분류별 입력</span><h2>예상 수입과 지출 예산</h2></div><b>월 총액 직접입력 없음</b></div><p class="muted">급여·부수입 같은 수입 종류와 외식·교통 같은 지출 분류를 입력하면 각각 자동 합산됩니다. 0원이나 빈 행은 저장하지 않습니다.</p><form method="post" action="/my/budget-bulk/save" id="budgetPlanForm"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="plan_fingerprint" value="${escapeHtml(budgetDraft ? budgetDraft.fingerprint : planFingerprint)}"/><div class="planGrid"><div><h3>예상 수입 종류</h3><div id="incomeRows">${incomeInputs}</div><button type="button" class="addLine" data-add="income">+ 수입 종류 추가</button><p class="guide">실제 수입은 기록에서 자동 집계됩니다. 여기는 앞으로 들어올 예상 금액만 입력합니다.</p></div><div><h3>지출 분류별 한도</h3><div id="expenseRows">${expenseInputs}</div><button type="button" class="addLine" data-add="expense">+ 지출 분류 추가</button><p class="guide">분류별 금액의 합계가 ${escapeHtml(budgetMonthLabel)} 전체 지출 예산이 됩니다.</p></div></div>${renderBudgetPlanPreview(editIncomes, editExpenses, budgets, budgetDraft?.error || "", "/budgets?month=" + encodeURIComponent(month) + "&household_id=" + encodeURIComponent(householdId))}<button class="savePlan" type="submit">종류별 수입·분류별 예산 저장</button></form></section>` : `<section class="card"><h2>예산 설정</h2><p class="muted">${canManage ? "관리자 세션에서는 사용자 계정으로 가계부를 연 뒤 종류·분류별 계획을 편집하세요." : "가계부 소유자 또는 관리자만 계획을 변경할 수 있습니다."}</p></section>`;
  // V22.8.92 (7.5): 이 화면의 답은 "남은 예산" 하나다. 예산 설정 표가 아니라
  // 남은 돈이 P0 이고, 표는 그 아래에 둔다. 그리고 사용률이 낮게 보이는 이유를
  // P0 가 직접 말한다 — 분류별 예산만 잡은 달에는 예산을 잡지 않은 분류의 지출이
  // 사용률 계산에서 빠지므로(V22.8.81), 그 금액을 P0 보조 줄로 올린다.
  // 표 안에 묻혀 있을 때는 "왜 이렇게 여유로워 보이지"에 아무도 답하지 못했다.
  const budgetP0Remaining = Number(center.budget.remaining || 0);
  const budgetP0Uncovered = Number(center.budget.uncoveredExpense || 0);
  const budgetP0Rate = Math.min(100, Math.max(0, Number(center.budget.rate || 0)));
  // 671% 인 화면이 100% 와 똑같이 보이던 자리. 게이지는 100 에서 멈추고 색도 하나뿐이라,
  // 예산을 6배 넘긴 달과 딱 맞춘 달이 구별되지 않았다. 히어로 전체를 경고색으로 돌린다.
  // V22.9.37 감사 D11: 초과 판정은 반올림 사용률이 아니라 실제 금액이다(V22.9.30 기준).
  const budgetP0State = Number(center.budget.budgetedExpense || 0) > Number(center.totalBudget || 0) ? " isOver" : Number(center.budget.rate || 0) >= 85 ? " isWarn" : "";
  const budgetP0Html = center.totalBudget
    ? `<section class="budgetP0${budgetP0State}" aria-labelledby="budgetP0Title"><span id="budgetP0Title">${escapeHtml(budgetMonthLabel)} 남은 예산</span><b>${numberWithCommas(budgetP0Remaining)}<small>원</small></b><div class="budgetP0Gauge"><i style="width:${budgetP0Rate}%"></i></div><p>전체 예산 ${numberWithCommas(center.totalBudget)}원 · 사용 ${numberWithCommas(center.budget.budgetedExpense)}원 (${numberWithCommas(center.budget.rate || 0)}%)</p>${budgetP0Uncovered ? `<p class="budgetP0Aside">예산 밖 지출 ${numberWithCommas(budgetP0Uncovered)}원 별도 — 예산을 잡은 분류만 사용률에 들어갑니다.</p>` : ""}${budgetRefundNote ? `<p class="budgetP0Aside">${escapeHtml(budgetRefundNote)}</p>` : ""}</section>`
    : `<section class="budgetP0 isEmpty" aria-labelledby="budgetP0Title"><span id="budgetP0Title">${escapeHtml(budgetMonthLabel)} 남은 예산</span><b>아직 없음</b><p>아래에서 지출 분류별 한도를 저장하면 남은 예산이 이 자리에 생깁니다.</p></section>`;
  // V22.9.80 T-23: 아래 ‘계산 기준’ 카드는 html-postprocess.js 가 접이식(details.calculationHelp)으로 통째로 바꿔 그린다. 그 카드 끝의 바닥 링크(홈으로 돌아가기·/my/settings)는
  // 화면에 나온 적이 없는 죽은 마크업이라 지웠다(설정으로 가는 길은 위 탭이 맡고, 구성원에게는 403 이 나는 링크였다). 바꿔 그리는 자리(제목·본문)만 남긴다.
  // V22.9.80 T-30: 다크 모드의 경고·초과 카드(.budgetP0.isWarn·.isOver)는 게이지 토큰(--ab12-gauge-warn #fbbf24, -over #f87171)을 배경으로 써 흰 글씨가
  // 1.67:1·2.8:1 이었다. 그 토큰은 어두운 바탕 위의 막대·글자용으로 밝아진 값이라 의미를 바꾸지 않고(홈·내비·리포트 게이지가 함께 쓴다), 이 카드만 다크에서
  // 흰 글씨용 라이트 값(#c2410c·#b91c1c)으로 되돌린다. 또 라벨·단위·보조 줄의 투명도(.86·.82·.9)가 흰 글씨 대비를 4.0~4.5:1 로 깎아(다크 기본 카드·라이트 경고 카드)
  // 모두 .94 로 올려 세 상태·두 테마 어디서나 4.5:1 이상이 되게 했다.
  // V22.9.79 V44 F-6: 구성원·조회 전용에게는 ‘설정 한눈에’ 탭(/my/settings, 403)을 그리지 않고, 내비에 역할을 넘겨 참여자·단톡방 링크에 ‘관리자 전용’을 붙인다.
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 수입·예산</title><style>${moneyPlanTabsCss()}*,*:before,*:after{box-sizing:border-box}html,body{max-width:100%;overflow-x:hidden}body{margin:0;background:#f6f7fb;color:#101828;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1100px;margin:0 auto;padding:16px 16px 126px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:20px;margin:12px 0;box-shadow:0 12px 30px rgba(15,23,42,.055)}.hero h1{margin:0 0 7px;font-size:25px}.hero p,.muted{color:#667085;line-height:1.6}.filters{display:grid;grid-template-columns:minmax(0,1fr) 160px 100px;gap:8px;margin-top:14px}.filters select,.filters input,.filters button,.planLine input,.planLine select{width:100%;min-width:0;height:46px;border:1px solid #d0d5dd;border-radius:13px;padding:0 11px;background:#fff;font:inherit}.filters button,.savePlan,.addLine{border:0;border-radius:13px;background:#111827;color:#fff;font-weight:1000;padding:0 14px;min-height:44px}.budgetP0{background:var(--ab12-action,#1d4ed8);color:#fff;border-radius:var(--ab12-r-lg,16px);padding:var(--ab12-sp-5,24px);margin:12px 0}.budgetP0>span{display:block;font-size:var(--ab12-fs-cap,12px);font-weight:400;opacity:.94}.budgetP0>b{display:block;margin-top:6px;font-size:var(--ab12-fs-num-xl,36px);font-weight:var(--ab12-fw-num-xl,700);line-height:1.1;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.budgetP0>b small{font-size:18px;font-weight:400;margin-left:4px;opacity:.94}.budgetP0Gauge{height:8px;margin:14px 0 10px;border-radius:var(--ab12-r-sm,8px);background:rgba(255,255,255,.26);overflow:hidden}.budgetP0Gauge i{display:block;height:100%;border-radius:inherit;background:#fff}.budgetP0 p{margin:0;font-size:13px;font-weight:500;line-height:1.6;opacity:.94}.budgetP0 p.budgetP0Aside{margin-top:7px;opacity:1;border-top:1px solid rgba(255,255,255,.28);padding-top:8px}.budgetP0.isEmpty>b{font-size:24px}.metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.metric{background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:14px;min-width:0}.metric span,.metric small{display:block;color:#667085;font-size:12px;font-weight:900}.metric b{display:block;font-size:23px;margin-top:4px;overflow-wrap:anywhere}.metric.actual{background:#ecfdf5;border-color:#bbf7d0}.metric.plan{background:#eff6ff;border-color:#bfdbfe}.twoCol{display:grid;grid-template-columns:1fr 1fr;gap:12px}.moneyList{list-style:none;padding:0;margin:0;display:grid;gap:8px}.moneyList li{display:flex;align-items:center;justify-content:space-between;gap:10px;border:1px solid #e5e7eb;border-radius:14px;padding:12px 12px}.moneyList li span b,.moneyList li span small{display:block}.moneyList li span small{color:#5f6b7a;margin-top:4px}.moneyList li strong{white-space:nowrap}.empty{display:block!important;background:#f8fafc;border:1px dashed #cbd5e1!important;color:#667085;padding:14px!important;border-radius:14px}.sectionHead{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}.sectionHead h2{margin:8px 0 0}.sectionHead>b{background:#dcfce7;color:#166534;border-radius:999px;padding:7px 10px;font-size:12px;white-space:nowrap}.eyebrow{display:inline-flex;background:#fff7cc;color:#5c4700;border-radius:999px;padding:6px 8px;font-size:11px;font-weight:500}.planGrid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.planLine{display:grid;grid-template-columns:1.1fr .9fr 1fr;gap:7px;margin:8px 0}.planLine label{display:grid;gap:4px;color:#475467;font-size:11px;font-weight:1000}.addLine{background:#eef2ff;color:#3730a3;min-height:40px}.guide{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:14px;padding:11px;font-size:12px;line-height:1.5}.savePlan{width:100%;margin-top:12px;min-height:50px}.usageGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}.usageCard{border:1px solid #e5e7eb;border-radius:17px;padding:12px;min-width:0}.usageCard>div:first-child{display:flex;justify-content:space-between;gap:8px}.usageCard>div:first-child span{font-size:11px;font-weight:400;color:#475467}.usageCard dl{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin:12px 0}.usageCard dl div{min-width:0}.usageCard dt{font-size:11px;color:#5f6b7a}.usageCard dd{margin:4px 0 0;font-size:12px;font-weight:500;overflow-wrap:anywhere}.miniBar{height:9px;background:#eef2f7;border-radius:999px;overflow:hidden}.miniBar i{display:block;height:100%;background:#3182f6;border-radius:999px}.usageCard.isWarn .miniBar i{background:var(--ab12-gauge-warn,#c2410c)}.usageCard.isOver .miniBar i{background:var(--ab12-gauge-over,#b91c1c)}.usageCard.isOver>div:first-child span{color:var(--ab12-gauge-over,#b91c1c)}.budgetP0.isWarn{background:var(--ab12-gauge-warn,#c2410c)}.budgetP0.isOver{background:var(--ab12-gauge-over,#b91c1c)}html[data-ab-resolved-theme="dark"] .budgetP0.isWarn{background:#c2410c}html[data-ab-resolved-theme="dark"] .budgetP0.isOver{background:#b91c1c}.usageCard>small{display:block;color:#5f6b7a;margin-top:6px}.notice{border-radius:14px;padding:11px}.notice.ok{background:#ecfdf5;color:#166534}.notice.error,.legacy{background:#fff7ed;color:#9a3412;border:1px solid #fed7aa}.legacy{border-radius:14px;padding:11px;font-size:12px;line-height:1.5}@media(max-width:760px){.wrap{padding:10px 10px 132px}.hero,.card{padding:16px;border-radius:19px}.filters,.planGrid,.twoCol{grid-template-columns:1fr}.metrics{grid-template-columns:1fr 1fr}.planLine{grid-template-columns:1fr}.planLine input,.planLine select,.filters select,.filters input{font-size:16px}.sectionHead{display:block}.sectionHead>b{display:inline-flex;margin-top:9px}.usageGrid{grid-template-columns:1fr}.metric b{font-size:20px}}@media(max-width:360px){.metrics{grid-template-columns:1fr}}</style></head><body>${renderUnifiedNav("budgets", { month, householdId, householdName: householdChoiceLabelV229118(selected, households) || selected.name, role: String(selected.role || "") })}<main class="wrap">${renderMoneyPlanTabs("budgets", { month, householdId, canManage })}<section class="hero"><h1>월별 예산·수입</h1><p><b>이번 달에만 적용되는 계획</b>입니다. 매달 반복되는 항목은 위 <b>정기 수입·지출</b> 탭에서 관리합니다. 실제 수입은 기록에서 자동 합산하고, 예상 수입과 지출 예산은 종류·분류별 금액을 더해 계산합니다.</p><form class="filters" method="get" action="/budgets"><select name="household_id">${householdOptions}</select><input type="month" name="month" value="${escapeHtml(month)}"/><button type="submit">조회</button></form></section>${msg ? `<div class="notice ok">${budgetPlanMessage(msg) || escapeHtml(householdPageMessage(msg))}</div>` : ""}${err ? `<div class="notice error">${budgetPlanMessage(err) || escapeHtml(householdPageMessage(err))}</div>` : ""}${budgetP0Html}<section class="metrics"><div class="metric actual"><span>실제 수입 · 기록 자동합계</span><b>${numberWithCommas(center.actualIncome)}원</b><small>${numberWithCommas(center.actualIncomeCategories.reduce((sum, item) => sum + item.count, 0))}건</small></div><div class="metric plan"><span>예상 수입 · 종류별 합계</span><b>${numberWithCommas(center.incomeBudget)}원</b><small>${numberWithCommas(incomePlans.filter((row) => Number(row.amount || 0) > 0).length)}종류</small></div><div class="metric"><span>지출 예산 · 분류별 합계</span><b>${numberWithCommas(center.totalBudget)}원</b><small>${numberWithCommas(expensePlans.length)}개 분류</small></div><div class="metric"><span>${escapeHtml(budgetMonthLabel)} 지출</span><b>${numberWithCommas(center.budget.expense)}원</b><small>${center.totalBudget ? `예산 사용 ${numberWithCommas(center.budget.rate || 0)}%` : "예산 미설정"}</small></div><div class="metric"><span>실제 수입 - 실제 지출</span><b>${numberWithCommas(center.actualSavings)}원</b><small>기록 기준 단순 차액</small></div></section><section class="twoCol"><div class="card"><h2>실제 수입 분류</h2><p class="muted">수입으로 기록한 거래가 자동 합산됩니다.</p><ul class="moneyList">${actualIncomeRows}</ul></div><div class="card"><h2>예상 수입 종류</h2><p class="muted">앞으로 들어올 것으로 계획한 금액입니다.</p><ul class="moneyList">${planIncomeRows}</ul>${center.legacyIncomeBudget ? `<div class="legacy"><b>이전 버전의 월 수입 기준 ${numberWithCommas(center.legacyIncomeBudget)}원이 남아 있습니다.</b><br/>종류별 예상 수입이 있으면 이 값은 계산에 사용하지 않습니다. 새 계획을 저장하면 자동으로 정리됩니다.</div>` : ""}</div></section>${planForm}<section class="card"><h2>지출 분류별 사용 현황</h2><p class="muted">각 분류의 배분액을 더해 전체 예산을 계산합니다. 상위·하위 행의 사용액은 겹칠 수 있으며 전체 사용액은 거래마다 한 번만 셉니다.</p><div class="usageGrid">${usageCards}</div>${legacyTotal ? `<div class="legacy"><b>이전 버전의 월 총액 ${numberWithCommas(legacyTotal.amount)}원이 남아 있습니다.</b><br/>분류별 예산이 있으면 이 값은 계산에 사용하지 않습니다. 새 계획을 저장하면 자동으로 정리됩니다.</div>` : ""}</section><section class="card"><h2>계산 기준</h2><p class="muted">실제 수입 = 수입 거래 합계 · 예상 수입 = 수입 종류별 계획 합계 · 전체 지출 예산 = 지출 분류별 한도 합계 · 남은 예산 = 전체 지출 예산 - 실제 지출입니다.</p></section></main></body></html>`);
}

function normalizeRecurringDay(value) {
  const day = Number(value);
  return Number.isFinite(day) ? Math.min(31, Math.max(1, Math.round(day))) : 1;
}

function renderRecurringEditForm(row, householdId, month, members, action) {
  // V22.9.37 감사 SIM-5: 지출자 선택지는 자동 반영이 실제로 반영하는 참여자(소유자·관리자·구성원)만 보인다.
  const spenders = eligibleRecurringSpenders(members);
  // V22.9.76: 수입 항목(예: 수당)의 사람 칸은 "수입자"다. 거래 목록·수정 화면과 같은 말을 쓴다.
  const spenderWord = row.type === "income" ? "수입자" : "지출자";
  return `<details class="reserveEdit"><summary>수정</summary><form class="formGrid" method="post" action="${escapeHtml(action)}"><input type="hidden" name="id" value="${escapeHtml(row.id)}"/><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="return_to" value="/reserve-plans?month=${escapeHtml(month)}&amp;household_id=${escapeHtml(householdId)}"/><label>내용<input name="memo" value="${escapeHtml(row.memo)}" required/></label><label>금액<input name="amount" inputmode="numeric" value="${Number(row.amount)}" required/></label><label>구분<select name="type"><option value="expense"${row.type !== "income" ? " selected" : ""}>지출</option><option value="income"${row.type === "income" ? " selected" : ""}>수입</option></select></label><label>분류<input name="category" value="${escapeHtml(row.category)}"/></label><label>결제수단<input name="payment_method" value="${escapeHtml(row.payment_method)}"/></label><label>매월 지정일<input name="day_of_month" type="number" min="1" max="31" value="${normalizeRecurringDay(row.day_of_month)}" required/></label>${spenders.length ? `<label>${spenderWord}<select name="user_id">${renderSpenderOptions(spenders,row.user_id,`${spenderWord} 선택`)}</select></label>` : ""}<button type="submit">수정 저장</button><p>같은 항목의 ID와 이미 반영한 월을 유지합니다. 직접 입력한 거래와 정기 항목은 별도 기록입니다.</p></form></details>`;
}

async function handleRecurringSave(request, env) {
  const form = await request.formData();
  const _hh = String(form.get("household_id") || "").trim();
  const _month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const _access = await resolveTransactionAccess(request, env, _hh, { manageOnly: true });
  if (!_access.ok) {
    // V22.9.80 T-34: 거절 이유는 자유 문장이 아니라 코드(manage_required)로 보낸다 — 정기 화면의 formatMessage 가 아는 글만 안내로 바뀐다.
    if (!_access.admin && _access.userId) return redirectResponse(`/reserve-plans?month=${encodeURIComponent(_month)}&household_id=${encodeURIComponent(_hh)}&err=${encodeURIComponent(_access.lookupCode || "manage_required")}#fixed`);
    return redirectResponse("/?legacy=1");
  }
  const householdId = String(form.get("household_id") || "").trim();
  // V22.9.93: 돌아갈 주소에 달이 없어 지난달 화면에서 추가하면 이번 달로 넘어갔다.
  const returnTo = safeAdminReturnPath(form.get("return_to") || "", `/reserve-plans?month=${encodeURIComponent(_month)}&household_id=${encodeURIComponent(String(form.get("household_id") || "").trim())}#fixed`);
  const members = await fetchHouseholdMembers(env, householdId);
  const ruleId = String(form.get("id") || "").trim();
  // V22.9.149: 새 정기 항목에 지출자를 비워 보내면 넣는 사람이다(활성 참여자일 때 — /my/recurring/save 의 새 규칙과 같은 규칙). 정기 화면의 새 추가 칸은
  // 지출자를 접힌 ‘더 정하기’ 안에 두고 넣는 사람을 미리 골라 둔다. 고치기(id 있음)는 예전처럼 보낸 지출자만 받는다.
  // 자격은 예약 실행과 같은 판정(spenderEligibleAsJob — 저장된 역할이 비면 화면에 ‘구성원’ 이라 보여도 예약 실행은 건너뛴다)이다. 예전 판정은 그런 사람을
  // 기본 지출자로 넣어, 저장은 됐는데 매달 기록은 생기지 않았다(V149 Codex 재검토).
  const sentSpender = String(form.get("user_id") || "").trim();
  const spenderId = sentSpender || (!ruleId && _access.userId && spenderEligibleAsJob(members, _access.userId) ? String(_access.userId) : "");
  const type = String(form.get("type") || "expense") === "income" ? "income" : "expense";
  const row = {
    household_id: householdId,
    type,
    amount: Math.max(0, Math.round(parseBudgetFormAmount(form.get("amount") || 0))),
    // V22.9.79 W-3: 분류를 비운 고정 수입은 수입 기본 분류(‘기타수입’, /my/settings 와 같다)다. 지출은 예전처럼 ‘기타’다.
    // V22.9.149: 정기 항목을 넣고 고치는 곳이 이 경로 하나가 됐다. 그래서 /my/recurring/save 가 지키던 값을 여기서도 지킨다 — 이름·분류·결제수단의
    // 앞뒤 빈칸을 떼고(빈칸만 든 이름은 저장하지 않는다), 결제수단은 그 경로처럼 80자까지 둔다(예전 40자는 긴 결제수단을 고칠 때 잘랐다).
    category: String(form.get("category") || "").trim().slice(0, 80) || (type === "income" ? "기타수입" : "기타"),
    memo: String(form.get("memo") || "").trim().slice(0, 160),
    payment_method: String(form.get("payment_method") || "").trim().slice(0, 80),
    day_of_month: normalizeRecurringDay(form.get("day_of_month")),
    user_id: spenderId,
    is_active: true,
  };
  const formProblem = recurringFormProblem(form);
  if (formProblem) return redirectResponse(addQueryToUrl(returnTo, { err: formProblem }));
  // V22.9.81 U-3: 거절·실패는 자유 문장 대신 코드로 보낸다. 정기 화면(/reserve-plans)은 budgetPlanMessage·formatMessage 표에 있는 코드만 안내로 바꾸고
  // 문장은 일반 안내(‘요청을 처리하지 못했습니다 …’)로 닫았다 — 금액을 비운 사람도, 저장이 실패한 사람도 같은 일반 안내를 봤다.
  if (!row.memo) return redirectResponse(addQueryToUrl(returnTo, { err: "recurring_missing" }));
  if (!row.amount || !Number.isFinite(row.amount)) return redirectResponse(addQueryToUrl(returnTo, { err: "recurring_amount_invalid" }));
  if (row.amount > MAX_TRANSACTION_AMOUNT) return redirectResponse(addQueryToUrl(returnTo, { err: "amount_too_large" }));
  // V22.9.37 감사 SIM-5·T7: 자동 반영과 같은 자격(소유자·관리자·구성원)만 받는다. 조회 전용·대기·차단·나간 지출자의 규칙은
  // 어디서도 반영되지 않으므로 저장 단계에서 막는다.
  if (!spenderId || !spenderEligibleAsJob(members, spenderId)) return redirectResponse(addQueryToUrl(returnTo, { err: "recurring_spender_ineligible" }));
  try {
    // V22.9.76 감사 P0-2: 이번 달에 이미 적은 항목을 정기로 등록하면 이번 달은 반영된 것으로 둔다(/my/recurring/save 와
    // 같은 판정). 예전에는 이 경로(정기 수입·지출 화면)만 이 확인이 없어 다음 자동 반영이 같은 달을 한 번 더 넣었다.
    // V22.9.149: 같은 금액·내용의 이번 달 기록이 다른 참여자 이름으로만 있으면 /my/recurring/save 처럼 저장 안내에 알린다(recurring_saved_other_recorded).
    const applied = {};
    if (!ruleId) await markRecurringAppliedIfRecordedThisMonth(env, householdId, row, null, applied);
    let addedId = "";
    // 새 행을 실제로 넣었는가 — 두 번 보낸 같은 새 항목(D-25)은 넣지 않고 돌아가므로, 그때는 ‘다른 참여자 기록’ 안내를 붙이지 않는다. 그 안내의 ‘이번 달은
    // 반영된 것으로 둔다’ 는 이번 요청이 넣은 행의 이야기라, 먼저 만든 같은 항목에는 맞지 않을 수 있다(V149 Codex 재검토).
    let inserted = false;
    await withHouseholdDatabaseLease(env, householdId, async ({ assertFresh }) => {
      const existing = ruleId ? await fetchRecurringRuleByIdStrict(env, ruleId) : null;
      if (ruleId && (!existing || String(existing.household_id) !== String(householdId))) throw new Error("recurring_scope_invalid");
      assertFresh();
      // V22.9.149: 꺼 둔 항목은 고쳐도 꺼 둔 채다. 다시 켜기는 고치기 칸의 ‘다시 켜기’ 를 고른 때만이다(예전에는 고치기만 해도 조용히 켜져 다음 날 기록이 들어갔다).
      if (existing && (existing.is_active === false || String(existing.is_active) === "false")) row.is_active = String(form.get("reactivate") || "") === "1";
      // V22.9.76 감사 D-10: 놓친 지난달 몫은 고치기 전 값으로 먼저 넣고, 고친 값은 다음 반영부터 쓴다.
      if (existing) { await settleRecurringBeforeEdit(env, householdId, existing, row); assertFresh(); }
      // V22.9.76 감사 D-25: 두 번 보낸 같은 새 항목은 한 번만 만든다.
      if (!ruleId && await findRecentDuplicateRecurringRule(env, householdId, row)) return;
      // V22.9.122 T-1(출시 전 점검 2026-11-14): 새 규칙은 저장된 행(id)을 돌려받고, 말일 예약 실행 뒤에 만들거나 다시 켠 규칙의 이번 달 몫을 저장 직후 넣는다
      // (예전에는 넣을 실행이 없어 빠졌다. 말일이 아닌 날은 아무것도 하지 않고 예전처럼 다음 날 실행이 넣는다).
      const written = await supabase(env, ruleId ? `/rest/v1/accountbook_recurring?id=eq.${encodeURIComponent(ruleId)}&household_id=eq.${encodeURIComponent(householdId)}` : "/rest/v1/accountbook_recurring", { method: ruleId ? "PATCH" : "POST", headers: { Prefer: ruleId ? "return=minimal" : "return=representation" }, body: JSON.stringify(row) });
      if (!ruleId) inserted = true;
      if (!ruleId && Array.isArray(written) && written[0]?.id) addedId = String(written[0].id);
      await settleRecurringMonthEndAfterSave(env, householdId, ruleId ? { ...existing, ...row } : (Array.isArray(written) ? written[0] : null), { path: "/admin/recurring/save" });
    });
    // V22.9.149: 정기 화면에서 새로 만든 항목은 그 줄로 돌아간다(id 를 added 로 함께 보내 ‘방금 추가’ 를 표시한다). 안내 코드는 예전 그대로 recurring_saved 다.
    const toRecurringScreen = Boolean(addedId) && returnTo.startsWith("/reserve-plans?");
    const savedCode = inserted && applied.otherMemberRecorded ? "recurring_saved_other_recorded" : "recurring_saved";
    const savedTo = addQueryToUrl(returnTo, toRecurringScreen ? { msg: savedCode, added: addedId } : { msg: savedCode });
    return redirectResponse(toRecurringScreen ? `${savedTo.replace(/#.*$/, "")}#rp-${encodeURIComponent(addedId)}` : savedTo);
  } catch (err) {
    rememberOpsEvent({ kind: "recurring_save_failed", severity: "warn", path: "/admin/recurring/save", method: "POST", detail: safeError(err) });
    return redirectResponse(addQueryToUrl(returnTo, { err: isUncertainStorageWrite(err) ? "db_write_unknown" : /settings_rmw_busy/.test(safeError(err)) ? "recurring_busy" : "recurring_save_failed" }));
  }
}

async function handleRecurringDelete(request, env) {
  const form = await request.formData();
  const requestedHouseholdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const id = String(form.get("id") || "").trim();
  const existingRule = id ? await fetchRecurringRuleByIdStrict(env, id) : null;
  const householdId = String(existingRule?.household_id || "").trim();
  const returnTo = safeAdminReturnPath(form.get("return_to") || "", `/reserve-plans?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId || requestedHouseholdId)}#fixed`);
  if (!id || !existingRule || !householdId) return redirectResponse(addQueryToUrl(returnTo, { err: "recurring_not_found" }));
  const access = await resolveTransactionAccess(request, env, householdId, { manageOnly: true });
  if (!access.ok) {
    if (!access.admin && access.userId) return redirectResponse(addQueryToUrl(returnTo, { err: access.lookupCode || "manage_required" }));
    return redirectResponse("/?legacy=1");
  }
  try {
    const deleted = await withHouseholdDatabaseLease(env, householdId, async ({ assertFresh }) => {
      assertFresh();
      return supabase(env, `/rest/v1/accountbook_recurring?id=eq.${encodeURIComponent(id)}&household_id=eq.${encodeURIComponent(householdId)}`, { method: "DELETE", headers: { Prefer: "return=representation" } });
    });
    if (!Array.isArray(deleted) || !deleted.length) throw new Error("recurring_not_found");
    return redirectResponse(addQueryToUrl(returnTo, { msg: "recurring_deleted" }));
  } catch (err) {
    rememberOpsEvent({ kind: "recurring_delete_failed", severity: "warn", path: "/recurring/delete", method: "POST", detail: safeError(err) });
    // V22.9.81 U-3: 지울 줄이 없었으면(이미 지워짐) ‘삭제하지 못했다’가 아니라 찾지 못했다고 알린다(/my/recurring/delete 와 같다).
    return redirectResponse(addQueryToUrl(returnTo, { err: isUncertainStorageWrite(err) ? "db_write_unknown" : String(err?.message || "") === "recurring_not_found" ? "recurring_not_found" : "recurring_delete_failed" }));
  }
}

function recurringMonthLabelKo(month = "") {
  return `${Number(String(month).slice(0, 4))}년 ${Number(String(month).slice(5, 7))}월`;
}

async function renderRecurringApplyConfirmPage(env, householdId, month, returnTo) {
  let rules = null;
  try { rules = await fetchRecurringStrict(env, householdId); } catch { rules = null; }
  const label = recurringMonthLabelKo(month);
  const nextMonthStart = Date.parse(`${addMonthsYm(month, 1)}-01T00:00:00+09:00`);
  const pending = safeArray(rules).filter((r) => !(r.is_active === false || String(r.is_active) === "false") && Number(r.amount || 0) > 0 && String(r.last_applied_month || "") !== month);
  const items = pending.slice(0, 12).map((r) => {
    const created = Date.parse(String(r.created_at || ""));
    const late = Number.isFinite(created) && created >= nextMonthStart ? ` · ${label}이 지난 뒤 만든 항목` : "";
    return `<li>${escapeHtml(recurringDateForMonth(month, r.day_of_month))} · ${escapeHtml(r.memo || r.category || "고정항목")} · ${r.type === "income" ? "수입" : "지출"} ${numberWithCommas(Number(r.amount || 0))}원${escapeHtml(late)}</li>`;
  }).join("");
  const listHtml = rules === null
    ? `<p>반영할 항목을 읽지 못했습니다. 기록하면 ${label}에 반영되지 않은 고정항목을 모두 ${label} 날짜로 넣습니다.</p>`
    : pending.length ? `<ul>${items}</ul>${pending.length > 12 ? `<p>외 ${numberWithCommas(pending.length - 12)}건</p>` : ""}` : `<p>${label}에 반영할 고정항목이 없습니다.</p>`;
  const action = rules === null || pending.length
    ? `<form method="post" action="/admin/recurring/apply"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="return_to" value="${escapeHtml(returnTo)}"/><input type="hidden" name="confirmed" value="yes"/><button type="submit">${label} 날짜로 기록하기</button></form>`
    : "";
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><meta name="robots" content="noindex,nofollow"/><title>고정항목 기록 확인</title><style>:root{color-scheme:light dark}body{font-family:system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;max-width:560px;margin:32px auto;padding:0 16px;line-height:1.6;background:#fff;color:#1f2937}ul{padding-left:20px}button{font:inherit;padding:10px 16px;border:0;border-radius:10px;background:#2563eb;color:#fff;cursor:pointer}a{color:#1d4ed8}@media (prefers-color-scheme:dark){body{background:#111827;color:#e5e7eb}a{color:#93c5fd}}</style></head><body><main><h1>${label} 날짜로 고정항목을 기록할까요?</h1><p>지금은 ${recurringMonthLabelKo(currentMonthKst())}입니다. 이 단추는 보고 있는 달(${label})에 아직 반영되지 않은 고정 수입·지출을 ${label}의 지정일 날짜로 기록합니다. 이미 반영된 항목은 다시 넣지 않습니다.</p>${listHtml}${action}<p><a href="${escapeHtml(returnTo)}">기록하지 않고 돌아가기</a></p></main></body></html>`);
}

// V22.9.80 T-14: 반영 표식을 되살릴 때 한 요청에 묶는 규칙 수(주소 길이와 요청 한도 50 을 함께 본 값).
const RECURRING_MARKER_RESTORE_BATCH_V22980 = 80;

async function handleRecurringApply(request, env) {
  const form = await request.formData();
  const _hh = String(form.get("household_id") || "").trim();
  const _month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const _access = await resolveTransactionAccess(request, env, _hh, { manageOnly: true });
  if (!_access.ok) {
    if (!_access.admin && _access.userId) return redirectResponse(`/reserve-plans?month=${encodeURIComponent(_month)}&household_id=${encodeURIComponent(_hh)}&err=${encodeURIComponent(_access.lookupCode || "manage_required")}#fixed`);
    return redirectResponse("/?legacy=1");
  }
  const householdId = String(form.get("household_id") || "");
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const returnTo = safeAdminReturnPath(form.get("return_to") || "", `/reserve-plans?month=${month}&household_id=${encodeURIComponent(householdId)}#fixed`);
  // V22.9.76 감사 D-11: 이 단추는 보고 있는 달의 날짜로 기록한다(SIM-8 이 지난달 보충을 위해 다른 달도 받는다). 예전 단추는 늘
  // "이번 달"이라 10월에 9월 화면에서 누르면 10월에 만든 규칙까지 2026-09-15 자로 들어갔다. 단추에 대상 달을 적고(정기 화면),
  // 이번 달이 아니면 기록할 항목과 날짜를 보여 주는 확인 화면을 한 번 거친다.
  if (month !== currentMonthKst() && String(form.get("confirmed") || "") !== "yes") return renderRecurringApplyConfirmPage(env, householdId, month, returnTo);
  let mutationConfirmed = false;
  // V22.9.79: 기록을 넣었거나 이미 있던 기록을 확인한 규칙. 그 기록이 든 지난 달·끝난 주의 스냅숏을 다시 만든다.
  const settled = [];
  try {
    return await withHouseholdDatabaseLease(env, householdId, async ({ assertFresh }) => {
      // V22.9.29 requires the month-end RPC patch before this Worker is deployed.
      // The RPC preserves the requested day and clamps only to this target month's last day.
      assertFresh();
      // V22.9.37 감사 T7·SIM-8: 반영 전에 규칙과 참여자를 읽어 둔다. 지출자 자격은 자동 반영과 같은 함수로 판정한다.
      // 자격이 없는 규칙(나간·조회 전용·대기·차단 지출자)이 하나라도 있으면 RPC 가 전체를 거절하거나(나간 지출자)
      // 자동 반영과 다르게 넣으므로(조회 전용), 그때만 가능한 규칙을 자동 반영과 같은 길로 한 건씩 넣고 문제 규칙은 건너뛰어 알린다.
      const [rules, rawMembers] = await Promise.all([fetchRecurringStrict(env, householdId), fetchRawHouseholdMembers(env, householdId)]);
      const pending = safeArray(rules).filter((r) => !(r.is_active === false || String(r.is_active) === "false") && String(r.last_applied_month || "") !== month);
      const blocked = pending.filter((r) => !recurringSpenderEligible(rawMembers, r.user_id));
      let count = 0;
      if (!blocked.length) {
        const result = await supabase(env, "/rest/v1/rpc/accountbook_apply_recurring_v227", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ p_household_id: householdId, p_month: month }),
        });
        const summary = Array.isArray(result) ? result[0] : result;
        count = Math.max(0, Number(summary?.inserted || 0));
        mutationConfirmed = true;
        settled.push(...pending);
        // SIM-8: 지난 달을 반영해도 더 나중 달의 반영 표식은 되돌리지 않는다. RPC 는 요청한 달로 표식을 덮어쓰므로 되살린다.
        // V22.9.80 T-14: 규칙마다 PATCH 를 보내면 표식이 더 나중인 규칙이 40개쯤 넘을 때 요청 한도(50)에 닿아 recurring_apply_incomplete 로 끝나고
        // 다시 만들기 대기 저장도 실패했다. 되살릴 표식 값이 같은 규칙끼리 id=in.(…) 한 번으로 묶는다(값이 다르면 값마다 한 번, 한 번에 80개까지).
        const restore = new Map();
        for (const r of pending) {
          const previous = String(r.last_applied_month || "");
          if (previous <= month) continue;
          if (!restore.has(previous)) restore.set(previous, []);
          restore.get(previous).push(String(r.id));
        }
        for (const [previous, ids] of restore) {
          for (let at = 0; at < ids.length; at += RECURRING_MARKER_RESTORE_BATCH_V22980) {
            const list = `in.(${ids.slice(at, at + RECURRING_MARKER_RESTORE_BATCH_V22980).map((id) => `"${id}"`).join(",")})`;
            await supabase(env, `/rest/v1/accountbook_recurring?id=${encodeURIComponent(list)}&household_id=eq.${encodeURIComponent(householdId)}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ last_applied_month: previous }) });
          }
        }
      } else {
        // V22.9.81 U-14: 규칙마다 기록 확인·저장·표식(3회)을 보내면 남은 규칙이 16개쯤에서 요청 한도(50)에 닿았다. 예약 자동 반영처럼 40개씩 묶는다.
        count = await applyRecurringRulesForMonthBatched(env, householdId, pending.filter((r) => !blocked.includes(r)), month, settled);
        if (settled.length) mutationConfirmed = true;
      }
      // V22.9.79: 지난 달이나 이미 끝난 주에 넣은 기록은 그 기간의 월간·주간 스냅숏에 빠져 있고, 표식이 이 달로 바뀌어 예약
      // 실행도 이 가계부·달을 다시 보지 않는다. 예약 실행(N-9)·규칙 수정과 같은 길로 있는 스냅숏을 다시 만들고, 못 만든 것은
      // 다시 만들기 대기에 보탠다. 실패해도 기록 결과 안내는 그대로다.
      await refreshRecurringReports(env, householdId, settled, month, { path: "/recurring/apply" });
      const skippedNote = blocked.length ? ` · ${blocked.length}건은 지출자가 활성 참여자가 아니어서 건너뜀` : "";
      return redirectResponse(addQueryToUrl(returnTo, { msg: `고정항목 ${count}건 기록${skippedNote}` }));
    });
  } catch (err) {
    rememberOpsEvent({ kind: "recurring_atomic_apply_failed", severity: "warn", path: "/recurring/apply", method: "POST", detail: safeError(err) });
    // 기록은 들어갔는데 끝을 맺지 못했으면(반영 표식 되살리기 실패 등) 스냅숏은 다시 만들기 대기에만 보태 다음 예약 실행이 잇는다.
    if (settled.length) await refreshRecurringReports(env, householdId, settled, month, { queueOnly: true, path: "/recurring/apply" });
    const message = isUncertainStorageWrite(err) ? "db_write_unknown" : mutationConfirmed || err?.recurringTransactionOutcome ? "recurring_apply_incomplete" : /recurring_spender_required/.test(safeError(err)) ? "recurring_spender_required" : "recurring_apply_failed";
    return redirectResponse(addQueryToUrl(returnTo, { err: message }));
  }
}
// @build:exports-start
export {
  handleBudgetCenterPage, handleRecurringApply, handleRecurringDelete, handleRecurringSave,
  normalizeRecurringDay,
};
// @build:exports-end
