#!/usr/bin/env node
// GitHub Actions 에서 앱 Worker 를 배포한다. .github/workflows/deploy.yml 만 이 파일을 부른다(쓰는 법: docs/DEPLOY_FROM_GITHUB.md).
//
//   DEPLOY_MODE=check    읽기만 한다. 아래 1~5 를 보고 끝난다.
//   DEPLOY_MODE=release  1~6 을 모두 지나면 업로드(저장) → 대조 → 승격 → 확인까지 이어서 한다. 하나라도 어긋나면 거기서 멈춘다.
//
// 업로드·대조·승격은 tools/deploy-worker-version.mjs 의 runDeploy 가 그대로 한다(그 규칙은 그 파일 머리에 있다). 여기서 더하는 것:
// 1. 돌리는 사람이 적은 판 이름·커밋 = 지금 main 의 머리 = 이 작업이 받은 코드.
// 2. main 보호 규칙이 켜져 있고, 그 커밋의 main 검사(verify.yml) 네 작업이 모두 통과했다.
// 3. 배포 환경(production)이 main 가지 하나에만 열려 있다. 없는 환경 이름으로 작업을 돌리면 GitHub 가 잠금 없는 환경을 저절로 만들므로 매번 본다.
// 4. 운영 버전 = 돌리는 사람이 적은 버전이고, 바인딩 종류·있어야 하는 변수·없어야 하는 변수·handlers 가 EXPECTED 그대로다.
// 5. 저장된 최신 버전이 운영 버전이다. 아니면 그 위는 previous_uploads 로 이어 받은 이 도구의 업로드뿐이다.
// 6. (release) 한국 시간으로 말일·1일·2일이 아니고, 매일 12:30 백업이 끝난 뒤다.
//
// 이 저장소의 실행 기록은 누구나 볼 수 있다. 그래서
// - 토큰은 시작하자마자 환경에서 지우고 이 프로세스의 메모리에만 둔다. git·공개 점검 같은 자식 프로세스는 받지 않는다.
// - 배포 도구의 기록에는 버전을 만든 계정의 이메일이 들어 있다. 디스크에 쓰지 않고 메모리에만 둔다(createRecordStore).
// - 찍는 줄은 모두 가리개(createRedactor)를 지난다. 되돌리기 명령을 비롯해 그대로 실행할 수 있는 명령은 찍지 않는다(2026-10-19 사고 뒤 규칙).
// - 스스로 되돌리지 않는다. 되돌릴지는 운영자가 정한다.
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { basename, dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "./build-worker.mjs";
import {
  DEFAULT_ORIGIN, DEFAULT_OUT_DIR, DEFAULT_SCRIPT, UsageError, canonical, checkPreconditions, createCloudflareClient, defaultDeps,
  deployedScriptSha256, inheritSourceCheck, latestVersionIdOf, liveVersionOf, readCredentials, readLocalRelease, runDeploy,
} from "./deploy-worker-version.mjs";

export const GITHUB_API = "https://api.github.com";
export const BRANCH = "main";
export const ENVIRONMENT = "production";
export const VERIFY_WORKFLOW = "verify.yml";
export const REQUIRED_CHECKS = Object.freeze([
  "verify (ubuntu-latest, present)", "verify (ubuntu-latest, absent)", "verify (windows-latest, present)", "verify (windows-latest, absent)",
]);

// 운영 버전이 갖추고 있어야 하는 것. 운영 변수를 넣거나 빼면(예: 광고를 켤 때) 다음 판의 PR 에서 이 값도 함께 고친다 — 고치기 전에는 배포가 멈춘다.
// forbidden = 켜거나 끄는 변수. 여기 있는 이름이 운영에 있으면 기능이 꺼지거나 켜진 채로 새 판이 나간다.
export const EXPECTED = Object.freeze({
  types: Object.freeze({ plain_text: 22, secret_text: 10, service: 1 }),
  required: Object.freeze(["AB_IDENTITY_LINKS_LOOKUP"]),
  forbidden: Object.freeze([
    "NOTICE_TEXT", "NOTICE_LINK", "ADS_MODE", "ADS_SLOT_CONTENT", "ADFIT_UNIT_CONTENT", "ADFIT_UNIT_SIZE", "REFUND_LINKS_ENABLED",
    "SUPPORT_KAKAOPAY_URL", "SUPPORT_BANK_ACCOUNT", "SUPPORT_TOSS_URL", "AUDIT_RETENTION_DAYS",
    "AUTH_ACCOUNT_GLOBAL_RATE_LIMIT", "DB_CALL_BUDGET", "CRON_DB_CALL_BUDGET", "KAKAO_RETURN_HINTS_DISABLED", "KAKAO_ROOM_QUIET_LOGIN",
    "ENTRY_PROGRESS_DISABLED", "KAKAO_ROOM_VIEW_DISABLED", "KAKAO_INVITE_BUTTON_DISABLED", "KAKAO_RANGE_SETTLE_DISABLED",
    "DUPLICATE_GUARD_DISABLED",
  ]),
  handlers: Object.freeze(["fetch", "route", "scheduled"]),
  namedExports: 121,
  startupLimitMs: 400,
});
const EXPECTED_BINDINGS = Object.values(EXPECTED.types).reduce((sum, count) => sum + count, 0);

export const SECRET_NAMES = Object.freeze(["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "GITHUB_TOKEN"]);
export const PUBLIC_CHECK_RETRY_MS = 30000;
export const PUBLIC_CHECK_TIMEOUT_MS = 300000;
const PREVIOUS_UPLOADS_MAX = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const RELEASE_NAME = /^V\d{1,3}\.\d{1,3}\.\d{1,4}-[A-Z0-9-]{1,60}$/;
// 배포 도구가 저장하는 버전의 설명(buildUploadMetadata 의 workers/message).
const TOOL_MESSAGE = /^V\d{1,3}\.\d{1,3}\.\d{1,4}-[A-Z0-9-]{1,60} sha256:[0-9a-f]{64}$/;

// ---------------------------------------------------------------------------
// 넣은 값과 비밀값
// ---------------------------------------------------------------------------
// 앞 실행이 저장만 하고 멈춘 버전들: <저장된 버전>:<그때의 운영 버전>:<이어받은 버전> 을 쉼표로 잇는다(앞 실행이 찍어 준 그대로).
export function parsePreviousUploads(text) {
  const parts = String(text ?? "").split(/[\s,]+/).filter(Boolean);
  if (parts.length > PREVIOUS_UPLOADS_MAX) throw new UsageError(`previous_uploads 는 ${PREVIOUS_UPLOADS_MAX}개까지 받습니다`);
  const list = parts.map((part) => {
    const ids = part.split(":");
    if (ids.length !== 3 || !ids.every((id) => UUID.test(id)) || ids[0] === ids[1] || ids[0] === ids[2]) throw new UsageError("previous_uploads 의 꼴이 다릅니다 — 앞 실행이 찍어 준 값을 그대로 넣습니다");
    return { versionId: ids[0], liveVersionId: ids[1], sourceVersionId: ids[2] };
  });
  if (new Set(list.map((item) => item.versionId)).size !== list.length) throw new UsageError("previous_uploads 에 같은 버전이 두 번 있습니다");
  return list;
}
export const formatPreviousUploads = (list) => list.map((item) => `${item.versionId}:${item.liveVersionId}:${item.sourceVersionId}`).join(",");

// 틀린 값은 그대로 되풀이해 찍지 않는다(무엇이 들어 있을지 모른다).
export function readInputs(env) {
  const text = (name) => String(env[name] ?? "").trim();
  const problems = [];
  const mode = text("DEPLOY_MODE");
  if (mode !== "check" && mode !== "release") problems.push("mode 는 check 나 release 입니다");
  const appVersion = text("DEPLOY_APP_VERSION");
  if (!RELEASE_NAME.test(appVersion)) problems.push("app_version 이 판 이름 꼴이 아닙니다(예: V22.9.999-NAME)");
  const commit = text("DEPLOY_COMMIT");
  if (!COMMIT.test(commit)) problems.push("commit 이 40자리 커밋 값이 아닙니다");
  const liveVersion = text("DEPLOY_LIVE_VERSION");
  if (liveVersion ? !UUID.test(liveVersion) : mode === "release") problems.push(liveVersion ? "live_version 이 버전 id 꼴이 아닙니다" : "release 에는 live_version(지금 운영 버전 id)이 있어야 합니다");
  const anyTime = text("DEPLOY_ALLOW_ANY_TIME");
  if (!["", "true", "false"].includes(anyTime)) problems.push("allow_any_time 은 true 나 false 입니다");
  const repository = text("GITHUB_REPOSITORY");
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) problems.push("GITHUB_REPOSITORY 가 없습니다 — 이 도구는 GitHub Actions 에서만 돌립니다");
  if (text("GITHUB_EVENT_NAME") !== "workflow_dispatch") problems.push("손으로 돌린 실행(workflow_dispatch)이 아닙니다");
  if (text("GITHUB_REF") !== `refs/heads/${BRANCH}`) problems.push(`${BRANCH} 가지에서 돌린 실행이 아닙니다`);
  if (!text("GITHUB_TRIGGERING_ACTOR") || text("GITHUB_TRIGGERING_ACTOR") !== text("GITHUB_REPOSITORY_OWNER")) problems.push("저장소 주인이 돌린 실행이 아닙니다");
  let previousUploads = [];
  try { previousUploads = parsePreviousUploads(text("DEPLOY_PREVIOUS_UPLOADS")); } catch (error) { problems.push(error.message); }
  if (problems.length) throw new UsageError(`넣은 값을 확인합니다:\n- ${problems.join("\n- ")}`);
  return { mode, appVersion, commit, liveVersion: liveVersion || null, allowAnyTime: anyTime === "true", repository, runSha: text("GITHUB_SHA"), previousUploads };
}

export function takeSecrets(env) {
  const taken = {};
  for (const name of SECRET_NAMES) {
    taken[name] = String(env[name] ?? "");
    delete env[name];
  }
  return taken;
}

// GitHub 도 등록한 비밀값을 가리지만 그것만 믿지 않는다. 그대로인 값·주소에 넣은 꼴·base64 꼴과, 비밀값이 아니어도 계정 번호 꼴(16진수 32자)·이메일을 지운다.
export function createRedactor(secrets) {
  const values = [...new Set(secrets.filter((value) => value.length >= 8)
    .flatMap((value) => [value, encodeURIComponent(value), Buffer.from(value).toString("base64").replace(/=+$/, "")]))].sort((a, b) => b.length - a.length);
  return (value) => {
    let text = String(value);
    for (const secret of values) text = text.split(secret).join("[가림]");
    return text
      .replace(/\b(Bearer|token)\s+[!-~]{8,}/gi, "$1 [가림]")
      .replace(/(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/gi, "[가림]")
      .replace(/[^\s@"'<>()[\],;:]+@[^\s@"'<>()[\],;:]+\.[^\s@"'<>()[\],;:]+/g, "[이메일]");
  };
}

// 실행 기록에 찍는 유일한 길. 서버가 보낸 글이 섞이므로 줄 머리의 :: 와 ##[ 는 GitHub 의 작업 명령으로 읽히지 않게 바꾼다.
export function createPrinter({ write, secrets, root }) {
  const redact = createRedactor(secrets);
  return (value) => {
    const text = redact(String(value).split(`${root}${sep}`).join("")).replace(/\r\n?/g, "\n").replace(/##\[/g, "# #[").replace(/^(\s*)::/gm, "$1: :");
    for (const line of text.split("\n")) write(line);
  };
}

// 배포 도구의 기록 파일을 메모리에만 둔다. 소스(src/index.js 등)는 디스크에서 읽지만, 디스크에 남은 옛 기록은 있어도 보지 않는다.
export function createRecordStore(readFile, onWrite = () => {}) {
  const files = new Map();
  return {
    exists: (path) => files.has(path),
    readFile: (path, encoding) => (files.has(path) ? files.get(path) : readFile(path, encoding)),
    writeFile: (path, data) => { files.set(path, String(data)); onWrite(basename(path), JSON.parse(String(data))); },
    mkdir: () => {},
    listDirectories: (directory) => [...new Set([...files.keys()].filter((path) => path.startsWith(directory + sep)).map((path) => path.slice(directory.length + sep.length).split(sep)[0]))].sort(),
  };
}

// ---------------------------------------------------------------------------
// 관문
// ---------------------------------------------------------------------------
// 말일·1일·2일은 앱의 예약 실행이 달을 정리하는 날이라 배포하지 않는다. 매일 12:30 백업(운영자의 PC)이 끝날 만큼 지난 뒤에만 한다 — 백업이 실제로 됐는지는
// 이 작업이 알 수 없어 돌리는 사람이 먼저 본다.
export const EARLIEST_MINUTE = 12 * 60 + 35;
export function deployWindowProblem(date) {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const day = kst.getUTCDate();
  const lastDay = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth() + 1, 0)).getUTCDate();
  if (day === lastDay || day <= 2) return `한국 시간 ${kst.getUTCMonth() + 1}월 ${day}일은 배포하지 않는 날입니다(말일·1일·2일)`;
  if (kst.getUTCHours() * 60 + kst.getUTCMinutes() < EARLIEST_MINUTE) return "한국 시간 12:35 전입니다 — 매일 12:30 백업이 끝난 뒤에 배포합니다";
  return null;
}

const describeTypes = (types) => Object.entries(types).sort(([a], [b]) => (a < b ? -1 : 1)).map(([type, count]) => `${type} ${count}`).join("·");

export function liveVersionProblems(version, expected = EXPECTED) {
  const bindings = version?.resources?.bindings;
  if (!Array.isArray(bindings) || !bindings.length) return ["운영 버전의 바인딩 목록을 읽지 못했습니다"];
  const names = bindings.map((binding) => binding?.name);
  const types = {};
  for (const binding of bindings) types[binding?.type] = (types[binding?.type] ?? 0) + 1;
  const problems = [];
  if (canonical(types) !== canonical(expected.types)) problems.push(`바인딩이 ${describeTypes(types)} 입니다(정해 둔 것: ${describeTypes(expected.types)})`);
  const missing = expected.required.filter((name) => !names.includes(name));
  if (missing.length) problems.push(`있어야 하는 변수가 없습니다: ${missing.join(", ")}`);
  const present = expected.forbidden.filter((name) => names.includes(name));
  if (present.length) problems.push(`켜거나 끄는 변수가 들어 있습니다: ${present.join(", ")}`);
  if (canonical([...(version.resources.script?.handlers ?? [])].sort()) !== canonical([...expected.handlers].sort())) problems.push("handlers 가 다릅니다");
  return problems;
}

// GET 만 한다. 5xx 와 끊긴 연결만 두 번까지 다시 읽는다. 다른 주소로 넘기는 답(redirect)은 따라가지 않는다 — 토큰이 그 주소로 가지 않게.
export function createGitHubClient({ fetch, token, repository, sleep }) {
  return {
    get: async (path) => {
      for (let attempt = 1; ; attempt += 1) {
        let failure;
        try {
          const response = await fetch(`${GITHUB_API}/repos/${repository}${path}`, {
            headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "user-agent": "malhaebook-deploy", "x-github-api-version": "2026-03-10" },
            redirect: "error", signal: AbortSignal.timeout(30000),
          });
          if (response.ok) return await response.json();
          failure = Object.assign(new Error(`GitHub GET ${path}: HTTP ${response.status}`), { status: response.status });
        } catch (error) {
          failure = Object.assign(new Error(`GitHub GET ${path}: 답을 받지 못했습니다(${error?.name ?? "Error"})`), { status: 0 });
        }
        if (attempt >= 3 || (failure.status && failure.status < 500)) throw failure;
        await sleep(2000 * attempt);
      }
    },
  };
}

function checklist() {
  const rows = [];
  return { rows, check: (ok, label, detail = "") => { rows.push({ ok: Boolean(ok), label, detail: String(detail) }); } };
}

export async function repositoryChecks({ github, commit }) {
  const { rows, check } = checklist();
  const head = (await github.get(`/git/ref/heads/${BRANCH}`))?.object?.sha;
  check(head === commit, `${BRANCH} 의 머리 = 적은 커밋`, head === commit ? commit : `지금 ${BRANCH} 은 ${COMMIT.test(String(head)) ? head : "읽지 못함"}`);

  const branch = await github.get(`/branches/${BRANCH}`);
  const required = branch?.protection?.required_status_checks;
  const contexts = Array.isArray(required?.contexts) ? required.contexts : [];
  const unprotected = REQUIRED_CHECKS.filter((name) => !contexts.includes(name));
  check(branch?.protected === true && required?.enforcement_level === "everyone" && !unprotected.length, `${BRANCH} 보호 규칙(필수 검사 넷, 관리자도 지킴)`, unprotected.length ? `필수가 아닌 검사 ${unprotected.length}개` : "");

  const runs = (await github.get(`/actions/workflows/${VERIFY_WORKFLOW}/runs?head_sha=${commit}&event=push&branch=${BRANCH}&per_page=20`))?.workflow_runs;
  const run = (Array.isArray(runs) ? runs : []).find((item) => item?.head_sha === commit && item?.event === "push" && item?.head_branch === BRANCH && Number.isInteger(item?.id));
  const jobs = run ? (await github.get(`/actions/runs/${run.id}/jobs?filter=latest&per_page=100`))?.jobs : [];
  const passed = REQUIRED_CHECKS.filter((name) => (Array.isArray(jobs) ? jobs : []).some((job) => job?.name === name && job?.status === "completed" && job?.conclusion === "success"));
  check(run?.status === "completed" && run?.conclusion === "success" && passed.length === REQUIRED_CHECKS.length, "그 커밋의 main 검사", run ? `${passed.length}/${REQUIRED_CHECKS.length} 통과(실행 ${run.id}${run.status === "completed" ? "" : ", 아직 도는 중"})` : "main 검사 기록이 없음");

  let environment = null;
  try { environment = await github.get(`/environments/${ENVIRONMENT}`); } catch (error) { if (error?.status !== 404) throw error; }
  const limited = environment?.deployment_branch_policy?.custom_branch_policies === true;
  const policies = limited ? await github.get(`/environments/${ENVIRONMENT}/deployment-branch-policies?per_page=100`) : null;
  const rules = Array.isArray(policies?.branch_policies) ? policies.branch_policies : [];
  check(policies?.total_count === 1 && rules.length === 1 && rules[0]?.name === BRANCH && rules[0]?.type === "branch", `배포 환경 ${ENVIRONMENT} 이 ${BRANCH} 가지에만 열림`, environment ? (limited ? `가지 규칙 ${rules.length}개` : "가지 규칙이 없음 — 비밀값을 지우고 환경부터 잠급니다") : "환경이 없음");
  return rows;
}

// 이 도구(이 파일이나 PC 의 배포 도구)가 저장한 버전인가. 대시보드나 Secret 바꾸기로 생긴 버전에는 이 꼴의 설명이 없다.
export function isToolUpload(version) {
  const notes = version?.annotations ?? {};
  return TOOL_MESSAGE.test(String(notes["workers/message"] ?? "")) && COMMIT.test(String(notes["workers/commit_sha"] ?? ""))
    && notes["workers/triggered_by"] === "version_upload" && version?.metadata?.source === "api";
}

// 업로드 뒤, 승격 앞에 기록을 한 번 더 본다. 배포 도구의 대조(differences)와 겹치는 것도 있지만, 바인딩 수·변수 이름·번호·내보내기 목록은 여기서만 본다.
export function uploadChecks({ record, snapshot, local, commit, liveVersionId, latest, localNamed, expected = EXPECTED }) {
  const { rows, check } = checklist();
  const total = Object.values(expected.types).reduce((sum, count) => sum + count, 0);
  const sent = Array.isArray(record?.metadata_sent?.bindings) ? record.metadata_sent.bindings : [];
  const live = Array.isArray(snapshot?.version?.resources?.bindings) ? snapshot.version.resources.bindings : [];
  const names = (list) => canonical(list.map((binding) => String(binding?.name)).sort());
  const entries = (list) => (Array.isArray(list) ? canonical(list.map(canonical).sort()) : null);
  const uploaded = record?.uploaded ?? {};
  const after = record?.inherit?.after_upload;
  const problems = liveVersionProblems(snapshot?.version, expected);
  check(record?.mode === "upload" && record?.script === DEFAULT_SCRIPT && record?.app_version === local.appVersion, "올린 판", record?.app_version);
  check(record?.sha256 === local.sha256 && record?.bytes === local.bytes, "올린 소스 = 이 커밋의 번들", `${record?.bytes} B, sha256 ${record?.sha256}`);
  check(record?.commit === commit, "올린 커밋", record?.commit);
  check(record?.live?.version_id === liveVersionId && snapshot?.version?.id === liveVersionId, "견준 버전 = 운영 버전", record?.live?.version_id);
  check(record?.inherit?.version_id === "latest" && record?.inherit?.latest_version_id === latest.id, "이어받은 버전 = 올리기 전의 최신 버전", record?.inherit?.latest_version_id);
  check(record?.read_back?.ok === true, "저장된 버전을 다시 읽음", `${record?.read_back?.attempts ?? "?"}번째`);
  check(after?.listed === true ? after.below_version_id === latest.id : after?.listed === false, "이어받은 버전 바로 위에 저장됨", after?.listed === false ? "목록에 아직 없음 — 승격할 때 다시 봄" : "");
  check(Array.isArray(record?.differences) && record.differences.length === 0, "운영 버전과 다른 곳 없음", `${record?.differences?.length ?? "?"}곳`);
  check(sent.length === total && sent.every((binding) => binding?.type === "inherit" && binding?.version_id === "latest"), "보낸 바인딩이 모두 이어받기", `${sent.length}/${total}개`);
  check(live.length === total && names(sent) === names(live), "보낸 바인딩 이름 = 운영 바인딩 이름", `${live.length}개`);
  check(!problems.length, "운영 바인딩 종류·변수·handlers", problems.join(" / ") || describeTypes(expected.types));
  check(entries(uploaded.named_handlers) !== null && entries(uploaded.named_handlers) === entries(localNamed), "저장된 버전의 내보내기 목록 = 이 번들의 목록", `${uploaded.named_handlers?.length ?? "?"}개`);
  check(uploaded.named_handlers?.length === expected.namedExports, "내보내기 수", `${uploaded.named_handlers?.length ?? "?"}개(정해 둔 것: ${expected.namedExports}개)`);
  check(UUID.test(String(uploaded.version_id)) && uploaded.version_id !== liveVersionId && uploaded.version_id !== latest.id, "새 버전 id", uploaded.version_id);
  check(Number.isInteger(uploaded.number) && uploaded.number === latest.number + 1, "새 버전 번호 = 바로 다음 번호", `#${uploaded.number}`);
  check(typeof uploaded.startup_time_ms === "number" && uploaded.startup_time_ms < expected.startupLimitMs, "시작 시간", `${uploaded.startup_time_ms} ms(한도 ${expected.startupLimitMs} ms)`);
  return rows;
}

// ---------------------------------------------------------------------------
// 실행
// ---------------------------------------------------------------------------
const passedOf = (rows) => rows.filter((row) => row.ok).length;
const kstText = (value) => {
  const time = Date.parse(String(value ?? "").replace(/(\.\d{3})\d+/, "$1"));
  return Number.isFinite(time) ? `${new Date(time + 9 * 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ")} KST` : "시각을 읽지 못함";
};

// 배포 도구가 찍는 글은 PC 에서 쓰는 사람에게 하는 말이다. 공개 기록에는 실행할 수 있는 명령을 남기지 않고, 여기서는 남지 않는 기록 파일의 자리도 적지 않는다.
// 되돌리기 대상은 끝에 한 번만 적는다.
export function publicToolText(text) {
  return String(text).split("\n").filter((line) => !/^(승인 후 승격|되돌리기 대상\(기록만\)|기록): /.test(line)).join("\n")
    .replace(/node tools\/deploy-worker-version\.mjs[^)\n]*/g, "이 배포 작업").replace(/\(--promote[^)\n]*\)/g, "").replace(/ 기록: [^\n]*\.json(?=\n|$)/g, "").replace(/이전 판 폴더 [^)\n]*?\.json/g, "앞 실행이 저장한 것");
}

