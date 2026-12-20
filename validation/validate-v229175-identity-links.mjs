// V22.9.175 저장소 전송량 — 전역 식별 링크 표(설정 표의 user_identity_links 한 줄, JSON)를 물은 만큼만 읽고 바뀐 별칭만 쓴다.
//
// ── 무엇을 보나 ──
//  1부 읽기 함수(auth/identity-reauth.js): 변수(AB_IDENTITY_LINKS_LOOKUP=rpc)가 없으면 요청·답이 앞 판과 같고(표 전체 읽기 하나), 켜면 물은 것만 함수
//      하나로 받는다(별칭은 주소가 아니라 본문에). 저장소가 함수 호출을 거절하거나 답의 모양(값의 사용자 번호까지)이 다르면 표 전체 읽기로 같은 답을 주고 10분
//      동안 함수를 부르지 않는다. 응답이 없는 실패와 표 전체 읽기의 실패·모양이 다른 답은 오류로 올린다(빈 값으로 보지 않는다 — V22.9.26).
//  2부 저장 함수: 켜면 바뀐 별칭만 잠금 주인과 함께 보내고(다른 별칭은 보내지도 바꾸지도 않는다), 읽은 뒤 누가 바꿨거나 잠금을 잃었으면 그 이름의 오류로
//      올린다. 거절이면 표 전체를 다시 읽어 같은 확인을 하고 예전처럼 저장하며, 결과를 모르는 실패와 저장했다고 답하지 않은 성공은 다시 쓰지 않는다. 저장
//      앞에는 늘 잠금 시한을 본다.
//  3부 로그인 수단 판정 셋(로그인 이름·카카오 로그인·카카오톡 채팅)은 켠 때와 끈 때 모두 정한 답이다.
//  4부 장면(메모리 저장소로 앱 전체): 카카오 기록·1:1 말·웹에서 먼저 가입한 카카오·주인이 다른 별칭·웹 화면·가입·방 단추를 끈 때 / 켠 때 / 함수가 없는 때 /
//      쓰기 함수만 거절되는 때로 돌려 답·화면·남은 표가 글자까지 같고, 켠 때의 저장소 호출 수가 끈 때와 같으며, 켠 때는 표 전체를 읽지도 쓰지도 않는다.
//  5부 겨루기: 잠금 안의 읽기와 저장 사이에 표가 바뀌어도 남의 별칭이 사라지지 않고, 같은 별칭이 바뀌었거나 잠금을 잃었으면 다시 시도하지 않고 이번 잇기를
//      그만둔다(답 앞이면 ‘다시 보내 주세요’, 답 뒤면 기록은 그대로) — 다음 말이 새로 읽고 판단한다. 호출 한도에 닿는 1:1 첫 말은 쓰기 함수가 거절돼도 별칭을
//      잇고, 바로 다음에 웹으로 로그인해도 같은 사람이다.
//  6부 검토용 SQL 두 장과 앱의 짝(이름·한도·접두사·잠금 이름·권한·실행 금지 줄·시험한 글의 해시), 표 전체를 읽고 쓰는 곳이 남은 자리.
// 네트워크를 쓰지 않는다. 실행: node validation/validate-v229175-identity-links.mjs
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { app, BASE, failure, fixture, intercept, settingValue, withClock } from "./lib-audit-v22934.mjs";
import {
  IDENTITY_LINKS_CHANGE_RPC_V229175 as CHANGE, IDENTITY_LINKS_LOCK_KEY as LOCK_KEY, IDENTITY_LINKS_LOOKUP_RPC_V229175 as LOOKUP,
  IDENTITY_LINKS_SETTING_KEY as LINKS_KEY, identityLinksRpcModel,
} from "./lib-identity-links-v229175.mjs";
import {
  ensureKakaoLoginUser, fetchUserIdentityLinksByPrefixV229175, fetchUserIdentityLinksForKeysV229175, fetchUserIdentityLinksForUserV229175, hasBackupLoginIdentity,
  hasKakaoLoginIdentity, identityLinksLoaderV229154, lookupKakaoLoginOwner, readUserIdentityLinksForChangeV229175, saveUserIdentityLinkChangesV229175,
} from "../src/modules/auth/identity-reauth.js";
import { roomReauthReachableV229154 } from "../src/modules/auth/room-reauth.js";
import { getKakaoIdentityAliases, persistIdentityAliases } from "../src/modules/kakao/identity-chat-first.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const results = [];
const ok = (cond, name) => { results.push({ ok: !!cond, name }); };
const show = (value) => { const text = typeof value === "string" ? value : JSON.stringify(value); return String(text).slice(0, 220); };
const eq = (actual, expected, name) => ok(JSON.stringify(actual) === JSON.stringify(expected), `${name} (실제 ${show(actual)} · 기대 ${show(expected)})`);
async function part(name, task) {
  try { await task(); } catch (error) { ok(false, `${name}: 예외로 끝났다 (${String(error?.stack || error).split(/\r?\n/).slice(0, 3).join(" | ").slice(0, 400)})`); }
}
const sorted = (links) => Object.fromEntries(Object.entries(links || {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const resetRpc = () => { if (globalThis.__AB_IDENTITY_LINKS_RPC_V229175) globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil = 0; };
const clearEvents = () => { if (globalThis.__AB_OPS_EVENTS) globalThis.__AB_OPS_EVENTS.length = 0; };
const rpcEvents = () => (globalThis.__AB_OPS_EVENTS || []).filter((event) => event.kind === "identity_links_rpc_unavailable").length;
async function caught(task) { try { await task(); return ""; } catch (error) { return String(error?.message || error); } }

// ── 작은 저장소 하나(1~3부) ──
const TABLE = {
  "skill_identity:aaa": { user_id: "u-1", provider: "skill", linked_at: "2026-01-01T00:00:00.000Z" },
  "skill_identity:bbb": { user_id: "u-2", provider: "skill", linked_at: "2026-01-01T00:00:00.000Z" },
  "kakao_login:777": { user_id: "u-3", provider: "kakao_login", linked_at: "2026-01-01T00:00:00.000Z" },
  "kakao_login:778": { user_id: "u-1", provider: "identity_merge", linked_at: "2026-01-01T00:00:00.000Z" },
  "local_web:x": { user_id: "u-4", provider: "local", nickname: "옛이름" },
  "local_webby:y": { user_id: "u-5", provider: "skill" },
  'skill_identity:따옴"표\\역,중{괄}호': { user_id: "u-6", provider: "skill" },
};
const FULL_READ = `GET accountbook_settings?key=eq.${LINKS_KEY}&select=value&limit=1`;
const FULL_WRITE = "POST accountbook_settings?on_conflict=key";
const nativeFetch = globalThis.fetch;
const realNow = Date.now;
const OWNER = "settings-rmw:v229175-test";
// 전역 식별 잠금을 잡은 요청이 받는 값(runtime/leases.js withGlobalIdentitySettingsRmw).
const lockOf = (assertFresh = () => {}) => ({ lease: { acquired: true, key: LOCK_KEY, owner: OWNER }, assertFresh });
// value = null 이면 그 줄이 아직 없는 저장소.
function store(value = TABLE) {
  const state = { value: value === null ? undefined : typeof value === "string" ? value : JSON.stringify(value), calls: [], respond: null, locks: [{ operation_key: LOCK_KEY, owner: OWNER, locked_until: "2999-01-01T00:00:00.000Z" }] };
  state.lines = () => state.calls.map((call) => `${call.method} ${call.path}${call.search}`);
  state.table = () => JSON.parse(state.value);
  state.count = (text) => state.lines().filter((line) => line.includes(text)).length;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const call = { method: String(init.method || "GET").toUpperCase(), path: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), params: url.searchParams, body: init.body ? JSON.parse(String(init.body)) : null };
    state.calls.push(call);
    const custom = state.respond ? await state.respond(call) : null;
    if (custom) return custom;
    const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (call.path.startsWith("rpc/")) {
      const answer = identityLinksRpcModel(call.path.slice(4), { method: call.method, body: call.body, value: state.value, locks: state.locks });
      if (answer.value !== undefined) state.value = answer.value;
      return json(answer.status, answer.body);
    }
    if (call.path === "accountbook_settings" && call.method === "GET") return json(200, call.params.get("key") === `eq.${LINKS_KEY}` && state.value !== undefined ? [{ value: state.value }] : []);
    if (call.path === "accountbook_settings" && call.method === "POST") { state.value = call.body.value; return new Response("", { status: 201 }); }
    if (call.path === "accountbook_user_identities") return json(200, []);
    if (call.path === "users") { const id = (call.params.get("id") || "").replace(/^eq\./, ""); return json(200, id ? [{ id, kakao_user_key: `k-${id}`, nickname: "n" }] : []); }
    throw new Error(`unexpected ${call.method} ${call.path}`);
  };
  return state;
}
const envOf = (variable, extra = {}) => ({ SUPABASE_URL: "https://example-v229175.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-role-test", ...(variable === undefined ? {} : { AB_IDENTITY_LINKS_LOOKUP: variable }), ...extra });
const ON = "rpc";
const isLookup = (call) => call.path === `rpc/${LOOKUP}`;
const isChange = (call) => call.path === `rpc/${CHANGE}`;

await part("1부 변수 없음", async () => {
  for (const variable of [undefined, "", "off", "1", "true", "rpcx"]) {
    resetRpc();
    const state = store();
    const label = `1부 변수 ${JSON.stringify(variable ?? null)}`;
    eq(sorted(await fetchUserIdentityLinksForKeysV229175(envOf(variable), ["skill_identity:aaa", "none"])), { "skill_identity:aaa": TABLE["skill_identity:aaa"] }, `${label}: 물은 별칭만`);
    eq(sorted(await fetchUserIdentityLinksForUserV229175(envOf(variable), "u-1")), sorted(TABLE), `${label}: 사용자로 물으면 앞 판처럼 표 전체`);
    eq(sorted(await fetchUserIdentityLinksByPrefixV229175(envOf(variable), "local_web:")), sorted(TABLE), `${label}: 접두사로 물어도 표 전체`);
    eq(state.lines(), [FULL_READ, FULL_READ, FULL_READ], `${label}: 요청은 앞 판과 같은 표 전체 읽기 하나씩`);
  }
});

await part("1부 켬", async () => {
  resetRpc();
  let state = store();
  const env = envOf(" RPC ", { __AB_REQUEST_USER_ROWS: new Map([["u-9", { id: "u-9" }]]), __AB_KAKAO_REQUEST: { settings: new Map([["k", "v"]]) } });
  eq(sorted(await fetchUserIdentityLinksForKeysV229175(env, ["skill_identity:aaa", "", null, "none", "skill_identity:aaa", 'skill_identity:따옴"표\\역,중{괄}호', undefined])),
    sorted({ "skill_identity:aaa": TABLE["skill_identity:aaa"], 'skill_identity:따옴"표\\역,중{괄}호': TABLE['skill_identity:따옴"표\\역,중{괄}호'] }), "1부 켬: 물은 별칭만(중복·빈 것은 빼고, 따옴표·역슬래시·쉼표·중괄호가 든 이름도)");
  eq(sorted(await fetchUserIdentityLinksForUserV229175(env, "u-1")), sorted({ "skill_identity:aaa": TABLE["skill_identity:aaa"], "kakao_login:778": TABLE["kakao_login:778"] }), "1부 켬: 그 사용자의 별칭만");
  eq(await fetchUserIdentityLinksByPrefixV229175(env, "local_web:"), { "local_web:x": TABLE["local_web:x"] }, "1부 켬: 로그인 이름 별칭만(비슷한 이름은 빠짐)");
  ok(state.calls.length === 3 && state.calls.every((call) => isLookup(call) && call.method === "POST"), `1부 켬: 요청은 읽기 함수 하나씩 (${state.lines().join(" / ").slice(0, 200)})`);
  eq(state.calls.map((call) => call.body), [{ p_keys: ["skill_identity:aaa", "none", 'skill_identity:따옴"표\\역,중{괄}호'] }, { p_user_id: "u-1" }, { p_prefix: "local_web:" }], "1부 켬: 물은 방법 하나만 본문에 적는다");
  ok(state.calls.every((call) => call.search === ""), "1부 켬: 별칭·사용자 번호를 주소에 적지 않는다(주소는 저장소의 요청 기록에 남는다)");
  ok(env.__AB_REQUEST_USER_ROWS.has("u-9") && env.__AB_KAKAO_REQUEST.settings.has("k") && !env.__AB_KAKAO_REQUEST.contentWriteV229122, "1부 켬: 읽기는 쓰기로 세지 않는다(요청 안의 기억·‘내용 쓰기’ 표시 그대로)");

  state = store();
  eq(sorted(await fetchUserIdentityLinksForKeysV229175(env, [])), {}, "1부 켬: 물은 별칭이 없으면 빈 값");
  eq(sorted(await fetchUserIdentityLinksForKeysV229175(env, ["", null])), {}, "1부 켬: 빈 별칭뿐이면 빈 값");
  eq(state.calls.length, 0, "1부 켬: 그때는 요청하지 않는다");
  eq(Object.keys(await fetchUserIdentityLinksForKeysV229175(env, ["__proto__", "constructor", "toString"])), [], "1부 켬: 객체의 본디 이름은 별칭이 아니다");
  const many = Array.from({ length: 51 }, (_, i) => `skill_identity:k${i}`);
  state = store();
  await fetchUserIdentityLinksForKeysV229175(env, many.slice(0, 50));
  ok(state.calls.length === 1 && isLookup(state.calls[0]), "1부 켬: 별칭 50개까지는 함수");
  state = store();
  eq(sorted(await fetchUserIdentityLinksForKeysV229175(env, [...many, "skill_identity:aaa"])), { "skill_identity:aaa": TABLE["skill_identity:aaa"] }, "1부 켬: 51개부터는 표 전체에서 고른 같은 답");
  eq(state.lines(), [FULL_READ], "1부 켬: 51개부터는 표 전체 읽기 하나");
  state = store();
  await fetchUserIdentityLinksByPrefixV229175(env, "kakao_login:");
  eq(state.lines(), [FULL_READ], "1부 켬: 함수가 받지 않는 접두사는 표 전체 읽기");
  state = store(null);
  eq(sorted(await fetchUserIdentityLinksForKeysV229175(env, ["skill_identity:aaa"])), {}, "1부 켬: 줄이 아직 없으면 빈 값");
  eq(state.calls.length, 1, "1부 켬: 줄이 아직 없는 답도 함수 하나로 끝난다(표 전체를 다시 읽지 않는다)");
  // 저장소의 글 칸이 받지 못하는 글자가 든 별칭은 함수로 묻지 않고 표 전체에서 본다(앞 판과 같은 답). 함수를 멈춰 두지는 않는다.
  for (const [label, odd] of [["가운데에서 잘린 이모지", "skill_identity:" + "\ud83d"], ["NUL", "skill_identity:\u0000x"]]) {
    state = store({ ...TABLE, [odd]: { user_id: "u-7", provider: "skill" } });
    eq(sorted(await fetchUserIdentityLinksForKeysV229175(env, [odd, "skill_identity:aaa"])), sorted({ [odd]: { user_id: "u-7", provider: "skill" }, "skill_identity:aaa": TABLE["skill_identity:aaa"] }), `1부 켬 · ${label}: 앞 판과 같은 답`);
    eq([state.lines(), globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil], [[FULL_READ], 0], `1부 켬 · ${label}: 표 전체 읽기 하나이고 함수를 멈춰 두지 않는다`);
    // 그런 별칭이 표에 하나라도 있으면 저장소가 표를 읽지 못해(글 → jsonb) 다른 별칭을 묻는 사람까지 모두 표 전체로 돌아간다.
    state.calls.length = 0;
    eq(sorted(await fetchUserIdentityLinksForKeysV229175(env, ["skill_identity:aaa"])), { "skill_identity:aaa": TABLE["skill_identity:aaa"] }, `1부 켬 · ${label}: 같은 표의 다른 별칭도 같은 답`);
    ok(state.calls.length === 2 && isLookup(state.calls[0]) && state.lines()[1] === FULL_READ && globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil > realNow(), `1부 켬 · ${label}: 다만 함수가 멈춘다`);
    resetRpc();
    // 그래서 채팅의 식별 값에서 별칭을 만들 때부터 뺀다. 온전한 값은 그대로 만든다.
    const made = (plusfriendUserKey) => getKakaoIdentityAliases({ userRequest: { user: { id: "bot-1", type: "botUserKey", properties: { botUserKey: "bot-1", appUserId: "777", plusfriendUserKey } } } }, "bot-1");
    eq([made(odd.slice("skill_identity:".length)), made("pf-🚲")], [["skill_identity:bot-1", "kakao_login:777"], ["skill_identity:bot-1", "kakao_login:777", "plusfriend_identity:pf-🚲"]], `1부 ${label}: 그 글자가 든 채널 키로는 별칭을 만들지 않는다`);
  }
  state = store();
  await fetchUserIdentityLinksForKeysV229175(env, ["skill_identity:자전거🚲"]);
  ok(state.calls.length === 1 && isLookup(state.calls[0]) && state.calls[0].body.p_keys[0] === "skill_identity:자전거🚲", "1부 켬: 온전한 이모지는 함수로 묻는다");
});

await part("1부 함수를 부를 수 없음", async () => {
  const reply = (status, body) => () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  for (const [label, respond] of [
    ["함수 없음(404 PGRST202)", reply(404, { code: "PGRST202", message: "Could not find the function public.f(p_keys) in the schema cache" })],
    ["권한 없음(403 42501)", reply(403, { code: "42501", message: "permission denied for function f" })],
    ["거절(400 P0001)", reply(400, { code: "P0001", message: "identity_links_selector_invalid" })],
    ["저장소 안 오류(500 57014)", reply(500, { code: "57014", message: "canceling statement due to statement timeout" })],
    ["모양이 틀린 답(배열)", reply(200, [])],
    ["모양이 틀린 답(null)", reply(200, "null")],
    ["모양이 틀린 답(글)", reply(200, "\"x\"")],
    ["모양이 틀린 답(빈 본문)", reply(200, "")],
    ["모양이 틀린 답(웹 글)", reply(200, "<html>ok</html>")],
    ["모양이 틀린 답(빈 객체)", reply(200, {})],
    ["모양이 틀린 답(오류 객체)", reply(200, { error: "upstream" })],
    ["모양이 틀린 답(links 없이 별칭)", reply(200, { "skill_identity:bbb": TABLE["skill_identity:bbb"] })],
    ["모양이 틀린 답(links 가 배열)", reply(200, { links: [] })],
    ["모양이 틀린 답(links 가 글)", reply(200, { links: "x" })],
    ["모양이 틀린 답(묻지 않은 별칭)", reply(200, { links: { "skill_identity:aaa": TABLE["skill_identity:aaa"] } })],
    ...[["null", null], ["빈 객체", {}], ["배열", []], ["글", "u-2"], ["숫자 번호", { user_id: 2 }], ["빈 번호", { user_id: "" }], ["빈칸뿐인 번호", { user_id: "  " }]].map(([what, value]) => [`모양이 틀린 답(별칭의 값이 ${what})`, reply(200, { links: { "skill_identity:bbb": value } })]),
  ]) {
    resetRpc();
    let now = realNow();
    Date.now = () => now;
    try {
      const state = store();
      state.respond = (call) => (isLookup(call) ? respond() : null);
      const events = rpcEvents();
      eq(sorted(await fetchUserIdentityLinksForKeysV229175(envOf(ON), ["skill_identity:bbb"])), { "skill_identity:bbb": TABLE["skill_identity:bbb"] }, `1부 ${label}: 같은 답`);
      ok(state.calls.length === 2 && isLookup(state.calls[0]) && state.lines()[1] === FULL_READ, `1부 ${label}: 함수 한 번 뒤 표 전체 한 번 (${state.calls.length})`);
      eq(rpcEvents() - events, 1, `1부 ${label}: 운영 이벤트 하나`);
      state.calls.length = 0;
      now += 9 * 60 * 1000;
      await fetchUserIdentityLinksForUserV229175(envOf(ON), "u-1");
      await fetchUserIdentityLinksByPrefixV229175(envOf(ON), "local_web:");
      eq(state.lines(), [FULL_READ, FULL_READ], `1부 ${label}: 10분 동안은 함수를 다시 부르지 않는다(세 방법 모두)`);
      state.calls.length = 0; state.respond = null;
      now += 2 * 60 * 1000;
      eq(sorted(await fetchUserIdentityLinksForKeysV229175(envOf(ON), ["skill_identity:bbb"])), { "skill_identity:bbb": TABLE["skill_identity:bbb"] }, `1부 ${label}: 10분 뒤 함수의 답`);
      ok(state.calls.length === 1 && isLookup(state.calls[0]), `1부 ${label}: 10분 뒤에는 다시 함수 하나`);
    } finally { Date.now = realNow; }
  }
  // 사용자 번호·접두사로 물었을 때도 묻지 않은 것이 섞인 답은 쓰지 않는다.
  for (const [label, ask, links] of [["사용자", (env) => fetchUserIdentityLinksForUserV229175(env, "u-2"), { "skill_identity:bbb": { user_id: "u-1" } }], ["접두사", (env) => fetchUserIdentityLinksByPrefixV229175(env, "local_web:"), { "local_webby:y": TABLE["local_webby:y"] }],
    ["사용자(값이 null)", (env) => fetchUserIdentityLinksForUserV229175(env, "u-2"), { "skill_identity:bbb": null }], ["접두사(값에 번호가 없음)", (env) => fetchUserIdentityLinksByPrefixV229175(env, "local_web:"), { "local_web:x": { provider: "local" } }]]) {
    resetRpc();
    const state = store();
    state.respond = (call) => (isLookup(call) ? reply(200, { links })() : null);
    eq(sorted(await ask(envOf(ON))), sorted(TABLE), `1부 ${label}로 묻기: 묻지 않은 것이 섞인 답 대신 표 전체를 준다`);
    eq([state.calls.length, state.lines()[1]], [2, FULL_READ], `1부 ${label}로 묻기: 함수 한 번 뒤 표 전체 한 번`);
  }
  // 저장소가 오류 글에 보낸 값을 되돌려 보내도 운영 이벤트에는 별칭이 남지 않는다.
  for (const [label, body] of [["이름 있는 오류", { code: "P0001", message: "identity_links_selector_invalid" }], ["값이 든 오류", { code: "22P02", message: `malformed array literal: "{\"skill_identity:leak-v229175\"}"`, details: "skill_identity:leak-v229175" }]]) {
    resetRpc();
    clearEvents();
    const state = store();
    state.respond = (call) => (isLookup(call) ? new Response(JSON.stringify(body), { status: 400 }) : null);
    await fetchUserIdentityLinksForKeysV229175(envOf(ON), ["skill_identity:leak-v229175"]);
    const event = (globalThis.__AB_OPS_EVENTS || []).find((item) => item.kind === "identity_links_rpc_unavailable");
    const all = JSON.stringify(globalThis.__AB_OPS_EVENTS || []);
    ok(event && rpcEvents() === 1 && !all.includes("leak-v229175"), `1부 운영 이벤트(${label}): 별칭을 남기지 않는다 (${String(event?.detail || "").slice(0, 120)})`);
    if (label === "이름 있는 오류") ok(all.includes("identity_links_selector_invalid"), "1부 운영 이벤트: 정한 오류 이름은 남는다");
  }
  // 응답이 없는 실패: 앞 판처럼 조회를 한 번 더 보내고, 그래도 없으면 오류다. 표 전체 읽기로 숨기거나 멈춰 두지 않는다.
  resetRpc();
  let state = store();
  state.respond = (call) => { if (isLookup(call)) throw new TypeError("fetch failed"); return null; };
  ok(/fetch failed/.test(await caught(() => fetchUserIdentityLinksForKeysV229175(envOf(ON), ["skill_identity:bbb"]))), "1부 응답 없음: 오류로 올린다");
  ok(state.calls.length === 2 && state.calls.every(isLookup), `1부 응답 없음: 같은 조회를 한 번 더 보낼 뿐이다 (${state.lines().length})`);
  state = store();
  await fetchUserIdentityLinksForKeysV229175(envOf(ON), ["skill_identity:bbb"]);
  ok(state.calls.length === 1 && isLookup(state.calls[0]), "1부 응답 없음: 함수를 멈춰 두지 않는다");
  // 표 전체 읽기까지 실패하거나 값이 깨졌으면 빈 값이 아니라 오류다.
  for (const [label, prepare, want] of [
    ["둘 다 실패", (s) => { s.respond = () => failure(503, "down"); }, /Supabase 503/],
    ["깨진 값(JSON 아님)", (s) => { s.value = "{not-json"; }, /malformed_json/],
    ["깨진 값(배열)", (s) => { s.value = "[]"; }, /invalid_shape/],
    ["깨진 값(빈칸뿐)", (s) => { s.value = "   "; }, /malformed_json/],
    ...[["객체", "{}"], ["null", "null"], ["빈 본문", ""], ["웹 글", "<html>ok</html>"], ["값 칸이 없는 줄", "[{}]"], ["줄이 객체가 아님", "[7]"], ["값이 객체", '[{"value":{}}]'], ["값이 배열", '[{"value":[]}]'], ["값이 거짓", '[{"value":false}]'], ["값이 0", '[{"value":0}]'], ["줄이 둘", '[{"value":"{}"},{"value":"{}"}]']].map(([what, body]) => [`표 전체의 답이 줄 목록이 아님(${what})`, (s) => { s.respond = () => new Response(body, { status: 200 }); }, /user_identity_links_settings_invalid_shape/]),
  ]) for (const variable of [undefined, ON]) {
    resetRpc();
    state = store();
    prepare(state);
    const message = await caught(() => fetchUserIdentityLinksForKeysV229175(envOf(variable), ["skill_identity:bbb"]));
    ok(want.test(message), `1부 ${label} · 변수 ${variable || "없음"}: 오류 (${message.slice(0, 80)})`);
  }
});

await part("1부 아직 없는 값", async () => {
  for (const [label, body] of [["줄이 없음", "[]"], ["값이 NULL", '[{"value":null}]'], ["빈 글", '[{"value":""}]']]) for (const variable of [undefined, "off"]) {
    resetRpc();
    const state = store();
    state.respond = () => new Response(body, { status: 200 });
    eq(sorted(await fetchUserIdentityLinksForUserV229175(envOf(variable), "u-1")), {}, `1부 아직 없는 값(${label}): 빈 표로 읽는다`);
  }
});

const entry = (userId) => ({ user_id: userId, provider: "skill", linked_at: "2026-12-17T03:00:00.000Z" });
const changeOf = (pairs) => new Map(pairs.map(([key, userId, previousUserId]) => [key, { entry: entry(userId), previousUserId }]));
await part("2부 저장", async () => {
  // 끈 때: 앞 판과 같은 요청(표 전체 읽기 → 표 전체 쓰기).
  resetRpc();
  let state = store();
  let fresh = 0;
  let found = await readUserIdentityLinksForChangeV229175(envOf(), ["skill_identity:new", "skill_identity:aaa"]);
  await saveUserIdentityLinkChangesV229175(envOf(), found, changeOf([["skill_identity:new", "u-9", ""]]), lockOf(() => { fresh += 1; }));
  eq(state.lines(), [FULL_READ, FULL_WRITE], "2부 끔: 표 전체 읽기 → 표 전체 쓰기");
  eq(state.calls[1].body, { key: LINKS_KEY, value: JSON.stringify({ ...TABLE, "skill_identity:new": entry("u-9") }) }, "2부 끔: 쓰는 글이 앞 판과 같다");
  ok(fresh === 1, "2부 끔: 쓰기 앞에서 잠금 시한을 본다");

  // 켠 때: 물은 별칭만 읽고 바뀐 별칭만 보낸다.
  state = store(); fresh = 0;
  const env = envOf(ON, { __AB_KAKAO_REQUEST: { settings: new Map() } });
  found = await readUserIdentityLinksForChangeV229175(env, ["skill_identity:new", "skill_identity:aaa", undefined]);
  eq([found.partial, sorted(found.links)], [true, { "skill_identity:aaa": TABLE["skill_identity:aaa"] }], "2부 켬: 잠금 안에서도 물은 별칭만 읽는다");
  await saveUserIdentityLinkChangesV229175(env, found, changeOf([["skill_identity:new", "u-9", ""], ["skill_identity:aaa", "u-2", "u-1"]]), lockOf(() => { fresh += 1; ok(state.calls.length === 1, "2부 켬: 잠금 시한은 저장 요청보다 먼저 본다"); }));
  ok(state.calls.length === 2 && isLookup(state.calls[0]) && isChange(state.calls[1]) && state.calls[1].method === "POST", `2부 켬: 요청은 읽기 함수 하나·쓰기 함수 하나 (${state.lines().map((line) => line.slice(0, 60)).join(" / ")})`);
  eq(state.calls[1].body, { p_set: { "skill_identity:new": entry("u-9"), "skill_identity:aaa": entry("u-2") }, p_expected: { "skill_identity:new": "", "skill_identity:aaa": "u-1" }, p_lock_owner: OWNER }, "2부 켬: 바뀐 별칭과 읽었을 때의 사용자, 잠금 주인만 보낸다");
  ok(state.calls[1].search === "", "2부 켬: 별칭을 주소에 적지 않는다");
  eq(sorted(state.table()), sorted({ ...TABLE, "skill_identity:new": entry("u-9"), "skill_identity:aaa": entry("u-2") }), "2부 켬: 그 별칭만 바뀌고 나머지는 그대로");
  eq([fresh, env.__AB_KAKAO_REQUEST.contentWriteV229122], [1, "other"], "2부 켬: 카카오 요청에서는 앞 판처럼 내용 쓰기로 센다");

  // 읽은 뒤 누가 바꿨다: 아무것도 쓰지 않고 올린다. 잠금을 못 잡은 ‘바쁨’(settings_rmw_busy — 부르는 곳이 다시 시도한다)과 다른 이름이다.
  for (const [label, pairs] of [["있던 사용자가 다름", [["skill_identity:aaa", "u-9", "u-7"]]], ["없다고 읽었는데 있음", [["skill_identity:aaa", "u-9", ""]]], ["있다고 읽었는데 없음", [["skill_identity:none", "u-9", "u-1"]]], ["둘 가운데 하나만 다름", [["skill_identity:new", "u-9", ""], ["skill_identity:bbb", "u-9", "u-1"]]]]) {
    state = store();
    const message = await caught(() => saveUserIdentityLinkChangesV229175(envOf(ON), { links: {}, partial: true }, changeOf(pairs), lockOf()));
    ok(message === "identity_links_changed" && state.calls.length === 1 && state.value === JSON.stringify(TABLE), `2부 ${label}: 쓰지 않고 그 이름으로 올린다 (${message.slice(0, 60)})`);
    ok(globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil === 0, `2부 ${label}: 함수를 멈춰 두지 않는다`);
  }
  // 잠금을 잃었다(늦게 도착했거나 시한이 지나 다른 요청이 넘겨받음): 별칭이 그대로여도 쓰지 않는다.
  for (const [label, locks] of [["다른 요청이 넘겨받음", [{ operation_key: LOCK_KEY, owner: "settings-rmw:next", locked_until: "2999-01-01T00:00:00.000Z" }]], ["시한이 지남", [{ operation_key: LOCK_KEY, owner: OWNER, locked_until: "2020-01-01T00:00:00.000Z" }]], ["다른 이름의 잠금뿐", [{ operation_key: "settings-rmw:other", owner: OWNER, locked_until: "2999-01-01T00:00:00.000Z" }]]]) {
    state = store();
    state.locks = locks;
    const message = await caught(() => saveUserIdentityLinkChangesV229175(envOf(ON), { links: {}, partial: true }, changeOf([["skill_identity:new", "u-9", ""]]), lockOf()));
    ok(message === "identity_links_lock_lost" && state.calls.length === 1 && state.value === JSON.stringify(TABLE), `2부 잠금을 잃음(${label}): 쓰지 않고 그 이름으로 올린다 (${message.slice(0, 60)})`);
    ok(globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil === 0, `2부 잠금을 잃음(${label}): 함수를 멈춰 두지 않는다`);
  }
  // 저장했다고 답하지 않은 성공(200 이지만 바꾼 별칭 수가 다름): 저장됐는지 모르므로 다시 쓰지 않고 올린다. 다음 요청은 표 전체로 한다.
  for (const [label, body] of [["0개", { changed: 0 }], ["한 개 모자람", { changed: 1 }], ["글로 적은 수", { changed: "2" }], ["빈 객체", {}], ["배열", [{ changed: 2 }]], ["null", null], ["빈 본문", undefined], ["웹 글", "<html>ok</html>"]]) {
    resetRpc();
    state = store();
    state.respond = (call) => (isChange(call) ? new Response(body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body), { status: 200 }) : null);
    let error = null;
    try { await saveUserIdentityLinkChangesV229175(envOf(ON), { links: {}, partial: true }, changeOf([["skill_identity:new", "u-9", ""], ["skill_identity:aaa", "u-2", "u-1"]]), lockOf()); } catch (err) { error = err; }
    ok(error?.uncertain_write === true && state.calls.length === 1, `2부 저장했다고 답하지 않음(${label}): 결과 불확실로 올리고 다시 쓰지 않는다 (${String(error?.message).slice(0, 60)}·${state.calls.length})`);
    ok(globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil > realNow(), `2부 저장했다고 답하지 않음(${label}): 10분 동안 함수를 부르지 않는다`);
  }
  // 읽은 뒤 이 인스턴스의 다른 요청이 함수를 멈춰 두었다: 함수를 다시 부르지 않고 표 전체를 다시 읽어 같은 확인을 하고 저장한다.
  for (const [label, pairs, saved] of [["그대로", [["skill_identity:new", "u-9", ""]], true], ["그 사이 바뀜", [["skill_identity:aaa", "u-9", "u-7"]], false]]) {
    resetRpc();
    state = store();
    globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil = realNow() + 60 * 1000;
    const message = await caught(() => saveUserIdentityLinkChangesV229175(envOf(ON), { links: {}, partial: true }, changeOf(pairs), lockOf()));
    eq([state.lines(), message], [saved ? [FULL_READ, FULL_WRITE] : [FULL_READ], saved ? "" : "identity_links_changed"], `2부 그 사이 함수를 멈춤(${label})`);
    eq(sorted(state.table()), sorted(saved ? { ...TABLE, "skill_identity:new": entry("u-9") } : TABLE), `2부 그 사이 함수를 멈춤(${label}): 남은 표`);
  }

  // 함수를 부를 수 없다(거절 — 저장되지 않았다): 표 전체를 다시 읽어 같은 확인을 하고 예전처럼 저장한다.
  for (const status of [400, 403, 404, 409]) {
    resetRpc();
    state = store(); fresh = 0;
    state.respond = (call) => (isChange(call) ? new Response(JSON.stringify({ code: "X", message: "refused" }), { status }) : null);
    const events = rpcEvents();
    await saveUserIdentityLinkChangesV229175(envOf(ON), { links: { "skill_identity:aaa": TABLE["skill_identity:aaa"] }, partial: true }, changeOf([["skill_identity:new", "u-9", ""], ["skill_identity:aaa", "u-2", "u-1"]]), lockOf(() => { fresh += 1; }));
    ok(state.calls.length === 3 && isChange(state.calls[0]) && state.lines()[1] === FULL_READ && state.lines()[2] === FULL_WRITE, `2부 거절 ${status}: 표 전체 읽기 → 표 전체 쓰기로 이어간다 (${state.calls.length})`);
    eq(sorted(state.table()), sorted({ ...TABLE, "skill_identity:new": entry("u-9"), "skill_identity:aaa": entry("u-2") }), `2부 거절 ${status}: 물은 별칭만 읽은 값으로 표를 덮지 않는다`);
    ok(fresh === 2 && rpcEvents() - events === 1 && globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil > realNow(), `2부 거절 ${status}: 표 전체 쓰기 앞에서도 잠금 시한을 보고, 함수는 10분 멈춘다`);
    // 그 사이 같은 별칭이 바뀌었으면 쓰지 않는다.
    resetRpc();
    state = store();
    state.respond = (call) => (isChange(call) ? new Response(JSON.stringify({ code: "X", message: "refused" }), { status }) : null);
    const message = await caught(() => saveUserIdentityLinkChangesV229175(envOf(ON), { links: {}, partial: true }, changeOf([["skill_identity:aaa", "u-9", "u-7"]]), lockOf()));
    ok(message === "identity_links_changed" && state.count(FULL_WRITE) === 0 && state.value === JSON.stringify(TABLE), `2부 거절 ${status}: 다시 읽은 표가 다르면 쓰지 않는다`);
  }
  // ‘그 사이 바뀜’·‘잠금을 잃음’ 은 함수가 던진 이름(P0001 의 message)으로만 읽는다 — 다른 칸에 같은 글이 있으면 보통 거절이다.
  for (const [label, body] of [["상세 칸의 글", { code: "22000", message: "other", details: "identity_links_changed" }], ["다른 번호의 같은 이름", { code: "22000", message: "identity_links_changed" }], ["이름이 섞인 글", { code: "P0001", message: "not identity_links_lock_lost really" }]]) {
    resetRpc();
    state = store();
    state.respond = (call) => (isChange(call) ? new Response(JSON.stringify(body), { status: 400 }) : null);
    await saveUserIdentityLinkChangesV229175(envOf(ON), { links: {}, partial: true }, changeOf([["skill_identity:new", "u-9", ""]]), lockOf());
    eq([state.calls.length, state.table()["skill_identity:new"]], [3, entry("u-9")], `2부 거절(${label}): 겹침으로 읽지 않고 표 전체로 이어 저장한다`);
  }
  // 거절 뒤 다시 읽은 표 전체의 답이 줄 목록이 아니면 ‘별칭 없음’ 으로 보고 덮어쓰지 않는다.
  for (const [label, body] of [["객체", "{}"], ["값 칸이 없는 줄", "[{}]"], ["null", "null"], ["웹 글", "<html>ok</html>"], ["값이 객체", '[{"value":{}}]'], ["줄이 둘", '[{"value":"{}"},{"value":"{}"}]']]) {
    resetRpc();
    state = store();
    state.respond = (call) => (isChange(call) ? failure(403) : call.method === "GET" ? new Response(body, { status: 200 }) : null);
    const message = await caught(() => saveUserIdentityLinkChangesV229175(envOf(ON), { links: {}, partial: true }, changeOf([["skill_identity:new", "u-9", ""]]), lockOf()));
    ok(/invalid_shape/.test(message) && state.count(FULL_WRITE) === 0 && state.value === JSON.stringify(TABLE), `2부 거절 뒤 다시 읽은 답이 이상함(${label}): 오류이고 표를 덮지 않는다 (${message.slice(0, 80)})`);
  }
  // 결과를 모르는 실패(5xx·408·응답 없음): 저장됐을 수 있어 다시 쓰지 않고 그대로 올린다.
  for (const [label, respond] of [["500", () => failure(500)], ["503", () => failure(503)], ["408", () => failure(408)], ["응답 없음", () => { throw new TypeError("fetch failed"); }], ["본문이 끊김", () => new Response(new ReadableStream({ start(controller) { controller.error(new TypeError("terminated")); } }), { status: 200 })]]) {
    resetRpc();
    state = store();
    state.respond = (call) => (isChange(call) ? respond() : null);
    const message = await caught(() => saveUserIdentityLinkChangesV229175(envOf(ON), { links: {}, partial: true }, changeOf([["skill_identity:new", "u-9", ""]]), lockOf()));
    ok(/supabase_write_result_unknown/.test(message) && state.calls.length === 1, `2부 결과 모름 ${label}: 다시 쓰지 않는다 (${message.slice(0, 50)} · ${state.calls.length})`);
    ok(globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil === 0, `2부 결과 모름 ${label}: 함수를 멈춰 두지 않는다`);
  }
  // 잠금 시한이 지났으면 어느 길에서도 쓰지 않는다.
  const expired = () => { throw new Error("settings_rmw_lease_expired"); };
  for (const [label, variable, start] of [["켬", ON, { links: {}, partial: true }], ["끔", undefined, { links: { ...TABLE }, partial: false }]]) {
    resetRpc();
    state = store();
    const message = await caught(() => saveUserIdentityLinkChangesV229175(envOf(variable), start, changeOf([["skill_identity:new", "u-9", ""]]), lockOf(expired)));
    ok(/settings_rmw_lease_expired/.test(message) && state.calls.length === 0, `2부 시한 지남 · ${label}: 저장 요청을 보내지 않는다`);
  }
  resetRpc();
  state = store(); fresh = 0;
  state.respond = (call) => (isChange(call) ? failure(404) : null);
  const late = await caught(() => saveUserIdentityLinkChangesV229175(envOf(ON), { links: {}, partial: true }, changeOf([["skill_identity:new", "u-9", ""]]), lockOf(() => { fresh += 1; if (fresh > 1) expired(); })));
  ok(/settings_rmw_lease_expired/.test(late) && state.count(FULL_WRITE) === 0, "2부 시한 지남 · 거절 뒤: 표 전체 쓰기도 보내지 않는다");
  // whole: 변수가 켜져 있고 함수를 부를 수 있어도 앞 판처럼 표 전체를 읽고 쓴다(남은 호출이 모자라는 요청 — 5부). 함수를 멈춰 두지는 않는다.
  resetRpc();
  state = store();
  found = await readUserIdentityLinksForChangeV229175(envOf(ON), ["skill_identity:new"], { whole: true });
  await saveUserIdentityLinkChangesV229175(envOf(ON), found, changeOf([["skill_identity:new", "u-9", ""]]), lockOf());
  eq([state.lines(), found.partial, sorted(state.table()), globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil], [[FULL_READ, FULL_WRITE], false, sorted({ ...TABLE, "skill_identity:new": entry("u-9") }), 0], "2부 켬 · whole: 표 전체 읽기 → 표 전체 쓰기");
  // 줄이 아직 없는 저장소에서의 첫 저장.
  resetRpc();
  state = store(null);
  await saveUserIdentityLinkChangesV229175(envOf(ON), await readUserIdentityLinksForChangeV229175(envOf(ON), ["skill_identity:new"]), changeOf([["skill_identity:new", "u-9", ""]]), lockOf());
  eq(state.table(), { "skill_identity:new": entry("u-9") }, "2부 켬: 줄이 없던 저장소의 첫 저장");
});

