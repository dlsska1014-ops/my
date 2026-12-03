// V22.8.87 — 통합 작업지시서 M1(하단 독·탭 통합, 상단바 정리) 검사.
//
// M1 의 통과 조건은 "390px 에서 겹친 조작 요소 0개, 탭 영역 44px 미만 0건"이다.
// 겹침은 결국 브라우저가 재야 하는 값이라 여기서 픽셀을 재지는 못한다. 대신 겹침이
// 생기는 원인을 없앴는지를 확인한다 — 모바일에 떠 있는 고정 조작 레이어가 없을 것,
// 하단 탭이 다섯 칸을 넘지 않을 것, 본문이 탭 높이만큼 바닥을 비워 둘 것.
// 실기기 확인은 RELEASE-CHECKLIST.md 와 KNOWN-ISSUES.md 로 넘긴다(작업지시서 11장).

import { readFileSync } from "node:fs";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
function ok(value, label) {
  if (!value) throw new Error(`FAIL: ${label}`);
  checks += 1;
}
function eq(actual, expected, label) {
  if (actual !== expected) throw new Error(`FAIL: ${label} (expected ${expected}, got ${actual})`);
  checks += 1;
}

// ── 작은 cascade 계산기(V22.9.154 Codex 처음 검토 P2) ──────────────────────────────────────────────
// 10절은 예전에 ‘숨기는 규칙 글이 있다’ 만 봤다 — 뒤쪽 CSS 가 데스크톱에서 아래 탭을 다시 보이게 해도 통과했다. 그래서 사용자 화면이 받는 CSS(문서 순서의
// 연결 자산·화면 안 style)에서 아래 탭(nav.abNavBottom)의 display 최종값을 폭마다 계산한다. 브라우저 없이 돌아야 해서 이 화면들이 쓰는 문법만 다룬다:
// 아래 탭에 닿을 수 있는 규칙이 다루지 못하는 문법(@supports·@container·@layer 안, :hover 같은 상태, 형제 결합자, 모르는 미디어 조건)에 있으면 추측하지 않고
// 실패한다(그때는 이 계산기에 그 문법을 더한다).
const CSS_BLOCK_AT_RULES = new Set(["media", "supports", "container", "layer", "scope", "starting-style", "document"]);
class CascadeUnsupported extends Error {}

function stripCssComments(css) {
  let out = "";
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== ch) j += css[j] === "\\" ? 2 : 1;
      out += css.slice(i, j + 1);
      i = j;
    } else if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 1;
    } else out += ch;
  }
  return out;
}

// 괄호·대괄호·따옴표 밖에서 stop 글자 중 하나가 나오는 자리.
function scanCssUntil(text, from, stops) {
  let depth = 0;
  for (let i = from; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") { let j = i + 1; while (j < text.length && text[j] !== ch) j += text[j] === "\\" ? 2 : 1; i = j; continue; }
    if (depth === 0 && stops.includes(ch)) return i;
    if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth -= 1;
  }
  return text.length;
}

// 짝 맞는 } 자리(open 은 { 자리).
function matchingCssBrace(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") { let j = i + 1; while (j < text.length && text[j] !== ch) j += text[j] === "\\" ? 2 : 1; i = j; continue; }
    if (ch === "{") depth += 1;
    else if (ch === "}") { depth -= 1; if (depth === 0) return i; }
  }
  throw new CascadeUnsupported("닫히지 않은 { 가 있다");
}

