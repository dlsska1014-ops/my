// @build:imports-start
import { boundedRuntimeNumber, rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { HTML_HEADERS } from "../runtime/config-readiness.js";
import { appName } from "../public/site-config.js";
import {
  cancelEndAskV229167, explicitDateIntent, moneyTextCutV229181, moneyTokenSpans,
  quickLoanInterestIncome, transactionTypeFromText,
} from "../client/shared-input-parsers.js";
import {
  foldInputWidth, foreignCurrencyAmountIn, normalizeInputText,
} from "../client/shared-input-nlu.js";
import {
  claimOperationLease, operationLeaseOwner, releaseOperationLease, safeError,
  withHouseholdDatabaseLease,
} from "../runtime/leases.js";
import {
  htmlResponse, jsonResponse, redirectResponse, redirectResponseWithCookies,
  wantsTransactionDeleteJson,
} from "../runtime/http.js";
import {
  authAttemptNetwork, checkAdminPassword, makeAdminSession, recordAuthAccountWideAttempt,
  recordAuthAttempt, safeAdminReturnPath, verifyAdminSession,
} from "../auth/crypto-admin-session.js";
import { fetchMembersWithCategoryNamesV229173 } from "../settings/categories-keywords.js";
import { resolveManualInputClassification } from "../settings/payment-assets.js";
import { returnLocation, safeUserReturnPath } from "./bulk-and-return-paths.js";
import {
  bestRoleFromRows, fetchAdminRows, fetchHouseholdMembers, roleRank, saveMemberAlias,
} from "../data/households-members-rows.js";
import { renderServerDashboardHtml, renderServerLoginHtml } from "./dashboard-page.js";
import { safeArray } from "./backup-compare.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import { refundLinkLockedCode } from "../domain/refund-links.js";
import { verifyUserSession } from "../auth/user-session.js";
import { makeDeleteRestoreTicket, makeQuickUndoTicket } from "../auth/identity-reauth.js";
import { withKakaoUserLifecycleLease } from "../data/users-household-create.js";
import {
  canManageMyRecord, canWriteMyHousehold, memberRecordChangeError, memberRecordChangeMessage,
} from "../my/access-control.js";
import { activeSpenderExists, getTransactionForUserEdit } from "../my/transactions.js";
import {
  canonicalHouseholdIdV229154, householdPurgeRefusalCodeV229154, purgeHouseholdData,
  removeMemberAlias,
} from "../my/households-lifecycle.js";
import { budgetAlertText, fetchBudgets } from "../domain/budgets.js";
import { renderTxEditSuggestionLists, renderV8TxEditForm } from "../my/home-sections.js";
import {
  isKakaoRequestUniqueConflictV229119, isUncertainStorageWrite,
} from "../kakao/response-builders.js";
import { postgrestQuotedValueV22979 } from "../kakao/edit-session-v4.js";
import {
  clearKakaoSelectedHousehold, getKakaoSelectedHouseholdId,
} from "../kakao/household-budget-commands.js";
import { markKakaoGroupDeparture } from "../kakao/group-links-first-record.js";
import { markKakaoChatFirstHistory } from "../kakao/identity-chat-first.js";
import {
  getHouseholdMemberRoleStrict, isHouseholdRoleCheckFailure,
} from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
import {
  currentMonthKst, extractDate, formatDate, nowKstDate, validMonth,
} from "../nlu/date-payment.js";
import {
  RECORD_EDIT_CONFLICT_MESSAGE_V229104, abTransactionRequestId, createManualTransaction,
  deleteTransactionIfUnchangedResultV229104, deleteTransactionWithAudit, escapeHtml,
  fetchDeleteAuditIdV22994, makeInviteCode, numberWithCommas, updateTransactionIfUnchangedV22994,
} from "../domain/transactions-core.js";
import { adminHouseholdChoiceV229156, adminLedgerTabHrefV229155 } from "./admin-home-v229155.js";
// @build:imports-end

async function handleAdminLogin(request, env) {
  const form = await request.formData();
  const password = String(form.get("password") || "").trim();
  const returnTo = safeAdminReturnPath(form.get("return_to") || "", "/?legacy=1");
  // V22.9.118 S-1: 비밀번호를 대조하는 길이라 IP 단위 제한은 IPv6 를 /64 로 묶어 센다(groupIpv6, 성공 뒤 지우기도 같은 키).
  const admission = await recordAuthAttempt(env, request, "/login-admission", false, { limit: 40, groupIpv6: true });
  if (!admission.allowed) return htmlResponse(renderServerLoginHtml(env, "로그인 요청이 잠시 제한되었습니다.", returnTo), admission.unavailable ? 503 : 429);
  const attempt = await recordAuthAttempt(env, request, "/login", false, { groupIpv6: true });
  if (attempt.unavailable) return htmlResponse(renderServerLoginHtml(env, "로그인 보호 기능에 연결하지 못했습니다. 잠시 후 다시 시도하세요.", returnTo), 503);
  if (!attempt.allowed) {
    return htmlResponse(renderServerLoginHtml(env, "로그인 시도가 너무 많습니다. 잠시 후 다시 시도하세요.", returnTo), 429, { "retry-after": "900" });
  }
  // V22.9.26: 관리자 비밀번호는 계정이 하나다. 이 키는 주소(V22.9.118: IPv6 는 /64)마다 관리자 비밀번호를 센다 — 키에 IP 가 들어 있어
  // 예전 주석의 ‘클라이언트와 무관한 전체 횟수’ 가 아니었다(V22.9.118 S-1). 전체 횟수는 바로 아래에서 따로 센다.
  const adminIpKey = authAttemptNetwork(request) + "|admin";
  const adminAttempt = await recordAuthAttempt(env, request, "/login", false, { scope: "account", key: adminIpKey, limit: boundedRuntimeNumber(env.AUTH_ACCOUNT_RATE_LIMIT, 30, 5, 200) });
  if (adminAttempt.unavailable) return htmlResponse(renderServerLoginHtml(env, "로그인 보호 기능에 연결하지 못했습니다. 잠시 후 다시 시도하세요.", returnTo), 503);
  if (!adminAttempt.allowed) {
    return htmlResponse(renderServerLoginHtml(env, "로그인 시도가 너무 많습니다. 잠시 후 다시 시도하세요.", returnTo), 429, { "retry-after": "900" });
  }
  // V22.9.118 S-1: IP 와 무관한 관리자 비밀번호 전체 횟수(한도·이벤트는 recordAuthAccountWideAttempt). 주소를 바꿔 가며 맞혀 보는 것을 막는다.
  // 남이 이 횟수를 채우면 그동안 관리자도 로그인 화면에서 막힌다(이미 로그인한 관리자 세션 12시간은 그대로) — 한도를 넉넉히 둔 까닭이다.
  const adminWide = await recordAuthAccountWideAttempt(env, request, "/login", "admin", false, "관리자 로그인");
  if (adminWide.unavailable) return htmlResponse(renderServerLoginHtml(env, "로그인 보호 기능에 연결하지 못했습니다. 잠시 후 다시 시도하세요.", returnTo), 503);
  if (!adminWide.allowed) {
    return htmlResponse(renderServerLoginHtml(env, "로그인 시도가 너무 많습니다. 잠시 후 다시 시도하세요.", returnTo), 429, { "retry-after": "900" });
  }
  let passwordOk = false;
  try {
    passwordOk = await checkAdminPassword(env, password);
  } catch (err) {
    // V22.9.34 감사 S8: 비밀번호 상태를 확인하지 못하면 열지 않고 잠시 뒤 다시 시도하게 한다.
    rememberOpsEvent({ kind: "admin_login_security_unavailable", severity: "error", path: "/login", method: "POST", detail: safeError(err) });
    return htmlResponse(renderServerLoginHtml(env, "로그인 보호 기능에 연결하지 못했습니다. 잠시 후 다시 시도하세요.", returnTo), 503);
  }
  if (!passwordOk) {
    return htmlResponse(renderServerLoginHtml(env, "비밀번호가 맞지 않습니다.", returnTo), 401);
  }
  await recordAuthAttempt(env, request, "/login", true, { groupIpv6: true });
  await recordAuthAttempt(env, request, "/login", true, { scope: "account", key: adminIpKey });
  await recordAuthAccountWideAttempt(env, request, "/login", "admin", true);
  try {
    const session = await makeAdminSession(env);
    return redirectResponse(returnTo, {
      "set-cookie": `ab_admin=${encodeURIComponent(session)}; Path=/; Max-Age=43200; HttpOnly; Secure; SameSite=Lax`,
    });
  } catch (err) {
    return htmlResponse(renderServerLoginHtml(env, "운영 보안키가 설정되지 않아 로그인할 수 없습니다. ADMIN_SESSION_SECRET을 먼저 설정하세요.", returnTo), 503);
  }
}

function handleAdminLogout() {
  return redirectResponseWithCookies("/", ["ab_admin=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax"]);
}

async function handleAdminPage(request, env, url) {
  if (!(await verifyAdminSession(request, env))) {
    const returnTo = safeAdminReturnPath(url?.searchParams?.get("return_to") || "", "/?legacy=1");
    return htmlResponse(renderServerLoginHtml(env, "", returnTo));
  }
  // V22.9.156 Codex 처음 검토(P1): 주소에 서로 다른 가계부가 둘 이상 실리면(가계부 칸 여럿) 어느 가계부도 읽지 않고 그 탭의 가계부 고르기로 돌려보내
  // 알린다(예전에는 첫 값의 가계부를 그렸다).
  if (adminHouseholdChoiceV229156(url.searchParams).many) {
    return redirectResponse(adminLedgerTabHrefV229155(url.searchParams.get("tab"), "", url.searchParams.get("month"), { err: "admin_household_many" }));
  }
  return htmlResponse(await renderServerDashboardHtml(env, url));
}

function dashboardQuery(month, householdId, extra = {}) {
  const qs = new URLSearchParams();
  qs.set("legacy", "1");
  if (month) qs.set("month", month);
  if (householdId) qs.set("household_id", householdId);
  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined && v !== null && String(v) !== "") qs.set(k, String(v));
  }
  const text = qs.toString();
  return text ? `/?${text}` : "/?legacy=1";
}

function isValidTransactionDateString(value) {
  const v = String(value || "").trim();
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function normalizeTransactionType(value) {
  return String(value || "expense").trim() === "income" ? "income" : "expense";
}

// 거래 금액 상한. 초과 입력은 double 정밀도를 벗어나 값이 조용히 바뀌고
// 월 합계 표시가 무너지므로 저장 전에 차단한다.
const MAX_TRANSACTION_AMOUNT = 2_000_000_000;

// 폼의 금액 칸은 사용자가 이미 금액으로 확정한 값이므로 카카오 발화용
// 자연어 추출기(extractAmount)를 거치지 않는다. 추출기는 문장에서 "3인분"
// 같은 표현을 금액으로 오인하지 않으려고 4자리 미만 숫자를 후보에서
// 제외하는데, 그 규칙이 전용 입력 칸까지 적용되면 500원 같은 정상 입력이
// 거부된다.
function parseFormAmountValue(value) {
  const match = String(value ?? "").match(/^\s*(?:[₩￦]\s*)?(\d+|\d{1,3}(?:,\d{3})+)(?:\s*원)?\s*$/);
  if (!match) return 0;
  const amount = Number(match[1].replace(/,/g, ""));
  return Number.isSafeInteger(amount) ? amount : 0;
}

function readTransactionAmount(form) {
  return parseFormAmountValue(form.get("amount"));
}

// 비어 있거나 숫자가 아닌 입력과 사용자가 의도한 0을 구분한다. 둘을 함께
// 0으로 뭉개면 잘못된 입력이 기존 예산을 조용히 0원으로 덮어쓰면서도
// 저장 성공으로 안내된다.
function readOptionalFormAmount(form, field = "amount") {
  const raw = String(form.get(field) ?? "");
  if (!/^\s*(?:[₩￦]\s*)?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\s*원)?\s*$/.test(raw)) return null;
  const amount = parseFormAmountValue(raw);
  return Number.isSafeInteger(Number(raw.replace(/[₩￦원,\s]/g, ""))) ? amount : null;
}

