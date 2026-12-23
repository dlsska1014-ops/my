// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import {
  parseStrictSettingsArray, parseStrictSettingsObject, safeError, withHouseholdSettingsRmw,
} from "../runtime/leases.js";
import { randomEntityId } from "../auth/crypto-admin-session.js";
import { CATEGORY_KEYWORD_GUIDE, keywordGuideForCategory } from "../admin/category-guide-pages.js";
import { fetchHouseholdMembers, memberAliasSettingsKey } from "../data/households-members-rows.js";
import { getSettingValue, getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import {
  defaultExpenseBudgetNames, incomeBudgetCategory, incomeBudgetName, isIncomeBudgetCategory,
} from "../my/groups-budget-bulk.js";
import {
  monthlyBudgetKeysV229183, monthlyBudgetPlanTextV229183, parseMonthlyBudgetV229183,
} from "../my/monthly-budget-v229183.js";
import { BUDGET_CATEGORY_PARENT_ALIASES } from "../domain/budgets.js";
import { DEFAULT_CATEGORIES } from "../admin/dashboard-fragments.js";
import { mergedOptions } from "../kakao/reply-texts.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { KAKAO_EDIT_DEFAULT_CATEGORIES } from "../kakao/edit-state-machine.js";
import { kakaoEditCategoryTypeSetsV4 } from "../kakao/edit-flow-v4.js";
import { supabase } from "../data/supabase-client.js";
import { extractAmount, normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst, detectPaymentMethod } from "../nlu/date-payment.js";
import { CATEGORY_RULES, LEGACY_CATEGORY_SPLITS, cleanMemo } from "../nlu/category-rules.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

function categorySettingsKey(householdId = "") {
  return `custom_categories:${String(householdId || "default").trim() || "default"}`;
}

function categoryKeywordsSettingsKey(householdId = "") {
  return `category_keywords:${String(householdId || "default").trim() || "default"}`;
}

function categoryKeywordKey(type = "expense", name = "") {
  return `${type === "income" ? "income" : "expense"}::${normalizeText(name)}`;
}

function normalizeCategoryKeywords(value = "") {
  const raw = Array.isArray(value) ? value : String(value || "").split(/[,\n|/]+/);
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const kw = String(item || "").trim().slice(0, 40);
    const key = normalizeText(kw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(kw);
  }
  return out.slice(0, 30);
}

// V22.9.76 감사 D-9: 키워드 편집기의 수입 카드(급여·부수입)와 기본 분류 목록 끝의 수입 이름들은 수입 분류다.
// 예전 편집기는 이 카드를 지출로 그려 `expense::급여` 로 저장했고, 카카오는 그 키워드로 "지출/급여"를 만들었다.
// "용돈"은 편집기에 지출 카드(개인 자유 사용금)가 따로 있어 넣지 않는다. 안내 표가 다른 모듈에 있어 부를 때 만든다.
function incomeKeywordCardNames() {
  return new Set([
    ...CATEGORY_KEYWORD_GUIDE.filter((guide) => guide.type === "income").map((guide) => guide.category),
    "상여/보너스", "용돈수입", "환급", "이자배당", "부업/매출", "기타수입",
  ].map((name) => normalizeText(name)));
}

// 수입 분류 이름이 지출 키로 저장된 옛 카드를 수입 키로 옮겨 읽는다. 저장 경로는 이 결과를 통째로 다시 쓰므로
// 다음 저장 때 옛 키가 사라진다(빈 목록은 "사용자가 직접 비움"이라 그대로 옮긴다).
function canonicalCategoryKeywordMap(keywordMap = {}) {
  const incomeNames = incomeKeywordCardNames();
  const out = Object.create(null);
  const moved = [];
  for (const [key, value] of Object.entries(safeObject(keywordMap))) {
    const legacy = /^expense::(.+)$/.exec(key);
    if (legacy && incomeNames.has(normalizeText(legacy[1]))) moved.push([categoryKeywordKey("income", legacy[1]), value]);
    else out[key] = normalizeCategoryKeywords(value);
  }
  for (const [key, value] of moved) out[key] = normalizeCategoryKeywords([...(out[key] || []), ...normalizeCategoryKeywords(value)]);
  return out;
}

// 카드 하나가 어느 키(지출/수입)에 저장되는지. 이미 저장된 키가 있으면 그것을 따르고, 없으면 이름으로 정한다.
function keywordCardType(name = "", keywordMap = {}) {
  const map = safeObject(keywordMap);
  const key = normalizeText(name);
  const guide = CATEGORY_KEYWORD_GUIDE.find((item) => normalizeText(item.category) === key);
  const preferred = incomeKeywordCardNames().has(key) || guide?.type === "income" ? "income" : "expense";
  const other = preferred === "income" ? "expense" : "income";
  const stored = (type) => Object.prototype.hasOwnProperty.call(map, categoryKeywordKey(type, name));
  return stored(preferred) || !stored(other) ? preferred : other;
}

// V22.9.26: 읽고-고쳐-쓰는 경로는 strict 로 읽는다. 예전에는 설정 읽기가 503 으로 실패하면
// 빈 값으로 보고 한 건만 담아 저장해, 기존 키워드·적립계획·별칭 전체가 조용히 사라졌다.
async function fetchCategoryKeywordMap(env, householdId = "", options = {}) {
  const strict = options.strict === true;
  try {
    const key = categoryKeywordsSettingsKey(householdId);
    const value = strict ? await getSettingValueStrict(env, key) : await getSettingValue(env, key);
    const parsed = strict
      ? parseStrictSettingsObject(value, "category_keywords")
      : (typeof value === "string" ? JSON.parse(value || "{}") : value || {});
    return canonicalCategoryKeywordMap(parsed);
  } catch (err) {
    if (strict) throw err;
    return {};
  }
}

// V22.9.162(Codex 재검토 N2): 저장할 줄({ key, value })만 만드는 곳을 나눈다 — 키워드 기억이 두 줄을 한 요청으로 쓴다(아래). 저장 값은 예전과 같다.
function categoryKeywordMapRowV229162(householdId = "", keywordMap = {}) {
  const obj = Object.create(null);
  for (const [k, v] of Object.entries(safeObject(keywordMap))) {
    if (v === undefined || v === null) continue;
    // V22.9.34 감사 S4: 빈 목록은 "사용자가 직접 비움"으로 남긴다. 키를 지우면 편집기가 예시 키워드를
    // 다시 그리고, 다음 저장 때 그 예시가 되살아났다.
    obj[k] = normalizeCategoryKeywords(v);
  }
  return { obj, row: { key: categoryKeywordsSettingsKey(householdId), value: JSON.stringify(obj) } };
}
async function saveCategoryKeywordMap(env, householdId = "", keywordMap = {}) {
  const { obj, row } = categoryKeywordMapRowV229162(householdId, keywordMap);
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(row),
  });
  return obj;
}

async function setCategoryKeywords(env, householdId = "", type = "expense", name = "", keywords = []) {
  const hid = String(householdId || "").trim();
  const list = normalizeCategoryKeywords(keywords);
  return withHouseholdSettingsRmw(env, hid, async ({ assertFresh }) => {
    const map = await fetchCategoryKeywordMap(env, hid, { strict: true });
    const key = categoryKeywordKey(type, name);
    if (list.length) map[key] = list;
    else delete map[key];
    assertFresh();
    await saveCategoryKeywordMap(env, hid, map);
    return list;
  });
}

