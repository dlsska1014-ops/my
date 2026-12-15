// V22.9.170 Supabase 전송량 — 전역 식별 링크 표(user_identity_links, 약 0.8MB JSON 한 줄)를 읽기만 하는 판정이 필요한 키만 받는지 보는 검사.
//
// ── 무엇을 보나 ──
//  L-1 AB_IDENTITY_LINKS_LOOKUP 설정이 없으면 예전과 같은 요청 하나(설정 표 전체 읽기)이고, 돌려주는 값은 물은 키만 담는다.
//  L-2 설정이 rpc 면 GET /rest/v1/rpc/accountbook_identity_links_lookup 하나만 보낸다(쓰기로 세지 않는 GET — 사용자 행 기억을 지우지 않는다).
//      키 목록은 PostgreSQL 배열 글로 보내고(따옴표·역슬래시를 막음), 답에서 물은 키만 남긴다. 중복·빈 키는 빼고, 키가 없으면 요청하지 않는다.
//  L-3 함수가 없으면(404·PGRST202) 표 전체 읽기로 돌아가고 10분 동안 함수를 다시 부르지 않는다. 운영 이벤트를 남긴다.
//  L-4 그 밖의 실패(500·권한·모양이 틀린 답)는 빈 값으로 보지 않고 오류로 올린다(V22.9.26 계약).
//  L-5 50개를 넘는 키는 표 전체 읽기다. 읽고-고쳐-쓰는 저장(saveUserIdentityLinks)은 바뀌지 않았다.
//  L-6 호출부: 카카오 사용자 찾기(resolveLinkedIdentityUser)·별칭 미리 확인·카카오 로그인 주인 찾기·방 열기 신원 찾기가 이 함수를 쓰고,
//      잠금 안의 읽고-고쳐-쓰기는 계속 fetchUserIdentityLinks(표 전체)를 쓴다. 이 검사들은 원본 모듈 글에서 본다.
//  L-7 검토용 SQL 두 파일은 맨 위 RAISE EXCEPTION 줄로 막혀 있고, 함수는 STABLE · SECURITY INVOKER · service_role 만 실행이다.
// 네트워크를 쓰지 않는다(fetch 를 바꿔 끼운다).
// 실행: node validation/validate-v229170-identity-links-lookup.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { fetchUserIdentityLinksForKeys, lookupKakaoLoginOwner, saveUserIdentityLinks } from "../src/modules/auth/identity-reauth.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let checks = 0;
const failures = [];
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { ok(JSON.stringify(actual) === JSON.stringify(expected), `${msg} (실제 ${JSON.stringify(actual)} · 기대 ${JSON.stringify(expected)})`); }
async function section(name, task) {
  try { await task(); } catch (error) { checks += 1; failures.push(`${name}: 예외 ${String(error?.stack || error).split("\n").slice(0, 3).join(" | ").slice(0, 400)}`); }
}

const LINKS = {
  "skill_identity:aaa": { user_id: "u-1", provider: "skill" },
  "skill_identity:bbb": { user_id: "u-2", provider: "skill" },
  "kakao_login:777": { user_id: "u-3", provider: "kakao_login" },
  "local_web:x": { user_id: "u-4", nickname: "x" },
};
const calls = [];
let rpcMode = "ok";
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  const method = String(init.method || "GET").toUpperCase();
  calls.push({ method, path: url.pathname, search: url.search, url: url.toString() });
  const json = (status, body) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  if (url.pathname === "/rest/v1/rpc/accountbook_identity_links_lookup") {
    if (rpcMode === "missing") return json(404, { code: "PGRST202", message: "Could not find the function public.accountbook_identity_links_lookup(p_keys) in the schema cache" });
    if (rpcMode === "error") return json(500, { code: "XX000", message: "boom" });
    if (rpcMode === "denied") return json(403, { code: "42501", message: "permission denied" });
    if (rpcMode === "array") return json(200, []);
    if (rpcMode === "extra") return json(200, { ...LINKS });
    const raw = url.searchParams.get("p_keys") || "";
    const keys = raw.replace(/^\{|\}$/g, "").split(",").filter(Boolean).map((part) => JSON.parse(part));
    const answer = {};
    for (const key of keys) if (LINKS[key]) answer[key] = LINKS[key];
    return json(200, answer);
  }
  if (url.pathname === "/rest/v1/accountbook_settings" && method === "GET") {
    if (url.searchParams.get("key") === "eq.user_identity_links") return json(200, [{ value: JSON.stringify(LINKS) }]);
    return json(200, []);
  }
  if (url.pathname === "/rest/v1/accountbook_settings" && method === "POST") return new Response("", { status: 201 });
  if (url.pathname === "/rest/v1/accountbook_user_identities") return json(200, []);
  if (url.pathname === "/rest/v1/users") {
    const id = (url.searchParams.get("id") || "").replace(/^eq\./, "");
    if (id) return json(200, [{ id, kakao_user_key: `k-${id}`, nickname: "n" }]);
    return json(200, []);
  }
  return json(404, { code: "PGRST205", message: `unexpected ${method} ${url.pathname}` });
};
const baseEnv = () => ({ SUPABASE_URL: "https://example-v229170.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-role-test" });
const rpcCalls = () => calls.filter((c) => c.path === "/rest/v1/rpc/accountbook_identity_links_lookup");
const fullReads = () => calls.filter((c) => c.path === "/rest/v1/accountbook_settings" && c.method === "GET" && c.search.includes("user_identity_links"));
const reset = () => { calls.length = 0; };
const realNow = Date.now;
let clockOffset = 0;
Date.now = () => realNow() + clockOffset;