function validateRecordFormFields({ id = "", householdId = "", amount = 0, transactionDate = "", mode = "add" }) {
  if ((mode === "update" || mode === "delete") && !String(id || "").trim()) return "거래 ID가 없습니다.";
  if (mode !== "delete" && !String(householdId || "").trim()) return "가계부를 선택하세요.";
  if (mode !== "delete" && (!Number.isSafeInteger(Number(amount)) || Number(amount) <= 0)) return "금액을 입력하세요.";
  if (mode !== "delete" && Number(amount) > MAX_TRANSACTION_AMOUNT) return `금액은 ${numberWithCommas(MAX_TRANSACTION_AMOUNT)}원 이하로 입력하세요.`;
  if (mode !== "delete" && !isValidTransactionDateString(transactionDate)) return "invalid_date"; // V22.9.181: 코드로 돌려준다(kakao/reply-texts.js) — 자유 문장은 화면이 일반 안내로 보였다.
  return "";
}

// 세션이 풀린 채로 저장하면 예전 관리자 화면(/?legacy=1)으로 던져져, 왜 안 됐는지도
// 모르고 적어 둔 내용도 잃었다. 쓰던 화면으로 돌아올 수 있게 로그인으로 보낸다.
function signedOutWriteRedirect(form) {
  const back = safeUserReturnPath(String(form?.get?.("return_to") || ""), "");
  if (!back) return "/?legacy=1";
  let target;
  try { target = new URL(back, "https://accountbook.local"); }
  catch (_error) { return "/?legacy=1"; }
  target.searchParams.set("err", "로그인이 풀려서 저장하지 못했습니다. 다시 로그인하면 적어 두신 내용이 그대로 있습니다.");
  target.searchParams.set("quick", "1");
  return `/my?return_to=${encodeURIComponent(`${target.pathname}${target.search}`)}`;
}

function transactionReturnFallback(month, householdId, extra = {}) {
  return dashboardQuery(month, householdId, { tab: "transactions", ...extra });
}

// V22.9.79 D-27: 역할 조회(household_members)가 503·시간 초과로 실패하면 예전에는 getHouseholdMemberRole 이 빈 역할을 돌려줘
// "기록 입력 권한이 없습니다"·"이 기록을 수정할 권한이 없습니다"·"고정지출 저장 권한이 없습니다"로 안내했다. 권한이 있는 사람에게 권한이 없다고 말한 것이다.
// V22.9.76 이 가계부 이름 바꾸기·나가기·참여자 권한에 적용한 엄격 조회를 여기에도 쓴다. 조회가 실패하면 ok=false 에 lookupFailed·lookupMessage 를
// 실어 돌려준다. 호출한 화면은 거절 문구 대신 안내를 보여 준다(아무것도 바꾸지 않았다는 말과 다시 시도하라는 말). 쿼리로 돌아가는 화면은 lookupCode(formatMessage 가
// 아는 코드 — 자유 문장은 일반 안내로 닫힌다), JSON·조각 응답은 lookupMessage 문장을 쓴다.
const TRANSACTION_ROLE_CHECK_FAILED_MESSAGE = "권한을 확인하지 못해 아무것도 바꾸지 않았습니다. 잠시 후 다시 시도해 주세요.";
async function resolveTransactionAccess(request, env, householdId, { manageOnly = false } = {}) {
  if (await verifyAdminSession(request, env)) return { ok: true, admin: true, userId: "", role: "admin" };
  const userId = await verifyUserSession(request, env);
  if (!userId || !householdId) return { ok: false, admin: false, userId: userId || "", role: "" };
  let role = "";
  try {
    role = String(await getHouseholdMemberRoleStrict(env, userId, householdId) || "").toLowerCase();
  } catch (err) {
    if (!isHouseholdRoleCheckFailure(err)) throw err;
    rememberOpsEvent({ kind: "household_role_check_failed", severity: "warn", path: new URL(request.url).pathname, method: request.method, detail: safeError(err) });
    return { ok: false, admin: false, userId, role: "", lookupFailed: true, lookupCode: "household_role_check_failed", lookupMessage: TRANSACTION_ROLE_CHECK_FAILED_MESSAGE };
  }
  const ok = manageOnly ? ["owner", "admin"].includes(role) : canWriteMyHousehold(role) && !!role;
  return { ok, admin: false, userId, role };
}

// V22.9.80 T-34: 기록 입력·수정·삭제를 거절한 이유를 formatMessage 가 아는 코드로 돌려준다. 예전에는 "기록 입력 권한이 없습니다." 같은 자유 문장을 주소의 err 에 실어,
// 코드만 안내로 바꾸는 홈·정기 화면이 ‘입력값을 확인한 뒤 다시 시도해 주세요’로 닫았다 — 조회 전용·이용 제한이 입력 오류처럼 보였다.
//   - 역할 조회 실패(lookupCode)는 그대로 돌려준다.
//   - 새 기록 입력(row 를 넘기지 않음): 조회 전용·승인 대기·이용 제한·참여자 아님을 역할별 코드로 말한다.
//   - 기존 기록을 가리키는 요청(수정·삭제): 그 기록이 요청이 말한 가계부(householdId)의 것일 때만 역할별로 말하고, 기록이 없거나 다른 가계부의 것이면
//     모두 같은 not_my_record 다(V22.9.135 부터 같은 가계부의 다른 사람 기록은 거절 이유가 아니다 — 구성원도 고친다). 기록 id 가 어느 가계부에 있는지(또는 없는지)가
//     거절 문구 차이로 새지 않게 한다 — 예전 문장도 모든 경우에 같았다.
function transactionDenialCode(access = {}, { row, householdId = "" } = {}) {
  if (access.lookupCode) return access.lookupCode;
  const role = String(access.role || "").toLowerCase();
  const rowScoped = row === undefined || (!!row && String(row.household_id || "") === String(householdId || ""));
  if (rowScoped) {
    if (role === "viewer") return "write_denied_viewer";
    if (role === "pending") return "write_denied_pending";
    if (role === "blocked") return "write_denied_blocked";
    if (!role && row === undefined) return "write_denied_not_member";
  }
  return "not_my_record";
}

async function fetchTransactionRowById(env, id, select = "id,household_id,user_id") {
  if (!id) return null;
  const rows = await supabase(env, `/rest/v1/transactions?id=eq.${encodeURIComponent(id)}&select=${select}&limit=1`, { method: "GET" }) || [];
  return rows[0] || null;
}

// V22.9.104 J-9: 웹 삭제(/admin/delete)는 권한을 보는 첫 읽기에서 조건부 삭제(accountbook_delete_transaction_if_v22988)가 견줄 일곱 칸도 함께 읽는다
// (같은 요청 한 번 — 칸만 늘었다). 구성원 삭제가 이 값으로 ‘읽은 뒤 지출자·내용이 바뀐 기록’을 지우지 않는다.
const TX_DELETE_GUARD_SELECT_V229104 = "id,household_id,user_id,type,amount,transaction_date,category,memo,payment_method";

async function fetchTransactionRowsByIds(env, ids = []) {
  const clean = [...new Set(safeArray(ids).map((id) => String(id || "").trim()).filter((id) => /^[0-9a-fA-F-]{20,80}$/.test(id)))];
  const rows = [];
  for (let i = 0; i < clean.length; i += 80) {
    const chunk = clean.slice(i, i + 80);
    const params = new URLSearchParams();
    params.set("id", `in.(${chunk.join(",")})`);
    params.set("select", "id,household_id,user_id");
    params.set("limit", String(chunk.length));
    rows.push(...safeArray(await supabase(env, `/rest/v1/transactions?${params.toString()}`, { method: "GET" })));
  }
  return rows;
}

function transactionAddRedirectExtras(form, extra = {}, mode = "success") {
  const out = { ...extra };
  const raw = String(form.get("return_to") || "");
  if (!raw.startsWith("/app") || raw.startsWith("//")) return out;
  if (mode === "success") out.day_detail = "1";
  else out.quick = "1";
  return out;
}