await part("3부 판정", async () => {
  const chatEnv = { KAKAO_SKILL_SECRET: "secret-v229175" };
  for (const [uid, key, want] of [
    ["u-1", "kakao_login:0", [false, true, true]], ["u-1", "plusfriend:1", [false, true, true]], ["u-2", "plusfriend:2", [false, false, true]], ["u-3", "plusfriend:3", [false, true, false]],
    ["u-4", "plusfriend:4", [true, false, false]], ["u-5", "plusfriend:5", [false, false, false]], ["u-6", "plusfriend:6", [false, false, true]], ["u-x", "plusfriend:7", [false, false, false]],
  ]) {
    const answers = [];
    for (const variable of [undefined, ON]) {
      resetRpc();
      const state = store();
      const env = envOf(variable, chatEnv);
      const user = { id: uid, kakao_user_key: key };
      const own = [await hasBackupLoginIdentity(env, user), await hasKakaoLoginIdentity(env, user), await roomReauthReachableV229154(env, user)];
      const separate = state.calls.filter((call) => isLookup(call) || call.path === "accountbook_settings").length;
      state.calls.length = 0;
      const identityLinks = identityLinksLoaderV229154(env, uid);
      const shared = await Promise.all([hasBackupLoginIdentity(env, user, null, { identityLinks }), hasKakaoLoginIdentity(env, user, null, { identityLinks }), roomReauthReachableV229154(env, user, null, { identityLinks })]);
      const together = state.calls.filter((call) => isLookup(call) || call.path === "accountbook_settings");
      eq([own, shared], [want, want], `3부 ${uid}/${key} · 변수 ${variable || "없음"}: 따로 읽은 값과 함께 읽은 값의 판정`);
      ok(together.length === 1 && (variable ? isLookup(together[0]) && together[0].body.p_user_id === uid : state.lines().includes(FULL_READ)), `3부 ${uid}/${key} · 변수 ${variable || "없음"}: 화면 하나의 세 판정이 한 번만 읽는다`);
      answers.push(separate);
    }
    eq(answers[1], answers[0], `3부 ${uid}/${key}: 켠 때와 끈 때의 읽기 수가 같다`);
  }
  // 읽지 못하면 두 때 모두 앞 판의 값(사용자 행만)과 ‘읽지 못함’ 표시다.
  for (const variable of [undefined, ON]) {
    resetRpc();
    const state = store();
    state.respond = (call) => (isLookup(call) || call.path === "accountbook_settings" ? failure(503) : null);
    const details = [{}, {}, {}];
    const env = envOf(variable, chatEnv);
    eq([await hasBackupLoginIdentity(env, { id: "u-4", kakao_user_key: "x-4" }, details[0]), await hasKakaoLoginIdentity(env, { id: "u-3", kakao_user_key: "x-3" }, details[1]), await roomReauthReachableV229154(env, { id: "u-1", kakao_user_key: "plusfriend:1" }, details[2])], [false, false, false], `3부 읽기 실패 · 변수 ${variable || "없음"}: 예전 값`);
    ok(details.every((detail) => detail.unavailable === true), `3부 읽기 실패 · 변수 ${variable || "없음"}: ‘읽지 못함’ 을 남긴다`);
  }
  // 카카오 로그인 주인 찾기(강한 식별 → 링크 → 사용자 행).
  for (const variable of [undefined, ON]) {
    resetRpc();
    const state = store();
    const owner = await lookupKakaoLoginOwner(envOf(variable), "777");
    eq([owner?.user?.id, owner?.source, owner?.provider], ["u-3", "link", "kakao_login"], `3부 카카오 로그인 주인 · 변수 ${variable || "없음"}`);
    if (variable) eq(state.calls.filter(isLookup).map((call) => call.body.p_keys), [["kakao_login:777"]], "3부 카카오 로그인 주인 · 켬: 그 별칭 하나만 묻는다");
    state.calls.length = 0;
    await lookupKakaoLoginOwner(envOf(variable), "777", { links: { "kakao_login:777": { user_id: "u-3" } } });
    eq(state.calls.filter((call) => isLookup(call) || call.path === "accountbook_settings").length, 0, `3부 카카오 로그인 주인 · 변수 ${variable || "없음"}: 받은 값이 있으면 읽지 않는다`);
  }
});
globalThis.fetch = nativeFetch;