async function run({ deps, secrets, say, result }) {
  const inputs = readInputs(deps.env);
  Object.assign(result, { mode: inputs.mode, app_version: inputs.appVersion, commit: inputs.commit, previousUploads: inputs.previousUploads });
  if (!secrets.CLOUDFLARE_API_TOKEN || !secrets.CLOUDFLARE_ACCOUNT_ID) throw new UsageError(`배포 환경 ${ENVIRONMENT} 에 CLOUDFLARE_API_TOKEN 이나 CLOUDFLARE_ACCOUNT_ID 가 없습니다(docs/DEPLOY_FROM_GITHUB.md 의 ‘처음 한 번’)`);
  if (!secrets.GITHUB_TOKEN) throw new UsageError("GITHUB_TOKEN 이 없습니다");
  const credentials = { CLOUDFLARE_API_TOKEN: secrets.CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID: secrets.CLOUDFLARE_ACCOUNT_ID };
  const { token, accountId } = readCredentials(credentials);
  const github = createGitHubClient({ fetch: deps.fetch, token: secrets.GITHUB_TOKEN, repository: inputs.repository, sleep: deps.sleep });
  const client = createCloudflareClient({ fetch: deps.fetch, token, accountId, script: DEFAULT_SCRIPT });
  const show = (title, rows) => {
    say(`\n${title} — ${passedOf(rows)}/${rows.length}`);
    for (const row of rows) say(`  ${row.ok ? "통과" : "실패"}  ${row.label}${row.detail ? ` — ${row.detail}` : ""}`);
    result.checks.push(...rows);
    return rows.every((row) => row.ok);
  };

  say(`${inputs.mode === "release" ? "배포(업로드·대조·승격·확인)" : "읽기만(아무것도 바꾸지 않음)"}: ${inputs.appVersion} · ${inputs.commit}`);

  // 받은 코드
  const local = readLocalRelease(deps.root, deps.readFile);
  const head = deps.git.head();
  Object.assign(result, { bundle_bytes: local.bytes, bundle_sha256: local.sha256 });
  const code = checklist();
  code.check(head === inputs.commit && inputs.runSha === inputs.commit, "받은 코드 = 적은 커밋", head);
  code.check(local.appVersion === inputs.appVersion, "코드의 판 이름 = 적은 판 이름", local.appVersion);
  const broken = checkPreconditions({ trackedChanges: deps.git.trackedChanges(), local, builtSha256: sha256(deps.build().text) });
  code.check(!broken.length, "번들 = 모듈을 이은 것, 판 이름 셋이 같음", broken.join(" / ") || `${local.bytes} B, sha256 ${local.sha256}`);
  let ready = show("받은 코드", code.rows);

  ready = show("저장소", await repositoryChecks({ github, commit: inputs.commit })) && ready;

  // 운영 — 읽기만
  const production = checklist();
  const live = liveVersionOf(await client.listDeployments());
  const liveVersion = await client.getVersion(live.versionId);
  Object.assign(result, { previous_version_id: live.versionId, previous_version_number: liveVersion?.number ?? null });
  if (inputs.liveVersion) production.check(live.versionId === inputs.liveVersion, "운영 버전 = 적은 버전", live.versionId);
  else say(`\n운영 버전: ${live.versionId}`);
  const problems = liveVersionProblems(liveVersion);
  production.check(!problems.length, "운영 바인딩 종류·변수·handlers", problems.join(" / ") || `${EXPECTED_BINDINGS}개(${describeTypes(EXPECTED.types)})`);

  // 최신 것부터 10개. 이어 받을 수 있는 업로드는 다섯까지라 운영 버전이 그 안에 없으면 아래 확인에서 멈춘다.
  const items = await client.listVersions();
  const latestId = latestVersionIdOf(items);
  const above = items.slice(0, Math.max(0, items.findIndex((item) => item?.id === live.versionId))).map((item) => item?.id);
  const priorRecords = new Map();
  for (const item of inputs.previousUploads) {
    const genuine = above.includes(item.versionId) && isToolUpload(await client.getVersion(item.versionId));
    production.check(genuine, "이어 받은 업로드 = 운영 버전 위에 이 도구가 저장한 버전", item.versionId);
    // 이 기록은 ‘최신 버전이 무엇에서 이어받았는지’ 를 보는 데만 쓴다. 대조한 기록이 아니므로 배포 도구가 이 버전의 승격을 거부한다.
    if (genuine) priorRecords.set(item.versionId, {
      mode: "upload", script: DEFAULT_SCRIPT, app_version: null, live: { version_id: item.liveVersionId }, inherit: { version_id: "latest", latest_version_id: item.sourceVersionId },
      uploaded: { version_id: item.versionId }, differences: ["앞 실행이 찍은 값으로 만든 기록 — 승격할 수 없음"], read_back: { ok: false },
    });
  }
  const source = inheritSourceCheck({ liveVersionId: live.versionId, items, recordOf: (id) => priorRecords.get(id) ?? null, script: DEFAULT_SCRIPT });
  production.check(source.ok, "최신 저장 버전에서 이어받아도 됨", source.ok ? (source.basis === "live" ? "최신 = 운영 버전" : `운영 버전 위 업로드 ${source.chain.length}개를 이어 받음`) : source.reason);

  const running = await deployedScriptSha256(await client.getContent());
  const sameCode = running.sha256 === local.sha256;
  result.already_live = sameCode;
  production.check(Boolean(running.sha256) && !(sameCode && inputs.mode === "release"), "운영 중인 소스를 읽음", running.sha256 ? (sameCode ? "이 커밋의 번들이 이미 운영 중" : `지금 운영 sha256 ${running.sha256}`) : running.error);
  ready = show("운영(읽기만)", production.rows) && ready;

  const windowProblem = deployWindowProblem(deps.now());
  // 배포 도구가 승격 뒤에 부르고, 읽기만 하는 실행도 같은 코드가 운영 중이면 부른다(GitHub 의 컴퓨터에서 공개 주소가 모두 열리는지 미리 보는 길).
  const runPublicChecks = ({ origin, appVersion }) => {
    for (let attempt = 1; ; attempt += 1) {
      const { status, output } = deps.publicCheck({ origin, appVersion });
      for (const line of String(output).split(/\r?\n/)) if (line.trim()) say(`  ${line}`);
      result.public_checks = String(output).match(/Deployment check: (\d+\/\d+) passed/)?.[1] ?? null;
      if (status === 0 || attempt >= 2) return status === 0 ? 0 : 1;
      say(`  공개 점검이 떨어졌습니다. 한 요청이 늦은 것일 수 있어 ${PUBLIC_CHECK_RETRY_MS / 1000}초 뒤 한 번 더 봅니다.`);
      deps.pause(PUBLIC_CHECK_RETRY_MS);
    }
  };
  if (inputs.mode === "check") {
    if (sameCode) {
      say("\n공개 점검 — 같은 코드가 운영 중이라 배포 뒤에 하는 점검을 미리 돌려 봅니다.");
      const open = runPublicChecks({ origin: DEFAULT_ORIGIN, appVersion: local.appVersion }) === 0;
      result.checks.push({ ok: open, label: "공개 점검", detail: result.public_checks ?? "끝나지 않음" });
      ready = open && ready;
    }
    say(windowProblem ? `\n지금 release 로 돌리면 시각에서 멈춥니다: ${windowProblem}` : "\n지금은 배포할 수 있는 날과 시각입니다.");
    say(ready ? "\n모두 통과했습니다. 읽기만 했고 아무것도 바꾸지 않았습니다." : "\n통과하지 못한 것이 있습니다. 읽기만 했고 아무것도 바꾸지 않았습니다.");
    return ready ? 0 : 1;
  }
  const timing = checklist();
  timing.check(!windowProblem || inputs.allowAnyTime, "배포할 수 있는 날과 시각", windowProblem ? `${windowProblem}${inputs.allowAnyTime ? " — 운영자가 넘기기로 함" : ""}` : kstText(deps.now().toISOString()));
  ready = show("시각", timing.rows) && ready;
  if (!ready) return 1;

  // 업로드(저장만) → 배포 도구의 대조 → 기록 대조
  let uploadRecord = null;
  let promoteRecord = null;
  let snapshot = null;
  const store = createRecordStore(deps.readFile, (name, data) => {
    if (name.startsWith("live-")) snapshot = data;
    if (name.startsWith("promote-")) promoteRecord = data;
    if (!name.startsWith("upload-") || priorRecords.has(data.uploaded?.version_id)) return;
    const first = uploadRecord === null;
    uploadRecord = data;
    if (first) noteSaved(data.uploaded.version_id, data.uploaded.number);
  });
  // 저장된 바로 뒤에 찍는다 — 이 실행이 여기서 끊겨도 다음 실행이 이어 갈 수 있게.
  const noteSaved = (versionId, number) => {
    Object.assign(result, { state: "saved", version_id: versionId, version_number: number ?? null });
    result.previousUploads = [...inputs.previousUploads, { versionId, liveVersionId: live.versionId, sourceVersionId: latestId }];
    say(`저장된 버전 ${versionId}(번호 ${number ?? "?"}) — 아직 운영이 아닙니다. 여기서 멈추면 다음 실행의 previous_uploads 에 넣을 값: ${formatPreviousUploads(result.previousUploads)}`);
  };
  for (const [versionId, record] of priorRecords) store.writeFile(resolve(deps.root, DEFAULT_OUT_DIR, "previous-uploads", `upload-${versionId}.json`), `${JSON.stringify(record)}\n`);
  const sayTool = (line) => { const text = publicToolText(line); if (text.trim()) say(`  ${text.replace(/\n/g, "\n  ")}`); };
  const toolDeps = {
    root: deps.root, env: credentials, fetch: deps.fetch, git: deps.git, build: deps.build, localNamedHandlers: deps.localNamedHandlers, now: deps.now, sleep: deps.sleep,
    log: sayTool, error: sayTool, ...store, runPublicChecks,
  };

  say("\n업로드 — 저장만 하고 운영은 바꾸지 않습니다.");
  const uploadExit = await runDeploy([], toolDeps);
  if (!uploadRecord) {
    // 저장 요청의 답을 받지 못했으면(시간 초과 등) 버전이 저장됐는지 모른다. 목록의 맨 위를 한 번 본다.
    const [top, below] = (await client.listVersions()) ?? [];
    if (top?.id && top.id !== latestId) {
      const version = await client.getVersion(top.id);
      const mine = isToolUpload(version) && version.annotations["workers/message"] === `${local.appVersion} sha256:${local.sha256}` && version.annotations["workers/commit_sha"] === inputs.commit && below?.id === latestId;
      if (mine) noteSaved(top.id, top.number);
      else say(`저장 버전 목록의 맨 위가 ${top.id} 로 바뀌었습니다 — 이 실행이 저장한 버전이 아닙니다. Cloudflare 화면에서 무엇인지 확인합니다.`);
    }
    return 1;
  }
  const latest = items.find((item) => item?.id === latestId);
  let localNamed = null;
  try { localNamed = await deps.localNamedHandlers(); } catch (error) { say(`이 번들의 내보내기 목록을 읽지 못했습니다(${error?.name ?? "Error"}).`); }
  const matched = show("저장된 버전 대조", uploadChecks({ record: uploadRecord, snapshot, local, commit: inputs.commit, liveVersionId: live.versionId, latest, localNamed }));
  if (uploadExit !== 0 || !matched) return 1;
  const lateProblem = inputs.allowAnyTime ? null : deployWindowProblem(deps.now());
  if (lateProblem) { say(`\n승격하지 않습니다 — ${lateProblem}.`); return 1; }

  say("\n승격 — 저장된 버전을 운영으로 바꿉니다.");
  const versionId = uploadRecord.uploaded.version_id;
  result.state = "unknown";
  const promoteExit = await runDeploy(["--promote", versionId], toolDeps);
  result.deployment_id = promoteRecord?.deployment_id ?? null;
  try {
    const deployments = await client.listDeployments();
    const active = liveVersionOf(deployments);
    result.state = active.versionId === versionId ? "promoted" : "saved";
    if (result.state === "promoted") Object.assign(result, { deployment_id: active.deploymentId, promoted_at: kstText(deployments[0]?.created_on) });
  } catch (error) {
    say(`지금 운영 버전을 읽지 못했습니다: ${error?.message ?? String(error)}`);
  }
  return promoteExit === 0 && result.state === "promoted" ? 0 : 1;
}