// V22.9.162 ③(카카오에서 고친 분류를 키워드로 기억): 지출 분류 하나에 낱말 하나를 더한다 — 웹 ‘분류·키워드’ 와 같은 저장(같은 가계부 잠금 안에서 strict 로 읽고
// 고쳐 통째로 쓰기, 쓰기 직전 assertFresh).
// Codex 처음 검토(P1): 분류기가 실제로 쓰는 목록은 키워드 표(category_keywords)와 사용자 분류 자체 키워드(분류 표가 없는 운영 모드의 custom_categories 목록 —
// attachCategoryKeywords 가 둘을 합친다)의 합이다. 예전에는 키워드 표만 보아, 취미 분류 자체 키워드 ‘모모네’ 를 외식으로 고친 뒤에도 웹 입력은 취미가 이겼고(같은
// 길이면 앞 카드), 자체 키워드 30개가 찬 분류에 더한 낱말은 합친 목록의 30개 상한에 잘려 쓰이지 않았다. 이제
//   · 그 낱말을 다른 지출 분류의 키워드 표 목록과 사용자 분류 자체 키워드에서 모두 뺀다(마지막 고침이 이긴다 — 남은 목록이 비면 ‘직접 비움’ 처럼 빈 목록으로
//     남긴다. 키를 지우면 편집기가 안내 예시를 다시 그리고 다음 저장에 그 예시가 들어간다 — saveCategoryKeywordMap 의 V22.9.34 S4),
//   · 30개 상한은 목표 분류의 합친 목록(자체 + 키워드 표)으로 본다 — 가득이면 아무것도 쓰지 않고 "full",
//   · 쓸 상태(같은 읽기·같은 잠금)로 분류기(classify — 부르는 쪽이 넘기는 저장 길의 분류기)를 그 낱말에 돌려 카카오 저장·웹 입력 두 목록 모두 목표 분류가 나올
//     때만 쓴다. 아니면(다른 분류 이름이 그 낱말과 같아 겨룸에서 지는 등) 아무것도 쓰지 않고 "shadowed" — 부르는 쪽은 ‘… 키워드로 기억했어요’ 줄을 붙이지 않는다.
// 이미 그 분류에 있고 다른 곳에 없으면 쓰지 않고 "remembered". 잠금을 못 잡았거나 읽기·쓰기가 실패하면 "failed" — 부르는 쪽은 분류 바꾸기만 하고 줄을 붙이지 않는다.
// DB 호출: 잠금 1·가계부 확인 1·분류 표 0~1(없는 표는 1시간 기억 — CATEGORY_TABLE_ABSENT_MEMORY_MS_V229166)·설정 읽기 1·쓰기 0~1·풀기 1 = 많아야 6.
// Codex 재검토(N2 P1): 자체 키워드(분류 목록)와 키워드 표 두 줄을 한 요청(여러 줄 upsert — 한 문장이라 둘 다 쓰이거나 둘 다 안 쓰인다)으로 쓴다. 예전에는 두 요청이라
// 둘째(키워드 표)가 실패하면 원래 분류의 자체 키워드에서는 빠지고 목표 분류에는 들어가지 않아 그 낱말이 어디에도 없게 됐다. 바뀐 줄이 하나면 예전처럼 한 줄이다.
// held(Codex 재검토 N4): 부르는 쪽이 이미 쥔 그 가계부 잠금({ assertFresh }) — 넘기면 다시 잡지 않는다(잡기·가계부 확인·풀기가 빠져 많아야 3).
const CATEGORY_KEYWORD_LIMIT_V229162 = 30;
function categoryKeywordClassifierRowsV229162(tableRows = null, settingsList = [], keywordMap = {}, householdId = "") {
  // 카카오 저장(transaction-save parseKakaoInputSettings)과 웹 입력(fetchCustomCategories includeKeywordCards)이 분류기에 넘기는 두 목록.
  const kakaoListed = [...attachCategoryKeywords(tableRows || [], keywordMap), ...defaultCategoryKeywordRows(keywordMap, householdId), ...attachCategoryKeywords(settingsList, keywordMap)];
  // V22.9.171: 분류 표가 없으면 웹도 카카오와 같은 차례다(fetchCustomCategories includeKeywordCards).
  const webListed = tableRows === null
    ? [...defaultCategoryKeywordRows(keywordMap, householdId), ...attachCategoryKeywords(settingsList, keywordMap)]
    : [...attachCategoryKeywords(tableRows, keywordMap), ...defaultCategoryKeywordRows(keywordMap, householdId)];
  return [
    [...kakaoListed, ...keywordCardClassificationRows(keywordMap, kakaoListed, householdId)],
    [...webListed, ...keywordCardClassificationRows(keywordMap, webListed, householdId)],
  ];
}
async function rememberCategoryKeywordV229162(env, householdId = "", word = "", category = "", { classify = null, held = null } = {}) {
  const hid = String(householdId || "").trim();
  const term = normalizeCategoryKeywords([String(word || "")])[0] || "";
  const name = String(category || "").trim();
  if (!hid || !term || !name) return { status: "skipped" };
  const targetKey = categoryKeywordKey("expense", name);
  const same = (kw) => normalizeText(kw).toLowerCase() === normalizeText(term).toLowerCase();
  const isExpense = (c) => (c?.type === "income" ? "income" : "expense") === "expense";
  const isTarget = (c) => isExpense(c) && normalizeText(c?.name || "") === normalizeText(name);
  const remember = async ({ assertFresh }) => {
      const keys = [categoryKeywordsSettingsKey(hid), categorySettingsKey(hid)];
      const [tableRows, settings] = await Promise.all([
        readOptionalCategoryTable(env, `/rest/v1/accountbook_categories?household_id=eq.${encodeURIComponent(hid)}&select=id,household_id,name,type,sort_order,created_at&order=sort_order.asc,created_at.asc&limit=300`),
        supabase(env, `/rest/v1/accountbook_settings?key=in.(${keys.map(encodeURIComponent).join(",")})&select=key,value`, { method: "GET" }),
      ]);
      if (!Array.isArray(settings) || settings.some((row) => !row || !keys.includes(row.key)) || new Set(settings.map((row) => row.key)).size !== settings.length) throw new Error("category_keyword_settings_unreadable");
      const values = new Map(settings.map((row) => [row.key, row.value]));
      const map = canonicalCategoryKeywordMap(parseStrictSettingsObject(values.get(keys[0]), "category_keywords"));
      const list = normalizeStoredCategoryList(parseStrictSettingsArray(values.get(keys[1]), "categories", { allowItemsObject: true }), hid);
      // V22.9.171(Codex 처음 검토 P1-5·P1-6): 지금 이 가계부에 없는 이름(웹에서 지운 사용자 분류·목록에 없던 이름)에는 새 키워드 카드를 만들지 않는다 — 같은 잠금 안에서
      // 방금 읽은 목록으로 본다. 예전에는 수정 창을 연 뒤 웹에서 지운 분류를 고르거나 ‘수정 01번 분류 <없는 이름>’ 을 보내면(기록을 고칠 수 있는 구성원도) 그 이름의 카드가
      // 생겨 다음 같은 말이 그 분류로 저장됐다. 기본 분류·지금 있는 사용자 지출 분류·이미 있는 카드는 예전처럼 기억한다. 기록의 분류는 이미 바뀐 그대로다(줄만 붙지 않는다).
      // Codex 재검토 P1-B: 기본 분류는 글자 그대로의 지출 이름만 본다 — 빈칸·대소문자를 뺀 견줌(아는 이름)은 ‘월 급’·‘외 식’ 을 ‘월급’·‘외식’ 으로 봐, 기록을 고칠 수 있는
      // 구성원이 ‘수정 01번 분류 월 급’ 으로 ‘expense::월 급’ 카드를 만들었고 다음 같은 말이 지출/월 급 이 됐다(수입 이름도 받았다).
      if (!Object.prototype.hasOwnProperty.call(map, targetKey) && !kakaoRememberDefaultExpenseNameV229171(name)
        && ![...(Array.isArray(tableRows) ? tableRows : []), ...list].some(isTarget)) return { status: "skipped" };
      const movedFrom = [];
      let mapChanged = false;
      for (const key of Object.keys(map)) {
        if (key === targetKey || !key.startsWith("expense::")) continue;
        const listed = normalizeCategoryKeywords(map[key] || []);
        const kept = listed.filter((kw) => !same(kw));
        if (kept.length !== listed.length) { map[key] = kept; mapChanged = true; movedFrom.push(key.slice("expense::".length)); }
      }
      let listChanged = false;
      const nextList = list.map((c) => {
        if (!isExpense(c) || isTarget(c) || !normalizeCategoryKeywords(c.keywords || "").some(same)) return c;
        listChanged = true;
        if (!movedFrom.includes(c.name)) movedFrom.push(c.name);
        return { ...c, keywords: normalizeCategoryKeywords(c.keywords || "").filter((kw) => !same(kw)) };
      });
      const mapped = normalizeCategoryKeywords(map[targetKey] || []);
      const own = nextList.filter(isTarget).flatMap((c) => normalizeCategoryKeywords(c.keywords || ""));
      const already = [...own, ...mapped].some(same);
      if (!already) {
        const merged = new Set([...own, ...mapped].map((kw) => normalizeText(kw).toLowerCase()));
        if (merged.size >= CATEGORY_KEYWORD_LIMIT_V229162) return { status: "full", word: term };
        map[targetKey] = [...mapped, term];
        mapChanged = true;
      }
      if (typeof classify === "function" && !categoryKeywordClassifierRowsV229162(tableRows, nextList, map, hid).every((rows) => classify(rows, term) === name)) return { status: "shadowed", word: term };
      const rows = [...(listChanged ? [settingsCategoriesRowV229162(hid, nextList).row] : []), ...(mapChanged ? [categoryKeywordMapRowV229162(hid, map).row] : [])];
      if (rows.length) {
        assertFresh();
        await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify(rows.length === 1 ? rows[0] : rows),
        });
      }
      return { status: "remembered", word: term, movedFrom };
  };
  try {
    return held ? await remember(held) : await withHouseholdSettingsRmw(env, hid, remember);
  } catch (err) {
    return { status: "failed", error: String(err?.message || err || "keyword_remember_failed").slice(0, 120) };
  }
}

function attachCategoryKeywords(categories = [], keywordMap = {}) {
  const map = canonicalCategoryKeywordMap(keywordMap);
  return safeArray(categories).map((c) => {
    const type = c.type === "income" ? "income" : "expense";
    const name = c.name || "";
    const own = normalizeCategoryKeywords(c.keywords || "");
    const mapped = normalizeCategoryKeywords(map[categoryKeywordKey(type, name)] || []);
    return { ...c, type, keywords: normalizeCategoryKeywords([...own, ...mapped]) };
  });
}

function keywordEditorCategories(keywordMap = {}, customCategories = []) {
  const guideNames = CATEGORY_KEYWORD_GUIDE.map((g) => g.category);
  const customNames = safeArray(customCategories).map((c) => c.name || c.category || "").filter(Boolean);
  const mappedNames = Object.keys(safeObject(keywordMap)).map((k) => String(k).replace(/^expense::/, "").replace(/^income::/, "")).filter(Boolean);
  // V22.9.171 C-2: 사용자 분류 카드는 늘 그린다 — 예전에는 48장에서 잘라, 안내·기본 카드(32장) 뒤의 사용자 분류가 17개째부터 빠졌다(그 분류의 키워드를 고칠 곳이 없었다).
  // 사용자 분류가 없는 가계부는 예전과 같은 목록·같은 48장이다.
  const base = mergedOptions([...guideNames, ...defaultExpenseBudgetNames(customCategories)], []);
  const withCustom = mergedOptions([...base, ...customNames], []);
  return mergedOptions([...withCustom, ...mappedNames], []).slice(0, Math.max(48, withCustom.length));
}

// V22.9.171(Codex 처음 검토 P1-4): 키워드 저장이 받는 카드 이름 — 지금 편집기가 그릴 수 있는 이름(안내 카드·기본 분류·지금 있는 사용자 분류·이미 있는 카드). 화면을 연 뒤
// 지운 사용자 분류의 카드는 받지 않는다 — 예전에는 그 빈 카드에 낱말을 넣고 저장하면 지운 분류의 키워드 카드가 새로 생겨 그 이름으로 자동 분류가 되살아났다.
function keywordEditorNameAllowedV229171(name = "", keywordMap = {}, categories = []) {
  const key = normalizeText(name);
  if (!key) return false;
  if (CATEGORY_KEYWORD_GUIDE.some((guide) => normalizeText(guide.category) === key)) return true;
  if (defaultExpenseBudgetNames(categories).some((item) => normalizeText(item) === key)) return true;
  if (userCategoryRowsV229171(categories).some((c) => normalizeText(c.name) === key)) return true;
  return Object.keys(safeObject(keywordMap)).some((k) => normalizeText(String(k).replace(/^(?:expense|income)::/, "")) === key);
}

// V22.9.34 감사 S4: 카드에 보이는 키워드와 저장 때 "원래 값"으로 비교하는 목록은 같은 규칙으로 만든다.
// 저장된 키가 있으면(빈 목록 포함) 그 값을, 없으면 안내 예시를 보여 준다. 저장된 키워드는 30개까지 모두 그린다.
// 예전에는 16개만 그려 편집 한 번에 17번째부터가 사라졌다.
function keywordEditorCardKeywords(name = "", keywordMap = {}, typeHint = "") {
  // V22.9.76 감사 D-9: 예전에는 지출 안내만 찾아 수입 카드(급여·부수입)도 지출 키로 그리고 저장했다.
  // V22.9.171(Codex 처음 검토 P1-8): 사용자 분류 카드는 그 분류의 구분을 따른다(typeHint) — 카드 키가 없으면(표 모드에서 키워드 쓰기만 실패) 이름으로 정해, 수입 분류가
  // 지출 카드로 그려지고 지출 키로 저장됐다.
  const type = typeHint === "income" || typeHint === "expense" ? typeHint : keywordCardType(name, keywordMap);
  const guide = keywordGuideForCategory(name, type);
  const key = categoryKeywordKey(type, name);
  const map = safeObject(keywordMap);
  const hasStored = Object.prototype.hasOwnProperty.call(map, key);
  const keywords = hasStored ? normalizeCategoryKeywords(map[key] || []) : normalizeCategoryKeywords(guide?.examples || []).slice(0, 16);
  return { type, key, keywords, hasStored };
}

function sameKeywordList(a = [], b = []) {
  const canon = (list) => normalizeCategoryKeywords(list).map((kw) => normalizeText(kw)).sort().join("\u0000");
  return canon(a) === canon(b);
}

function keywordEditorCard(name = "", keywordMap = {}, initiallyOpen = false, writable = true, typeHint = "") {
  const { type, keywords } = keywordEditorCardKeywords(name, keywordMap, typeHint);
  const kwDisabled = writable ? "" : " disabled";
  const chips = keywords.map((kw) => `<span class="kwChip" data-kw="${escapeHtml(kw)}">${escapeHtml(kw)}<button type="button" class="kwRemove" aria-label="${escapeHtml(kw)} 키워드 삭제"${kwDisabled}>×</button></span>`).join("");
  return `<details class="kwBox" data-type="${escapeHtml(type)}" data-name="${escapeHtml(name)}" data-orig="${escapeHtml(keywords.join(","))}" ${initiallyOpen ? "open" : ""}><summary class="kwHead"><span><b>${escapeHtml(name)}</b><small class="kwCount">${keywords.length}개</small></span><span class="kwToggle" aria-hidden="true">펼치기</span></summary><div class="kwBody"><div class="kwChips">${chips}<span class="kwHint">등록된 키워드가 없습니다.</span></div><div class="kwAddRow"${writable ? "" : ` hidden`}><input type="text" class="kwNewInput" maxlength="40" placeholder="새 키워드" aria-label="${escapeHtml(name)} 새 키워드"${kwDisabled}/><button type="button" class="kwAdd"${kwDisabled}>추가</button></div><input type="hidden" class="kwHidden" value="${escapeHtml(keywords.join(","))}"/></div></details>`;
}

