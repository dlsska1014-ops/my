// V22.9.182 앞 달 예산 복사 — 웹 예산 화면의 빈 달 카드([12월 예산을 1월에 복사])와 카카오톡 [지난달 예산 복사] 가 같은 함수로 한 번에 넣는다.
//  · 웹: 예산을 고칠 수 있는 사람이 이번 달이나 그 뒤 달을 볼 때, 그 달에 예산이 하나도 없고 바로 앞 달에 있으면 카드가 보인다. 이번 달 화면에는 다음 달로 가는 링크가 있다.
//  · 저장: 그 달 계획 잠금 안에서 두 달을 다시 읽고 앞 달 줄을 한 요청으로 넣는다 — 모두 들어가거나 하나도 들어가지 않는다. 이미 예산이 있으면 넣지 않고, 틈에 들어온 다른 저장을 지우거나 덮지 않는다.
//  · 카카오톡: 예전에는 분류마다 한 번씩 저장해, 중간에 끊기면 일부만 남기고 ‘복사하지 않았어요’ 라 했고 다시 누르면 ‘이미 있어요’ 였다(분류가 40개 가까우면 요청 하나의 DB 한도 50 에 걸려
//    늘 끊겼다). 이제 분류가 몇 개든 같은 호출 수이고, 넣었는지 모르면 그렇게 말한다.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-22 12:00 KST. 바탕 코드(V22.9.181)에서는 카드·저장 주소가 없어 대부분 실패한다.
import { app, BASE, ctx, failure, fixture, formFields, intercept, page, post, withClock } from "./lib-audit-v22934.mjs";
import { resetIsolate, run, say, suite, WAYS } from "./lib-save-guard-v229181.mjs";
import { budgetPlanMessage } from "../src/modules/domain/budgets.js";
import { budgetCopyRowsV229182 } from "../src/modules/my/groups-budget-bulk.js";

const { check, assert, show, fail, finish } = suite("V22.9.182 앞 달 예산 복사(웹 카드·한 번에 저장·카카오톡 같은 함수·호출 수) 검사 통과");
const HH = "house-home", TRIP = "house-trip", COPY = "/my/budget-copy/save";
const DAY = "2026-12-22";
const PLAN = [["식비", 500000], ["교통", 150000], ["통신", 80000], ["보험", 120000], ["카페/간식", 60000], ["__income:급여", 3000000], ["__income:부수입", 200000]];

