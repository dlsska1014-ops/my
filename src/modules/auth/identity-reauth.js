// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import {
  parseStrictSettingsObject, safeError, settingsDataError, supabaseErrorBodyV229156,
} from "../runtime/leases.js";
import {
  base64UrlDecodeText, base64UrlEncodeText, constantTimeTextEqual, getCookie, redirectResponse,
} from "../runtime/http.js";
import {
  PASSWORD_KDF_ITERATIONS, hmacSha256, newPasswordSalt, pbkdf2PasswordHash, recordAuthAttempt,
  sha256Hex,
} from "./crypto-admin-session.js";
import { safeObject } from "../admin/backup-compare.js";
import {
  getUserSessionVersion, kakaoLoginUserKey, mergedMarkerFreeName, resolveEffectiveUserId,
  userSessionSecret, verifyUserSession,
} from "./user-session.js";
import { fetchUserById } from "../data/users-household-create.js";
import { optionalSupabase } from "../domain/budgets.js";
import { isDefiniteStorageFailure } from "../kakao/response-builders.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
// @build:imports-end

function userIdentityLinksSettingsKey() {
  return "user_identity_links";
}

// V22.9.26: 전역 식별 링크 표는 읽기 실패를 빈 값으로 보지 않는다. 모든 호출부가 읽고-고쳐-쓰는
// 길이라, 503 한 번이 다른 모든 사용자의 카카오 식별 링크를 지우고 새 사용자로 갈라 놓을 수 있었다.
// V22.9.175(Codex 검토 P1-1·재검토 P1-2): 200 이어도 답이 이 줄 하나(값은 글이나 NULL)도 빈 목록도 아니면 ‘별칭 없음’ 이 아니라 오류다 — 빈 값으로 보면
// 그 뒤의 표 전체 저장이 모든 별칭을 지운다. 줄이 없는 것과 빈 값만 빈 표다.
async function fetchUserIdentityLinks(env) {
  const rows = await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(userIdentityLinksSettingsKey())}&select=value&limit=1`, { method: "GET" });
  const value = Array.isArray(rows) ? (rows.length ? safeObject(rows[0]).value : null) : undefined;
  if ((value !== null && typeof value !== "string") || rows.length > 1) throw settingsDataError("user_identity_links", "invalid_shape");
  return parseStrictSettingsObject(value, "user_identity_links");
}

// V22.9.154(Codex 검토 P2 — 화면 하나가 전역 식별 링크 표를 판정마다 따로 읽음): 같은 화면의 판정들(비밀번호·카카오 로그인·카카오톡 본인 확인)이
// 표를 한 번만 읽게 하는 읽기 함수. 처음 부를 때 읽고 그 약속을 다시 준다(실패도 같은 실패 — 판정마다 ‘읽지 못함’ 이 같다). 요청 하나 안에서만 쓴다.
// V22.9.175: 그 화면의 판정은 모두 같은 사용자에게 이어진 별칭만 본다 — userId 를 주면 그 사용자의 별칭만 읽는다(아래 fetchUserIdentityLinksForUserV229175).
function identityLinksLoaderV229154(env, userId = "") {
  let pending = null;
  return () => (pending ||= userId ? fetchUserIdentityLinksForUserV229175(env, userId) : fetchUserIdentityLinks(env));
}

// V22.9.175(저장소 전송량): 전역 식별 링크 표는 설정 표의 한 줄(JSON)이라 별칭 하나를 보려 해도 표 전체를 받았다. 사용자가 늘수록 이 줄이 전송량의
// 대부분이 된다. 운영자가 migrations/V22_9_175_IDENTITY_LINKS_RPC_APPLY_REVIEW_ONLY.sql 의 함수 둘을 만들고 AB_IDENTITY_LINKS_LOOKUP=rpc 를 켜면
// 물은 것만 받고(accountbook_identity_links_lookup_v229175), 잠금 안의 저장도 바뀐 별칭만 보낸다(accountbook_identity_links_change_v229175). 저장하는 자리와 꼴은 그대로라
// 변수를 빼거나 앞 판으로 되돌려도 같은 표를 읽고 쓴다.
//  - 변수가 없으면 요청·답·저장이 앞 판과 같다(표 전체).
//  - 이 함수들은 일을 줄이는 데만 쓴다. 저장소가 함수 호출을 거절하거나(함수 없음·권한 등 — 응답이 온 실패) 답의 모양이 다르면 표 전체를 읽고, 그 인스턴스는
//    10분 동안 함수를 다시 부르지 않는다(그 한 번은 호출이 하나 늘어난다). 응답이 없는 실패(시한·연결)와 표 전체 읽기의 실패는 앞 판처럼 오류로 올린다 —
//    빈 값으로 보지 않는다(V22.9.26).
//  - 별칭은 주소가 아니라 본문에 적는다(주소는 저장소의 요청 기록에 남는다). 읽기 함수는 POST 로 부르지만 data/supabase-client.js 가 조회로 다룬다.
const IDENTITY_LINKS_RPC_V229175 = globalThis.__AB_IDENTITY_LINKS_RPC_V229175 || (globalThis.__AB_IDENTITY_LINKS_RPC_V229175 = { pausedUntil: 0 });
const IDENTITY_LINKS_RPC_PAUSE_MS_V229175 = 10 * 60 * 1000;
const IDENTITY_LINKS_RPC_MAX_KEYS_V229175 = 50;
const IDENTITY_LINKS_RPC_PREFIXES_V229175 = new Set(["local_web:"]);

function identityLinksRpcEnabledV229175(env) {
  return String(env?.AB_IDENTITY_LINKS_LOOKUP || "").trim().toLowerCase() === "rpc" && Date.now() >= IDENTITY_LINKS_RPC_V229175.pausedUntil;
}

function pauseIdentityLinksRpcV229175(path, err) {
  IDENTITY_LINKS_RPC_V229175.pausedUntil = Date.now() + IDENTITY_LINKS_RPC_PAUSE_MS_V229175;
  rememberOpsEvent({ kind: "identity_links_rpc_unavailable", severity: "warn", path, method: "", detail: safeError(err) });
}

// 저장소의 JSON(jsonb)이 받는 글자만 든 별칭인가(NUL·짝이 없는 서로게이트는 받지 않는다). 그런 별칭이 표에 하나라도 들어가면 함수가 표를 읽지 못해 모두가
// 표 전체 읽기로 돌아간다 — 그래서 채팅의 식별 값에서 별칭을 만들 때부터 뺀다(kakao/identity-chat-first.js getKakaoIdentityAliases, Codex 재검토 P2-8).
function identityLinkKeyStorableV229175(key = "") {
  return !/[\u0000\uD800-\uDFFF]/u.test(String(key));
}

// 물은 것: { keys } 별칭들 · { userId } 그 사용자에게 이어진 별칭 · { prefix } 그 말로 시작하는 별칭. 함수로 물을 수 없는 것이면 null(표 전체를 읽는다).
function identityLinksLookupBodyV229175({ keys = null, userId = "", prefix = "" } = {}) {
  if (keys) return keys.length && keys.length <= IDENTITY_LINKS_RPC_MAX_KEYS_V229175 && keys.every(identityLinkKeyStorableV229175) ? { p_keys: keys } : null;
  if (userId) return { p_user_id: userId };
  return IDENTITY_LINKS_RPC_PREFIXES_V229175.has(prefix) ? { p_prefix: prefix } : null;
}

// 읽기 함수의 답 {links: {별칭: 값}} 에서 links. 그 꼴이 아니거나, 묻지 않은 것이 섞였거나, 사용자 번호(글)가 없는 값이 있으면 null — 모양이 다른 200 을
// ‘별칭 없음’ 으로 읽으면 이미 있는 사람을 새 사람으로 만든다(Codex 검토 P1-2·재검토 P1-1). SQL 의 사전 확인이 표의 값마다 사용자 번호가 있는지 본다.
function identityLinksAnswerV229175(answer, { keys = null, userId = "", prefix = "" } = {}) {
  const links = safeObject(answer).links;
  if (!links || typeof links !== "object" || Array.isArray(links)) return null;
  const asked = ([key, entry]) => {
    const uid = safeObject(entry).user_id;
    return typeof uid === "string" && !!uid.trim() && (keys ? keys.includes(key) : userId ? uid === userId : key.startsWith(prefix));
  };
  return Object.entries(links).every(asked) ? links : null;
}

// 돌려주는 값의 partial 이 true 면 물은 것만 담긴 값이다 — 표 전체를 다시 쓰는 데 쓰면 안 된다(saveUserIdentityLinkChangesV229175 가 가른다).
async function readUserIdentityLinksV229175(env, wanted = {}, { whole = false } = {}) {
  const body = !whole && identityLinksRpcEnabledV229175(env) ? identityLinksLookupBodyV229175(wanted) : null;
  if (body) {
    try {
      const links = identityLinksAnswerV229175(await supabase(env, "/rest/v1/rpc/accountbook_identity_links_lookup_v229175", { method: "POST", body: JSON.stringify(body) }), wanted);
      if (links) return { links, partial: true };
      pauseIdentityLinksRpcV229175("accountbook_identity_links_lookup_v229175", new Error("identity_links_lookup_invalid_shape"));
    } catch (err) {
      if (!/^Supabase \d{3}:/.test(safeError(err))) throw err;
      pauseIdentityLinksRpcV229175("accountbook_identity_links_lookup_v229175", err);
    }
  }
  return { links: await fetchUserIdentityLinks(env), partial: false };
}

function cleanIdentityLinkKeysV229175(keys = []) {
  return [...new Set((Array.isArray(keys) ? keys : []).map((key) => String(key ?? "")).filter(Boolean))];
}

// 물은 별칭만 담은 값(원래 이름이 아닌 것은 담지 않는다 — constructor 같은 이름도 표에 있을 때만).
async function fetchUserIdentityLinksForKeysV229175(env, keys = []) {
  const wanted = cleanIdentityLinkKeysV229175(keys);
  const picked = Object.create(null);
  if (!wanted.length) return picked;
  const { links } = await readUserIdentityLinksV229175(env, { keys: wanted });
  for (const key of wanted) if (Object.prototype.hasOwnProperty.call(links, key)) picked[key] = links[key];
  return picked;
}

// 그 사용자에게 이어진 별칭(변수가 없으면 표 전체 — 부르는 곳이 예전처럼 사용자 번호를 견준다).
async function fetchUserIdentityLinksForUserV229175(env, userId = "") {
  return (await readUserIdentityLinksV229175(env, { userId: String(userId || "").trim() })).links;
}

async function fetchUserIdentityLinksByPrefixV229175(env, prefix = "") {
  return (await readUserIdentityLinksV229175(env, { prefix })).links;
}

// 전역 식별 잠금 안에서 별칭을 더하거나 옮길 때 읽는 값. 이 값으로 정한 바뀐 별칭은 saveUserIdentityLinkChangesV229175 로 저장한다.
// whole 이 true 면 변수가 켜져 있어도 예전처럼 표 전체를 읽고 쓴다(호출 수가 앞 판과 같다).
async function readUserIdentityLinksForChangeV229175(env, keys = [], { whole = false } = {}) {
  return readUserIdentityLinksV229175(env, { keys: cleanIdentityLinkKeysV229175(keys) }, { whole });
}

// 바뀐 별칭만 저장소 함수로 보낸다. 저장했으면 true, 함수를 부를 수 없어 아무것도 저장되지 않았으면(거절) false.
//  - 함수는 전역 식별 잠금이 아직 이 요청의 것인지, 별칭마다 지금 사용자가 읽은 때와 같은지 본 뒤 그 별칭만 바꾼다. 아니면(늦게 도착했거나 그 사이 누가
//    바꿈) 아무것도 바꾸지 않는다 — identity_links_changed·identity_links_lock_lost 로 올린다. 잠금을 쥔 동안에는 생기지 않는 일이라(표를 바꾸는 곳은 모두 이
//    잠금을 잡는다) 부르는 곳은 다시 시도하지 않고 이번 잇기를 그만둔다: 앞에서 한 판단이 모두 낡았고, 다음 말이 새로 읽고 판단한다(Codex 재검토 P2-5~7).
//  - 결과를 모르는 실패는 그대로 올린다. 저장한 별칭 수를 답하지 않은 성공도 그렇게 본다(Codex 검토 P1-3).
async function sendIdentityLinkChangesV229175(env, changes, lockOwner) {
  const path = "accountbook_identity_links_change_v229175";
  const body = { p_set: Object.create(null), p_expected: Object.create(null), p_lock_owner: lockOwner };
  for (const [key, change] of changes) { body.p_set[key] = change.entry; body.p_expected[key] = change.previousUserId; }
  let answer;
  try { answer = await supabase(env, `/rest/v1/rpc/${path}`, { method: "POST", body: JSON.stringify(body) }); }
  catch (err) {
    const reason = supabaseErrorBodyV229156(err);
    if (reason?.code === "P0001" && /^identity_links_(?:changed|lock_lost)$/.test(reason.message)) throw new Error(reason.message, { cause: err });
    if (!isDefiniteStorageFailure(err)) throw err;
    pauseIdentityLinksRpcV229175(path, err);
    return false;
  }
  if (answer?.changed === changes.size) return true;
  const unconfirmed = Object.assign(new Error("identity_links_change_unconfirmed"), { uncertain_write: true });
  pauseIdentityLinksRpcV229175(path, unconfirmed);
  throw unconfirmed;
}

// changes: Map(별칭 → { entry: 새 값, previousUserId: 읽었을 때의 사용자 번호(없었으면 빈 글) }). 전역 식별 잠금 안에서만 부른다 — lease·assertFresh 는
// withGlobalIdentitySettingsRmw(runtime/leases.js)가 주는 값이다.
//  - read.partial 이 false 면 예전처럼 읽은 표 전체에 바꿔 넣어 저장한다.
//  - true 면 바뀐 별칭만 보낸다. 그럴 수 없으면(거절됐거나 그 사이 함수를 멈춤) 표 전체를 다시 읽어 같은 확인을 하고 예전처럼 저장한다(호출이 하나나 둘 는다).
async function saveUserIdentityLinkChangesV229175(env, read, changes, { lease, assertFresh }) {
  let links = read.links;
  if (read.partial) {
    if (identityLinksRpcEnabledV229175(env)) {
      assertFresh();
      if (await sendIdentityLinkChangesV229175(env, changes, lease.owner)) return;
    }
    links = await fetchUserIdentityLinks(env);
    for (const [key, change] of changes) if (String(safeObject(links[key]).user_id || "").trim() !== change.previousUserId) throw new Error("identity_links_changed");
  }
  for (const [key, change] of changes) links[key] = change.entry;
  assertFresh();
  await saveUserIdentityLinks(env, links);
}

async function saveUserIdentityLinks(env, links = {}) {
  const clean = safeObject(links);
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: userIdentityLinksSettingsKey(), value: JSON.stringify(clean) }),
  });
  return clean;
}

function normalizeLocalLoginName(value = "") {
  return String(value || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase().slice(0, 80);
}

async function fetchStrongIdentityBySubject(env, provider = "local", subject = "") {
  const cleanProvider = provider === "kakao" ? "kakao" : "local";
  const cleanSubject = String(subject || "").trim();
  if (!cleanSubject) return null;
  try {
    const rows = await supabase(env, `/rest/v1/accountbook_user_identities?provider=eq.${cleanProvider}&provider_subject=eq.${encodeURIComponent(cleanSubject)}&select=user_id,provider,provider_subject,login_name,credential_hash,credential_salt,credential_iterations,credential_version&limit=1`, { method: "GET" }) || [];
    return rows[0] || null;
  } catch (err) {
    throw err;
  }
}

async function fetchStrongIdentityForUser(env, provider = "local", userId = "") {
  const cleanProvider = provider === "kakao" ? "kakao" : "local";
  const uid = String(userId || "").trim();
  if (!uid) return null;
  try {
    const rows = await supabase(env, `/rest/v1/accountbook_user_identities?provider=eq.${cleanProvider}&user_id=eq.${encodeURIComponent(uid)}&select=user_id,provider,provider_subject,login_name,credential_hash,credential_salt,credential_iterations,credential_version&limit=1`, { method: "GET" }) || [];
    return rows[0] || null;
  } catch (err) {
    throw err;
  }
}

async function linkKakaoLoginToUser(env, kakaoId = "", userId = "", profile = {}) {
  const kid = String(kakaoId || "").trim();
  const uid = String(userId || "").trim();
  if (!kid || !uid) return false;
  await supabase(env, "/rest/v1/rpc/accountbook_link_kakao_identity_v227", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ p_user_id: uid, p_kakao_id: kid, p_nickname: mergedMarkerFreeName(profile.nickname, 80) }),
  });
  return true;
}

async function linkLocalLoginToUser(env, nickname = "", accessCode = "", userId = "") {
  return replaceLocalLoginForUser(env, nickname, accessCode, userId, { revokeSessions: false });
}

async function replaceLocalLoginForUser(env, nickname = "", accessCode = "", userId = "", options = {}) {
  const name = String(nickname || "").normalize("NFKC").trim().replace(/\s+/g, " ").slice(0, 80);
  const code = String(accessCode || "").trim();
  const uid = String(userId || "").trim();
  if (!name || code.length < 4 || !uid) return false;
  const salt = newPasswordSalt();
  const hash = await pbkdf2PasswordHash(code, salt, PASSWORD_KDF_ITERATIONS);
  await supabase(env, "/rest/v1/rpc/accountbook_set_local_identity_v227", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      p_user_id: uid,
      p_login_name: name,
      p_credential_hash: hash,
      p_credential_salt: salt,
      p_credential_iterations: PASSWORD_KDF_ITERATIONS,
      p_revoke_sessions: options.revokeSessions !== false,
    }),
  });
  return true;
}

async function verifyLocalLoginForUser(env, userId = "", accessCode = "") {
  const uid = String(userId || "").trim();
  const code = String(accessCode || "").trim();
  if (!uid || code.length < 4) return false;
  const strong = await fetchStrongIdentityForUser(env, "local", uid);
  if (strong?.credential_hash && strong?.credential_salt) {
    const actual = await pbkdf2PasswordHash(code, strong.credential_salt, strong.credential_iterations);
    return constantTimeTextEqual(actual, strong.credential_hash);
  }
  return false;
}

function isPlaceholderUserNickname(value = "") {
  const name = normalizeText(value || "").replace(/\s+/g, "").toLowerCase();
  return !name || ["카카오사용자", "가계부사용자", "사용자", "내", "unknown", "user"].includes(name);
}

async function findUserByLocalLoginIdentity(env, nickname = "", accessCode = "") {
  const loginName = normalizeLocalLoginName(nickname);
  const code = String(accessCode || "").trim();
  if (!loginName || code.length < 4) return null;
  const strong = await fetchStrongIdentityBySubject(env, "local", loginName);
  if (strong?.credential_hash && strong?.credential_salt) {
    const actual = await pbkdf2PasswordHash(code, strong.credential_salt, strong.credential_iterations);
    if (!constantTimeTextEqual(actual, strong.credential_hash)) return null;
    return await fetchUserById(env, strong.user_id);
  }

  await pbkdf2PasswordHash(code, "accountbook-missing-identity-timing-v22930", PASSWORD_KDF_ITERATIONS);
  return null;
}

async function hasBackupLoginIdentity(env, user = {}, detail = null, options = {}) {
  const uid = String(user?.id || "").trim();
  if (!uid) return false;
  try {
    if (await fetchStrongIdentityForUser(env, "local", uid)) return true;
    if (String(user?.kakao_user_key || "").startsWith("local_web:")) return true;
    // V22.9.154: 같은 화면의 다른 판정과 한 번 읽은 표를 함께 쓴다(identityLinksLoaderV229154 — 받지 않으면 따로 읽는다).
    const links = typeof options?.identityLinks === "function" ? await options.identityLinks() : await fetchUserIdentityLinksForUserV229175(env, uid);
    return Object.entries(safeObject(links)).some(([key, value]) => String(key || "").startsWith("local_web:") && String(safeObject(value).user_id || "") === uid);
  } catch (err) {
    // A temporary identity lookup problem must not break login, household, or
    // password-setting screens. Fall back to the cheapest local signal.
    rememberOpsEvent({ kind: "backup_identity_lookup_failed", severity: "warn", path: "", method: "", detail: safeError(err) });
    // V22.9.126 FC-9: 양도 재확인이 ‘읽지 못함’ 을 ‘로그인 수단 없음’ 과 가려 알리도록 표시만 남긴다(돌려주는 값은 예전 그대로).
    if (detail && typeof detail === "object") detail.unavailable = true;
    return String(user?.kakao_user_key || "").startsWith("local_web:");
  }
}

async function hasKakaoLoginIdentity(env, user = {}, detail = null, options = {}) {
  const uid = String(user?.id || "").trim();
  if (!uid) return false;
  try {
    if (await fetchStrongIdentityForUser(env, "kakao", uid)) return true;
    if (String(user?.kakao_user_key || "").startsWith("kakao_login:")) return true;
    const links = typeof options?.identityLinks === "function" ? await options.identityLinks() : await fetchUserIdentityLinksForUserV229175(env, uid);
    return Object.entries(safeObject(links)).some(([key, value]) => String(key || "").startsWith("kakao_login:") && String(safeObject(value).user_id || "") === uid);
  } catch (err) {
    rememberOpsEvent({ kind: "kakao_identity_lookup_failed", severity: "warn", path: "", method: "", detail: safeError(err) });
    // V22.9.126 FC-9 3차: 양도·삭제 칸이 ‘읽지 못함’ 을 ‘카카오 로그인 없음’ 으로 그리지 않도록 표시만 남긴다(돌려주는 값은 예전 그대로).
    if (detail && typeof detail === "object") detail.unavailable = true;
    return String(user?.kakao_user_key || "").startsWith("kakao_login:");
  }
}

// V22.9.152: 카카오 본인 확인은 로그인과 같은 규칙으로 본다 — 이 카카오로 로그인하면 이 계정에 들어오는가(lookupKakaoLoginOwner: 강한 식별 →
// 식별 링크 표 → 사용자 행, 통합된 계정은 주 계정). 예전에는 이 계정에 강한 식별(대표 카카오, 사람마다 하나)이 있으면 그 하나만 받아, 링크로 이어진
// 다른 카카오(같은 계정에 로그인되는 카카오)로 확인하면 ‘다른 카카오 계정’ 이 됐다. 대표는 그런 카카오로 웹에 들어올 때마다 그 카카오로 옮겨 적혀
// (findUserByKakaoLoginId — 이 판에서 멈춤) 카카오톡에서 웹을 연 뒤 PC 에서 원래 카카오로 확인하면 계속 실패했다. 같은 카카오로 이미 이 계정의 새 로그인을
// 받을 수 있으니 새로 열리는 권한은 없다. 다른 계정의 카카오·통합만 되고 주 계정을 못 찾은 카카오는 예전처럼 거절한다.
// V22.9.152 검토(Codex 처음 검토): 민감한 작업(비밀번호 설정·가계부 삭제·소유자 양도)의 증명이라 로그인보다 좁게 받는다 — 이 계정 자신에게 바로 이어진
// 카카오만 받는다(통합된 다른 계정을 거쳐 찾은 카카오는 받지 않는다. 이 화면의 카카오 유무 판정 hasKakaoLoginIdentity 도 통합을 따라가지 않는다).
//  - 이 계정의 강한 식별(대표 카카오)과 이 계정의 사용자 키(카카오 웹 로그인으로 만든 계정의 원래 카카오 — 대표가 다른 카카오로 바뀐 뒤에도)는 받는다.
//  - 식별 링크 표의 별칭은 옛 웹 카카오 로그인이 쓴 것(provider kakao_login — V22.9.117 이 믿는 카카오 로그인)만 늘 받는다. 단톡방 요청이 쓰는
//    별칭(skill)·관리자 통합 별칭(identity_merge)은 이 계정에 강한 식별이 없을 때만 받는다(앞 판과 같다) — Secret 이 새거나 확인 모드이면 그런 별칭에
//    남의 카카오 id 를 심을 수 있어(V22.9.117 독립 보안 검토) 대표 카카오가 있는 계정에서는 증명으로 쓰지 않는다.
const KAKAO_REAUTH_TRUSTED_LINK_PROVIDERS_V229152 = new Set(["kakao_login"]);
async function kakaoLoginIdentityMatchesUser(env, userId = "", kakaoId = "") {
  const uid = String(userId || "").trim();
  const kid = String(kakaoId || "").trim();
  if (!uid || !kid) return false;
  const found = await lookupKakaoLoginOwner(env, kid);
  if (!found?.user?.id || found.merged || found.mergedFrom) return false;
  if (!constantTimeTextEqual(String(found.user.id), uid)) return false;
  if (found.source !== "link" || KAKAO_REAUTH_TRUSTED_LINK_PROVIDERS_V229152.has(String(found.provider || ""))) return true;
  // V22.9.152 재검토: 별칭이 단톡방·통합 별칭이어도 찾은 계정이 원래 이 카카오로 만든 계정(사용자 행의 kakao_user_key = kakao_login:<id>)이면 받는다 —
  // 조회가 별칭에서 끝나 사용자 행의 따로 선 소유 근거를 버렸다(원래 카카오로 로그인은 되는데 본인 확인은 ‘다른 카카오 계정’). 사용자 행의 키는 카카오
  // 웹 로그인만 만들고 별칭처럼 단톡방 요청이 심지 못한다.
  if (constantTimeTextEqual(String(found.user.kakao_user_key || ""), kakaoLoginUserKey(kid))) return true;
  return !(await fetchStrongIdentityForUser(env, "kakao", uid))?.provider_subject;
}

async function boundedFormRequest(request, limit = 65536) {
  const fail = (status) => Object.assign(new Error("invalid_request_body"), { httpStatus: status });
  if (Number(request.headers.get("content-length") || 0) > limit) throw fail(413);
  const reader = request.body?.getReader();
  const chunks = []; let size = 0;
  if (reader) try {
    while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > limit) throw fail(413); chunks.push(part.value); }
  } catch (error) { await reader.cancel().catch(() => {}); throw error; }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const bounded = new Request(request.url, {method: request.method, headers: request.headers, body: bytes});
  const contentType = request.headers.get("content-type") || "";
  if (/multipart\/form-data|application\/x-www-form-urlencoded/i.test(contentType)) {
    let form; try { form = await bounded.clone().formData(); } catch (_) { throw fail(400); }
    bounded.formData = async () => form;
  } else if (/application\/json/i.test(contentType) && size) {
    try { JSON.parse(new TextDecoder().decode(bytes)); } catch (_) { throw fail(400); }
  }
  return bounded;
}

async function signedPurposeToken(env, purpose, values = {}, seconds = 300) {
  const data = base64UrlEncodeText(JSON.stringify({...values, purpose, exp: Math.floor(Date.now()/1000) + seconds}));
  return data + "." + await hmacSha256(userSessionSecret(env), purpose + ":" + data);
}

async function readPurposeToken(env, purpose, token = "") {
  if (!token || token.length > 4096) return null;
  const dot = token.lastIndexOf("."); if (dot < 1) return null;
  const data = token.slice(0, dot);
  if (!constantTimeTextEqual(token.slice(dot+1), await hmacSha256(userSessionSecret(env), purpose + ":" + data))) return null;
  try { const payload = JSON.parse(base64UrlDecodeText(data)); return payload.purpose === purpose && payload.exp >= Math.floor(Date.now()/1000) ? payload : null; } catch (_) { return null; }
}

// V22.9.87 T-16(디자인 작업 지시서, 사용자 결정 2026-10-29): 저장 알림 ‘실행 취소’ 표. saved_rid 는 주소 값이라 남의 기록 번호로 꾸밀 수 있어
// 그것만으로는 지우지 않는다. 저장한 서버가 이 로그인 사용자가 방금 만든 기록 한 건에만 60초짜리 용도 표(quick-undo)를 서명해 주소에 함께 싣는다.
// 표: 기록 번호(r)·가계부(h)·만든 사용자(u)·기록 지문(f). 지문은 저장한 값 일곱 칸(종류·금액·날짜·분류·메모·결제수단·지출자)의 SHA-256 앞 32자라
// 주소에 금액·메모가 남지 않고, 저장 뒤 누가 고친 기록은 실행 취소로 지우지 않는다. 표를 만들거나 읽지 못하면(비밀 없음 등) 빈 값·null 이고
// 화면은 단추 대신 수정·삭제 화면 링크를 둔다. 받는 곳은 /my/undo(my/transactions.js handleMyQuickUndo) 하나다.
const QUICK_UNDO_SECONDS = 60;
async function quickUndoFingerprint(row = {}) {
  const fields = [row.type, Number(row.amount || 0), row.transaction_date, row.category, row.memo, row.payment_method, row.user_id].map((value) => String(value ?? ""));
  return (await sha256Hex(JSON.stringify(fields))).slice(0, 32);
}

async function makeQuickUndoTicket(env, { row, householdId = "", userId = "" } = {}) {
  if (!row?.id || !householdId || !userId) return "";
  return signedPurposeToken(env, "quick-undo", { r: String(row.id), h: String(householdId), u: String(userId), f: await quickUndoFingerprint(row) }, QUICK_UNDO_SECONDS);
}

async function readQuickUndoTicket(env, ticket = "", userId = "") {
  if (!ticket || !userId) return null;
  let payload = null;
  try { payload = await readPurposeToken(env, "quick-undo", String(ticket)); } catch (_) { return null; }
  if (!payload || !payload.r || !payload.h || !payload.f || String(payload.u || "") !== String(userId)) return null;
  return payload;
}

// V22.9.90(사용자 피드백 2026-10-30 "삭제하면 5초뒤 삭제되는데 바로 삭제되게하고 되돌리기를 5초 유지해줘"): 웹 삭제는 누르는 즉시 지우고,
// 화면은 5초 동안 ‘되돌리기’를 둔다. 지운 서버가 이 로그인 사용자가 방금 지운 기록 한 건에만 용도 표(delete-restore)를 서명해 삭제 응답(JSON)에 싣는다.
// 표: 기록 번호(r)·가계부(h)·지운 사용자(u)·지운 시각(d, 초). 금액·메모는 싣지 않는다 — 되살릴 값은 /my/restore 가 DB 감사 기록(지운 행 전체)에서 읽는다.
// 화면이 단추를 두는 시간은 5초지만 표는 60초까지 받는다(지운 뒤 화면을 다시 불러오는 시간·느린 망). 받는 곳은 /my/restore(my/transactions.js) 하나다.
// V22.9.94 C-4(외부 검토): 표에 그 삭제가 남긴 감사 기록 번호(a — 삭제 한 번의 고유 번호)를 함께 서명한다. 되살릴 때 그 기록의 가장 최근 삭제가 이
// 번호일 때만 되살리므로(domain/transactions-core.js fetchDeletedTransactionAudit) 한 표가 뒤의 다른 삭제를 되돌리지 않는다. 번호가 없으면 표를
// 만들지 않고, 번호가 없는 표(배포 전에 만든 표 — 길어야 60초)는 읽지 않는다.
const DELETE_RESTORE_SECONDS = 60;
async function makeDeleteRestoreTicket(env, { transactionId = "", householdId = "", userId = "", auditId = "" } = {}) {
  if (!transactionId || !householdId || !userId || !String(auditId || "")) return "";
  return signedPurposeToken(env, "delete-restore", { r: String(transactionId), h: String(householdId), u: String(userId), d: Math.floor(Date.now() / 1000), a: String(auditId) }, DELETE_RESTORE_SECONDS);
}

async function readDeleteRestoreTicket(env, ticket = "", userId = "") {
  if (!ticket || !userId) return null;
  let payload = null;
  try { payload = await readPurposeToken(env, "delete-restore", String(ticket)); } catch (_) { return null; }
  if (!payload || !payload.r || !payload.h || !String(payload.a ?? "") || !(Number(payload.d) > 0) || String(payload.u || "") !== String(userId)) return null;
  return payload;
}

async function makeCredentialProof(env, userId) {
  const version = await getUserSessionVersion(env, userId);
  if (version < 1) throw new Error("user_session_security_unavailable");
  return signedPurposeToken(env, "credential-change", {user_id: userId, version});
}

async function verifyCredentialProof(request, env, userId) {
  const proof = await readPurposeToken(env, "credential-change", getCookie(request, "ab_credential_reauth"));
  return !!proof && proof.user_id === userId && Number(proof.version) >= 1 && Number(proof.version) === Number(await getUserSessionVersion(env, userId));
}

// V22.9.118 S-1: 비밀번호를 대조하는 길이라 IP 단위 제한은 IPv6 를 /64 로 묶어 센다(groupIpv6, 지우기도 같은 키).
// V22.9.126 FC-15: 시도 제한 장애·막힘도 ‘비밀번호가 맞지 않습니다’ 로 안내됐다. 돌려주는 값(맞을 때만 true)은 그대로 두고 detail.reason 에
// 이유(invalid 틀림 · limited 시도 많음 · unavailable 확인 못 함)만 적는다 — 확인을 못 하면 늘 false 라 부르는 곳은 실패 쪽으로 닫힌다.
async function verifyPasswordReauth(request, env, userId, password, detail = null) {
  const why = (reason) => { if (detail && typeof detail === "object") detail.reason = reason; return false; };
  const admission = await recordAuthAttempt(env, request, "/my/password-reauth-admission", false, { limit: 30, groupIpv6: true });
  if (!admission.allowed) return why(admission.unavailable ? "unavailable" : "limited");
  const attempt = await recordAuthAttempt(env, request, "/my/password-reauth", false, { groupIpv6: true });
  if (!attempt.allowed) return why(attempt.unavailable ? "unavailable" : "limited");
  try {
    const valid = await verifyLocalLoginForUser(env, userId, password);
    if (valid) await recordAuthAttempt(env, request, "/my/password-reauth", true, { groupIpv6: true });
    return valid || why("invalid");
  } catch (error) { await recordAuthAttempt(env, request, "/my/password-reauth", true, { groupIpv6: true }); throw error; }
}

// V22.9.126 FC-15: 비밀번호 재확인 이유 → 화면의 오류 코드. 틀린 비밀번호는 부르는 곳마다 예전 코드(invalidCode) 그대로다.
function passwordReauthErrorCodeV229126(reason = "", invalidCode = "personal_password_invalid") {
  if (reason === "limited") return "password_reauth_limited";
  if (reason === "unavailable") return "password_reauth_unavailable";
  return invalidCode;
}

async function handleAccountReauth(request, env) {
  const userId = await verifyUserSession(request, env); if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const reauthWhy = {};
  if (!(await verifyPasswordReauth(request, env, userId, String(form.get("current_password") || ""), reauthWhy))) return redirectResponse(`/my/backup-login?err=${passwordReauthErrorCodeV229126(reauthWhy.reason, "account_reauth_required")}`);
  const proof = await makeCredentialProof(env, userId);
  return redirectResponse("/my/backup-login?msg=account_reauth_verified", {"set-cookie": `ab_credential_reauth=${encodeURIComponent(proof)}; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Lax`});
}

function householdDeleteReauthCookieName() {
  return "ab_household_delete_reauth";
}

function clearHouseholdDeleteReauthCookie() {
  return `${householdDeleteReauthCookieName()}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

