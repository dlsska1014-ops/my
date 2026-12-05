import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app, { resolveQuickChipIcon, resolveQuickPaymentIcon, quickChipIconCss } from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

ok(/const APP_VERSION = "V\d+\.\d+\.\d+[-A-Z0-9]*"/.test(source), "runtime exposes the mobile surface repair release");
ok(source.includes('const ACCOUNTBOOK_SHELL_CSS_ASSET_PATH = "/assets/accountbook-shell-v229136.css"'), "changed shell uses a new immutable path");
ok(source.includes('const ACCOUNTBOOK_STAGE4_NAV_JS_ASSET_PATH = "/assets/accountbook-nav-v22987.js"'), "changed navigation uses a new immutable path");
ok(source.includes('const ACCOUNTBOOK_V5_BUNDLE_JS_ASSET_PATH = "/assets/accountbook-v5-v229160.js"'), "changed quick input runtime uses a new immutable path");
ok(source.includes('const MOBILE_HOME_CSS_ASSET_PATH = "/assets/mobile-home-v229138.css"'), "byte-pinned legacy home stylesheet keeps its path");

// 1. 정의되지 않은 CSS 변수가 남으면 하단 "입력" 버튼처럼 배경이 사라지는 회귀가 다시 생긴다.
// V22.8.93: 담아 온 number-flow 번들(9.4)은 이 검사의 대상이 아니다. 그 안의
// --current/--length/--n/--width 는 라이브러리가 그림자 DOM 안에서
// style.setProperty 로 직접 채우는 값이라 CSS 선언으로는 잡히지 않는다. 여기서
// 지키려는 것은 **우리가 쓴 CSS** 에 정의되지 않은 변수가 남지 않는 것이다.
const vendorStart = source.indexOf("const NUMBER_FLOW_ASSET_SOURCE = ");
const ownSource = vendorStart < 0 ? source
  : source.slice(0, vendorStart) + source.slice(source.indexOf("\nconst MOBILE_HOME_CSS_ASSET_PATH", vendorStart));