const strip = (html) => String(html || "").replace(/<br\/?>/g, "\n").replace(/<input[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
const pick = (html, pattern) => (String(html).match(pattern) || [""])[0];
const cardOf = (html) => pick(html, /<section class="k2Card" id="budgetCopy"[\s\S]*?<\/section>/);
const catsOf = (html) => pick(html, /<section class="k2Card pl2Cats"[\s\S]*?<\/section>/);
const heroOf = (html) => pick(html, /<section class="k2Card pl2Hero[\s\S]*?<\/section>/);
const flashOf = (html) => strip(pick(html, /<p class="k2Flash[^>]*>[\s\S]*?<\/p>/));
const nextLinkOf = (html) => pick(catsOf(html), /<a class="pl2Jump"[^>]*>[^<]*<\/a>/);
const seedPlan = (fx, month, rows, householdId = HH) => {
  fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => !(row.household_id === householdId && row.month === month));
  rows.forEach(([category, amount], index) => fx.db.accountbook_budgets.push({ id: `seed-${householdId}-${month}-${index}`, household_id: householdId, month, category, amount, created_at: "2026-12-01T00:00:00.000Z" }));
};
const planOf = (fx, month, householdId = HH) => fx.db.accountbook_budgets.filter((row) => row.household_id === householdId && row.month === month).map((row) => `${row.category}=${Number(row.amount)}`).sort().join(",");
const text = (rows) => rows.map(([category, amount]) => `${category}=${amount}`).sort().join(",");
const setRole = (fx, role, userId = "user-bin") => { fx.db.household_members.find((row) => row.household_id === HH && row.user_id === userId).role = role; };
const locks = (fx) => fx.db.accountbook_operation_locks.filter((row) => /budget-plan:/.test(row.operation_key) && Date.parse(row.locked_until) > Date.now()).length; // 쥐고 있는 그 달 계획 잠금
const ops = (kind) => (globalThis.__AB_OPS_EVENTS || []).filter((event) => event.kind === kind);
const here = (location) => String(location || "").replace(BASE, "");
const budgetsAt = (month, householdId = HH) => `/budgets?month=${month}&household_id=${householdId}`;
const press = (fx, month = "2027-01", extra = {}, options) => post(fx, COPY, { household_id: HH, month, ...extra }, options);
const code = (location) => { const q = new URL(here(location), BASE).searchParams; return q.get("msg") ? `msg=${q.get("msg")}` : q.get("err") ? `err=${q.get("err")}` : "없음"; };

// 저장소로 간 요청을 적는다. hook 이 Response 를 돌려주면 그 답을 쓴다. deliver = true 면 저장은 되고 답만 잃는다(503).
async function watch(task, hook = null) {
  const log = [];
  const stop = intercept(async (request) => {
    if (request.url.hostname !== "mock.supabase.co") return null;
    const table = request.url.pathname.replace("/rest/v1/", "");
    log.push({ method: request.method, table, month: request.url.searchParams.get("month") || "", query: request.url.search, body: String(request.init?.body || ""), prefer: new Headers(request.init?.headers || {}).get("Prefer") || "" });
    return hook ? hook({ ...request, table }) : null;
  });
  try { return { result: await task(), log }; } finally { stop(); }
}
const isInsert = (request) => request.method === "POST" && request.table === "accountbook_budgets";
const readsOf = (log, month) => log.filter((row) => row.method === "GET" && row.table === "accountbook_budgets" && row.month === `eq.${month}`).length;
const scene = (label, task, { clock = DAY } = {}) => withClock(clock, () => fixture(async (fx) => { resetIsolate(); try { await task(fx); } catch (error) { fail(`${label}: ${String(error?.stack || error).slice(0, 500)}`); } finally { resetIsolate(); } }));

// ── 1. 카드가 보이는 때·안 보이는 때 ─────────────────────────────────────────────────────────────
const VIEWS = [
  ["다음 달이 비었고 이번 달에 예산이 있다(해를 넘긴다)", { plans: { "2026-12": PLAN }, view: "2027-01" }, "12월 예산 복사"],
  ["이번 달이 비었고 지난달에 예산이 있다", { plans: { "2026-11": PLAN }, view: "2026-12" }, "11월 예산 복사"],
  ["두 달 뒤가 비었고 그 앞 달에 예산이 있다", { plans: { "2027-01": PLAN }, view: "2027-02" }, "1월 예산 복사"],
  ["0원 줄만 남은 달은 빈 달이다", { plans: { "2026-12": PLAN, "2027-01": [["식비", 0], ["__income:급여", 0]] }, view: "2027-01" }, "12월 예산 복사"],
  ["앞 달에 전체 예산 한 줄만", { plans: { "2026-12": [["__total", 1500000]] }, view: "2027-01" }, "12월 예산 복사"],
  ["앞 달에 예상 수입만", { plans: { "2026-12": [["__income:급여", 3000000]] }, view: "2027-01" }, "12월 예산 복사"],
  ["관리자 구성원", { plans: { "2026-12": PLAN }, view: "2027-01", role: "admin" }, "12월 예산 복사"],
  ["구성원에게는 없다", { plans: { "2026-12": PLAN }, view: "2027-01", role: "member" }, ""],
  ["조회 전용에게는 없다", { plans: { "2026-12": PLAN }, view: "2027-01", role: "viewer" }, ""],
  ["바로 앞 달이 비었으면 없다(12월에 있어도 2월 화면에는)", { plans: { "2026-12": PLAN }, view: "2027-02" }, ""],
  ["앞 달에 0원 줄만 있으면 없다", { plans: { "2026-12": [["식비", 0]] }, view: "2027-01" }, ""],
  ["그 달에 예산이 하나라도 있으면 없다", { plans: { "2026-12": PLAN, "2027-01": [["식비", 1000]] }, view: "2027-01" }, "", 0],
  ["그 달에 예상 수입만 있어도 없다", { plans: { "2026-12": PLAN, "2027-01": [["__income:급여", 3000000]] }, view: "2027-01" }, "", 0],
  ["지난 달 화면에는 없다", { plans: { "2026-10": PLAN }, view: "2026-11" }, "", 0],
];
for (const [label, { plans, view, role = "owner" }, title, previousReads = null] of VIEWS) {
  await scene(`1 ${label}`, async (fx) => {
    for (const [month, rows] of Object.entries(plans)) seedPlan(fx, month, rows);
    setRole(fx, role);
    const previous = view === "2027-01" ? "2026-12" : view === "2027-02" ? "2027-01" : view === "2026-12" ? "2026-11" : "2026-10";
    const { result, log } = await watch(() => page(fx, budgetsAt(view)));
    const card = cardOf(result.html);
    check(() => assert(result.status === 200 && (title ? strip(card).startsWith(title) : !card && !result.html.includes(COPY)), `${result.status} ${strip(card) || "카드 없음"}`), `1 ${label}`);
    if (previousReads !== null) check(() => assert(readsOf(log, previous) === previousReads, `${readsOf(log, previous)}번 읽음`), `1 ${label}: 앞 달을 읽지 않는다`);
    if (title) check(() => assert(readsOf(log, previous) === 1 && readsOf(log, view) === 1, `앞 달 ${readsOf(log, previous)}·그 달 ${readsOf(log, view)}`), `1 ${label}: 앞 달은 한 번만 읽는다`);
    if (["member", "viewer"].includes(role)) check(() => assert(readsOf(log, previous) === 0, `${readsOf(log, previous)}번`), `1 ${label}: 앞 달을 읽지 않는다`);
  });
}
await scene("1 관리자 로그인", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  fx.env.ADMIN_PASSWORD = "v182-admin-2026";
  fx.env.ADMIN_SESSION_SECRET = "v182-admin-session-secret";
  const login = await post(fx, "/login", { password: "v182-admin-2026" }, { cookie: "" });
  const admin = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  const seen = await page(fx, budgetsAt("2027-01"), { cookie: admin });
  check(() => assert(admin.length > 12 && seen.status === 200 && heroOf(seen.html) && !cardOf(seen.html), `${seen.status} ${strip(cardOf(seen.html))}`), "1 운영자 로그인만 있는 화면에는 카드가 없다(저장 처리기는 사용자 자신의 역할을 본다)");
  const refused = await press(fx, "2027-01", {}, { cookie: admin });
  check(() => assert(planOf(fx, "2027-01") === "" && refused.status === 303, `${refused.status} ${refused.decoded}`), "1 운영자 로그인으로는 복사도 되지 않는다");
});
await scene("1 앞 달 읽기 실패", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { result } = await watch(() => page(fx, budgetsAt("2027-01")), (request) => (request.method === "GET" && request.table === "accountbook_budgets" && request.url.searchParams.get("month") === "eq.2026-12" ? failure(400, "simulated read refusal") : null));
  check(() => assert(result.status === 200 && !cardOf(result.html) && strip(heroOf(result.html)).includes("아직 없음") && result.html.includes('id="budgetPlanForm"') && ops("budget_copy_source_read_failed").length === 1, `${result.status} ${strip(heroOf(result.html))} ${show(ops("budget_copy_source_read_failed"))}`), "1 앞 달을 못 읽으면 카드만 없고 화면·편집기는 그대로이며 관제에 한 줄 남는다");
});
await scene("1 그 달 읽기 실패", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { result, log } = await watch(() => page(fx, budgetsAt("2027-01")), (request) => (request.method === "GET" && request.table === "accountbook_budgets" && request.url.searchParams.get("month") === "eq.2027-01" ? failure(400, "simulated read refusal") : null));
  check(() => assert(result.status === 200 && !cardOf(result.html) && strip(heroOf(result.html)).includes("확인 불가") && readsOf(log, "2026-12") === 0, `${result.status} ${strip(heroOf(result.html))}`), "1 그 달을 못 읽으면 ‘빈 달’ 로 보지 않는다(카드 없음·앞 달을 읽지 않음)");
});
await scene("1 저장하지 못해 다시 그린 편집 화면", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { fields } = formFields((await page(fx, `${budgetsAt("2027-01")}&edit=1`)).html, "/my/budget-bulk/save");
  const draft = new URLSearchParams();
  for (const key of ["household_id", "month", "plan_fingerprint", "return_to"]) if (fields.has(key)) draft.set(key, fields.get(key));
  draft.append("budget_category", "식비"); draft.append("budget_amount", "금액 아님");
  const { result, log } = await watch(() => post(fx, "/my/budget-bulk/save", draft));
  check(() => assert(result.status >= 400 && result.text.includes('id="budgetPlanForm"') && !cardOf(result.text) && readsOf(log, "2026-12") === 0, `${result.status} ${strip(cardOf(result.text)) || "카드 없음"}`), "1 저장하지 못해 다시 그린 편집 화면에는 카드가 없다(적던 값과 헷갈리지 않게)");
});

