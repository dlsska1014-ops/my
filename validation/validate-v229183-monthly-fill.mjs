// V22.9.183 매달 같은 예산 — 예약 실행(매일 09:10 KST)의 넣기 단계. 켜고 끄는 화면은 validate-v229183-monthly-budget.mjs.
//  · 달이 바뀌기 3일 전부터, 비어 있는 다음 달에만 매달 값을 넣고 ‘다음에 넣는 날’ 을 그다음 달 것으로 옮긴다. 사람이 정한 예산·넣은 뒤 비운 달은 건드리지 않는다.
//  · 한 실행의 저장소 호출 50번을 다른 단계와 나눠 쓴다: 넣을 곳이 없으면 1번, 이 단계는 18번까지, 뒤 단계 몫 8번을 남긴다. 못 넣은 곳은 다음 날 잇는다.
//  · 중간에 끊기거나 답을 잃어도 두 번 들어가거나 일부만 들어가지 않는다.
// 오프라인: 픽스처 + app.scheduled / 단계 함수(DB·바깥 요청 없음). 바탕 코드(V22.9.182)에는 이 단계가 없다.
import { app, failure, page, post, putSetting, settingValue } from "./lib-audit-v22934.mjs";
import { say, suite } from "./lib-save-guard-v229181.mjs";
import {
  at, cardOf, clock, dropSetting, dueKey, HH, isClaim, isDueMove, isInsert, isMonthRead, locks, lost, open, ops, PLAN, planKey, planOf, planText, press, refused, savedDue, savedRows, sceneWith, seedPlan, strip, text, TRIP, turnOn, watch,
} from "./lib-monthly-budget-v229183.mjs";
import { runMonthlyBudgetFillV229183 } from "../src/modules/cron/monthly-budget-fill-v229183.js";
import { opsCronStatusV22994 } from "../src/modules/admin/settings-audit-pages.js";

const { check, assert, show, fail, finish } = suite("V22.9.183 매달 같은 예산 — 예약 실행의 넣기(빈 달만·날짜·겹침·끊김·호출 몫·석 달) 검사 통과");
const scene = sceneWith(fail, "2026-12-29 09:10");
const same = (actual, expected, name) => check(() => assert(show(actual) === show(expected), `실제 ${show(actual)} · 기대 ${show(expected)}`), name);
const FULL = text(PLAN);
const runLog = (fx) => { try { return JSON.parse(settingValue(fx, "cron_run_log_v22978"))[0]; } catch { return null; } };
const COUNTS = (due, filled, kept = 0, off = 0, gone = 0, failed = 0, more = {}) => ({ due, filled, kept, off, gone, failed, ...more });

// 예약 실행 한 번(모든 단계). 던진 오류와, 그때 Workers 로그에 남긴 줄(logged)은 돌려준다.
async function cron(fx, hook = null) {
  let error = null;
  const logged = [], print = console.error;
  console.error = (...parts) => { logged.push(parts.join(" ")); };
  try {
    const { log } = await watch(async () => {
      const jobs = [];
      await app.scheduled({ cron: "10 0 * * *", scheduledTime: globalThis.__AB_QA_FIXED_NOW_MS }, fx.env, { waitUntil(job) { jobs.push(job); } });
      for (const job of jobs) await job.catch((err) => { error = error || err; });
    }, hook);
    return { log, error, logged, run: runLog(fx) };
  } finally { console.error = print; }
}
// 이 단계만. used = 앞 단계가 쓴 호출.
async function stage(fx, { hook = null, used = 0, limit = 44 } = {}) {
  const env = { ...fx.env, __AB_DB_BUDGET: { used, limit } };
  let error = null;
  const { result, log } = await watch(() => runMonthlyBudgetFillV229183(env).catch((err) => { error = err; return null; }), hook);
  const { ok, month, due, filled, kept, off, gone, failed, left, partial, skipped_run: skipped } = result || {};
  return { error, ok, month, left, partial, skipped, counts: { due, filled, kept, off, gone, failed }, calls: log.length, log, budget: env.__AB_DB_BUDGET };
}
const addHousehold = (fx, id) => { if (!fx.db.households.some((row) => row.id === id)) fx.db.households.push({ id, name: `${id} 가계부`, created_at: "2026-07-01T00:00:00.000Z" }); return id; };
const uuid = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const crowd = (fx, count, rows = PLAN, due = "2026-12-29") => Array.from({ length: count }, (_, i) => { const id = addHousehold(fx, uuid(i + 1)); turnOn(fx, rows, due, id); return id; });
const filledIn = (fx, ids, month, want = FULL) => ids.filter((id) => planOf(fx, month, id) === want).length;

// ── 1. 넣는 날과 넣은 결과 ──────────────────────────────────────────────────────────────────────
await scene("1 12월 29일", async (fx) => {
  turnOn(fx); turnOn(fx, [["식비", 1]], "2027-01-29", TRIP); seedPlan(fx, "2026-12", [["식비", 7]]);
  const before = JSON.stringify(fx.db.accountbook_budgets), { log, error, run } = await cron(fx);
  check(() => assert(!error && planOf(fx, "2027-01") === FULL && savedDue(fx) === "2027-01-29" && savedRows(fx) === FULL, `${error} ${planOf(fx, "2027-01")} ${savedDue(fx)}`), "1 12월 29일 실행이 비어 있는 1월에 매달 값을 모두 넣고(예상 수입 포함) 날을 옮긴다");
  check(() => assert(JSON.stringify(fx.db.accountbook_budgets.filter((row) => row.month !== "2027-01")) === before && planOf(fx, "2027-01", TRIP) === "" && savedDue(fx, TRIP) === "2027-01-29", planOf(fx, "2027-01", TRIP)), "1 다른 달과, 아직 때가 아닌 다른 가계부는 그대로다");
  check(() => assert(fx.db.accountbook_budgets.filter((row) => row.month === "2027-01").every((row) => row.household_id === HH && Number.isSafeInteger(row.amount) && row.id), show(fx.db.accountbook_budgets)), "1 들어간 줄은 보통 예산 줄이다");
  same([run?.status, run?.budgets, run?.errors], ["ok", COUNTS(1, 1), []], "1 실행 기록에 건수만 남는다");
  check(() => assert(!locks(fx).length && !ops("scheduled_partial").length && !ops("scheduled_error").length && log.length <= 30, `잠금 ${show(locks(fx))} DB ${log.length}`), "1 잠금·경고가 남지 않는다");
  const inserts = log.filter(isInsert);
  check(() => assert(inserts.length === 1 && !/resolution=/.test(inserts[0].prefer) && JSON.parse(inserts[0].body).length === PLAN.length, show(inserts)), "1 한 요청으로 한 번에 넣고 겹침을 덮는 표시가 없다");
  const again = await cron(fx);
  check(() => assert(planOf(fx, "2027-01") === FULL && show(again.run.budgets) === show(COUNTS(0, 0)) && !again.log.some(isInsert), show(again.run.budgets)), "1 같은 날 다시 돌아도 또 넣지 않는다");
});
for (const [when, month, filled, due] of [
  ["2026-12-24 09:10", "2027-01", "", "2026-12-29"], ["2026-12-28 09:10", "2027-01", "", "2026-12-29"], ["2026-12-30 09:10", "2027-01", FULL, "2027-01-29"], ["2026-12-31 09:10", "2027-01", FULL, "2027-01-29"],
  ["2027-01-02 09:10", "2027-01", FULL, "2027-01-29"], ["2027-01-28 09:10", "2027-01", FULL, "2027-01-29"], ["2027-01-29 09:10", "2027-02", FULL, "2027-02-26"],
]) await scene(`1 처음 돈 날 ${when}`, async (fx) => {
  turnOn(fx);
  const { error } = await cron(fx);
  check(() => assert(!error && planOf(fx, month) === filled && savedDue(fx) === due && ["2026-12", "2027-01", "2027-02", "2027-03"].filter((m) => planOf(fx, m)).length === (filled ? 1 : 0), `${planOf(fx, month) || "빈 달"} ${savedDue(fx)}`), `1 ${when.slice(0, 10)} 에 처음 돌면 ${filled ? `${month} 한 달만 넣는다` : "아직 넣지 않는다"}(앞 날들을 놓쳤어도 늦게 넣고, 지나간 달은 넣지 않는다)`);
}, { when });

