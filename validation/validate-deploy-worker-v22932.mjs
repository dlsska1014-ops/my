// V22.9.32 — 배포 스크립트 tools/deploy-worker-version.mjs 를 가짜 Cloudflare API 로 검증한다.
//
// 대시보드에 3MB 를 붙여넣던 배포를 Versions API 업로드 → 대조 → 승격으로 바꿨다. 이 스크립트는
// 운영 Worker 의 바인딩·Secret·런타임 설정에 닿을 수 있는 자동 경로라서, 실제 API 를 부르지 않고
// 하네스 안에서 다음을 고정한다.
//   - dry-run 과 인자·자격 오류는 네트워크를 쓰지 않는다.
//   - 업로드는 현재 배포 버전의 바인딩 전부를 inherit(latest, strict)로 넘기고 호환 설정을 그대로
//     옮기며, 배포(POST /deployments)는 하지 않는다. 바인딩을 읽지 못하면 올리지 않는다.
//   - 실제 Versions API 는 inherit 의 version_id 로 "latest" 만 받는다(버전 ID 는 10057, 2026-10-09 첫 실행).
//     latest 는 최신 버전이므로, 최신 버전이 현재 배포 버전(또는 그 위가 모두 이 스크립트가 그 버전에서 차례로 올린 버전)이
//     아니면 올리지 않는다. 가짜 API 도 실제처럼 버전 ID 를 거부하고 최신 버전에서 이어받으며, 버전 목록은 한 쪽에 10개씩 준다.
//   - 저장된 버전의 바인딩·script_runtime·handlers 가 현재와 다르면 승격하지 않는다.
//   - 승격은 업로드 기록·현재 소스·HEAD·etag 가 맞을 때만 하고, 승격 뒤 배포 상태·소스 해시·
//     /health·공개 검사를 확인한다. 실패하면 되돌리기 대상 버전 id 만 기록으로 알리고(V22.9.118 O-4: 실행할 수 있는
//     되돌리기 명령 줄은 출력하지 않는다) 스스로 되돌리지 않는다.
//   - V22.9.118 O-4: 되돌리기는 서울 DB 전환 버전(#333)보다 앞선 버전을 거절하고(--allow-pre-seoul-db 로만 넘김),
//     되돌린 뒤 /health 에 더해 /ready 가 연속으로 ok 여야 통과다. 되돌리기 전 /health 의 판을 적어 두고 그 판의 응답은
//     세지 않으며, 인스턴스가 다시 쓴 /ready(cached:true)도 세지 않는다(독립 검토 P3-4).
//   - 재검토(2026-11-12): 다시 쓴 /ready 는 ok 가 아니면 ‘준비 안 됨’, ok 면 checked_at 이 배포 요청 뒤일 때만 센다. 되돌린 뒤에도 /health 가
//     배포 전 판만 알리면(판 이름이 같은 버전) 실패가 아니라 경고이고, 판 제외 없이 /health·/ready 로 종료 코드를 정한다. 승격 경로는 그대로다.
//   - 토큰은 로그·기록 파일에 남지 않고, 바인딩 값은 해시로만 저장한다.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "../tools/build-worker.mjs";
import { HEALTH_CONSECUTIVE, HEALTH_DELAY_MS, HEALTH_MAX_ATTEMPTS, READ_BACK_DELAYS_MS, READY_CACHE_WAIT_MS, READY_CONSECUTIVE, READY_MAX_ATTEMPTS, RENAME_RETRY_MS, ROLLBACK_FLOORS, ROLLBACK_FLOOR_OVERRIDE, VERSION_LIST_MAX_PAGES, VERSION_PAGE_SIZE, belowInList, canonical, commandLine, compareVersionResources, createCloudflareClient, defaultDeps, deployedScriptSha256, describeNamedDelta, inheritSourceCheck, liveVersionOf, moreVersionPages, namedHandlerDelta, namedHandlersOfModule, parseArgs, readBackErrorSummary, readBackVersion, rollbackFloorProblem, runDeploy, writeFileReplacing } from "../tools/deploy-worker-version.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const throwsLike = (fn, pattern, message) => { assert.throws(fn, pattern, message); checks += 1; };

const root = fileURLToPath(new URL("../", import.meta.url));
const sourceBytes = readFileSync(resolve(root, "src/index.js"));
const SOURCE_SHA = sha256(sourceBytes);
// V22.9.181: 번들 글은 한 벌만 만들어 시험마다 함께 쓴다(harness 의 readFile 도 이 바이트를 준다). 도구가 번들 글에서 뗀 판 이름은 그 글 전체를 붙잡으므로(V8 의 잘린 글), 시험마다 새로 읽은
// 17 MB 글이 기록에 매달려 남았다 — 힙을 4,146 MB 까지 써서, 번들이 17.7 MB 가 되자 기본 한도(4 GB)를 넘어 검사가 도중에 끝났다.
const sourceText = sourceBytes.toString("utf8");
sourceBytes.toString = (encoding, ...range) => encoding === "utf8" && !range.length ? sourceText : Buffer.prototype.toString.call(sourceBytes, encoding, ...range);
const APP_VERSION = (sourceText.match(/const APP_VERSION = "([^"]+)"/) || [])[1];
const TOKEN = `fake-token-${"q".repeat(30)}`;
const ACCOUNT = "0123456789abcdef0123456789abcdef";
const SCRIPT = "kakao-accountbook";
const ORIGIN = "https://malhaebook.com";
const HEAD = "a".repeat(40);
const LIVE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
// 2026-12-19: 목록을 읽은 뒤 저장하기 전에 끼어드는 버전(raceBeforePost)
const RACE_ID = "33333333-3333-4333-8333-333333333333";
const API_PREFIX = `/client/v4/accounts/${ACCOUNT}/workers/scripts/${SCRIPT}`;
const PLAIN_VALUE = "PLAIN-VALUE-MUST-NOT-BE-STORED";
// 2026-12-19: 가짜 API 가 저장 직후 읽기 오류 글에 섞는 표식(토큰·바인딩 값) — 그 글이 기록·출력에 옮겨지면 보인다
const SERVER_MARK = `${TOKEN} ${PLAIN_VALUE}`;
const LIVE_BINDINGS = [
  { name: "APP_NAME", type: "plain_text", text: PLAIN_VALUE },
  { name: "SUPABASE_URL", type: "plain_text", text: "https://example.invalid" },
  { name: "SUPABASE_SERVICE_ROLE_KEY", type: "secret_text" },
  { name: "KAKAO_SKILL_SECRET", type: "secret_text" },
  { name: "OPS_MONITOR", type: "service", service: "malhaebook-monitor", environment: "production" },
];
const LIVE_RUNTIME = { compatibility_date: "2026-06-16", compatibility_flags: [], usage_model: "standard" };
const everyText = [];

// ---------------------------------------------------------------------------
// 가짜 Cloudflare API: 배포 목록, 버전 조회·업로드(inherit 해석·strict), 배포 생성, content/v2, /health
// ---------------------------------------------------------------------------
function fakeCloudflare(options = {}) {
  const versions = new Map();
  const contents = new Map();
  const calls = [];
  let counter = 0;
  // 2026-12-19: readBackMisses = 새로 저장한 버전마다 처음 몇 번의 GET /versions/<id> 를 404(100146)로 돌려준다(실제 2026-11-22·12-18 의 저장 직후 읽기),
  // readBackError = 새로 저장한 버전의 GET 을 그 HTTP 상태로 늘 거부한다. 시험 중에 options 를 바꾸면 다음 요청부터 그 값이다.
  const uploadedIds = new Set();
  const misses = new Map();
  const reads = new Map();
  let healthCalls = 0;
  let readyCalls = 0;
  // V22.9.118 O-4: 되돌리기 하한(서울 DB 전환 #333, 2026-11-05) 뒤의 번호·시각으로 둔다(예전 40·2026-10-07 은 하한보다 앞이라 되돌리기 장면이 거절된다).
  versions.set(LIVE_ID, {
    id: LIVE_ID,
    number: 349,
    metadata: { created_on: "2026-11-10T06:15:19Z", source: "dash" },
    resources: {
      bindings: options.liveBindings ?? structuredClone(LIVE_BINDINGS),
      // V22.9.123: liveNamed = 현재 버전의 named export 목록, uploadedNamed = 새로 저장되는 버전의 목록(없으면 현재와 같다).
      script: { etag: "etag-live", handlers: ["fetch", "scheduled"], named_handlers: structuredClone(options.liveNamed ?? []) },
      script_runtime: { ...structuredClone(LIVE_RUNTIME), ...(options.liveRuntimeExtra ?? {}) },
    },
  });
  contents.set(LIVE_ID, Buffer.from("// previous release\n"));
  if (options.newerVersion) {
    // 대시보드에서 저장만 하고 배포하지 않은 더 새 버전 — inherit latest 의 출처가 현재 배포 버전이 아니게 된다
    const newer = structuredClone(versions.get(LIVE_ID));
    newer.id = OTHER_ID;
    newer.number = 350;
    newer.resources.bindings.find((b) => b.name === "APP_NAME").text = "NEWER-UNDEPLOYED";
    versions.set(OTHER_ID, newer);
  }
  const newest = () => [...versions.values()].at(-1);
  const deployments = [{
    id: "deployment-live",
    created_on: "2026-10-07T00:00:00Z",
    source: "dash",
    strategy: "percentage",
    versions: options.split ? [{ version_id: LIVE_ID, percentage: 90 }, { version_id: OTHER_ID, percentage: 10 }] : [{ version_id: LIVE_ID, percentage: 100 }],
  }];
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const success = (result) => json(200, { success: true, errors: [], messages: [], result });
  const failure = (status, code, message) => json(status, { success: false, errors: [{ code, message }], messages: [], result: null });

  async function fetch(url, init = {}) {
    const request = new Request(url, init);
    const target = new URL(request.url);
    const isApi = target.origin === "https://api.cloudflare.com" && target.pathname.startsWith(API_PREFIX);
    const call = { method: request.method, origin: target.origin, path: isApi ? target.pathname.slice(API_PREFIX.length) : target.pathname, query: target.search, authorization: request.headers.get("authorization") };
    calls.push(call);
    if (target.origin === ORIGIN && target.pathname === "/health") {
      // healthSequence: 배포가 퍼지는 동안처럼 이전 판("old")과 새 판("new")이 섞여 나오는 응답 순서
      const scripted = options.healthSequence?.[healthCalls];
      healthCalls += 1;
      // V22.9.118 O-4: healthFailFirst 는 첫 /health 를 읽을 수 없는 답(500, JSON 아님)으로 — 되돌리기 전 판을 못 읽는 장면.
      if (options.healthFailFirst && healthCalls === 1) return new Response("worker error", { status: 500, headers: { "content-type": "text/plain" } });
      const current = deployments[0].versions[0].version_id === LIVE_ID ? "V-OLD" : APP_VERSION;
      const version = scripted ? (scripted === "old" ? "V-OLD" : APP_VERSION) : options.healthVersion ?? current;
      call.version = version;
      return json(200, { alive: true, version, missing_count: 0 });
    }
    if (target.origin === ORIGIN && target.pathname === "/ready") {
      // V22.9.118 O-4: readySequence 는 "ok"·"down"·"cached"(인스턴스가 다시 쓴 ok)·"old"(이전 판 인스턴스의 ok) 순서(없으면 options.readyDown 이면
      // 늘 503, 아니면 늘 200). 판은 /health 처럼 지금 배포된 버전의 것이고, "old" 만 이전 판(V-OLD)이다.
      // 재검토: "fresh"(배포 요청 뒤 점검을 다시 쓴 ok)·"cdown"(다시 쓴 503)·"nostamp"(점검 시각 칸 없는 다시 쓴 ok). "cached" 의 checked_at 은
      // 하네스 now(배포 요청 시각)와 같아 뒤가 아니다. healthVersion 을 주면 /ready 도 그 판을 알린다(판 이름이 같은 버전 장면).
      const scripted = options.readySequence?.[readyCalls];
      readyCalls += 1;
      const down = scripted ? scripted === "down" || scripted === "cdown" : !!options.readyDown;
      const current = deployments[0].versions[0].version_id === LIVE_ID ? "V-OLD" : APP_VERSION;
      const version = scripted === "old" ? "V-OLD" : options.healthVersion ?? current;
      const reuse = scripted === "cached" ? { cached: true, checked_at: "2026-10-08T00:00:00.000Z" }
        : scripted === "fresh" || scripted === "cdown" ? { cached: true, checked_at: "2026-10-08T00:00:03.000Z" }
        : scripted === "nostamp" ? { cached: true } : {};
      call.ready = !down;
      call.version = version;
      return down
        ? json(503, { ok: false, ready: false, version, failed_tables: ["users", "transactions"], missing_rpcs: [], ...reuse })
        : json(200, { ok: true, ready: true, version, failed_tables: [], missing_rpcs: [], ...reuse });
    }
    if (!isApi) throw new Error(`fake: unexpected request ${request.method} ${target.href}`);
    if (call.authorization !== `Bearer ${TOKEN}`) return failure(403, 10000, "Authentication error");
    if (request.method === "GET" && call.path === "/deployments") return success({ deployments: structuredClone(deployments) });
    if (request.method === "GET" && call.path === "/versions") {
      if (options.versionListShape === "bad") return success({});
      // 2026-12-19 (재검토): versionListError = 목록을 그 HTTP 상태로 거부한다(시험 중에 바꾸면 다음 요청부터).
      if (options.versionListError) return failure(options.versionListError, 10013, `fake: temporary error ${SERVER_MARK}`);
      // 2026-12-19: hideUploadedFromList = 새로 저장한 버전이 목록에 아직 안 보이는 장면(저장 직후 읽기가 늦던 것처럼).
      // 재검토: hideFromList = 그 id 들을 목록에서 뺀다(목록이 늦게 반영돼 끼어든 버전이 아직 안 보이는 장면).
      const hidden = new Set(options.hideFromList ?? []);
      const listed = [...versions.values()].reverse().filter(({ id }) => !(options.hideUploadedFromList && uploadedIds.has(id)) && !hidden.has(id));
      // 재검토 P2: 실제 API 처럼 한 쪽에 10개(page 기본 1). ignorePage = 쪽 번호를 받지 않고 늘 첫 쪽을 주는 답.
      const page = options.ignorePage ? 1 : Math.max(1, Number(target.searchParams.get("page") ?? 1) || 1);
      return success({ items: listed.slice((page - 1) * 10, page * 10).map(({ id, number, metadata }) => structuredClone({ id, number, metadata })) });
    }
    if (request.method === "GET" && call.path.startsWith("/versions/")) {
      const id = call.path.slice("/versions/".length);
      if (uploadedIds.has(id)) {
        // onReadBack(id, n) = 새로 저장한 버전의 n 번째 GET 을 답하기 바로 전(그때 이미 무엇이 기록됐는지 보는 데 쓴다).
        const n = (reads.get(id) ?? 0) + 1;
        reads.set(id, n);
        options.onReadBack?.(id, n);
        if (options.readBackError) return failure(options.readBackError, 10013, `fake: temporary error ${SERVER_MARK}`);
        // readBackSequence = n 번째 GET 의 답을 차례로: 404(100146)·다른 상태(10013)·"errors-object"(errors 가 배열이 아닌 404). 다 쓰면 평소대로.
        const scripted = options.readBackSequence?.[n - 1];
        if (scripted === "errors-object") return json(404, { success: false, errors: {}, messages: [], result: null });
        if (scripted === 404) return failure(404, 100146, `The requested Worker version could not be found ${SERVER_MARK}`);
        if (scripted) return failure(scripted, 10013, `fake: temporary error ${SERVER_MARK}`);
        if ((misses.get(id) ?? 0) < (options.readBackMisses ?? 0)) {
          misses.set(id, (misses.get(id) ?? 0) + 1);
          return failure(404, 100146, `The requested Worker version could not be found ${SERVER_MARK}`);
        }
      }
      const version = versions.get(id);
      if (!version) return failure(404, 10007, "version not found");
      const copy = structuredClone(version);
      // 실제 GET /versions/<id> 에는 시작 시간(startup_time_ms)이 없다(2026-12-18 완료 스크립트의 기록 — 저장 응답에만 온다). readBackStartup 을 주면 그 값을 넣는다.
      if (uploadedIds.has(id)) { if (typeof options.readBackStartup === "number") copy.startup_time_ms = options.readBackStartup; else delete copy.startup_time_ms; }
      // 재검토 P3: mutateReadBack = 새로 저장한 버전을 다시 읽은 사본만 바꾼다(저장 응답은 그대로 — 대조가 다시 읽은 것으로 되는지 본다).
      if (uploadedIds.has(id)) options.mutateReadBack?.(copy);
      return success(copy);
    }
    if (request.method === "POST" && call.path === "/versions") {
      if (options.uploadError) return failure(400, 10021, "Uncaught SyntaxError at index.js");
      // 2026-12-19: raceBeforePost = 목록을 읽은 뒤 저장하기 전에 다른 버전(RACE_ID — 보이는 바인딩은 같고 Secret 만 다를 수 있는 것)이 저장되는 장면. 한 번만.
      if (options.raceBeforePost) {
        options.raceBeforePost = false;
        const race = structuredClone(newest());
        race.id = RACE_ID;
        race.metadata = { created_on: "2026-11-11T00:00:00Z", source: "dash" };
        versions.set(RACE_ID, race);
      }
      const form = await request.formData();
      const metadata = JSON.parse(await form.get("metadata").text());
      const file = form.get(metadata.main_module);
      call.upload = { metadata, metadataType: form.get("metadata").type, file: { name: file.name, type: file.type, bytes: Buffer.from(await file.arrayBuffer()) } };
      const strict = target.searchParams.get("bindings_inherit") === "strict";
      const bindings = [];
      for (const binding of metadata.bindings ?? []) {
        if (binding.type !== "inherit") { bindings.push(binding); continue; }
        if (binding.version_id !== undefined && binding.version_id !== "latest") {
          return failure(400, 10057, `inherit binding '${binding.name}' is invalid: 'version_id' value '${binding.version_id}' is invalid, only the literal 'latest' is supported by this API`);
        }
        const from = newest();
        const found = binding.name === options.hideFromInherit ? null : from?.resources.bindings.find((b) => b.name === (binding.old_name || binding.name));
        if (!found) {
          if (strict) return failure(400, 10021, `binding ${binding.name} could not be inherited`);
          continue;
        }
        bindings.push({ ...structuredClone(found), name: binding.name });
      }
      counter += 1;
      const id = `${String(counter).padStart(8, "0")}-0000-4000-8000-000000000000`;
      const created = {
        id,
        number: 349 + counter,
        metadata: { created_on: "2026-11-11T00:00:00Z", source: "api" },
        startup_time_ms: 41,
        resources: {
          bindings,
          script: { etag: sha256(call.upload.file.bytes), handlers: ["fetch", "scheduled"], named_handlers: structuredClone(options.uploadedNamed ?? options.liveNamed ?? []) },
          script_runtime: { compatibility_date: metadata.compatibility_date, compatibility_flags: metadata.compatibility_flags ?? [], usage_model: metadata.usage_model ?? "bundled" },
        },
      };
      options.mutateUploaded?.(created);
      versions.set(id, created);
      uploadedIds.add(id);
      contents.set(id, call.upload.file.bytes);
      return success(structuredClone(created));
    }
    if (request.method === "POST" && call.path === "/deployments") {
      call.body = await request.json();
      const deployment = { id: `deployment-${calls.length}`, created_on: "2026-10-08T00:00:01Z", source: "api", strategy: call.body.strategy, versions: call.body.versions, annotations: call.body.annotations };
      if (!options.ignoreDeploy) deployments.unshift(deployment);
      return success(structuredClone(deployment));
    }
    if (request.method === "GET" && call.path === "/content/v2") {
      const active = deployments[0].versions[0].version_id;
      if (options.contentMode === "json") return success({ id: active });
      const bytes = options.contentMode === "mismatch" ? Buffer.from("// not the uploaded source\n") : contents.get(active);
      const form = new FormData();
      form.append("index.js", new Blob([bytes], { type: "application/javascript+module" }), "index.js");
      return new Response(form, { headers: { "cf-entrypoint": "index.js" } });
    }
    return failure(404, 10000, `fake: no route ${request.method} ${call.path}`);
  }
  return { fetch, calls, versions, deployments, options };
}

