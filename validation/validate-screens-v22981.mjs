// V22.9.81 화면 대비·넘침(screens 묶음) 검사 — U-28·U-29(+같은 유형 훑기)·U-30·U-15·U-16·U-17.
// 화면이 실제로 받는 CSS(셸 자산·다른 자산·페이지 인라인 <style>)를 lib-css-engine-v22981 로 계산한다.
// 다크 = html[data-ab-resolved-theme="dark"], 색조 = html[data-ab-tone] (파랑·에메랄드·보라·호박). 라이트에서 바뀌면 안 되는 값은 V22.9.80 값으로 고정한다.
// 넘침(U-17)은 레이아웃을 계산하지 않고, 넘침을 막는 선언이 그 폭에서 실제로 이기는지를 본다(실제 Chrome 측정 결과는 묶음 보고에 있다).
// 클라이언트 스크립트가 그리는 요소(알림 배지·작은 달력 칸·거래 요약 레일·목표 단추)는 스크립트가 만드는 조상 줄을 그대로 적어 계산한다.
// 사용: node validation/validate-screens-v22981.mjs   (V22981_SOFT=1 또는 --soft: 실패를 세어 끝까지 돌고 마지막에 목록을 찍는다 — 옛 코드에서 몇 개가 깨지는지 볼 때)
import { counter, fixture, page, post, showHomeReports, withClock } from "./lib-audit-v22934.mjs";
import {
  backgroundDecl, beats, blend, bodyClassesOf, byClass, cascade, chain, chainForSelector, colorOf, computed, flatRules, fontOf, inside, isLarge, num,
  pathOf, ratio, resolveVars, servedCssParts, solidBackdrop,
} from "./lib-css-engine-v22981.mjs";

const SOFT = process.env.V22981_SOFT === "1" || process.argv.includes("--soft");
const base = counter("V22.9.81 화면 대비·넘침 검사 통과");
const failed = [];
const passed = [];
let total = 0;
function guard(fn, message) {
  total += 1;
  try { fn(); passed.push(message); } catch (error) {
    if (!SOFT) throw error;
    const detail = String(error.message).split("\n")[0];
    failed.push(detail === message ? message : `${message} — ${detail.slice(0, 140)}`);
  }
}
const ok = (value, message) => guard(() => base.ok(value, message), message);
const eq = (actual, expected, message) => guard(() => base.eq(actual, expected, message), message);
async function section(name, task) {
  try { await task(); } catch (error) {
    if (!SOFT) throw error;
    total += 1;
    failed.push(`${name} 구간이 끝까지 못 돌았다 — ${String(error.message).split("\n")[0].slice(0, 160)}`);
  }
}

const H = "household_id=house-home", M = "month=2026-07";
const MOBILE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const TONES = ["", "emerald", "violet", "amber"];
const toneName = (tone) => tone || "blue";
// V22.9.80 라이트 강조색(네 색조 모두 --ab12-accent 와 --ab12-action 이 같다). 라이트 화면이 그대로인지 이 값으로 본다.
const LIGHT_ACCENT = { "": "#1d4ed8", emerald: "#047857", violet: "#6d28d9", amber: "#92400e" };
const rootOf = (dark, tone) => ({ tag: "html", attrs: { "data-ab-resolved-theme": dark ? "dark" : "light", ...(tone ? { "data-ab-tone": tone } : {}) } });
const opacityOf = (css, el, width) => { let op = 1; for (let e = el; e; e = e.parent) op *= num(cascade(css, e, "opacity", width)?.value); return op; };
function contrast(css, el, width) {
  if (!el) return { fg: "", bg: "", op: 1, r: 0, missing: true };
  const fg = colorOf(css, el, width);
  const bd = solidBackdrop(css, el, width);
  const op = opacityOf(css, el, width);
  const eff = op < 1 && fg && bd.color ? blend(fg, op, bd.color) : fg;
  return { fg, bg: bd.color || `?(${bd.unknown || "없음"})`, op, r: fg && bd.color ? ratio(eff, bd.color) : 0 };
}
const show = (c) => (c.missing ? "요소 없음" : `${c.fg || "?"} / ${c.bg}${c.op < 1 ? ` 투명도 ${c.op.toFixed(2)}` : ""} = ${c.r.toFixed(2)}:1`);
const bgOf = (css, el, width) => (el ? solidBackdrop(css, el, width).color : "");
// 요소를 못 찾으면 null(검사가 실패로 센다).
function find(html, match, opts, ...extra) { try { return pathOf(html, match, opts, ...extra); } catch { return null; } }
// padding 처럼 한 줄 선언(padding)과 쪽 선언(padding-left)이 섞인 값을 이기는 선언 기준으로 푼다.
function sideValue(css, el, prop, side, width) {
  if (!el) return "";
  const short = cascade(css, el, prop, width), long = cascade(css, el, `${prop}-${side}`, width);
  const win = !short ? long : !long ? short : beats(long.key, short.key) ? long : short;
  if (!win) return "";
  if (win === long) return long.value.trim();
  const v = short.value.trim().split(/\s+/);
  const four = v.length === 1 ? [v[0], v[0], v[0], v[0]] : v.length === 2 ? [v[0], v[1], v[0], v[1]] : v.length === 3 ? [v[0], v[1], v[2], v[1]] : v;
  return four[{ top: 0, right: 1, bottom: 2, left: 3 }[side]];
}
const valueOf = (css, el, prop, width) => (el ? String(computed(css, el, prop, width) ?? "").replace(/\s+/g, " ").trim() : "");

async function load(fx, path, { cookie = fx.cookie, ua = DESKTOP } = {}) {
  const res = await page(fx, path, { cookie, headers: { "user-agent": ua } });
  const { parts, css } = res.status === 200 ? await servedCssParts(fx, res.html, cookie) : { parts: [], css: "" };
  return { ...res, parts, css, bodyClasses: bodyClassesOf(res.html) };
}

