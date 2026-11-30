import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

ok(/const APP_VERSION = "V\d+\.\d+\.\d+[-A-Z0-9]*"/.test(source), "runtime exposes the V22.8.80 release");

// ---------------------------------------------------------------------------
// 1. 고정지출을 정기 관리 화면으로 합침
// ---------------------------------------------------------------------------

// 라우트와 반영 RPC 는 그대로 둔다.
for (const route of ["/admin/recurring/save", "/admin/recurring/apply", "/admin/recurring/delete"]) {
  ok(source.includes(`"${route}"`), `${route} is preserved`);
}
ok(source.includes("accountbook_apply_recurring_v227"), "the apply RPC is unchanged");

// 정기 관리 페이지가 고정지출을 함께 읽는다.
// V22.9.79 D-25: 목록을 못 읽으면 빈 목록이 아니라 '불러오지 못함'으로 보이도록 strict 로 읽는다(실패는 null).
ok(source.includes("fetchRecurringStrict(env, householdId).catch(() => null),"), "the reserve plans page loads recurring rows");
// V22.9.149: 정기 화면의 목록 칸은 rp2List 카드다. 예전 표식 '<section class="card" id="fixed">' 은 이제 다른 화면(리포트의 고정비 칸)에만 있어
// 이 화면을 보지 못하고 통과했다 — 정기 화면 목록 칸의 표식으로 본다(아래 실제 화면에서도 같은 칸을 읽는다).
ok(source.includes('<section class="rp2Card rp2List rp2Lit" id="fixed"'), "the fixed-expense section lives on the reserve plans page");
// V22.9.76: 이 구역에는 월급·수당 같은 고정 수입도 들어가므로 제목이 "고정 수입·지출"이 됐다(예전 제목은 수입 행에도 "고정지출").
// V22.9.149: 제목에 읽는 프로그램용 id 가 붙었다(이름은 그대로 '매달 자동 기록').
ok(source.includes('<h2 id="rp2ListTitle">매달 자동 기록</h2>'), "the section is labelled (V22.9.83 '매달 자동 기록')");

// 지출자 선택은 기존 헬퍼를 재사용한다(활성 참여자만 고를 수 있어야 저장이 통과한다).
// V22.9.149: 추가·고치기가 같은 칸 함수(renderRecurringItemFormV229149)를 쓰고, 고를 사람(spenders)은 처리기가 넘기는 활성 참여자(recurringMembers)다.
// 수입 항목이면 이름표가 ‘수입자 선택’ 이다. 실제 화면의 선택지는 아래 왕복에서 본다.
ok(source.includes("renderSpenderOptions(spenders, chosen, `${word} 선택`)") && source.includes("spenders: recurringMembers, defaultSpender"), "the spender picker reuses the shared helper");

// 홈에는 더 이상 고정지출 폼이 없다.
eq(source.includes('<section id="fixed" class="panel"><h2>고정지출</h2>'), false, "the home no longer carries the fixed-expense form");

