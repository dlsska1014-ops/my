// @build:imports-start
import { safeArray } from "../admin/backup-compare.js";
import { refundAdjustedStats, refundDeductionsInRange } from "../domain/refund-links.js";
import { budgetSummary } from "../domain/budgets.js";
import { isRecurringSourceRow } from "../domain/spending-outlook.js";
import { calculateStats } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.150 홈 개편(디자인 시스템 2판 홈 + 흐름 그래프): 홈이 이미 읽은 값(이번 달 기록·지난달 기록·예산·환불 차감·정기 예정)으로만
// 계산한다 — 새 DB 읽기가 없다. 숫자는 화면이 이미 쓰는 식을 그대로 다시 부른다(같은 값이 두 식으로 갈라지지 않게).
// - 이번 달 누계 = budgetSummary(그날까지).budgetedExpense — 머리 카드 ‘예산 쓴 돈’ 과 같은 식(분류별 예산이면 그 분류만, 환불 차감 반영).
// - 지난달 누계 = refundAdjustedStats(calculateStats(그날까지)).totals.expense — 요약 카드 ‘지난달 1~N일보다’ 의 prevStats 와 같은 식.
// - 이대로면 = monthSpendingOutlook(…).budget.path — 홈 문장 ‘이대로면 … 남아요/넘어요/먼저 끝나요’ 와 같은 근거.
// - 날마다 지출 = 그날 수입이 아닌 기록의 합 — 달력 칸·머리 카드 ‘오늘 쓴 돈’·운영 ‘최근 7일’ 과 같은 셈(환불 차감은 달 합계에서만 뺀다).
// - 무지출 = domain/analytics.js noSpendDaysFrom 과 같은 셈(가계부를 시작한 날부터, 그 달에 직접 적은 기록이 하나도 없으면 세지 않음).
// - 지난달 기록(prevRows — 날짜·금액·출처·저장 시각·분류)을 못 읽으면 처리 함수가 화면 전체를 오류로 돌린다. 그래서 배열로 받은 지난달은
//   0건이어도 ‘읽은 0건’ 이다(null = 받지 않음 — V150 Codex 10: 예전에는 빈 배열을 ‘못 읽음’ 으로 셌다).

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
function homeV2InMonthV229150(list = null, month = "") {
  return safeArray(list).filter((row) => row && String(row.transaction_date || "").slice(0, 7) === month);
}

