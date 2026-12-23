// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { appName } from "../public/site-config.js";
import { moneyTokenSpans } from "../client/shared-input-parsers.js";
import { safeError, withSettingsRmwLease } from "../runtime/leases.js";
import { htmlResponse, redirectResponse } from "../runtime/http.js";
import {
  canonicalBudgetExpenseRowsV229171, registerBudgetNamesAsCategoriesV229171,
} from "../settings/categories-keywords.js";
import { fetchHouseholdMembers } from "../data/households-members-rows.js";
import { safeArray } from "../admin/backup-compare.js";
import { maskKey } from "../admin/ops-diagnostics-pages.js";
import { verifyUserSession } from "../auth/user-session.js";
import { fetchUserById } from "../data/users-household-create.js";
import {
  canManageMyHousehold, getMySelectedHousehold, householdIdWasRemembered, householdNotFoundResponse,
  myAccessStatusResponse,
} from "./access-control.js";
import { createBudgetPlanContract } from "../domain/budget-plan-contract.js";
import { budgetPlanFingerprint, fetchBudgets, optionalSupabase } from "../domain/budgets.js";
import { handleBudgetCenterPage } from "../admin/budget-center-recurring.js";
import { addQueryToUrl, renderMyStartChoiceHtml } from "../auth/local-login-pages.js";
import { myNavCss, renderMySideNav } from "../web/login-page-side-nav.js";
import { addMonthsYm } from "../domain/analytics.js";
import { DEFAULT_CATEGORIES } from "../admin/dashboard-fragments.js";
import { mergedOptions } from "../kakao/reply-texts.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { fetchKakaoGroupLinkMapForHouseholdV229164 } from "../kakao/group-links-first-record.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { escapeHtml } from "../domain/transactions-core.js";
// @build:imports-end

// 키워드 편집기는 설정 화면과 분류·키워드 화면 두 곳에서 쓴다. 결과를 항상 설정 화면으로 돌려보내면
// 설정 화면을 볼 수 없는 구성원·조회 전용 사용자가 403 화면에 갇히므로, 온 화면으로 되돌린다.
function keywordEditorLocation(returnTo = "", month = currentMonthKst(), householdId = "", extra = {}) {
  if (String(returnTo || "") !== "guide") return mySettingsLocation(month, householdId, extra);
  const qs = new URLSearchParams();
  qs.set("month", validMonth(month) || currentMonthKst());
  if (householdId) qs.set("household_id", householdId);
  for (const [k, v] of Object.entries(extra || {})) if (v !== undefined && v !== null && String(v) !== "") qs.set(k, String(v));
  return `/keyword-guide?${qs.toString()}`;
}

function mySettingsLocation(month = currentMonthKst(), householdId = "", extra = {}) {
  const qs = new URLSearchParams();
  qs.set("month", validMonth(month) || currentMonthKst());
  if (householdId) qs.set("household_id", householdId);
  for (const [k, v] of Object.entries(extra || {})) if (v !== undefined && v !== null && String(v) !== "") qs.set(k, String(v));
  // V22.9.151: ‘전체 요약’(/my/settings) 화면은 새 예산 화면이 대신한다 — 저장 뒤 돌아갈 곳도 예산 화면이다(함수 이름은 부르는 곳이 많아 그대로 둔다).
  return `/budgets?${qs.toString()}`;
}

