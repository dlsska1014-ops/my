#!/usr/bin/env node
// Uploads src/index.js as a new Cloudflare Worker version, compares the stored version with the
// version serving traffic, and promotes it only when asked. It replaces pasting 3 MB into the
// dashboard editor and keeps the manual procedure: save a version, compare, promote.
//
//   node tools/deploy-worker-version.mjs --dry-run [--state <live-*.json>]   no network at all
//   node tools/deploy-worker-version.mjs                                    upload and compare; never deploys
//   node tools/deploy-worker-version.mjs --promote <version-id>             after approval: compare again, deploy 100%, verify
//   node tools/deploy-worker-version.mjs --rollback <version-id>            deploy an earlier version 100%, verify
//
// Options: --script <name> (kakao-accountbook), --origin <https origin> (https://malhaebook.com),
// --legacy-origin <https origin> (passed to the public checks), --out-dir <dir> (output/deploy),
// --skip-public-checks, --allow-pre-seoul-db (rollback only: see the rollback floor below).
// Environment, never written to files or logs: CLOUDFLARE_API_TOKEN (Workers Scripts Write, this
// account only, with an expiry) and CLOUDFLARE_ACCOUNT_ID or CF_ACCOUNT_ID.
//
// Rules, in the order they apply:
// - Upload and promote require no uncommitted tracked changes, src/index.js equal to the
//   src/modules build, and VERSION.txt, package.json and APP_VERSION agreeing. Rollback deploys
//   old code and skips these.
// - The live deployment must send 100% of traffic to one version (no gradual rollout).
// - The live version must list at least one binding. Every binding is sent as
//   {"type":"inherit","version_id":"latest"} with bindings_inherit=strict, so a binding that
//   cannot be inherited fails the upload instead of being dropped. The Versions API accepts only
//   the literal "latest" there (a version id is refused with 10057; first real run, 2026-10-09),
//   and "latest" is the newest uploaded version, not necessarily the deployed one. So the upload
//   first requires the newest version to be the live version, or a version this script uploaded
//   while that same version was live (its local upload record says so); otherwise it refuses.
//   compatibility_date, compatibility_flags and usage_model are copied from the live version;
//   Durable Object exports or migrations are refused (this Worker has none).
// - The stored version is read back; its bindings, script_runtime and handlers must deep-equal
//   those of the live version, otherwise nothing may be promoted. named_handlers is the one list
//   that follows the code: Cloudflare writes every named export of the module there (a function as
//   ["class"], an object as its keys), so a release that adds or drops an export changes it. First
//   seen 2026-11-15: V22.9.123 added one test export (120 → 121) and its upload refused itself.
//   A stored list that differs from the live one passes only when it equals, entry for entry, the
//   list derived from the local src/index.js. The change is printed and recorded (export_change),
//   and --promote requires the same change again; any other difference in the list still refuses.
//   --rollback compares bindings, script_runtime and handlers the same way but not named_handlers:
//   its target is other code, so after such a release the previous version's list differs by
//   design. That difference is printed and recorded, never a reason to refuse the rollback.
// - The read-back GET right after the save can return HTTP 404 for a while (100146, version not found:
//   2026-11-22 and 2026-12-18, readable again minutes later). The upload writes its record before
//   reading (marked as not yet compared, so --promote refuses it), retries only a 404 at
//   READ_BACK_DELAYS_MS (5 minutes in all), then overwrites the record with the comparison. If the
//   version still cannot be read, the record says so and the run stops: that version is never
//   promoted, and running the same upload again uploads a new version, which is compared as usual.
// - Inherit source race (Codex review, 2026-12-19): if another version is saved between the list
//   read and the POST, "latest" resolves to that version and its Secrets cannot be compared. After
//   the read-back the version list must show the new version directly above the version it was
//   meant to inherit from; --promote checks the same again. An upload that relies on recorded
//   uploads requires every version above the live one to be such an upload, each directly above
//   its recorded source (re-review: checking only the newest one missed an older bad link).
//   GET /versions returns 10 versions a page, so the next pages are read when the version sought
//   is the last one on a page or not found yet. --rollback refuses a version whose upload record
//   says it was never compared or failed, and, when the record carries the after-upload check, a
//   version that does not sit directly above its recorded source.
// - This upload endpoint accepts only "latest" for an inherit binding (a version id fails with
//   10057); inheriting from a named version needs the beta Workers versions API, not used here.
// - --promote needs the record written by the upload run for that version id, with the same
//   SHA-256 as the current src/index.js, the same commit and an unchanged server etag. No API
//   returns the source of a stored version, so the bytes are proven again after promotion.
// - After promotion the active deployment must be that version at 100%, the deployed script
//   (content/v2) must hash to the local SHA-256, and /health must report APP_VERSION in
//   HEALTH_CONSECUTIVE responses in a row (a mismatch restarts the count). Only then do the public
//   checks (tools/verify-deployment-v22920.mjs) run, and they must pass. The output names the
//   version that was live before only as a record ("되돌리기 대상(기록만): <id>"), never as a runnable
//   rollback command (rule since the 2026-10-19 incident, where a printed example was run as is);
//   the script never rolls back, retries a write or uses force on its own.
// - --rollback refuses a target older than the Seoul database cutover of this Worker (ROLLBACK_FLOORS:
//   version #333 ac5f2a4b…, created 2026-11-05 19:07 KST). Older versions carry the Secrets of the old
//   Sydney Supabase project, which is being paused, so deploying one takes the whole service down. The
//   version number and created_on from GET /versions/<id> decide; if neither can be read the rollback is
//   refused too. --allow-pre-seoul-db overrides this on purpose. After a rollback /health must stay
//   alive and /ready must answer ok READY_CONSECUTIVE times in a row (it checks the tables and
//   functions, which /health does not). The APP_VERSION that /health reported before the rollback is
//   recorded first; afterwards only responses with a different version count. A /ready answer reused
//   from an instance cache (cached:true) counts as not ready when it is not ok, counts as ok only when
//   its checked_at is later than the deployment request, and otherwise is not counted (the tool waits
//   for that cache to expire). When /health still reports only the pre-rollback APP_VERSION (a version
//   with the same APP_VERSION, e.g. one that only changed variables or Secrets), the responses cannot
//   tell the versions apart: that is a warning, not a failure, and /health liveness and /ready run
//   without the version filter and decide the exit code. The warning names the active version id that
//   the deployments API reported after the rollback, which is the evidence to check.
// - Snapshots go to <out-dir>/<APP_VERSION>/ (untracked). Binding fields other than identifiers
//   are stored as SHA-256 digests; the API never returns Secret values.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildFromModulesRoot, sha256 } from "./build-worker.mjs";

export const DEFAULT_SCRIPT = "kakao-accountbook";
export const DEFAULT_ORIGIN = "https://malhaebook.com";
export const DEFAULT_OUT_DIR = "output/deploy";
export const API_BASE = "https://api.cloudflare.com/client/v4";
export const MAIN_MODULE = "index.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ACCOUNT_ID = /^[0-9a-f]{32}$/;
const USAGE = [
  "usage: node tools/deploy-worker-version.mjs [--dry-run [--state <file>] | --promote <version-id> | --rollback <version-id> [--allow-pre-seoul-db]]",
  "         [--script <name>] [--origin <https-origin>] [--legacy-origin <https-origin>] [--out-dir <dir>] [--skip-public-checks]",
].join("\n");

// V22.9.118 O-4: 되돌리기 하한. 이 Worker 의 서울 DB 전환 버전(2026-11-05 19:07 KST 업로드, 새 Supabase Secret 두 개)보다 앞선 버전은
// 옛(시드니) Supabase 프로젝트의 Secret 을 담고 있다. 옛 프로젝트를 멈춘 뒤 그 버전으로 내리면 모든 DB 요청이 실패한다(전면 장애).
// created_on 은 실제 업로드 기록(review-artifacts/supabase-seoul-migration/cutover-2026-11-05/upload-ac5f2a4b-….json)의 값이다.
export const ROLLBACK_FLOOR_OVERRIDE = "--allow-pre-seoul-db";
export const ROLLBACK_FLOORS = Object.freeze({
  "kakao-accountbook": Object.freeze({ versionId: "ac5f2a4b-de71-46a5-94cc-92b1743a3d8b", number: 333, createdOn: "2026-11-05T10:07:18.932265Z", label: "서울 DB 전환 버전(#333, 2026-11-05 19:07 KST)" }),
});

export class UsageError extends Error {}

function httpsOrigin(value, name) {
  let url;
  try { url = new URL(value); } catch { throw new UsageError(`${name}: URL 이 아닙니다: ${value}`); }
  if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
    throw new UsageError(`${name}: 경로·쿼리·자격 증명이 없는 https origin 이어야 합니다: ${value}`);
  }
  return url.origin;
}

export function parseArgs(argv) {
  const options = { mode: "upload", versionId: null, state: null, script: DEFAULT_SCRIPT, origin: DEFAULT_ORIGIN, legacyOrigin: null, outDir: DEFAULT_OUT_DIR, publicChecks: true, allowPreSeoulDb: false };
  const modes = [];
  const valueAt = (i) => {
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) throw new UsageError(`${argv[i]} 에 값이 필요합니다\n${USAGE}`);
    return next;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") modes.push("dry-run");
    else if (arg === "--skip-public-checks") options.publicChecks = false;
    else if (arg === ROLLBACK_FLOOR_OVERRIDE) options.allowPreSeoulDb = true;
    else if (arg === "--promote" || arg === "--rollback") { modes.push(arg.slice(2)); options.versionId = valueAt(i); i += 1; }
    else if (arg === "--state") { options.state = valueAt(i); i += 1; }
    else if (arg === "--script") { options.script = valueAt(i); i += 1; }
    else if (arg === "--origin") { options.origin = valueAt(i); i += 1; }
    else if (arg === "--legacy-origin") { options.legacyOrigin = valueAt(i); i += 1; }
    else if (arg === "--out-dir") { options.outDir = valueAt(i); i += 1; }
    else throw new UsageError(`알 수 없는 인자: ${arg}\n${USAGE}`);
  }
  if (modes.length > 1) throw new UsageError(`--dry-run, --promote, --rollback 중 하나만 씁니다\n${USAGE}`);
  if (modes.length === 1) options.mode = modes[0];
  if (options.state && options.mode !== "dry-run") throw new UsageError("--state 는 --dry-run 에서만 씁니다");
  if (options.allowPreSeoulDb && options.mode !== "rollback") throw new UsageError(`${ROLLBACK_FLOOR_OVERRIDE} 는 --rollback 에서만 씁니다`);
  if (options.versionId && !UUID.test(options.versionId)) throw new UsageError(`버전 ID 형식이 아닙니다: ${options.versionId}`);
  if (!/^[a-z0-9-]+$/.test(options.script)) throw new UsageError(`Worker 이름 형식이 아닙니다: ${options.script}`);
  options.origin = httpsOrigin(options.origin, "--origin");
  if (options.legacyOrigin) options.legacyOrigin = httpsOrigin(options.legacyOrigin, "--legacy-origin");
  return options;
}

export function readCredentials(env) {
  const token = String(env.CLOUDFLARE_API_TOKEN || "");
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID || env.CF_ACCOUNT_ID || "");
  const problems = [];
  if (!token || !/^[!-~]+$/.test(token)) problems.push("CLOUDFLARE_API_TOKEN 환경변수가 없거나 형식이 이상합니다");
  if (!ACCOUNT_ID.test(accountId)) problems.push("CLOUDFLARE_ACCOUNT_ID(또는 CF_ACCOUNT_ID) 환경변수가 32자리 계정 ID 가 아닙니다");
  if (problems.length) throw new UsageError(problems.join("\n"));
  return { token, accountId };
}

