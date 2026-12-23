// @build:imports-start
import {
  claimOperationLease, operationLeaseOwner, releaseOperationLease, safeError,
} from "../runtime/leases.js";
import { isValidTransactionDateString } from "../admin/transactions-households.js";
import {
  MONTHLY_BUDGET_DUE_PREFIX_V229183, monthlyBudgetFillDateV229183, monthlyBudgetKeysV229183,
  monthlyBudgetTargetMonthV229183, parseMonthlyBudgetV229183,
} from "../my/monthly-budget-v229183.js";
import { addMonthsYm } from "../domain/analytics.js";
import { postgrestQuotedValueV22979 } from "../kakao/edit-session-v4.js";
import { supabase } from "../data/supabase-client.js";
import { formatDate, nowKstDate } from "../nlu/date-payment.js";
// @build:imports-end
// V22.9.183 매달 같은 예산 — 예약 실행(매일 09:10 KST)의 넣기 단계. 켜고 끄는 쪽과 저장 모양은 my/monthly-budget-v229183.js.
// 다음에 넣는 날이 오늘이거나 지난 가계부를 50곳씩 읽어, 비어 있는 달(그날의 넣을 달 — 달이 바뀌기 3일 전부터 다음 달)에만 매달 값을 한 요청으로 넣고 날을 그다음 달 것으로 옮긴다.
//  · 사람이 정한 예산은 덮지 않는다: 값 있는 줄이 하나라도 있으면 날만 옮긴다. 넣기에 겹침을 덮는 표시(resolution=)를 달지 않아, 같은 이름이 이미 있으면 아무것도 들어가지 않는다(409) — 그 달을 다시 읽어
//    값 있는 가계부를 빼고, 남은 곳의 0원 줄을 치운 뒤(0원 줄만 있는 달은 빈 달이다 — 앞 달 복사와 같은 기준) 한 번 더 넣는다. 또 막히면 내일로 넘긴다. 이름이 달라 섞였으면 방금 넣은 줄만 도로 뺀다.
//  · 답을 받지 못한 쓰기는 다시 보내지 않고 던진다. 날이 그대로라 내일 다시 보고, 들어가 있었으면 ‘이미 있음’ 이다. 사흘을 모두 놓치면 그 달 안에 늦게라도 넣는다.
//  · 저장소는 한 번에 1,000줄까지만 답한다. 그 달 예산을 다 읽지 못한 가계부는 비었다고 보지 않고 내일로 넘긴다. 값 있는 줄만 읽으므로 잘린 곳의 가계부는 늘 ‘이미 있음’ 으로 끝나, 한 가계부의 줄이 많아도 뒤가 날마다 밀리지 않는다.
// 저장소 호출(한 실행 50번을 네 단계와 나눠 쓴다): 넣을 곳이 없으면 1번. 있으면 읽기·잠금·읽기 셋·넣기·다시 읽기·날 옮기기·잠금 풀기 = 9번이고, 이 단계의 상한은 18번이다. 뒤 단계(자동 리포트·정리)의
// 몫 8번을 늘 남긴다 — 앞 단계가 몫을 다 쓴 날은 다음 날로 넘긴다. 하루 100곳쯤이고 사흘이면 300곳이다(켠 곳이 200을 넘으면 넣기 시작하는 날을 앞당길지 본다). 연결이 끊겨 읽기를 한 번 더 보내면(data/supabase-client.js)
// 이 어림보다 한두 번 더 쓸 수 있다 — 뒤 단계는 남은 몫에 맞춰 일하고 다음 날 잇고, 실행 전체의 50번은 저장소 쪽 셈이 막는다.
const MONTHLY_FILL_CALL_CAP_V229183 = 18;
const MONTHLY_FILL_KEEP_CALLS_V229183 = 8;
const MONTHLY_FILL_PAGE_V229183 = 50;
const MONTHLY_FILL_ROW_CAP_V229183 = 500;
const MONTHLY_FILL_STORE_LIMIT_V229183 = 1000;

