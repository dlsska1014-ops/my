// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import {
  claimOperationLease, deferKakaoAfterReply, isUniqueConstraintError, operationLeaseOwner,
  parseStrictSettingsObject, safeError, settingsDataError, withHouseholdDatabaseLease,
  withSettingsRmwLease,
} from "../runtime/leases.js";
import { sha256Hex } from "../auth/crypto-admin-session.js";
import {
  bestRoleFromRows, fetchPostgrestRows, isDefaultMemberNameShapeV229152, memberAliasSettingsKey,
  normalizeMemberAliasMap, usableMemberAliasV229152,
} from "../data/households-members-rows.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeObject } from "../admin/backup-compare.js";
import { userHouseholdRoleLabel } from "../admin/ops-diagnostics-pages.js";
import { identityMergeRedirectSettingsKey } from "../auth/user-session.js";
import {
  createUserHousehold, ensureOwnerMembership, fetchRawHouseholdMembers, fetchRoomMembershipSnapshot,
  fetchUserById, kakaoRoomMembersFromSnapshot, withKakaoUserLifecycleLease,
} from "../data/users-household-create.js";
import { saveSettingValue } from "../my/reports-premium.js";
import {
  MEMBER_POLICY_RECORD_ONLY, canReadMyHousehold, fetchHouseholdMemberPolicy, memberPolicyJoinLine,
  memberPolicyLabel, memberPolicySettingsKey, parseMemberPolicyValue,
} from "../my/access-control.js";
import { kakaoClaimUserUnmerged } from "../auth/kakao-web-claim.js";
import {
  isDefiniteStorageFailure, isUncertainStorageWrite, kakaoText, noteKakaoTermsNoticeDroppedV229118,
} from "./response-builders.js";
import { kakaoEditSessionKeyV4 } from "./edit-session-v4.js";
import { kakaoFlowStateKey } from "./guided-flow-state.js";
import {
  KAKAO_RETIRED_ROOM_RESTART_LINES_V229132, KAKAO_RETIRED_ROOM_RESTART_REPLIES_V229132,
  clearKakaoAutoSelectionsForHouseholdV229162, getHouseholdById, kakaoUnlinkedRoomStateLine,
} from "./household-budget-commands.js";
import {
  KAKAO_DEFAULT_PERSON_NAMES_V22979, fetchKakaoCategoryRows, kakaoInputSettingKeys,
  kakaoWriteLeaseKey, parseKakaoInputSettings, readKakaoSettingsSnapshot,
  saveKakaoParsedTransactionsReply,
} from "./transaction-save.js";
import { markKakaoChatFirstHistory, stableShortHash } from "./identity-chat-first.js";
import {
  ensurePrimaryHousehold, getHouseholdMemberRole, readHouseholdRoleOrFailure, roleBlockedMessage,
} from "../domain/users-households.js";
import { supabase } from "../data/supabase-client.js";
import { KAKAO_ROOM_MADE_LINE_V229187 } from "./first-minutes-v229187.js";
import { makeInviteCode } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.163 ①·③(2026-12-07 — 단톡방 둘째 사람 기록 길): 방 사람은 남의 말에 대한 봇 답만 본다. 방 가계부를 만든 답과 참여 답에 함께 기록하는 법과 이름 정하는 법을
// 적는다. 단톡방 답에만 쓰는 글이라 봇 부르기를 따옴표 안에 적는다(V22.9.134 멘션 규칙은 ‘@’ 로 시작하는 따옴표를 건드리지 않고, 시키는 말이 없어 끝 한 줄도 붙지 않는다).
const KAKAO_ROOM_TOGETHER_LINE_V229163 = "👥 이 방 누구나 ‘@말해가계부 커피 4500원’ 처럼 보내면 같은 가계부에 함께 기록돼요.";
const KAKAO_ROOM_NAME_HINT_V229163 = "이름은 ‘@말해가계부 내 이름 민지’ 처럼 정할 수 있어요.";
// ③ 참여 뒤 이 가계부를 함께 쓰는 사람 수 — 이미 읽은 방 명단(방 스냅숏 — 새 읽기 없음)에서 가계부를 볼 수 있는 역할(소유자·관리자·구성원·조회 전용)만 사람마다 한 번
// 센다(승인 대기·이용 제한은 뺀다). 명단을 모르거나 둘이 안 되면 0(그때는 수를 말하지 않는다).
function kakaoRoomTogetherCountV229163(members) {
  if (!Array.isArray(members)) return 0;
  const ids = new Set(members.filter((row) => row?.user_id && canReadMyHousehold(row.role)).map((row) => String(row.user_id)));
  return ids.size >= 2 ? ids.size : 0;
}
// ③ 이 사람 이름이 기본 이름인가 — 그 가계부에서 쓸 수 있는 별명이 없고(alias = 그 가계부 별명, 모르면 undefined) 이름이 ‘카카오사용자’ 같은 기본 이름이거나 그 꼴
// (‘카카오사용자 2’ 등 — 저장 답의 지출자 이름 규칙과 같다).
function kakaoRoomDefaultNameV229163(alias, nickname = "") {
  if (usableMemberAliasV229152(alias)) return false;
  const name = String(nickname || "").trim();
  return KAKAO_DEFAULT_PERSON_NAMES_V22979.has(name) || isDefaultMemberNameShapeV229152(name);
}

function getKakaoBotGroupKey(payload) {
  const props = payload?.userRequest?.user?.properties || {};
  const userReq = payload?.userRequest || {};
  const chat = userReq?.chat || payload?.chat || payload?.group || {};
  const candidates = [
    props.botGroupKey,
    props.groupKey,
    userReq.botGroupKey,
    userReq.groupKey,
    chat.botGroupKey,
    chat.properties?.botGroupKey,
    chat.groupKey,
    chat.id,
    payload?.botGroupKey,
    payload?.groupKey,
  ].map((x) => String(x || "").trim()).filter(Boolean);
  const stable = candidates.find((x) => x && x !== "unknown-group");
  return stable ? stable.slice(0, 160) : "";
}

function kakaoGroupLinksSettingsKey() {
  return "kakao_group_links";
}

// V22.9.31: only an explicit botGroupKey can authorize a new shared room ledger.
// Legacy groupKey/untyped chat.id remain read/bind compatibility inputs, never provisioning proof.
// V22.9.43: 공식 그룹 챗봇 가이드(v1.11.1)의 SkillRequest 는 방 키를 userRequest.chat.properties.botGroupKey 와
// type 이 "botGroupKey" 인 userRequest.chat.id 에 싣는다. 이 두 자리를 읽지 않아 실제 카카오 요청에서는 V22.9.31 부터
// 새 방 첫 기록이 한 번도 준비되지 않았다(2026-10-13 운영 단톡방에서 확인). 두 자리도 명시적 키로 받고, 값이 서로 다르면 받지 않는다.
function getExplicitKakaoBotGroupKey(payload = {}) {
  const req = payload?.userRequest || {};
  const props = req.user?.properties || payload?.user?.properties || {};
  const chat = req.chat && typeof req.chat === "object" ? req.chat : {};
  const typedChatId = String(chat.type || "").trim() === "botGroupKey" ? chat.id : "";
  const keys = [...new Set([props.botGroupKey, req.botGroupKey, chat.botGroupKey, chat.properties?.botGroupKey, typedChatId, payload?.botGroupKey]
    .map(value => String(value || "").trim()).filter(Boolean))];
  return keys.length === 1 && keys[0] !== "unknown-group" && keys[0].length <= 160 ? keys[0] : "";
}

async function kakaoGroupFirstKeys(groupKey, userId = "") {
  const hash = await sha256Hex(String(groupKey));
  const userHash = userId ? await sha256Hex(String(userId)) : "";
  return {
    hash, marker: `kakao_group_first_v22931:${hash}`, done: `kakao_group_first_done_v22931:${hash}`,
    retired: `kakao_group_first_retired_v22931:${hash}`,
    departure: userHash ? `kakao_group_departed_v22931:${userHash}` : "",
    member: userHash ? `kakao_group_member_attempt_v22931:${hash}:${userHash}` : "",
  };
}

function parseKakaoGroupFirstMarker(value, groupKey, complete = false) {
  const marker = parseStrictSettingsObject(value, "kakao_group_first");
  if (!Object.keys(marker).length) return null;
  if (marker.version !== 1 || typeof marker.group_key !== "string" || !marker.group_key.trim() || marker.group_key.length > 160 || marker.group_key !== groupKey || !marker.owner_id || typeof marker.owner_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(marker.candidate_id || "")) ||
      !Number.isFinite(Date.parse(String(marker.created_at || ""))) ||
      !(complete ? marker.phase === "complete" : ["reserved", "create_sent", "owner_sent", "link_sent", "complete"].includes(marker.phase))) {
    throw settingsDataError("kakao_group_first", "invalid_shape");
  }
  return marker;
}

function parseKakaoGroupDepartures(value) {
  const item = parseStrictSettingsObject(value, "kakao_group_departed");
  if (!Object.keys(item).length) return { version: 1, households: {} };
  if (item.version !== 1 || !item.households || typeof item.households !== "object" || Array.isArray(item.households) ||
      Object.entries(item.households).some(([key, flag]) => !/^[0-9a-f]{64}$/.test(key) || flag !== true)) {
    throw settingsDataError("kakao_group_departed", "invalid_shape");
  }
  return item;
}

// V22.9.187: attemptOf 에 가계부 id 를 주면 그 가계부에 들어가려다 결과를 모르는 채 남은 표식(kakaoGroupMemberAttemptKeyV229187)도 같은 한 번의 읽기에 싣는다.
async function readKakaoGroupFirstSnapshot(env, groupKey, userId = "", attemptOf = "") {
  const keys = await kakaoGroupFirstKeys(groupKey, userId), attemptKey = attemptOf ? await kakaoGroupMemberAttemptKeyV229187(keys.hash, userId, attemptOf) : "";
  const primaryKey = kakaoGroupLinkItemSettingsKey(groupKey);
  const wanted = [keys.marker, keys.done, keys.retired, primaryKey, kakaoGroupLinksSettingsKey(), keys.departure, keys.member, userId ? identityMergeRedirectSettingsKey(userId) : "", attemptKey].filter(Boolean);
  const values = await readKakaoSettingsSnapshot(env, wanted), snapshot = parseKakaoGroupFirstSnapshot(values, keys, groupKey, userId);
  return attemptKey ? { ...snapshot, attempt: parseStrictSettingsObject(values.get(attemptKey), "kakao_group_member_attempt") } : snapshot;
}
// 참여 POST 를 보냈다는 표식의 열쇠 — 방·사용자·가계부마다 하나다.
async function kakaoGroupMemberAttemptKeyV229187(roomHash, userId, householdId) {
  return `kakao_group_member_attempt_v22943:${roomHash}:${await sha256Hex(String(userId))}:${await sha256Hex(String(householdId))}`;
}

function parseKakaoGroupFirstSnapshot(values, keys, groupKey, userId = "") {
  const primaryKey = kakaoGroupLinkItemSettingsKey(groupKey);
  const value = key => values.get(key);
  const primary = normalizeKakaoGroupLinkItem(value(primaryKey), groupKey);
  if (value(primaryKey) && !primary) throw settingsDataError("kakao_group_link", "invalid_shape");
  const legacyMap = parseStrictSettingsObject(value(kakaoGroupLinksSettingsKey()), "kakao_group_links");
  const legacy = legacyMap[groupKey] ? normalizeKakaoGroupLinkItem({ ...legacyMap[groupKey], group_key: groupKey }, groupKey) : null;
  if (legacyMap[groupKey] && !legacy) throw settingsDataError("kakao_group_links", "invalid_shape");
  const retired = parseStrictSettingsObject(value(keys.retired), "kakao_group_first_retired");
  if (Object.keys(retired).length && (retired.version !== 1 || retired.group_hash !== keys.hash)) throw settingsDataError("kakao_group_first_retired", "invalid_shape");
  const member = parseStrictSettingsObject(value(keys.member), "kakao_group_member_attempt");
  if (Object.keys(member).length && (member.version !== 1 || member.user_id !== userId || !member.household_id || member.phase !== "member_sent")) throw settingsDataError("kakao_group_member_attempt", "invalid_shape");
  const marker = parseKakaoGroupFirstMarker(value(keys.marker), groupKey);
  const done = parseKakaoGroupFirstMarker(value(keys.done), groupKey, true);
  if (marker && done && (marker.candidate_id !== done.candidate_id || marker.owner_id !== done.owner_id)) throw settingsDataError("kakao_group_first", "completion_conflict");
  return { keys, marker, done, retired: !!Object.keys(retired).length, link: primary || legacy, departures: parseKakaoGroupDepartures(value(keys.departure)), member, redirectValue: userId ? value(identityMergeRedirectSettingsKey(userId)) : undefined };
}

