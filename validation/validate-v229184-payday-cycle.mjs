// V22.9.184 월급날 기준 한 달 — 기간 셈(domain/payday-cycle-v229184.js)과 주소·읽는 범위의 정하기(my/payday-view-v229184.js 의 순수 함수 셋). 화면·저장은 validate-v229184-payday-view.mjs.
//  · 월급날 N일(없는 날은 말일), 쉬는 날이면 앞 평일·다음 평일·날짜 그대로. 한 기간 = 월급날 ~ 다음 월급날 전날 → 어느 규칙에서도 모든 날이 기간 하나에만 든다.
//  · 진행 중인 기간을 앞 기간과 견줄 범위는 ‘지난달 같은 날짜’ 까지다(마지막 날도). 1일·그대로면 지금 화면의 비교(지난달 1일 ~ 같은 날짜)와 같다.
//  · 어떤 설정·주소·날에도 화면은 많아야 한 번 넘어가고, 넘어간 화면이 읽는 기록(그 달까지 + 다음 달로 넘어간 날)이 그 기간과 앞 기간을 모두 덮는다.
// 기대값은 이 파일에서 따로 셈한다(하루씩 세거나 달력 자료에서 옮긴 표). 오프라인 — DB·화면·바깥 요청 없음.
import assert from "node:assert/strict";
import {
  PAYDAY_OFF_RULES_V229184, paydayAddDaysV229184 as addDays, paydayAddMonthsV229184 as addYm, paydayCompareWindowV229184 as compareWindow, paydayDayGapV229184 as gap,
  paydayMonthOfStartV229184 as monthOfStart, paydayNominalV229184 as nominal, paydayPeriodForMonthV229184 as periodForMonth, paydayPeriodOfV229184 as periodOf,
  paydayPeriodV229184 as period, paydayRuleV229184 as parseRule, paydayWeekdayV229184 as weekday, paydayYmdV229184 as validYmd,
} from "../src/modules/domain/payday-cycle-v229184.js";
import { paydayAheadRangeV229184 as aheadRange, paydayClientCycleV229184 as clientCycle, paydayReadPlanV229184 as readPlan, paydayViewStateV229184 as viewState } from "../src/modules/my/payday-view-v229184.js";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };
// 하루하루 도는 셈은 어긋난 것을 모아 한 번에 단언한다(확인 수를 부풀리지 않는다).
const none = (wrong, message) => { assert.equal(wrong.length, 0, `${message} — 어긋남 ${wrong.length}건: ${wrong.slice(0, 6).join(" | ")}`); checks += 1; };

const OFFS = ["before", "after", "same"];
const RULES = OFFS.flatMap((off) => Array.from({ length: 31 }, (_, index) => ({ day: index + 1, off })));
const name = (rule) => `${rule.day}일·${rule.off}`;
// 이 파일의 날짜 셈(모듈의 것과 따로).
const stamp = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const ymdOf = (date) => date.toISOString().slice(0, 10);
const daysBetween = (from, to) => { const list = []; for (let at = Date.parse(from), end = Date.parse(to); at <= end; at += 86400000) list.push(new Date(at).toISOString().slice(0, 10)); return list; };
const DAYS = daysBetween("2026-01-01", "2027-12-31");

