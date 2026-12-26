// @build:imports-start
import { kakaoClientSecret, kakaoRestApiKey } from "../runtime/global-state.js";
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { logWorkerError, safeError } from "../runtime/leases.js";
import {
  constantTimeTextEqual, getCookie, htmlResponse, htmlResponseWithCookies, redirectResponse,
  redirectResponseWithCookies,
} from "../runtime/http.js";
import { recordAuthAttempt } from "./crypto-admin-session.js";
import { safeUserReturnPath } from "../admin/bulk-and-return-paths.js";
import {
  getKakaoRedirectUri, inspectKakaoLoginConfig, makeUserSession, mergedMarkerFreeName, randomState,
  verifyUserSession,
} from "./user-session.js";
import {
  clearHouseholdDeleteReauthCookie, ensureKakaoLoginUser, findUserByKakaoLoginId,
  hasBackupLoginIdentity, hasKakaoLoginIdentity, householdDeleteReauthCookieName,
  isPlaceholderUserNickname, kakaoLoginIdentityMatchesUser, linkKakaoLoginToUser,
  makeCredentialProof, makeHouseholdDeleteReauthToken, readPurposeToken, signedPurposeToken,
  verifyCredentialProof,
} from "./identity-reauth.js";
import { fetchUserById, fetchUserHouseholds } from "../data/users-household-create.js";
import { backupLoginKnownCookie, clearSetupCookies } from "../my/setup-page.js";
import { canReadMyHousehold } from "../my/access-control.js";
import { createHouseholdForUserV229104 } from "../my/households-lifecycle.js";
import { addQueryToUrl, recordSignupConsent } from "./local-login-pages.js";
import {
  isKakaoTalkInAppBrowser, kakaoAccountLinkProofAfterKakao, kakaoAccountLinkProofCookie,
  kakaoAutoLoginCookie, kakaoAutoLoginFallbackLocation,
} from "./kakao-account-link.js";
import { renderUserLoginHtml } from "../web/login-page-side-nav.js";
import {
  clearConsentStateCookie, consentStateCookie, kakaoStartOrLoginHtml, readSignupConsentState,
} from "./kakao-start-screen.js";
import {
  kakaoRoomEntryHouseholdIdV229129, kakaoRoomEntryReturnPathV229129,
  kakaoRoomQuietLoginEnabledV229129,
} from "./kakao-room-open.js";
import { roomReauthClearCookieV229154 } from "./room-reauth.js";
import { readHouseholdRoleOrFailure } from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
// @build:imports-end

// V22.9.104 L-1: 카카오 첫 로그인에 만드는 기본 가계부 이름(가계부 기본 설정 띠가 ‘아직 안 정한 이름’으로 보는 꼴이라 띠가 이름을 정하게 한다).
const KAKAO_FIRST_HOUSEHOLD_NAME = "내 가계부";

