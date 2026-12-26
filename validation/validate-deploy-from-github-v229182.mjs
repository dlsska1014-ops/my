// GitHub 배포 작업(.github/workflows/deploy.yml + tools/deploy-from-github.mjs)을 가짜 GitHub·Cloudflare 로 검증한다.
//
// 이 저장소는 공개이고 이 작업은 운영 Worker 를 바꿀 수 있는 토큰을 받는다. 실제 주소를 부르지 않고 다음을 고정한다.
//   - 워크플로: 손으로만 돌리고, 토큰은 main 에만 열린 배포 환경에서 마지막 걸음 하나만 받으며, 액션은 GitHub 이 만든 둘을 커밋 값으로 고정한다.
//     캐시·아티팩트·npm 설치가 없고 넣은 값은 run 줄에 바로 들어가지 않는다. 다른 워크플로는 이 환경도 Cloudflare 비밀값도 쓰지 않는다.
//   - 관문: main 의 머리·main 보호 규칙·main 검사 네 작업·배포 환경의 가지 규칙·운영 버전·바인딩·변수·날짜 가운데 하나라도 어긋나면 쓰기 요청이 하나도 없다.
//   - mode=check 는 읽기만 한다.
//   - 쓰기는 저장 한 번과 승격 한 번뿐이고, 저마다 바로 앞에서 다시 읽어 운영이나 저장 버전이 바뀌었으면 보내지 않는다. 그 틈에 끼어든 배포를 덮으면 성공으로 끝나지 않는다.
//   - 답이 오지 않거나 목록이 늦어도 ‘바꾸지 않았다’ 고 잘못 말하지 않는다(가짜 서버가 처리·답·목록에 보이는 때를 따로 조절한다).
//   - 보낸 저장과 승격은 붙여 둔 꼬리표로만 제 것으로 본다. 같은 판·같은 번들을 같은 때에 다른 곳에서 올려도 섞이지 않는다.
//   - 업로드 뒤 대조가 하나라도 어긋나면 승격하지 않는다. 저장만 된 버전 위에는 그 꼬리표와 GitHub 의 실행 기록으로 이 작업의 앞 실행이 저장한 것임을 확인할 때만 올린다.
//   - 승격 뒤의 확인까지 끝낼 시간이 모자라면 저장도 승격도 시작하지 않는다(가짜 시계가 기다린 만큼 간다).
//   - 승격 뒤 확인이 떨어져도 스스로 되돌리지 않는다.
//   - 토큰·계정 번호·이메일·서버의 오류 글·실행할 수 있는 명령이 출력과 요약에 없고, 자식 프로세스는 토큰을 받지 않으며, 기록 파일을 디스크에 쓰지 않는다.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sha256 } from "../tools/build-worker.mjs";
import { API_BASE, HEALTH_DELAY_MS, HEALTH_MAX_ATTEMPTS, READ_BACK_DELAYS_MS, UsageError, VERSION_LIST_MAX_PAGES, namedHandlersOfModule } from "../tools/deploy-worker-version.mjs";
import {
  BRANCH, DEPLOY_WORKFLOW, ENVIRONMENT, EXPECTED, LOOK_AGAIN_MS, PROMOTE_TIMEOUT_MS, PROMOTE_WITHIN_MS, PUBLIC_CHECK_RETRY_MS, PUBLIC_CHECK_TIMEOUT_MS, REQUIRED_CHECKS, SECRET_NAMES,
  createPrinter, createProductionGate, createRecordStore, createRedactor, deployFromGitHub, deployWindowProblem, describeOutcome, isToolUpload, liveVersionProblems, pauseSync,
  publicCheckProcess, publicToolText, readInputs, savedByThisWorkflow, summaryMarkdown, takeSecrets, uploadChecks,
} from "../tools/deploy-from-github.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };
const throwsLike = (fn, pattern, message) => { assert.throws(fn, pattern, message); checks += 1; };

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8").replace(/\r\n/g, "\n");

