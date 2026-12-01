import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// V22.9.149: 시계를 2026-12-02 12:00 KST 로 고정한다(validate-prelaunch-cron-v229122 와 같은 가짜 시계 — 번들·픽스처를 불러오기 전에). 아래 ‘이번 달 홈’
// 크기는 보는 달을 실제 UTC 날짜로 정해서, 매달 1일 KST 00~09시(UTC 는 아직 지난달)에는 지난달 홈(오늘 예산·최근 7일 띠·도전 카드가 없어 1.2 KB 작다)을
// 쟀고 다른 날에도 날짜에 따라 0.7 KB 남짓 달랐다. 이 부하에서는 31일짜리 달의 초순이 가장 크게 재지므로 그날로 둔다(중순보다 0.5 KB 남짓 크다).
// V22.9.150 홈 개편: 가장 크게 재지는 날이 바뀌어 고정 날짜를 2026-12-02(수) → 2026-12-21(월)로 옮겼다. 새 홈은 월·화요일에만 ‘지난주 한 장’ 카드가
// 붙어 그날이 가장 크다 — 같은 부하로 2026-12 의 서른하루를 모두 재면 월요일 7·14·21일 39.1 KB(말일 가까운 28일은 문장이 짧아 37.6 KB), 화요일
// 37.8~38.9 KB, 그 밖의 날 36.5~38.0 KB 이고 21일(39,127 B)이 가장 크다(옮기기 전 날짜 12-02 는 38,013 B — 그날로 두면 가장 큰 화면보다 1.1 KB
// 작게 잰다). 두 모드에서 같은 값이다.
const FIXED_KST_DAY = "2026-12-21";
const RealDate = globalThis.Date;
const FIXED_NOW = RealDate.parse(`${FIXED_KST_DAY}T12:00:00+09:00`);
class FixedDate extends RealDate {
  constructor(...args) { if (args.length === 0) super(FIXED_NOW); else super(...args); }
  static now() { return FIXED_NOW; }
}
globalThis.Date = FixedDate;
const { default: app } = await import("../src/index.js");
const { createV2265QaFixture } = await import("./qa-fixture.mjs");

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const perf = readFileSync(new URL("./validate-performance-v22811.mjs", import.meta.url), "utf8");

ok(/const APP_VERSION = "V\d+\.\d+\.\d+[-A-Z0-9]*"/.test(source), "runtime exposes the budget and dark contrast release");

// ── 1. 예산 검사가 "이번 달"을 재야 한다 ────────────────────────────
// 2026-07 을 고정으로 보면 그 달이 지난 뒤에는 오늘 표시가 빠져 더 작게 측정된다.
// 그러면 검사가 통과해도 사용자가 흔히 보는 화면은 예산을 넘고 있을 수 있다.
ok(perf.includes('const realisticMonth = "2026-07";') && perf.includes('globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-07-15T12:00:00+09:00");'), "the realistic budget check measures a fixed current month");
ok(!perf.includes('/app?month=2026-07&household_id=house-home", { headers: { cookie: realisticFixture.cookie'), "the realistic budget check no longer pins a past month");
ok(perf.includes("const REALISTIC_HOME_BUDGET = 44 * 1024;"), "the realistic budget enforces the protected 44 KiB limit");

