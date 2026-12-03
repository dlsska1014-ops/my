// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import {
  claimOperationLease, operationLeaseOwner, parseStrictSettingsObject, safeError, settingsDataError,
  withSettingsRmwLease,
} from "../runtime/leases.js";
import { htmlResponse, redirectResponse } from "../runtime/http.js";
import { recordAuthAttempt, sha256Hex, trafficClientIp } from "./crypto-admin-session.js";
import { safeUserReturnPath } from "../admin/bulk-and-return-paths.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import {
  identityMergeRedirectSettingsKey, makeUserSession, userSessionSecret, verifyUserSession,
} from "./user-session.js";
import { makeCredentialProof } from "./identity-reauth.js";
import { fetchUserById } from "../data/users-household-create.js";
import { saveSettingValue } from "../my/reports-premium.js";
import { renderUserLoginHtml } from "../web/login-page-side-nav.js";
import { consentStateCookieFor } from "./kakao-start-screen.js";
import { getKakaoBotGroupKey } from "../kakao/group-links-first-record.js";
import {
  getKakaoIdentityAliases, hasChatFirstKakaoIdentity, trustedChatFirstSkillCaller,
} from "../kakao/identity-chat-first.js";
import { ensureUser } from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import { linkText } from "../domain/transactions-core.js";
// @build:imports-end

const KAKAO_WEB_CLAIM_KEY = "kakao_web_claims_v22928";
const KAKAO_WEB_CLAIM_TTL_MS = 10 * 60 * 1000;
const KAKAO_WEB_CLAIM_CAPACITY = 512;

function normalizeKakaoWebClaimCode(value = "") {
  const raw = String(value || "");
  if (raw.length > 64) return "";
  const code = raw.normalize("NFKC").toUpperCase().replace(/[\s-]/g, "");
  return /^[A-HJ-NP-Z2-9]{32}$/.test(code) ? code : "";
}

function makeKakaoWebClaimCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => alphabet[byte & 31]).join("");
}

function parseKakaoWebClaims(value) {
  const claims = parseStrictSettingsObject(value, "kakao_web_claims");
  for (const [hash, record] of Object.entries(claims)) {
    if (!/^[a-f0-9]{64}$/.test(hash) || !record || typeof record !== "object" || Array.isArray(record) ||
        typeof record.user_id !== "string" || !record.user_id || !Number.isInteger(record.session_version) || record.session_version < 1 ||
        !Number.isFinite(Date.parse(String(record.expires_at || "")))) throw settingsDataError("kakao_web_claims", "invalid_shape");
  }
  return claims;
}

function activeKakaoWebClaims(claims = {}, now = Date.now()) {
  return Object.fromEntries(Object.entries(claims).filter(([, record]) => Date.parse(record.expires_at) > now));
}

async function kakaoClaimUserUnmerged(env, userId = "", snapshot = {}) {
  const reuse = env.__AB_KAKAO_REQUEST?.createdUsers.has(String(userId)) && String(snapshot.userRow?.id) === String(userId);
  const user = reuse ? snapshot.userRow : await fetchUserById(env, userId);
  if (!user || String(user.kakao_user_key || "").startsWith("merged:") || /\(통합됨\)\s*$/.test(String(user.nickname || ""))) return false;
  // Do not use the process-local effective-user cache for bearer-credential decisions.
  const redirect = (reuse || snapshot.redirectUnderLease === true) && Object.prototype.hasOwnProperty.call(snapshot, "redirectValue") ? snapshot.redirectValue : await getSettingValueStrict(env, identityMergeRedirectSettingsKey(userId));
  return !redirect;
}

async function kakaoClaimSecurityVersion(env, userId = "") {
  const rows = await supabase(env, `/rest/v1/accountbook_user_security?user_id=eq.${encodeURIComponent(userId)}&select=session_version&limit=1`, { method: "GET" }) || [];
  const version = Number(rows[0]?.session_version || 0);
  return Number.isSafeInteger(version) && version > 0 ? version : 0;
}

