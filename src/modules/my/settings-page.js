// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import {
  safeError, withHouseholdDatabaseLease, withHouseholdSettingsRmw,
} from "../runtime/leases.js";
import { redirectResponse } from "../runtime/http.js";
import {
  MAX_TRANSACTION_AMOUNT, normalizeTransactionType, readOptionalFormAmount,
} from "../admin/transactions-households.js";
import {
  addUserCategoryV229171, deleteUserCategoryV229171, keywordEditorCardKeywords,
  keywordEditorNameAllowedV229171, normalizeCategoryKeywords, readUserCategoryStoreV229171,
  sameKeywordList, saveCategoryKeywordMap, setCategoryKeywords, userCategoryTypeHintsV229171,
} from "../settings/categories-keywords.js";
import { fetchAdminRows, fetchAdminRowsRange } from "../data/households-members-rows.js";
import { safeArray } from "../admin/backup-compare.js";
import { verifyUserSession } from "../auth/user-session.js";
import { fetchRawHouseholdMembers, fetchUserById } from "../data/users-household-create.js";
import {
  recurringPreviousMonthPassedV229169, recurringSpenderEligible, settleRecurringBeforeEdit,
  settleRecurringMonthEndAfterSave,
} from "../cron/recurring-auto-apply.js";
import {
  keywordEditorLocation, mySettingsLocation, parseBudgetFormAmount, saveMyBudgetTotalLockedV229151,
  withBudgetPlanLease,
} from "./groups-budget-bulk.js";
import {
  canManageMyHousehold, getMySelectedHousehold, householdIdWasRemembered, householdNotFoundResponse,
  myAccessStatusResponse,
} from "./access-control.js";
import {
  fetchRecurringRuleByIdStrict, fetchRecurringStrict, recurringRuleRevMatchesV229159,
  recurringRuleSaveUnchangedV229159,
} from "../domain/budgets.js";
import { normalizeRecurringKey } from "../admin/pc-analysis-calendar.js";
import { normalizeRecurringDay } from "../admin/budget-center-recurring.js";
import { addMonthsYm } from "../domain/analytics.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { nextMonthStart } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.151: ‘전체 요약’(/my/settings — 요약 + 예산 폼 한 벌 더 + 저장된 예산 표 + 링크)은 새 예산 화면(/budgets)이 대신한다. 이 주소는 예산 화면으로 넘긴다
// (달·가계부·알림 값은 그대로 들고 간다). 카카오톡 답의 ‘설정 열기’ 링크와 옛 즐겨찾기가 이 주소로 온다. 권한이 없는 구성원도 예산 화면은 볼 수 있다.
async function handleMySettingsPage(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  // 내 가계부가 아닌 id 를 적은 주소는 예전 화면처럼 찾을 수 없음(404)으로 답한다(V22.9.63 — 넘기기만 하면 가계부 목록의 안내로 바뀌었다, V151 Codex P2).
  const requestedHousehold = String(url.searchParams.get("household_id") || "").trim();
  if (requestedHousehold) {
    const [user, access] = await Promise.all([fetchUserById(env, userId), getMySelectedHousehold(env, userId, requestedHousehold)]);
    // V22.9.151 적용: 다른 화면은 기억(쿠키)에서 온 낡은 id 에 화면을 그리고, 라우터의 기억 래퍼가 그 HTML 에 id 가 없는 것을 보고 고르기 화면 + 기억 지우기로 바꾼다.
    // 이 주소는 넘기기만 하므로(303) 래퍼가 볼 HTML 이 없다 — 낡은 id 를 그대로 /budgets 로 실어 보내고 기억도 남았다. 기억에서 온 id 도 404 로 답해 래퍼의 404 길(고르기 화면 + 기억 지우기)을 탄다.
    // V22.9.151 적용분 Codex 처음 검토 P2: 기억한 가계부의 내 역할이 승인 대기·이용 제한으로 바뀌었거나 남은 가계부가 0개일 때도 넘기기만 해서, 넘어간 예산 화면에서는
    // 그 id 가 주소에 적힌 값이 돼 래퍼가 기억을 지우지 않았다(같은 즐겨찾기를 다시 열면 같은 403). 첫 요청에서 바로 답한다 — 기억에서 온 낡은 id 는 남은 가계부 수와
    // 상관없이 404(래퍼가 고르기 화면 + 기억 지우기로 바꾼다), 열 수 없는 가계부는 예산 화면과 같은 접근 안내(403 — 래퍼는 기억에서 온 id 일 때만 기억을 지우고,
    // 주소에 직접 적은 id 면 남긴다). 주소에 직접 적은 낡은 id 는 예전 그대로다(남은 가계부가 있으면 404, 없으면 예산 화면으로 넘겨 목록 안내).
    const remembered = householdIdWasRemembered(request);
    if (access.invalidRequested && (access.households.length || remembered)) return householdNotFoundResponse({ env, user, requestedId: access.invalidRequested });
    if (access.restricted) {
      const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
      return myAccessStatusResponse({ env, user, household: access.restricted, role: access.restricted.role, month });
    }
  }
  const qs = new URLSearchParams();
  for (const key of ["month", "household_id", "msg", "err"]) { const value = url.searchParams.get(key); if (value) qs.set(key, value); }
  const query = qs.toString();
  // V22.9.164 W7(AGY 검토 D C5-b): 카카오톡 ‘키워드 안내’ 답의 단추는 이 주소에 view=keywords 를 붙여 온다 — 키워드 화면(/keyword-guide)으로 넘긴다(예산 화면에는
  // 키워드 칸이 없다 — 예전에는 키워드를 고치러 온 사람도 예산 화면에 닿았다). 카카오 단추는 /my 아래 주소여야 방 열기(단톡방 구성원에게 그 방 가계부)와 카카오톡 안
  // 자동 로그인(가려던 주소로 돌아옴)이 이어진다 — /keyword-guide 로 바로 보내면 세션이 없는 사람은 홈에서 끝난다. 그 밖의 값과 검사는 예산 화면으로 넘길 때와 같다.
  const target = url.searchParams.get("view") === "keywords" ? "/keyword-guide" : "/budgets";
  return redirectResponse(`${target}${query ? `?${query}` : ""}`);
}