// ── 1. 쉬는 날 표: 달력 자료(한국천문연구원 월력요항)에서 옮긴 날짜와 이름. 토·일에 겹친 날도 적는다. ───────────────────────────
const CALENDAR = {
  2025: ["01-01 신정", "01-27 임시공휴일", "01-28 설 연휴", "01-29 설날", "01-30 설 연휴", "03-01 삼일절", "03-03 대체(삼일절)", "05-01 노동절(은행 휴무)", "05-05 어린이날·부처님오신날", "05-06 대체", "06-03 대통령선거", "06-06 현충일", "08-15 광복절", "10-03 개천절", "10-05 추석 연휴", "10-06 추석", "10-07 추석 연휴", "10-08 대체(추석)", "10-09 한글날", "12-25 성탄절"],
  2026: ["01-01 신정", "02-16 설 연휴", "02-17 설날", "02-18 설 연휴", "03-01 삼일절", "03-02 대체(삼일절)", "05-01 노동절", "05-05 어린이날", "05-24 부처님오신날", "05-25 대체(부처님오신날)", "06-03 지방선거", "06-06 현충일", "07-17 제헌절", "08-15 광복절", "08-17 대체(광복절)", "09-24 추석 연휴", "09-25 추석", "09-26 추석 연휴", "10-03 개천절", "10-05 대체(개천절)", "10-09 한글날", "12-25 성탄절"],
  2027: ["01-01 신정", "02-06 설 연휴", "02-07 설날", "02-08 설 연휴", "02-09 대체(설날)", "03-01 삼일절", "05-01 노동절", "05-03 대체(노동절)", "05-05 어린이날", "05-13 부처님오신날", "06-06 현충일", "07-17 제헌절", "07-19 대체(제헌절)", "08-15 광복절", "08-16 대체(광복절)", "09-14 추석 연휴", "09-15 추석", "09-16 추석 연휴", "10-03 개천절", "10-04 대체(개천절)", "10-09 한글날", "10-11 대체(한글날)", "12-25 성탄절", "12-27 대체(성탄절)"],
};
const REST = new Set(Object.entries(CALENDAR).flatMap(([year, list]) => list.map((line) => `${year}-${line.slice(0, 5)}`)));
const isWeekend = (ymd) => [0, 6].includes(new Date(`${ymd}T00:00:00Z`).getUTCDay());
const isRest = (ymd) => isWeekend(ymd) || REST.has(ymd);
for (const year of [2025, 2026, 2027]) {
  // 쉬는 날인지는 ‘그 날이 월급날이고 앞 평일 규칙일 때 시작일이 움직이는가’ 로 본다(모듈은 표를 내보내지 않는다).
  const wrong = daysBetween(`${year}-01-01`, `${year}-12-31`).filter((ymd) => (period(ymd.slice(0, 7), { day: Number(ymd.slice(8)), off: "before" }).start !== ymd) !== isRest(ymd));
  none(wrong, `1 ${year}년 쉬는 날이 달력 자료와 같다`);
}
ok(period("2025-07", { day: 17, off: "before" }).start === "2025-07-17", "1 제헌절은 2026년부터 쉬는 날이다(2025-07-17 은 목요일 그대로)");
eq([["2024-05", 1], ["2028-05", 1], ["2028-07", 17], ["2028-03", 1], ["2028-08", 15], ["2028-12", 25]].map(([ym, day]) => period(ym, { day, off: "before" }).start), ["2024-04-30", "2028-04-28", "2028-07-14", "2028-02-29", "2028-08-14", "2028-12-22"], "1 표에 없는 해도 날짜가 정해진 공휴일과 토·일은 안다");

