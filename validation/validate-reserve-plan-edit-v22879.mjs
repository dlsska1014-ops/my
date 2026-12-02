import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

ok(/const APP_VERSION = "V\d+\.\d+\.\d+[-A-Z0-9]*"/.test(source), "runtime exposes the V22.8.79 release");

// ---------------------------------------------------------------------------
// 정적 계약
// ---------------------------------------------------------------------------

// 1. 수정 라우트와 핸들러가 새로 생겼다.
ok(source.includes('if (url.pathname === "/admin/reserve-plan/update" && request.method === "POST") {'), "the update route is registered");
ok(source.includes("async function handleReservePlanUpdate(request, env) {"), "the update handler exists");
ok(source.includes("async function updateReservePlan(env, householdId = \"\", id = \"\", data = {}) {"), "the update helper exists");

// 2. 저장 키 형식은 바꾸지 않는다(금지 사항).
ok(source.includes('return `reserve_plans:${String(householdId || "default").trim() || "default"}`;'), "the reserve_plans settings key format is unchanged");
ok(source.includes("await saveReservePlans(env, householdId, next);"), "the update writes through the same save path");

// 3. 기존 라우트와 권한 판정은 유지된다.
for (const route of ["/admin/reserve-plan/create", "/admin/reserve-plan/delete"]) {
  ok(source.includes(`"${route}"`), `${route} is preserved`);
}
// V22.9.76: 정기 항목에는 수입도 있어 "정기지출 항목"이 아니라 "정기 항목"이라고 묻는다. 뒤 문장(거래는 지우지 않음)은 그대로다.
// V22.9.151 계획·리포트 개편: 납부·입금 일정 줄의 삭제 확인은 ‘이 일정을 …’ 으로 묻는다(지출·수입 어느 쪽에도 맞는 말, 뒤 문장 그대로 — 아래 왕복에서 수입 줄의 실제 확인 글도 본다).
ok(source.includes("이 일정을 삭제할까요? 이미 기록된 거래는 삭제되지 않습니다."), "the delete confirmation copy keeps its meaning and covers income items");
// V22.9.80 T-34·T-35: 거절 이유는 자유 문장이 아니라 코드(manage_required)로 보내고, 역할 조회가 실패하면 거절 대신 household_role_check_failed 로 알린다. 관리 권한 문(owner/admin)은 그대로다.
ok(source.includes('if (!["owner", "admin"].includes(role)) return redirectResponse(`${back}&err=manage_required`);') && source.includes('if (failed) return redirectResponse(`${back}&err=household_role_check_failed`);'), "the update handler keeps the owner/admin gate");

// 4. 데이터 모델은 파생 추가만 한다(하위호환).
ok(source.includes('const type = String(item.type || "") === "income" ? "income" : "expense";'), "type defaults to expense for legacy items");
ok(source.includes("const isRecurring = item.is_recurring === undefined || item.is_recurring === null"), "is_recurring is derived when missing");
ok(source.includes('? recurrence === "monthly"'), "is_recurring derives from the recurrence");

// 5. 폼에 수입/지출 라디오와 매월 반복 체크박스가 있다.
// V22.9.151 계획·리포트 개편: 옛 도우미(reservePlanTypeRadios·renderReservePlanEditForm)는 지우고 추가·고치기 같은 일정 폼 하나(reserveScheduleFormV229151)로 합쳤다 — 지출·수입 라디오는 그 폼의 첫 칸 묶음(rp2Kind)이다.
ok(source.includes('<fieldset class="rp2Kind"><legend class="rp2Sr">지출·수입</legend><label><input type="radio" name="type" value="expense"') && source.includes('<label><input type="radio" name="type" value="income"'), "the schedule form carries the expense/income radios");
// V22.9.151 계획·리포트 개편: ‘매월 반복’ 체크 칸은 V22.9.118 U-4 부터 화면에서 숨긴 옛 표시(계산에 안 쓰임)라 새 폼에서 뺐다 — 고치기 폼은 저장된 켜짐 값을 숨은 칸으로 그대로 보낸다(아래 왕복에서 실제 폼으로 다시 본다).
ok(source.includes('<input type="hidden" name="is_recurring" value="1"/>'), "the edit form keeps a stored repeat flag as a hidden field");
ok(source.includes('function reserveScheduleFormV229151({ plan = null, householdId = "", month = "", paymentNames = [] } = {}) {'), "the prefilled edit form exists");