async function handleAdminAddTransaction(request, env) {
  const form = await request.formData();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  // V22.9.155 Codex 재검토(P2): 가계부 칸은 formHouseholdChoiceV229155 로 한 번만 정한다(빈 값은 빼고 같은 값은 하나로) — 서로 다른 값이 둘 이상이면
  // 저장하지 않는다(예전에는 첫 값으로 저장했다). 정상 화면은 늘 하나를 보낸다.
  const householdChoice = formHouseholdChoiceV229155(form);
  const householdId = householdChoice.id;
  if (householdChoice.many) return redirectResponse(returnLocation(form, transactionReturnFallback(month, "", { err: FORM_HOUSEHOLD_MANY_ERROR_V229155 }), transactionAddRedirectExtras(form, { err: FORM_HOUSEHOLD_MANY_ERROR_V229155 }, "error")));
  const access = await resolveTransactionAccess(request, env, householdId);
  if (!access.ok) {
    if (!access.admin && access.userId) { const denied = transactionDenialCode(access); return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: denied }), transactionAddRedirectExtras(form, { err: denied }, "error"))); }
    return redirectResponse(signedOutWriteRedirect(form));
  }
  const txType = normalizeTransactionType(form.get("type"));
  // V22.9.181 A2-03: 빈 채로 보낸 날짜는 오늘로 채우지 않는다(아래 validateRecordFormFields 가 invalid_date 로 거절). 날짜 칸이 아예 없는 요청만 예전 그대로다.
  const transactionDate = String(form.get("transaction_date") ?? (form.get("quick_manual_date") === "1" ? "" : formatDate(nowKstDate()))).trim();
  const amount = readTransactionAmount(form);
  // V22.9.93 Q-2: 문장 판정은 해석기와 같은 글자를 읽는다. 미리 보기는 ‘월세 1.200.000원’을 읽는데 여기는 원문을 봐서 ‘금액 없음’으로 막혔다.
  // V22.9.93 Q-72: 화면 미리 보기(readLine)와 같이 목록 표식을 뗀다. ‘- 4500원 커피’ 를 화면은 저장할 수 있다고 보여 주고 여기서는 음수로 읽어 막았다.
  const smartText=foldInputWidth(String(form.get("raw_text") || "")).replace(/^(?:\d{1,2}[.)]|[-•*])\s+/,"");
  // V22.9.167 W1: ‘취소’ 로 끝나는 지출 글(cancelEndAskV229167 — 카카오 해석·화면 빠른 입력과 같은 함수)도 결제·승인 취소와 같이 막는다(구분을 손으로 고르지 않았으면).
  if (((/(?:결제|승인)\s*취소/.test(smartText) && !/(?:^|\s)(?:수입|지출)(?=\s|$)/.test(smartText)) || cancelEndAskV229167(smartText, txType)) && form.get("quick_manual_type")!=="1") {
    // V22.9.167 검토 R1-32: 막음의 까닭은 전용 코드로 돌려준다(kakao/reply-texts.js cancel_type_required — 화면이 그 글을 보인다). 예전에는 자유 문장을 실어 화면이 일반 안내
    // (‘요청을 처리하지 못했습니다 …’)를 보였다 — 코드로 적은 오류만 사용자 글로 바꾼다(V22.9.76 감사 C-3).
    const err="cancel_type_required";
    return redirectResponse(returnLocation(form,transactionReturnFallback(month,householdId,{err}),transactionAddRedirectExtras(form,{err},"error")));
  }
  // V22.9.167 W2: ‘환불’ 의 부정·대기 꼴(‘환불 불가 15000’·‘환불 신청 15000’ — transactionTypeFromText 의 { detail: true } 결과 reason "refund", 카카오는 구분 되묻기)은
  // 구분을 손으로 고르지 않았으면 저장하지 않는다. 예전 화면(배포 전에 열어 둔 1년 캐시 스크립트)은 이 글에 수입을 미리 골라 보낸다.
  // V22.9.185: 까닭이 "mixed" 인 글(‘수입 과일 9000’·‘월급 받고 치킨 20000’ — 카카오는 구분 되묻기)도 같다.
  const typeReason = form.get("quick_manual_type") === "1" ? "" : (transactionTypeFromText(normalizeInputText(smartText), [], { detail: true }) || {}).reason;
  if (typeReason) { const err = typeReason === "refund" ? "refund_type_required" : "mixed_type_required"; return redirectResponse(returnLocation(form,transactionReturnFallback(month,householdId,{err}),transactionAddRedirectExtras(form,{err},"error"))); }
  // V22.9.165 W5(F-27 — AGY b-kakao-nlu 10번): 화면 빠른 입력과 같은 판정으로 서버도 막는다. 외화 금액(기호·코드·띄어 쓴 통화 낱말 — foreignCurrencyAmountIn 의 { words: true },
  // 카카오 기록 되묻기와 같은 판정)은 금액 칸을 손으로 채우지 않았으면, 수입으로 고른 대출 꼴 이자(quickLoanInterestIncome)는 구분을 손으로 고르지 않았으면 저장하지 않는다.
  // 예전 화면(배포 전에 열어 둔 1년 캐시 스크립트)은 이 판정을 몰라 ‘호텔 100 유로’ 를 100원으로, ‘마통 이자 30000원’ 을 수입으로 보냈다. 돌아간 화면은 새 스크립트가 같은 안내를 보인다.
  if (foreignCurrencyAmountIn(smartText, { words: true }) && form.get("quick_manual_amount")!=="1") return redirectResponse(returnLocation(form,transactionReturnFallback(month,householdId,{err:"foreign_amount_required"}),transactionAddRedirectExtras(form,{err:"foreign_amount_required"},"error")));
  if (quickLoanInterestIncome(smartText, txType) && form.get("quick_manual_type")!=="1") return redirectResponse(returnLocation(form,transactionReturnFallback(month,householdId,{err:"loan_interest_type_required"}),transactionAddRedirectExtras(form,{err:"loan_interest_type_required"},"error")));
  // V22.9.168 T5: 쉼표 뒤 한두 자리 꼴은 숫자 줄의 첫 자리에서만 맞춰 본다(공용 금액 판정 moneyTokenSpans 와 같은 고침 — 뜻은 같다). 예전 꼴은 긴 숫자 줄(‘커피 1.’ + 0 × 2만)에서
  // 자리마다 줄 끝까지 다시 읽어 이 한 줄이 0.2초 넘게 걸렸다.
  if (/(?:^|\D)\d+,\d{1,2}(?!\d)/.test(smartText) && form.get("quick_manual_amount")!=="1") return redirectResponse(returnLocation(form,transactionReturnFallback(month,householdId,{err:"amount_required"}),transactionAddRedirectExtras(form,{err:"amount_required"},"error")));
  // V22.9.181 R5: 이어 쓴 금액을 일부만 읽는 글(client/shared-input-parsers.js moneyTextCutV229181 — 화면 빠른 입력과 같은 판정)은 금액 칸을 손으로 채우지 않았으면 저장하지 않는다.
  // 배포 전에 열어 둔 화면은 ‘적금 2천만3천원’ 에 3,000원, ‘지난달 25 커피’ 에 25원을 채워 보낸다. 화면처럼 글 전체를 두 번 다듬어 본다(줄 바꿈은 빈칸이다 — ‘커피 500⏎000원’).
  if (form.get("quick_manual_amount")!=="1" && moneyTextCutV229181(normalizeText(normalizeText(smartText)))) return redirectResponse(returnLocation(form,transactionReturnFallback(month,householdId,{err:"amount_required"}),transactionAddRedirectExtras(form,{err:"amount_required"},"error")));
  if (explicitDateIntent(smartText) && !extractDate(smartText) && form.get("quick_manual_date")!=="1") return redirectResponse(returnLocation(form,transactionReturnFallback(month,householdId,{err:"invalid_date"}),transactionAddRedirectExtras(form,{err:"invalid_date"},"error")));
  // 문장 속 날짜를 서버에서도 다시 풀어, 날짜를 직접 고치지 않았는데 폼 날짜와 다르면 저장하지 않는다(QA B04).
  // 배포 전에 열어 둔 화면처럼 요일 표현을 못 읽는 옛 스크립트가 오늘 날짜를 보내도 다른 날로 집계되지 않는다.
  if (explicitDateIntent(smartText) && form.get("quick_manual_date")!=="1" && extractDate(smartText) && extractDate(smartText)!==transactionDate) return redirectResponse(returnLocation(form,transactionReturnFallback(month,householdId,{err:"invalid_date"}),transactionAddRedirectExtras(form,{err:"invalid_date"},"error")));
  // V22.9.34 감사 N11: 문장 속 금액이 단위 없는 한 자리 숫자("택시 7")뿐이면 7원으로 저장하지 않는다.
  // 정말 그 금액이면 "7원"처럼 원을 붙이거나 금액 칸을 직접 고치면 저장된다.
  const smartSpans = smartText ? moneyTokenSpans(smartText) : [];
  if (smartText && !smartSpans.length && form.get("quick_manual_amount") !== "1" && (form.get("quick_manual_amount") === "0" || /[+\-\u2212\uFE63\uFF0D\uFF0B]\s*(?:[₩￦원]\s*)?\d|\d+\.\d+|\d[eE][+-]?\d/.test(smartText))) {
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: "amount_required" }), transactionAddRedirectExtras(form, { err: "amount_required" }, "error")));
  }
  if (smartSpans.length === 1 && smartSpans[0].amount < 10 && !/[원십백천만억]/.test(smartSpans[0].raw) && form.get("quick_manual_amount") !== "1") return redirectResponse(returnLocation(form,transactionReturnFallback(month,householdId,{err:"amount_unit_required"}),transactionAddRedirectExtras(form,{err:"amount_unit_required"},"error")));
  const validationError = validateRecordFormFields({ householdId, amount, transactionDate, mode: "add" });
  if (validationError) {
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: validationError }), transactionAddRedirectExtras(form, { err: validationError }, "error")));
  }
  const requestId = abTransactionRequestId(form.get("request_id")) || crypto.randomUUID();
  try {
    const isManager = access.admin || ["owner", "admin"].includes(access.role);
    const requestedUserId = String(form.get("user_id") || "").trim();
    if (access.admin && !requestedUserId) {
      const error = "지출자를 선택하세요. 관리자 계정은 지출자로 자동 지정되지 않습니다.";
      return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: error }), transactionAddRedirectExtras(form, { err: error }, "error")));
    }
    if (isManager && requestedUserId) {
      const members = await fetchHouseholdMembers(env, householdId);
      if (!activeSpenderExists(members, requestedUserId)) {
        const error = "선택한 지출자가 이 가계부의 참여자가 아닙니다.";
        return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: error }), transactionAddRedirectExtras(form, { err: error }, "error")));
      }
    }
    const rawText = String(form.get("raw_text") || "").trim();
    const memoText = String(form.get("memo") || "").trim();
    const manualClass = await resolveManualInputClassification(env, householdId, txType, {
      raw_text: rawText,
      memo: memoText,
      category: String(form.get("category") || "").trim(),
      payment_method: String(form.get("payment_method") || "").trim(),
      manual_category: form.get("quick_manual_category") === "1",
      manual_payment: form.get("quick_manual_payment") === "1",
      // V22.9.80 T-18: 빠른 입력이 문장에서 채운 메모("0")는 분류 판정에 다시 넣지 않는다(표식이 없으면 예전처럼 넣는다).
      manual_memo: form.get("quick_manual_memo") === null ? undefined : form.get("quick_manual_memo") === "1",
    });
    const savedTransaction = await createManualTransaction(env, {
      household_id: householdId,
      type: txType,
      transaction_date: transactionDate,
      amount,
      category: manualClass.category,
      memo: memoText,
      payment_method: manualClass.payment_method,
      user_id: isManager ? (requestedUserId || access.userId) : access.userId,
      source: access.admin ? "web_admin" : "web_user",
      raw_text: rawText,
    }, { requestId, preserveEmptyCategory: form.get("quick_manual_category") === "1" && manualClass.category === "", autoMemo: form.get("quick_manual_memo") === "0" && rawText !== "" });
    if (savedTransaction?.__idempotent_replay && !savedTransaction.__replay_same) throw Object.assign(new Error("transaction_request_conflict"), { code: "transaction_request_conflict" });
    const msg = savedTransaction?.__idempotent_replay ? "already_saved" : savedTransaction?.__duplicate_skipped ? "duplicate_skipped" : "added";
    let balert = "";
    try {
      if (txType !== "income" && householdId) {
        const savedCategory = manualClass.category;
        // V22.9.37 감사 D9: 예산 안내는 보고 있던 달(폼의 month)이 아니라 기록한 날짜의 달 기준이다.
        const recordMonth = validMonth(String(transactionDate).slice(0, 7)) || month;
        const budgets = await fetchBudgets(env, householdId, recordMonth);
        const rowsNow = await fetchAdminRows(env, { month: recordMonth, householdId, type: "all" });
        balert = budgetAlertText(rowsNow, budgets, savedCategory);
      }
    } catch (_) {}
    const receipt = String(savedTransaction?.id || "") === requestId && !savedTransaction?.__duplicate_skipped
      ? { saved_rid: requestId, saved_qd: abTransactionRequestId(form.get("quick_draft_token")) } : {};
    // V22.9.87 T-16: 로그인 사용자(관리자 세션 아님)가 이번 요청으로 새로 만든 기록이면(msg=added — 다시 보낸 요청의 already_saved 는 아니다)
    // 저장 알림의 실행 취소 표(60초)를 함께 싣는다. 만들 수 없으면(비밀 없음·오류) 빈 값이고, 화면은 단추 대신 수정·삭제 화면 링크를 둔다.
    // 표는 서명을 다시 확인하는 /my/undo 만 받는다.
    const undo = msg === "added" && receipt.saved_rid && !access.admin && access.userId
      ? await makeQuickUndoTicket(env, { row: savedTransaction, householdId, userId: access.userId }).catch(() => "") : "";
    const saved = { msg, ...receipt, ...(undo ? { undo } : {}), ...(balert ? { balert } : {}) };
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { msg }), transactionAddRedirectExtras(form, saved, "success")));
  } catch (err) {
    rememberOpsEvent({ kind: "transaction_create_failed", severity: "warn", path: "/admin/transactions", method: "POST", detail: safeError(err) });
    const message = isUncertainStorageWrite(err) ? "db_write_unknown" : err?.code === "transaction_request_conflict" ? "request_conflict" : "거래내역을 저장하지 못했습니다. 기존 데이터는 변경되지 않았습니다.";
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: message, rid: requestId }), transactionAddRedirectExtras(form, { err: message, rid: requestId }, "error")));
  }
}