// 규칙 목록: { selector, decls, context: [{ name, prelude }], lateDecls }. 규칙 차례는 목록 차례다.
// V22.9.154 재검토(새로 찾음): 중첩 규칙(`body { & .abNavBottom {…} }`)을 펼친다. 예전에는 바깥 선택자(body)가 탭에 직접 맞지 않으면 안의 규칙을 통째로
// 건너뛰어, 넓은 폭에서 탭을 다시 보이게 하는 중첩 규칙이 있어도 ‘숨는다’ 로 계산했다. 이제 안의 선택자를 CSS 중첩 규칙대로 `:is(바깥) …` 로 이어
// 붙여(& 는 :is(바깥) 자리, & 가 없으면 바깥의 자손 — 맨 앞 결합자는 그대로) 한 규칙씩 목록에 넣는다. 안의 @media 는 문맥으로, 안에 바로 적힌 선언은 바깥
// 선택자의 것으로 둔다. 중첩 규칙 뒤에 다시 적힌 선언은 브라우저 판마다 순서 해석이 달라(예전: 바깥 규칙으로 올림, 지금: 그 자리의 &{…}) lateDecls 로 표시하고,
// 그 선언이 탭에 닿으면 계산기가 멈춘다(닫힌 쪽).
function composeNestedSelectorV229154(prelude, parent) {
  const parents = splitCssList(parent);
  if (!parents.length) throw new CascadeUnsupported(`중첩 규칙의 바깥 선택자가 없다: ${prelude}`);
  const host = `:is(${parents.join(", ")})`;
  return splitCssList(prelude).map((sel) => {
    const s = sel.trim();
    if (!s) throw new CascadeUnsupported(`빈 중첩 선택자: ${prelude}`);
    if (/["'\\]/.test(s)) throw new CascadeUnsupported(`따옴표·역슬래시가 든 중첩 선택자는 다루지 않는다: ${s}`);
    return s.includes("&") ? s.replace(/&/g, host) : `${host} ${s}`;
  }).join(", ");
}

function parseNestedStyleBody(body, selector, context, out) {
  let i = 0;
  let afterNested = false;
  let pending = "";
  const flush = () => {
    if (pending.trim()) out.push({ selector, decls: pending, context, lateDecls: afterNested });
    pending = "";
  };
  while (i < body.length) {
    const stop = scanCssUntil(body, i, [";", "{"]);
    if (stop >= body.length || body[stop] === ";") { pending += body.slice(i, Math.min(stop + 1, body.length)); i = stop + 1; continue; }
    const prelude = body.slice(i, stop).trim();
    const close = matchingCssBrace(body, stop);
    const inner = body.slice(stop + 1, close);
    flush();
    afterNested = true;
    if (prelude.startsWith("@")) {
      const name = ((/^@([a-zA-Z-]+)/.exec(prelude) || [])[1] || "").toLowerCase();
      if (!CSS_BLOCK_AT_RULES.has(name)) throw new CascadeUnsupported(`중첩 규칙 안의 @${name} 은 다루지 않는다`);
      parseNestedStyleBody(inner, selector, [...context, { name, prelude: prelude.slice(1 + name.length).trim() }], out);
    } else {
      parseNestedStyleBody(inner, composeNestedSelectorV229154(prelude, selector), context, out);
    }
    i = close + 1;
  }
  flush();
}

function parseCssRules(text, context = [], out = []) {
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /\s|;/.test(text[i])) i += 1;
    if (i >= text.length) break;
    if (text[i] === "@") {
      const nameMatch = /^@([a-zA-Z-]+)/.exec(text.slice(i, i + 64));
      const name = (nameMatch?.[1] || "").toLowerCase();
      const stop = scanCssUntil(text, i, [";", "{"]);
      const prelude = text.slice(i + 1 + name.length, stop).trim();
      if (stop >= text.length || text[stop] === ";") { if (name === "import") throw new CascadeUnsupported("@import 는 다루지 않는다"); i = stop + 1; continue; }
      const close = matchingCssBrace(text, stop);
      if (CSS_BLOCK_AT_RULES.has(name)) parseCssRules(text.slice(stop + 1, close), [...context, { name, prelude }], out);
      i = close + 1;
      continue;
    }
    const open = scanCssUntil(text, i, ["{"]);
    if (open >= text.length) break;
    const close = matchingCssBrace(text, open);
    const body = text.slice(open + 1, close);
    const selector = text.slice(i, open).trim();
    if (scanCssUntil(body, 0, ["{"]) < body.length) parseNestedStyleBody(body, selector, context, out);
    else out.push({ selector, decls: body, context, lateDecls: false });
    i = close + 1;
  }
  return out;
}

function cssDeclarations(body) {
  const list = [];
  let i = 0;
  while (i < body.length) {
    const end = scanCssUntil(body, i, [";"]);
    const part = body.slice(i, end).trim();
    const colon = part.indexOf(":");
    if (colon > 0) {
      const value = part.slice(colon + 1).trim();
      const important = /!\s*important\s*$/i.test(value);
      list.push({ prop: part.slice(0, colon).trim().toLowerCase(), value: value.replace(/!\s*important\s*$/i, "").trim(), important });
    }
    i = end + 1;
  }
  return list;
}

function splitCssList(text) {
  const parts = [];
  let i = 0;
  while (i <= text.length) {
    const end = scanCssUntil(text, i, [","]);
    parts.push(text.slice(i, end).trim());
    i = end + 1;
  }
  return parts.filter(Boolean);
}

