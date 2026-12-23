// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { safeError, withHouseholdSettingsRmw } from "../runtime/leases.js";
import {
  MAX_TRANSACTION_AMOUNT, isValidTransactionDateString,
} from "../admin/transactions-households.js";
import { upsertUserCategorySettingsRowsV229171 } from "../settings/categories-keywords.js";
import { safeArray } from "../admin/backup-compare.js";
import {
  budgetCopyRowsV229182, budgetFormGateV229183, fillEmptyBudgetMonthV229183, incomeBudgetName,
  isIncomeBudgetCategory, withBudgetPlanLease,
} from "./groups-budget-bulk.js";
import { fetchBudgets, kakaoShiftYmdV229163 } from "../domain/budgets.js";
import { addMonthsYm } from "../domain/analytics.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { supabase } from "../data/supabase-client.js";
import { formatDate, nowKstDate, validMonth } from "../nlu/date-payment.js";
// @build:imports-end
// V22.9.183 매달 같은 예산(웹 예산 화면 — 예산을 고칠 수 있는 소유자·관리자).
// 까닭: 예산은 달마다 따로 저장돼, 달이 바뀔 때마다 다시 적거나 앞 달을 복사해야 했다. 한 번 켜 두면 그 달 예산 한 벌(분류별 한도·전체 예산 한 줄·예상 수입)을 저장해 두고, 달이 바뀌기 3일 전부터
// 예약 실행(cron/monthly-budget-fill-v229183.js)이 비어 있는 다음 달에만 보통 예산 줄로 넣는다. 들어간 뒤로는 사람이 정한 예산과 다르지 않다(화면·카카오톡·분석이 그대로 읽는다).
// 지키는 것:
//  · 사람이 정한 예산이 이긴다 — 값 있는 줄이 하나라도 있는 달에는 넣지 않고, 넣은 뒤 사람이 비운 달에는 다시 넣지 않는다(‘다음에 넣는 날’ 이 그다음 달 것으로 옮겨졌으므로).
//  · 그 달 예산을 고쳐도 매달 값은 그대로다(카드의 단추로만 바꾼다). 바꾼 값은 다음에 넣는 달부터이고, 끄면 새로 넣지 않을 뿐 이미 들어 있는 예산은 지우지 않는다.
// 저장: 설정 표에 가계부마다 두 줄. 켤 때 한 요청으로 함께 쓰고 끌 때 한 요청으로 함께 지운다(가계부 설정 잠금 안에서 — 분류 지우기도 같은 잠금에서 매달 값의 줄을 뺀다).
//  · monthly-budget:v1:<가계부>     = {"version":1,"from":"2026-12","rows":[["식비",600000],["__income:급여",3200000]]} — 0원 초과 줄, 100줄까지. 누가 켰는지는 적지 않는다.
//  · monthly-budget-due:v1:<가계부> = 다음에 넣기 시작하는 날(2026-12-29 = 1월 몫). 따로 둔 까닭: 예약 실행은 이 줄만 옮기므로, 그 사이 사람이 바꾼 매달 값을 먼저 읽은 옛 값으로 덮을 수 없다.
const MONTHLY_BUDGET_PLAN_PREFIX_V229183 = "monthly-budget:v1:";
const MONTHLY_BUDGET_DUE_PREFIX_V229183 = "monthly-budget-due:v1:";
const MONTHLY_BUDGET_LEAD_DAYS_V229183 = 3;
const MONTHLY_BUDGET_MAX_ROWS_V229183 = 100; // 한 달 계획의 줄 수 한도(domain/budget-plan-contract.js maxPlanRows)와 같다.

function monthlyBudgetKeysV229183(householdId = "") {
  return { plan: `${MONTHLY_BUDGET_PLAN_PREFIX_V229183}${householdId}`, due: `${MONTHLY_BUDGET_DUE_PREFIX_V229183}${householdId}` };
}

// 그 달 예산을 넣기 시작하는 날(2027-01 → 2026-12-29, 2027-03 → 2027-02-26).
function monthlyBudgetFillDateV229183(month = "") {
  return kakaoShiftYmdV229163(`${month}-01`, -MONTHLY_BUDGET_LEAD_DAYS_V229183);
}

// 그날의 예약 실행이 넣는 달(2026-12-28 → 2026-12, 2026-12-29 → 2027-01, 2027-01-05 → 2027-01 — 사흘을 모두 놓쳤으면 그 달 안에 늦게라도 넣는다).
function monthlyBudgetTargetMonthV229183(today = "") {
  return kakaoShiftYmdV229163(today, MONTHLY_BUDGET_LEAD_DAYS_V229183).slice(0, 7);
}