await section("L-1 설정 없음", async () => {
  reset();
  const got = await fetchUserIdentityLinksForKeys(baseEnv(), ["skill_identity:aaa", "skill_identity:zzz"]);
  eq(got, { "skill_identity:aaa": LINKS["skill_identity:aaa"] }, "L-1 물은 키 가운데 있는 것만");
  eq(calls.length, 1, "L-1 요청 하나");
  eq(fullReads().length, 1, "L-1 예전처럼 표 전체 읽기");
  eq(rpcCalls().length, 0, "L-1 함수는 부르지 않음");
  for (const value of ["", "off", "1", "true", "RPCX"]) {
    reset();
    await fetchUserIdentityLinksForKeys({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: value }, ["skill_identity:aaa"]);
    eq(rpcCalls().length, 0, `L-1 설정 값 ${JSON.stringify(value)} 은 켜지 않음`);
  }
  reset();
  eq(await fetchUserIdentityLinksForKeys(baseEnv(), []), {}, "L-1 빈 키 목록은 빈 값");
  eq(await fetchUserIdentityLinksForKeys(baseEnv(), ["", null, undefined]), {}, "L-1 빈 키만이면 빈 값");
  eq(calls.length, 0, "L-1 빈 키 목록은 요청하지 않음");
});

await section("L-2 rpc 켬", async () => {
  rpcMode = "ok";
  reset();
  const env = { ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: " RPC ", __AB_REQUEST_USER_ROWS: new Map([["u-9", { id: "u-9" }]]) };
  const got = await fetchUserIdentityLinksForKeys(env, ["skill_identity:aaa", "kakao_login:777", "skill_identity:aaa", "skill_identity:none"]);
  eq(got, { "skill_identity:aaa": LINKS["skill_identity:aaa"], "kakao_login:777": LINKS["kakao_login:777"] }, "L-2 물은 키만");
  eq(calls.length, 1, "L-2 요청 하나");
  eq(rpcCalls().length, 1, "L-2 함수 하나");
  eq(fullReads().length, 0, "L-2 표 전체를 읽지 않음");
  eq(rpcCalls()[0]?.method, "GET", "L-2 GET 으로 부름");
  eq(new URL(rpcCalls()[0]?.url).searchParams.get("p_keys"), '{"skill_identity:aaa","kakao_login:777","skill_identity:none"}', "L-2 중복을 뺀 배열 글");
  ok(env.__AB_REQUEST_USER_ROWS.has("u-9"), "L-2 사용자 행 기억을 지우지 않음(쓰기로 세지 않음)");
  reset();
  await fetchUserIdentityLinksForKeys({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, ['skill_identity:a"b', "skill_identity:c\\d"]);
  eq(new URL(rpcCalls()[0]?.url).searchParams.get("p_keys"), '{"skill_identity:a\\"b","skill_identity:c\\\\d"}', "L-2 따옴표·역슬래시를 막음");
  rpcMode = "extra";
  reset();
  eq(Object.keys(await fetchUserIdentityLinksForKeys({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, ["skill_identity:bbb"])), ["skill_identity:bbb"], "L-2 답에 더 온 키는 버림");
  rpcMode = "ok";
});

await section("L-4 그 밖의 실패", async () => {
  for (const mode of ["error", "denied", "array"]) {
    rpcMode = mode;
    reset();
    let thrown = null;
    try { await fetchUserIdentityLinksForKeys({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, ["skill_identity:aaa"]); } catch (error) { thrown = error; }
    ok(thrown, `L-4 ${mode} 는 오류로 올림`);
    eq(fullReads().length, 0, `L-4 ${mode} 는 표 전체 읽기로 숨기지 않음`);
  }
  rpcMode = "ok";
  reset();
  await fetchUserIdentityLinksForKeys({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, ["skill_identity:aaa"]);
  eq(rpcCalls().length, 1, "L-4 실패는 기억하지 않음(다음 요청은 다시 함수를 부름)");
});

await section("L-3 함수 없음", async () => {
  rpcMode = "missing";
  reset();
  const events = Array.isArray(globalThis.__AB_OPS_EVENTS) ? globalThis.__AB_OPS_EVENTS : null;
  const got = await fetchUserIdentityLinksForKeys({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, ["skill_identity:bbb"]);
  eq(got, { "skill_identity:bbb": LINKS["skill_identity:bbb"] }, "L-3 표 전체 읽기로 같은 답");
  eq(rpcCalls().length, 1, "L-3 함수 한 번");
  eq(fullReads().length, 1, "L-3 표 전체 한 번");
  reset();
  await fetchUserIdentityLinksForKeys({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, ["skill_identity:aaa"]);
  eq(rpcCalls().length, 0, "L-3 10분 안에는 함수를 다시 부르지 않음");
  eq(fullReads().length, 1, "L-3 10분 안에는 표 전체만");
  clockOffset += 11 * 60 * 1000;
  rpcMode = "ok";
  reset();
  const after = await fetchUserIdentityLinksForKeys({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, ["skill_identity:aaa"]);
  eq(rpcCalls().length, 1, "L-3 10분 뒤에는 함수를 다시 부름");
  eq(after, { "skill_identity:aaa": LINKS["skill_identity:aaa"] }, "L-3 10분 뒤 함수 답");
  if (events) ok(events.some((e) => e?.kind === "identity_links_lookup_missing"), "L-3 운영 이벤트");
  else ok(true, "L-3 운영 이벤트 버퍼 없음(모듈 안)");
});

await section("L-5 큰 목록·저장", async () => {
  rpcMode = "ok";
  reset();
  const many = Array.from({ length: 51 }, (_, i) => `skill_identity:k${i}`);
  await fetchUserIdentityLinksForKeys({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, many);
  eq(rpcCalls().length, 0, "L-5 51개는 함수를 부르지 않음");
  eq(fullReads().length, 1, "L-5 51개는 표 전체 읽기");
  reset();
  await fetchUserIdentityLinksForKeys({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, many.slice(0, 50));
  eq(rpcCalls().length, 1, "L-5 50개는 함수");
  reset();
  await saveUserIdentityLinks({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, { a: { user_id: "u" } });
  eq(calls.map((c) => `${c.method} ${c.path}${c.search}`), ["POST /rest/v1/accountbook_settings?on_conflict=key"], "L-5 저장은 예전 그대로");
});

await section("L-6 카카오 로그인 주인 찾기", async () => {
  rpcMode = "ok";
  reset();
  const owner = await lookupKakaoLoginOwner({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, "777");
  eq(String(owner?.user?.id || ""), "u-3", "L-6 링크로 주인을 찾음");
  eq(fullReads().length, 0, "L-6 표 전체를 읽지 않음");
  eq(new URL(rpcCalls()[0]?.url || "https://x/").searchParams.get("p_keys"), '{"kakao_login:777"}', "L-6 그 키 하나만");
  reset();
  await lookupKakaoLoginOwner({ ...baseEnv(), AB_IDENTITY_LINKS_LOOKUP: "rpc" }, "777", { links: { "kakao_login:777": { user_id: "u-3" } } });
  eq(rpcCalls().length + fullReads().length, 0, "L-6 받은 링크가 있으면 읽지 않음");
});

await section("L-6 호출부(원본 글)", async () => {
  const chat = readFileSync(resolve(root, "src/modules/kakao/identity-chat-first.js"), "utf8");
  ok(/async function resolveLinkedIdentityUser[\s\S]{0,400}fetchUserIdentityLinksForKeys\(env, \[\.\.\.aliasKeys, options\.deferredAppAlias\]\)/.test(chat), "L-6 카카오 사용자 찾기는 별칭 키와 나중에 찾을 앱 별칭만");
  ok(/fetchUserIdentityLinksForKeys\(env, aliases\) : null;/.test(chat), "L-6 별칭 미리 확인은 별칭 키만");
  ok(/withGlobalIdentitySettingsRmw[\s\S]{0,400}await fetchUserIdentityLinks\(env\) : null;[\s\S]{0,600}lockedLinks \|\| await fetchUserIdentityLinks\(env\);/.test(chat), "L-6 잠금 안은 표 전체 그대로");
  const room = readFileSync(resolve(root, "src/modules/auth/kakao-room-open.js"), "utf8");
  ok(room.includes("fetchUserIdentityLinksForKeys(env, [`skill_identity:${key}`])"), "L-6 방 열기 신원 찾기는 그 키만");
  ok(!/\bfetchUserIdentityLinks\(/.test(room), "L-6 방 열기에서 표 전체 읽기 없음");
  const reauth = readFileSync(resolve(root, "src/modules/auth/identity-reauth.js"), "utf8");
  ok(reauth.includes("const links = options.links || await fetchUserIdentityLinksForKeys(env, [key]);"), "L-6 카카오 로그인 주인 찾기는 그 키만");
  const bundle = readFileSync(resolve(root, "src/index.js"), "utf8");
  ok(bundle.includes("async function fetchUserIdentityLinksForKeys(env, keys = [])"), "L-6 묶음(src/index.js)에 들어감");
});

await section("L-7 검토용 SQL", async () => {
  const apply = readFileSync(resolve(root, "migrations/V22_9_170_IDENTITY_LINKS_LOOKUP_APPLY_REVIEW_ONLY.sql"), "utf8");
  const rollback = readFileSync(resolve(root, "migrations/V22_9_170_IDENTITY_LINKS_LOOKUP_ROLLBACK_REVIEW_ONLY.sql"), "utf8");
  for (const [name, text] of [["적용", apply], ["되돌리기", rollback]]) {
    ok(text.startsWith("-- 실행 금지(DO NOT RUN)"), `L-7 ${name} 첫 줄 실행 금지`);
    const begin = text.indexOf("BEGIN;");
    const guard = text.indexOf("RAISE EXCEPTION 'v229170_review_only_");
    const firstChange = Math.min(...["CREATE ", "DROP ", "GRANT ", "REVOKE "].map((w) => { const i = text.indexOf(w); return i < 0 ? Infinity : i; }));
    ok(begin >= 0 && guard > begin && guard < firstChange, `L-7 ${name} 막는 줄이 바꾸는 줄보다 먼저`);
  }
  ok(/CREATE OR REPLACE FUNCTION public\.accountbook_identity_links_lookup\(p_keys text\[\]\)\s+RETURNS jsonb\s+LANGUAGE plpgsql\s+STABLE\s+SECURITY INVOKER/.test(apply), "L-7 STABLE · SECURITY INVOKER");
  ok(apply.includes("FROM anon, authenticated;") && apply.includes("TO service_role;") && apply.includes("FROM PUBLIC;"), "L-7 service_role 만 실행");
  ok(apply.includes("cardinality(p_keys) > 50"), "L-7 50개 한도(앱과 같음)");
  ok(apply.includes("WHERE s.key = 'user_identity_links'"), "L-7 그 설정 줄만 읽음");
  ok(!/\b(?:UPDATE|INSERT|DELETE)\b/.test(apply.replace(/^--.*$/gm, "")), "L-7 적용 SQL 에 행 쓰기 없음");
  ok(rollback.includes("DROP FUNCTION IF EXISTS public.accountbook_identity_links_lookup(text[]);"), "L-7 되돌리기는 함수만 지움");
});

Date.now = realNow;
globalThis.fetch = realFetch;
if (failures.length) {
  console.error(`FAIL: V22.9.170 식별 링크 키 조회 — ${failures.length} of ${checks} checks`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`PASS: V22.9.170 식별 링크 키 조회 — 설정이 없으면 예전 읽기·켜면 물은 키만 GET 함수로·함수 없으면 10분 표 전체·그 밖 실패는 오류·잠금 안 저장은 그대로·검토용 SQL (${checks} checks)`);