// 선택자 하나 → { compounds: [[simple...]], combinators: [" ", ">", ...] }. simple: { kind, value, args }.
function parseCssSelector(selector) {
  const compounds = [[]];
  const combinators = [];
  let i = 0;
  const s = selector.trim();
  const pushCombinator = (c) => { if (compounds[compounds.length - 1].length) { combinators.push(c); compounds.push([]); } else if (c !== " ") combinators[combinators.length - 1] = c; };
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { while (i < s.length && /\s/.test(s[i])) i += 1; if (i < s.length && !/[>+~]/.test(s[i])) pushCombinator(" "); continue; }
    if (ch === ">" || ch === "+" || ch === "~") { pushCombinator(ch); i += 1; while (i < s.length && /\s/.test(s[i])) i += 1; continue; }
    const current = compounds[compounds.length - 1];
    if (ch === "*") { current.push({ kind: "type", value: "*" }); i += 1; continue; }
    if (ch === "." || ch === "#") { const m = /^[.#](-?[_a-zA-Z -￿][-_a-zA-Z0-9 -￿\\]*)/.exec(s.slice(i)); if (!m) throw new CascadeUnsupported(`선택자를 읽지 못했다: ${selector}`); current.push({ kind: ch === "." ? "class" : "id", value: m[1] }); i += m[0].length; continue; }
    if (ch === "[") { const end = scanCssUntil(s, i + 1, ["]"]); current.push({ kind: "attr", value: s.slice(i + 1, end).trim() }); i = end + 1; continue; }
    if (ch === ":") {
      const element = s[i + 1] === ":";
      const m = /^::?([-a-zA-Z]+)/.exec(s.slice(i));
      if (!m) throw new CascadeUnsupported(`선택자를 읽지 못했다: ${selector}`);
      let j = i + m[0].length;
      let args = null;
      if (s[j] === "(") { const end = scanCssUntil(s, j + 1, [")"]); args = s.slice(j + 1, end); j = end + 1; }
      const name = m[1].toLowerCase();
      current.push({ kind: element || ["before", "after", "first-line", "first-letter"].includes(name) ? "pseudo-element" : "pseudo", value: name, args });
      i = j;
      continue;
    }
    const m = /^[a-zA-Z][-a-zA-Z0-9]*/.exec(s.slice(i));
    if (!m) throw new CascadeUnsupported(`선택자를 읽지 못했다: ${selector}`);
    current.push({ kind: "type", value: m[0].toLowerCase() });
    i += m[0].length;
  }
  return { compounds, combinators };
}

const triAnd = (a, b) => (a === "no" || b === "no" ? "no" : a === "unknown" || b === "unknown" ? "unknown" : "yes");

// chain[ei] 가 이 조각에 맞는지. :is()·:not() 안의 복합 선택자는 그 자리에서 조상 사슬로 다시 맞춘다.
function matchCssCompound(compound, chain, ei) {
  const el = chain[ei];
  let result = "yes";
  for (const simple of compound) {
    let r;
    if (simple.kind === "type") r = simple.value === "*" || simple.value === el.tag ? "yes" : "no";
    else if (simple.kind === "class") r = el.classes.has(simple.value) ? "yes" : "no";
    else if (simple.kind === "id") r = el.id === simple.value ? "yes" : "no";
    else if (simple.kind === "pseudo-element") r = "no";
    else if (simple.kind === "attr") {
      const m = /^([-\w]+)(?:\s*(=|~=)\s*["']?([^"'\]]*)["']?)?$/.exec(simple.value);
      if (!m) r = "unknown";
      else if (!el.attrs.has(m[1].toLowerCase())) r = "no";
      else if (!m[2]) r = "yes";
      else r = (m[2] === "=" ? el.attrs.get(m[1].toLowerCase()) === m[3] : el.attrs.get(m[1].toLowerCase()).split(/\s+/).includes(m[3])) ? "yes" : "no";
    } else if (simple.value === "root") r = el.tag === "html" ? "yes" : "no";
    else if (["not", "is", "where", "matches"].includes(simple.value) && simple.args !== null) {
      const inner = splitCssList(simple.args).map((sel) => matchCssSelector(parseCssSelector(sel), chain.slice(ei)));
      const any = inner.includes("yes") ? "yes" : inner.includes("unknown") ? "unknown" : "no";
      r = simple.value === "not" ? (any === "yes" ? "no" : any === "no" ? "yes" : "unknown") : any;
    } else r = "unknown";
    result = triAnd(result, r);
    if (result === "no") return "no";
  }
  return result;
}

// chain[0] = 대상, chain[1] = 부모, … (html 까지).
function matchCssSelector(parsed, chain) {
  const { compounds, combinators } = parsed;
  if (combinators.some((c) => c === "+" || c === "~")) return matchCssCompound(compounds[compounds.length - 1], chain, 0) === "no" ? "no" : "unknown";
  const from = (ci, ei) => {
    const here = matchCssCompound(compounds[ci], chain, ei);
    if (here === "no" || ci === 0) return here;
    let rest = "no";
    if (combinators[ci - 1] === ">") rest = ei + 1 < chain.length ? from(ci - 1, ei + 1) : "no";
    else for (let k = ei + 1; k < chain.length; k += 1) { const r = from(ci - 1, k); if (r === "yes") { rest = "yes"; break; } if (r === "unknown") rest = "unknown"; }
    return triAnd(here, rest);
  };
  return from(compounds.length - 1, 0);
}

function cssSpecificity(parsed) {
  let a = 0; let b = 0; let c = 0;
  for (const compound of parsed.compounds) for (const simple of compound) {
    if (simple.kind === "id") a += 1;
    else if (simple.kind === "class" || simple.kind === "attr") b += 1;
    else if (simple.kind === "type") c += simple.value === "*" ? 0 : 1;
    else if (simple.kind === "pseudo-element") c += 1;
    else if (simple.value === "where") continue;
    else if (["not", "is", "matches"].includes(simple.value) && simple.args !== null) {
      const best = splitCssList(simple.args).map((sel) => cssSpecificity(parseCssSelector(sel))).sort((x, y) => y[0] - x[0] || y[1] - x[1] || y[2] - x[2])[0] || [0, 0, 0];
      a += best[0]; b += best[1]; c += best[2];
    } else b += 1;
  }
  return [a, b, c];
}

// 미디어 조건 하나를 화면 크기(viewport)로 계산한다: true · false · null(모름).
function evalMediaQueryList(prelude, vp) {
  const results = splitCssList(prelude.toLowerCase()).map((query) => {
    let q = query.trim();
    let negate = false;
    if (/^not\s/.test(q)) { negate = true; q = q.slice(4).trim(); }
    q = q.replace(/^only\s+/, "");
    if (/\bor\b/.test(q)) return null;
    let value = true;
    for (const raw of q.split(/\s+and\s+/)) {
      const part = raw.trim();
      let r;
      if (part === "all" || part === "screen") r = true;
      else if (part === "print" || part === "speech") r = false;
      else {
        const m = /^\(\s*([-a-z]+)\s*(?::\s*([^)]+?))?\s*\)$/.exec(part);
        if (!m) return null;
        const [, feature, v = ""] = m;
        const px = (text) => { const n = /^([\d.]+)(px|em|rem)$/.exec(text.trim()); return n ? Number(n[1]) * (n[2] === "px" ? 1 : 16) : NaN; };
        if (feature === "min-width" || feature === "max-width" || feature === "min-height" || feature === "max-height") {
          const limit = px(v);
          if (!Number.isFinite(limit)) return null;
          const actual = feature.endsWith("width") ? vp.width : vp.height;
          r = feature.startsWith("min") ? actual >= limit : actual <= limit;
        } else if (feature === "prefers-reduced-motion") r = v.trim() === "no-preference";
        else if (feature === "prefers-color-scheme") r = v.trim() === "light";
        else if (feature === "forced-colors") r = v.trim() === "none";
        else if (feature === "prefers-contrast") r = v.trim() === "no-preference";
        else if (feature === "hover" || feature === "any-hover") r = v.trim() === vp.hover;
        else if (feature === "pointer" || feature === "any-pointer") r = v.trim() === vp.pointer;
        else if (feature === "orientation") r = v.trim() === (vp.height >= vp.width ? "portrait" : "landscape");
        else return null;
      }
      value = value && r;
    }
    return negate ? !value : value;
  });
  return results.includes(true) ? true : results.includes(null) ? null : false;
}