// 저장된 매달 값. 없으면 null, 풀 수 없거나 예산 표가 받지 않을 줄(저장소가 담지 못하는 글자 — NUL·짝 없는 유니코드 반쪽 — 가 든 이름 포함)이 있으면 broken 이다(한 줄 때문에 예약 실행의 한꺼번에 넣기가
// 통째로 막히지 않게 여기서 거른다).
function parseMonthlyBudgetV229183(value) {
  if (value === undefined || value === null || value === "") return null;
  let saved = null;
  try { saved = typeof value === "string" ? JSON.parse(value) : value; } catch (_) { saved = null; }
  const listed = saved?.version === 1 && Array.isArray(saved.rows) && saved.rows.length <= MONTHLY_BUDGET_MAX_ROWS_V229183 ? saved.rows : null;
  const rows = safeArray(listed).map((row) => ({ category: Array.isArray(row) && typeof row[0] === "string" ? row[0] : "", amount: Array.isArray(row) ? row[1] : 0 }));
  const sound = listed && rows.every((row) => row.category.trim() && !/[\u0000\ud800-\udfff]/u.test(row.category) && Number.isSafeInteger(row.amount) && row.amount > 0 && row.amount <= MAX_TRANSACTION_AMOUNT) && new Set(rows.map((row) => row.category)).size === rows.length;
  return sound ? { broken: false, from: validMonth(saved.from) || "", rows } : { broken: true, from: "", rows: [] };
}

function monthlyBudgetPlanTextV229183(from = "", rows = []) {
  return JSON.stringify({ version: 1, from, rows: rows.map((row) => [row.category, row.amount]) });
}

// 설정에서 읽은 두 줄(Map: 열쇠 → 값)의 뜻. 넣을 줄이 있는 매달 값과 넣는 날이 모두 있을 때만 켜진 것이다(깨진 값·줄 없는 값·날이 없는 값은 꺼진 것으로 보인다 — 다시 켜면 두 줄을 새로 쓴다).
function monthlyBudgetStateV229183(values = null, householdId = "") {
  const keys = monthlyBudgetKeysV229183(householdId);
  const plan = parseMonthlyBudgetV229183(values?.get(keys.plan));
  const due = String(values?.get(keys.due) || "");
  return plan && !plan.broken && plan.rows.length && isValidTransactionDateString(due) ? { on: true, rows: plan.rows, from: plan.from, due } : { on: false, rows: [], from: "", due: "" };
}

async function readMonthlyBudgetSettingsV229183(env, householdId = "") {
  const rows = await supabase(env, `/rest/v1/accountbook_settings?key=in.(${Object.values(monthlyBudgetKeysV229183(householdId)).map(encodeURIComponent).join(",")})&select=key,value`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("monthly_budget_settings_unreadable");
  return new Map(rows.map((row) => [row?.key, row?.value]));
}

// 다음에 넣는 달과 때. 예약 실행은 매일 09:10(KST)에 돈다. 넣는 날이 앞에 있으면 그 날짜, 이미 되었으면(못 넣고 남은 때) 바로 다음 실행이다 — 09:10 부터 09:30 까지는 오늘 실행이 이 가계부를 지나갔는지 모르므로 둘 다 말한다.
// 넣을 달이 내일 바뀌는 날(달이 바뀌기 나흘 전)에는 오늘만 말한다: 내일 실행은 이 달에 넣지 않는다.
function monthlyBudgetNextV229183(due = "", now = nowKstDate()) {
  const today = formatDate(now), tomorrow = kakaoShiftYmdV229163(today, 1), minute = now.getHours() * 60 + now.getMinutes();
  const run = minute < 570 ? today : tomorrow, month = monthlyBudgetTargetMonthV229183(run);
  if (due > run) return monthlyBudgetFillsAtV229183(monthlyBudgetTargetMonthV229183(due));
  return { month, when: run === tomorrow ? "내일 아침" : minute >= 550 && monthlyBudgetTargetMonthV229183(tomorrow) === month ? "오늘이나 내일 아침" : "오늘 아침" };
}
function monthlyBudgetFillsAtV229183(month = "") {
  const date = monthlyBudgetFillDateV229183(month);
  return { month, when: `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일 아침` };
}

// 매달 값(from)과 그 달 예산(to)이 다른 줄. 0 = 그쪽에 없음. 차이가 큰 것부터. 빈 목록이면 똑같다.
function monthlyBudgetDiffV229183(planRows = [], monthRows = []) {
  const from = new Map(planRows.map((row) => [row.category, row.amount])), to = new Map(monthRows.map((row) => [row.category, row.amount]));
  const label = (category) => (category === "__total" ? "전체 예산" : category === "__income" ? "월 수입 기준" : isIncomeBudgetCategory(category) ? `예상 수입 ${incomeBudgetName(category)}` : category);
  return [...new Set([...from.keys(), ...to.keys()])].map((category) => ({ name: label(category), from: from.get(category) || 0, to: to.get(category) || 0 }))
    .filter((row) => row.from !== row.to).sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from) || (a.name < b.name ? -1 : 1));
}

