// V22.9.151 계획(예산 · 정기 수입·지출)·리포트(생활비 리포트 월간·주간, 연간 리포트) 화면 개편 — 홈(V22.9.150)과 같은 문법
// (큰 숫자 하나 → 문장 → 그림 → 밑줄 값, 카드마다 강조 하나, 빨강은 예산을 넘었을 때만, 화면에 ISO 날짜 없음)의 규칙과
// 시안 단계 Codex 검토(처음 검토 · 재검토)의 고침을 픽스처(운영 DB·망 없음)로 지킨다. 장면은 모두 시각을 고정한다(withClock).
// 1부 = 처음 검토의 계획 묶음 재현 장면(일괄 저장 100행 상한과 남기는 전체 예산 한 줄, 계획 지문·같은 달 잠금, 전체 예산 한 칸 폼,
//       납부·입금 일정의 주기와 달 수, 삭제 뒤 돌아갈 달, ‘전체 요약’ 주소의 넘김과 남의 가계부 404, 달 이동의 끝 …).
// 2부 = 재검토의 계획 묶음 재현 장면(환불 조회 실패 때의 머리 카드, 예상 수입 문장, 접힌 전체 예산 편집, 일정의 분기 바꿈 …).
// 3부 = 리포트 묶음 재현 장면(처음 검토 11건 + 재검토 — 분류 몫의 같은 분모, 환불 조회 실패, 앞날 달, 주간 실패, 주말 비중,
//       하루 평균 선, 0원 비교, 인쇄, 연간 표, 공유 접기, 자동 생성 상태, 금액 가리기, 날짜별 막대의 title).
// 4부 = 새 설계의 규칙(탭 둘 · ‘전체 요약’ 넘김 · 접힌 편집기 · 역할 · 1년 캐시 자산과 옛 미리보기 주소 · 화면 글의 날짜 · 리포트 절 순서).
// 5부부터 = 적용 판에서 더한 장면(각 부의 머리 주석).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TREE = fileURLToPath(new URL("..", import.meta.url));
const imp = (p) => import(pathToFileURL(join(TREE, p)).href);
const audit = await imp("validation/lib-audit-v22934.mjs");

const results = [];
const okAll = (cond, label) => { results.push({ name: label, ok: Boolean(cond) }); };
// 적용분 Codex 처음 검토(검사): PostgREST 흉내가 요청의 select 에 적힌 칸만 돌려주게 select 를 맨 위 칸과 묶음(별칭:표!관계(칸,…))으로 가른다.
// 적용분 Codex 재검토(검사): 묶음마다 관계(표!외래키…)도 돌려준다(relations) — 아래 거절 흉내가 쓴다.
const selectShapeV151 = (select) => {
  const top = [], embeds = {}, relations = {};
  let depth = 0, cur = "";
  const flush = () => {
    const part = cur.trim();
    cur = "";
    if (!part) return;
    const open = part.indexOf("(");
    if (open < 0) { top.push(part); return; }
    const colon = part.indexOf(":");
    const alias = part.slice(0, colon >= 0 && colon < open ? colon : open);
    embeds[alias] = part.slice(open + 1, part.lastIndexOf(")")).split(",").map((col) => col.trim()).filter(Boolean);
    relations[alias] = part.slice(colon >= 0 && colon < open ? colon + 1 : 0, open);
  };
  for (const ch of String(select || "")) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) flush(); else cur += ch;
  }
  flush();
  return { top, embeds, relations };
};
// 적용분 Codex 재검토(검사): 운영 PostgREST 는 묶음의 관계(표!외래키)가 DB 에 없으면 PGRST200(400)으로 거절한다 — 예전 흉내는 관계 이름을 보지 않아, 코드의 외래키
// 이름이 틀려도(운영에서는 환불 차감 조회가 늘 실패) 통과했다. 외래키 이름은 이 표를 만드는 SQL 에서 읽고, 환불 쪽은 달 거르기가 연결 줄까지 거르도록 !inner 여야 한다.
const REFUND_LINK_SQL_V151 = readFileSync(join(TREE, "migrations/V22_9_79_REFUND_LINKS_APPLY_REVIEW_ONLY.sql"), "utf8");
const refundFkeyV151 = (column) => (REFUND_LINK_SQL_V151.match(new RegExp("CONSTRAINT +([a-z_0-9]+) +FOREIGN KEY +[(]" + column + "[)] +REFERENCES +public[.]transactions[(]id[)]")) || [])[1] || "";
const REFUND_EMBED_RELATIONS_V151 = { refund: "transactions!" + refundFkeyV151("refund_id") + "!inner", expense: "transactions!" + refundFkeyV151("expense_id") };
okAll(refundFkeyV151("refund_id") && refundFkeyV151("expense_id") && refundFkeyV151("refund_id") !== refundFkeyV151("expense_id"),
  "머리: 환불 연결 표를 만드는 SQL 에서 환급·지출 거래의 외래키 이름 둘을 읽었다 (" + refundFkeyV151("refund_id") + " · " + refundFkeyV151("expense_id") + ")");
const refundEmbedRefusalV151 = (select) => {
  const { relations } = selectShapeV151(select);
  const want = Object.entries(REFUND_EMBED_RELATIONS_V151);
  if (Object.keys(relations).length === want.length && want.every(([alias, relation]) => relations[alias] === relation)) return null;
  return new Response(JSON.stringify({ code: "PGRST200", details: null, hint: null, message: "Could not find a relationship between 'accountbook_refund_links' and 'transactions' in the schema cache" }), { status: 400, headers: { "content-type": "application/json" } });
};

// ════ 1부: 시안 단계 Codex 처음 검토 — 계획 묶음 재현 장면 ════
{
const ok = (cond, label) => okAll(cond, `1부 ${label}`);
const HH = "house-home";
const text = (html) => String(html || "").replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const budgetsOf = (fx, month) => fx.db.accountbook_budgets.filter((row) => row.household_id === HH && row.month === month);
const clearBudgets = (fx, month) => { fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => !(row.household_id === HH && row.month === month)); };
const clearRows = (fx, month) => { fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== HH || String(row.transaction_date || "").slice(0, 7) !== month); };
const tx = (id, date, amount, extra = {}) => ({ id, household_id: HH, user_id: "user-bin", type: "expense", amount, category: "식비", memo: "장보기", payment_method: "카드", transaction_date: date, source: "web", raw_text: "", created_at: `${date}T01:00:00.000Z`, ...extra });
const M = "2026-08";
const path = (p, extra = "") => `${p}?month=${M}&household_id=${HH}${extra}`;

await audit.withClock("2026-08-20", async () => {
  // 1. 일괄 저장: 남기는 전체 예산 한 줄까지 100행 — 수입 100행이면 거절하고 전체 예산을 지우지 않는다
  await audit.fixture(async (fx) => {
    clearBudgets(fx, M);
    fx.db.accountbook_budgets.push({ household_id: HH, month: M, category: "__total", amount: 1500000 });
    const page = (await audit.page(fx, path("/budgets", "&edit=1"))).html;
    const fields = audit.formFields(page, "/my/budget-bulk/save").fields;
    const base = new URLSearchParams();
    for (const key of ["household_id", "month", "plan_fingerprint", "budget_return"]) if (fields.get(key) != null) base.set(key, fields.get(key));
    const withIncome = (count) => { const form = new URLSearchParams(base); for (let i = 1; i <= count; i += 1) { form.append("income_name", `수입${i}`); form.append("income_amount", "1000"); } return form; };
    const hundred = await audit.post(fx, "/my/budget-bulk/save", withIncome(100));
    const kept = budgetsOf(fx, M).find((row) => row.category === "__total");
    ok(hundred.status === 422 && Number(kept?.amount) === 1500000 && budgetsOf(fx, M).length === 1, `1 수입 100행 + 전체 예산 한 줄 = 거절(422), 전체 예산 그대로 (${hundred.status}, 줄 ${budgetsOf(fx, M).length})`);
    const page2 = (await audit.page(fx, path("/budgets", "&edit=1"))).html;
    base.set("plan_fingerprint", audit.formFields(page2, "/my/budget-bulk/save").fields.get("plan_fingerprint"));
    const ninetyNine = await audit.post(fx, "/my/budget-bulk/save", withIncome(99));
    ok(ninetyNine.status === 303 && /msg=budget_saved/.test(ninetyNine.location) && budgetsOf(fx, M).length === 100 && Number(budgetsOf(fx, M).find((row) => row.category === "__total")?.amount) === 1500000, `1 수입 99행은 저장되고 전체 예산 한 줄이 남는다 (${ninetyNine.status}, 줄 ${budgetsOf(fx, M).length})`);
  });
  // 2. 전체 예산 한 칸: 계획 지문 — 오래 열어 둔 화면의 저장은 거절, 지금 화면의 저장은 되고 0 은 지운다
  await audit.fixture(async (fx) => {
    clearBudgets(fx, M);
    fx.db.accountbook_budgets.push({ household_id: HH, month: M, category: "__total", amount: 1500000 }, { household_id: HH, month: M, category: "__income:급여", amount: 3000000 });
    const page = (await audit.page(fx, path("/budgets"))).html;
    const form = audit.formFields(page, "/my/budget/save");
    ok(form.found && /^p2-[0-9a-f]{64}$/.test(form.fields.get("plan_fingerprint") || ""), "2 전체 예산 폼이 계획 지문을 싣는다");
    ok(/<details class="pl2TotalEdit"><summary>전체 예산 바꾸기<\/summary>/.test(page), "2 값이 있는 전체 예산 폼은 접어 둔다(금액 가리기 — 편집을 시작할 때 열린다)");
    // 그 사이 다른 창이 분류별 한도를 저장했다
    fx.db.accountbook_budgets.push({ household_id: HH, month: M, category: "교통", amount: 90000 });
    const stale = new URLSearchParams(form.fields); stale.set("amount", "300000");
    const staleSave = await audit.post(fx, "/my/budget/save", stale);
    ok(/err=budget_changed/.test(staleSave.location) && Number(budgetsOf(fx, M).find((row) => row.category === "__total")?.amount) === 1500000, `2 오래 열어 둔 화면의 전체 예산 저장은 거절(${staleSave.location.replace(/^.*\?/, "")})`);
    fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => !(row.household_id === HH && row.month === M && row.category === "교통"));
    const fresh = new URLSearchParams(audit.formFields((await audit.page(fx, path("/budgets"))).html, "/my/budget/save").fields); fresh.set("amount", "1,800,000");
    const freshSave = await audit.post(fx, "/my/budget/save", fresh);
    ok(/msg=budget_saved/.test(freshSave.location) && Number(budgetsOf(fx, M).find((row) => row.category === "__total")?.amount) === 1800000 && Number(budgetsOf(fx, M).find((row) => row.category === "__income:급여")?.amount) === 3000000, "2 지금 화면의 저장은 되고 예상 수입 줄은 그대로");
    const zero = new URLSearchParams(audit.formFields((await audit.page(fx, path("/budgets"))).html, "/my/budget/save").fields); zero.set("amount", "");
    const zeroSave = await audit.post(fx, "/my/budget/save", zero);
    ok(/msg=budget_saved/.test(zeroSave.location) && !budgetsOf(fx, M).some((row) => row.category === "__total") && budgetsOf(fx, M).length === 1, "2 금액을 비워 저장하면 전체 예산 한 줄만 지운다");
  });
  // 3. 읽기 실패는 ‘없음’ 이 아니라 ‘확인 불가’
  await audit.fixture(async (fx) => {
    const stop = audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/rest/v1/accountbook_budgets") ? audit.failure() : null));
    let html; try { html = (await audit.page(fx, path("/budgets"))).html; } finally { stop(); }
    const t = text(html);
    ok(t.includes("남은 예산 확인 불가") && t.includes("예산을 불러오지 못했어요") && !t.includes("아직 없음") && !/지출 예산이 없어요/.test(t) && t.includes("지출 예산을 불러오지 못했어요"), "3 예산을 못 읽은 예산 화면 = 확인 불가(‘아직 없음’·‘지출 예산이 없어요’ 아님)");
    ok(!audit.formFields(html, "/my/budget/save").found && !audit.formFields(html, "/my/budget-bulk/save").found, "3 예산을 못 읽은 화면에는 저장 폼이 없다");
  });
  await audit.fixture(async (fx) => {
    audit.putSetting(fx, `reserve_plans:${HH}`, JSON.stringify([{ id: "rs-1", household_id: HH, name: "자동차보험", amount: 1200000, type: "expense", recurrence: "annual", due_months: [9], due_day: 1, category: "보험" }]));
    const normal = text((await audit.page(fx, path("/reserve-plans"))).html);
    ok(normal.includes("자동차보험") && /납부·입금 일정[^.]*1건/.test(normal), "3 (대조) 일정을 읽으면 1건");
    const stop = audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/rest/v1/accountbook_settings") && decodeURIComponent(url.search).includes("reserve_plans:") ? audit.failure() : null));
    let html; try { html = (await audit.page(fx, path("/reserve-plans"))).html; } finally { stop(); }
    const t = text(html);
    ok(t.includes("납부·입금 일정을 불러오지 못했어요") && /확인 불가/.test(t) && !t.includes("아직 등록한 납부·입금 일정이 없어요") && !audit.formFields(html, "/admin/reserve-plan/create").found, "3 일정을 못 읽은 정기 화면 = 확인 불가(‘0건·없어요’·추가 칸 아님)");
  });
  // 4. 환불 차감을 못 읽은 예산 화면: 넘음을 단정하지 않는다
  await audit.fixture(async (fx) => {
    clearBudgets(fx, M); clearRows(fx, M);
    fx.db.accountbook_budgets.push({ household_id: HH, month: M, category: "식비", amount: 100000 });
    fx.db.transactions.push(tx("pp-1", "2026-08-05", 248600));
    fx.env.REFUND_LINKS_ENABLED = "1";
    const sure = text((await audit.page(fx, path("/budgets"))).html);
    ok(sure.includes("예산을 넘었어요") && sure.includes("148,600원 더 썼어요") && /148,600원 넘음/.test(sure), "4 (대조) 환불 조회가 되면 넘은 예산을 말한다");
    const stop = audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/rest/v1/accountbook_refund_links") ? audit.failure() : null));
    let html; try { html = (await audit.page(fx, path("/budgets"))).html; } finally { stop(); }
    const t = text(html);
    ok(!t.includes("예산을 넘었어요") && !t.includes("더 썼어요") && !/넘음/.test(t) && !/class="k2Card pl2Hero is-over"/.test(html) && !/pl2Row is-over/.test(html), "4 환불 차감을 못 읽으면 넘음·초과 표를 달지 않는다");
    ok(t.includes("환불 차감을 확인하지 못했어요. 남은 예산과 사용률은 차감 전 금액으로 셈한 값이에요.") && t.includes("환불 차감을 확인하지 못해 남은 금액은 보여 드리지 못해요"), "4 까닭 문장(머리 카드·분류 줄)");
    clearBudgets(fx, M);
    const stop2 = audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/rest/v1/accountbook_refund_links") ? audit.failure() : null));
    let none; try { none = text((await audit.page(fx, path("/budgets"))).html); } finally { stop2(); }
    ok(none.includes("환불 차감을 확인하지 못했어요. 쓴 돈과 들어온 돈은 차감 전 금액이에요."), "4 예산이 없는 달에도 차감 전 금액 안내");
  });
  // 5. 금액 가리기: 단위 없이 선 숫자에도 금액 표식
  await audit.fixture(async (fx) => {
    clearBudgets(fx, M); clearRows(fx, M);
    fx.db.accountbook_budgets.push({ household_id: HH, month: M, category: "식비", amount: 300000 }, { household_id: HH, month: M, category: "__income:급여", amount: 3000000 });
    fx.db.transactions.push(tx("pp-2", "2026-08-05", 48600), tx("pp-3", "2026-08-10", 2800000, { type: "income", category: "급여", memo: "월급" }));
    const html = (await audit.page(fx, path("/budgets"))).html;
    const bare = [...html.matchAll(/<(b|strong)>([\d,]+)<\/\1>\s*\/\s*[\d,]+원/g)].map((m) => m[2]);
    ok(bare.length === 0 && (html.match(/<(?:b|strong) data-ab-num-unit="원">[\d,]+<\/(?:b|strong)> \/ [\d,]+원/g) || []).length >= 4, `5 ‘쓴 돈 / 한도’ 의 왼쪽 숫자에 금액 표식(표식 없는 숫자 ${bare.join(" ") || "없음"})`);
    // 6. 정기 카드는 지금 등록한 항목의 합이라고 적는다
    ok(/정기 수입·지출<\/b><span(?: class="has-won")?>(?:지금 등록한 매달 자동 기록 [\d,]+건|매달 나가고 들어오는 돈을|매달 자동으로 기록되는 돈과)/.test(html) && !/<span>매달 자동 기록 [\d,]+건/.test(html), "6 정기 카드 = ‘지금 등록한 매달 자동 기록 N건’");
  });
  // 7. 예상 수입이 없으면 저장 띠의 ‘계획상 남는 돈’ 도 셈하지 않는다(머리 카드와 같은 기준)
  await audit.fixture(async (fx) => {
    clearBudgets(fx, M);
    fx.db.accountbook_budgets.push({ household_id: HH, month: M, category: "__total", amount: 3000000 });
    const html = (await audit.page(fx, path("/budgets", "&edit=1"))).html;
    const net = (/<output data-budget-total="net"[^>]*>([^<]*)<\/output>/.exec(html) || [])[1] || "";
    ok(net === "예상 수입을 적으면 보여요" && !html.includes("-3,000,000원") && text(html).includes("예상 수입을 정하면 보여요"), `7 예상 수입 없는 달의 저장 띠 = ‘${net}’`);
  });
  // 10·11·12. 납부·입금 일정: 달 수 검증, 결제수단 직접 입력·메모 160자, 삭제 뒤 보던 달
  await audit.fixture(async (fx) => {
    const create = (extra) => audit.post(fx, "/admin/reserve-plan/create", new URLSearchParams({ household_id: HH, month: "2026-05", type: "expense", name: "재산세", amount: "1200000", recurrence: "quarterly", due_day: "16", ...extra }));
    const partial = await create({ due_month_1: "9" });
    ok(/err=reserve_due_month_count/.test(partial.location) && !String(audit.settingValue(fx, `reserve_plans:${HH}`) || "").includes("재산세"), `10 분기인데 한 달만 고른 일정은 거절(${partial.location.replace(/^.*\?/, "")})`);
    const full = await create({ due_month_1: "3", due_month_2: "6", due_month_3: "9", due_month_4: "12" });
    ok(/msg=reserve_saved/.test(full.location), "10 네 달을 고르면 저장");
    const html = (await audit.page(fx, `/reserve-plans?month=2026-05&household_id=${HH}&msg=reserve_saved`)).html;
    ok(/납부·입금월은 주기에 맞는 수만큼/.test((await audit.page(fx, `/reserve-plans?month=2026-05&household_id=${HH}&err=reserve_due_month_count`)).html), "10 거절 안내 문구");
    ok(/<input name="payment_method" list="rs2PaymentList"/.test(html) && /<datalist id="rs2PaymentList">/.test(html) && /<input name="memo"[^>]*maxlength="160"/.test(html) && !/<select name="payment_method"><option value="">고르지 않음<\/option>[\s\S]{0,400}name="memo"[^>]*maxlength="120"/.test(html), "11 일정 폼의 결제수단은 직접 적을 수 있고 메모는 160자");
    ok(/<select name="due_month_1" required>/.test(html) && /<select name="due_month_2" disabled>/.test(html), "10 보이는 달 칸은 꼭 고르게(새 일정의 처음 주기 = 연 1회 → 첫 칸만)");
    const del = audit.formFields(html, "/admin/reserve-plan/delete");
    ok(del.found && del.fields.get("month") === "2026-05", "12 삭제 폼이 보던 달을 싣는다");
    const gone = await audit.post(fx, "/admin/reserve-plan/delete", del.fields);
    ok(/[?&]month=2026-05(&|$)/.test(gone.location) && /msg=reserve_deleted/.test(gone.location), `12 삭제 뒤 보던 달로 돌아간다(${gone.location})`);
  });
  // 23·24·26. 자산 ETag, ‘전체 요약’ 주소, 달 이동의 끝
  await audit.fixture(async (fx) => {
    const res = await audit.app.fetch(new Request(`${audit.BASE}/assets/accountbook-budget-preview-v229167.js`), fx.env, audit.ctx);
    ok(res.status === 200 && res.headers.get("etag") === '"accountbook-budget-preview-v229167-js"', `23 미리보기 스크립트의 ETag = 주소의 판 번호(${res.headers.get("etag")})`);
    const mine = await audit.page(fx, `/my/settings?month=${M}&household_id=${HH}&msg=budget_saved`);
    ok(mine.status === 302 || mine.status === 303 ? /\/budgets\?/.test(mine.location) && /month=2026-08/.test(mine.location) && /msg=budget_saved/.test(mine.location) : false, `24 ‘전체 요약’ 주소는 값과 함께 예산 화면으로(${mine.status} ${mine.location})`);
    const other = await audit.page(fx, `/my/settings?household_id=00000000-0000-4000-8000-000000000999`);
    ok(other.status === 404, `24 내 가계부가 아닌 id 는 예전처럼 404(${other.status})`);
    const first = (await audit.page(fx, `/budgets?month=2000-01&household_id=${HH}`)).html;
    const last = (await audit.page(fx, `/budgets?month=2099-12&household_id=${HH}`)).html;
    ok(/<nav class="k2Month"[^>]*><a aria-disabled="true"/.test(first) && !/month=1999-12/.test(first) && /aria-disabled="true" aria-label="다음 달 없음"><\/a><\/nav>/.test(last) && !/month=2100-01/.test(last), "26 받는 범위 끝의 달 이동 화살표는 끈다(예산)");
    const rfirst = (await audit.page(fx, `/reserve-plans?month=2000-01&household_id=${HH}`)).html;
    ok(/<nav class="k2Month"[^>]*><a aria-disabled="true"/.test(rfirst) && !/month=1999-12/.test(rfirst), "26 받는 범위 끝의 달 이동 화살표는 끈다(정기)");
  });
});
}

