// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import {
  claimOperationLease, operationLeaseOwner, releaseOperationLease, safeError, withOperationMutex,
  withSettingsRmwLease,
} from "../runtime/leases.js";
import { sha256Hex } from "../auth/crypto-admin-session.js";
import {
  bestRoleFromRows, dedupeMemberRowsByKey, fetchHouseholdMembers, fetchRowsByPlainIds, roleRank,
  roomViewRoleV229130, roomViewScopeForV229130, usableMemberAliasV229152,
} from "./households-members-rows.js";
import { isDefiniteStorageFailure, isUncertainStorageWrite } from "../kakao/response-builders.js";
import { postgrestQuotedValueV22979 } from "../kakao/edit-session-v4.js";
import { getHouseholdById } from "../kakao/household-budget-commands.js";
import { strictKakaoGroupMembershipRows } from "../kakao/group-links-first-record.js";
import { markKakaoChatFirstHistory } from "../kakao/identity-chat-first.js";
import { supabase } from "./supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { makeInviteCode } from "../domain/transactions-core.js";
// @build:imports-end

async function fetchUserById(env, userId) {
  if (env.__AB_REQUEST_USER_ROWS?.has(String(userId))) return env.__AB_REQUEST_USER_ROWS.get(String(userId));
  const rows = await supabase(env, `/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=id,nickname,kakao_user_key,created_at&limit=1`, { method: "GET" });
  if (env.__AB_REQUEST_USER_ROWS) env.__AB_REQUEST_USER_ROWS.set(String(userId), rows?.[0] || null);
  return rows?.[0] || null;
}

async function fetchRawHouseholdMembers(env, householdId = "") {
  if (!householdId) return [];
  const rows = await supabase(env, `/rest/v1/household_members?household_id=eq.${encodeURIComponent(householdId)}&select=user_id,role,created_at&order=created_at.asc`, { method: "GET" });
  if (!Array.isArray(rows)) throw new Error("household_member_source_invalid");
  return rows;
}

async function ensureOwnerMembership(env, userId = "", householdId = "", options = {}) {
  if (!userId || !householdId) return "";
  const rows = await fetchRawHouseholdMembers(env, householdId);
  const currentRows = rows.filter((m) => String(m.user_id || "") === String(userId));
  const currentBest = bestRoleFromRows(currentRows);
  if (currentBest) return currentBest;
  if (!options?.explicitHouseholdCreation) return "";
  const ownerExists = rows.some((m) => String(m.role || "") === "owner");
  if (ownerExists) throw new Error("owner_already_exists");
  await supabase(env, "/rest/v1/household_members?on_conflict=household_id,user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ household_id: householdId, user_id: userId, role: "owner" }),
  });
  return "owner";
}

// V22.9.16: PostgREST 자원 포함(embedding)으로 "참여 행 → 가계부 행" 두 왕복을 한 번에 읽는다.
// 외래키가 없거나 모호해 PostgREST 가 거절(300·400 계열)하면 그 아이솔레이트에서는 예전
// 두 단계 조회로 돌아가고 운영 이벤트에 남긴다. 네트워크 오류는 예전처럼 그대로 던진다.
const AB_POSTGREST_EMBED_SUPPORT = globalThis.__AB_POSTGREST_EMBED_SUPPORT || (globalThis.__AB_POSTGREST_EMBED_SUPPORT = { household_members_households: true, household_members_users: true });

function isPostgrestEmbedRejection(err) {
  return /^Supabase (300|400|404|406)\b/.test(String(err?.message || err || ""));
}

async function supabaseWithEmbedFallback(env, embedKey, embeddedPath, plainPath) {
  if (AB_POSTGREST_EMBED_SUPPORT[embedKey] !== false) {
    try {
      return { rows: (await supabase(env, embeddedPath, { method: "GET" })) || [], embedded: true };
    } catch (err) {
      if (!isPostgrestEmbedRejection(err)) throw err;
      AB_POSTGREST_EMBED_SUPPORT[embedKey] = false;
      rememberOpsEvent({ kind: "postgrest_embed_unavailable", severity: "warn", path: embeddedPath.split("?")[0], method: "GET", detail: `${embedKey}: ${safeError(err)}` });
    }
  }
  return { rows: (await supabase(env, plainPath, { method: "GET" })) || [], embedded: false };
}