// 예산 화면의 카드. budgets = 그 달에 저장된 줄. 돌려주는 kind(그리기는 admin/budget-plan-render-v229151.js renderMonthlyBudgetCardV229183):
//  off 꺼짐(그 달에 예산이 있을 때만) · on 켜짐 · diff 켜짐이고 그 달 금액이 다름 · empty 켜짐이고 그 달이 빔. 꺼져 있고 그 달도 비었으면 null(앞 달 복사 카드의 자리다).
//  next = 다음에 저절로 넣는 달과 때. 이 화면의 달이 바로 그 차례인데 예산이 있으면 그 뒤 달이고, 이 화면의 달이 비어 있고 더 먼 달이면 그 달의 차례다(먼 달을 미리 넣었다가 비워도 그 차례에는 다시 넣는다 — 카드가 그 날을 말한다).
//  passed = 이 달의 차례가 이미 지나갔는지(넣은 뒤 비운 달 — 다시 넣지 않는다).
function monthlyBudgetCardV229183({ state = null, budgets = [], month = "", now = nowKstDate() } = {}) {
  if (!state) return null;
  const monthRows = budgetCopyRowsV229182(budgets);
  if (!state.on) return monthRows.length ? { kind: "off", rows: monthRows, next: null } : null;
  const first = monthlyBudgetNextV229183(state.due, now);
  const later = !monthRows.length && month > first.month ? month : monthRows.length && month === first.month ? addMonthsYm(month, 1) : "";
  const next = later ? monthlyBudgetFillsAtV229183(later) : first;
  if (!monthRows.length) return { kind: "empty", rows: state.rows, next, passed: month < first.month };
  const diff = monthlyBudgetDiffV229183(state.rows, monthRows);
  return { kind: diff.length ? "diff" : "on", rows: state.rows, next, diff };
}

// 켜기·바꾸기: 보고 있는 달의 예산 한 벌을 매달 값으로. 이미 켜져 있으면 매달 값만 바꾸고 넣는 날은 그대로 둔다. 새로 켤 때는 그 달의 다음 달부터 넣는다.
// 넣는 날이 이미 되었으면(달이 바뀌기 3일 전부터, 또는 지난 달 화면에서 눌렀을 때) 내일 아침을 기다리지 않고 오늘의 넣을 달(비어 있을 때만)에 바로 넣는다 — 넣지 못해도 켜기는 된 것이고 예약 실행이 잇는다.
// status: on · changed · empty(그 달에 예산이 없음) · too_many. filled: saved(지금 넣음) · same/configured(이미 예산이 있어 그대로) · ""(아직 때가 아니거나 못 넣음). target = 그때 넣은(또는 그대로 둔) 달.
async function saveMonthlyBudgetV229183(env, householdId = "", month = "") {
  const keys = monthlyBudgetKeysV229183(householdId), today = formatDate(nowKstDate());
  const saved = await withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
    const [budgets, stored] = await Promise.all([fetchBudgets(env, householdId, month, { strict: true }), readMonthlyBudgetSettingsV229183(env, householdId)]);
    const rows = budgetCopyRowsV229182(budgets);
    if (!rows.length) return { status: "empty" };
    if (rows.length > MONTHLY_BUDGET_MAX_ROWS_V229183) return { status: "too_many" };
    const before = monthlyBudgetStateV229183(stored, householdId);
    const nextMonth = addMonthsYm(month, 1), due = before.on ? before.due : monthlyBudgetFillDateV229183(nextMonth);
    const plan = monthlyBudgetPlanTextV229183(month, rows);
    if (!validMonth(nextMonth) || parseMonthlyBudgetV229183(plan).broken) throw new Error("monthly_budget_rows_invalid");
    assertFresh();
    await upsertUserCategorySettingsRowsV229171(env, [{ key: keys.plan, value: plan }, ...(before.on ? [] : [{ key: keys.due, value: due }])]);
    return { status: before.on ? "changed" : "on", due };
  });
  if (!saved.due || saved.due > today) return { ...saved, filled: "" };
  const target = monthlyBudgetTargetMonthV229183(today);
  const filled = await fillMonthFromMonthlyBudgetV229183(env, householdId, target).catch((err) => {
    rememberOpsEvent({ kind: "my_monthly_budget_failed", severity: "warn", path: "/my/monthly-budget/save", method: "POST", detail: `fill:${safeError(err)}` });
    return "";
  });
  return { ...saved, target, filled: ["saved", "same", "configured"].includes(filled) ? filled : "" };
}

