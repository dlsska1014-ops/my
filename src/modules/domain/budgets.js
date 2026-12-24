// @build:imports-start
import { sha256Hex } from "../auth/crypto-admin-session.js";
import { normalizePaymentAssetList, paymentAssetsKey } from "../settings/payment-assets.js";
import { normalizeReservePlanList, reservePlansKey } from "../settings/reserve-plans.js";
import {
  distinctPersonLabels, fetchAdminRows, fetchAdminRowsRange, memberAliasSettingsKey,
  normalizeMemberAliasMap,
} from "../data/households-members-rows.js";
import { safeArray } from "../admin/backup-compare.js";
import {
  refundAdjustedStats, refundDeductionApplied, refundDeductionNote,
} from "./refund-links.js";
import { loadRefundDeductions } from "../features/settlement-refund-links.js";
import { isIncomeBudgetCategory } from "../my/groups-budget-bulk.js";
import { reportChallengeSettingsKey } from "../my/report-challenge.js";
import { parseJsonSetting } from "../my/reports-premium.js";
import { homeMemberPolicyValue, memberPolicySettingsKey } from "../my/access-control.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { LEGACY_CATEGORY_SPLITS } from "../nlu/category-rules.js";
import {
  calculateStats, escapeHtml, nextMonthStart, numberWithCommas,
} from "./transactions-core.js";
// @build:imports-end

async function optionalSupabase(env, path, init = {}, fallback = []) {
  try {
    const v = await supabase(env, path, init);
    return v ?? fallback;
  } catch (err) {
    return fallback;
  }
}

// V22.8.79-1: 예산 settings JSON 폴백을 걷어냈다.
//   budgetsSettingsKey / normalizeBudgetRows / fetchSettingsBudgets(Strict) /
//   mergeBudgetRows / saveSettingsBudget / deleteSettingsBudget /
//   cleanupSettingsBudgetAfterTableSave 가 여기 있었다.
// V22.8.79 SQL(03)이 유니크 인덱스를 만들어 표 저장이 42P10 으로 거절당하던 원인을
// 없앴고, 남아 있던 'budgets:<가계부ID>:<월>' 키를 표로 이관한 뒤 지웠다
// (운영 적용 후 leftover_settings_budget_keys=0). 더 쓰지 않으므로 지운다.
// 되살릴 일이 생기면 git 이력에서 꺼내되, 그때는 SQL 부터 되돌려야 한다.

// V22.8.79-1: 예산은 accountbook_budgets 한 곳에만 있다.
// V22.8.79 SQL(03)이 유니크 인덱스를 만들고 settings JSON 폴백을 표로 이관한 뒤
// 그 키를 지웠다(적용 후 leftover_settings_budget_keys=0). 이중 읽기를 걷어낸다.
async function fetchBudgets(env, householdId, month, options = {}) {
  if (!householdId) return [];
  const params = new URLSearchParams();
  params.set("select", "id,household_id,month,category,amount,created_at");
  params.set("household_id", `eq.${householdId}`);
  params.set("month", `eq.${month}`);
  params.set("order", "category.asc");
  const request = supabase(env, `/rest/v1/accountbook_budgets?${params.toString()}`, { method: "GET" });
  // V22.9.34 감사 S3: 월 계획을 통째로 바꾸는 폼과 그 저장 직전 대조는 읽기 실패를
  // 빈 계획으로 보면 안 된다. 빈 폼에서 한 칸만 저장해도 그 달 예산이 모두 지워졌다.
  if (options.strict) {
    return request.then((rows) => {
      if (!Array.isArray(rows)) throw new Error("budgets_read_invalid");
      return rows;
    });
  }
  // 표시용 화면은 표를 못 읽으면 빈 목록이다. 폴백이 있던 시절에도 settings 가
  // 비어 있으면 결과는 같았으므로 동작이 달라지지 않는다.
  return request
    .then((rows) => Array.isArray(rows) ? rows : [])
    .catch(() => []);
}

// V22.9.34 감사 S3: 예산 폼은 그린 순간의 월 계획 지문을 싣고, 저장은 지금 계획의 지문이
// 같을 때만 통째로 바꾼다. 폼을 연 뒤 다른 관리자·카카오가 바꾼 예산을 덮어쓰지 않는다.
async function budgetPlanFingerprint(rows) {
  if (!Array.isArray(rows)) throw new Error("budgets_read_invalid");
  // Stored numeric values are canonicalized as decimal coefficients/exponents,
  // without rounding through Number or expanding large exponents. This is not
  // the input contract's duplicate-name normalization or positive-row filter.
  const amountKey = value => {
    if (typeof value !== "string" && (typeof value !== "number" || !Number.isFinite(value))) throw new Error("budgets_read_invalid");
    const match = String(value).match(/^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:[eE]([+-]?\d+))?$/);
    if (!match || match[0].length !== String(value).length) throw new Error("budgets_read_invalid");
    const fraction = match[2].split(".")[1] || "";
    const digits = match[2].replace(".", "").replace(/^0+/, "");
    if (!digits) return "0";
    const coefficient = digits.replace(/0+$/, "");
    const exponent = BigInt(match[3] || "0") - BigInt(fraction.length) + BigInt(digits.length - coefficient.length);
    return `${match[1] === "-" ? "-" : ""}${coefficient}e${exponent}`;
  };
  const canonical = Array.from(rows, row => {
    if (!row || typeof row.category !== "string") throw new Error("budgets_read_invalid");
    const category = row.category;
    const kind = category === "__total" ? "total" : category === "__income" ? "income-total" : category.startsWith("__income:") ? "income" : "expense";
    return [kind, category, amountKey(row.amount)];
  }).sort((a, b) => {
    // Ordinal comparison of original strings is deterministic even for names
    // that collate equally. Keep duplicate rows and zero/special rows intact.
    for (const index of [1, 0, 2]) { if (a[index] < b[index]) return -1; if (a[index] > b[index]) return 1; }
    return 0;
  });
  return `p2-${await sha256Hex(JSON.stringify(canonical))}`;
}

async function fetchMobileHomeSettings(env, householdId = "", month = currentMonthKst(), options = {}) {
  if (!householdId) return { aliases: {}, reservePlans: [], paymentAssets: [], challengeValue: {} };
  const keys = [memberAliasSettingsKey(householdId), reportChallengeSettingsKey(householdId)];
  if (options.includeReserve) keys.push(reservePlansKey(householdId));
  if (options.includePayment) keys.push(paymentAssetsKey(householdId));
  // V22.9.43: 구성원 세션이면 구성원 권한(기록만/기록·수정)도 같은 질의로 읽는다(추가 조회 없음). 화면 단추에만 쓴다.
  if (options.includeMemberPolicy) keys.push(memberPolicySettingsKey(householdId));
  // V22.9.80 V76 M-7: 플래그가 켜진 홈은 홈 구성 줄도 이 한 번의 조회로 읽는다(환불 차감 읽기 하나를 더해도 홈 조회 9회 그대로).
  const extraKeys = safeArray(options.extraKeys).map((key) => String(key || "")).filter(Boolean);
  keys.push(...extraKeys);
  const params = new URLSearchParams();
  params.set("key", `in.(${[...new Set(keys)].join(",")})`);
  params.set("select", "key,value");
  params.set("limit", String(keys.length));
  // V22.9.79 V78 S-2: 정기지출 항목은 홈 월말 예상·‘앞으로 나갈 돈’에 들어간다. 같은 한 번의 조회를 엄격하게 읽고, 실패하면
  // reservePlans 만 null 로 돌려준다(‘항목 없음’과 구분 — 화면은 확인 불가·그 몫을 빼고 계산). 나머지 설정은 예전처럼 기본값이다.
  let rows = [];
  let settingsUnavailable = false;
  try {
    const read = await supabase(env, `/rest/v1/accountbook_settings?${params.toString()}`, { method: "GET" });
    if (!Array.isArray(read)) throw new Error("home_settings_read_invalid");
    rows = read;
  } catch (error) {
    settingsUnavailable = true;
  }
  const values = new Map(safeArray(rows).map((row) => [String(row.key || ""), row.value]));
  return {
    aliases: normalizeMemberAliasMap(values.get(memberAliasSettingsKey(householdId)) || {}),
    // V22.9.150 Codex 검토 8: 값은 있는데 해석할 수 없으면(깨진 JSON·배열이 아닌 꼴) 빈 목록이 아니라 null — 홈이 읽은 일부만으로
    // ‘앞으로 나갈 돈’ 을 확정해 말하지 않고, 조회 실패와 같은 ‘불러오지 못했어요’ 를 보인다. 키가 없거나 빈 값이면 예전처럼 빈 목록.
    reservePlans: options.includeReserve ? (settingsUnavailable ? null : (() => {
      try { return normalizeReservePlanList(values.get(reservePlansKey(householdId)), householdId, { strict: true }); } catch (_) { return null; }
    })()) : [],
    paymentAssets: options.includePayment ? normalizePaymentAssetList(values.get(paymentAssetsKey(householdId)) || [], householdId) : [],
    challengeValue: parseJsonSetting(values.get(reportChallengeSettingsKey(householdId)) || {}, {}),
    memberPolicy: options.includeMemberPolicy ? homeMemberPolicyValue(values.get(memberPolicySettingsKey(householdId))) : "",
    // 따로 읽던 getSettingValue 와 같은 값: 없거나 읽지 못하면 "".
    // V22.9.173: 정산 완료 표시처럼 ‘없음’ 과 ‘못 읽음’ 을 가려야 하는 줄은 extraUnavailable 을 함께 본다.
    ...(extraKeys.length ? { extra: new Map(extraKeys.map((key) => [key, values.get(key) || ""])), extraUnavailable: settingsUnavailable } : {}),
  };
}