// 같은 유형 훑기: 한 규칙 안에서 글씨를 흰색으로 고정하고 바탕을 토큰(var(--…))으로 준 규칙을 모두 찾아, 다크에서 흰 글씨 대비를 잰다.
// 로고(.abNavLogo·.abNavMobileTop a>span)와 그 안의 표식은 aria-hidden 그림만 든 자리라 뺀다(아래에서 글자가 없음을 함께 확인한다).
const WHITE = /^(#fff|#ffffff|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\)|var\(--on-accent\))$/i;
const LOGO = (sel) => /\.abNavLogo\b|\.abNavMobileTop a>span|\.abBrandMark\b/.test(sel);
function whiteOnTokenFailures(load, dark, tone, width) {
  const out = [];
  for (const part of load.parts) {
    for (const rule of flatRules(part.text)) {
      if (!rule.decls.some((d) => d.prop === "color" && WHITE.test(d.value))) continue;
      if (!rule.decls.some((d) => (d.prop === "background" || d.prop === "background-color") && /var\(--/.test(d.value))) continue;
      for (const sel of rule.sels) {
        if (LOGO(sel)) continue;
        const el = chainForSelector(sel, { dark, tone, bodyClasses: load.bodyClasses });
        if (!el || colorOf(load.css, el, width) !== "#ffffff") continue;
        const bd = solidBackdrop(load.css, el, width);
        if (!bd.color) continue;
        const need = isLarge(fontOf(load.css, el, width)) ? 3 : 4.5;
        const r = ratio("#ffffff", bd.color);
        if (r < need) out.push(`${sel} 흰 글씨/${bd.color} ${r.toFixed(2)}:1 < ${need}`);
      }
    }
  }
  return out;
}

await withClock("2026-07-15", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "screens-v22981-admin";
  fx.env.ADMIN_SESSION_SECRET = "screens-v22981-admin-session-secret";
  const login = await post(fx, "/login", { password: fx.env.ADMIN_PASSWORD }, { cookie: "" });
  const admin = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(admin), "관리자 로그인 쿠키를 받았다(옛 관리자 화면·PC 분석 계산용)");

  const home = await load(fx, `/app?${M}&${H}`);
  const homeMobile = await load(fx, `/app?${M}&${H}`, { ua: MOBILE });
  // V22.9.150 홈 개편: 기본 홈은 소비 흐름을 접어 두고 그래프를 싣지 않는다. U-15 가 재는 일별 그래프(빈 날 칸)는 ‘일별’ 을 고른 홈(trend=daily)에 열린 채 있다.
  const homeDailyMobile = await load(fx, `/app?${M}&${H}&trend=daily`, { ua: MOBILE });
  const report = await load(fx, `/my/analysis?${M}&${H}&view=report`);
  const reportMobile = await load(fx, `/my/analysis?${M}&${H}&view=report`, { ua: MOBILE });
  const goals = await load(fx, `/goals?${M}&${H}`);
  const budgets = await load(fx, `/budgets?${M}&${H}`);
  const transactions = await load(fx, `/app?${M}&${H}&tab=transactions`);
  const pcAnalysis = await load(fx, `/analysis?${M}&${H}`, { cookie: `${fx.cookie}; ${admin}` });
  for (const [name, l] of [["홈", home], ["홈(모바일)", homeMobile], ["홈(모바일, 일별 그래프)", homeDailyMobile], ["종합 리포트", report], ["종합 리포트(모바일)", reportMobile], ["목표", goals], ["예산", budgets], ["거래 탭", transactions], ["PC 분석", pcAnalysis]]) {
    ok(l.status === 200 && l.parts.some((p) => /\/assets\/accountbook-shell-v\d+\.css/.test(p.origin)), `${name} 화면이 200 으로 셸 CSS 자산을 싣는다`);
  }

  // ── U-28 다크 알림 배지 ───────────────────────────────────────────────────────────────────
  await section("U-28", async () => {
    // 배지는 nav-search-notif-mains 가 body 끝에 붙이는 빠른 실행 줄(.abGlobalActions)과 공통 작업 대화상자 안에 하나씩 있다.
    const badges = (l, dark, tone) => [
      ["빠른 실행 줄", chain(rootOf(dark, tone), { tag: "body", classes: l.bodyClasses }, { tag: "div", classes: ["abGlobalActions"] }, { tag: "button", classes: ["abGlobalAction"] }, { tag: "span", classes: ["abV5NotifBadge"] })],
      ["공통 작업 대화상자", chain(rootOf(dark, tone), { tag: "body", classes: l.bodyClasses }, { tag: "dialog", classes: ["abGlobalDialog"] }, { tag: "div", classes: ["abGlobalDialogBody"] }, { tag: "div", classes: ["abGlobalActionGrid"] }, { tag: "button", classes: ["abGlobalActionChoice"] }, { tag: "span", classes: ["abV5NotifBadge"] })],
    ];
    for (const [name, l] of [["홈", home], ["종합 리포트", report]]) {
      for (const tone of TONES) {
        for (const [where, el] of badges(l, true, tone)) {
          const c = contrast(l.css, el, 1280);
          ok(c.fg === "#ffffff" && c.r >= 4.5, `U-28 ${name} 다크/${toneName(tone)} ${where} 알림 배지 흰 숫자가 4.5:1 이상 (${show(c)})`);
        }
        const [, lightEl] = badges(l, false, tone)[0];
        const lc = contrast(l.css, lightEl, 1280);
        eq(bgOf(l.css, lightEl, 1280), "#c0362c", `U-28 ${name} 라이트/${toneName(tone)} 배지 바탕은 V22.9.80 그대로 #c0362c (${show(lc)})`);
      }
    }
  });

  // ── U-29 작은 달력 오늘 칸 ────────────────────────────────────────────────────────
  // V22.9.83: 사이드바 작은 달력을 걷어냈다(묶음을 모두 펼치며 아래 묶음이 첫 화면 밖으로 밀리던 것). 오늘 칸이 없으니
  // 대비 대신 달력이 다시 그려지지 않는지를 본다.
  await section("U-29", async () => {
    for (const [name, l] of [["홈", home], ["종합 리포트", report]]) {
      ok(!l.html.includes('class="abNavCalendar"') && !l.html.includes("abNavCalDay"), `U-29 ${name} 사이드바 작은 달력은 V22.9.83 에 걷어냈다`);
    }
  });

  // ── 같은 유형 훑기(다크 토큰 바탕 + 흰 글씨) + 목표 납입 단추 ─────────────────────────────────
  await section("같은 유형 훑기", async () => {
    for (const [name, l, width] of [["홈", home, 1280], ["홈(모바일)", homeMobile, 390], ["종합 리포트", report, 1280], ["목표", goals, 1280], ["예산", budgets, 1280]]) {
      for (const tone of TONES) {
        const bad = whiteOnTokenFailures(l, true, tone, width);
        ok(bad.length === 0, `같은 유형 ${name} 다크/${toneName(tone)}: 토큰 바탕에 흰 글씨를 고정한 규칙이 모두 AA 를 넘는다${bad.length ? ` — ${bad.slice(0, 3).join(" | ")}` : ""}`);
      }
    }
    // 로고 예외의 전제: 로고 자리에는 aria-hidden 그림만 있고 글자가 없다.
    const logoText = (html, open) => {
      const at = html.indexOf(open);
      if (at < 0) return null;
      const end = html.indexOf("</span>", html.indexOf("</svg>", at));
      return html.slice(at + open.length, end).replace(/<svg\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>/g, "").trim();
    };
    eq(logoText(home.html, '<span class="abNavLogo">'), "", "로고 예외 전제: 사이드바 로고(.abNavLogo) 안에는 aria-hidden 그림만 있다");
    eq(logoText(homeMobile.html, '<span class="abNavMobileLogo">'), "", "로고 예외 전제: 모바일 상단 로고(.abNavMobileTop a>span) 안에는 aria-hidden 그림만 있다");
    // 목표 납입 단추(.goalActions .fund)는 accountbookGoalsClientMain 이 목표 카드 안에 그린다.
    for (const tone of TONES) {
      const fund = (dark) => chain(rootOf(dark, tone), { tag: "body", classes: goals.bodyClasses }, { tag: "main" }, { tag: "div", classes: ["goalCard"] }, { tag: "div", classes: ["goalActions"] }, { tag: "button", classes: ["fund"] });
      const d = contrast(goals.css, fund(true), 1280);
      ok(d.fg === "#ffffff" && d.r >= 4.5, `같은 유형 목표 다크/${toneName(tone)} 납입 단추 흰 글씨가 4.5:1 이상 (${show(d)})`);
      const li = contrast(goals.css, fund(false), 1280);
      eq(bgOf(goals.css, fund(false), 1280), LIGHT_ACCENT[tone], `같은 유형 목표 라이트/${toneName(tone)} 납입 단추 바탕은 V22.9.80 그대로 ${LIGHT_ACCENT[tone]} (${show(li)})`);
    }
  });

  // ── U-30 거래 요약 수입 ──────────────────────────────────────────────────────────────────
  await section("U-30", async () => {
    // 요약 레일은 accountbookActivityRailClientMain 이 거래 탭(1320px 이상)에서 body 에 aside.abActivityRail.abTransactionRail 로 붙인다.
    const dd = (dark, tone, kind) => chain(rootOf(dark, tone), { tag: "body", classes: transactions.bodyClasses }, { tag: "aside", classes: ["abActivityRail", "abTransactionRail"] }, { tag: "div", classes: ["abTransactionSummary"] }, { tag: "dl" }, { tag: "div" }, { tag: "dd", classes: [kind] });
    for (const tone of TONES) {
      const li = contrast(transactions.css, dd(false, tone, "income"), 1366);
      ok(li.r >= 4.5, `U-30 라이트/${toneName(tone)} 거래 요약 수입이 흰 바탕에서 4.5:1 이상 (${show(li)})`);
      eq(li.fg, "#087a55", `U-30 라이트/${toneName(tone)} 거래 요약 수입은 수입 토큰 --pos(#087a55) 색`);
      const dk = contrast(transactions.css, dd(true, tone, "income"), 1366);
      ok(dk.fg === "#6ee7b7" && dk.r >= 4.5, `U-30 다크/${toneName(tone)} 거래 요약 수입은 V22.9.80 그대로 #6ee7b7·4.5:1 이상 (${show(dk)})`);
      const le = contrast(transactions.css, dd(false, tone, "expense"), 1366), de = contrast(transactions.css, dd(true, tone, "expense"), 1366);
      ok(le.fg === "#dc2626" && de.fg === "#fca5a5" && le.r >= 4.5 && de.r >= 4.5, `U-30 ${toneName(tone)} 거래 요약 지출은 그대로(라이트 ${show(le)}, 다크 ${show(de)})`);
    }
  });

  // ── U-15 일별 그래프 빈 날 ───────────────────────────────────────────────────────────────
  await section("U-15", async () => {
    // V22.9.150 홈 개편: 홈의 일별 그래프는 기본 홈에서 빠지고(접힌 ‘소비 흐름’ — 기간을 고르기 전에는 안내 한 줄뿐) ‘일별’ 을 고른 홈에만 있다.
    // 재는 것은 같다 — 그 그래프의 빈 날 칸. 새 홈 CSS 자산이 사이에 끼어도 칸의 색이 그대로인지 그 화면이 받는 CSS 로 본다.
    ok(!homeMobile.html.includes('class="dailyCell') && homeMobile.html.includes('<details class="homeInsights hv2Trend">'), "U-15 기본 홈은 소비 흐름을 접어 두고 일별 그래프를 싣지 않는다(V22.9.150)");
    ok(homeDailyMobile.html.includes('<details class="homeInsights hv2Trend" open>') && homeDailyMobile.html.includes('class="dailyCell noValue"') && homeDailyMobile.html.includes('class="dailyCell hasValue"')
      && homeDailyMobile.parts.some((p) => /\/assets\/home-v\d+\.css/.test(p.origin)), "U-15 ‘일별’ 을 고른 홈은 일별 그래프(빈 날·값 있는 날 칸)를 열린 채 싣고 새 홈 CSS 자산도 받는다");
    for (const [name, l, width] of [["종합 리포트", report, 1280], ["종합 리포트(모바일)", reportMobile, 390], ["홈(모바일, 일별 그래프)", homeDailyMobile, 390], ["PC 분석", pcAnalysis, 1280]]) {
      for (const dark of [false, true]) {
        const theme = dark ? "다크" : "라이트";
        const empty = (...inner) => find(l.html, byClass("div", "dailyCell", "noValue"), { dark, label: "빈 날 칸" }, ...inner);
        const full = (...inner) => find(l.html, byClass("div", "dailyCell", "hasValue"), { dark, label: "값 있는 날 칸" }, ...inner);
        const day = empty({ tag: "div", classes: ["dailyTop"] }, { tag: "b" });
        const dot = empty({ tag: "span", classes: ["dailyAmt"] });
        const fullDay = full({ tag: "div", classes: ["dailyTop"] }, { tag: "b" });
        eq(day ? Number(opacityOf(l.css, day, width).toFixed(2)) : -1, 1, `U-15 ${name} ${theme} 빈 날 칸을 투명도로 흐리지 않는다`);
        const cd = contrast(l.css, day, width), cs = contrast(l.css, dot, width);
        ok(cd.r >= 4.5, `U-15 ${name} ${theme} 빈 날 날짜 숫자가 4.5:1 이상 (${show(cd)})`);
        ok(cs.r >= 4.5, `U-15 ${name} ${theme} 빈 날 '·' 표시가 4.5:1 이상 (${show(cs)})`);
        const fd = contrast(l.css, fullDay, width);
        ok(cd.fg && fd.fg && cd.fg !== fd.fg, `U-15 ${name} ${theme} 빈 날 날짜는 값 있는 날(${fd.fg || "?"})과 다른 흐린 색(${cd.fg || "?"})으로 구분된다`);
      }
    }
  });

  // ── U-16 오픈빌더 최종 발화 표 ────────────────────────────────────────────────────────────
  await section("U-16", async () => {
    for (const path of ["/openbuilder-final", "/openbuilder-utterances", "/kakao-openbuilder-final"]) {
      const res = await page(fx, path, { cookie: "" });
      const table = (res.html.match(/<tbody>[\s\S]*?<\/tbody>/) || [""])[0];
      ok(res.status === 200 && table.includes("여러 줄 입력"), `U-16 ${path} 최종 연결 표가 열린다`);
      ok(!/7월3일\\n|\\n온열안대/.test(res.html), `U-16 ${path} 여러 줄 입력 예시에 글자 그대로의 \\n 이 없다`);
      const cell = (table.match(/<td[^>]*>7월3일[^<]*<\/td>/) || [""])[0];
      ok(cell.includes(">7월3일\n온열안대 9900 삼성카드\n풋샴푸 10150 삼성카드</td>"), `U-16 ${path} 여러 줄 입력 예시는 실제 줄바꿈 세 줄이다`);
      ok(/^<td style="white-space:pre-line">/.test(cell), `U-16 ${path} 줄바꿈이 든 칸만 white-space:pre-line 으로 줄을 살린다`);
      eq((table.match(/<td style=/g) || []).length, 1, `U-16 ${path} 다른 칸에는 style 을 붙이지 않았다`);
    }
  });

  // ── U-17 옛 관리자 화면 넘침 ─────────────────────────────────────────────────────────────
  await section("U-17", async () => {
    const calendarD = await load(fx, `/admin-view?tab=calendar&${M}&${H}`, { cookie: admin });
    const calendarM = await load(fx, `/admin-view?tab=calendar&${M}&${H}`, { cookie: admin, ua: MOBILE });
    const overview = await load(fx, `/admin-view?${M}&${H}`, { cookie: admin });
    const overviewM = await load(fx, `/admin-view?${M}&${H}`, { cookie: admin, ua: MOBILE });
    const importTab = await load(fx, `/admin-view?tab=import&${M}&${H}`, { cookie: admin });
    for (const [name, l] of [["달력 탭", calendarD], ["달력 탭(모바일)", calendarM], ["개요", overview], ["개요(모바일)", overviewM], ["가져오기 탭", importTab]]) ok(l.status === 200 && (l.html.includes("calendarLegend") || l.html.includes("filterTop")), `U-17 옛 관리자 ${name} 화면이 열린다`);
    // 달력: 금액 줄바꿈·칸 여백·범례 폭
    for (const [l, width] of [[calendarM, 360], [calendarD, 1024], [calendarD, 1280], [calendarD, 1440]]) {
      const amount = find(l.html, byClass("div", "dayAmt"), { label: "달력 금액" });
      eq(valueOf(l.css, amount, "overflow-wrap", width), "anywhere", `U-17 ${width}px 달력 금액(.dayAmt)은 칸 안에서 줄을 바꾼다(overflow-wrap:anywhere)`);
      const cell = find(l.html, (n) => n.tag === "a" && n.classes.includes("day") && !n.classes.includes("blank"), { label: "달력 칸" });
      const want = width <= 600 ? "4px" : "6px";
      eq(`${sideValue(l.css, cell, "padding", "left", width)} ${sideValue(l.css, cell, "padding", "right", width)}`, `${want} ${want}`, `U-17 ${width}px 달력 칸 좌우 여백이 ${want}(금액이 세 줄 안에 든다)`);
      const legend = find(l.html, byClass("div", "calendarLegend"), { label: "달력 범례" });
      eq(valueOf(l.css, legend, "flex", width), "none", `U-17 ${width}px 범례(적음·많음)는 flex:none 으로 제 폭을 지킨다`);
    }
    eq(valueOf(calendarM.css, find(calendarM.html, byClass("div", "calendar"), { label: "달력" }), "gap", 360), "4px", "U-17 360px 달력 칸 간격 4px");
    // 필터 줄: 1180px 경계를 1320px 로 — 그 사이에서는 단추 줄을 따로 둔다.
    const mainActions = find(overview.html, (n) => n.classes.includes("filterActions") && n.nth === 5, { label: "필터 단추 칸" });
    const mainTop = find(overview.html, byClass("div", "filterTop"), { label: "필터 줄" });
    for (const width of [1181, 1240, 1280, 1300, 1320]) {
      eq(valueOf(overview.css, mainActions, "grid-column", width), "1/-1", `U-17 ${width}px 조회·초기화 단추는 다섯째 칸(0~117px)에 끼지 않고 줄을 따로 쓴다`);
      eq(valueOf(overview.css, mainTop, "grid-template-columns", width), "1fr 150px 130px 1fr", `U-17 ${width}px 필터 줄은 네 칸 배치`);
    }
    for (const width of [1321, 1440]) {
      eq(valueOf(overview.css, mainTop, "grid-template-columns", width), "minmax(240px,1fr) 150px 130px minmax(280px,1fr) auto", `U-17 ${width}px 필터 줄은 V22.9.80 그대로 다섯 칸 배치`);
      ok(valueOf(overview.css, mainActions, "grid-column", width) !== "1/-1", `U-17 ${width}px 조회·초기화는 다섯째 칸에 그대로 있다`);
    }
    for (const width of [1024, 1280, 1440]) eq(valueOf(overview.css, mainActions, "flex-wrap", width), "wrap", `U-17 ${width}px 단추 칸은 자리가 모자라면 다음 줄로 내린다(flex-wrap)`);
    for (const [label, desc] of [["조회(button)", { tag: "button" }], ["초기화(a.btn)", { tag: "a", classes: ["btn", "ghost"] }]]) {
      const btn = find(overview.html, (n) => n.classes.includes("filterActions") && n.nth === 5, { label: "필터 단추 칸" }, desc);
      eq(valueOf(overview.css, btn, "flex", 1280), "none", `U-17 1280px ${label} 단추는 글자 폭 아래로 줄지 않는다(flex:none)`);
      const mobileBtn = find(overviewM.html, (n) => n.classes.includes("filterActions"), { label: "모바일 필터 단추 칸" }, desc);
      ok(mobileBtn && valueOf(overviewM.css, mobileBtn, "flex", 390) !== "none", `U-17 390px ${label} 모바일 단추 배치는 그대로(데스크톱 규칙이 닿지 않는다)`);
    }
    // 가져오기 탭 가계부 선택 폼: 단추 칸이 둘째 칸(150px)에 들어가 1440px 에서도 잘렸다(V22.9.81). V22.9.155(Codex 처음 검토 P1)부터 이 폼이 없다 —
    // 업로드 대상은 위 거르기 칸의 고정 머리(고른 가계부 하나)이고, 그 자리는 대상 이름 한 줄이다. 잘릴 단추 칸 자체가 없어졌는지 본다.
    const importForms = (importTab.html.match(/<form\b[\s\S]*?<\/form>/g) || []).filter((form) => form.includes('id="importHouseholdSelect"') || /<select\b[^>]*\bname="household_id"/.test(form));
    eq(importForms.length, 0, "U-17 가져오기 탭에 가계부 선택 폼(단추 칸이 잘리던 곳)이 없다(V22.9.155 — 업로드 대상 = 고정 머리의 가계부)");
    ok(importTab.html.includes('<b id="importTargetName">') && importTab.html.includes('id="adlFixedHousehold"'), "U-17 가져오기 탭: 업로드 대상 이름 한 줄과 고정 머리");
  });
}));

