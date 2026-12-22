// @build:imports-start
import { pruneTimestampMap, rememberOpsEvent } from "../runtime/ops-telemetry.js";
import {
  parseStrictSettingsObject, safeError, settingsDataError, withGlobalIdentitySettingsRmw,
  withSettingsRmwLease,
} from "../runtime/leases.js";
import { kakaoSkillSecretMatches, sha256Hex } from "../auth/crypto-admin-session.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import {
  identityMergeRedirectSettingsKey, kakaoLoginUserKey, resolveEffectiveUserId,
} from "../auth/user-session.js";
import {
  effectiveKakaoLoginOwner, fetchUserIdentityLinksForKeysV229175, identityLinkKeyStorableV229175,
  lookupKakaoLoginOwner, readUserIdentityLinksForChangeV229175, saveUserIdentityLinkChangesV229175,
} from "../auth/identity-reauth.js";
import {
  AB_POSTGREST_EMBED_SUPPORT, createUserHousehold, ensureOwnerMembership, fetchUserById,
  fetchUserHouseholds, isPostgrestEmbedRejection, supabaseWithEmbedFallback,
  withKakaoUserLifecycleLease,
} from "../data/users-household-create.js";
import { saveSettingValue } from "../my/reports-premium.js";
import { kakaoClaimUserUnmerged } from "../auth/kakao-web-claim.js";
import {
  hasDatabaseRoom, kakaoAccountLinkEnabled, queueKakaoAccountLinkOffer,
} from "../auth/kakao-account-link.js";
import { isUncertainStorageWrite, kakaoText } from "./response-builders.js";
import { postgrestQuotedValueV22979 } from "./edit-session-v4.js";
import {
  confirmKakaoSelectionWriteV229162, getHouseholdById, kakaoSelectedHouseholdKey,
  writeKakaoSelectionIfUnchangedV229162,
} from "./household-budget-commands.js";
import { readKakaoSettingsSnapshot, saveKakaoParsedTransactionsReply } from "./transaction-save.js";
import { getKakaoBotGroupKey } from "./group-links-first-record.js";
import { ensureUser } from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
// @build:imports-end

function eligibleKakaoUserId(payload = {}) {
  const user = safeObject(payload?.userRequest?.user || payload?.user || {});
  const userType = String(user.type || "").trim();
  const userId = String(user.id || payload?.user?.id || "").trim();
  // 일부 구형 payload는 type을 생략하므로 user.id만 있는 경우에 한해 호환합니다.
  if ((userType === "botUserKey" || !userType) && userId && userId !== "unknown-user") return userId.slice(0, 160);
  return "";
}

function getKakaoUserKey(payload) {
  const user = safeObject(payload?.userRequest?.user || payload?.user || {});
  const props = safeObject(user.properties || payload?.userRequest?.user?.properties || payload?.user?.properties || {});
  const explicitBotKey = String(props.botUserKey || payload?.botUserKey || "").trim();
  if (explicitBotKey && explicitBotKey !== "unknown-user") return explicitBotKey.slice(0, 160);
  const userId = eligibleKakaoUserId(payload);
  if (userId) return userId;
  const appUserId = String(props.appUserId || payload?.appUserId || "").trim();
  if (appUserId) return `app_user:${appUserId}`.slice(0, 160);
  const plusfriend = String(props.plusfriendUserKey || payload?.plusfriendUserKey || "").trim();
  if (plusfriend) return `plusfriend:${plusfriend}`.slice(0, 160);
  // 발화 내용 전체를 해시해 임시 사용자를 만들면 문장마다 사용자가 달라질 수 있으므로 금지합니다.
  return "";
}

function getKakaoIdentityAliases(payload = {}, primaryKey = "") {
  const user = safeObject(payload?.userRequest?.user || payload?.user || {});
  const props = safeObject(user.properties || {});
  const aliases = new Set();
  const key = String(primaryKey || "").trim();
  if (key) aliases.add(`skill_identity:${key}`);
  const eligibleUserId = eligibleKakaoUserId(payload);
  if (eligibleUserId && eligibleUserId !== key) aliases.add(`skill_identity:${eligibleUserId}`);
  const appUserId = String(props.appUserId || payload?.appUserId || "").trim();
  if (appUserId) aliases.add(kakaoLoginUserKey(appUserId));
  const plusfriend = String(props.plusfriendUserKey || payload?.plusfriendUserKey || "").trim();
  if (plusfriend) aliases.add(`plusfriend_identity:${plusfriend}`);
  return [...aliases].filter(identityLinkKeyStorableV229175);
}

