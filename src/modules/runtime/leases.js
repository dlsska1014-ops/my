// @build:imports-start
import { AB_OPERATION_MUTEXES } from "./global-state.js";
import { boundedRuntimeNumber, rememberOpsEvent } from "./ops-telemetry.js";
import { randomHex } from "../auth/crypto-admin-session.js";
import { hasDatabaseRoom } from "../auth/kakao-account-link.js";
import { supabase } from "../data/supabase-client.js";
// @build:imports-end

function safeError(err) {
  if (!err) return "unknown";
  return String(err.message || err).slice(0, 400);
}

function logWorkerError(event = {}) {
  const record = {
    level: "error",
    event: String(event.event || "worker_error").slice(0, 80),
    path: String(event.path || "").slice(0, 240),
    method: String(event.method || "").slice(0, 16),
    label: String(event.label || "").slice(0, 120),
    trace_id: String(event.trace_id || "").slice(0, 120),
    error: safeError(event.error),
  };
  console.error(JSON.stringify(record));
}

function isUniqueConstraintError(err) {
  return /(?:Supabase\s+409|\b23505\b|duplicate key|unique constraint)/i.test(safeError(err));
}

// V22.9.156 Codex 재검토(P2): 저장소 호출(data/supabase-client.js 의 supabase())이 던진 ‘Supabase <상태>: <본문>’ 오류에서 PostgREST 본문의 code
// (SQLSTATE — DB 함수의 raise exception 은 P0001, uuid 칸의 형 변환 오류는 22P02)와 message 만 꺼낸다. details·hint 는 돌려주지 않는다(기록 원문이 들어갈
// 수 있다 — 오류를 이름으로 가르는 곳이 그 글자에 속지 않게). 그 꼴이 아니거나 본문이 JSON 객체가 아니면(500자에서 잘린 본문 포함) null.
function supabaseErrorBodyV229156(err) {
  const match = /^Supabase (\d{3}): ([\s\S]*)$/.exec(String(err?.message || ""));
  if (!match) return null;
  let body = null;
  try { body = JSON.parse(match[2]); } catch (_) { return null; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  return { status: Number(match[1]), code: typeof body.code === "string" ? body.code : "", message: typeof body.message === "string" ? body.message : "" };
}

function isOperationLockRpcUnavailable(err) {
  return /(?:Supabase\s+404|\bPGRST202\b|\b42883\b|schema cache|function\s+.*accountbook_(?:claim|release)_operation.*does not exist|could not find.*accountbook_(?:claim|release)_operation)/i.test(safeError(err));
}

async function withOperationMutex(rawKey, task, options = {}) {
  const key = String(rawKey || "operation").slice(0, 300);
  const previous = AB_OPERATION_MUTEXES.get(key) || Promise.resolve();
  let releaseGate;
  const gate = new Promise((resolve) => { releaseGate = resolve; });
  const tail = previous.catch(() => {}).then(() => gate);
  AB_OPERATION_MUTEXES.set(key, tail);
  await previous.catch(() => {});
  try {
    return await task();
  } finally {
    const release = () => { releaseGate(); if (AB_OPERATION_MUTEXES.get(key) === tail) AB_OPERATION_MUTEXES.delete(key); };
    if (options.deferRelease) await options.deferRelease(release);
    else release();
  }
}

function operationLeaseOwner(prefix = "worker") {
  const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : randomHex(16);
  return `${String(prefix || "worker").slice(0, 40)}:${id}`.slice(0, 180);
}

async function claimOperationLease(env, { key, owner = operationLeaseOwner(), leaseSeconds = 600 } = {}) {
  const operationKey = String(key || "").trim().slice(0, 180);
  const cleanOwner = String(owner || operationLeaseOwner()).trim().slice(0, 180);
  const seconds = Math.round(boundedRuntimeNumber(leaseSeconds, 600, 15, 3600));
  if (!operationKey) throw new Error("operation lease key is required");
  try {
    const result = await supabase(env, "/rest/v1/rpc/accountbook_claim_operation", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ p_key: operationKey, p_owner: cleanOwner, p_lease_seconds: seconds }),
    });
    const record = Array.isArray(result) ? result[0] : result;
    const acquired = record === true || record?.acquired === true || record?.acquired === "true";
    return { acquired, mode: "database", key: operationKey, owner: cleanOwner, locked_until: record?.locked_until || "" };
  } catch (err) {
    if (!isOperationLockRpcUnavailable(err)) throw err;
    rememberOpsEvent({ kind: "operation_lock_unavailable", severity: "error", path: "/rest/v1/rpc/accountbook_claim_operation", method: "POST", detail: operationKey });
    throw new Error("database operation lease is unavailable");
  }
}