// ── 4·5부: 메모리 저장소로 앱 전체 ──
const DAY = "2026-12-17", MONTH = "2026-12", SECRET = "identity-links-secret-v229175";
const hex = (label) => `${createHash("sha256").update(`v229175-${label}`).digest("hex")}ab`;
const ROOM = hex("room");
const KEYS = { a: hex("a"), b: hex("b"), dm: hex("dm"), web: hex("web"), other: hex("other"), alias: hex("alias") };
const INAPP = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.0";
function resetIsolate() {
  for (const name of ["__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE", "__AB_KAKAO_IDENTITY_WORK_DONE", "__AB_KAKAO_LOGIN_CONFLICT_TRACED", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_AUTH_WIDE_BLOCKED"]) globalThis[name]?.clear?.();
  const offers = globalThis.__AB_KAKAO_ACCOUNT_LINK_OFFERS_CACHE;
  if (offers) { offers.value = null; offers.at = 0; }
  resetRpc();
}
// 장면마다 같은 차례의 난수를 쓰게 한다(시각은 withClock 이 고정한다) — 표·임의 값이 든 화면과 답도 가리지 않고 글자까지 견줄 수 있다.
async function withFixedRandom(task) {
  let state = 175;
  const next = () => { state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff; return (state >>> 8) & 0xff; };
  const random = Math.random;
  const own = { getRandomValues: (view) => { const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength); for (let i = 0; i < bytes.length; i += 1) bytes[i] = next(); return view; },
    randomUUID: () => { const digits = Array.from({ length: 32 }, () => (next() & 15).toString(16)).join(""); return `${digits.slice(0, 8)}-${digits.slice(8, 12)}-4${digits.slice(13, 16)}-a${digits.slice(17, 20)}-${digits.slice(20)}`; } };
  for (const [name, value] of Object.entries(own)) Object.defineProperty(globalThis.crypto, name, { configurable: true, value });
  Math.random = () => (next() * 256 + next()) / 65536;
  try { return await task(); } finally { Math.random = random; for (const name of Object.keys(own)) delete globalThis.crypto[name]; }
}
async function settle(jobs) { for (let round = 0; round < 8 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0)); }
// 요청마다 저장소 호출 수와 식별 링크 표의 읽기·쓰기를 센다.
function tracer(fx) {
  const trace = { calls: 0, lookups: 0, changes: 0, fullReads: 0, fullWrites: 0, answerBytes: 0, inAddress: 0 };
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const method = String(init.method || "GET").toUpperCase();
    trace.calls += 1;
    const links = url.pathname.endsWith("/accountbook_settings") && (method === "GET" ? url.searchParams.get("key") === `eq.${LINKS_KEY}` : String(init.body || "").includes(`"key":"${LINKS_KEY}"`));
    if (links) trace[method === "GET" ? "fullReads" : "fullWrites"] += 1;
    if (url.pathname.endsWith(`/rpc/${CHANGE}`)) trace.changes += 1;
    if (/\/rpc\/accountbook_identity_links_/.test(url.pathname) && url.search) trace.inAddress += 1;
    const response = await previous(input, init);
    if (url.pathname.endsWith(`/rpc/${LOOKUP}`)) { trace.lookups += 1; trace.answerBytes = Math.max(trace.answerBytes, (await response.clone().arrayBuffer()).byteLength); }
    return response;
  };
  fx.trace = trace;
  return () => { globalThis.fetch = previous; };
}
async function say(fx, utterance, { user, room = ROOM, properties = {} }) {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"]) globalThis[name]?.clear?.();
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user, ...properties } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const jobs = [];
  const before = fx.trace.calls;
  const response = await app.fetch(new Request(`${BASE}/skill`, { method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET }, body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }) }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const atReply = fx.trace.calls - before;
  const body = await response.json();
  await settle(jobs);
  const text = (body?.template?.outputs || []).map((output) => output.simpleText?.text || [output.textCard?.title, output.textCard?.description].filter(Boolean).join("\n")).filter(Boolean).join("\n");
  return { status: response.status, text, body: JSON.stringify(body), atReply, total: fx.trace.calls - before };
}
async function http(fx, method, path, { cookie = "", form = null, ua = INAPP } = {}) {
  for (const name of ["__AB_TRAFFIC_BUCKETS", "__AB_AUTH_WIDE_BLOCKED"]) globalThis[name]?.clear?.();
  const jobs = [];
  const before = fx.trace.calls;
  const headers = { accept: "text/html", "user-agent": ua, ...(cookie ? { cookie } : {}), ...(method === "POST" ? { origin: BASE, "content-type": "application/x-www-form-urlencoded" } : {}) };
  const response = await app.fetch(new Request(`${BASE}${path}`, { method, headers, redirect: "manual", ...(form ? { body: new URLSearchParams(form).toString() } : {}) }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const html = await response.text();
  await settle(jobs);
  const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  return { status: response.status, location: response.headers.get("location") || "", cookies, html, total: fx.trace.calls - before };
}
const linksOf = (fx) => Object.fromEntries(Object.entries(sorted(JSON.parse(settingValue(fx, LINKS_KEY) || "{}"))).filter(([key]) => !key.startsWith("skill_identity:filler")).map(([key, value]) => [key, { ...value, linked_at: value.linked_at ? "t" : undefined }]));
const FILLER = Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`skill_identity:filler${String(i).padStart(5, "0")}${hex("f").slice(0, 24)}`, { user_id: `filler-user-${i}`, provider: "skill", linked_at: "2026-11-01T00:00:00.000Z" }]));