function stableShortHash(text) {
  let h = 2166136261;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

// V22.9.77 감사 B-7: appUserId 는 카카오 로그인 id(숫자)라 표시 이름이 아니다. 예전에는 별명이 없으면 이것을 이름으로 써
// 이름이 "2265"인 사용자가 생겼다. 별명이 없으면 기본 이름을 쓴다.
function getKakaoNickname(payload) {
  return String(payload?.userRequest?.user?.properties?.nickname || "카카오사용자").slice(0, 80);
}

function kakaoLoginIdFromAlias(alias = "") {
  const text = String(alias || "");
  return text.startsWith("kakao_login:") ? text.slice("kakao_login:".length).trim() : "";
}

// 같은 요청 안에서 같은 카카오 로그인 id 의 주인을 두 번 읽지 않는다(사용자 찾기 → 별칭 저장). 하위 요청이 50개 한도에
// 가까운 단톡방 첫 기록(25건)에서 조회가 두 번이면 한도 바로 밑까지 갔다. 요청마다 라우터가 새로 만드는
// env.__AB_IDENTITY_CONFIRMED 맵에 매달아 요청이 끝나면 함께 버린다. 그 맵이 없거나 링크 표에 이미 연결이 있으면 늘 새로 읽는다.
const AB_KAKAO_LOGIN_OWNER_LOOKUPS = new WeakMap();
function lookupKakaoLoginOwnerOnce(env, kakaoId = "", links = {}) {
  const scope = env?.__AB_IDENTITY_CONFIRMED;
  if (!(scope instanceof Map) || String(safeObject(links[`kakao_login:${kakaoId}`]).user_id || "")) return lookupKakaoLoginOwner(env, kakaoId, { links });
  let cache = AB_KAKAO_LOGIN_OWNER_LOOKUPS.get(scope);
  if (!cache) {
    cache = new Map();
    AB_KAKAO_LOGIN_OWNER_LOOKUPS.set(scope, cache);
  }
  if (!cache.has(kakaoId)) {
    const pending = lookupKakaoLoginOwner(env, kakaoId, { links });
    // 읽기에 실패하면 기억하지 않는다(같은 요청의 다음 확인은 다시 읽는다).
    pending.catch(() => { if (cache.get(kakaoId) === pending) cache.delete(kakaoId); });
    cache.set(kakaoId, pending);
  }
  return cache.get(kakaoId);
}

async function resolveLinkedIdentityUser(env, aliasKeys = [], options = {}) {
  if (!safeArray(aliasKeys).length) return null;
  // V22.9.175: 이 별칭들과 나중에 찾을 앱 별칭(deferredAppAlias)만 읽는다 — 아래에서 links 로 보는 별칭은 이 둘뿐이다(카카오 로그인 주인 찾기도 같은 별칭).
  const links = await fetchUserIdentityLinksForKeysV229175(env, [...aliasKeys, options.deferredAppAlias]);
  for (const alias of aliasKeys) {
    const linkedUserId = String(safeObject(links[String(alias || "")]).user_id || "");
    if (!linkedUserId) continue;
    const linked = await fetchUserById(env, linkedUserId);
    if (linked) {
      options.identityAliasesLinked = aliasKeys.every(key => String(safeObject(links[key]).user_id || "") === linkedUserId);
      return linked;
    }
  }
  // V22.9.77 감사 B-7: 웹(카카오 로그인)으로 먼저 가입한 사람은 링크 표에 kakao_login 별칭이 없고 강한 식별·사용자 행에만 있다.
  // 링크 표로 아무도 찾지 못했을 때만, 새 사용자를 만들기 전에 웹 로그인과 같은 순서로 그 계정을 찾아 쓴다. 예전에는 이름이
  // appUserId 인 새 계정을 만들고 kakao_login 별칭을 그쪽에 묶어, 옛 계정의 웹 로그인까지 새 채팅 계정으로 열렸다.
  // 링크 표에 이미 있는 연결(봇 사용자 별칭 등)은 위에서 예전 순서 그대로 먼저 쓴다(지금 연결을 바꾸지 않는다).
  // Secret 으로 확인된 카카오 요청(trustedKakaoCaller)에서만 찾는다. 확인되지 않은 요청의 appUserId 는 누구나 적어 보낼 수 있어,
  // 이 조회를 열어 두면 남의 카카오 로그인 id 만으로 그 웹 계정을 채팅으로 열 수 있다.
  if (options.trustedKakaoCaller !== true) return null;
  if (options.deferredAppAlias) {
    options.discoveredKakaoOwner = true;
    const alias = options.deferredAppAlias;
    const linkedUid = String(safeObject(links[alias]).user_id || "").trim();
    if (linkedUid) {
      const user = await fetchUserById(env, linkedUid);
      if (user) return user;
    }
    const kid = kakaoLoginIdFromAlias(alias);
    const scope = env.__AB_IDENTITY_CONFIRMED;
    let cache = scope instanceof Map ? AB_KAKAO_LOGIN_OWNER_LOOKUPS.get(scope) : null;
    if (!cache && scope instanceof Map) { cache = new Map(); AB_KAKAO_LOGIN_OWNER_LOOKUPS.set(scope, cache); }
    const cacheKey = `skill-discovery:${kid}`;
    if (cache && !cache.has(cacheKey)) {
      const pending = lookupNewKakaoSkillOwner(env, kid, undefined, links);
      pending.catch(() => { if (cache.get(cacheKey) === pending) cache.delete(cacheKey); });
      cache.set(cacheKey, pending);
    }
    const owner = await (cache ? cache.get(cacheKey) : lookupNewKakaoSkillOwner(env, kid, undefined, links));
    if (owner?.merged) throw new Error("kakao_login_owner_merged_unresolved");
    if (owner?.user) {
      env.__AB_REQUEST_USER_ROWS?.set(String(owner.user.id), owner.user);
      return owner.user;
    }
    return null;
  }
  for (const alias of aliasKeys) {
    const kakaoId = kakaoLoginIdFromAlias(alias);
    if (!kakaoId) continue;
    const owner = await lookupKakaoLoginOwnerOnce(env, kakaoId, links);
    if (owner?.user) return owner.user;
  }
  return null;
}

const AB_KAKAO_LOGIN_CONFLICT_TRACED = globalThis.__AB_KAKAO_LOGIN_CONFLICT_TRACED || (globalThis.__AB_KAKAO_LOGIN_CONFLICT_TRACED = new Map());

// 운영 이벤트(ops-telemetry)에 남긴다. 받은 말·카카오 id 는 넣지 않고, 사용자 id 는 앞 8자만 적는다(전체 id 는 이벤트에서 가려진다).
// 같은 두 계정은 isolate 마다 10분에 한 번만 적는다.
// V22.9.91 계정 잇기: 같은 충돌을 남길 때 그 둘을 ‘잇기 제안’으로도 요청 안에 모아 둔다. 답 처리가 끝난 뒤 skill-handler.js 가
// DB 호출 여유가 있을 때 쓴다(auth/kakao-account-link.js). 카카오 로그인 id 는 제안 표에 해시로만 남고 운영 이벤트에는 쓰지 않는다.
function traceKakaoLoginAliasConflict(env, chatUid = "", ownerUid = "", source = "", kakaoId = "") {
  // Offer retries follow durable completion, not the diagnostic log throttle.
  if (kakaoAccountLinkEnabled(env)) queueKakaoAccountLinkOffer(env, { chatUserId: chatUid, loginUserId: ownerUid, kakaoId });
  const key = `${chatUid}|${ownerUid}`;
  const now = Date.now();
  if (now - Number(AB_KAKAO_LOGIN_CONFLICT_TRACED.get(key) || 0) < 10 * 60 * 1000) return;
  AB_KAKAO_LOGIN_CONFLICT_TRACED.set(key, now);
  pruneTimestampMap(AB_KAKAO_LOGIN_CONFLICT_TRACED, now, 10 * 60 * 1000, 2000);
  rememberOpsEvent({
    kind: "kakao_login_alias_conflict", severity: "warn", path: "/skill", method: "POST", label: "채팅 계정과 카카오 로그인 계정이 다름",
    detail: `자동 병합 안 함·지금 연결 유지 · 채팅 ${String(chatUid).slice(0, 8)} · 카카오 로그인 ${String(ownerUid).slice(0, 8)} · 근거 ${source || "-"}`,
  });
}

// B-0: one discovery read only after raw/bot aliases were absent. Filtered
// one-to-many embedding matches strong OR legacy owners, with strong priority.
async function lookupNewKakaoSkillOwner(env, kakaoId, legacyUser, links = {}) {
  if (legacyUser === undefined) {
    const alias = `kakao_login:${kakaoId}`;
    if (AB_POSTGREST_EMBED_SUPPORT.kakao_owner_discovery !== false) {
      try {
        const rows = await supabase(env, `/rest/v1/users?select=id,kakao_user_key,nickname,accountbook_user_identities(user_id,provider,provider_subject)&accountbook_user_identities.provider=eq.kakao&accountbook_user_identities.provider_subject=eq.${encodeURIComponent(kakaoId)}&or=(kakao_user_key.eq.${encodeURIComponent(postgrestQuotedValueV22979(alias))},accountbook_user_identities.not.is.null)&limit=3`, { method: "GET" });
        if (!Array.isArray(rows) || rows.some(row => !row?.id || typeof row.kakao_user_key !== "string" || !Array.isArray(row.accountbook_user_identities))) throw new Error("identity_owner_invalid");
        const strong = rows.filter(row => row.accountbook_user_identities.length);
        const legacy = rows.filter(row => row.kakao_user_key === alias);
        if (strong.length > 1 || legacy.length > 1 || rows.length > 2 || rows.some(row => row.accountbook_user_identities.some(item => String(item.user_id) !== String(row.id) || item.provider !== "kakao" || item.provider_subject !== kakaoId) || row.accountbook_user_identities.length > 1 || (!row.accountbook_user_identities.length && row.kakao_user_key !== alias))) throw new Error("identity_owner_ambiguous");
        const found = strong[0] || legacy[0];
        if (!found) return null;
        const user = { id: found.id, kakao_user_key: found.kakao_user_key, nickname: found.nickname };
        return effectiveKakaoLoginOwner(env, { user, source: strong.length ? "strong" : "user_key" });
      } catch (err) {
        if (!isPostgrestEmbedRejection(err)) throw err;
        AB_POSTGREST_EMBED_SUPPORT.kakao_owner_discovery = false;
      }
    }
    return lookupKakaoLoginOwner(env, kakaoId, { links });
  }
  const path = `/rest/v1/accountbook_user_identities?provider=eq.kakao&provider_subject=eq.${encodeURIComponent(kakaoId)}`;
  const { rows, embedded } = await supabaseWithEmbedFallback(env, "kakao_identity_users", `${path}&select=user_id,users(id,kakao_user_key,nickname)&limit=2`, `${path}&select=user_id&limit=2`);
  if (!Array.isArray(rows) || rows.length > 1 || rows.some(row => !row?.user_id)) throw new Error("identity_owner_invalid");
  let user = null;
  if (rows[0]) {
    user = embedded ? rows[0].users : await fetchUserById(env, rows[0].user_id);
    if (!user?.id || String(user.id) !== String(rows[0].user_id) || typeof user.kakao_user_key !== "string") throw new Error("identity_owner_invalid");
  }
  if (!user) user = legacyUser || null;
  return user ? effectiveKakaoLoginOwner(env, { user, source: rows.length ? "strong" : "user_key" }) : null;
}

// V22.9.77 감사 B-7: kakao_login:<appUserId> 별칭의 주인이 이 사용자가 아닌 다른 계정인지 본다(링크 표에 있으면 그 사람,
// 없으면 강한 식별·사용자 행 — 웹 로그인과 같은 순서). 다른 계정이면 { ownerUid, source, explicit }, 주인이 없거나 같은 사람이면 null.
// 주인이 따로 있는 별칭은 누구의 요청이든 이 사용자에게 묶지 않는다 — 옛 웹 계정의 로그인이 채팅 계정으로 바뀌던 길이다.
// explicit 은 링크 표에서 이미 다른 사람에게 묶여 있다는 뜻이다(예전에도 충돌 오류였던 경우).
async function foreignKakaoLoginOwner(env, alias = "", canonicalUid = "", links = {}, options = {}) {
  const kakaoId = kakaoLoginIdFromAlias(alias);
  if (!kakaoId || !canonicalUid) return null;
  const linkedUid = String(safeObject(links[alias]).user_id || "").trim();
  let ownerUid = linkedUid;
  let source = "link";
  if (!ownerUid) {
    const owner = options.lockedRows
      ? options.lockedRows.owners ? await effectiveKakaoLoginOwner(env, options.lockedRows.owners.get(alias)) : await lookupNewKakaoSkillOwner(env, kakaoId, options.lockedRows.legacy.get(alias) || null)
      : await (options.fresh ? lookupKakaoLoginOwner(env, kakaoId, { links }) : lookupKakaoLoginOwnerOnce(env, kakaoId, links));
    if (owner?.merged) throw new Error("kakao_login_owner_merged_unresolved");
    if (options.lockedRows && owner?.user) env.__AB_REQUEST_USER_ROWS?.set(String(owner.user.id), owner.user);
    ownerUid = String(owner?.user?.id || "").trim();
    source = owner?.source || "";
  }
  if (!ownerUid || ownerUid === canonicalUid) return null;
  // V22.9.91 독립 검토: 주인이 통합된 계정이면 주 계정을 주인으로 본다. 잇기 제안이 통합된 계정에 묶이면 확인 화면이 곧바로
  // ‘지난 제안’으로 지우고 다음 대화가 다시 남기기를 되풀이했고, 정작 주 계정에는 제안이 가지 않았다.
  if (options.fresh && !options.lockedRows) env.__AB_REQUEST_USER_ROWS?.delete(ownerUid);
  const effectiveOwnerUid = await resolveEffectiveUserId(env, ownerUid, { fresh: options.fresh === true }) || ownerUid;
  if (effectiveOwnerUid === canonicalUid) return null;
  return { ownerUid: effectiveOwnerUid, source, explicit: !!linkedUid };
}

function identityAliasPersistenceError(error) {
  const wrapped = new Error(`identity_alias_persistence_failed:${safeError(error)}`);
  wrapped.name = "IdentityAliasPersistenceError";
  wrapped.code = "identity_alias_persistence_failed";
  wrapped.cause = error;
  return wrapped;
}

function isSettingsRmwBusyError(error) {
  return /settings_rmw_busy/.test(safeError(error));
}

async function readLockedKakaoIdentityRows(env, requestedUid, aliases, links) {
  const ids = [...new Set([requestedUid, ...aliases.map(alias => String(safeObject(links[alias]).user_id || "")).filter(Boolean)])];
  const loginAliases = aliases.filter(alias => kakaoLoginIdFromAlias(alias));
  const list = values => values.map(value => encodeURIComponent(postgrestQuotedValueV22979(value))).join(",");
  const idFilter = `id=in.(${list(ids)})`;
  const select = "select=id,kakao_user_key,nickname";
  let rows, owners = null;
  if (loginAliases.length && AB_POSTGREST_EMBED_SUPPORT.kakao_owner_locked !== false) {
    const subjects = loginAliases.map(kakaoLoginIdFromAlias);
    try {
      rows = await supabase(env, `/rest/v1/users?${select},accountbook_user_identities(user_id,provider,provider_subject)&accountbook_user_identities.provider=eq.kakao&accountbook_user_identities.provider_subject=in.(${list(subjects)})&or=(id.in.(${list(ids)}),kakao_user_key.in.(${list(loginAliases)}),accountbook_user_identities.not.is.null)`, { method: "GET" });
      if (!Array.isArray(rows) || rows.some(row => !row?.id || typeof row.kakao_user_key !== "string" || !Array.isArray(row.accountbook_user_identities) || row.accountbook_user_identities.some(identity => String(identity.user_id) !== String(row.id) || identity.provider !== "kakao" || !subjects.includes(identity.provider_subject)) || (!ids.includes(String(row.id)) && !loginAliases.includes(row.kakao_user_key) && !row.accountbook_user_identities.length))) throw new Error("identity_owner_invalid");
      owners = new Map();
      for (const alias of loginAliases) {
        const strong = rows.flatMap(row => row.accountbook_user_identities.filter(identity => identity.provider_subject === kakaoLoginIdFromAlias(alias)).map(() => row));
        const legacy = rows.filter(row => row.kakao_user_key === alias);
        if (strong.length > 1 || legacy.length > 1) throw new Error("identity_owner_ambiguous");
        const user = strong[0] || legacy[0];
        owners.set(alias, user ? { user, source: strong.length ? "strong" : "user_key" } : null);
      }
    } catch (err) {
      if (!isPostgrestEmbedRejection(err)) throw err;
      AB_POSTGREST_EMBED_SUPPORT.kakao_owner_locked = false;
      rows = undefined;
    }
  }
  if (!rows && !loginAliases.length) rows = await supabase(env, `/rest/v1/users?${idFilter}&${select}`, { method: "GET" });
  else if (!rows) {
    try { rows = await supabase(env, `/rest/v1/users?or=(id.in.(${list(ids)}),kakao_user_key.in.(${list(loginAliases)}))&${select}`, { method: "GET" }); }
    catch (err) {
      if (!isPostgrestEmbedRejection(err)) throw err;
      const own = await supabase(env, `/rest/v1/users?${idFilter}&${select}`, { method: "GET" });
      const legacy = await supabase(env, `/rest/v1/users?kakao_user_key=in.(${list(loginAliases)})&${select}`, { method: "GET" });
      if (!Array.isArray(own) || !Array.isArray(legacy)) throw new Error("identity_owner_invalid");
      rows = [...new Map([...own, ...legacy].map(row => [String(row.id), row])).values()];
    }
  }
  if (!Array.isArray(rows) || rows.some(row => !row?.id || typeof row.kakao_user_key !== "string") || new Set(rows.map(row => String(row.id))).size !== rows.length) throw new Error("identity_owner_invalid");
  for (const id of ids) env.__AB_REQUEST_USER_ROWS?.set(id, rows.find(row => String(row.id) === id) || null);
  const legacy = new Map();
  for (const alias of loginAliases) {
    const found = rows.filter(row => row.kakao_user_key === alias);
    if (found.length > 1) throw new Error("identity_owner_ambiguous");
    legacy.set(alias, found[0] || null);
  }
  return { legacy, owners };
}

async function persistIdentityAliases(env, aliasKeys = [], userId = "", provider = "skill", options = {}) {
  const requestedUid = String(userId || "").trim();
  let aliases = [...new Set(safeArray(aliasKeys).map((alias) => String(alias || "").trim()).filter(Boolean))];
  if (!requestedUid || !aliases.length) return false;
  if (env.__AB_IDENTITY_CONFIRMED && aliases.every(alias => env.__AB_IDENTITY_CONFIRMED.get(alias) === requestedUid)) return false;
  const offersBefore = env.__AB_PENDING_ACCOUNT_LINK_OFFERS?.length || 0;
  // V22.9.77 감사 B-7: 주인이 따로 있는 kakao_login 별칭(foreignKakaoLoginOwner)은 묶지 않는다.
  //  - Secret 으로 확인된 카카오 요청(options.trustedKakaoCaller): 봇 채널의 appUserId 가 로그인 앱과 같은 번호 체계인지
  //    확인되지 않았으므로 두 계정을 자동으로 합치지 않고, 그 별칭만 빼고 지금 계정으로 계속한다(운영 이벤트를 남긴다).
  //    예전에는 링크 표에 있으면 충돌 오류로 그 사람의 요청이 매번 실패했고, 사용자 행·강한 식별에만 있으면 새로 묶었다.
  //  - 그 밖의 호출: 링크 표에서 다른 사람에게 묶인 별칭은 예전처럼 identity_alias_conflict 로 실패한다(V22.9.26 계약 —
  //    다른 사람의 별칭을 함부로 옮기지 않는다). 강한 식별·사용자 행으로만 아는 주인이면 묶지 않고 조용히 건너뛴다(예전에는
  //    묶었다. 실패로 바꾸면 Secret 없이 들어온 요청의 기록이 저장되지 않으므로 기록은 지금 계정으로 계속한다).
  // 확인한 별칭은 기억해 잠금 경로에서 같은 조회를 되풀이하지 않는다. 확인하지 못한 별칭은 잠금 경로가 새로 읽은 링크 표로 다시 본다.
  const keepCurrentOnConflict = options.trustedKakaoCaller === true;
  const kakaoLoginChecked = new Set();
  const dropForeignKakaoLogin = async (canonicalUid, links) => {
    const kept = [];
    for (const alias of aliases) {
      if (!kakaoLoginIdFromAlias(alias) || kakaoLoginChecked.has(alias)) { kept.push(alias); continue; }
      const foreign = await foreignKakaoLoginOwner(env, alias, canonicalUid, links);
      if (foreign && (keepCurrentOnConflict || !foreign.explicit)) {
        if (keepCurrentOnConflict) traceKakaoLoginAliasConflict(env, canonicalUid, foreign.ownerUid, foreign.source, kakaoLoginIdFromAlias(alias));
        // 이 요청 안에서는 다시 확인하지 않는다(별칭은 쓰지 않았고, 채팅은 지금 계정으로 계속한다).
        if (env.__AB_IDENTITY_CONFIRMED) env.__AB_IDENTITY_CONFIRMED.set(alias, requestedUid);
        continue;
      }
      if (!foreign) kakaoLoginChecked.add(alias);
      kept.push(alias);
    }
    aliases = kept;
  };
  // V22.9.76 감사 B-6: 별칭이 이미 이 사용자에게 연결돼 있으면 전역 식별 잠금(settings-rmw:user_identity_links)을 잡지 않는다.
  // 예전에는 appUserId·plusfriendUserKey 가 실린 요청마다 잠금을 잡아, 서로 다른 사용자 둘이 동시에 보내면 늦은 쪽이
  // settings_rmw_busy 로 끝나 기록이 저장되지 않았다(동시 8건 중 4건). 읽기만 하고, 바꿀 것이 있거나 읽지 못하면
  // 예전 잠금 경로가 다시 읽고 판단한다(충돌·대상 없음 오류도 그 경로가 그대로 낸다).
  try {
    if (options.afterReplyStrict) throw new Error("identity_preflight_deferred");
    const canonicalUid = await resolveEffectiveUserId(env, requestedUid);
    const links = canonicalUid ? await fetchUserIdentityLinksForKeysV229175(env, aliases) : null;
    if (links) await dropForeignKakaoLogin(canonicalUid, links);
    if (!aliases.length) return false;
    let allLinked = !!links;
    for (const key of links ? aliases : []) {
      const existingUid = String(safeObject(links[key]).user_id || "").trim();
      if (!existingUid || (existingUid !== canonicalUid && await resolveEffectiveUserId(env, existingUid) !== canonicalUid)) { allLinked = false; break; }
    }
    if (allLinked) {
      if (env.__AB_IDENTITY_CONFIRMED) for (const alias of aliases) env.__AB_IDENTITY_CONFIRMED.set(alias, canonicalUid);
      return false;
    }
  } catch (_) {}
  let lastBusyError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await withGlobalIdentitySettingsRmw(env, async (lock) => {
        // V22.9.175: 잠금 안에서도 이 요청의 별칭만 읽고(변수가 켜져 있을 때) 바뀐 별칭만 저장한다 — auth/identity-reauth.js saveUserIdentityLinkChangesV229175.
        // 아래에서 links 로 보는 별칭은 aliases 와 discoveredAppAlias 뿐이다(readLockedKakaoIdentityRows·foreignKakaoLoginOwner 도 같다).
        // 쓰기 함수가 거절되면 표 전체 읽기·쓰기 2회가 더 든다. 그 몫까지 남은 호출이 6회(읽기 1·사용자 확인 2·쓰기 1 + 2)가 안 되는 요청(한도에 닿는 1:1 첫 말)은
        // 처음부터 표 전체로 한다 — 그러면 앞 판과 호출 수가 같아, 거절이 겹쳐도 별칭을 잇지 못하는 일이 새로 생기지 않는다(Codex 재검토 P1-4).
        const readLinks = () => readUserIdentityLinksForChangeV229175(env, [...aliases, options.discoveredAppAlias], { whole: !hasDatabaseRoom(env, 6) });
        const lockedRead = options.afterReplyStrict ? await readLinks() : null;
        const lockedLinks = lockedRead?.links || null;
        const lockedRows = lockedLinks ? await readLockedKakaoIdentityRows(env, requestedUid, aliases, lockedLinks) : null;
        const canonicalUid = await resolveEffectiveUserId(env, requestedUid, { fresh: options.afterReplyStrict === true });
        const canonicalUser = canonicalUid ? await fetchUserById(env, canonicalUid) : null;
        if (!canonicalUser) throw new Error("identity_alias_target_missing");
        const linksRead = lockedRead || await readLinks();
        const links = linksRead.links;
        if (options.discoveredAppAlias) {
          const alias = options.discoveredAppAlias;
          const linkedUid = String(safeObject(links[alias]).user_id || "");
          const owner = linkedUid ? await effectiveKakaoLoginOwner(env, { user: await fetchUserById(env, linkedUid), source: "link" })
            : lockedRows?.owners ? await effectiveKakaoLoginOwner(env, lockedRows.owners.get(alias))
              : await lookupNewKakaoSkillOwner(env, kakaoLoginIdFromAlias(alias), lockedRows?.legacy.get(alias) || null);
          if (!owner?.user || owner.merged || String(owner.user.id) !== canonicalUid) throw new Error("kakao_discovered_owner_changed");
        }
        const changes = new Map();
        for (const key of aliases) {
          const existingUid = String(safeObject(links[key]).user_id || "").trim();
          // V22.9.77 감사 B-7: 다른 사람에게 묶였거나 주인이 따로 있는 kakao_login 별칭은 절대 이 사용자에게 옮기지 않는다.
          // 확인된 카카오 요청은 그 별칭만 건너뛰고, 그 밖의 호출은 링크 표 충돌이면 오류, 아니면 건너뛴다(위 설명).
          // Deferred work never trusts pre-response ownership or negative caches.
          const foreign = kakaoLoginIdFromAlias(key) && (existingUid || !kakaoLoginChecked.has(key))
            ? await foreignKakaoLoginOwner(env, key, canonicalUid, links, { fresh: options.afterReplyStrict === true, lockedRows }) : null;
          if (foreign) {
            options.conflictedAliases?.add(key);
            if (!keepCurrentOnConflict && foreign.explicit) throw new Error("identity_alias_conflict");
            if (keepCurrentOnConflict) traceKakaoLoginAliasConflict(env, canonicalUid, foreign.ownerUid, foreign.source, kakaoLoginIdFromAlias(key));
            continue;
          }
          if (existingUid) {
            const existingCanonicalUid = await resolveEffectiveUserId(env, existingUid, { fresh: options.afterReplyStrict === true });
            if (existingCanonicalUid && existingCanonicalUid !== canonicalUid) throw new Error("identity_alias_conflict");
          }
          if (existingUid === canonicalUid) continue;
          changes.set(key, { entry: { user_id: canonicalUid, provider, linked_at: new Date().toISOString() }, previousUserId: existingUid });
        }
        const changed = changes.size > 0;
        if (changed) {
          try { await saveUserIdentityLinkChangesV229175(env, linksRead, changes, lock); }
          catch (err) {
            // 읽은 뒤 표가 바뀌었거나 잠금을 잃었으면 위에서 한 판단이 모두 낡았다 — 거기서 나온 계정 잇기 제안도 버린다(다음 말이 새로 판단한다).
            if (/^identity_links_(?:changed|lock_lost)$/.test(safeError(err))) env.__AB_PENDING_ACCOUNT_LINK_OFFERS?.splice(offersBefore);
            throw err;
          }
        }
        if (env.__AB_IDENTITY_CONFIRMED) for (const alias of aliases) env.__AB_IDENTITY_CONFIRMED.set(alias, canonicalUid);
        // V22.9.164 W2: 답 뒤 일(queueKakaoSkillIdentityAliases)이 잠금 안에서 확인한 주인을 알 수 있게 남긴다 — 그 주인이 이 요청의 사용자와 같을 때만
        // 확인한 별칭을 isolate 에 기억한다(충돌로 건너뛴 별칭은 conflictedAliases 로 뺀다). 사용자를 고르거나 쓰기를 허락하는 데는 쓰지 않는다.
        // V22.9.175: 답 앞에서 웹 계정을 찾아 잇는 길(domain/users-households.js ensureUser)은 잠금 안에서 확인한 그 사용자 행으로 이어 간다.
        if (options.afterReplyStrict) { options.confirmedUid = canonicalUid; options.confirmedUser = canonicalUser; }
        return changed;
      });
    } catch (err) {
      if (isSettingsRmwBusyError(err) && attempt < 2) {
        lastBusyError = err;
        await new Promise((resolve) => setTimeout(resolve, 12 + attempt * 11 + Math.floor(Math.random() * 7)));
        continue;
      }
      rememberOpsEvent({ kind: "identity_alias_persistence_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
      throw identityAliasPersistenceError(err);
    }
  }
  throw identityAliasPersistenceError(lastBusyError || new Error("settings_rmw_busy"));
}

// V22.9.28: a server-seeded first-use marker is not a household or group membership.
// It survives personal-household deletion so a returning user is never reprovisioned.
function hasChatFirstKakaoIdentity(payload = {}, kakaoUserKey = "") {
  return !!String(kakaoUserKey || "").trim() && !String(kakaoUserKey).startsWith("plusfriend:") &&
    !!(eligibleKakaoUserId(payload) || String(payload?.userRequest?.user?.properties?.botUserKey || payload?.user?.properties?.botUserKey || payload?.botUserKey || "").trim() ||
       String(payload?.userRequest?.user?.properties?.appUserId || payload?.user?.properties?.appUserId || payload?.appUserId || "").trim());
}

function trustedChatFirstSkillCaller(request, env = {}) {
  const expected = String(env.KAKAO_SKILL_SECRET || "").trim();
  return !!expected && kakaoSkillSecretMatches(request, expected);
}

async function kakaoChatFirstSettingsKey(kakaoUserKey = "") {
  return `kakao_first_record_v22928:${await sha256Hex(String(kakaoUserKey || "").trim())}`;
}

async function markKakaoChatFirstHistory(env, userId) {
  // Monotonic, server-owned lifecycle metadata has no household reference to purge.
  await saveSettingValue(env, `kakao_first_record_history_v22928:${String(userId)}`, JSON.stringify({ version: 1, user_id: String(userId) }));
}

// V22.9.37 감사 H5: 가계부 삭제는 참여자 수만큼 표식을 한 건씩 썼다. 하위 요청이 참여자 수에 비례해 늘어 큰 가계부는
// 지워지지 않았다. 같은 표식을 한 번의 upsert 로 쓴다(값은 markKakaoChatFirstHistory 와 같다).
async function markKakaoChatFirstHistoryBatch(env, userIds = []) {
  const ids = [...new Set(safeArray(userIds).map((id) => String(id || "").trim()).filter(Boolean))];
  if (!ids.length) return 0;
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(ids.map((id) => ({ key: `kakao_first_record_history_v22928:${id}`, value: JSON.stringify({ version: 1, user_id: id }) }))),
  });
  return ids.length;
}

