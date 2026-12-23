// V22.9.183 매달 같은 예산 — 웹 예산 화면의 카드(켜기·바꾸기·끄기·지금 넣기)와 그 저장. 예약 실행의 넣기는 validate-v229183-monthly-fill.mjs.
//  · 켜 두면 그 달 예산 한 벌을 저장해 두고, 달이 바뀌기 3일 전부터 비어 있는 다음 달에만 보통 예산 줄로 넣는다. 사람이 정한 예산은 어느 길에서도 덮지 않는다.
//  · 그 달 예산을 고쳐도 매달 값은 그대로다(단추로만 바꾼다). 끄면 새로 넣지 않을 뿐 들어 있는 예산은 그대로다.
//  · 저장은 설정 두 줄(매달 값·다음에 넣는 날)이고, 켤 때 한 요청으로 함께 쓰고 끌 때 한 요청으로 함께 지운다. 화면을 여는 DB 호출 수는 그대로다.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-24 12:00 KST. 바탕 코드(V22.9.182)에는 카드·저장 주소가 없다.
import { app, BASE, ctx, failure, formFields, intercept, page, post, putSetting, settingValue } from "./lib-audit-v22934.mjs";
import { suite } from "./lib-save-guard-v229181.mjs";
import {
  budgetsAt, cardOf, clock, code, copyCardOf, dueKey, flashOf, follow, here, heroOf, HH, isDueMove, isInsert, isMonthRead, isPlanRead, isPlanWrite, locks, lost, open, ops, PLAN, planKey, planOf, planText,
  press, refused, savedDue, savedRows, sceneWith, seedPlan, setRole, strip, text, TRIP, turnOn, watch,
} from "./lib-monthly-budget-v229183.mjs";
import { budgetPlanMessage } from "../src/modules/domain/budgets.js";
import * as monthly from "../src/modules/my/monthly-budget-v229183.js";

const { check, assert, show, fail, finish } = suite("V22.9.183 매달 같은 예산(웹 카드·켜기·바꾸기·끄기·지금 넣기·분류 지우기·호출 수) 검사 통과");
const scene = sceneWith(fail, "2026-12-24 12:00");
const same = (actual, expected, name) => check(() => assert(show(actual) === show(expected), `실제 ${show(actual)} · 기대 ${show(expected)}`), name);
const FULL = text(PLAN);
const SUM = "지출 910,000원 — 식비 500,000원 · 교통 150,000원 · 보험 120,000원 · 그 밖 2개 예상 수입 3,200,000원";
const ADDRESSES = ["save", "off", "fill"];

// ── 1. 날짜·저장된 값·다름의 셈 ──────────────────────────────────────────────────────────────────
for (const [month, date] of [["2026-12", "2026-11-28"], ["2027-01", "2026-12-29"], ["2027-02", "2027-01-29"], ["2027-03", "2027-02-26"], ["2027-05", "2027-04-28"], ["2027-10", "2027-09-28"], ["2028-03", "2028-02-27"]]) same(monthly.monthlyBudgetFillDateV229183(month), date, `1 ${month} 예산을 넣기 시작하는 날`);
check(() => {
  // 2년치 하루하루: 넣기 시작하는 날부터 그 달을 넣고, 그 전날까지는 앞 달이다.
  let day = "2026-12-01", wrong = [];
  for (let i = 0; i < 760; i += 1) {
    const target = monthly.monthlyBudgetTargetMonthV229183(day), start = monthly.monthlyBudgetFillDateV229183(target);
    const next = `${Number(target.slice(5)) === 12 ? Number(target.slice(0, 4)) + 1 : target.slice(0, 4)}-${String((Number(target.slice(5)) % 12) + 1).padStart(2, "0")}`;
    if (!(start <= day && day < monthly.monthlyBudgetFillDateV229183(next))) wrong.push(`${day}→${target}`);
    day = new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  }
  assert(!wrong.length && day > "2028-12-29", wrong.slice(0, 5).join(" "));
}, "1 2년 동안 어느 날이든 넣는 달이 그 달의 시작일과 맞는다(윤년 포함)");
for (const [label, value] of [["JSON 아님", "{"], ["판이 다름", JSON.stringify({ version: 2, rows: [["식비", 1]] })], ["줄 목록이 없음", JSON.stringify({ version: 1 })], ["줄 꼴이 다름", JSON.stringify({ version: 1, rows: [{ category: "식비", amount: 1 }] })],
  ["빈 이름", planText([["  ", 1]])], ["이름이 글자가 아님", planText([[7, 1]])], ["저장소가 담지 못하는 NUL 글자", planText([["가\u0000나", 1]])], ["짝 없는 유니코드 앞 반쪽", planText([["가\ud83d", 1]])], ["짝 없는 유니코드 뒤 반쪽", planText([["\udc36가", 1]])], ["0원", planText([["식비", 0]])], ["음수", planText([["식비", -5]])], ["소수", planText([["식비", 0.5]])], ["글자 금액", planText([["식비", "500"]])], ["20억 초과", planText([["식비", 2000000001]])],
  ["같은 이름 두 줄", planText([["식비", 1], ["식비", 2]])], ["101줄", planText(Array.from({ length: 101 }, (_, i) => [`분류${i}`, 1]))]]) same(monthly.parseMonthlyBudgetV229183(value), { broken: true, from: "", rows: [] }, `1 저장된 값(${label})은 쓰지 않는다`);
same([undefined, null, ""].map((value) => monthly.parseMonthlyBudgetV229183(value)), [null, null, null], "1 저장된 값이 없으면 없는 것이다");
same(monthly.parseMonthlyBudgetV229183(planText([["식비", 2000000000], ["__income:급여", 1], ["🐶 간식", 2]])), { broken: false, from: "2026-12", rows: [{ category: "식비", amount: 2000000000 }, { category: "__income:급여", amount: 1 }, { category: "🐶 간식", amount: 2 }] }, "1 저장된 값을 그대로 푼다(그림 글자가 든 이름도)");
check(() => assert(monthly.parseMonthlyBudgetV229183(planText(Array.from({ length: 100 }, (_, i) => [`분류${i}`, 1]))).rows.length === 100, "100줄을 못 읽는다"), "1 100줄까지 푼다");
for (const [due, now, month, when] of [
  ["2026-12-29", "2026-12-24 12:00", "2027-01", "12월 29일 아침"], ["2026-12-29", "2026-12-28 09:29", "2027-01", "12월 29일 아침"], ["2026-12-29", "2026-12-28 09:30", "2027-01", "내일 아침"],
  ["2026-12-29", "2026-12-29 00:05", "2027-01", "오늘 아침"], ["2026-12-29", "2026-12-29 09:09", "2027-01", "오늘 아침"], ["2026-12-29", "2026-12-29 09:10", "2027-01", "오늘이나 내일 아침"], ["2026-12-29", "2026-12-29 09:29", "2027-01", "오늘이나 내일 아침"], ["2026-12-29", "2026-12-29 09:30", "2027-01", "내일 아침"],
  ["2026-11-28", "2026-12-20 09:19", "2026-12", "오늘이나 내일 아침"], ["2026-11-28", "2026-12-28 09:09", "2026-12", "오늘 아침"], ["2026-11-28", "2026-12-28 09:19", "2026-12", "오늘 아침"], ["2026-11-28", "2026-12-28 09:30", "2027-01", "내일 아침"],
  ["2026-12-29", "2027-01-05 12:00", "2027-01", "내일 아침"], ["2026-12-29", "2027-01-28 12:00", "2027-02", "내일 아침"], ["2027-02-26", "2027-01-29 12:00", "2027-03", "2월 26일 아침"],
]) await clock(now, () => same(monthly.monthlyBudgetCardV229183({ state: { on: true, rows: [{ category: "식비", amount: 1 }], due }, budgets: [{ category: "식비", amount: 1 }], month: "2026-11" }).next, { month, when }, `1 다음에 넣는 때: 날 ${due}, 지금 ${now}`));
same(monthly.monthlyBudgetCardV229183({ state: { on: true, due: "2026-12-29", rows: [{ category: "식비", amount: 10 }, { category: "교통", amount: 5 }, { category: "__total", amount: 100 }] }, month: "2026-12", budgets: [{ category: "식비", amount: 12 }, { category: "여행", amount: 40 }, { category: "__total", amount: 100 }, { category: "__income:급여", amount: 3 }, { category: "__income", amount: 1 }, { category: "간식", amount: 0 }] }).diff,
  [{ name: "여행", from: 0, to: 40 }, { name: "교통", from: 5, to: 0 }, { name: "예상 수입 급여", from: 0, to: 3 }, { name: "식비", from: 10, to: 12 }, { name: "월 수입 기준", from: 0, to: 1 }], "1 다른 줄: 차이가 큰 것부터, 없던 줄·빠진 줄도, 같은 줄은 빼고");

