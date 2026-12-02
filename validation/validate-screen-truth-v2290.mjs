// V22.9.0 — 화면이 데이터와 **반대말을 하지 않는다**.
//
// 이 파일이 왜 새로 필요했는지부터.
//
// 직전 릴리스에서 자동 검사는 4,188개였고 전부 통과했다. 그런데 실기기로 홈을 열어
// 보니 이런 상태였다:
//   · 예산을 384% 쓴 화면의 게이지가 **성공색으로 가득** 차 있었다. 바로 아래 빨간
//     글씨는 "예산을 5,564,189원 넘겼어요" 라고 말하고 있었다. 색과 글자가 서로
//     반대말을 했고, 사람은 색을 먼저 믿는다.
//   · 카테고리 비율이 "식 식비" · "기 기타" · "기 카드값" 으로 찍혔다. categoryEmoji
//     라는 이름의 함수가 이모지가 아니라 한글 한 글자를 돌려주는데, 그 이름을 믿고
//     이름 앞에 붙인 결과다. "기 카드값" 은 중복을 넘어 거짓이다(카드값은 어느
//     규칙에도 안 걸려 "기타"의 기 가 붙었다).
//   · 홈에서 가장 큰 "소비 흐름" 카드의 기본 상태가 빈 화면이었다.
//   · 같은 챌린지가 본문과 사이드바에 두 번 그려졌다.
//
// 4,188개가 이걸 하나도 못 잡은 이유는 단순하다. **전부 "그 문자열이 응답에 있는가"만
// 봤다.** 있는지는 봤지만 맞는지는 아무도 안 봤다. 통과 개수를 늘린 것이 화면이 맞다는
// 뜻이 아니었다.
//
// 그래서 이 파일은 개수가 아니라 **성질**을 본다. 셋뿐이다:
//   1) 색이 뜻과 같은 말을 한다 — 100% 를 넘긴 게이지는 강조색이 아니다.
//   2) 라벨이 데이터를 그대로 말한다 — 없는 접두사를 지어내지 않는다.
//   3) 같은 정보를 한 화면에 두 번 그리지 않는다.
//
// 개별 사례가 아니라 성질로 적었으므로, 같은 실수가 다른 화면·다른 이름으로 들어와도
// 여기서 걸린다.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const ORIGIN = "https://malhaebook.com";

ok(/const APP_VERSION = "V\d+\.\d+\.\d+[-A-Z0-9]*"/.test(source), "런타임이 V22.9.0 을 알린다");