export function readLocalRelease(root, readFile = readFileSync) {
  const sourceBytes = readFile(resolve(root, "src/index.js"));
  const appVersion = (sourceBytes.toString("utf8").match(/const APP_VERSION = "([^"]+)"/) || [])[1] || null;
  return {
    sourceBytes,
    sha256: sha256(sourceBytes),
    bytes: sourceBytes.length,
    appVersion,
    versionTxt: String(readFile(resolve(root, "VERSION.txt"), "utf8")).trim(),
    pkgVersion: JSON.parse(readFile(resolve(root, "package.json"), "utf8")).version,
  };
}

export function checkPreconditions({ trackedChanges, local, builtSha256 }) {
  const problems = [];
  if (trackedChanges.length) problems.push(`커밋되지 않은 추적 파일 변경이 있습니다: ${trackedChanges.slice(0, 5).join(", ")}`);
  if (builtSha256 !== local.sha256) problems.push("src/index.js 가 src/modules 빌드 결과와 다릅니다 (npm run build:worker 후 커밋)");
  if (!local.appVersion) problems.push("src/index.js 에서 APP_VERSION 을 찾지 못했습니다");
  else {
    if (local.versionTxt !== local.appVersion) problems.push(`VERSION.txt(${local.versionTxt}) 와 APP_VERSION(${local.appVersion}) 이 다릅니다`);
    const numeric = local.appVersion.replace(/^V/, "").split("-")[0];
    if (local.pkgVersion !== numeric) problems.push(`package.json version(${local.pkgVersion}) 이 APP_VERSION 의 숫자 ${numeric} 와 다릅니다`);
  }
  return problems;
}

export function createCloudflareClient({ fetch, token, accountId, script }) {
  const base = `${API_BASE}/accounts/${accountId}/workers/scripts/${script}`;
  async function call(method, path, { body, json, timeoutMs = 30000, raw = false } = {}) {
    const init = { method, headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeoutMs) };
    if (json !== undefined) { init.headers["content-type"] = "application/json"; init.body = JSON.stringify(json); }
    if (body !== undefined) init.body = body;
    const response = await fetch(`${base}${path}`, init);
    if (raw) return response;
    // 2026-12-19: 오류에 HTTP 상태를 붙인다(status). 저장 직후 읽기는 404 일 때만 다시 읽는다(readBackVersion).
    let envelope;
    try { envelope = await response.json(); } catch { throw Object.assign(new Error(`${method} ${path}: HTTP ${response.status}, JSON 이 아닌 응답`), { status: response.status, codes: [] }); }
    if (!response.ok || !envelope || envelope.success !== true) {
      // 2026-12-19 (Codex 검토 P3): errors 가 배열이 아닌 응답에서도 상태는 남긴다. codes = Cloudflare 오류 코드(정수만).
      const list = Array.isArray(envelope?.errors) ? envelope.errors : [];
      const errors = list.map((e) => `${e?.code}: ${e?.message}`).join("; ") || "오류 내용 없음";
      throw Object.assign(new Error(`${method} ${path}: HTTP ${response.status} — ${errors}`), { status: response.status, codes: list.map((e) => e?.code).filter((code) => Number.isInteger(code)) });
    }
    return envelope.result;
  }
  return {
    listDeployments: async () => (await call("GET", "/deployments"))?.deployments ?? [],
    // 2026-12-19 (Codex 재검토 P2): 한 쪽에 10개(API 참조 — page 기본 1, per_page 기본 10). 첫 쪽은 예전과 같은 요청이다.
    listVersions: async (page = 1) => (await call("GET", page > 1 ? `/versions?page=${page}` : "/versions"))?.items,
    getVersion: (versionId) => call("GET", `/versions/${versionId}`),
    uploadVersion: (form) => call("POST", "/versions?bindings_inherit=strict", { body: form, timeoutMs: 120000 }),
    createDeployment: (payload) => call("POST", "/deployments", { json: payload }),
    getContent: () => call("GET", "/content/v2", { raw: true, timeoutMs: 60000 }),
  };
}

export function liveVersionOf(deployments) {
  const active = deployments[0];
  if (!active) throw new Error("현재 배포를 찾지 못했습니다");
  const versions = active.versions || [];
  if (versions.length !== 1 || Number(versions[0].percentage) !== 100 || !UUID.test(String(versions[0].version_id))) {
    throw new Error(`현재 배포 ${active.id} 가 버전 하나에 100% 가 아닙니다(점진 배포 중). 대시보드에서 먼저 정리합니다`);
  }
  return { deploymentId: active.id, versionId: versions[0].version_id };
}

// GET /versions lists the newest version first (API reference: "The first version in the list is
// the latest version"). A list that does not look like that is not taken as an answer.
export function latestVersionIdOf(items) {
  const id = Array.isArray(items) ? items[0]?.id : undefined;
  if (!UUID.test(String(id))) throw new Error("버전 목록에서 최신 버전을 읽지 못했습니다. 업로드하지 않습니다");
  return id;
}

// 2026-12-19 (Codex 재검토 P2): GET /versions 는 한 쪽에 10개를 준다. 찾는 버전이 그 쪽 끝이면 바로 아래 버전은 다음 쪽에 있고, 그사이 버전이
// 여럿 저장됐으면 찾는 버전이 첫 쪽에 없다. 첫 쪽(first)에 이어, until(items) 가 참이 되거나, 쪽이 덜 찼거나, 이미 받은 버전이 다시 오거나(쪽 번호를
// 받지 않는 답), 모두 maxPages 쪽을 읽을 때까지 다음 쪽을 읽는다. 첫 쪽만으로 되면 요청을 더 보내지 않는다.
export const VERSION_PAGE_SIZE = 10;
export const VERSION_LIST_MAX_PAGES = 10;
export async function moreVersionPages(listVersions, first, until, maxPages = VERSION_LIST_MAX_PAGES) {
  const items = Array.isArray(first) ? [...first] : [];
  let size = items.length;
  for (let page = 2; page <= maxPages && size >= VERSION_PAGE_SIZE && !until(items); page += 1) {
    const batch = await listVersions(page);
    if (!Array.isArray(batch) || !batch.length || items.some((item) => item?.id === batch[0]?.id)) break;
    items.push(...batch);
    size = batch.length;
  }
  return items;
}

// 목록에서 그 버전 바로 아래 버전의 id. 목록에 없으면 undefined, 맨 끝이면 null.
export function belowInList(items, versionId) {
  const at = Array.isArray(items) ? items.findIndex((item) => item?.id === versionId) : -1;
  if (at < 0) return undefined;
  return typeof items[at + 1]?.id === "string" ? items[at + 1].id : null;
}
// 그 버전과 바로 아래 버전이 모두 보이면 참 — 다음 쪽을 더 읽을 까닭이 없다.
const seesBelow = (versionId) => (items) => typeof belowInList(items, versionId) === "string";

// inherit "latest" copies every binding, Secret values included, from the newest version. That is
// the live configuration only when the newest version is the live one, or when every version above
// the live one is an upload of this script, made while the same version was live and saved directly
// above the version it inherited from (so each inherited from the one below it, back to the live one).
// items = GET /versions, newest first, read far enough to reach the live version; recordOf(id) = the
// upload record of that version or null.
// 2026-12-19 (Codex 검토 P1): 목록을 읽은 뒤 저장하기 전에 다른 버전이 끼면 inherit latest 는 그 버전에서 이어받는다(Secret 값은 API 로 견줄 수 없다).
// 대조하지 못한 기록(저장 직후 읽기 404)을 근거로 다시 올릴 때도 이것으로 출처를 본다 — 예전에 손으로 돌리던 완료 스크립트가 보던 ‘맨 위 = 그 버전,
// 바로 아래 = 출처’ 와 같다. 재검토 P1: 맨 위 하나만 보면 그 아래 업로드가 다른 버전에서 이어받은 것을 놓친다(예전 도구가 올린 기록이 섞일 때) —
// 현재 배포 버전까지 모든 칸을 본다.
export function inheritSourceCheck({ liveVersionId, items, recordOf, script }) {
  const list = Array.isArray(items) ? items : [];
  const latestVersionId = list[0]?.id;
  if (latestVersionId === liveVersionId) return { ok: true, basis: "live", chain: [] };
  const chain = [];
  for (let at = 0; at < list.length; at += 1) {
    const id = list[at]?.id;
    if (id === liveVersionId) return { ok: true, basis: "recorded-upload", chain };
    const record = recordOf(id);
    if (!(record?.mode === "upload" && record?.uploaded?.version_id === id && record?.live?.version_id === liveVersionId && record?.script === script)) {
      return { ok: false, reason: at === 0
        ? `최신 버전 ${id} 이 현재 배포 버전 ${liveVersionId} 가 아닙니다. inherit 는 최신 버전의 바인딩·Secret 을 이어받으므로 업로드하지 않습니다. 대시보드에서 최신 버전이 무엇인지 확인합니다`
        : `최신 버전 ${latestVersionId} 아래의 버전 ${id} 이 현재 배포 버전 ${liveVersionId} 도, 이 스크립트가 그 버전에서 올린 버전도 아닙니다. 그 위의 업로드가 그 버전의 바인딩·Secret 을 이어받았을 수 있어 업로드하지 않습니다. 대시보드에서 그 버전이 무엇인지 확인합니다` };
    }
    if (at + 1 >= list.length) break;
    const below = typeof list[at + 1]?.id === "string" ? list[at + 1].id : null;
    if (below !== (record.inherit?.latest_version_id ?? null)) {
      return { ok: false, reason: `버전 ${id} 은 이 스크립트가 올린 버전이지만, 그 바로 아래 버전 ${below ?? "(없음)"} 이 그 업로드가 이어받기로 한 버전 ${record.inherit?.latest_version_id ?? "(기록 없음)"} 이 아닙니다. 그사이 다른 버전이 저장돼 그 바인딩·Secret 을 이어받았을 수 있어 업로드하지 않습니다. 대시보드에서 그 버전이 무엇인지 확인합니다` };
    }
    chain.push(id);
  }
  return { ok: false, reason: `버전 목록 앞쪽(${list.length}개)에서 최신 버전 ${latestVersionId ?? "(없음)"} 부터 현재 배포 버전 ${liveVersionId} 까지 이어지는 것을 확인하지 못해 업로드하지 않습니다. 대시보드에서 버전 목록을 확인합니다` };
}

// Key-sorted JSON, so two objects with the same content compare equal regardless of key order.
// 2026-12-19 (V22.9.177 업로드 뒤): 저장(POST /versions)이 새 버전 id 를 돌려준 바로 뒤의 GET /versions/<id> 가
// HTTP 404(100146 — 버전을 찾지 못함)로 돌아온 일이 두 번 있었다(2026-11-22 V22.9.138, 2026-12-18 V22.9.177). 두 번 모두
// 몇 분 뒤에는 같은 GET 이 읽혔다(Cloudflare 쪽 반영이 늦음). 그래서 404 일 때만 아래 간격으로 다시 읽는다(모두 5분).
// 다른 오류는 다시 읽지 않는다.
export const READ_BACK_DELAYS_MS = Object.freeze([5000, 10000, 15000, 30000, 60000, 60000, 60000, 60000]);