async function initializeKakaoClaimSecurity(env, userId, assertFresh) {
  const observed = await kakaoClaimSecurityVersion(env, userId);
  if (observed) return observed;
  assertFresh();
  try {
    // A plain insert never overwrites a concurrently advanced security version.
    await supabase(env, "/rest/v1/accountbook_user_security", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ user_id: String(userId), session_version: 1 }),
    });
  } catch (err) {
    if (!/^Supabase 409\b/.test(safeError(err))) throw err;
  }
  assertFresh();
  const version = await kakaoClaimSecurityVersion(env, userId);
  if (!version) throw new Error("kakao_web_claim_security_unavailable");
  return version;
}

async function retainKakaoClaimTombstone(env, hash, expiresAt) {
  const expires = Date.parse(String(expiresAt || ""));
  if (!Number.isFinite(expires) || expires <= Date.now()) throw new Error("kakao_web_claim_expired");
  const lease = await claimOperationLease(env, {
    key: `kakao-web-claim-used:${hash}`, owner: operationLeaseOwner("kakao-web-claim-used"),
    leaseSeconds: Math.ceil((expires - Date.now()) / 1000) + 30,
  });
  const useExpiry = Date.parse(String(lease.locked_until || ""));
  if (!Number.isFinite(useExpiry) || useExpiry <= expires + 1000) throw new Error("kakao_web_claim_use_lease_invalid");
  // Deliberately do not release the use lease: both use and reissue revoke this hash.
  return lease.acquired;
}

async function issueKakaoWebClaim(env, userId = "") {
  userSessionSecret(env);
  const code = makeKakaoWebClaimCode();
  const hash = await sha256Hex(`kakao-web-claim:v1:${code}`);
  return await withSettingsRmwLease(env, `settings-rmw:${KAKAO_WEB_CLAIM_KEY}`, async ({ assertFresh }) => {
    const claims = activeKakaoWebClaims(parseKakaoWebClaims(await getSettingValueStrict(env, KAKAO_WEB_CLAIM_KEY)));
    if (!(await kakaoClaimUserUnmerged(env, userId))) throw new Error("kakao_web_claim_identity_changed");
    const sessionVersion = await initializeKakaoClaimSecurity(env, userId, assertFresh);
    for (const [previousHash, record] of Object.entries(claims)) {
      if (record.user_id !== String(userId)) continue;
      assertFresh();
      await retainKakaoClaimTombstone(env, previousHash, record.expires_at);
      delete claims[previousHash];
    }
    if (Object.keys(claims).length >= KAKAO_WEB_CLAIM_CAPACITY) throw new Error("kakao_web_claim_capacity");
    claims[hash] = { user_id: String(userId), session_version: sessionVersion, expires_at: new Date(Date.now() + KAKAO_WEB_CLAIM_TTL_MS).toISOString() };
    assertFresh();
    await saveSettingValue(env, KAKAO_WEB_CLAIM_KEY, JSON.stringify(claims));
    assertFresh();
    if (!(await kakaoClaimUserUnmerged(env, userId)) || await kakaoClaimSecurityVersion(env, userId) !== sessionVersion) throw new Error("kakao_web_claim_identity_changed");
    assertFresh();
    return code.match(/.{1,8}/g).join("-");
  });
}

