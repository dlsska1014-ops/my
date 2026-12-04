// 관제 2.0.0 종합 관제 검사 (2026-11-28).
// 2.0.0 은 5분 수집 기록을 매시 15분 이후 한 시간씩 묶어(samples 'hourly' 날짜 줄) 화면이 24시간·7일·30일 추세, 지난 7일 같은 시각의
// 평소 범위, 하루 백분위, ‘지금 알아야 할 것’ 을 그리게 한다. 이 검사가 보는 것:
//  1 누계 한 시간(UTC 0시 시작·23시 55분·45분 규칙·집계 수정으로 줄어든 끝점)  2 DB·접속 검사 한 시간
//  3 요청 표본 묶음 — D1 SQL 로 센 값과 model.telemetryHour 가 같은 표본에서 같은지  4 진행 위치(앞으로 먼저·거꾸로 31일·한 번에 8시간)
//  5 40일 보관(같은 정리 문장 하나)  6 /api/summary 잇기(글자열 그대로·같은 머리글·알림 범위에는 없음·32일 크기)
//  4′ 검토 고침(묶음 첫 시간의 집계 수정·다시 메워도 이미 쓴 시간 유지·겹친 실행의 진행 위치)
//  7 화면(가짜 DOM 에서 실제 스크립트) — 그래프·접근성·기간 바꾸기·지금 알아야 할 것·핵심 지표·이스케이프·값 없음  8 묶음 계산의 CPU
// 네트워크는 쓰지 않는다(Node 22 이상의 node:sqlite). V200_SOFT=1 이면 실패를 모아 끝까지 돈다.
import assert from "node:assert/strict";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import monitor, { summary, rollupHourly } from "../monitoring/worker.mjs";
import * as model from "../monitoring/model.mjs";
import { dashboardHtml } from "../monitoring/dashboard.mjs";

const SOFT = process.env.V200_SOFT === "1" || process.argv.includes("--soft");
const LABEL = "관제 2.0.0 종합 관제 검사 통과";
const failed = [];
let total = 0;
function guard(fn, message) {
  total += 1;
  try { fn(); } catch (error) {
    if (!SOFT) throw error;
    const detail = String(error.message).split("\n")[0];
    failed.push(detail === message ? message : `${message} — ${detail.slice(0, 160)}`);
  }
}
const ok = (value, message) => guard(() => assert.ok(value, message), message);
const eq = (actual, expected, message) => guard(() => assert.equal(actual, expected, message), message);
const same = (actual, expected, message) => guard(() => assert.deepEqual(actual, expected, message), message);
async function section(name, task) {
  try { await task(); } catch (error) {
    if (!SOFT) throw error;
    total += 1;
    failed.push(`${name} 구간이 끝까지 못 돌았다 — ${String(error.message).split("\n")[0].slice(0, 200)}`);
  }
}

const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const iso = (t) => new Date(t).toISOString();
const TOKEN = "v200-monitor-secret";
const FIELDS = [...model.HOURLY_FIELDS];
const fieldsOf = (array) => Object.fromEntries(FIELDS.map((key, i) => [key, array[i] === undefined ? null : array[i]]));
const textOf = (html) => html.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const BROKEN = /NaN|undefined|Infinity|\[object|확인 불가\s*(ms|%|회|행|개|건|명|MiB|GiB)/;
const ZERO_PERCENT = /(?<![\d.,])0(?:\.0+)?\s*%/;
const median = (list) => { const s = list.slice().sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

// 결정적 난수(mulberry32) — 같은 입력이면 같은 그림.
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 관제 저장소: Node SQLite 에 schema.sql. 실행한 문장(ran)과 SQLite 안에서 쓴 시간(dbMs — CPU 셈에서 뺀다)을 적는다.
function monitorDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../monitoring/schema.sql", import.meta.url), "utf8"));
  const fx = { sqlite, ran: [], fail: null, dbMs: 0 };
  const exec = (sql, task) => {
    if (fx.fail?.(sql)) throw new Error("D1_ERROR: simulated failure");
    fx.ran.push(sql);
    const t0 = performance.now();
    try { return task(); } finally { fx.dbMs += performance.now() - t0; }
  };
  fx.db = {
    prepare(sql) {
      let args = [];
      const api = {
        sql,
        bind(...values) { args = values; return api; },
        async all() { return { results: exec(sql, () => sqlite.prepare(sql).all(...args)) }; },
        async first() { return exec(sql, () => sqlite.prepare(sql).get(...args)) || null; },
        async run() { return api.runNow(); },
        runNow() { return exec(sql, () => { const data = sqlite.prepare(sql).run(...args); return { success: true, meta: { changes: data.changes } }; }); },
      };
      return api;
    },
    async batch(statements) {
      if (statements.some((statement) => fx.fail?.(statement.sql))) throw new Error("D1_ERROR: simulated batch failure");
      sqlite.exec("BEGIN");
      try { const values = statements.map((statement) => statement.runNow()); sqlite.exec("COMMIT"); return values; } catch (error) { sqlite.exec("ROLLBACK"); throw error; }
    },
  };
  return fx;
}
const envOf = (fx, now, extra = {}) => ({ MONITOR_DB: fx.db, OPS_MONITOR_TOKEN: TOKEN, CF_PLAN: "free", SUPABASE_PLAN: "free", PLAN_VERIFIED_AT: iso(now - DAY), ...extra });
const cursorOf = (fx) => { const row = fx.sqlite.prepare("SELECT value FROM settings WHERE key='hourly'").get(); return row ? JSON.parse(row.value) : null; };
const dayRow = (fx, day) => { const row = fx.sqlite.prepare("SELECT payload FROM samples WHERE source='hourly' AND bucket=?").get(day); return row ? JSON.parse(row.payload) : null; };
const hourOf = (fx, h) => { const row = dayRow(fx, iso(h).slice(0, 10)); const array = row && row[`h${iso(h).slice(11, 13)}`]; return array ? fieldsOf(array) : null; };
async function rollupAll(env, now, limit = 300) {
  let runs = 0, last = null;
  for (; runs < limit; runs += 1) { last = await rollupHourly(env, new Date(now)); if (last.status !== "ok") break; }
  return { runs, last };
}
async function apiSummary(env, now) {
  const realNow = Date.now;
  Date.now = () => now;
  try {
    const response = await monitor.fetch(new Request("https://monitor.example/api/summary", { headers: { authorization: `Bearer ${TOKEN}` } }), env, {});
    return { response, text: await response.text() };
  } finally { Date.now = realNow; }
}

// 실제와 비슷한 며칠 치 5분 수집 기록(Cloudflare 누계·DB·D1 누계·접속 검사)과 최근 26시간 요청 표본(결정적).
function seedWorld(fx, now, { days = 9 } = {}) {
  const r = rng(20261128);
  const gauss = () => { const u = Math.max(1e-9, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const end = now - (now % (5 * MIN)), start = end - days * DAY, T0 = start - 10 * MIN;
  const minutes = Math.round((end - T0) / MIN) + 2;
  const kh = (t) => ((((t + 9 * HOUR) % DAY) + DAY) % DAY) / HOUR;
  const bump = (x, mu, s) => Math.exp(-0.5 * ((x - mu) / s) ** 2);
  const rate = (t) => { const h = kh(t); return 0.6 + 3 * bump(h, 8.5, 1.2) + 5 * bump(h, 12.5, 1.3) + 6 * bump(h, 21.3, 1.7) + 1.5 * bump(h + 24, 24.6, 1.4); };
  const req = new Float64Array(minutes + 1), err = new Float64Array(minutes + 1), cpu = new Float64Array(minutes + 1);
  for (let i = 0; i < minutes; i += 1) {
    const t = T0 + i * MIN, n = Math.round(rate(t) * (0.8 + 0.4 * r()));
    let e = 0; for (let k = 0; k < n; k += 1) if (r() < 0.002) e += 1;
    req[i + 1] = req[i] + n; err[i + 1] = err[i] + e; cpu[i + 1] = cpu[i] + n * (2 + r());
  }
  const idx = (t) => Math.max(0, Math.min(minutes, Math.round((t - T0) / MIN)));
  const S = (arr, from, to) => arr[idx(to)] - arr[idx(from)];
  const put = fx.sqlite.prepare("INSERT INTO samples(source,bucket,collected_at,payload) VALUES(?,?,?,?)");
  const last = {};
  let total = 0, idle = 0;
  fx.sqlite.exec("BEGIN");
  for (let b = start; b <= end; b += 5 * MIN) {
    const until = b - 5 * MIN, dayStart = until - (until % DAY);
    const rq = S(req, dayStart, until), er = S(err, dayStart, until), cp = Math.round(S(cpu, dayStart, until));
    const app = { requests: rq, errors: er, subrequests: rq * 3, cpu_ms: cp, cpu_limit_errors: 0, resource_limit_errors: 0, observed: true };
    const mon = Math.floor((until - dayStart) / (5 * MIN)) * 3;
    last.cloudflare = { today: { ...app, requests: rq + mon }, hour: { ...app, requests: S(req, until - HOUR, until), errors: S(err, until - HOUR, until) }, app, period_start: iso(dayStart), period_end: iso(until), scope: "account", includes_monitor: true, sampled: true };
    const load = rate(b) / 9, pct = Math.min(0.9, 0.06 + 0.12 * load + 0.01 * Math.abs(gauss()));
    total += 300; idle += 300 * (1 - pct);
    last.database = { database_bytes: Math.round(27.4e6 + ((b - start) / DAY) * 0.1e6), connections: 3 + Math.round(5 * load), max_connections: 60, memory_total_bytes: 1e9, memory_available_bytes: Math.round(6.2e8 - load * 9e7), cpu_counter: { total: Math.round(total), idle: Math.round(idle) } };
    const d0 = b - (b % DAY), mins = (b - d0) / MIN;
    last.d1 = { rows_read: Math.round(mins * 70 + 1800 * (1 - Math.cos(mins / 90))), rows_written: Math.round(mins * 2.6), storage_bytes: 6.1e6, day: iso(b).slice(0, 10), scope: "account" };
    const m = Math.round((b - start) / MIN);
    last.uptime = { checks: [{ path: "/health", ok: true, duration_ms: Math.round(190 + 40 * load + 30 * r()), probed_at: iso(b) }, m % 30 === 0 ? { path: "/ready", ok: true, duration_ms: 650, probed_at: iso(b) } : { path: "/ready", ok: true, duration_ms: 650, probed_at: iso(b - (m % 30) * MIN), reused: true }], checked_at: iso(b), same_provider: true };
    for (const source of ["cloudflare", "database", "d1", "uptime"]) put.run(source, iso(b), iso(b + 2000), JSON.stringify(last[source]));
  }
  fx.sqlite.exec("COMMIT");
  const state = fx.sqlite.prepare("INSERT INTO collector_state(name,last_attempt_at,last_success_at,status,error_code,payload) VALUES(?,?,?,'ok',NULL,?)");
  const at = iso(now - 2 * MIN);
  for (const name of ["cloudflare", "database", "uptime", "d1"]) state.run(name, at, at, JSON.stringify(last[name]));
  state.run("supabase_plan", iso(now - 40 * MIN), iso(now - 40 * MIN), JSON.stringify({ plan: "free", scope: "organization" }));
  state.run("token", iso(now - 37 * MIN), iso(now - 37 * MIN), JSON.stringify({ status: "active", expires_on: "2027-04-30T00:00:00Z" }));
  const tel = fx.sqlite.prepare("INSERT INTO telemetry(id,at,route,method,status,duration_ms,db_count,db_ms,db_failures,outcome,sample_kind,slot) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)");
  let k = 0;
  fx.sqlite.exec("BEGIN");
  for (let t = now - 26 * HOUR; t < now - MIN; t += MIN) {
    const i = idx(t), n = req[i + 1] - req[i], e = err[i + 1] - err[i];
    for (let j = 0; j < n; j += 1) {
      if (r() >= 0.03) continue;
      const p = r(), route = p < 0.7 ? "skill" : p < 0.93 ? "web" : "api";
      const ms = Math.max(20, Math.round((route === "skill" ? 900 : route === "web" ? 240 : 400) * Math.exp(0.45 * gauss())));
      k += 1; tel.run(`v200-r-${k}`, t + Math.floor(r() * MIN), route, "POST", 200, ms, 3, Math.round(ms / 3), 0, "ok", "random", `v200-${k}`);
    }
    for (let j = 0; j < e; j += 1) { k += 1; tel.run(`v200-i-${k}`, t + Math.floor(r() * MIN), "skill", "POST", 500, 1200, 3, 400, 1, "error", "incident", `v200-${k}`); }
  }
  fx.sqlite.exec("COMMIT");
  return { start, end, telemetry: k };
}

// 관제 화면(dashboard.mjs)의 실제 스크립트를 가짜 DOM 에서 돈다(validate-monitor-v22982 와 같은 방식). 맨 위 이름(view·charts 등)은 같은 맥락의 뒤 문장에서 읽는다.
function screen(now) {
  const script = dashboardHtml("/ops-monitor").match(/<script>([\s\S]*?)<\/script>/)[1];
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, { id, innerHTML: "", textContent: "", value: "", disabled: false, addEventListener() {}, querySelector() { return { disabled: false }; } });
    return elements.get(id);
  };
  const context = vm.createContext({ document: { hidden: true, addEventListener() {}, getElementById: element }, setInterval() {}, console, AbortSignal, fetch() { throw Error("not expected while hidden"); } });
  vm.runInContext(`Date.now=()=>${Number(now)};`, context);
  vm.runInContext(script, context);
  return {
    render(data, setup = "") { context.__summary = JSON.parse(JSON.stringify(data)); vm.runInContext(`${setup};render(__summary)`, context); return element("content").innerHTML; },
    run(code, data) { if (data !== undefined) context.__d = JSON.parse(JSON.stringify(data)); return vm.runInContext(code, context); },
    json(code, data) { return JSON.parse(this.run(`JSON.stringify(${code})`, data)); },
  };
}
// 함수 하나의 본문(여는 중괄호부터 짝이 맞는 닫는 중괄호까지 — 따옴표 안의 중괄호는 세지 않는다).
function bodyOf(source, head) {
  const start = source.indexOf(head);
  if (start < 0) return "";
  let depth = 0, quote = null;
  for (let i = start + head.length - 1; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) { if (ch === "\\") i += 1; else if (ch === quote) quote = null; continue; }
    if (ch === "'" || ch === '"' || ch === "`") quote = ch;
    else if (ch === "{") depth += 1;
    else if (ch === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  return "";
}
const figures = (html) => [...html.matchAll(/<figure class="chart( mini)?" id="(ch\d+)" data-chart="ch\d+" data-key="([^"]+)">([\s\S]*?)<\/figure>/g)].map((m) => ({ mini: Boolean(m[1]), id: m[2], key: m[3], body: m[4] }));
const figureOf = (html, key) => figures(html).find((item) => item.key === key) || null;

// 시간별 묶음 날짜 줄을 손으로 만든다: records = Map(시각 → {칸: 값}).
function hourlyFrom(records) {
  const days = new Map();
  for (const [t, record] of records) {
    const day = iso(t).slice(0, 10);
    if (!days.has(day)) days.set(day, {});
    days.get(day)[`h${iso(t).slice(11, 13)}`] = FIELDS.map((key) => (record[key] === undefined ? null : record[key]));
  }
  return [...days.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, h]) => ({ d, h }));
}
const unitSummary = (end, records, extra = {}) => ({
  status: "normal", generated_at: iso(end + 75 * MIN), alerts: [], unknown: [], notes: [], quotas: [],
  states: { cloudflare: { status: "ok", data: null }, database: { status: "ok", data: null }, uptime: { status: "ok", data: null }, d1: { status: "ok", data: null } },
  application: {}, database: {}, hourly_fields: FIELDS, latency_edges: [...model.LATENCY_EDGES],
  hourly_state: { newest: iso(end), oldest: iso(end - 10 * DAY), at: iso(end + 75 * MIN) }, hourly: hourlyFrom(records), ...extra,
});
// 평범한 한 시간(관측 60분): 요청 rq·오류 er·CPU 2.5 ms/요청·접속 검사 12번 성공.
const plainHour = (rq, er = 0, extra = {}) => ({ m: 60, rq, er, cpu: rq * 2.5, cl: 0, rl: 0, fx: 0, hn: 12, hf: 0, ha: 200, hx: 260, ...extra });

