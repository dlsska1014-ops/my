// @build:imports-start
import { getCookie } from "./http.js";
import { clearSetupCookies } from "../my/setup-page.js";
// @build:imports-end

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

const REQUIRED_RUNTIME_CONFIG = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ADMIN_SESSION_SECRET",
  "USER_SESSION_SECRET",
  "ADMIN_API_TOKEN",
  "MY_IMPORT_TOKEN_SECRET",
];

function missingRuntimeConfiguration(env = {}) {
  const missing = REQUIRED_RUNTIME_CONFIG.filter((name) => !String(env[name] || "").trim());
  if (String(env.KAKAO_SKILL_AUTH_REQUIRED || "0") === "1" && !String(env.KAKAO_SKILL_SECRET || "").trim()) {
    missing.push("KAKAO_SKILL_SECRET");
  }
  return missing;
}

const READINESS_REQUIRED_TABLES = [
  "households",
  "household_members",
  "transactions",
  "accountbook_settings",
  "accountbook_user_identities",
  "accountbook_user_security",
  "accountbook_admin_security",
  "accountbook_auth_attempts",
  "accountbook_transaction_audit",
  "accountbook_operation_locks",
  // V22.9.76 (감사 G-12): 로그인 사용자·예산·고정 항목 표가 없어도 /ready 가 200 이었다. 셋 다 대체 경로가 없다.
  "users",
  "accountbook_budgets",
  "accountbook_recurring",
];

// Custom categories already fall back to accountbook_settings when the
// compatibility table is absent. Probe it for visibility, but do not make an
// otherwise healthy deployment unavailable.
const READINESS_OPTIONAL_TABLES = [
  "accountbook_categories",
];

// These RPCs back authentication, authorization-sensitive writes, bulk imports,
// recurring jobs, and cross-instance operation locks. A Worker is not ready when
// one is absent, even if the HTTP process itself is alive.
const READINESS_CORE_RPCS = [
  "accountbook_claim_operation",
  "accountbook_release_operation",
  "accountbook_auth_attempt",
  "accountbook_create_local_user_v227",
  "accountbook_set_local_identity_v227",
  "accountbook_link_kakao_identity_v227",
  "accountbook_purge_household_v22960",
  "accountbook_replace_budget_plan_v227",
  "accountbook_apply_recurring_v227",
  "accountbook_merge_users_v227",
  "accountbook_update_transaction_v227",
  "accountbook_delete_transaction_v227",
  "accountbook_bulk_transactions_v227",
  "accountbook_commit_import_v22960",
  "accountbook_import_source_v22960",
  "accountbook_leave_household_v227",
];

const READINESS_ALTERNATIVE_RPC_GROUPS = [
  ["accountbook_mutate_payment_assets_v2280", "accountbook_mutate_payment_assets_v2271"],
];