// ════ 2부: 시안 단계 Codex 재검토 — 계획 묶음 재현 장면 ════
{
const ok = (cond, label) => okAll(cond, `2부 ${label}`);
const HH = "house-home";
const M = "2026-08";
const text = (html) => String(html || "").replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const budgetsOf = (fx) => fx.db.accountbook_budgets.filter((row) => row.household_id === HH && row.month === M);
const clearBudgets = (fx) => { fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => !(row.household_id === HH && row.month === M)); };
const clearRows = (fx) => { fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== HH || String(row.transaction_date || "").slice(0, 7) !== M); };
const path = (p, extra = "") => `${p}?month=${M}&household_id=${HH}${extra}`;
const failRefund = () => audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/rest/v1/accountbook_refund_links") ? audit.failure() : null));

await audit.withClock("2026-08-20", async () => {
  // A·B. 전체 예산 한 줄 저장은 그 한 줄만 쓴다 — 0원 수입 줄·다른 줄을 건드리지 않는다
  await audit.fixture(async (fx) => {
    clearBudgets(fx);
    fx.db.accountbook_budgets.push({ household_id: HH, month: M, category: "__total", amount: 900 }, { household_id: HH, month: M, category: "__income:stipend", amount: 0 }, { household_id: HH, month: M, category: "__income:급여", amount: 3000000 });
    const form = new URLSearchParams(audit.formFields((await audit.page(fx, path("/budgets"))).html, "/my/budget/save").fields);
    form.set("amount", "800");
    const saved = await audit.post(fx, "/my/budget/save", form);
    const rows = budgetsOf(fx);
    ok(/msg=budget_saved/.test(saved.location) && Number(rows.find((row) => row.category === "__total")?.amount) === 800 && rows.some((row) => row.category === "__income:stipend") && Number(rows.find((row) => row.category === "__income:급여")?.amount) === 3000000 && rows.length === 3, `A·B 전체 예산만 바꾸면 다른 줄(0원 수입 줄 포함)은 그대로 (${rows.map((row) => `${row.category}=${row.amount}`).join(" ")})`);
    // C. 금액 칸이 아예 없는 요청은 지우기가 아니다
    const noAmount = new URLSearchParams(audit.formFields((await audit.page(fx, path("/budgets"))).html, "/my/budget/save").fields);
    noAmount.delete("amount");
    const rejected = await audit.post(fx, "/my/budget/save", noAmount);
    ok(/err=budget_amount_invalid/.test(rejected.location) && Number(budgetsOf(fx).find((row) => row.category === "__total")?.amount) === 800, `C 금액 칸이 없는 요청은 거절하고 전체 예산은 그대로 (${rejected.location.replace(/^.*\?/, "")})`);
    const empty = new URLSearchParams(audit.formFields((await audit.page(fx, path("/budgets"))).html, "/my/budget/save").fields);
    empty.set("amount", "");
    const removed = await audit.post(fx, "/my/budget/save", empty);
    ok(/msg=budget_saved/.test(removed.location) && !budgetsOf(fx).some((row) => row.category === "__total" && Number(row.amount) > 0) && budgetsOf(fx).some((row) => row.category === "__income:stipend"), "C 금액을 비워 보내면 전체 예산 한 줄만 지운다(다른 줄 그대로)");
  });
  // F. 서버가 다시 그린 저장 띠: 남기는 줄까지 101행이면 합계 대신 오류
  await audit.fixture(async (fx) => {
    clearBudgets(fx);
    fx.db.accountbook_budgets.push({ household_id: HH, month: M, category: "__total", amount: 60000 });
    const fields = audit.formFields((await audit.page(fx, path("/budgets", "&edit=1"))).html, "/my/budget-bulk/save").fields;
    const form = new URLSearchParams();
    for (const key of ["household_id", "month", "plan_fingerprint", "budget_return"]) if (fields.get(key) != null) form.set(key, fields.get(key));
    for (let i = 1; i <= 100; i += 1) { form.append("income_name", `수입${i}`); form.append("income_amount", "1000"); }
    const res = await audit.post(fx, "/my/budget-bulk/save", form);
    const dock = (/<section class="abBudgetPreview"[\s\S]*?<\/section>/.exec(res.text) || [""])[0];
    ok(res.status === 422 && dock.includes("전체 예산 한 줄을 포함해 100행까지") && dock.includes("계산 보류") && !dock.includes("지금 입력한 계획의 합계예요"), "F 거절한 응답의 저장 띠는 합계 대신 오류를 보인다(스크립트 없이도)");
  });
  // E. 환불 차감을 못 읽은 화면: 들어오는 돈의 달성 판정을 보류한다
  await audit.fixture(async (fx) => {
    clearBudgets(fx); clearRows(fx);
    fx.db.accountbook_budgets.push({ household_id: HH, month: M, category: "__income:급여", amount: 3000000 }, { household_id: HH, month: M, category: "식비", amount: 300000 });
    fx.db.transactions.push({ id: "p2-in", household_id: HH, user_id: "user-bin", type: "income", amount: 3000000, category: "급여", memo: "월급", payment_method: "계좌", transaction_date: "2026-08-10", source: "web", raw_text: "", created_at: "2026-08-10T01:00:00.000Z" });
    fx.env.REFUND_LINKS_ENABLED = "1";
    const sure = text((await audit.page(fx, path("/budgets"))).html);
    ok(sure.includes("예상한 만큼 들어왔어요"), "E (대조) 환불 조회가 되면 수입 줄이 예상과 견준다");
    const stop = failRefund();
    let html; try { html = (await audit.page(fx, path("/budgets"))).html; } finally { stop(); }
    const t = text(html);
    ok(!t.includes("예상한 만큼 들어왔어요") && t.includes("환불 차감을 확인하지 못해 예상과 견주지 않아요") && t.includes("쓴 돈과 들어온 돈은 차감 전 금액이에요"), "E 환불 차감을 못 읽으면 수입 줄의 달성 판정을 보류하고 차감 전임을 밝힌다");
    // H. 금액 없는 안내 글에는 흐림 표식(has-won)이 없다
    ok(!/<p class="pl2Aside has-won">환불 차감을 확인하지 못했어요/.test(html) && !/<span class="pl2RowNote has-won">환불 차감을 확인하지 못해/.test(html), "H 금액 없는 안내 글에는 금액 표식(has-won)이 없다");
  });
  await audit.fixture(async (fx) => {
    const css = await (await audit.app.fetch(new Request(`${audit.BASE}/assets/ledger-v229151.css`), fx.env, audit.ctx)).text();
    ok(css.includes(".k2Big:not(.is-text) b") && css.includes(".pl2Out.has-won") && !/\.pl2 :is\(\.k2Big b,/.test(css), "H 흐림 목록은 금액 자리만(‘확인 불가’ 큰 글·금액 없는 줄 제외)");
    // I. 펼친 전체 예산 폼을 다시 접을 수 있다
    ok(!css.includes(".pl2TotalEdit[open]>summary{display:none}"), "I 전체 예산 폼의 접는 머리는 펼친 뒤에도 남는다");
    // G. 읽어 주는 합계도 예상 수입이 0 이면 차액을 말하지 않는다
    const js = await (await audit.app.fetch(new Request(`${audit.BASE}/assets/accountbook-budget-preview-v229167.js`), fx.env, audit.ctx)).text();
    // V22.9.160(V159:F-37): 저장 띠의 칸 이름·읽어 주는 글을 머리 카드와 같은 ‘계획 차액’ 으로 바꿨다(옛 ‘계획상 남는 돈’).
    ok(js.includes("계획 차액은 예상 수입을 적으면 보여요") && !js.includes("계획상 남는 돈"), "G 읽어 주는 합계의 미산정 문장");
  });
  // D. 납부·입금 일정: 주기와 저장할 달 수
  await audit.fixture(async (fx) => {
    audit.putSetting(fx, `reserve_plans:${HH}`, JSON.stringify([{ id: "rs-1", household_id: HH, name: "자동차보험", amount: 120000, type: "expense", recurrence: "annual", due_months: [8], due_day: 1, category: "보험" }]));
    const update = await audit.post(fx, "/admin/reserve-plan/update", new URLSearchParams({ household_id: HH, month: M, id: "rs-1", type: "expense", name: "자동차보험", amount: "120000", recurrence: "quarterly", due_day: "1" }));
    const stored = JSON.parse(String(audit.settingValue(fx, `reserve_plans:${HH}`) || "[]"));
    ok(/err=reserve_due_month_count/.test(update.location) && stored[0]?.recurrence === "annual", `D 주기만 분기로 바꾸고 달을 비우면 거절(${update.location.replace(/^.*\?/, "")})`);
    const padded = await audit.post(fx, "/admin/reserve-plan/create", new URLSearchParams({ household_id: HH, month: M, type: "expense", name: "재산세", amount: "1200000", recurrence: " quarterly ", due_month_1: "9", due_day: "16" }));
    ok(!/msg=reserve_saved/.test(padded.location) && !String(audit.settingValue(fx, `reserve_plans:${HH}`) || "").includes("재산세"), `D 공백이 붙은 주기 + 한 달도 저장하지 않는다(${padded.location.replace(/^.*\?/, "")})`);
    const good = await audit.post(fx, "/admin/reserve-plan/update", new URLSearchParams({ household_id: HH, month: M, id: "rs-1", type: "expense", name: "자동차보험", amount: "120000", recurrence: "quarterly", due_month_1: "2", due_month_2: "5", due_month_3: "8", due_month_4: "11", due_day: "1" }));
    ok(/msg=reserve_updated/.test(good.location), "D 네 달을 고르면 분기로 바뀐다");
    // K. 결제수단 80자
    const html = (await audit.page(fx, path("/reserve-plans", "&msg=reserve_updated"))).html;
    ok(/<input name="payment_method" list="rs2PaymentList"[^>]*maxlength="80"/.test(html), "K 일정 폼의 결제수단은 80자까지");
    // J. 일정을 못 읽어도 분류 후보 목록은 남는다(위 ‘새 정기 항목’ 폼이 쓴다)
    const stop = audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/rest/v1/accountbook_settings") && decodeURIComponent(url.search).includes("reserve_plans:") ? audit.failure() : null));
    let down; try { down = (await audit.page(fx, path("/reserve-plans"))).html; } finally { stop(); }
    ok(/<datalist id="reserveCategoryList">/.test(down) && /list="reserveCategoryList"/.test(down) && !audit.formFields(down, "/admin/reserve-plan/create").found, "J 일정을 못 읽어도 분류 후보 목록은 남는다(일정 추가 칸은 없음)");
  });
});
}

