// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { incomeNounEndV229166 } from "../client/shared-input-parsers.js";
import {
  foldInputWidth, inputPaymentNameIn, inputPaymentPatterns,
} from "../client/shared-input-nlu.js";
import {
  claimOperationLease, operationLeaseOwner, parseStrictSettingsArray, parseStrictSettingsObject,
  releaseOperationLease, safeError,
} from "../runtime/leases.js";
import { redirectResponse } from "../runtime/http.js";
import { randomEntityId, verifyAdminSession } from "../auth/crypto-admin-session.js";
import {
  fetchCustomCategories, normalizeCategoryKeywords, userCategoryNameKnownV229171,
} from "./categories-keywords.js";
import { getSettingValue, getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import { verifyUserSession } from "../auth/user-session.js";
import { readHouseholdRoleOrFailure } from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import {
  extractAmount, normalizeText, parseAmountValue, parseSingleAmountFieldV229122,
} from "../nlu/amount-parser.js";
import { currentMonthKst, detectPaymentMethod, validMonth } from "../nlu/date-payment.js";
import { cleanMemo, inferCategoryPairV229166 } from "../nlu/category-rules.js";
import { parseStrictAmount } from "../domain/strict-input.js";
// @build:imports-end

function paymentAssetsKey(householdId = "") {
  return `payment_assets:${String(householdId || "default").trim() || "default"}`;
}

const PAYMENT_ASSET_KIND_CATALOG = [
  { kind: "bank_account", label: "입출금·통장", icon: "🏦", group: "banking", side: "asset" },
  { kind: "cash", label: "현금", icon: "💵", group: "banking", side: "asset" },
  { kind: "easy_pay", label: "페이·포인트", icon: "📱", group: "banking", side: "asset" },
  { kind: "savings", label: "예금·적금", icon: "🐖", group: "saving", side: "asset" },
  { kind: "investment", label: "투자·증권", icon: "📈", group: "invest", side: "asset" },
  { kind: "crypto", label: "가상자산", icon: "🪙", group: "invest", side: "asset" },
  { kind: "pension", label: "연금·보험", icon: "🛡️", group: "pension", side: "asset" },
  { kind: "real_estate", label: "부동산·보증금", icon: "🏠", group: "real", side: "asset" },
  { kind: "car", label: "자동차·실물", icon: "🚗", group: "real", side: "asset" },
  { kind: "asset", label: "기타 자산", icon: "💼", group: "etc", side: "asset" },
  { kind: "loan", label: "대출·부채", icon: "🏛️", group: "debt", side: "liability" },
  { kind: "credit_card", label: "신용카드", icon: "💳", group: "card", side: "card" },
  { kind: "check_card", label: "체크카드", icon: "🧾", group: "card", side: "card" },
];

const PAYMENT_ASSET_GROUP_CATALOG = [
  { id: "banking", label: "입출금·현금", color: "#3182F6" },
  { id: "saving", label: "저축", color: "#12B76A" },
  { id: "invest", label: "투자", color: "#F79009" },
  { id: "pension", label: "연금·보험", color: "#7A5AF8" },
  { id: "real", label: "부동산·실물", color: "#0E9384" },
  { id: "etc", label: "기타 자산", color: "#98A2B3" },
  { id: "debt", label: "대출·부채", color: "#F04438" },
  { id: "card", label: "카드·결제수단", color: "#667085" },
];

function paymentAssetKindMeta(kind = "") {
  return PAYMENT_ASSET_KIND_CATALOG.find((item) => item.kind === kind) || PAYMENT_ASSET_KIND_CATALOG.find((item) => item.kind === "asset");
}

function paymentAssetGroupMeta(id = "") {
  return PAYMENT_ASSET_GROUP_CATALOG.find((item) => item.id === id) || PAYMENT_ASSET_GROUP_CATALOG.find((item) => item.id === "etc");
}

function isValidPaymentAssetKind(kind = "") {
  return PAYMENT_ASSET_KIND_CATALOG.some((item) => item.kind === kind);
}

function assetHistoryKey(householdId = "") {
  return `asset_history:${String(householdId || "default").trim() || "default"}`;
}

// V22.9.37 감사 N7: 저장값의 부호를 지우지 않는다(예전에는 음수를 0 으로 눌렀고, 입력 경로는 부호를 떼어 양수로 저장했다).
// 음수를 허용하는 종류(대출·부채, 신용카드)는 paymentAssetBalanceForKind 가 정하며 그 밖의 종류는 0 이상이다.
function normalizePaymentAssetAmount(value = 0) {
  const amount = Number(value || 0);
  if (!Number.isFinite(amount)) return 0;
  return Math.max(-9_000_000_000_000, Math.min(9_000_000_000_000, Math.round(amount)));
}

function allowsNegativePaymentAssetBalance(kind = "") {
  return kind === "loan" || kind === "credit_card";
}

function paymentAssetBalanceForKind(value = 0, kind = "") {
  const amount = normalizePaymentAssetAmount(value);
  return amount < 0 && !allowsNegativePaymentAssetBalance(kind) ? 0 : amount;
}

// V22.9.81 U-2: 자산·결제수단 화면의 오류는 코드로 보내고 화면이 formatMessage 표로 안내한다(문장은 reply-texts.js 의 payment_asset_* 코드).
// 예전에는 이 문장들을 err 에 그대로 실어 화면이 err 를 그대로 그렸다 — 주소에 아무 문장이나 넣어도 이 사이트의 오류처럼 보였다.
function paymentAssetNegativeBalanceError() {
  return "payment_asset_negative_balance";
}

// 잔액 입력 해석. 해석에 실패하면 0 으로 저장하지 않고 거절한다. 음수(-, −, 괄호)는 부호를 뒤집지 않고 그대로 읽는다.
// 숫자·쉼표 숫자는 공용 엄격 검증기로, 단위가 붙은 한글 금액("150만원")은 예전처럼 자연어 금액 해석기로 읽되 0 이면 실패다.
// V22.9.181 R5: 빈칸과 ‘원’ 을 지우고 읽으면서 두 금액이 이어지거나 뒤쪽만 남은 값을 받지 않는다 — ‘2천만 3천원’·‘1억 5천만 3천원’ 이 3,000원, ‘1억원 5천만원’ 이 5천만 원, ‘5000 3000’ 이
// 50,003,000원으로 저장됐다. 숫자 사이의 빈칸은 세 자리씩 띄운 꼴(‘500 000’)만 받고, 단위가 붙은 금액은 적은 글 그대로 읽은 한 금액(parseSingleAmountFieldV229122)과 같을 때만 받는다.
function parsePaymentAssetBalanceInput(value) {
  const text = String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " "); // 빈칸은 먼저 한 칸으로 줄인다(긴 빈칸에서 아래 정규식이 자리마다 다시 훑지 않게).
  if (!text) return { ok: true, balance: 0, empty: true };
  const negative = /^[-−]/.test(text) || /^\(.+\)$/.test(text);
  const unsigned = text.replace(/^[-−+]\s*/, "").replace(/^\((.+)\)$/, "$1").trim();
  const digits = unsigned.replace(/\s*(?:krw|won|원)\s*$/i, "").replace(/[₩￦]/g, " ").trim(), body = digits.replace(/\s/g, "");
  let magnitude = !/\d\s+\d/.test(digits) || /^\d{1,3}(?:\s\d{3})+$/.test(digits) ? parseStrictAmount(body, { max: 9_000_000_000_000, allowCommas: true }) : null;
  if (magnitude === null && /[억만천백십]/.test(body)) {
    // 끝의 KRW·won 도 ‘원’ 이다(‘50만KRW’) — 위에서 떼고 읽은 값과 견줄 때 같은 글로 본다.
    const parsed = parseAmountValue(body);
    if (Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 9_000_000_000_000 && parsed === parseSingleAmountFieldV229122(unsigned.replace(/\s*(?:krw|won)\s*$/i, "원").replace(/[₩￦]/g, " "))) magnitude = parsed;
  }
  if (magnitude === null) return { ok: false, error: "payment_asset_balance_invalid" };
  return { ok: true, balance: negative ? -magnitude : magnitude };
}

function computePaymentAssetTotals(assets = []) {
  const totals = { assetTotal: 0, liabilityTotal: 0, netWorth: 0, includedCount: 0, excludedCount: 0, groupTotals: {} };
  for (const asset of safeArray(assets)) {
    const meta = paymentAssetKindMeta(asset.kind);
    const amount = paymentAssetBalanceForKind(asset.balance, asset.kind);
    if (meta.side === "asset") {
      if (asset.include_in_asset === false) {
        totals.excludedCount += 1;
        continue;
      }
      totals.assetTotal += amount;
      totals.groupTotals[meta.group] = (totals.groupTotals[meta.group] || 0) + amount;
      totals.includedCount += 1;
    } else if (meta.side === "liability") {
      // 대출의 저장 부호는 보존하되 남은 원금은 양수 크기로 차감한다.
      totals.liabilityTotal += Math.abs(amount);
      totals.groupTotals.debt = (totals.groupTotals.debt || 0) + Math.abs(amount);
    }
  }
  totals.netWorth = totals.assetTotal - totals.liabilityTotal;
  return totals;
}