// ── 2. 규칙·날짜 풀기 ─────────────────────────────────────────────────────────────────────────
eq([...PAYDAY_OFF_RULES_V229184], OFFS, "2 쉬는 날 규칙은 셋이고 앞 평일이 맨 앞이다");
for (const [label, value, want] of [["숫자", { day: 25, off: "before" }, { day: 25, off: "before" }], ["글자", { day: "31", off: "after" }, { day: 31, off: "after" }], ["1일", { day: "1", off: "same" }, { day: 1, off: "same" }], ["다른 칸이 섞임", { on: true, day: 9, off: "same", x: 1 }, { day: 9, off: "same" }]]) eq(parseRule(value), want, `2 규칙(${label})`);
for (const [label, value] of [["없음", null], ["빈 값", {}], ["0일", { day: 0, off: "before" }], ["32일", { day: 32, off: "before" }], ["앞자리 0", { day: "05", off: "before" }], ["소수", { day: "2.5", off: "before" }], ["음수", { day: -1, off: "before" }], ["지수 꼴", { day: "1e1", off: "before" }], ["빈칸", { day: " 25", off: "before" }], ["전각 숫자", { day: "２５", off: "before" }], ["배열", { day: [25, 1], off: "before" }], ["줄바꿈 꼬리", { day: "25\n", off: "before" }], ["숫자 하나 든 배열", { day: [25], off: "before" }], ["글자로 바꿀 수 없는 객체", JSON.parse('{"day":{"toString":1},"off":"before"}')], ["참", { day: true, off: "before" }],
  ["쉬는 날 규칙이 배열", { day: 25, off: ["before"] }], ["쉬는 날 규칙이 객체", JSON.parse('{"day":25,"off":{"toString":1}}')],
  ["쉬는 날 규칙 없음", { day: 25 }], ["모르는 규칙", { day: 25, off: "Before" }], ["원형 이름", { day: 25, off: "constructor" }], ["글자 하나", "25"]]) eq(parseRule(value), null, `2 규칙이 아니면 없는 것과 같다(${label})`);
for (const [value, want] of [["2026-12-24", "2026-12-24"], ["2028-02-29", "2028-02-29"], ["2027-02-29", ""], ["2026-13-01", ""], ["2026-00-10", ""], ["2026-04-31", ""], ["2026-12-00", ""], ["2026-12-32", ""], ["2026-1-5", ""], ["2026-12-24T00:00", ""], ["", ""], [null, ""], ["1999-12-31", ""], ["2100-01-01", ""], ["' or 1=1--", ""]]) eq(validYmd(value), want, `2 날짜 ${JSON.stringify(value)}`);
eq([nominal("2026-02", 31), nominal("2028-02", 30), nominal("2026-04", 31), nominal("2026-12", 25)], ["2026-02-28", "2028-02-29", "2026-04-30", "2026-12-25"], "2 없는 날은 말일이다");
eq([addDays("2026-12-31", 1), addDays("2028-03-01", -1), addYm("2026-01", -1), addYm("2026-12", 1), addYm("2026-05", -17), gap("2026-12-24", "2027-01-25"), weekday("2026-12-25")], ["2027-01-01", "2028-02-29", "2025-12", "2027-01", "2024-12", 32, 5], "2 날짜 더하기·빼기");