export async function readBackVersion({ getVersion, versionId, sleep, log, delays = READ_BACK_DELAYS_MS }) {
  let waited = 0;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return { version: await getVersion(versionId), attempts: attempt, waited_ms: waited };
    } catch (error) {
      if (error?.status !== 404 || attempt > delays.length) {
        throw Object.assign(error instanceof Error ? error : new Error(String(error)), { readBack: { attempts: attempt, waited_ms: waited } });
      }
      const ms = delays[attempt - 1];
      log(`저장한 버전 ${versionId} 을 아직 읽지 못했습니다(HTTP 404 — Cloudflare 쪽 반영이 늦을 때 생깁니다). ${ms / 1000}초 뒤 다시 읽습니다(${attempt}/${delays.length}) — 이 창을 닫지 말고 기다려 주세요.`);
      await sleep(ms);
      waited += ms;
    }
  }
}

// 2026-12-19 (Codex 검토 P2): ‘대조 못 함’ 기록과 그 안내에는 서버가 보낸 오류 글을 옮기지 않는다 — HTTP 상태와 Cloudflare 오류 코드만.
export function readBackErrorSummary(error) {
  if (Number.isInteger(error?.status)) {
    const codes = Array.isArray(error.codes) ? error.codes.filter((code) => Number.isInteger(code)) : [];
    return `HTTP ${error.status}${codes.length ? ` — 오류 코드 ${codes.join(", ")}` : ""}`;
  }
  return `HTTP 응답 없음(${typeof error?.name === "string" && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : "Error"})`;
}

// 2026-12-19 (Codex 검토 P2): 안내하는 다음 명령에는 처음 쓴 옵션 가운데 기본값이 아닌 것을 그대로 붙인다(--out-dir 이 빠지면 기록을 못 찾고,
// --script 가 빠지면 다른 Worker 에 올린다). 승격 뒤 확인 주소(--origin·--legacy-origin)도 붙인다 — 재검토 P2: 다시 올리라는 업로드 명령에서
// 빠지면 그 업로드가 알려 주는 승격 명령에서도 빠졌다. 공개 검사를 건너뛰는 --skip-public-checks 는 옮기지 않는다(안전 확인을 건너뛸지는 승격할 때
// 사람이 따로 정한다). 재검토 P3: PowerShell 에 붙여 넣는 명령이라 빈칸·$ 같은 글자가 든 값은 작은따옴표로 감싼다(큰따옴표 안의 $이름 은 바뀌어 읽힌다).
export function commandLine(options, extra = []) {
  const parts = ["node", "tools/deploy-worker-version.mjs", ...extra];
  const add = (flag, value) => parts.push(flag, /^[A-Za-z0-9_./:@-]+$/.test(value) ? value : `'${String(value).replace(/'/g, "''")}'`);
  if (options.script !== DEFAULT_SCRIPT) add("--script", options.script);
  if (options.outDir !== DEFAULT_OUT_DIR) add("--out-dir", options.outDir);
  if (options.origin !== DEFAULT_ORIGIN) add("--origin", options.origin);
  if (options.legacyOrigin) add("--legacy-origin", options.legacyOrigin);
  return parts.join(" ");
}

export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  return value === undefined ? "undefined" : JSON.stringify(value);
}

// A version whose bindings cannot be read must never count as "no bindings": uploading zero
// inherit bindings and then comparing zero with zero would promote a Worker without Secrets.
export function requireBindings(version) {
  const bindings = version?.resources?.bindings;
  if (!Array.isArray(bindings) || bindings.length === 0) throw new Error("현재 버전의 바인딩 목록을 읽지 못했습니다(배열이 아니거나 0개). 업로드하지 않습니다");
  const names = new Set();
  for (const binding of bindings) {
    if (!binding || typeof binding.name !== "string" || !binding.name || typeof binding.type !== "string") throw new Error("이름·종류가 없는 바인딩이 있습니다. 업로드하지 않습니다");
    if (names.has(binding.name)) throw new Error(`같은 이름의 바인딩이 두 번 있습니다: ${binding.name}`);
    names.add(binding.name);
  }
  return bindings;
}

// V22.9.123 (2026-11-15): named_handlers 는 모듈의 named export 목록이다. Cloudflare 는 함수 export 를 ["class"], 객체 export 를
// 그 객체의 열쇠(정의한 순서)로 적고, 숫자·문자열 export 와 default 는 적지 않는다. 2026-11-15 에 API 기록과 맞춰 봤다 — V22.9.122
// 번들에서 이렇게 뽑은 목록이 운영 버전의 120개와, V22.9.123 번들에서 뽑은 목록이 저장된 버전의 121개와 항목까지 같았다.
const namedHandlersOf = (version) => version?.resources?.script?.named_handlers ?? [];
const sortByName = (list) => [...(Array.isArray(list) ? list : [])].sort((a, b) => {
  const left = String(a?.name);
  const right = String(b?.name);
  return left < right ? -1 : left > right ? 1 : 0;
});

export function namedHandlersOfModule(namespace) {
  const list = [];
  for (const name of Object.keys(namespace ?? {})) {
    if (name === "default") continue;
    const value = namespace[name];
    if (typeof value === "function") list.push({ handlers: ["class"], name });
    else if (value && typeof value === "object") list.push({ handlers: Object.keys(value), name });
  }
  return sortByName(list);
}

// 두 목록의 이름만 추린 변화(뒤 목록에만 있음·앞 목록에만 있음·같은 이름인데 내용이 다름).
function namedListDelta(beforeList, afterList) {
  const index = (list) => new Map(sortByName(list).map((entry) => [String(entry?.name), canonical(entry?.handlers)]));
  const before = index(beforeList);
  const after = index(afterList);
  return {
    added: [...after.keys()].filter((name) => !before.has(name)),
    removed: [...before.keys()].filter((name) => !after.has(name)),
    changed: [...after.keys()].filter((name) => before.has(name) && before.get(name) !== after.get(name)),
  };
}

// 두 버전의 named_handlers 가 같으면 null, 다르면 이름만 추린 변화(더해짐·빠짐·바뀜). 셋 다 비면 순서만 다르다.
export function namedHandlerDelta(expected, actual) {
  if (canonical(namedHandlersOf(expected)) === canonical(namedHandlersOf(actual))) return null;
  return namedListDelta(namedHandlersOf(expected), namedHandlersOf(actual));
}

export function describeNamedDelta(delta) {
  const part = (label, names) => (names?.length ? `${label} ${names.join(", ")}` : "");
  return [part("추가", delta?.added), part("빠짐", delta?.removed), part("바뀜", delta?.changed)].filter(Boolean).join(" · ") || "순서만 다름";
}

// 저장된 버전의 목록이 로컬 번들의 목록과 어디가 다른지(독립 검토 P3-1: 현재 버전과의 변화만 적으면 로컬과 어긋난 이름이 보이지 않는다).
function describeAgainstLocal(localList, storedList) {
  const delta = namedListDelta(localList, storedList);
  const part = (label, names) => (names.length ? `${label} ${names.join(", ")}` : "");
  return [part("저장된 버전에만", delta.added), part("로컬 번들에만", delta.removed), part("내용 다름", delta.changed)].filter(Boolean).join(" · ") || "이름은 같고 항목의 꼴이 다름";
}

// localNamedHandlers: 로컬 src/index.js 에서 뽑은 목록(namedHandlersOfModule). named_handlers 가 현재 버전과 다를 때, 저장된
// 버전의 목록이 이 목록과 항목까지 같으면 코드가 바꾼 export 목록이므로 차이로 세지 않는다. 주지 않으면(null) 예전처럼 차이다.
// skipNamedHandlers: 되돌리기 전용. 되돌릴 버전은 다른(앞선) 코드라 export 목록이 다를 수 있고 견줄 로컬 번들도 없다 — 그 칸은 견주지 않는다.
export function compareVersionResources(expected, actual, { localNamedHandlers = null, skipNamedHandlers = false } = {}) {
  const differences = [];
  const byName = (version) => new Map((Array.isArray(version?.resources?.bindings) ? version.resources.bindings : []).map((b) => [b?.name, b]));
  const before = byName(expected);
  const after = byName(actual);
  for (const [name, binding] of before) {
    const other = after.get(name);
    if (!other) { differences.push(`바인딩 없음: ${name} (${binding?.type})`); continue; }
    if (canonical(binding) !== canonical(other)) {
      const fields = [...new Set([...Object.keys(binding), ...Object.keys(other)])].filter((k) => canonical(binding[k]) !== canonical(other[k]));
      differences.push(`바인딩 다름: ${name} (${binding?.type}) — ${fields.sort().join(", ")}`);
    }
  }
  for (const [name, binding] of after) if (!before.has(name)) differences.push(`바인딩 추가됨: ${name} (${binding?.type})`);
  // No compatibility flags and an empty flag list mean the same; dashboard versions omit the key.
  const runtimeOf = (version) => {
    const runtime = { ...(version?.resources?.script_runtime ?? {}) };
    if (runtime.compatibility_flags == null) runtime.compatibility_flags = [];
    return runtime;
  };
  const runtimeBefore = runtimeOf(expected);
  const runtimeAfter = runtimeOf(actual);
  for (const key of [...new Set([...Object.keys(runtimeBefore), ...Object.keys(runtimeAfter)])].sort()) {
    if (canonical(runtimeBefore[key]) !== canonical(runtimeAfter[key])) differences.push(`script_runtime.${key}: ${canonical(runtimeBefore[key])} → ${canonical(runtimeAfter[key])}`);
  }
  const handlers = (version) => canonical([...(version?.resources?.script?.handlers ?? [])].sort());
  if (handlers(expected) !== handlers(actual)) differences.push(`handlers: ${handlers(expected)} → ${handlers(actual)}`);
  const delta = skipNamedHandlers ? null : namedHandlerDelta(expected, actual);
  if (delta) {
    const compared = Array.isArray(localNamedHandlers);
    // 저장된 버전의 칸이 배열이 아니면(알 수 없는 응답 꼴) 빈 로컬 목록과도 같다고 보지 않는다.
    const matchesLocal = compared && Array.isArray(namedHandlersOf(actual)) && canonical(sortByName(namedHandlersOf(actual))) === canonical(sortByName(localNamedHandlers));
    if (!matchesLocal) differences.push(`named_handlers: ${describeNamedDelta(delta)} — ${compared ? `저장된 버전의 목록이 로컬 번들의 export 목록과 다릅니다 (${describeAgainstLocal(localNamedHandlers, namedHandlersOf(actual))})` : "로컬 번들의 export 목록과 견주지 못했습니다"}`);
  }
  return differences;
}

// 로컬 번들의 export 목록. src/index.js 를 읽어 들여 뽑는다 — 올린 바이트가 그 파일이다(전제 검사가 src/modules 빌드와 같음을 본다).
// named_handlers 가 현재 버전과 다를 때만 부른다. 읽지 못하면 null 이고, 그러면 그 차이는 예전처럼 승격을 막는다.
async function readLocalNamedHandlers(deps) {
  if (typeof deps.localNamedHandlers !== "function") return null;
  try {
    const list = await deps.localNamedHandlers();
    return Array.isArray(list) ? list : null;
  } catch (error) {
    // 독립 검토 P3-3: 여기서 다시 던지면 버전은 저장됐는데 업로드 기록이 남지 않는다. 던져진 값이 Error 가 아니어도(null 등) 글로만 적는다.
    deps.error(`로컬 번들의 export 목록을 읽지 못했습니다: ${error?.message ?? String(error)}`);
    return null;
  }
}