// V22.9.155 Codex 처음 검토(P1): 관리자 세션의 기록 하나 수정·삭제는 기록 행의 가계부로 처리해, 가계부 A 화면의 폼에 B 의 기록 id 가 들어가면(오래 열어 둔
// 화면·손으로 만든 요청) B 의 기록을 고치거나 지웠다. 이제 폼의 숨은 household_id(서로 다른 값 여럿·빈 값은 안 됨)가 그 기록의 가계부와 같을 때만 한다.
// 사용자 세션은 그대로다(그 기록의 가계부에서 본 역할로 판단). 거절하면 아무것도 쓰지 않는다.
// Codex 재검토(P1): 관리자에게는 기록이 없을 때와 다른 가계부의 기록일 때를 같은 답(같은 안내·같은 복귀 주소)으로 돌려 둘을 가를 수 없게 한다 — 예전에는
// 없는 기록이 안내 없이 로그인이 풀린 쓰기처럼 넘어갔다. 가계부 칸이 비면 두 처리기 모두 예전 안내 ‘가계부를 선택하세요.’.
// Codex 재검토(P2): 폼의 가계부 칸은 formHouseholdChoiceV229155 로 한 번만 정해 확인·저장·복귀에 같이 쓴다(빠른 기록·일괄도 같은 값) — 예전에는 처리기마다
// 첫 값을 따로 읽어 [빈 값, A]·[A, 빈 값]·[A, B] 가 처리기마다 갈렸다. 서로 다른 값이 둘 이상이면 어떤 쓰기도 하지 않는다.
const ADMIN_RECORD_SCOPE_ERROR_V229155 = "지금 고른 가계부에서 이 기록을 찾지 못해 처리하지 않았습니다. 화면을 새로고침해 주세요.";
const FORM_HOUSEHOLD_MANY_ERROR_V229155 = "가계부가 둘 이상 실려 처리하지 않았습니다. 화면을 새로고침해 주세요.";
// 폼의 가계부 칸(공백을 뗀 서로 다른 값): 정확히 하나면 id, 없으면 "", 둘 이상이면 many(id 는 ""). 정상 화면은 늘 하나를 보낸다.
function formHouseholdChoiceV229155(form) {
  const ids = [...new Set(form.getAll("household_id").map((value) => String(value || "").trim()).filter(Boolean))];
  return { id: ids.length === 1 ? ids[0] : "", many: ids.length > 1 };
}
function adminRecordScopeMismatchV229155(householdId, targetRow) {
  return !targetRow || !householdId || householdId !== String(targetRow.household_id || "");
}

async function handleAdminDeleteTransaction(request, env) {
  const wantsJson = wantsTransactionDeleteJson(request);
  const form = await request.formData();
  const id = String(form.get("id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const householdChoice = formHouseholdChoiceV229155(form);
  const householdId = householdChoice.id;
  if (wantsJson && (!id || !householdId || id.length > 120 || householdId.length > 120)) {
    return jsonResponse({ ok: false, error: "invalid_scope", message: "가계부와 거래 ID를 확인해 주세요." }, 400);
  }
  if (householdChoice.many) return redirectResponse(returnLocation(form, transactionReturnFallback(month, "", { err: FORM_HOUSEHOLD_MANY_ERROR_V229155 }), { err: FORM_HOUSEHOLD_MANY_ERROR_V229155 }));
  const targetRow = await fetchTransactionRowById(env, id, TX_DELETE_GUARD_SELECT_V229104);
  const rowHousehold = String(targetRow?.household_id || householdId || "");
  const access = await resolveTransactionAccess(request, env, rowHousehold);
  const isManager = access.admin || ["owner", "admin"].includes(access.role);
  // V22.9.135 N-2(운영자 2026-11-21 — ‘구성원 누구나’): 구성원도 이 기록의 가계부에서 쓰기 권한이 있으면 다른 사람의 기록을 고치고 지운다(canManageMyRecord —
  // 예전에는 지출자 = 나인 기록만). access 는 이 기록의 가계부에서 본 역할이다. ‘기록만’ 정책은 아래에서 따로 막는다.
  const recordAllowed = !!targetRow && !!access.userId && canManageMyRecord(access.role, targetRow, access.userId);
  if (wantsJson) {
    if (!access.admin && !access.userId) return jsonResponse({ ok: false, error: "unauthorized", message: "로그인이 만료되었습니다. 다시 로그인해 주세요." }, 401);
    if (access.lookupFailed) return jsonResponse({ ok: false, error: "role_check_failed", message: access.lookupMessage }, 503);
    if (!access.ok) return jsonResponse({ ok: false, error: "forbidden", message: "이 기록을 삭제할 권한이 없습니다." }, 403);
    if (!targetRow || rowHousehold !== householdId) return jsonResponse({ ok: false, error: "record_not_found", message: "이 가계부에서 기록을 찾지 못했습니다." }, 404);
    if (!isManager && !recordAllowed) return jsonResponse({ ok: false, error: "forbidden", message: "이 기록을 삭제할 권한이 없습니다." }, 403);
  }
  // 관리자: 없는 기록·다른 가계부의 기록 = 같은 거절(아래 공통 거절보다 먼저 — 그 길은 없는 기록을 로그인 풀림 넘김으로 보냈다).
  if (access.admin && adminRecordScopeMismatchV229155(householdId, targetRow)) {
    if (wantsJson) return jsonResponse({ ok: false, error: "record_not_found", message: "이 가계부에서 기록을 찾지 못했습니다." }, 404);
    const scopeError = householdId ? ADMIN_RECORD_SCOPE_ERROR_V229155 : "가계부를 선택하세요.";
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: scopeError }), { err: scopeError }));
  }
  if (!access.ok || !targetRow || (!isManager && !recordAllowed)) {
    if (!access.admin && access.userId) { const denied = transactionDenialCode(access, { row: targetRow, householdId }); return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: denied }), { err: denied })); }
    return redirectResponse(signedOutWriteRedirect(form));
  }
  // V22.9.43: 구성원 권한이 ‘기록만’이면 누구의 기록이든(자기 기록이어도) 지우지 못한다(소유자·관리자는 그대로).
  if (!isManager) {
    const policyError = await memberRecordChangeError(env, access.role, rowHousehold);
    if (policyError) return wantsJson ? jsonResponse({ ok: false, error: "record_policy_denied", message: memberRecordChangeMessage(policyError) }, 403) : redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: policyError }), { err: policyError }));
  }
  const validationError = validateRecordFormFields({ id, mode: "delete" });
  if (validationError) {
    if (wantsJson) return jsonResponse({ ok: false, error: "invalid_record", message: validationError }, 400);
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: validationError }), { err: validationError }));
  }
  try {
    // V22.9.104 J-9: 구성원 삭제는 위에서 읽은 일곱 칸(지출자 포함)이 그대로일 때만 지운다(조건부 삭제 함수, 감사 삭제 함수 대신 — DB 요청 수 같음).
    // 그 사이 관리자가 지출자를 바꾸거나 다른 사람이 고쳤으면 지우지 않고 충돌로 알린다. 소유자·관리자·관리자 세션은 예전 그대로다.
    const result = isManager
      ? await deleteTransactionWithAudit(env, id, rowHousehold, { actorUserId: access.userId || null, actorKind: access.admin ? "admin" : "user" })
      : await deleteTransactionIfUnchangedResultV229104(env, targetRow, rowHousehold, { actorUserId: access.userId || null, actorKind: "user" });
    if (!isManager && result?.changed === true && result?.deleted !== true) {
      rememberOpsEvent({ kind: "record_edit_conflict", severity: "info", path: "/admin/delete", method: "POST", detail: "delete_changed" });
      if (wantsJson) return jsonResponse({ ok: false, error: "record_delete_failed", conflict: "record_edit_conflict", message: RECORD_EDIT_CONFLICT_MESSAGE_V229104 }, 409);
      return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: "record_edit_conflict" }), { err: "record_edit_conflict" }));
    }
    if (!result || result.deleted !== true || String(result.id || "") !== id) {
      const error = new Error("transaction_delete_confirmation_missing");
      error.uncertain_write = true;
      throw error;
    }
    // V22.9.90(사용자 피드백 2026-10-30): 로그인 사용자(관리자 세션 아님)가 지운 기록이면 ‘되돌리기’ 표(60초, /my/restore 만 받음)를
    // 돌아갈 주소의 restore 에 싣는다(T-16 실행 취소 표 undo 와 같은 방식). 홈 알림이 그 표로 ‘되돌리기’ 단추를 그린다. 만들지 못하면(비밀 없음·오류)
    // 싣지 않고, 돌아갈 주소에 남아 있던 앞선 삭제의 표도 지운다(단추가 다른 기록을 되살리지 않게).
    // V22.9.94 C-4: 표는 이 삭제가 남긴 감사 기록 번호를 함께 싣는다(그 삭제 한 번만 되돌린다). 번호를 읽지 못하면 표를 싣지 않는다.
    let restoreTicket = "";
    if (!access.admin && access.userId) {
      const auditId = await fetchDeleteAuditIdV22994(env, { transactionId: id, householdId: rowHousehold, userId: access.userId }).catch(() => "");
      restoreTicket = auditId ? await makeDeleteRestoreTicket(env, { transactionId: id, householdId: rowHousehold, userId: access.userId, auditId }).catch(() => "") : "";
    }
    const returned = new URL(returnLocation(form, transactionReturnFallback(month, householdId, { msg: "deleted" }), { msg: "deleted" }), "https://dummy.local");
    returned.searchParams.delete("restore");
    if (restoreTicket) returned.searchParams.set("restore", restoreTicket);
    const location = returned.pathname + returned.search + returned.hash;
    if (wantsJson) return jsonResponse({ ok: true, deleted: true, transaction_id: id, household_id: rowHousehold, location });
    return redirectResponse(location);
  } catch (err) {
    rememberOpsEvent({ kind: "transaction_delete_failed", severity: "warn", path: "/admin/transactions/delete", method: "POST", detail: safeError(err) });
    const uncertain = isUncertainStorageWrite(err);
    const message = uncertain ? "삭제 결과를 확인하지 못했습니다. 같은 기록을 다시 삭제하지 말고 목록에서 확인해 주세요." : "거래내역을 삭제하지 못했습니다. 기존 기록은 유지됩니다.";
    if (wantsJson) return jsonResponse({ ok: false, error: uncertain ? "db_write_unknown" : "record_delete_failed", uncertain, message }, 503);
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: message }), { err: message }));
  }
}