// 6. 두 핸들러 모두 폼 값을 실제로 전달한다(배선 누락 방지).
eq((source.match(/type: String\(form\.get\("type"\) \|\| "expense"\),/g) || []).length, 2, "both create and update forward the type field");
eq((source.match(/is_recurring: form\.get\("is_recurring"\) === "1",/g) || []).length, 2, "both create and update forward the repeat flag");

// 7. 집계에 부호가 반영된다.
ok(source.includes("const monthlyIncomeTotal = statuses.filter(isIncome).reduce"), "income is aggregated separately");
ok(source.includes("const monthlyNetTotal = monthlyIncomeTotal - monthlyReserveTotal;"), "a net figure is derived");
ok(source.includes("const monthDueNet = monthDueIncome - monthDueExpense;"), "the month-due figure nets income against expense");

// 8. 페이지 이름이 바뀌었다.
ok(source.includes("<title>정기 수입·지출</title>"), "the page title is renamed");
ok(source.includes("<h1>정기 수입·지출</h1>"), "the page heading is renamed");

// ---------------------------------------------------------------------------
// 실제 왕복
// ---------------------------------------------------------------------------
const fixture = await createV2265QaFixture();
const req = (path, init = {}) => app.fetch(new Request(`https://malhaebook.com${path}`, {
  ...init,
  headers: { cookie: fixture.cookie, ...(init.headers || {}) },
}), fixture.env, {});
const form = (data) => ({ method: "POST", body: new URLSearchParams(data), headers: { "content-type": "application/x-www-form-urlencoded" } });
const page = async () => (await req("/reserve-plans?month=2026-08&household_id=house-home")).text();

// 하위호환: 픽스처의 자동차보험에는 type·is_recurring 이 없다.
let html = await page();
// V22.9.151 계획·리포트 개편: 일정 카드(‘지출’ 배지 em·amtExpense)가 줄 문법(이름 아래 ‘지출 · 주기 · 분류’ 한 줄, 금액 rp2Amt)으로 바뀌었다 — 그 일정의 줄 하나를 떼어 본다.
const scheduleRow = (page, name) => page.split("</li>").map((part) => part.slice(Math.max(0, part.lastIndexOf('<li class="rp2Item rs2Item')))).find((part) => part.startsWith('<li class="rp2Item rs2Item') && part.includes(`<span class="rp2Main"><b>${name}</b>`)) || "";
let row = scheduleRow(html, "자동차보험");
ok(row.includes('<span class="rp2Main"><b>자동차보험</b><small>지출 · '), "a legacy item renders as an expense");
ok(row.includes('<strong class="rp2Amt">-1,200,000원</strong>'), "a legacy item carries the minus sign");
ok(html.includes("월 준비 권장액"), "the monthly preparation metric survives");

