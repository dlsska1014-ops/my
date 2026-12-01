// @build:imports-start
import { safeArray } from "../admin/backup-compare.js";
import { refundAdjustedStats, refundDeductionsInRange } from "../domain/refund-links.js";
import { budgetSummary } from "../domain/budgets.js";
import { isRecurringSourceRow } from "../domain/spending-outlook.js";
import { calculateStats } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.150 홈 개편(디자인 시스템 2판 홈 + 흐름 그래프): 홈이 이미 읽은 값(이번 달 기록·지난달 날짜별 금액·예산·환불 차감·정기 예정)으로만
// 계산한다 — 새 DB 읽기가 없다. 숫자는 화면이 이미 쓰는 식을 그대로 다시 부른다(같은 값이 두 식으로 갈라지지 않게).
// - 이번 달 누계 = budgetSummary(그날까지).budgetedExpense — 머리 카드 ‘예산 쓴 돈’ 과 같은 식(분류별 예산이면 그 분류만, 환불 차감 반영).
// - 지난달 누계 = refundAdjustedStats(calculateStats(그날까지)).totals.expense — 요약 카드 ‘지난달 1~N일보다’ 의 prevStats 와 같은 식.
// - 이대로면 = monthSpendingOutlook(…).budget.path — 홈 문장 ‘이대로면 … 남아요/넘어요/먼저 끝나요’ 와 같은 근거.
// - 무지출 = domain/analytics.js noSpendDaysFrom 과 같은 셈(가계부를 시작한 날부터, 그 달에 직접 적은 기록이 하나도 없으면 세지 않음).