// V22.8.86 통합 작업지시서 4.5. 카드에서 뺀 수정 폼을 돌려주는 자리.
// 두 가지 얼굴을 가진다: fragment=1 이면 <form> 만, 아니면 링크로 도달하는 온전한 화면.
// 후자가 있어야 JS 가 없거나 늦어도 수정·삭제에 도달할 수 있다(점진적 향상).
// 권한 판정은 handleAdminUpdateTransaction 과 같은 식을 쓴다 — 여기서 느슨해지면
// 폼을 못 받게 하는 것이 아니라 남의 기록 내용을 보여 주게 된다.
async function handleTransactionEditPage(request, env, url) {
  const id = String(url.searchParams.get("id") || "").trim();
  const wantsFragment = url.searchParams.get("fragment") === "1";
  const targetRow = await fetchTransactionRowById(env, id);
  const rowHousehold = String(targetRow?.household_id || "");
  const access = await resolveTransactionAccess(request, env, rowHousehold);
  const isManager = access.admin || ["owner", "admin"].includes(access.role);
  // V22.9.135 N-2(운영자 2026-11-21 — ‘구성원 누구나’): 구성원도 이 기록의 가계부에서 쓰기 권한이 있으면 다른 사람의 기록을 고치고 지운다(canManageMyRecord —
  // 예전에는 지출자 = 나인 기록만). access 는 이 기록의 가계부에서 본 역할이다. ‘기록만’ 정책은 아래에서 따로 막는다.
  const recordAllowed = !!targetRow && !!access.userId && canManageMyRecord(access.role, targetRow, access.userId);
  const month = validMonth(String(targetRow?.transaction_date || "").slice(0, 7)) || currentMonthKst();
  const fallbackPath = `/app?month=${encodeURIComponent(month)}${rowHousehold ? `&household_id=${encodeURIComponent(rowHousehold)}` : ""}`;
  const backTo = safeUserReturnPath(url.searchParams.get("return_to") || "", fallbackPath);

  if (!access.ok || !targetRow || (!isManager && !recordAllowed)) {
    const denied = access.lookupMessage || "이 기록을 수정할 권한이 없습니다.";
    if (wantsFragment) {
      // 조각 요청에는 리다이렉트가 쓸모없다. 슬롯에 그대로 넣을 수 있는 문장을 준다.
      return new Response(`<p class="v8-editError">${escapeHtml(denied)}</p>`, {
        status: access.lookupFailed ? 503 : 403,
        headers: { ...HTML_HEADERS },
      });
    }
    if (!access.admin && access.userId) {
      const target = new URL(backTo, "https://accountbook.local");
      // V22.9.80 T-34: 돌아가는 화면(홈)은 코드만 안내로 바꾼다 — 조각용 문장(denied)을 주소에 싣지 않는다. 이 화면의 권한은 기록이 속한 가계부(rowHousehold)로 판정했으므로 그 가계부를 범위로 쓴다.
      target.searchParams.set("err", transactionDenialCode(access, { row: targetRow, householdId: rowHousehold }));
      return redirectResponse(`${target.pathname}${target.search}`);
    }
    return redirectResponse(`/my?return_to=${encodeURIComponent(backTo)}`);
  }
  // V22.9.43: 구성원 권한이 ‘기록만’이면 누구의 기록이든(자기 기록이어도) 수정 폼을 주지 않는다(소유자·관리자는 그대로).
  if (!isManager) {
    const policyError = await memberRecordChangeError(env, access.role, rowHousehold);
    if (policyError) {
      const message = memberRecordChangeMessage(policyError);
      if (wantsFragment) return new Response(`<p class="v8-editError">${escapeHtml(message)}</p>`, { status: 403, headers: { ...HTML_HEADERS } });
      const target = new URL(backTo, "https://accountbook.local");
      target.searchParams.set("err", policyError);
      return redirectResponse(`${target.pathname}${target.search}`);
    }
  }

  // 권한 판정용 조회(fetchTransactionRowById)는 id·가계부·지출자 세 칸만 가져온다. 운영 DB 는 요청한 칸만
  // 돌려주므로 그 행으로 폼을 그리면 금액·날짜·분류가 빈 폼이 되고, 그대로 저장하면 기록을 덮어쓴다.
  // 그래서 폼은 같은 가계부 범위의 전체 행으로 그린다(V22.9.33 감사 T1).
  const [{ members, categoryNames }, editRow] = await Promise.all([
    fetchMembersWithCategoryNamesV229173(env, rowHousehold),
    getTransactionForUserEdit(env, id, rowHousehold),
  ]);
  if (!editRow) {
    const missing = "기록을 찾지 못했습니다. 화면을 새로고침해 주세요.";
    if (wantsFragment) return new Response(`<p class="v8-editError">${escapeHtml(missing)}</p>`, { status: 404, headers: { ...HTML_HEADERS } });
    return redirectResponse(backTo);
  }
  // V22.9.90: 로그인 사용자(관리자 세션 아님)가 지우면 돌아간 홈에 ‘되돌리기’가 있다(handleAdminDeleteTransaction 의 restore 표). 그때만 묻지 않고 바로 지운다.
  const formHtml = renderV8TxEditForm(editRow, backTo, members, isManager, { restorableDelete: !access.admin && !!access.userId });
  if (wantsFragment) {
    // 개인 기록이므로 캐시에 남기지 않는다.
    return new Response(formHtml, {
      status: 200,
      headers: { ...HTML_HEADERS },
    });
  }

  // V22.9.34 감사 T1b: 제목 아래 설명도 권한 판정용 좁은 행이 아니라 전체 행으로 쓴다(예전에는 늘 "기록").
  const memo = editRow.memo || editRow.raw_text || "기록";
  const title = escapeHtml(appName(env));
  // V22.9.79 V44 F-3: 온전한 수정 화면은 폼의 분류·결제수단 칸이 가리키는 제안 목록(datalist)을 폼 뒤에 함께 싣는다(조각에는 싣지 않는다).
  // V22.9.79 F-4: 이 화면은 홈 스타일시트(.v8-edit 격자)를 받지 않아 긴 표시 이름이 든 지출자 select 가 폼 밖(R=620 @360px)으로 나갔다. 폼·라벨을 한 열 격자(minmax(0,1fr))로 두고 입력칸이 줄어들게 한다.
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>기록 수정 · ${title}</title><style>.wrap{max-width:640px;margin:0 auto;padding:16px}.txEditHead{margin:0 0 12px}.txEditHead h1{font-size:20px;margin:0 0 4px}.txEditBack{display:inline-flex;min-height:44px;align-items:center}.v8-edit,.v8-edit-field{display:grid;gap:8px;grid-template-columns:minmax(0,1fr)}.v8-edit-field>span{font-size:12px;font-weight:800}.v8-edit select,.v8-edit input{min-width:0;max-width:100%;width:100%}</style></head><body>${renderUnifiedNav("transactions", { role: access.role })}<main class="wrap" id="main"><section class="txEditHead"><h1>기록 수정</h1><p class="muted">${escapeHtml(String(targetRow.transaction_date || ""))} · ${escapeHtml(memo)}</p></section><section class="card">${formHtml}${renderTxEditSuggestionLists(editRow, categoryNames)}</section><p><a class="txEditBack" href="${escapeHtml(backTo)}">돌아가기</a></p></main></body></html>`);
}

async function handleAdminUpdateTransaction(request, env) {
  const form = await request.formData();
  const id = String(form.get("id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const householdChoice = formHouseholdChoiceV229155(form);
  const householdId = householdChoice.id;
  if (householdChoice.many) return redirectResponse(returnLocation(form, transactionReturnFallback(month, "", { err: FORM_HOUSEHOLD_MANY_ERROR_V229155 }), { err: FORM_HOUSEHOLD_MANY_ERROR_V229155 }));
  const targetRow = await fetchTransactionRowById(env, id);
  const rowHousehold = String(targetRow?.household_id || householdId || "");
  const access = await resolveTransactionAccess(request, env, rowHousehold);
  const isManager = access.admin || ["owner", "admin"].includes(access.role);
  // V22.9.135 N-2(운영자 2026-11-21 — ‘구성원 누구나’): 구성원도 이 기록의 가계부에서 쓰기 권한이 있으면 다른 사람의 기록을 고치고 지운다(canManageMyRecord —
  // 예전에는 지출자 = 나인 기록만). access 는 이 기록의 가계부에서 본 역할이다. ‘기록만’ 정책은 아래에서 따로 막는다.
  const recordAllowed = !!targetRow && !!access.userId && canManageMyRecord(access.role, targetRow, access.userId);
  // 관리자: 없는 기록·다른 가계부의 기록 = 같은 거절(아래 공통 거절보다 먼저). 가계부 칸이 비면 예전 안내(아래 입력 확인과 같은 ‘가계부를 선택하세요.’)를
  // 그대로 쓴다 — 거절하고 아무것도 쓰지 않는 것은 같다.
  if (access.admin && adminRecordScopeMismatchV229155(householdId, targetRow)) {
    const scopeError = householdId ? ADMIN_RECORD_SCOPE_ERROR_V229155 : "가계부를 선택하세요.";
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: scopeError }), { err: scopeError }));
  }
  if (!access.ok || !targetRow || (!isManager && !recordAllowed)) {
    if (!access.admin && access.userId) { const denied = transactionDenialCode(access, { row: targetRow, householdId }); return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: denied }), { err: denied })); }
    return redirectResponse(signedOutWriteRedirect(form));
  }
  // V22.9.43: 구성원 권한이 ‘기록만’이면 누구의 기록이든(자기 기록이어도) 고치지 못한다(소유자·관리자는 그대로).
  if (!isManager) {
    const policyError = await memberRecordChangeError(env, access.role, rowHousehold);
    if (policyError) return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: policyError }), { err: policyError }));
  }
  const typeValues = form.getAll("type").map((v) => String(v || "").trim()).filter(Boolean);
  // V22.9.34 감사 SIM-1: 같은 폼에 서로 다른 type 이 함께 오면(필터 hidden 칸 등) 어느 쪽도 고르지 않고 저장하지 않는다.
  if (new Set(typeValues.map(normalizeTransactionType)).size > 1) return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: "ambiguous_field" }), { err: "ambiguous_field" }));
  // V22.9.181 A2-03·A7-13: 빈 채로 보낸 날짜는 거절한다 — 예전에는 지난 기록이 오늘로 옮겨졌다. 날짜 칸이 없는 요청은 아래 submitted 에 넣지 않아 원래 날짜 그대로다.
  const transactionDate = String(form.get("transaction_date") ?? formatDate(nowKstDate())).trim();
  const amount = readTransactionAmount(form);
  const validationError = validateRecordFormFields({ id, householdId, amount, transactionDate, mode: "update" });
  if (validationError) {
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: validationError }), { err: validationError }));
  }
  const requestedUserId = String(form.get("user_id") || "").trim();
  if (access.admin && !requestedUserId) {
    const error = "지출자를 선택하세요. 기존 지출자를 유지하려면 현재 참여자를 다시 선택하세요.";
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: error }), { err: error }));
  }
  let members = [], categoryNames = [];
  if (isManager && requestedUserId) {
    ({ members, categoryNames } = await fetchMembersWithCategoryNamesV229173(env, rowHousehold));
    if (!activeSpenderExists(members, requestedUserId)) {
      const error = "선택한 지출자가 이 가계부의 참여자가 아닙니다.";
      return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: error }), { err: error }));
    }
  }
  // V22.9.34 proto (B14): only the fields present in the form are candidates, and with orig_* only the ones the user changed.
  const submitted = Object.create(null);
  if (typeValues.length) submitted.type = typeValues[typeValues.length - 1];
  if (form.has("transaction_date")) submitted.transaction_date = transactionDate;
  submitted.amount = amount;
  for (const key of ["category", "memo", "payment_method"]) if (form.has(key)) submitted[key] = String(form.get(key) || "").trim();
  if (isManager && requestedUserId) submitted.user_id = requestedUserId;
  const original = form.has("orig_amount") ? Object.fromEntries(AB_EDIT_FIELDS.filter((key) => form.has(`orig_${key}`)).map((key) => [key, String(form.get(`orig_${key}`) || "")])) : null;
  let lease = null;
  try {
    lease = await claimOperationLease(env, { key: `transaction-edit:${id}`, owner: operationLeaseOwner("transaction-edit"), leaseSeconds: 30 });
    const back = (extra) => redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, extra), extra));
    if (!lease.acquired) return back({ err: "edit_busy" });
    let current = await getTransactionForUserEdit(env, id, rowHousehold);
    if (!current) return back({ err: "record_not_found" });
    // V22.9.94 C-9(외부 검토): 이 잠금(transaction-edit)은 이 경로끼리만 막는다 — 카카오 수정·/my/update·관리 API 는 잡지 않아서, 위에서 읽은 뒤·아래에서
    // 저장하기 전에 그쪽 저장이 끼어들면 예전에는 조건 없는 감사 RPC 가 그 값을 덮어쓰고 ‘수정했습니다’라고 했다. 이제 저장은 바꾸는 칸의 읽은 값을 건 조건부
    // 저장(updateTransactionIfUnchangedV22994)이다. 0행이면 지금 값으로 다시 계획한다: 같은 칸이 다르게 바뀌었으면 충돌 화면(409), 다른 칸만 바뀌었거나
    // 같은 값이 됐으면 내 칸만 다시 저장한다(세 번까지, 그래도 엇갈리면 edit_conflict). 기준 값은 폼의 orig_* 이고, 없는 칸은 처음 읽은 값이다.
    const baseline = { ...Object.fromEntries(AB_EDIT_FIELDS.map((key) => [key, String(current[key] ?? "")])), ...(original || {}) };
    // V22.9.104 J-9(Codex 검토 V102): 구성원(소유자·관리자 아님)은 자기 기록만 고친다(V22.9.134 까지 — 아래 V22.9.135 줄). 권한은 맨 위 첫 읽기(targetRow)로 봤고 구성원은 지출자 칸을 바꾸지
    // 않으므로, 그 뒤 이 읽기까지 또는 아래 저장 전에 관리자가 지출자를 바꾸면 구성원의 금액·메모가 이제 남의 기록이 된 행에 들어갔다. 이 읽기로 다시 보고,
    // 저장에도 ‘지출자 = 나’ 조건을 건다(requireUserId — 같은 PATCH 의 조건이라 요청 수는 그대로). 바뀌었으면 저장하지 않고, 수정 폼 대신 입력한 값을 글로
    // 남긴 안내(409)를 보인다(이제 남의 기록이라 다시 고칠 폼을 주지 않는다).
    // V22.9.135 N-2: 구성원도 다른 사람의 기록을 고치므로 조건은 ‘지출자 = 나’ 가 아니라 ‘지출자 = 맨 위에서 읽은 사람’ 이다(그사이 지출자가 바뀌었으면
    // 예전처럼 저장하지 않고 409 안내 — 다른 사람의 기록이 늘 거절되지 않게 한다). 소유자·관리자는 그대로 조건이 없다.
    const requireUserId = isManager ? "" : String(targetRow.user_id || "");
    const spenderChanged = (row) => {
      rememberOpsEvent({ kind: "record_edit_conflict", severity: "info", path: "/admin/update", method: "POST", detail: "spender_changed" });
      const backTo = safeUserReturnPath(String(form.get("return_to") || ""), `/app?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(rowHousehold)}`);
      return htmlResponse(renderTransactionSpenderChangedHtmlV229104(env, row, abEditTypedChangesV229104(submitted, baseline), backTo), 409);
    };
    if (requireUserId && String(current.user_id || "") !== requireUserId) return spenderChanged(current);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const plan = planTransactionEdit(current, submitted, baseline);
      if (plan.conflicts.length) {
        if (!members.length) ({ members, categoryNames } = await fetchMembersWithCategoryNamesV229173(env, rowHousehold));
        const backTo = safeUserReturnPath(String(form.get("return_to") || ""), `/app?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(rowHousehold)}`);
        return htmlResponse(renderTransactionEditConflictHtml(env, current, plan.conflicts, backTo, members, isManager, categoryNames), 409);
      }
      if (!Object.keys(plan.patch).length) return back({ msg: "updated" });
      const outcome = await updateTransactionIfUnchangedV22994(env, id, plan.patch, current, { householdId: rowHousehold, actorUserId: access.userId || null, actorKind: access.admin ? "admin" : "user", path: "/admin/update", requireUserId });
      if (outcome.status === "updated") return back({ msg: "updated" });
      if (outcome.status === "missing") return back({ err: "record_not_found" });
      if (outcome.status === "spender_changed") return spenderChanged(outcome.row);
      current = outcome.row;
    }
    return back({ err: "edit_conflict" });
  } catch (err) {
    rememberOpsEvent({ kind: "transaction_update_failed", severity: "warn", path: "/admin/transactions/update", method: "POST", detail: safeError(err) });
    // V22.9.80 T-12: 환불 연결 보호 트리거가 막은 수정은 ‘수정하지 못했다’가 아니라 이유별 코드로 돌려보낸다(formatMessage 표).
    // V22.9.119 O-1 후속(독립 검토 G): 운영 유니크 인덱스(같은 날·같은 문장·같은 금액의 내 카카오 기록)가 거절한 수정은 다시 해도 같다.
    const message = isUncertainStorageWrite(err) ? "edit_unknown" : refundLinkLockedCode(err) || (isKakaoRequestUniqueConflictV229119(err) ? "record_same_kakao_text" : "record_update_failed");
    return redirectResponse(returnLocation(form, transactionReturnFallback(month, householdId, { err: message }), { err: message }));
  } finally {
    if (lease) await releaseOperationLease(env, lease);
  }
}

const AB_EDIT_FIELDS = ["type", "transaction_date", "amount", "category", "memo", "payment_method", "user_id"];
const AB_EDIT_LABELS = { type: "구분", transaction_date: "날짜", amount: "금액", category: "분류", memo: "내용", payment_method: "결제수단", user_id: "지출자" };

function abEditValue(field, value) {
  if (field === "amount") return parseFormAmountValue(value);
  if (field === "type") return normalizeTransactionType(value);
  return String(value ?? "").trim();
}

function planTransactionEdit(current = {}, submitted = {}, original = null) {
  const patch = Object.create(null);
  const conflicts = [];
  for (const field of AB_EDIT_FIELDS) {
    if (!Object.hasOwn(submitted, field)) continue;
    const next = abEditValue(field, submitted[field]);
    const now = abEditValue(field, current[field]);
    if (original && Object.hasOwn(original, field)) {
      const before = abEditValue(field, original[field]);
      if (next === before) continue;
      if (now !== before && now !== next) { conflicts.push({ field, label: AB_EDIT_LABELS[field], now, before, next }); continue; }
      if (now !== next) patch[field] = next;
    } else if (now !== next) {
      patch[field] = next;
    }
  }
  return { patch, conflicts };
}

// V22.9.104 J-9: 구성원이 이 폼으로 바꾸려던 칸(기준 값과 다른 칸)과 입력한 값. 지출자가 바뀌어 저장하지 못했을 때 안내에 글로 남긴다.
function abEditTypedChangesV229104(submitted = {}, baseline = {}) {
  return AB_EDIT_FIELDS
    .filter((field) => Object.hasOwn(submitted, field) && abEditValue(field, submitted[field]) !== abEditValue(field, baseline[field]))
    .map((field) => ({ field, label: AB_EDIT_LABELS[field], next: abEditValue(field, submitted[field]) }));
}

// V22.9.104 J-9: 저장 전에 지출자가 바뀐 기록의 안내. 수정 폼은 주지 않고(지금 기록을 새로고침해 다시 보고 고치게), 입력한 값은 잃지 않게 글로 보인다.
// (V22.9.135 부터 구성원도 같은 가계부의 남의 기록을 고치므로 이 안내는 ‘이제 남의 기록’ 이 아니라 ‘그 사이 지출자가 바뀜’ 일 때다.)
function renderTransactionSpenderChangedHtmlV229104(env, row = {}, typed = [], backTo = "/app") {
  const shown = (c) => c.field === "amount" ? `${numberWithCommas(c.next)}원` : c.field === "type" ? (c.next === "income" ? "수입" : "지출") : (c.next || "(비어 있음)");
  const person = row?.type === "income" ? "수입자" : "지출자";
  const kept = typed.length
    ? `<p>내가 입력한 값은 저장하지 않았어요. 필요하면 아래 값을 옮겨 적어 주세요.</p><ul>${typed.map((c) => `<li><b>${escapeHtml(c.label)}</b> ${escapeHtml(shown(c))}</li>`).join("")}</ul>`
    : "";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>기록 수정 · ${escapeHtml(appName(env))}</title></head><body><main class="wrap" id="main"><section class="txEditHead"><h1>기록 수정</h1><div class="error" role="alert" data-ab-edit-conflict="spender_changed"><b>다른 사람이 이 기록을 먼저 바꿨어요.</b> 새로고침한 뒤 다시 확인해 주세요.<p>그 사이 이 기록의 ${person}가 바뀌어 저장하지 않았어요.</p>${kept}</div></section><p><a class="txEditBack" href="${escapeHtml(backTo)}">돌아가기</a></p></main></body></html>`;
}

