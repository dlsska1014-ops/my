// 2026-11-17 운영 웹 확인(공개 화면)에서 나온 두 가지.
//  W-1 머리말 안내문의 ‘접기’ 단추는 그 단추를 움직이는 테마 스크립트(bindHeadNotes)와 꾸미는 셸 스타일시트
//      (body.abV22812Shell .abHeadNote …)가 함께 실린 화면에만 붙는다. 로그인 전 /start-guide 는 셸이 없는데도
//      단추가 붙어, 눌러도 아무 일이 없는 기본 모양 단추가 보였다.
//  W-2 없는 주소 화면(404)의 제목이 휴대폰 폭에서 낱말 가운데(‘없습니/다.’)에서 꺾이지 않게 낱말 단위로 줄을 바꾼다.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-07-15 12:00 KST. 판 이름 글자는 적지 않는다.
// 바탕 코드에서는 W-1(로그인 전 /start-guide 에 단추가 있음)과 W-2(낱말 단위 줄바꿈 없음) 단언이 실패한다.
import fs from "node:fs";
import { app, BASE, counter, ctx, fixture, page, withClock } from "./lib-audit-v22934.mjs";

const { ok, eq, done } = counter("웹 확인 수정: 움직이지 않는 ‘접기’ 단추를 내지 않고 404 제목이 낱말 단위로 꺾이는지 검사 통과");
const failures = [];
const check = (fn, label) => { try { fn(); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 300)}`); } };

const H = "household_id=house-home";
const M = "month=2026-07";
const THEME_JS = /<script src="(\/assets\/accountbook-theme-v\d+\.js)"><\/script>/;
const SHELL_CSS = /<link rel="stylesheet" href="(\/assets\/accountbook-shell-v\d+\.css)"\/>/;
const SHELL_BODY = /<body\b[^>]*\bclass="[^"]*\babV22812Shell\b/;
const toggles = (html) => (html.match(/class="abHeadNoteToggle"/g) || []).length;
const notes = (html) => (html.match(/class="abHeadNote"/g) || []).length;
const GUIDE_NOTE = "가계부를 만들거나 참여한 뒤 단톡방 연결과 첫 기록까지 차례로 진행해보세요.";

// 단추가 계속 붙어야 하는 화면(소유자 로그인) — 고치면서 덜 붙게 되지 않았는지 본다.
// V22.9.151 계획·리포트 개편: 예산(/budgets)·정기(/reserve-plans)는 새 머리(제목 + 달 이동)로 그려 `</h1><p>` 머리말을 쓰지 않는다 — 안내 글은 화면 끝의
//   접힌 도움말 카드(details)로 옮겼다(설계 DESIGN.md ‘새 짜임은 </h1><p> 틀을 피해 쓴다’). 그 두 화면은 아래 OWNER_FOLDED_HELP 에서 따로 본다.
//   /my/settings(전체 요약)는 /budgets 로 넘기기만 한다(화면 없음 — 아래에서 넘김을 본다).
const OWNER_WITH_NOTE = [
  `/reports?${M}&${H}`, `/my/members?${H}`, `/split-summary?${H}`, `/payment-methods?${H}`,
  `/smart-tools?${H}`, `/start-guide?${M}&${H}`, "/start-guide", "/my/households", `/my/backup?${H}`, `/my/groups?${H}`, `/my/setup?${H}`, `/keyword-guide?${H}`, `/my/analysis?${M}&${H}`,
];
// V22.9.151 계획·리포트 개편: 머리말 대신 안내 글을 닫힌 도움말 카드(details — 접힌 채로 시작)에 두는 화면과 그 카드의 여는 줄.
const OWNER_FOLDED_HELP = [
  [`/budgets?${M}&${H}`, '<details class="k2Card pl2Help calculationHelp"><summary>계산 기준 보기</summary>'],
  [`/reserve-plans?${H}`, '<details class="k2 k2Card pl2Help rp2Help"><summary>정기 수입·지출 안내</summary>'],
];
// 훑는 주소: 사용자 화면·공개 화면·없는 주소. 응답마다 "단추가 있으면 스크립트·스타일·바탕 표식이 다 있다" 를 본다.
const SWEEP = [
  ...OWNER_WITH_NOTE, ...OWNER_FOLDED_HELP.map(([path]) => path), `/my/settings?${H}`, `/app?${M}&${H}`, `/app?${M}&${H}&view=calendar`, `/app?${M}&${H}&tab=transactions`, `/annual?${H}`, `/menu?${H}`, `/goals?${H}`, `/my/profile?${H}`,
  `/quick-input-help?${H}`, `/kakao-guide?${H}`, `/today-budget?${H}`, `/travel-households?${H}`, "/support", "/my", "/demo", "/", "/articles", "/faq", "/privacy", "/terms",
  "/group-accountbook", "/kakao-guide", "/quick-input-help", "/budget-alert-guide", "/households", "/my/backup-login", "/about", "/contact", "/budgets", "/reports", "/smart-tools",
  "/payment-methods", "/reserve-plans", "/split-summary", "/keyword-guide",
  // 독립 검토 P3: 라우터의 모든 주소를 훑어 찾은, 머리말이 있는 나머지 화면과 없는 주소(200 이 아닌 HTML 응답).
  "/group-chat-flow", "/group-chat-setup", "/group-household-flow", "/kakao-group-flow", "/meeting-settlement", "/settlement-summary", "/my/premium", "/m", "/no-such-page",
];
const ADMIN_PATHS = ["/backup", "/households", `/households?${H}`, "/identity-audit", "/ops-dashboard", "/?legacy=1", "/", "/categories", `/categories?${H}`, "/analysis", "/start-guide", "/budgets", "/payment-methods", "/reserve-plans", "/smart-tools", "/reports"];
// 훑기에서 ‘접기’ 가 있는 응답 수(로그인 전 4·소유자 26·관리자 10·관리자와 소유자 28 — 이 목록과 픽스처에서 잰 값). 머리말 화면을 더하거나 빼면 이 값도 고친다.
// V22.9.151 계획·리포트 개편: 82 → 68. 줄어든 14개는 모두 머리말을 접힌 도움말 카드로 옮긴 두 화면과 넘기기만 하는 옛 주소다 — 소유자 5(/budgets 둘·/reserve-plans 둘·
//   /my/settings), 관리자 4(/budgets 둘·/reserve-plans 둘), 관리자와 소유자 5(소유자와 같은 다섯). 다른 화면의 단추 수는 이 판 앞 코드와 응답마다 같다.
// V22.9.154 관리 화면: 68 → 66. 줄어든 둘은 관리자 세션만 있는 /categories(가계부 없이·있이)다 — 관리 화면은 이제 관리 틀(왼쪽 관리 메뉴)을 쓰고 사용자 셸을 받지 않아
//   W-1 규칙대로 ‘접기’ 단추를 내지 않는다. 로그인 전·소유자·관리자와 소유자 응답의 단추 수는 이 판 앞 코드와 응답마다 같다.
const SWEEP_TOGGLES = 66;

async function adminCookie(fx) {
  fx.env.ADMIN_PASSWORD = "admin-pass";
  fx.env.ADMIN_SESSION_SECRET = "admin-secret";
  const response = await app.fetch(new Request(`${BASE}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html", "cf-connecting-ip": "198.51.100.128" },
    body: new URLSearchParams({ password: "admin-pass", return_to: "/backup" }).toString(),
  }), fx.env, ctx);
  return ((response.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
}

await withClock("2026-07-15", () => fixture(async (fx) => {
  // ── W-1: 로그인 전 /start-guide ────────────────────────────────────────────
  for (const path of ["/start-guide", `/start-guide?${M}&${H}`]) {
    const out = await page(fx, path, { cookie: "" });
    check(() => eq(out.status, 200, `W-1 로그인 전 ${path} 는 열린다`), `out-status ${path}`);
    check(() => ok(!THEME_JS.test(out.html) && !SHELL_CSS.test(out.html) && !SHELL_BODY.test(out.html), `W-1 로그인 전 ${path} 에는 셸(테마 스크립트·셸 스타일시트·바탕 표식)이 없다`), `out-shell ${path}`);
    check(() => eq(toggles(out.html), 0, `W-1 로그인 전 ${path} 에는 움직이지 않는 ‘접기’ 단추를 내지 않는다`), `out-toggle ${path}`);
    check(() => ok(notes(out.html) === 0 && !out.html.includes("data-ab-note="), `W-1 로그인 전 ${path} 에는 접는 칸 표식도 없다`), `out-note ${path}`);
    check(() => ok(out.html.includes(`<h1>말해가계부 시작가이드</h1><p>${GUIDE_NOTE}</p>`), `W-1 로그인 전 ${path} 의 안내 문장은 제목 바로 아래에 그대로 있다`), `out-text ${path}`);
    check(() => ok(out.html.includes('<a class="btn" href="/my">가계부 시작하기</a>') && out.html.includes("처음 사용 순서"), `W-1 로그인 전 ${path} 의 시작 단추와 순서 안내는 그대로다`), `out-rest ${path}`);
  }

  // ── W-1: 로그인한 화면은 예전처럼 접을 수 있다 ───────────────────────────────
  const inGuide = await page(fx, "/start-guide");
  check(() => eq(toggles(inGuide.html), 1, "W-1 로그인한 /start-guide 에는 ‘접기’ 단추가 하나 있다"), "in-guide toggle");
  check(() => ok(/<h1>[^<]*시작가이드<\/h1><div class="abHeadNote" data-ab-note="말해가계부-시작가이드"><p>[^<]+<\/p><button type="button" class="abHeadNoteToggle" aria-expanded="true">접기<\/button><\/div>/.test(inGuide.html), "W-1 로그인한 /start-guide 의 접는 칸은 예전 모양 그대로다(제목 바로 아래, 화면별 열쇠, 펼친 상태)"), "in-guide markup");
  for (const path of OWNER_WITH_NOTE) {
    const out = await page(fx, path);
    check(() => eq(out.status, 200, `W-1 소유자 ${path} 는 열린다`), `owner-status ${path}`);
    check(() => eq(toggles(out.html), 1, `W-1 소유자 ${path} 의 ‘접기’ 단추는 그대로 하나다`), `owner-toggle ${path}`);
    check(() => eq(notes(out.html), 1, `W-1 소유자 ${path} 의 접는 칸은 하나다`), `owner-note ${path}`);
    check(() => ok(THEME_JS.test(out.html) && SHELL_CSS.test(out.html) && SHELL_BODY.test(out.html), `W-1 소유자 ${path} 에는 단추를 움직이는 스크립트와 스타일이 실린다`), `owner-shell ${path}`);
  }
  // V22.9.151 계획·리포트 개편: 예산·정기 화면은 머리말 대신 닫힌 도움말 카드로 안내 글을 접어 둔다 — 움직이지 않는 단추·접는 칸 표식이 남지 않고,
  //   제목 바로 아래에 접지 않은 안내 문장(</h1><p>·heroDelta)도 없으며, 안내 카드는 닫힌 채(open 없음) 하나만 있다.
  for (const [path, helpOpen] of OWNER_FOLDED_HELP) {
    const out = await page(fx, path);
    check(() => eq(out.status, 200, `W-1 소유자 ${path} 는 열린다`), `owner-status ${path}`);
    check(() => ok(toggles(out.html) === 0 && notes(out.html) === 0 && !out.html.includes("data-ab-note="), `W-1 소유자 ${path} 에는 머리말 ‘접기’ 단추와 접는 칸 표식이 없다(안내는 도움말 카드에)`), `owner-no-toggle ${path}`);
    check(() => ok(!/<\/h1><p>/.test(out.html) && !/<p class="heroDelta/.test(out.html), `W-1 소유자 ${path}: 제목 아래에 접지 않은 안내 문장이 남지 않는다`), `owner-no-open-note ${path}`);
    check(() => eq(out.html.split(helpOpen).length - 1, 1, `W-1 소유자 ${path}: 안내 글은 닫힌 도움말 카드(details, open 없음) 하나에 접혀 있다`), `owner-folded-help ${path}`);
    check(() => ok(THEME_JS.test(out.html) && SHELL_CSS.test(out.html) && SHELL_BODY.test(out.html), `W-1 소유자 ${path} 에는 셸(테마 스크립트·셸 스타일시트·바탕 표식)이 그대로 실린다`), `owner-shell ${path}`);
  }
  const settingsMoved = await page(fx, `/my/settings?${H}`);
  check(() => eq(`${settingsMoved.status} ${settingsMoved.location}`, `303 /budgets?${H}`, "W-1 소유자 /my/settings 는 같은 가계부의 예산 화면으로 넘긴다(화면이 없어 단추도 없다)"), "owner-settings-moved");

  // ── W-1: 어느 화면이든 "단추가 있으면 스크립트·스타일·바탕 표식이 다 있다" ──────────
  const admin = await adminCookie(fx);
  check(() => ok(admin.startsWith("ab_admin="), "훑기: 관리자 세션을 만든다"), "admin cookie");
  const states = [["로그인 전", "", SWEEP], ["소유자", fx.cookie, SWEEP], ["관리자", admin, [...ADMIN_PATHS, ...SWEEP]], ["관리자+소유자", `${admin}; ${fx.cookie}`, [...ADMIN_PATHS, ...SWEEP]]];
  let htmlResponses = 0;
  let withToggle = 0;
  for (const [name, cookie, paths] of states) {
    for (const path of [...new Set(paths)]) {
      const out = await page(fx, path, { cookie });
      // 200 이 아닌 HTML 응답(없는 주소·권한 화면 등)도 같은 규칙으로 본다.
      if (!/<html/i.test(out.html)) continue;
      htmlResponses += 1;
      const count = toggles(out.html);
      const shell = THEME_JS.test(out.html) && SHELL_CSS.test(out.html) && SHELL_BODY.test(out.html);
      if (!count) {
        check(() => eq(notes(out.html), 0, `훑기 ${name} ${path}: 단추가 없으면 접는 칸도 없다`), `sweep-note ${name} ${path}`);
        // 거꾸로도 본다(독립 검토 P3): 셸이 다 실린 머리말 화면이면 접을 안내 문장을 그대로 남겨 두지 않는다 — 조건을 잘못 좁혀 단추를 잃는 일을 잡는다.
        // V22.9.151 계획·리포트 개편: 예산·정기 화면의 새 머리(<header class="… pl2Top …">, 머리말 없음)도 같은 규칙으로 본다 — 머리말 틀을 다시 쓰면서 단추를 빠뜨리는 일을 잡는다.
        if (shell && (out.html.includes("abV5PageHeader") || /<header class="[^"]*\bpl2Top\b/.test(out.html))) {
          check(() => ok(!/<\/h1><p>/.test(out.html) && !/<p class="heroDelta/.test(out.html), `훑기 ${name} ${path}: 셸이 실린 머리말 화면에 접지 않은 안내 문장이 남지 않는다`), `sweep-reverse ${name} ${path}`);
        }
        continue;
      }
      withToggle += 1;
      check(() => eq(count, 1, `훑기 ${name} ${path}: ‘접기’ 단추는 화면에 하나뿐이다`), `sweep-count ${name} ${path}`);
      check(() => ok(THEME_JS.test(out.html), `훑기 ${name} ${path}: 단추가 있으면 테마 스크립트가 실린다`), `sweep-js ${name} ${path}`);
      check(() => ok(SHELL_CSS.test(out.html), `훑기 ${name} ${path}: 단추가 있으면 셸 스타일시트가 실린다`), `sweep-css ${name} ${path}`);
      check(() => ok(SHELL_BODY.test(out.html), `훑기 ${name} ${path}: 단추가 있으면 바탕에 셸 표식이 있다`), `sweep-body ${name} ${path}`);
    }
  }
  check(() => ok(htmlResponses >= 180, `훑기: HTML 응답을 넉넉히 봤다(${htmlResponses})`), "sweep size");
  check(() => eq(withToggle, SWEEP_TOGGLES, "훑기: ‘접기’ 가 있는 응답 수가 그대로다(줄면 단추를 잃은 화면이, 늘면 새로 붙은 화면이 있다)"), "sweep toggles");

  // ── W-1: 단추를 움직이는 코드와 꾸미는 규칙이 그 두 자산에 실제로 들어 있다 ─────────
  const shellPage = await page(fx, `/budgets?${M}&${H}`);
  const themePath = (shellPage.html.match(THEME_JS) || [])[1] || "";
  const cssPath = (shellPage.html.match(SHELL_CSS) || [])[1] || "";
  const themeAsset = await page(fx, themePath, { cookie: "" });
  const cssAsset = await page(fx, cssPath, { cookie: "" });
  check(() => ok(themeAsset.status === 200 && themeAsset.html.includes("[data-ab-note]") && themeAsset.html.includes(".abHeadNoteToggle") && themeAsset.html.includes("화면 안내") && themeAsset.html.includes("isFolded"), "W-1 테마 스크립트가 접는 칸을 찾아 단추를 묶는다"), "theme asset");
  check(() => ok(cssAsset.status === 200 && cssAsset.html.includes("body.abV22812Shell .abHeadNote .abHeadNoteToggle{") && cssAsset.html.includes(".abHeadNote.isFolded"), "W-1 셸 스타일시트가 접는 칸과 단추를 꾸민다(바탕 표식 아래에서만)"), "css asset");

  // ── W-2: 없는 주소 화면 ────────────────────────────────────────────────────
  for (const [name, cookie] of [["로그인 전", ""], ["소유자", fx.cookie]]) {
    for (const path of ["/no-such-page", "/my/no-such-page"]) {
      const out = await page(fx, path, { cookie });
      check(() => eq(out.status, 404, `W-2 ${name} ${path} 는 404 다`), `404-status ${name} ${path}`);
      check(() => ok(/<main style="[^"]*;word-break:keep-all">\s*<h1>페이지를 찾을 수 없습니다\.<\/h1>/.test(out.html), `W-2 ${name} ${path}: 제목이 낱말 단위로 줄을 바꾼다`), `404-keepall ${name} ${path}`);
      check(() => ok(out.html.includes('<a href="/my"') && out.html.includes("내 가계부로 이동") && out.html.includes('<a href="/"') && out.html.includes("처음 화면"), `W-2 ${name} ${path}: 두 링크는 그대로다`), `404-links ${name} ${path}`);
      check(() => ok(out.html.includes('<meta name="robots" content="noindex,nofollow"/>') && out.html.includes("요청한 페이지가 없거나 현재 사용할 수 없습니다."), `W-2 ${name} ${path}: 색인 금지 표식과 안내 문장은 그대로다`), `404-rest ${name} ${path}`);
    }
  }
  const notFound = await app.fetch(new Request(`${BASE}/no-such-page`, { headers: { accept: "text/html" } }), fx.env, ctx);
  check(() => ok(notFound.status === 404 && /text\/html/.test(notFound.headers.get("content-type") || "") && (notFound.headers.get("x-robots-tag") || "").includes("noindex"), "W-2 404 응답의 종류와 색인 금지 머리줄은 그대로다"), "404 headers");
}));

// ── 원본: 단추를 붙이는 자리가 조건 뒤에 있다 ─────────────────────────────────
const source = fs.readFileSync(new URL("../src/modules/web/html-postprocess.js", import.meta.url), "utf8");
// 코드 모양은 고정하지 않는다(독립 검토 P3) — 조건이 세 가지를 다 보는지와, 단추를 만드는 글이 그 조건 아래에만 있는지만 본다.
const readyAt = source.indexOf("const headNoteReady");
const readyText = readyAt >= 0 ? source.slice(readyAt, source.indexOf(";", readyAt) + 1) : "";
check(() => ok(readyText.includes("ACCOUNTBOOK_THEME_JS_ASSET_PATH") && readyText.includes("v22812ShellLink") && readyText.includes("abV22812Shell"), "W-1 원본: 조건이 테마 스크립트·셸 스타일시트·바탕 표식 셋을 다 본다"), "source guard");
const blockAt = source.indexOf("if (headNoteReady");
const blockEnd = blockAt >= 0 ? source.indexOf("\n  }\n", blockAt) : -1;
const inBlock = blockAt >= 0 && blockEnd > blockAt ? (source.slice(blockAt, blockEnd).match(/abHeadNoteToggle/g) || []).length : 0;
check(() => ok(inBlock > 0 && inBlock === (source.match(/abHeadNoteToggle/g) || []).length, "W-1 원본: 단추를 만드는 글은 그 조건 아래에만 있다"), "source block");

if (failures.length) {
  console.error(`실패 ${failures.length}건:`);
  for (const line of failures.slice(0, Number(process.env.AB_SHOW_FAILURES) || 80)) console.error(`  - ${line}`);
  process.exit(1);
}
done();