// ── 2. 카드가 보이는 때와 글 ─────────────────────────────────────────────────────────────────────
const OFF = `매달 같은 예산 켜 두면 12월 예산이 다음 달부터 저절로 들어가요. 지출 910,000원 · 예상 수입 3,200,000원 12월 예산을 매달 쓰기 달이 바뀌기 3일 전부터, 예산이 비어 있는 다음 달에만 넣어요.`;
const ON = (month, when) => `매달 같은 예산 켜짐 ${SUM} ${month}월 예산이 비어 있으면 ${when}에 넣어요. 끄기`;
const EMPTY = (month, line) => `매달 같은 예산 켜짐 ${month}월 예산이 아직 없어요. ${line} ${SUM} ${month}월에 지금 넣기 끄기 지금 넣은 뒤 ${month}월 금액만 따로 고쳐도 돼요.`;
const VIEWS = [
  ["꺼짐·이번 달에 예산", { plans: { "2026-12": PLAN } }, "2026-12", OFF],
  ["꺼짐·이번 달이 비었다", {}, "2026-12", ""],
  ["꺼짐·다음 달이 비었다 — 앞 달 복사 카드의 자리다", { plans: { "2026-12": PLAN } }, "2027-01", "", "12월 예산 복사"],
  ["꺼짐·0원 줄만 있는 달", { plans: { "2026-12": [["식비", 0]] } }, "2026-12", ""],
  ["꺼짐·전체 예산 한 줄만", { plans: { "2026-12": [["__total", 1500000]] } }, "2026-12", "매달 같은 예산 켜 두면 12월 예산이 다음 달부터 저절로 들어가요. 전체 예산 1,500,000원 한 줄 12월 예산을 매달 쓰기 달이 바뀌기 3일 전부터, 예산이 비어 있는 다음 달에만 넣어요."],
  ["꺼짐·예상 수입만", { plans: { "2026-12": [["__income:급여", 3000000]] } }, "2026-12", "매달 같은 예산 켜 두면 12월 예산이 다음 달부터 저절로 들어가요. 예상 수입 3,000,000원 12월 예산을 매달 쓰기 달이 바뀌기 3일 전부터, 예산이 비어 있는 다음 달에만 넣어요."],
  ["켜짐·이번 달 예산이 같다", { plans: { "2026-12": PLAN }, on: PLAN }, "2026-12", ON(1, "12월 29일 아침")],
  ["켜짐·줄 차례만 다르고 0원 줄이 더 있다", { plans: { "2026-12": [["기타지출", 0], ...PLAN].reverse() }, on: PLAN }, "2026-12", ON(1, "12월 29일 아침")],
  ["켜짐·다음 달이 비었다", { plans: { "2026-12": PLAN }, on: PLAN }, "2027-01", EMPTY(1, "12월 29일 아침에 저절로 들어가요.")],
  ["켜짐·두 달 뒤가 비었다", { plans: { "2026-12": PLAN }, on: PLAN }, "2027-02", EMPTY(2, "1월 29일 아침에 저절로 들어가요.")],
  ["켜짐·0원 줄만 있는 다음 달", { plans: { "2027-01": [["식비", 0]] }, on: PLAN }, "2027-01", EMPTY(1, "12월 29일 아침에 저절로 들어가요.")],
  ["켜짐·다음 달에 이미 예산(두 달 뒤를 말한다)", { plans: { "2027-01": PLAN }, on: PLAN }, "2027-01", ON(2, "1월 29일 아침")],
  ["켜짐·세 달 뒤에만 예산이 있다(정말 다음에 넣는 달을 말한다)", { plans: { "2027-03": PLAN }, on: PLAN }, "2027-03", ON(1, "12월 29일 아침")],
  ["켜짐·이번 달이 비었고 다음 달 차례다", { on: PLAN }, "2026-12", EMPTY(12, "다음에 저절로 넣는 달은 1월이에요.")],
  ["켜짐·넣은 뒤 비운 1월", { on: PLAN, due: "2027-01-29" }, "2027-01", EMPTY(1, "다음에 저절로 넣는 달은 2월이에요.")],
  ["켜짐·금액 하나가 다르다", { plans: { "2026-12": [["식비", 700000], ...PLAN.slice(1)] }, on: PLAN }, "2026-12", `매달 같은 예산 켜짐 ${SUM} 12월 예산과 달라요 — 식비 500,000원 → 700,000원 12월 예산으로 바꾸기 끄기 그대로 두면 12월만 다르게 쓰고, 다음에 넣는 달에는 위 금액이 들어가요.`],
  ["켜짐·여럿이 다르다", { plans: { "2026-12": [["식비", 700000], ["통신", 90000], ["여행", 300000], ["보험", 120000], ["__income:급여", 3100000]] }, on: PLAN }, "2026-12", `매달 같은 예산 켜짐 ${SUM} 12월 예산과 달라요 — 여행 없음 → 300,000원 · 식비 500,000원 → 700,000원 · 예상 수입 부수입 200,000원 → 없음 · 그 밖 4개 12월 예산으로 바꾸기 끄기 그대로 두면 12월만 다르게 쓰고, 다음에 넣는 달에는 위 금액이 들어가요.`],
  ["켜짐·전체 예산 한 줄이 다르다", { plans: { "2026-12": [["__total", 1600000]] }, on: [["__total", 1500000]] }, "2026-12", "매달 같은 예산 켜짐 전체 예산 1,500,000원 한 줄 12월 예산과 달라요 — 전체 예산 1,500,000원 → 1,600,000원 12월 예산으로 바꾸기 끄기 그대로 두면 12월만 다르게 쓰고, 다음에 넣는 달에는 위 금액이 들어가요."],
  ["지난 달 화면", { plans: { "2026-11": PLAN }, on: PLAN }, "2026-11", ""],
  ["매달 값만 있고 넣는 날의 줄이 없다 — 꺼짐", { plans: { "2026-12": PLAN }, on: PLAN, due: null }, "2026-12", OFF],
  ["넣는 날이 빈 글자다 — 꺼짐", { plans: { "2026-12": PLAN }, on: PLAN, due: "" }, "2026-12", OFF],
  ["넣는 날이 달력에 없는 날이다 — 꺼짐", { plans: { "2026-12": PLAN }, on: PLAN, due: "2026-02-30" }, "2026-12", OFF],
  ["줄 없는 매달 값 — 꺼짐", { plans: { "2026-12": PLAN }, on: [] }, "2026-12", OFF],
  ["깨진 매달 값 — 꺼짐", { plans: { "2026-12": PLAN }, raw: "{깨짐" }, "2026-12", OFF],
  ["다른 가계부의 매달 값", { plans: { "2026-12": PLAN }, trip: PLAN }, "2026-12", OFF],
];
for (const [label, { plans = {}, on = null, due = "2026-12-29", raw = null, trip = null }, view, expected, copied = ""] of VIEWS) await scene(`2 ${label}`, async (fx) => {
  for (const [month, rows] of Object.entries(plans)) seedPlan(fx, month, rows);
  if (on) turnOn(fx, on, due);
  if (raw) { putSetting(fx, planKey(), raw); putSetting(fx, dueKey(), due); }
  if (trip) turnOn(fx, trip, due, TRIP);
  const html = await open(fx, view);
  check(() => assert(strip(cardOf(html)) === expected, strip(cardOf(html)) || "카드 없음"), `2 ${label}`);
  check(() => assert(strip(copyCardOf(html)).startsWith(copied) && !!copyCardOf(html) === !!copied, strip(copyCardOf(html)) || "복사 카드 없음"), `2 ${label}: 앞 달 복사 카드는 ${copied ? "그대로 있다" : "없다"}`);
});
for (const [label, role, options] of [["관리자 구성원", "admin", ON(1, "12월 29일 아침")], ["구성원", "member", ""], ["조회 전용", "viewer", ""]]) await scene(`2 ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx); setRole(fx, role);
  const { result, log } = await watch(() => open(fx, "2026-12"));
  check(() => assert(strip(cardOf(result)) === options && !log.some((r) => r.query.includes("monthly-budget")) === !options, `${strip(cardOf(result)) || "카드 없음"}`), `2 ${label}: ${options ? "카드가 있다" : "카드가 없고 매달 값을 읽지도 않는다"}`);
});
await scene("2 관리자 로그인", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx);
  fx.env.ADMIN_PASSWORD = "v183-admin-2026"; fx.env.ADMIN_SESSION_SECRET = "v183-admin-session-secret";
  const login = await post(fx, "/login", { password: "v183-admin-2026" }, { cookie: "" }), cookie = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  const seen = await page(fx, budgetsAt("2026-12"), { cookie });
  check(() => assert(cookie.length > 12 && seen.status === 200 && heroOf(seen.html) && !cardOf(seen.html), `${seen.status} ${strip(cardOf(seen.html))}`), "2 운영자 로그인만 있는 화면에는 카드가 없다(저장 처리기는 사용자 자신의 역할을 본다)");
  const before = JSON.stringify(fx.db.accountbook_settings), results = [];
  for (const action of ADDRESSES) results.push(here((await press(fx, action, "2027-01", {}, { cookie })).location));
  check(() => assert(results.every((to) => to === "/my") && JSON.stringify(fx.db.accountbook_settings) === before && planOf(fx, "2027-01") === "", show(results)), "2 운영자 로그인으로는 켜고 끄고 넣을 수 없다");
});
await scene("2 설정 읽기 실패", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx);
  const { result } = await watch(async () => [await open(fx, "2026-12"), await open(fx, "2027-01")], refused(isPlanRead));
  check(() => assert(!cardOf(result[0]) && heroOf(result[0]) && !cardOf(result[1]) && strip(copyCardOf(result[1])).startsWith("12월 예산 복사"), `${strip(cardOf(result[0]))} / ${strip(copyCardOf(result[1]))}`), "2 설정을 못 읽으면 ‘꺼짐’ 으로 보이지 않고 카드만 없다(빈 달에는 앞 달 복사 카드가 그대로 있다)");
});
await scene("2 예산 읽기 실패", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx);
  const { result } = await watch(() => open(fx, "2026-12"), refused(isMonthRead("2026-12")));
  check(() => assert(!cardOf(result) && strip(heroOf(result)).includes("확인 불가"), strip(cardOf(result))), "2 그 달 예산을 못 읽으면 카드가 없다(빈 달로 보지 않는다)");
});
await scene("2 저장하지 못해 다시 그린 편집 화면", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx);
  const { fields } = formFields(await open(fx, "2026-12"), "/my/budget-bulk/save"), draft = new URLSearchParams();
  for (const key of ["household_id", "month", "plan_fingerprint", "return_to"]) if (fields.has(key)) draft.set(key, fields.get(key));
  draft.append("budget_category", "식비"); draft.append("budget_amount", "금액 아님");
  const result = await post(fx, "/my/budget-bulk/save", draft);
  check(() => assert(result.status >= 400 && result.text.includes('id="budgetPlanForm"') && !cardOf(result.text), `${result.status} ${strip(cardOf(result.text))}`), "2 저장하지 못해 다시 그린 편집 화면에는 카드가 없다");
});
await scene("2 단추·자리·모양", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const fieldsOf = (html, action) => { const { found, fields } = formFields(html, `/my/monthly-budget/${action}`); return found ? fields.toString() : "없음"; };
  const sent = (month) => new URLSearchParams({ household_id: HH, month }).toString();
  const off = await open(fx, "2026-12");
  turnOn(fx);
  const on = await open(fx, "2026-12"), empty = await open(fx, "2027-01");
  seedPlan(fx, "2026-12", [["식비", 1]]);
  const diff = await open(fx, "2026-12");
  same([off, on, diff, empty].map((html) => ADDRESSES.map((action) => fieldsOf(html, action))), [[sent("2026-12"), "없음", "없음"], ["없음", sent("2026-12"), "없음"], [sent("2026-12"), sent("2026-12"), "없음"], ["없음", sent("2027-01"), sent("2027-01")]], "2 단추는 가계부와 달만 보낸다(꺼짐 켜기 · 켜짐 끄기 · 다름 바꾸기와 끄기 · 빈 달 넣기와 끄기)");
  const orderOf = (html, marks) => marks.map((mark) => html.indexOf(mark)), rising = (list) => list.every((spot, i) => spot > 0 && (!i || spot > list[i - 1]));
  check(() => assert([off, on, diff].every((html) => rising(orderOf(html, ['<section class="k2Card pl2Hero', '<section class="k2Card pl2Cats"', 'id="pl2IncomeT"', 'id="monthlyBudget"', '<a class="k2Card pl2Rec"']))), show(orderOf(on, ['id="pl2IncomeT"', 'id="monthlyBudget"', '<a class="k2Card pl2Rec"']))), "2 카드 자리는 ‘들어오는 돈’ 과 ‘정기’ 사이다");
  check(() => assert(rising(orderOf(empty, ['<section class="k2Card pl2Hero', 'id="monthlyBudget"', '<section class="k2Card pl2Cats"'])), "자리"), "2 빈 달의 카드 자리는 머리 카드와 지출 예산 사이다(앞 달 복사 카드의 자리)");
  check(() => assert([off, on, diff, empty].every((html) => (html.match(/id="monthlyBudget"/g) || []).length === 1 && (cardOf(html).match(/<p class="pl2Out has-won"/g) || []).length === 1) && /<p class="pl2Say has-won"/.test(cardOf(diff)) && !/<p class="pl2Say has-won"/.test(cardOf(on)), cardOf(diff).slice(0, 400)), "2 금액이 든 글에만 금액 가리기의 첫 그림 흐림이 걸리는 클래스가 있다");
  check(() => assert([on, empty].every((html) => />1월에 지금 넣기<|켜짐/.test(cardOf(html))) && (cardOf(empty).match(/class="pl2Save"/g) || []).length === 1 && !/class="pl2Save"/.test(cardOf(on) + cardOf(off) + cardOf(diff)), "단추 클래스"), "2 꽉 찬 단추는 빈 달의 [지금 넣기] 하나뿐이다");
  // 화면 공통 CSS 가 보내기 단추를 !important 로 꽉 찬 파란 단추로 만든다 — 나머지 단추는 배경·글자색·테두리를 !important 로 적어야 시안처럼 보인다(실제 모양은 브라우저로 본다).
  same([off, on, diff, empty].map((html) => (cardOf(html).match(/<button (?!class="pl2Save")[^>]*>/g) || []).map((tag) => ["background:", "color:", "border:"].every((name) => new RegExp(`[;"]${name}[^;"]*!important`).test(tag)))), [[true], [true], [true, true], [true]], "2 나머지 단추(매달 쓰기·바꾸기·끄기)는 공통 단추 색에 덮이지 않는다");
  same([off, on, diff, empty].map((html) => /^<section class="k2Card" id="monthlyBudget" style="grid-column:1\/-1"/.test(cardOf(html))), [true, true, true, false], "2 ‘들어오는 돈’ 아래의 카드는 넓은 화면에서 한 줄을 다 쓰고, 복사 카드 자리의 카드는 그 카드와 같다");
});
await scene("2 글자 막기", async (fx) => {
  const name = "<img src=x onerror=1>&\"'";
  seedPlan(fx, "2026-12", [[name, 500000]]); turnOn(fx, [[name, 400000]]);
  const card = cardOf(await open(fx, "2026-12"));
  check(() => assert(!card.includes("<img") && (strip(card).match(/<img src=x onerror=1>&"' 4?5?00,000원/g) || []).length === 2, card.slice(0, 600)), "2 분류 이름은 글자로만 나온다");
});

// ── 3. 켜기·바꾸기·끄기 ───────────────────────────────────────────────────────────────────────
await scene("3 켜기", async (fx) => {
  seedPlan(fx, "2026-12", [...PLAN, ["기타지출", 0]]); seedPlan(fx, "2026-12", [["여행", 70000]], TRIP);
  const budgets = JSON.stringify(fx.db.accountbook_budgets);
  const { result, log } = await watch(() => press(fx, "save", "2026-12"));
  check(() => assert(result.status === 303 && here(result.location) === `${budgetsAt("2026-12")}&msg=monthly_budget_on`, `${result.status} ${result.location}`), "3 누르면 그 달 화면으로 돌아가 알린다");
  same(JSON.parse(settingValue(fx, planKey())), { version: 1, from: "2026-12", rows: [["__income:급여", 3000000], ["__income:부수입", 200000], ["교통", 150000], ["보험", 120000], ["식비", 500000], ["카페/간식", 60000], ["통신", 80000]] }, "3 그 달의 값 있는 줄을 한 벌로 저장한다(예상 수입 포함, 0원 줄은 빼고, 누가 켰는지는 적지 않는다)");
  check(() => assert(savedDue(fx) === "2026-12-29" && settingValue(fx, planKey(TRIP)) === undefined && JSON.stringify(fx.db.accountbook_budgets) === budgets, `${savedDue(fx)}`), "3 다음 달을 넣기 시작하는 날을 적고, 예산과 다른 가계부는 그대로다");
  check(() => assert(log.filter((r) => r.method === "POST" && r.table === "accountbook_settings").length === 1 && log.filter(isPlanWrite).length === 1 && /on_conflict=key/.test(log.find(isPlanWrite).query) && !log.some((r) => r.method !== "GET" && r.table === "accountbook_budgets"), show(log.map((r) => `${r.method} ${r.table}`))), "3 두 줄을 한 요청으로 함께 쓰고 예산 표에는 쓰지 않는다");
  check(() => assert(log.length <= 11 && !locks(fx).length, `DB ${log.length} 잠금 ${show(locks(fx))}`), `3 저장 요청의 DB 호출은 11 이하고 잠금이 남지 않는다`);
  const after = await follow(fx, result);
  check(() => assert(flashOf(after) === "매달 같은 예산을 켰어요. 1월 예산이 비어 있으면 12월 29일 아침에 넣어요." && strip(cardOf(after)) === ON(1, "12월 29일 아침"), flashOf(after)), "3 돌아온 화면: 언제 무엇을 하는지 말하고 카드는 켜짐이다");
  const again = await press(fx, "save", "2026-12");
  check(() => assert(code(again.location) === "msg=monthly_budget_changed" && savedRows(fx) === FULL && savedDue(fx) === "2026-12-29", `${again.decoded} ${savedDue(fx)}`), "3 한 번 더 눌러도 같은 값·같은 날이다");
  check(() => assert(ops("my_monthly_budget_failed").length === 0, show(ops("my_monthly_budget_failed"))), "3 성공은 관제의 실패로 남기지 않는다");
});
// 켠 날과 보고 있던 달에 따라: 다음에 넣는 날, 바로 넣기.
for (const [label, when, view, plans, expected, due, filled, line] of [
  ["12월 28일 — 아직 때가 아니다", "2026-12-28 23:50", "2026-12", {}, "msg=monthly_budget_on", "2026-12-29", "", "매달 같은 예산을 켰어요. 1월 예산이 비어 있으면 내일 아침에 넣어요."],
  ["12월 29일 — 바로 넣는다", "2026-12-29 00:01", "2026-12", {}, "msg=monthly_budget_on_filled", "2027-01-29", FULL, "매달 같은 예산을 켰어요. 비어 있던 1월 예산에는 지금 넣었어요."],
  ["12월 30일 — 0원 줄만 있던 1월에도 넣는다", "2026-12-30 12:00", "2026-12", { "2027-01": [["식비", 0], ["여행", 0]] }, "msg=monthly_budget_on_filled", "2027-01-29", FULL, "매달 같은 예산을 켰어요. 비어 있던 1월 예산에는 지금 넣었어요."],
  ["12월 30일 — 1월 예산이 이미 있다", "2026-12-30 12:00", "2026-12", { "2027-01": [["식비", 1]] }, "msg=monthly_budget_on_kept", "2027-01-29", "식비=1", "매달 같은 예산을 켰어요. 1월 예산은 이미 있어 그대로 두었어요. 2월 예산이 비어 있으면 1월 29일 아침에 넣어요."],
  ["12월 30일 — 1월 예산이 같은 금액이다", "2026-12-30 12:00", "2026-12", { "2027-01": PLAN }, "msg=monthly_budget_on_kept", "2027-01-29", FULL, "매달 같은 예산을 켰어요. 1월 예산은 이미 있어 그대로 두었어요. 2월 예산이 비어 있으면 1월 29일 아침에 넣어요."],
  ["12월 30일 — 1월 화면에서 켰다", "2026-12-30 12:00", "2027-01", { "2027-01": PLAN }, "msg=monthly_budget_on", "2027-01-29", FULL, "매달 같은 예산을 켰어요. 2월 예산이 비어 있으면 1월 29일 아침에 넣어요."],
  ["1월 2일 — 12월 화면을 연 채 달이 바뀌었다", "2027-01-02 12:00", "2026-12", {}, "msg=monthly_budget_on_filled", "2027-01-29", FULL, "매달 같은 예산을 켰어요. 비어 있던 1월 예산에는 지금 넣었어요."],
  ["1월 2일 — 11월 화면이라도 이번 달부터다", "2027-01-02 12:00", "2026-11", { "2026-11": PLAN }, "msg=monthly_budget_on_filled", "2027-01-29", FULL, "매달 같은 예산을 켰어요. 비어 있던 1월 예산에는 지금 넣었어요."],
]) await scene(`3 ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  for (const [month, rows] of Object.entries(plans)) seedPlan(fx, month, rows);
  const { result, log } = await watch(() => press(fx, "save", view));
  check(() => assert(code(result.location) === expected && savedRows(fx) === FULL && savedDue(fx) === due && planOf(fx, "2027-01") === filled && planOf(fx, "2027-02") === "", `${result.decoded} ${savedDue(fx)} 1월 ${planOf(fx, "2027-01") || "빈 달"}`), `3 ${label}: ${expected}`);
  const flash = flashOf(await follow(fx, result));
  check(() => assert(flash === line, flash), `3 ${label}: 알림`);
  check(() => assert(log.length <= 20 && !locks(fx).length && log.filter(isInsert).length === (expected.endsWith("filled") ? 1 : 0), `DB ${log.length} 잠금 ${show(locks(fx))} 넣기 ${log.filter(isInsert).length}`), `3 ${label}: 호출 수·잠금·넣기`);
}, { when });
for (const [label, on, expected, due, line] of [
  ["켜기", false, "msg=monthly_budget_on", "2027-03-29", "매달 같은 예산을 켰어요. 4월 예산이 비어 있으면 3월 29일 아침에 넣어요."],
  ["바꾸기", true, "msg=monthly_budget_changed", "2026-12-29", "매달 같은 예산을 3월 예산으로 바꿨어요. 이미 들어 있는 달은 그대로예요. 1월 예산이 비어 있으면 12월 29일 아침에 넣어요."],
]) await scene(`3 먼 달(3월) 화면에서 ${label}`, async (fx) => {
  seedPlan(fx, "2027-03", [["식비", 700000]]);
  if (on) turnOn(fx);
  const result = await press(fx, "save", "2027-03"), after = await follow(fx, result);
  same([code(result.location), savedRows(fx), savedDue(fx), flashOf(after)], [expected, "식비=700000", due, line], `3 먼 달(3월) 화면에서 ${label}: 알림이 정말 다음에 넣는 달과 날을 말한다`);
  check(() => assert(strip(cardOf(after)).includes(line.slice(line.lastIndexOf(". ") + 2)), strip(cardOf(after))), `3 먼 달(3월) 화면에서 ${label}: 카드도 같은 말이다`);
});
await scene("3 결과 화면을 날이 바뀐 뒤에 연다", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const result = await press(fx, "save", "2026-12"), to = here(result.location);
  check(() => assert(to === `${budgetsAt("2026-12")}&msg=monthly_budget_on_filled&put=2027-01`, to), "3 켜면서 넣은 달을 결과 주소에 싣는다");
  const late = await clock("2027-01-29 00:00", async () => flashOf((await page(fx, to)).html));
  check(() => assert(late === "매달 같은 예산을 켰어요. 비어 있던 1월 예산에는 지금 넣었어요.", late), "3 결과 화면을 다음 차례가 된 뒤에 열어도 넣은 달을 말한다");
  for (const put of ["", "2027-13", "<b>1</b>"]) {
    const other = flashOf((await page(fx, `${budgetsAt("2026-12")}&msg=monthly_budget_on_filled&put=${encodeURIComponent(put)}`)).html);
    check(() => assert(other === "매달 같은 예산을 켰어요. 비어 있던 다음 달 예산에는 지금 넣었어요.", other), `3 주소의 달이 틀리면(${put || "없음"}) 달 이름을 말하지 않는다`);
  }
}, { when: "2027-01-28 23:59" });
await scene("3 바꾸기", async (fx) => {
  seedPlan(fx, "2026-12", [["식비", 700000], ["교통", 150000]]); seedPlan(fx, "2027-01", [["식비", 1]]); turnOn(fx, PLAN, "2027-01-29");
  const { result, log } = await watch(() => press(fx, "save", "2026-12"));
  check(() => assert(code(result.location) === "msg=monthly_budget_changed" && savedRows(fx) === "교통=150000,식비=700000" && savedDue(fx) === "2027-01-29" && planOf(fx, "2027-01") === "식비=1", `${result.decoded} ${savedRows(fx)} ${savedDue(fx)}`), "3 바꾸면 매달 값만 바뀌고 다음에 넣는 날과 들어 있는 1월은 그대로다");
  check(() => assert(!log.some((r) => r.method !== "GET" && r.body.includes("monthly-budget-due:")) && log.length <= 11, `DB ${log.length}`), "3 바꿀 때 넣는 날은 쓰지 않는다(예약 실행이 옮긴 날을 되돌리지 않게)");
  const after = await follow(fx, result);
  check(() => assert(flashOf(after) === "매달 같은 예산을 12월 예산으로 바꿨어요. 이미 들어 있는 달은 그대로예요. 2월 예산이 비어 있으면 1월 29일 아침에 넣어요.", flashOf(after)), "3 바꾼 뒤 알림");
});
await scene("3 넣을 날이 된 뒤 바꾸기", async (fx) => {
  seedPlan(fx, "2026-12", [["식비", 700000]]); turnOn(fx, PLAN);
  const result = await press(fx, "save", "2026-12");
  check(() => assert(code(result.location) === "msg=monthly_budget_changed_filled" && planOf(fx, "2027-01") === "식비=700000" && savedDue(fx) === "2027-01-29", `${result.decoded} ${planOf(fx, "2027-01")} ${savedDue(fx)}`), "3 넣을 날이 되었는데 비어 있으면 바꾼 값을 바로 넣는다");
  const flash = flashOf(await follow(fx, result));
  check(() => assert(flash === "매달 같은 예산을 12월 예산으로 바꿨어요. 비어 있던 1월 예산에는 지금 넣었어요.", flash), "3 바꾸고 바로 넣은 뒤 알림");
}, { when: "2026-12-29 12:00" });
await scene("3 넣을 날이 된 뒤 바꾸기 — 이미 있다", async (fx) => {
  seedPlan(fx, "2026-12", [["식비", 700000]]); seedPlan(fx, "2027-01", [["식비", 1]]); turnOn(fx, PLAN);
  const result = await press(fx, "save", "2026-12");
  check(() => assert(code(result.location) === "msg=monthly_budget_changed" && planOf(fx, "2027-01") === "식비=1" && savedDue(fx) === "2027-01-29", `${result.decoded} ${planOf(fx, "2027-01")} ${savedDue(fx)}`), "3 넣을 날이 되었고 1월 예산이 있으면 그대로 두고 날만 옮긴다");
}, { when: "2026-12-29 12:00" });
await scene("3 넣은 뒤 비운 달을 두고 바꾸기", async (fx) => {
  seedPlan(fx, "2026-12", [["식비", 700000]]); turnOn(fx, PLAN, "2027-01-29");
  const result = await press(fx, "save", "2026-12");
  check(() => assert(code(result.location) === "msg=monthly_budget_changed" && planOf(fx, "2027-01") === "" && savedDue(fx) === "2027-01-29", `${result.decoded} ${planOf(fx, "2027-01")} ${savedDue(fx)}`), "3 넣은 뒤 사람이 비운 1월은 매달 값을 바꿔도 다시 채우지 않는다");
}, { when: "2026-12-30 12:00" });
await scene("3 끄기", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); seedPlan(fx, "2027-01", PLAN); turnOn(fx); turnOn(fx, PLAN, "2026-12-29", TRIP);
  const budgets = JSON.stringify(fx.db.accountbook_budgets), others = fx.db.accountbook_settings.length;
  const { result, log } = await watch(() => press(fx, "off", "2026-12"));
  check(() => assert(code(result.location) === "msg=monthly_budget_off" && savedRows(fx) === "없음" && savedDue(fx) === "없음" && fx.db.accountbook_settings.length === others - 2 && savedRows(fx, TRIP) === FULL && JSON.stringify(fx.db.accountbook_budgets) === budgets, `${result.decoded} ${savedRows(fx)} ${savedDue(fx)}`), "3 끄면 두 줄이 함께 없어지고, 들어 있는 예산과 다른 가계부는 그대로다");
  check(() => assert(log.filter((r) => r.method === "DELETE").length === 1 && log.length <= 9 && !locks(fx).length, `DB ${log.length} 지우기 ${log.filter((r) => r.method === "DELETE").length}`), "3 끄기: 한 요청으로 지우고 DB 호출 9 이하, 잠금 없음");
  const after = await follow(fx, result);
  check(() => assert(flashOf(after) === "매달 같은 예산을 껐어요. 이미 들어 있는 예산은 그대로예요." && strip(cardOf(after)) === OFF, flashOf(after)), "3 끈 뒤 알림과 꺼진 카드");
  const again = await press(fx, "off", "2026-12");
  check(() => assert(code(again.location) === "msg=monthly_budget_off", again.decoded), "3 이미 꺼져 있어도 같은 답이다");
});
for (const [label, seed, input, expected, line] of [
  ["그 달이 비었다", null, "2026-12", "err=monthly_budget_empty", "12월 예산이 비어 있어 매달 같은 예산으로 쓸 수 없어요. 예산을 먼저 정해 주세요."],
  ["0원 줄만 있다", [["식비", 0]], "2026-12", "err=monthly_budget_empty", "12월 예산이 비어 있어 매달 같은 예산으로 쓸 수 없어요. 예산을 먼저 정해 주세요."],
  ["101줄", Array.from({ length: 101 }, (_, i) => [`분류${i}`, 1000]), "2026-12", "err=monthly_budget_too_many", "예산 줄이 100개를 넘어 매달 같은 예산으로 쓸 수 없어요. 쓰지 않는 줄을 지운 뒤 다시 눌러 주세요."],
]) await scene(`3 ${label}`, async (fx) => {
  if (seed) seedPlan(fx, "2026-12", seed);
  turnOn(fx, [["식비", 9]]);
  const { result, log } = await watch(() => press(fx, "save", input));
  const flash = flashOf(await follow(fx, result));
  check(() => assert(code(result.location) === expected && savedRows(fx) === "식비=9" && !log.some((r) => ["POST", "PATCH", "DELETE"].includes(r.method) && !r.table.startsWith("rpc/")) && flash === line, `${result.decoded} ${savedRows(fx)} ${flash}`), `3 ${label}: 저장하지 않고 까닭을 말한다`);
});
await scene("3 깨진 값 위에 켜기", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); putSetting(fx, planKey(), "{깨짐"); putSetting(fx, dueKey(), "2026-10-29");
  const result = await press(fx, "save", "2026-12");
  check(() => assert(code(result.location) === "msg=monthly_budget_on" && savedRows(fx) === FULL && savedDue(fx) === "2026-12-29", `${result.decoded} ${savedDue(fx)}`), "3 깨진 값이 있던 가계부에서 켜면 두 줄을 새로 쓴다");
});
await scene("3 해 끝(2099-12)", async (fx) => {
  seedPlan(fx, "2099-12", PLAN);
  const result = await press(fx, "save", "2099-12");
  check(() => assert(code(result.location) === "err=monthly_budget_failed" && savedRows(fx) === "없음", result.decoded), "3 다음 달을 셀 수 없는 달에서는 켜지 않는다");
});