async function releaseOperationLease(env, lease = {}) {
  if (!lease?.acquired || !lease.key || !lease.owner) return false;
  try {
    await supabase(env, "/rest/v1/rpc/accountbook_release_operation", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ p_key: lease.key, p_owner: lease.owner }),
    });
    return true;
  } catch (err) {
    rememberOpsEvent({ kind: "operation_lock_release_failed", severity: "warn", path: "/rest/v1/rpc/accountbook_release_operation", method: "POST", detail: `${lease.key}:${safeError(err)}` });
    return false;
  }
}

// V22.9.100 K-1: enqueue callables, never already-started database promises.
// Synchronous callers retain the old cleanup-before-return contract.
// V22.9.181 첫 기록 고침: held = 앞선 선택 작업(계정 별칭·이력 등)이 이 작업의 몫(cost)을 남겨 두어야 하는 작업이다(확인된 저장 표식 지우기 — transaction-save.js). critical 과 달리
// 자기 차례에는 뒤에 남은 필수 작업(잠금 해제)의 몫을 쓰지 않는다. 예전에는 표식 지우기가 ‘3회짜리 선택 작업’ 이라, 요청이 한도에 가까운 새 1:1 사용자의 첫 기록에서 별칭 저장이 먼저
// 여유를 쓰면 지우기가 건너뛰어졌다 — 표식이 남아 그 기록을 고치거나 지운 뒤의 다음 기록이 10분 동안 거절됐다. 필수로 올리면 거꾸로 마지막 잠금 해제 몫을 먹는다.
async function deferKakaoAfterReply(env, job, { cost = 3, critical = false, held = false } = {}) {
  const request = env?.__AB_KAKAO_REQUEST;
  if (request?.enabled) { request.afterReply.push({ job, cost, critical, held }); return; }
  await job();
}

// V22.9.181: 아직 돌지 않은 뒤 작업 가운데 꼭 남겨 두어야 하는 DB 호출 수(잠금 해제 + 표식 지우기). 답 직전에 하는 선택적인 쓰기(관제 이용 집계 — ops-telemetry.js)가 이 몫을 먹지 않게 본다.
function kakaoAfterReplyReserveV229181(queue = []) {
  return (Array.isArray(queue) ? queue : []).reduce((sum, item) => sum + (item?.critical || item?.held ? Number(item.cost || 0) : 0), 0);
}