async function handleMyBudgetSave(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const monthInput = String(form.get("month") || "").trim();
  const month = validMonth(monthInput) || currentMonthKst();
  const householdId = String(form.get("household_id") || "").trim();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  if (!canManageMyHousehold(selected.role)) return redirectResponse(mySettingsLocation(month, selected.id, { err: "write_not_allowed" }));
  // V22.9.37 감사 N8·N9: 틀린 월은 이번 달로 떨어지지 않고 거절하고, 금액은 거래 상한(20억)을 넘지 않는다.
  if (!validMonth(monthInput)) return redirectResponse(mySettingsLocation(month, selected.id, { err: "budget_month_invalid" }));
  const category = String(form.get("category") || "__total").trim() || "__total";
  // V22.9.151: 예산 화면의 ‘전체 예산 한 줄’ 폼(계획 지문을 실어 보낸다)은 금액을 비워 저장하면 그 줄을 지운다(0 과 같다). 그 밖의 요청은 예전처럼 빈 금액을 거절한다.
  const planFingerprint = String(form.get("plan_fingerprint") || "");
  // 지우기는 사용자가 금액 칸을 비워(또는 0 으로) 보냈을 때만이다 — 금액 칸이 아예 없는 요청은 틀린 요청으로 거절한다(재검토 P1).
  const amount = category === "__total" && planFingerprint && form.has("amount") && String(form.get("amount")).trim() === "" ? 0 : readOptionalFormAmount(form);
  if (amount === null) return redirectResponse(mySettingsLocation(month, selected.id, { err: "budget_amount_invalid" }));
  if (amount > MAX_TRANSACTION_AMOUNT) return redirectResponse(mySettingsLocation(month, selected.id, { err: "amount_too_large" }));
  // V22.9.151: 예산 화면의 ‘전체 예산 한 줄’ 폼은 계획 지문을 실어 보낸다 — 일괄 저장과 같은 잠금·지문 안에서 바꾼다(오래 열어 둔 화면의 저장을 막는다).
  // 지문이 없는 요청(예전 화면·다른 분류의 단건 저장)은 아래 예전 길 그대로다.
  if (category === "__total" && planFingerprint) {
    try {
      const outcome = await saveMyBudgetTotalLockedV229151(env, selected.id, month, amount, planFingerprint);
      const code = { saved: "", changed: "budget_changed", read_failed: "budget_read_failed", too_many: "budget_plan_too_many", unknown: "db_write_unknown" }[outcome];
      return redirectResponse(mySettingsLocation(month, selected.id, code === "" ? { msg: "budget_saved" } : { err: code || "budget_save_failed" }));
    } catch (err) {
      rememberOpsEvent({ kind: "my_budget_save_failed", severity: "warn", path: "/my/budget/save", method: "POST", detail: safeError(err) });
      return redirectResponse(mySettingsLocation(month, selected.id, { err: /settings_rmw_busy/.test(safeError(err)) ? "budget_busy" : isUncertainStorageWrite(err) ? "db_write_unknown" : "budget_save_failed" }));
    }
  }
  try {
    // V22.9.151(재검토): 지문 없는 단건 저장도 그 달의 다른 예산 쓰기(일괄 저장·전체 예산 한 줄)와 같은 잠금 안에서 한다 — 서로의 읽기와 쓰기 사이에 끼지 않는다.
    await withBudgetPlanLease(env, selected.id, month, async ({ assertFresh }) => {
      assertFresh();
      await supabase(env, "/rest/v1/accountbook_budgets?on_conflict=household_id,month,category", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ household_id: selected.id, month, category, amount }),
      });
    });
    return redirectResponse(mySettingsLocation(month, selected.id, { msg: "budget_saved" }));
  } catch (err) {
    rememberOpsEvent({ kind: "my_budget_save_failed", severity: "warn", path: "/my/budget/save", method: "POST", detail: safeError(err) });
    if (/settings_rmw_busy/.test(safeError(err))) return redirectResponse(mySettingsLocation(month, selected.id, { err: "budget_busy" }));
    return redirectResponse(mySettingsLocation(month, selected.id, { err: "budget_save_failed" }));
  }
}

async function handleMyCategoryKeywordsSave(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const returnTo = String(form.get("return_to") || "");
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  if (!canManageMyHousehold(selected.role)) return redirectResponse(keywordEditorLocation(returnTo, month, selected.id, { err: "keyword_manage_only" }));
  const type = String(form.get("type") || "expense").trim() === "income" ? "income" : "expense";
  const name = String(form.get("name") || "").trim().slice(0, 80);
  const keywords = normalizeCategoryKeywords(form.get("keywords") || "");
  if (!name) return redirectResponse(keywordEditorLocation(returnTo, month, selected.id, { err: "category_missing" }));
  try {
    await setCategoryKeywords(env, selected.id, type, name, keywords);
    return redirectResponse(keywordEditorLocation(returnTo, month, selected.id, { msg: "category_keywords_saved" }));
  } catch (err) {
    rememberOpsEvent({ kind: "my_category_keywords_save_failed", severity: "warn", path: "/my/category-keywords/save", method: "POST", detail: safeError(err) });
    return redirectResponse(keywordEditorLocation(returnTo, month, selected.id, { err: "category_keywords_save_failed" }));
  }
}

// V22.9.171 C-2: 분류·키워드 화면의 ‘내 분류’ 더하기·지우기(소유자·관리자만 — 키워드 저장과 같은 권한). 돌아갈 곳은 그 화면이고 결과는 정한 글 코드로만 싣는다.
// 같은 출처 검사는 모든 POST 공통(runtime/ops-telemetry.js csrfOriginAllowed). 저장은 settings/categories-keywords.js addUserCategoryV229171·deleteUserCategoryV229171.
async function handleMyUserCategoryChangeV229171(request, env, action = "add") {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  // Codex 처음 검토 P1-10: 가계부 번호가 빈 요청은 받지 않는다 — 고르기 규칙(getMySelectedHousehold)이 첫 가계부를 골라, 다른 가계부에 분류가 들어갔다(예산 일괄 저장과 같게).
  if (!householdId) return redirectResponse("/my?err=no_household");
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  const back = (extra) => redirectResponse(`${keywordEditorLocation("guide", month, selected.id, extra)}#myCategories`);
  if (!canManageMyHousehold(selected.role)) return back({ err: "category_manage_only" });
  const okCodes = new Set(["category_added", "category_added_moved", "category_deleted", "category_deleted_monthly", "category_deleted_monthly_off"]);
  try {
    const result = action === "delete"
      ? await deleteUserCategoryV229171(env, selected.id, { id: String(form.get("category_id") || "") })
      : await addUserCategoryV229171(env, selected.id, { name: String(form.get("name") || ""), type: form.get("type") === "income" ? "income" : "expense", keywords: String(form.get("keywords") || "") });
    const status = String(result?.status || "category_save_failed");
    return back(okCodes.has(status) ? { msg: status } : { err: status });
  } catch (err) {
    const detail = safeError(err);
    rememberOpsEvent({ kind: action === "delete" ? "my_user_category_delete_failed" : "my_user_category_add_failed", severity: "warn", path: action === "delete" ? "/my/categories/delete" : "/my/categories/add", method: "POST", detail });
    // Codex 처음 검토 P2: 쓰기 요청은 갔는데 답을 받지 못한 실패는 ‘그대로입니다’ 라고 하지 않는다(목록부터 확인하게).
    return back({ err: /settings_rmw_busy/.test(detail) ? "category_busy" : isUncertainStorageWrite(err) ? "category_change_unknown" : "category_save_failed" });
  }
}
function handleMyUserCategoryAddV229171(request, env) { return handleMyUserCategoryChangeV229171(request, env, "add"); }
function handleMyUserCategoryDeleteV229171(request, env) { return handleMyUserCategoryChangeV229171(request, env, "delete"); }