async function kakaoGroupCandidateId(groupKey) {
  const digest = await sha256Hex(`kakao-shared-room:v22931:${groupKey}`);
  const hex = digest.slice(0, 12) + "5" + digest.slice(13, 16) + "8" + digest.slice(17, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function readKakaoRoomRoutingSnapshot(env, groupKey, kakaoUserKey, payload) {
  const keys = await kakaoGroupFirstKeys(groupKey);
  const editKey = kakaoEditSessionKeyV4(kakaoUserKey, payload);
  const wanted = [editKey, keys.marker, keys.done, keys.retired, kakaoGroupLinkItemSettingsKey(groupKey), kakaoGroupLinksSettingsKey()];
  const values = await readKakaoSettingsSnapshot(env, wanted);
  const observed = parseKakaoGroupFirstSnapshot(values, keys, groupKey);
  const householdId = observed.link?.household_id || observed.done?.candidate_id || observed.marker?.candidate_id || await kakaoGroupCandidateId(groupKey);
  return { observed, householdId, edit: values.get(editKey) ?? null };
}

function startKakaoRoomRecordSnapshot(env, snapshot, user, payload) {
  const householdId = snapshot.householdId;
  const flowKey = kakaoFlowStateKey(user.id, payload), redirectKey = identityMergeRedirectSettingsKey(user.id);
  const messageLeasePromise = claimOperationLease(env, { key: kakaoWriteLeaseKey(householdId, user.id), owner: operationLeaseOwner("kakao-message"), leaseSeconds: 90 });
  messageLeasePromise.catch(() => {});
  env.__AB_KAKAO_REQUEST.messageLeases.push(messageLeasePromise);
  const settingsPromise = readKakaoSettingsSnapshot(env, [flowKey, redirectKey, ...kakaoInputSettingKeys(householdId, user.id)]);
  const inputSettingsPromise = Promise.all([settingsPromise, fetchKakaoCategoryRows(env, householdId)]).then(([values, categories]) => {
    try { env.__AB_MEMBER_POLICY?.set(householdId, parseMemberPolicyValue(values.get(memberPolicySettingsKey(householdId)))); } catch (_) {}
    return parseKakaoInputSettings(values, householdId, user.id, categories);
  });
  const aliasesPromise = settingsPromise.then(values => normalizeMemberAliasMap(values.get(memberAliasSettingsKey(householdId))));
  aliasesPromise.catch(() => {});
  const membershipPromise = fetchRoomMembershipSnapshot(env, user.id, householdId, aliasesPromise);
  const ready = Promise.all([settingsPromise, inputSettingsPromise, membershipPromise]).then(([values, inputSettings, membership]) => ({
    ...snapshot, snapshotHouseholdId: householdId, messageLeasePromise, inputSettings,
    redirectValue: values.get(redirectKey) ?? null, membership, members: kakaoRoomMembersFromSnapshot(membership, inputSettings.aliases),
  }));
  ready.catch(() => {});
  return { ...snapshot, messageLeasePromise, settingsPromise, flowKey, membershipPromise, ready };
}

// V22.9.79 감사 B-10: 방 상태를 한 곳에서 가른다 — linked 연결됨 / retired 연결이 해제됐거나 가계부가 삭제돼 자동으로 다시 만들지 않는 방 /
// preparing 첫 기록으로 방 가계부를 만드는 중(표식은 있고 연결·완료는 아직) / never 한 번도 연결된 적 없음. 안내 글이 이 상태를 따른다.
function kakaoRoomPhaseOf(snapshot = {}) {
  if (snapshot.link) return "linked";
  if (snapshot.retired || snapshot.done || snapshot.marker?.phase === "complete") return "retired";
  return snapshot.marker ? "preparing" : "never";
}

// V22.9.187: 들이지 않고 읽기만 한다 — 이 방에서 이 분이 지금 한 줄을 보내면 저장되는가. 방 가계부가 아직 없는 새 방이거나, 연결된 그 가계부에 아직 들어가지 않은 분이고 나간 이력이 없을 때만 참이다.
// 이용약관 3절이 ‘방 가계부를 준비하거나 참여하지 않는다’ 고 적은 말(‘가계부 만들기’)의 답이 쓴다(skill-handler.js). 해제·삭제된 방, 준비 중인 방, 읽지 못한 때는 거짓이다(예전 답).
// 이 분의 앞선 참여가 결과를 모르는 채 60초가 지나지 않았으면(같은 요청을 다시 보내지 않는 동안 — KAKAO_GROUP_PHASE_RETRY_MS) 지금 한 줄을 보내도 저장되지 않으므로 이때도 거짓이다. 승인 대기(role)는 그 표식을 쓰지 않고 구성원이 되므로 보지 않는다.
async function kakaoRoomOpenToV229187(env, groupKey = "", userId = "", householdId = "", role = "") {
  if (!groupKey || !userId) return false;
  try {
    const snapshot = await readKakaoGroupFirstSnapshot(env, groupKey, userId, role ? "" : householdId), phase = kakaoRoomPhaseOf(snapshot);
    if (!householdId) return phase === "never";
    if (Date.now() - Date.parse(String(snapshot.attempt?.at || "")) < KAKAO_GROUP_PHASE_RETRY_MS) return false;
    return phase === "linked" && String(snapshot.link.household_id || "") === String(householdId) && !snapshot.departures.households[await sha256Hex(String(householdId))];
  } catch (_) {
    return false;
  }
}

// V22.9.79 감사 B-10: 이 사람이 이 가계부에서 나간 이력이 있으면 방에서 기록해도 자동으로 다시 참여하지 않는다(tryKakaoGroupFirstRecord).
// 참여 전·승인 대기인 사람에게 보내는 조회 답이 그 사실을 따르도록 한 번 읽는다. 읽지 못하면 이력 없음으로 본다(예전 안내).
async function kakaoRoomDepartedFromHousehold(env, groupKey = "", userId = "", householdId = "") {
  if (!groupKey || !userId || !householdId) return false;
  try {
    const snapshot = await readKakaoGroupFirstSnapshot(env, groupKey, userId);
    return !!snapshot.departures.households[await sha256Hex(String(householdId))];
  } catch (_) {
    return false;
  }
}

function kakaoGroupPreparationUnknown(cause) {
  const err = new Error("kakao_group_preparation_result_unknown", { cause });
  err.uncertain_write = true;
  return err;
}

function strictKakaoGroupMembershipRows(rows, full = false) {
  if (!Array.isArray(rows) || rows.some(row => !row || !["owner", "admin", "member", "viewer", "pending", "blocked"].includes(row.role) || full && !String(row.user_id || ""))) throw settingsDataError("kakao_group_membership", "invalid_rows");
  return rows;
}

async function insertKakaoGroupFirstSetting(env, key, item, options = {}) {
  let rows;
  try {
    rows = await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
      method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ key, value: JSON.stringify(item) }),
    });
    if (!Array.isArray(rows)) throw kakaoGroupPreparationUnknown();
    if (rows[0]?.key === key && rows[0]?.value) { options.onInserted?.(); return rows[0].value; }
  } catch (err) {
    if (isDefiniteStorageFailure(err)) throw err;
    // Reservation and sent rows are immutable INSERTs. A lost response can only be
    // recovered from that exact key; a missing reread is never permission for another POST.
    try { const recovered = await getSettingValueStrict(env, key); if (recovered && !options.requireInserted) return recovered; }
    catch (_) {}
    throw kakaoGroupPreparationUnknown(err);
  }
  const existing = await getSettingValueStrict(env, key);
  if (!existing || options.requireInserted) throw kakaoGroupPreparationUnknown();
  return existing;
}

async function withKakaoGroupLifecycleLease(env, groupKeys, task, options = {}) {
  const keys = [...new Set((Array.isArray(groupKeys) ? groupKeys : [groupKeys]).map(String).filter(Boolean))].sort();
  const guards = [];
  const run = async index => index === keys.length
    ? task({ roomLeaseHeld: true, assertFresh: () => guards.forEach(guard => guard()) })
    : withSettingsRmwLease(env, `kakao-group-lifecycle:v22931:${await sha256Hex(keys[index])}`, async ({ assertFresh }) => { guards.push(assertFresh); return run(index + 1); }, options);
  return run(0);
}

async function markKakaoGroupRetired(env, groupKey, assertFresh = () => {}) {
  const keys = await kakaoGroupFirstKeys(groupKey);
  assertFresh();
  await insertKakaoGroupFirstSetting(env, keys.retired, { version: 1, group_hash: keys.hash });
}

async function markKakaoGroupDeparture(env, userId, householdId, assertFresh = () => {}) {
  const key = `kakao_group_departed_v22931:${await sha256Hex(String(userId))}`;
  const departures = parseKakaoGroupDepartures(await getSettingValueStrict(env, key));
  departures.households[await sha256Hex(String(householdId))] = true;
  assertFresh();
  // The user lifecycle lease serializes the set. Only digests survive household purge.
  await saveSettingValue(env, key, JSON.stringify(departures));
}

async function preserveKakaoGroupDeparturesForMerge(env, primaryId, secondaryId, assertFresh = () => {}) {
  const primaryKey = `kakao_group_departed_v22931:${await sha256Hex(String(primaryId))}`;
  const secondaryKey = `kakao_group_departed_v22931:${await sha256Hex(String(secondaryId))}`;
  const rows = await supabase(env, `/rest/v1/accountbook_settings?key=in.(${encodeURIComponent(primaryKey)},${encodeURIComponent(secondaryKey)})&select=key,value`, { method: "GET" });
  const wanted = [primaryKey, secondaryKey];
  if (!Array.isArray(rows) || rows.some(row => !row || !wanted.includes(row.key) || typeof row.value !== "string" || !row.value.trim()) || new Set(rows.map(row => row.key)).size !== rows.length) throw settingsDataError("kakao_group_departed", "invalid_rows");
  const primary = parseKakaoGroupDepartures(rows.find(row => row.key === primaryKey)?.value);
  const secondary = parseKakaoGroupDepartures(rows.find(row => row.key === secondaryKey)?.value);
  if (Object.keys(secondary.households).every(hash => primary.households[hash] === true)) return;
  assertFresh();
  // Both user lifecycle leases are held by the supported merge handler. Preserve
  // the union before its possibly unknown RPC; never erase the secondary source.
  await saveSettingValue(env, primaryKey, JSON.stringify({ version: 1, households: { ...primary.households, ...secondary.households } }));
}

// V22.9.63 감사(단톡방 3): 응답을 잃은 단계(create_sent·owner_sent·link_sent)에서 대상 행이 끝내 보이지 않으면 방이 영영 "결과
// 미확정"에 머물렀고 소유자가 초대코드로 손수 연결해야 풀렸다. 고정 ID 와 on_conflict 무시 쓰기라 같은 요청을 다시 보내도 중복이
// 생기지 않으므로, 예약 뒤 60초가 지난 표식은 같은 단계를 한 번 더 보낸다. 60초 안에는 예전처럼 재조회만 한다(아직 날아가는 중일 수
// 있는 첫 요청과 겹치지 않게). 단계를 되돌리거나 새 UUID·보상 삭제를 하지는 않는다(V22.9.37 H6).
const KAKAO_GROUP_PHASE_RETRY_MS = 60 * 1000;
function kakaoGroupPhaseRetryable(marker = null, phase = "") {
  if (!marker || marker.phase !== phase) return false;
  const reservedAt = Date.parse(String(marker.created_at || ""));
  return Number.isFinite(reservedAt) && Date.now() - reservedAt >= KAKAO_GROUP_PHASE_RETRY_MS;
}