function harness({ fake = null, env = { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT }, trackedChanges = [], buildText = null, overrides = {}, publicExit = 0, files = new Map(), localNamed = [] } = {}) {
  const logs = [];
  const publicRuns = [];
  const network = [];
  const sleeps = [];
  // V22.9.123: localNamed = 로컬 번들에서 뽑은 named export 목록(배열), 읽기 실패 장면은 Error. h.named.list 를 바꾸면 다음 읽기부터 그 값이다.
  const named = { list: localNamed, calls: 0 };
  const deps = {
    root,
    env,
    fetch: fake ? fake.fetch : async (url) => { network.push(String(url)); throw new Error("network must not be used"); },
    git: { head: () => HEAD, trackedChanges: () => trackedChanges },
    build: () => ({ text: buildText ?? sourceText }),
    localNamedHandlers: async () => {
      named.calls += 1;
      if (named.list instanceof Error) throw named.list;
      // { throwValue } = Error 가 아닌 값을 던지는 장면(독립 검토 P3-3).
      if (named.list && typeof named.list === "object" && !Array.isArray(named.list) && "throwValue" in named.list) throw named.list.throwValue;
      return structuredClone(named.list);
    },
    readFile: (path, encoding) => {
      if (files.has(path)) return files.get(path);
      const name = Object.keys(overrides).find((key) => resolve(root, key) === path);
      return name ? overrides[name] : !encoding && path === resolve(root, "src/index.js") ? sourceBytes : readFileSync(path, encoding);
    },
    writeFile: (path, data) => files.set(path, data),
    exists: (path) => files.has(path),
    mkdir: () => {},
    listDirectories: (directory) => [...new Set([...files.keys()].filter((path) => path.startsWith(directory + sep)).map((path) => path.slice(directory.length + 1).split(sep)[0]))],
    now: () => new Date("2026-10-08T00:00:00.000Z"),
    sleep: async (ms) => { sleeps.push(ms); },
    log: (line) => logs.push(String(line)),
    error: (line) => logs.push(String(line)),
    runPublicChecks: (args) => { publicRuns.push(args); return publicExit; },
  };
  const h = { deps, files, logs, publicRuns, network, sleeps, named, output: () => logs.join("\n") };
  everyText.push(() => [h.output(), ...[...files.values()].map(String)].join("\n"));
  return h;
}

const posts = (fake, path) => fake.calls.filter((c) => c.method === "POST" && c.path === path).length;
const recordOf = (h, prefix) => {
  const entry = [...h.files.entries()].find(([path]) => path.includes(prefix));
  return entry ? { path: entry[0], data: JSON.parse(entry[1]) } : null;
};
// 업로드 뒤에 저장된(배포하지 않은) 버전 count 개를 목록 맨 위에 더한다 — 목록 쪽 넘김 장면.
const addNewerVersions = (fake, count) => {
  for (let i = 0; i < count; i += 1) {
    const id = `dddddddd-0000-4000-8000-${String(i).padStart(12, "0")}`;
    fake.versions.set(id, { ...structuredClone(fake.versions.get(LIVE_ID)), id, number: 900 + i });
  }
};
const versionListCalls = (fake, from) => fake.calls.slice(from).filter((c) => c.method === "GET" && c.path === "/versions");
async function upload(fakeOptions = {}, harnessOptions = {}) {
  const fake = fakeCloudflare(fakeOptions);
  const h = harness({ fake, ...harnessOptions });
  const code = await runDeploy([], h.deps);
  const created = fake.calls.find((c) => c.method === "POST" && c.path === "/versions" && c.upload);
  const newId = [...fake.versions.keys()].find((id) => id !== LIVE_ID) ?? null;
  return { fake, h, code, created, newId };
}

// ---------------------------------------------------------------------------
// 1. 인자 — 모드는 하나, 버전 ID 는 UUID, origin 은 https 만
// ---------------------------------------------------------------------------
eq(parseArgs([]).mode, "upload", "인자가 없으면 업로드(배포 아님)다");
eq(parseArgs(["--promote", LIVE_ID]).mode, "promote", "--promote 는 버전 ID 를 받는다");
throwsLike(() => parseArgs(["--dry-run", "--rollback", LIVE_ID]), /하나만/, "모드 두 개를 함께 받지 않는다");
throwsLike(() => parseArgs(["--promote"]), /값이 필요/, "--promote 에 버전 ID 가 없으면 거부한다");
throwsLike(() => parseArgs(["--promote", "latest"]), /버전 ID 형식/, "UUID 가 아닌 버전 ID 를 거부한다");
throwsLike(() => parseArgs(["--state", "x.json"]), /dry-run/, "--state 는 dry-run 에서만 받는다");
throwsLike(() => parseArgs(["--origin", "http://malhaebook.com"]), /https origin/, "https 가 아닌 origin 을 거부한다");
throwsLike(() => parseArgs(["--chek"]), /알 수 없는 인자/, "오타 인자를 거부한다");
throwsLike(() => liveVersionOf([]), /찾지 못했습니다/, "배포 목록이 비면 멈춘다");

// ---------------------------------------------------------------------------
// 2. 네트워크 없는 경로 — dry-run, 자격 없음, 전제 검사 실패
// ---------------------------------------------------------------------------
{
  const h = harness();
  eq(await runDeploy(["--dry-run"], h.deps), 0, "dry-run 은 전제 검사가 통과하면 0 으로 끝난다");
  eq(h.network.length, 0, "dry-run 은 네트워크를 쓰지 않는다");
  ok(h.output().includes(SOURCE_SHA) && h.output().includes("bindings_inherit=strict"), "dry-run 이 로컬 SHA-256 과 요청 계획을 보여 준다");
  ok(h.output().includes("Bearer ***") && !h.output().includes(TOKEN), "dry-run 은 토큰을 출력하지 않는다");
}
{
  const h = harness({ env: {} });
  eq(await runDeploy([], h.deps), 2, "토큰·계정 ID 가 없으면 종료 코드 2");
  eq(h.network.length, 0, "자격이 없으면 요청을 보내지 않는다");
}
for (const [label, options, pattern] of [
  ["추적 파일 변경", { trackedChanges: [" M src/modules/nlu/amount-parser.js"] }, /추적 파일 변경/],
  ["빌드 드리프트", { buildText: `${sourceText}// edit\n` }, /빌드 결과와 다릅니다/],
  ["판 번호 불일치", { overrides: { "VERSION.txt": "V0.0.0-OTHER\n" } }, /VERSION.txt/],
]) {
  const fake = fakeCloudflare();
  const h = harness({ fake, ...options });
  eq(await runDeploy([], h.deps), 2, `${label}이면 업로드하지 않는다(종료 코드 2)`);
  eq(fake.calls.length, 0, `${label}이면 API 를 부르지 않는다`);
  ok(pattern.test(h.output()), `${label} 이유를 알린다`);
}

// ---------------------------------------------------------------------------
// 3. 업로드 — inherit(latest, strict), 호환 설정 복사, 배포하지 않음, 기록과 가림
// ---------------------------------------------------------------------------
const first = await upload();
{
  const { fake, h, code, created, newId } = first;
  eq(code, 0, "업로드와 대조가 통과한다");
  eq(fake.calls.map((c) => `${c.method} ${c.path}`).join(" | "), `GET /deployments | GET /versions/${LIVE_ID} | GET /versions | POST /versions | GET /versions/${newId} | GET /versions`, "현재 배포 → 현재 버전 → 최신 버전 확인 → 업로드 → 저장된 버전 → 버전 목록(바로 아래 버전) 순서로만 요청한다");
  ok(fake.calls.every((c) => c.authorization === `Bearer ${TOKEN}`), "모든 API 요청에 Bearer 토큰을 붙인다");
  eq(created.query, "?bindings_inherit=strict", "업로드는 bindings_inherit=strict 로 보낸다");
  const { metadata, file, metadataType } = created.upload;
  eq(metadataType, "application/json", "metadata 부분은 application/json 이다");
  eq(metadata.main_module, "index.js", "main_module 은 index.js 다");
  eq(file.name, "index.js", "모듈 부분 이름이 main_module 과 같다");
  eq(file.type, "application/javascript+module", "모듈 부분은 ES module 형식이다");
  eq(sha256(file.bytes), SOURCE_SHA, "보낸 모듈 바이트가 src/index.js 와 같다");
  eq(metadata.bindings.length, LIVE_BINDINGS.length, "현재 바인딩 수만큼 inherit 를 보낸다");
  ok(metadata.bindings.every((b) => b.type === "inherit" && b.version_id === "latest" && Object.keys(b).length === 3), "모든 바인딩이 inherit(latest)이고 값은 담지 않는다 — 실제 API 는 버전 ID 고정을 10057 로 거부한다");
  eq(canonical(metadata.bindings.map((b) => b.name).sort()), canonical(LIVE_BINDINGS.map((b) => b.name).sort()), "inherit 이름이 현재 바인딩 이름과 같다");
  ok(!JSON.stringify(metadata).includes(PLAIN_VALUE), "업로드 metadata 에 환경변수 값이 없다");
  eq(metadata.compatibility_date, LIVE_RUNTIME.compatibility_date, "compatibility_date 를 현재 버전에서 옮긴다");
  eq(canonical(metadata.compatibility_flags), canonical(LIVE_RUNTIME.compatibility_flags), "compatibility_flags 를 옮긴다");
  eq(metadata.usage_model, LIVE_RUNTIME.usage_model, "usage_model 을 옮긴다 — 빠지면 기본값으로 바뀔 수 있다");
  eq(metadata.annotations["workers/commit_sha"], HEAD, "커밋 SHA 를 버전 주석에 남긴다");
  ok(metadata.annotations["workers/message"].includes(APP_VERSION) && metadata.annotations["workers/message"].includes(SOURCE_SHA), "버전 메시지에 판과 SHA-256 을 남긴다");
  eq(posts(fake, "/deployments"), 0, "업로드는 배포하지 않는다");
  eq(fake.deployments[0].versions[0].version_id, LIVE_ID, "업로드 뒤에도 현재 배포는 그대로다");
  const record = recordOf(h, `upload-${newId}`);
  ok(record, "업로드 기록을 남긴다");
  eq(record.data.sha256, SOURCE_SHA, "기록에 보낸 소스의 SHA-256 이 있다");
  eq(record.data.commit, HEAD, "기록에 커밋이 있다");
  eq(record.data.differences.length, 0, "기록에 대조 결과(차이 없음)가 있다");
  ok(record.data.uploaded.etag, "기록에 서버 etag 가 있다");
  ok(record.data.inherit?.version_id === "latest" && record.data.inherit.latest_version_id === LIVE_ID && record.data.inherit.basis === "live", "기록에 inherit 출처(최신 버전 = 현재 배포 버전)가 남는다");
  eq(canonical(record.data.inherit.after_upload), canonical({ listed: true, below_version_id: LIVE_ID }), "기록에 저장한 버전 바로 아래(= 이어받은 현재 배포 버전)가 남는다");
  const snapshot = recordOf(h, `live-${LIVE_ID}`);
  ok(snapshot && !JSON.stringify(snapshot.data).includes(PLAIN_VALUE) && JSON.stringify(snapshot.data).includes("sha256:"), "현재 버전 스냅숏은 바인딩 값을 해시로만 저장한다");
  ok(h.output().includes(`--promote ${newId}`), "승격 명령을 알려 주고 스스로 승격하지 않는다");
}
{
  const h = harness();
  const statePath = "output/deploy/state-fixture.json";
  h.files.set(resolve(root, statePath), first.h.files.get(recordOf(first.h, `live-${LIVE_ID}`).path));
  eq(await runDeploy(["--dry-run", "--state", statePath], h.deps), 0, "dry-run 이 저장된 스냅숏으로 실제 metadata 를 보여 준다");
  eq(h.network.length, 0, "--state dry-run 도 네트워크를 쓰지 않는다");
  ok(LIVE_BINDINGS.every((b) => h.output().includes(`"name": "${b.name}"`)) && h.output().includes(`"version_id": "latest"`) && !h.output().includes(`"version_id": "${LIVE_ID}"`), "dry-run metadata 가 모든 바인딩을 inherit latest 로 적는다");
}

