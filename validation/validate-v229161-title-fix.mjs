// V22.9.161 금액 낱말 제목의 홈 줄 표시 고침 검사.
// 근거: 12-06 V22.9.160 승격 뒤 Aside 운영 확인 — 홈 ‘최근 내역’ 에서 금액 낱말이 든 제목(‘후식 오천원’) 밑에 가렸을 때의 분류명(‘기타지출’)이 둘째 줄로
// 보이고 제목이 12px 로 줄었다(금액 가리기를 켜면 분류명이 12px). 1년 캐시 스타일 mobile-home-v229138.css 의 `.v8-tx-main span{display:block;font-size:12px}`
// (맨 바깥, 화면 폭 조건 없음)가 span 이던 두 벌 제목에 걸려 hidden(브라우저 기본 display:none)을 이겼다. V22.9.160 검사는 마크업만 봐서 이 겹침을 못 봤다.
//   1) 두 벌 제목은 bdi 다(홈 행·거래내역 행·홈 ‘카톡에서 받아 적었어요’ 카드). 가렸을 때의 제목에 hidden, span 두 벌 제목은 어디에도 없다. 금액 낱말이 없는
//      제목은 한 벌 그대로다.
//   2) 제목 가리기 style = 안전장치(.abTitleSafe[hidden]{display:none!important}) + 가리기 켬 두 규칙, 이 순서로 head 안에 한 번. 이 세 규칙만으로 정한 display 가
//      가리기 끔 = 원래 제목만, 켬 = 가린 제목만 보이게 한다(특이도·!important·순서로 고른다).
//   3) 화면이 실제로 부르는 스타일 전부(링크한 1년 캐시 CSS + 인라인 style)를 읽어, 서버가 그린 두 벌 제목의 실제 조상 사슬(article.v8-tx > details > summary.v8-tx-main
//      > div > b > bdi)에서 두 벌 제목을 고를 수 있는 규칙이 display·글자 크기·색 같은 모양 칸을 정하지 않음을 본다(제목 가리기 style 만 예외 — 숨기기만
//      하는 규칙도 예외가 아니다: 가리기 켬 규칙보다 세면 두 제목이 다 사라진다).
//      - 넉넉히 잡는다: html·body 의 속성, 스크립트가 붙이는 class·속성(classList·setAttribute 의 글, ‘앞부분’ + 값), 조상의 open·aria-*·data-*·hidden·style, 형제 조합자
//        (+ ~), :not()·:has() 는 맞을 수 있다고 본다. :is()·:where() 는 그 자리에서 다시 고른다. CSS 중첩(&)·속성 선택자 i 깃발·문자열 안의 /* 도 읽는다.
//      - 대조군: 같은 훑기로 ‘두 벌 제목이 span 이라면’ 을 재면 `.v8-tx-main span{display:block…}` 가 잡힌다(훑기가 자산을 실제로 읽는다는 증거).
//   4) 화면이 부르는 스크립트(1년 캐시 + 인라인)에 bdi 라는 낱말이 없고, 두 벌 제목을 `.v8-tx-main … span` 처럼 요소 이름으로 고르는 곳이 없다.
//      (제목을 읽는 화면 스크립트 — 행 읽기 이름·상세 시트·분류 동그라미 — 는 validate-v229160-web-fixes 의 C14·C15 가 서버가 그린 bdi 마크업에서 그대로 돌린다.)
// V22.9.161 Codex 1차(검사): 숨기기 규칙을 통째로 허용하던 것을 실제 조상 사슬 판정으로 바꿨고, 중첩·i 깃발·문자열 안 주석·인라인 스크립트를 더했다.
// V22.9.161 Codex 재검토(검사): 두 벌 제목이 있는 자리 모두(금액 낱말이 든 행 모두 + 홈 카톡 카드 — 픽스처에 방금 들어온 카톡 기록을 둠)를 보고, html 부터
// 제목까지 사슬 전체를 고정한다. 사슬 읽기는 raw text 끝(‘</script’ 뒤 공백·/·>)·template·저절로 닫히는 p·li 를 브라우저처럼 다루고, CSS 중첩의 & 는 부모 목록
// 전체, 모양 칸에 줄 높이·여백·줄바꿈을 더했다. 스크립트는 속성 이름으로 읽고(data-src ≠ src), 같은 문장의 다시 고르기·자리 고르기와 textContent 읽기를 잡는다.
// className 대입은 createElement 로 새로 만든 변수만 뺀다. :nth-child(… of S) 특이도·엄격 판정의 :not() 도 계산한다.
// 넉넉한 쪽으로 남긴 것: 스크립트가 붙이는 class 는 어느 요소에 붙는지 가리지 않고 조상 모두에 있을 수 있다고 보고, 조상의 data-* 는 이름·값을 가리지 않는다
// (정상 규칙이 걸리면 떨어지고 사람이 본다 — 그래프에만 붙는 is-scrub 를 행 조상 규칙에 쓰면 걸린다).
// 알려진 것(이 판에서 고치지 않음): 거래내역 ‘이 페이지에서 빠른 검색’ 이 행의 textContent 를 읽어 두 벌 제목을 이어 찾는다(V22.9.160 부터 — 1년 캐시
// 스크립트라 주소를 올리는 판에서 고친다, 추적표 V161).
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
  // 방금(고정 시계 07-16 12:00 KST 의 2분 전) 카톡으로 들어온 기록 — 홈 맨 위 ‘카톡에서 받아 적었어요’ 카드가 이 제목을 두 벌로 그린다.
  tx({ id: "t-kakao-taxi", transaction_date: "2026-07-16", amount: 10000, category: "교통", memo: "택시 만원", raw_text: "택시 만원", payment_method: "", source: "kakao", created_at: "2026-07-16T02:58:00Z" }),
];
const EXPECT = { "t-memo-bus": ["버스 7300", "교통"], "t-dessert": ["후식 오천원", "기타지출"], "t-plain": ["점심", ""], "t-kakao-taxi": ["택시 만원", "교통"] };
const OWN = "style#abTitlePrivacyStyle";
const TITLE_STYLE = '<style id="abTitlePrivacyStyle">.abTitleSafe[hidden]{display:none!important}html[data-ab-hide-amounts] .abTitleFull{display:none!important}html[data-ab-hide-amounts] .abTitleSafe[hidden]{display:inline!important}</style>';
const titleCell = (html, id) => { const m = new RegExp(`<article class="v8-tx" id="tx-${id}"[\\s\\S]*?<b>([\\s\\S]*?)</b>`).exec(html); return m ? m[1] : null; };

