// V22.9.161 금액 낱말 제목의 홈 줄 표시 고침 검사.
// 근거: 12-06 V22.9.160 승격 뒤 Aside 운영 확인 — 홈 ‘최근 내역’ 에서 금액 낱말이 든 제목(‘후식 오천원’) 밑에 가렸을 때의 분류명(‘기타지출’)이 둘째 줄로
// 보이고 제목이 12px 로 줄었다(금액 가리기를 켜면 분류명이 12px). 1년 캐시 스타일 mobile-home-v229138.css 의 `.v8-tx-main span{display:block;font-size:12px}`
// (맨 바깥, 화면 폭 조건 없음)가 span 이던 두 벌 제목에 걸려 hidden(브라우저 기본 display:none)을 이겼다. V22.9.160 검사는 마크업만 봐서 이 겹침을 못 봤다.
//   1) 두 벌 제목은 bdi 다(홈 행·거래내역 행·홈 ‘카톡에서 받아 적었어요’ 카드). 가렸을 때의 제목에 hidden, span 두 벌 제목은 어디에도 없다. 금액 낱말이 없는
//      제목은 한 벌 그대로다.
//   2) 제목 가리기 style = 안전장치(.abTitleSafe[hidden]{display:none!important}) + 가리기 켬 두 규칙, 이 순서로 head 안에 한 번.
//   3) 화면이 실제로 부르는 스타일 전부(링크한 1년 캐시 CSS + 인라인 style)를 읽어, 두 벌 제목 요소를 고를 수 있는 규칙(맨 오른쪽 겹 선택자 기준 — :is()·
//      :where() 안까지, 조상은 보지 않아 넉넉히 잡는다)이 display·글자 크기·색 같은 모양 칸을 정하지 않음을 본다. 제목 가리기 style 만 예외다.
//      대조군: 같은 훑기로 ‘두 벌 제목이 span 이라면’ 을 재면 `.v8-tx-main span{display:block…}` 가 잡힌다(훑기가 자산을 실제로 읽는다는 증거 — 두 벌 제목을
//      span 으로 되돌리면 이 검사가 떨어진다).
//   4) 화면이 부르는 1년 캐시 스크립트에 bdi 라는 낱말이 없다(스크립트가 넣는 style·스크립트의 고르기가 두 벌 제목을 요소 이름으로 고르지 않음).
// 실제 브라우저 모양(줄 높이·글자 크기)은 판 폴더의 탐침(review-artifacts/v161-…/work/probe-title-cascade.mjs)이 운영 코드와 고친 코드를 견줘 남긴다.
import { BASE, app, ctx, fixture, page, withClock } from "./lib-audit-v22934.mjs";
import { renderHomeV2MsgV229150 } from "../src/modules/my/home-v2-render-v229150.js";

const failures = [];
let checks = 0;
const ok = (cond, label) => { checks += 1; if (!cond) failures.push(label); return !!cond; };
const eq = (actual, expected, label) => { checks += 1; const a = JSON.stringify(actual), e = JSON.stringify(expected); if (a !== e) failures.push(`${label} (실제 ${a} · 기대 ${e})`); return a === e; };