function abEditOriginalFields(t = {}) {
  return AB_EDIT_FIELDS.map((field) => `<input type="hidden" name="orig_${field}" value="${escapeHtml(field === "type" ? (t.type === "income" ? "income" : "expense") : String(t[field] ?? ""))}"/>`).join("");
}

function renderTransactionEditConflictHtml(env, current, conflicts, backTo, members, isManager, categoryNames = []) {
  const shown = (c) => c.field === "amount" ? `${numberWithCommas(c.now)}원` : c.field === "type" ? (c.now === "income" ? "수입" : "지출") : (c.now || "(비어 있음)");
  const typed = (c) => c.field === "amount" ? `${numberWithCommas(c.next)}원` : c.field === "type" ? (c.next === "income" ? "수입" : "지출") : (c.next || "(비어 있음)");
  const rows = conflicts.map((c) => `<li><b>${escapeHtml(c.label)}</b> 지금 값 ${escapeHtml(shown(c))} · 내가 입력한 값 ${escapeHtml(typed(c))}</li>`).join("");
  // V22.9.79 V44 F-3: 충돌 안내의 수정 폼도 같은 제안 목록을 가진다.
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>기록 수정 · ${escapeHtml(appName(env))}</title></head><body><main class="wrap" id="main"><section class="txEditHead"><h1>기록 수정</h1><div class="error" role="alert"><b>다른 곳에서 이 기록이 먼저 바뀌었어요.</b> 저장하지 않았어요. 지금 값을 확인하고 다시 저장해 주세요.<ul>${rows}</ul></div></section><section class="card">${renderV8TxEditForm(current, backTo, members, isManager)}${renderTxEditSuggestionLists(current, categoryNames)}</section><p><a class="txEditBack" href="${escapeHtml(backTo)}">돌아가기</a></p></main></body></html>`;
}

async function handleAdminHouseholdCreate(request, env) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const form = await request.formData();
  const name = String(form.get("name") || "").trim().slice(0, 80) || "새 가계부";
  // V22.9.126 FC-27i: 저장 실패가 500 안전모드 화면으로 떨어졌다. 이름 저장(D-27)처럼 실패를 알리고 같은 화면으로 돌아간다.
  try {
    await supabase(env, "/rest/v1/households", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ name, invite_code: makeInviteCode() }),
    });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_household_create_failed", severity: "warn", path: "/admin/household/create", method: "POST", detail: safeError(err) });
    return redirectResponse(`/households?err=${isUncertainStorageWrite(err) ? "db_write_unknown" : "household_create_failed"}`);
  }
  return redirectResponse("/households?msg=created");
}

async function handleAdminHouseholdUpdate(request, env) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const form = await request.formData();
  const id = String(form.get("id") || "").trim();
  const name = String(form.get("name") || "").trim().slice(0, 80);
  if (!id || !name) return redirectResponse("/households?err=missing");
  // V22.9.76 감사 D-27: 저장 실패가 500 안전모드 화면으로 떨어졌다. 실패를 알리고 기존 이름을 둔다.
  // V22.9.154 재검토 #5: 관리 화면 삭제는 가계부 잠금(household-settings-rmw:<표준 번호>) 안에서 이름을 다시 대 본 뒤 지운다. 이 예전 화면의 이름 바꾸기가
  // 잠금 없이 PATCH 하면 그 확인과 삭제 사이에 끼어 관리자가 확인한 이름을 바꿀 수 있었다. DB 에서 읽은 표준 번호로 같은 잠금을 잡고 바꾼다
  // (폼의 번호가 대문자여도 같은 잠금).
  try {
    const found = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(id)}&select=id&limit=1`, { method: "GET" });
    if (!Array.isArray(found)) throw new Error("household_source_invalid");
    const hid = String(found[0]?.id || "");
    if (!hid) throw new Error("household_not_found");
    await withHouseholdDatabaseLease(env, hid, async ({ assertFresh }) => {
      assertFresh();
      await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(hid)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ name }),
      });
    });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_household_update_failed", severity: "warn", path: "/admin/household/update", method: "POST", detail: safeError(err) });
    return redirectResponse(`/households?household_id=${encodeURIComponent(id)}&err=${isUncertainStorageWrite(err) ? "db_write_unknown" : "household_update_failed"}`);
  }
  return redirectResponse(`/households?household_id=${encodeURIComponent(id)}&msg=updated`);
}

