import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

ok(/const APP_VERSION = "V\d+\.\d+\.\d+[-A-Z0-9]*"/.test(source), "runtime exposes the V22.8.79 release");

// ---------------------------------------------------------------------------
// P3-①. 수입 대비 사용률 게이지
// ---------------------------------------------------------------------------

// 1~3. V22.9.137 U-13(지시서 7단계 — 홈 단순화): 수입 대비 사용 게이지는 홈에서 뺐다. 그 달 수입·지출은 ‘이번 달 요약’ 카드의 칸이 보이고
// (아래 실제 렌더), 게이지를 그리던 계산(usageIncome·usageRate)과 마크업은 소스에 없다. 홈 구성으로 다시 켜는 칸도 두지 않았다(FOLLOWUP_FINDINGS_V22_9_137).
eq(source.includes("const usageIncome = Math.max(0, Number(stats.totals?.income || 0));"), false, "the income usage gauge is gone (no month-income denominator)");
eq(source.includes("const usageRate = usageIncome > 0 ? Math.round(usageExpense / usageIncome * 100) : 0;"), false, "the income usage rate is no longer computed");
eq(source.includes('<div class="abNavBudgetTrack" role="progressbar" aria-label="수입 대비 사용률"'), false, "the gauge markup is gone");
eq(source.includes("수입을 입력하면 사용률이 표시돼요"), false, "the zero-income fallback copy went with the gauge");

// 4. 이 자리에서 '써도 되는 돈'/일일한도 표기는 사라졌다.
// 주석에는 남아 있어도 되므로 실제로 화면에 나가는 마크업만 본다.
eq(/>오늘 써도 되는 돈</.test(source), false, "the daily allowance label is no longer rendered");
eq(source.includes("남은 ${remainDays}일 × 하루 기준"), false, "the daily allowance sub-label is gone");
eq(source.includes("예산을 설정하면<br/>하루 기준이 생겨요"), false, "the daily allowance fallback link is gone");

// 5. '살까 말까'는 넣지 않는다(금지 사항).
for (const word of ["살까", "buyOrNot", "affordCalculator"]) {
  eq(source.includes(word), false, `the afford calculator term "${word}" is absent`);
}

// ---------------------------------------------------------------------------
// P3-⑧. 일/주/월 트렌드
// ---------------------------------------------------------------------------

// 6. 세 렌더 함수는 호출만 한다.
ok(source.includes("renderReadableDailyTrend(rows, month, trendDrillBase)"), "the daily trend is called, not reimplemented");
ok(source.includes("renderWeeklyTrend(rows, month)"), "the weekly trend is called (V22.9.79 D-16: 주별 탭은 요일별이 아니라 주별 합계)");
ok(source.includes("${renderWeekdayTrend(rows)}"), "the weekday trend is still called from the report page");
ok(source.includes("renderMonthlySeriesChart(monthlyTrend)"), "the monthly chart is called");
ok(source.includes("function renderReadableDailyTrend("), "renderReadableDailyTrend still exists");
ok(source.includes("function renderWeekdayTrend("), "renderWeekdayTrend still exists");
ok(source.includes("function renderMonthlySeriesChart(items = []) {"), "renderMonthlySeriesChart is untouched");

// 7. 전환은 서버측이라 스크립트 없이 동작한다.
ok(source.includes('const trendView = ["daily", "weekly", "monthly"].includes'), "the trend view comes from the query string");
eq(source.includes("data-trend-tab"), false, "the JS show/hide toggle was dropped in favour of server-side links");

// 8. 월별 데이터는 금액만, 최대 6개월, 홈 탭에서만 부른다.
ok(source.includes("Array.from({ length: 6 }, (_, i) => {"), "the monthly trend loads at most six months");
ok(source.includes('url.searchParams.get("tab") !== "transactions"'), "the transactions tab skips the monthly queries");
ok(source.includes('params.set("select", "type,amount");'), "fetchMonthAmountRows still selects amounts only");

// 9. 다크 커버리지. (V22.9.137: .homeUsage 규칙은 1년 캐시 셸 자산에 그대로 남는다 — 홈이 그 칸을 그리지 않아 쓰이지 않을 뿐, 주소를 올릴 까닭이 아니다.)
ok(source.includes('html[data-ab-resolved-theme="dark"] body.abV22812Shell .homeUsage{'), "dark coverage exists for the gauge");
ok(source.includes('html[data-ab-resolved-theme="dark"] body.abV22812Shell .homeTrendSeg a{'), "dark coverage exists for the trend tabs");