// ── 2. 선택되지 않은 option 에 잉여 공백이 남지 않는다 ────────────────
// `value="x" ${cond ? "selected" : ""}` 는 선택되지 않으면 `value="x" >` 가 되어
// option 하나마다 1바이트가 새어 나간다. 공백을 조건 안으로 옮겨 회수했다.
ok(!/" \$\{[^{}]*\? "selected" : ""\}/.test(source), "no option template leaks a trailing space when unselected");
ok(!/" \$\{[^{}]*\? "checked" : ""\}/.test(source), "no checkbox template leaks a trailing space when unchecked");
ok(source.includes('? " selected" : ""'), "the space moved inside the selected branch");

// ── 3. 다크 테마 대비 ────────────────────────────────────────────
// 빈 상태 상자는 밝은 배경이 !important 로 박혀 있어 다크에서 글자만 흐려졌다(1.82:1).
ok(/html\[data-ab-resolved-theme="dark"\] body\.abV22812Shell :is\(\.empty,\.homeEmpty\)\{[^}]*background:var\(--ab12-surface-raised\)!important/.test(source), "empty-state boxes take a dark surface in dark mode");
// 본문 바로가기는 다크의 전역 링크색에 밀려 파란 배경에 연한 파란 글자가 됐다(2.87:1).
ok(source.includes('html[data-ab-resolved-theme="dark"] body.abV22812Shell a.abSkipLink{color:#fff!important}'), "the skip link keeps white text in dark mode");
ok(source.includes('const ACCOUNTBOOK_SHELL_CSS_ASSET_PATH = "/assets/accountbook-shell-v229136.css"'), "the shell stylesheet moved to a new immutable address");
ok(source.includes('"accountbook-shell-v229136-css"'), "the shell stylesheet ships a matching ETag");

const ORIGIN = "https://malhaebook.com";
const fixture = await createV2265QaFixture();
try {
  // 규칙이 실제로 셸 자원에 실려 나가는지 확인한다. 소스에만 있고 서빙되지 않으면 소용없다.
  const shell = await app.fetch(new Request(`${ORIGIN}/assets/accountbook-shell-v229136.css`), fixture.env, {});
  eq(shell.status, 200, "the new shell stylesheet is served");
  const css = await shell.text();
  ok(css.includes('html[data-ab-resolved-theme="dark"] body.abV22812Shell a.abSkipLink{color:#fff!important}'), "the served shell carries the skip link dark fix");
  ok(css.includes("html[data-ab-resolved-theme=\"dark\"] body.abV22812Shell :is(.empty,.homeEmpty)"), "the served shell carries the empty-state dark fix");
  eq((await app.fetch(new Request(`${ORIGIN}/assets/accountbook-shell-v22873.css`), fixture.env, {})).status, 404, "the previous shell address is retired");

  // 이번 달을 보는 화면이 실제로 예산 안에 있는지 직접 잰다.
  const month = FIXED_KST_DAY.slice(0, 7);
  // V22.9.149: 그달 예산도 둔다 — 픽스처 예산 여섯 행은 2026-07 것이라, 그대로면 이번 달 홈의 하루 예산 칸이 빈 모양(약 0.6 KB 작다)으로 재진다(Codex 재검토).
  for (const row of fixture.db.accountbook_budgets.filter((item) => item.household_id === "house-home" && item.month === "2026-07")) fixture.db.accountbook_budgets.push({ ...row, id: `${row.id}-current`, month });
  const categories = ["식비", "카페/간식", "교통/차량", "장보기", "주거/관리", "쇼핑", "의료/건강", "구독"];
  const payments = ["국민카드", "현대카드", "카카오페이", "현금", "계좌이체"];
  for (let index = 0; index < 200; index += 1) {
    const day = String((index % 28) + 1).padStart(2, "0");
    fixture.db.transactions.push({ id: `b74-${index}`, household_id: "house-home", user_id: "user-bin", transaction_date: `${month}-${day}`, type: index % 9 === 0 ? "income" : "expense", amount: 1000 + (index * 137) % 90000, category: categories[index % categories.length], memo: `실사용 기록 ${index} 항목`, payment_method: payments[index % payments.length], source: "web", created_at: `${month}-${day}T09:00:00.000Z` });
  }
  const home = await app.fetch(new Request(`${ORIGIN}/app?month=${month}&household_id=house-home`, { headers: { cookie: fixture.cookie, "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" } }), fixture.env, {});
  eq(home.status, 200, "the current-month home renders under realistic load");
  const homeHtml = await home.text();
  // V22.9.149: 잰 화면이 이번 달 홈인지 먼저 본다 — 다른 달을 보면 이번 달에만 나오는 것(오늘 예산·최근 7일 띠·도전 카드)이 빠져 작게 재진다.
  eq(homeHtml.includes('class="appMonthAway"'), false, "the measured home is the current month (no other-month band)");
  // V22.9.150 홈 개편: 이번 달에만 나오는 것이 ‘최근 7일’ 띠·하루 예산 상자에서 이번 주 일곱 칸(.hv2Days)·머리 카드의 속도 문장(.hv2Say)·오늘까지의
  // 흐름 그래프(.hv2Chart — 지난달이면 is-past)·지난주 한 장(.hv2Recap, 월·화요일)으로 바뀌었다. 잰 화면이 그 넷을 모두 실은 가장 큰 모양인지 본다.
  ok(homeHtml.includes('<ol class="hv2Days"') && !homeHtml.includes('<ol class="homeWeek"'), "the measured home carries this week's seven cells (the old 7-day strip is gone)");
  ok(/<div class="hv2Say(?: is-over)?"><p[ >]/.test(homeHtml) && !homeHtml.includes('class="homeDailyPlan'), "the measured home shows this month's pace sentence (not the empty-budget link, not the old plan box)");
  ok(/<figure class="hv2Chart(?: is-saved)?" /.test(homeHtml), "the measured home draws the flow chart up to today (not a past month's)");
  ok(homeHtml.includes('<section class="hv2Card hv2Recap"'), "the measured home carries last week's card (Monday — the largest current-month home)");
  const bytes = Buffer.byteLength(homeHtml);
  ok(bytes <= 44 * 1024, `the current-month home stays inside the 44 KiB budget (${bytes} bytes)`);
  // 예산이 의미를 가지려면 여유가 카드 한 장보다 커야 한다. 피드 카드는 약 1.7KB 다.
  ok(44 * 1024 - bytes >= 1700, `the budget keeps at least one feed card of headroom (${44 * 1024 - bytes} bytes free)`);
} finally {
  fixture.restore();
  globalThis.Date = RealDate;
}

console.log(`PASS: V22.8.74 budget review and dark contrast (${checks} checks)`);