function renderKeywordBulkEditor({ selected, month, keywordMap = {}, customCategories = [], compact = false, writable = true, returnTo = "", readFailed = false }) {
  // V22.9.34 감사 S4: 저장된 키워드를 못 읽었으면 예시 키워드로 채운 편집기를 그리지 않는다.
  // 그 화면에서 저장하면 모든 분류의 키워드가 예시로 바뀌었다.
  if (readFailed) return `<style>${keywordEditorCss()}</style><div class="kwLocked" role="alert"><b>키워드를 불러오지 못했습니다</b><br/>저장된 키워드는 그대로입니다. 잠시 뒤 새로고침하면 다시 편집할 수 있습니다.</div>`;
  const cats = keywordEditorCategories(keywordMap, customCategories);
  const hints = userCategoryTypeHintsV229171(customCategories);
  const cards = cats.map((name, index) => keywordEditorCard(name, keywordMap, index < 2, writable, hints.get(name) || "")).join("");
  // 키워드 저장은 소유자·관리자만 가능하다. 권한이 없는 사람에게 살아 있는 저장 버튼을 보여 주면
  // 눌러도 저장되지 않고 볼 수 없는 화면으로 튕겨 나가므로, 편집 수단을 처음부터 잠근다.
  const lockNotice = writable ? "" : `<div class="kwLocked"><b>보기 전용</b><br/>키워드 저장은 가계부 소유자·관리자만 할 수 있습니다. 현재 설정은 그대로 확인할 수 있습니다.</div>`;
  return `<style>${keywordEditorCss()}</style><form method="post" action="/my/category-keywords/bulk-save" id="keywordBulkForm" class="kwShell ${compact ? "compactKeywords" : ""}${writable ? "" : " kwReadOnly"}"><input type="hidden" name="household_id" value="${escapeHtml(selected?.id || "")}"/><input type="hidden" name="month" value="${escapeHtml(month || currentMonthKst())}"/>${returnTo ? `<input type="hidden" name="return_to" value="${escapeHtml(returnTo)}"/>` : ""}<div class="keywordToolbar"><div><b>카테고리별 키워드</b><p class="muted">${writable ? "카테고리를 펼쳐 키워드를 추가하거나 삭제하세요. 변경을 마치면 한 번만 저장하면 됩니다." : "우리집 자동분류에 쓰이는 키워드입니다."}</p></div>${writable ? `<button type="submit">변경사항 저장</button>` : ""}</div>${lockNotice}<div class="keywordFilter"><label for="keywordFilterInput">카테고리·키워드 찾기</label><input id="keywordFilterInput" type="search" placeholder="예: 식비, 커피, 교통" autocomplete="off"/></div><div class="kwEditorGrid">${cards}</div><p class="kwNoResult" hidden>검색 결과가 없습니다.</p></form><script>
(function(){
  function syncBox(box){
    const values = Array.from(box.querySelectorAll('.kwChip')).map(function(chip){ return chip.getAttribute('data-kw') || chip.firstChild.textContent || ''; }).map(function(v){ return v.trim(); }).filter(Boolean);
    const hidden = box.querySelector('.kwHidden');
    if (hidden) hidden.value = Array.from(new Set(values)).join(',');
    const hint = box.querySelector('.kwHint');
    if (hint) hint.style.display = values.length ? 'none' : 'inline-flex';
    const count = box.querySelector('.kwCount');
    if (count) count.textContent = values.length + '개';
  }
  function addKeyword(box, value){
    value = String(value || '').trim();
    if (!value) return;
    const exists = Array.from(box.querySelectorAll('.kwChip')).some(function(chip){ return (chip.getAttribute('data-kw') || '').trim() === value; });
    if (exists) return;
    const chip = document.createElement('span');
    chip.className = 'kwChip';
    chip.setAttribute('data-kw', value);
    chip.appendChild(document.createTextNode(value));
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kwRemove';
    btn.setAttribute('aria-label','삭제');
    btn.textContent = '×';
    chip.appendChild(btn);
    const hint = box.querySelector('.kwHint');
    box.querySelector('.kwChips').insertBefore(chip, hint);
    syncBox(box);
  }
  document.querySelectorAll('.kwBox').forEach(function(box){
    syncBox(box);
    box.addEventListener('click', function(e){
      if (e.target.classList.contains('kwRemove')) {
        e.target.closest('.kwChip').remove();
        syncBox(box);
      }
      if (e.target.classList.contains('kwAdd')) {
        const input = box.querySelector('.kwNewInput');
        const value = input ? input.value : '';
        addKeyword(box, value);
        if (input) { input.value = ''; input.focus(); }
      }
    });
    const input = box.querySelector('.kwNewInput');
    if (input) input.addEventListener('keydown', function(e){
      if (e.key !== 'Enter') return;
      e.preventDefault();
      addKeyword(box, input.value);
      input.value = '';
    });
  });
  const filter = document.getElementById('keywordFilterInput');
  if (filter) filter.addEventListener('input', function(){
    const q = String(filter.value || '').trim().toLowerCase();
    let visible = 0;
    document.querySelectorAll('.kwBox').forEach(function(box){
      const hay = ((box.getAttribute('data-name') || '') + ' ' + Array.from(box.querySelectorAll('.kwChip')).map(function(chip){ return chip.getAttribute('data-kw') || ''; }).join(' ')).toLowerCase();
      const show = !q || hay.indexOf(q) >= 0;
      box.hidden = !show;
      if (show) { visible += 1; if (q) box.open = true; }
    });
    const empty = document.querySelector('.kwNoResult');
    if (empty) empty.hidden = visible > 0;
  });
  const form = document.getElementById('keywordBulkForm');
  if (form) {
    form.addEventListener('submit', function(){
      form.querySelectorAll('input[name="kw_type"],input[name="kw_name"],input[name="kw_keywords"],input[name="kw_orig"]').forEach(function(x){ x.remove(); });
      form.querySelectorAll('.kwBox').forEach(function(box){
        syncBox(box);
        const type = box.getAttribute('data-type') || 'expense';
        const name = box.getAttribute('data-name') || '';
        const val = box.querySelector('.kwHidden')?.value || '';
        [['kw_type',type],['kw_name',name],['kw_keywords',val],['kw_orig',box.getAttribute('data-orig') || '']].forEach(function(pair){
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = pair[0];
          input.value = pair[1];
          form.appendChild(input);
        });
      });
    });
  }
})();
</script>`;
}

function keywordEditorCss() {
  return `.kwShell{display:block;width:100%}.kwAddRow[hidden]{display:none}.kwReadOnly .kwRemove{display:none!important}.kwLocked{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:14px;padding:12px;margin-bottom:12px;line-height:1.6}.keywordToolbar{display:flex;justify-content:space-between;gap:18px;align-items:flex-start;margin-bottom:16px}.keywordToolbar b{font-size:18px}.keywordToolbar p{margin:5px 0 0}.keywordToolbar>button{flex:0 0 auto}.keywordFilter{display:grid;grid-template-columns:auto minmax(220px,360px);gap:12px;align-items:center;padding:12px 14px;margin-bottom:12px;border:1px solid #e2e8f0;border-radius:14px;background:#f8fafc}.keywordFilter label{font-size:13px;font-weight:700;color:#344054}.keywordFilter input{min-height:42px}.kwEditorGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.kwBox{border:1px solid #e2e8f0;background:#fff;border-radius:14px;min-width:0;box-shadow:none;overflow:hidden}.kwBox[hidden]{display:none}.kwHead{display:flex;justify-content:space-between;gap:12px;align-items:center;min-height:56px;padding:0 14px;margin:0;background:#fff}.kwHead>span:first-child{display:flex;align-items:center;gap:8px;min-width:0}.kwHead b{font-size:14px}.kwCount{display:inline-flex;color:#667085;background:#f2f4f7;border-radius:999px;padding:3px 7px;font-size:11px;font-weight:600}.kwToggle{color:#667085;font-size:12px;font-weight:600}.kwBox[open] .kwToggle{font-size:0}.kwBox[open] .kwToggle:after{content:'접기';font-size:12px}.kwBody{border-top:1px solid #edf1f6;padding:12px 14px 14px}.kwChips{display:flex;flex-wrap:wrap;gap:7px;align-items:center;min-height:34px}.kwChip,.kwHint{display:inline-flex;align-items:center;gap:5px;border-radius:999px;background:#f8fafc;border:1px solid #dbe4ef;padding:6px 7px 6px 10px;font-size:12px;font-weight:500;line-height:1.2;color:#344054}.kwRemove{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:20px!important;height:20px!important;min-height:20px!important;border:0!important;border-radius:999px!important;background:transparent!important;color:#b42318!important;padding:0!important;font-size:14px!important;font-weight:700!important;line-height:1!important;cursor:pointer!important;box-shadow:none!important;transform:none!important}.kwRemove:hover{background:#fee4e2!important}.kwHint{color:#98a2b3;font-weight:400;border-style:dashed}.kwAddRow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;margin-top:11px}.kwNewInput{min-height:40px!important}.kwAdd{display:inline-flex!important;align-items:center!important;justify-content:center!important;min-width:64px!important;min-height:40px!important;height:40px!important;border:1px solid #c8d9ff!important;border-radius:10px!important;background:#eaf2ff!important;color:#1d4ed8!important;padding:0 13px!important;font-size:13px!important;font-weight:700!important;line-height:1!important;cursor:pointer!important;box-shadow:none!important;transform:none!important}.kwNoResult{text-align:center;color:#667085;padding:24px}.compactKeywords .kwEditorGrid{max-height:none;overflow:visible;padding-right:0}@media(max-width:760px){.keywordToolbar{display:block}.keywordToolbar>button{width:100%;margin-top:10px}.keywordFilter{grid-template-columns:1fr;gap:6px}.kwEditorGrid{grid-template-columns:1fr}.kwHead{min-height:54px}}`;
}

function defaultCategoryKeywordRows(keywordMap = {}, householdId = "") {
  const map = canonicalCategoryKeywordMap(keywordMap);
  const incomeNames = incomeKeywordCardNames();
  const rows = [];
  for (const name of DEFAULT_CATEGORIES) {
    // V22.9.76 감사 D-9: 기본 목록 끝의 수입 이름(급여 등)은 수입 행이다. 지출 행으로 두면 카카오가 "지출/급여"를 만든다.
    const type = incomeNames.has(normalizeText(name)) ? "income" : "expense";
    const keywords = normalizeCategoryKeywords(map[categoryKeywordKey(type, name)] || []);
    if (keywords.length) {
      rows.push({
        id: `default_keyword_${type}_${String(name).replace(/[^\w가-힣:-]/g, "_")}`,
        household_id: householdId || "",
        name,
        type,
        sort_order: 10,
        keywords,
        storage: "default_keyword",
      });
    }
  }
  return rows;
}