// 끄기: 두 줄을 한 요청으로 지운다. 이미 꺼져 있어도 같은 결과다. 들어 있는 예산은 건드리지 않는다.
async function clearMonthlyBudgetV229183(env, householdId = "") {
  return withHouseholdSettingsRmw(env, householdId, () => supabase(env, `/rest/v1/accountbook_settings?key=in.(${Object.values(monthlyBudgetKeysV229183(householdId)).map(encodeURIComponent).join(",")})`, { method: "DELETE", headers: { Prefer: "return=minimal" } }));
}

// 그 달이 비어 있으면 매달 값을 넣는다(앞 달 복사와 같은 넣기·확인 — my/groups-budget-bulk.js). 그 달이 다음에 넣을 달(카드가 말하는 그 달 — monthlyBudgetNextV229183)이면 날을 그다음 달 것으로 옮긴다: 넣은 뒤 사람이 비워도 예약 실행이 다시 넣지 않는다.
// 옮기지 못해도 예약 실행이 ‘이미 있음’ 으로 보고 옮긴다. 읽은 날 그대로일 때만 바꾼다(그사이 끄거나 다시 켠 것을 덮지 않는다). 돌려주는 값: saved · same · configured · unknown · off(꺼져 있음).
async function fillMonthFromMonthlyBudgetV229183(env, householdId = "", month = "") {
  return withBudgetPlanLease(env, householdId, month, async ({ assertFresh }) => {
    const [current, stored] = await Promise.all([fetchBudgets(env, householdId, month, { strict: true }), readMonthlyBudgetSettingsV229183(env, householdId)]);
    const state = monthlyBudgetStateV229183(stored, householdId);
    if (!state.on) return "off";
    const status = await fillEmptyBudgetMonthV229183(env, householdId, month, state.rows, current, assertFresh);
    if (status !== "unknown" && month === monthlyBudgetNextV229183(state.due).month) {
      await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(monthlyBudgetKeysV229183(householdId).due)}&value=eq.${encodeURIComponent(state.due)}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ value: monthlyBudgetFillDateV229183(addMonthsYm(month, 1)) }),
      }).catch((err) => rememberOpsEvent({ kind: "my_monthly_budget_failed", severity: "warn", path: "/my/monthly-budget/fill", method: "POST", detail: `due:${safeError(err)}` }));
    }
    return status;
  });
}

// 카드의 단추 셋: save(켜기·바꾸기) · off(끄기) · fill(그 달에 지금 넣기). 검사 차례는 앞 달 복사와 같다(세션 → 가계부 → 권한 → 달). 결과는 정한 코드로만 싣는다(글은 domain/budgets.js budgetPlanMessage). 켜면서 다른 달에 넣었으면 그 달(put)도 싣는다 — 결과 화면을 날이 바뀐 뒤에 열어도 넣은 달을 말한다.
async function handleMyMonthlyBudgetV229183(request, env, action = "save") {
  const { response, selected, month, answer } = await budgetFormGateV229183(request, env);
  if (response) return response;
  const failed = (detail) => rememberOpsEvent({ kind: "my_monthly_budget_failed", severity: "warn", path: `/my/monthly-budget/${action}`, method: "POST", detail });
  try {
    if (action === "off") {
      await clearMonthlyBudgetV229183(env, selected.id);
      return answer({ msg: "monthly_budget_off" });
    }
    if (action === "fill") {
      const status = await fillMonthFromMonthlyBudgetV229183(env, selected.id, month);
      if (status === "saved" || status === "same") return answer({ msg: "monthly_budget_filled" });
      if (status === "unknown") failed("monthly_budget_fill_unconfirmed");
      return answer({ err: `monthly_budget_fill_${status}` });
    }
    const { status, filled, target } = await saveMonthlyBudgetV229183(env, selected.id, month);
    if (status !== "on" && status !== "changed") return answer({ err: `monthly_budget_${status}` });
    return answer({ msg: `monthly_budget_${status}${filled === "saved" ? "_filled" : filled && status === "on" ? "_kept" : ""}`, put: filled ? target : "" });
  } catch (err) {
    const busy = /settings_rmw_busy/.test(safeError(err));
    if (!busy) failed(safeError(err));
    return answer({ err: busy ? "monthly_budget_busy" : isUncertainStorageWrite(err) ? "monthly_budget_unknown" : action === "fill" ? "monthly_budget_fill_failed" : "monthly_budget_failed" });
  }
}
// @build:exports-start
export {
  MONTHLY_BUDGET_DUE_PREFIX_V229183, handleMyMonthlyBudgetV229183, monthlyBudgetCardV229183,
  monthlyBudgetFillDateV229183, monthlyBudgetKeysV229183, monthlyBudgetPlanTextV229183,
  monthlyBudgetStateV229183, monthlyBudgetTargetMonthV229183, parseMonthlyBudgetV229183,
};
// @build:exports-end