// PostgREST resolves overloaded RPCs by the JSON parameter names. Sending an
// empty object reports PGRST202 even when a parameterized function exists, so
// readiness uses the real signature with deliberately invalid values. UUID
// conversion or the function's first validation guard fails before any write.
const READINESS_RPC_PROBE_BODIES = {
  accountbook_claim_operation: { p_key: "", p_owner: "", p_lease_seconds: 15 },
  accountbook_release_operation: { p_key: null, p_owner: null },
  accountbook_auth_attempt: { p_key: "", p_limit: 3, p_window_seconds: 60, p_success: false },
  accountbook_create_local_user_v227: { p_login_name: "", p_nickname: "", p_credential_hash: "", p_credential_salt: "", p_credential_iterations: 1 },
  accountbook_set_local_identity_v227: { p_user_id: "readiness-invalid-uuid", p_login_name: "", p_credential_hash: "", p_credential_salt: "", p_credential_iterations: 1, p_revoke_sessions: false },
  accountbook_link_kakao_identity_v227: { p_user_id: "readiness-invalid-uuid", p_kakao_id: "", p_nickname: "" },
  accountbook_purge_household_v22960: { p_household_id: "readiness-invalid-uuid" },
  accountbook_replace_budget_plan_v227: { p_household_id: "readiness-invalid-uuid", p_month: "", p_rows: [] },
  accountbook_apply_recurring_v227: { p_household_id: "readiness-invalid-uuid", p_month: "" },
  accountbook_merge_users_v227: { p_primary_user_id: "readiness-invalid-uuid", p_secondary_user_id: "readiness-invalid-uuid" },
  accountbook_update_transaction_v227: { p_transaction_id: "readiness-invalid-uuid", p_household_id: "readiness-invalid-uuid", p_actor_user_id: "readiness-invalid-uuid", p_actor_kind: "readiness", p_patch: {} },
  accountbook_delete_transaction_v227: { p_transaction_id: "readiness-invalid-uuid", p_household_id: "readiness-invalid-uuid", p_actor_user_id: "readiness-invalid-uuid", p_actor_kind: "readiness" },
  accountbook_bulk_transactions_v227: { p_transaction_ids: ["readiness-invalid-uuid"], p_household_id: "readiness-invalid-uuid", p_actor_user_id: "readiness-invalid-uuid", p_actor_kind: "readiness", p_patch: {}, p_delete: false },
  accountbook_commit_import_v22960: { p_household_id: "readiness-invalid-uuid", p_rows: [], p_source_hash: null, p_expected_value: null },
  accountbook_import_source_v22960: { p_household_id: "readiness-invalid-uuid", p_source_hash: "", p_expected_value: null, p_next_value: null },
  accountbook_leave_household_v227: { p_household_id: "readiness-invalid-uuid", p_user_id: "readiness-invalid-uuid" },
  accountbook_mutate_payment_assets_v2280: { p_household_id: "readiness-invalid-uuid", p_action: "readiness", p_asset: {}, p_asset_id: null, p_snapshot_month: "2000-01" },
  accountbook_mutate_payment_assets_v2271: { p_household_id: "readiness-invalid-uuid", p_action: "readiness", p_asset: {}, p_asset_id: null },
};

const HTML_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "x-robots-tag": "noindex, nofollow",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "permissions-policy": "camera=(self), microphone=(), geolocation=(), payment=()",
  // V22.9.102 J-13: 카카오 로그인은 GET 폼(/auth/kakao/start) → 303 kauth.kakao.com → 302 accounts.kakao.com 이다. Chromium 은 폼 제출의 리다이렉트에도
  // form-action 을 적용하므로 'self' 만 있으면 ‘로그인 중입니다’ 에서 멈춘다(V22.9.95 R-9 뒤 운영 재현, 2026-11-05). 그 두 호스트만 더 허용한다.
  // 관제 SSO 화면은 ops-monitor.js 가 이 지시문을 self + 관제 origin 으로 통째로 바꾼다.
  "content-security-policy": "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self' https://kauth.kakao.com https://accounts.kakao.com; script-src 'self' 'unsafe-inline' https://cdn.sheetjs.com https://cdn.jsdelivr.net https://developers.kakao.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://cdn.jsdelivr.net https://cdn.sheetjs.com https://kauth.kakao.com https://kapi.kakao.com; worker-src 'self' blob: https://cdn.jsdelivr.net",
};

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "access-control-allow-headers": "content-type,authorization,x-api-key,x-kakao-skill-secret",
};