async function handleMyCategoryKeywordsBulkSave(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const returnTo = String(form.get("return_to") || "");
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  if (!canManageMyHousehold(selected.role)) return redirectResponse(keywordEditorLocation(returnTo, month, selected.id, { err: "keyword_manage_only" }));
  const names = form.getAll("kw_name").map((v) => String(v || "").trim().slice(0, 80));
  const keywords = form.getAll("kw_keywords").map((v) => String(v || ""));
  // V22.9.34 감사 S4: 카드마다 그릴 때의 키워드(kw_orig)를 함께 받아, 사용자가 바꾼 카드만 저장한다.
  // 예전에는 모든 카드를 그대로 다시 저장해, 읽기 실패로 예시가 그려진 화면이나 오래 열어 둔 화면에서
  // 저장하면 다른 분류의 키워드까지 예시·옛 값으로 바뀌었다. kw_orig 가 없는 폼은 배포 전 화면이다.
  const origs = form.getAll("kw_orig").map((v) => String(v ?? ""));
  if (names.length && origs.length !== names.length) return redirectResponse(keywordEditorLocation(returnTo, month, selected.id, { err: "keyword_form_stale" }));
  // V22.9.171(Codex 재검토 P1-D): 카드마다 그릴 때의 구분(kw_type)도 견준다 — 화면을 연 뒤 같은 이름의 수입 분류를 지우고 지출 분류로 다시 더하면, 두 카드의 원래 키워드가 모두 비어
  // 위 견줌을 지나 옛 수입 카드의 낱말이 새 지출 분류 키에 저장됐다(그 낱말의 기록이 지출/그 분류). kw_type 이 카드 수와 다른 폼(배포 전 화면)은 예전 그대로다.
  const types = form.getAll("kw_type").map((v) => String(v ?? ""));
  try {
    const outcome = await withHouseholdSettingsRmw(env, selected.id, async ({ assertFresh }) => {
      // V22.9.26: strict 읽기 — 읽기 실패를 빈 값으로 보면 기존 키워드가 모두 사라진다.
      // V22.9.171(Codex 처음 검토 P1-4): 키워드 표와 함께 지금 분류 목록도 같은 잠금 안에서 엄격하게 읽는다(설정은 같은 한 번 — 두 줄을 함께, 분류 표는 없으면 기억).
      // 화면을 연 뒤 지운 사용자 분류의 카드는 받지 않고(겹침으로 센다), 사용자 분류 카드는 그 분류의 구분 키에 쓴다.
      const store = await readUserCategoryStoreV229171(env, selected.id);
      const map = store.keywordMap;
      const hints = userCategoryTypeHintsV229171(store.categories);
      let changed = 0;
      let conflicts = 0;
      for (let i = 0; i < names.length; i++) {
        const name = names[i];
        if (!name) continue;
        const next = normalizeCategoryKeywords(keywords[i] || "");
        const orig = normalizeCategoryKeywords(origs[i] || "");
        if (sameKeywordList(next, orig)) continue;
        if (!keywordEditorNameAllowedV229171(name, map, store.categories)) { conflicts += 1; continue; }
        const current = keywordEditorCardKeywords(name, map, hints.get(name) || "");
        // 화면을 연 뒤 다른 곳에서 이 분류를 바꿨다면 덮어쓰지 않는다.
        if (!sameKeywordList(current.keywords, orig)) { conflicts += 1; continue; }
        if (types.length === names.length && ["income", "expense"].includes(types[i]) && types[i] !== current.type) { conflicts += 1; continue; }
        map[current.key] = next;
        changed += 1;
      }
      if (changed) {
        assertFresh();
        await saveCategoryKeywordMap(env, selected.id, map);
      }
      return { changed, conflicts };
    });
    if (outcome.conflicts) return redirectResponse(keywordEditorLocation(returnTo, month, selected.id, { err: outcome.changed ? "category_keywords_partly_conflict" : "category_keywords_conflict" }));
    return redirectResponse(keywordEditorLocation(returnTo, month, selected.id, { msg: outcome.changed ? "category_keywords_saved" : "category_keywords_unchanged" }));
  } catch (err) {
    rememberOpsEvent({ kind: "my_category_keywords_bulk_failed", severity: "warn", path: "/my/category-keywords/bulk-save", method: "POST", detail: safeError(err) });
    return redirectResponse(keywordEditorLocation(returnTo, month, selected.id, { err: "category_keywords_save_failed" }));
  }
}