// V22.9.126 FC-9: 소유자 양도도 같은 쿠키·같은 5분 표를 쓴다. 용도(household-delete·owner-transfer)를 내용과 서명 문자열 둘 다에 넣어
// 삭제용 표로 양도하거나 양도용 표로 삭제하지 못하게 한다. 용도를 주지 않으면 예전 삭제 표와 같은 바이트다.
async function makeHouseholdDeleteReauthToken(env, userId = "", householdId = "", purpose = "household-delete", { via = "" } = {}) {
  const payload = {
    v: 1,
    purpose: "household-delete",
    user_id: String(userId || "").trim(),
    household_id: String(householdId || "").trim(),
    exp: Math.floor(Date.now() / 1000) + 5 * 60,
  };
  if (purpose === "owner-transfer") payload.purpose = "owner-transfer";
  else if (purpose !== "household-delete") throw new Error("household_reauth_purpose_invalid");
  // V22.9.154: 카카오톡 번호 확인(auth/room-reauth.js)으로 준 표에는 via 를 단다 — 칸의 ‘확인 완료’ 글만 가르고 확인 규칙은 같다.
  if (via === "room") payload.via = "room";
  if (!payload.user_id || !payload.household_id) throw new Error("household_delete_reauth_target_required");
  const data = base64UrlEncodeText(JSON.stringify(payload));
  const signature = await hmacSha256(userSessionSecret(env), `${payload.purpose}:${data}`);
  return `${data}.${signature}`;
}