async function fetchUserHouseholds(env, userId) {
  const memberPath = `/rest/v1/household_members?user_id=eq.${encodeURIComponent(userId)}`;
  const { rows: raw, embedded } = await supabaseWithEmbedFallback(
    env,
    "household_members_households",
    `${memberPath}&select=household_id,role,created_at,households(id,name,invite_code,created_at)&order=created_at.desc`,
    `${memberPath}&select=household_id,role,created_at&order=created_at.desc`,
  );
  const byHousehold = new Map();
  for (const m of raw) {
    const hid = String(m.household_id || "");
    if (!hid) continue;
    const prev = byHousehold.get(hid);
    if (!prev || roleRank(m.role) > roleRank(prev.role) || (roleRank(m.role) === roleRank(prev.role) && String(m.created_at || "") > String(prev.created_at || ""))) byHousehold.set(hid, m);
  }
  const orderedMemberships = [...byHousehold.values()].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const householdRows = embedded
    ? orderedMemberships.map((membership) => membership.households).filter((household) => household && household.id)
    : await fetchRowsByPlainIds(env, "households", orderedMemberships.map((membership) => membership.household_id), "id,name,invite_code,created_at");
  const householdsById = new Map(householdRows.map((household) => [String(household.id || ""), household]));
  const list = orderedMemberships.map((membership) => {
    const household = householdsById.get(String(membership.household_id || ""));
    return household ? { ...household, role: membership.role || "member", joined_at: membership.created_at } : null;
  }).filter(Boolean);
  // V22.9.130 방 전용 보기: 그 세션의 사용자로 읽을 때는 범위의 가계부 하나만, 조회 전용 역할로 돌려준다. 초대코드는 싣지 않는다
  // (조회 전용에게는 원래 보이지 않는 값이지만, 이 목록을 쓰는 화면이 60곳이 넘어 값 자체를 비운다). 범위가 없으면 목록 그대로다.
  const roomView = roomViewScopeForV229130(env, userId);
  if (!roomView) return list;
  // 독립 검토 2: 낮추기 전 역할(room_view_role)을 함께 싣는다 — 화면이 ‘로그인하면 기록할 수 있어요’ 를 실제로 기록할 수 있는 사람에게만 말하게.
  // 그리고 이 요청에서 범위의 가계부를 읽을 수 있었는지 범위 값에 적는다(checked·readable). 읽을 수 없게 된 방 전용 세션(승인 대기로 바뀜·내보내짐)은
  // 응답 마무리가 끝낸다(auth/kakao-room-open.js roomViewBandResponseV229130).
  const narrowed = list.filter((household) => String(household.id || "") === roomView.householdId)
    .map((household) => ({ ...household, invite_code: "", role: roomViewRoleV229130(env, userId, household.id, household.role), room_view_role: household.role }));
  roomView.checked = true;
  roomView.readable = narrowed.some((household) => String(household.role || "").toLowerCase() === "viewer");
  return narrowed;
}

