import { createHash } from "node:crypto";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let passed = 0;
function ok(value, label) {
  if (!value) throw new Error(`FAIL: ${label}`);
  passed += 1;
}
function eq(actual, expected, label) {
  if (actual !== expected) throw new Error(`FAIL: ${label} (expected ${expected}, got ${actual})`);
  passed += 1;
}

const fixture = await createV2265QaFixture();
const fixtureFetch = globalThis.fetch;
let calls = [];
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (url.hostname === "mock.supabase.co") calls.push(url.pathname + url.search);
  return fixtureFetch(input, init);
};

function request(path, options = {}) {
  calls = [];
  return app.fetch(new Request(`https://malhaebook.com${path}`, {
    method: options.method || "GET",
    headers: {
      cookie: Object.prototype.hasOwnProperty.call(options, "cookie") ? options.cookie : options.public ? "" : fixture.cookie,
      "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      ...(options.headers || {}),
    },
  }), fixture.env, {});
}

function countOf(source, text) {
  return String(source || "").split(text).length - 1;
}

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const channels = String(hex).slice(1).match(/../g).map((value) => Number.parseInt(value, 16) / 255);
    const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function exerciseHomeNavState(runtime) {
  function link(href, active = false) {
    const attributes = new Map([["href", href]]);
    const classes = new Set(active ? ["active"] : []);
    const listeners = new Map();
    return {
      classList: {
        contains(name) { return classes.has(name); },
        toggle(name, force) { force ? classes.add(name) : classes.delete(name); },
      },
      getAttribute(name) { return attributes.get(name) || null; },
      setAttribute(name, value) { attributes.set(name, String(value)); },
      removeAttribute(name) { attributes.delete(name); },
      addEventListener(type, listener) { listeners.set(type, listener); },
      fire(type) { listeners.get(type)?.(); },
    };
  }
  const mobile = ["#top", "#feed", "#add", "/settlement-summary", "/menu"].map((href, index) => link(href, index === 0));
  const desktop = ["#top", "#feed", "#add", "/settlement-summary", "/my/analysis", "/budgets", "/menu"].map((href, index) => link(href, index === 0));
  const windowListeners = new Map();
  const mediaListeners = new Map();
  const media = { matches: false, addEventListener(type, listener) { mediaListeners.set(type, listener); } };
  const windowStub = {
    location: { hash: "" },
    matchMedia() { return media; },
    addEventListener(type, listener) { windowListeners.set(type, listener); },
    requestAnimationFrame(listener) { listener(); },
  };
  const documentStub = {
    querySelectorAll(selector) {
      if (selector === ".bottom a.tab") return mobile;
      if (selector === ".homeDesktopNav nav a") return desktop;
      return [];
    },
  };
  new Function("document", "window", runtime)(documentStub, windowStub);
  const all = mobile.concat(desktop);
  const currentCount = () => all.filter((item) => item.getAttribute("aria-current")).length;
  if (currentCount() !== 1 || mobile[0].getAttribute("aria-current") !== "location") return false;
  media.matches = true;
  mediaListeners.get("change")?.();
  desktop[1].fire("click");
  if (currentCount() !== 1 || desktop[1].getAttribute("aria-current") !== "location") return false;
  windowStub.location.hash = "#add";
  windowListeners.get("hashchange")?.();
  return currentCount() === 1 && desktop[2].getAttribute("aria-current") === "location";
}

function exerciseThemeRuntime(runtime) {
  function control(attributes = {}) {
    const values = new Map(Object.entries(attributes));
    const listeners = new Map();
    return {
      textContent: "",
      getAttribute(name) { return values.get(name) || null; },
      setAttribute(name, value) { values.set(name, String(value)); },
      removeAttribute(name) { values.delete(name); },
      addEventListener(type, listener) { listeners.set(type, listener); },
      fire(type) { listeners.get(type)?.(); },
    };
  }
  const root = control();
  root.style = {};
  const status = control();
  const meta = control();
  const themeButtons = ["light", "dark"].map((value) => control({ "data-ab-theme-choice": value }));
  const toneButtons = ["blue", "emerald", "violet", "amber"].map((value) => control({ "data-ab-tone-choice": value }));
  const storage = new Map();
  const windowListeners = new Map();
  const mediaListeners = new Map();
  const media = {
    matches: false,
    addEventListener(type, listener) { mediaListeners.set(type, listener); },
  };
  const documentStub = {
    documentElement: root,
    readyState: "complete",
    querySelector(selector) { return selector === 'meta[name="theme-color"]' ? meta : null; },
    querySelectorAll(selector) {
      if (selector === "[data-ab-theme-choice]") return themeButtons;
      if (selector === "[data-ab-tone-choice]") return toneButtons;
      return [];
    },
    getElementById(id) { return id === "abAppearanceStatus" ? status : null; },
    addEventListener() {},
  };
  const windowStub = {
    localStorage: {
      getItem(key) { return storage.get(key) || null; },
      setItem(key, value) { storage.set(key, String(value)); },
    },
    matchMedia() { return media; },
    addEventListener(type, listener) { windowListeners.set(type, listener); },
  };
  new Function("document", "window", runtime)(documentStub, windowStub);
  const defaultsWork = root.getAttribute("data-ab-theme") === "light"
    && root.getAttribute("data-ab-resolved-theme") === "light"
    && root.getAttribute("data-ab-tone") === "blue";
  themeButtons[1].fire("click");
  toneButtons[2].fire("click");
  const choicesPersist = storage.get("ab:appearance:theme") === "dark"
    && storage.get("ab:appearance:tone") === "violet"
    && root.getAttribute("data-ab-resolved-theme") === "dark"
    && root.getAttribute("data-ab-tone") === "violet"
    && themeButtons[1].getAttribute("aria-pressed") === "true"
    && toneButtons[2].getAttribute("aria-pressed") === "true";
  themeButtons[0].fire("click");
  const backToLight = storage.get("ab:appearance:theme") === "light"
    && root.getAttribute("data-ab-resolved-theme") === "light"
    && status.textContent.includes("라이트 모드");
  // V22.8.79: 시스템 선택지를 없앴으므로 OS 다크 전환이 화면을 흔들면 안 된다.
  media.matches = true;
  mediaListeners.get("change")?.();
  const ignoresOsPreference = root.getAttribute("data-ab-theme") === "light"
    && root.getAttribute("data-ab-resolved-theme") === "light";
  // 예전에 "system" 을 저장해 둔 브라우저는 라이트로 정정돼야 한다.
  storage.set("ab:appearance:theme", "system");
  windowListeners.get("pageshow")?.();
  const migratesLegacySystem = root.getAttribute("data-ab-theme") === "light"
    && root.getAttribute("data-ab-resolved-theme") === "light";
  return defaultsWork && choicesPersist && backToLight && ignoresOsPreference && migratesLegacySystem;
}

