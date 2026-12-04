// V22.9.159 서버 화면·데이터 결함 고침 검사 — 가져오기의 금액 칸 방향, 정기 항목 두 창 고치기, 반복 후보의 말일, 무지출 챌린지의 끝난 뒤 기록,
// 홈 ‘분류·키워드’ 바로가기의 달, 예산 머리 카드의 ‘계획 차액’, 기록 0건 가계부 홈의 첫 기록 단추.
//
// ── 무엇을 보나 ──
//  사용자 2026-12-05 피드백 검토(재현된 결함 표 2·3절)의 서버 쪽 몫.
//   A D1 가져오기  금액이 지출(출금)·수입(입금) 금액 칸 한쪽에만 있고 구분 글이 반대로 읽히면(출금 칸 + ‘입금’·‘급여이체 출금’·‘Credit Card Purchase’,
//                  입금 칸 + ‘출금’) 금액 칸 방향을 두고 확인 필요 + 까닭 글 · 음수는 구분 글이 없던 것과 같은 규칙 · 정상 꼴(출금 칸 + ‘출금’, 입금 칸 +
//                  ‘입금’, 한 금액 칸 + 부호·구분, 백업 CSV)은 그대로 · 웹 미리보기의 체크·‘N건 선택’·‘선택한 수입·지출’ 처음 값 = 기본 선택 그대로 저장한
//                  결과 · 모두 고르면 ‘저장 후보 전체’ 와 같은 저장 · 관리자 가져오기(/admin/import/json)도 같은 방향 · JSON 백업 복구 길은 해석기를 쓰지 않음.
//   B D2 정기 항목  고치기 칸의 숨김 판(rev) = 고칠 수 있는 칸 여덟의 해시(last_applied_month 는 빼고) · 두 창에서 고치면 나중 저장은 쓰지 않고
//                  recurring_changed_elsewhere 로 돌려보냄(쓰기 0) · 안내 글 · 새 판으로 다시 저장하면 됨 · 판 없는 요청은 예전처럼 받음 · 새 항목
//                  추가는 판을 보지 않음 · 옛 길 /my/recurring/save 도 같은 확인 · 판이 달라도 저장해서 바뀌는 칸이 없으면(같은 칸을 두 번 누름, 다른
//                  창이 같은 값으로 먼저 저장) 쓰지 않고 그 길의 보통 저장 성공(설정·행 쓰기 0, 잠금 잡기·풀기만) — 켜짐은 저장 규칙대로(꺼 둔 채·다시
//                  켜기), 옛 길의 보내지 않은 지출자는 기존 값으로 견줌.
//   C D3 스마트 도구  반복 후보의 지정일 상한 31(31 = ‘말일’), 1~30 은 그 날 그대로.
//   D D3+ 반복 후보  본 날이 모두 그달 말일이면 31, 하나라도 아니면 평균 · 생활비 리포트의 후보 글도 ‘말일’.
//   E D5 무지출 챌린지  기록 여부는 오늘과 챌린지 끝날 가운데 이른 날까지 본다(끝난 뒤 기록 하나로 지난 기간을 성공으로 세지 않음).
//   F W5  홈 ‘분류·키워드’ 바로가기와 시작 가이드 5단계가 보던 달을 싣는다.
//   G W8  예산 머리 카드 셋째 칸 = ‘계획 차액(예상 수입 − 지출 예산)’(넘긴 달·예상 수입 없는 달 포함).
//   H W9  가계부 전체 기록 0건 + 쓸 수 있음 + 이번 달 = 머리 카드 말이 ‘첫 기록 남기기’(data-ab-quick-open), 예산 권유는 그 아래 · 데스크톱 CSS 가
//         숨기지 않음 · 기록이 있거나 모르거나 쓸 수 없거나 다른 달이면 그대로 · 존재 확인 읽기는 한 번.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 변이 시험(고친 줄을 하나씩 되돌리거나 비틀면 이 검사가 떨어지는지 — 22개)은 판 폴더의 work/mutation-data/ 에 있다.
// 실행: node validation/validate-v229159-data-fixes.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { readFileSync } from "node:fs";
import app, { buildReportChallenge, parseFlexibleImportRecords, renderReportChallenge, reportChallengeSettingsKey } from "../src/index.js";
import { BASE, ctx, fixture, formFields, intercept, page, post, putSetting, withClock } from "./lib-audit-v22934.mjs";
import { seedRich } from "./lib-home-seed-v229150.mjs";
import { budgetPlanMessage, recurringRuleRevV229159 } from "../src/modules/domain/budgets.js";
import { detectRecurringCandidates } from "../src/modules/admin/pc-analysis-calendar.js";