function containsSensitiveFinancialNumber(value = "") {
  const digits = String(value || "").replace(/[^0-9]/g, "");
  return digits.length >= 12;
}

function paymentAssetNameKey(value = "") {
  return normalizeText(value).replace(/\s+/g, "").toLowerCase();
}

function normalizePaymentAssetList(value, householdId = "") {
  let raw = value;
  if (typeof raw === "string") {
    try { raw = raw ? JSON.parse(raw) : []; } catch (err) { raw = []; }
  }
  if (raw && !Array.isArray(raw) && Array.isArray(raw.items)) raw = raw.items;
  const arr = Array.isArray(raw) ? raw.slice(0, 200) : [];
  return arr.map((x, i) => {
    const item = safeObject(x);
    const name = String(item.name || "").trim().slice(0, 80);
    if (!name) return null;
    const kind = isValidPaymentAssetKind(item.kind) ? item.kind : "credit_card";
    return {
      id: String(item.id || `asset_${i}_${name}`).replace(/[^\w가-힣:-]/g, "_").slice(0, 120),
      household_id: householdId || item.household_id || "",
      name,
      kind,
      issuer: String(item.issuer || "").trim().slice(0, 80),
      balance: paymentAssetBalanceForKind(item.balance, kind),
      include_in_asset: paymentAssetKindMeta(kind).side === "asset" ? item.include_in_asset !== false : false,
      memo: String(item.memo || "").trim().slice(0, 120),
      created_at: item.created_at || new Date(0).toISOString(),
      updated_at: item.updated_at || item.created_at || "",
      balance_updated_at: item.balance_updated_at || item.updated_at || item.created_at || "",
    };
  }).filter(Boolean);
}

function paymentKindLabel(kind = "") {
  return paymentAssetKindMeta(kind)?.label || "결제수단";
}

function normalizeAssetHistory(value) {
  let raw = value;
  if (typeof raw === "string") {
    try { raw = raw ? JSON.parse(raw) : {}; } catch (err) { raw = {}; }
  }
  const out = Object.create(null);
  for (const [month, itemValue] of Object.entries(safeObject(raw))) {
    if (!validMonth(month)) continue;
    const item = safeObject(itemValue);
    const netWorth = Number(item.net_worth || 0);
    out[month] = {
      asset_total: Math.max(0, normalizePaymentAssetAmount(item.asset_total)),
      liability_total: normalizePaymentAssetAmount(item.liability_total),
      net_worth: Number.isFinite(netWorth) ? Math.max(-9_000_000_000_000, Math.min(9_000_000_000_000, Math.round(netWorth))) : 0,
      saved_at: String(item.saved_at || "").slice(0, 40),
    };
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)).slice(-24));
}

async function fetchAssetHistory(env, householdId = "") {
  try {
    return normalizeAssetHistory(await getSettingValue(env, assetHistoryKey(householdId)));
  } catch (err) {
    return {};
  }
}

async function recordAssetSnapshot(env, householdId = "", assets = [], month = currentMonthKst()) {
  const snapshotMonth = validMonth(month) || currentMonthKst();
  const totals = computePaymentAssetTotals(assets);
  // V22.9.34 감사 S5: 순자산 기록을 못 읽었거나 깨져 있으면 이번 달 한 칸으로 덮어쓰지 않는다.
  // 실패는 호출한 쪽에서 "순자산 기록 갱신은 잠시 후" 안내로 미룬다.
  const history = normalizeAssetHistory(parseStrictSettingsObject(await getSettingValueStrict(env, assetHistoryKey(householdId)), "asset_history"));
  history[snapshotMonth] = {
    asset_total: totals.assetTotal,
    liability_total: totals.liabilityTotal,
    net_worth: totals.netWorth,
    saved_at: new Date().toISOString(),
  };
  const trimmed = normalizeAssetHistory(history);
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: assetHistoryKey(householdId), value: JSON.stringify(trimmed) }),
  });
  return trimmed;
}

async function recordAssetSnapshotBestEffort(env, householdId = "", assets = [], month = currentMonthKst()) {
  try {
    await recordAssetSnapshot(env, householdId, assets, month);
    return true;
  } catch (err) {
    rememberOpsEvent({ kind: "asset_snapshot_failed", severity: "warn", path: "/payment-methods", method: "POST", detail: safeError(err) });
    return false;
  }
}

async function fetchPaymentAssets(env, householdId = "", options = {}) {
  if (options.strict) {
    // V22.9.34 감사 S5: 자산 목록을 바꾸는 경로는 읽기 실패·깨진 값을 빈 목록으로 보지 않는다.
    // 원자 RPC 가 없을 때의 대체 저장이 이 목록을 통째로 다시 쓴다.
    const value = await getSettingValueStrict(env, paymentAssetsKey(householdId));
    return normalizePaymentAssetList(parseStrictSettingsArray(value, "payment_assets", { allowItemsObject: true }), householdId);
  }
  try {
    const value = await getSettingValue(env, paymentAssetsKey(householdId));
    return normalizePaymentAssetList(value, householdId);
  } catch (err) {
    return [];
  }
}

async function savePaymentAssets(env, householdId = "", assets = []) {
  const cleaned = normalizePaymentAssetList(assets, householdId).map((a, i) => ({
    id: a.id || `asset_${Date.now().toString(36)}_${i}`,
    household_id: householdId || a.household_id || "",
    name: a.name,
    kind: a.kind,
    issuer: a.issuer || "",
    balance: paymentAssetBalanceForKind(a.balance, a.kind),
    include_in_asset: paymentAssetKindMeta(a.kind).side === "asset" ? a.include_in_asset !== false : false,
    memo: a.memo || "",
    created_at: a.created_at || new Date().toISOString(),
    updated_at: a.updated_at || "",
    balance_updated_at: a.balance_updated_at || a.updated_at || a.created_at || "",
  }));
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: paymentAssetsKey(householdId), value: JSON.stringify(cleaned) }),
  });
  return cleaned;
}

function isMissingPaymentAssetRpc(err, rpcName = "") {
  const detail = String(err?.message || err || "");
  return new RegExp(`${rpcName}|PGRST202|function.+not found`, "i").test(detail);
}

async function mutatePaymentAssetsAtomically(env, householdId = "", action = "", asset = {}, assetId = "", snapshotMonth = currentMonthKst()) {
  try {
    const result = await supabase(env, "/rest/v1/rpc/accountbook_mutate_payment_assets_v2280", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        p_household_id: householdId,
        p_action: action,
        p_asset: safeObject(asset),
        p_asset_id: assetId || null,
        p_snapshot_month: validMonth(snapshotMonth) || currentMonthKst(),
      }),
    });
    const payload = safeObject(result);
    return {
      supported: true,
      version: "v2280",
      assets: normalizePaymentAssetList(payload.assets, householdId),
      history: normalizeAssetHistory(payload.history),
      historyRecorded: payload.history_recorded === true,
    };
  } catch (err) {
    if (!isMissingPaymentAssetRpc(err, "accountbook_mutate_payment_assets_v2280")) throw err;
  }
  try {
    const result = await supabase(env, "/rest/v1/rpc/accountbook_mutate_payment_assets_v2271", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ p_household_id: householdId, p_action: action, p_asset: safeObject(asset), p_asset_id: assetId || null }),
    });
    rememberOpsEvent({ kind: "asset_rpc_legacy_fallback", severity: "warn", path: "/payment-methods", method: "POST", detail: "v2280_missing_v2271_used" });
    return { supported: true, version: "v2271", assets: normalizePaymentAssetList(result, householdId), history: {}, historyRecorded: false };
  } catch (err) {
    if (isMissingPaymentAssetRpc(err, "accountbook_mutate_payment_assets_v2271")) {
      rememberOpsEvent({ kind: "asset_rpc_non_atomic_fallback", severity: "warn", path: "/payment-methods", method: "POST", detail: "asset_migration_missing" });
      return { supported: false, version: "fallback", assets: [], history: {}, historyRecorded: false };
    }
    throw err;
  }
}