export function buildUploadMetadata(liveVersion, { appVersion, sha256: digest, commitSha }) {
  const runtime = liveVersion?.resources?.script_runtime ?? {};
  if (runtime.migration_tag) throw new Error("Durable Object 마이그레이션이 있는 Worker 는 이 스크립트로 올리지 않습니다");
  if (runtime.exports && Object.keys(runtime.exports).length) throw new Error("선언형 exports 가 있는 Worker 는 이 스크립트로 올리지 않습니다");
  if (!runtime.compatibility_date) throw new Error("현재 버전의 compatibility_date 를 읽지 못했습니다. 업로드하지 않습니다");
  const bindings = requireBindings(liveVersion);
  const metadata = { main_module: MAIN_MODULE, compatibility_date: runtime.compatibility_date };
  if (Array.isArray(runtime.compatibility_flags)) metadata.compatibility_flags = [...runtime.compatibility_flags];
  if (runtime.usage_model) metadata.usage_model = runtime.usage_model;
  metadata.bindings = bindings.map((binding) => ({ type: "inherit", name: binding.name, version_id: "latest" }));
  metadata.annotations = { "workers/message": `${appVersion} sha256:${digest}`, "workers/commit_sha": commitSha };
  return metadata;
}

export function buildUploadForm(metadata, sourceBytes) {
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  form.append(MAIN_MODULE, new Blob([sourceBytes], { type: "application/javascript+module" }), MAIN_MODULE);
  return form;
}

// content/v2 is not documented: accept a multipart body (the entry module part) or a plain script
// body. Anything else is "not verified", never success.
export async function deployedScriptSha256(response) {
  if (!response.ok) return { error: `HTTP ${response.status}` };
  const type = (response.headers.get("content-type") || "").toLowerCase();
  if (type.startsWith("multipart/form-data")) {
    const form = await response.formData();
    const entry = response.headers.get("cf-entrypoint") || MAIN_MODULE;
    const part = form.get(entry);
    if (part === null) return { error: `multipart 응답에 ${entry} 부분이 없습니다 (${[...form.keys()].join(", ")})` };
    const bytes = typeof part === "string" ? Buffer.from(part, "utf8") : Buffer.from(await part.arrayBuffer());
    return { sha256: sha256(bytes), bytes: bytes.length, entry, parts: [...form.keys()] };
  }
  if (type.includes("javascript") || type.startsWith("text/plain")) {
    const bytes = Buffer.from(await response.arrayBuffer());
    return { sha256: sha256(bytes), bytes: bytes.length, entry: "(본문)", parts: [] };
  }
  return { error: `알 수 없는 content-type: ${type || "(없음)"}` };
}

// While a deployment propagates, requests can still reach the previous version for a few seconds,
// so one matching /health response is not enough: the public checks that follow make their own
// single /health request (first real promotion, 2026-10-09: 115/116 for exactly that reason).
// Wait for HEALTH_CONSECUTIVE matching responses in a row; any mismatch starts the count again.
export const HEALTH_CONSECUTIVE = 5;
export const HEALTH_MAX_ATTEMPTS = 40;
export const HEALTH_DELAY_MS = 2000;

// excludeVersion(V22.9.118 O-4, 되돌리기): 배포 전 판. 그 판을 알리는 응답은 이전 버전 인스턴스의 것이라 맞은 응답으로 세지 않는다.
// 그때만 살아 있으면서 그 판을 알린 응답 수(previous_version)를 함께 돌려준다(승격처럼 excludeVersion 이 없으면 결과 모양은 예전 그대로).
export async function checkHealth({ fetch, origin, expectedVersion, excludeVersion = null, sleep, attempts = HEALTH_MAX_ATTEMPTS, delayMs = HEALTH_DELAY_MS, consecutive = HEALTH_CONSECUTIVE }) {
  let last = {};
  let streak = 0;
  let mismatches = 0;
  let firstMatch = null;
  let previousVersion = 0;
  const previous = () => (excludeVersion ? { previous_version: previousVersion } : {});
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let matched = false;
    try {
      const response = await fetch(`${origin}/health`, { headers: { accept: "application/json", "cache-control": "no-cache", "user-agent": "MalhaebookDeploy" }, signal: AbortSignal.timeout(15000) });
      const data = await response.json();
      last = { status: response.status, alive: data?.alive, version: data?.version, missing_count: data?.missing_count };
      matched = response.status === 200 && data?.alive === true && (!expectedVersion || data?.version === expectedVersion) && (!excludeVersion || data?.version !== excludeVersion);
      if (excludeVersion && response.status === 200 && data?.alive === true && data?.version === excludeVersion) previousVersion += 1;
    } catch (error) {
      last = { error: error.message };
    }
    if (matched) {
      streak += 1;
      firstMatch ??= attempt;
      if (streak >= consecutive) return { ok: true, attempts: attempt, consecutive: streak, first_match_attempt: firstMatch, mismatches, ...previous(), ...last };
    } else {
      streak = 0;
      mismatches += 1;
    }
    if (attempt < attempts) await sleep(delayMs);
  }
  return { ok: false, attempts, consecutive: streak, first_match_attempt: firstMatch, mismatches, ...previous(), ...last };
}

// V22.9.118 O-4: 되돌린 뒤의 /ready. /health 는 DB 를 보지 않아 옛 Supabase 를 가리키는 버전도 살아 있다고 답한다. /ready 는 필수 표·함수를
// 점검해 준비되면 200·ok:true, 아니면 503 이다. 전파 중에는 이전 버전 인스턴스가 답할 수 있어 READY_CONSECUTIVE 번 연속 ok 를 본다.
// 한 번에 몇 초 걸릴 수 있어 시간 제한은 /health 보다 길다.
// 독립 검토 P3-4: 되돌린 버전이 직접 점검한 응답만 센다.
//  · excludeVersion(배포 전 판)을 알리는 응답은 이전 버전 인스턴스의 것이라 세지 않고 연속을 끊는다(/health 의 불일치와 같다).
//  · 다시 쓴 응답(cached:true): 앱은 인스턴스(isolate)마다 마지막 점검 결과(성공·실패 모두)를 60초 다시 쓰고, 그 답에만 실제 점검 시각
//    checked_at 을 붙인다(src/modules/worker/router.js readinessReportV22994·/ready). 재검토(2026-11-12) 반영:
//    - ok 가 아니면 ‘준비 안 됨’으로 센다(연속을 끊는다 — 되돌린 버전이 60초 안에 실제로 점검해 얻은 503 이다).
//    - ok 이면 checked_at 이 배포 요청 시각(notBefore)보다 뒤일 때만 센다(그 버전이 배포 뒤 직접 점검한 결과다).
//    - checked_at 이 없거나, 배포 요청 시각보다 뒤가 아니거나, notBefore 를 받지 않았으면 세지도 끊지도 않고 그 인스턴스의 다시 쓰기가 끝날
//      만큼(READY_CACHE_WAIT_MS) 기다렸다 다시 본다.
//    배포 요청 시각은 이 PC 의 시계, checked_at 은 Worker 의 시계다. PC 시계가 늦으면 그만큼 앞선 점검도 셀 수 있다(빠르면 기다릴 뿐이다).
// 판 이름이 배포 전과 같은 버전으로 되돌릴 때(응답으로 가릴 수 없을 때)는 deployAndVerify 가 판 제외 없이 이 함수를 부른다.
export const READY_CONSECUTIVE = 2;
export const READY_MAX_ATTEMPTS = 6;
export const READY_CACHE_WAIT_MS = 61000;

export async function checkReady({ fetch, origin, sleep, excludeVersion = null, notBefore = null, attempts = READY_MAX_ATTEMPTS, delayMs = HEALTH_DELAY_MS, cacheWaitMs = READY_CACHE_WAIT_MS, consecutive = READY_CONSECUTIVE }) {
  const since = notBefore === null || notBefore === undefined ? NaN : new Date(notBefore).getTime();
  let last = {};
  let streak = 0;
  let notOk = 0;
  let previousVersion = 0;
  let cachedSkipped = 0;
  let cachedCounted = 0;
  let cachedNotOk = 0;
  const counts = () => ({ not_ok: notOk, previous_version: previousVersion, cached_skipped: cachedSkipped, cached_counted: cachedCounted, cached_not_ok: cachedNotOk });
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let outcome = "not_ok";
    try {
      const response = await fetch(`${origin}/ready`, { headers: { accept: "application/json", "cache-control": "no-cache", "user-agent": "MalhaebookDeploy" }, signal: AbortSignal.timeout(30000) });
      const data = await response.json();
      last = { status: response.status, ready: data?.ready, body_ok: data?.ok, version: data?.version, failed_tables: Array.isArray(data?.failed_tables) ? data.failed_tables.length : null, missing_rpcs: Array.isArray(data?.missing_rpcs) ? data.missing_rpcs.length : null, cached: data?.cached === true };
      const healthy = response.status === 200 && data?.ok === true;
      if (excludeVersion && data?.version === excludeVersion) outcome = "previous_version";
      else if (data?.cached !== true) outcome = healthy ? "ok" : "not_ok";
      else if (!healthy) {
        outcome = "not_ok";
        cachedNotOk += 1;
      } else {
        const checkedAt = typeof data?.checked_at === "string" ? Date.parse(data.checked_at) : NaN;
        if (Number.isFinite(checkedAt) && Number.isFinite(since) && checkedAt > since) {
          outcome = "ok";
          cachedCounted += 1;
        } else {
          outcome = "cached";
        }
      }
    } catch (error) {
      last = { error: error.message };
    }
    if (outcome === "ok") {
      streak += 1;
      if (streak >= consecutive) return { ...last, ok: true, attempts: attempt, consecutive: streak, ...counts() };
    } else if (outcome === "cached") {
      cachedSkipped += 1;
    } else {
      streak = 0;
      if (outcome === "previous_version") previousVersion += 1;
      else notOk += 1;
    }
    if (attempt < attempts) await sleep(outcome === "cached" ? cacheWaitMs : delayMs);
  }
  return { ...last, ok: false, attempts, consecutive: streak, ...counts() };
}

// V22.9.118 O-4: 되돌리기 전 /health 의 판을 한 번 읽는다(되돌린 뒤 그 판의 응답을 세지 않으려고). 읽지 못하면 version 은 null 이다.
export async function readHealthVersion({ fetch, origin }) {
  try {
    const response = await fetch(`${origin}/health`, { headers: { accept: "application/json", "cache-control": "no-cache", "user-agent": "MalhaebookDeploy" }, signal: AbortSignal.timeout(15000) });
    const data = await response.json();
    const version = response.status === 200 && typeof data?.version === "string" && data.version ? data.version : null;
    return { status: response.status, version };
  } catch (error) {
    return { error: error.message, version: null };
  }
}

// created_on 은 마이크로초까지 온다(2026-11-05T10:07:18.932265Z). 밀리초 세 자리로 잘라 읽는다.
function versionCreatedMs(value) {
  const text = String(value ?? "").trim().replace(/(\.\d{3})\d+/, "$1");
  return text ? Date.parse(text) : NaN;
}

