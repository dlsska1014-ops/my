import fs from "node:fs";
import assert from "node:assert/strict";

const source = fs.readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
let checks = 0;
const ok = (value, message) => { checks += 1; assert.ok(value, message); };

ok(/const APP_VERSION = "V\d+\.\d+\.\d+[-A-Z0-9]*"/.test(source), "stage 1 runtime version is explicit");
ok(source.includes('function buildNavMonthSummary('), "sidebar month summary helper exists");
ok(source.includes('function renderNavMiniCalendar('), "desktop mini calendar renderer exists");
// V22.8.90(지시서 4.2): 좌측 예산 위젯을 제거했다. 중앙 P0 와 같은 숫자를 두 번 말하고
// 있었고, 빈 링크 하나가 사이드바에서 탭 정지점을 차지하고 있었다.
// 지켜야 할 성질은 "예산 사용률을 볼 수 있다"이지 "사이드바에 있다"가 아니다 —
// V22.8.88 에서 그 자리는 홈 P0 가 되었으므로 거기서 확인한다.
ok(!source.includes('function renderNavBudgetUsage('), "sidebar budget widget renderer is gone");
ok(!source.includes('data-ab-nav-budget'), "no sidebar budget markup or client renderer remains");
// V22.8.93(9.3): 사용률 숫자와 게이지 막대에 스크립트가 쓸 값이 붙었다. 지키던
// 성질은 "예산 사용률을 한 곳에서, 홈 P0 에서 말한다"이고 그건 그대로다. 마크업이
// 한 벌만 있는지를 보면 되므로 문구와 값 배선만 견주고 속성은 따지지 않는다.
// V22.9.79 감사 V44 D-12: 예산이 없으면 ‘예산 사용률 0%’를 쓰지 않는다(금액 자리는 이미 ‘예산 미설정’). 문구는 예산이 있을 때만 나온다.
// V22.9.87 V86:V-8: 카드 머리 글자는 보는 달에 따라 budgetHeadLabel(이번 달·지난달·다음 달)이 정한다. 사용률을 한 번만 말하는 자리는 그대로다.
// V22.9.150 홈 개편: 홈 P0 가 새 머리 카드(.hv2Hero)로 바뀌었다. 지키던 성질은 그대로다 — 사용률은 홈 P0 한 곳(.hv2Rate)에서, 예산이 있을 때만
// 말하고(D-12), 카드 머리 글자는 예산이 있으면 예전처럼 budgetHeadLabel 이 정한다(V-8 — 예산이 없는 달의 머리는 ‘이번 달 지출’).
ok(source.includes('<h2 class="hv2Eyebrow" id="hv2HeroT">${escapeHtml(homeHeadV2)}</h2>') && source.includes('const homeHeadV2 = homeSpentHeroV2 ? `${isCurrentMonth ? "이번 달" : budgetMonthName} ${homeSpentBackV2 ? "돌아온 돈" : "지출"}` : budgetHeadLabel;'), "the P0 head still comes from budgetHeadLabel when a budget exists");
ok(source.includes('${budgetTotal ? `<span class="hv2Rate">예산 사용률 <b data-ab-num="${budgetUsedRatio}" data-ab-num-style="percent">${displayBudgetPercent}%</b></span>` : ""}'), "budget usage is stated once, in the home P0");
ok((source.match(/예산 사용률 <b data-ab-num/g) || []).length === 1 && !source.includes('예산 사용률 <span data-ab-num'), "the usage sentence exists exactly once");
// V22.9.86 T-12: 이번 달·예산이 있으면 게이지에 오늘 표시 값(--ab-today, 경과율)을 단다. 채움 막대는 그대로다.
// V22.9.150 홈 개편: 옛 예산 막대(homeProgress)는 홈 P0 에 없다 — 머리 카드의 흐름 그래프가 대신한다(날마다 쌓인 예산 지출 선 + 예산 선 +
// 고르게 쓸 때의 선). T-12 의 ‘오늘 표시’ 는 그래프의 오늘 점(.hv2Dot)이 맡는다.
ok(/\+ homeChartV2\s+\+ `\$\{homeFootV2\}<\/section>`;/.test(source) && source.includes('? renderHomeV2ChartV229150(homePaceV2, {'), "the P0 draws the flow chart where the usage gauge was");
ok(source.includes('(total ? `<line class="hv2Cap" x1="0" y1="${f(y(total))}" x2="1000" y2="${f(y(total))}" vector-effect="non-scaling-stroke"/><line class="hv2Even" x1="0" y1="${f(y(0))}" x2="1000" y2="${f(y(total))}" vector-effect="non-scaling-stroke"/>` : "")') && source.includes('`<i class="hv2Dot" style="left:${dotLeft};top:${dotTop}${rise}"></i></div>`'), "the chart draws the budget line, the even-pace line and today's point");
ok(!source.includes('<div class="homeProgress"${isCurrentMonth'), "the old usage gauge is gone from the home P0");
// V22.9.150 홈 개편: ‘막대 폭 100% 상한’ 의 뜻(예산을 넘겨도 그림이 제 칸을 벗어나지 않는다)은 그래프가 이렇게 지킨다 — 세로 눈금을 예산을 넘긴
// 누계·월말 예상까지 넣어 잡고(선이 그림 안에 든다), 그 위에 얹는 표식(오늘 점·예산 글자)의 자리를 0~100% 로 묶는다.
ok(source.includes('const values = [0, ...series, ...prev, ...path.map((p) => p[1]), total];') && source.includes('const vMax = Math.max(1, ...values);') && source.includes('const pct = (value, of) => `${Math.max(0, Math.min(100, Math.round((value / of) * 1000) / 10))}%`;'), "the chart still keeps overuse inside its box");
ok(source.includes('const displayBudgetPercent = Math.max(0, budgetPercent || 0);'), "the printed rate still shows real overuse above 100 percent");
ok(source.includes('showSidebarDashboard: true, sidebarRows: rows, sidebarBudget: budget'), "app reuses already-fetched rows and budget without a new DB request");
ok(!source.includes('class="abNavDashboard"'), "V22.9.83: the sidebar dashboard (mini calendar) is no longer rendered");
ok(source.includes('class="abNavCalendar"'), "sidebar calendar markup is rendered");
ok(source.includes('new Date(Date.UTC(year, mon - 1, 1)).getUTCDay()'), "calendar weekday offset is computed in the external runtime");
ok(source.includes('for (var b = 0; b < firstDow; b++)'), "calendar renders computed leading blanks");
ok(source.includes('&view=calendar&date=" + encodeURIComponent(date) + "&feed=all#feed'), "calendar date links preserve the existing date-filter flow");
ok(source.includes('const ACCOUNTBOOK_SHELL_CSS_ASSET_PATH = "/assets/accountbook-shell-v229136.css"'), "current release uses a fresh immutable shell asset");
ok(source.includes('const ACCOUNTBOOK_V5_BUNDLE_JS_ASSET_PATH = "/assets/accountbook-v5-v229160.js"'), "current release uses a fresh immutable V5 bundle");
ok(source.includes('"accountbook-shell-v229136-css"'), "current shell has a distinct ETag");
ok(source.includes('body.abV22812Shell{--abNavW:252px}'), "desktop sidebar width follows the design handoff");
ok(source.includes('.abNavCalGrid{display:grid;grid-template-columns:repeat(7'), "mini calendar uses a seven-column grid");
ok(source.includes('.abNavBudget.isWarn'), "warning state style exists");
ok(source.includes('.abNavBudget.isOver'), "over-budget state style exists");
ok(source.includes('body.abV22812Shell.abNavCollapsed .abNavDashboard{display:none!important}'), "collapsed navigation hides the dashboard cleanly");
ok(!source.includes('fetchSidebar'), "stage 1 does not introduce a new sidebar fetch path");

console.log(`V22.8.48 cumulative UIUX stage 1 validation passed: ${checks} checks`);