async function handleMyRecurringSave(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  if (!canManageMyHousehold(selected.role)) return redirectResponse(mySettingsLocation(month, selected.id, { err: "write_not_allowed" }));
  const formProblem = recurringFormProblem(form);
  if (formProblem) return redirectResponse(mySettingsLocation(month, selected.id, { err: formProblem }));
  const memo = String(form.get("memo") || "").trim().slice(0, 120);
  // V22.9.164 W5(AGY 검토 B A4-2a): 금액은 /admin/recurring/save 와 같은 엄격한 읽기(parseBudgetFormAmount)다. 예전 읽기(parseSingleAmountFieldV229122)는
  // ‘$100’·‘USD 100’·‘100 유로’ 를 100원으로 저장했다. 읽지 못한 금액(다른 돈 단위·소수점·숫자 사이 빈칸·‘월 30만원’ 처럼 금액 밖 글)은 저장하지 않고
  // ‘원 단위 숫자’ 안내(recurring_amount_invalid — /admin/recurring/save 와 같은 코드)로 돌려보낸다. 빈 금액·0원은 예전처럼 recurring_missing 이다.
  const parsedAmountV229164 = parseBudgetFormAmount(form.get("amount") || "");
  if (!Number.isSafeInteger(parsedAmountV229164)) return redirectResponse(mySettingsLocation(month, selected.id, { err: "recurring_amount_invalid" }));
  const amount = Math.max(0, parsedAmountV229164);
  if (!memo || !amount || amount > MAX_TRANSACTION_AMOUNT) return redirectResponse(mySettingsLocation(month, selected.id, { err: "recurring_missing" }));
  const ruleId = String(form.get("id") || "").trim();
  // V22.9.159 D2: 고치기가 실어 보낸 그 항목의 판(rev) — 잠금 안에서 기존 행과 견준다(아래).
  // (Codex 처음 검토 19) 이 옛 길로 오는 고치기는 대부분 이 판 전에 열어 둔 화면이라 판이 없다. 판 없는 고치기는 그 뒤 다른 창이 고친 값을 모르고 보낸
  // 값이라 받으면 앞 고침을 되돌린다(새 칸이 65,000원으로 고친 뒤 이 길로 날짜만 바꿔도 50,000원으로 돌아갔다). 새 길과 같이 쓰지 않고(잠금·읽기 없이)
  // 화면을 새로 열라는 안내로 돌려보낸다. 새 항목 추가(id 없음)는 판을 보지 않는다.
  const sentRevV229159 = ruleId ? String(form.get("rev") || "").trim() : "";
  if (ruleId && !sentRevV229159) return redirectResponse(mySettingsLocation(month, selected.id, { err: "recurring_reload_required" }));
  const type = normalizeTransactionType(String(form.get("type") || "expense"));
  const row = {
    household_id: selected.id,
    type,
    amount,
    // V22.9.76: 분류를 비우면 구분에 맞는 기본값을 쓴다. 예전에는 폼이 "정기지출"을 미리 채우고 서버도 같은 값을 넣어,
    // 구분만 수입으로 바꾼 정기 수입(예: 수당)이 매달 분류 "정기지출"인 수입 거래로 기록됐다.
    category: String(form.get("category") || "").trim().slice(0, 80) || defaultRecurringCategory(type),
    memo,
    payment_method: String(form.get("payment_method") || "").trim().slice(0, 80),
    day_of_month: normalizeRecurringDay(form.get("day_of_month")),
    is_active: true,
  };
  try {
    // V22.9.37 감사 T8: 새 규칙의 지출자는 만든 사람이다. 수정은 지출자를 보내지 않으면 기존 지출자를 그대로 두고(예전에는
    // 고친 사람으로 바뀌었다), 보냈으면 자동 반영과 같은 자격(소유자·관리자·구성원)일 때만 받는다.
    const requestedSpender = String(form.get("user_id") || "").trim();
    if (!ruleId) row.user_id = userId;
    else if (requestedSpender) {
      if (!recurringSpenderEligible(await fetchRawHouseholdMembers(env, selected.id), requestedSpender)) return redirectResponse(mySettingsLocation(month, selected.id, { err: "recurring_spender_ineligible" }));
      row.user_id = requestedSpender;
    }
    const applied = {};
    if (!ruleId) await markRecurringAppliedIfRecordedThisMonth(env, selected.id, row, null, applied);
    // V22.9.159 D2: 이 옛 길(화면에서 빠진 길 — 지금 화면은 /admin/recurring/save 로 보낸다)도 같은 판(rev) 확인을 한다. 판을 실은 고치기가 기존 행과
    // 다르면 쓰지 않는다 — 저장해서 바뀌는 칸이 있으면 돌려보내고, 없으면(두 번 누름·같은 값) 보통 저장 성공으로 돌아간다. 이 길은 지출자를 보내지 않은
    // 고치기에서 기존 지출자를 두고(row 에 user_id 가 없다) 꺼 둔 항목을 고치면 다시 켜므로(row.is_active = true), 기존 행 위에 row 를 얹은 행으로 본다.
    // 판을 싣지 않은 고치기는 위에서 이미 돌려보냈다.
    let changedElsewhereV229159 = false;
    let monthEndV229169 = "none";
    await withHouseholdDatabaseLease(env, selected.id, async ({ assertFresh }) => {
      const existing = ruleId ? await fetchRecurringRuleByIdStrict(env, ruleId) : null;
      if (ruleId && (!existing || String(existing.household_id) !== String(selected.id))) throw new Error("recurring_scope_invalid");
      assertFresh();
      // (Codex 처음 검토 20) 바뀌는 칸이 없어 쓰지 않는 고치기도, 말일에 앞 요청이 이번 달 몫을 넣지 못했으면 저장 뒤와 같은 장치로 그 몫을 넣는다(두 번 넣지 않음).
      if (existing && !recurringRuleRevMatchesV229159(existing, sentRevV229159)) {
        if (!recurringRuleSaveUnchangedV229159(existing, row)) { changedElsewhereV229159 = true; return; }
        await settleRecurringMonthEndAfterSave(env, selected.id, { ...existing, ...row }, { path: "/my/recurring/save" });
        return;
      }
      // V22.9.76 감사 D-10: 놓친 지난달 몫은 고치기 전 값으로 먼저 넣고, 고친 값은 다음 반영부터 쓴다.
      const settledV229169 = {};
      if (existing) { await settleRecurringBeforeEdit(env, selected.id, existing, row, settledV229169); assertFresh(); }
      if (!ruleId && await findRecentDuplicateRecurringRule(env, selected.id, row)) return;
      // V22.9.169 R-1: 고치기도 고친 뒤의 값으로 이번 달 확인을 한다(같은 기록이 있으면 이번 달은 반영된 것으로 — 아래 PATCH 가 표식을 함께 쓴다).
      if (existing) { await markRecurringAppliedOnEditV229169(env, selected.id, existing, row, settledV229169); assertFresh(); }
      const written = await supabase(env, ruleId ? `/rest/v1/accountbook_recurring?id=eq.${encodeURIComponent(ruleId)}&household_id=eq.${encodeURIComponent(selected.id)}` : "/rest/v1/accountbook_recurring", {
        method: ruleId ? "PATCH" : "POST",
        // V22.9.122 T-1(출시 전 점검 2026-11-14): 새 규칙은 저장된 행(id)을 돌려받는다. 말일 실행 뒤에 만든 규칙의 이번 달 몫을 바로 넣는 데 쓴다.
        headers: { Prefer: ruleId ? "return=minimal" : "return=representation" },
        body: JSON.stringify(row),
      });
      // V22.9.122 T-1(출시 전 점검 2026-11-14): 말일 예약 실행 뒤에 만들거나 다시 켠 규칙은 이번 달 몫을 넣을 실행이 없어 빠졌다. 말일에만 저장 직후 넣는다.
      monthEndV229169 = await settleRecurringMonthEndAfterSave(env, selected.id, ruleId ? { ...existing, ...row } : (Array.isArray(written) ? written[0] : null), { path: "/my/recurring/save" });
    });
    if (changedElsewhereV229159) return redirectResponse(mySettingsLocation(month, selected.id, { err: "recurring_changed_elsewhere" }));
    // V22.9.169 R-1(Codex 처음 검토 P2): 그 기록을 남긴 사람을 지금 지출자로 고를 수 없으면(조회 전용·나간 사람) 지출자를 고치라고 하지 않는다(그대로 하면 저장이 거절된다)
    // — 자동 반영이 그대로 진행되니 같은 지출이면 하나를 지워 달라고 알린다(recurring_saved_other_recorded_keep). 참여자를 읽지 못하면 예전 안내다(저장은 이미 끝났다).
    // V22.9.169 R-1(Codex 재검토 P2): 지출자를 고치라는 안내는 그 사람을 고를 수 있음을 확인했을 때만이다 — 참여자를 읽지 못하면 고치라고 하지 않는 안내다
    // (예전에는 읽기가 실패하면 조회 전용인 사람을 지출자로 고치라고 했다). 말일에 저장 직후 이번 달 몫이 이미 들어갔으면 지출자를 고쳐도 두 기록이 남으므로
    // 하나를 지워 달라는 안내다(recurring_saved_other_recorded_applied). 참여자 읽기는 이 안내가 필요할 때만 한 번이다(이 옛 길은 만들 때 참여자를 읽지 않는다).
    let savedMsgV229169 = applied.recordedThisMonthV229185 ? "recurring_saved_month_recorded" : "recurring_saved";
    if (applied.otherMemberRecorded) {
      savedMsgV229169 = "recurring_saved_other_recorded_keep";
      if (monthEndV229169 === "applied" || monthEndV229169 === "deduplicated") savedMsgV229169 = "recurring_saved_other_recorded_applied";
      else {
        try {
          const rawMembers = await fetchRawHouseholdMembers(env, selected.id);
          if (safeArray(applied.otherMemberIds).some((id) => recurringSpenderEligible(rawMembers, id))) savedMsgV229169 = "recurring_saved_other_recorded";
        } catch (_) {}
      }
    }
    return redirectResponse(mySettingsLocation(month, selected.id, { msg: savedMsgV229169 }));
  } catch (err) {
    // V22.9.76 감사 D-25: 두 번 누른 저장의 두 번째 요청은 첫 요청이 쓰는 동안 잠금을 못 얻는다. 저장 공간 장애로 안내하지 않는다.
    return redirectResponse(mySettingsLocation(month, selected.id, { err: isUncertainStorageWrite(err) ? "db_write_unknown" : /settings_rmw_busy/.test(safeError(err)) ? "recurring_busy" : "recurring_table_required" }));
  }
}