const GONE = { "함수 없음": [LOOKUP, CHANGE], "쓰기만 거절": [CHANGE] };
// 별칭이 누구의 것인가를 사용자 번호(픽스처의 순번)가 아니라 사용자 키로 적는다 — 앞에서 줄이 하나 더 생기면 번호가 밀린다.
const ownersOf = (fx) => Object.fromEntries(Object.entries(linksOf(fx)).map(([key, value]) => [key, { ...value, user_id: String(fx.db.users.find((row) => String(row.id) === String(value.user_id))?.kakao_user_key || "없는 사용자") }]));
async function scene(mode, task, options = {}) {
  let outcome = null;
  await withFixedRandom(() => withClock(DAY, () => fixture(async (fx) => {
    resetIsolate();
    Object.assign(fx.env, { KAKAO_SKILL_SECRET: SECRET, KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa-rest-api-key", PUBLIC_BASE_URL: BASE, KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback`, KAKAO_ACCOUNT_LINK_ENABLED: "1", ...(mode === "끔" ? {} : { AB_IDENTITY_LINKS_LOOKUP: "rpc" }) });
    if (GONE[mode]) fx.db.__missing_rpcs = GONE[mode];
    fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== LINKS_KEY);
    if (options.links !== null) fx.db.accountbook_settings.push({ key: LINKS_KEY, value: JSON.stringify({ ...FILLER, ...(options.links || {}) }) });
    options.prepare?.(fx);
    const untrace = tracer(fx);
    try { outcome = { steps: await task(fx), links: linksOf(fx), linkOwners: ownersOf(fx), trace: { ...fx.trace }, fillers: Object.keys(JSON.parse(settingValue(fx, LINKS_KEY) || "{}")).filter((key) => key.startsWith("skill_identity:filler")).length, transactions: fx.db.transactions.length, users: fx.db.users.length }; }
    finally { untrace(); resetIsolate(); }
  })));
  return outcome;
}
async function compare(name, task, options = {}) {
  await part(`4부 ${name}`, async () => {
    const off = await scene("끔", task, options);
    const on = await scene("켬", task, options);
    const missing = await scene("함수 없음", task, options);
    const refused = await scene("쓰기만 거절", task, options);
    options.look?.(off);
    ok(off.steps.length > 0 && off.trace.fullReads > 0 && off.trace.lookups === 0 && off.trace.changes === 0, `4부 ${name} · 끔: 앞 판처럼 표 전체를 읽는다 (읽기 ${off.trace.fullReads}·쓰기 ${off.trace.fullWrites})`);
    for (const [mode, other] of [["켬", on], ["함수 없음", missing], ["쓰기만 거절", refused]]) {
      off.steps.forEach((step, index) => {
        const same = other.steps[index] || {};
        eq([same.status, same.location, same.session, same.text], [step.status, step.location, step.session, step.text], `4부 ${name} · ${mode} · ${index + 1}번째(${step.label}): 답이 같다`);
        for (const [what, key] of [["화면", "html"], ["답 전체(단추·카드까지)", "body"]]) if (step[key] !== undefined) ok(same[key] === step[key], `4부 ${name} · ${mode} · ${index + 1}번째(${step.label}): ${what}가 글자까지 같다`);
      });
      eq([other.linkOwners, other.transactions, other.users], [off.linkOwners, off.transactions, off.users], `4부 ${name} · ${mode}: 남은 별칭과 그 주인·기록 수·사용자 수가 같다`);
      ok(options.links === null || other.fillers === 1500, `4부 ${name} · ${mode}: 다른 사람의 별칭 1,500개가 그대로다 (${other.fillers})`);
    }
    eq(on.steps.map((step) => [step.atReply, step.total]), off.steps.map((step) => [step.atReply, step.total]), `4부 ${name} · 켬: 저장소 호출 수(답까지·뒤까지)가 같다`);
    ok(on.trace.fullReads === 0 && on.trace.fullWrites === 0, `4부 ${name} · 켬: 표 전체를 읽지도 쓰지도 않는다 (${on.trace.fullReads}·${on.trace.fullWrites})`);
    eq([on.trace.lookups, on.trace.changes], [off.trace.fullReads, off.trace.fullWrites], `4부 ${name} · 켬: 표 전체 읽기·쓰기 자리마다 함수 하나`);
    ok(on.trace.lookups === 0 || on.trace.answerBytes < 1500, `4부 ${name} · 켬: 받은 답이 작다 (가장 큰 답 ${on.trace.answerBytes}자, 표 전체는 ${JSON.stringify(FILLER).length}자)`);
    ok([on, missing, refused].every((result) => result.trace.inAddress === 0), `4부 ${name}: 별칭을 주소에 적지 않는다`);
    const extra = (result) => result.trace.calls - off.trace.calls;
    ok(extra(missing) === 1 && missing.trace.lookups === 1, `4부 ${name} · 함수 없음: 처음 한 번만 더 부른다 (${extra(missing)})`);
    // 쓰기 함수만 거절되면 그 저장 한 번이 표 전체 읽기·쓰기로 이어져 호출이 둘 늘고, 그 뒤 10분은 앞 판과 같다.
    ok(extra(refused) === (off.trace.fullWrites ? 2 : 0) && refused.trace.changes === (off.trace.fullWrites ? 1 : 0), `4부 ${name} · 쓰기만 거절: 저장 한 번만 두 번 더 부른다 (${extra(refused)})`);
  });
}
const sessionOf = (cookies = []) => decodeURIComponent((cookies.find((line) => line.startsWith("ab_user=") && !/Max-Age=0/i.test(line)) || "ab_user=").split(";")[0].slice("ab_user=".length)).split("|")[0];
const step = (label, result) => ({ label, ...result, session: sessionOf(result.cookies) });

await compare("단톡방 기록", async (fx) => [
  step("첫 기록", await say(fx, "점심 12000원", { user: KEYS.a, properties: { appUserId: "901175001" } })),
  step("다음 기록", await say(fx, "커피 3000원", { user: KEYS.a, properties: { appUserId: "901175001" } })),
  step("둘째 사람", await say(fx, "간식 2000원", { user: KEYS.b })),
  step("둘째 사람 앱 번호", await say(fx, "버스 1500원", { user: KEYS.b, properties: { appUserId: "901175002" } })),
], { look: (off) => {
  ok(off.steps.every((s) => s.text.includes("저장했어요")), "4부 단톡방 기록: 네 번 모두 저장된다");
  ok(off.links["kakao_login:901175001"] && off.links["kakao_login:901175002"] && off.links["kakao_login:901175001"].user_id !== off.links["kakao_login:901175002"].user_id, "4부 단톡방 기록: 두 사람의 앱 별칭이 저마다 이어진다");
  ok(off.steps[0].total <= 47, `4부 단톡방 기록: 첫 기록의 저장소 호출 수가 47을 넘지 않는다 (${off.steps[0].total})`);
} });

await compare("1:1 말", async (fx) => {
  const steps = [];
  for (const [label, text] of [["첫 말", "점심 9000원"], ["다음 말", "커피 4000원"], ["기억이 끝난 뒤", "간식 2500원"]]) {
    if (label === "기억이 끝난 뒤") { globalThis.__AB_KAKAO_IDENTITY_WORK_DONE?.clear(); globalThis.__AB_EFFECTIVE_USER_CACHE?.clear(); }
    steps.push(step(label, await say(fx, text, { user: KEYS.dm, room: "", properties: { plusfriendUserKey: "pf-v229175-1", appUserId: "901175003" } })));
  }
  return steps;
}, { look: (off) => ok(off.steps.every((s) => s.text.includes("저장했어요")) && Object.keys(off.links).some((key) => key.includes("pf-v229175-1")) && off.links["kakao_login:901175003"], `4부 1:1 말: 채널 별칭과 앱 별칭이 이어진다 (${Object.keys(off.links).join(", ").slice(0, 160)})`) });

// 채널 키에 저장소가 받지 못하는 글자가 있어도 기록은 되고, 그 별칭만 빠진다. 켠 때 함수가 멈추지 않는다(compare 가 표 전체 읽기 0 을 본다).
await compare("저장소가 받지 못하는 채널 키", async (fx) => {
  const steps = [];
  for (const [label, text, user, plusfriendUserKey] of [["첫 말", "점심 9100원", KEYS.dm, "pf\u0000v229175"], ["다음 말", "커피 4100원", KEYS.dm, "pf\u0000v229175"], ["다른 사람", "간식 2600원", KEYS.b, "pf-\ud83d"], ["온전한 채널 키의 사람", "버스 1600원", KEYS.web, "pf-v229175-2"]]) {
    steps.push(step(label, await say(fx, text, { user, room: "", properties: { plusfriendUserKey } })));
  }
  return steps;
}, { look: (off) => eq([off.steps.every((s) => s.text.includes("저장했어요")), Object.keys(off.links).filter((key) => key.startsWith("plusfriend_identity:"))], [true, ["plusfriend_identity:pf-v229175-2"]], "4부 저장소가 받지 못하는 채널 키: 네 번 모두 저장되고 온전한 채널 키만 이어진다") });

await compare("웹에서 먼저 가입한 카카오", async (fx) => [
  step("새 방의 첫 말", await say(fx, "점심 8000원", { user: KEYS.web, properties: { appUserId: "901175004" } })),
  step("다음 말", await say(fx, "커피 2000원", { user: KEYS.web, properties: { appUserId: "901175004" } })),
], { prepare: (fx) => fx.db.accountbook_user_identities.push({ provider: "kakao", provider_subject: "901175004", user_id: "user-bin" }),
  look: (off) => ok(off.links[`skill_identity:${KEYS.web}`]?.user_id === "user-bin", "4부 웹에서 먼저 가입한 카카오: 채팅 별칭이 그 웹 계정에 이어진다") });

await compare("앱 별칭만 표에 있는 사람", async (fx) => [
  step("새 방의 첫 말", await say(fx, "점심 8100원", { user: KEYS.web, properties: { appUserId: "901175010" } })),
  step("다음 말", await say(fx, "커피 2300원", { user: KEYS.web, properties: { appUserId: "901175010" } })),
], { links: { "kakao_login:901175010": { user_id: "user-wifi", provider: "kakao_login", linked_at: "2026-07-01T00:00:00.000Z" } },
  look: (off) => ok(off.links[`skill_identity:${KEYS.web}`]?.user_id === "user-wifi" && off.users === 2, `4부 앱 별칭만 표에 있는 사람: 새 계정을 만들지 않고 그 계정에 채팅 별칭을 잇는다 (사용자 ${off.users}명)`) });

await compare("주인이 다른 앱 별칭", async (fx) => [
  step("앱 번호 없이", await say(fx, "점심 7000원", { user: KEYS.other })),
  step("남의 앱 번호(표에 있음)", await say(fx, "커피 2100원", { user: KEYS.other, properties: { appUserId: "901175005" } })),
  step("남의 앱 번호(강한 식별)", await say(fx, "간식 2200원", { user: KEYS.other, properties: { appUserId: "901175006" } })),
], { links: { "kakao_login:901175005": { user_id: "user-wifi", provider: "kakao_login", linked_at: "2026-07-01T00:00:00.000Z" } },
  prepare: (fx) => fx.db.accountbook_user_identities.push({ provider: "kakao", provider_subject: "901175006", user_id: "user-bin" }),
  look: (off) => ok(off.steps.every((s) => s.text.includes("저장했어요")) && off.links["kakao_login:901175005"].user_id === "user-wifi" && !off.links["kakao_login:901175006"], "4부 주인이 다른 앱 별칭: 기록은 되고 별칭은 옮기지 않는다") });

// 별칭이 다른 계정에 통합된 옛 계정을 가리킨다: 합친 계정으로 옮기며, 쓰기 함수에는 읽었을 때의 옛 번호를 보낸다.
await compare("통합된 옛 계정의 별칭", async (fx) => [
  step("첫 말", await say(fx, "점심 7100원", { user: KEYS.alias })),
  step("다음 말", await say(fx, "커피 2400원", { user: KEYS.alias })),
], { links: { [`skill_identity:${KEYS.alias}`]: { user_id: "user-old", provider: "skill", linked_at: "2026-07-01T00:00:00.000Z" } },
  prepare: (fx) => {
    fx.db.users.push({ id: "user-old", kakao_user_key: "merged:user-bin", nickname: "옛 계정 (통합됨)", created_at: "2026-07-01T00:00:00.000Z" });
    fx.db.accountbook_settings.push({ key: "identity_merge_redirect:user-old", value: JSON.stringify({ secondary_user_id: "user-old", primary_user_id: "user-bin" }) });
  },
  look: (off) => ok(off.steps.every((s) => s.text.includes("저장했어요")) && off.links[`skill_identity:${KEYS.alias}`]?.user_id === "user-bin" && off.trace.fullWrites >= 1, "4부 통합된 옛 계정의 별칭: 합친 계정으로 옮긴다") });

// 답 앞에서 별칭을 잇는 길(답 뒤로 미루지 않는 호출): 모두 이어져 있으면 잠금 없이 끝나고, 하나라도 아니면 잠금 안에서 그 별칭만 잇는다.
await part("4부 답 앞의 별칭 잇기", async () => {
  const pair = ["skill_identity:pre-v229175", "plusfriend_identity:pre-v229175"], linked = { user_id: "user-bin", provider: "skill", linked_at: "t" };
  for (const [label, links, want] of [["둘 다 이어져 있음", { [pair[0]]: linked, [pair[1]]: linked }, [false, 0]], ["하나만 이어져 있음", { [pair[0]]: linked }, [true, 1]]]) {
    const seen = [];
    for (const mode of ["끔", "켬"]) {
      const result = await scene(mode, async (fx) => {
        const calls = fx.trace.calls, claims = fx.db.__operation_claim_count;
        const changed = await persistIdentityAliases(fx.env, pair, "user-bin", "skill");
        return [{ changed, claims: fx.db.__operation_claim_count - claims, calls: fx.trace.calls - calls }];
      }, { links });
      const [step] = result.steps;
      eq([step.changed, step.claims], want, `4부 답 앞의 별칭 잇기 · ${label} · ${mode}: 바뀜·잠금 수`);
      ok(pair.every((key) => result.links[key]?.user_id === "user-bin") && result.fillers === 1500, `4부 답 앞의 별칭 잇기 · ${label} · ${mode}: 둘 다 이어지고 나머지는 그대로다`);
      seen.push(step.calls);
    }
    eq(seen[1], seen[0], `4부 답 앞의 별칭 잇기 · ${label}: 켠 때와 끈 때의 저장소 호출 수가 같다`);
  }
});

await compare("줄이 아직 없는 저장소", async (fx) => [step("첫 기록", await say(fx, "점심 12000원", { user: KEYS.a, properties: { appUserId: "901175007" } }))], { links: null });

const accountPages = new Map();
const webPages = (hid) => [["내 계정·보안", "/my/backup-login?return_to=%2Fmy%2Fhouseholds"], ["가계부 관리(삭제 칸)", `/my/households?month=${MONTH}&household_id=${hid}&manage=${hid}`], ["참여자(양도 칸)", `/my/members?household_id=${hid}&month=${MONTH}`], ["기본 설정", `/my/setup?household_id=${hid}&month=${MONTH}`]];
for (const [who, links] of [["별칭 없음", {}], ["로그인 이름 별칭", { "local_web:old-bin": { user_id: "user-bin", provider: "local", nickname: "옛이름" } }], ["카카오 로그인 별칭", { "kakao_login:901175008": { user_id: "user-bin", provider: "kakao_login", linked_at: "2026-07-01T00:00:00.000Z" } }], ["채팅 별칭", { [`skill_identity:${KEYS.alias}`]: { user_id: "user-bin", provider: "skill", linked_at: "2026-07-01T00:00:00.000Z" } }]]) {
  await compare(`웹 화면(${who})`, async (fx) => {
    const steps = [];
    for (const [label, path] of webPages("house-home")) steps.push(step(label, await http(fx, "GET", path, { cookie: fx.cookie })));
    steps.push(step("비밀번호 저장(확인 다름)", await http(fx, "POST", "/my/backup-login", { cookie: fx.cookie, form: { login_name: "v175links", access_code: "v175-pass-1", access_code_confirm: "v175-pass-2", return_to: "/my/households" } })));
    const name = fx.db.households.find((row) => row.id === "house-home")?.name || "";
    steps.push(step("가계부 삭제(본인 확인 없음)", await http(fx, "POST", "/my/household/delete", { cookie: fx.cookie, form: { household_id: "house-home", month: MONTH, confirm_name: name, understand_members: "1" } })));
    return steps;
  }, { links, prepare: (fx) => { const user = fx.db.users.find((row) => row.id === "user-bin"); user.kakao_user_key = "plusfriend:v229175"; },
    look: (off) => {
      ok(off.steps.slice(0, 4).every((s) => s.status === 200), `4부 웹 화면(${who}): 화면 넷이 열린다 (${off.steps.map((s) => s.status).join(" ")})`);
      const account = off.steps[0].html;
      accountPages.set(who, account);
      eq(account.includes('action="/my/room-reauth/start"'), who === "채팅 별칭", `4부 웹 화면(${who}): ‘카카오톡에서 본인 확인’ 은 채팅 별칭이 있을 때만`);
      ok(off.steps[5].status >= 300 && /err=/.test(off.steps[5].location), `4부 웹 화면(${who}): 본인 확인 없이는 지우지 않는다 (${off.steps[5].location.slice(0, 120)})`);
    } });
}

eq(new Set(accountPages.values()).size, 4, "4부 웹 화면: 네 계정의 ‘내 계정·보안’ 화면이 서로 다르다(별칭을 보고 그린다)");

await compare("로그인 이름 가입", async (fx) => {
  const signup = (name) => http(fx, "POST", "/my/local-signup", { form: { login_name: name, display_name: "가입", access_code: "v175-signup-pass", access_code_confirm: "v175-signup-pass", consent: "1" } });
  return [step("옛 별칭의 이름", await signup("옛이름")), step("새 이름", await signup("v175새이름"))];
}, { links: { "local_web:old-1": { user_id: "user-wifi", provider: "local", nickname: "옛이름" } },
  look: (off) => eq(off.steps.map((s) => [s.status, !!s.session]), [[409, false], [303, true]], "4부 로그인 이름 가입: 옛 별칭의 이름은 막고 새 이름은 만든다") });

await compare("방 단추(별칭으로 찾기)", async (fx) => {
  const known = new Set(fx.db.households.map((row) => row.id));
  const steps = [step("방을 만드는 말", await say(fx, "점심 5000원", { user: KEYS.a }))];
  const room = fx.db.households.find((row) => !known.has(row.id));
  fx.db.household_members.push({ household_id: room.id, user_id: "user-bin", role: "member", created_at: "2026-12-17T00:00:00.000Z" });
  for (const [label, key] of [["별칭 계정이 누름", KEYS.alias], ["만든 사람이 누름", KEYS.a], ["모르는 계정이 누름", hex("nobody")]]) {
    const opened = await http(fx, "GET", `/my?botUserKey=${key}&botGroupKey=${ROOM}`);
    steps.push(step(label, { ...opened, location: opened.location.replaceAll(room.id, "이 방") }));
  }
  return steps;
}, { links: { [`skill_identity:${KEYS.alias}`]: { user_id: "user-bin", provider: "skill", linked_at: "2026-07-01T00:00:00.000Z" } },
  prepare: (fx) => fx.db.users.find((row) => row.id === "user-bin").kakao_user_key = "plusfriend:v229175",
  // 별칭으로 웹 계정에 이어진 구성원은 그 방 가계부 주소로 보내되 세션은 주지 않는다(V22.9.105 R-6). 모르는 사람은 보통 첫 화면이다.
  look: (off) => eq(off.steps.slice(1).map((s) => [!!s.session, s.location.includes("이 방")]), [[false, true], [true, true], [false, false]], "4부 방 단추: 별칭으로 이어진 구성원은 그 방 가계부로 가고 모르는 사람은 가지 않는다") });

// 5부: 켠 채로, 잠금 안의 읽기와 저장 사이에 표·잠금·주인이 바뀐다(쓰기 함수가 닿기 바로 전에 바꾼다). 표를 바꾸는 곳은 모두 같은 잠금을 잡으므로 잠금을 쥔
// 동안에는 생기지 않을 일이다 — 생기면 다시 시도하지 않고 그만둔다.
const putLinks = (fx, extra) => { const row = fx.db.accountbook_settings.find((item) => item.key === LINKS_KEY); row.value = JSON.stringify({ ...JSON.parse(row.value), ...extra }); };
const linkTo = (userId, provider = "skill") => ({ user_id: userId, provider, linked_at: "2026-12-17T03:00:00.000Z" });
const onFirst = (fx, wanted, during) => { let done = false; fx.db.__before_rpc = (name, data) => { if (done || !wanted(name, data)) return; done = true; during(fx); }; };
const onFirstChange = (fx, during) => onFirst(fx, (name) => name === CHANGE, during);
const ownId = (fx, key) => String(fx.db.users.find((row) => row.kakao_user_key === key)?.id || "");
const sentChanges = (fx) => fx.db.__rpc_calls.filter((call) => call.name === CHANGE).map((call) => Object.keys(call.data.p_set).map((key) => key.split(":")[0]).sort());
const lockRow = (fx) => fx.db.accountbook_operation_locks.find((row) => row.operation_key === LOCK_KEY);
const heldLocks = (fx) => fx.db.accountbook_operation_locks.filter((row) => Date.parse(row.locked_until) > Date.now()).map((row) => row.operation_key);
const loseLock = (fx) => { lockRow(fx).locked_until = "2020-01-01T00:00:00.000Z"; };
const offersIn = (fx) => Object.values(JSON.parse(settingValue(fx, "kakao_login_link_offers_v22991") || "{}")).length;
// 관리자나 본인이 user-bin 을 user-wifi 에 통합했다: 사용자 키·강한 식별·참여·리다이렉트(accountbook_merge_users_v227 이 옮기는 것).
const mergeBinIntoWifi = (fx) => {
  Object.assign(fx.db.users.find((row) => row.id === "user-bin"), { kakao_user_key: "merged:user-wifi" });
  for (const row of fx.db.accountbook_user_identities) if (row.user_id === "user-bin") row.user_id = "user-wifi";
  fx.db.household_members = fx.db.household_members.filter((row) => row.user_id !== "user-bin");
  fx.db.accountbook_settings.push({ key: "identity_merge_redirect:user-bin", value: JSON.stringify({ secondary_user_id: "user-bin", primary_user_id: "user-wifi" }) });
};
await part("5부 겨루기 · 단톡방 첫 기록", async () => {
  const alias = "kakao_login:901175009", self = `skill_identity:${KEYS.a}`, both = ["kakao_login", "skill_identity"];
  const race = (during) => scene("켬", async (fx) => {
    onFirstChange(fx, during);
    const steps = [];
    for (const text of ["점심 6000원", "커피 2000원"]) {
      const said = await say(fx, text, { user: KEYS.a, properties: { appUserId: "901175009" } });
      steps.push(step(text, { ...said, own: ownId(fx, KEYS.a), sent: sentChanges(fx), links: linksOf(fx), held: heldLocks(fx) }));
      if (lockRow(fx)) loseLock(fx); // 다른 요청이 넘겨받은 잠금은 다음 말 전에 풀린다
    }
    return steps;
  });
  // [장면, 사이에 생긴 일, 첫 말 뒤 (앱 별칭·채팅 별칭)의 사용자, 다음 말 뒤, 다음 말이 더 보낸 저장]. ""=없음, own = 이 사람.
  for (const [label, during, first, second, more] of [
    ["다른 별칭이 늘어남", (fx) => putLinks(fx, { "skill_identity:stranger-v229175": linkTo("user-wifi") }), ["own", "own"], ["own", "own"], []],
    ["같은 별칭을 다른 사람이 가짐", (fx) => putLinks(fx, { [alias]: linkTo("user-wifi", "kakao_login") }), ["user-wifi", ""], ["user-wifi", ""], []],
    ["같은 별칭을 같은 사람이 이음", (fx) => putLinks(fx, { [alias]: linkTo(ownId(fx, KEYS.a)) }), ["own", ""], ["own", ""], []],
    ["쓰기가 닿기 전에 잠금 시한이 지남", loseLock, ["", ""], ["own", ""], [["kakao_login"]]],
    ["다른 요청이 잠금을 넘겨받음", (fx) => Object.assign(lockRow(fx), { owner: "settings-rmw:next", locked_until: "2999-01-01T00:00:00.000Z" }), ["", ""], ["own", ""], [["kakao_login"]]],
  ]) {
    const result = await race(during), [one, two] = result.steps;
    const seen = (s) => [alias, self].map((key) => s.links[key]?.user_id || "").map((uid) => (uid === s.own ? "own" : uid));
    eq([seen(one), one.sent], [first, [both]], `5부 ${label}: 저장은 한 번만 보내고, 첫 말 뒤의 별칭`);
    // 단톡방의 채팅 별칭은 사용자 행의 키와 같은 말이라(그 키로 바로 찾는다) 다음 말은 앞 판처럼 앱 별칭만 잇는다.
    eq([seen(two), two.sent.slice(1), two.held], [second, more, []], `5부 ${label}: 다음 말 뒤의 별칭`);
    ok([one, two].every((s) => s.text.includes("저장했어요") && s.own && s.own === one.own), `5부 ${label}: 두 기록 모두 저장되고 사람은 그대로다`);
    eq([result.fillers, result.trace.fullReads, result.trace.fullWrites, result.users], [1500, 0, 0, 3], `5부 ${label}: 남의 별칭은 그대로이고, 표 전체를 읽거나 쓰지 않고, 새 사람은 하나다`);
    if (label === "다른 별칭이 늘어남") eq(result.links["skill_identity:stranger-v229175"]?.user_id, "user-wifi", `5부 ${label}: 그 별칭도 남는다`);
  }
});

// 호출 한도(요청 하나에 50)에 닿는 1:1 첫 말. 쓰기 함수가 거절되면 2회가 더 들므로, 그 몫이 남지 않은 요청(사용자 조회가 따로따로 나뉘는 저장소)은 처음부터 표
// 전체로 읽고 쓴다. 첫 말에서 잇지 못하는 것은 겹쳤거나 저장 결과를 모를 때뿐이고, 그때는 다음 말이 잇는다.
await part("5부 한도에 닿는 1:1 첫 말", async () => {
  const login = "kakao_login:901175003", mineOf = [`skill_identity:${KEYS.dm}`, "plusfriend_identity:pf-v229175-1", login];
  const support = globalThis.__AB_POSTGREST_EMBED_SUPPORT, known = { ...support };
  const noReply = (saved) => async (fx, forward) => { if (saved) await forward(); else { fx.trace.calls += 1; fx.trace.changes += 1; } return failure(503); };
  for (const [label, mode, { during = null, split = false, reply = null, linked = true, sent }] of [
    ["쓰기만 거절", "쓰기만 거절", { sent: [1, 1] }],
    // V22.9.179(답 줄이기): 1:1 한 건 저장이 기본 이름 사용자의 구성원 명단 읽기(한 번)를 하지 않아, 사용자 조회가 나뉜 첫 말에도 남은 호출이 6회 남는다 —
    // 켬은 쓰기 함수로 잇고(표 전체 쓰기 없음, 첫 말 49회), 쓰기만 거절은 함수가 거절된 뒤 표 전체로 잇는다(첫 말 50회 — 한도 안). 끔·함수 없음은 앞 판처럼 표 전체.
    ...["끔", "켬", "함수 없음", "쓰기만 거절"].map((mode) => [`사용자 조회가 나뉨 · ${mode}`, mode, { split: true, sent: mode === "켬" ? [1, 0] : mode === "쓰기만 거절" ? [1, 1] : [0, 1] }]),
    ["겹침", "켬", { during: (fx) => putLinks(fx, { [login]: linkTo("user-wifi", "kakao_login") }), linked: false, sent: [1, 0] }],
    ["쓰기의 답을 못 받음(저장 안 됨)", "켬", { reply: noReply(false), linked: false, sent: [1, 0] }],
    ["쓰기의 답을 못 받음(저장은 됨)", "켬", { reply: noReply(true), sent: [1, 0] }],
  ]) {
    let lost = 0;
    const result = await scene(mode, async (fx) => {
      const people = fx.db.users.length, old = new Set(fx.db.transactions.map((row) => row.id));
      if (split) Object.assign(support, { kakao_owner_discovery: false, kakao_owner_locked: false });
      if (during) onFirstChange(fx, during);
      const restore = reply ? intercept(({ url, forward }) => (url.pathname.endsWith(`/rpc/${CHANGE}`) && !lost ? (lost += 1, reply(fx, forward)) : null)) : () => {};
      const steps = [];
      let web = "";
      for (const text of ["점심 9000원", "커피 4000원"]) {
        const said = await say(fx, text, { user: KEYS.dm, room: "", properties: { plusfriendUserKey: "pf-v229175-1", appUserId: "901175003" } });
        steps.push(step(text, { ...said, links: linksOf(fx), held: heldLocks(fx), sent: [fx.trace.changes, fx.trace.fullWrites] }));
        // 첫 말 바로 다음에 같은 카카오로 웹에 로그인한다: 앱 별칭이 이어져 있어 같은 사람으로 들어간다.
        if (linked && !web) web = String((await ensureKakaoLoginUser({ ...fx.env }, "901175003", "웹"))?.id || "");
      }
      restore();
      const own = ownId(fx, KEYS.dm), added = fx.db.transactions.filter((row) => !old.has(row.id));
      return [...steps, { own, web, people: fx.db.users.length - people, owners: added.map((row) => String(row.user_id || row.created_by || "")) }];
    }).finally(() => { for (const key of Object.keys(support)) delete support[key]; Object.assign(support, known); });
    const [one, two, end] = result.steps;
    const seen = (s) => mineOf.map((key) => s.links[key]?.user_id || "").map((uid) => (uid === end.own ? "own" : uid));
    const stranger = label === "겹침" ? "user-wifi" : "own";
    ok(one.text.includes("저장했어요") && two.text.includes("저장했어요") && one.total <= 50 && two.total <= 50, `5부 1:1 첫 말 · ${label}: 두 말 모두 저장되고 한도를 넘지 않는다 (${one.total}·${two.total})`);
    eq([seen(one), one.sent, lost, one.held], [linked ? ["own", "own", "own"] : ["", "", label === "겹침" ? stranger : ""], sent, reply ? 1 : 0, []], `5부 1:1 첫 말 · ${label}: 첫 말 뒤의 별칭·저장 수(함수·표 전체)·남은 잠금`);
    eq([end.people, end.owners, end.web], [1, [end.own, end.own], linked ? end.own : ""], `5부 1:1 첫 말 · ${label}: 사람은 하나만 생기고 두 기록과 웹 로그인이 모두 그 사람이다`);
    eq([seen(two), two.held], [["own", "own", stranger], []], `5부 1:1 첫 말 · ${label}: 다음 말 뒤에는 모두 이어져 있다`);
  }
});

// 답 앞에서 잇는 길: 겹치면 그만두고 오류로 올린다. 앞에서 한 판단(주인·통합 상태·잇기 제안)은 모두 버리고, 다음 요청이 새로 판단한 답은 그 일이 먼저 있었을 때와 같다.
// V22.9.179(답 줄이기): 1:1 한 건 저장이 구성원 명단 읽기 하나를 덜 하면서, 위 ‘사용자 조회가 나뉨 · 켬’ 장면은 더 이상 남은 호출이 모자란 갈래(처음부터 표 전체 —
// identity-chat-first.js hasDatabaseRoom(env, 6))를 지나지 않는다. 그 갈래를 요청 예산을 정해 둔 채 잇기 함수를 바로 불러 본다(남은 호출 넉넉함 = 30회 씀, 모자람 = 42회 씀).
await part("5부 남은 호출이 모자란 잇기(단위)", async () => {
  const link = (used, mode) => scene(mode, async (fx) => {
    const self = `skill_identity:budget-v229175-${used}`, login = `kakao_login:90117500${used}`;
    const env = { ...fx.env, __AB_REQUEST_USER_ROWS: new Map(), __AB_IDENTITY_CONFIRMED: new Map(), __AB_DB_BUDGET: { used, limit: 50 } };
    const message = await caught(() => persistIdentityAliases(env, [self, login], "user-bin", "skill", { trustedKakaoCaller: true }));
    const links = linksOf(fx);
    return [{ message, used: env.__AB_DB_BUDGET.used, links: [self, login].map((key) => links[key]?.user_id || "") }];
  });
  const row = (r) => [r.steps[0].message, r.steps[0].links, r.trace.changes, r.trace.fullReads, r.trace.fullWrites, r.steps[0].used <= 50];
  // 넉넉함: 켬은 쓰기 함수 하나로 잇고, 쓰기만 거절은 함수가 거절된 뒤 표 전체로 잇는다(호출 2회 더).
  eq(row(await link(30, "켬")), ["", ["user-bin", "user-bin"], 1, 0, 0, true], "5부 남은 호출 넉넉함 · 켬: 쓰기 함수로 잇는다(표 전체 없음)");
  eq(row(await link(30, "쓰기만 거절")), ["", ["user-bin", "user-bin"], 1, 1, 1, true], "5부 남은 호출 넉넉함 · 쓰기만 거절: 함수가 거절된 뒤 표 전체로 잇는다");
  // 모자람: 함수를 부르지 않고 처음부터 표 전체로 잇는다 — 쓰기만 거절이어도 한도(50) 안에서 별칭을 잇는다(함수부터 불렀다면 거절 뒤 표 전체 2회가 한도를 넘는다).
  eq(row(await link(42, "켬")), ["", ["user-bin", "user-bin"], 0, 1, 1, true], "5부 남은 호출 모자람 · 켬: 처음부터 표 전체로 잇는다(함수 쓰기 없음)");
  eq(row(await link(42, "쓰기만 거절")), ["", ["user-bin", "user-bin"], 0, 1, 1, true], "5부 남은 호출 모자람 · 쓰기만 거절: 함수를 부르지 않아 거절이 겹쳐도 한도 안에서 잇는다");
  // V22.9.179 Codex 처음 검토(검사 P2-1): 실제 첫 말처럼 답 뒤 처리(afterReplyStrict)와 예약 2회를 둔 채, 갈래를 정하는 때의 남은 호출이 정확히 6회(30 → 41회 씀)와
  // 5회(42회 씀)인 두 점을 본다 — 문턱을 5로 낮추거나 7로 올리면 둘 중 하나가 갈래를 바꾼다(변이 시험으로 확인).
  const edge = (used, mode) => scene(mode, async (fx) => {
    const self = `skill_identity:edge-v229179-${used}`, login = `kakao_login:90117900${used}`;
    const env = { ...fx.env, __AB_REQUEST_USER_ROWS: new Map(), __AB_IDENTITY_CONFIRMED: new Map(), __AB_DB_BUDGET: { used, limit: 50, reserved: 2 } };
    const message = await caught(() => persistIdentityAliases(env, [self, login], "user-bin", "skill", { trustedKakaoCaller: true, afterReplyStrict: true }));
    const links = linksOf(fx);
    return [{ message, used: env.__AB_DB_BUDGET.used, links: [self, login].map((key) => links[key]?.user_id || "") }];
  });
  const edgeRow = (r) => [r.steps[0].message, r.steps[0].links, r.trace.lookups, r.trace.changes, r.trace.fullReads, r.trace.fullWrites, r.steps[0].used];
  eq(edgeRow(await edge(41, "켬")), ["", ["user-bin", "user-bin"], 1, 1, 0, 0, 46], "5부 남은 호출 정확히 6 · 켬: 쓰기 함수로 잇는다(46회 — 예약 2회를 더해 한도 안)");
  eq(edgeRow(await edge(41, "쓰기만 거절")), ["", ["user-bin", "user-bin"], 1, 1, 1, 1, 48], "5부 남은 호출 정확히 6 · 쓰기만 거절: 거절 뒤 표 전체 2회까지 한도 안(48회 + 예약 2)");
  eq(edgeRow(await edge(42, "켬")), ["", ["user-bin", "user-bin"], 0, 0, 1, 1, 47], "5부 남은 호출 정확히 5 · 켬: 처음부터 표 전체로 잇는다");
  eq(edgeRow(await edge(42, "쓰기만 거절")), ["", ["user-bin", "user-bin"], 0, 0, 1, 1, 47], "5부 남은 호출 정확히 5 · 쓰기만 거절: 함수를 부르지 않는다(불렀다면 거절 뒤 2회가 한도를 넘는다)");
});
await part("5부 겹치면 그만두고 다음에 새로 판단", async () => {
  const self = "skill_identity:race-v229175", login = "kakao_login:901175011";
  const strong = (userId) => ({ provider: "kakao", provider_subject: "901175011", user_id: userId });
  const run = (event, { prepare, paused = false, before = false } = {}) => scene("켬", async (fx) => {
    const attempt = async () => {
      globalThis.__AB_EFFECTIVE_USER_CACHE?.clear();
      const earlier = { chatUserId: "earlier-chat", loginUserId: "earlier-login" };
      const env = { ...fx.env, __AB_REQUEST_USER_ROWS: new Map(), __AB_IDENTITY_CONFIRMED: new Map(), __AB_PENDING_ACCOUNT_LINK_OFFERS: [earlier] }, sent = sentChanges(fx).length;
      const message = await caught(() => persistIdentityAliases(env, [self, login], "user-bin", "skill", { trustedKakaoCaller: true }));
      const links = linksOf(fx);
      return { message, links: [self, login].map((key) => links[key]?.user_id || ""), earlier: env.__AB_PENDING_ACCOUNT_LINK_OFFERS[0] === earlier, offers: env.__AB_PENDING_ACCOUNT_LINK_OFFERS.slice(1).map((offer) => [offer.chatUserId, offer.loginUserId]), sent: sentChanges(fx).length - sent, held: heldLocks(fx) };
    };
    let restore = () => {};
    if (before) event(fx);
    else if (!paused) onFirstChange(fx, event);
    else {
      // 잠금 안의 읽기가 답한 뒤, 이 인스턴스의 다른 요청이 함수를 멈추고 그 사이 표도 바뀐다.
      let reads = 0;
      restore = intercept(async ({ url, forward }) => { if (!url.pathname.endsWith(`/rpc/${LOOKUP}`)) return null; const answer = await forward(); reads += 1; if (reads === 2) { event(fx); globalThis.__AB_IDENTITY_LINKS_RPC_V229175.pausedUntil = Date.now() + 60 * 1000; } return answer; });
    }
    try { return before ? [await attempt()] : [await attempt(), await attempt()]; } finally { restore(); }
  }, { prepare });
  for (const [label, event, options, between, want, offers] of [
    ["앱 별칭의 주인이 생김", (fx) => { fx.db.accountbook_user_identities.push(strong("user-wifi")); putLinks(fx, { [self]: linkTo("user-bin") }); }, {}, ["user-bin", ""], ["user-bin", ""], [["user-bin", "user-wifi"]]],
    ["앱 별칭의 주인이 이 사람이 됨", (fx) => { fx.db.accountbook_user_identities.find((row) => row.provider_subject === "901175011").user_id = "user-bin"; putLinks(fx, { [self]: linkTo("user-bin") }); }, { prepare: (fx) => fx.db.accountbook_user_identities.push(strong("user-wifi")) }, ["user-bin", ""], ["user-bin", "user-bin"], []],
    ["이 사람이 다른 계정에 통합됨", (fx) => { mergeBinIntoWifi(fx); putLinks(fx, { [self]: linkTo("user-wifi") }); }, {}, ["user-wifi", ""], ["user-wifi", "user-wifi"], []],
  ]) {
    const [first] = (await run(event, { ...options, before: true })).steps;
    eq([first.message, first.links, first.offers], ["", want, offers], `5부 ${label}: 먼저 있었을 때의 답`);
    for (const paused of [false, true]) {
      const raced = await run(event, { ...options, paused }), [one, two] = raced.steps;
      const how = paused ? "함수를 멈춘 채 겹침" : "겹침";
      eq([one.message, one.links, one.sent, one.held], ["identity_alias_persistence_failed:identity_links_changed", between, paused ? 0 : 1, []], `5부 ${label} · ${how}: 한 번만 시도하고 아무것도 쓰지 않으며 잠금을 푼다`);
      eq([one.offers, one.earlier], [[], true], `5부 ${label} · ${how}: 낡은 판단에서 나온 잇기 제안만 버린다(먼저 있던 제안은 그대로)`);
      eq([two.message, two.links, two.offers, two.held, raced.fillers], ["", want, offers, [], 1500], `5부 ${label} · ${how}: 다음 요청이 새로 판단한 답이 같다`);
    }
  }
});

// 별칭은 그대로인데 잠금만 잃은 때도 같다(그 사이 다른 요청이 무엇을 했는지 모른다).
await part("5부 잠금을 잃은 때의 잇기 제안", async () => {
  const { steps } = await scene("켬", async (fx) => {
    onFirstChange(fx, loseLock);
    const seen = [];
    for (let round = 0; round < 2; round += 1) {
      globalThis.__AB_EFFECTIVE_USER_CACHE?.clear();
      const env = { ...fx.env, __AB_REQUEST_USER_ROWS: new Map(), __AB_IDENTITY_CONFIRMED: new Map() };
      const message = await caught(() => persistIdentityAliases(env, ["skill_identity:race-v229175", "kakao_login:901175011"], "user-bin", "skill", { trustedKakaoCaller: true }));
      seen.push([message, (env.__AB_PENDING_ACCOUNT_LINK_OFFERS || []).map((offer) => [offer.chatUserId, offer.loginUserId]), Object.keys(linksOf(fx)), heldLocks(fx)]);
    }
    return [{ seen }];
  }, { prepare: (fx) => fx.db.accountbook_user_identities.push({ provider: "kakao", provider_subject: "901175011", user_id: "user-wifi" }) });
  eq(steps[0].seen, [["identity_alias_persistence_failed:identity_links_lock_lost", [], [], []], ["", [["user-bin", "user-wifi"]], ["skill_identity:race-v229175"], []]], "5부 잠금을 잃음: 아무것도 쓰지 않고 제안도 버리고, 다음 요청이 새로 판단한 제안을 남긴다");
});

// 저장 결과를 모를 때는 판단이 낡은 것이 아니다 — 끈 때(표 전체 쓰기)와 같이 잇기 제안을 그대로 둔다.
await part("5부 저장 결과를 모를 때의 잇기 제안", async () => {
  const seen = [];
  for (const mode of ["끔", "켬"]) {
    const { steps: [one] } = await scene(mode, async (fx) => {
      const env = { ...fx.env, __AB_REQUEST_USER_ROWS: new Map(), __AB_IDENTITY_CONFIRMED: new Map() };
      const restore = intercept(({ url, method }) => ((mode === "켬" ? url.pathname.endsWith(`/rpc/${CHANGE}`) : method === "POST" && url.pathname.endsWith("/accountbook_settings")) ? failure(503) : null));
      try {
        const message = await caught(() => persistIdentityAliases(env, ["skill_identity:race-v229175", "kakao_login:901175011"], "user-bin", "skill", { trustedKakaoCaller: true }));
        return [{ message, offers: (env.__AB_PENDING_ACCOUNT_LINK_OFFERS || []).map((offer) => [offer.chatUserId, offer.loginUserId]), links: Object.keys(linksOf(fx)), held: heldLocks(fx) }];
      } finally { restore(); }
    }, { prepare: (fx) => fx.db.accountbook_user_identities.push({ provider: "kakao", provider_subject: "901175011", user_id: "user-wifi" }) });
    seen.push(one);
  }
  ok(/^identity_alias_persistence_failed:supabase_write_result_unknown/.test(seen[0].message), `5부 저장 결과를 모를 때 · 끔: 결과 불확실 (${seen[0].message.slice(0, 80)})`);
  eq([seen[0].offers, seen[0].links, seen[0].held], [[["user-bin", "user-wifi"]], [], []], "5부 저장 결과를 모를 때 · 끔: 잇기 제안은 남고 별칭은 없고 잠금은 풀린다");
  eq(seen[1], seen[0], "5부 저장 결과를 모를 때: 켠 때도 같다");
});

// 웹에서 먼저 가입한 사람(user-bin)이 처음 말한다 — 별칭을 답 앞에서 잇는다.
await part("5부 답 앞의 첫 말", async () => {
  const app = { appUserId: "901175004" }, self = `skill_identity:${KEYS.web}`, login = "kakao_login:901175004";
  // 1:1 에서는 쓸 가계부를 먼저 고르게 한다 — 두 계정 모두 이미 골라 둔 것으로 본다.
  const strong = (fx) => { fx.db.accountbook_user_identities.push({ provider: "kakao", provider_subject: "901175004", user_id: "user-bin" }); for (const id of ["user-bin", "user-wifi"]) fx.db.accountbook_settings.push({ key: `kakao_selected_household_v2251:${id}`, value: "house-home" }); };
  const talk = (mode, room, texts, before) => scene(mode, async (fx) => {
    const old = new Set(fx.db.transactions.map((row) => row.id)), homes = fx.db.households.length;
    before(fx);
    const steps = [];
    for (const text of texts) {
      const said = await say(fx, text, { user: KEYS.web, room, properties: app });
      const added = fx.db.transactions.filter((row) => !old.has(row.id)), links = linksOf(fx);
      steps.push(step(text, { ...said, owners: added.map((row) => String(row.user_id || row.created_by || "")), homes: fx.db.households.length - homes, links: [self, login].map((key) => links[key]?.user_id || ""), held: heldLocks(fx), offers: offersIn(fx) }));
      if (lockRow(fx)) loseLock(fx);
    }
    return steps;
  }, { prepare: strong });
  // 겹치면: 저장하지 않았다고 답하고, 가계부도 기록도 만들지 않으며, 잠금을 남기지 않는다. 같은 말을 다시 보내면 저장되고, 바로 이은 다른 말도 저장된다.
  for (const [where, room] of [["단톡방", ROOM], ["1:1", ""]]) for (const [label, during] of [["별칭이 바뀜", (fx) => putLinks(fx, { [login]: linkTo("user-bin", "kakao_login") })], ["잠금 시한이 지남", loseLock]]) {
    const { steps: [one, two, three], users } = await talk("켬", room, ["점심 8000원", "점심 8000원", "커피 2000원"], (fx) => onFirstChange(fx, during));
    ok(one.status === 200 && one.text.includes("이번 내용은 저장하지 못했어요") && one.text.includes("한 번 더 보내"), `5부 답 앞의 첫 말 · ${where} · ${label}: 저장하지 못했으니 다시 보내라고 답한다 (${one.text.slice(0, 80).replace(/\n/g, " ")})`);
    eq([one.owners, one.homes, one.links[0], one.held, one.offers], [[], 0, "", [], 0], `5부 답 앞의 첫 말 · ${where} · ${label}: 기록·가계부·채팅 별칭·잠금·제안을 남기지 않는다`);
    ok(two.text.includes("저장했어요") && three.text.includes("저장했어요"), `5부 답 앞의 첫 말 · ${where} · ${label}: 다시 보낸 말과 다음 말이 저장된다`);
    eq([three.owners, three.links, three.held, users], [["user-bin", "user-bin"], ["user-bin", "user-bin"], [], 2], `5부 답 앞의 첫 말 · ${where} · ${label}: 모두 그 웹 계정의 것이다`);
  }
  // 그 계정을 찾은 뒤 잠금을 잡기 전에 다른 계정에 통합됐다: 별칭도 기록도 주 계정으로 간다(변수와 무관하다). 통합이 먼저 끝났을 때와 같다.
  for (const [where, room] of [["단톡방", ROOM], ["1:1", ""]]) for (const mode of ["끔", "켬"]) {
    const seen = [];
    for (const before of [mergeBinIntoWifi, (fx) => onFirst(fx, (name, data) => name === "accountbook_claim_operation" && data.p_key === LOCK_KEY, mergeBinIntoWifi)]) {
      const { steps: [one], users } = await talk(mode, room, ["점심 8000원"], before);
      seen.push([one.text, one.owners, one.homes, one.links, one.held, users]);
    }
    ok(seen[0][0].includes("저장했어요"), `5부 답 앞의 첫 말 · ${where} · ${mode}: 통합이 먼저 끝났으면 저장된다 (${seen[0][0].slice(0, 60).replace(/\n/g, " ")})`);
    eq([seen[0][1], seen[0][3], seen[0][4]], [["user-wifi"], ["user-wifi", "user-wifi"], []], `5부 답 앞의 첫 말 · ${where} · ${mode}: 통합이 먼저 끝났으면 주 계정의 것이다`);
    eq(seen[1], seen[0], `5부 답 앞의 첫 말 · ${where} · ${mode}: 찾은 뒤 통합돼도 답·기록·별칭이 같다`);
  }
});

await part("6부 SQL 과 앱의 짝", async () => {
  const apply = read("migrations/V22_9_175_IDENTITY_LINKS_RPC_APPLY_REVIEW_ONLY.sql");
  const rollback = read("migrations/V22_9_175_IDENTITY_LINKS_RPC_ROLLBACK_REVIEW_ONLY.sql");
  const source = read("src/modules/auth/identity-reauth.js");
  for (const [name, text, guard] of [["적용", apply, "v229175_review_only_identity_links_rpc_approval_required"], ["되돌리기", rollback, "v229175_review_only_identity_links_rpc_rollback_approval_required"]]) {
    const body = text.replace(/^--.*$/gm, (line) => " ".repeat(line.length));
    const at = body.indexOf(`RAISE EXCEPTION '${guard}'`);
    const first = Math.min(...["CREATE ", "DROP ", "GRANT ", "REVOKE ", "INSERT ", "UPDATE ", "DELETE ", "ALTER "].map((word) => { const found = body.indexOf(word); return found < 0 ? Infinity : found; }));
    ok(text.startsWith("-- 실행 금지(DO NOT RUN)") && body.indexOf("BEGIN;") >= 0 && at > body.indexOf("BEGIN;") && at < first, `6부 ${name} SQL: 첫 줄이 실행 금지이고, 막는 줄이 바꾸는 줄보다 먼저다`);
    ok(body.includes("NOTIFY pgrst, 'reload schema';"), `6부 ${name} SQL: 함수 목록을 다시 읽게 한다`);
  }
  const code = apply.replace(/^\s*--.*$/gm, "");
  const signature = { [LOOKUP]: "text[], text, text", [CHANGE]: "jsonb, jsonb, text" };
  for (const [name, args] of Object.entries(signature)) {
    ok((source.includes(`"/rest/v1/rpc/${name}"`) || (source.includes(`const path = "${name}";`) && source.includes("`/rest/v1/rpc/${path}`"))) && code.includes(`CREATE FUNCTION public.${name}(`), `6부 ${name}: 앱이 부르는 이름 = SQL 이 만드는 이름`);
    const call = `public.${name}(${args})`;
    ok(code.includes(`REVOKE ALL ON FUNCTION ${call} FROM PUBLIC;`) && code.includes(`REVOKE ALL ON FUNCTION ${call} FROM anon, authenticated;`) && code.includes(`GRANT EXECUTE ON FUNCTION ${call} TO service_role;`), `6부 ${name}: service_role 만 부를 수 있다`);
    ok(rollback.includes(`DROP FUNCTION IF EXISTS ${call};`), `6부 ${name}: 되돌리기가 그 함수를 지운다`);
  }
  eq([(code.match(/\bCREATE\b/g) || []).length, (code.match(/\bCREATE FUNCTION public\./g) || []).length, /\bOR REPLACE\b|\bDROP\b|\bALTER\b/.test(code)], [2, 2, false], "6부 적용 SQL 은 함수 둘만 새로 만든다(있는 것을 바꾸거나 지우지 않는다)");
  // 모형과 견준 시험(저장소 밖의 PGlite 시험)이 본 바로 그 SQL 인가. SQL 을 고치면 그 시험을 다시 돌리고 이 값을 그 시험이 찍은 값으로 바꾼다.
  eq(createHash("sha256").update(code.replace(/\s+/g, " ").trim()).digest("hex"), "fbb487703b655311dd95a65daeefd16df5bfda9b0c2be6c64497086ac2a75515", "6부 적용 SQL(주석을 뺀 글)이 시험한 그대로다");
  ok((code.match(/SECURITY INVOKER/g) || []).length === 2 && !/SECURITY DEFINER/.test(code) && (code.match(/SET search_path TO 'pg_catalog', 'pg_temp'/g) || []).length === 2, "6부 두 함수 모두 부른 쪽 권한이고 찾는 길이 고정이다");
  const lookupBody = code.slice(code.indexOf(`FUNCTION public.${LOOKUP}`), code.indexOf("$lookup$;")), changeBody = code.slice(code.indexOf(`FUNCTION public.${CHANGE}`), code.indexOf("$change$;"));
  ok(/\bSTABLE\b/.test(lookupBody) && !/\b(?:INSERT|UPDATE|DELETE)\b/.test(lookupBody), "6부 읽기 함수는 STABLE 이고 쓰지 않는다");
  ok(/\bVOLATILE\b/.test(changeBody) && changeBody.includes("FOR UPDATE") && !/\bDELETE\b/.test(changeBody) && (changeBody.match(/'user_identity_links'/g) || []).length === 3 && (changeBody.match(/UPDATE public\.|INSERT INTO public\./g) || []).length === 2, "6부 쓰기 함수는 그 줄만 잠그고 쓰며 지우지 않는다");
  // 쓰기 함수가 보는 잠금 = 앱이 잡는 잠금(runtime/leases.js)·모형의 잠금. 잠금을 본 다음에 표를 잡는다.
  ok(LOCK_KEY === `settings-rmw:${LINKS_KEY}` && read("src/modules/runtime/leases.js").includes(`withSettingsRmwLease(env, "${LOCK_KEY}", task)`) && changeBody.includes(`l.operation_key = '${LOCK_KEY}' AND l.owner = p_lock_owner AND l.locked_until > clock_timestamp()`), "6부 잠금 이름이 앱과 같고, 주인과 시한을 본다");
  ok(changeBody.indexOf("FOR SHARE") > 0 && changeBody.indexOf("FOR SHARE") < changeBody.indexOf("'identity_links_lock_lost'") && changeBody.indexOf("'identity_links_lock_lost'") < changeBody.indexOf("FOR UPDATE"), "6부 잠금 줄을 먼저 잡고 본 뒤에 표를 잡는다");
  // 별칭은 본문으로 묻는다. 저장소 요청을 보내는 곳(data/supabase-client.js)은 바로 그 주소만 조회로 다룬다.
  const client = read("src/modules/data/supabase-client.js");
  ok(source.includes(`"/rest/v1/rpc/${LOOKUP}", { method: "POST", body:`) && client.includes(`const READ_ONLY_RPC_PATH_V229175 = "/rest/v1/rpc/${LOOKUP}";`) && client.includes('(method === "POST" && path === READ_ONLY_RPC_PATH_V229175)'), "6부 조회로 다루는 주소 = 앱이 읽기 함수를 부르는 주소");
  // 줄을 기다리는 시간의 상한: 이 함수가 잡아 둔 잠금 줄 때문에 다른 요청이 전역 식별 잠금을 풀거나 잡지 못하는 시간이 그만큼으로 끝난다.
  eq([(code.match(/^SET lock_timeout TO '2s'$/gm) || []).length, changeBody.includes("SET lock_timeout TO '2s'")], [1, true], "6부 쓰기 함수만 줄을 2초까지 기다린다");
  const limit = Number((source.match(/IDENTITY_LINKS_RPC_MAX_KEYS_V229175 = (\d+);/) || [])[1]);
  const limits = [/cardinality\(p_keys\) > (\d+)\b/.exec(lookupBody)?.[1], /NOT BETWEEN 1 AND (\d+)\b/.exec(changeBody)?.[1]].map(Number);
  eq([limit, ...limits], [50, 50, 50], "6부 별칭 수 한도가 앱과 같다");
  ok(source.includes('new Set(["local_web:"])') && lookupBody.includes("p_prefix <> 'local_web:'"), "6부 접두사 목록이 앱과 같다");
  ok(source.includes("migrations/V22_9_175_IDENTITY_LINKS_RPC_APPLY_REVIEW_ONLY.sql") && ["changed", "lock_lost"].every((name) => changeBody.includes(`'identity_links_${name}'`)) && source.includes("/^identity_links_(?:changed|lock_lost)$/"), "6부 앱이 가리키는 SQL 파일과 ‘그 사이 바뀜’·‘잠금을 잃음’ 이름이 맞다");
  // 표 전체를 읽거나 쓰는 자리: 늘면 전송량이 다시 는다. 계정 통합(관리자·본인 잇기)과 다른 카카오 로그인 확인만 남겼다.
  const sites = { reads: [], writes: [], loaders: [], wholeLoaders: [] };
  const walk = (dir) => { for (const item of readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })) { const path = `${dir}/${item.name}`; if (item.isDirectory()) walk(path); else if (item.name.endsWith(".js") && item.name !== "historical-runtime-assets.js") {
    for (const line of read(path).split("\n")) {
      if (/(?<!function )\bfetchUserIdentityLinks\(/.test(line)) sites.reads.push(path);
      if (/(?<!function )\bsaveUserIdentityLinks\(/.test(line)) sites.writes.push(path);
      for (const [, args] of line.matchAll(/(?<!function )\bidentityLinksLoaderV229154\(([^)]*)\)/g)) (/^env, user\??\.id$/.test(args) ? sites.loaders : sites.wholeLoaders).push(path);
    }
  } } };
  walk("src/modules");
  const own = "src/modules/auth/identity-reauth.js", merge = "src/modules/admin/identity-merge.js", link = "src/modules/auth/kakao-account-link.js";
  eq([sites.reads.sort(), sites.writes.sort()], [[merge, own, own, own, link], [merge, own]], "6부 표 전체를 읽고 쓰는 자리가 정한 곳뿐이다");
  eq([sites.loaders.length, sites.wholeLoaders], [5, []], "6부 화면의 읽기 함수는 다섯 곳 모두 그 화면의 사용자 번호를 준다");
});

const failed = results.filter((result) => !result.ok);
if (process.env.V229175_VERBOSE === "1") for (const result of results) console.log(`${result.ok ? "ok" : "NG"} ${result.name}`);
if (failed.length) {
  console.error(`FAIL: V22.9.175 식별 링크 — ${failed.length} of ${results.length} checks`);
  for (const result of failed) console.error(` - ${result.name}`);
  process.exit(1);
}
console.log(`PASS: V22.9.175 식별 링크 — 물은 별칭만 읽기·바뀐 별칭만 쓰기, 변수 없으면 앞 판 그대로, 함수를 부를 수 없으면 표 전체로, 켠 때·끈 때·함수 없을 때의 답·화면·표 같음, 겨루기, 검토용 SQL (${results.length} checks)`);