try {
  const entry = await request("/my");
  eq(entry.status, 303, "personal entry redirects directly to the selected accountbook");
  ok(calls.length <= 4, "personal entry uses at most four database calls");
  // V22.9.16: the household rows ride along on the membership query (PostgREST embedding).
  ok(calls.some((path) => path.includes("/household_members?") && path.includes("households(")), "accountbooks are embedded in the membership query");
  ok(!calls.some((path) => path.includes("/households?id=in.")), "no separate bulk accountbook query remains");
  ok(!calls.some((path) => path.includes("/households?id=eq.")), "personal entry avoids per-accountbook lookup queries");

  // Exercise the larger current-month home independently of the calendar date in CI.
  const clockBeforeHome = globalThis.__AB_QA_FIXED_NOW_MS;
  globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-07-15T12:00:00+09:00");
  const home = await request("/app?month=2026-07&household_id=house-home");
  if (clockBeforeHome === undefined) delete globalThis.__AB_QA_FIXED_NOW_MS;
  else globalThis.__AB_QA_FIXED_NOW_MS = clockBeforeHome;
  eq(home.status, 200, "optimized personal home renders");
  const homeHtml = await home.text();
  const homeBytes = Buffer.byteLength(homeHtml);

  // V22.8.56: 실사용 부하 기준 홈 HTML 예산(AGENTS.md 필수 보호 기준).
  // 200행은 한 달 활발한 사용의 상한선에 가깝고, 그 이상에서는 피드가 10장으로
  // 고정돼 크기가 평탄해진다(400행·3,200행 모두 43.5KB 부근).
  // 35KB는 카드가 6장뿐인 기준 픽스처에서 정한 값이라 실사용 부하에는 적용되지 않는다.
  //
  // V22.8.74 예산 재검토. 이 검사는 2026-07 을 고정으로 보고 있었는데, 그 달이
  // 지나고 나면 "오늘" 표시가 붙지 않아 페이지가 더 작아진다. 즉 검사가 재던 것은
  // 사용자가 흔히 보는 경우가 아니라 우연히 더 작은 경우였다. 실제로 같은 소스를
  // 그 달 안에서 재면 45,084 B 로 이미 예산(45,056 B)을 넘었고, CI 가 8월에 돌아서
  // 통과했을 뿐이다. 그래서 언제 돌려도 같은 최악 사례를 재도록 "이번 달"을 본다.
  //
  // 같은 날짜(2026-07-20) 기준 성장 이력:
  //   V22.8.68~71  44,977 B  → 예산 아래 79 B
  //   V22.8.73     45,084 B  → 예산 초과 28 B (본문 바로가기·캘린더 도트)
  //   V22.8.74     45,046 B  → 선택되지 않은 option 의 잉여 공백 제거로 38 B 회수
  // V22.9.25: enforce the protected 44 KiB budget in the same fixed current month.
  const REALISTIC_HOME_BUDGET = 44 * 1024;
  const realisticFixture = await createV2265QaFixture();
  let realisticHomeBytes = 0;
  let realisticFeedCards = 0;
  let realisticLargest = { bytes: 0, day: "" };
  const clockBeforeLoad = globalThis.__AB_QA_FIXED_NOW_MS;
  globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-07-15T12:00:00+09:00");
  try {
    const categories = ["식비", "카페/간식", "교통/차량", "장보기", "주거/관리", "쇼핑", "의료/건강", "구독"];
    const payments = ["국민카드", "현대카드", "카카오페이", "현금", "계좌이체"];
    // 사용자가 가장 자주 보는 화면은 "이번 달"이고, 그 달에는 오늘 표시가 더 붙어
    // 페이지가 가장 커진다. 검사가 언제 돌든 그 최악 사례를 재도록 이번 달로 만든다.
    const realisticMonth = "2026-07";
    for (let index = 0; index < 200; index += 1) {
      const day = String((index % 28) + 1).padStart(2, "0");
      realisticFixture.db.transactions.push({ id: `budget-${index}`, household_id: "house-home", user_id: "user-bin", transaction_date: `${realisticMonth}-${day}`, type: index % 9 === 0 ? "income" : "expense", amount: 1000 + (index * 137) % 90000, category: categories[index % categories.length], memo: `실사용 기록 ${index} 항목`, payment_method: payments[index % payments.length], source: "web", created_at: `${realisticMonth}-${day}T09:00:00.000Z` });
    }
    const realisticHome = await app.fetch(new Request(`https://malhaebook.com/app?month=${realisticMonth}&household_id=house-home`, { headers: { cookie: realisticFixture.cookie, "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" } }), realisticFixture.env, {});
    const realisticHtml = await realisticHome.text();
    realisticHomeBytes = Buffer.byteLength(realisticHtml);
    realisticFeedCards = (realisticHtml.match(/class="v8-tx"/g) || []).length;
    // V22.9.150 홈 개편: 새 홈은 요일에 따라 카드가 달라져(월·화요일에만 서는 ‘지난주 한 장’, 요일마다 다른 ‘이번 주’ 일곱 칸) 15일(수)이 더는 그 달의
    // 가장 큰 날이 아니다 — 같은 부하로 서른하루를 모두 재면 월요일이 가장 크다(7월 20일 39,261 B, 15일 37,734 B: 15일만 재면 1.5 KB 작게 잰다).
    // 위 주석대로 이 검사는 최악 사례를 재야 하므로, 날마다 재어 가장 큰 날로도 같은 예산을 건다(가장 큰 날이 어느 날이 되든 따라간다).
    for (let dayOfMonth = 1; dayOfMonth <= 31; dayOfMonth += 1) {
      const dayKey = `${realisticMonth}-${String(dayOfMonth).padStart(2, "0")}`;
      globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${dayKey}T12:00:00+09:00`);
      const dayHome = await app.fetch(new Request(`https://malhaebook.com/app?month=${realisticMonth}&household_id=house-home`, { headers: { cookie: realisticFixture.cookie, "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" } }), realisticFixture.env, {});
      const dayBytes = dayHome.status === 200 ? Buffer.byteLength(await dayHome.text()) : Number.POSITIVE_INFINITY;
      if (dayBytes > realisticLargest.bytes) realisticLargest = { bytes: dayBytes, day: dayKey };
    }
  } finally {
    realisticFixture.restore();
    if (clockBeforeLoad === undefined) delete globalThis.__AB_QA_FIXED_NOW_MS;
    else globalThis.__AB_QA_FIXED_NOW_MS = clockBeforeLoad;
  }
  const externalScripts = Array.from(homeHtml.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi), (match) => match[1]);
  ok(homeBytes < 35 * 1024, `personal home HTML stays below the 35 KiB baseline-fixture budget (${homeBytes} bytes)`);
  // 6행 픽스처는 피드 카드가 6장뿐이라 예산에 항상 들어간다. 실사용 부하에서도
  // 예산을 지키는지 확인해야 카드 마크업이 커지는 회귀를 잡을 수 있다.
  ok(realisticHomeBytes <= REALISTIC_HOME_BUDGET, `personal home HTML stays within the 44 KiB realistic-load budget while viewing the current month with 200 rows (${realisticHomeBytes} bytes, budget ${REALISTIC_HOME_BUDGET})`);
  ok(realisticLargest.bytes >= realisticHomeBytes && realisticLargest.bytes <= REALISTIC_HOME_BUDGET, `personal home HTML stays within the 44 KiB realistic-load budget on the largest day of that month as well (${realisticLargest.day}: ${realisticLargest.bytes} bytes, budget ${REALISTIC_HOME_BUDGET})`);
  eq(realisticFeedCards, 10, "realistic home still renders the standard ten feed cards");
  eq(countOf(homeHtml, 'href="/assets/mobile-home-v229138.css"'), 1, "home loads the byte-preserved base stylesheet once");
  eq(countOf(homeHtml, 'href="/assets/accountbook-shell-v229136.css"'), 1, "home loads the current shell stylesheet once");
  // V22.9.150 홈 개편: 홈은 새 화면 자산 둘(/assets/home-v229150.css · /assets/home-v229150.js, 1년 캐시)을 더 싣는다. 빠진 자산은 없다 —
  // 바깥 스크립트 4 → 5(같은 주소를 두 번 싣지 않는다), 스타일시트 2 → 3. 새 스크립트는 그리기를 막지 않게 defer 로 싣는다(다른 홈 런타임과 같다).
  eq(countOf(homeHtml, 'href="/assets/home-v229150.css"'), 1, "home loads the redesigned home stylesheet once");
  eq(countOf(homeHtml, '<script src="/assets/home-v229150.js" defer></script>'), 1, "home loads the redesigned home runtime once, deferred");
  ok(externalScripts.length === 5 && new Set(externalScripts).size === 5 && externalScripts.includes("/assets/accountbook-theme-v22946.js") && externalScripts.includes("/assets/mobile-home-shell-v229162.js") && externalScripts.includes("/assets/home-v229150.js") && externalScripts.includes("/assets/accountbook-nav-v22987.js") && externalScripts.includes("/assets/accountbook-v5-v229160.js"), "home loads the theme, preserved mobile runtime, redesigned home runtime, versioned V5 navigation, and shared V5 bundle");
  ok(!homeHtml.includes("mobile-home-v22810-home-shell"), "unreleased first-pass asset path is absent");
  ok(/<body class="[^"]*abMobileAppSurface[^"]*abV22812Shell[^"]*">/.test(homeHtml), "home opts into the scoped theme and unified app shell");
  // V22.9.137 U-13: 홈의 들어온 돈·나간 돈 칸(homeMetrics, V5 KPI 격자)은 ‘이번 달 요약’ 카드(homeSummary — 홈 자산이 꾸민다)로 바뀌었다.
  ok(homeHtml.includes('class="abLayoutNav abNavMobileDrawer"') && !homeHtml.includes('class="homeDesktopNav"') && !homeHtml.includes('class="bottom"') && homeHtml.includes('class="appTop abV5PageHeader"') && homeHtml.includes('<section class="homeSummary" aria-labelledby="homeSummaryTitle">') && !homeHtml.includes('class="homeMetrics') && homeHtml.includes('aria-label="가계부 주요 메뉴"'), "home uses the shared V5 header, KPI grid, and functional mobile-drawer navigation landmarks");
  ok(homeHtml.includes("/settlement-summary?month=2026-07&amp;household_id=house-home"), "home navigation preserves escaped month and accountbook context");
  ok(homeHtml.includes("우리집 생활비") && homeHtml.includes("3,200,000"), "home preserves selected accountbook data and amounts");
  ok(!homeHtml.includes('id="v2281GuidedUiUxStyle"') && !homeHtml.includes("parseKoreanAmount(text)"), "large shared CSS and runtime are not repeated inline");
  // V22.8.94(8.4): 홈 구성이 (가계부·사용자) 설정 한 줄을 더 읽는다. 지키려는 것은
  // "홈이 질의를 흩뿌리지 않는다"이고 그건 그대로다 — 늘어난 하나가 정확히 그
  // 한 줄인지까지 아래에서 확인한다.
  ok(calls.length <= 9, `personal home uses at most nine database calls (${calls.length})`);
  eq(calls.filter((path) => path.includes("/accountbook_settings?")).length, 2, "home settings are fetched in two single round trips");
  const layoutCall = calls.filter((path) => decodeURIComponent(path).includes("key=eq.home-layout:v1:"));
  eq(layoutCall.length, 1, "the home layout is read exactly once");
  ok(layoutCall[0].includes("limit=1"), "the home layout read stays a single row");
  // V22.9.16: member profiles ride along on the household_members query (PostgREST embedding).
  ok(calls.some((path) => path.includes("/household_members?household_id=") && path.includes("users(")), "member profiles are embedded in the member query");
  ok(!calls.some((path) => path.includes("/users?id=in.")), "no separate bulk member-profile query remains");
  ok(!calls.some((path) => /[?&]offset=(?!0(?:&|$))/.test(decodeURIComponent(path))), "short lists stop without an empty pagination probe");
  ok(home.headers.get("cache-control")?.includes("no-store"), "personal home HTML remains no-store");

  // V22.9.150 홈 개편: 기준 픽스처 홈(35 KiB 예산)도 같은 까닭으로 날마다 잰다 — 가장 큰 날은 ‘지난주 한 장’ 과 챌린지 카드가 함께 보이는 7월 6일(월) 33,400 B 이고
  // 15일(수)은 31,912 B 다. DB 요청 수를 보는 위 단언들이 15일 홈의 calls 를 쓰므로 그 단언들 뒤에서 잰다.
  let largestBaselineHome = { bytes: 0, day: "" };
  const clockBeforeSweep = globalThis.__AB_QA_FIXED_NOW_MS;
  try {
    for (let dayOfMonth = 1; dayOfMonth <= 31; dayOfMonth += 1) {
      const dayKey = `2026-07-${String(dayOfMonth).padStart(2, "0")}`;
      globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${dayKey}T12:00:00+09:00`);
      const dayHome = await request("/app?month=2026-07&household_id=house-home");
      const dayBytes = dayHome.status === 200 ? Buffer.byteLength(await dayHome.text()) : Number.POSITIVE_INFINITY;
      if (dayBytes > largestBaselineHome.bytes) largestBaselineHome = { bytes: dayBytes, day: dayKey };
    }
  } finally {
    if (clockBeforeSweep === undefined) delete globalThis.__AB_QA_FIXED_NOW_MS;
    else globalThis.__AB_QA_FIXED_NOW_MS = clockBeforeSweep;
  }
  ok(largestBaselineHome.bytes >= homeBytes && largestBaselineHome.bytes < 35 * 1024, `personal home HTML stays below the 35 KiB baseline-fixture budget on the largest day of that month as well (${largestBaselineHome.day}: ${largestBaselineHome.bytes} bytes)`);

  const feedExpansionRows = Array.from({ length: 6 }, (_, index) => ({
    id: `tx-home-feed-${index + 1}`,
    household_id: "house-home",
    user_id: "user-bin",
    transaction_date: `2026-07-${String(index + 10).padStart(2, "0")}`,
    type: "expense",
    amount: 1000 + index,
    category: "생활용품",
    memo: `홈 더보기 검증 ${index + 1}`,
    payment_method: "국민카드",
    source: "web",
    raw_text: `홈 더보기 검증 ${index + 1}`,
  }));
  fixture.db.transactions.push(...feedExpansionRows);
  const expandedHome = await request("/app?month=2026-07&household_id=house-home");
  const expandedHomeHtml = await expandedHome.text();
  ok(expandedHome.status === 200 && /<a class="btn homeFeedAllBtn"[^>]*href="[^"]*feed=all[^"]*#feed"[^>]*>전체 11건 조회<\/a>/.test(expandedHomeHtml), "home renders the real 11-row feed button with its dedicated contrast scope");
  fixture.db.transactions.splice(fixture.db.transactions.length - feedExpansionRows.length, feedExpansionRows.length);

  // V22.9.150 홈 개편: 거래내역 탭(tab=transactions)은 그대로다 — 홈 카드가 없으니 새 홈 자산 둘도 싣지 않는다(바깥 스크립트는 예전 넷).
  const transactionsTab = await request("/app?tab=transactions&month=2026-07&household_id=house-home");
  const transactionsTabHtml = await transactionsTab.text();
  const transactionsTabScripts = Array.from(transactionsTabHtml.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi), (match) => match[1]);
  ok(transactionsTab.status === 200 && transactionsTabScripts.length === 4 && !transactionsTabHtml.includes("/assets/home-v229150.") && !transactionsTabHtml.includes('class="hv2"'), "the transactions tab keeps its four runtimes and loads neither redesigned home asset");

  // V22.9.150 홈 개편: 홈이 싣는 스타일시트에 새 홈 CSS 가 더해졌다 — 다른 홈 자산과 같은 전달 규칙(GET·HEAD, CSS MIME, immutable, ETag, DB 요청 없음)을 본다.
  const cssPaths = ["/assets/mobile-home-v229138.css", "/assets/home-v229150.css", "/assets/accountbook-shell-v22811.css", "/assets/accountbook-shell-v229136.css"];
  for (const path of cssPaths) {
    const get = await request(path);
    const bytes = Buffer.from(await get.arrayBuffer());
    const body = bytes.toString("utf8");
    const getDatabaseCalls = calls.length;
    const head = await request(path, { method: "HEAD" });
    const headBody = await head.text();
    const headDatabaseCalls = calls.length;
    eq(get.status, 200, `${path} GET succeeds`);
    ok(head.status === 200 && headBody.length === 0, `${path} HEAD succeeds without a body`);
    ok(get.headers.get("content-type")?.startsWith("text/css") && head.headers.get("content-type")?.startsWith("text/css"), `${path} uses CSS MIME for GET and HEAD`);
    ok(get.headers.get("cache-control")?.includes("immutable") && get.headers.get("etag") === head.headers.get("etag"), `${path} keeps immutable caching and matching ETags`);
    ok(body.length > 100, `${path} returns non-empty CSS`);
    eq(getDatabaseCalls, 0, `${path} GET requires no database access`);
    eq(headDatabaseCalls, 0, `${path} HEAD requires no database access`);
    if (path === "/assets/mobile-home-v229138.css") {
      // V22.8.97(M2 블록 3): 최근 7일 스트립의 스타일이 들어왔다. 주소를 v22896 →
      // v22897 로 올리고 고정 해시도 함께 옮긴다.
      // V22.8.93(8.2): 홈 게이지가 620ms · 지정 이징으로 움직이고, 동작 줄이기를
      // 켜면 전환을 걷어내는 규칙이 이 자산에 들어왔다. 숫자 쪽 전환과 **같은 값**을
      // 써야 한 동작으로 읽힌다. 바이트 고정 자산이라 내용이 바뀌면 주소를 올려야
      // 하는데, 이 파일의 주소는 V22.8.92 에서 이미 v22892 로 올렸고 그 배포가
      // 아직 나가지 않았으므로 같은 주소 안에서 해시만 옮긴다.
      // V22.9.0: 예산 초과 상태 색(.homeBudget.isWarn/.isOver, .homeReport.isWarn/.isOver)이
      // 들어오고, 이 화면 어디에도 쓰이지 않던 .progress 두 규칙(132 B)이 빠졌다.
      // 내용이 바뀌었으니 주소를 v22897 → v2290 으로 올리고 고정 해시도 함께 옮긴다.
      // V22.9.18: 최근 내역 행 본문이 수정 접기의 summary 가 되면서 그 모양 규칙이
      // 들어왔다. 내용이 바뀌었으니 주소를 v22914 → v22918 로 올리고 해시를 옮긴다.
      // V22.9.19: 영수증 화면을 없애면서 그 규칙이 빠졌다. 주소를 v22918 → v22919 로 올리고 해시를 옮긴다.
      // V22.9.40 A3(감사 U9): 수정 폼 11px 라벨 색과 다크 읽기 전용 지출자 칸 규칙이 바뀌어 주소를 v22919 → v22940 으로
      // 올리고 해시를 옮긴다. 옛 v22919 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에서 그대로 내려간다.
      // V22.9.79 F-4: 좁은 화면에서 긴 이름·큰 금액이 칸 밖으로 밀던 격자 규칙(minmax(0,1fr)·min-width:0·overflow-wrap)이 더해져
      // 주소를 v22940 → v22979 로 올리고 해시를 옮긴다. 옛 v22940 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에서 그대로 내려간다.
      // V22.9.84 T-04: 입력 카드(#add.panel) 테두리 리터럴(#dbe7f4·#e8edf4)이 --ab12-line 토큰이 되어 주소를 v22979 → v22984 로
      // 올리고 해시를 옮긴다. 옛 v22979 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에서 그대로 내려간다.
      // V22.9.85 T-10: SMART NOTICE 뒤 장식 그래프 이모지(.homeNotice:after 📊) 규칙이 빠져 주소를 v22984 → v22985 로
      // 올리고 해시를 옮긴다. 옛 v22984 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에서 그대로 내려간다.
      // V22.9.125(글자·굵기 눈금, 위계): 굵기·크기·모서리 값이 눈금으로 바뀌어 주소를 v22985 → v229125 로 올리고 해시를 옮긴다.
      // 옛 v22985 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에서 그대로 내려간다.
      // V22.9.136(간격·색 정리): 홀수 px 간격·회색 글자색이 눈금으로 바뀌어 주소를 v229125 → v229136 으로 올리고 해시를 옮긴다.
      // 옛 v229125 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에서 그대로 내려간다(validate-v229136-spacing-color 가 옛 해시를 본다).
      // V22.9.137(홈 단순화): 날짜 머리·한 줄 거래 행·‘이번 달 요약’ 카드·가벼운 챌린지 카드 규칙이 더해져 주소를 v229136 → v229137 로 올리고 해시를 옮긴다.
      // 옛 v229136 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에서 그대로 내려간다(validate-immutable-asset-addresses-v2299 가 옛 해시를 본다).
      // V22.9.138(빠른 입력 시트 3층): 큰 금액 칸(56px·숫자 폭 고정)·자주 쓰는 칩 한 줄 규칙(칩의 초점 테두리는 줄 안쪽에)이 더해져 주소를 v229137 → v229138 로 올리고 해시를 옮긴다.
      // 옛 v229137 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에서 그대로 내려간다(validate-v229138-quick-sheet 가 옛 해시를 본다).
      eq(createHash("sha256").update(bytes).digest("hex"), "02d289c5f4b590158907cfc385a1506cc9d90f2a6f360e98f6087e6013b6ee57", "legacy home stylesheet bytes remain pinned");
    }
  }

  // V22.9.85: v22915 보관본은 옛 주소 정리로 뺐다. 보관본 응답 검사는 남은 보관본(운영 V22.9.80 홈 런타임)으로 한다.
  const legacyJs = await request("/assets/mobile-home-v22980.js");
  const legacyBytes = Buffer.from(await legacyJs.arrayBuffer());
  const legacyJsGetDatabaseCalls = calls.length;
  const legacyHead = await request("/assets/mobile-home-v22980.js", { method: "HEAD" });
  const legacyJsHeadDatabaseCalls = calls.length;
  // V22.9.8: 공유로 들어온 값을 스스로 한 번 파싱하는 줄이 이 런타임에 붙었다. 바이트
// V22.9.15: 분류 표가 30개 체계로 바뀌면서 이 런타임이 싣는 규칙도 바뀌었다.
// 고정 자산이므로 주소를 올린다(v2298 → v22915). 고정 해시도 함께 옮긴다.
eq(createHash("sha256").update(legacyBytes).digest("hex"), "d6ad5e2e7599274b472b022649bf4b83a535e163a8a4d947ed7708ced1c59383", "legacy home runtime bytes remain pinned");
  eq(legacyJs.headers.get("etag"), '"mobile-home-v22980-js"', "legacy home runtime ETag remains pinned");
  ok(legacyHead.status === 200 && legacyHead.headers.get("etag") === legacyJs.headers.get("etag"), "legacy runtime HEAD preserves its ETag");
  eq(legacyJsGetDatabaseCalls, 0, "legacy runtime GET requires no database access");
  eq(legacyJsHeadDatabaseCalls, 0, "legacy runtime HEAD requires no database access");

  const shellJs = await request("/assets/mobile-home-shell-v229162.js");
  const shellRuntime = await shellJs.text();
  const shellJsGetDatabaseCalls = calls.length;
  const shellHead = await request("/assets/mobile-home-shell-v229162.js", { method: "HEAD" });
  const shellHeadBody = await shellHead.text();
  const shellJsHeadDatabaseCalls = calls.length;
  eq(shellJs.status, 200, "V22.8.11 home runtime GET succeeds");
  ok(shellHead.status === 200 && shellHeadBody.length === 0, "V22.8.11 home runtime HEAD succeeds without a body");
  ok(shellJs.headers.get("content-type")?.startsWith("text/javascript") && shellJs.headers.get("cache-control")?.includes("immutable"), "V22.8.11 runtime uses immutable JavaScript delivery");
  ok(shellJs.headers.get("etag") === shellHead.headers.get("etag"), "V22.8.11 runtime GET and HEAD ETags match");
  const navStart = shellRuntime.lastIndexOf("(function mobileHomeNavStateClientMain");
  ok(shellRuntime.includes("parseKoreanAmount") && navStart >= 0 && exerciseHomeNavState(shellRuntime.slice(navStart)), "new runtime preserves legacy behavior and synchronizes one current navigation item");
  eq(shellJsGetDatabaseCalls, 0, "V22.8.11 runtime GET requires no database access");
  eq(shellJsHeadDatabaseCalls, 0, "V22.8.11 runtime HEAD requires no database access");

  // V22.9.150 홈 개편: 홈이 더 싣는 새 런타임(/assets/home-v229150.js)도 같은 전달 규칙이다(GET·HEAD, JS MIME, immutable, 판 번호가 든 ETag, DB 요청 없음).
  // 화면은 서버가 완성해 보내므로 이 스크립트는 불려 온 뒤 요청을 더 보내지 않는다(그래프 짚기·‘새로’ 표·요약 복사뿐 — 홈의 왕복 수가 늘지 않는다).
  const homeV2Js = await request("/assets/home-v229150.js");
  const homeV2Runtime = await homeV2Js.text();
  const homeV2JsGetDatabaseCalls = calls.length;
  const homeV2Head = await request("/assets/home-v229150.js", { method: "HEAD" });
  const homeV2HeadBody = await homeV2Head.text();
  const homeV2JsHeadDatabaseCalls = calls.length;
  eq(homeV2Js.status, 200, "redesigned home runtime GET succeeds");
  ok(homeV2Head.status === 200 && homeV2HeadBody.length === 0, "redesigned home runtime HEAD succeeds without a body");
  ok(homeV2Js.headers.get("content-type")?.startsWith("text/javascript") && homeV2Js.headers.get("cache-control")?.includes("immutable") && homeV2Runtime.length > 100, "redesigned home runtime uses immutable JavaScript delivery");
  ok(homeV2Js.headers.get("etag") === '"home-v229150-js"' && homeV2Js.headers.get("etag") === homeV2Head.headers.get("etag"), "redesigned home runtime has a versioned ETag that matches on GET and HEAD");
  ok(!/fetch\(|XMLHttpRequest|sendBeacon|new Image\(|EventSource|WebSocket/.test(homeV2Runtime), "redesigned home runtime sends no requests of its own");
  eq(homeV2JsGetDatabaseCalls, 0, "redesigned home runtime GET requires no database access");
  eq(homeV2JsHeadDatabaseCalls, 0, "redesigned home runtime HEAD requires no database access");

  // 이 런타임은 템플릿 리터럴 안에 문자열로 작성되므로 `\d`, `\s`, `\B`의
  // 백슬래시가 조용히 소실될 수 있다. 문법 오류가 나지 않아 문자열 포함
  // 검사로는 잡히지 않으므로 배포되는 자산에서 함수를 꺼내 실제로 실행한다.
  const shippedFunction = (name) => {
    const head = shellRuntime.indexOf(`function ${name}(`);
    if (head < 0) return null;
    let depth = 0;
    let started = false;
    for (let index = head; index < shellRuntime.length; index += 1) {
      if (shellRuntime[index] === "{") { depth += 1; started = true; }
      else if (shellRuntime[index] === "}") {
        depth -= 1;
        if (started && depth === 0) {
          const helperStart = shellRuntime.indexOf("function moneyTokenSpans(");
          const helperEnd = shellRuntime.indexOf("(function(){var q=");
          const helpers = shellRuntime.slice(helperStart,helperEnd);
          return new Function("document", `${helpers}\n${shellRuntime.slice(head, index + 1)}; return ${name};`)({ activeElement: null });
        }
      }
    }
    return null;
  };
  const shippedParseKoreanAmount = shippedFunction("parseKoreanAmount");
  const shippedAbNorm = shippedFunction("abNorm");
  ok(typeof shippedParseKoreanAmount === "function" && typeof shippedAbNorm === "function", "shipped runtime exposes the quick-input parsers");
  for (const [utterance, expected] of [["커피 5천", 5000], ["월급 250만원", 2500000], ["3만 5천", 35000], ["점심 12000", 12000], ["택시 1만2천", 12000]]) {
    eq(shippedParseKoreanAmount(utterance), expected, `shipped quick-input parser reads "${utterance}" (regex escapes survived template serialization)`);
  }
  eq(shippedAbNorm("starbucks coffee 5000"), "starbucks coffee 5000", "shipped text normalizer keeps latin letters instead of eating an unescaped \\s");
  const shippedAmountFieldState = shippedFunction("quickAmountFieldState");
  ok(typeof shippedAmountFieldState === "function", "shipped runtime provides the amount formatter");
  const amountField = { value: "1234567", setAttribute() {}, setCustomValidity() {} };
  shippedAmountFieldState(amountField, true);
  eq(amountField.value, "1,234,567", "shipped amount formatter preserves thousands separators");

  const stage4NavJs = await request("/assets/accountbook-nav-v22987.js");
  const stage4NavRuntime = await stage4NavJs.text();
  const stage4NavGetDatabaseCalls = calls.length;
  const stage4NavHead = await request("/assets/accountbook-nav-v22987.js", { method: "HEAD" });
  const stage4NavHeadBody = await stage4NavHead.text();
  const stage4NavHeadDatabaseCalls = calls.length;
  eq(stage4NavJs.status, 200, "V22.8.18 stage 4 navigation runtime GET succeeds");
  ok(stage4NavHead.status === 200 && stage4NavHeadBody.length === 0, "V22.8.18 stage 4 navigation runtime HEAD succeeds without a body");
  ok(stage4NavJs.headers.get("content-type")?.startsWith("text/javascript") && stage4NavJs.headers.get("cache-control")?.includes("immutable"), "stage 4 navigation runtime uses immutable JavaScript delivery");
  eq(stage4NavJs.headers.get("etag"), '"accountbook-nav-v22987-js"', "V5 navigation runtime has a versioned ETag");
  ok(stage4NavRuntime.includes('label: "내역"') && stage4NavRuntime.includes('label: "입력"') && stage4NavRuntime.includes('label: "예산"') && stage4NavRuntime.includes('label: "분석"') && stage4NavRuntime.includes('path === "/my/households"') && stage4NavRuntime.includes('event.key !== "Tab"') && stage4NavRuntime.includes('var sidebarActive = active === "home" ? "app" : active') && stage4NavRuntime.includes('if (!document.querySelector(".abLayoutNav")) return') && stage4NavRuntime.includes('data-abv5-search-open') && stage4NavRuntime.includes('data-ab-theme-choice="dark"') && stage4NavRuntime.includes('event.key === "Escape" && dialog && dialog.open') && stage4NavRuntime.includes('event.key === "/"'), "V5 runtime maps the home sidebar state and connects Escape-safe authenticated search, quick actions, and appearance controls");
  eq(stage4NavGetDatabaseCalls, 0, "stage 4 navigation runtime GET requires no database access");
  eq(stage4NavHeadDatabaseCalls, 0, "stage 4 navigation runtime HEAD requires no database access");

  const oldShellCss = await request("/assets/mobile-home-v22810-home-shell.css");
  const oldShellJs = await request("/assets/mobile-home-v22810-home-shell.js");
  ok(oldShellCss.status === 404 && oldShellJs.status === 404, "unreleased first-pass assets are not served");

  const legacyShellCss = await request("/assets/accountbook-shell-v22811.css");
  const legacyShellBytes = Buffer.from(await legacyShellCss.arrayBuffer());
  eq(createHash("sha256").update(legacyShellBytes).digest("hex"), "2322ba028d2faed65d0d2ca68d844584aae7f72fef2733522dd96008d5d08fcf", "V22.8.11 shell stylesheet bytes remain pinned");
  eq(legacyShellCss.headers.get("etag"), '"accountbook-shell-v22811-css"', "V22.8.11 shell stylesheet ETag remains pinned");

  const shellCssResponse = await request("/assets/accountbook-shell-v229136.css");
  const shellCss = await shellCssResponse.text();
  const normalizedShellCss = shellCss.replace(/#fff(?![0-9a-f])/gi, "#ffffff").toLowerCase();
  const verifiedContrastPairs = [
    ["#86efac", "#111827"],
    ["#d1fae5", "#111827"],
    ["#52606f", "#ffffff"],
    // V22.9.136(간격·색 정리): 셸의 #475569 한 곳을 보조 글자 눈금 #475467 로 모았다(흰 바탕 7.6:1 그대로 4.5:1 이상).
    ["#475467", "#ffffff"],
    ["#1d4ed8", "#ffffff"],
    ["#047857", "#ffffff"],
    ["#6d28d9", "#ffffff"],
    ["#92400e", "#ffffff"],
    ["#b3bdc9", "#1e2026"],
    ["#93c5fd", "#1e2026"],
    ["#6ee7b7", "#1e2026"],
    ["#c4b5fd", "#1e2026"],
    ["#fcd34d", "#1e2026"],
    ["#191919", "#fee500"],
    ["#d1fae5", "#123c33"],
    ["#fcd34d", "#49351a"],
  ];
  // V22.8.87(M1): 모바일 상단바의 "작업" 버튼(.abGlobalActionsMobile)을 없앴다.
  // 검색·알림·화면 설정은 전체 메뉴 서랍의 .abNavDrawerActions 안으로 옮겼으므로,
  // 셸이 반응형 공통 조작을 여전히 담고 있는지는 그 클래스로 확인한다.
  const lightMutedPairs = [["#5f6b7a", "#ffffff"], ["#5f6b7a", "#f4f6f8"], ["#5f6b7a", "#f2f4f6"]];
  const tonePairs = [
    ["#1d4ed8", "#e8f3ff"], ["#047857", "#dff7ed"], ["#6d28d9", "#f0e8ff"], ["#92400e", "#fff3d6"],
    ["#93c5fd", "#1d2c42"], ["#6ee7b7", "#123c33"], ["#c4b5fd", "#35255d"], ["#fcd34d", "#49351a"],
  ];
  ok(shellCss.includes("body.abV22812Shell") && shellCss.includes('html[data-ab-resolved-theme="dark"]{background:#141519;color-scheme:dark}') && shellCss.includes("--ab12-accent:#1d4ed8") && shellCss.includes("--abNavW:238px") && shellCss.includes("V22.8.23 UI V5 step 3") && shellCss.includes("V22.8.24 UI V5 shell correctness") && shellCss.includes("V22.8.25 UI V5 global actions") && shellCss.includes(".abGlobalDialog::backdrop") && shellCss.includes(".abGlobalDialog [hidden]{display:none!important}") && shellCss.includes("z-index:2210") && shellCss.includes(".abNavDrawerActions") && shellCss.includes("@media(max-width:899px)") && shellCss.includes("@media(min-width:900px)") && shellCss.includes("body.abV22812Shell.abV5RemainingPage") && shellCss.includes("white-space:normal!important;overflow:visible!important;text-overflow:clip!important") && verifiedContrastPairs.every(([foreground, background]) => normalizedShellCss.includes(foreground) && normalizedShellCss.includes(background) && contrastRatio(foreground, background) >= 4.5), "shared shell preserves contrast, full KPI values, and the dark document canvas while adding visible, correctly layered responsive global actions");
  ok(shellCss.includes("prefers-reduced-motion") && shellCss.includes("focus-visible") && shellCss.includes("font-size:16px"), "shared shell includes motion, focus, and mobile input safeguards");
  ok(lightMutedPairs.every(([foreground, background]) => contrastRatio(foreground, background) >= 4.5) && shellCss.includes("--ab12-muted:#5f6b7a"), "measured light muted text clears 4.5:1 on page, card, and raised surfaces");
  ok(tonePairs.every(([foreground, background]) => contrastRatio(foreground, background) >= 4.5), "all light and dark accent-soft tone pairs clear 4.5:1");
  ok(shellCss.includes("@media(prefers-contrast:more)") && shellCss.includes("@media(forced-colors:active)") && shellCss.includes("min-width:44px!important;min-height:44px!important") && shellCss.includes("color-scheme:light") && shellCss.includes("color-scheme:dark"), "shell supports increased contrast, forced colors, color schemes, and a 44px mobile menu target");
  ok(shellCss.includes("--ab12-action:#1d4ed8") && shellCss.includes("background:var(--ab12-action)!important;color:#fff!important") && shellCss.includes('a.abGlobalActionPrimary span{color:#fff!important}'), "white-text form and global actions use the contrast-safe action token");
  ok(shellCss.includes('html[data-ab-resolved-theme="dark"]') && shellCss.includes('html[data-ab-tone="emerald"]') && shellCss.includes('html[data-ab-tone="violet"]') && shellCss.includes('html[data-ab-tone="amber"]') && !shellCss.includes("body.abV22812Shell:not(.abPageLogin):not(.abPageAccountSecurity) *{color:var(--ab12-text)!important}") && !shellCss.includes("body.abV22812Shell *{color:var(--ab12-text)!important}") && shellCss.includes(".homeOnboardingStep") && shellCss.includes(".appMenuBody .navGroup a") && shellCss.includes(".seg button.on"), "shared shell removes the unsafe global foreground override and keeps all approved color tones");
  ok(shellCss.includes(":is(.badge,.kakaoBtn){background:#FEE500!important;color:#191919!important") && shellCss.includes(".notice:not(.error):not(.ok){background:#123c33!important;color:#d1fae5!important") && shellCss.includes(":is(.warn,.guide){background:var(--ab12-warn-bg)!important;color:var(--ab12-warn-text)!important") && shellCss.includes("--ab12-warn-bg:#49351a;--ab12-warn-text:#fcd34d;--ab12-warn-line:#765b26") && shellCss.includes("body.abV22812Shell.abPageLogin .mobileAccessHelp") && shellCss.includes("body.abV22812Shell.abPageAccountSecurity .identity") && shellCss.includes("body.abV22812Shell.abPageAccountSecurity main.wrap a.btn.secondary"), "dark authentication surfaces preserve Kakao, notice, warning, mobile help, identity, and secondary-action foregrounds");
  ok(shellCss.includes(".homeNotice b{color:var(--ab12-notice-title)!important}") && shellCss.includes(".homeNotice p{color:var(--ab12-notice-text)!important}"), "smart notice foreground follows its dark background");
  ok(shellCss.includes("a.btn,a.primaryBtn") && shellCss.includes("a.btn.secondary,a.btn.light") && shellCss.includes("color:#fff!important"), "dark-mode primary and secondary link buttons keep explicit contrasting foregrounds");
  ok(shellCss.includes("#feed>a.btn.homeFeedAllBtn") && shellCss.includes("background:var(--ab12-action)!important;color:#fff!important"), "dark home full-feed button has an ID-scoped white-text action rule that wins the legacy cascade");
  ok(shellCss.includes("abPageBudgets") && shellCss.includes("abPageSettlement") && shellCss.includes("abPageSettings") && shellCss.includes(".incomeSummary .emptyIncome") && shellCss.includes(".checks label") && shellCss.includes(".kwCount") && shellCss.includes(".seg button:not(.on)"), "theme coverage includes budgets, settlement, personal settings keywords, and inactive analysis filters");
  ok(shellCss.includes("::placeholder{color:var(--ab12-placeholder)!important") && shellCss.includes("--ab12-placeholder:#52606f") && shellCss.includes('body.abV22812Shell.abV2281 input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"])') && shellCss.includes('background:var(--ab12-input-bg)!important;background-color:var(--ab12-input-bg)!important;color:var(--ab12-text)!important;-webkit-text-fill-color:var(--ab12-text)!important'), "dark form controls outrank the legacy input selector and placeholder text uses explicit contrast-safe tokens");
  ok(shellCss.includes("body.abV22812Shell.abAppSurface .abLayoutNav{width:238px!important}") && shellCss.includes("body.abV22812Shell.abAppSurface{padding-left:238px!important}"), "unified desktop navigation and body offset share the enforced 238px width");
  ok(shellCss.includes("body.abV22812Shell.abAppSurface.abNavCollapsed{padding-left:var(--abNavCollapsed)!important}") && shellCss.includes("body.abV22812Shell.abAppSurface.abNavCollapsed .abLayoutNav{width:var(--abNavCollapsed)!important}"), "collapsed unified navigation keeps its existing compact width contract");

  const themeJs = await request("/assets/accountbook-theme-v22946.js");
  const themeRuntime = await themeJs.text();
  const themeJsGetDatabaseCalls = calls.length;
  const themeHead = await request("/assets/accountbook-theme-v22946.js", { method: "HEAD" });
  const themeJsHeadDatabaseCalls = calls.length;
  ok(themeJs.status === 200 && themeHead.status === 200 && themeHead.headers.get("etag") === themeJs.headers.get("etag"), "theme runtime GET and HEAD succeed with matching ETags");
  ok(themeJs.headers.get("content-type")?.startsWith("text/javascript") && themeJs.headers.get("cache-control")?.includes("immutable"), "theme runtime uses immutable JavaScript delivery");
  ok(exerciseThemeRuntime(themeRuntime), "theme runtime persists light/dark and colour tone, ignores the OS preference, and migrates a stored system value");
  eq(themeJsGetDatabaseCalls, 0, "theme runtime GET requires no database access");
  eq(themeJsHeadDatabaseCalls, 0, "theme runtime HEAD requires no database access");

  const households = await request("/my/households?month=2026-07&household_id=house-home");
  const householdsHtml = await households.text();
  eq(households.status, 200, "accountbook management renders");
  eq(countOf(householdsHtml, 'href="/assets/accountbook-shell-v229136.css"'), 1, "accountbook management loads the shell once");
  ok(householdsHtml.includes("abV22812Shell") && householdsHtml.includes("abPageHouseholds") && householdsHtml.includes("가계부 전환·관리") && householdsHtml.includes('data-key="my-households" class="active"') && !householdsHtml.includes('data-key="members" class="active"') && householdsHtml.includes('class="accountSecurity"') && householdsHtml.includes('class="hhCard active"') && householdsHtml.includes('class="optionGrid"') && shellCss.includes("body.abV22812Shell.abPageHouseholds .hhCard.active") && shellCss.includes("body.abV22812Shell.abPageHouseholds :is(.accountSecurity span,.hhMain span,.sectionHead p,.inlineHelp,.exitGuide,.optionGrid span)"), "management shell scopes its surfaces and selects the exact accountbook-management route");
  ok(householdsHtml.includes("month=2026-07") && householdsHtml.includes("household_id=house-home"), "management navigation preserves month and accountbook context");
  ok(householdsHtml.lastIndexOf('href="/assets/accountbook-shell-v229136.css"') > householdsHtml.lastIndexOf("</style>"), "accountbook shell is the final stylesheet cascade");

  const backup = await request("/my/backup-login?return_to=%2Fapp");
  const backupHtml = await backup.text();
  eq(countOf(backupHtml, 'href="/assets/accountbook-shell-v229136.css"'), 1, "account security loads the shell once");
  ok(backupHtml.includes('action="/my/backup-login"') && backupHtml.includes('name="access_code_confirm"'), "account security form action and confirmation field remain intact");
  ok(backupHtml.includes("abPageAccountSecurity") && backupHtml.includes('class="abLayoutNav ') && backupHtml.includes("abV5RemainingPage"), "account security receives the shared navigation and isolated dark-mode surface scope");

  const login = await request("/my", { public: true });
  const loginHtml = await login.text();
  eq(login.status, 200, "public login renders");
  eq(countOf(loginHtml, 'href="/assets/accountbook-shell-v229136.css"'), 1, "login loads the shell once");
  ok(loginHtml.includes('action="/my/local-login"') && loginHtml.includes('action="/my/local-signup"'), "login and signup form actions remain intact");
  // V22.9.87 T-20: ‘다른 방법으로 접속’ 구분선(.sep)은 카카오 버튼 아래 접힌 칸(로그인 이름으로 로그인)으로 바뀌었다. 그 아래 ‘처음이신가요?’ 줄 같은
  // 보조 글씨는 셸 보조 토큰(라이트 #5f6b7a, 밝은 바탕에서 4.5:1 이상)을 쓰는지를 대신 본다.
  ok(loginHtml.includes("abPageLogin") && loginHtml.includes('<details class="loginLocal" id="login-local"') && loginHtml.includes(".loginNext{display:flex;") && loginHtml.includes("color:var(--ab12-muted,#5f6b7a)"), "login receives its isolated dark scope and contrast-safe muted secondary text");

  const context = "month=2026-07&household_id=house-home";
  const userShellPaths = [
    `/menu?${context}`,
    `/budgets?${context}`,
    `/my/settings?${context}`,
    `/payment-methods?${context}`,
    `/reserve-plans?${context}`,
    `/settlement-summary?${context}`,
    `/smart-tools?${context}`,
    `/my/households?${context}`,
    `/my/members?${context}`,
    `/keyword-guide?${context}`,
    `/my/backup?${context}`,
    `/my/groups?${context}`,
    `/start-guide?${context}`,
    `/reports?${context}`,
    `/my/analysis?${context}`,
    `/households?${context}`,
  ];
  for (const path of userShellPaths) {
    // V22.9.151 계획·리포트 개편: ‘전체 요약’(/my/settings)은 예산 화면이 대신한다 — 같은 달·가계부 질의로 /budgets 에 303 넘기고(본문 없음),
    // 셸·탐색·V5 계약·다크 범위는 넘어간 예산 화면(바로 위 /budgets 줄)이 받는다.
    if (path.startsWith("/my/settings?")) {
      const moved = await request(path);
      const to = new URL(moved.headers.get("location") || "/", "https://malhaebook.com");
      ok(moved.status === 303 && to.pathname === "/budgets" && to.searchParams.get("month") === "2026-07" && to.searchParams.get("household_id") === "house-home", `${path} hands over to the budget page with the same month and accountbook`);
      const landed = await (await request(`${to.pathname}${to.search}`)).text();
      ok(landed.includes("abPageBudgets") && countOf(landed, 'id="budgetPlanForm"') === 1 && !landed.includes("abPageSettings"), "personal settings lands on the budget page, which receives its dark-mode route scope and the one budget plan form");
      continue;
    }
    const response = await request(path);
    const html = await response.text();
    const hasUserNavigation = html.includes('data-nav-scope="user"') && html.includes('class="abLayoutNav ') && !html.includes('class="appMenu"')
      && (!path.startsWith("/my/analysis?") || (html.includes('class="filterBar abV5FilterBar"') && html.includes('class="kpiRow abV5KpiGrid"')));
    const expectsRemainingPage = ["/budgets?", "/payment-methods?", "/reserve-plans?", "/smart-tools?", "/my/households?", "/my/members?", "/keyword-guide?", "/my/backup?", "/my/groups?", "/start-guide?", "/reports?", "/households?"].some((prefix) => path.startsWith(prefix));
    // V22.9.151 계획·리포트 개편: 계획 화면 둘(예산·정기)은 옛 .hero 머리말(후처리가 abV5PageHeader 를 다는 틀) 대신 새 머리줄(<header class="… pl2Top …"> — 제목 h1·달 이동·가계부 고르기)을
    // 쓴다. 그 두 화면은 머리줄 하나(h1 한 개, 옛 V5 머리말 없음)를, 나머지는 예전처럼 V5 머리말을 본다.
    const planPage = ["/budgets?", "/reserve-plans?"].some((prefix) => path.startsWith(prefix));
    const hasPageHeader = planPage
      ? /<header class="[^"]*\bpl2Top\b[^"]*"><h1>[^<]+<\/h1>/.test(html) && countOf(html, "<h1") === 1 && !html.includes("abV5PageHeader")
      : html.includes("abV5PageHeader");
    const hasRemainingPageContract = !expectsRemainingPage || (html.includes("abV5RemainingPage") && hasPageHeader);
    ok(response.status === 200 && countOf(html, 'href="/assets/accountbook-shell-v229136.css"') === 1 && countOf(html, 'src="/assets/accountbook-theme-v22946.js"') === 1 && html.includes("abV22812Shell") && hasUserNavigation && hasRemainingPageContract, `${path} receives one centralized user navigation and the V5 authenticated-page contract exactly once`);
    if (path.startsWith("/budgets?")) ok(html.includes("abPageBudgets"), "budget center receives its dark-mode route scope");
    if (path.startsWith("/settlement-summary?")) ok(html.includes("abPageSettlement") && html.includes('<h1>정산</h1>') && html.includes('class="filters abV5ControlBar"') && html.includes('class="grid abV5KpiGrid"'), "settlement receives its V5 page header, controls, KPI grid, and dark-mode route scope");
    if (path.startsWith("/my/members?")) ok(html.includes("abPageMembers"), "member management receives its dark-mode route scope");
    if (path.startsWith("/keyword-guide?")) ok(html.includes("abPageKeywords"), "standalone keyword management receives its dark-mode route scope");
    if (path.startsWith("/my/backup?")) ok(html.includes("abPageBackup"), "backup management receives its dark-mode route scope");
    if (path.startsWith("/start-guide?")) ok(html.includes("abPageGuide"), "start guide receives its dark-mode route scope");
    if (path.startsWith("/menu?")) {
      ok(html.includes("화면 설정") && html.includes('data-ab-theme-choice="light"') && html.includes('data-ab-theme-choice="dark"') && html.includes('data-ab-tone-choice="amber"'), "menu exposes accessible theme and color-tone controls");
    }
  }

  fixture.env.ADMIN_SESSION_SECRET = "qa-admin-session-v22811";
  fixture.env.ADMIN_API_TOKEN = "qa-admin-api-v22811";
  const adminHeaders = { authorization: `Bearer ${fixture.env.ADMIN_API_TOKEN}` };
  const excludedShellPaths = [
    { path: "/?legacy=1", headers: adminHeaders },
    { path: "/admin-view", headers: adminHeaders },
    { path: `/households?${context}`, headers: adminHeaders, scope: "admin" },
    { path: `/identity-audit?${context}`, headers: adminHeaders, scope: "admin" },
    { path: "/settings", headers: adminHeaders, scope: "admin" },
    { path: "/deployment-check", headers: adminHeaders, scope: "ops" },
    { path: "/ui-polish-check", headers: adminHeaders, scope: "ops" },
    { path: "/final-release", headers: adminHeaders, scope: "ops" },
    { path: "/route-audit", headers: adminHeaders, scope: "ops" },
    { path: "/nav-audit", headers: adminHeaders, scope: "ops" },
    { path: "/ui-audit", headers: adminHeaders, scope: "ops" },
    { path: "/flow-audit", headers: adminHeaders, scope: "ops" },
    { path: "/filter-audit", headers: adminHeaders, scope: "ops" },
    { path: "/feature-map", headers: adminHeaders, scope: "ops" },
    { path: "/deploy-runbook", headers: adminHeaders, scope: "ops" },
    { path: "/release-check", headers: adminHeaders, scope: "ops" },
    { path: "/user-ready-check", headers: adminHeaders, scope: "ops" },
    { path: "/release-dry-run", headers: adminHeaders, scope: "ops" },
    { path: "/diagnostics", headers: adminHeaders, scope: "ops" },
    { path: "/operation-center", headers: adminHeaders, scope: "ops" },
    { path: "/ops-dashboard", headers: adminHeaders, scope: "ops" },
    { path: "/about", public: true },
  ];
  for (const item of excludedShellPaths) {
    const response = await request(item.path, { cookie: "", headers: item.headers, public: item.public });
    const html = await response.text();
    const hasExpectedScope = !item.scope || html.includes(`data-nav-scope="${item.scope}"`);
    const hasAnyUserShellAsset = /accountbook-shell-v\d+/i.test(html);
    // V22.9.9: 판 번호를 박아 두면 자산 주소를 올릴 때마다 이 보장이 조용히 헐거워진다
    // (v22879 만 막고 v2299 는 통과한다). 셸 자산처럼 판 번호를 가리지 않고 본다.
    const hasAnyUserThemeAsset = /accountbook-theme-v\d+/i.test(html);
    ok(response.status === 200 && hasExpectedScope && !html.includes('data-nav-scope="user"') && !hasAnyUserShellAsset && !hasAnyUserThemeAsset && !html.includes("abV22812Shell"), `${item.path} stays outside every version of the user theme shell${item.scope ? ` with ${item.scope} scope` : ""} (status=${response.status}, expectedScope=${hasExpectedScope}, userScope=${html.includes('data-nav-scope="user"')}, shellAsset=${hasAnyUserShellAsset}, themeAsset=${hasAnyUserThemeAsset}, shellClass=${html.includes("abV22812Shell")})`);
  }

  // V22.8.53: 초과 지출 시 홈의 예산 사용률 표기가 100%에서 잘리지 않아야 한다.
  // 막대 너비만 100%에서 멈추고 숫자는 실제 사용률을 보여준다.
  // V22.9.150: 이 장면을 벽시계로 그려, 8월 5일 앞(그래프가 그날까지만 그려 5일자 40만원이 아직 없다)이나 8월 전(앞날 달 — 그래프가 없다)에 돌리면 정상 화면이 떨어졌다(적용분 Codex).
  // 시계를 그 기록 뒤로 고정해 아래 주석의 두 경우를 모두 본다 — 8월을 이번 달로 볼 때(8월 20일)와 지난달로 볼 때(9월 10일).
  for (const [overspendView, overspendDay] of [["viewed as the current month", "2026-08-20"], ["viewed as a past month", "2026-09-10"]]) {
    const clockBeforeOverspend = globalThis.__AB_QA_FIXED_NOW_MS;
    globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${overspendDay}T12:00:00+09:00`);
    const overspendFixture = await createV2265QaFixture();
    try {
      const overspendPost = (path, values) => app.fetch(new Request(`https://malhaebook.com${path}`, {
        method: "POST",
        headers: { cookie: overspendFixture.cookie, origin: "https://malhaebook.com", "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(values).toString(),
      }), overspendFixture.env, {});
      await overspendPost("/admin/transactions", { household_id: "house-home", month: "2026-08", type: "expense", amount: "400000", category: "식비", memo: "초과지출", transaction_date: "2026-08-05", user_id: "user-bin" });
      await overspendPost("/admin/budget/save", { household_id: "house-home", month: "2026-08", category: "식비", amount: "200000" });
      const overspendHome = await app.fetch(new Request("https://malhaebook.com/app?household_id=house-home&month=2026-08", { headers: { cookie: overspendFixture.cookie } }), overspendFixture.env, {});
      const overspendHtml = await overspendHome.text();
      // V22.8.93(9.3): 사용률 숫자가 <span data-ab-num> 로 감싸졌다. 서버가 보내는
      // **글자**는 그대로여야 하므로(스크립트가 없어도 200% 가 보여야 한다) 태그를
      // 걷어낸 뒤 견준다. 지키려던 것은 "표기는 실제 사용률, 막대는 100% 에서 멈춤"이다.
      const shownRate = overspendHtml.replace(/<[^>]*>/g, "").match(/예산 사용률 (\d+)%/);
      eq(shownRate?.[1], "200", `home shows the real budget usage rate when spending exceeds the budget (${overspendView})`);
      // V22.9.150 홈 개편: 예산 막대(.homeProgress)는 없어지고 머리 카드의 흐름 그래프(.hv2Chart)가 그 자리다. 지키려던 것은 그대로다 — 숫자는 실제
      // 사용률(200%)이고 그림은 제 칸을 넘지 않는다. 그래프는 세로 눈금을 가장 큰 값에 맞추므로, 예산의 두 배를 써도 쓴 돈 선과 끝 점이 그림 안(0~100)에
      // 머물고 예산 선은 그 아래에 그대로 보인다(선이 예산 선을 넘어 올라간 모양). 이 달을 지난달로 보든 이번 달로 보든 같은 성질이다.
      const overspendChart = (overspendHtml.match(/<figure class="hv2Chart[\s\S]*?<\/figure>/) || [""])[0];
      const overspendDot = overspendChart.match(/<i class="hv2Dot" style="left:([\d.]+)%;top:([\d.]+)%/);
      const overspendCapY = Number((overspendChart.match(/<line class="hv2Cap" x1="0" y1="([\d.]+)" x2="1000" y2="([\d.]+)"/) || [])[1]);
      const overspendLineYs = ((overspendChart.match(/<path class="hv2Line" d="M([^"]+)"/) || [])[1] || "").split("L").map((pair) => Number(pair.split(" ")[1]));
      // V22.9.150: 고정한 시계가 실제로 그 경우를 그렸는지도 함께 본다 — 지난달로 볼 때만 그래프에 is-past 가 붙는다.
      const overspendPast = /^<figure class="hv2Chart[^"]* is-past"/.test(overspendChart);
      ok(!overspendHtml.includes('class="homeProgress"') && !!overspendDot && [overspendDot?.[1], overspendDot?.[2]].every((value) => Number(value) >= 0 && Number(value) <= 100) && overspendPast === (overspendDay > "2026-08-31"), `home flow chart keeps its end dot inside the plot when spending exceeds the budget (${overspendView}: left ${overspendDot?.[1]}%, top ${overspendDot?.[2]}%, past ${overspendPast})`);
      ok(overspendLineYs.length >= 2 && overspendLineYs.every((y) => y >= 0 && y <= 100) && overspendCapY > Math.min(...overspendLineYs) && overspendCapY <= 100 && Number(overspendDot?.[2]) < overspendCapY, `home flow chart draws the overspent line above the budget line, both inside the plot (${overspendView}: line top ${Math.min(...overspendLineYs)}, budget line ${overspendCapY})`);
      // 그리고 스크립트가 굴릴 값은 **비율**이어야 한다 — 200 을 넘기면 20,000% 가 된다.
      const ratioAttr = overspendHtml.match(/data-ab-num="([\d.]+)" data-ab-num-style="percent"/);
      eq(ratioAttr?.[1], "2", `the rate is handed to the script as a ratio, not a percentage (${overspendView})`);
    } finally {
      overspendFixture.restore();
      if (clockBeforeOverspend === undefined) delete globalThis.__AB_QA_FIXED_NOW_MS;
      else globalThis.__AB_QA_FIXED_NOW_MS = clockBeforeOverspend;
    }
  }

  // V22.8.54: 대량 데이터에서 페이지 왕복 횟수가 줄었는지 + 데이터 손실이 없는지.
  // 페이지 크기를 PostgREST max-rows보다 크게 잡으면 짧은 페이지를 데이터 끝으로
  // 오인해 조용히 잘리므로 합계까지 함께 검증한다.
  const bulkFixture = await createV2265QaFixture();
  const bulkOuterFetch = globalThis.fetch;
  let bulkCalls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "mock.supabase.co") bulkCalls.push(decodeURIComponent(url.pathname + url.search));
    return bulkOuterFetch(input, init);
  };
  try {
    let expectedExpense = 0;
    for (let index = 0; index < 2500; index += 1) {
      const day = String((index % 28) + 1).padStart(2, "0");
      const amount = 1000 + index;
      expectedExpense += amount;
      bulkFixture.db.transactions.push({ id: `perf-${index}`, household_id: "house-home", user_id: "user-bin", transaction_date: `2026-06-${day}`, type: "expense", amount, category: "식비", memo: `perf${index}`, payment_method: "현금", source: "web", created_at: `2026-06-${day}T09:00:00.000Z` });
    }
    bulkCalls = [];
    const bulkHome = await app.fetch(new Request("https://malhaebook.com/app?household_id=house-home&month=2026-06", { headers: { cookie: bulkFixture.cookie } }), bulkFixture.env, {});
    const bulkHtml = await bulkHome.text();
    const transactionQueries = bulkCalls.filter((entry) => entry.startsWith("/rest/v1/transactions"));
    const pageSizes = [...new Set(transactionQueries.map((entry) => entry.match(/limit=(\d+)/)?.[1]))];
    eq(bulkHome.status, 200, "home renders with 2,500 monthly transactions");
    ok(pageSizes.includes("1000"), `bulk transaction pages request 1000 rows (saw ${pageSizes.join(",")})`);
    ok(transactionQueries.length <= 5, `bulk month needs at most five transaction queries (saw ${transactionQueries.length})`);
    // V22.9.137 U-13: 그 달 지출 합계는 ‘이번 달 요약’ 카드의 지출 칸이다(예전 나간 돈 줄).
    const bulkShown = bulkHtml.match(/<div><dt>지출<\/dt><dd><b data-ab-num-unit="원">([\d,]+)<\/b><small>원<\/small><\/dd><\/div>/);
    eq(Number(String(bulkShown?.[1]).replace(/,/g, "")), expectedExpense, "larger pages still total every row (no silent truncation)");
  } finally {
    globalThis.fetch = bulkOuterFetch;
    bulkFixture.restore();
  }

  console.log(`smoke_home_feed_button_contrast: ${passed} checks passed`);
} finally {
  globalThis.fetch = fixtureFetch;
  fixture.restore();
}