// ── 3. 기간: 빈틈도 겹침도 없다 ──────────────────────────────────────────────────────────────────
// 따로 셈한 월급날: 적은 날짜에서 쉬는 날이 아닐 때까지 하루씩 옮긴다(2025~2027 표 안에서만 견준다).
const paydayOf = (ym, rule) => { const [y, m] = ym.split("-").map(Number), last = stamp(y, m + 1, 0).getUTCDate(); let at = stamp(y, m, Math.min(rule.day, last)); if (rule.off !== "same") while (isRest(ymdOf(at))) at = new Date(at.getTime() + (rule.off === "after" ? 1 : -1) * 86400000); return ymdOf(at); };
{
  const wrong = [], long = [], short = [];
  for (const rule of RULES) for (let ym = "2024-01"; ym < "2030-01"; ym = addYm(ym, 1)) {
    const one = period(ym, rule), next = period(addYm(ym, 1), rule);
    if (!(one.ym === ym && one.start <= one.end && addDays(one.end, 1) === next.start && one.next === next.start && one.days === daysBetween(one.start, one.end).length)) wrong.push(`${name(rule)} ${ym}`);
    if (one.days > 41) long.push(`${name(rule)} ${ym} ${one.days}`); if (one.days < 20) short.push(`${name(rule)} ${ym} ${one.days}`);
  }
  none(wrong, "3 다음 기간의 첫날이 이 기간 끝 날의 다음 날이다(규칙 93 × 72달)");
  none([...long, ...short], "3 한 기간은 20~41일이다");
}
none(RULES.flatMap((rule) => { const wrong = []; for (let ym = "2025-02"; ym < "2027-12"; ym = addYm(ym, 1)) if (period(ym, rule).start !== paydayOf(ym, rule)) wrong.push(`${name(rule)} ${ym} ${period(ym, rule).start}≠${paydayOf(ym, rule)}`); return wrong; }), "3 월급이 들어오는 날이 따로 셈한 날과 같다");
{
  // 모든 날이 기간 하나에만 든다: 2년의 하루하루를 규칙 93개로.
  const wrong = [];
  for (const rule of RULES) { const starts = []; for (let ym = "2025-10"; ym < "2028-04"; ym = addYm(ym, 1)) starts.push(period(ym, rule)); let at = 0; for (const day of DAYS) { while (starts[at].end < day) at += 1; const found = periodOf(day, rule); if (found.start !== starts[at].start || found.end !== starts[at].end || day < found.start) wrong.push(`${name(rule)} ${day}`); } }
  none(wrong, "3 어느 날이든 그 날이 든 기간을 찾는다(규칙 93 × 730일)");
}
none(daysBetween("2026-01-01", "2027-12-31").filter((day) => { const one = periodOf(day, { day: 1, off: "same" }); return one.start !== `${day.slice(0, 7)}-01` || one.end !== nominal(day.slice(0, 7), 31); }), "3 1일·그대로는 달력의 한 달과 같다");
const R25 = { day: 25, off: "before" };
eq(["2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"].map((ym) => { const one = period(ym, R25); return `${one.start}~${one.end} ${one.days}`; }), ["2026-08-25~2026-09-22 29", "2026-09-23~2026-10-22 30", "2026-10-23~2026-11-24 33", "2026-11-25~2026-12-23 29", "2026-12-24~2027-01-24 32", "2027-01-25~2027-02-24 31"], "3 25일 월급날의 기간(추석·일요일·성탄절에 앞당김)");
eq([period("2026-12", { day: 25, off: "after" }).start, period("2027-02", { day: 9, off: "before" }).start, period("2026-09", { day: 24, off: "after" }).start, period("2027-02", { day: 31, off: "before" }).start, period("2026-02", { day: 30, off: "same" }).start], ["2026-12-28", "2027-02-05", "2026-09-28", "2027-02-26", "2026-02-28"], "3 긴 연휴는 여러 날 옮긴다");