// ── 2. 가계부마다의 상태 ───────────────────────────────────────────────────────────────────────
await scene("2 여러 상태", async (fx) => {
  const ids = Object.fromEntries("abcdefghijklmnopq".split("").map((name, i) => [name, uuid(i + 1)]));
  for (const [name, id] of Object.entries(ids)) if (name !== "i") addHousehold(fx, id);
  for (const id of Object.values(ids)) turnOn(fx, PLAN, "2026-12-29", id);
  seedPlan(fx, "2027-01", [["식비", 1]], ids.b); seedPlan(fx, "2027-01", [["__income:급여", 5]], ids.c);
  seedPlan(fx, "2027-01", [["식비", 0], ["교통", 0]], ids.d); seedPlan(fx, "2027-01", [["여행", 0]], ids.e);
  putSetting(fx, planKey(ids.f), planText([])); dropSetting(fx, planKey(ids.g)); putSetting(fx, planKey(ids.h), "{깨짐");
  putSetting(fx, dueKey(ids.j), "2026-12-30"); putSetting(fx, dueKey(ids.k), "2026-11-28"); turnOn(fx, [["__total", 1500000]], "2026-12-29", ids.l); turnOn(fx, [["a,b)\"'\\ 100% (가)", 3]], "2026-12-29", ids.m);
  putSetting(fx, dueKey(ids.n), ""); putSetting(fx, dueKey(ids.o), "2026-02-30"); turnOn(fx, [["식비", 5], ["가\u0000나", 3]], "2026-12-29", ids.p); turnOn(fx, [["식비", 5], ["가\ud83d", 3]], "2026-12-29", ids.q);
  const { error, run } = await cron(fx);
  const seen = Object.fromEntries(Object.entries(ids).map(([name, id]) => [name, [planOf(fx, "2027-01", id), savedDue(fx, id)]]));
  const NEXT = "2027-01-29";
  for (const [name, label, plan, due] of [
    ["a", "비어 있는 달", FULL, NEXT], ["b", "사람이 정한 예산", "식비=1", NEXT], ["c", "예상 수입만 있어도 정한 달이다", "__income:급여=5", NEXT], ["d", "0원 줄만 있는 달(이름이 겹친다)", FULL, NEXT], ["e", "0원 줄만 있는 달(다른 이름)", FULL, NEXT],
    ["f", "줄 없는 매달 값", "", NEXT], ["g", "매달 값이 없다", "", NEXT], ["h", "깨진 매달 값은 날을 옮기지 않는다", "", "2026-12-29"], ["i", "지운 가계부는 두 줄을 치운다", "", "없음"], ["j", "아직 때가 아니다", "", "2026-12-30"], ["k", "오래 밀린 날", FULL, NEXT], ["l", "전체 예산 한 줄", "__total=1500000", NEXT], ["m", "따옴표·쉼표·괄호가 든 이름", "a,b)\"'\\ 100% (가)=3", NEXT],
    ["n", "넣는 날이 빈 글자(웹도 꺼진 것으로 본다)", "", ""], ["o", "없는 날짜", "", "2026-02-30"], ["p", "저장소가 담지 못하는 NUL 글자가 든 이름", "", "2026-12-29"], ["q", "짝 없는 유니코드 반쪽이 든 이름", "", "2026-12-29"],
  ]) same(seen[name], [plan, due], `2 ${label}`);
  check(() => assert(savedRows(fx, ids.i) === "없음" && savedRows(fx, ids.a) === FULL && settingValue(fx, planKey(ids.h)) === "{깨짐", savedRows(fx, ids.i)), "2 지운 가계부의 매달 값만 지우고 나머지 매달 값은 그대로다");
  same([error, run.status, run.budgets, run.errors], [null, "partial", COUNTS(16, 6, 2, 2, 1, 5, { partial: true }), ["budgets:failed"]], "2 읽을 수 없는 값이 있으면 ‘일부 남음’ 이고 실행을 오류로 올리지 않는다");
  await clock("2026-12-30 09:10", async () => {
    const next = await cron(fx);
    check(() => assert(planOf(fx, "2027-01", ids.j) === FULL && show(next.run.budgets) === show(COUNTS(6, 1, 0, 0, 0, 5, { partial: true })) && planOf(fx, "2027-01", ids.b) === "식비=1", show(next.run.budgets)), "2 다음 날에는 그날이 된 곳과 깨진 값만 다시 본다");
  });
});

await scene("2 모두 이미 정했다", async (fx) => {
  const ids = crowd(fx, 3);
  for (const id of ids) seedPlan(fx, "2027-01", [["여행", 1]], id);
  const result = await stage(fx);
  same([result.counts, result.calls, result.log.some(isInsert), filledIn(fx, ids, "2027-01", "여행=1")], [COUNTS(3, 0, 3), 7, false, 3], "2 모두 이미 정했으면 넣기를 보내지 않고 날만 옮긴다(7번)");
});

// ── 3. 석 달을 하루씩 ─────────────────────────────────────────────────────────────────────────
await scene("3 석 달", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const totals = { runs: 0, filled: 0, kept: 0, errors: 0 }, log = [];
  let day = "2026-12-24";
  for (; day <= "2027-04-02"; day = new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)) {
    await clock(`${day} 09:10`, async () => { const { error, run } = await cron(fx); totals.runs += 1; totals.errors += error ? 1 : 0; totals.filled += run.budgets?.filled || 0; totals.kept += run.budgets?.kept || 0; if (run.budgets?.due) log.push(`${day.slice(5)}:${run.budgets.filled ? "넣음" : "그대로"}`); });
    await clock(`${day} 21:00`, async () => {
      if (day === "2026-12-24") await press(fx, "save", "2026-12"); // 켠다
      if (day === "2027-01-10") seedPlan(fx, "2027-01", [["식비", 650000]]); // 1월 예산만 고친다
      if (day === "2027-01-15") { seedPlan(fx, "2027-01", [["식비", 610000], ["교통", 90000]]); await press(fx, "save", "2027-01"); } // 매달 값을 1월 예산으로 바꾼다
      if (day === "2027-02-03") seedPlan(fx, "2027-02", []); // 넣은 2월을 비운다
      if (day === "2027-02-20") seedPlan(fx, "2027-03", [["여행", 900000]]); // 3월은 미리 따로 정한다
      if (day === "2027-03-10") await press(fx, "off", "2027-03"); // 끈다
    });
  }
  same(["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"].map((month) => planOf(fx, month)), [FULL, "교통=90000,식비=610000", "", "여행=900000", ""], "3 석 달 뒤: 1월은 사람이 고친 값, 비운 2월은 빈 채로, 3월은 사람이 정한 값, 끈 뒤의 4월은 비어 있다");
  same([totals, log], [{ runs: 100, filled: 2, kept: 1, errors: 0 }, ["12-29:넣음", "01-29:넣음", "02-26:그대로"]], "3 넣은 날은 12월 29일과 1월 29일 두 번이고, 2월 26일에는 그대로 두었다");
}, { when: "2026-12-24 09:10" });
await scene("3 바꾼 값", async (fx) => {
  turnOn(fx); await cron(fx);
  seedPlan(fx, "2027-01", [["식비", 610000]]);
  await clock("2027-01-15 12:00", () => press(fx, "save", "2027-01"));
  await clock("2027-01-29 09:10", () => cron(fx));
  same([planOf(fx, "2027-01"), planOf(fx, "2027-02"), savedDue(fx)], ["식비=610000", "식비=610000", "2027-02-26"], "3 매달 값을 바꾸면 다음에 넣는 달부터 새 값이다");
});