async function handleAdminHouseholdRegenerate(request, env) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const form = await request.formData();
  const id = String(form.get("id") || "").trim();
  if (!id) return redirectResponse("/households?err=missing");
  // V22.9.126 FC-27i: 저장 실패가 500 안전모드 화면으로 떨어졌다. 실패를 알리고 기존 초대코드를 둔다.
  try {
    await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ invite_code: makeInviteCode() }),
    });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_household_regenerate_failed", severity: "warn", path: "/admin/household/regenerate", method: "POST", detail: safeError(err) });
    return redirectResponse(`/households?household_id=${encodeURIComponent(id)}&err=${isUncertainStorageWrite(err) ? "db_write_unknown" : encodeURIComponent("초대코드를 새로 만들지 못했습니다. 기존 초대코드는 그대로입니다. 잠시 후 다시 시도해 주세요.")}`);
  }
  return redirectResponse(`/households?household_id=${encodeURIComponent(id)}&msg=regenerated`);
}

async function handleAdminHouseholdDelete(request, env) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const form = await request.formData();
  const id = String(form.get("id") || "").trim();
  const confirmText = String(form.get("confirm_text") || "").trim();
  if (!id || confirmText !== "삭제") return redirectResponse(`/households?household_id=${encodeURIComponent(id)}&err=delete_confirm_required`);
  // V22.9.76 감사 G-2: 삭제가 거절되거나 실패하면 500 안전모드 대신 이유를 알린다.
  // V22.9.154 재검토 #7: 공용 삭제가 첫 잠금 전에 번호를 표준형으로 바꾸고, 정리가 남았을 때의 안내도 그 표준 번호로 한다(대문자로 온 번호도 같은 가계부).
  const hid = canonicalHouseholdIdV229154(id);
  let result;
  try {
    result = await purgeHouseholdData(env, hid, { opsPath: "/admin/household/delete" });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_household_delete_failed", severity: "error", path: "/admin/household/delete", method: "POST", detail: safeError(err) });
    const detail = String(err?.message || "");
    // V22.9.154 재검토 #27: 시작하지 않은 까닭(줄 수·범위·호출 몫)을 갈라 알린다.
    const refusal = householdPurgeRefusalCodeV229154(err);
    const code = /^(household_import_pending|household_import_busy)$/.test(detail) ? detail : refusal ? refusal : isUncertainStorageWrite(err) ? "db_write_unknown" : "household_delete_failed";
    return redirectResponse(`/households?household_id=${encodeURIComponent(id)}&err=${code}`);
  }
  // V22.9.154 재검토 #6·#8: 지운 뒤의 정리가 남았으면 관리 화면의 그 번호 주소로 보낸다 — ‘가계부는 지웠지만 정리하지 못한 줄이 남았어요’ 와 [남은 줄 정리] 단추.
  const pendingSteps = Array.isArray(result?.cleanupPending) ? result.cleanupPending : [];
  if (pendingSteps.length && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(hid)) {
    return redirectResponse(`/admin/households/${encodeURIComponent(hid)}?msg=${pendingSteps.every((step) => step === "admin_logs") ? "deleted_logs_left" : "deleted_cleanup_left"}`);
  }
  return redirectResponse("/households?msg=deleted");
}

// V22.9.154 재검토 #1: 역할 바꾸기·내보내기의 판정 자료 — 대상의 줄과 소유자 줄만 직접 읽는다. 예전에는 그 가계부의 참여자 줄 전체를 한 번에 읽어
// (서버가 1,000줄에서 자른다) 기존 소유자가 1,000줄 밖에 있으면 ‘다른 소유자 없음’ 으로 보고 둘째 소유자를 만들 수 있었다. 소유자 줄이 상한에 닿으면
// 다 읽었는지 알 수 없으니 판정하지 않는다(닫힌 쪽 — member_role_scope_too_large). 호출 수는 예전과 같다(한 번).
const MEMBER_ROLE_SCOPE_LIMIT_V229154 = 50;
async function fetchMemberRoleScopeV229154(env, householdId = "", userId = "") {
  const who = `user_id.eq.${encodeURIComponent(postgrestQuotedValueV22979(userId))}`;
  const rows = await supabase(env, `/rest/v1/household_members?select=household_id,user_id,role&household_id=eq.${encodeURIComponent(householdId)}&or=(${who},role.eq.owner)&order=user_id.asc&limit=${MEMBER_ROLE_SCOPE_LIMIT_V229154}`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("member_role_source_invalid");
  if (rows.length >= MEMBER_ROLE_SCOPE_LIMIT_V229154) throw new Error("member_role_scope_too_large");
  const targetRows = rows.filter((m) => String(m.user_id || "") === userId);
  const ownerIds = [...new Set(rows.filter((m) => String(m.role || "") === "owner").map((m) => String(m.user_id || "")).filter(Boolean))];
  return { targetRows, ownerIds };
}

// 잠금을 잡기 전에 대상이 이 가계부의 참여자인지 그 한 줄만 본다(예전에는 참여자 전체를 읽어 1,000줄 밖의 참여자를 ‘찾지 못했다’ 고 했다).
async function memberRowExistsV229154(env, householdId = "", userId = "") {
  const rows = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=eq.${encodeURIComponent(userId)}&select=user_id&limit=1`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("household_member_source_invalid");
  return rows.some((row) => String(row.user_id || "") === userId);
}

// V22.9.154 관리 화면: hooks.onApplied 를 주면 역할을 실제로 바꾼 뒤(같은 잠금 안에서) 부른다 — 관리 화면이 처리 기록을 그 잠금 안에서 쓰고,
// 성공 여부를 복귀 주소의 글자가 아니라 이 호출로 안다(Codex 처음 검토 P2). 사용자 화면은 hooks 를 주지 않는다(예전 그대로).
async function handleAdminMemberUpdate(request, env, hooks = {}) {
  const form = await request.formData();
  // V22.9.154 재검토 #1: 잠금 키는 표준 번호로 — 대문자로 온 번호가 다른 잠금을 잡아 새 양도와 동시에 소유자를 바꾸지 못하게.
  const householdId = canonicalHouseholdIdV229154(form.get("household_id") || "");
  const adminOk = await verifyAdminSession(request, env);
  const sessionUserId = adminOk ? "" : await verifyUserSession(request, env);
  if (!adminOk) {
    // V22.9.76 감사 D-27: 역할 조회 실패를 '권한 없음'으로 답하지 않는다. 안내는 참여자 화면이 읽는 코드로 보낸다.
    let currentRole = "";
    try {
      currentRole = await getHouseholdMemberRoleStrict(env, sessionUserId, householdId);
    } catch (err) {
      rememberOpsEvent({ kind: "member_role_check_failed", severity: "warn", path: "/admin/member/update", method: "POST", detail: safeError(err) });
      return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "household_role_check_failed" }));
    }
    if (!["owner", "admin"].includes(currentRole)) return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "member_manage_not_allowed" }));
  }
  const userId = String(form.get("user_id") || "").trim();
  const role = String(form.get("role") || "").trim().toLowerCase();
  if (!householdId || !userId) return redirectResponse(returnLocation(form, "/households", { err: "member_missing" }));
  const allowedRoles = new Set(["owner", "admin", "member", "viewer", "pending", "blocked"]);
  if (!allowedRoles.has(role)) {
    return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "선택한 참여자 권한이 올바르지 않습니다." }));
  }
  try {
    if (!(await memberRowExistsV229154(env, householdId, userId))) return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "변경할 참여자를 찾지 못했습니다." }));
    return await withKakaoUserLifecycleLease(env, userId, async ({ assertFresh: lifecycleFresh }) => withHouseholdDatabaseLease(env, householdId, async ({ assertFresh: householdFresh }) => {
    const assertFresh = () => { lifecycleFresh(); householdFresh(); };
    const actorRole = adminOk ? "" : await getHouseholdMemberRoleStrict(env, sessionUserId, householdId);
    if (!adminOk && !["owner", "admin"].includes(actorRole)) return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "member_manage_not_allowed" }));
    // 권한 변경은 보안 작업이므로 선택 조회 실패를 빈 목록으로 간주하지 않는다. V22.9.154 재검토 #1: 대상 줄과 소유자 줄만 직접 읽는다(1,000줄 상한 밖의 소유자도 본다).
    const { targetRows, ownerIds } = await fetchMemberRoleScopeV229154(env, householdId, userId);
    if (!targetRows.length) {
      return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "변경할 참여자를 찾지 못했습니다. 목록을 새로고침한 뒤 다시 확인하세요." }));
    }
    const targetRole = bestRoleFromRows(targetRows);
    // V22.9.94 R-3: 관리자는 자기보다 낮은 역할만 다룬다(소유자 역할의 변경·부여와 관리자 지정·변경은 소유자만). 판정은 잠금 안에서 다시 읽은 역할로 한다.
    const roleDenied = memberRoleChangeDeniedV22994({ adminOk, actorRole, targetRole, nextRole: role });
    if (roleDenied) return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: roleDenied }));
    if (role === "owner" && ownerIds.some((id) => id !== userId)) {
      return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "이미 소유자가 있습니다. 계정 중복이면 관리자 계정 통합을 먼저 실행하세요." }));
    }
    if (targetRole === "owner" && role !== "owner" && ownerIds.length <= 1) {
      return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "유일한 소유자는 다른 역할로 변경할 수 없습니다." }));
    }
    assertFresh();
    await markKakaoChatFirstHistory(env, userId);
    assertFresh();
    const updated = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=eq.${encodeURIComponent(userId)}&select=user_id,role`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ role }),
    });
    const applied = Array.isArray(updated) && updated.some((row) => String(row.user_id || "") === userId && String(row.role || "") === role);
    if (!applied) throw new Error("member_role_update_not_applied");
    if (typeof hooks.onApplied === "function") await hooks.onApplied({ householdId, userId, role, assertFresh });
    return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { msg: "member_updated" }));
    }));
  } catch (err) {
    rememberOpsEvent({ kind: "member_role_update_failed", severity: "error", path: "/admin/member/update", method: "POST", detail: safeError(err) });
    const detail = safeError(err).toLowerCase();
    if (String(err?.message || "") === "member_role_scope_too_large") return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "소유자로 적힌 줄이 너무 많아 역할을 바꾸지 않았습니다. 관리자 계정 통합을 먼저 실행하세요." }));
    const message = isHouseholdRoleCheckFailure(err) ? "household_role_check_failed"
      : /(23514|check constraint|invalid input value for enum|role.*constraint)/.test(detail) ? "member_role_rule_rejected"
      : "member_role_save_failed";
    return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: message }));
  }
}