// ---------------------------------------------------------------------------
// 3-1. 저장 직후 읽기가 404 일 때 (2026-12-19 — V22.9.138·V22.9.177 업로드가 이 자리에서 멈춤)
//      실제로는 POST /versions 가 새 id 를 돌려준 바로 뒤 GET /versions/<id> 가 404(100146)였고 몇 분 뒤에는 읽혔다.
//      도구는 읽기 전에 ‘대조 전’ 기록을 쓰고, 404 일 때만 READ_BACK_DELAYS_MS 간격(모두 5분)으로 다시 읽는다.
//      끝내 못 읽으면 ‘대조 못 함’ 기록을 남기고 멈춘다 — 그 버전은 승격하지 않고, 같은 업로드를 다시 돌리면 새 버전을 올려 대조한다.
// ---------------------------------------------------------------------------
eq(canonical(READ_BACK_DELAYS_MS), canonical([5000, 10000, 15000, 30000, 60000, 60000, 60000, 60000]), "다시 읽는 간격은 5·10·15·30초, 그 뒤 1분씩 네 번이다(모두 5분)");
ok(Object.isFrozen(READ_BACK_DELAYS_MS), "다시 읽는 간격은 실행 중에 바꿀 수 없다");
eq(canonical(recordOf(first.h, `upload-${first.newId}`).data.read_back), canonical({ ok: true, attempts: 1, waited_ms: 0 }), "평소 업로드 기록에는 한 번에 읽었다고 남는다");
eq(first.h.sleeps.length, 0, "평소 업로드는 기다리지 않는다");
{
  const h = harness();
  eq(await runDeploy(["--dry-run"], h.deps), 0, "dry-run 은 그대로 네트워크 없이 끝난다");
  ok(/404 면 5분 동안 다시 읽고/.test(h.output()), "dry-run 계획에 저장 직후 읽기를 다시 하는 규칙이 보인다");
  ok(/저장한 버전 바로 아래가 이어받기로 한 버전인지/.test(h.output()), "dry-run 계획에 저장 뒤 버전 목록 확인이 보인다");
}
{
  // 함수 자체: 정한 간격만 쓰고, 404 가 아닌 것(Error 가 아닌 값 포함)은 바로 넘긴다
  const waits = [];
  let calls = 0;
  const read = await readBackVersion({ getVersion: async () => { calls += 1; if (calls < 3) throw Object.assign(new Error("HTTP 404"), { status: 404 }); return { id: "v" }; }, versionId: "v", sleep: async (ms) => { waits.push(ms); }, log: () => {}, delays: [7, 9] });
  ok(read.version.id === "v" && read.attempts === 3 && read.waited_ms === 16 && canonical(waits) === canonical([7, 9]), "readBackVersion 은 넘겨받은 간격으로만 다시 읽는다");
  let thrown = null;
  try { await readBackVersion({ getVersion: async () => { throw "not-an-error"; }, versionId: "v", sleep: async () => { thrown = "slept"; }, log: () => {} }); } catch (error) { thrown = error; }
  ok(thrown instanceof Error && thrown.message === "not-an-error" && thrown.readBack?.attempts === 1 && thrown.readBack.waited_ms === 0, "Error 가 아닌 값을 던져도 기다리지 않고 Error 로 넘긴다");
}
{
  // (a) 두 번 404 뒤 읽힘 → 평소처럼 대조·기록, 승격도 된다. 처음 읽을 때 이미 ‘대조 전’ 기록이 있고, 시작 시간은 저장 응답의 값이다.
  const fake = fakeCloudflare({ readBackMisses: 2, readBackStartup: 999 });
  const h = harness({ fake });
  const atFirstRead = [];
  fake.options.onReadBack = (id, n) => { if (n === 1) atFirstRead.push(structuredClone(recordOf(h, `upload-${id}`)?.data ?? null)); };
  const code = await runDeploy([], h.deps);
  const newId = [...fake.versions.keys()].at(-1);
  eq(code, 0, "저장 직후 읽기가 두 번 404 여도 세 번째에 읽히면 업로드와 대조가 통과한다");
  eq(fake.calls.map((c) => `${c.method} ${c.path}`).join(" | "), `GET /deployments | GET /versions/${LIVE_ID} | GET /versions | POST /versions | GET /versions/${newId} | GET /versions/${newId} | GET /versions/${newId} | GET /versions`, "저장된 버전만 다시 읽고(그 뒤 목록 한 번) 저장·배포 요청은 되풀이하지 않는다");
  eq(canonical(h.sleeps), canonical([5000, 10000]), "404 마다 정한 간격(5초, 10초)만큼 기다린다");
  ok(atFirstRead.length === 1 && atFirstRead[0]?.read_back?.pending === true && atFirstRead[0].uploaded?.version_id === newId, "저장한 버전을 처음 읽기 전에 ‘대조 전’ 기록이 이미 있다");
  const record = recordOf(h, `upload-${newId}`);
  ok(record && record.data.differences.length === 0 && record.data.read_back?.ok === true && record.data.read_back.attempts === 3 && record.data.read_back.waited_ms === 15000, "기록은 대조 결과로 덮어써지고 몇 번 읽었는지 남는다");
  eq(record.data.uploaded.startup_time_ms, 41, "시작 시간은 저장 응답의 값이다(읽은 버전에 다른 값이 와도)");
  ok(/아직 읽지 못했습니다\(HTTP 404/.test(h.output()) && /3번째에 읽었습니다/.test(h.output()) && h.output().includes(`--promote ${newId}`), "기다리는 까닭과 읽은 때, 승격 명령을 알린다");
  eq(await runDeploy(["--promote", newId], h.deps), 0, "다시 읽어 대조를 통과한 버전은 평소처럼 승격한다");
}
{
  // (a-2) 다시 읽어서 읽힌 버전도 깊은 비교를 그대로 한다 — 바인딩이 다르면 멈춘다
  const { fake, h, code, newId } = await upload({ readBackMisses: 2, mutateUploaded: (v) => { v.resources.bindings.find((b) => b.name === "APP_NAME").text = "CHANGED-VALUE-NOT-PRINTED"; } });
  eq(code, 1, "다시 읽어서 읽힌 버전도 바인딩이 다르면 멈춘다");
  ok(/바인딩 다름: APP_NAME/.test(h.output()) && !h.output().includes("CHANGED-VALUE-NOT-PRINTED"), "어디가 다른지 알리고 값은 출력하지 않는다");
  const record = recordOf(h, `upload-${newId}`);
  ok(record.data.read_back?.ok === true && record.data.read_back.attempts === 3 && record.data.differences.some((line) => /바인딩 다름: APP_NAME/.test(line)), "기록에 읽은 횟수와 차이가 함께 남는다");
  eq(await runDeploy(["--promote", newId], h.deps), 1, "그 버전은 --promote 가 거부한다");
  eq(posts(fake, "/deployments"), 0, "배포하지 않는다");
}
{
  // (b) 5분 동안 계속 404 → ‘대조 못 함’ 기록, 승격 거부, 같은 업로드를 다시 돌리면 새 버전
  const { fake, h, code, newId } = await upload({ readBackMisses: 99 });
  eq(code, 1, "5분 동안 읽지 못하면 멈춘다(종료 코드 1)");
  eq(fake.calls.filter((c) => c.method === "GET" && c.path === `/versions/${newId}`).length, 9, "처음 읽기와 정한 횟수(8번)만큼만 다시 읽는다");
  eq(canonical(h.sleeps), canonical([5000, 10000, 15000, 30000, 60000, 60000, 60000, 60000]), "정한 간격을 모두 기다린 뒤에 멈춘다");
  eq(posts(fake, "/versions"), 1, "멈출 때까지 다시 올리지 않는다");
  eq(posts(fake, "/deployments"), 0, "읽지 못한 버전은 배포하지 않는다");
  const record = recordOf(h, `upload-${newId}`);
  ok(record && record.data.read_back?.ok === false && !record.data.read_back.pending && record.data.read_back.attempts === 9 && record.data.read_back.waited_ms === 300000, "기록에 다시 읽지 못했다는 것과 횟수·기다린 시간이 남는다");
  eq(canonical(record.data.differences), canonical(["저장된 버전을 다시 읽지 못했습니다(9번 읽음, 300초 기다림): HTTP 404 — 오류 코드 100146"]), "기록의 차이 칸에 읽지 못한 까닭(HTTP 상태·오류 코드)만 남는다");
  eq(record.data.read_back.error, "HTTP 404 — 오류 코드 100146", "read_back.error 에도 같은 요약이 남는다");
  ok(!JSON.stringify(record.data).includes("could not be found") && !h.output().includes("could not be found"), "서버가 보낸 오류 글은 기록·출력에 옮기지 않는다");
  ok(![TOKEN, PLAIN_VALUE].some((mark) => JSON.stringify(record.data).includes(mark) || h.output().includes(mark)), "오류 글에 섞인 토큰·바인딩 값 표식도 기록·출력에 없다(404)");
  ok(record.data.uploaded.version_id === newId && record.data.uploaded.startup_time_ms === 41 && record.data.uploaded.number === 350, "기록에 저장 응답의 번호·시작 시간이 남는다");
  ok(/승격하지 마세요/.test(h.output()) && h.output().includes("같은 업로드 명령(node tools/deploy-worker-version.mjs)을 다시 돌리면 새 버전을 올려 대조합니다") && !h.output().includes(`--promote ${newId}`), "승격 명령 대신 승격하지 말고 다시 올리라고 알린다");
  eq(await runDeploy(["--promote", newId], h.deps), 1, "읽지 못한 버전은 --promote 가 거부한다");
  ok(/다시 읽지 못해 현재 버전과 대조하지 못한 기록입니다/.test(h.output()), "승격 거부의 까닭을 알린다");
  eq(posts(fake, "/deployments"), 0, "승격 시도에도 배포하지 않는다");
  fake.options.readBackMisses = 0;
  eq(await runDeploy([], h.deps), 0, "읽기가 풀린 뒤 같은 업로드를 다시 돌리면 통과한다");
  eq(posts(fake, "/versions"), 2, "다시 돌리면 새 버전을 올린다");
  const secondId = [...fake.versions.keys()].at(-1);
  const second = recordOf(h, `upload-${secondId}`);
  ok(secondId !== newId && second.data.inherit.latest_version_id === newId && second.data.inherit.basis === "recorded-upload" && second.data.differences.length === 0 && second.data.read_back.ok === true, "새 버전은 읽지 못한 버전의 기록을 근거로 이어받고 현재 버전과 대조를 통과한다");
  eq(canonical(second.data.inherit.after_upload), canonical({ listed: true, below_version_id: newId }), "새 버전 바로 아래가 읽지 못한 그 버전이라고 남는다");
  eq(await runDeploy(["--promote", secondId], h.deps), 0, "새 버전은 평소처럼 승격한다");
}
{
  // (b-2) 읽지 못한 기록을 근거로 다시 올린 버전도 깊은 비교를 그대로 한다
  const { fake, h, code, newId } = await upload({ readBackMisses: 99 });
  eq(code, 1, "(b-2) 첫 업로드는 읽지 못해 멈춘다");
  fake.options.readBackMisses = 0;
  fake.options.mutateUploaded = (v) => { v.resources.script_runtime.usage_model = "bundled"; };
  eq(await runDeploy([], h.deps), 1, "읽지 못한 기록을 근거로 다시 올린 버전도 현재 버전과 다르면 멈춘다");
  const secondId = [...fake.versions.keys()].at(-1);
  const second = recordOf(h, `upload-${secondId}`);
  ok(secondId !== newId && second.data.inherit.basis === "recorded-upload" && second.data.differences.some((line) => /script_runtime.usage_model/.test(line)), "기록에 그 차이가 남는다");
  eq(await runDeploy(["--promote", secondId], h.deps), 1, "그 버전은 --promote 가 거부한다");
  eq(posts(fake, "/deployments"), 0, "배포하지 않는다");
}
{
  // (c) 404 가 아닌 오류는 다시 읽지 않는다
  const { fake, h, code, newId } = await upload({ readBackError: 500 });
  eq(code, 1, "저장 직후 읽기가 404 가 아닌 오류면 멈춘다");
  eq(fake.calls.filter((c) => c.method === "GET" && c.path === `/versions/${newId}`).length, 1, "404 가 아닌 오류는 다시 읽지 않는다");
  eq(h.sleeps.length, 0, "그때는 기다리지 않는다");
  const record = recordOf(h, `upload-${newId}`);
  ok(record && record.data.read_back?.ok === false && record.data.read_back.attempts === 1 && /HTTP 500/.test(record.data.differences[0]), "기록에 그 오류가 남는다");
  eq(record.data.read_back.error, "HTTP 500 — 오류 코드 10013", "기록에 그 오류의 상태·코드만 남는다");
  ok(!JSON.stringify(record.data).includes("fake: temporary error") && !h.output().includes("fake: temporary error"), "서버 오류 글은 기록·출력에 옮기지 않는다");
  ok(![TOKEN, PLAIN_VALUE].some((mark) => JSON.stringify(record.data).includes(mark) || h.output().includes(mark)), "오류 글에 섞인 토큰·바인딩 값 표식도 기록·출력에 없다(500)");
  eq(await runDeploy(["--promote", newId], h.deps), 1, "그 버전도 --promote 가 거부한다");
}
{
  // (c-2) 404 뒤에 다른 오류가 오면 거기서 멈춘다
  const { fake, h, code, newId } = await upload({ readBackSequence: [404, 500] });
  eq(code, 1, "404 뒤에 다른 오류가 오면 멈춘다");
  eq(fake.calls.filter((c) => c.method === "GET" && c.path === `/versions/${newId}`).length, 2, "404 뒤의 다른 오류는 다시 읽지 않는다");
  eq(canonical(h.sleeps), canonical([5000]), "404 한 번만큼만 기다린다");
  const record = recordOf(h, `upload-${newId}`);
  ok(record.data.read_back?.ok === false && record.data.read_back.attempts === 2 && record.data.read_back.waited_ms === 5000 && record.data.read_back.error === "HTTP 500 — 오류 코드 10013", "기록에 두 번 읽은 것과 마지막 오류가 남는다");
  ok(![TOKEN, PLAIN_VALUE].some((mark) => JSON.stringify(record.data).includes(mark) || h.output().includes(mark)), "오류 글에 섞인 토큰·바인딩 값 표식도 기록·출력에 없다(404 뒤 500)");
}
{
  // (c-3) errors 가 배열이 아닌 404 도 404 로 본다 (Codex 검토 P3)
  const { fake, h, code, newId } = await upload({ readBackSequence: ["errors-object"] });
  eq(code, 0, "errors 가 배열이 아닌 404 뒤에 읽히면 통과한다");
  eq(fake.calls.filter((c) => c.method === "GET" && c.path === `/versions/${newId}`).length, 2, "그 404 도 다시 읽는다");
  eq(canonical(h.sleeps), canonical([5000]), "정한 간격만큼 기다린다");
  eq(recordOf(h, `upload-${newId}`).data.read_back.attempts, 2, "기록에 두 번 읽었다고 남는다");
}
{
  // (d) 다시 읽기를 기다리는 동안의 기록 — 그때 창이 닫혀도 그 버전은 승격되지 않고, 같은 업로드로 다시 올릴 수 있다
  const fake = fakeCloudflare({ readBackMisses: 1 });
  const h = harness({ fake });
  const seen = [];
  h.deps.sleep = async (ms) => { h.sleeps.push(ms); seen.push(structuredClone(recordOf(h, "upload-")?.data ?? null)); };
  eq(await runDeploy([], h.deps), 0, "한 번 404 뒤 읽히는 업로드");
  const newId = [...fake.versions.keys()].at(-1);
  const pending = seen[0];
  ok(seen.length === 1 && pending?.uploaded?.version_id === newId && pending.read_back?.ok === false && pending.read_back.pending === true && pending.differences.length === 1 && /대조 전/.test(pending.differences[0]), "기다리는 동안에는 ‘대조 전’ 기록이 이미 있다");
  ok(pending.uploaded.startup_time_ms === 41 && pending.live.version_id === LIVE_ID && pending.sha256 === SOURCE_SHA && pending.commit === HEAD, "‘대조 전’ 기록에도 저장 응답의 값과 현재 배포·소스·커밋이 있다");
  const closed = harness({ fake });
  const recordPath = recordOf(h, `upload-${newId}`).path;
  closed.files.set(recordPath, `${JSON.stringify(pending, null, 2)}\n`);
  eq(await runDeploy(["--promote", newId], closed.deps), 1, "‘대조 전’ 기록만 남은 버전은 --promote 가 거부한다");
  ok(/다시 읽기 전에 멈춘 기록입니다/.test(closed.output()), "그 까닭을 알린다");
  eq(await runDeploy([], closed.deps), 0, "‘대조 전’ 기록이 남은 뒤에도 같은 업로드를 다시 돌릴 수 있다");
  const againId = [...fake.versions.keys()].at(-1);
  const again = recordOf(closed, `upload-${againId}`);
  ok(againId !== newId && again.data.inherit.basis === "recorded-upload" && again.data.inherit.latest_version_id === newId && again.data.differences.length === 0, "다시 돌린 업로드는 새 버전을 올려 대조를 통과한다");
  eq(posts(fake, "/deployments"), 0, "이 모든 동안 배포는 하지 않았다");
}
{
  // (e) 기록의 read_back 만 ‘못 읽음’ 이어도(차이 칸이 비어도) 승격하지 않는다
  for (const [label, readBack, pattern] of [
    ["대조 못 함", { ok: false, attempts: 9, waited_ms: 300000, error: "HTTP 404 — 오류 코드 100146" }, /다시 읽지 못해 현재 버전과 대조하지 못한 기록입니다/],
    ["대조 전", { ok: false, pending: true, attempts: 0, waited_ms: 0 }, /다시 읽기 전에 멈춘 기록입니다/],
  ]) {
    const { fake, h, newId } = await upload();
    const r = recordOf(h, `upload-${newId}`);
    h.files.set(r.path, `${JSON.stringify({ ...r.data, differences: [], read_back: readBack }, null, 2)}\n`);
    eq(await runDeploy(["--promote", newId], h.deps), 1, `${label} 기록이면 차이 칸이 비어 있어도 --promote 가 거부한다`);
    ok(pattern.test(h.output()), `${label}: 그 까닭을 알린다`);
    eq(posts(fake, "/deployments"), 0, `${label}: 배포하지 않는다`);
  }
}
{
  // (f) 다시 올리라는 안내와 승격 명령에 처음 옵션(--out-dir)이 붙는다 (Codex 검토 P2)
  const fake = fakeCloudflare({ readBackMisses: 99 });
  const h = harness({ fake });
  eq(await runDeploy(["--out-dir", "output/deploy-alt"], h.deps), 1, "다른 기록 폴더로 올린 업로드도 5분 동안 못 읽으면 멈춘다");
  ok(h.output().includes("같은 업로드 명령(node tools/deploy-worker-version.mjs --out-dir output/deploy-alt)을 다시 돌리면"), "다시 올리는 명령에 그 기록 폴더가 붙는다");
  fake.options.readBackMisses = 0;
  eq(await runDeploy(["--out-dir", "output/deploy-alt"], h.deps), 0, "같은 옵션으로 다시 돌리면 그 폴더의 기록을 근거로 올린다");
  const secondId = [...fake.versions.keys()].at(-1);
  ok(h.output().includes(`승인 후 승격: node tools/deploy-worker-version.mjs --promote ${secondId} --out-dir output/deploy-alt`), "승격 명령에도 그 기록 폴더가 붙는다");
  ok(recordOf(h, `upload-${secondId}`).path.includes(`${sep}deploy-alt${sep}`), "기록은 그 폴더에 남는다");
}
{
  // (g) 다시 올리라는 안내에도 승격 뒤 확인 주소(--origin·--legacy-origin)가 붙고, 그 업로드의 승격 명령까지 이어진다 (Codex 재검토 P2)
  const args = ["--origin", "https://staging.example.com", "--legacy-origin", "https://old.example.com"];
  const fake = fakeCloudflare({ readBackMisses: 99 });
  const h = harness({ fake });
  eq(await runDeploy(args, h.deps), 1, "확인 주소를 준 업로드도 5분 동안 못 읽으면 멈춘다");
  ok(h.output().includes("같은 업로드 명령(node tools/deploy-worker-version.mjs --origin https://staging.example.com --legacy-origin https://old.example.com)을 다시 돌리면"), "다시 올리는 명령에 확인 주소가 붙는다");
  fake.options.readBackMisses = 0;
  eq(await runDeploy(args, h.deps), 0, "같은 옵션으로 다시 올린다");
  const secondId = [...fake.versions.keys()].at(-1);
  ok(h.output().includes(`승인 후 승격: node tools/deploy-worker-version.mjs --promote ${secondId} --origin https://staging.example.com --legacy-origin https://old.example.com`), "그 업로드의 승격 명령에도 확인 주소가 붙는다");
}

// ---------------------------------------------------------------------------
// 3-2. 이어받기 출처 경쟁·되돌리기·도움 함수 (2026-12-19, Codex 검토)
//      목록을 읽은 뒤 저장하기 전에 다른 버전이 저장되면 inherit latest 는 그 버전에서 이어받는다(Secret 값은 견줄 수 없다).
//      저장한 버전 바로 아래가 이어받기로 한 버전인지 업로드 뒤·승격 때 목록으로 보고, 기록을 근거로 다시 올릴 때도 본다.
//      이 도구가 올렸지만 대조하지 못했거나 대조를 통과하지 못한 버전으로는 되돌리지 않는다.
//      재검토: 기록을 근거로 다시 올릴 때는 현재 배포 버전까지 모든 칸을 보고, 목록은 한 쪽 10개라 다음 쪽까지 읽으며,
//      되돌리기도 업로드 뒤 확인 칸이 있는 기록이면 그 버전 바로 아래를 다시 본다. 기록은 있던 것을 바로 덮어쓰지 않는다.
// ---------------------------------------------------------------------------
{
  // 경쟁: 보이는 바인딩은 같아도 바로 아래가 다른 버전이면 멈춘다
  const { fake, h, code } = await upload({ raceBeforePost: true });
  const newId = [...fake.versions.keys()].at(-1);
  ok(newId !== RACE_ID && fake.versions.has(RACE_ID), "끼어든 버전 뒤에 새 버전이 저장됐다");
  eq(code, 1, "저장 직전에 다른 버전이 끼면 멈춘다");
  ok(h.output().includes(`저장한 버전 바로 아래가 이어받기로 한 버전 ${LIVE_ID} 이 아닙니다(${RACE_ID})`), "어느 버전이 끼었는지 알린다");
  const record = recordOf(h, `upload-${newId}`);
  ok(canonical(record.data.inherit.after_upload) === canonical({ listed: true, below_version_id: RACE_ID }) && record.data.differences.length === 1, "기록에 바로 아래 버전과 그 차이 하나만 남는다(보이는 바인딩은 같다)");
  eq(await runDeploy(["--promote", newId], h.deps), 1, "그 버전은 --promote 가 거부한다");
  eq(await runDeploy(["--rollback", newId], h.deps), 1, "대조를 통과하지 못한 버전으로는 되돌리지 않는다");
  ok(/현재 버전과의 대조를 통과하지 못한 버전입니다/.test(h.output()) && /한 번도 승격되지 않은 버전이라 되돌리기 대상이 아닙니다/.test(h.output()), "되돌리지 않는 까닭을 알린다");
  eq(posts(fake, "/deployments"), 0, "승격·되돌리기 시도에도 배포하지 않는다");
}
{
  // 목록에 아직 안 보이면 업로드는 넘어가고, 승격 때 다시 본다
  const { fake, h, code, newId } = await upload({ hideUploadedFromList: true });
  eq(code, 0, "저장한 버전이 목록에 아직 안 보여도 대조가 통과하면 업로드는 끝난다");
  ok(/버전 목록에 아직 보이지 않아/.test(h.output()), "확인하지 못한 것을 알린다");
  eq(canonical(recordOf(h, `upload-${newId}`).data.inherit.after_upload), canonical({ listed: false }), "기록에 목록에서 못 본 것이 남는다");
  eq(await runDeploy(["--promote", newId], h.deps), 1, "승격 때도 목록에서 못 찾으면 거부한다");
  ok(/업로드 때도 확인하지 못함/.test(h.output()), "그 까닭을 알린다");
  eq(posts(fake, "/deployments"), 0, "배포하지 않는다");
  fake.options.hideUploadedFromList = false;
  eq(await runDeploy(["--promote", newId], h.deps), 0, "목록에 보이고 바로 아래가 이어받은 버전이면 승격한다");
}
{
  // 업로드 때 목록에 안 보였고 그사이 다른 버전이 끼었던 것은 승격 때 잡는다
  const { fake, h, code } = await upload({ hideUploadedFromList: true, raceBeforePost: true });
  const newId = [...fake.versions.keys()].at(-1);
  eq(code, 0, "업로드 때는 목록에서 못 봐 넘어간다");
  fake.options.hideUploadedFromList = false;
  eq(await runDeploy(["--promote", newId], h.deps), 1, "승격 때 바로 아래가 다른 버전이면 거부한다");
  ok(h.output().includes(`대상 버전 바로 아래가 그 업로드가 이어받기로 한 버전 ${LIVE_ID} 이 아닙니다(${RACE_ID})`), "어느 버전이 끼었는지 알린다");
  eq(posts(fake, "/deployments"), 0, "배포하지 않는다");
}
{
  // 업로드 때 확인한 것은 승격 때 목록에서 못 찾아도 넘어간다(어떤 버전의 바로 아래 버전은 바뀌지 않는다)
  const { fake, h, newId } = await upload();
  fake.options.hideUploadedFromList = true;
  eq(await runDeploy(["--promote", newId], h.deps), 0, "업로드 때 확인한 버전은 승격 때 목록에 없어도 승격한다");
  ok(/업로드 때 확인했습니다/.test(h.output()), "업로드 때 확인했다고 알린다");
}
for (const [label, edit, expected] of [
  ["기록된 출처가 바로 아래가 아님", (data) => ({ ...data, inherit: { ...data.inherit, latest_version_id: OTHER_ID } }), `그 바로 아래 버전 ${LIVE_ID} 이 그 업로드가 이어받기로 한 버전 ${OTHER_ID} 이 아닙니다`],
  ["다른 Worker 의 기록", (data) => ({ ...data, script: "other-worker" }), `현재 배포 버전 ${LIVE_ID} 가 아닙니다`],
]) {
  // 기록을 근거로 다시 올릴 때: 그 기록의 버전 바로 아래가 기록된 출처여야 하고, Worker 이름도 같아야 한다
  const fake = fakeCloudflare();
  const h = harness({ fake });
  eq(await runDeploy([], h.deps), 0, `${label}: 첫 업로드`);
  const r = recordOf(h, `upload-${[...fake.versions.keys()].at(-1)}`);
  h.files.set(r.path, JSON.stringify(edit(r.data)));
  eq(await runDeploy([], h.deps), 1, `${label}이면 다시 올리지 않는다`);
  eq(posts(fake, "/versions"), 1, `${label}: 업로드 요청을 보내지 않는다`);
  ok(h.output().includes(expected), `${label}: 그 까닭을 알린다`);
}
{
  // 되돌리기: 이 도구가 올렸지만 저장된 버전을 다시 읽지 못한 버전으로는 되돌리지 않는다
  const { fake, h, newId } = await upload({ readBackMisses: 99 });
  fake.options.readBackMisses = 0;
  eq(await runDeploy(["--rollback", newId], h.deps), 1, "대조하지 못한 버전으로는 되돌리지 않는다");
  ok(/저장된 버전을 다시 읽지 못해 현재 버전과 대조하지 못한 버전입니다/.test(h.output()) && /한 번도 승격되지 않은 버전이라 되돌리기 대상이 아닙니다/.test(h.output()), "되돌리지 않는 까닭을 알린다");
  eq(posts(fake, "/deployments"), 0, "배포하지 않는다");
  ok(!recordOf(h, "rollback-"), "되돌리기 기록도 남기지 않는다");
}
{
  // 되돌리기: 업로드 기록을 읽지 못하면 경고만 하고 예전처럼 아래 대조로 본다(급할 때 기록 파일 하나로 막지 않는다)
  const { fake, h, newId } = await upload();
  h.files.set(recordOf(h, `upload-${newId}`).path, "{ broken");
  eq(await runDeploy(["--rollback", newId], h.deps), 0, "업로드 기록을 읽지 못해도 되돌리기는 막지 않는다");
  ok(/경고: 대상 버전의 업로드 기록을 읽지 못했습니다\(SyntaxError\)/.test(h.output()), "기록을 읽지 못했다고 경고한다");
  eq(posts(fake, "/deployments"), 1, "되돌린다");
}
{
  // 되돌리기: 대조를 통과한 업로드 기록이 있는 버전으로는 예전처럼 된다
  const { fake, h, newId } = await upload();
  eq(await runDeploy(["--rollback", newId], h.deps), 0, "대조를 통과한 업로드 버전으로는 되돌릴 수 있다");
  eq(posts(fake, "/deployments"), 1, "배포 요청을 한 번 보낸다");
}
{
  // 재검토 P1: 업로드 때 목록에 없어 승격 때로 미룬 버전이 승격에서 거부되면, 되돌리기도 그 버전으로 배포하지 않는다
  const { fake, h, code } = await upload({ hideUploadedFromList: true, raceBeforePost: true });
  const newId = [...fake.versions.keys()].at(-1);
  eq(code, 0, "되돌리기 장면: 업로드 때는 목록에서 못 봐 넘어간다");
  fake.options.hideUploadedFromList = false;
  eq(await runDeploy(["--promote", newId], h.deps), 1, "되돌리기 장면: 승격은 거부된다");
  eq(await runDeploy(["--rollback", newId], h.deps), 1, "승격에서 거부된 그 버전으로는 되돌리지 않는다");
  ok(h.output().includes(`되돌리지 않습니다 — 버전 ${newId} 바로 아래가 그 업로드가 이어받기로 한 버전 ${LIVE_ID} 이 아닙니다(${RACE_ID})`), "되돌리지 않는 까닭(끼어든 버전)을 알린다");
  eq(posts(fake, "/deployments"), 0, "되돌리기 장면: 배포하지 않는다");
  ok(!recordOf(h, "rollback-"), "되돌리기 장면: 되돌리기 기록도 남기지 않는다");
}
{
  // 재검토 P1: 업로드 때도 지금도 목록에서 그 버전 바로 아래를 보지 못하면 되돌리지 않는다
  const { fake, h, newId } = await upload({ hideUploadedFromList: true });
  eq(await runDeploy(["--rollback", newId], h.deps), 1, "업로드 때도 지금도 이어받은 버전을 확인하지 못한 버전으로는 되돌리지 않는다");
  ok(h.output().includes("업로드 때 이어받은 버전을 확인하지 못했고, 지금도 버전 목록 앞쪽에서 찾지 못해 확인하지 못했습니다"), "그 까닭을 알린다");
  fake.options.versionListError = 503;
  eq(await runDeploy(["--rollback", newId], h.deps), 1, "그 버전은 목록을 읽지 못해도 되돌리지 않는다");
  ok(h.output().includes("지금도 버전 목록을 읽지 못해(HTTP 503 — 오류 코드 10013) 확인하지 못했습니다"), "목록 오류는 상태와 오류 코드만 알린다");
  fake.options.versionListError = null;
  fake.options.hideUploadedFromList = false;
  eq(await runDeploy(["--rollback", newId], h.deps), 0, "목록에서 바로 아래가 이어받기로 한 버전으로 보이면 되돌린다");
  eq(posts(fake, "/deployments"), 1, "그때 한 번만 배포한다");
}
for (const [label, setup, pattern] of [
  ["목록에서 못 찾음", (options) => { options.hideUploadedFromList = true; }, /경고: 버전 목록 앞쪽에서 찾지 못해 대상 버전이 이어받은 버전을 다시 보지 못했습니다/],
  ["목록을 못 읽음", (options) => { options.versionListError = 503; }, /경고: 버전 목록을 읽지 못해\(HTTP 503 — 오류 코드 10013\) 대상 버전이 이어받은 버전을 다시 보지 못했습니다/],
]) {
  // 업로드 때 확인한 버전은 되돌릴 때 목록에서 못 보더라도 경고하고 진행한다(어떤 버전의 바로 아래 버전은 바뀌지 않는다)
  const { fake, h, newId } = await upload();
  setup(fake.options);
  eq(await runDeploy(["--rollback", newId], h.deps), 0, `${label}: 업로드 때 확인한 버전으로는 되돌린다`);
  ok(pattern.test(h.output()), `${label}: 경고를 남긴다`);
  eq(posts(fake, "/deployments"), 1, `${label}: 배포 요청을 한 번 보낸다`);
}
{
  // 업로드 뒤 확인 칸이 없는 예전 기록은 예전처럼 목록을 보지 않는다(운영의 되돌리기 대상은 모두 그런 기록이다)
  const { fake, h, newId } = await upload();
  const r = recordOf(h, `upload-${newId}`);
  const inherit = { ...r.data.inherit };
  delete inherit.after_upload;
  h.files.set(r.path, JSON.stringify({ ...r.data, inherit }));
  fake.options.versionListError = 503;
  const before = fake.calls.length;
  eq(await runDeploy(["--rollback", newId], h.deps), 0, "예전 기록이면 예전처럼 되돌린다");
  eq(versionListCalls(fake, before).length, 0, "예전 기록이면 버전 목록을 읽지 않는다");
}
for (const [label, readBack] of [
  ["대조 전", { ok: false, pending: true, attempts: 0, waited_ms: 0 }],
  ["대조 못 함", { ok: false, attempts: 9, waited_ms: 300000, error: "HTTP 404 — 오류 코드 100146" }],
]) {
  // 재검토 P3: 대조 전·대조 못 함 기록이면 차이 칸이 비어 있어도 되돌리지 않는다
  const { fake, h, newId } = await upload();
  const r = recordOf(h, `upload-${newId}`);
  h.files.set(r.path, JSON.stringify({ ...r.data, differences: [], read_back: readBack }));
  eq(await runDeploy(["--rollback", newId], h.deps), 1, `${label} 기록이면 차이 칸이 비어 있어도 되돌리지 않는다`);
  ok(/저장된 버전을 다시 읽지 못해 현재 버전과 대조하지 못한 버전입니다/.test(h.output()), `${label}: 되돌리지 않는 까닭을 알린다`);
  eq(posts(fake, "/deployments"), 0, `${label}: 배포하지 않는다`);
}
{
  // 재검토 P3: 목록이 늦게 반영돼 업로드 때 끼어든 버전이 안 보였어도, 승격·되돌리기 때 보이면 거부한다
  const { fake, h, code } = await upload({ raceBeforePost: true, hideFromList: [RACE_ID] });
  const newId = [...fake.versions.keys()].at(-1);
  eq(code, 0, "목록 지연: 업로드 때는 끼어든 버전이 목록에 안 보여 넘어간다");
  eq(canonical(recordOf(h, `upload-${newId}`).data.inherit.after_upload), canonical({ listed: true, below_version_id: LIVE_ID }), "목록 지연: 기록에는 그때 본 바로 아래 버전이 남는다");
  fake.options.hideFromList = [];
  eq(await runDeploy(["--promote", newId], h.deps), 1, "목록 지연: 승격 때 끼어든 버전이 보이면 거부한다");
  ok(h.output().includes(`대상 버전 바로 아래가 그 업로드가 이어받기로 한 버전 ${LIVE_ID} 이 아닙니다(${RACE_ID})`), "목록 지연: 승격을 거부한 까닭을 알린다");
  eq(await runDeploy(["--rollback", newId], h.deps), 1, "목록 지연: 되돌리기도 거부한다");
  ok(h.output().includes(`되돌리지 않습니다 — 버전 ${newId} 바로 아래가 그 업로드가 이어받기로 한 버전 ${LIVE_ID} 이 아닙니다(${RACE_ID})`), "목록 지연: 되돌리기를 거부한 까닭을 알린다");
  eq(posts(fake, "/deployments"), 0, "목록 지연: 배포하지 않는다");
}
{
  // 재검토 P3: 끼어든 버전 위에 저장되고 다시 읽지도 못한 버전의 기록으로는 다시 올리지 않는다
  const { fake, h, code } = await upload({ raceBeforePost: true, readBackMisses: 99 });
  const newId = [...fake.versions.keys()].at(-1);
  eq(code, 1, "경쟁 + 읽기 실패: 대조하지 못하고 멈춘다");
  fake.options.readBackMisses = 0;
  eq(await runDeploy([], h.deps), 1, "경쟁 + 읽기 실패: 그 기록을 근거로 다시 올리지 않는다");
  eq(posts(fake, "/versions"), 1, "경쟁 + 읽기 실패: 업로드 요청을 더 보내지 않는다");
  ok(h.output().includes(`버전 ${newId} 은 이 스크립트가 올린 버전이지만, 그 바로 아래 버전 ${RACE_ID} 이 그 업로드가 이어받기로 한 버전 ${LIVE_ID} 이 아닙니다`), "경쟁 + 읽기 실패: 끼어든 버전을 알린다");
}
{
  // 재검토 P1: 기록을 근거로 다시 올릴 때 맨 위 하나가 아니라 현재 배포 버전까지 모든 칸을 본다
  const fake = fakeCloudflare();
  const h = harness({ fake });
  for (let i = 1; i <= 3; i += 1) eq(await runDeploy([], h.deps), 0, `사슬: ${i}번째 업로드(앞 업로드 위에)`);
  ok(/그 아래 이 스크립트가 올린 버전 1개도 저마다 이어받기로 한 버전 바로 위에 있음/.test(h.output()), "사슬: 셋째 업로드는 아래 업로드까지 본 것을 알린다");
  const [b, c, d] = [...fake.versions.keys()].slice(1);
  const third = recordOf(h, `upload-${d}`).data;
  ok(third.inherit.latest_version_id === c && third.inherit.basis === "recorded-upload" && third.differences.length === 0, "사슬: 셋째 업로드는 둘째에서 이어받는다");
  // 예전 도구가 남긴 기록처럼, 첫 업로드 b 가 사실은 다른 버전(RACE) 위에 저장된 목록으로 바꾼다 — 맨 위 d 의 바로 아래는 여전히 기록대로다
  const entries = [...fake.versions.entries()];
  fake.versions.clear();
  fake.versions.set(LIVE_ID, entries[0][1]);
  fake.versions.set(RACE_ID, { ...structuredClone(entries[0][1]), id: RACE_ID, number: 399 });
  for (const [id, version] of entries.slice(1)) fake.versions.set(id, version);
  eq(await runDeploy([], h.deps), 1, "사슬: 아래 칸의 업로드가 기록과 다른 버전 위에 있으면 다시 올리지 않는다");
  eq(posts(fake, "/versions"), 3, "사슬: 업로드 요청을 더 보내지 않는다");
  ok(h.output().includes(`버전 ${b} 은 이 스크립트가 올린 버전이지만, 그 바로 아래 버전 ${RACE_ID} 이 그 업로드가 이어받기로 한 버전 ${LIVE_ID} 이 아닙니다`), "사슬: 어느 칸이 어긋났는지 알린다");
}
{
  // 재검토 P2: 목록은 한 쪽에 10개 — 기록된 업로드가 열 개를 넘어도 현재 배포 버전까지 다음 쪽을 읽어 본다
  const fake = fakeCloudflare();
  const h = harness({ fake });
  let passed = 0;
  for (let i = 1; i <= 11; i += 1) if (await runDeploy([], h.deps) === 0) passed += 1;
  eq(passed, 11, "쪽 넘김: 업로드 열한 번이 모두 앞 업로드 위에 올라간다(열한째는 현재 배포 버전이 둘째 쪽에 있다)");
  const before = fake.calls.length;
  eq(await runDeploy([], h.deps), 0, "쪽 넘김: 현재 배포 버전이 둘째 쪽에 있어도 다시 올린다");
  ok(versionListCalls(fake, before).some((c) => c.query === "?page=2"), "쪽 넘김: 둘째 쪽을 읽는다");
  ok(/그 아래 이 스크립트가 올린 버전 10개도/.test(h.output()), "쪽 넘김: 아래 업로드 열 개까지 본 것을 알린다");
}
for (const [newer, wantsPage2] of [[8, false], [9, true], [10, true]]) {
  // 재검토 P2: 승격할 버전 뒤에 저장된 버전이 여럿이면 그 버전이 첫 쪽 끝이나 둘째 쪽에 있다 — 그래도 바로 아래 버전을 본다
  const { fake, h, newId } = await upload();
  addNewerVersions(fake, newer);
  const before = fake.calls.length;
  eq(await runDeploy(["--promote", newId], h.deps), 0, `쪽 넘김: 뒤에 저장된 버전이 ${newer}개여도 승격한다`);
  eq(versionListCalls(fake, before).some((c) => c.query === "?page=2"), wantsPage2, `쪽 넘김: 뒤에 ${newer}개면 둘째 쪽을 ${wantsPage2 ? "읽는다" : "읽지 않는다"}`);
}
{
  // 열 쪽 너머(100개 넘게 뒤에 저장됨)면 목록에서 못 찾은 것으로 보고, 업로드 때 확인한 버전만 승격한다
  const { fake, h, newId } = await upload();
  addNewerVersions(fake, VERSION_PAGE_SIZE * VERSION_LIST_MAX_PAGES + 5);
  const before = fake.calls.length;
  eq(await runDeploy(["--promote", newId], h.deps), 0, "열 쪽 너머: 업로드 때 확인한 버전은 승격한다");
  ok(/버전 목록 앞쪽에서 대상 버전을 찾지 못했습니다 — 그 바로 아래 버전은 업로드 때 확인했습니다/.test(h.output()), "열 쪽 너머: 목록에서 못 찾은 것을 알린다");
  eq(versionListCalls(fake, before).length, VERSION_LIST_MAX_PAGES, "열 쪽 너머: 목록은 열 쪽까지만 읽는다");
}
{
  // 쪽 번호를 받지 않고 늘 첫 쪽을 주는 답이면 한 번 더 읽고 멈춘다 — 그 버전이 첫 쪽 끝이면 바로 아래를 모르므로 승격하지 않는다
  const { fake, h, newId } = await upload();
  addNewerVersions(fake, 9);
  fake.options.ignorePage = true;
  const before = fake.calls.length;
  eq(await runDeploy(["--promote", newId], h.deps), 1, "쪽 번호를 받지 않는 답: 승격하지 않는다");
  eq(versionListCalls(fake, before).length, 2, "쪽 번호를 받지 않는 답: 목록은 두 번만 읽는다");
  eq(posts(fake, "/deployments"), 0, "쪽 번호를 받지 않는 답: 배포하지 않는다");
}
{
  // 업로드 직후: 다시 읽는 사이 버전 아홉이 더 저장돼 새 버전이 첫 쪽 끝이 돼도 둘째 쪽에서 바로 아래 버전을 본다
  const fake = fakeCloudflare({ onReadBack: (id, n) => { if (n === 1) addNewerVersions(fake, 9); } });
  const h = harness({ fake });
  eq(await runDeploy([], h.deps), 0, "업로드 직후 쪽 넘김: 바로 아래가 둘째 쪽이어도 업로드는 끝난다");
  const newId = [...fake.versions.keys()].find((id) => id.startsWith("00000001-"));
  eq(canonical(recordOf(h, `upload-${newId}`).data.inherit.after_upload), canonical({ listed: true, below_version_id: LIVE_ID }), "업로드 직후 쪽 넘김: 기록에 둘째 쪽에서 본 바로 아래 버전이 남는다");
  ok(fake.calls.some((c) => c.method === "GET" && c.path === "/versions" && c.query === "?page=2"), "업로드 직후 쪽 넘김: 둘째 쪽을 읽는다");
}
{
  // 되돌리기: 업로드 때 확인하지 못한 버전이 지금 첫 쪽 끝에 있으면 둘째 쪽에서 바로 아래 버전을 보고 되돌린다
  const { fake, h, newId } = await upload({ hideUploadedFromList: true });
  fake.options.hideUploadedFromList = false;
  addNewerVersions(fake, 9);
  const before = fake.calls.length;
  eq(await runDeploy(["--rollback", newId], h.deps), 0, "되돌리기 쪽 넘김: 바로 아래가 둘째 쪽이어도 이어받은 버전을 보고 되돌린다");
  ok(versionListCalls(fake, before).some((c) => c.query === "?page=2"), "되돌리기 쪽 넘김: 둘째 쪽을 읽는다");
}
{
  // 재검토 P3: 저장한 버전을 다시 읽은 뒤 목록을 못 읽어도(503) 대조를 끝내고 기록을 남긴다 — 대조 전 기록이 남지 않는다
  const options = {};
  options.onReadBack = () => { options.versionListError = 503; };
  const { h, code, newId } = await upload(options);
  eq(code, 0, "목록 503: 대조가 통과하면 업로드는 끝난다");
  const record = recordOf(h, `upload-${newId}`).data;
  ok(record.read_back.ok === true && record.differences.length === 0, "목록 503: 대조 전 기록이 아니라 대조한 기록이 남는다");
  eq(canonical(record.inherit.after_upload), canonical({ listed: false, list_error: "HTTP 503 — 오류 코드 10013" }), "목록 503: 기록에는 목록을 못 읽은 것이 상태와 오류 코드로만 남는다");
  ok(h.output().includes("버전 목록을 읽지 못해(HTTP 503 — 오류 코드 10013) 저장한 버전 바로 아래 버전은 확인하지 못했습니다"), "목록 503: 확인하지 못한 것을 알린다");
  options.onReadBack = null;
  options.versionListError = null;
  eq(await runDeploy(["--promote", newId], h.deps), 0, "목록 503: 승격 때 목록에서 확인하면 승격한다");
}
{
  // 재검토 P3: 대조는 다시 읽은 버전으로 한다 — 저장 응답은 같아도 다시 읽은 것이 다르면 멈춘다
  const { fake, h, code } = await upload({ mutateReadBack: (v) => { v.resources.bindings.find((b) => b.name === "APP_NAME").text = "CHANGED-VALUE-NOT-PRINTED"; } });
  eq(code, 1, "다시 읽은 버전이 다르면 저장 응답이 같아도 멈춘다");
  ok(/바인딩 다름: APP_NAME [(]plain_text[)] — text/.test(h.output()), "다시 읽은 버전에서 다른 곳을 알린다");
  ok(!h.output().includes("CHANGED-VALUE-NOT-PRINTED"), "다시 읽은 값도 출력하지 않는다");
  eq(posts(fake, "/deployments"), 0, "다시 읽은 버전이 다르면 배포하지 않는다");
}
{
  // 도움 함수: 이어받기 출처(사슬), 목록 쪽 넘김, 오류 요약, 다음 명령, 기록 쓰기, API 오류의 상태
  const B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const C_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const D_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const rec = (id, source, extra = {}) => ({ mode: "upload", script: SCRIPT, uploaded: { version_id: id }, live: { version_id: LIVE_ID }, inherit: { latest_version_id: source }, ...extra });
  const chainCheck = (order, records, script = SCRIPT) => inheritSourceCheck({ liveVersionId: LIVE_ID, items: order.map((id) => ({ id })), recordOf: (id) => records[id] ?? null, script });
  eq(canonical(chainCheck([LIVE_ID], {})), canonical({ ok: true, basis: "live", chain: [] }), "최신 버전이 현재 배포 버전이면 된다");
  eq(canonical(chainCheck([C_ID, B_ID, LIVE_ID], { [C_ID]: rec(C_ID, B_ID), [B_ID]: rec(B_ID, LIVE_ID) })), canonical({ ok: true, basis: "recorded-upload", chain: [C_ID, B_ID] }), "현재 배포 버전까지 모든 칸이 기록대로 이어지면 된다");
  const deep = chainCheck([D_ID, C_ID, B_ID, RACE_ID, LIVE_ID], { [D_ID]: rec(D_ID, C_ID), [C_ID]: rec(C_ID, B_ID), [B_ID]: rec(B_ID, LIVE_ID) });
  ok(deep.ok === false && deep.reason.includes(`버전 ${B_ID} 은 이 스크립트가 올린 버전이지만, 그 바로 아래 버전 ${RACE_ID} 이`), "맨 위가 아니라 아래 칸의 출처가 어긋나도 안 된다");
  const unrecorded = chainCheck([C_ID, RACE_ID, LIVE_ID], { [C_ID]: rec(C_ID, RACE_ID) });
  ok(unrecorded.ok === false && unrecorded.reason.includes(`아래의 버전 ${RACE_ID} 이 현재 배포 버전 ${LIVE_ID} 도`), "아래 칸에 기록 없는 버전이 있으면 안 된다");
  eq(chainCheck([C_ID, B_ID], { [C_ID]: rec(C_ID, B_ID), [B_ID]: rec(B_ID, LIVE_ID) }).ok, false, "목록에서 현재 배포 버전까지 닿지 못하면 안 된다");
  eq(chainCheck([C_ID, OTHER_ID, LIVE_ID], { [C_ID]: rec(C_ID, LIVE_ID) }).ok, false, "바로 아래가 기록된 출처가 아니면 안 된다");
  eq(chainCheck([C_ID, LIVE_ID], { [C_ID]: rec(C_ID, LIVE_ID) }, "other-worker").ok, false, "다른 Worker 의 기록은 안 된다");
  eq(inheritSourceCheck({ liveVersionId: LIVE_ID, items: [{ id: C_ID }, { id: LIVE_ID }], recordOf: () => rec(C_ID, LIVE_ID) }).ok, false, "Worker 이름을 넘기지 않으면 기록을 받지 않는다");
  for (const [label, extra] of [
    ["다른 배포 버전에서 올린 기록", { live: { version_id: OTHER_ID } }],
    ["버전 id 가 다른 기록", { uploaded: { version_id: OTHER_ID } }],
    ["업로드가 아닌 기록", { mode: "promote" }],
  ]) eq(chainCheck([C_ID, LIVE_ID], { [C_ID]: rec(C_ID, LIVE_ID, extra) }).ok, false, `${label}은 안 된다`);
  const pageOf = (start, count) => Array.from({ length: count }, (_, i) => ({ id: `v${start + i}` }));
  const pager = (pages) => { const asked = []; return { asked, list: async (page) => { asked.push(page); return pages[page] ?? []; } }; };
  {
    const p = pager({});
    eq((await moreVersionPages(p.list, pageOf(0, 9), () => false)).length, 9, "쪽 넘김 도움 함수: 덜 찬 첫 쪽이면 그대로다");
    eq(p.asked.length, 0, "쪽 넘김 도움 함수: 덜 찬 첫 쪽이면 더 요청하지 않는다");
  }
  {
    const p = pager({ 2: pageOf(10, 3) });
    eq((await moreVersionPages(p.list, pageOf(0, 10), () => false)).length, 13, "쪽 넘김 도움 함수: 꽉 찬 첫 쪽 뒤에 다음 쪽을 이어 붙인다");
    eq(p.asked.join(","), "2", "쪽 넘김 도움 함수: 덜 찬 쪽에서 멈춘다");
  }
  {
    const p = pager({ 2: pageOf(10, 10) });
    await moreVersionPages(p.list, pageOf(0, 10), (items) => items.some((item) => item.id === "v5"));
    eq(p.asked.length, 0, "쪽 넘김 도움 함수: 찾는 것이 보이면 더 읽지 않는다");
  }
  {
    const p = pager({ 2: pageOf(0, 10) });
    eq((await moreVersionPages(p.list, pageOf(0, 10), () => false)).length, 10, "쪽 넘김 도움 함수: 같은 쪽이 다시 오면 붙이지 않는다");
    eq(p.asked.join(","), "2", "쪽 넘김 도움 함수: 같은 쪽이 다시 오면 멈춘다");
  }
  {
    const asked = [];
    const endless = async (page) => { asked.push(page); return pageOf(page * 10, 10); };
    eq((await moreVersionPages(endless, pageOf(0, 10), () => false)).length, VERSION_PAGE_SIZE * VERSION_LIST_MAX_PAGES, "쪽 넘김 도움 함수: 끝없이 꽉 찬 쪽이 와도 열 쪽까지만 모은다");
    eq(asked.join(","), "2,3,4,5,6,7,8,9,10", "쪽 넘김 도움 함수: 둘째부터 열째 쪽까지만 요청한다");
  }
  eq(canonical(await moreVersionPages(async () => { throw new Error("must not be called"); }, null, () => false)), canonical([]), "쪽 넘김 도움 함수: 첫 쪽이 배열이 아니면 빈 목록이다");
  eq(belowInList([{ id: "a" }, { id: "b" }], "a"), "b", "바로 아래 버전 id 를 돌려준다");
  eq(belowInList([{ id: "a" }, { id: "b" }], "b"), null, "맨 끝이면 null");
  eq(belowInList([{ id: "a" }], "z"), undefined, "목록에 없으면 undefined");
  eq(belowInList(null, "a"), undefined, "목록이 배열이 아니면 undefined");
  eq(readBackErrorSummary(Object.assign(new Error("server text"), { status: 404, codes: [100146] })), "HTTP 404 — 오류 코드 100146", "오류 요약 = HTTP 상태와 오류 코드");
  eq(readBackErrorSummary(Object.assign(new Error("server text"), { status: 500, codes: [1, "2", 3.5, 4] })), "HTTP 500 — 오류 코드 1, 4", "정수가 아닌 오류 코드는 뺀다");
  eq(readBackErrorSummary(Object.assign(new Error("server text"), { status: 502 })), "HTTP 502", "오류 코드가 없으면 상태만");
  eq(readBackErrorSummary(new TypeError("fetch failed: some-host")), "HTTP 응답 없음(TypeError)", "HTTP 응답이 없으면 오류 이름만");
  eq(readBackErrorSummary(Object.assign(new Error("server text"), { name: "weird name!" })), "HTTP 응답 없음(Error)", "이름이 이상하면 Error 로만 적는다");
  eq(readBackErrorSummary("plain text"), "HTTP 응답 없음(Error)", "Error 가 아닌 값도 글을 옮기지 않는다");
  eq(commandLine(parseArgs([])), "node tools/deploy-worker-version.mjs", "기본 옵션이면 옵션을 붙이지 않는다");
  eq(commandLine(parseArgs(["--script", "other-worker", "--out-dir", "out dir/x", "--skip-public-checks"])), "node tools/deploy-worker-version.mjs --script other-worker --out-dir 'out dir/x'", "Worker·기록 폴더를 붙이고, 빈칸이 있으면 작은따옴표로 감싼다(공개 검사 건너뛰기는 옮기지 않는다)");
  eq(commandLine(parseArgs(["--origin", "https://example.com", "--legacy-origin", "https://old.example.com", "--skip-public-checks"])), "node tools/deploy-worker-version.mjs --origin https://example.com --legacy-origin https://old.example.com", "다시 올리는 업로드 명령에도 확인 주소를 붙인다(재검토 P2)");
  eq(commandLine(parseArgs(["--origin", "https://example.com", "--legacy-origin", "https://old.example.com", "--skip-public-checks"]), ["--promote", LIVE_ID]), `node tools/deploy-worker-version.mjs --promote ${LIVE_ID} --origin https://example.com --legacy-origin https://old.example.com`, "승격 명령에는 확인 주소를 붙이고 공개 검사 건너뛰기는 옮기지 않는다");
  eq(commandLine(parseArgs(["--out-dir", "it's $HOME"])), "node tools/deploy-worker-version.mjs --out-dir 'it''s $HOME'", "PowerShell 에 붙여 넣어도 값이 바뀌지 않게 작은따옴표로 감싸고, 안의 작은따옴표는 겹친다(재검토 P3)");
  // 기록 쓰기(재검토 P1): 있던 기록을 바로 덮어쓰지 않는다. store = 가짜 디스크(rec.json 에 있던 기록 "OLD"), waits = 다시 하기 전에 기다린 시간.
  const diskWith = ({ writeError = null, renameErrors = [] } = {}) => {
    const store = new Map([["rec.json", "OLD"]]);
    const log = [];
    const waits = [];
    const queue = [...renameErrors];
    const fs = {
      writeFileSync: (path, data) => { log.push(`write ${path}`); if (writeError) { store.set(path, "PART"); throw Object.assign(new Error(`${writeError}: fake`), { code: writeError }); } store.set(path, String(data)); },
      renameSync: (from, to) => { log.push(`rename ${from} ${to}`); const code = queue.length ? queue.shift() : null; if (code) throw Object.assign(new Error(`${code}: fake`), { code }); store.set(to, store.get(from)); store.delete(from); },
      existsSync: (path) => store.has(path),
      unlinkSync: (path) => { log.push(`unlink ${path}`); store.delete(path); },
    };
    return { store, log, waits, fs, wait: (ms) => { waits.push(ms); } };
  };
  const thrown = (run) => { try { run(); return null; } catch (error) { return error; } };
  {
    const disk = diskWith();
    eq(writeFileReplacing("rec.json", "NEW", disk.fs, 7, disk.wait), "renamed", "기록은 임시 파일에 쓴 뒤 이름을 바꿔 넣는다");
    eq(disk.log.join(" | "), "write rec.json.7.tmp | rename rec.json.7.tmp rec.json", "임시 파일 = 같은 폴더의 <이름>.<pid>.tmp");
    ok(disk.store.get("rec.json") === "NEW" && !disk.store.has("rec.json.7.tmp"), "새 기록이 들어가고 임시 파일은 남지 않는다");
  }
  {
    const disk = diskWith({ writeError: "ENOSPC" });
    const error = thrown(() => writeFileReplacing("rec.json", "NEW", disk.fs, 7, disk.wait));
    eq(error?.code, "ENOSPC", "임시 파일을 못 쓰면 그 오류를 낸다");
    ok(disk.store.get("rec.json") === "OLD" && !disk.store.has("rec.json.7.tmp"), "임시 파일을 못 쓰면 반쪽 임시 파일을 치우고 있던 기록은 그대로 둔다");
    eq(disk.log.join(" | "), "write rec.json.7.tmp | unlink rec.json.7.tmp", "임시 파일을 못 쓰면 기록을 바로 쓰지 않는다");
  }
  {
    const disk = diskWith({ renameErrors: ["EPERM", "EBUSY"] });
    eq(writeFileReplacing("rec.json", "NEW", disk.fs, 7, disk.wait), "renamed", "이름 바꾸기가 잠깐 막히면 기다렸다가 다시 한다");
    eq(disk.waits.join(","), RENAME_RETRY_MS.slice(0, 2).join(","), "다시 하기 전에 0.1·0.3초 기다린다");
    eq(disk.store.get("rec.json"), "NEW", "다시 해서 바꿔 넣으면 새 기록이 들어간다");
  }
  {
    const disk = diskWith({ renameErrors: ["EPERM", "EPERM", "EACCES", "EPERM"] });
    const error = thrown(() => writeFileReplacing("rec.json", "NEW", disk.fs, 7, disk.wait));
    ok(error && /기록을 바꿔 넣지 못했습니다\(EPERM\) — 있던 기록은 그대로이고, 새 기록은 rec\.json\.7\.tmp 에 남겼습니다/.test(error.message) && error.temporary === "rec.json.7.tmp" && error.cause?.code === "EPERM", "끝내 못 바꾸면 임시 파일 자리를 알리는 오류를 낸다");
    eq(disk.waits.join(","), RENAME_RETRY_MS.join(","), "세 번 다시 하고 멈춘다(0.1·0.3·0.9초)");
    ok(disk.store.get("rec.json") === "OLD" && disk.store.get("rec.json.7.tmp") === "NEW", "끝내 못 바꾸면 있던 기록은 그대로이고 새 기록은 임시 파일에 남는다");
    eq(disk.log.includes("write rec.json"), false, "끝내 못 바꿔도 기록을 바로 쓰지 않는다");
  }
  {
    const disk = diskWith({ renameErrors: ["EXDEV"] });
    const error = thrown(() => writeFileReplacing("rec.json", "NEW", disk.fs, 7, disk.wait));
    ok(error && error.cause?.code === "EXDEV" && disk.waits.length === 0 && disk.store.get("rec.json") === "OLD", "다시 해도 될 일이 아닌 오류면 바로 멈추고 있던 기록은 그대로 둔다");
  }
  {
    const disk = diskWith({ renameErrors: ["EACCES"] });
    const started = Date.now();
    eq(writeFileReplacing("rec.json", "NEW", disk.fs, 7), "renamed", "기본 기다리기로도 다시 해서 바꿔 넣는다");
    ok(Date.now() - started >= RENAME_RETRY_MS[0] - 10, "기본 기다리기는 실제로 기다린다");
  }
  // 실제 기본 쓰기(defaultDeps)도 그 함수를 쓴다: 같은 이름으로 남아 있던 임시 파일은 이름 바꾸기로 사라진다(바로 쓰면 남는다). 운영체제 임시 폴더에서만 쓴다.
  const scratch = mkdtempSync(join(tmpdir(), "deploy-record-"));
  try {
    const target = join(scratch, "upload-x.json");
    writeFileSync(`${target}.${process.pid}.tmp`, "stale");
    defaultDeps(root).writeFile(target, "fresh");
    ok(readFileSync(target, "utf8") === "fresh" && !existsSync(`${target}.${process.pid}.tmp`), "기본 기록 쓰기는 임시 파일을 거쳐 이름을 바꿔 넣는다");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  const clientWith = (status, body) => createCloudflareClient({ fetch: async () => new Response(body, { status, headers: { "content-type": "application/json" } }), token: TOKEN, accountId: ACCOUNT, script: SCRIPT });
  const failureOf = async (client) => { try { await client.getVersion(LIVE_ID); return null; } catch (error) { return error; } };
  const objectErrors = await failureOf(clientWith(404, JSON.stringify({ success: false, errors: {} })));
  ok(objectErrors?.status === 404 && canonical(objectErrors.codes) === canonical([]), "errors 가 배열이 아닌 404 도 상태를 남긴다");
  const nullBody = await failureOf(clientWith(404, "null"));
  ok(nullBody?.status === 404 && canonical(nullBody.codes) === canonical([]), "본문이 null 인 404 도 상태를 남긴다");
  const listedCodes = await failureOf(clientWith(404, JSON.stringify({ success: false, errors: [{ code: 100146, message: "m" }, { code: "x", message: "n" }] })));
  ok(listedCodes?.status === 404 && canonical(listedCodes.codes) === canonical([100146]), "오류 코드는 정수만 남긴다");
  const notJson = await failureOf(clientWith(502, "<html>bad gateway</html>"));
  ok(notJson?.status === 502 && canonical(notJson.codes) === canonical([]), "JSON 이 아닌 응답도 상태를 남긴다");
}

// ---------------------------------------------------------------------------
// 4. 업로드 거부 — 점진 배포, 바인딩을 못 읽음, inherit 실패, 최신 버전 출처, 저장 결과가 다름
// ---------------------------------------------------------------------------
for (const [label, fakeOptions, pattern, uploads] of [
  ["점진 배포 중", { split: true }, /100% 가 아닙니다/, 0],
  ["바인딩 0개", { liveBindings: [] }, /바인딩 목록을 읽지 못했습니다/, 0],
  ["바인딩이 배열이 아님", { liveBindings: {} }, /바인딩 목록을 읽지 못했습니다/, 0],
  ["Durable Object 마이그레이션", { liveRuntimeExtra: { migration_tag: "v1" } }, /마이그레이션/, 0],
  ["inherit 할 수 없는 바인딩", { hideFromInherit: "KAKAO_SKILL_SECRET" }, /10021.*KAKAO_SKILL_SECRET/, 1],
  ["업로드 오류 응답", { uploadError: true }, /10021/, 1],
  ["최신 버전이 배포되지 않은 다른 버전", { newerVersion: true }, /최신 버전 22222222-.* 현재 배포 버전 11111111-/, 0],
  ["버전 목록 형식을 알 수 없음", { versionListShape: "bad" }, /최신 버전을 읽지 못했습니다/, 0],
]) {
  const { fake, h, code } = await upload(fakeOptions);
  eq(code, 1, `${label}이면 멈춘다(종료 코드 1)`);
  eq(posts(fake, "/versions"), uploads, `${label}: 업로드 요청 ${uploads}회`);
  eq(posts(fake, "/deployments"), 0, `${label}: 배포하지 않는다`);
  ok(pattern.test(h.output()), `${label} 이유를 알린다`);
}
for (const [label, mutate, pattern] of [
  ["바인딩이 빠진 저장 결과", (v) => { v.resources.bindings = v.resources.bindings.filter((b) => b.name !== "OPS_MONITOR"); }, /바인딩 없음: OPS_MONITOR/],
  ["바인딩 값이 다른 저장 결과", (v) => { v.resources.bindings.find((b) => b.name === "APP_NAME").text = "CHANGED-VALUE-NOT-PRINTED"; }, /바인딩 다름: APP_NAME [(]plain_text[)] — text/],
  ["usage_model 이 바뀐 저장 결과", (v) => { v.resources.script_runtime.usage_model = "bundled"; }, /script_runtime.usage_model/],
  ["compatibility_date 가 바뀐 저장 결과", (v) => { v.resources.script_runtime.compatibility_date = "2026-10-08"; }, /script_runtime.compatibility_date/],
  ["scheduled 가 빠진 저장 결과", (v) => { v.resources.script.handlers = ["fetch"]; }, /handlers/],
]) {
  const { fake, h, code, newId } = await upload({ mutateUploaded: mutate });
  eq(code, 1, `${label}: 대조 실패로 종료 코드 1`);
  eq(posts(fake, "/deployments"), 0, `${label}: 배포하지 않는다`);
  ok(pattern.test(h.output()), `${label}: 어디가 다른지 알린다`);
  ok(!h.output().includes("CHANGED-VALUE-NOT-PRINTED") && !h.output().includes(PLAIN_VALUE), `${label}: 바인딩 값 자체는 출력하지 않는다`);
  const record = recordOf(h, `upload-${newId}`);
  ok(record && record.data.differences.length > 0, `${label}: 기록에 차이가 남는다`);
  eq(await runDeploy(["--promote", newId], h.deps), 1, `${label}: 그 버전은 --promote 도 거부한다`);
  eq(posts(fake, "/deployments"), 0, `${label}: 승격 시도에도 배포하지 않는다`);
}
{
  // 대조에 실패해 배포하지 않은 업로드가 최신 버전이 돼도, 이 스크립트가 같은 현재 버전에서 올린 것이면 다시 올린다
  const fake = fakeCloudflare();
  const h = harness({ fake });
  eq(await runDeploy([], h.deps), 0, "같은 현재 버전에서 첫 업로드");
  const firstId = [...fake.versions.keys()].at(-1);
  eq(await runDeploy([], h.deps), 0, "최신 버전이 이 스크립트가 같은 현재 버전에서 올린 버전이면 다시 올린다");
  eq(posts(fake, "/versions"), 2, "두 번째 업로드 요청을 보낸다");
  const second = recordOf(h, `upload-${[...fake.versions.keys()].at(-1)}`);
  ok(second.data.inherit.latest_version_id === firstId && second.data.inherit.basis === "recorded-upload" && second.data.differences.length === 0, "두 번째 업로드는 앞선 업로드에서 이어받고, 현재 버전과 같다");
}
{
  const fake = fakeCloudflare();
  const h = harness({ fake });
  await runDeploy([], h.deps);
  const r = recordOf(h, `upload-${[...fake.versions.keys()].at(-1)}`);
  h.files.set(r.path, JSON.stringify({ ...r.data, live: { ...r.data.live, version_id: OTHER_ID } }));
  eq(await runDeploy([], h.deps), 1, "최신 버전의 업로드 기록이 다른 배포 버전에서 나왔으면 올리지 않는다");
  eq(posts(fake, "/versions"), 1, "그때는 업로드 요청을 보내지 않는다");
  ok(/최신 버전 .* 현재 배포 버전/.test(h.output()), "올리지 않는 이유를 알린다");
}
{
  // 2026-10-19: 저장만 하고 승격하지 않은 업로드 뒤 판이 올라가면 그 기록은 이전 판 폴더에 남는다. 거기서도 찾아 다시 올린다.
  const fake = fakeCloudflare();
  const h = harness({ fake });
  eq(await runDeploy([], h.deps), 0, "이전 판 폴더 사례: 첫 업로드");
  const firstId = [...fake.versions.keys()].at(-1);
  const first = recordOf(h, `upload-${firstId}`);
  const moved = resolve(root, "output/deploy", "V0.0.0-PREVIOUS", `upload-${firstId}.json`);
  h.files.set(moved, h.files.get(first.path));
  h.files.delete(first.path);
  eq(await runDeploy([], h.deps), 0, "최신 버전의 업로드 기록이 이전 판 폴더에 있어도 찾아서 다시 올린다");
  eq(posts(fake, "/versions"), 2, "이전 판 폴더의 기록으로 두 번째 업로드 요청을 보낸다");
  const second = recordOf(h, `upload-${[...fake.versions.keys()].at(-1)}`);
  ok(second.data.inherit.latest_version_id === firstId && second.data.inherit.basis === "recorded-upload", "이전 판 폴더의 기록을 근거로 이어받는다");
  ok(/이전 판 폴더/.test(h.output()) && h.output().includes("V0.0.0-PREVIOUS"), "어느 폴더의 기록을 썼는지 알린다");
  const latestNow = recordOf(h, `upload-${[...fake.versions.keys()].at(-1)}`);
  h.files.delete(latestNow.path);
  h.files.delete(moved);
  eq(await runDeploy([], h.deps), 1, "최신 버전의 기록이 어느 폴더에도 없으면 예전처럼 올리지 않는다");
}
{
  // 실제 API(2026-10-09 첫 실행)처럼 가짜 API 도 버전 ID 를 고정한 inherit 를 10057 로 거부한다
  const fake = fakeCloudflare();
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify({ main_module: "index.js", bindings: [{ type: "inherit", name: "APP_NAME", version_id: LIVE_ID }] })], { type: "application/json" }));
  form.append("index.js", new Blob(["export default {};\n"], { type: "application/javascript+module" }), "index.js");
  const response = await fake.fetch(`https://api.cloudflare.com${API_PREFIX}/versions?bindings_inherit=strict`, { method: "POST", body: form, headers: { authorization: `Bearer ${TOKEN}` } });
  const body = await response.json();
  ok(response.status === 400 && body.errors?.[0]?.code === 10057 && fake.versions.size === 1, "가짜 API 도 실제처럼 버전 ID 고정 inherit 를 10057 로 거부하고 버전을 만들지 않는다");
}