// ── CSS 읽기(작은 구문 분석기 — 문자열 밖의 주석만 지우고, 따옴표·괄호를 지키고, @media·@supports·@layer·@container·@scope 안과 CSS 중첩(&)까지 들어간다) ──
function stripComments(css) {
  let out = ""; let quote = null;
  for (let i = 0; i < css.length; i += 1) {
    const c = css[i];
    if (quote) { out += c; if (c === "\\") { out += css[i + 1] || ""; i += 1; } else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; out += c; continue; }
    if (c === "/" && css[i + 1] === "*") { const end = css.indexOf("*/", i + 2); i = end < 0 ? css.length : end + 1; out += " "; continue; }
    out += c;
  }
  return out;
}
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
// 중첩 규칙의 선택자: & 마다 부모 선택자 목록 전체를 담은 :is(부모1,부모2)로(CSS 중첩 규칙과 같다 — 한 선택자 안의 & 둘이 서로 다른 부모를 고를 수 있다).
// & 가 없으면 부모의 자손(맨 앞 조합자는 그대로 붙는다). 따옴표 안의 & 는 그대로 둔다.
function resolveNested(parents, own) {
  const parent = `:is(${parents.join(",")})`;
  const replaceAmp = (selector) => { let out = ""; let quote = null; for (let i = 0; i < selector.length; i += 1) { const c = selector[i]; if (quote) { out += c; if (c === "\\") { out += selector[i + 1] || ""; i += 1; } else if (c === quote) quote = null; continue; } if (c === '"' || c === "'") { quote = c; out += c; continue; } out += c === "&" ? parent : c; } return out; };
  const hasAmp = (selector) => replaceAmp(selector) !== selector;
  return own.map((selector) => hasAmp(selector) ? replaceAmp(selector) : `${parent} ${selector}`);
}
function parseRules(css, origin) {
  const rules = [];
  const walk = (text, scope, parents) => {
    const declarations = [];
    let i = 0;
    while (i < text.length) {
      let prelude = ""; let quote = null; let depth = 0;
      while (i < text.length) {
        const c = text[i];
        if (quote) { prelude += c; if (c === "\\") { prelude += text[i + 1] || ""; i += 2; continue; } if (c === quote) quote = null; i += 1; continue; }
        if (c === '"' || c === "'") { quote = c; prelude += c; i += 1; continue; }
        if (c === "(") depth += 1; else if (c === ")") depth -= 1;
        if (depth <= 0 && (c === "{" || c === ";" || c === "}")) break;
        prelude += c; i += 1;
      }
      if (i >= text.length) { if (parents && prelude.trim()) declarations.push(prelude.trim()); break; }
      if (text[i] !== "{") {
        if (text[i] === ";") {
          if (parents && prelude.trim()) declarations.push(prelude.trim());
          else if (/^\s*@import\b/i.test(prelude)) rules.push({ origin, scope, importRule: prelude.trim() });
        }
        i += 1; continue;
      }
      let blockDepth = 1; let j = i + 1; quote = null;
      while (j < text.length && blockDepth > 0) {
        const c = text[j];
        if (quote) { if (c === "\\") { j += 2; continue; } if (c === quote) quote = null; j += 1; continue; }
        if (c === '"' || c === "'") { quote = c; j += 1; continue; }
        if (c === "{") blockDepth += 1; else if (c === "}") blockDepth -= 1;
        j += 1;
      }
      const block = text.slice(i + 1, j - 1);
      const head = prelude.trim();
      if (head.startsWith("@")) {
        if (/^@(media|supports|layer|container|document|scope|starting-style)\b/i.test(head)) {
          const inner = walk(block, scope.concat(head), parents);
          if (parents && inner) rules.push({ origin, scope: scope.concat(head), selectorText: parents.join(","), selectors: parents, declarations: inner });
        }
      } else if (head) {
        const own = splitTop(head, ",");
        const selectors = parents ? resolveNested(parents, own) : own;
        const inner = walk(block, scope, selectors);
        rules.push({ origin, scope, selectorText: selectors.join(","), selectors, declarations: inner });
      }
      i = j;
    }
    return declarations.join(";");
  };
  walk(stripComments(String(css || "")), [], null);
  return rules;
}
// 복합 선택자 → [{ combinator(앞 조각과 잇는 것: ' '·'>'·'+'·'~', 첫 조각은 null), compound }].
function splitComplex(selector) {
  const parts = []; let depth = 0; let quote = null; let current = ""; let pending = null;
  const flush = () => { if (current.trim()) { parts.push({ combinator: parts.length ? (pending || " ") : null, compound: current.trim() }); pending = null; } current = ""; };
  for (let i = 0; i < selector.length; i += 1) {
    const c = selector[i];
    if (quote) { current += c; if (c === "\\") { current += selector[i + 1] || ""; i += 1; } else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; current += c; continue; }
    if (c === "\\") { current += c + (selector[i + 1] || ""); i += 1; continue; }
    if (c === "(" || c === "[") depth += 1;
    else if (c === ")" || c === "]") depth -= 1;
    if (depth === 0 && (c === " " || c === "\n" || c === "\t" || c === "\r" || c === ">" || c === "+" || c === "~")) {
      if (current.trim()) flush();
      if (c === ">" || c === "+" || c === "~") pending = c;
      continue;
    }
    current += c;
  }
  flush();
  return parts;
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
// 속성 선택자 [이름 연산자 "값" 깃발] — 깃발 i 는 대소문자를 가리지 않는다.
function parseAttrSelector(text) {
  const m = /^\s*([^\s~|^$*=\]]+)\s*(?:([~|^$*]?=)\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\s"'\]]+))\s*([iIsS])?)?\s*$/.exec(text);
  if (!m) return null;
  return { name: m[1].replace(/^\*?\|/, "").toLowerCase(), op: m[2] || "", value: (m[3] ?? m[4] ?? m[5] ?? "").replace(/\\(.)/g, "$1"), flag: (m[6] || "").toLowerCase() };
}

// ── 서버가 그린 HTML 의 조상 사슬 ───────────────────────────────────────────
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "title"]);
function parseAttrs(text) {
  const attrs = {};
  const re = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(text))) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return attrs;
}
const makeElement = (tag, rest) => { const attrs = parseAttrs(String(rest || "").replace(/\/\s*$/, "")); return { tag: tag.toLowerCase(), id: attrs.id || "", classes: String(attrs.class || "").split(/\s+/).filter(Boolean), attrs }; };
// HTML 분석 규칙 가운데 이 화면에 필요한 몫(브라우저와 같은 사슬을 만들려고):
// - raw text(script·style·textarea·title)는 ‘</이름’ 뒤에 공백·‘/’·‘>’ 가 올 때만 끝난다(‘</scripted>’ 는 글이다).
// - template 안의 태그는 바깥 사슬을 바꾸지 않는다(겹친 template 도 센다). 대상이 template 안이면 사슬이 없다(null — 보이지 않는 글).
// - 블록 요소의 여는 태그는 열린 p 를 닫는다(버튼 범위). li 는 열린 li 를, dd·dt 는 열린 dd·dt 를 닫는다(특수 요소에서 멈춤). option 은 열린 option 을 닫는다.
const CLOSES_P = new Set(["address", "article", "aside", "blockquote", "center", "details", "dialog", "dir", "div", "dl", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hgroup", "hr", "listing", "main", "menu", "nav", "ol", "p", "pre", "search", "section", "summary", "table", "ul", "xmp", "plaintext", "li", "dd", "dt"]);
const BUTTON_SCOPE = new Set(["applet", "caption", "html", "table", "td", "th", "marquee", "object", "template", "button"]);
const SPECIAL = new Set(["address", "applet", "area", "article", "aside", "base", "blockquote", "body", "br", "button", "caption", "center", "col", "colgroup", "dd", "details", "dir", "div", "dl", "dt", "embed", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "head", "header", "hgroup", "hr", "html", "iframe", "img", "input", "li", "link", "listing", "main", "marquee", "menu", "meta", "nav", "noscript", "object", "ol", "p", "param", "plaintext", "pre", "script", "search", "section", "select", "source", "style", "summary", "table", "tbody", "td", "template", "textarea", "tfoot", "th", "thead", "title", "tr", "track", "ul", "wbr", "xmp"]);
function closeP(stack) {
  for (let k = stack.length - 1; k >= 0; k -= 1) {
    if (stack[k].tag === "p") { stack.length = k; return; }
    if (BUTTON_SCOPE.has(stack[k].tag)) return;
  }
}
function closeListItem(stack, names) {
  for (let k = stack.length - 1; k >= 0; k -= 1) {
    if (names.includes(stack[k].tag)) { stack.length = k; return; }
    if (SPECIAL.has(stack[k].tag) && !["address", "div", "p"].includes(stack[k].tag)) return;
  }
}
// index 에서 시작하는 태그(두 벌 제목)까지의 열린 요소 사슬 + 그 요소. 문서의 처음부터 태그를 따라간다(주석·raw text 는 건너뛴다).
function chainAt(html, index) {
  const stack = [];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let templateDepth = 0;
  let m;
  while ((m = re.exec(html)) && m.index < index) {
    if (m[0].startsWith("<!--")) continue;
    const tag = m[2].toLowerCase();
    const closing = m[1] === "/";
    if (!closing && RAW.has(tag)) {
      const end = new RegExp(`</${tag}(?=[\\t\\n\\f\\r />])`, "gi");
      end.lastIndex = re.lastIndex;
      const found = end.exec(html);
      re.lastIndex = found ? found.index : html.length;
      continue;
    }
    if (tag === "template") { if (closing) { if (templateDepth > 0) templateDepth -= 1; } else if (!/\/\s*$/.test(m[3] || "")) templateDepth += 1; continue; }
    if (templateDepth > 0) continue;
    if (closing) { const at = stack.map((e) => e.tag).lastIndexOf(tag); if (at >= 0) stack.length = at; continue; }
    if (tag === "li") closeListItem(stack, ["li"]);
    else if (tag === "dd" || tag === "dt") closeListItem(stack, ["dd", "dt"]);
    else if (tag === "option" && stack.length && stack[stack.length - 1].tag === "option") stack.pop();
    if (CLOSES_P.has(tag)) closeP(stack);
    if (VOID.has(tag) || /\/\s*$/.test(m[3] || "")) continue;
    stack.push(makeElement(tag, m[3]));
  }
  if (templateDepth > 0) return null;
  const own = /^<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/.exec(html.slice(index));
  return own ? stack.concat(makeElement(own[1], own[2])) : stack;
}
const describe = (el) => `${el.tag}${el.id ? `#${el.id}` : ""}${el.classes.map((name) => `.${name}`).join("")}${"hidden" in el.attrs ? "[hidden]" : ""}`;

// ── 고르기(조상 사슬에서 오른쪽부터) ───────────────────────────────────────
// 스크립트가 실행 중에 붙이는 class·속성 — 조상에서는 있을 수 있다고 본다.
function runtimeNames(texts) {
  const classes = new Set(); const attrs = new Set(); const prefixes = new Set();
  for (const text of texts) {
    for (const m of text.matchAll(/classList\.(?:add|toggle|replace)\(([^)]*)\)/g)) {
      for (const s of m[1].matchAll(/["']([\w-]+)["'](\s*\+)?/g)) (s[2] ? prefixes : classes).add(s[1]);
    }
    // className 대입: 같은 스크립트에서 document.createElement 로 새로 만든 변수(알림·토스트처럼 행의 조상이 될 수 없는 요소)만 빼고 모두 센다
    // (querySelector(…).className += ' x' 처럼 이미 있는 요소에 붙이는 것도). 대입한 식(; 까지)의 글 조각을 모두 class 이름으로 본다.
    const literals = (expr) => [...expr.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].flatMap((s) => s[2].split(/\s+/)).filter((name) => /^[\w-]+$/.test(name));
    for (const m of text.matchAll(/(\b[\w$]+|\))\s*\.className\s*\+?=\s*([^;\n]*)/g)) {
      const receiver = m[1];
      if (receiver !== ")" && new RegExp(`\\b${receiver.replace(/\$/g, "\\$")}\\s*=\\s*(?:document|[\\w$]+)\\.createElement\\(`).test(text)) continue;
      literals(m[2]).forEach((name) => classes.add(name));
    }
    for (const m of text.matchAll(/setAttribute\(\s*(["'])class\1\s*,\s*([^)]*)\)/g)) literals(m[2]).forEach((name) => classes.add(name));
    for (const m of text.matchAll(/(?:setAttribute|toggleAttribute)\(\s*(["'])([\w-]+)\1/g)) attrs.add(m[2].toLowerCase());
  }
  return { classes, attrs, prefixes };
}
const runtimeClass = (runtime, name) => runtime.classes.has(name) || [...(runtime.prefixes || [])].some((prefix) => name.startsWith(prefix));
const DYNAMIC_ATTR = (name) => name === "open" || name === "hidden" || name === "style" || name === "class" || name.startsWith("aria-") || name.startsWith("data-");
const FORM = new Set(["input", "select", "textarea", "button", "option", "optgroup", "fieldset", "output", "form"]);
function attrMatches(text, el, isTarget, ctx) {
  const a = parseAttrSelector(text);
  if (!a) return true;
  const value = el.attrs[a.name];
  if (!ctx.strict && !isTarget && (DYNAMIC_ATTR(a.name) || ctx.runtime.attrs.has(a.name))) return true;
  if (value === undefined) return false;
  if (!a.op) return true;
  const v = a.flag === "i" ? value.toLowerCase() : value;
  const want = a.flag === "i" ? a.value.toLowerCase() : a.value;
  if (a.op === "=") return v === want;
  if (a.op === "~=") return v.split(/\s+/).includes(want);
  if (a.op === "|=") return v === want || v.startsWith(`${want}-`);
  if (want === "") return false;
  if (a.op === "^=") return v.startsWith(want);
  if (a.op === "$=") return v.endsWith(want);
  return v.includes(want);
}
function pseudoMatches(pseudo, chain, i, ctx) {
  const el = chain[i];
  const name = pseudo.name;
  if (["is", "where", "matches", "-webkit-any", "-moz-any"].includes(name)) return splitTop(pseudo.args || "", ",").some((argument) => matchComplex(argument, chain, i, ctx));
  if (name === "root") return el.tag === "html";
  if (["link", "visited", "any-link"].includes(name)) return (el.tag === "a" || el.tag === "area") && "href" in el.attrs;
  if (name === "empty") return false;
  if (name === "target") return !!el.id;
  if (["checked", "disabled", "enabled", "required", "optional", "invalid", "valid", "indeterminate", "default", "placeholder-shown", "autofill", "-webkit-autofill", "in-range", "out-of-range", "user-invalid", "user-valid", "read-write"].includes(name)) return FORM.has(el.tag) || (name === "read-write" && "contenteditable" in el.attrs);
  if (["modal", "popover-open", "fullscreen", "picture-in-picture"].includes(name)) return el.tag === "dialog" || "popover" in el.attrs || el.tag === "video";
  if (["playing", "paused"].includes(name)) return el.tag === "video" || el.tag === "audio";
  // 엄격 판정(제목 가리기 style 의 display 계산)에서는 :not() 의 인자를 이 자리에서 판정한다. 넉넉한 판정에서는 맞을 수 있다고 본다.
  if (name === "not" && ctx.strict) return !splitTop(pseudo.args || "", ",").some((argument) => matchComplex(argument, chain, i, ctx));
  return true; // :not()(넉넉한 판정)·:has()·:hover·:focus·:nth-child() 등은 맞을 수 있다고 본다.
}
function compoundMatches(text, chain, i, ctx) {
  const el = chain[i];
  const isTarget = i === chain.length - 1;
  const loose = !ctx.strict && (el.tag === "html" || el.tag === "body");
  const info = compound(text);
  if (info.pseudoElement) return false;
  if (info.type && info.type !== "*" && info.type !== el.tag) return false;
  if (info.ids.some((id) => id !== el.id)) return false;
  for (const name of info.classes) if (!el.classes.includes(name) && !(!isTarget && !ctx.strict && runtimeClass(ctx.runtime, name))) return false;
  for (const attr of info.attrs) if (!loose && !attrMatches(attr, el, isTarget, ctx)) return false;
  for (const pseudo of info.pseudos) if (!pseudoMatches(pseudo, chain, i, ctx)) return false;
  return true;
}
// 형제 조합자(+ ~)의 왼쪽은 모르는 형제다 — 가상 요소가 아니면 맞을 수 있다고 보고, 그 형제의 조상 = 이 요소의 조상으로 이어 간다.
function matchComplex(selector, chain, index, ctx) {
  const parts = splitComplex(selector);
  if (!parts.length) return false;
  const at = (k, i, sibling) => {
    const ok = sibling ? !compound(parts[k].compound).pseudoElement : compoundMatches(parts[k].compound, chain, i, ctx);
    if (!ok) return false;
    if (k === 0) return true;
    const combinator = parts[k].combinator;
    if (combinator === ">") return i > 0 && at(k - 1, i - 1, false);
    if (combinator === "+" || combinator === "~") return at(k - 1, i, true);
    for (let j = i - 1; j >= 0; j -= 1) if (at(k - 1, j, false)) return true;
    return false;
  };
  return at(parts.length - 1, index, false);
}
// 특이도 [id, class·속성·가상 class, 요소·가상 요소] — :is()·:not()·:has() 는 가장 센 인자, :where() 는 0.
function specificity(selector) {
  const total = [0, 0, 0];
  const add = (s) => { total[0] += s[0]; total[1] += s[1]; total[2] += s[2]; };
  const max = (list) => list.map(specificity).reduce((best, s) => (s[0] - best[0] || s[1] - best[1] || s[2] - best[2]) > 0 ? s : best, [0, 0, 0]);
  for (const part of splitComplex(selector)) {
    const info = compound(part.compound);
    if (info.type && info.type !== "*") total[2] += 1;
    total[0] += info.ids.length;
    total[1] += info.classes.length + info.attrs.length;
    for (const pseudo of info.pseudos) {
      if (pseudo.name === "where") continue;
      if (["is", "matches", "not", "has", "-webkit-any", "-moz-any"].includes(pseudo.name)) add(max(splitTop(pseudo.args || "", ",")));
      else if (["before", "after", "first-line", "first-letter", "marker", "placeholder", "selection", "backdrop"].includes(pseudo.name)) total[2] += 1;
      else if (["nth-child", "nth-last-child"].includes(pseudo.name) && /\sof\s/i.test(pseudo.args || "")) { total[1] += 1; add(max(splitTop((pseudo.args || "").replace(/^[\s\S]*?\sof\s/i, ""), ","))); }
      else total[1] += 1;
    }
    if (/::/.test(part.compound)) total[2] += 1;
  }
  return total;
}
// 모양 칸: 보임·글자·색·자리에 더해 줄 높이·여백·줄바꿈처럼 한 줄 높이와 글자 모양을 바꾸는 칸(V22.9.160 결함 = display·글자 크기·위 여백·색).
const SHAPE = /^(display|visibility|font(-[\w-]+)?|color|float|position|opacity|content-visibility|line-height|white-space|vertical-align|letter-spacing|word-spacing|text-indent|text-transform|transform|margin(-[\w-]+)?|padding(-[\w-]+)?)$/;
const shapeDeclarations = (block) => splitTop(block, ";").map((d) => { const at = d.indexOf(":"); return { name: d.slice(0, at).trim().toLowerCase(), value: d.slice(at + 1).trim() }; }).filter((d) => SHAPE.test(d.name));
function hazards(rules, chain, ctx) {
  const found = [];
  for (const rule of rules) {
    if (!rule.selectors) continue;
    const props = shapeDeclarations(rule.declarations).map((d) => d.name);
    if (!props.length) continue;
    for (const selector of rule.selectors) {
      if (matchComplex(selector, chain, chain.length - 1, ctx)) found.push(`${rule.origin}${rule.scope.length ? ` ${rule.scope.join(" ")}` : ""} ‘${selector}’ {${props.join(",")}}`);
    }
  }
  return found;
}
// 주어진 규칙들만으로 정한 display(!important → 특이도 → 나중 순서). 없으면 브라우저 기본(hidden 이면 none, 아니면 inline).
function displayOf(rules, chain, htmlAttrs) {
  const strictChain = chain.map((el, index) => index === 0 && el.tag === "html" ? { ...el, attrs: { ...htmlAttrs } } : el);
  const ctx = { strict: true, runtime: { classes: new Set(), attrs: new Set() } };
  let best = null;
  rules.forEach((rule, order) => {
    if (!rule.selectors) return;
    for (const d of shapeDeclarations(rule.declarations)) {
      if (d.name !== "display") continue;
      const important = /!\s*important\s*$/i.test(d.value);
      const value = d.value.replace(/!\s*important\s*$/i, "").trim();
      for (const selector of rule.selectors) {
        if (!matchComplex(selector, strictChain, strictChain.length - 1, ctx)) continue;
        const candidate = { important, spec: specificity(selector), order, value };
        const wins = !best || (candidate.important !== best.important ? candidate.important : (candidate.spec[0] - best.spec[0] || candidate.spec[1] - best.spec[1] || candidate.spec[2] - best.spec[2] || candidate.order - best.order) >= 0);
        if (wins) best = candidate;
      }
    }
  });
  if (best) return best.value;
  return "hidden" in strictChain[strictChain.length - 1].attrs ? "none" : "inline";
}

// ── 화면이 부르는 스타일·스크립트 ─────────────────────────────────────────────
async function served(fx, path) {
  const res = await app.fetch(new Request(`${BASE}${path}`), fx.env, ctx);
  return { status: res.status, text: await res.text() };
}
// script·link 태그는 속성을 이름으로 읽는다(‘data-src’ 를 ‘src’ 로 읽지 않게). script 끝은 ‘</script’ 뒤에 공백·‘/’·‘>’ 가 올 때.
function scriptTags(html) {
  const out = [];
  const re = /<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script(?=[\t\n\f\r />])/gi;
  let m;
  while ((m = re.exec(html))) { const attrs = parseAttrs(m[1]); out.push({ attrs, src: "src" in attrs ? attrs.src : null, text: m[2] }); }
  return out;
}
function linkHrefs(html) {
  return [...html.matchAll(/<link\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)].map((m) => parseAttrs(m[1]).href || "").filter((href) => /^\/assets\/[^"?#]+\.css$/.test(href));
}
async function loadedAssets(fx, html) {
  const links = [...new Set(linkHrefs(html))];
  const tags = scriptTags(html);
  const scripts = [...new Set(tags.map((t) => t.src || "").filter((src) => /^\/assets\/[^"?#]+\.js$/.test(src)))];
  const sheets = [];
  for (const href of links) { const res = await served(fx, href); sheets.push({ origin: href, status: res.status, css: res.text }); }
  [...html.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi)].forEach((m, index) => sheets.push({ origin: `style#${(/\bid="([^"]+)"/.exec(m[1]) || [])[1] || index}`, status: 200, css: m[2] }));
  const scriptTexts = [];
  for (const src of scripts) { const res = await served(fx, src); scriptTexts.push({ src, status: res.status, text: res.text }); }
  tags.forEach((t, index) => { if (t.src === null && !/application\/(ld\+)?json/i.test(t.attrs.type || "")) scriptTexts.push({ src: `inline#${index}`, status: 200, text: t.text }); });
  return { links, sheets, scripts: scriptTexts };
}
// 두 벌 제목을 요소 이름(span)으로 고르는 글. 날짜·분류 줄(span.v8-tx-meta)을 고르는 것은 정상이다.
const TAG_PICK = /\.v8-tx-main\b[^"'`;{}]{0,24}\bspan\b(?!\.v8-tx-meta)/;
// 같은 문장에서 .v8-tx-main… 을 고른 뒤 다시 요소 이름(span)이나 자리(children[0]·firstElementChild)로 제목을 고르는 글.
const TAG_PICK_SPLIT = /(["'`])[^"'`\n]*\.v8-tx-main\b[^"'`\n]*\1\s*\)[^;\n]{0,80}?(?:\.querySelector(?:All)?\(\s*(["'`])\s*span\b(?!\.v8-tx-meta)|\.(?:children|childNodes)\s*\[|\.(?:firstElementChild|lastElementChild|firstChild|lastChild)\b)/;
const tagPicks = (text) => [TAG_PICK, TAG_PICK_SPLIT].map((re) => (re.exec(text) || [null])[0]).filter(Boolean);
// .v8-tx-main(또는 그 안의 b)을 고른 요소의 textContent 는 숨긴 제목까지 이어 붙인다(innerText 는 보이는 글만이라 괜찮다).
// 같은 문장의 querySelector(…).textContent 와, 변수에 담은 뒤 200자 안의 (변수||x).textContent·변수.textContent 를 찾는다.
function titleTextReads(text) {
  const found = [];
  for (const m of text.matchAll(/querySelector\(\s*(["'`])([^"'`\n]*\.v8-tx-main\b[^"'`\n]*)\1\s*\)\s*\.textContent/g)) if (!/\.v8-tx-meta\b/.test(m[2])) found.push(m[0]);
  for (const m of text.matchAll(/\b([\w$]+)\s*=\s*[\w$.]*querySelector\(\s*(["'`])([^"'`\n]*\.v8-tx-main\b[^"'`\n]*)\2\s*\)/g)) {
    if (/\.v8-tx-meta\b/.test(m[3])) continue;
    const tail = text.slice(m.index + m[0].length, m.index + m[0].length + 200);
    const read = new RegExp(`\\(?\\s*\\b${m[1].replace(/\$/g, "\\$")}\\b(?:\\s*\\|\\|\\s*[\\w$]+)?\\s*\\)?\\s*\\.textContent`).exec(tail);
    if (read) found.push(text.slice(m.index, m.index + m[0].length + read.index + read[0].length));
  }
  return found;
}
// 알려진 한 곳(이 판에서 고치지 않음 — 추적표 V161:F-1): 거래내역 ‘이 페이지에서 빠른 검색’(1년 캐시 홈 스크립트). 그 밖의 읽기는 잡는다.
const KNOWN_TITLE_TEXT_READ = "var main=x.querySelector('.v8-tx-main');var hay=((main||x).textContent||'').toLowerCase();";
const unknownTitleReads = (text) => titleTextReads(text).filter((snippet) => !(text.includes(KNOWN_TITLE_TEXT_READ) && KNOWN_TITLE_TEXT_READ.includes(snippet)));

// 화면의 두 벌 제목 모두: 원래 제목 자리마다 그 뒤의 가린 제목, 두 사슬, 어디인지(행 article#id 또는 카톡 카드 div.hv2Msg).
function twoTitlePairs(html) {
  return [...html.matchAll(/<[a-z][a-z0-9]* class="abTitleFull">/g)].map((m) => {
    const safeRe = /<[a-z][a-z0-9]* class="abTitleSafe" hidden>/g;
    safeRe.lastIndex = m.index;
    const safe = safeRe.exec(html);
    const fullChain = chainAt(html, m.index);
    const safeChain = safe ? chainAt(html, safe.index) : null;
    const owner = (fullChain || []).slice().reverse().find((el) => (el.tag === "article" && el.id) || el.classes.includes("hv2Msg"));
    return { fullChain, safeChain, where: owner ? describe(owner) : "?" };
  });
}
const PAIRS = {
  "홈": ["div.hv2Msg", "article#tx-t-kakao-taxi.v8-tx", "article#tx-t-memo-bus.v8-tx", "article#tx-t-dessert.v8-tx"],
  "거래내역": ["article#tx-t-kakao-taxi.v8-tx", "article#tx-t-memo-bus.v8-tx", "article#tx-t-dessert.v8-tx"],
};
const CHAIN = {
  "홈": ["html", "body", "main#abMainContent", "div", "section#feed", "div#v8Feed", "section", "article#tx-t-dessert", "details", "summary", "div", "b", "bdi"],
  "거래내역": ["html", "body", "main#abMainContent", "section", "div#v8Feed", "section", "article#tx-t-dessert", "details", "summary", "div", "b", "bdi"],
};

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
    // 서버가 그린 실제 조상 사슬 — 화면의 두 벌 제목 모두(금액 낱말이 든 행 모두 + 홈의 카톡 카드). 요소 이름과 상관없이 class 로 찾는다
    // (span 으로 되돌아가도 사슬을 읽어 무엇이 걸리는지 보인다).
    const pairs = twoTitlePairs(shown.html);
    eq(pairs.map((pair) => pair.where), PAIRS[label], `${label}: 두 벌 제목이 있는 자리(금액 낱말이 든 행 모두${label === "홈" ? " + 카톡 카드" : ""})`);
    eq(pairs.filter((pair) => !pair.fullChain || !pair.safeChain).map((pair) => pair.where), [], `${label}: 두 벌 제목마다 조상 사슬을 읽음(template 밖)`);
    const dessert = pairs.find((pair) => pair.where === "article#tx-t-dessert.v8-tx");
    if (!ok(dessert && dessert.fullChain && dessert.safeChain, `${label}: ‘후식 오천원’ 행의 두 벌 제목 자리를 찾음`)) continue;
    const fullChain = dessert.fullChain;
    const safeChain = dessert.safeChain;
    eq(fullChain.slice(-6).map(describe), ["article#tx-t-dessert.v8-tx", "details.v8-editWrap", "summary.v8-tx-main", "div", "b", "bdi.abTitleFull"], `${label}: 원래 제목의 조상 사슬(서버 마크업)`);
    eq(safeChain.slice(-2).map(describe), ["b", "bdi.abTitleSafe[hidden]"], `${label}: 가렸을 때의 제목의 부모 = b(원래 제목과 형제)`);
    eq(fullChain.map((el) => `${el.tag}${el.id ? `#${el.id}` : ""}`), CHAIN[label], `${label}: html 부터 제목까지 사슬 전체(요소·id — main 같은 바깥 조상이 빠지지 않음)`);
    const card = pairs.find((pair) => pair.where === "div.hv2Msg");
    if (label === "홈" && card && card.fullChain) eq(card.fullChain.slice(-4).map(describe), ["div.hv2Msg", "p", "span", "bdi.abTitleFull"], `${label}: 카톡 카드 제목의 조상 사슬`);
    // 3) 화면이 부르는 스타일 전부.
    const loaded = await loadedAssets(fx, shown.html);
    ok(loaded.links.length >= 2, `${label}: 링크한 스타일 여럿을 읽음(${loaded.links.join(" , ")})`);
    ok(loaded.links.includes("/assets/mobile-home-v229138.css"), `${label}: 홈 스타일 mobile-home-v229138.css 를 부름(문제 규칙이 든 1년 캐시 자산)`);
    eq(loaded.sheets.filter((sheet) => sheet.status !== 200).map((sheet) => `${sheet.origin} ${sheet.status}`), [], `${label}: 링크한 스타일 모두 200`);
    const rules = loaded.sheets.flatMap((sheet) => parseRules(sheet.css, sheet.origin));
    eq(rules.filter((rule) => rule.importRule).map((rule) => `${rule.origin} ${rule.importRule}`), [], `${label}: @import 없음(훑기가 모든 규칙을 본다)`);
    ok(rules.length > 500, `${label}: 규칙을 충분히 읽음(${rules.length}개)`);
    const runtime = runtimeNames(loaded.scripts.map((script) => script.text));
    ok(runtime.classes.size >= 10 && (label !== "홈" || runtime.classes.has("is-new")), `${label}: 스크립트가 붙이는 class 를 모음(${runtime.classes.size}개${label === "홈" ? " — 행의 is-new 포함" : ""})`);
    const loose = { strict: false, runtime };
    const outside = rules.filter((rule) => rule.origin !== OWN);
    const allHazards = (which) => pairs.flatMap((pair) => (which === "full" ? pair.fullChain : pair.safeChain) ? hazards(outside, which === "full" ? pair.fullChain : pair.safeChain, loose).map((line) => `${pair.where} — ${line}`) : []);
    eq(allHazards("full"), [], `${label}: 원래 제목(bdi.abTitleFull)을 그 자리에서 고르는 다른 규칙이 모양 칸을 정하지 않음(두 벌 제목 ${pairs.length}곳 모두)`);
    eq(allHazards("safe"), [], `${label}: 가렸을 때의 제목(bdi.abTitleSafe[hidden])을 그 자리에서 고르는 다른 규칙이 모양 칸을 정하지 않음(숨기기만 하는 규칙도 포함, ${pairs.length}곳 모두)`);
    // 대조군: 두 벌 제목이 span 이라면 같은 훑기가 문제 규칙을 잡는다.
    const spanChain = safeChain.slice(0, -1).concat({ ...safeChain[safeChain.length - 1], tag: "span" });
    const asSpan = hazards(outside, spanChain, loose);
    ok(asSpan.some((line) => line.includes("/assets/mobile-home-v229138.css") && line.includes("‘.v8-tx-main span’") && line.includes("display") && line.includes("font-size")), `${label}: 대조군 — span 이었다면 mobile-home-v229138.css 의 ‘.v8-tx-main span’{display,font-size} 가 잡힘(${asSpan.length}건)`);
    // 제목 가리기 style 의 규칙(이 판의 것)과, 그 규칙들만으로 정한 보임.
    const own = rules.filter((rule) => rule.origin === OWN && rule.selectors);
    eq(own.map((rule) => rule.selectorText), [".abTitleSafe[hidden]", "html[data-ab-hide-amounts] .abTitleFull", "html[data-ab-hide-amounts] .abTitleSafe[hidden]"], `${label}: 제목 가리기 style 의 규칙 셋(이 순서)`);
    const shownBy = (attrs) => pairs.filter((pair) => pair.fullChain && pair.safeChain).map((pair) => `${pair.where} ${displayOf(own, pair.fullChain, attrs)}/${displayOf(own, pair.safeChain, attrs)}`);
    eq(shownBy({}), pairs.map((pair) => `${pair.where} inline/none`), `${label}: 가리기 끔 — 원래 제목만 보임(제목 가리기 style 의 규칙으로 정한 display, ${pairs.length}곳 모두)`);
    eq(shownBy({ "data-ab-hide-amounts": "" }), pairs.map((pair) => `${pair.where} none/inline`), `${label}: 가리기 켬 — 가린 제목만 보임(특이도 0,3,1 이 안전장치 0,2,0 을 이김, ${pairs.length}곳 모두)`);
    // 4) 스크립트: bdi 낱말 없음, 두 벌 제목을 요소 이름으로 고르지 않음.
    ok(loaded.scripts.filter((script) => !script.src.startsWith("inline#")).length >= 2, `${label}: 부르는 1년 캐시 스크립트를 읽음(${loaded.scripts.filter((s) => !s.src.startsWith("inline#")).map((s) => s.src).join(" , ")})`);
    if (label === "홈") ok(loaded.scripts.some((script) => script.src.startsWith("inline#")), `${label}: 인라인 스크립트도 읽음`);
    eq(loaded.scripts.filter((script) => script.status !== 200 || /\bbdi\b/i.test(script.text)).map((script) => `${script.src} ${script.status}`), [], `${label}: 스크립트(1년 캐시·인라인) 모두 200 이고 bdi 낱말 없음`);
    eq(loaded.scripts.flatMap((script) => tagPicks(script.text).map((hit) => `${script.src} ${hit}`)), [], `${label}: 두 벌 제목을 ‘.v8-tx-main … span’·children[0] 처럼 요소 이름이나 자리로 고르는 스크립트 없음`);
    ok(loaded.scripts.every((script) => !script.text.includes(KNOWN_TITLE_TEXT_READ) || titleTextReads(script.text).some((snippet) => KNOWN_TITLE_TEXT_READ.includes(snippet))), `${label}: 읽기 판정이 실제 자산의 알려진 빠른 검색(textContent)을 찾음(${loaded.scripts.filter((script) => script.text.includes(KNOWN_TITLE_TEXT_READ)).map((script) => script.src).join(" , ") || "이 화면에 없음"})`);
    eq(loaded.scripts.flatMap((script) => unknownTitleReads(script.text).map((hit) => `${script.src} ${hit}`)), [], `${label}: .v8-tx-main 의 textContent 로 두 벌 제목을 이어 읽는 스크립트 없음(알려진 빠른 검색 한 곳 = 추적표 V161:F-1 만 예외)`);
  }
  // 홈 ‘카톡에서 받아 적었어요’ 카드도 bdi.
  const msg = renderHomeV2MsgV229150({ kind: "kakao", count: 1, at: "2026-07-16T02:00:00Z", row: { transaction_date: "2026-07-16", type: "expense", amount: 7300, memo: "버스 7300", category: "교통" } }, { todayStr: "2026-07-16" });
  ok(msg.includes('<bdi class="abTitleFull">버스 7300</bdi><bdi class="abTitleSafe" hidden>교통</bdi>'), "홈 ‘카톡에서 받아 적었어요’ 카드의 제목도 bdi 두 벌");
  ok(!msg.includes('<span class="abTitle'), "홈 카드에 span 두 벌 제목 없음");
  // 두 벌 제목이 없는 화면에는 style 을 붙이지 않는다(V22.9.160 그대로).
  const plain = await page(fx, `/budgets?month=2026-07&household_id=${HH}`);
  ok(!plain.html.includes("abTitlePrivacyStyle"), "두 벌 제목이 없는 화면에는 제목 가리기 style 을 붙이지 않음");
}));

// 훑기 자신의 시험 — 서버 마크업과 같은 꼴의 사슬에서.
{
  const html = '<html lang="ko"><head><style>p{x:"<b>"}</style></head><body class="abShell"><main><section id="feed" class="panel"><!-- <div class="trap"> --><article class="v8-tx" id="tx-a"><details class="v8-editWrap"><summary class="v8-tx-main"><div><b><bdi class="abTitleFull">후식 오천원</bdi><bdi class="abTitleSafe" hidden>기타지출</bdi></b><span class="v8-tx-meta">기타지출</span></div></summary></details></article></section></main></body></html>';
  const full = chainAt(html, html.indexOf('<bdi class="abTitleFull">'));
  const safe = chainAt(html, html.indexOf('<bdi class="abTitleSafe"'));
  eq(full.map(describe), ["html", "body.abShell", "main", "section#feed.panel", "article#tx-a.v8-tx", "details.v8-editWrap", "summary.v8-tx-main", "div", "b", "bdi.abTitleFull"], "훑기: 조상 사슬(주석·style 글 안의 태그는 건너뜀)");
  const loose = { strict: false, runtime: { classes: new Set(["is-new", "dark"]), attrs: new Set(), prefixes: new Set(["ab-tone-"]) } };
  const cases = [
    [".v8-tx-main span", false], [".v8-tx-main bdi", true], ["b > *", true], ["[hidden]", true], [".abTitleSafe", true], [".abTitleFull", false],
    [".x :is(button,.btn)", false], [".v8-tx :is(span,bdi)", true], [".panel :where(.abTitleSafe)", true], ["bdi::before", false], [".v8-tx-main b", false],
    [":root", false], ["a:visited", false], ["[class*=\"abTitle\"]", true], ["[class^=\"abTitleF\"]", false], [".v8-tx :not(svg)", true], ["#id", false],
    ["html[data-ab-hide-amounts] .abTitleSafe[hidden]", true], [".a + bdi.abTitleSafe", true], ["bdi.abTitleFull ~ .abTitleSafe:hover", true], [".v8-tx .abTitleSafe:empty", false],
    [".abDeleteNotice [hidden]", false], ["body.abV22812Shell .abGlobalDialog [hidden]", false], [".v8-tx.is-new bdi", true], [".v8-tx.never-added bdi", false],
    ["details[open] bdi", true], ["summary > bdi", false], ["summary.v8-tx-main > div > b > bdi", true], ["[CLASS*=\"TITLE\" i]", true], ["[class*=\"TITLE\"]", false],
    ["html.dark body bdi.abTitleSafe", true], ["html.ab-tone-green bdi", true], ["html.never body bdi", false], ["body[data-anything] bdi", true], [":is(.v8-tx-main) bdi", true], [":is(.v8-tx-meta) bdi", false], ["section#other bdi", false],
  ];
  for (const [selector, expected] of cases) eq(matchComplex(selector, safe, safe.length - 1, loose), expected, `훑기: ‘${selector}’ 가 서버 사슬의 bdi.abTitleSafe[hidden] 을 ${expected ? "고를 수 있음" : "고르지 않음"}`);
  // Codex 1차 지적 셋: 가리기 켬 규칙보다 센 숨기기, CSS 중첩, i 깃발, 문자열 안의 주석 기호.
  const hostile = parseRules("html[data-ab-hide-amounts] .v8-tx-main bdi.abTitleSafe[hidden]{display:none!important}.abDeleteNotice [hidden]{display:none!important}", "t");
  eq(hazards(hostile, safe, loose), ["t ‘html[data-ab-hide-amounts] .v8-tx-main bdi.abTitleSafe[hidden]’ {display}"], "훑기: 행 안의 가린 제목을 숨기는 센 규칙은 잡고, 대화상자·알림 안의 [hidden] 규칙은 그 자리에 없어 잡지 않음");
  const nested = parseRules(".v8-tx-main{color:inherit;& bdi{font-size:12px}@media (max-width:700px){display:flex;b > &{x:y}}}", "t");
  eq(nested.map((rule) => [rule.selectorText, rule.scope.length, rule.declarations]), [[":is(.v8-tx-main) bdi", 0, "font-size:12px"], ["b > :is(.v8-tx-main)", 1, "x:y"], [".v8-tx-main", 1, "display:flex"], [".v8-tx-main", 0, "color:inherit"]], "훑기: CSS 중첩(& 자리·@media 안의 선언은 부모 선택자로)");
  eq(hazards(nested, full, loose), ["t ‘:is(.v8-tx-main) bdi’ {font-size}"], "훑기: 중첩한 ‘& bdi’ 도 원래 제목을 고름");
  eq(hazards(parseRules('[class*="title" i]{font-size:12px}[class*="title"]{font-size:13px}', "t"), full, loose), ["t ‘[class*=\"title\" i]’ {font-size}"], "훑기: i 깃발은 대소문자를 가리지 않음(깃발 없으면 가림)");
  const strings = parseRules('a{content:"/*"}.v8-tx-main bdi{font-size:12px}b{content:"*/"}/* .gone{color:red} */', "t");
  eq(strings.map((rule) => rule.selectorText), ["a", ".v8-tx-main bdi", "b"], "훑기: 문자열 안의 /* */ 는 주석이 아니고, 문자열 밖 주석만 지움");
  const parsed = parseRules("/* a{display:block} */ .a{color:red}@media (max-width:700px){.b span,.c{display:block}}@font-face{font-family:x}@supports (display:grid){@media print{.d{font-size:1px}}}.e{content:\"}{\"}", "t");
  eq(parsed.map((rule) => [rule.selectorText, rule.scope.length]), [[".a", 0], [".b span,.c", 1], [".d", 2], [".e", 0]], "훑기: 주석·@media·@font-face·겹친 @supports·따옴표 안 괄호");
  eq(shapeDeclarations("color:red;margin:0;font-size:12px;background:url(\"a;b\");line-height:52px;cursor:pointer").map((d) => d.name), ["color", "margin", "font-size", "line-height"], "훑기: 모양 칸만(줄 높이·여백 포함, 따옴표 안 ; 지킴)");
  eq([specificity("html[data-ab-hide-amounts] .abTitleSafe[hidden]"), specificity(".abTitleSafe[hidden]"), specificity(":where(.a) .b"), specificity(":is(#x,.y) b::before")], [[0, 3, 1], [0, 2, 0], [0, 1, 0], [1, 0, 2]], "훑기: 특이도");
  const ownRules = parseRules(TITLE_STYLE.replace(/<\/?style[^>]*>/g, ""), OWN);
  eq([displayOf(ownRules, full, {}), displayOf(ownRules, safe, {}), displayOf(ownRules, full, { "data-ab-hide-amounts": "" }), displayOf(ownRules, safe, { "data-ab-hide-amounts": "" })], ["inline", "none", "none", "inline"], "훑기: 제목 가리기 style 만으로 정한 보임(끔: 원래·켬: 가린 제목)");
  eq(displayOf(ownRules.concat(hostile), safe, { "data-ab-hide-amounts": "" }), "none", "훑기: 더 센 숨기기 규칙이 있으면 가리기 켬에도 가린 제목이 숨는 것을 계산이 보여 줌(그래서 3)이 그런 규칙을 잡는다)");
  const runtime = runtimeNames(["el.classList.add('is-new', \"is-open\");var toast = document.createElement('section');toast.className = 'a b';document.querySelector('.v8-tx').className += ' rowCompact';document.documentElement.className = 'dark';y.setAttribute(\"data-x\",1);b.setAttribute('class', 'theme');z.classList.toggle(`skip`);r.classList.add('ab-tone-' + tone)"]);
  eq([[...runtime.classes].sort(), [...runtime.attrs], [...runtime.prefixes]], [["dark", "is-new", "is-open", "rowCompact", "theme"], ["data-x", "class"], ["ab-tone-"]], "훑기: 스크립트가 붙이는 class·속성 모으기(createElement 로 새로 만든 요소의 className 대입만 빼고, 이미 있는 요소·뿌리 대입·앞부분 + 값은 셈)");
  ok(TAG_PICK.test("q('.v8-tx-main span')") && TAG_PICK.test('q(".v8-tx-main b > span")') && !TAG_PICK.test('q(".v8-tx-main b")') && !TAG_PICK.test('".v8-tx-main .abTitleFull"'), "훑기: 요소 이름으로 고르는 스크립트 글 판정");
  // Codex 재검토(검사) — 사슬 읽기: raw text 끝, template, 저절로 닫히는 p·li.
  const wrap = (before) => `<html><body><main id="m">${before}<article class="v8-tx" id="tx-z"><details class="v8-editWrap"><summary class="v8-tx-main"><div><b><bdi class="abTitleFull">t</bdi></b></div></summary></details></article></main></body></html>`;
  const chainOf = (doc) => { const at = doc.indexOf('<bdi class="abTitleFull">'); const got = chainAt(doc, at); return got ? got.map((el) => el.tag + (el.id ? `#${el.id}` : "")) : null; };
  const base = ["html", "body", "main#m", "article#tx-z", "details", "summary", "div", "b", "bdi"];
  eq(chainOf(wrap('<script>const demo="</scripted></main>"</script>')), base, "훑기: ‘</scripted>’ 는 script 의 끝이 아님(문자열 안 </main> 이 main 을 닫지 않음)");
  eq(chainOf(wrap('<SCRIPT>x="</main>"</SCRIPT >')), base, "훑기: 대문자 raw text 와 ‘</SCRIPT >’ 끝(대소문자 가리지 않음)");
  eq(chainOf(wrap('<textarea></main></textarea>')), base, "훑기: raw text(textarea) 안의 닫는 태그는 사슬을 바꾸지 않음");
  eq(chainOf(wrap('<p class="trap">')), base, "훑기: article 이 열린 p 를 닫음(브라우저와 같게)");
  eq(chainOf(`<html><body><main id="m"><section id="feed"><template></section></template><article class="v8-tx" id="tx-z"><details><summary class="v8-tx-main"><div><b><bdi class="abTitleFull">t</bdi></b></div></summary></details></article></section></main></body></html>`), ["html", "body", "main#m", "section#feed", "article#tx-z", "details", "summary", "div", "b", "bdi"], "훑기: template 안의 닫는 태그는 바깥 section 을 닫지 않음");
  eq(chainOf('<html><body><template><template></template><bdi class="abTitleFull">t</bdi></template></body></html>'), null, "훑기: template 안의 제목은 사슬이 없음(보이지 않는 글)");
  eq(chainOf('<html><body><ul><li>a<li><span><bdi class="abTitleFull">t</bdi></span></ul></body></html>'), ["html", "body", "ul", "li", "span", "bdi"], "훑기: 새 li 가 열린 li 를 닫음");
  eq(chainOf(wrap('<svg viewBox="0 0 1 1"><path d="M0 0"/><g></g></svg><!-- </main> --><i title="a>b">x</i>')), base, "훑기: 닫힌 svg·주석·따옴표 안 > 는 사슬을 바꾸지 않음");
  // CSS 중첩의 & 둘 = 부모 목록 전체.
  eq(hazards(parseRules(".v8-tx-main,div{& > & > b > bdi{font-size:12px}}", "t"), full, loose), ["t ‘:is(.v8-tx-main,div) > :is(.v8-tx-main,div) > b > bdi’ {font-size}"], "훑기: 중첩 선택자의 & 마다 부모 목록 전체(summary.v8-tx-main > div > b > bdi 를 고름)");
  // 모양 칸의 줄 높이.
  eq(hazards(parseRules("bdi{line-height:52px}", "t"), full, loose), ["t ‘bdi’ {line-height}"], "훑기: 줄 높이를 바꾸는 규칙도 잡음");
  // 스크립트: data-src 는 src 가 아님, 같은 문장의 다시 고르기·자리 고르기, textContent 읽기.
  const tags = scriptTags('<script data-src="marker">q(".v8-tx-main b span")</script><script src="/assets/a.js"></script><script type="application/ld+json">{}</script><script>var s = "</scripted>";</script>');
  eq(tags.map((t) => [t.src, t.text.length > 0]), [[null, true], ["/assets/a.js", false], [null, true], [null, true]], "훑기: script 태그 — data-src 는 인라인, src 만 바깥 파일, ‘</scripted>’ 는 끝이 아님");
  eq(["q('.v8-tx-main b').querySelector('span')", "row.querySelector('.v8-tx-main b').children[0]", "row.querySelector(\".v8-tx-main b\").firstElementChild.textContent", "q('.v8-tx-main span.v8-tx-meta')", "q('.v8-tx-main b').appendChild(em)"].map((text) => tagPicks(text).length > 0), [true, true, true, false, false], "훑기: 요소 이름·자리로 다시 고르기는 잡고, 날짜·분류 줄 고르기와 b 에 붙이기는 잡지 않음");
  eq(["var t = row.querySelector('.v8-tx-main b').textContent;", "var m = x.querySelector('.v8-tx-main'); var h = ((m||x).textContent||'');", KNOWN_TITLE_TEXT_READ, "var d = row.querySelector('.v8-tx-main .v8-tx-meta').textContent;", "var m = x.querySelector('.v8-tx-main'); var h = m.innerText;"].map((text) => unknownTitleReads(text).length > 0), [true, true, false, false, false], "훑기: .v8-tx-main 의 textContent 읽기는 잡고, 알려진 빠른 검색 한 곳·날짜 줄·innerText 는 잡지 않음");
  // 특이도의 :nth-child(… of S)·엄격 판정의 :not().
  eq(specificity("bdi:nth-child(1 of #no,bdi)"), [1, 1, 1], "훑기: :nth-child(… of S) 의 특이도 = 가짜 class 하나 + S 의 가장 센 것");
  eq([displayOf(parseRules("bdi:nth-child(1 of #no,bdi){display:none}.abTitleFull.abTitleFull{display:inline}", "t"), full, {}), displayOf(parseRules("bdi:not(bdi){display:none}", "t"), full, {})], ["none", "inline"], "훑기: display 계산 — of 목록의 특이도, :not() 인자 판정");
}

if (failures.length) {
  console.log(`FAIL: V22.9.161 금액 낱말 제목의 홈 줄 표시 — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.161 금액 낱말 제목의 홈 줄 표시 — 두 벌 제목 bdi(홈·거래내역·카톡 카드), 제목 가리기 style(안전장치·가리기 켬 — 끔/켬에 한 벌만 보임), 서버 조상 사슬에서 두 벌 제목을 고르는 다른 규칙 없음(대조군 span = 잡힘), 스크립트(1년 캐시·인라인)에 bdi·요소 이름 고르기 없음 (${checks} checks)`);