const HH = "house-home";
const HOME = `/app?month=2026-07&household_id=${HH}`;
const tx = (o) => ({ household_id: HH, user_id: "user-bin", type: "expense", category: "식비", source: "web", ...o });
const rows = () => [
  tx({ id: "t-memo-bus", transaction_date: "2026-07-14", amount: 7300, category: "교통", memo: "버스 7300", raw_text: "버스 7300", payment_method: "현금", created_at: "2026-07-14T04:00:00Z" }),
  tx({ id: "t-dessert", transaction_date: "2026-07-13", amount: 5000, category: "기타지출", memo: "후식 오천원", raw_text: "후식 오천원", payment_method: "", created_at: "2026-07-13T03:00:00Z" }),
  tx({ id: "t-plain", transaction_date: "2026-07-13", amount: 12000, category: "식비", memo: "점심", raw_text: "점심 12000", payment_method: "카드", created_at: "2026-07-13T04:00:00Z" }),
];
const EXPECT = { "t-memo-bus": ["버스 7300", "교통"], "t-dessert": ["후식 오천원", "기타지출"], "t-plain": ["점심", ""] };
const TITLE_STYLE = '<style id="abTitlePrivacyStyle">.abTitleSafe[hidden]{display:none!important}html[data-ab-hide-amounts] .abTitleFull{display:none!important}html[data-ab-hide-amounts] .abTitleSafe[hidden]{display:inline!important}</style>';
const titleCell = (html, id) => { const m = new RegExp(`<article class="v8-tx" id="tx-${id}"[\\s\\S]*?<b>([\\s\\S]*?)</b>`).exec(html); return m ? m[1] : null; };

// ── CSS 훑기(작은 구문 분석기 — 주석·따옴표·괄호를 지키고 @media·@supports·@layer·@container 안으로 들어간다) ─────────────────────
function splitTop(text, separator) {
  const parts = []; let depth = 0; let quote = null; let current = "";
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quote) { current += c; if (c === "\\") { current += text[i + 1] || ""; i += 1; } else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; current += c; continue; }
    if (c === "(" || c === "[") depth += 1;
    else if (c === ")" || c === "]") depth -= 1;
    if (c === separator && depth === 0) { parts.push(current); current = ""; continue; }
    current += c;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}