// V22.9.17: 마지막에 쓰던 가계부를 기억한다.
//
// 가계부가 둘 이상이면 `household_id` 없는 진입(로그인 직후 /my, 북마크, 주소 직접 입력)이
// "가장 최근에 만든/참여한 가계부"로 열렸다. 여행용 가계부를 하나 만들면 그 뒤로 생활비
// 가계부 대신 여행 가계부가 먼저 떴다. 카카오는 선택 가계부를 설정으로 기억하지만 웹에는
// 그런 자리가 없었다.
//
// 방식: 사용자 화면이 `household_id` 를 달고 정상(200)으로 그려지면 그 값을 브라우저 쿠키
// `ab_hh` 에 남긴다. 값이 없는 진입은 쿠키 값을 `household_id` 로 채워 라우터에 넘긴다.
// 쿠키 값은 참여 여부를 다시 확인받는다(getMySelectedHousehold 가 거부하면 고르기·시작 화면이 나온다).
// 그 화면이 나왔다는 것은 쿠키가 낡았다는 뜻이므로 지운다. 로그아웃하면 함께 지운다.
// V22.9.76 감사 D-24: 낡은 기억(지운·나간 가계부)이면 '가계부 시작' 화면 대신 가계부 고르기 화면(/my/households)으로
// 보낸다. 첫 가계부로 대체하지 않는 기준선 규칙(V22.9.17)은 그대로다. 주소에 직접 적은 남의 가계부 ID 는 예전처럼 404 다.
const AB_HOUSEHOLD_MEMORY_COOKIE = "ab_hh";
const AB_HOUSEHOLD_MEMORY_HEADER = "x-ab-household-memory";
const AB_HOUSEHOLD_MEMORY_COOKIE_ATTRS = "Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax";
const AB_HOUSEHOLD_MEMORY_PATHS = new Set([
  "/my", "/app", "/m", "/menu", "/budgets", "/reports", "/my/analysis", "/my/settings", "/reserve-plans",
  "/payment-methods", "/goals", "/savings-goals", "/annual", "/annual-report",
  // V22.9.157 (Codex 처음 검토 13번): 총무 정산 화면도 지금 정산과 같은 기억 길(가계부 id 없이 열면 기억한 가계부, 낡은 기억은 정산과 같은 처리).
  "/settlement-summary", "/settlement-summary/treasurer", "/split-summary", "/meeting-settlement", "/budget-alerts", "/today-budget",
  "/monthly-forecast", "/smart-tools", "/my/premium", "/keyword-guide", "/my/members", "/my/backup",
  "/my/groups", "/my/households", "/my/setup",
]);

function isRememberableHouseholdId(value = "") {
  return /^[A-Za-z0-9_-]{1,80}$/.test(String(value || ""));
}

// V22.9.151 적용분 Codex 재검토 P3: 기억 표시 머리는 아래 함수가 기억 쿠키로 household_id 를 채울 때만 단다. 바깥 요청이 같은 머리를 달고 오면 떼고 넘긴다 — 남기면
// 주소에 직접 적은 id 를 처리기들이 기억에서 온 것으로 보아(householdIdWasRemembered) 다른 응답(303 대신 403·404, 404 대신 다른 화면)을 줬다. 방 전용 보기 관문
// (roomViewGateV229130)도 같은 머리를 뗀다. 보통 브라우저는 이 머리를 보내지 않으므로 보통 요청은 받은 그대로 넘어간다.
function withoutOutsideHouseholdMemoryHeader(request) {
  try {
    if (!request?.headers?.has(AB_HOUSEHOLD_MEMORY_HEADER)) return request;
    const headers = new Headers(request.headers);
    headers.delete(AB_HOUSEHOLD_MEMORY_HEADER);
    return new Request(request, { headers });
  } catch (_) {
    return request;
  }
}

function rememberedHouseholdRequest(incoming) {
  const request = withoutOutsideHouseholdMemoryHeader(incoming);
  const none = { request, eligible: false, injected: false, remembered: "" };
  try {
    if (String(request?.method || "GET").toUpperCase() !== "GET") return none;
    const url = new URL(request.url);
    if (!AB_HOUSEHOLD_MEMORY_PATHS.has(url.pathname)) return none;
    // V22.9.154: 지운 방 안내(/my?room_gone=…, auth/room-reauth.js)는 가계부 화면이 아니다 — 기억한 가계부를 채우면 그 안내가 낡은 기억으로 보여 고르기 화면으로 넘어갔다.
    if (url.pathname === "/my" && url.searchParams.has("room_gone")) return none;
    const remembered = String(getCookie(request, AB_HOUSEHOLD_MEMORY_COOKIE) || "").trim();
    const requested = String(url.searchParams.get("household_id") || "").trim();
    // V22.9.157 (Codex 재검토 R2-8): 총무 정산 화면은 household_id 가 두 번 이상 오면(빈 값 포함) 범위 오류로 본다 — 첫 값이 비었다고 기억을 채우면 set() 이
    // 뒤의 값을 지워 기억한 가계부로 계산했다. 그런 요청은 기억을 채우지 않고 그대로 넘긴다(다른 주소는 그대로).
    const repeatedTreasurerId = url.pathname === "/settlement-summary/treasurer" && url.searchParams.getAll("household_id").length > 1;
    if (requested || repeatedTreasurerId || !isRememberableHouseholdId(remembered)) return { request, eligible: true, injected: false, remembered };
    url.searchParams.set("household_id", remembered);
    // V22.9.63 감사(웹 2): 쿠키로 채운 ID 는 사용자가 직접 적은 ID 와 구분한다. 낡은 기억은 404 가 아니라 예전처럼 고르기 화면(200)으로
    // 가고 그 자리에서 지워진다. 직접 적은 남의 가계부 ID 만 찾을 수 없음(404)이다.
    const headers = new Headers(request.headers);
    headers.set(AB_HOUSEHOLD_MEMORY_HEADER, "1");
    return { request: new Request(url.toString(), { method: "GET", headers }), eligible: true, injected: true, remembered };
  } catch (_) {
    return none;
  }
}

