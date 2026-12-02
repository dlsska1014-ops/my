// V22.9.76 — 웹 화면이 수입을 지출처럼 다루던 결함과, 화면끼리 숫자·문구가 어긋나던 결함의 동작 검사.
//
// ── 이 파일이 왜 생겼는지 ──
// '수당'을 정기 수입으로 등록한 사용자가 알림센터에서 "수당 납부 4일 전 · 월 준비"를 본 사건(V22.9.76) 뒤에
// 웹 화면을 수입 기록·수입 정기 항목을 넣고 실제로 그려 보니 같은 종류의 결함이 더 나왔다.
//   1. /my/settings 정기 항목 폼이 분류 칸에 "정기지출"을 미리 채워, 구분만 수입으로 바꾼 정기 수입이 매달
//      분류 "정기지출"인 수입으로 기록됐다.
//   2. 홈이 지난달 기록이 0건이어도 "지난달 1~N일보다 (이번 달 지출 전부)원 더 썼어요"라고 했다. 리포트는 같은
//      경우 "기록이 없어 비교하지 않아요"라고 한다.
//   3. 분류를 비운 정기 수입 계획이 "세금/수수료"로 저장됐다.
//   4. 정기 항목 화면의 고정 항목 구역이 수입 행에도 "지출자"·"고정지출"을 쓰고, 설명은 "매월 자동 반영"과
//      "버튼 한 번으로 넣는 항목"을 함께 말했다.
//   6. "분류가 필요한 거래 1건" 알림을 누르면 미분류 수입까지 2건이 나왔다.
//   8. 리포트가 "비교하지 않아요"라고 한 바로 아래에 0원과 견준 "+N원", "…보다 N원 늘었어요"를 적었다.
//   9. 수입 행에 결제수단 "미입력"을 붙이고, 결제수단 칩을 월급 통장에서 고르고, 빠른 입력은 수입을 골라도
//      "지출자 선택"·"결제수단"이라고 했다.
//   + 홈 "이 속도면 …원이 남습니다"가 미래 날짜 지출까지 지난 날수로 나눠 예산 알림의 관측 예상과 달랐다.
//   + 카카오 정기 알림이 기한 당일 "0일 후"라고 했다.
// 기존 검사는 소스 문자열을 확인했을 뿐 이 상황을 그려 본 적이 없다.
//
// ── 어떻게 잡는가 ──
// 메모리 픽스처에 수입 기록·수입 정기 항목·미래 날짜 지출을 넣고, 브라우저가 보내는 폼 값(formFields)을 그대로
// 보내 저장된 행을 확인하고, 화면·JSON·자산을 실제로 받아 문구와 숫자를 확인한다. 화면끼리 같아야 하는 숫자는
// 한쪽에서 읽은 값으로 다른 쪽 문장을 만들어 견준다.
import {
  app, BASE, ctx, counter, fixture, formFields, withClock, page, post, api, skill, putSetting, settingValue,
} from "./lib-audit-v22934.mjs";