// V22.9.76 감사 D-9: 저장한 키워드 카드는 이름이 기본 분류 목록에 없어도 자동 분류에 쓴다. 예전에는 기본 목록 이름의
// 카드와 직접 만든 분류만 읽어, 편집기의 '통신'·'교육/육아'·'용돈'·'부수입' 카드는 저장해도 쓰이지 않았다(웹·카카오 모두
// 기타지출). 같은 이름·구분을 이미 맡은 행(직접 만든 분류·기본 분류 카드)이 있으면 더하지 않는다. 분류에만 쓰는 행이라
// 분류 목록을 보여 주는 화면에는 넣지 않는다(fetchCustomCategories 의 includeKeywordCards 와 카카오 입력 설정만 쓴다).
function keywordCardClassificationRows(keywordMap = {}, existingRows = [], householdId = "") {
  const covered = new Set(safeArray(existingRows).map((row) => categoryKeywordKey(row?.type, row?.name || "")));
  const rows = [];
  for (const [key, value] of Object.entries(canonicalCategoryKeywordMap(keywordMap))) {
    const card = /^(expense|income)::(.+)$/.exec(key);
    const keywords = normalizeCategoryKeywords(value);
    if (!card || !keywords.length || covered.has(key)) continue;
    covered.add(key);
    rows.push({
      id: `keyword_card_${card[1]}_${card[2].replace(/[^\w가-힣:-]/g, "_")}`,
      household_id: householdId || "",
      name: card[2],
      type: card[1],
      sort_order: 20,
      keywords,
      storage: "keyword_card",
    });
  }
  return rows;
}

function categoryKeywordDisplayRows(custom = [], keywordMap = {}, householdId = "") {
  const map = canonicalCategoryKeywordMap(keywordMap);
  const incomeNames = incomeKeywordCardNames();
  const customKeys = new Set(safeArray(custom).map((c) => categoryKeywordKey(c.type, c.name)));
  const defaultRows = DEFAULT_CATEGORIES.map((name) => {
    const type = incomeNames.has(normalizeText(name)) ? "income" : "expense";
    return {
      id: `default_${type}_${String(name).replace(/[^\w가-힣:-]/g, "_")}`,
      household_id: householdId || "",
      name,
      type,
      keywords: normalizeCategoryKeywords(map[categoryKeywordKey(type, name)] || []),
      storage: "default",
    };
  });
  const customRows = attachCategoryKeywords(custom, keywordMap).map((c) => ({ ...c, storage: c.storage || "custom" }));
  const defaultsWithoutCustomDuplicate = defaultRows.filter((r) => !customKeys.has(categoryKeywordKey(r.type, r.name)));
  return [...customRows, ...defaultsWithoutCustomDuplicate];
}

function normalizeStoredCategoryList(value, householdId = "") {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = raw ? JSON.parse(raw) : [];
    } catch (err) {
      raw = [];
    }
  }
  if (raw && !Array.isArray(raw) && Array.isArray(raw.items)) raw = raw.items;
  const arr = Array.isArray(raw) ? raw : [];
  return arr
    .map((c, i) => {
      const item = safeObject(c);
      const name = String(item.name || "").trim().slice(0, 80);
      if (!name) return null;
      const type = item.type === "income" ? "income" : "expense";
      const id = String(item.id || `settings_${i}_${name}`).replace(/[^\w가-힣:-]/g, "_").slice(0, 120);
      return {
        id: id.startsWith("settings_") ? id : `settings_${id}`,
        household_id: item.household_id || householdId || "",
        name,
        type,
        sort_order: Number(item.sort_order || 100),
        keywords: normalizeCategoryKeywords(item.keywords || ""),
        created_at: item.created_at || new Date(0).toISOString(),
        storage: "settings",
      };
    })
    .filter(Boolean);
}

async function fetchSettingsCategories(env, householdId = "", options = {}) {
  if (options.strict) {
    // V22.9.34 감사 S7: 분류 목록을 바꾸는 경로는 읽기 실패·깨진 값을 빈 목록으로 보지 않는다.
    const value = await getSettingValueStrict(env, categorySettingsKey(householdId));
    return normalizeStoredCategoryList(parseStrictSettingsArray(value, "categories", { allowItemsObject: true }), householdId);
  }
  try {
    const value = await getSettingValue(env, categorySettingsKey(householdId));
    return normalizeStoredCategoryList(value, householdId);
  } catch (err) {
    return [];
  }
}

function settingsCategoriesRowV229162(householdId = "", categories = []) {
  const cleaned = normalizeStoredCategoryList(categories, householdId).map((c, i) => ({
    id: c.id || `${randomEntityId("settings")}_${i}`,
    household_id: householdId || c.household_id || "",
    name: c.name,
    type: c.type === "income" ? "income" : "expense",
    sort_order: Number(c.sort_order || 100),
    keywords: normalizeCategoryKeywords(c.keywords || ""),
    created_at: c.created_at || new Date().toISOString(),
  }));
  return { cleaned, row: { key: categorySettingsKey(householdId), value: JSON.stringify(cleaned) } };
}
async function saveSettingsCategories(env, householdId = "", categories = []) {
  const { cleaned, row } = settingsCategoriesRowV229162(householdId, categories);
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(row),
  });
  return cleaned;
}

async function addSettingsCategory(env, householdId = "", name = "", type = "expense", keywords = []) {
  const cleanName = String(name || "").trim().slice(0, 80);
  if (!cleanName) return { ok: false, error: "분류명을 입력해주세요." };
  const cleanType = type === "income" ? "income" : "expense";
  // V22.9.34 감사 S7: 가계부 설정 잠금 안에서 엄격하게 읽고 바꾼다. 동시 추가 하나가 사라지거나
  // 읽기 실패로 기존 분류가 지워지지 않는다.
  return withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
    const current = await fetchSettingsCategories(env, householdId, { strict: true });
    if (current.some((c) => normalizeText(c.name) === normalizeText(cleanName) && c.type === cleanType)) {
      return { ok: true, duplicate: true, categories: current };
    }
    const item = {
      id: randomEntityId("settings"),
      household_id: householdId || "",
      name: cleanName,
      type: cleanType,
      sort_order: 100,
      keywords: normalizeCategoryKeywords(keywords),
      created_at: new Date().toISOString(),
    };
    assertFresh();
    const saved = await saveSettingsCategories(env, householdId, [...current, item]);
    return { ok: true, categories: saved };
  });
}

async function deleteSettingsCategory(env, householdId = "", id = "") {
  return withHouseholdSettingsRmw(env, householdId, async ({ assertFresh }) => {
    const current = await fetchSettingsCategories(env, householdId, { strict: true });
    const next = current.filter((c) => String(c.id) !== String(id));
    if (next.length === current.length) return { ok: true, deleted: false };
    assertFresh();
    await saveSettingsCategories(env, householdId, next);
    return { ok: true, deleted: true };
  });
}

// V22.9.77 N-15: 분류 표가 없는 운영 모드(404 PGRST205)만 '표 없음'으로 본다. 다른 실패는 엄격 조회에서 그대로 올린다.
function categoriesTableAbsent(err) {
  const message = String(err?.message || err || "");
  return /^Supabase 404:/.test(message) && /PGRST205/.test(message);
}

// V22.9.166 K2(전체 점검 2026-12-09): 분류 표가 없다는 답(404 PGRST205)을 기억하는 시간 — 10분 → 1시간.
// 분류 표가 없는 운영 모드(V22.9.36)에서는 인스턴스마다 이 기억이 끝날 때 분류 표를 한 번 더 물어 404 를 다시 받는다(그 요청의 DB 왕복 한 번 + DB 쪽 4xx 한 건).
// 표가 없는 동안에는 그 물음에 얻을 것이 없으므로 기억을 길게 둔다. 대신 표를 만든 뒤(마이그레이션) 이미 떠 있던 인스턴스가 알아채는 데 최대 1시간이 걸린다(그 전까지는
// 예전처럼 설정 줄의 분류를 쓴다 — 새로 뜬 인스턴스는 기억이 없어 바로 읽는다). 기억하는 것은 ‘표 없음’(404 PGRST205)뿐이다 — 다른 실패(장애·시한)는 기억하지 않고
// 다음 요청이 다시 읽는다. 표가 있는 모드에서는 이 기억이 생기지 않아 동작·DB 호출 수가 그대로다.
const CATEGORY_TABLE_ABSENT_MEMORY_MS_V229166 = 60 * 60 * 1000;

async function readOptionalCategoryTable(env, path) {
  if (Number(globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL || 0) > Date.now()) return null;
  try { return await supabase(env, path, { method: "GET", optionalTable: "accountbook_categories" }); }
  catch (err) {
    if (!categoriesTableAbsent(err)) throw err;
    globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL = Date.now() + CATEGORY_TABLE_ABSENT_MEMORY_MS_V229166;
    return null;
  }
}

async function fetchCustomCategories(env, householdId = "", options = {}) {
  // V22.9.16: 키워드 설정과 분류 표는 서로 필요 없는 조회다. 직렬로 두 번 기다리던 것을 함께 던진다.
  // V22.9.77 N-15: options.strict(백업)는 읽기 실패를 빈 목록으로 바꾸지 않는다. 설정 조회가 실패하면 기본 분류만 든 백업이
  // 정상 파일로 내려받아졌다(V22.9.34 S10: 못 읽은 자료가 있으면 파일을 만들지 않는다). 저장된 값은 화면과 같은 방식으로 읽는다.
  const strict = options.strict === true;
  // V22.9.171: options.readNote(물건)를 주면 너그러운 읽기가 실패를 빈 값으로 바꿀 때 note.failed = true 를 남긴다 — 화면이 같은 한 번 읽기로 ‘다 읽었는지’ 를 안다
  // (엄격하게 한 번 더 읽으면 표가 죽었을 때 실패가 두 번 세어지고 호출이 는다).
  const note = options.readNote && typeof options.readNote === "object" ? options.readNote : null;
  // V22.9.183: options.also = { keys: [...], values: null } 를 주면 같은 설정 읽기 한 번에 그 열쇠들도 읽어 values(Map)에 담는다(예산 화면의 매달 같은 예산 두 줄 — 호출 수 그대로).
  // 설정을 읽지 못하면 values 는 null 로 남는다(‘꺼짐’ 과 ‘모름’ 을 가른다).
  const also = options.also && Array.isArray(options.also.keys) ? options.also : null;
  const params = new URLSearchParams();
  params.set("select", "id,household_id,name,type,sort_order,created_at");
  if (householdId) params.set("household_id", `eq.${householdId}`);
  params.set("order", "sort_order.asc,created_at.asc");
  params.set("limit", "300");
  // Attach rejection handlers immediately. A missing optional table may reject before settings finish.
  // Read both fallback settings together so absence does not add a serial database round trip.
  const keys = [categoryKeywordsSettingsKey(householdId), categorySettingsKey(householdId)];
  const [rows, settings] = await Promise.all([
    readOptionalCategoryTable(env, `/rest/v1/accountbook_categories?${params.toString()}`).catch((err) => {
      if (strict && !categoriesTableAbsent(err)) throw err;
      if (note && !categoriesTableAbsent(err)) note.failed = true;
      return null;
    }),
    supabase(env, `/rest/v1/accountbook_settings?key=in.(${[...keys, ...(also ? also.keys : [])].map(encodeURIComponent).join(",")})&select=key,value`, { method: "GET" }).then((list) => {
      if (also && Array.isArray(list)) also.values = new Map(list.filter((row) => also.keys.includes(row?.key)).map((row) => [row.key, row.value]));
      return list;
    }).catch((err) => {
      if (strict) throw err;
      if (note) note.failed = true;
      return [];
    }),
  ]);
  const values = new Map(safeArray(settings).map((row) => [row.key, row.value]));
  let keywordMap = Object.create(null);
  try {
    const value = values.get(keys[0]);
    const parsed = typeof value === "string" ? JSON.parse(value || "{}") : value || {};
    keywordMap = canonicalCategoryKeywordMap(parsed);
  } catch {
    // V22.9.171(Codex 처음 검토 P2): 읽은 값을 풀지 못한 것도 ‘다 읽지 못함’ 이다 — 화면이 빈 목록을 정상으로 그리지 않게.
    if (note) note.failed = true;
  }
  // Codex 재검토 P2: listFailed = 분류 목록 줄만 풀지 못함(카카오 수정 창의 엄격 읽기가 쓴다 — 키워드 표만 깨진 것은 분류 이름 판정에 쓰지 않는다).
  if (note && rows === null && values.has(keys[1])) {
    try { parseStrictSettingsArray(values.get(keys[1]), "categories", { allowItemsObject: true }); } catch (_) { note.failed = true; note.listFailed = true; }
  }
  const categories = rows === null ? normalizeStoredCategoryList(values.get(keys[1]), householdId) : safeArray(rows);
  const attached = attachCategoryKeywords(categories, keywordMap);
  const defaults = defaultCategoryKeywordRows(keywordMap, householdId);
  const listed = [...attached, ...defaults];
  // V22.9.76 감사 D-9: 자동 분류(웹 빠른 입력·기록 저장)는 같은 조회로 읽은 키워드 카드 전체를 쓴다. 조회는 늘지 않는다.
  // V22.9.171(Codex 처음 검토 P1-3): 분류 표가 없는 운영 모드에서는 카카오 저장(transaction-save parseKakaoInputSettings)과 같은 차례(기본 분류 카드 → 설정 목록의 분류)로
  // 넘긴다 — 같은 길이의 키워드가 두 곳에 있으면 앞 줄이 이기는데, 예전에는 차례가 달라 같은 기록이 카카오는 외식, 웹은 사용자 분류가 됐다. 보여 주는 목록의 차례는 그대로다.
  if (!options.includeKeywordCards) return listed;
  const ordered = rows === null ? [...defaults, ...attached] : listed;
  return [...ordered, ...keywordCardClassificationRows(keywordMap, ordered, householdId)];
}