// 화면에서 [지금 넣기] 를 누르고 그 달을 비운 뒤 예약 실행이 돈다 — 카드가 말한 대로 된다.
for (const [label, month, hook, card, days, expected] of [
  ["다음 달: 다시 넣지 않는다", "2027-01", null, "다음에 저절로 넣는 달은 2월이에요.", ["2026-12-29", "2027-01-29"], { "2027-01": "", "2027-02": FULL }],
  ["먼 달: 그 달 차례에는 넣는다", "2027-03", null, "2월 26일 아침에 저절로 들어가요.", ["2026-12-29", "2027-01-29", "2027-02-26"], { "2027-01": FULL, "2027-02": FULL, "2027-03": FULL }],
  ["날을 옮기지 못한 다음 달: 카드가 말한 날에 넣는다", "2027-01", refused(isDueMove), "12월 29일 아침에 저절로 들어가요.", ["2026-12-29"], { "2027-01": FULL }],
]) await scene(`3 지금 넣고 비운 ${label}`, async (fx) => {
  turnOn(fx);
  const { result } = await watch(() => press(fx, "fill", month), hook);
  check(() => assert(/msg=monthly_budget_filled/.test(result.location) && planOf(fx, month) === FULL, result.decoded), `3 지금 넣고 비운 ${label}: 먼저 들어간다`);
  seedPlan(fx, month, []);
  const seen = strip(cardOf(await open(fx, month)));
  check(() => assert(seen.includes(card), seen), `3 지금 넣고 비운 ${label}: 카드의 말`);
  for (const day of days) await clock(`${day} 09:10`, () => cron(fx));
  same(Object.fromEntries(Object.keys(expected).map((name) => [name, planOf(fx, name)])), expected, `3 지금 넣고 비운 ${label}`);
}, { when: "2026-12-24 12:00" });