// ════ 3부: 시안 단계 Codex 처음 검토 · 재검토 — 리포트 묶음 재현 장면 ════
{

const SHOW = false;
const { fixture, withClock, page, intercept, failure } = audit;

const check = (scene, cond, message) => okAll(cond, `3부 [${scene}] ${message}`);
const show = (scene, label, value) => { if (SHOW) console.log(`     · [${scene}] ${label}: ${String(value).replace(/\s+/g, " ").slice(0, 300)}`); };

const decode = (text = "") => String(text).replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const textOf = (html = "") => decode(String(html).replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<textarea[\s\S]*?<\/textarea>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
const mainOf = (html = "") => { const a = html.indexOf("<main"), b = html.indexOf("</main>"); return a >= 0 && b > a ? html.slice(a, b) : ""; };
const shareOf = (html = "") => decode((html.match(/<textarea[^>]*id="reportShare"[^>]*>([\s\S]*?)<\/textarea>/) || [, ""])[1]);
// id 나 클래스로 여는 절 하나(다음 </section> 까지 — 표지 안의 <section class="grid"> 는 연간에만 있다).
const sectionOf = (html = "", marker = "") => { const a = html.indexOf(marker); if (a < 0) return ""; const start = html.lastIndexOf("<section", a); const end = html.indexOf("</section>", a); return html.slice(start, end < 0 ? undefined : end); };

const HH = "house-home";
const Q = `household_id=${HH}`;
const uid = (prefix, n) => `${prefix}000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const tx = (id, date, type, amount, category, memo, extra = {}) => ({ id, household_id: HH, user_id: "user-bin", type, amount, category, memo, payment_method: "국민카드", transaction_date: date, source: "my_web", raw_text: memo, created_at: `${date}T09:00:00.000Z`, ...extra });
const link = (id, expenseId, refundId, amount, at) => ({ id, household_id: HH, expense_id: expenseId, refund_id: refundId, amount, created_by: "user-bin", created_at: at });

// 환불 연결 표의 메모리 흉내(내장 조회 select=…refund:transactions!…). embed: "fail" 이면 그 조회만 503.
function refundDb(fx, links = [], { embed = "ok" } = {}) {
  fx.env.REFUND_LINKS_ENABLED = "1";
  fx.db.accountbook_refund_links = links;
  const find = (id) => fx.db.transactions.find((row) => String(row.id) === String(id)) || null;
  const pick = (row, cols) => (row ? Object.fromEntries(cols.map((col) => [col, row[col] ?? null])) : null);
  intercept(async ({ url, method }) => {
    if (url.pathname !== "/rest/v1/accountbook_refund_links" || method !== "GET") return undefined;
    if (!(url.searchParams.get("select") || "").includes("refund:transactions!")) return undefined;
    if (embed === "fail") return failure();
    // 적용분 Codex 재검토(검사): 관계(표!외래키)가 환불 연결 표의 외래키와 다르면 운영 PostgREST 처럼 PGRST200(400).
    { const refused = refundEmbedRefusalV151(url.searchParams.get("select")); if (refused) return refused; }
    const hid = String(url.searchParams.get("household_id") || "").replace(/^eq\./, "");
    const filters = url.searchParams.getAll("refund.transaction_date");
    const gte = filters.find((v) => v.startsWith("gte."))?.slice(4) || "";
    const lt = filters.find((v) => v.startsWith("lt."))?.slice(3) || "";
    const rows = (fx.db.accountbook_refund_links || [])
      .filter((l) => !hid || l.household_id === hid)
      .map((l) => ({ l, refund: find(l.refund_id), expense: find(l.expense_id) }))
      .filter(({ refund }) => refund && (!gte || refund.transaction_date >= gte) && (!lt || refund.transaction_date < lt))
      // 적용분 Codex 처음 검토(검사): 운영 PostgREST 처럼 요청의 select 에 적힌 칸만 돌려준다 — 예전에는 고정 칸을 채워, 코드가 묶음의 칸을 줄여도(refund.household_id 를 빼도) 통과했다.
      .map(({ l, refund, expense }) => {
        const shape = selectShapeV151(url.searchParams.get("select"));
        const row = Object.fromEntries(shape.top.map((col) => [col, l[col] ?? null]));
        if (shape.embeds.refund) row.refund = pick(refund, shape.embeds.refund);
        if (shape.embeds.expense) row.expense = pick(expense, shape.embeds.expense);
        return row;
      });
    return new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } });
  });
}
const scene = (clock, task) => withClock(clock, () => fixture(task));
const reports = (fx, query = "") => page(fx, `/reports?${Q}&month=2026-07${query}`);
const css = async (fx) => (await page(fx, "/assets/report-v229160.css")).html;

// ── 1. mix: 분류 몫 띠·대체 글·표가 같은 분모(전체 분류 합)를 쓴다 ─────────────────────────────────────
// 여섯 분류에 1만원씩 + 지난달 다른 분류(가전) 지출 5만원의 환불(이번 달 환급) → 모델의 몫은 분류마다 17%(1만/6만).
await scene("2026-07-16", async (fx) => {
  const E0 = uid("0e", 0), R0 = uid("0f", 0);
  fx.db.transactions = [
    tx(E0, "2026-06-20", "expense", 50000, "가전", "가전 구매"),
    ...["식비", "교통", "쇼핑", "통신비", "의료", "여가"].map((category, i) => tx(uid("0a", i + 1), `2026-07-0${i + 1}`, "expense", 10000, category, `${category} 지출`)),
    tx(R0, "2026-07-10", "income", 50000, "환급", "가전 환불"),
  ];
  refundDb(fx, [link("link-mix", E0, R0, 50000, "2026-07-10T01:00:00Z")]);
  const html = (await reports(fx)).html;
  const cats = sectionOf(html, "rp3Cats");
  const mix = (cats.match(/<div class="rp3Mix"[^>]*>[\s\S]*?<\/div>/) || [""])[0];
  const label = decode((mix.match(/aria-label="([^"]*)"/) || [, ""])[1]);
  const weights = [...mix.matchAll(/<i( class="is-rest")? style="--g:([\d.]+)"/g)].map((m) => ({ rest: !!m[1], g: Number(m[2]) }));
  const total = weights.reduce((sum, w) => sum + w.g, 0) || 1;
  const tops = weights.filter((w) => !w.rest).map((w) => Math.round(w.g / total * 100));
  const rest = weights.filter((w) => w.rest).map((w) => Math.round(w.g / total * 100));
  show("mix", "띠의 몫(%)", `상위 ${tops.join("·")} / 그 밖 ${rest.join("·") || "없음"}`);
  show("mix", "대체 글", label);
  check("mix", (label.split(", 그 밖")[0].match(/17%/g) || []).length === 5, "대체 글은 모델의 몫(분류마다 17%)을 말한다");
  check("mix", tops.length === 5 && tops.every((value) => value >= 16 && value <= 17), `띠의 상위 다섯 칸이 대체 글과 같은 몫이다(각 16~17% — 지금 ${tops.join("·")})`);
  check("mix", rest.length === 1 && rest[0] >= 15 && rest[0] <= 17, `여섯째 분류가 ‘그 밖’ 칸으로 남는다(15~17% — 지금 ${rest.join("·") || "없음"})`);
  check("mix", /그 밖 1[5-7]%/.test(label), "대체 글도 ‘그 밖’ 몫을 말한다");
  check("mix", /그 밖의 분류 10,000원 \(17%\)/.test(textOf(cats)), "표 아래에 ‘그 밖의 분류 10,000원 (17%)’ 한 줄이 있다(띠의 회색 칸이 무엇인지)");
});
// 환불이 없는 달: 분모가 순지출과 같아 예전과 같은 띠다(상위 다섯 + 그 밖).
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = ["식비", "교통", "쇼핑", "통신비", "의료", "여가"].map((category, i) => tx(uid("0a", i + 1), `2026-07-0${i + 1}`, "expense", (6 - i) * 10000, category, `${category} 지출`));
  const cats = sectionOf((await reports(fx)).html, "rp3Cats");
  const mix = (cats.match(/<div class="rp3Mix"[^>]*>[\s\S]*?<\/div>/) || [""])[0];
  const weights = [...mix.matchAll(/<i( class="is-rest")? style="--g:([\d.]+)"/g)].map((m) => Number(m[2]));
  check("mix", weights.join(",") === "286,238,190,143,95,48" && /그 밖 5%/.test(mix), `환불이 없으면 몫은 순지출 기준 그대로다(60·50·40·30·20·그 밖 10 / 210 — 지금 ${weights.join(",")})`);
});

// ── 2. refundfail: 환불 조회 실패가 지난 기간 대비 증감의 방향을 바꾸지 않는다 ───────────────────────────
// 이번 달 지출 6만원(환불 5만원 연결 → 순지출 1만원), 지난달 같은 기간 5만원. 정상: ‘40,000원 덜’. 환불 조회만 실패: 차감 전 6만원으로 ‘10,000원 더’ 가 됐다.
for (const embed of ["ok", "fail"]) {
  await scene("2026-07-16", async (fx) => {
    const E1 = uid("0e", 1), R1 = uid("0f", 1);
    fx.db.transactions = [
      tx(uid("0b", 1), "2026-06-05", "expense", 50000, "식비", "지난달 장보기"),
      tx(E1, "2026-07-03", "expense", 60000, "생활", "쿠팡 주문"),
      tx(R1, "2026-07-12", "income", 50000, "환급", "쿠팡 환불"),
    ];
    refundDb(fx, [link("link-rf", E1, R1, 50000, "2026-07-12T01:00:00Z")], { embed });
    const html = (await reports(fx)).html;
    const cover = sectionOf(html, 'id="summary"');
    const coverText = textOf(cover);
    const share = shareOf(html);
    show(`refundfail:${embed}`, "표지", coverText);
    show(`refundfail:${embed}`, "공유 글 둘째·셋째 줄", share.split("\n").slice(1, 3).join(" / "));
    if (embed === "ok") {
      check("refundfail", coverText.includes("40,000원 덜 썼어요") && cover.includes('class="rp3Cmp"'), "정상 조회: 차감 뒤 금액으로 ‘40,000원 덜 썼어요’ 와 두 줄 막대");
      check("refundfail", share.includes("40,000원 덜 썼어요"), "정상 조회: 공유 글도 같은 문장");
    } else {
      check("refundfail", !/더 썼어요|덜 썼어요/.test(coverText), "환불 조회 실패: 표지가 더·덜을 단정하지 않는다(고치기 전 ‘10,000원 더 썼어요’)");
      check("refundfail", coverText.includes("환불 차감을 확인하지 못해") && coverText.includes("차감 전"), "환불 조회 실패: 견주지 않는 까닭과 ‘차감 전 금액’ 을 적는다");
      check("refundfail", !cover.includes('class="rp3Cmp"'), "환불 조회 실패: 두 줄 막대를 그리지 않는다");
      check("refundfail", !/더 썼어요|덜 썼어요|적게/.test(share) && share.includes("환불 차감을 확인하지 못해"), "환불 조회 실패: 공유 글도 방향을 단정하지 않는다");
      check("refundfail", coverText.includes("60,000") && coverText.includes("환불 차감 확인 불가"), "환불 조회 실패: 금액은 기록 그대로(60,000원) + ‘환불 차감 확인 불가’");
    }
  });
}
// 달성 배지: 차감 전 금액으로는 ‘지난달보다 N% 적게’ 가 붙는 장면(이번 달 6만원 · 지난달 10만원)에서도 조회 실패면 배지를 붙이지 않는다.
await scene("2026-07-16", async (fx) => {
  const E1 = uid("0e", 1), R1 = uid("0f", 1);
  fx.db.transactions = [
    tx(uid("0b", 1), "2026-06-05", "expense", 100000, "식비", "지난달 장보기"),
    tx(E1, "2026-07-03", "expense", 60000, "생활", "쿠팡 주문"),
    tx(R1, "2026-07-12", "income", 50000, "환급", "쿠팡 환불"),
  ];
  refundDb(fx, [link("link-rf2", E1, R1, 50000, "2026-07-12T01:00:00Z")], { embed: "fail" });
  const html = (await reports(fx)).html;
  const badges = textOf((sectionOf(html, 'id="summary"').match(/<ul class="lrBadges"[\s\S]*?<\/ul>/) || [""])[0]);
  show("refundfail", "배지", badges || "(없음)");
  check("refundfail", !/적게/.test(badges) && !/적게/.test(shareOf(html)), "환불 조회 실패: ‘N% 적게’ 배지를 화면과 공유 글에 붙이지 않는다");
});

// ── 3. annualfuture: 연간 표지가 오늘 뒤 날짜의 수입을 이미 들어온 돈으로 말하지 않는다 ────────────────────
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0c", 1), "2026-12-25", "income", 1000000, "급여", "연말 상여")];
  const html = (await page(fx, `/annual?${Q}&year=2026`)).html;
  const cover = sectionOf(html, "rp3Cover");
  const coverText = textOf(html.slice(html.indexOf("rp3Cover"), html.indexOf("rp3Top6")));
  show("annualfuture", "표지", coverText);
  check("annualfuture", !coverText.includes("지금까지"), "오늘 뒤 날짜 기록이 든 해를 ‘지금까지’ 라고 하지 않는다");
  check("annualfuture", !coverText.includes("들어왔고"), "오늘 뒤 날짜 수입을 ‘들어왔고’ 라고 하지 않는다");
  check("annualfuture", /오늘 뒤 날짜[^.]*1,000,000원/.test(coverText), "오늘 뒤 날짜 수입 1,000,000원이 들어 있다고 알린다");
  check("annualfuture", cover.length > 0 && coverText.includes("1,000,000"), "합계는 그대로다(연간 수입 1,000,000원)");
});
// 오늘 뒤 날짜 기록이 없으면 예전 말투 그대로.
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0c", 2), "2026-07-01", "income", 1000000, "급여", "월급"), tx(uid("0c", 3), "2026-07-03", "expense", 300000, "식비", "장보기")];
  const html = (await page(fx, `/annual?${Q}&year=2026`)).html;
  const coverText = textOf(html.slice(html.indexOf("rp3Cover"), html.indexOf("rp3Top6")));
  check("annualfuture", coverText.includes("2026년 지금까지") && /수입 1,000,000원 가운데 300,000원 ?을 썼어요\./.test(coverText) && !coverText.includes("오늘 뒤 날짜"), "오늘 뒤 날짜 기록이 없으면 ‘지금까지’ 와 ‘… 가운데 …을 썼어요’ 그대로");
});

// ── 4. weekfail: 달을 걸친 주의 기록을 일부만 읽었으면 지난 고정비를 0원·없음이라 하지 않는다 ───────────────
// 6/29~7/5 주(7월 화면의 첫 주). 6/30 정기 월세 60만원. 앞 달까지 읽는 조회(5/1부터)만 실패 → 7월 기록만 남는다.
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [
    tx(uid("0d", 1), "2026-06-30", "expense", 600000, "주거/관리", "월세", { source: "recurring", raw_text: "recurring:rule-rent:2026-06" }),
    tx(uid("0d", 2), "2026-07-02", "expense", 12000, "식비", "점심"),
  ];
  intercept(({ url }) => (url.pathname.endsWith("/transactions") && decodeURIComponent(url.search).includes("2026-05-01") ? failure() : undefined));
  const html = (await reports(fx, "&range=week&week=2026-06-29")).html;
  const fixed = textOf(sectionOf(html, 'id="fixed"'));
  const cover = textOf(sectionOf(html, 'id="summary"'));
  show("weekfail", "표지", cover);
  show("weekfail", "고정비와 구독", fixed);
  check("weekfail", cover.includes("일부 날짜를 불러오지 못해"), "장면 확인: 표지는 일부 날짜를 못 읽었다고 한다");
  check("weekfail", !fixed.includes("자동 기록된 지출이 없어요") && !/정기 지출 0원/.test(fixed), "고정비를 ‘0원’·‘자동 기록된 지출이 없어요’ 라고 단정하지 않는다");
  check("weekfail", /이 기간에 기록된 정기 지출 확인 불가/.test(fixed), "이 기간의 정기 지출은 ‘확인 불가’ 라고 적는다");
  // 더 찾은 것(hideblur): 금액 가리기의 첫 그림 흐림은 금액을 싼 자리만 풀린다 — ‘확인 불가’ 글이 든 자리가 흐림 목록에 있으면 계속 흐리다.
  const sheet = await css(fx);
  const blur = (sheet.match(/html\[data-ab-hide-amounts\] \.rp3 :is\(([^{]*)\):not\(\[data-ab-private-ready\]\)\{filter:blur/) || [, ""])[1];
  show("hideblur", "첫 그림 흐림 목록", blur);
  check("hideblur", blur.length > 0 && !/(^|,)\.k2Big b(,|$)/.test(blur) && /\.k2Big:not\(\.is-text\) b/.test(blur), "글자 큰 숫자(‘확인 불가’ — .k2Big.is-text)는 첫 그림 흐림 목록에서 뺀다");
  check("hideblur", !/(^|,)\.rp3Sub b(,|$)/.test(blur) && /\.rp3Sub b\.has-won/.test(blur) && /정기 지출 <b>확인 불가<\/b>/.test(html), "‘확인 불가’ 가 드는 작은 제목의 값은 금액일 때만 가리기 표식(has-won)을 단다");
});

// ── 5·6. weekend / avgline: 주말 비중은 같은 기준끼리 나누고, 막대와 평균선의 기준이 다르면 한 줄 적는다 ──────────
// 토요일(7/4) 지출 6만원 + 그 지출의 환불 5만원(7/10) → 순지출 1만원. 고치기 전: 주말 비중 600%(6만 ÷ 1만).
await scene("2026-07-16", async (fx) => {
  const E1 = uid("0e", 1), R1 = uid("0f", 1);
  fx.db.transactions = [tx(E1, "2026-07-04", "expense", 60000, "생활", "주말 장보기"), tx(R1, "2026-07-10", "income", 50000, "환급", "장보기 환불")];
  refundDb(fx, [link("link-we", E1, R1, 50000, "2026-07-10T01:00:00Z")]);
  const html = (await reports(fx)).html;
  const pattern = textOf(sectionOf(html, 'id="pattern"'));
  const daily = textOf(sectionOf(html, 'id="daily"'));
  show("weekend", "생활 패턴 첫 줄", pattern.slice(0, 160));
  show("avgline", "날짜별 지출", daily);
  const weekendShare = Number((pattern.match(/주말 비중 (\d+)%/) || [, "-1"])[1]);
  check("weekend", weekendShare === 100, `주말 비중이 100% 를 넘지 않는다(주말에만 썼으니 100% — 지금 ${weekendShare}%)`);
  check("avgline", daily.includes("하루 평균 625원"), "장면 확인: 점선은 표지와 같은 차감 뒤 하루 평균(625원)이다");
  check("avgline", daily.includes("막대는 결제일 지출, 점선은 환불 차감 뒤 하루 평균"), "환불 차감이 있는 기간에는 막대와 점선의 기준을 한 줄 적는다");
});
// 차감이 없으면 두 기준이 같으니 적지 않고, 주말 비중은 예전과 같은 값이다(토 6만 + 월 4만 → 60%).
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0a", 1), "2026-07-04", "expense", 60000, "생활", "주말 장보기"), tx(uid("0a", 2), "2026-07-06", "expense", 40000, "식비", "점심")];
  const html = (await reports(fx)).html;
  check("avgline", !textOf(sectionOf(html, 'id="daily"')).includes("막대는 결제일 지출"), "차감이 없는 기간에는 기준 줄을 적지 않는다");
  check("weekend", textOf(sectionOf(html, 'id="pattern"')).includes("주말 비중 60%"), "차감이 없으면 주말 비중은 예전과 같다(60%)");
});

// ── 7. zeroprev / zeroannual: 기록 유무는 건수로, 0원은 금액으로 ────────────────────────────────────────
// 지난달 같은 기간 지출 1만원을 전액 환불(순지출 0원). 고치기 전: ‘지난달 같은 기간 기록이 없어 비교하지 않아요’.
await scene("2026-07-16", async (fx) => {
  const E1 = uid("0e", 1), R1 = uid("0f", 1);
  fx.db.transactions = [
    tx(E1, "2026-06-05", "expense", 10000, "식비", "지난달 점심"),
    tx(R1, "2026-06-10", "income", 10000, "환급", "점심 환불"),
    tx(uid("0a", 1), "2026-07-03", "expense", 30000, "식비", "이번 달 장보기"),
  ];
  refundDb(fx, [link("link-zp", E1, R1, 10000, "2026-06-10T01:00:00Z")]);
  const html = (await reports(fx)).html;
  const cover = sectionOf(html, 'id="summary"');
  const coverText = textOf(cover);
  show("zeroprev", "표지", coverText);
  check("zeroprev", !coverText.includes("기록이 없어 비교하지 않아요"), "기록이 있는 지난 기간(환불로 0원)을 ‘기록이 없어’ 라고 하지 않는다");
  check("zeroprev", coverText.includes("30,000원 더 썼어요") && !/더 썼어요 \(/.test(coverText), "금액으로 견주고(30,000원 더), 0원으로 나눌 수 없는 증감률은 적지 않는다");
  check("zeroprev", /<div class="is-prev">[\s\S]*?<b>0원<\/b>/.test(cover), "두 줄 막대에 지난 기간 0원을 보인다");
  check("zeroprev", !/적게|Infinity|NaN/.test(coverText), "0원으로 나눈 비율·배지가 없다");
});
// 지난 기간에 기록이 아예 없으면 예전 문장 그대로.
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0a", 1), "2026-07-03", "expense", 30000, "식비", "이번 달 장보기")];
  const coverText = textOf(sectionOf((await reports(fx)).html, 'id="summary"'));
  check("zeroprev", coverText.includes("지난달 같은 기간(1~16일) 기록이 없어 비교하지 않아요."), "지난 기간에 기록이 없으면 ‘기록이 없어 비교하지 않아요’ 그대로");
});
// 연간: 0원 기록 한 건뿐인 해. 고치기 전: ‘이 해에는 아직 기록이 없어요’ 와 ‘기록 있는 1개월’ 이 한 화면에.
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0a", 9), "2026-03-05", "expense", 0, "식비", "0원 기록")];
  const html = (await page(fx, `/annual?${Q}&year=2026`)).html;
  const coverText = textOf(html.slice(html.indexOf("rp3Cover"), html.indexOf("rp3Top6")));
  show("zeroannual", "표지", coverText);
  check("zeroannual", coverText.includes("기록 있는 1개월"), "장면 확인: 밑줄 값은 ‘기록 있는 1개월’ 이다");
  check("zeroannual", !/기록이 없어요/.test(coverText), "기록이 있는 해를 ‘기록이 없어요’ 라고 하지 않는다");
});
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [];
  const html = (await page(fx, `/annual?${Q}&year=2026`)).html;
  check("zeroannual", textOf(html.slice(html.indexOf("rp3Cover"), html.indexOf("rp3Top6"))).includes("이 해에는 아직 기록이 없어요."), "기록이 한 건도 없는 해는 예전 문장 그대로");
});

// ── 8. print: PDF 에 반복 지출 후보와 비교 기준이 남는다 ────────────────────────────────────────────────
await scene("2026-07-16", async (fx) => {
  const sheet = await css(fx);
  const printBlocks = [...sheet.matchAll(/@media print\{((?:[^{}]|\{[^{}]*\})*)\}/g)].map((m) => m[1]).join("\n");
  const hidden = [...printBlocks.matchAll(/([^{}]+)\{[^{}]*display:none!important[^{}]*\}/g)].map((m) => m[1]).join(",");
  show("print", "인쇄에서 감추는 선택자", hidden);
  check("print", printBlocks.length > 0 && !/\.rp3Fold\b/.test(hidden) && !/\.rp3Basis\b/.test(hidden), "인쇄 규칙이 반복 지출 후보(.rp3Fold)·비교 기준(.rp3Basis)을 통째로 감추지 않는다");
  check("print", /\.rp3Target\b/.test(hidden) && /\.rp3Bar\b/.test(hidden), "카드 목표 편집 폼(.rp3Target)·기간 고르기 같은 조작 요소는 인쇄에서 감춘다");
  check("print", /::details-content\{[^}]*content-visibility:visible/.test(printBlocks), "스크립트가 없어도 접힌 본문이 인쇄되게 ::details-content 규칙이 있다(아는 브라우저)");
  // 석 달째 같은 날 나간 지출(넷플릭스) → 반복 지출 후보 한 건.
  fx.db.transactions = ["2026-05-15", "2026-06-15", "2026-07-15"].map((date, i) => tx(uid("0a", i + 1), date, "expense", 13500, "구독", "넷플릭스"));
  const html = (await reports(fx)).html;
  const tail = html.slice(html.indexOf("</main>"));
  check("print", /function reportPageMainV229151\(\)/.test(tail) && /beforeprint/.test(tail) && /afterprint/.test(tail) && /rp3Target/.test(tail), "인쇄 전에 접힌 곳(목표 폼 빼고)을 펴고 뒤에 되돌리는 스크립트가 실린다(/reports)");
  const fixedHtml = sectionOf(html, 'id="fixed"');
  const fold = (fixedHtml.match(/<details class="rp3Fold">[\s\S]*?<\/details>/) || [""])[0];
  show("print", "반복 지출 후보", textOf(fold));
  check("print", fold.includes("반복으로 보이는 지출 1건") && fold.includes("넷플릭스") && !/noPrint/.test(fixedHtml), "반복 지출 후보는 인쇄에서 빼는 표식(noPrint) 없이 본문에 있다");
  const annual = (await page(fx, `/annual?${Q}&year=2026`)).html;
  check("print", /function reportPageMainV229151\(\)/.test(annual.slice(annual.indexOf("</main>"))), "연간 화면에도 같은 스크립트가 실린다(월별 표)");
});

// ── 9. annualtable: 연간 그래프의 월별 금액을 표로도 주고, 막대의 title 에 금액을 두지 않는다 ─────────────────
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [
    tx(uid("0a", 1), "2026-03-05", "expense", 120000, "식비", "3월 장보기"),
    tx(uid("0a", 2), "2026-07-01", "income", 3380000, "급여", "월급"),
    tx(uid("0a", 3), "2026-07-03", "expense", 754600, "식비", "7월 장보기"),
  ];
  const html = (await page(fx, `/annual?${Q}&year=2026`)).html;
  const main = mainOf(html);
  const months = (main.match(/<div class="rp3Months"[\s\S]*?<\/div>/) || [""])[0];
  const table = (main.match(/<details class="[^"]*rp3MonthTable[^"]*"[\s\S]*?<\/details>/) || [""])[0];
  show("annualtable", "막대 묶음 머리", months.slice(0, 220));
  show("annualtable", "월별 표", textOf(table).slice(0, 260));
  check("annualtable", months.length > 0 && !/title="[^"]*\d원/.test(months), "막대의 title 에 금액이 없다(금액 가리기와 어긋나지 않게)");
  check("annualtable", !/aria-label="[^"]*\d원/.test(months), "막대 묶음의 대체 글에도 금액을 싣지 않는다(표가 같은 값을 준다)");
  check("annualtable", table.length > 0 && !/<details[^>]*\sopen/.test(table) && /<summary>[^<]*월별/.test(table), "접힌 월별 표가 있다");
  check("annualtable", (table.match(/<tr>/g) || []).length === 13 && />3월<\/th><td>0원<\/td><td>120,000원<\/td>/.test(table) && />7월<\/th><td>3,380,000원<\/td><td>754,600원<\/td>/.test(table), "표에 열두 달의 수입·지출이 ‘N원’ 글자로 들어 있다(공용 금액 가리기가 싸는 꼴)");
  const sheet = await css(fx);
  const forced = (sheet.match(/@media \(forced-colors:active\)\{((?:[^{}]|\{[^{}]*\})*)\}/) || [, ""])[1];
  show("annualtable", "강제 색 규칙", forced.slice(0, 400));
  check("annualtable", /\.rp3Months i\.isIn\{[^}]*(border|outline)[^}]*\}/.test(forced), "강제 색 모드에서 수입 막대는 테두리(빈 막대)로 지출과 모양이 다르다");
  check("annualtable", /html\[data-ab-hide-amounts\][^{]*rp3MonthTable/.test(sheet), "월별 표의 금액 칸도 첫 그림 가리기 목록에 있다");
});

// ── 9′. dailytable: 같은 문제가 날짜별 막대에도 있었다(막대의 title 에만 그날 금액) — 함께 고쳤다 ───────────────────
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0a", 1), "2026-07-04", "expense", 60000, "생활", "주말 장보기"), tx(uid("0a", 2), "2026-07-06", "expense", 40000, "식비", "점심"), tx(uid("0a", 3), "2026-07-06", "expense", 5000, "카페/간식", "커피")];
  const html = (await reports(fx)).html;
  const daily = sectionOf(html, 'id="daily"');
  const bars = (daily.match(/<div class="lrBars"[\s\S]*?<\/div>/) || [""])[0];
  const table = (daily.match(/<details class="[^"]*rp3DayTable[^"]*"[\s\S]*?<\/details>/) || [""])[0];
  show("dailytable", "막대 묶음 머리", bars.slice(0, 260));
  show("dailytable", "날짜별 표", textOf(table));
  check("dailytable", bars.length > 0 && !/title="[^"]*\d원/.test(bars) && !/aria-label="[^"]*\d원/.test(bars), "날짜별 막대의 title·대체 글에 금액이 없다");
  check("dailytable", table.length > 0 && !/<details[^>]*\sopen/.test(table) && (table.match(/<tr>/g) || []).length === 3 && />7\/4\(토\)<\/th><td>60,000원<\/td>/.test(table) && />7\/6\(월\)<\/th><td>45,000원<\/td>/.test(table), "접힌 ‘날짜별 금액 보기’ 표에 지출한 날의 금액이 ‘N원’ 글자로 들어 있다");
  check("dailytable", textOf(daily).includes("지출이 큰 날: 7/4(토) 60,000원 · 7/6(월) 45,000원"), "‘지출이 큰 날’ 한 줄은 그대로다(글이라 금액 가리기가 싼다)");
  const sheet = await css(fx);
  check("dailytable", /html\[data-ab-hide-amounts\][^{]*rp3DayTable td/.test(sheet), "날짜별 표의 금액 칸도 첫 그림 가리기 목록에 있다");
});

// ── 10. sharefold: 공유 문구는 접혀 있고, 접힌 채로 복사된다 ────────────────────────────────────────────
await scene("2026-07-16", async (fx) => {
  const html = (await reports(fx)).html;
  const card = sectionOf(html, "rp3Share");
  const peek = (card.match(/<details[^>]*>[\s\S]*?<\/details>/) || [""])[0];
  show("sharefold", "공유 카드 짜임", card.replace(/<textarea[\s\S]*?<\/textarea>/, "<textarea…>").replace(/\s+/g, " ").slice(0, 420));
  check("sharefold", peek.includes('id="reportShare"') && !/^<details[^>]*\sopen/.test(peek), "공유 문구 칸(#reportShare)은 접힌 details 안에 있다(금액 가리기를 켠 화면에 원문 금액이 그대로 보이지 않게)");
  check("sharefold", /<summary>[^<]*미리 보기/.test(peek), "여는 줄 이름은 ‘문구 미리 보기’ 다");
  check("sharefold", card.includes('id="copyReport"') && !peek.includes('id="copyReport"'), "[문구 복사] 단추는 접힌 곳 밖에 있다");
  const tail = html.slice(html.indexOf("</main>"));
  const helperAt = tail.indexOf("function reportPageMainV229151()");
  const copyAt = tail.indexOf("function livingReportCopyMain()");
  const helper = helperAt >= 0 && copyAt > helperAt ? tail.slice(helperAt, copyAt) : "";
  check("sharefold", helper.includes("reportShare") && helper.includes("copyReport") && helper.includes("직접 복사") && /\.open\s*=\s*true/.test(helper), "복사가 막혀 ‘직접 복사’ 로 넘어가면 문구 칸을 펴 주는 스크립트가 복사 스크립트 앞에 실린다");
  check("sharefold", copyAt >= 0 && tail.slice(copyAt).includes('document.getElementById("copyReport")') && tail.slice(copyAt).includes('document.getElementById("reportShare")'), "복사 스크립트(livingReportCopyMain)는 그대로 #copyReport·#reportShare 에 기댄다");
  check("sharefold", shareOf(html).includes("생활비 리포트") && shareOf(html).includes("지출 "), "접힌 칸 안의 공유 문구는 그대로 들어 있다");
});

// ── 11. autostatus: 자동 생성 설정을 못 읽었으면 생성 상태도 ‘확인 불가’ ───────────────────────────────────
await scene("2026-07-16", async (fx) => {
  intercept(({ url }) => (url.pathname.includes("/rest/v1/accountbook_settings") && String(url.searchParams.get("key") || "").startsWith("in.(") ? failure() : undefined));
  const html = (await reports(fx)).html;
  const auto = textOf(sectionOf(html, "rp3Auto"));
  show("autostatus", "자동 생성 설정", auto);
  check("autostatus", auto.includes("설정을 확인할 수 없어 변경할 수 없습니다"), "장면 확인: 설정을 못 읽어 폼 대신 안내가 나온다");
  check("autostatus", /생성 상태: 확인 불가/.test(auto) && !/주간 대기|월간 대기/.test(auto), "생성 상태를 ‘주간 대기 · 월간 대기’ 가 아니라 ‘확인 불가’ 로 적는다");
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════
// Codex 재검토(review-2) 지적 다섯 — 장면 이름 앞에 r2-. 고치기 전 커밋(993ebc71)에서는 떨어지고 고친 뒤 통과한다.
//   r2-zeroprev0(22) · r2-annualcount(18·22·24) · r2-bothfail(17) · r2-copyrestore(25) · r2-snapshot(26)
//   스스로 더 찾아 고친 것: r2-zerocats(전액 환불·0원 기록뿐인 기간의 분류 표가 ‘분류할 지출 기록이 없습니다’)
// ════════════════════════════════════════════════════════════════════════════════════════════════════════

// ── r2-zeroprev0: 지난 기간의 0원 지출 기록은 ‘기록 없음’ 이 아니다(건수는 금액과 따로 센다) ────────────────────
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0a", 1), "2026-06-05", "expense", 0, "식비", "0원 기록"), tx(uid("0a", 2), "2026-07-03", "expense", 1250, "식비", "이번 달 간식")];
  const html = (await reports(fx)).html;
  const cover = sectionOf(html, 'id="summary"');
  const coverText = textOf(cover);
  const share = shareOf(html);
  show("r2-zeroprev0", "표지", coverText);
  show("r2-zeroprev0", "공유 글 셋째 줄", share.split("\n")[2]);
  check("r2-zeroprev0", !coverText.includes("기록이 없어 비교하지 않아요") && !share.includes("기록이 없어 비교하지 않아요"), "지난달에 0원 지출 기록이 있으면 표지·공유 글이 ‘기록이 없어 비교하지 않아요’ 라고 하지 않는다");
  check("r2-zeroprev0", coverText.includes("1,250원 더 썼어요") && !/더 썼어요 \(/.test(coverText) && share.includes("1,250원 더 썼어요."), "0원과 견줘 ‘1,250원 더 썼어요’(증감률 없이)");
  check("r2-zeroprev0", /<div class="is-prev">[\s\S]*?<b>0원<\/b>/.test(cover), "두 줄 막대의 지난 기간은 0원");
});
// 지난 기간에 수입 기록만 있으면(지출 기록 0건) 예전 문장 그대로다.
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0a", 1), "2026-06-05", "income", 50000, "부수입", "중고 판매"), tx(uid("0a", 2), "2026-07-03", "expense", 1250, "식비", "이번 달 간식")];
  check("r2-zeroprev0", textOf(sectionOf((await reports(fx)).html, 'id="summary"')).includes("지난달 같은 기간(1~16일) 기록이 없어 비교하지 않아요."), "지난 기간에 지출 기록이 한 건도 없으면 ‘기록이 없어 비교하지 않아요’ 그대로");
});

// ── r2-zerocats(스스로 찾음 — 22 와 같은 갈래): 지출 기록이 있는데 분류 금액이 모두 0원이면 ‘분류할 지출 기록이 없습니다’ 라고 하지 않는다 ──
await scene("2026-07-16", async (fx) => {
  const E1 = uid("0e", 1), R1 = uid("0f", 1);
  fx.db.transactions = [tx(E1, "2026-07-03", "expense", 10000, "식비", "점심"), tx(R1, "2026-07-10", "income", 10000, "환급", "점심 환불")];
  refundDb(fx, [link("link-zc", E1, R1, 10000, "2026-07-10T01:00:00Z")]);
  const html = (await reports(fx)).html;
  const catsText = textOf(sectionOf(html, "rp3Cats"));
  show("r2-zerocats", "지출 상위 분류", catsText);
  check("r2-zerocats", /기록 2건 지출 1 · 수입 1/.test(textOf(sectionOf(html, 'id="summary"'))), "장면 확인: 밑줄 값은 지출 기록 1건이라고 한다(전액 환불로 0원)");
  check("r2-zerocats", !catsText.includes("분류할 지출 기록이 없습니다") && catsText.includes("지출 기록은 있지만 분류별 금액이 모두 0원이에요."), "분류 표가 ‘분류할 지출 기록이 없습니다’ 대신 기록은 있고 금액이 0원이라고 한다");
});
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [];
  check("r2-zerocats", textOf(sectionOf((await reports(fx)).html, "rp3Cats")).includes("분류할 지출 기록이 없습니다."), "지출 기록이 한 건도 없으면 공용 표의 문장 그대로");
});

// ── r2-annualcount: 연간 표지·그래프 대체 글·월별 표가 같은 ‘기록 있음’ 을 말한다(건수 기준) ─────────────────────
const annualCover = async (fx) => { const html = (await page(fx, `/annual?${Q}&year=2026`)).html; const main = mainOf(html); return { html, main, coverText: textOf(html.slice(html.indexOf("rp3Cover"), html.indexOf("rp3Top6"))), label: decode(((main.match(/<div class="rp3Months"[^>]*aria-label="([^"]*)"/) || [, ""])[1])), table: (main.match(/<details class="[^"]*rp3MonthTable[^"]*"[\s\S]*?<\/details>/) || [""])[0] }; };
// (가) 7월 지출 0원 한 건: 표지는 기록이 있다고 하는데 그래프 대체 글은 ‘기록이 있는 달이 없어요’, 월별 표도 없었다.
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0a", 1), "2026-07-05", "expense", 0, "식비", "0원 기록")];
  const a = await annualCover(fx);
  show("r2-annualcount", "(가) 표지", a.coverText);
  show("r2-annualcount", "(가) 그래프 대체 글", a.label);
  check("r2-annualcount", a.coverText.includes("기록은 있지만 수입과 지출이 모두 0원이에요."), "(가) 장면 확인: 표지는 기록이 있다고 한다");
  check("r2-annualcount", !a.label.includes("기록이 있는 달이 없어요") && /기록이 있는 달은 7월/.test(a.label), "(가) 그래프 대체 글도 7월에 기록이 있다고 한다");
  check("r2-annualcount", (a.table.match(/<tr>/g) || []).length === 13 && />7월<\/th><td>0원<\/td><td>0원<\/td>/.test(a.table), "(가) 월별 표가 있다(7월 0원 · 0원)");
});
// (나) 거기에 12월(오늘 뒤) 수입 100만원을 더하면 ‘지출 기록은 없어요’ 가 됐다 — 지출 기록(0원)이 있다.
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0a", 1), "2026-07-05", "expense", 0, "식비", "0원 기록"), tx(uid("0a", 2), "2026-12-25", "income", 1000000, "급여", "연말 상여")];
  const a = await annualCover(fx);
  show("r2-annualcount", "(나) 표지", a.coverText);
  check("r2-annualcount", !a.coverText.includes("지출 기록은 없어요") && /지출은 0원/.test(a.coverText), "(나) 지출 기록(0원)이 있는 해를 ‘지출 기록은 없어요’ 라고 하지 않는다(‘지출은 0원’)");
  check("r2-annualcount", /기록이 있는 달은 7월·12월/.test(a.label), "(나) 그래프 대체 글은 7월·12월");
});
// 수입 쪽도 같다: 0원 수입 기록이 있는 해에 ‘수입 기록 없이’ 라고 하지 않는다.
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0a", 1), "2026-07-01", "income", 0, "부수입", "0원 수입"), tx(uid("0a", 2), "2026-07-03", "expense", 30000, "식비", "장보기")];
  const a = await annualCover(fx);
  show("r2-annualcount", "수입 0원 표지", a.coverText);
  check("r2-annualcount", !a.coverText.includes("수입 기록 없이") && /수입은 0원/.test(a.coverText), "0원 수입 기록이 있는 해를 ‘수입 기록 없이’ 라고 하지 않는다(‘수입은 0원’)");
});
// (다) 오늘 뒤 날짜의 0원 기록만 있는 해: ‘지금까지’ 가 남았다.
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [tx(uid("0a", 1), "2026-12-25", "expense", 0, "식비", "미리 적은 0원")];
  const a = await annualCover(fx);
  show("r2-annualcount", "(다) 표지", a.coverText);
  check("r2-annualcount", !a.coverText.includes("지금까지") && a.coverText.includes("2026년 날짜로 적은 기록"), "(다) 오늘 뒤 날짜 기록(0원)만 있어도 ‘지금까지’ 라고 하지 않는다");
  check("r2-annualcount", /기록이 있는 달은 12월/.test(a.label) && a.table.length > 0, "(다) 그래프 대체 글·월별 표도 12월 기록을 안다");
});
// 기록이 한 건도 없는 해, 오늘 뒤 기록이 없는 해는 예전 말 그대로.
await scene("2026-07-16", async (fx) => {
  fx.db.transactions = [];
  const none = await annualCover(fx);
  check("r2-annualcount", none.coverText.includes("이 해에는 아직 기록이 없어요.") && none.label.includes("기록이 있는 달이 없어요") && none.table === "", "기록이 한 건도 없으면 표지·대체 글·표(없음)가 모두 ‘기록 없음’");
  fx.db.transactions = [tx(uid("0c", 2), "2026-07-01", "income", 1000000, "급여", "월급"), tx(uid("0c", 3), "2026-07-03", "expense", 300000, "식비", "장보기")];
  const usual = await annualCover(fx);
  check("r2-annualcount", usual.coverText.includes("2026년 지금까지") && /수입 1,000,000원 가운데 300,000원 ?을 썼어요\./.test(usual.coverText) && /월 평균 지출 · 기록 있는 1개월/.test(usual.coverText), "오늘 뒤 기록이 없는 보통 해는 ‘지금까지’·‘… 가운데 …을 썼어요’·‘기록 있는 1개월’ 그대로");
});

// ── r2-bothfail: 이력 조회와 환불 조회가 함께 실패해도 금액 옆에 ‘차감 전’ 기준이 남는다 ─────────────────────────
// 이번 달 지출 6만원(환불 5만원 연결). 앞 달까지 읽는 조회(5/1부터)와 환불 조회를 함께 실패시킨다.
for (const history of ["ok", "fail"]) {
  await scene("2026-07-16", async (fx) => {
    const E1 = uid("0e", 1), R1 = uid("0f", 1);
    fx.db.transactions = [tx(uid("0b", 1), "2026-06-05", "expense", 50000, "식비", "지난달 장보기"), tx(E1, "2026-07-03", "expense", 60000, "생활", "쿠팡 주문"), tx(R1, "2026-07-12", "income", 50000, "환급", "쿠팡 환불")];
    refundDb(fx, [link("link-bf", E1, R1, 50000, "2026-07-12T01:00:00Z")], { embed: "fail" });
    if (history === "fail") intercept(({ url }) => (url.pathname.endsWith("/transactions") && decodeURIComponent(url.search).includes("2026-05-01") ? failure() : undefined));
    const html = (await reports(fx)).html;
    const cover = sectionOf(html, 'id="summary"');
    const big = textOf((cover.match(/<p class="k2Big[^"]*">[\s\S]*?<\/p>/) || [""])[0]);
    const spendLine = shareOf(html).split("\n").find((line) => line.startsWith("지출 ")) || "";
    show(`r2-bothfail:${history}`, "큰 숫자 줄", big);
    show(`r2-bothfail:${history}`, "공유 글 지출 줄", spendLine);
    if (history === "fail") check("r2-bothfail", textOf(cover).includes("이전 기록을 불러오지 못해 비교할 수 없어요.") && spendLine.includes("이전 기록을 불러오지 못해"), "장면 확인: 문장은 이력 실패를 말한다");
    check("r2-bothfail", /60,000\s*원/.test(big) && big.includes("차감 전"), `이력 조회 ${history === "fail" ? "실패" : "정상"} + 환불 조회 실패: 표지의 큰 숫자 바로 옆에 ‘차감 전’ 을 적는다`);
    check("r2-bothfail", /^지출 60,000원 \([^)]*차감 전[^)]*\)/.test(spendLine), `이력 조회 ${history === "fail" ? "실패" : "정상"} + 환불 조회 실패: 공유 글의 금액 바로 옆에도 ‘차감 전’ 을 적는다`);
  });
}
// 환불 조회가 되면(차감 반영) ‘차감 전’ 표식이 없다.
await scene("2026-07-16", async (fx) => {
  const E1 = uid("0e", 1), R1 = uid("0f", 1);
  fx.db.transactions = [tx(E1, "2026-07-03", "expense", 60000, "생활", "쿠팡 주문"), tx(R1, "2026-07-12", "income", 50000, "환급", "쿠팡 환불")];
  refundDb(fx, [link("link-bf2", E1, R1, 50000, "2026-07-12T01:00:00Z")]);
  const html = (await reports(fx)).html;
  check("r2-bothfail", !textOf(sectionOf(html, 'id="summary"')).includes("차감 전") && !shareOf(html).includes("차감 전") && shareOf(html).includes("지출 10,000원 (환불 차감 50,000원 반영)"), "환불 조회가 되면 ‘차감 전’ 표식 없이 차감 반영 금액 그대로");
});

// ── r2-copyrestore: 대체 복사(execCommand)가 성공하면 미리 보기를 다시 접는다 ─────────────────────────────────
// 화면에 실린 두 스크립트(reportPageMainV229151 · livingReportCopyMain)를 그대로 꺼내 작은 가짜 DOM 에서 돌린다.
async function copyRun(html, { clipboard = "none", execOk = true, openBefore = false } = {}) {
  const tail = html.slice(html.indexOf("</main>"));
  const scripts = [...tail.matchAll(/<script>\((function (?:reportPageMainV229151|livingReportCopyMain)\(\)[\s\S]*?)\)\(\);<\/script>/g)].map((m) => m[1]);
  const observers = [], clicks = [];
  const peek = { open: openBefore, classList: { contains: () => false }, closest: () => null };
  const button = { text: "문구 복사", get textContent() { return this.text; }, set textContent(value) { this.text = value; queueMicrotask(() => observers.forEach((notify) => notify([]))); }, addEventListener(type, fn) { if (type === "click") clicks.push(fn); } };
  const text = { value: "공유 글 원문", selected: false, focus() {}, select() { this.selected = true; }, closest: (selector) => (selector === "details" ? peek : null) };
  const sandbox = {
    document: { querySelector: (selector) => (selector === "main.rp3" ? { querySelectorAll: () => [] } : null), getElementById: (id) => (id === "copyReport" ? button : id === "reportShare" ? text : null), execCommand: () => execOk },
    window: { addEventListener() {} },
    navigator: clipboard === "none" ? {} : { clipboard: { writeText: clipboard === "ok" ? async () => {} : async () => { throw new Error("denied"); } } },
    MutationObserver: class { constructor(notify) { this.notify = notify; } observe() { observers.push(this.notify); } },
    queueMicrotask, setTimeout, Promise, Error, Array,
  };
  const vm = await import("node:vm");
  const context = vm.createContext(sandbox);
  for (const code of scripts) vm.runInContext(`(${code})();`, context);
  await Promise.all(clicks.map((fn) => fn()));
  await new Promise((done) => setTimeout(done, 30));
  return { scripts: scripts.length, listeners: clicks.length, open: peek.open, label: button.text, selected: text.selected };
}
await scene("2026-07-16", async (fx) => {
  const html = (await reports(fx)).html;
  const fallbackOk = await copyRun(html, { clipboard: "none", execOk: true });
  show("r2-copyrestore", "API 없음 · 대체 복사 성공", JSON.stringify(fallbackOk));
  check("r2-copyrestore", fallbackOk.scripts === 2 && fallbackOk.listeners === 2, "장면 확인: 두 스크립트가 실리고 단추 누름을 둘 다 듣는다");
  check("r2-copyrestore", fallbackOk.label === "복사됨" && fallbackOk.open === false, "클립보드 API 가 없고 대체 복사가 성공하면 ‘복사됨’ 뒤 미리 보기를 다시 접는다(원문 금액이 열린 채 남지 않게)");
  const fallbackFail = await copyRun(html, { clipboard: "none", execOk: false });
  check("r2-copyrestore", fallbackFail.label.includes("직접 복사") && fallbackFail.open === true && fallbackFail.selected, "대체 복사도 실패해 ‘직접 복사’ 로 넘어가면 미리 보기를 펴 둔다");
  const rejected = await copyRun(html, { clipboard: "reject", execOk: false });
  check("r2-copyrestore", rejected.label.includes("직접 복사") && rejected.open === true, "클립보드 API 가 거절되고 대체 복사도 실패하면 펴 둔다");
  const apiOk = await copyRun(html, { clipboard: "ok" });
  check("r2-copyrestore", apiOk.label === "복사됨" && apiOk.open === false, "클립보드 API 로 복사되면 접힌 그대로다");
  const userOpened = await copyRun(html, { clipboard: "none", execOk: true, openBefore: true });
  check("r2-copyrestore", userOpened.label === "복사됨" && userOpened.open === true, "사람이 미리 펴 둔 칸은 복사 뒤에도 편 그대로다(복사 전 상태로 되돌린다)");
});

// ── r2-snapshot: 깨진 스냅숏 값은 ‘대기’ 가 아니라 ‘확인 불가’(주간·월간 따로) ─────────────────────────────────
await scene("2026-07-16", async (fx) => {
  audit.putSetting(fx, `free_report_snapshot:${HH}:monthly:2026-07`, "{깨진 JSON");
  const auto = textOf(sectionOf((await reports(fx)).html, "rp3Auto"));
  show("r2-snapshot", "깨진 월간", auto);
  check("r2-snapshot", /생성 상태: 주간 대기 · 월간 확인 불가/.test(auto), "월간 스냅숏 값이 깨졌으면 ‘월간 확인 불가’, 키가 없는 주간은 ‘주간 대기’");
});
await scene("2026-07-16", async (fx) => {
  audit.putSetting(fx, `free_report_snapshot:${HH}:weekly:2026-W29`, JSON.stringify({ version: 1, kind: "weekly", period: "2026-W29" }));
  audit.putSetting(fx, `free_report_snapshot:${HH}:monthly:2026-07`, JSON.stringify(["모양이 다른 값"]));
  const auto = textOf(sectionOf((await reports(fx)).html, "rp3Auto"));
  show("r2-snapshot", "주간 정상 · 월간 모양 다름", auto);
  check("r2-snapshot", /생성 상태: 주간 2026년 29주 · 월간 확인 불가/.test(auto), "읽은 주간은 그대로, 해석하지 못한 월간만 ‘확인 불가’");
});
await scene("2026-07-16", async (fx) => {
  audit.putSetting(fx, `free_report_snapshot:${HH}:monthly:2026-07`, JSON.stringify({ version: 1, kind: "monthly", period: "2026-07" }));
  const auto = textOf(sectionOf((await reports(fx)).html, "rp3Auto"));
  check("r2-snapshot", /생성 상태: 주간 대기 · 월간 2026년 7월/.test(auto), "정상 스냅숏과 없는 키는 예전 그대로(‘주간 대기 · 월간 2026년 7월’)");
});
}

// ════ 4부: 새 설계의 규칙(탭 둘 · ‘전체 요약’ 넘김 · 접힌 편집기 · 역할 · 1년 캐시 자산 · 화면 글) ════
{
const HH = "house-home";
const Q = `month=2026-07&household_id=${HH}`;
const QA = Q.replace("&", "&amp;");
const ok = (cond, label) => okAll(cond, `4부 ${label}`);
const navOf = (html) => (/<nav class="abMoneyPlanTabs"[^>]*>[\s\S]*?<\/nav>/.exec(html) || [""])[0];
const visible = (html) => String(html).replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ");
// V22.9.151 적용분(Codex 처음 검토 — 검사): 사람에게 읽히는 글 = 태그 밖 글 + 말풍선·읽는 이름·대체 글·자리 글 속성(title·aria-label·alt·placeholder).
// 주소(href·src)·data-*·폼 값(value)은 날짜 꼴을 그대로 쓰는 자리라 보지 않는다.
const userFacing = (html) => {
  const bare = String(html).replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ");
  // 적용분 Codex 재검토(검사): 큰따옴표 값만 읽어 title='2026-07-16' 같은 작은따옴표·따옴표 없는 값을 놓쳤다 — 태그 안의 속성 값을 따옴표와 상관없이 읽는다.
  const said = [];
  for (const tag of bare.matchAll(/<[a-zA-Z][^>]*>/g)) for (const a of tag[0].matchAll(/\s(?:title|aria-label|alt|placeholder)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) said.push(a[1] ?? a[2] ?? a[3] ?? "");
  return `${visible(bare)} ${said.join(" ")}`;
};
const h2s = (html) => [...String(html).matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
const setRole = (fx, role) => { fx.db.household_members.find((m) => m.user_id === "user-bin" && m.household_id === HH).role = role; };
const TABS_BUDGETS = `<nav class="abMoneyPlanTabs" aria-label="예산·정기"><a href="/budgets?${QA}" class="on" aria-current="page">이번 달 예산</a><a href="/reserve-plans?${QA}">정기 수입·지출</a></nav>`;
const TABS_RESERVE = `<nav class="abMoneyPlanTabs" aria-label="예산·정기"><a href="/budgets?${QA}">이번 달 예산</a><a href="/reserve-plans?${QA}" class="on" aria-current="page">정기 수입·지출</a></nav>`;
const REPORT_H2 = ["기간 요약", "날짜별 지출", "지출 상위 분류", "생활 패턴", "고정비와 구독", "카드별 사용액과 실적 목표", "카카오톡에 공유할 문구", "자동 생성 설정"];
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  const budgets = (await audit.page(fx, `/budgets?${Q}`)).html;
  const reserve = (await audit.page(fx, `/reserve-plans?${Q}`)).html;
  // (가) 계획 탭은 둘 — 고른 칸은 class="on" + aria-current(색만으로 가르지 않는다), ‘전체 요약’(/my/settings) 탭은 없다
  ok(navOf(budgets) === TABS_BUDGETS, "(가) 예산 화면의 탭 = ‘이번 달 예산’(고름) · ‘정기 수입·지출’ 둘");
  ok(navOf(reserve) === TABS_RESERVE, "(가) 정기 화면의 탭 = 같은 둘(‘정기 수입·지출’ 고름)");
  // 아래 내비 스크립트의 경로 비교(location.pathname.indexOf("/my/settings"))는 공용 조각이라 남는다 — 링크(href·action)만 본다.
  ok(![budgets, reserve].some((html) => /(?:href|action)="\/my\/settings(?:[?"#])/.test(html)), "(가) 두 화면 어디에도 /my/settings 링크·폼 주소가 없다");
  // (나) ‘전체 요약’ 주소는 /budgets 로 303 — 달·가계부·알림 질의(month·household_id·msg·err)만 옮긴다
  const moved = await audit.page(fx, `/my/settings?household_id=${HH}&month=2026-07&msg=saved&err=x&foo=1`);
  ok(moved.status === 303 && moved.location === `/budgets?month=2026-07&household_id=${HH}&msg=saved&err=x`, `(나) /my/settings → 303 /budgets(질의 넷만) (${moved.status} ${moved.location})`);
  const bare = await audit.page(fx, "/my/settings");
  ok(bare.status === 303 && bare.location === "/budgets", `(나) 질의 없는 /my/settings → 303 /budgets (${bare.status} ${bare.location})`);
  const nobody = await audit.page(fx, `/my/settings?${Q}`, { cookie: "" });
  ok(nobody.status === 303 && nobody.location === "/my", `(나) 로그인 없으면 예전처럼 /my 로 (${nobody.status} ${nobody.location})`);
  // (다) 편집기: 소유자의 /budgets 에 접힌 편집기 details#plan — 안에 예전과 같은 폼(id·주소)과 칸 이름, 줄 더하기 단추, 저장 띠
  const at = budgets.indexOf('<details class="k2Card pl2Edit" id="plan">');
  const formAt = budgets.indexOf('<form method="post" action="/my/budget-bulk/save" id="budgetPlanForm">');
  const form = formAt >= 0 ? budgets.slice(formAt, budgets.indexOf("</form>", formAt)) : "";
  ok(at >= 0 && formAt > at && !budgets.slice(at, formAt).includes("</details>"), "(다) 일괄 저장 폼은 처음에 접힌 편집기(details#plan, open 없음) 안에 있다");
  ok(["income_name", "income_amount", "budget_category", "budget_amount"].every((name) => form.includes(`name="${name}"`)) && form.includes('id="incomeRows"') && form.includes('id="expenseRows"') && form.includes('data-add="income"') && form.includes('data-add="expense"') && /class="[^"]*\bpl2Dock\b/.test(form), "(다) 폼의 칸 이름 넷·줄 목록 둘·줄 더하기 단추 둘·저장 띠");
  ok(budgets.includes("<title>말해가계부 · 수입·예산</title>"), "(다) 문서 제목은 예전 그대로(‘· 수입·예산’)");
  const editing = (await audit.page(fx, `/budgets?${Q}&edit=1`)).html;
  ok(editing.includes('<details class="k2Card pl2Edit" id="plan" open>'), "(다) edit=1 로 오면 편집기가 펼쳐져 있다");
  // (라) 역할: 구성원·조회도 같은 두 탭, 쓰기 폼은 소유자·관리자만(예전 조건 그대로)
  ok(budgets.includes('action="/my/budget-bulk/save"') && /method="post" action="\/admin\/reserve-plan\/create"/.test(reserve), "(라) 소유자 = 예산 일괄 저장 폼·일정 추가 폼");
  for (const role of ["member", "viewer"]) {
    setRole(fx, role);
    const b = (await audit.page(fx, `/budgets?${Q}`)).html;
    const r = (await audit.page(fx, `/reserve-plans?${Q}`)).html;
    const s = await audit.page(fx, `/my/settings?${Q}`);
    ok(navOf(b) === TABS_BUDGETS && navOf(r) === TABS_RESERVE, `(라) ${role} 도 같은 두 탭`);
    ok(!b.includes('action="/my/budget-bulk/save"') && !b.includes('action="/my/budget/save"') && !/<details[^>]*id="plan"/.test(b) && !/<form[^>]*method="post"/i.test(r), `(라) ${role} 에게는 예산·일정 쓰기 폼이 없다`);
    ok(s.status === 303 && s.location === `/budgets?${Q}`, `(라) ${role} 의 /my/settings 도 /budgets 로 (${s.status} ${s.location})`);
  }
  setRole(fx, "admin");
  {
    const b = (await audit.page(fx, `/budgets?${Q}`)).html;
    const r = (await audit.page(fx, `/reserve-plans?${Q}`)).html;
    ok(b.includes('action="/my/budget-bulk/save"') && /method="post" action="\/admin\/reserve-plan\/create"/.test(r), "(라) 관리자 = 예산 일괄 저장 폼·일정 추가 폼");
  }
  setRole(fx, "owner");
  // (마) 화면이 싣는 1년 캐시 자산: 예산 = 공용 CSS + 새 미리보기 스크립트(옛 v22993 주소는 부르지 않는다), 정기 = 정기 CSS + 공용 CSS, 리포트·연간 = 공용 + 리포트 CSS
  const reportsMonth = (await audit.page(fx, `/reports?${Q}`)).html;
  const reportsWeek = (await audit.page(fx, `/reports?household_id=${HH}&range=week`)).html;
  const annual = (await audit.page(fx, `/annual?household_id=${HH}&year=2026`)).html;
  const LEDGER = '<link rel="stylesheet" href="/assets/ledger-v229151.css"/>';
  const REPORT = '<link rel="stylesheet" href="/assets/report-v229160.css"/>';
  ok(budgets.includes(LEDGER) && budgets.includes('<script src="/assets/accountbook-budget-preview-v229167.js" defer>') && !budgets.includes("accountbook-budget-preview-v22993"), "(마) 예산 화면 = 공용 CSS + 미리보기 스크립트 v229151");
  ok(reserve.includes('href="/assets/recurring-v229149.css"') && reserve.includes(LEDGER), "(마) 정기 화면 = 정기 CSS(그대로) + 공용 CSS");
  ok([reportsMonth, reportsWeek, annual].every((html) => html.includes(LEDGER) && html.includes(REPORT)), "(마) 리포트(월간·주간)·연간 = 공용 CSS + 리포트 CSS");
  // (사) 화면 글에 ISO 날짜(2026-07-16 꼴)를 쓰지 않는다 — 보이는 글과 사람에게 읽히는 속성(적용분 Codex 처음 검토: 예전에는 속성을 모두 버려 말풍선·읽는 이름의 ISO 날짜를 놓쳤다)
  for (const [name, html] of [["예산", budgets], ["정기", reserve], ["월간 리포트", reportsMonth], ["주간 리포트", reportsWeek], ["연간", annual]]) {
    const iso = userFacing(html).match(/\b20\d\d-\d\d-\d\d\b/);
    ok(!iso, `(사) ${name} 화면 글과 읽히는 속성에 ISO 날짜 없음${iso ? ` (${iso[0]})` : ""}`);
  }
  // (아) 리포트의 절 순서와 닻(공유·인쇄·바로가기가 기대는 id 는 그대로)
  ok(JSON.stringify(h2s(reportsMonth)) === JSON.stringify(REPORT_H2) && JSON.stringify(h2s(reportsWeek)) === JSON.stringify(REPORT_H2), `(아) 월간·주간 리포트의 h2 순서 (${h2s(reportsMonth).join(" | ")})`);
  ok(["summary", "fixed", "daily", "pattern", "cards", "reportShare", "copyReport"].every((id) => reportsMonth.includes(`id="${id}"`)), "(아) 닻 일곱(#summary #fixed #daily #pattern #cards #reportShare #copyReport)");
  ok(JSON.stringify(h2s(annual)) === JSON.stringify(["한 해 요약", "연간 카테고리 TOP6", "연말정산 참고", "내보내기"]), `(아) 연간의 h2 순서 (${h2s(annual).join(" | ")})`);
}));
// (바) 자산 응답: 새 주소 셋 = 200 · 종류 · 1년 immutable, 옛 미리보기 주소 v22993 = 옛 바이트(V22.9.150 까지 운영이 부르던 그대로) — 5분 캐시의 옛 화면이 부를 수 있다
{
  const app = (await imp("src/index.js")).default;
  const asset = async (path) => {
    const response = await app.fetch(new Request(`https://malhaebook.com${path}`), {}, { waitUntil() {}, passThroughOnException() {} });
    const bytes = Buffer.from(await response.arrayBuffer());
    return { status: response.status, type: response.headers.get("content-type") || "", cache: response.headers.get("cache-control") || "", bytes, sha: createHash("sha256").update(bytes).digest("hex") };
  };
  const IMMUTABLE = "public, max-age=31536000, immutable";
  for (const [path, type] of [["/assets/ledger-v229151.css", /^text\/css/], ["/assets/report-v229160.css", /^text\/css/], ["/assets/accountbook-budget-preview-v229167.js", /^text\/javascript/]]) {
    const got = await asset(path);
    ok(got.status === 200 && type.test(got.type) && got.cache === IMMUTABLE && got.bytes.length > 1000, `(바) ${path} 200 · ${got.type} · ${got.cache} · ${got.bytes.length} B`);
  }
  const old = await asset("/assets/accountbook-budget-preview-v22993.js");
  const fresh = await asset("/assets/accountbook-budget-preview-v229167.js");
  ok(old.status === 200 && old.cache === IMMUTABLE && old.sha === "29dbce164610d39d58fc416dd13dec35ca63abca14775ca83d7651d24a0c4b15" && old.bytes.length === 34936 && old.sha !== fresh.sha, `(바) 옛 미리보기 주소 v22993 = 옛 바이트 34,936 B · 29dbce16… (${old.status} ${old.bytes.length} B ${old.sha.slice(0, 8)})`);
}
}