// ── 4. 앞 기간과 견줄 범위 ────────────────────────────────────────────────────────────────────────
{
  const wrong = [];
  for (const rule of RULES) for (const today of DAYS) {
    const now = periodOf(today, rule), before = period(addYm(now.ym, -1), rule), got = compareWindow(now, today, rule);
    // 지난달 같은 날짜(없으면 말일)를 앞 기간 안으로 좁힌다. 오늘이 든 기간은 마지막 날에도 아직 진행 중이다.
    const [y, m, d] = today.split("-").map(Number), last = stamp(y, m, 0).getUTCDate(), same = ymdOf(stamp(y, m - 1, Math.min(d, last)));
    const early = same < before.start, end = early ? before.start : same > before.end ? before.end : same;
    if (got.start !== before.start || got.end !== end || got.whole !== (end === before.end) || got.early !== early) wrong.push(`${name(rule)} ${today} ${JSON.stringify(got)}`);
    // 화면은 앞 기간을 다 견주면 ‘앞 기간’, 아니면 ‘지난달 N일까지’ 라고 적는다 — 뒤의 말은 끝 날짜가 정말 지난달일 때만 나와야 한다.
    if (!got.whole && !got.early && got.end.slice(0, 7) !== addYm(today.slice(0, 7), -1)) wrong.push(`${name(rule)} ${today} 지난달이 아닌 끝 ${got.end}`);
    const past = compareWindow(before, today, rule), older = period(addYm(now.ym, -2), rule);
    if (past.start !== older.start || past.end !== older.end || !past.whole || past.early) wrong.push(`${name(rule)} ${today} 지난 기간 ${JSON.stringify(past)}`);
  }
  none(wrong, "4 진행 중이면 지난달 같은 날짜까지, 끝난 기간이면 앞 기간 전체(규칙 93 × 730일)");
}
none(DAYS.filter((today) => { const rule = { day: 1, off: "same" }, got = compareWindow(periodOf(today, rule), today, rule), pm = addYm(today.slice(0, 7), -1); const old = [`${pm}-01`, nominal(pm, Number(today.slice(8)))]; return got.start !== old[0] || got.end !== old[1]; }), "4 1일·그대로면 지금 화면의 비교(지난달 1일 ~ 같은 날짜)와 같다");
eq(compareWindow(period("2026-12", R25), "2026-12-24", R25), { start: "2026-11-25", end: "2026-11-25", whole: false, early: true }, "4 막 시작한 날(지난달 24일은 앞 기간의 첫날보다 앞)은 견줄 것이 없다");
eq(["2026-12-22", "2026-12-23"].map((today) => compareWindow(period("2026-11", R25), today, R25)), [{ start: "2026-10-23", end: "2026-11-22", whole: false, early: false }, { start: "2026-10-23", end: "2026-11-23", whole: false, early: false }], "4 월급날 전날(12/23)도 지난달 같은 날짜(11/23)까지다 — 앞 기간의 마지막 날(11/24)은 아직 넣지 않는다");
eq(compareWindow(period("2026-10", { day: 1, off: "after" }), "2026-11-01", { day: 1, off: "after" }), { start: "2026-09-01", end: "2026-09-30", whole: true, early: false }, "4 월급날이 밀려 기간이 다음 달까지 이어진 날(11/1)의 지난달 같은 날짜(10/1)는 앞 기간 뒤다 — 앞 기간 전체와 견준다");
eq(compareWindow(period("2026-10", R25), addDays("2026-11-24", 1), R25), { start: "2026-09-23", end: "2026-10-22", whole: true, early: false }, "4 끝난 기간은 앞 기간 전체와 견준다");

// ── 5. 달력 달 ↔ 기간 ───────────────────────────────────────────────────────────────────────────
{
  const wrong = [], today = "2027-06-15";
  for (const rule of RULES) for (let ym = "2025-03"; ym < "2027-06"; ym = addYm(ym, 1)) {
    const got = periodForMonth(ym, today, rule), counts = new Map();
    for (const day of daysBetween(`${ym}-01`, nominal(ym, 31))) { const start = periodOf(day, rule).start; counts.set(start, (counts.get(start) || 0) + 1); }
    const most = Math.max(...counts.values()), first = [...counts].find(([, count]) => count === most)[0]; // 같으면 앞 기간
    if (got.start !== first) wrong.push(`${name(rule)} ${ym} ${got.start}≠${first}`);
  }
  none(wrong, "5 지난 달을 열면 그 달의 날이 가장 많이 든 기간이다(같으면 앞 기간)");
}
none(DAYS.filter((today) => [R25, { day: 5, off: "after" }, { day: 31, off: "before" }].some((rule) => periodForMonth(today.slice(0, 7), today, rule).start !== periodOf(today, rule).start)), "5 이번 달을 열면 오늘이 든 기간이다");
{
  // 기간의 첫날만 보고 정하는 달(첫날 + 15일). 기간의 날이 그 달에 가장 많이 들거나, 며칠 차이로 옆 달과 비슷하다.
  const wrong = [], odd = [];
  for (const rule of RULES) for (let ym = "2025-03"; ym < "2027-11"; ym = addYm(ym, 1)) {
    const one = period(ym, rule), month = monthOfStart(one.start), counts = {}; for (const day of daysBetween(one.start, one.end)) counts[day.slice(0, 7)] = (counts[day.slice(0, 7)] || 0) + 1;
    if (!(counts[month] >= Math.max(...Object.values(counts)) - 6)) wrong.push(`${name(rule)} ${one.start} ${month} ${JSON.stringify(counts)}`);
    if (periodForMonth(month, "2028-06-01", rule).start !== one.start) odd.push(rule.day);
  }
  none(wrong, "5 기간의 첫날로 정한 달은 그 기간이 가장 많이 든 달이다(비슷하면 며칠 차이)");
  // 알려 둔 한계: 월급날이 달 가운데(13~19일)이면 기간 → 달 → 기간 으로 돌아올 때 옆 기간이 될 수 있다(두 달에 날이 반씩 든다).
  ok(odd.every((day) => day >= 13 && day <= 19) && odd.length < 80, `5 달로 갔다가 돌아오면 옆 기간이 되는 것은 월급날이 달 가운데일 때뿐이다(${odd.length}건 ${[...new Set(odd)].join(",")})`);
}