ok(vendorStart < 0 || ownSource.length < source.length, "vendored library body is excluded from the CSS scan");
const usedVariables = new Set();
const definedVariables = new Set();
for (const match of ownSource.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)\s*([),])/g)) {
  if (match[2] === ")") usedVariables.add(match[1]);
}
for (const match of ownSource.matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)) definedVariables.add(match[1]);
// V22.9.150 홈 개편: 홈의 예산 게이지(.homeProgress)가 흐름 그래프로 바뀌어 --ab-today 를 정하던 마크업(앱 홈·/demo 미리보기)이 없어졌다. 그 변수를 읽는
// 규칙(.homeProgress[style*="--ab-today"]:after — 셸 CSS 1년 캐시 자산)은 자산 주소가 그대로라 남아 있지만, 그 변수를 style 로 다는 마크업이 이제 없어
// 어느 요소에도 맞지 않는다(로그인 화면 뒤의 흐린 뼈대에는 옛 막대 모양이 남아 있으나 --ab-today 를 달지 않는다). 이 하나만 뺀다.
// V22.9.150: 그 이름을 통째로 빼면 다른 선택자가 그 변수를 새로 읽어도 통과했고, 마크업을 찾던 정규식(/style=\?"…/)은 ‘=’ 뒤에 글자 ‘?’ 를 요구해 style="--ab-today:50%" 를 놓쳤다(적용분 Codex).
// 이제 (1) 그 변수를 정하는 것이 없는지를 꼴마다 본다 — inline style(번들 글 안에서는 style="…" 또는 style=\"…\", 다른 속성 뒤에 와도), CSS 선언, 스크립트의 setProperty —
// (2) 읽는 곳을 센다: 번들의 모든 var(--ab-today) 가 보존하는 옛 규칙(.homeProgress[style*="--ab-today"]:after — 지금 셸 CSS 와 옛 주소 보관본) 안에 있을 때만 ‘정의 없이 쓰인 변수’ 에서 뺀다.
// 보존하는 규칙은 선택자가 정확히 그것 하나인 규칙만 센다(앞이 규칙·글의 경계 — ` } { 줄바꿈). 선택자 목록에 다른 선택자를 끼워 넣은 규칙(.새것,….homeProgress[…]:after{…})의 읽기는 세지 않아 떨어진다.
// V22.9.150(적용분 재검토): 이름을 끝까지 대조한다 — \b 는 var(--ab-today-offset,0) 같은 다른 변수도 이 변수의 읽기로 셌다.
const GAUGE_READ = /var\(\s*--ab-today\s*[,)]/g;
// 규칙의 앞은 규칙·글의 경계(` } {)와 그 뒤의 빈칸·줄바꿈뿐이어야 한다 — 줄바꿈만으로 경계를 인정하면 ‘.새것,(줄바꿈)보존 선택자{…}’ 가 보존 규칙으로 세어졌다(재검토).
const preservedGaugeRules = source.match(/(?<=[`}{](?:\s|\\n)*)body\.abV22812Shell \.homeProgress\[style\*=\\?"--ab-today\\?"\]:after\{[^{}]*\}/g) || [];
const gaugeReads = (source.match(GAUGE_READ) || []).length;
const preservedGaugeReads = preservedGaugeRules.reduce((sum, rule) => sum + (rule.match(GAUGE_READ) || []).length, 0);
ok(!/style=\\?["'][^"']*--ab-today\s*:/.test(source) && !definedVariables.has("--ab-today") && !/setProperty\(\s*\\?["'`]--ab-today/.test(source) && source.includes('.homeProgress[style*="--ab-today"]:after'), "no markup, stylesheet or script sets --ab-today any more, and the only rule that reads it requires that inline style");
ok(gaugeReads > 0 && preservedGaugeReads === gaugeReads, `--ab-today is read only inside the preserved legacy rule .homeProgress[style*="--ab-today"]:after (${preservedGaugeReads} of ${gaugeReads} reads sit in that rule)`);
const undefinedVariables = [...usedVariables].filter((name) => !definedVariables.has(name) && !(name === "--ab-today" && preservedGaugeReads === gaugeReads)).sort();
eq(undefinedVariables.join(","), "", `every fallback-free CSS custom property is defined (${undefinedVariables.join(", ") || "none"})`);
ok(source.includes("--action:var(--ab12-action);--accent-soft:var(--ab12-accent-soft);--soft:var(--ab12-surface-raised);"), "shell aliases the action, accent-soft and soft tokens");

// 2. V22.8.61 은 "작업" 버튼을 상단바 안으로 넣어 "전체 메뉴"와의 겹침을 없앴다.
//    V22.8.87(M1)은 그 버튼 자체를 없애 같은 문제를 한 단계 위에서 해소한다 —
//    버튼이 없으면 겹칠 것도 없다. 지켜야 할 성질은 그대로다: 모바일 상단에 떠 있는
//    조작 레이어가 없을 것, 그리고 그 버튼이 열던 기능이 사라지지 않을 것.
ok(!source.includes('<span>작업</span>'), "the mobile action button is gone rather than docked");
ok(!source.includes("abGlobalActionsMobile"), "no styling survives for the retired mobile action button");
ok(source.includes("body.abV22812Shell .abGlobalActions{display:none!important}"), "no floating action layer remains on mobile to overlap the top bar");
// 기능은 전체 메뉴 서랍으로 옮겨 간다. 옮기고 끝내면 창을 넓혔을 때 데스크톱 독에서
// 사라지므로, 되돌리는 경로가 함께 있어야 한다.
ok(source.includes("function syncGlobalActionPlacement()"), "global actions are placed by viewport rather than docked once");
ok(source.includes('group.className = "abNavDrawerActions"'), "mobile places search, notifications and appearance inside the drawer");
ok(source.includes("GLOBAL_ACTION_ORDER") && source.includes("mobileActionQuery"), "desktop restores the dock in its original order when the viewport grows");
ok(!source.includes("body.abV22812Shell .abGlobalActions{top:calc(env(safe-area-inset-top) + 8px);right:92px"), "hard-coded 92px offset that collided with the menu button is gone");

// 3. 전체 메뉴 서랍은 달력 위젯이 아니라 메뉴 목록에 높이를 써야 한다.
ok(source.includes("body.abV22812Shell.abMobileNavOpen .abLayoutNav .abNavDashboard{display:none!important}"), "mobile drawer hides the duplicated calendar dashboard");
ok(source.includes("body.abV22812Shell.abMobileNavOpen .abLayoutNav .abNavLinks a{min-height:48px!important"), "drawer menu links keep a 48px touch target");
ok(source.includes("body.abV22812Shell.abMobileNavOpen .abLayoutNav .abNavGroup summary{min-height:48px!important}"), "drawer group headers keep a 48px touch target");
ok(!source.includes('class="abNavDashboard"'), "V22.9.83: the sidebar dashboard was removed on purpose (every nav group stays open instead)");

// 4. 빠른 입력 시트는 배경 대신 시트 본문만 움직여야 한다.
ok(source.includes("function lockScroll()") && source.includes("function unlockScroll()"), "quick input sheet locks and restores background scroll");
ok(source.includes('style.position = "fixed";'), "scroll lock pins the document instead of relying on overflow alone");
ok(source.includes("window.scrollTo(0, lockedScrollY)"), "closing the sheet restores the original scroll position");
ok(source.includes("body.abV22812Shell .abQuickInputBody{overscroll-behavior:contain"), "sheet body stops scroll chaining to the page");
ok(source.includes("body.abV22812Shell .abQuickInputContent .chipRow{max-height:none;overflow:visible}"), "nested chip scroller is removed so the sheet has one scroll surface");

// 5. 빠른 입력 칩과 결제수단 칩은 아이콘으로 구분한다.
// V22.9.85 T-09: 분류 칩의 판정 단어는 categoryKeyRules() 하나(카테고리 판정의 정본)로 옮겼다. 칩 이모지는 키마다 QUICK_CHIP_KEY_EMOJI 에 있고, 옛 QUICK_CHIP_ICON_RULES 는 없다.
ok(source.includes("function categoryKeyRules() {") && source.includes("const QUICK_CHIP_KEY_EMOJI = {") && !source.includes("const QUICK_CHIP_ICON_RULES = [") && source.includes("const QUICK_PAYMENT_ICON_RULES = ["), "quick input chips have one shared icon table");
eq(resolveQuickChipIcon("커피", "카페/간식"), "☕", "cafe chip resolves the cafe icon");
eq(resolveQuickChipIcon("점심", "외식"), "🍚", "meal chip resolves the meal icon");
eq(resolveQuickChipIcon("마트", "장보기"), "🛒", "grocery chip resolves the grocery icon");
eq(resolveQuickChipIcon("병원", "의료/병원"), "🏥", "clinic chip resolves the clinic icon");
eq(resolveQuickChipIcon("쿠팡", "쇼핑"), "📦", "shopping chip resolves the parcel icon");
eq(resolveQuickChipIcon("", ""), "🏷️", "unknown chip falls back to one neutral icon");
eq(resolveQuickPaymentIcon("현금"), "💵", "cash chip resolves the cash icon");
eq(resolveQuickPaymentIcon("삼성페이"), "📱", "pay chip resolves the mobile pay icon");
eq(resolveQuickPaymentIcon("계좌이체"), "🏦", "transfer chip resolves the bank icon");
eq(resolveQuickPaymentIcon("현대카드"), "💳", "card chip resolves the card icon");

// 아이콘은 마크업이 아니라 CSS로 그려야 홈 HTML 35KB·44KB 예산을 건드리지 않는다.
const chipCss = quickChipIconCss();
ok(chipCss.includes('body.abV22812Shell .chipRow button{display:inline-flex;align-items:center;gap:5px}'), "chip icon and label stay on one aligned row");
// V22.9.14: 칩에서 이모지를 뺐다. 아이콘·라벨·횟수 셋이 46px 알약 안에서 경쟁했고,
// 11px·opacity .75 까지 줄여도 컬러 글리프라 진한 면 위에서 가장 먼저 눈에 들어왔다.
// 칩이 하는 일("눌러서 내용 채우기")은 라벨이 이미 다 말한다.
//
// 이 절이 원래 지키던 성질은 "아이콘이 마크업이 아니라 CSS 에서 다뤄져 홈 HTML 예산을
// 건드리지 않는다" 였다. 그 성질은 그대로다 — 오히려 더 강해졌다. 값은 CSS 에 남아 있고
// (되돌리려면 display:none 한 줄만 지우면 된다) 화면에는 그리지 않는다.
ok(chipCss.includes("body.abV22812Shell .chipRow button:before{display:none}"), "칩은 라벨과 횟수만 보여준다 — 장식은 그리지 않는다");
ok(chipCss.includes('button[data-pay-only]{--ab-chip-icon:"💳"}'), "되돌릴 수 있게 아이콘 값 자체는 CSS 에 남아 있다");
for (const [selector, icon] of [['button[data-cat*="커피"]', "☕"], ['button[data-memo*="마트"]', "🛒"], ['button[data-pay-only*="현금"]', "💵"]]) {
  const index = chipCss.indexOf(selector);
  ok(index >= 0 && chipCss.slice(index).includes(icon), `${selector} 매핑이 보존돼 있다`);
}
ok(chipCss.indexOf('[data-cat*="커피"]') > chipCss.indexOf('[data-cat*="식비"]'), "higher priority chip rules are emitted later so CSS matches the resolver");
ok(chipCss.indexOf('[data-pay-only*="현금"]') > chipCss.indexOf('[data-pay-only*="페이"]'), "higher priority payment rules are emitted later");
ok(!source.includes('<i class="chipIcon"'), "no per-chip icon markup is added to the budgeted home HTML");

// 6. 날짜 입력이 카드 밖으로 밀려나지 않아야 한다.
ok(source.includes('.reportChallenge label{display:grid;grid-template-columns:76px minmax(0,1fr)'), "challenge settings rows can shrink below the date input intrinsic width");
ok(source.includes(".reportChallenge input{width:100%;min-width:0;max-width:100%;"), "challenge inputs stay inside their grid cell");
ok(source.includes('body.abV22812Shell :is(input[type="date"],input[type="month"],input[type="time"],input[type="number"]){min-width:0;max-width:100%}'), "date-like inputs never widen their container");
ok(!source.includes(".reportChallenge label{display:grid;grid-template-columns:76px 1fr"), "overflowing challenge grid template is gone");

async function request(fixture, path, { method = "GET", cookie = fixture.cookie, headers = {} } = {}) {
  const mergedHeaders = { "user-agent": "Mozilla/5.0", ...headers };
  if (cookie) mergedHeaders.cookie = cookie;
  const response = await app.fetch(new Request(`https://malhaebook.com${path}`, { method, headers: mergedHeaders }), fixture.env, {});
  return { response, text: await response.text() };
}

const fixture = await createV2265QaFixture();
try {
  const beforeTransactions = fixture.db.transactions.length;

  const shell = await request(fixture, "/assets/accountbook-shell-v229136.css", { cookie: "" });
  eq(shell.response.status, 200, "new shell asset is served");
  eq(shell.response.headers.get("etag"), '"accountbook-shell-v229136-css"', "new shell ETag is correct");
  ok(shell.text.includes("--action:var(--ab12-action)"), "deployed shell defines the action token");
  ok(shell.text.includes(".abNavDrawerActions"), "deployed shell styles the drawer action group that replaced the top-bar dock");
  ok(!shell.text.includes(".abNavMobileTopActions"), "deployed shell carries no styling for the retired top-bar dock");
  ok(shell.text.includes("body.abV22812Shell.abMobileNavOpen .abLayoutNav .abNavDashboard{display:none!important}"), "deployed shell frees drawer height for the menu list");
  ok(shell.text.includes(".abQuickInputBody{overscroll-behavior:contain"), "deployed shell contains the quick input scroll");
  // V22.9.14: 배포된 셸이 칩 장식을 **CSS 에서** 다루는지 본다(마크업이 아니라).
  // 지금은 그리지 않는 쪽으로 다루므로 display:none 이 그 자리다.
  ok(shell.text.includes(".chipRow button:before{display:none}"), "deployed shell keeps quick input chip decoration in CSS, not markup");

  const nav = await request(fixture, "/assets/accountbook-nav-v22987.js", { cookie: "" });
  eq(nav.response.status, 200, "new navigation asset is served");
  eq(nav.response.headers.get("etag"), '"accountbook-nav-v22987-js"', "new navigation ETag is correct");
  ok(nav.text.includes("syncGlobalActionPlacement"), "deployed navigation runtime places the global actions by viewport");
  ok(!nav.text.includes("dockMobileAction"), "deployed navigation runtime no longer docks a mobile action button");

  const v5 = await request(fixture, "/assets/accountbook-v5-v229160.js", { cookie: "" });
  eq(v5.response.status, 200, "new V5 runtime asset is served");
  eq(v5.response.headers.get("etag"), '"accountbook-v5-v229160-js"', "new V5 runtime ETag is correct");
  ok(v5.text.includes("function lockScroll()") && v5.text.includes("window.scrollTo(0, lockedScrollY)"), "deployed quick input runtime carries the scroll lock");

  const home = await request(fixture, "/app?month=2026-07&household_id=house-home");
  eq(home.response.status, 200, "personal home still renders");
  ok(home.text.includes("/assets/accountbook-shell-v229136.css"), "home loads the refreshed shell");
  ok(home.text.includes("/assets/accountbook-nav-v22987.js"), "home loads the refreshed navigation runtime");
  ok(home.text.includes("/assets/accountbook-v5-v229160.js"), "home loads the refreshed V5 runtime");
  ok(home.text.includes('class="abNavMobileTop"') && home.text.includes('id="abMobileMenuButton"'), "home keeps the mobile top bar and menu button the action docks beside");
  ok(home.text.includes('data-memo="점심"') && home.text.includes('data-pay-only='), "home quick input chips keep the attributes the icon CSS targets");
  ok(!home.text.includes('class="bottom"'), "home keeps the single unified bottom navigation");

  const report = await request(fixture, "/my/analysis?view=report&month=2026-07&household_id=house-home");
  eq(report.response.status, 200, "report page still renders");
  ok(report.text.includes('grid-template-columns:76px minmax(0,1fr)'), "report challenge settings ship the shrinkable grid");
  ok(report.text.includes('<input type="date" name="start_date"') && report.text.includes('<input type="date" name="target_date"'), "challenge date fields are unchanged");

  eq(fixture.db.transactions.length, beforeTransactions, "surface repairs write no transaction data");
} finally {
  fixture.restore();
}

console.log(`PASS: V22.8.61 mobile surface repair (${checks} checks)`);