// ════ 5부: 적용 판에서 찾은 결함의 재현 장면(등록 검사를 새 화면에 맞게 고쳐 쓰다가 나온 것) ════
// (가) ‘전체 요약’(/my/settings)이 기억(쿠키 ab_hh)의 낡은 가계부 id 를 그대로 /budgets 로 실어 넘기고 기억도 남겼다
//      → 가계부 고르기 화면 + 기억 지우기(V22.9.17 기준선 — 넘기기만 하는 주소라 라우터의 기억 래퍼가 볼 화면이 없었다).
// (나) 편집기의 저장 단추가 지난 달·다른 해에도 ‘이번 달 계획 저장’ 이었다(옛 안내 런타임이 #budgetPlanForm .savePlan 의 글을 덮어씀) → 그 달 이름, 옛 클래스 없음.
// (다) 위 탭: 셸의 어두운 테마 링크 규칙(강조색 글자, 0,2,3 !important)이 고른 칸 글자를 덮었고(1.25~1.60:1), 밝은 테마의 안 고른 칸 흐린 글자가 띠 위 4.30:1 이었다
//      → 셸 조상을 붙인 선택자를 함께 걸고(0,3,3 · 0,4,3) 안 고른 칸은 본문 글자. 이기는 규칙의 셈은 validate-v229136-spacing-color C-3 과 7부 (다)(실제 요소에 맞춘 스타일 엔진)가 한다.
// (라) 준비 알림이 걸린 일정의 날짜 상자가 경고색(앰버)이라 컬러톤을 따르지 않았다(V22.8.82 사용자 결함 ‘블루 톤에서도 정기 강조가 amber’ 와 같은 꼴) → 강조색 토큰.
// (마) 예산 막대가 늘어나는 곡선이 막대 전용 칸이 아니었다(V22.9.12 움직임 눈금) → --ab12-ease-gauge.
// 방 전용 보기에서 예산 화면의 정기 요약 카드를 통째로 흐리던 것은 validate-v229136-spacing-color(A-2·B-7)가 지킨다.
{
const HH = "house-home";
const ok = (cond, label) => okAll(cond, `5부 ${label}`);
const app = (await imp("src/index.js")).default;
const fetchText = async (path) => {
  const response = await app.fetch(new Request(`https://malhaebook.com${path}`), {}, { waitUntil() {}, passThroughOnException() {} });
  return { status: response.status, text: await response.text() };
};
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  // (가) 기억에서 온 낡은 가계부 — 쿠키만 있고 주소에는 없다
  const stale = await audit.page(fx, "/my/settings", { cookie: `${fx.cookie}; ab_hh=house-gone` });
  ok(stale.status === 303 && stale.location === "/my/households?msg=household_memory_stale", `(가) 기억한 가계부를 열 수 없으면 /my/settings 도 가계부 고르기 화면으로 (${stale.status} ${stale.location})`);
  ok(/ab_hh=;[^,]*Max-Age=0/.test(stale.setCookie), `(가) 그 낡은 기억을 지운다 (${stale.setCookie.slice(0, 60)})`);
  const staleMonth = await audit.page(fx, "/my/settings?month=2026-06&msg=saved", { cookie: `${fx.cookie}; ab_hh=house-gone` });
  ok(staleMonth.status === 303 && staleMonth.location === "/my/households?msg=household_memory_stale" && !staleMonth.location.includes("house-gone"), `(가) 달·알림 질의가 붙어도 같다 — 낡은 id 를 넘김 주소에 싣지 않는다 (${staleMonth.status} ${staleMonth.location})`);
  const remembered = await audit.page(fx, "/my/settings?month=2026-06", { cookie: `${fx.cookie}; ab_hh=${HH}` });
  ok(remembered.status === 303 && remembered.location === `/budgets?month=2026-06&household_id=${HH}`, `(가) 기억한 가계부가 내 것이면 그 가계부의 예산 화면으로 (${remembered.status} ${remembered.location})`);
  const explicitGone = await audit.page(fx, "/my/settings?household_id=house-gone");
  ok(explicitGone.status === 404, `(가) 주소에 적은 없는 가계부는 예전처럼 404 (${explicitGone.status})`);

  // (나) 저장 단추의 글 = 보고 있는 달(이번 달 · 같은 해 · 다른 해), 옛 런타임이 덮어쓰는 클래스(savePlan) 없음
  const editor = async (month) => {
    const html = (await audit.page(fx, `/budgets?month=${month}&household_id=${HH}&edit=1`)).html;
    const at = html.indexOf('id="budgetPlanForm"');
    const form = at >= 0 ? html.slice(at, html.indexOf("</form>", at)) : "";
    return { html, form, button: (form.match(/<button class="pl2Save" type="submit">([^<]*)<\/button>/) || [])[1] || "" };
  };
  for (const [month, want] of [["2026-07", "이번 달 계획 저장"], ["2026-06", "6월 계획 저장"], ["2026-09", "9월 계획 저장"], ["2025-12", "2025년 12월 계획 저장"]]) {
    const got = await editor(month);
    ok(got.form && got.button === want && !/\bsavePlan\b/.test(got.form), `(나) ${month} 편집기의 저장 단추 = ‘${want}’, 옛 클래스 savePlan 없음 (${got.button || "단추 없음"})`);
  }
  const june = await editor("2026-06");
  ok(june.html.includes('<script id="v2281GuidedUiUxRuntime">') && /form\.querySelector\("\.savePlan"\)/.test(june.html), "(나) 예산 화면에는 #budgetPlanForm .savePlan 의 글을 ‘이번 달 계획 저장’ 으로 덮는 옛 안내 런타임이 그대로 실린다 — 그래서 단추에 그 클래스를 달지 않는다");

  // (다) 위 탭: 셸 조상을 붙인 선택자 · 안 고른 칸 본문 글자 · 고른 칸 먹색 면에 바탕색 글자
  const budgets = (await audit.page(fx, `/budgets?month=2026-07&household_id=${HH}`)).html;
  const reserve = (await audit.page(fx, `/reserve-plans?month=2026-07&household_id=${HH}`)).html;
  const shellHref = (budgets.match(/href="(\/assets\/accountbook-shell-v\d+\.css)"/) || [])[1] || "";
  const shell = shellHref ? (await fetchText(shellHref)).text : "";
  ok(shell.includes('html[data-ab-resolved-theme="dark"] body.abV22812Shell a{color:var(--ab12-accent)!important}'), `(다) 셸(${shellHref})에는 어두운 테마의 모든 링크를 강조색으로 칠하는 규칙(0,2,3 !important)이 있다 — 탭 글자는 이것을 이겨야 한다`);
  const ruleAt = (html, selectorList) => { const at = html.indexOf(`${selectorList}{`); return at >= 0 ? html.slice(at, html.indexOf("}", at) + 1) : ""; };
  for (const [name, html] of [["예산", budgets], ["정기", reserve]]) {
    const link = ruleAt(html, ".abMoneyPlanTabs a,html[data-ab-resolved-theme] body.abV22812Shell .abMoneyPlanTabs a");
    const on = ruleAt(html, ".abMoneyPlanTabs a.on,html[data-ab-resolved-theme] body.abV22812Shell .abMoneyPlanTabs a.on");
    ok(link.includes("color:var(--ab12-text,#191f28)!important") && !link.includes("--ab12-muted"), `(다) ${name} 화면: 안 고른 칸 글자 = 본문 글자(셸 조상 선택자 함께 — 0,3,3)`);
    ok(on.includes("background:var(--ab12-text,#191f28)") && on.includes("color:var(--ab12-surface,#fff)!important"), `(다) ${name} 화면: 고른 칸 = 먹색 면에 바탕색 글자(셸 조상 선택자 함께 — 0,4,3)`);
  }

  // (라) 준비 알림이 걸린 일정의 날짜 상자 = 강조색 토큰(네 톤·두 테마에서 4.5:1 — 상자 안 달 글자는 11px)
  const ledger = (await fetchText("/assets/ledger-v229151.css")).text;
  ok(/<li class="rp2Item rs2Item is-alert"[^>]*>[\s\S]*?<span class="rp2Day rs2Day"><small>8월<\/small><b>1<\/b><\/span>/.test(reserve), "(라) 정기 화면에 준비 알림이 걸린 일정 줄(자동차보험 8월 1일)과 그 날짜 상자가 그려진다");
  ok(ledger.includes(".rs2Item.is-alert .rs2Day{background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-accent,#1d4ed8)}") && ledger.includes(".rs2Item.is-alert .rs2Day small{color:inherit}"), "(라) 준비 알림이 걸린 일정의 날짜 상자 = 강조색 면·글자(컬러톤을 따른다)");
  const dayRules = [...ledger.matchAll(/([^{}]*rs2Day[^{}]*)\{([^}]*)\}/g)];
  ok(dayRules.length >= 2 && dayRules.every((m) => !m[2].includes("--ab12-warn")), `(라) 날짜 상자 규칙 ${dayRules.length}개 어디에도 경고색 토큰이 없다`);
  // 적용분 Codex 처음 검토(검사): 예전에는 셸의 두 토큰 값만 견줘, 뒤에 붙은 규칙이 날짜 상자 글자를 면 색으로 덮어도 통과했다. 이제 화면이 실제로 받는 CSS(인라인 + 자산,
  //   문서 순서)에서 날짜 상자 안 달(small)·날(b) 글자의 이기는 색과 그 뒤에 실제로 깔린 면을 오프라인 스타일 엔진(lib-css-engine-v22981)으로 잰다 — 두 테마 × 네 톤.
  const E = await imp("validation/lib-css-engine-v22981.mjs");
  const { css: reserveCss } = await E.servedCssParts(fx, reserve);
  const inAlertDay = (tag) => (node, stack) => node.tag === tag && E.inside(stack, "rs2Item", "is-alert") && E.inside(stack, "rs2Day");
  for (const dark of [false, true]) {
    const accents = new Set();
    for (const tone of ["blue", "emerald", "violet", "amber"]) {
      const rows = [["small", "달"], ["b", "날"]].map(([tag, what]) => {
        const el = E.pathOf(reserve, inAlertDay(tag), { dark, tone: tone === "blue" ? "" : tone, label: `날짜 상자의 ${what}` });
        const fg = E.colorOf(reserveCss, el), bg = E.solidBackdrop(reserveCss, el).color;
        return { what, fg, bg, ratio: fg && bg ? E.ratio(fg, bg) : 0, accent: E.hexOf(E.computed(reserveCss, el, "--ab12-accent")) };
      });
      accents.add(rows[0].fg);
      ok(rows.every((r) => r.ratio >= 4.5 && r.fg === r.accent), `(라) ${dark ? "어두운" : "밝은"} 테마 ${tone}: 날짜 상자 글자 = 강조색, 실제로 깔린 면 위 4.5:1 이상 (${rows.map((r) => `${r.what} ${r.fg}/${r.bg} ${r.ratio.toFixed(2)}`).join(", ")})`);
    }
    ok(accents.size === 4, `(라) ${dark ? "어두운" : "밝은"} 테마의 네 톤이 서로 다른 글자색이다(${[...accents].join(" ")}) — 날짜 상자가 톤을 따라 바뀐다`);
  }

  // (마) 예산 막대의 움직임 = 막대 전용 길이·곡선(움직임을 줄이는 설정이면 없음)
  ok(ledger.includes("@media (prefers-reduced-motion:no-preference){.pl2Track i,.pl2RowBar i{transition:width var(--ab12-dur-gauge,620ms) var(--ab12-ease-gauge,cubic-bezier(.2,.8,.2,1))}}"), "(마) 예산 막대가 늘어나는 길이·곡선 = 막대 전용 칸(--ab12-dur-gauge · --ab12-ease-gauge)");
}));
}

