// V22.9.86 — 디자인 보강 3단계(docs/ux/MALHAEBOOK_UX_WORK_ORDER.md T-11 ~ T-18, T-16 은 보고만)와 아이콘 생성 고침 검사.
//
// ── 이 파일이 왜 생겼는지 ──
//   아이콘 생성기(tools/build-icons.mjs)가 맨 앞 상대 이동 "m x y dx dy …" 을 "M x y dx dy …" 로만 바꿔 뒤 좌표 쌍까지 절대 좌표가 됐다
//        (V22.9.85 표에서 6개 아이콘이 일그러짐 — 메뉴 정산·전환·검색, 카테고리 구독·장보기, 화면 경고 삼각). Lucide 의 채운 점(palette·tag)은
//        선 마스크에서 구멍이 됐다.
//   T-11 모바일 홈 머리말에 가계부 이름이 두 번(상단 바·가계부 고르기) 나오고 달 고르기가 기본 날짜 칸이었다.
//   T-13 거래 행·빠른 입력 칩에 카테고리 동그라미가 없었다. T-14 빠른 입력이 본문 칸과 시트 두 곳이었고 저장 단추가 늘 켜져 있었다.
//   T-15 저장 알림의 표식이 글자(✓ !)였고 행동 단추가 없었다. T-17 하단 탭 현재 탭이 26×3px 막대 하나였다. T-18 빈 달 안내가 글 한 줄이었다.
//
// ── 어떻게 잡는가 ──
// 생성기는 함수를 직접 부르고, 생성 표는 path 를 풀어 모든 끝점이 24×24 안인지 잰다(V22.9.85 의 일그러진 꺾쇠 "M6 9 6 6 6-6" 은 실패한다).
// 화면은 픽스처 홈 HTML 과 1년 캐시 자산 바이트(셸 CSS·V5·홈 셸)를 보고, 빠른 입력 미리보기(홈 셸)와 저장 알림·새 행 강조(V5)는 vm 의
// 가짜 DOM 에서 실제로 돌려 저장 단추·문구·주소 정리를 본다. 실제 화면(390·1280 라이트/다크)은 review-artifacts/design-uplift-2026-10-28/v86/
// 의 브라우저 확인이 맡는다.
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { parse } from "../tools/vendor/acorn.mjs";
import { app, BASE, ctx, counter, fixture, withClock, page, showHomeReports } from "./lib-audit-v22934.mjs";
import { AB_CATEGORY_ICON_PATHS, AB_NAV_ICON_PATHS, AB_UI_ICON_PATHS } from "../src/index.js";
import { absoluteFirstMove, NAV_ICONS, UI_ICONS } from "../tools/build-icons.mjs";

const t = counter("V22.9.86 디자인 보강 3단계(모바일 홈 머리말·카테고리 동그라미·입력 바와 시트·저장 알림·탭 바·빈 상태)와 아이콘 생성 고침");
const HH = "house-home";
const HOME = `/app?month=2026-07&household_id=${HH}`;
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)";
const SHELL = "/assets/accountbook-shell-v229136.css";
const V5 = "/assets/accountbook-v5-v229160.js";
const HOME_SHELL_JS = "/assets/mobile-home-shell-v229162.js";
const count = (text, needle) => String(text).split(needle).length - 1;
const asset = async (path) => {
  const response = await app.fetch(new Request(`${BASE}${path}`), {}, ctx);
  t.eq(response.status, 200, `${path} 가 내려간다`);
  return response.text();
};
const home = async (fx, path = HOME, cookie = fx.cookie) => (await page(fx, path, { cookie, headers: { "user-agent": UA } })).html;

// ── 아이콘 생성기: 맨 앞 상대 이동 ──
for (const [input, output, label] of [
  ["m16 3 4 4-4 4", "M16 3l4 4-4 4", "뒤 좌표 쌍은 상대 직선(l)으로 남는다"],
  ["m6 9 6 6 6-6", "M6 9l6 6 6-6", "꺾쇠(chevron-down)의 두 쌍도 상대 직선이다"],
  ["M3 3h18", "M3 3h18", "이미 절대 이동이면 그대로다"],
  ["m12 -3", "M12-3", "쌍이 하나면 l 을 붙이지 않는다"],
  ["m1 2z", "M1 2z", "닫기(z) 앞에서도 그대로다"],
]) t.eq(absoluteFirstMove(input), output, `생성기: ${label}`);

// path 의 끝점을 절대 좌표로 푼다(M m L l H h V v C c S s Q q T t A a Z z). 그림이 24×24 칸 밖으로 나가면 일그러진 것이다.
function endpoints(d) {
  const tokens = String(d).match(/[a-zA-Z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) || [];
  const arity = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  const points = [];
  let i = 0, cmd = "", x = 0, y = 0, startX = 0, startY = 0, first = true;
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const lower = cmd.toLowerCase(), rel = cmd === lower && !(first && lower === "m");
    if (lower === "z") { x = startX; y = startY; points.push([x, y]); first = false; continue; }
    const n = arity[lower];
    if (n === undefined) throw new Error(`모르는 명령 ${cmd}`);
    const args = tokens.slice(i, i + n).map(Number);
    if (args.length < n || args.some(Number.isNaN)) throw new Error(`좌표가 모자란다: ${d.slice(0, 40)}`);
    i += n;
    if (lower === "h") x = rel ? x + args[0] : args[0];
    else if (lower === "v") y = rel ? y + args[0] : args[0];
    else { const [ex, ey] = args.slice(-2); x = rel ? x + ex : ex; y = rel ? y + ey : ey; }
    points.push([x, y]);
    if (lower === "m") { startX = x; startY = y; cmd = cmd === "m" ? "l" : "L"; }
    first = false;
  }
  return points;
}
const inBox = (d) => endpoints(d).every(([x, y]) => x >= -0.001 && x <= 24.001 && y >= -0.001 && y <= 24.001);
t.ok(!inBox("M6 9 6 6 6-6"), "끝점 검사가 V22.9.85 의 일그러진 꺾쇠(M 뒤 쌍을 절대 좌표로 읽은 것)를 잡는다");
t.ok(inBox("m6 9 6 6 6-6") && inBox("M6 9l6 6 6-6"), "끝점 검사: 맨 앞 m 은 절대, 뒤 쌍은 상대로 읽는다");
for (const [table, paths] of [["메뉴", AB_NAV_ICON_PATHS], ["카테고리", AB_CATEGORY_ICON_PATHS], ["화면", AB_UI_ICON_PATHS]]) {
  for (const [key, d] of Object.entries(paths)) {
    t.ok(d.startsWith("M"), `${table} 아이콘 ${key} 의 path 가 대문자 M 으로 시작한다(이어 붙여도 앞 도형 끝에서 재지 않는다)`);
    t.ok(inBox(d), `${table} 아이콘 ${key} 의 모든 끝점이 24×24 안이다`);
  }
}
// Lucide 의 채운 점: palette 4개·tag 1개. 길이 0 선(h0)의 둥근 끝이 점을 칠한다(SVGO 가 지우지 않도록 최적화 뒤에 붙는다).
const navKey = (name) => Object.keys(NAV_ICONS).find((key) => NAV_ICONS[key] === name);
t.eq(count(AB_NAV_ICON_PATHS[navKey("palette")], "h0"), 4, "palette 의 칠한 점 4개가 h0 끝으로 남는다");
t.eq(count(AB_NAV_ICON_PATHS[navKey("tag")], "h0"), 1, "tag 의 칠한 점 1개가 h0 끝으로 남는다");
for (const name of ["clock", "chevron-down", "chevron-left", "chevron-right", "x", "check", "circle-alert", "notebook-pen"]) {
  t.ok(Object.values(UI_ICONS).includes(name) && typeof AB_UI_ICON_PATHS[name] === "string", `3단계 화면 아이콘 ${name} 이 생성 표에 있다`);
}

const maskPath = (css, selector) => {
  const at = css.indexOf(selector);
  if (at < 0) return null;
  const rule = css.slice(at, css.indexOf("}", at));
  const url = rule.match(/url\("data:image\/svg\+xml,([^"]+)"\)/)?.[1];
  if (!url) return null;
  return /<path d='([^']+)'\/>/.exec(decodeURIComponent(url))?.[1] || null;
};

