// V22.9.181 ‘잘못 저장 막기’ 검사들이 함께 쓰는 도우미. 장면 하나 = 새 픽스처 + 먼저 보낸 기록 하나(‘생수 910원’ = 그날의 01번) + 이어서 보낸 말들.
// 말을 보낸 뒤 새로 생기거나 바뀌거나 없어진 기록·예산·흐름·수정 창·이름·가계부·사용자를 돌려준다(저장 건수만이 아니라 무엇이 바뀌었는지까지 단언하려고).
// 시계는 2026-12-21 12:00 KST. 오프라인(픽스처 + app.fetch, DB·바깥 요청 없음).
import { app, BASE, counter, fixture, intercept, putSetting, withClock } from "./lib-audit-v22934.mjs";

export const BOT = "@말해가계부";
export const DAY = "2026-12-21";
export const SEED = "생수 910원";
export const WAYS = [["1:1", false], ["단톡방", true]];
const SECRET = "validate-v229181-save-guard-secret";
const USER = "v181-guard-user", ROOM = "v181-guard-room";

export function suite(label) {
  const { ok, done } = counter(label);
  const failures = [];
  const check = (fn, name) => { try { fn(); ok(true, name); } catch (error) { failures.push(`${name}: ${String(error?.message || error).split("\n")[0].slice(0, 600)}`); } };
  return {
    check,
    assert(value, message) { if (!value) throw new Error(message); },
    show: (value) => String(JSON.stringify(value)).slice(0, 420),
    fail: (message) => failures.push(message),
    finish() {
      if (failures.length) {
        console.error(`${label.replace(/ 검사 통과$/, "")} — 실패 ${failures.length}건:`);
        for (const failure of failures) console.error(`  - ${failure}`);
        process.exit(1);
      }
      done();
    },
  };
}

export function resetIsolate() {
  for (const name of Object.getOwnPropertyNames(globalThis)) {
    if (!/^__AB_/.test(name)) continue;
    const value = globalThis[name];
    if (Array.isArray(value)) value.length = 0;
    else value?.clear?.();
  }
}

// 표시용 글. 바뀌었는지는 행 원본으로 견준다(snapshot) — 이 글에 없는 칸(가계부·지출자·고친 시각)과 null/빈 글의 차이도 바뀐 것이다.
const SHOWN = new Set(["transaction_date", "type", "amount", "category", "memo", "payment_method"]);
export const rowView = (row) => [row.transaction_date, row.type, Number(row.amount), row.category, row.memo || "", row.payment_method || ""].join("|");
const sameCell = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null) && (a === undefined) === (b === undefined);
const parsed = (value) => { try { return JSON.parse(value); } catch { return value; } };

// 한마디. hook = DB 요청을 가로채는 함수(실패·끼어들기 주입), 답 뒤의 일까지 끝낸 다음 돌려준다.
// 보통은 말마다 다른 Worker 가 받은 것처럼 겹친 요청·반복 막기의 기억을 비운다. raw = 반복 막기의 기억을 둔다. together = 같은 Worker 에서 겹친 요청이다(어느 기억도 비우지 않는다).
export async function say(fx, utterance, { room = false, user = USER, hook = null, raw = false, together = false, params = {} } = {}) {
  if (!together) for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", ...(raw ? [] : ["__AB_KAKAO_REPEAT_GUARD"])]) globalThis[name]?.clear?.();
  const jobs = [], writes = [];
  let calls = 0, before = 0, answered = false;
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance: room ? `${BOT} ${utterance}` : utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: ROOM, type: "botGroupKey", properties: { botGroupKey: ROOM } };
  const stop = intercept(async (request) => {
    if (request.url.hostname !== "mock.supabase.co") return null;
    calls += 1;
    if (!answered) before += 1;
    if (request.method !== "GET") writes.push(`${request.method} ${request.url.pathname.replace("/rest/v1/", "")}`);
    return hook ? hook(request) : null;
  });
  try {
    const response = await app.fetch(new Request(`${BASE}/skill`, {
      method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
      body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params, detailParams: {}, clientExtra: {} }, contexts: [] }),
    }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    const data = await response.json().catch(() => ({}));
    answered = true;
    for (let round = 0; round < 8 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
    const outputs = data?.template?.outputs || [];
    const bubbles = outputs.map((o) => o.simpleText?.text || [o.textCard?.title, o.textCard?.description].filter(Boolean).join("\n") || [o.basicCard?.title, o.basicCard?.description].filter(Boolean).join("\n")).filter(Boolean);
    const buttons = [...outputs.flatMap((o) => [...(o.textCard?.buttons || []), ...(o.basicCard?.buttons || [])]), ...(data?.template?.quickReplies || [])].map((b) => ({ label: b.label, say: b.messageText || "" }));
    return { status: response.status, data, bubbles, buttons, text: bubbles.join("\n----\n"), calls, before, writes, nlu: response.headers.get("x-accountbook-nlu-result"), intent: response.headers.get("x-accountbook-intent") };
  } finally { stop(); }
}