// ════ 6부: 시안 단계 Codex 처음 검토 — 1·2부 재현 스크립트에 장면이 없던 계획 묶음 지적 둘 ════
// (가) #8 전액 환급받은 수입 줄이 ‘아직 들어온 기록이 없어요’ 였고, 편집기 추천이 순지출 0원 분류를 ‘많이 쓴 분류’ 첫째로 적었다(9만원 지출을 전액 환급받은 달)
//      → 기록 유무는 건수로(‘기록 1건 · 합계 0원’), 추천 순위는 연결한 환불을 뺀 합으로(0원이 된 분류는 추천하지 않는다).
// (나) #9 조회 전용 사용자 세션과 운영 관리자 인증이 함께 있으면 단건·일괄 예산 폼이 보이고 제출하면 거절됐다 → 사용자용 폼은 사용자 자신의 역할(소유자·관리자)로만 그린다.
{
const HH = "house-home";
const M = "2026-07";
const ok = (cond, label) => okAll(cond, `6부 ${label}`);
const textOf = (html = "") => String(html).replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const tx = (id, date, type, amount, category, memo) => ({ id, household_id: HH, user_id: "user-bin", type, amount, category, memo, payment_method: "국민카드", transaction_date: date, source: "my_web", raw_text: memo, created_at: `${date}T09:00:00.000Z` });
const setMonth = (fx, rows, budgets) => {
  fx.db.transactions = [...fx.db.transactions.filter((row) => row.household_id !== HH || String(row.transaction_date || "").slice(0, 7) !== M), ...rows];
  fx.db.accountbook_budgets = [...(fx.db.accountbook_budgets || []).filter((row) => !(row.household_id === HH && row.month === M)), ...budgets];
};
// 환불 연결 표의 메모리 흉내(내장 조회 select=…refund:transactions!… 만 — 3부의 것과 같은 꼴).
const refundDb = (fx, links) => {
  fx.env.REFUND_LINKS_ENABLED = "1";
  fx.db.accountbook_refund_links = links;
  const find = (id) => fx.db.transactions.find((row) => String(row.id) === String(id)) || null;
  const pick = (row, cols) => (row ? Object.fromEntries(cols.map((col) => [col, row[col] ?? null])) : null);
  audit.intercept(async ({ url, method }) => {
    if (url.pathname !== "/rest/v1/accountbook_refund_links" || method !== "GET") return undefined;
    if (!(url.searchParams.get("select") || "").includes("refund:transactions!")) return undefined;
    // 적용분 Codex 재검토(검사): 관계(표!외래키)가 환불 연결 표의 외래키와 다르면 운영 PostgREST 처럼 PGRST200(400).
    { const refused = refundEmbedRefusalV151(url.searchParams.get("select")); if (refused) return refused; }
    const filters = url.searchParams.getAll("refund.transaction_date");
    const gte = filters.find((v) => v.startsWith("gte."))?.slice(4) || "";
    const lt = filters.find((v) => v.startsWith("lt."))?.slice(3) || "";
    const rows = (fx.db.accountbook_refund_links || [])
      .map((l) => ({ l, refund: find(l.refund_id), expense: find(l.expense_id) }))
      .filter(({ refund }) => refund && (!gte || refund.transaction_date >= gte) && (!lt || refund.transaction_date < lt))
      // 운영 PostgREST 처럼 요청의 select 에 적힌 칸만 돌려준다(적용분 Codex 처음 검토 — 고정 칸을 채우면 코드가 묶음의 칸을 줄여도 통과한다).
      .map(({ l, refund, expense }) => {
        const shape = selectShapeV151(url.searchParams.get("select"));
        const row = Object.fromEntries(shape.top.map((col) => [col, l[col] ?? null]));
        if (shape.embeds.refund) row.refund = pick(refund, shape.embeds.refund);
        if (shape.embeds.expense) row.expense = pick(expense, shape.embeds.expense);
        return row;
      });
    return new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } });
  });
};
const E = "e6000000-0000-4000-8000-000000000001", R = "e6000000-0000-4000-8000-000000000002", F = "e6000000-0000-4000-8000-000000000003";
const ROWS = () => [tx(E, "2026-07-05", "expense", 90000, "쇼핑", "겨울 코트"), tx(R, "2026-07-08", "income", 90000, "환급", "코트 환불"), tx(F, "2026-07-06", "expense", 30000, "식비", "장보기")];
const INCOME_PLAN = () => ({ id: "budget-v151-p6-income", household_id: HH, month: M, category: "__income:환급", amount: 90000, created_at: "2026-07-01T00:00:00.000Z" });
const incomeLine = (html) => textOf((String(html).match(/<section class="[^"]*\bpl2Income\b[\s\S]*?<\/section>/) || [""])[0]);
const scaffold = (html) => audit.formFields(html, "/my/budget-bulk/save").fields.getAll("budget_category");

