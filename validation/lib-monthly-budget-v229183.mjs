// V22.9.183 ‘매달 같은 예산’ 검사 둘(웹 validate-v229183-monthly-budget.mjs · 예약 실행 validate-v229183-monthly-fill.mjs)이 함께 쓰는 도우미.
// 오프라인: 픽스처 + app.fetch/app.scheduled(DB·바깥 요청 없음). 시각은 globalThis.__AB_QA_FIXED_NOW_MS 로 고정한다.
import { BASE, failure, fixture, intercept, page, post, putSetting, settingValue } from "./lib-audit-v22934.mjs";
import { resetIsolate } from "./lib-save-guard-v229181.mjs";

export const HH = "house-home", TRIP = "house-trip";
export const PLAN = [["식비", 500000], ["교통", 150000], ["통신", 80000], ["보험", 120000], ["카페/간식", 60000], ["__income:급여", 3000000], ["__income:부수입", 200000]];
export const planKey = (hid = HH) => `monthly-budget:v1:${hid}`, dueKey = (hid = HH) => `monthly-budget-due:v1:${hid}`;
export const planText = (rows, from = "2026-12") => JSON.stringify({ version: 1, from, rows });
export const dropSetting = (fx, key) => { fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== key); };
export const turnOn = (fx, rows = PLAN, due = "2026-12-29", hid = HH) => { putSetting(fx, planKey(hid), planText(rows)); if (due === null) dropSetting(fx, dueKey(hid)); else putSetting(fx, dueKey(hid), due); }; // due = null: 넣는 날 줄이 없음
export const savedRows = (fx, hid = HH) => { try { return text(JSON.parse(settingValue(fx, planKey(hid))).rows); } catch { return settingValue(fx, planKey(hid)) === undefined ? "없음" : "깨짐"; } };
export const savedDue = (fx, hid = HH) => settingValue(fx, dueKey(hid)) ?? "없음";

export const text = (rows) => rows.map(([category, amount]) => `${category}=${amount}`).sort().join(",");
export const seedPlan = (fx, month, rows, hid = HH) => {
  fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => !(row.household_id === hid && row.month === month));
  rows.forEach(([category, amount], index) => fx.db.accountbook_budgets.push({ id: `seed-${hid}-${month}-${index}`, household_id: hid, month, category, amount, created_at: "2026-12-01T00:00:00.000Z" }));
};
export const planOf = (fx, month, hid = HH) => fx.db.accountbook_budgets.filter((row) => row.household_id === hid && row.month === month).map((row) => `${row.category}=${Number(row.amount)}`).sort().join(",");
export const setRole = (fx, role, userId = "user-bin") => { fx.db.household_members.find((row) => row.household_id === HH && row.user_id === userId).role = role; };
export const locks = (fx) => fx.db.accountbook_operation_locks.filter((row) => Date.parse(row.locked_until) > Date.now()).map((row) => row.operation_key);
export const ops = (kind) => (globalThis.__AB_OPS_EVENTS || []).filter((event) => event.kind === kind);

export const strip = (html) => String(html || "").replace(/<br\/?>/g, "\n").replace(/<input[^>]*>/g, "").replace(/<\/?b[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const pick = (html, pattern) => (String(html).match(pattern) || [""])[0];
export const cardOf = (html) => pick(html, /<section class="k2Card" id="monthlyBudget"[\s\S]*?<\/section>/);
export const copyCardOf = (html) => pick(html, /<section class="k2Card" id="budgetCopy"[\s\S]*?<\/section>/);
export const heroOf = (html) => pick(html, /<section class="k2Card pl2Hero[\s\S]*?<\/section>/);
export const flashOf = (html) => strip(pick(html, /<p class="k2Flash[^>]*>[\s\S]*?<\/p>/));
export const here = (location) => String(location || "").replace(BASE, "");
export const budgetsAt = (month, hid = HH) => `/budgets?month=${month}&household_id=${hid}`;
export const press = (fx, action, month, extra = {}, options) => post(fx, `/my/monthly-budget/${action}`, { household_id: HH, month, ...extra }, options);
export const code = (location) => { const q = new URL(here(location) || "/", BASE).searchParams; return q.get("msg") ? `msg=${q.get("msg")}` : q.get("err") ? `err=${q.get("err")}` : "없음"; };
export const open = async (fx, month, options) => (await page(fx, budgetsAt(month), options)).html;
export const follow = async (fx, result) => (await page(fx, here(result.location))).html;

// 한국 시각 ‘2026-12-24 12:00’ 으로 시계를 맞추고 새 픽스처에서 한 장면을 돌린다.
export const at = (when) => Date.parse(`${when.slice(0, 10)}T${when.slice(11, 16) || "12:00"}:00+09:00`);
export async function clock(when, task) {
  const previous = globalThis.__AB_QA_FIXED_NOW_MS;
  globalThis.__AB_QA_FIXED_NOW_MS = at(when);
  try { return await task(); } finally { globalThis.__AB_QA_FIXED_NOW_MS = previous; }
}
export const sceneWith = (fail, day) => (label, task, { when = day } = {}) => clock(when, () => fixture(async (fx) => {
  resetIsolate();
  try { await task(fx); } catch (error) { fail(`${label}: ${String(error?.stack || error).slice(0, 700)}`); } finally { resetIsolate(); }
}));

// 저장소로 간 요청을 적는다. hook 이 Response 를 돌려주면 그 답을 쓴다(null 이면 그대로 보낸다).
export async function watch(task, hook = null) {
  const log = [];
  const stop = intercept(async (request) => {
    if (request.url.hostname !== "mock.supabase.co") return null;
    const table = request.url.pathname.replace("/rest/v1/", "");
    log.push({ method: request.method, table, query: decodeURIComponent(request.url.search), body: String(request.init?.body || ""), prefer: new Headers(request.init?.headers || {}).get("Prefer") || "" });
    return hook ? hook({ ...request, table, query: decodeURIComponent(request.url.search), body: String(request.init?.body || "") }) : null;
  });
  try { return { result: await task(), log }; } finally { stop(); }
}
export const isInsert = (r) => r.method === "POST" && r.table === "accountbook_budgets";
export const isClaim = (r) => r.table === "rpc/accountbook_claim_operation" && r.body.includes("cron:monthly-budget");
export const isPlanWrite = (r) => r.method === "POST" && r.table === "accountbook_settings" && r.body.includes("monthly-budget:v1:");
export const isDueMove = (r) => r.method === "PATCH" && r.table === "accountbook_settings" && r.query.includes("monthly-budget-due:v1:");
export const isMonthRead = (month) => (r) => r.method === "GET" && r.table === "accountbook_budgets" && r.query.includes(`month=eq.${month}`);
export const isPlanRead = (r) => r.method === "GET" && r.table === "accountbook_settings" && r.query.includes("monthly-budget:v1:");
export const lost = (match) => async (r) => { if (!match(r)) return null; await r.forward(); return failure(503, "lost"); }; // 저장은 되고 답만 잃는다
export const refused = (match, status = 400) => (r) => (match(r) ? failure(status, "refused") : null);
