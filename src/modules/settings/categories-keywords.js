// @build:imports-start
import {
  parseStrictSettingsArray, parseStrictSettingsObject, withHouseholdSettingsRmw,
} from "../runtime/leases.js";
import { randomEntityId } from "../auth/crypto-admin-session.js";
import { CATEGORY_KEYWORD_GUIDE, keywordGuideForCategory } from "../admin/category-guide-pages.js";
import { getSettingValue, getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import { defaultExpenseBudgetNames } from "../my/groups-budget-bulk.js";
import { DEFAULT_CATEGORIES } from "../admin/dashboard-fragments.js";
import { mergedOptions } from "../kakao/reply-texts.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst } from "../nlu/date-payment.js";
import { escapeHtml } from "../domain/transactions-core.js";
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
  const webListed = [...attachCategoryKeywords(tableRows === null ? settingsList : tableRows, keywordMap), ...defaultCategoryKeywordRows(keywordMap, householdId)];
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
  return mergedOptions([...guideNames, ...defaultExpenseBudgetNames(customCategories), ...customNames, ...mappedNames], []).slice(0, 48);
}

// V22.9.34 감사 S4: 카드에 보이는 키워드와 저장 때 "원래 값"으로 비교하는 목록은 같은 규칙으로 만든다.
// 저장된 키가 있으면(빈 목록 포함) 그 값을, 없으면 안내 예시를 보여 준다. 저장된 키워드는 30개까지 모두 그린다.
// 예전에는 16개만 그려 편집 한 번에 17번째부터가 사라졌다.
function keywordEditorCardKeywords(name = "", keywordMap = {}) {
  // V22.9.76 감사 D-9: 예전에는 지출 안내만 찾아 수입 카드(급여·부수입)도 지출 키로 그리고 저장했다.
  const type = keywordCardType(name, keywordMap);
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

function keywordEditorCard(name = "", keywordMap = {}, initiallyOpen = false, writable = true) {
  const { type, keywords } = keywordEditorCardKeywords(name, keywordMap);
  const kwDisabled = writable ? "" : " disabled";
  const chips = keywords.map((kw) => `<span class="kwChip" data-kw="${escapeHtml(kw)}">${escapeHtml(kw)}<button type="button" class="kwRemove" aria-label="${escapeHtml(kw)} 키워드 삭제"${kwDisabled}>×</button></span>`).join("");
  return `<details class="kwBox" data-type="${escapeHtml(type)}" data-name="${escapeHtml(name)}" data-orig="${escapeHtml(keywords.join(","))}" ${initiallyOpen ? "open" : ""}><summary class="kwHead"><span><b>${escapeHtml(name)}</b><small class="kwCount">${keywords.length}개</small></span><span class="kwToggle" aria-hidden="true">펼치기</span></summary><div class="kwBody"><div class="kwChips">${chips}<span class="kwHint">등록된 키워드가 없습니다.</span></div><div class="kwAddRow"${writable ? "" : ` hidden`}><input type="text" class="kwNewInput" maxlength="40" placeholder="새 키워드" aria-label="${escapeHtml(name)} 새 키워드"${kwDisabled}/><button type="button" class="kwAdd"${kwDisabled}>추가</button></div><input type="hidden" class="kwHidden" value="${escapeHtml(keywords.join(","))}"/></div></details>`;
}

function renderKeywordBulkEditor({ selected, month, keywordMap = {}, customCategories = [], compact = false, writable = true, returnTo = "", readFailed = false }) {
  // V22.9.34 감사 S4: 저장된 키워드를 못 읽었으면 예시 키워드로 채운 편집기를 그리지 않는다.
  // 그 화면에서 저장하면 모든 분류의 키워드가 예시로 바뀌었다.
  if (readFailed) return `<style>${keywordEditorCss()}</style><div class="kwLocked" role="alert"><b>키워드를 불러오지 못했습니다</b><br/>저장된 키워드는 그대로입니다. 잠시 뒤 새로고침하면 다시 편집할 수 있습니다.</div>`;
  const cats = keywordEditorCategories(keywordMap, customCategories);
  const cards = cats.map((name, index) => keywordEditorCard(name, keywordMap, index < 2, writable)).join("");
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
      return null;
    }),
    supabase(env, `/rest/v1/accountbook_settings?key=in.(${keys.map(encodeURIComponent).join(",")})&select=key,value`, { method: "GET" }).catch((err) => {
      if (strict) throw err;
      return [];
    }),
  ]);
  const values = new Map(safeArray(settings).map((row) => [row.key, row.value]));
  let keywordMap = Object.create(null);
  try {
    const value = values.get(keys[0]);
    const parsed = typeof value === "string" ? JSON.parse(value || "{}") : value || {};
    keywordMap = canonicalCategoryKeywordMap(parsed);
  } catch {}
  const categories = rows === null ? normalizeStoredCategoryList(values.get(keys[1]), householdId) : safeArray(rows);
  const listed = [...attachCategoryKeywords(categories, keywordMap), ...defaultCategoryKeywordRows(keywordMap, householdId)];
  // V22.9.76 감사 D-9: 자동 분류(웹 빠른 입력·기록 저장)는 같은 조회로 읽은 키워드 카드 전체를 쓴다. 조회는 늘지 않는다.
  return options.includeKeywordCards ? [...listed, ...keywordCardClassificationRows(keywordMap, listed, householdId)] : listed;
}
// @build:exports-start
export {
  addSettingsCategory, attachCategoryKeywords, categoryKeywordDisplayRows,
  categoryKeywordsSettingsKey, categorySettingsKey, defaultCategoryKeywordRows,
  deleteSettingsCategory, fetchCategoryKeywordMap, fetchCustomCategories,
  keywordCardClassificationRows, keywordEditorCardKeywords, keywordEditorCss,
  normalizeCategoryKeywords, normalizeStoredCategoryList, readOptionalCategoryTable,
  rememberCategoryKeywordV229162, renderKeywordBulkEditor, sameKeywordList, saveCategoryKeywordMap,
  setCategoryKeywords,
};
// @build:exports-end