// ── 4. 지금 넣기 ───────────────────────────────────────────────────────────────────────────────
for (const [label, month, due, seed, expected, plan, dueAfter, line] of [
  ["다음에 넣을 달", "2027-01", "2026-12-29", null, "msg=monthly_budget_filled", FULL, "2027-01-29", "1월 예산에 매달 같은 예산을 넣었어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
  ["0원 줄만 있던 달", "2027-01", "2026-12-29", [["식비", 0], ["여행", 0]], "msg=monthly_budget_filled", FULL, "2027-01-29", "1월 예산에 매달 같은 예산을 넣었어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
  ["더 뒤의 달", "2027-03", "2026-12-29", null, "msg=monthly_budget_filled", FULL, "2026-12-29", "3월 예산에 매달 같은 예산을 넣었어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
  ["이미 지나간 차례의 달", "2026-12", "2026-12-29", null, "msg=monthly_budget_filled", FULL, "2026-12-29", "12월 예산에 매달 같은 예산을 넣었어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
  ["이미 같은 예산", "2027-01", "2026-12-29", PLAN, "msg=monthly_budget_filled", FULL, "2027-01-29", "1월 예산에 매달 같은 예산을 넣었어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
  ["이미 다른 예산", "2027-01", "2026-12-29", [["식비", 1]], "err=monthly_budget_fill_configured", "식비=1", "2027-01-29", "1월 예산이 이미 있어 넣지 않았어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
]) await scene(`4 ${label}`, async (fx) => {
  if (seed) seedPlan(fx, month, seed);
  turnOn(fx, PLAN, due);
  const { result, log } = await watch(() => press(fx, "fill", month));
  const flash = flashOf(await follow(fx, result));
  check(() => assert(code(result.location) === expected && planOf(fx, month) === plan && savedDue(fx) === dueAfter && savedRows(fx) === FULL && flash === line, `${result.decoded} ${planOf(fx, month)} ${savedDue(fx)} ${flash}`), `4 ${label}`);
  check(() => assert(log.length <= 10 && !locks(fx).length && log.filter(isInsert).length <= 1 && !log.some((r) => isInsert(r) && /resolution=/.test(r.prefer)), `DB ${log.length}`), `4 ${label}: DB 호출 10 이하, 한 번에 넣고 겹침을 덮는 표시가 없다`);
});
await scene("4 저장소가 1,000줄에서 자른 달", async (fx) => {
  // 0원 줄 1,000개 뒤에 값 있는 줄이 있으면 앞 1,000줄만 보고는 빈 달로 보인다.
  const rows = [...Array.from({ length: 1000 }, (_, i) => [`가 ${String(i).padStart(4, "0")}`, 0]), ["힣 여행", 70000]];
  seedPlan(fx, "2027-01", rows); seedPlan(fx, "2026-12", PLAN); turnOn(fx); fx.db.__max_rows = 1000;
  const { result, log } = await watch(async () => [await press(fx, "fill", "2027-01"), await post(fx, "/my/budget-copy/save", { household_id: HH, month: "2027-01" })]);
  same([result.map((one) => code(one.location)), log.some((r) => isInsert(r) || r.method === "DELETE"), planOf(fx, "2027-01") === text(rows)], [["err=monthly_budget_fill_configured", "err=budget_copy_configured"], false, true], "4 다 읽지 못한 달은 비었다고 보지 않는다(앞 달 복사도)");
});
await scene("4 0원 줄만 꼭 1,000개인 달", async (fx) => {
  // 1,000줄이 다 0원이면 그 뒤에 값 있는 줄이 있는지 따로 묻는다 — 없으면 빈 달이다.
  const zeros = Array.from({ length: 1000 }, (_, i) => [`가 ${String(i).padStart(4, "0")}`, 0]);
  seedPlan(fx, "2027-01", zeros); turnOn(fx); fx.db.__max_rows = 1000;
  const { result, log } = await watch(() => press(fx, "fill", "2027-01"));
  same([code(result.location), planOf(fx, "2027-01") === FULL, savedDue(fx), log.length], ["msg=monthly_budget_filled", true, "2027-01-29", 11], "4 0원 줄만 가득한 달은 빈 달이다: 치우고 넣는다");
  seedPlan(fx, "2027-01", zeros); seedPlan(fx, "2026-12", [["식비", 7]]);
  same([code((await post(fx, "/my/budget-copy/save", { household_id: HH, month: "2027-01" })).location), planOf(fx, "2027-01")], ["msg=budget_copied", "식비=7"], "4 앞 달 예산 복사도 같은 기준이다");
  seedPlan(fx, "2027-01", zeros); turnOn(fx);
  const failed = await watch(() => press(fx, "fill", "2027-01"), refused((r) => r.table === "accountbook_budgets" && r.query.includes("amount=gt.0")));
  same([code(failed.result.location), savedDue(fx), failed.log.some((r) => isInsert(r) || r.method === "DELETE")], ["err=monthly_budget_fill_failed", "2026-12-29", false], "4 그 뒤를 묻지 못했으면 아무것도 쓰지 않는다");
});
for (const [label, when, month, due] of [["내일 실행이 넣을 달을 지금 넣으면 날을 옮긴다", "2026-12-28 09:31", "2027-01", "2027-01-29"], ["오늘 실행이 넣을 달을 지금 넣으면 날을 옮긴다", "2026-12-28 09:09", "2026-12", "2026-12-29"], ["오늘 실행이 아직 12월을 넣을 차례면 1월을 미리 넣어도 날은 그대로다", "2026-12-28 09:09", "2027-01", "2026-11-28"]]) await scene(`4 밀린 날(11월 28일) — ${label}`, async (fx) => {
  turnOn(fx, PLAN, "2026-11-28");
  const card = strip(cardOf(await open(fx, month))), result = await press(fx, "fill", month);
  same([code(result.location), planOf(fx, month) === FULL, savedDue(fx)], ["msg=monthly_budget_filled", true, due], `4 밀린 날 — ${label}`);
  check(() => assert(card.includes(due === "2026-11-28" ? "12월 29일 아침에 저절로 들어가요." : when.endsWith("31") ? "내일 아침에 저절로 들어가요." : "오늘 아침에 저절로 들어가요."), card), `4 밀린 날 — ${label}: 누르기 전 카드가 말한 때와 맞다`);
}, { when });
await scene("4 꺼져 있다", async (fx) => {
  const result = await press(fx, "fill", "2027-01"), flash = flashOf(await follow(fx, result));
  check(() => assert(code(result.location) === "err=monthly_budget_fill_off" && planOf(fx, "2027-01") === "" && flash === "매달 같은 예산이 꺼져 있어 넣지 않았어요. 1월 예산은 그대로예요.", `${result.decoded} ${flash}`), "4 그사이 껐으면 넣지 않고 그렇게 말한다");
});
await scene("4 카드를 연 뒤 매달 값이 바뀜", async (fx) => {
  turnOn(fx, [["식비", 300000]]);
  const card = strip(cardOf(await open(fx, "2027-01")));
  turnOn(fx, [["식비", 450000]]);
  const result = await press(fx, "fill", "2027-01");
  check(() => assert(card.includes("지출 300,000원") && code(result.location) === "msg=monthly_budget_filled" && planOf(fx, "2027-01") === "식비=450000" , `${card} / ${planOf(fx, "2027-01")}`), "4 카드를 연 뒤 매달 값이 바뀌었으면 누른 때의 값을 넣는다");
});
await scene("4 넣은 뒤 비우기", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx);
  await press(fx, "fill", "2027-01");
  seedPlan(fx, "2027-01", []);
  const card = strip(cardOf(await open(fx, "2027-01")));
  check(() => assert(savedDue(fx) === "2027-01-29" && card === EMPTY(1, "다음에 저절로 넣는 달은 2월이에요."), `${savedDue(fx)} ${card}`), "4 넣은 뒤 사람이 비운 달에는 다시 저절로 넣지 않는다고 말한다(단추로는 넣을 수 있다)");
});

// ── 5. 실패·답 잃음·동시에 누름 ───────────────────────────────────────────────────────────────────
for (const [label, action, month, hook, expected, state, opsCount, line] of [
  ["켜기 — 저장소가 거절", "save", "2026-12", refused(isPlanWrite), "err=monthly_budget_failed", ["없음", "없음", ""], 1, "저장하지 못했어요. ‘매달 같은 예산’은 그대로이니 잠시 뒤 다시 눌러 주세요."],
  ["켜기 — 저장은 됐는데 답을 잃음", "save", "2026-12", lost(isPlanWrite), "err=monthly_budget_unknown", [FULL, "2026-12-29", ""], 1, "저장했는지 확인하지 못했어요. 이 화면을 새로 열어 ‘매달 같은 예산’이 어떻게 되어 있는지 확인해 주세요."],
  ["켜기 — 그 달 예산을 못 읽음", "save", "2026-12", refused(isMonthRead("2026-12")), "err=monthly_budget_failed", ["없음", "없음", ""], 1, ""],
  ["켜기 — 설정을 못 읽음", "save", "2026-12", refused(isPlanRead), "err=monthly_budget_failed", ["없음", "없음", ""], 1, ""],
  ["끄기 — 저장소가 거절", "off", "2026-12", refused((r) => r.method === "DELETE"), "err=monthly_budget_failed", [FULL, "2026-12-29", ""], 1, ""],
  ["끄기 — 지웠는데 답을 잃음", "off", "2026-12", lost((r) => r.method === "DELETE"), "err=monthly_budget_unknown", ["없음", "없음", ""], 1, ""],
  ["넣기 — 저장소가 거절", "fill", "2027-01", refused(isInsert), "err=monthly_budget_fill_failed", [FULL, "2026-12-29", ""], 1, "예산을 넣지 못했어요. 1월에 넣은 것은 없으니 잠시 뒤 다시 눌러 주세요."],
  ["넣기 — 들어갔는데 답을 잃음", "fill", "2027-01", lost(isInsert), "msg=monthly_budget_filled", [FULL, "2027-01-29", FULL], 0, ""],
  ["넣기 — 답도 저장도 없음", "fill", "2027-01", (r) => (isInsert(r) ? failure(503, "down") : null), "err=monthly_budget_fill_unknown", [FULL, "2026-12-29", ""], 1, "넣었는지 확인하지 못했어요. 이 화면을 새로 열어 1월 예산이 들어갔는지 확인해 주세요."],
  ["넣기 — 그 달을 못 읽음", "fill", "2027-01", refused(isMonthRead("2027-01")), "err=monthly_budget_fill_failed", [FULL, "2026-12-29", ""], 1, ""],
  ["넣기 — 넣는 날을 옮기지 못함", "fill", "2027-01", refused(isDueMove), "msg=monthly_budget_filled", [FULL, "2026-12-29", FULL], 1, ""],
]) await scene(`5 ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  if (action !== "save") turnOn(fx);
  const { result } = await watch(() => press(fx, action, month), hook);
  check(() => assert(code(result.location) === expected && show([savedRows(fx), savedDue(fx), planOf(fx, "2027-01")]) === show(state) && ops("my_monthly_budget_failed").length === opsCount && !locks(fx).length, `${result.decoded} ${savedRows(fx)} ${savedDue(fx)} 1월 ${planOf(fx, "2027-01") || "빈 달"} 관제 ${ops("my_monthly_budget_failed").length} 잠금 ${show(locks(fx))}`), `5 ${label}: ${expected}`);
  const flash = flashOf(await follow(fx, result));
  if (line) check(() => assert(flash === line, flash), `5 ${label}: 알림`);
  const retried = await press(fx, action, month);
  check(() => assert(/^msg=/.test(code(retried.location)), retried.decoded), `5 ${label}: 다시 누르면 된다`);
});
await scene("5 켜고 바로 넣기 실패", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { result } = await watch(() => press(fx, "save", "2026-12"), refused(isInsert));
  const after = await follow(fx, result);
  check(() => assert(code(result.location) === "msg=monthly_budget_on" && savedRows(fx) === FULL && savedDue(fx) === "2026-12-29" && planOf(fx, "2027-01") === "" && ops("my_monthly_budget_failed").length === 1, `${result.decoded} ${savedDue(fx)}`), "5 켜기는 됐고 바로 넣기만 실패하면 켠 것이다(넣는 날이 그대로라 예약 실행이 잇는다)");
  check(() => assert(flashOf(after) === "매달 같은 예산을 켰어요. 1월 예산이 비어 있으면 내일 아침에 넣어요.", flashOf(after)), "5 그때의 알림은 넣었다고 하지 않는다");
}, { when: "2026-12-30 12:00" });
await scene("5 켜고 넣었는데 날을 옮기지 못함", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const { result } = await watch(() => press(fx, "save", "2026-12"), refused(isDueMove));
  const flash = flashOf(await follow(fx, result));
  check(() => assert(code(result.location) === "msg=monthly_budget_on_filled" && planOf(fx, "2027-01") === FULL && flash === "매달 같은 예산을 켰어요. 비어 있던 1월 예산에는 지금 넣었어요.", `${result.decoded} ${flash}`), "5 날을 옮기지 못해도 넣은 달을 바르게 말한다");
}, { when: "2026-12-30 12:00" });
await scene("5 켜고 바로 넣었는지 모름", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  let sent = false;
  const { result } = await watch(() => press(fx, "save", "2026-12"), (r) => { if (isInsert(r)) sent = true; return sent && (isInsert(r) || isMonthRead("2027-01")(r)) ? failure(503, "lost") : null; });
  const flash = flashOf(await follow(fx, result));
  check(() => assert(code(result.location) === "msg=monthly_budget_on" && savedRows(fx) === FULL && savedDue(fx) === "2026-12-29" && flash === "매달 같은 예산을 켰어요. 1월 예산이 비어 있으면 내일 아침에 넣어요.", `${result.decoded} ${flash}`), "5 켠 뒤 넣었는지 모르면 넣었다고도, 이미 있었다고도 하지 않는다");
}, { when: "2026-12-30 12:00" });
// 설정 잠금의 시한(90초)이 읽는 사이에 지나면 쓰지 않는다.
await scene("5 잠금 시한이 지난 뒤 켜기", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx, [["식비", 1]]);
  const now = Date.now;
  const { result, log } = await watch(() => press(fx, "save", "2026-12"), (r) => { if (isPlanRead(r)) Date.now = () => now() + 95_000; return null; }).finally(() => { Date.now = now; });
  check(() => assert(code(result.location) === "err=monthly_budget_failed" && savedRows(fx) === "식비=1" && !log.some(isPlanWrite), `${result.decoded} ${savedRows(fx)}`), "5 잠금 시한이 지나면 매달 값을 쓰지 않고 저장하지 못했다고 한다");
});
for (const [label, action, month, allowed, state] of [
  ["켜기", "save", "2026-12", ["msg=monthly_budget_on", "msg=monthly_budget_changed", "err=monthly_budget_busy"], [FULL, "2026-12-29", ""]],
  ["끄기", "off", "2026-12", ["msg=monthly_budget_off", "err=monthly_budget_busy"], ["없음", "없음", ""]],
  ["지금 넣기", "fill", "2027-01", ["msg=monthly_budget_filled", "err=monthly_budget_busy"], [FULL, "2027-01-29", FULL]],
]) await scene(`5 동시에 두 번 ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  if (action !== "save") turnOn(fx);
  const { result, log } = await watch(() => Promise.all([press(fx, action, month), press(fx, action, month)])), codes = result.map((one) => code(one.location));
  check(() => assert(codes.every((one) => allowed.includes(one)) && codes.some((one) => one.startsWith("msg=")) && show([savedRows(fx), savedDue(fx), planOf(fx, "2027-01")]) === show(state) && log.filter(isInsert).length <= 1 && !locks(fx).length, `${codes} ${savedDue(fx)} 넣기 ${log.filter(isInsert).length}`), `5 동시에 두 번 눌러도(${label}) 한 번 누른 것과 같고 둘 다 맞는 답이다`);
});
await scene("5 켜고 끄기가 엇갈림", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx);
  // [지금 넣기] 가 매달 값을 읽은 뒤, 넣는 날을 옮기기 전에 다른 사람이 끈다 — 끈 것이 되살아나지 않는다.
  let off = null;
  const { result } = await watch(() => press(fx, "fill", "2027-01"), async (r) => { if (isInsert(r) && !off) off = await press(fx, "off", "2026-12"); return null; });
  check(() => assert(code(off?.location) === "msg=monthly_budget_off" && code(result.location) === "msg=monthly_budget_filled" && savedRows(fx) === "없음" && savedDue(fx) === "없음", `${off?.decoded} ${savedRows(fx)} ${savedDue(fx)}`), "5 넣는 사이 끄면 꺼진 채로 있다(넣는 날만 되살아나지 않는다)");
  // 껐다가 2월 화면에서 다시 켠다(3월 몫부터) — 먼저 읽은 1월 몫의 날로 되돌리지 않는다.
  turnOn(fx); seedPlan(fx, "2027-01", []); seedPlan(fx, "2027-02", [["식비", 700000]]);
  let again = null;
  await watch(() => press(fx, "fill", "2027-01"), async (r) => { if (isInsert(r) && !again) { again = "진행"; await press(fx, "off", "2027-02"); again = await press(fx, "save", "2027-02"); } return null; });
  same([code(again?.location), savedRows(fx), savedDue(fx)], ["msg=monthly_budget_on", "식비=700000", "2027-02-26"], "5 넣는 사이 껐다가 다시 켠 날을 옛 날로 덮지 않는다");
});
await scene("5 다른 저장이 잠금을 쥐고 있다", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx);
  const asked = [], held = async (r) => { if (r.table !== "rpc/accountbook_claim_operation") return null; asked.push(JSON.parse(r.body).p_key); return new Response(JSON.stringify({ acquired: false }), { status: 200, headers: { "content-type": "application/json" } }); };
  const { result, log } = await watch(async () => [await press(fx, "save", "2026-12"), await press(fx, "off", "2026-12"), await press(fx, "fill", "2027-01")], held);
  check(() => assert(result.every((one) => code(one.location) === "err=monthly_budget_busy") && savedRows(fx) === FULL && planOf(fx, "2027-01") === "" && !log.some((r) => ["POST", "PATCH", "DELETE"].includes(r.method) && !r.table.startsWith("rpc/")) && ops("my_monthly_budget_failed").length === 0, `${result.map((one) => code(one.location))}`), "5 다른 저장이 진행 중이면 아무것도 쓰지 않고 그렇게 말한다");
  check(() => assert(asked.some((key) => key.includes(`budget-plan:${HH}:2027-01`)) && asked.some((key) => key.includes(HH) && !key.includes("budget-plan")), show([...new Set(asked)])), "5 켜기·끄기는 가계부 설정 잠금, 넣기는 그 달 계획 잠금을 먼저 잡는다");
  const flash = flashOf(await follow(fx, result[0]));
  check(() => assert(flash.startsWith("같은 가계부의 다른 저장이 진행 중이라 이 요청은 저장하지 않았어요."), flash), "5 그때의 알림");
});
// 읽기와 넣기 사이에 잠금을 잡지 않는 저장(카카오톡 ‘식비 예산 30만원’)이 들어온다.
for (const [label, row, expected, kept, due] of [["같은 분류", ["식비", 300000], "err=monthly_budget_fill_configured", "식비=300000", "2027-01-29"], ["다른 분류", ["여행", 70000], "msg=monthly_budget_filled", text([...PLAN, ["여행", 70000]]), "2027-01-29"]]) await scene(`5 틈에 들어온 예산: ${label}`, async (fx) => {
  turnOn(fx);
  let entered = 0;
  const { result } = await watch(() => press(fx, "fill", "2027-01"), (r) => { if (isInsert(r) && !entered++) fx.db.accountbook_budgets.push({ id: "between", household_id: HH, month: "2027-01", category: row[0], amount: row[1], created_at: "2026-12-24T00:00:00.000Z" }); return null; });
  check(() => assert(entered === 1 && code(result.location) === expected && planOf(fx, "2027-01") === kept && savedDue(fx) === due, `${result.decoded} ${planOf(fx, "2027-01")}`), `5 틈에 들어온 예산(${label})을 지우거나 덮지 않는다`);
});