async function tryKakaoGroupFirstRecord(env, context = {}) {
  const { user, groupKey, parsedList } = context;
  // V22.9.115: joinOnly — 기록 없이 들이기만 한다(단톡방에서 봇을 부르기만 해도 자동 구성원, 가계부 없는 방은 첫 호출자가 소유자). 저장 대신
  // 결과 객체 { ok, skipped, reason, role, household, joinedNow, roomCreatedNow, firstNotice } 를 돌려주고, 거절·실패도 글 대신 객체로 알린다.
  // 잠금·표식·고정 ID·단계 복구는 기록 경로와 같아서, 기록과 호출이 겹쳐도 소유자는 한 명이고 같은 요청을 다시 보내도 중복이 생기지 않는다.
  const joinOnly = !!context.joinOnly;
  // V22.9.115: joinOnly 는 들인 뒤 같은 요청이 그 가계부 명령(별도 구매 확인·예산 설정 등)으로 이어져 같은 가계부 잠금을 다시 잡으므로, 잠금 해제를 답 뒤로 미루지 않고 그 자리에서 푼다(미루면 같은 요청 안에서 자기 잠금을 기다리는 교착 → 4초 지연 답 + 잠금 누수). 기록 경로는 K-1 대로 답 뒤 해제.
  const leaseOptions = joinOnly ? {} : { releaseMode: "defer" };
  // V22.9.132 G-1: 넷째 값(quickReplies)은 기록 답에만 붙는 단추다 — joinOnly 의 결과 객체는 예전 모양 그대로다.
  const rejected = (reason, text, extra = {}, quickReplies = null) => joinOnly ? { ok: false, skipped: true, reason, role: "", household: null, joinedNow: false, roomCreatedNow: false, firstNotice: "", text, ...extra } : kakaoText(text, quickReplies);
  let recordSaved = false;
  let termsFirstUse = false; // V22.9.118: 이 요청이 처음 이 방 가계부에 들어갔(준비했)는지(약관 안내 표시·빠짐 이벤트)
  try {
    const observed = context.observed || await readKakaoGroupFirstSnapshot(env, groupKey, user.id);
    const userIds = [...new Set([String(user.id), ...(!observed.done && observed.marker ? [observed.marker.owner_id] : [])])].sort();
    return await withKakaoUserLifecycleLease(env, userIds, async ({ assertFresh: userFresh }) => {
      userFresh();
      env.__AB_REQUEST_USER_ROWS?.delete(String(user.id));
      // V22.9.44: 계정 통합 확인(DB 읽기 2번)은 방 잠금 획득·재조회와 겹쳐 돌리고, 첫 쓰기 전에 결과를 본다. 이 경로의 순차 왕복이
      // 카카오 5초 제한을 넘겼다(2026-10-13 운영, 최대 5.69초). 잠금 순서와 쓰기 순서는 그대로다.
      const userRead = env.__AB_KAKAO_REQUEST?.createdUsers.has(String(user.id)) ? Promise.resolve(user) : fetchUserById(env, user.id);
      userRead.catch(() => {});
      return withKakaoGroupLifecycleLease(env, groupKey, async ({ assertFresh: roomFresh }) => {
        const roomGuard = () => { userFresh(); roomFresh(); };
        let snapshot = await readKakaoGroupFirstSnapshot(env, groupKey, user.id);
        await userRead;
        if (!(await kakaoClaimUserUnmerged(env, user.id, { userRow: user, redirectValue: snapshot.redirectValue, redirectUnderLease: true }))) throw new Error("kakao_group_identity_scope_changed");
        let marker = snapshot.done || snapshot.marker;
        let firstNotice = "";
        let roomCreatedNow = false; // V22.9.79 감사 N-4: 이 요청이 방 가계부를 막 준비했다 — 구성원은 첫 입력자 한 명뿐이다
        let reservedNow = false, createdHouseholdNow = false, verifiedOwnerRows = null;
        if (!snapshot.link && (snapshot.retired || snapshot.done || marker?.phase === "complete")) {
          // V22.9.132 G-1(사용자 2026-11-20 — 가계부를 지운 방에 봇을 다시 초대해 첫 기록을 보냈더니 방법 없이 ‘연결해 달라’ 는 말만 왔다): 다시 만들지 않는
          // 규칙은 그대로다(주인이 일부러 지우거나 연결을 끊은 방에서 다른 사람의 한마디로 새 가계부가 생기지 않게 — 봇을 다시 초대해도 카카오가 주는 방 값은
          // 같고, 다시 초대됐다는 것을 서버는 알 수 없다). 바뀐 것은 안내다: 왜 저장하지 않았는지와 이 방에서 다시 시작하는 두 길을 적고 단추를 단다.
          return rejected("retired", ["이 단톡방에서 쓰던 가계부가 삭제됐거나 연결이 해제돼 있어요. 그런 방에서는 기록을 보내도 가계부를 자동으로 다시 만들지 않아서, 방금 기록은 어디에도 저장하지 않았어요.", ...KAKAO_RETIRED_ROOM_RESTART_LINES_V229132].join("\n"), {}, KAKAO_RETIRED_ROOM_RESTART_REPLIES_V229132);
        }
        if (!snapshot.link && !marker) {
          // A namespace-derived UUID stays fixed even if the reservation response is lost.
          // The UUID identifies a ledger; all access still requires verified membership.
          const candidate_id = await kakaoGroupCandidateId(groupKey);
          roomGuard();
          marker = parseKakaoGroupFirstMarker(await insertKakaoGroupFirstSetting(env, snapshot.keys.marker, {
            version: 1, group_key: groupKey, candidate_id, owner_id: String(user.id), phase: "reserved", created_at: new Date().toISOString(),
          }, { onInserted: () => { reservedNow = true; } }), groupKey);
        }
        const preparing = !snapshot.link && !!marker && !snapshot.done;
        if (preparing && !userIds.includes(marker.owner_id)) throw new Error("kakao_group_preparation_scope_changed");
        if (!snapshot.done && marker && marker.phase !== "complete" && marker.owner_id !== String(user.id)) {
          if (!userIds.includes(marker.owner_id)) throw new Error("kakao_group_preparation_scope_changed");
          roomGuard();
          env.__AB_REQUEST_USER_ROWS?.delete(marker.owner_id);
          if (!(await kakaoClaimUserUnmerged(env, marker.owner_id))) throw new Error("kakao_group_identity_scope_changed");
        }
        const householdId = snapshot.link?.household_id || marker?.candidate_id;
        if (!householdId) throw new Error("kakao_group_household_missing");
        // The link can change between S1 and this locked reread. Never carry a
        // previous household's writer lease, settings or members into the new one.
        const reuseSnapshot = context.snapshotHouseholdId === householdId;
        const saveContext = { ...context };
        if (!reuseSnapshot) {
          delete saveContext.messageLeasePromise; delete saveContext.inputSettings;
          delete saveContext.members; delete saveContext.householdLabel;
        }
        // Same order in create/bind/unbind/purge/leave: users -> rooms -> households.
        return await withSettingsRmwLease(env, `household-settings-rmw:${householdId}`, async ({ assertFresh: householdFresh }) => {
          const assertFresh = () => { roomGuard(); householdFresh(); };
          const roleRowsPath = `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=eq.${encodeURIComponent(user.id)}&select=role`;
          // V22.9.44: 준비 중이 아니면 가계부와 내 역할을 한 번에 읽는다. 이 잠금 안에서는 다른 요청이 역할을 바꾸지 못한다.
          // 준비 중이면 아래에서 가계부·소유자 행을 만든 뒤 역할을 다시 읽는다(예전과 같다).
          let [householdRead, initialRoleRows] = await Promise.all([
            reservedNow ? Promise.resolve(null) : reuseSnapshot && context.membership?.household ? Promise.resolve(context.membership.household) : getHouseholdById(env, householdId),
            preparing ? Promise.resolve(null) : supabase(env, roleRowsPath, { method: "GET" }),
          ]);
          let household = householdRead;
          const phase = async next => {
            marker = { ...marker, phase: next };
            assertFresh();
            await saveSettingValue(env, snapshot.keys.marker, JSON.stringify(marker));
          };
          // V22.9.37 감사 H6: 저장소가 분명히 거절(4xx)한 POST 는 아무것도 쓰지 않았다. 단계를 한 칸 되돌려 다음 메시지가 같은
          // 고정 ID 로 다시 시도하게 한다. 결과를 모르는 실패는 예전처럼 단계를 남기고 고정 대상만 재조회한다(새 UUID·보상 삭제 없음).
          const rollbackPhase = async previous => { try { await phase(previous); } catch (_) {} };
          const rollbackMemberAttempt = async key => {
            try { assertFresh(); await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(key)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }); } catch (_) {}
          };
          if (preparing) {
            if (!household) {
              if (marker.phase !== "reserved" && !kakaoGroupPhaseRetryable(marker, "create_sent")) throw kakaoGroupPreparationUnknown();
              await phase("create_sent");
              assertFresh();
              try {
                const created = await supabase(env, "/rest/v1/households", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ id: householdId, name: "이 방의 공동 가계부", invite_code: makeInviteCode() }) });
                household = Array.isArray(created) ? created[0] : null;
                if (household?.id !== householdId) throw kakaoGroupPreparationUnknown();
                createdHouseholdNow = true;
              } catch (err) {
                if (isDefiniteStorageFailure(err)) { if (!isUniqueConstraintError(err)) await rollbackPhase("reserved"); throw err; }
                assertFresh();
                try { household = await getHouseholdById(env, householdId); }
                catch (_) { throw kakaoGroupPreparationUnknown(err); }
                if (!household) throw kakaoGroupPreparationUnknown(err);
              }
            }
            let members = createdHouseholdNow ? [] : strictKakaoGroupMembershipRows(await fetchRawHouseholdMembers(env, householdId), true);
            let ownerRole = bestRoleFromRows(members.filter(row => String(row.user_id) === marker.owner_id));
            if (ownerRole && ownerRole !== "owner" || members.some(row => row.role === "owner" && String(row.user_id) !== marker.owner_id)) throw new Error("kakao_group_first_owner_conflict");
            if (!ownerRole) {
              if (marker.phase !== "create_sent" && !kakaoGroupPhaseRetryable(marker, "owner_sent")) throw kakaoGroupPreparationUnknown();
              await phase("owner_sent");
              assertFresh();
              let writeError;
              try { await supabase(env, "/rest/v1/household_members?on_conflict=household_id,user_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({ household_id: householdId, user_id: marker.owner_id, role: "owner" }) }); }
              catch (err) { writeError = err; }
              assertFresh();
              try { members = strictKakaoGroupMembershipRows(await fetchRawHouseholdMembers(env, householdId), true); }
              catch (readErr) { if (writeError && !isDefiniteStorageFailure(writeError)) throw kakaoGroupPreparationUnknown(writeError); if (writeError) await rollbackPhase("create_sent"); throw readErr; }
              ownerRole = bestRoleFromRows(members.filter(row => String(row.user_id) === marker.owner_id));
              if (ownerRole !== "owner") {
                if (writeError && isDefiniteStorageFailure(writeError)) { await rollbackPhase("create_sent"); throw writeError; }
                throw kakaoGroupPreparationUnknown(writeError);
              }
            }
            verifiedOwnerRows = members;
            if (marker.phase === "link_sent" && !kakaoGroupPhaseRetryable(marker, "link_sent")) throw kakaoGroupPreparationUnknown();
            await phase("link_sent");
            assertFresh();
            let linkedValue;
            try {
              linkedValue = await insertKakaoGroupFirstSetting(env, kakaoGroupLinkItemSettingsKey(groupKey), {
                group_key: groupKey, household_id: householdId, household_name: household.name, invite_code: household.invite_code,
                linked_by: marker.owner_id, linked_at: new Date().toISOString(),
              });
            } catch (err) {
              if (isDefiniteStorageFailure(err)) await rollbackPhase("owner_sent");
              throw err;
            }
            const link = normalizeKakaoGroupLinkItem(linkedValue, groupKey);
            if (link?.household_id !== householdId || link.linked_by !== marker.owner_id) throw new Error("kakao_group_first_link_conflict");
            snapshot.link = link;
          }
          if (!household) {
            assertFresh();
            await markKakaoGroupRetired(env, groupKey, assertFresh);
            return rejected("household_missing", ["이 단톡방에 연결돼 있던 가계부를 찾을 수 없어(삭제된 가계부) 방금 기록은 어디에도 저장하지 않았어요.", ...KAKAO_RETIRED_ROOM_RESTART_LINES_V229132].join("\n"), {}, KAKAO_RETIRED_ROOM_RESTART_REPLIES_V229132);
          }
          // Recover a confirmed link_sent write by its fixed ledger, never by repeating POST.
          if (!snapshot.retired && !snapshot.done && marker && snapshot.link.household_id === marker.candidate_id && marker.phase === "link_sent") {
            if (snapshot.link.linked_by !== marker.owner_id) throw new Error("kakao_group_first_link_conflict");
            const ownerRows = verifiedOwnerRows || strictKakaoGroupMembershipRows(await fetchRawHouseholdMembers(env, householdId), true);
            if (bestRoleFromRows(ownerRows.filter(row => String(row.user_id) === marker.owner_id)) !== "owner") throw new Error("kakao_group_first_owner_conflict");
            // These post-creation roles were read under the same household lease.
            // Reuse the current owner's verified rows instead of another round trip.
            if (marker.owner_id === String(user.id)) initialRoleRows = ownerRows.filter(row => String(row.user_id) === String(user.id));
            assertFresh();
            snapshot.done = parseKakaoGroupFirstMarker(await insertKakaoGroupFirstSetting(env, snapshot.keys.done, { ...marker, phase: "complete" }), groupKey, true);
            // V22.9.181: 실제로 한 번 쓰는 일이라 비용을 1 로 적는다(기본 3 이면 한도에 가까운 새 방에서 표식 지우기까지 건너뛰어졌다).
            await deferKakaoAfterReply(env, () => phase("complete"), { cost: 1 });
            if (marker.owner_id === String(user.id)) roomCreatedNow = true;
            // V22.9.115: 기록이든 호출이든 이 방에서 봇을 처음 부른 사람이 소유자다. 소유자는 웹 ‘참여자·초대’에서 다른 참여자에게 양도할 수 있다.
            // V22.9.163 ①: 이 답은 방 사람 모두가 읽는다(봇은 먼저 말하지 않는다). ‘첫 호출자인 내가’(읽는 사람마다 ‘내가’ 가 달라 보였다) 를 ‘방금 부른 분이’ 로 쓴다(이 답은 부른 사람이
            // 소유자일 때만 나간다 — Codex 처음 검토 P2-2: ‘처음 부른 분’ 은 가계부를 준비하지 않는 말로 먼저 부른 사람이 있으면 틀린다).
            // V22.9.187(첫 10분 설계서 3-7): 다섯 줄이던 준비 안내를 한 줄로 줄였다. 함께 기록하는 법(👥)은 저장 줄 아래에 붙고(transaction-save.js), 소유자 양도는 웹 ‘참여자·초대’ 에,
            // 내 이름 정하기는 둘째 분의 참여 답과 함께쓰기 화면에, 참여자 권한은 함께쓰기 화면에 있다.
            if (marker.owner_id === String(user.id)) firstNotice = `${KAKAO_ROOM_MADE_LINE_V229187}\n\n`;
          }
          // V22.9.44: 준비 중이 아니었으면 잠금 첫머리에서 가계부와 함께 읽은 역할을 쓰고, 준비 중이었으면 소유자 행을 만든 뒤 다시 읽는다.
          let roleRows = initialRoleRows || await supabase(env, roleRowsPath, { method: "GET" });
          strictKakaoGroupMembershipRows(roleRows);
          let role = bestRoleFromRows(roleRows);
          // V22.9.43: 승인 단계를 없앴다. 가계부에 연결된 방이면(첫 기록으로 준비한 방이든 초대코드로 직접 연결한 방이든)
          // 그 방에서 거래를 보낸 사람은 그 자리에서 구성원이 되고, 승인 대기(pending)도 같은 방에서 기록하면 구성원이 된다.
          // 조회 전용·이용 제한은 소유자가 정한 권한이라 그대로 둔다. 이 가계부에서 나갔거나 내보내진 사람은 자동으로 다시 넣지 않는다.
          // 구성원이 기록을 고치고 지울 수 있는지는 소유자가 정한 구성원 권한(기록만/기록·수정)이 정한다.
          const departed = !!snapshot.departures.households[await sha256Hex(householdId)];
          let joinedNow = false;
          if (!role && departed) return rejected("departed", "이 가계부에서 나간 이력이 있어 자동으로 다시 참여하지 않았어요. 이 요청의 기록은 어디에도 저장하지 않았어요. 다시 참여하려면 개인 대화에서 초대코드를 사용해 주세요.");
          if (!role) {
            // 결과를 모르는 참여 POST 는 60초 안에는 다시 보내지 않는다. 표식은 방·사용자·가계부마다 하나라 방을 다른 가계부로 다시 연결해도 막히지 않는다.
            // V22.9.31 표식(방·사용자마다 하나)이 같은 가계부를 가리키면 결과를 모르는 오래된 이전 시도로 본다(V22.9.122 KR-1).
            const memberAttemptKey = await kakaoGroupMemberAttemptKeyV229187(snapshot.keys.hash, user.id, householdId);
            // V22.9.122 KR-1(출시 전 점검 2026-11-14): 참여 POST 나 표식 INSERT 의 응답을 한 번 잃으면 표식만 남고 역할은 없어 그 사람은 영영
            // ‘결과 미확정’이었다(requireInserted). 소유자 단계(V22.9.63)처럼, 같은 사람·가계부의 이전 표식(V22.9.31 표식 포함, at 없으면 오래된 것)이 60초
            // 넘게 지났고 이 잠금 안에서 역할도 나간 이력도 없으면 같은 고정 POST(on_conflict 무시)를 한 번 더 보낸다. 60초 안에는 예전처럼 미확정으로 답한다.
            const legacyAttempt = Object.keys(snapshot.member).length && snapshot.member.household_id === householdId;
            assertFresh();
            let attemptInsertedNow = false;
            const attempt = parseStrictSettingsObject(await insertKakaoGroupFirstSetting(env, memberAttemptKey, { version: 1, user_id: String(user.id), household_id: householdId, phase: "member_sent", at: new Date().toISOString() }, { onInserted: () => { attemptInsertedNow = true; } }), "kakao_group_member_attempt");
            if (attempt.household_id !== householdId || attempt.user_id !== String(user.id)) throw new Error("kakao_group_member_attempt_conflict");
            const previousAttempt = attemptInsertedNow ? (legacyAttempt ? {} : null) : attempt;
            const previousAt = Date.parse(String(previousAttempt?.at || ""));
            if (previousAttempt && Number.isFinite(previousAt) && Date.now() - previousAt < KAKAO_GROUP_PHASE_RETRY_MS) throw kakaoGroupPreparationUnknown();
            assertFresh();
            let writeError;
            try { await supabase(env, "/rest/v1/household_members?on_conflict=household_id,user_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({ household_id: householdId, user_id: user.id, role: "member" }) }); }
            catch (err) { writeError = err; }
            assertFresh();
            try { roleRows = await supabase(env, roleRowsPath, { method: "GET" }); }
            catch (readErr) { if (writeError && !isDefiniteStorageFailure(writeError)) throw kakaoGroupPreparationUnknown(writeError); if (writeError) await rollbackMemberAttempt(memberAttemptKey); throw readErr; }
            strictKakaoGroupMembershipRows(roleRows);
            role = bestRoleFromRows(roleRows);
            if (!role) {
              if (writeError && isDefiniteStorageFailure(writeError)) { await rollbackMemberAttempt(memberAttemptKey); throw writeError; }
              throw kakaoGroupPreparationUnknown(writeError);
            }
            joinedNow = true;
          } else if (role === "pending" && !departed) {
            // 승인 대기 행만 고치는 조건부 PATCH 라 다시 보내도 이미 바뀐 행(조회 전용·이용 제한 등)은 건드리지 않는다.
            assertFresh();
            let writeError;
            try { await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&user_id=eq.${encodeURIComponent(user.id)}&role=eq.pending`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ role: "member" }) }); }
            catch (err) { writeError = err; }
            assertFresh();
            roleRows = await supabase(env, roleRowsPath, { method: "GET" });
            strictKakaoGroupMembershipRows(roleRows);
            role = bestRoleFromRows(roleRows);
            if (role === "pending") throw writeError || new Error("kakao_group_pending_promotion_not_applied");
            joinedNow = role === "member";
          }
          if (!role) throw new Error("kakao_group_member_missing");
          if (!["owner", "admin", "member"].includes(role)) return rejected("role_blocked", roleBlockedMessage(role, household.name), { role });
          // V22.9.118 P-3: 처음 이 방 가계부에 들어가는(첫 호출자로 준비한) 답에 약관 안내 한 줄 + 단추를 단다(skill-handler → kakaoTermsNoticeResponseV229118).
          // 저장소 호출 없음. 독립 검토 P3: 표시는 성공이 정해진 뒤에만 켠다 — 참여만 하는 길(joinOnly)은 결과를 돌려주기 직전, 기록 길은 기록이 저장된 뒤(onSaved).
          // 답 뒤에 들인 경우(설명서·빈 멘션)는 답이 이미 나갔으므로 아무것도 바꾸지 않는다.
          termsFirstUse = !!firstNotice || joinedNow;
          const markTermsNotice = () => { if (termsFirstUse && env.__AB_KAKAO_REQUEST) env.__AB_KAKAO_REQUEST.termsNoticeV229118 = true; };
          // V22.9.163 ③: 참여 답의 사람 수는 참여 뒤 명단으로 센다 — 명단 고치기(저장 답의 지출자 이름에도 쓴다)를 참여 안내보다 먼저 한다(메모리 안의 일, 저장소 호출 없음).
          if (Array.isArray(saveContext.members) && (joinedNow || roomCreatedNow)) saveContext.members = kakaoMembersWithV229187(saveContext.members, user, role, saveContext.inputSettings?.aliases, context.nickname);
          // V22.9.163 ③: 참여한 사람의 이름이 기본 이름이면(쓸 수 있는 별명 없음) 이름 정하는 법을 한 줄 적는다. 별명은 이미 읽은 입력 설정에서만 본다. Codex 처음
          // 검토 P2-5: 입력 설정을 읽지 않은 길(묻기만 하고 참여하는 길 joinOnly — 그 답은 예전 그대로다, 링크가 바뀌어 앞서 읽은 설정을 버린 기록 길)은 별명이
          // 있는지 모르므로 이름 줄을 붙이지 않는다(예전에는 그 가계부 별명 ‘지훈’ 이 있는 사람에게도 ‘내 이름 민지’ 안내가 붙었다).
          const nameHintV229163 = joinedNow && !!saveContext.inputSettings && kakaoRoomDefaultNameV229163(saveContext.inputSettings.aliases?.[user.id], user.nickname || context.nickname || "");
          if (firstNotice || joinedNow) {
            assertFresh();
            // V22.9.44: 참여 안내에 쓸 구성원 권한 조회와 첫 사용 표시 저장을 함께 돌린다.
            const [policy] = await Promise.all([
              joinedNow ? fetchHouseholdMemberPolicy(env, householdId).catch(() => "") : Promise.resolve(""),
              deferKakaoAfterReply(env, () => markKakaoChatFirstHistory(env, user.id), { cost: 1 }),
            ]);
            if (joinedNow) {
              const automaticRoom = !snapshot.retired && snapshot.done?.candidate_id === householdId && snapshot.link.household_id === snapshot.done.candidate_id;
              // V22.9.163 ③: 첫 줄 끝에 참여 뒤 함께 쓰는 사람 수를 붙인다(‘이제 N명이 함께 써요.’ — 명단을 모르면 예전 둘째 줄 그대로). 기본 이름이면 이름 줄을 더한다.
              // V22.9.187(설계서 3-7): 권한 줄은 ‘기록만’ 일 때만 적는다(그 밖에는 적은 기록을 고치고 지울 수 있다는 것을 바로 아래 👉 줄이 보여 준다).
              const together = kakaoRoomTogetherCountV229163(saveContext.members);
              const head = automaticRoom ? "이 방의 공동 가계부에 참여했어요." : `이 방에 연결된 ‘${household.name}’ 가계부에 참여했어요.`;
              firstNotice = `${head}${together ? ` 이제 ${together}명이 함께 써요.` : "\n같은 방의 참여자들이 함께 기록을 사용해요."}\n${nameHintV229163 ? `${KAKAO_ROOM_NAME_HINT_V229163}\n` : ""}${policy === MEMBER_POLICY_RECORD_ONLY ? `${memberPolicyJoinLine(policy)}\n` : ""}\n`;
            }
          }
          if (joinOnly) {
            markTermsNotice();
            return { ok: true, skipped: false, reason: roomCreatedNow ? "created" : joinedNow ? "joined" : "already_member", role, household: { ...household, role, from_group_link: true, bot_group_key: groupKey }, joinedNow, roomCreatedNow, firstNotice };
          }
          // V22.9.187(설계서 3-7): 준비·참여 한 줄은 저장 줄 앞이 아니라 답 맨 앞 말풍선이 된다 — 그 줄에 약관 한 줄과 단추가 붙는다(skill-handler.js prependKakaoRoomJoinNoticeV229115 →
          // response-builders.js kakaoTermsNoticeResponseV229118). 저장된 뒤에만 켠다(저장하지 못한 답에는 예전처럼 이 줄이 없다). 저장하지 않고 되묻는 답은 예전처럼 글 안에 적으므로
          // roomNoticeV229187 로 함께 넘긴다. 요청 상태가 없는 실행이면 예전처럼 저장 줄 앞에 둔다. roomFirstV229187 = 이 방의 첫 기록(created)인지 막 참여한 분의 첫 기록(joined)인지.
          const requestState = env.__AB_KAKAO_REQUEST || null;
          const noticeAhead = !!requestState && !!firstNotice;
          const saved = await saveKakaoParsedTransactionsReply(env, {
            ...saveContext, household: { ...household, role, from_group_link: true, bot_group_key: groupKey },
            firstNotice: `${context.editSessionNotice || ""}${noticeAhead ? "" : firstNotice}`, roomNoticeV229187: noticeAhead ? firstNotice : "",
            roomFirstV229187: roomCreatedNow ? "created" : joinedNow ? "joined" : "", soleMember: roomCreatedNow, assertFresh,
            onSaved: async () => { recordSaved = true; markTermsNotice(); if (noticeAhead) requestState.roomJoinNotice = firstNotice.trim(); },
          });
          // 방에 들어간(준비한) 뒤 기록 저장이 안 되면 이 답에도 안내가 없고, 다음 답은 첫 사용이 아니다 — 운영 이벤트 한 건만 남긴다.
          if (termsFirstUse && !recordSaved) noteKakaoTermsNoticeDroppedV229118(env, "not_saved");
          return saved;
        }, leaseOptions);
      }, leaseOptions);
    }, leaseOptions);
  } catch (err) {
    rememberOpsEvent({ kind: joinOnly ? "kakao_room_join_failed" : "kakao_group_first_record_failed", severity: joinOnly ? "warn" : "error", path: "/skill", method: "POST", detail: safeError(err) });
    if (joinOnly) return { ok: false, skipped: false, reason: "failed", role: "", household: null, joinedNow: false, roomCreatedNow: false, firstNotice: "", error: safeError(err) };
    if (termsFirstUse && !recordSaved) noteKakaoTermsNoticeDroppedV229118(env, "not_saved");
    if (recordSaved) return kakaoText("공동 가계부에 기록 저장은 완료되었지만 결과 안내가 지연됐어요. ‘오늘기록’에서 확인해 주세요.");
    if (/kakao_group_identity_scope_changed/.test(safeError(err))) return kakaoText("계정 통합으로 사용자 정보가 바뀌어 이 요청의 기록은 어디에도 저장하지 않았어요. 봇을 다시 호출해 주세요.");
    if (isUncertainStorageWrite(err)) return kakaoText("공동 가계부 준비 결과를 아직 확정하지 못했어요. 이 요청의 거래 기록은 아직 보내지 않았어요. 같은 준비 요청을 반복하지 않고 고정된 가계부의 결과를 확인합니다. 잠시 후 ‘시작’으로 연결 상태를 확인해 주세요.");
    return kakaoText(/settings_rmw_busy|scope_changed/.test(safeError(err))
      ? "이 방의 공동 가계부를 준비하거나 변경하는 요청이 처리 중이에요. 이 요청의 기록은 아직 저장하지 않았어요. 잠시 후 다시 보내 주세요."
      : "이 방의 공동 가계부를 확인하지 못했어요. 이 요청의 기록은 어디에도 저장하지 않았어요. 잠시 후 연결 상태를 확인해 주세요.");
  }
}

// 참여 전에 읽은 명단에 막 참여한(방을 준비한) 분을 더한다(메모리 안의 일). 저장 답의 지출자 이름과 참여 안내의 사람 수가 쓴다. V22.9.187 부터 숫자만 보낸 말로 참여한 첫 기록(skill-handler.js 의 일반 길)도 쓴다 —
// 두 사람이 쓰는 방인데 그 답에만 이름이 빠졌었다. V22.9.152: 기본 이름 꼴로 저장된 예전 별명은 없는 것으로 본다(fetchHouseholdMembers 와 같다).
function kakaoMembersWithV229187(members, user, role, aliases = null, nickname = "") {
  const prior = members.find(row => String(row.user_id) === String(user.id));
  if (prior) return members.map(row => row === prior ? { ...row, role } : row);
  const alias = usableMemberAliasV229152(aliases?.[user.id]);
  return [...members, { user_id: user.id, role, nickname: alias || user.nickname || nickname || "카카오사용자", base_nickname: user.nickname || "", display_alias: alias, kakao_user_key: user.kakao_user_key || "", created_at: new Date().toISOString() }];
}

// V22.9.115(사용자 결정 2026-11-09 "자동 구성원으로 들이고 첫 호출자를 소유자로 보고 소유자는 양도 가능하도록"): 단톡방에서 봇을 부르기만 해도(설명서·웹가계부·
// 시작·도움말·조회·명령·빈 멘션) 이 방 가계부의 구성원으로 들이고, 가계부가 없는 방(never/preparing)이면 첫 호출자를 소유자로 공동 가계부를 준비한다. 기록 경로
// (tryKakaoGroupFirstRecord)와 같은 잠금·표식·고정 ID 를 쓰므로(joinOnly) 기록과 호출이 겹쳐도 소유자는 한 명이고 같은 요청을 다시 보내도 중복이 없다. 부르는 쪽이
// 이미 아는 역할(role)을 주면 구성원(소유자·관리자·구성원·조회 전용·이용 제한)은 읽기 없이 건너뛴다. 해제·삭제된 방(retired)·나간 이력·조회 전용·이용 제한은
// 들이지 않는다(결과 객체로 알림). Secret 으로 확인된 요청 + 명시된 botGroupKey 인지는 부르는 쪽(skill-handler.js roomJoinEligible)이 본다.
async function joinKakaoRoomOnCallV229115(env, context = {}) {
  const { user, groupKey } = context;
  const skipped = (reason, extra = {}) => ({ ok: false, skipped: true, reason, role: "", household: null, joinedNow: false, roomCreatedNow: false, firstNotice: "", ...extra });
  if (!user?.id || !groupKey) return skipped("no_identity");
  try {
    let role = context.role === undefined || context.role === null ? null : String(context.role || "").toLowerCase();
    if (role && role !== "pending") return skipped("already_member", { ok: true, role });
    const snapshot = context.observed || await readKakaoGroupFirstSnapshot(env, groupKey, user.id);
    const phase = kakaoRoomPhaseOf(snapshot);
    if (phase === "retired") return skipped("retired");
    if (phase === "linked" && role === null) {
      role = String(await getHouseholdMemberRole(env, user.id, snapshot.link.household_id) || "").toLowerCase();
      // V22.9.129: 이미 구성원이면 그 방 가계부 번호를 함께 알려 준다(웹가계부 답 단추의 방 표식에 쓴다 — 읽기를 더하지 않는다).
      if (role && role !== "pending") return skipped("already_member", { ok: true, role, householdId: String(snapshot.link.household_id || "") });
    }
    return await tryKakaoGroupFirstRecord(env, { ...context, observed: snapshot, parsedList: [], joinOnly: true });
  } catch (err) {
    rememberOpsEvent({ kind: "kakao_room_join_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
    return { ok: false, skipped: false, reason: "failed", role: "", household: null, joinedNow: false, roomCreatedNow: false, firstNotice: "", error: safeError(err) };
  }
}

function kakaoGroupLinkItemSettingsKey(groupKey = "") {
  const key = String(groupKey || "").trim();
  const reversed = Array.from(key).reverse().join("");
  return `kakao_group_link_v2254:${stableShortHash(key)}:${stableShortHash(reversed)}`;
}

function normalizeKakaoGroupLinkItem(value = null, expectedGroupKey = "") {
  try {
    const item = typeof value === "string" ? JSON.parse(value || "{}") : safeObject(value);
    const groupKey = String(item.group_key || expectedGroupKey || "").trim();
    if (!groupKey || !item.household_id) return null;
    if (expectedGroupKey && groupKey !== String(expectedGroupKey)) return null;
    return {
      group_key: groupKey,
      household_id: String(item.household_id || ""),
      household_name: String(item.household_name || ""),
      invite_code: String(item.invite_code || ""),
      linked_by: String(item.linked_by || ""),
      linked_at: String(item.linked_at || ""),
    };
  } catch (err) {
    return null;
  }
}

// V22.9.164 Codex 재검토 W-R4: 느슨한 읽기(화면용)도 옛 통합 맵의 읽기 실패를 ‘정상 빈 값’ 과 가른다 — 읽지 못하면 빈 표에 readFailed(열거되지 않는 칸)를
// 단다. 예전에는 읽기 실패가 빈 표와 같아, 옛 맵에만 있는 방이 /my/groups·관리 목록에서 말없이 빠지고 ‘아직 연결된 단톡방이 없어요’ 가 떴다. 읽은 값이
// 깨졌거나(JSON 아님) 한 칸의 꼴이 틀린 것은 예전처럼 빈 표·그 칸 건너뜀이다. 요청은 예전과 같은 한 번이다(같은 주소 — 실패를 삼키는 곳만 여기로 옮김).
async function fetchLegacyKakaoGroupLinkMap(env, strict = false) {
  let value;
  if (strict) value = await getSettingValueStrict(env, kakaoGroupLinksSettingsKey());
  else {
    try { value = await getSettingValueStrict(env, kakaoGroupLinksSettingsKey()); }
    catch (_) { return Object.defineProperty(Object.create(null), "readFailed", { value: true }); }
  }
  try {
    if (!value) return {};
    const parsed = strict ? parseStrictSettingsObject(value, "kakao_group_links") : typeof value === "string" ? JSON.parse(value || "{}") : value;
    const out = Object.create(null);
    for (const [k, v] of Object.entries(safeObject(parsed))) {
      const groupKey = String(k || "").trim();
      const item = normalizeKakaoGroupLinkItem({ ...safeObject(v), group_key: groupKey }, groupKey);
      if (item) out[groupKey] = item;
      else if (strict) throw settingsDataError("kakao_group_links", "invalid_shape");
    }
    return out;
  } catch (err) {
    if (strict) throw err;
    return {};
  }
}

// V22.9.164 W1(AGY 검토 C B1-1): 방별 연결 줄은 방마다 한 줄이라 운영 PostgREST 가 한 번에 돌려주는 상한(max-rows 1000)을 넘을 수 있다. 예전 읽기
// (limit=5000 한 번)는 1,000줄에서 말없이 잘려, 1,000줄 밖의 방은 /my/groups·/start-guide 에서 ‘연결 없음’ 으로 보이고 계정 통합에서 옮겨지지 않았다.
// 호출처마다 필요한 줄만 읽는다 — 가계부 화면은 값에 그 가계부 번호가 든 줄(+ 옛 통합 맵에 그 가계부로 적힌 방의 줄, 아래
// fetchKakaoGroupLinkMapForHouseholdV229164), 계정 통합은 linked_by 가 든 줄, 관리 목록은 쪽마다 끝까지(key 순서 — Codex 처음 검토 W-R6 부터 요청 하나의
// DB 호출 몫을 보며 읽는 readAllKakaoGroupLinkItemsV229164).
// 값 조건은 느슨한 포함(*번호*)이고 읽은 뒤 칸 값으로 다시 거른다(가계부 이름에 같은 글자가 든 다른 방은 빠진다).
const KAKAO_GROUP_LINK_ITEM_PREFIX_V229164 = "kakao_group_link_v2254:";
const KAKAO_GROUP_LINK_SAFE_ID_V229164 = /^[A-Za-z0-9_-]{1,80}$/;

function kakaoGroupLinkItemsFromRowsV229164(rows = [], strict = false) {
  if (!Array.isArray(rows)) {
    if (strict) throw settingsDataError("kakao_group_links", "invalid_shape");
    return Object.create(null);
  }
  const out = Object.create(null);
  for (const row of rows) {
    if (!String(row?.key || "").startsWith(KAKAO_GROUP_LINK_ITEM_PREFIX_V229164)) continue;
    const item = normalizeKakaoGroupLinkItem(row?.value);
    if (item) out[item.group_key] = item;
  }
  return out;
}

// filter = 방별 줄 조건 뒤에 붙일 PostgREST 조건(비면 모든 방). 쪽마다 1,000줄씩 key 순서로 끝까지 읽는다(fetchPostgrestRows 기본 상한).
// Codex 처음 검토 W-R6: 관리 목록이 readAllKakaoGroupLinkItemsV229164 로 옮겨 maxRows 인자를 넘기는 곳이 없어져 인자를 뺐다(동작 같음).
async function fetchKakaoGroupLinkItemRows(env, options = {}) {
  const filter = options.filter ? `&${options.filter}` : "";
  const path = `/rest/v1/accountbook_settings?key=like.${encodeURIComponent(`${KAKAO_GROUP_LINK_ITEM_PREFIX_V229164}*`)}${filter}&select=key,value&order=key.asc`;
  // V22.9.34 감사 S2: 연결을 고쳐 쓰는 경로는 읽기 실패를 "연결 없음"으로 보지 않는다.
  let rows;
  try { rows = await fetchPostgrestRows(env, path); }
  catch (err) {
    if (options.strict) throw err;
    return Object.create(null);
  }
  return kakaoGroupLinkItemsFromRowsV229164(rows, !!options.strict);
}

function kakaoGroupLinksOfHouseholdV229164(map = {}, householdId = "") {
  const out = Object.create(null);
  for (const [groupKey, item] of Object.entries(safeObject(map))) {
    if (String(item?.household_id || "") === String(householdId)) out[groupKey] = item;
  }
  return out;
}

// V22.9.164 Codex 처음 검토 W-R4·W-R6: 방별 줄을 끝까지 읽지 못했으면(읽기 실패·요청 하나의 DB 호출 상한) 돌려주는 연결 표에 incomplete(열거되지 않는 칸)를
// 단다 — 화면이 ‘연결 없음’ 과 ‘다 읽지 못함’ 을 가른다. 표의 열거 칸(방 연결)은 그대로다.
function markKakaoGroupLinksIncompleteV229164(map) {
  Object.defineProperty(map, "incomplete", { value: true, enumerable: false, configurable: true });
  return map;
}
// 옛 맵에 이 가계부로 적힌 방의 줄 열쇠는 100개씩 나눠 읽는다(관리 화면 adminConsoleRoomLinkTallyV229156 과 같은 100개 — 주소 약 5,300자). 한 번에 넣으면
// 방 400곳에서 주소가 20,000자를 넘어 414 로 떨어졌다(Codex 처음 검토 W-R4).
const KAKAO_GROUP_LINK_KEY_CHUNK_V229164 = 100;

// 한 가계부의 방 연결(예전 fetchKakaoGroupLinkMap 을 그 가계부로 거른 것과 같은 결과). 방별 줄이 그 방의 기준이고 옛 통합 맵은 호환용 거울이라,
// 옛 맵에 이 가계부로 적힌 방은 값 조건과 상관없이 그 방의 줄도 함께 읽는다 — 다른 가계부로 다시 연결된 방(거울 쓰기가 실패한 경우)이 이 가계부에
// 남아 보이지 않게. DB 호출은 예전과 같은 2회(옛 맵 1 + 방별 줄 1 — 결과가 1,000줄을 넘거나 옛 맵의 이 가계부 방이 100곳을 넘을 때만 늘어난다)다.
// 값 조건은 직렬화된 원문(JSON.stringify — 아래 ‘방 연결 값을 쓰는 곳’)에서 번호를 찾는다. 이 값을 쓰는 곳은 모두 JSON.stringify 라(saveKakaoGroupLinkItem·
// insertKakaoGroupFirstSetting·옛 맵 saveSettingValue·households-lifecycle 의 옛 맵 쓰기) 번호의 ‘-’ 를 JSON 유니코드 이스케이프(역빗금 + u002d)로 적은
// 줄은 생기지 않는다(JSON.stringify 는 ‘-’ 를 그대로 쓴다 — Codex W-R5 = 틀림, 손으로 그렇게 고친 줄만 이 조건에 걸리지 않는다).
// V22.9.164 Codex 처음 검토 W-R4: 최신 방별 줄을 확인하지 못하면 옛 맵만으로 연결을 정하지 않는다 — 읽은 방별 줄로 이 가계부에 이어진 방만 돌려주고
// incomplete 를 단다(예전에는 읽기가 실패하면 옛 맵만 돌려줘, 다른 가계부로 다시 연결된 방까지 이 가계부에 보였다).
async function fetchKakaoGroupLinkMapForHouseholdV229164(env, householdId = "") {
  const hid = String(householdId || "").trim();
  if (!hid) return Object.create(null);
  if (!KAKAO_GROUP_LINK_SAFE_ID_V229164.test(hid)) {
    const all = await fetchKakaoGroupLinkMap(env);
    const out = kakaoGroupLinksOfHouseholdV229164(all, hid);
    return all.incomplete === true ? markKakaoGroupLinksIncompleteV229164(out) : out;
  }
  const legacy = await fetchLegacyKakaoGroupLinkMap(env);
  const legacyHere = kakaoGroupLinksOfHouseholdV229164(legacy, hid);
  const itemKeys = Object.keys(legacyHere).map((groupKey) => `"${kakaoGroupLinkItemSettingsKey(groupKey)}"`);
  const chunks = [];
  for (let start = 0; start < itemKeys.length; start += KAKAO_GROUP_LINK_KEY_CHUNK_V229164) chunks.push(itemKeys.slice(start, start + KAKAO_GROUP_LINK_KEY_CHUNK_V229164));
  const filters = [
    chunks.length ? `or=${encodeURIComponent(`(value.like.*${hid}*,key.in.(${chunks[0].join(",")}))`)}` : `value=like.${encodeURIComponent(`*${hid}*`)}`,
    ...chunks.slice(1).map((chunk) => `key=in.(${chunk.map((key) => encodeURIComponent(key)).join(",")})`),
  ];
  const items = Object.create(null);
  try {
    for (const filter of filters) Object.assign(items, await fetchKakaoGroupLinkItemRows(env, { filter, strict: true }));
  } catch (_) {
    return markKakaoGroupLinksIncompleteV229164(kakaoGroupLinksOfHouseholdV229164(items, hid));
  }
  // V22.9.164 Codex 재검토 W-R4: 옛 맵을 읽지 못했으면(readFailed) 확인한 방별 줄의 방은 보이되 incomplete 를 단다(옛 맵에만 있는 방이 빠졌을 수 있다).
  const out = kakaoGroupLinksOfHouseholdV229164({ ...legacyHere, ...items }, hid);
  return legacy.readFailed === true ? markKakaoGroupLinksIncompleteV229164(out) : out;
}

// V22.9.34 감사 S2: 계정 통합은 방 연결의 linked_by 만 옮긴다. 방마다 잠금 안에서 그 방 행을 다시 읽고,
// 옛 통합 맵은 엄격하게 읽어 같은 칸만 고친다.
// V22.9.91 독립 검토: options.hasRoom(n) 이 거짓이면 남은 방(잠금·읽기·쓰기·풀기 4회, 옛 맵 몫 4회를 남김)과 옛 맵은 고치지 않고
// 그 수를 돌려준다({ changed, pending, legacyPending }). 계정 잇기는 한 요청 안에서 부르고, 잠금을 잡고 못 풀면 90초 남는다.
async function reassignKakaoGroupLinkOwner(env, fromUserId = "", toUserId = "", options = {}) {
  const from = String(fromUserId || "");
  const to = String(toUserId || "");
  const hasRoom = typeof options.hasRoom === "function" ? options.hasRoom : () => true;
  if (!from || !to || from === to) return { changed: 0, pending: 0, legacyPending: false };
  let changed = 0;
  let pending = 0;
  // V22.9.164 W1: 옮길 방만 읽는다(값에 옮기는 사람 번호가 든 줄 — 아래에서 linked_by 로 다시 거른다). 예전에는 모든 방 줄을 한 번에 읽어 1,000줄 밖의 방을
  // 옮기지 않았다. 번호가 PostgREST 조건에 그대로 넣을 수 없는 꼴이면 모든 방 줄을 쪽마다 끝까지 읽는다.
  const items = await fetchKakaoGroupLinkItemRows(env, { strict: true, ...(KAKAO_GROUP_LINK_SAFE_ID_V229164.test(from) ? { filter: `value=like.${encodeURIComponent(`*${from}*`)}` } : {}) });
  for (const [groupKey, item] of Object.entries(items)) {
    if (String(item.linked_by || "") !== from) continue;
    if (pending || !hasRoom(8)) {
      pending += 1;
      continue;
    }
    await withKakaoGroupLifecycleLease(env, groupKey, async ({ assertFresh }) => {
      const value = await getSettingValueStrict(env, kakaoGroupLinkItemSettingsKey(groupKey));
      const current = normalizeKakaoGroupLinkItem(value, groupKey);
      if (!current || String(current.linked_by || "") !== from) return;
      assertFresh();
      await saveKakaoGroupLinkItem(env, groupKey, { ...current, linked_by: to });
      changed += 1;
    });
  }
  if (!hasRoom(4)) return { changed, pending, legacyPending: true };
  await withSettingsRmwLease(env, "settings-rmw:kakao_group_links", async ({ assertFresh }) => {
    const map = await fetchLegacyKakaoGroupLinkMap(env, true);
    let legacyChanged = false;
    for (const item of Object.values(map)) {
      if (String(item.linked_by || "") !== from) continue;
      item.linked_by = to;
      legacyChanged = true;
    }
    if (!legacyChanged) return;
    assertFresh();
    await saveSettingValue(env, kakaoGroupLinksSettingsKey(), JSON.stringify(map));
  });
  return { changed, pending, legacyPending: false };
}

// V22.9.164 Codex 처음 검토 W-R6: 모든 방(관리 목록 /kakao-group-links)은 쪽마다(1,000줄) key 순서로 읽되, 요청 하나의 DB 호출 상한에 닿기 전(한 번 남김)에
// 멈추거나 쪽 읽기가 실패하면 읽은 데까지 돌려주고 incomplete 를 단다. 예전에는 상한에 걸린 예외가 읽은 쪽까지 버려 관리 목록이 200 으로 ‘저장된 그룹방
// 연결이 아직 없습니다’ 를 보였다(방 50,000곳 — 48쪽). 끝까지 읽지 못했으면 옛 맵으로 빈 곳을 채우지 않는다(읽은 방별 줄만 — W-R4 와 같은 원칙).
// 끝까지 읽은 때의 결과·호출 수는 예전과 같다(맞는 방이 정확히 1,000곳이면 빈 쪽을 한 번 더 읽는 것도 예전과 같다 — W-R7, 관리 목록만). 다음 쪽을 여는 쪽 나눔은 다음 판.
async function readAllKakaoGroupLinkItemsV229164(env) {
  const path = `/rest/v1/accountbook_settings?key=like.${encodeURIComponent(`${KAKAO_GROUP_LINK_ITEM_PREFIX_V229164}*`)}&select=key,value&order=key.asc`;
  const rows = [];
  const pageSize = 1000;
  const partial = () => ({ items: kakaoGroupLinkItemsFromRowsV229164(rows), incomplete: true });
  for (let offset = 0; offset < 100000; offset += pageSize) {
    const budget = env?.__AB_DB_BUDGET;
    if (budget && Number(budget.used || 0) >= Number(budget.limit || 50) - Math.max(0, Number(budget.reserved || 0)) - 1) return partial();
    let page;
    try { page = await supabase(env, `${path}&limit=${pageSize}&offset=${offset}`, { method: "GET" }); }
    catch (_) { return partial(); }
    if (!Array.isArray(page)) return partial();
    rows.push(...page);
    if (page.length < pageSize) return { items: kakaoGroupLinkItemsFromRowsV229164(rows), incomplete: false };
  }
  return partial();
}

async function fetchKakaoGroupLinkMap(env) {
  const [legacy, read] = await Promise.all([
    fetchLegacyKakaoGroupLinkMap(env),
    readAllKakaoGroupLinkItemsV229164(env),
  ]);
  if (read.incomplete) return markKakaoGroupLinksIncompleteV229164(Object.assign(Object.create(null), read.items));
  // V22.9.164 Codex 재검토 W-R4: 방별 줄은 끝까지 읽었어도 옛 맵을 읽지 못했으면(readFailed) incomplete 를 단다(옛 맵에만 있는 방이 빠졌을 수 있다).
  const out = { ...legacy, ...read.items };
  return legacy.readFailed === true ? markKakaoGroupLinksIncompleteV229164(out) : out;
}

async function saveKakaoGroupLinkItem(env, groupKey = "", item = {}) {
  const key = String(groupKey || "").trim();
  if (!key || !item?.household_id) return null;
  const normalized = normalizeKakaoGroupLinkItem({ ...item, group_key: key }, key);
  if (!normalized) return null;
  await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: kakaoGroupLinkItemSettingsKey(key), value: JSON.stringify(normalized) }),
  });
  return normalized;
}

async function removeKakaoGroupLinksForHousehold(env, householdId = "") {
  if (!householdId) return 0;
  // V22.9.164 W1: 그 가계부의 방만 읽는다(모든 방을 한 번에 읽던 것은 1,000줄에서 잘렸다).
  const map = await fetchKakaoGroupLinkMapForHouseholdV229164(env, householdId);
  const targets = Object.entries(map).filter(([, item]) => String(item?.household_id || "") === String(householdId));
  for (const [groupKey] of targets) await removeKakaoGroupLink(env, groupKey, { expectedHouseholdId: String(householdId) });
  return targets.length;
}

async function removeKakaoGroupLink(env, groupKey = "", options = {}) {
  const key = String(groupKey || "").trim();
  if (!key) return;
  if (!options.roomLeaseHeld) return withKakaoGroupLifecycleLease(env, key, guard => removeKakaoGroupLink(env, key, { ...options, ...guard }));
  // A separate immutable row survives purge and late pending/link writes.
  const snapshot = await readKakaoGroupFirstSnapshot(env, key);
  // A missing-household read or purge cleanup may predate a successful manual rebind.
  if (options.expectedHouseholdId && snapshot.link?.household_id !== String(options.expectedHouseholdId)) return false;
  await markKakaoGroupRetired(env, key, options.assertFresh);
  options.assertFresh?.();
  // Per-group row is authoritative. Deleting one row cannot overwrite another room's link.
  await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(kakaoGroupLinkItemSettingsKey(key))}`, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  });
  // Keep the legacy map as a compatibility mirror for older admin pages/packages.
  return withSettingsRmwLease(env, "settings-rmw:kakao_group_links", async ({ assertFresh }) => {
    const map = await fetchLegacyKakaoGroupLinkMap(env, true);
    if (key in map) {
      delete map[key];
      options.assertFresh?.(); assertFresh();
      await saveSettingValue(env, kakaoGroupLinksSettingsKey(), JSON.stringify(map));
    }
  });
}

async function saveKakaoGroupLink(env, groupKey = "", household = {}, userId = "") {
  const key = String(groupKey || "").trim();
  if (!key || !household?.id) return {};
  const item = {
    group_key: key,
    household_id: household.id,
    household_name: household.name || "",
    invite_code: household.invite_code || "",
    linked_by: userId || "",
    linked_at: new Date().toISOString(),
  };
  // Authoritative per-room row prevents lost updates when different rooms are linked concurrently.
  const saved = await saveKakaoGroupLinkItem(env, key, item);
  // Best-effort compatibility mirror. Runtime reads the per-room row first.
  try {
    await withSettingsRmwLease(env, "settings-rmw:kakao_group_links", async ({ assertFresh }) => {
      const map = await fetchLegacyKakaoGroupLinkMap(env, true);
      map[key] = item;
      assertFresh();
      await saveSettingValue(env, kakaoGroupLinksSettingsKey(), JSON.stringify(map));
    });
  } catch (err) {}
  return saved || item;
}

async function getLinkedKakaoGroupHousehold(env, groupKey = "", options = {}) {
  const key = String(groupKey || "").trim();
  if (!key) return null;
  // Only a successful empty primary read may fall back to the legacy mirror.
  // A failed read must never change room scope or skip existing-link authorization.
  const itemValue = await getSettingValueStrict(env, kakaoGroupLinkItemSettingsKey(key));
  const primary = normalizeKakaoGroupLinkItem(itemValue, key);
  if (itemValue && !primary) throw new Error("invalid_kakao_group_link");
  const linked = primary || (await fetchLegacyKakaoGroupLinkMap(env, true))[key] || null;
  if (!linked?.household_id) return null;
  // A failed lookup does not prove deletion. Preserve the link and propagate the error.
  const rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(linked.household_id)}&select=id,name,invite_code,created_at&limit=1`, { method: "GET" }) || [];
  if (!rows?.[0]) {
    await removeKakaoGroupLink(env, key, { ...options, expectedHouseholdId: String(linked.household_id) });
    return null;
  }
  return rows[0];
}

async function ensurePendingMemberIfMissing(env, householdId = "", userId = "") {
  return getHouseholdMemberRole(env, userId, householdId);
}

async function resolveKakaoHousehold(env, user = {}, nickname = "", payload = {}) {
  const groupKey = getKakaoBotGroupKey(payload);
  if (groupKey) {
    const linked = await getLinkedKakaoGroupHousehold(env, groupKey);
    if (linked?.id) {
      await ensurePendingMemberIfMissing(env, linked.id, user.id);
      return { ...linked, from_group_link: true, bot_group_key: groupKey };
    }
  }
  return await ensurePrimaryHousehold(env, user.id, nickname);
}

async function bindKakaoGroupByInviteCode(env, user = {}, groupKey = "", code = "", options = {}) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!groupKey) return { ok: false, error: "no_group_key" };
  if (!normalized) return { ok: false, error: "no_code" };
  if (!options.lifecycleLeaseHeld) return withKakaoUserLifecycleLease(env, user.id, guard => bindKakaoGroupByInviteCode(env, user, groupKey, normalized, { ...options, ...guard }));
  if (!options.roomLeaseHeld) return withKakaoGroupLifecycleLease(env, groupKey, guard => bindKakaoGroupByInviteCode(env, user, groupKey, normalized, { ...options, ...guard, assertFresh: () => { options.assertFresh?.(); guard.assertFresh(); } }));
  options.assertFresh?.();
  const householdRows = await supabase(env, `/rest/v1/households?invite_code=eq.${encodeURIComponent(normalized)}&select=id,name,invite_code,created_at&limit=1`, { method: "GET" });
  const household = householdRows?.[0];
  if (!household) return { ok: false, error: "not_found", code: normalized };
  // V22.9.81 U-4: 역할 조회가 실패하면 ‘소유자·관리자만’(not_allowed·not_allowed_current)으로 거절하지 않고 household_role_check_failed 로 돌려준다.
  // 연결은 바꾸지 않는다. 부르는 쪽은 ‘확인하지 못함’으로 안내한다(조회 횟수는 예전과 같다).
  const target = await readHouseholdRoleOrFailure(env, user.id, household.id, { path: "/skill" });
  if (target.failed) return { ok: false, error: "household_role_check_failed", household };
  const role = target.role;
  if (!["owner", "admin"].includes(role)) return { ok: false, error: "not_allowed", role: role || "none", household };
  const current = await getLinkedKakaoGroupHousehold(env, groupKey, options);
  if (current?.id && String(current.id) === String(household.id)) return { ok: true, already_linked: true, role, household: current, linked: null };
  if (current?.id && String(current.id) !== String(household.id)) {
    const currentLookup = await readHouseholdRoleOrFailure(env, user.id, current.id, { path: "/skill" });
    if (currentLookup.failed) return { ok: false, error: "household_role_check_failed", role, current, household };
    const currentRole = currentLookup.role;
    if (!["owner", "admin"].includes(currentRole)) {
      return { ok: false, error: "not_allowed_current", role, current_role: currentRole || "none", current, household };
    }
    if (!options?.allowReplace) return { ok: false, error: "replace_confirmation_required", role, current_role: currentRole, current, household };
  }
  const ids = [...new Set([String(household.id), ...(current?.id ? [String(current.id)] : [])])].sort();
  const guards = [];
  const run = async index => {
    if (index < ids.length) return withHouseholdDatabaseLease(env, ids[index], async ({ assertFresh }) => { guards.push(assertFresh); return run(index + 1); });
    const assertFresh = () => { options.assertFresh?.(); guards.forEach(guard => guard()); };
    const freshRoles = await Promise.all(ids.map(id => supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(user.id)}&select=role`, { method: "GET" })));
    if (freshRoles.some(rows => !Array.isArray(rows) || !["owner", "admin"].includes(bestRoleFromRows(rows)))) return { ok: false, error: "not_allowed", household };
    const snapshot = await readKakaoGroupFirstSnapshot(env, groupKey);
    if (String(snapshot.link?.household_id || "") !== String(current?.id || "")) throw new Error("kakao_group_bind_scope_changed");
    // V22.9.162 ⑤ K3 2-5: 이 가계부를 1:1 에서 자동으로 고른 사람의 선택을(값이 아직 이 가계부일 때만) 비우고 표시를 지운다 — 표시 읽기 1번, 표시가 있으면
    // 선택 PATCH 1번·표시 DELETE 1번(50개 상한 — 넘으면 정리한 만큼만 하고 연결하지 않는다). 이 가계부 잠금 안이고, 자동 선택(kakaoAutoSelectRecheckAndWriteV229162)도
    // 같은 잠금 안에서 흔적을 다시 보고 쓴다 — 둘이 엇갈려 방 가계부가 자동 선택으로 남지 않는다. 사람이 직접 고른 선택은 건드리지 않는다.
    await clearKakaoAutoSelectionsForHouseholdV229162(env, household.id, assertFresh);
    assertFresh();
    await markKakaoGroupRetired(env, groupKey, assertFresh);
    assertFresh();
    const linked = await saveKakaoGroupLink(env, groupKey, household, user.id);
    return { ok: true, role, household, linked };
  };
  return run(0);
}

// V22.9.133(사용자 2026-11-20 물음 창 "한 번 눌러 새로 시작"): 가계부가 삭제됐거나 연결이 해제된 방에서 단추 하나(‘이 방에서 새로 시작’)로 새 가계부를
// 만들고 이 방에 연결한다. 누른 사람이 그 가계부의 소유자다.
//  · 기록을 보내는 것만으로는 여전히 다시 만들지 않는다(위 tryKakaoGroupFirstRecord 의 retired 거절 — V22.9.31 규칙 그대로). 이것은 사람이 고른 시작이다.
//  · 새 가계부는 새 번호를 받는다. 방 값에서 정해지는 고정 번호(kakaoGroupCandidateId)는 다시 쓰지 않는다 — 지운 가계부의 나간 이력·삭제 기록이 그 번호에
//    묶여 있고, 방의 준비 표식(done·retired)도 그대로 둔다.
//  · 잠금 순서는 다른 길과 같다(사용자 → 방). 방 잠금 안에서 방 상태를 다시 읽으므로 두 사람이 함께 눌러도 가계부는 하나만 생기고 늦은 쪽은 ‘이미 연결됨’ 을
//    받는다(연결 줄을 쓰는 다른 길 — 첫 기록 준비·단톡방 연결·연결 해제 — 도 모두 방 잠금을 잡는다).
//  · 계정 통합으로 사라진 계정은 소유자가 되지 못한다(첫 기록 길과 같은 확인 — kakaoClaimUserUnmerged, 방 잠금 안에서 읽은 값으로).
//  · 연결 줄은 여기서 바로 쓴다(markKakaoGroupRetired · saveKakaoGroupLink — 단톡방 연결이 마지막에 하는 두 걸음과 같다). 단톡방 연결 함수
//    (bindKakaoGroupByInviteCode)를 거치지 않는 까닭: 그 함수가 다시 확인하는 것(초대코드로 가계부 찾기, 내 권한, 지금 연결, 가계부 잠금)은 여기서는 이미
//    정해져 있다 — 가계부는 이 요청이 사용자 잠금 안에서 만들었거나 소유자임을 방금 확인했고, 이 방에 연결이 없다는 것은 방 잠금 안에서 방금 읽었다.
//    그 확인들을 되풀이하면 저장소 요청이 열 개쯤 늘어, 처음 보는 사람이 누른 요청이 Workers 의 요청당 하위 요청 한도(50)에 닿는다(독립 검토).
//  · 다시 눌러도 가계부가 늘지 않는다(독립 검토 P2): 만들기 전에 이번 시도의 새 번호를 방의 이어 하기 표식(kakao_room_restart_v229133:<방 지문>)에 적어
//    둔다. 만들기나 연결이 도중에 실패한 뒤 같은 사람이 다시 누르면 그 번호의 가계부가 있고 아직 기록이 없을 때 그것으로 이어 한다(소유자 줄이 빠졌으면
//    채운다). 그동안 다른 사람이 누르면 만들지 않고 그 사람이 시작하는 중이라고 알린다. 표식은 30분 동안만 쓰고, 그 번호의 가계부가 없으면 쓰지 않는다
//    (없는 번호를 다시 쓰지 않는다). 연결을 마치면 표식을 지운다.
//  · 알려진 좁은 틈(독립 검토 2차 P3): 이어 하는 가계부의 잠금은 잡지 않는다. 소유자가 그 가계부를 웹에서 지우는 것과 다시 누르는 것이 겹치면 연결 줄이 지워진
//    가계부를 가리킬 수 있다 — 그 방의 다음 요청이 그 줄을 지우고 방을 ‘다시 만들지 않는 방’ 으로 돌려놓는다(예전부터 있는 정리).
//  · ‘첫 기록 이력’ 표식(markKakaoChatFirstHistory)은 연결 뒤, 답 뒤로 미룬다(첫 기록 길과 같다) — 그 쓰기가 실패해도 새로 시작은 끝난 것이다.
// 결과: { ok: true, household, resumed } · { ok: false, reason: "linked", household } · { ok: false, reason: "never" | "preparing" | "merged" | "pending_other" | "no_room" } ·
//       { ok: false, reason: "bind_failed", household, error }
const KAKAO_ROOM_RESTART_NAME_V229133 = "이 방의 공동 가계부";
const KAKAO_ROOM_RESTART_RESUME_MS_V229133 = 30 * 60 * 1000;
function parseKakaoRoomRestartMarkerV229133(value) {
  try {
    const item = typeof value === "string" ? JSON.parse(value) : value;
    if (!item || item.version !== 1 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(item.household_id || "")) || !item.owner_id) return null;
    const createdAt = Date.parse(String(item.created_at || ""));
    return Number.isFinite(createdAt) ? { household_id: String(item.household_id), owner_id: String(item.owner_id), createdAt } : null;
  } catch (_) { return null; }
}
async function restartKakaoRoomV229133(env, { user = {}, groupKey = "", nickname = "" } = {}) {
  const key = String(groupKey || "").trim();
  if (!key || !user?.id) return { ok: false, reason: "no_room" };
  return withKakaoUserLifecycleLease(env, user.id, ({ assertFresh: userFresh }) => withKakaoGroupLifecycleLease(env, key, async ({ assertFresh: roomFresh }) => {
    const assertFresh = () => { userFresh(); roomFresh(); };
    assertFresh();
    let snapshot = await readKakaoGroupFirstSnapshot(env, key, user.id);
    if (!(await kakaoClaimUserUnmerged(env, user.id, { userRow: user, redirectValue: snapshot.redirectValue, redirectUnderLease: true }))) return { ok: false, reason: "merged" };
    if (snapshot.link) {
      // 연결 줄이 있다. 그 가계부가 있으면 연결된 방이다. 사라졌으면 기존 함수가 그 줄을 지우고 해제 표식을 남긴다 — 그 뒤 방 상태를 다시 읽는다.
      const linked = await getLinkedKakaoGroupHousehold(env, key, { roomLeaseHeld: true, assertFresh });
      if (linked?.id) return { ok: false, reason: "linked", household: linked };
      snapshot = await readKakaoGroupFirstSnapshot(env, key, user.id);
      if (snapshot.link) return { ok: false, reason: "preparing" };
    }
    const phase = kakaoRoomPhaseOf(snapshot);
    if (phase !== "retired") return { ok: false, reason: phase === "never" ? "never" : "preparing" };
    // 이어 하기: 30분 안에 이 방에서 누가 시작하다 만 가계부(그 번호의 가계부가 있고 아직 기록이 없는 것)가 있는지 본다.
    //  · 내가 시작한 것이면 그것으로 잇는다(소유자 줄이 빠졌으면 채운다).
    //  · 다른 사람이 시작한 것이면 만들지 않는다 — 여러 사람이 번갈아 눌러도 가계부가 누를 때마다 늘지 않게(독립 검토 2차). 그 사람이 다시 누르면 이어지고,
    //    30분이 지나면 누구나 새로 시작한다.
    //  · 기록이 있는 가계부는 ‘시작하다 만 것’ 이 아니다(표식이 남은 채 다른 길로 붙여 쓰던 가계부) — 잇지 않고 새 번호로 간다.
    const markerKey = `kakao_room_restart_v229133:${await sha256Hex(key)}`;
    const marker = parseKakaoRoomRestartMarkerV229133(await getSettingValueStrict(env, markerKey));
    let household = null, resumed = false;
    if (marker && Date.now() - marker.createdAt < KAKAO_ROOM_RESTART_RESUME_MS_V229133) {
      const pending = await getHouseholdById(env, marker.household_id);
      const used = pending ? await supabase(env, `/rest/v1/transactions?household_id=eq.${encodeURIComponent(pending.id)}&select=id&limit=1`, { method: "GET" }) : null;
      if (pending && Array.isArray(used) && !used.length) {
        if (marker.owner_id !== String(user.id)) return { ok: false, reason: "pending_other" };
        assertFresh();
        // 앞선 시도가 가계부만 만들고 끊겼으면 소유자 줄을 채운다. 다른 사람이 소유자면(있을 수 없다) 그 가계부는 쓰지 않고 새 번호로 간다.
        // 소유자 줄을 쓰지 못한 저장소 오류는 그대로 올린다 — 새 번호로 넘어가면 누를 때마다 가계부가 하나씩 는다(다음에 누르면 여기서 다시 잇는다).
        let role = "";
        try { role = await ensureOwnerMembership(env, user.id, pending.id, { explicitHouseholdCreation: true }); }
        catch (err) { if (!/owner_already_exists/.test(safeError(err))) throw err; }
        if (role === "owner") { household = pending; resumed = true; }
      }
    }
    if (!household) {
      const id = crypto.randomUUID();
      assertFresh();
      await saveSettingValue(env, markerKey, JSON.stringify({ version: 1, household_id: id, owner_id: String(user.id), created_at: new Date().toISOString() }));
      assertFresh();
      household = await createUserHousehold(env, user.id, KAKAO_ROOM_RESTART_NAME_V229133, nickname, { id, lifecycleLeaseHeld: true, assertFresh, skipChatFirstHistory: true });
    }
    try {
      // 손으로 연결한 방과 같게: 해제 표식이 없으면(‘준비 끝’ 줄만 있던 방) 먼저 남기고, 방 연결 줄을 쓴다.
      if (!snapshot.retired) await markKakaoGroupRetired(env, key, assertFresh);
      assertFresh();
      const link = await saveKakaoGroupLink(env, key, household, user.id);
      if (String(link?.household_id || "") !== String(household.id)) throw new Error("kakao_room_restart_link_not_saved");
    } catch (err) {
      rememberOpsEvent({ kind: "kakao_room_restart_bind_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
      return { ok: false, reason: "bind_failed", household, error: safeError(err) };
    }
    // 끝났다: 이어 하기 표식을 지운다(지우지 못해도 30분 뒤에는 쓰이지 않는다). ‘첫 기록 이력’ 표식은 답 뒤로 미룬다.
    try { await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(markerKey)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }); } catch (_) {}
    await deferKakaoAfterReply(env, () => markKakaoChatFirstHistory(env, user.id).catch(() => {}), { cost: 1 });
    return { ok: true, household, resumed };
  }));
}