async function verifyHouseholdDeleteReauth(request, env, userId = "", householdId = "", purpose = "household-delete") {
  if (purpose !== "household-delete" && purpose !== "owner-transfer") return false;
  const token = getCookie(request, householdDeleteReauthCookieName());
  if (!token || token.length > 4096) return false;
  const dot = token.lastIndexOf(".");
  if (dot < 1) return false;
  const data = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = await hmacSha256(userSessionSecret(env), `${purpose}:${data}`);
  if (!signature || !constantTimeTextEqual(signature, expected)) return false;
  try {
    const payload = JSON.parse(base64UrlDecodeText(data));
    return Number(payload?.v || 0) === 1
      && payload?.purpose === purpose
      && Number(payload?.exp || 0) >= Math.floor(Date.now() / 1000)
      && constantTimeTextEqual(String(payload?.user_id || ""), String(userId || ""))
      && constantTimeTextEqual(String(payload?.household_id || ""), String(householdId || ""));
  } catch (err) {
    return false;
  }
}

// V22.9.77 감사 B-7: 카카오 로그인 id 의 주인 계정을 웹 로그인과 같은 순서(강한 식별 → 식별 링크 표 → 사용자 행)로 찾는다.
// 아무것도 쓰지 않는다. 웹 로그인(findUserByKakaoLoginId)은 찾은 뒤 강한 식별로 옮겨 적고, 채팅(appUserId)은 이것으로
// 이미 있는 웹 계정을 찾거나 별칭을 다른 사람에게 묶지 않는지 확인한다. options.links 를 주면 링크 표를 다시 읽지 않는다.
async function lookupKakaoLoginOwner(env, kakaoId = "", options = {}) {
  const kid = String(kakaoId || "").trim();
  if (!kid) return null;
  const strong = await fetchStrongIdentityBySubject(env, "kakao", kid);
  if (strong?.user_id) {
    const user = await fetchUserById(env, strong.user_id);
    if (user) return effectiveKakaoLoginOwner(env, { user, source: "strong" });
  }
  const key = kakaoLoginUserKey(kid);
  const links = options.links || await fetchUserIdentityLinksForKeysV229175(env, [key]);
  const linkedUserId = String(safeObject(links[key]).user_id || "");
  if (linkedUserId) {
    const linked = await fetchUserById(env, linkedUserId);
    // V22.9.152 검토: 별칭을 쓴 곳(provider)도 함께 돌려준다 — 본인 확인(kakaoLoginIdentityMatchesUser)이 믿는 별칭만 받는다.
    if (linked) return effectiveKakaoLoginOwner(env, { user: linked, source: "link", provider: String(safeObject(links[key]).provider || "") });
  }
  const existing = await supabase(env, `/rest/v1/users?kakao_user_key=eq.${encodeURIComponent(key)}&select=id,kakao_user_key,nickname&limit=1`, { method: "GET" });
  if (existing?.[0]) return { user: existing[0], source: "user_key" };
  return null;
}