const RESULT_KEYS = ["mode", "state", "app_version", "commit", "bundle_bytes", "bundle_sha256", "previous_version_id", "previous_version_number", "version_id", "version_number", "deployment_id", "promoted_at", "public_checks", "already_live"];

export function describeOutcome(result, exitCode) {
  if (result.mode === "check") return exitCode === 0 ? "확인 끝 — 읽기만 했습니다." : "확인에서 떨어진 것이 있습니다 — 읽기만 했고 아무것도 바꾸지 않았습니다.";
  if (result.state === "promoted") {
    return exitCode === 0 ? "배포했습니다. 소스 해시·/health·공개 점검까지 확인했습니다."
      : "배포는 됐지만 그 뒤 확인이 하나 이상 떨어졌습니다. 스스로 되돌리지 않습니다 — 떨어진 주소를 직접 열어 보고 운영자가 정합니다.";
  }
  if (result.state === "saved") return `운영은 바뀌지 않았습니다. 버전 ${result.version_id} 은 저장만 됐고 승격하지 않습니다. 다시 돌릴 때 previous_uploads 에 넣을 값: ${formatPreviousUploads(result.previousUploads)}`;
  if (result.state === "unknown") return "승격 요청을 보냈지만 지금 운영 버전을 읽지 못했습니다. 다시 돌리기 전에 Cloudflare 화면에서 운영 버전을 확인합니다.";
  return "아무것도 올리지 않았습니다. 운영은 그대로입니다.";
}