// K-1: one request-local membership snapshot supplies routing, authority and
// reply names. A rejected combined embedding falls back to the established reads.
async function fetchRoomMembershipSnapshot(env, userId, householdId, aliasesPromise) {
  if (AB_POSTGREST_EMBED_SUPPORT.household_members_or_embed !== false) {
    const params = new URLSearchParams({
      or: `(user_id.eq.${postgrestQuotedValueV22979(userId)},household_id.eq.${postgrestQuotedValueV22979(householdId)})`,
      select: "household_id,user_id,role,created_at,households(id,name,invite_code,created_at),users(id,nickname,kakao_user_key,created_at)",
      // V22.9.152 검토: 같은 시각에 들어온 두 사람의 순서도 fetchHouseholdMembers 와 같게(사람 id 순). 번호 이름표는 memberNameMap 이 참여 순서·사람 id 로
      // 다시 정렬하므로 지금 결과는 같다 — 명단 순서를 그대로 쓰는 곳이 생겨도 화면과 같게 두는 방어다(변이 M29 는 결과로는 볼 수 없다).
      order: "created_at.asc,user_id.asc",
    });
    try {
      const rows = await supabase(env, `/rest/v1/household_members?${params}`, { method: "GET" });
      strictKakaoGroupMembershipRows(rows, true);
      const own = dedupeMemberRowsByKey(rows.filter(row => String(row.user_id) === String(userId)), "household_id").sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
      const households = own.map(row => row.households?.id ? { ...row.households, role: row.role, joined_at: row.created_at } : null).filter(Boolean);
      const roomRows = rows.filter(row => String(row.household_id) === String(householdId));
      return { households, roomRows, household: roomRows.find(row => row.households?.id === householdId)?.households || null };
    } catch (err) {
      if (!isPostgrestEmbedRejection(err)) throw err;
      AB_POSTGREST_EMBED_SUPPORT.household_members_or_embed = false;
      rememberOpsEvent({ kind: "postgrest_embed_unavailable", severity: "warn", path: "/rest/v1/household_members", method: "GET", detail: `household_members_or_embed: ${safeError(err)}` });
    }
  }
  const [households, members] = await Promise.all([fetchUserHouseholds(env, userId), fetchHouseholdMembers(env, householdId, { aliasesPromise })]);
  return { households, members, household: households.find(row => String(row.id) === String(householdId)) || null,
    roomRows: members.map(row => ({ ...row, household_id: householdId })) };
}

function kakaoRoomMembersFromSnapshot(snapshot, aliases = {}) {
  if (snapshot.members) return snapshot.members;
  return dedupeMemberRowsByKey(snapshot.roomRows || [], "user_id").map(row => {
    const user = row.users || {};
    // V22.9.152: 기본 이름 꼴로 저장된 예전 별명은 없는 것으로 본다(fetchHouseholdMembers 와 같다).
    const alias = usableMemberAliasV229152(aliases[row.user_id]);
    return { user_id: row.user_id, role: row.role, nickname: alias || user.nickname || (row.role === "owner" ? "관리자" : "구성원"),
      base_nickname: user.nickname || "", display_alias: alias, kakao_user_key: user.kakao_user_key || "", created_at: row.created_at || user.created_at || "" };
  });
}

async function withKakaoUserLifecycleLease(env, userIds, task, options = {}) {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).map((id) => String(id || "").trim()).filter(Boolean))].sort();
  if (!ids.length) throw new Error("missing_household_lifecycle_user");
  const guards = [];
  const run = async (index) => {
    if (index === ids.length) return task({ lifecycleLeaseHeld: true, assertFresh: () => guards.forEach((guard) => guard()) });
    return withSettingsRmwLease(env, `kakao_first_record_lifecycle_v22928:${ids[index]}`, async ({ assertFresh }) => {
      guards.push(assertFresh);
      return run(index + 1);
    }, options);
  };
  return run(0);
}