async function runKakaoAfterReply(env) {
  // A task turn lets the response travel through the router before any cleanup
  // fetch starts; Promise.resolve() alone only adds another microtask.
  await new Promise(resolve => setTimeout(resolve, 0));
  const queue = env?.__AB_KAKAO_REQUEST?.afterReply || [];
  while (queue.length) {
    const { job, cost, critical, held } = queue.shift();
    const reserved = kakaoAfterReplyReserveV229181(queue);
    if (!hasDatabaseRoom(env, cost + (critical ? 0 : reserved))) {
      // V22.9.181: 표식 지우기를 건너뛰면 다음 기록이 막힐 수 있으므로 까닭을 남긴다(글·번호 없음 — 쓴 호출 수만).
      if (held) rememberOpsEvent({ kind: "kakao_after_reply_skipped", severity: "warn", path: "/skill", method: "POST", detail: `held:${cost} used:${Number(env?.__AB_DB_BUDGET?.used || 0)} reserved:${reserved}` });
      continue;
    }
    const budget = env?.__AB_DB_BUDGET;
    if (budget && !critical) {
      budget.reserved = Number(budget.reserved || 0) + reserved;
      budget.afterReplyDepth = Number(budget.afterReplyDepth || 0) + 1;
    }
    try { await job(); }
    catch (err) { rememberOpsEvent({ kind: "kakao_after_reply_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) }); }
    finally {
      if (budget && !critical) {
        budget.reserved -= reserved;
        budget.afterReplyDepth -= 1;
      }
    }
  }
}

async function finishKakaoMessageLeases(env) {
  const leases = env?.__AB_KAKAO_REQUEST?.messageLeases || [];
  for (const pending of leases.splice(0)) {
    await deferKakaoAfterReply(env, async () => {
      const lease = await pending.catch(() => null);
      if (lease?.acquired) await releaseOperationLease(env, lease);
    }, { cost: 1, critical: true });
  }
}

function settingsDataError(kind = "settings", reason = "invalid") {
  const error = new Error(`${String(kind || "settings").replace(/[^a-z0-9_:-]/gi, "_")}_settings_${reason}`);
  error.name = "SettingsDataError";
  error.code = "settings_data_invalid";
  return error;
}

function parseStrictSettingsObject(value, kind = "settings") {
  if (value === undefined || value === null || value === "") return {};
  let parsed = value;
  if (typeof parsed === "string") {
    try { parsed = JSON.parse(parsed); }
    catch (_) { throw settingsDataError(kind, "malformed_json"); }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw settingsDataError(kind, "invalid_shape");
  return parsed;
}

function parseStrictSettingsArray(value, kind = "settings", options = {}) {
  if (value === undefined || value === null || value === "") return [];
  let parsed = value;
  if (typeof parsed === "string") {
    try { parsed = JSON.parse(parsed); }
    catch (_) { throw settingsDataError(kind, "malformed_json"); }
  }
  if (options.allowItemsObject === true && parsed && !Array.isArray(parsed) && Array.isArray(parsed.items)) parsed = parsed.items;
  if (!Array.isArray(parsed)) throw settingsDataError(kind, "invalid_shape");
  return parsed;
}

function assertSettingsLeaseFresh(lease = {}) {
  const expiry = Date.parse(String(lease?.locked_until || ""));
  if (!Number.isFinite(expiry) || expiry <= Date.now() + 1000) throw new Error("settings_rmw_lease_expired");
}

async function householdExistsForSettingsMutation(env, householdId = "") {
  const hid = String(householdId || "").trim();
  if (!hid) return false;
  const rows = await supabase(env, `/rest/v1/households?id=eq.${encodeURIComponent(hid)}&select=id&limit=1`, { method: "GET" }) || [];
  return !!rows[0];
}

async function withSettingsRmwLease(env, lockKey = "", task, options = {}) {
  const key = String(lockKey || "").trim().slice(0, 180);
  if (!key) throw new Error("settings_rmw_key_required");
  const runWithDatabaseLease = async () => {
    const budget = env?.__AB_DB_BUDGET;
    // Optional background work must protect this lease's release as well as
    // releases already queued by the response path. Nested leases add one each.
    const reserveRelease = Number(budget?.afterReplyDepth || 0) > 0 && options.releaseMode !== "defer";
    if (reserveRelease) budget.reserved = Number(budget.reserved || 0) + 1;
    let lease;
    // V22.9.158 (Codex 재검토 P1): 부르는 쪽이 켠 길(정산 이력 줄에 쓰는 네 길 — keepLeaseOnError 를 넘긴 곳)만. 작업이 던진 오류를 그 함수가 참으로 보면(이력
    // 쓰기를 보낸 뒤 결과를 모름) 이 잠금을 풀지 않고 시한(locked_until — 잡을 때 90초)에 맡긴다. 같은 잠금을 쓰는 가계부 지우기가 그동안 ‘바쁨’ 이 되어, 늦게
    // 도착한 이력 넣기가 지우기보다 먼저 반영된다(지운 가계부에 이력 줄이 다시 생기지 않는다). 선택지가 없는 다른 모든 사용처는 예전과 같다(풀기·호출 수·오류).
    let keepLease = false;
    try {
      lease = await claimOperationLease(env, { key, owner: operationLeaseOwner("settings-rmw"), leaseSeconds: 90 });
      if (!lease.acquired) throw new Error("settings_rmw_busy");
      assertSettingsLeaseFresh(lease);
      const hid = String(options.householdId || "").trim();
      if (hid && !(await householdExistsForSettingsMutation(env, hid))) {
        if (options.missingHousehold === "noop") return options.missingResult;
        throw new Error("settings_rmw_household_missing");
      }
      return await task({ lease, assertFresh: () => assertSettingsLeaseFresh(lease) });
    } catch (err) {
      if (lease?.acquired && typeof options.keepLeaseOnError === "function") {
        try { keepLease = options.keepLeaseOnError(err) === true; } catch (_) { keepLease = false; }
      }
      throw err;
    } finally {
      // Return only this scope's slot before dispatching its release. Generic
      // release RPCs have no exemption from other scopes' reservations.
      if (reserveRelease) budget.reserved -= 1;
      if (lease?.acquired && keepLease) {
        rememberOpsEvent({ kind: "settings_rmw_lease_kept", severity: "warn", path: "/rest/v1/rpc/accountbook_release_operation", method: "POST", detail: `${key}:until ${lease.locked_until || "?"}` });
      } else if (lease?.acquired) {
        if (options.releaseMode === "defer") await deferKakaoAfterReply(env, () => releaseOperationLease(env, lease), { cost: 1, critical: true });
        else if (!(await releaseOperationLease(env, lease)) && reserveRelease) throw new Error("settings_rmw_release_failed");
      }
    }
  };
  const mutexOptions = options.releaseMode === "defer" && env?.__AB_KAKAO_REQUEST?.enabled
    ? { deferRelease: release => deferKakaoAfterReply(env, release, { cost: 0, critical: true }) } : {};
  return options.localMutex === false ? runWithDatabaseLease() : withOperationMutex(key, runWithDatabaseLease, mutexOptions);
}

function withHouseholdDatabaseLease(env, householdId = "", task, options = {}) {
  const hid = String(householdId || "").trim();
  if (!hid) throw new Error("household_id_required");
  return withSettingsRmwLease(env, `household-settings-rmw:${hid}`, task, { ...options, householdId: hid, localMutex: false });
}

function withHouseholdSettingsRmw(env, householdId = "", task, options = {}) {
  const hid = String(householdId || "").trim();
  if (!hid) throw new Error("household_id_required");
  return withSettingsRmwLease(env, `household-settings-rmw:${hid}`, task, { ...options, householdId: hid });
}

function withGlobalIdentitySettingsRmw(env, task) {
  return withSettingsRmwLease(env, "settings-rmw:user_identity_links", task);
}
// @build:exports-start
export {
  assertSettingsLeaseFresh, claimOperationLease, deferKakaoAfterReply, finishKakaoMessageLeases,
  isUniqueConstraintError, kakaoAfterReplyReserveV229181, logWorkerError, operationLeaseOwner,
  parseStrictSettingsArray, parseStrictSettingsObject, releaseOperationLease, runKakaoAfterReply,
  safeError, settingsDataError, supabaseErrorBodyV229156, withGlobalIdentitySettingsRmw,
  withHouseholdDatabaseLease, withHouseholdSettingsRmw, withOperationMutex, withSettingsRmwLease,
};
// @build:exports-end
