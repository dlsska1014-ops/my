import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app, { budgetSummary } from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

ok(/const APP_VERSION = "V\d+\.\d+\.\d+[-A-Z0-9]*"/.test(source), "runtime exposes the V22.8.81 release");

// ---------------------------------------------------------------------------
// 1. 분류별 예산만 잡은 달의 거짓 초과 경보
//   식비 예산 50만원만 잡아 두면 예전에는 "이번 달 전체 지출 ÷ 식비 예산" 이 되어
//   여행비까지 얹힌 채 200% 초과 경보가 떴다. 예산을 잡은 분류의 지출만 견준다.
// ---------------------------------------------------------------------------

ok(source.includes('const basis = categoryBudgetTotal ? "category" : "total";'), "budgetSummary records which basis it used");
// V22.8.92: 합계를 만드는 방식이 한 번 더 좁아졌다 — 예산 행이 아니라 **분류 이름**
// 을 훑는다. 같은 분류의 예산 행이 둘이면 그 분류의 지출이 두 번 더해져 사용액이
// 실제 지출보다 커졌고, 남은 예산은 그만큼 작게 나왔다. V22.8.81 이 지키려던
// "예산을 잡은 분류의 지출만 견준다"는 그대로이고, 중복만 사라진다.
// V22.9.52: legacy compatibility expands the covered set. Protect the original
// behavior directly instead of pinning the old exact-category implementation.
const scoped = budgetSummary(
  [{ type: "expense", category: "식비", amount: 100 }, { type: "expense", category: "외식", amount: 50 }, { type: "expense", category: "여행", amount: 900 }],
  [{ category: "식비", amount: 500 }, { category: "식비", amount: 500 }, { category: "외식", amount: 200 }],
);
ok(scoped.budgetedExpense === 150 && scoped.uncoveredExpense === 900 && scoped.totalBudget === 1200, "the covered union excludes unbudgeted spend and counts duplicate/parent-child transactions once without reducing allocations");
ok(!/categoryBudgets\.reduce\(\(a, b\) => a \+ Number\(byCategory\[b\.category\] \|\| 0\), 0\)/.test(source), "a duplicated budget row can no longer double-count its category");
ok(source.includes("const uncoveredExpense = Math.max(0, expense - budgetedExpense);"), "spend outside the budgeted categories is kept as a separate figure");
ok(source.includes("basis, budgetedExpense, uncoveredExpense,"), "the summary exposes the new fields");
ok(source.includes("remaining: totalBudget ? Math.max(0, totalBudget - budgetedExpense) : 0,"), "the remaining figure uses the budgeted spend");
ok(source.includes("rate: totalBudget ? Math.round(budgetedExpense / totalBudget * 100) : 0,"), "the rate uses the budgeted spend");
ok(source.includes("diff: budgetedExpense - totalBudget,"), "the over/under difference uses the budgeted spend");
// 전체 지출 자체는 계속 들고 있어야 한다. 다른 화면이 이 값을 쓴다.
ok(source.includes("totalBudget, explicitTotalBudget, categoryBudgetTotal, expense,"), "the raw total expense is still exposed");

// 소비자 4곳이 모두 같은 기준을 쓴다(한 곳이라도 빠지면 화면마다 숫자가 달라진다).
ok(source.includes("const budgetUsed = Number(budget.budgetedExpense ?? stats.totals.expense ?? 0);"), "the home gauge uses the budgeted spend");
ok(source.includes("const spent = Number(budget.budgetedExpense ?? budget.expense ?? 0);"), "the budget alert model uses the budgeted spend");
ok(source.includes("const budgetedExpense = Number(budget.budgetedExpense ?? expense);"), "the report dashboard uses the budgeted spend");
ok(source.includes("info = budgetStageInfo(summary.budgetedExpense, summary.totalBudget);"), "the kakao alert line consumes the shared budgeted-category basis");

// 더 작아진 "사용" 숫자가 오해를 부르지 않도록 예산 밖 지출을 따로 적어 준다.
ok(source.includes("예산 잡은 분류 기준 · 예산 밖 지출 ${numberWithCommas(model.budget.uncoveredExpense)}원 별도"), "the alert centre notes the spend outside the budget");