const originalError = console.error, originalFetch = globalThis.fetch;
const logged = [], network = [];
console.error = (...args) => { logged.push(args.map(String).join(" ")); };
globalThis.fetch = async (input) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  network.push(url.href);
  if (url.hostname === "app.example" && url.pathname === "/health") return new Response(JSON.stringify({ alive: true, version: "fixture" }));
  if (url.hostname === "app.example" && url.pathname === "/ready") return new Response(JSON.stringify({ ready: true }));
  return new Response(JSON.stringify({ ok: false }), { status: 404 });
};

try {
  // ── 0. 판과 칸 차례 ──────────────────────────────────────────────────────────
  await section("0 판과 칸 차례", async () => {
    eq(model.MONITOR_VERSION, "2.0.1", "관제 판은 2.0.1 이다(2.0.0 종합 관제 2.0: 시간별 묶음·추세 그래프·지금 알아야 할 것 + 2.0.1 V22.9.156 화면 머리의 관리 홈 링크)");
    same(FIELDS, ["m", "rq", "er", "sr", "cpu", "cl", "rl", "arq", "aer", "acl", "fx", "dc", "dx", "cn", "cm", "mm", "db", "d1m", "rr", "rw", "ds", "hn", "hf", "ha", "hx", "yn", "yf", "ks", "ws", "kf", "wf", "ti", "tn", "df", "ac", "rc", "wc", "ae", "re"], "시간별 묶음의 칸 차례(39칸 — 검토 고침의 df·ac·rc·wc·ae·re 도 맨 뒤)는 고정이다 — 저장된 옛 줄을 같은 차례로 읽으므로 뒤에만 더한다");
    ok(Object.isFrozen(model.HOURLY_FIELDS) && Object.isFrozen(model.LATENCY_EDGES), "칸 차례와 응답 시간 구간은 바꿀 수 없는 목록이다");
    same([...model.LATENCY_EDGES], [300, 600, 1000, 1500, 2000, 3500, 5000], "응답 시간 구간: ≤300·≤600·≤1000·≤1500·≤2000·≤3500(주의선)·≤5000(카카오 제한)·그 위(8칸)");
    same([model.HOURLY_KEEP_DAYS, model.HOURLY_VIEW_DAYS, model.HOURLY_BACKFILL_DAYS, model.HOURLY_PER_RUN], [40, 32, 31, 8], "날짜 줄 40일 보관 · 화면 32일 · 처음 배포 뒤 31일 거꾸로 메움 · 한 실행 8시간");
    same([0, 300, 301, 600, 601, 3500, 3501, 5000, 5001, 60000].map(model.latencyBucket), [0, 0, 1, 1, 2, 5, 6, 6, 7, 7], "구간 경계값은 아래 칸에 든다(300 = 첫 칸, 5000 = 카카오 제한 칸, 5001 부터 마지막 칸)");
    ok(!model.failedSample({ outcome: "deferred", status: 200, db_failures: 0, at: 1000 }, 1000) && model.failedSample({ outcome: "deferred", status: 200, db_failures: 0, at: 999 }, 1000), "‘처리 중’ 표본은 10분 기준 시각보다 앞일 때만 실패로 센다");
    ok(model.failedSample({ outcome: "ok", status: 503, db_failures: 0, at: 0 }, 0) && model.failedSample({ outcome: "ok", status: 200, db_failures: 1, at: 0 }, 0) && model.failedSample({ outcome: "error", status: 200, db_failures: 0, at: 0 }, 0) && !model.failedSample({ outcome: "ok", status: 404, db_failures: 0, at: 0 }, 0), "실패 표본 = 오류 결과·HTTP 5xx·DB 실패(4xx 는 실패가 아니다)");
  });

  // ── 1. 누계 한 시간(counterHour) ─────────────────────────────────────────────
  await section("1 누계 한 시간", async () => {
    const D = Date.parse("2026-11-20T00:00:00.000Z");
    const row = (t, day, v) => ({ t, day, v });
    same(model.counterHour([row(D + 5 * MIN, D, { rq: 10 }), row(D + 60 * MIN, D, { rq: 100 })], D, ["rq"]), { m: 60, fx: 0, rq: 100 }, "UTC 0시 시간은 누계가 0 에서 시작한다(시작 끝점 = 0, 60분)");
    const h23 = D + 23 * HOUR;
    same(model.counterHour([row(h23, D, { rq: 1000 }), row(h23 + 30 * MIN, D, { rq: 1050 }), row(h23 + 55 * MIN, D, { rq: 1110 }), row(h23 + 60 * MIN, D + DAY, { rq: 5 })], h23, ["rq"]), { m: 55, fx: 0, rq: 110 }, "UTC 23시는 다음 날 0시 누계(새 날)를 쓰지 않고 23:55 까지 55분만 센다");
    const h5 = D + 5 * HOUR;
    same(model.counterHour([row(h5 + 15 * MIN, D, { rq: 100 }), row(h5 + 55 * MIN, D, { rq: 140 })], h5, ["rq"]), { m: 40, fx: 0, rq: 40 }, "시작 끝점이 15분 늦으면 관측 40분으로 낸다(화면이 45분 미만을 비운다)");
    eq(model.counterHour([row(h5 + 20 * MIN, D, { rq: 100 }), row(h5 + 60 * MIN, D, { rq: 140 })], h5, ["rq"]), null, "시작 끝점이 [h, h+15분] 안에 없으면 그 시간은 없다");
    eq(model.counterHour([row(h5, D, { rq: 100 }), row(h5 + 40 * MIN, D, { rq: 140 })], h5, ["rq"]), null, "끝 끝점이 [h+45분, h+60분] 안에 없으면 그 시간은 없다");
    eq(model.counterHour([row(h5, D - DAY, { rq: 100 }), row(h5 + 60 * MIN, D - DAY, { rq: 140 })], h5, ["rq"]), null, "다른 UTC 날짜의 누계는 쓰지 않는다");
    same(model.counterHour([row(h5 - 5 * MIN, D, { rq: 500, er: 1 }), row(h5 + 5 * MIN, D, { rq: 400, er: 2 }), row(h5 + 60 * MIN, D, { rq: 600, er: 5 })], h5, ["rq", "er"]), { m: 55, fx: 1, rq: null, er: 3 }, "시작 끝점이 바로 앞 표본보다 줄었으면(집계 수정) 그 칸만 비우고 fx = 1 — 다른 칸은 그대로 센다");
    same(model.counterHour([row(h5, D, { rq: 100 }), row(h5 + 50 * MIN, D, { rq: 300 }), row(h5 + 55 * MIN, D, { rq: 250 })], h5, ["rq"]), { m: 55, fx: 1, rq: null }, "끝 끝점이 바로 앞 표본보다 줄었으면 비운다(줄어든 값을 0 으로 고쳐 다음 시간을 부풀리지 않는다)");
    same(model.counterHour([row(h5, D, { rq: 500 }), row(h5 + 60 * MIN, D, { rq: 450 })], h5, ["rq"]), { m: 60, fx: 1, rq: null }, "끝이 시작보다 작으면 비우고 fx = 1");
    same(model.counterHour([row(h5, D, { rq: 100, er: null }), row(h5 + 60 * MIN, D, { rq: 160, er: 4 })], h5, ["rq", "er"]), { m: 60, fx: 0, rq: 60, er: null }, "한쪽 끝점 값이 없으면 그 칸만 null(집계 수정 아님)");
    same(model.counterEnd([row(h5, D, { arq: 100 }), row(h5 + 50 * MIN, D, { arq: 300 }), row(h5 + 55 * MIN, D, { arq: 250 })], h5, { ac: "arq" }), { ac: 250 }, "끝점 누계 = [h+45분, h+60분] 안의 가장 늦은 같은 날 표본 값 그대로(집계 수정으로 줄었어도 제공자의 지금 값)");
    same(model.counterEnd([row(h5 + 20 * MIN, D, { arq: 100 }), row(h5 + 60 * MIN, D, { arq: 900 })], h5, { ac: "arq" }), { ac: 900 }, "시작 끝점이 없어 증가량을 못 내는 시간에도 끝점 누계는 낸다(앞 시간 끝점이 빠져도 하루 누계가 끊기지 않는다)");
    eq(model.counterEnd([row(h5, D, { arq: 100 }), row(h5 + 40 * MIN, D, { arq: 140 })], h5, { ac: "arq" }), null, "끝 끝점이 없으면 끝점 누계도 없다");
    same(model.counterEnd([row(h23 + 55 * MIN, D, { arq: 1110 }), row(h23 + 60 * MIN, D + DAY, { arq: 5 })], h23, { ac: "arq" }), { ac: 1110 }, "UTC 23시의 끝 누계는 23:55 값이다(다음 날 0시 누계는 새 날)");
    same([model.counterEnd([row(h5 + 50 * MIN, D, { arq: 300 })], h5, { ac: "arq" }, "ae"), model.counterEnd([row(h23 + 55 * MIN, D, { rr: 9, rw: 1 })], h23, { rc: "rr", wc: "rw" }, "re")], [{ ac: 300, ae: 50 }, { rc: 9, wc: 1, re: 55 }], "끝점 누계와 함께 그 끝점이 시간 시작에서 몇 분 뒤인지(ae·re) 남긴다 — UTC 23시는 많아야 55분");
    same(model.counterEnd([row(h5 + 60 * MIN, D, { rr: 7, rw: null })], h5, { rc: "rr", wc: "rw" }), { rc: 7, wc: null }, "끝점 누계는 칸 이름을 바꿔 내고 모르는 값은 null");
    const ui = screen(Date.parse("2026-11-20T06:00:00.000Z"));
    const per = ui.json("[per60(100,60),per60(110,55),per60(100,44),per60(100,45),per60(null,60),per60(5,null)]");
    ok(per[0] === 100 && Math.abs(per[1] - 120) < 1e-9 && per[2] === null && Math.abs(per[3] - 133.333) < 0.001 && per[4] === null && per[5] === null, `화면은 관측 45분 이상만 60분으로 환산하고 45분 미만·값 없음은 비운다: ${JSON.stringify(per)}`);
    same(ui.json("[cfNote(new Map([[82800000,{m:55,fx:0}]]),82800000),cfNote(new Map([[0,{m:55,fx:0}]]),0),cfNote(new Map([[0,{m:40,fx:0}]]),0),cfNote(new Map([[0,{m:60,fx:1}]]),0),cfNote(new Map(),0)]"), [["관측 55분 → 60분으로 환산(UTC 0시 경계)"], ["관측 55분 → 60분으로 환산(앞뒤 수집이 빠짐)"], ["관측 40분 — 너무 짧아 비웠습니다"], ["Cloudflare 집계 수정으로 줄어든 칸은 비웠습니다"], ["이 시간 묶음 없음"]], "값 읽기 말풍선이 환산·비움·집계 수정·묶음 없음을 그대로 알린다(‘UTC 0시 경계’ 는 UTC 23시의 55분뿐, 그 밖의 짧은 관측은 앞뒤 수집이 빠진 것)");
    same(ui.json("[d1Note(new Map([[0,{d1m:60,rr:null,rw:5,df:1}]]),0),d1Note(new Map([[82800000,{d1m:55,rr:10,rw:11,df:0}]]),82800000),d1Note(new Map([[0,{d1m:40,rr:1,rw:1,df:0}]]),0),d1Note(new Map([[0,{d1m:null,ac:5}]]),0)]"), [["쓰기 5행", "D1 집계 수정으로 줄어든 칸은 비웠습니다"], ["쓰기 12행", "관측 55분 → 60분으로 환산(UTC 0시 경계)"], ["관측 40분 — 너무 짧아 비웠습니다"], ["D1 기록 없음"]], "D1 말풍선: 쓰기도 읽기 막대와 같은 기준(60분 환산·45분 미만 비움)이고, 집계 수정으로 비운 칸은 D1 몫으로 알린다(Cloudflare 수정과 구분)");
  });

  // ── 2. DB·접속 검사 한 시간 ────────────────────────────────────────────────
  await section("2 DB·접속 검사 한 시간", async () => {
    const h = Date.parse("2026-11-20T05:00:00.000Z");
    const rows = [];
    let total = 1000, idle = 1000;
    for (let k = 0; k <= 12; k += 1) {
      if (k) { total += 300; idle += k === 5 ? 120 : 240; }
      rows.push({ bucket: iso(h + k * 5 * MIN), b: 30e6 + k, c: 3 + (k % 4), mc: 60, ma: 6e8 - k * 1e7, mt: 1e9, ct: total, ci: idle });
    }
    const out = model.databaseHour(rows, h);
    same(out, { dc: 23.3, dx: 60, cn: 6, cm: 60, mm: 51, db: 30e6 + 11 }, "DB 한 시간: 평균 CPU = 카운터 합(20% 열한 쌍 + 60% 한 쌍), 5분 최대 = 60%, 연결 최대·마지막 한도·메모리 최대·마지막 용량은 [h, h+60분) 안의 표본만");
    const restarted = rows.map((row, k) => (k === 6 ? { ...row, ct: 10, ci: 5 } : k > 6 ? { ...row, ct: 10 + (k - 6) * 300, ci: 5 + (k - 6) * 240 } : row));
    ok(Math.abs(model.databaseHour(restarted, h).dc - 23.6) < 0.05, `DB 가 다시 시작해 카운터가 줄어든 쌍은 빼고 센다: ${model.databaseHour(restarted, h).dc}`);
    const gap = model.databaseHour([{ bucket: iso(h), ct: 1000, ci: 1000 }, { bucket: iso(h + 5 * MIN), ct: 1300, ci: 1240 }, { bucket: iso(h + 20 * MIN), ct: 2200, ci: 1420 }], h);
    const still = model.databaseHour([{ bucket: iso(h), ct: 1000, ci: 900, c: 4 }, { bucket: iso(h + 5 * MIN), ct: 1000, ci: 900, c: 4 }], h);
    ok(still && still.dc === null && still.dx === null && still.cn === 4, `카운터가 그대로인 쌍(시간이 흐르지 않은 같은 값)은 CPU 를 셀 수 없다(0 으로 나누지 않음): ${JSON.stringify(still)}`);
    same([gap.dc, gap.dx], [65, 20],"15분 비었던 쌍(80%)은 평균에는 들지만 ‘5분 최대’ 에는 넣지 않는다(10분 넘는 간격) — 평균 65%·5분 최대 20%");
    eq(model.databaseHour(rows.map((row) => ({ ...row, bucket: iso(Date.parse(row.bucket) + 2 * HOUR) })), h), null, "그 시간에 표본이 없으면 null");
    const up = [];
    for (let k = 0; k < 12; k += 1) up.push({ bucket: iso(h + k * 5 * MIN), p: "/health", ok: k === 7 ? 0 : 1, ms: k === 7 ? null : 200 + k, ru: null }, { bucket: iso(h + k * 5 * MIN), p: "/ready", ok: 1, ms: 600, ru: k % 6 ? 1 : 0 });
    same(model.uptimeHour(up, h), { hn: 12, hf: 1, ha: 205, hx: 211, yn: 2, yf: 0 }, "접속 검사 한 시간: /health 12번 중 실패 1번·평균과 최대는 잰 값만, /ready 는 30분마다 실제로 부른 것만");
    same(model.hourlyRow([null, undefined]), null, "묶을 조각이 하나도 없으면 그 시간은 쓰지 않는다");
    const merged = model.hourlyRow([{ m: 60, rq: 5, cpu: 12.345 }, { ks: [1, 0, 0, 0, 0, 0, 0, 0] }]);
    ok(merged.length === FIELDS.length && fieldsOf(merged).cpu === 12.3 && fieldsOf(merged).rq === 5 && fieldsOf(merged).dc === null && Array.isArray(fieldsOf(merged).ks), "묶음 줄은 39칸 차례 그대로, 없는 칸은 null, CPU 합은 소수 한 자리");
  });

  // ── 3. 요청 표본 묶음: D1 SQL 과 JS 가 같다 ─────────────────────────────────
  await section("3 요청 표본 묶음 SQL = JS", async () => {
    const fx = monitorDb();
    const H0 = Date.parse("2026-11-20T03:00:00.000Z");
    const rows = [];
    const add = (at, route, status, ms, outcome, kind, dbf = 0) => rows.push({ at, route, status, duration_ms: ms, outcome, sample_kind: kind, db_failures: dbf });
    [0, 300, 301, 600, 601, 1000, 1001, 1500, 1501, 2000, 2001, 3500, 3501, 5000, 5001, 12000].forEach((ms, i) => { add(H0 + i * MIN, "skill", 200, ms, "ok", "random"); add(H0 + i * MIN + 1, "web", 200, ms, "ok", "random"); });
    add(H0 + 20 * MIN, "skill", 503, 800, "ok", "random");
    add(H0 + 21 * MIN, "web", 200, 900, "error", "random");
    add(H0 + 22 * MIN, "skill", 200, 700, "ok", "random", 1);
    add(H0 + 23 * MIN, "skill", 200, 4200, "deferred", "incident");
    add(H0 + 24 * MIN, "skill", 200, 4100, "ok", "incident");
    add(H0 + 25 * MIN, "api", 500, 300, "error", "incident");
    add(H0 + 26 * MIN, "api", 200, 250, "ok", "random");
    add(H0 + 27 * MIN, "skill", 200, 999, "ok", "roundtrip");
    add(H0 - 1, "skill", 200, 100, "ok", "random");
    add(H0 + HOUR - 1, "web", 200, 100, "ok", "random");
    add(H0 + HOUR, "skill", 500, 100, "error", "random");
    add(H0 + HOUR + 5 * MIN, "skill", 200, 100, "deferred", "incident");
    add(H0 + HOUR + 58 * MIN, "skill", 200, 100, "deferred", "incident");
    const insert = fx.sqlite.prepare("INSERT INTO telemetry(id,at,route,method,status,duration_ms,db_count,db_ms,db_failures,outcome,sample_kind,slot) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)");
    rows.forEach((row, i) => insert.run(`v200-sql-${i}`, row.at, row.route, "POST", row.status, row.duration_ms, 2, 10, row.db_failures, row.outcome, row.sample_kind, `v200-sql-slot-${i}`));
    const now = H0 + 2 * HOUR + 5 * MIN;
    const result = await rollupHourly(envOf(fx, now), new Date(now), { force: true });
    ok(result.status === "ok" && result.forward === 1 && result.backward === 7, `처음 실행: 끝난 시간 하나를 앞으로, 남는 일곱 시간을 거꾸로 묶는다: ${JSON.stringify(result)}`);
    const pick = (record) => record && { ks: record.ks, ws: record.ws, kf: record.kf, wf: record.wf, ti: record.ti, tn: record.tn };
    for (const h of [H0 - HOUR, H0, H0 + HOUR]) same(pick(hourOf(fx, h)), model.telemetryHour(rows, h, now - 10 * MIN), `${iso(h).slice(11, 16)} 시간: D1 이 센 값(HOURLY_TEL)과 model.telemetryHour 가 거르기 전의 같은 표본(왕복 확인 포함)에서 같다`);
    eq(model.telemetryHour([{ at: H0 + MIN, route: "skill", status: 200, duration_ms: 100, outcome: "ok", sample_kind: "roundtrip", db_failures: 0 }], H0, 0), null, "왕복 확인 표본 한 건뿐인 시간은 JS 도 묶음이 없다(SQL 처럼 뺀다)");
    same(pick(hourOf(fx, H0)), { ks: [2, 2, 4, 2, 2, 2, 2, 2], ws: [3, 2, 3, 2, 2, 2, 2, 2], kf: 3, wf: 1, ti: 6, tn: 40 }, "경계값·5xx·오류·DB 실패·끝나지 않은 처리·기타 경로·왕복 확인 제외·시간 경계 1ms 를 손으로 센 값과 같다");
    same(pick(hourOf(fx, H0 + HOUR)), { ks: [1, 0, 0, 0, 0, 0, 0, 0], ws: [0, 0, 0, 0, 0, 0, 0, 0], kf: 2, wf: 0, ti: 3, tn: 3 }, "다음 시간: 정각 표본은 그 시간에 들고, ‘처리 중’ 표본은 묶는 때 10분이 지났을 때만 실패로 센다(05:05 에 묶으면 04:05 는 실패, 04:58 은 아직 아님)");
    const stored = hourOf(fx, H0);
    ok(stored.m === null && stored.rq === null && stored.dc === null && stored.hn === null, "5분 수집 기록이 없는 시간은 요청 표본 칸만 차고 나머지는 null 이다(0 으로 채우지 않는다)");
    fx.sqlite.close();
  });

  // ── 4. 진행 위치(rollupHourly) ─────────────────────────────────────────────
  await section("4 진행 위치", async () => {
    const fx = monitorDb();
    const put = fx.sqlite.prepare("INSERT INTO samples(source,bucket,collected_at,payload) VALUES('cloudflare',?,?,?)");
    const D = Date.parse("2026-11-20T00:00:00.000Z");
    for (let b = D + 5 * MIN; b <= D + 14 * HOUR; b += 5 * MIN) {
      const until = b - 5 * MIN, n = Math.round((until - D) / (5 * MIN)) * 10;
      const counters = { requests: n, errors: 0, subrequests: n, cpu_ms: n * 2, cpu_limit_errors: 0, resource_limit_errors: 0, observed: true };
      put.run(iso(b), iso(b), JSON.stringify({ today: counters, app: counters, period_start: iso(D), period_end: iso(until) }));
    }
    const at = (text) => Date.parse(`2026-11-20T${text}:00.000Z`);
    const env = envOf(fx, D);
    same(await rollupHourly(env, new Date(at("10:10"))), { skipped: "minute" }, "매시 15분 전에는 묶지 않는다(5분 수집이 그 시간 끝 표본을 아직 못 받았을 수 있다)");
    eq(cursorOf(fx), null, "건너뛴 실행은 진행 위치를 쓰지 않는다");
    const r1 = await rollupHourly(env, new Date(at("10:20")));
    ok(r1.status === "ok" && r1.forward === 1 && r1.backward === 7 && r1.forward + r1.backward <= model.HOURLY_PER_RUN, `처음: 09시를 앞으로, 08~02시를 거꾸로(합 8시간): ${JSON.stringify(r1)}`);
    ok(cursorOf(fx).newest === iso(at("09:00")) && cursorOf(fx).oldest === iso(at("02:00")), `진행 위치 = 가장 새 시간 09시 · 가장 옛 시간 02시: ${JSON.stringify(cursorOf(fx))}`);
    const r2 = await rollupHourly(env, new Date(at("10:25")));
    ok(r2.status === "ok" && r2.forward === 0 && r2.backward === 8 && cursorOf(fx).oldest === iso(D - 6 * HOUR), `같은 시간의 다음 실행은 남은 몫 8시간을 거꾸로만: ${JSON.stringify(r2)} ${cursorOf(fx).oldest}`);
    const r3 = await rollupHourly(env, new Date(at("11:20")));
    ok(r3.forward === 1 && r3.backward === 7 && cursorOf(fx).newest === iso(at("10:00")), `새 시간이 끝나면 그 시간을 먼저 묶는다: ${JSON.stringify(r3)}`);
    same(Object.keys(dayRow(fx, "2026-11-20")).sort(), ["h00", "h01", "h02", "h03", "h04", "h05", "h06", "h07", "h08", "h09", "h10"], "같은 날짜 줄에 시간이 따로 쌓인다(앞서 쓴 시간을 지우지 않는다 — json_insert)");
    eq(dayRow(fx, "2026-11-19"), null, "자료가 없는 시간은 쓰지 않는다(진행 위치만 지나간다)");
    const h3 = hourOf(fx, at("03:00"));
    ok(h3.m === 60 && h3.rq === 120 && h3.arq === 120 && h3.cpu === 240 && h3.ac === 480 && h3.ae === 60, `묶은 값: 5분마다 10회 → 한 시간 120회·CPU 240 ms, 04:00 끝점의 하루 누계 480회: ${JSON.stringify({ m: h3.m, rq: h3.rq, arq: h3.arq, cpu: h3.cpu, ac: h3.ac })}`);
    const rest = await rollupAll(env, at("11:20"));
    const floor = Math.floor((at("11:20") - model.HOURLY_BACKFILL_DAYS * DAY) / HOUR) * HOUR;
    ok(rest.last.status === "idle" && cursorOf(fx).oldest === iso(floor) && cursorOf(fx).newest === iso(at("10:00")), `31일 앞까지 거꾸로 메운 뒤에는 할 일이 없다(idle): ${rest.runs}번 · ${JSON.stringify(cursorOf(fx))}`);
    ok(rest.runs >= 90 && rest.runs <= 95, `31일 × 24시간 ÷ 8시간 ≈ 93번에 메운다: ${rest.runs}`);
    const forced = await rollupHourly(env, new Date(at("12:05")), { force: true });
    ok(forced.status === "ok" && forced.forward === 1 && cursorOf(fx).newest === iso(at("11:00")), `force 는 15분 전에도 묶는다(검사·수동용): ${JSON.stringify(forced)}`);
    for (const [label, value] of [["읽을 수 없는 글", "{bad"], ["정각이 아닌 시각", JSON.stringify({ newest: iso(at("09:30")), oldest: iso(at("02:00")) })], ["앞날", JSON.stringify({ newest: iso(at("23:00")), oldest: iso(at("02:00")) })], ["옛 시간이 새 시간보다 뒤", JSON.stringify({ newest: iso(at("05:00")), oldest: iso(at("09:00")) })]]) {
      fx.sqlite.prepare("INSERT INTO settings(key,value) VALUES('hourly',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(value);
      const result = await rollupHourly(env, new Date(at("13:20")));
      ok(result.status === "ok" && result.forward === 1 && result.backward === 7 && cursorOf(fx).newest === iso(at("12:00")) && cursorOf(fx).oldest === iso(at("05:00")), `진행 위치가 ${label}이면 처음처럼 다시 시작한다: ${JSON.stringify(result)} ${JSON.stringify(cursorOf(fx))}`);
    }
    fx.sqlite.prepare("UPDATE settings SET value=? WHERE key='hourly'").run(JSON.stringify({ newest: iso(at("13:00") - 40 * DAY), oldest: iso(at("13:00") - 40 * DAY) }));
    const behind = await rollupHourly(env, new Date(at("14:20")));
    const floor2 = Math.floor((at("14:20") - model.HOURLY_BACKFILL_DAYS * DAY) / HOUR) * HOUR;
    ok(behind.forward === 8 && cursorOf(fx).newest === iso(floor2 + 7 * HOUR), `40일 멈춰 있던 진행 위치는 31일 앞부터 앞으로 이어 간다: ${JSON.stringify(behind)} ${cursorOf(fx).newest}`);
    const before = JSON.stringify(cursorOf(fx));
    fx.fail = (sql) => sql.includes("FROM samples WHERE source='database'");
    const broken = await rollupHourly(env, new Date(at("14:25")));
    fx.fail = null;
    ok(broken.status === "error" && JSON.stringify(cursorOf(fx)) === before && logged.some((line) => line.startsWith("monitor hourly rollup failed")), `읽기가 실패하면 던지지 않고 진행 위치를 그대로 둔다(다음 실행이 다시): ${JSON.stringify(broken)}`);
    fx.sqlite.close();
  });

  // ── 4′. 검토 고침: 묶음 경계의 집계 수정·다시 메우기·겹친 실행 ──────────────
  await section("4′ 묶음 경계·다시 메우기·겹친 실행", async () => {
    const at = (text) => Date.parse(`2026-11-20T${text}:00.000Z`), D = at("00:00");
    const floorOf = (now) => Math.floor((now - model.HOURLY_BACKFILL_DAYS * DAY) / HOUR) * HOUR;
    // (가) 누계가 09:55 500 → 10:00 400 → 11:00 600 이면 10시는 집계 수정이다. 10시가 묶음의 첫 시간이어도(09:55 는 범위 밖) 가운데 시간일 때와 같게 비운다.
    const world4 = (newest) => {
      const fx = monitorDb();
      const d1 = fx.sqlite.prepare("INSERT INTO samples(source,bucket,collected_at,payload) VALUES('d1',?,?,?)");
      for (const [t, rr] of [["09:55", 500], ["10:00", 400], ["10:30", 450], ["11:00", 600]]) d1.run(iso(at(t)), iso(at(t)), JSON.stringify({ rows_read: rr, rows_written: 10, storage_bytes: 1, day: "2026-11-20" }));
      const cf = fx.sqlite.prepare("INSERT INTO samples(source,bucket,collected_at,payload) VALUES('cloudflare',?,?,?)");
      for (const [b, n] of [["09:55", 500], ["10:05", 400], ["10:35", 450], ["11:05", 600]]) { const c = { requests: n, errors: 0, subrequests: 0, cpu_ms: 0, cpu_limit_errors: 0, resource_limit_errors: 0, observed: true }; cf.run(iso(at(b)), iso(at(b)), JSON.stringify({ today: c, app: c, period_start: iso(D), period_end: iso(at(b) - 5 * MIN) })); }
      fx.sqlite.prepare("INSERT INTO settings(key,value) VALUES('hourly',?)").run(JSON.stringify({ newest: iso(newest), oldest: iso(floorOf(at("11:20"))) }));
      return fx;
    };
    const first = world4(at("09:00")), middle = world4(at("08:00"));
    const r1 = await rollupHourly(envOf(first, at("11:20")), new Date(at("11:20")));
    const r2 = await rollupHourly(envOf(middle, at("11:20")), new Date(at("11:20")));
    ok(r1.forward === 1 && r1.backward === 0 && r2.forward === 2 && r2.backward === 0, `10시가 묶음의 첫 시간인 실행과 가운데 시간인 실행: ${JSON.stringify([r1, r2])}`);
    const a = hourOf(first, at("10:00")), b = hourOf(middle, at("10:00"));
    ok(a && a.rr === null && a.df === 1 && a.rw === 0 && a.re === 60 && a.d1m === 60 && a.rc === 600 && a.wc === 10, `D1: 시작점(10:00 400)이 범위 밖의 바로 앞 표본(09:55 500)보다 줄었으면 읽기 칸을 비우고 df = 1, 끝점 누계는 그대로: ${JSON.stringify(a && { rr: a.rr, df: a.df, rw: a.rw, rc: a.rc, wc: a.wc })}`);
    ok(a && a.rq === null && a.fx === 1 && a.er === 0 && a.ae === 60 && a.m === 60 && a.ac === 600, `Cloudflare: 직전 수집(10:00)이 빠져 범위 밖(09:55)이 바로 앞 표본이어도 집계 수정을 본다: ${JSON.stringify(a && { rq: a.rq, fx: a.fx, er: a.er, ac: a.ac })}`);
    same(a, b, "같은 10시는 묶음의 첫 시간이든 가운데 시간이든 같은 값이다");
    first.sqlite.close(); middle.sqlite.close();
    // (나) 진행 위치가 깨져 처음부터 다시 메워도 이미 쓴 시간은 그대로다: 요청 표본(7일 보관)이 지워진 뒤에도 응답 시간 분포를 빈 값으로 덮지 않는다.
    const keep = monitorDb();
    const H1 = at("03:00");
    const tel = keep.sqlite.prepare("INSERT INTO telemetry(id,at,route,method,status,duration_ms,db_count,db_ms,db_failures,outcome,sample_kind,slot) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)");
    [250, 700, 6000].forEach((ms, i) => tel.run(`v200-keep-${i}`, H1 + (i + 1) * MIN, "skill", "POST", 200, ms, 1, 1, 0, "ok", "random", `v200-keep-slot-${i}`));
    keep.sqlite.prepare("INSERT INTO samples(source,bucket,collected_at,payload) VALUES('uptime',?,?,?)").run(iso(H1 + 10 * MIN), iso(H1 + 10 * MIN), JSON.stringify({ checks: [{ path: "/health", ok: true, duration_ms: 200 }] }));
    const keepEnv = envOf(keep, at("05:20"));
    await rollupHourly(keepEnv, new Date(at("05:20")));
    const written = hourOf(keep, H1);
    ok(written && JSON.stringify(written.ks) === "[1,0,1,0,0,0,0,1]" && written.hn === 1, `처음 묶음: 03시 요청 표본 분포와 접속 검사: ${JSON.stringify(written && { ks: written.ks, hn: written.hn })}`);
    keep.sqlite.prepare("DELETE FROM telemetry").run();
    keep.sqlite.prepare("UPDATE settings SET value='{bad' WHERE key='hourly'").run();
    const again = await rollupHourly(keepEnv, new Date(at("05:20")));
    ok(again.status === "ok" && again.backward >= 1, `진행 위치가 깨져 처음부터 다시 메운다(03시를 다시 지난다): ${JSON.stringify(again)}`);
    same(hourOf(keep, H1), written, "다시 메운 03시는 처음 값 그대로다(요청 표본이 지워진 뒤라도 응답 시간 분포·실패 수를 빈 값으로 덮지 않는다 — json_insert)");
    keep.sqlite.close();
    // (다) 겹친 예약 실행: 앞 실행(10:20)이 진행 위치를 읽은 뒤 뒤 실행(11:20)이 먼저 앞으로 나가 끝나면, 앞 실행은 진행 위치를 되돌리지 않는다.
    const race = monitorDb();
    race.sqlite.prepare("INSERT INTO settings(key,value) VALUES('hourly',?)").run(JSON.stringify({ newest: iso(at("08:00")), oldest: iso(floorOf(at("10:20"))) }));
    let overlapped = null;
    const slowDb = { prepare: (sql) => race.db.prepare(sql), async batch(statements) { if (!overlapped) overlapped = await rollupHourly(envOf(race, at("11:20")), new Date(at("11:20"))); return race.db.batch(statements); } };
    const slow = await rollupHourly(envOf(race, at("10:20"), { MONITOR_DB: slowDb }), new Date(at("10:20")));
    ok(overlapped && overlapped.status === "ok" && !("cursor" in overlapped) && cursorOf(race).newest === iso(at("10:00")), `뒤 실행이 먼저 10시까지 묶었다: ${JSON.stringify(overlapped)} ${JSON.stringify(cursorOf(race))}`);
    ok(slow.status === "ok" && slow.cursor === "kept", `앞 실행은 읽은 뒤 진행 위치가 바뀐 것을 보고 쓰지 않았다(비교 후 쓰기): ${JSON.stringify(slow)} ${JSON.stringify(cursorOf(race))}`);
    const next = await rollupHourly(envOf(race, at("12:20")), new Date(at("12:20")));
    ok(next.status === "ok" && !("cursor" in next) && cursorOf(race).newest === iso(at("11:00")), `겹치지 않은 다음 실행은 그대로 나아간다: ${JSON.stringify(next)} ${JSON.stringify(cursorOf(race))}`);
    race.sqlite.close();
    // (라) 늦게 시작한 앞 회차: 뒤 회차(11:20)가 진행 위치를 쓴 뒤에야 10:55 회차(now = 예정 시각)가 처음 읽으면, 손상으로 보고 처음부터 다시 잡지 않고 건너뛴다.
    const behindDb = monitorDb();
    behindDb.sqlite.prepare("INSERT INTO settings(key,value) VALUES('hourly',?)").run(JSON.stringify({ newest: iso(at("08:00")), oldest: iso(floorOf(at("10:20"))) }));
    const later = await rollupHourly(envOf(behindDb, at("11:20")), new Date(at("11:20")));
    const kept = behindDb.sqlite.prepare("SELECT value FROM settings WHERE key='hourly'").get().value;
    const tardy = await rollupHourly(envOf(behindDb, at("10:55")), new Date(at("10:55")));
    ok(later.status === "ok" && cursorOf(behindDb).newest === iso(at("10:00")) && tardy.status === "behind" && behindDb.sqlite.prepare("SELECT value FROM settings WHERE key='hourly'").get().value === kept, `뒤 회차가 쓴 진행 위치(10시)는 늦게 시작한 10:55 회차가 되돌리지 않는다(거꾸로 메운 위치도 그대로): ${JSON.stringify([later, tardy, cursorOf(behindDb)])}`);
    // 앞날 진행 위치라도 그것을 쓴 회차 시각(at)이 이 회차보다 앞이거나 6시간 넘게 뒤면 손상이다 — 처음부터 다시 잡는다.
    for (const [label, wrote] of [["at 이 이 회차보다 앞", at("09:00")], ["at 이 6시간 넘게 뒤", at("23:00")]]) {
      behindDb.sqlite.prepare("UPDATE settings SET value=? WHERE key='hourly'").run(JSON.stringify({ newest: iso(at("22:00")), oldest: iso(floorOf(at("10:20"))), at: iso(wrote) }));
      const fixed = await rollupHourly(envOf(behindDb, at("12:20")), new Date(at("12:20")));
      ok(fixed.status === "ok" && cursorOf(behindDb).newest === iso(at("11:00")), `${label}: 앞날 진행 위치(22시)는 손상으로 보고 처음부터 다시 잡는다: ${JSON.stringify([fixed, cursorOf(behindDb)])}`);
    }
    behindDb.sqlite.close();
  });

  // ── 5. 보관과 정리 ─────────────────────────────────────────────────────────
  await section("5 보관과 정리", async () => {
    const fx = monitorDb();
    const D0 = Date.parse("2026-11-20T00:00:00.000Z");
    const put = fx.sqlite.prepare("INSERT INTO samples(source,bucket,collected_at,payload) VALUES(?,?,?,?)");
    for (const day of ["2026-10-10", "2026-10-11", "2026-10-12", "2026-11-19"]) put.run("hourly", day, iso(D0 - DAY), JSON.stringify({ h01: [60] }));
    put.run("uptime", iso(D0 - 31 * DAY), iso(D0 - 31 * DAY), "{}");
    put.run("uptime", iso(D0 - 29 * DAY), iso(D0 - 29 * DAY), "{}");
    put.run("usage", "2024-10", iso(D0 - 700 * DAY), "{}");
    put.run("usage", "2025-01", iso(D0 - 600 * DAY), "{}");
    const jobs = [];
    await monitor.scheduled({ scheduledTime: D0 }, envOf(fx, D0, { APP_ORIGIN: "https://app.example" }), { waitUntil: (job) => jobs.push(job) });
    await Promise.allSettled(jobs);
    const left = fx.sqlite.prepare("SELECT source,bucket FROM samples WHERE source IN ('hourly','usage') OR (source='uptime' AND bucket < ?) ORDER BY source,bucket").all(iso(D0 - 20 * DAY)).map((row) => `${row.source}:${row.bucket.slice(0, 10)}`);
    same(left, ["hourly:2026-10-11", "hourly:2026-10-12", "hourly:2026-11-19", "uptime:2026-10-22", "usage:2025-01"], "0시 정리: 시간별 날짜 줄은 40일(10-11 부터 남김), 5분 기록은 30일, 이용 현황은 24개월");
    eq(fx.ran.filter((sql) => sql.startsWith("DELETE FROM samples")).length, 1, "정리는 같은 DELETE 문장 하나로 한다(시간별 줄을 지우는 문장을 따로 더하지 않는다)");
    ok(network.every((url) => new URL(url).hostname === "app.example"), `예약 실행이 바깥으로 나가지 않는다(접속 검사는 시험 주소로만): ${[...new Set(network.map((url) => new URL(url).hostname))].join(",")}`);
    fx.sqlite.close();
  });

  // ── 5′. 예약 실행: 이용 현황을 물은 실행은 묶지 않는다 ─────────────────────
  await section("5′ 예약 실행", async () => {
    const fx = monitorDb();
    const t = Date.parse("2026-11-20T10:20:00.000Z");
    seedWorld(fx, t, { days: 1 });
    const run = async (at) => { const jobs = []; await monitor.scheduled({ scheduledTime: at }, envOf(fx, at, { APP_ORIGIN: "https://app.example" }), { waitUntil: (job) => jobs.push(job) }); await Promise.allSettled(jobs); };
    await run(t);
    eq(cursorOf(fx), null, "이용 현황을 실제로 물은 실행(55분마다)은 시간별 묶음을 건너뛴다(한 실행의 CPU 를 겹쳐 쓰지 않는다)");
    await run(t + 5 * MIN);
    ok(cursorOf(fx)?.newest === iso(Date.parse("2026-11-20T09:00:00.000Z")), `다음 실행(이용 현황 건너뜀)은 묶는다: ${JSON.stringify(cursorOf(fx))}`);
    fx.sqlite.close();
  });

  // ── 6. /api/summary 잇기와 알림 범위 ────────────────────────────────────────
  const NOW = Date.parse("2026-11-20T06:37:00.000Z");
  const world = monitorDb();
  seedWorld(world, NOW);
  const worldEnv = envOf(world, NOW);
  const cpuRuns = [];
  for (let runs = 0; runs < 300; runs += 1) {
    const t0 = performance.now(), db0 = world.dbMs;
    const result = await rollupHourly(worldEnv, new Date(NOW));
    cpuRuns.push({ ms: performance.now() - t0 - (world.dbMs - db0), written: result.written || 0 });
    if (result.status !== "ok") break;
  }
  let data = null;
  await section("6 /api/summary", async () => {
    // 화면 답 경로의 정렬을 센다(Codex 재검토 11): 10개 넘는 숫자 배열을 정렬할 때마다 그 값들을 적어 두고, 아래에서 카카오·웹 표본과 견준다.
    const realSort = Array.prototype.sort, sortLog = [];
    Array.prototype.sort = function (...args) { if (this.length >= 10 && this.every((v) => typeof v === "number")) sortLog.push(realSort.call([...this], (x, y) => x - y).join(",")); return realSort.apply(this, args); };
    let answer; try { answer = await apiSummary(worldEnv, NOW); } finally { Array.prototype.sort = realSort; }
    const { response, text } = answer;
    eq(response.status, 200, "/api/summary 가 답한다");
    const health = await monitor.fetch(new Request("https://monitor.example/health"), worldEnv, {});
    same(["cache-control", "x-content-type-options", "referrer-policy", "x-frame-options", "content-type"].map((name) => response.headers.get(name)), ["cache-control", "x-content-type-options", "referrer-policy", "x-frame-options", "content-type"].map((name) => health.headers.get(name)), "이어 붙인 답도 다른 JSON 답과 같은 머리글(no-store·nosniff·no-referrer·DENY·JSON)이다");
    data = JSON.parse(text);
    ok(Array.isArray(data.hourly) && !Object.hasOwn(data, "hourly_json"), "날짜 줄 글자열은 해석하지 않고 \"hourly\" 칸으로 잇는다(hourly_json 칸은 답에 없다)");
    const stored = world.sqlite.prepare("SELECT bucket,payload FROM samples WHERE source='hourly' AND bucket >= ? ORDER BY bucket").all(iso(NOW - model.HOURLY_VIEW_DAYS * DAY).slice(0, 10)).map((row) => ({ d: row.bucket, h: JSON.parse(row.payload) }));
    same(data.hourly, stored, "답의 날짜 줄 = 저장된 최근 32일 날짜 줄(날짜 차례)");
    ok(data.hourly.length >= 9 && data.hourly.length <= 11, `9일 치 기록 → 날짜 줄 10개 안팎: ${data.hourly.length}`);
    same([data.hourly_fields, data.latency_edges], [FIELDS, [...model.LATENCY_EDGES]], "화면은 칸 차례와 응답 시간 구간을 답에서 받는다");
    const floor = Math.floor((NOW - model.HOURLY_BACKFILL_DAYS * DAY) / HOUR) * HOUR;
    ok(data.hourly_state && data.hourly_state.newest === iso(Math.floor(NOW / HOUR) * HOUR - HOUR) && data.hourly_state.oldest === iso(floor), `진행 위치(가장 새·옛 시간)를 함께 싣는다: ${JSON.stringify(data.hourly_state)}`);
    const ap = data.application;
    ok(Array.isArray(ap.points) && ap.points.length > 50 && ap.points.length <= 600 && Number.isInteger(ap.web_random_samples) && Number.isInteger(ap.failure_count) && typeof ap.skill_p50_ms === "number", `화면 전용 칸: 응답 시간 점(600개까지)·웹 표본 수·실패 수·카카오 가운데값: ${ap.points?.length}`);
    ok(ap.points.every((p) => Array.isArray(p) && p.length === 7 && Number.isFinite(p[0]) && ["skill", "web", "api", "other"].includes(p[1]) && Number.isFinite(p[2])), "응답 시간 점은 [시각, 경로, ms, HTTP, 결과, 표본 종류, 실패] 일곱 칸 — 사람·가계부·말 글은 없다");
    const sampled = world.sqlite.prepare("SELECT route,duration_ms,sample_kind FROM telemetry WHERE at >= ? AND sample_kind<>'roundtrip' ORDER BY at DESC LIMIT 1000").all(NOW - DAY);
    const durations = (route) => sampled.filter((e) => e.sample_kind === "random" && e.route === route).map((e) => e.duration_ms);
    same([ap.skill_p95_ms, ap.skill_p50_ms, ap.web_p95_ms, ap.web_p50_ms], [model.percentile(durations("skill")), model.percentile(durations("skill"), 0.5), model.percentile(durations("web")), model.percentile(durations("web"), 0.5)], "p95·가운데값은 경로마다 한 번 정렬한 표본에서 읽어도 따로 정렬한 값과 같다");
    const nearest = (values, p) => { const v = [...values].sort((x, y) => x - y); return v.length < 30 ? null : v[Math.max(0, Math.ceil(v.length * p) - 1)]; };
    same([ap.skill_p95_ms, ap.skill_p50_ms, ap.web_p95_ms, ap.web_p50_ms], [nearest(durations("skill"), 0.95), nearest(durations("skill"), 0.5), nearest(durations("web"), 0.95), nearest(durations("web"), 0.5)], "p95·가운데값 = 검사 안에서 따로 정렬해 고른 가장 가까운 순위 값(model 을 거치지 않은 계산)");
    const sortKey = (list) => realSort.call([...list], (x, y) => x - y).join(",");
    const skillSorts = sortLog.filter((k) => k === sortKey(durations("skill"))).length, webSorts = sortLog.filter((k) => k === sortKey(durations("web"))).length;
    ok(durations("skill").length >= 30 && durations("web").length >= 10 && sortKey(durations("skill")) !== sortKey(durations("web")) && skillSorts === 1 && webSorts === 1, `화면 답을 만드는 경로에서 카카오·웹 표본을 각각 한 번만 정렬한다(p95·가운데값을 한 번에 — 카카오 ${skillSorts}번·웹 ${webSorts}번, 표본 ${durations("skill").length}·${durations("web").length}건)`);
    const sortOf = Array.prototype.sort; let sorts = 0;
    Array.prototype.sort = function (...args) { sorts += 1; return sortOf.apply(this, args); };
    let picked; try { picked = model.percentiles(Array.from({ length: 40 }, (_, i) => 40 - i), [0.95, 0.5]); } finally { Array.prototype.sort = sortOf; }
    ok(sorts === 1 && JSON.stringify(picked) === "[38,20]", `percentiles 는 값 목록을 한 번만 정렬하고(정렬 ${sorts}번) 1~40 의 p95 = 38·가운데값 = 20: ${JSON.stringify(picked)}`);
    ok(ap.skill_p95_ms >= ap.skill_p50_ms && ap.web_p95_ms >= ap.web_p50_ms, `p95 ≥ 가운데값: ${[ap.skill_p95_ms, ap.skill_p50_ms, ap.web_p95_ms, ap.web_p50_ms].join(",")}`);
    const startAt = world.ran.length;
    const alerting = await summary(worldEnv, NOW, { alerting: true });
    ok(alerting.hourly_json === null && alerting.hourly_fields === null && alerting.latency_edges === null && alerting.hourly_state === null, "알림 판정 범위는 시간별 묶음을 싣지 않는다");
    ok(["points", "web_random_samples", "failure_count", "skill_p50_ms", "web_p50_ms"].every((key) => !Object.hasOwn(alerting.application, key)), "알림 판정 범위의 application 에는 화면 전용 칸이 없다(알림 비교 값이 그대로)");
    ok(!world.ran.slice(startAt).some((sql) => sql.includes("source='hourly'")), "알림 판정은 시간별 날짜 줄을 읽지 않는다(D1 읽기 늘리지 않음)");
    world.sqlite.prepare("INSERT INTO samples(source,bucket,collected_at,payload) VALUES('hourly','2026-11-01',?, 'not json')").run(iso(NOW));
    const broken = await apiSummary(worldEnv, NOW);
    let parsed = null; try { parsed = JSON.parse(broken.text); } catch (_) { parsed = null; }
    ok(parsed && !parsed.hourly.some((row) => row.d === "2026-11-01"), "깨진 날짜 줄은 건너뛰고 답은 그대로 JSON 이다(json_valid)");
    world.sqlite.prepare("DELETE FROM samples WHERE source='hourly' AND bucket='2026-11-01'").run();
    const big = monitorDb();
    const full = FIELDS.map((key) => (key === "ks" || key === "ws" ? [123, 456, 789, 321, 210, 98, 7, 3] : 123456.7));
    const day0 = Date.parse("2026-11-20T00:00:00.000Z");
    for (let d = 0; d <= model.HOURLY_VIEW_DAYS + 2; d += 1) {
      const h = {}; for (let k = 0; k < 24; k += 1) h[`h${String(k).padStart(2, "0")}`] = full;
      big.sqlite.prepare("INSERT INTO samples(source,bucket,collected_at,payload) VALUES('hourly',?,?,?)").run(iso(day0 - d * DAY).slice(0, 10), iso(day0), JSON.stringify(h));
    }
    const bigAnswer = await apiSummary(envOf(big, NOW), NOW);
    const bigData = JSON.parse(bigAnswer.text);
    ok(bigData.hourly.length === model.HOURLY_VIEW_DAYS + 1 && bigAnswer.text.length < 340000, `화면 창은 32일(+오늘) 날짜 줄만 싣고(그 앞 이틀은 뺀다), 모든 칸이 차도 답 크기 340 KB 미만: ${bigData.hourly.length}줄 · ${bigAnswer.text.length} B`);
    big.sqlite.close();
  });

  // ── 7. 화면 ────────────────────────────────────────────────────────────────
  await section("7 화면", async () => {
    ok(data, "6절의 답으로 화면을 그린다");
    const ui = screen(NOW);
    const html24 = ui.render(data);
    const keys24 = figures(html24).map((item) => item.key);
    same(keys24, ["k-req", "k-err", "k-hist", "k-cpu", "k-db", "k-health", "req", "err", "acct", "lat", "cpu", "health", "dbcpu", "conn", "mem", "size", "d1"], `24시간 보기: 핵심 지표 작은 그래프 여섯 + 트래픽 셋 + 성능 셋 + DB·저장소 다섯: ${keys24.join(",")}`);
    eq((html24.match(/<article class="kpi">/g) || []).length, 6, "핵심 지표 카드 여섯(앱 요청·오류율·카카오 p95·요청당 CPU·DB CPU·접속 검사)");
    const order = ["insTitle", 'aria-label="핵심 지표"', "trendTitle", 'id="quotas"', 'id="states"'].map((part) => html24.indexOf(part));
    ok(html24.indexOf('<section class="hero ') === html24.indexOf("<section") && order.every((value, i) => value > 0 && (i === 0 || value > order[i - 1])), `화면 차례: 맨 위 요약 → 지금 알아야 할 것 → 핵심 지표 → 추세 → 한도 → … → 수집 연결 상태: ${order.join(",")}`);
    for (const item of figures(html24)) {
      if (item.mini) { ok(item.body.includes('<div class="plot" aria-hidden="true">') && !item.body.includes("tabindex"),`${item.key}: 작은 그래프는 화면 읽기에서 숨기고(값은 카드 글에) 초점을 받지 않는다`); continue; }
      const label = (item.body.match(/<svg [^>]*role="img" aria-label="([^"]*)"/) || [])[1] || "";
      ok(label.length > 10 && !BROKEN.test(label), `${item.key}: 그래프에 대체 글(aria-label)이 있다: ${label.slice(0, 80)}`);
      ok(item.body.includes('tabindex="0" role="group"') && item.body.includes('<details class="tview" data-table="'), `${item.key}: 키보드로 값을 읽고(tabindex 0) 숫자 표를 열 수 있다`);
    }
    ok(figureOf(html24, "req").body.includes('<ul class="legend">') && figureOf(html24, "req").body.includes("평소 범위(지난 7일 같은 시각의 가운데 50%)") && figureOf(html24, "req").body.includes('class="bd s1"'), "앱 요청 그래프: 지난 7일 같은 시각의 평소 범위 띠와 범례");
    ok(!figureOf(html24, "conn").body.includes('<ul class="legend">'), "계열 하나뿐인 그래프에는 범례 상자가 없다(제목이 이름)");
    const ticks = [...figureOf(html24, "err").body.matchAll(/text-anchor="end">([^<]*)<\/text>/g)].map((m) => m[1]);
    ok(ticks.length >= 2 && ticks.every((label) => /^\d+$/.test(label)), `세는 값(오류 횟수) 축은 정수 눈금이다: ${ticks.join(",")}`);
    const sizeTicks = [...figureOf(html24, "size").body.matchAll(/text-anchor="end">([^<]*)<\/text>/g)].map((m) => m[1]);
    ok(sizeTicks.length >= 2 && sizeTicks.every((label) => /^\d+M$/.test(label)) && sizeTicks.includes("10M"), `DB 용량 축은 MiB 정수 눈금(10M 간격): ${sizeTicks.join(",")}`);
    ok(html24.includes('data-range="24h" aria-pressed="true"') && html24.includes('data-range="7d" aria-pressed="false"'), "기간 단추는 지금 고른 것만 눌린 상태다");
    const all24 = textOf(html24);
    ok(!BROKEN.test(all24), `24시간 화면 글에 NaN·undefined·‘확인 불가 ms’ 가 없다: ${(all24.match(BROKEN) || [""])[0]}`);
    const tips = ui.json("Object.values(charts).flatMap(c=>{const n=c.points?c.points.length:c.slots.length,out=[];for(let i=0;i<n;i++){const r=tipRows(c,i);out.push(r.title,...r.rows.map(x=>x.name+' '+x.value),...r.extra);}return out;})");
    ok(tips.length > 300 && !tips.some((line) => BROKEN.test(String(line))), `모든 값 읽기 말풍선(${tips.length}줄)에 NaN·undefined 가 없다`);
    const tables = ui.run("Object.values(charts).filter(c=>!c.mini).map(c=>tableOf(c)).join('')");
    ok(tables.includes("<table") && !BROKEN.test(textOf(tables)), "숫자 표(필요할 때 만든다)에 NaN·undefined 가 없다");
    const tip = ui.json("tipRows(Object.values(charts).find(c=>c.key==='req'),23)");
    ok(tip.rows.some((row) => row.name === "평소 범위") && tip.rows.some((row) => row.name === "평소 가운데값"), "말풍선의 띠 줄은 범례와 같은 이름(평소 범위)으로 시작한다");
    for (const [range, keys, title] of [["7d", ["req", "err", "acct", "lat", "cpu", "health", "dbcpu", "conn", "mem", "size", "d1"], "응답 시간 · 하루 백분위"], ["30d", ["req", "err", "acct", "lat", "cpu", "health", "dbcpu", "conn", "mem", "size", "d1"], "하루 앱 요청 수"]]) {
      const html = ui.render(data, `view='${range}'`);
      same(figures(html).filter((item) => !item.mini).map((item) => item.key), keys, `${range} 보기도 같은 그래프 열하나를 그린다`);
      ok(html.includes(`data-range="${range}" aria-pressed="true"`) && textOf(html).includes(title), `${range} 보기: 단추가 눌리고 그 기간의 그래프(${title})로 바뀐다`);
      ok(!BROKEN.test(textOf(html)) && !BROKEN.test(ui.run("Object.values(charts).filter(c=>!c.mini).map(c=>tableOf(c)).join('')")), `${range} 보기 글과 숫자 표에 NaN·undefined 가 없다`);
    }
    ui.run("view='24h'");
    const empty = await apiSummary(envOf(monitorDb(), NOW), NOW);
    const emptyHtml = ui.render(JSON.parse(empty.text));
    const emptyText = textOf(emptyHtml);
    ok(!BROKEN.test(emptyText), `수집 기록이 하나도 없을 때도 NaN·undefined·‘확인 불가 ms’ 가 없다: ${(emptyText.match(BROKEN) || [""])[0]}`);
    const top = textOf(emptyHtml.slice(0, emptyHtml.indexOf('id="trendTitle"')));
    ok(!ZERO_PERCENT.test(top), `모르는 값을 0% 로 보이지 않는다(맨 위·지금 알아야 할 것·핵심 지표): ${(top.match(ZERO_PERCENT) || [""])[0]}`);
    ok(emptyText.includes("시간별 그래프를 준비하고 있습니다") && emptyText.includes("시간별 묶음이 아직 없습니다") && emptyText.includes("연결 확인 불가") && !emptyText.includes("확인 불가 / 확인 불가"), "묶음이 없으면 준비 중이라고 알리고, DB 연결 수를 모르면 ‘연결 확인 불가’ 로 적는다");
    const bad = JSON.parse(JSON.stringify(data));
    bad.alerts = [{ status: "warning", title: "<img src=x onerror=alert(1)>", message: "<script>alert(2)</script>" }];
    bad.application.points = [[NOW - 30 * MIN, "skill", 1500, 500, "<b>x</b>", "i", 1], ...bad.application.points];
    bad.hourly = [...bad.hourly, { d: "2026-11-19<svg onload=alert(3)>", h: { h01: [60] } }, { d: bad.hourly[bad.hourly.length - 1].d, h: { h99: ["<i>"], hx1: [1], h02: FIELDS.map(() => "<i>x</i>") } }];
    const badHtml = ui.render(bad);
    ok(!badHtml.includes("<img src=x") && !badHtml.includes("<script>alert") && !badHtml.includes("<svg onload") && badHtml.includes("&lt;img src=x onerror=alert(1)&gt;"), "서버 경고 제목·설명은 글로만 보인다(이스케이프)");
    const latTable = ui.run("tableOf(Object.values(charts).find(c=>c.key==='lat'))");
    ok(latTable.includes("&lt;b&gt;x&lt;/b&gt;") && !latTable.includes("<b>x</b>"), "응답 시간 점의 결과 글은 숫자 표에서 이스케이프된다");
    const script = dashboardHtml("/ops-monitor").match(/<script>([\s\S]*?)<\/script>/)[1];
    const showSource = bodyOf(script, "function show(fig,c,i,speak){");
    ok(showSource.length > 400 && showSource.includes("textContent") && showSource.includes("createTextNode") && !showSource.includes("innerHTML"), `값 읽기 말풍선과 화면 읽기 글은 textContent 로만 채운다(innerHTML 없음): ${showSource.length} 자`);
    ok(!BROKEN.test(textOf(badHtml)) && !badHtml.includes("<i>x</i>"), `이상한 날짜 줄(날짜가 아닌 글·없는 시간 칸·숫자 대신 글)은 건너뛰거나 값 없음으로 읽는다: ${(textOf(badHtml).match(BROKEN) || [""])[0]}`);
    const badTips = ui.json("Object.values(charts).flatMap(c=>{const n=c.points?c.points.length:c.slots.length,out=[];for(let i=0;i<n;i++){const r=tipRows(c,i);out.push(r.title,...r.rows.map(x=>x.name+' '+x.value),...r.extra);}return out;})");
    ok(!badTips.some((line) => BROKEN.test(String(line)) || String(line).includes("<i>")), `숫자 대신 글이 든 시간의 말풍선에도 NaN·글이 나오지 않는다: ${badTips.find((line) => BROKEN.test(String(line)) || String(line).includes("<i>")) || ""}`);
  });

  // ── 7′. 지금 알아야 할 것·핵심 지표(손으로 만든 날짜 줄) ──────────────────────
  await section("7′ 지금 알아야 할 것", async () => {
    const end = Date.parse("2026-11-20T05:00:00.000Z");
    const week = (fill) => { const records = new Map(); for (let t = end - 9 * DAY; t <= end; t += HOUR) records.set(t, fill(t)); return records; };
    const ui = screen(end + 75 * MIN);
    const insights = (records, extra = {}) => ui.json("opsInsights(__d,decodeHourly(__d))", unitSummary(end, records, extra));
    const calm = week(() => plainHour(200));
    const good = insights(calm);
    ok(good.length === 1 && good[0].sev === "good" && good[0].title === "지금 대응할 문제는 보이지 않습니다" && good[0].detail.includes("최근 24시간 요청 4,800회"), `문제가 없으면 정상 한 줄과 24시간 요약: ${JSON.stringify(good)}`);
    const spike = new Map(calm); spike.set(end, plainHour(200, 12));
    const critical = insights(spike);
    ok(critical[0].sev === "critical" && critical[0].title === "최근 1시간 런타임 오류율 6%", `최근 1시간 요청 100회·오류 3회 이상에서 5% 넘으면 긴급: ${JSON.stringify(critical[0])}`);
    const warn = new Map(calm); warn.set(end, plainHour(200, 4));
    eq(insights(warn)[0].sev, "warning", "1% 넘고 5% 아래면 주의");
    const small = new Map(calm); small.set(end, plainHour(50, 10));
    ok(!insights(small).some((item) => item.title.includes("런타임 오류율")), "요청이 100회 미만인 시간은 오류율로 판정하지 않는다(24시간 합도 1% 아래)");
    const deduped = insights(spike, { alerts: [{ status: "warning", title: "앱 Worker 런타임 오류(오늘)", message: "서버 경고" }] });
    ok(deduped.filter((item) => item.title.includes("런타임 오류")).length === 1 && deduped[0].title === "앱 Worker 런타임 오류(오늘)" && deduped[0].sev === "critical" && deduped[0].detail.startsWith("서버 경고 · 최근 1시간 런타임 오류율 6% — 요청 200회 중 12회 · "), `서버 경고가 같은 것을 말하면 한 줄로 합치고(서버 제목), 등급은 더 높은 화면 판정(긴급)을 쓰고 측정값을 설명 뒤에 붙인다: ${JSON.stringify(deduped.map((item) => item.title))}`);
    const drop = new Map(calm); drop.set(end, plainHour(40)); drop.set(end - HOUR, plainHour(40));
    ok(insights(drop).some((item) => item.sev === "warning" && item.title === "요청이 2시간째 평소의 절반 아래입니다"), "평소 가운데값(30회 이상)의 절반 아래가 두 시간 이어지면 주의");
    const one = new Map(calm); one.set(end, plainHour(40));
    ok(!insights(one).some((item) => item.title.includes("평소의 절반")), "한 시간만 낮으면 알리지 않는다");
    const quiet = week(() => plainHour(20)); quiet.set(end, plainHour(5)); quiet.set(end - HOUR, plainHour(5));
    ok(!insights(quiet).some((item) => item.title.includes("평소의 절반")), "평소가 30회 아래인 시간대는 줄어도 알리지 않는다(작은 서비스의 흔들림)");
    const burst = new Map(calm); burst.set(end, plainHour(500));
    ok(insights(burst).some((item) => item.sev === "info" && item.title === "최근 1시간 요청이 평소보다 많습니다"), "평소 범위 위쪽의 두 배를 넘으면(100회 이상) 참고로 알린다");
    const grown = week((t) => plainHour(t > end - DAY ? 300 : 200));
    ok(insights(grown).some((item) => item.sev === "info" && item.title.startsWith("요청이 지난주 같은 24시간보다 늘었습니다")), "지난주 같은 24시간보다 30% 넘게(10회 이상) 달라지면 참고로 알린다");
    const late = insights(calm, { generated_at: iso(end + 4 * HOUR) });
    ok(late.some((item) => item.sev === "unknown" && item.title === "시간별 그래프가 늦습니다"), "마지막 묶음이 3시간 20분 넘게 늦으면 알린다");
    const stale = insights(calm, { states: { cloudflare: { status: "stale", data: null }, database: { status: "ok", data: null }, uptime: { status: "ok", data: null }, d1: { status: "ok", data: null } } });
    ok(stale.some((item) => item.sev === "unknown" && item.title === "수집되지 않는 항목이 있습니다" && item.detail.includes("Cloudflare 사용량")), "수집이 멈춘 항목을 알린다");
    const mixed = insights(spike, { alerts: [{ status: "upgrade", title: "요금제 전환 검토", message: "" }], states: { cloudflare: { status: "stale", data: null }, database: { status: "ok", data: null }, uptime: { status: "ok", data: null }, d1: { status: "ok", data: null } } });
    ok(["critical", "upgrade", "unknown"].every((sev) => mixed.some((item) => item.sev === sev)), `차례 검사에 긴급·전환 검토·확인 불가가 모두 있다: ${mixed.map((item) => item.sev).join(",")}`);
    const rank = { critical: 0, warning: 1, upgrade: 1, unknown: 2, info: 3, good: 4 };
    ok(mixed.every((item, i) => i === 0 || rank[mixed[i - 1].sev] <= rank[item.sev]), `긴급 → 주의·전환 검토 → 확인 불가 → 참고 차례: ${mixed.map((item) => item.sev).join(",")}`);
    const kpi = textOf(ui.run("kpiHtml(__d,decodeHourly(__d))", unitSummary(end, week((t) => plainHour(t > end - DAY ? 120 : 100)))));
    ok(kpi.includes("▲ 20% · 지난주 같은 24시간 2,400회") && kpi.includes("2,880회"), `핵심 지표: 최근 24시간 2,880회와 지난주 같은 24시간 대비: ${kpi.slice(0, 120)}`);
    // 분모: 오류 수·CPU 를 모르는 시간(집계 수정으로 비운 칸)의 요청은 오류율·요청당 CPU 의 분모에 넣지 않는다.
    const cardOf = (html, title) => { const m = html.match(new RegExp(`<article class="kpi"><h3>${title}<span>[^<]*</span></h3><div class="metric">(.*?)</div><p class="kd">(.*?)</p>(?:<p class="ks">(.*?)</p>)?`)); return m ? { metric: textOf(m[1]), delta: textOf(m[2]), sub: textOf(m[3] || "") } : null; };
    const holes = week((t) => (t > end - DAY ? plainHour(100, 2, (end - t) / HOUR % 2 === 1 && end - t < 8 * HOUR ? { er: null, cpu: null, fx: 1 } : {}) : plainHour(100, 0, { cpu: 100 })));
    const holeKpi = ui.run("kpiHtml(__d,decodeHourly(__d))", unitSummary(end, holes));
    same([cardOf(holeKpi, "런타임 오류율")?.metric, cardOf(holeKpi, "런타임 오류율")?.sub, cardOf(holeKpi, "요청당 평균 CPU")?.metric, cardOf(holeKpi, "요청당 평균 CPU")?.delta], ["2%", "오류 40회 / 요청 2,000회 · 오류 수를 아는 20시간", "2.5 ms", "지난 7일 1 ms · 한 요청 한도 10 ms"], "오류 수·CPU 를 모르는 4시간의 요청은 24시간 오류율·요청당 CPU 의 분모에서 뺀다(넣으면 1.67%·2.1 ms 로 낮아진다)");
    ok(insights(holes).some((item) => item.title === "최근 24시간 런타임 오류율 2%" && item.detail === "요청 2,000회 중 40회"), `24시간 오류율 판정도 같은 분모: ${JSON.stringify(insights(holes).map((item) => item.title))}`);
    // 지난주 비교: 두 주 모두 기록이 있는 같은 시각끼리만 견준다(지난주 쪽 4시간이 비면 그 시각은 이번 주에서도 뺀다).
    const gapWeek = (now) => { const records = week((t) => plainHour(t > end - DAY ? now : 100)); for (let k = 0; k < 4; k += 1) records.delete(end - 7 * DAY - k * HOUR); return records; };
    const gapKpi = ui.run("kpiHtml(__d,decodeHourly(__d))", unitSummary(end, gapWeek(110)));
    eq(cardOf(gapKpi, "앱 요청")?.delta, "▲ 10% · 지난주 같은 시각 20시간 기준", "지난주 비교는 짝이 맞는 20시간(2,200회 ← 2,000회)으로 계산한다(따로 더하면 ▲ 32%)");
    ok(!insights(gapWeek(110)).some((item) => item.title.startsWith("요청이 지난주")), "짝을 맞추면 10% 라 알리지 않는다(따로 더하면 32% 로 알린다)");
    const up = insights(gapWeek(140)).find((item) => item.title.startsWith("요청이 지난주"));
    ok(up && up.title === "요청이 지난주 같은 시각보다 늘었습니다 ▲ 40%" && up.detail === "2,000회 → 2,800회 · 두 주 모두 기록이 있는 20시간", `짝이 24시간보다 적으면 ‘같은 시각’ 과 짝 수를 적는다: ${JSON.stringify(up)}`);
    same(ui.json("[histQ([0,0,10,10,0,0,0,0],.5,EDGES0),histQ([0,0,10,10,0,0,0,0],.95,EDGES0),histQ([0,0,0,0,0,0,0,5],.95,EDGES0),histQ([0,0,0,0,0,0,0,0],.5,EDGES0)]"), [{ v: 1000, open: false }, { v: 1450, open: false }, { v: 5000, open: true }, null], "하루 백분위는 구간 안에서 고르게 나눠 읽고, 5초 넘는 칸이면 ‘넘음’ 으로 표시한다");
    eq(ui.json("baseOne(new Map([[0,{rq:1,m:60}]]),7*86400000,r=>r.rq)"), null, "평소 범위는 지난 7일 같은 시각 값이 4개 이상일 때만 만든다");
    const base = JSON.parse((await apiSummary(envOf(monitorDb(), end + 75 * MIN), end + 75 * MIN)).text);
    const oneError = { ...base, ...unitSummary(end, week((t) => plainHour(200, t === end - 3 * HOUR ? 1 : 0))), states: base.states, application: base.application, database: base.database, quotas: base.quotas };
    const oneHtml = ui.render(oneError);
    const oneTicks = [...(figureOf(oneHtml, "err")?.body || "").matchAll(/text-anchor="end">([^<]*)<\/text>/g)].map((m) => m[1]);
    ok(oneTicks.length >= 2 && oneTicks.every((label) => /^\d+$/.test(label)), `하루에 오류가 1회뿐이어도 오류 축은 0·1 같은 정수 눈금이다(0.5 눈금 없음): ${oneTicks.join(",")}`);
    ok(!BROKEN.test(textOf(oneHtml)), "수집 기록 없이 시간별 묶음만 있는 화면에도 NaN·undefined 가 없다");
    // 하루 오류율 말풍선(30일 보기)도 오류 수와 요청 수를 모두 아는 시간끼리 나눈다(하루 CPU 와 같은 dayRatio).
    const dayStart = Date.parse("2026-11-18T15:00:00.000Z"); // 한국 11월 19일 0시
    const dayHoles = week((t) => plainHour(100, t >= dayStart && t < dayStart + DAY ? 2 : 0, t >= dayStart && t < dayStart + 4 * HOUR ? { er: null, fx: 1 } : {}));
    ui.render({ ...base, ...unitSummary(end, dayHoles), states: base.states, application: base.application, database: base.database, quotas: base.quotas }, "view='30d'");
    const dayTip = ui.json(`(()=>{const c=Object.values(charts).find(c=>c.key==='err');const i=c.slots.indexOf(${dayStart});return i<0?null:tipRows(c,i);})()`);
    ui.run("view='24h'");
    ok(dayTip && dayTip.extra.includes("오류율 2%"), `하루 오류율 = 오류 수를 아는 20시간의 40회 / 2,000회(따로 더하면 1.67%): ${JSON.stringify(dayTip && dayTip.extra)}`);
    // ── 검토 고침(Codex) ──
    const kpiOf = (records, extra = {}) => ui.run("kpiHtml(__d,decodeHourly(__d))", unitSummary(end, records, extra));
    const screenOf = (records, extra = {}) => ({ ...base, ...unitSummary(end, records), states: base.states, application: base.application, database: base.database, quotas: base.quotas, ...extra });
    // 서버 경고(주의)와 같은 화면 판정이 더 높으면(카카오 p95 5.5초 = 긴급) 한 줄에 높은 등급과 측정값을 합친다.
    const slowK = insights(calm, { application: { skill_p95_ms: 5500, skill_random_samples: 120 }, alerts: [{ status: "warning", title: "카카오 응답 지연", message: "표본 p95가 3.5초 이상입니다." }] });
    const kk = slowK.filter((item) => item.title.includes("카카오 응답"));
    ok(kk.length === 1 && kk[0].title === "카카오 응답 지연" && kk[0].sev === "critical" && kk[0].detail === "표본 p95가 3.5초 이상입니다. · 카카오 응답 p95 5,500 ms — 카카오 제한 5초를 넘었습니다 · 최근 24시간 무작위 표본 120건" && slowK[0] === kk[0], `서버 경고와 화면 판정(5초 넘음)은 한 줄, 등급은 긴급, 설명에 측정값, 맨 앞: ${JSON.stringify(slowK.map((item) => [item.sev, item.title]))}`);
    // 지난주 비교·24시간 요청 수는 60분으로 환산한다: 지난주 45분 관측 45회 = 이번 주 60분 60회(같은 속도).
    const paced = week((t) => (t > end - DAY ? plainHour(60) : plainHour(45, 0, { m: 45 })));
    eq(cardOf(kpiOf(paced), "앱 요청")?.delta, "0% · 지난주 같은 24시간 1,440회", "지난주 45분 관측 45회와 이번 주 60분 60회는 같은 속도다(관측 원값으로 견주면 ▲ 33%)");
    ok(!insights(paced).some((item) => item.title.startsWith("요청이 지난주")), "60분으로 환산하면 지난주 대비 알림이 없다");
    const head55 = cardOf(kpiOf(week(() => plainHour(55, 0, { m: 55 }))), "앱 요청");
    ok(head55 && /^1,440\s*회$/.test(head55.metric), `24시간 요청 수도 시간 그래프처럼 60분으로 환산해 더한다(55분 관측 55회 × 24 → 1,440회): ${head55 && head55.metric}`);
    // 마지막 묶음이 늦으면 묶음에 기댄 판정은 쉬고, 핵심 지표는 실제 기간을 적는다(실시간 카카오 p95 는 그대로).
    const ks3 = [0, 0, 3, 0, 0, 0, 0, 0], hot = new Map([...spike].map(([t, r]) => [t, { ...r, ks: ks3 }])); hot.set(end, plainHour(200, 12, { dx: 92, hf: 3, ks: ks3 }));
    const lateList = insights(hot, { generated_at: iso(end + 4 * HOUR), application: { skill_p95_ms: 4000, skill_random_samples: 90 } });
    ok(lateList.some((item) => item.title === "시간별 그래프가 늦습니다" && item.detail.includes("다시 묶일 때까지 쉽니다")) && !lateList.some((item) => /런타임 오류율|DB CPU|접속 검사 실패/.test(item.title)) && lateList.some((item) => item.title === "카카오 응답 p95 4,000 ms"), `늦은 묶음의 오류율·DB CPU·접속 검사는 판정하지 않고, 실시간 카카오 p95 는 그대로: ${JSON.stringify(lateList.map((item) => item.title))}`);
    const quietLate = insights(calm, { generated_at: iso(end + 4 * HOUR) });
    ok(quietLate.some((item) => item.title === "시간별 그래프가 늦습니다") && quietLate[quietLate.length - 1].sev === "good" && quietLate[quietLate.length - 1].title === "서버 경고는 없습니다", `판정을 쉬는 동안은 ‘지금 대응할 문제는 보이지 않습니다’ 대신 ‘서버 경고는 없습니다’: ${JSON.stringify(quietLate.map((item) => item.title))}`);
    ok(insights(hot).some((item) => item.title === "최근 1시간 런타임 오류율 6%") && insights(hot).some((item) => item.title === "DB CPU 5분 최대 92%"), "늦지 않으면 같은 묶음으로 오류율·DB CPU 를 판정한다");
    const lateKpi = kpiOf(hot, { generated_at: iso(end + 4 * HOUR) });
    ok(kpiOf(hot).includes('data-key="k-hist"'), "늦지 않으면 같은 묶음의 응답 시간 분포 그래프를 그린다(아래 늦은 경우와 견줄 기준)");
    const spans = (html, text) => html.split(`<span>${text}</span>`).length - 1;
    ok(spans(lateKpi, "11월 20일(금) 15:00까지 24시간") === 4 && spans(lateKpi, "최근 24시간") === 1 && cardOf(lateKpi, "DB CPU")?.delta === "11월 20일(금) 15:00까지 24시간 5분 최대 92%" && !lateKpi.includes('data-key="k-hist"'), `늦은 묶음의 핵심 지표 넷(요청·오류율·CPU·접속 검사)은 ‘최근 24시간’ 대신 실제 기간을 적고(실시간 카카오 p95 카드만 ‘최근 24시간’), 묶음 기반 분포 그래프는 숨긴다: ${(lateKpi.match(/<span>[^<]*<\/span>/g) || []).join(" ")}`);
    // CPU 한도 초과를 모르는 시간은 0회로 세지 않는다.
    same([cardOf(kpiOf(week(() => plainHour(100, 0, { cl: null }))), "요청당 평균 CPU")?.sub, cardOf(kpiOf(week((t) => plainHour(100, 0, end - t < 4 * HOUR ? { cl: null } : {}))), "요청당 평균 CPU")?.sub], ["CPU 한도 초과 확인 불가", "CPU 한도 초과 0회 · 기록이 있는 20시간"], "CPU 한도 초과를 한 번도 모르면 ‘확인 불가’, 일부만 알면 아는 시간 수를 적는다");
    ui.render(screenOf(week(() => plainHour(100, 0, { cl: null }))), "view='30d'");
    const clTip = ui.json("(()=>{const c=Object.values(charts).find(c=>c.key==='cpu');return tipRows(c,c.slots.length-2);})()");
    ui.run("view='24h'");
    eq(clTip.extra[0], "CPU 한도 초과 확인 불가", "30일 보기의 하루 CPU 한도 초과도 모르면 ‘확인 불가’(0회로 적지 않는다)");
    // 접속 검사 성공률에 실제로 부른 /ready 도 넣는다.
    const ready = week((t) => plainHour(100, 0, { yn: 2, yf: t === end ? 2 : 0 }));
    const rk = cardOf(kpiOf(ready), "접속 검사");
    ok(rk && /^99\.4\s*% 성공$/.test(rk.metric) && rk.delta === "/health 288/288 · /ready 46/48번 성공", `/health 288번 모두 성공 + /ready 48번 중 2번 실패 → 99.4%: ${JSON.stringify(rk)}`);
    const rf = insights(ready).find((item) => item.title.startsWith("접속 검사 실패"));
    ok(rf && rf.title === "접속 검사 실패 2번" && rf.detail.startsWith("최근 24시간 /health 288/288 · /ready 46/48번 성공 · 마지막 실패 "), `/ready 실패도 ‘지금 알아야 할 것’ 에 알린다: ${JSON.stringify(rf)}`);
    // 9번째부터의 경고도 펼쳐 읽을 수 있다.
    const many = Array.from({ length: 10 }, (_, i) => ({ status: "warning", title: `경고 ${i + 1}`, message: `설명 ${i + 1}` }));
    const manyHtml = ui.run("insightsHtml(opsInsights(__d,decodeHourly(__d)))", unitSummary(end, calm, { alerts: many }));
    const cut = manyHtml.indexOf("<details");
    ok(cut > 0 && manyHtml.includes('<details class="more"><summary>그 밖에 2건 더 보기</summary>') && (manyHtml.slice(0, cut).match(/<li class="insight /g) || []).length === 8 && textOf(manyHtml.slice(cut)).includes("그 밖에 2건 더 보기 주의 경고 9 설명 9 주의 경고 10 설명 10"), `위 8건 + 펼치기 2건(제목·설명 그대로): ${(manyHtml.match(/<li class="insight /g) || []).length}`);
    // 계정 요청 ‘오늘 누적’: 오늘 = 조회 시각의 UTC 날짜, 값 = 시간마다 끝점의 제공자 누계 그대로. 하루 합계 = 그날 마지막 끝점 누계.
    const day0 = Date.parse("2026-11-20T00:00:00.000Z");
    const acRec = (lastHour, skip = []) => { const m = new Map(); for (let t = lastHour - 9 * DAY; t <= lastHour; t += HOUR) { if (skip.includes(t)) continue; const h = new Date(t).getUTCHours(); m.set(t, plainHour(100, 0, { ac: (h + 1) * 150, rc: (h + 1) * 1000, wc: (h + 1) * 10 })); } return m; };
    const acScreen = (lastHour, records, gen) => ({ ...base, ...unitSummary(lastHour, records), generated_at: iso(gen), states: base.states, application: base.application, database: base.database, quotas: base.quotas });
    ui.render(acScreen(day0 - HOUR, acRec(day0 - HOUR), day0 + 20 * MIN));
    const am = ui.json("(()=>{const c=Object.values(charts).find(c=>c.key==='acct');return {t0:c.slots[0],today:c.series[0].vals,yest:c.series[1].vals};})()");
    ok(am.t0 === day0 && am.today.every((v) => v === null) && am.yest[0] === 150 && am.yest[23] === 3600, `한국 09:20(UTC 날짜가 막 바뀜): 오늘 누적은 비고 어제 누적이 어제 값(150 → 3,600): ${JSON.stringify({ t0: am.t0 === day0, today: am.today.slice(0, 3), yest: [am.yest[0], am.yest[23]] })}`);
    const gaps = [day0 + 2 * HOUR, day0 - 2 * DAY + 20 * HOUR, day0 - 2 * DAY + 21 * HOUR, day0 - 2 * DAY + 22 * HOUR, day0 - 2 * DAY + 23 * HOUR];
    const noon = acScreen(day0 + 3 * HOUR, acRec(day0 + 3 * HOUR, gaps), day0 + 4 * HOUR + 20 * MIN);
    ui.render(noon);
    same(ui.json("(()=>{const c=Object.values(charts).find(c=>c.key==='acct');return {today:c.series[0].vals.slice(0,5),proj:c.proj&&c.proj.v};})()"), { today: [150, 300, null, 600, null], proj: 3600 }, "오늘 누적 = 시간마다 끝점 누계 그대로(빠진 02시만 비고 03시는 600), 오늘 끝 예상 = 600 + 지난 7일 (23시 − 03시) 가운데값 3,000");
    ui.render(noon, "view='7d'");
    const wk = ui.json("(()=>{const c=Object.values(charts).find(c=>c.key==='acct');return {vals:c.series[0].vals,partial:c.partial,tip:tipRows(c,4).extra};})()");
    ok(wk.vals[6] === 600 && wk.vals[5] === 3600 && wk.vals[4] === 3000 && wk.partial[4] === true && wk.partial[5] === false && wk.tip.includes("그날 누계는 11/19 05:00까지(그 뒤 기록 없음)"), `하루 합계 = 그날 마지막 끝점 누계(23시까지 있으면 하루 끝, 아니면 그 시각까지라고 적는다): ${JSON.stringify(wk)}`);
    ui.render(noon, "view='30d'");
    const d1d = ui.json("(()=>{const c=Object.values(charts).find(c=>c.key==='d1');const n=c.slots.length;return {last:c.series[0].vals.slice(n-3),tip:tipRows(c,n-2).extra};})()");
    ui.run("view='24h'");
    ok(JSON.stringify(d1d.last) === "[20000,24000,4000]" && d1d.tip.includes("쓰기 240행"), `D1 하루 합계도 그날 마지막 끝점 누계(읽기 24,000행·쓰기 240행): ${JSON.stringify(d1d)}`);
    // 5초 넘는 칸의 백분위는 ‘5,000 ms 초과’(말풍선·숫자 표)·그래프에 ^ 표시·각주(웹도).
    const slowWeb = week(() => plainHour(100, 0, { ks: [0, 0, 10, 0, 0, 0, 0, 0], ws: [0, 0, 0, 0, 0, 0, 0, 2] }));
    const owHtml = ui.render(screenOf(slowWeb), "view='7d'");
    const ow = ui.json("(()=>{const c=Object.values(charts).find(c=>c.key==='lat');const r=tipRows(c,c.slots.length-2);return {rows:r.rows.map(x=>x.name+' '+x.value),table:tableOf(c),foot:c.foot};})()");
    ui.run("view='24h'");
    ok(ow.rows.includes("웹 p95 5,000 ms 초과") && ow.rows.some((line) => line.startsWith("카카오 p95 ") && !line.includes("초과")) && ow.table.includes("5,000 ms 초과") && (figureOf(owHtml, "lat")?.body || "").includes('class="ob s2"') && ow.foot.includes("5,000 ms 초과로만 압니다"), `웹 무작위 표본이 모두 5초를 넘으면 ‘5,000 ms 초과’: ${JSON.stringify(ow.rows)} · ${ow.foot}`);
    // ‘7일 보관’ 각주는 묶음은 있는데 응답 시간 분포만 빈 옛 날이 있을 때만(배포 뒤 쌓인 분포를 7일 제한이라고 적지 않는다).
    const withKs = (records) => new Map([...records].map(([t, r]) => [t, { ...r, ks: [0, 0, 2, 0, 0, 0, 0, 0] }]));
    const long = new Map(); for (let t = end - 30 * DAY; t <= end; t += HOUR) long.set(t, plainHour(100));
    const footOf = (records) => { ui.render(screenOf(records), "view='30d'"); const foot = ui.json("Object.values(charts).find(c=>c.key==='lat').foot"); ui.run("view='24h'"); return foot; };
    const feet = [footOf(withKs(long)), footOf(new Map([...withKs(long)].map(([t, r]) => [t, t < end - 10 * DAY ? { ...r, ks: null } : r]))), footOf(withKs(week(() => plainHour(100))))];
    ok(!feet[0].includes("7일") && feet[1].includes("보관 기간(7일)") && !feet[2].includes("7일"), `30일 내내 분포가 있으면 각주 없음 · 묶음은 있는데 분포만 빈 옛 날이 있으면 각주 · 묶음 자체가 없는 옛 날뿐이면 각주 없음: ${JSON.stringify(feet)}`);
    // 이용 현황: 빠진 날짜는 값 없는 칸으로 채운다(자리·말풍선·지난주 같은 요일이 실제 날짜).
    const daysU = []; for (let d = 1; d <= 20; d += 1) if (d !== 5) daysU.push({ day: `2026-11-${String(d).padStart(2, "0")}`, recorders: d, records: d, kakao_requests: d, new_users: 0 });
    const ud = ui.json("(()=>{usageCharts(__d,__d.data);const c=Object.values(charts).filter(c=>c.key==='u-daily').pop();const at=d=>c.slots.indexOf(Date.parse(d+'T00:00:00.000Z')-9*3600000);return {n:c.slots.length,even:c.slots.every((t,i)=>i===0||t-c.slots[i-1]===86400000),gap:c.series[0].vals[at('2026-11-05')],t12:tipRows(c,at('2026-11-12')),t13:tipRows(c,at('2026-11-13'))};})()", { data_is_current: true, trend: [], data: { month: "2026-11", through_day: 20, daily: daysU } });
    ok(ud.n === 20 && ud.even && ud.gap === null && ud.t12.rows[0].value === "12명" && !ud.t12.extra.some((line) => line.startsWith("지난주 같은 요일")) && ud.t13.extra.includes("지난주 같은 요일 6명"), `빠진 11월 5일도 칸이 있고(20칸·하루 간격), 12일의 지난주 같은 요일(5일)은 값 없음, 13일은 6일 값: ${JSON.stringify({ n: ud.n, even: ud.even, gap: ud.gap, t12: ud.t12.extra, t13: ud.t13.extra })}`);
    // ── 재검토 고침(Codex 2차) ──
    const spanOf = (html, title) => (html.match(new RegExp(`<article class="kpi"><h3>${title}<span>([^<]*)</span>`)) || [])[1] ?? null;
    // (1) 앱 오류율은 앱 경고에만 합친다 — 계정 전체 경고(‘Workers 런타임 오류 증가’)의 등급·설명은 그대로.
    const both = insights(spike, { alerts: [{ status: "warning", title: "Workers 런타임 오류 증가", message: "계정 전체" }, { status: "warning", title: "앱 Worker 런타임 오류(오늘)", message: "앱" }] });
    const acctA = both.find((item) => item.title === "Workers 런타임 오류 증가"), appA = both.find((item) => item.title === "앱 Worker 런타임 오류(오늘)");
    ok(both.length === 2 && acctA && acctA.sev === "warning" && acctA.detail === "계정 전체" && appA && appA.sev === "critical" && appA.detail.startsWith("앱 · 최근 1시간 런타임 오류율 6% — "), `앱 오류율 6% 는 앱 경고를 긴급으로, 계정 전체 경고는 그대로: ${JSON.stringify(both.map((item) => [item.sev, item.title, item.detail]))}`);
    const acctOnly = insights(spike, { alerts: [{ status: "warning", title: "Workers 런타임 오류 증가", message: "계정 전체" }] });
    ok(acctOnly.length === 2 && acctOnly.some((item) => item.title === "Workers 런타임 오류 증가" && item.sev === "warning" && item.detail === "계정 전체") && acctOnly.some((item) => item.title === "최근 1시간 런타임 오류율 6%" && item.sev === "critical"), `앱 경고가 없으면 앱 오류율은 따로 한 줄(계정 경고에 합치지 않는다): ${JSON.stringify(acctOnly.map((item) => [item.sev, item.title]))}`);
    // (4) 늦음은 진행 위치가 아니라 실제 줄로: 진행 위치는 05시인데 줄은 00시까지면(6시간 15분 전) 묶음 판정을 쉬고, 지표는 그 줄까지의 24시간.
    const behindRows = new Map([...week(() => plainHour(200))].filter(([t]) => t <= end - 5 * HOUR)); behindRows.set(end - 5 * HOUR, plainHour(200, 12, { hf: 2 }));
    const staleList = insights(behindRows);
    ok(staleList.some((item) => item.title === "시간별 그래프가 늦습니다" && item.detail.startsWith("마지막으로 자료가 있는 시간: ")) && !staleList.some((item) => /런타임 오류율|접속 검사 실패/.test(item.title)), `진행 위치만 앞서고 줄이 없으면 늦음 — 묶음 기반 판정(오류율·접속 검사)은 쉰다: ${JSON.stringify(staleList.map((item) => item.title))}`);
    const staleKpi = kpiOf(behindRows);
    eq(cardOf(staleKpi, "앱 요청")?.delta, "0% · 지난주 같은 24시간 4,800회", "늦은 지표의 지난주 비교도 실제 줄이 있는 마지막 시간까지의 24시간끼리(진행 위치 기준이면 빈 다섯 시간 때문에 ‘자료 부족’)");
    eq(spanOf(staleKpi, "런타임 오류율"), "11월 20일(금) 10:00까지 24시간", "늦은 지표의 기간 = 실제 줄이 있는 마지막 시간(00시 UTC = 한국 09시)까지의 24시간");
    ok(cardOf(staleKpi, "런타임 오류율")?.metric === "0.25%", `그 24시간의 오류율(오류 12회 / 요청 4,800회): ${cardOf(staleKpi, "런타임 오류율")?.metric}`);
    const noRows = insights(new Map());
    ok(noRows.some((item) => item.title === "시간별 그래프가 늦습니다" && item.detail.startsWith("묶은 자료가 아직 없습니다")), `진행 위치는 있는데 줄이 하나도 없으면 늦음: ${JSON.stringify(noRows.map((item) => [item.title, item.detail]))}`);
    // (7) 요청 수를 아는 시간이 20시간 미만이라 제공자 오늘 누계로 대신 보이면 기간도 ‘오늘(UTC) 누계’.
    const fewReq = kpiOf(week((t) => (end - t < 10 * HOUR ? plainHour(100) : { hn: 12, hf: 0, ha: 200, hx: 260 })), { application: { provider_requests: 1234 } });
    ok(spanOf(fewReq, "앱 요청") === "오늘(UTC) 누계" && /^1,234\s*회$/.test(cardOf(fewReq, "앱 요청")?.metric || "") && spanOf(fewReq, "런타임 오류율") === "최근 24시간", `제공자 값으로 대신 보일 때의 기간: ${spanOf(fewReq, "앱 요청")} · ${cardOf(fewReq, "앱 요청")?.metric}`);
    // (3) 누계의 실제 끝 시각: 23시 끝점이 45분이면 그날은 진행 중처럼 흐리게·그 시각까지라고 적고, 오늘 끝 예상에서 뺀다(55분 이상·옛 줄은 하루 끝까지).
    const tail = acRec(day0 + 3 * HOUR);
    for (let k = 1; k <= 4; k += 1) { const t = day0 - k * DAY + 23 * HOUR; tail.set(t, { ...tail.get(t), ae: 45 }); }
    { const t = day0 - 5 * DAY + 23 * HOUR; tail.set(t, { ...tail.get(t), ae: 55 }); }
    const tailScreen = acScreen(day0 + 3 * HOUR, tail, day0 + 4 * HOUR + 20 * MIN);
    ui.render(tailScreen);
    const tailProj = ui.json("(()=>{const c=Object.values(charts).find(c=>c.key==='acct');return c.proj?c.proj.v:null;})()");
    ui.render(tailScreen, "view='7d'");
    const tw = ui.json("(()=>{const c=Object.values(charts).find(c=>c.key==='acct');return {partial:c.partial,tip:tipRows(c,5).extra,full:tipRows(c,1).extra};})()");
    ui.run("view='24h'");
    ok(tailProj === null && JSON.stringify(tw.partial) === "[false,false,true,true,true,true,true]" && tw.tip.includes("그날 누계는 11/20 08:45까지(그 뒤 기록 없음)") && !tw.full.some((line) => line.startsWith("그날 누계는")), `23시 끝점이 45분인 날 넷은 흐린 막대·‘08:45까지’, 55분인 날과 옛 줄은 하루 끝까지, 하루 끝까지 있는 날이 셋뿐이라 오늘 끝 예상 없음: ${JSON.stringify({ tailProj, tw })}`);
    // (6) D1 읽기 막대가 하나도 없어도 마지막 묶음의 사정(쓰기·집계 수정)을 빈 칸 설명에 적는다.
    const d1Only = week(() => plainHour(100)); d1Only.set(end, plainHour(100, 0, { d1m: 60, rr: null, rw: 5, df: 1 }));
    const d1Html = ui.render(screenOf(d1Only));
    const d1Body = textOf(figureOf(d1Html, "d1")?.body || "");
    ok(d1Body.includes("읽기 막대로 그릴 값이 없습니다 — 마지막 묶음 ") && d1Body.includes("쓰기 5행 · D1 집계 수정으로 줄어든 칸은 비웠습니다"), `읽기 값이 모두 비어도 집계 수정·쓰기 값을 알린다: ${d1Body}`);
    // (8) 화면 읽기 요약도 5초 넘는 칸이면 ‘초과’.
    const slowK7 = ui.render(screenOf(week(() => plainHour(100, 0, { ks: [0, 0, 0, 0, 0, 0, 0, 10] }))), "view='7d'");
    ui.run("view='24h'");
    const latLabel = ((figureOf(slowK7, "lat")?.body || "").match(/role="img" aria-label="([^"]*)"/) || [])[1] || "";
    ok(latLabel.includes("가장 높음 ") && latLabel.includes("5,000 ms 초과 · 마지막 ") && latLabel.endsWith("5,000 ms 초과"), `그래프 요약(aria-label)의 가장 높음·마지막 값도 ‘5,000 ms 초과’: ${latLabel}`);
    eq(ui.json("summaryOf({title:'응답',fmt:v=>NF.format(v)+' ms',step:DAY,slots:[0,DAY],dayLabel:t=>'날'+(t/DAY+1),series:[{name:'p95',vals:[5000,5000],open:[false,true]}]})"), "응답 · 가장 높음 날2 5,000 ms 초과 · 마지막 날2 5,000 ms 초과", "같은 5,000 이면 열린 칸(5초 넘음)을 더 큰 값으로 고른다");
    // (9)(10) 하루 백분위를 하나도 그릴 수 없어도 빈 날 설명을 빈 칸에 남기고, 까닭은 둘 다 적는다(표본이 없던 날 / 보관 기간이 지난 날).
    const thin = new Map(); for (let t = end - 30 * DAY; t <= end; t += HOUR) thin.set(t, plainHour(100, 0, t < end - 10 * DAY ? {} : { ks: [0, 0, 1, 0, 0, 0, 0, 0] }));
    const thinHtml = ui.render(screenOf(thin), "view='30d'");
    ui.run("view='24h'");
    const thinBody = textOf(figureOf(thinHtml, "lat")?.body || "");
    ok(thinBody.includes("하루 30건 넘는 무작위 표본이 아직 없습니다. 빈 날: 그날 요청 표본이 없었거나, 표본 보관 기간(7일)이 지난 뒤에 묶어 채울 수 없었던 날입니다."), `그릴 값이 없어도 빈 날 설명이 실제 화면에 남는다: ${thinBody.slice(0, 160)}`);
    // (5) 이용 현황의 마지막 날 = 집계 기준일(through_day): 19·20일 줄이 빠져도 그래프는 20일까지, 최근 7일 평균은 빈 날이 끼면 적지 않는다.
    const useDays = (n) => Array.from({ length: n }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, "0")}`, recorders: i + 1, records: i + 1, kakao_requests: i + 1, new_users: 0 }));
    const usageOf = (daily, through) => ({ data_is_current: true, trend: [], data: { month: "2026-11", through_day: through, daily } });
    const uc = (u) => ui.json("(()=>{usageCharts(__d,__d.data);const c=Object.values(charts).filter(c=>c.key==='u-daily').pop();return {n:c.slots.length,last:c.slots[c.slots.length-1],tail:c.series[0].vals.slice(-3)};})()", u);
    const cut20 = uc(usageOf(useDays(18), 20)), bad31 = uc(usageOf(useDays(18), 31));
    const insFull = ui.run("usageInsights(__d,__d.data)", usageOf(useDays(20), 20)), insCut = ui.run("usageInsights(__d,__d.data)", usageOf(useDays(18), 20));
    ok(cut20.n === 20 && cut20.last === Date.parse("2026-11-20T00:00:00.000Z") - 9 * HOUR && JSON.stringify(cut20.tail) === "[18,null,null]" && bad31.n === 18 && insFull.includes("최근 7일 하루 평균") && !insCut.includes("최근 7일 하루 평균"), `19·20일이 빠져도 20일까지 그리고(빈 칸), 11월 31일 같은 없는 날은 줄로 끝내며, 빈 날이 끼면 최근 7일 평균을 적지 않는다: ${JSON.stringify({ cut20, bad31: bad31.n, full: insFull.includes("최근 7일"), cut: insCut.includes("최근 7일") })}`);
    same(ui.json("[uDays({month:'2026-12',through_day:28,daily:[{day:'2026-11-01'}]}).length,uDays({month:'2026-11',through_day:20,daily:[{day:'2026-11-18'}]}).map(r=>r.day+(r.missing?'-':''))]"), [0, ["2026-11-18", "2026-11-19-", "2026-11-20-"]], "기준일이 줄보다 30일 넘게 뒤면 그릴 날이 없고(빈 칸 하나를 만들지 않는다), 가까우면 그날까지 빈 칸");
    ok(ui.json("(()=>{const H=new Map([[0,{d1m:60}]]);return d1Empty(H,[0])==='읽기 막대로 그릴 값이 없습니다 — 마지막 묶음 '+kSlot(0)&&d1Empty(new Map(),[0])==='';})()") === true, "마지막 묶음에 따로 적을 사정이 없으면 설명 끝에 쌍점을 달지 않고, 묶음이 하나도 없으면 기본 빈 칸 문구");
  });

  // ── 8. 묶음 계산의 CPU ─────────────────────────────────────────────────────
  await section("8 CPU", async () => {
    // 자료가 없는 옛 시간을 지나가는 실행(31일 중 앞 22일)은 거의 0 ms 라 함께 세면 가운데값이 가려진다 — 자료를 쓴 실행만 잰다.
    const all = cpuRuns.slice(0, -1), busy = all.filter((run) => run.written > 0).map((run) => run.ms);
    ok(all.length >= 90 && busy.length >= 25, `31일을 메우는 실행 ${all.length}번 중 자료가 있는 8시간 묶음 ${busy.length}번을 쟀다`);
    const mid = median(busy), top = busy.length ? Math.max(...busy) : null;
    if (mid !== null) console.log(`측정: 시간별 묶음(자료가 있는 8시간) ${busy.length}번의 Worker 쪽 계산 가운데 ${mid.toFixed(2)}ms · 가장 느림 ${top.toFixed(2)}ms (SQLite 시간 뺌, Free 한 실행 CPU 한도 10ms)`);
    ok(mid !== null && mid < 3, `자료가 있는 8시간 묶음 한 번의 Worker 쪽 계산 가운데값이 3 ms 미만(시간마다 모든 행을 복사하고 시각 글을 다시 읽던 첫 구현은 약 6 ms): ${mid?.toFixed(2)} ms`);
    const source = readFileSync(new URL("../monitoring/worker.mjs", import.meta.url), "utf8");
    const splice = (source.match(/function summaryResponse\(result\) \{[\s\S]*?\n\}/) || [""])[0];
    ok(splice.includes('"hourly":') && !splice.includes("JSON.parse"), "화면 답은 날짜 줄 글자열을 해석하지 않고 잇는다(요청마다 100 KB 를 parse·stringify 하지 않는다)");
    const history = (source.match(/async function hourlyHistory\(env,now\) \{[\s\S]*?\n\}/) || [""])[0];
    ok(history.includes("json_group_array") && !/JSON\.parse\(rows/.test(history), "날짜 줄은 D1 이 한 글자열로 묶어 준다(Worker 는 진행 위치만 해석)");
  });

  // ── 9. 화면 HTML 틀 ────────────────────────────────────────────────────────
  await section("9 화면 틀", async () => {
    for (const base of ["", "/ops-monitor"]) {
      const html = dashboardHtml(base);
      ok((html.match(/<script>/g) || []).length === 1 && (html.match(/<\/script>/g) || []).length === 1 && !/<script\s+src/i.test(html) && !/<link[^>]+stylesheet/i.test(html), `${base || "관제 직접"}: 스크립트·스타일은 쪽 안에만 있다(바깥 파일·CDN 없음)`);
      const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
      ok((script.match(/setInterval\(load,300000\)/g) || []).length === 1 && !/https?:\/\//.test(script), `${base || "관제 직접"}: 5분마다 새로 읽기는 하나, 스크립트 안에 바깥 주소가 없다`);
      let compiled = true; try { new vm.Script(script); } catch (_) { compiled = false; }
      ok(compiled, `${base || "관제 직접"}: 화면 스크립트가 문법 오류 없이 읽힌다`);
      // 2.0.1(V22.9.156): 머리 단추 줄 맨 앞의 ‘관리 홈’ 링크 — base 와 상관없이 늘 앱 정본 절대 주소(Codex 처음 검토: 관제 주소에서 직접 열어 base 를
      // 붙여도 관제 호스트의 /?legacy=1 로 가지 않게). 앞 판의 머리 단추·링크(최신 기록 조회·별도 관제 열기·기존 운영 화면)는 그대로다.
      const actions = (html.match(/<div class="actions">([\s\S]*?)<\/div><\/header>/) || ["", ""])[1];
      const home = "https://malhaebook.com/?legacy=1";
      ok(actions.startsWith(`<a class="button" id="adminHome" href="${home}">관리 홈</a>`) && (html.match(/id="adminHome"/g) || []).length === 1, `${base || "관제 직접"}: 머리 단추 줄의 첫 링크가 관리 홈 하나(${home})`);
      ok(actions.includes('<button class="primary" id="refresh">최신 기록 조회</button>') && actions.includes(base ? '<a class="button" href="/ops-monitor/open">별도 관제 열기</a>' : '<a class="button" href="https://malhaebook.com/ops-dashboard">기존 운영 화면</a>'), `${base || "관제 직접"}: 앞 판의 머리 단추·링크는 그대로`);
    }
  });
} finally {
  console.error = originalError;
  globalThis.fetch = originalFetch;
}

if (failed.length) {
  console.error(`${failed.length}/${total} 실패:\n- ${failed.join("\n- ")}`);
  process.exit(1);
}
console.log(`${LABEL} (${total} checks)`);