async function withPaymentAssetWriteLease(env, householdId = "", task) {
  const lease = await claimOperationLease(env, {
    key: `payment-assets-write:${String(householdId || "").trim()}`,
    owner: operationLeaseOwner("payment-assets"),
    leaseSeconds: Number(env.PAYMENT_ASSET_LEASE_SECONDS || 30),
  });
  if (!lease.acquired) throw new Error("asset_write_busy");
  try {
    return await task();
  } finally {
    await releaseOperationLease(env, lease);
  }
}

async function addPaymentAsset(env, householdId = "", data = {}) {
  const name = String(data.name || "").trim().slice(0, 80);
  if (!name) return { ok: false, error: "payment_asset_name_required" };
  if (containsSensitiveFinancialNumber(name) || containsSensitiveFinancialNumber(data.issuer) || containsSensitiveFinancialNumber(data.memo)) return { ok: false, error: "payment_asset_sensitive_number" };
  const kind = isValidPaymentAssetKind(data.kind) ? data.kind : "bank_account";
  // V22.9.37 감사 N7: 음수 잔액은 대출·부채·신용카드에서만. 그 밖의 종류는 부호를 떼지 않고 거절한다.
  if (normalizePaymentAssetAmount(data.balance) < 0 && !allowsNegativePaymentAssetBalance(kind)) return { ok: false, error: paymentAssetNegativeBalanceError() };
  return withPaymentAssetWriteLease(env, householdId, async () => {
    const now = new Date().toISOString();
    const current = await fetchPaymentAssets(env, householdId, { strict: true });
    if (current.some((x) => paymentAssetNameKey(x.name) === paymentAssetNameKey(name))) return { ok: false, error: "payment_asset_name_duplicate" };
    const next = current.slice();
    const item = {
      id: randomEntityId("asset"),
      household_id: householdId || "",
      name,
      kind,
      issuer: String(data.issuer || "").trim().slice(0, 80),
      balance: paymentAssetBalanceForKind(data.balance, kind),
      include_in_asset: paymentAssetKindMeta(kind).side === "asset" ? data.include_in_asset !== false : false,
      memo: String(data.memo || "").trim().slice(0, 120),
      created_at: now,
      updated_at: now,
      balance_updated_at: now,
    };
    next.push(item);
    const atomic = await mutatePaymentAssetsAtomically(env, householdId, "create", item, item.id);
    const saved = atomic.supported ? atomic.assets : await savePaymentAssets(env, householdId, next);
    const snapshotOk = atomic.historyRecorded || await recordAssetSnapshotBestEffort(env, householdId, saved);
    return { ok: true, snapshotOk };
  });
}

// V22.9.185 L3: ‘상세 정보 수정’ 폼이 그려질 때의 값(숨은 칸 was). 저장할 때 이 값과 같은 칸은 사용자가 고친 것이 아니라서 보내지 않은 것으로 본다 — 두 창을 열어 두고 한 창에서 잔액을 고친 뒤
// 다른 창에서 메모만 저장하면 잔액·이름이 옛값으로 되돌아갔다(순자산도). 칸이 없거나 깨졌으면 예전처럼 온 칸을 모두 쓴다.
function paymentAssetFormWasV229185(asset = {}) {
  return JSON.stringify({ name: String(asset.name || ""), kind: String(asset.kind || ""), issuer: String(asset.issuer || ""), memo: String(asset.memo || ""), balance: normalizePaymentAssetAmount(asset.balance), include: asset.include_in_asset !== false });
}
function paymentAssetChangedV229185(patch = {}, raw = null) {
  let was = null;
  try { was = JSON.parse(String(raw || "")); } catch (_) {}
  if (!was || typeof was !== "object" || Array.isArray(was)) return patch;
  const same = (field, value) => (field === "balance" ? Number(was.balance) === Number(value) : field === "include_in_asset" ? was.include === value : typeof was[field] === "string" && was[field] === String(value));
  return Object.fromEntries(Object.entries(patch).filter(([field, value]) => !same(field, value)));
}

async function updatePaymentAsset(env, householdId = "", id = "", patch = {}) {
  return withPaymentAssetWriteLease(env, householdId, async () => {
    const current = await fetchPaymentAssets(env, householdId, { strict: true });
    const target = current.find((item) => String(item.id) === String(id));
    if (!target) return { ok: false, error: "payment_asset_not_found" };
    const requestedName = patch.name === undefined ? target.name : String(patch.name || "").trim().slice(0, 80);
    if (current.some((item) => String(item.id) !== String(id) && paymentAssetNameKey(item.name) === paymentAssetNameKey(requestedName))) {
      return { ok: false, error: "payment_asset_name_duplicate" };
    }
    // V22.9.37 감사 N7: 바뀐 종류 기준으로 음수 잔액 허용 여부를 본다. 종류를 자산으로 바꾸면서 음수 잔액이 남으면
    // 0 으로 눌러 저장하지 않고 거절한다.
    const requestedKind = isValidPaymentAssetKind(patch.kind) ? patch.kind : target.kind;
    const requestedBalance = patch.balance === undefined ? target.balance : patch.balance;
    if (normalizePaymentAssetAmount(requestedBalance) < 0 && !allowsNegativePaymentAssetBalance(requestedKind)) return { ok: false, error: paymentAssetNegativeBalanceError() };
    const next = current.map((item) => {
      if (String(item.id) !== String(id)) return item;
      const kind = isValidPaymentAssetKind(patch.kind) ? patch.kind : item.kind;
      const name = patch.name === undefined ? item.name : String(patch.name || "").trim().slice(0, 80);
      const issuer = patch.issuer === undefined ? item.issuer : String(patch.issuer || "").trim().slice(0, 80);
      const memo = patch.memo === undefined ? item.memo : String(patch.memo || "").trim().slice(0, 120);
      if (!name || containsSensitiveFinancialNumber(name) || containsSensitiveFinancialNumber(issuer) || containsSensitiveFinancialNumber(memo)) throw new Error("asset_sensitive_or_invalid");
      const balance = paymentAssetBalanceForKind(patch.balance === undefined ? item.balance : patch.balance, kind);
      const balanceChanged = balance !== paymentAssetBalanceForKind(item.balance, item.kind);
      const updatedAt = new Date().toISOString();
      // V22.9.76 감사 D-8: 잔액만 저장하는 폼은 include_in_asset 을 보내지 않는다. 그때 켜 버리면 사용자가 끈 "총자산에
      // 포함"이 잔액을 고칠 때마다 다시 켜졌다. 패치에 없으면 지금 값을 그대로 둔다.
      const includeInAsset = patch.include_in_asset === undefined ? item.include_in_asset !== false : patch.include_in_asset !== false;
      return { ...item, name, issuer, memo, kind, balance, include_in_asset: paymentAssetKindMeta(kind).side === "asset" ? includeInAsset : false, updated_at: updatedAt, balance_updated_at: balanceChanged ? updatedAt : (item.balance_updated_at || item.updated_at || item.created_at || updatedAt) };
    });
    const updated = next.find((item) => String(item.id) === String(id));
    const atomic = await mutatePaymentAssetsAtomically(env, householdId, "update", updated, id);
    const saved = atomic.supported ? atomic.assets : await savePaymentAssets(env, householdId, next);
    const snapshotOk = atomic.historyRecorded || await recordAssetSnapshotBestEffort(env, householdId, saved);
    return { ok: true, snapshotOk };
  });
}

async function deletePaymentAsset(env, householdId = "", id = "") {
  return withPaymentAssetWriteLease(env, householdId, async () => {
    const current = await fetchPaymentAssets(env, householdId, { strict: true });
    if (!current.some((item) => String(item.id) === String(id))) return { ok: false, error: "payment_asset_not_found" };
    const atomic = await mutatePaymentAssetsAtomically(env, householdId, "delete", {}, id);
    const saved = atomic.supported ? atomic.assets : await savePaymentAssets(env, householdId, current.filter((x) => String(x.id) !== String(id)));
    const snapshotOk = atomic.historyRecorded || await recordAssetSnapshotBestEffort(env, householdId, saved);
    return { ok: true, snapshotOk };
  });
}

// V22.9.80 T-15: 등록한 이름과 발급사 말은 낱말 끝(또는 바로 뒤의 카드·통장 같은 말)에서만 맞는다(웹 빠른 입력과 같은 공유 판정
// inputPaymentNameIn). 예전에는 낱말 속에서도 찾아 결제수단 ‘토스’를 등록하면 "토스트 3000"이 결제수단 토스로, 발급사 ‘토스’인 카드가 있으면
// "토스트 3000 카드"가 그 카드로 저장됐다. 기본 판정이 그 이름 그대로 읽는 이름(현금·카드·국민카드 …)은 기본 판정에 맡긴다(같은 이름이 나온다).
// V22.9.166: 맞은 결제수단 줄을 돌려주는 본문(paymentAssetInTextV229166 — 갈래(kind)를 보는 쪽이 쓴다)과 이름만 돌려주는 예전 함수로 나눴다. 찾는 차례·판정은 그대로다.
function paymentAssetInTextV229166(text = "", assets = []) {
  const raw = normalizeText(text);
  if (!raw) return null;
  const sorted = safeArray(assets).filter((a) => a.name).sort((a, b) => b.name.length - a.name.length);
  for (const asset of sorted) {
    if (inputPaymentNameIn(raw, asset.name)) return asset;
    if (asset.issuer && inputPaymentNameIn(raw, String(asset.issuer), true) && /(카드|체크|통장|계좌|페이|현금)/.test(raw)) return asset;
  }
  return null;
}
function inferPaymentAssetFromText(text = "", assets = []) {
  return paymentAssetInTextV229166(text, assets)?.name || "";
}