function kakaoChatFirstCompletionKeysV229181(markerKey, userId) {
  return { historyKey: `kakao_first_record_history_v22928:${String(userId)}`, doneKey: markerKey.replace("kakao_first_record_v22928:", "kakao_first_record_done_v22928:") };
}

async function kakaoChatFirstCompleted(env, markerKey, userId) {
  const { historyKey, doneKey } = kakaoChatFirstCompletionKeysV229181(markerKey, userId);
  const records = await supabase(env, `/rest/v1/accountbook_settings?key=in.(${encodeURIComponent(historyKey)},${encodeURIComponent(doneKey)})&select=key,value`, {method:"GET"});
  if (!Array.isArray(records)) throw settingsDataError("kakao_first_record_history", "invalid_shape");
  return kakaoChatFirstCompletedValuesV229181(new Map(records.map(row => [row?.key, row?.value])), markerKey, userId);
}

// V22.9.181: 읽은 값(키 → 값)으로 첫 사용이 이미 끝났는지 정한다(판정은 예전 그대로 — 읽기만 다른 설정과 묶을 수 있게 나눴다).
function kakaoChatFirstCompletedValuesV229181(values, markerKey, userId) {
  const { historyKey, doneKey } = kakaoChatFirstCompletionKeysV229181(markerKey, userId);
  const history = parseStrictSettingsObject(values.get(historyKey), "kakao_first_record_history");
  if (Object.keys(history).length) {
    if (history.version !== 1 || history.user_id !== String(userId)) throw settingsDataError("kakao_first_record_history", "invalid_shape");
    return true;
  }
  const done = parseStrictSettingsObject(values.get(doneKey), "kakao_first_record_done");
  if (!Object.keys(done).length) return false;
  if (done.version !== 1 || typeof done.user_id !== "string" || !done.user_id) throw settingsDataError("kakao_first_record_done", "invalid_shape");
  if (done.user_id !== String(userId)) throw new Error("kakao_first_record_completed_identity_conflict");
  return true;
}