// ── 2. 카드의 글 ───────────────────────────────────────────────────────────────────────────
await scene("2 카드 글", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const html = (await page(fx, budgetsAt("2027-01"))).html, card = cardOf(html);
  check(() => assert(strip(card).replace(/\s+/g, " ") === "12월 예산 복사 1월 예산이 아직 없어요. 12월에 정한 예산을 그대로 넣을 수 있어요. 지출 910,000원 — 식비 500,000원 · 교통 150,000원 · 보험 120,000원 · 그 밖 2개 예상 수입 3,200,000원 12월 예산을 1월에 복사 복사한 뒤 금액을 고칠 수 있어요. 12월 예산은 그대로 있어요.", strip(card)), "2 카드 글(달 이름·합계·큰 금액 셋·그 밖·예상 수입)");
  const { found, fields } = formFields(html, COPY);
  check(() => assert(found && fields.toString() === new URLSearchParams({ household_id: HH, month: "2027-01" }).toString() && /<form method="post"/.test(card) && /<button class="pl2Save" type="submit">12월 예산을 1월에 복사<\/button>/.test(card), fields.toString()), "2 단추는 가계부와 달만 보낸다");
  const order = ['<section class="k2Card pl2Hero', '<section class="k2Card" id="budgetCopy"', '<section class="k2Card pl2Cats"'].map((mark) => html.indexOf(mark));
  check(() => assert(order.every((at) => at > 0) && order[0] < order[1] && order[1] < order[2], show(order)), "2 카드 자리는 머리 카드와 지출 예산 사이다");
  check(() => assert(/<p class="pl2Out has-won"/.test(card), card.slice(0, 300)), "2 금액이 든 글에 금액 가리기의 첫 그림 흐림이 걸리는 클래스가 있다(마크업만 — 가려지는 그림은 브라우저에서 봤다)");
  check(() => assert(!strip(card).includes("지난달"), strip(card)), "2 ‘지난달’ 대신 달 이름을 쓴다");
});
const CARD_LINES = [ // 이름, 앞 달 줄, 카드 글, 복사한 뒤 머리 카드의 지출 예산·예상 수입
  ["분류 셋", [["식비", 500000], ["교통", 150000], ["통신", 80000]], "지출 730,000원 — 식비 500,000원 · 교통 150,000원 · 통신 80,000원", "730,000원", ""],
  ["분류 하나", [["식비", 500000]], "지출 500,000원 — 식비 500,000원", "500,000원", ""],
  ["상위·하위 분류가 함께", [["식비", 500000], ["식비 > 외식", 200000], ["카페/간식", 50000], ["교통", 40000]], "지출 790,000원 — 식비 500,000원 · 식비 > 외식 200,000원 · 카페/간식 50,000원 · 그 밖 1개", "790,000원", ""],
  ["전체 예산 한 줄만", [["__total", 1500000]], "전체 예산 1,500,000원 한 줄", "1,500,000원", ""],
  ["전체 예산 한 줄과 예상 수입", [["__total", 1500000], ["__income:급여", 3000000]], "전체 예산 1,500,000원 한 줄 예상 수입 3,000,000원", "1,500,000원", "3,000,000원"],
  ["분류가 있으면 전체 예산 한 줄은 세지 않는다", [["__total", 9000000], ["식비", 500000]], "지출 500,000원 — 식비 500,000원", "500,000원", ""],
  ["예상 수입만", [["__income:급여", 3000000]], "예상 수입 3,000,000원", "", "3,000,000원"],
  ["옛 예상 수입 한 줄", [["__income", 2500000]], "예상 수입 2,500,000원", "", "2,500,000원"],
  ["옛 한 줄과 종류별 예상 수입", [["__income", 9000000], ["__income:급여", 3000000]], "예상 수입 3,000,000원", "", "3,000,000원"],
];
for (const [label, rows, line, spend, income] of CARD_LINES) await scene(`2 ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", [...rows, ["기타지출", 0]]);
  const card = strip(cardOf((await page(fx, budgetsAt("2027-01"))).html));
  check(() => assert(card.split("\n").slice(1).join(" ").replace(/\s+/g, " ").startsWith(`${line} 12월 예산을 1월에 복사`), show(card)), `2 ${label}: ‘${line}’`);
  // 카드의 합계 = 복사한 뒤 머리 카드의 지출 예산·예상 수입.
  await press(fx);
  const hero = strip(heroOf((await page(fx, budgetsAt("2027-01"))).html)).replace(/\s+/g, " ");
  const planned = (name) => (hero.match(new RegExp(`${name} 0 / ([\\d,]+원)`)) || ["", ""])[1];
  check(() => assert(planned("지출 예산") === spend && planned("들어온 돈") === income && planOf(fx, "2027-01") === text(rows), `${hero} · ${planOf(fx, "2027-01")}`), `2 ${label}: 모두 그대로 들어가고 머리 카드의 지출 예산·예상 수입이 카드와 같다`);
});
await scene("2 글자 막기", async (fx) => {
  seedPlan(fx, "2026-12", [["<img src=x onerror=1>&\"'", 500000]]);
  const html = (await page(fx, budgetsAt("2027-01"))).html;
  check(() => assert(!cardOf(html).includes("<img") && strip(cardOf(html)).includes("<img src=x onerror=1>&\"' 500,000원"), cardOf(html).slice(0, 500)), "2 분류 이름은 글자로만 나온다");
});
// 이번 달 화면의 ‘다음 달 예산도 미리 정하기’.
for (const [label, { plans, view = "2026-12", role = "owner", clock = DAY }, expected] of [
  ["이번 달에 지출 예산이 있다", { plans: { "2026-12": PLAN } }, ["2027-01", "1월 예산도 미리 정하기"]],
  ["전체 예산 한 줄만 있어도", { plans: { "2026-12": [["__total", 1500000]] } }, ["2027-01", "1월 예산도 미리 정하기"]],
  ["6월에는 7월", { plans: { "2026-06": PLAN }, view: "2026-06", clock: "2026-06-10" }, ["2026-07", "7월 예산도 미리 정하기"]],
  ["지출 예산이 없으면 없다", { plans: { "2026-12": [["__income:급여", 3000000]] } }, null],
  ["다음 달 화면에는 없다", { plans: { "2027-01": PLAN }, view: "2027-01" }, null],
  ["지난 달 화면에는 없다", { plans: { "2026-11": PLAN }, view: "2026-11" }, null],
  ["구성원에게는 없다", { plans: { "2026-12": PLAN }, role: "member" }, null],
]) await scene(`2 링크 ${label}`, async (fx) => {
  for (const [month, rows] of Object.entries(plans)) seedPlan(fx, month, rows);
  setRole(fx, role);
  const link = nextLinkOf((await page(fx, budgetsAt(view))).html);
  check(() => assert(link === (expected ? `<a class="pl2Jump" href="/budgets?month=${expected[0]}&amp;household_id=${HH}">${expected[1]}</a>` : ""), link || "링크 없음"), `2 다음 달 링크: ${label}`);
}, { clock });

// ── 3. 저장 ───────────────────────────────────────────────────────────────────────────────
await scene("3 그대로 넣는다", async (fx) => {
  seedPlan(fx, "2026-12", [...PLAN, ["기타지출", 0]]);
  seedPlan(fx, "2027-01", [["여행", 70000]], TRIP);
  const { result, log } = await watch(() => press(fx));
  check(() => assert(result.status === 303 && here(result.location) === `${budgetsAt("2027-01")}&msg=budget_copied`, `${result.status} ${result.location}`), "3 누르면 그 달 화면으로 돌아가 알린다");
  check(() => assert(planOf(fx, "2027-01") === text(PLAN), planOf(fx, "2027-01")), "3 앞 달의 값 있는 줄을 모두 그대로 넣는다(예상 수입 포함, 0원 줄은 빼고)");
  check(() => assert(planOf(fx, "2026-12") === text([...PLAN, ["기타지출", 0]]) && planOf(fx, "2027-01", TRIP) === "여행=70000" && planOf(fx, "2027-02") === "", `${planOf(fx, "2026-12")} / ${planOf(fx, "2027-01", TRIP)}`), "3 앞 달·다른 가계부·다른 달은 그대로다");
  const inserts = log.filter(isInsert);
  check(() => assert(inserts.length === 1 && JSON.parse(inserts[0].body).length === PLAN.length && !/resolution=/.test(inserts[0].prefer) && !log.some((row) => row.method === "DELETE" && row.table === "accountbook_budgets"), show(inserts)), "3 한 요청으로 한 번에 넣고, 겹치는 줄을 덮는 표시를 달지 않는다");
  check(() => assert(log.length <= 9, `DB 호출 ${log.length}`), "3 저장 요청의 DB 호출은 9 이하다");
  check(() => assert(locks(fx) === 0, `잠금 ${locks(fx)}`), "3 잠금이 남지 않는다");
  const after = (await page(fx, here(result.location))).html;
  check(() => assert(flashOf(after) === "12월 예산을 1월에 복사했어요. 금액은 ‘고치기’에서 바꿀 수 있어요. 매달 그대로 쓰려면 아래 ‘매달 같은 예산’을 켜 두세요." && !cardOf(after) && />고치기</.test(catsOf(after)), flashOf(after)), "3 돌아온 화면: 결과 글이 있고 카드는 사라지며 ‘고치기’ 가 있다");
  const again = await press(fx);
  check(() => assert(code(again.location) === "msg=budget_copied" && planOf(fx, "2027-01") === text(PLAN), `${again.decoded} ${planOf(fx, "2027-01")}`), "3 한 번 더 눌러도 같은 결과다(두 번 누름 — ‘이미 있어요’ 라고 하지 않는다)");
  fx.db.accountbook_budgets.find((row) => row.household_id === HH && row.month === "2027-01" && row.category === "식비").amount = 450000;
  const edited = planOf(fx, "2027-01"), third = await press(fx);
  check(() => assert(code(third.location) === "err=budget_copy_configured" && planOf(fx, "2027-01") === edited, `${third.decoded} ${planOf(fx, "2027-01")}`), "3 고친 뒤 남은 화면에서 다시 눌러도 고친 값을 덮지 않는다");
  check(() => assert(ops("my_budget_copy_failed").length === 0, show(ops("my_budget_copy_failed"))), "3 성공과 ‘이미 있음’ 은 관제의 실패로 남기지 않는다");
});
for (const [label, plans, expected, kept] of [
  ["그 달에 예상 수입이 이미 있다", { "2026-12": PLAN, "2027-01": [["__income:급여", 1]] }, "err=budget_copy_configured", "__income:급여=1"],
  ["앞 달이 비었다", {}, "err=budget_copy_empty", ""],
  ["앞 달에 0원 줄만", { "2026-12": [["식비", 0]] }, "err=budget_copy_empty", ""],
  ["앞 달이 비었고 그 달에 0원 줄", { "2027-01": [["식비", 0]] }, "err=budget_copy_empty", "식비=0"],
]) await scene(`3 ${label}`, async (fx) => {
  for (const [month, rows] of Object.entries(plans)) seedPlan(fx, month, rows);
  const { result, log } = await watch(() => press(fx));
  check(() => assert(code(result.location) === expected && planOf(fx, "2027-01") === kept && !log.some((row) => row.method !== "GET" && row.table === "accountbook_budgets"), `${result.decoded} ${planOf(fx, "2027-01")}`), `3 ${label}: 아무것도 쓰지 않고 까닭을 말한다`);
});
await scene("3 이미 있고 앞 달을 못 읽음", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); seedPlan(fx, "2027-01", [["식비", 1]]);
  const { result } = await watch(() => press(fx), (r) => (r.method === "GET" && r.table === "accountbook_budgets" && r.url.searchParams.get("month") === "eq.2026-12" ? failure(400, "read") : null));
  check(() => assert(code(result.location) === "err=budget_copy_configured" && planOf(fx, "2027-01") === "식비=1" && ops("my_budget_copy_failed").length === 0, result.decoded), "3 그 달에 예산이 있으면 앞 달을 못 읽었어도 ‘이미 있어요’ 다");
});
// 손으로 넣은 소수 금액도 바꾸지 않는다: 1원이 안 되는 예산도 ‘있는 예산’ 이고, 조금이라도 다르면 다른 계획이다.
for (const [label, plans, expected, plan] of [
  ["1원이 안 되는 예산이 있는 달", { "2026-12": PLAN, "2027-01": [["보험", 0.4]] }, "err=budget_copy_configured", "보험=0.4"],
  ["소수 금액이 든 앞 달", { "2026-12": [["식비", 500.4], ["교통", 0.4], ["__total", 100000]] }, "msg=budget_copied", "__total=100000,교통=0.4,식비=500.4"],
  ["소수만 다른 두 달", { "2026-12": [["식비", 500000.4]], "2027-01": [["식비", 500000.1]] }, "err=budget_copy_configured", "식비=500000.1"],
]) await scene(`3 ${label}`, async (fx) => {
  for (const [month, rows] of Object.entries(plans)) seedPlan(fx, month, rows);
  const shown = strip(cardOf((await page(fx, budgetsAt("2027-01"))).html));
  const result = await press(fx);
  check(() => assert(code(result.location) === expected && planOf(fx, "2027-01") === plan && !!shown === (expected === "msg=budget_copied"), `${result.decoded} ${planOf(fx, "2027-01")} ${shown || "카드 없음"}`), `3 ${label}: 금액을 바꾸지 않고 카드·저장이 같은 판정을 한다`);
});
await scene("3 카드를 연 뒤 앞 달이 바뀜", async (fx) => {
  seedPlan(fx, "2026-12", [["식비", 300000]]);
  const opened = (await page(fx, budgetsAt("2027-01"))).html;
  seedPlan(fx, "2026-12", [["식비", 500000]]);
  const result = await press(fx), after = (await page(fx, here(result.location))).html;
  check(() => assert(strip(cardOf(opened)).includes("지출 300,000원") && code(result.location) === "msg=budget_copied" && planOf(fx, "2027-01") === "식비=500000" && strip(heroOf(after)).includes("500,000원"), `${planOf(fx, "2027-01")} ${strip(heroOf(after))}`), "3 카드를 연 뒤 앞 달이 바뀌면 누른 때의 앞 달 예산이 들어가고, 돌아온 화면이 그 금액을 보인다");
});
await scene("3 0원 줄 지우기와 겹침", async (fx) => {
  // 단건 예산 지우기(/admin/budget/delete)가 0원 줄을 읽은 뒤 멈춘 사이 복사가 끝난다 — 새로 들어간 줄은 남아야 한다.
  seedPlan(fx, "2026-12", PLAN); seedPlan(fx, "2027-01", [["식비", 0]]);
  let copied = null, inside = false;
  const { result } = await watch(() => post(fx, "/admin/budget/delete", { household_id: HH, month: "2027-01", category: "식비" }), async (r) => {
    if (r.method === "DELETE" && r.table === "accountbook_budgets" && !inside) { inside = true; copied = await press(fx); }
    return null;
  });
  check(() => assert(inside && code(copied?.location) === "msg=budget_copied" && code(result.location) === "msg=budget_deleted" && planOf(fx, "2027-01") === text(PLAN), `${copied?.decoded} / ${result.decoded} / ${planOf(fx, "2027-01")}`), "3 0원 줄을 지우려던 요청이 그사이 복사한 새 예산을 지우지 않는다");
});
await scene("3 0원 줄만 있던 달", async (fx) => {
  seedPlan(fx, "2026-12", [...PLAN, ["기타지출", 0]]);
  seedPlan(fx, "2027-01", [["식비", 0], ["여행", 0]]);
  seedPlan(fx, "2027-02", [["식비", 0]]);
  seedPlan(fx, "2027-01", [["식비", 0]], TRIP);
  const result = await press(fx);
  check(() => assert(code(result.location) === "msg=budget_copied" && planOf(fx, "2027-01") === text(PLAN) && planOf(fx, "2027-01", TRIP) === "식비=0" && planOf(fx, "2027-02") === "식비=0" && planOf(fx, "2026-12") === text([...PLAN, ["기타지출", 0]]), `${result.decoded} ${planOf(fx, "2027-01")}`), "3 0원 줄만 있던 달: 그 줄만 치우고 넣는다(다른 가계부·다른 달의 0원 줄은 그대로)");
});
await scene("3 치우는 사이 금액이 들어온 줄", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  seedPlan(fx, "2027-01", [["식비", 0]]);
  const { result } = await watch(() => press(fx), (request) => { if (request.method === "DELETE" && request.table === "accountbook_budgets") fx.db.accountbook_budgets.find((row) => row.month === "2027-01" && row.category === "식비").amount = 330000; return null; });
  check(() => assert(code(result.location) === "err=budget_copy_configured" && planOf(fx, "2027-01") === "식비=330000", `${result.decoded} ${planOf(fx, "2027-01")}`), "3 0원 줄을 치우는 사이 금액이 들어온 줄은 지우지 않고, 앞 달 예산도 넣지 않는다");
});
// 읽기와 넣기 사이에 잠금을 잡지 않는 저장(카카오톡 ‘식비 예산 30만원’)이 들어온다.
for (const [label, row, expected, kept] of [
  ["같은 분류에 다른 금액", ["식비", 300000], "err=budget_copy_configured", "식비=300000"],
  ["다른 분류", ["여행", 70000], "msg=budget_copied", text([...PLAN, ["여행", 70000]])],
]) await scene(`3 틈에 들어온 예산: ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  let entered = 0;
  const { result } = await watch(() => press(fx), (request) => { if (isInsert(request) && !entered++) fx.db.accountbook_budgets.push({ id: "between", household_id: HH, month: "2027-01", category: row[0], amount: row[1], created_at: "2026-12-22T00:00:00.000Z" }); return null; });
  check(() => assert(entered === 1 && code(result.location) === expected && planOf(fx, "2027-01") === kept, `${result.decoded} ${planOf(fx, "2027-01")}`), `3 틈에 들어온 예산(${label})을 지우거나 덮지 않는다`);
});
// 저장소 실패. 돌려준 답마다 실제로 남은 것과 맞아야 한다.
const FULL = text(PLAN);
for (const [label, hook, expected, kept, opsCount] of [
  ["저장소가 거절", (r) => (isInsert(r) ? failure(400, "refused") : null), "err=budget_copy_failed", "", 1],
  ["권한 거절", (r) => (isInsert(r) ? failure(403, "refused") : null), "err=budget_copy_failed", "", 1],
  ["저장은 됐는데 답을 잃음", async (r) => { if (!isInsert(r)) return null; await r.forward(); return failure(503, "lost"); }, "msg=budget_copied", FULL, 0],
  ["답도 저장도 없음", (r) => (isInsert(r) ? failure(503, "down") : null), "err=budget_copy_unknown", "", 1],
  ["저장은 됐는데 답이 빈 목록", async (r) => { if (!isInsert(r)) return null; await r.forward(); return new Response("[]", { status: 201, headers: { "content-type": "application/json" } }); }, "msg=budget_copied", FULL, 0],
  ["이번 달 읽기 실패", (r) => (r.method === "GET" && r.table === "accountbook_budgets" && r.url.searchParams.get("month") === "eq.2027-01" ? failure(400, "read") : null), "err=budget_copy_failed", "", 1],
  ["앞 달 읽기 실패", (r) => (r.method === "GET" && r.table === "accountbook_budgets" && r.url.searchParams.get("month") === "eq.2026-12" ? failure(400, "read") : null), "err=budget_copy_failed", "", 1],
]) await scene(`3 ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { result, log } = await watch(() => press(fx), hook);
  check(() => assert(code(result.location) === expected && planOf(fx, "2027-01") === kept && ops("my_budget_copy_failed").length === opsCount, `${result.decoded} ${planOf(fx, "2027-01") || "빈 달"} 관제 ${ops("my_budget_copy_failed").length}`), `3 ${label}: ${expected}`);
  check(() => assert(log.filter(isInsert).length <= 1 && locks(fx) === 0, `넣기 ${log.filter(isInsert).length}·잠금 ${locks(fx)}`), `3 ${label}: 넣기를 되풀이하지 않고 잠금도 남기지 않는다`);
  if (expected === "err=budget_copy_failed" || expected === "err=budget_copy_unknown") {
    const seen = (await page(fx, here(result.location))).html;
    check(() => assert(cardOf(seen) && flashOf(seen).includes(expected.endsWith("unknown") ? "확인하지 못했어요" : "넣은 것은 없으니"), `${flashOf(seen)} / ${strip(cardOf(seen)) || "카드 없음"}`), `3 ${label}: 돌아온 화면에 까닭과 카드가 있다(다시 누를 수 있다)`);
    const retried = await press(fx);
    check(() => assert(code(retried.location) === "msg=budget_copied" && planOf(fx, "2027-01") === FULL, `${retried.decoded} ${planOf(fx, "2027-01")}`), `3 ${label}: 다시 누르면 모두 들어간다`);
  }
});
await scene("3 저장소가 줄을 다른 차례로 돌려줌", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { result, log } = await watch(() => press(fx), async (r) => { if (!isInsert(r)) return null; const rows = await (await r.forward()).json(); return new Response(JSON.stringify(rows.reverse()), { status: 201, headers: { "content-type": "application/json" } }); });
  check(() => assert(code(result.location) === "msg=budget_copied" && readsOf(log, "2027-01") === 1, `${result.decoded} 그 달 읽기 ${readsOf(log, "2027-01")}`), "3 저장소가 줄을 다른 차례로 돌려줘도 저장된 것으로 보고 다시 읽지 않는다");
});
await scene("3 저장된 줄이 보낸 것과 다름", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { result } = await watch(() => press(fx), (r) => { if (!isInsert(r)) return null; seedPlan(fx, "2027-01", PLAN.slice(1)); return new Response(JSON.stringify(PLAN.slice(1).map(([category, amount]) => ({ category, amount }))), { status: 201, headers: { "content-type": "application/json" } }); });
  check(() => assert(code(result.location) === "err=budget_copy_unknown", result.decoded), "3 저장된 줄이 보낸 것과 다르면 복사했다고 하지 않는다");
});
await scene("3 답을 잃은 사이 다른 예산", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { result } = await watch(() => press(fx), (r) => { if (!isInsert(r)) return null; seedPlan(fx, "2027-01", [["식비", 1]]); return failure(503, "lost"); });
  check(() => assert(code(result.location) === "err=budget_copy_unknown" && planOf(fx, "2027-01") === "식비=1", `${result.decoded} ${planOf(fx, "2027-01")}`), "3 답을 잃은 뒤 그 달에 다른 예산이 보이면 복사했다고 하지 않는다");
});
await scene("3 겹친 줄이 그새 사라짐", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { result } = await watch(() => press(fx), (r) => (isInsert(r) ? failure(409, JSON.stringify({ code: "23505", message: "duplicate key value violates unique constraint" })) : null));
  check(() => assert(code(result.location) === "err=budget_copy_failed" && planOf(fx, "2027-01") === "", `${result.decoded} ${planOf(fx, "2027-01")}`), "3 겹쳐서 거절됐는데 다시 읽으니 빈 달이면 ‘이미 있어요’ 가 아니라 넣지 못했다고 한다");
});
// 잠금 시한(90초)이 지난 뒤에는 지우지도 넣지도 않는다.
for (const [label, rows, when, kept] of [
  ["치우기 앞", [["식비", 0]], (r) => r.method === "GET" && r.table === "accountbook_budgets" && r.url.searchParams.get("month") === "eq.2026-12", "식비=0"],
  ["넣기 앞", [["식비", 0]], (r) => r.method === "DELETE" && r.table === "accountbook_budgets", ""],
  ["빈 달에 넣기 앞", [], (r) => r.method === "GET" && r.table === "accountbook_budgets" && r.url.searchParams.get("month") === "eq.2026-12", ""],
]) await scene(`3 잠금 시한 ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  seedPlan(fx, "2027-01", rows);
  const now = Date.now;
  const { result, log } = await watch(() => press(fx), (r) => { if (when(r)) Date.now = () => now() + 95_000; return null; }).finally(() => { Date.now = now; });
  check(() => assert(code(result.location) === "err=budget_copy_failed" && planOf(fx, "2027-01") === kept && !log.some(isInsert), `${result.decoded} ${planOf(fx, "2027-01") || "빈 달"} 넣기 ${log.filter(isInsert).length}`), `3 잠금 시한이 지나면(${label}) 더 쓰지 않고 넣지 못했다고 한다`);
});
await scene("3 답도 잃고 다시 읽지도 못함", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  let sent = false;
  const { result } = await watch(() => press(fx), async (r) => {
    if (isInsert(r)) { sent = true; await r.forward(); return failure(503, "lost"); }
    return sent && r.method === "GET" && r.table === "accountbook_budgets" ? failure(400, "read") : null;
  });
  check(() => assert(code(result.location) === "err=budget_copy_unknown" && planOf(fx, "2027-01") === FULL, `${result.decoded}`), "3 답도 잃고 다시 읽지도 못하면 모른다고 말한다(넣지 못했다고 하지 않는다)");
  const seen = await page(fx, here(result.location));
  check(() => assert(flashOf(seen.html) === "복사했는지 확인하지 못했어요. 이 화면을 새로 열어 1월 예산이 들어갔는지 확인해 주세요.", flashOf(seen.html)), "3 그때의 결과 글");
});
await scene("3 거절된 뒤 다시 읽지 못함", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  let sent = false;
  const { result } = await watch(() => press(fx), (r) => {
    if (isInsert(r)) { sent = true; fx.db.accountbook_budgets.push({ id: "between", household_id: HH, month: "2027-01", category: "식비", amount: 1, created_at: "2026-12-22T00:00:00.000Z" }); return null; }
    return sent && r.method === "GET" && r.table === "accountbook_budgets" ? failure(400, "read") : null;
  });
  check(() => assert(code(result.location) === "err=budget_copy_failed" && planOf(fx, "2027-01") === "식비=1", `${result.decoded} ${planOf(fx, "2027-01")}`), "3 겹쳐서 거절된 뒤 다시 읽지 못하면 ‘넣은 것은 없어요’ 다(틈에 들어온 값은 그대로)");
});
await scene("3 동시에 두 번", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { result, log } = await watch(() => Promise.all([press(fx), press(fx)]));
  const codes = result.map((one) => code(one.location));
  check(() => assert(planOf(fx, "2027-01") === FULL && codes.includes("msg=budget_copied") && codes.every((one) => ["msg=budget_copied", "err=budget_copy_busy"].includes(one)), `${codes} ${planOf(fx, "2027-01")}`), "3 동시에 두 번 눌러도 한 번만 들어가고 둘 다 맞는 답이다");
  check(() => assert(log.filter(isInsert).length === 1 && locks(fx) === 0, `넣기 ${log.filter(isInsert).length}·잠금 ${locks(fx)}`), "3 동시에 두 번: 넣기는 한 번이고 잠금이 남지 않는다");
});
await scene("3 다른 저장이 잠금을 쥐고 있다", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  let asked = 0;
  const { result } = await watch(() => press(fx), (r) => { if (r.table !== "rpc/accountbook_claim_operation" || !/budget-plan:house-home:2027-01/.test(String(r.init?.body || ""))) return null; asked += 1; return new Response("false", { status: 200, headers: { "content-type": "application/json" } }); });
  check(() => assert(asked >= 1, "그 달 계획 잠금을 묻지 않았다"), "3 그 달 계획의 잠금을 먼저 잡는다");
  check(() => assert(code(result.location) === "err=budget_copy_busy" && planOf(fx, "2027-01") === "" && ops("my_budget_copy_failed").length === 0, `${result.decoded} ${planOf(fx, "2027-01")}`), "3 다른 예산 저장이 진행 중이면 넣지 않고 그렇게 말한다");
});
// 누가·어디에.
for (const [label, setup, input, options, expected] of [
  ["구성원", (fx) => setRole(fx, "member"), {}, {}, "err=write_not_allowed"],
  ["조회 전용", (fx) => setRole(fx, "viewer"), {}, {}, "err=write_not_allowed"],
  ["승인 대기", (fx) => setRole(fx, "pending"), {}, {}, "/my?err=no_household"],
  ["내보낸 사람", (fx) => { fx.db.household_members = fx.db.household_members.filter((row) => !(row.household_id === HH && row.user_id === "user-bin")); }, {}, {}, "/my?err=no_household"],
  ["없는 가계부 번호", null, { household_id: "house-none" }, {}, "/my?err=no_household"],
  ["가계부 번호 없음", null, { household_id: "" }, {}, "err=invalid_month"],
  ["달 꼴이 틀림", null, { month: "2027-13" }, {}, "err=invalid_month"],
  ["달이 비었음", null, { month: "" }, {}, "err=invalid_month"],
  ["로그인하지 않음", null, {}, { cookie: "" }, "/my"],
]) await scene(`3 ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  if (setup) setup(fx);
  const before = JSON.stringify(fx.db.accountbook_budgets);
  const result = await press(fx, "2027-01", input, options);
  check(() => assert(result.status === 303 && (expected.startsWith("/") ? here(result.location) === expected : code(result.location) === expected) && JSON.stringify(fx.db.accountbook_budgets) === before, `${result.status} ${result.decoded}`), `3 ${label}: 아무 예산도 바뀌지 않는다`);
});
await scene("3 관리자 구성원", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  setRole(fx, "admin", "user-wifi");
  const result = await press(fx, "2027-01", {}, { cookie: await fx.cookieFor("user-wifi") });
  check(() => assert(code(result.location) === "msg=budget_copied" && planOf(fx, "2027-01") === FULL, result.decoded), "3 관리자 구성원도 복사할 수 있다");
});
await scene("3 다른 사이트의 폼·GET", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const send = (method, headers) => app.fetch(new Request(`${BASE}${COPY}${method === "GET" ? `?household_id=${HH}&month=2027-01` : ""}`, { method, headers: { cookie: fx.cookie, accept: "text/html", ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...headers }, ...(method === "POST" ? { body: `household_id=${HH}&month=2027-01` } : {}) }), fx.env, ctx);
  const foreign = await send("POST", { origin: "https://other.example", "sec-fetch-site": "cross-site" });
  check(() => assert(foreign.status >= 400 && planOf(fx, "2027-01") === "", `${foreign.status} ${planOf(fx, "2027-01")}`), "3 다른 사이트가 보낸 폼은 거절한다");
  const opened = await send("GET", {});
  check(() => assert(opened.status === 404 && planOf(fx, "2027-01") === "", `${opened.status} ${planOf(fx, "2027-01")}`), "3 주소를 여는 것만으로는 아무것도 넣지 않는다(없는 화면이다)");
});

// ── 4. 결과 글 ─────────────────────────────────────────────────────────────────────────────
await withClock(DAY, async () => {
  for (const [name, month, expected] of [
    ["budget_copied", "2027-01", "12월 예산을 1월에 복사했어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
    ["budget_copied", "2026-12", "11월 예산을 12월에 복사했어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
    ["budget_copy_configured", "2027-01", "1월 예산이 이미 있어 복사하지 않았어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
    ["budget_copy_empty", "2027-01", "12월에 복사할 예산이 없어요. 1월 예산은 그대로예요."],
    ["budget_copy_unknown", "2027-02", "복사했는지 확인하지 못했어요. 이 화면을 새로 열어 2월 예산이 들어갔는지 확인해 주세요."],
    ["budget_copy_busy", "2027-01", "다른 예산 저장이 진행 중이라 이 요청은 복사하지 않았어요. 두 번 눌렀다면 첫 번째가 복사했을 수 있으니, 잠시 뒤 이 화면을 새로 열어 확인해 주세요."],
    ["budget_copy_failed", "2027-01", "예산을 복사하지 못했어요. 1월에 넣은 것은 없으니 잠시 뒤 다시 눌러 주세요."],
    ["budget_copied", "엉뚱한 달", "11월 예산을 12월에 복사했어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
    ["budget_copy_other", "2027-01", ""],
  ]) check(() => assert(strip(budgetPlanMessage(name, { month })) === expected, strip(budgetPlanMessage(name, { month }))), `4 결과 글 ${name}(${month})`);
  check(() => assert(strip(budgetPlanMessage("budget_month_invalid")).startsWith("월 형식이 올바르지 않아") && budgetPlanMessage("고정항목 3건 기록") === "고정항목 3건 기록", "달라졌다"), "4 예전 결과 글은 그대로다");
  const counted = budgetCopyRowsV229182([{ category: "식비", amount: "500000.4" }, { category: "간식", amount: 0.4 }, { category: "교통", amount: 0 }, { category: "", amount: 5 }, { category: "보험", amount: -3 }, { category: "통신", amount: "글자" }, null]);
  check(() => assert(JSON.stringify(counted) === JSON.stringify([{ category: "식비", amount: 500000.4 }, { category: "간식", amount: 0.4 }]), show(counted)), "4 0원보다 큰 줄만, 적힌 금액 그대로 센다(반올림하지 않는다)");
});

// ── 5. DB 호출 수 ───────────────────────────────────────────────────────────────────────────
await scene("5 화면 호출 수", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const open = async (path) => (await watch(() => page(fx, path))).log.length;
  await open(budgetsAt("2026-12"));
  const configured = await open(budgetsAt("2026-12")), empty = await open(budgetsAt("2027-01")), past = await open(budgetsAt("2026-11"));
  check(() => assert(configured === past && configured <= 9 && empty === past + 1, `예산 있는 달 ${configured}·빈 달 ${empty}·지난 빈 달 ${past}`), "5 예산 화면: 예산 있는 달·지난 달의 호출 수는 그대로고, 빈 달에서만 하나 는다");
});

// ── 6. 카카오톡 [지난달 예산 복사] ──────────────────────────────────────────────────────────────
const NAMES = (count) => Array.from({ length: count }, (_, index) => [`분류${String(index + 1).padStart(3, "0")}`, 10000 + index]);
async function kakaoCopy(rows, { room = false, hook = null, current = [], again = false, pressOn = "" } = {}) {
  let out = null;
  await scene(`6 카톡 ${room ? "단톡방" : "1:1"} 분류 ${rows.length}`, async (fx) => {
    fx.env.KAKAO_SKILL_SECRET = "validate-v229181-save-guard-secret";
    await say(fx, "생수 910원", { room });
    const home = String(fx.db.transactions[fx.db.transactions.length - 1].household_id);
    seedPlan(fx, "2026-11", rows, home); seedPlan(fx, "2026-12", current, home);
    const opened = await say(fx, "예산설정", { room });
    const copied = await say(fx, "지난달 예산 복사", { room, hook: hook ? (request) => hook({ ...request, table: request.url.pathname.replace("/rest/v1/", "") }, fx, home) : null });
    out = { ...copied, opened, plan: planOf(fx, "2026-12", home), previous: planOf(fx, "2026-11", home), locks: locks(fx), ops: ops("kakao_budget_copy_failed").length };
    if (pressOn) out.pressed = await withClock(pressOn, () => say(fx, copied.buttons[0]?.say || "단추 없음", { room })); // 답의 첫 단추를 그날 누른다
    if (again) { await say(fx, "예산설정", { room }); out.again = await say(fx, "지난달 예산 복사", { room }); out.planAgain = planOf(fx, "2026-12", home); }
  });
  return out || { text: "", plan: "", buttons: [], writes: [] };
}
const MIXED = [["식비", 500000], ["교통", 150000], ["통신", 80000], ["__total", 2000000], ["__income:급여", 3000000], ["__income:부수입", 200000], ["보험", 0]];
const kept = (rows) => text(rows.filter(([, amount]) => amount > 0));
// 단추 이름과, 이름과 다르면 누를 때 보내는 말·여는 주소까지 적는다(이름만 견주면 보내는 말이 바뀌어도 모른다).
const labels = (out) => [...(out.data?.template?.outputs || []).flatMap((item) => item.textCard?.buttons || item.basicCard?.buttons || []), ...(out.data?.template?.quickReplies || [])]
  .map(({ label, messageText = "", webLinkUrl = "" }) => (webLinkUrl ? `${label}→${webLinkUrl.replace(BASE, "")}` : messageText === label ? label : `${label}→${messageText}`)).join("·");
const CONFIGURED = "2026-12 예산이 이미 있어 지난달 예산을 복사하지 않았어요. 바꾸려면 웹의 예산 화면에서 고쳐 주세요.", ROOT = "전체 월 예산·카테고리별 예산·지난달 예산 복사·남은예산·취소";
const calls = [];
for (const room of [false, true]) {
  const where = room ? "단톡방" : "1:1";
  const mixed = await kakaoCopy(MIXED, { room, again: true });
  check(() => assert(mixed.text === "✅ 2026-11 예산 6개를 2026-12로 복사했어요.\n분류별 예산 3개 · 전체 예산 · 수입 목표 2개" && labels(mixed) === "남은예산·예산설정" && mixed.plan === kept(MIXED), `${show(mixed.text)} ${labels(mixed)} ${mixed.plan}`), `6 ${where}: 앞 달 예산을 모두 넣고 무엇을 몇 개 넣었는지 말한다(글자·단추까지 앞 판 그대로)`);
  check(() => assert(mixed.again.text === CONFIGURED && labels(mixed.again) === ROOT && mixed.planAgain === kept(MIXED), `${show(mixed.again?.text)} ${labels(mixed.again)}`), `6 ${where}: 이미 있으면 덮지 않는다(글자·단추까지 앞 판 그대로)`);
  const blind = await kakaoCopy(MIXED, { room, current: [["식비", 1]], hook: (request) => (request.method === "GET" && request.table === "accountbook_budgets" && request.url.searchParams.get("month") === "eq.2026-11" ? failure(400, "read") : null) });
  check(() => assert(blind.text === CONFIGURED && blind.plan === "식비=1" && blind.ops === 0, `${show(blind.text)} ${blind.plan}`), `6 ${where}: 이미 있는 달이면 지난달을 못 읽었어도 ‘이미 있어요’ 다(앞 판 그대로)`);
  const none = await kakaoCopy([["식비", 0]], { room });
  check(() => assert(none.text === "2026-11에 복사할 예산이 없어요." && labels(none) === "남은예산·예산설정" && none.plan === "" && !none.writes.includes("POST accountbook_budgets"), `${show(none.text)} ${labels(none)}`), `6 ${where}: 지난달에 복사할 예산이 없으면 아무것도 쓰지 않는다(글자·단추까지 앞 판 그대로)`);
  for (const count of [40, 100]) {
    const many = await kakaoCopy(NAMES(count), { room });
    calls.push(many.calls);
    check(() => assert(many.text.startsWith(`✅ 2026-11 예산 ${count}개를 2026-12로 복사했어요.`) && many.plan === text(NAMES(count)), `${show(many.text)} ${many.plan.split(",").length}줄`), `6 ${where}: 분류 ${count}개도 모두 들어간다(예전에는 요청 하나의 DB 한도에 걸려 39개에서 끊겼다)`);
    check(() => assert(many.writes.filter((item) => item === "POST accountbook_budgets").length === 1 && many.calls <= 16, `DB ${many.calls}·${show(many.writes)}`), `6 ${where}: 분류 ${count}개도 한 번에 넣고 DB 호출은 16 이하다`);
  }
}
check(() => assert(Math.max(...calls) - Math.min(...calls) <= 1, show(calls)), "6 DB 호출 수는 분류 수와 상관없다");
const failing = (status, deliver) => async (request) => { if (!isInsert(request)) return null; if (deliver) await request.forward(); return failure(status, "simulated"); };
{
  const refused = await kakaoCopy(NAMES(12), { hook: failing(400, false), again: true });
  check(() => assert(refused.text === "지금 예산을 확인하지 못해 복사하지 않았어요. 잠시 뒤 다시 시도해 주세요." && labels(refused) === ROOT && refused.plan === "" && refused.ops === 1 && refused.locks === 0, `${show(refused.text)} ${refused.plan}`), "6 저장소가 거절하면 한 줄도 남기지 않고 복사하지 않았다고 말한다");
  check(() => assert(refused.again.text.startsWith("✅ 2026-11 예산 12개를") && refused.planAgain === text(NAMES(12)), `${show(refused.again?.text)}`), "6 그 뒤 다시 누르면 모두 들어간다(예전에는 일부만 남아 ‘이미 있어요’ 였다)");
  const lost = await kakaoCopy(NAMES(12), { hook: failing(503, true) });
  check(() => assert(lost.text.startsWith("✅ 2026-11 예산 12개를") && lost.plan === text(NAMES(12)), show(lost.text)), "6 답만 잃고 실제로 들어갔으면 복사했다고 말한다");
  for (const room of [false, true]) for (const [day, when] of [[DAY, "그 달에"], ["2027-01-01", "해가 바뀐 뒤"]]) {
    const unknown = await kakaoCopy(NAMES(12), { room, hook: failing(503, false), pressOn: day }), seen = unknown.pressed;
    check(() => assert(/^💰 2026-12 예산 현황\n/.test(seen.text) && !seen.writes.includes("POST accountbook_budgets"), `${show(seen.text)} ${show(seen.writes)}`), `6 ${room ? "단톡방" : "1:1"}: 들어갔는지 모를 때의 단추를 ${when} 누르면 복사하던 달의 예산이 보인다(열려 있던 예산 단계가 가로막지 않는다)`);
  }
  const unknown = await kakaoCopy(NAMES(12), { hook: failing(503, false) });
  check(() => assert(unknown.text === "2026-12 예산을 복사했는지 확인하지 못했어요. ‘12월 남은예산’으로 확인해 주세요." && labels(unknown) === "12월 남은예산" && unknown.plan === "" && unknown.ops === 1, `${show(unknown.text)} ${labels(unknown)}`), "6 들어갔는지 모르면 그렇게 말하고 그 달의 [남은예산] 을 준다");
  const between = await kakaoCopy(NAMES(12), { hook: (request, fx, home) => { if (isInsert(request)) fx.db.accountbook_budgets.push({ id: "between", household_id: home, month: "2026-12", category: "분류003", amount: 7, created_at: "2026-12-22T00:00:00.000Z" }); return null; } });
  check(() => assert(/^2026-12 예산이 이미 있어/.test(between.text) && between.plan === "분류003=7", `${show(between.text)} ${between.plan}`), "6 틈에 다른 분이 정한 예산은 지우거나 덮지 않는다");
  const unread = await kakaoCopy(NAMES(3), { hook: (request) => (request.method === "GET" && request.table === "accountbook_budgets" && request.url.searchParams.get("month") === "eq.2026-12" ? failure(400, "read") : null) });
  check(() => assert(unread.text.startsWith("지금 예산을 확인하지 못해 복사하지 않았어요.") && unread.plan === "" && !unread.writes.includes("POST accountbook_budgets"), show(unread.text)), "6 이번 달 예산을 읽지 못하면 복사하지 않는다");
}

// 달을 적은 ‘N월 남은예산’ 은 맨 ‘남은예산’ 처럼 열린 단계를 끊고 그 달을 보인다 — 그 말이 금액·이름·가계부 이름으로 받아들여지지 않는다.
for (const [where, room] of WAYS) for (const [steps, month] of [
  [["예산설정", "12월 남은예산"], "2026-12"], [["예산설정", "전체 월 예산", "11월 남은 예산"], "2026-11"], [["이름설정", "9월 남은예산"], "2026-09"], [["새 가계부 만들기", "개인용", "12월 남은예산"], "2026-12"],
]) {
  const out = await run(steps, { room });
  check(() => assert(out.bubbles[0].startsWith(`💰 ${month} 예산 현황`) && !out.aliases.length && !out.households && out.untouched, `${show(out.bubbles)} ${show(out.aliases)}`), `7 ${where} ‘${steps.join(" → ")}’: 그 달의 예산을 보인다`);
}
for (const [where, room] of WAYS) {
  const out = await run(["예산설정", "13월 남은예산"], { room });
  check(() => assert(out.bubbles[0] === "아래 버튼 중 하나를 눌러 주세요." && show(out.flows) === show(["budget_setup/root"]), `${show(out.bubbles)} ${show(out.flows)}`), `7 ${where}: 없는 달(13월)은 예전처럼 그 단계의 답이다`);
}

finish();