// ── 4. 겹침·끊김 ──────────────────────────────────────────────────────────────────────────────
const between = (fx, id, category, amount, tag = "between") => fx.db.accountbook_budgets.push({ id: `${tag}-${id}-${category}`, household_id: id, month: "2027-01", category, amount, created_at: "2026-12-29T00:10:00.000Z" });
await scene("4 넣기 직전에 같은 이름이 들어옴", async (fx) => {
  const ids = crowd(fx, 5);
  let turns = 0;
  const result = await stage(fx, { hook: (r) => { if (isInsert(r) && !turns++) between(fx, ids[2], "식비", 300000); return null; } });
  same([result.counts, result.ok, turns], [COUNTS(5, 4, 1), true, 2], "4 한 곳이 겹치면 그 달을 다시 읽어 그 가계부만 빼고 한 번 더 넣는다");
  check(() => assert(planOf(fx, "2027-01", ids[2]) === "식비=300000" && filledIn(fx, ids, "2027-01") === 4 && ids.every((id) => savedDue(fx, id) === "2027-01-29") && result.calls === 11, `${planOf(fx, "2027-01", ids[2])} DB ${result.calls}`), "4 사람이 넣은 줄은 그대로고 나머지는 모두 들어간다");
});
await scene("4 두 번째도 겹침", async (fx) => {
  const ids = crowd(fx, 5);
  let turns = 0;
  const result = await stage(fx, { hook: (r) => { if (isInsert(r)) between(fx, ids[turns++], "식비", 300000); return null; } });
  same([result.counts, result.ok, result.left, turns], [COUNTS(5, 0, 1), false, true, 2], "4 두 번째도 겹치면 더 되풀이하지 않고 다음 날로 넘긴다");
  same([ids.map((id) => planOf(fx, "2027-01", id)), ids.map((id) => savedDue(fx, id)), locks(fx)], [["식비=300000", "식비=300000", "", "", ""], ["2027-01-29", "2026-12-29", "2026-12-29", "2026-12-29", "2026-12-29"], []], "4 두 곳에는 사람이 넣은 한 줄만 있고 나머지 세 곳은 빈 채다(일부만 들어간 곳이 없다)");
  await clock("2026-12-30 09:10", async () => { const next = await stage(fx); same([next.counts, next.ok, filledIn(fx, ids, "2027-01")], [COUNTS(4, 3, 1), true, 3], "4 다음 날 나머지를 넣는다"); });
});
await scene("4 넣기 직전에 0원 줄이 들어옴", async (fx) => {
  const ids = crowd(fx, 3);
  let turns = 0;
  const result = await stage(fx, { hook: (r) => { if (isInsert(r) && !turns++) between(fx, ids[1], "식비", 0); return null; } });
  same([result.counts, result.left, turns, filledIn(fx, ids, "2027-01")], [COUNTS(3, 3), false, 2, 3], "4 0원 줄이 막았으면 그 줄만 치우고 한 번 더 넣는다");
});
await scene("4 0원 줄만 있고 이름이 겹치지 않음", async (fx) => {
  turnOn(fx); seedPlan(fx, "2027-01", [["여행", 0]]);
  const result = await stage(fx);
  same([result.counts, result.calls, planOf(fx, "2027-01")], [COUNTS(1, 1), 10, FULL], "4 0원 줄만 있는 달은 빈 달이다: 이름이 겹치지 않아도 그 줄을 먼저 치우고 넣는다");
});
await scene("4 이미 예산이 있는 가계부의 0원 줄", async (fx) => {
  const ids = crowd(fx, 2); seedPlan(fx, "2027-01", [["식비", 300000], ["여행", 0]], ids[0]);
  const result = await stage(fx);
  same([result.counts, result.calls, planOf(fx, "2027-01", ids[0]), planOf(fx, "2027-01", ids[1])], [COUNTS(2, 1, 1), 9, text([["식비", 300000], ["여행", 0]]), FULL], "4 넣지 않는 가계부의 0원 줄은 건드리지 않는다");
});
await scene("4 넣는 사이 다른 이름이 들어옴", async (fx) => {
  const ids = crowd(fx, 4);
  const result = await stage(fx, { hook: async (r) => { if (!isInsert(r)) return null; between(fx, ids[1], "여행", 70000); return null; } });
  same([result.counts, planOf(fx, "2027-01", ids[1]), filledIn(fx, ids, "2027-01"), savedDue(fx, ids[1])], [COUNTS(4, 3, 1), "여행=70000", 3, "2027-01-29"], "4 섞였으면 사람 것이 이긴다: 방금 넣은 줄만 도로 뺀다");
});
await scene("4 넣은 줄을 사람이 고쳐 쓰고 다른 이름도 들어옴", async (fx) => {
  const ids = crowd(fx, 3), again = isMonthRead("2027-01"), change = (category, amount) => { fx.db.accountbook_budgets.find((row) => row.household_id === ids[1] && row.month === "2027-01" && row.category === category).amount = amount; };
  let put = false;
  const result = await stage(fx, { hook: (r) => {
    if (isInsert(r)) put = true;
    else if (put && again(r)) { put = false; change("식비", 333000); between(fx, ids[1], "여행", 70000); } // 다시 읽기 직전
    else if (r.method === "DELETE" && r.table === "accountbook_budgets") change("교통", 222000); // 도로 빼기 직전
    return null;
  } });
  same([result.counts, planOf(fx, "2027-01", ids[1]), filledIn(fx, ids, "2027-01")], [COUNTS(3, 2, 1), "교통=222000,식비=333000,여행=70000", 2], "4 넣은 줄을 그 사이 사람이 같은 이름으로 고쳐 썼으면(번호가 같다) 그 줄은 남기고 나머지만 도로 뺀다");
});
const isUndo = (r) => r.method === "DELETE" && r.table === "accountbook_budgets" && r.query.includes("or=(and(");
for (const [label, fails, answer] of [["한 번 실패", 1, () => failure(503, "down")], ["답을 한 번 잃음", 1, async (r) => { await r.forward(); return failure(503, "lost"); }], ["두 번 실패", 2, () => failure(503, "down")]]) await scene(`4 도로 빼기가 ${label}`, async (fx) => {
  const ids = crowd(fx, 3);
  let undone = 0;
  const result = await stage(fx, { hook: async (r) => { if (isInsert(r)) between(fx, ids[1], "여행", 70000); return isUndo(r) && (undone += 1) <= fails ? answer(r) : null; } });
  if (fails === 1) same([result.error, result.counts, undone, planOf(fx, "2027-01", ids[1]), filledIn(fx, ids, "2027-01"), savedDue(fx, ids[1])], [null, COUNTS(3, 2, 1), 2, "여행=70000", 2, "2027-01-29"], `4 도로 빼기가 ${label}: 한 번 더 보내 끝낸다(번호와 금액을 건 지우기라 두 번 보내도 같다)`);
  else {
    same([result.error?.code === "supabase_write_result_unknown", undone, savedDue(fx, ids[1]), locks(fx)], [true, 2, "2026-12-29", []], "4 도로 빼기가 두 번 모두 실패하면 오류로 남기고 날을 옮기지 않는다");
    await clock("2026-12-30 09:10", async () => { const next = await stage(fx); same([next.counts, planOf(fx, "2027-01", ids[1]), filledIn(fx, ids, "2027-01")], [COUNTS(3, 0, 3), text([...PLAN, ["여행", 70000]]), 2], "4 다음 날에는 그 달에 있는 예산을 그대로 둔다(사람이 이미 보고 쓰는 것일 수 있다)"); });
  }
});
await scene("4 여러 곳이 함께 섞임", async (fx) => {
  const ids = crowd(fx, 20);
  const result = await stage(fx, { hook: (r) => { if (isInsert(r)) for (const id of ids) between(fx, id, "여행", 70000); return null; } });
  same([result.counts, ids.every((id) => planOf(fx, "2027-01", id) === "여행=70000"), result.log.filter(isUndo).map((r) => r.query.split("and(").length - 1)], [COUNTS(20, 0, 20), true, [100, 40]], "4 도로 뺄 줄이 많으면 100줄씩 나눠 보낸다(주소가 길어 거절되지 않게)");
});
await scene("4 넣는 사이 다른 이름의 0원 줄이 들어옴", async (fx) => {
  const ids = crowd(fx, 2);
  const result = await stage(fx, { hook: (r) => { if (isInsert(r)) between(fx, ids[1], "여행", 0); return null; } });
  same([result.counts, planOf(fx, "2027-01", ids[1])], [COUNTS(2, 2), text([...PLAN, ["여행", 0]])], "4 0원 줄은 사람이 정한 예산이 아니라 넣은 줄을 빼지 않는다");
});
await scene("4 0원 줄을 치우는 사이 금액이 들어감", async (fx) => {
  turnOn(fx); seedPlan(fx, "2027-01", [["식비", 0], ["교통", 0]]);
  const clears = (r) => r.method === "DELETE" && r.table === "accountbook_budgets";
  const result = await stage(fx, { hook: (r) => { if (clears(r)) fx.db.accountbook_budgets.find((row) => row.month === "2027-01" && row.category === "식비").amount = 420000; return null; } });
  same([result.counts, result.left, planOf(fx, "2027-01"), savedDue(fx)], [COUNTS(1, 0, 1), false, "식비=420000", "2027-01-29"], "4 0원 줄만 치운다: 그 사이 사람이 적은 금액은 지우지도 덮지도 않고, 다시 읽어 이미 있는 달로 끝낸다");
});
for (const [label, reply, next, plans] of [
  ["하나도 저장하지 않고 빈 답", async () => [], COUNTS(2, 2), 2],
  ["모두 저장하고 일부만 답", async (r) => (await (await r.forward()).json()).slice(0, 3), COUNTS(2, 0, 2), 2],
]) await scene(`4 넣은 줄 수가 맞지 않음(${label})`, async (fx) => {
  const ids = crowd(fx, 2);
  const result = await stage(fx, { hook: async (r) => (isInsert(r) ? new Response(JSON.stringify(await reply(r)), { status: 201, headers: { "content-type": "application/json" } }) : null) });
  check(() => assert(/monthly_budget_insert_unverified/.test(String(result.error)) && ids.every((id) => savedDue(fx, id) === "2026-12-29") && !locks(fx).length, `${result.error}`), `4 넣은 줄 수가 맞지 않으면(${label}) 날을 옮기지 않고 오류로 남긴다`);
  await clock("2026-12-30 09:10", async () => { const again = await stage(fx); same([again.error, again.counts, filledIn(fx, ids, "2027-01")], [null, next, plans], `4 ${label}: 다음 날 한 벌만 들어 있다`); });
});
for (const [label, hook, after, budgets] of [
  ["넣기의 답을 잃음(들어감)", lost(isInsert), COUNTS(1, 0, 1), FULL],
  ["넣기의 답도 저장도 없음", (r) => (isInsert(r) ? failure(503, "down") : null), COUNTS(1, 1), ""],
  ["겹침이 아닌 거절", refused(isInsert), COUNTS(1, 1), ""],
  ["지운 가계부 때문의 거절(외래 키 — 저장소는 이것도 409 로 답한다)", (r) => (isInsert(r) ? new Response(JSON.stringify({ code: "23503", details: "Key (household_id)=(00000000-0000-4000-8000-000000000000) is not present in table \"households\".", hint: null, message: "insert or update on table \"accountbook_budgets\" violates foreign key constraint" }), { status: 409, headers: { "content-type": "application/json" } }) : null), COUNTS(1, 1), ""],
  ["넣은 뒤 다시 읽지 못함", (() => { let sent = false; return (r) => { if (isInsert(r)) sent = true; return sent && isMonthRead("2027-01")(r) ? failure(400, "read") : null; }; })(), COUNTS(1, 0, 1), FULL],
  ["날을 옮기지 못함", refused(isDueMove), COUNTS(1, 0, 1), FULL],
  ["날을 옮긴 답을 잃음", lost(isDueMove), COUNTS(0, 0), FULL],
  ["넣을 곳을 읽지 못함", refused((r) => r.method === "GET" && r.query.includes("monthly-budget-due:")), COUNTS(1, 1), ""],
  ["매달 값을 읽지 못함", refused((r) => r.method === "GET" && r.query.includes("monthly-budget:v1:")), COUNTS(1, 1), ""],
  ["그 달을 읽지 못함", refused(isMonthRead("2027-01")), COUNTS(1, 1), ""],
  ["가계부 목록을 읽지 못함", refused((r) => r.method === "GET" && r.table === "households" && r.query.includes("id=in.")), COUNTS(1, 1), ""],
]) await scene(`4 ${label}`, async (fx) => {
  turnOn(fx);
  const { error, run, log, logged } = await cron(fx, hook);
  check(() => assert(logged.length === 1 && logged[0].includes("scheduled_failed") && !logged[0].includes(HH), show(logged)), `4 ${label}: Workers 로그에 한 줄만 남고 가계부 번호가 없다`);
  check(() => assert(error && run.status === "error" && run.budgets?.error && run.errors.length === 1 && run.errors[0].startsWith("budgets:") && planOf(fx, "2027-01") === budgets && !locks(fx).length, `${error} ${show(run)} ${planOf(fx, "2027-01")} ${show(locks(fx))}`), `4 ${label}: 실행 기록에 오류로 남고 잠금은 남지 않는다`);
  check(() => assert(run.reports && !run.reports.error && run.cleanup && !run.cleanup.error && log.filter(isInsert).length <= 1, show(run)), `4 ${label}: 뒤 단계는 그대로 돌고 넣기를 되풀이하지 않는다`);
  await clock("2026-12-30 09:10", async () => {
    const next = await cron(fx);
    check(() => assert(!next.error && show(next.run.budgets) === show(after) && planOf(fx, "2027-01") === FULL && savedDue(fx) === "2027-01-29", `${next.error} ${show(next.run.budgets)} ${planOf(fx, "2027-01")} ${savedDue(fx)}`), `4 ${label}: 다음 날 이어서 끝난다(두 번 들어가지 않는다)`);
  });
});
await scene("4 앞 단계의 오류", async (fx) => {
  turnOn(fx);
  const { error, run } = await cron(fx, refused((r) => r.table === "accountbook_recurring"));
  check(() => assert(error && run.recurring?.error && show(run.budgets) === show(COUNTS(1, 1)) && planOf(fx, "2027-01") === FULL, show(run)), "4 정기 반영이 실패해도 매달 예산은 넣는다");
});
await scene("4 다른 실행이 처리 중", async (fx) => {
  turnOn(fx);
  const held = (r) => (r.table === "rpc/accountbook_claim_operation" && r.body.includes("cron:monthly-budget") ? new Response(JSON.stringify({ acquired: false }), { status: 200, headers: { "content-type": "application/json" } }) : null);
  const { error, run, log } = await cron(fx, held);
  check(() => assert(!error && run.status === "ok" && run.budgets.skipped_run === true && planOf(fx, "2027-01") === "" && savedDue(fx) === "2026-12-29" && !log.some(isInsert), show(run)), "4 다른 실행이 처리 중이면 건너뛰고 아무것도 쓰지 않는다");
});
await scene("4 두 실행이 함께", async (fx) => {
  const ids = crowd(fx, 6), [one, two] = await Promise.all([stage(fx), stage(fx)]);
  check(() => assert(!one.error && !two.error && filledIn(fx, ids, "2027-01") === 6 && [one, two].filter((r) => r.skipped).length === 1 && !locks(fx).length, `${show(one.counts)} ${show(two.counts)}`), "4 두 실행이 겹쳐도 한 번만 들어간다");
});
// 넣을 곳의 목록은 잠금을 잡기 전에 읽는다 — 그 사이 웹에서 바꾼 것을 따른다.
for (const [label, act, counts, plan, due] of [
  ["[지금 넣기] 뒤 그 달을 비움", async (fx) => { await press(fx, "fill", "2027-01"); seedPlan(fx, "2027-01", []); }, COUNTS(2, 1, 1), "", "2027-01-29"],
  ["끔", (fx) => press(fx, "off", "2026-12"), COUNTS(2, 1, 0, 1), "", "없음"],
  ["다른 달 예산으로 바꿈", async (fx) => { seedPlan(fx, "2026-12", [["식비", 7000]]); await press(fx, "save", "2026-12"); }, COUNTS(2, 1, 1), "식비=7000", "2027-01-29"],
]) await scene(`4 목록을 읽은 뒤 ${label}`, async (fx) => {
  turnOn(fx); turnOn(fx, PLAN, "2026-12-29", TRIP);
  let acted = 0;
  const result = await stage(fx, { hook: async (r) => { if (isClaim(r) && !acted++) await act(fx); return null; } });
  same([result.error, acted > 0, result.counts, planOf(fx, "2027-01"), savedDue(fx), planOf(fx, "2027-01", TRIP)], [null, true, counts, plan, due, FULL], `4 목록을 읽은 뒤 ${label}: 바꾼 것을 따르고 다른 가계부는 넣는다`);
});
await scene("4 넣는 사이 끄기·지금 넣기", async (fx) => {
  turnOn(fx); turnOn(fx, PLAN, "2026-12-29", TRIP);
  let done = null;
  const result = await stage(fx, { hook: async (r) => { if (isInsert(r) && !done && r.body.includes(HH)) { done = "진행"; done = await press(fx, "off", "2026-12"); } return null; } });
  check(() => assert(!result.error && savedRows(fx) === "없음" && savedDue(fx) === "없음" && savedDue(fx, TRIP) === "2027-01-29", `${savedRows(fx)} ${savedDue(fx)}`), "4 넣는 사이 끄면 꺼진 채로 있다(날만 되살아나지 않는다)");
  turnOn(fx); seedPlan(fx, "2027-01", []); seedPlan(fx, "2027-02", [["식비", 700000]]);
  let again = null;
  await stage(fx, { hook: async (r) => { if (isInsert(r) && !again) { again = "진행"; await press(fx, "off", "2027-02"); again = await press(fx, "save", "2027-02"); } return null; } });
  same([savedRows(fx), savedDue(fx), planOf(fx, "2027-01")], ["식비=700000", "2027-02-26", FULL], "4 넣는 사이 껐다가 2월 화면에서 다시 켜면 그 날(3월 몫)을 앞으로 당기지 않는다");
  turnOn(fx); seedPlan(fx, "2027-01", []);
  let pressed = null;
  const second = await stage(fx, { hook: async (r) => { if (isInsert(r) && !pressed) { pressed = "진행"; pressed = await press(fx, "fill", "2027-01"); } return null; } });
  check(() => assert(!second.error && /msg=monthly_budget_filled/.test(pressed.location) && planOf(fx, "2027-01") === FULL && savedDue(fx) === "2027-01-29", `${pressed.decoded} ${planOf(fx, "2027-01")} ${savedDue(fx)}`), "4 넣는 사이 [지금 넣기] 를 눌러도 한 벌만 들어간다");
});