// V22.9.118 O-4: 되돌릴 버전이 이 Worker 의 하한(ROLLBACK_FLOORS)보다 앞서면 그 이유를, 아니면 null 을 돌려준다. 하한 버전 자신은 된다.
// 버전 번호와 만든 시각(created_on) 중 하나라도 하한보다 앞이면 앞선 버전이다. 둘 다 읽지 못하면 확인하지 못한 것이라 거절 쪽이다.
// 하한이 없는 Worker(다른 --script)는 보지 않는다.
export function rollbackFloorProblem({ script, versionId, version }) {
  const floor = ROLLBACK_FLOORS[script];
  if (!floor || versionId === floor.versionId) return null;
  const rawNumber = version?.number;
  const number = rawNumber === null || rawNumber === undefined || rawNumber === "" ? NaN : Number(rawNumber);
  const created = versionCreatedMs(version?.metadata?.created_on);
  if (Number.isFinite(number) && number < floor.number) return `되돌릴 버전 ${versionId} 는 ${floor.label}보다 앞선 버전입니다(번호 ${number} < ${floor.number})`;
  if (Number.isFinite(created) && created < versionCreatedMs(floor.createdOn)) return `되돌릴 버전 ${versionId} 는 ${floor.label}보다 앞선 버전입니다(만든 시각 ${version.metadata.created_on})`;
  if (!Number.isFinite(number) && !Number.isFinite(created)) return `되돌릴 버전 ${versionId} 의 번호·만든 시각을 읽지 못해 ${floor.label} 뒤의 버전인지 확인하지 못했습니다`;
  return null;
}

const IDENTIFIER_FIELDS = new Set(["name", "type", "service", "environment", "entrypoint", "namespace_id", "database_id", "id", "bucket_name", "jurisdiction", "queue_name", "class_name", "script_name", "dataset", "index_name", "workflow_name", "store_id", "secret_name", "certificate_id", "namespace", "pipeline", "format", "algorithm", "usages"]);

export function redactVersion(version) {
  const copy = JSON.parse(JSON.stringify(version ?? {}));
  if (Array.isArray(copy?.resources?.bindings)) {
    copy.resources.bindings = copy.resources.bindings.map((binding) => Object.fromEntries(Object.entries(binding).map(([key, value]) => [key, IDENTIFIER_FIELDS.has(key) ? value : `sha256:${sha256(canonical(value))}`])));
  }
  return copy;
}

function releaseDirectory(deps, options, label) {
  return resolve(deps.root, options.outDir, label || "unknown");
}

// 2026-10-19 (V22.9.68 배포 뒤): 최신 버전의 업로드 기록이 다른 판 폴더에 남을 수 있다. 저장만 하고 승격하지 않은 업로드
// (V22.9.63-ROOM-REBIND, 3fe22ed1…) 뒤에 판이 V22.9.68 로 올라가자 현재 판 폴더에서만 찾던 기록을 못 찾아 업로드를 거부했다.
// 현재 판 폴더를 먼저 보고, 없으면 out-dir 아래 모든 판 폴더를 본다. 기록이 어느 배포 버전에서 올린 것인지는 예전처럼
// inheritSourceCheck 가 판정하므로 다른 폴더의 기록이라고 더 믿는 것은 없다.
function findUploadRecord(deps, options, label, versionId) {
  const name = `upload-${versionId}.json`;
  const base = resolve(deps.root, options.outDir);
  const siblings = typeof deps.listDirectories === "function" ? deps.listDirectories(base) : [];
  for (const folder of [...new Set([label || "unknown", ...siblings])]) {
    const path = join(base, folder, name);
    if (deps.exists(path)) return { path, folder, record: JSON.parse(deps.readFile(path, "utf8")) };
  }
  return null;
}

function writeRecord(deps, directory, name, data) {
  deps.mkdir(directory);
  const path = join(directory, name);
  deps.writeFile(path, `${JSON.stringify(data, null, 2)}\n`);
  return path;
}

function liveSnapshot(deps, options, live, liveVersion) {
  return { at: deps.now().toISOString(), script: options.script, deployment: { id: live.deploymentId, versions: [{ version_id: live.versionId, percentage: 100 }] }, version: redactVersion(liveVersion) };
}

function localPreconditions(deps) {
  const local = readLocalRelease(deps.root, deps.readFile);
  const problems = checkPreconditions({ trackedChanges: deps.git.trackedChanges(), local, builtSha256: sha256(deps.build().text) });
  return { local, problems, commit: deps.git.head() };
}

async function runDryRun(options, deps) {
  const { local, problems, commit } = localPreconditions(deps);
  const state = options.state ? JSON.parse(deps.readFile(resolve(deps.root, options.state), "utf8")) : null;
  const accountId = deps.env.CLOUDFLARE_ACCOUNT_ID || deps.env.CF_ACCOUNT_ID || "<CLOUDFLARE_ACCOUNT_ID>";
  const base = `${API_BASE}/accounts/${accountId}/workers/scripts/${options.script}`;
  deps.log(`[dry-run] 네트워크 요청 없음. API 토큰 ${deps.env.CLOUDFLARE_API_TOKEN ? "있음(출력하지 않음)" : "없음"}`);
  deps.log(`로컬: ${local.appVersion} · commit ${commit} · src/index.js ${local.bytes} bytes · sha256 ${local.sha256}`);
  deps.log(problems.length ? `전제 검사 실패:\n- ${problems.join("\n- ")}` : "전제 검사 통과: 추적 파일 변경 없음, 빌드 동일, 판 번호 일치");
  deps.log("실제 실행의 요청 순서 (Authorization: Bearer ***):");
  for (const line of [
    `GET  ${base}/deployments  — 현재 배포가 버전 하나 100% 인지`,
    `GET  ${base}/versions/<live-version-id>  — 바인딩·script_runtime·handlers`,
    `GET  ${base}/versions  — 최신 버전이 현재 배포 버전(또는 그 위가 모두 이 스크립트가 그 버전에서 차례로 올린 버전)인지. inherit latest 의 출처이므로 아니면 업로드 금지(한 쪽 10개 — 현재 배포 버전이 안 보이면 ?page=2… 도)`,
    `POST ${base}/versions?bindings_inherit=strict  — multipart: metadata(application/json) + ${MAIN_MODULE}(application/javascript+module, ${local.bytes} bytes)`,
    `GET  ${base}/versions/<new-version-id>  — 저장된 버전 깊은 비교, 다르면 승격 금지 (named export 목록만은 로컬 번들의 목록과 같으면 통과). 404 면 5분 동안 다시 읽고, 끝내 못 읽으면 ‘대조 못 함’ 기록을 남기고 멈춤`,
    `GET  ${base}/versions  — 저장한 버전 바로 아래가 이어받기로 한 버전인지(아니면 승격 금지, 목록에 아직 없거나 목록을 못 읽으면 승격 때 다시 봄)`,
    "--promote <id> (승인 후): 기록·HEAD·etag 확인 → 다시 비교·바로 아래 버전 확인 → POST /deployments 100% → GET /deployments → GET /content/v2 해시 → /health → 공개 검사",
  ]) deps.log(`  ${line}`);
  let metadata;
  if (state?.version) {
    const liveVersionId = state.version.id || state.deployment?.versions?.[0]?.version_id;
    metadata = buildUploadMetadata(state.version, { appVersion: local.appVersion, sha256: local.sha256, commitSha: commit });
    deps.log(`상태 파일 ${options.state} 기준 metadata (바인딩 ${metadata.bindings.length}개, 모두 inherit latest — 최신 버전이 ${liveVersionId} 일 때만 올림):`);
  } else {
    metadata = { main_module: MAIN_MODULE, compatibility_date: "<현재 버전 값>", compatibility_flags: "<현재 버전 값>", usage_model: "<현재 버전 값>", bindings: "<현재 버전의 바인딩 전부를 inherit 로, version_id=latest>", annotations: { "workers/message": `${local.appVersion} sha256:${local.sha256}`, "workers/commit_sha": commit } };
    deps.log("metadata 골격 (바인딩·호환 설정은 실제 실행 때 현재 버전에서 읽습니다. --state 로 미리 볼 수 있습니다):");
  }
  deps.log(JSON.stringify(metadata, null, 2));
  return problems.length ? 2 : 0;
}