function parseKakaoChatFirstMarker(value) {
  const marker = parseStrictSettingsObject(value, "kakao_first_record");
  if (!Object.keys(marker).length) return null;
  if (marker.version !== 1 || !["pending", "complete"].includes(marker.state) || typeof marker.user_id !== "string" ||
      !Number.isFinite(Date.parse(String(marker.created_at || ""))) ||
      (marker.candidate_id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(marker.candidate_id)))) {
    throw settingsDataError("kakao_first_record", "invalid_shape");
  }
  return marker;
}

async function seedKakaoChatFirstUser(env, rawKey, nickname, aliases = [], options = {}) {
  // V22.9.77 감사 B-7: 확인된 카카오 요청 표시(trustedKakaoCaller)를 다시 확인·생성에도 그대로 넘긴다.
  const trustedKakaoCaller = options.trustedKakaoCaller === true;
  const key = await kakaoChatFirstSettingsKey(rawKey);
  return await withSettingsRmwLease(env, key, async ({ assertFresh }) => {
    // Recheck under the database lease. A parallel request may already have resolved an
    // identity, and zero memberships alone is never permission to create a new household.
    const existing = await ensureUser(env, rawKey, nickname, aliases, { create: false, trustedKakaoCaller });
    if (existing) return existing;
    let marker = parseKakaoChatFirstMarker(await getSettingValueStrict(env, key));
    if (marker?.user_id || marker?.state === "complete") throw new Error("kakao_first_record_identity_missing");
    if (!marker) {
      marker = { version: 1, state: "pending", user_id: "", created_at: new Date().toISOString() };
      assertFresh();
      await saveSettingValue(env, key, JSON.stringify(marker));
    }
    const user = await ensureUser(env, rawKey, nickname, aliases, { bootstrapSeeded: true, assertFresh, absenceConfirmed: true, trustedKakaoCaller });
    if (!user?.id) throw new Error("kakao_first_record_user_missing");
    assertFresh();
    await saveSettingValue(env, key, JSON.stringify({ ...marker, user_id: String(user.id) }));
    return user;
  });
}