// ── 5. 저장소 호출의 몫과 여러 가계부 ───────────────────────────────────────────────────────────────
for (const [label, count, calls, counts, left] of [["넣을 곳이 없는 날", 0, 1, COUNTS(0, 0), false], ["한 곳", 1, 9, COUNTS(1, 1), false], ["49곳", 49, 9, COUNTS(49, 49), false], ["50곳", 50, 10, COUNTS(50, 50), false], ["100곳", 100, 17, COUNTS(100, 100), false]]) await scene(`5 ${label}`, async (fx) => {
  const ids = crowd(fx, count), result = await stage(fx);
  same([result.calls, result.counts, result.left, filledIn(fx, ids, "2027-01"), locks(fx).length], [calls, counts, left, count, 0], `5 ${label}: 호출 ${calls}번`);
});
await scene("5 120곳", async (fx) => {
  const ids = crowd(fx, 120), first = await stage(fx);
  same([first.counts, first.left, first.partial, first.calls <= 18, filledIn(fx, ids, "2027-01"), locks(fx).length], [COUNTS(100, 100), true, true, true, 100, 0], "5 120곳: 첫날 100곳까지 넣고 넘긴다(호출 18 이하)");
  await clock("2026-12-30 09:10", async () => { const next = await stage(fx); same([next.counts, next.left, filledIn(fx, ids, "2027-01"), ids.every((id) => savedDue(fx, id) === "2027-01-29")], [COUNTS(20, 20), false, 120, true], "5 120곳: 다음 날 나머지를 넣는다"); });
});
for (const [label, used, expected] of [["몫이 넉넉", 26, [10 - 1, COUNTS(1, 1), false]], ["잠금을 잡을 몫이 모자람", 27, [1, COUNTS(0, 0), true]], ["읽을 몫도 없음", 36, [0, COUNTS(0, 0), true]]]) await scene(`5 앞 단계가 ${used}번 씀`, async (fx) => {
  turnOn(fx);
  const result = await stage(fx, { used });
  same([result.calls, result.counts, result.left], expected, `5 앞 단계가 ${used}번 쓴 날(${label}): 뒤 단계 몫 8번을 남긴다`);
  check(() => assert(result.budget.limit - result.budget.used >= 8 && !locks(fx).length, `남은 ${result.budget.limit - result.budget.used}`), `5 앞 단계가 ${used}번 쓴 날: 남은 몫 8 이상, 잠금 없음`);
});
await scene("5 줄이 많은 매달 값", async (fx) => {
  const many = Array.from({ length: 100 }, (_, i) => [`분류${String(i).padStart(3, "0")}`, 1000 + i]), ids = crowd(fx, 7, many);
  const first = await stage(fx);
  same([first.counts, first.left, filledIn(fx, ids, "2027-01", text(many)), Math.max(...first.log.filter(isInsert).map((r) => JSON.parse(r.body).length))], [COUNTS(7, 5), true, 5, 500], "5 한 번에 500줄까지만 넣고 나머지는 다음 날로 넘긴다");
  await clock("2026-12-30 09:10", async () => { const next = await stage(fx); same([next.counts, filledIn(fx, ids, "2027-01", text(many))], [COUNTS(2, 2), 7], "5 다음 날 나머지를 넣는다"); });
});
await scene("5 그 달 예산이 1,000줄을 넘음", async (fx) => {
  // 저장소가 1,000줄에서 자르면 뒤쪽 가계부는 예산이 있어도 비어 보인다 — 비었다고 보지 않는다.
  fx.db.__max_rows = 1000;
  const ids = crowd(fx, 14), own = Array.from({ length: 95 }, (_, i) => [`내 줄${i}`, 7]);
  for (const id of ids.slice(0, 12)) seedPlan(fx, "2027-01", own, id);
  const first = await stage(fx);
  same([first.counts, first.left, filledIn(fx, ids, "2027-01", text(own)), filledIn(fx, ids, "2027-01")], [COUNTS(14, 0, 11), true, 12, 0], "5 다 읽지 못한 가계부는 넣지 않고 넘긴다(사람이 정한 예산과 섞이지 않는다)");
  await clock("2026-12-30 09:10", async () => { const next = await stage(fx); same([next.counts, next.left, filledIn(fx, ids, "2027-01", text(own)), filledIn(fx, ids, "2027-01")], [COUNTS(3, 2, 1), false, 12, 2], "5 다음 날 나머지를 끝낸다"); });
});
await scene("5 한 가계부의 줄이 1,000개를 넘음", async (fx) => {
  fx.db.__max_rows = 1000;
  const ids = crowd(fx, 3), many = (amount) => Array.from({ length: 1200 }, (_, i) => [`내 줄${i}`, amount]);
  seedPlan(fx, "2027-01", many(7), ids[0]);
  const first = await stage(fx);
  same([first.counts, first.left, savedDue(fx, ids[0])], [COUNTS(3, 0, 1), true, "2027-01-29"], "5 값 있는 줄이 1,000개를 넘는 가계부도 ‘이미 있음’ 으로 끝난다");
  await clock("2026-12-30 09:10", async () => { const next = await stage(fx); same([next.counts, next.left, filledIn(fx, ids, "2027-01")], [COUNTS(2, 2), false, 2], "5 뒤 가계부가 날마다 밀리지 않는다"); });
  turnOn(fx); for (const id of ids) { turnOn(fx, PLAN, "2026-12-29", id); seedPlan(fx, "2027-01", [], id); } seedPlan(fx, "2027-01", many(0), ids[0]);
  const zeros = await stage(fx);
  same([zeros.counts, zeros.left, planOf(fx, "2027-01", ids[1])], [COUNTS(4, 4), false, FULL], "5 0원 줄이 아무리 많아도 다른 가계부를 막지 않는다");
});
await scene("5 넣은 뒤 다시 읽기가 1,000줄에서 잘림", async (fx) => {
  const ids = crowd(fx, 3);
  fx.db.__max_rows = 1000;
  const own = Array.from({ length: 998 }, (_, i) => [`사람 줄${i}`, 1]);
  const result = await stage(fx, { hook: (r) => { if (isInsert(r)) { for (const [name, amount] of own) between(fx, ids[1], name, amount); between(fx, ids[2], "여행", 1); } return null; } });
  same([result.counts, result.left, ids.map((id) => savedDue(fx, id))], [COUNTS(3, 0, 1), true, ["2026-12-29", "2027-01-29", "2026-12-29"]], "5 다 읽지 못했으면 섞인 것이 보인 가계부만 끝내고 나머지는 날을 옮기지 않는다");
  same(ids.map((id) => planOf(fx, "2027-01", id)), ["", text(own), "여행=1"], "5 섞였는지 모르는 가계부에서도 방금 넣은 줄을 도로 뺀다(사람이 정한 예산만 남는다)");
  await clock("2026-12-30 09:10", async () => { const next = await stage(fx); same([next.counts, next.left, ids.map((id) => planOf(fx, "2027-01", id))], [COUNTS(2, 1, 1), false, [FULL, text(own), "여행=1"]], "5 다음 날 다시 보고 빈 달에만 넣는다"); });
});
await scene("5 0원 줄 999개", async (fx) => {
  // 0원 줄을 남긴 채 넣으면 그 달이 1,000줄을 넘어 웹 예산 화면이 뒤쪽 줄을 보지 못하고, 그 화면에서 저장하면 보이지 않던 줄이 사라진다.
  fx.db.__max_rows = 1000;
  turnOn(fx, [["힣 둘", 6], ["힣 하나", 5]]); seedPlan(fx, "2027-01", Array.from({ length: 999 }, (_, i) => [`가 ${String(i).padStart(3, "0")}`, 0]));
  const result = await stage(fx), card = strip(cardOf(await open(fx, "2027-01")));
  same([result.counts, result.left, planOf(fx, "2027-01"), card.includes("켜짐"), card.includes("달라요")], [COUNTS(1, 1), false, "힣 둘=6,힣 하나=5", true, false], "5 0원 줄이 많던 달도 넣은 뒤에는 넣은 줄만 있고 웹 화면이 모두 읽는다");
});
await scene("5 0원 줄이 1,000개를 넘는 가계부가 앞에 있음", async (fx) => {
  fx.db.__max_rows = 1000;
  const ids = crowd(fx, 3);
  seedPlan(fx, "2027-01", [["식비", 300000], ...Array.from({ length: 1200 }, (_, i) => [`가 ${i}`, 0])], ids[0]); seedPlan(fx, "2027-01", [["여행", 70000]], ids[1]); seedPlan(fx, "2027-01", [["여행", 0]], ids[2]);
  const result = await stage(fx), sent = result.log.filter(isInsert).map((r) => [...new Set(JSON.parse(r.body).map((row) => row.household_id))]);
  same([result.counts, result.left, planOf(fx, "2027-01", ids[1]), planOf(fx, "2027-01", ids[2]), sent], [COUNTS(3, 1, 2), false, "여행=70000", FULL, [[ids[2]]]], "5 0원 줄이 다른 가계부의 값 있는 줄을 가리지 않고(빈 달에만 넣으러 간다), 가려져 보이지 않는 0원 줄도 치운다");
});
await scene("5 겹친 뒤 다시 읽기가 1,000줄에서 잘림", async (fx) => {
  const ids = crowd(fx, 3);
  let turns = 0;
  const result = await stage(fx, { hook: (r) => { if (isInsert(r) && !turns++) { for (let i = 0; i < 1000; i += 1) between(fx, ids[0], i ? `사람 줄${i}` : "식비", 3); } return null; } });
  same([result.counts, result.left, turns, ids.map((id) => savedDue(fx, id)), filledIn(fx, ids, "2027-01")], [COUNTS(3, 0, 1), true, 1, ["2027-01-29", "2026-12-29", "2026-12-29"], 0], "5 겹친 뒤 다시 읽지 못한 가계부에는 넣지 않고 넘긴다");
});
await scene("5 둘째 쪽에서 겹침", async (fx) => {
  const ids = crowd(fx, 60);
  let turns = 0;
  const result = await stage(fx, { hook: (r) => { if (isInsert(r) && (turns += 1) === 2) between(fx, ids[55], "식비", 300000); return null; } });
  same([result.counts, result.left, turns, filledIn(fx, ids, "2027-01"), planOf(fx, "2027-01", ids[55]), result.calls <= 18], [COUNTS(60, 50), true, 2, 50, "식비=300000", true], "5 한 번 더 넣을 몫이 없으면 그 쪽을 다음 날로 넘긴다");
  await clock("2026-12-30 09:10", async () => { const next = await stage(fx); same([next.counts, next.left, filledIn(fx, ids, "2027-01")], [COUNTS(10, 9, 1), false, 59], "5 다음 날 나머지를 넣는다"); });
});
await scene("5 지운 가계부를 치울 몫이 없음", async (fx) => {
  const ids = crowd(fx, 60), dead = [ids[0], ids[55]];
  fx.db.households = fx.db.households.filter((row) => !dead.includes(row.id));
  let turns = 0;
  const result = await stage(fx, { hook: (r) => { if (isInsert(r) && (turns += 1) === 2) between(fx, ids[52], "여행", 70000); return null; } });
  same([result.counts, result.left, result.partial, result.calls, savedDue(fx, ids[55])], [COUNTS(60, 57, 1, 0, 1), true, true, 18, "2026-12-29"], "5 지운 가계부를 치울 몫이 없으면 넘긴 것으로 남는다");
  await clock("2026-12-30 09:10", async () => { const next = await stage(fx); same([next.counts, savedDue(fx, ids[55])], [COUNTS(1, 0, 0, 0, 1), "없음"], "5 다음 날 치운다"); });
});
await scene("5 깨진 값이 앞에 있어도 뒤로 나아간다", async (fx) => {
  const ids = crowd(fx, 60);
  for (const id of ids.slice(0, 50)) putSetting(fx, planKey(id), "{깨짐");
  const result = await stage(fx);
  same([result.counts, result.left, result.partial, filledIn(fx, ids, "2027-01")], [COUNTS(60, 10, 0, 0, 0, 50), false, true, 10], "5 앞 쪽이 모두 읽을 수 없는 값이어도 다음 쪽을 넣는다");
});
await scene("5 정기 반영이 많은 날", async (fx) => {
  turnOn(fx);
  // 정기 규칙이 많아 앞 단계가 몫을 다 쓴 날에도 실행 전체가 한도 안이고, 자동 리포트·정리·실행 기록은 돈다.
  for (let i = 0; i < 300; i += 1) { const id = addHousehold(fx, uuid(500 + i)); fx.db.household_members.push({ household_id: id, user_id: "user-bin", role: "owner", created_at: "2026-07-01T00:00:00.000Z" }); fx.db.accountbook_recurring.push({ id: `rule-${i}`, household_id: id, type: "expense", amount: 1000 + i, category: "구독", memo: `구독${i}`, payment_method: "", day_of_month: 29, user_id: "user-bin", is_active: true, last_applied_month: "2026-11", created_at: "2026-07-01T00:00:00+09:00" }); }
  fx.db.accountbook_transaction_audit = [...(fx.db.accountbook_transaction_audit || []), { id: 9183, created_at: "2026-01-01T00:00:00.000Z" }];
  const { log, run, error } = await cron(fx), swept = !fx.db.accountbook_transaction_audit.some((row) => row.id === 9183);
  check(() => assert(swept && run.cleanup.ok === true && run.cleanup.audit_deleted >= 1 && !run.reports.skipped_run && log.some((r) => r.query.includes("cron_report_cursor_v22930")), show(run)), "5 정기 반영이 많은 날에도 자동 리포트 단계와 기록 정리가 건너뛰지 않고 실제로 돈다");
  check(() => assert(!error && log.length <= 50 && ["recurring", "budgets", "reports", "cleanup"].every((stageName) => run?.[stageName] && !run[stageName].error) && run.recurring.applied > 0 && show(run.budgets) === show(COUNTS(0, 0, 0, 0, 0, 0, { left: true, partial: true })), `${error} DB ${log.length} ${show(run)}`), "5 정기 반영이 많은 날에도 한 실행의 호출은 50 이하이고 단계가 모두 오류 없이 돈다(매달 예산은 다음 날로)");
  await clock("2026-12-30 09:10", async () => { const next = await cron(fx); same([next.error, next.run.budgets, planOf(fx, "2027-01"), savedDue(fx)], [null, COUNTS(1, 1), FULL, "2027-01-29"], "5 정기 반영이 많아 못 넣은 가계부는 다음 날 넣는다"); });
});
await scene("5 월요일이면서 넣는 날", async (fx) => {
  // 정기 기록 60 · 매달 예산 한 곳 · 주간 리포트 40곳이 한 실행에 몰린다. 네 단계가 모두 실제로 일하고, 못 만든 리포트는 다음 날 잇는다.
  fx.db.accountbook_recurring.length = 0; turnOn(fx, PLAN, "2027-03-29");
  for (let i = 0; i < 60; i += 1) {
    const id = addHousehold(fx, uuid(500 + i));
    fx.db.household_members.push({ household_id: id, user_id: "user-bin", role: "owner", created_at: "2026-07-01T00:00:00.000Z" });
    fx.db.accountbook_recurring.push({ id: `rule-${i}`, household_id: id, type: "expense", amount: 1000 + i, category: "구독", memo: `구독${i}`, payment_method: "", day_of_month: 29, user_id: "user-bin", is_active: true, last_applied_month: "2027-02", created_at: "2026-07-01T00:00:00+09:00" });
    if (i >= 40) continue;
    putSetting(fx, `free_report_preference:${id}`, JSON.stringify({ household_id: id, household_name: `예시 ${i}`, enabled: true, weekly: true, monthly: true }));
    for (let day = 22; day <= 24; day += 1) fx.db.transactions.push({ id: `t-${i}-${day}`, household_id: id, user_id: "user-bin", transaction_date: `2027-03-${day}`, type: "expense", amount: 1000 * day, category: "식비", memo: "장보기", payment_method: "", source_channel: "web", created_at: `2027-03-${day}T03:00:00.000Z` });
  }
  const { log, run, error } = await cron(fx);
  check(() => assert(!error && log.length <= 50 && run.recurring.applied === 60 && show(run.budgets) === show(COUNTS(1, 1)) && planOf(fx, "2027-04") === FULL && run.reports.generated > 0 && run.cleanup.ok === true, `${error} DB ${log.length} ${show(run)}`), "5 정기 기록·매달 예산·주간 리포트가 몰린 날: 네 단계가 모두 일하고 호출은 50 이하다");
  await clock("2027-03-30 09:10", async () => { const next = await cron(fx); check(() => assert(!next.error && next.log.length <= 50 && next.run.reports.generated > run.reports.generated && show(next.run.budgets) === show(COUNTS(0, 0)), show(next.run)), "5 못 만든 리포트는 다음 날 더 많이 만들어 잇는다"); });
}, { when: "2027-03-29 09:10" });
await scene("5 보통 날의 호출 수", async (fx) => {
  await cron(fx); // 그날의 첫 실행(리포트 등)
  const quiet = await cron(fx);
  turnOn(fx, PLAN, "2026-12-29");
  const waiting = await cron(fx);
  check(() => assert(quiet.log.length === waiting.log.length && waiting.log.filter((r) => r.query.includes("monthly-budget")).length === 1, `${quiet.log.length} ${waiting.log.length}`), "5 넣을 날이 아닌 날에는 켠 가계부가 있어도 호출이 하나뿐이다");
}, { when: "2026-12-24 09:10" });

