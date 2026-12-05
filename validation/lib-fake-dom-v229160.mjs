// V22.9.160 검사용 가짜 DOM(validate-v229160-web-fixes 가 쓴다): 12-05 외부 검토 재현 묶음의 가짜 DOM 을 옮기고, 빠른 입력 되돌아가기를 보려고
// history.length·history.back()(이동 목록에 "back")·location.replace(이동 목록에 "replace:<주소>")를 더했다. 망·실제 브라우저 없음.
// Codex 1차 고침(12-05): removeChild 를 더했고, 같은 탭(같은 session Map)의 창은 가상 시계를 이어 쓴다(빠른 입력 되돌아가기의 ‘적은 지 0 이상 10분 미만’ 을 보려고).
// replaceChildren·cloneNode·before·after·폼 elements(이름으로 찾기)·getClientRects·닫을 때 close 사건·빈 HTMLElement 를 더했다(거래 상세 시트 — HTMLDialogElement 는 장면이 정한다). createWindow({ mutations: true }) 인 창은 속성 바뀜을 MutationObserver 에 알린다(금액 가리기를 바꿀 때 제목·읽기 이름을 다시 다는지 보려고 — 그 밖의 창은 예전처럼 빈 관찰자).
// flush 는 창의 fetch 가 답을 받을 때까지 실제 시간으로도 기다린다(flush 한 번에 최대 0.5초 — 부하에서 서버 응답이 늦어 장면이 흔들리지 않게).
// Codex 재검토 고침(12-05): R8 — 창의 fetch 는 장면이 준 fetch 의 promise 를 이 파일 안에서만 보고 화면 스크립트에는 따로 만든 promise 를 준다(예전에는 추적용
// 처리기를 붙인 같은 promise 를 돌려줘, 화면 스크립트가 거부를 처리하지 않아도 처리된 것으로 보였다). R9 — flush 는 시간 상한이 아니라 끝났다는 신호로 요청을
// 기다린다. 장면이 일부러 붙잡은 요청(장면 fetch 의 셋째 인자 hold(promise) 로 감싼 동안)만 기다리지 않는다. 기다림이 30초를 넘으면(장면이 붙잡지 않았는데
// 끝나지 않는 요청 — 검사 오류) 창의 log 와 FETCH_WAIT_TIMEOUTS 에 적고 돌아온다.
// 읽기 전용 검증용 작은 가짜 DOM — 화면에 실리는 클라이언트 함수(.toString())를 node:vm 안에서 그대로 돌린다.
// 레이아웃·CSS 는 없다(offsetParent 는 hidden 조상만 본다). 타이머는 가상 시계(flush 로 진행).
import vm from "node:vm";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "title"]);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
export function decode(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*|#39);/gi, (m, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e.toLowerCase()] ?? m;
  });
}