// V22.9.76 감사 D-9: 사용자 키워드(직접 만든 분류·키워드 카드)는 기본 규칙보다 먼저 보고, 여러 분류의 키워드가 함께
// 걸리면 가장 긴 키워드(가장 구체적인 말)가 이긴다. 길이가 같으면 목록 앞쪽(직접 만든 분류 → 기본 분류 카드 → 그 밖의
// 카드)이 이긴다. 예전에는 분류를 "가장 긴 키워드를 가진 분류" 순으로 세운 뒤 그 분류의 아무 키워드나 걸리면 끝냈다.
// 그래서 '주간용돈봉투'가 든 용돈 카드가 '커피' 한 마디로 '냠냠상회 커피'(식비 카드의 '냠냠상회')를 가져갔다.
// V22.9.162 ③(Codex 처음 검토 P1 — 두 단계): 1단계 = 원문·메모(ownText)에서 맞은 키워드·카드 이름 가운데 가장 긴 것. 1단계가 비었을 때만 2단계 = 뒤에 붙인 기본
// 판정 분류 이름까지 넣은 글(text)에서 앞 판 규칙 그대로(가장 긴 것). 사용자가 쓴 말에 사용자 키워드가 있으면 기본 분류 이름보다 먼저다 — 예전에는 기타지출 카드
// (‘기타지출’ 4자)가 생기면 ‘모모네’(외식)가 다시 기타지출로, 카페/간식 카드가 있으면 기타지출로 고친 ‘커피머신’ 이 다시 카페/간식으로 저장됐다. 기본 분류 이름에서만
// 맞는 매핑은 2단계라 앞 판과 같다(‘라떼’ = 카페/간식 카드가 ‘간식’ 키워드를 둔 다른 카드보다 길어 이긴다 — 한 단계로 겨루며 카드 이름만 빼던 고침은 이것을 깼다).
// 1단계는 그 가장 긴 말이 낱말로 있을 때만 이긴다(customCategoryWholeWordV229162 — 앞뒤가 처음·끝·띄어쓰기·숫자·문장 부호, 두 글자 이상 말은 뒤에 조사가 붙어도).
// 더 긴 낱말 속에만 있는 말(‘예약’ 속 ‘약’, ‘커피머신’ 속 ‘커피’)은 1단계로 이기지 않고 2단계(앞 판 규칙)로 간다 — 바탕과 견준 표에서 그런 부분 일치가 기본 분류
// 이름의 더 긴 일치에 가려지지 않게 되어 ‘숙소 예약’ 이 의료/병원이 되던 것을 막는다(작업 증거 work/classifier-diff).
// Codex 재검토(N5 P1): 낱말 조건은 후보마다 먼저 보고, 지난 후보 가운데 가장 긴 것을 고른다. 예전에는 모든 부분 일치 가운데 가장 긴 하나를 먼저 뽑고 그 하나만
// 낱말인지 보아, 외식[점심]·생활[모모상] 에서 ‘모모상점 점심 5000원’ 이 ‘모모상’(낱말 속)에 막혀 온전한 ‘점심’ 을 놓치고 2단계(카페/간식)로 갔다.
const CUSTOM_CATEGORY_WORD_EDGE_V229162 = /[\s\d/,.!?~()[\]{}"'“”‘’:;·]/;
const CUSTOM_CATEGORY_WORD_TAILS_V229162 = ["에서", "하고", "이랑", "으로", "을", "를", "은", "는", "랑", "로", "에", "도", "이", "가", "과", "와", "의", "만"];
const customCategoryWordEdgeV229162 = (ch) => !ch || CUSTOM_CATEGORY_WORD_EDGE_V229162.test(ch);
// V22.9.165 W3(Codex 처음 검토 ⑮): 낱말 끝 = 글 끝·낱말 경계, 또는(particle) 조사 하나(위 목록) 뒤 글 끝·낱말 경계. 온전한 낱말 판정과 비·값·료·세 예외가 이 한 판정을 쓴다
// (예외의 조사 목록이 따로 있어 ‘과·와’ 가 빠졌다 — ‘커피값과 쿠키’ 가 예외가 아니었다).
function customCategoryWordEndV229165(rest = "", particle = true) {
  if (customCategoryWordEdgeV229162(rest[0])) return true;
  return particle && CUSTOM_CATEGORY_WORD_TAILS_V229162.some((tail) => rest.startsWith(tail) && customCategoryWordEdgeV229162(rest[tail.length]));
}
function customCategoryWholeWordV229162(raw = "", key = "") {
  if (!raw || !key) return false;
  for (let at = raw.indexOf(key); at >= 0; at = raw.indexOf(key, at + 1)) {
    if (!customCategoryWordEdgeV229162(raw[at - 1])) continue;
    if (customCategoryWordEndV229165(raw.slice(at + key.length), key.length >= 2)) return true;
  }
  return false;
}
// V22.9.165 W3 예외: 키워드(또는 카드 이름) 바로 뒤에 비·값·료·세 가운데 한 글자만 붙은 낱말(앞은 글 처음 또는 낱말 경계, 그 글자 뒤는 낱말 끝 — 위 판정).
const CUSTOM_CATEGORY_COST_SUFFIXES_V229165 = "비값료세";
function customCategoryCostWordAtV229165(raw = "", key = "") {
  if (!raw || !key) return false;
  for (let at = raw.indexOf(key); at >= 0; at = raw.indexOf(key, at + 1)) {
    const tail = raw[at + key.length];
    if (!(customCategoryWordEdgeV229162(raw[at - 1]) && tail && CUSTOM_CATEGORY_COST_SUFFIXES_V229165.includes(tail))) continue;
    if (customCategoryWordEndV229165(raw.slice(at + key.length + 1))) return true;
  }
  return false;
}
// V22.9.171(Codex 재검토 P1-F·P1-G·P2): 사용자 분류 *이름* 의 낱말 판정 — 위 두 판정과 같되, 자리 하나마다 본다(at). 키워드 판정(위 둘)은 바탕 그대로다.
//  · 숫자는 낱말 경계지만 이름 끝 글자와 이웃 글자가 둘 다 숫자면 경계가 아니다 — ‘1월 행사’ 는 ‘11월 행사’ 의, ‘팀1’ 은 ‘팀10 식사’ 의 낱말이 아니다(예전에는 그 분류가 됐다).
//    이름 끝이 글자면 뒤 숫자는 예전처럼 경계다(‘카페4800’·‘커피2잔’ — 금액·수량을 붙여 쓴 글).
//  · 붙임표(-·+)도 경계다 — ‘안전보건-장갑 5104’ 는 안전보건이다(이 판의 처음 고침 뒤 기타지출이 됐다).
//  · mode "whole" = 낱말 끝(경계, 두 글자 이상 이름은 조사 하나 뒤 경계), "cost" = 이름 바로 뒤 비·값·료·세 한 글자 뒤 낱말 끝.
function customCategoryUserEdgeV229171(ch, inner = "") {
  if (!ch) return true;
  if (/\d/.test(ch) && /\d/.test(inner)) return false;
  return ch === "-" || ch === "+" || customCategoryWordEdgeV229162(ch);
}
function customCategoryUserWordAtV229171(raw = "", key = "", at = -1, mode = "whole") {
  if (!raw || !key || at < 0 || raw.slice(at, at + key.length) !== key) return false;
  if (!customCategoryUserEdgeV229171(raw[at - 1], key[0])) return false;
  const rest = raw.slice(at + key.length);
  if (mode === "cost") return !!rest[0] && CUSTOM_CATEGORY_COST_SUFFIXES_V229165.includes(rest[0]) && customCategoryWordEndV229165(rest.slice(1));
  if (customCategoryUserEdgeV229171(rest[0], key[key.length - 1])) return true;
  return key.length >= 2 && CUSTOM_CATEGORY_WORD_TAILS_V229162.some((tail) => rest.startsWith(tail) && customCategoryWordEdgeV229162(rest[tail.length]));
}
function customCategoryUserWordV229171(raw = "", key = "", mode = "whole") {
  if (!raw || !key) return false;
  for (let at = raw.indexOf(key); at >= 0; at = raw.indexOf(key, at + 1)) if (customCategoryUserWordAtV229171(raw, key, at, mode)) return true;
  return false;
}
// V22.9.165 W3(Codex 처음 검토 ⑭): 키워드가 원문에서 결제수단 말의 카드사·은행 이름으로만 나오면(‘농협체크로 9500’·‘점심 9000 농협체크’ 의 ‘농협’) 그 키워드는
// 보지 않는다 — 메모는 결제수단 말을 지운 글이라 ‘체크’ 를 지운 ‘농협’ 이 온전한 낱말로 남아, 장보기 키워드 ‘농협’ 이 카카오에서 ‘점심 9000 농협체크’ 를 장보기로
// 정했다(웹이 카카오와 같은 메모를 보면 웹도 그렇게 된다). 이름 목록·결제수단 말은 메모 다듬기와 같은 한 벌(client/shared-input-nlu.js inputPaymentPatterns bank·instrument).
// 원문에 그 낱말이 결제수단 말 밖에서 한 번이라도 있으면(‘농협 9600원’·‘농협에서’·‘농협하나로’) 예전처럼 본다. 원문에 없는 말(직접 고친 메모에만 있는 말)도 그대로다.
function customCategoryPaymentWordOnlyV229165(rawText = "", key = "") {
  const raw = normalizeText(rawText).toLowerCase();
  if (!raw || !key || !raw.includes(key)) return false;
  const pay = inputPaymentPatterns();
  const issuer = customCategoryPaymentWordOnlyV229165.issuer || (customCategoryPaymentWordOnlyV229165.issuer = new RegExp("(?:" + pay.bank + ")$", "i"));
  if (!issuer.test(key)) return false;
  for (let at = raw.indexOf(key); at >= 0; at = raw.indexOf(key, at + 1)) if (!pay.instrument.test(raw.slice(at + key.length))) return false;
  return true;
}
// V22.9.171(Codex 처음 검토 P1-1·P1-2·P1-3): 사용자 분류 — 분류 표·설정 목록의 분류(웹 ‘내 분류’ 로 더한 것·예산 저장이 넣은 것). 기본 분류 카드 줄(default_keyword_)과
// 키워드 카드 줄(keyword_card_)은 아니다. 사용자 분류의 *이름* 은 기록 글(원문·메모)에 온전한 낱말(또는 비·값·료·세 꼴)로 적혔을 때만 맞힌다 — 2단계(기본 분류 이름·원문의
// 부분 일치)에는 쓰지 않는다. 예전에는 예산 저장이 넣은 ‘카페’ 가 기본 분류 ‘카페/간식’ 의 쿠키·빵을, ‘교’ 가 교통·교육/학습을 가져갔다. 키워드는 예전 그대로다.
// 같은 길이로 겨루면 사용자 분류 이름이 키워드를 이긴다 — 분류 이름을 그대로 적은 기록은 그 분류다(카카오·웹이 분류 목록을 늘어놓는 차례와 상관없이 같은 답).
// 이름이 아는 분류(기본 분류·분류 규칙·카톡 기본 목록 등 — 이 판의 ‘내 분류’·예산 저장이 만들지 못하는 이름)인 줄도 사용자 분류로 보지 않는다: 관리자 화면 ‘분류 추가’ 가
// 만든 ‘외식’ 같은 줄과 분류 표의 기본 분류 줄은 예전처럼 기본 분류 카드와 같게 겨룬다(바탕 그대로). 한 요청 안에서 같은 줄을 여러 번 보므로 줄마다 한 번만 정한다.
const customCategoryUserRowSeenV229171 = new WeakMap();
function customCategoryUserRowV229171(c) {
  if (!c || typeof c !== "object") return false;
  if (customCategoryUserRowSeenV229171.has(c)) return customCategoryUserRowSeenV229171.get(c);
  const id = String(c.id || ""), storage = String(c.storage || "");
  const user = !id.startsWith("default_keyword_") && !id.startsWith("keyword_card_") && !["default_keyword", "keyword_card", "default"].includes(storage) && !userCategoryNameKnownV229171(String(c.name || ""));
  customCategoryUserRowSeenV229171.set(c, user);
  return user;
}
function inferCustomCategoryLongestV229162(text = "", type = "expense", categories = [], { wholeWord = false, costWord = false, skip = null } = {}) {
  const raw = normalizeText(text).toLowerCase();
  if (!raw) return "";
  const explicit = wholeWord || costWord;
  let best = null;
  for (const c of safeArray(categories)) {
    if (!c?.name || (c.type || "expense") !== type) continue;
    const userRow = customCategoryUserRowV229171(c);
    const terms = normalizeCategoryKeywords(c.keywords || "").map((term) => [term, false]);
    if (explicit || !userRow) terms.push([c.name, userRow]);
    for (const [term, userName] of terms) {
      const key = normalizeText(term).toLowerCase();
      if (!key || !raw.includes(key)) continue;
      if (best && (key.length < best.key.length || (key.length === best.key.length && !(userName && !best.userName)))) continue;
      if (wholeWord && !(userName ? customCategoryUserWordV229171(raw, key, "whole") : customCategoryWholeWordV229162(raw, key))) continue;
      if (costWord && !(userName ? customCategoryUserWordV229171(raw, key, "cost") : customCategoryCostWordAtV229165(raw, key))) continue;
      if (skip && skip(key)) continue;
      best = { name: c.name, key, userName };
    }
  }
  return best ? best.name : "";
}
// V22.9.165 W3(Codex 처음 검토 ⑬): 1단계(온전한 낱말)가 비면 비·값·료·세 꼴에 실제로 맞은 키워드끼리만 견준다(그 가운데 가장 긴 것, 같으면 목록 앞). 예전(조정자 예외)에는
// 그 꼴 하나가 맞으면 2단계 글을 원문·메모 전체로 넓혀, 다른 키워드의 부분 일치(‘하늘공원’ 속 ‘하늘공’)나 뒤에 붙인 기본 분류 이름(‘카페/간식’ 카드)이 그 키워드를 이겼다
// (‘하늘공원 커피값’ = 산책, 개인음료[커피]·카페/간식[초코빵] 의 ‘커피값 5000원’ = 카페/간식 — 둘 다 앞 판 V22.9.164 와 같은 결과였지만 예외의 뜻과 다르다).
function inferCustomCategoryFromText(text = "", type = "expense", categories = [], { ownText = null, skip = null } = {}) {
  if (ownText !== null) {
    const own = inferCustomCategoryLongestV229162(ownText, type, categories, { wholeWord: true, skip });
    if (own) return own;
    const cost = inferCustomCategoryLongestV229162(ownText, type, categories, { costWord: true, skip });
    if (cost) return cost;
  }
  return inferCustomCategoryLongestV229162(text, type, categories, { skip });
}

// V22.9.166 W1: 수입으로 뒤집힌 글의 마지막 낱말을 이 가계부가 지출 쪽에만 가르쳐 두었는지 본다(applyUserSettingsToParsedTransactions 가 쓴다 — 카카오 저장·별도 구매).
//  - 뒤집힌 글만 본다: 해석이 그 판정으로 수입이 됐다고 남긴 줄(type_reason — nlu/transaction-parser.js parseTransaction)이다. 구분 낱말·받은 말로 수입인 글
//    (‘수입 알바 80000’·‘알바비 받음’)·구분을 엔티티로 받은 글·웹에서 구분을 고른 글에는 그 표식이 없어 여기 오지 않는다.
//  - ‘가르쳤다’ = 지출 분류 카드의 이름·키워드(분류 단추로 기억한 키워드 포함)가 다듬은 메모 안에서 메모 끝의 수입 명사 자리에 걸쳐 있다 — ‘알바’·‘주말알바’ 의 ‘알바’,
//    ‘재난지원금’ 의 ‘지원금’, 두 낱말 키워드 ‘편의점 알바’. 앞쪽 꾸밈말에만 걸친 키워드(‘편의점 알바’ 의 ‘편의점’·‘교통지원금’ 의 ‘교통’)는 아니다 — 그런 글은 수입 그대로다.
//  - 같은 자리에 수입 쪽 카드·키워드도 걸치면(부수입 카드의 ‘알바’) 수입 그대로다. ‘…수령’ 꼴(받았다고 적은 글)은 보지 않는다.
//  - 웹 분류 요청·웹 저장은 화면에서 고른 구분을 그대로 쓴다(해석을 거치지 않아 표식이 없다 — 화면은 가계부의 키워드를 모르고 수입을 미리 고르며, 그 칸은 눈에 보인다).
// 저장소 요청은 늘지 않는다(이미 읽은 카드 목록만 본다).
function expenseTaughtIncomeNounV229166(p, categories) {
  if (p?.type !== "income" || p.type_reason !== "income_noun_end" || !safeArray(categories).length) return false;
  // 수입 명사 목록은 그 판정 함수의 것 한 벌이다(처음 부를 때 만들어 함수에 붙여 둔다 — 아직 없으면 빈 글로 한 번 불러 만든다).
  const re = incomeNounEndV229166.re || (incomeNounEndV229166(""), incomeNounEndV229166.re);
  // 메모 끝의 ‘두 번째’~‘열 번째’ 는 그 판정처럼 떼고 본다(nth — ‘알바 80000 두 번째’ 의 수입 명사 자리는 ‘알바’ 다. 떼지 않으면 가르친 가계부에서 이 글만 수입이 된다).
  const memo = normalizeText(p.memo || "").toLowerCase().replace(re.nth, "");
  const noun = re.noun.exec(memo);
  if (!noun) return false;
  // V22.9.171(Codex 처음 검토 P1-1): 지출 쪽 사용자 분류의 *이름* 은 분류기(inferCustomCategoryLongestV229162)처럼 메모에 온전한 낱말(또는 비·값·료·세 꼴)로 적혔을 때만
  // 가르친 낱말로 본다 — 예산 저장이 넣은 지출 분류 ‘지원금’·‘급’ 이 ‘재난지원금 250000’·‘특별성과급 4000000’ 을 부분 글자로 지출로 뒤집었다. 이름을 그대로 적은 글(‘알바 80000’)은
  // V22.9.166 처럼 그 지출 분류다(둘이 어긋나면 ‘주말알바’ 가 지출로 뒤집힌 뒤 분류를 찾지 못해 기타지출이 된다). 키워드·수입 쪽은 예전 그대로.
  const taught = (type) => safeArray(categories).some((c) => {
    if (!c?.name || (c.type || "expense") !== type) return false;
    const explicitName = type === "expense" && customCategoryUserRowV229171(c);
    return [...normalizeCategoryKeywords(c.keywords || "").map((term) => [term, false]), [c.name, explicitName]].some(([term, explicitOnly]) => {
      const key = normalizeText(term).toLowerCase();
      if (!key) return false;
      // Codex 재검토 P1-F: 이름은 수입 명사 자리에 걸친 *그 자리* 가 낱말이어야 한다 — 예전에는 메모 앞의 온전한 ‘알바’ 를 보고 뒤의 ‘주말알바’ 속 ‘알바’ 로 걸침을 봐
      // ‘알바 주말알바 80000’·‘지원금 2차 재난지원금 50001’ 이 지출로 뒤집혔다.
      for (let at = memo.indexOf(key); at >= 0; at = memo.indexOf(key, at + 1)) {
        if (at + key.length <= noun.index) continue;
        if (explicitOnly && !customCategoryUserWordAtV229171(memo, key, at, "whole") && !customCategoryUserWordAtV229171(memo, key, at, "cost")) continue;
        return true;
      }
      return false;
    });
  });
  return taught("expense") && !taught("income");
}

// V22.9.166(Codex 처음 검토 W1-⑤): 수입으로 뒤집힌 글에서 이 가계부가 등록한 결제수단이 읽히면 앞 판처럼 지출이다. 수입 명사 판정은 기본 판정이 아는 결제수단 말
// (카드·간편결제·계좌)이 든 글을 뒤집지 않는데(client/shared-input-parsers.js incomeNounEndV229166), 가계부가 등록한 이름(간편결제로 등록한 ‘온누리상품권’)은 그 판정이
// 모른다 — ‘온누리상품권 지원금 50000’ 이 수입이면서 결제수단 온누리상품권으로 저장됐다. 아래 저장 길이 결제수단으로 고르는 바로 그 줄(같은 글·같은 차례)을 본다.
// 현금 갈래(kind cash)로 등록한 수단은 기본 판정의 ‘현금’ 처럼 뒤집힌 그대로다. 위 가르친 낱말 판정과 같이 뒤집힌 줄(type_reason)만 보고, 저장소 요청은 늘지 않는다.
// 웹 빠른 입력은 등록 결제수단을 모른 채 구분을 미리 고른다(그 칸은 눈에 보인다 — 가르친 낱말과 같은 줄).
function expensePaidIncomeNounV229166(p, paymentAssets) {
  if (p?.type !== "income" || p.type_reason !== "income_noun_end") return false;
  const asset = paymentAssetInTextV229166(`${p.raw_text || ""} ${p.memo || ""} ${p.payment_method || ""}`, paymentAssets);
  return Boolean(asset) && asset.kind !== "cash";
}

// V22.9.80 T-18: 사용자 분류는 결제수단 칸을 뺀 글(원문·메모·분류)로, 등록 결제수단은 분류 이름을 뺀 글(원문·메모·결제수단)로 찾는다.
// 예전에는 넷을 이어 붙여 결제수단 칸의 이름(‘농협’)이 분류 키워드를, 분류 이름(‘주유/충전’)이 등록 결제수단 이름(‘주유’)을 맞혔다.
// V22.9.165 W3(V164:F-26 — AGY N2, Claude 결정): 2단계의 부분 일치(낱말 속에 든 짧은 키워드 — ‘하늘’ 을 기억한 뒤 ‘하늘공원 주차’)는 기본 규칙이 기타일 때(또는 기본
// 판정이 없을 때)만 원문·메모에서 찾는다. 기본 규칙이 분류를 정했으면 2단계는 그 기본 분류 이름만 본다 — 기본 분류 이름에 맞춘 카드(‘식비’ 카드의 ‘외식’ 키워드)는 그대로
// 이어지고, ‘하늘공원 주차’ 는 차량관리(기본 규칙)다. ‘하늘 5000원’(1단계 — 온전한 낱말)·‘하늘정원 5000원’(기본이 기타 — 2단계)은 기억한 분류다. 1단계는 그대로다.
// 예외(조정자 12-08 — ‘알바’ → ‘알바비’ 부작용 되돌림): 원문·메모에 키워드(또는 카드 이름) 바로 뒤에 비·값·료·세 가운데 한 글자만 붙은 낱말이 있으면
// (customCategoryCostWordAtV229165 — 앞은 글 처음 또는 낱말 경계, 그 한 글자 뒤는 낱말 끝) 기본 규칙이 분류를 정했어도 그 키워드의 분류다 — ‘알바’(부수입) 키워드의
// ‘알바비 50000원 받음’ = 부수입, ‘커피’ 키워드의 ‘커피값 4500’ = 그 키워드 분류. 그 꼴에 맞은 키워드끼리만 견준다(Codex 처음 검토 ⑬ — inferCustomCategoryFromText).
// 그 밖의 부분 일치(‘하늘공원 주차’·‘알바생 간식’)는 기본이 기타일 때만이다. 붙은 글자 뒤에 조사 하나(온전한 낱말 판정과 같은 목록 — ‘커피값과 쿠키’)가 이어지고
// 그 뒤가 글 끝 또는 낱말 경계여도(‘알바비가 들어옴’·‘커피값이’ — 통합 때 Claude 12-08, 바탕의 키워드 분류와 같게) 예외다. 조사 뒤에 낱말 글자가 더 이어지면
// (‘커피값이벤트’·‘커피값과일’) 예외가 아니다. 결제수단 말의 카드사·은행 이름으로만 나온 키워드는 세 단계 모두 보지 않는다(customCategoryPaymentWordOnlyV229165).
// keyword_memo(웹 분류 — resolveManualInputClassification)가 있으면 키워드 글에만 그 메모를 쓰고, 등록 결제수단 찾기는 memo 를 본다(재검토 R2-W6).
// V22.9.166 W1: 수입 명사로 끝나 수입으로 읽힌 글(nlu/transaction-parser.js parseTransaction — ‘알바 80000’·‘재난지원금 250000’)이라도, 이 가계부가 그 낱말을 지출 쪽에만
// 가르쳐 두었으면 앞 판처럼 지출이다(expenseTaughtIncomeNounV229166) — 사람을 쓰는 가계부(지출 카드 ‘가게’ 의 키워드 ‘알바’·분류 단추로 기억한 지출 키워드)의 ‘알바 80000’ 이
// 이 판에서 수입으로 바뀌지 않게. 되돌린 뒤의 분류는 지출로 읽었을 때의 기본 분류에서 아래 세 단계로 정한다(앞 판과 같은 결과). 등록한 결제수단(현금 갈래 밖)이 읽힌
// 글도 같은 되돌림이다(expensePaidIncomeNounV229166).
// Codex 재검토(12-09) ⑭: 이 판의 낱말이 채운 분류(앞 판 차례로는 기타 — category_before, nlu/category-rules.js inferCategoryPairV229166)는 가계부의 키워드 앞에서 앞 판처럼
// 기타로 본다 — 먼저 앞 판과 같은 글(원문·메모 + 그 기타 이름)에서 부분 일치까지 찾고, 없을 때만 새 분류 이름으로 찾는다. 처음에는 새 분류가 정해진 글의 2단계를 그 분류
// 이름만으로 보아, 앞 판이 부분 일치로 맞히던 가르친 키워드가 빠졌다(‘하늘’ 을 간식비로 기억한 가계부의 ‘하늘정원 핫도그 3500’ — 앞 판 간식비, 이 판 카페/간식).
// 새 분류 이름에 맞춘 카드(‘식비’ 카드의 ‘외식’ 키워드 — ‘삼계탕 15000’)는 그대로 이어진다. 덮은 글(앞 판 차례의 답이 기타가 아니다)은 새 분류 이름으로만 본다.
// Codex 재검토 ⑩: 지출로 되돌린 줄(revertedIncomeNounRowV229166)은 저장 길이 저장 직전 안전망을 그 구분으로 다시 본다(kakao/transaction-save.js).
function revertedIncomeNounRowV229166(item, categories = [], paymentAssets = []) {
  if (!(expenseTaughtIncomeNounV229166(item, categories) || expensePaidIncomeNounV229166(item, paymentAssets))) return null;
  const [category, before] = inferCategoryPairV229166(normalizeText(foldInputWidth(String(item.raw_text || ""))), "expense", String(item.memo || ""));
  const row = { ...item, type: "expense", category: category || "기타지출" };
  if (before && before !== row.category) row.category_before = before; else delete row.category_before;
  return row;
}
function applyUserSettingsToParsedTransactions(parsedList = [], categories = [], paymentAssets = []) {
  return safeArray(parsedList).map((item) => {
    const p = revertedIncomeNounRowV229166(item, categories, paymentAssets) || item;
    const baseCategory = String(p.category || "");
    const ownText = `${p.raw_text || ""} ${typeof p.keyword_memo === "string" ? p.keyword_memo : p.memo || ""}`;
    const partialText = !baseCategory || /^기타/.test(baseCategory) ? `${ownText} ${baseCategory}` : baseCategory;
    const skip = (key) => customCategoryPaymentWordOnlyV229165(p.raw_text || "", key);
    const filledNow = typeof p.category_before === "string" && /^기타/.test(p.category_before) && baseCategory !== "" && !/^기타/.test(baseCategory);
    const customCategory = (filledNow ? inferCustomCategoryFromText(`${ownText} ${p.category_before}`, p.type, categories, { ownText, skip }) : "")
      || inferCustomCategoryFromText(partialText, p.type, categories, { ownText, skip });
    const customPayment = inferPaymentAssetFromText(`${p.raw_text || ""} ${p.memo || ""} ${p.payment_method || ""}`, paymentAssets);
    return {
      ...p,
      category: customCategory || p.category,
      payment_method: customPayment || p.payment_method,
    };
  });
}

// V22.9.80 T-18: 칸이 비었을 때의 분류·결제수단 판정은 원문과 메모만 본다. 예전에는 칸에 적은 분류·결제수단까지 이어 붙여, 분류가 비면
// 결제수단 칸의 ‘농협’이 장보기를 정했다(카카오는 문장만 보아 기타지출). 빠른 입력이 문장에서 저절로 채운 메모(manual_memo === false)는
// 웹 빠른 입력의 A-10 고침처럼 빼고 원문만 본다 — 메모는 결제수단 말을 지운 문장의 일부라 ‘농협체크’에서 남은 ‘농협’이 막아 둔 낱말을
// 되살려 "점심 9000 농협체크"가 장보기가 됐다. 직접 고친 메모와, 표식이 없는 폼(빠른 입력이 아닌 곳)의 메모는 예전처럼 넣는다.
async function resolveManualInputClassification(env, householdId = "", type = "expense", fields = {}) {
  const cleanType = type === "income" ? "income" : "expense";
  const autoMemo = fields.manual_memo === false && String(fields.raw_text || "").trim() !== "";
  const rawText = normalizeText([fields.raw_text, autoMemo ? "" : fields.memo].filter(Boolean).join(" "));
  const explicitCategory = String(fields.category || "").trim();
  const explicitPayment = String(fields.payment_method || "").trim();
  const clearedCategory = fields.manual_category === true && !explicitCategory;
  const clearedPayment = fields.manual_payment === true && !explicitPayment;
  // V22.9.162(Codex 재검토 P1-6): 위험한 음식 낱말은 메모(직접 고친 메모가 있으면 그것, 아니면 원문 — 금액·날짜·결제수단 말을 뺀 것)가 그 말로 끝나는 한 낱말일 때만
  // 그 분류다(category-rules.js inferCategoryFromMemoV229162 — 기본 규칙이 기타일 때만 메모를 다듬는다).
  // V22.9.166 Codex 재검토(12-09) ⑬: 원문에서 메모를 다듬을 때는 화면 빠른 입력(client/shared-input-parsers.js readLine)·웹 저장의 문장 판정(admin/transactions-households.js
  // smartText)·카카오 해석과 같은 글로 본다 — 전각 숫자·점 찍은 금액·띄어 쓴 날짜를 접고(foldInputWidth) 줄머리 표식을 뗀다. 예전에는 받은 원문 그대로 다듬어, 화면이 저장하는
  // 메모(‘쿠팡 와우’)와 다른 메모(‘쿠팡 와우 7.’·‘1 쿠팡 와우’)로 분류를 정했다 — 메모 꼴을 보는 판정이 카카오와 갈렸다(‘쿠팡 와우 7.890원’·‘1) 쿠팡 와우 7890’: 카카오 구독,
  // 웹 쇼핑. V22.9.162 의 끝말도 같았다: ‘1) 빙수 9000’ 이 카카오는 카페/간식, 웹은 기타지출). 직접 적은 메모는 그대로 쓴다. 기본 분류를 읽는 글(rawText)은 바꾸지 않는다.
  const tailFromRaw = autoMemo || !String(fields.memo || "").trim();
  const tailSource = tailFromRaw ? foldInputWidth(String(fields.raw_text || "")).replace(/^(?:\d{1,2}[.)]|[-•*])\s+/, "") : String(fields.memo || "");
  const tailAmount = extractAmount(normalizeText(tailSource))?.raw || "", tailPayment = detectPaymentMethod(normalizeText(tailSource));
  let tailMemoValue = null;
  const tailMemo = () => tailMemoValue ?? (tailMemoValue = cleanMemo(tailSource, tailAmount, cleanType, tailPayment, ""));
  // V22.9.166 Codex 재검토 ⑭: 앞 판 차례의 분류도 함께 받아(category_before) 카카오 저장과 같은 키워드 판정을 한다.
  const [inferredCategory, inferredBefore] = clearedCategory || explicitCategory ? ["", ""] : inferCategoryPairV229166(rawText, cleanType, tailMemo);
  const baseCategory = clearedCategory ? "" : explicitCategory || inferredCategory || "";
  // V22.9.165 W3(Codex 처음 검토 ⑭): 사용자 키워드는 카카오 저장(nlu/transaction-parser.js parseTransaction)과 같은 메모로 본다 — 다듬은 메모, 그 메모가 비어
  // ‘기타지출·기타수입’ 이면 정한 분류를 넣어 다시 다듬은 메모. 예전에는 빈 메모를 넘겨, 카카오가 다듬은 메모의 온전한 낱말(‘커피샀어 4500원’ 의 ‘커피’)로 맞히는
  // 키워드를 웹은 1단계에서 놓쳤다(개인음료[커피] — 카카오 개인음료, 웹 분류 요청·웹 저장 카페/간식).
  // 재검토 R2-W6(12-08): 그 메모는 분류 키워드(keyword_memo — applyUserSettingsToParsedTransactions 의 1단계 글)에만 쓴다. 결제수단 찾기에는 예전처럼 빈 메모를 넘긴다 —
  // 다듬은 메모를 함께 넘겼을 때 등록 결제수단 ‘온누리상품권’ 이 ‘온누리상품권샀어 50000원’ 의 메모에서 맞아, 분류 요청 전 저장(분류 칸 빈칸)만 결제수단이 채워졌다.
  const keywordMemo = clearedCategory || explicitCategory ? "" : /^기타(?:지출|수입)$/.test(tailMemo()) ? cleanMemo(tailSource, tailAmount, cleanType, tailPayment, baseCategory) : tailMemo();
  const basePayment = clearedPayment ? "" : explicitPayment || detectPaymentMethod(rawText) || "";
  try {
    const [customCategoryRows, paymentAssetRows] = await Promise.all([
      fetchCustomCategories(env, householdId, { includeKeywordCards: true }),
      fetchPaymentAssets(env, householdId),
    ]);
    const refined = applyUserSettingsToParsedTransactions([{ type: cleanType, raw_text: rawText, memo: "", keyword_memo: keywordMemo, category: baseCategory, payment_method: basePayment,
      ...(inferredBefore && inferredBefore !== baseCategory ? { category_before: inferredBefore } : {}) }], customCategoryRows, paymentAssetRows)[0] || {};
    return {
      category: clearedCategory ? "" : String(explicitCategory || refined.category || baseCategory || "").trim(),
      payment_method: clearedPayment ? "" : String(explicitPayment || refined.payment_method || basePayment || "").trim(),
    };
  } catch (err) {
    return { category: baseCategory, payment_method: basePayment };
  }
}