// ── 6. 실행 기록·관리 화면·관제 ───────────────────────────────────────────────────────────────────
await scene("6 관리 화면", async (fx) => {
  turnOn(fx); await cron(fx);
  await clock("2026-12-30 09:10", () => cron(fx));
  await clock("2026-12-31 09:10", async () => { turnOn(fx); putSetting(fx, planKey(TRIP), "{깨짐"); putSetting(fx, dueKey(TRIP), "2026-12-29"); await cron(fx); });
  await clock("2027-01-02 09:10", () => cron(fx, refused((r) => r.query.includes("monthly-budget-due:"))));
  const stored = JSON.parse(settingValue(fx, "cron_run_log_v22978"));
  delete stored[3].budgets; putSetting(fx, "cron_run_log_v22978", JSON.stringify(stored)); // 이 칸이 없던 예전 기록
  Object.assign(fx.env, { ADMIN_PASSWORD: "v183-admin-2026", ADMIN_SESSION_SECRET: "v183-admin-session-secret", OPS_READ_TOKEN: "v183-ops-read-token-0123456789abcdef" });
  const login = await post(fx, "/login", { password: "v183-admin-2026" }, { cookie: "" }), cookie = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  const { html } = await page(fx, "/ops-dashboard", { cookie }), part = html.slice(html.indexOf("최근 예약 실행"));
  const heads = [...part.slice(0, part.indexOf("</thead>")).matchAll(/<th>([^<]*)<\/th>/g)].map((m) => m[1]), spot = heads.indexOf("매달 예산");
  const cells = [...part.slice(part.indexOf("<tbody>"), part.indexOf("</tbody>")).matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => strip(c[1])));
  same([heads, cells.map((row) => row.length), cells.map((row) => row[spot])], [["시작(KST)", "판", "상태", "정기 반영", "매달 예산", "자동 리포트", "남은 범위", "기록 정리", "오류 코드"], [9, 9, 9, 9], ["오류 db_400", "넣음 0 · 이미 있음 1 · 읽지 못한 값 1", "넣을 곳 없음", "-"]], "6 관리 화면의 예약 실행 표에 매달 예산 칸이 있다(그 칸이 없던 예전 기록은 ‘-’)");
  same(cells.map((row) => row[2]), ["오류", "일부 남음", "정상", "정상"], "6 실행 상태");
  check(() => assert(!part.includes(HH) && !settingValue(fx, "cron_run_log_v22978").includes("500000"), "가계부 번호·금액"), "6 실행 기록에 가계부 번호·금액이 없다");
});
await scene("6 관제가 읽는 상태", async (fx) => {
  const entry = (extra) => JSON.stringify([{ started_at: "2026-12-29T00:10:00.000Z", finished_at: "2026-12-29T00:10:02.000Z", status: "partial", version: "V22.9.183", errors: [], recurring: COUNTS(0, 0), ...extra }]);
  for (const [label, extra, note] of [["다음 날로 넘김", { budgets: COUNTS(1, 0, 0, 0, 0, 0, { left: true, partial: true }), reports: { partial: true } }, "budgets:partial"], ["오류", { budgets: { error: "db_503" } }, "budgets:db_503"], ["다른 단계", { budgets: COUNTS(0, 0), reports: { partial: true } }, "reports:partial"]]) {
    putSetting(fx, "cron_run_log_v22978", entry(extra));
    const status = await opsCronStatusV22994(fx.env);
    same([status.ok, status.last_status, status.last_error], [true, "partial", note], `6 관제가 읽는 까닭: ${label}`);
  }
});