async function kakaoGroupInfoText(env, payload = {}, origin = "", user = null) {
  const groupKey = getKakaoBotGroupKey(payload);
  if (!groupKey) {
    return [
      "👥 단톡방 연결 안내",
      "",
      "현재 요청에서 그룹방 식별키를 찾지 못했어요.",
      "그룹 채팅방 안에서 아래처럼 보내주세요.",
      "",
      "단톡방 연결 초대코드",
      "예: 단톡방 연결 ABC123",
      "",
      "초대코드는 가계부 관리자에게 확인해 주세요.",
    ].join("\n");
  }
  const household = await getLinkedKakaoGroupHousehold(env, groupKey);
  if (!household) {
    // V22.9.79 감사 B-10: 연결이 없는 방도 실제 상태(한 번도 연결된 적 없음 / 만드는 중 / 해제·삭제된 방)를 말한다.
    let phase = "never";
    try { phase = kakaoRoomPhaseOf(await readKakaoGroupFirstSnapshot(env, groupKey)); } catch (_) {}
    return [
      "👥 이 단톡방은 아직 가계부와 연결되지 않았어요.",
      kakaoUnlinkedRoomStateLine({ retired: phase === "retired", preparing: phase === "preparing" }),
      // V22.9.132 G-1: 삭제·해제된 방에는 새로 시작하는 길도 적는다(아래는 쓰던 가계부를 붙이는 길 — 예전 그대로).
      ...(phase === "retired" ? [KAKAO_RETIRED_ROOM_RESTART_LINES_V229132[0]] : []),
      "",
      "가계부 소유자 또는 관리자가 아래처럼 연결할 수 있어요.",
      "",
      "단톡방 연결 초대코드",
      "예: 단톡방 연결 ABC123",
      "",
      "초대코드는 가계부 관리자에게 확인해주세요.",
    ].join("\n");
  }
  // V22.9.81 U-4: 역할을 읽지 못하면 ‘아직 참여 전’이라고 하지 않는다(참여자에게 참여 전이라고 말했다). 확인하지 못했다고 적고 나간 이력도 읽지 않는다.
  const lookup = user?.id ? await readHouseholdRoleOrFailure(env, user.id, household.id, { path: "/skill" }) : { role: "", failed: false };
  const role = lookup.role;
  // V22.9.79 감사 B-10: 참여 전·승인 대기인 사람에게는 이 방에서 기록하면 어떻게 되는지를 실제대로 말한다(나간 이력이 있으면 자동 참여하지 않는다).
  const departed = !lookup.failed && user?.id && (!role || role === "pending") ? await kakaoRoomDepartedFromHousehold(env, groupKey, user.id, household.id) : false;
  const roleLine = lookup.failed ? "내 권한: 확인하지 못했어요 · 잠시 후 다시 확인해 주세요"
    : !role
    ? (departed ? "내 권한: 아직 참여 전 · 나간 이력이 있어 이 방에서 기록해도 자동으로 참여하지 않아요. 개인 대화에서 초대코드로 참여해 주세요"
      : "내 권한: 아직 참여 전 · 이 방에서 봇을 부르거나 거래를 보내면 자동으로 참여해요")
    : role === "pending"
      ? `내 권한: ${userHouseholdRoleLabel(role)} · ${departed ? "나간 이력이 있어 소유자·관리자가 승인해야 참여해요" : "이 방에서 봇을 부르거나 거래를 보내면 바로 참여해요"}`
      : `내 권한: ${userHouseholdRoleLabel(role)}`;
  return [
    "👥 단톡방 연결 상태",
    "",
    `연결 가계부: ${household.name}`,
    roleLine,
    "",
    "이 방에서 입력한 지출/수입은 연결된 가계부에 기록됩니다.",
    "예: 점심 12000원 국민카드",
  ].filter(Boolean).join("\n");
}