async function handleMyRecurringDelete(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const id = String(form.get("id") || "").trim();
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected) return redirectResponse("/my?err=no_household");
  if (!canManageMyHousehold(selected.role)) return redirectResponse(mySettingsLocation(month, selected.id, { err: "write_not_allowed" }));
  try {
    await withHouseholdDatabaseLease(env, selected.id, async ({ assertFresh }) => {
      assertFresh();
      // V22.9.63 감사(웹 1): 지운 행이 없으면(다른 가계부 항목이거나 이미 지워짐) 성공이라고 하지 않는다. 관리자 경로와 같다.
      const deleted = await supabase(env, `/rest/v1/accountbook_recurring?id=eq.${encodeURIComponent(id)}&household_id=eq.${encodeURIComponent(selected.id)}`, { method: "DELETE", headers: { Prefer: "return=representation" } });
      if (!Array.isArray(deleted) || !deleted.length) throw new Error("recurring_not_found");
    });
    return redirectResponse(mySettingsLocation(month, selected.id, { msg: "recurring_deleted" }));
  } catch (err) {
    rememberOpsEvent({ kind: "my_recurring_delete_failed", severity: "warn", path: "/my/recurring/delete", method: "POST", detail: safeError(err) });
    const notFound = String(err?.message || "") === "recurring_not_found";
    return redirectResponse(mySettingsLocation(month, selected.id, { err: notFound ? "recurring_not_found" : isUncertainStorageWrite(err) ? "db_write_unknown" : "recurring_delete_failed" }));
  }
}

