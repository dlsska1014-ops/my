import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

ok(/const APP_VERSION = "V\d+\.\d+\.\d+[-A-Z0-9]*"/.test(source), "runtime exposes the month reset and brand icon release");

// ---------------------------------------------------------------------------
// P0-1. 월이 계속 지난달로 고정되는 문제
//   서버 기본값은 원래 정상이다. URL 에 month 가 한 번 박히면 앱 내부 링크가 그
//   달을 계속 물고 다니는 것이 원인이라, 되돌아올 길만 만든다.
// ---------------------------------------------------------------------------

// 1. 서버 기본값은 그대로여야 한다. 특정 달로 리다이렉트하면 공유링크가 깨진다.
ok(source.includes('validMonth(url.searchParams.get("month")) || currentMonthKst()'), "server still defaults to the current month instead of redirecting");

// 2. 되돌아갈 주소는 현재 필터·보기를 유지한 채 month 만 이번 달로 바꾼다.
ok(source.includes("const backToCurrentMonthParams = new URLSearchParams(appParams)"), "the back link reuses the current app params");
ok(source.includes('backToCurrentMonthParams.set("month", appCurrentMonth)'), "the back link overrides only the month");
ok(source.includes("const backToCurrentMonthPath = `/app?${backToCurrentMonthParams.toString()}`"), "the back link points at /app");

// 3. 이번 달일 때는 아무것도 보이지 않는다.
ok(source.includes("const monthAwayHtml = isCurrentMonth\n    ? \"\""), "the badge is hidden while viewing the current month");

// 4. 과거/미래를 구분해 문구를 고른다.
// V22.9.118 U-18: ‘지난달/다음 달’ 은 바로 앞·뒤 달에만 쓰고, 그 밖의 달은 달 이름(해가 다르면 해까지)으로 적도록 바뀌어 기대 문장을 새 식으로 고쳤다.
ok(source.includes('const monthAwayLabel = !Number.isFinite(monthGap) || Math.abs(monthGap) === 1\n    ? (month < appCurrentMonth ? "지난달 보는 중" : "다음 달 보는 중")\n    : (viewYear === nowYear ? `${viewMonthNo}월 보는 중` : `${viewYear}년 ${viewMonthNo}월 보는 중`);'), "past and future months get distinct badge copy");

// 5. 배지와 이동 링크가 모두 그려진다.
ok(source.includes('class="appMonthAwayBadge"'), "the away badge is rendered");
ok(source.includes('class="appMonthAwayGo"'), "the go-to-current-month link is rendered");
ok(source.includes(">이번 달로 이동</a>"), "the link carries the expected copy");

// 6. 헤더의 월 선택 폼 바로 뒤에 붙는다.
ok(source.includes('onchange="this.form.submit()"/></form>${monthAwayHtml}</header>'), "the badge sits right after the month picker in the app header");

// 7. 사용자 문자열은 escapeHtml 을 통과한다.
ok(source.includes("${escapeHtml(monthAwayLabel)}"), "the badge label is escaped");
ok(source.includes("${escapeHtml(backToCurrentMonthPath)}"), "the back link href is escaped");

// 8. 라이트/다크 양쪽 스타일이 있어야 한다.
ok(source.includes(".appMonthAwayBadge{display:inline-flex"), "light styling exists for the badge");
ok(source.includes(".appMonthAwayGo{display:inline-flex"), "light styling exists for the link");
ok(source.includes('html[data-ab-resolved-theme="dark"] body.abV22812Shell .appMonthAwayBadge'), "dark coverage exists for the badge");
ok(source.includes('html[data-ab-resolved-theme="dark"] body.abV22812Shell .appMonthAwayGo'), "dark coverage exists for the link");

// 9. 월 계산 함수 자체는 손대지 않는다.
ok(source.includes("function validMonth(value) {"), "validMonth is untouched");
ok(source.includes("return /^20\\d{2}-(?:0[1-9]|1[0-2])$/.test(String(value || \"\")) ? String(value) : null;"), "validMonth keeps its original body");

// ---------------------------------------------------------------------------
// P0-2. 좌측상단 브랜드 아이콘 깨짐
//   .abNavLogo 가 여러 곳에 중복 정의돼 어느 것이 이기느냐에 따라 SVG stroke 색이
//   배경과 붙어 버렸다. 아이콘 규격을 한 곳에서 못박는다.
// ---------------------------------------------------------------------------

// 10. 로고는 계속 SVG 다. 이모지로 되돌리지 않는다.
ok(source.includes("function renderAccountbookBrandIcon(className = \"abBrandIcon\")"), "the brand icon helper is kept");
ok(source.includes('<rect x="4" y="3.5" width="16" height="17" rx="3"></rect>'), "the brand icon SVG path is unchanged");
ok(source.includes('class="abNavLogo">${renderAccountbookBrandIcon()}</span>'), "the sidebar logo still renders the SVG");