// V22.9.43: 방 연결은 이제 그 방에서 거래를 보내는 참여자 모두에게 가계부를 여는 일이다(V22.9.115 부터는 봇을 부르기만 해도). 연결을 확인할 때와
// 마쳤을 때 그 사실과 현재 구성원 권한을 함께 알린다.
function kakaoRoomBindConfirmLine(householdName = "") {
  return `연결하면 이 방에서 봇을 부르거나 거래를 보내는 참여자는 승인 없이 ‘${householdName || "이 가계부"}’ 구성원이 돼요.`;
}

async function kakaoRoomBindDoneText(env, household = {}) {
  let policy = "";
  try { policy = household?.id ? await fetchHouseholdMemberPolicy(env, household.id) : ""; } catch (_) {}
  return [
    "✅ 단톡방 연결 완료",
    `가계부: ${household?.name || "가계부"}`,
    "",
    "이제 이 방의 기록은 이 가계부에만 저장되고, 이 방에서 봇을 부르거나 거래를 보내는 참여자는 승인 없이 구성원이 돼요.",
    ...(policy ? [`구성원 권한: ${memberPolicyLabel(policy)} · 소유자가 ‘구성원 권한’으로 바꿀 수 있어요`] : []),
  ].join("\n");
}
// @build:exports-start
export {
  KAKAO_ROOM_TOGETHER_LINE_V229163, bindKakaoGroupByInviteCode, fetchKakaoGroupLinkMap,
  fetchKakaoGroupLinkMapForHouseholdV229164, fetchLegacyKakaoGroupLinkMap,
  getExplicitKakaoBotGroupKey, getKakaoBotGroupKey, getLinkedKakaoGroupHousehold,
  joinKakaoRoomOnCallV229115, kakaoGroupFirstKeys, kakaoGroupInfoText,
  kakaoGroupLinkItemSettingsKey, kakaoGroupLinksSettingsKey, kakaoMembersWithV229187,
  kakaoRoomBindConfirmLine, kakaoRoomBindDoneText, kakaoRoomDepartedFromHousehold,
  kakaoRoomOpenToV229187, kakaoRoomPhaseOf, kakaoRoomTogetherCountV229163, markKakaoGroupDeparture,
  normalizeKakaoGroupLinkItem, parseKakaoGroupFirstMarker, preserveKakaoGroupDeparturesForMerge,
  readKakaoGroupFirstSnapshot, readKakaoRoomRoutingSnapshot, reassignKakaoGroupLinkOwner,
  removeKakaoGroupLink, restartKakaoRoomV229133, startKakaoRoomRecordSnapshot,
  strictKakaoGroupMembershipRows, tryKakaoGroupFirstRecord, withKakaoGroupLifecycleLease,
};
// @build:exports-end
