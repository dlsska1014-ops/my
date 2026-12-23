// @build:imports-start
import { validMonth } from "../nlu/date-payment.js";
// @build:imports-end
// V22.9.184 월급날 기준 한 달 — 기간 셈만 한다(DB·화면·지금 시각을 읽지 않는다). 날짜는 모두 ‘YYYY-MM-DD’ 글자이고 오늘은 부르는 쪽이 넘긴다.
// 규칙(rule = { day, off }):
//  · 월급날 N일 = 그 달 N일. 없는 날(2월 30일)은 그 달 말일이고, 31 은 ‘말일’ 이다.
//  · 쉬는 날(토·일·관공서 공휴일·대체공휴일)이면 off 대로 — before = 앞 평일, after = 다음 평일, same = 날짜 그대로.
//  · 한 기간 = 월급날 ~ 다음 월급날 전날. 이름표 ym 은 월급날(적은 날짜)이 든 달이다.
// 수입 기록으로 시작일을 정하지 않는다 — 월급을 적지 않는 가계부가 많고, 기록을 고치면 기간이 움직이며, 다음 월급날을 미리 말할 수 없다.
//
// 해마다 바뀌는 쉬는 날. 2025~2027 을 한국천문연구원 달력자료(https://astro.kasi.re.kr/kor/life/post/calendarData?year=2027 — year 만 바꿔 세 해)와
// 2026-12-23 에 견주었다. 2025 의 임시공휴일(1/27)·대통령선거일(6/3)은 그 자료에 없어 따로 더한 것이다. 다음 해 월력요항이 나오면 여기에 한 줄을 더한다.
// 표에 없는 해는 토·일과 날짜가 정해진 공휴일만 알아 설·추석 둘레에서 며칠 어긋날 수 있고,
// 새로 정해진 임시공휴일은 넣기 전까지 하루 어긋날 수 있다(보는 기간만 다르고 저장된 것은 틀어지지 않는다).
const PAYDAY_HOLIDAYS_V229184 = new Set([
  "2025-01-27", "2025-01-28", "2025-01-29", "2025-01-30", "2025-03-03", "2025-05-06", "2025-06-03", "2025-10-06", "2025-10-07", "2025-10-08",
  "2026-02-16", "2026-02-17", "2026-02-18", "2026-03-02", "2026-05-25", "2026-06-03", "2026-08-17", "2026-09-24", "2026-09-25", "2026-10-05",
  "2027-02-08", "2027-02-09", "2027-05-03", "2027-05-13", "2027-07-19", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16", "2027-10-04", "2027-10-11", "2027-12-27",
]);
// 날짜가 정해진 공휴일. 노동절(5/1)·제헌절(7/17)은 2026년부터 관공서 공휴일이다(2026-04-28 국무회의 의결). 노동절은 그 전에도 은행이 쉬는 날이라 해와 상관없이 쉬는 날로 본다.
const PAYDAY_FIXED_HOLIDAYS_V229184 = new Set(["01-01", "03-01", "05-01", "05-05", "06-06", "08-15", "10-03", "10-09", "12-25"]);
const PAYDAY_OFF_RULES_V229184 = Object.freeze(["before", "after", "same"]);

function paydayAddDaysV229184(ymd, days) {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}
function paydayAddMonthsV229184(ym, delta) {
  return new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + delta, 1)).toISOString().slice(0, 7);
}
function paydayDayGapV229184(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}
function paydayWeekdayV229184(ymd) {
  return new Date(`${ymd}T00:00:00Z`).getUTCDay();
}
// 그 달의 N일(없는 날은 말일).
function paydayNominalV229184(ym, day) {
  const last = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
  return `${ym}-${String(Math.min(Number(day), last)).padStart(2, "0")}`;
}
// 달력에 있는 날짜(2000~2099년)만 돌려준다. 아니면 빈 글.
function paydayYmdV229184(value) {
  const ymd = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || !validMonth(ymd.slice(0, 7))) return "";
  const day = Number(ymd.slice(8));
  return day >= 1 && paydayNominalV229184(ymd.slice(0, 7), day) === ymd ? ymd : "";
}

function isPaydayOffDayV229184(ymd) {
  const weekday = paydayWeekdayV229184(ymd), monthDay = ymd.slice(5);
  return weekday === 0 || weekday === 6 || PAYDAY_HOLIDAYS_V229184.has(ymd) || PAYDAY_FIXED_HOLIDAYS_V229184.has(monthDay) || (monthDay === "07-17" && ymd >= "2026");
}