async function runUpload(options, deps, client) {
  const { local, problems, commit } = localPreconditions(deps);
  if (problems.length) { deps.error(`전제 검사 실패 — 업로드하지 않습니다:\n- ${problems.join("\n- ")}`); return 2; }
  const live = liveVersionOf(await client.listDeployments());
  const liveVersion = await client.getVersion(live.versionId);
  const metadata = buildUploadMetadata(liveVersion, { appVersion: local.appVersion, sha256: local.sha256, commitSha: commit });
  const directory = releaseDirectory(deps, options, local.appVersion);
  writeRecord(deps, directory, `live-${live.versionId}.json`, liveSnapshot(deps, options, live, liveVersion));
  const firstPage = await client.listVersions();
  const latestId = latestVersionIdOf(firstPage);
  // 재검토 P1·P2: 최신 버전이 현재 배포 버전이 아니면 현재 배포 버전까지 이어 읽어, 그 위 칸이 모두 이 스크립트의 업로드인지 본다(inheritSourceCheck).
  const versionItems = latestId === live.versionId ? firstPage : await moreVersionPages(client.listVersions, firstPage, (items) => items.some((item) => item?.id === live.versionId));
  const foundRecords = new Map();
  const recordOf = (id) => {
    if (!foundRecords.has(id)) foundRecords.set(id, findUploadRecord(deps, options, local.appVersion, id));
    return foundRecords.get(id)?.record ?? null;
  };
  const inherit = inheritSourceCheck({ liveVersionId: live.versionId, items: versionItems, recordOf, script: options.script });
  if (!inherit.ok) { deps.error(inherit.reason); return 1; }
  const latestFound = foundRecords.get(latestId) ?? null;
  const latestRecordPath = latestFound?.path || "";
  const lowerUploads = inherit.chain.length > 1 ? ` — 그 아래 이 스크립트가 올린 버전 ${inherit.chain.length - 1}개도 저마다 이어받기로 한 버전 바로 위에 있음` : "";
  deps.log(`현재 배포 ${live.deploymentId} → 버전 ${live.versionId} (바인딩 ${metadata.bindings.length}개). 최신 버전 ${latestId}${inherit.basis === "live" ? " = 현재 배포 버전" : ` = 이 스크립트가 현재 배포 버전에서 올린 버전(${latestFound?.folder === local.appVersion ? "" : "이전 판 폴더 "}${latestRecordPath}${lowerUploads})`}. ${local.appVersion} 업로드 — 배포 아님`);
  const created = await client.uploadVersion(buildUploadForm(metadata, local.sourceBytes));
  if (!created?.id || !UUID.test(created.id)) throw new Error("업로드 응답에 버전 ID 가 없습니다");
  const recordName = `upload-${created.id}.json`;
  const uploadRecord = ({ uploaded = null, differences, exportChange = null, readBack, afterUpload = null }) => {
    const etag = uploaded?.resources?.script?.etag ?? created?.resources?.script?.etag ?? null;
    return {
      mode: "upload", at: deps.now().toISOString(), script: options.script, app_version: local.appVersion, commit, sha256: local.sha256, bytes: local.bytes,
      live: { deployment_id: live.deploymentId, version_id: live.versionId, binding_count: metadata.bindings.length },
      inherit: { version_id: "latest", latest_version_id: latestId, basis: inherit.basis, ...(afterUpload ? { after_upload: afterUpload } : {}) },
      uploaded: { version_id: created.id, number: uploaded?.number ?? created?.number ?? null, created_on: uploaded?.metadata?.created_on ?? created?.metadata?.created_on ?? null, etag, etag_equals_sha256: etag === local.sha256, startup_time_ms: created?.startup_time_ms ?? null, named_handlers: namedHandlersOf(uploaded ?? created) },
      differences, export_change: exportChange, metadata_sent: metadata, read_back: readBack,
    };
  };
  // 2026-12-19: 저장된 버전을 읽기 전에 ‘대조 전’ 기록을 먼저 쓴다. 읽기 도중 창이 닫혀도 기록이 남아
  // --promote 는 이 버전을 받지 않고(differences 가 비어 있지 않음), 같은 업로드 명령은 이 기록을 근거로 다시 올릴 수 있다
  // (예전에는 기록이 없어 둘 다 거부돼 바깥 스크립트로 기록을 마쳤다). 대조가 끝나면 같은 이름으로 덮어쓴다.
  writeRecord(deps, directory, recordName, uploadRecord({ differences: ["저장된 버전을 아직 다시 읽지 않았습니다(대조 전 기록) — 이 기록이 남아 있으면 업로드가 끝나지 않은 것입니다"], readBack: { ok: false, pending: true, attempts: 0, waited_ms: 0 } }));
  let uploaded;
  let readBack;
  try {
    const read = await readBackVersion({ getVersion: client.getVersion, versionId: created.id, sleep: deps.sleep, log: deps.log });
    uploaded = read.version;
    readBack = { ok: true, attempts: read.attempts, waited_ms: read.waited_ms };
  } catch (error) {
    const attempts = error?.readBack?.attempts ?? 1;
    const waited = error?.readBack?.waited_ms ?? 0;
    const reason = readBackErrorSummary(error);
    const failedPath = writeRecord(deps, directory, recordName, uploadRecord({ differences: [`저장된 버전을 다시 읽지 못했습니다(${attempts}번 읽음, ${waited / 1000}초 기다림): ${reason}`], readBack: { ok: false, attempts, waited_ms: waited, error: reason } }));
    deps.error([
      `버전 ${created.id}(번호 ${created?.number ?? "?"}) 은 저장됐지만 다시 읽지 못했습니다 — ${attempts}번 읽음, ${waited / 1000}초 기다림: ${reason}`,
      "현재 버전과 대조하지 못했으니 이 버전은 승격하지 마세요(--promote 도 이 기록으로는 거부합니다).",
      `기록: ${failedPath}`,
      `몇 분 뒤 같은 업로드 명령(${commandLine(options)})을 다시 돌리면 새 버전을 올려 대조합니다. 이 버전은 저장만 된 채 남습니다.`,
    ].join("\n"));
    return 1;
  }
  if (readBack.attempts > 1) deps.log(`저장한 버전을 ${readBack.attempts}번째에 읽었습니다(${readBack.waited_ms / 1000}초 기다림).`);
  // 2026-12-19 (Codex 검토 P1): 저장한 버전이 이어받기로 한 버전 바로 위에 저장됐는지 목록으로 본다. 목록에 아직 없으면 승격할 때 다시 본다.
  // 재검토 P3: 목록을 읽지 못해도(예: 503) 읽은 버전의 대조는 끝까지 하고 목록에서 못 본 것으로 적는다(승격·되돌리기가 다시 본다).
  let afterUpload;
  try {
    const below = belowInList(await moreVersionPages(client.listVersions, await client.listVersions(), seesBelow(created.id)), created.id);
    afterUpload = below === undefined ? { listed: false } : { listed: true, below_version_id: below };
  } catch (error) {
    afterUpload = { listed: false, list_error: readBackErrorSummary(error) };
  }
  // V22.9.123: export 목록(named_handlers)이 현재 버전과 다르면 로컬 번들의 목록과 견준다. 같으면 코드가 바꾼 것이라 통과시키고 기록에 남긴다.
  const exportChange = namedHandlerDelta(liveVersion, uploaded);
  const differences = compareVersionResources(liveVersion, uploaded, { localNamedHandlers: exportChange ? await readLocalNamedHandlers(deps) : null });
  if (afterUpload.listed && afterUpload.below_version_id !== latestId) differences.push(`저장한 버전 바로 아래가 이어받기로 한 버전 ${latestId} 이 아닙니다(${afterUpload.below_version_id ?? "없음"}) — 목록을 읽은 뒤 저장하기 전에 다른 버전이 저장돼 그 바인딩·Secret 을 이어받았을 수 있습니다. 대시보드에서 그 버전을 확인합니다`);
  if (!afterUpload.listed) deps.log(afterUpload.list_error ? `버전 목록을 읽지 못해(${afterUpload.list_error}) 저장한 버전 바로 아래 버전은 확인하지 못했습니다 — 승격할 때 다시 봅니다.` : "저장한 버전이 버전 목록에 아직 보이지 않아 그 바로 아래 버전은 확인하지 못했습니다 — 승격할 때 다시 봅니다.");
  const record = uploadRecord({ uploaded, differences, exportChange, readBack, afterUpload });
  const path = writeRecord(deps, directory, recordName, record);
  deps.log(`저장된 버전 ${created.id} (번호 ${record.uploaded.number ?? "?"}, 시작 ${record.uploaded.startup_time_ms ?? "?"}ms). 기록: ${path}`);
  if (differences.length) {
    deps.error(`저장된 버전이 현재 버전과 다릅니다 — 승격하지 마세요:\n- ${differences.join("\n- ")}`);
    return 1;
  }
  deps.log(`바인딩 ${metadata.bindings.length}개·script_runtime·handlers 가 현재 버전과 같습니다. 배포는 하지 않았습니다.`);
  if (exportChange) deps.log(`named export 목록이 코드대로 바뀝니다(저장된 버전의 목록 = 로컬 번들의 목록, ${namedHandlersOf(uploaded).length}개): ${describeNamedDelta(exportChange)}`);
  deps.log(`승인 후 승격: ${commandLine(options, ["--promote", created.id])}`);
  return 0;
}

async function deployAndVerify(options, deps, client, { targetId, previousId, expectedVersion, expectedSha256, message, runPublic, runReady = false, excludeVersion = null }) {
  // V22.9.118 재검토 P3: 되돌리기의 /ready 는 다시 쓴 응답의 checked_at 을 이 배포 요청 시각과 견준다(승격은 /ready 를 보지 않아 읽지 않는다).
  const requestedAt = runReady ? deps.now() : null;
  const deployment = await client.createDeployment({ strategy: "percentage", versions: [{ version_id: targetId, percentage: 100 }], annotations: { "workers/message": message } });
  deps.log(`배포 ${deployment?.id ?? "?"}: 버전 ${targetId} 100%`);
  const checks = { deployment_id: deployment?.id ?? null, previous_version_id: previousId };
  if (requestedAt) checks.deploy_requested_at = requestedAt.toISOString();
  const failures = [];
  try { checks.active = liveVersionOf(await client.listDeployments()); } catch (error) { checks.active = { error: error.message }; }
  if (checks.active.versionId !== targetId) failures.push(`현재 배포가 ${targetId} 100% 가 아닙니다 (${checks.active.versionId ?? checks.active.error})`);
  if (expectedSha256) {
    try { checks.content = await deployedScriptSha256(await client.getContent()); } catch (error) { checks.content = { error: error.message }; }
    if (checks.content.sha256 !== expectedSha256) failures.push(`배포된 소스가 로컬 SHA-256 과 같음을 확인하지 못했습니다 (${checks.content.sha256 ?? checks.content.error})`);
  }
  checks.health = await checkHealth({ fetch: deps.fetch, origin: options.origin, expectedVersion, excludeVersion, sleep: deps.sleep });
  // V22.9.118 재검토 P2: 되돌린 뒤에도 /health 가 배포 전 판만 알리면(살아 있는 응답이 모두 그 판, 다른 판은 한 번도 없음) 판 이름이 같은 버전이다
  // (대시보드에서 변수·Secret 만 바꾼 버전들 — 계정 전체 횟수를 끄는 복구도 그런 버전을 만든다). 응답으로 가릴 수 없으니 실패가 아니라 경고로
  // 남기고, 판 제외 없이 /health 연속 확인과 /ready 를 다시 돌려 그 결과로 종료 코드를 정한다. 증거는 위에서 배포 API 로 읽은 활성 version id 다.
  let versionFilter = excludeVersion;
  if (excludeVersion && !checks.health.ok && checks.health.first_match_attempt === null && checks.health.previous_version > 0) {
    const active = checks.active.versionId === targetId ? `배포 API 의 활성 버전은 ${targetId} 100% 로 확인했습니다` : `배포 API 의 활성 버전이 ${targetId} 100% 가 아닙니다(${checks.active.versionId ?? checks.active.error}) — 아래 실패를 보세요`;
    const warning = `판 이름이 같아 응답만으로는 되돌린 버전인지 가릴 수 없습니다(되돌린 뒤에도 /health 가 배포 전 판 ${excludeVersion} 만 알림) — 배포 기록의 활성 version id 로 확인하세요. ${active}`;
    deps.error(`경고: ${warning}`);
    checks.warnings = [warning];
    checks.health_version_filtered = checks.health;
    versionFilter = null;
    checks.health = await checkHealth({ fetch: deps.fetch, origin: options.origin, expectedVersion, excludeVersion: null, sleep: deps.sleep });
  }
  const healthTarget = expectedVersion ?? (versionFilter ? `배포 전 판(${versionFilter})과 다른 판` : "alive");
  const healthSummary = `시도 ${checks.health.attempts}회, 불일치 ${checks.health.mismatches}회, 마지막 ${checks.health.version ?? checks.health.error ?? checks.health.status}`;
  if (checks.health.ok) deps.log(`/health: ${healthTarget} ${checks.health.consecutive}번 연속 확인 (${healthSummary})`);
  else failures.push(`/health 가 ${HEALTH_CONSECUTIVE}번 연속 ${healthTarget} 를 알리지 않습니다 (${healthSummary}, 마지막 연속 ${checks.health.consecutive}번)${versionFilter && checks.health.version === versionFilter ? ` — 배포 전 판의 응답이 섞여 나옵니다(전파가 늦음). /health·/ready 를 직접 확인하세요` : ""}`);
  if (runReady && !failures.length) {
    checks.ready = await checkReady({ fetch: deps.fetch, origin: options.origin, excludeVersion: versionFilter, notBefore: requestedAt, sleep: deps.sleep });
    const readySummary = `시도 ${checks.ready.attempts}회, ok 아님 ${checks.ready.not_ok}회${checks.ready.cached_not_ok ? `(그중 다시 쓴 응답 ${checks.ready.cached_not_ok}회)` : ""}${checks.ready.previous_version ? `, 배포 전 판 응답 ${checks.ready.previous_version}회` : ""}${checks.ready.cached_counted ? `, 배포 뒤 점검을 다시 쓴 ok ${checks.ready.cached_counted}회(셈)` : ""}${checks.ready.cached_skipped ? `, 다시 쓴 응답(세지 않음) ${checks.ready.cached_skipped}회` : ""}, 마지막 ${checks.ready.error ?? `HTTP ${checks.ready.status} ready=${checks.ready.ready}`}${checks.ready.failed_tables ? ` · 실패 표 ${checks.ready.failed_tables}개` : ""}${checks.ready.missing_rpcs ? ` · 없는 함수 ${checks.ready.missing_rpcs}개` : ""}`;
    if (checks.ready.ok) deps.log(`/ready: ok ${checks.ready.consecutive}번 연속 확인 (${readySummary})`);
    else failures.push(`/ready 가 ${READY_CONSECUTIVE}번 연속 ok 가 아닙니다 (${readySummary})${checks.ready.not_ok ? " — DB 를 쓸 수 없는 버전일 수 있습니다" : checks.ready.previous_version ? " — 배포 전 판의 응답이 이어집니다(전파가 늦음)" : " — 되돌린 버전이 직접 점검한 응답을 받지 못했습니다"}`);
  }
  if (runPublic && !failures.length) {
    checks.public_checks_exit = deps.runPublicChecks({ origin: options.origin, legacyOrigin: options.legacyOrigin, appVersion: expectedVersion });
    if (checks.public_checks_exit !== 0) failures.push(`공개 검사 실패 (종료 코드 ${checks.public_checks_exit})`);
  }
  return { checks, failures };
}