// 돌아갈 곳이 사라진 /app#fixed 가 남아 있으면 안 된다.
eq(/\/app\?month=\$\{month\}&household_id=\$\{encodeURIComponent\(householdId\)\}#fixed/.test(source), false, "no handler returns to the removed home anchor");
eq(source.includes('safeAdminReturnPath(form.get("return_to") || "", "/app#fixed")'), false, "no handler falls back to /app#fixed");

// ---------------------------------------------------------------------------
// 2. 예산 settings JSON 폴백 제거
// ---------------------------------------------------------------------------

// 폴백 헬퍼가 모두 사라졌다(주석의 설명 한 줄은 남는다).
for (const fn of ["fetchSettingsBudgets", "fetchSettingsBudgetsStrict", "saveSettingsBudget",
                  "deleteSettingsBudget", "mergeBudgetRows", "cleanupSettingsBudgetAfterTableSave",
                  "normalizeBudgetRows", "budgetsSettingsKey"]) {
  eq(new RegExp(`^(async )?function ${fn}\\(`, "m").test(source), false, `${fn} is gone`);
}

// 예산은 표 한 곳에서만 읽는다.
ok(source.includes("async function fetchBudgets(env, householdId, month, options = {}) {"), "fetchBudgets still exists");
const fetchBudgetsBody = source.slice(source.indexOf("async function fetchBudgets("), source.indexOf("async function fetchBudgets(") + 1200);
eq(/accountbook_settings/.test(fetchBudgetsBody), false, "fetchBudgets no longer reads the settings store");
ok(/accountbook_budgets/.test(fetchBudgetsBody), "fetchBudgets reads the budgets table");

// 저장 실패가 조용히 넘어가지 않는다.
ok(source.includes('rememberOpsEvent({ kind: "budget_row_upsert_failed"'), "a failed upsert is recorded instead of silently falling back");
ok(source.includes('rememberOpsEvent({ kind: "budget_save_failed"'), "a failed budget save is recorded");
eq(source.includes("budget_saved_fallback_cleanup_deferred"), false, "the fallback-cleanup message is gone");

// 홈은 예산 키를 더 읽지 않는다.
ok(source.includes("const keys = [memberAliasSettingsKey(householdId), reportChallengeSettingsKey(householdId)];"), "the home settings bundle drops the budget key");
eq(source.includes("settingsRowsPromise"), false, "the home no longer threads settings budgets into fetchBudgets");

// SQL 은 그대로 남아 있어야 한다(되돌릴 때 근거가 된다).
ok(source.includes("accountbook_replace_budget_plan_v227"), "the bulk save RPC is untouched");

// ---------------------------------------------------------------------------
// 실제 왕복
// ---------------------------------------------------------------------------
const fixture = await createV2265QaFixture();
const req = (path, init = {}) => app.fetch(new Request(`https://malhaebook.com${path}`, {
  ...init, headers: { cookie: fixture.cookie, ...(init.headers || {}) },
}), fixture.env, {});
const form = (data) => ({ method: "POST", body: new URLSearchParams(data), headers: { "content-type": "application/x-www-form-urlencoded" } });
const hh = "household_id=house-home";
const reservePage = async () => (await req(`/reserve-plans?month=2026-08&${hh}`)).text();
const budgetPage = async () => (await req(`/budgets?month=2026-08&${hh}`)).text();
// V22.9.149: 목록 칸은 rp2List 카드(id="fixed")다 — 예전 식(class="card…")으로는 칸을 찾지 못해 아래 ‘지운 항목이 없다’ 가 빈 글로 통과했다.
const fixedSection = (html) => (html.match(/<section class="[^"]*\brp2List\b[^"]*" id="fixed"[\s\S]*?<\/section>/) || [""])[0];
// V22.9.149: 목록 한 줄 = <li id="rp-<규칙 id>"> 이고, 상태 칩은 <em class="rp2State is-<key>">글</em> 이다.
const listRows = (section) => [...section.matchAll(/<li class="rp2Item[^"]*" id="rp-([^"]+)"[^>]*>([\s\S]*?)<\/li>/g)].map(([, id, body]) => ({ id, body, state: (body.match(/<em class="rp2State is-([a-z]+)">([^<]*)<\/em>/) || []).slice(1).join(":") }));

// V22.9.149: 줄의 상태(기록됨·n일 뒤·오늘·반영 대기 …)는 오늘에 따라 다르다 — 보는 달(8월)이 이번 달인 날(2026-08-05 KST)로 시계를 고정한다.
// 예전 ‘이번 달 아직 반영 안 됨’ 은 날과 상관없는 글이었다(고정하지 않으면 지난달 화면에서 그 뒤에 만든 항목은 ‘그 뒤에 추가’ 다). 예산 왕복(아래)은 예전처럼 실제 시계다.
const previousClock = globalThis.__AB_QA_FIXED_NOW_MS;
globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-08-05T12:00:00+09:00");
try {
  // 고정지출 추가 → 정기 관리 화면에 뜬다.
  // 픽스처에 이미 "월세" 가 있으므로 겹치지 않는 이름을 쓴다.
  const added = await req("/admin/recurring/save", form({
    household_id: "house-home", month: "2026-08", type: "expense", memo: "넷플릭스구독",
    amount: "17000", day_of_month: "9", category: "구독", user_id: "user-bin",
  }));
  eq(added.status, 303, "adding a fixed expense redirects");
  const addedTo = decodeURIComponent(String(added.headers.get("location") || ""));
  ok(addedTo.startsWith("/reserve-plans"), `the redirect lands on the reserve plans page (${addedTo.slice(0, 40)})`);
  eq(/^\/app\b/.test(addedTo), false, "the redirect no longer goes to the home anchor");

  let html = await reservePage();
  const section = fixedSection(html);
  ok(section && section.includes('<h2 id="rp2ListTitle">매달 자동 기록</h2>'), "the fixed-expense section renders");
  const netflix = listRows(section).find((row) => row.body.includes("넷플릭스구독"));
  ok(netflix, "the saved fixed expense is listed");
  ok(netflix?.body.includes("-17,000원"), "the amount is shown");
  // V22.9.149: 예전 글 ‘이번 달 아직 반영 안 됨’ 대신 그 줄의 상태 칩이다 — 지정일(9일) 전이고 그달 기록이 없으니 ‘4일 뒤’(기록됨이 아니다).
  eq(netflix?.state, "next:4일 뒤", "the apply state is shown");
  // V22.9.149: 건수는 목록 머리의 rp2Count 다(예전 fixedSum) — 픽스처의 월세와 방금 넣은 항목 2건.
  ok(/<span class="rp2Count">2건<\/span>/.test(section), "the section summarises the count");
  ok(section.includes('action="/admin/recurring/apply"'), "the apply button is on the page");
  // V22.9.149: 새 정기 항목 칸의 지출자 선택지 = 공용 헬퍼가 그린 활성 참여자(소유자·구성원)이고, 넣는 사람(Bin)을 미리 고른다(접힌 ‘더 정하기’ 안).
  const addCard = (html.match(/<section class="[^"]*\brp2Add\b[^"]*" id="add-recurring"[\s\S]*?<\/section>/) || [""])[0];
  eq((addCard.match(/<select name="user_id"[^>]*>([\s\S]*?)<\/select>/) || [])[1], '<option value="">지출자 선택</option><option value="user-bin" selected>Bin (소유자)</option><option value="user-wifi">WIFI♥ (구성원)</option>', "the add form's spender picker lists the active members");

  // 삭제도 같은 화면에서 된다.
  // V22.9.149: 삭제 폼은 그 줄(펼친 고치기 칸) 안에 있고, 줄의 id(rp-<규칙 id>)와 같은 규칙 id 를 보낸다.
  const planId = netflix?.id;
  ok(planId && new RegExp(`<form method="post" action="/admin/recurring/delete"[^>]*>[\\s\\S]*?<input type="hidden" name="id" value="${planId}"/>`).test(netflix.body), "the delete form carries the row id");
  const deleted = await req("/admin/recurring/delete", form({ household_id: "house-home", month: "2026-08", id: planId }));
  eq(deleted.status, 303, "deleting redirects");
  ok(decodeURIComponent(String(deleted.headers.get("location") || "")).startsWith("/reserve-plans"), "delete returns to the reserve plans page");
  html = await reservePage();
  ok(fixedSection(html), "the fixed-expense section still renders after the delete");
  eq(fixedSection(html).includes("넷플릭스구독"), false, "the deleted fixed expense is gone");
  ok(listRows(fixedSection(html)).some((row) => row.id === "recurring-rent" && row.body.includes("월세")), "the other fixed expense survives");
  // 삭제 결과만 본다. handleRecurringDelete 는 Prefer: return=representation 으로 지워진 행을
  // 돌려받아야 성공으로 치는데 이 픽스처의 DELETE 목은 본문을 돌려주지 않는다(실제 PostgREST 는
  // 돌려준다). 그래서 여기서는 리다이렉트 문구가 아니라 행이 실제로 사라졌는지로 판정한다.
} finally {
  globalThis.__AB_QA_FIXED_NOW_MS = previousClock;
}

// 홈에는 고정지출 폼이 없다.
const home = await (await req(`/app?month=2026-08&${hh}`)).text();
eq(home.includes("/admin/recurring/save"), false, "the home has no fixed-expense form");

// 예산은 폴백 없이도 저장·조회·삭제가 된다.
// V22.9.34 감사 S3: 일괄 예산 저장은 폼이 그려질 때의 계획 지문을 함께 보낸다.
const planFingerprint = ((await budgetPage()).match(/name="plan_fingerprint" value="([^"]+)"/) || [])[1] || "";
const bulk = await req("/my/budget-bulk/save", form({
  household_id: "house-home", month: "2026-08", plan_fingerprint: planFingerprint,
  income_name: "월급", income_amount: "3000000", budget_category: "식비", budget_amount: "500000",
}));
ok(String(bulk.headers.get("location")).includes("budget_saved"), "the bulk budget save succeeds");
let budgetHtml = await budgetPage();
ok(budgetHtml.includes("500,000"), "the category budget is stored and read back");
ok(budgetHtml.includes("3,000,000"), "the planned income is stored and read back");

const single = await req("/admin/budget/save", form({ household_id: "house-home", month: "2026-08", category: "교통", amount: "120000" }));
eq(single.status, 303, "the single budget save redirects");
ok(decodeURIComponent(String(single.headers.get("location"))).includes("budget_saved"), "the single budget save succeeds through the table");
budgetHtml = await budgetPage();
ok(budgetHtml.includes("120,000"), "the single budget is read back from the table");

const removed = await req("/admin/budget/delete", form({ household_id: "house-home", month: "2026-08", category: "교통" }));
ok(decodeURIComponent(String(removed.headers.get("location"))).includes("budget_deleted"), "the budget delete succeeds");
budgetHtml = await budgetPage();
eq(budgetHtml.includes("120,000"), false, "the deleted budget is gone");
ok(budgetHtml.includes("500,000"), "the other budget survives the delete");

console.log(`PASS: V22.8.79-1 recurring merge and budget fallback cleanup (${checks} checks)`);