// 돌려주는 값(실행 기록에도 이 건수만 남는다 — 가계부 번호·금액 없음): due 넣을 날이 된 곳 · filled 넣음 · kept 이미 예산이 있음 · off 꺼짐(줄 없는 매달 값) · gone 지운 가계부 · failed 읽을 수 없는 매달 값.
// left = 내일로 넘긴 곳이 있음, skipped_run = 다른 실행이 처리 중. ok 는 넘긴 곳도 읽을 수 없는 값도 없을 때다.
async function runMonthlyBudgetFillV229183(env) {
  if (!env.__AB_DB_BUDGET) env = { ...env, __AB_DB_BUDGET: { used: 0, limit: 50 } };
  const today = formatDate(nowKstDate());
  const db = env.__AB_DB_BUDGET, start = Number(db.used || 0);
  const room = (calls) => db.used - start + calls <= MONTHLY_FILL_CALL_CAP_V229183 && db.used + calls <= db.limit - MONTHLY_FILL_KEEP_CALLS_V229183;
  const month = monthlyBudgetTargetMonthV229183(today);
  const out = { month, due: 0, filled: 0, kept: 0, off: 0, gone: 0, failed: 0, left: false };
  const done = (extra = {}) => ({ ok: !out.left && !out.failed, ...out, ...(out.left || out.failed ? { partial: true } : {}), ...extra });
  let lease = null, after = "";
  try {
    for (;;) {
      if (!room(1 + (lease ? 1 : 0))) { out.left = true; return done(); }
      const due = await supabase(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent(`${MONTHLY_BUDGET_DUE_PREFIX_V229183}*`)}${after ? `&key=gt.${encodeURIComponent(after)}` : ""}&value=lte.${today}&select=key,value&order=key.asc&limit=${MONTHLY_FILL_PAGE_V229183}`, { method: "GET" });
      if (!Array.isArray(due)) throw new Error("monthly_budget_due_unreadable");
      if (!due.length) return done();
      if (!room(8 + (lease ? 0 : 1))) { out.left = true; return done(); }
      if (!lease) {
        lease = await claimOperationLease(env, { key: "cron:monthly-budget:v1", owner: operationLeaseOwner("monthly-budget"), leaseSeconds: 120 });
        if (!lease.acquired) return done({ skipped_run: true });
      }
      after = String(due[due.length - 1].key); // 넘긴 곳·읽을 수 없는 값이 남아 있어도 다음 쪽으로 나아간다
      const ids = due.map((row) => String(row.key).slice(MONTHLY_BUDGET_DUE_PREFIX_V229183.length));
      out.due += ids.length;
      const moved = await fillMonthlyBudgetPageV229183(env, ids, { month, today, room, out });
      if (moved.done.length) {
        await supabase(env, `/rest/v1/accountbook_settings?key=in.(${monthlyFillListV229183(moved.done.map((id) => monthlyBudgetKeysV229183(id).due))})&value=lte.${today}`, {
          method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ value: monthlyBudgetFillDateV229183(addMonthsYm(month, 1)) }),
        });
      }
      if (moved.gone.length && !room(2)) out.left = true;
      else if (moved.gone.length) {
        await supabase(env, `/rest/v1/accountbook_settings?key=in.(${monthlyFillListV229183(moved.gone.flatMap((id) => Object.values(monthlyBudgetKeysV229183(id))))})`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
        out.gone += moved.gone.length;
      }
      if (due.length < MONTHLY_FILL_PAGE_V229183) return done();
    }
  } finally {
    if (lease?.acquired) await releaseOperationLease(env, lease);
  }
}

function monthlyFillListV229183(values = []) {
  return values.map((value) => encodeURIComponent(postgrestQuotedValueV22979(value))).join(",");
}

// 한 쪽(50곳까지)을 넣는다. done = 날을 옮길 가계부(넣음·이미 있음·꺼짐), gone = 지운 가계부. 나머지(넘김·읽을 수 없는 값)는 날이 그대로라 내일 다시 본다.
async function fillMonthlyBudgetPageV229183(env, ids, { month, today, room, out }) {
  // 그 달에 값 있는 줄(0원 줄은 예산이 아니다). 저장소는 한 번에 1,000줄까지만 답한다 — 줄은 가계부 번호 차례라(uuid 차례 = 소문자 글자 차례), 잘렸으면 마지막 가계부부터 뒤는 다 읽은 것이 아니다(unread).
  const monthRows = async (list) => {
    const rows = await supabase(env, `/rest/v1/accountbook_budgets?household_id=in.(${monthlyFillListV229183(list)})&month=eq.${month}&amount=gt.0&select=id,household_id,amount&order=household_id.asc&limit=${MONTHLY_FILL_STORE_LIMIT_V229183}`, { method: "GET" });
    if (!Array.isArray(rows)) throw new Error("monthly_budget_month_unreadable");
    const cut = rows.length >= MONTHLY_FILL_STORE_LIMIT_V229183 ? String(rows[rows.length - 1].household_id) : "";
    return { rows, valued: new Set(rows.map((row) => String(row.household_id))), unread: (id) => cut !== "" && id >= cut };
  };
  // 넣을 곳의 목록은 잠금을 잡기 전에 읽은 것이다 — 두 설정 줄을 여기서 함께 다시 읽어, 그사이 끄거나 [지금 넣기] 로 날이 옮겨진 곳은 건드리지 않는다.
  const [settings, households, before] = await Promise.all([
    supabase(env, `/rest/v1/accountbook_settings?key=in.(${monthlyFillListV229183(ids.flatMap((id) => Object.values(monthlyBudgetKeysV229183(id))))})&select=key,value`, { method: "GET" }),
    supabase(env, `/rest/v1/households?id=in.(${monthlyFillListV229183(ids)})&select=id`, { method: "GET" }),
    monthRows(ids),
  ]);
  if (!Array.isArray(settings) || !Array.isArray(households)) throw new Error("monthly_budget_plans_unreadable");
  const saved = new Map(settings.map((row) => [String(row.key), row.value])), alive = new Set(households.map((row) => String(row.id)));
  const done = [], gone = [];
  let work = [], rowCount = 0, put = [];
  for (const id of ids) {
    const keys = monthlyBudgetKeysV229183(id), plan = parseMonthlyBudgetV229183(saved.get(keys.plan)), due = String(saved.get(keys.due) ?? "");
    if (!alive.has(id)) gone.push(id);
    else if (!saved.has(keys.due)) out.off += 1; // 그사이 껐다
    else if (!isValidTransactionDateString(due)) out.failed += 1; // 웹은 이런 날을 꺼진 것으로 본다
    else if (due > today) out.kept += 1; // 그사이 웹에서 넣었다
    else if (before.valued.has(id)) { done.push(id); out.kept += 1; }
    else if (before.unread(id)) out.left = true;
    else if (plan?.broken) out.failed += 1;
    else if (!plan?.rows.length) { done.push(id); out.off += 1; }
    else if (rowCount && rowCount + plan.rows.length > MONTHLY_FILL_ROW_CAP_V229183) out.left = true;
    else { rowCount += plan.rows.length; work.push({ id, rows: plan.rows.map((row) => ({ household_id: id, month, category: row.category, amount: row.amount })) }); }
  }
  for (let turn = 0; work.length; turn += 1) {
    const rows = work.flatMap((item) => item.rows);
    try {
      put = await supabase(env, "/rest/v1/accountbook_budgets?select=id,household_id,amount", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(rows) });
      if (!Array.isArray(put) || put.length !== rows.length) throw new Error("monthly_budget_insert_unverified");
      break;
    } catch (err) {
      // 이름이 겹친 때만 되풀이한다. 답을 받지 못한 쓰기와 그 밖의 거절은 던져서 실행 기록에 오류로 남긴다.
      if (!/^Supabase 409\b/.test(safeError(err))) throw err;
      if (turn || !room(7)) { out.left = true; work = []; break; }
      const now = await monthRows(work.map((item) => item.id));
      for (const { id } of work) if (now.valued.has(id)) { done.push(id); out.kept += 1; } else if (now.unread(id)) out.left = true;
      work = work.filter(({ id }) => !now.valued.has(id) && !now.unread(id));
      if (work.length) await supabase(env, `/rest/v1/accountbook_budgets?household_id=in.(${monthlyFillListV229183(work.map((item) => item.id))})&month=eq.${month}&amount=lte.0`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    }
  }
  if (work.length) {
    // 넣는 사이에 사람이 다른 이름의 예산을 정했으면 사람 것이 이긴다 — 방금 넣은 줄만 도로 뺀다. 번호와 넣은 금액을 함께 걸어, 그사이 사람이 같은 이름으로 고쳐 쓴 줄(번호는 그대로이고 금액이 다르다)은 남긴다.
    const mine = new Set(put.map((row) => row.id)), after = await monthRows(work.map((item) => item.id)), sure = work.filter(({ id }) => !after.unread(id));
    const mixed = new Set(after.rows.filter((row) => !mine.has(row.id)).map((row) => String(row.household_id)));
    const back = put.filter((row) => mixed.has(String(row.household_id))).map((row) => `and(id.eq.${monthlyFillListV229183([row.id])},amount.eq.${Number(row.amount)})`);
    if (back.length) await supabase(env, `/rest/v1/accountbook_budgets?month=eq.${month}&or=(${back.join(",")})`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    if (sure.length < work.length) out.left = true;
    for (const { id } of sure) { done.push(id); if (mixed.has(id)) out.kept += 1; else out.filled += 1; }
  }
  return { done, gone };
}
// @build:exports-start
export { runMonthlyBudgetFillV229183 };
// @build:exports-end