// (가) 연결한 환불이 지출 9만원을 모두 돌려받은 달 — 예상 수입 ‘환급’ 9만원, 그 밖의 지출은 식비 3만원
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  setMonth(fx, ROWS(), [INCOME_PLAN()]);
  refundDb(fx, [{ id: "link-v151-p6", household_id: HH, expense_id: E, refund_id: R, amount: 90000, created_by: "user-bin", created_at: "2026-07-08T10:00:00Z" }]);
  const html = (await audit.page(fx, `/budgets?month=${M}&household_id=${HH}`)).html;
  const income = incomeLine(html);
  ok(/환급 0 \/ 90,000원 기록 1건 · 합계 0원/.test(income) && !income.includes("아직 들어온 기록이 없어요"), `(가) 전액 환급받은 수입 줄 = ‘기록 1건 · 합계 0원’(건수로 — ‘아직 들어온 기록이 없어요’ 가 아니다) (${income.slice(0, 80)})`);
  const names = scaffold(html);
  ok(names[0] === "식비" && !names.includes("쇼핑") && /이번 달 많이 쓴 분류부터 적어 뒀어요/.test(html), `(가) 편집기 추천 = 환불을 뺀 합의 순서(식비 3만원), 전액 환급된 쇼핑(순지출 0원)은 추천하지 않는다 (${names.join(",")})`);
}));
// (가) 대조: 같은 달에서 연결만 없으면(차감 없음) 쇼핑 9만원이 첫째이고 환급 수입은 예상만큼 들어온 것이다 — 위 단언이 차감에 따라 갈린다
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  setMonth(fx, ROWS(), [INCOME_PLAN()]);
  refundDb(fx, []);
  const html = (await audit.page(fx, `/budgets?month=${M}&household_id=${HH}`)).html;
  const names = scaffold(html);
  ok(names[0] === "쇼핑" && names[1] === "식비" && incomeLine(html).includes("예상한 만큼 들어왔어요"), `(가) 대조 — 연결이 없으면 쇼핑 9만원이 첫째, 환급 줄은 ‘예상한 만큼 들어왔어요’ (${names.join(",")})`);
}));

// (나) 조회 전용 사용자 세션 + 운영 관리자 인증: 전체 예산 한 줄만 있는 달(단건 폼과 일괄 폼이 모두 그려지는 달)에서 둘 다 그리지 않는다
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  setMonth(fx, fx.db.transactions.filter((row) => row.household_id === HH && String(row.transaction_date || "").slice(0, 7) === M), [{ id: "budget-v151-p6-total", household_id: HH, month: M, category: "__total", amount: 600000, created_at: "2026-07-01T00:00:00.000Z" }]);
  const wifi = await fx.cookieFor("user-wifi");
  const membership = fx.db.household_members.find((m) => m.user_id === "user-wifi" && m.household_id === HH);
  membership.role = "viewer";
  fx.env.ADMIN_PASSWORD = "v151-p6-admin-password";
  fx.env.ADMIN_SESSION_SECRET = "v151-p6-admin-session-secret";
  const login = await audit.post(fx, "/login", { password: fx.env.ADMIN_PASSWORD }, { cookie: "" });
  const adminCookie = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(adminCookie), "(나) 운영 관리자 인증 쿠키를 얻었다");
  const forms = async (cookie) => {
    const r = await audit.page(fx, `/budgets?month=${M}&household_id=${HH}`, { cookie });
    return { status: r.status, single: audit.formFields(r.html, "/my/budget/save").found, bulk: audit.formFields(r.html, "/my/budget-bulk/save").found, note: r.html.includes("소유자 또는 관리자만") };
  };
  const owner = await forms(fx.cookie);
  ok(owner.status === 200 && owner.single && owner.bulk && !owner.note, `(나) 대조 — 소유자는 이 달에 단건(전체 예산 한 칸)·일괄 폼을 둘 다 본다 (${JSON.stringify(owner)})`);
  const both = await forms(`${wifi}; ${adminCookie}`);
  ok(both.status === 200 && !both.single && !both.bulk && both.note, `(나) 조회 전용 세션 + 관리자 인증 = 두 폼 모두 없고 ‘소유자 또는 관리자만’ 안내 (${JSON.stringify(both)})`);
  const viewer = await forms(wifi);
  ok(viewer.status === 200 && !viewer.single && !viewer.bulk && viewer.note, `(나) 조회 전용 세션만 = 같은 화면 (${JSON.stringify(viewer)})`);
  membership.role = "member";
}));
}