// 1일부터 lastDay 까지 날마다 예산과 견주는 누계(머리 카드 ‘예산 쓴 돈’ 과 같은 식). 기록·차감이 있는 날만 다시 센다.
function homeV2BudgetSeriesV229150({ month = "", rows = [], budgets = [], refundDeductions = [], lastDay = 0 } = {}) {
  const list = homeV2InMonthV229150(rows, month);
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
  const list = homeV2InMonthV229150(prevRows, prevMonth);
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
// basis: 예산 기준(total = 전체 예산, category = 분류별 예산). 분류별 예산 달에는 지난달 선을 그리지 않는다(지난달 분류별 누계를 가르지 않는다).
// outlookToDate = 월말 예상의 ‘오늘까지 기록’(범위 지출 합에서 환불 차감 합을 뺀 값).
function homeV2PaceModelV229150({ month = "", todayStr = "", rows = [], budgets = [], budget = null, refundDeductions = [], prevRows = [], refundEntries = [], outlookBudget = null, outlookToDate = null } = {}) {
  const days = homeV2DaysInMonthV229150(month);
  if (!days || !todayStr) return null;
  const thisMonth = todayStr.slice(0, 7);
  if (month > thisMonth) return null;
  const isCurrent = month === thisMonth;
  const lastDay = isCurrent ? Number(todayStr.slice(8, 10)) : days;
  const total = Number(budget?.totalBudget || 0);
  const basis = String(budget?.basis || (total ? "total" : ""));
  const series = homeV2BudgetSeriesV229150({ month, rows, budgets, refundDeductions, lastDay });
  const todayValue = series.length ? series[series.length - 1] : 0;
  const prevMonth = homeV2PrevMonthV229150(month);
  const prev = isCurrent && basis !== "category" ? homeV2PrevSeriesV229150({ prevMonth, prevRows, refundEntries, lastDay: days }) : [];
  // 이대로면: 오늘 값부터 말일까지(월말 예상과 같은 식). 예산이 없거나 정기 항목을 못 읽은 달은 그리지 않는다(문장도 없다).
  // 월말 예상의 오늘까지 기록이 실선의 오늘 값(분류마다 0원 아래로 내려가지 않는 예산 쓴 돈)과 다르면 — 분류별 예산 달에 다른 분류로
  // 들어온 환불 — 점선을 그리지 않는다. 두 기준의 차이가 오늘 생긴 지출처럼 이어진다(V150 Codex 4). 문장·월말 예상 값은 그대로다.
  const sameBase = outlookToDate == null || Math.round(Number(outlookToDate)) === Math.round(todayValue);
  const path = isCurrent && total && sameBase && Array.isArray(outlookBudget?.path) ? outlookBudget.path.filter((pair) => Array.isArray(pair) && pair.length === 2) : [];
  const futureRows = homeV2InMonthV229150(rows, month).filter((row) => row.type !== "income" && String(row.transaction_date || "") > todayStr);
  // 오늘 뒤 날짜의 기록이 예산 쓴 돈에 든 몫(머리 카드 밑줄의 안내 — V150 Codex 1·재검토 1). 미리 적은 지출과 오늘 뒤 날짜의 환불을 따로 센다:
  // 같은 예산 셈(budgetSummary — 분류마다 0원 하한·예산 밖 분류 그대로)으로 오늘까지(= 실선 오늘 값) → 모든 기록 + 오늘까지 환불 → 모든 기록 + 모든 환불.
  // 두 차이를 합하면 예산 쓴 돈 − 실선 오늘 값이다. 예전에는 그 합을 ‘미리 적은’ 금액이라 했다(오늘 뒤 환불이 있으면 틀린 금액).
  let aheadExpense = 0;
  let aheadRefund = 0;
  const deductions = safeArray(refundDeductions).filter((entry) => entry && Number(entry.amount) > 0);
  const pastDeductions = deductions.filter((entry) => String(entry.transaction_date || "") <= todayStr);
  if (isCurrent && (futureRows.length || pastDeductions.length !== deductions.length)) {
    const list = homeV2InMonthV229150(rows, month);
    const withRows = Number(budgetSummary(list, budgets, { refundDeductions: pastDeductions }).budgetedExpense || 0);
    const all = Number(budgetSummary(list, budgets, { refundDeductions: deductions }).budgetedExpense || 0);
    aheadExpense = withRows - todayValue;
    aheadRefund = Math.max(0, withRows - all);
  }
  return {
    month, days, lastDay, isCurrent, total, basis, series, prev, prevMonth, path, todayValue,
    runOutDay: path.length ? Number(outlookBudget?.runOutDay || 0) || null : null,
    hasFuture: futureRows.length > 0,
    aheadExpense, aheadRefund,
  };
}

// 그날 지출(수입이 아닌 기록의 부호 있는 합). 옛 음수 지출이면 음수(돌아온 돈). 환불 차감은 빼지 않는다 — 달력 칸·‘오늘 쓴 돈’ 과 같은 셈
// (V150 Codex 2: 예전에는 그날 환불 차감을 빼서 이번 주의 오늘 칸과 머리 카드 ‘오늘 쓴 돈’ 이 달랐다).
function homeV2DayAmountV229150(dateKey = "", rows = []) {
  let sum = 0;
  for (const row of safeArray(rows)) if (row && row.type !== "income" && String(row.transaction_date || "") === dateKey) sum += Number(row.amount || 0);
  return sum;
}

// 이번 주(월~일, KST 오늘이 든 주). 이번 달을 볼 때만. 지난달에 걸친 날은 지난달 기록으로 채운다(출처까지 읽어 기록 띠도 잇는다 — V150 Codex 11).
// 오지 않은 날의 ‘예정’ = 그날 나갈 정기 지출(upcomingItems — 이번 달 대기 항목, 다음 달로 넘어간 날이면 다음 달 몫) + 그 날짜로 미리 적어 둔 지출
// (이번 달 날만 — 다음 달 기록은 읽지 않는다. 이번 달 정기 자동 기록이 미리 만들어져 대기 목록에서 빠진 날도 이 기록으로 잡힌다).
function homeV2WeekModelV229150({ month = "", todayStr = "", rows = [], prevRows = null, upcomingItems = [], startedOn = "" } = {}) {
  if (!todayStr || month !== todayStr.slice(0, 7)) return null;
  const monday = homeV2ShiftV229150(todayStr, -((homeV2WeekdayV229150(todayStr) + 6) % 7));
  const prevMonth = homeV2PrevMonthV229150(month);
  const prevKnown = Array.isArray(prevRows);
  const thisRows = homeV2InMonthV229150(rows, month);
  const prevList = homeV2InMonthV229150(prevRows, prevMonth);
  // 무지출은 그 달에 직접 적은 기록(정기 자동 기록 제외)이 하나라도 있을 때만 센다(noSpendDaysFrom 과 같음 — 달마다 따로, 가계부를 시작한 날부터).
  const observed = thisRows.some((row) => String(row.transaction_date || "") <= todayStr && !isRecurringSourceRow(row));
  const observedPrev = prevKnown && prevList.some((row) => !isRecurringSourceRow(row));
  const firstDay = `${month}-01`;
  const startKey = startedOn && startedOn > firstDay ? startedOn : firstDay;
  const prevFirst = `${prevMonth}-01`;
  const startKeyPrev = startedOn && startedOn > prevFirst ? startedOn : prevFirst;
  const cells = [];
  for (let i = 0; i < 7; i += 1) {
    const key = homeV2ShiftV229150(monday, i);
    const inMonth = key.slice(0, 7) === month;
    const inPrev = key.slice(0, 7) === prevMonth;
    const future = key > todayStr;
    const known = inMonth || (inPrev && prevKnown);
    const dayRows = (inMonth ? thisRows : inPrev ? prevList : []).filter((row) => String(row.transaction_date || "") === key);
    const amount = future || !known ? 0 : homeV2DayAmountV229150(key, dayRows);
    const recorded = known && !future && dayRows.some((row) => !isRecurringSourceRow(row));
    // 지출 기록이 있는 날(합이 0원이어도 — 쓴 돈과 돌아온 돈이 같은 날을 ‘아직 지출 없음’·‘지출 없음’ 이라 하지 않는다, 적용분 재검토).
    const spent = known && !future && dayRows.some((row) => row.type !== "income");
    // 오늘은 아직 끝나지 않은 날이라 무지출로 세지 않는다(칸에는 ‘아직’). 리포트의 noSpendDaysFrom 은 기준일(오늘)까지 세는 다른 자리다.
    const noSpend = !future && key !== todayStr && (inMonth ? observed && key >= startKey : inPrev && observedPrev && key >= startKeyPrev)
      && !dayRows.some((row) => row.type === "expense" && Number(row.amount) > 0);
    const scheduled = future
      ? [
        ...safeArray(upcomingItems).filter((item) => item && item.date === key),
        ...dayRows.filter((row) => row.type !== "income" && Number(row.amount) > 0).map((row) => ({ name: String(row.memo || row.category || "지출"), amount: Number(row.amount) })),
      ]
      : [];
    cells.push({
      key, day: Number(key.slice(8, 10)), weekday: (homeV2WeekdayV229150(key) + 6) % 7, inMonth, inPrev, known, future,
      today: key === todayStr, amount, recorded, noSpend, spent,
      scheduledAmount: scheduled.reduce((sum, item) => sum + Number(item.amount || 0), 0), scheduledNames: scheduled.map((item) => String(item.name || "")),
    });
  }
  const pastCells = cells.filter((cell) => !cell.future && cell.known);
  return {
    monday, cells,
    total: pastCells.reduce((sum, cell) => sum + cell.amount, 0),
    noSpendDays: cells.filter((cell) => cell.noSpend).length,
    // 이번 주 칸 중 지난달 날이 있는데 지난달 기록을 받지 않았으면 합계는 이번 달 날만이다.
    partial: cells.some((cell) => cell.inPrev && !cell.known),
  };
}

// 기록 이어 가기: 오늘(오늘 기록이 아직 없으면 어제)부터 거꾸로, 직접 적은 기록(정기 자동 기록 제외)이 있는 날이 이어진 수.
// 지난달 기록(출처 포함)도 받았으면 달을 넘어 센다 — 이번 주 칸의 기록 띠와 같은 날들이다. 이번 달 1일에서 끊기면(지난달 말일에 직접 기록이 없음)
// ‘이번 달 매일’ 이다.
function homeV2StreakModelV229150({ month = "", todayStr = "", rows = [], prevRows = null } = {}) {
  if (!todayStr || month !== todayStr.slice(0, 7)) return null;
  const direct = (list, m) => homeV2InMonthV229150(list, m).filter((row) => !isRecurringSourceRow(row) && String(row.transaction_date || "") <= todayStr).map((row) => String(row.transaction_date));
  const days = new Set([...direct(rows, month), ...direct(prevRows, homeV2PrevMonthV229150(month))]);
  const todayRecorded = days.has(todayStr);
  let cursor = todayRecorded ? todayStr : homeV2ShiftV229150(todayStr, -1);
  let count = 0;
  while (days.has(cursor)) { count += 1; cursor = homeV2ShiftV229150(cursor, -1); }
  // 읽은 범위(지난달을 읽었으면 지난달 1일, 아니면 이번 달 1일)의 첫날까지 이어지면 그 앞은 모른다(open — ‘N월부터 매일’ 로만 말한다).
  // 예전에는 5월 30일부터 33일 이어 쓴 기록을 7월 1일에 ‘31일째’ 라 했다(V150 Codex 재검토 11).
  const since = count > 0 ? homeV2ShiftV229150(cursor, 1) : "";
  const rangeStart = Array.isArray(prevRows) ? `${homeV2PrevMonthV229150(month)}-01` : `${month}-01`;
  return { count, todayRecorded, since, open: count > 0 && since === rangeStart, fromMonthStart: count > 0 && since === `${month}-01`, today: Number(todayStr.slice(8, 10)) };
}

// 지난주 한 장(월·화요일에만): 지난주(월~일) 날마다 지출과 합계, 지지난주 합계와의 차이. 두 주 모두 이번 달·지난달 안(읽은 범위)일 때만 견준다.
// - 가계부를 지난주가 끝난 뒤에 만들었으면 카드가 없다. 지지난주가 통째로 가계부가 있던 기간이 아니거나 기록이 하나도 없으면 차이를 말하지 않는다
//   (V150 Codex 12·재검토 12 — 0원과 견주면 ‘안 적은 주’ 를 ‘안 쓴 주’ 로 읽는다. 카드를 내지 않는 기준과 같다).
// - 기록이 하나도 없는 주는 카드를 내지 않는다 — 0원이라 하면 ‘안 썼다’ 와 ‘안 적었다’ 를 가를 수 없다.
// - 무지출은 지난주 일곱 날이 모두 이번 달일 때만 센다(무지출은 그 달의 관측 여부로 정해진다).
function homeV2LastWeekModelV229150({ month = "", todayStr = "", rows = [], prevRows = null, startedOn = "" } = {}) {
  if (!todayStr || month !== todayStr.slice(0, 7)) return null;
  const weekday = (homeV2WeekdayV229150(todayStr) + 6) % 7; // 0 = 월요일
  if (weekday > 1) return null;
  const monday = homeV2ShiftV229150(todayStr, -weekday);
  const lastMonday = homeV2ShiftV229150(monday, -7);
  const beforeMonday = homeV2ShiftV229150(monday, -14);
  const prevMonth = homeV2PrevMonthV229150(month);
  const prevKnown = Array.isArray(prevRows);
  const thisRows = homeV2InMonthV229150(rows, month);
  const prevList = homeV2InMonthV229150(prevRows, prevMonth);
  const covered = (key) => key.slice(0, 7) === month || (key.slice(0, 7) === prevMonth && prevKnown);
  const rowsOn = (key) => (key.slice(0, 7) === month ? thisRows : prevList).filter((row) => String(row.transaction_date || "") === key);
  const keys = Array.from({ length: 7 }, (_, i) => homeV2ShiftV229150(lastMonday, i));
  if (!keys.every(covered) || (startedOn && startedOn > keys[6])) return null;
  if (!keys.some((key) => rowsOn(key).length)) return null;
  const amounts = keys.map((key) => homeV2DayAmountV229150(key, rowsOn(key)));
  const beforeKeys = Array.from({ length: 7 }, (_, i) => homeV2ShiftV229150(beforeMonday, i));
  const comparable = beforeKeys.every(covered) && !(startedOn && startedOn > beforeKeys[0]) && beforeKeys.some((key) => rowsOn(key).length > 0);
  const beforeTotal = comparable ? beforeKeys.map((key) => homeV2DayAmountV229150(key, rowsOn(key))).reduce((a, b) => a + b, 0) : null;
  const allThisMonth = keys.every((key) => key.slice(0, 7) === month);
  const observed = thisRows.some((row) => !isRecurringSourceRow(row) && String(row.transaction_date || "") <= todayStr);
  const firstDay = `${month}-01`;
  const startKey = startedOn && startedOn > firstDay ? startedOn : firstDay;
  const noSpendDays = allThisMonth && observed
    ? keys.filter((key) => key >= startKey && !rowsOn(key).some((row) => row.type === "expense" && Number(row.amount) > 0)).length
    : null;
  const recordedDays = keys.filter((key) => rowsOn(key).some((row) => !isRecurringSourceRow(row))).length;
  const total = amounts.reduce((a, b) => a + b, 0);
  return { from: keys[0], to: keys[6], amounts, total, beforeTotal, diff: beforeTotal == null ? null : total - beforeTotal, noSpendDays, recordedDays };
}

// 어디에 가장 많이 썼나: 분류 몫 위 넷 + 그 밖. 몫(%)은 보이는 분류(양수) 합이 그 달 지출(요약 카드의 지출)과 꼭 같을 때만 쓴다 —
// 옛 음수 지출이나 지난달 지출의 환불이 있으면 합이 100% 를 넘거나 분모가 어긋난다(V150 Codex 3). 그때는 금액만, 막대는 1등 분류 대비.
function homeV2CategoryModelV229150({ stats = null, limit = 4 } = {}) {
  const cats = safeArray(stats?.categories).filter((c) => c && Number(c.expense || 0) > 0);
  if (!cats.length) return null;
  const sorted = cats.slice().sort((a, b) => Number(b.expense || 0) - Number(a.expense || 0) || String(a.category || "").localeCompare(String(b.category || "")));
  const catSum = sorted.reduce((sum, c) => sum + Number(c.expense || 0), 0);
  const netExpense = Number(stats?.totals?.expense || 0);
  const shareOk = netExpense > 0 && Math.round(catSum) === Math.round(netExpense);
  const top = sorted.slice(0, limit).map((c) => ({
    name: String(c.category || "기타지출"), amount: Number(c.expense || 0), count: Number(c.count || 0),
    share: shareOk ? Number(c.expense || 0) / netExpense : null,
  }));
  const rest = sorted.slice(limit);
  const restAmount = rest.reduce((sum, c) => sum + Number(c.expense || 0), 0);
  return { top, rest: rest.length ? { count: rest.length, amount: restAmount, share: shareOk ? restAmount / netExpense : null } : null, total: shareOk ? netExpense : catSum, shareOk };
}

// 맨 위 한마디(이번 달을 볼 때만, 가장 새로운 일 하나 — 말할 것이 없으면 null):
// ① 10분 안에 카톡으로 들어온 기록(저장 시각 created_at 기준, 서버 시계로 0 ≤ 지금 − 저장 ≤ 10분, 여럿이면 건수와 가장 새 것).
//    지난달 날짜로 방금 적은 기록(1일의 ‘어제 …’)도 센다 — 지난달 기록은 메모·원문을 읽지 않아 이름이 분류다(V150 Codex 8).
// ② 오늘·내일 나갈 정기 지출(아직 안 나간 것 = 앞으로 나갈 돈 카드의 항목)
// ③ 오늘 직접 적은 기록이 아직 없으면 어제 쓴 돈(이번 주 칸·달력과 같은 셈, 0원 이하면 말하지 않는다). 어제가 지난달이면 지난달 기록으로 센다.
function homeV2MsgModelV229150({ month = "", todayStr = "", nowMs = 0, rows = [], prevRows = null, upcomingItems = [] } = {}) {
  if (!todayStr || month !== todayStr.slice(0, 7)) return null;
  const prevMonth = homeV2PrevMonthV229150(month);
  const thisRows = homeV2InMonthV229150(rows, month);
  const prevList = homeV2InMonthV229150(prevRows, prevMonth);
  const fresh = [...thisRows, ...prevList]
    .map((row) => [Date.parse(String(row.created_at || "")), row])
    .filter(([at, row]) => /^kakao/.test(String(row.source || "")) && Number.isFinite(at) && nowMs - at >= 0 && nowMs - at <= 600000)
    .sort((a, b) => b[0] - a[0]);
  if (fresh.length) return { kind: "kakao", row: fresh[0][1], at: fresh[0][0], count: fresh.length };
  const tomorrow = homeV2ShiftV229150(todayStr, 1);
  const soon = safeArray(upcomingItems).filter((item) => item && (item.date === todayStr || item.date === tomorrow) && Number(item.amount) > 0);
  if (soon.length) {
    const isToday = soon.some((item) => item.date === todayStr);
    return { kind: "soon", today: isToday, items: soon.filter((item) => item.date === (isToday ? todayStr : tomorrow)) };
  }
  const yesterday = homeV2ShiftV229150(todayStr, -1);
  const todayRecorded = thisRows.some((row) => String(row.transaction_date || "") === todayStr && !isRecurringSourceRow(row));
  const yRows = yesterday.slice(0, 7) === month ? thisRows : yesterday.slice(0, 7) === prevMonth && Array.isArray(prevRows) ? prevList : null;
  if (!todayRecorded && yRows) {
    const amount = homeV2DayAmountV229150(yesterday, yRows);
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