function elementFromStartTag(tag, attrText) {
  const attrs = new Map();
  for (const m of String(attrText || "").matchAll(/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attrs.set(m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? "");
  return { tag, id: attrs.get("id") || "", classes: new Set(String(attrs.get("class") || "").split(/\s+/).filter(Boolean)), attrs };
}

// 대상 시작 태그(at 자리)의 조상 사슬 — 대상, 부모, …, html. 빈 요소·raw 글(script·style)·p 의 암묵적 닫힘만 다룬다.
function ancestorChainAt(html, at) {
  const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
  const RAW = new Set(["script", "style", "textarea", "title"]);
  const CLOSES_P = new Set(["address", "article", "aside", "blockquote", "details", "div", "dl", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "main", "menu", "nav", "ol", "p", "pre", "section", "table", "ul"]);
  const stack = [];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/gi;
  let target = null;
  let m;
  while ((m = re.exec(html))) {
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1] === "/") { const pos = stack.map((e) => e.tag).lastIndexOf(tag); if (pos >= 0) stack.length = pos; continue; }
    if (CLOSES_P.has(tag) && stack.length && stack[stack.length - 1].tag === "p") stack.pop();
    const el = elementFromStartTag(tag, m[3]);
    if (m.index === at) { target = el; break; }
    if (VOID.has(tag) || m[4] === "/") continue;
    stack.push(el);
    if (RAW.has(tag)) { const close = html.toLowerCase().indexOf(`</${tag}`, re.lastIndex); re.lastIndex = close < 0 ? html.length : close; }
  }
  if (!target) throw new CascadeUnsupported("대상 태그를 찾지 못했다");
  const chain = [target, ...stack.slice().reverse()];
  if (chain[chain.length - 1]?.tag !== "html" || !chain.some((e) => e.tag === "body")) throw new CascadeUnsupported(`조상 사슬이 html·body 로 끝나지 않는다 (${chain.map((e) => e.tag).join("<")})`);
  return chain;
}