// V22.9.34 감사 T3: 새 정기 규칙을 만들 때 이번 달에 같은 지출(같은 금액·내용)을 이미 기록했으면
// last_applied_month 를 이번 달로 채운다. 그러지 않으면 자동·수동 반영이 이번 달에 한 번 더 넣었다.
// V22.9.102(Codex 검토 P2): 같은 금액·내용이라도 다른 참여자 이름으로 기록된 것은 ‘이미 반영됨’으로 치지 않는다. 예전에는 B 가 적은 ‘월세 650,000’
// 때문에 A 가 만든 월세 규칙이 이번 달을 건너뛰어 A 의 몫이 빠졌다. 규칙의 지출자(user_id)가 있으면 그 사람의 기록만 세고, 없으면 예전처럼 누구 것이든 센다.
// 다른 참여자의 같은 기록만 있으면 info.otherMemberRecorded 로 알려 저장 안내에 적는다(중복이면 사용자가 그 기록이나 규칙의 지출자를 고친다).
// V22.9.169 R-1(Codex 재검토 P1): 다른 참여자 안내·고치기의 이번 달 확인이 견주는 내용 키 — 적은 글 그대로(NFKC·너비 없는 글자·빈칸·대소문자만 맞춘다).
// normalizeText 는 머리의 ‘@이름’ 을 지워 ‘@강남점 커피’ 항목이 ‘@인천점 커피’ 기록과 같은 내용이 됐다.
function recurringMemoKeyV229169(text = "") {
  return String(text || "").normalize("NFKC").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

async function markRecurringAppliedIfRecordedThisMonth(env, householdId, row, rowsHint = null, info = null) {
  const thisMonth = currentMonthKst();
  const memoKey = normalizeText(row.memo || "");
  if (!memoKey || !(Number(row.amount) > 0)) return false;
  // V22.9.37: 부르는 쪽이 이번 달 같은 종류의 기록을 이미 읽어 두었으면(rowsHint) 다시 읽지 않는다.
  const rows = Array.isArray(rowsHint) ? rowsHint : await fetchAdminRows(env, { month: thisMonth, householdId, type: row.type === "income" ? "income" : "expense" });
  const spender = String(row.user_id || "");
  const same = safeArray(rows).filter((item) => Number(item.amount) === Number(row.amount)
    && (normalizeText(item.memo || "") === memoKey || normalizeText(item.raw_text || "").includes(memoKey)));
  const recorded = same.some((item) => !spender || String(item.user_id || "") === spender);
  if (info && typeof info === "object") {
    // V22.9.169 R-1(Codex 처음 검토 P1·P2): ‘이 항목의 지출자를 그 기록과 같게 고쳐 달라’ 는 안내는 고치기의 이번 달 확인(markRecurringAppliedOnEditV229169 — 내용 전체가
    // 같은 기록만·다른 정기 항목의 자동 기록은 빼고)이 맞출 수 있는 기록이 있을 때만 낸다(otherMemberRecorded). 그 기록을 남긴 사람(otherMemberIds)이 지출자로 고를 수
    // 없는 사람이면 부르는 쪽이 다른 안내를 낸다. 이 항목의 이번 달 표식(위 recorded — 원문에 내용이 든 기록도 센다)은 예전 그대로다.
    const strictKey = recurringMemoKeyV229169(row.memo);
    const strict = same.filter((item) => strictKey && recurringMemoKeyV229169(item.memo) === strictKey && String(item.source || "") !== "recurring_auto");
    info.otherMemberRecorded = !recorded && strict.length > 0;
    info.otherMemberIds = info.otherMemberRecorded ? [...new Set(strict.map((item) => String(item.user_id || "")).filter(Boolean))] : [];
  }
  // V22.9.185: 이번 달 몫을 넣지 않는다는 것을 저장 안내가 알린다(recurring_saved_month_recorded). 예전에는 말이 없어, 이름·금액이 같은 다른 지출(카드가 다른 두 보험료
  // 등)을 새로 등록한 사람은 첫 달이 빠진 줄 몰랐다 — 화면은 ‘모두 기록했어요’ 라고 했다. 판정은 그대로다(같은 지출이 두 번 들어가지 않는 쪽).
  if (recorded) {
    row.last_applied_month = thisMonth;
    if (info && typeof info === "object") info.recordedThisMonthV229185 = true;
  }
  return recorded;
}

// V22.9.169 R-1(Codex 처음 검토 P2): 고치기의 이번 달 확인은 이번 달 같은 구분·같은 금액의 기록만 한 번 읽는다(예전에는 이번 달 같은 구분의 기록을 모두 1,000건씩
// 쪽으로 읽어, 기록이 많은 가계부에서는 요청 하나의 DB 호출 한도에 닿았다). 500건이 넘으면 확인하지 않는다(null — 예전처럼 반영 전 그대로).
async function fetchRecurringEditMatchesV229169(env, householdId, type = "expense", amount = 0, spender = "") {
  const month = currentMonthKst();
  const params = new URLSearchParams();
  params.set("select", "id,user_id,amount,memo,raw_text,source");
  params.set("household_id", `eq.${householdId}`);
  params.set("type", `eq.${type === "income" ? "income" : "expense"}`);
  params.set("amount", `eq.${Number(amount)}`);
  // V22.9.169 R-1(Codex 재검토 P2): 지출자가 정해진 항목은 그 사람의 기록만 읽는다 — 다른 사람의 같은 금액 기록이 500건을 넘으면 확인을 건너뛰어, 안내대로 지출자를
  // 고쳐도 같은 달이 한 번 더 들어갔다.
  if (spender) params.set("user_id", `eq.${spender}`);
  params.set("transaction_date", `gte.${month}-01`);
  params.append("transaction_date", `lt.${nextMonthStart(month)}`);
  params.set("limit", "501");
  const rows = await supabase(env, `/rest/v1/transactions?${params.toString()}`);
  return Array.isArray(rows) && rows.length <= 500 ? rows : null;
}

// V22.9.169 R-1(12-13 Codex 정밀 검토 R01): 있는 항목을 고칠 때도 새 항목을 만들 때와 같은 이번 달 확인을 한다(고친 뒤의 구분·금액·내용·지출자로).
// 다른 참여자 이름의 같은 기록이 있을 때 저장 안내(recurring_saved_other_recorded)는 ‘이 항목의 지출자를 그 기록과 같게 고쳐 달라’ 고 하는데, 예전에는 이 확인을
// 새 항목에만 해서 안내대로 지출자를 고치면 이번 달이 반영 전으로 남아 다음 자동 반영이 같은 달을 한 번 더 넣었다(B 가 적은 월세 65만 원 + 자동 반영 65만 원 = 130만 원).
// 이번 달 몫이 이미 반영된 항목(표식이 이번 달이나 그 뒤)은 보지 않는다 — 표식을 뒤로 옮기지 않는다. 같은 기록이 있으면 row.last_applied_month 를 이번 달로 채워
// 같은 PATCH 로 쓴다. 지출자를 보내지 않은 고치기는 기존 지출자로 본다. 다른 참여자의 같은 기록만 있으면 예전처럼 반영 전 그대로다(만들 때와 같은 규칙 — 저장
// 안내는 고치기에서는 다시 내지 않는다).
// V22.9.169 R-1(Codex 처음 검토 P1·P2) — 이 확인을 하는 때와 맞추는 기록을 좁힌다:
//  - 저장 뒤에도 꺼진 항목은 보지 않는다(꺼 둔 채 고친 항목에 표식이 남아, 뒤에 다른 값으로 다시 켜도 이번 달이 빠졌다). 다시 켜는 고치기는 고친 뒤의 값으로 본다.
//  - 구분·금액·내용·지출자가 바뀐 고치기(또는 다시 켜기)만 본다(지정일만 고쳐도 표식이 찍혔다).
//  - 지난달 몫이 끝난 것으로 확인된 규칙만 앞당긴다 — 표식이 지난달이나 그 뒤, 고치기 전 지난달 몫 넣기(settled — settleRecurringBeforeEdit 의 info)가 끝났다고
//    알렸거나, 이번 달에 만든 규칙이다. 그 밖(지난달 따라잡기가 남았을 수 있음)은 예전처럼 반영 전 그대로다(표식을 이번 달로 옮기면 지난달 몫이 빠졌다).
//  - 맞추는 기록은 내용(메모) 전체가 같은 기록이다(원문에 내용이 들기만 한 ‘커피포트 부품’ 은 ‘커피’ 가 아니다). 다른 정기 항목이 넣은 자동 기록
//    (recurring_auto · ‘recurring:<그 항목>:’)은 이 항목의 몫이 아니다. 읽기는 같은 금액의 기록 한 번이다(fetchRecurringEditMatchesV229169).
async function markRecurringAppliedOnEditV229169(env, householdId, existing = null, row = {}, settled = null) {
  if (!existing) return false;
  const thisMonth = currentMonthKst();
  if (String(existing.last_applied_month || "") >= thisMonth) return false;
  const effective = { ...existing, ...row };
  const off = (value) => value === false || String(value) === "false";
  if (off(effective.is_active)) return false;
  const reactivated = off(existing.is_active);
  const matchChanged = Number(effective.amount) !== Number(existing.amount)
    || ["type", "memo", "user_id"].some((key) => String(effective[key] ?? "") !== String(existing[key] ?? ""));
  if (!matchChanged && !reactivated) return false;
  const createdMs = Date.parse(String(existing.created_at || ""));
  const createdThisMonth = Number.isFinite(createdMs) && createdMs >= Date.parse(`${thisMonth}-01T00:00:00+09:00`);
  const memoKey = recurringMemoKeyV229169(effective.memo);
  const amount = Number(effective.amount);
  if (!memoKey || !(amount > 0)) return false;
  let previousDone = String(existing.last_applied_month || "") >= addMonthsYm(thisMonth, -1) || settled?.previousMonthDoneV229169 === true || createdThisMonth;
  // V22.9.169 R-1(Codex 재검토 P1): 꺼 둔 항목을 다시 켜는 고치기는 지난달 몫 넣기가 보지 않으므로 예약 실행이 처리한 날로 본다(설정 한 줄 읽기 — 이 경우에만).
  if (!previousDone && reactivated) previousDone = await recurringPreviousMonthPassedV229169(env, effective);
  if (!previousDone) return false;
  const spender = String(effective.user_id || "");
  const rows = await fetchRecurringEditMatchesV229169(env, householdId, effective.type, amount, spender);
  if (!rows) return false;
  const ownId = String(existing.id || "");
  const recorded = rows.some((item) => {
    const autoOf = /^recurring:([^:]+):/.exec(String(item.raw_text || ""))?.[1] || "";
    if (String(item.source || "") === "recurring_auto" && autoOf !== ownId) return false;
    return Number(item.amount) === amount && recurringMemoKeyV229169(item.memo) === memoKey && (!spender || String(item.user_id || "") === spender);
  });
  if (recorded) row.last_applied_month = thisMonth;
  return recorded;
}

// V22.9.76 감사 D-26: 정기 항목 입력값을 바꿔 넣고 성공이라 답하지 않는다. 지정일은 1~31(그 달에 없는 날은 말일에 기록),
// 금액은 음수를 받지 않는다(예전에는 0·32·빈칸이 1·31로, "-5000"이 5,000원으로 저장됐다). 문제가 없으면 빈 문자열.
function recurringFormProblem(form) {
  const day = String(form.get("day_of_month") ?? "").trim();
  const digits = day.length >= 1 && day.length <= 2 && [...day].every((ch) => ch >= "0" && ch <= "9");
  if (!digits || Number(day) < 1 || Number(day) > 31) return "recurring_day_invalid";
  if (/-/.test(String(form.get("amount") ?? ""))) return "recurring_amount_invalid";
  return "";
}

// V22.9.76 감사 D-25: 같은 정기 항목을 두 번 보내면(두 번 누름·다시 보내기) 규칙이 둘 생겨 다달이 두 번 기록됐다.
// 가계부 쓰기 잠금 안에서 부른다. 같은 구분·금액·지정일·메모·분류·결제수단·지출자의 켜진 규칙이 10분 안에 만들어졌으면(만든 시각을
// 모르면 있는 것만으로) 같은 요청으로 보고 새로 만들지 않는다.
// V22.9.164 W3(AGY 검토 C B3-1): 결제수단도 견준다. 예전에는 결제수단만 다른 새 항목(같은 월세를 신한카드·현금으로 나눠 둔 것)을 ‘두 번 보낸 같은 요청’ 으로
// 보고 저장 성공이라 답한 뒤 넣지 않았다. 화면의 저장 성공 안내만 보고 둘째 항목이 생긴 줄 알았다.
const RECURRING_DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
async function findRecentDuplicateRecurringRule(env, householdId, row = {}) {
  const same = (a, b) => normalizeText(String(a ?? "")) === normalizeText(String(b ?? ""));
  return safeArray(await fetchRecurringStrict(env, householdId)).find((rule) => rule.is_active !== false
    && (rule.type === "income" ? "income" : "expense") === (row.type === "income" ? "income" : "expense")
    && Number(rule.amount) === Number(row.amount) && Number(rule.day_of_month) === Number(row.day_of_month)
    && same(rule.memo, row.memo) && same(rule.category, row.category) && same(rule.payment_method, row.payment_method)
    && String(rule.user_id || "") === String(row.user_id || "")
    && (!Number.isFinite(Date.parse(String(rule.created_at || ""))) || Date.now() - Date.parse(String(rule.created_at)) < RECURRING_DUPLICATE_WINDOW_MS)) || null;
}

async function handleRecurringCandidateConfirm(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  // V22.9.149: 정기 화면(/reserve-plans)의 ‘지난 기록에서 찾았어요’ 도 같은 확정 경로를 쓴다 — 정해 둔 값(return=reserve-plans)일 때만 그 화면으로 돌아간다.
  const backToRecurring = String(form.get("return") || "") === "reserve-plans";
  const returnTo = backToRecurring
    ? `/reserve-plans?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}`
    : `/smart-tools?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}`;
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected || String(selected.id) !== householdId) return redirectResponse("/my?err=no_household");
  if (!canManageMyHousehold(selected.role)) return redirectResponse(`${returnTo}&err=manage_required`);
  if (String(form.get("confirmed") || "") !== "yes") return redirectResponse(`${returnTo}&err=confirmation_required`);
  const memo = String(form.get("memo") || "").trim().slice(0, 120);
  // V22.9.164 W5: 정기 규칙 저장과 같은 엄격한 금액 읽기(후보 폼은 서버가 찾은 금액을 숫자로 싣는다 — 다른 글은 고친 요청뿐이다).
  const parsedAmountV229164 = parseBudgetFormAmount(form.get("amount") || "");
  if (!Number.isSafeInteger(parsedAmountV229164)) return redirectResponse(`${returnTo}&err=recurring_amount_invalid`);
  const amount = Math.max(0, Math.min(2_000_000_000, parsedAmountV229164));
  if (!memo || !amount) return redirectResponse(`${returnTo}&err=recurring_missing`);
  const row = {
    household_id: selected.id,
    type: "expense",
    amount,
    category: String(form.get("category") || "정기지출").trim().slice(0, 80) || "정기지출",
    memo,
    payment_method: String(form.get("payment_method") || "").trim().slice(0, 80),
    day_of_month: normalizeRecurringDay(form.get("day_of_month")),
    user_id: userId,
    is_active: true,
  };
  try {
    // V22.9.37 감사 SIM-4: 후보를 만든 최근 3개월 기록을 다시 읽어 지출자·분류를 이어받는다. 규칙은 확정한 사람이 아니라
    // 그 기록을 낸 사람의 것이어야 한다. 원래 지출자가 더는 활성 참여자가 아니면 확정한 사람으로 둔다. 분류는 폼이 기본값
    // (정기지출)을 보냈을 때 기록에서 가장 많이 쓴 분류로 채운다.
    const windowStart = `${addMonthsYm(month, -2)}-01`;
    const windowEnd = nextMonthStart(month);
    const [historyRows, rawMembers] = await Promise.all([
      fetchAdminRowsRange(env, { householdId: selected.id, start: windowStart, end: windowEnd, type: "expense", limit: 6000, complete: false }),
      fetchRawHouseholdMembers(env, selected.id),
    ]);
    const candidateKey = normalizeRecurringKey(row);
    const sourceRows = safeArray(historyRows).filter((item) => normalizeRecurringKey(item) === candidateKey && !["recurring", "recurring_auto"].includes(String(item.source || "")));
    const sourceSpender = mostFrequentValue(sourceRows.map((item) => item.user_id));
    if (sourceSpender && recurringSpenderEligible(rawMembers, sourceSpender)) row.user_id = sourceSpender;
    const sourceCategory = mostFrequentValue(sourceRows.map((item) => item.category));
    if (sourceCategory && row.category === "정기지출") row.category = sourceCategory.slice(0, 80);
    const thisMonth = currentMonthKst();
    const thisMonthInWindow = windowStart <= `${thisMonth}-01` && `${thisMonth}-01` < windowEnd;
    await markRecurringAppliedIfRecordedThisMonth(env, selected.id, row, thisMonthInWindow ? safeArray(historyRows).filter((item) => String(item.transaction_date || "").slice(0, 7) === thisMonth) : null);
    const created = await withHouseholdDatabaseLease(env, selected.id, async ({ assertFresh }) => {
      const existing = await fetchRecurringStrict(env, selected.id);
      const key = normalizeRecurringKey(row);
      if (safeArray(existing).some((item) => normalizeRecurringKey(item) === key)) return false;
      assertFresh();
      const written = await supabase(env, "/rest/v1/accountbook_recurring", {
        method: "POST",
        // V22.9.122 T-1(출시 전 점검 2026-11-14): 저장된 행(id)을 돌려받아 말일 실행 뒤에 확정한 규칙의 이번 달 몫을 바로 넣는다.
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row),
      });
      await settleRecurringMonthEndAfterSave(env, selected.id, Array.isArray(written) ? written[0] : null, { path: "/my/recurring/from-candidate" });
      return Array.isArray(written) && written[0]?.id ? String(written[0].id) : true;
    });
    // V22.9.149: 정기 화면에서 확정했으면 새 줄로 돌아간다(added + 그 줄 주소 — 화면이 ‘방금 추가’ 를 표시한다). 스마트 도구는 예전 그대로다.
    const addedId = backToRecurring && typeof created === "string" ? created : "";
    return redirectResponse(`${returnTo}&msg=${created ? "recurring_registered" : "recurring_exists"}${addedId ? `&added=${encodeURIComponent(addedId)}#rp-${encodeURIComponent(addedId)}` : ""}`);
  } catch (err) {
    rememberOpsEvent({ kind: "recurring_candidate_confirm_failed", severity: "warn", path: "/my/recurring/from-candidate", method: "POST", detail: safeError(err) });
    return redirectResponse(`${returnTo}&err=${isUncertainStorageWrite(err) ? "db_write_unknown" : "recurring_save_failed"}`);
  }
}