await withClock("2026-07-15", () => fixture(async (fx) => {
  const shell = await asset(SHELL);
  const v5 = await asset(V5);
  const homeShell = await asset(HOME_SHELL_JS);
  const v5Module = readFileSync(new URL("../src/modules/client/v5-bundle-mains.js", import.meta.url), "utf8");
  const html = await home(fx);
  t.ok(html.includes(SHELL) && html.includes(V5), "홈이 v22986 셸 CSS·V5 자산을 쓴다");
  t.ok(Buffer.byteLength(html) <= 35840, `기준 픽스처 홈 HTML 이 35 KiB 안이다 (${Buffer.byteLength(html)} B)`);

  // ── T-11 모바일 홈 머리말 ──
  for (const [needle, label] of [
    ["function homeHeaderClientMain", "머리말 스크립트가 홈 셸에 있다"],
    ['header.appTop.abV5PageHeader form.selectLine[action="/app"]', "홈과 내역 탭의 달 폼을 찾는다"],
    ["가계부 고르기", "가계부 고르기 시트 제목"],
    ['"aria-haspopup", "dialog"', "상단 이름 단추가 대화상자를 연다고 알린다"],
    ['"이전 달 "', "이전 달 단추 이름"],
    ['"다음 달 "', "다음 달 단추 이름"],
    ["abHomeHeadV86", "머리말 모양을 켜는 body 이름"],
  ]) t.ok(homeShell.includes(needle), `T-11 ${label}`);
  t.ok(/body\.abV22812Shell \.abV5PageHeader \.abV5ControlBar \.abMonthStep\{[^}]*width:44px;height:44px!important;min-height:44px!important/.test(shell), "T-11 달 넘김 단추는 44×44 다(머리말 단추의 40px 규칙을 이긴다)");
  t.eq(maskPath(shell, "body.abV22812Shell .abMonthPrev:before{"), AB_UI_ICON_PATHS["chevron-left"], "T-11 이전 달 단추가 chevron-left 마스크다");
  t.eq(maskPath(shell, "body.abV22812Shell .abMonthNext:before{"), AB_UI_ICON_PATHS["chevron-right"], "T-11 다음 달 단추가 chevron-right 마스크다");
  t.eq(maskPath(shell, "body.abV22812Shell .abNavMobileTop .abHhChevron{"), AB_UI_ICON_PATHS["chevron-down"], "T-11 상단 가계부 이름 뒤 chevron-down 마스크");
  t.ok(/@media\(min-width:900px\)\{[^@]*:is\(\.abMonthNav,\.abMonthFace\)\{display:contents\}/.test(shell), "T-11 900px 이상은 머리말을 지금 모양(기본 달 칸)으로 둔다");

  // 바텀시트(가계부 고르기)
  t.ok(shell.includes("body.abV22812Shell .abSheet{position:fixed;inset:0;z-index:12000;"), "시트는 무지출 축하(11900)보다 위(12000)다");
  t.ok(shell.includes("body.abV22812Shell .abSheetScrim{position:absolute;inset:0;background:rgba(17,24,39,.42)}") && shell.includes('html[data-ab-resolved-theme="dark"] body.abV22812Shell .abSheetScrim{background:rgba(0,0,0,.6)}'), "§3-4 뒤 막 라이트 .42·다크 .6");
  t.ok(/\.abSheetPanel\{[^}]*max-height:90%;[^}]*padding:8px 20px calc\(20px \+ env\(safe-area-inset-bottom,0px\)\);border-radius:24px 24px 0 0/.test(shell), "§3-4 시트 모서리 24 24 0 0·패딩 8 20 20·최대 높이 90%");
  t.ok(shell.includes("body.abV22812Shell .abSheetPanel:before{content:\"\";display:block;width:40px;height:5px;"), "§3-4 손잡이 40×5");
  t.ok(shell.includes("body.abV22812Shell .abHhList button{") && /\.abHhList button\{[^}]*min-height:52px!important/.test(shell), "가계부 목록 단추는 52px 다");
  t.eq(maskPath(shell, 'body.abV22812Shell .abHhList button[aria-current="true"]:after{'), AB_UI_ICON_PATHS.check, "지금 가계부에 check 표시");
  t.eq(maskPath(shell, "body.abV22812Shell .abSheetClose:before{"), AB_UI_ICON_PATHS.x, "시트 닫기는 x 마스크다");
  t.ok(/@media\(prefers-reduced-motion:no-preference\)\{body\.abV22812Shell \.abSheet:not\(\[hidden\]\) \.abSheetPanel\{animation:abSheetUp 260ms/.test(shell), "§3-5 시트 등장 260ms 는 움직임 줄이기에서 끈다");
  const v86Css = shell.slice(shell.indexOf("/* V22.9.86 T-11"), shell.indexOf(".abEmptyAction:focus-visible"));
  t.ok(v86Css.length > 12000 && !v86Css.includes(".abQuickInputOverlay{z-index") && shell.includes(".abQuickInputOverlay{position:fixed;inset:0;z-index:3600"), "빠른 입력 시트는 옛 층(3600)이다 — 저장 알림(3900)이 위라 실패 이유가 보인다");

  // ── T-13 카테고리 동그라미: V5 자산의 함수를 가짜 DOM(서버가 그린 행·칩 값)에서 돌린다 ──
  const circleSource = functionSource(v5Module, "accountbookCategoryCircleClientMain");
  t.ok(v5.includes(`(${circleSource})();`), "T-13 V5 자산이 카테고리 동그라미 함수를 그대로 싣고 부른다");
  const keyHead = "return categoryKey})();";
  t.ok(v5.startsWith("window.abCategoryKey=(function(){") && v5.includes(keyHead), "T-13 브라우저 분류 판정(window.abCategoryKey)이 V5 맨 앞에 있다");
  const circles = circleHarness(v5.slice(0, v5.indexOf(keyHead) + keyHead.length), circleSource, html);
  t.eq(circles.row.title, "가족 카페", "T-13 픽스처 첫 거래 행을 읽었다");
  t.deepEq(circles.keys(), ["cafe", "food", "cafe", "shopping", "medical", "grocery"], "T-13 행(카페/간식)·칩(외식·카페/간식·쇼핑·의료/병원·장보기)의 동그라미 키가 서버 판정과 같다");
  t.ok(circles.all().every((node) => node.className === "abCat" && node.attrs["aria-hidden"] === "true" && node.innerHTML === '<i class="abCatIcon"></i>'), "T-13 동그라미는 aria-hidden 이고 아이콘 칸 하나다(읽기 이름은 행 글자 그대로)");
  circles.again();
  t.eq(circles.all().length, 6, "T-13 다시 불러도 동그라미를 겹쳐 넣지 않는다");
  t.ok(shell.includes("body.abV22812Shell #add .chipRow button:has(>.abCat){padding:0 14px 0 6px!important;gap:6px}"), "T-13 동그라미가 있는 칩은 §3-4 패딩 0 14 0 6·gap 6");
  t.ok(shell.includes("body.abV22812Shell .chipRow button>.abCat{width:32px;height:32px}") && shell.includes("body.abV22812Shell .chipRow button>.abCat>.abCatIcon{width:17px;height:17px}"), "T-13 칩 동그라미 32px·아이콘 17px");

  // ── T-14 입력 바·빠른 입력 시트 ──
  const bar = '<a class="abEntryBar" data-ab-quick-open href="#add">한 줄로 기록하기 <small>예: 점심 12000 국민카드</small></a>';
  t.eq(count(html, bar), 1, "T-14 예산 카드 아래 입력 바가 한 번 있다");
  // V22.9.150 홈 개편: 예산 카드가 머리 카드(.hv2Hero)가 됐다 — 입력 바는 여전히 그 카드 바로 다음이다(사이에는 줄바꿈뿐이고 다른 카드가 끼지 않는다).
  const heroAt = html.indexOf('<section class="hv2Card hv2Hero');
  const heroEnd = heroAt < 0 ? -1 : html.indexOf("</section>", heroAt) + "</section>".length;
  t.ok(heroAt > 0 && count(html, '<section class="hv2Card hv2Hero') === 1 && !html.slice(heroAt + 1, heroEnd).includes("<section") && html.slice(heroEnd).trimStart().startsWith(bar), "T-14 입력 바는 머리 카드(.hv2Hero) 바로 다음이다");
  t.ok(/<p[^>]*id="quickAfter"[^>]*data-income="3380000"/.test(html), "T-14 미리보기 줄이 이번 달 수입 합계(3,380,000)를 안다");
  t.ok(/\.abEntryBar\{display:flex;[^}]*min-height:56px/.test(shell) && shell.includes("@media(min-width:900px){body.abV22812Shell .abEntryBar{display:none}}"), "T-14 입력 바 56px, 900px 이상은 숨김");
  t.eq(maskPath(shell, "body.abV22812Shell .abEntryBar:before{"), AB_UI_ICON_PATHS["notebook-pen"], "T-14 입력 바 앞 notebook-pen 마스크");
  t.ok(shell.includes("@media(max-width:899px){body.abV22812Shell.abQuickSheetOnly #add.panel:not(.abQuickInputContent){display:none!important}}"), "T-14 모바일 홈은 같은 폼을 본문에 다시 그리지 않는다");
  t.ok(v5.includes('document.querySelector(".abEntryBar") && findSection()) document.body.classList.add("abQuickSheetOnly")'), "T-14 시트를 열 수 있을 때만 본문 칸을 숨긴다(JS 가 없으면 그대로)");
  t.ok(v5.includes('aria-label="닫기"></button>') && !v5.includes('aria-label="빠른 입력 닫기">✕</button>'), "T-14 시트 닫기 이름은 \"닫기\"·글자 없는 아이콘 단추");
  t.ok(shell.includes("body.abV22812Shell .quickSubmit .quickAfter{order:-1;margin:0 0 10px}"), "T-14 §3-6 미리보기 줄은 저장 단추 위다");
  t.ok(/\.quickSubmit button\[type="submit"\]:disabled\{background:var\(--ab12-surface-raised\)!important;color:var\(--ab12-muted\)!important/.test(shell), "T-14 꺼진 저장 단추는 §3-4 비활성(surface-raised·muted)");

  // 빠른 입력 미리보기: 홈 셸 자산을 가짜 DOM 에서 돌린다(validate-lucian-a-prereq-v22948.mjs 의 draftFixture 와 같은 틀).
  const attrs = Object.fromEntries([...html.match(/<p[^>]*id="quickAfter"[^>]*>/)[0].matchAll(/([a-z-]+)="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&quot;/g, '"')]));
  const quick = quickHarness(homeShell, attrs);
  t.eq(quick.submit.disabled, true, "T-14 처음에는 저장 단추가 꺼져 있다(금액·내용 전)");
  t.eq(quick.after.textContent, "금액을 넣으면 저장 뒤 남는 예산을 미리 보여드려요", "T-14 예산이 있는 가계부의 금액 전 문장");
  t.eq(quick.after.attrs["aria-live"], undefined, "T-14 처음 문장은 조용히 바꾼다(aria-live 를 붙이지 않는다)");
  quick.fill("점심 12000");
  t.eq(quick.fields.amountInput.value, "12,000", "T-14 한 줄 해석이 금액을 채운다(쉼표 표기)");
  t.eq(quick.submit.disabled, false, "T-14 금액과 내용이 있으면 저장 단추가 켜진다");
  t.eq(quick.after.attrs["aria-live"], "polite", "T-14 입력 뒤 미리보기는 polite 로 읽힌다");
  quick.manual("memoInput", "");
  t.eq(quick.submit.disabled, true, "T-14 내용을 지우면 저장 단추가 다시 꺼진다");
  t.eq(quick.after.textContent, "내용을 적으면 저장할 수 있어요", "T-14 내용 전 문장이 분류 확인 문구보다 먼저다");
  quick.manualType("income");
  quick.manual("memoInput", "용돈");
  quick.manual("amountInput", "50000");
  t.eq(quick.submit.disabled, false, "T-14 수입도 금액·내용이 있으면 켜진다");
  t.eq(quick.after.textContent, "저장하면 이번 달 수입이 3,430,000원이 돼요", "T-14 §3-6 수입 미리보기(이번 달 수입 합계 + 금액)");
  quick.manualType("expense");
  // 픽스처 가계부는 분류 예산이 길어 미리보기 범위(data-bsc, 96바이트 상한)를 싣지 않는다 — 지출은 저장 뒤 확인 문장이다(지금 동작 그대로).
  t.eq(attrs["data-bsc"], "[20260715,false]", "T-14 픽스처의 예산 범위는 싣지 않은 값(false)이다");
  t.eq(quick.after.textContent, "기록의 분류·날짜를 확인하세요. 해당 월 예산 잔액은 저장 후 확인할 수 있습니다.", "T-14 범위를 모르면 지출은 저장 뒤 확인 문장");
  const totalBudget = quickHarness(homeShell, { ...attrs, "data-bsc": "[20260715,0]" });
  totalBudget.fill("점심 12000");
  t.eq(totalBudget.after.textContent, "저장하면 남는 예산 969,400원 · 하루 57,023원", "T-14 §3-6 전체 예산이면 \"저장하면 남는 예산\"(옛 \"남은\")·하루 금액(981,400 − 12,000, 남은 17일)");
  t.ok(homeShell.includes('"저장하면 남는 예산 "') && !homeShell.includes('"저장하면 남은 예산 "'), "T-14 지출 미리보기 낱말이 §3-6 \"남는\" 이다");
  t.ok(homeShell.includes("abQuickSyncMore();abSmartState.preview(true);var addForm") && !homeShell.includes("abQuickSyncMore();abQuickSyncAfter();var addForm"), "T-14 홈 스크립트의 첫 동기화도 조용히 부른다(V22.9.85 까지는 뜨자마자 aria-live)");

  // ── V85:R-12 날짜 칩·R-13 빠른 입력 초점 (T-14 시트) ──
  t.ok(shell.includes("body.abV22812Shell #add .dateChip{min-height:44px!important;padding:0 14px!important;border-radius:999px!important;background:var(--ab12-surface)!important;border:1px solid var(--ab12-line)!important;color:var(--ab12-text)!important;font-weight:600!important}"), "R-12 날짜 칩은 T-01 칩 규격(surface·line·text 600)");
  t.ok(shell.includes('body.abV22812Shell #add .dateChip[aria-pressed="true"]{background:var(--ab12-accent-soft)!important;border-color:var(--ab12-accent)!important;color:var(--ab12-accent)!important;font-weight:800!important}'), "R-12 고른 날짜 칩은 accent-soft·accent 800");
  t.ok(shell.includes('body.abV22812Shell #add :is(input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"]),select,textarea):focus-visible{outline:3px solid var(--ab12-accent)!important;outline-offset:1px!important}'), "R-13 빠른 입력 칸 초점은 강조색 3px(옛 outline:0 규칙을 #add 로 이긴다)");
  for (const [tz, nowIso, value, pressed, summary, label] of [
    ["Asia/Seoul", "2026-07-15T03:00:00Z", "2026-07-15", ["true", "false"], "오늘", "오늘 날짜면 ‘오늘’ 칩"],
    // V22.9.138 V137:H-7: 요약 줄의 날짜는 ISO 가 아니라 ‘어제’·‘7월 10일’(다른 해는 ‘2025년 12월 31일’)이다.
    ["Asia/Seoul", "2026-07-15T03:00:00Z", "2026-07-14", ["false", "true"], "어제", "어제 날짜면 ‘어제’ 칩"],
    ["Asia/Seoul", "2026-07-15T03:00:00Z", "2026-07-10", ["false", "false"], "7월 10일", "다른 날이면 둘 다 안 고름"],
    ["Asia/Seoul", "2026-07-15T03:00:00Z", "2025-12-31", ["false", "false"], "2025년 12월 31일", "다른 해면 해까지"],
    ["America/Los_Angeles", "2026-07-15T17:30:00Z", "2026-07-15", ["false", "true"], "어제", "LA 기기(현지 7월 15일, KST 16일)의 KST 어제"],
    ["America/Los_Angeles", "2026-07-15T17:30:00Z", "2026-07-16", ["true", "false"], "오늘", "LA 기기(현지 7월 15일, KST 16일)도 KST 오늘"],
  ]) {
    const chips = dateChipHarness(homeShell, { tz, nowIso, value });
    t.deepEq(chips.pressed, pressed, `R-12 ${label}: aria-pressed`);
    t.deepEq(chips.on, pressed.map((p) => p === "true"), `R-12 ${label}: 옛 .on 도 같은 상태`);
    t.eq(chips.summary.split(" · ")[0], summary, `R-12 ${label}: 요약 줄의 날짜`);
  }

  // ── T-15 저장 알림 ──
  const toast = (text) => (text.match(/<div class="abSaveFeedback[^]*?<\/button><\/div>/) || [""])[0];
  const success = toast(await home(fx, `${HOME}&msg=added&saved_rid=tx-expense-3`));
  t.ok(success.includes('class="abSaveFeedback isSuccess"') && success.includes('role="status" aria-live="polite"'), "T-15 성공 알림 role·aria-live 는 그대로다");
  t.ok(success.includes('<span class="abSaveFeedbackMark" aria-hidden="true"></span>'), "T-15 성공 표식은 글자 없이 CSS 체크 원이다");
  // V22.9.87 T-16(사용자 결정 2026-10-29): 실행 취소는 서버가 서명한 표(undo)가 있을 때만 단추(POST /my/undo)가 된다. 주소의 saved_rid 만으로는
  // 단추가 없고 수정·삭제 화면 링크(그 화면이 평소 권한 검사를 한다)만 둔다 — V86 이 막으려던 ‘꾸민 saved_rid 로 지우기’는 그대로 막혀 있다.
  // 단추와 표 검사는 validate-design-uplift-v22987.mjs 가 맡는다.
  t.ok(!success.includes("data-ab-undo>") && !success.includes("/my/undo") && !success.includes("실행 취소") && success.includes('<a class="abSaveFeedbackAction" data-ab-undo-edit href="/transactions/edit?id=tx-expense-3&amp;return_to='), "T-15/T-16 saved_rid 만 있는 성공 알림에는 실행 취소 단추가 없고 수정·삭제 화면 링크만 있다");
  t.ok(success.includes('data-ab-feedback-close aria-label="알림 닫기"></button>'), "T-15 닫기는 이름을 지키고 x 아이콘으로 그린다");
  t.ok(success.includes("기록을 저장했습니다") && success.includes("남은 예산 "), "T-15 제목·둘째 줄(남은 예산 …)은 지금 문구다");
  const warning = toast(await home(fx, `${HOME}&msg=added&balert=${encodeURIComponent("식비 예산의 85%를 썼습니다")}`));
  t.ok(warning.includes('class="abSaveFeedback isWarning"') && warning.includes('role="status" aria-live="polite"'), "T-15 경고 알림 role·aria-live 는 그대로다");
  t.ok(warning.includes('<a class="abSaveFeedbackAction" href="/budget-alerts?month=2026-07&amp;household_id=house-home">예산 보기</a>'), "T-15 경고 알림 버튼은 예산 보기(예산 알림 화면)");
  const errorQuick = toast(await home(fx, `${HOME}&err=amount_required&quick=1`));
  t.ok(errorQuick.includes('class="abSaveFeedback isError"') && errorQuick.includes('role="alert" aria-live="assertive"'), "T-15 오류 알림 role·aria-live 는 그대로다");
  t.ok(errorQuick.includes('<a class="abSaveFeedbackAction" data-ab-feedback-retry href="#add">다시 시도</a>'), "T-15 빠른 입력 저장 실패 알림 버튼은 다시 시도");
  t.ok(errorQuick.includes('<span class="abSaveFeedbackMark" aria-hidden="true"></span>'), "T-15 오류 표식도 CSS 느낌표 원이다");
  const errorOther = toast(await home(fx, `${HOME}&err=record_delete_failed`));
  t.ok(errorOther.includes("isError") && !errorOther.includes("abSaveFeedbackAction"), "T-15 빠른 입력이 아닌 실패(삭제 등)에는 다시 시도를 두지 않는다");
  fx.db.household_members.find((m) => m.user_id === "user-wifi" && m.household_id === HH).role = "viewer";
  const reader = await home(fx, `${HOME}&err=amount_required&quick=1`, await fx.cookieFor("user-wifi"));
  t.ok(toast(reader).includes("isError") && !reader.includes("data-ab-feedback-retry") && !reader.includes('class="abEntryBar"'), "T-14·T-15 쓰기 권한이 없으면 입력 바·다시 시도가 없다");
  fx.db.household_members.find((m) => m.user_id === "user-wifi" && m.household_id === HH).role = "member";
  for (const [needle, label] of [
    ["body.abV22812Shell .abSaveFeedback{display:flex;gap:12px;padding:10px 6px 10px 14px;border-color:transparent!important;border-radius:16px;background:#191f28!important;color:#fff!important;", "라이트 면 #191f28·글자 #fff·모서리 16"],
    ['html[data-ab-resolved-theme="dark"] body.abV22812Shell .abSaveFeedback{background:#edeff3!important;color:#141519!important}', "다크 면 #edeff3·글자 #141519"],
    ["body.abV22812Shell .abSaveFeedbackCopy span{color:#d1d5db!important}", "라이트 보조 #d1d5db"],
    ['html[data-ab-resolved-theme="dark"] body.abV22812Shell :is(.abSaveFeedbackCopy span,.abSaveFeedbackClose){color:#374151!important}', "다크 보조 #374151"],
    ["color:#93c5fd!important", "라이트 버튼 #93c5fd"],
    ['html[data-ab-resolved-theme="dark"] body.abV22812Shell .abSaveFeedbackAction{color:#1d4ed8!important}', "다크 버튼 #1d4ed8"],
    ["body.abV22812Shell .abSaveFeedbackMark{flex:none;width:34px;height:34px;border-radius:50%;background:#087a55;color:#fff!important}", "34px 표시 원·성공 #087a55"],
    ["body.abV22812Shell .abSaveFeedback.isWarning .abSaveFeedbackMark{background:#c2410c;color:#fff!important}", "경고 #c2410c"],
    ["body.abV22812Shell .abSaveFeedback.isError .abSaveFeedbackMark{background:#b91c1c;color:#fff!important}", "오류 #b91c1c"],
    ["@media(max-width:899px){body.abV22812Shell .abSaveFeedback,body.abV22812Shell.abNavCollapsed .abSaveFeedback{bottom:calc(84px + env(safe-area-inset-bottom,0px))}", "모바일은 탭 바 위(아래에서 84px)"],
    ["@media(prefers-reduced-motion:no-preference){body.abV22812Shell .abTxNew{animation:abTxNew 1.8s ", "새 행 강조 1.8초는 움직임 줄이기에서 없다"],
    ["@keyframes abTxNew{from{background-color:var(--ab12-accent-soft)}}", "강조는 accent-soft 에서 행의 원래 바탕으로"],
  ]) t.ok(shell.includes(needle), `T-15 §3-4·§3-5 ${label}`);
  t.eq(maskPath(shell, "body.abV22812Shell .abSaveFeedback.isSuccess .abSaveFeedbackMark:empty:before{"), AB_UI_ICON_PATHS.check, "T-15 성공 표식은 check 마스크");
  t.eq(maskPath(shell, "body.abV22812Shell .abSaveFeedback.isWarning .abSaveFeedbackMark:empty:before{"), AB_UI_ICON_PATHS["triangle-alert"], "T-15 경고 표식은 triangle-alert 마스크(V22.9.85 규칙)");
  t.eq(maskPath(shell, "body.abV22812Shell .abSaveFeedback.isError .abSaveFeedbackMark:empty:before{"), AB_UI_ICON_PATHS["circle-alert"], "T-15 오류 표식은 circle-alert 마스크를 두 배로(느낌표만 보인다)");
  t.ok(/\.isError \.abSaveFeedbackMark:empty:before\{[^}]*-webkit-mask-size:200%;mask-size:200%\}/.test(shell), "T-15 오류 표식의 바깥 원은 잘린다(마스크 200%)");
  t.eq(maskPath(shell, "body.abV22812Shell .abSaveFeedbackClose:before{"), AB_UI_ICON_PATHS.x, "T-15 알림 닫기는 x 마스크");

  // 저장 알림 자산(V5 accountbookSaveFeedbackClientMain)을 가짜 DOM 에서 돌린다: 새 행 강조 한 번, 주소 정리(초안 정리 뒤), 다시 시도.
  const feedbackSource = functionSource(v5Module, "accountbookSaveFeedbackClientMain");
  t.ok(v5.includes(`(${feedbackSource})();`), "T-15 V5 자산이 고친 저장 알림 함수를 그대로 싣고 부른다");
  const rid = "1f6c7a2e-4b1d-4c2a-9e3f-1a2b3c4d5e6f";
  const run = feedbackHarness(feedbackSource, { search: `?month=2026-07&household_id=${HH}&msg=added&saved_rid=${rid}&saved_qd=${rid}`, kind: "success", rowId: `tx-${rid}` });
  t.ok(run.row.classes.has("abTxNew"), "T-15 saved_rid 행에 .abTxNew 를 준다");
  t.ok(!run.location.search.includes("msg=") && run.location.search.includes("saved_rid="), "T-15 알림 값(msg)은 바로 지우고 saved_rid 는 남긴다(빠른 입력 초안 정리가 먼저 읽는다)");
  run.flush(0);
  t.ok(!run.location.search.includes("saved_rid") && !run.location.search.includes("saved_qd") && run.location.search.includes("household_id=house-home"), "T-15 한 틱 뒤 saved_rid·saved_qd 를 지워 다시 불러와도 강조하지 않는다");
  run.flush(1900);
  t.ok(!run.row.classes.has("abTxNew"), "T-15 1.9초 뒤 강조 이름을 뗀다(애니메이션 1.8초)");
  const forged = feedbackHarness(feedbackSource, { search: `?msg=added&saved_rid=${encodeURIComponent('x"><img')}`, kind: "success", rowId: 'tx-x"><img' });
  t.ok(!forged.row.classes.has("abTxNew") && forged.lookups === 0, "T-15 기록 번호 꼴이 아니면 행을 찾지 않는다");
  const retry = feedbackHarness(feedbackSource, { search: `?month=2026-07&err=amount_required&quick=1`, kind: "error", retry: true, visible: [".abGlobalActionQuick"] });
  retry.clickRetry();
  t.eq(retry.opened.length, 1, "T-15 다시 시도가 빠른 입력 시트를 연다");
  t.eq(retry.opened[0][1]?.selector, ".abGlobalActionQuick", "T-15 시트를 닫으면 초점이 보이는 빠른 입력 단추로 돌아간다(데스크톱 오른쪽 아래)");
  t.ok(retry.feedback.classes.has("isLeaving"), "T-15 다시 시도를 누르면 알림을 닫는다");

  // ── T-17 하단 탭 바 ──
  for (const [needle, label] of [
    ["body.abV22812Shell .abNavBottom{height:calc(72px + var(--abSafeBottom))!important}", "높이 72"],
    ["body.abV22812Shell .abNavBottom a{min-height:52px!important;gap:4px!important}", "탭 ≥52px"],
    ["body.abV22812Shell .abNavBottom a span{font-size:11px}", "라벨 11px"],
    ["body.abV22812Shell .abNavBottom a:not(.abNavQuick,.abNavQuickInput) i{width:48px;height:30px;border-radius:999px;", "알약 48×30"],
    ["body.abV22812Shell .abNavBottom a.active:not(.abNavQuick,.abNavQuickInput) i{background:var(--ab12-accent-soft);box-shadow:inset 0 0 0 1px var(--ab12-accent)}", "현재 탭은 알약 모양(accent-soft 면 + accent 윤곽선, 칩 고른 상태 규칙)으로도 구분"],
    ["body.abV22812Shell .abNavBottom a.active{font-weight:700!important}", "현재 탭 글자 700(V22.9.125 굵기 눈금: 800 은 큰 숫자에만)"],
    ["body.abV22812Shell .abNavBottom a.active:before{display:none!important}", "옛 위쪽 막대는 알약으로 바꾼다"],
    ["body.abV22812Shell .abNavBottom a:is(.abNavQuick,.abNavQuickInput) i{width:52px!important;height:52px!important;border-radius:50%!important;margin-top:-22px!important;", "가운데 ＋ 52px 원이 솟는다"],
  ]) t.ok(shell.includes(needle), `T-17 §3-4 ${label}`);
  t.ok(shell.includes("@media(forced-colors:active)"), "T-17 강제 색상 모드 규칙은 그대로다");
  t.ok(shell.includes('html[data-ab-resolved-theme="dark"] body.abV22812Shell .abNavBottom a:not(.active){color:var(--ab12-nav-inactive)!important}'), "R-8 다크에서도 안 고른 탭 글자는 보조색이다(모든 링크 강조색 규칙을 이긴다)");
  t.ok(shell.includes("body.abV22812Shell .abNavBottom a:not(.abNavQuick,.abNavQuickInput) i .abNavIconSvg{width:22px!important;height:22px!important}") && shell.includes("body.abV22812Shell .abNavBottom a:is(.abNavQuick,.abNavQuickInput) i .abNavIconSvg{width:26px!important;height:26px!important;stroke-width:2.2}"), "T-17 §3-3 탭 아이콘 22px·가운데 ＋ 26px(선 2.2) — 셸의 20px!important 를 이긴다");
  t.ok(shell.includes("body.abV22812Shell .abNavIconSvg{stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}"), "V86:V-6 셸 화면의 메뉴 아이콘 선은 1.8·둥근 끝이다(칠한 점 h0 이 보인다)");
  t.ok(html.includes('data-nav-scope="user"') && !html.includes('<style id="unifiedNavStyle">'), "V86:V-6 홈은 메뉴 인라인 규칙을 싣지 않는 화면이라 셸 규칙이 선을 정한다");

  // ── V85:R-15·R-16 홈 카드 ──
  // V22.9.137 U-13: ‘어디에 썼나’ 카드는 홈 구성에서 켠 사람에게만 보인다(기본값은 리포트 카드 꺼짐) — 네 장을 켠 홈으로 본다.
  showHomeReports(fx);
  const cardsHome = await home(fx);
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => !String(row.key || "").startsWith("home-layout:v1:"));
  // V22.9.150 홈 개편: ‘어디에 썼나’ 리포트 카드는 새 홈의 ‘이번 달 어디에 썼나’ 카드(.hv2Cats)가 대신한다 — 리포트 카드 넷을 켠 홈에서도 그 카드만
  // 묶음에서 빠진다. ‘… 지출의 60%⁠를 차지합니다’ 문장이 화면에 없으니 ‘%’ 뒤에서 줄이 갈릴 조사(R-15 의 원인)도 없다: 새 카드의 몫은 조사 없이
  // 혼자 선 <small>60%</small> 이고(같은 값 — 식비 148,000 ÷ 지출 248,600 = 59.5% → 60%), 이름·몫 줄은 한 줄 배치라 몫 칸이 줄거나 꺾이지 않는다.
  const reportHeads = [...cardsHome.matchAll(/<div class="homeReportTop"><span>([^<]*)<\/span>/g)].map((m) => m[1]);
  const catsOf = (page) => (page.match(/<section class="hv2Card hv2Cats"[^]*?<\/section>/) || [""])[0];
  t.ok(reportHeads.includes("최근 7일") && !reportHeads.includes("어디에 썼나") && !cardsHome.includes("차지합니다") && !html.includes("차지합니다"), `R-15 리포트 카드를 켠 홈에도 ‘어디에 썼나’ 리포트 카드와 ‘…%를 차지합니다’ 문장이 없다(새 카드가 대신한다 — 남은 카드: ${reportHeads.join("·")})`);
  t.ok(catsOf(cardsHome).includes('<p class="hv2CatName"><span>식비</span><small>60%</small></p>') && catsOf(cardsHome) === catsOf(html) && !/\d%\s*[가-힣]/.test(catsOf(cardsHome).replace(/<[^>]+>/g, "")), "R-15 새 카드의 몫은 조사 없이 혼자 선 60% 다(‘%’ 뒤에서 줄을 바꿀 글자가 없다, 리포트 카드를 켜도 같은 카드)");
  const homeV2Css = await asset((html.match(/<link rel="stylesheet" href="(\/assets\/home-v\d+\.css)"/) || [])[1] || "/assets/home-css-link-missing.css");
  t.ok(homeV2Css.includes(".hv2CatName{display:flex;justify-content:space-between;") && homeV2Css.includes(".hv2CatName small{flex:none;") && homeV2Css.includes(".hv2CatName span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"), "R-15 새 카드의 이름·몫은 한 줄 배치다(몫 칸은 줄지 않고, 긴 이름이 말줄임으로 준다)");
  t.ok(shell.includes("body.abV22812Shell .reportChallenge :is(a,summary,input,button):focus-visible{outline-color:#fff!important}"), "R-16 어두운 챌린지 카드 안 초점 링은 흰색");

  // ── T-18 빈 상태 ──
  t.ok(/\.abEmptyState\{display:grid;[^}]*border:2px dashed var\(--ab12-line\)/.test(shell), "T-18 빈 상태는 점선 상자다");
  t.ok(/\.abEmptyIcon\{[^}]*width:52px;height:52px;[^}]*background:var\(--ab12-accent-soft\)/.test(shell), "T-18 52px accent-soft 아이콘 칸");
  t.eq(maskPath(shell, "body.abV22812Shell .abEmptyIcon:before{"), AB_UI_ICON_PATHS["notebook-pen"], "T-18 아이콘은 notebook-pen 마스크");
  t.ok(/\.abEmptyState \.abEmptyAction\{[^}]*min-height:48px;[^}]*background:var\(--ab12-action\)!important/.test(shell), "T-18 행동 버튼은 주 버튼(48px)");
  const box = (title, line, action) => `<span class="abEmptyIcon" aria-hidden="true"></span><h3>${title}</h3><p>${line}</p>${action ? '<a class="abEmptyAction" href="#add" data-ab-quick-open>첫 기록 남기기</a>' : ""}</div>`;
  const writerLine = "카카오톡에 “점심 만원”처럼 보내거나 여기서 바로 적어 보세요.";
  const july = fx.db.transactions.filter((row) => row.household_id === HH);
  for (const row of july) row.transaction_date = row.transaction_date.replace("2026-07", "2026-06");
  const emptyHome = await home(fx);
  t.ok(emptyHome.includes(`<div class="abEmptyState">${box("아직 이번 달 기록이 없어요", writerLine, true)}`), "T-18 §3-6 기록 없는 이번 달 홈: 제목·한 줄·첫 기록 남기기(시트를 연다)");
  t.ok(!emptyHome.includes("data-ab-empty-folder"), "T-18 다른 달에 기록이 있으면 새 가계부 빈 폴더가 아니다");
  // V22.9.137 U-13: 들어온 돈·나간 돈 줄은 ‘이번 달 요약’ 카드의 칸(지출·수입)으로 바뀌었다 — 칸 이름이 뜻을 말해 금액에 부호를 붙이지 않는다.
  // 거래 행의 금액은 예전처럼 부호가 있다.
  const summaryCell = (page, label, value) => page.includes(`<div><dt>${label}</dt><dd><b data-ab-num-unit="원">${value}</b><small>원</small></dd></div>`);
  t.ok(summaryCell(emptyHome, "수입", "0") && summaryCell(emptyHome, "지출", "0") && !/[+-]0원/.test(emptyHome), "V86:V-5 빈 달의 들어온 돈·나간 돈은 부호 없는 0원이다(옛 ‘+0원 · -0원’ — 이제 요약 카드의 수입·지출 칸)");
  t.ok(summaryCell(html, "수입", "3,380,000") && summaryCell(html, "지출", "248,600") && /<strong class="[^"]*">-28,600원<\/strong>/.test(html), "V86:V-5 금액이 있으면 요약 칸은 금액 그대로이고 거래 행의 부호는 그대로다");
  const emptyTab = await home(fx, `${HOME}&tab=transactions`);
  t.ok(emptyTab.includes(`<div class="abEmptyState abTxEmpty">${box("아직 이번 달 기록이 없어요", writerLine, true)}`), "T-18 내역 탭도 같은 빈 상태");
  const future = await home(fx, `/app?month=2026-08&household_id=${HH}&tab=transactions`);
  t.ok(future.includes("<h3>이 달에는 기록이 없어요</h3>") && !future.includes("아직 이번 달 기록이 없어요"), "T-18 이번 달이 아니면 \"이번 달\"이라 하지 않는다");
  fx.db.household_members.find((m) => m.user_id === "user-wifi" && m.household_id === HH).role = "viewer";
  const readerEmpty = await home(fx, HOME, await fx.cookieFor("user-wifi"));
  t.ok(readerEmpty.includes(`<div class="abEmptyState">${box("아직 이번 달 기록이 없어요", "기록이 생기면 여기에 보여요.", false)}`), "T-18 쓰기 권한이 없으면 단추와 적으라는 말이 없다");
  fx.db.household_members.find((m) => m.user_id === "user-wifi" && m.household_id === HH).role = "member";
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== HH);
  const fresh = await home(fx);
  t.ok(fresh.includes("data-ab-empty-folder") && !fresh.includes('class="abEmptyState"'), "T-18 기록이 하나도 없는 새 가계부는 온보딩(빈 폴더) 그대로다");
}));

// ── T-12 예산 카드: 오늘 표시 + 속도 문장 + SMART NOTICE 통합(지시서대로 단독 커밋) ──
// 픽스처 7월(KST 15일, 31일 달 → 경과 48%): 예산 1,230,000 · 지출 248,600(사용 20%) · 남은 981,400 ÷ 오늘 포함 17일 = 하루 57,729.
// 분류 예산 세 개(식비·교통·카페/간식)의 금액만 바꿔 주의·초과·다 씀을 만든다. 지출은 그대로다.
// V22.9.150 홈 개편: 예산 카드가 머리 카드(.hv2Hero)가 됐다. 속도 문장은 같은 계산·같은 글로 문장 상자(.homeDailyPlan.homePace)에서 머리 카드의
// 문장(.hv2Say)으로 옮겨졌고, 오늘 표시는 예산 막대 위의 세로 막대(--ab-today)에서 흐름 그래프의 오늘 점(.hv2Dot)·축의 ‘오늘’ 로, 사용률 막대는
// ‘예산 사용률 N%’(.hv2Rate)로 바뀌었다. 문장에 새로 붙은 것은 둘이다 — 하루 금액의 형광펜(<mark>, 카드에서 숫자 하나만 칠한다)과 금액이 든 줄의
// hv2Money(금액 가리기의 첫 그림 흐림이 금액 있는 줄만 덮게). 상태는 상태 표(.hv2Chip)가 한두 낱말로 말한다(넘음·다 씀·빠듯·여유).
await withClock("2026-07-15", () => fixture(async (fx) => {
  const shell = await asset(SHELL);
  // V22.9.150 홈 개편: 아래 다섯 줄은 셸 자산에 남아 있는 옛 문장 상자·예산 막대의 규칙이다. 새 홈은 이 규칙을 쓰지 않지만 셸 자산은 주소가 그대로라
  // 바이트도 그대로여야 한다(1년 캐시). 새 홈의 같은 뜻(오늘 표시·넘은 달의 경고 글자)은 그 아래에서 홈 HTML 과 새 홈 CSS 자산으로 본다.
  t.ok(shell.includes('body.abV22812Shell .homeProgress[style*="--ab-today"]:after{content:"";position:absolute;top:50%;left:var(--ab-today);width:2px;height:22px;'), "T-12 오늘 표시는 게이지 위 2×22px 막대(--ab-today 경과율)");
  t.ok(shell.includes('@media(forced-colors:active){body.abV22812Shell .homeProgress[style*="--ab-today"]:after{background:CanvasText}}'), "T-12 강제 색상 모드에서도 오늘 표시가 보인다");
  t.ok(/\.homeDailyPlan\.homePace\{[^}]*border-radius:14px;background:var\(--ab12-accent-soft\)\}/.test(shell), "T-12 §3-6 속도 문장은 accent-soft 면");
  t.eq(maskPath(shell, "body.abV22812Shell.abMobileAppSurface .homePace:before{"), AB_UI_ICON_PATHS.clock, "T-12 속도 문장 앞 시계 아이콘(CSS 마스크)");
  t.ok(shell.includes("body.abV22812Shell.abMobileAppSurface .homePace.homeDailyPlanOver>p{color:var(--ab12-warn-text)}"), "T-12 넘었거나 다 쓴 달은 경고 글자");
  const cats = fx.db.accountbook_budgets.filter((b) => b.household_id === HH && b.month === "2026-07" && !b.category.startsWith("__"));
  t.eq(cats.map((b) => b.amount).join(","), "800000,250000,180000", "T-12 픽스처 분류 예산 세 개");
  const setBudgets = (amounts) => cats.forEach((b, i) => { b.amount = amounts[i]; });
  // V22.9.150 홈 개편: 문장 상자(.homeDailyPlan)가 머리 카드의 문장(.hv2Say)이 됐고, 하루 금액은 형광펜(<mark>) 안에 있다.
  const plan = (html) => { const at = html.indexOf('<div class="hv2Say'); return at < 0 ? "" : html.slice(at, html.indexOf("</div>", at) + 6); };
  const num = (n) => `<mark><span data-ab-num="${n}" data-ab-num-unit="원">${n.toLocaleString("en-US")}</span>원</mark>`;
  const chip = (html) => (html.match(/<span class="hv2Chip[^"]*">[^<]*<\/span>/) || [""])[0];
  const heroClass = (html) => (html.match(/<section class="(hv2Card hv2Hero[^"]*)"/) || [])[1];
  const base = await home(fx);
  t.ok(!base.includes("homeNotice") && !base.includes("SMART NOTICE"), "T-12 홈에 SMART NOTICE 띠가 없다(예산 말은 속도 문장 하나)");
  t.ok(!base.includes('class="homeDailyPlan') && !base.includes('class="homeProgress"') && !base.includes("--ab-today"), "T-12 새 홈에는 옛 문장 상자·예산 막대·막대 위 오늘 표시가 없다(머리 카드의 문장과 흐름 그래프가 대신한다)");
  // V22.9.89 U-04(V2): 하루 한도 57,729원이 최근 7일 하루 평균의 3배를 넘고 월말 예상이 예산 안이라 쓸 수 없는 하루 금액 대신 ‘넉넉해요’다.
  // U-03: 월말 문장은 예산 범위·근사(716,227원 → 약 72만 원)이고, 예산에 안 넣은 분류(주거/관리)의 반영 대기 월세는 둘째 줄로 따로 적는다.
  t.eq(plan(base), `<div class="hv2Say"><p>남은 17일, 예산이 넉넉해요.</p><small class="hv2Money">이대로면 월말에 예산이 약 72만 원 남아요</small><small class="hv2Money">예산에 안 넣은 월세 650,000원은 따로 나가요</small></div>`, "T-12 §3-6 여유(사용률 ≤ 경과율)");
  t.ok(chip(base) === '<span class="hv2Chip">여유 있어요</span>' && heroClass(base) === "hv2Card hv2Hero", "T-12 여유인 달의 상태 표는 ‘여유 있어요’ 다(경고색·빨강 없음)");
  // V22.9.150 홈 개편: 오늘 표시 = 흐름 그래프의 오늘 점과 축의 ‘오늘’(15일 ÷ 31일 = 48.4% — 옛 막대 위 표시의 경과율 48% 와 같은 자리).
  // 사용률 20% 는 막대 너비 대신 큰 숫자 옆의 글자다(같은 값 — 예산 쓴 돈 248,600 ÷ 예산 1,230,000).
  const todayLeft = `${Math.round((15 / 31) * 1000) / 10}%`;
  t.ok(/<figure class="hv2Chart" data-days="31" data-today="15" data-total="1230000" /.test(base) && new RegExp(`<i class="hv2Dot" style="left:${todayLeft.replace(".", "\\.")};top:[\\d.]+%"></i>`).test(base) && base.includes(`<span class="hv2AxisToday" style="left:${todayLeft}">오늘</span>`),
    `T-12 이번 달 그래프에 오늘 표시(오늘 점·축의 ‘오늘’ 이 ${todayLeft} — 경과율 48%)`);
  t.ok(base.includes('<span class="hv2Rate">예산 사용률 <b data-ab-num="0.2" data-ab-num-style="percent">20%</b></span>') && base.includes("<div><span>예산</span><b>1,230,000원</b></div><div><span>예산 쓴 돈</span><b>248,600원</b></div>"), "T-12 사용률 20% 는 큰 숫자 옆 글자로 보인다(옛 막대 너비 20% — 예산 쓴 돈 248,600 ÷ 예산 1,230,000)");
  // V22.9.89(디자인 작업 지시서 V2 6단계): U-07 홈 정기 카드 세 줄(매달 나감·아직 안 나감·납부·입금 일정, +82 B), U-01 오늘 쓴 돈 ‘아직 없어요’(+11 B), U-02 아랫줄 이름(+1 B), U-03·U-04 속도·월말 문장과 예산에 안 넣은 월세 줄(−29 B), U-11 카드 머리(−2 B)로 35,797 B 다(35 KiB 기준 안).
  // V22.9.93(Aside 전체 검수): 사이드바 연간 리포트 링크가 보던 달을 들고 간다(Q-6, +4 B), 지출자 칸의 역할이 한글이다(Q-9, +7 B). 기준 35,808 B(35 KiB 기준 안).
  // V22.9.150 홈 개편: 홈을 새로 짜며 기준 픽스처 홈 HTML 이 35,808 B → 31,912 B 로 줄었다(두 모드 같은 값 — 화면 CSS 는 1년 캐시 자산으로 나갔고 옛 예산
  // 막대·문장 상자·‘최근 7일’ 띠와 접힌 소비 흐름 그래프가 빠졌다). 상한을 새 실측 + 여유 88 B 인 32,000 B 로 다시 고정한다(validate-design-uplift-v22985 와 같은 값).
  t.ok(Buffer.byteLength(base) <= 32000, `T-12 통합으로 홈 HTML 이 줄거나 같다(V22.9.150 상한 32,000 → ${Buffer.byteLength(base)} B)`);
  setBudgets([100000, 100000, 100000]);
  const tight = await home(fx);
  t.eq(plan(tight), `<div class="hv2Say"><p class="hv2Money">이번 달의 48%가 지났는데 예산은 83%를 썼어요. 남은 17일은 하루 ${num(3023)} 안에서 써 보세요.</p><small>이대로면 예산이 13일 먼저 끝나요</small><small class="hv2Money">예산에 안 넣은 월세 650,000원은 따로 나가요</small></div>`, "T-12 §3-6 주의(경과율 < 사용률 < 100)"); // V22.9.89 U-03
  t.ok(chip(tight) === '<span class="hv2Chip is-warn">이대로면 빠듯해요</span>' && heroClass(tight) === "hv2Card hv2Hero is-tight", "T-12 주의인 달의 상태 표는 경고색 ‘이대로면 빠듯해요’ 다");
  setBudgets([50000, 50000, 50000]);
  const over = await home(fx);
  t.eq(plan(over), `<div class="hv2Say is-over"><p class="hv2Money">예산을 98,600원 넘었어요. 예산을 늘리거나 남은 기간 지출을 줄여 보세요.</p></div>`, "T-12 §3-6 초과(사용률 ≥ 100)");
  t.ok(chip(over) === '<span class="hv2Chip is-over">예산을 넘었어요</span>' && heroClass(over) === "hv2Card hv2Hero is-over", "T-12 넘은 달은 문장(is-over)과 상태 표가 함께 빨강으로 말한다");
  setBudgets([148600, 50000, 50000]);
  const spent = await home(fx);
  t.eq(plan(spent), `<div class="hv2Say"><p>예산을 모두 썼어요. 예산을 늘리거나 남은 기간 지출을 줄여 보세요.</p></div>`, "T-12 남은 예산이 딱 0원이면 ‘0원 넘었어요’·‘하루 0원’ 대신 ‘모두 썼어요’");
  t.ok(chip(spent) === '<span class="hv2Chip is-warn">예산을 다 썼어요</span>' && heroClass(spent) === "hv2Card hv2Hero is-tight", "T-12 다 쓴 달은 경고색 상태 표 ‘예산을 다 썼어요’ 가 말한다(빨강은 넘은 달에만)");
  // V22.9.150 홈 개편: 옛 문장 상자의 ‘넘었거나 다 쓴 달은 경고 글자’(셸의 .homePace.homeDailyPlanOver>p — 위에서 본 규칙)는 새 홈에서 둘로 갈린다:
  // 넘은 달은 문장·상태 표가 빨강 글자(--ab12-bad-text, 없으면 게이지의 넘음 색), 다 썼거나 빠듯한 달은 상태 표가 옛 규칙과 같은 경고 글자 토큰(--ab12-warn-text).
  const homeV2Css = await asset((base.match(/<link rel="stylesheet" href="(\/assets\/home-v\d+\.css)"/) || [])[1] || "/assets/home-css-link-missing.css");
  t.ok(homeV2Css.includes(".hv2Say.is-over p{color:var(--ab12-bad-text,var(--hv-over))}") && /\.hv2Chip\.is-over\{[^}]*color:var\(--ab12-bad-text,var\(--hv-over\)\)\}/.test(homeV2Css) && /\.hv2Chip\.is-warn\{[^}]*color:var\(--hv-warn-t\)\}/.test(homeV2Css)
    && /\.hv2\{[^}]*--hv-warn-t:var\(--ab12-warn-text,#9a3412\);--hv-over:var\(--ab12-gauge-over,#b91c1c\);/.test(homeV2Css), "T-12 새 홈: 넘은 달은 빨강 글자, 다 썼거나 빠듯한 달의 상태 표는 경고 글자(옛 규칙과 같은 토큰 --ab12-warn-text)");
  setBudgets([800000, 250000, 180000]);
  fx.db.accountbook_budgets.push(...cats.map((b) => ({ ...b, id: `${b.id}-06`, month: "2026-06" })));
  const prev = await home(fx, `/app?month=2026-06&household_id=${HH}`);
  t.ok(prev.includes("지난달 보는 중") && !prev.includes('class="hv2Say') && !prev.includes("hv2AxisToday") && !prev.includes('class="hv2Chip') && /<figure class="hv2Chart is-past" data-days="30" data-today="30" /.test(prev) && !prev.includes("homeNotice"),
    "T-12 지난달 보기는 문장·오늘 표시·상태 표 없이 ‘지난달 보는 중’ 흐름을 따른다(그래프는 말일까지의 지난 흐름)");
  fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((b) => !(b.household_id === HH && b.month === "2026-07" && !b.category.startsWith("__income")));
  const none = await home(fx);
  t.eq(plan(none), '<div class="hv2Say"><a href="/budgets?month=2026-07&amp;household_id=house-home">예산을 설정하면 하루 기준이 생겨요</a></div>', "T-12 예산이 없는 달의 안내는 카드 안 링크 한 줄");
  // V22.9.150 홈 개편: 옛 오늘 표시는 예산 막대 위에 있어 예산이 없으면 함께 없었다. 새 홈의 오늘 점은 지출 흐름 위에 있어 예산이 없어도 남고,
  // 예산이 있어야 뜻이 있는 것(예산 선·‘고르게 쓸 때’ 선·사용률·상태 표)만 없다.
  t.ok(/<figure class="hv2Chart" data-days="31" data-today="15" data-total="0" /.test(none) && !none.includes('class="hv2Cap"') && !none.includes('class="hv2Even"') && !none.includes('class="hv2CapLabel"') && !none.includes('class="hv2KeyEven"')
    && !none.includes('class="hv2Rate"') && !none.includes('class="hv2Chip') && none.includes(`<span class="hv2AxisToday" style="left:${todayLeft}">오늘</span>`) && !none.includes("homeNotice"),
  "T-12 예산이 없으면 예산 선·사용률·상태 표도 띠도 없다(오늘 점은 지출 흐름 위에 그대로)");
}));

// ── V86:V-7 화면 감사 도구(사람이 돌린다, 하네스 밖): 아이콘 칸에 그린 선택 표시와 안쪽 윤곽선도 잰다 ──
const auditTool = readFileSync(new URL("../tools/screen-audit.mjs", import.meta.url), "utf8");
t.ok(auditTool.includes('const SLOTS = ["top", "right", "bottom", "left", "::before", "::after", "ring"];') && auditTool.includes("/\\binset\\b/.test(part)"), "V86:V-7 감사 도구가 안쪽 윤곽선(box-shadow inset)을 한 변으로 잰다");
t.ok(auditTool.includes("mine.textContent.trim() || theirs.textContent.trim()") && auditTool.includes("best = { ...child, via: label(mine) }"), "V86:V-7 표시가 글자 없는 자식(아이콘 칸)에 있으면 같은 자리의 자식끼리도 견준다");
t.ok(auditTool.includes("const peers = exact.length ? exact : found;"), "V86:V-7 같은 클래스 형제가 있으면 그것들과만 견준다(고른 탭을 가운데 ＋ 단추와 견주지 않는다)");

// ── T-16 실행 취소: 구현하지 않고 보고 ──
const findings = readFileSync(new URL("../docs/codex/DESIGN_FINDINGS_V22_9_86.md", import.meta.url), "utf8");
t.ok(/## T-16 실행 취소/.test(findings) && findings.includes("saved_rid") && findings.includes("handleMyDeleteTransaction"), "T-16 구현하지 않은 이유와 제안이 문서에 있다");

t.done();

function functionSource(source, name) {
  const node = parse(source, { ecmaVersion: "latest", sourceType: "module" }).body.find((n) => n.type === "FunctionDeclaration" && n.id.name === name);
  if (!node) throw new Error(`${name} 이 없다`);
  return source.slice(node.start, node.end);
}

// 홈 스크립트의 abQuickSyncMore 를 꺼내 가짜 DOM·가짜 시계·기기 시간대(process.env.TZ, V8 이 바로 반영한다)로 돌린다.
function dateChipHarness(runtime, { tz, nowIso, value }) {
  const start = runtime.indexOf("function abQuickSyncMore(){");
  const end = runtime.indexOf("function abQuickSyncAfter(", start);
  if (start < 0 || end < 0) throw new Error("abQuickSyncMore 가 없다");
  const chips = [0, -1].map((day) => {
    const c = { attrs: { "data-day": String(day) }, on: false, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = String(v); } };
    c.classList = { toggle: (name, force) => { if (name === "on") c.on = !!force; } };
    return c;
  });
  const out = { textContent: "" };
  const fields = { txDate: { value }, payInput: { value: "" }, catInput: { value: "" } };
  const document = { getElementById: (id) => fields[id] || null, querySelectorAll: (s) => (s === ".dateChip" ? chips : []), querySelector: (s) => (s === "[data-ab-quick-summary]" ? out : null) };
  const previous = process.env.TZ;
  process.env.TZ = tz;
  try {
    const context = vm.createContext({ document, abQuickTypeLabels() {} });
    vm.runInContext(`(() => { const Real = Date; const FIXED = ${Date.parse(nowIso)}; globalThis.Date = class extends Real { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } }; })()`, context);
    vm.runInContext(`${runtime.slice(start, end)}abQuickSyncMore();`, context);
  } finally {
    if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous;
  }
  return { pressed: chips.map((c) => c.attrs["aria-pressed"]), on: chips.map((c) => c.on), summary: out.textContent };
}

// 서버가 그린 첫 거래 행과 빠른 입력 칩 값으로 가짜 DOM 을 만들고, V5 맨 앞의 분류 판정과 동그라미 함수를 돌린다.
function circleHarness(keyPrefix, source, html) {
  const el = (attrs = {}, extra = {}) => ({
    attrs, children: [], className: "", innerHTML: "", ...extra,
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
    insertBefore(child) { this.children.unshift(child); },
    get firstChild() { return this.children[0] || null; },
  });
  // V22.9.137 U-12: 둘째 줄은 <span class="v8-tx-meta"> 한 칸이고 그 안에 화면 낭독용 날짜·‘지출자’ 가 <i class="srOnly"> 로 든다 —
  // 1년 캐시 V5 가 읽는 값(span:not(.v8-spender) 의 textContent)은 태그를 뺀 글 ‘7월 9일 · 분류 · 결제수단 · 지출자 이름’ 이고 분류는 여전히 split(" · ")[1] 이다.
  const [, type, title, lineHtml] = html.match(/<article class="v8-tx" id="[^"]+" data-type="(\w+)">[^]*?<summary class="v8-tx-main"><div><b>([^<]*)<\/b><span class="v8-tx-meta">([^]*?)<\/span>/);
  const line = lineHtml.replace(/<[^>]+>/g, "");
  const article = el({ "data-type": type });
  const main = el({}, { closest: () => article });
  main.querySelector = (s) => s === ".abCat" ? main.children.find((c) => c.className === "abCat") || null : s === "span:not(.v8-spender)" ? { textContent: line } : s === "b" ? { textContent: title } : null;
  const chips = [...html.match(/<div class="chipRow" id="freqChips">[^]*?<\/div>/)[0].matchAll(/<button type="button" data-memo="([^"]*)" data-cat="([^"]*)"/g)].map(([, memo, cat]) => {
    const chip = el({ "data-memo": memo, "data-cat": cat });
    chip.querySelector = (s) => s === ".abCat" ? chip.children.find((c) => c.className === "abCat") || null : null;
    return chip;
  });
  const document = {
    createElement: () => el(),
    querySelectorAll: (s) => s === "article.v8-tx .v8-tx-main" ? [main] : s === ".chipRow button[data-memo]" ? chips : [],
  };
  const context = vm.createContext({ window: {}, document });
  vm.runInContext(keyPrefix, context);
  const run = () => vm.runInContext(`(${source})();`, context);
  run();
  const all = () => [main, ...chips].flatMap((node) => node.children);
  return { row: { type, title, line }, all, keys: () => all().map((node) => node.attrs["data-ck"]), again: run };
}

function quickHarness(runtime, afterAttrs) {
  const byName = new Map();
  const submit = { disabled: false };
  const form = {
    handlers: {}, hidden: [],
    appendChild(n) { this.hidden.push(n); byName.set(n.name, n); },
    querySelector(s) { if (s === 'input[name="month"]') return { value: "2026-07" }; if (s === 'input[name="household_id"]') return null; if (s === '.quickSubmit button[type="submit"]') return submit; return select(s); },
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); },
    dispatchEvent(e) { for (const fn of this.handlers[e.type] || []) fn(e); },
  };
  function node(value = "", name = "", type = "text", attrs = {}) {
    const n = {
      value, name, type, textContent: "", attrs, handlers: {}, classList: { add() {}, remove() {} },
      getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = String(v); },
      setCustomValidity() {}, addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }, closest() { return form; }, focus() {},
      dispatchEvent(e) { for (const fn of this.handlers[e.type] || []) fn.call(this, { ...e, target: this }); },
    };
    if (name) byName.set(name, n);
    return n;
  }
  const fields = { smartInput: node(), amountInput: node("", "amount"), memoInput: node("", "memo"), payInput: node("", "payment_method"), catInput: node("", "category"), txDate: node("2026-07-15", "transaction_date", "date"), rawTextInput: node("", "raw_text", "hidden"), quickAfter: node("", "", "", { ...afterAttrs }), type: "expense" };
  const radios = { expense: node("expense", "", "radio"), income: node("income", "", "radio") };
  for (const [kind, n] of Object.entries(radios)) Object.defineProperty(n, "checked", { get() { return fields.type === kind; }, set(v) { if (v) fields.type = kind; } });
  function select(s) {
    if (s === "form") return form;
    if (s === "#smartInput") return fields.smartInput;
    const type = s.match(/\[name="?type"?\](?:\[value="?(income|expense)"?\])?/);
    if (type) return type[1] ? radios[type[1]] : radios[fields.type];
    const name = s.match(/\[name="?([\w_]+)"?\]/)?.[1];
    return byName.get(name) || null;
  }
  const document = {
    getElementById(id) { return fields[id] || null; }, createElement() { return node(); }, addEventListener() {}, dispatchEvent() {},
    querySelectorAll(s) { return s === "input[name=type]" ? Object.values(radios) : []; },
    querySelector(s) { if (s === "#add form.form") return form; if (s === "input[name=type][value=income]:checked") return fields.type === "income" ? radios.income : null; return select(s); },
  };
  const Event = class { constructor(type, opts = {}) { this.type = type; Object.assign(this, opts); } };
  class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [Date.parse("2026-07-15T03:00:00Z")])); } static now() { return Date.parse("2026-07-15T03:00:00Z"); } }
  const context = vm.createContext({ document, window: { addEventListener() {}, sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} } }, location: { pathname: "/app", search: "?month=2026-07&household_id=house-home", hash: "" }, navigator: {}, Intl, URLSearchParams, Date: ClockDate, Event, CustomEvent: Event, setTimeout, clearTimeout });
  vm.runInContext(runtime.slice(0, runtime.indexOf("\n(function mobileShellUiClientMain")), context);
  const fire = (field, type) => field.dispatchEvent({ type });
  return {
    fields, submit, after: fields.quickAfter,
    fill(text) { fields.smartInput.value = text; fire(fields.smartInput, "input"); },
    manual(id, value) { fields[id].value = value; fire(fields[id], "input"); },
    manualType(kind) { radios[kind].checked = true; fire(radios[kind], "change"); },
  };
}