// V22.9.154 관리 화면: hooks.onApplied — handleAdminMemberUpdate 와 같다(내보낸 뒤, 같은 잠금 안에서).
async function handleAdminMemberRemove(request, env, hooks = {}) {
  const form = await request.formData();
  // V22.9.154 재검토 #1: 역할 바꾸기와 같이 표준 번호로 잠근다.
  const householdId = canonicalHouseholdIdV229154(form.get("household_id") || "");
  const adminOk = await verifyAdminSession(request, env);
  const sessionUserId = adminOk ? "" : await verifyUserSession(request, env);
  if (!adminOk) {
    try {
      const currentRole = await getHouseholdMemberRoleStrict(env, sessionUserId, householdId);
      if (!["owner", "admin"].includes(currentRole)) return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "member_manage_not_allowed" }));
    } catch (err) {
      rememberOpsEvent({ kind: "member_remove_role_check_failed", severity: "error", path: "/admin/member/remove", method: "POST", detail: safeError(err) });
      return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "household_role_check_failed" }));
    }
  }
  const userId = String(form.get("user_id") || "").trim();
  if (!householdId || !userId) return redirectResponse(returnLocation(form, "/households", { err: "member_missing" }));
  try {
    if (!(await memberRowExistsV229154(env, householdId, userId))) return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "변경할 참여자를 찾지 못했습니다." }));
    return await withKakaoUserLifecycleLease(env, userId, async ({ assertFresh: lifecycleFresh }) => withHouseholdDatabaseLease(env, householdId, async ({ assertFresh: householdFresh }) => {
    const assertFresh = () => { lifecycleFresh(); householdFresh(); };
    const actorRole = adminOk ? "" : await getHouseholdMemberRoleStrict(env, sessionUserId, householdId);
    if (!adminOk && !["owner", "admin"].includes(actorRole)) return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "member_manage_not_allowed" }));
    // V22.9.154 재검토 #1: 대상 줄과 소유자 줄만 직접 읽는다(1,000줄 상한 밖의 다른 소유자도 세어 ‘유일한 소유자’ 를 바르게 가린다).
    const { targetRows, ownerIds } = await fetchMemberRoleScopeV229154(env, householdId, userId);
    const targetRole = bestRoleFromRows(targetRows);
    if (!targetRole) return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "삭제할 참여자를 찾지 못했습니다. 목록을 새로고침한 뒤 다시 확인하세요." }));
    // V22.9.94 R-3: 소유자·관리자는 소유자만 내보낸다(관리자는 자기보다 낮은 역할만).
    const roleDenied = memberRoleChangeDeniedV22994({ adminOk, actorRole, targetRole, nextRole: null });
    if (roleDenied) return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: roleDenied }));
    if (targetRole === "owner" && ownerIds.length <= 1) {
      return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "유일한 소유자는 삭제할 수 없습니다." }));
    }
    assertFresh();
    await markKakaoChatFirstHistory(env, userId);
    assertFresh();
    await markKakaoGroupDeparture(env, userId, householdId, assertFresh);
    assertFresh();
    // V22.9.154 재검토 #26: 지운 줄을 돌려받아 그 사람이 실제로 빠졌을 때만 뒤 정리·처리 기록(onApplied)을 한다. 앞선 조회 뒤 그 줄이 이미 사라졌으면
    // 0줄 삭제를 ‘내보냈다’ 고 기록하지 않는다.
    const removed = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=eq.${encodeURIComponent(userId)}&select=user_id`, {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    });
    if (!(Array.isArray(removed) && removed.some((row) => String(row?.user_id || "") === userId))) {
      return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "삭제할 참여자를 찾지 못했습니다. 목록을 새로고침한 뒤 다시 확인하세요." }));
    }
    // V22.9.112 ⑲: 강제 내보내기도 자진 탈퇴(handleMyHouseholdLeave)와 같이 별칭·카카오 선택 가계부를 정리한다. 예전에는 둘 다 빠져 추방된 사용자의 별칭·선택 키가 고아로 남았다.
    try {
      const selectedId = await getKakaoSelectedHouseholdId(env, userId);
      // V22.9.162(Codex 처음 검토 P2 — 같은 꼴을 더 찾음): 읽은 값일 때만 비운다(그사이 카카오에서 새로 고른 선택을 덮지 않는다).
      if (String(selectedId) === householdId) await clearKakaoSelectedHousehold(env, userId, { ifValue: householdId });
      await removeMemberAlias(env, householdId, userId, { assertFresh });
    } catch (cleanupErr) {
      rememberOpsEvent({ kind: "member_remove_cleanup_pending", severity: "warn", path: "/admin/member/remove", method: "POST", detail: "selection or alias cleanup pending" });
    }
    if (typeof hooks.onApplied === "function") await hooks.onApplied({ householdId, userId, role: "", assertFresh });
    return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { msg: "member_removed" }));
    }));
  } catch (err) {
    rememberOpsEvent({ kind: "member_remove_failed", severity: "error", path: "/admin/member/remove", method: "POST", detail: safeError(err) });
    if (String(err?.message || "") === "member_role_scope_too_large") return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: "소유자로 적힌 줄이 너무 많아 내보내지 않았습니다. 관리자 계정 통합을 먼저 실행하세요." }));
    return redirectResponse(returnLocation(form, `/households?household_id=${encodeURIComponent(householdId)}`, { err: isHouseholdRoleCheckFailure(err) ? "household_role_check_failed" : "member_remove_failed" }));
  }
}

// V22.9.94 R-3(내부 검토): 참여자 역할 변경·내보내기의 권한 행렬. 예전에는 소유자와 관리자를 같게 봐서, 소유자가 둘이면 관리자가 소유자를 내리거나
// 내보낼 수 있었다(소유자가 하나면 ‘유일한 소유자’ 보호만 막았다). 운영 관리자 세션(adminOk)과 소유자는 모두 할 수 있고(둘째 소유자 금지·마지막 소유자
// 보호는 각 처리기에서 그대로), 가계부 관리자는 대상의 지금 역할과 새 역할이 모두 관리자보다 낮을 때(구성원·조회 전용·승인 대기·차단)만 할 수 있다 —
// 소유자·관리자(자기 자신 포함)의 변경·내보내기와 소유자·관리자 지정은 거절한다. nextRole 이 null 이면 내보내기다. 거절 코드는 참여자 화면이 이미
// 한국어로 보이는 member_manage_not_allowed 다. 그 밖의 역할(구성원 이하)은 앞 검사에서 이미 거절됐다.
function memberRoleChangeDeniedV22994({ adminOk = false, actorRole = "", targetRole = "", nextRole = null } = {}) {
  if (adminOk || String(actorRole || "") === "owner") return "";
  const adminRank = roleRank("admin");
  if (roleRank(targetRole) >= adminRank) return "member_manage_not_allowed";
  if (nextRole !== null && roleRank(nextRole) >= adminRank) return "member_manage_not_allowed";
  return "";
}

function normalizeHouseholdRole(value = "") {
  const role = String(value || "member").trim().toLowerCase();
  return ["owner", "admin", "member", "viewer", "pending", "blocked"].includes(role) ? role : "member";
}

async function handleAdminMemberNickname(request, env) {
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const adminOk = await verifyAdminSession(request, env);
  const sessionUserId = adminOk ? "" : await verifyUserSession(request, env);
  const back = `/households?household_id=${encodeURIComponent(householdId)}`;
  if (!adminOk) {
    let role = "";
    try {
      role = await getHouseholdMemberRoleStrict(env, sessionUserId, householdId);
    } catch (err) {
      rememberOpsEvent({ kind: "member_alias_role_check_failed", severity: "warn", path: "/admin/member/nickname", method: "POST", detail: safeError(err) });
      return redirectResponse(returnLocation(form, back, { err: "household_role_check_failed" }));
    }
    if (!["owner", "admin"].includes(role)) return redirectResponse(returnLocation(form, back, { err: "member_manage_not_allowed" }));
  }
  const userId = String(form.get("user_id") || "").trim();
  const nickname = String(form.get("nickname") || "").trim().slice(0, 80);
  if (!householdId || !userId || !nickname) return redirectResponse(returnLocation(form, back, { err: "nickname_missing" }));
  // V22.9.76 감사 D-27: 이 처리만 try/catch 가 없어 대상이 이미 나갔거나 설정 읽기가 잠깐 실패하면 500 안전모드
  // 화면이 됐다. 이유를 알리고 기존 이름을 둔다.
  try {
    await saveMemberAlias(env, householdId, userId, nickname);
  } catch (err) {
    // V22.9.152: 같은 가계부의 다른 참여자 이름·기본 이름 꼴이면 저장하지 않았다고 그 이유로 알린다(운영 이벤트는 남기지 않는다 — 입력 문제다).
    if (["member_alias_taken", "member_alias_default_name", "member_alias_roster_unavailable", "member_alias_invite_code"].includes(err?.code)) return redirectResponse(returnLocation(form, back, { err: err.code }));
    rememberOpsEvent({ kind: "member_alias_save_failed", severity: "warn", path: "/admin/member/nickname", method: "POST", detail: safeError(err) });
    const code = /member_alias_target_missing/.test(String(err?.message || "")) ? "member_missing" : isUncertainStorageWrite(err) ? "db_write_unknown" : "member_alias_save_failed";
    return redirectResponse(returnLocation(form, back, { err: code }));
  }
  return redirectResponse(returnLocation(form, back, { msg: "member_alias_updated" }));
}
// @build:exports-start
export {
  FORM_HOUSEHOLD_MANY_ERROR_V229155, MAX_TRANSACTION_AMOUNT, abEditOriginalFields, dashboardQuery,
  fetchTransactionRowById, fetchTransactionRowsByIds, formHouseholdChoiceV229155,
  handleAdminAddTransaction, handleAdminDeleteTransaction, handleAdminHouseholdCreate,
  handleAdminHouseholdDelete, handleAdminHouseholdRegenerate, handleAdminHouseholdUpdate,
  handleAdminLogin, handleAdminLogout, handleAdminMemberNickname, handleAdminMemberRemove,
  handleAdminMemberUpdate, handleAdminPage, handleAdminUpdateTransaction, handleTransactionEditPage,
  isValidTransactionDateString, normalizeTransactionType, parseFormAmountValue,
  readOptionalFormAmount, resolveTransactionAccess, transactionReturnFallback,
};
// @build:exports-end