// V22.9.76: 정기 항목 분류의 기본값과 수입 분류 선택지. 지출은 예전 기본값("정기지출")을 그대로 쓴다.
// 수입은 빠른 입력·가져오기가 분류를 모를 때 쓰는 "기타수입"이다(미분류로 보여 나중에 고를 수 있다).
const RECURRING_INCOME_CATEGORIES = ["급여", "상여/보너스", "용돈수입", "환급", "이자배당", "부업/매출", "기타수입"];
function defaultRecurringCategory(type = "expense") {
  return String(type) === "income" ? "기타수입" : "정기지출";
}

// 가장 많이 나온 비어 있지 않은 값. 같은 횟수면 먼저 나온 값이다.
function mostFrequentValue(values = []) {
  const counts = Object.create(null);
  for (const value of values) {
    const key = String(value || "").trim();
    if (key) counts[key] = (counts[key] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

// @build:exports-start
export {
  RECURRING_INCOME_CATEGORIES, findRecentDuplicateRecurringRule, handleMyBudgetSave,
  handleMyCategoryKeywordsBulkSave, handleMyCategoryKeywordsSave, handleMyRecurringDelete,
  handleMyRecurringSave, handleMySettingsPage, handleMyUserCategoryAddV229171,
  handleMyUserCategoryDeleteV229171, handleRecurringCandidateConfirm,
  markRecurringAppliedIfRecordedThisMonth, markRecurringAppliedOnEditV229169, recurringFormProblem,
};
// @build:exports-end