let checks = 0;
const failures = [];
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { ok(actual === expected, `${msg} (실제 ${JSON.stringify(actual)} · 기대 ${JSON.stringify(expected)})`); }
async function section(name, task) {
  try { await task(); } catch (error) { checks += 1; failures.push(`${name}: 예외 ${String(error?.stack || error).split("\n").slice(0, 3).join(" | ").slice(0, 500)}`); }
}
const NL = "\n";
const HH = "house-home";
const text = (html) => String(html || "").replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const kst = (ymd) => Date.parse(`${ymd}T12:00:00+09:00`);
// 저장소(/rest/v1/) 요청을 적는다 — 쓰기(GET·HEAD 가 아닌 것)와 그 표 이름.
async function recorded(task) {
  const calls = [];
  const restore = intercept(({ url, method }) => { if (url.pathname.startsWith("/rest/v1/")) calls.push({ method, table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search) }); return null; });
  try { const result = await task(); return { result, calls, writes: calls.filter((c) => c.method !== "GET" && c.method !== "HEAD") }; } finally { restore(); }
}
async function adminCookieOf(fx) {
  fx.env.ADMIN_PASSWORD = "v159-admin-pass"; fx.env.ADMIN_SESSION_SECRET = "v159-admin-secret";
  const login = await post(fx, "/login", { password: "v159-admin-pass", return_to: "/ops-monitor" }, { cookie: "" });
  return (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
}

// ─────────────────────────── A. D1 가져오기의 금액 칸 방향 ───────────────────────────
const parse = (csv) => parseFlexibleImportRecords(csv, HH, "user-x", { importYear: 2026, source: "my_import" });
const BANK = ["거래일자,거래구분,적요,출금액,입금액,잔액", "2026-11-02,Credit Card Purchase,카드 결제,18000,,982000", "2026-11-03,급여이체 출금,급여이체,250000,,732000", "2026-11-04,출금,편의점,15000,,717000"].join(NL);
const oneRow = (typeText, out, inn) => parse(`거래일자,거래구분,적요,출금액,입금액${NL}2026-11-05,${typeText},메모,${out},${inn}`).rows[0] || null;
const conflictWord = (typeText, read, column) => `구분 칸(‘${typeText}’)은 ${read} 읽히지만 금액이 ${column} 금액 칸에 있어 금액 칸을 따랐습니다. 확인 후 저장하세요.`;

await section("A1 해석기", async () => {
  const p = parse(BANK);
  eq(p.rows.map((r) => `${r.type}:${r.amount}:${r._import_needs_confirmation}`).join(" "), "expense:18000:true expense:250000:true expense:15000:false", "A1 출금 칸의 돈은 구분 글이 수입처럼 읽혀도 지출이고, 어긋난 두 행만 확인 필요");
  ok(p.rows[0]._import_warnings.includes(conflictWord("Credit Card Purchase", "수입으로", "지출(출금)")), `A1 어긋난 행의 까닭 글 (${JSON.stringify(p.rows[0]._import_warnings)})`);
  ok(p.rows[1]._import_warnings.includes(conflictWord("급여이체 출금", "수입으로", "지출(출금)")), "A1 ‘급여이체 출금’ 의 까닭 글");
  eq(p.rows[2]._import_warnings.length, 0, "A1 구분 글과 금액 칸이 맞는 행은 경고가 없다");
  eq(p.rows.reduce((sum, r) => sum + (r.type === "income" ? 1 : -1) * r.amount, 0), -283000, "A1 해석 순변동 = 출금 칸 합계(−283,000원 — 예전 +253,000원)");
  eq(p.rows[0].category, "기타지출", "A1 어긋난 행의 분류는 지출 쪽 추정(예전 수입 분류 ‘기타수입’ 아님)");
});

await section("A2 구분 글 하나씩", async () => {
  const table = [
    // [구분 글, 출금, 입금, 기대 구분, 확인 필요]
    ["Credit Card Purchase", "10000", "", "expense", true],
    ["급여이체 출금", "10000", "", "expense", true],
    ["CREDIT CARD", "10000", "", "expense", true],
    ["입금", "10000", "", "expense", true],
    ["급여 출금", "10000", "", "expense", true],
    ["수입", "10000", "", "expense", true],
    ["Credit Card Refund", "10000", "", "expense", true],
    ["출금", "10000", "", "expense", false],
    ["카드출금", "10000", "", "expense", false],
    ["체크카드 출금", "10000", "", "expense", false],
    ["Debit Card Payment", "10000", "", "expense", false],
    ["타행이체 출금", "10000", "", "expense", false],
    ["카드 대금 출금", "10000", "", "expense", false],
    ["지출", "10000", "", "expense", false],
    ["", "10000", "", "expense", false],
    ["일시불", "10000", "", "expense", false],
    ["출금", "", "10000", "income", true],
    ["지출", "", "10000", "income", true],
    ["카드결제", "", "10000", "income", true],
    ["입금", "", "10000", "income", false],
    ["급여", "", "10000", "income", false],
    ["이자", "", "10000", "income", false],
  ];
  for (const [typeText, out, inn, type, confirm] of table) {
    const row = oneRow(typeText, out, inn);
    eq(row ? `${row.type}:${row._import_needs_confirmation}` : "거절", `${type}:${confirm}`, `A2 ${out ? "출금" : "입금"} 칸 + 구분 ‘${typeText}’`);
  }
  const reverse = oneRow("출금", "", "10000");
  ok(reverse?._import_warnings.includes(conflictWord("출금", "지출로", "수입(입금)")), `A2 입금 칸 + ‘출금’ 의 까닭 글 (${JSON.stringify(reverse?._import_warnings)})`);
});

await section("A3 음수 금액", async () => {
  // 구분 글이 금액 칸과 어긋나면 그 글은 없던 것처럼 본다 — 음수의 환불(지출 칸)·수입 정정(입금 칸) 규칙도 금액 칸으로 정한다.
  const pick = (row) => row ? `${row.type}:${row.category}:${row._import_needs_confirmation}` : "거절";
  eq(pick(oneRow("입금", "-10000", "")), pick(oneRow("", "-10000", "")), "A3 출금 칸 음수 + ‘입금’ = 구분 글 없는 출금 칸 음수(환불)");
  eq(pick(oneRow("입금", "-10000", "")), "income:환급:true", "A3 출금 칸 음수는 환급(수입)·확인 필요");
  eq(pick(oneRow("출금", "", "-10000")), pick(oneRow("", "", "-10000")), "A3 입금 칸 음수 + ‘출금’ = 구분 글 없는 입금 칸 음수(수입 정정)");
  eq(pick(oneRow("출금", "", "-10000")), "expense:기타지출:true", "A3 입금 칸 음수는 수입 정정(지출)·확인 필요");
  ok(oneRow("입금", "-10000", "")?._import_warnings.some((w) => w.startsWith("구분 칸(‘입금’)은 수입으로 읽히지만")), "A3 음수에도 어긋남 까닭 글을 남긴다");
});

await section("A4 정상 꼴 그대로", async () => {
  const shape = (rows) => rows.map((r) => `${r.type}:${r.amount}:${r._import_needs_confirmation}:${r._import_warnings.length}`).join(" ");
  eq(shape(parse(`거래일자,거래구분,적요,출금액,입금액${NL}2026-11-05,출금,점심,12000,${NL}2026-11-06,입금,급여,,3000000`).rows), "expense:12000:false:0 income:3000000:false:0", "A4 출금 칸 + ‘출금’, 입금 칸 + ‘입금’");
  eq(shape(parse(`날짜,구분,금액,내용${NL}2026-07-01,지출,12000,점심${NL}2026-07-02,수입,3000000,월급`).rows), "expense:12000:false:0 income:3000000:false:0", "A4 한 금액 칸 + 구분 글");
  eq(shape(parse(`날짜,구분,금액,내용${NL}2026-07-01,지출,-4500,커피${NL}2026-07-02,지출,-12000,점심${NL}2026-07-25,수입,3000000,월급`).rows), "expense:4500:false:0 expense:12000:false:0 income:3000000:false:0", "A4 한 금액 칸 + 부호(음수 = 지출 파일)");
  eq(shape(parse(`날짜,금액,내용${NL}2026-07-01,12000,점심`).rows), "expense:12000:false:0", "A4 구분 칸 없는 표");
  eq(shape(parse(`날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID${NL}2026-07-01,지출,12000,식비,점심,국민카드,,web,${NL}2026-07-02,수입,50000,부수입,중고 판매,계좌이체,,web,`).rows), "expense:12000:false:0 income:50000:false:0", "A4 이 앱의 백업 CSV");
});

async function importFixture(task) {
  await withClock("2026-11-20", () => fixture(async (fx) => {
    const OWNER = "11111111-1111-4111-8111-111111111111";
    const MEMBER = "22222222-2222-4222-8222-222222222222";
    for (const [name, rows] of Object.entries(fx.db)) if (Array.isArray(rows)) fx.db[name] = JSON.parse(JSON.stringify(rows).replaceAll("user-bin", OWNER).replaceAll("user-wifi", MEMBER));
    fx.db.__import_rpc_available = true;
    fx.cookie = await fx.cookieFor(OWNER);
    await task(fx);
  }));
}
const previewPicks = (html) => [...html.matchAll(/<input class="importPick" type="checkbox" name="selected_rows" value="(\d+)" data-amount="(\d+)" data-type="(income|expense)" data-review-needed="(\d)"([^>]*)>/g)]
  .map((m) => ({ row: Number(m[1]), amount: Number(m[2]), type: m[3], review: m[4] === "1", checked: / checked/.test(m[5]) }));
const metric = (html, label) => (html.match(new RegExp(`<span>${label}</span><b[^>]*>([^<]+)</b>`)) || [, ""])[1];
const won = (n) => `${n.toLocaleString("ko-KR")}원`;

await section("A5 웹 미리보기·기본 선택 저장", async () => {
  await importFixture(async (fx) => {
    const before = fx.db.transactions.length;
    const pv = await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-11", csv_text: BANK, skip_duplicates: "1", date_basis_mode: "default" });
    eq(pv.status, 200, "A5 미리보기가 열린다");
    const picks = previewPicks(pv.text);
    eq(picks.map((p) => `${p.row}:${p.type}:${p.review ? "확인" : "-"}:${p.checked ? "체크" : "해제"}`).join(" "), "2:expense:확인:해제 3:expense:확인:해제 4:expense:-:체크", "A5 어긋난 두 행은 지출·확인 필요·체크 해제, 맞는 행은 체크");
    ok(pv.text.includes(`<small>${conflictWord("Credit Card Purchase", "수입으로", "지출(출금)")}</small>`), "A5 미리보기 행에 까닭 글이 보인다");
    eq(metric(pv.text, "저장 후보 전체 지출"), "283,000원", "A5 저장 후보 전체 지출");
    eq(metric(pv.text, "저장 후보 전체 수입"), "0원", "A5 저장 후보 전체 수입(예전 268,000원)");
    const checked = picks.filter((p) => p.checked);
    const sumOf = (list, type) => list.filter((p) => p.type === type).reduce((s, p) => s + p.amount, 0);
    eq((pv.text.match(/<b id="selectedImportExpense">([^<]+)<\/b>/) || [, ""])[1], won(sumOf(checked, "expense")), "A5 ‘선택한 지출’ 처음 값 = 체크된 행의 합(15,000원)");
    eq((pv.text.match(/<b id="selectedImportIncome">([^<]+)<\/b>/) || [, ""])[1], won(sumOf(checked, "income")), "A5 ‘선택한 수입’ 처음 값 = 체크된 행의 합");
    eq((pv.text.match(/<b id="selectedImportCount"[^>]*>([^<]+)<\/b>/) || [, ""])[1], `${checked.length}건 선택`, "A5 ‘N건 선택’ 처음 값 = 체크된 행 수");
    const token = (pv.text.match(/name="import_token" value="([^"]+)"/) || [, ""])[1];
    const form = new URLSearchParams({ import_action: "commit", import_token: token, household_id: HH, month: "2026-11" });
    for (const p of picks) { if (p.checked) form.append("selected_rows", String(p.row)); form.append(`row_type_${p.row}`, p.type); }
    const cm = await post(fx, "/my/import", form);
    const added = fx.db.transactions.slice(before);
    eq(cm.status, 200, "A5 기본 선택 그대로 저장");
    eq(added.map((r) => `${r.type}:${r.amount}`).join(" "), "expense:15000", "A5 저장된 행 = 체크된 행 하나");
    eq(won(added.filter((r) => r.type === "expense").reduce((s, r) => s + r.amount, 0)), (pv.text.match(/<b id="selectedImportExpense">([^<]+)<\/b>/) || [, ""])[1], "A5 미리보기 ‘선택한 지출’ = 저장한 지출");
  });
  await importFixture(async (fx) => {
    const before = fx.db.transactions.length;
    const pv = await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-11", csv_text: BANK, skip_duplicates: "1", date_basis_mode: "default" });
    const picks = previewPicks(pv.text);
    const token = (pv.text.match(/name="import_token" value="([^"]+)"/) || [, ""])[1];
    const form = new URLSearchParams({ import_action: "commit", import_token: token, household_id: HH, month: "2026-11" });
    for (const p of picks) { form.append("selected_rows", String(p.row)); form.append(`row_type_${p.row}`, p.type); }
    await post(fx, "/my/import", form);
    const added = fx.db.transactions.slice(before);
    eq(added.map((r) => `${r.type}:${r.amount}`).sort().join(" "), "expense:15000 expense:18000 expense:250000", "A5 모두 고르면 세 행 모두 지출로 저장(수입 0건)");
    eq(won(added.reduce((s, r) => s + (r.type === "expense" ? r.amount : 0), 0)), metric(pv.text, "저장 후보 전체 지출"), "A5 모두 고른 저장 = ‘저장 후보 전체 지출’");
  });
});

await section("A6 관리자 가져오기", async () => {
  await withClock("2026-11-20", () => fixture(async (fx) => {
    const admin = await adminCookieOf(fx);
    ok(admin, "A6 관리자 로그인");
    const before = fx.db.transactions.length;
    const res = await app.fetch(new Request(`${BASE}/admin/import/json`, { method: "POST", headers: { cookie: admin, "content-type": "application/json", accept: "application/json", origin: BASE, "sec-fetch-site": "same-origin" }, body: JSON.stringify({ household_id: HH, user_id: "user-bin", raw_text: BANK }) }), fx.env, ctx);
    const body = await res.json();
    const added = fx.db.transactions.slice(before);
    ok(res.status === 200 && body.ok === true && body.inserted === 3, `A6 관리자 가져오기 저장 (${res.status} ${JSON.stringify(body).slice(0, 160)})`);
    eq(added.map((r) => `${r.type}:${r.amount}`).sort().join(" "), "expense:15000 expense:18000 expense:250000", "A6 관리자 길도 금액 칸 방향(출금 칸 = 지출)으로 저장한다");
  }));
  // JSON 백업 복구(admin/backup-apply.js)는 구분이 파일에 적힌 행을 그대로 쓰고 CSV 해석기를 부르지 않는다 — 이 고침의 범위 밖이다.
  const applySource = readFileSync(new URL("../src/modules/admin/backup-apply.js", import.meta.url), "utf8");
  ok(!/parseFlexibleImportRecords|parseImportedRecords|normalizeImportedRecordDetailed/.test(applySource), "A6 JSON 백업 복구 길은 CSV 해석기를 쓰지 않는다(미리보기 구분 = 백업의 구분)");
});

// ─────────────────────────── B. D2 정기 항목 두 창 고치기 ───────────────────────────
const RULE = () => ({ id: "recurring-mgmt", household_id: HH, type: "expense", amount: 50000, category: "주거/관리", memo: "관리비", payment_method: "", day_of_month: 5, user_id: "user-bin", is_active: true, last_applied_month: "2026-10", created_at: "2026-07-01T00:00:00.000Z" });
const RP = `/reserve-plans?month=2026-11&household_id=${HH}`;
function ruleForm(html, action = "/admin/recurring/save", id = "recurring-mgmt") {
  const forms = [...html.matchAll(new RegExp(`<form\\b[^>]*action="${action.replace(/[/.]/g, "\\$&")}"[^>]*>[\\s\\S]*?</form>`, "g"))].map((m) => m[0]);
  const form = forms.find((f) => f.includes(`name="id" value="${id}"`)) || "";
  return formFields(form, action);
}
const ruleNow = (fx) => fx.db.accountbook_recurring.find((r) => r.id === "recurring-mgmt");
const recurringWrites = (writes) => writes.filter((w) => /^(accountbook_recurring|transactions)/.test(w.table));
const CHANGED_TEXT = "다른 곳에서 먼저 바뀌어 저장하지 않았어요. 바뀐 내용을 확인한 뒤 다시 저장해 주세요.";

async function recurringFixture(task) {
  await withClock("2026-11-03", () => fixture(async (fx) => {
    fx.db.accountbook_recurring.push(RULE());
    await task(fx);
  }));
}

await section("B1 고치기 칸의 판", async () => {
  await recurringFixture(async (fx) => {
    const win = await page(fx, RP);
    const f = ruleForm(win.html);
    ok(f.found, "B1 정기 화면에 그 항목의 고치기 칸이 있다");
    eq(f.fields.get("rev"), recurringRuleRevV229159(ruleNow(fx)), "B1 숨김 판(rev) = 저장된 행의 판");
    ok(/^[0-9a-z]{6,12}$/.test(f.fields.get("rev") || ""), `B1 판은 짧은 글자(${f.fields.get("rev")})`);
    const addForm = win.html.match(/<section class="rp2Card rp2Add[\s\S]*?<\/section>/)?.[0] || "";
    ok(addForm.includes('action="/admin/recurring/save"') && !addForm.includes('name="rev"'), "B1 새 항목 칸에는 판이 없다");
  });
});

await section("B2 두 창", async () => {
  await recurringFixture(async (fx) => {
    const a = ruleForm((await page(fx, RP)).html);
    const b = ruleForm((await page(fx, RP)).html);
    a.fields.set("amount", "65000");
    b.fields.set("day_of_month", "10");
    const ra = await post(fx, "/admin/recurring/save", a.fields);
    ok(ra.status === 303 && ra.decoded.includes("msg=recurring_saved"), `B2 창 A 저장 (${ra.status} ${ra.decoded})`);
    const { result: rb, writes } = await recorded(() => post(fx, "/admin/recurring/save", b.fields));
    eq(rb.status, 303, "B2 창 B 는 돌려보낸다");
    ok(rb.decoded.includes("err=recurring_changed_elsewhere") && rb.decoded.endsWith("#rp-recurring-mgmt") && rb.decoded.startsWith(RP), `B2 창 B 의 안내 코드·그 줄로 (${rb.decoded})`);
    eq(`${ruleNow(fx).amount}:${ruleNow(fx).day_of_month}`, "65000:5", "B2 창 A 의 65,000원이 남고 창 B 의 10일은 쓰지 않았다");
    eq(recurringWrites(writes).length, 0, `B2 창 B 는 정기 항목·기록에 쓰지 않는다 (${JSON.stringify(writes)})`);
    // 돌아간 화면: 안내 글 + 새 판의 고치기 칸 → 다시 저장하면 된다.
    const back = await page(fx, rb.location);
    ok(text(back.html).includes(CHANGED_TEXT) && /<div class="rp2Feedback"><div class="error" role="status">다른 곳에서 먼저 바뀌어/.test(back.html), "B2 돌아간 정기 화면에 안내 글");
    const fresh = ruleForm(back.html);
    ok(fresh.fields.get("rev") && fresh.fields.get("rev") !== b.fields.get("rev"), "B2 돌아간 화면의 판은 새 값");
    eq(fresh.fields.get("amount"), "65,000", "B2 돌아간 화면은 바뀐 금액을 보인다");
    fresh.fields.set("day_of_month", "10");
    const again = await post(fx, "/admin/recurring/save", fresh.fields);
    ok(again.status === 303 && again.decoded.includes("msg=recurring_saved"), `B2 새 판으로 다시 저장 (${again.decoded})`);
    eq(`${ruleNow(fx).amount}:${ruleNow(fx).day_of_month}`, "65000:10", "B2 다시 저장하면 두 고침이 모두 남는다");
  });
});

await section("B3 판이 맞거나 없는 요청", async () => {
  await recurringFixture(async (fx) => {
    const f = ruleForm((await page(fx, RP)).html);
    // 예약 실행이 last_applied_month 를 바꿔도 막지 않는다.
    ruleNow(fx).last_applied_month = "2026-11";
    f.fields.set("memo", "관리비(고침)");
    const r = await post(fx, "/admin/recurring/save", f.fields);
    ok(r.status === 303 && r.decoded.includes("msg=recurring_saved") && ruleNow(fx).memo === "관리비(고침)", `B3 반영한 달만 바뀐 항목은 그대로 저장 (${r.decoded})`);
    // 판을 싣지 않은 고치기(이 판 전에 열어 둔 화면)는 예전처럼 받는다.
    const legacy = ruleForm((await page(fx, RP)).html);
    legacy.fields.delete("rev");
    legacy.fields.set("amount", "70000");
    const rl = await post(fx, "/admin/recurring/save", legacy.fields);
    ok(rl.status === 303 && rl.decoded.includes("msg=recurring_saved") && ruleNow(fx).amount === 70000, `B3 판 없는 고치기는 예전처럼 저장 (${rl.decoded})`);
    // 빈 판도 판 없음과 같다.
    const blank = ruleForm((await page(fx, RP)).html);
    blank.fields.set("rev", "");
    blank.fields.set("amount", "71000");
    const rbk = await post(fx, "/admin/recurring/save", blank.fields);
    ok(rbk.decoded.includes("msg=recurring_saved") && ruleNow(fx).amount === 71000, "B3 빈 판도 예전처럼 저장");
    // 새 항목 추가는 판을 보지 않는다(엉뚱한 판을 실어도 추가).
    const count = fx.db.accountbook_recurring.length;
    const add = await post(fx, "/admin/recurring/save", { household_id: HH, month: "2026-11", type: "expense", memo: "인터넷", amount: "33000", day_of_month: "20", user_id: "user-bin", rev: "zzzzzz" });
    ok(add.status === 303 && add.decoded.includes("msg=recurring_saved") && fx.db.accountbook_recurring.length === count + 1, `B3 새 항목 추가는 판과 상관없다 (${add.decoded})`);
  });
});

await section("B4 판이 보는 칸", async () => {
  const base = RULE();
  const rev = recurringRuleRevV229159(base);
  for (const [field, value] of [["type", "income"], ["amount", 50001], ["category", "주거"], ["memo", "관리비 "], ["payment_method", "국민카드"], ["day_of_month", 6], ["user_id", "user-wifi"], ["is_active", false]]) {
    ok(recurringRuleRevV229159({ ...base, [field]: value }) !== rev, `B4 ${field} 가 바뀌면 판이 바뀐다`);
  }
  for (const [field, value] of [["last_applied_month", "2026-11"], ["created_at", "2026-08-01T00:00:00.000Z"], ["id", "other"], ["household_id", "house-other"], ["updated_at", "2026-11-03T00:00:00.000Z"]]) {
    eq(recurringRuleRevV229159({ ...base, [field]: value }), rev, `B4 ${field} 는 판에 들지 않는다`);
  }
  eq(recurringRuleRevV229159({ ...base, amount: "50000", day_of_month: "5" }), rev, "B4 숫자 칸은 글자로 와도 같은 판");
  eq(recurringRuleRevV229159({ ...base, is_active: null }), rev, "B4 켜짐 칸이 비면 켜진 것과 같은 판");
  eq(recurringRuleRevV229159({ ...base, is_active: "false" }), recurringRuleRevV229159({ ...base, is_active: false }), "B4 ‘false’ 글자는 꺼짐");
  // 꺼 둔 항목을 다른 창이 다시 켠 뒤의 고치기도 돌려보낸다.
  await recurringFixture(async (fx) => {
    ruleNow(fx).is_active = false;
    const f = ruleForm((await page(fx, RP)).html);
    ruleNow(fx).is_active = true;
    f.fields.set("amount", "52000");
    const r = await post(fx, "/admin/recurring/save", f.fields);
    ok(r.decoded.includes("err=recurring_changed_elsewhere") && ruleNow(fx).amount === 50000 && ruleNow(fx).is_active === true, `B4 다른 창이 켜고 끈 항목의 고치기는 돌려보낸다 (${r.decoded})`);
  });
});

await section("B5 옛 길 /my/recurring/save", async () => {
  await recurringFixture(async (fx) => {
    const sent = { id: "recurring-mgmt", household_id: HH, month: "2026-11", memo: "관리비", amount: "50000", type: "expense", category: "주거/관리", payment_method: "", day_of_month: "5" };
    const stale = recurringRuleRevV229159(ruleNow(fx));
    ruleNow(fx).amount = 65000; // 다른 창이 먼저 고쳤다
    const { result: r, writes } = await recorded(() => post(fx, "/my/recurring/save", { ...sent, day_of_month: "10", rev: stale }));
    ok(r.status === 303 && r.decoded.includes("err=recurring_changed_elsewhere"), `B5 옛 길도 판이 다르면 돌려보낸다 (${r.decoded})`);
    eq(`${ruleNow(fx).amount}:${ruleNow(fx).day_of_month}`, "65000:5", "B5 옛 길의 늦은 저장은 쓰지 않았다");
    eq(recurringWrites(writes).length, 0, "B5 옛 길의 돌려보냄은 쓰기 0");
    const landing = await page(fx, r.location);
    ok(text(landing.html).includes(CHANGED_TEXT), `B5 옛 길이 돌아가는 화면에도 안내 글 (${landing.status} ${r.location})`);
    const fresh = await post(fx, "/my/recurring/save", { ...sent, amount: "65000", day_of_month: "10", rev: recurringRuleRevV229159(ruleNow(fx)) });
    ok(fresh.decoded.includes("msg=recurring_saved") && ruleNow(fx).day_of_month === 10, `B5 옛 길도 맞는 판이면 저장 (${fresh.decoded})`);
    const legacy = await post(fx, "/my/recurring/save", { ...sent, amount: "66000", day_of_month: "10" });
    ok(legacy.decoded.includes("msg=recurring_saved") && ruleNow(fx).amount === 66000, "B5 옛 길의 판 없는 요청은 예전처럼 저장");
  });
  eq(budgetPlanMessage("recurring_changed_elsewhere"), CHANGED_TEXT, "B5 안내 코드는 메시지 표에 있다");
});

// B6 판이 달라도 저장해서 바뀌는 칸이 없으면(같은 칸을 두 번 누름, 다른 창이 우연히 같은 값으로 먼저 저장) 쓰지 않고 그 길의 보통 저장 성공으로 돌아간다.
// 장면마다 쓰기를 셈한다: 설정 표(accountbook_settings)·정기 항목·기록 쓰기 0, 남는 쓰기는 잠금 잡기·풀기 RPC 둘뿐(견주기는 잠금 안에서 한다).
const settingsWrites = (writes) => writes.filter((w) => /^accountbook_settings/.test(w.table));
const LEASE_PAIR = "POST rpc/accountbook_claim_operation | POST rpc/accountbook_release_operation";
const writeList = (writes) => writes.map((w) => `${w.method} ${w.table}`).join(" | ");
function noWrites(label, writes) {
  eq(settingsWrites(writes).length, 0, `${label} 설정 쓰기 0`);
  eq(recurringWrites(writes).length, 0, `${label} 정기 항목·기록 쓰기 0`);
  eq(writeList(writes), LEASE_PAIR, `${label} 쓰기는 잠금 잡기·풀기뿐`);
}
await section("B6 판이 달라도 바뀌는 칸이 없으면", async () => {
  // ① 같은 고치기 칸을 두 번 보냄 → 첫 요청이 저장, 둘째도 보통 저장 성공(같은 주소) · 쓰기 0.
  await recurringFixture(async (fx) => {
    const f = ruleForm((await page(fx, RP)).html);
    f.fields.set("amount", "65000");
    const { result: first, writes: firstWrites } = await recorded(() => post(fx, "/admin/recurring/save", f.fields));
    ok(first.status === 303 && first.decoded.includes("msg=recurring_saved") && !first.decoded.includes("err="), `B6① 첫 요청 저장 (${first.decoded})`);
    eq(recurringWrites(firstWrites).map((w) => `${w.method} ${w.table.split("?")[0]}`).join(" | "), "PATCH accountbook_recurring", "B6① 첫 요청은 정기 항목 한 줄을 쓴다");
    eq(settingsWrites(firstWrites).length, 0, "B6① 첫 요청의 설정 쓰기 0");
    const { result: second, writes } = await recorded(() => post(fx, "/admin/recurring/save", f.fields));
    eq(second.status, 303, "B6① 둘째 요청도 303");
    eq(second.location, first.location, "B6① 둘째 요청은 첫 요청과 같은 보통 저장 성공 주소");
    ok(second.decoded.includes("msg=recurring_saved") && !second.decoded.includes("err="), `B6① 둘째 요청의 안내 = 저장 성공 (${second.decoded})`);
    noWrites("B6① 둘째 요청", writes);
    eq(`${ruleNow(fx).amount}:${ruleNow(fx).day_of_month}:${ruleNow(fx).is_active}`, "65000:5:true", "B6① 저장된 값은 첫 요청 그대로");
    ok(!text((await page(fx, second.location)).html).includes(CHANGED_TEXT), "B6① 둘째 요청이 돌아간 화면에 ‘다른 곳에서 먼저 바뀌어’ 가 없다");
  });
  // ② 다른 창이 다른 값으로 먼저 저장 → changed_elsewhere · 쓰기 0.
  await recurringFixture(async (fx) => {
    const a = ruleForm((await page(fx, RP)).html);
    const b = ruleForm((await page(fx, RP)).html);
    a.fields.set("amount", "65000");
    b.fields.set("amount", "70000");
    const ra = await post(fx, "/admin/recurring/save", a.fields);
    ok(ra.decoded.includes("msg=recurring_saved"), `B6② 창 A 저장 (${ra.decoded})`);
    const { result: rb, writes } = await recorded(() => post(fx, "/admin/recurring/save", b.fields));
    ok(rb.status === 303 && rb.decoded.includes("err=recurring_changed_elsewhere") && !rb.decoded.includes("msg="), `B6② 창 B(다른 값)는 돌려보낸다 (${rb.decoded})`);
    noWrites("B6② 창 B", writes);
    eq(ruleNow(fx).amount, 65000, "B6② 창 A 의 값이 남는다");
  });
  // ③ 다른 창이 우연히 같은 값으로 먼저 저장 → 보통 저장 성공 · 쓰기 0.
  await recurringFixture(async (fx) => {
    const a = ruleForm((await page(fx, RP)).html);
    const b = ruleForm((await page(fx, RP)).html);
    for (const w of [a, b]) { w.fields.set("amount", "65000"); w.fields.set("memo", "관리비(공용)"); }
    const ra = await post(fx, "/admin/recurring/save", a.fields);
    ok(ra.decoded.includes("msg=recurring_saved"), `B6③ 창 A 저장 (${ra.decoded})`);
    const { result: rb, writes } = await recorded(() => post(fx, "/admin/recurring/save", b.fields));
    eq(rb.status, 303, "B6③ 창 B 도 303");
    eq(rb.location, ra.location, "B6③ 창 B(같은 값)는 창 A 와 같은 보통 저장 성공 주소");
    ok(rb.decoded.includes("msg=recurring_saved") && !rb.decoded.includes("err="), `B6③ 창 B 의 안내 = 저장 성공 (${rb.decoded})`);
    noWrites("B6③ 창 B", writes);
    eq(`${ruleNow(fx).amount}:${ruleNow(fx).memo}`, "65000:관리비(공용)", "B6③ 저장된 값 = 두 창이 같이 보낸 값");
  });
  // ④ 켜짐은 저장할 때와 같은 규칙으로 견준다: 다른 창이 꺼 둔 항목에 예전 칸(다시 켜기 칸 없음)을 그대로 보내면 저장은 꺼 둔 채라 바뀌는 칸이 없다 → 성공·쓰기 0,
  //    다시 켜기를 고른 늦은 저장은 켜짐이 바뀌므로 돌려보낸다.
  await recurringFixture(async (fx) => {
    const stale = ruleForm((await page(fx, RP)).html);
    ruleNow(fx).is_active = false; // 다른 창이 껐다
    const { result: r, writes } = await recorded(() => post(fx, "/admin/recurring/save", stale.fields));
    ok(r.status === 303 && r.decoded.includes("msg=recurring_saved") && !r.decoded.includes("err="), `B6④ 다른 창이 끈 항목에 바뀐 칸 없는 늦은 저장 = 성공 (${r.decoded})`);
    noWrites("B6④ 바뀐 칸 없는 늦은 저장", writes);
    eq(ruleNow(fx).is_active, false, "B6④ 꺼 둔 채로 남는다(몰래 켜지 않는다)");
  });
  await recurringFixture(async (fx) => {
    ruleNow(fx).is_active = false;
    const a = ruleForm((await page(fx, RP)).html);
    const b = ruleForm((await page(fx, RP)).html);
    a.fields.set("memo", "관리비(공용)");
    b.fields.set("memo", "관리비(공용)");
    b.fields.set("reactivate", "1");
    const ra = await post(fx, "/admin/recurring/save", a.fields);
    ok(ra.decoded.includes("msg=recurring_saved") && ruleNow(fx).is_active === false, `B6④ 창 A(꺼 둔 채 고침) 저장 (${ra.decoded})`);
    const { result: rb, writes } = await recorded(() => post(fx, "/admin/recurring/save", b.fields));
    ok(rb.decoded.includes("err=recurring_changed_elsewhere"), `B6④ 같은 값이라도 다시 켜기를 고른 늦은 저장은 돌려보낸다 (${rb.decoded})`);
    noWrites("B6④ 다시 켜기 늦은 저장", writes);
    eq(ruleNow(fx).is_active, false, "B6④ 돌려보낸 다시 켜기는 쓰지 않았다");
  });
  // ⑤ 옛 길 /my/recurring/save: 지출자를 보내지 않은 고치기는 기존 지출자를 두므로(PATCH 에 칸 없음) 기존 행 위에 얹어 견준다 → 두 번 보낸 둘째는 성공·쓰기 0.
  //    꺼 둔 항목은 이 길에서 고치면 다시 켜지므로 같은 값이라도 바뀌는 칸이 있다 → 돌려보낸다.
  await recurringFixture(async (fx) => {
    const sent = { id: "recurring-mgmt", household_id: HH, month: "2026-11", memo: "관리비", amount: "65000", type: "expense", category: "주거/관리", payment_method: "", day_of_month: "5", rev: recurringRuleRevV229159(ruleNow(fx)) };
    const first = await post(fx, "/my/recurring/save", sent);
    ok(first.decoded.includes("msg=recurring_saved") && ruleNow(fx).amount === 65000 && ruleNow(fx).user_id === "user-bin", `B6⑤ 옛 길 첫 요청 저장·지출자 그대로 (${first.decoded})`);
    const { result: second, writes } = await recorded(() => post(fx, "/my/recurring/save", sent));
    eq(second.status, 303, "B6⑤ 옛 길 둘째 요청도 303");
    eq(second.location, first.location, "B6⑤ 옛 길 둘째 요청은 같은 보통 저장 성공 주소");
    ok(second.decoded.includes("msg=recurring_saved") && !second.decoded.includes("err="), `B6⑤ 옛 길 둘째 요청의 안내 = 저장 성공 (${second.decoded})`);
    noWrites("B6⑤ 옛 길 둘째 요청", writes);
  });
  await recurringFixture(async (fx) => {
    const sent = { id: "recurring-mgmt", household_id: HH, month: "2026-11", memo: "관리비", amount: "50000", type: "expense", category: "주거/관리", payment_method: "", day_of_month: "5", rev: recurringRuleRevV229159(ruleNow(fx)) };
    ruleNow(fx).is_active = false; // 판을 받은 뒤 다른 곳에서 껐다
    const { result: r, writes } = await recorded(() => post(fx, "/my/recurring/save", sent));
    ok(r.decoded.includes("err=recurring_changed_elsewhere"), `B6⑤ 옛 길: 꺼진 항목을 다시 켜게 될 늦은 저장은 돌려보낸다 (${r.decoded})`);
    noWrites("B6⑤ 옛 길 다시 켜게 될 늦은 저장", writes);
    eq(ruleNow(fx).is_active, false, "B6⑤ 옛 길: 꺼 둔 채로 남는다");
  });
});

// ─────────────────────────── C. D3 스마트 도구 반복 후보의 말일 ───────────────────────────
const telRows = (days, memo = "통신요금") => days.map((d, i) => ({ id: `v159-tel-${memo}-${i}`, household_id: HH, user_id: "user-bin", transaction_date: d, type: "expense", amount: 33000, category: "통신", memo, payment_method: "국민카드", source: "my_web", raw_text: `${memo} 33000`, created_at: `${d}T03:00:00.000Z` }));
function candidateCard(html, memo) {
  const card = [...html.matchAll(/<article class="candidate">[\s\S]*?<\/article>/g)].map((m) => m[0]).find((c) => c.includes(`<b>${memo}</b>`)) || "";
  return { card, line: (card.match(/<span>([^<]*)<\/span>/) || [, ""])[1], form: formFields(card, "/my/recurring/from-candidate") };
}
await section("C 스마트 도구", async () => {
  for (const [label, days, month, line, day] of [
    ["7/31·8/31 말일", ["2026-07-31", "2026-08-31"], "2026-09", "통신 · 2개월 반복 · 매월 말일 제안", "31"],
    ["10/31·11/30 말일", ["2026-10-31", "2026-11-30"], "2026-12", "통신 · 2개월 반복 · 매월 말일 제안", "31"],
    ["15일", ["2026-07-15", "2026-08-15"], "2026-09", "통신 · 2개월 반복 · 매월 15일 제안", "15"],
    ["30일(말일 아님)", ["2026-07-30", "2026-08-30"], "2026-09", "통신 · 2개월 반복 · 매월 30일 제안", "30"],
  ]) {
    await withClock(`${month}-10`, () => fixture(async (fx) => {
      fx.db.transactions.push(...telRows(days));
      const tools = await page(fx, `/smart-tools?month=${month}&household_id=${HH}`);
      const c = candidateCard(tools.html, "통신요금");
      eq(c.line, line, `C ${label} 후보 글`);
      eq(c.form.fields.get("day_of_month"), day, `C ${label} 후보가 보내는 지정일`);
      c.form.fields.set("confirmed", "yes");
      const saved = await post(fx, "/my/recurring/from-candidate", c.form.fields);
      const rule = fx.db.accountbook_recurring.find((r) => r.memo === "통신요금");
      ok(saved.status === 303 && rule && String(rule.day_of_month) === day, `C ${label} 확정하면 지정일 ${day} 로 저장 (${saved.decoded} · ${rule?.day_of_month})`);
    }));
  }
});

// ─────────────────────────── D. D3+ 반복 후보의 말일 판정 ───────────────────────────
await section("D 반복 후보", async () => {
  const dayOf = (days, month) => detectRecurringCandidates(telRows(days), month, []).find((c) => c.memo === "통신요금")?.dayOfMonth ?? null;
  eq(dayOf(["2026-09-30", "2026-10-31", "2026-11-30"], "2026-11"), 31, "D 9/30·10/31·11/30(모두 말일) = 31(예전 평균 30)");
  eq(dayOf(["2027-02-28", "2027-03-31"], "2027-03"), 31, "D 2/28(평년)·3/31 = 31(예전 30)");
  eq(dayOf(["2026-07-31", "2026-08-31"], "2026-09"), 31, "D 7/31·8/31 = 31");
  eq(dayOf(["2028-02-28", "2028-03-31"], "2028-03"), 30, "D 윤년 2/28 은 말일이 아니다 → 평균 30");
  eq(dayOf(["2028-02-29", "2028-03-31"], "2028-03"), 31, "D 윤년 2/29·3/31 = 31");
  eq(dayOf(["2026-10-30", "2026-11-30"], "2026-11"), 30, "D 10/30(말일 아님)·11/30 = 평균 30");
  eq(dayOf(["2026-09-30", "2026-10-30"], "2026-10"), 30, "D 9/30·10/30 = 30");
  eq(dayOf(["2026-09-15", "2026-10-16"], "2026-10"), 16, "D 15·16 = 평균 16(예전 그대로)");
  eq(dayOf(["2026-10-31", "2026-10-31", "2026-11-30"], "2026-11"), 31, "D 같은 달 두 번이어도 모두 말일이면 31");
  // 생활비 리포트의 후보 글도 정기 화면과 같은 ‘말일’.
  await withClock("2026-11-30", () => fixture(async (fx) => {
    fx.db.transactions.push(...telRows(["2026-09-30", "2026-10-31", "2026-11-30"]));
    const reports = await page(fx, `/reports?month=2026-11&household_id=${HH}`);
    const t = text(reports.html);
    ok(t.includes("통신요금 3개월 반복 · 매월 말일 무렵") && !t.includes("매월 31일 무렵"), `D 생활비 리포트 후보 = ‘매월 말일 무렵’ (${(t.match(/통신요금[^·]{0,30}·[^.]{0,30}/) || [""])[0]})`);
  }));
  await withClock("2026-09-20", () => fixture(async (fx) => {
    fx.db.transactions.push(...telRows(["2026-07-15", "2026-08-15", "2026-09-15"]));
    const t = text((await page(fx, `/reports?month=2026-09&household_id=${HH}`)).html);
    ok(t.includes("통신요금 3개월 반복 · 매월 15일 무렵"), "D 생활비 리포트의 1~30일 후보 글은 예전 그대로");
  }));
});

// ─────────────────────────── E. D5 무지출 챌린지의 끝난 뒤 기록 ───────────────────────────
const CHALLENGE = { type: "no_spend_days", target_days: 3, start_date: "2026-11-01", target_date: "2026-11-03", title: "무지출 데이" };
const txOn = (date, extra = {}) => ({ id: `v159-c-${date}-${extra.type || "expense"}-${extra.source || "web"}`, household_id: HH, user_id: "user-bin", type: "expense", amount: 6800, category: "식비", memo: "점심", payment_method: "", transaction_date: date, source: "my_web", raw_text: "점심 6800", created_at: `${date}T03:00:00.000Z`, ...extra });
const challengeAt = (today, rows, settings = CHALLENGE, month = "2026-11") => {
  const previous = globalThis.__AB_QA_FIXED_NOW_MS;
  globalThis.__AB_QA_FIXED_NOW_MS = kst(today);
  try { return buildReportChallenge(rows, month, settings); } finally { globalThis.__AB_QA_FIXED_NOW_MS = previous; }
};
const brief = (c) => `${c.recording ? "기록" : "없음"}:${c.completedDays}/${c.targetDays}:${c.displayMode}`;
await section("E 챌린지", async () => {
  eq(brief(challengeAt("2026-11-09", [txOn("2026-11-08")])), "없음:0/3:percent", "E 끝난 뒤(11/8) 기록 하나로 11/1~3 을 달성으로 세지 않는다(예전 3/3)");
  eq(brief(challengeAt("2026-11-09", [txOn("2026-11-04")])), "없음:0/3:percent", "E 끝난 다음 날 기록도 세지 않는다");
  eq(brief(challengeAt("2026-11-09", [txOn("2026-11-03")])), "기록:2/3:daily", "E 마지막 날의 지출 기록은 기간 안 기록(그날은 실패)");
  eq(brief(challengeAt("2026-11-09", [txOn("2026-11-02", { type: "income", amount: 10000 })])), "기록:3/3:daily", "E 기간 안 수입 기록도 직접 적은 기록");
  eq(brief(challengeAt("2026-11-09", [txOn("2026-11-08"), txOn("2026-11-01", { type: "income", amount: 10000 })])), "기록:3/3:daily", "E 기간 안 기록이 있으면 끝난 뒤 기록과 함께여도 센다");
  eq(brief(challengeAt("2026-11-09", [txOn("2026-11-02", { source: "recurring_auto", raw_text: "recurring:r:2026-11" })])), "없음:0/3:percent", "E 정기 자동 기록만 있으면 예전처럼 세지 않는다");
  eq(brief(challengeAt("2026-11-02", [txOn("2026-11-02", { type: "income", amount: 10000 })])), "기록:1/3:daily", "E 진행 중인 챌린지는 오늘까지의 기록으로 센다(예전 그대로)");
  eq(brief(challengeAt("2026-11-02", [txOn("2026-11-03", { type: "income", amount: 10000 })])), "없음:0/3:percent", "E 진행 중이면 오늘 뒤 날짜로 미리 적은 기록은 세지 않는다(예전 그대로)");
  // 해를 넘는 챌린지(12/29~1/2): 끝난 뒤 1/4 기록은 세지 않고, 12/31 기록은 센다.
  const yearEnd = { type: "no_spend_days", target_days: 5, start_date: "2026-12-29", target_date: "2027-01-02", title: "연말 무지출" };
  eq(brief(challengeAt("2027-01-05", [txOn("2027-01-04")], yearEnd, "2026-12")), "없음:0/5:percent", "E 해를 넘은 챌린지도 끝난 뒤(1/4) 기록은 세지 않는다");
  eq(brief(challengeAt("2027-01-05", [txOn("2026-12-31", { type: "income", amount: 10000 })], yearEnd, "2026-12")), "기록:5/5:daily", "E 해를 넘은 챌린지의 기간 안(12/31) 기록은 센다");
  // 화면: 저장한 챌린지 + 11/8 점심 = ‘직접 적은 기록이 없어 …’ 이고 ‘목표를 달성했습니다’ 가 아니다.
  await withClock("2026-11-09", () => fixture(async (fx) => {
    putSetting(fx, reportChallengeSettingsKey(HH), JSON.stringify({ ...CHALLENGE, schema_version: 1, revision: 1, enabled: true }));
    fx.db.transactions.push(txOn("2026-11-08"));
    const t = text((await page(fx, `/my/analysis?month=2026-11&household_id=${HH}&view=report`)).html);
    ok(t.includes("2026-11-03에 끝난 챌린지입니다. 직접 적은 기록이 없어 성공한 날을 세지 않았어요.") && !t.includes("목표를 달성했습니다") && t.includes("무지출 0/3일"), "E 종합 리포트 화면도 끝난 뒤 기록을 세지 않는다");
    const card = text(renderReportChallenge(challengeAt("2026-11-09", [txOn("2026-11-08")]), { householdId: HH }));
    ok(card.includes("직접 적은 기록이 없어 성공한 날을 세지 않았어요") && card.includes("0/3일"), "E 챌린지 카드 글");
  }));
});

// ─────────────────────────── F. W5 ‘분류·키워드’ 바로가기의 달 ───────────────────────────
await section("F 바로가기의 달", async () => {
  await withClock("2026-07-16", () => fixture(async (fx) => {
    const home = await page(fx, `/app?month=2026-06&household_id=${HH}`);
    const shortcut = (home.html.match(/<a href="([^"]*)"><b>분류<\/b><span>키워드<\/span><\/a>/) || [, ""])[1];
    eq(shortcut, `/categories?month=2026-06&household_id=${HH}`, "F 지난달(6월) 홈의 ‘분류·키워드’ 는 6월을 싣는다");
    const go = await page(fx, shortcut);
    eq(go.location, `/keyword-guide?month=2026-06&household_id=${HH}`, "F 누르면 6월 키워드 화면(예전 7월)");
    const others = [...home.html.matchAll(/<a href="(\/(?:budgets|reserve-plans|smart-tools|menu)\?[^"]*)"><b>/g)].map((m) => m[1]);
    ok(others.length === 4 && others.every((href) => href.startsWith("/") && href.includes("month=2026-06")), `F 다른 바로가기 넷도 6월 그대로 (${others.join(" ")})`);
    const now = await page(fx, `/app?month=2026-07&household_id=${HH}`);
    eq((now.html.match(/<a href="([^"]*)"><b>분류<\/b><span>키워드<\/span><\/a>/) || [, ""])[1], `/categories?month=2026-07&household_id=${HH}`, "F 이번 달 홈은 이번 달을 싣는다");
    const admin = await adminCookieOf(fx);
    const guide = await page(fx, `/start-guide?month=2026-06&household_id=${HH}`, { cookie: admin });
    ok(guide.status === 200 && guide.html.includes(`<a href="/categories?month=2026-06&amp;household_id=${HH}">키워드 설정</a>`), `F 시작 가이드 5단계도 보던 달을 싣는다 (${guide.status})`);
  }));
});

// ─────────────────────────── G. W8 예산 머리 카드의 ‘계획 차액’ ───────────────────────────
const heroOf = (html) => (html.match(/<section class="k2Card pl2Hero[\s\S]*?<\/section>/) || [""])[0];
const footOf = (hero) => [...hero.matchAll(/<div><dt>([^<]*)<\/dt><dd([^>]*)>([^<]*)<\/dd><\/div>/g)].map((m) => `${m[1]}=${m[3]}${m[2].includes("is-muted") ? "(흐림)" : ""}`).join(" · ");
await section("G 계획 차액", async () => {
  for (const [variant, sayPart] of [["", "가운데 754,600원(47%)을 썼어요"], ["over", "보다 134,600원 더 썼어요"]]) {
    await withClock("2026-07-16", () => fixture(async (fx) => {
      seedRich(fx, { clock: "2026-07-16", variant });
      const hero = heroOf((await page(fx, `/budgets?month=2026-07&household_id=${HH}`)).html);
      eq(footOf(hero), "예상 수입=3,500,000원 · 지출 예산=1,600,000원 · 계획 차액(예상 수입 − 지출 예산)=1,900,000원", `G ${variant || "기본"} 달의 밑줄`);
      ok(!hero.includes("계획상 남는 돈"), `G ${variant || "기본"} 머리 카드에 옛 이름이 없다`);
      ok(hero.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").includes(sayPart), `G ${variant || "기본"} 문장은 그대로 (${sayPart})`);
    }));
  }
  await withClock("2026-07-16", () => fixture(async (fx) => {
    seedRich(fx, { clock: "2026-07-16" });
    fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((b) => !(b.household_id === HH && String(b.category || "").startsWith("__income")));
    const hero = heroOf((await page(fx, `/budgets?month=2026-07&household_id=${HH}`)).html);
    eq(footOf(hero), "예상 수입=없음(흐림) · 지출 예산=1,600,000원 · 계획 차액(예상 수입 − 지출 예산)=예상 수입을 정하면 보여요(흐림)", "G 예상 수입이 없는 달");
  }));
});

// ─────────────────────────── H. W9 기록 0건 가계부 홈 ───────────────────────────
const sayOf = (html) => (html.match(/<section class="hv2Card hv2Hero[\s\S]*?<div class="hv2Say[^"]*">([\s\S]*?)<\/div>/) || [, null])[1];
const FIRST = `<a href="#add" data-ab-quick-open>첫 기록 남기기</a>`;
const EXISTS = `transactions?household_id=eq.${HH}&select=id&limit=1`;
await section("H 첫 기록 단추", async () => {
  await withClock("2026-07-16", () => fixture(async (fx) => {
    seedRich(fx, { clock: "2026-07-16", variant: "empty" });
    const { result: home, calls } = await recorded(() => page(fx, `/app?month=2026-07&household_id=${HH}`));
    eq(sayOf(home.html), `${FIRST}<small><a href="/budgets?month=2026-07&amp;household_id=${HH}">예산을 설정하면 하루 기준이 생겨요</a></small>`, "H 기록 0건·예산 없음 = ‘첫 기록 남기기’ 다음 줄에 예산 권유");
    eq(calls.filter((c) => `${c.table}${c.search}` === EXISTS).length, 1, "H 가계부 기록 존재 확인 읽기는 한 번(예전과 같은 읽기 — 더 읽지 않는다)");
    const hero = (home.html.match(/<section class="hv2Card hv2Hero[\s\S]*?<\/section>/) || [""])[0];
    ok(hero.includes(FIRST) && home.html.indexOf(FIRST) < home.html.indexOf('class="abEntryBar"'), "H 단추는 머리 카드 안, 입력 바보다 앞");
    // 데스크톱: 홈이 싣는 CSS(자산·안쪽 style) 가운데 머리 카드의 말·단추를 숨기는 규칙이 없다(입력 바는 900px 이상에서 숨는다).
    const sheets = [...home.html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]).filter((href) => href.startsWith("/assets/"));
    let css = [...home.html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
    for (const href of sheets) css += "\n" + await (await app.fetch(new Request(`${BASE}${href}`), fx.env, ctx)).text();
    // display:none 규칙의 선택자마다 맨 끝 마디가 머리 카드·말·단추(또는 말 안의 a)를 가리키는지 본다. 가짜 요소(::…)는 글·단추를 숨기지 않는다.
    const hiding = [];
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/display\s*:\s*none/.test(m[2])) continue;
      for (const sel of m[1].split(",").map((part) => part.trim()).filter(Boolean)) {
        if (sel.includes("::")) continue;
        const last = sel.split(/[\s>+~]+/).filter(Boolean).pop() || "";
        if (/hv2Say|hv2Hero|hv2Card|data-ab-quick-open/.test(last) || (/^a(?![\w-])/.test(last) && sel.includes("hv2Say"))) hiding.push(sel);
      }
    }
    ok(sheets.length >= 2 && css.includes(".hv2Say a{"), `H 홈 CSS 를 읽었다 (${sheets.join(" ")})`);
    eq(hiding.join(" | "), "", "H 머리 카드의 말·단추를 숨기는 CSS 규칙이 없다(데스크톱에서도 보인다)");
    ok(/@media\s*\(min-width:\s*900px\)\s*\{[^{}]*\.abEntryBar\{display:none\}/.test(css.replace(/\s+/g, " ").replace(/\{ /g, "{")) || css.includes("@media(min-width:900px){body.abV22812Shell .abEntryBar{display:none}"), "H (참고) 입력 바는 900px 이상에서 숨는다 — 그래서 머리 카드의 단추가 필요하다");
  }));
  await withClock("2026-07-16", () => fixture(async (fx) => {
    seedRich(fx, { clock: "2026-07-16", variant: "empty" });
    fx.db.accountbook_budgets.push({ id: "v159-b-total", household_id: HH, month: "2026-07", category: "__total", amount: 1000000, created_at: "2026-05-01T00:00:00.000Z" });
    const say = sayOf((await page(fx, `/app?month=2026-07&household_id=${HH}`)).html) || "";
    ok(say.startsWith(`${FIRST}<p`) && say.includes("이번 달의 52%가 지났고 예산은 0%만 썼어요."), `H 기록 0건·예산 있음 = 단추 다음에 예전 문장 (${say.slice(0, 120)})`);
  }));
  // 그대로인 경우들.
  await withClock("2026-07-16", () => fixture(async (fx) => {
    seedRich(fx, { clock: "2026-07-16" });
    const say = sayOf((await page(fx, `/app?month=2026-07&household_id=${HH}`)).html) || "";
    ok(say && !say.includes("data-ab-quick-open") && !say.includes("첫 기록"), "H 기록이 있는 가계부의 머리 말은 그대로");
  }));
  await withClock("2026-07-16", () => fixture(async (fx) => {
    seedRich(fx, { clock: "2026-07-16", variant: "empty" });
    fx.db.transactions.push(txOn("2026-06-20", { household_id: HH }));
    const say = sayOf((await page(fx, `/app?month=2026-07&household_id=${HH}`)).html);
    eq(say, `<a href="/budgets?month=2026-07&amp;household_id=${HH}">예산을 설정하면 하루 기준이 생겨요</a>`, "H 다른 달에 기록이 있으면(이번 달만 빔) 예전 그대로");
  }));
  await withClock("2026-07-16", () => fixture(async (fx) => {
    seedRich(fx, { clock: "2026-07-16", variant: "empty" });
    const past = await page(fx, `/app?month=2026-06&household_id=${HH}`);
    ok(!(sayOf(past.html) || "").includes("data-ab-quick-open"), "H 지난달 화면에는 두지 않는다");
    const restore = intercept(({ url }) => (`${url.pathname.replace("/rest/v1/", "")}${decodeURIComponent(url.search)}` === EXISTS ? new Response(JSON.stringify({ message: "x" }), { status: 503, headers: { "content-type": "application/json" } }) : null));
    try {
      const unknown = await page(fx, `/app?month=2026-07&household_id=${HH}`);
      eq(sayOf(unknown.html), `<a href="/budgets?month=2026-07&amp;household_id=${HH}">예산을 설정하면 하루 기준이 생겨요</a>`, "H 0건인지 모르면(존재 확인 실패) 예전 그대로");
    } finally { restore(); }
  }));
  await withClock("2026-07-16", () => fixture(async (fx) => {
    seedRich(fx, { clock: "2026-07-16", variant: "empty" });
    const member = fx.db.household_members.find((m) => m.household_id === HH && m.user_id === "user-wifi");
    const wifi = await fx.cookieFor("user-wifi");
    const writer = await page(fx, `/app?month=2026-07&household_id=${HH}`, { cookie: wifi });
    ok(member && writer.status === 200 && writer.html.includes(FIRST), `H 쓰기 구성원(소유자 아님)에게도 둔다 (${writer.status} · 구성원 ${member ? member.role : "없음"})`);
    if (member) member.role = "viewer";
    const viewer = await page(fx, `/app?month=2026-07&household_id=${HH}`, { cookie: wifi });
    ok(viewer.status === 200 && !viewer.html.includes(FIRST) && !viewer.html.includes("data-ab-quick-open>첫 기록"), `H 조회 전용 구성원에게는 두지 않는다 (${viewer.status})`);
  }));
});

if (failures.length) {
  console.log(`FAIL: V22.9.159 서버 화면·데이터 고침 — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.159 서버 화면·데이터 고침 — 가져오기 금액 칸 방향·정기 항목 두 창·반복 후보 말일·무지출 챌린지·바로가기의 달·계획 차액·첫 기록 단추 (${checks} checks)`);