// 수정 폼이 실제 값으로 프리필된다.
const editForm = (html.match(/action="\/admin\/reserve-plan\/update"[\s\S]*?<\/form>/) || [""])[0];
ok(editForm, "the edit form renders on the card");
eq((editForm.match(/name="name" value="([^"]*)"/) || [])[1], "자동차보험", "the edit form prefills the name");
eq((editForm.match(/name="amount"[^>]*value="([^"]*)"/) || [])[1], "1200000", "the edit form prefills the amount");
const planId = (editForm.match(/name="id" value="([^"]*)"/) || [])[1];
ok(planId, "the edit form carries the plan id");

// 수정 왕복.
const updated = await req("/admin/reserve-plan/update", form({
  household_id: "house-home", month: "2026-08", id: planId, name: "자동차보험",
  amount: "1500000", type: "expense", recurrence: "annual", due_month_1: "9", due_day: "20",
  category: "보험", memo: "갱신",
}));
eq(updated.status, 303, "the update redirects");
ok(String(updated.headers.get("location")).includes("msg=reserve_updated"), "the update reports success");
html = await page();
ok(html.includes("1,500,000원"), "the edited amount is persisted");
eq(html.includes("1,200,000원"), false, "the old amount is gone");

// 권한 없는 사용자는 수정하지 못한다(구성원 role=member).
const memberCookie = await fixture.cookieFor("user-wifi");
const denied = await app.fetch(new Request("https://malhaebook.com/admin/reserve-plan/update", {
  ...form({ household_id: "house-home", month: "2026-08", id: planId, name: "몰래수정", amount: "1", type: "expense", recurrence: "annual" }),
  headers: { cookie: memberCookie, "content-type": "application/x-www-form-urlencoded" },
}), fixture.env, {});
eq(denied.status, 303, "an unauthorised update still redirects");
ok(String(denied.headers.get("location")).includes("err="), "an unauthorised update is rejected");
html = await page();
eq(html.includes("몰래수정"), false, "the unauthorised edit did not persist");

// 수입 항목: + 부호, 매월 반복 배지, 순액.
const created = await req("/admin/reserve-plan/create", form({
  household_id: "house-home", month: "2026-08", name: "월세수입", amount: "600000",
  type: "income", is_recurring: "1", recurrence: "monthly", due_day: "5", category: "기타수입",
}));
eq(created.status, 303, "creating an income plan redirects");
html = await page();
// V22.9.151 계획·리포트 개편: ‘수입’·‘매월 반복’ 배지(em)가 줄의 한 줄 글(‘수입 · 매월 · 분류 · 매월 반복’ — 다음 입금일이 다음 해면 끝에 ‘YYYY년’)로, 금액은 rp2Amt is-in 으로 바뀌었다.
row = scheduleRow(html, "월세수입");
ok(row.includes('<span class="rp2Main"><b>월세수입</b><small>수입 · 매월 · '), "the income badge renders");
ok(/<small>수입 · 매월 · 기타수입 · 매월 반복(?: · \d{4}년)?<\/small>/.test(row), "the repeat badge renders");
ok(row.includes('<strong class="rp2Amt is-in">+600,000원</strong>'), "income carries a plus sign");
// V22.9.151 계획·리포트 개편: ‘매월 반복’ 값 — 추가 폼은 예전처럼 보내지 않고(꺼짐, V22.9.118 U-4), 켜 둔 일정의 고치기 폼은 숨은 칸으로 그대로 보낸다. 수입 일정의 삭제 확인도 ‘일정’ 으로 묻는다.
const addForm = (html.match(/<form[^>]*action="\/admin\/reserve-plan\/create"[\s\S]*?<\/form>/) || [""])[0];
ok(addForm.includes('name="name"') && !addForm.includes('name="is_recurring"'), "the add form sends no repeat flag (off, as before)");
ok(row.includes('<input type="hidden" name="is_recurring" value="1"/>'), "the edit form of a repeat-flagged income plan keeps the flag");
ok(row.includes("confirm('이 일정을 삭제할까요? 이미 기록된 거래는 삭제되지 않습니다.')"), "the income plan's delete confirmation uses the neutral copy");
ok(html.includes("순액"), "the net figure is shown once income exists");

// 없는 id 를 수정하려 하면 실패하고 데이터는 그대로다.
// 금액은 파서가 실제로 받아들이는 값을 쓴다 — 맨 세 자리("999")는 extractAmount 가
// 금액으로 보지 않아 이름·금액 검사에서 먼저 막히고, 그러면 이 경로를 못 재게 된다.
const missing = await req("/admin/reserve-plan/update", form({
  household_id: "house-home", month: "2026-08", id: "does-not-exist", name: "유령", amount: "999000", type: "expense", recurrence: "annual",
}));
eq(missing.status, 303, "an unknown id redirects");
const missingLocation = decodeURIComponent(String(missing.headers.get("location") || ""));
ok(missingLocation.includes("err="), "an unknown id reports an error");
ok(missingLocation.includes("수정할 항목을 찾지 못했습니다"), "the unknown id error names the real cause");
eq(missingLocation.includes("msg=reserve_updated"), false, "an unknown id never reports success");
html = await page();
eq(html.includes("유령"), false, "an unknown id creates nothing");
ok(html.includes("월세수입"), "existing plans survive a failed update");

// 금액이 비면 저장하지 않는다(추가 경로와 같은 판정).
const blankAmount = await req("/admin/reserve-plan/update", form({
  household_id: "house-home", month: "2026-08", id: planId, name: "자동차보험", amount: "", type: "expense", recurrence: "annual",
}));
ok(decodeURIComponent(String(blankAmount.headers.get("location") || "")).includes("이름과 금액"), "a blank amount is rejected");
html = await page();
ok(html.includes("1,500,000원"), "a rejected edit leaves the previous amount untouched");

console.log(`PASS: V22.8.79 reserve plan edit (${checks} checks)`);