function paymentMethodsLocation(month = "", householdId = "", extra = {}) {
  const qs = new URLSearchParams();
  qs.set("month", validMonth(month) || currentMonthKst());
  if (householdId) qs.set("household_id", householdId);
  for (const [key, value] of Object.entries(extra || {})) {
    if (value !== undefined && value !== null && String(value) !== "") qs.set(key, String(value));
  }
  return `/payment-methods?${qs.toString()}`;
}

async function resolvePaymentAssetManage(request, env, householdId = "", month = "") {
  if (!householdId) return { ok: false, redirect: paymentMethodsLocation(month, "", { err: "household_required" }) };
  if (await verifyAdminSession(request, env)) return { ok: true, role: "admin" };
  const userId = await verifyUserSession(request, env);
  if (!userId) return { ok: false, redirect: "/my" };
  // V22.9.80 T-35: 역할 조회가 실패하면 ‘관리는 소유자와 관리자만’이라 거절하지 않고 ‘권한을 확인하지 못함’으로 알린다(아무것도 바꾸지 않는다).
  // V22.9.81 U-2: 이 화면도 이제 err 를 formatMessage 로 읽으므로 다른 화면처럼 코드(household_role_check_failed)를 싣는다.
  const { role, failed } = await readHouseholdRoleOrFailure(env, userId, householdId, { path: "/admin/payment-asset" });
  if (failed) return { ok: false, redirect: paymentMethodsLocation(month, householdId, { err: "household_role_check_failed" }) };
  if (["owner", "admin"].includes(role)) return { ok: true, role, userId };
  return { ok: false, redirect: paymentMethodsLocation(month, householdId, { err: "payment_asset_manage_required" }) };
}