async function handleMyGroupsPage(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const user = await fetchUserById(env, userId);
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const { households, selected, restricted, invalidRequested } = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
  if (restricted) return myAccessStatusResponse({ env, user, household: restricted, role: restricted.role, month });
  if (invalidRequested && households.length && !householdIdWasRemembered(request)) return householdNotFoundResponse({ env, user, requestedId: invalidRequested });
  if (!selected) return htmlResponse(renderMyStartChoiceHtml({ env, user, err: "no_household" }));
  if (!canManageMyHousehold(selected.role)) return myAccessStatusResponse({ env, user, household: selected, role: selected.role, month, manageOnly: true, screen: "groups" });
  // V22.9.164 W1: 이 가계부의 방만 읽는다(모든 방을 한 번에 읽던 것은 1,000줄에서 잘려 1,000줄 밖의 방을 ‘연결 없음’ 으로 보였다). DB 호출 수는 같다.
  const map = await fetchKakaoGroupLinkMapForHouseholdV229164(env, selected.id);
  // V22.9.164 Codex 처음 검토 W-R4: 방별 연결 줄을 다 읽지 못했으면 읽은 줄로 확인한 방만 보이고, ‘아직 연결된 단톡방이 없어요’ 대신 다 읽지 못했다고 알린다.
  const linksIncomplete = map?.incomplete === true;
  const linked = Object.entries(map).filter(([k, v]) => String(v.household_id || "") === String(selected.id));
  // V22.9.102(사용자 2026-11-05 “그룹키·연결자가 무엇인지 모르겠어”): 연결한 사람은 가린 사용자 번호 대신 이 가계부의 참여자 이름으로 적고(나간 사람은
  // ‘이전 참여자’), 방 구분 번호는 ‘카카오가 방마다 붙인 번호를 가린 것(방 이름은 받지 않음)’이라고 설명한다. 표 대신 휴대폰에서도 읽히는 카드 목록이다.
  const linkMembers = linked.length ? await fetchHouseholdMembers(env, selected.id).catch(() => []) : [];
  const linkerName = (userId = "") => {
    const uid = String(userId || "");
    if (!uid) return "알 수 없음";
    const member = linkMembers.find((row) => String(row.user_id || "") === uid);
    return member ? String(member.nickname || "구성원") : "이전 참여자";
  };
  const rows = linked.length ? linked.map(([groupKey, item]) => `<li><b>${escapeHtml(item.household_name || selected.name)}</b><span>방 구분 번호 <em>${escapeHtml(maskKey(groupKey))}</em> · 카카오가 방마다 붙인 번호를 가린 것(방 이름은 받지 않아요)</span><span>연결한 날 <em>${escapeHtml(String(item.linked_at || "").slice(0, 10) || "-")}</em> · 연결한 사람 <em>${escapeHtml(linkerName(item.linked_by))}</em>(그 방에서 ‘단톡방 연결’ 문장을 보낸 참여자)</span></li>`).join("") : (linksIncomplete ? `<li class="isEmpty">단톡방 연결을 읽지 못했어요. 잠시 뒤 이 화면을 다시 열어 주세요.</li>` : `<li class="isEmpty">아직 연결된 단톡방이 없어요. 위 문장을 단톡방에 보내면 여기에 나타나요.</li>`);
  const linksNote = linksIncomplete && linked.length ? `<li class="isEmpty">단톡방 연결을 다 읽지 못해 확인한 방만 보여요. 잠시 뒤 이 화면을 다시 열어 주세요.</li>` : "";
  const code = selected.invite_code || "";
  // V22.9.118 U-1b: 다크에서 셸이 글씨만 밝게 바꿔 연결 명령어의 초대코드 칸(흰 바탕 흰 글씨 1.00:1)과 연결 목록 줄(밝은 바탕 1.10:1)이 안 보였다 — 다크 선택자에서만 바탕을 다크 토큰으로.
  const title = escapeHtml(appName(env));
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${title} · 단톡방 연결</title><style>${myNavCss()}body{margin:0;background:#f8fafc;color:#101828;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1240px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:24px;padding:22px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#2563eb));color:#fff}.hero p{color:#dbeafe}.cmd{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;background:#111827;color:#fff;border-radius:18px;padding:14px 16px;font-size:18px;font-weight:400;word-break:keep-all}.cmd b{font-family:ui-monospace,"SFMono-Regular",Menlo,Consolas,"Liberation Mono",monospace;font-size:24px;line-height:1.2;letter-spacing:.16em;background:#fff;color:#191f28;border-radius:10px;padding:4px 10px 4px 12px;overflow-wrap:anywhere}.linkList{list-style:none;margin:0;padding:0;display:grid;gap:10px}.linkList li{display:grid;gap:4px;border:1px solid #e8edf4;border-radius:16px;padding:12px 14px;background:#f8fafc}.linkList li b{font-size:16px}.linkList li span{color:#475467;font-size:14px}.linkList li span em{font-style:normal;color:#101828;font-weight:800}.linkList li.isEmpty{color:#5f6b7a}.muted{color:#667085;line-height:1.65}.warn{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:18px;padding:14px;line-height:1.65}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e8edf4;padding:10px;text-align:left}.btn{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:14px;background:#111827;color:#fff!important;padding:12px 14px;text-decoration:none;font-weight:1000}.secondary{background:#eef2f7!important;color:#111827!important;border:1px solid #d8dee8}html[data-ab-resolved-theme="dark"] .cmd b{background:var(--ab12-surface-raised,#282b33);box-shadow:inset 0 0 0 1px var(--ab12-line,#3b475a)}html[data-ab-resolved-theme="dark"] .linkList li{background:var(--ab12-surface-raised,#282b33);border-color:var(--ab12-line,#3b475a)}</style></head><body><main class="wrap"><div class="appLayout">${renderMySideNav(selected, selected.role, month, "groups")}<div class="pageMain"><section class="hero"><h1>단톡방-가계부 연결</h1><p>카카오 챗봇이 초대되어 있는 그룹 채팅방에서만 연결할 수 있습니다.</p></section><section class="card"><h2>연결 조건</h2><div class="warn"><b>중요</b><br/>이 기능은 카카오 챗봇이 해당 단톡방에 들어가 있고, 그 방에서 봇에게 메시지를 보낼 수 있을 때만 동작합니다. 일반 웹 화면에서 버튼만 눌러 연결하는 방식이 아닙니다. 웹 접속 사용자와 카카오 챗봇 사용자의 고유키가 다를 수 있으므로, 초대코드를 알고 있는 것을 연결 승인 기준으로 사용합니다.</div></section><section class="card"><h2>연결 명령어</h2><p class="muted">연결하려는 카카오 그룹 채팅방에서 아래 문장을 그대로 보내세요.</p><div class="cmd"><span>단톡방 연결</span><b>${escapeHtml(code)}</b></div><p class="muted">초대코드는 외부에 공개하지 마세요. 연결 후에는 이 방에서 “점심 12000원 국민카드”, “요약”, “남은예산”을 사용할 수 있습니다.</p><p><a class="btn secondary" href="/my?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}">내 가계부</a> <a class="btn secondary" href="/budgets?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}">설정</a></p></section><section class="card"><h2>현재 연결 목록</h2><p class="muted">이 가계부와 이어진 카카오 단톡방입니다. 방 하나가 한 줄이고, 그 방의 기록은 모두 이 가계부에 쌓여요.</p><ul class="linkList">${rows}${linksNote}</ul></section></div></div></main></body></html>`);
}

function incomeBudgetCategory(name = "") {
  const clean = String(name || "").trim().slice(0, 60);
  return clean ? `__income:${clean}` : "__income:기타수입";
}

function isIncomeBudgetCategory(category = "") {
  return String(category || "").startsWith("__income:");
}

function incomeBudgetName(category = "") {
  return String(category || "").replace(/^__income:/, "") || "기타수입";
}

function defaultIncomeBudgetNames() {
  return ["월급", "상여/성과급", "부수입", "기타수입"];
}

function defaultExpenseBudgetNames(customCategories = []) {
  return mergedOptions(DEFAULT_CATEGORIES, safeArray(customCategories).map((c) => c.name)).slice(0, 24);
}

function amountOfBudget(budgets = [], category = "") {
  const row = safeArray(budgets).find((b) => normalizeText(b.category) === normalizeText(category));
  return Number(row?.amount || 0);
}

function incomeBudgetRows(budgets = []) {
  const rows = safeArray(budgets)
    .filter((b) => isIncomeBudgetCategory(b.category))
    .map((b) => ({ ...b, name: incomeBudgetName(b.category), amount: Number(b.amount || 0), stored: true }));
  const names = new Set(rows.map((r) => normalizeText(r.name)));
  for (const name of defaultIncomeBudgetNames()) {
    if (!names.has(normalizeText(name))) rows.push({ category: incomeBudgetCategory(name), name, amount: 0 });
  }
  return rows;
}

function expenseBudgetRows(budgets = [], customCategories = []) {
  // Keep every saved raw row, including normalized aliases. A conflict must be
  // visible for the user to resolve before whole-plan replacement.
  const rows = safeArray(budgets).filter(b => {
    const category = String(b.category || "");
    return category && category !== "__total" && category !== "__income" && !isIncomeBudgetCategory(category);
  }).map(b => ({ ...b, name: String(b.category), amount: Number(b.amount || 0), stored: true }));
  const seen = new Set(rows.map(row => normalizeText(row.name)));
  for (const name of defaultExpenseBudgetNames(customCategories)) if (!seen.has(normalizeText(name))) rows.push({ category: name, name, amount: 0 });
  return rows;
}

function sumBudgetAmounts(rows = []) {
  return safeArray(rows).reduce((a, r) => a + Number(r.amount || 0), 0);
}

function categorySpentMap(rows = []) {
  const map = Object.create(null);
  for (const r of safeArray(rows)) {
    if (r.type === "income") continue;
    const c = r.category || "기타";
    map[c] = (map[c] || 0) + Number(r.amount || 0);
  }
  return map;
}

function recurringSummary(recurring = []) {
  const active = safeArray(recurring).filter((r) => !(r.is_active === false || String(r.is_active) === "false"));
  const income = active.filter((r) => r.type === "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const expense = active.filter((r) => r.type !== "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  return { income, expense, net: income - expense, count: active.length };
}

async function upsertMyBudgetRow(env, householdId = "", month = currentMonthKst(), category = "", amount = 0) {
  const body = { household_id: householdId, month, category, amount: Math.max(0, Math.round(Number(amount || 0))) };
  try {
    await supabase(env, "/rest/v1/accountbook_budgets?on_conflict=household_id,month,category", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    // 예전에는 여기서 settings 폴백에 써서 실패가 보이지 않았다. 이제는 올린다.
    rememberOpsEvent({ kind: "budget_row_upsert_failed", severity: "warn", path: "/budget/upsert", method: "POST", detail: safeError(err) });
    throw err;
  }
  return body;
}

async function clearMyBudgetPlan(env, householdId = "", month = currentMonthKst()) {
  const hid = String(householdId || "").trim();
  const m = validMonth(month) || currentMonthKst();
  if (!hid) return;
  await optionalSupabase(env, `/rest/v1/accountbook_budgets?household_id=eq.${encodeURIComponent(hid)}&month=eq.${encodeURIComponent(m)}`, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  }, null);
}

// V22.9.26: 예산 폼의 금액은 문장이 아니라 숫자 칸이다. 문장 파서는 "999" 같은 네 자리 미만을
// 금액으로 보지 않아 0원이 됐고, 0원은 그 분류 삭제였다. 순수 숫자는 그대로 읽고 "50만" 같은
// 표기만 문장 파서에 맡긴다.
function parseBudgetFormAmount(value = "") {
  return createBudgetPlanContract(normalizeText, moneyTokenSpans).parseAmount(value);
}

function budgetFormInput(form) {
  return {
    incomeNames: form.getAll("income_name").map(String), incomeAmounts: form.getAll("income_amount").map(String),
    expenseNames: form.getAll("budget_category").map(String), expenseAmounts: form.getAll("budget_amount").map(String),
  };
}

async function handleMyBudgetBulkSave(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const monthInput = String(form.get("month") || "").trim();
  const month = validMonth(monthInput) || currentMonthKst();
  const householdId = String(form.get("household_id") || "").trim();
  // V22.9.151: 돌아갈 곳은 늘 예산 화면이다(예전에는 폼의 budget_return 칸이 없으면 ‘전체 요약’ 화면이었다 — 그 화면은 예산 화면으로 넘어간다).
  const returnTo = `/budgets?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}`;
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  if (!canManageMyHousehold(selected.role)) return redirectResponse(addQueryToUrl(returnTo, { err: "write_not_allowed" }));
  // V22.9.26: 달이 깨진 폼은 현재 달 계획을 통째로 바꾸지 않고 거절한다.
  if (!validMonth(monthInput) || !householdId || month !== monthInput) return redirectResponse(addQueryToUrl(returnTo, { err: "invalid_month" }));

  const input = budgetFormInput(form);
  const submittedFingerprint = String(form.get("plan_fingerprint") || "");
  // Failure responses render the raw submitted editor in this request. They do
  // not refresh the stale token, store a draft, or silently redirect away from it.
  const fail = async (code) => {
    const url = new URL(addQueryToUrl(returnTo, { err: code }), request.url);
    const draft = { ...input, fingerprint: submittedFingerprint, error: code };
    const response = await handleBudgetCenterPage(request, env, url, draft);
    const headers = new Headers(response.headers);
    headers.set("location", url.pathname + url.search);
    headers.set("x-budget-error", code);
    return new Response(response.body, { status: ["budget_changed", "budget_form_stale", "budget_busy"].includes(code) ? 409 : ["budget_read_failed", "budget_save_failed", "db_write_unknown"].includes(code) ? 503 : 422, headers });
  };
  const calculation = createBudgetPlanContract(normalizeText, moneyTokenSpans).calculate(input);
  if (!calculation.valid) return await fail(calculation.errors[0].code);
  // V22.9.34 감사 S3: 이 저장은 그 달 계획 전체를 바꾼다. 폼이 그려질 때의 계획 지문이 없거나
  // (읽기 실패로 빈 폼이 그려졌거나 배포 전에 열어 둔 화면) 지금 계획과 다르면 덮어쓰지 않는다.
  if (submittedFingerprint.length !== 67 || !/^p2-[0-9a-f]{64}$/.test(submittedFingerprint)) return await fail("budget_form_stale");

  try {
    let rows = calculation.rows;
    let registered = { status: "none" };
    const outcome = await withBudgetPlanLease(env, selected.id, month, async ({ assertFresh }) => {
      let currentFingerprint;
      let current;
      try {
        current = await fetchBudgets(env, selected.id, month, { strict: true });
        currentFingerprint = await budgetPlanFingerprint(current);
      } catch (readErr) {
        rememberOpsEvent({ kind: "my_budget_bulk_read_failed", severity: "warn", path: "/my/budget-bulk/save", method: "POST", detail: safeError(readErr) });
        return "read_failed";
      }
      if (currentFingerprint !== submittedFingerprint) return "changed";
      // V22.9.171(Codex 재검토 P1-E): 지출 줄 이름이 분류와 빈칸·대소문자만 다르면 그 분류 이름으로 맞춰 저장한다(categories-keywords.js canonicalBudgetExpenseRowsV229171 —
      // 읽은 사용자 분류는 아래 분류 넣기가 다시 쓴다). 맞춘 뒤 같은 이름에 다른 금액이 남으면 바꾸기 전에 거절한다.
      const canon = await canonicalBudgetExpenseRowsV229171(env, selected.id, rows);
      if (canon.duplicate) return "duplicate";
      rows = canon.rows;
      // V22.9.151: 전체 예산 한 줄(__total — 카카오톡 ‘월 예산 150만원’ 이나 예산 화면의 한 칸으로 정한 값)은 분류별 한도를 하나도 저장하지 않을 때 그대로 둔다.
      // 예전에는 이 저장이 그 달 계획을 통째로 바꿔, 예상 수입만 고쳐 저장해도 전체 예산이 사라졌다(분류별 한도를 하나라도 저장하면 그 합계가
      // 전체 예산이 되므로 그때는 예전처럼 지운다). 방금 읽은 계획(지문이 같은 것)에서 가져오고, 저장 뒤 확인(exact)도 이 줄을 넣은 목록으로 한다.
      const keptTotal = rows.some((row) => !isIncomeBudgetCategory(String(row.category || ""))) ? null
        : safeArray(current).find((row) => String(row.category || "") === "__total" && Number(row.amount || 0) > 0);
      // 남기는 줄까지 100행이다 — 넘으면 바꾸기 전에 거절한다(예전에는 100행일 때 말없이 전체 예산을 지웠다 — V151 Codex P1. 미리보기도 같은 규칙).
      if (keptTotal && rows.length >= 100) return "too_many";
      if (keptTotal) rows = [...rows, { category: "__total", amount: Number(keptTotal.amount) }];
      assertFresh();
      await supabase(env, "/rest/v1/rpc/accountbook_replace_budget_plan_v227", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ p_household_id: selected.id, p_month: month, p_rows: rows }),
      });
      // Confirm the exact replaced set. A successful transport with an unreadable
      // or unexpected result must not reset the user's editor as a success.
      try {
        const stored = await fetchBudgets(env, selected.id, month, { strict: true });
        const exact = list => JSON.stringify(list.map(row => [String(row.category), Number(row.amount)]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
        if (exact(stored) !== exact(rows)) return "unknown";
      } catch (_) { return "unknown"; }
      // V22.9.171 C-1(12-16 채널 문의): 예산 이름 칸은 자유 입력이라, 분류에 없는 이름(‘소모품비/안전보건’)의 줄에는 카톡·웹 기록이 들지 않았다(분류기는 기본 규칙과
      // 사용자 분류만 본다 — ‘소모품’ = 생활용품). 저장을 확인한 뒤 그런 이름을 이 가계부의 지출 사용자 분류로 넣는다 — 넣을 이름이 없으면 DB 호출도 예전 그대로다.
      // Codex 처음 검토 P1-9: 예산 잠금 안에서 넣는다 — 예전에는 잠금을 푼 뒤라, 그 사이 다른 창이 계획을 바꿔도(카페 줄을 뺌) 이 요청의 옛 이름(카페)을 분류로 넣었다.
      // 넣지 못해도(registerBudgetNamesAsCategoriesV229171 는 던지지 않는다) 예산은 저장된 그대로이고 글로 알린다.
      registered = await registerBudgetNamesAsCategoriesV229171(env, selected.id, rows.map((row) => String(row.category || "")).filter((category) => category && category !== "__total" && !isIncomeBudgetCategory(category)), { glance: canon.glance });
      return "saved";
    });
    if (outcome === "read_failed") return await fail("budget_read_failed");
    if (outcome === "duplicate") return await fail("budget_duplicate_category");
    if (outcome === "too_many") return await fail("budget_plan_too_many");
    if (outcome === "changed") return await fail("budget_changed");
    if (outcome === "unknown") return await fail("db_write_unknown");
    const savedCode = { added: "budget_saved_categories_added", full: "budget_saved_categories_full", failed: "budget_saved_categories_failed", unknown: "budget_saved_categories_unknown" }[registered.status] || "budget_saved";
    return redirectResponse(addQueryToUrl(returnTo, { msg: savedCode }));
  } catch (err) {
    rememberOpsEvent({ kind: "my_budget_bulk_save_failed", severity: "warn", path: "/my/budget-bulk/save", method: "POST", detail: safeError(err) });
    if (/settings_rmw_busy/.test(safeError(err))) return await fail("budget_busy");
    return await fail(isUncertainStorageWrite(err) ? "db_write_unknown" : "budget_save_failed");
  }
}


// V22.9.151: 예산 화면의 ‘전체 예산 한 줄’ 폼(/my/budget/save 에 plan_fingerprint 를 실어 보낸다)은 일괄 저장과 같은 잠금 안에서 지문을 확인한 뒤
// **그 한 줄만** 쓴다(금액이 있으면 그 줄을 덮어쓰고, 0 이면 그 줄을 지운다). 예전 단건 저장은 지문을 보지 않아, 다른 창에서 분류별 한도를 저장한 뒤에도
// 오래 열어 둔 화면의 전체 예산이 저장에 성공했다(계산에 쓰이지 않는 줄이 다시 생김 — V151 Codex P1). 처음 고침은 그 달 계획 전체를 다시 써서
// 그 사이 들어온 다른 줄(지문 없는 단건 저장)이나 0원 줄을 지울 수 있었다(재검토 P1) — 다른 줄은 건드리지 않는다.
// 돌려주는 값: saved · changed(그 사이 계획이 바뀜 — 분류별 한도가 생긴 경우 포함) · read_failed · unknown.
async function saveMyBudgetTotalLockedV229151(env, householdId = "", month = "", amount = 0, submittedFingerprint = "") {
  if (submittedFingerprint.length !== 67 || !/^p2-[0-9a-f]{64}$/.test(submittedFingerprint)) return "changed";
  const wanted = Math.max(0, Math.round(Number(amount) || 0));
  return withBudgetPlanLease(env, householdId, month, async ({ assertFresh }) => {
    let current;
    try {
      current = await fetchBudgets(env, householdId, month, { strict: true });
      if (await budgetPlanFingerprint(current) !== submittedFingerprint) return "changed";
    } catch (readErr) {
      rememberOpsEvent({ kind: "my_budget_total_read_failed", severity: "warn", path: "/my/budget/save", method: "POST", detail: safeError(readErr) });
      return "read_failed";
    }
    // 분류별 한도가 있는 달에는 전체 예산 한 줄을 계산에 쓰지 않는다 — 그 폼은 그런 달에 그려지지 않으므로 여기 오면 계획이 바뀐 것이다.
    if (safeArray(current).some((row) => { const category = String(row.category || ""); return category !== "__total" && category !== "__income" && !isIncomeBudgetCategory(category) && Number(row.amount || 0) > 0; })) return "changed";
    assertFresh();
    const where = `household_id=eq.${encodeURIComponent(householdId)}&month=eq.${encodeURIComponent(month)}&category=eq.__total`;
    if (wanted > 0) {
      await supabase(env, "/rest/v1/accountbook_budgets?on_conflict=household_id,month,category", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ household_id: householdId, month, category: "__total", amount: wanted }),
      });
    } else {
      await supabase(env, `/rest/v1/accountbook_budgets?${where}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    }
    // 그 줄이 뜻한 대로 됐는지 다시 읽어 확인한다(읽지 못하거나 다르면 성공으로 말하지 않는다).
    try {
      const stored = safeArray(await fetchBudgets(env, householdId, month, { strict: true })).find((row) => String(row.category || "") === "__total");
      if (wanted > 0 ? Number(stored?.amount) !== wanted : Boolean(stored && Number(stored.amount) > 0)) return "unknown";
    } catch (_) { return "unknown"; }
    return "saved";
  });
}
// V22.9.34 감사 S3·S6: 그 달 예산 계획을 통째로 바꾸는 쓰기(웹 일괄 저장, 카카오 "지난달 예산 복사")는
// 같은 가계부·같은 달 잠금 안에서 지금 계획을 다시 읽고 바꾼다.
function withBudgetPlanLease(env, householdId, month, task) {
  return withSettingsRmwLease(env, `budget-plan:${householdId}:${month}`, task, { householdId });
}

// V22.9.182: 값이 있는 예산 줄(0원 초과 — 전체 예산 한 줄·예상 수입 포함)만 { category, amount } 로. ‘빈 달’ 판정과 앞 달 예산 복사(예산 화면의 카드·저장·카카오톡)가 같은 기준을 쓴다.
// 0원 줄은 단건 저장으로 남을 수 있지만 계산(domain/budgets.js budgetCategoryScope)이 예산으로 세지 않는다.
function budgetCopyRowsV229182(rows = []) {
  return safeArray(rows).map((row) => ({ category: String(row?.category || ""), amount: Number(row?.amount || 0) })).filter((row) => row.category && row.amount > 0);
}

// V22.9.182: 비어 있는 달에 바로 앞 달의 예산을 그대로 넣는다(예산 화면의 ‘12월 예산을 1월에 복사’ 와 카카오톡 [지난달 예산 복사]).
// - 그 달 계획 잠금 안에서 두 달을 엄격하게 읽고, 앞 달 줄을 한 요청으로 넣는다. 배열을 넣는 POST 는 SQL 한 문장이라 모두 들어가거나 하나도 들어가지 않는다. 예전 카카오톡 복사는 한 줄씩
//   저장해, 중간에 끊기면 일부만 남기고 ‘복사하지 않았어요’ 라 했고 다시 누르면 ‘이미 있어요’ 였다(분류가 40개 가까우면 요청 하나의 DB 한도에 걸려 늘 끊겼다).
// - 겹치는 줄을 덮는 표시(resolution=)를 달지 않는다. 카카오톡 ‘식비 예산 30만원’ 은 이 잠금을 잡지 않는다 — 읽기와 넣기 사이에 들어오면 (가계부·달·분류) 유일 인덱스가 409 로 막아 그 줄을
//   지우지도 덮지도 않는다. 그 달을 비우고 다시 넣는 저장 함수(accountbook_replace_budget_plan_v227)는 그 틈의 줄을 지우므로 쓰지 않는다.
// 돌려주는 값 { status, previous, rows(앞 달의 값 있는 줄) } — saved 넣음 · same 이미 앞 달과 똑같음 · configured 다른 예산이 있음 · empty 앞 달에 넣을 것이 없음 · unknown 넣었는지 확인하지 못함.
// 던지는 오류는 모두 ‘넣지 않은 것이 분명한’ 실패다(읽기 실패·잠금 바쁨·저장소의 거절).
async function copyBudgetPlanFromPreviousMonthV229182(env, householdId = "", month = "") {
  const previous = addMonthsYm(month, -1);
  return withBudgetPlanLease(env, householdId, month, async ({ assertFresh }) => {
    const [current, source] = await Promise.allSettled([fetchBudgets(env, householdId, month, { strict: true }), fetchBudgets(env, householdId, previous, { strict: true })]);
    if (current.status === "rejected") throw current.reason;
    // 앞 달을 못 읽었어도 그 달에 예산이 있으면 ‘이미 있음’ 은 분명하다
    if (source.status === "rejected" && !budgetCopyRowsV229182(current.value).length) throw source.reason;
    const rows = budgetCopyRowsV229182(source.value);
    return { status: await fillEmptyBudgetMonthV229183(env, householdId, month, rows, current.value, assertFresh), previous, rows };
  });
}

// V22.9.183: 비어 있는 달에 줄 한 벌을 넣고 확인한다. 앞 달 예산 복사와 매달 같은 예산(my/monthly-budget-v229183.js)이 함께 쓴다. 그 달 계획 잠금(withBudgetPlanLease) 안에서 부르고,
// current 는 그 잠금 안에서 방금 엄격하게 읽은 그 달의 줄이다. 돌려주는 값과 던지는 오류의 뜻은 위 복사와 같다(empty = 넣을 줄이 없음).
async function fillEmptyBudgetMonthV229183(env, householdId = "", month = "", rows = [], current = [], assertFresh = () => {}) {
  const planKey = (list) => JSON.stringify(list.map((row) => [row.category, row.amount]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
  const taken = (list) => (planKey(list) === planKey(rows) ? "same" : "configured");
  const configured = budgetCopyRowsV229182(current);
  if (configured.length) return taken(configured);
  if (!rows.length) return "empty";
  // 저장소는 한 번에 1,000줄까지만 답한다 — 0원 줄만 가득 보이면 그 뒤에 값 있는 줄이 있는지 따로 묻는다(있으면 빈 달이 아니다).
  if (current.length >= 1000) {
    const hidden = await supabase(env, `/rest/v1/accountbook_budgets?household_id=eq.${encodeURIComponent(householdId)}&month=eq.${encodeURIComponent(month)}&amount=gt.0&select=category&limit=1`, { method: "GET" });
    if (!Array.isArray(hidden)) throw new Error("budgets_read_invalid");
    if (hidden.length) return "configured";
  }
  // 여기까지 오면 그 달에 남은 줄은 0원뿐이다. 이름이 겹치면 넣기가 막히므로 0원인 줄만 먼저 지운다(그사이 금액이 들어간 줄은 지우지 않는다).
  if (current.length) {
    assertFresh();
    await supabase(env, `/rest/v1/accountbook_budgets?household_id=eq.${encodeURIComponent(householdId)}&month=eq.${encodeURIComponent(month)}&amount=lte.0`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
  }
  assertFresh();
  let failure = null;
  try {
    const stored = await supabase(env, "/rest/v1/accountbook_budgets?select=category,amount", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(rows.map((row) => ({ household_id: householdId, month, ...row }))),
    });
    if (planKey(budgetCopyRowsV229182(stored)) === planKey(rows)) return "saved";
  } catch (err) { failure = err; }
  // 답을 받지 못했거나(들어갔을 수도 있다) 저장소가 거절했다(다른 쓰기가 먼저 들어와 이름이 겹친 때도) — 지금 그 달을 다시 읽어 답한다. 다시 읽지 못하면 빈 목록이라 저장으로 답하지 않는다.
  const after = budgetCopyRowsV229182(await fetchBudgets(env, householdId, month));
  if (!failure || isUncertainStorageWrite(failure)) return taken(after) === "same" ? "saved" : "unknown";
  if (!after.length) throw failure;
  return taken(after);
}

// V22.9.183: 예산 화면에서 단추 하나로 보내는 폼(앞 달 예산 복사·매달 같은 예산)의 공통 검사. 차례는 일괄 저장과 같다: 세션 → 가계부 → 권한 → 달·가계부 번호. 걸리면 { response } 만 돌려준다.
async function budgetFormGateV229183(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return { response: redirectResponse("/my") };
  const form = await request.formData();
  const monthInput = String(form.get("month") || "").trim();
  const month = validMonth(monthInput) || currentMonthKst();
  const householdId = String(form.get("household_id") || "").trim();
  const answer = (extra) => redirectResponse(addQueryToUrl(`/budgets?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}`, extra));
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return { response: redirectResponse("/my?err=no_household") };
  if (!canManageMyHousehold(selected.role)) return { response: answer({ err: "write_not_allowed" }) };
  if (!validMonth(monthInput) || !householdId || month !== monthInput) return { response: answer({ err: "invalid_month" }) };
  return { selected, month, answer };
}

// V22.9.182: 예산 화면의 ‘앞 달 예산 복사’ 카드(그 달에 예산이 하나도 없을 때만 보인다 — admin/budget-center-recurring.js). 검사 차례는 위 budgetFormGateV229183.
// 지난 달이라고 막지 않는다 — 달이 바뀌기 직전에 연 화면의 단추도 그 달에 넣는 것이 맞고, 같은 사람이 일괄 저장으로 할 수 있는 일이다. 이미 앞 달과 똑같으면 ‘복사했어요’ 로 답한다(두 번 누름).
async function handleMyBudgetCopyV229182(request, env) {
  const { response, selected, month, answer } = await budgetFormGateV229183(request, env);
  if (response) return response;
  const failed = (detail) => rememberOpsEvent({ kind: "my_budget_copy_failed", severity: "warn", path: "/my/budget-copy/save", method: "POST", detail });
  try {
    const { status } = await copyBudgetPlanFromPreviousMonthV229182(env, selected.id, month);
    if (status === "saved" || status === "same") return answer({ msg: "budget_copied" });
    if (status === "unknown") failed("budget_copy_unconfirmed");
    return answer({ err: `budget_copy_${status}` });
  } catch (err) {
    const busy = /settings_rmw_busy/.test(safeError(err));
    if (!busy) failed(safeError(err));
    return answer({ err: busy ? "budget_copy_busy" : "budget_copy_failed" });
  }
}
// @build:exports-start
export {
  budgetCopyRowsV229182, budgetFormGateV229183, copyBudgetPlanFromPreviousMonthV229182,
  defaultExpenseBudgetNames, defaultIncomeBudgetNames, expenseBudgetRows,
  fillEmptyBudgetMonthV229183, handleMyBudgetBulkSave, handleMyBudgetCopyV229182,
  handleMyGroupsPage, incomeBudgetCategory, incomeBudgetName, incomeBudgetRows,
  isIncomeBudgetCategory, keywordEditorLocation, mySettingsLocation, parseBudgetFormAmount,
  recurringSummary, saveMyBudgetTotalLockedV229151, upsertMyBudgetRow, withBudgetPlanLease,
};
// @build:exports-end