async function createUserHousehold(env, userId, name, nickname, options = {}) {
  if (options.lifecycleLeaseHeld !== true) {
    return withKakaoUserLifecycleLease(env, userId, ({ assertFresh }) => createUserHousehold(env, userId, name, nickname, {
      ...options, lifecycleLeaseHeld: true, assertFresh: () => { options.assertFresh?.(); assertFresh(); },
    }));
  }
  const householdName = String(name || `${nickname || "내"} 가계부`).trim().slice(0, 80) || "내 가계부";
  options.assertFresh?.();
  const candidateId = options.id || crypto.randomUUID();
  let householdRows;
  try {
    householdRows = await supabase(env, "/rest/v1/households", {
      method: "POST", headers: { Prefer: "return=representation" },
      body: JSON.stringify({ id: candidateId, name: householdName, invite_code: makeInviteCode() }),
    });
  } catch (err) {
    if (isDefiniteStorageFailure(err)) throw err;
    options.assertFresh?.();
    const recovered = await getHouseholdById(env, candidateId);
    if (!recovered) throw err;
    householdRows = [recovered];
  }
  const household = Array.isArray(householdRows) ? householdRows[0] : householdRows;
  if (!household?.id) throw new Error("household_create_response_invalid");
  try {
    options.assertFresh?.();
    await ensureOwnerMembership(env, userId, household.id, { explicitHouseholdCreation: true });
  } catch (membershipErr) {
    options.assertFresh?.();
    // Strict full-membership read: an outage is not evidence of absent ownership.
    let freshMembers;
    try { freshMembers = await fetchRawHouseholdMembers(env, household.id); }
    catch (readErr) { if (isUncertainStorageWrite(membershipErr)) throw membershipErr; throw readErr; }
    const recoveredOwner = bestRoleFromRows(freshMembers.filter((row) => String(row.user_id || "") === String(userId))) === "owner";
    if (!recoveredOwner) {
      // Even a confirmed empty reread cannot exclude an unknown POST committing later.
      if (!isDefiniteStorageFailure(membershipErr) || freshMembers.length) throw membershipErr;
      const transactions = await supabase(env, `/rest/v1/transactions?household_id=eq.${encodeURIComponent(household.id)}&select=id&limit=1`, { method: "GET" });
      if (!Array.isArray(transactions)) throw new Error("household_transaction_source_invalid");
      if (transactions.length) throw membershipErr;
      try {
        options.assertFresh?.();
        const purged = await supabase(env, "/rest/v1/rpc/accountbook_purge_household_v22960", { method: "POST", body: JSON.stringify({ p_household_id: household.id }) });
        if (!purged?.deleted) throw new Error("household_delete_not_confirmed");
      } catch (cleanupErr) {
        // V22.9.148(Codex 6차 검토 — V148:C-61): 오류 글 둘(정리·참여)을 따로 넘긴다 — 관제(runtime/ops-telemetry.js 의 rememberOpsEvent)가 오류 글마다 따로
        // 가린 뒤 ‘ cleanup=’·‘ membership=’ 으로 잇는다. 5차 고침은 둘을 한 글로 이어 가리기가 ‘Supabase 상태: ’ 머리로 경계를 짐작했고, 사용자 값 안의
        // 같은 꼴(‘메모 Supabase 404: …’)을 둘째 오류로 나눠 code·message 를 잃었다.
        rememberOpsEvent({ kind: "household_create_compensation_failed", severity: "critical", path: "/rest/v1/households", method: "DELETE", detail: `household=${String(household.id).slice(0, 80)}`, errors: [["cleanup", safeError(cleanupErr)], ["membership", safeError(membershipErr)]] });
      }
      throw membershipErr;
    }
  }
  options.assertFresh?.();
  if (options.skipChatFirstHistory !== true) await markKakaoChatFirstHistory(env, userId);
  return household;
}

async function withHouseholdCreateLock(env, userId = "", name = "", task) {
  const normalizedUser = String(userId || "anonymous").trim().slice(0, 120);
  const normalizedName = normalizeText(name).toLowerCase().replace(/\s+/g, " ").trim().slice(0, 120);
  const key = `household-create:${await sha256Hex(`${normalizedUser}:${normalizedName}`)}`;
  return withOperationMutex(key, async () => {
    const lease = await claimOperationLease(env, {
      key,
      owner: operationLeaseOwner("household-create"),
      leaseSeconds: Number(env.HOUSEHOLD_CREATE_LEASE_SECONDS || 30),
    });
    if (!lease.acquired) throw new Error("household_create_busy");
    try {
      return await withKakaoUserLifecycleLease(env, userId, async (lifecycleOptions) => {
        lifecycleOptions.assertFresh();
        const result = await task(lifecycleOptions);
        if (result?.existed && result.household?.id) {
          lifecycleOptions.assertFresh();
          await markKakaoChatFirstHistory(env, userId);
        }
        return result;
      });
    } finally {
      await releaseOperationLease(env, lease);
    }
  });
}
// @build:exports-start
export {
  AB_POSTGREST_EMBED_SUPPORT, createUserHousehold, ensureOwnerMembership, fetchRawHouseholdMembers,
  fetchRoomMembershipSnapshot, fetchUserById, fetchUserHouseholds, isPostgrestEmbedRejection,
  kakaoRoomMembersFromSnapshot, supabaseWithEmbedFallback, withHouseholdCreateLock,
  withKakaoUserLifecycleLease,
};
// @build:exports-end