function parseRules(css, origin) {
  const rules = [];
  const source = String(css || "").replace(/\/\*[\s\S]*?\*\//g, "");
  const walk = (text, scope) => {
    let i = 0;
    while (i < text.length) {
      let prelude = ""; let quote = null;
      while (i < text.length) {
        const c = text[i];
        if (quote) { prelude += c; if (c === "\\") { prelude += text[i + 1] || ""; i += 2; continue; } if (c === quote) quote = null; i += 1; continue; }
        if (c === '"' || c === "'") { quote = c; prelude += c; i += 1; continue; }
        if (c === "{" || c === ";" || c === "}") break;
        prelude += c; i += 1;
      }
      if (i >= text.length) break;
      if (text[i] !== "{") { if (/^\s*@import\b/i.test(prelude)) rules.push({ origin, scope, importRule: prelude.trim() }); i += 1; continue; }
      let depth = 1; let j = i + 1; quote = null;
      while (j < text.length && depth > 0) {
        const c = text[j];
        if (quote) { if (c === "\\") { j += 2; continue; } if (c === quote) quote = null; j += 1; continue; }
        if (c === '"' || c === "'") { quote = c; j += 1; continue; }
        if (c === "{") depth += 1; else if (c === "}") depth -= 1;
        j += 1;
      }
      const block = text.slice(i + 1, j - 1);
      const head = prelude.trim();
      if (head.startsWith("@")) {
        if (/^@(media|supports|layer|container|document)\b/i.test(head)) walk(block, scope.concat(head));
      } else if (head) {
        rules.push({ origin, scope, selectorText: head, selectors: splitTop(head, ","), declarations: block });
      }
      i = j;
    }
  };
  walk(source, []);
  return rules;
}
// 맨 오른쪽 겹 선택자(조합자 ' '·'>'·'+'·'~' 뒤의 마지막 조각).
function rightmost(selector) {
  let depth = 0; let quote = null; let start = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const c = selector[i];
    if (quote) { if (c === "\\") i += 1; else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === "(" || c === "[") depth += 1;
    else if (c === ")" || c === "]") depth -= 1;
    else if (depth === 0 && (c === " " || c === ">" || c === "+" || c === "~" || c === "\n" || c === "\t")) start = i + 1;
  }
  return selector.slice(start).trim();
}
function compound(text) {
  const info = { type: null, classes: [], ids: [], attrs: [], pseudos: [], pseudoElement: false };
  let i = 0;
  const head = /^(\*|[a-zA-Z][\w-]*)/.exec(text);
  if (head) { info.type = head[1].toLowerCase(); i = head[0].length; }
  while (i < text.length) {
    const rest = text.slice(i);
    if (rest.startsWith("::")) { info.pseudoElement = true; break; }
    const c = text[i];
    if (c === "." || c === "#") {
      const m = /^[.#]((?:\\.|[\w-])+)/.exec(rest);
      if (!m) { i += 1; continue; }
      (c === "." ? info.classes : info.ids).push(m[1].replace(/\\(.)/g, "$1"));
      i += m[0].length;
    } else if (c === "[") {
      let depth = 0; let j = i; let quote = null;
      for (; j < text.length; j += 1) { const d = text[j]; if (quote) { if (d === "\\") j += 1; else if (d === quote) quote = null; continue; } if (d === '"' || d === "'") { quote = d; continue; } if (d === "[") depth += 1; else if (d === "]") { depth -= 1; if (depth === 0) break; } }
      info.attrs.push(text.slice(i + 1, j).trim());
      i = j + 1;
    } else if (c === ":") {
      const m = /^:([\w-]+)/.exec(rest);
      if (!m) { i += 1; continue; }
      const name = m[1].toLowerCase();
      let j = i + m[0].length; let args = null;
      if (text[j] === "(") { let depth = 0; let k = j; for (; k < text.length; k += 1) { if (text[k] === "(") depth += 1; else if (text[k] === ")") { depth -= 1; if (depth === 0) break; } } args = text.slice(j + 1, k); j = k + 1; }
      if (["before", "after", "first-line", "first-letter", "marker", "placeholder", "selection", "backdrop"].includes(name)) info.pseudoElement = true;
      info.pseudos.push({ name, args });
      i = j;
    } else i += 1;
  }
  return info;
}
// 고를 수 없음이 확실한 가상 class(뿌리·링크·폼 상태·빈 요소 — 두 벌 제목은 글이 든 bdi 다). 그 밖은 고를 수 있다고 넉넉히 본다.
const NEVER = new Set(["root", "link", "visited", "any-link", "checked", "disabled", "enabled", "placeholder-shown", "required", "optional", "invalid", "valid", "indeterminate", "default", "empty", "target", "autofill", "-webkit-autofill", "in-range", "out-of-range", "user-invalid", "user-valid", "modal", "popover-open", "fullscreen", "picture-in-picture", "playing", "paused"]);
function couldMatch(text, element) {
  const info = compound(text);
  if (info.pseudoElement) return false;
  if (info.type && info.type !== "*" && info.type !== element.tag) return false;
  if (info.ids.length) return false;
  if (info.classes.some((name) => !element.classes.includes(name))) return false;
  for (const attr of info.attrs) {
    const name = attr.split(/[~|^$*]?=/)[0].trim().toLowerCase();
    if (!element.attrs.includes(name)) return false;
    if (name === "class" && /=/.test(attr)) {
      const value = (/=\s*["']?([^"'\]\s]*)/.exec(attr) || [])[1] || "";
      const op = (/([~|^$*]?)=/.exec(attr) || [])[1] || "";
      const classText = element.classes.join(" ");
      const hit = op === "*" ? classText.includes(value) : op === "^" ? classText.startsWith(value) : op === "$" ? classText.endsWith(value) : op === "~" ? element.classes.includes(value) : op === "|" ? classText === value || classText.startsWith(`${value}-`) : classText === value;
      if (!hit) return false;
    }
  }
  for (const pseudo of info.pseudos) {
    if (NEVER.has(pseudo.name)) return false;
    if (["is", "where", "matches", "-webkit-any", "-moz-any"].includes(pseudo.name)) {
      if (!splitTop(pseudo.args || "", ",").some((argument) => couldMatch(rightmost(argument), element))) return false;
    }
  }
  return true;
}
const SHAPE = /^(display|visibility|font|font-size|color|float|position|opacity|content-visibility)$/;
const shapeDeclarations = (block) => splitTop(block, ";").map((d) => { const at = d.indexOf(":"); return { name: d.slice(0, at).trim().toLowerCase(), value: d.slice(at + 1).trim() }; }).filter((d) => SHAPE.test(d.name));
// allowHide: 가렸을 때의 제목(hidden)은 다른 규칙이 숨기기만(display:none) 해도 해가 없다 — 대화상자·알림 안의 [hidden]{display:none!important} 같은 것.
function hazards(rules, element, { allowHide = false } = {}) {
  const found = [];
  for (const rule of rules) {
    if (!rule.selectors) continue;
    const props = shapeDeclarations(rule.declarations).filter((d) => !(allowHide && d.name === "display" && /^none\s*(!\s*important)?$/i.test(d.value))).map((d) => d.name);
    if (!props.length) continue;
    for (const selector of rule.selectors) {
      if (couldMatch(rightmost(selector), element)) found.push(`${rule.origin}${rule.scope.length ? ` ${rule.scope.join(" ")}` : ""} ‘${selector}’ {${props.join(",")}}`);
    }
  }
  return found;
}

// ── 화면이 부르는 스타일·스크립트 ─────────────────────────────────────────────
async function served(fx, path) {
  const res = await app.fetch(new Request(`${BASE}${path}`), fx.env, ctx);
  return { status: res.status, text: await res.text() };
}
async function loadedStyles(fx, html) {
  const links = [...new Set([...html.matchAll(/<link\b[^>]*\bhref="(\/assets\/[^"?#]+\.css)"[^>]*>/gi)].map((m) => m[1]))];
  const scripts = [...new Set([...html.matchAll(/<script\b[^>]*\bsrc="(\/assets\/[^"?#]+\.js)"/gi)].map((m) => m[1]))];
  const sheets = [];
  for (const href of links) { const res = await served(fx, href); sheets.push({ origin: href, status: res.status, css: res.text }); }
  [...html.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi)].forEach((m, index) => sheets.push({ origin: `style#${(/\bid="([^"]+)"/.exec(m[1]) || [])[1] || index}`, status: 200, css: m[2] }));
  const scriptTexts = [];
  for (const src of scripts) { const res = await served(fx, src); scriptTexts.push({ src, status: res.status, text: res.text }); }
  return { links, sheets, scripts: scriptTexts };
}

await withClock("2026-07-16", () => fixture(async (fx) => {
  fx.db.transactions.push(...rows());
  for (const [label, path] of [["홈", `${HOME}&feed=all`], ["거래내역", `${HOME}&tab=transactions`]]) {
    const shown = await page(fx, path);
    eq(shown.status, 200, `${label}: 화면 200`);
    // 1) 두 벌 제목 = bdi.
    for (const [id, [title, safe]] of Object.entries(EXPECT)) {
      const cell = titleCell(shown.html, id);
      if (!ok(cell !== null, `${label}: ${id} 행이 있어야 함`)) continue;
      if (safe) eq(cell, `<bdi class="abTitleFull">${title}</bdi><bdi class="abTitleSafe" hidden>${safe}</bdi>`, `${label}: ‘${title}’ = bdi 두 벌 제목(가리면 ‘${safe}’)`);
      else eq(cell, title, `${label}: ‘${title}’ 은 금액 낱말이 없어 한 벌 그대로`);
    }
    ok(!/<span class="abTitle(Full|Safe)"/.test(shown.html), `${label}: span 두 벌 제목이 어디에도 없음`);
    const tag = (/<([a-z][a-z0-9]*) class="abTitleFull">/.exec(shown.html) || [])[1] || "";
    eq(tag, "bdi", `${label}: 두 벌 제목 요소 = bdi`);
    // 2) 제목 가리기 style.
    eq((shown.html.match(/<style id="abTitlePrivacyStyle">[\s\S]*?<\/style>/g) || []), [TITLE_STYLE], `${label}: 제목 가리기 style = 안전장치 + 가리기 켬 두 규칙(한 번)`);
    ok(shown.html.indexOf('<style id="abTitlePrivacyStyle">') < shown.html.indexOf("</head>"), `${label}: 제목 가리기 style 은 head 안`);
    // 3) 화면이 부르는 스타일 전부.
    const loaded = await loadedStyles(fx, shown.html);
    ok(loaded.links.length >= 2, `${label}: 링크한 스타일 여럿을 읽음(${loaded.links.join(" , ")})`);
    ok(loaded.links.includes("/assets/mobile-home-v229138.css"), `${label}: 홈 스타일 mobile-home-v229138.css 를 부름(문제 규칙이 든 1년 캐시 자산)`);
    eq(loaded.sheets.filter((sheet) => sheet.status !== 200).map((sheet) => `${sheet.origin} ${sheet.status}`), [], `${label}: 링크한 스타일 모두 200`);
    const rules = loaded.sheets.flatMap((sheet) => parseRules(sheet.css, sheet.origin));
    eq(rules.filter((rule) => rule.importRule).map((rule) => `${rule.origin} ${rule.importRule}`), [], `${label}: @import 없음(훑기가 모든 규칙을 본다)`);
    ok(rules.length > 500, `${label}: 규칙을 충분히 읽음(${rules.length}개)`);
    const outside = rules.filter((rule) => rule.origin !== "style#abTitlePrivacyStyle");
    const full = { tag, classes: ["abTitleFull"], attrs: ["class"] };
    const safe = { tag, classes: ["abTitleSafe"], attrs: ["class", "hidden"] };
    eq(hazards(outside, full), [], `${label}: 원래 제목(bdi.abTitleFull)의 모양 칸을 정하는 다른 규칙 없음`);
    eq(hazards(outside, safe, { allowHide: true }), [], `${label}: 가렸을 때의 제목(bdi.abTitleSafe[hidden])의 모양 칸을 정하는 다른 규칙 없음`);
    // 대조군: 두 벌 제목이 span 이라면 같은 훑기가 문제 규칙을 잡는다.
    const asSpan = hazards(outside, { tag: "span", classes: ["abTitleSafe"], attrs: ["class", "hidden"] }, { allowHide: true });
    ok(asSpan.some((line) => line.includes("/assets/mobile-home-v229138.css") && line.includes("‘.v8-tx-main span’") && line.includes("display") && line.includes("font-size")), `${label}: 대조군 — span 이었다면 mobile-home-v229138.css 의 ‘.v8-tx-main span’{display,font-size} 가 잡힘(${asSpan.length}건)`);
    // 제목 가리기 style 의 규칙(이 판의 것)만 두 class 를 고른다.
    const own = rules.filter((rule) => rule.origin === "style#abTitlePrivacyStyle" && rule.selectors).map((rule) => rule.selectorText);
    eq(own, [".abTitleSafe[hidden]", "html[data-ab-hide-amounts] .abTitleFull", "html[data-ab-hide-amounts] .abTitleSafe[hidden]"], `${label}: 제목 가리기 style 의 규칙 셋(이 순서)`);
    // 4) 1년 캐시 스크립트에 bdi 낱말 없음.
    ok(loaded.scripts.length >= 2, `${label}: 부르는 스크립트를 읽음(${loaded.scripts.map((s) => s.src).join(" , ")})`);
    eq(loaded.scripts.filter((script) => script.status !== 200 || /\bbdi\b/i.test(script.text)).map((script) => `${script.src} ${script.status}`), [], `${label}: 스크립트 모두 200 이고 bdi 낱말 없음`);
  }
  // 홈 ‘카톡에서 받아 적었어요’ 카드도 bdi.
  const msg = renderHomeV2MsgV229150({ kind: "kakao", count: 1, at: "2026-07-16T02:00:00Z", row: { transaction_date: "2026-07-16", type: "expense", amount: 7300, memo: "버스 7300", category: "교통" } }, { todayStr: "2026-07-16" });
  ok(msg.includes('<bdi class="abTitleFull">버스 7300</bdi><bdi class="abTitleSafe" hidden>교통</bdi>'), "홈 ‘카톡에서 받아 적었어요’ 카드의 제목도 bdi 두 벌");
  ok(!msg.includes('<span class="abTitle'), "홈 카드에 span 두 벌 제목 없음");
  // 두 벌 제목이 없는 화면에는 style 을 붙이지 않는다(V22.9.160 그대로).
  const plain = await page(fx, `/budgets?month=2026-07&household_id=${HH}`);
  ok(!plain.html.includes("abTitlePrivacyStyle"), "두 벌 제목이 없는 화면에는 제목 가리기 style 을 붙이지 않음");
}));

// 훑기 자신의 시험(작은 표본): 맨 오른쪽 조각·:is()·가상 요소·속성·NEVER 가상 class.
{
  const element = { tag: "bdi", classes: ["abTitleSafe"], attrs: ["class", "hidden"] };
  const cases = [
    [".v8-tx-main span", false], [".v8-tx-main bdi", true], ["b > *", true], ["[hidden]", true], [".abTitleSafe", true], [".abTitleFull", false],
    [".x :is(button,.btn)", false], [".x :is(span,bdi)", true], [".x :where(.abTitleSafe)", true], ["bdi::before", false], [".v8-tx-main b", false],
    [":root", false], ["a:visited", false], ["[class*=\"abTitle\"]", true], ["[class^=\"abTitleF\"]", false], [".x :not(svg)", true], ["#id", false],
    ["html[data-ab-hide-amounts] .abTitleSafe[hidden]", true], [".a + bdi.abTitleSafe", true], [".a ~ .abTitleSafe:hover", true], [".a .abTitleSafe:empty", false],
  ];
  for (const [selector, expected] of cases) eq(couldMatch(rightmost(selector), element), expected, `훑기: ‘${selector}’ 가 bdi.abTitleSafe[hidden] 을 ${expected ? "고를 수 있음" : "고르지 않음"}`);
  const parsed = parseRules("/* a{display:block} */ .a{color:red}@media (max-width:700px){.b span,.c{display:block}}@font-face{font-family:x}@supports (display:grid){@media print{.d{font-size:1px}}}.e{content:\"}{\"}", "t");
  eq(parsed.map((rule) => [rule.selectorText, rule.scope.length]), [[".a", 0], [".b span,.c", 1], [".d", 2], [".e", 0]], "훑기: 주석·@media·@font-face·겹친 @supports·따옴표 안 괄호");
  eq(shapeDeclarations("color:red;margin:0;font-size:12px;background:url(\"a;b\")").map((d) => d.name), ["color", "font-size"], "훑기: 모양 칸만(따옴표 안 ; 지킴)");
  const hide = parseRules(".n [hidden]{display:none!important}.m [hidden]{display:block}", "t");
  eq(hazards(hide, { tag: "bdi", classes: ["abTitleSafe"], attrs: ["class", "hidden"] }, { allowHide: true }), ["t ‘.m [hidden]’ {display}"], "훑기: 가렸을 때의 제목은 숨기기(display:none)만 하는 규칙을 문제로 보지 않고, 보이게 하는 규칙은 잡음");
}

if (failures.length) {
  console.log(`FAIL: V22.9.161 금액 낱말 제목의 홈 줄 표시 — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.161 금액 낱말 제목의 홈 줄 표시 — 두 벌 제목 bdi(홈·거래내역·카톡 카드), 제목 가리기 style 안전장치, 화면이 부르는 스타일에 두 벌 제목을 고르는 다른 규칙 없음(대조군 span = 잡힘), 스크립트에 bdi 없음 (${checks} checks)`);