export function snapshot(fx) {
  const settings = fx.db.accountbook_settings || [];
  return {
    rows: new Map(fx.db.transactions.map((row) => [String(row.id), { ...row }])),
    budgets: new Map((fx.db.accountbook_budgets || []).map((row) => [`${row.household_id}|${row.month}|${row.category}`, Number(row.amount)])),
    flows: settings.filter((row) => /^kakao_flow_v215:/.test(row.key)).map((row) => parsed(row.value)).filter((value) => value?.flow).map((value) => `${value.flow}/${value.step}`),
    windows: settings.filter((row) => /^kakao_edit_v4:(?!asked:)/.test(row.key)).map((row) => parsed(row.value)).filter((value) => value && typeof value === "object" && Object.keys(value).length).length,
    aliases: settings.filter((row) => /^member_aliases:/.test(row.key)).flatMap((row) => Object.values(parsed(row.value) || {}).map((value) => typeof value === "string" ? value : value?.name || "")),
    households: fx.db.households.length, users: fx.db.users.length,
  };
}
// home = 이 장면의 가계부(먼저 보낸 기록이 든 가계부). 다른 가계부에 생기거나 바뀐 기록·예산은 글 끝에 ‘@다른 가계부’ 가 붙는다(없으면 붙이지 않는다).
export function difference(before, after, home = "") {
  const added = [], changed = [], removed = [], at = (householdId) => home && String(householdId) !== home ? " @다른 가계부" : "";
  for (const [id, row] of after.rows) {
    const old = before.rows.get(id);
    if (!old) { added.push(rowView(row) + at(row.household_id)); continue; }
    const cells = [...new Set([...Object.keys(old), ...Object.keys(row)])].filter((key) => !sameCell(old[key], row[key]));
    if (!cells.length) continue;
    // 표시용 글이 같으면 바뀐 칸을 모두 적는다(지출자·가계부·고친 시각·null 과 빈 글). 글이 달라졌어도 그 글에 보이지 않는 칸(가계부·지출자·원문·출처)이 함께 바뀌었으면 끝에 적는다 —
    // 기대한 글과 어긋나 검사가 잡는다. 고친 시각은 고칠 때마다 바뀌는 칸이라 뺀다. 다른 가계부의 기록이거나 가계부를 옮겼으면 그것도 적는다.
    const same = rowView(old) === rowView(row), hidden = same ? cells : cells.filter((key) => !SHOWN.has(key) && key !== "updated_at");
    changed.push(`${same ? rowView(row) : `${rowView(old)} → ${rowView(row)}`}${hidden.length ? ` [${hidden.join()}]` : ""}${at(old.household_id) || at(row.household_id)}`);
  }
  for (const [id, row] of before.rows) if (!after.rows.has(id)) removed.push(rowView(row) + at(row.household_id));
  const budgets = [...new Set([...before.budgets.keys(), ...after.budgets.keys()])].filter((key) => before.budgets.get(key) !== after.budgets.get(key)).map((key) => { const [householdId, ...rest] = key.split("|"); return `${rest.join("|")}|${after.budgets.get(key) ?? "없음"}${at(householdId)}`; });
  return {
    added, changed, removed, budgets, flows: after.flows, windows: after.windows,
    aliases: after.aliases.filter((name) => !before.aliases.includes(name)), households: after.households - before.households, users: after.users - before.users,
    untouched: !added.length && !changed.length && !removed.length && !budgets.length,
  };
}

// 지금 묻는 예산의 확인 단추가 보내는 글(‘설정하기(kqmtb)’ — 질문마다 표식이 다르다). 답의 단추를 돌려주지 않는 검사들이 열린 단계의 상태에서 읽는다.
export function budgetConfirmWord(fx) {
  const marks = (fx.db.accountbook_settings || []).filter((row) => /^kakao_flow_v215:/.test(row.key)).map((row) => parsed(row.value)?.data?.mark_v229181).filter(Boolean);
  if (marks.length !== 1) throw new Error(`확인을 묻는 예산 단계가 하나가 아니다(${marks.length})`);
  return `설정하기(${marks[0]})`;
}