async function handlePaymentAssetCreate(request, env) {
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const access = await resolvePaymentAssetManage(request, env, householdId, month);
  if (!access.ok) return redirectResponse(access.redirect);
  // V22.9.37 감사 N7: 해석에 실패한 잔액("abc")을 0 으로 저장하지 않고 거절한다. 비워 두면 0 이다(카드).
  const balanceInput = parsePaymentAssetBalanceInput(form.get("balance"));
  if (!balanceInput.ok) return redirectResponse(paymentMethodsLocation(month, householdId, { err: balanceInput.error }));
  try {
    const result = await addPaymentAsset(env, householdId, {
      name: form.get("name"),
      kind: form.get("kind"),
      issuer: form.get("issuer"),
      balance: balanceInput.balance,
      include_in_asset: form.getAll("include_in_asset").includes("on"),
      memo: form.get("memo"),
    });
    if (!result.ok) return redirectResponse(paymentMethodsLocation(month, householdId, { err: result.error || "payment_asset_save_failed" }));
    return redirectResponse(paymentMethodsLocation(month, householdId, { msg: result.snapshotOk ? "payment_asset_saved" : "payment_asset_saved_snapshot_deferred" }));
  } catch (err) {
    const detail = String(err?.message || "");
    const message = /asset_name_duplicate/i.test(detail) ? "payment_asset_name_duplicate" : /asset_write_busy/i.test(detail) ? "payment_asset_busy" : "payment_asset_save_failed";
    rememberOpsEvent({ kind: "payment_asset_create_failed", severity: "warn", path: "/admin/payment-asset/create", method: "POST", detail });
    return redirectResponse(paymentMethodsLocation(month, householdId, { err: message }));
  }
}