// ---------------------------------------------------------------------------
// 2. 정기 "수입" 인데 납부라고 부르던 문구
// ---------------------------------------------------------------------------

// V22.9.151 계획·리포트 개편: 납부·입금 일정 칸이 줄 문법으로 바뀌었다(옛 카드 renderReserveStatusCards·옛 폼은 지움). 줄마다 읽는 이름이 수입은 입금일, 지출은 납부일이고,
// 추가 칸 머리는 ‘납부·입금 일정 추가’, 날·달 칸 이름은 방향을 가리지 않는 ‘며칠’·‘N번째 달’ 이다(칸 이름 due_day·due_month_N 은 그대로).
ok(source.includes('다음 ${income ? "입금" : "납부"}일'), "reserve rows say 입금일 for income and 납부일 for expense");
ok(source.includes("원 들어올 예정`;"), "the kakao reserve alert says money is coming in for income items");
ok(source.includes("🔔 다가오는 정기 수입·지출"), "the kakao reserve alert header covers both directions");
ok(source.includes("<summary>납부·입금 일정 추가</summary>") && source.includes('<span class="rp2Label">며칠</span><input name="due_day"'), "the add form label covers both directions");
ok(source.includes('<span class="rp2Label">${slot + 1}번째 달</span><select name="due_month_${slot + 1}"'), "the due month label covers both directions");
eq(/납부일<input name="due_day"/.test(source), false, "no expense-only due-day label remains");

// ---------------------------------------------------------------------------
// 3. 탭 이름이 정기지출이라 수입이 빠져 보이던 문제
// ---------------------------------------------------------------------------

ok(source.includes("<h1>정기 수입·지출</h1>"), "the reserve page heading covers both directions");
ok(source.includes("<b>정기 수입·지출</b><span>세금·보험</span>"), "the home shortcut covers both directions");

// ---------------------------------------------------------------------------
// 4. 예산·정기·설정 세 화면의 진입점 통합
//   /my/settings 는 좌측 사이드바에서만 열려 메인 내비에서 도달할 길이 없었다.
// ---------------------------------------------------------------------------