// ── 6. 주소와 설정으로 정하는 화면: 많아야 한 번 넘어가고, 읽은 기록이 그 기간을 덮는다 ──────────────────────────────────────────
const at = (path) => new URL(path, "https://malhaebook.com");
const open = (path, today, saved, extra = {}) => { const url = at(path), plan = readPlan(url, { today, ...extra }); return { url, plan, state: viewState({ value: saved === null ? undefined : typeof saved === "string" ? saved : JSON.stringify(saved), plan, url }) }; };
const on = (rule) => ({ on: true, ...rule }), off = (rule) => ({ on: false, ...rule });
{
  const wrong = [], samples = DAYS.filter((day, index) => index % 47 === 0 || (/-(01|24|31)$/.test(day) && index % 3 === 0));
  let opened = 0, moved = 0, ahead = 0;
  for (const rule of RULES.filter(({ day }) => [1, 2, 5, 9, 10, 14, 16, 17, 20, 24, 25, 28, 30, 31].includes(day))) for (const today of samples) {
    const thisMonth = today.slice(0, 7);
    for (const query of ["", `month=${thisMonth}`, `month=${addYm(thisMonth, -1)}`, `month=${addYm(thisMonth, -5)}`, `month=${addYm(thisMonth, 2)}`, `cycle=${today}`, `cycle=${addDays(today, -40)}`, `cycle=${addDays(today, 40)}`, `cycle=${period(addYm(thisMonth, -3), rule).start}`, `cycle=${periodOf(today, rule).start}`]) for (const saved of [on(rule), off(rule), null]) {
      let step = open(`/my/analysis?household_id=h&${query}`, today, saved), hops = 0;
      while (step.state.go && hops < 3) { step = open(step.state.go, today, saved); hops += 1; }
      opened += 1; if (hops) moved += 1;
      const { state, plan } = step, label = `${name(rule)} ${today} ${query} ${saved ? saved.on : "없음"}`;
      if (hops > 1 || step.url.searchParams.get("household_id") !== "h") { wrong.push(`${label} 넘어감 ${hops}`); continue; }
      if (!saved?.on) { if (state.period || step.url.searchParams.get("cycle") || aheadRange(state, plan)) wrong.push(`${label} 1일 기준인데 기간`); continue; }
      const { period: one, live } = state;
      if (!one) { wrong.push(`${label} 기간이 없음`); continue; }
      const first = `${addYm(plan.month, -11)}-01`, before = period(addYm(one.ym, -1), rule);
      // 읽는 기록 = 열한 달 앞의 1일부터 그 달까지 + (기간이 다음 달로 넘어가면) 다음 달 첫날부터 기간 끝까지. 기간이 그 달에 걸쳐 있어 둘 사이에 빈 날이 없다.
      const more = aheadRange(state, plan), readEnd = more ? more.end : plan.monthNext;
      if (!(first <= before.start && one.start < plan.monthNext && plan.monthNext === `${addYm(plan.month, 1)}-01` && one.next <= readEnd)) wrong.push(`${label} 읽는 범위 ${first}~${plan.monthNext} 와 이어 읽는 날이 ${before.start}~${one.end} 를 못 덮는다`);
      // 이어 읽는 날은 다음 달 첫날부터 기간 끝까지 딱 그만큼이다. 기간이 그 달 안에서 끝나면 이어 읽지 않는다.
      if (one.next > plan.monthNext ? more?.start !== plan.monthNext || more.end !== one.next : more !== null) wrong.push(`${label} 이어 읽는 날 ${JSON.stringify(more)} (기간 끝 ${one.end})`);
      if (more) ahead += 1;
      if (live !== (one.start <= today && today <= one.end) || one.start > today) wrong.push(`${label} 지금 기간 표시 ${live}`);
      if (!live && step.url.searchParams.get("cycle") !== one.start) wrong.push(`${label} 주소가 첫날이 아님`);
      if (live && step.url.searchParams.get("cycle")) wrong.push(`${label} 지금 기간인데 cycle`);
    }
  }
  none(wrong, `6 어떤 설정·주소·날에도 많아야 한 번 넘어가고 기록이 기간을 덮는다(${opened}번 가운데 ${moved}번 넘어감)`);
  ok(opened > 20000 && moved > 8000 && ahead > 3000, `6 실제로 많이 견주었다(${opened}/${moved}, 이어 읽음 ${ahead})`);
}
const T = "2026-12-10", go = (query, saved, today = T, extra) => open(`/my/analysis?household_id=h${query ? `&${query}` : ""}`, today, saved, extra).state.go;
for (const [label, query, saved, want] of [
  ["켜 둠·주소 값 없음", "", on(R25), ""], ["켜 둠·이번 달", "month=2026-12", on(R25), ""], ["켜 둠·지난 달", "month=2026-10", on(R25), "/my/analysis?household_id=h&cycle=2026-09-23"], ["켜 둠·앞날 달", "month=2027-02", on(R25), "/my/analysis?household_id=h"],
  ["켜 둠·기간 첫날", "cycle=2026-10-23", on(R25), ""], ["켜 둠·기간 가운데 날", "cycle=2026-11-01", on(R25), "/my/analysis?household_id=h&cycle=2026-10-23"], ["켜 둠·지금 기간의 첫날", "cycle=2026-11-25", on(R25), "/my/analysis?household_id=h"], ["켜 둠·앞날", "cycle=2027-03-01", on(R25), "/my/analysis?household_id=h"],
  ["켜 둠·빈 cycle(목록에서 지금 기간)", "cycle=", on(R25), ""], ["켜 둠·날짜가 아닌 cycle", "cycle=2026-13-99", on(R25), ""], ["둘 다 있으면 cycle 이 먼저", "month=2026-01&cycle=2026-10-23", on(R25), ""],
  ["꺼 둠·cycle", "cycle=2026-10-23", off(R25), "/my/analysis?household_id=h&month=2026-11"], ["정한 적 없음·cycle", "cycle=2026-10-23", null, "/my/analysis?household_id=h&month=2026-11"], ["꺼 둠·달", "month=2026-10", off(R25), ""],
  ["풀 수 없는 설정·cycle", "cycle=2026-10-23", "{", "/my/analysis?household_id=h&month=2026-11"], ["다른 값은 남긴다", "month=2026-10&q=%ED%8E%B8%EC%9D%98%EC%A0%90&err=payday_save_failed&setup=payday", on(R25), "/my/analysis?household_id=h&q=%ED%8E%B8%EC%9D%98%EC%A0%90&err=payday_save_failed&setup=payday&cycle=2026-09-23"],
]) eq(go(query, saved), want, `6 넘어가는 주소: ${label}`);
{
  const failed = (query) => { const url = at(`/my/analysis?household_id=h&${query}`), plan = readPlan(url, { today: T }); return viewState({ value: undefined, failed: true, plan, url }); };
  eq([failed("month=2026-10"), failed("cycle=2026-10-23&setup=payday")].map(({ go: to, period: one, failed: bad, setup, shown }) => [to, one, bad, setup, shown]), [["", null, true, false, true], ["", null, true, false, true]], "6 설정을 읽지 못하면 넘기지 않고 정하기 칸도 열지 않는다(1일 기준 + 한 줄)");
  const room = open("/my/analysis?household_id=h&cycle=2026-10-23&setup=payday", T, on(R25), { roomView: true });
  eq([room.state.shown, room.state.go, room.state.period, room.state.setup, room.plan.cycle, room.plan.month, room.plan.monthNext], [false, "", null, false, "", "2026-12", "2027-01-01"], "6 방 전용 보기는 설정·주소와 상관없이 1일 기준이고 읽는 범위도 그 달까지다");
  eq(["", "month=2026-10", "month=2027-01", "month=2026-13", "cycle=2026-10-23", "cycle=2026-10-10", "month=2026-01&cycle=2026-10-23"].map((query) => { const { month, monthNext } = readPlan(at(`/my/analysis?${query}`), { today: T }); return `${month} ${monthNext}`; }), ["2026-12 2027-01-01", "2026-10 2026-11-01", "2027-01 2027-02-01", "2026-12 2027-01-01", "2026-11 2026-12-01", "2026-10 2026-11-01", "2026-11 2026-12-01"], "6 설정을 읽기 전에 정하는 달: 기간 주소는 그 기간이 가장 많이 든 달, 나머지는 예전처럼 고른 달·이번 달이다");
}
for (const [label, value, want] of [["켬", '{"on":true,"day":25,"off":"before"}', true], ["끔", '{"on":false,"day":25,"off":"before"}', false], ["이미 풀린 값", { on: true, day: 25, off: "same" }, true], ["on 이 글자", '{"on":"true","day":25,"off":"before"}', false], ["on 이 1", '{"on":1,"day":25,"off":"before"}', false]]) eq(open("/my/analysis", T, value).state.saved.on, want, `6 저장된 값(${label})`);
for (const [label, value] of [["깨진 글", "{"], ["빈 글", ""], ["배열", "[]"], ["숫자", "7"], ["null", "null"], ["월급날 밖", '{"on":true,"day":40,"off":"before"}'], ["월급날이 배열", '{"on":true,"day":[25],"off":"before"}'], ["월급날이 객체", '{"on":true,"day":{"toString":1},"off":"before"}'], ["규칙 없음", '{"on":true,"day":25}']]) eq([open("/my/analysis", T, value).state.saved, open("/my/analysis", T, value).state.period], [null, null], `6 저장된 값을 풀 수 없으면 정하지 않은 것과 같다(${label})`);
eq(["payday_day_required", "payday_save_failed", "payday_save_busy", "payday_save_unknown", "constructor", "household_scope", ""].map((code) => !!open(`/my/analysis?err=${code}`, T, null).state.notice), [true, true, true, true, false, false, false], "6 알림은 이 기능의 까닭 넷만 보인다");

// ── 7. 화면 스크립트에 넘기는 기간들 ────────────────────────────────────────────────────────────────
none(RULES.flatMap((rule) => ["2026-01-02", "2026-06-15", "2026-12-24", "2027-10-05"].filter((today) => { const one = periodOf(today, rule), { starts, at: index, live, since } = clientCycle({ period: one, rule, live: true }, "2026-05-02"); return !(starts.length === 13 && index === 11 && live === true && since === "2026-05-02" && starts[11] === one.start && starts[12] === one.next && starts[10] === period(addYm(one.ym, -1), rule).start && starts.every((start, i) => i === 0 || start > starts[i - 1])); }).map((today) => `${name(rule)} ${today}`)), "7 기간 첫날 열셋: 열두째가 보고 있는 기간, 마지막은 그다음 기간의 첫날");

console.log(`PASS: V22.9.184 월급날 기준 한 달 — 쉬는 날 표·규칙 풀기·기간·비교 범위·달과 기간·넘어가는 주소와 읽는 범위 (${checks} checks)`);