// ---------------------------------------------------------------------------
// 4-1. named export 목록(named_handlers)이 바뀌는 판 (V22.9.123, 2026-11-15)
//      Cloudflare 는 모듈의 named export 를 named_handlers 에 적는다(함수 = ["class"], 객체 = 그 열쇠). V22.9.123 이 검사용 export 하나를
//      더하자(120 → 121) ‘현재 버전과 글자 그대로 같아야 한다’ 는 예전 규칙이 그 판의 업로드를 막았다. 저장된 버전의 목록이 로컬 번들에서
//      뽑은 목록과 항목까지 같을 때만 코드가 바꾼 것으로 보고 통과시키고(기록·출력에 남김), 그 밖의 차이는 예전처럼 막는다.
// ---------------------------------------------------------------------------
const NAMED_LIVE = [
  { handlers: ["amount", "category"], name: "FIELD_LABEL" },
  { handlers: ["class"], name: "oldHelper" },
  { handlers: ["class"], name: "parseTransaction" },
];
const NAMED_NEXT = [
  { handlers: ["amount", "category", "payer"], name: "FIELD_LABEL" },
  { handlers: ["class"], name: "kakaoSaveFeedbackText" },
  { handlers: ["class"], name: "parseTransaction" },
];
const NAMED_CHANGE = "추가 kakaoSaveFeedbackText · 빠짐 oldHelper · 바뀜 FIELD_LABEL";
{
  // (a) 목록이 현재 버전과 같으면 예전 길 그대로 — 로컬 번들을 읽지 않는다.
  const { h, code, newId } = await upload({ liveNamed: NAMED_LIVE }, { localNamed: new Error("must not be read") });
  eq(code, 0, "export 목록이 현재 버전과 같으면 예전처럼 통과한다");
  eq(h.named.calls, 0, "목록이 같으면 로컬 번들의 export 목록을 읽지 않는다");
  const record = recordOf(h, `upload-${newId}`).data;
  ok(record.export_change === null && record.differences.length === 0, "기록의 export_change 는 null 이다");
  eq(canonical(record.uploaded.named_handlers), canonical(NAMED_LIVE), "기록에 저장된 버전의 named export 목록이 남는다");
  ok(!h.output().includes("named export 목록"), "바뀌지 않았으면 export 목록 줄을 내지 않는다");
  eq(await runDeploy(["--promote", newId], h.deps), 0, "그 버전은 예전처럼 승격된다");
  eq(h.named.calls, 0, "승격 때도 읽지 않는다");
  ok(!("export_change" in recordOf(h, `promote-${newId}`).data), "변화가 없으면 승격 기록에 export_change 칸이 없다");
}
{
  // (b) 코드가 바꾼 목록(추가 하나·빠짐 하나·열쇠가 늘어난 객체 하나): 저장된 버전 = 로컬 번들이면 통과하고 기록에 남는다.
  const { fake, h, code, newId } = await upload({ liveNamed: NAMED_LIVE, uploadedNamed: NAMED_NEXT }, { localNamed: [...NAMED_NEXT].reverse() });
  eq(code, 0, "저장된 버전의 export 목록이 로컬 번들의 목록과 같으면 통과한다(항목 순서는 따지지 않는다)");
  eq(h.named.calls, 1, "목록이 다를 때 로컬 번들의 목록을 한 번 읽는다");
  const record = recordOf(h, `upload-${newId}`).data;
  eq(record.differences.length, 0, "코드가 바꾼 export 목록은 차이로 세지 않는다");
  eq(canonical(record.export_change), canonical({ added: ["kakaoSaveFeedbackText"], removed: ["oldHelper"], changed: ["FIELD_LABEL"] }), "기록에 더해진·빠진·바뀐 이름이 남는다");
  ok(h.output().includes(`named export 목록이 코드대로 바뀝니다(저장된 버전의 목록 = 로컬 번들의 목록, 3개): ${NAMED_CHANGE}`), "무엇이 바뀌는지 한 줄로 알린다");
  ok(h.output().includes(`--promote ${newId}`) && !h.output().includes("승격하지 마세요"), "승격 명령을 알려 준다");
  eq(posts(fake, "/deployments"), 0, "업로드는 여전히 배포하지 않는다");
  eq(await runDeploy(["--promote", newId], h.deps), 0, "그 버전은 승격된다");
  eq(h.named.calls, 2, "승격 때 로컬 번들의 목록을 다시 읽어 견준다");
  eq(fake.deployments[0].versions[0].version_id, newId, "새 버전이 100% 배포된다");
  ok(h.output().includes(`named export 목록이 코드대로 바뀝니다(업로드 기록과 같고 로컬 번들의 목록과 같음): ${NAMED_CHANGE}`), "승격 때도 그 변화를 알린다");
  const promoted = recordOf(h, `promote-${newId}`).data;
  eq(canonical(promoted.export_change), canonical(record.export_change), "승격 기록에도 같은 변화가 남는다");
  ok(promoted.failures.length === 0 && promoted.content.sha256 === SOURCE_SHA, "승격 뒤 확인은 그대로 통과한다");
}
// (c) 통과시키지 않는 경우 — 저장된 버전의 목록이 로컬 번들의 목록과 다르거나, 견줄 수 없다.
//     거절 줄 끝의 괄호는 저장된 버전과 로컬 번들이 어디서 다른지다(독립 검토 P3-1: 현재 버전과의 변화만 적으면 어긋난 이름이 보이지 않는다).
for (const [label, localNamed, dropDep, pattern] of [
  ["저장된 버전에 로컬 번들에 없는 export 가 있음", NAMED_NEXT.filter((entry) => entry.name !== "kakaoSaveFeedbackText"), false, /named_handlers: 추가 kakaoSaveFeedbackText · 빠짐 oldHelper · 바뀜 FIELD_LABEL — 저장된 버전의 목록이 로컬 번들의 export 목록과 다릅니다 [(]저장된 버전에만 kakaoSaveFeedbackText[)]/],
  ["로컬 번들의 export 가 저장된 버전에 없음", [...NAMED_NEXT, { handlers: ["class"], name: "extraLocal" }], false, /로컬 번들의 export 목록과 다릅니다 [(]로컬 번들에만 extraLocal[)]/],
  ["같은 이름인데 열쇠가 다름", NAMED_NEXT.map((entry) => (entry.name === "FIELD_LABEL" ? { ...entry, handlers: ["amount", "category"] } : entry)), false, /로컬 번들의 export 목록과 다릅니다 [(]내용 다름 FIELD_LABEL[)]/],
  ["객체 열쇠의 순서가 다름", NAMED_NEXT.map((entry) => (entry.name === "FIELD_LABEL" ? { ...entry, handlers: ["payer", "category", "amount"] } : entry)), false, /로컬 번들의 export 목록과 다릅니다 [(]내용 다름 FIELD_LABEL[)]/],
  ["로컬 목록이 현재 버전의 목록 그대로임", NAMED_LIVE, false, /로컬 번들의 export 목록과 다릅니다 [(]저장된 버전에만 kakaoSaveFeedbackText · 로컬 번들에만 oldHelper · 내용 다름 FIELD_LABEL[)]/],
  ["로컬 번들을 읽지 못함", new Error("bundle import failed"), false, /로컬 번들의 export 목록을 읽지 못했습니다: bundle import failed[\s\S]*로컬 번들의 export 목록과 견주지 못했습니다/],
  ["로컬 번들을 읽다가 Error 가 아닌 값이 던져짐", { throwValue: null }, false, /로컬 번들의 export 목록을 읽지 못했습니다: null[\s\S]*로컬 번들의 export 목록과 견주지 못했습니다/],
  ["읽은 목록이 배열이 아님", { not: "a list" }, false, /로컬 번들의 export 목록과 견주지 못했습니다/],
  ["목록을 읽는 길이 없는 실행 환경", NAMED_NEXT, true, /로컬 번들의 export 목록과 견주지 못했습니다/],
]) {
  const fake = fakeCloudflare({ liveNamed: NAMED_LIVE, uploadedNamed: NAMED_NEXT });
  const h = harness({ fake, localNamed });
  if (dropDep) delete h.deps.localNamedHandlers;
  const code = await runDeploy([], h.deps);
  const newId = [...fake.versions.keys()].find((id) => id !== LIVE_ID);
  eq(code, 1, `${label}: 업로드 대조 실패(종료 코드 1)`);
  ok(pattern.test(h.output()) && h.output().includes("승격하지 마세요"), `${label}: 이유를 알린다`);
  const record = recordOf(h, `upload-${newId}`).data;
  ok(record.differences.length === 1 && record.differences[0].startsWith(`named_handlers: ${NAMED_CHANGE} — `) && record.export_change, `${label}: 기록에 차이와 변화가 남는다`);
  ok(record.differences[0].length < 300, `${label}: 차이 줄은 이름만 적는다(두 목록을 통째로 찍지 않는다)`);
  eq(await runDeploy(["--promote", newId], h.deps), 1, `${label}: --promote 도 거부한다`);
  eq(posts(fake, "/deployments"), 0, `${label}: 배포하지 않는다`);
}
// (c-2) 승격 때 로컬 번들의 목록을 읽지 못하면 승격하지 않는다 — 업로드 대조를 통과한 기록이어도(독립 검토 P3-2: 위 (c)의 --promote 는
//       기록의 differences 에서 먼저 막혀 이 길을 지나지 않는다).
for (const [label, breakIt, pattern] of [
  ["읽기 실패", (h) => { h.named.list = new Error("bundle import failed at promote"); }, /로컬 번들의 export 목록을 읽지 못했습니다: bundle import failed at promote[\s\S]*로컬 번들의 export 목록과 견주지 못했습니다/],
  ["Error 가 아닌 값이 던져짐", (h) => { h.named.list = { throwValue: null }; }, /로컬 번들의 export 목록을 읽지 못했습니다: null[\s\S]*로컬 번들의 export 목록과 견주지 못했습니다/],
  ["읽은 목록이 배열이 아님", (h) => { h.named.list = { not: "a list" }; }, /로컬 번들의 export 목록과 견주지 못했습니다/],
  ["목록을 읽는 길이 없음", (h) => { delete h.deps.localNamedHandlers; }, /로컬 번들의 export 목록과 견주지 못했습니다/],
]) {
  const { fake, h, code, newId } = await upload({ liveNamed: NAMED_LIVE, uploadedNamed: NAMED_NEXT }, { localNamed: NAMED_NEXT });
  eq(code, 0, `승격 때 ${label}: 업로드는 통과한 기록이다`);
  breakIt(h);
  const from = fake.calls.length;
  eq(await runDeploy(["--promote", newId], h.deps), 1, `승격 때 ${label}: 승격하지 않는다`);
  ok(pattern.test(h.output()) && h.output().includes("현재 배포와 다릅니다 — 승격하지 않습니다"), `승격 때 ${label}: 이유를 알린다`);
  ok(fake.calls.slice(from).some((c) => c.method === "GET" && c.path === `/versions/${newId}`), `승격 때 ${label}: 저장된 버전을 다시 읽어 견준 뒤에 막는다`);
  eq(posts(fake, "/deployments"), 0, `승격 때 ${label}: 배포하지 않는다`);
}
{
  // (d) 승격 때 다시 본다. 업로드 뒤 로컬 번들의 목록이 저장된 버전과 달라졌거나, 기록에 적힌 변화가 지금과 다르면 승격하지 않는다.
  const { fake, h, newId } = await upload({ liveNamed: NAMED_LIVE, uploadedNamed: NAMED_NEXT }, { localNamed: NAMED_NEXT });
  h.named.list = NAMED_LIVE;
  eq(await runDeploy(["--promote", newId], h.deps), 1, "승격 때 로컬 번들의 목록이 저장된 버전과 다르면 승격하지 않는다");
  ok(/현재 배포와 다릅니다 — 승격하지 않습니다:[\s\S]*named_handlers: .*로컬 번들의 export 목록과 다릅니다/.test(h.output()), "그 이유를 알린다");
  h.named.list = NAMED_NEXT;
  const stored = recordOf(h, `upload-${newId}`);
  h.files.set(stored.path, JSON.stringify({ ...stored.data, export_change: { added: ["somethingElse"], removed: [], changed: [] } }));
  eq(await runDeploy(["--promote", newId], h.deps), 1, "업로드 기록의 export 변화가 지금과 다르면 승격하지 않는다");
  ok(h.output().includes(`named export 목록의 변화가 업로드 기록과 다릅니다 (기록: 추가 somethingElse → 지금: ${NAMED_CHANGE}). 다시 업로드하세요`), "기록과 지금의 변화를 나란히 알린다");
  h.files.set(stored.path, JSON.stringify({ ...stored.data, export_change: null }));
  eq(await runDeploy(["--promote", newId], h.deps), 1, "기록에는 변화가 없다고 적혀 있는데 지금은 있으면 승격하지 않는다");
  ok(h.output().includes(`(기록: 변화 없음 → 지금: ${NAMED_CHANGE})`), "‘변화 없음’ 기록과의 차이를 알린다");
  eq(posts(fake, "/deployments"), 0, "세 경우 모두 배포하지 않는다");
  h.files.set(stored.path, JSON.stringify(stored.data));
  eq(await runDeploy(["--promote", newId], h.deps), 0, "기록과 로컬 목록이 제자리면 승격된다");
  eq(posts(fake, "/deployments"), 1, "그때 한 번만 배포한다");
}
{
  // (e) 이 판 전 도구가 쓴 기록(export_change 칸 없음)도 목록이 같으면 예전처럼 승격된다.
  const { fake, h, newId } = await upload({ liveNamed: NAMED_LIVE });
  const stored = recordOf(h, `upload-${newId}`);
  const legacy = { ...stored.data };
  delete legacy.export_change;
  h.files.set(stored.path, JSON.stringify(legacy));
  eq(await runDeploy(["--promote", newId], h.deps), 0, "export_change 칸이 없는 옛 기록도 목록이 같으면 승격된다");
  eq(posts(fake, "/deployments"), 1, "배포 요청은 한 번이다");
}
{
  // (e-2) 칸이 없는 기록은 ‘변화 없음’ 으로 읽는다. 지금 변화가 있으면 승격하지 않는다 — 칸이 없다고 아무 변화나 받지 않는다(독립 검토 P3-2).
  const { fake, h, newId } = await upload({ liveNamed: NAMED_LIVE, uploadedNamed: NAMED_NEXT }, { localNamed: NAMED_NEXT });
  const stored = recordOf(h, `upload-${newId}`);
  const legacy = { ...stored.data };
  delete legacy.export_change;
  h.files.set(stored.path, JSON.stringify(legacy));
  eq(await runDeploy(["--promote", newId], h.deps), 1, "export_change 칸이 없는 기록인데 지금 변화가 있으면 승격하지 않는다");
  ok(h.output().includes(`(기록: 변화 없음 → 지금: ${NAMED_CHANGE})`), "칸이 없는 기록은 ‘변화 없음’ 으로 읽었다고 알린다");
  eq(posts(fake, "/deployments"), 0, "배포하지 않는다");
}
{
  // (f) 항목은 같고 순서만 다른 목록도 로컬 번들의 목록과 같으면 통과한다(순서만 다르다고 알린다).
  const { h, code, newId } = await upload({ liveNamed: NAMED_LIVE, uploadedNamed: [...NAMED_LIVE].reverse() }, { localNamed: NAMED_LIVE });
  eq(code, 0, "항목은 같고 순서만 다른 목록은 통과한다");
  ok(h.output().includes("named export 목록이 코드대로 바뀝니다") && h.output().includes("순서만 다름"), "순서만 다르다고 알린다");
  eq(canonical(recordOf(h, `upload-${newId}`).data.export_change), canonical({ added: [], removed: [], changed: [] }), "기록의 변화는 빈 목록 셋이다");
}
{
  // (g) export 목록이 통과해도 다른 차이는 그대로 막는다.
  const { fake, h, code, newId } = await upload({ liveNamed: NAMED_LIVE, uploadedNamed: NAMED_NEXT, mutateUploaded: (v) => { v.resources.script.handlers = ["fetch"]; } }, { localNamed: NAMED_NEXT });
  eq(code, 1, "export 목록이 로컬 번들과 같아도 handlers 가 다르면 막는다");
  const record = recordOf(h, `upload-${newId}`).data;
  ok(record.differences.length === 1 && record.differences[0].startsWith("handlers: "), "차이에는 handlers 만 남는다(export 목록은 차이가 아니다)");
  eq(await runDeploy(["--promote", newId], h.deps), 1, "그 버전은 --promote 도 거부한다");
  eq(posts(fake, "/deployments"), 0, "배포하지 않는다");
}
{
  // (h) 되돌리기(독립 검토 P2): export 목록이 바뀐 판을 승격한 뒤에도 도구로 앞 판에 되돌릴 수 있어야 한다. 되돌릴 버전은 다른 코드라
  //     export 목록이 다른 것이 정상이다 — 막지 않고 출력과 기록에 남긴다. 견줄 로컬 번들이 없으므로 로컬 목록도 읽지 않는다.
  const { fake, h, newId } = await upload({ liveNamed: NAMED_LIVE, uploadedNamed: NAMED_NEXT }, { localNamed: NAMED_NEXT });
  eq(await runDeploy(["--promote", newId], h.deps), 0, "export 목록이 바뀐 판을 승격한다");
  const readsBefore = h.named.calls;
  eq(await runDeploy(["--rollback", LIVE_ID], h.deps), 0, "그 뒤 앞 판으로 되돌릴 수 있다(export 목록이 다른 것은 막지 않는다)");
  eq(fake.deployments[0].versions[0].version_id, LIVE_ID, "앞 판이 다시 100% 다");
  eq(h.named.calls, readsBefore, "되돌리기는 로컬 번들의 목록을 읽지 않는다");
  ok(h.output().includes("되돌릴 버전의 named export 목록은 현재 버전과 다릅니다(코드가 다른 버전이라 그렇습니다 — 막지 않음): 추가 oldHelper · 빠짐 kakaoSaveFeedbackText · 바뀜 FIELD_LABEL"), "되돌리면 export 목록이 어떻게 달라지는지 알린다");
  const rollback = recordOf(h, `rollback-${LIVE_ID}`).data;
  eq(canonical(rollback.export_change), canonical({ added: ["oldHelper"], removed: ["kakaoSaveFeedbackText"], changed: ["FIELD_LABEL"] }), "되돌리기 기록에 그 변화가 남는다");
  ok(rollback.failures.length === 0 && rollback.ready?.ok === true && rollback.floor?.ok === true, "되돌린 뒤 확인(/health·/ready)과 하한은 그대로 통과한다");
}
{
  // (i) 되돌리기에서도 바인딩·script_runtime·handlers 차이는 그대로 막는다 — 견주지 않는 것은 export 목록뿐이다.
  for (const [label, mutate, pattern] of [
    ["바인딩이 빠진 앞 판", (v) => { v.resources.bindings = v.resources.bindings.filter((b) => b.name !== "OPS_MONITOR"); }, /바인딩 없음: OPS_MONITOR/],
    ["usage_model 이 다른 앞 판", (v) => { v.resources.script_runtime.usage_model = "bundled"; }, /script_runtime.usage_model/],
    ["scheduled 가 없는 앞 판", (v) => { v.resources.script.handlers = ["fetch"]; }, /handlers: /],
  ]) {
    const { fake, h, newId } = await upload({ liveNamed: NAMED_LIVE, uploadedNamed: NAMED_NEXT }, { localNamed: NAMED_NEXT });
    eq(await runDeploy(["--promote", newId], h.deps), 0, `${label}: 먼저 export 목록이 바뀐 판을 승격한다`);
    mutate(fake.versions.get(LIVE_ID));
    eq(await runDeploy(["--rollback", LIVE_ID], h.deps), 1, `${label}: 되돌리지 않는다`);
    ok(pattern.test(h.output()) && h.output().includes("되돌릴 버전의 바인딩·런타임이 현재와 다릅니다") && !/named_handlers/.test(h.output().split("되돌릴 버전의 바인딩·런타임이 현재와 다릅니다")[1]), `${label}: 이유를 알리고, export 목록은 이유로 적지 않는다`);
    eq(fake.deployments[0].versions[0].version_id, newId, `${label}: 현재 배포는 그대로다`);
  }
  // 목록이 같은 두 버전 사이의 되돌리기는 예전 그대로다(export 줄·기록 칸 없음).
  const { fake, h, newId } = await upload({ liveNamed: NAMED_LIVE });
  await runDeploy(["--promote", newId], h.deps);
  eq(await runDeploy(["--rollback", LIVE_ID], h.deps), 0, "export 목록이 같은 앞 판으로는 예전처럼 되돌린다");
  ok(!h.output().includes("되돌릴 버전의 named export 목록") && !("export_change" in recordOf(h, `rollback-${LIVE_ID}`).data), "목록이 같으면 export 줄도 기록 칸도 없다");
  eq(fake.deployments[0].versions[0].version_id, LIVE_ID, "앞 판이 다시 100% 다");
}