function homeV2DaysInMonthV229150(month = "") {
  const [y, m] = String(month).split("-").map(Number);
  return y && m ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 0;
}
function homeV2KeyV229150(month = "", day = 1) {
  return `${month}-${String(day).padStart(2, "0")}`;
}
function homeV2ShiftV229150(dateKey = "", days = 0) {
  const ms = Date.parse(`${dateKey}T00:00:00Z`);
  return Number.isFinite(ms) ? new Date(ms + days * 86400000).toISOString().slice(0, 10) : "";
}
// 0 = 일요일 … 6 = 토요일
function homeV2WeekdayV229150(dateKey = "") {
  const ms = Date.parse(`${dateKey}T00:00:00Z`);
  return Number.isFinite(ms) ? new Date(ms).getUTCDay() : 0;
}
function homeV2PrevMonthV229150(month = "") {
  const [y, m] = String(month).split("-").map(Number);
  if (!y || !m) return "";
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

// 1일부터 lastDay 까지 날마다 예산과 견주는 누계(머리 카드 ‘예산 쓴 돈’ 과 같은 식). 기록·차감이 있는 날만 다시 센다.
function homeV2BudgetSeriesV229150({ month = "", rows = [], budgets = [], refundDeductions = [], lastDay = 0 } = {}) {
  const list = safeArray(rows).filter((row) => row && String(row.transaction_date || "").slice(0, 7) === month);
  const deductions = safeArray(refundDeductions).filter((entry) => entry && Number(entry.amount) > 0);
  const changed = new Set([
    ...list.filter((row) => row.type !== "income").map((row) => String(row.transaction_date)),
    ...deductions.map((entry) => String(entry.transaction_date)),
  ]);
  const series = [];
  let value = 0;
  for (let day = 1; day <= lastDay; day += 1) {
    const key = homeV2KeyV229150(month, day);
    if (changed.has(key)) {
      const upTo = list.filter((row) => String(row.transaction_date) <= key);
      const cut = deductions.filter((entry) => String(entry.transaction_date) <= key);
      value = Number(budgetSummary(upTo, budgets, { refundDeductions: cut }).budgetedExpense || 0);
    }
    series.push(value);
  }
  return series;
}

// 지난달 1일부터 lastDay(지난달 말일을 넘지 않음)까지 날마다 지출 누계(요약 카드의 prevStats 와 같은 식 — 그날의 값이 ‘지난달 1~N일’ 금액).
function homeV2PrevSeriesV229150({ prevMonth = "", prevRows = [], refundEntries = [], lastDay = 0 } = {}) {
  const list = safeArray(prevRows).filter((row) => row && String(row.transaction_date || "").slice(0, 7) === prevMonth);
  if (!list.length) return [];
  const end = Math.min(lastDay, homeV2DaysInMonthV229150(prevMonth));
  const changed = new Set([
    ...list.filter((row) => row.type !== "income").map((row) => String(row.transaction_date)),
    ...safeArray(refundEntries).filter((entry) => String(entry?.transaction_date || "").slice(0, 7) === prevMonth).map((entry) => String(entry.transaction_date)),
  ]);
  const series = [];
  let value = 0;
  for (let day = 1; day <= end; day += 1) {
    const key = homeV2KeyV229150(prevMonth, day);
    if (changed.has(key)) {
      const stats = refundAdjustedStats(calculateStats(list.filter((row) => String(row.transaction_date) <= key)), refundDeductionsInRange(refundEntries, `${prevMonth}-01`, key));
      value = Number(stats?.totals?.expense || 0);
    }
    series.push(value);
  }
  return series;
}

// 흐름 그래프의 자료. 이번 달(오늘까지)·지난 달(말일까지)만 그린다 — 다음 달은 null.
// basis: 예산 기준(total = 전체 예산, category = 분류별 예산). 지난달 금액에는 분류가 없어(날짜·금액만 읽음) 분류별 예산 달에는 지난달 선을 그리지 않는다.
function homeV2PaceModelV229150({ month = "", todayStr = "", rows = [], budgets = [], budget = null, refundDeductions = [], prevRows = [], refundEntries = [], outlookBudget = null } = {}) {
  const days = homeV2DaysInMonthV229150(month);
  if (!days || !todayStr) return null;
  const thisMonth = todayStr.slice(0, 7);
  if (month > thisMonth) return null;
  const isCurrent = month === thisMonth;
  const lastDay = isCurrent ? Number(todayStr.slice(8, 10)) : days;
  const total = Number(budget?.totalBudget || 0);
  const basis = String(budget?.basis || (total ? "total" : ""));
  const series = homeV2BudgetSeriesV229150({ month, rows, budgets, refundDeductions, lastDay });
  const prevMonth = homeV2PrevMonthV229150(month);
  const prev = isCurrent && basis !== "category" ? homeV2PrevSeriesV229150({ prevMonth, prevRows, refundEntries, lastDay: days }) : [];
  // 이대로면: 오늘 값부터 말일까지(월말 예상과 같은 식). 예산이 없거나 정기 항목을 못 읽은 달은 그리지 않는다(문장도 없다).
  const path = isCurrent && total && Array.isArray(outlookBudget?.path) ? outlookBudget.path.filter((pair) => Array.isArray(pair) && pair.length === 2) : [];
  const futureRows = safeArray(rows).filter((row) => row && row.type !== "income" && String(row.transaction_date || "") > todayStr && String(row.transaction_date || "").slice(0, 7) === month);
  return {
    month, days, lastDay, isCurrent, total, basis, series, prev, prevMonth, path,
    todayValue: series.length ? series[series.length - 1] : 0,
    runOutDay: Number(outlookBudget?.runOutDay || 0) || null,
    hasFuture: futureRows.length > 0,
  };
}

// 그날 지출(수입이 아닌 기록의 부호 있는 합 − 그날 날짜의 환불 차감). 옛 음수 지출·큰 환불이면 음수(돌아온 돈).
function homeV2DayAmountV229150(dateKey = "", rows = [], refundEntries = []) {
  let sum = 0;
  for (const row of safeArray(rows)) if (row && row.type !== "income" && String(row.transaction_date || "") === dateKey) sum += Number(row.amount || 0);
  for (const entry of safeArray(refundEntries)) if (entry && String(entry.transaction_date || "") === dateKey && Number(entry.amount) > 0) sum -= Number(entry.amount);
  return sum;
}

// 이번 주(월~일, KST 오늘이 든 주). 이번 달을 볼 때만. 지난달에 걸친 날은 지난달 날짜별 금액으로 채운다(분류·출처가 없어 무지출 표시는 이번 달 날만).
function homeV2WeekModelV229150({ month = "", todayStr = "", rows = [], prevRows = [], refundEntries = [], upcomingItems = [], startedOn = "" } = {}) {
  if (!todayStr || month !== todayStr.slice(0, 7)) return null;
  const monday = homeV2ShiftV229150(todayStr, -((homeV2WeekdayV229150(todayStr) + 6) % 7));
  const prevMonth = homeV2PrevMonthV229150(month);
  const thisRows = safeArray(rows).filter((row) => row && String(row.transaction_date || "").slice(0, 7) === month);
  // 무지출은 그 달에 직접 적은 기록(정기 자동 기록 제외)이 하나라도 있을 때만 센다(noSpendDaysFrom 과 같음).
  const observed = thisRows.some((row) => String(row.transaction_date || "") <= todayStr && !isRecurringSourceRow(row));
  const firstDay = `${month}-01`;
  const startKey = startedOn && startedOn > firstDay ? startedOn : firstDay;
  const cells = [];
  for (let i = 0; i < 7; i += 1) {
    const key = homeV2ShiftV229150(monday, i);
    const inMonth = key.slice(0, 7) === month;
    const inPrev = key.slice(0, 7) === prevMonth;
    const future = key > todayStr;
    const source = inMonth ? thisRows : inPrev ? safeArray(prevRows) : [];
    const known = inMonth || (inPrev && safeArray(prevRows).length > 0);
    const amount = future || !known ? 0 : homeV2DayAmountV229150(key, source, refundEntries);
    const spentPositive = inMonth && thisRows.some((row) => row.type === "expense" && Number(row.amount) > 0 && String(row.transaction_date) === key);
    const recorded = inMonth && !future && thisRows.some((row) => String(row.transaction_date) === key && !isRecurringSourceRow(row));
    // 오늘은 아직 끝나지 않은 날이라 무지출로 세지 않는다(칸에는 ‘아직’). 리포트의 noSpendDaysFrom 은 기준일(오늘)까지 세는 다른 자리다.
    const noSpend = inMonth && !future && key !== todayStr && observed && key >= startKey && !spentPositive;
    const scheduled = future ? safeArray(upcomingItems).filter((item) => item && item.date === key) : [];
    cells.push({
      key, day: Number(key.slice(8, 10)), weekday: (homeV2WeekdayV229150(key) + 6) % 7, inMonth, inPrev, known, future,
      today: key === todayStr, amount, recorded, noSpend,
      scheduledAmount: scheduled.reduce((sum, item) => sum + Number(item.amount || 0), 0), scheduledNames: scheduled.map((item) => String(item.name || "")),
    });
  }
  const pastCells = cells.filter((cell) => !cell.future && cell.known);
  return {
    monday, cells,
    total: pastCells.reduce((sum, cell) => sum + cell.amount, 0),
    max: Math.max(0, ...cells.map((cell) => Math.max(cell.amount, cell.scheduledAmount))),
    noSpendDays: cells.filter((cell) => cell.noSpend).length,
    // 이번 주 칸 중 지난달 날이 있는데 지난달 금액을 못 받았으면(읽기 실패·기록 없음) 합계는 이번 달 날만이다.
    partial: cells.some((cell) => cell.inPrev && !cell.known),
  };
}

// 기록 이어 가기: 오늘(오늘 기록이 아직 없으면 어제)부터 거꾸로, 직접 적은 기록(정기 자동 기록 제외)이 있는 날이 이어진 수. 이번 달 안에서만 센다 —
// 지난달은 날짜·금액만 읽어 자동 기록을 가를 수 없다. 1일까지 닿으면 ‘이번 달 매일’ 이다.
function homeV2StreakModelV229150({ month = "", todayStr = "", rows = [] } = {}) {
  if (!todayStr || month !== todayStr.slice(0, 7)) return null;
  const days = new Set(safeArray(rows).filter((row) => row && !isRecurringSourceRow(row) && String(row.transaction_date || "").slice(0, 7) === month && String(row.transaction_date || "") <= todayStr).map((row) => String(row.transaction_date)));
  const todayRecorded = days.has(todayStr);
  let cursor = todayRecorded ? todayStr : homeV2ShiftV229150(todayStr, -1);
  let count = 0;
  while (cursor.slice(0, 7) === month && days.has(cursor)) { count += 1; cursor = homeV2ShiftV229150(cursor, -1); }
  return { count, todayRecorded, fromMonthStart: count > 0 && cursor.slice(0, 7) !== month, recordedDays: days.size, today: Number(todayStr.slice(8, 10)) };
}

// 지난주 한 장(월·화요일에만): 지난주(월~일) 날마다 지출과 합계, 지지난주 합계와의 차이. 두 주 모두 이번 달·지난달 안(날짜별 금액이 있는 범위)일 때만.
// 무지출·기록한 날은 지난주 일곱 날이 모두 이번 달일 때만 센다(지난달 금액에는 출처가 없다).
function homeV2LastWeekModelV229150({ month = "", todayStr = "", rows = [], prevRows = [], refundEntries = [], startedOn = "" } = {}) {
  if (!todayStr || month !== todayStr.slice(0, 7)) return null;
  const weekday = (homeV2WeekdayV229150(todayStr) + 6) % 7; // 0 = 월요일
  if (weekday > 1) return null;
  const monday = homeV2ShiftV229150(todayStr, -weekday);
  const lastMonday = homeV2ShiftV229150(monday, -7);
  const beforeMonday = homeV2ShiftV229150(monday, -14);
  const prevMonth = homeV2PrevMonthV229150(month);
  const thisRows = safeArray(rows).filter((row) => row && String(row.transaction_date || "").slice(0, 7) === month);
  const prevList = safeArray(prevRows).filter((row) => row && String(row.transaction_date || "").slice(0, 7) === prevMonth);
  const covered = (key) => key.slice(0, 7) === month || (key.slice(0, 7) === prevMonth && prevList.length > 0);
  const amountOf = (key) => homeV2DayAmountV229150(key, key.slice(0, 7) === month ? thisRows : prevList, refundEntries);
  const keys = Array.from({ length: 7 }, (_, i) => homeV2ShiftV229150(lastMonday, i));
  if (!keys.every(covered)) return null;
  const amounts = keys.map(amountOf);
  const hasRecords = keys.some((key) => (key.slice(0, 7) === month ? thisRows : prevList).some((row) => String(row.transaction_date) === key));
  if (!hasRecords) return null;
  const beforeKeys = Array.from({ length: 7 }, (_, i) => homeV2ShiftV229150(beforeMonday, i));
  const beforeTotal = beforeKeys.every(covered) ? beforeKeys.map(amountOf).reduce((a, b) => a + b, 0) : null;
  const allThisMonth = keys.every((key) => key.slice(0, 7) === month);
  const observed = thisRows.some((row) => !isRecurringSourceRow(row) && String(row.transaction_date || "") <= todayStr);
  const firstDay = `${month}-01`;
  const startKey = startedOn && startedOn > firstDay ? startedOn : firstDay;
  const noSpendDays = allThisMonth && observed
    ? keys.filter((key) => key >= startKey && !thisRows.some((row) => row.type === "expense" && Number(row.amount) > 0 && String(row.transaction_date) === key)).length
    : null;
  const recordedDays = allThisMonth ? keys.filter((key) => thisRows.some((row) => String(row.transaction_date) === key && !isRecurringSourceRow(row))).length : null;
  const total = amounts.reduce((a, b) => a + b, 0);
  return { from: keys[0], to: keys[6], amounts, total, beforeTotal, diff: beforeTotal == null ? null : total - beforeTotal, noSpendDays, recordedDays };
}

// 어디에 가장 많이 썼나: 분류 몫 위 넷 + 그 밖. 분모는 홈 카테고리 막대와 같다(환불 차감 달 = 분류 합, 아니면 그 달 지출).
// 분모가 요약 카드의 지출과 다르거나 1등 분류가 분모보다 크면 몫(%)을 쓰지 않는다(이전 시안 Codex 재검토 P1 과 같은 경계).
function homeV2CategoryModelV229150({ stats = null, limit = 4 } = {}) {
  const cats = safeArray(stats?.categories).filter((c) => c && Number(c.expense || 0) > 0);
  if (!cats.length) return null;
  const sorted = cats.slice().sort((a, b) => Number(b.expense || 0) - Number(a.expense || 0) || String(a.category || "").localeCompare(String(b.category || "")));
  const catSum = sorted.reduce((sum, c) => sum + Number(c.expense || 0), 0);
  const netExpense = Number(stats?.totals?.expense || 0);
  const barTotal = stats?.refund ? catSum : netExpense;
  // 옛 홈 분류 막대(topCatTotal)와 같은 분모. 가장 큰 분류가 분모보다 크면(옛 음수 지출 등) % 대신 금액만.
  const shareOk = barTotal > 0 && Number(sorted[0].expense || 0) <= barTotal;
  const top = sorted.slice(0, limit).map((c) => ({
    name: String(c.category || "기타지출"), amount: Number(c.expense || 0), count: Number(c.count || 0),
    share: shareOk ? Number(c.expense || 0) / barTotal : null,
  }));
  const rest = sorted.slice(limit);
  const restAmount = rest.reduce((sum, c) => sum + Number(c.expense || 0), 0);
  return { top, rest: rest.length ? { count: rest.length, amount: restAmount, share: shareOk ? restAmount / barTotal : null } : null, total: barTotal, shareOk };
}

// 맨 위 한마디(이번 달을 볼 때만, 가장 새로운 일 하나 — 말할 것이 없으면 null):
// ① 10분 안에 카톡으로 들어온 기록(저장 시각 created_at 기준, 여럿이면 건수와 가장 새 것) ② 오늘·내일 나갈 정기 지출(아직 안 나간 것 = 앞으로 나갈 돈 카드의 항목)
// ③ 오늘 직접 적은 기록이 아직 없으면 어제 쓴 돈(이번 주 칸·달력과 같은 셈 — 그날 지출의 부호 있는 합 − 그날 환불 차감, 0원 이하면 말하지 않는다).
// 어제가 지난달이면(1일) 말하지 않는다 — 지난달 기록은 날짜·금액만 읽어 자동 기록을 가를 수 없다.
function homeV2MsgModelV229150({ month = "", todayStr = "", nowMs = 0, rows = [], refundEntries = [], upcomingItems = [] } = {}) {
  if (!todayStr || month !== todayStr.slice(0, 7)) return null;
  const fresh = safeArray(rows)
    .map((row) => [Date.parse(String(row?.created_at || "")), row])
    .filter(([at, row]) => row && /^kakao/.test(String(row.source || "")) && Number.isFinite(at) && nowMs - at >= -60000 && nowMs - at <= 600000)
    .sort((a, b) => b[0] - a[0]);
  if (fresh.length) return { kind: "kakao", row: fresh[0][1], at: fresh[0][0], count: fresh.length };
  const tomorrow = homeV2ShiftV229150(todayStr, 1);
  const soon = safeArray(upcomingItems).filter((item) => item && (item.date === todayStr || item.date === tomorrow) && Number(item.amount) > 0);
  if (soon.length) {
    const isToday = soon.some((item) => item.date === todayStr);
    return { kind: "soon", today: isToday, items: soon.filter((item) => item.date === (isToday ? todayStr : tomorrow)) };
  }
  const thisRows = safeArray(rows).filter((row) => row && String(row.transaction_date || "").slice(0, 7) === month);
  const yesterday = homeV2ShiftV229150(todayStr, -1);
  const todayRecorded = thisRows.some((row) => String(row.transaction_date || "") === todayStr && !isRecurringSourceRow(row));
  if (!todayRecorded && yesterday.slice(0, 7) === month) {
    const amount = homeV2DayAmountV229150(yesterday, thisRows, refundEntries);
    if (amount > 0) return { kind: "yesterday", amount };
  }
  return null;
}

// @build:exports-start
export {
  homeV2CategoryModelV229150, homeV2LastWeekModelV229150, homeV2MsgModelV229150,
  homeV2PaceModelV229150, homeV2PrevMonthV229150, homeV2StreakModelV229150, homeV2WeekModelV229150,
};
// @build:exports-end