// V22.9.91 독립 검토: 강한 식별·링크가 통합된 계정(merged:)을 가리키면(통합 뒤 링크 정리가 실패한 경우 등) 통합 리다이렉트로
// 주 계정을 찾아 그 계정을 주인으로 본다. 예전에는 통합된 계정으로 세션을 만들어 세션 확인이 거절했고, 카카오톡 자동 로그인은
// 그 자리를 되풀이했다. 주 계정을 찾지 못하면 merged 표시를 달아 돌려준다(웹 로그인은 멈추고 새 계정을 만들지 않는다).
async function effectiveKakaoLoginOwner(env, found) {
  const mergedRow = (user) => String(user?.kakao_user_key || "").startsWith("merged:") || /\(통합됨\)\s*$/.test(String(user?.nickname || ""));
  if (!found?.user || !mergedRow(found.user)) return found;
  const mergedId = String(found.user.id || "");
  const effectiveId = await resolveEffectiveUserId(env, mergedId, { fresh: true });
  const effective = effectiveId && effectiveId !== mergedId ? await fetchUserById(env, effectiveId) : null;
  return effective && !mergedRow(effective) ? { user: effective, source: found.source, mergedFrom: mergedId } : { ...found, merged: true };
}

async function findUserByKakaoLoginId(env, kakaoId = "") {
  const kid = String(kakaoId || "").trim();
  const found = await lookupKakaoLoginOwner(env, kid);
  if (!found) return null;
  // 통합된 계정만 찾고 주 계정을 못 찾으면 로그인하지 않는다(그 세션은 거절되고, 새 계정을 만들면 기록이 갈라진다). 관리자 통합 화면에서 고친다.
  if (found.merged) throw new Error("kakao_login_owner_merged_unresolved");
  // V22.9.152: 링크·사용자 행으로 찾은 로그인은 그 계정에 강한 식별(대표 카카오)이 아직 없을 때만 옮겨 적는다. DB 함수는 사람마다 한 줄을 덮어써
  // (on conflict (provider, user_id) do update), 예전에는 링크로 이어진 다른 카카오(카카오톡 안 자동 로그인 포함)로 들어올 때마다 대표가 그 카카오로
  // 바뀌었다 — 그러면 대표 줄 하나로만 이어져 있던 카카오는 다음 로그인 때 계정을 찾지 못해 빈 새 계정이 생겼다(비밀번호·채팅으로 먼저 만든 뒤 카카오를
  // 이은 계정). 대표를 읽지 못하면 옮겨 적지 않는다(로그인은 그대로 된다).
  if (found.source !== "strong") {
    try {
      const strong = await fetchStrongIdentityForUser(env, "kakao", found.user.id);
      if (!strong?.provider_subject) await linkKakaoLoginToUser(env, kid, found.user.id, { nickname: found.user.nickname || "" });
    } catch (err) { rememberOpsEvent({ kind: "legacy_kakao_identity_migration_failed", severity: "warn", path: "/auth/kakao/callback", method: "GET", detail: "V22.7 migration required" }); }
  }
  return found.user;
}