// 11. 아이콘 규격을 한 규칙으로 못박아 stroke 가 컨테이너 대비색을 그대로 받는다.
ok(source.includes("body.abV22812Shell :is(.abNavLogo,.abNavMobileLogo)>svg{"), "one rule pins the brand icon geometry");
ok(source.includes("stroke:currentColor!important;color:inherit!important}"), "the icon stroke follows the container contrast colour");
ok(source.includes("body.abV22812Shell .abNavMobileLogo>svg{width:18px!important;height:18px!important}"), "the mobile logo keeps a smaller icon");

// 12. 중복 선언 3곳이 모두 가운데 정렬 + 대비색을 갖는다(어느 것이 이겨도 같은 결과).
// 크기를 정하는 선언이 곧 컨테이너 정의다. 배경·색만 바꾸는 다크 오버라이드는 제외한다.
// Frozen immutable bodies are tested by their original hashes, not counted as live declarations.
const activeSource = source.replace(/const AB_HISTORICAL_RUNTIME_ASSETS = \{[\s\S]*?\n\};\n/, "");
const navLogoBoxRules = (activeSource.match(/\.abNavLogo\{[^}]*\}/g) || []).filter((rule) => rule.includes("width:"));
// V22.9.154 관리 화면: 셋째 선언(40px 노랑 그라디언트)은 관리자·운영 화면에만 붙던 인라인 내비 스타일에 있었다. 관리 화면은 이제 관리 틀(로고 칸 없음)을 쓰므로
// 그 스타일과 함께 없어졌다. 남은 둘(셸·legacy 런타임 — 사용자 화면)은 그대로 센다.
eq(navLogoBoxRules.length, 2, "the two remaining .abNavLogo container declarations (shell·legacy) are still accounted for");
for (const rule of navLogoBoxRules) {
  ok(/display:(grid|flex)/.test(rule), `every .abNavLogo container centres its child: ${rule.slice(0, 60)}`);
  ok(/place-items:center|align-items:center/.test(rule), `every .abNavLogo container centres on both axes: ${rule.slice(0, 60)}`);
  ok(/(?:^|[;{])color:/.test(rule), `every .abNavLogo container sets an icon colour: ${rule.slice(0, 60)}`);
}

// 13. 노랑 그라디언트 로고는 어두운 아이콘을 쓴다(예전에는 색을 상속해 사라졌다).
// V22.9.154 관리 화면: 노랑 로고는 관리자·운영 화면 인라인 내비에만 있었고 관리 틀로 바뀌며 없어졌다. 다시 생기면 어두운 아이콘 색을 함께 가져야 하고, 관리 틀은 로고 칸을 그리지 않는다.
const yellowLogoRules = activeSource.match(/\.abNavLogo\{[^}]*linear-gradient\(135deg,#FEE500,#ffd84d\)[^}]*\}/g) || [];
ok(yellowLogoRules.every((rule) => rule.includes("color:#191919")), `the yellow logo, if present, pins a dark icon colour (${yellowLogoRules.length})`);
const adminConsoleNavStart = activeSource.indexOf("function renderAdminConsoleNavV229154(");
const adminConsoleNavBody = adminConsoleNavStart >= 0 ? activeSource.slice(adminConsoleNavStart, activeSource.indexOf("\n}\n", adminConsoleNavStart)) : "";
ok(adminConsoleNavBody.length > 0 && !adminConsoleNavBody.includes("abNavLogo"), "the admin console frame draws no .abNavLogo box");

// 14. 다크에서도 브랜드 배경 + 흰 아이콘을 유지한다.
ok(source.includes('html[data-ab-resolved-theme="dark"] body.abV22812Shell .abNavLogo{background:var(--brand)!important;color:#fff!important;border-color:transparent!important}'), "dark keeps the brand background and a white icon");

// 15. 자산은 immutable 1년 캐시라 내용이 바뀌면 경로가 올라가야 반영된다.
ok(source.includes('const MOBILE_HOME_CSS_ASSET_PATH = "/assets/mobile-home-v229138.css"'), "the mobile home stylesheet path is bumped");
ok(source.includes('const ACCOUNTBOOK_SHELL_CSS_ASSET_PATH = "/assets/accountbook-shell-v229136.css"'), "the shell stylesheet path is bumped");
ok(source.includes("'\"mobile-home-v2290-css\"'") || source.includes('\'"mobile-home-v229138-css"\''), "the mobile home stylesheet ETag matches its path");
ok(source.includes('\'"accountbook-shell-v229136-css"\''), "the shell stylesheet ETag matches its path");
eq(source.includes("accountbook-shell-v22874"), false, "no stale shell stylesheet reference remains");
// V22.8.85: 토큰이 늘면서 셸 내용이 바뀌었다. 직전 주소가 남아 있으면 1년 캐시를 물고 있는
// 브라우저가 새 토큰 없는 셸을 계속 쓴다 — 그 경우 새 토큰은 조용히 무효가 된다.
eq(source.includes("accountbook-shell-v22882"), false, "no superseded shell stylesheet reference remains");
eq(source.includes("mobile-home-v22875"), false, "no stale mobile home stylesheet reference remains");

console.log(`PASS: V22.8.79 month reset and brand icon (${checks} checks)`);