// sheets: 문서 차례의 CSS 글 목록. 대상의 display 최종값과 이긴 선언을 돌려준다.
function computedDisplay(sheets, chain, vp) {
  const el = chain[0];
  const candidates = [];
  let order = 0;
  if (el.attrs.has("hidden")) candidates.push({ value: "none", important: false, specificity: [-1, -1, -1], order: -1, origin: "UA [hidden]" });
  sheets.forEach((sheet, sheetIndex) => {
    for (const rule of parseCssRules(stripCssComments(sheet))) {
      order += 1;
      const displayDecls = cssDeclarations(rule.decls).filter((d) => d.prop === "display");
      if (!displayDecls.length) continue;
      for (const selector of splitCssList(rule.selector)) {
        const parsed = parseCssSelector(selector);
        const hit = matchCssSelector(parsed, chain);
        if (hit === "no") continue;
        if (rule.lateDecls) throw new CascadeUnsupported(`중첩 규칙 뒤에 적힌 display 가 대상에 닿을 수 있다(순서 해석이 브라우저 판마다 다르다): ${selector}`);
        if (hit === "unknown") throw new CascadeUnsupported(`대상에 닿는지 모르는 선택자: ${selector} (sheet ${sheetIndex})`);
        let applies = true;
        for (const ctx of rule.context) {
          if (ctx.name === "starting-style") { applies = false; break; }
          if (ctx.name !== "media") throw new CascadeUnsupported(`@${ctx.name} 안의 규칙이 대상에 닿는다: ${selector}`);
          const r = evalMediaQueryList(ctx.prelude, vp);
          if (r === null) throw new CascadeUnsupported(`모르는 미디어 조건: @media ${ctx.prelude} (${selector})`);
          if (!r) { applies = false; break; }
        }
        if (!applies) continue;
        for (const decl of displayDecls) candidates.push({ value: decl.value, important: decl.important, specificity: cssSpecificity(parsed), order, origin: `sheet ${sheetIndex} ${rule.context.map((c) => `@${c.name} ${c.prelude}`).join(" ")} ${selector}` });
      }
    }
  });
  const inline = cssDeclarations(el.attrs.get("style") || "").filter((d) => d.prop === "display");
  for (const decl of inline) candidates.push({ value: decl.value, important: decl.important, specificity: [1e6, 0, 0], order: 1e9, origin: "style 속성" });
  candidates.sort((x, y) => (x.important !== y.important ? (x.important ? 1 : -1)
    : x.specificity[0] - y.specificity[0] || x.specificity[1] - y.specificity[1] || x.specificity[2] - y.specificity[2] || x.order - y.order));
  const winner = candidates[candidates.length - 1];
  return { value: winner ? winner.value : "(기본값)", winner, candidates: candidates.length };
}

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const fixture = await createV2265QaFixture();