// V22.9.95 R-9: allowCreate 가 false 면(새 계정을 만들지 않는 길) 새 계정을 만들지 않고 null 을 돌려준다(V22.9.114 부터 카카오 보통 로그인은 늘 true). onCreated 는 새 계정을 만들고
// 카카오 식별 연결까지 끝났을 때만 그 사용자로 부른다(동의 기록용). 두 값을 주지 않는 예전 호출은 예전과 같다.
async function ensureKakaoLoginUser(env, kakaoId, nickname, { allowCreate = true, onCreated = null } = {}) {
  const found = await findUserByKakaoLoginId(env, kakaoId);
  if (found) return found;
  if (!allowCreate) return null;
  const key = kakaoLoginUserKey(kakaoId);
  const created = await supabase(env, "/rest/v1/users", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ kakao_user_key: key, nickname: mergedMarkerFreeName(nickname, 80) || "카카오사용자" }),
  });
  const user = Array.isArray(created) ? created[0] : created;
  if (user?.id) {
    try {
      await linkKakaoLoginToUser(env, kakaoId, user.id, { nickname });
    } catch (err) {
      // A late identity-link commit must never be undone by deleting its user.
      // Only an authoritative 4xx rejection permits cleanup of this new row.
      if (isDefiniteStorageFailure(err)) {
        const members = await supabase(env, `/rest/v1/household_members?user_id=eq.${encodeURIComponent(user.id)}&select=household_id&limit=1`, { method: "GET" });
        if (!Array.isArray(members)) throw new Error("household_member_source_invalid");
        if (!members.length) await optionalSupabase(env, `/rest/v1/users?id=eq.${encodeURIComponent(user.id)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }, null);
      }
      throw err;
    }
    if (typeof onCreated === "function") onCreated(user);
  }
  return user;
}
// @build:exports-start
export {
  boundedFormRequest, clearHouseholdDeleteReauthCookie, effectiveKakaoLoginOwner,
  ensureKakaoLoginUser, fetchStrongIdentityForUser, fetchUserIdentityLinks,
  fetchUserIdentityLinksByPrefixV229175, fetchUserIdentityLinksForKeysV229175,
  fetchUserIdentityLinksForUserV229175, findUserByKakaoLoginId, findUserByLocalLoginIdentity,
  handleAccountReauth, hasBackupLoginIdentity, hasKakaoLoginIdentity,
  householdDeleteReauthCookieName, identityLinkKeyStorableV229175, identityLinksLoaderV229154,
  isPlaceholderUserNickname, kakaoLoginIdentityMatchesUser, linkKakaoLoginToUser,
  lookupKakaoLoginOwner, makeCredentialProof, makeDeleteRestoreTicket,
  makeHouseholdDeleteReauthToken, makeQuickUndoTicket, normalizeLocalLoginName,
  passwordReauthErrorCodeV229126, quickUndoFingerprint, readDeleteRestoreTicket, readPurposeToken,
  readQuickUndoTicket, readUserIdentityLinksForChangeV229175, replaceLocalLoginForUser,
  saveUserIdentityLinkChangesV229175, saveUserIdentityLinks, signedPurposeToken,
  verifyCredentialProof, verifyHouseholdDeleteReauth, verifyPasswordReauth,
};
// @build:exports-end