const t = counter("V22.9.76 웹 수입·지출 문구와 화면 간 숫자 검사");
const HH = "house-home";
const MONTH = "2026-10";
const Q = `household_id=${HH}&month=${MONTH}`;
const strip = (html) => String(html || "").replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const won = (n) => `${new Intl.NumberFormat("ko-KR").format(n)}원`;
const BASE_ROW = { household_id: HH, user_id: "user-bin", source: "web" };
const tx = (id, date, type, amount, category, memo, payment = "") => ({ ...BASE_ROW, id, transaction_date: date, type, amount, category, memo, payment_method: payment, raw_text: `${memo} ${amount}`, created_at: `${date}T03:00:00.000Z` });
const budget = (id, category, amount) => ({ id, household_id: HH, month: MONTH, category, amount, created_at: `${MONTH}-01T00:00:00.000Z` });
const EVERY_MONTH = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
// V22.9.149: 정기 항목 추가 칸은 /reserve-plans 의 새 정기 항목 칸(#add-recurring) 하나다(설정 화면의 추가 폼·/reserve-plans 의 옛 고정 항목 추가 폼은 없어졌다).
const addCardOf = (html) => (String(html).match(/<section\b[^>]*\bid="add-recurring"[\s\S]*?<\/section>/) || [""])[0];
// V22.9.149: 구분을 바꿀 때 분류 추천 목록·사람 칸 이름(지출자·수입자)을 바꾸는 일은 onchange 속성이 아니라 화면 스크립트다 — 그 스크립트를 새 칸 하나의 가짜 DOM 으로 돌려 바뀐 값만 본다(9번과 같은 방법, 스크립트가 오류를 삼켜도 값이 안 바뀌어 떨어진다).
function switchAddFormKind(html) {
  const form = (addCardOf(html).match(/<form\b[^>]*\bdata-rp2-form[\s\S]*?<\/form>/) || [""])[0];
  const script = (String(html).match(/<script\b[^>]*>(\(function\(\)\{try\{\s*var root=document\.querySelector\('\.rp2'\)[\s\S]*?)<\/script>/) || [])[1];
  if (!form || !script) return null;
  let kind = "expense";
  const onChange = [];
  const category = { value: "", placeholder: "", list: (form.match(/<input name="category" list="([^"]*)"/) || [])[1] || "", setAttribute(name, value) { if (name === "list") this.list = value; }, addEventListener() {} };
  const people = [...form.matchAll(/data-rp2-person>([^<]*)</g)].map((m) => ({ textContent: m[1] }));
  const firstOption = { value: "", text: (form.match(/<select name="user_id"[^>]*><option value="">([^<]*)<\/option>/) || [])[1] || "" };
  const fake = {
    elements: { memo: { value: "", setCustomValidity() {} }, amount: { value: "", setCustomValidity() {}, addEventListener() {} }, day_of_month: { value: "1" }, category, user_id: { options: [firstOption] } },
    dataset: {},
    querySelector: (sel) => (sel === 'input[name="type"]:checked' ? { value: kind } : null),
    querySelectorAll: (sel) => (sel === "[data-rp2-person]" ? people : []),
    addEventListener: (event, fn) => { if (event === "change") onChange.push(fn); },
  };
  const root = { classList: { add() {} }, querySelectorAll: (sel) => (sel === "[data-rp2-form]" ? [fake] : []), querySelector: () => null, addEventListener() {} };
  const doc = { querySelector: (sel) => (sel === ".rp2" ? root : null), documentElement: { hasAttribute: () => false }, addEventListener() {} };
  const read = () => ({ list: category.list, placeholder: category.placeholder, people: [...new Set(people.map((p) => p.textContent))].join("·"), option: firstOption.text });
  const initial = read();
  new Function("document", "window", "location", script)(doc, { matchMedia: () => ({ matches: false }) }, { search: "", hash: "", pathname: "/reserve-plans" });
  const to = (next) => { kind = next; onChange.forEach((fn) => fn()); return read(); };
  return { initial, income: to("income"), expense: to("expense") };
}

// ── 1. 정기 항목 추가 폼: 분류를 미리 채우지 않고, 비우면 구분에 맞는 기본값 ──
// V22.9.149: 추가 폼은 /my/settings 에서 /reserve-plans 새 정기 항목 칸으로 옮겼다 — 폼 값은 새 칸에서 읽고, 서버 규칙(빈 분류 기본값·반영된 기록의 분류)은 예전 저장 경로 /my/recurring/save(그대로)로 보내 본다(새 칸의 경로 /admin/recurring/save 기본값은 validate-recurring-web-v22979 W-3-C).
await withClock("2026-10-21", () => fixture(async (fx) => {
  // V22.9.151 계획·리포트 개편: ‘전체 요약’ /my/settings 는 같은 질의의 /budgets 로 303 넘긴다 — 정기 화면으로 가는 단추(‘정기 수입·지출 열기’)는 넘어간 /budgets 의 정기 카드(a.pl2Rec)가 대신한다.
  const settings = await page(fx, `/my/settings?${Q}`);
  const budgetsUrl = new URL(settings.location || "/", BASE);
  const settingsHtml = (await page(fx, `${budgetsUrl.pathname}${budgetsUrl.search}`)).html;
  const toRecurring = (settingsHtml.match(/<a class="k2Card pl2Rec" href="([^"]*)">/) || [])[1] || "";
  const toUrl = new URL(toRecurring.replace(/&amp;/g, "&"), BASE);
  t.ok(settings.status === 303 && budgetsUrl.pathname === "/budgets" && budgetsUrl.searchParams.get("household_id") === HH && budgetsUrl.searchParams.get("month") === MONTH && !formFields(settingsHtml, "/my/recurring/save").found && !formFields(settingsHtml, "/admin/recurring/save").found, `1 설정 화면은 같은 질의의 /budgets 로 넘기고, 넘어간 화면에도 정기 항목 추가 폼이 없다 (${settings.status} ${settings.location})`);
  t.ok(toUrl.pathname === "/reserve-plans" && toUrl.searchParams.get("household_id") === HH && toUrl.searchParams.get("month") === MONTH, `1 넘어간 예산 화면은 같은 가계부·달의 정기 수입·지출 화면으로 가는 카드를 보인다 (${toRecurring})`);
  const html = (await page(fx, `/reserve-plans?${Q}`)).html;
  const add = formFields(addCardOf(html), "/admin/recurring/save");
  t.ok(add.found, "1 정기 수입·지출 화면의 새 정기 항목 칸에 추가 폼이 있다");
  // 브라우저가 보내는 값 그대로: 사용자는 구분만 수입으로 바꾸고 내용·금액·날짜를 적는다.
  add.fields.set("type", "income");
  add.fields.set("memo", "수당");
  add.fields.set("amount", "300000");
  add.fields.set("day_of_month", "20");
  // V22.9.149(적용분 Codex 검토): 새 칸의 폼이 실제로 보내는 주소(/admin/recurring/save)로 보내 반영·예산 화면까지 따라간다(예전 주소는 아래 호환 단언).
  const saved = await post(fx, "/admin/recurring/save", add.fields);
  t.ok(saved.location.includes("msg=recurring_saved"), `1 정기 수입을 저장한다 (${saved.decoded})`);
  const rule = fx.db.accountbook_recurring.find((row) => row.memo === "수당");
  t.eq(rule?.category, "기타수입", "1 분류를 고르지 않은 정기 수입은 '정기지출'이 아니라 '기타수입'으로 저장된다");
  t.ok(!/name="category"[^>]*value="정기지출"/.test(add.form), "1 추가 폼의 분류 칸에 '정기지출'을 미리 채우지 않는다");
  // V22.9.149: 수입 분류 추천 목록은 새 정기 항목 칸 아래의 rp2IncomeCategoryList 다(예전 설정 화면의 settingsIncomeCategoryList).
  const incomeList = (html.match(/<datalist id="rp2IncomeCategoryList">([\s\S]*?)<\/datalist>/) || [])[1] || "";
  t.ok(incomeList.includes('<option value="급여">') && incomeList.includes('<option value="기타수입">'), "1 수입 분류 추천 목록(급여·기타수입)이 있다");
  // V22.9.149: 목록을 바꾸는 일은 화면 스크립트가 한다 — 스크립트를 돌려 구분을 바꾼 뒤 분류 칸의 list 를 읽고, 오가는 두 목록이 다 화면에 있는지 본다.
  const kinds = switchAddFormKind(html);
  const lists = [...html.matchAll(/<datalist id="([^"]+)">/g)].map((m) => m[1]);
  t.ok(kinds?.income.list === "rp2IncomeCategoryList" && kinds?.expense.list === "reserveCategoryList" && kinds?.initial.list === "reserveCategoryList" && lists.includes("rp2IncomeCategoryList") && lists.includes("reserveCategoryList"), `1 구분을 수입으로 바꾸면 분류 추천이 수입 목록으로 바뀐다 (${JSON.stringify(kinds && [kinds.initial.list, kinds.income.list, kinds.expense.list])} · 목록 ${lists.join(",")})`);

  const expense = formFields(addCardOf(html), "/admin/recurring/save");
  expense.fields.set("memo", "관리비");
  expense.fields.set("amount", "180000");
  await post(fx, "/admin/recurring/save", expense.fields);
  // V22.9.149: 새 칸(정기 화면 — V22.9.79 W-3 부터)은 분류를 비운 지출을 칸 안내 글대로 ‘기타’ 로 둔다. 예전 설정 폼 경로는 ‘정기지출’(추적표 V149 결정 필요).
  t.ok(/비워 두면[^<]{0,6}기타/.test(addCardOf(html)), "1 새 칸의 분류 안내 글이 비우면 '기타' 라고 말한다");
  t.eq(fx.db.accountbook_recurring.find((row) => row.memo === "관리비")?.category, "기타", "1 새 칸에서 분류를 비운 정기 지출은 안내 글대로 '기타'다");
  // 예전 화면을 연 채 보내는 요청 때문에 남긴 예전 저장 경로(/my/recurring/save)는 예전처럼 '정기지출'이다.
  const legacy = formFields(addCardOf(html), "/admin/recurring/save");
  legacy.fields.set("memo", "관리비 예전 경로");
  legacy.fields.set("amount", "170000");
  await post(fx, "/my/recurring/save", legacy.fields);
  t.eq(fx.db.accountbook_recurring.find((row) => row.memo === "관리비 예전 경로")?.category, "정기지출", "1 예전 저장 경로에서 분류를 비운 정기 지출의 기본값은 예전과 같은 '정기지출'이다");

  // 반영하면 수입 기록의 분류가 '정기지출'이 아니다.
  fx.db.accountbook_recurring.forEach((row) => { if (row.id === "recurring-rent") row.last_applied_month = MONTH; });
  await post(fx, "/admin/recurring/apply", { household_id: HH, month: MONTH });
  const income = fx.db.transactions.find((row) => row.memo === "수당" && row.type === "income");
  t.eq(income?.category, "기타수입", "1 반영된 수당 수입 기록의 분류는 '기타수입'이다");
  // V22.9.151 계획·리포트 개편: 예산 화면의 ‘실제 수입 분류’ 칸은 ‘들어오는 돈’ 카드(section.pl2Income — 분류마다 실제 금액·건수 줄)로 바뀌었다.
  // 예전 제목을 못 찾으면 잘라 낸 글이 비어 늘 통과하므로, 그 카드에 반영된 수당(기타수입 300,000원 1건)이 있는지까지 본다.
  const budgetsHtml = (await page(fx, `/budgets?${Q}`)).html;
  const actualIncome = strip((budgetsHtml.match(/<section class="k2Card pl2Income"[\s\S]*?<\/section>/) || [""])[0]).trim();
  t.ok(actualIncome.includes("기타수입 300,000원 1건") && !actualIncome.includes("정기지출"), `1 예산 화면의 실제 수입 분류에 '정기지출'이 없다 (${actualIncome.slice(0, 120)})`);
}));

// ── 2. 홈: 지난 기간 지출 기록이 없으면 비교하지 않는다 ──
await withClock("2026-10-21", () => fixture(async (fx) => {
  fx.db.transactions.push(tx("e-oct", "2026-10-12", "expense", 84000, "식비", "장보기", "국민카드"));
  const home = strip((await page(fx, `/app?${Q}`)).html);
  t.ok(home.includes("지난달 1~21일 기록이 없어 비교하지 않아요."), "2 지난달 같은 기간 기록이 없으면 홈은 비교하지 않는다고 말한다");
  t.ok(!home.includes("지난달 1~21일보다 84,000원 더 썼어요"), "2 0원과 견준 '더 썼어요'를 쓰지 않는다");
  const reports = strip((await page(fx, `/reports?${Q}`)).html);
  t.ok(reports.includes("기록이 없어 비교하지 않아요."), "2 같은 달 리포트도 비교하지 않는다고 말한다(두 화면이 같은 말)");
  // 지난달 기록이 있으면 예전처럼 비교한다.
  fx.db.transactions.push(tx("e-sep", "2026-09-10", "expense", 50000, "식비", "장보기", "국민카드"));
  const compared = strip((await page(fx, `/app?${Q}`)).html);
  t.ok(compared.includes("지난달 1~21일보다 34,000원 더 썼어요."), "2 지난달 같은 기간 기록이 있으면 차이를 말한다");
}));

// ── 3. 정기 수입 계획의 기본 분류 ──
await withClock("2026-10-21", () => fixture(async (fx) => {
  putSetting(fx, `reserve_plans:${HH}`, "[]");
  const html = (await page(fx, `/reserve-plans?${Q}`)).html;
  const create = formFields(html, "/admin/reserve-plan/create");
  t.ok(create.found, "3 정기 수입·지출 추가 폼이 있다");
  create.fields.set("type", "income");
  create.fields.set("name", "수당");
  create.fields.set("amount", "300000");
  create.fields.set("recurrence", "monthly");
  create.fields.set("due_day", "25");
  const created = await post(fx, "/admin/reserve-plan/create", create.fields);
  t.ok(created.location.includes("msg=reserve_saved"), `3 정기 수입을 저장한다 (${created.decoded})`);
  const plans = () => JSON.parse(settingValue(fx, `reserve_plans:${HH}`) || "[]");
  t.eq(plans().find((p) => p.name === "수당")?.category, "기타수입", "3 분류를 비운 정기 수입 계획은 '세금/수수료'가 아니라 '기타수입'이다");
  const expenseForm = formFields(html, "/admin/reserve-plan/create");
  expenseForm.fields.set("name", "자동차세");
  expenseForm.fields.set("amount", "240000");
  expenseForm.fields.set("recurrence", "semiannual");
  expenseForm.fields.set("due_month_1", "6");
  expenseForm.fields.set("due_month_2", "12");
  expenseForm.fields.set("due_day", "16");
  await post(fx, "/admin/reserve-plan/create", expenseForm.fields);
  t.eq(plans().find((p) => p.name === "자동차세")?.category, "세금/수수료", "3 분류를 비운 지출 계획의 기본값은 예전과 같은 '세금/수수료'다");
  const reserve = strip((await page(fx, `/reserve-plans?${Q}`)).html);
  t.ok(reserve.includes("수당 수입") && !/수당 수입[^원]*세금\/수수료/.test(reserve), "3 정기 항목 화면의 수당 카드에 '세금/수수료'가 없다");

  // 수정: 지출 항목(기본 분류 그대로)을 수입으로 바꾸면 지출 기본 분류가 남지 않는다. 고른 분류는 그대로다.
  putSetting(fx, `reserve_plans:${HH}`, JSON.stringify([{ id: "r-tax", name: "연말정산", amount: 500000, type: "expense", recurrence: "annual", due_months: [2], due_day: 10, category: "세금/수수료" }]));
  const edit = formFields((await page(fx, `/reserve-plans?${Q}`)).html, "/admin/reserve-plan/update");
  t.ok(edit.found && edit.fields.get("category") === "세금/수수료", "3 수정 폼은 지금 분류를 채워 보낸다");
  edit.fields.set("type", "income");
  await post(fx, "/admin/reserve-plan/update", edit.fields);
  t.eq(plans()[0]?.type, "income", "3 수정으로 수입이 된다");
  t.eq(plans()[0]?.category, "기타수입", "3 지출 기본 분류 그대로 수입으로 바꾸면 수입 기본 분류가 된다");
  putSetting(fx, `reserve_plans:${HH}`, JSON.stringify([{ id: "r-ins", name: "보험 환급", amount: 80000, type: "expense", recurrence: "annual", due_months: [3], due_day: 10, category: "보험" }]));
  const chosen = formFields((await page(fx, `/reserve-plans?${Q}`)).html, "/admin/reserve-plan/update");
  chosen.fields.set("type", "income");
  await post(fx, "/admin/reserve-plan/update", chosen.fields);
  t.eq(plans()[0]?.category, "보험", "3 사용자가 고른 분류는 구분을 바꿔도 그대로 둔다");
  // 예전에 분류 없이 저장된 수입 항목도 읽을 때 '세금/수수료'로 채우지 않는다.
  putSetting(fx, `reserve_plans:${HH}`, JSON.stringify([{ id: "r-old", name: "직무수당", amount: 300000, type: "income", recurrence: "monthly", due_months: EVERY_MONTH, due_day: 25 }]));
  const legacy = strip((await page(fx, `/reserve-plans?${Q}`)).html);
  // V22.9.149: 새 정기 항목 칸의 수입 분류 추천 목록(rp2IncomeCategoryList) 글에 '기타수입'이 늘 있어, 화면 어딘가의 '기타수입'이 아니라 그 항목 카드 줄을 본다.
  // V22.9.151 계획·리포트 개편: 일정 카드가 줄 문법으로 바뀌어 그 줄의 글은 ‘이름 수입 · 주기 · 분류 · 매월 반복 +금액’ 이다(‘다음 입금일’ 은 읽기 글로 옮김) — 금액까지 붙여 그 항목의 줄을 본다.
  t.ok(/직무수당 수입 · 매월 · 기타수입(?: · 매월 반복)? \+300,000원/.test(legacy) && !/수입 · 매월 · 세금\/수수료/.test(legacy), "3 분류 없는 옛 수입 항목은 '기타수입'으로 읽는다");
}));

// ── 4. 정기 항목 화면의 고정 수입·지출 구역 ──
await withClock("2026-10-21", () => fixture(async (fx) => {
  fx.db.accountbook_recurring.push(
    { id: "recurring-allow", household_id: HH, type: "income", amount: 300000, category: "급여", memo: "수당", payment_method: "급여통장", day_of_month: 25, user_id: "user-bin", is_active: true, last_applied_month: "2026-09", created_at: "2026-07-01T00:00:00.000Z" },
    { id: "recurring-left", household_id: HH, type: "income", amount: 50000, category: "용돈수입", memo: "용돈", payment_method: "", day_of_month: 3, user_id: "user-left", is_active: true, last_applied_month: "2026-09", created_at: "2026-07-01T00:00:00.000Z" },
  );
  const html = (await page(fx, `/reserve-plans?${Q}`)).html;
  const text = strip(html);
  t.ok(text.includes("매달 자동 기록"), "4 구역 제목이 수입·지출을 가리지 않는다(V22.9.83 '매달 자동 기록', 예전 '매월 자동 반영되는 고정 수입·지출')");
  t.ok(!text.includes("버튼 한 번으로 이번 달 기록에 넣는"), "4 '자동 반영'과 어긋나는 '버튼 한 번으로 넣는 항목' 설명이 없다");
  // V22.9.149: 설명이 한 문장에서 두 자리로 나뉘었다 — 머리글 '그날 기록에 자동으로 들어가요'(자동 반영)와 '이번 달분 지금 기록하기' 바로 아래 '지정일 전에 넣고 싶을 때 누르세요(기록 날짜는 지정일)'(단추)를 본다.
  const applyText = strip((html.match(/<form\b[^>]*action="\/admin\/recurring\/apply"[\s\S]*?<\/form>/) || [""])[0]);
  t.ok(text.includes("한 번 넣어 두면 그날 기록에 자동으로 들어가요") && applyText.includes("이번 달분 지금 기록하기") && applyText.includes("지정일 전에 넣고 싶을 때 누르세요(기록 날짜는 지정일)"), "4 설명은 자동 반영(지정일)과 버튼(지금)을 나눠 말한다(단추 설명은 단추 바로 아래)");
  // V22.9.149: 목록 줄은 id="rp-<규칙 id>" 이고, 줄을 누르면 펼쳐지는 고치기 폼의 사람 칸은 <label><span>수입자|지출자</span><select name="user_id"> 다.
  const card = (id) => (html.match(new RegExp(`<li\\b[^>]*\\bid="rp-${id}"[\\s\\S]*?</li>`)) || [""])[0];
  const allowance = card("recurring-allow");
  t.ok(/<label\b[^>]*><span\b[^>]*>수입자<\/span><select name="user_id"/.test(allowance) && allowance.includes(">수입자 선택</option>"), "4 수입 행의 수정 폼은 '수입자'라고 한다");
  t.ok(allowance.includes("이 고정 수입 항목을 삭제할까요?"), "4 수입 행의 삭제 확인은 '고정 수입'이라고 한다");
  const rent = card("recurring-rent");
  t.ok(/<label\b[^>]*><span\b[^>]*>지출자<\/span><select name="user_id"/.test(rent) && rent.includes("이 고정지출 항목을 삭제할까요?"), "4 지출 행은 예전처럼 '지출자'·'고정지출'이다");
  t.ok(card("recurring-left").includes("수입자 확인 필요 · 수입자가 활성 참여자"), "4 수입 행의 참여자 확인 안내도 '수입자'라고 한다");
  // V22.9.149: 추가 단추는 새 정기 항목 칸의 '매달 기록에 추가'다(예전 '자동 기록 항목 추가'). 반영 단추 '이번 달분 지금 기록하기'는 그대로다.
  t.ok(/<button type="submit"[^>]*>매달 기록에 추가<\/button>/.test(addCardOf(html)) && applyText.includes("이번 달분 지금 기록하기"), "4 추가·반영 버튼이 수입·지출을 가리지 않는다('매달 기록에 추가'·V22.9.83 '이번 달분 지금 기록하기')");
  // V22.9.149: 사람 칸 이름은 onchange 속성이 아니라 화면 스크립트가 바꾼다 — 스크립트 전 글은 '지출자'이고, 스크립트를 돌려 수입으로 바꾸면 '수입자'·'수입자 선택'이다.
  const kinds = switchAddFormKind(html);
  t.deepEq(kinds && [kinds.initial.people, kinds.income.people, kinds.income.option, kinds.expense.people, kinds.expense.option], ["지출자", "수입자", "수입자 선택", "지출자", "지출자 선택"], "4 추가 폼은 구분을 수입으로 바꾸면 사람 칸을 '수입자'로 바꾼다");
}));

// ── 6. 미분류 알림의 건수와 누르면 열리는 목록의 건수가 같다 ──
await withClock("2026-10-21", () => fixture(async (fx) => {
  fx.db.transactions.push(
    tx("u-inc", "2026-10-18", "income", 70000, "", "입금"),
    tx("u-exp", "2026-10-18", "expense", 9000, "", "뭔가", "국민카드"),
  );
  const notifications = (await api(fx, `/u/api/notifications?${Q}`)).data?.notifications || [];
  const uncat = notifications.find((n) => String(n.key).startsWith("uncat:"));
  t.ok(uncat, "6 미분류 지출 알림이 있다");
  const count = Number((String(uncat?.title).match(/(\d+)건/) || [])[1]);
  t.eq(count, 1, `6 알림은 미분류 지출만 센다 (${uncat?.title})`);
  const list = strip((await page(fx, String(uncat?.href || "").replace(/#.*$/, ""))).html);
  const shown = Number((list.match(/필터 적용 (\d+)건/) || [])[1]);
  t.eq(shown, count, `6 알림을 누르면 같은 건수의 목록이 열린다 (목록 ${shown}건)`);
  t.ok(!list.includes("입금 2026-10-18"), "6 열린 목록에 미분류 수입이 섞이지 않는다");
}));

// ── 8. 리포트: 지난 기간 기록이 없으면 항목별 증감과 '가장 늘어난 항목' 문장도 숨긴다 ──
await withClock("2026-10-21", () => fixture(async (fx) => {
  fx.db.transactions.push(
    tx("r1", "2026-10-12", "expense", 84000, "식비", "장보기", "국민카드"),
    tx("r2", "2026-10-20", "expense", 12000, "카페/간식", "커피", "국민카드"),
  );
  const emptyHtml = (await page(fx, `/reports?${Q}`)).html;
  const empty = strip(emptyHtml);
  t.ok(empty.includes("지난달 같은 기간(1~21일) 기록이 없어 비교하지 않아요."), "8 요약은 비교하지 않는다고 말한다");
  // V22.9.151 계획·리포트 개편: 줄마다 ‘+N원 (지난달 같은 기간(1~21일) 대비)’ 이던 증감은 줄 끝 표식(rp3Delta — ‘▲ +N원’)과 절 머리의 ‘증감은 … 대비’ 한 번으로 바뀌었다 — 새 꼴도 없는지 본다.
  t.ok(!/[+−][\d,]+원 \(지난달 같은 기간\(1~21일\) 대비\)/.test(empty) && !emptyHtml.includes('class="rp3Delta') && !empty.includes("증감은 지난달 같은 기간(1~21일) 대비"), "8 항목·카드 줄에 0원과 견준 증감(+N원 … 대비)이 없다");
  t.ok(!empty.includes("늘었어요"), "8 '…보다 N원 늘었어요' 문장이 없다");
  // V22.9.151 계획·리포트 개편: ‘비교 기록 없음’ 은 이제 줄 끝 표식 글이라 뒤에 ‘(지난달 …)’ 이 붙지 않는다 — 글 자체가 없는지 본다.
  t.ok(!empty.includes("비교 기록 없음"), "8 항목마다 '비교 기록 없음'을 되풀이하지 않는다");
  // 지난 기간 기록이 있으면 예전처럼 비교한다.
  fx.db.transactions.push(tx("r0", "2026-09-08", "expense", 30000, "식비", "장보기", "국민카드"));
  const comparedHtml = (await page(fx, `/reports?${Q}`)).html;
  const compared = strip(comparedHtml);
  t.ok(compared.includes("장보기 지출이 지난달 같은 기간(1~21일)보다 54,000원 늘었어요."), "8 지난 기간 기록이 있으면 가장 늘어난 항목을 말한다");
  // V22.9.151 계획·리포트 개편: 카드 줄은 ‘국민카드 96,000원 2건 ▲ +66,000원’(줄 끝 표식)이고 기준 ‘증감은 지난달 같은 기간(1~21일) 대비’ 는 카드 절 머리에 한 번 적는다.
  const cardsSection = (comparedHtml.match(/<section class="k2Card" id="cards">[\s\S]*?<\/section>/) || [""])[0];
  t.ok(/국민카드 [\d,]+원 2건 ▲ \+66,000원/.test(strip(cardsSection)) && cardsSection.includes("<span>증감은 지난달 같은 기간(1~21일) 대비</span>"), "8 지난 기간 기록이 있으면 카드별 증감을 적는다");
}));

// ── 9. 수입 행·결제수단 칩·빠른 입력 문구 ──
await withClock("2026-10-21", () => fixture(async (fx) => {
  fx.db.transactions.push(
    tx("p1", "2026-10-01", "income", 3200000, "급여", "10월 월급", "급여통장"),
    tx("p2", "2026-10-10", "income", 200000, "부업/매출", "강의료", "급여통장"),
    tx("p3", "2026-10-18", "income", 50000, "용돈수입", "용돈 받음", ""),
    tx("p4", "2026-10-12", "expense", 84000, "식비", "장보기", "국민카드"),
    tx("p5", "2026-10-15", "expense", 6000, "카페/간식", "커피", ""),
  );
  const html = (await page(fx, `/app?${Q}&feed=all`)).html;
  const text = strip(html);
  // V22.9.137 U-12: 행 둘째 줄은 ‘(화면 낭독용 날짜 ·) 분류 · 결제수단 · 지출자’ 한 줄이다(ISO 날짜 없음, 날짜는 날짜 머리에).
  t.ok(text.includes("용돈 받음 10월 18일 · 용돈수입 · 수입자 Bin"), "9 결제수단 없는 수입 행에 '미입력'을 붙이지 않는다");
  t.ok(text.includes("커피 10월 15일 · 카페/간식 · 미입력 · 지출자 Bin"), "9 결제수단 없는 지출 행은 예전처럼 '미입력'이다");
  t.ok(text.includes("10월 월급 10월 1일 · 급여 · 급여통장 · 수입자 Bin"), "9 수입 행에 결제수단이 있으면 그대로 보여 준다");
  t.ok(html.includes('data-pay-only="국민카드"') && !html.includes('data-pay-only="급여통장"'), "9 결제수단 칩은 지출 기록에서만 고른다(월급 통장 제외)");

  // 빠른 입력: 수입을 고르면 사람·결제수단 칸 문구가 바뀐다. 실제로 내려가는 자산의 함수를 가짜 DOM 으로 돌린다.
  const src = (html.match(/<script id="mobileAppInlineRuntime" src="([^"]+)"/) || [])[1];
  t.ok(src, "9 홈이 빠른 입력 실행 자산을 싣는다");
  const asset = await (await app.fetch(new Request(`${BASE}${src}`), fx.env, ctx)).text();
  const fn = (asset.match(/function abQuickTypeLabels\(\)\{[\s\S]*?\}(?=function abQuickSyncMore\(\))/) || [])[0];
  t.ok(fn && /function abQuickSyncMore\(\)\{abQuickTypeLabels\(\);/.test(asset), "9 빠른 입력 요약 갱신이 구분 문구도 갱신한다");
  const run = (income) => {
    const option = { value: "", text: "지출자 선택" };
    const pay = { placeholder: "결제수단" };
    const doc = {
      querySelector: (sel) => sel === "#add input[name=type][value=income]:checked" ? (income ? {} : null) : sel === "#add select[name=user_id]" ? { options: [option] } : null,
      getElementById: (id) => id === "payInput" ? pay : null,
    };
    new Function("document", `${fn}\nabQuickTypeLabels();`)(doc);
    return { option: option.text, pay: pay.placeholder };
  };
  t.deepEq(run(true), { option: "수입자 선택", pay: "입금 계좌·수단" }, "9 수입을 고르면 '수입자 선택'·'입금 계좌·수단'으로 바뀐다");
  t.deepEq(run(false), { option: "지출자 선택", pay: "결제수단" }, "9 지출로 돌아오면 원래 문구다");
}));

// ── + 홈 '이 속도면'은 예산 알림·알림센터와 같은 관측 기준(오늘까지의 기록)이다 ──
await withClock("2026-10-21", () => fixture(async (fx) => {
  fx.db.transactions.push(
    tx("f1", "2026-10-12", "expense", 84000, "식비", "장보기", "국민카드"),
    // 미래 날짜로 미리 적은 지출(예: 모임 회비 예약, 지정일 전에 반영한 고정지출).
    tx("f2", "2026-10-28", "expense", 100000, "식비", "모임 회비", "국민카드"),
  );
  fx.db.accountbook_budgets.push(budget("b-food", "식비", 500000));
  const observation = (await api(fx, `/u/api/notifications?${Q}`)).data?.budget_observation || {};
  // V22.9.89 Z-8: 속도는 그대로 오늘까지의 84,000원으로 센다(남은 10일 40,000원). 다만 남은 날 예상은 미리 적은 100,000원보다 작지 않아
  // 월말 예상은 184,000원(= 그 달 등록액)이다. 예전 124,000원이면 홈이 ‘376,000원이 남아요’라 해 지금 남은 예산 316,000원보다 컸다.
  t.eq(observation.forecast, 184000, "+ 알림센터의 월말 예상: 속도(84,000원 기준 40,000원)보다 미리 적은 100,000원이 커서 184,000원");
  const home = strip((await page(fx, `/app?${Q}`)).html);
  // V22.9.79 V76 W-7: 홈 한 줄과 예산 알림의 이름이 ‘월말 예상’ 하나로 바뀌었다(숫자는 같은 monthSpendingOutlook).
  // V22.9.89 U-03: 홈 한 줄은 ‘이대로면 월말에 예산이 약 N만 원 남아요’(근사)다. 같은 월말 예상에서 나온다.
  t.ok(home.includes(`이대로면 월말에 예산이 약 ${Math.round((500000 - observation.forecast) / 10000)}만 원 남아요`), `+ 홈 월말 문장이 알림센터 예상과 같은 숫자다 (${(home.match(/이대로면 월말에 [^.]*?남아요/) || [""])[0]})`);
  t.ok(500000 - observation.forecast <= 316000, "+ 월말에 남을 예산이 지금 남은 예산(316,000원)보다 크지 않다");
  const alerts = strip((await page(fx, `/budget-alerts?${Q}`)).html);
  t.ok(alerts.includes(`월말 예상 지출 ${won(observation.forecast)}`), "+ 예산 알림 화면도 같은 월말 예상을 보여 준다");
  t.ok(home.includes("316,000") && home.includes("하루 28,727"), "+ 남은 예산·하루 금액은 예전처럼 미래 날짜 기록을 포함한 월 전체 기준이다");
}));

// ── + 카카오 정기 알림: 기한 당일은 '오늘' ──
await withClock("2026-10-25", () => fixture(async (fx) => {
  putSetting(fx, `reserve_plans:${HH}`, JSON.stringify([
    { id: "r-allow", name: "직무수당", amount: 300000, type: "income", is_recurring: true, recurrence: "monthly", due_months: EVERY_MONTH, due_day: 25, category: "급여" },
    { id: "r-phone", name: "통신비", amount: 55000, type: "expense", is_recurring: true, recurrence: "monthly", due_months: EVERY_MONTH, due_day: 25, category: "통신" },
  ]));
  fx.db.transactions.push(tx("k1", "2026-10-20", "expense", 12000, "식비", "점심", "국민카드"));
  await skill(fx, "오늘기록");
  await skill(fx, "2");
  const summary = await skill(fx, "이번달요약");
  t.ok(summary.includes("직무수당: 오늘 300,000원 들어올 예정"), "+ 당일 수입 항목은 '오늘 … 들어올 예정'이다");
  t.ok(summary.includes("통신비: 오늘 55,000원"), "+ 당일 지출 항목도 '오늘'이다");
  t.ok(!summary.includes("0일 후"), "+ '0일 후'라고 하지 않는다");
}));

t.done();