export function summaryMarkdown(result, exitCode) {
  const failed = result.checks.filter((row) => !row.ok);
  const cell = (value) => String(value).replace(/[|\r\n]/g, " ");
  const rows = [
    ["판", result.app_version], ["커밋", result.commit], ["번들", result.bundle_sha256 && `${result.bundle_bytes} B · sha256 ${result.bundle_sha256}`],
    ["새 버전", result.version_id && `${result.version_id} (#${result.version_number ?? "?"})`], ["배포", result.deployment_id && `${result.deployment_id}${result.promoted_at ? ` · ${result.promoted_at}` : ""}`],
    [result.state === "promoted" ? "되돌리기 대상(기록만)" : "운영 버전", result.previous_version_id && `${result.previous_version_id} (#${result.previous_version_number ?? "?"})`],
    ["확인", `${passedOf(result.checks)}/${result.checks.length}`], ["공개 점검", result.public_checks],
  ].filter(([, value]) => value);
  return [
    `## ${exitCode === 0 ? "통과" : "멈춤"} — ${result.mode === "check" ? "읽기만" : "배포"}`, "", describeOutcome(result, exitCode), "",
    "| | |", "|---|---|", ...rows.map(([label, value]) => `| ${label} | ${cell(value)} |`), "",
    ...(failed.length ? ["떨어진 확인:", "", ...failed.map((row) => `- ${cell(row.label)}${row.detail ? ` — ${cell(row.detail)}` : ""}`), ""] : []),
  ].join("\n");
}