async function handlePaymentAssetUpdate(request, env) {
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const id = String(form.get("id") || "").trim();
  const access = await resolvePaymentAssetManage(request, env, householdId, month);
  if (!access.ok) return redirectResponse(access.redirect);
  const mode = String(form.get("mode") || "edit").trim();
  const patch = {};
  // V22.9.37 감사 N7: 잔액 칸이 있으면 엄격하게 읽는다. 해석 실패는 거절, 잔액 저장 폼의 빈 칸도 거절(0 으로 저장하지
  // 않음), 상세 수정 폼의 빈 칸은 잔액을 바꾸지 않는다.
  const balanceRaw = form.get("balance");
  if (balanceRaw !== null) {
    const balanceInput = parsePaymentAssetBalanceInput(balanceRaw);
    if (!balanceInput.ok || (balanceInput.empty && mode === "balance")) return redirectResponse(paymentMethodsLocation(month, householdId, { err: balanceInput.error || "payment_asset_balance_required" }));
    if (!balanceInput.empty) patch.balance = balanceInput.balance;
  }
  if (mode !== "balance") {
    if (form.get("name") !== null) patch.name = form.get("name");
    if (form.get("kind") !== null) patch.kind = form.get("kind");
    if (form.get("issuer") !== null) patch.issuer = form.get("issuer");
    if (form.get("memo") !== null) patch.memo = form.get("memo");
    patch.include_in_asset = form.getAll("include_in_asset").includes("on");
  }
  try {
    const result = await updatePaymentAsset(env, householdId, id, mode === "balance" ? patch : paymentAssetChangedV229185(patch, form.get("was")));
    if (!result.ok) return redirectResponse(paymentMethodsLocation(month, householdId, { err: result.error || "payment_asset_update_failed" }));
    const successMessage = mode === "balance" ? "payment_asset_balance_updated" : "payment_asset_updated";
    return redirectResponse(paymentMethodsLocation(month, householdId, { msg: result.snapshotOk ? successMessage : `${successMessage}_snapshot_deferred` }));
  } catch (err) {
    const detail = String(err?.message || "");
    const message = /asset_sensitive_or_invalid/i.test(detail) ? "payment_asset_name_invalid" : /asset_name_duplicate/i.test(detail) ? "payment_asset_name_duplicate" : /asset_not_found/i.test(detail) ? "payment_asset_not_found" : /asset_write_busy/i.test(detail) ? "payment_asset_busy" : "payment_asset_update_failed";
    rememberOpsEvent({ kind: "payment_asset_update_failed", severity: "warn", path: "/admin/payment-asset/update", method: "POST", detail });
    return redirectResponse(paymentMethodsLocation(month, householdId, { err: message }));
  }
}