// V22.9.173(V171:F-27): 웹 기록 칸의 분류 제안 목록에 넣을 ‘내 분류’ 이름. 설정의 분류 목록 줄만 본다 — 분류 표를 쓰는 환경에서는 비어 예전 목록(기본 분류 + 그 화면 기록의 분류)
// 그대로다. 제안일 뿐이라 이것 때문에 DB 를 더 부르지 않는다: 홈은 설정 조회 한 번에 이 줄을 얹고, 날짜 시트·수정 화면은 아래처럼 이름표 줄을 읽던 조회에 얹는다.
function storedCategoryNamesV229173(value, householdId = "") {
  return normalizeStoredCategoryList(value, householdId).map((row) => row.name).filter(Boolean);
}

// 구성원 명단(fetchHouseholdMembers 와 같은 것)과 내 분류 이름. DB 호출 수는 명단만 읽을 때와 같다. 설정을 못 읽으면 예전처럼 이름표 없는 명단이고 분류 이름은 비어 있다.
async function fetchMembersWithCategoryNamesV229173(env, householdId = "") {
  const keys = [memberAliasSettingsKey(householdId), categorySettingsKey(householdId)];
  const values = supabase(env, `/rest/v1/accountbook_settings?key=in.(${keys.map(encodeURIComponent).join(",")})&select=key,value`, { method: "GET" })
    .catch(() => []).then((rows) => new Map(safeArray(rows).map((row) => [row.key, row.value])));
  const [members, settings] = await Promise.all([fetchHouseholdMembers(env, householdId, { aliasesPromise: values.then((map) => map.get(keys[0]) || {}) }), values]);
  return { members, categoryNames: storedCategoryNamesV229173(settings.get(keys[1]), householdId) };
}

// V22.9.171 C-1·C-2(2026-12-16 채널 1:1 문의 — 예산 화면 ‘지출 분류별 한도’ 에 적은 이름은 분류가 아니라 카톡·웹 기록이 그 줄에 들지 않았다. 사용자 결정(12-16)
// ‘분류를 사용자가 직접 추가하고 키워드를 관리할 수 있도록’): 사용자 분류 더하기·지우기와 예산 저장 뒤의 새 이름 넣기. 저장 자리는 예전 그대로다 — 분류 표가 있으면
// 표(관리자 ‘분류 추가’ 와 같은 줄), 없는 운영 모드면 설정 줄 custom_categories:<가계부>(fetchCustomCategories 가 읽는 줄). 키워드는 분류 항목 안이 아니라 키워드 표
// (category_keywords)의 ‘구분::이름’ 카드에 둔다 — 키워드 편집기(×/+)가 고치는 곳이다(항목 안 키워드는 편집기에서 지워도 남아 분류에 다시 쓰였다). 더할 때는 빈 목록
// 카드도 두어 수입 분류 카드가 지출 카드로 그려지고 지출 키로 저장되지 않게 한다(keywordCardType 은 저장된 키를 먼저 본다).
// 모두 그 가계부 설정 잠금(withHouseholdSettingsRmw — 키워드 저장·카카오 키워드 기억과 같은 잠금) 안에서 엄격하게 읽고, 쓰기 직전 assertFresh 를 본다.
const USER_CATEGORY_LIMIT_V229171 = 30;
const USER_CATEGORY_NAME_MAX_V229171 = 80;
let userCategoryKnownNamesV229171 = null; // 처음 쓸 때 만든다(다른 모듈의 표를 모은다)
// 이름 비교 열쇠 — 분류기가 이름을 맞히는 글(normalizeText — 기호·보이지 않는 글자를 뺌)에서 빈칸과 대소문자도 뺀다(Codex 처음 검토 P1-12·P2): ‘생활 용품’ 은 기본 분류
// ‘생활용품’ 과, ‘office’ 는 ‘Office’ 와 같은 이름이다(카카오 분류 고르기는 빈칸을 빼고 견주고, 분류기는 대소문자를 가리지 않아 두 분류 가운데 앞 것만 쓰였다).
function userCategoryNameKeyV229171(name = "") {
  return normalizeText(userCategoryCleanNameV229171(name)).toLowerCase().replace(/\s+/g, "");
}
// 아는 분류 이름 — 사용자 분류로 넣지 않는다: 기본 분류·분류 규칙 이름·카카오 기본 목록·카카오가 구분을 아는 이름(월급·상여/성과급·식비 등 — Codex 처음 검토 P2)·
// 키워드 안내 카드·옛 상위 분류(예산이 하위 분류를 함께 센다)·예산 별칭·기타 갈래.
function userCategoryKnownNameSetV229171() {
  if (!userCategoryKnownNamesV229171) {
    const kakaoTypes = kakaoEditCategoryTypeSetsV4();
    userCategoryKnownNamesV229171 = new Set([
      ...DEFAULT_CATEGORIES,
      ...CATEGORY_RULES.map((rule) => rule.name),
      ...KAKAO_EDIT_DEFAULT_CATEGORIES.expense, ...KAKAO_EDIT_DEFAULT_CATEGORIES.income,
      ...kakaoTypes.income, ...kakaoTypes.expense,
      ...CATEGORY_KEYWORD_GUIDE.map((guide) => guide.category),
      ...Object.keys(LEGACY_CATEGORY_SPLITS),
      ...Object.keys(BUDGET_CATEGORY_PARENT_ALIASES),
      "기타", "기타지출", "기타수입", "미분류", "분류없음", "없음",
    ].map((name) => userCategoryNameKeyV229171(String(name || ""))).filter(Boolean));
  }
  return userCategoryKnownNamesV229171;
}
function userCategoryNameKnownV229171(name = "") {
  return userCategoryKnownNameSetV229171().has(userCategoryNameKeyV229171(name));
}
// Codex 재검토 P1-E·P2: 수입 쪽만 아는 이름(급여·월급·상여/성과급·부수입 등 — 카톡이 수입으로 아는 이름·카톡 기본 수입 목록). 지출 쪽 열쇠 → 그 이름(아는 지출 이름의
// 글자 그대로 — 예산 줄 이름을 맞출 때 쓴다). 둘 다 처음 쓸 때 만든다.
let userCategoryKnownIncomeKeysV229171 = null;
let userCategoryKnownExpenseNamesV229171 = null;
function userCategoryIncomeOnlyNameV229171(name = "") {
  if (!userCategoryKnownIncomeKeysV229171) {
    const kakaoTypes = kakaoEditCategoryTypeSetsV4();
    userCategoryKnownIncomeKeysV229171 = new Set([...kakaoTypes.income, ...KAKAO_EDIT_DEFAULT_CATEGORIES.income].map((item) => userCategoryNameKeyV229171(String(item || ""))).filter(Boolean));
  }
  return userCategoryKnownIncomeKeysV229171.has(userCategoryNameKeyV229171(name));
}
function userCategoryKnownExpenseNameV229171(name = "") {
  if (!userCategoryKnownExpenseNamesV229171) {
    const kakaoTypes = kakaoEditCategoryTypeSetsV4();
    userCategoryKnownExpenseNamesV229171 = new Map();
    for (const item of [
      ...DEFAULT_CATEGORIES, ...CATEGORY_RULES.filter((rule) => rule.type !== "income").map((rule) => rule.name),
      ...KAKAO_EDIT_DEFAULT_CATEGORIES.expense, ...kakaoTypes.expense,
      ...CATEGORY_KEYWORD_GUIDE.map((guide) => guide.category),
      ...Object.keys(LEGACY_CATEGORY_SPLITS), ...Object.keys(BUDGET_CATEGORY_PARENT_ALIASES),
      "기타", "기타지출",
    ]) {
      const clean = String(item || "").trim();
      const key = userCategoryNameKeyV229171(clean);
      if (key && !userCategoryIncomeOnlyNameV229171(clean) && !userCategoryKnownExpenseNamesV229171.has(key)) userCategoryKnownExpenseNamesV229171.set(key, clean);
    }
  }
  return userCategoryKnownExpenseNamesV229171.get(userCategoryNameKeyV229171(name)) || "";
}
// Codex 재검토 P1-B: 카카오 키워드 기억이 카드를 새로 만들 수 있는 기본 지출 분류 — 글자 그대로 같은 이름만(빈칸·대소문자를 뺀 견줌 없음, 수입 쪽 이름 뺌).
function kakaoRememberDefaultExpenseNameV229171(name = "") {
  const value = String(name || "").trim();
  return !!value && userCategoryKnownExpenseNameV229171(value) === value;
}
// 적은 이름 정리: 폭 없는 글자는 빼고(normalizeText 와 같게 — Codex 처음 검토 P2: 빈칸으로 바꾸면 ‘안전​보건’ 한도 줄과 이름이 달라 예산이 0원이었다), 제어 글자는 빈칸으로, 빈칸은 하나로.
function userCategoryCleanNameV229171(value = "") {
  return String(value ?? "").replace(/[​-‍⁠﻿]/g, "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}
// 이름의 꼴만 본다(아는 분류인지는 따로 — userCategoryNameKnownV229171). "" = 괜찮음.
//  · category_name_amount(Codex 처음 검토 P1-11): 기록 해석이 금액으로 읽는 이름(‘출장비 2026’·‘오천원’) — 카카오 분류 고르기에서 그 이름을 보내면 새 기록(출장비 2,026원)이 됐다.
//    ‘4대보험’·‘10월 행사’·‘A4용지’ 처럼 금액으로 읽히지 않는 숫자는 괜찮다.
//  · category_name_payment(V22.9.171 자체 확인 S-2): 결제수단 말뿐인 이름(‘카드’·‘국민카드’·‘카카오페이’ — 메모 다듬기가 결제수단 말을 지우면 남는 글이 없다). 그 낱말은 결제수단
//    칸으로 읽히는 말이라 분류 이름이면 ‘점심 12000 카드’ 가 그 분류가 됐다. ‘카드 연회비’·‘카드값’ 은 괜찮다.
//  · category_name_invalid: 글자가 없음·__ 로 시작·집계 맵 열쇠로 못 쓰는 이름(constructor·prototype — 기록 저장의 isPrototypeKeyName 과 같은 목록, Codex 처음 검토 P2).
function userCategoryNameProblemV229171(name = "") {
  const clean = userCategoryCleanNameV229171(name);
  if (!clean) return "category_name_missing";
  if (clean.length > USER_CATEGORY_NAME_MAX_V229171) return "category_name_too_long";
  if (clean.startsWith("__") || !/\p{L}/u.test(clean) || !normalizeText(clean) || ["__proto__", "constructor", "prototype"].includes(clean)) return "category_name_invalid";
  if (extractAmount(clean)) return "category_name_amount";
  const payment = detectPaymentMethod(clean);
  if (payment && cleanMemo(clean, "", "expense", payment, "") === "기타지출") return "category_name_payment";
  return "";
}
// 화면·카카오가 받은 분류 목록(fetchCustomCategories)에서 사용자 분류만 — 기본 분류에 키워드만 단 줄·키워드 카드 줄은 뺀다.
function userCategoryRowsV229171(categories = []) {
  return safeArray(categories).filter((c) => c && String(c.name || "").trim() && !String(c.id || "").startsWith("default_keyword_")
    && !String(c.id || "").startsWith("keyword_card_") && !["default_keyword", "keyword_card", "default"].includes(String(c.storage || "")));
}
// 사용자 분류 이름 → 구분(편집기 카드·키워드 저장이 그 분류의 구분을 따른다 — Codex 처음 검토 P1-4·P1-8).
function userCategoryTypeHintsV229171(categories = []) {
  const hints = new Map();
  for (const c of userCategoryRowsV229171(categories)) if (!hints.has(c.name)) hints.set(c.name, c.type === "income" ? "income" : "expense");
  return hints;
}
// 예산 화면 안내(Codex 처음 검토 P2): 분류에 없는 이름의 지출 한도 줄을 ‘다음 저장 때 넣을 수 있는 이름’·‘이름 꼴 때문에 넣을 수 없는 이름’·‘수입 분류와 같은 이름’ 으로 나누고,
// 넣을 수 있는 이름이 남은 자리(30개)보다 많은지 본다. 사용자 분류를 읽지 못했으면 부르지 않는다(부르는 곳 — 읽기 실패는 말하지 않는다).
// Codex 재검토 P1-E·P2: 분류와 빈칸·대소문자만 다른 줄(‘office’ ↔ 분류 ‘Office’, ‘생활 용품’ ↔ ‘생활용품’ — 예산 셈은 글자로 견주어 기록이 들지 않는다)은 rename([줄 이름, 분류 이름]) —
// 다음 저장이 분류 이름으로 맞춘다(canonicalBudgetExpenseRowsV229171). 수입 쪽만 아는 이름(월급·상여/성과급 등)의 지출 줄도 수입 분류와 같은 이름으로 알린다(예전에는 아는 이름이라 말이 없었다).
function userCategoryBudgetNoteV229171(names = [], categories = []) {
  const own = userCategoryRowsV229171(categories);
  const keys = new Map();
  for (const c of own) {
    const key = userCategoryNameKeyV229171(c.name);
    if (key && !keys.has(key)) keys.set(key, { type: c.type === "income" ? "income" : "expense", name: String(c.name || "").trim() });
  }
  const exactOwn = new Set(own.filter((c) => c.type !== "income").map((c) => normalizeText(c.name)));
  const note = { addable: [], invalid: [], income: [], rename: [], full: false };
  const seen = new Set();
  for (const raw of safeArray(names)) {
    const name = String(raw || "").trim();
    const key = userCategoryNameKeyV229171(name);
    if (!name || !key || seen.has(normalizeText(name))) continue;
    seen.add(normalizeText(name));
    if (exactOwn.has(normalizeText(name))) continue;
    const owned = keys.get(key);
    if (owned?.type === "expense") { note.rename.push([name, owned.name]); continue; }
    if (owned?.type === "income") { note.income.push(name); continue; }
    const known = userCategoryKnownExpenseNameV229171(name);
    if (known) { if (normalizeText(known) !== normalizeText(name)) note.rename.push([name, known]); continue; }
    if (userCategoryIncomeOnlyNameV229171(name)) { note.income.push(name); continue; }
    if (userCategoryNameKnownV229171(name)) continue;
    if (userCategoryNameProblemV229171(name)) note.invalid.push(name);
    else note.addable.push(name);
  }
  note.full = note.addable.length > Math.max(0, USER_CATEGORY_LIMIT_V229171 - own.length);
  return note;
}
// 바꾸는 길의 읽기: 분류 표(있으면)와 설정 두 줄(키워드 표·분류 목록)을 함께 엄격하게 — 카카오 키워드 기억(rememberCategoryKeywordV229162)과 같은 읽기다.
// V22.9.183: monthlyBudget 이면 같은 읽기 한 번에 매달 같은 예산의 값(my/monthly-budget-v229183.js)도 읽어 monthlyPlan 으로 돌려준다(분류 지우기가 쓴다).
async function readUserCategoryStoreV229171(env, hid = "", { monthlyBudget = false } = {}) {
  const planKey = monthlyBudgetKeysV229183(hid).plan;
  const keys = [categoryKeywordsSettingsKey(hid), categorySettingsKey(hid), ...(monthlyBudget ? [planKey] : [])];
  const [tableRows, settings] = await Promise.all([
    readOptionalCategoryTable(env, `/rest/v1/accountbook_categories?household_id=eq.${encodeURIComponent(hid)}&select=id,household_id,name,type,sort_order,created_at&order=sort_order.asc,created_at.asc&limit=300`),
    supabase(env, `/rest/v1/accountbook_settings?key=in.(${keys.map(encodeURIComponent).join(",")})&select=key,value`, { method: "GET" }),
  ]);
  if (!Array.isArray(settings) || settings.some((row) => !row || !keys.includes(row.key)) || new Set(settings.map((row) => row.key)).size !== settings.length) throw new Error("user_category_settings_unreadable");
  if (tableRows !== null && !Array.isArray(tableRows)) throw new Error("user_category_table_unreadable");
  const values = new Map(settings.map((row) => [row.key, row.value]));
  const keywordMap = canonicalCategoryKeywordMap(parseStrictSettingsObject(values.get(keys[0]), "category_keywords"));
  const settingsList = normalizeStoredCategoryList(parseStrictSettingsArray(values.get(keys[1]), "categories", { allowItemsObject: true }), hid);
  const tableMode = Array.isArray(tableRows);
  const categories = (tableMode ? tableRows : settingsList).filter((c) => c && String(c.name || "").trim());
  return { tableMode, settingsList, keywordMap, categories, ...(monthlyBudget ? { monthlyPlan: parseMonthlyBudgetV229183(values.get(planKey)) } : {}) };
}
async function upsertUserCategorySettingsRowsV229171(env, rows = []) {
  if (!rows.length) return;
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows.length === 1 ? rows[0] : rows),
  });
}

