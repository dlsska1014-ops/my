// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { appName } from "../public/site-config.js";
import { safeError, withHouseholdDatabaseLease } from "../runtime/leases.js";
import { htmlResponse, redirectResponse } from "../runtime/http.js";
import { safeAdminReturnPath, verifyAdminSession } from "../auth/crypto-admin-session.js";
import { MAX_TRANSACTION_AMOUNT, resolveTransactionAccess } from "./transactions-households.js";
import {
  fetchCustomCategories, userCategoryBudgetNoteV229171, userCategoryRowsV229171,
} from "../settings/categories-keywords.js";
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
  budgetCopyRowsV229182, defaultExpenseBudgetNames, defaultIncomeBudgetNames, expenseBudgetRows,
  incomeBudgetRows, parseBudgetFormAmount, recurringSummary,
} from "../my/groups-budget-bulk.js";
import {
  monthlyBudgetCardV229183, monthlyBudgetKeysV229183, monthlyBudgetStateV229183,
} from "../my/monthly-budget-v229183.js";
import {
  findRecentDuplicateRecurringRule, markRecurringAppliedIfRecordedThisMonth,
  markRecurringAppliedOnEditV229169, recurringFormProblem,
} from "../my/settings-page.js";
import {
  getMySelectedHousehold, householdChoiceLabelV229118, householdIdWasRemembered,
  householdNotFoundResponse, myAccessStatusResponse,
} from "../my/access-control.js";
import { householdPageMessage } from "../my/households-lifecycle.js";
import {
  budgetDraftRows, budgetPlanPreviewScriptTag, renderBudgetPlanDockV229151,
  renderBudgetPlanRulesV229151,
} from "../client/lucian-d-budget.js";
import {
  budgetCenterSummary, budgetPlanFingerprint, budgetPlanMessage, fetchBudgets,
  fetchRecurringRuleByIdStrict, fetchRecurringStrict, recurringRuleRevMatchesV229159,
  recurringRuleSaveUnchangedV229159,
} from "../domain/budgets.js";
import { spenderEligibleAsJob } from "../domain/spending-outlook.js";
import { LEDGER_KIT_CSS_ASSET_PATH } from "../assets/asset-registry.js";
import { moneyPlanTabsCss, renderMoneyPlanTabs } from "../my/money-plan-home-layout.js";
import {
  budgetPlanOutsideV229151, renderBudgetCopyCardV229182, renderBudgetPlanCatsV229151,
  renderBudgetPlanHeroV229151, renderBudgetPlanIncomeV229151, renderBudgetPlanRecurringV229151,
  renderMonthlyBudgetCardV229183,
} from "./budget-plan-render-v229151.js";
import { addQueryToUrl } from "../auth/local-login-pages.js";
import { addMonthsYm, viewedMonthLabel } from "../domain/analytics.js";
import { mergedOptions } from "../kakao/reply-texts.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { supabase } from "../data/supabase-client.js";
import { currentMonthKst, formatDate, nowKstDate, validMonth } from "../nlu/date-payment.js";
import { escapeHtml, nextMonthStart, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.119 N-13: 지난 달을 보면 ‘이번 달 남은 예산’·‘이번 달 지출’·계획 폼 안내의 ‘이번 달 전체 지출 예산’ 대신 그 달 이름(‘10월 남은 예산’)이다(budgetMonthLabel).
// V22.9.151 적용: 편집기의 저장 단추도 그 달 이름이다(‘이번 달 계획 저장’·‘10월 계획 저장’). 단추에 옛 클래스 savePlan 을 달지 않는다 — 옛 안내 런타임
//   (client/legacy-ui-runtime.js improveBudgetPage, 화면마다 인라인으로 실림)이 #budgetPlanForm .savePlan 의 글을 달과 상관없이 ‘이번 달 계획 저장’ 으로 덮어썼다
//   (V22.9.150 까지 지난 달 화면도 그 글이었다). 그 클래스에 걸린 꾸밈 규칙은 모두 같은 목록의 button 선택자로도 걸려 모양은 같다.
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
    // V22.9.151 적용분(Codex 처음 검토의 기억 지적을 확인하다 찾음 — V22.9.76 D-24 의 남은 자리): 기억(쿠키)에서 온 낡은 id(지운·나간 가계부)면 예전에는 목록의
    // err=no_household 로 넘기고 기억을 남겼다(다음 화면에서야 지워지고, 안내도 ‘낡은 기억’ 이 아니었다). 다른 화면처럼 404 로 답해 래퍼가 고르기 화면 + 기억 지우기로
    // 바꾸게 한다. 주소에 직접 적은 id 는 예전 그대로(목록의 err=no_household).
    if (access.invalidRequested && householdIdWasRemembered(request)) return householdNotFoundResponse({ env, user, requestedId: access.invalidRequested });
    households = access.households;
    selected = access.selected;
    householdId = selected?.id || "";
  } else {
    households = await fetchAdminHouseholds(env, [url.searchParams.get("household_id")]);
    selected = selectRequestedScopedHousehold(households, url.searchParams.get("household_id") || "");
    householdId = selected?.id || "";
  }
  if (!selected) return redirectResponse(userId ? "/my/households?err=no_household" : "/?legacy=1");
  const canManage = adminOk || ["owner", "admin"].includes(String(selected.role || "").toLowerCase());
  // V22.9.151(Codex P2): 사용자용 폼(/my/budget…)은 저장 처리기가 사용자 자신의 역할을 본다 — 화면도 같은 기준으로 그린다.
  const roleCanEdit = Boolean(userId) && ["owner", "admin"].includes(String(selected.role || "").toLowerCase());
  const prevMonth = addMonthsYm(month, -1);
  const nextMonth = addMonthsYm(month, 1);
  // V22.9.182: ‘앞 달 예산 복사’ 카드는 예산을 고칠 수 있는 사람이 이번 달이나 그 뒤 달을 볼 때만이다(지난 달 화면·저장하지 못해 다시 그린 편집 화면에는 없다).
  const mayCopyV229182 = roleCanEdit && !budgetDraft && month >= currentMonthKst() && Boolean(validMonth(prevMonth));
  // V22.9.183: ‘매달 같은 예산’ 카드도 예산을 고칠 수 있는 사람이 이번 달이나 그 뒤 달을 볼 때만이다. 두 줄(매달 값·다음에 넣는 날)은 사용자 분류를 읽는 설정 읽기에 얹어 호출 수가 그대로다.
  const monthlyReadV229183 = roleCanEdit && !budgetDraft && month >= currentMonthKst() ? { keys: Object.values(monthlyBudgetKeysV229183(householdId)), values: null } : null;
  const customNoteV229171 = {};
  const [members, rawRows, budgetRead, customCategories, refund, recurringRules] = await Promise.all([
    fetchHouseholdMembers(env, householdId),
    fetchAdminRows(env, { month, householdId, type: "all" }),
    // V22.9.34 감사 S3: 계획 폼은 엄격하게 읽는다. 못 읽으면 빈 폼을 그리지 않는다.
    // V22.9.182: 그 달에 예산이 하나도 없을 때만 앞 달 예산을 한 번 더 읽는다(예산이 있는 달의 호출 수는 그대로). 앞 달을 못 읽으면 카드만 없다.
    fetchBudgets(env, householdId, month, { strict: true }).then(async (list) => ({ ok: true, rows: list, fingerprint: await budgetPlanFingerprint(list),
      copyFrom: mayCopyV229182 && !budgetCopyRowsV229182(list).length ? await fetchBudgets(env, householdId, prevMonth, { strict: true }).catch((error) => { rememberOpsEvent({ kind: "budget_copy_source_read_failed", severity: "warn", path: "/budgets", method: "GET", detail: safeError(error) }); return []; }) : [] })).catch((error) => ({ ok: false, rows: [], error })),
    // V22.9.171 C-1: 사용자 분류는 예전처럼 한 번 너그럽게 읽고, 그 읽기가 실패를 빈 값으로 바꿨으면(readNote) ‘분류에 없는 이름’ 안내를 띄우지 않는다(호출 수·실패 셈 그대로).
    fetchCustomCategories(env, householdId, { readNote: customNoteV229171, also: monthlyReadV229183 }),
    // V22.9.80 V76 M-7: 연결한 환불 차감(플래그가 꺼져 있으면 요청 없음). 같은 단계라 직렬 깊이는 그대로다.
    loadRefundDeductions(env, { householdId, start: `${month}-01`, end: nextMonthStart(month) }),
    // V22.9.151: 정기 요약 카드(켜 둔 규칙의 합 — 정기 화면 머리 숫자와 같은 값)용. 같은 단계라 직렬 깊이는 그대로다. 못 읽으면 카드는 링크만 둔다.
    fetchRecurringStrict(env, householdId).catch(() => null),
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
  // V22.9.151: 분류별 한도가 아직 없으면 편집기의 빈 줄을 이번 달에 실제로 많이 쓴 분류 이름으로 채운다(금액 칸은 비워 둔다 — 금액을 적은 줄만 저장된다).
  // 지출 기록이 없으면 예전의 기본 이름 다섯이다. 예상 수입 줄은 예전 그대로(급여·부수입).
  const spentByCategoryV229151 = new Map();
  for (const row of rows) {
    if (!row || row.type === "income") continue;
    const name = String(row.category || "").trim();
    if (name) spentByCategoryV229151.set(name, (spentByCategoryV229151.get(name) || 0) + Number(row.amount || 0));
  }
  for (const entry of safeArray(refund.entries)) {
    const name = String(entry?.category || "").trim();
    if (name && spentByCategoryV229151.has(name) && Number(entry.amount) > 0) spentByCategoryV229151.set(name, Math.max(0, spentByCategoryV229151.get(name) - Number(entry.amount)));
  }
  const scaffoldFromSpend = [...spentByCategoryV229151].filter(([, sum]) => sum > 0).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name]) => name);
  const scaffoldNames = scaffoldFromSpend.length ? scaffoldFromSpend : ["외식", "교통", "생활용품", "보험", "카페/간식"];
  const editExpenses = budgetDraft ? budgetDraftRows(budgetDraft, "expense") : savedEditRows.length ? savedEditRows : scaffoldNames.map((name) => ({ name, amount: 0 }));
  const scaffoldNote = !budgetDraft && !savedEditRows.length && scaffoldFromSpend.length ? "이번 달 많이 쓴 분류부터 적어 뒀어요 · 금액을 적은 줄만 저장돼요" : "";
  // V22.9.171 C-1: 이름 추천 목록에 사용자 지출 분류도 넣는다(defaultExpenseBudgetNames 는 기본 분류 24개에서 잘려 사용자 분류가 들지 않았다).
  const userExpenseNamesV229171 = userCategoryRowsV229171(customCategories).filter((c) => c.type !== "income").map((c) => String(c.name || ""));
  const categoryNames = mergedOptions(defaultExpenseBudgetNames(customCategories), userExpenseNamesV229171);
  // V22.9.171 C-1: 아는 분류도 사용자 지출 분류도 아닌 한도 줄 — 기록이 들 수 없는 이름. 다음 저장이 넣을 수 있는 이름·이름 꼴 때문에 넣을 수 없는 이름·수입 분류와 같은
  // 이름으로 나누고 남은 자리를 본다(Codex 처음 검토 P2 — 예전 글은 넣을 수 없는 이름·30개가 찬 때에도 ‘다시 저장하면 들어간다’ 고 했다). 사용자 분류를 읽지 못했으면 말하지 않는다.
  const unregisteredV229171 = !customNoteV229171.failed ? userCategoryBudgetNoteV229171(expensePlans.map((row) => String(row.name || "")), customCategories) : null;
  // V22.9.151 예산 화면 개편(‘이번 달 계획’): 보기는 목록, 고치기는 접어 둔 편집기 하나. 값은 모두 위 center(budgetCenterSummary)에서 온다 —
  // 그리기 조각은 admin/budget-plan-render-v229151.js, 화면 CSS 는 1년 캐시 자산(assets/ledger-kit-css-v229151.js).
  // 편집기의 칸 이름·행 상자(#incomeRows·#expenseRows)·추가 단추([data-add])·미리보기 표식은 저장 스크립트(/assets/accountbook-budget-preview-…js)가
  // 기대는 그대로다. 이름 칸은 처음부터 추천 목록(datalist — guided 런타임이 만들던 것과 같은 id)을 달고 온다(스크립트 없이도 고를 수 있다).
  // 제목 글(‘· 수입·예산’)은 후처리(body 클래스·저장 뒤 돌아올 곳 칸)와 검사가 기대므로 그대로 둔다.
  const planLine = (kind, row) => {
    const income = kind === "income";
    // 저장된 값은 쉼표를 넣어 보인다(저장 처리와 미리보기 스크립트가 쉼표·‘320만’ 꼴을 같은 계약으로 읽는다). 저장하지 못해 다시 그릴 때(budgetDraft)는 적은 글 그대로.
    const amount = typeof row.amount === "number" ? (row.amount ? numberWithCommas(row.amount) : "") : String(row.amount ?? "");
    return `<div class="planLine"><label><span class="k2Sr">${income ? "수입 종류" : "지출 분류"}</span><input name="${income ? "income_name" : "budget_category"}" list="${income ? "incomeBudgetSuggestions" : "expenseBudgetSuggestions"}" value="${escapeHtml(row.name)}" placeholder="${income ? "예: 급여, 부수입" : "예: 식비, 교통"}" autocomplete="off"/></label><label><span class="k2Sr">${income ? "예상 금액" : "한도 금액"}</span><input name="${income ? "income_amount" : "budget_amount"}" inputmode="numeric" value="${escapeHtml(amount)}" placeholder="0" autocomplete="off"/><i aria-hidden="true">원</i></label></div>`;
  };
  const incomeInputs = editIncomes.map((row) => planLine("income", row)).join("");
  const expenseInputs = editExpenses.map((row) => planLine("expense", row)).join("");
  const suggestions = (id, names) => `<datalist id="${id}">${names.map((name) => `<option value="${escapeHtml(name)}"></option>`).join("")}</datalist>`;
  const legacyTotal = budgets.find((b) => String(b.category || "") === "__total" && Number(b.amount || 0) > 0) || null;
  const householdOptions = households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}"${String(h.id) === String(householdId) ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}</option>`).join("");
  const msg = url.searchParams.get("msg") || "";
  const err = url.searchParams.get("err") || "";
  const pageHref = (targetMonth, extra = "") => `/budgets?month=${encodeURIComponent(targetMonth)}&household_id=${encodeURIComponent(householdId)}${extra}`;
  const canEdit = Boolean(roleCanEdit && budgetRead.ok);
  // 전체 예산 한 줄(__total)만 쓰는 가계부 — 카카오톡 ‘월 예산 150만원’ 으로 정한 값도 이 줄이다. 분류별 한도가 하나도 없을 때만 한 칸짜리 폼을 둔다
  // (분류별 한도가 있으면 계산이 이 줄을 쓰지 않는다). 저장은 예전부터 있던 단건 저장(/my/budget/save — 금액·월·권한 검사는 그 처리기).
  const totalFormHtml = canEdit && !expensePlans.length
    ? `${legacyTotal ? `<details class="pl2TotalEdit"><summary>전체 예산 바꾸기</summary>` : ""}<form class="pl2Total" method="post" action="/my/budget/save"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="category" value="__total"/><input type="hidden" name="plan_fingerprint" value="${escapeHtml(planFingerprint)}"/><label for="pl2TotalAmount">한 달 전체 예산<span><input id="pl2TotalAmount" name="amount" inputmode="numeric" value="${legacyTotal ? numberWithCommas(legacyTotal.amount) : ""}" placeholder="예: 1,500,000" autocomplete="off"/><i aria-hidden="true">원</i></span></label><button type="submit">${legacyTotal ? "바꾸기" : "정하기"}</button></form><p class="pl2Hint">${legacyTotal ? "금액을 비워 저장하면 전체 예산을 지워요. " : ""}분류별로 나눠 정하려면 아래 ‘예산·예상 수입 고치기’ 에서 한도를 적어 주세요.</p>${legacyTotal ? "</details>" : ""}`
    : "";
  const hasPlan = incomePlans.length > 0 || expensePlans.length > 0;
  const editorOpen = Boolean(budgetDraft) || (!hasPlan && !legacyTotal) || url.searchParams.get("edit") === "1";
  const editorHtml = roleCanEdit && !budgetRead.ok && !budgetDraft
    ? `<section class="k2Card" id="plan"><div class="k2Head"><h2>예산·예상 수입 고치기</h2></div><p class="k2Flash is-error" role="alert">예산을 불러오지 못해 지금은 편집할 수 없습니다. 저장된 예산은 그대로이니 잠시 뒤 새로고침해 주세요.</p></section>`
    : roleCanEdit
      ? `<details class="k2Card pl2Edit" id="plan"${editorOpen ? " open" : ""}><summary><span><b>예산·예상 수입 고치기</b><small>분류별 한도와 급여·부수입 같은 예상 수입</small></span></summary>`
        + `<form method="post" action="/my/budget-bulk/save" id="budgetPlanForm"><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="plan_fingerprint" value="${escapeHtml(budgetDraft ? budgetDraft.fingerprint : planFingerprint)}"/>`
        + `<fieldset class="pl2Group"><legend>지출 분류별 한도<small>합계가 ${escapeHtml(budgetMonthLabel)} 전체 지출 예산이 돼요</small></legend>${scaffoldNote ? `<p class="pl2Hint">${scaffoldNote}</p>` : ""}<div id="expenseRows" class="pl2Lines">${expenseInputs}</div><button type="button" class="pl2Add" data-add="expense">+ 지출 분류 추가</button></fieldset>`
        + `<fieldset class="pl2Group"><legend>예상 수입<small>실제 수입은 기록에서 자동으로 더해요</small></legend><div id="incomeRows" class="pl2Lines">${incomeInputs}</div><button type="button" class="pl2Add" data-add="income">+ 수입 종류 추가</button></fieldset>`
        + suggestions("incomeBudgetSuggestions", defaultIncomeBudgetNames()) + suggestions("expenseBudgetSuggestions", categoryNames)
        + `<div class="pl2Dock">${renderBudgetPlanDockV229151(editIncomes, editExpenses, budgetDraft?.error || "", pageHref(month), { keptTotal: legacyTotal ? Number(legacyTotal.amount) : 0 })}<button class="pl2Save" type="submit">${escapeHtml(budgetMonthLabel)} 계획 저장</button></div>`
        + renderBudgetPlanRulesV229151(budgets)
        + `</form>${budgetPlanPreviewScriptTag()}</details>`
      : `<p class="k2Note" id="plan">${adminOk && !userId ? "관리자 세션에서는 사용자 계정으로 가계부를 연 뒤 계획을 고칠 수 있어요." : "가계부 소유자 또는 관리자만 계획을 바꿀 수 있어요."}</p>`;
  const todayStr = formatDate(nowKstDate());
  const elapsedRate = month === todayStr.slice(0, 7) ? Number(todayStr.slice(8, 10)) / new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate() : null;
  const monthNumber = Number(month.slice(5, 7));
  const monthTitle = (target) => `${Number(target.slice(0, 4))}년 ${Number(target.slice(5, 7))}월`;
  const topHtml = `<header class="pl2Top"><h1>${monthNumber}월 예산</h1><nav class="k2Month" aria-label="달 이동">${validMonth(prevMonth) ? `<a href="${escapeHtml(pageHref(prevMonth))}" aria-label="${escapeHtml(monthTitle(prevMonth))} 예산 보기"></a>` : `<a aria-disabled="true" aria-label="앞 달 없음"></a>`}<b>${escapeHtml(monthTitle(month))}</b>${validMonth(nextMonth) ? `<a href="${escapeHtml(pageHref(nextMonth))}" aria-label="${escapeHtml(monthTitle(nextMonth))} 예산 보기"></a>` : `<a aria-disabled="true" aria-label="다음 달 없음"></a>`}</nav>`
    + (households.length > 1 ? `<form class="pl2House" method="get" action="/budgets"><input type="hidden" name="month" value="${escapeHtml(month)}"/><label class="k2Sr" for="pl2HouseSelect">가계부</label><select id="pl2HouseSelect" name="household_id">${householdOptions}</select><button type="submit">보기</button></form>` : "")
    + `</header>`;
  // V22.9.183: 그 달 예산이나 설정 두 줄을 읽지 못했으면 카드가 없다(모르는 것을 ‘꺼짐’ 으로 보이지 않는다).
  const monthlyCardV229183 = budgetRead.ok && monthlyReadV229183?.values ? monthlyBudgetCardV229183({ state: monthlyBudgetStateV229183(monthlyReadV229183.values, householdId), budgets, month }) : null;
  const monthlyHtml = renderMonthlyBudgetCardV229183({ card: monthlyCardV229183, center: budgetCenterSummary([], safeArray(monthlyCardV229183?.rows)), month, householdId });
  // 예산을 저장한 뒤 매달 값과 다르면 그대로라는 것을, 그 달을 비웠으면 켜져 있다는 것을, 앞 달을 복사한 뒤 꺼져 있으면 켜 둘 수 있다는 것을 알림 끝에 붙인다.
  const savedV229183 = /^budget_saved(?:_|$)/.test(msg);
  const monthlyNote = savedV229183 && monthlyCardV229183?.kind === "diff" ? " 매달 같은 예산은 그대로예요. 앞으로도 이 금액을 쓰려면 아래 ‘매달 같은 예산’에서 바꿔 주세요."
    : savedV229183 && monthlyCardV229183?.kind === "empty" ? " 매달 같은 예산은 켜져 있어요. 그만 쓰려면 아래에서 ‘끄기’를 눌러 주세요."
    : monthlyCardV229183?.kind === "off" && msg === "budget_copied" ? " 매달 그대로 쓰려면 아래 ‘매달 같은 예산’을 켜 두세요." : "";
  const flashHtml = (msg ? `<p class="k2Flash" role="status">${budgetPlanMessage(msg, { month, next: monthlyCardV229183?.next || null, target: String(url.searchParams.get("put") || "") }) || escapeHtml(householdPageMessage(msg))}${monthlyNote}</p>` : "")
    + (err ? `<p class="k2Flash is-error" role="alert">${budgetPlanMessage(err, { month }) || escapeHtml(householdPageMessage(err))}</p>` : "");
  const heroHtml = renderBudgetPlanHeroV229151({ center, monthLabel: budgetMonthLabel, elapsedRate, refundNote: budgetRefundNote, readFailed: !budgetRead.ok, refundFailed: Boolean(refund.failed) });
  const copyHtml = monthlyCardV229183?.kind === "empty" ? monthlyHtml : renderBudgetCopyCardV229182({ center: budgetCenterSummary([], safeArray(budgetRead.copyFrom)), month, previousMonth: prevMonth, householdId });
  // V22.9.182: 이번 달 화면에서 다음 달 예산을 미리 정하러 가는 길(예산이 없으면 그 화면이 이번 달 예산을 복사하는 카드를 보인다). 읽기는 늘지 않는다.
  const nextPlanV229182 = canEdit && month === currentMonthKst() && validMonth(nextMonth) ? { href: pageHref(nextMonth), label: `${Number(nextMonth.slice(5, 7))}월 예산도 미리 정하기` } : null;
  const catsHtml = renderBudgetPlanCatsV229151({ next: nextPlanV229182, center, expensePlans, legacyTotal, canEdit, monthLabel: budgetMonthLabel, totalFormHtml, readFailed: !budgetRead.ok, refundFailed: Boolean(refund.failed), outside: budgetPlanOutsideV229151({ rows, center, refundDeductions: refund.entries || [] }), unregistered: unregisteredV229171, categoryHref: roleCanEdit ? `/keyword-guide?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}#myCategories` : "" });
  const incomeHtml = renderBudgetPlanIncomeV229151({ center, incomePlans, monthLabel: budgetMonthLabel, canEdit, readFailed: !budgetRead.ok, refundFailed: Boolean(refund.failed) });
  const recurringHtml = renderBudgetPlanRecurringV229151({ summary: recurringRules ? recurringSummary(recurringRules) : null, href: `/reserve-plans?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}` });
  const helpHtml = `<details class="k2Card pl2Help calculationHelp"><summary>계산 기준 보기</summary><p>실제 수입 = 수입 거래 합계 · 예상 수입 = 수입 종류별 계획 합계 · 전체 지출 예산 = 지출 분류별 한도 합계(분류별 한도가 없으면 전체 예산 한 줄) · 남은 예산 = 전체 지출 예산 - 예산에 드는 지출입니다. 상위·하위 분류의 사용액은 겹칠 수 있으며 전체 사용액은 거래마다 한 번만 셉니다.</p></details>`;
  // ‘고치기’ 링크는 접힌 편집기를 열어 준다(스크립트가 없으면 편집기 머리로 가서 직접 연다).
  const openScript = `<script>(function(){var d=document.getElementById("plan");if(!d||d.tagName!=="DETAILS")return;function open(){d.open=true;}document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("[data-pl2-edit]"):null;if(a)open();});if(location.hash==="#plan")open();})();</script>`;
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 수입·예산</title><style>${moneyPlanTabsCss()}*,*:before,*:after{box-sizing:border-box}html,body{max-width:100%;overflow-x:hidden}body{margin:0;background:#f6f7fb;color:#101828;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1100px;margin:0 auto;padding:16px 16px 126px}</style><link rel="stylesheet" href="${LEDGER_KIT_CSS_ASSET_PATH}"/></head><body>${renderUnifiedNav("budgets", { month, householdId, householdName: householdChoiceLabelV229118(selected, households) || selected.name, role: String(selected.role || "") })}<main class="wrap k2 pl2">${renderMoneyPlanTabs("budgets", { month, householdId })}${topHtml}${flashHtml}${heroHtml}${copyHtml}${catsHtml}${incomeHtml}${monthlyCardV229183?.kind === "empty" ? "" : monthlyHtml}${recurringHtml}${editorHtml}${helpHtml}</main>${openScript}</body></html>`);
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
  // V22.9.159 D2: 고치기 칸이 실어 보낸 그 항목의 판(rev). 잠금 안에서 기존 행으로 다시 만들어 견준다(아래). 새 항목 추가(id 없음)는 보지 않는다.
  const sentRevV229159 = ruleId ? String(form.get("rev") || "").trim() : "";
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
  // V22.9.159 (Codex 처음 검토 19): 있는 항목 고치기는 그 칸을 열 때의 판(rev)이 있어야 한다. 판 없는 고치기(이 판 전에 열어 둔 화면·화면 밖 요청)는 그 뒤
  // 다른 창이 고친 값을 모르고 보낸 값이라, 받으면 앞 고침을 되돌린다(새 칸이 50,000원을 65,000원으로 고친 뒤 옛 화면이 날짜만 바꿔도 금액이 50,000원으로
  // 돌아갔다). 쓰지 않고(잠금·읽기 없이) 화면을 새로 열라는 안내로 돌려보낸다. 새 항목 추가(id 없음)는 판을 보지 않는다.
  if (ruleId && !sentRevV229159) return redirectResponse(addQueryToUrl(returnTo, { err: "recurring_reload_required" }));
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
    let changedElsewhereV229159 = false;
    let monthEndV229169 = "none";
    await withHouseholdDatabaseLease(env, householdId, async ({ assertFresh }) => {
      const existing = ruleId ? await fetchRecurringRuleByIdStrict(env, ruleId) : null;
      if (ruleId && (!existing || String(existing.household_id) !== String(householdId))) throw new Error("recurring_scope_invalid");
      assertFresh();
      // V22.9.149: 꺼 둔 항목은 고쳐도 꺼 둔 채다. 다시 켜기는 고치기 칸의 ‘다시 켜기’ 를 고른 때만이다(예전에는 고치기만 해도 조용히 켜져 다음 날 기록이 들어갔다).
      // (V22.9.159: 아래 판 확인이 ‘저장하면 바뀌는 칸이 있는가’ 를 이 켜짐 값까지 넣어 보므로, 판 확인보다 먼저 정한다.)
      if (existing && (existing.is_active === false || String(existing.is_active) === "false")) row.is_active = String(form.get("reactivate") || "") === "1";
      // V22.9.159 D2: 고치기 칸을 연 뒤 다른 창·다른 사람이 이 항목을 먼저 고쳤으면(판이 다르면) 쓰지 않는다 — 지난달 몫 넣기·다시 켜기·저장 모두 하지 않는다.
      // 저장해서 바뀌는 칸이 있으면 돌려보낸다(예전에는 나중 저장이 앞 저장을 말없이 덮었다). 바뀌는 칸이 없으면(같은 칸을 두 번 눌러 간 둘째 요청, 다른 창이
      // 같은 값으로 먼저 저장한 때) 덮을 것이 없으니 보통 저장 성공으로 돌아간다. 판을 싣지 않은 고치기는 위에서 이미 돌려보냈다.
      // (Codex 처음 검토 20) 바뀌는 칸이 없어 규칙은 쓰지 않아도, 말일에 앞 요청이 규칙만 저장하고 이번 달 몫을 넣지 못했으면(기록 넣기 실패) 그 몫은
      // 여기서 넣는다 — 저장 뒤와 같은 장치(settleRecurringMonthEndAfterSave: 말일·반영한 달 표식·예약 실행 확인, 같은 기록이 있으면 넣지 않음)라 두 번
      // 넣지 않는다. 말일이 아니거나 이미 넣은 달이면 저장소를 부르지 않고 돌아간다.
      if (existing && !recurringRuleRevMatchesV229159(existing, sentRevV229159)) {
        if (!recurringRuleSaveUnchangedV229159(existing, row)) { changedElsewhereV229159 = true; return; }
        await settleRecurringMonthEndAfterSave(env, householdId, { ...existing, ...row }, { path: "/admin/recurring/save" });
        return;
      }
      // V22.9.76 감사 D-10: 놓친 지난달 몫은 고치기 전 값으로 먼저 넣고, 고친 값은 다음 반영부터 쓴다.
      const settledV229169 = {};
      if (existing) { await settleRecurringBeforeEdit(env, householdId, existing, row, settledV229169); assertFresh(); }
      // V22.9.76 감사 D-25: 두 번 보낸 같은 새 항목은 한 번만 만든다.
      if (!ruleId && await findRecentDuplicateRecurringRule(env, householdId, row)) return;
      // V22.9.169 R-1(12-13 Codex 정밀 검토 R01): 고치기도 고친 뒤의 값으로 이번 달 확인을 한다(만들 때와 같은 규칙 — my/settings-page.js
      // markRecurringAppliedOnEditV229169). 저장 안내(다른 참여자 이름의 같은 기록)대로 지출자를 맞추면 이번 달은 반영된 것으로 둔다 — 예전에는 새 항목에만 확인해
      // 다음 자동 반영이 같은 달을 한 번 더 넣었다. 표식은 아래 PATCH 가 함께 쓴다.
      if (existing) { await markRecurringAppliedOnEditV229169(env, householdId, existing, row, settledV229169); assertFresh(); }
      // V22.9.122 T-1(출시 전 점검 2026-11-14): 새 규칙은 저장된 행(id)을 돌려받고, 말일 예약 실행 뒤에 만들거나 다시 켠 규칙의 이번 달 몫을 저장 직후 넣는다
      // (예전에는 넣을 실행이 없어 빠졌다. 말일이 아닌 날은 아무것도 하지 않고 예전처럼 다음 날 실행이 넣는다).
      const written = await supabase(env, ruleId ? `/rest/v1/accountbook_recurring?id=eq.${encodeURIComponent(ruleId)}&household_id=eq.${encodeURIComponent(householdId)}` : "/rest/v1/accountbook_recurring", { method: ruleId ? "PATCH" : "POST", headers: { Prefer: ruleId ? "return=minimal" : "return=representation" }, body: JSON.stringify(row) });
      if (!ruleId) inserted = true;
      if (!ruleId && Array.isArray(written) && written[0]?.id) addedId = String(written[0].id);
      monthEndV229169 = await settleRecurringMonthEndAfterSave(env, householdId, ruleId ? { ...existing, ...row } : (Array.isArray(written) ? written[0] : null), { path: "/admin/recurring/save" });
    });
    if (changedElsewhereV229159) return redirectResponse(addQueryToUrl(returnTo, { err: "recurring_changed_elsewhere" }));
    // V22.9.149: 정기 화면에서 새로 만든 항목은 그 줄로 돌아간다(id 를 added 로 함께 보내 ‘방금 추가’ 를 표시한다). 안내 코드는 예전 그대로 recurring_saved 다.
    const toRecurringScreen = Boolean(addedId) && returnTo.startsWith("/reserve-plans?");
    // V22.9.169 R-1(Codex 처음 검토 P2): 그 기록을 남긴 사람을 지금 지출자로 고를 수 없으면(조회 전용·나간 사람 — 위 지출자 자격과 같은 판정) 지출자를 고치라고 하지
    // 않는다(그대로 하면 recurring_spender_ineligible 로 거절된다). 자동 반영이 그대로 진행되니 같은 지출이면 하나를 지워 달라고 알린다.
    const otherPickableV229169 = safeArray(applied.otherMemberIds).some((id) => spenderEligibleAsJob(members, id));
    // V22.9.169 R-1(Codex 재검토 P2): 말일에 저장 직후 이번 달 몫이 이미 들어갔으면 지출자를 고쳐도 두 기록이 남는다 — 하나를 지워 달라는 안내다.
    const monthEndAppliedV229169 = monthEndV229169 === "applied" || monthEndV229169 === "deduplicated";
    const savedCode = inserted && applied.otherMemberRecorded ? (monthEndAppliedV229169 ? "recurring_saved_other_recorded_applied" : otherPickableV229169 ? "recurring_saved_other_recorded" : "recurring_saved_other_recorded_keep") : inserted && applied.recordedThisMonthV229185 ? "recurring_saved_month_recorded" : "recurring_saved";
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