// ── V22.9.150 홈 개편: 새 홈 카드(hv2*)의 글자 대비 ────────────────────────────────────────────────
// 옛 홈의 예산 카드·문장 상자·‘최근 7일’ 띠·홈 정기 카드가 새 카드(머리 카드·이번 주·앞으로 나갈 돈·어디에 썼나·지난주 한 장·한마디)로 바뀌어,
// 이 검사가 홈에서 보던 글자 대비를 새 카드의 글자에서 본다 — 밝게·어둡게 × 컬러톤 넷, 화면이 실제로 받는 CSS 와 화면의 실제 조상 줄로.
// 스크립트가 붙이는 요소(‘새로’ 표·그래프 짚기 말풍선)와 픽스처로 만들기 번거로운 드문 줄은 실제 부모 아래에 그 요소를 적어 계산한다(이 파일의 다른 구간과 같다).
//
// 읽는 법이 위 contrast() 와 다른 까닭: 새 홈 CSS(/assets/home-v…css)는 셸 토큰을 color-mix(in srgb, A p%, B) 로 섞어 쓰고(상태 표·날짜 칸·‘새로’ 표의
// 바탕, 지난주 카드의 흐린 글자), 지난주 카드는 카드 안에서만 쓰는 변수(--rc-bg·--rc-fg)로 바탕과 글자를 뒤집는다. 변수(--hv-*·--rc-*)는 엔진의 var() 풀이가
// 그대로 풀지만, lib-css-engine 의 hexOf·solidBackdrop 는 #rrggbb 만 색으로 읽어 color-mix 를 ‘알 수 없음’(대비 0)으로 돌려준다 — 그대로 재면 색이 멀쩡한
// 요소도 모두 떨어진다. 그래서 var() 를 푼 값을 여기서 CSS Color 5 의 식대로 계산한다: srgb 에서 알파를 곱해 섞고, transparent 와 섞으면 그 비율이 알파가
// 된다. 반투명 글자·바탕은 조상 바탕과 차례로 합쳐(위 → 아래) 한 색으로 만든 뒤 대비를 잰다. 그라데이션 바탕(형광펜)은 따로 적은 방법으로 잰다.
function splitArgs(text) {
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") depth -= 1;
    else if (text[i] === "," && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim());
}
// 색 글자 → { r, g, b, a }(0~255, 알파 0~1). 읽지 못하면 null.
function paintOf(value) {
  const v = String(value ?? "").trim().toLowerCase();
  let m;
  if (v === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  if (v === "white") return { r: 255, g: 255, b: 255, a: 1 };
  if (v === "black") return { r: 0, g: 0, b: 0, a: 1 };
  if ((m = v.match(/^#([0-9a-f]{3})$/))) { const [r, g, b] = m[1].split("").map((c) => parseInt(c + c, 16)); return { r, g, b, a: 1 }; }
  if ((m = v.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/))) return { r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4, 6), 16), a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  if ((m = v.match(/^rgba?\(([^()]*)\)$/))) {
    // V22.9.150: 백분율은 자리마다 다르게 환산한다 — 앞 세 채널은 0~255(100% = 255), 넷째(알파)는 0~1. 예전에는 채널도 100 으로만 나눠 rgb(100% 100% 100% / 50%) 를 (1, 1, 1, 0.5)
    // — 흰 글자를 거의 검정 — 으로 읽어 대비가 모자란 조합도 통과할 수 있었다(적용분 Codex). 범위를 벗어난 값은 CSS 처럼 잘라 낸다(채널 0~255, 알파 0~1).
    const within = (x, max) => Math.min(max, Math.max(0, x));
    const n = m[1].split(/[\s,/]+/).filter(Boolean).map((x, i) => (x.endsWith("%") ? (parseFloat(x) / 100) * (i < 3 ? 255 : 1) : Number(x)));
    return n.length >= 3 && n.every((x) => Number.isFinite(x)) ? { r: within(n[0], 255), g: within(n[1], 255), b: within(n[2], 255), a: n.length > 3 ? within(n[3], 1) : 1 } : null;
  }
  if (v.startsWith("color-mix(") && v.endsWith(")")) {
    const args = splitArgs(v.slice("color-mix(".length, -1));
    if (args.length !== 3 || !/^in\s+srgb$/.test(args[0])) return null;
    const side = (text) => { const mm = text.match(/^([\s\S]*?)(?:\s+(\d*\.?\d+)%)?$/); const color = paintOf(mm[1]); return color ? { color, share: mm[2] === undefined ? null : Number(mm[2]) } : null; };
    const first = side(args[1]), second = side(args[2]);
    if (!first || !second) return null;
    let p1 = first.share, p2 = second.share;
    if (p1 === null && p2 === null) { p1 = 50; p2 = 50; } else if (p1 === null) p1 = 100 - p2; else if (p2 === null) p2 = 100 - p1;
    const sum = p1 + p2;
    if (!(sum > 0)) return null;
    const scale = sum < 100 ? sum / 100 : 1;
    p1 /= sum; p2 /= sum;
    const a = first.color.a * p1 + second.color.a * p2;
    if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
    const mix = (k) => (first.color[k] * first.color.a * p1 + second.color[k] * second.color.a * p2) / a;
    return { r: mix("r"), g: mix("g"), b: mix("b"), a: a * scale };
  }
  return null;
}
const overPaint = (top, under) => {
  const a = top.a + under.a * (1 - top.a);
  const ch = (k) => (a ? (top[k] * top.a + under[k] * under.a * (1 - top.a)) / a : 0);
  return { r: ch("r"), g: ch("g"), b: ch("b"), a };
};
const hexPaint = (p) => `#${[p.r, p.g, p.b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
const rgbPaint = (p) => [p.r, p.g, p.b];
// 요소부터 위로 올라가며 바탕을 쌓는다. 불투명한 바탕을 만나면 멈추고, 그 위의 반투명 층을 아래부터 합친다. 못 읽는 바탕(그라데이션 등)이면 unknown.
function backdropPaint(css, el, width) {
  const layers = [];
  for (let e = el; e; e = e.parent) {
    const pick = backgroundDecl(css, e, width);
    if (!pick) continue;
    const value = resolveVars(css, e, pick.value, width).trim();
    if (!value || /^(transparent|none|initial|unset|inherit)$/i.test(value)) continue;
    const head = value.match(/^(?:color-mix\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|rgba?\([^()]*\)|#[0-9a-f]{3,8}\b|white\b|black\b)/i);
    const layer = head ? paintOf(head[0]) : null;
    if (!layer) return { paint: null, unknown: value.slice(0, 60) };
    if (layer.a <= 0) continue;
    layers.push(layer);
    if (layer.a >= 0.999) break;
  }
  if (!layers.length || layers[layers.length - 1].a < 0.999) return { paint: null, unknown: "불투명한 바탕 없음" };
  let paint = layers[layers.length - 1];
  for (let i = layers.length - 2; i >= 0; i -= 1) paint = overPaint(layers[i], paint);
  return { paint };
}
// 글자가 실제로 보이는 색(글자색 × 조상까지의 투명도를 바탕과 합친 색)과 바탕의 대비. under 를 주면 그 색을 바탕으로 쓴다(형광펜).
function inkOf(css, el, width, under = null) {
  const raw = computed(css, el, "color", width);
  const ink = paintOf(raw);
  const bd = under ? { paint: under } : backdropPaint(css, el, width);
  const need = isLarge(fontOf(css, el, width)) ? 3 : 4.5;
  if (!ink || !bd.paint) return { r: 0, need, text: `글자 ${raw || "?"} / 바탕 ${bd.paint ? hexPaint(bd.paint) : `?(${bd.unknown})`} — 읽지 못함` };
  const seen = overPaint({ ...ink, a: ink.a * opacityOf(css, el, width) }, bd.paint);
  const r = ratio(rgbPaint(seen), rgbPaint(bd.paint));
  return { r, need, text: `${hexPaint(seen)} / ${hexPaint(bd.paint)} = ${r.toFixed(2)}:1(기준 ${need})` };
}
// 조상 줄을 그대로 다시 지어 마지막 요소에 클래스를 더하고(스크립트가 붙이는 상태), 그 안쪽 요소를 잇는다.
function withClass(el, cls, ...extra) {
  const descs = [];
  for (let e = el; e; e = e.parent) descs.unshift({ tag: e.tag, classes: e.classes, attrs: e.attrs, id: e.id, nth: e.nth, first: e.first, last: e.last, states: e.states });
  descs[descs.length - 1] = { ...descs[descs.length - 1], classes: [...descs[descs.length - 1].classes, cls] };
  return chain(...descs, ...extra);
}
{
  // 색 읽기 자체 확인(이 계산이 틀리면 아래 판정이 모두 틀린다). 값은 새 홈 CSS 가 실제로 쓰는 식이다.
  const same = (value, want, message) => { const p = paintOf(value); eq(p ? `${hexPaint(p)}@${p.a.toFixed(2)}` : "null", want, message); };
  same("color-mix(in srgb,#087a55 12%,#ffffff)", "#e1efeb@1.00", "색 읽기: 불투명한 두 색은 srgb 에서 비율대로 섞인다(상태 표 바탕)");
  same("color-mix(in srgb,#3182f6 26%,transparent)", "#3182f6@0.26", "색 읽기: transparent 와 섞으면 색은 그대로이고 비율이 알파가 된다(형광펜)");
  same("color-mix(in srgb,color-mix(in srgb,#4e96fa 30%,#1e2026) 72%,transparent)", "#2c4366@0.72", "색 읽기: 겹친 color-mix 도 안쪽부터 푼다(어두운 지난주 카드의 흐린 글자)");
  same("linear-gradient(#fff,#000)", "null", "색 읽기: 그라데이션은 색이 아니다(읽지 못함으로 돌려준다)");
  eq(hexPaint(overPaint({ r: 0, g: 0, b: 0, a: 0.25 }, { r: 255, g: 255, b: 255, a: 1 })), "#bfbfbf", "색 읽기: 반투명 색은 아래 바탕과 합쳐 한 색이 된다(검정 25% 를 흰 바탕에)");
  eq(ratio(rgbPaint(paintOf("#ffffff")), rgbPaint(paintOf("#000000"))).toFixed(2), "21.00", "색 읽기: 읽은 색으로 잰 흰색·검정 대비는 21:1");
  // V22.9.150: rgb() 의 백분율 — 채널은 0~255, 알파는 0~1 로 읽는다(위 paintOf 의 까닭 주석). 흰색을 백분율로 적어도 #fff 와 같은 색이어야 한다.
  eq(JSON.stringify(paintOf("rgb(100% 100% 100%)")), JSON.stringify(paintOf("#fff")), "색 읽기: rgb(100% 100% 100%) 는 #fff 와 같은 색이다(채널 백분율 100% = 255)");
  same("rgb(100% 100% 100% / 50%)", "#ffffff@0.50", "색 읽기: rgb() 의 채널 백분율은 0~255 로, 알파 백분율은 0~1 로 읽는다(흰색 50%)");
  same("rgba(0%, 50%, 100%, 0.25)", "#0080ff@0.25", "색 읽기: 쉼표로 적은 rgba() 의 채널 백분율도 같다(50% = 127.5)");
  same("rgb(255 255 255 / 50%)", "#ffffff@0.50", "색 읽기: 숫자 채널은 그대로이고 알파 백분율만 0~1 로 읽는다");
  eq(ratio(rgbPaint(paintOf("rgb(100% 100% 100%)")), rgbPaint(paintOf("rgb(0% 0% 0%)"))).toFixed(2), "21.00", "색 읽기: 백분율로 적은 흰색·검정의 대비도 21:1 이다(흰색을 검정에 가깝게 읽지 않는다)");
}

await section("V150 새 홈 글자 대비", async () => {
  const W = 390;
  const HOME = `/app?${M}&${H}`;
  const THEMES = [false, true].flatMap((dark) => TONES.map((tone) => [dark, tone]));
  const themeName = (dark, tone) => `${dark ? "어둡게" : "밝게"}/${toneName(tone)}`;
  // 요소 하나를 여덟 테마에서 재어 한 줄로 판정한다. make(dark, tone) 이 null 을 돌려주면(화면에 없음) 떨어진다.
  // 미달은 이 구간을 끝까지 돈 뒤 한꺼번에 알린다(late) — 첫 미달에서 멈추면 색을 하나 고칠 때마다 다음 미달이 나와 여러 번 돌려야 한다.
  const late = [];
  function inkCheck(name, l, make, underOf = null) {
    const bad = [];
    let low = null;
    for (const [dark, tone] of THEMES) {
      const el = make(dark, tone);
      if (!el) { bad.push(`${themeName(dark, tone)} 요소 없음`); continue; }
      const c = inkOf(l.css, el, W, underOf ? underOf(el) : null);
      if (!(c.r >= c.need)) bad.push(`${themeName(dark, tone)} ${c.text}`);
      if (!low || c.r / c.need < low.r / low.need) low = { ...c, theme: themeName(dark, tone) };
    }
    const message = `V150 ${name}: 밝게·어둡게 × 컬러톤 넷에서 글자 대비가 기준 이상이다${low ? ` (가장 낮은 곳 ${low.theme} ${low.text})` : ""}${bad.length ? ` — 미달 ${bad.length}곳: ${bad.join(" | ")}` : ""}`;
    if (bad.length && !SOFT) late.push(message); else ok(bad.length === 0, message);
  }
  const at = (l, match, ...extra) => (dark, tone) => find(l.html, match, { dark, tone }, ...extra);
  const within = (tag, ...boxes) => (n, stack) => n.tag === tag && boxes.every((box) => inside(stack, box));
  const hasHomeCss = (l) => l.status === 200 && l.parts.some((p) => /\/assets\/home-v\d+\.css/.test(p.origin));
  // 넘침(U-17 과 같은 방식 — 배치를 계산하지 않고, 넘침을 막는 선언이 그 폭에서 실제로 이기는지 본다): 새 홈은 카드들을 한 칸짜리 격자(.hv2)에 담는다.
  // 격자의 자식은 min-width 가 auto 면 내용의 가장 긴 낱말 폭 아래로 줄지 않고, 칸이 그 폭을 따라 늘어 모든 카드가 함께 화면 밖으로 넓어진다
  // (옛 홈의 구역들은 main.wrap 의 직계 자식이라 .wrap>*{min-width:0;max-width:100%} 이 막았다 — 감싸는 .hv2 가 생긴 뒤 그 규칙은 .hv2 하나에만 닿는다).
  // 막는 길은 둘 가운데 하나다: 격자 칸의 최소 폭이 0 이거나(grid-template-columns:minmax(0,…)), 그려지는 직계 자식이 모두 줄 수 있다(min-width:0 또는
  // 넘침을 자르는 상자). 실제 Chrome(390·320px)에서 잰 것: 띄어쓰기 없는 긴 메모가 한마디에 실리거나 ‘월별’ 그래프를 열면 칸이 424~487px 로 는다.
  const growers = new Map();
  function gridGuard(name, l) {
    for (const boxClass of ["hv2", "hv2Pair"]) for (const width of [320, 390, 1280]) {
      const box = find(l.html, (n) => n.tag === "div" && n.classes.includes(boxClass), {});
      if (!box || !/grid/.test(valueOf(l.css, box, "display", width))) continue;
      if (/^(?:repeat\(\d+,\s*)?minmax\(0(?:px)?,[^()]*\)\)?(?:\s+minmax\(0(?:px)?,[^()]*\))*$/.test(valueOf(l.css, box, "grid-template-columns", width))) continue;
      for (let index = 0; index < 40; index += 1) {
        const child = find(l.html, (n, stack) => stack[stack.length - 1].tag === "div" && stack[stack.length - 1].classes.includes(boxClass), { index });
        if (!child) break;
        if (valueOf(l.css, child, "display", width) === "none") continue;
        const shrinks = /^0(?:px)?$/.test(valueOf(l.css, child, "min-width", width)) || /^(hidden|auto|scroll|clip)/.test(valueOf(l.css, child, "overflow", width) || valueOf(l.css, child, "overflow-x", width));
        const key = `.${boxClass}>${child.tag}${child.id ? `#${child.id}` : ""}${child.classes.length ? `.${child.classes.join(".")}` : ""}`;
        if (!shrinks) growers.set(key, { widths: [...new Set([...(growers.get(key)?.widths || []), width])], pages: [...new Set([...(growers.get(key)?.pages || []), name])] });
      }
    }
  }

  await withClock("2026-07-15", () => fixture(async (fx) => {
    const budgets = fx.db.accountbook_budgets.filter((b) => b.household_id === "house-home" && b.month === "2026-07" && !String(b.category).startsWith("__"));
    const setBudgets = (amounts) => budgets.forEach((b, i) => { b.amount = amounts[i]; });
    eq(budgets.map((b) => b.amount).join(","), "800000,250000,180000", "V150 픽스처 분류 예산 세 개(상태를 만들 때 금액만 바꾼다)");

    // ① 여유(픽스처 그대로): 머리 카드·이번 주·앞으로 나갈 돈·어디에 썼나
    const calm = await load(fx, HOME, { ua: MOBILE });
    ok(hasHomeCss(calm) && calm.html.includes('<span class="hv2Chip">여유 있어요</span>'), "V150 여유인 새 홈이 새 홈 CSS 자산과 함께 열린다");
    gridGuard("여유", calm);
    // 폭 390 하나로 잰다: 새 홈 CSS 의 폭 조건(@media …width…) 규칙은 배치만 바꾸고 색·바탕·투명도를 바꾸지 않는다(휴대폰·PC 가 같은 색이다).
    const homeCssRules = flatRules((calm.parts.find((p) => /\/assets\/home-v\d+\.css/.test(p.origin)) || { text: "" }).text);
    const widthRules = homeCssRules.filter((rule) => rule.media.some((cond) => /width/.test(cond)));
    const widthPaint = widthRules.filter((rule) => rule.decls.some((d) => /^(color|background|background-color|opacity|fill|stroke|filter)$/.test(d.prop)));
    ok(homeCssRules.length > 100 && widthRules.length >= 3 && widthPaint.length === 0, `V150 새 홈 CSS 의 폭 조건 규칙 ${widthRules.length}개는 색을 바꾸지 않는다(한 폭으로 잰 값이 모든 폭의 값이다)${widthPaint.length ? ` — ${widthPaint.map((rule) => rule.head).slice(0, 3).join(" | ")}` : ""}`);
    for (const [name, make] of [
      ["머리 카드 제목(.hv2Eyebrow)", at(calm, byClass("h2", "hv2Eyebrow"))],
      ["상태 표 ‘여유 있어요’(.hv2Chip)", at(calm, byClass("span", "hv2Chip"))],
      ["큰 숫자(.hv2Big b)", at(calm, byClass("p", "hv2Big"), { tag: "b" })],
      ["큰 숫자의 단위(.hv2Big small)", at(calm, byClass("p", "hv2Big"), { tag: "small" })],
      ["예산 사용률 글(.hv2Rate)", at(calm, byClass("span", "hv2Rate"))],
      ["예산 사용률 숫자(.hv2Rate b)", at(calm, byClass("span", "hv2Rate"), { tag: "b" })],
      ["속도 문장(.hv2Say p)", at(calm, within("p", "hv2Say"))],
      ["문장 덧말(.hv2Say small)", at(calm, within("small", "hv2Say"))],
      ["‘하루 금액 계산’(summary)", at(calm, within("summary", "hv2Hero", "abDailyHelp"))],
      ["‘하루 금액 계산’ 설명(p)", at(calm, within("p", "hv2Hero", "abDailyHelp"))],
      ["그래프의 예산 글(.hv2CapLabel)", at(calm, byClass("span", "hv2CapLabel"))],
      ["그래프 축(.hv2Axis span)", at(calm, (n, stack) => n.tag === "span" && !n.classes.length && inside(stack, "hv2Axis"))],
      ["그래프 축의 ‘오늘’(.hv2AxisToday)", at(calm, byClass("span", "hv2AxisToday"))],
      ["그래프 범례(.hv2Keys span)", at(calm, within("span", "hv2Keys"))],
      ["밑줄 칸 이름(.hv2Foot span)", at(calm, within("span", "hv2Foot"))],
      ["밑줄 값(.hv2Foot b)", at(calm, (n, stack) => n.tag === "b" && !n.classes.includes("is-muted") && inside(stack, "hv2Foot"))],
      ["밑줄 흐린 값 ‘아직 없어요’(.hv2Foot b.is-muted)", at(calm, (n, stack) => n.tag === "b" && n.classes.includes("is-muted") && inside(stack, "hv2Foot"))],
      ["이번 주 제목(.hv2Head h2)", at(calm, within("h2", "hv2Week"))],
      ["이번 주 요일(.hv2Days b)", at(calm, within("b", "hv2Days"))],
      ["오늘 날짜(li.is-today em)", at(calm, byClass("li", "is-today"), { tag: "em" })],
      ["오늘 칸 글 ‘아직’(li.is-today>small)", at(calm, byClass("li", "is-today"), { tag: "small" })],
      ["지난 날 날짜(li.is-nospend em)", at(calm, byClass("li", "is-nospend"), { tag: "em" })],
      ["‘무지출’(li.is-nospend>small)", at(calm, byClass("li", "is-nospend"), { tag: "small" })],
      ["올 날 날짜(li.is-future em)", at(calm, byClass("li", "is-future"), { tag: "em" })],
      ["못 읽은 지난달 날짜(li.is-out em — 드문 줄)", at(calm, byClass("ol", "hv2Days"), { tag: "li", classes: ["is-out"] }, { tag: "em" })],
      ["주 합계 글(.hv2WeekFoot span)", at(calm, within("span", "hv2WeekFoot"))],
      ["주 합계 값(.hv2WeekFoot b)", at(calm, within("b", "hv2WeekFoot"))],
      ["달력 링크(.hv2WeekFoot a)", at(calm, within("a", "hv2WeekFoot"))],
      ["앞으로 나갈 돈 제목(.hv2Head h2)", at(calm, within("h2", "hv2Up"))],
      ["카드 머리 링크(.hv2Head>a)", at(calm, within("a", "hv2Up", "hv2Head"))],
      ["앞으로 나갈 돈 합계 글(.hv2UpSum)", at(calm, byClass("p", "hv2UpSum"))],
      ["앞으로 나갈 돈 합계 값(.hv2UpSum b)", at(calm, byClass("p", "hv2UpSum"), { tag: "b" })],
      ["곧 나갈 항목의 날짜 칸(.is-soon .hv2UpDay)", at(calm, (n, stack) => n.classes.includes("hv2UpDay") && inside(stack, "is-soon"))],
      ["곧 나갈 항목 날짜 칸의 ‘일’(.is-soon .hv2UpDay small)", at(calm, (n, stack) => n.classes.includes("hv2UpDay") && inside(stack, "is-soon"), { tag: "small" })],
      ["항목 이름(.hv2UpName b)", at(calm, byClass("span", "hv2UpName"), { tag: "b" })],
      ["항목 날짜 글(.hv2UpName small)", at(calm, byClass("span", "hv2UpName"), { tag: "small" })],
      ["항목 금액(.hv2Up li>em)", at(calm, within("em", "hv2Up"))],
      ["납부·입금 일정 줄(.hv2UpFoot)", at(calm, byClass("p", "hv2UpFoot"))],
      ["지출자 확인 줄(.hv2UpNote — 드문 줄)", at(calm, byClass("section", "hv2Up"), { tag: "p", classes: ["hv2UpNote"] })],
      ["어디에 썼나 제목(.hv2Head h2)", at(calm, within("h2", "hv2Cats"))],
      ["어디에 썼나 머리 링크(.hv2Head>a)", at(calm, within("a", "hv2Cats", "hv2Head"))],
      ["분류 이름(.hv2CatName span)", at(calm, byClass("p", "hv2CatName"), { tag: "span" })],
      ["분류 몫(.hv2CatName small)", at(calm, byClass("p", "hv2CatName"), { tag: "small" })],
      ["분류 금액(.hv2Cats li>b)", at(calm, (n, stack) => n.tag === "b" && stack[stack.length - 1].tag === "li" && inside(stack, "hv2Cats"))],
      ["몫 대신 금액만 견준다는 줄(.hv2CatsNote — 드문 줄)", at(calm, byClass("section", "hv2Cats"), { tag: "p", classes: ["hv2CatsNote"] })],
      ["최근 내역의 ‘새로’ 표(.hv2New — 스크립트가 제목 뒤에 붙인다)", at(calm, within("b", "v8-tx-main"), { tag: "em", classes: ["hv2New"] })],
      ["한마디의 시각(.hv2Msg small — 카톡 기록일 때만)", at(calm, (n) => n.tag === "div" && n.classes.includes("hv2"), { tag: "div", classes: ["hv2Msg"] }, { tag: "small" })],
    ]) inkCheck(`여유 · ${name}`, calm, make);
    // 그래프 짚기 말풍선(스크립트가 그래프 안에 붙이고, 짚는 동안 .is-scrub 으로 보인다)
    const scrub = (...extra) => (dark, tone) => { const plot = find(calm.html, byClass("div", "hv2Plot"), { dark, tone }); return plot ? withClass(plot, "is-scrub", ...extra) : null; };
    inkCheck("여유 · 그래프 짚기 말풍선 첫 줄(.hv2Tip b — 스크립트)", calm, scrub({ tag: "span", classes: ["hv2Tip"] }, { tag: "b" }));
    inkCheck("여유 · 그래프 짚기 말풍선 둘째 줄(.hv2Tip small — 스크립트)", calm, scrub({ tag: "span", classes: ["hv2Tip"] }, { tag: "small" }));

    // ② 빠듯(분류 예산 10만원씩): 경고색 상태 표·예산 소진 날·형광펜
    setBudgets([100000, 100000, 100000]);
    const tight = await load(fx, HOME, { ua: MOBILE });
    ok(hasHomeCss(tight) && tight.html.includes('<span class="hv2Chip is-warn">이대로면 빠듯해요</span>') && tight.html.includes("<mark><span data-ab-num="), "V150 빠듯한 새 홈: 경고색 상태 표와 형광펜 친 하루 금액이 있다");
    inkCheck("빠듯 · 상태 표 ‘이대로면 빠듯해요’(.hv2Chip.is-warn)", tight, at(tight, byClass("span", "hv2Chip", "is-warn")));
    inkCheck("빠듯 · 예산 소진 날(.hv2RunOut b)", tight, at(tight, byClass("i", "hv2RunOut"), { tag: "b" }));
    inkCheck("빠듯 · 금액이 든 속도 문장(.hv2Say p)", tight, at(tight, within("p", "hv2Say")));
    // 형광펜: 글자 아래 62% 높이에 --hv-mark(브랜드색 26%·어둡게 42%)를 긋는 그라데이션이다. 가장 불리한 바탕(펜이 칠해진 곳 = --hv-mark 를 카드 면에 합친 색)으로 잰다.
    ok(/\.hv2 mark\{[^}]*background:linear-gradient\(var\(--hv-mark\),var\(--hv-mark\)\)[^}]*color:inherit/.test(tight.css), "V150 형광펜(.hv2 mark)은 --hv-mark 한 색을 긋고 글자색은 문장 그대로다(아래 계산의 전제)");
    inkCheck("빠듯 · 형광펜 친 하루 금액(.hv2Say mark span — 펜이 칠해진 곳)", tight, at(tight, within("mark", "hv2Say"), { tag: "span" }), (el) => {
      const pen = paintOf(computed(tight.css, el, "--hv-mark", W));
      const card = backdropPaint(tight.css, el.parent.parent, W).paint;
      return pen && card ? overPaint(pen, card) : null;
    });

    // ③ 넘음(분류 예산 5만원씩): 빨강 상태 표·빨강 문장
    setBudgets([50000, 50000, 50000]);
    const over = await load(fx, HOME, { ua: MOBILE });
    ok(hasHomeCss(over) && over.html.includes('<span class="hv2Chip is-over">예산을 넘었어요</span>') && over.html.includes('<div class="hv2Say is-over">'), "V150 예산을 넘은 새 홈: 빨강 상태 표와 빨강 문장이 있다");
    inkCheck("넘음 · 상태 표 ‘예산을 넘었어요’(.hv2Chip.is-over)", over, at(over, byClass("span", "hv2Chip", "is-over")));
    inkCheck("넘음 · 빨강 문장(.hv2Say.is-over p)", over, at(over, within("p", "hv2Say", "is-over")));
    setBudgets([800000, 250000, 180000]);

    // ④ 바쁜 주(이번 주 기록·오늘 큰 지출·미리 적은 지출·자동 기록·정기 지출 여섯): 기록 띠·예정·한도 넘김·‘자동’·‘외 N건’
    const add = (id, date, amount, extra = {}) => fx.db.transactions.push({ id, household_id: "house-home", user_id: "user-bin", transaction_date: date, type: "expense", amount, category: "식비", memo: "대비 시험", payment_method: "현금", source: "web", created_at: `${date}T09:00:00+09:00`, ...extra });
    add("v150-mon", "2026-07-13", 12000);
    add("v150-tue", "2026-07-14", 9000);
    add("v150-today", "2026-07-15", 990000);
    add("v150-ahead", "2026-07-17", 5000);
    add("v150-auto", "2026-07-10", 30000, { source: "recurring", raw_text: "recurring:rule-1", memo: "" });
    const rent = fx.db.accountbook_recurring.find((rule) => rule.household_id === "house-home");
    for (const day of [20, 22, 25, 27, 28]) fx.db.accountbook_recurring.push({ ...rent, id: `recurring-v150-${day}`, memo: `정기 ${day}일`, amount: 10000, day_of_month: day });
    const busy = await load(fx, HOME, { ua: MOBILE });
    ok(hasHomeCss(busy) && ["hv2Streak", "is-rec", "is-sched", 'class="hv2Src"', 'class="is-more"', "하루 한도를 넘었어요"].every((mark) => busy.html.includes(mark)), "V150 바쁜 주의 새 홈: 기록 이어 가기·기록 띠·예정·‘자동’·‘외 N건’·한도 넘김이 모두 있다");
    for (const [name, make] of [
      ["기록 이어 가기(.hv2Streak)", at(busy, byClass("span", "hv2Streak"))],
      ["직접 기록한 날의 날짜(li.is-rec em — 띠 위)", at(busy, (n) => n.tag === "li" && n.classes.includes("is-rec") && !n.classes.includes("is-today"), { tag: "em" })],
      ["칸 금액(.hv2Days li>span)", at(busy, (n) => n.tag === "li" && n.classes.includes("is-rec") && !n.classes.includes("is-today"), { tag: "span" })],
      ["오늘 칸 금액(li.is-today>span)", at(busy, byClass("li", "is-today"), { tag: "span" })],
      ["예정 있는 날의 날짜(li.is-sched em)", at(busy, byClass("li", "is-sched"), { tag: "em" })],
      ["‘예정’(li.is-sched>small)", at(busy, byClass("li", "is-sched"), { tag: "small" })],
      ["밑줄의 ‘하루 한도를 넘었어요’(.hv2Foot em)", at(busy, within("em", "hv2Foot"))],
      ["밑줄 덧말(.hv2Foot>p)", at(busy, within("p", "hv2Foot"))],
      ["최근 내역의 ‘자동’ 표(.hv2Src)", at(busy, byClass("em", "hv2Src"))],
      ["먼 항목의 날짜 칸(.hv2UpDay)", at(busy, (n, stack) => n.classes.includes("hv2UpDay") && !inside(stack, "is-soon"))],
      ["먼 항목 날짜 칸의 ‘일’(.hv2UpDay small)", at(busy, (n, stack) => n.classes.includes("hv2UpDay") && !inside(stack, "is-soon"), { tag: "small" })],
      ["‘외 N건’(.hv2Up li.is-more)", at(busy, byClass("li", "is-more"))],
    ]) inkCheck(`바쁜 주 · ${name}`, busy, make);
    gridGuard("바쁜 주", busy);
    // ‘월별’ 그래프를 연 홈과 리포트 카드 넷을 켠 홈(넘침만 본다 — 글자색은 위와 같은 규칙이다)
    gridGuard("소비 흐름 월별", await load(fx, `${HOME}&trend=monthly`, { ua: MOBILE }));
    showHomeReports(fx);
    gridGuard("리포트 카드 켬", await load(fx, HOME, { ua: MOBILE }));

    // ⑤ 예산 없는 달: 예산 설정 링크·‘없음’
    fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((b) => !(b.household_id === "house-home" && b.month === "2026-07" && !String(b.category).startsWith("__income")));
    const bare = await load(fx, HOME, { ua: MOBILE });
    ok(hasHomeCss(bare) && bare.html.includes('<h2 class="hv2Eyebrow" id="hv2HeroT">이번 달 지출</h2>'), "V150 예산 없는 새 홈: 제목이 ‘이번 달 지출’ 이다");
    inkCheck("예산 없음 · 예산 설정 링크(.hv2Say a)", bare, at(bare, within("a", "hv2Say")));
    inkCheck("예산 없음 · 밑줄의 ‘없음’(.hv2Foot b.is-muted)", bare, at(bare, (n, stack) => n.tag === "b" && n.classes.includes("is-muted") && inside(stack, "hv2Foot")));
  }));

  // ⑥ 화요일(지난주 한 장이 서는 날) + 어제 지출이 있고 오늘은 기록 전(한마디): 어두운 카드와 말풍선
  await withClock("2026-07-14", () => fixture(async (fx) => {
    fx.db.transactions.push({ id: "v150-yesterday", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-13", type: "expense", amount: 12000, category: "식비", memo: "대비 시험", payment_method: "현금", source: "web", created_at: "2026-07-13T09:00:00+09:00" });
    const tuesday = await load(fx, HOME, { ua: MOBILE });
    ok(hasHomeCss(tuesday) && tuesday.html.includes('<section class="hv2Card hv2Recap"') && tuesday.html.includes('<div class="hv2Msg">'), "V150 화요일의 새 홈: 지난주 한 장과 한마디가 있다");
    for (const [name, make] of [
      ["지난주 한 장 제목(#hv2RecapT)", at(tuesday, (n) => n.id === "hv2RecapT")],
      ["지난주 기간(.hv2Recap .hv2Head span)", at(tuesday, (n, stack) => n.tag === "span" && inside(stack, "hv2Recap") && inside(stack, "hv2Head"))],
      ["지난주 큰 숫자(.hv2RecapBig b)", at(tuesday, byClass("p", "hv2RecapBig"), { tag: "b" })],
      ["지난주 큰 숫자의 단위(.hv2RecapBig small)", at(tuesday, byClass("p", "hv2RecapBig"), { tag: "small" })],
      ["그 전 주와의 차이(.hv2RecapDiff — 견줄 주가 있을 때만)", at(tuesday, byClass("section", "hv2Recap"), { tag: "p", classes: ["hv2RecapDiff"] })],
      ["지난주 막대의 요일(.hv2RecapBars b)", at(tuesday, within("b", "hv2RecapBars"))],
      ["지난주 밑줄(.hv2RecapFoot span)", at(tuesday, within("span", "hv2RecapFoot"))],
      ["요약 복사 단추(.hv2Copy)", at(tuesday, byClass("button", "hv2Copy"))],
      ["한마디 굵은 줄(.hv2Msg b)", at(tuesday, within("b", "hv2Msg"))],
      ["한마디 흐린 줄(.hv2Msg p span)", at(tuesday, within("span", "hv2Msg"))],
    ]) inkCheck(`화요일 · ${name}`, tuesday, make);
    gridGuard("화요일", tuesday);
  }));
  const grown = [...growers].map(([key, where]) => `${key}(${where.widths.join("·")}px — ${where.pages.join("·")})`);
  const growMessage = `V150 새 홈 넘침: 격자(.hv2·.hv2Pair)의 칸은 내용 폭을 따라 늘지 않는다${grown.length ? ` — 줄지 못하는 직계 자식 ${grown.length}곳(칸의 최소 폭도 0 이 아니다): ${grown.join(" | ")}` : ""}`;
  if (grown.length && !SOFT) late.push(growMessage); else ok(grown.length === 0, growMessage);
  // 미달·넘침이 있으면 여기서 모두 적어 떨어뜨린다. 이 줄이 떨어지면 검사가 아니라 새 홈 CSS 를 고친다(적힌 색은 화면에 실제로 보이는 글자색 / 바탕색이다).
  // (--soft 로 돌리면 위에서 요소마다 따로 센다.)
  if (!SOFT) ok(late.length === 0, late.length ? `V150 새 홈 대비·넘침 결함 ${late.length}건 — ${late.join(" ‖ ")}` : "V150 새 홈 대비·넘침: 결함 없음");
});

if (SOFT) {
  console.log(`${failed.length} of ${total} checks fail`);
  for (const line of failed) console.log(`  FAIL ${line}`);
  if (process.argv.includes("--all")) for (const line of passed) console.log(`  pass ${line}`);
  process.exit(failed.length ? 1 : 0);
}
base.done();