function feedbackHarness(source, { search, kind, rowId = "", retry = false, visible = [] }) {
  const timers = [];
  const classes = () => { const set = new Set(); return { set, add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) }; };
  const rowClasses = classes(), feedbackClasses = classes();
  const row = { classList: rowClasses, classes: rowClasses.set };
  let lookups = 0, retryHandler = null;
  const opened = [];
  const retryLink = { addEventListener(type, fn) { if (type === "click") retryHandler = fn; } };
  const feedback = {
    classes: feedbackClasses.set, classList: feedbackClasses, attrs: {},
    getAttribute(k) { return k === "data-ab-feedback-kind" ? kind : null; }, hasAttribute(k) { return k in this.attrs; }, setAttribute(k, v) { this.attrs[k] = v; },
    querySelector(s) { return s === "[data-ab-feedback-retry]" && retry ? retryLink : null; }, addEventListener() {},
  };
  const location = { pathname: "/app", search, hash: "" };
  const document = {
    readyState: "interactive", addEventListener() {},
    getElementById(id) { lookups += 1; return id === rowId ? row : null; },
    querySelector(s) {
      if (s === "[data-ab-save-feedback]") return feedback;
      return { selector: s, getClientRects: () => (visible.includes(s) ? [{}] : []) };
    },
  };
  const window = {
    history: { replaceState(_state, _title, url) { location.search = url.includes("?") ? url.slice(url.indexOf("?")).replace(/#.*$/, "") : ""; } },
    openAbQuickInput(date, trigger) { opened.push([date, trigger]); },
  };
  const context = vm.createContext({ document, window, location, URLSearchParams, requestAnimationFrame: (fn) => fn(), setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() {} });
  vm.runInContext(`${source}\naccountbookSaveFeedbackClientMain();`, context);
  return {
    row, feedback, location, opened,
    get lookups() { return lookups; },
    flush(upTo) { for (const timer of timers.splice(0).sort((a, b) => a.ms - b.ms)) { if (timer.ms <= upTo) timer.fn(); else timers.push(timer); } },
    clickRetry() { retryHandler({ button: 0, preventDefault() {} }); },
  };
}