// ---------------------------------------------------------------------------
// 5. 승격 — 기록·HEAD·etag·현재 배포를 다시 확인한 뒤 100%, 그다음 확인
// ---------------------------------------------------------------------------
{
  const { fake, h, newId } = await upload();
  const before = fake.calls.length;
  eq(await runDeploy(["--promote", newId], h.deps), 0, "승격과 배포 후 확인이 통과한다");
  const calls = fake.calls.slice(before);
  const order = calls.map((c) => `${c.method} ${c.path}`);
  const deployAt = order.indexOf("POST /deployments");
  ok(deployAt > order.indexOf(`GET /versions/${newId}`) && deployAt > order.indexOf(`GET /versions/${LIVE_ID}`), "배포 전에 현재 버전과 대상 버전을 다시 읽어 대조한다");
  const body = calls[deployAt].body;
  eq(body.strategy, "percentage", "배포 전략은 percentage 다");
  eq(canonical(body.versions), canonical([{ version_id: newId, percentage: 100 }]), "대상 버전 하나에 100% 를 보낸다");
  ok(!calls[deployAt].query.includes("force"), "force 로 배포 차단을 우회하지 않는다");
  ok(body.annotations["workers/message"].includes(SOURCE_SHA), "배포 메시지에 SHA-256 을 남긴다");
  ok(order.slice(deployAt).includes("GET /deployments") && order.slice(deployAt).includes("GET /content/v2"), "배포 뒤 현재 배포와 배포된 소스를 다시 읽는다");
  ok(calls.some((c) => c.origin === ORIGIN && c.path === "/health"), "배포 뒤 /health 를 확인한다");
  eq(fake.deployments[0].versions[0].version_id, newId, "새 버전이 100% 배포된다");
  eq(h.publicRuns.length, 1, "공개 검사를 한 번 실행한다");
  eq(h.publicRuns[0].appVersion, APP_VERSION, "공개 검사에 로컬 판을 넘긴다");
  const record = recordOf(h, `promote-${newId}`);
  ok(record && record.data.failures.length === 0 && record.data.content.sha256 === SOURCE_SHA, "승격 기록에 배포된 소스 해시와 실패 없음이 남는다");
  // V22.9.118 O-4: 예전에는 ‘문제가 생기면(승인 후): node … --rollback <id>’ 를 출력했다. 실행할 수 있는 되돌리기 명령 줄은 없애고 id 만 기록으로 적는다.
  ok(h.output().includes(`되돌리기 대상(기록만): ${LIVE_ID}`), "되돌릴 이전 버전 id 를 기록으로 알려 준다");
  ok(!/--rollback [0-9a-f]{8}-/.test(h.output()), "승격 출력에 실행할 수 있는 되돌리기 명령 줄이 없다");
  eq(await runDeploy(["--promote", newId], h.deps), 1, "이미 100% 인 버전은 다시 승격하지 않는다");
  eq(posts(fake, "/deployments"), 1, "두 번째 승격 시도는 배포 요청을 보내지 않는다");
  const rollbackFrom = fake.calls.length;
  eq(await runDeploy(["--rollback", LIVE_ID], h.deps), 0, "이전 버전으로 되돌린다");
  const rollbackCalls = fake.calls.slice(rollbackFrom);
  eq(canonical(rollbackCalls.find((c) => c.method === "POST" && c.path === "/deployments").body.versions), canonical([{ version_id: LIVE_ID, percentage: 100 }]), "되돌림은 지정한 이전 버전 하나에 100% 를 보낸다");
  ok(!rollbackCalls.some((c) => c.path === "/content/v2"), "되돌림은 로컬 소스와 비교하지 않는다");
  eq(h.publicRuns.length, 1, "되돌림 뒤에는 로컬 판 기준 공개 검사를 실행하지 않는다");
  eq(fake.deployments[0].versions[0].version_id, LIVE_ID, "이전 버전이 다시 100% 다");
  // V22.9.118 O-4: 되돌린 뒤 /health 에 더해 /ready 를 본다. 출력에는 되돌리기 전 버전 id 만 기록으로 남는다.
  ok(rollbackCalls.filter((c) => c.path === "/ready").length >= READY_CONSECUTIVE && rollbackCalls.findIndex((c) => c.path === "/ready") > rollbackCalls.findIndex((c) => c.path === "/health"), "되돌린 뒤 /health 다음에 /ready 를 연속으로 확인한다");
  const rollbackRecord = recordOf(h, `rollback-${LIVE_ID}`);
  ok(rollbackRecord?.data.ready?.ok === true && rollbackRecord.data.floor?.ok === true && rollbackRecord.data.failures.length === 0, "되돌리기 기록에 /ready 결과와 하한 통과가 남는다");
  ok(!/--rollback [0-9a-f]{8}-/.test(h.output()), "되돌리기 출력에도 실행할 수 있는 되돌리기 명령 줄이 없다");
}