// ── 7. 넣은 예산을 읽는 곳 ──────────────────────────────────────────────────────────────────────
for (const [label, room] of [["1:1", false], ["단톡방", true]]) await scene(`7 카카오톡 ${label}`, async (fx) => {
  fx.env.KAKAO_SKILL_SECRET = "validate-v229181-save-guard-secret";
  await say(fx, "생수 910원", { room });
  const home = String(fx.db.transactions[fx.db.transactions.length - 1].household_id);
  turnOn(fx, [["식비", 500000], ["교통", 150000]], "2026-12-29", home);
  await cron(fx);
  await clock("2027-01-02 12:00", async () => {
    const answer = await say(fx, "남은예산", { room });
    check(() => assert(planOf(fx, "2027-01", home) === "교통=150000,식비=500000" && answer.text.startsWith("💰 2027-01 예산 현황") && answer.text.includes("650,000원"), answer.text.replace(/\n/g, " / ").slice(0, 400)), `7 카카오톡 ${label}: 넣은 1월 예산으로 남은 예산을 답한다`);
  });
});
await scene("7 웹", async (fx) => {
  turnOn(fx); await cron(fx);
  await clock("2027-01-02 12:00", async () => {
    const html = strip(await open(fx, "2027-01"));
    check(() => assert(html.includes("910,000원") && html.includes("2월 예산이 비어 있으면 1월 29일 아침에 넣어요."), html.slice(0, 300)), "7 웹: 넣은 1월 예산이 보통 예산처럼 보이고 카드는 다음 달을 말한다");
  });
});

finish();