// ════ 7부: 적용분 Codex 처음 검토 — 기억 처리 · 일정 알림 색 · 실제 요소로 잰 탭 대비 · 강제 색 모드 · 새 일정 폼과 소식 ════
// (가) 처음 검토 P2(+ 그것을 확인하다 찾은 같은 자리): 기억(쿠키 ab_hh)한 가계부를 열 수 없으면(지움 · 승인 대기 · 이용 제한 · 남은 가계부 0개) ‘전체 요약’(/my/settings)·
//      예산·정기 화면이 첫 응답에서 답하고 기억을 지운다. 예전에는 ‘전체 요약’ 이 그 id 를 실어 예산 화면으로 넘겨(넘어간 곳에서는 주소에 적힌 id 가 돼) 기억이 남았고
//      (같은 즐겨찾기 → 같은 403), 예산·정기 화면은 목록·홈의 err=no_household 로 넘기며 기억을 남겼다. 주소에 직접 적은 id 는 기억을 건드리지 않고 예전 응답 그대로다.
// (나) 처음 검토 P2: 같은 준비 알림의 일정 줄 칩(‘16일 남음’)과 접힌 요약의 ‘가까운 일정’ 점도 날짜 상자처럼 컬러톤(강조색)을 따른다 — 자동 기록 줄의 ‘반영 대기’ 칩은 경고색 그대로.
// (다) 처음 검토의 검사 지적: 위 탭 두 칸의 글자·면 대비를 화면이 실제로 받는 CSS 에서 실제 요소에 맞춰 잰다(뒤에 붙은 규칙이 면이나 글자를 덮으면 떨어진다).
// (라) 처음 검토 ‘확인 필요’: 강제 색 모드(Windows 고대비)에서 고른 탭에 Highlight 외곽선(셸 메뉴의 ‘지금 화면’ 과 같은 꼴) — 초점 고리는 셸 규칙이 이긴다.
// (마) 처음 검토 P3: 이 판의 업데이트 소식이 ‘새 일정은 세 칸만 적으면 된다’ 고 했는데, 기본 주기(연 1회)의 새 일정 폼에서 채울 칸은 이름·금액·1번째 달·며칠 넷이다
//      → 소식은 줄을 눌러 그 자리에서 고친다는 말로. 폼의 필수 칸과 ‘더 정하기’ 에 접힌 칸을 함께 지킨다.
{
const ok = (cond, label) => okAll(cond, `7부 ${label}`);
const E = await imp("validation/lib-css-engine-v22981.mjs");
const HH = "house-home";
const PATHS = ["/my/settings", "/budgets", "/reserve-plans"];
const STALE = "/my/households?msg=household_memory_stale";
const cleared = (setCookie) => /ab_hh=;[^,]*Max-Age=0/.test(setCookie || "");
const touched = (setCookie) => /ab_hh=/.test(setCookie || "");
const TITLE = { pending: "참여 승인 대기 중", blocked: "이 가계부의 이용이 제한됨" };

// (가) 지운 가계부를 기억
await audit.withClock("2026-10-21", () => audit.fixture(async (fx) => {
  fx.db.households = fx.db.households.filter((h) => h.id !== "house-trip");
  fx.db.household_members = fx.db.household_members.filter((m) => m.household_id !== "house-trip");
  for (const path of PATHS) {
    const res = await audit.page(fx, path, { cookie: `${fx.cookie}; ab_hh=house-trip` });
    ok(res.status === 303 && res.location === STALE && cleared(res.setCookie), `(가) 지운 가계부를 기억한 ${path} = 첫 응답에서 고르기 화면 + 기억 지우기 (${res.status} ${res.location})`);
  }
}));
// (가) 기억한 가계부의 내 역할이 승인 대기·이용 제한으로 바뀜
for (const role of ["pending", "blocked"]) {
  await audit.withClock("2026-10-21", () => audit.fixture(async (fx) => {
    fx.db.household_members.find((m) => m.user_id === "user-bin" && m.household_id === "house-trip").role = role;
    for (const path of PATHS) {
      const res = await audit.page(fx, path, { cookie: `${fx.cookie}; ab_hh=house-trip` });
      ok(res.status === 403 && res.html.includes(TITLE[role]) && cleared(res.setCookie), `(가) 기억한 가계부가 ${TITLE[role]}일 때 ${path} = 첫 응답에서 접근 안내(403) + 기억 지우기 (${res.status} ${res.location || ""})`);
    }
  }));
}
// (가) 마지막 가계부까지 나간 뒤(구성원 줄 0개) 낡은 기억 — 주소에 직접 적은 낡은 id 는 예전 그대로
await audit.withClock("2026-10-21", () => audit.fixture(async (fx) => {
  fx.db.household_members = fx.db.household_members.filter((m) => m.user_id !== "user-bin");
  for (const path of PATHS) {
    const res = await audit.page(fx, path, { cookie: `${fx.cookie}; ab_hh=house-trip` });
    ok(res.status === 303 && res.location === STALE && cleared(res.setCookie), `(가) 남은 가계부가 0개일 때 낡은 기억의 ${path} = 첫 응답에서 고르기 화면 + 기억 지우기 (${res.status} ${res.location})`);
  }
  const before = { "/my/settings": "/budgets?household_id=house-nope", "/budgets": "/my/households?err=no_household", "/reserve-plans": "/my?err=no_household" };
  for (const path of PATHS) {
    const res = await audit.page(fx, `${path}?household_id=house-nope`);
    ok(res.status === 303 && res.location === before[path] && !touched(res.setCookie), `(가) 남은 가계부가 0개일 때 주소에 직접 적은 낡은 id 의 ${path} = 예전 그대로 (${res.status} ${res.location})`);
  }
}));
// (가) 주소에 직접 적은 id — 유효한 기억(house-home)은 그대로 두고 예전 응답
await audit.withClock("2026-10-21", () => audit.fixture(async (fx) => {
  fx.db.household_members.find((m) => m.user_id === "user-bin" && m.household_id === "house-trip").role = "pending";
  const cookie = `${fx.cookie}; ab_hh=${HH}`;
  const cases = [
    ["/my/settings?household_id=house-trip", 403, "", "승인 대기 가계부를 주소에 적은 ‘전체 요약’ = 예산 화면과 같은 접근 안내(예전에는 예산 화면으로 넘긴 뒤 같은 403)"],
    ["/budgets?household_id=house-trip", 403, "", "승인 대기 가계부를 주소에 적은 예산 화면 = 접근 안내"],
    ["/reserve-plans?household_id=house-trip", 303, "/my?err=no_household", "승인 대기 가계부를 주소에 적은 정기 화면 = 예전 그대로 홈의 안내"],
    ["/my/settings?household_id=house-nope", 404, "", "내 것이 아닌 id 를 적은 ‘전체 요약’ = 찾을 수 없음"],
    ["/budgets?household_id=house-nope", 303, "/my/households?err=no_household", "내 것이 아닌 id 를 적은 예산 화면 = 예전 그대로 목록의 안내"],
    ["/reserve-plans?household_id=house-nope", 303, "/my?err=no_household", "내 것이 아닌 id 를 적은 정기 화면 = 예전 그대로 홈의 안내"],
    ["/my/settings", 303, `/budgets?household_id=${HH}`, "기억한 가계부가 내 것이면 ‘전체 요약’ 은 그 가계부의 예산 화면으로"],
    ["/budgets", 200, "", "기억한 가계부의 예산 화면"],
    ["/reserve-plans", 200, "", "기억한 가계부의 정기 화면"],
  ];
  for (const [path, status, location, label] of cases) {
    const res = await audit.page(fx, path, { cookie });
    ok(res.status === status && (res.location || "") === location && !touched(res.setCookie), `(가) ${label} — 기억은 그대로 (${res.status} ${res.location || ""})`);
  }
}));

// (나)·(다)·(라) 화면이 실제로 받는 CSS(인라인 + 자산, 문서 순서)를 오프라인 스타일 엔진으로 실제 요소에 맞춘다
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  const reserve = (await audit.page(fx, `/reserve-plans?month=2026-07&household_id=${HH}`)).html;
  const budgets = (await audit.page(fx, `/budgets?month=2026-07&household_id=${HH}`)).html;
  const TONES = ["", "emerald", "violet", "amber"];
  const themeName = (dark, tone) => `${dark ? "어두운" : "밝은"} 테마 ${tone || "blue"}`;
  // 띠처럼 반투명 color-mix(색 N%, transparent) 바탕이면 그 아래 단색 위에 겹친 색으로 푼다(브라우저처럼 채널마다 반올림).
  const backdrop = (css, el, width = 1280) => {
    const found = E.solidBackdrop(css, el, width);
    if (found.color) return found.color;
    const m = String(found.unknown || "").match(/^color-mix\(in srgb,\s*(#[0-9a-fA-F]{3,6})\s+(\d+(?:\.\d+)?)%,\s*transparent\)$/);
    if (!m || !found.at?.parent) return "";
    const under = backdrop(css, found.at.parent, width);
    return under ? `#${E.blend(m[1], Number(m[2]) / 100, under).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}` : "";
  };
  // 적용분 Codex 재검토(검사): 엔진이 모르는 선택자(형제 결합자·모르는 의사 클래스 등)의 규칙은 셈에서 빠진다 — 그런 규칙이 이 요소에 닿을 수 있으면(마지막 조각의
  // 태그·클래스·id·속성 이름이 요소에 있음) 대비·외곽선 셈이 그 규칙을 못 본 것이다. 가상 요소(::before 등)는 요소 자신이 아니므로 뺀다. 이 목록이 비어 있어야 한다.
  const PSEUDO_EL = /::?(?:before|after|marker|placeholder|selection|first-line|first-letter|backdrop|file-selector-button|-webkit-[\w-]+|-moz-[\w-]+)\b/i;
  const LOOK = ["color", "background", "background-color", "opacity", "-webkit-text-fill-color", "outline", "outline-offset", "filter", "mix-blend-mode"];
  // 마지막 조각(대상)의 글 — 괄호·대괄호·따옴표 안의 빈칸과 결합자는 가르지 않는다.
  const lastCompound = (sel) => {
    let depth = 0, quote = "", cur = "";
    for (const ch of sel) {
      if (quote) { if (ch === quote) quote = ""; cur += ch; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      if (ch === "(" || ch === "[") depth += 1;
      if (ch === ")" || ch === "]") depth -= 1;
      if (depth === 0 && (ch === " " || ch === ">" || ch === "+" || ch === "~")) { cur = ""; continue; }
      cur += ch;
    }
    return cur;
  };
  // 엔진이 모르는 속성 연산자(*= ^= $= ~= |=)까지 이 요소의 속성 값으로 직접 따진다 — 속성이 없거나 값이 안 맞으면 닿지 않는다.
  const attrsHold = (text, el) => [...text.matchAll(/\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]*)))?\s*\]/g)].every(([, name, op, a, b, c]) => {
    const have = el.attrs?.[name];
    if (have === undefined || have === null) return false;
    if (!op) return true;
    const want = a ?? b ?? c ?? "", value = String(have);
    if (op === "=") return value === want;
    if (op === "*=") return want !== "" && value.includes(want);
    if (op === "^=") return want !== "" && value.startsWith(want);
    if (op === "$=") return want !== "" && value.endsWith(want);
    if (op === "~=") return value.split(/\s+/).includes(want);
    return value === want || value.startsWith(`${want}-`);
  });
  const unsupportedNear = (css, el) => {
    const out = [];
    for (const rule of E.flatRules(css)) {
      if (!rule.decls.some((d) => LOOK.includes(d.prop))) continue;
      for (const sel of rule.sels) {
        const parsed = E.parseSelector(sel);
        if (!parsed.bad) continue;
        const text = lastCompound(sel);
        if (PSEUDO_EL.test(text)) continue;
        const last = E.parseCompound(text.replace(/\[[^\]]*\]/g, ""));
        if ((last.tag && last.tag !== el.tag) || (last.id && last.id !== el.id) || !last.classes.every((k) => el.classes.includes(k)) || !attrsHold(text, el)) continue;
        out.push(sel);
      }
    }
    return out;
  };
  const ratio = (a, b) => (a && b ? E.ratio(a, b) : 0);

  // (나) 준비 알림이 걸린 일정 줄의 칩·요약 점 = 강조색, 자동 기록 줄의 ‘반영 대기’ 칩 = 경고색 그대로
  const { css } = await E.servedCssParts(fx, reserve);
  // ::before 는 엔진이 모르는 가상 요소라, 같은 명시도(태그 하나)의 자식 태그 x-before 로 바꿔 그 요소의 바탕을 셈한다(모든 ::before 규칙에 같게 적용된다).
  const cssDot = css.replace(/::?before\b/g, ">x-before");
  const alertChip = (node, stack) => node.tag === "em" && node.classes.includes("rp2State") && node.classes.includes("is-wait") && E.inside(stack, "rs2Item", "is-alert");
  const autoChip = (node, stack) => node.tag === "em" && node.classes.includes("rp2State") && node.classes.includes("is-wait") && !E.inside(stack, "rs2Item");
  const nextDot = (node) => node.tag === "small" && node.classes.includes("rp2SchedNext") && node.classes.includes("is-alert");
  ok(E.domPaths(reserve, alertChip).length >= 1 && E.domPaths(reserve, nextDot).length === 1, "(나) 정기 화면에 준비 알림이 걸린 일정 줄의 칩(.rs2Item.is-alert .rp2State.is-wait)과 요약의 ‘가까운 일정’(.rp2SchedNext.is-alert)이 그려진다");
  ok(E.domPaths(reserve, autoChip).length >= 1, "(나) 같은 화면의 자동 기록 줄에 ‘반영 대기’ 칩(.rp2State.is-wait — 일정 줄 밖)도 있다(대조)");
  let differs = false, softDiffers = false;
  // 적용분 Codex 재검토(검사): 글자 대비만 보면 칩의 면이 경고색 옅은 면으로 돌아가도(강조색 글자와 5:1 넘게 대비) 통과했다 — 칩 자체의 면과 점의 후광도 견준다.
  const lastColor = (value) => E.hexOf((String(value || "").match(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))\s*$/) || [])[1] || "");
  for (const dark of [false, true]) for (const tone of TONES) {
    const chip = E.pathOf(reserve, alertChip, { dark, tone, label: "일정 칩" });
    const accent = E.hexOf(E.computed(css, chip, "--ab12-accent")), warn = E.hexOf(E.computed(css, chip, "--ab12-warn-text"));
    const soft = E.hexOf(E.computed(css, chip, "--ab12-accent-soft")), warnBg = E.hexOf(E.computed(css, chip, "--ab12-warn-bg"));
    if (accent && warn && accent !== warn) differs = true;
    if (soft && warnBg && soft !== warnBg) softDiffers = true;
    const fg = E.colorOf(css, chip), bg = E.solidBackdrop(css, chip).color, need = E.isLarge(E.fontOf(css, chip)) ? 3 : 4.5;
    ok(fg === accent && ratio(fg, bg) >= need, `(나) ${themeName(dark, tone)}: 일정 칩 글자 = 강조색 ${accent}, 실제로 깔린 면 ${bg} 위 ${ratio(fg, bg).toFixed(2)}:1 ≥ ${need}`);
    ok(soft && E.backgroundOf(css, chip) === soft, `(나) ${themeName(dark, tone)}: 일정 칩의 면 = 강조색 옅은 면 ${soft} (${E.backgroundOf(css, chip) || "없음"})`);
    const dot = E.pathOf(reserve, nextDot, { dark, tone, label: "요약 점" }, { tag: "x-before" });
    const dotBg = E.backgroundOf(cssDot, dot);
    ok(dotBg && dotBg === E.hexOf(E.computed(cssDot, dot, "--ab12-accent")), `(나) ${themeName(dark, tone)}: 요약 ‘가까운 일정’ 의 점 = 강조색 (${dotBg || "없음"})`);
    const halo = E.computed(cssDot, dot, "box-shadow") || "";
    ok(soft && lastColor(halo) === E.hexOf(E.computed(cssDot, dot, "--ab12-accent-soft")), `(나) ${themeName(dark, tone)}: 요약 점의 후광 = 강조색 옅은 면 (${halo || "없음"})`);
    const auto = E.pathOf(reserve, autoChip, { dark, tone, label: "자동 기록 칩" });
    ok(E.colorOf(css, auto) === warn, `(나) ${themeName(dark, tone)}: 자동 기록 줄의 ‘반영 대기’ 칩은 경고색 그대로 (${E.colorOf(css, auto)} = ${warn})`);
  }
  ok(differs, "(나) 강조색과 경고색이 다른 톤이 있다 — 위 단언이 둘을 가른다");
  ok(softDiffers, "(나) 강조색 옅은 면과 경고색 옅은 면이 다른 톤이 있다 — 면·후광 단언이 둘을 가른다");

  // (다) 위 탭 두 칸 — 실제 요소의 이기는 글자색과 실제로 깔린 면(15px · 600/700 — 4.5:1, 두 면은 3:1)
  const tabOn = (node, stack) => node.tag === "a" && node.classes.includes("on") && E.inside(stack, "abMoneyPlanTabs");
  const tabOff = (node, stack) => node.tag === "a" && !node.classes.includes("on") && E.inside(stack, "abMoneyPlanTabs");
  for (const [name, html] of [["예산", budgets], ["정기", reserve]]) {
    const { css: pageCss } = await E.servedCssParts(fx, html);
    // 적용분 Codex 재검토(검사): 1280 폭만 재면 휴대폰 폭에서만 걸리는 규칙(@media max-width)을 못 본다 — 360 폭도 잰다.
    for (const width of [1280, 360]) for (const dark of [false, true]) for (const tone of TONES) {
      const on = E.pathOf(html, tabOn, { dark, tone, label: "고른 탭" }), off = E.pathOf(html, tabOff, { dark, tone, label: "안 고른 탭" });
      const onFg = E.colorOf(pageCss, on, width), onBg = backdrop(pageCss, on, width), offFg = E.colorOf(pageCss, off, width), offBg = backdrop(pageCss, off, width);
      ok(ratio(onFg, onBg) >= 4.5 && ratio(offFg, offBg) >= 4.5 && ratio(onBg, offBg) >= 3,
        `(다) ${name} 화면 ${width}px ${themeName(dark, tone)}: 고른 칸 ${onFg}/${onBg} ${ratio(onFg, onBg).toFixed(2)} · 안 고른 칸 ${offFg}/${offBg} ${ratio(offFg, offBg).toFixed(2)} · 두 면 ${ratio(onBg, offBg).toFixed(2)}`);
    }
    {
      const on = E.pathOf(html, tabOn, { label: "고른 탭" }), off = E.pathOf(html, tabOff, { label: "안 고른 탭" });
      const near = [...new Set([...unsupportedNear(pageCss, on), ...unsupportedNear(pageCss, off)])];
      ok(near.length === 0, `(다) ${name} 화면: 엔진이 모르는 선택자 가운데 위 탭에 닿을 수 있는 규칙이 없다 — 대비·외곽선 셈이 빠뜨린 규칙 없음 (${near.length}개${near.length ? `: ${near.slice(0, 3).join(" | ")}` : ""})`);
    }
    // (라) 강제 색 모드 — 엔진은 forced-colors 미디어를 건너뛰므로 그 미디어만 늘 맞는 조건으로 바꿔 셈한다(밝은 테마 요소, 초점 없음 · 키보드 초점)
    const forced = pageCss.replace(/@media\s*\(\s*forced-colors\s*:\s*active\s*\)/g, "@media (min-width:0px)");
    const element = (match, states = []) => {
      const [root, ...rest] = E.domPaths(html, match)[0];
      const last = rest.pop();
      return E.chain({ ...root, attrs: { ...root.attrs, "data-ab-resolved-theme": "light" } }, ...rest, { ...last, states });
    };
    const outline = (el, prop = "outline") => E.cascade(forced, el, prop, 1280)?.value || "";
    const onPlainEl = element(tabOn), onFocusEl = element(tabOn, ["focus-visible"]);
    const onPlain = outline(onPlainEl), onFocus = outline(onFocusEl), offPlain = outline(element(tabOff));
    ok(/^2px solid highlight$/i.test(onPlain) && /^3px solid highlight$/i.test(onFocus) && !/highlight/i.test(offPlain),
      `(라) ${name} 화면 강제 색 모드: 고른 탭 = Highlight 2px 외곽선, 키보드 초점이면 셸의 초점 고리(3px)가 이긴다, 안 고른 탭에는 그 외곽선이 없다 (${onPlain || "없음"} · ${onFocus || "없음"} · ${offPlain || "없음"})`);
    // 적용분 Codex 재검토(검사): 외곽선 간격도 본다 — 고른 탭의 외곽선은 칸 안쪽(-4px, 탭 줄 밖으로 넘치지 않게), 초점 고리는 셸 규칙의 바깥 3px.
    const onOffset = outline(onPlainEl, "outline-offset"), focusOffset = outline(onFocusEl, "outline-offset");
    ok(/^-4px$/.test(onOffset) && /^3px$/.test(focusOffset), `(라) ${name} 화면 강제 색 모드: 고른 탭 외곽선 간격 -4px, 키보드 초점 고리 간격 3px (${onOffset || "없음"} · ${focusOffset || "없음"})`);
    const nearForced = [...new Set([...unsupportedNear(forced, onPlainEl), ...unsupportedNear(forced, onFocusEl)])];
    ok(nearForced.length === 0, `(라) ${name} 화면 강제 색 모드: 엔진이 모르는 선택자 가운데 고른 탭에 닿을 수 있는 규칙이 없다 (${nearForced.length}개${nearForced.length ? `: ${nearForced.slice(0, 3).join(" | ")}` : ""})`);
  }

  // (마) 새 일정 폼(기본 연 1회)에서 펴 둔 칸과 필수 칸, ‘더 정하기’ 에 접힌 칸 — 이 판의 업데이트 소식은 그 폼을 ‘세 칸’ 이라 하지 않는다
  const start = reserve.indexOf('action="/admin/reserve-plan/create"');
  const addForm = start < 0 ? "" : reserve.slice(reserve.lastIndexOf("<form", start), reserve.indexOf("</form>", start) + 7);
  const moreAt = addForm.indexOf('<details class="rp2More"');
  const openPart = moreAt < 0 ? "" : addForm.slice(0, moreAt);
  // 적용분 Codex 재검토(검사): 펴 둔 부분의 필수 칸만 세면 접힌 칸에 required 가 붙거나 ‘더 정하기’ 가 처음부터 펼쳐져도 통과했다 — 폼 전체의 켜진 필수 칸을 세고,
  // 접힌 묶음은 닫혀 있고(open 없음) 그 안의 칸은 필수가 아님을 본다.
  const fieldTags = (text) => [...text.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)].map((m) => m[0]);
  const nameOf = (tag) => (tag.match(/\sname="([^"]+)"/) || [])[1];
  const required = fieldTags(addForm).filter((tag) => /\srequired\b/.test(tag) && !/\sdisabled\b/.test(tag)).map(nameOf);
  const moreTag = moreAt < 0 ? "" : (addForm.slice(moreAt).match(/^<details\b[^>]*>/) || [""])[0];
  const foldedTags = moreAt < 0 ? [] : fieldTags(addForm.slice(moreAt)).filter((tag) => nameOf(tag));
  const folded = foldedTags.map(nameOf);
  ok(required.join(",") === "name,amount,due_month_1,due_day" && fieldTags(openPart).some((tag) => nameOf(tag) === "due_day") && /<option value="annual" selected>연 1회<\/option>/.test(openPart),
    `(마) 새 일정 폼의 처음 주기는 연 1회이고 폼 전체에서 채울 칸은 이름·금액·1번째 달·며칠 넷이다 (${required.join(",") || "폼 없음"})`);
  ok(folded.join(",") === "category,payment_method,memo" && moreTag && !/\sopen\b/.test(moreTag) && foldedTags.every((tag) => !/\srequired\b/.test(tag)),
    `(마) 분류·결제수단·메모는 닫힌 ‘더 정하기’ 에 접혀 있고 필수가 아니다 (${folded.join(",") || "없음"} · ${moreTag || "접힌 묶음 없음"})`);
  const updates = await audit.page(fx, "/updates", { cookie: "" });
  const block = (String(updates.html).match(/<div class="pubUpdate" id="v229151">[\s\S]*?<\/ul><\/div>/) || [""])[0];
  ok(updates.status === 200 && block.includes("납부·입금 일정은 한 줄씩 보이게 하고, 줄을 누르면 그 자리에서 고치게 했습니다.") && !block.includes("세 칸"),
    `(마) 이 판의 업데이트 소식은 일정을 줄에서 고친다고 말하고 ‘세 칸’ 이라 하지 않는다 (${updates.status}, ${block.length}자)`);
}));
}