ok(source.includes("function renderMoneyPlanTabs(active = \"budgets\""), "the shared section tab helper exists");
// V22.9.151 계획·리포트 개편: 탭은 둘(이번 달 예산 · 정기 수입·지출)이고 부제가 없다 — 탭 이름이 ‘이번 달’ 과 ‘정기’ 를 가른다. 셋째였던 ‘전체 요약’(/my/settings)은
// 같은 예산 폼을 한 번 더 싣던 화면이라 새 예산 화면이 대신하고, 그 주소는 /budgets 로 303 넘긴다(아래 왕복에서 본다).
ok(source.includes('["budgets", "이번 달 예산", "/budgets"]'), "the monthly budget tab says it applies to this month only");
ok(source.includes('["reserve-plans", "정기 수입·지출", "/reserve-plans"]'), "the recurring tab says it repeats");
ok(!source.includes('"전체 요약", "/my/settings"') && /const MONEY_PLAN_TABS = \[\s*\["budgets", [^\]]*\],\s*\["reserve-plans", [^\]]*\],\s*\];/.test(source), "the settings summary is no longer a third tab (its address hands over to the budget page)");
ok(source.includes("function moneyPlanTabsCss()"), "the tab styling helper exists");
// 새 CSS 는 다크 커버리지를 함께 넣는다(작업지시 금지사항).
// V22.9.151 계획·리포트 개편: 탭과 고른 탭의 색은 셸 토큰(--ab12-text·--ab12-surface — 적용 판에서 안 고른 칸의 --ab12-muted 를 본문 글자로 바꿈, 띠 위 4.30:1)으로 칠해 어두운 테마가 그 토큰을 다시 정하는 것으로 따라가고(아래 왕복에서
// 셸 CSS 의 어두운 테마 토큰을 본다), 탭 바의 바탕만 어두운 테마 규칙을 따로 둔다.
ok(source.includes('html[data-ab-resolved-theme="dark"] .abMoneyPlanTabs{') && source.includes("color:var(--ab12-text,#191f28)!important;text-decoration:none") && source.includes("html[data-ab-resolved-theme] body.abV22812Shell .abMoneyPlanTabs a.on{"), "dark coverage exists for the tabs (shell-ancestor selector beats the shell's dark link rule)");
ok(source.includes(".abMoneyPlanTabs a.on{background:var(--ab12-text,#191f28);color:var(--ab12-surface,#fff)!important"), "dark coverage exists for the active tab");
// 두 화면 모두 같은 탭 바를 그린다(V22.9.151: 세 화면 → 두 화면).
eq((source.match(/\$\{renderMoneyPlanTabs\(/g) || []).length, 2, "both plan pages render the shared tab bar");
eq((source.match(/\$\{moneyPlanTabsCss\(\)\}/g) || []).length, 2, "both plan pages carry the tab styling");

// V22.9.83: 내비게이션은 예산과 정기 수입·지출을 예산·자산 묶음에 따로 싣는다. "예산·정기" 한 항목 아래 정기 화면이 탭으로
// 숨어 있어 사용자가 정기 수입·지출을 찾지 못했다(2026-10-28 지적). 두 화면 위 탭(월별 예산·수입·정기 수입·지출·전체 요약)은 그대로다.
ok(source.includes('["budgets", "예산", `/budgets?month=${encodeURIComponent(month)}${hh}`, "budget"]'), "the sidebar carries the budget entry");
ok(source.includes('{ key: "plan", label: "예산·자산", icon: "budget", items: [["budgets", "예산", `/budgets?month=${encodeURIComponent(month)}${hh}`, "budget"], ["reserve-plans", "정기 수입·지출", `/reserve-plans?month=${encodeURIComponent(month)}${hh}`, "recurring"]'), "the recurring entry sits next to the budget entry, not in the records group");
ok(source.includes('["households", "my-households"], ["settings", "budgets"]') && !source.includes('["reserve-plans", "budgets"]'), "V22.9.83: the 전체 요약 tab lights the budget entry, 정기 수입·지출 lights its own entry");

// 라우트는 하나도 지우지 않는다(금지 사항).
for (const route of ["/reserve-plans", "/my/settings", "/budgets", "/admin/recurring/save", "/admin/recurring/apply", "/admin/recurring/delete", "/admin/reserve-plan/create", "/admin/reserve-plan/update", "/admin/reserve-plan/delete"]) {
  ok(source.includes(`"${route}"`), `${route} is preserved`);
}

// 키워드 편집기 중복 제거: /keyword-guide 한 곳만 남는다.
// 정의 1회 + 호출 1회 = 2. 호출이 2회가 되는 순간 편집기가 다시 두 곳에 붙은 것이다.
eq((source.match(/renderKeywordBulkEditor\(/g) || []).length, 2, "only one page mounts the keyword editor");
// V22.9.151 계획·리포트 개편: 키워드 관리로 가던 링크가 있던 ‘전체 요약’ 화면은 예산 화면으로 넘어간다. 키워드 관리 한 곳(/keyword-guide)은 메뉴의 ‘분류·키워드’ 항목이 가리킨다.
ok(source.includes("const cat = `/keyword-guide?month=${encodeURIComponent(month)}${hh}`;") && source.includes('["categories", "분류·키워드", cat, "tag"]'), "the menu points at the single keyword home");
ok(source.includes("function renderKeywordBulkEditor("), "the keyword editor itself is untouched");

// ---------------------------------------------------------------------------
// 5. 부부 전용으로 읽히던 정산 메뉴 이름
// ---------------------------------------------------------------------------

ok(source.includes('["settlement", "정산", `/settlement-summary?month=${encodeURIComponent(month)}${hh}`, "settlement"]'), "the settlement entry no longer assumes a couple (V22.9.83: 이름은 화면 제목과 같은 '정산')");
eq(source.includes("부부 정산"), false, "no couple-only settlement label remains");

// ---------------------------------------------------------------------------
// 실제 왕복
// ---------------------------------------------------------------------------
const fixture = await createV2265QaFixture();
const get = (path, init = {}) => app.fetch(new Request(`https://malhaebook.com${path}`, {
  ...init,
  headers: { cookie: fixture.cookie, ...(init.headers || {}) },
}), fixture.env, {});

// 사용자가 실제로 겪은 상황을 그대로 만든다.
//   식비 예산 500,000원만 설정 · 식비 지출 100,000원 · 예산 없는 여행 지출 900,000원
fixture.db.accountbook_budgets.push({ id: "b81-food", household_id: "house-home", month: "2026-08", category: "식비", amount: 500000, created_at: "2026-08-01T00:00:00.000Z" });
fixture.db.transactions.push(
  { id: "tx81-food", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-08-03", type: "expense", amount: 100000, category: "식비", memo: "장보기", payment_method: "국민카드", source: "web", raw_text: "장보기 100000" },
  { id: "tx81-trip", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-08-04", type: "expense", amount: 900000, category: "여행", memo: "항공권", payment_method: "국민카드", source: "web", raw_text: "항공권 900000" },
);

const alertsHtml = await (await get("/budget-alerts?month=2026-08&household_id=house-home")).text();
const metric = (label) => (alertsHtml.match(new RegExp(`<span>${label}</span><b>([^<]*)</b>`)) || [])[1];
eq(metric("예산 사용률"), "20%", "the rate compares the budgeted category only (100,000 / 500,000)");
eq(metric("월 전체 등록액"), "100,000원", "the spend figure counts only the budgeted category, including future monthly records");
eq(metric("남은 예산"), "400,000원", "the remaining budget is not eaten by unbudgeted spend");
eq(/예산 초과/.test(alertsHtml), false, "no false over-budget alarm is raised");
ok(alertsHtml.includes("예산 밖 지출 900,000원 별도"), "the unbudgeted spend is disclosed instead of hidden");

// 총액(__total) 예산만 있는 달은 예전 그대로 전체 지출을 견준다.
fixture.db.accountbook_budgets.push({ id: "b81-total", household_id: "house-home", month: "2026-09", category: "__total", amount: 1000000, created_at: "2026-09-01T00:00:00.000Z" });
fixture.db.transactions.push({ id: "tx81-sep", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-09-02", type: "expense", amount: 400000, category: "여행", memo: "숙소", payment_method: "국민카드", source: "web", raw_text: "숙소 400000" });
const totalHtml = await (await get("/budget-alerts?month=2026-09&household_id=house-home")).text();
const totalMetric = (label) => (totalHtml.match(new RegExp(`<span>${label}</span><b>([^<]*)</b>`)) || [])[1];
eq(totalMetric("예산 사용률"), "40%", "a total-only budget still compares the whole month's spend");
eq(totalHtml.includes("예산 밖 지출"), false, "a total-only budget has no spend outside the budget");

// 두 화면이 서로를 가리키고, 현재 탭만 켜진다.
// V22.9.151 계획·리포트 개편: 탭은 둘이고(고른 탭 글은 <b> 없이 링크 글 그대로), ‘전체 요약’(/my/settings)은 같은 달·가계부 질의로 /budgets 에 303 넘긴다.
let budgetsHtml = "";
for (const [path, activeLabel] of [
  ["/budgets?month=2026-08&household_id=house-home", "이번 달 예산"],
  ["/reserve-plans?month=2026-08&household_id=house-home", "정기 수입·지출"],
]) {
  const res = await get(path);
  eq(res.status, 200, `${path} renders`);
  const html = await res.text();
  if (path.startsWith("/budgets")) budgetsHtml = html;
  ok(html.includes('class="abMoneyPlanTabs"'), `${path} shows the section tabs`);
  ok(html.includes(".abMoneyPlanTabs a.on{"), `${path} ships the tab styling`);
  eq((html.match(/class="on" aria-current="page">([^<]*)<\/a>/) || [])[1], activeLabel, `${path} marks its own tab as current`);
  const tabs = (html.match(/<nav class="abMoneyPlanTabs"[^>]*>([\s\S]*?)<\/nav>/) || [])[1] || "";
  for (const target of ["/budgets?", "/reserve-plans?"]) {
    ok(tabs.includes(target), `${path} links to ${target}`);
  }
  eq((tabs.match(/<a /g) || []).length, 2, `${path} shows exactly the two plan tabs`);
  eq(tabs.includes("/my/settings?"), false, `${path} no longer offers the settings summary tab`);
}
const settingsRes = await get("/my/settings?month=2026-08&household_id=house-home");
eq(settingsRes.status, 303, "/my/settings hands over to the budget page");
const settingsTo = new URL(settingsRes.headers.get("location") || "", "https://malhaebook.com");
eq(`${settingsTo.pathname}|${settingsTo.searchParams.get("month")}|${settingsTo.searchParams.get("household_id")}`, "/budgets|2026-08|house-home", "/my/settings keeps the same month and household");

// 설정 화면에서 키워드 편집기가 사라지고 링크만 남았다.
// V22.9.151 계획·리포트 개편: 그 주소가 닿는 예산 화면도 키워드 편집기를 싣지 않고, 메뉴의 ‘분류·키워드’ 로 키워드 관리 한 곳을 가리킨다.
const settingsHtml = await (await get(`${settingsTo.pathname}${settingsTo.search}`)).text();
ok(settingsHtml.includes("/keyword-guide?month=2026-08&amp;household_id=house-home") || settingsHtml.includes("/keyword-guide?month=2026-08&household_id=house-home"), "the page /my/settings lands on links to the keyword manager");
eq(settingsHtml.includes("/my/category-keywords/bulk-save"), false, "the duplicate keyword editor is gone from settings");
// 어두운 테마가 탭 색 토큰을 다시 정한다(탭은 토큰으로만 칠한다 — 위 소스 단언).
const shellCssPath = (budgetsHtml.match(/<link rel="stylesheet" href="(\/assets\/accountbook-shell-v\d+\.css)"\/?>/) || [])[1] || "";
const shellCss = shellCssPath ? await (await get(shellCssPath)).text() : "";
const darkTokens = (shellCss.match(/html\[data-ab-resolved-theme="dark"\] body\.abV22812Shell\{[^}]*\}/g) || []).join("");
ok(/--ab12-text:#[0-9a-f]{3,6}[;}]/.test(darkTokens) && /--ab12-surface:#[0-9a-f]{3,6}[;}]/.test(darkTokens) && /--ab12-muted:#[0-9a-f]{3,6}[;}]/.test(darkTokens), `the dark theme redefines the tab colour tokens (${shellCssPath})`);
const keywordHtml = await (await get("/keyword-guide?month=2026-08&household_id=house-home")).text();
ok(keywordHtml.includes("/my/category-keywords/bulk-save"), "the keyword manager still carries the editor");

// 정산은 부부를 벗어났다. V22.9.83: 정기 수입·지출은 예산 옆의 제 항목으로 돌아왔고(예산·정기 하나에 숨던 것),
// 정산 항목 이름은 화면 제목과 같은 '정산'이다.
const homeHtml = await (await get("/app?month=2026-08&household_id=house-home")).text();
eq(homeHtml.includes("예산·정기"), false, "the nav no longer hides the recurring screen under 예산·정기");
ok(homeHtml.includes('data-key="reserve-plans"'), "the nav carries the recurring entry next to the budget entry");
eq(homeHtml.includes("부부 정산"), false, "the couple-only label is gone from the nav");
ok(/<a data-key="settlement"[^>]*>[\s\S]*?<span>정산<\/span><\/a>/.test(homeHtml), "the settlement entry keeps a neutral name");
ok(homeHtml.includes("/reserve-plans?"), "the home still offers a shortcut to the recurring page");

// 정기 화면에서 수입 항목은 입금이라고 말한다.
const created = await get("/admin/reserve-plan/create", {
  method: "POST",
  body: new URLSearchParams({ household_id: "house-home", month: "2026-08", name: "월세수입", amount: "600000", type: "income", is_recurring: "1", recurrence: "monthly", due_day: "5", category: "기타수입" }),
  headers: { "content-type": "application/x-www-form-urlencoded" },
});
eq(created.status, 303, "an income plan can be created");
const reserveHtml = await (await get("/reserve-plans?month=2026-08&household_id=house-home")).text();
ok(reserveHtml.includes("다음 입금일"), "an income plan says 입금일");
ok(reserveHtml.includes("다음 납부일"), "an expense plan still says 납부일");

// 홈 HTML 예산은 그대로 지킨다.
ok(Buffer.byteLength(homeHtml) < 47104, `home HTML stays within budget (${Buffer.byteLength(homeHtml)}B)`);

console.log(`PASS: V22.8.81 budget basis, income wording and IA merge (${checks} checks)`);