// 끝 값: 0 됨, 1 멈췄거나 확인이 떨어짐, 2 넣은 값·비밀값이 없거나 꼴이 다름.
export async function deployFromGitHub(deps) {
  const secrets = takeSecrets(deps.env);
  const say = createPrinter({ write: deps.write, secrets: Object.values(secrets), root: deps.root });
  const result = { mode: null, state: "unchanged", checks: [], previousUploads: [] };
  let exitCode;
  try {
    exitCode = await run({ deps, secrets, say, result });
  } catch (error) {
    exitCode = error instanceof UsageError ? 2 : 1;
    const reason = error?.message ?? String(error);
    say(`\n멈춤: ${reason}`);
    result.checks.push({ ok: false, label: "멈춘 까닭", detail: reason });
  }
  say(`\n${describeOutcome(result, exitCode)}`);
  if (result.state === "promoted") say(`되돌리기 대상(기록만): ${result.previous_version_id}`);
  say(`결과 ${JSON.stringify(Object.fromEntries(RESULT_KEYS.filter((key) => result[key] !== null).map((key) => [key, result[key]])))}`);
  const redact = createRedactor(Object.values(secrets));
  try { deps.appendSummary(redact(summaryMarkdown(result, exitCode))); } catch (error) { say(`실행 화면의 요약을 쓰지 못했습니다(${error?.name ?? "Error"}).`); }
  return exitCode;
}