// ════ 8부: 적용분 Codex 재검토 — 정기 화면의 한 번 읽기 · 바깥에서 온 기억 표시 머리 · 준비 알림의 글 ════
// (가) 재검토 P2: 정기 화면(/reserve-plans)은 기억한 가계부를 열 수 없을 때 참여 목록을 한 번 더 읽어 403·404 를 정했다 — 그 둘째 읽기가 실패하면 500 이 되고 기억이
//      남았고, 두 읽기 사이에 역할이 바뀌면 판정이 어긋났다. 이제 처음 읽은 목록(거르기 전)으로 한 번에 정한다(참여 목록 읽기 1번). 안내 화면의 사용자 이름은 머리에만
//      쓰므로 그 읽기가 실패해도 이름 없이 그린다.
// (나) 재검토 P3: 라우터는 주소에 id 가 있으면 요청을 그대로 넘겨, 바깥 요청이 기억 표시 머리(x-ab-household-memory: 1)를 달고 오면 처리기들이 주소에 직접 적은 id 를
//      기억에서 온 것으로 봤다(303 이 403·404 로, 404 가 다른 화면으로). 입구에서 그 머리를 떼므로 머리가 있어도 없을 때와 같은 응답이다. 기억 쿠키로 채우는 길은 그대로다.
// (다) 재검토 ‘확인 필요’ + 확인하며 찾은 펼친 줄: 접힌 ‘가까운 일정’ 과 일정 줄의 준비 알림이 색(점·칩)으로만 갈렸다 — 접힌 줄에 글(지출 ‘준비 알림’ · 수입 ‘입금 예정’,
//      앱의 요약 띠와 같은 말), 펼친 줄의 칩에 화면 읽기용 글과 고치기 단추 이름, 강제 색 모드에서만 보이는 투명 외곽선.
{
const ok = (cond, label) => okAll(cond, `8부 ${label}`);
const E = await imp("validation/lib-css-engine-v22981.mjs");
const STALE = "/my/households?msg=household_memory_stale";
const cleared = (setCookie) => /ab_hh=;[^,]*Max-Age=0/.test(setCookie || "");
const touched = (setCookie) => /ab_hh=/.test(setCookie || "");
const memberRead = ({ url, method }) => method === "GET" && url.pathname === "/rest/v1/household_members" && Boolean(url.searchParams.get("user_id"));

// (가) 기억한 가계부가 승인 대기 · 이용 제한 · 지워짐 — 참여 목록의 둘째 읽기는 없다(있으면 실패시킨다)
for (const kind of ["pending", "blocked", "deleted"]) {
  await audit.withClock("2026-10-21", () => audit.fixture(async (fx) => {
    if (kind === "deleted") {
      fx.db.households = fx.db.households.filter((h) => h.id !== "house-trip");
      fx.db.household_members = fx.db.household_members.filter((m) => m.household_id !== "house-trip");
    } else fx.db.household_members.find((m) => m.user_id === "user-bin" && m.household_id === "house-trip").role = kind;
    let reads = 0;
    const stop = audit.intercept((req) => {
      if (!memberRead(req)) return undefined;
      reads += 1;
      return reads > 1 ? audit.failure() : undefined;
    });
    try {
      const res = await audit.page(fx, "/reserve-plans", { cookie: `${fx.cookie}; ab_hh=house-trip` });
      const want = kind === "deleted" ? res.status === 303 && res.location === STALE : res.status === 403;
      ok(want && cleared(res.setCookie) && reads === 1, `(가) 기억한 가계부가 ${kind} 일 때 정기 화면 = 처음 읽은 참여 목록으로 ${kind === "deleted" ? "고르기 화면" : "접근 안내(403)"} + 기억 지우기, 참여 목록은 한 번만 읽는다 (${res.status} ${res.location || ""}, 읽기 ${reads}번)`);
    } finally { stop(); }
  }));
}
// (가) 안내 화면 머리의 사용자 이름은 세션 확인이 이 요청 안에 둔 사용자 줄을 쓴다 — 실패 길이 사용자 표 읽기를 더하지 않는다(보통 화면과 같은 횟수. 그 줄이 없으면 이름 없이 그린다)
await audit.withClock("2026-10-21", () => audit.fixture(async (fx) => {
  fx.db.household_members.find((m) => m.user_id === "user-bin" && m.household_id === "house-trip").role = "pending";
  const userReads = async (path, cookie) => {
    let reads = 0;
    const stop = audit.intercept(({ url, method }) => { if (method === "GET" && url.pathname === "/rest/v1/users") reads += 1; return undefined; });
    try { return { res: await audit.page(fx, path, { cookie }), reads }; } finally { stop(); }
  };
  const base = await userReads("/reserve-plans?household_id=house-home", fx.cookie);
  const fail = await userReads("/reserve-plans", `${fx.cookie}; ab_hh=house-trip`);
  ok(base.res.status === 200 && fail.res.status === 403 && fail.res.html.includes("참여 승인 대기 중") && fail.res.html.includes("Bin님") && cleared(fail.res.setCookie) && fail.reads === base.reads,
    `(가) 정기 화면의 접근 안내(403)는 이 요청의 사용자 줄로 이름을 쓰고 사용자 표 읽기를 더하지 않는다 + 기억 지우기 (${fail.res.status}, 사용자 표 읽기 ${fail.reads}번 · 보통 화면 ${base.reads}번)`);
}));

// (나) 바깥 요청이 기억 표시 머리를 달고 와도 주소에 직접 적은 id 의 응답은 같다(쿠키 기억도 건드리지 않는다)
const send = (fx, path, { forged = false, cookie = fx.cookie } = {}) => audit.app.fetch(new Request(audit.BASE + path, {
  headers: { cookie, accept: "text/html", ...(forged ? { "x-ab-household-memory": "1" } : {}) },
}), fx.env, audit.ctx);
const sameAnswer = async (fx, path, label, options = {}) => {
  const plain = await send(fx, path, options), forged = await send(fx, path, { ...options, forged: true });
  const where = (res) => `${res.status} ${res.headers.get("location") || ""}`.trim();
  ok(where(forged) === where(plain) && !touched(forged.headers.get("set-cookie")) && !touched(plain.headers.get("set-cookie")),
    `(나) ${label} ${path}: 기억 표시 머리를 달아도 머리 없을 때와 같은 응답 (${where(plain)} / ${where(forged)})`);
  return { plain, forged };
};
await audit.withClock("2026-10-21", () => audit.fixture(async (fx) => {
  fx.db.household_members.find((m) => m.user_id === "user-bin" && m.household_id === "house-trip").role = "pending";
  await sameAnswer(fx, "/budgets?household_id=house-nope", "내 것이 아닌 id");
  await sameAnswer(fx, "/reserve-plans?household_id=house-nope", "내 것이 아닌 id");
  await sameAnswer(fx, "/reserve-plans?household_id=house-trip", "승인 대기 가계부");
  await sameAnswer(fx, "/my/settings?household_id=house-nope", "내 것이 아닌 id");
  // 이 판 전부터 같은 머리를 보던 화면(구성원·홈)도 입구에서 떼므로 같다
  const members = await sameAnswer(fx, "/my/members?household_id=house-nope", "이 판 전부터 머리를 보던 화면");
  ok(members.plain.status === 404, `(나) 대조: 구성원 화면에 내 것이 아닌 id 를 적으면 찾을 수 없음(404) (${members.plain.status})`);
  await sameAnswer(fx, "/my?household_id=house-nope", "이 판 전부터 머리를 보던 화면");
  // 기억 쿠키로 채우는 길은 그대로 — 바깥 머리가 있어도 라우터가 다시 단다
  const viaMemory = await send(fx, "/budgets", { forged: true, cookie: `${fx.cookie}; ab_hh=house-gone` });
  ok(viaMemory.status === 303 && viaMemory.headers.get("location") === STALE && cleared(viaMemory.headers.get("set-cookie")),
    `(나) 기억 쿠키(낡은 id)로 채우는 길은 바깥 머리가 있어도 그대로 고르기 화면 + 기억 지우기 (${viaMemory.status} ${viaMemory.headers.get("location") || ""})`);
}));
await audit.withClock("2026-10-21", () => audit.fixture(async (fx) => {
  fx.db.household_members = fx.db.household_members.filter((m) => m.user_id !== "user-bin");
  const settings = await sameAnswer(fx, "/my/settings?household_id=house-nope", "남은 가계부가 0개일 때");
  ok(settings.plain.status === 303 && settings.plain.headers.get("location") === "/budgets?household_id=house-nope", `(나) 대조: 남은 가계부가 0개일 때 주소에 적은 id 의 ‘전체 요약’ 은 예전처럼 예산 화면으로 (${settings.plain.status})`);
}));

// (다) 준비 알림의 글 — 접힌 줄 · 펼친 줄(고치는 사람 · 보기만 하는 사람) · 강제 색 모드 외곽선
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  const setting = fx.db.accountbook_settings.find((row) => row.key === "reserve_plans:house-home");
  const base = { id: "reserve-1", name: "자동차보험", amount: 1200000, due_months: [8], recurrence: "annual" };
  const view = async () => (await audit.page(fx, "/reserve-plans?month=2026-07&household_id=house-home")).html;
  // 태그에 다른 속성이 붙어도 읽게 class 뒤는 [^>]* 로 둔다(변이 실행에서 title 을 더하자 접힌 줄을 못 읽었다).
  const nextLine = (html) => ((html.match(/<small class="rp2SchedNext[^"]*"[^>]*>([\s\S]*?)<\/small>/) || [])[1] || "").replace(/<[^>]+>/g, "");
  const rowOf = (html) => (html.match(/<li class="rp2Item rs2Item[^"]*"[\s\S]*?<\/li>/) || [""])[0];
  const chipOf = (row) => (row.match(/<em class="rp2State[^"]*"[^>]*>([\s\S]*?)<\/em>/) || [])[1] || "";
  const labelOf = (row) => (row.match(/<summary class="rp2Row" aria-label="([^"]*)"/) || [])[1] || "";

  // 지출 일정 · 알림 창 안(기본 90일 — 16일 남음)
  setting.value = JSON.stringify([base]);
  let html = await view();
  let row = rowOf(html);
  ok(/class="rp2SchedNext is-alert"/.test(html) && nextLine(html).endsWith(" · 준비 알림"), `(다) 알림 창 안의 지출 일정: 접힌 ‘가까운 일정’ 끝에 ‘준비 알림’ (${nextLine(html)})`);
  ok(/class="rp2Item rs2Item is-alert"/.test(row) && chipOf(row) === `16일 남음<span class="k2Sr"> · 준비 알림</span>` && labelOf(row).endsWith("16일 남음 · 준비 알림 · 눌러서 고치기"),
    `(다) 알림 창 안의 지출 일정 줄: 칩에 화면 읽기용 ‘준비 알림’, 고치기 단추 이름에도 (${chipOf(row)} | ${labelOf(row)})`);
  // 강제 색 모드: 색이 시스템 색으로 바뀌면 칩의 강조가 사라진다 — 투명 외곽선은 그 모드에서만 보인다(보통 화면에서는 투명)
  const { css } = await E.servedCssParts(fx, html);
  const alertChip = (node, stack) => node.tag === "em" && node.classes.includes("rp2State") && E.inside(stack, "rs2Item", "is-alert");
  for (const dark of [false, true]) {
    const chip = E.pathOf(html, alertChip, { dark, label: "알림 칩" });
    const outline = E.cascade(css, chip, "outline", 1280)?.value || "";
    ok(/^1px solid transparent$/.test(outline), `(다) ${dark ? "어두운" : "밝은"} 테마: 알림 칩에 강제 색 모드에서만 보이는 투명 외곽선 (${outline || "없음"})`);
  }

  // 같은 일정 · 알림 기준 1일(16일 남음은 창 밖) — 글도 외곽선 규칙도 붙지 않는다
  setting.value = JSON.stringify([{ ...base, alert_days: [1] }]);
  html = await view();
  row = rowOf(html);
  ok(!/rp2SchedNext is-alert/.test(html) && nextLine(html) && !/준비 알림|입금 예정/.test(nextLine(html)), `(다) 알림 창 밖의 같은 일정: 접힌 줄에 알림 글이 없다 (${nextLine(html)})`);
  ok(row && !/is-alert/.test(row) && !row.includes("k2Sr") && !/준비 알림|입금 예정/.test(labelOf(row)), `(다) 알림 창 밖의 같은 일정 줄: 칩·단추 이름에 알림 글이 없다 (${chipOf(row)} | ${labelOf(row)})`);

  // 수입 일정 · 알림 창 안 — 앱이 수입에 쓰는 말 ‘입금 예정’
  setting.value = JSON.stringify([{ ...base, id: "reserve-in", name: "아동수당", amount: 100000, type: "income" }]);
  html = await view();
  row = rowOf(html);
  ok(nextLine(html).endsWith(" · 입금 예정") && !nextLine(html).includes("준비 알림"), `(다) 알림 창 안의 수입 일정: 접힌 줄 끝에 ‘입금 예정’ (${nextLine(html)})`);
  ok(chipOf(row) === `16일 남음<span class="k2Sr"> · 입금 예정</span>` && labelOf(row).includes("16일 남음 · 입금 예정 · 눌러서 고치기"), `(다) 알림 창 안의 수입 일정 줄: 칩·단추 이름에 ‘입금 예정’ (${chipOf(row)} | ${labelOf(row)})`);

  // 보기만 하는 사람(고치기 단추 없음) — 칩의 화면 읽기용 글이 그 줄의 유일한 알림 글이다
  setting.value = JSON.stringify([base]);
  fx.db.household_members.find((m) => m.user_id === "user-bin" && m.household_id === "house-home").role = "viewer";
  html = await view();
  row = rowOf(html);
  ok(!row.includes("<summary") && chipOf(row) === `16일 남음<span class="k2Sr"> · 준비 알림</span>`, `(다) 보기만 하는 사람의 알림 줄: 칩에 화면 읽기용 ‘준비 알림’ (${chipOf(row)})`);
}));
}


const failed = results.filter((r) => !r.ok);
for (const r of failed) console.log(`실패 · ${r.name}`);
assert.equal(failed.length, 0, `계획·리포트 개편 검사 실패 ${failed.length}건 / ${results.length}`);
console.log(`계획·리포트 개편 검사 통과 (${results.length} checks)`);