// V22.9.104 독립 검토 P3-1: 방금 만든 첫 가계부로 보낼 때 돌아갈 곳(safeUserReturnPath 를 거친 같은 사이트 주소)의 household_id 를 뺀다.
function withoutHouseholdIdV229104(path = "") {
  if (!path) return "";
  try {
    const parsed = new URL(path, "https://accountbook.local");
    parsed.searchParams.delete("household_id");
    // V22.9.129 독립 검토 3(P3): 방 표식(room)도 뺀다 — 방금 첫 가계부를 만든 새 계정은 그 방 가계부를 읽을 수 없어, 표식을 남기면 예전의 /app 이 아니라
    // 표식 길을 거쳐 /my 로 착지했다.
    parsed.searchParams.delete("room");
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch (_) {
    return "";
  }
}

async function handleKakaoLoginStart(request, env, url) {
  const reauthPurpose = ["household-delete", "owner-transfer", "credential-change"].includes(url.searchParams.get("reauth")) ? url.searchParams.get("reauth") : "";
  const reauthMode = !!reauthPurpose;
  const reauthHouseholdId = String(url.searchParams.get("household_id") || "").trim();
  const reauthReturnTo = safeUserReturnPath(url.searchParams.get("return_to") || "/my/households", "/my/households");
  // V22.9.91: 카카오톡 인앱 브라우저 자동 로그인(라우터의 kakaoInAppAutoLoginResponse 가 auto=1 로 보낸다). prompt=none 이라 카카오 화면이 뜨지 않는다.
  // V22.9.129: 단톡방 ‘웹 가계부 열기’ 로 카카오톡 밖의 브라우저(PC)에 온 사람도 한 번 해 본다 — 돌아갈 주소가 방 표식 주소(/my?room=<번호>)이고
  // 사람이 바로 연 이동(Sec-Fetch-Site: none)일 때만이다(auth/kakao-room-open.js kakaoRoomEntryResponse 가 그 조건으로 보낸다; 우리 303 을 거쳐도 그
  // 머리는 none 그대로다). 그 밖의 auto=1 은 예전처럼 인앱 브라우저에서만 화면 없는 로그인이고, 아니면 보통(화면 있는) 로그인으로 시작한다.
  // 독립 검토 P3: 진입 처리와 같은 조건을 여기서도 본다 — 이미 해 본 브라우저(ab_kakao_auto: try·skip)·직접 로그아웃한 브라우저(off)·자동 로그인을 끈 운영
  // (KAKAO_INAPP_AUTO_LOGIN=0)에서는 이 주소를 바로 열어도 화면 없는 로그인이 되지 않는다(인앱 브라우저의 분기는 예전 그대로다).
  // 독립 검토 2(P2): 그리고 운영 변수 KAKAO_ROOM_QUIET_LOGIN 을 켠 곳에서만이다(없으면 꺼짐 — auth/kakao-room-open.js kakaoRoomQuietLoginEnabledV229129 의 설명).
  const roomEntryAuto = !!kakaoRoomEntryReturnPathV229129(url.searchParams.get("return_to") || "") && String(request.headers.get("sec-fetch-site") || "").toLowerCase() === "none"
    && !getCookie(request, "ab_kakao_auto") && kakaoRoomQuietLoginEnabledV229129(env);
  const autoMode = url.searchParams.get("auto") === "1" && !reauthMode && url.searchParams.get("link") !== "1" && (isKakaoTalkInAppBrowser(request) || roomEntryAuto);
  const config = inspectKakaoLoginConfig(env);
  if (autoMode && !config.ready) return redirectResponseWithCookies(kakaoAutoLoginFallbackLocation(url.searchParams.get("return_to") || ""), [kakaoAutoLoginCookie("skip")]);
  if (!config.enabled) {
    if (reauthMode) return redirectResponse(addQueryToUrl(reauthReturnTo, { err: "kakao_reauth_unavailable" }));
    return htmlResponse(renderUserLoginHtml(env, "카카오 로그인을 잠시 사용할 수 없습니다. 아래 다른 방법으로 접속해주세요."));
  }
  if (!config.ready) {
    rememberOpsEvent({ kind: "kakao_login_config_blocked", severity: "error", path: "/auth/kakao/start", method: "GET", detail: config.issues.join(",") || "invalid config" });
    if (reauthMode) return redirectResponse(addQueryToUrl(reauthReturnTo, { err: "kakao_reauth_unavailable" }));
    return htmlResponse(renderUserLoginHtml(env, "카카오 로그인 설정을 확인하고 있습니다. 오류 화면으로 보내지 않도록 로그인을 잠시 막았으며, 아래 다른 방법으로 접속할 수 있습니다."), 503);
  }
  if (config.publicOrigin && url.origin !== config.publicOrigin) {
    return redirectResponse(`${config.publicOrigin}/auth/kakao/start${url.search}`);
  }
  const linkMode = url.searchParams.get("link") === "1" || reauthMode;
  // V22.9.95 R-9 의 동의 체크 칸(consent=1 없으면 400)은 V22.9.114 에서 뺐다(사용자 2026-11-09, 앱 심사 담당자 요청). 보통 로그인(login)도 바로 카카오로
  // 보낸다. 약관 안내는 단추 아래 한 줄(계속하면 동의한 것으로 봄)과 홈의 안내 띠가 맡는다. 주소에 consent 가 붙어 와도 읽지 않는다.
  const currentUserId = linkMode ? await verifyUserSession(request, env) : "";
  // V22.9.152 검토: 본인 확인도 로그인 화면(/my)으로 보내 이유를 알리고, 돌아갈 화면은 return_to 로 넘긴다 — 예전에는 돌아갈 화면에 코드를 붙였는데 그 화면도
  // 로그인을 요구해 /my 로 다시 넘기며 코드가 사라졌다.
  if (linkMode && !currentUserId) return redirectResponse(reauthMode ? addQueryToUrl("/my", { err: "login_required", return_to: reauthReturnTo }) : "/my?err=login_required");
  if (reauthMode && /KAKAOTALK/i.test(request.headers.get("user-agent") || "")) return htmlResponse("<p>본인 확인은 Chrome 또는 Safari에서 이 주소를 열어 진행해 주세요.</p>", 403);
  if (linkMode && !reauthMode && !(await verifyCredentialProof(request, env, currentUserId))) return redirectResponse("/my/backup-login?err=account_reauth_required");
  if (reauthMode) {
    // V22.9.93 X-12: 역할을 읽지 못한 것을 ‘소유자가 아님’으로 안내하지 않는다.
    const [{ role, failed: roleCheckFailed }, currentUser] = await Promise.all([
      readHouseholdRoleOrFailure(env, currentUserId, reauthHouseholdId, { path: "/auth/kakao/start", method: "GET" }),
      fetchUserById(env, currentUserId),
    ]);
    // V22.9.126 FC-9: 소유자 양도의 카카오 본인 확인도 삭제와 같이 그 가계부의 소유자만 시작한다(안내 코드만 양도 쪽 말).
    const householdReauth = reauthPurpose === "household-delete" || reauthPurpose === "owner-transfer";
    if (householdReauth && roleCheckFailed) return redirectResponse(addQueryToUrl(reauthReturnTo, { err: "household_role_check_failed" }));
    if (householdReauth && (!reauthHouseholdId || role !== "owner")) return redirectResponse(addQueryToUrl(reauthReturnTo, { err: reauthPurpose === "owner-transfer" ? "owner_transfer_not_owner" : "household_delete_owner_only" }));
    if (!(await hasKakaoLoginIdentity(env, currentUser))) return redirectResponse(addQueryToUrl(reauthReturnTo, { err: "kakao_reauth_unavailable" }));
  }
  // 로그인(login) 뒤 돌아갈 화면은 next 에 따로 둔다. return_to 의 기본값(/my/households)은 본인 확인용이라 로그인에는 쓰지 않는다.
  const statePayload = { nonce: randomState(), user_id: currentUserId, mode: reauthPurpose || (linkMode ? "link" : "login"), household_id: reauthHouseholdId, return_to: reauthReturnTo };
  if (!linkMode) {
    const loginNext = safeUserReturnPath(url.searchParams.get("return_to") || "", "");
    if (loginNext) statePayload.next = loginNext;
    if (autoMode) statePayload.auto = 1;
  }
  const state = await signedPurposeToken(env, "kakao-oauth", statePayload, 600);
  const cookies = [
    `kakao_oauth_state=${encodeURIComponent(state)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
    linkMode && currentUserId
      ? `kakao_oauth_link_user=${encodeURIComponent(currentUserId)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`
      : "kakao_oauth_link_user=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    reauthMode
      ? `kakao_oauth_reauth_household=${encodeURIComponent(reauthPurpose === "credential-change" ? "credential-change" : reauthHouseholdId)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`
      : "kakao_oauth_reauth_household=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    reauthMode
      ? `kakao_oauth_return_to=${encodeURIComponent(reauthReturnTo)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`
      : "kakao_oauth_return_to=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
  ];
  if (autoMode) cookies.push(kakaoAutoLoginCookie("try"));
  return redirectResponseWithCookies(kakaoAuthorizeLocation(env, config, state, { reauth: reauthMode, quiet: autoMode }), cookies);
}

function kakaoAuthorizeLocation(env, config, state, { reauth = false, quiet = false } = {}) {
  const qs = new URLSearchParams();
  qs.set("client_id", kakaoRestApiKey(env));
  qs.set("redirect_uri", config.redirectUri);
  qs.set("response_type", "code");
  qs.set("state", state);
  // 본인 확인은 카카오 로그인 화면을 다시 띄운다. 카카오톡 인앱 브라우저의 자동 로그인·잇기 확인은 화면 없이 지나간다(카카오 문서: prompt=none).
  if (reauth) qs.set("prompt", "login");
  else if (quiet) qs.set("prompt", "none");
  return `https://kauth.kakao.com/oauth/authorize?${qs.toString()}`;
}

// V22.9.91 계정 잇기 확인(/my/account-link 의 POST, auth/kakao-account-link.js handleMyAccountLinkStart). 지금 로그인한 사람이 잇기 제안의
// 카카오 계정을 가졌는지 카카오 로그인으로 다시 확인한다. 연결 모드처럼 세션 사용자를 상태와 쿠키에 묶는다. 인앱 브라우저는 화면 없이(prompt=none)
// 지나가고, 그게 안 되면 확인 화면이 interactive 로 다시 보낸다. 설정이 준비되지 않았으면 null(확인 화면이 안내한다).
// V22.9.117: relogin 은 ‘다른 카카오 계정’ 화면의 다시 확인이다. 보통 브라우저에서만 카카오 로그인 화면을 새로 띄워(prompt=login) 브라우저에 로그인된
// 다른 카카오 계정 대신 고를 수 있게 한다. 인앱 브라우저는 카카오톡 계정 그대로라 전과 같다(카카오 문서: 인앱은 prompt=login 없음).
async function kakaoAccountLinkAuthorizeResponse(request, env, { userId = "", offerUserId = "", interactive = false, relogin = false } = {}) {
  const config = inspectKakaoLoginConfig(env);
  if (!config.ready || !userId || !offerUserId) return null;
  const origin = new URL(request.url).origin;
  if (config.publicOrigin && origin !== config.publicOrigin) return redirectResponse(`${config.publicOrigin}/my/account-link`);
  const inApp = isKakaoTalkInAppBrowser(request);
  const quiet = !interactive && inApp;
  const payload = { nonce: randomState(), user_id: userId, mode: "account-link", household_id: "", return_to: "/my", offer: offerUserId };
  if (quiet) payload.auto = 1;
  const state = await signedPurposeToken(env, "kakao-oauth", payload, 600);
  return redirectResponseWithCookies(kakaoAuthorizeLocation(env, config, state, { quiet, reauth: !!relogin && !inApp }), [
    `kakao_oauth_state=${encodeURIComponent(state)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
    `kakao_oauth_link_user=${encodeURIComponent(userId)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
    "kakao_oauth_reauth_household=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    "kakao_oauth_return_to=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
  ]);
}

async function fetchKakaoProfileByCode(env, url, code = "") {
  const redirectUri = getKakaoRedirectUri(env, url);
  const tokenBody = new URLSearchParams();
  tokenBody.set("grant_type", "authorization_code");
  tokenBody.set("client_id", kakaoRestApiKey(env));
  tokenBody.set("redirect_uri", redirectUri);
  tokenBody.set("code", code);
  if (kakaoClientSecret(env)) tokenBody.set("client_secret", kakaoClientSecret(env));

  const tokenRes = await fetch("https://kauth.kakao.com/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" },
    body: tokenBody,
  });
  const tokenText = await tokenRes.text();
  if (!tokenRes.ok) throw kakaoStageError("token", `Kakao token endpoint returned ${tokenRes.status}`);
  let token = null;
  try {
    token = JSON.parse(tokenText);
  } catch (err) {
    throw kakaoStageError("token", "Kakao token response was not valid JSON");
  }
  if (!token?.access_token) throw kakaoStageError("token", "Kakao access token missing");

  const meRes = await fetch("https://kapi.kakao.com/v2/user/me", {
    headers: { authorization: `Bearer ${token.access_token}` },
  });
  const meText = await meRes.text();
  if (!meRes.ok) throw kakaoStageError("profile", `Kakao profile endpoint returned ${meRes.status}`);
  let me = null;
  try {
    me = JSON.parse(meText);
  } catch (err) {
    throw kakaoStageError("profile", "Kakao profile response was not valid JSON");
  }
  const kakaoId = String(me.id || "");
  const nickname = String(me?.properties?.nickname || me?.kakao_account?.profile?.nickname || "카카오사용자").slice(0, 80);
  if (!kakaoId) throw kakaoStageError("profile", "Kakao id missing");
  return { kakaoId, nickname, raw: me };
}

function kakaoStageError(stage, message) {
  const err = new Error(message);
  err.kakaoStage = stage;
  return err;
}

function kakaoLoginTraceId() {
  return `K${randomState().slice(0, 7).toUpperCase()}`;
}

function kakaoCallbackErrorMessage(stage = "", traceId = "") {
  const suffix = traceId ? ` 문제가 계속되면 관리자에게 오류 코드 ${traceId}를 알려주세요.` : "";
  const messages = {
    cancelled: "카카오 로그인을 취소했습니다. 다시 시도하거나 아래 다른 방법으로 접속할 수 있습니다.",
    provider: `카카오에서 로그인 요청을 완료하지 못했습니다. 잠시 후 다시 시도해주세요.${suffix}`,
    state: "로그인 확인 시간이 지났습니다. 카카오 로그인을 처음부터 다시 시도하거나 아래 다른 방법으로 접속해주세요.",
    config: "카카오 로그인 설정을 확인하고 있습니다. 오류 화면으로 보내지 않도록 로그인을 잠시 막았으며, 아래 다른 방법으로 접속할 수 있습니다.",
    token: `카카오 인증 확인에 실패했습니다. 잠시 후 다시 시도하거나 아래 다른 방법으로 접속해주세요.${suffix}`,
    profile: `카카오 프로필을 불러오지 못했습니다. 잠시 후 다시 시도하거나 아래 다른 방법으로 접속해주세요.${suffix}`,
    account: `로그인은 확인됐지만 계정 정보를 저장하지 못했습니다. 기존 기록은 변경되지 않았습니다.${suffix}`,
    // V22.9.91: 같은 곳(IP)에서 카카오 로그인이 짧은 시간에 많으면 잠시 막는다. 예전에는 ‘확인 시간이 지났습니다’로 보여 이유가 달랐다.
    // V22.9.126 FC-8: 막히면 15분쯤 풀리지 않는다(운영 함수의 막힘 시간). 예전 ‘1~2분’ 은 실제와 달랐다.
    busy: "카카오 로그인 요청이 잠시 많아 처리하지 못했습니다. 15분쯤 뒤 다시 시도하거나 아래 다른 방법으로 접속해주세요.",
    // V22.9.126 FC-8 3차: 시도 제한 기능 자체를 확인하지 못했을 때(장애, 503)는 막힘이 아니라 곧 풀릴 수 있어 15분을 말하지 않는다.
    busy_unavailable: "카카오 로그인을 지금 확인하지 못했습니다. 잠시 후 다시 시도하거나 아래 다른 방법으로 접속해주세요.",
  };
  return messages[String(stage || "")] || `카카오 로그인을 완료하지 못했습니다. 기존 기록은 변경되지 않았습니다.${suffix}`;
}

// V22.9.148(Codex 7차 검토 — V148:C-79): 관제에 남기는 카카오 로그인 오류 이름(아래 handleKakaoLoginCallback). 정해 둔 이름이 아니면 ‘[값 생략]’.
// V22.9.148(Codex 8차 검토 — V148:C-89): 이름의 꼴(소문자·밑줄)만 보면 ‘private_family_memo’ 처럼 누구나 주소에 적어 보낸 말이 그대로 관제에 남았다(가리기도 그
// 꼴은 지우지 않는다). OAuth 2.0(RFC 6749 4.1.2.1)·OpenID Connect(Core 3.1.2.6)가 정한 인가 오류 이름만 남긴다 — 카카오가 돌려주는 값(access_denied·
// consent_required 등)은 그 안에 있다. 이름표 밖의 값은 갈래(취소·비회원 판정)는 그대로 고르고 상세에만 남기지 않는다.
const KAKAO_OAUTH_ERROR_NAMES_V229148 = new Set([
  "invalid_request", "unauthorized_client", "access_denied", "unsupported_response_type", "invalid_scope", "server_error", "temporarily_unavailable",
  "interaction_required", "login_required", "account_selection_required", "consent_required", "invalid_request_uri", "invalid_request_object",
  "request_not_supported", "request_uri_not_supported", "registration_not_supported",
]);
function kakaoOauthErrorNameV229148(value = "") {
  const text = String(value || "");
  return KAKAO_OAUTH_ERROR_NAMES_V229148.has(text) ? text : "[값 생략]";
}

async function handleKakaoLoginCallback(request, env, url) {
  const reauthHouseholdId = String(getCookie(request, "kakao_oauth_reauth_household") || "").trim();
  const reauthReturnTo = safeUserReturnPath(getCookie(request, "kakao_oauth_return_to") || "/my/households", "/my/households");
  const reauthRequested = !!reauthHouseholdId;
  const clearOauthCookies = [
    "kakao_oauth_state=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    "kakao_oauth_link_user=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    "kakao_oauth_reauth_household=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    "kakao_oauth_return_to=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
  ];
  const traceId = kakaoLoginTraceId();
  // V22.9.104 L-1: 카카오톡 인앱 브라우저에서 보통 로그인(서명된 상태의 mode login)이 실패·취소되면 긴 로그인 화면 대신 시작 화면에 같은 말을 띄우고
  // 돌아갈 곳(next)을 그대로 싣는다. 인앱이 아니거나 연결·본인 확인 흐름이면 예전 로그인 화면 그대로다.
  const callbackErrorHtml = (message) => (flowProof?.mode === "login" && isKakaoTalkInAppBrowser(request)
    ? kakaoStartOrLoginHtml(request, env, { error: message, returnTo: safeUserReturnPath(String(flowProof?.next || ""), "") })
    : renderUserLoginHtml(env, message));
  const errorResponse = (stage, status = 500) => reauthRequested
    ? redirectResponseWithCookies(addQueryToUrl(reauthReturnTo, { err: stage === "cancelled" ? "kakao_reauth_cancelled" : "kakao_reauth_failed" }), clearOauthCookies)
    : htmlResponseWithCookies(
      callbackErrorHtml(kakaoCallbackErrorMessage(stage, ["cancelled", "state", "config", "busy", "busy_unavailable"].includes(stage) ? "" : traceId)),
      status,
      clearOauthCookies
    );
  // V22.9.91: 서명된 상태를 먼저 읽어 자동 로그인(auto)·계정 잇기(account-link) 흐름이 실패했을 때 갈 곳을 고른다. 서명만 확인한 값이라
  // 갈 곳을 고르는 데만 쓰고, 로그인·연결 판단은 아래에서 쿠키와 견준 stateProof 로 한다.
  let flowProof = null;
  try { flowProof = await readPurposeToken(env, "kakao-oauth", String(url.searchParams.get("state") || "")); } catch (_) { flowProof = null; }
  const autoMode = flowProof?.mode === "login" && flowProof?.auto === 1;
  const accountLinkMode = flowProof?.mode === "account-link";
  // 자동 로그인이 안 되면(비회원·오류·쿠키 막힘) 지금처럼 로그인 화면으로 간다. 하루 동안 다시 보내지 않고(skip), 주소의 auto=0 이 쿠키 없이도 되풀이를 끊는다.
  const autoFallback = () => redirectResponseWithCookies(kakaoAutoLoginFallbackLocation(String(flowProof?.next || "")), [...clearOauthCookies, kakaoAutoLoginCookie("skip")]);
  const accountLinkError = (code) => redirectResponseWithCookies(`/my/account-link?err=${encodeURIComponent(code)}`, clearOauthCookies);
  let stage = "state";
  try {
    // V22.9.148(Codex 7차 검토 — V148:C-79): 주소의 error 값은 누구나 바꿔 보낼 수 있다(카카오가 돌려주는 값은 ‘access_denied’ 같은 OAuth 오류 이름이다). 관제에는
    // 정해 둔 오류 이름만 남기고(위 kakaoOauthErrorNameV229148 — V148:C-89), 추적 번호는 그 앞에 둔다 — 값 뒤에 두면 값에 든 ‘Supabase 400: ’ 를 가리기가 DB 오류 글로
    // 읽어 추적 번호까지 지웠다.
    const oauthError = String(url.searchParams.get("error") || "");
    if (oauthError && accountLinkMode) {
      rememberOpsEvent({ kind: "kakao_account_link_kakao_error", severity: "info", path: "/auth/kakao/callback", method: "GET", detail: `trace=${traceId};error=${kakaoOauthErrorNameV229148(oauthError)}` });
      return accountLinkError(flowProof.auto === 1 ? "kakao_retry" : oauthError === "access_denied" ? "cancelled" : "kakao_unavailable");
    }
    if (oauthError && autoMode) {
      // 카카오 문서: prompt=none 에서 회원이 아니면 consent_required 다. 그때는 로그인하지 않은 화면을 보인다(동의 화면으로 보내지 않는다).
      const nonmember = ["consent_required", "login_required", "interaction_required"].includes(oauthError);
      rememberOpsEvent({ kind: nonmember ? "kakao_auto_login_nonmember" : "kakao_auto_login_error", severity: nonmember ? "info" : "warn", path: "/auth/kakao/callback", method: "GET", detail: `trace=${traceId};error=${kakaoOauthErrorNameV229148(oauthError)}` });
      return autoFallback();
    }
    if (oauthError) {
      const cancelled = oauthError === "access_denied";
      rememberOpsEvent({
        kind: cancelled ? "kakao_login_cancelled" : "kakao_login_provider_error",
        severity: cancelled ? "info" : "warn",
        path: "/auth/kakao/callback",
        method: "GET",
        detail: `trace=${traceId};error=${kakaoOauthErrorNameV229148(oauthError)}`,
      });
      return errorResponse(cancelled ? "cancelled" : "provider", 400);
    }
    const config = inspectKakaoLoginConfig(env);
    if (!config.ready) {
      rememberOpsEvent({ kind: "kakao_login_config_blocked", severity: "error", path: "/auth/kakao/callback", method: "GET", detail: `${config.issues.join(",") || "disabled"};trace=${traceId}` });
      if (autoMode) return autoFallback();
      if (accountLinkMode) return accountLinkError("kakao_unavailable");
      return errorResponse("config", 503);
    }
    const code = String(url.searchParams.get("code") || "");
    const state = String(url.searchParams.get("state") || "");
    const savedState = getCookie(request, "kakao_oauth_state");
    const stateProof = await readPurposeToken(env, "kakao-oauth", state);
    if (!code || !state || !savedState || !constantTimeTextEqual(state, savedState) || !stateProof) {
      rememberOpsEvent({
        kind: "kakao_login_state_mismatch",
        severity: "warn",
        path: "/auth/kakao/callback",
        method: "GET",
        detail: `code=${code ? "set" : "missing"};state=${state ? "set" : "missing"};cookie=${savedState ? "set" : "missing"};trace=${traceId}`,
      });
      if (autoMode) return autoFallback();
      if (accountLinkMode) return accountLinkError("expired");
      return errorResponse("state", 400);
    }
    // 이 한도는 성공해도 풀리지 않는다(V22.9.30 감사: 같은 곳의 입장 수는 성공으로 지우지 않는다). 자동 로그인도 카카오가 코드를 준 요청만 센다.
    // V22.9.91 독립 검토: 자동 로그인은 따로 센다. 같은 IP(통신사 공유 IP·회사)의 자동 로그인이 손으로 누른 로그인을 ‘요청이 많아요’로 막지 않게 한다.
    // 자동 로그인 칸이 차면 로그인 화면으로 가고(하루 쉼), 그때 손으로 누른 로그인은 원래 칸을 쓴다.
    // V22.9.126 FC-8: 손으로 누른 로그인 칸만 20 → 50(운영 함수가 50 에서 자른다). 주소를 함께 쓰는 곳에서 여럿이 가입하면 20번에 걸렸다.
    // 화면 없는 자동 로그인 칸은 20 그대로 둔다(자동 토큰 교환을 넓히지 않는다).
    const callbackAttempt = await recordAuthAttempt(env, request, autoMode ? "/auth/kakao/callback#auto" : "/auth/kakao/callback", false, {limit: autoMode ? 20 : 50});
    if (!callbackAttempt.allowed) {
      if (autoMode) return autoFallback();
      // V22.9.126 FC-8 3차: 장애(unavailable)는 ‘요청이 많아 15분쯤’ 이 아니라 ‘잠시 후 다시’ 로 알린다(계정 잇기는 있던 kakao_unavailable 문구).
      if (accountLinkMode) return accountLinkError(callbackAttempt.unavailable ? "kakao_unavailable" : "busy");
      return callbackAttempt.unavailable ? errorResponse("busy_unavailable", 503) : errorResponse("busy", 429);
    }
    // V22.9.126 FC-9: 가계부 쿠키가 있는 본인 확인은 삭제(household-delete)·양도(owner-transfer) 두 용도다. 용도는 서명된 상태가 정한다.
    const householdReauthModes = ["household-delete", "owner-transfer"];
    if (stateProof.user_id !== (getCookie(request, "kakao_oauth_link_user") || "") || (reauthRequested && !(reauthHouseholdId === "credential-change" ? stateProof.mode === "credential-change" : householdReauthModes.includes(stateProof.mode)))) return errorResponse("state", 400);
    if (householdReauthModes.includes(stateProof.mode) && stateProof.household_id !== reauthHouseholdId) return errorResponse("state", 400);
    if (reauthRequested && /KAKAOTALK/i.test(request.headers.get("user-agent") || "")) return errorResponse("state", 403);
    stage = "token";
    const profile = await fetchKakaoProfileByCode(env, url, code);
    stage = "account";
    const linkUserId = getCookie(request, "kakao_oauth_link_user");
    const currentUserId = await verifyUserSession(request, env);
    if (reauthRequested) {
      if (!linkUserId || !currentUserId || !constantTimeTextEqual(linkUserId, currentUserId)) {
        return redirectResponseWithCookies(addQueryToUrl(reauthReturnTo, { err: "kakao_reauth_failed" }), clearOauthCookies);
      }
      const [identityMatches, { role, failed: roleCheckFailed }] = await Promise.all([
        kakaoLoginIdentityMatchesUser(env, currentUserId, profile.kakaoId),
        // V22.9.93: 비밀번호 변경 재인증에는 가계부가 없다(쿠키 값 credential-change). 조회하면 uuid 칸에 글자를 넣어 허위 경보만 남는다.
        stateProof.mode === "credential-change" ? { role: "", failed: false } : readHouseholdRoleOrFailure(env, currentUserId, reauthHouseholdId, { path: "/auth/kakao/callback", method: "GET" }),
      ]);
      if (!identityMatches) {
        rememberOpsEvent({ kind: "kakao_reauth_identity_mismatch", severity: "warn", path: "/auth/kakao/callback", method: "GET", detail: `trace=${traceId}` });
        return redirectResponseWithCookies(addQueryToUrl(reauthReturnTo, { err: "kakao_reauth_account_mismatch" }), clearOauthCookies);
      }
      if (stateProof.mode === "credential-change") {
        const proof = await makeCredentialProof(env, currentUserId);
        // V22.9.152: 카카오로 본인 확인을 마친 뒤의 안내는 비밀번호 설정 쪽 말이다(kakao_reauth_credential_verified). 예전에는 비밀번호로 확인한 뒤 카카오를
        // 잇는 길의 말(account_reauth_verified — ‘카카오 로그인 연결을 진행’)을 같이 써 1번 칸의 ‘2번에서 정하세요’ 와 어긋났다.
        return redirectResponseWithCookies("/my/backup-login?msg=kakao_reauth_credential_verified", [...clearOauthCookies, `ab_credential_reauth=${encodeURIComponent(proof)}; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Lax`]);
      }
      const transferReauth = stateProof.mode === "owner-transfer";
      if (roleCheckFailed) return redirectResponseWithCookies(addQueryToUrl(reauthReturnTo, { err: "household_role_check_failed" }), clearOauthCookies);
      if (role !== "owner") return redirectResponseWithCookies(addQueryToUrl(reauthReturnTo, { err: transferReauth ? "owner_transfer_not_owner" : "household_delete_owner_only" }), clearOauthCookies);
      const reauthToken = await makeHouseholdDeleteReauthToken(env, currentUserId, reauthHouseholdId, transferReauth ? "owner-transfer" : "household-delete");
      return redirectResponseWithCookies(addQueryToUrl(reauthReturnTo, { msg: transferReauth ? "kakao_reauth_verified_transfer" : "kakao_reauth_verified" }), [
        ...clearOauthCookies,
        `${householdDeleteReauthCookieName()}=${encodeURIComponent(reauthToken)}; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Lax`,
      ]);
    }
    if (stateProof.mode === "account-link") {
      if (!linkUserId || !currentUserId || !constantTimeTextEqual(linkUserId, currentUserId)) return accountLinkError("session");
      const linkProof = await kakaoAccountLinkProofAfterKakao(env, { userId: currentUserId, kakaoId: profile.kakaoId, offerUserId: String(stateProof.offer || ""), mode: "confirm", next: "/my" });
      if (linkProof.ok) return redirectResponseWithCookies("/my/account-link/run", [...clearOauthCookies, linkProof.cookie]);
      rememberOpsEvent({ kind: "kakao_account_link_check_failed", severity: "warn", path: "/auth/kakao/callback", method: "GET", detail: `${linkProof.reason};trace=${traceId}` });
      // V22.9.117: 확인한 카카오 계정이 이 웹 계정 것이 아니거나(kakao_account_mismatch), 제안의 카카오 계정을 이 웹 계정 것으로 확인하지 못했으면
      // (kakao_offer_unverified) 이유를 보인다.
      return ["kakao_account_mismatch", "kakao_offer_unverified"].includes(linkProof.reason) ? accountLinkError(linkProof.reason) : redirectResponseWithCookies("/my", clearOauthCookies);
    }
    if (linkUserId && currentUserId && linkUserId === currentUserId) {
      if (stateProof.mode !== "link" || !(await verifyCredentialProof(request, env, currentUserId))) return errorResponse("state", 403);
      await linkKakaoLoginToUser(env, profile.kakaoId, currentUserId, profile);
      return redirectResponseWithCookies("/my?msg=kakao_linked", clearOauthCookies);
    }
    // V22.9.91 독립 검토: 자동 로그인(auto)은 새 계정을 만들지 않는다. 이 카카오 계정의 웹 계정이 이미 있을 때만 들인다.
    // V22.9.114: 화면 있는 보통 로그인(login, auto 아님)은 새 계정을 만든다(V22.9.95 R-9 의 동의 체크 조건을 뺐다 — 로그인 화면·시작 화면의 단추 아래
    // ‘계속하면 이용약관에 동의한 것으로 봅니다’ 한 줄을 보고 누른 로그인이다). 만들었으면 안내 확인 기록(consent:<id>, via kakao)을 남긴다.
    const screenLogin = stateProof.mode === "login" && !autoMode;
    let createdUser = null;
    let user = autoMode ? await findUserByKakaoLoginId(env, profile.kakaoId) : await ensureKakaoLoginUser(env, profile.kakaoId, profile.nickname, { allowCreate: true, onCreated: (created) => { createdUser = created; } });
    if (autoMode && !user?.id) {
      rememberOpsEvent({ kind: "kakao_auto_login_no_account", severity: "info", path: "/auth/kakao/callback", method: "GET", detail: `trace=${traceId}` });
      return autoFallback();
    }
    // V22.9.104 L-3: 방금 남긴 안내 확인 기록은 쿠키 ab_cs=1 로 이어진다(기록이 실패하면 쿠키를 적지 않는다 — 다음 로그인이 다시 읽는다).
    // V22.9.188: 아래에서 서로 기다릴 까닭이 없는 일을 함께 시작한다(before = 시작만 해 두고 쓰는 자리에서 기다린다. 쓰기 전에 다른 까닭으로 끝나도 처리되지 않은 거절이 되지 않게 표시한다).
    // 답·쿠키·실패했을 때의 갈래는 예전 그대로다. 읽는 것과 이 사람의 안내 확인 기록 하나뿐이고, 세션 문자열은 쿠키로 줄 때까지 아무 데도 남지 않는다.
    const before = (job) => { job.catch(() => {}); return job; };
    const consentRecording = createdUser?.id ? before(recordSignupConsent(env, createdUser.id, "kakao")) : null;
    // 새 계정의 안내 확인 기록은 다른 일이 실패해 오류로 답할 때도 끝나기를 기다린다 — 답한 뒤의 일은 Worker 가 끊을 수 있다(앞 판은 기록을 마친 뒤에 다음 일을 시작했다).
    const afterConsent = async (err) => { await consentRecording?.catch(() => {}); throw err; };
    if (!user?.id) throw kakaoStageError("account", "Kakao user provisioning failed");
    // V22.9.81 U-23: 프로필 이름 끝의 ‘(통합됨)’은 계정 통합 표식이라 떼고 쓴다(사용자를 만들 때와 같다). 그대로 쓰면 세션 확인이
    // 통합된 계정으로 보고 로그인을 거절했고, 다음 로그인에는 저장된 이름이 자리표시가 아니라서 풀리지 않았다.
    const profileName = mergedMarkerFreeName(profile.nickname, 80);
    if (user?.id && profileName && isPlaceholderUserNickname(user.nickname) && !isPlaceholderUserNickname(profileName)) {
      await supabase(env, `/rest/v1/users?id=eq.${encodeURIComponent(user.id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ nickname: profileName }),
      }).catch(afterConsent);
      user = { ...user, nickname: profileName };
    }
    // V22.9.104 L-3: 세션을 만들 때 안내 확인 기록을 한 번 읽어(새 계정은 방금 남긴 결과) 홈 띠 쿠키(ab_cs)를 적는다. 가계부 목록과 함께 읽는다.
    const loginNext = stateProof.mode === "login" ? safeUserReturnPath(String(stateProof.next || ""), "") : "";
    const linkChecking = before(kakaoAccountLinkProofAfterKakao(env, { userId: user.id, kakaoId: profile.kakaoId, offerUserId: user.id, mode: "login", next: loginNext || "/my" }));
    const sessionMaking = before(makeUserSession(env, user.id)), backupReading = before(hasBackupLoginIdentity(env, user));
    const [existingHouseholds, consentRead] = await Promise.all([
      fetchUserHouseholds(env, user.id),
      consentRecording ? consentRecording.then((recorded) => (recorded ? true : null)) : readSignupConsentState(env, user.id),
    ]).catch(afterConsent);
    // V22.9.104 통합 검토 → V22.9.114: 화면 있는 로그인(screenLogin, 안내 한 줄을 본 로그인)인데 이미 있던 계정에 기록이 없으면(V22.9.95 전에 만든 계정,
    // 단톡방에서 먼저 써 봇이 만든 계정) 여기서 남긴다. 남기지 않으면 홈에서 안내 띠를 또 본다. 저장에 실패하면 ab_cs=0(띠가 다시 받는다).
    // 화면 없는 자동 로그인(auto)은 남기지 않는다(홈 띠가 받는다). 주소를 꾸며 auto=1 에 무엇을 붙여도 화면 없는 로그인이라 남기지 않는다(독립 검토 P2-1).
    const consentState = consentRead === false && screenLogin && !createdUser?.id
      ? await recordSignupConsent(env, user.id, "kakao")
      : consentRead;
    // V22.9.91 계정 잇기: 이 카카오 계정의 단톡방 기록 계정이 따로 있으면(잇기 제안) 합치기 단계(/my/account-link/run)로 보낸다.
    // 제안 표는 이 카카오 id 로 방금 확인했을 때만 합치기 표를 준다. 읽지 못하면 지금처럼 가계부로 간다.
    // V22.9.117: 같은 웹 계정의 다른 카카오 로그인이면 표를 주지 않는다(other_login_needs_confirm) — /my 의 확인 화면에서 단추를 눌러야 잇는다.
    let linkProof = null;
    try {
      linkProof = await linkChecking;
    } catch (linkErr) {
      // V22.9.148(Codex 6차 검토 — V148:C-61): Worker 진단(추적 번호)을 DB 오류 글 앞에 둔다 — 관제 가리기는 첫 ‘Supabase 상태: ’ 뒤를 글 끝까지 응답 본문으로 본다.
      rememberOpsEvent({ kind: "kakao_account_link_check_failed", severity: "warn", path: "/auth/kakao/callback", method: "GET", detail: `trace=${traceId};${safeError(linkErr)}` });
    }
    // V22.9.91 독립 검토: 자동 로그인은 가계부가 있거나 이을 계정이 있는 사람만 들인다. 빈 웹 계정에 말없이 들이면 첫 가계부 만들기
    // 화면이 나와, 단톡방 가계부가 따로 있는 사람이 거기서 새 가계부를 만들어 기록이 갈라질 수 있다. 그런 사람은 지금처럼 로그인 화면을 본다.
    // V22.9.104 L-1: 다만 안내 확인 기록이 있는 빈 계정(이을 계정 없음)은 기본 가계부를 만들어 들인다. 기록이 없거나 읽지 못하면 지금처럼 시작 화면으로 간다
    // (V22.9.114 에서도 유지 — 화면 없는 로그인으로 빈 계정을 조용히 활성화하지 않는다. 시작 화면의 ‘카카오로 계속하기’ 가 화면 있는 로그인이다).
    // ‘이을 계정 없음’은 잇기 확인이 끝나 제안이 없었거나(no_offer) 스위치가 꺼진(disabled) 때만이다. 확인이 실패했거나(제안 표 읽기 오류) 다른 결과
    // (카카오 계정 불일치)면 이을 계정이 있을 수 있어 가계부를 만들지 않고 예전처럼 첫 가계부 화면(자동 로그인은 시작 화면)으로 간다.
    const emptyAccount = !existingHouseholds.length && !linkProof?.ok;
    const noLinkOffer = ["no_offer", "disabled"].includes(String(linkProof?.reason || ""));
    if (autoMode && emptyAccount && (consentState !== true || !noLinkOffer)) {
      rememberOpsEvent({ kind: "kakao_auto_login_empty_account", severity: "info", path: "/auth/kakao/callback", method: "GET", detail: `trace=${traceId}` });
      return autoFallback();
    }
    // V22.9.129 독립 검토 P2 둘: 카카오톡 밖의 브라우저(PC)의 화면 없는 로그인은 단톡방 ‘웹 가계부 열기’ 의 방 표식 길 하나에만 쓴다(시작 처리가 그 조건으로만
    // 허락한다). 인앱과 달리 이 브라우저의 카카오 계정이 단추를 누른 사람인지 알 수 없으므로(공용·가족 PC 에 남은 다른 사람의 카카오 로그인), 그 계정이
    // 그 표식의 가계부를 읽을 수 있을 때만 세션을 준다. 빈 계정(위 조건을 지나온 안내 확인 기록이 있는 빈 계정 포함 — 인앱처럼 기본 가계부를 만들지도
    // 않는다)·그 방을 못 읽는 계정·계정 잇기 제안이 걸린 계정(합치기는 사람이 누른 로그인에서만 돈다)은 세션 없이 로그인 화면으로 보낸다.
    if (autoMode && !isKakaoTalkInAppBrowser(request)) {
      const roomEntryId = kakaoRoomEntryHouseholdIdV229129(loginNext);
      const opensRoom = !!roomEntryId && !linkProof?.ok && kakaoRoomQuietLoginEnabledV229129(env)
        && existingHouseholds.some((item) => String(item?.id || "") === roomEntryId && canReadMyHousehold(String(item?.role || "").toLowerCase()));
      if (!opensRoom) {
        rememberOpsEvent({ kind: "kakao_auto_login_room_closed", severity: "info", path: "/auth/kakao/callback", method: "GET", detail: `${!roomEntryId ? "no_room" : !kakaoRoomQuietLoginEnabledV229129(env) ? "switched_off" : linkProof?.ok ? "link_offer" : existingHouseholds.length ? "not_readable" : "empty_account"};trace=${traceId}` });
        return autoFallback();
      }
    }
    // V22.9.104 L-1(사용자 2026-11-06 "바로 가계부 홈이 나와야"): 카카오 로그인(화면 있는 로그인이든 자동 로그인이든)인데 가계부가 없고 이을 계정도
    // 없으면 첫 가계부 만들기 화면(/my/households?first=1#create)으로 보내지 않고 ‘내 가계부’ 하나를 이 사람 소유로 만든 뒤 돌아갈 곳(없으면 /app)으로 간다.
    // 만들기는 /my/create 폼과 같은 순서(createHouseholdForUserV229104, 새 SQL 없음)다. 잇기 제안이 있으면(linkProof.ok) 만들지 않고 합치기 단계로 간다.
    // 만들지 못하면 예전처럼 첫 가계부 화면으로 가고(자동 로그인은 시작 화면), 운영 이벤트(warn)를 남긴다. 이름은 가계부 기본 설정 띠(V22.9.102)가 정하게 한다.
    // 카카오톡 인앱 브라우저에서만 만든다(독립 검토 P2-2: 사용자 결정 B-1 은 인앱 동의 한 번 → 기본 가계부. 인앱이 아닌 브라우저는 예전처럼 첫 가계부 화면에서
    // 만들기·초대코드 참여를 고른다 — 데스크톱에서 초대코드로 참여하려고 온 사람에게 빈 가계부를 만들지 않으려고).
    let firstHousehold = null;
    if (emptyAccount && noLinkOffer && isKakaoTalkInAppBrowser(request)) {
      try {
        const made = await createHouseholdForUserV229104(env, user.id, KAKAO_FIRST_HOUSEHOLD_NAME, mergedMarkerFreeName(user.nickname || "", 40) || "내");
        firstHousehold = made?.household?.id ? made.household : null;
        if (firstHousehold) rememberOpsEvent({ kind: "kakao_first_household", severity: "info", path: "/auth/kakao/callback", method: "GET", detail: `${made.existed ? "existed" : createdUser?.id ? "new_account" : "empty_account"};${autoMode ? "auto" : "login"};trace=${traceId}` });
      } catch (householdErr) {
        // V22.9.148(Codex 6차 검토 — V148:C-61): Worker 진단(추적 번호)을 DB 오류 글 앞에 둔다 — 관제 가리기는 첫 ‘Supabase 상태: ’ 뒤를 글 끝까지 응답 본문으로 본다.
        rememberOpsEvent({ kind: "kakao_first_household_failed", severity: "warn", path: "/auth/kakao/callback", method: "GET", detail: `trace=${traceId};${safeError(householdErr)}` });
      }
      if (autoMode && !firstHousehold) return autoFallback();
    }
    // 방금 만든 첫 가계부로 갈 때는 돌아갈 곳의 household_id 를 뺀다(그 가계부의 참여자가 아니라 404 화면이 나온다, 독립 검토 P3-1).
    const firstNext = firstHousehold ? withoutHouseholdIdV229104(loginNext) : "";
    const next = existingHouseholds.length ? (loginNext || "/my") : firstHousehold ? (firstNext && firstNext !== "/my" ? firstNext : "/app") : "/my/households?first=1#create";
    const session = await sessionMaking;
    const cookies = [
      ...clearOauthCookies,
      `ab_user=${encodeURIComponent(session)}; Path=/; Max-Age=1209600; HttpOnly; Secure; SameSite=Lax`,
    ];
    // V22.9.102 가계부 기본 설정 띠: 내 계정 로그인 비밀번호 유무를 로그인 때 한 번 확인해 쿠키(ab_bk=1/0, 14일)에 적는다. 홈은 이 쿠키만 보고
    // ‘로그인 비밀번호’ 항목을 띄운다(DB 읽기 0회). 확인에 실패하면 쿠키를 적지 않는다(모름 = 띄우지 않음).
    try { cookies.push(backupLoginKnownCookie(await backupReading)); } catch (_) {}
    // 동의 기록을 읽지 못했으면(모름) 이 브라우저에 남은 앞 사람의 ab_cs 를 지운다(모름 = 팝업 없음, 독립 검토 P3-4).
    cookies.push(consentState === null ? clearConsentStateCookie() : consentStateCookie(consentState));
    // 다시 카카오로 로그인했으니 자동 로그인 멈춤(로그아웃 off·비회원 skip)을 푼다. 쿠키가 있을 때만 지운다.
    // 자동 로그인은 되풀이 막기(try, 10분)를 남긴다(V22.9.91 독립 검토). 세션이 붙지 않거나 확인에서 거절되면 다음 화면이 자동 로그인을
    // 다시 보내지 않고 로그인 화면을 보인다. 예전에는 여기서 지워 같은 자리를 되풀이할 수 있었다.
    if (!autoMode && getCookie(request, "ab_kakao_auto")) cookies.push(kakaoAutoLoginCookie(""));
    if (linkProof?.ok) return redirectResponseWithCookies("/my/account-link/run", [...cookies, linkProof.cookie]);
    return redirectResponseWithCookies(next, cookies);
  } catch (err) {
    const failedStage = String(err?.kakaoStage || stage || "unknown");
    logWorkerError({ event: "kakao_login_error", path: "/auth/kakao/callback", method: "GET", label: failedStage, trace_id: traceId, error: err });
    rememberOpsEvent({ kind: "kakao_login_error", severity: "error", path: "/auth/kakao/callback", method: "GET", detail: `stage=${failedStage};trace=${traceId};${safeError(err)}` });
    if (accountLinkMode) return accountLinkError("kakao_unavailable");
    if (autoMode) return autoFallback();
    return errorResponse(failedStage, 500);
  }
}

// V22.9.91: 직접 누른 로그아웃(POST /my/logout)은 이 브라우저의 카카오톡 자동 로그인을 30일 멈춘다. 그러지 않으면 인앱 브라우저에서
// 로그아웃하자마자 /my 가 다시 자동 로그인한다. 다시 카카오로 로그인하면 풀린다. 세션이 풀려 부르는 다른 곳은 멈추지 않는다.
function handleMyLogout({ explicit = false } = {}) {
  // V22.9.102: 가계부 기본 설정 띠의 판정 쿠키(ab_setup·ab_bk)도 함께 지운다(다음 사람의 로그인에 남지 않게).
  // V22.9.104 L-3: 동의 팝업 쿠키(ab_cs)도 지운다.
  const cookies = ["ab_user=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax", ...clearSetupCookies(), clearConsentStateCookie()];
  // V22.9.164 W10(AGY 검토 C B4-1): 본인 확인·계정 잇기의 짧은 표(5~10분)도 지운다 — 방 본인 확인(ab_room_reauth, /my/room-reauth)·계정·보안(ab_credential_reauth)·
  // 삭제·양도(ab_household_delete_reauth)·계정 잇기(ab_account_link, /my/account-link). 표를 낸 곳과 같은 Path 로 지운다(Path 가 다르면 브라우저가 지우지 않는다).
  // 넷 다 그 사용자에 묶여 다른 사람이 쓸 수는 없지만, 로그아웃한 브라우저에 남겨 둘 까닭이 없다(예전에는 남았다).
  cookies.push(roomReauthClearCookieV229154(), "ab_credential_reauth=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax", clearHouseholdDeleteReauthCookie(), kakaoAccountLinkProofCookie(""));
  if (explicit) cookies.push(kakaoAutoLoginCookie("off"));
  return redirectResponseWithCookies("/my", cookies);
}
// @build:exports-start
export {
  handleKakaoLoginCallback, handleKakaoLoginStart, handleMyLogout,
  kakaoAccountLinkAuthorizeResponse,
};
// @build:exports-end