async function handlePaymentAssetDelete(request, env) {
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const id = String(form.get("id") || "").trim();
  const access = await resolvePaymentAssetManage(request, env, householdId, month);
  if (!access.ok) return redirectResponse(access.redirect);
  try {
    const result = await deletePaymentAsset(env, householdId, id);
    if (!result.ok) return redirectResponse(paymentMethodsLocation(month, householdId, { err: result.error || "payment_asset_delete_failed" }));
    return redirectResponse(paymentMethodsLocation(month, householdId, { msg: result.snapshotOk ? "payment_asset_deleted" : "payment_asset_deleted_snapshot_deferred" }));
  } catch (err) {
    const detail = String(err?.message || "");
    const message = /asset_not_found/i.test(detail) ? "payment_asset_not_found" : /asset_write_busy/i.test(detail) ? "payment_asset_busy" : "payment_asset_delete_failed";
    rememberOpsEvent({ kind: "payment_asset_delete_failed", severity: "warn", path: "/admin/payment-asset/delete", method: "POST", detail });
    return redirectResponse(paymentMethodsLocation(month, householdId, { err: message }));
  }
}
// @build:exports-start
export {
  PAYMENT_ASSET_GROUP_CATALOG, PAYMENT_ASSET_KIND_CATALOG, applyUserSettingsToParsedTransactions,
  assetHistoryKey, computePaymentAssetTotals, fetchAssetHistory, fetchPaymentAssets,
  handlePaymentAssetCreate, handlePaymentAssetDelete, handlePaymentAssetUpdate,
  isValidPaymentAssetKind, normalizePaymentAssetAmount, normalizePaymentAssetList,
  paymentAssetFormWasV229185, paymentAssetGroupMeta, paymentAssetKindMeta, paymentAssetsKey,
  paymentMethodsLocation, resolveManualInputClassification, revertedIncomeNounRowV229166,
};
// @build:exports-end