// 장면 하나: 먼저 보낸 기록(seed — 빈 글이면 처음 온 사람) 뒤에 steps 를 차례로 보내고, 마지막 답과 그동안 바뀐 것을 돌려준다.
// 걸음이 함수면 말을 보내지 않고 그 자리에서 fx 를 고친다(다른 사람이 기록을 바꾼 일·시간이 지난 수정 창처럼 두 말 사이에 생긴 일).
// 걸음이 { press: "설정하기" } 면 바로 앞 답에서 이름이 그 글로 시작하는 단추를 누른다. { press: "설정하기", from: 1 } 은 지금까지의 답 가운데 1번째(0부터) 답의 단추다(대화에 남은 옛 단추).
export async function run(steps, { room = false, seed = SEED, env = {}, prepare = null, clock = DAY, inspect = null } = {}) {
  return withClock(clock, () => fixture(async (fx) => {
    resetIsolate();
    Object.assign(fx.env, { KAKAO_SKILL_SECRET: SECRET, ...env });
    try {
      if (seed) await say(fx, seed, { room });
      const home = seed ? String(fx.db.transactions[fx.db.transactions.length - 1]?.household_id || "") : "";
      if (prepare) await prepare(fx);
      const before = snapshot(fx);
      const replies = [];
      for (const step of [].concat(steps)) {
        if (typeof step === "function") await step(fx);
        else if (step.press) {
          const from = replies[step.from ?? replies.length - 1], button = from?.buttons.find((item) => item.label.startsWith(step.press));
          if (!button) throw new Error(`누를 단추 ‘${step.press}’ 가 없다: ${JSON.stringify(from?.buttons)}`);
          replies.push(await say(fx, button.say || button.label, { room, ...step }));
        } else replies.push(await say(fx, typeof step === "string" ? step : step.text, { room, ...(typeof step === "string" ? {} : step) }));
      }
      const last = replies[replies.length - 1];
      const out = { ...last, replies, ...difference(before, snapshot(fx), home) };
      if (inspect) out.inspected = await inspect(fx, out);
      return out;
    } finally { resetIsolate(); }
  }));
}
// 모의 DB 는 만든 시각을 실제 시계로 적는다. ‘방금’(24시간 안)을 보는 장면은 앱이 보는 시험 시계로 맞춘다 — 어느 날 돌려도 같은 답이다(run 의 prepare).
export const savedJustNow = (fx) => { for (const row of fx.db.transactions) row.created_at = new Date(globalThis.__AB_QA_FIXED_NOW_MS).toISOString(); };
// 모의 저장소(qa-fixture)는 만든 시각을 실제 시계로 적는다. 부르면 그 뒤로는 시험 시계(withClock)를 따라 적고, 읽을 때마다 1ms 씩 흘러 차례가 남는다
// — 실제 날짜가 시험 날짜보다 앞이어도 ‘방금’·‘마지막 기록’ 이 같은 뜻이 된다. 시험 시계가 없는 자리는 실제 시계 그대로다. 돌려주는 함수를 부르면 원래 시계로 돌아간다(V22.9.185 의 검사가 쓴다).
export function followTestClock() {
  const Real = globalThis.Date; let ticks = 0;
  const now = () => { const fixed = Number(globalThis.__AB_QA_FIXED_NOW_MS); return fixed > 0 ? fixed + (ticks += 1) : Real.now(); };
  globalThis.Date = class extends Real { constructor(...args) { if (args.length) super(...args); else super(now()); } static now() { return now(); } };
  return () => { globalThis.Date = Real; };
}

// 그 장면의 가계부(먼저 보낸 기록이 든 가계부)에 사용자 분류를 하나 둔다.
export function addCategory(fx, name) {
  const householdId = String(fx.db.transactions[fx.db.transactions.length - 1]?.household_id || "");
  const row = { id: `cat-v229181-${name}`, household_id: householdId, name, type: "expense", sort_order: 100, created_at: "2026-12-01T00:00:00.000Z" };
  fx.db.accountbook_categories?.push(row);
  const key = `custom_categories:${householdId}`, saved = fx.db.accountbook_settings.find((item) => item.key === key);
  putSetting(fx, key, JSON.stringify([...(saved ? JSON.parse(saved.value) : []), row]));
}