// ---------------------------------------------------------------------------
// 5-1. 되돌리기 하한과 /ready (V22.9.118 O-4)
//      서울 DB 전환 버전(#333)보다 앞선 버전은 옛 시드니 Supabase Secret 을 담고 있다. 옛 프로젝트를 멈춘 뒤 그 버전으로 내리면
//      전면 장애인데 도구에 막는 장치가 없었다(점검 2026-11-12). 되돌린 뒤에는 /health(살아 있음)만 봐서 DB 를 못 쓰는 것도 몰랐다.
// ---------------------------------------------------------------------------
const FLOOR = ROLLBACK_FLOORS[SCRIPT];
eq(`${FLOOR.versionId}|${FLOOR.number}|${FLOOR.createdOn}`, "ac5f2a4b-de71-46a5-94cc-92b1743a3d8b|333|2026-11-05T10:07:18.932265Z", "하한은 서울 DB 전환 버전 #333(만든 시각은 실제 업로드 기록의 값)이다");
eq(ROLLBACK_FLOOR_OVERRIDE, "--allow-pre-seoul-db", "하한을 일부러 넘기는 플래그 이름");
eq(parseArgs(["--rollback", LIVE_ID, ROLLBACK_FLOOR_OVERRIDE]).allowPreSeoulDb, true, "플래그는 --rollback 과 함께 받는다");
eq(parseArgs(["--rollback", LIVE_ID]).allowPreSeoulDb, false, "플래그가 없으면 하한을 지킨다");
throwsLike(() => parseArgs(["--promote", LIVE_ID, ROLLBACK_FLOOR_OVERRIDE]), /--rollback 에서만/, "플래그는 승격에서 받지 않는다");
throwsLike(() => parseArgs([ROLLBACK_FLOOR_OVERRIDE]), /--rollback 에서만/, "플래그만 따로 쓰면(업로드) 거부한다");
{
  const floorOf = (version, versionId = OTHER_ID, script = SCRIPT) => rollbackFloorProblem({ script, versionId, version });
  ok(/앞선 버전/.test(floorOf({ number: 332, metadata: { created_on: "2026-11-05T08:28:20.123456Z" } }) || ""), "#332(서울 전환 직전, 시드니 Secret)는 앞선 버전이다");
  ok(/앞선 버전/.test(floorOf({ number: 340, metadata: { created_on: "2026-11-01T00:00:00Z" } }) || ""), "번호가 커도 만든 시각이 하한보다 앞이면 앞선 버전이다");
  ok(/앞선 버전/.test(floorOf({ number: 120, metadata: {} }) || ""), "번호만 읽혀도 하한보다 작으면 앞선 버전이다");
  ok(/앞선 버전/.test(floorOf({ metadata: { created_on: "2026-11-05T10:07:18.000Z" } }) || ""), "만든 시각만 읽혀도 하한(19:07:18.93 KST)보다 앞이면 앞선 버전이다");
  eq(floorOf({ number: 333, metadata: { created_on: FLOOR.createdOn } }, FLOOR.versionId), null, "하한 버전 자신은 된다");
  eq(floorOf({ number: 334, metadata: { created_on: "2026-11-05T15:01:19.000001Z" } }), null, "하한 뒤 버전은 된다(마이크로초 시각도 읽는다)");
  eq(floorOf({ number: "349", metadata: { created_on: "2026-11-10T06:15:19Z" } }), null, "번호가 글자로 와도 읽는다");
  ok(/확인하지 못했습니다/.test(floorOf({ number: null, metadata: { created_on: "unknown" } }) || ""), "번호·만든 시각을 둘 다 읽지 못하면 확인하지 못한 것으로 거절한다");
  ok(/확인하지 못했습니다/.test(floorOf(null) || ""), "버전 정보가 없으면 거절한다");
  eq(floorOf({ number: 18, metadata: { created_on: "2026-11-05T06:28:10Z" } }, OTHER_ID, "malhaebook-monitor"), null, "하한은 이 Worker 에만 있다(다른 Worker 는 번호 체계가 다르다)");
}
async function rollbackTo(target, { argv = [], fakeOptions = {} } = {}) {
  const fake = fakeCloudflare(fakeOptions);
  const version = { ...structuredClone(fake.versions.get(LIVE_ID)), ...target };
  fake.versions.set(version.id, version);
  const h = harness({ fake });
  const code = await runDeploy(["--rollback", version.id, ...argv], h.deps);
  return { fake, h, code, id: version.id };
}
const PRE_SEOUL = { id: "06848d5e-296f-46a0-9fee-929377547227", number: 332, metadata: { created_on: "2026-11-05T08:28:20.551000Z", source: "api" } };
{
  const ctx = await rollbackTo(PRE_SEOUL);
  eq(ctx.code, 1, "서울 전환 전 버전(#332)으로는 되돌리지 않는다(종료 코드 1)");
  eq(posts(ctx.fake, "/deployments"), 0, "서울 전환 전 버전: 배포 요청을 보내지 않는다");
  ok(/서울 DB 전환 버전/.test(ctx.h.output()) && /시드니/.test(ctx.h.output()) && ctx.h.output().includes(ROLLBACK_FLOOR_OVERRIDE), "서울 전환 전 버전: 이유(옛 시드니 Secret)와 넘기는 플래그 이름을 알린다");
  ok(!recordOf(ctx.h, "rollback-"), "서울 전환 전 버전: 되돌리기 기록을 만들지 않는다");
  ok(!/--rollback [0-9a-f]{8}-/.test(ctx.h.output()), "거절 출력에도 실행할 수 있는 되돌리기 명령 줄이 없다");
}
{
  const ctx = await rollbackTo({ id: "33333333-3333-4333-8333-333333333333", number: undefined, metadata: {} });
  eq(ctx.code, 1, "번호·만든 시각을 못 읽는 버전으로는 되돌리지 않는다");
  eq(posts(ctx.fake, "/deployments"), 0, "번호·만든 시각을 못 읽는 버전: 배포 요청을 보내지 않는다");
}
{
  const ctx = await rollbackTo({ id: FLOOR.versionId, number: 333, metadata: { created_on: FLOOR.createdOn, source: "api" } });
  eq(ctx.code, 0, "서울 전환 버전(#333) 자신으로는 되돌린다");
  eq(ctx.fake.deployments[0].versions[0].version_id, FLOOR.versionId, "서울 전환 버전이 100% 다");
}
{
  const ctx = await rollbackTo(PRE_SEOUL, { argv: [ROLLBACK_FLOOR_OVERRIDE] });
  eq(ctx.code, 0, "플래그를 일부러 쓰면 하한을 넘겨 되돌린다");
  ok(/경고: --allow-pre-seoul-db/.test(ctx.h.output()), "플래그로 넘길 때는 경고를 남긴다");
  const record = recordOf(ctx.h, `rollback-${PRE_SEOUL.id}`);
  ok(record?.data.floor?.overridden === true && /앞선 버전/.test(record.data.floor.problem || ""), "플래그로 넘긴 일이 되돌리기 기록에 남는다");
}
{
  // 옛 Supabase 를 가리키는 버전처럼 /ready 가 503 이면, /health 가 살아 있어도 실패로 알린다.
  const ctx = await rollbackTo(PRE_SEOUL, { argv: [ROLLBACK_FLOOR_OVERRIDE], fakeOptions: { readyDown: true } });
  eq(ctx.code, 1, "되돌린 뒤 /ready 가 ok 가 아니면 실패다(종료 코드 1)");
  ok(/[/]ready 가 2번 연속 ok 가 아닙니다/.test(ctx.h.output()) && /실패 표 2개/.test(ctx.h.output()), "무엇이 실패했는지(/ready·실패 표 수) 알린다");
  ok(ctx.h.output().includes(`되돌리기 전 배포 버전(기록만): ${LIVE_ID}`) && !/--rollback [0-9a-f]{8}-/.test(ctx.h.output()), "실패해도 이전 버전은 id 만 기록으로 적는다");
  eq(posts(ctx.fake, "/deployments"), 1, "실패해도 스스로 다시 배포하지 않는다");
  eq(ctx.fake.calls.filter((c) => c.path === "/ready").length, READY_MAX_ATTEMPTS, `/ready 는 ${READY_MAX_ATTEMPTS}번까지 다시 본다`);
  ok(recordOf(ctx.h, `rollback-${PRE_SEOUL.id}`)?.data.ready?.ok === false, "되돌리기 기록에 /ready 실패가 남는다");
}
{
  const ctx = await rollbackTo({ id: OTHER_ID, number: 345, metadata: { created_on: "2026-11-09T01:21:28Z" } }, { fakeOptions: { readySequence: ["down", "ok", "down", "ok", "ok"] } });
  eq(ctx.code, 0, "전파 중 /ready 가 섞여도 2번 연속 ok 면 통과다");
  eq(ctx.fake.calls.filter((c) => c.path === "/ready").length, 5, "첫 ok 에서 멈추지 않고 연속 ok 까지 본다");
}
{
  const ctx = await rollbackTo({ id: OTHER_ID, number: 345, metadata: { created_on: "2026-11-09T01:21:28Z" } }, { fakeOptions: { readySequence: ["ok", "down", "ok", "down", "ok", "down"] } });
  eq(ctx.code, 1, "/ready 가 번갈아 나오기만 하면 실패로 센다");
}
// V22.9.118 O-4(독립 검토 P3-4): 되돌린 버전이 직접 점검한 /ready 만 센다. 배포 전 판(V-OLD)을 알리는 응답과 인스턴스가 다시 쓴 응답(cached)은 세지 않는다.
const SEOUL_LATER = { id: OTHER_ID, number: 345, metadata: { created_on: "2026-11-09T01:21:28Z" } };
{
  const ctx = await rollbackTo(SEOUL_LATER);
  const record = recordOf(ctx.h, `rollback-${OTHER_ID}`);
  eq(ctx.code, 0, "판 확인: 되돌리기 통과");
  eq(record?.data.before?.version, "V-OLD", "되돌리기 전 /health 의 판을 기록에 남긴다");
  const order = ctx.fake.calls.map((c) => `${c.method} ${c.path}`);
  ok(order.indexOf("GET /health") >= 0 && order.indexOf("GET /health") < order.indexOf("POST /deployments"), "배포 요청 전에 /health 의 판을 한 번 읽는다");
  ok(ctx.fake.calls.filter((c) => c.path === "/health" && order.indexOf("POST /deployments") < ctx.fake.calls.indexOf(c)).every((c) => c.version === APP_VERSION), "되돌린 뒤 센 /health 는 모두 되돌린 버전의 판이다");
}
{
  const ctx = await rollbackTo(SEOUL_LATER, { fakeOptions: { readySequence: ["old", "old", "ok", "ok"] } });
  eq(ctx.code, 0, "이전 판 인스턴스의 /ready 가 섞여도 되돌린 판의 연속 ok 면 통과다");
  eq(ctx.fake.calls.filter((c) => c.path === "/ready").length, 4, "이전 판(V-OLD)의 ok 응답은 세지 않는다(예전에는 둘째에서 통과)");
  ok(recordOf(ctx.h, `rollback-${OTHER_ID}`)?.data.ready?.previous_version === 2, "기록에 이전 판 응답 수가 남는다");
}
{
  const ctx = await rollbackTo(SEOUL_LATER, { fakeOptions: { readySequence: ["ok", "old", "ok", "ok"] } });
  eq(ctx.code, 0, "이전 판 응답은 연속을 끊는다(그 뒤 연속 둘이면 통과)");
  eq(ctx.fake.calls.filter((c) => c.path === "/ready").length, 4, "이전 판 응답 뒤로 다시 둘을 센다");
}
{
  const ctx = await rollbackTo(SEOUL_LATER, { fakeOptions: { readySequence: ["ok", "cached", "ok"] } });
  eq(ctx.code, 0, "배포 요청 뒤가 아닌 점검을 다시 쓴 응답은 세지도 끊지도 않는다");
  eq(ctx.fake.calls.filter((c) => c.path === "/ready").length, 3, "배포 요청 뒤가 아닌 다시 쓴(cached) ok 는 세지 않는다(예전에는 둘째에서 통과)");
  const readyRecord = recordOf(ctx.h, `rollback-${OTHER_ID}`)?.data.ready;
  ok(readyRecord?.ok === true && readyRecord?.cached_skipped === 1, "기록에 세지 않은 다시 쓴 응답 수가 남는다");
  ok(ctx.h.sleeps.includes(READY_CACHE_WAIT_MS) && READY_CACHE_WAIT_MS > 60000, "다시 쓴 응답 뒤에는 인스턴스의 다시 쓰기(60초)가 끝날 만큼 기다렸다 다시 본다");
  eq(recordOf(ctx.h, `rollback-${OTHER_ID}`)?.data.deploy_requested_at, "2026-10-08T00:00:00.000Z", "되돌리기 기록에 배포 요청 시각(다시 쓴 응답의 기준)이 남는다");
}
{
  // 재검토 P3: 다시 쓴 /ready — 배포 요청 뒤 점검이면 ok 로 세고, ok 가 아니면 ‘준비 안 됨’, 점검 시각 칸이 없으면 예전처럼 기다린다.
  const fresh = await rollbackTo(SEOUL_LATER, { fakeOptions: { readySequence: ["ok", "fresh"] } });
  eq(fresh.code, 0, "배포 요청 뒤 점검을 다시 쓴 ok 는 센다");
  eq(fresh.fake.calls.filter((c) => c.path === "/ready").length, 2, "그 응답으로 연속 둘을 채운다(예전에는 60초 기다려 셋째)");
  ok(recordOf(fresh.h, `rollback-${OTHER_ID}`)?.data.ready?.cached_counted === 1 && !fresh.h.sleeps.includes(READY_CACHE_WAIT_MS), "기록에 센 다시 쓴 응답 수가 남고 60초를 기다리지 않는다");
  const downCached = await rollbackTo(SEOUL_LATER, { fakeOptions: { readySequence: ["ok", "cdown", "ok", "ok"] } });
  eq(downCached.code, 0, "다시 쓴 503 뒤 연속 ok 둘이면 통과");
  eq(downCached.fake.calls.filter((c) => c.path === "/ready").length, 4, "다시 쓴 503 은 연속을 끊는다(예전에는 세지도 끊지도 않아 셋째에서 통과)");
  const downRecord = recordOf(downCached.h, `rollback-${OTHER_ID}`)?.data.ready;
  ok(downRecord?.not_ok === 1 && downRecord?.cached_not_ok === 1, "다시 쓴 503 은 ‘준비 안 됨’으로 기록에 남는다");
  const onlyDown = await rollbackTo(SEOUL_LATER, { fakeOptions: { readySequence: Array(READY_MAX_ATTEMPTS).fill("cdown") } });
  ok(onlyDown.code === 1 && /DB 를 쓸 수 없는 버전일 수 있습니다/.test(onlyDown.h.output()) && /그중 다시 쓴 응답 \d+회/.test(onlyDown.h.output()), "다시 쓴 503 만 오면 준비 안 됨으로 실패를 알린다");
  const noStamp = await rollbackTo(SEOUL_LATER, { fakeOptions: { readySequence: ["ok", "nostamp", "ok"] } });
  eq(noStamp.code, 0, "점검 시각 칸이 없는 다시 쓴 ok 뒤 직접 ok 면 통과");
  ok(noStamp.fake.calls.filter((c) => c.path === "/ready").length === 3 && noStamp.h.sleeps.includes(READY_CACHE_WAIT_MS) && recordOf(noStamp.h, `rollback-${OTHER_ID}`)?.data.ready?.cached_skipped === 1, "점검 시각 칸이 없으면 세지 않고 기다렸다 다시 본다");
}
{
  const ctx = await rollbackTo(SEOUL_LATER, { fakeOptions: { readySequence: Array(READY_MAX_ATTEMPTS).fill("cached") } });
  eq(ctx.code, 1, "다시 쓴 응답만 오면 통과로 보지 않는다");
  ok(/다시 쓴 응답\(세지 않음\) \d+회/.test(ctx.h.output()) && /직접 점검한 응답을 받지 못했습니다/.test(ctx.h.output()), "다시 쓴 응답만 왔다고 알린다");
}
{
  const ctx = await rollbackTo(SEOUL_LATER, { fakeOptions: { readySequence: Array(READY_MAX_ATTEMPTS).fill("old") } });
  eq(ctx.code, 1, "이전 판의 /ready 만 오면 통과로 보지 않는다");
  ok(/배포 전 판 응답 \d+회/.test(ctx.h.output()) && /배포 전 판의 응답이 이어집니다/.test(ctx.h.output()), "이전 판 응답만 왔다고 알린다");
}
{
  // 판 이름이 배포 전과 같은 버전(설정만 바꾼 버전)은 응답으로 가릴 수 없다.
  // 재검토 P2 로 기대값을 바꿨다: 예전 ‘실패(종료 코드 1)·/ready 0번’ 은 변수·Secret 만 바꾼 버전 사이의 되돌리기에서 DB 준비 여부를 전혀 보고하지 않았다.
  const ctx = await rollbackTo(SEOUL_LATER, { fakeOptions: { healthVersion: "V-OLD" } });
  eq(ctx.code, 0, "판 이름이 같은 버전으로 되돌려도 /health 가 살아 있고 /ready 가 ok 면 통과(경고와 함께)");
  ok(/경고: 판 이름이 같아 응답만으로는 되돌린 버전인지 가릴 수 없습니다/.test(ctx.h.output()) && /배포 기록의 활성 version id 로 확인하세요/.test(ctx.h.output()), "판 이름이 같으면 경고하고 활성 version id 로 확인하라고 알린다");
  ok(ctx.h.output().includes(`배포 API 의 활성 버전은 ${OTHER_ID} 100% 로 확인했습니다`), "경고 옆에 배포 API 로 확인한 활성 version id 를 적는다");
  eq(ctx.fake.calls.filter((c) => c.path === "/health").length, 1 + HEALTH_MAX_ATTEMPTS + HEALTH_CONSECUTIVE, "/health 는 배포 전 한 번, 판으로 가린 확인, 판 제외 연속 확인만큼 부른다");
  eq(ctx.fake.calls.filter((c) => c.path === "/ready").length, READY_CONSECUTIVE, "판 제외 없이 /ready 를 연속으로 본다");
  const record = recordOf(ctx.h, `rollback-${OTHER_ID}`)?.data;
  ok(record?.warnings?.length === 1 && record?.health_version_filtered?.ok === false && record?.health_version_filtered?.previous_version === HEALTH_MAX_ATTEMPTS && record?.health?.ok === true && record?.ready?.ok === true, "기록에 경고·판으로 가린 확인(실패)·판 제외 확인·/ready 결과가 남는다");
  ok(/경고 1건/.test(ctx.h.output()) && !/--rollback [0-9a-f]{8}-/.test(ctx.h.output()), "끝 줄에도 경고를 적고, 되돌리기 명령 줄은 없다");
  eq(posts(ctx.fake, "/deployments"), 1, "스스로 다시 배포하지 않는다");
}
{
  const ctx = await rollbackTo(SEOUL_LATER, { fakeOptions: { healthVersion: "V-OLD", readyDown: true } });
  eq(ctx.code, 1, "판 이름이 같은 버전이라도 /ready 가 준비 안 됨이면 실패다");
  ok(/경고: 판 이름이 같아/.test(ctx.h.output()) && /[/]ready 가 2번 연속 ok 가 아닙니다/.test(ctx.h.output()) && /DB 를 쓸 수 없는 버전일 수 있습니다/.test(ctx.h.output()), "경고와 /ready 실패(503)를 그대로 알린다");
}
{
  const ctx = await rollbackTo(SEOUL_LATER, { fakeOptions: { healthVersion: "V-OLD", ignoreDeploy: true } });
  eq(ctx.code, 1, "배포 API 의 활성 버전이 대상이 아니면 판 이름이 같아도 실패다");
  ok(/배포 API 의 활성 버전이 \S+ 100% 가 아닙니다/.test(ctx.h.output()) && /현재 배포가 \S+ 100% 가 아닙니다/.test(ctx.h.output()), "경고에 활성 버전이 대상이 아니라고 적고 실패로 알린다");
  eq(ctx.fake.calls.filter((c) => c.path === "/ready").length, 0, "앞선 확인이 실패하면 /ready 로 넘어가지 않는다");
}
{
  // 되돌린 판이 한 번이라도 보였으면 판 이름이 같은 버전이 아니다(전파가 늦어 섞임) — 경고로 넘기지 않고 실패로 알린다.
  const mixed = ["old", ...Array.from({ length: HEALTH_MAX_ATTEMPTS }, (_, i) => (i % 2 ? "old" : "new"))];
  const ctx = await rollbackTo(SEOUL_LATER, { fakeOptions: { healthSequence: mixed } });
  eq(ctx.code, 1, "이전 판과 되돌린 판이 번갈아 나오기만 하면 실패다");
  ok(/배포 전 판의 응답이 섞여 나옵니다/.test(ctx.h.output()) && !/경고: 판 이름이 같아/.test(ctx.h.output()), "섞여 나온다고 알리고, 판 이름이 같다는 경고는 하지 않는다");
}
{
  // 지금 버전이 망가져 배포 전 /health 를 못 읽어도 되돌리기는 한다(판으로 가리지 않고 경고를 남긴다).
  const ctx = await rollbackTo(SEOUL_LATER, { fakeOptions: { healthFailFirst: true } });
  eq(ctx.code, 0, "배포 전 판을 못 읽어도 되돌린다");
  ok(/경고: 되돌리기 전 \/health 의 판을 읽지 못했습니다/.test(ctx.h.output()), "판을 못 읽었다고 경고한다");
  const record = recordOf(ctx.h, `rollback-${OTHER_ID}`);
  ok(record?.data.before?.version === null && typeof record?.data.before?.error === "string", "기록에 판을 못 읽은 것이 남는다");
}
{
  const fake = fakeCloudflare();
  const h = harness({ fake });
  eq(await runDeploy(["--promote", OTHER_ID], h.deps), 2, "업로드 기록이 없는 버전은 승격하지 않는다");
  eq(fake.calls.length, 0, "기록이 없으면 API 를 부르지 않는다");
}
for (const [label, tamper, pattern] of [
  ["업로드 뒤 소스가 바뀜", (ctx) => { const r = recordOf(ctx.h, `upload-${ctx.newId}`); ctx.h.files.set(r.path, JSON.stringify({ ...r.data, sha256: "0".repeat(64) })); }, /업로드한 소스/],
  ["업로드 뒤 HEAD 가 바뀜", (ctx) => { ctx.h.deps.git.head = () => "b".repeat(40); }, /HEAD/],
  ["업로드 뒤 대시보드에서 바인딩이 추가됨", (ctx) => { ctx.fake.versions.get(LIVE_ID).resources.bindings.push({ name: "NEW_FLAG", type: "plain_text", text: "1" }); }, /바인딩 없음: NEW_FLAG/],
  ["저장된 버전의 etag 가 바뀜", (ctx) => { ctx.fake.versions.get(ctx.newId).resources.script.etag = "tampered"; }, /etag/],
  // V22.9.76 (감사 G-4): 업로드 뒤 대시보드에서 Secret 을 바꾸면 바인딩 이름은 같은 새 버전이 배포된다.
  ["업로드 뒤 대시보드에서 Secret 을 바꿈(새 버전 배포)", (ctx) => {
    const rotated = structuredClone(ctx.fake.versions.get(LIVE_ID));
    rotated.id = "33333333-3333-4333-8333-333333333333";
    rotated.number = 352;
    ctx.fake.versions.set(rotated.id, rotated);
    ctx.fake.deployments.unshift({ id: "deployment-secret", created_on: "2026-10-21T00:00:00Z", source: "dash", strategy: "percentage", versions: [{ version_id: rotated.id, percentage: 100 }] });
  }, /업로드 뒤 현재 배포가 바뀌었습니다/],
]) {
  const ctx = await upload();
  tamper(ctx);
  eq(await runDeploy(["--promote", ctx.newId], ctx.h.deps), 1, `${label}: 승격하지 않는다`);
  eq(posts(ctx.fake, "/deployments"), 0, `${label}: 배포 요청을 보내지 않는다`);
  ok(pattern.test(ctx.h.output()), `${label}: 이유를 알린다`);
}