async function runPromote(options, deps, client) {
  const { local, problems, commit } = localPreconditions(deps);
  if (problems.length) { deps.error(`전제 검사 실패 — 승격하지 않습니다:\n- ${problems.join("\n- ")}`); return 2; }
  const directory = releaseDirectory(deps, options, local.appVersion);
  const recordPath = join(directory, `upload-${options.versionId}.json`);
  if (!deps.exists(recordPath)) { deps.error(`이 버전의 업로드 기록이 없습니다: ${recordPath}\n이 스크립트로 업로드하고 대조를 통과한 버전만 승격합니다`); return 2; }
  const record = JSON.parse(deps.readFile(recordPath, "utf8"));
  const mismatch = [];
  if (record.sha256 !== local.sha256) mismatch.push(`업로드한 소스 ${record.sha256} ≠ 현재 src/index.js ${local.sha256}`);
  if (record.commit !== commit) mismatch.push(`업로드 커밋 ${record.commit} ≠ 현재 HEAD ${commit}`);
  if (record.app_version !== local.appVersion) mismatch.push(`업로드 판 ${record.app_version} ≠ ${local.appVersion}`);
  if (record.uploaded?.version_id !== options.versionId) mismatch.push("기록의 버전 ID 가 다릅니다");
  if (record.read_back?.ok === false) mismatch.push(record.read_back.pending ? "업로드가 저장된 버전을 다시 읽기 전에 멈춘 기록입니다(대조 전) — 같은 업로드 명령을 다시 돌려 새 버전을 올리세요" : "업로드 때 저장된 버전을 다시 읽지 못해 현재 버전과 대조하지 못한 기록입니다 — 같은 업로드 명령을 다시 돌려 새 버전을 올리세요");
  else if (!Array.isArray(record.differences) || record.differences.length) mismatch.push("업로드 때 현재 버전과의 대조를 통과하지 못한 기록입니다");
  if (mismatch.length) { deps.error(`업로드 기록과 지금 상태가 다릅니다 — 승격하지 않습니다:\n- ${mismatch.join("\n- ")}`); return 1; }
  const live = liveVersionOf(await client.listDeployments());
  if (live.versionId === options.versionId) { deps.error(`버전 ${options.versionId} 는 이미 100% 배포돼 있습니다`); return 1; }
  const liveVersion = await client.getVersion(live.versionId);
  const target = await client.getVersion(options.versionId);
  // 2026-12-19 (Codex 검토 P1): 대상 버전이 그 업로드가 이어받기로 한 버전 바로 위에 저장됐는지 다시 본다(업로드 때 목록에 없었던 경우까지).
  // 재검토 P2: 목록은 한 쪽에 10개라, 대상이 그 쪽 끝이거나 첫 쪽에 없으면 다음 쪽까지 읽는다.
  const listedBelow = belowInList(await moreVersionPages(client.listVersions, await client.listVersions(), seesBelow(options.versionId)), options.versionId);
  // V22.9.123: export 목록의 변화는 업로드 때와 같은 규칙으로 다시 보고(로컬 번들의 목록과 같을 때만 통과), 업로드 기록에 적힌 변화와도 같아야 한다.
  const exportChange = namedHandlerDelta(liveVersion, target);
  const refuse = compareVersionResources(liveVersion, target, { localNamedHandlers: exportChange ? await readLocalNamedHandlers(deps) : null });
  if (canonical(exportChange) !== canonical(record.export_change ?? null)) refuse.push(`named export 목록의 변화가 업로드 기록과 다릅니다 (기록: ${record.export_change ? describeNamedDelta(record.export_change) : "변화 없음"} → 지금: ${exportChange ? describeNamedDelta(exportChange) : "변화 없음"}). 다시 업로드하세요`);
  const etag = target?.resources?.script?.etag ?? null;
  // V22.9.76 (감사 G-4): 업로드 뒤 대시보드에서 Secret·설정을 바꾸면 새 버전이 만들어져 배포된다. 그 뒤 이 버전을
  //   승격하면 업로드 때 이어받은 옛 Secret 값으로 되돌아간다(Secret 값은 API 로 비교할 수 없어 위 대조는 통과한다).
  if (record.live?.version_id && live.versionId !== record.live.version_id) refuse.push(`업로드 뒤 현재 배포가 바뀌었습니다 (${record.live.version_id} → ${live.versionId}). 그사이 대시보드에서 Secret·설정을 바꿨다면 이 버전은 옛 값을 담고 있으니 다시 업로드하세요`);
  // 버전 바로 아래 버전은 한 번 정해지면 바뀌지 않는다. 업로드 때 확인했으면(after_upload.listed) 목록에서 못 찾아도 넘어가고, 확인하지 못했으면 거부한다.
  const source = record.inherit?.latest_version_id ?? null;
  const verifiedAtUpload = record.inherit?.after_upload?.listed === true;
  if (listedBelow !== undefined) {
    if (!source || listedBelow !== source) refuse.push(`대상 버전 바로 아래가 그 업로드가 이어받기로 한 버전 ${source ?? "(기록 없음)"} 이 아닙니다(${listedBelow ?? "없음"}) — 목록을 읽은 뒤 저장하기 전에 다른 버전이 저장돼 그 바인딩·Secret 을 이어받았을 수 있습니다. 다시 업로드하기 전에 대시보드에서 그 버전을 확인합니다`);
  } else if (!verifiedAtUpload) {
    refuse.push("버전 목록 앞쪽에서 대상 버전을 찾지 못해, 그 업로드가 이어받기로 한 버전 바로 위에 저장됐는지 확인하지 못했습니다(업로드 때도 확인하지 못함) — 같은 업로드 명령을 다시 돌려 새 버전을 올리세요");
  } else {
    deps.log("버전 목록 앞쪽에서 대상 버전을 찾지 못했습니다 — 그 바로 아래 버전은 업로드 때 확인했습니다.");
  }
  if (record.uploaded?.etag && etag !== record.uploaded.etag) refuse.push(`저장된 버전의 etag 가 업로드 때와 다릅니다 (${record.uploaded.etag} → ${etag})`);
  if (refuse.length) { deps.error(`현재 배포와 다릅니다 — 승격하지 않습니다:\n- ${refuse.join("\n- ")}`); return 1; }
  writeRecord(deps, directory, `live-${live.versionId}.json`, liveSnapshot(deps, options, live, liveVersion));
  if (exportChange) deps.log(`named export 목록이 코드대로 바뀝니다(업로드 기록과 같고 로컬 번들의 목록과 같음): ${describeNamedDelta(exportChange)}`);
  const { checks, failures } = await deployAndVerify(options, deps, client, { targetId: options.versionId, previousId: live.versionId, expectedVersion: local.appVersion, expectedSha256: local.sha256, message: `${local.appVersion} sha256:${local.sha256} (이전 ${live.versionId})`, runPublic: options.publicChecks });
  const path = writeRecord(deps, directory, `promote-${options.versionId}.json`, { mode: "promote", at: deps.now().toISOString(), script: options.script, app_version: local.appVersion, commit, sha256: local.sha256, version_id: options.versionId, ...(exportChange ? { export_change: exportChange } : {}), ...checks, failures });
  return finish(deps, failures, path, live.versionId, `${local.appVersion} 버전 ${options.versionId} 100% 배포, 소스 해시·/health${options.publicChecks ? "·공개 검사" : ""} 확인 완료`);
}