async function kakaoPrivateWebLinkReply(request, env, payload, kakaoUserKey, nickname, origin) {
  const generic = linkText(origin);
  // V22.9.102 J-12: 단톡방에서는 코드를 주지 않는다(방에 노출). 대신 코드를 받는 곳(1:1 채팅)을 한 줄 알린다.
  if (getKakaoBotGroupKey(payload)) return `${generic}\n단톡방에서 기록한 같은 계정으로 웹을 이어 열려면 말해가계부 1:1 채팅에서 ‘웹 가계부 열기’ 를 보내 웹 연결 코드를 받으세요.`;
  if (!trustedChatFirstSkillCaller(request, env) || !hasChatFirstKakaoIdentity(payload, kakaoUserKey)) return generic;
  try {
    const user = await ensureUser(env, kakaoUserKey, nickname, getKakaoIdentityAliases(payload, kakaoUserKey), { create: false });
    if (!user?.id) return generic;
    const code = await issueKakaoWebClaim(env, user.id);
    return `${generic}\n\n카카오에 기록한 같은 계정으로 웹을 이어 열려면 아래 ‘웹 연결 코드’(8자 네 묶음, 32자)를 네 묶음 모두 복사해 붙여 넣어 주세요.\n${code}\n받은 뒤 10분 안에 1회만 사용할 수 있어요. 새 코드를 받으면 이전 코드는 만료됩니다.\n이 코드는 내 계정 접근용이므로 다른 사람이나 단톡방에 공유하지 마세요.\n웹에서 이름·예산을 마무리하고 ‘내 계정·보안’에서 이후 로그인 방법을 연결할 수 있어요.`;
  } catch (err) {
    rememberOpsEvent({ kind: "kakao_web_claim_issue_failed", severity: "error", path: "/skill", method: "POST", detail: safeError(err) });
    return `${generic}\n\n같은 카카오 기록을 여는 웹 연결 코드를 지금 준비하지 못했어요. 1:1 채팅에서 잠시 후 다시 ‘웹 가계부 열기’를 보내 주세요.`;
  }
}