// ---------------------------------------------------------------------------
// 실제 렌더
// ---------------------------------------------------------------------------
// V22.9.150: 아래 화면은 모두 2026-07 을 본다. 벽시계로 그리면 그 달이 앞날인 날(2026-07 전)에는 머리 카드 그래프가 없어 정상 화면이 떨어졌다(적용분 Codex).
// 픽스처의 ‘오늘’(2026-07-15 수요일 정오 — 다른 검사가 홈 크기를 재는 날)로 앱 시계를 고정해 7월을 이번 달로 그린다(지난달로 볼 때보다 무거운 화면이라 아래 HTML 예산도 이쪽으로 잰다).
globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-07-15T12:00:00+09:00");
const fixture = await createV2265QaFixture();
const get = (path) => app.fetch(new Request(`https://malhaebook.com${path}`, {
  headers: { cookie: fixture.cookie, "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
}), fixture.env, {});
const hh = "&household_id=house-home";
const selected = (html) => (html.match(/class="homeTrendOn"[^>]*>([^<]*)</) || [])[1];

const base = await (await get(`/app?month=2026-07${hh}`)).text();
// V22.9.0: 기본은 이제 일별 격자다.
//
// 원래 이 자리는 "패널 없이 탭만" 이었고, 이유는 바이트였다 — 일별 격자가 27 KB 라
// 예산을 넘긴다는 것. 그런데 실기기로 열어 보니 홈에서 가장 큰 카드가 늘 비어 있고
// "고르면 열립니다" 만 떠 있었다. 예산이 UX 를 깎고 있었던 자리다.
//
// 무게부터 없앴다. 31칸이 칸마다 style="" 로 같은 CSS 를 700 B 씩 다시 보내고 있었고,
// 그 CSS 를 1년 캐시 셸 자산으로 옮기니 실사용 부하 기준 27,160 B → 7,997 B 가 됐다.
// 그러고 남은 무게만 예산에 반영했다(근거는 validate-deferred-edit-forms 에 있다).
//
// 질의 예산은 그대로다 — 일별 격자는 이미 받아 둔 rows 만 쓰고 새 질의를 하지 않는다.
// 아래 질의 수 단언이 그것을 계속 지킨다.
//
// V22.9.150 홈 개편: 기본 홈은 다시 기간을 고르지 않은 채다. 다만 V22.9.0 앞의 ‘늘 비어 있는 큰 카드’ 가 아니라 맨 아래 접힌 칸(<details> ‘소비 흐름’)이고,
// 날마다 쌓인 흐름은 머리 카드의 그래프(.hv2Chart)가 늘 그린다. 접힌 칸에는 기간 탭 셋과 안내 한 줄만 싣고, 일별·주별·월별을 고르면 그 칸이 열린 채
// 예전 그래프를 그린다(일별 격자 — 날마다 그날 기록으로 가는 링크 — 는 고른 화면에만 있다). 아래 단언은 그 짜임을 본다: 기본 = 접힘·탭 셋·안내·격자 없음,
// 고름 = 열림·그 탭만 고른 표시·안내 없음. 일별 격자의 성질(31칸, 인라인 style 없음)은 일별을 고른 화면에서 그대로 본다.
const weekly = await (await get(`/app?month=2026-07${hh}&trend=weekly`)).text();
const monthly = await (await get(`/app?month=2026-07${hh}&trend=monthly`)).text();
const daily = await (await get(`/app?month=2026-07${hh}&trend=daily`)).text();
const trendBlock = (html) => (html.match(/<details class="homeInsights hv2Trend"[\s\S]*?<\/details>/) || [""])[0];
eq(selected(base), undefined, "기본 홈은 기간을 고르지 않은 채다(소비 흐름 칸이 접혀 있다)");
ok(trendBlock(base).startsWith('<details class="homeInsights hv2Trend"><summary>소비 흐름</summary>'), "기본 홈의 소비 흐름 칸은 접힌 <details> 다");
// V22.9.150: 고정한 시계대로 7월을 이번 달로 그렸는지도 여기서 함께 본다(지난달로 그린 그래프에는 is-past 가 붙는다).
ok(!base.includes('class="readableTrendGrid"') && base.includes('<figure class="hv2Chart') && !/<figure class="hv2Chart[^"]* is-past"/.test(base), "기본 화면은 일별 격자를 싣지 않고, 날마다 쌓인 흐름은 머리 카드 그래프가 그린다(7월을 이번 달로 본다)");
ok(daily.includes('class="readableTrendGrid"') && (daily.match(/class="dailyCell/g) || []).length === 31, "일별을 고르면 일별 격자 31칸이 실제로 있다");
ok(trendBlock(base).includes('<div class="homeTrendPanel"><p class="homeTrendHint">보고 싶은 기간을 고르면 그래프가 열립니다.</p></div>'), "접힌 칸에는 기간을 고르라는 안내 한 줄만 있다");
ok([weekly, monthly, daily].every((html) => trendBlock(html).startsWith('<details class="homeInsights hv2Trend" open>') && !html.includes("보고 싶은 기간을 고르면")), "기간을 고르면 그 칸이 열린 채 오고 안내 문구는 없다");
// 인라인 style 을 걷어낸 것이 되돌아오면 여기서 걸린다 — 칸마다 style="" 을 다시
// 붙이는 순간 27 KB 가 돌아온다(V22.9.150: 격자가 있는 일별 화면에서 본다).
eq((daily.match(/class="dailyCell[^"]*" style=/g) || []).length, 0, "일별 칸은 인라인 style 을 다시 달지 않는다");
ok(base.includes("homeTrendSeg"), "the period tabs are always present");
eq((trendBlock(base).match(/<a href="\/app\?month=2026-07&amp;household_id=house-home&amp;trend=(?:daily|weekly|monthly)#homeTrend">/g) || []).length, 3, "접힌 칸의 기간 탭 셋은 모두 고를 수 있는 링크다");
// V22.9.137 U-13: 게이지 대신 ‘이번 달 요약’ 카드가 그 달 지출과 수입을 그대로 보인다(비율은 적지 않는다).
eq(base.includes("수입 대비 사용"), false, "the usage gauge no longer renders");
eq(/<em>7%<\/em>/.test(base), false, "no income usage rate on the home");
ok(base.includes('<div><dt>지출</dt><dd><b data-ab-num-unit="원">248,600</b><small>원</small></dd></div>') && base.includes('<div><dt>수입</dt><dd><b data-ab-num-unit="원">3,380,000</b><small>원</small></dd></div>'), "the summary card shows the month's spend and income");

eq(selected(weekly), "주별", "the weekly view is selectable");
eq(selected(monthly), "월별", "the monthly view is selectable");
eq(selected(daily), "일별", "the daily view is selectable");

// 잘못된 값은 조용히 기본으로 되돌아간다(오류를 내지 않는다). 기본이 "빈 패널"에서
// "일별"로 바뀌었으므로 되돌아가는 자리도 함께 옮긴다 — 지키는 성질은 그대로다.
// V22.9.150 홈 개편: 기본이 ‘접힌 칸’ 이 됐으므로 되돌아가는 자리도 그곳이다 — 고른 탭이 없고, 소비 흐름 칸이 기본 홈의 것과 글자까지 같다.
const bogusResponse = await get(`/app?month=2026-07${hh}&trend=zzz`);
const bogus = await bogusResponse.text();
eq(bogusResponse.status, 200, "an unknown trend value does not error");
eq(selected(bogus), undefined, "an unknown trend value falls back to the default view");
eq(trendBlock(bogus), trendBlock(base), "잘못된 값의 소비 흐름 칸은 기본 홈의 접힌 칸과 같다");

// 한 번에 한 패널만 그린다(셋을 다 그리면 예산을 넘는다).
eq((weekly.match(/class="homeTrendPanel"/g) || []).length, 1, "only the selected panel is rendered");
// 월별 6개월 질의는 그 뷰를 고를 때만 돈다(홈 기본 질의 수 9회를 지키기 위해).
ok(source.includes('url.searchParams.get("trend") === "monthly"'), "the six-month query only runs for the monthly view");

// 기본 홈은 예산 안에 있어야 한다(AGENTS.md 필수 보호 기준).
const budget = 47104;
for (const [label, html] of [["default", base], ["weekly", weekly], ["monthly", monthly], ["daily", daily]]) {
  ok(Buffer.byteLength(html) <= budget, `${label} home stays within the HTML budget (${Buffer.byteLength(html)}B)`);
}

// V22.9.0: 여기 있던 단언은 "일별은 예산보다 무겁다" 였다. 그게 사실이었기 때문에
// 기본으로 켤 수 없었고, 그래서 홈의 큰 카드가 늘 비어 있었다. 인라인 style 을
// 걷어낸 지금 일별은 더 이상 예산 밖이 아니다 — 그래서 위 반복문에 함께 넣었다.
//
// 지키던 성질("일별이 조용히 더 커지지 않는다")은 없애지 않고 더 조인다. 절대값
// 상한 대신 **가장 가벼운 뷰와의 차이**로 재면, 홈 전체가 커져도 이 격자 자체가
// 다시 뚱뚱해지는 것만 골라서 잡는다. 인라인 style 이 돌아오면 이 차이가 27 KB 로
// 튀므로 여기서 걸린다.
const dailyBytes = Buffer.byteLength(daily);
const dailyCost = dailyBytes - Buffer.byteLength(monthly);
ok(dailyCost > 0, `일별 격자는 실제로 무언가를 그린다 (${dailyCost}B)`);
ok(dailyCost < 6 * 1024, `일별 격자 31칸이 6 KiB 안에 들어온다 (${dailyCost}B)`);
// V22.9.150 홈 개편: 이제 가장 가벼운 화면은 접힌 기본 홈이다 — 그래프를 싣지 않으므로 기간을 고른 어느 화면보다 가볍다.
const baseBytes = Buffer.byteLength(base);
ok([weekly, monthly, daily].every((html) => Buffer.byteLength(html) > baseBytes), `접힌 기본 홈은 기간을 고른 화면보다 가볍다 (${baseBytes}B)`);

// 거래내역 탭은 트렌드를 그리지 않고 월별 질의도 하지 않는다.
const tab = await (await get(`/app?month=2026-07&tab=transactions${hh}`)).text();
eq(tab.includes("homeTrendSeg"), false, "the transactions tab renders no trend toggle");

console.log(`PASS: V22.8.79 home trend and income usage (${checks} checks)`);