async function runRollback(options, deps, client) {
  const live = liveVersionOf(await client.listDeployments());
  if (live.versionId === options.versionId) { deps.error(`버전 ${options.versionId} 는 이미 100% 배포돼 있습니다`); return 1; }
  const liveVersion = await client.getVersion(live.versionId);
  const target = await client.getVersion(options.versionId);
  // V22.9.118 O-4: 서울 DB 전환보다 앞선 버전(옛 시드니 Secret)으로는 내리지 않는다. 넘기려면 --allow-pre-seoul-db 를 일부러 함께 쓴다.
  const floorProblem = rollbackFloorProblem({ script: options.script, versionId: options.versionId, version: target });
  if (floorProblem && !options.allowPreSeoulDb) {
    deps.error(`되돌리지 않습니다 — ${floorProblem}. 그 버전은 옛(시드니) Supabase Secret 을 담고 있어, 옛 프로젝트를 멈춘 뒤에는 모든 DB 요청이 실패합니다. 서울 전환 뒤 버전을 고르세요(Secret 을 먼저 확인했다면 ${ROLLBACK_FLOOR_OVERRIDE} 로만 넘길 수 있습니다)`);
    return 1;
  }
  if (floorProblem) deps.error(`경고: ${ROLLBACK_FLOOR_OVERRIDE} — 하한을 일부러 넘깁니다: ${floorProblem}`);
  // 2026-12-19 (Codex 검토 P1): 이 도구가 올렸지만 저장된 버전을 다시 읽지 못했거나 현재 버전과의 대조를 통과하지 못한 버전(업로드 기록에 그렇게
  // 적힌 것)으로는 되돌리지 않는다. 그런 버전은 --promote 가 받지 않아 한 번도 승격된 적이 없다. 기록이 없는 버전(대시보드에서 만든 것 등)과
  // 기록을 읽지 못한 경우는 예전처럼 아래 대조로만 본다(되돌리기는 급할 때 쓰므로 기록 파일 하나 때문에 막지 않는다).
  let uploadedFound = null;
  try { uploadedFound = findUploadRecord(deps, options, "rollback", options.versionId); } catch (error) { deps.error(`경고: 대상 버전의 업로드 기록을 읽지 못했습니다(${error?.name ?? "Error"}) — 기록 없이 진행합니다`); }
  const uploadedRecord = uploadedFound?.record;
  if (uploadedRecord?.mode === "upload" && (uploadedRecord.read_back?.ok === false || (Array.isArray(uploadedRecord.differences) && uploadedRecord.differences.length > 0))) {
    deps.error(`되돌리지 않습니다 — 버전 ${options.versionId} 는 이 도구가 올렸지만 ${uploadedRecord.read_back?.ok === false ? "저장된 버전을 다시 읽지 못해 현재 버전과 대조하지 못한" : "현재 버전과의 대조를 통과하지 못한"} 버전입니다(기록: ${uploadedFound.path}). 한 번도 승격되지 않은 버전이라 되돌리기 대상이 아닙니다`);
    return 1;
  }
  // 재검토 P1: 업로드 뒤 확인 칸(after_upload)이 있는 기록(이 도구의 2026-12-19 뒤 업로드)은 그 버전이 이어받기로 한 버전 바로 위에 있는지 목록으로
  // 다시 본다. 업로드 때 목록에 없어 승격 때로 미룬 버전은 승격이 거부돼도 기록은 그대로라, 여기서 보지 않으면 되돌리기로 배포될 수 있었다. 목록에서
  // 못 찾으면 업로드 때 확인한 것만 넘긴다(경고). 그 칸이 없는 예전 기록은 예전처럼 아래 대조로만 본다(운영의 되돌리기 대상은 모두 그런 기록이다).
  const afterUpload = uploadedRecord?.mode === "upload" ? uploadedRecord.inherit?.after_upload : undefined;
  if (afterUpload && typeof afterUpload === "object") {
    const source = uploadedRecord.inherit?.latest_version_id ?? null;
    let below;
    let listProblem = null;
    try {
      below = belowInList(await moreVersionPages(client.listVersions, await client.listVersions(), seesBelow(options.versionId)), options.versionId);
    } catch (error) {
      listProblem = readBackErrorSummary(error);
    }
    const unseen = listProblem ? `버전 목록을 읽지 못해(${listProblem})` : "버전 목록 앞쪽에서 찾지 못해";
    if (below !== undefined && (!source || below !== source)) {
      deps.error(`되돌리지 않습니다 — 버전 ${options.versionId} 바로 아래가 그 업로드가 이어받기로 한 버전 ${source ?? "(기록 없음)"} 이 아닙니다(${below ?? "없음"}). 다른 버전의 바인딩·Secret 을 이어받았을 수 있는 버전입니다(기록: ${uploadedFound.path})`);
      return 1;
    }
    if (below === undefined && afterUpload.listed !== true) {
      deps.error(`되돌리지 않습니다 — 버전 ${options.versionId} 는 업로드 때 이어받은 버전을 확인하지 못했고, 지금도 ${unseen} 확인하지 못했습니다(기록: ${uploadedFound.path})`);
      return 1;
    }
    if (below === undefined) deps.error(`경고: ${unseen} 대상 버전이 이어받은 버전을 다시 보지 못했습니다 — 업로드 때 확인한 기록으로 진행합니다`);
  }
  // V22.9.123 (독립 검토 P2): 되돌릴 버전은 다른(앞선) 코드다. export 목록이 바뀐 판을 승격한 뒤에는 앞 판과 named_handlers 가 다른 것이
  // 정상이고, 그 칸까지 같아야 한다면 도구로는 앞 판에 되돌릴 수 없다. 바인딩·script_runtime·handlers 는 그대로 견주고, export 목록의 변화는
  // 막지 않고 출력과 기록에 남긴다.
  const refuse = compareVersionResources(liveVersion, target, { skipNamedHandlers: true });
  if (refuse.length) { deps.error(`되돌릴 버전의 바인딩·런타임이 현재와 다릅니다 — 대시보드에서 확인하세요:\n- ${refuse.join("\n- ")}`); return 1; }
  const exportChange = namedHandlerDelta(liveVersion, target);
  if (exportChange) deps.log(`되돌릴 버전의 named export 목록은 현재 버전과 다릅니다(코드가 다른 버전이라 그렇습니다 — 막지 않음): ${describeNamedDelta(exportChange)}`);
  const directory = releaseDirectory(deps, options, "rollback");
  writeRecord(deps, directory, `live-${live.versionId}.json`, liveSnapshot(deps, options, live, liveVersion));
  // V22.9.118 O-4(독립 검토 P3-4): 배포 전 /health 의 판을 적어 두고, 되돌린 뒤 /health·/ready 는 그 판과 다른 응답만 센다(전파 중에는 이전 버전
  // 인스턴스가 답할 수 있다). 읽지 못하면(지금 버전이 망가졌을 수 있다) 되돌리기는 그대로 하되 판으로 가리지 않고 경고를 남긴다.
  // 되돌린 뒤에도 그 판만 알리면(판 이름이 같은 버전) 경고를 남기고 판 제외 없이 확인한다(재검토 P2, deployAndVerify).
  const before = await readHealthVersion({ fetch: deps.fetch, origin: options.origin });
  if (!before.version) deps.error(`경고: 되돌리기 전 /health 의 판을 읽지 못했습니다(${before.error ?? `HTTP ${before.status}`}) — 되돌린 뒤 응답이 되돌린 버전의 것인지 판으로 가리지 않습니다`);
  // The public checks compare the site with the local release, which is the code being rolled
  // back, so after a rollback the deployment, /health liveness and /ready (V22.9.118 O-4) are verified.
  const { checks, failures } = await deployAndVerify(options, deps, client, { targetId: options.versionId, previousId: live.versionId, expectedVersion: null, expectedSha256: null, message: `rollback to ${options.versionId} (이전 ${live.versionId})`, runPublic: false, runReady: true, excludeVersion: before.version });
  const floor = floorProblem ? { ok: false, overridden: true, problem: floorProblem } : { ok: true, number: target?.number ?? null, created_on: target?.metadata?.created_on ?? null };
  const path = writeRecord(deps, directory, `rollback-${options.versionId}.json`, { mode: "rollback", at: deps.now().toISOString(), script: options.script, version_id: options.versionId, floor, before, ...(exportChange ? { export_change: exportChange } : {}), ...checks, failures });
  const warned = checks.warnings?.length ? `, 경고 ${checks.warnings.length}건 — 판 이름이 같아 응답으로는 되돌린 버전을 가리지 못했습니다(활성 version id 로 확인)` : "";
  return finish(deps, failures, path, live.versionId, `버전 ${options.versionId} 로 되돌림 (/health 판 ${checks.health.version ?? "?"}, /ready ok${warned})`, "되돌리기 전 배포 버전");
}

// V22.9.118 O-4: 실행할 수 있는 되돌리기 명령 줄을 출력하지 않는다(2026-10-19 사고 뒤 규칙: 출력·문서의 예시가 그대로 실행됐다).
// 그 전 배포 버전은 id 만 기록으로 적는다. 되돌릴지는 사람이 정하고, 명령은 사람이 직접 쓴다.
function finish(deps, failures, path, previousId, success, previousLabel = "되돌리기 대상") {
  const previous = `${previousLabel}(기록만): ${previousId}`;
  if (failures.length) {
    deps.error(`배포 후 확인 실패:\n- ${failures.join("\n- ")}\n기록: ${path}\n${previous}`);
    return 1;
  }
  deps.log(`${success}. 기록: ${path}`);
  deps.log(previous);
  return 0;
}

// Exit codes: 0 done, 1 refused or a check failed, 2 usage, credentials or local preconditions.
export async function runDeploy(argv, deps) {
  try {
    const options = parseArgs(argv);
    if (options.mode === "dry-run") return await runDryRun(options, deps);
    const { token, accountId } = readCredentials(deps.env);
    const client = createCloudflareClient({ fetch: deps.fetch, token, accountId, script: options.script });
    if (options.mode === "promote") return await runPromote(options, deps, client);
    if (options.mode === "rollback") return await runRollback(options, deps, client);
    return await runUpload(options, deps, client);
  } catch (error) {
    deps.error(error instanceof UsageError ? error.message : `중단: ${error.message}`);
    return error instanceof UsageError ? 2 : 1;
  }
}

// 2026-12-19 (Codex 검토 P2): 같은 폴더의 임시 파일에 다 쓴 뒤 이름을 바꿔 넣는다(덮어쓰는 도중에 멈춰도 반쪽 기록이 남지 않게).
// 재검토 P1: 있던 기록을 바로 덮어쓰는 길을 없앴다 — 예전에는 임시 파일 쓰기·이름 바꾸기가 안 되면 기록을 바로 썼고, 그것마저 도중에 멈추면(예: 디스크가
// 참) 반쪽 기록이 남아 되돌리기 가드가 ‘기록을 읽지 못함’ 으로 풀렸다. 이제 임시 파일을 못 쓰면 그 파일만 치우고 오류를 낸다. 이름 바꾸기가 잠깐 막히면
// (Windows 에서 다른 프로그램이 파일을 잡고 있을 때의 EPERM·EACCES·EBUSY) 0.1·0.3·0.9초 기다리며 다시 해 보고, 그래도 안 되면 새 기록을 임시 파일에
// 남긴 채 오류를 낸다. 어느 쪽이든 있던 기록은 바뀌지 않는다.
export const RENAME_RETRY_MS = Object.freeze([100, 300, 900]);
const RENAME_RETRY_CODES = new Set(["EPERM", "EACCES", "EBUSY"]);
function waitSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
export function writeFileReplacing(path, data, fs = { writeFileSync, renameSync, unlinkSync, existsSync }, pid = process.pid, wait = waitSync) {
  const temporary = `${path}.${pid}.tmp`;
  try {
    fs.writeFileSync(temporary, data);
  } catch (error) {
    try { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); } catch { /* 임시 파일을 못 지워도 있던 기록은 그대로다 */ }
    throw error;
  }
  for (let attempt = 0; ; attempt += 1) {
    try {
      fs.renameSync(temporary, path);
      return "renamed";
    } catch (error) {
      if (!RENAME_RETRY_CODES.has(error?.code) || attempt >= RENAME_RETRY_MS.length) {
        throw Object.assign(new Error(`기록을 바꿔 넣지 못했습니다(${typeof error?.code === "string" ? error.code : "Error"}) — 있던 기록은 그대로이고, 새 기록은 ${temporary} 에 남겼습니다`), { cause: error, temporary });
      }
      wait(RENAME_RETRY_MS[attempt]);
    }
  }
}

function gitOutput(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  if (result.error || result.status !== 0) throw new Error(`git ${args.join(" ")} 실패: ${String(result.stderr || result.error?.message || "").trim()}`);
  return result.stdout;
}

export function defaultDeps(root) {
  return {
    root,
    env: process.env,
    fetch: globalThis.fetch,
    git: {
      head: () => gitOutput(root, ["rev-parse", "HEAD"]).trim(),
      trackedChanges: () => gitOutput(root, ["status", "--porcelain", "--untracked-files=no"]).split("\n").filter(Boolean),
    },
    build: () => buildFromModulesRoot(resolve(root, "src/modules")),
    // V22.9.123: 로컬 번들의 named export 목록(namedHandlersOfModule). 저장된 버전의 목록이 현재 버전과 다를 때만 읽는다.
    localNamedHandlers: async () => namedHandlersOfModule(await import(pathToFileURL(resolve(root, "src/index.js")).href)),
    readFile: readFileSync,
    // 2026-12-19 (Codex 검토 P2·재검토 P1): 기록은 같은 폴더의 임시 파일에 다 쓴 뒤 이름을 바꿔 넣는다(writeFileReplacing — 있던 기록을 바로 덮어쓰지 않는다).
    writeFile: (path, data) => { writeFileReplacing(path, data); },
    exists: existsSync,
    mkdir: (directory) => mkdirSync(directory, { recursive: true }),
    listDirectories: (directory) => existsSync(directory) ? readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort() : [],
    now: () => new Date(),
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    log: (line) => console.log(line),
    error: (line) => console.error(line),
    runPublicChecks: ({ origin, legacyOrigin, appVersion }) => {
      const args = [resolve(root, "tools/verify-deployment-v22920.mjs"), "--origin", origin, "--version", appVersion];
      if (legacyOrigin) args.push("--legacy-origin", legacyOrigin);
      return spawnSync(process.execPath, args, { cwd: root, stdio: "inherit", windowsHide: true }).status ?? 1;
    },
  };
}

// Runs only as a script; the harness imports this file and drives it against a fake API.
const entry = process.argv[1] ? resolve(process.argv[1]) : "";
const self = fileURLToPath(import.meta.url);
if (process.platform === "win32" ? entry.toLowerCase() === self.toLowerCase() : entry === self) {
  process.exitCode = await runDeploy(process.argv.slice(2), defaultDeps(resolve(dirname(self), "..")));
}