async function fetchRecurringStrict(env, householdId) {
  if (!householdId) return [];
  const params = new URLSearchParams();
  params.set("select", "id,household_id,type,amount,category,memo,payment_method,day_of_month,user_id,is_active,last_applied_month,created_at");
  params.set("household_id", `eq.${householdId}`);
  params.set("order", "day_of_month.asc,created_at.asc");
  const rows = await supabase(env, `/rest/v1/accountbook_recurring?${params.toString()}`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("recurring_read_invalid");
  return rows;
}

// Reuse the existing paged GET and its exact-count receipt, with no extra query.
// These totals must not be calculated from a capped or unconfirmed page.
async function fetchObservationMonthRows(env, householdId, month) {
  const result = await fetchAdminRowsRange(env, { householdId, start: `${month}-01`, end: nextMonthStart(month), limit: 100000, complete: false, analysisReceipt: true });
  if (result.receipt.status !== "complete") throw new Error("observation_read_incomplete");
  return result.rows;
}

// V22.9.79 V78 S-2: 그 달 고정지출 반영 표식(raw_text recurring:<규칙 id>:<달>)이 달린 기록만 좁게 읽는다. 홈·예산 알림과 같은
// ‘반영됨’ 판정(그 달 표식 또는 그 달 기록)을 그 달 기록 전체 없이 하려는 화면(/reserve-plans)이 쓴다. 실패하면 던진다.
// V22.9.185 L7: 그달에 실제로 기록된 금액·날짜·구분·분류·결제수단도 함께 읽는다(같은 줄 — 조회 수는 그대로).
async function fetchRecurringMarkerRows(env, householdId = "", month = "") {
  if (!householdId || !validMonth(month)) return [];
  const params = new URLSearchParams();
  params.set("select", "raw_text,amount,transaction_date,type,category,payment_method");
  params.set("household_id", `eq.${householdId}`);
  params.set("transaction_date", `gte.${month}-01`);
  params.append("transaction_date", `lt.${nextMonthStart(month)}`);
  params.set("raw_text", `like.recurring:*:${month}`);
  params.set("limit", "1000");
  const rows = await supabase(env, `/rest/v1/transactions?${params.toString()}`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("recurring_marker_read_invalid");
  return rows;
}

// V22.9.159 D2: 정기 항목 고치기 칸의 판(rev). 고칠 수 있는 칸(구분·금액·분류·이름·결제수단·날짜·지출자·켜짐)만으로 만든다 — 예약 실행이 바꾸는
// last_applied_month·만든 시각은 넣지 않는다(자동 반영이 돌았다고 고치기가 막히지 않게). 정기 화면이 고치기 칸을 그릴 때 숨김 칸 rev 로 싣고, 저장 처리기가
// 잠금 안에서 이미 읽는 기존 행으로 다시 만들어 견준다. 다르면 다른 창·다른 사람이 먼저 바꾼 것이라 쓰지 않는다(예전에는 나중 저장이 앞 저장을 덮었다).
// 같은 내용인지만 보는 값이라 동기 해시(53비트 cyrb53)다 — 비밀 값이 아니고, DB 를 더 읽지 않는다.
function recurringRuleRevV229159(row = {}) {
  const r = row && typeof row === "object" ? row : {};
  const text = JSON.stringify([
    r.type === "income" ? "income" : "expense",
    Math.round(Number(r.amount) || 0),
    String(r.category ?? ""),
    String(r.memo ?? ""),
    String(r.payment_method ?? ""),
    Math.round(Number(r.day_of_month) || 0),
    String(r.user_id ?? ""),
    r.is_active === false || String(r.is_active) === "false" ? 0 : 1,
  ]);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// V22.9.159 D2: 고치기 요청의 rev 가 기존 행과 맞는가. 처리기 두 곳(/admin/recurring/save·/my/recurring/save)은 rev 를 싣지 않은 고치기를
// 이 확인 전에(잠금 밖, 쓰기 없이) recurring_reload_required 로 돌려보낸다(Codex 처음 검토 19) — 여기 오는 고치기는 rev 가 있다. 빈 rev 의 true 는
// 처리기 밖에서 부를 때의 예전 뜻 그대로다.
function recurringRuleRevMatchesV229159(existing, sentRev = "") {
  const rev = String(sentRev || "").trim();
  return !rev || !existing || recurringRuleRevV229159(existing) === rev;
}

// V22.9.159 D2: 판이 다른 고치기라도 저장해서 바뀌는 칸이 없는가(같은 고치기 칸을 두 번 눌러 간 둘째 요청, 다른 창이 우연히 같은 값으로 먼저 저장한 때).
// 그러면 덮을 다른 고침이 없으니 처리기는 쓰지 않고 그 길의 보통 저장 성공으로 돌려보낸다. row = 처리기가 쓸 값(저장할 때와 같은 규칙으로 정규화한 값)이다.
// 기존 행 위에 row 를 얹은 행 — PATCH 뒤에 남을 행 — 의 판을 기존 행의 판과 견준다: PATCH 는 row 에 있는 칸만 쓰므로 row 에 없는 칸은 기존 값 그대로 남는다
// (옛 길 /my/recurring/save 는 지출자를 보내지 않은 고치기에서 user_id 를 row 에 넣지 않는다).
function recurringRuleSaveUnchangedV229159(existing, row = {}) {
  if (!existing || typeof existing !== "object") return false;
  return recurringRuleRevV229159({ ...existing, ...(row && typeof row === "object" ? row : {}) }) === recurringRuleRevV229159(existing);
}

async function fetchRecurringRuleByIdStrict(env, id = "") {
  const rid = String(id || "").trim();
  if (!rid) return null;
  const rows = await supabase(env, `/rest/v1/accountbook_recurring?id=eq.${encodeURIComponent(rid)}&select=id,household_id,type,amount,category,memo,payment_method,day_of_month,user_id,is_active,last_applied_month,created_at&limit=1`, { method: "GET" }) || [];
  return rows[0] || null;
}

// Compatibility belongs to budgets, not to the transaction classifier. A custom
// category with the same normalized name follows this same interpretation.
// V22.9.76 감사 D-4: 예산이 권하는 시작 분류 ‘교통’은 자동분류의 ‘교통’(버스·지하철)만 셌다. 택시·주유/충전·차량관리는
// 따로 분류되므로 권하는 대로 예산을 잡으면 교통비 대부분이 예산 밖으로 빠졌다(교통 예산 30만 원에 사용 10,900원).
// ‘교통’ 예산은 옛 ‘교통/차량’과 같은 갈래(교통·택시·주유/충전·차량관리, 옛 기록의 ‘교통/차량’)를 센다. 웹·홈·카카오가 모두
// budgetSummary 를 쓰므로 한곳에서 맞춘다.
// V22.9.79 감사 V44 D-4(남은 몫): 시작 분류 ‘외식’도 같은 문제였다. 자동분류는 배달·편의점을 따로 나누므로 권하는 대로
// ‘외식’ 예산만 잡으면 배달 음식·편의점 지출이 예산 밖으로 조용히 빠졌다. ‘외식’ 한 줄은 옛 ‘식비’ 갈래(외식·배달·편의점,
// 옛 기록의 ‘식비’)를 센다. 형제 분류(예: 배달)에 따로 예산 행이 있으면 그 행에서만, 진짜 상위 행(식비)이 있으면 하위 행으로
// 남는 규칙은 ‘교통’과 같다. 장보기·카페/간식은 식비 갈래가 아니라 넣지 않는다(V22.9.52: 식비는 장보기·카페를 추정하지 않음).
// 그런 예산 밖 지출은 홈·카카오 남은예산·예산 화면이 ‘예산 밖 지출’로 따로 적어 조용히 빠지지 않게 한다.
const BUDGET_CATEGORY_PARENT_ALIASES = Object.freeze({ "교통": "교통/차량", "외식": "식비" });

function budgetCategoryNames(category = "", explicit = null) {
  const key = normalizeText(category);
  const alias = Object.keys(BUDGET_CATEGORY_PARENT_ALIASES).find((name) => normalizeText(name) === key);
  const aliasParent = alias ? normalizeText(BUDGET_CATEGORY_PARENT_ALIASES[alias]) : "";
  // 진짜 상위 행(교통/차량)이 같은 달 예산에 함께 있으면 ‘교통’은 그 아래 하위 행으로 남는다(V22.9.52 상위·하위 규칙).
  if (aliasParent && !(explicit && explicit.has(aliasParent))) {
    // ‘교통’ 한 줄로 교통비를 잡은 경우다. 따로 예산 행이 있는 갈래(예: 주유/충전)는 그 행에서만 세어, 형제 분류의 지출로
    // 교통 행이 초과 알림을 내지 않게 한다. 진짜 상위 행(식비·교통/차량)의 겹침 규칙은 그대로다.
    const family = Object.keys(LEGACY_CATEGORY_SPLITS).find(name => normalizeText(name) === aliasParent);
    return [...new Set([key, aliasParent, ...(family ? LEGACY_CATEGORY_SPLITS[family].map(normalizeText) : [])])]
      .filter((name) => name === key || !(explicit && explicit.has(name)));
  }
  const legacy = Object.keys(LEGACY_CATEGORY_SPLITS).find(name => normalizeText(name) === key);
  return [...new Set([key, ...(legacy ? LEGACY_CATEGORY_SPLITS[legacy].map(normalizeText) : [])])];
}

// V22.9.185 L10: 예산 이름과 기록의 분류 이름은 빈칸·대소문자만 다르면 같은 분류로 견준다 — ‘생활 용품’ 으로 적힌 지출이 ‘생활용품’ 예산에 잡히지 않고 ‘예산 밖’ 이 됐다(사용자 분류 이름이 겹치는지 볼 때의
// 열쇠 settings/categories-keywords.js userCategoryNameKeyV229171 과 같은 규칙). 똑같은 이름의 예산 줄이 따로 있으면 예전처럼 그 줄에서만 센다.
const budgetNameKeyV229185 = (name = "") => normalizeText(name).replace(/\s+/g, "").toLowerCase();
// 이름으로 예산 줄(budgetSummary 의 categoryAlerts) 찾기: 똑같은 이름 → 다듬은 이름 → 빈칸·대소문자만 다른 이름 → 그 이름을 함께 세는 줄.
function findBudgetRowV229185(alerts = [], name = "") {
  const list = safeArray(alerts), key = normalizeText(name), loose = budgetNameKeyV229185(name);
  return list.find((b) => b.category === name) || list.find((b) => normalizeText(b.category) === key)
    || list.find((b) => budgetNameKeyV229185(b.category) === loose) || list.find((b) => safeArray(b.categories).includes(key)) || null;
}

function budgetCategoryMatches(category = "", transactionCategory = "") {
  const key = budgetNameKeyV229185(transactionCategory || "기타");
  return budgetCategoryNames(category).some((name) => budgetNameKeyV229185(name) === key);
}

// V22.9.79 V76 W-7: 예산과 견주는 지출의 범위(어느 분류가 예산 안인가)를 한 함수로 정한다. budgetSummary(예산 화면·홈·카카오)와
// 월말 예상(monthSpendingOutlook 의 scope "budgeted")·예산 알림의 반영 대기 고정지출이 모두 이 판정을 쓴다.
// 분류별 예산이 있으면 그 분류(상위·하위 펼침 포함)만, 없으면 전체 지출이 범위다.
function budgetCategoryScope(budgets = []) {
  const list = safeArray(budgets);
  const categoryBudgets = list.filter((b) => {
    const c = String(b?.category || "");
    return c && c !== "__total" && c !== "__income" && !isIncomeBudgetCategory(c) && Number(b.amount || 0) > 0;
  });
  const categoryBudgetTotal = categoryBudgets.reduce((a, b) => a + Number(b.amount || 0), 0);
  const explicitTotalBudget = Number((list.find((b) => String(b?.category || "") === "__total") || {}).amount || 0);
  const explicitCategories = new Set(categoryBudgets.map((b) => normalizeText(b.category)));
  const groups = categoryBudgets.map((b) => ({ budget: b, categories: budgetCategoryNames(b.category, explicitCategories) }));
  const covered = new Set(groups.flatMap((group) => group.categories));
  const coveredKeys = new Set([...covered].map(budgetNameKeyV229185));
  const basis = categoryBudgetTotal ? "category" : "total";
  return {
    basis, covered, groups, categoryBudgetTotal, explicitTotalBudget,
    totalBudget: categoryBudgetTotal || explicitTotalBudget,
    includes: (category) => basis !== "category" || coveredKeys.has(budgetNameKeyV229185(category || "기타")),
  };
}

function budgetSummary(rows = [], budgets = [], { refundDeductions = [] } = {}) {
  const expenseRows = rows.filter((r) => r.type !== "income");
  const grossExpense = expenseRows.reduce((a, r) => a + Number(r.amount || 0), 0);
  const scope = budgetCategoryScope(budgets);
  const { categoryBudgetTotal, explicitTotalBudget, totalBudget, covered, basis } = scope;
  const byCategory = Object.create(null);
  for (const r of expenseRows) {
    const c = normalizeText(r.category || "기타");
    byCategory[c] = (byCategory[c] || 0) + Number(r.amount || 0);
  }
  // V22.9.185 L10: 예산 줄과 빈칸·대소문자만 다른 이름으로 적힌 지출은 그 줄에 넣는다(카드·사용 내역·예산 밖 합계가 같은 목록을 쓴다).
  if (basis === "category") for (const name of Object.keys(byCategory)) {
    if (covered.has(name)) continue;
    const key = budgetNameKeyV229185(name), same = scope.groups.filter((group) => group.categories.some((own) => budgetNameKeyV229185(own) === key));
    if (!same.length) continue;
    covered.add(name);
    // 이름이 이렇게 같은 예산 줄이 둘이면(‘생활용품’·‘생활 용품’) 첫 줄에만 넣는다 — 한 지출이 두 줄에서 함께 빠지지 않게. 윗분류 예산 줄은 예전처럼 함께 센다(겹침 규칙 그대로).
    const twins = same.filter((group) => budgetNameKeyV229185(group.budget.category) === key).slice(1);
    for (const group of same) if (!twins.includes(group)) group.categories.push(name);
  }
  // V22.9.80 V76 M-7: 연결한 환불(refundDeductions, 플래그가 켜진 화면만 넘긴다)을 원지출 분류의 사용액에서 뺀다.
  // 분류 사용액은 0 아래로 내리지 않고, 지출 합계는 refundDeductionApplied 규칙(지출보다 큰 환불은 남는 몫을 수입으로)이다.
  // 차감이 없으면 아래 값은 모두 예전과 같다(refundDeduction 칸도 붙지 않는다).
  const deductions = safeArray(refundDeductions).filter((entry) => entry && Number(entry.amount) > 0);
  const refund = deductions.length ? refundDeductionApplied(grossExpense, deductions) : null;
  const grossCovered = basis === "category" ? [...covered].reduce((sum, category) => sum + Number(byCategory[category] || 0), 0) : grossExpense;
  for (const entry of deductions) {
    const c = normalizeText(entry.category || "기타");
    if (byCategory[c]) byCategory[c] = Math.max(0, byCategory[c] - Number(entry.amount));
  }
  const expense = refund ? grossExpense - refund.applied : grossExpense;
  const categoryBudgets = scope.groups.map((group) => group.budget);
  const categoryAlerts = scope.groups.map(({ budget: b, categories }) => {
    const spent = categories.reduce((sum, category) => sum + Number(byCategory[category] || 0), 0);
    const amount = Number(b.amount || 0);
    return { category: b.category, budget: amount, spent, diff: spent - amount, rate: amount ? Math.round(spent / amount * 100) : 0, categories };
  }).sort((a, b) => b.rate - a.rate);
  // A transaction contributes once to the union even when parent/child rows overlap.
  // Allocations retain their original sum; row-level usage may overlap.
  const budgetedExpense = basis === "category"
    ? [...covered].reduce((sum, category) => sum + Number(byCategory[category] || 0), 0)
    : expense;
  const coveredCategories = [...new Set([...covered, ...categoryBudgets.map(row => String(row.category)), ...expenseRows.filter(row => covered.has(normalizeText(row.category || "기타"))).map(row => String(row.category || "기타"))])];
  const uncoveredExpense = Math.max(0, expense - budgetedExpense);
  return {
    totalBudget, explicitTotalBudget, categoryBudgetTotal, expense,
    basis, budgetedExpense, uncoveredExpense, coveredCategories,
    remaining: totalBudget ? Math.max(0, totalBudget - budgetedExpense) : 0,
    diff: budgetedExpense - totalBudget,
    rate: totalBudget ? Math.round(budgetedExpense / totalBudget * 100) : 0,
    categoryAlerts,
    // refund.applied 는 예산과 견주는 사용액(budgetedExpense)에서 실제로 빠진 금액이다(분류별 예산이면 예산 분류 몫만).
    ...(refund ? { refundDeduction: grossCovered - budgetedExpense, refund: { ...refund, applied: grossCovered - budgetedExpense, total: refund.applied } } : {}),
  };
}

function budgetCenterSummary(rows = [], budgets = [], { refundDeductions = [] } = {}) {
  // V22.9.80 V76 M-7: 차감을 넘긴 화면만 바뀐다(refundAdjustedStats 는 차감이 없으면 같은 객체를 돌려준다).
  const stats = refundAdjustedStats(calculateStats(rows), refundDeductions);
  const budget = budgetSummary(rows, budgets, { refundDeductions });
  // V22.9.37 감사 SIM-9: 종류별 예상 수입(__income:이름)이 하나라도 있으면 옛 버전의 __income 합계 행은 기준에서 뺀다.
  // 둘이 함께 남은 달에는 예상 수입이 두 번 더해졌고, 폼에 보이지 않는 옛 값이 기준을 바꿨다. 종류별 행이 없을 때만
  // 호환용으로 쓴다 — 분류별 예산 합계가 있으면 __total 을 쓰지 않는 규칙과 같다. 쓰지 않은 옛 값은 화면이 알리도록 따로 돌려준다.
  const typedIncomeBudgets = safeArray(budgets).filter((b) => isIncomeBudgetCategory(String(b.category || "")));
  const legacyIncomeBudgets = safeArray(budgets).filter((b) => String(b.category || "") === "__income");
  const useTypedIncome = typedIncomeBudgets.some((b) => Number(b.amount || 0) > 0);
  const incomeBudgets = useTypedIncome ? typedIncomeBudgets : legacyIncomeBudgets;
  const legacyIncomeBudget = useTypedIncome ? legacyIncomeBudgets.reduce((sum, b) => sum + Number(b.amount || 0), 0) : 0;
  const incomeBudget = incomeBudgets.reduce((sum, b) => sum + Number(b.amount || 0), 0);
  const actualIncomeMap = Object.create(null);
  for (const row of safeArray(rows).filter((r) => r.type === "income")) {
    const category = String(row.category || "기타수입").trim() || "기타수입";
    if (!actualIncomeMap[category]) actualIncomeMap[category] = { category, amount: 0, count: 0 };
    actualIncomeMap[category].amount += Number(row.amount || 0);
    actualIncomeMap[category].count += 1;
  }
  // V22.9.80 V76 M-7: 연결한 환급은 반영한 몫만큼 ‘환급’ 수입에서 뺀다(stats.totals.income 과 같은 값).
  if (stats.refund?.applied && actualIncomeMap["환급"]) actualIncomeMap["환급"].amount = Math.max(0, actualIncomeMap["환급"].amount - stats.refund.applied);
  const actualIncomeCategories = Object.values(actualIncomeMap).sort((a, b) => b.amount - a.amount);
  const actualIncome = actualIncomeCategories.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const incomeBase = incomeBudget || actualIncome;
  const totalBudget = Number(budget.totalBudget || 0);
  const budgetIncomeRate = incomeBase ? Math.round((totalBudget / incomeBase) * 100) : 0;
  const freeAfterBudget = incomeBase ? incomeBase - totalBudget : 0;
  const actualSavings = Number(stats.totals.income || 0) - Number(stats.totals.expense || 0);
  return { stats, budget, incomeBudget, legacyIncomeBudget, actualIncome, actualIncomeCategories, incomeBase, totalBudget, budgetIncomeRate, freeAfterBudget, actualSavings, incomeBudgets };
}

function budgetStatusLabel(rate = 0, spent = null, budget = null) {
  if (spent != null && budget != null) { if (Number(spent) > Number(budget)) return "\uCD08\uACFC"; if (Number(spent) === Number(budget)) return "\uC18C\uC9C4"; if (rate >= 85) return "\uC8FC\uC758"; return "\uC0AC\uC6A9\uC911"; }
  if (rate >= 100) return "초과";
  if (rate >= 85) return "주의";
  if (rate >= 60) return "사용중";
  return "여유";
}

function renderBudgetCategoryUsageTree(category = "", rows = [], categories = null) {
  // V22.9.76 D-4: 카드의 사용액과 같은 분류 목록(budgetSummary 의 행 categories)으로 사용 내역을 보인다.
  const filtered = safeArray(rows).filter((r) => r.type !== "income" && (Array.isArray(categories) ? categories.includes(normalizeText(r.category || "기타")) : budgetCategoryMatches(category, r.category)));
  if (!filtered.length) return `<div class="budgetTree emptyTree">아직 이 분류로 사용된 기록이 없습니다.</div>`;
  // V22.9.77 감사 B-5: 사람별 묶음은 사용자 id 로 만든다(이름으로 묶으면 같은 이름의 구성원·나간 사람이 한 묶음이 됐다).
  const groups = new Map();
  for (const r of filtered) {
    const name = r.spender_name || r.user_name || r.nickname || r.user_id || "미지정";
    const key = String(r.user_id ?? "").trim() || `name:${name}`;
    if (!groups.has(key)) groups.set(key, { name, total: 0, rows: [] });
    groups.get(key).total += Number(r.amount || 0);
    groups.get(key).rows.push(r);
  }
  const groupLabels = distinctPersonLabels([...groups].map(([key, group]) => ({ id: key, label: group.name })));
  return `<div class="budgetTree">${[...groups].map(([key, group]) => [groupLabels.get(key) || group.name, group]).map(([name, group]) => {
    const detailRows = group.rows.sort((a,b)=>String(a.transaction_date||"").localeCompare(String(b.transaction_date||""))).map((r) => `<li><span>${escapeHtml(r.transaction_date || "-")}</span><b>${numberWithCommas(r.amount || 0)}원</b><em>${escapeHtml(r.memo || r.raw_text || "-")}</em></li>`).join("");
    return `<details class="memberUse"><summary>${escapeHtml(name)} · ${numberWithCommas(group.total)}원 · ${numberWithCommas(group.rows.length)}건</summary><ul>${detailRows}</ul></details>`;
  }).join("")}</div>`;
}

function renderBudgetBasisRows(budgets = []) {
  const rows = safeArray(budgets);
  const incomeRows = rows.filter((b) => String(b.category || "") === "__income" || isIncomeBudgetCategory(String(b.category || "")));
  const totalRow = rows.find((b) => String(b.category || "") === "__total") || null;
  const categoryRows = rows.filter((b) => {
    const c = String(b.category || "");
    return c && c !== "__total" && c !== "__income" && !isIncomeBudgetCategory(c);
  });
  const incomeHtml = incomeRows.length ? incomeRows.map((b) => `<li><b>${escapeHtml(String(b.category || "__income").replace("__income:", "").replace("__income", "월 수입 기준 합계") || "월 수입 기준")}</b><span>${numberWithCommas(b.amount || 0)}원</span></li>`).join("") : `<li><b>월 수입 기준</b><span>미설정</span></li>`;
  const categoryHtml = categoryRows.length ? categoryRows.map((b) => `<li><b>${escapeHtml(b.category)}</b><span>${numberWithCommas(b.amount || 0)}원</span></li>`).join("") : `<li><b>분류별 예산</b><span>미설정</span></li>`;
  return `<div class="basisGrid"><div><h3>수입 기준 리스트</h3><ul>${incomeHtml}</ul></div><div><h3>예산 기준 리스트</h3><ul><li><b>월 전체 예산</b><span>${totalRow ? numberWithCommas(totalRow.amount || 0) + "원" : "미설정"}</span></li>${categoryHtml}</ul></div></div>`;
}

function budgetCategoryTotal(budgets = []) {
  return safeArray(budgets).filter((b) => {
    const c = String(b.category || "");
    return c && c !== "__total" && c !== "__income" && !isIncomeBudgetCategory(c);
  }).reduce((sum, b) => sum + Number(b.amount || 0), 0);
}

function renderBudgetConsistencyAlert(budgets = [], center = {}) {
  const rows = safeArray(budgets);
  const totalRow = rows.find((b) => String(b.category || "") === "__total") || null;
  const explicitTotal = Number(totalRow?.amount || 0);
  const categoryTotal = budgetCategoryTotal(rows);
  const totalBudget = categoryTotal || explicitTotal;
  const incomeBase = Number(center.incomeBudget || center.incomeBase || 0);
  const warnings = [];
  if (explicitTotal && !categoryTotal) warnings.push("이전 버전의 월 전체 예산만 남아 있습니다. 분류별 예산을 입력하면 자동 합계 기준으로 전환됩니다.");
  if (incomeBase && totalBudget > incomeBase) warnings.push(`이번 달 예산이 월 수입 기준보다 ${numberWithCommas(totalBudget - incomeBase)}원 큽니다.`);
  if (!warnings.length) {
    return `<div class="budgetOk"><b>월 예산 자동 산정</b><span>분류별 예산 합계 ${numberWithCommas(categoryTotal)}원이 이번 달 예산으로 자동 적용됩니다. 월 총액을 따로 입력하지 않습니다.</span></div>`;
  }
  const hint = explicitTotal && !categoryTotal
    ? "외식·교통 등 필요한 지출 분류를 추가하면 이전 월 총액 대신 분류 합계가 사용됩니다."
    : "예상 수입 종류 또는 지출 분류별 금액을 조정해 계획을 맞추세요.";
  return `<div class="budgetWarn"><b>예산 설정 확인 필요</b><span>${warnings.map(escapeHtml).join("<br/>")}</span><small>${escapeHtml(hint)}</small></div>`;
}

function renderBudgetRows(budgets = [], budget = {}, rowsForDetails = [], canManage = true) {
  const rows = safeArray(budgets).filter((b) => {
    const c = String(b.category || "");
    return c && c !== "__total" && c !== "__income" && !isIncomeBudgetCategory(c);
  });
  if (!rows.length) return `<tr><td colspan="7">아직 분류 예산이 없습니다.</td></tr>`;
  return rows.map((b) => {
    const alert = safeArray(budget.categoryAlerts).find((x) => x.category === b.category)
      || safeArray(budget.categoryAlerts).find((x) => normalizeText(x.category) === normalizeText(b.category))
      || { spent: 0, budget: Number(b.amount || 0), rate: 0 };
    const remain = Math.max(0, Number(b.amount || 0) - Number(alert.spent || 0));
    const tree = renderBudgetCategoryUsageTree(b.category, rowsForDetails, alert.categories || null);
    return `<tr><td><details class="catUse"><summary><b>${escapeHtml(b.category)}</b><small>사용 내역 보기</small></summary>${tree}</details></td><td>${numberWithCommas(b.amount)}원</td><td>${numberWithCommas(alert.spent)}원</td><td>${numberWithCommas(remain)}원</td><td>${alert.rate || 0}%</td><td><span class="status ${alert.rate >= 100 ? "bad" : alert.rate >= 85 ? "warn" : "ok"}">${budgetStatusLabel(alert.rate || 0, alert.spent, alert.budget)}</span></td><td>${canManage ? `<form method="post" action="/admin/budget/delete"><input type="hidden" name="household_id" value="${escapeHtml(b.household_id || "")}"/><input type="hidden" name="month" value="${escapeHtml(b.month || currentMonthKst())}"/><input type="hidden" name="category" value="${escapeHtml(b.category)}"/><input type="hidden" name="return_to" value="/budgets?month=${escapeHtml(b.month || currentMonthKst())}&household_id=${escapeHtml(b.household_id || "")}"/><button class="mini danger" type="submit">삭제</button></form>` : `<span class="status ok">조회 전용</span>`}</td></tr>`;
  }).join("");
}

function budgetStageInfo(spent = 0, budget = 0) {
  const b = Number(budget || 0);
  const sp = Number(spent || 0);
  const rate = b ? Math.round((sp / b) * 100) : 0;
  const over = Math.max(0, sp - b);
  const remain = Math.max(0, b - sp);
  let stage = "ok";
  if (b && sp > b) stage = "over";
  else if (b && rate >= 85) stage = "warn";
  return { rate, over, remain, stage, budget: b, spent: sp };
}

function budgetAlertText(rows = [], budgets = [], category = "") {
  // Returns a short staged alert string for the *saved category* (or total fallback).
  // Empty when under 80% — we only surface 주의/초과 as an alert.
  const summary = budgetSummary(rows, budgets);
  const catBudget = findBudgetRowV229185(summary.categoryAlerts, category);
  let name = "", info = null;
  if (catBudget) { name = catBudget.category; info = budgetStageInfo(catBudget.spent, catBudget.budget); }
  else {
    if (!summary.totalBudget) return "";
    name = "예산 기준";
    info = budgetStageInfo(summary.budgetedExpense, summary.totalBudget);
  }
  if (!info || info.stage === "ok") return "";
  // V22.9.85 T-10 §3-3: 이 문구는 웹 저장 알림에만 쓴다(카카오 답장은 budgetFeedbackLine). 앞에 붙던 🚨·⚠️ 대신 알림 표식 칸이
  // Lucide triangle-alert 아이콘을 그린다(icon-mask-css.js). 카카오톡 메시지 속 이모지는 그대로다.
  if (info.stage === "over") return `${name} 예산 초과 · ${numberWithCommas(info.over)}원 넘었어요 (${info.rate}%)`;
  return `${name} 예산 ${info.rate}% · ${numberWithCommas(info.remain)}원 남음`;
}

function budgetFeedbackLine(rows = [], budgets = [], category = "") {
  const summary = budgetSummary(rows, budgets);
  const categoryBudget = findBudgetRowV229185(summary.categoryAlerts, category);
  if (categoryBudget) {
    const budget = Number(categoryBudget.budget || 0);
    const spent = Number(categoryBudget.spent || 0);
    const info = budgetStageInfo(spent, budget);
    const head = info.stage === "over" ? `🚨 ${categoryBudget.category} 예산 초과` : info.stage === "warn" ? `⚠️ ${categoryBudget.category} 예산 주의` : `📊 ${categoryBudget.category} 예산`;
    const tail = info.stage === "over" ? `\n${numberWithCommas(info.over)}원 초과했어요.` : `\n남은 예산: ${numberWithCommas(info.remain)}원`;
    return `\n\n${head}\n사용: ${numberWithCommas(spent)}원 / ${numberWithCommas(budget)}원 (${info.rate}%)${tail}`;
  }
  const totalBudget = summary.totalBudget;
  if (totalBudget) {
    const spent = summary.budgetedExpense;
    const info = budgetStageInfo(spent, totalBudget);
    const head = info.stage === "over" ? `🚨 이번 달 전체 예산 초과` : info.stage === "warn" ? `⚠️ 이번 달 전체 예산 주의` : `📊 이번 달 전체 예산`;
    const tail = info.stage === "over" ? `\n${numberWithCommas(info.over)}원 초과했어요.` : `\n남은 예산: ${numberWithCommas(info.remain)}원`;
    return `\n\n${head}\n사용: ${numberWithCommas(spent)}원 / ${numberWithCommas(totalBudget)}원 (${info.rate}%)${tail}`;
  }
  return "";
}

// V22.9.72: 예산이 없을 때는 "예산을 정하고 지출을 기록하면 남은 예산을 볼 수 있다"는 짧은 안내만 돌려주고(noBudget),
// 호출부가 예산설정·기록하기 버튼을 붙인다(2026-10-20 디자이너 피드백).
async function kakaoBudgetStatusParts(env, householdId, month, origin = "", householdName = "", { canManage = true } = {}) {
  try {
    // V22.9.126 FC-5: 예산 읽기가 실패하면 ‘아직 예산이 없어요’ 가 아니라 아래 ‘불러오지 못했어요’ 로 답한다(저장된 예산을 없다고 했다).
    const budgets = await fetchBudgets(env, householdId, month, { strict: true });
    // V22.9.80 V76 M-7: 연결한 환불 차감을 기록과 함께 읽는다(플래그가 꺼져 있으면 요청 없음). 사용 금액 줄에 반영을 적는다.
    const [rows, refund] = await Promise.all([
      fetchAdminRows(env, { month, householdId, type: "all" }),
      loadRefundDeductions(env, { householdId, start: `${month}-01`, end: nextMonthStart(month) }),
    ]);
    const refundDeductions = safeArray(refund.entries);
    const stats = refundAdjustedStats(calculateStats(rows), refundDeductions);
    const budget = budgetSummary(rows, budgets, { refundDeductions });
    const refundNote = refundDeductionNote(budget.refund, { failed: !!refund.failed });
    const refundSuffix = refundNote ? ` (${refundNote})` : "";
    const totalBudget = Number(budget.totalBudget || 0);
    const expense = Number(budget.budgetedExpense ?? budget.expense ?? stats.totals.expense ?? 0);
    const remain = totalBudget ? totalBudget - expense : 0;
    const rate = totalBudget ? Math.round((expense / totalBudget) * 100) : 0;
    if (!totalBudget) {
      // V22.9.37 감사 D7: 지출 예산이 0원이면(예상 수입만 저장된 달 포함) "남은 예산 0원(초과)"가 아니라 예산 없음이다.
      const incomeOnly = budgets.some((b) => isIncomeBudgetCategory(String(b.category || "")) || String(b.category || "") === "__income");
      return { noBudget: true, text: [
        `💰 ${month} 예산 현황`, householdName ? `가계부: ${householdName}` : "", "",
        incomeOnly ? "아직 지출 예산이 설정되지 않았어요. 예상 수입만 저장되어 있어요." : "아직 예산이 없어요.",
        canManage ? "예산을 정하고 지출을 기록하면 남은 예산을 바로 볼 수 있어요." : "가계부 주인·관리자가 ‘예산설정’으로 예산을 정하면 남은 예산을 볼 수 있어요.",
        // V22.9.122 T-2(출시 전 점검 2026-11-14): 카카오 ‘지난달 예산 현황’이 다른 달을 보여 주게 되어, 이번 달이 아니면 ‘이번 달 지출’ 대신 그 달을 적는다.
        `${month === currentMonthKst() ? "이번 달" : month} 지출: ${numberWithCommas(expense)}원${refundSuffix}`,
      ].filter(Boolean).join("\n") };
    }
    // 분류별 예산이 있는 달에는 직접 설정한 전체 예산(__total)을 쓰지 않는다(V22.6.5 규칙). "예산 50만원"으로 저장한 값이
    // 왜 보이지 않는지 알 수 있게 그 사실을 적는다.
    const ignoredTotal = budget.basis === "category" && Number(budget.explicitTotalBudget || 0) > 0
      ? `직접 설정한 전체 예산 ${numberWithCommas(budget.explicitTotalBudget)}원은 분류별 예산이 있어 계산에 쓰지 않아요.`
      : "";
    const status = expense > totalBudget ? "초과" : rate >= 85 ? "주의" : rate >= 60 ? "사용중" : "여유";
    const categoryLines = safeArray(budget.categoryAlerts).filter((x) => Number(x.budget || 0) > 0).slice(0, 7).map((x) => {
      const left = Number(x.budget || 0) - Number(x.spent || 0);
      const leftText = left >= 0 ? `${numberWithCommas(left)}원 남음` : `${numberWithCommas(Math.abs(left))}원 초과`;
      return `• ${x.category}: ${numberWithCommas(x.spent)}원 사용 / ${leftText} · ${x.rate || 0}%`;
    });
    return { noBudget: false, text: [
      `💰 ${month} 예산 현황`, householdName ? `가계부: ${householdName}` : "", "",
      `전체 예산: ${numberWithCommas(totalBudget)}원${budget.basis === "category" ? " (분류별 예산 합계)" : ""}`,
      ...(ignoredTotal ? [ignoredTotal] : []),
      `사용 금액: ${numberWithCommas(expense)}원${refundSuffix}`,
      // V22.9.79 감사 V44 D-4: 분류별 예산이면 예산을 잡지 않은 분류의 지출(예: 장보기)은 사용률에 들지 않는다. 조용히 빠지지 않게 적는다.
      ...(budget.basis === "category" && Number(budget.uncoveredExpense || 0) > 0 ? [`예산 밖 지출: ${numberWithCommas(budget.uncoveredExpense)}원 (예산을 잡지 않은 분류라 사용률에 넣지 않아요)`] : []),
      `남은 예산: ${remain >= 0 ? numberWithCommas(remain) + "원" : numberWithCommas(Math.abs(remain)) + "원 초과"}`,
      `사용률: ${rate}% (${status})`,
      ...(categoryLines.length ? ["", "카테고리별", ...categoryLines, "상위·하위 행의 사용액은 겹칠 수 있어요. 전체 사용액은 거래마다 한 번만 셉니다."] : []),
    ].join("\n") };
  } catch (err) {
    return { noBudget: false, text: "💰 예산 현황을 불러오지 못했어요. 잠시 후 ‘남은예산’을 다시 입력해 주세요." };
  }
}

async function kakaoBudgetFeedback(env, householdId, month, category) {
  try {
    const budgets = await fetchBudgets(env, householdId, month);
    if (!budgets.length) return "";
    const rows = await fetchAdminRows(env, { month, householdId, type: "all" });
    return budgetFeedbackLine(rows, budgets, category);
  } catch (err) {
    return "";
  }
}

// V22.9.123 재방문 장치 1차(2026-11-14 사용자 ‘출시 전 반영’): 카카오 기록 한 건 저장 답 끝에 붙이는 ‘이번 달 …’ 한 줄.
// 숫자는 ‘예산 현황’(kakaoBudgetStatusParts)·‘이번 달 요약’(kakaoDateSummaryParts)과 같은 계산이다(budgetSummary·budgetStageInfo·환불 차감). 새 계산식을 만들지 않는다.
//   지출: 저장한 분류에 예산이 있으면 그 예산의 사용률 → 분류별 예산 없이 전체 예산만 있으면 전체 예산 사용률 → 그 밖(예산 없음, 예산을 잡지 않은 분류)은 이번 달 지출 합계와 건수.
//   수입: 이번 달 수입 합계.
// V22.9.162 ①(2026-12-05 사용자 결정 — 저장 답 한 줄 = 쓴 돈 / 예산 · 남은 돈): 지출 줄은 이제 그 분류 기준이다(아래 kakaoCategoryUsageLineV229162).
//   (a) 저장한 분류를 덮는 분류별 예산(자기 분류 → 같은 이름 → 상위 분류 — 예전과 같은 순서) = ‘📊 이번 달 식비 62,000원 / 300,000원 · 238,000원 남음 (21%)’
//       (85% 이상 ⚠️, 넘기면 ‘🚨 … · 23,000원 넘었어요 (108%)’ — 이름·쓴 돈은 그 예산 줄의 것이다)
//   (b) 분류별 예산 없이 전체 예산만 = ‘📊 이번 달 카페/간식 4,500원 · 전체 예산 238,000원 남음 (21%)’
//   (c) 분류별 예산은 있지만 이 분류를 덮지 않음 = ‘📊 이번 달 카페/간식 4,500원 · 1건 (예산 없음)’
//   (d) 그 달 예산이 하나도 없음 = ‘📊 이번 달 카페/간식 4,500원 · 1건’ (모든 분류가 예산 없음이라 꼬리를 붙이지 않는다)
//   수입은 예전 그대로다.
function kakaoSaveFeedbackTextV229123(rows = [], budgets = [], saved = {}, { refundDeductions = [] } = {}) {
  const list = safeArray(rows);
  if (saved?.type === "income") {
    const deductions = safeArray(refundDeductions).filter((entry) => entry && Number(entry.amount) > 0);
    const grossExpense = list.filter((row) => row.type !== "income").reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const applied = deductions.length ? Number(refundDeductionApplied(grossExpense, deductions).applied || 0) : 0;
    const income = list.filter((row) => row.type === "income").reduce((sum, row) => sum + Number(row.amount || 0), 0) - applied;
    return `📊 이번 달 수입 ${numberWithCommas(income)}원`;
  }
  return kakaoCategoryUsageLineV229162(kakaoCategoryUsageV229162(list, budgets, saved?.category, { refundDeductions }));
}

// V22.9.162 ①·②·③: ‘그 분류의 이번 달’ 한 묶음. 저장 답 한 줄(①)·분류 물음(②)·기타지출 답의 분류 단추(③)가 같은 자료로 이것을 쓴다. 새 계산식이 없다 —
//   예산 줄(own)은 budgetSummary 의 categoryAlerts 그대로(‘남은예산’ 의 분류별 줄과 같은 값·같은 찾는 순서), 전체 예산은 budgetSummary 의 budgetedExpense·totalBudget,
//   분류의 쓴 돈(spent)·건수(count)는 같은 이름의 예산 줄이 있으면 그 줄의 소속 이름(budgetSummary 의 categories — spent 는 그 줄의 사용액과 같다, 검사가 본다),
//   없으면 거래의 실제 분류(묶음 분류면 그 아래 분류까지 — kakaoTransactionCategoryNamesV229162)이고, 환불 차감은 같은 규칙(정규화한 분류마다 빼고 0 아래로 내리지
//   않음 — budgetSummary 의 byCategory 와 같은 줄)이다.
//   parts = 그 분류에 드는 이름별 쓴 돈(큰 순서), top = 이번 달 쓴 돈이 큰 지출 분류(③ 단추 — 기타지출·기타는 뺀다).
function kakaoCategoryUsageV229162(rows = [], budgets = [], category = "", { refundDeductions = [] } = {}) {
  const list = safeArray(rows);
  const deductions = safeArray(refundDeductions).filter((entry) => entry && Number(entry.amount) > 0);
  const summary = budgetSummary(list, budgets, { refundDeductions: deductions });
  const name = String(category || "").trim() || "기타";
  const key = normalizeText(name);
  const own = findBudgetRowV229185(summary.categoryAlerts, name);
  // V22.9.162(Codex 처음 검토 P1): 쓴 돈·건수에 드는 이름. 같은 이름의 분류별 예산 줄이 이 분류를 덮으면 그 줄의 이름들(‘남은예산’ 과 같은 값 — 옛 ‘외식’ 예산 줄은
  // 배달·편의점까지 센다, V22.9.79 D-4)이고, 그 밖(예산 없음·전체 예산만·상위 분류 예산·이 분류를 덮지 않는 예산)은 거래의 실제 분류 — 그 분류가 묶음 분류(식비·
  // 교통/차량 등 — LEGACY_CATEGORY_SPLITS)면 그 아래 분류까지 — 만 더한다. 예전에는 예산 줄을 펼치는 규칙(budgetCategoryNames)을 거래 누적에도 써, 예산이 없는
  // 달의 ‘외식’ 이 배달까지 더해 ‘외식 35,000원 · 2건’(외식 12,000원 1건)이 됐다.
  const ownRow = own && budgetNameKeyV229185(own.category) === budgetNameKeyV229185(name);
  const names = ownRow ? [...own.categories] : kakaoTransactionCategoryNamesV229162(name);
  const byCategory = Object.create(null), counts = Object.create(null), labels = Object.create(null);
  for (const row of list) {
    if (row.type === "income") continue;
    const c = normalizeText(row.category || "기타");
    byCategory[c] = (byCategory[c] || 0) + Number(row.amount || 0);
    counts[c] = (counts[c] || 0) + 1;
    if (!labels[c]) labels[c] = String(row.category || "기타");
  }
  for (const entry of deductions) {
    const c = normalizeText(entry.category || "기타");
    if (byCategory[c]) byCategory[c] = Math.max(0, byCategory[c] - Number(entry.amount));
  }
  const byAmount = (a, b) => b.spent - a.spent || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0);
  const parts = names.filter((c) => counts[c]).map((c) => ({ category: labels[c], key: c, spent: Number(byCategory[c] || 0) })).sort(byAmount);
  const top = Object.keys(counts).filter((c) => !["기타지출", "기타"].includes(c)).map((c) => ({ category: labels[c], key: c, spent: Number(byCategory[c] || 0) }))
    .filter((entry) => entry.spent > 0).sort(byAmount);
  return {
    category: name, key, own, names, parts, top, summary,
    spent: names.reduce((sum, c) => sum + Number(byCategory[c] || 0), 0),
    count: names.reduce((sum, c) => sum + Number(counts[c] || 0), 0),
    ownInfo: own ? budgetStageInfo(own.spent, own.budget) : null,
    totalInfo: !own && summary.basis === "total" && Number(summary.totalBudget) > 0 ? budgetStageInfo(summary.budgetedExpense, summary.totalBudget) : null,
  };
}

// 거래 분류 누적의 이름: 그 분류 + 묶음 분류이면 그 아래 분류(정규화한 이름). 예산 줄의 별칭 펼침(교통 → 교통/차량 갈래, 외식 → 식비 갈래)은 쓰지 않는다.
function kakaoTransactionCategoryNamesV229162(category = "") {
  const key = normalizeText(category);
  const group = Object.keys(LEGACY_CATEGORY_SPLITS).find((name) => normalizeText(name) === key);
  return [...new Set([key, ...(group ? LEGACY_CATEGORY_SPLITS[group].map(normalizeText) : [])])];
}

function kakaoUsageStageHeadV229162(info = null) {
  return info?.stage === "over" ? "🚨" : info?.stage === "warn" ? "⚠️" : "📊";
}
function kakaoUsageLeftTextV229162(info = {}) {
  return info.stage === "over" ? `${numberWithCommas(info.over)}원 넘었어요` : `${numberWithCommas(info.remain)}원 남음`;
}

// ① 의 한 줄. 꼴은 위 kakaoSaveFeedbackTextV229123 의 설명 (a)~(d).
function kakaoCategoryUsageLineV229162(usage = {}, monthLabel = "이번 달") {
  const won = (n) => `${numberWithCommas(n)}원`;
  if (usage.own && usage.ownInfo) {
    const info = usage.ownInfo;
    return `${kakaoUsageStageHeadV229162(info)} ${monthLabel} ${usage.own.category} ${won(info.spent)} / ${won(info.budget)} · ${kakaoUsageLeftTextV229162(info)} (${info.rate}%)`;
  }
  if (usage.totalInfo) {
    const info = usage.totalInfo;
    return `${kakaoUsageStageHeadV229162(info)} ${monthLabel} ${usage.category} ${won(usage.spent)} · 전체 예산 ${kakaoUsageLeftTextV229162(info)} (${info.rate}%)`;
  }
  return `📊 ${monthLabel} ${usage.category} ${won(usage.spent)} · ${usage.count}건${usage.summary?.basis === "category" ? " (예산 없음)" : ""}`;
}

// V22.9.162 ②: ‘식비 얼마 썼어’·‘이번 달 식비’·‘식비 남은 예산’ 의 답(그 분류 한 장).
//   📊 이번 달 식비 62,000원 · 5건
//   예산 300,000원 · 238,000원 남음 (21%)       ← 상위 분류 예산이면 ‘식비 예산 …’, 전체 예산만이면 ‘전체 예산 …’, 없으면 ‘예산 없음’
//   외식 39,000원 · 배달 23,000원                ← 그 분류에 드는 다른 이름의 지출이 있을 때만, 쓴 돈이 큰 순서로 셋까지
//   첫 줄의 머리는 둘째 줄 예산의 단계(85% 이상 ⚠️·넘김 🚨)다 — ① 과 같다.
function kakaoCategoryAskTextV229162(usage = {}, monthLabel = "이번 달") {
  const won = (n) => `${numberWithCommas(n)}원`;
  const info = usage.ownInfo || usage.totalInfo || null;
  const lines = [`${kakaoUsageStageHeadV229162(info)} ${monthLabel} ${usage.category} ${won(usage.spent)} · ${usage.count}건`];
  if (usage.own && usage.ownInfo) {
    const label = normalizeText(usage.own.category) === usage.key ? "예산" : `${usage.own.category} 예산`;
    lines.push(`${label} ${won(info.budget)} · ${kakaoUsageLeftTextV229162(info)} (${info.rate}%)`);
  } else if (usage.totalInfo) lines.push(`전체 예산 ${won(info.budget)} · ${kakaoUsageLeftTextV229162(info)} (${info.rate}%)`);
  else lines.push("예산 없음");
  const parts = safeArray(usage.parts).filter((part) => part.spent > 0);
  if (parts.some((part) => part.key !== usage.key)) lines.push(parts.slice(0, 3).map((part) => `${part.category} ${won(part.spent)}`).join(" · "));
  return lines.join("\n");
}

// 읽기는 둘이다: 그 달 예산(1회)과 그 달 기록(1회, 1,000행까지). 환불 연결은 플래그가 켜진 곳에서만 더 읽는다(예산 현황과 같다).
// 호출부(kakao/transaction-save.js)는 이 읽기를 저장과 나란히 던진다 — 순차 단계를 늘리지 않으려는 것이다. 그래서 읽은 줄에 방금 저장한 기록이
// 있을 수도 없을 수도 있다. 문구를 만들 때(kakaoSaveFeedbackFromDataV229123) 그 기록이 없으면 더해서, 있으면 그대로 센다(한 번만 센다).
// 아래 가운데 하나라도 해당하면 null(줄을 붙이지 않는다): 기록이 1,000행에 닿음(잘렸을 수 있다) · 환불 연결을 못 읽음 ·
// 예산이나 기록을 못 읽음(던진다 → 호출부의 시간 상자가 빈 값으로 받는다).
const KAKAO_SAVE_FEEDBACK_ROW_CAP_V229123 = 1000;
// V22.9.162: 읽기 자체는 ② 의 분류 물음(kakaoCategoryMonthDataV229162)과 함께 쓴다 — 같은 세 읽기(예산 1·기록 1·환불은 플래그가 켜진 곳만)다.
// V22.9.163 ②·④(b): 저장 답의 읽기만 두 가지를 더 받는다(호출 수 그대로 — 같은 한 번의 읽기). since = 읽기 시작을 그 달 1일보다 앞당길 날(월요일 그날 첫
// 기록의 지난주 한 장 — 그 달 1일보다 늦으면 1일 그대로), withSourceKey = 기록의 출처·입력자 칸(카카오 기록의 채팅 키 — 단톡방의 혼자 쓰는 방 한 줄. Codex
// 처음 검토 P2-3: 입력자 칸은 카카오가 쓴 줄에서만 견주므로 출처 칸도 함께 읽는다 — 웹 가져오기 줄의 입력자 칸은 가져오기 표식이다). 환불 차감은
// 그 달만 읽는다(그 달 한 줄의 숫자 그대로 — 지난주 한 장은 환불 연결을 켠 곳에서는 붙이지 않는다). 분류 물음(아래 kakaoCategoryMonthDataV229162)은 그대로다.
async function kakaoMonthUsageReadV229162(env, householdId = "", month = "", { since = "", withSourceKey = false } = {}) {
  const end = nextMonthStart(month);
  const start = /^\d{4}-\d{2}-\d{2}$/.test(String(since)) && since < `${month}-01` ? String(since) : `${month}-01`;
  const params = new URLSearchParams();
  params.set("select", withSourceKey ? "id,type,amount,category,user_id,transaction_date,source,source_user_key" : "id,type,amount,category,user_id,transaction_date");
  params.set("household_id", `eq.${householdId}`);
  params.set("transaction_date", `gte.${start}`);
  params.append("transaction_date", `lt.${end}`);
  params.set("order", "transaction_date.desc,id.desc");
  params.set("limit", String(KAKAO_SAVE_FEEDBACK_ROW_CAP_V229123));
  const [budgets, rows, refund] = await Promise.all([
    fetchBudgets(env, householdId, month, { strict: true }),
    supabase(env, `/rest/v1/transactions?${params.toString()}`, { method: "GET" }),
    loadRefundDeductions(env, { householdId, start: `${month}-01`, end }),
  ]);
  return { budgets, rows, refund, start };
}
// V22.9.163: rows = 그 달 기록만(그 달 한 줄·분류 단추·혼자 쓰는 방 한 줄은 예전처럼 그 달 기록만 센다), allRows = 읽은 기록 전부(앞당긴 날부터 — 지난주 한 장),
// start = 읽은 첫날. 1,000행 상한은 읽은 기록 전부에 건다(닿으면 줄과 한 장 모두 빠진다 — 잘렸을 수 있다). Codex 처음 검토(월요일 1,000행 메모): 앞당겨 읽어
// 상한에 닿았어도 마지막 줄(거래 날짜 내림차순 — 위 order)이 그 달 1일 앞이면 그 달 기록은 모두 읽혔다. 그때는 그 달 자료를 그대로 돌려주고(그 달 한 줄·
// 분류 단추·혼자 쓰는 방 한 줄은 예전처럼 나간다) 지난주 한 장만 뺀다(allRows·start = 그 달 — 한 장은 지지난주 첫날까지 읽었을 때만 붙는다).
async function kakaoSaveFeedbackDataV229123(env, householdId = "", month = "", options = {}) {
  if (!householdId || !/^\d{4}-\d{2}$/.test(String(month))) return null;
  const { budgets, rows, refund, start } = await kakaoMonthUsageReadV229162(env, householdId, month, options);
  if (!Array.isArray(rows) || refund?.failed) return null;
  const monthStart = `${month}-01`;
  const monthRows = start < monthStart ? rows.filter((row) => String(row?.transaction_date || "") >= monthStart) : rows;
  if (rows.length >= KAKAO_SAVE_FEEDBACK_ROW_CAP_V229123) {
    if (!(start < monthStart) || !(String(rows[rows.length - 1]?.transaction_date || "") < monthStart)) return null;
    return { month: String(month), budgets, rows: monthRows, refundDeductions: safeArray(refund?.entries), allRows: monthRows, start: monthStart };
  }
  return { month: String(month), budgets, rows: monthRows, refundDeductions: safeArray(refund?.entries), allRows: rows, start };
}
// V22.9.162 ②: 분류 물음의 자료. 1,000행에 닿으면 숫자 대신 안내를 쓰게 ‘capped’ 로 따로 알린다. 기록·환불을 못 읽으면 ‘failed’(예산 읽기 실패는 던진다).
async function kakaoCategoryMonthDataV229162(env, householdId = "", month = "") {
  if (!householdId || !/^\d{4}-\d{2}$/.test(String(month))) return { status: "failed" };
  const { budgets, rows, refund } = await kakaoMonthUsageReadV229162(env, householdId, month);
  if (!Array.isArray(rows) || refund?.failed) return { status: "failed" };
  if (rows.length >= KAKAO_SAVE_FEEDBACK_ROW_CAP_V229123) return { status: "capped" };
  return { status: "ok", data: { month: String(month), budgets, rows, refundDeductions: safeArray(refund?.entries) } };
}

// 읽어 둔 자료와 방금 저장한 기록으로 한 줄을 만든다. 저장한 날짜가 읽은 달이 아니거나 자료가 없으면 빈 문자열.
function kakaoSaveFeedbackFromDataV229123(data = null, saved = {}) {
  const rows = kakaoSaveFeedbackRowsV229162(data, saved);
  if (!rows) return "";
  return kakaoSaveFeedbackTextV229123(rows, data.budgets, saved, { refundDeductions: data.refundDeductions });
}
// V22.9.162: 읽은 줄 + 방금 저장한 기록(읽은 줄에 없을 때만 — 한 번만 센다). 위 한 줄과 ③ 의 분류 단추(kakaoSaveCategoryTopV229162)가 같은 줄을 쓴다.
function kakaoSaveFeedbackRowsV229162(data = null, saved = {}) {
  if (!data || !saved?.id || String(saved.transaction_date || "").slice(0, 7) !== data.month) return null;
  const seen = data.rows.some((row) => String(row.id) === String(saved.id));
  return seen ? data.rows : [...data.rows, { id: saved.id, type: saved.type, amount: saved.amount, category: saved.category, user_id: saved.user_id, transaction_date: saved.transaction_date }];
}
// V22.9.162 ③: 기타지출로 저장한 답의 분류 단추 후보 — 이번 달 쓴 돈이 큰 지출 분류(기타지출·기타 뺌, 환불 차감 뒤 0원인 분류 뺌). 자료가 없으면 [].
function kakaoSaveCategoryTopV229162(data = null, saved = {}) {
  const rows = kakaoSaveFeedbackRowsV229162(data, saved);
  if (!rows) return [];
  return kakaoCategoryUsageV229162(rows, data.budgets, saved?.category, { refundDeductions: data.refundDeductions }).top.map((entry) => entry.category);
}

// V22.9.163 ④: 지난주 숫자. ‘지난주 요약’ 한 장(kakao/household-budget-commands.js kakaoDateSummaryParts)과 월요일 그날 첫 기록의 짧은 한 장
// (kakao/transaction-save.js)이 이 함수로 센다 — 두 곳의 숫자가 같다. rows = 그 주의 기록(지운 기록은 읽기에서 이미 빠짐), refundEntries = 환급 날짜가 그 주인
// 연결 환불 차감(요약과 같은 규칙 — 지출에서 빼되 0 아래로 내리지 않고, 분류에서도 뺀다). 분류는 금액이 큰 차례(같으면 이름 차례 — 두 읽기의 정렬이 달라도 같은 차례).
// Codex 처음 검토 P2-6: records = 그 주의 기록 수(수입 포함 — 비교 줄을 뺄지 볼 때 쓴다). P1-5: unassigned = 지출에서 뺀 차감 가운데 분류에서 빼지 못한 몫
// (원지출의 분류가 그 주에 없거나 분류 금액보다 큰 차감 — 분류 금액 합 - unassigned = expense).
function kakaoWeekSpendV229163(rows = [], refundEntries = []) {
  const expenses = safeArray(rows).filter((row) => row && row.type !== "income");
  const gross = expenses.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const entries = safeArray(refundEntries).filter(Boolean);
  const applied = refundDeductionApplied(gross, entries);
  const byCategory = Object.create(null);
  for (const row of expenses) { const name = row.category || "기타"; byCategory[name] = (byCategory[name] || 0) + Number(row.amount || 0); }
  let removed = 0;
  for (const entry of entries) {
    const name = entry.category || "기타";
    if (!byCategory[name]) continue;
    const before = byCategory[name];
    byCategory[name] = Math.max(0, before - Number(entry.amount));
    removed += before - byCategory[name];
  }
  const categories = Object.entries(byCategory).filter(([, value]) => !entries.length || value > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const unassigned = Math.max(0, Number(applied.applied || 0) - removed);
  return { expense: gross - applied.applied, count: expenses.length, records: safeArray(rows).filter(Boolean).length, categories, applied, unassigned };
}
// 지지난주 대비 한 줄. 지지난주 기록이 0건이면 줄이 없다(Codex 처음 검토 P2-6: 수입만 있어도 비교한다 — 지지난주 지출 0원). long = ‘지난주 요약’ 한 장(지지난주
// 금액을 괄호로 함께).
function kakaoWeekCompareLineV229163(current = {}, previous = {}, { long = false } = {}) {
  if (!Number(previous?.records)) return "";
  const diff = Number(current?.expense || 0) - Number(previous?.expense || 0);
  if (!diff) return "지지난주와 같아요";
  const line = `지지난주보다 ${numberWithCommas(Math.abs(diff))}원 ${diff > 0 ? "더" : "덜"} 썼어요`;
  return long ? `${line} (${numberWithCommas(previous.expense)}원)` : line;
}
// 날짜 글(YYYY-MM-DD)을 days 만큼 옮긴다(UTC 로 셈 — 실행 환경의 시간대와 상관없다). 날짜 꼴이 아니면 "".
function kakaoShiftYmdV229163(ymd = "", days = 0) {
  const m = String(ymd || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(days || 0))).toISOString().slice(0, 10);
}
// ‘M/D’ 꼴(앞 0 없음). [start, endExclusive) 기간은 ‘M/D~M/D’(끝날 = endExclusive 전날).
function kakaoWeekRangeTextV229163(start = "", endExclusive = "") {
  const md = (ymd) => { const m = String(ymd || "").match(/^\d{4}-(\d{2})-(\d{2})$/); return m ? `${Number(m[1])}/${Number(m[2])}` : ""; };
  const first = md(start), last = md(kakaoShiftYmdV229163(endExclusive, -1));
  return first && last ? `${first}~${last}` : "";
}

// V22.9.37: 이 묶음에서 새로 생긴 안내 코드. formatMessage 는 모르는 코드를 일반 안내로 닫으므로 예산·정기·설정 화면이
// 먼저 이 표를 본다. 수동 반영 결과("고정항목 N건 기록 …")는 숫자가 들어 있어 코드가 될 수 없으므로 형식을 확인한 뒤 그대로 보여 준다.
// 돌려주는 값은 formatMessage 와 같이 HTML 이스케이프가 끝난 문장이고, 모르는 코드는 빈 문자열이다.
// V22.9.182: 앞 달 예산 복사(my/groups-budget-bulk.js handleMyBudgetCopyV229182)의 결과는 달 이름으로 말한다(month = 보고 있는 달 — ‘지난달’ 이라 하면 12월에 1월 화면을 열었을 때
// 11월인지 12월인지 헷갈린다). 답 없이 끊긴 때(unknown)만 넣었는지 모르고, 나머지 오류는 넣지 않은 것이 분명하다.
// V22.9.183: 매달 같은 예산(my/monthly-budget-v229183.js handleMyMonthlyBudgetV229183)의 결과. next = 화면이 방금 읽은 다음에 넣는 달과 때({ month, when }) — 없으면(못 읽음·그사이 꺼짐) 때를 말하지 않는다.
// target = 켜거나 바꾸면서 바로 넣은 달(결과 주소의 put). 없거나 달 꼴이 아니면 ‘다음 달’ 이라 한다.
function budgetPlanMessage(code = "", { month = "", next = null, target = "" } = {}) {
  const text = String(code || "");
  if (/^고정항목 \d{1,6}건 기록(?: · \d{1,6}건은 지출자가 활성 참여자가 아니어서 건너뜀)?$/.test(text)) return escapeHtml(text);
  const shown = Number((validMonth(month) || currentMonthKst()).slice(5, 7)), monthName = `${shown}월`, previousName = `${shown === 1 ? 12 : shown - 1}월`;
  const nextFill = next ? ` ${Number(next.month.slice(5, 7))}월 예산이 비어 있으면 ${next.when}에 넣어요.` : "", targetName = validMonth(target) ? `${Number(target.slice(5, 7))}월` : "다음 달";
  switch (text) {
    case "budget_copied": return escapeHtml(`${previousName} 예산을 ${monthName}에 복사했어요. 금액은 ‘고치기’에서 바꿀 수 있어요.`);
    case "budget_copy_configured": return escapeHtml(`${monthName} 예산이 이미 있어 복사하지 않았어요. 금액은 ‘고치기’에서 바꿀 수 있어요.`);
    case "budget_copy_empty": return escapeHtml(`${previousName}에 복사할 예산이 없어요. ${monthName} 예산은 그대로예요.`);
    case "budget_copy_unknown": return escapeHtml(`복사했는지 확인하지 못했어요. 이 화면을 새로 열어 ${monthName} 예산이 들어갔는지 확인해 주세요.`);
    case "budget_copy_busy": return escapeHtml(`다른 예산 저장이 진행 중이라 이 요청은 복사하지 않았어요. 두 번 눌렀다면 첫 번째가 복사했을 수 있으니, 잠시 뒤 이 화면을 새로 열어 확인해 주세요.`);
    case "budget_copy_failed": return escapeHtml(`예산을 복사하지 못했어요. ${monthName}에 넣은 것은 없으니 잠시 뒤 다시 눌러 주세요.`);
    case "monthly_budget_on": return escapeHtml(`매달 같은 예산을 켰어요.${nextFill}`);
    case "monthly_budget_on_filled": return escapeHtml(`매달 같은 예산을 켰어요. 비어 있던 ${targetName} 예산에는 지금 넣었어요.`);
    case "monthly_budget_on_kept": return escapeHtml(`매달 같은 예산을 켰어요. ${targetName} 예산은 이미 있어 그대로 두었어요.${nextFill}`);
    case "monthly_budget_changed": return escapeHtml(`매달 같은 예산을 ${monthName} 예산으로 바꿨어요. 이미 들어 있는 달은 그대로예요.${nextFill}`);
    case "monthly_budget_changed_filled": return escapeHtml(`매달 같은 예산을 ${monthName} 예산으로 바꿨어요. 비어 있던 ${targetName} 예산에는 지금 넣었어요.`);
    case "monthly_budget_off": return escapeHtml("매달 같은 예산을 껐어요. 이미 들어 있는 예산은 그대로예요.");
    case "monthly_budget_filled": return escapeHtml(`${monthName} 예산에 매달 같은 예산을 넣었어요. 금액은 ‘고치기’에서 바꿀 수 있어요.`);
    case "monthly_budget_empty": return escapeHtml(`${monthName} 예산이 비어 있어 매달 같은 예산으로 쓸 수 없어요. 예산을 먼저 정해 주세요.`);
    case "monthly_budget_too_many": return escapeHtml("예산 줄이 100개를 넘어 매달 같은 예산으로 쓸 수 없어요. 쓰지 않는 줄을 지운 뒤 다시 눌러 주세요.");
    case "monthly_budget_busy": return escapeHtml("같은 가계부의 다른 저장이 진행 중이라 이 요청은 저장하지 않았어요. 두 번 눌렀다면 첫 번째가 저장했을 수 있으니, 잠시 뒤 이 화면을 새로 열어 확인해 주세요.");
    case "monthly_budget_unknown": return escapeHtml("저장했는지 확인하지 못했어요. 이 화면을 새로 열어 ‘매달 같은 예산’이 어떻게 되어 있는지 확인해 주세요.");
    case "monthly_budget_failed": return escapeHtml("저장하지 못했어요. ‘매달 같은 예산’은 그대로이니 잠시 뒤 다시 눌러 주세요.");
    case "monthly_budget_fill_configured": return escapeHtml(`${monthName} 예산이 이미 있어 넣지 않았어요. 금액은 ‘고치기’에서 바꿀 수 있어요.`);
    case "monthly_budget_fill_off": return escapeHtml(`매달 같은 예산이 꺼져 있어 넣지 않았어요. ${monthName} 예산은 그대로예요.`);
    case "monthly_budget_fill_unknown": return escapeHtml(`넣었는지 확인하지 못했어요. 이 화면을 새로 열어 ${monthName} 예산이 들어갔는지 확인해 주세요.`);
    case "monthly_budget_fill_failed": return escapeHtml(`예산을 넣지 못했어요. ${monthName}에 넣은 것은 없으니 잠시 뒤 다시 눌러 주세요.`);
    case "recurring_apply_incomplete": return escapeHtml("고정항목 반영을 끝내지 못했습니다. 일부 기록이 이미 반영되었으므로 거래내역과 반영 상태를 먼저 확인해 주세요.");
    case "budget_month_invalid": return escapeHtml("월 형식이 올바르지 않아 저장하지 않았습니다(예: 2026-07). 다른 달의 예산도 바꾸지 않았습니다.");
    // V22.9.171 C-1: 예산 저장 뒤 분류에 없던 줄 이름을 이 가계부의 분류로 넣은 결과(예산은 셋 모두 저장됨).
    case "budget_saved_categories_added": return escapeHtml("예산을 저장했습니다. 분류에 없던 이름은 이 가계부의 분류로 더했어요. 기록에 그 이름을 그대로 적으면 그 분류로 들어가 이 예산에 셉니다. 다른 낱말은 ‘분류·키워드’ 화면에서 키워드로 더할 수 있어요.");
    case "budget_saved_categories_full": return escapeHtml("예산을 저장했습니다. 분류는 30개까지라 분류에 없던 이름을 다 더하지 못했어요. ‘분류·키워드’ 화면에서 쓰지 않는 분류를 지운 뒤 계획을 다시 저장해 주세요.");
    case "budget_saved_categories_failed": return escapeHtml("예산을 저장했습니다. 다만 분류에 없던 이름을 분류로 더하지 못했어요. 잠시 뒤 계획을 한 번 더 저장하거나 ‘분류·키워드’ 화면에서 더해 주세요.");
    case "budget_saved_categories_unknown": return escapeHtml("예산을 저장했습니다. 분류에 없던 이름이 분류로 들어갔는지는 확인하지 못했어요. 다시 저장하기 전에 ‘분류·키워드’ 화면의 ‘내 분류’ 목록을 먼저 확인해 주세요.");
    case "budget_duplicate_category": return escapeHtml("같은 분류가 두 줄 이상 서로 다른 금액으로 들어 있어 저장하지 않았습니다. 한 줄만 남기고 다시 저장해 주세요. 기존 예산은 그대로입니다.");
    case "reserve_name_duplicate": return escapeHtml("같은 이름의 정기 항목이 이미 있어 저장하지 않았습니다. 기존 항목을 수정하거나 다른 이름을 써 주세요. 두 항목 모두 그대로 있습니다.");
    case "reserve_due_day_invalid": return escapeHtml("납부·입금일은 1~28 사이 숫자로 입력해 주세요. 저장하지 않았습니다.");
    case "reserve_due_month_invalid": return escapeHtml("납부·입금월은 1~12월 중에서 골라 주세요. 저장하지 않았습니다.");
    case "reserve_due_month_count": return escapeHtml("납부·입금월은 주기에 맞는 수만큼 서로 다른 달을 골라 주세요(연 1회 1개 · 반기 2개 · 분기 4개). 저장하지 않았습니다.");
    case "reserve_recurrence_invalid": return escapeHtml("반복주기는 매월·연 1회·반기·분기 중 하나여야 합니다. 저장하지 않았습니다.");
    // V22.9.164 W5: 일정 금액을 엄격하게 읽어(정기 항목 저장과 같은 읽기) 다른 돈 단위·소수점·숫자 사이 빈칸을 원으로 바꿔 저장하지 않는다.
    // V22.9.164 Codex 처음 검토 W-R8: ‘소수점은 받지 않아요’ 는 사실과 달랐다 — 1.5만원(15,000원)처럼 원으로 딱 떨어지는 단위 금액은 받고(V22.9.149 정기 화면 미리 보기와
    // 같은 서버 판독기 parseBudgetFormAmount), 100.5원처럼 원으로 딱 떨어지지 않는 금액만 받지 않는다. 읽기는 그대로, 글만 고친다.
    case "reserve_amount_invalid": return escapeHtml("일정 금액은 원 단위 숫자로 넣어 주세요(예: 850000 · 850,000원 · 85만원 · 1.5만원). 원으로 딱 떨어지지 않는 금액(100.5원)과 달러·유로 같은 다른 돈 단위는 받지 않아요. 저장하지 않았습니다.");
    case "recurring_changed_elsewhere": return escapeHtml("다른 곳에서 먼저 바뀌어 저장하지 않았어요. 바뀐 내용을 확인한 뒤 다시 저장해 주세요.");
    case "recurring_reload_required": return escapeHtml("예전에 연 화면에서 보낸 고치기라 저장하지 않았어요. ‘정기 수입·지출’ 화면을 새로 열어 다시 고쳐 주세요.");
    case "recurring_busy": return escapeHtml("같은 가계부의 다른 저장이 진행 중이라 이 요청은 저장하지 않았습니다. 두 번 누른 경우 첫 요청이 저장했을 수 있으니 목록을 먼저 확인해 주세요.");
    case "recurring_day_invalid": return escapeHtml("정기 항목의 날짜는 1~31일 중에서 골라 주세요. 그 달에 없는 날(예: 2월 30일)은 말일에 기록됩니다. 저장하지 않았습니다.");
    // V22.9.164 W5: 엄격한 금액 읽기가 거절한 금액(다른 돈 단위·소수점 등)도 이 코드다 — ‘원 단위 숫자’ 를 함께 말한다(예전 글: ‘0보다 큰 숫자로 … 음수는 받지 않으며’).
    case "recurring_amount_invalid": return escapeHtml("정기 항목 금액은 0보다 큰 원 단위 숫자로 입력해 주세요(예: 50000 · 5만원). 음수와 달러·유로 같은 다른 돈 단위는 받지 않으며 저장하지 않았습니다.");
    case "recurring_spender_ineligible": return escapeHtml("고정항목의 지출자는 이 가계부의 소유자·관리자·구성원 중에서 골라야 합니다. 조회 전용·승인 대기·차단·나간 참여자의 규칙은 반영되지 않아 저장하지 않았습니다.");
    default: return "";
  }
}
// @build:exports-start
export {
  BUDGET_CATEGORY_PARENT_ALIASES, budgetAlertText, budgetCategoryMatches, budgetCategoryScope,
  budgetCenterSummary, budgetFeedbackLine, budgetPlanFingerprint, budgetPlanMessage,
  budgetStageInfo, budgetStatusLabel, budgetSummary, fetchBudgets, fetchMobileHomeSettings,
  fetchObservationMonthRows, fetchRecurringMarkerRows, fetchRecurringRuleByIdStrict,
  fetchRecurringStrict, kakaoBudgetStatusParts, kakaoCategoryAskTextV229162,
  kakaoCategoryMonthDataV229162, kakaoCategoryUsageV229162, kakaoSaveCategoryTopV229162,
  kakaoSaveFeedbackDataV229123, kakaoSaveFeedbackFromDataV229123, kakaoSaveFeedbackRowsV229162,
  kakaoSaveFeedbackTextV229123, kakaoShiftYmdV229163, kakaoTransactionCategoryNamesV229162,
  kakaoWeekCompareLineV229163, kakaoWeekRangeTextV229163, kakaoWeekSpendV229163, optionalSupabase,
  recurringRuleRevMatchesV229159, recurringRuleRevV229159, recurringRuleSaveUnchangedV229159,
};
// @build:exports-end