function withSetCookie(response, cookie) {
  const out = new Response(response.body, response);
  out.headers.append("set-cookie", cookie);
  return out;
}

const AB_HOUSEHOLD_MEMORY_CLEAR_COOKIE = `${AB_HOUSEHOLD_MEMORY_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
// V22.9.37 감사 H4: 가계부 목록은 승인 대기·이용 제한 가계부를 골라도 200 으로 그린다(상태를 보여 주는 화면이다).
// 참여 요청 뒤 돌아오는 주소가 그 가계부 ID 를 달고 있어서 "승인 대기" 가계부가 기억됐고, 그 뒤 모든 화면이 403 이 됐다.
// 이 화면에서는 기억을 새로 쓰지 않는다. 읽을 수 있는 가계부를 실제로 그린 화면(홈 등)만 기억을 남긴다.
const AB_HOUSEHOLD_MEMORY_NO_SET_PATHS = new Set(["/my/households"]);

// 응답이 로그인 세션(ab_user)을 새로 발급하는지. 이미 가계부 기억 쿠키를 다루는 응답(카카오 연결 등)은 건드리지 않는다.
function issuesUserSession(response) {
  try {
    const cookies = typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : String(response.headers.get("set-cookie") || "").split(/,(?=\s*[A-Za-z0-9_-]+=)/);
    return cookies.some((cookie) => /^\s*ab_user=[^;]/.test(cookie)) && !cookies.some((cookie) => /^\s*ab_hh=/.test(cookie));
  } catch (_) {
    return false;
  }
}

// V22.9.126 FC-15: 세션(ab_user)을 새로 주는 응답은 앞 계정의 설정 띠 쿠키(ab_setup·ab_bk)도 지운다 — 계정을 바꿔 로그인하면 바뀐 계정 화면에 앞 사람의
// ‘설정 전’ 띠가 남았다(웹 연결 코드 길은 ab_bk 까지). 요청에 그 쿠키가 있고 응답이 스스로 정하지 않은 것만 지운다(방 단추 열기·로그인의 새 ab_bk 는 그대로).
function withStaleSetupCookiesClearedV229126(request, response) {
  try {
    const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
    const issued = cookies.find((cookie) => /^\s*ab_user=[^;]/.test(cookie));
    if (!issued) return response;
    // V22.9.126 FC-15 2차: 같은 계정에 세션을 다시 줄 때(비밀번호 저장·같은 계정 재로그인)는 지우지 않는다 — 계정이 바뀌거나 앞 세션이 없을 때만.
    // 띠 쿠키는 보안 값이 아니라서 요청 쿠키의 사용자 id 를 서명 확인 없이 견준다(틀려도 띠가 한 번 더 보이거나 덜 보일 뿐이다).
    const sessionUserId = (token) => { const text = String(token || ""); return text.slice(0, text.lastIndexOf(".") < 0 ? text.length : text.lastIndexOf(".")).split("|")[0]; };
    const issuedUserId = sessionUserId(decodeURIComponent(issued.trim().slice("ab_user=".length).split(";")[0]));
    const previousUserId = sessionUserId(getCookie(request, "ab_user"));
    if (previousUserId && previousUserId === issuedUserId) return response;
    const stale = clearSetupCookies().filter((clear) => {
      const name = clear.slice(0, clear.indexOf("="));
      return getCookie(request, name) !== "" && !cookies.some((cookie) => cookie.trimStart().startsWith(`${name}=`));
    });
    return stale.reduce((out, clear) => withSetCookie(out, clear), response);
  } catch (_) {
    return response;
  }
}

async function withRememberedHouseholdCookie(routed, response) {
  try {
    const request = routed.request;
    const url = new URL(request.url);
    if (url.pathname === "/my/logout") {
      return withSetCookie(response, AB_HOUSEHOLD_MEMORY_CLEAR_COOKIE);
    }
    response = withStaleSetupCookiesClearedV229126(request, response);
    // H4: 다른 계정이 로그인해도 쿠키가 남아 그 사람의 가계부로 열렸다. 세션을 새로 주면 기억을 함께 지운다.
    if (issuesUserSession(response)) return withSetCookie(response, AB_HOUSEHOLD_MEMORY_CLEAR_COOKIE);
    if (!routed.eligible) return response;
    // H4: 기억한 가계부가 더 읽을 수 없게 됐으면(승인 대기·이용 제한) 접근 안내 화면(403)이 나온다. 그 자리에서 기억을
    // 지워 다음 화면은 기본 규칙으로 열리게 한다. 예전에는 승인 전까지 모든 화면이 403 이었다.
    if (routed.injected && response.status === 403) return withSetCookie(response, AB_HOUSEHOLD_MEMORY_CLEAR_COOKIE);
    // V22.9.76 감사 D-24: 기억한 가계부를 더는 열 수 없으면(지움·나감) 예전에는 다른 가계부가 있어도 '가계부 시작' 화면
    // (/menu 는 찾을 수 없음 404)이 나왔다. 다른 가계부로 몰래 바꾸지 않고(V22.9.17 기준선) 고르기 화면으로 보내며 기억을 지운다.
    const staleFallback = async () => {
      if (url.pathname === "/my/households") return withSetCookie(response, AB_HOUSEHOLD_MEMORY_CLEAR_COOKIE);
      const picker = new Response(null, { status: 303, headers: { location: "/my/households?msg=household_memory_stale", "cache-control": "no-store" } });
      return withSetCookie(picker, AB_HOUSEHOLD_MEMORY_CLEAR_COOKIE);
    };
    if (routed.injected && response.status === 404) return await staleFallback();
    if (response.status !== 200) return response;
    if (!String(response.headers.get("content-type") || "").includes("text/html")) return response;
    const requested = String(url.searchParams.get("household_id") || "").trim();
    if (!isRememberableHouseholdId(requested)) return response;
    if (routed.injected) {
      // 정상 화면은 링크마다 그 가계부 ID 를 단다. 하나도 없으면 가계부 고르기 화면이다 — 쿠키가 낡았다.
      const html = await response.clone().text();
      if (html.includes(`household_id=${requested}`)) return response;
      // 그 가계부 ID 가 화면 어디에도 없으면 시작 화면이다(낡은 기억). 고르기 화면으로 보낸다.
      if (!html.includes(requested)) return await staleFallback();
      return withSetCookie(response, AB_HOUSEHOLD_MEMORY_CLEAR_COOKIE);
    }
    if (AB_HOUSEHOLD_MEMORY_NO_SET_PATHS.has(url.pathname)) return response;
    if (requested === routed.remembered) return response;
    return withSetCookie(response, `${AB_HOUSEHOLD_MEMORY_COOKIE}=${requested}; ${AB_HOUSEHOLD_MEMORY_COOKIE_ATTRS}`);
  } catch (_) {
    return response;
  }
}
// @build:exports-start
export {
  AB_HOUSEHOLD_MEMORY_HEADER, CORS_HEADERS, HTML_HEADERS, JSON_HEADERS,
  READINESS_ALTERNATIVE_RPC_GROUPS, READINESS_CORE_RPCS, READINESS_OPTIONAL_TABLES,
  READINESS_REQUIRED_TABLES, READINESS_RPC_PROBE_BODIES, missingRuntimeConfiguration,
  rememberedHouseholdRequest, withRememberedHouseholdCookie, withSetCookie,
};
// @build:exports-end