// V22.9.181 첫 기록 고침(DB 호출): 이번 요청에서 막 만든 사용자의 첫 기록이면, 잠금 앞에서 따로 두 번 읽던 준비 표식과 완료 표식·이력을 앞머리의 설정 묶음 조회(skill-handler.js)에 함께 싣는다.
// 그 밖의 사람은 빈 목록이다 — 이미 쓰던 사람의 보통 기록이 이 줄들을 읽거나, 이 줄이 깨졌다고 멈추지 않게 한다. 저장할지는 예전처럼 잠금 아래에서 새로 읽고 정한다.
async function kakaoChatFirstPrereadKeysV229181(env, kakaoUserKey = "", userId = "") {
  if (!userId || env?.__AB_KAKAO_REQUEST?.createdUsers?.has(String(userId)) !== true) return [];
  const markerKey = await kakaoChatFirstSettingsKey(kakaoUserKey);
  const { historyKey, doneKey } = kakaoChatFirstCompletionKeysV229181(markerKey, userId);
  return [markerKey, historyKey, doneKey];
}

// V22.9.181: 첫 기록을 저장한 뒤 쓰는 세 줄(완료 표식·첫 사용 이력·준비 완료)을 한 번의 upsert 로 쓴다 — 함께 들어가거나 하나도 들어가지 않는다(예전에는 세 번). 응답을 받지 못했으면
// 세 줄을 다시 읽어 셋 모두 쓰려던 값일 때만 끝난 것으로 본다(하나라도 다르거나 읽지 못하면 처음 오류를 그대로 올린다). 고른 가계부 줄은 여기에 묶지 않는다 — 늦게 도착한 쓰기가
// 그사이 사람이 고른 가계부를 덮지 않도록, 읽은 그대로일 때만 따로 쓴다(household-budget-commands.js writeKakaoSelectionIfUnchangedV229162).
async function saveKakaoChatFirstCompletionV229181(env, markerKey, userId, createdAt) {
  const { historyKey, doneKey } = kakaoChatFirstCompletionKeysV229181(markerKey, userId);
  const uid = String(userId);
  const rows = [
    { key: doneKey, value: JSON.stringify({ version: 1, user_id: uid }) },
    { key: historyKey, value: JSON.stringify({ version: 1, user_id: uid }) },
    { key: markerKey, value: JSON.stringify({ version: 1, state: "complete", user_id: uid, created_at: createdAt, completed_at: new Date().toISOString() }) },
  ];
  try {
    await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows),
    });
  } catch (err) {
    if (!isUncertainStorageWrite(err)) throw err;
    const stored = await readKakaoSettingsSnapshot(env, rows.map(row => row.key)).catch(() => null);
    if (!stored || !rows.every(row => stored.get(row.key) === row.value)) throw err;
  }
}