// C-2 더하기. 돌려주는 status: category_added · category_added_moved(다른 분류에 있던 같은 키워드를 옮김) · category_added_keywords_failed(표 모드에서 분류만 들어감)
// · 이름 문제(category_name_missing/too_long/invalid/amount/payment) · category_exists_default · category_exists · category_limit
// · category_keywords_limit(키워드 30개·낱말 40자를 넘음 — Codex 처음 검토 P2: 예전에는 말없이 잘라 저장했다)
// · category_keyword_is_category(적은 키워드가 같은 구분의 다른 분류 이름 — 그 낱말을 적은 기록은 그 이름의 분류로 가므로 이 분류에 쓰이지 않는다, Codex 처음 검토 P1-3).
// 잠금·읽기·쓰기 실패는 던진다(부르는 곳이 글로 바꾼다).
// Codex 처음 검토 P1-7: 같은 이름·구분의 키워드 카드가 이미 있으면(카카오가 기억한 낱말 등) 그 키워드를 지우지 않고 적은 키워드를 더한다(합쳐 30개까지).
async function addUserCategoryV229171(env, householdId = "", { name = "", type = "expense", keywords = "" } = {}) {
  const hid = String(householdId || "").trim();
  const cleanName = userCategoryCleanNameV229171(name);
  const problem = userCategoryNameProblemV229171(cleanName);
  if (problem) return { status: problem };
  if (userCategoryNameKnownV229171(cleanName)) return { status: "category_exists_default" };
  const cleanType = type === "income" ? "income" : "expense";
  const pieces = String(keywords || "").split(/[,\n|/]+/).map((item) => item.trim()).filter(Boolean);
  if (pieces.some((item) => item.length > 40) || new Set(pieces.map((item) => normalizeText(item).toLowerCase()).filter(Boolean)).size > CATEGORY_KEYWORD_LIMIT_V229162) return { status: "category_keywords_limit" };
  // Codex 재검토 P2: 대소문자만 다른 낱말은 한 번만 넣는다 — 한도 검사는 대소문자를 가리지 않고 세는데 저장은 가려서, ‘K,k,…’ 를 적으면 30개 넘게 남은 끝 낱말이 말없이 잘렸다.
  const caseOnce = (list) => { const seen = new Set(); return list.filter((kw) => { const key = normalizeText(kw).toLowerCase(); if (!key || seen.has(key)) return false; seen.add(key); return true; }); };
  const words = normalizeCategoryKeywords(caseOnce(pieces));
  const nameKey = userCategoryNameKeyV229171(cleanName);
  return withHouseholdSettingsRmw(env, hid, async ({ assertFresh }) => {
    const store = await readUserCategoryStoreV229171(env, hid);
    if (store.categories.some((c) => userCategoryNameKeyV229171(c.name) === nameKey)) return { status: "category_exists", name: cleanName };
    if (store.categories.length >= USER_CATEGORY_LIMIT_V229171) return { status: "category_limit" };
    // Codex 재검토 P2: 같은 구분의 기본 분류 이름(지출 ‘외식’, 수입 ‘급여’ 등)도 키워드로 받지 않는다 — 기본 ‘외식’ 카드에 키워드가 있으면 새 ‘회식비’ 의 키워드 ‘외식’ 이 받아져,
    // ‘외식 15000’ 이 분류 표가 있으면 회식비·없으면 외식이 됐다.
    const clash = words.find((word) => store.categories.some((c) => (c.type === "income" ? "income" : "expense") === cleanType && userCategoryNameKeyV229171(c.name) === userCategoryNameKeyV229171(word))
      || (cleanType === "expense" ? !!userCategoryKnownExpenseNameV229171(word) : userCategoryIncomeOnlyNameV229171(word)));
    if (clash) return { status: "category_keyword_is_category", word: clash };
    // 같은 구분의 다른 카드·사용자 분류 자체 키워드에 있던 같은 낱말은 이 분류로 옮긴다(카카오 키워드 기억 V22.9.162 ③ 처럼 마지막에 정한 곳 — 같은 길이 낱말이 두 곳에
    // 있으면 분류기가 앞 카드를 골랐다). 남은 목록이 비면 빈 목록으로 남긴다(키를 지우면 편집기가 안내 예시를 다시 그린다 — saveCategoryKeywordMap 의 V22.9.34 S4).
    const same = (a, b) => normalizeText(a).toLowerCase() === normalizeText(b).toLowerCase();
    const map = { ...store.keywordMap };
    const targetKey = categoryKeywordKey(cleanType, cleanName);
    const before = normalizeCategoryKeywords(map[targetKey] || []);
    const mergedKeys = new Set([...before, ...words].map((kw) => normalizeText(kw).toLowerCase()).filter(Boolean));
    if (mergedKeys.size > CATEGORY_KEYWORD_LIMIT_V229162) return { status: "category_keywords_limit" };
    const movedFrom = [];
    for (const key of Object.keys(map)) {
      if (key === targetKey || !key.startsWith(`${cleanType}::`)) continue;
      const listed = normalizeCategoryKeywords(map[key] || []);
      const kept = listed.filter((kw) => !words.some((w) => same(kw, w)));
      if (kept.length !== listed.length) { map[key] = kept; movedFrom.push(key.slice(cleanType.length + 2)); }
    }
    let listChanged = false;
    const nextSettings = store.settingsList.map((c) => {
      if ((c.type === "income" ? "income" : "expense") !== cleanType) return c;
      const own = normalizeCategoryKeywords(c.keywords || "");
      const kept = own.filter((kw) => !words.some((w) => same(kw, w)));
      if (kept.length === own.length) return c;
      listChanged = true;
      if (!movedFrom.includes(c.name)) movedFrom.push(c.name);
      return { ...c, keywords: kept };
    });
    map[targetKey] = normalizeCategoryKeywords(caseOnce([...before, ...words]));
    assertFresh();
    if (store.tableMode) {
      await supabase(env, "/rest/v1/accountbook_categories", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ household_id: hid, name: cleanName, type: cleanType, sort_order: 100 }),
      });
      try {
        assertFresh();
        await upsertUserCategorySettingsRowsV229171(env, [...(listChanged ? [settingsCategoriesRowV229162(hid, nextSettings).row] : []), categoryKeywordMapRowV229162(hid, map).row]);
      } catch (err) {
        // Codex 재검토 P2: 키워드 쓰기가 갔는데 답만 못 받았으면(결과 모름) ‘키워드를 저장하지 못함’ 이 아니라 결과 모름이다(부르는 곳이 category_change_unknown 으로 바꾼다).
        if (isUncertainStorageWrite(err)) throw err;
        rememberOpsEvent({ kind: "user_category_keywords_pending", severity: "warn", path: "/my/categories/add", method: "POST", detail: safeError(err) });
        return { status: "category_added_keywords_failed", name: cleanName };
      }
    } else {
      const item = { id: randomEntityId("settings"), household_id: hid, name: cleanName, type: cleanType, sort_order: 100, keywords: [], created_at: new Date().toISOString() };
      // 분류 목록과 키워드 표 두 줄을 한 요청(여러 줄 upsert — 둘 다 쓰이거나 둘 다 안 쓰인다)으로 쓴다.
      await upsertUserCategorySettingsRowsV229171(env, [settingsCategoriesRowV229162(hid, [...nextSettings, item]).row, categoryKeywordMapRowV229162(hid, map).row]);
    }
    return { status: movedFrom.length ? "category_added_moved" : "category_added", name: cleanName, movedFrom };
  });
}