async function handleMyKakaoClaim(request, env) {
  const form = await request.formData();
  const returnTo = safeUserReturnPath(String(form.get("return_to") || ""), "");
  const sameAccountOnly = form.get("claim_same_account") === "1";
  const fail = (message, status = 401, headers = {}) => htmlResponse(renderUserLoginHtml(env, message, returnTo, "kakao_claim", {}, { claimSameAccount: sameAccountOnly }), status, headers);
  const rawCode = String(form.get("kakao_claim_code") || "").trim();
  const code = normalizeKakaoWebClaimCode(rawCode);
  // V22.9.102 J-12: 네 묶음 가운데 한 묶음(8자)만 넣은 경우가 실제로 있었다. 빈 칸과 꼴이 다른 입력을 나눠 안내한다.
  if (!code && rawCode) return fail("웹 연결 코드는 8자 네 묶음(32자)이에요. 1:1 채팅 메시지의 코드 네 묶음을 모두 붙여 넣어 주세요(받은 뒤 10분 안에 1회).", 400);
  if (!code) return fail("카카오 1:1 채팅에서 받은 웹 연결 코드를 그대로 붙여 넣어 주세요.", 400);
  const hash = await sha256Hex(`kakao-web-claim:v1:${code}`);
  // V22.9.37 감사 H12: IP 단위(20회)와 IP+UA 단위로만 세어 같은 IP 뒤의 사용자(회사·학교 망)가 모두 막혔다.
  // 계정 로그인(V22.9.26)과 같은 틀로 센다 — IP 입장 제한은 느슨한 상한으로, 실제 제한은 코드 해시·IP 묶음으로.
  const admission = await recordAuthAttempt(env, request, "/my/kakao-claim-admission", false, { limit: 40 });
  if (admission.unavailable) return fail("연결 보호 기능을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.", 503);
  if (!admission.allowed) return fail("웹 연결 시도가 너무 많아요. 잠시 후 다시 시도해 주세요.", 429, { "retry-after": "900" });
  const claimSubject = `${trafficClientIp(request)}|${hash.slice(0, 32)}`;
  const attempt = await recordAuthAttempt(env, request, "/my/kakao-claim", false, { scope: "subject-client", key: claimSubject });
  if (attempt.unavailable) return fail("연결 보호 기능을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.", 503);
  if (!attempt.allowed) return fail("웹 연결 시도가 너무 많아요. 잠시 후 다시 시도해 주세요.", 429, { "retry-after": "900" });
  try {
    const session = await withSettingsRmwLease(env, `settings-rmw:${KAKAO_WEB_CLAIM_KEY}`, async ({ assertFresh }) => {
      const claims = parseKakaoWebClaims(await getSettingValueStrict(env, KAKAO_WEB_CLAIM_KEY));
      const record = claims[hash];
      if (!record || Date.parse(record.expires_at) <= Date.now()) return "";
      if (!(await kakaoClaimUserUnmerged(env, record.user_id)) || await kakaoClaimSecurityVersion(env, record.user_id) !== record.session_version) return "";
      const token = await makeUserSession(env, record.user_id);
      // Bind redemption to the security version at issue time. A password change or
      // account merge invalidates old codes instead of minting a newly valid session.
      if (Number(token.slice(0, token.lastIndexOf(".")).split("|")[2]) !== record.session_version || Date.parse(record.expires_at) <= Date.now()) return "";
      assertFresh();
      // Keep this atomic per-code lease through the code's entire remaining lifetime.
      // Even a late global JSON write cannot resurrect an already-used credential.
      if (!(await retainKakaoClaimTombstone(env, hash, record.expires_at))) return "";
      // Deliberately do not release the use lease, including on an uncertain write.
      delete claims[hash];
      assertFresh();
      await saveSettingValue(env, KAKAO_WEB_CLAIM_KEY, JSON.stringify(activeKakaoWebClaims(claims)));
      assertFresh();
      if (Date.parse(record.expires_at) <= Date.now()) throw new Error("kakao_web_claim_expired_during_redeem");
      if (!(await kakaoClaimUserUnmerged(env, record.user_id)) || await kakaoClaimSecurityVersion(env, record.user_id) !== record.session_version) return "";
      assertFresh();
      return token;
    });
    if (!session) return fail("웹 연결 코드가 만료되었거나 이미 사용되었어요. 카카오 1:1 채팅에서 ‘웹 가계부 열기’를 다시 보내 주세요.");
    await recordAuthAttempt(env, request, "/my/kakao-claim", true, { scope: "subject-client", key: claimSubject });
    const userId = session.slice(0,session.lastIndexOf(".")).split("|")[0];
    // V22.9.152 검토: 내 계정·보안 1번(채팅만 쓰는 계정의 첫 비밀번호 — claim_same_account)에서 넣은 코드는 지금 로그인한 계정과 같은 기록 계정의
    // 코드일 때만 그 화면으로 돌려보낸다(5분 본인 확인이 그 계정에 붙는다). 다른 기록 계정의 코드면 이 폼의 안내대로 그 계정으로 바뀌므로 보통처럼 /my 로
    // 간다 — 다른 계정의 보안 화면에서 모르고 비밀번호를 정하지 않게.
    // 재검토: 지금 로그인한 계정과 코드의 계정이 둘 다 확인되고 같을 때만 그 화면으로 간다 — 예전에는 로그인이 끝난 채 보내면(지금 계정을 모르면) 다른 계정의
    // 코드도 돌아갈 주소(그 계정의 보안 화면)로 보냈다.
    const currentUserId = sameAccountOnly ? String(await verifyUserSession(request, env).catch(() => "") || "") : "";
    const target = sameAccountOnly && !(currentUserId && currentUserId === userId) ? "/my" : (returnTo || "/my");
    const response = redirectResponse(target, {
      "set-cookie": `ab_user=${encodeURIComponent(session)}; Path=/; Max-Age=1209600; HttpOnly; Secure; SameSite=Lax`,
    });
    response.headers.append("set-cookie", "ab_hh=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
    const proof = await makeCredentialProof(env,userId);
    response.headers.append("set-cookie", `ab_credential_reauth=${encodeURIComponent(proof)}; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Lax`);
    // V22.9.104 L-3: 웹 연결 코드로 들어온 계정(대개 단톡방에서 먼저 생겨 동의 기록이 없다)도 동의 기록을 한 번 읽어 홈 동의 팝업 쿠키를 적는다.
    const consentCookie = await consentStateCookieFor(env, userId);
    if (consentCookie) response.headers.append("set-cookie", consentCookie);
    return response;
  } catch (err) {
    rememberOpsEvent({ kind: "kakao_web_claim_redeem_failed", severity: "error", path: "/my/kakao-claim", method: "POST", detail: safeError(err) });
    return fail("웹 연결을 완료하지 못했어요. 잠시 후 다시 시도하고, 코드가 만료되었다면 1:1 채팅에서 새 코드를 받아 주세요.", 503);
  }
}

function renderKakaoClaimForm(backField = "", open = false) {
  return `<details class="loginOptional" id="kakao-claim-start"${open ? " open" : ""}><summary style="min-height:44px;display:flex;align-items:center">카카오에서 기록한 가계부 이어 열기</summary><p class="muted">카카오 1:1 채팅에서 ‘웹 가계부 열기’를 보내고 받은 웹 연결 코드(8자 네 묶음, 32자)를 네 묶음 모두 붙여 넣으세요. 받은 뒤 10분 안에 1회만 쓸 수 있어요. 초대코드와는 다르며, 같은 기록 계정으로 접속합니다. 현재 웹 계정이 있다면 이 카카오 기록 계정으로 전환하며 계정을 합치지는 않습니다.</p><form method="post" action="/my/kakao-claim">${backField}<div class="field"><label for="kakaoClaimCode">웹 연결 코드</label><input id="kakaoClaimCode" name="kakao_claim_code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="64" enterkeyhint="go" placeholder="1:1 채팅에서 받은 코드 붙여 넣기" required/></div><button type="submit" class="secondary">카카오 기록 이어 열기</button></form><p class="hint">10분 동안 1회 사용합니다. 다른 사람에게 공유하지 마세요. 접속 후 내 계정·보안에서 이후 로그인 방법을 설정할 수 있습니다.</p></details>`;
}

function loginEntryAnchorClientMain() {
  document.querySelectorAll("[data-signup-entry]").forEach(function(link) {
    link.addEventListener("click",function() { const panel=document.getElementById("signup-start"); if (panel) panel.open=true; });
  });
}

// V22.9.79 감사 V44 F-9: 오류로 다시 그린 로그인·가입 화면은 폼이 소개·미리보기 아래 멀리 있어 오류만 보이고 입력할 곳은 화면 밖이었다.
// 오류가 있을 때만 이 스크립트가 들어간다. ids 는 입력 순서대로의 칸 id 이고, 이미 채워진 칸(되돌려 준 이름)은 건너뛰어 첫 빈 칸으로
// 스크롤하고 초점을 준다. 접힌 패널은 연다. 스크립트가 막혀도 맨 위의 오류 요약 링크가 같은 칸으로 데려간다.
function authErrorJumpClientMain(ids) {
  var fields = (ids || []).map(function(id) { return document.getElementById(id); }).filter(Boolean);
  if (!fields.length) return;
  var target = fields.filter(function(field) { return !String(field.value || "").trim(); })[0] || fields[0];
  for (var node = target.parentElement; node; node = node.parentElement) if (node.tagName === "DETAILS") node.open = true;
  try { target.scrollIntoView({ block: "center" }); } catch (error) {}
  try { target.focus({ preventScroll: true }); } catch (error) { try { target.focus(); } catch (ignored) {} }
}
// @build:exports-start
export {
  authErrorJumpClientMain, handleMyKakaoClaim, kakaoClaimUserUnmerged, kakaoPrivateWebLinkReply,
  loginEntryAnchorClientMain, renderKakaoClaimForm,
};
// @build:exports-end