// 저장·폼에서 온 값을 규칙으로. 월급날이 1~31 의 정수(숫자나 글자)가 아니거나 쉬는 날 규칙이 셋 중 하나가 아니면 null.
// 글자로 바꾸기 전에 자료형부터 본다 — 저장된 값이 깨져 그 칸에 객체·배열이 들어 있어도 화면이 멈추거나 그 값을 월급날로 읽지 않게.
function paydayRuleV229184(value) {
  const day = value?.day, off = value?.off;
  if (!["number", "string"].includes(typeof day) || !/^(?:[1-9]|[12]\d|3[01])$/.test(String(day)) || !PAYDAY_OFF_RULES_V229184.includes(off)) return null;
  return { day: Number(day), off };
}

// 그 달 월급이 들어오는 날.
function paydayOfMonthV229184(ym, rule) {
  let ymd = paydayNominalV229184(ym, rule.day);
  if (rule.off !== "same") while (isPaydayOffDayV229184(ymd)) ymd = paydayAddDaysV229184(ymd, rule.off === "after" ? 1 : -1);
  return ymd;
}

function paydayPeriodV229184(ym, rule) {
  const start = paydayOfMonthV229184(ym, rule), next = paydayOfMonthV229184(paydayAddMonthsV229184(ym, 1), rule);
  return { ym, start, end: paydayAddDaysV229184(next, -1), next, days: paydayDayGapV229184(start, next) };
}

// 그 날이 든 기간. 앞·뒤로 밀려도 월급날은 적은 달의 앞뒤 며칠 안이라 네 달만 보면 반드시 하나가 맞는다(validate-v229184-payday-cycle 이 모든 규칙·날로 센다).
function paydayPeriodOfV229184(ymd, rule) {
  for (const shift of [1, 0, -1, -2]) {
    const period = paydayPeriodV229184(paydayAddMonthsV229184(ymd.slice(0, 7), shift), rule);
    if (period.start <= ymd && ymd <= period.end) return period;
  }
  throw new Error("payday_period_not_found");
}

// 달력 달에서 넘어올 때: 이번 달이면 오늘이 든 기간, 아니면 그 달의 날이 가장 많이 든 기간(같으면 앞 기간).
function paydayPeriodForMonthV229184(ym, today, rule) {
  if (ym === today.slice(0, 7)) return paydayPeriodOfV229184(today, rule);
  const first = `${ym}-01`, last = paydayNominalV229184(ym, 31);
  let best = null;
  for (const shift of [-2, -1, 0, 1]) {
    const period = paydayPeriodV229184(paydayAddMonthsV229184(ym, shift), rule);
    const share = paydayDayGapV229184(period.start > first ? period.start : first, period.end < last ? period.end : last) + 1;
    if (share > 0 && (!best || share > best.share)) best = { period, share };
  }
  return best.period;
}

// 기간의 첫날만 보고 정하는 달력 달(첫날 + 15일이 든 달 — 기간의 날이 많이 든 쪽). 사이드바·예산 링크·챌린지처럼 달로 보는 것이 이 달을 쓴다.
// 규칙을 몰라도 정할 수 있어, 설정을 읽기 전에 그 달의 예산을 함께 읽을 수 있다.
function paydayMonthOfStartV229184(start) {
  return paydayAddDaysV229184(start, 15).slice(0, 7);
}

// 앞 기간과 견줄 범위. 끝난 기간은 앞 기간 전체와, 진행 중이면(마지막 날도) 앞 기간의 ‘지난달 같은 날짜’ 까지와 견준다 — 날수로 맞추면 매달 1일에 나가는 월세처럼
// 날짜가 정해진 지출이 한쪽에만 들어 며칠 동안 크게 어긋난다. 1일 기준에서는 두 방법이 같다. early = 지난달 같은 날짜가 아직 앞 기간의 첫날보다 앞(기간이 막 시작함) — 견주지 않는다.
// whole = 앞 기간의 끝까지 다 견준다(그때 끝 날짜가 지난달이 아닐 수 있어 화면은 ‘앞 기간’ 이라고 적는다). 화면 스크립트의 cyclePrevWindow(client/insight-main.js)가 같은 규칙이다.
function paydayCompareWindowV229184(period, today, rule) {
  const before = paydayPeriodV229184(paydayAddMonthsV229184(period.ym, -1), rule);
  if (today > period.end) return { start: before.start, end: before.end, whole: true, early: false };
  const same = paydayNominalV229184(paydayAddMonthsV229184(today.slice(0, 7), -1), Number(today.slice(8)));
  const early = same < before.start, end = early ? before.start : same > before.end ? before.end : same;
  return { start: before.start, end, whole: end === before.end, early };
}
// @build:exports-start
export {
  PAYDAY_OFF_RULES_V229184, paydayAddDaysV229184, paydayAddMonthsV229184,
  paydayCompareWindowV229184, paydayDayGapV229184, paydayMonthOfStartV229184, paydayNominalV229184,
  paydayPeriodForMonthV229184, paydayPeriodOfV229184, paydayPeriodV229184, paydayRuleV229184,
  paydayWeekdayV229184, paydayYmdV229184,
};
// @build:exports-end