// C-2 지우기. 그 분류 항목과 키워드 카드(‘구분::이름’)를 지운다 — 지난 기록의 분류 글은 그대로다. 이번 달 이후 예산에 같은 이름 줄(지출 = 이름, 수입 = __income:이름)이
// 있으면 지우지 않는다(지우면 그 줄이 다시 분류 없는 줄이 되고, 다음 예산 저장이 C-1 로 다시 넣는다). 같은 이름은 예산 셈과 같은 견줌(normalizeText — Codex 처음 검토 P2:
// 예전에는 글자 그대로 찾아 ‘작업   소모품’ 한도 줄이 그 분류 기록을 세는데도 지웠다). status: category_deleted · category_delete_partial(표 모드에서 키워드 카드만 지움)
// · category_in_budget · category_gone · category_missing. 잠금·읽기·쓰기 실패는 던진다.
// V22.9.183: 매달 같은 예산(다음 달에 저절로 넣는 값)에 그 이름의 줄이 있으면 같은 한 번의 쓰기로 함께 뺀다 — 남겨 두면 지운 분류의 한도가 다음 달에 다시 들어온다. status 는
// category_deleted_monthly, 남는 줄이 없으면(꺼진 것과 같다) category_deleted_monthly_off, 표 모드에서 분류 줄을 못 지웠으면 category_delete_partial_monthly 이다. 풀 수 없는 값은 건드리지 않는다.
// Codex 처음 검토 P1-8: 표 모드는 키워드 카드를 먼저 지우고 분류 줄을 지운다 — 예전 차례(분류 줄 → 카드)는 둘째가 실패하면 지운 분류의 카드가 남아 그 이름으로 자동
// 분류가 계속됐고, 편집기 표시 상한 뒤로 밀려 고칠 곳도 없었다. 지금 차례에서 둘째가 실패하면 분류는 남고(목록에 보여 다시 지울 수 있다) 키워드만 비어 있다.
async function deleteUserCategoryV229171(env, householdId = "", { id = "" } = {}) {
  const hid = String(householdId || "").trim();
  const targetId = String(id || "").trim().slice(0, 160);
  if (!targetId) return { status: "category_missing" };
  return withHouseholdSettingsRmw(env, hid, async ({ assertFresh }) => {
    const store = await readUserCategoryStoreV229171(env, hid, { monthlyBudget: true });
    const target = store.categories.find((c) => String(c.id || "") === targetId);
    if (!target) return { status: "category_gone" };
    const type = target.type === "income" ? "income" : "expense";
    const name = String(target.name || "").trim();
    // Codex 재검토 P1-I·P2: 예산 줄은 구분(__income: 앞머리)을 먼저 가르고 이름만 분류 넣기와 같은 열쇠(빈칸·대소문자 뺌)로 견준다 — 예전에는 앞머리째 다듬어
    // ‘__income:특강’ 과 지출 이름 ‘income 특강’ 이 같아졌고, ‘Office’ 분류는 ‘office’ 한도 줄이 있어도 지워졌다. 읽은 줄이 한도(1,000)만큼이면 뒤의 줄을 보지 못했을 수 있어 지우지 않는다.
    const budgetKey = userCategoryNameKeyV229171(type === "income" ? incomeBudgetName(incomeBudgetCategory(name)) : name);
    const budgetRows = await supabase(env, `/rest/v1/accountbook_budgets?household_id=eq.${encodeURIComponent(hid)}&month=gte.${encodeURIComponent(currentMonthKst())}&amount=gt.0&select=month,category&order=month.asc&limit=1000`, { method: "GET" });
    if (!Array.isArray(budgetRows)) throw new Error("user_category_budget_unreadable");
    if (budgetRows.length >= 1000) return { status: "category_budget_unchecked", name };
    const sameName = (row) => {
      const raw = String(row?.category || "");
      if (raw === "__total" || isIncomeBudgetCategory(raw) !== (type === "income")) return false;
      return userCategoryNameKeyV229171(type === "income" ? incomeBudgetName(raw) : raw) === budgetKey;
    };
    const inBudget = budgetRows.find(sameName);
    if (inBudget) return { status: "category_in_budget", name, month: String(inBudget.month || "") };
    const monthlyRows = safeArray(store.monthlyPlan?.rows), monthlyKept = monthlyRows.filter((row) => !sameName(row));
    const monthlyRow = monthlyKept.length === monthlyRows.length ? [] : [{ key: monthlyBudgetKeysV229183(hid).plan, value: monthlyBudgetPlanTextV229183(store.monthlyPlan.from, monthlyKept) }];
    const deleted = !monthlyRow.length ? "category_deleted" : monthlyKept.length ? "category_deleted_monthly" : "category_deleted_monthly_off";
    const map = { ...store.keywordMap };
    const cardKey = categoryKeywordKey(type, name);
    const hadCard = Object.prototype.hasOwnProperty.call(map, cardKey);
    delete map[cardKey];
    assertFresh();
    if (store.tableMode) {
      await upsertUserCategorySettingsRowsV229171(env, [...(hadCard ? [categoryKeywordMapRowV229162(hid, map).row] : []), ...monthlyRow]);
      try {
        assertFresh();
        await supabase(env, `/rest/v1/accountbook_categories?id=eq.${encodeURIComponent(targetId)}&household_id=eq.${encodeURIComponent(hid)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
      } catch (err) {
        if ((!hadCard && !monthlyRow.length) || isUncertainStorageWrite(err)) throw err;
        rememberOpsEvent({ kind: "user_category_delete_pending", severity: "warn", path: "/my/categories/delete", method: "POST", detail: safeError(err) });
        return { status: monthlyRow.length ? "category_delete_partial_monthly" : "category_delete_partial", name };
      }
    } else {
      await upsertUserCategorySettingsRowsV229171(env, [settingsCategoriesRowV229162(hid, store.settingsList.filter((c) => String(c.id || "") !== targetId)).row, ...(hadCard ? [categoryKeywordMapRowV229162(hid, map).row] : []), ...monthlyRow]);
    }
    return { status: deleted, name };
  });
}

// C-1 예산 저장 뒤: 저장한 지출 줄 이름 가운데 아는 분류도 사용자 분류도 아닌 것(이름 꼴이 맞는 것만 — userCategoryNameProblemV229171)을 지출 사용자 분류로 넣는다(30개까지).
// 넣을 이름이 없으면 DB 를 부르지 않는다. Codex 처음 검토 P2(DB 호출): 먼저 잠금 없이 한 번 읽어(fetchCustomCategories — 설정 1·분류 표 0~1) 모두 이미 있는 분류면 잠금을
// 잡지 않는다 — 예전에는 이미 넣은 이름만 다시 저장해도 잠금·확인·읽기·풀기(4~5번)를 불렀고, 잠금이 바쁘면 넣을 것이 없는데도 ‘넣지 못함’ 을 알렸다.
// status: none · added · full(넣을 수 있는 만큼만 — 30개) · failed(잠금·읽기·쓰기 실패 — 예산은 이미 저장됨, 운영 이벤트를 남긴다). 던지지 않는다.
// Codex 재검토 P2: unknown = 분류 쓰기가 갔는데 답을 받지 못함(들어갔을 수 있다 — ‘넣지 못함’ 이라고 하지 않는다). glance = 저장 전 이름 맞추기
// (canonicalBudgetExpenseRowsV229171)가 이미 읽은 목록 — 있으면 다시 읽지 않는다.
async function registerBudgetNamesAsCategoriesV229171(env, householdId = "", names = [], { glance: presetGlance = null } = {}) {
  const hid = String(householdId || "").trim();
  const wanted = [];
  const wantedKeys = new Set();
  for (const raw of safeArray(names)) {
    const name = userCategoryCleanNameV229171(raw);
    const key = userCategoryNameKeyV229171(name);
    if (!name || !key || wantedKeys.has(key) || userCategoryNameProblemV229171(name) || userCategoryNameKnownV229171(name)) continue;
    wantedKeys.add(key);
    wanted.push(name);
  }
  if (!hid || !wanted.length) return { status: "none", added: [] };
  try {
    const glance = presetGlance && Array.isArray(presetGlance.categories) ? { failed: !!presetGlance.failed } : {};
    const seen = presetGlance && Array.isArray(presetGlance.categories) ? presetGlance.categories : await fetchCustomCategories(env, hid, { readNote: glance });
    const seenKeys = new Set(userCategoryRowsV229171(seen).map((c) => userCategoryNameKeyV229171(c.name)));
    if (!glance.failed && wanted.every((name) => seenKeys.has(userCategoryNameKeyV229171(name)))) return { status: "none", added: [] };
    return await withHouseholdSettingsRmw(env, hid, async ({ assertFresh }) => {
      const store = await readUserCategoryStoreV229171(env, hid);
      const existing = new Set(store.categories.map((c) => userCategoryNameKeyV229171(c.name)));
      const fresh = wanted.filter((name) => !existing.has(userCategoryNameKeyV229171(name)));
      if (!fresh.length) return { status: "none", added: [] };
      const adding = fresh.slice(0, Math.max(0, USER_CATEGORY_LIMIT_V229171 - store.categories.length));
      if (adding.length) {
        assertFresh();
        if (store.tableMode) {
          await supabase(env, "/rest/v1/accountbook_categories", {
            method: "POST",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify(adding.map((name) => ({ household_id: hid, name, type: "expense", sort_order: 100 }))),
          });
        } else {
          const now = new Date().toISOString();
          const items = adding.map((name) => ({ id: randomEntityId("settings"), household_id: hid, name, type: "expense", sort_order: 100, keywords: [], created_at: now }));
          await upsertUserCategorySettingsRowsV229171(env, [settingsCategoriesRowV229162(hid, [...store.settingsList, ...items]).row]);
        }
      }
      return { status: adding.length < fresh.length ? "full" : "added", added: adding };
    });
  } catch (err) {
    rememberOpsEvent({ kind: "budget_category_register_failed", severity: "warn", path: "/my/budget-bulk/save", method: "POST", detail: safeError(err) });
    return { status: isUncertainStorageWrite(err) ? "unknown" : "failed", added: [] };
  }
}

// Codex 재검토 P1-E: 예산 저장 전, 지출 줄 이름이 이 가계부의 지출 사용자 분류·아는 지출 분류와 빈칸·대소문자만 다르면 그 분류 이름으로 맞춘다 — 예산 셈(budgetSummary)은
// 글자(normalizeText)로 견주는데 분류 넣기는 빈칸·대소문자를 뺀 열쇠로 견줘, ‘Office’ 분류가 있는 가계부의 ‘office’ 한도와 기본 분류와 빈칸만 다른 ‘생활 용품’ 한도는
// 분류로 넣지도 기록을 세지도 않아 0원이었다(안내도 없었다). 글자 그대로 같은 사용자 분류가 있으면 그대로 둔다. 맞춘 뒤 같은 이름이 된 줄은 계획 검사와 같게 — 금액이 같으면
// 한 줄, 다르면 duplicate(저장하지 않는다 — budget_duplicate_category). 사용자 분류는 아는 이름과 글자 그대로 같지 않은 줄이 있을 때만 읽고(저장 뒤 분류 넣기가 그 목록을
// 다시 쓴다 — 넣을 이름이 있는 저장의 호출 수는 예전과 같다), 읽지 못하면 아는 이름만 맞춘다. 수입 줄·전체 예산 줄은 그대로다. 던지지 않는다.
async function canonicalBudgetExpenseRowsV229171(env, householdId = "", rows = []) {
  const hid = String(householdId || "").trim();
  let glance = null;
  const readOwn = async () => {
    if (!glance) {
      const note = {};
      const seen = await fetchCustomCategories(env, hid, { readNote: note }).catch(() => { note.failed = true; return []; });
      glance = { categories: safeArray(seen), failed: !!note.failed };
    }
    return userCategoryRowsV229171(glance.categories).filter((c) => (c.type === "income" ? "income" : "expense") === "expense");
  };
  // 같은 계획 안에서 빈칸·대소문자만 다른 새 이름(‘Office’·‘office’)도 앞 줄 이름으로 맞춘다 — 분류 넣기는 앞 줄 하나만 넣으므로 뒤 줄은 0원으로 남았다.
  const planNames = new Map();
  const named = [];
  for (const row of safeArray(rows)) {
    const category = String(row?.category || "");
    if (!category || category === "__total" || isIncomeBudgetCategory(category)) { named.push(row); continue; }
    const exact = normalizeText(category);
    const key = userCategoryNameKeyV229171(category);
    const known = userCategoryKnownExpenseNameV229171(category);
    if (known && normalizeText(known) === exact) { named.push(row); continue; }
    let canonical = "";
    if (hid) {
      const own = await readOwn();
      if (own.some((c) => normalizeText(c.name) === exact)) { named.push(row); continue; }
      canonical = String(own.find((c) => userCategoryNameKeyV229171(c.name) === key)?.name || "");
    }
    if (!canonical) canonical = known;
    if (!canonical && key) {
      if (planNames.has(key)) canonical = planNames.get(key);
      else planNames.set(key, category);
    }
    named.push(canonical && normalizeText(canonical) !== exact ? { ...row, category: canonical } : row);
  }
  const seenNames = new Map();
  const out = [];
  let duplicate = false;
  for (const row of named) {
    const category = String(row?.category || "");
    if (!category || category === "__total" || isIncomeBudgetCategory(category)) { out.push(row); continue; }
    const key = normalizeText(category);
    const prior = seenNames.get(key);
    if (!prior) { seenNames.set(key, row); out.push(row); continue; }
    if (Number(prior.amount) !== Number(row.amount)) duplicate = true;
  }
  return { rows: out, duplicate, glance };
}

// C-2 화면: 분류·키워드 화면(/keyword-guide)의 ‘내 분류’ 칸. 스크립트 없음 — 지우기는 접힌 칸을 열고 한 번 더 누른다(실수로 한 번에 지우지 않게).
function renderUserCategoryPanelV229171({ selected = null, month = "", customCategories = [], writable = false, readFailed = false } = {}) {
  const hid = String(selected?.id || "");
  const hidden = `<input type="hidden" name="household_id" value="${escapeHtml(hid)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/>`;
  const head = `<h2 id="ucTitle">내 분류</h2><p class="ucLead">기본 분류에 없는 이름(예: 캠핑)을 이 가계부의 분류로 더해요. 더한 분류는 카톡 ‘수정 01번 분류 …’·웹 기록·예산에서 고를 수 있어요. 기록에 분류 이름을 그대로 적거나(예: ‘캠핑 12000’), 아래 키워드 카드에 넣은 낱말을 적으면 이 분류로 들어가요.</p>`;
  const wrap = (inner) => `<style>${userCategoryPanelCssV229171()}</style><section class="card ucPanel" id="myCategories" aria-labelledby="ucTitle">${head}${inner}</section>`;
  if (readFailed) return wrap(`<div class="kwLocked" role="alert"><b>내 분류를 불러오지 못했습니다</b><br/>저장된 분류는 그대로입니다. 잠시 뒤 새로고침하면 다시 더하거나 지울 수 있습니다.</div>`);
  const own = userCategoryRowsV229171(customCategories);
  const items = own.map((c) => {
    const type = c.type === "income" ? "수입" : "지출";
    const count = normalizeCategoryKeywords(c.keywords || "").length;
    const del = writable ? `<details class="ucDel"><summary>지우기</summary><form method="post" action="/my/categories/delete">${hidden}<input type="hidden" name="category_id" value="${escapeHtml(String(c.id || ""))}"/><p>‘${escapeHtml(c.name)}’ 분류와 그 키워드를 지워요. 지난 기록의 분류 이름은 그대로 남아요.</p><button type="submit">이 분류 지우기</button></form></details>` : "";
    return `<li class="ucItem"><span class="ucName"><b>${escapeHtml(c.name)}</b><small>${type} · 키워드 ${numberWithCommas(count)}개</small></span>${del}</li>`;
  }).join("");
  const list = own.length ? `<ul class="ucList">${items}</ul>` : `<p class="ucEmpty">아직 직접 더한 분류가 없어요.</p>`;
  let form;
  if (!writable) form = `<p class="ucNote">분류 더하기·지우기는 가계부 소유자·관리자만 할 수 있어요.</p>`;
  else if (own.length >= USER_CATEGORY_LIMIT_V229171) form = `<p class="ucNote">분류는 ${USER_CATEGORY_LIMIT_V229171}개까지 더할 수 있어요. 쓰지 않는 분류를 지운 뒤 더해 주세요.</p>`;
  else form = `<form class="ucAdd" method="post" action="/my/categories/add">${hidden}`
    + `<label class="ucField"><span>분류 이름</span><input name="name" maxlength="80" required autocomplete="off" placeholder="예: 캠핑"/></label>`
    + `<fieldset class="ucType"><legend>구분</legend><label><input type="radio" name="type" value="expense" checked/> 지출</label><label><input type="radio" name="type" value="income"/> 수입</label></fieldset>`
    + `<label class="ucField"><span>키워드 <small>쉼표로 나눠요 · 비워 둬도 돼요</small></span><input name="keywords" maxlength="600" autocomplete="off" placeholder="예: 텐트, 장작"/></label>`
    + `<button type="submit">분류 더하기</button></form>`;
  return wrap(`${list}${form}`);
}
function userCategoryPanelCssV229171() {
  return `.ucPanel h2{margin:0 0 6px}.ucLead{margin:0 0 12px;color:#475467;line-height:1.6}.ucList{list-style:none;margin:0 0 14px;padding:0;display:grid;gap:8px}.ucItem{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:8px;border:1px solid #e4e7ec;border-radius:12px;padding:10px 12px;background:#fff}.ucName{display:flex;flex-direction:column;gap:2px;min-width:0}.ucName b{overflow-wrap:anywhere}.kwHead b{overflow-wrap:anywhere;min-width:0}.ucName small{color:#667085}.ucDel summary{cursor:pointer;color:#b42318;font-weight:600;list-style:none}.ucDel summary::-webkit-details-marker{display:none}.ucDel form{margin-top:8px;max-width:320px}.ucDel p{margin:0 0 8px;color:#475467;font-size:14px;line-height:1.5;overflow-wrap:anywhere}.ucDel button{border:0;border-radius:10px;background:#b42318;color:#fff;font-weight:700;padding:9px 12px;cursor:pointer}.ucEmpty,.ucNote{color:#667085;margin:0 0 12px}.ucAdd{display:grid;gap:10px;max-width:560px}.ucField{display:grid;gap:4px;font-weight:600}.ucField small{font-weight:400;color:#667085}.ucField input{width:100%;min-height:44px;border:1px solid #d0d5dd;border-radius:10px;padding:10px 12px;font:inherit}.ucType{border:0;margin:0;padding:0;display:flex;gap:16px;align-items:center}.ucType legend{font-weight:600;float:left;margin-right:12px}.ucType label{display:flex;gap:6px;align-items:center;min-height:44px}.ucAdd button[type=submit]{justify-self:start;min-height:44px;border:0;border-radius:10px;background:#101828;color:#fff;font-weight:700;padding:10px 16px;cursor:pointer}`;
}
// @build:exports-start
export {
  addSettingsCategory, addUserCategoryV229171, attachCategoryKeywords,
  canonicalBudgetExpenseRowsV229171, categoryKeywordDisplayRows, categoryKeywordsSettingsKey,
  categorySettingsKey, defaultCategoryKeywordRows, deleteSettingsCategory,
  deleteUserCategoryV229171, fetchCategoryKeywordMap, fetchCustomCategories,
  fetchMembersWithCategoryNamesV229173, keywordCardClassificationRows, keywordEditorCardKeywords,
  keywordEditorCss, keywordEditorNameAllowedV229171, normalizeCategoryKeywords,
  normalizeStoredCategoryList, readOptionalCategoryTable, readUserCategoryStoreV229171,
  registerBudgetNamesAsCategoriesV229171, rememberCategoryKeywordV229162, renderKeywordBulkEditor,
  renderUserCategoryPanelV229171, sameKeywordList, saveCategoryKeywordMap, setCategoryKeywords,
  storedCategoryNamesV229173, upsertUserCategorySettingsRowsV229171, userCategoryBudgetNoteV229171,
  userCategoryNameKnownV229171, userCategoryRowsV229171, userCategoryTypeHintsV229171,
};
// @build:exports-end