// ── 6. 누가·어디에 ─────────────────────────────────────────────────────────────────────────────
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
]) await scene(`6 ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx, [["식비", 9]]);
  if (setup) setup(fx);
  const state = () => JSON.stringify([fx.db.accountbook_budgets, savedRows(fx), savedDue(fx)]), before = state(), results = [];
  for (const [action, month] of [["save", "2026-12"], ["off", "2026-12"], ["fill", "2027-01"]]) results.push(await press(fx, action, month, input, options));
  check(() => assert(results.every((one) => one.status === 303 && (expected.startsWith("/") ? here(one.location) === expected : code(one.location) === expected)) && state() === before, show(results.map((one) => one.decoded))), `6 ${label}: 셋 다 아무것도 바꾸지 않는다`);
});
await scene("6 관리자 구성원", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); setRole(fx, "admin", "user-wifi");
  const cookie = await fx.cookieFor("user-wifi"), codes = [];
  for (const [action, month] of [["save", "2026-12"], ["fill", "2027-01"], ["off", "2026-12"]]) codes.push(code((await press(fx, action, month, {}, { cookie })).location));
  same(codes, ["msg=monthly_budget_on", "msg=monthly_budget_filled", "msg=monthly_budget_off"], "6 관리자 구성원도 켜고 넣고 끌 수 있다");
});
await scene("6 다른 사이트의 폼·GET", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx, [["식비", 9]]);
  const send = (method, action, headers) => app.fetch(new Request(`${BASE}/my/monthly-budget/${action}${method === "GET" ? `?household_id=${HH}&month=2027-01` : ""}`, { method, headers: { cookie: fx.cookie, accept: "text/html", ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...headers }, ...(method === "POST" ? { body: `household_id=${HH}&month=2027-01` } : {}) }), fx.env, ctx);
  const foreign = [], opened = [];
  for (const action of ADDRESSES) { foreign.push((await send("POST", action, { origin: "https://other.example", "sec-fetch-site": "cross-site" })).status); opened.push((await send("GET", action, {})).status); }
  check(() => assert(foreign.every((status) => status >= 400) && opened.every((status) => status === 404) && savedRows(fx) === "식비=9" && planOf(fx, "2027-01") === "", `${foreign} ${opened}`), "6 다른 사이트가 보낸 폼은 거절하고, 주소를 여는 것만으로는 아무 일도 없다");
});

// ── 7. 예산을 저장·복사한 뒤의 알림 ───────────────────────────────────────────────────────────────
const KEEP = " 매달 같은 예산은 그대로예요. 앞으로도 이 금액을 쓰려면 아래 ‘매달 같은 예산’에서 바꿔 주세요.";
await scene("7 예산을 고친 뒤", async (fx) => {
  seedPlan(fx, "2026-12", [["식비", 500000]]); turnOn(fx, [["식비", 500000]]);
  const save = async (amount) => { const { fields } = formFields(await open(fx, "2026-12"), "/my/budget-bulk/save"); const sent = new URLSearchParams(); for (const key of ["household_id", "month", "plan_fingerprint", "return_to"]) if (fields.has(key)) sent.set(key, fields.get(key)); sent.append("budget_category", "식비"); sent.append("budget_amount", String(amount)); return post(fx, "/my/budget-bulk/save", sent); };
  const changed = await save(700000), after = await follow(fx, changed);
  check(() => assert(/^msg=budget_saved/.test(code(changed.location)) && planOf(fx, "2026-12") === "식비=700000" && savedRows(fx) === "식비=500000" && flashOf(after).startsWith("예산을 저장했습니다.") && flashOf(after).endsWith(KEEP.trim()), `${changed.decoded} ${savedRows(fx)} ${flashOf(after)}`), "7 이번 달 예산을 고쳐도 매달 값은 그대로이고, 저장 알림이 그렇게 말한다");
  const back = await save(500000), equal = await follow(fx, back);
  check(() => assert(/^msg=budget_saved/.test(code(back.location)) && !flashOf(equal).includes("매달 같은 예산"), flashOf(equal)), "7 매달 값과 같은 금액으로 저장하면 덧붙이지 않는다");
});
await scene("7 그 달 예산을 비운 뒤", async (fx) => {
  seedPlan(fx, "2026-12", PLAN); turnOn(fx);
  const { fields } = formFields(await open(fx, "2026-12"), "/my/budget-bulk/save"), sent = new URLSearchParams();
  for (const key of ["household_id", "month", "plan_fingerprint", "return_to"]) if (fields.has(key)) sent.set(key, fields.get(key));
  sent.append("budget_category", ""); sent.append("budget_amount", "");
  const result = await post(fx, "/my/budget-bulk/save", sent), after = await follow(fx, result);
  same([code(result.location), planOf(fx, "2026-12"), savedRows(fx), flashOf(after), strip(cardOf(after))], ["msg=budget_saved", "", FULL, "예산을 저장했습니다. 매달 같은 예산은 켜져 있어요. 그만 쓰려면 아래에서 ‘끄기’를 눌러 주세요.", EMPTY(12, "다음에 저절로 넣는 달은 1월이에요.")], "7 그 달 예산을 모두 비워 저장하면 매달 같은 예산이 켜져 있다는 것과 끄는 길을 말한다");
});
for (const [label, on, msg, expected] of [
  ["단건 저장", [["식비", 1]], "budget_saved", `예산을 저장했습니다.${KEEP}`],
  ["꺼져 있다", null, "budget_saved", "예산을 저장했습니다."],
  ["분류로 더한 저장", [["식비", 1]], "budget_saved_categories_added", KEEP],
  ["다른 결과 글", [["식비", 1]], "budget_deleted", ""],
  ["복사한 뒤 꺼져 있다", null, "budget_copied", "11월 예산을 12월에 복사했어요. 금액은 ‘고치기’에서 바꿀 수 있어요. 매달 그대로 쓰려면 아래 ‘매달 같은 예산’을 켜 두세요."],
  ["복사한 뒤 켜져 있다", [["식비", 1]], "budget_copied", "11월 예산을 12월에 복사했어요. 금액은 ‘고치기’에서 바꿀 수 있어요."],
]) await scene(`7 ${label}`, async (fx) => {
  seedPlan(fx, "2026-12", [["식비", 500000]]);
  if (on) turnOn(fx, on);
  const flash = flashOf((await page(fx, `${budgetsAt("2026-12")}&msg=${msg}`)).html);
  check(() => assert(expected === KEEP ? flash.endsWith(KEEP.trim()) : expected ? flash === expected.trim() : !flash.includes("매달"), flash), `7 ${label}`);
});
await scene("7 빈 달의 다른 결과 글", async (fx) => {
  turnOn(fx);
  const flash = flashOf((await page(fx, `${budgetsAt("2027-01")}&msg=budget_deleted`)).html);
  check(() => assert(flash && !flash.includes("매달 같은 예산"), flash || "알림 없음"), "7 예산 저장이 아닌 알림에는 켜져 있다는 말을 붙이지 않는다");
});
await scene("7 구성원이 본 저장 알림", async (fx) => {
  seedPlan(fx, "2026-12", [["식비", 500000]]); turnOn(fx, [["식비", 1]]); setRole(fx, "member");
  const flash = flashOf((await page(fx, `${budgetsAt("2026-12")}&msg=budget_saved`)).html);
  check(() => assert(flash === "예산을 저장했습니다.", flash), "7 카드가 없는 사람에게는 카드를 가리키는 말을 하지 않는다");
});
await clock("2026-12-30 12:00", async () => {
  for (const [name, options, expected] of [
    ["monthly_budget_on", { month: "2026-12" }, "매달 같은 예산을 켰어요."], ["monthly_budget_on_filled", { month: "2026-12" }, "매달 같은 예산을 켰어요. 비어 있던 다음 달 예산에는 지금 넣었어요."],
    ["monthly_budget_on_filled", { month: "2026-12", target: "2027-01" }, "매달 같은 예산을 켰어요. 비어 있던 1월 예산에는 지금 넣었어요."], ["monthly_budget_changed", { month: "2027-02" }, "매달 같은 예산을 2월 예산으로 바꿨어요. 이미 들어 있는 달은 그대로예요."], ["monthly_budget_other", { month: "2026-12" }, ""],
  ]) check(() => assert(strip(budgetPlanMessage(name, options)) === expected, strip(budgetPlanMessage(name, options))), `7 다음에 넣는 때를 못 읽었을 때의 글 ${name}`);
});

// ── 8. 분류 지우기·가계부 지우기 ───────────────────────────────────────────────────────────────────
const categoryId = (fx, name) => (process.env.AB_QA_CATEGORIES_ABSENT === "1" ? JSON.parse(settingValue(fx, `custom_categories:${HH}`) || "[]") : fx.db.accountbook_categories.filter((row) => row.household_id === HH)).find((row) => row.name === name)?.id;
const addCategory = (fx, name, type = "expense") => post(fx, "/my/categories/add", { household_id: HH, month: "2026-12", name, type, keywords: "" });
const dropCategory = (fx, name) => post(fx, "/my/categories/delete", { household_id: HH, month: "2026-12", category_id: categoryId(fx, name) || "" });
for (const [label, name, type, plan, expected, rows, line] of [
  ["다른 줄이 남는다", "작업 소모품", "expense", [["작업   소모품", 80000], ["식비", 500000], ["__income:작업 소모품", 7]], "msg=category_deleted_monthly", "__income:작업 소모품=7,식비=500000", "분류를 지웠습니다. ‘매달 같은 예산’에서도 이 분류의 줄을 뺐습니다. 지난 기록의 분류 이름은 그대로 남아 있습니다."],
  ["남는 줄이 없다", "작업 소모품", "expense", [["작업 소모품", 80000]], "msg=category_deleted_monthly_off", "", "분류를 지웠습니다. ‘매달 같은 예산’에 남는 줄이 없어 그것도 꺼졌습니다. 지난 기록의 분류 이름은 그대로 남아 있습니다."],
  ["수입 분류", "강연료", "income", [["__income:강연료", 300000], ["강연료", 5]], "msg=category_deleted_monthly", "강연료=5", ""],
  ["매달 값에 없는 분류", "작업 소모품", "expense", PLAN, "msg=category_deleted", FULL, "분류를 지웠습니다. 지난 기록의 분류 이름은 그대로 남아 있습니다."],
  ["꺼져 있다", "작업 소모품", "expense", null, "msg=category_deleted", "없음", ""],
]) await scene(`8 ${label}`, async (fx) => {
  const added = await addCategory(fx, name, type);
  if (plan) turnOn(fx, plan);
  const { result, log } = await watch(() => dropCategory(fx, name));
  check(() => assert(/^msg=category_added/.test(code(added.location)) && code(result.location) === expected && !categoryId(fx, name) && savedRows(fx) === rows && savedDue(fx) === (plan ? "2026-12-29" : "없음"), `${added.decoded} ${result.decoded} ${savedRows(fx)}`), `8 분류 지우기 — ${label}: ${expected}`);
  check(() => assert(log.filter((r) => r.method === "POST" && r.table === "accountbook_settings").length <= 1 && !locks(fx).length, show(log.map((r) => `${r.method} ${r.table}`))), `8 분류 지우기 — ${label}: 설정 쓰기는 한 요청이다`);
  if (line) { const { html } = await page(fx, here(result.location)); check(() => assert(strip(html).includes(line), result.decoded), `8 분류 지우기 — ${label}: 알림`); }
  if (plan && rows !== FULL) check(() => assert(settingValue(fx, planKey()) === planText(plan.filter(([category]) => rows.split(",").some((row) => row.startsWith(`${category}=`)))), settingValue(fx, planKey())), `8 분류 지우기 — ${label}: 켠 달과 줄 차례는 그대로다`);
  if (label === "남는 줄이 없다") { seedPlan(fx, "2026-12", PLAN); const card = strip(cardOf(await open(fx, "2026-12"))); check(() => assert(card === OFF, card), "8 줄 없는 매달 값은 꺼짐으로 보인다"); }
});
await scene("8 깨진 매달 값", async (fx) => {
  await addCategory(fx, "작업 소모품"); putSetting(fx, planKey(), "{깨짐");
  const result = await dropCategory(fx, "작업 소모품");
  check(() => assert(code(result.location) === "msg=category_deleted" && settingValue(fx, planKey()) === "{깨짐", `${result.decoded} ${settingValue(fx, planKey())}`), "8 깨진 매달 값은 건드리지 않고 분류만 지운다");
});
await scene("8 이번 달 예산에 있는 분류", async (fx) => {
  await addCategory(fx, "작업 소모품"); seedPlan(fx, "2026-12", [["작업 소모품", 1]]); turnOn(fx, [["작업 소모품", 1]]);
  const result = await dropCategory(fx, "작업 소모품");
  check(() => assert(code(result.location) === "err=category_in_budget" && savedRows(fx) === "작업 소모품=1", result.decoded), "8 이번 달 예산에 있어 지우지 못하면 매달 값도 그대로다");
});
if (process.env.AB_QA_CATEGORIES_ABSENT !== "1") await scene("8 표 모드에서 분류 줄을 못 지움", async (fx) => {
  await addCategory(fx, "작업 소모품"); turnOn(fx, [["작업 소모품", 1], ["식비", 2]]);
  const { result } = await watch(() => dropCategory(fx, "작업 소모품"), refused((r) => r.method === "DELETE" && r.table === "accountbook_categories"));
  const { html } = await page(fx, here(result.location));
  check(() => assert(code(result.location) === "err=category_delete_partial_monthly" && categoryId(fx, "작업 소모품") && savedRows(fx) === "식비=2" && strip(html).includes("‘매달 같은 예산’의 이 분류 줄은 비웠지만"), `${result.decoded} ${savedRows(fx)}`), "8 표 모드: 분류 줄만 못 지우면 그렇게 말한다(다시 지울 수 있다)");
});
// 가계부 지우기의 본인 확인(카카오 로그인 흉내) 쿠키.
async function deleteReauth(fx) {
  Object.assign(fx.env, { KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa-rest-api-key", KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback` });
  const answer = (value) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
  const stop = intercept(({ url }) => (url.hostname === "kauth.kakao.com" ? answer({ access_token: "synthetic-token", token_type: "bearer" }) : url.hostname === "kapi.kakao.com" ? answer({ id: 2265, properties: { nickname: "Bin" } }) : null));
  const pairs = (headers) => headers.getSetCookie().map((value) => value.split(";")[0]);
  try {
    const back = `/my/households?month=2026-12&household_id=${HH}&manage=${HH}#manage`;
    const start = await app.fetch(new Request(`${BASE}/auth/kakao/start?reauth=household-delete&household_id=${HH}&return_to=${encodeURIComponent(back)}`, { headers: { cookie: fx.cookie } }), fx.env, ctx);
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const done = await app.fetch(new Request(`${BASE}/auth/kakao/callback?code=qa-code&state=${encodeURIComponent(state)}`, { headers: { cookie: [fx.cookie, ...pairs(start.headers)].join("; ") } }), fx.env, ctx);
    return pairs(done.headers).find((value) => value.startsWith("ab_household_delete_reauth=")) || "";
  } finally { stop(); }
}
await scene("8 가계부 지우기", async (fx) => {
  turnOn(fx); turnOn(fx, PLAN, "2026-12-29", TRIP);
  const reauth = await deleteReauth(fx);
  const { result, log } = await watch(() => post(fx, "/my/household/delete", { household_id: HH, month: "2026-12", confirm_name: "우리집 생활비", understand_members: "1" }, { cookie: [fx.cookie, reauth].join("; ") }));
  check(() => assert(!fx.db.households.some((row) => row.id === HH) && savedRows(fx) === "없음" && savedDue(fx) === "없음" && savedRows(fx, TRIP) === FULL && savedDue(fx, TRIP) === "2026-12-29", `${result.decoded} ${savedRows(fx)} ${savedDue(fx)}`), "8 가계부를 지우면 매달 값 두 줄도 함께 지운다(다른 가계부 것은 그대로)");
  check(() => assert(log.filter((r) => r.method === "DELETE" && r.query.includes("monthly-budget:")).length === 1 && log.some((r) => r.method === "DELETE" && r.query.includes("monthly-budget:") && r.query.includes("home-layout:v1:")), show(log.filter((r) => r.method === "DELETE").map((r) => r.query))), "8 다른 화면 설정을 지우는 같은 요청 하나에 든다(호출 수 그대로)");
});

// ── 9. 화면을 여는 DB 호출 수 ─────────────────────────────────────────────────────────────────────
await scene("9 화면 호출 수", async (fx) => {
  seedPlan(fx, "2026-12", PLAN);
  const count = async (month) => (await watch(() => open(fx, month))).log.length;
  await count("2026-12");
  const off = [await count("2026-12"), await count("2027-01"), await count("2026-11")];
  turnOn(fx);
  const on = [await count("2026-12"), await count("2027-01"), await count("2026-11")];
  check(() => assert(show(on) === show(off) && off[0] === off[2] && off[0] <= 9 && off[1] === off[0] + 1, `꺼짐 ${off} 켜짐 ${on}`), "9 예산 화면의 호출 수는 켜도 끄도 그대로다(예산 있는 달 9 이하, 빈 달은 앞 달 읽기 하나가 는다)");
  const { log } = await watch(() => open(fx, "2026-12"));
  check(() => assert(log.filter((r) => r.table === "accountbook_settings" && r.query.includes("monthly-budget")).length === 1 && log.find((r) => r.query.includes("monthly-budget")).query.includes("custom_categories:"), show(log.map((r) => r.query))), "9 매달 값은 사용자 분류를 읽는 같은 요청에 얹는다");
});

finish();