// ---------------------------------------------------------------------------
// 6. 승격 뒤 확인 실패 — 성공으로 세지 않고, 되돌리기 대상 id 만 기록으로 알린다(V22.9.118 O-4: 명령 줄 없음)
// ---------------------------------------------------------------------------
for (const [label, fakeOptions, harnessOptions, pattern, publicRuns] of [
  ["배포된 소스가 다름", { contentMode: "mismatch" }, {}, /SHA-256 과 같음을 확인하지 못했습니다/, 0],
  ["content/v2 가 JSON 을 돌려줌", { contentMode: "json" }, {}, /알 수 없는 content-type/, 0],
  ["/health 판이 다름", { healthVersion: "V-STALE" }, {}, /[/]health/, 0],
  ["배포가 반영되지 않음", { ignoreDeploy: true }, {}, /100% 가 아닙니다/, 0],
  ["공개 검사 실패", {}, { publicExit: 1 }, /공개 검사 실패/, 1],
]) {
  const ctx = await upload(fakeOptions, harnessOptions);
  eq(await runDeploy(["--promote", ctx.newId], ctx.h.deps), 1, `${label}: 종료 코드 1`);
  ok(pattern.test(ctx.h.output()), `${label}: 무엇이 실패했는지 알린다`);
  // V22.9.118 O-4: 예전 기대값은 실행할 수 있는 ‘--rollback <id>’ 명령 줄이었다. id 만 기록으로 적는다.
  ok(ctx.h.output().includes(`되돌리기 대상(기록만): ${LIVE_ID}`) && !/--rollback [0-9a-f]{8}-/.test(ctx.h.output()), `${label}: 되돌리기 대상 id 만 기록으로 알린다(명령 줄 없음)`);
  eq(posts(ctx.fake, "/deployments"), 1, `${label}: 스스로 되돌리거나 다시 배포하지 않는다`);
  eq(ctx.h.publicRuns.length, publicRuns, `${label}: 앞선 확인이 실패하면 공개 검사로 넘어가지 않는다`);
}
{
  const ctx = await upload({ healthVersion: "V-STALE" });
  await runDeploy(["--promote", ctx.newId], ctx.h.deps);
  eq(ctx.fake.calls.filter((c) => c.path === "/health").length, HEALTH_MAX_ATTEMPTS, `/health 는 전파 지연을 고려해 ${HEALTH_MAX_ATTEMPTS}번까지 다시 본다`);
}