// ── 선택자 ─────────────────────────────────────────────
function splitTop(sel, sepRe) {
  const out = []; let depth = 0, quote = "", cur = "";
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (quote) { cur += c; if (c === quote) quote = ""; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (depth === 0 && sepRe.test(c)) { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}
function parseCompound(s) {
  const parts = { tag: "", ids: [], classes: [], attrs: [], nots: [], pseudos: [] };
  let i = 0;
  const ident = () => { const m = /^[\w-]+/.exec(s.slice(i)); i += m ? m[0].length : 0; return m ? m[0] : ""; };
  if (s[i] === "*") i++;
  else if (/[a-zA-Z]/.test(s[i] || "")) parts.tag = ident().toLowerCase();
  while (i < s.length) {
    const c = s[i];
    if (c === "#") { i++; parts.ids.push(ident()); }
    else if (c === ".") { i++; parts.classes.push(ident()); }
    else if (c === "[") {
      const end = (() => { let q = "", j = i + 1; for (; j < s.length; j++) { if (q) { if (s[j] === q) q = ""; continue; } if (s[j] === '"' || s[j] === "'") q = s[j]; else if (s[j] === "]") return j; } return j; })();
      const body = s.slice(i + 1, end); i = end + 1;
      const m = /^\s*([\w-]+)\s*(?:([\^$*~|]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+)))?\s*$/.exec(body);
      if (m) parts.attrs.push({ name: m[1], op: m[2] || "", value: m[3] ?? m[4] ?? m[5] ?? "" });
    } else if (c === ":") {
      i++;
      const name = ident();
      if (s[i] === "(") {
        let depth = 0, j = i;
        for (; j < s.length; j++) { if (s[j] === "(") depth++; else if (s[j] === ")") { depth--; if (!depth) break; } }
        const arg = s.slice(i + 1, j); i = j + 1;
        if (name === "not") parts.nots.push(parseList(arg));
        else parts.pseudos.push({ name, arg });
      } else parts.pseudos.push({ name });
    } else i++;
  }
  return parts;
}
function parseComplex(s) {
  const tokens = splitTop(s.trim().replace(/\s*>\s*/g, " > "), /\s/).filter(Boolean);
  const chain = []; let comb = " ";
  for (const t of tokens) { if (t === ">") { comb = ">"; continue; } chain.push({ comb, compound: parseCompound(t) }); comb = " "; }
  return chain;
}
const cache = new Map();
function parseList(sel) {
  if (cache.has(sel)) return cache.get(sel);
  const list = splitTop(sel, /,/).map((x) => x.trim()).filter(Boolean).map(parseComplex);
  cache.set(sel, list);
  return list;
}
function matchCompound(el, c) {
  if (!el || el.nodeType !== 1) return false;
  if (c.tag && el.localName !== c.tag) return false;
  for (const id of c.ids) if (el.getAttribute("id") !== id) return false;
  if (c.classes.length) { const cls = (el.getAttribute("class") || "").split(/\s+/); for (const k of c.classes) if (!cls.includes(k)) return false; }
  for (const a of c.attrs) {
    if (!el.hasAttribute(a.name)) return false;
    const v = el.getAttribute(a.name);
    if (a.op === "=" && v !== a.value) return false;
    if (a.op === "^=" && !v.startsWith(a.value)) return false;
    if (a.op === "$=" && !v.endsWith(a.value)) return false;
    if (a.op === "*=" && !v.includes(a.value)) return false;
    if (a.op === "~=" && !v.split(/\s+/).includes(a.value)) return false;
  }
  for (const p of c.pseudos) {
    if (p.name === "checked" && !el.checked) return false;
    if (p.name === "disabled" && !el.hasAttribute("disabled")) return false;
  }
  for (const n of c.nots) if (n.some((chain) => matchChain(el, chain))) return false;
  return true;
}
function matchChain(el, chain, idx = chain.length - 1) {
  if (!matchCompound(el, chain[idx].compound)) return false;
  if (idx === 0) return true;
  const comb = chain[idx].comb;
  if (comb === ">") return matchChain(el.parentElement, chain, idx - 1);
  for (let p = el.parentElement; p; p = p.parentElement) if (matchChain(p, chain, idx - 1)) return true;
  return false;
}

// ── 노드 ───────────────────────────────────────────────
class TextNode {
  constructor(doc, text) { this.nodeType = 3; this.ownerDocument = doc; this.data = String(text); this.parentNode = null; }
  get textContent() { return this.data; } set textContent(v) { this.data = String(v); }
  get nodeValue() { return this.data; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument; }
  remove() { if (this.parentNode) this.parentNode._remove(this); }
  replaceWith(...nodes) { const p = this.parentNode; if (!p) return; const at = p.childNodes.indexOf(this); p._remove(this); p._insertAt(at, nodes); }
}
class Element {
  constructor(doc, tag, nodeType = 1) {
    this.nodeType = nodeType; this.ownerDocument = doc; this.localName = String(tag).toLowerCase(); this.tagName = this.localName.toUpperCase();
    this.childNodes = []; this.parentNode = null; this.attrs = new Map(); this.listeners = new Map(); this.style = {}; this._value = undefined; this.checked = false; this.open = false;
  }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) + 1] || null; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument; }
  get id() { return this.getAttribute("id") || ""; } set id(v) { this.setAttribute("id", v); }
  get className() { return this.getAttribute("class") || ""; } set className(v) { this.setAttribute("class", v); }
  get classList() {
    const el = this;
    const list = () => (el.getAttribute("class") || "").split(/\s+/).filter(Boolean);
    const write = (arr) => el.setAttribute("class", arr.join(" "));
    return {
      add: (...c) => { const a = list(); for (const x of c) if (!a.includes(x)) a.push(x); write(a); },
      remove: (...c) => write(list().filter((x) => !c.includes(x))),
      toggle: (c, force) => { const has = list().includes(c); const want = force === undefined ? !has : !!force; if (want && !has) write([...list(), c]); if (!want && has) write(list().filter((x) => x !== c)); return want; },
      contains: (c) => list().includes(c),
    };
  }
  get dataset() {
    const el = this;
    return new Proxy({}, { get: (_t, k) => el.getAttribute("data-" + String(k).replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())) ?? undefined });
  }
  get hidden() { return this.hasAttribute("hidden"); } set hidden(v) { if (v) this.setAttribute("hidden", ""); else this.removeAttribute("hidden"); }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(""); }
  set textContent(v) { for (const n of this.childNodes) n.parentNode = null; this.childNodes = []; if (String(v ?? "")) this.appendChild(new TextNode(this.ownerDocument, String(v))); }
  get innerText() { return this.textContent; }
  set innerHTML(html) { this.textContent = ""; parseHtmlInto(this.ownerDocument, this, String(html)); }
  get innerHTML() { return this.childNodes.map((n) => serialize(n)).join(""); }
  get outerHTML() { return serialize(this); }
  get value() { if (this._value !== undefined) return this._value; if (this.localName === "textarea") return this.textContent; return this.getAttribute("value") ?? ""; }
  set value(v) { this._value = String(v); }
  get type() { return (this.getAttribute("type") || (this.localName === "input" ? "text" : this.localName === "button" ? "submit" : "")).toLowerCase(); }
  set type(v) { this.setAttribute("type", v); }
  get name() { return this.getAttribute("name") || ""; } set name(v) { this.setAttribute("name", v); }
  // 폼의 elements(이름으로 찾기만 — 거래 상세 스크립트가 빠른 입력 폼의 금액·메모 칸을 읽는다).
  get elements() { const out = {}; for (const el of this.querySelectorAll("input,select,textarea,button")) { const key = el.getAttribute("name"); if (key && !(key in out)) out[key] = el; } return out; }
  get href() { const h = this.getAttribute("href"); return h == null ? "" : new URL(h, this.ownerDocument.location.href).href; }
  set href(v) { this.setAttribute("href", v); }
  get offsetParent() { if (!this.isConnected) return null; for (let n = this; n && n.nodeType === 1; n = n.parentElement) if (n.hasAttribute("hidden")) return null; return this.ownerDocument.body; }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  setAttribute(k, v) { const old = this.attrs.get(k); this.attrs.set(k, String(v)); if (k === "checked") this.checked = true; if (k === "open") this.open = true; this.ownerDocument?.__attrChanged?.(this, k, old); }
  removeAttribute(k) { const had = this.attrs.has(k), old = this.attrs.get(k); this.attrs.delete(k); if (k === "open") this.open = false; if (had) this.ownerDocument?.__attrChanged?.(this, k, old); }
  hasAttribute(k) { return this.attrs.has(k); }
  toggleAttribute(k, force) { const want = force === undefined ? !this.hasAttribute(k) : !!force; if (want) this.setAttribute(k, ""); else this.removeAttribute(k); return want; }
  _remove(child) { const i = this.childNodes.indexOf(child); if (i >= 0) this.childNodes.splice(i, 1); child.parentNode = null; }
  removeChild(child) { this._remove(child); return child; }
  _insertAt(at, nodes) {
    const flat = [];
    for (const n of nodes) {
      const node = typeof n === "string" ? new TextNode(this.ownerDocument, n) : n;
      if (node.nodeType === 11) { flat.push(...node.childNodes); node.childNodes = []; } else flat.push(node);
    }
    for (const n of flat) { if (n.parentNode) n.parentNode._remove(n); n.parentNode = this; }
    this.childNodes.splice(at, 0, ...flat);
  }
  appendChild(child) { this._insertAt(this.childNodes.length, [child]); return child; }
  append(...nodes) { this._insertAt(this.childNodes.length, nodes); }
  replaceChildren(...nodes) { for (const n of this.childNodes) n.parentNode = null; this.childNodes = []; this.append(...nodes); }
  cloneNode(deep = false) { const c = new Element(this.ownerDocument, this.localName, this.nodeType); for (const [k, v] of this.attrs) c.attrs.set(k, v); if (deep) for (const n of this.childNodes) c.appendChild(n.nodeType === 1 ? n.cloneNode(true) : new TextNode(this.ownerDocument, n.data)); return c; }
  prepend(...nodes) { this._insertAt(0, nodes); }
  before(...nodes) { const p = this.parentNode; if (p) p._insertAt(p.childNodes.indexOf(this), nodes); }
  after(...nodes) { const p = this.parentNode; if (p) p._insertAt(p.childNodes.indexOf(this) + 1, nodes); }
  insertBefore(child, ref) { const at = ref ? this.childNodes.indexOf(ref) : this.childNodes.length; this._insertAt(at < 0 ? this.childNodes.length : at, [child]); return child; }
  insertAdjacentHTML(pos, html) { const frag = this.ownerDocument.createDocumentFragment(); parseHtmlInto(this.ownerDocument, frag, html); if (pos === "beforeend") this.append(frag); else if (pos === "afterbegin") this.prepend(frag); else if (pos === "beforebegin" && this.parentNode) this.parentNode.insertBefore(frag, this); else if (pos === "afterend" && this.parentNode) this.parentNode.insertBefore(frag, this.nextSibling); }
  remove() { if (this.parentNode) this.parentNode._remove(this); }
  replaceWith(...nodes) { const p = this.parentNode; if (!p) return; const at = p.childNodes.indexOf(this); p._remove(this); p._insertAt(at, nodes); }
  contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
  matches(sel) { return parseList(sel).some((chain) => matchChain(this, chain)); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentElement) if (n.matches(sel)) return n; return null; }
  *_walk() { for (const n of this.childNodes) if (n.nodeType === 1) { yield n; yield* n._walk(); } }
  querySelectorAll(sel) { const list = parseList(sel); const out = []; for (const n of this._walk()) if (list.some((chain) => matchChain(n, chain))) out.push(n); return out; }
  querySelector(sel) { const list = parseList(sel); for (const n of this._walk()) if (list.some((chain) => matchChain(n, chain))) return n; return null; }
  getElementById(id) { for (const n of this._walk()) if (n.getAttribute("id") === id) return n; return null; }
  addEventListener(type, fn, opts) { const capture = opts === true || !!(opts && opts.capture); const once = !!(opts && opts.once); if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push({ fn, capture, once }); }
  removeEventListener(type, fn, opts) { const capture = opts === true || !!(opts && opts.capture); const arr = this.listeners.get(type) || []; const i = arr.findIndex((l) => l.fn === fn && l.capture === capture); if (i >= 0) arr.splice(i, 1); }
  dispatchEvent(evt) { return this.ownerDocument._dispatch(this, evt); }
  focus() { if (!this.isConnected) return; this.ownerDocument.activeElement = this; }
  blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body; }
  click() { this.dispatchEvent(this.ownerDocument.defaultView.__makeEvent("click", { bubbles: true, button: 0 })); }
  select() {}
  scrollIntoView() { this.ownerDocument.__scrolled.push(this); }
  getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  getClientRects() { return this.offsetParent ? [this.getBoundingClientRect()] : []; }
  showModal() { this.setAttribute("open", ""); }
  close() { if (!this.hasAttribute("open")) return; this.removeAttribute("open"); if (this.localName === "dialog") this.dispatchEvent(this.ownerDocument.defaultView.__makeEvent("close", {})); }
  requestSubmit() {}
  submit() {}
}
function serialize(n) {
  if (n.nodeType === 3) return n.data.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  if (n.nodeType === 11) return n.childNodes.map(serialize).join("");
  const attrs = [...n.attrs].map(([k, v]) => ` ${k}="${String(v).replace(/"/g, "&quot;")}"`).join("");
  if (VOID.has(n.localName)) return `<${n.localName}${attrs}>`;
  return `<${n.localName}${attrs}>${n.childNodes.map(serialize).join("")}</${n.localName}>`;
}
const TAG_RE = /<!--[\s\S]*?-->|<![^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
export function parseHtmlInto(doc, root, html) {
  const stack = [root];
  let last = 0;
  TAG_RE.lastIndex = 0;
  let m;
  const text = (s) => { if (s) stack.at(-1).appendChild(new TextNode(doc, decode(s))); };
  while ((m = TAG_RE.exec(html))) {
    text(html.slice(last, m.index));
    last = TAG_RE.lastIndex;
    if (m[0].startsWith("<!")) continue;
    if (m[1]) { // 끝 태그: 같은 이름이 열려 있으면 거기까지 닫는다(생략한 끝 태그 처리)
      const name = m[1].toLowerCase();
      const at = stack.map((e) => e.localName).lastIndexOf(name);
      if (at > 0) stack.length = at;
      continue;
    }
    const name = m[2].toLowerCase();
    const el = new Element(doc, name);
    for (const a of (m[3] || "").matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) el.setAttribute(a[1].toLowerCase(), decode(a[2] ?? a[3] ?? a[4] ?? ""));
    // option·p·li 의 생략한 끝 태그
    if (["option", "li", "p"].includes(name) && stack.at(-1).localName === name) stack.pop();
    stack.at(-1).appendChild(el);
    if (RAW.has(name)) {
      const end = html.toLowerCase().indexOf(`</${name}`, last);
      const body = html.slice(last, end < 0 ? html.length : end);
      if (body) el.appendChild(new TextNode(doc, name === "textarea" || name === "title" ? decode(body) : body));
      const close = end < 0 ? html.length : html.indexOf(">", end) + 1;
      TAG_RE.lastIndex = close; last = close;
      continue;
    }
    if (!VOID.has(name) && !m[4]) stack.push(el);
  }
  text(html.slice(last));
}

// ── 창 ─────────────────────────────────────────────────
const TAB_CLOCKS = new WeakMap();
// flush 가 붙잡지 않은 요청을 기다리는 안전 상한(ms) — 넘으면 검사 오류로 적는다(FETCH_WAIT_TIMEOUTS). 보통은 요청이 끝나는 대로 돌아온다.
const FETCH_WAIT_LIMIT_MS = 30000;
export const FETCH_WAIT_TIMEOUTS = [];
export function createWindow({ url, bodyHtml = "", fetch, mobile = true, storage = null, session = null, log = [], mutations = false }) {
  const ctx = {};
  vm.createContext(ctx);
  const win = vm.runInContext("this", ctx);
  // 같은 탭(같은 sessionStorage)의 창은 시계를 이어 쓴다 — 실제 브라우저처럼 다음 화면의 시각이 앞 화면보다 앞서지 않는다.
  let now = session && TAB_CLOCKS.has(session) ? TAB_CLOCKS.get(session) : Date.parse("2026-07-16T03:00:00Z");
  const timers = [];
  // 창의 fetch 가운데 아직 끝나지 않은 것({ held: 장면이 붙잡은 겹 수 }). flush 는 held 가 0 인 것이 끝날 때까지 기다린다.
  const pending = new Set();
  let wake = null;
  const changed = () => { if (wake) { const w = wake; wake = null; w(); } };
  const awaitedCount = () => { let n = 0; for (const e of pending) if (!e.held) n += 1; return n; };
  let seq = 0;
  const loc = new URL(url);
  const navigations = [];
  const location = {
    get href() { return loc.href; }, set href(v) { navigations.push(new URL(v, loc.href).href); },
    get pathname() { return loc.pathname; }, get search() { return loc.search; }, get hash() { return loc.hash; }, get origin() { return loc.origin; },
    assign(v) { navigations.push(new URL(v, loc.href).href); }, replace(v) { navigations.push("replace:" + new URL(v, loc.href).href); }, reload() { navigations.push("reload"); },
    toString() { return loc.href; },
  };
  const doc = new Element(null, "#document", 9);
  doc.ownerDocument = doc;
  doc.location = location;
  doc.__scrolled = [];
  doc.readyState = "complete";
  // mutations: true 인 창만 속성 바뀜을 MutationObserver 에 알린다(문서에 붙은 요소만, 마이크로태스크로 모아서). 아니면 예전처럼 알리지 않는 빈 관찰자.
  const watchers = [];
  doc.__attrChanged = mutations ? (el, name, old) => {
    if (!el.isConnected) return;
    for (const w of watchers.slice()) {
      if (w.filter && !w.filter.includes(name)) continue;
      let hit = w.target === el;
      if (!hit && w.subtree) for (let p = el.parentNode; p; p = p.parentNode) if (p === w.target) { hit = true; break; }
      if (!hit) continue;
      const o = w.obs;
      o.records.push({ type: "attributes", target: el, attributeName: name, oldValue: old ?? null });
      if (o.queued) continue;
      o.queued = true;
      Promise.resolve().then(() => { o.queued = false; const recs = o.takeRecords(); if (recs.length) { try { o.cb(recs, o); } catch (e) { log.push(`observer error: ${e && e.stack || e}`); } } });
    }
  } : null;
  class LiveMutationObserver {
    constructor(cb) { this.cb = cb; this.records = []; this.queued = false; }
    observe(target, opts = {}) { if (opts.attributes || opts.attributeFilter) watchers.push({ obs: this, target, filter: opts.attributeFilter || null, subtree: !!opts.subtree }); }
    disconnect() { for (let i = watchers.length - 1; i >= 0; i--) if (watchers[i].obs === this) watchers.splice(i, 1); this.records = []; }
    takeRecords() { const r = this.records; this.records = []; return r; }
  }
  const htmlEl = new Element(doc, "html"); const head = new Element(doc, "head"); const body = new Element(doc, "body");
  doc.appendChild(htmlEl); htmlEl.appendChild(head); htmlEl.appendChild(body);
  doc.documentElement = htmlEl; doc.head = head; doc.body = body; doc.activeElement = body;
  doc.createElement = (t) => new Element(doc, t);
  doc.createTextNode = (t) => new TextNode(doc, t);
  doc.createDocumentFragment = () => new Element(doc, "#fragment", 11);
  doc.defaultView = win;
  // 이벤트: 잡기(창 → 문서 → … → 대상) → 대상·거품(대상 → … → 문서 → 창)
  doc._dispatch = (target, evt) => {
    evt.target = target;
    const path = [];
    for (let n = target; n; n = n.parentNode) path.push(n);
    path.push(win);
    const run = (node, capturePhase) => {
      const arr = (node === win ? winListeners : node.listeners).get(evt.type) || [];
      for (const l of [...arr]) {
        if (capturePhase !== null && l.capture !== capturePhase) continue;
        evt.currentTarget = node;
        try { l.fn.call(node, evt); } catch (e) { log.push(`listener error ${evt.type}: ${e && e.stack || e}`); }
        if (l.once) arr.splice(arr.indexOf(l), 1);
        if (evt._immediate) return true;
      }
      return false;
    };
    for (let i = path.length - 1; i > 0; i--) { if (run(path[i], true) || evt._stopped) return !evt.defaultPrevented; }
    if (run(path[0], null) || evt._stopped) return !evt.defaultPrevented;
    if (evt.bubbles) for (let i = 1; i < path.length; i++) { if (run(path[i], false) || evt._stopped) break; }
    return !evt.defaultPrevented;
  };
  const winListeners = new Map();
  win.addEventListener = (type, fn, opts) => { const capture = opts === true || !!(opts && opts.capture); const once = !!(opts && opts.once); if (!winListeners.has(type)) winListeners.set(type, []); winListeners.get(type).push({ fn, capture, once }); };
  win.removeEventListener = (type, fn) => { const arr = winListeners.get(type) || []; const i = arr.findIndex((l) => l.fn === fn); if (i >= 0) arr.splice(i, 1); };
  win.dispatchEvent = (evt) => { evt.target = win; for (const l of [...(winListeners.get(evt.type) || [])]) l.fn(evt); return true; };
  win.__makeEvent = (type, init = {}) => ({ type, bubbles: !!init.bubbles, defaultPrevented: false, _stopped: false, _immediate: false, ...init,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this._stopped = true; }, stopImmediatePropagation() { this._stopped = true; this._immediate = true; } });
  class Event { constructor(type, init = {}) { Object.assign(this, win.__makeEvent(type, init)); } }
  class CustomEvent extends Event { constructor(type, init = {}) { super(type, init); this.detail = init.detail; } }
  const store = (map) => ({ getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), get length() { return map.size; } });
  Object.assign(win, {
    window: win, self: win, document: doc, location, console,
    URL, URLSearchParams, Event, CustomEvent, KeyboardEvent: Event, MouseEvent: Event,
    HTMLElement: function HTMLElement() {},
    navigator: { userAgent: "fake" },
    history: { state: null, length: 1, back() { navigations.push("back"); }, replaceState(state, _t, u) { this.state = state; const next = new URL(u, loc.href); loc.href = next.href; }, pushState(state, _t, u) { this.state = state; this.length += 1; loc.href = new URL(u, loc.href).href; } },
    localStorage: store(storage || new Map()), sessionStorage: store(session || new Map()),
    matchMedia: (q) => ({ matches: /max-width:\s*899px/.test(q) ? mobile : /min-width:\s*(1024|1320)px/.test(q) ? !mobile : /prefers-reduced-motion/.test(q) ? true : false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    getComputedStyle: () => ({ display: "block", getPropertyValue: () => "" }),
    requestAnimationFrame: (fn) => win.setTimeout(() => fn(now), 16), cancelAnimationFrame: (id) => win.clearTimeout(id),
    setTimeout: (fn, ms = 0) => { const id = ++seq; timers.push({ id, at: now + Number(ms || 0), fn }); return id; },
    clearTimeout: (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
    setInterval: () => 0, clearInterval: () => {},
    MutationObserver: mutations ? LiveMutationObserver : class { constructor(cb) { this.cb = cb; } observe() {} disconnect() {} takeRecords() { return []; } },
    crypto: { randomUUID: () => `uuid-${++seq}` },
    scrollTo() {}, scrollY: 0, pageYOffset: 0, innerWidth: mobile ? 390 : 1440,
    fetch: (input, init = {}) => {
      const entry = { held: 0 };
      // 장면이 일부러 붙잡는 동안(hold 로 감싼 promise 가 끝날 때까지)은 flush 가 이 요청을 기다리지 않는다.
      const hold = (p) => { entry.held += 1; changed(); return Promise.resolve(p).finally(() => { entry.held -= 1; changed(); }); };
      pending.add(entry);
      changed();
      let inner;
      try { inner = Promise.resolve(fetch(typeof input === "string" ? input : input.url, init, { location: loc, hold })); } catch (error) { inner = Promise.reject(error); }
      // 화면 스크립트에 주는 promise 는 따로 만든다 — 화면이 거부를 처리하지 않으면 처리되지 않은 거부로 남는다(R8).
      return new Promise((resolve, reject) => {
        inner.then((value) => { pending.delete(entry); changed(); resolve(value); }, (error) => { pending.delete(entry); changed(); reject(error); });
      });
    },
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } },
  });
  parseHtmlInto(doc, body, bodyHtml);
  const api = {
    win, doc, log, navigations, timers,
    get url() { return loc.href; },
    // 아직 끝나지 않은 창의 fetch 수(awaited = flush 가 기다리는 것, held = 장면이 붙잡은 것).
    pendingFetches() { const awaited = awaitedCount(); return { awaited, held: pending.size - awaited }; },
    run(src) { return vm.runInContext(src, ctx, { filename: "client.js" }); },
    async flush(ms = 5000) {
      // 마이크로태스크와 가상 시간을 번갈아 진행한다.
      const end = now + ms;
      const started = performance.now();
      for (let guard = 0; guard < 400; guard++) {
        for (let k = 0; k < 20; k++) await new Promise((r) => setImmediate(r));
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = timers[0];
        if (!next || next.at > end) {
          // 돌릴 타이머가 없어도 장면이 붙잡지 않은 창의 fetch 가 아직 끝나지 않았으면(서버 처리 안의 실제 비동기 일 — 세션 확인의 암호 연산 같은 것은
          // 부하가 크면 늦다) 끝나거나 붙잡힐 때까지 기다린 뒤 다시 돈다(Codex 재검토 R9 — 예전에는 flush 한 번에 0.5초까지만 기다려, 650 ms 걸린 요청은
          // 끝나기 전에 단언으로 넘어갔고 붙잡은 요청은 매번 0.5초를 다 기다렸다).
          if (awaitedCount() > 0) {
            if (performance.now() - started > FETCH_WAIT_LIMIT_MS) {
              const message = `flush: 장면이 붙잡지 않은 요청이 ${FETCH_WAIT_LIMIT_MS}ms 안에 끝나지 않음(${loc.pathname})`;
              log.push(message);
              FETCH_WAIT_TIMEOUTS.push(message);
              break;
            }
            let timer = null;
            await Promise.race([new Promise((r) => { wake = r; }), new Promise((r) => { timer = setTimeout(r, 250); })]);
            clearTimeout(timer);
            wake = null;
            guard -= 1;
            continue;
          }
          break;
        }
        timers.shift();
        now = Math.max(now, next.at);
        try { next.fn(); } catch (e) { log.push(`timer error: ${e && e.stack || e}`); }
      }
      now = Math.max(now, end);
      if (session) TAB_CLOCKS.set(session, now);
      for (let k = 0; k < 20; k++) await new Promise((r) => setImmediate(r));
    },
    key(key, extra = {}, target = null) { const t = target || doc.activeElement || body; return t.dispatchEvent(win.__makeEvent("keydown", { bubbles: true, key, ...extra })); },
    input(el, value) { el.value = value; el.dispatchEvent(win.__makeEvent("input", { bubbles: true })); },
  };
  return api;
}

// 서버 HTML 에서 <body> 안만 꺼낸다.
export function bodyOf(html) {
  const m = /<body[^>]*>([\s\S]*)<\/body>/i.exec(String(html));
  return m ? m[1] : String(html);
}