// ---------------------------------------------------------------------------
// 1. 워크플로 파일
// ---------------------------------------------------------------------------
const withoutComments = (text) => text.split("\n").filter((line) => !/^\s*#/.test(line)).map((line) => line.replace(/\s+#\s.*$/, "")).join("\n");
const workflow = withoutComments(read(".github/workflows/deploy.yml"));
const lines = workflow.split("\n").filter((line) => line.trim());
// 들여쓰기만으로 덩어리를 뗀다(이 파일은 두 칸씩 들여 쓴다).
const blockOf = (header) => {
  const at = lines.findIndex((line) => line === header);
  assert.ok(at >= 0, `워크플로에 ${header.trim()} 가 있다`);
  const indent = header.search(/\S/);
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((line) => line.search(/\S/) <= indent);
  return end < 0 ? rest : rest.slice(0, end);
};
const keysAt = (block, indent) => block.filter((line) => line.search(/\S/) === indent && !line.trim().startsWith("- ")).map((line) => line.trim().split(":")[0]);

eq(keysAt(lines, 0), ["name", "run-name", "on", "permissions", "concurrency", "jobs"], "워크플로의 맨 위 칸은 여섯뿐이다(env·defaults 없음)");
ok(lines.includes("run-name: ${{ inputs.mode }} ${{ inputs.app_version }}"), "실행 이름이 ‘release <판 이름>’ 이다 — 도구가 앞 실행의 이름과 견준다");
eq(DEPLOY_WORKFLOW, "deploy.yml", "도구가 앞 실행과 견주는 워크플로가 이 파일이다");
eq(keysAt(blockOf("on:"), 2), ["workflow_dispatch"], "방아쇠는 손으로 돌리기 하나다");
ok(!/pull_request|workflow_run|workflow_call|repository_dispatch|schedule|\bpush\b|issue_comment/.test(workflow), "다른 방아쇠의 이름이 없다");
ok(lines.includes("permissions: {}"), "워크플로의 기본 권한은 비어 있다");
eq(keysAt(blockOf("jobs:"), 2), ["deploy"], "작업은 하나다");
eq(keysAt(blockOf("  deploy:"), 4), ["if", "runs-on", "timeout-minutes", "permissions", "environment", "steps"], "작업의 칸은 여섯뿐이다(outputs·env·container·services·strategy 없음)");
ok(lines.includes(`    if: github.ref == 'refs/heads/${BRANCH}' && github.triggering_actor == github.repository_owner`), "main 가지에서 저장소 주인이 돌릴 때만 시작한다");
eq(blockOf("    permissions:").map((line) => line.trim()), ["contents: read", "actions: read"], "작업의 권한은 읽기 둘이다");
eq(blockOf("    environment:").map((line) => line.trim()), [`name: ${ENVIRONMENT}`, "deployment: ${{ inputs.mode == 'release' }}"], "토큰은 배포 환경에서 받고, 읽기만 하는 실행은 배포 기록을 만들지 않는다");
eq(blockOf("concurrency:").map((line) => line.trim()), ["group: deploy-${{ inputs.mode }}", "cancel-in-progress: false"], "release 는 한 번에 하나만 돌고 끊기지 않으며, 읽기만 하는 실행이 기다리는 release 를 밀어내지 않는다");
{
  const sum = (list) => list.reduce((total, ms) => total + ms, 0);
  // 승격을 가장 늦게 시작하고 그 뒤의 요청이 저마다 한도까지 걸려도 작업의 시간 한도 안에 끝나야 한다. 준비 걸음(코드 받기·Node)에 3분을 둔다.
  const toolText = read("tools/deploy-worker-version.mjs");
  const [READ, CONTENT, HEALTH] = [30000, 60000, 15000];
  ok(toolText.includes(`timeoutMs = ${READ}, raw = false`) && toolText.includes(`"/content/v2", { raw: true, timeoutMs: ${CONTENT} }`) && toolText.includes(`AbortSignal.timeout(${HEALTH}) `), "배포 도구의 요청 한도가 이 셈에 쓴 값과 같다");
  const longest = 180000 + PROMOTE_WITHIN_MS
    + (3 + VERSION_LIST_MAX_PAGES + 1) * READ + PROMOTE_TIMEOUT_MS   // 승격 도구의 읽기(배포 목록·두 버전·버전 목록의 모든 쪽), 관문의 다시 읽기(한꺼번에 둘), 승격
    + READ + CONTENT + HEALTH_MAX_ATTEMPTS * (HEALTH + HEALTH_DELAY_MS) + 2 * PUBLIC_CHECK_TIMEOUT_MS + PUBLIC_CHECK_RETRY_MS   // 승격 뒤 배포 도구의 확인
    + LOOK_AGAIN_MS.length * READ + sum(LOOK_AGAIN_MS);   // 배포 목록에서 앞뒤 보기
  const limit = Number(workflow.match(/timeout-minutes: (\d+)/)?.[1]) * 60000;
  ok(limit >= longest && limit <= 3600000, "승격 뒤의 확인이 가장 오래 걸려도 시간 한도 안에 끝나고, 한도는 한 시간을 넘지 않는다");
  ok(PROMOTE_WITHIN_MS >= sum(READ_BACK_DELAYS_MS) + 180000, "저장한 버전이 가장 늦게(5분) 읽혀도 승격할 시간이 남는다");
}
const uses = lines.filter((line) => /\buses:/.test(line)).map((line) => line.trim().replace(/^- /, ""));
eq(uses, ["uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1", "uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020"], "액션은 GitHub 이 만든 둘이고 커밋 값으로 고정돼 있다");
ok(workflow.includes("          persist-credentials: false"), "받은 코드 폴더에 GitHub 토큰을 남기지 않는다");
ok(workflow.includes("          package-manager-cache: false"), "npm 캐시를 저절로 켜지 않는다");
ok(!/\bcache:|actions\/cache|artifact|\bnpm\b|\bnpx\b|\bcurl\b|\bwget\b|GITHUB_ENV|GITHUB_OUTPUT|GITHUB_PATH/.test(workflow.replace("package-manager-cache: false", "")), "캐시·아티팩트·설치·내려받기가 없다");
eq(lines.filter((line) => /\brun:/.test(line)).map((line) => line.trim()), ["run: node tools/deploy-from-github.mjs"], "실행하는 줄은 하나다");
const steps = blockOf("    steps:").map((line) => line.slice(6));
eq(steps.slice(0, steps.indexOf("  env:")), [
  "- name: Check out repository", "  uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1", "  with:", "    persist-credentials: false",
  "- name: Set up Node.js", "  uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020", "  with:", "    node-version: \"22\"", "    package-manager-cache: false",
  "- name: Check and deploy",
], "걸음은 코드 받기·Node 준비·배포 셋이고 그 밖의 칸이 없다");
const stepEnv = blockOf("        env:").map((line) => line.trim());
eq(stepEnv, [
  "DEPLOY_MODE: ${{ inputs.mode }}", "DEPLOY_APP_VERSION: ${{ inputs.app_version }}", "DEPLOY_COMMIT: ${{ inputs.commit }}", "DEPLOY_LIVE_VERSION: ${{ inputs.live_version }}",
  "DEPLOY_ALLOW_ANY_TIME: ${{ inputs.allow_any_time }}", "GITHUB_TOKEN: ${{ github.token }}",
  "CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}", "CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}",
], "마지막 걸음의 env 가 넣은 값 다섯과 비밀값 셋을 넘긴다");
eq((workflow.match(/\$\{\{/g) ?? []).length, stepEnv.length + 4, "식은 그 env 와 실행 이름(둘)·묶음·deployment 칸에만 있다(run 줄에 없음)");
eq((workflow.match(/secrets\./g) ?? []).length, 2, "비밀값은 둘뿐이고 한 번씩만 쓴다");
eq(keysAt(blockOf("    inputs:"), 6), ["mode", "app_version", "commit", "live_version", "allow_any_time"], "넣는 칸은 다섯이다");
for (const [name, shape, message] of [
  ["mode", ["required: true", "type: choice", "options: [check, release]", "default: check"], "아무것도 고르지 않으면 읽기만 한다"],
  ["app_version", ["required: true", "type: string"], "판 이름은 꼭 넣는다"], ["commit", ["required: true", "type: string"], "커밋은 꼭 넣는다"],
  ["live_version", ["required: false", "type: string"], "운영 버전 id 는 도구가 release 에서만 꼭 받는다"],
  ["allow_any_time", ["required: false", "type: boolean", "default: false"], "날짜 넘기기는 꺼져 있다"],
]) {
  const [first, ...rest] = blockOf(`      ${name}:`).map((line) => line.trim());
  ok(/^description: \S/.test(first), `${name} 칸에 설명이 있다`);
  eq(rest, shape, message);
}
eq(SECRET_NAMES.filter((name) => !stepEnv.some((line) => line.startsWith(`${name}:`))), [], "도구가 지우는 비밀값 이름이 모두 워크플로가 넘기는 이름이다");
for (const file of readdirSync(resolve(root, ".github/workflows")).filter((name) => name !== "deploy.yml")) {
  const other = withoutComments(read(`.github/workflows/${file}`));
  ok(!/CLOUDFLARE|environment:|secrets:\s*inherit|pull_request_target|workflow_run|deploy-from-github|deploy-worker-version/.test(other), `${file} 은 배포 환경·Cloudflare 비밀값·배포 도구를 쓰지 않는다`);
}
const verifyWorkflow = withoutComments(read(".github/workflows/verify.yml"));
const axis = (name) => (verifyWorkflow.match(new RegExp(`^ {8}${name}: \\[(.+)\\]$`, "m"))?.[1] ?? "").split(", ");
ok(/^  push:\n    branches: \[main\]$/m.test(verifyWorkflow), "main 검사(verify.yml)가 main 푸시마다 돈다");
ok(/^  verify:\n    strategy:$/m.test(verifyWorkflow), "main 검사의 작업 이름은 verify 이고 따로 붙인 name 이 없다");
eq(axis("os").flatMap((os) => axis("categories").map((mode) => `verify (${os}, ${mode})`)), [...REQUIRED_CHECKS], "기다리는 검사 이름 넷이 verify.yml 의 행렬에서 나오는 이름과 같다");

// ---------------------------------------------------------------------------
// 2. 정해 둔 것(EXPECTED)이 지금 코드와 맞는지
// ---------------------------------------------------------------------------
const bundle = readFileSync(resolve(root, "src/index.js"), "latin1");
eq(namedHandlersOfModule(await import(pathToFileURL(resolve(root, "src/index.js")).href)).length, EXPECTED.namedExports, "내보내기 수가 지금 번들과 같다(바꾸는 판은 EXPECTED.namedExports 도 함께 고친다)");
eq([...EXPECTED.required, ...EXPECTED.forbidden].filter((name) => !new RegExp(`\\benv\\??\\.${name}\\b`).test(bundle)), [], "있어야 하는·없어야 하는 변수는 모두 코드가 읽는 이름이다");
eq([...new Set([...bundle.matchAll(/\benv\??\.([A-Z][A-Z0-9_]*_DISABLED)\b/g)].map((match) => match[1]))].filter((name) => !EXPECTED.forbidden.includes(name)), [], "코드의 끄는 변수(…_DISABLED)는 모두 없어야 하는 목록에 있다");
eq(EXPECTED, {
  types: { plain_text: 22, secret_text: 10, service: 1 }, required: ["AB_IDENTITY_LINKS_LOOKUP"],
  forbidden: [
    "NOTICE_TEXT", "NOTICE_LINK", "ADS_MODE", "ADS_SLOT_CONTENT", "ADFIT_UNIT_CONTENT", "ADFIT_UNIT_SIZE", "REFUND_LINKS_ENABLED", "SUPPORT_KAKAOPAY_URL", "SUPPORT_BANK_ACCOUNT",
    "SUPPORT_TOSS_URL", "AUDIT_RETENTION_DAYS", "AUTH_ACCOUNT_GLOBAL_RATE_LIMIT", "DB_CALL_BUDGET", "CRON_DB_CALL_BUDGET", "KAKAO_RETURN_HINTS_DISABLED", "KAKAO_ROOM_QUIET_LOGIN",
    "ENTRY_PROGRESS_DISABLED", "KAKAO_ROOM_VIEW_DISABLED", "KAKAO_INVITE_BUTTON_DISABLED", "KAKAO_RANGE_SETTLE_DISABLED", "KAKAO_FIRST_CARD_DISABLED", "KAKAO_FX_DISABLED", "DUPLICATE_GUARD_DISABLED",
  ], handlers: ["fetch", "route", "scheduled"], namedExports: 121, startupLimitMs: 400,
}, "운영 버전이 갖추어야 하는 것은 이것이다(운영 변수를 바꾸는 판이 함께 고친다)");

// ---------------------------------------------------------------------------
// 3. 넣은 값
// ---------------------------------------------------------------------------
const APP = "V22.9.999-TEST-RELEASE";
const COMMIT = "c".repeat(40);
const LIVE = "11111111-1111-4111-8111-111111111111";
const OLD = "00000000-0000-4000-8000-000000000001";
const STRAY = "22222222-2222-4222-8222-222222222222";
const TOKEN = `cf_token-${"q".repeat(30)}+/=`;
const GITHUB = `ghs_${"z".repeat(36)}`;
const ACCOUNT = "0123456789abcdef0123456789abcdef";
const EMAIL = "someone.private@example.com";
const MARK = "gh-9002-1";
const baseEnv = (extra = {}) => ({
  DEPLOY_MODE: "release", DEPLOY_APP_VERSION: APP, DEPLOY_COMMIT: COMMIT, DEPLOY_LIVE_VERSION: LIVE, DEPLOY_ALLOW_ANY_TIME: "false",
  GITHUB_REPOSITORY: "owner/repo", GITHUB_REPOSITORY_OWNER: "owner", GITHUB_TRIGGERING_ACTOR: "owner", GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_REF: "refs/heads/main", GITHUB_SHA: COMMIT, GITHUB_RUN_ID: "9002", GITHUB_RUN_ATTEMPT: "1",
  CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT, GITHUB_TOKEN: GITHUB, PATH: "/bin", HOME: "/home/x", SOMETHING_ELSE: "keep-out", ...extra,
});
eq(readInputs(baseEnv()), { mode: "release", appVersion: APP, commit: COMMIT, liveVersion: LIVE, allowAnyTime: false, repository: "owner/repo", owner: "owner", mark: MARK, runSha: COMMIT }, "맞는 값은 그대로 읽고, 실행 번호와 시도 번호로 이 실행의 꼬리표를 만든다");
eq(readInputs(baseEnv({ DEPLOY_MODE: "check", DEPLOY_LIVE_VERSION: "", DEPLOY_ALLOW_ANY_TIME: "" })).liveVersion, null, "check 는 운영 버전 id 없이도 된다");
for (const [name, value, pattern] of [
  ["DEPLOY_MODE", "", /mode/], ["DEPLOY_MODE", "Release", /mode/], ["DEPLOY_MODE", "rollback", /mode/],
  ["DEPLOY_APP_VERSION", "", /app_version/], ["DEPLOY_APP_VERSION", "22.9.999-TEST", /app_version/], ["DEPLOY_APP_VERSION", `${APP}\n::set-env`, /app_version/], ["DEPLOY_APP_VERSION", "V22.9.777", /app_version/], ["DEPLOY_APP_VERSION", `${APP} `, /app_version/], ["DEPLOY_COMMIT", ` ${COMMIT}`, /commit/],
  ["DEPLOY_COMMIT", "cccccccc", /commit/], ["DEPLOY_COMMIT", "main", /commit/], ["DEPLOY_COMMIT", "C".repeat(40), /commit/],
  ["DEPLOY_LIVE_VERSION", "", /release 에는 live_version/], ["DEPLOY_LIVE_VERSION", "11111111", /live_version 이 버전 id 꼴이 아닙니다/],
  ["DEPLOY_ALLOW_ANY_TIME", "yes", /allow_any_time/], ["GITHUB_RUN_ID", "", /GITHUB_RUN_ID/], ["GITHUB_RUN_ID", "12x", /GITHUB_RUN_ID/], ["GITHUB_RUN_ATTEMPT", "", /GITHUB_RUN_ATTEMPT/], ["GITHUB_RUN_ATTEMPT", "1-1", /GITHUB_RUN_ATTEMPT/],
  ["GITHUB_REPOSITORY", "", /GITHUB_REPOSITORY/], ["GITHUB_REPOSITORY", "owner/repo/../x", /GITHUB_REPOSITORY/],
  ["GITHUB_EVENT_NAME", "push", /workflow_dispatch/], ["GITHUB_REF", "refs/heads/other", /main/], ["GITHUB_REF", "refs/tags/main", /main/],
  ["GITHUB_TRIGGERING_ACTOR", "someone", /주인/], ["GITHUB_TRIGGERING_ACTOR", "", /주인/],
]) throwsLike(() => readInputs(baseEnv({ [name]: value })), (error) => error instanceof UsageError && pattern.test(error.message) && (value.length < 9 || !error.message.includes(value)), `${name}=${JSON.stringify(value)} 는 거절하고 그 값을 되풀이하지 않는다`);

throwsLike(() => readInputs(baseEnv({ GITHUB_TRIGGERING_ACTOR: "", GITHUB_REPOSITORY_OWNER: "" })), /주인/, "돌린 사람과 주인이 둘 다 비어 있으면 같다고 보지 않는다");

const taken = baseEnv();
eq(takeSecrets(taken), { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT, GITHUB_TOKEN: GITHUB }, "비밀값 셋을 꺼낸다");
eq(SECRET_NAMES.filter((name) => name in taken), [], "꺼낸 뒤에는 환경에 없다");
const spawned = [];
const answers = [{ status: 0, stdout: "a", stderr: "b" }, { status: null, stdout: null, stderr: undefined }];
const publicCheck = publicCheckProcess({ root: "/r", env: { ...baseEnv(), ACTIONS_RUNTIME_TOKEN: "x" }, spawn: (...args) => { spawned.push(args); return answers[spawned.length - 1]; } });
eq([publicCheck({ origin: "https://a.example", appVersion: APP }), publicCheck({ origin: "https://a.example", appVersion: APP })], [{ status: 0, output: "ab" }, { status: 1, output: "" }], "공개 점검의 끝 값과 글을 받고, 시간이 넘어 끊기면 떨어진 것으로 본다");
eq([spawned[0][0], spawned[0][1].slice(1), spawned[0][2]], [process.execPath, ["--origin", "https://a.example", "--version", APP], { cwd: "/r", env: { PATH: "/bin", HOME: "/home/x" }, encoding: "utf8", timeout: PUBLIC_CHECK_TIMEOUT_MS, maxBuffer: 16777216 }], "자식 프로세스는 꼭 있어야 하는 환경 값 둘만 받고, 찍는 글은 바로 나가지 않는다");
ok(PUBLIC_CHECK_TIMEOUT_MS >= 120000 && PUBLIC_CHECK_TIMEOUT_MS * 2 + PUBLIC_CHECK_RETRY_MS < 15 * 60000, "공개 점검 두 번이 작업의 시간 한도 안에 넉넉히 끝난다");
eq(LOOK_AGAIN_MS, [0, 3000, 7000, 15000, 30000], "요청을 보낸 뒤 목록에서 모두 55초 동안 다섯 번 찾는다");
const waitStarted = performance.now();
pauseSync(40);
ok(performance.now() - waitStarted >= 35, "다시 보기 전에 실제로 기다린다");

// ---------------------------------------------------------------------------
// 4. 가리개와 출력
// ---------------------------------------------------------------------------
const redact = createRedactor([TOKEN, ACCOUNT, GITHUB, ""]);
for (const [name, text] of [["그대로", TOKEN], ["주소에 넣은 꼴", encodeURIComponent(TOKEN)], ["base64 꼴", Buffer.from(TOKEN).toString("base64")], ["계정 번호", `accounts/${ACCOUNT}/x`], ["GitHub 토큰", `a${GITHUB}b`], ["모르는 Bearer 값", "authorization: Bearer abcdefgh12345678"], ["모르는 32자리 번호", "id fedcba9876543210fedcba9876543210."], ["이메일", `by ${EMAIL}, ok`], ["주소가 숫자인 이메일", "by someone.private@[127.0.0.1] ok"], ["점이 없는 이메일", "by someone.private@localhost ok"]]) {
  const text2 = redact(text);
  ok([TOKEN, encodeURIComponent(TOKEN), Buffer.from(TOKEN).toString("base64").slice(0, 20), ACCOUNT, GITHUB, "abcdefgh12345678", "fedcba9876543210fedcba9876543210", "someone.private", "127.0.0.1", "localhost"].every((secret) => !text2.includes(secret)), `가린다: ${name}`);
}
eq(redact(`${LIVE} ${COMMIT} ${"e".repeat(64)} ${APP}`), `${LIVE} ${COMMIT} ${"e".repeat(64)} ${APP}`, "버전 id·커밋·sha256·판 이름은 가리지 않는다");
eq([createRedactor(["abcdefgh"])("x abcdefgh y"), createRedactor(["abcdefg", ""])("x abcdefg y")], ["x [가림] y", "x abcdefg y"], "여덟 글자부터 가린다 — 빈 값이나 짧은 값이 온 글을 가리지 않게");
eq(createRedactor(["abcdefgh", "abcdefgh12345678"])("x abcdefgh12345678 y"), "x [가림] y", "한 비밀값이 다른 비밀값의 앞부분이어도 남김없이 가린다");
const printed = [];
createPrinter({ write: (line) => printed.push(line), secrets: [TOKEN], root: resolve(root) })(`a\r\n::add-mask::x\r  ::warning::y\n${resolve(root, "output")} ##[group]z ${TOKEN}`);
eq(printed, ["a", ": :add-mask::x", "  : :warning::y", "output # #[group]z [가림]"], "줄마다 나눠 찍고, 작업 명령으로 읽힐 꼴을 바꾸고, 폴더 앞부분을 뗀다");
eq(publicToolText("저장됨. 기록: output/deploy/a/upload-x.json\n승인 후 승격: node tools/deploy-worker-version.mjs --promote x\n같은 업로드 명령(node tools/deploy-worker-version.mjs --origin https://a.example)을 다시\n승격하지 마세요(--promote 도 거부합니다).\n기록: /home/x/a b/upload-x.json\n되돌리기 대상(기록만): x"),
  "저장됨.\n같은 업로드 명령(이 배포 작업)을 다시\n승격하지 마세요.", "배포 도구의 안내에서 실행할 수 있는 명령과 남지 않는 기록 파일의 자리를 뺀다");

const store = createRecordStore((path) => `disk:${path}`);
const recordPath = resolve(root, "output/deploy/V1/upload-x.json");
eq([store.exists(recordPath), store.readFile(recordPath, "utf8"), store.record("upload-x.json")], [false, `disk:${recordPath}`, null], "쓰기 전에는 기록이 없다");
store.writeFile(recordPath, "{\"a\":1}");
eq([store.exists(recordPath), store.readFile(recordPath, "utf8"), store.listDirectories(resolve(root, "output/deploy")), store.record("upload-x.json")], [true, "{\"a\":1}", ["V1"], { a: 1 }], "쓴 기록은 메모리에서 다시 읽는다");
const toolSource = read("tools/deploy-from-github.mjs");
ok(!/writeFileSync|createWriteStream|mkdirSync|\.writeFile\(\s*["'`]/.test(toolSource) && (toolSource.match(/appendFileSync\(/g) ?? []).length === 1, "도구는 파일을 쓰지 않는다(실행 화면의 요약 하나만 덧붙인다)");
ok(!/--rollback|--allow-pre-seoul-db/.test(toolSource), "도구에 되돌리기 길이 없다");

// ---------------------------------------------------------------------------
// 5. 배포하는 날과 시각(한국 시간)
// ---------------------------------------------------------------------------
const kst = (text) => new Date(`${text}+09:00`);
for (const [text, allowed] of [
  ["2026-12-30T12:35:00", true], ["2026-12-30T12:34:59", false], ["2026-12-30T00:10:00", false], ["2026-12-30T23:59:00", true], ["2026-12-31T15:00:00", false],
  ["2027-01-01T15:00:00", false], ["2027-01-02T23:00:00", false], ["2027-01-03T12:35:00", true], ["2027-02-27T13:00:00", true], ["2027-02-28T13:00:00", false],
  ["2028-02-28T13:00:00", true], ["2028-02-29T13:00:00", false], ["2027-04-30T13:00:00", false], ["2027-04-29T13:00:00", true], ["2027-05-30T13:00:00", true],
]) eq(deployWindowProblem(kst(text)) === null, allowed, `한국 시간 ${text} 는 ${allowed ? "된다" : "안 된다"}`);

// ---------------------------------------------------------------------------
// 6. 가짜 GitHub·Cloudflare·사이트
// ---------------------------------------------------------------------------
const SOURCE = `const APP_VERSION = "${APP}";\n// test bundle\n`;
const SOURCE_SHA = sha256(Buffer.from(SOURCE));
const named = (count = EXPECTED.namedExports) => Array.from({ length: count }, (_, i) => ({ name: `export${String(i).padStart(3, "0")}`, handlers: ["class"] }));
const liveBindings = () => [
  ...Array.from({ length: EXPECTED.types.plain_text - EXPECTED.required.length }, (_, i) => ({ name: `PLAIN_${i}`, type: "plain_text", text: `plain-value-${i}` })),
  ...EXPECTED.required.map((name) => ({ name, type: "plain_text", text: "rpc" })),
  ...Array.from({ length: EXPECTED.types.secret_text }, (_, i) => ({ name: `SECRET_${i}`, type: "secret_text" })),
  { name: "OPS_MONITOR", type: "service", service: "monitor" },
];
const API = `/client/v4/accounts/${ACCOUNT}/workers/scripts/kakao-accountbook`;
const UPLOAD = "POST /versions?bindings_inherit=strict";
const DEPLOY = "POST /deployments";
const VERSIONS = "cloudflare GET /versions";
const DEPLOYMENTS = "cloudflare GET /deployments";
const NEW = "aaaaaaa1-0000-4000-8000-000000000000";
const NEW2 = "aaaaaaa2-0000-4000-8000-000000000000";
const LIVE_DEPLOYMENT = "dddddddd-0000-4000-8000-000000000001";
const PC_DEPLOYMENT = "dddddddd-0000-4000-8000-000000000002";
const NEW_DEPLOYMENT = "dddddddd-0000-4000-8000-00000000000a";
// 서버가 쓴 오류 글. 토큰·계정 번호·이메일·작업 명령·실행할 수 있는 명령이 섞여 와도, 표시(server-wrote-this)까지 어디에도 찍히면 안 된다.
const SERVER_TEXT = `server-wrote-this ${TOKEN} ${ACCOUNT} ${EMAIL} person@[127.0.0.1] wrangler deploy --x\n::add-mask::oops`;
const mine = (extra = {}) => ({ "workers/message": `${APP} sha256:${SOURCE_SHA}`, "workers/commit_sha": COMMIT, "workers/triggered_by": "version_upload", ...extra });
// 앞 release 실행(9001)의 한 시도가 GitHub 에 남긴 기록. 가짜 서버가 버전을 저장하는 시각은 05:00:00 이다.
const SAVED_ON = "2026-12-23T05:00:00Z";
const attempt = (extra = {}) => ({
  id: 9001, path: ".github/workflows/deploy.yml", head_sha: COMMIT, event: "workflow_dispatch", head_branch: "main", display_title: `release ${APP}`, actor: { login: "owner" }, triggering_actor: { login: "owner" },
  run_started_at: "2026-12-23T04:58:00Z", updated_at: "2026-12-23T05:06:00Z", ...extra,
});
const everyOutput = [];

// answers: 처리하지 않고 이 답만 준다. delivered: 처리한 뒤에 이 답을 준다("drop" = 연결이 끊김, 숫자 = 그 상태). view: 읽기에 보이는 목록을 바꾼다(늦게 따라오는 목록).
// onRequest: 요청을 처리하기 바로 앞에 끼어든다 — 다른 사람이 PC 나 Cloudflare 화면에서 그때 바꾼 것을 흉내 낸다. takes: 그 요청이 걸리는 시간(가짜 시계가 그만큼 간다).
// above: 운영 버전 위에 저장돼 있는 버전들(아래 것부터). 저마다 실행 9001 의 1·2·3…번째 시도의 꼬리표가 붙어 있다. attempts: GitHub 에 남은 시도의 기록("실행-시도" 로 찾는다).
function world(options = {}) {
  const requests = [];
  const versions = [];
  const add = (version) => { versions.push(version); return version; };
  const make = (id, number, extra = {}) => ({
    id, number, metadata: { created_on: "2026-12-22T10:00:00.123456Z", source: "api", author_email: EMAIL, author_id: ACCOUNT },
    annotations: { "workers/message": `V22.9.998-OLD sha256:${"d".repeat(64)}`, "workers/commit_sha": "d".repeat(40), "workers/triggered_by": "version_upload" },
    resources: { bindings: liveBindings(), script: { etag: `etag-${number}`, handlers: [...EXPECTED.handlers], named_handlers: named() }, script_runtime: { compatibility_date: "2026-06-16", usage_model: "standard" } }, ...extra,
  });
  add(make(OLD, 404));
  const live = add(make(LIVE, 405));
  options.live?.(live);
  for (const [at, version] of (options.above ?? []).entries()) add(make(version.id, 406 + at, { annotations: mine({ "workers/tag": `gh-9001-${at + 1}` }), metadata: { created_on: SAVED_ON, source: "api" }, ...version.extra }));
  const contents = new Map([[LIVE, Buffer.from(options.liveSource ?? "// old bundle\n")]]);
  const deployments = [];
  const deploy = (id, shares, message = "다른 배포") => { deployments.unshift({ id, created_on: "2026-12-23T05:01:02.987654Z", annotations: { "workers/message": message, "workers/triggered_by": "deployment" }, versions: shares }); return deployments[0]; };
  deploy("dddddddd-0000-4000-8000-000000000000", [{ version_id: OLD, percentage: 100 }]);
  deploy(LIVE_DEPLOYMENT, options.split ? [{ version_id: LIVE, percentage: 90 }, { version_id: OLD, percentage: 10 }] : [{ version_id: LIVE, percentage: 100 }]);
  const counts = new Map();
  let uploads = 0;
  let elapsed = 0;
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const good = (result) => json(200, { success: true, errors: [], result });
  const bad = (status, code = 10013) => json(status, { success: false, errors: [{ code, message: SERVER_TEXT }], result: null });
  // HTTP 200 인데 몸통은 실패인 답도 서버의 글을 담는다. content-type 이 JSON 이 아니어도 배포 도구는 몸통을 읽는다.
  const special = {
    html: () => new Response(`<html>${SERVER_TEXT}</html>`, { status: 502, headers: { "content-type": "text/html" } }), soft: () => bad(200),
    softText: () => new Response(JSON.stringify({ success: false, errors: [{ code: 10013, message: SERVER_TEXT }], result: { id: NEW, note: SERVER_TEXT } }), { status: 200, headers: { "content-type": "text/plain" } }),
    text: () => new Response(SERVER_TEXT, { status: 200, headers: { "content-type": "text/plain" } }),
    lying: () => json(500, { success: true, errors: [{ code: 10013, message: SERVER_TEXT }], result: { id: NEW } }),
  };

  function gitHubAnswer(path) {
    if (path === "/git/ref/heads/main") return { ref: "refs/heads/main", object: { type: "commit", sha: options.mainHead ?? COMMIT } };
    if (path === "/branches/main") return options.branch ?? { protected: true, protection: { enabled: true, required_status_checks: { enforcement_level: "everyone", contexts: [...REQUIRED_CHECKS] } } };
    if (path.startsWith("/actions/workflows/verify.yml/runs?")) {
      assert.equal(path, `/actions/workflows/verify.yml/runs?head_sha=${COMMIT}&event=push&branch=main&per_page=20`);
      return { workflow_runs: options.runs ?? [{ id: 77, head_sha: COMMIT, event: "push", head_branch: "main", status: "completed", conclusion: "success" }] };
    }
    const asked = path.match(/^\/actions\/runs\/(\d+)\/attempts\/(\d+)$/);
    if (asked) return options.attempts?.[`${asked[1]}-${asked[2]}`] ?? 404;
    if (path === "/actions/runs/77/jobs?filter=latest&per_page=100") return { jobs: options.jobs ?? REQUIRED_CHECKS.map((name) => ({ name, status: "completed", conclusion: "success" })) };
    if (path === "/environments/production") return options.environment === null ? 404 : options.environment ?? { name: "production", deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } };
    if (path === "/environments/production/deployment-branch-policies?per_page=100") return options.policies ?? { total_count: 1, branch_policies: [{ id: 1, name: "main", type: "branch" }] };
    throw new Error(`fake GitHub: ${path}`);
  }

  async function cloudflareAnswer(method, target, path, init, look) {
    if (method === "GET" && path === "/deployments") return good({ deployments: look(structuredClone(deployments)) });
    if (method === "GET" && /^\/versions(\?page=\d+)?$/.test(path)) {
      const page = Number(target.searchParams.get("page") ?? 1);
      return good({ items: look([...versions].reverse().map(({ id, number, metadata }) => ({ id, number, metadata }))).slice((page - 1) * 10, page * 10) });
    }
    if (method === "GET" && path.startsWith("/versions/")) {
      const version = versions.find((item) => item.id === path.slice("/versions/".length));
      return version ? good(structuredClone(version)) : bad(404, 100146);
    }
    if (method === "GET" && path === "/content/v2") {
      const form = new FormData();
      form.append("index.js", new Blob([options.servedSource && deployments[0].versions[0].version_id !== LIVE ? options.servedSource : contents.get(deployments[0].versions[0].version_id) ?? "// other\n"]), "index.js");
      return new Response(form, { headers: { "cf-entrypoint": "index.js" } });
    }
    if (`${method} ${path}` === UPLOAD) {
      const metadata = JSON.parse(await init.body.get("metadata").text());
      const source = versions.at(-1);
      uploads += 1;
      const saved = add({
        id: `${String(uploads).padStart(8, "a")}-0000-4000-8000-000000000000`, number: source.number + 1 + (options.numberGap ?? 0), metadata: { created_on: SAVED_ON, source: "api", author_email: EMAIL },
        annotations: { ...metadata.annotations, "workers/triggered_by": "version_upload" }, startup_time_ms: options.startup ?? 7,
        resources: { bindings: metadata.bindings.map(({ name }) => structuredClone(source.resources.bindings.find((binding) => binding.name === name))), script: { etag: `etag-new-${uploads}`, handlers: [...EXPECTED.handlers], named_handlers: options.savedNamed ?? named() }, script_runtime: { compatibility_date: metadata.compatibility_date, usage_model: metadata.usage_model } },
      });
      options.saved?.(saved);
      contents.set(saved.id, Buffer.from(await init.body.get("index.js").arrayBuffer()));
      return good(structuredClone(saved));
    }
    if (`${method} ${path}` === DEPLOY) {
      const { versions: shares, annotations } = JSON.parse(init.body);
      return good(structuredClone(deploy(NEW_DEPLOYMENT, shares, annotations["workers/message"])));
    }
    throw new Error(`fake Cloudflare: ${method} ${path}`);
  }

  async function fetch(url, init = {}) {
    const target = new URL(url);
    const method = init.method ?? "GET";
    const authorization = new Headers(init.headers).get("authorization");
    const place = target.origin === "https://api.github.com" ? "github" : target.origin === "https://api.cloudflare.com" ? "cloudflare" : "site";
    const path = (place === "github" ? target.pathname.replace("/repos/owner/repo", "") : place === "cloudflare" ? target.pathname.replace(API, "") : target.pathname) + target.search;
    const key = `${place} ${method} ${path}`;
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    elapsed += options.takes?.[key] ?? 0;
    requests.push({ place, method, path, authorization, redirect: init.redirect, aborted: init.signal?.aborted });
    options.onRequest?.({ key, count, versions, deployments, make, add, deploy });
    const scripted = options.answers?.[key];
    const answer = Array.isArray(scripted) ? scripted[count - 1] : scripted;
    if (answer === "drop") throw new TypeError(`fetch failed ${TOKEN}`);
    if (special[answer]) return special[answer]();
    if (typeof answer === "number") return place === "github" ? json(answer, { message: `no ${GITHUB}` }) : bad(answer, answer === 404 ? 100146 : 10013);
    if (place === "github") {
      if (method !== "GET" || authorization !== `Bearer ${GITHUB}`) return json(401, {});
      const body = gitHubAnswer(path);
      return typeof body === "number" ? json(body, { message: "Not Found" }) : json(200, body);
    }
    if (place === "site") {
      assert.equal(authorization, null, "사이트에는 토큰을 보내지 않는다");
      if (path !== "/health") throw new Error(`fake site: ${path}`);
      const active = deployments[0].versions[0].version_id;
      return json(200, { alive: true, version: options.health ?? (active === LIVE ? "V22.9.998-OLD" : APP), missing_count: 0 });
    }
    if (authorization !== `Bearer ${TOKEN}` || !target.pathname.startsWith(API)) return bad(403, 10000);
    const response = await cloudflareAnswer(method, target, path, init, (list) => options.view?.[key]?.(list, count) ?? list);
    const delivered = options.delivered?.[key];
    if (delivered === "drop") throw Object.assign(new Error(`The operation timed out ${TOKEN}`), { name: "TimeoutError" });
    if (delivered === "empty") return new Response("", { status: 200, headers: { "content-type": "application/json" } });
    return typeof delivered === "number" ? bad(delivered) : response;
  }
  return { fetch, requests, versions, deployments, elapsed: () => elapsed };
}

async function go(options = {}, env = {}) {
  const fake = options.world ?? world(options);
  const out = [];
  const summary = [];
  const publicRuns = [];
  const pauses = [];
  const sleeps = [];
  const runEnv = baseEnv(env);
  const startedAt = kst(options.start ?? "2026-12-29T14:00:00").getTime();
  let waited = 0;
  const files = { "src/index.js": Buffer.from(options.source ?? SOURCE), "VERSION.txt": options.versionTxt ?? `${APP}\n`, "package.json": JSON.stringify({ version: "22.9.999" }) };
  const from = fake.requests.length;
  const code = await deployFromGitHub({
    root: resolve(root), env: runEnv, fetch: fake.fetch,
    git: { head: () => options.head ?? COMMIT, trackedChanges: () => options.trackedChanges ?? [] },
    build: () => ({ text: options.built ?? SOURCE }),
    localNamedHandlers: async () => { if (options.localNamed === "error") throw new Error("no"); return options.localNamed ?? named(); },
    readFile: (path, encoding) => {
      const name = Object.keys(files).find((file) => resolve(root, file) === path);
      if (!name) throw new Error(`예상 밖의 파일 읽기: ${path}`);
      return encoding ? String(files[name]) : files[name];
    },
    now: () => new Date(startedAt + waited + fake.elapsed()),
    sleep: async (ms) => { sleeps.push(ms); waited += ms; }, pause: (ms) => { pauses.push(ms); waited += ms; },
    write: (line) => { assert.ok(!/[\r\n]/.test(line), "한 줄씩 찍는다"); out.push(line); },
    appendSummary: (text) => { if (options.summaryFails) throw new Error("no space"); summary.push(text); },
    publicCheck: (args) => {
      publicRuns.push({ ...args, secretsLeft: SECRET_NAMES.filter((name) => name in runEnv) });
      const status = options.publicStatus?.[publicRuns.length - 1] ?? 0;
      return { status, output: status ? `FAIL: page ${EMAIL}\nDeployment check: 147/148 passed; 1 failed.\n` : "Deployment check: 148/148 passed; 0 failed.\n" };
    },
  });
  const text = out.join("\n");
  everyOutput.push(text, summary.join("\n"));
  const result = JSON.parse(out.filter((line) => line.startsWith("결과 ")).at(-1).slice(3));
  const requests = fake.requests.slice(from);
  const writes = requests.filter((request) => request.method !== "GET").map((request) => `${request.method} ${request.path}`);
  return { code, text, result, writes, summary: summary.join("\n"), publicRuns, pauses, sleeps, requests, fake };
}
// 그 요청의 그 번째에만 끼어든다.
const when = (key, count, act) => (event) => { if (event.key === key && event.count === count) act(event); };
// PC 의 배포 도구가 다른 버전을 저장하고 승격한다 / 저장만 한다.
const pcDeploys = ({ make, add, deploy }) => { add(make(STRAY, 406)); deploy(PC_DEPLOYMENT, [{ version_id: STRAY, percentage: 100 }]); };
const pcSaves = ({ make, add }) => { add(make(STRAY, 499)); };
const reads = (run, path) => run.requests.filter((request) => request.method === "GET" && request.path === path).length;
const UNTOUCHED = "이 실행은 아무것도 올리지 않았고 운영도 바꾸지 않았습니다.";

// ---------------------------------------------------------------------------
// 7. 끝까지 되는 길
// ---------------------------------------------------------------------------
{
  const done = await go();
  eq(done.code, 0, "모두 맞으면 배포를 끝까지 한다");
  eq(done.writes, [UPLOAD, DEPLOY], "쓰기는 저장 한 번과 승격 한 번이다");
  eq(done.result, {
    mode: "release", state: "promoted", app_version: APP, commit: COMMIT, bundle_bytes: Buffer.byteLength(SOURCE), bundle_sha256: SOURCE_SHA, previous_version_id: LIVE, previous_version_number: 405,
    version_id: NEW, version_number: 406, deployment_id: NEW_DEPLOYMENT, promoted_at: "2026-12-23 14:01:02 KST", rollback_version_id: LIVE, public_checks: "148/148", already_live: false,
  }, "결과 줄에 기록할 값이 모두 있다");
  eq(done.fake.versions.at(-1).annotations, { ...mine(), "workers/tag": MARK }, "저장하는 버전에 이 실행의 꼬리표를 붙이고, 나머지는 배포 도구가 만든 그대로 보낸다");
  eq(done.fake.deployments[0].annotations["workers/message"], `${APP} sha256:${SOURCE_SHA} (이전 ${LIVE}) ${MARK}`, "승격하는 배포의 메모 끝에 이 실행의 꼬리표를 붙인다");
  eq(done.publicRuns, [{ origin: "https://malhaebook.com", appVersion: APP, secretsLeft: [] }], "공개 점검은 한 번이고, 그때 환경에는 비밀값이 없다");
  ok(!/실패  /.test(done.text), "떨어진 확인이 없다");
  eq(done.text.split(`되돌리기 대상(기록만): ${LIVE}`).length, 2, "되돌리기 대상은 id 만, 한 번 적는다");
  ok(done.summary.startsWith("## 통과 — 배포\n") && done.summary.includes(`| 새 버전 | ${NEW} (#406) |`) && done.summary.includes(`| 확인한 운영 버전 | ${LIVE} (#405) |`) && done.summary.includes(`| 되돌리기 대상(기록만) | ${LIVE} |`) && done.summary.includes("| 공개 점검 | 148/148 |") && !done.summary.includes("떨어진 확인"), "실행 화면의 요약에 새 버전·앞 버전·점검 수가 있다");
  const firstWrite = done.requests.findIndex((request) => request.method !== "GET");
  const before = done.requests.slice(0, firstWrite).map((request) => `${request.place} ${request.path}`);
  eq(["github /git/ref/heads/main", "github /branches/main", "github /environments/production", "github /environments/production/deployment-branch-policies?per_page=100", "cloudflare /deployments", `cloudflare /versions/${LIVE}`, "cloudflare /versions", "cloudflare /content/v2"].filter((item) => !before.includes(item)), [], "관문을 모두 읽은 뒤에 저장한다");
  const around = (write) => { const at = done.requests.findIndex((request) => `${request.method} ${request.path}` === write); return done.requests.slice(at - 2, at + 1).map((request) => `${request.method} ${request.path}`); };
  eq([around(UPLOAD), around(DEPLOY)], [["GET /deployments", "GET /versions", UPLOAD], ["GET /deployments", "GET /versions", DEPLOY]], "저장과 승격의 바로 앞에서 운영 배포와 저장 버전 목록을 다시 읽는다");
  ok(done.requests.every((request) => request.aborted === false), "보내는 요청마다 시간 한도가 있고 아직 끝나지 않았다");
  ok(!done.requests.some((request) => request.path.includes("/attempts/")), "저장만 된 버전이 없으면 앞 실행을 찾지 않는다");
  ok(done.requests.filter((request) => request.place === "github").every((request) => request.redirect === "error" && request.method === "GET"), "GitHub 에는 읽기만 하고, 다른 주소로 넘기는 답을 따라가지 않는다");
  eq([
    `배포(업로드·대조·승격·확인): ${APP} · ${COMMIT}`, " — 33개(plain_text 22·secret_text 10·service 1)", "운영 바인딩 종류·변수·handlers — plain_text 22·secret_text 10·service 1", `판 이름 셋이 같음 — ${Buffer.byteLength(SOURCE)} B, sha256 ${SOURCE_SHA}`, "최신 = 운영 버전", "\n업로드 — 저장만 하고 운영은 바꾸지 않습니다.", "V22.9.999-TEST-RELEASE 업로드 — 배포 아님",
    "\n승격할 시각 — 2/2", "승격하고 확인까지 끝낼 시간이 남음 — 시작하고 0초(한도 600초)", "\n승격 — 저장된 버전을 운영으로 바꿉니다.", "/health: V22.9.999-TEST-RELEASE 5번 연속 확인", "  Deployment check: 148/148 passed; 0 failed.", "\n승격 뒤 — 3/3", `지금 운영 배포 = 이 배포 — ${NEW_DEPLOYMENT}`, `바로 앞 배포 = 확인했던 운영 배포 — ${LIVE_DEPLOYMENT}`, "배포했습니다. 소스 해시·/health·공개 점검까지 확인했습니다.",
  ].filter((piece) => !done.text.includes(piece)), [], "무엇을 하는지 걸음마다 적는다");
  const saved = done.text.indexOf(`저장된 버전 ${NEW}(번호 406) — 아직 운영이 아닙니다.`);
  ok(saved > 0 && saved < done.text.indexOf("저장된 버전 대조") && done.text.split(`저장된 버전 ${NEW}(번호`).length === 2, "저장된 바로 뒤에 새 버전 id 를 한 번 찍는다 — 여기서 끊겨도 기록에 남는다");
  ok(done.summary.includes(`| 번들 | ${Buffer.byteLength(SOURCE)} B · sha256 ${SOURCE_SHA} |`) && done.summary.includes(`| 배포 | ${NEW_DEPLOYMENT} · 2026-12-23 14:01:02 KST |`) && /\| 확인 \| (\d+)\/\1 \|/.test(done.summary), "요약에 번들·승격 시각·확인 수가 있다");
  const matched = done.text.match(/저장된 버전 대조 — (\d+)\/(\d+)/);
  ok(matched && matched[1] === matched[2] && Number(matched[1]) >= 17, "저장된 버전을 열일곱 가지로 본다");
  eq(done.sleeps.slice(-2), LOOK_AGAIN_MS.slice(0, 2), "승격 뒤의 배포 목록은 3초 사이를 두고 두 번 본다 — 같으면 더 기다리지 않는다");
  eq(done.sleeps.filter((ms) => LOOK_AGAIN_MS.slice(1).includes(ms)).length, 1, "그 밖에는 목록을 다시 보느라 기다리지 않는다");
}

// ---------------------------------------------------------------------------
// 8. 읽기만(mode=check)
// ---------------------------------------------------------------------------
{
  const check = { DEPLOY_MODE: "check", DEPLOY_LIVE_VERSION: "" };
  const plain = await go({}, check);
  eq([plain.code, plain.writes, plain.result.state], [0, [], "unchanged"], "check 는 모두 맞으면 0 이고 쓰지 않는다");
  ok(plain.text.includes(`운영 버전: ${LIVE}`) && plain.summary.startsWith("## 통과 — 읽기만\n") && plain.summary.includes(`| 확인한 운영 버전 | ${LIVE} (#405) |`), "운영 버전 id 를 알려 준다");
  ok(plain.text.startsWith(`읽기만(아무것도 바꾸지 않음): ${APP}`) && plain.text.includes("모두 통과했습니다. 읽기만 했고 아무것도 바꾸지 않았습니다.") && plain.text.includes("지금은 배포할 수 있는 날과 시각입니다.") && plain.summary.includes("확인 끝 — 읽기만 했습니다."), "읽기만 했다고 처음과 끝에 적는다");
  const holiday = await go({ start: "2026-12-31T14:00:00" }, check);
  eq([holiday.code, holiday.writes], [0, []], "배포하지 않는 날에도 읽기는 된다");
  ok(holiday.text.includes("지금 release 로 돌리면 시각에서 멈춥니다"), "그날 release 는 멈춘다고 알려 준다");
  const same = await go({ liveSource: SOURCE }, check);
  eq([same.code, same.result.already_live, same.writes], [0, true, []], "이미 같은 코드가 운영 중인 것은 읽기에서 잘못이 아니다");
  eq([plain.publicRuns.length, same.publicRuns, same.result.public_checks], [0, [{ origin: "https://malhaebook.com", appVersion: APP, secretsLeft: [] }], "148/148"], "같은 코드가 운영 중일 때만 배포 뒤 점검을 미리 돌려 본다");
  const blocked = await go({ liveSource: SOURCE, publicStatus: [1, 1] }, check);
  eq([blocked.code, blocked.writes, blocked.pauses], [1, [], [PUBLIC_CHECK_RETRY_MS]], "그 점검이 두 번 떨어지면 읽기도 1 이다");
  ok(blocked.summary.includes("- 공개 점검 — 147/148"), "몇 개가 떨어졌는지 요약에 적는다");
  ok(same.text.includes("공개 점검 — 같은 코드가 운영 중이라") && blocked.text.includes("30초 뒤 한 번 더 봅니다"), "왜 점검을 돌리는지, 왜 기다리는지 적는다");
  eq((await go({ liveSource: SOURCE, environment: null }, check)).code, 1, "점검이 통과해도 앞의 관문이 떨어졌으면 1 이다");
  const wrong = await go({ environment: null }, check);
  eq([wrong.code, wrong.writes], [1, []], "check 도 어긋난 것이 있으면 1 이다");
  ok(wrong.text.includes("통과하지 못한 것이 있습니다. 읽기만 했고 아무것도 바꾸지 않았습니다.") && wrong.summary.includes("확인에서 떨어진 것이 있습니다 — 읽기만"), "떨어졌을 때도 읽기만 했다고 적는다");
  const left = await go({ above: [{ id: STRAY }], attempts: { "9001-1": attempt() } }, check);
  eq([left.code, left.writes, left.text.includes("운영 버전 위에 이 작업이 저장만 한 버전 1개가 있음 — 그 위에 올림")], [0, [], true], "앞 실행이 저장만 하고 끊긴 것을 check 가 알려 준다");
  const tagged = async (tag) => (await go({ live: (version) => { version.annotations["workers/tag"] = tag; } }, check)).text.match(/^운영 버전: .*$/m)[0];
  eq([await tagged("gh-8000-2"), await tagged(SERVER_TEXT)], [`운영 버전: ${LIVE} · 꼬리표 gh-8000-2`, `운영 버전: ${LIVE}`], "운영 버전을 이 작업이 올렸으면 어느 실행인지 적고, 다른 꼴의 꼬리표는 찍지 않는다");
}

// ---------------------------------------------------------------------------
// 9. 관문 — 하나라도 어긋나면 쓰기가 없다
// ---------------------------------------------------------------------------
const without = (name) => (version) => { version.resources.bindings = version.resources.bindings.filter((binding) => binding.name !== name); };
const rename = (from, to) => (version) => { version.resources.bindings.find((binding) => binding.name === from).name = to; };
for (const [name, options, pattern, env] of [
  ["main 이 그사이 움직임", { mainHead: "e".repeat(40) }, /실패  main 의 머리 = 적은 커밋 — 지금 main 은 e{40}/],
  ["main 의 머리를 읽지 못함", { mainHead: "not-a-sha" }, /실패  main 의 머리 = 적은 커밋 — 지금 main 은 읽지 못함/],
  ["받은 코드가 다른 커밋", { head: "e".repeat(40) }, /실패  받은 코드 = 적은 커밋/],
  ["실행의 커밋이 다름", {}, /실패  받은 코드 = 적은 커밋/, { GITHUB_SHA: "e".repeat(40) }],
  ["판 이름이 다름", {}, /실패  코드의 판 이름/, { DEPLOY_APP_VERSION: "V22.9.998-OTHER" }],
  ["번들이 모듈과 다름", { built: `${SOURCE}// x\n` }, /실패  번들 = 모듈을 이은 것.*src\/modules 빌드 결과와 다릅니다/],
  ["고친 파일이 남아 있음", { trackedChanges: [" M src/index.js"] }, /실패  번들 = 모듈을 이은 것.*커밋되지 않은 추적 파일/],
  ["VERSION.txt 가 다름", { versionTxt: "V22.9.998-OLD\n" }, /실패  번들 = 모듈을 이은 것.*VERSION\.txt/],
  ["main 보호가 꺼짐", { branch: { protected: false } }, /실패  main 보호 규칙/],
  ["보호가 꺼졌는데 옛 규칙이 보임", { branch: { protected: false, protection: { required_status_checks: { enforcement_level: "everyone", contexts: [...REQUIRED_CHECKS] } } } }, /실패  main 보호 규칙/],
  ["관리자는 안 지켜도 되는 보호", { branch: { protected: true, protection: { required_status_checks: { enforcement_level: "non_admins", contexts: [...REQUIRED_CHECKS] } } } }, /실패  main 보호 규칙/],
  ["필수 검사가 셋", { branch: { protected: true, protection: { required_status_checks: { enforcement_level: "everyone", contexts: REQUIRED_CHECKS.slice(1) } } } }, /실패  main 보호 규칙.*필수가 아닌 검사 1개/],
  ["main 검사 기록이 없음", { runs: [] }, /실패  그 커밋의 main 검사 — main 검사 기록이 없음/],
  ["다른 커밋의 검사", { runs: [{ id: 77, head_sha: "e".repeat(40), event: "push", head_branch: "main", status: "completed", conclusion: "success" }] }, /실패  그 커밋의 main 검사/],
  ["PR 의 검사", { runs: [{ id: 77, head_sha: COMMIT, event: "pull_request", head_branch: "main", status: "completed", conclusion: "success" }] }, /실패  그 커밋의 main 검사/],
  ["다른 가지의 검사", { runs: [{ id: 77, head_sha: COMMIT, event: "push", head_branch: "other", status: "completed", conclusion: "success" }] }, /실패  그 커밋의 main 검사/],
  ["실행 번호가 숫자가 아님", { runs: [{ id: "77", head_sha: COMMIT, event: "push", head_branch: "main", status: "completed", conclusion: "success" }] }, /실패  그 커밋의 main 검사/],
  ["다시 도는 중인데 앞 결과가 남음", { runs: [{ id: 77, head_sha: COMMIT, event: "push", head_branch: "main", status: "queued", conclusion: "success" }] }, /실패  그 커밋의 main 검사/],
  ["작업 하나가 아직 도는 중", { jobs: REQUIRED_CHECKS.map((job, i) => ({ name: job, status: i ? "completed" : "in_progress", conclusion: "success" })) }, /실패  그 커밋의 main 검사 — 3\/4/],
  ["검사가 도는 중", { runs: [{ id: 77, head_sha: COMMIT, event: "push", head_branch: "main", status: "in_progress", conclusion: null }] }, /실패  그 커밋의 main 검사.*아직 도는 중/],
  ["검사가 떨어짐", { runs: [{ id: 77, head_sha: COMMIT, event: "push", head_branch: "main", status: "completed", conclusion: "failure" }] }, /실패  그 커밋의 main 검사/],
  ["작업 하나를 건너뜀", { jobs: REQUIRED_CHECKS.map((job, i) => ({ name: job, status: "completed", conclusion: i ? "success" : "skipped" })) }, /실패  그 커밋의 main 검사 — 3\/4/],
  ["배포 환경이 없음", { environment: null }, /실패  배포 환경 production.*환경이 없음/],
  ["환경에 가지 규칙이 없음", { environment: { name: "production", deployment_branch_policy: null } }, /실패  배포 환경 production.*가지 규칙이 없음/],
  ["보호된 가지 모두에 열림", { environment: { name: "production", deployment_branch_policy: { protected_branches: true, custom_branch_policies: false } } }, /실패  배포 환경 production/],
  ["가지 규칙이 둘", { policies: { total_count: 2, branch_policies: [{ name: "main", type: "branch" }, { name: "release/*", type: "branch" }] } }, /실패  배포 환경 production/],
  ["보이는 규칙은 하나인데 모두 둘", { policies: { total_count: 2, branch_policies: [{ name: "main", type: "branch" }] } }, /실패  배포 환경 production/],
  ["모두 하나라는데 보이는 규칙이 둘", { policies: { total_count: 1, branch_policies: [{ name: "main", type: "branch" }, { name: "x", type: "branch" }] } }, /실패  배포 환경 production/],
  ["가지 규칙이 모든 가지", { policies: { total_count: 1, branch_policies: [{ name: "*", type: "branch" }] } }, /실패  배포 환경 production/],
  ["이름이 main 인 태그 규칙", { policies: { total_count: 1, branch_policies: [{ name: "main", type: "tag" }] } }, /실패  배포 환경 production/],
  ["운영 버전이 적은 것과 다름", {}, /실패  운영 버전 = 적은 버전/, { DEPLOY_LIVE_VERSION: OLD }],
  ["점진 배포 중", { split: true }, /멈춤: 현재 배포/],
  ["있어야 하는 변수가 없음", { live: rename("AB_IDENTITY_LINKS_LOOKUP", "PLAIN_X") }, /실패  운영 바인딩.*있어야 하는 변수가 없습니다: AB_IDENTITY_LINKS_LOOKUP/],
  ["끄는 변수가 들어 있음", { live: rename("PLAIN_0", "ENTRY_PROGRESS_DISABLED") }, /실패  운영 바인딩.*켜거나 끄는 변수가 들어 있습니다: ENTRY_PROGRESS_DISABLED/],
  ["바인딩이 하나 적음", { live: without("PLAIN_0") }, /실패  운영 바인딩.*plain_text 21/],
  ["Secret 이 하나 적음", { live: without("SECRET_0") }, /실패  운영 바인딩.*secret_text 9/],
  ["예약 실행이 빠진 버전", { live: (version) => { version.resources.script.handlers = ["fetch", "route"]; } }, /실패  운영 바인딩.*handlers/],
  ["이미 같은 코드가 운영 중", { liveSource: SOURCE }, /실패  운영 중인 소스를 읽음 — 이 커밋의 번들이 이미 운영 중/],
  ["운영 소스를 읽지 못함", { answers: { "cloudflare GET /content/v2": 403 } }, /실패  운영 중인 소스를 읽음 — HTTP 403/],
  ["말일", { start: "2026-12-31T14:00:00" }, /실패  배포할 수 있는 날과 시각.*12월 31일/],
  ["백업 전", { start: "2026-12-29T12:34:00" }, /실패  배포할 수 있는 날과 시각.*12:35 전/],
  ["확인하다가 10분이 지남", { takes: { "github GET /branches/main": PROMOTE_WITHIN_MS + 1 } }, /실패  승격하고 확인까지 끝낼 시간이 남음 — 시작하고 600초\(한도 600초\)/],
  ["운영자가 날짜를 넘기기로 했어도 시간은 넘기지 않음", { takes: { "github GET /branches/main": PROMOTE_WITHIN_MS + 1 } }, /실패  승격하고 확인까지 끝낼 시간이 남음/, { DEPLOY_ALLOW_ANY_TIME: "true" }],
  ["GitHub 이 계속 502", { answers: { "github GET /branches/main": [502, 502, 502] } }, /멈춤: GitHub GET \/branches\/main: HTTP 502/],
  ["GitHub 이 403", { answers: { "github GET /environments/production": [403] } }, /멈춤: GitHub GET \/environments\/production: HTTP 403/],
  ["Cloudflare 토큰이 거절됨", { answers: { [DEPLOYMENTS]: 403 } }, /멈춤: GET \/deployments: HTTP 403 — 10013: \(서버의 글은 적지 않음\)/],
  ["Cloudflare 가 JSON 이 아닌 오류를 줌", { answers: { [DEPLOYMENTS]: "html" } }, /멈춤: GET \/deployments: HTTP 502 — 오류 내용 없음/],
  ["Cloudflare 가 200 으로 실패를 알림", { answers: { [DEPLOYMENTS]: "soft" } }, /멈춤: GET \/deployments: HTTP 200 — 10013: \(서버의 글은 적지 않음\)/],
  ["Cloudflare 가 실패를 JSON 이 아닌 꼴로 알림", { answers: { [DEPLOYMENTS]: "softText" } }, /멈춤: GET \/deployments: HTTP 200 — 10013: \(서버의 글은 적지 않음\)/],
  ["Cloudflare 가 200 으로 글만 줌", { answers: { [DEPLOYMENTS]: "text" } }, /멈춤: GET \/deployments: HTTP 200 — 오류 내용 없음/],
  ["운영 소스 자리에 실패가 200 으로 옴", { answers: { "cloudflare GET /content/v2": "soft" } }, /실패  운영 중인 소스를 읽음 — 알 수 없는 content-type: application\/json/],
  ["버전 목록이 빔", { view: { [VERSIONS]: () => [] } }, /멈춤: 버전 목록에서 최신 버전을 읽지 못했습니다/],
]) {
  const stopped = await go(options, env);
  eq([stopped.code, stopped.writes, stopped.publicRuns.length], [1, [], 0], `${name}: 멈추고 쓰기가 없다`);
  ok(pattern.test(stopped.text), `${name}: 까닭을 적는다`);
  ok(stopped.text.includes(UNTOUCHED) && stopped.summary.startsWith("## 멈춤 — 배포\n") && stopped.summary.includes("떨어진 확인:"), `${name}: 이 실행이 바꾼 것이 없다고 적고 요약에 까닭이 있다`);
}
{
  const several = await go({ mainHead: "e".repeat(40), environment: null, live: rename("PLAIN_0", "ADS_MODE") });
  eq((several.text.match(/실패  /g) ?? []).length, 3, "어긋난 것이 여럿이면 한 번에 모두 알려 준다");
  const flaky = await go({ answers: { "github GET /git/ref/heads/main": [502, "drop"], "github GET /branches/main": [500] } });
  eq([flaky.code, flaky.sleeps.slice(0, 3)], [0, [2000, 4000, 2000]], "GitHub 의 5xx 와 끊긴 연결은 두 번까지 다시 읽는다");
  const denied = await go({ answers: { "github GET /git/ref/heads/main": [403] } });
  eq(reads(denied, "/git/ref/heads/main"), 1, "4xx 는 다시 읽지 않는다");
  const forced = await go({ start: "2026-12-31T14:00:00" }, { DEPLOY_ALLOW_ANY_TIME: "true" });
  eq([forced.code, forced.writes], [0, [UPLOAD, DEPLOY]], "운영자가 넘기기로 하면 말일에도 한다");
  ok(forced.text.includes("운영자가 넘기기로 함"), "넘겼다는 것을 적는다");
  for (const name of SECRET_NAMES) {
    const missing = await go({}, { [name]: "" });
    eq([missing.code, missing.requests.length], [2, 0], `${name} 이 없으면 아무 요청도 보내지 않는다`);
    ok(missing.text.includes(name) && (name === "GITHUB_TOKEN" || missing.text.includes("‘처음 한 번’")), `${name} 이 없다고 적고 어디를 볼지 알려 준다`);
  }
  const shape = await go({}, { CLOUDFLARE_ACCOUNT_ID: "not-an-account" });
  eq([shape.code, shape.requests.length], [2, 0], "계정 번호의 꼴이 다르면 아무 요청도 보내지 않는다");
  const mute = await go({ summaryFails: true });
  eq([mute.code, mute.text.includes("실행 화면의 요약을 쓰지 못했습니다(Error)")], [0, true], "요약을 못 써도 배포 결과는 그대로이고 못 썼다고 적는다");
  const input = await go({}, { DEPLOY_COMMIT: "main" });
  eq([input.code, input.requests.length, input.result], [2, 0, { state: "unchanged" }], "넣은 값이 다르면 아무 요청도 보내지 않는다");
}

// ---------------------------------------------------------------------------
// 10. 저장된 버전이 어긋나면 승격하지 않는다
// ---------------------------------------------------------------------------
for (const [name, options, pattern] of [
  ["바인딩 값이 달라짐", { saved: (version) => { version.resources.bindings[0].text = "changed"; } }, /실패  운영 버전과 다른 곳 없음/],
  ["바인딩이 빠짐", { saved: (version) => { version.resources.bindings.pop(); } }, /실패  운영 버전과 다른 곳 없음/],
  ["호환 날짜가 달라짐", { saved: (version) => { version.resources.script_runtime.compatibility_date = "2026-07-01"; } }, /실패  운영 버전과 다른 곳 없음/],
  ["예약 실행이 빠짐", { saved: (version) => { version.resources.script.handlers = ["fetch", "route"]; } }, /실패  운영 버전과 다른 곳 없음/],
  ["내보내기 목록이 번들과 다름", { savedNamed: [...named(EXPECTED.namedExports - 1), { name: "surprise", handlers: ["class"] }] }, /실패  저장된 버전의 내보내기 목록 = 이 번들의 목록/],
  ["내보내기 수가 정해 둔 것과 다름", { savedNamed: named(EXPECTED.namedExports + 1), localNamed: named(EXPECTED.namedExports + 1) }, /실패  내보내기 수/],
  ["번들의 내보내기를 읽지 못함", { localNamed: "error" }, /내보내기 목록을 읽지 못했습니다\(Error\)[\s\S]+실패  저장된 버전의 내보내기 목록 = 이 번들의 목록/],
  ["번호를 건너뜀", { numberGap: 1 }, /실패  새 버전 번호 = 바로 다음 번호/],
  ["시작이 느림", { startup: 400 }, /실패  시작 시간 — 400 ms/],
  ["다시 읽은 바로 뒤, 저장 바로 앞에 다른 버전이 끼어듦", { onRequest: when(`cloudflare ${UPLOAD}`, 1, pcSaves) }, /실패  이어받은 버전 바로 위에 저장됨[\s\S]+실패  배포 도구의 대조 — 저장된 버전이 현재 버전과 다릅니다 — 승격하지 마세요: \S/],
  ["저장된 버전을 끝내 읽지 못함", { answers: { [`cloudflare GET /versions/${NEW}`]: 404 } }, /실패  저장된 버전을 다시 읽음/],
]) {
  const stopped = await go(options);
  eq([stopped.code, stopped.writes, stopped.result.state, stopped.publicRuns.length], [1, [UPLOAD], "saved", 0], `${name}: 저장만 하고 승격하지 않는다`);
  ok(pattern.test(stopped.text), `${name}: 까닭을 적는다`);
  ok(stopped.text.includes(`버전 ${NEW} 은 저장만 됐고 승격하지 않습니다. 이 실행은 운영을 바꾸지 않았습니다.`) && stopped.summary.includes(`| 확인한 운영 버전 | ${LIVE} (#405) |`) && stopped.summary.includes("떨어진 확인:"), `${name}: 운영을 바꾸지 않았다고 적고 요약에 까닭이 있다`);
}
{
  const midnight = await go({ start: "2026-12-30T23:58:00", takes: { [`cloudflare ${UPLOAD}`]: 120000 } });
  eq([midnight.code, midnight.writes, midnight.result.state], [1, [UPLOAD], "saved"], "저장하는 사이 말일이 되면 승격하지 않는다");
  ok(/승격할 시각 — 1\/2\n  실패  배포할 수 있는 날과 시각 — 한국 시간 12월 31일/.test(midnight.text) && midnight.summary.includes("- 배포할 수 있는 날과 시각 — 한국 시간 12월 31일"), "날짜 때문이라고 적는다");
  // 저장한 버전이 다섯 분 뒤에야 읽힌 것까지는 승격한다. 거기에 저장도 오래 걸려 10분을 넘으면 저장만 하고 멈춘다 — 승격 뒤 확인하다가 시간 한도에 끊기지 않게.
  const lateRead = { [`cloudflare GET /versions/${NEW}`]: READ_BACK_DELAYS_MS.map(() => 404) };
  const inTime = await go({ answers: lateRead, takes: { [`cloudflare ${UPLOAD}`]: PROMOTE_WITHIN_MS - 300000 } });
  eq([inTime.code, inTime.writes, inTime.text.includes("승격하고 확인까지 끝낼 시간이 남음 — 시작하고 600초(한도 600초)")], [0, [UPLOAD, DEPLOY], true], "시작하고 꼭 10분이면 승격한다");
  const tooLate = await go({ answers: lateRead, takes: { [`cloudflare ${UPLOAD}`]: PROMOTE_WITHIN_MS - 299999 } });
  eq([tooLate.code, tooLate.writes, tooLate.result.state, tooLate.summary.includes("- 승격하고 확인까지 끝낼 시간이 남음 — 시작하고 600초(한도 600초)")], [1, [UPLOAD], "saved", true], "10분을 넘으면 승격하지 않고 저장만 된 것으로 끝낸다");
}

// ---------------------------------------------------------------------------
// 11. 저장 — 그사이 바뀌면 보내지 않고, 답을 잃으면 찾아보고, 저장만 된 것이 있으면 이어 간다
// ---------------------------------------------------------------------------
for (const [name, options, pattern] of [
  ["관문 뒤에 PC 가 승격함(배포 도구는 새 운영을 읽고 그대로 이어 가려 함)", { onRequest: when(DEPLOYMENTS, 2, pcDeploys) }, new RegExp(`운영 배포가 바뀌어 보내지 않았습니다\\(${LIVE_DEPLOYMENT} → ${PC_DEPLOYMENT}, 버전 ${STRAY}\\)`)],
  ["저장 바로 앞에 PC 가 승격함", { onRequest: when(DEPLOYMENTS, 3, pcDeploys) }, /운영 배포가 바뀌어 보내지 않았습니다/],
  ["PC 가 승격했다가 되돌려 버전은 같고 배포만 다름", { onRequest: when(DEPLOYMENTS, 3, ({ deploy }) => { deploy(PC_DEPLOYMENT, [{ version_id: LIVE, percentage: 100 }]); }) }, /운영 배포가 바뀌어 보내지 않았습니다/],
  ["배포는 같은데 버전이 다르게 보임", { view: { [DEPLOYMENTS]: (list, count) => (count === 3 ? [{ ...list[0], versions: [{ version_id: OLD, percentage: 100 }] }] : list) } }, /운영 배포가 바뀌어 보내지 않았습니다/],
  ["저장 바로 앞에 점진 배포가 시작됨", { onRequest: when(DEPLOYMENTS, 3, ({ deploy }) => { deploy(PC_DEPLOYMENT, [{ version_id: LIVE, percentage: 50 }, { version_id: OLD, percentage: 50 }]); }) }, /버전 하나에 100% 가 아닙니다/],
  ["저장 바로 앞에 다른 버전이 저장됨", { onRequest: when(VERSIONS, 3, pcSaves) }, new RegExp(`다른 버전이 저장돼 보내지 않았습니다\\(${STRAY}\\)`)],
  ["확인했던 최신 버전이 목록에서 사라짐", { view: { [VERSIONS]: (list, count) => (count === 3 ? list.filter((item) => item.id !== LIVE) : list) } }, /확인했던 최신 버전이 목록에 없음/],
  ["저장 바로 앞에 운영 배포를 다시 읽지 못함", { answers: { [DEPLOYMENTS]: [undefined, undefined, 500] } }, /중단: GET \/deployments: HTTP 500/],
  ["저장 바로 앞에 버전 목록을 다시 읽지 못함", { answers: { [VERSIONS]: [undefined, undefined, "drop"] } }, /중단: fetch failed/],
]) {
  const stopped = await go(options);
  eq([stopped.code, stopped.writes, stopped.result.state, "version_id" in stopped.result], [1, [], "unchanged", false], `${name}: 저장을 보내지 않는다`);
  ok(pattern.test(stopped.text) && stopped.text.includes(UNTOUCHED), `${name}: 까닭을 적는다`);
  ok(/- 멈춘 까닭 — \S/.test(stopped.summary), `${name}: 요약에도 까닭이 있다`);
}
{
  const answer = (name) => `cloudflare ${name}`;
  const hidden = (list) => list.filter((item) => item.id !== NEW);
  const after = (count) => count > 3;   // 저장 요청 뒤의 버전 목록 읽기(앞에서 세 번 읽는다)
  const waits = LOOK_AGAIN_MS.reduce((sum, ms) => sum + ms, 0);
  for (const [name, options, looks] of [
    ["답이 끊김", { delivered: { [answer(UPLOAD)]: "drop" } }, 1],
    ["저장하고 500 을 줌", { delivered: { [answer(UPLOAD)]: 500 } }, 1],
    ["저장하고 빈 답을 줌", { delivered: { [answer(UPLOAD)]: "empty" } }, 1],
    ["저장하고 408 을 줌", { delivered: { [answer(UPLOAD)]: 408 } }, 1],
    ["답이 끊기고 목록에는 세 번째에 나타남", { delivered: { [answer(UPLOAD)]: "drop" }, view: { [VERSIONS]: (list, count) => (after(count) && count < 6 ? hidden(list) : list) } }, 3],
    ["답이 끊기고 목록도 두 번 떨어짐", { delivered: { [answer(UPLOAD)]: "drop" }, answers: { [VERSIONS]: [undefined, undefined, undefined, 500, "drop"] } }, 3],
    ["답이 끊긴 사이 PC 가 같은 판·같은 번들을 그 위에 저장함", { delivered: { [answer(UPLOAD)]: "drop" }, onRequest: when(VERSIONS, 4, ({ make, add }) => { add(make(STRAY, 407, { annotations: mine() })); }) }, 1],
  ]) {
    const lost = await go(options);
    eq([lost.code, lost.writes, lost.result.state, lost.result.version_id, lost.result.version_number], [1, [UPLOAD], "saved", NEW, 406], `저장 요청의 답을 놓침(${name}): 저장된 버전을 찾아내고 승격하지 않는다`);
    eq([reads(lost, "/versions") - 3, lost.sleeps], [looks, LOOK_AGAIN_MS.slice(0, looks)], `저장 요청의 답을 놓침(${name}): 찾을 때까지만 기다리며 다시 본다`);
    eq((lost.text.match(/  읽지 못했습니다: /g) ?? []).length, name === "답이 끊기고 목록도 두 번 떨어짐" ? 2 : 0, `저장 요청의 답을 놓침(${name}): 읽지 못한 것도 적는다`);
    ok(lost.text.includes("답으로는 저장됐는지 알 수 없습니다") && /- 멈춘 까닭 — \S/.test(lost.summary) && lost.text.includes("release 를 다시 돌리면 새 버전을 올립니다"), `저장 요청의 답을 놓침(${name}): 무슨 일인지와 다음에 할 일을 적는다`);
  }
  // Codex 재검토 R4: 저장이 되지 않은 바로 그때 PC 의 배포 도구가 같은 판·커밋·번들을 저장해도 제 것으로 보지 않는다. 가르는 것은 꼬리표뿐이다.
  const savedByOther = (tag) => ({ answers: { [answer(UPLOAD)]: 503 }, onRequest: when(answer(UPLOAD), 1, ({ make, add }) => { add(make(STRAY, 406, { annotations: mine(tag ? { "workers/tag": tag } : {}) })); }) });
  for (const [name, options] of [
    ["목록이 계속 떨어짐", { delivered: { [answer(UPLOAD)]: "drop" }, answers: { [VERSIONS]: [undefined, undefined, undefined, 500, 500, 500, 500, 500] } }],
    ["목록에 끝내 나타나지 않음", { delivered: { [answer(UPLOAD)]: "drop" }, view: { [VERSIONS]: (list, count) => (after(count) ? hidden(list) : list) } }],
    ["보내다 끊겨 저장되지 않음", { answers: { [answer(UPLOAD)]: "drop" } }],
    ["저장되지 않고 503", { answers: { [answer(UPLOAD)]: 503 } }],
    ["200 인데 실패라고 답함", { answers: { [answer(UPLOAD)]: "soft" } }],
    ["200 인데 실패라고 글로 답함", { answers: { [answer(UPLOAD)]: "softText" } }],
    ["500 인데 됐다고 답함", { answers: { [answer(UPLOAD)]: "lying" } }],
    ["PC 가 그때 같은 번들을 저장함(꼬리표 없음)", savedByOther("")],
    ["다른 실행이 저장한 버전만 새로 있음", savedByOther("gh-9001-1")],
    ["꼬리표의 앞부분만 같음", savedByOther(`${MARK}1`)],
  ]) {
    const unknown = await go(options);
    eq([unknown.code, unknown.writes, unknown.result.state, "version_id" in unknown.result], [1, [UPLOAD], "save_unknown", false], `저장됐는지 모름(${name}): 저장되지 않았다고 하지 않는다`);
    eq(unknown.sleeps.reduce((sum, ms) => sum + ms, 0), waits, `저장됐는지 모름(${name}): 정해 둔 만큼 다시 본다`);
    ok(unknown.text.includes("저장됐는지 확인하지 못했습니다. 이 실행은 운영을 바꾸지 않았습니다.") && !unknown.text.includes(UNTOUCHED), `저장됐는지 모름(${name}): 모른다고 적는다`);
  }
  for (const status of [400, 403, 429]) {
    const refused = await go({ answers: { [answer(UPLOAD)]: status } });
    eq([refused.code, refused.result.state, reads(refused, "/versions"), refused.sleeps], [1, "unchanged", 3, []], `저장이 거절되면(${status}) 바뀐 것이 없고 다시 찾지 않는다`);
    ok(refused.text.includes(UNTOUCHED) && new RegExp(`- 멈춘 까닭 — 중단: POST /versions\\?bindings_inherit=strict: HTTP ${status} — 10013: `).test(refused.summary), `저장이 거절되면(${status}) 상태와 코드를 적는다`);
  }
}
{
  // 앞 실행이 저장만 하고 멈춘 뒤: 버전에 붙은 꼬리표로 GitHub 에서 그 시도의 기록을 찾으면 새 버전을 그 위에 올린다. 사람이 옮겨 적을 값은 없다.
  const unread = Array.from({ length: READ_BACK_DELAYS_MS.length + 1 }, () => 404);
  const attempts = {};
  const shared = world({ answers: { [`cloudflare GET /versions/${NEW}`]: unread }, attempts });
  const first = await go({ world: shared }, { GITHUB_RUN_ID: "9001" });
  eq([first.code, first.writes, first.result.state], [1, [UPLOAD], "saved"], "저장된 버전을 끝내 읽지 못하면 승격하지 않는다");
  const blind = await go({ world: shared });
  eq([blind.code, blind.writes, /실패  최신 저장 버전에서 이어받아도 됨/.test(blind.text)], [1, [], true], "그 시도의 기록이 없으면 그 위에 저장하지 않는다");
  attempts["9001-1"] = attempt();
  const second = await go({ world: shared });
  eq([second.code, second.writes, second.result.version_id, second.result.version_number], [0, [UPLOAD, DEPLOY], NEW2, 407], "그 시도의 기록이 있으면 새 버전을 올려 그것을 승격한다");
  eq(shared.deployments[0].versions, [{ version_id: NEW2, percentage: 100 }], "앞 실행이 저장한 버전 자신은 승격되지 않는다");
  ok(second.text.includes("이 작업이 저장만 한 버전 1개가 있음 — 그 위에 올림"), "무엇에서 이어받는지 적는다");
  eq(second.requests.filter((request) => request.path.includes("/attempts/")).map((request) => request.path), ["/actions/runs/9001/attempts/1"], "GitHub 에서 그 시도 하나만 읽는다 — 실행이 아무리 많아도 놓치지 않는다");
  // 저장 바로 뒤에 실행이 끊겨(취소·시간 한도) 아무것도 찍지 못했어도 같다. 목록의 다음 쪽으로 넘어가도 이어 간다. 시도마다 버전 하나씩이다.
  const many = Array.from({ length: 11 }, (_, i) => ({ id: `${String(i).padStart(8, "2")}-2222-4222-8222-222222222222` }));
  const chain = await go({ above: many, attempts: Object.fromEntries(many.map((_, i) => [`9001-${i + 1}`, attempt()])) });
  eq([chain.code, chain.result.version_number, reads(chain, "/versions?page=2") > 0], [0, 417, true], "저장만 된 버전이 열하나여도 저마다 이 작업의 시도가 저장한 것이면 이어 간다");
  for (const status of [403, 500]) {
    const unreadable = await go({ above: [{ id: STRAY }], attempts: { "9001-1": attempt() }, answers: { "github GET /actions/runs/9001/attempts/1": [status, status, status] } });
    eq([unreadable.code, unreadable.writes, unreadable.text.includes(`멈춤: GitHub GET /actions/runs/9001/attempts/1: HTTP ${status}`)], [1, [], true], `그 시도의 기록을 읽지 못하면(${status}) 올리지 않고, 남의 버전이라고 하지 않는다`);
  }
}
const record = (extra) => ({ attempts: { "9001-1": attempt(extra) } });
const notes = (extra) => ({ extra: { annotations: mine(extra) } });
const own = { "workers/tag": "gh-9001-1" };
for (const [name, options, accepted, env] of [
  ["그 시도의 시간 안", record(), true],
  ["저장된 시각이 그 시도의 끝에서 1분 뒤(시계 차이)", record({ run_started_at: "2026-12-23T04:50:00Z", updated_at: "2026-12-23T04:59:00Z" }), true],
  ["저장된 시각이 그 시도의 시작보다 1분 앞(시계 차이)", record({ run_started_at: "2026-12-23T05:01:00Z" }), true],
  ["저장된 시각이 그 시도의 끝에서 꼭 2분 뒤", record({ run_started_at: "2026-12-23T04:50:00Z", updated_at: "2026-12-23T04:58:00Z" }), true],
  ["저장된 시각이 그 시도의 시작보다 꼭 2분 앞", record({ run_started_at: "2026-12-23T05:02:00Z" }), true],
  ["이 실행의 앞 시도", { above: [notes({ "workers/tag": MARK })], attempts: { "9002-1": attempt() } }, true, { GITHUB_RUN_ATTEMPT: "2" }],
  ["다른 사람이 처음 돌린 실행을 주인이 다시 돌린 시도", record({ actor: { login: "someone" } }), true],
  ["기록의 파일 자리 뒤에 가지가 붙은 꼴", record({ path: ".github/workflows/deploy.yml@main" }), true],
  ["시도 둘이 하나씩 저장함", { above: [{}, { id: NEW2 }], attempts: { "9001-1": attempt(), "9001-2": attempt() } }, true],
  // Codex 재검토 R1: 같은 판·같은 커밋이고 저장된 시각이 이 작업의 실행 안이어도, 꼬리표가 없으면 다른 곳에서 저장한 것이다.
  ["그 시도가 도는 사이 PC 가 같은 판·커밋을 저장함(꼬리표 없음)", { ...record(), above: [notes()] }, false],
  ["저장하지 못하고 끝난 앞 시도와 이 시도 사이에 다른 곳이 저장함", { above: [notes({ "workers/message": `${APP} sha256:${"e".repeat(64)}` })], attempts: { "9002-1": attempt({ run_started_at: "2026-12-23T01:00:00Z", updated_at: "2026-12-23T01:02:00Z" }) } }, false, { GITHUB_RUN_ATTEMPT: "2" }],
  ["그 사이에 저장한 버전이 앞 시도의 꼬리표를 달고 있음", { above: [notes({ "workers/tag": MARK })], attempts: { "9002-1": attempt({ run_started_at: "2026-12-23T01:00:00Z", updated_at: "2026-12-23T01:02:00Z" }) } }, false, { GITHUB_RUN_ATTEMPT: "2" }],
  ["다른 꼴의 꼬리표", { ...record(), above: [notes({ "workers/tag": "v1.0.1" })] }, false],
  ["꼬리표 뒤에 글이 더 있음", { ...record(), above: [notes({ "workers/tag": "gh-9001-1 x" })] }, false],
  ["꼬리표 앞에 글이 더 있음", { ...record(), above: [notes({ "workers/tag": "x gh-9001-1" })] }, false],
  ["같은 꼬리표가 두 버전에 붙음", { ...record(), above: [{}, { id: NEW2, ...notes(own) }] }, false],
  ["운영 버전의 꼬리표를 단 버전", { ...record(), live: (version) => { version.annotations["workers/tag"] = "gh-9001-1"; } }, false],
  ["운영 버전은 이 작업이 올렸고 그 위는 PC 가 저장함(꼬리표 없음)", { ...record(), live: (version) => { version.annotations["workers/tag"] = "gh-8000-1"; }, above: [notes()] }, false],
  ["이 시도 자신의 꼬리표를 단 버전", { above: [notes({ "workers/tag": MARK })], attempts: { "9002-1": attempt() } }, false],
  ["그 시도의 기록이 없음", {}, false],
  ["다른 시도의 기록만 있음", { attempts: { "9001-2": attempt() } }, false],
  ["기록이 비어 있음", { attempts: { "9001-1": {} } }, false],
  ["읽기만 한 실행", record({ display_title: `check ${APP}` }), false],
  ["다른 판의 실행", record({ display_title: "release V22.9.998-OLD" }), false],
  ["다른 커밋의 실행", record({ head_sha: "e".repeat(40) }), false],
  ["손으로 돌린 실행이 아님", record({ event: "push" }), false],
  ["다른 가지의 실행", record({ head_branch: "other" }), false],
  ["다른 워크플로의 실행", record({ path: ".github/workflows/verify.yml" }), false],
  ["다른 사람이 다시 돌린 시도", record({ triggering_actor: { login: "someone" } }), false],
  ["그 시도가 끝나고 한참 뒤에 저장됨", record({ run_started_at: "2026-12-23T04:40:00Z", updated_at: "2026-12-23T04:57:59Z" }), false],
  ["그 시도가 시작하기 한참 전에 저장됨", record({ run_started_at: "2026-12-23T05:02:01Z" }), false],
  ["그 시도의 시각을 읽지 못함", record({ run_started_at: null, updated_at: null }), false],
  ["버전의 시각을 읽지 못함", { ...record(), above: [{ extra: { metadata: { source: "api" } } }] }, false],
  ["대시보드에서 저장한 버전", { ...record(), above: [{ extra: { metadata: { created_on: SAVED_ON, source: "dash" } } }] }, false],
  ["Secret 을 바꿔 생긴 버전", { ...record(), above: [notes({ ...own, "workers/triggered_by": "secret" })] }, false],
  ["다른 커밋을 적은 버전", { ...record(), above: [notes({ ...own, "workers/commit_sha": "e".repeat(40) })] }, false],
  ["맨 위만 이 작업의 것", { attempts: { "9001-1": attempt(), "9001-2": attempt() }, above: [notes({ ...own, "workers/triggered_by": "secret" }), { id: NEW2 }] }, false],
  ["맨 아래만 이 작업의 것", { attempts: { "9001-1": attempt(), "9001-2": attempt() }, above: [{}, { id: NEW2, ...notes({ "workers/tag": "gh-9001-2", "workers/triggered_by": "secret" }) }] }, false],
]) {
  const run = await go({ ...options, above: (options.above ?? [{}]).map((version) => ({ id: STRAY, ...version })) }, env);
  eq([run.code, run.writes], accepted ? [0, [UPLOAD, DEPLOY]] : [1, []], `저장만 된 버전 위에 ${accepted ? "올린다" : "올리지 않는다"}: ${name}`);
  ok(accepted || /실패  최신 저장 버전에서 이어받아도 됨 — .*업로드하지 않습니다/.test(run.text), `저장만 된 버전 위에 올리지 않는 까닭을 적는다: ${name}`);
}

// ---------------------------------------------------------------------------
// 12. 승격 — 그사이 바뀌면 보내지 않고, 답을 잃거나 목록이 늦어도 바르게 말한다
// ---------------------------------------------------------------------------
for (const [name, options, pattern] of [
  ["배포 도구가 대조하는 사이 PC 가 승격함", { onRequest: when(`cloudflare GET /versions/${NEW}`, 2, pcDeploys) }, new RegExp(`운영 배포가 바뀌어 보내지 않았습니다\\(${LIVE_DEPLOYMENT} → ${PC_DEPLOYMENT}, 버전 ${STRAY}\\)`)],
  ["승격 바로 앞에 PC 가 승격함", { onRequest: when(DEPLOYMENTS, 5, pcDeploys) }, /운영 배포가 바뀌어 보내지 않았습니다/],
  ["승격 바로 앞에 다른 버전이 위에 저장됨", { onRequest: when(VERSIONS, 6, pcSaves) }, new RegExp(`다른 버전이 저장돼 보내지 않았습니다\\(${STRAY}, ${NEW}\\)`)],
  ["승격 바로 앞에 다시 읽지 못함", { answers: { [DEPLOYMENTS]: [undefined, undefined, undefined, undefined, 500] } }, /중단: GET \/deployments: HTTP 500/],
]) {
  const stopped = await go(options);
  eq([stopped.code, stopped.writes, stopped.result.state, stopped.publicRuns.length], [1, [UPLOAD], "saved", 0], `${name}: 승격을 보내지 않는다`);
  ok(pattern.test(stopped.text) && /- 멈춘 까닭 — \S/.test(stopped.summary) && stopped.text.includes("이 실행은 운영을 바꾸지 않았습니다."), `${name}: 까닭을 적는다`);
}
{
  // 배포 목록을 읽는 차례: 6 = 승격한 바로 뒤 배포 도구, 7·8… = 끝에서 앞뒤 보기. 승격의 답을 놓치면 배포 도구가 거기서 멈춰 6 부터 앞뒤 보기다.
  const promote = `cloudflare ${DEPLOY}`;
  const old = (list) => list.filter((item) => item.id !== NEW_DEPLOYMENT);
  const UNSURE = "배포 목록에서 이 배포와 바로 앞 배포를 두 번 같게 읽지 못해 알 수 없음";
  const NO_TARGET = "되돌리기 대상(기록만): 확인하지 못함 — Cloudflare 화면의 배포 목록에서 이 배포 바로 앞의 버전을 봅니다";
  const slow = await go({ view: { [VERSIONS]: (list, count) => (count === 6 ? list.filter((item) => item.id !== NEW) : list) } });
  eq([slow.code, slow.result.state], [0, "promoted"], "저장한 버전이 다시 읽은 목록에 잠깐 안 보여도, 앞에서 확인했으므로 승격한다");
  for (const status of [400, 403, 409]) {
    const refused = await go({ answers: { [promote]: status } });
    eq([refused.code, refused.result.state, refused.publicRuns.length, "deployment_id" in refused.result], [1, "saved", 0, false], `승격이 거절되면(${status}) 저장만 된 것이고 배포 id 를 적지 않는다`);
    ok(refused.summary.includes(`- 멈춘 까닭 — 중단: POST /deployments: HTTP ${status} — 10013: `), `승격이 거절되면(${status}) 상태와 코드를 적는다`);
  }
  // 배포는 됐는데 답이나 목록이 늦거나 끊긴 것 — ‘저장만 됐다’ 고 하면 안 된다.
  const notYet = `배포 후 확인 실패: 현재 배포가 ${NEW} 100% 가 아닙니다 (${LIVE})`;
  for (const [name, options, sleeps, reason] of [
    ["답이 끊김", { delivered: { [promote]: "drop" } }, 2, "중단: The operation timed out [가림]"],
    ["처리하고 500 을 줌", { delivered: { [promote]: 500 } }, 2, "중단: POST /deployments: HTTP 500 — 10013: (서버의 글은 적지 않음)"],
    ["처리하고 빈 답을 줌", { delivered: { [promote]: "empty" } }, 2, "중단: POST /deployments: HTTP 200 — 오류 내용 없음"],
    ["배포 도구가 읽을 때만 목록이 늦음", { view: { [DEPLOYMENTS]: (list, count) => (count === 6 ? old(list) : list) } }, 2, notYet],
    ["목록이 네 번 늦음", { view: { [DEPLOYMENTS]: (list, count) => (count > 5 && count < 10 ? old(list) : list) } }, 5, notYet],
    ["답이 끊기고 목록이 한 번 떨어짐", { delivered: { [promote]: "drop" }, answers: { [DEPLOYMENTS]: [undefined, undefined, undefined, undefined, undefined, 500] } }, 3, "중단: The operation timed out [가림]"],
  ]) {
    const late = await go(options);
    eq([late.code, late.writes, late.result.state, late.result.deployment_id, late.result.promoted_at, late.result.rollback_version_id], [1, [UPLOAD, DEPLOY], "promoted", NEW_DEPLOYMENT, "2026-12-23 14:01:02 KST", LIVE], `승격됐는데 확인이 매끄럽지 않음(${name}): 승격됐다고 하고 배포 도구의 확인이 끝나지 않았으므로 1 이다`);
    eq(late.sleeps.slice(-sleeps), LOOK_AGAIN_MS.slice(0, sleeps), `승격됐는데 확인이 매끄럽지 않음(${name}): 두 번 같게 보일 때까지만 다시 본다`);
    ok(late.text.includes("배포는 됐지만") && late.summary.includes(`\n- 배포 도구의 확인(소스 해시·/health·공개 점검) — ${reason}\n`) && late.text.includes(`되돌리기 대상(기록만): ${LIVE}`), `승격됐는데 확인이 매끄럽지 않음(${name}): 까닭과 되돌리기 대상을 적는다`);
  }
  // 승격된 것은 알지만(답을 받았거나 꼬리표를 한 번 봄) 배포 목록에서 앞뒤를 확인하지 못한 것 — 되돌리기 대상을 지어내지 않고, 없는 다른 배포를 말하지도 않는다(재검토 R2·R9).
  for (const [name, options, looks = 5] of [
    ["답은 왔는데 목록에 끝내 나타나지 않음", { view: { [DEPLOYMENTS]: (list, count) => (count > 6 ? old(list) : list) } }],
    ["답은 왔는데 목록이 계속 떨어짐", { answers: { [DEPLOYMENTS]: [undefined, undefined, undefined, undefined, undefined, undefined, 500, 500, 500, 500, 500] } }],
    ["바로 앞 배포가 끝내 보이지 않음", { view: { [DEPLOYMENTS]: (list, count) => (count > 6 ? list.slice(0, 1) : list) } }],
    ["마지막에 한 번만 보임", { view: { [DEPLOYMENTS]: (list, count) => (count > 6 && count < 11 ? old(list) : list) } }],
    ["볼 때마다 앞 배포가 다름", { view: { [DEPLOYMENTS]: (list, count) => (count > 6 ? [list[0], { ...list[1], id: `${count}` }] : list) } }],
    ["답이 끊기고 목록에 처음 한 번만 보임", { delivered: { [promote]: "drop" }, view: { [DEPLOYMENTS]: (list, count) => (count > 6 ? old(list) : list) } }],
    ["답이 끊기고 목록에 마지막 한 번만 보임", { delivered: { [promote]: "drop" }, view: { [DEPLOYMENTS]: (list, count) => (count > 5 && count < 10 ? old(list) : list) } }],
  ]) {
    const unsure = await go(options);
    eq([unsure.code, unsure.writes, unsure.result.state, unsure.result.deployment_id, "rollback_version_id" in unsure.result], [1, [UPLOAD, DEPLOY], "promoted", NEW_DEPLOYMENT, false], `승격 뒤 앞뒤를 확인하지 못함(${name}): 승격됐다고 하고 1 이며 되돌리기 대상을 적지 않는다`);
    eq(unsure.sleeps.slice(-looks), [...LOOK_AGAIN_MS], `승격 뒤 앞뒤를 확인하지 못함(${name}): 정해 둔 만큼 다시 본다`);
    ok(unsure.text.includes(`실패  지금 운영 배포 = 이 배포 — ${UNSURE}`) && unsure.text.includes(`실패  바로 앞 배포 = 확인했던 운영 배포 — ${UNSURE}`) && unsure.text.includes(NO_TARGET) && !unsure.text.includes("다른 배포") && unsure.summary.includes(`| 확인한 운영 버전 | ${LIVE} (#405) |`), `승격 뒤 앞뒤를 확인하지 못함(${name}): 모른다고만 적는다`);
  }
  const elsewhere = (shares, message) => ({ answers: { [promote]: 503 }, onRequest: when(promote, 1, ({ deploy }) => { deploy(PC_DEPLOYMENT, shares, message); }) });
  for (const [name, options] of [
    ["목록에 끝내 나타나지 않음", { delivered: { [promote]: "drop" }, view: { [DEPLOYMENTS]: (list, count) => (count > 5 ? old(list) : list) } }],
    ["보내다 끊겨 되지 않음", { answers: { [promote]: "drop" } }],
    ["200 인데 실패라고 글로 답함", { answers: { [promote]: "softText" } }],
    ["답이 끊기고 목록이 계속 떨어짐", { delivered: { [promote]: "drop" }, answers: { [DEPLOYMENTS]: [undefined, undefined, undefined, undefined, undefined, 500, 500, 500, 500, 500] } }],
    // Codex 재검토 R3: 이 버전이 들어 있다고 이 실행의 승격은 아니다.
    ["되지 않은 그때 다른 곳이 새 버전을 10% 만 배포함", elsewhere([{ version_id: NEW, percentage: 10 }, { version_id: LIVE, percentage: 90 }])],
    ["되지 않은 그때 다른 곳이 새 버전을 100% 배포함", elsewhere([{ version_id: NEW, percentage: 100 }], `${APP} sha256:${SOURCE_SHA} (이전 ${LIVE})`)],
    ["되지 않은 그때 꼬리표의 앞부분만 같은 배포가 생김", elsewhere([{ version_id: NEW, percentage: 100 }], `${APP} ${MARK}1`)],
  ]) {
    const unknown = await go(options);
    eq([unknown.code, unknown.writes, unknown.result.state, unknown.result.version_id, "deployment_id" in unknown.result], [1, [UPLOAD, DEPLOY], "promote_unknown", NEW, false], `승격됐는지 모름(${name}): 저장만 됐다고도, 승격됐다고도 하지 않는다`);
    eq(unknown.sleeps.slice(-LOOK_AGAIN_MS.length), [...LOOK_AGAIN_MS], `승격됐는지 모름(${name}): 정해 둔 만큼 다시 본다`);
    ok(unknown.text.includes(`버전 ${NEW} 의 승격 요청을 보냈지만 운영에 들어갔는지 확인하지 못했습니다. 다시 돌리기 전에 check 로 지금 운영 버전을 봅니다.`) && !unknown.text.includes("되돌리기 대상") && !unknown.summary.includes("되돌리기 대상") && unknown.summary.includes("- 멈춘 까닭 — 배포 목록에서 이 실행의 배포를 찾지 못했습니다."), `승격됐는지 모름(${name}): 무엇을 볼지 적는다`);
  }
  // 배포 목록에 메모가 없어도 답으로 받은 id 로 찾는다. 앞 배포가 한 번 늦게 보인 것은 다시 보고 넘어간다.
  for (const [name, change] of [["목록에 메모가 없음", (list) => list.map(({ annotations, ...item }) => item)], ["앞 배포가 한 번 늦게 보임", (list, count) => (count === 7 ? list.slice(0, 1) : list)], ["목록이 한 번 비어 있음", (list, count) => (count === 7 ? [] : list)]]) {
    eq((await go({ view: { [DEPLOYMENTS]: change } })).code, 0, `승격 뒤 두 번 같게 보이면 된다: ${name}`);
  }
  // Codex 처음 검토 1번: 다시 읽은 뒤 승격 바로 앞의 틈에 PC 가 승격하면 막을 길은 없다. 덮은 것을 알리고 1 로 끝나며, 되돌리기 대상은 실제로 앞에 있던 버전이다.
  // 재검토 R2: 덮은 배포가 목록에 늦게 나타나도(처음 볼 때는 안 보임) 두 번째에 달라진 것을 보고 다시 본다.
  const late = (list, count) => (count < 8 ? list.filter((item) => item.id !== PC_DEPLOYMENT) : list);
  for (const [name, view, looks] of [["바로 보임", undefined, 2], ["한 번 늦게 보임", { [DEPLOYMENTS]: late }, 3]]) {
    const raced = await go({ onRequest: when(promote, 1, pcDeploys), view });
    eq([raced.code, raced.writes, raced.result.state, raced.result.deployment_id, raced.result.rollback_version_id, raced.result.previous_version_id], [1, [UPLOAD, DEPLOY], "promoted", NEW_DEPLOYMENT, STRAY, LIVE], `승격 바로 앞에 끼어든 배포를 덮으면(${name}) 성공으로 끝나지 않고, 되돌리기 대상은 그 버전이다`);
    ok(raced.text.includes(`실패  바로 앞 배포 = 확인했던 운영 배포 — 그 사이 다른 배포 ${PC_DEPLOYMENT} 가 있었고 이 배포가 그것을 덮었음`) && raced.text.includes(`되돌리기 대상(기록만): ${STRAY}`) && raced.summary.includes(`| 되돌리기 대상(기록만) | ${STRAY} |`) && raced.summary.includes(`| 확인한 운영 버전 | ${LIVE} (#405) |`), `무엇을 덮었는지 적는다(${name})`);
    eq(raced.sleeps.slice(-looks), LOOK_AGAIN_MS.slice(0, looks), `두 번 같게 보일 때까지 본다(${name})`);
  }
  const split = await go({ onRequest: when(promote, 1, ({ deploy }) => { deploy(PC_DEPLOYMENT, [{ version_id: LIVE, percentage: 50 }, { version_id: OLD, percentage: 50 }]); }) });
  eq([split.code, "rollback_version_id" in split.result, split.text.includes(NO_TARGET), split.text.includes(`그 사이 다른 배포 ${PC_DEPLOYMENT} 가 있었고`)], [1, false, true, true], "끼어든 것이 두 버전에 나눈 배포면 되돌리기 대상을 지어내지 않는다");
  // 재검토 R3: 승격한 뒤 다른 곳이 같은 버전을 10% 로 나눠 배포해도, 이 배포와 그 앞은 바르게 적는다.
  const shared = await go({ onRequest: when(DEPLOYMENTS, 7, ({ deploy }) => { deploy(PC_DEPLOYMENT, [{ version_id: NEW, percentage: 10 }, { version_id: LIVE, percentage: 90 }]); }) });
  eq([shared.code, shared.result.state, shared.result.deployment_id, shared.result.rollback_version_id, shared.text.includes(`실패  지금 운영 배포 = 이 배포 — 그 뒤에 다른 배포 ${PC_DEPLOYMENT} 가 이어졌음`), shared.text.includes(`통과  바로 앞 배포 = 확인했던 운영 배포 — ${LIVE_DEPLOYMENT}`)], [1, "promoted", NEW_DEPLOYMENT, LIVE, true, true], "같은 버전이 들어 있는 뒤의 배포를 이 실행의 배포로 적지 않는다");
  for (const [name, count, looks] of [["배포 도구의 확인 앞", 6, 2], ["배포 도구의 확인 뒤", 7, 2], ["끝에서 두 번 보는 사이", 8, 3]]) {
    const replaced = await go({ onRequest: when(DEPLOYMENTS, count, ({ make, add, deploy }) => { add(make(STRAY, 407)); deploy(PC_DEPLOYMENT, [{ version_id: STRAY, percentage: 100 }]); }) });
    eq([replaced.code, replaced.result.state, replaced.result.deployment_id, replaced.result.rollback_version_id], [1, "promoted", NEW_DEPLOYMENT, LIVE], `승격한 뒤 다른 배포가 이어짐(${name}): 저장만 됐다고 하지 않는다`);
    eq(replaced.sleeps.slice(-looks), LOOK_AGAIN_MS.slice(0, looks), `승격한 뒤 다른 배포가 이어짐(${name}): 두 번 같게 보일 때까지 본다`);
    ok(replaced.text.includes(`실패  지금 운영 배포 = 이 배포 — 그 뒤에 다른 배포 ${PC_DEPLOYMENT} 가 이어졌음`), `승격한 뒤 다른 배포가 이어짐(${name}): 지금은 다른 배포라고 적는다`);
  }
}
{
  const retried = await go({ publicStatus: [1, 0] });
  eq([retried.code, retried.pauses, retried.publicRuns.length, retried.result.public_checks], [0, [PUBLIC_CHECK_RETRY_MS], 2, "148/148"], "공개 점검이 한 번 떨어지면 30초 뒤 한 번 더 본다");
  for (const [name, options] of [["공개 점검이 두 번 떨어짐", { publicStatus: [1, 1] }], ["운영 소스가 올린 것과 다름", { servedSource: "// other\n" }], ["/health 가 앞 판을 알림", { health: "V22.9.998-OLD" }]]) {
    const failed = await go(options);
    eq([failed.code, failed.writes, failed.result.state], [1, [UPLOAD, DEPLOY], "promoted"], `${name}: 떨어졌다고 알리고 스스로 되돌리지 않는다`);
    ok(failed.text.includes("스스로 되돌리지 않습니다") && failed.text.includes(`되돌리기 대상(기록만): ${LIVE}`) && failed.summary.startsWith("## 멈춤 — 배포\n"), `${name}: 배포는 됐다는 것과 되돌리기 대상을 적는다`);
  }
}
{
  // 관문만 따로: 열어 준 쓰기 하나만, 한 번만, 이 실행이 저장한 버전 하나를 100% 로만 보낸다.
  const seen = { deploymentId: LIVE_DEPLOYMENT, versionId: LIVE, latestId: LIVE };
  const base = `${API_BASE}/accounts/${ACCOUNT}/workers/scripts/kakao-accountbook`;
  const headers = { authorization: `Bearer ${TOKEN}` };
  const body = (versions) => JSON.stringify({ strategy: "percentage", versions, annotations: { "workers/message": "m" } });
  const form = () => { const data = new FormData(); data.append("metadata", new Blob([JSON.stringify({ bindings: [], annotations: {} })])); data.append("index.js", new Blob(["x"])); return data; };
  const start = (result = { state: "unchanged" }) => { const fake = world(); return { fake, result, gate: createProductionGate({ fetch: fake.fetch, token: TOKEN, accountId: ACCOUNT, mark: MARK, result, onSaved: ({ id }) => { result.version_id = id; result.state = "saved"; }, onPromoted: ({ id }) => { result.deployment_id = id; result.state = "promoted"; } }) }; };
  const save = (gate, url = `${base}/versions?bindings_inherit=strict`, method = "POST") => gate.fetch(url, { method, headers, body: form() });
  const promote = (gate, versions = [{ version_id: NEW, percentage: 100 }]) => gate.fetch(`${base}/deployments`, { method: "POST", headers, body: body(versions) });
  const posted = (fake) => fake.requests.filter((request) => request.method !== "GET").length;
  for (const [name, open, act] of [
    ["아무것도 열지 않음", null, (gate) => save(gate)], ["저장만 열었는데 승격", "save", (gate) => promote(gate)], ["승격만 열었는데 저장", "promote", (gate) => save(gate)],
    ["Secret 바꾸기", "save", (gate) => gate.fetch(`${base}/secrets`, { method: "PUT", headers, body: "{}" })], ["설정 바꾸기", "save", (gate) => gate.fetch(`${base}/settings`, { method: "PATCH", headers, body: "{}" })],
    ["저장 주소에 다른 방법", "save", (gate) => save(gate, undefined, "PUT")], ["이어받기를 엄하게 보지 않는 저장", "save", (gate) => save(gate, `${base}/versions`)],
    ["강제 승격", "promote", (gate) => gate.fetch(`${base}/deployments?force=true`, { method: "POST", headers, body: body([{ version_id: NEW, percentage: 100 }]) })],
    ["Worker 지우기", "save", (gate) => gate.fetch(base, { method: "DELETE", headers })], ["다른 Worker 에 저장", "save", (gate) => save(gate, `${API_BASE}/accounts/${ACCOUNT}/workers/scripts/other/versions?bindings_inherit=strict`)],
    ["사이트에 쓰기", "save", (gate) => gate.fetch("https://malhaebook.com/health", { method: "POST", body: "{}" })],
    ["다른 버전 승격", "promote", (gate) => promote(gate, [{ version_id: STRAY, percentage: 100 }])], ["절반만 승격", "promote", (gate) => promote(gate, [{ version_id: NEW, percentage: 50 }])],
    ["두 버전에 나눈 승격", "promote", (gate) => promote(gate, [{ version_id: NEW, percentage: 100 }, { version_id: LIVE, percentage: 0 }])],
  ]) {
    const { fake, gate, result } = start({ state: "saved", version_id: NEW });
    if (open) gate.allow(open, seen);
    await assert.rejects(() => act(gate), /보내지 않았습니다/);
    eq([posted(fake), result.state], [0, "saved"], `관문이 보내지 않는다: ${name}`);
  }
  const { fake, gate, result } = start();
  const lines = [];
  const limits = [];
  const timeout = AbortSignal.timeout;
  AbortSignal.timeout = (ms) => { limits.push(ms); return timeout.call(AbortSignal, ms); };
  try {
    gate.allow("save", seen);
    await save(gate).then((response) => lines.push(response.status));
    await assert.rejects(() => save(gate), /열어 두지 않은 쓰기/);
    gate.allow("promote");
    await promote(gate).then((response) => lines.push(response.status));
    await assert.rejects(() => promote(gate), /열어 두지 않은 쓰기/);
  } finally { AbortSignal.timeout = timeout; }
  eq([lines, posted(fake), result], [[200, 200], 2, { state: "promoted", version_id: NEW, deployment_id: NEW_DEPLOYMENT }], "열어 준 쓰기는 한 번씩만 나가고, 새 id 가 든 답을 받으면 바로 적는다");
  eq(limits, [30000, 30000, 120000, 30000, 30000, 30000], "다시 읽느라 쓴 시간을 빼지 않게, 보낼 때 시간 한도를 새로 준다(저장 2분·승격 30초)");
  const site = await gate.fetch("https://malhaebook.com/health", {});
  eq([site.status, (await site.json()).alive], [200, true], "사이트 읽기는 그대로 지나간다");
  const refused = await gate.fetch(`${base}/versions/not-there`, { headers });
  eq([refused.status, await refused.json()], [404, { success: false, errors: [{ code: 100146, message: "(서버의 글은 적지 않음)" }], result: null }], "오류 답에서 상태와 숫자 코드만 남긴다");
  eq(await savedByThisWorkflow({ version: undefined, github: { get: () => { throw new Error("부르지 않는다"); } }, owner: "owner", used: new Set() }), false, "버전을 읽지 못하면 이 작업의 것으로 보지 않는다");
}

// ---------------------------------------------------------------------------
// 13. 대조 함수와 글
// ---------------------------------------------------------------------------
{
  eq(liveVersionProblems({ resources: { bindings: [] } }), ["운영 버전의 바인딩 목록을 읽지 못했습니다"], "바인딩이 비면 통과로 보지 않는다");
  eq(liveVersionProblems(undefined).length, 1, "버전을 읽지 못해도 통과로 보지 않는다");
  ok(uploadChecks({ record: {}, snapshot: {}, local: { appVersion: APP, sha256: SOURCE_SHA, bytes: 1 }, commit: COMMIT, liveVersionId: LIVE, latest: { id: LIVE, number: 405 }, localNamed: null }).every((row) => !row.ok), "빈 기록은 하나도 통과하지 못한다");
  const good = () => ({
    record: {
      mode: "upload", script: "kakao-accountbook", app_version: APP, commit: COMMIT, sha256: SOURCE_SHA, bytes: 61, live: { version_id: LIVE }, differences: [], read_back: { ok: true, attempts: 1 },
      inherit: { version_id: "latest", latest_version_id: STRAY, after_upload: { listed: true, below_version_id: STRAY } }, uploaded: { version_id: NEW, number: 407, startup_time_ms: 7, named_handlers: named().reverse() },
      metadata_sent: { bindings: liveBindings().reverse().map(({ name }) => ({ type: "inherit", name, version_id: "latest" })) },
    },
    snapshot: { version: { id: LIVE, resources: { bindings: liveBindings(), script: { handlers: ["scheduled", "fetch", "route"] } } } },
    local: { appVersion: APP, sha256: SOURCE_SHA, bytes: 61 }, commit: COMMIT, liveVersionId: LIVE, latest: { id: STRAY, number: 406 }, localNamed: named(),
  });
  const failing = (change) => { const given = good(); change(given); return uploadChecks(given).filter((row) => !row.ok).map((row) => row.label); };
  eq(failing(() => {}), [], "맞는 기록은 차례가 달라도 모두 통과한다");
  eq(uploadChecks({ ...good(), record: { ...good().record, inherit: { ...good().record.inherit, after_upload: { listed: false } } } }).filter((row) => !row.ok || /승격할 때 다시 봄/.test(row.detail)).map((row) => [row.ok, row.label]), [[true, "이어받은 버전 바로 위에 저장됨"]], "목록에 아직 없으면 승격할 때 다시 본다고 적고 넘어간다");
  for (const [name, label, change] of [
    ["다른 기록", "올린 판", (g) => { g.record.mode = "promote"; }], ["다른 Worker", "올린 판", (g) => { g.record.script = "other"; }], ["다른 판", "올린 판", (g) => { g.record.app_version = "V22.9.998-OLD"; }],
    ["다른 소스", "올린 소스 = 이 커밋의 번들", (g) => { g.record.sha256 = "e".repeat(64); }], ["크기가 다름", "올린 소스 = 이 커밋의 번들", (g) => { g.record.bytes = 60; }], ["다른 커밋", "올린 커밋", (g) => { g.record.commit = "e".repeat(40); }],
    ["견준 버전이 다름", "견준 버전 = 운영 버전", (g) => { g.record.live.version_id = OLD; }], ["적어 둔 버전이 다름", "견준 버전 = 운영 버전", (g) => { g.snapshot.version.id = OLD; }],
    ["정한 버전에서 이어받음", "이어받은 버전 = 올리기 전의 최신 버전", (g) => { g.record.inherit.version_id = STRAY; }], ["최신 버전이 다름", "이어받은 버전 = 올리기 전의 최신 버전", (g) => { g.record.inherit.latest_version_id = LIVE; }],
    ["다시 읽지 못함", "저장된 버전을 다시 읽음", (g) => { g.record.read_back = { ok: false }; }], ["바로 아래가 다름", "이어받은 버전 바로 위에 저장됨", (g) => { g.record.inherit.after_upload.below_version_id = LIVE; }], ["목록을 본 적이 없음", "이어받은 버전 바로 위에 저장됨", (g) => { delete g.record.inherit.after_upload; }],
    ["다른 곳이 있음", "운영 버전과 다른 곳 없음", (g) => { g.record.differences = ["x"]; }], ["대조 결과가 없음", "운영 버전과 다른 곳 없음", (g) => { delete g.record.differences; }],
    ["새 값을 보냄", "보낸 바인딩이 모두 이어받기", (g) => { g.record.metadata_sent.bindings[0].type = "plain_text"; }], ["버전을 정해 보냄", "보낸 바인딩이 모두 이어받기", (g) => { g.record.metadata_sent.bindings[0].version_id = STRAY; }],
    ["이름이 다름", "보낸 바인딩 이름 = 운영 바인딩 이름", (g) => { g.record.metadata_sent.bindings[0].name = "OTHER"; }], ["내보내기가 다름", "저장된 버전의 내보내기 목록 = 이 번들의 목록", (g) => { g.localNamed[0].handlers = ["fetch"]; }],
    ["id 가 아님", "새 버전 id", (g) => { g.record.uploaded.version_id = "latest"; }], ["운영 버전 그대로", "새 버전 id", (g) => { g.record.uploaded.version_id = LIVE; }], ["최신 버전 그대로", "새 버전 id", (g) => { g.record.uploaded.version_id = STRAY; }],
    ["번호가 없음", "새 버전 번호 = 바로 다음 번호", (g) => { g.record.uploaded.number = null; }], ["번호가 글자", "새 버전 번호 = 바로 다음 번호", (g) => { g.latest.number = "40"; g.record.uploaded.number = "401"; }], ["시작 시간이 없음", "시작 시간", (g) => { g.record.uploaded.startup_time_ms = null; }],
  ]) eq(failing(change), [label], `기록 대조가 그 줄만 떨어진다: ${name}`);
  const lacking = good();
  lacking.snapshot.version.resources.script.handlers = ["fetch"];
  eq(uploadChecks(lacking).filter((row) => !row.ok).map((row) => row.detail), ["handlers 가 다릅니다"], "운영 버전의 어디가 다른지 적는다");
  eq(failing((g) => { g.record.metadata_sent.bindings.pop(); }), ["보낸 바인딩이 모두 이어받기", "보낸 바인딩 이름 = 운영 바인딩 이름"], "바인딩을 하나 덜 보내면 수와 이름이 모두 떨어진다");
  eq(failing((g) => { g.snapshot.version.resources.bindings.pop(); g.record.metadata_sent.bindings.shift(); }), ["보낸 바인딩이 모두 이어받기", "보낸 바인딩 이름 = 운영 바인딩 이름", "운영 바인딩 종류·변수·handlers"], "운영도 보낸 것도 하나씩 적으면 서로 같아도 떨어진다");
  const note = { "workers/message": `${APP} sha256:${"a".repeat(64)}`, "workers/commit_sha": COMMIT, "workers/triggered_by": "version_upload" };
  eq(isToolUpload({ annotations: note, metadata: { source: "api" } }), true, "배포 도구가 저장한 버전을 알아본다");
  for (const [name, version] of [["설명 없음", {}], ["메시지 꼴이 다름", { annotations: { ...note, "workers/message": "deploy" }, metadata: { source: "api" } }], ["커밋 없음", { annotations: { ...note, "workers/commit_sha": "" }, metadata: { source: "api" } }], ["다른 일로 생김", { annotations: { ...note, "workers/triggered_by": "secret" }, metadata: { source: "api" } }], ["대시보드", { annotations: note, metadata: { source: "dash" } }]]) eq(isToolUpload(version), false, `배포 도구의 업로드가 아니다: ${name}`);
  const table = summaryMarkdown({ mode: "release", state: "unchanged", checks: [{ ok: false, label: "a|b", detail: "c\nd" }] }, 1);
  ok(table.includes("- a b — c d"), "요약의 표가 깨지지 않게 바꾼다");
  eq(describeOutcome({ mode: null, state: "unchanged" }, 2), UNTOUCHED, "시작도 못 하면 바꾼 것이 없다고 적는다");
}

// ---------------------------------------------------------------------------
// 14. 모든 실행의 출력과 요약
// ---------------------------------------------------------------------------
const leaks = [TOKEN, encodeURIComponent(TOKEN), Buffer.from(TOKEN).toString("base64").slice(0, 24), GITHUB, ACCOUNT, EMAIL, "plain-value-", "keep-out", "server-wrote-this", "127.0.0.1"];
ok(everyOutput.length > 300, "실행을 백오십 번 넘게 본다");
eq(leaks.filter((secret) => everyOutput.some((text) => text.includes(secret))), [], "토큰·계정 번호·이메일·바인딩 값·서버가 쓴 오류 글이 어느 출력에도 없다");
eq(everyOutput.filter((text) => /deploy-worker-version\.mjs|--promote|--rollback|wrangler/.test(text)).length, 0, "실행할 수 있는 배포·되돌리기 명령이 어느 출력에도 없다");
eq(everyOutput.flatMap((text) => text.split("\n")).filter((text) => /\b(undefined|NaN|null)\b|\[object/.test(text)), [], "비어 있는 값이 글자로 나온 줄이 없다");
eq(everyOutput.filter((text) => /^ +$/m.test(text)).length, 0, "빈칸만 있는 줄을 찍지 않는다");
eq(everyOutput.filter((text) => /upload-[0-9a-f-]+\.json|promote-[0-9a-f-]+\.json/.test(text)).length, 0, "남지 않는 기록 파일의 자리가 어느 출력에도 없다");
eq(everyOutput.filter((text) => /^\s*::|##\[/m.test(text)).length, 0, "GitHub 의 작업 명령으로 읽힐 줄이 어느 출력에도 없다");

// 스크립트로 돌리면(넣은 값이 틀려 네트워크에 나가지 않는다) 끝 값과 실행 화면의 요약이 나온다.
{
  const folder = mkdtempSync(join(tmpdir(), "deploy-from-github-"));
  try {
    const path = join(folder, "summary.md");
    const child = spawnSync(process.execPath, [resolve(root, "tools/deploy-from-github.mjs")], { cwd: folder, encoding: "utf8", windowsHide: true, env: { ...process.env, ...baseEnv({ PATH: process.env.PATH ?? "", HOME: folder, DEPLOY_COMMIT: "main" }), GITHUB_STEP_SUMMARY: path } });
    eq([child.status, child.stderr], [2, ""], "넣은 값이 틀리면 끝 값이 2 다");
    ok(child.stdout.includes("commit 이 40자리 커밋 값이 아닙니다") && child.stdout.includes("결과 {\"state\":\"unchanged\"}") && !child.stdout.includes(TOKEN), "까닭과 결과 줄을 찍는다");
    ok(readFileSync(path, "utf8").startsWith("## 멈춤 — 배포\n"), "실행 화면의 요약을 쓴다");
    const quiet = spawnSync(process.execPath, [resolve(root, "tools/deploy-from-github.mjs")], { cwd: folder, encoding: "utf8", windowsHide: true, env: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "" } });
    eq([quiet.status, quiet.stdout.includes("요약을 쓰지 못했습니다")], [2, false], "요약 자리가 없는 곳에서도 조용히 끝난다");
  } finally { rmSync(folder, { recursive: true, force: true }); }
}

// ---------------------------------------------------------------------------
// 15. 쓰는 법 문서
// ---------------------------------------------------------------------------
const guide = read("docs/DEPLOY_FROM_GITHUB.md");
eq(["mode", "app_version", "commit", "live_version", "allow_any_time", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"].filter((name) => !guide.includes(`\`${name}\``)), [], "문서가 넣는 칸과 비밀값 이름을 모두 설명한다");
ok(!/--rollback|--promote|--allow-pre-seoul-db|previous_uploads|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/.test(guide), "문서에 되돌리기·승격 명령이나 버전 id 가 없다");
{
  const table = guide.slice(guide.indexOf("| 요약의 말 |"), guide.indexOf("‘최신 저장 버전에서")).split("\n").filter((line) => line.startsWith("| ")).slice(1).map((line) => line.split(" | ")[0].slice(2));
  const said = ["unchanged", "save_unknown", "saved", "promote_unknown", "promoted"].map((state) => describeOutcome({ mode: "release", state, version_id: NEW }, 1));
  eq(said.map((text, at) => text.includes(table[at])), [true, true, true, true, true], "멈췄을 때 표가 도구가 실제로 하는 말 다섯을 차례대로 설명한다");
  eq(new Set(said).size, 5, "다섯 상태의 말이 서로 다르다");
  ok(/^요약이 없다/.test(table[5]) && table.length === 6, "실행이 끊겨 요약이 없을 때 볼 것도 있다");
  const labels = [...guide.matchAll(/^‘([^’]+)’ 이 떨어지면/gm)].map((match) => match[1]);
  eq([labels.length, labels.filter((label) => !toolSource.includes(`"${label}"`))], [2, []], "문서가 따로 설명하는 확인 둘의 이름이 도구의 것과 같다");
  ok(guide.includes(`시작하고 ${PROMOTE_WITHIN_MS / 60000}분이 지나면 저장도 승격도 시작하지 않는다`), "문서의 시간이 도구의 값과 같다");
}

console.log(`GitHub 배포 작업 검사 통과 (${checks} checks)`);