// ---------------------------------------------------------------------------
// 6-1. 전파 중 /health 안정 대기 — 첫 일치가 아니라 연속 일치 뒤에 공개 검사를 한다
//      (첫 실제 승격 2026-10-09: 첫 일치 직후 공개 검사의 /health 한 번이 이전 판을 만나 115/116)
// ---------------------------------------------------------------------------
eq(`${HEALTH_CONSECUTIVE}/${HEALTH_MAX_ATTEMPTS}/${HEALTH_DELAY_MS}`, "5/40/2000", "안정 기준은 5번 연속 일치, 2초 간격 최대 40번이다");
{
  const ctx = await upload({ healthSequence: ["old", "new", "old", "new", "new", "new", "new", "new"] });
  let healthBeforePublic = null;
  ctx.h.deps.runPublicChecks = (args) => { healthBeforePublic = ctx.fake.calls.filter((c) => c.path === "/health").map((c) => c.version); ctx.h.publicRuns.push(args); return 0; };
  eq(await runDeploy(["--promote", ctx.newId], ctx.h.deps), 0, "전파 중 이전 판 응답이 섞여도 5번 연속 새 판이면 승격을 마친다");
  eq(healthBeforePublic?.length, 8, "공개 검사 전에 /health 를 8번 본다 — 2번째의 첫 일치에서 멈추지 않는다");
  ok(healthBeforePublic?.slice(-HEALTH_CONSECUTIVE).every((v) => v === APP_VERSION), "공개 검사 직전 /health 5번이 모두 새 판이다");
  const record = recordOf(ctx.h, `promote-${ctx.newId}`);
  ok(record.data.health.ok && record.data.health.consecutive === 5 && record.data.health.mismatches === 2 && record.data.health.first_match_attempt === 2, "승격 기록에 연속 횟수·불일치 횟수·첫 일치 시도가 남는다");
  ok(/5번 연속 확인 [(]시도 8회, 불일치 2회/.test(ctx.h.output()), "몇 번 만에 안정됐는지 알린다");
}
{
  // V22.9.118 재검토 반영 뒤에도 승격 경로는 그대로다(되돌리기 전용 칸·/ready 없음).
  const ctx = await upload();
  eq(await runDeploy(["--promote", ctx.newId], ctx.h.deps), 0, "승격은 예전처럼 끝난다");
  const record = recordOf(ctx.h, `promote-${ctx.newId}`)?.data;
  ok(record && !("deploy_requested_at" in record) && !("warnings" in record) && !("health_version_filtered" in record) && !("ready" in record) && !("previous_version" in record.health), "승격 기록에 되돌리기 전용 칸(배포 요청 시각·경고·판으로 가린 확인·/ready·배포 전 판 수)이 없다");
  eq(ctx.fake.calls.filter((c) => c.path === "/ready").length, 0, "승격은 /ready 를 부르지 않는다");
}
{
  const flapping = Array.from({ length: 60 }, (_, i) => (i % 2 ? "new" : "old"));
  const ctx = await upload({ healthSequence: flapping });
  eq(await runDeploy(["--promote", ctx.newId], ctx.h.deps), 1, "새 판과 이전 판이 번갈아 나오기만 하면 실패로 센다");
  eq(ctx.fake.calls.filter((c) => c.path === "/health").length, HEALTH_MAX_ATTEMPTS, `안정되지 않으면 /health 를 ${HEALTH_MAX_ATTEMPTS}번까지만 본다`);
  eq(ctx.h.publicRuns.length, 0, "안정되지 않으면 공개 검사로 넘어가지 않는다");
  // V22.9.118 O-4: 되돌리기 명령 줄 대신 id 만 기록으로 적는다.
  ok(/5번 연속/.test(ctx.h.output()) && ctx.h.output().includes(`되돌리기 대상(기록만): ${LIVE_ID}`) && !/--rollback [0-9a-f]{8}-/.test(ctx.h.output()), "안정되지 않은 이유와 되돌리기 대상 id 를 알린다(명령 줄 없음)");
}

// ---------------------------------------------------------------------------
// 7. 비교·해시 단위
// ---------------------------------------------------------------------------
{
  const version = { resources: { bindings: [{ name: "A", type: "plain_text", text: "x" }], script: { handlers: ["scheduled", "fetch"] }, script_runtime: { usage_model: "standard", compatibility_date: "2026-06-16" } } };
  const reordered = { resources: { bindings: [{ text: "x", type: "plain_text", name: "A" }], script: { handlers: ["fetch", "scheduled"] }, script_runtime: { compatibility_date: "2026-06-16", usage_model: "standard" } } };
  eq(compareVersionResources(version, reordered).length, 0, "키·handlers 순서만 다른 버전은 같다");
  eq(compareVersionResources(version, { resources: {} }).length, 4, "빈 버전과는 바인딩·런타임 두 키·handlers 가 모두 다르다");
  const dashboardRuntime = { resources: { script_runtime: { compatibility_date: "2026-06-16", usage_model: "standard" } } };
  const withFlags = (flags) => ({ resources: { script_runtime: { compatibility_date: "2026-06-16", usage_model: "standard", compatibility_flags: flags } } });
  eq(compareVersionResources(dashboardRuntime, withFlags([])).length, 0, "compatibility_flags 가 없는 것과 빈 목록은 같다(대시보드로 올린 운영 버전은 키를 생략한다)");
  eq(compareVersionResources(dashboardRuntime, withFlags(["nodejs_compat"])).join(" "), 'script_runtime.compatibility_flags: [] → ["nodejs_compat"]', "플래그가 실제로 생기면 차이로 잡는다");
  const text = await deployedScriptSha256(new Response(sourceBytes, { headers: { "content-type": "application/javascript" } }));
  eq(text.sha256, SOURCE_SHA, "content/v2 가 스크립트 본문이면 그 바이트를 해시한다");
  const html = await deployedScriptSha256(new Response("<html></html>", { headers: { "content-type": "text/html" } }));
  ok(html.error && !html.sha256, "알 수 없는 형식은 해시로 세지 않는다");
}
{
  // V22.9.123: named export 목록 단위 — 모듈에서 뽑는 규칙, 변화 설명, 비교.
  const moduleLike = { default: { fetch() {}, scheduled() {} }, zeta() {}, Alpha: class {}, FIELD: { b: 1, a: 2 }, LIMIT: 3, LABEL: "x", NOTHING: null, flag: true };
  eq(canonical(namedHandlersOfModule(moduleLike)), canonical([{ handlers: ["class"], name: "Alpha" }, { handlers: ["b", "a"], name: "FIELD" }, { handlers: ["class"], name: "zeta" }]), "함수·클래스 export 는 [\"class\"], 객체 export 는 그 열쇠(정의한 순서)이고 default·숫자·문자열·null·불리언은 적지 않는다");
  eq(canonical(namedHandlersOfModule(null)), "[]", "모듈을 읽지 못한 값에서는 빈 목록이다");
  const liveLike = { resources: { script: { named_handlers: NAMED_LIVE } } };
  const nextLike = { resources: { script: { named_handlers: NAMED_NEXT } } };
  eq(namedHandlerDelta(liveLike, { resources: { script: { named_handlers: structuredClone(NAMED_LIVE) } } }), null, "같은 목록이면 변화는 null 이다");
  eq(namedHandlerDelta({ resources: {} }, { resources: { script: {} } }), null, "목록이 없는 두 버전도 같다");
  eq(canonical(namedHandlerDelta(liveLike, nextLike)), canonical({ added: ["kakaoSaveFeedbackText"], removed: ["oldHelper"], changed: ["FIELD_LABEL"] }), "변화는 이름만 추린다");
  eq(describeNamedDelta({ added: ["a", "b"], removed: [], changed: ["c"] }), "추가 a, b · 바뀜 c", "변화 설명은 있는 칸만 적는다");
  eq(describeNamedDelta({ added: [], removed: [], changed: [] }), "순서만 다름", "이름 변화가 없으면 순서만 다르다고 적는다");
  eq(compareVersionResources(liveLike, nextLike).length, 1, "로컬 목록을 주지 않으면 export 목록의 변화는 예전처럼 차이다");
  eq(compareVersionResources(liveLike, nextLike, { localNamedHandlers: NAMED_NEXT }).length, 0, "저장된 목록 = 로컬 목록이면 차이가 아니다");
  eq(compareVersionResources(liveLike, nextLike, { localNamedHandlers: NAMED_LIVE }).length, 1, "로컬 목록이 저장된 목록과 다르면 차이다");
  eq(compareVersionResources(liveLike, nextLike, { localNamedHandlers: [] }).length, 1, "로컬 목록이 비어 있으면 차이다");
  eq(compareVersionResources(liveLike, { resources: { script: { named_handlers: [...NAMED_NEXT, { handlers: ["class"], name: "parseTransaction" }] } } }, { localNamedHandlers: NAMED_NEXT }).length, 1, "저장된 목록에 같은 이름이 두 번 있으면 차이다");
  eq(compareVersionResources(liveLike, { resources: { script: { named_handlers: [...NAMED_NEXT, null] } } }, { localNamedHandlers: NAMED_NEXT }).length, 1, "저장된 목록에 읽을 수 없는 항목이 있으면 차이다");
  eq(compareVersionResources(liveLike, { resources: { script: { named_handlers: NAMED_NEXT.map((entry) => ({ ...entry, extra: "field" })) } } }, { localNamedHandlers: NAMED_NEXT }).length, 1, "저장된 항목에 모르는 칸이 붙어 있으면 차이다(규칙이 바뀐 것이므로 사람이 본다)");
  // 독립 검토 P3-2: 저장된 칸이 배열이 아니면(알 수 없는 응답 꼴) 빈 로컬 목록과도 같지 않다.
  eq(compareVersionResources(liveLike, { resources: { script: { named_handlers: {} } } }, { localNamedHandlers: [] }).length, 1, "저장된 칸이 객체면 빈 로컬 목록과도 같지 않다");
  eq(compareVersionResources(liveLike, { resources: { script: { named_handlers: "x" } } }, { localNamedHandlers: [] }).length, 1, "저장된 칸이 글자여도 같지 않다");
  eq(compareVersionResources({ resources: {} }, { resources: { script: { named_handlers: null } } }).length, 0, "칸이 없는 것과 null 은 둘 다 빈 목록이다(예전과 같다)");
  // 독립 검토 P3-1: 거절 줄에 저장된 버전과 로컬 번들이 어디서 다른지 적는다.
  ok(compareVersionResources(liveLike, nextLike, { localNamedHandlers: NAMED_LIVE })[0].endsWith("저장된 버전의 목록이 로컬 번들의 export 목록과 다릅니다 (저장된 버전에만 kakaoSaveFeedbackText · 로컬 번들에만 oldHelper · 내용 다름 FIELD_LABEL)"), "거절 줄 끝에 저장된 버전에만·로컬 번들에만·내용 다름을 적는다");
  ok(compareVersionResources(liveLike, { resources: { script: { named_handlers: [...NAMED_NEXT, { handlers: ["class"], name: "parseTransaction" }] } } }, { localNamedHandlers: NAMED_NEXT })[0].endsWith("(이름은 같고 항목의 꼴이 다름)"), "이름은 같은데 꼴이 다르면(같은 이름 두 번 등) 그렇게 적는다");
  // 독립 검토 P2: 되돌리기 비교는 export 목록을 견주지 않고, 다른 칸은 그대로 견준다.
  eq(compareVersionResources(liveLike, nextLike, { skipNamedHandlers: true }).length, 0, "skipNamedHandlers 면 export 목록의 변화는 차이가 아니다");
  eq(compareVersionResources({ resources: { script: { handlers: ["fetch", "scheduled"], named_handlers: NAMED_LIVE } } }, { resources: { script: { handlers: ["fetch"], named_handlers: NAMED_NEXT } } }, { skipNamedHandlers: true }).join("|"), 'handlers: ["fetch","scheduled"] → ["fetch"]', "skipNamedHandlers 여도 handlers 차이는 남는다");
  // 실제 번들: 2026-11-15 에 이 규칙으로 뽑은 목록이 Cloudflare 기록(운영 120개·새 판 121개)과 항목까지 같았다.
  const bundle = await import("../src/index.js");
  const real = namedHandlersOfModule(bundle);
  ok(real.length > 100 && real.every((entry) => typeof entry.name === "string" && entry.name && entry.name !== "default" && Array.isArray(entry.handlers) && entry.handlers.length > 0), "실제 번들의 목록은 100개가 넘고 항목마다 이름과 핸들러가 있다");
  eq(new Set(real.map((entry) => entry.name)).size, real.length, "실제 번들의 이름은 겹치지 않는다");
  eq(canonical(real.map((entry) => entry.name)), canonical(real.map((entry) => entry.name).sort()), "이름 순서로 정렬돼 있다");
  eq(canonical(real.find((entry) => entry.name === "parseTransaction")?.handlers), canonical(["class"]), "실제 번들의 함수 export 는 [\"class\"] 다");
  eq(canonical(real.find((entry) => entry.name === "FIELD_LABEL")?.handlers), canonical(Object.keys(bundle.FIELD_LABEL)), "실제 번들의 객체 export 는 그 객체의 열쇠다");
  ok(real.every((entry) => ["function", "object"].includes(typeof bundle[entry.name])), "실제 번들의 숫자·문자열 export 는 목록에 없다");
  eq(canonical(await defaultDeps(root).localNamedHandlers()), canonical(real), "실행 환경의 기본 읽기(defaultDeps)가 같은 목록을 준다");
  // 독립 검토 P3-1: 이 규칙을 Cloudflare 기록과 맞춰 본 것은 함수 export 와 평범한 객체 export 뿐이다. 런타임은 클래스 인스턴스(Set·Map 등)에는
  // 원형의 메서드 이름까지 적고, 배열에는 이름을 적지 않으며, 일부 열쇠(alarm·unhandledrejection·rejectionhandled)는 뺀다고 한다(런타임 코드를
  // 읽은 것이고 API 로 확인하지는 못했다). 그런 export 가 번들에 생기면 버전이 저장된 뒤에야 업로드 대조가 막히므로 여기서 먼저 잡는다.
  const RUNTIME_DROPPED_KEYS = ["alarm", "unhandledrejection", "rejectionhandled"];
  const unverifiedExports = Object.keys(bundle).filter((name) => name !== "default").filter((name) => {
    const value = bundle[name];
    if (typeof value === "function" || value === null || typeof value !== "object") return false;
    const proto = Object.getPrototypeOf(value);
    return Array.isArray(value) || (proto !== Object.prototype && proto !== null) || Object.keys(value).some((key) => RUNTIME_DROPPED_KEYS.includes(key));
  });
  eq(unverifiedExports.join(", "), "", "번들의 named export 는 함수·평범한 객체·숫자·문자열뿐이다 — 배열·Set·Map·클래스 인스턴스나 alarm 같은 열쇠를 가진 객체를 export 하면 배포 도구가 뽑는 목록이 Cloudflare 가 적는 목록과 어긋날 수 있다(그런 값은 함수로 감싸 내보낸다)");
}

// ---------------------------------------------------------------------------
// 8. 토큰은 어디에도 남지 않는다
// ---------------------------------------------------------------------------
const leaked = everyText.map((text) => text()).filter((text) => text.includes(TOKEN));
eq(leaked.length, 0, "모든 실행의 출력과 기록 파일에 토큰이 없다");

console.log(`V22.9.32 배포 스크립트 검사 통과 (${checks} checks)`);