try {
  const month = "2026-07";
  const householdId = "house-home";
  const get = async (path, cookie = fixture.cookie) => {
    const headers = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" };
    if (cookie) headers.cookie = cookie;
    const response = await app.fetch(new Request(`https://malhaebook.com${path}`, { headers }), fixture.env, {});
    return { response, text: await response.text() };
  };

  const home = await get(`/app?month=${month}&household_id=${householdId}`);
  eq(home.response.status, 200, "홈이 렌더된다");
  const bottomNav = (home.text.match(/<nav class="abNavBottom"[\s\S]*?<\/nav>/) || [""])[0];
  ok(bottomNav.length > 0, "하단 탭이 렌더된다");

  // 1. 다섯 칸 유지, 가운데가 기록(＋).
  const tabs = [...bottomNav.matchAll(/<a data-key="([^"]+)"/g)].map((match) => match[1]);
  eq(tabs.length, 5, `하단 탭은 다섯 칸이다 (${tabs.join(", ")})`);
  eq(tabs.join(","), "home,records,quick,stats,budgets", "가운데가 기록 자리다");
  ok(bottomNav.includes('class="abNavQuick"'), "가운데 칸이 기록 버튼 표시를 갖는다");
  ok(bottomNav.includes("data-ab-quick-open"), "가운데 칸이 빠른 입력 경로에 연결된다");

  // 2. ＋ 는 어느 화면에서도 "현재 위치"가 아니다. 파란 원과 현재 탭 표시가 겹쳐 읽히면
  //    지금 어디에 있는지 알 수 없다.
  const quickAnchor = (bottomNav.match(/<a data-key="quick"[^>]*>/) || [""])[0];
  eq(/aria-current/.test(quickAnchor), false, "기록 버튼은 현재 위치로 표시되지 않는다");
  ok(/aria-label="빠른 입력"/.test(quickAnchor), "기록 버튼에 이름이 있다");

  // 3. JS 가 없어도 도달해야 한다. 지시서가 적은 /quick 은 이 앱에 없는 주소라,
  //    이미 동작하는 입력 앵커로 보낸다 — 그 앵커가 실제로 존재하는지 확인한다.
  const quickHref = (bottomNav.match(/data-key="quick"[^>]*href="([^"]+)"/) || [])[1] || "";
  ok(quickHref.includes("#add"), `기록 버튼이 입력 자리를 가리킨다 (${quickHref})`);
  ok(home.text.includes('<section id="add"'), "그 앵커가 홈에 실제로 있다");
  const fallback = await get(quickHref.replaceAll("&amp;", "&").replace(/#.*$/, ""));
  eq(fallback.response.status, 200, "링크만 따라가도 화면이 열린다");
  ok(fallback.text.includes('id="smartInput"'), "그 화면에 입력칸이 있다");

  // 4. 정산은 탭에서 내려왔을 뿐 사라지지 않았다. 주소도 그대로다.
  eq(bottomNav.includes('data-key="settlement"'), false, "정산이 탭 자리를 비웠다");
  const analysis = await get(`/my/analysis?month=${month}&household_id=${householdId}`);
  eq(analysis.response.status, 200, "통계 화면이 열린다");
  ok(/href="\/settlement-summary\?[^"]*"/.test(analysis.text), "통계 화면 머리말에 정산 진입점이 있다");
  ok(home.text.includes('href="/settlement-summary?'), "전체 메뉴 서랍에도 정산이 남아 있다");
  const settlement = await get(`/settlement-summary?month=${month}&household_id=${householdId}`);
  eq(settlement.response.status, 200, "/settlement-summary 주소가 그대로 살아 있다");

  // 5. 상단바 정리. "작업" 버튼이 사라지고 전체 메뉴만 남는다.
  const topBar = (home.text.match(/<div class="abNavMobileTop">[\s\S]*?<\/div>/) || [""])[0];
  ok(topBar.length > 0, "모바일 상단바가 렌더된다");
  const topButtons = [...topBar.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((match) => match[1].replace(/<[^>]*>/g, "").trim());
  eq(topButtons.join(","), "전체 메뉴", `상단바 버튼은 전체 메뉴 하나다 (${topButtons.join(", ") || "없음"})`);
  eq(home.text.includes("<span>작업</span>"), false, "작업 버튼이 사라졌다");

  // 6. 겹침의 원인 제거. 모바일에서 떠 있는 조작 레이어가 없어야 한다.
  const shell = await get("/assets/accountbook-shell-v229136.css", "");
  eq(shell.response.status, 200, "셸이 서빙된다");
  ok(shell.text.includes("body.abV22812Shell .abGlobalActions{display:none!important}"), "모바일에서 떠 있는 조작 묶음이 없다");
  ok(shell.text.includes("body.abV22812Shell .abNavDrawerActions"), "그 조작들이 전체 메뉴 서랍 안에 자리를 갖는다");

  // 7. 탭 영역과 안전 영역. 44px 미만이 나오지 않도록 규칙으로 못박는다.
  ok(shell.text.includes("body.abV22812Shell .abNavBottom a{gap:3px!important;min-height:44px!important}"), "탭 다섯 칸이 최소 44px 를 갖는다");
  ok(/\.abNavBottom\{height:calc\(64px \+ var\(--abSafeBottom\)\)!important;padding-bottom:var\(--abSafeBottom\)!important/.test(source), "탭 바가 하단 안전 영역을 반영한다");
  ok(source.includes("padding-bottom:96px"), "본문이 탭 높이만큼 바닥을 비운다");

  // 8. 가운데 원의 규격. 원만 누를 수 있게 하면 44px 규칙을 지키고도 누르기 어려워지므로,
  //    원은 52px 이되 탭 영역은 칸 전체가 받아야 한다.
  const quickRule = (shell.text.match(/body\.abV22812Shell \.abNavBottom a\.abNavQuick i\{[^}]*\}/) || [""])[0];
  ok(quickRule.includes("width:52px!important") && quickRule.includes("height:52px!important"), "가운데 원이 52×52 이다");
  ok(quickRule.includes("margin-top:-14px"), "가운데 원이 탭 바 위로 올라온다");
  ok(quickRule.includes("var(--ab12-action,#1d4ed8)"), "가운데 원이 대비가 확보된 동작색을 쓴다");
  ok(quickRule.includes("var(--ab12-r-lg,16px)"), "가운데 원이 모서리 토큰을 쓴다");
  eq(shell.text.includes("body.abV22812Shell .abNavBottom a.abNavQuick{justify-content:flex-start}"), true, "가운데 칸도 칸 전체가 탭 영역이다");

  // 9. 아이콘. 모르는 이름은 집 모양으로 돌아가므로, ＋ 가 진짜 ＋ 인지 본다.
  // V22.9.85 T-10: 메뉴 아이콘은 생성 파일(src/modules/assets/icon-paths.js, Lucide plus)의 path 표를 내비 자산이 인자로 받는다.
  ok(source.includes('  plus: "M5 12h14m-7-7v14",'), "＋ 아이콘이 아이콘표에 있다");
  const nav = await get("/assets/accountbook-nav-v22987.js", "");
  eq(nav.response.status, 200, "내비 자산이 서빙된다");
  ok(nav.text.includes('"plus":"M5 12h14m-7-7v14"'), "배포되는 자산에도 ＋ 아이콘이 담긴다");

  // 10. 데스크톱은 건드리지 않았다. 하단 탭은 900px 이상에서 숨고, 독은 그대로다.
  // V22.9.154: 예전에는 관리자·운영 화면의 인라인 내비 스타일에 있던 ‘.abNavBottom{display:none!important}’ 를 찾았다. 관리 화면은 이제 아래 탭을 그리지 않으므로
  // (관리 틀) 사용자 화면이 받는 셸의 기본 규칙을 본다 — 셸은 아래 탭을 기본으로 숨기고 좁은 폭에서만 보인다.
  ok(shell.text.includes("body.abV22812Shell .abNavMobileTop,body.abV22812Shell .abNavBottom{display:none}"), "데스크톱에서는 하단 탭이 숨는다(셸 기본값)");
  // V22.9.154 Codex 처음 검토 P2: 규칙 글이 있는지만 보면 뒤쪽 CSS 가 넓은 폭에서 탭을 다시 보이게 해도 통과한다. 화면이 받는 CSS 전부(문서 차례)로
  // 아래 탭의 display 최종값을 좁은 폭(390)·넓은 폭(1440)에서 각각 계산한다(위 작은 cascade 계산기 — 다루지 못하는 문법이면 멈춘다).
  const NARROW = { width: 390, height: 844, hover: "none", pointer: "coarse" };
  const WIDE = { width: 1440, height: 900, hover: "hover", pointer: "fine" };
  // V22.9.154 재검토(새로 찾음): 링크의 속성 순서와 상관없이 읽는다(예전 식은 rel 이 href 앞일 때만 모아, href 가 앞인 정상 스타일시트를 빠뜨렸다).
  // media 속성이 있으면 그 조건의 @media 로 감싸 계산한다(alternate·disabled 는 기본으로 쓰지 않는 시트라 뺀다).
  const sheetsOf = async (html) => {
    const sheets = [];
    const withMedia = (text, attrs) => { const media = String(attrs.get("media") || "").trim(); return media && media.toLowerCase() !== "all" ? `@media ${media}{${text}}` : text; };
    for (const m of html.matchAll(/<link\b([^>]*)>|<style\b([^>]*)>([\s\S]*?)<\/style>/gi)) {
      if (m[1] === undefined) { sheets.push(withMedia(m[3], elementFromStartTag("style", m[2]).attrs)); continue; }
      const attrs = elementFromStartTag("link", m[1]).attrs;
      const rel = String(attrs.get("rel") || "").toLowerCase().split(/\s+/);
      if (!rel.includes("stylesheet") || rel.includes("alternate") || attrs.has("disabled")) continue;
      const href = String(attrs.get("href") || "");
      ok(href.length > 0, `스타일시트 링크에 주소가 있다 (${m[0].slice(0, 80)})`);
      const asset = await get(href.replaceAll("&amp;", "&"), "");
      eq(asset.response.status, 200, `${href} 이 서빙된다`);
      sheets.push(withMedia(asset.text, attrs));
    }
    return sheets;
  };
  let homeSheets = null;
  let homeChain = null;
  for (const route of [`/app?month=${month}&household_id=${householdId}`, `/my/analysis?month=${month}&household_id=${householdId}`, `/budgets?month=${month}&household_id=${householdId}`]) {
    const page = route.startsWith("/app?") ? home : await get(route);
    eq(page.response.status, 200, `${route} 가 열린다`);
    const at = page.text.indexOf('<nav class="abNavBottom"');
    ok(at >= 0, `${route} 에 아래 탭이 있다`);
    const chain = ancestorChainAt(page.text, at);
    const sheets = await sheetsOf(page.text);
    if (!homeSheets) { homeSheets = sheets; homeChain = chain; }
    const narrow = computedDisplay(sheets, chain, NARROW);
    const wide = computedDisplay(sheets, chain, WIDE);
    eq(narrow.value, "grid", `${route} 390 폭에서 아래 탭이 보인다(최종값 — ${narrow.winner?.origin})`);
    eq(wide.value, "none", `${route} 1440 폭에서 아래 탭이 숨는다(최종값 — ${wide.winner?.origin})`);
  }
  // 계산기 자체 확인: 뒤쪽 CSS 가 넓은 폭에서 탭을 다시 보이게 하거나, 앞쪽이라도 더 구체적인 선택자가 보이게 하면 잡고, 다른 몸 클래스의 규칙은 거른다.
  eq(computedDisplay([...homeSheets, "@media (min-width:900px){body.abV22812Shell .abNavBottom{display:grid}}"], homeChain, WIDE).value, "grid", "(계산기) 뒤쪽 규칙이 넓은 폭에서 다시 보이게 하면 잡는다");
  eq(computedDisplay(["html body.abV22812Shell nav.abNavBottom{display:flex}", ...homeSheets], homeChain, WIDE).value, "flex", "(계산기) 앞쪽이라도 더 구체적인 선택자가 이긴다");
  eq(computedDisplay([...homeSheets, "body.abV22812Shell .abNavBottom{display:block!important}"], homeChain, WIDE).value, "block", "(계산기) !important 가 이긴다");
  eq(computedDisplay([...homeSheets, ".abAdminShell .abNavBottom{display:grid!important}"], homeChain, WIDE).value, "none", "(계산기) 몸에 없는 클래스의 규칙은 닿지 않는다");
  let refused = "";
  try { computedDisplay([...homeSheets, "@supports (display:grid){.abNavBottom{display:block}}"], homeChain, WIDE); } catch (error) { refused = error instanceof CascadeUnsupported ? "멈춤" : String(error); }
  eq(refused, "멈춤", "(계산기) 다루지 못하는 문법(@supports 안)이 탭에 닿으면 추측하지 않고 멈춘다");
  // V22.9.154 재검토(새로 찾음): 중첩 규칙과 속성 순서가 다른 링크.
  eq(computedDisplay([...homeSheets, "body{& .abNavBottom{display:grid!important}}"], homeChain, WIDE).value, "grid", "(계산기) 바깥 선택자가 탭에 맞지 않아도 중첩 규칙(& 자손)이 넓은 폭에서 다시 보이게 하면 잡는다");
  eq(computedDisplay([...homeSheets, "body.abV22812Shell{.abNavBottom{display:block!important}}"], homeChain, WIDE).value, "block", "(계산기) & 없는 중첩 선택자는 바깥의 자손으로 잇는다");
  eq(computedDisplay([...homeSheets, "nav{&.abNavBottom{display:flex!important}}"], homeChain, WIDE).value, "flex", "(계산기) &.클래스 는 바깥과 같은 요소다");
  eq(computedDisplay([...homeSheets, "body{@media (min-width:900px){.abNavBottom{display:grid!important}}}"], homeChain, WIDE).value, "grid", "(계산기) 중첩 규칙 안의 @media 를 폭으로 계산한다(넓은 폭)");
  eq(computedDisplay([...homeSheets, "body{@media (min-width:900px){.abNavBottom{display:grid!important}}}"], homeChain, NARROW).value, "grid", "(계산기) 중첩 @media 가 맞지 않는 폭에서는 앞 규칙 그대로(좁은 폭)");
  eq(computedDisplay([...homeSheets, "body{.abNavBottom{display:none!important}}"], homeChain, NARROW).value, "grid", "(계산기) 중첩 선택자의 구체성은 :is(바깥) 로 센다 — (0,1,1) 은 좁은 폭의 (0,2,1) 규칙을 못 이긴다");
  eq(computedDisplay([...homeSheets, "html{& body.abV22812Shell{& nav.abNavBottom{display:none!important}}}"], homeChain, NARROW).value, "none", "(계산기) 두 겹 중첩 규칙이 더 구체적이면 좁은 폭에서 탭을 숨기는 것을 잡는다");
  eq(computedDisplay([...homeSheets, ".abAdminShell{& .abNavBottom{display:grid!important}}"], homeChain, WIDE).value, "none", "(계산기) 몸에 없는 클래스 아래의 중첩 규칙은 닿지 않는다");
  for (const [css, label] of [["body{@supports (display:grid){.abNavBottom{display:block}}}", "중첩 @supports"], ["body{.abNavTop{color:red}.abNavBottom{color:blue}display:block}", "중첩 뒤 바깥 선언(탭이 아닌 body)"], ["nav{.x{color:red}display:block!important}", "중첩 뒤에 적힌 display 가 탭에 닿음"]]) {
    let stopped = "";
    try { stopped = computedDisplay([...homeSheets, css], homeChain, WIDE).value; } catch (error) { stopped = error instanceof CascadeUnsupported ? "멈춤" : String(error); }
    eq(stopped, label === "중첩 뒤 바깥 선언(탭이 아닌 body)" ? "none" : "멈춤", `(계산기) ${label}: ${label.includes("탭이 아닌") ? "탭에 닿지 않으면 계산을 잇는다" : "추측하지 않고 멈춘다"}`);
  }
  const reordered = await sheetsOf('<html><head><link href="/assets/accountbook-shell-v229136.css" rel="stylesheet"><link rel="alternate stylesheet" href="/assets/accountbook-shell-v229136.css"></head><body></body></html>');
  ok(reordered.length === 1 && reordered[0] === shell.text, "(시트 모으기) href 가 rel 앞인 스타일시트 링크도 모으고, 대체 스타일시트는 뺀다");
  const mediaSheet = await sheetsOf('<html><head><link media="(min-width:900px)" href="/assets/accountbook-shell-v229136.css" rel="stylesheet"></head><body></body></html>');
  ok(mediaSheet.length === 1 && mediaSheet[0].startsWith("@media (min-width:900px){"), "(시트 모으기) 링크의 media 조건은 @media 로 감싸 계산한다");
  ok(source.includes("body.abV22812Shell .abGlobalActions{left:calc(var(--abNavWidth,238px) + 22px);right:auto;top:auto;bottom:18px}"), "데스크톱 독은 그대로 남는다");
} finally {
  fixture.restore();
}

console.log(`PASS: V22.8.87 mobile dock and tabs (${checks} checks)`);