// V22.9.150 홈 개편: 새 머리 카드는 보는 달이 이번 달인지 지난 달인지에 따라 그리는 것이 다르다(상태 표·속도 문장·그래프의 오늘 점). 실제 시계에
// 기대지 않게, 이번 달로 볼 때(7/15)와 지난 달로 볼 때(8/15)의 모습은 시계를 잠깐 고정하고 받는다(끝나면 되돌린다).
async function atClock(ymd, task) {
  const before = globalThis.__AB_QA_FIXED_NOW_MS;
  globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${ymd}T12:00:00+09:00`);
  try { return await task(); } finally { globalThis.__AB_QA_FIXED_NOW_MS = before; }
}

// 예산을 크게 넘긴 가계부를 만든다. 정상 범위만 재면 "초과일 때 어떻게 보이는가" 는
// 영원히 재지 않게 된다 — 실제로 그래서 384% 화면이 초록으로 남아 있었다.
// V22.9.137 U-13: 홈 구성을 저장하지 않은 홈은 리포트 카드가 꺼진 것이 기본이다 — ‘예산 항목’ 카드의 초과 상태는 네 장을 켠 가계부(homeReports)로 본다.
const overFixture = await createV2265QaFixture({ homeReports: true });
let overHome = "";
let overHomeNow = "";
let overHomePast = "";
let overBudgets = "";
let overBudgetsNow = "";
try {
  for (let index = 0; index < 40; index += 1) {
    overFixture.db.transactions.push({
      id: `over-${index}`, household_id: "house-home", user_id: "user-bin",
      transaction_date: "2026-07-10", type: "expense", amount: 200000,
      category: "식비", memo: "예산 초과 재현", payment_method: "현금", source: "web",
      created_at: "2026-07-10T09:00:00.000Z",
    });
  }
  const get = async (path) => {
    const response = await app.fetch(new Request(`${ORIGIN}${path}`, { headers: { cookie: overFixture.cookie, "user-agent": "Mozilla/5.0" } }), overFixture.env, {});
    eq(response.status, 200, `${path} 가 렌더된다`);
    return response.text();
  };
  overHome = await get("/app?month=2026-07&household_id=house-home");
  overHomeNow = await atClock("2026-07-15", () => get("/app?month=2026-07&household_id=house-home"));
  overHomePast = await atClock("2026-08-15", () => get("/app?month=2026-07&household_id=house-home"));
  // V22.9.151 계획·리포트 개편: 예산 화면도 이번 달로 볼 때(7/15)와 지난 달로 볼 때(8/15 — 예전에는 실제 시계로 늘 지난 달)를 시계를 고정해 받는다.
  overBudgetsNow = await atClock("2026-07-15", () => get("/budgets?month=2026-07&household_id=house-home"));
  overBudgets = await atClock("2026-08-15", () => get("/budgets?month=2026-07&household_id=house-home"));
} finally {
  overFixture.restore();
}

// ---------------------------------------------------------------------------
// 1) 색이 뜻과 같은 말을 한다
// ---------------------------------------------------------------------------
// 픽스처가 실제로 초과 상태인지 먼저 확인한다. 초과가 아닌 화면에서 "초과 표시가 없다"
// 는 언제나 통과하므로, 그 통과는 아무것도 뜻하지 않는다.
// V22.9.150 홈 개편: 사용률은 새 머리 카드(.hv2Hero)의 .hv2Rate 가 말한다(옛 homeBudgetTop 의 em > span).
const usageRateOf = (html) => Number((html.match(/<span class="hv2Rate">예산 사용률 <b[^>]*>(\d+)%/) || [])[1] || 0);
const overRate = usageRateOf(overHome);
ok(overRate > 100, `픽스처가 실제로 예산을 넘겼다 (${overRate}%)`);
ok(usageRateOf(overHomeNow) === overRate && usageRateOf(overHomePast) === overRate, "이번 달로 보든 지난 달로 보든 같은 사용률이다(같은 가계부·같은 달)");

// V22.9.150 홈 개편: 홈 P0 는 새 머리 카드다. 초과는 카드의 상태(is-over — 쌓인 지출 선·오늘 점이 초과색), 상태 표(.hv2Chip.is-over), 문장
// (.hv2Say.is-over)이 함께 말한다 — 색만이 아니라 글로도 말한다. 먼저 이번 달로 볼 때(시계 7/15).
ok(/<section class="hv2Card hv2Hero is-over"/.test(overHomeNow), "홈 P0(머리 카드)가 초과 상태를 단다");
ok(overHomeNow.includes('<span class="hv2Chip is-over">예산을 넘었어요</span>'), "상태 표가 초과를 글로도 말한다");
ok(/<div class="hv2Say is-over"><p[^>]*>예산을 [\d,]+원 넘었어요\./.test(overHomeNow), "문장이 넘은 금액을 말한다");
// 그래프도 같은 말을 한다: 예산을 넘긴 달은 쌓인 지출 선의 끝이 예산 선보다 위에 있다(세로 값은 위가 0). 넘긴 금액이 아무리 커도 선과 오늘 점은
// 그림 칸(0~100) 안에 있다 — 옛 게이지의 ‘막대 폭 100% 상한’ 이 지키던 것이다.
const chartShape = (html) => {
  const cap = Number((html.match(/<line class="hv2Cap" x1="0" y1="([\d.]+)"/) || [])[1]);
  const ys = [...((html.match(/<path class="hv2Line" d="([^"]*)"/) || [])[1] || "").matchAll(/[ML]([\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]));
  const dot = (html.match(/<i class="hv2Dot" style="left:(-?[\d.]+)%;top:(-?[\d.]+)%/) || []).slice(1).map(Number);
  return { cap, ys, end: ys[ys.length - 1], dot };
};
const overChart = chartShape(overHomeNow);
ok(Number.isFinite(overChart.cap) && overChart.ys.length > 1 && overChart.end < overChart.cap, `초과한 달은 쌓인 지출 선이 예산 선 위로 올라가 있다 (선 끝 ${overChart.end} · 예산 선 ${overChart.cap})`);
ok(overChart.ys.every((y) => y >= 0 && y <= 100) && overChart.dot.length === 2 && overChart.dot.every((p) => p >= 0 && p <= 100), "넘긴 금액이 커도 선과 오늘 점은 그림 칸 안에 있다");
// 그리고 지난 달로 볼 때(시계 8/15) — 이 단언이 지금까지 보던 화면이다(이 검사의 7월은 실제 시계로 지난 달이었다). 옛 홈은 지난 달에도 초과 게이지를
// 초과색으로 칠했고, 같은 화면의 ‘예산 항목’ 카드와 예산 화면(바로 아래 단언들)은 지금도 지난 달의 초과 상태를 단다.
// V22.9.150 홈 개편: 새 머리 카드는 이번 달이 아니면 상태를 달지 않아(mobile-home.js 의 homeHeroStateV2 — !isCurrentMonth) 사용률 671% 인 달의
// 쌓인 지출 선이 보통 색으로 그려지고 초과를 말하는 글도 없다. 옛 모양 탓이 아니라 새 홈의 동작이라 단언을 그대로 남긴다(제품 쪽 판단이 필요하다 —
// 지금은 여기서 떨어진다).
ok(/<section class="hv2Card hv2Hero is-over"/.test(overHomePast), "홈 P0(머리 카드)가 지난 달을 볼 때도 초과 상태를 단다");
ok(/class="homeReport isOver"/.test(overHome) && /class="homeReport isOver"/.test(overHomePast), "예산 항목 리포트 카드가 초과 상태를 단다");
// V22.9.151 계획·리포트 개편: 예산 화면 P0 는 새 머리 카드(.pl2Hero)다. 초과는 카드 상태(is-over), 상태 표(.k2Chip.is-over), 문장(‘예산 N원보다 M원 더 썼어요’)이
// 함께 말한다. 분류 카드(usageCard)는 분류별 한도 목록의 한 줄(.pl2Row)이 됐고, 넘은 줄은 is-over + 글 표 ‘초과’ + ‘N원 넘음’ 이다. 넘은 금액은 쓴 돈 − 예산이다.
for (const [when, html] of [["이번 달로 볼 때", overBudgetsNow], ["지난 달로 볼 때", overBudgets]]) {
  ok(/<section class="k2Card pl2Hero is-over"/.test(html), `예산 화면 P0 히어로가 초과 상태를 단다(${when})`);
  const say = html.match(/<p class="pl2Say has-won">예산 <b>([\d,]+)원<\/b>보다 <mark>([\d,]+)원<\/mark> 더 썼어요\.<\/p>/) || [];
  const lane = html.match(/<div class="pl2Lane is-out is-over"><div class="pl2LaneTop"><span>지출 예산<\/span><span><b data-ab-num-unit="원">([\d,]+)<\/b> \/ ([\d,]+)원<\/span>/) || [];
  const won = (text) => Number(String(text || "").replace(/,/g, ""));
  ok(html.includes('<span class="k2Chip is-over">예산을 넘었어요</span>') && say.length === 3 && lane.length === 3 && won(say[1]) === won(lane[2]) && won(say[2]) === won(lane[1]) - won(lane[2]) && won(say[2]) > 0,
    `예산 화면이 초과를 글로도 말하고 넘은 금액이 쓴 돈 − 예산이다(${when} — ${say[1]} / ${say[2]} · 막대 ${lane[1]} / ${lane[2]})`);
  const foodRow = (html.match(/<li class="pl2Row[^"]*"><div class="pl2RowTop"><b>식비[\s\S]*?<\/li>/) || [""])[0];
  const foodNums = (foodRow.match(/<strong data-ab-num-unit="원">([\d,]+)<\/strong> \/ ([\d,]+)원[\s\S]*?([\d,]+)원 넘음 · [\d,]+%/) || []).slice(1).map(won);
  ok(foodRow.startsWith('<li class="pl2Row is-over">') && foodRow.includes('<em class="pl2Tag">초과</em>') && foodNums.length === 3 && foodNums[2] === foodNums[0] - foodNums[1] && foodNums[2] > 0, `분류별 사용 카드가 초과 상태를 단다(${when} — ${foodNums.join(" / ")})`);
}
// 상태를 달았으면 색이 닿아야 한다: 예산 화면이 링크한 공용 화면 CSS(/assets/ledger-v….css)가 초과 상태를 초과색 토큰으로 칠한다.
const ledgerCssPath = (overBudgets.match(/<link rel="stylesheet" href="(\/assets\/ledger-v\d+\.css)"\/?>/) || [])[1] || "";
ok(ledgerCssPath, "예산 화면이 공용 화면 CSS 를 링크한다");
const ledgerCss = await (await app.fetch(new Request(`${ORIGIN}${ledgerCssPath}`), {}, {})).text();
for (const rule of [
  ".pl2Lane.is-over .pl2Track i{background:var(--k-over)}",
  ".pl2Row.is-over .pl2RowBar i{background:var(--k-over)}",
  ".pl2Row.is-over .pl2Tag{background:color-mix(in srgb,var(--k-over) 12%,var(--k-surf));color:var(--k-over-t)}",
  ".k2Chip.is-over{background:color-mix(in srgb,var(--k-over) 12%,var(--k-surf));color:var(--k-over-t)}",
]) {
  ok(ledgerCss.includes(rule), `예산 화면의 초과 색을 실제로 칠하는 규칙이 있다: ${rule}`);
}
ok(ledgerCss.includes("--k-over:var(--ab12-gauge-over,#b91c1c)") && (ledgerCss.match(/--k-over:/g) || []).length === 1, "예산 화면의 초과색이 같은 초과 토큰을 가리키고 다시 정하지 않는다");

// 상태를 달아 놓고 색이 닿지 않으면 아무 소용이 없다 — 실제로 .homeUsage 가 그랬다.
// 상태 클래스마다 그 색을 실제로 칠하는 규칙이 셸 자산에 있는지 본다.
const shellCss = await (await app.fetch(new Request(`${ORIGIN}/assets/accountbook-shell-v229136.css`), {}, {})).text();
// V22.9.150 홈 개편: 홈 P0 의 초과색은 홈 화면 CSS(홈이 링크한 /assets/home-v….css)가 칠한다 — 옛 `.homeBudget.isOver .homeProgress i` 가 칠하던
// 막대는 홈에 없다. 주소는 홈 HTML 에서 읽는다(판마다 주소가 오른다).
const homeCssPath = (overHomeNow.match(/<link rel="stylesheet" href="(\/assets\/home-v\d+\.css)">/) || [])[1] || "";
ok(homeCssPath, "홈이 홈 화면 CSS 를 링크한다");
const homeCss = await (await app.fetch(new Request(`${ORIGIN}${homeCssPath}`), {}, {})).text();
for (const rule of [
  ".hv2Hero.is-over .hv2Line{stroke:var(--hv-over)}",
  ".hv2Hero.is-over .hv2Dot{background:var(--hv-over)}",
  ".hv2Say.is-over p{color:var(--ab12-bad-text,var(--hv-over))}",
]) {
  ok(homeCss.includes(rule), `초과 색을 실제로 칠하는 규칙이 있다: ${rule}`);
}
ok(/\.hv2Chip\.is-over\{[^}]*color:var\(--ab12-bad-text,var\(--hv-over\)\)[^}]*\}/.test(homeCss), "초과 색을 실제로 칠하는 규칙이 있다: .hv2Chip.is-over 의 글자색");
for (const selector of [
  ".homeReport.isOver .homeReportBars i",
  ".homeUsage).isOver .abNavBudgetTrack i",
]) {
  ok(shellCss.includes(selector), `초과 색을 실제로 칠하는 규칙이 있다: ${selector}`);
}
ok(/--ab12-gauge-over:/.test(shellCss) && /--ab12-gauge-warn:/.test(shellCss), "초과·경고 색이 토큰으로 정의돼 있다");
// V22.9.150 홈 개편: 머리 카드의 초과·경고색(--hv-over·--hv-warn)은 그 토큰을 가리키고, 홈 화면 CSS 의 다른 규칙(톤 포함)이 다시 정하지 않는다.
ok(homeCss.includes("--hv-over:var(--ab12-gauge-over,#b91c1c)") && homeCss.includes("--hv-warn:var(--ab12-gauge-warn,#c2410c)"), "머리 카드의 초과·경고색이 같은 토큰을 가리킨다");
ok((homeCss.match(/--hv-over:/g) || []).length === 1 && (homeCss.match(/--hv-warn:/g) || []).length === 1, "머리 카드의 초과·경고색을 다른 규칙(톤 포함)이 덮어쓰지 않는다");
// 경고색은 톤을 따라가면 안 된다. 파란 경고는 경고로 읽히지 않고, 초록 초과는 성공으로
// 읽힌다 — 이 사고의 원인이 바로 그것이었다.
for (const tone of ["emerald", "violet", "amber"]) {
  const toneBlock = shellCss.match(new RegExp(`html\\[data-ab-tone="${tone}"\\][^\\n]*`, "g")) || [];
  // V22.9.150 홈 개편: 머리 카드의 초과 글자색은 --ab12-bad-text 를 먼저 쓴다(없으면 초과색) — 그 토큰도 톤이 덮어쓰지 않아야 한다.
  ok(!toneBlock.join("").includes("--ab12-gauge-over") && !toneBlock.join("").includes("--ab12-bad-text"), `${tone} 톤이 초과색을 덮어쓰지 않는다`);
}

// 정상 범위에서는 초과 상태가 붙지 않아야 한다. 이게 없으면 "항상 isOver" 로 고쳐도
// 위 검사들이 전부 통과한다.
const calmFixture = await createV2265QaFixture({ homeReports: true });
try {
  const response = await app.fetch(new Request(`${ORIGIN}/app?month=2026-07&household_id=house-home`, { headers: { cookie: calmFixture.cookie, "user-agent": "Mozilla/5.0" } }), calmFixture.env, {});
  const calmHome = await response.text();
  eq(response.status, 200, "정상 범위 홈이 렌더된다");
  // V22.9.150 홈 개편: 초과 상태를 다는 화면(이번 달로 볼 때 — 시계 7/15)에서 본다. 예산 안이면 머리 카드·상태 표·문장 어디에도 초과 표시가 없다.
  const calmGet = async () => (await app.fetch(new Request(`${ORIGIN}/app?month=2026-07&household_id=house-home`, { headers: { cookie: calmFixture.cookie, "user-agent": "Mozilla/5.0" } }), calmFixture.env, {})).text();
  const calmHomeNow = await atClock("2026-07-15", calmGet);
  const calmHomePast = await atClock("2026-08-15", calmGet);
  ok(/<section class="hv2Card hv2Hero[ "]/.test(calmHomeNow) && !/hv2Hero is-over|hv2Chip is-over|hv2Say is-over/.test(calmHomeNow), "예산 안이면 초과 상태를 달지 않는다");
  ok(/<span class="hv2Chip[^"]*">[^<]+<\/span>/.test(calmHomeNow), "그 화면은 상태 표를 그리는 화면이다(초과가 아니라서 안 단 것이다)");
  const calmChart = chartShape(calmHomeNow);
  ok(Number.isFinite(calmChart.cap) && calmChart.ys.length > 1 && calmChart.end > calmChart.cap, `예산 안인 달은 쌓인 지출 선이 예산 선 아래에 있다 (선 끝 ${calmChart.end} · 예산 선 ${calmChart.cap})`);
  ok(/<section class="hv2Card hv2Hero[ "]/.test(calmHomePast) && !/hv2Hero is-over|hv2Chip is-over|hv2Say is-over/.test(calmHomePast), "지난 달로 봐도 초과 상태를 달지 않는다");

  // -------------------------------------------------------------------------
  // 2) 라벨이 데이터를 그대로 말한다
  // -------------------------------------------------------------------------
  // categoryInitial 은 동그란 배지 안에서 쓰라고 있는 한 글자다. 그 값을 카테고리
  // 이름 **앞에** 붙이면 "식 식비" 가 되고, 규칙에 안 걸리는 이름은 "기 카드값" 처럼
  // 틀린 말이 된다. 이름 바로 앞 한 글자 + 공백 패턴을 금지한다.
  // V22.9.150 홈 개편: 카테고리 비율은 ‘어디에 썼나’ 카드(.hv2Cats)가 그린다(옛 접힌 homeBarRow 줄은 없다). 분류 이름은 .hv2CatName 의 첫 칸이고,
  // ‘그 밖 N개 분류’ 줄(is-rest)은 분류 이름이 아니라 묶음 말이라 뺀다.
  const catsCard = (calmHome.match(/<section class="hv2Card hv2Cats"[\s\S]*?<\/section>/) || [""])[0];
  const catRows = catsCard.split("<li").slice(1).filter((row) => !/^[^>]*class="is-rest"/.test(row));
  const barLabels = catRows.map((row) => (row.match(/<p class="hv2CatName"><span>([^<]*)<\/span>/) || [])[1] ?? "");
  ok(barLabels.length > 0, `카테고리 비율에 항목이 있다 (${barLabels.length}개)`);
  for (const label of barLabels) {
    ok(label.length > 0 && !/^[가-힣]\s/.test(label), `카테고리 라벨에 지어낸 한 글자 접두사가 없다: "${label}"`);
  }
  // 동그란 배지는 한 글자가 아니라 그림이고 읽히지 않는다(aria-hidden) — 이름 앞에 다른 글자가 읽힐 길이 없다.
  ok(catRows.every((row) => /^[^>]*><span class="abCat"[^>]*aria-hidden="true"><i class="abCatIcon"><\/i><\/span><div><p class="hv2CatName"><span>/.test(row)), "분류 배지는 글자 없는 그림이고 이름이 바로 뒤따른다");
  // 세는 법 확인 — 이 정규식이 옛 결함을 실제로 잡는지 지운 값 그대로 넣어 본다.
  ok(/^[가-힣]\s/.test("기 카드값"), "이 검사는 옛 결함('기 카드값')을 실제로 잡는다");
  ok(!/^[가-힣]\s/.test("카페/간식"), "정상 분류명은 잡지 않는다");

  // -------------------------------------------------------------------------
  // 3) 같은 정보를 한 화면에 두 번 그리지 않는다
  // -------------------------------------------------------------------------
  // V22.9.137 U-14: 홈 챌린지는 기간 안과 끝난 뒤 사흘(한 줄)만 보인다. 이 검사는 실제 시계로 돌아 픽스처의 7/1~4 챌린지가 끝난 지 오래라 홈에 없다 —
  // 챌린지를 세는 이 절은 기간 안(7/3 낮)의 홈으로 본다. 홈 카드의 클래스는 ‘reportChallenge homeChallenge’ 다(가벼운 홈 카드).
  const clockBefore = globalThis.__AB_QA_FIXED_NOW_MS;
  globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-07-03T12:00:00+09:00");
  let challengeHome = "";
  try {
    challengeHome = await (await app.fetch(new Request(`${ORIGIN}/app?month=2026-07&household_id=house-home`, { headers: { cookie: calmFixture.cookie, "user-agent": "Mozilla/5.0" } }), calmFixture.env, {})).text();
  } finally {
    globalThis.__AB_QA_FIXED_NOW_MS = clockBefore;
  }
  eq((calmHome.match(/id="reportChallenge"/g) || []).length, 0, "끝난 지 사흘이 지난 챌린지는 홈에 없다(실제 시계)");
  const bigChallenge = (challengeHome.match(/class="reportChallenge homeChallenge"/g) || []).length;
  const sideChallenge = (challengeHome.match(/class="abNavChallenge/g) || []).length;
  eq(bigChallenge, 1, "홈 본문의 챌린지 카드는 하나다");
  eq((challengeHome.match(/id="reportChallenge"/g) || []).length, 1, "챌린지 자리(id)도 하나다");
  eq(sideChallenge, 0, "홈은 같은 챌린지를 사이드바에 한 번 더 그리지 않는다");
  // V22.9.150 홈 개편: 새 홈 카드 ‘어디에 썼나’·‘앞으로 나갈 돈’ 이 그려진 화면에서는, 리포트 카드 넷을 켠 가계부(이 픽스처)라도 같은 이름의 리포트
  // 카드를 한 번 더 그리지 않는다(같은 합계가 한 화면에 둘이 되지 않는다). 나머지 리포트 카드(예산 항목 등)는 그대로다.
  eq((challengeHome.match(/어디에 썼나/g) || []).length, 1, "‘어디에 썼나’ 는 한 화면에 한 번만 그린다");
  eq((challengeHome.match(/앞으로 나갈 돈/g) || []).length, 1, "‘앞으로 나갈 돈’ 도 한 화면에 한 번만 그린다");
  ok(challengeHome.includes('<h2 id="hv2CatsT">') && challengeHome.includes('<h2 id="hv2UpT">') && /<div class="homeReportTop"><span>예산 항목<\/span>/.test(challengeHome), "그 한 번은 새 홈 카드이고, 겹치지 않는 리포트 카드는 남아 있다");

  // 순서 — P0("이번 달 쓸 수 있는 돈")가 챌린지보다 위다. 홈의 첫 화면은 돈 이야기여야
  // 하는데 챌린지 카드가 그 자리를 차지하고 있었다.
  // V22.9.150 홈 개편: P0 는 새 머리 카드(.hv2Hero)다.
  const p0At = challengeHome.indexOf('class="hv2Card hv2Hero');
  const challengeAt = challengeHome.indexOf('class="reportChallenge homeChallenge"');
  ok(p0At > 0 && challengeAt > 0, "두 블록이 모두 홈에 있다");
  ok(p0At < challengeAt, `P0 가 챌린지보다 위에 온다 (P0 ${p0At} · 챌린지 ${challengeAt})`);

  // -------------------------------------------------------------------------
  // 4) 홈에서 가장 큰 카드가 비어 있지 않다
  // -------------------------------------------------------------------------
  // V22.9.150 홈 개편: 홈에서 가장 큰 카드는 머리 카드이고, 날마다 쌓인 흐름은 그 카드의 그래프(.hv2Chart)가 기본으로 그린다 — 그 달 1일부터
  // 오늘(지난 달이면 말일)까지 하루도 빠짐없는 누계다. 옛 ‘소비 흐름’ 은 접힌 채 기간 탭 셋과 안내 한 줄만 싣고(펼쳐도 빈 카드가 아니다),
  // 기간을 고르면(trend=daily — 스크립트 없는 링크) 예전 일별 격자가 열린 채 온다.
  const chartOf = (html) => {
    const tag = (html.match(/<figure class="hv2Chart[^>]*>/) || [""])[0];
    const num = (name) => Number((tag.match(new RegExp(` data-${name}="(\\d+)"`)) || [])[1] || 0);
    return { days: num("days"), today: num("today"), series: ((tag.match(/ data-s="([^"]*)"/) || [])[1] || "").split(",").filter(Boolean).map(Number) };
  };
  const chartNow = chartOf(calmHomeNow);
  ok(chartNow.days === 31 && chartNow.today === 15 && chartNow.series.length === 15, "흐름 그래프가 기본으로 그려진다(7월 1일부터 오늘 15일까지 날마다 누계)");
  ok(chartNow.series.some((value) => value > 0) && /<path class="hv2Line" d="M[^"]*L[^"]*"/.test(calmHomeNow), "그래프가 빈 그림이 아니다(쌓인 지출 선이 있다)");
  ok(/<div class="hv2Plot" role="img" aria-label="[^"]*쓴 돈 [1-9][\d,]*원/.test(calmHomeNow), "그래프를 글로도 읽을 수 있다(쓴 돈 요약)");
  const chartPast = chartOf(calmHomePast);
  ok(chartPast.days === 31 && chartPast.today === 31 && chartPast.series.length === 31, "지난 달로 보면 7월 31일치 누계가 모두 있다");
  const trendFold = (calmHome.match(/<details class="homeInsights hv2Trend"[^>]*>[\s\S]*?<\/details>/) || [""])[0];
  ok(trendFold.startsWith('<details class="homeInsights hv2Trend"><summary>소비 흐름</summary>') && trendFold.includes('<p class="homeTrendHint">') && (trendFold.match(/trend=(?:daily|weekly|monthly)#homeTrend"/g) || []).length === 3, "접힌 소비 흐름은 기간 탭 셋과 안내 한 줄을 싣는다(펼쳐도 빈 카드가 아니다)");
  eq((calmHome.match(/class="dailyCell/g) || []).length, 0, "기본 홈은 일별 격자를 싣지 않는다(고른 사람만 받는다)");
  const dailyHome = await (await app.fetch(new Request(`${ORIGIN}/app?month=2026-07&household_id=house-home&trend=daily`, { headers: { cookie: calmFixture.cookie, "user-agent": "Mozilla/5.0" } }), calmFixture.env, {})).text();
  ok(dailyHome.includes('<details class="homeInsights hv2Trend" open>') && dailyHome.includes('class="readableTrendGrid"'), "일별을 고르면 소비 흐름이 열린 채 그려진다");
  eq((dailyHome.match(/class="dailyCell/g) || []).length, 31, "7월 31일치 칸이 모두 있다");
  // 격자는 그래프다. 칸마다 링크를 달면 실사용 한 달에서 탭 정지점이 28개 늘어난다.
  eq((dailyHome.match(/<a class="dailyCell/g) || []).length, 0, "일별 칸은 탭 정지점을 만들지 않는다");
  eq((dailyHome.match(/class="dailyDrill"/g) || []).length, 1, "날짜별 드릴다운은 링크 하나로 모인다");
} finally {
  calmFixture.restore();
}

// ---------------------------------------------------------------------------
// 5) 기본 버튼이 톤을 따라간다
// ---------------------------------------------------------------------------
// --ab-blue 는 이름 그대로 파란 상수였고, primary 버튼이 그 값을 !important 로 칠했다.
// 그래서 톤을 emerald 로 바꿔도 "기록 저장" 버튼만 파랗게 남았다 — 홈뿐 아니라
// primary 버튼이 있는 모든 화면이 그랬다.
ok(shellCss.includes("--ab-blue:var(--ab12-action)"), "파란 상수가 톤 토큰을 가리킨다");

console.log(`V22.9.0 화면이 데이터와 같은 말을 하는지 검사 통과 (${checks} checks)`);