async function tryKakaoChatFirstRecord(env, context = {}) {
  const { payload, user, kakaoUserKey, nickname, origin, utterance = "", parsedList, handlerStartedAt, canDeferSave = false } = context;
  if (getKakaoBotGroupKey(payload) || !user?.id || !hasChatFirstKakaoIdentity(payload, kakaoUserKey) || context.selectedHouseholdId) return null;
  const key = await kakaoChatFirstSettingsKey(kakaoUserKey);
  const preread = context.prereadV229181 instanceof Map ? context.prereadV229181 : null;
  const observed = parseKakaoChatFirstMarker(preread ? preread.get(key) : await getSettingValueStrict(env, key));
  if (!observed || observed.state !== "pending" || (observed.user_id && observed.user_id !== String(user.id))) return null;
  if (preread ? kakaoChatFirstCompletedValuesV229181(preread, key, user.id) : await kakaoChatFirstCompleted(env, key, user.id)) return null;
  let recordSaved = false;
  try {
    return await withSettingsRmwLease(env, key, async ({ assertFresh: markerFresh }) => {
      let marker = parseKakaoChatFirstMarker(await getSettingValueStrict(env, key));
      if (!marker || marker.state !== "pending" || (marker.user_id && marker.user_id !== String(user.id))) return null;
      // Finish identity-map work before taking the user lifecycle lease.
      // 이 길은 Secret 으로 확인된 1:1 첫 기록(seedChatFirst)에서만 온다.
      if (!env.__AB_KAKAO_REQUEST?.enabled) await persistIdentityAliases(env, getKakaoIdentityAliases(payload, kakaoUserKey), user.id, "skill", { trustedKakaoCaller: true });
      markerFresh();
      return withKakaoUserLifecycleLease(env, user.id, async ({ assertFresh: lifecycleFresh }) => {
        const assertFresh = () => { markerFresh(); lifecycleFresh(); };
        // V22.9.181: 이 잠금 아래에서 새로 보는 설정 넷(첫 사용 이력·완료 표식·계정 통합 이동·고른 가계부)을 한 번에 읽고 사용자 행·가계부 목록과 나란히 보낸다(예전에는 차례로
        // 다섯 번). 통합과 가계부 만들기도 같은 잠금을 잡으므로 나란히 읽어도 판정은 같다. 이 요청이 만든 사용자 행도 잠금 아래에서 다시 읽는다.
        const { historyKey, doneKey } = kakaoChatFirstCompletionKeysV229181(key, user.id);
        const redirectKey = identityMergeRedirectSettingsKey(user.id), selectedKey = kakaoSelectedHouseholdKey(user.id);
        env.__AB_REQUEST_USER_ROWS?.delete(String(user.id));
        const [values, households] = await Promise.all([
          readKakaoSettingsSnapshot(env, [historyKey, doneKey, redirectKey, selectedKey]), fetchUserHouseholds(env, user.id), fetchUserById(env, user.id),
        ]);
        if (kakaoChatFirstCompletedValuesV229181(values, key, user.id) ||
          !(await kakaoClaimUserUnmerged(env, user.id, { redirectValue: values.get(redirectKey) || "", redirectUnderLease: true }))) return null;
        const selectionRow = { exists: values.has(selectedKey), value: values.get(selectedKey) == null ? (values.has(selectedKey) ? null : "") : String(values.get(selectedKey)) };
        const selectedId = String(selectionRow.value || "").trim();
        if (selectedId || households.some((h) => !marker.candidate_id || String(h.id) !== marker.candidate_id || String(h.role) !== "owner")) return null;
        if (!marker.candidate_id) {
          marker = { ...marker, user_id: String(user.id), candidate_id: crypto.randomUUID() };
          assertFresh();
          await saveSettingValue(env, key, JSON.stringify(marker));
        }
        let household = await getHouseholdById(env, marker.candidate_id);
        let createdHere = false;
        if (!household) {
          assertFresh();
          household = await createUserHousehold(env, user.id, "내 개인 가계부", nickname, { id: marker.candidate_id, assertFresh, skipChatFirstHistory: true, lifecycleLeaseHeld: true });
          createdHere = true;
        }
        assertFresh();
        const role = createdHere ? "owner" : await ensureOwnerMembership(env, user.id, household.id, { explicitHouseholdCreation: true });
        if (role !== "owner") throw new Error("kakao_first_record_owner_required");
        const firstNotice = "웹 로그인 없이 내 개인 가계부를 준비했어요.\n이름·예산은 나중에 웹에서 설정할 수 있어요.\n\n";
        return await saveKakaoParsedTransactionsReply(env, {
          household: { ...household, role: "owner" }, user, kakaoUserKey, nickname, origin, utterance, parsedList, handlerStartedAt, canDeferSave,
          // V22.9.179: 이 길은 가계부가 이것 하나뿐인 사람의 첫 기록이다(위에서 다른 가계부가 있으면 이 길을 타지 않는다) — 답에 가계부 이름 줄을 싣지 않는다.
          firstNotice, assertFresh, multipleHouseholdsV229179: false,
          onSaved: async () => {
            recordSaved = true;
            // V22.9.118 P-3: 처음 개인 가계부가 만들어지는 답에 약관 안내 한 줄 + 단추를 단다(skill-handler → kakaoTermsNoticeResponseV229118). 저장소 호출 없음.
            // 독립 검토 P3: 기록이 저장된 뒤에만 켠다 — 저장 실패 답(‘저장하지 않았어요’)에는 달지 않는다(다시 보내면 첫 기록 길을 다시 타서 그때 붙는다).
            if (env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.termsNoticeV229118 = true;
            // Publish the selection only after saving. Parallel first requests cannot enter
            // the normal selected-household write path while the first save is outstanding.
            assertFresh();
            // This monotonic tombstone uses a separate row and no household reference.
            // Earlier pending writes cannot re-enable automatic creation after deletion.
            await saveKakaoChatFirstCompletionV229181(env, key, user.id, marker.created_at);
            assertFresh();
            // V22.9.162 ⑤ K3: 방금 만든 가계부를 처음 고르는 것이라 자동 선택 표시가 있을 수 없다 — 표시를 지우지 않는다.
            // V22.9.181: 잠금 아래에서 읽은 줄 그대로일 때만 쓴다(없었으면 INSERT, 비어 있었으면 그 값일 때만). 예전에는 무조건 덮어 써서, 이 쓰기가 늦게 반영되면 그사이 사람이 새로
            // 만들어 고른 가계부를 덮고 다음 기록이 ‘내 개인 가계부’ 로 들어갔다. 그사이 바뀌었으면(false) 사람이 고른 쪽을 둔다.
            // 응답을 받지 못하면 한 번 다시 읽어 이미 이 가계부로 써졌으면 끝난 것으로 본다(confirmKakaoSelectionWriteV229162).
            await confirmKakaoSelectionWriteV229162(env, user.id, household.id, () => writeKakaoSelectionIfUnchangedV229162(env, user.id, selectionRow, household.id));
          },
        });
      });
    });
  } catch (err) {
    rememberOpsEvent({ kind: "kakao_first_record_failed", severity: "error", path: "/skill", method: "POST", detail: safeError(err) });
    if (recordSaved) return kakaoText("기록 저장은 완료되었지만 결과 안내가 지연됐어요. ‘오늘기록’에서 확인해 주세요.");
    return kakaoText(/settings_rmw_busy/.test(safeError(err))
      ? "개인 가계부를 준비하는 요청이 처리 중이에요. 이 요청의 기록은 아직 저장하지 않았어요. 잠시 후 다시 보내 주세요."
      : "개인 가계부 준비를 완료하지 못했어요. 이 요청의 기록은 저장하지 않았어요. 잠시 후 같은 내용을 다시 보내 주세요.");
  }
}
// @build:exports-start
export {
  getKakaoIdentityAliases, getKakaoNickname, getKakaoUserKey, hasChatFirstKakaoIdentity,
  kakaoChatFirstPrereadKeysV229181, kakaoLoginIdFromAlias, markKakaoChatFirstHistory,
  markKakaoChatFirstHistoryBatch, parseKakaoChatFirstMarker, persistIdentityAliases,
  resolveLinkedIdentityUser, seedKakaoChatFirstUser, stableShortHash, trustedChatFirstSkillCaller,
  tryKakaoChatFirstRecord,
};
// @build:exports-end