// 공개 점검은 공개 주소만 읽는 자식 프로세스다. 꼭 있어야 하는 환경 값만 넘기고, 찍는 글은 받아서 가리개를 지나 찍는다.
export function publicCheckProcess({ root, env, spawn = spawnSync }) {
  return ({ origin, appVersion }) => {
    const childEnv = Object.fromEntries(["PATH", "HOME"].filter((name) => env[name] !== undefined).map((name) => [name, env[name]]));
    const child = spawn(process.execPath, [resolve(root, "tools/verify-deployment-v22920.mjs"), "--origin", origin, "--version", appVersion], { cwd: root, env: childEnv, encoding: "utf8", timeout: PUBLIC_CHECK_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 });
    return { status: child.status ?? 1, output: `${child.stdout ?? ""}${child.stderr ?? ""}` };
  };
}
export function pauseSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function actionsDeps(root) {
  const base = defaultDeps(root);
  return {
    root, env: process.env, fetch: base.fetch, git: base.git, build: base.build, localNamedHandlers: base.localNamedHandlers, readFile: base.readFile, now: base.now, sleep: base.sleep,
    pause: pauseSync, publicCheck: publicCheckProcess({ root, env: process.env }),
    write: (line) => console.log(line),
    appendSummary: (text) => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`); },
  };
}

// 스크립트로 돌릴 때만 움직인다. 검사는 이 파일을 읽어 들여 가짜 주소로 돌린다.
const self = fileURLToPath(import.meta.url);
if (resolve(process.argv[1] ?? ".").toLowerCase() === self.toLowerCase()) {
  process.exitCode = await deployFromGitHub(actionsDeps(resolve(dirname(self), "..")));
}
