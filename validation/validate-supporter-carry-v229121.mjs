#!/usr/bin/env node
// V22.9.121 후원 확인 기록 옮기기 검사(V22.9.173 에서 포인트 색 부분을 ‘없앤 쿠키’ 확인으로 바꿨다).
//   1. carryUserSettingsAfterMergeV229121(my/merge-carry.js)를 가짜 설정 표로 직접 부른다: 네 줄을 key=in.(…) 한 번으로 읽기, 보조 계정 기록만
//      있으면 옮기기, 둘 다 있으면 합치기(시작일·끝나는 날·메모 — 옛 줄의 공개 명단 이름은 옮기지 않는다, V22.9.173), 값 오류는 그대로, 안내 확인 기록 복사(보조 줄은 남김),
//      읽기·쓰기·지우기 실패와 남은 호출 부족은 운영 이벤트만 남기고 던지지 않음, DB 호출 많아야 4회, 이벤트에 키·값 없음.
//   2. 관리자 계정 통합(POST /admin/identity/merge → performIdentityMerge)으로 같은 일이 실제로 일어나는지: 옮기기·합치기·둘 다 없음·값 오류·
//      안내 기록 복사, 설정 읽기·쓰기·지우기 실패에도 통합은 성공하고 운영 이벤트 하나, 늘어난 DB 호출은 옮긴 만큼(읽기 1 + 쓰기 3 = 4)뿐.
//   3. 없앤 포인트 색 쿠키 ab_sp(V22.9.173): 브라우저에 하루까지 남아 있는 옛 쿠키(ab_sp=1)를 보내도 홈·전체 메뉴·참여자·다른 셸 화면·공개·관리자·로그인 화면과
//      HTML 이 아닌 응답·HEAD·POST 가 쿠키 없는 요청과 상태·글자·머리까지 같고, 어떤 응답(로그아웃·가입 포함)도 그 쿠키를 주거나 지우지 않는다.
//   4. 소스: MANIFEST·호출 자리.
// 실제 번들(src/index.js)의 app.fetch 와 QA 픽스처, 그리고 옮기기 모듈을 직접 불러 본다. DB·네트워크 없음. 장면 시계 2026-07-15(KST).
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { app, BASE, ctx, fixture, intercept, post, putSetting, settingValue, withClock } from "./lib-audit-v22934.mjs";
import { carryUserSettingsAfterMergeV229121 } from "../src/modules/my/merge-carry.js";
import { ACCOUNTBOOK_SHELL_CSS_ASSET_PATH } from "../src/modules/assets/asset-registry.js";

let checks = 0;
const failures = [];
const show = (value) => { try { return String(JSON.stringify(value)).slice(0, 300); } catch (_) { return String(value).slice(0, 300); } };
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { checks += 1; if (!isDeepStrictEqual(actual, expected)) failures.push(`${msg} — 실제 ${show(actual)} · 기대 ${show(expected)}`); }
async function section(name, task) {
  try { await task(); } catch (error) {
    checks += 1;
    failures.push(`${name}: 구간이 끝까지 돌지 못했다 — ${String(error?.stack || error).split("\n").slice(0, 3).join(" ").slice(0, 360)}`);
  }
}
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const opsEvents = () => globalThis.__AB_OPS_EVENTS || [];
const opsMark = () => new Set(opsEvents());
const eventsSince = (mark) => opsEvents().filter((entry) => !mark.has(entry));

const TODAY = "2026-07-15";
const HOME = "/app?month=2026-07&household_id=house-home";
const MOBILE = "/m?month=2026-07&household_id=house-home";
const MENU = "/menu?household_id=house-home&month=2026-07";
const MEMBERS = "/my/members?household_id=house-home&month=2026-07";
const SELF_PAGES = [["홈", HOME], ["홈(/m)", MOBILE], ["전체 메뉴", MENU], ["참여자", MEMBERS]];
const SHELL_PAGES = [
  "/reports?month=2026-07&household_id=house-home",
  "/my/analysis?month=2026-07&household_id=house-home",
  // V22.9.151 계획·리포트 개편: ‘전체 요약’(/my/settings)은 이제 예산 화면으로 넘기기만 한다(아래 SETTINGS_REDIRECT — 넘어간 예산 화면은 이 목록의 /budgets 다).
  "/payment-methods?month=2026-07&household_id=house-home",
  "/budgets?month=2026-07&household_id=house-home",
  "/settlement-summary?month=2026-07&household_id=house-home",
  "/my/households",
  "/my/backup",
  "/goals",
  "/annual",
  "/my/setup",
];
const SETTINGS_REDIRECT = ["/my/settings?month=2026-07&household_id=house-home", "/budgets?month=2026-07&household_id=house-home"];
const ADMIN_PASSWORD = "qa-v229121-carry-admin";
const flagValue = (since, until = null, note = "QA") => ({ since, until, note });
// 옛 판(V22.9.95~171)이 적은 줄에는 공개 명단 이름 칸이 있다. 옮긴 줄에는 남지 않아야 한다(V22.9.173).
const oldFlag = (since, until, note, publicName) => JSON.stringify({ since, until, note, public_name: publicName });
const flag = (...args) => JSON.stringify(flagValue(...args));
const CONSENT = JSON.stringify({ version: "2026-11-13", at: "2026-07-02T00:00:00.000Z", via: "kakao" });
const CONSENT_PRIMARY = JSON.stringify({ version: "2026-11-13", at: "2026-07-01T00:00:00.000Z", via: "local" });

function spCookies(response) {
  return (typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : []).filter((line) => /^ab_sp=/.test(line));
}
async function get(fx, path, cookie = "", { method = "GET", headers = {} } = {}) {
  const response = await app.fetch(new Request(`${BASE}${path}`, { method, headers: { ...(cookie ? { cookie } : {}), accept: "text/html", ...headers } }), fx.env, ctx);
  return {
    status: response.status,
    headers: response.headers,
    location: response.headers.get("location") || "",
    cookies: typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [],
    sp: spCookies(response),
    html: method === "HEAD" ? "" : await response.text(),
  };
}
const accented = (html) => /data-supporter|abSupporter|data-ab-accent/.test(String(html));
const count = (text, needle) => String(text).split(needle).length - 1;
const sameHeaders = (a, b, names = ["content-type", "cache-control", "content-security-policy", "vary", "x-frame-options"]) => names.every((name) => a.headers.get(name) === b.headers.get(name));

// Supabase 로 가는 요청만 적는다(픽스처 fetch 는 그대로 돈다).
async function withDb(task) {
  const log = [];
  const restore = intercept(({ url, method, init }) => {
    if (url.hostname.endsWith("supabase.co")) {
      const headers = new Headers(init?.headers || {});
      const path = `${url.pathname}${url.search}`;
      log.push({ method, path, decoded: decodeURIComponent(path), prefer: headers.get("prefer") || "", body: typeof init?.body === "string" ? init.body : "" });
    }
    return null;
  });
  try { return { result: await task(), log }; } finally { restore(); }
}

// ── 1. 옮기기 함수 직접(가짜 설정 표) ────────────────────────────────────────
const UNIT_ENV = Object.freeze({ SUPABASE_URL: "https://unit-v229121.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "unit-key-v229121" });
const P = "unit-primary";
const S = "unit-secondary";
async function unitCarry(rows = {}, { fail = {}, hasRoom = null, primary = P, secondary = S } = {}) {
  const table = new Map(Object.entries(rows));
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const method = String(init.method || "GET").toUpperCase();
    const body = typeof init.body === "string" ? init.body : "";
    calls.push({ method, path: `${url.pathname}${url.search}`, key: url.searchParams.get("key") || "", body, prefer: new Headers(init.headers || {}).get("prefer") || "" });
    if (url.origin !== new URL(UNIT_ENV.SUPABASE_URL).origin || url.pathname !== "/rest/v1/accountbook_settings") return json({ message: "unexpected" }, 404);
    if (method === "GET") {
      if (fail.read) return json({ code: "QA", message: "read failed" }, 503);
      const list = String(url.searchParams.get("key") || "").match(/^in\.\((.*)\)$/)?.[1] || "";
      const keys = list.split(",").map((item) => item.replace(/^"|"$/g, "")).filter(Boolean);
      return json(keys.filter((key) => table.has(key)).map((key) => ({ key, value: table.get(key) })));
    }
    if (method === "POST") {
      const item = JSON.parse(body || "{}");
      if (fail.write?.includes(item.key)) return json({ code: "QA", message: "write failed" }, 503);
      table.set(item.key, item.value);
      return new Response(null, { status: 201 });
    }
    if (method === "DELETE") {
      if (fail.delete) return json({ code: "QA", message: "delete failed" }, 503);
      table.delete(String(url.searchParams.get("key") || "").replace(/^eq\./, ""));
      return new Response(null, { status: 204 });
    }
    return json([]);
  };
  const mark = opsMark();
  let outcome;
  let threw = null;
  try {
    outcome = await carryUserSettingsAfterMergeV229121({ ...UNIT_ENV }, primary, secondary, { path: "/my/account-link/run", ...(hasRoom ? { hasRoom } : {}) });
  } catch (err) {
    threw = err;
  } finally {
    globalThis.fetch = previous;
  }
  const events = eventsSince(mark).filter((entry) => /^merge_settings_carry_/.test(entry.kind));
  return { table, calls, outcome, threw, events, value: (key) => table.get(key), parsed: (key) => (table.has(key) ? JSON.parse(table.get(key)) : undefined) };
}
const sk = (id) => `supporter:${id}`;
const ck = (id) => `consent:${id}`;

await section("1 옮기기 함수", async () => {
  const none = await unitCarry({});
  eq(none.calls.length, 1, "1-a 줄이 하나도 없으면 읽기 한 번뿐");
  eq(none.calls[0]?.method, "GET", "1-a 그 한 번은 GET");
  eq(none.calls[0]?.key, `in.("${sk(P)}","${sk(S)}","${ck(P)}","${ck(S)}")`, "1-b 네 줄(후원자 주·보조, 안내 기록 주·보조)을 key=in.(…) 한 번으로 읽는다");
  ok(/[?&]select=key%2Cvalue(?:&|$)/.test(none.calls[0]?.path || "") && /[?&]limit=4(?:&|$)/.test(none.calls[0]?.path || ""), "1-b select=key,value · limit=4");
  eq(none.outcome, { read: true, supporter: "none", consent: false, deferred: false, failed: [] }, "1-c 둘 다 없으면 아무것도 쓰지 않는다");
  eq(none.events.length, 0, "1-c 운영 이벤트 없음");

  const moved = await unitCarry({ [sk(S)]: flag("2026-06-01", null, "QA 송금", "와이파이") });
  eq(moved.parsed(sk(P)), flagValue("2026-06-01", null, "QA 송금", "와이파이"), "1-d 보조 계정 표시만 있으면 그대로 주 계정에 적는다");
  ok(!moved.table.has(sk(S)), "1-d 보조 계정 줄은 지운다");
  eq(moved.calls.map((c) => c.method), ["GET", "POST", "DELETE"], "1-d 호출: 읽기 → 쓰기 → 지우기(3회)");
  const write = moved.calls.find((c) => c.method === "POST");
  ok(write?.path === "/rest/v1/accountbook_settings?on_conflict=key" && /resolution=merge-duplicates/.test(write?.prefer || ""), "1-d 쓰기는 설정 upsert(on_conflict=key, merge-duplicates)");
  ok(typeof JSON.parse(write?.body || "{}").value === "string", "1-d 값은 문자열(JSON)로 적는다(관리자 화면이 쓰는 모양과 같다)");
  eq(moved.calls.find((c) => c.method === "DELETE")?.path, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(sk(S))}`, "1-d 지우기는 보조 계정 키 하나(eq)");
  eq(moved.outcome.supporter, "moved", "1-d 결과 moved");

  const merged = await unitCarry({
    [sk(P)]: flag("2026-05-01", "2026-08-31", "카카오페이"),
    [sk(S)]: oldFlag("2026-03-01", "2026-12-31", "계좌 송금", "와이파이"),
  });
  eq(merged.parsed(sk(P)), flagValue("2026-03-01", "2026-12-31", "카카오페이 / 계좌 송금"), "1-e 둘 다 있으면: 이른 시작일 · 늦은 끝나는 날 · 메모 ‘주 / 보조’ · 옛 명단 이름은 옮기지 않는다(V22.9.173)");
  ok(!merged.table.has(sk(S)), "1-e 합친 뒤 보조 계정 줄을 지운다");
  eq(merged.outcome.supporter, "merged", "1-e 결과 merged");
  const openEnded = await unitCarry({ [sk(P)]: oldFlag("2026-05-01", "2026-08-31", "A", "주 이름"), [sk(S)]: oldFlag("2026-06-01", null, "A", "보조 이름") });
  eq(openEnded.parsed(sk(P)), flagValue("2026-05-01", null, "A"), "1-f 한쪽 끝나는 날이 없으면(계속) 없음 · 같은 메모는 한 번 · 옛 명단 이름은 어느 쪽 것도 남지 않는다");
  const noteFromSecondary = await unitCarry({ [sk(P)]: flag("2026-05-01", null, ""), [sk(S)]: flag("2026-05-02", "2026-09-01", "보조 메모") });
  eq(noteFromSecondary.parsed(sk(P)), flagValue("2026-05-01", null, "보조 메모"), "1-g 주 계정 메모가 비면 보조 메모");
  const longNotes = await unitCarry({ [sk(P)]: flag("2026-05-01", null, "가".repeat(150)), [sk(S)]: flag("2026-05-01", null, "나".repeat(150)) });
  eq(longNotes.parsed(sk(P))?.note?.length, 200, "1-h 합친 메모는 200자에서 자른다");
  ok(String(longNotes.parsed(sk(P))?.note || "").startsWith(`${"가".repeat(150)} / `), "1-h 자른 메모도 주 계정 메모가 앞");

  for (const [label, bad] of [["JSON 아님", "{not json"], ["끝나는 날이 시작일보다 빠름", flag("2026-07-10", "2026-07-01")], ["시작일 없음", JSON.stringify({ until: null, note: "x" })], ["배열", "[]"]]) {
    const invalid = await unitCarry({ [sk(P)]: flag("2026-05-01", null, "주"), [sk(S)]: bad });
    ok(invalid.calls.length === 1 && invalid.table.get(sk(S)) === bad && invalid.parsed(sk(P))?.note === "주" && invalid.outcome.supporter === "invalid", `1-i 보조 계정 값 오류(${label})면 아무것도 바꾸지 않는다(읽기 1회)`);
  }
  const invalidPrimary = await unitCarry({ [sk(P)]: "{broken", [sk(S)]: flag("2026-06-01", null, "보조") });
  eq(invalidPrimary.parsed(sk(P)), flagValue("2026-06-01", null, "보조"), "1-j 주 계정 값이 오류면 보조 계정 표시로 덮는다");
  ok(!invalidPrimary.table.has(sk(S)) && invalidPrimary.outcome.supporter === "moved", "1-j 그때도 보조 줄을 지운다(moved)");

  const consent = await unitCarry({ [ck(S)]: CONSENT });
  ok(consent.value(ck(P)) === CONSENT && consent.value(ck(S)) === CONSENT, "1-k 안내 확인 기록: 주 계정에 없고 보조에 있으면 같은 값을 적고 보조 줄은 남긴다");
  eq(consent.calls.map((c) => c.method), ["GET", "POST"], "1-k 호출 2회(읽기·쓰기), 지우기 없음");
  ok(consent.outcome.consent === true && consent.outcome.supporter === "none", "1-k 결과 consent true");
  const consentKept = await unitCarry({ [ck(P)]: CONSENT_PRIMARY, [ck(S)]: CONSENT });
  ok(consentKept.value(ck(P)) === CONSENT_PRIMARY && consentKept.calls.length === 1, "1-l 주 계정에 이미 있으면 그대로(읽기 1회)");
  const consentEmpty = await unitCarry({ [ck(S)]: "" });
  ok(!consentEmpty.table.has(ck(P)) && consentEmpty.calls.length === 1, "1-l 보조 계정 값이 빈 글이면 옮기지 않는다");

  const all = await unitCarry({ [sk(S)]: oldFlag("2026-06-01", null, "QA 송금", "와이파이"), [ck(S)]: CONSENT });
  eq(all.calls.length, 4, "1-m 가장 많이 쓰는 경우도 DB 호출 4회(읽기 1 + 쓰기 2 + 지우기 1)");
  ok(isDeepStrictEqual(all.parsed(sk(P)), flagValue("2026-06-01", null, "QA 송금")) && all.value(ck(P)) === CONSENT && !all.table.has(sk(S)), "1-m 후원자 표시와 안내 기록을 함께 옮긴다");

  const readFail = await unitCarry({ [sk(S)]: flag("2026-06-01") }, { fail: { read: true } });
  ok(!readFail.threw && readFail.calls.length === 1 && readFail.table.has(sk(S)) && !readFail.table.has(sk(P)), "1-n 읽기 실패: 던지지 않고 아무것도 쓰지 않는다");
  eq(readFail.events.map((e) => [e.kind, e.severity, e.detail]), [["merge_settings_carry_failed", "warn", "settings carry pending (read): http_503"]], "1-n 운영 이벤트 하나(merge_settings_carry_failed · warn · 단계 read · 상태 코드만)");
  eq(readFail.events[0]?.path, "/my/account-link/run", "1-n 이벤트 경로는 부른 쪽 경로");
  eq(readFail.outcome.failed, ["read"], "1-n 결과 failed [read]");

  const writeFail = await unitCarry({ [sk(S)]: flag("2026-06-01", null, "QA 송금", "와이파이"), [ck(S)]: CONSENT }, { fail: { write: [sk(P)] } });
  ok(!writeFail.threw && writeFail.table.has(sk(S)) && !writeFail.table.has(sk(P)), "1-o 후원자 쓰기 실패: 보조 줄을 지우지 않는다(표시를 잃지 않게)");
  ok(writeFail.value(ck(P)) === CONSENT, "1-o 그래도 안내 기록 복사는 한다");
  eq(writeFail.calls.filter((c) => c.method === "DELETE").length, 0, "1-o 지우기 호출 없음");
  eq(writeFail.events.map((e) => e.detail), ["settings carry pending (supporter): supabase_write_result_unknown"], "1-o 운영 이벤트 하나(단계 supporter)");
  const deleteFail = await unitCarry({ [sk(S)]: flag("2026-06-01") }, { fail: { delete: true } });
  ok(deleteFail.table.has(sk(P)) && deleteFail.table.has(sk(S)) && !deleteFail.threw, "1-p 지우기 실패: 주 계정에는 적고 보조 줄만 남는다");
  eq(deleteFail.events.map((e) => e.detail), ["settings carry pending (supporter_cleanup): supabase_write_result_unknown"], "1-p 운영 이벤트 하나(단계 supporter_cleanup)");
  const consentFail = await unitCarry({ [ck(S)]: CONSENT }, { fail: { write: [ck(P)] } });
  ok(!consentFail.threw && !consentFail.table.has(ck(P)) && consentFail.outcome.consent === false, "1-q 안내 기록 쓰기 실패도 던지지 않는다");
  eq(consentFail.events.map((e) => e.detail), ["settings carry pending (consent): supabase_write_result_unknown"], "1-q 운영 이벤트 하나(단계 consent)");

  const noRoom = await unitCarry({ [sk(S)]: flag("2026-06-01") }, { hasRoom: () => false });
  ok(noRoom.calls.length === 0 && noRoom.outcome.deferred === true && noRoom.table.has(sk(S)), "1-r 남은 호출이 없으면 읽지도 않는다");
  eq(noRoom.events.map((e) => [e.kind, e.detail]), [["merge_settings_carry_deferred", "settings carry pending: no database budget (read)"]], "1-r 운영 이벤트 merge_settings_carry_deferred(읽기)");
  const readOnlyRoom = await unitCarry({ [sk(S)]: flag("2026-06-01"), [ck(S)]: CONSENT }, { hasRoom: (calls) => calls <= 1 });
  ok(readOnlyRoom.calls.length === 1 && readOnlyRoom.table.has(sk(S)) && !readOnlyRoom.table.has(sk(P)) && !readOnlyRoom.table.has(ck(P)), "1-s 쓰기 몫이 모자라면 아무것도 쓰지 않는다(반쯤 옮기지 않는다)");
  eq(readOnlyRoom.events.map((e) => [e.kind, e.detail]), [["merge_settings_carry_deferred", "settings carry pending: no database budget (3 write(s))"]], "1-s 운영 이벤트 merge_settings_carry_deferred(쓰기 3)");
  eq(readOnlyRoom.outcome.supporter, "deferred", "1-s 결과 supporter deferred");

  const same = await unitCarry({ [sk(P)]: flag("2026-06-01") }, { primary: P, secondary: P });
  const empty = await unitCarry({ [sk(S)]: flag("2026-06-01") }, { primary: "", secondary: S });
  ok(same.calls.length === 0 && empty.calls.length === 0 && same.events.length === 0 && empty.events.length === 0, "1-t 같은 계정·빈 id 는 아무것도 하지 않는다");

  const details = [readFail, writeFail, deleteFail, consentFail, noRoom, readOnlyRoom].flatMap((run) => run.events.map((e) => e.detail)).join("\n");
  ok(!/unit-primary|unit-secondary|supporter:|consent:|와이파이|QA 송금|kakao/.test(details), "1-u 운영 이벤트에 계정 id·키·값(메모·명단 이름·안내 기록)이 없다");
});

// ── 2. 관리자 계정 통합(performIdentityMerge)으로 ───────────────────────────
// 합치기 RPC(schema_v22_7_0_auth_atomicity.sql)의 효과만 흉내 낸다(V22.9.117 검사와 같은 모양). 설정 표의 사용자 줄은 옮기지 않는다 — 운영 RPC 와 같다.
function applyStoredMergeSql(fx, { p_primary_user_id: primary, p_secondary_user_id: secondary }) {
  const ranks = { owner: 60, admin: 50, member: 40, viewer: 30, pending: 20, blocked: 10 };
  for (const old of fx.db.household_members.filter((item) => item.user_id === secondary)) {
    const existing = fx.db.household_members.find((item) => item.user_id === primary && item.household_id === old.household_id);
    if (existing) { if (ranks[old.role] > ranks[existing.role]) existing.role = old.role; } else fx.db.household_members.push({ ...old, user_id: primary });
  }
  let moved = 0;
  for (const item of fx.db.transactions) if (item.user_id === secondary) { item.user_id = primary; moved += 1; }
  for (const item of fx.db.accountbook_recurring || []) if (item.user_id === secondary) item.user_id = primary;
  fx.db.accountbook_user_identities = (fx.db.accountbook_user_identities || []).filter((item) => !(item.user_id === secondary && fx.db.accountbook_user_identities.some((other) => other.user_id === primary && other.provider === item.provider)));
  for (const item of fx.db.accountbook_user_identities) if (item.user_id === secondary) item.user_id = primary;
  fx.db.household_members = fx.db.household_members.filter((item) => item.user_id !== secondary);
  fx.db.accountbook_user_security = (fx.db.accountbook_user_security || []).filter((item) => item.user_id !== secondary);
  putSetting(fx, `identity_merge_redirect:${secondary}`, JSON.stringify({ primary_user_id: primary, secondary_user_id: secondary, merged_at: new Date().toISOString() }));
  const old = fx.db.users.find((item) => item.id === secondary);
  old.kakao_user_key = `merged:${secondary}:synthetic`;
  old.nickname = `${old.nickname || "이전 계정"} (통합됨)`;
  return moved;
}
async function mergeFixture(task) {
  return withClock(TODAY, () => fixture(async (fx) => {
    fx.env.ADMIN_API_TOKEN = "qa-admin-token-v229121";
    const rpcs = [];
    const restore = intercept(async ({ url, init }) => {
      if (url.pathname !== "/rest/v1/rpc/accountbook_merge_users_v227") return null;
      const body = JSON.parse(String(init.body || "{}"));
      rpcs.push(body);
      return json({ merged: true, transactions: applyStoredMergeSql(fx, body) });
    });
    try { return await task(fx, rpcs); } finally { restore(); }
  }));
}
const MERGE_DONE = "계정 통합이 완료됐습니다";
async function adminMerge(fx) {
  const mark = opsMark();
  const { result, log } = await withDb(async () => {
    const response = await app.fetch(new Request(`${BASE}/admin/identity/merge`, {
      method: "POST",
      headers: { authorization: `Bearer ${fx.env.ADMIN_API_TOKEN}`, "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin" },
      body: new URLSearchParams({ household_id: "house-home", primary_user_id: "user-bin", secondary_user_id: "user-wifi", confirm_text: "통합" }).toString(),
    }), fx.env, ctx);
    return { status: response.status, location: decodeURIComponent(response.headers.get("location") || "") };
  });
  const carry = log.filter((r) => /"?(supporter|consent):user-(bin|wifi)/.test(r.decoded) || /"key":"(supporter|consent):/.test(r.body));
  const events = eventsSince(mark).filter((entry) => /^merge_settings_carry_/.test(entry.kind));
  return { ...result, log, carry, events };
}
const carryShape = (run) => run.carry.map((r) => `${r.method} ${r.method === "POST" ? JSON.parse(r.body || "{}").key : r.method === "DELETE" ? r.decoded.replace(/^.*key=eq\./, "") : "in"}`);

await section("2 계정 통합", async () => {
  const totals = {};
  await mergeFixture(async (fx, rpcs) => {
    putSetting(fx, "supporter:user-wifi", oldFlag("2026-06-01", null, "QA 송금", "와이파이"));
    putSetting(fx, "consent:user-wifi", CONSENT);
    const run = await adminMerge(fx);
    ok(run.status === 303 && run.location.includes(MERGE_DONE), "2-a 통합은 성공 안내로 끝난다");
    ok(rpcs.length === 1 && fx.db.transactions.filter((t) => t.user_id === "user-wifi").length === 0, "2-a 합치기 RPC 한 번, 보조 계정 기록이 주 계정으로 옮겨졌다");
    eq(JSON.parse(settingValue(fx, "supporter:user-bin") || "null"), flagValue("2026-06-01", null, "QA 송금"), "2-b 보조 계정(user-wifi)의 후원 기록이 주 계정(user-bin)으로 옮겨졌다(옛 명단 이름 없이)");
    eq(settingValue(fx, "supporter:user-wifi"), undefined, "2-b 보조 계정 줄은 지워졌다(관리자 목록에 두 번 나오지 않는다)");
    ok(settingValue(fx, "consent:user-bin") === CONSENT && settingValue(fx, "consent:user-wifi") === CONSENT, "2-c 안내 확인 기록을 주 계정에 복사하고 보조 줄은 남긴다");
    eq(carryShape(run).slice().sort(), ["DELETE supporter:user-wifi", "GET in", "POST consent:user-bin", "POST supporter:user-bin"], "2-d 옮기기 호출 4회: 읽기 1 · 후원자 쓰기 1 · 안내 기록 쓰기 1 · 보조 줄 지우기 1");
    const carryRead = run.carry.find((r) => r.method === "GET");
    ok(carryRead && ["supporter:user-bin", "supporter:user-wifi", "consent:user-bin", "consent:user-wifi"].every((key) => carryRead.decoded.includes(`"${key}"`)), "2-d 읽기는 네 키를 key=in.(…) 한 번으로");
    ok(run.carry.filter((r) => r.method === "POST").every((r) => r.path === "/rest/v1/accountbook_settings?on_conflict=key" && /resolution=merge-duplicates/.test(r.prefer)), "2-d 쓰기는 설정 upsert");
    eq(run.events.length, 0, "2-e 실패·미룸 운영 이벤트 없음");
    totals.all = run.log.length;
    const carryAt = run.log.indexOf(carryRead);
    const rpcAt = run.log.findIndex((r) => r.path.startsWith("/rest/v1/rpc/accountbook_merge_users_v227"));
    const lastLinksAt = run.log.map((r, i) => (r.decoded.includes("user_identity_links") ? i : -1)).filter((i) => i >= 0).at(-1) ?? -1;
    const lastOtherAt = run.log.map((r, i) => (run.carry.includes(r) ? -1 : i)).filter((i) => i >= 0).at(-1) ?? -1;
    ok(rpcAt >= 0 && lastLinksAt > rpcAt && carryAt > lastLinksAt && carryAt > lastOtherAt, `2-f 옮기기는 맨 끝(합치기 RPC·링크 표 정리·다른 뒤처리 다음): 옮기기 읽기 ${carryAt} · 링크 표 ${lastLinksAt} · 다른 마지막 ${lastOtherAt}`);

    // V22.9.173: 옮긴 기록은 운영자만 본다 — 주 계정의 화면에는 아무 표시도 생기지 않는다.
    const menu = await get(fx, MENU, fx.cookie);
    ok(menu.status === 200 && !accented(menu.html) && menu.sp.length === 0, "2-g 통합 뒤에도 주 계정의 전체 메뉴에 후원자 표시·포인트 색 쿠키가 없다");
  });

  await mergeFixture(async (fx) => {
    putSetting(fx, "supporter:user-bin", oldFlag("2026-05-01", "2026-08-31", "카카오페이", null));
    putSetting(fx, "supporter:user-wifi", oldFlag("2026-03-01", "2026-12-31", "계좌 송금", "와이파이"));
    putSetting(fx, "consent:user-bin", CONSENT_PRIMARY);
    putSetting(fx, "consent:user-wifi", CONSENT);
    const run = await adminMerge(fx);
    ok(run.location.includes(MERGE_DONE), "2-h 둘 다 후원자여도 통합은 성공");
    eq(JSON.parse(settingValue(fx, "supporter:user-bin") || "null"), flagValue("2026-03-01", "2026-12-31", "카카오페이 / 계좌 송금"), "2-h 두 기록을 합친다(이른 시작·늦은 끝·메모 둘, 옛 명단 이름 없이)");
    eq(settingValue(fx, "supporter:user-wifi"), undefined, "2-h 보조 줄을 지운다");
    eq(settingValue(fx, "consent:user-bin"), CONSENT_PRIMARY, "2-h 주 계정 안내 기록은 그대로");
    eq(carryShape(run).slice().sort(), ["DELETE supporter:user-wifi", "GET in", "POST supporter:user-bin"], "2-h 호출 3회(안내 기록 쓰기 없음)");
  });

  await mergeFixture(async (fx) => {
    const run = await adminMerge(fx);
    ok(run.location.includes(MERGE_DONE), "2-i 둘 다 없으면 통합만");
    eq(carryShape(run), ["GET in"], "2-i 옮기기 몫은 읽기 한 번뿐");
    ok(settingValue(fx, "supporter:user-bin") === undefined && settingValue(fx, "consent:user-bin") === undefined, "2-i 아무 줄도 만들지 않는다");
    totals.none = run.log.length;
  });
  eq(totals.all - totals.none, 3, `2-j 통합 요청의 DB 호출은 옮긴 쓰기만큼(3회)만 늘어난다(없음 ${totals.none}회 · 다 옮김 ${totals.all}회)`);
  ok(totals.all <= 50, `2-j 다 옮겨도 한 요청 한도(50) 안(${totals.all}회)`);

  await mergeFixture(async (fx) => {
    const bad = "{\"since\":\"2026-07-10\",\"until\":\"2026-07-01\"}";
    putSetting(fx, "supporter:user-bin", flag("2026-05-01", null, "주"));
    putSetting(fx, "supporter:user-wifi", bad);
    const run = await adminMerge(fx);
    ok(run.location.includes(MERGE_DONE), "2-k 보조 계정 값 오류여도 통합은 성공");
    ok(settingValue(fx, "supporter:user-wifi") === bad && JSON.parse(settingValue(fx, "supporter:user-bin")).note === "주", "2-k 값 오류인 보조 표시는 그대로 두고 주 계정 표시도 그대로");
    eq(carryShape(run), ["GET in"], "2-k 쓰기·지우기 없음");
  });

  await mergeFixture(async (fx) => {
    putSetting(fx, "supporter:user-wifi", flag("2026-06-01", null, "QA 송금", "와이파이"));
    putSetting(fx, "consent:user-wifi", CONSENT);
    const restore = intercept(({ url, method }) => (method === "GET" && decodeURIComponent(url.search).includes("\"consent:user-wifi\"") ? json({ code: "QA", message: "settings read failed" }, 503) : null));
    let run;
    try { run = await adminMerge(fx); } finally { restore(); }
    ok(run.status === 303 && run.location.includes(MERGE_DONE), "2-l 설정 읽기가 실패해도 통합은 성공 안내 그대로");
    ok(fx.db.transactions.filter((t) => t.user_id === "user-wifi").length === 0, "2-l 통합 자체(기록 옮기기)는 끝났다");
    ok(settingValue(fx, "supporter:user-wifi") !== undefined && settingValue(fx, "supporter:user-bin") === undefined && settingValue(fx, "consent:user-bin") === undefined, "2-l 아무것도 쓰지 않았다");
    eq(run.events.map((e) => [e.kind, e.severity, e.path, e.detail]), [["merge_settings_carry_failed", "warn", "/admin/identity/merge", "settings carry pending (read): http_503"]], "2-l 운영 이벤트 하나(merge_settings_carry_failed)");
  });

  await mergeFixture(async (fx) => {
    putSetting(fx, "supporter:user-wifi", flag("2026-06-01", null, "QA 송금", "와이파이"));
    putSetting(fx, "consent:user-wifi", CONSENT);
    const restore = intercept(({ url, method, init }) => (method === "POST" && url.pathname === "/rest/v1/accountbook_settings" && String(init?.body || "").includes("\"key\":\"supporter:user-bin\"") ? json({ code: "QA", message: "settings write failed" }, 503) : null));
    let run;
    try { run = await adminMerge(fx); } finally { restore(); }
    ok(run.location.includes(MERGE_DONE), "2-m 후원자 쓰기가 실패해도 통합은 성공");
    ok(settingValue(fx, "supporter:user-wifi") !== undefined && settingValue(fx, "supporter:user-bin") === undefined, "2-m 보조 줄은 지우지 않는다(표시를 잃지 않는다)");
    eq(settingValue(fx, "consent:user-bin"), CONSENT, "2-m 안내 기록 복사는 한다");
    eq(run.events.map((e) => e.detail), ["settings carry pending (supporter): supabase_write_result_unknown"], "2-m 운영 이벤트 하나(단계 supporter)");
  });

  await mergeFixture(async (fx) => {
    putSetting(fx, "supporter:user-wifi", flag("2026-06-01"));
    const restore = intercept(({ url, method }) => (method === "DELETE" && decodeURIComponent(url.search).includes("key=eq.supporter:user-wifi") ? json({ code: "QA", message: "settings delete failed" }, 503) : null));
    let run;
    try { run = await adminMerge(fx); } finally { restore(); }
    ok(run.location.includes(MERGE_DONE) && settingValue(fx, "supporter:user-bin") !== undefined && settingValue(fx, "supporter:user-wifi") !== undefined, "2-n 보조 줄 지우기가 실패해도 통합 성공 · 주 계정에는 적었다");
    eq(run.events.map((e) => e.detail), ["settings carry pending (supporter_cleanup): supabase_write_result_unknown"], "2-n 운영 이벤트 하나(단계 supporter_cleanup)");
  });

  await mergeFixture(async (fx) => {
    putSetting(fx, "supporter:user-wifi", flag("2026-06-01"));
    const restore = intercept(({ url, method }) => (method === "GET" && decodeURIComponent(url.search).includes("\"supporter:user-wifi\"") ? Promise.reject(new TypeError("fetch failed")) : null));
    let run;
    try { run = await adminMerge(fx); } finally { restore(); }
    ok(run.location.includes(MERGE_DONE), "2-o 설정 읽기 전송 오류(던짐)도 통합 결과를 바꾸지 않는다");
    eq(run.events.length, 1, "2-o 운영 이벤트 하나");
    ok(/^settings carry pending \(read\): /.test(run.events[0]?.detail || ""), "2-o 단계 read");
  });
});

// ── 2c. 옮기기는 맨 끝 — 기존 뒤처리는 옮길 줄과 무관(독립 검토 V22.9.121 1차·2차 P2) ─────────────────────
// 옮기기(읽기 1 + 쓰기 3)는 performIdentityMerge 의 맨 끝에서 남은 호출로만 한다. 그래서 세션·링크 표·방 연결·가계부별 표시 별명 정리는
// 옮길 줄이 있든 없든 같은 호출·같은 운영 이벤트로 돈다(V22.9.120 과 같은 예산). 첫 초안(옮기기를 링크 표 앞에서)은 빠듯한 예산에서 링크 표
// 정리를 밀었고, 1차 반영(링크 표 몫 4회만 남김)은 방 연결·별명 정리 몫을 먼저 썼다. performIdentityMerge 를 모듈에서 바로 부르고 요청 예산
// (__AB_DB_BUDGET)을 여러 값으로 두어, 옮길 줄이 있을 때와 없을 때의 옮기기 밖 호출 순서와 정리 이벤트(identity_…)를 견준다. 보조 계정이
// 방 연결 주인이고(방 연결 정리) 가계부 표시 별명도 있는(별명 정리) 장면이다.
await section("2c 옮기기는 맨 끝", async () => {
  const { performIdentityMerge } = await import("../src/modules/admin/identity-merge.js");
  const { kakaoGroupLinkItemSettingsKey } = await import("../src/modules/kakao/group-links-first-record.js");
  const ROOM = "qa-room-v229121-carry";
  const roomKey = kakaoGroupLinkItemSettingsKey(ROOM);
  const seed = (fx, rows) => {
    putSetting(fx, roomKey, JSON.stringify({ group_key: ROOM, household_id: "house-home", household_name: "우리집", invite_code: "", linked_by: "user-wifi", linked_at: "2026-07-01T00:00:00.000Z" }));
    if (!rows) return;
    putSetting(fx, "supporter:user-wifi", flag("2026-06-01", null, "QA 송금", "와이파이"));
    putSetting(fx, "consent:user-wifi", CONSENT);
  };
  const isCarry = (row) => /(supporter|consent):user-(bin|wifi)/.test(row.decoded) || /"key":"(supporter|consent):/.test(row.body);
  // 잠금 토큰·시각은 실행마다 다르다 — 호출 모양(방법·경로·쓰는 키)만 견준다.
  const shape = (row) => {
    let key = "";
    try { key = String(JSON.parse(row.body || "{}")?.key || ""); } catch (_) { key = ""; }
    return `${row.method} ${row.decoded.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<uuid>").replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, "<t>")}${key ? ` ${key}` : ""}`;
  };
  const runMerge = (limit, rows) => mergeFixture(async (fx) => {
    seed(fx, rows);
    const env = { ...fx.env, __AB_DB_BUDGET: { used: 0, limit } };
    const log = [];
    const mark = opsMark();
    const restore = intercept(({ url, method, init }) => {
      if (url.hostname.endsWith("supabase.co")) {
        log.push({ method, decoded: decodeURIComponent(`${url.pathname}${url.search}`), body: typeof init?.body === "string" ? init.body : "", used: env.__AB_DB_BUDGET.used });
      }
      return null;
    });
    let threw = null;
    try {
      await performIdentityMerge(env, { primaryId: "user-bin", secondaryId: "user-wifi", householdId: "house-home", path: "/admin/identity/merge" });
    } catch (err) { threw = err; } finally { restore(); }
    const events = eventsSince(mark);
    const links = JSON.parse(settingValue(fx, "user_identity_links") || "{}");
    const aliases = JSON.parse(settingValue(fx, "member_aliases:house-home") || "{}");
    const carryRows = log.filter(isCarry);
    return {
      threw, used: env.__AB_DB_BUDGET.used,
      kinds: events.map((entry) => entry.kind),
      cleanupKinds: events.map((entry) => entry.kind).filter((kind) => /^identity_/.test(kind)),
      carryEvents: events.filter((entry) => /^merge_settings_carry_/.test(entry.kind)),
      others: log.filter((row) => !isCarry(row)).map(shape),
      carry: carryRows,
      firstCarryAt: log.findIndex(isCarry),
      lastOtherAt: log.map((row, i) => (isCarry(row) ? -1 : i)).filter((i) => i >= 0).at(-1) ?? -1,
      supporterBin: settingValue(fx, "supporter:user-bin"), supporterWifi: settingValue(fx, "supporter:user-wifi"),
      linksFixed: Object.values(links).some((value) => value?.user_id === "user-bin" && value?.provider === "identity_merge"),
      roomOwner: JSON.parse(settingValue(fx, roomKey) || "{}").linked_by,
      aliasMoved: aliases["user-bin"] !== undefined && !Object.prototype.hasOwnProperty.call(aliases, "user-wifi"),
    };
  });

  const wide = await runMerge(900, true);
  const wideAbsent = await runMerge(900, false);
  if (process.env.V121_DEBUG_2C) console.log(JSON.stringify({ used: wide.used, usedAbsent: wideAbsent.used, kinds: wide.kinds, others: wide.others, carry: wide.carry.map((row) => `${row.method} ${row.used}`) }, null, 1));
  ok(!wide.threw && !wide.cleanupKinds.length && !wide.carryEvents.length && wide.supporterBin !== undefined && wide.supporterWifi === undefined
    && wide.linksFixed && wide.roomOwner === "user-bin" && wide.aliasMoved,
    `2c-a 넉넉한 예산: 옮기기와 기존 뒤처리(링크 표·방 연결·별명)가 모두 된다: ${wide.threw?.message || "ok"} · ${show(wide.kinds)} · 방 ${wide.roomOwner} · 별명 ${wide.aliasMoved}`);
  ok(wide.carry.length === 4 && wide.firstCarryAt > wide.lastOtherAt,
    `2c-a 옮기기 호출 4회는 다른 뒤처리 호출이 다 끝난 뒤(맨 끝): 옮기기 ${wide.carry.length}회, 첫 호출 ${wide.firstCarryAt} · 다른 마지막 호출 ${wide.lastOtherAt}`);
  eq(wide.others, wideAbsent.others, "2c-a 넉넉한 예산: 옮길 줄이 있든 없든 옮기기 밖 호출은 같다");

  // 옮기기 읽기 직전 사용량(= 다른 호출을 다 쓴 수) + 3: 읽기는 하고 쓰기 3회는 미룬다. 기존 뒤처리는 다 됐다.
  const before = wide.carry[0].used - 1;
  const tight = await runMerge(before + 3, true);
  ok(!tight.threw && tight.carry.length === 1 && tight.carry[0].method === "GET" && !tight.cleanupKinds.length && tight.linksFixed && tight.roomOwner === "user-bin" && tight.aliasMoved,
    `2c-b 남은 호출 3(옮기기 직전 ${before} + 3): 기존 뒤처리는 다 되고 옮기기는 읽기만 했다: ${tight.threw?.message || "ok"} · ${show(tight.kinds)} · 옮기기 ${tight.carry.length}회`);
  ok(tight.carryEvents.length === 1 && tight.carryEvents[0].kind === "merge_settings_carry_deferred" && /no database budget \(3 write\(s\)\)/.test(tight.carryEvents[0].detail || ""),
    `2c-b 쓰기 3회가 모자라 옮기기를 미룬다(운영 이벤트 하나): ${show(tight.carryEvents.map((entry) => `${entry.kind} ${entry.detail}`))}`);
  ok(tight.supporterBin === undefined && JSON.parse(tight.supporterWifi || "null")?.since === "2026-06-01",
    "2c-c 미룬 옮기기는 아무것도 쓰지 않는다(보조 줄이 그대로 남아 관리자가 주 계정에 다시 켤 수 있다)");

  // 예산을 줄여 가며(넉넉한 예산에서 옮길 줄 없이 쓴 호출 수 N 의 N-14 … N+4): 옮길 줄이 있든 없든 옮기기 밖 호출과 정리 이벤트가 같다.
  const N = wideAbsent.used;
  const diffs = [];
  let carryDeferred = 0;
  let carryDone = 0;
  let cleanupDeferred = 0;
  let wroteWhileDeferred = 0;
  for (let limit = N - 14; limit <= N + 4; limit += 1) {
    const present = await runMerge(limit, true);
    const absent = await runMerge(limit, false);
    if (!isDeepStrictEqual(present.others, absent.others) || !isDeepStrictEqual(present.cleanupKinds, absent.cleanupKinds) || Boolean(present.threw) !== Boolean(absent.threw)) {
      diffs.push(`${limit}: ${show(present.cleanupKinds)} vs ${show(absent.cleanupKinds)} · 호출 ${present.others.length} vs ${absent.others.length}`);
    }
    if (absent.cleanupKinds.length) cleanupDeferred += 1;
    if (present.carryEvents.some((entry) => entry.kind === "merge_settings_carry_deferred")) {
      carryDeferred += 1;
      if (present.supporterBin !== undefined || present.supporterWifi === undefined) wroteWhileDeferred += 1;
    }
    if (present.supporterBin !== undefined && present.supporterWifi === undefined && !present.carryEvents.length) carryDone += 1;
  }
  eq(diffs, [], `2c-d 예산 ${N - 14}…${N + 4}: 옮길 줄이 있든 없든 옮기기 밖 호출 순서·정리 이벤트(identity_…)가 같다`);
  ok(cleanupDeferred > 0 && carryDeferred > 0 && carryDone > 0, `2c-d 그 범위에 기존 정리가 밀리는 예산·옮기기만 미루는 예산·다 되는 예산이 모두 있다(정리 밀림 ${cleanupDeferred} · 옮기기 미룸 ${carryDeferred} · 다 됨 ${carryDone})`);
  eq(wroteWhileDeferred, 0, "2c-e 옮기기를 미룬 예산에서는 설정 줄을 하나도 쓰지 않는다(반쯤 옮긴 상태 없음)");
});

// ── 3. 없앤 포인트 색 쿠키(ab_sp) ─────────────────────────────────────────────
await withClock(TODAY, () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = ADMIN_PASSWORD;
  fx.env.ADMIN_SESSION_SECRET = "qa-v229121-carry-session";
  const login = await post(fx, "/login", { password: ADMIN_PASSWORD, return_to: "/admin/supporters" }, { cookie: "" });
  const admin = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  ok(admin.length > "ab_admin=".length, "0 관리자 로그인 쿠키를 받는다(검사 준비)");
  const user = fx.cookie;
  const withSp = `${user}; ab_sp=1`;
  // 요청마다 새로 만드는 번호(빠른 기록의 요청 번호)만 가린다.
  const masked = (html) => String(html).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<id>");
  const same = (a, b) => a.status === b.status && a.location === b.location && masked(a.html) === masked(b.html) && !accented(a.html) && sameHeaders(a, b) && a.sp.length === 0;

  await section("3 옛 쿠키", async () => {
    // 확인 기록이 켜져 있는 사람이 옛 쿠키까지 보내는 자리(가장 나쁜 경우)로 본다.
    putSetting(fx, "supporter:user-bin", flag("2026-07-01"));
    for (const path of [...SELF_PAGES.map(([, value]) => value), ...SHELL_PAGES]) {
      const old = await get(fx, path, withSp);
      const plain = await get(fx, path, user);
      ok(plain.status === 200 && /<body\b[^>]*class="[^"]*\babV22812Shell\b/.test(plain.html) && (path === "/my/setup" ? /<title>말해가계부 · 가계부 기본 설정/ : /우리집 생활비/).test(plain.html), `3-a (준비) ${path}: 그 가계부의 셸 화면이 열린다(${plain.status} ${plain.location || ""})`);
      ok(same(old, plain), `3-a ${path}: 옛 쿠키(ab_sp=1)를 보내도 응답이 같고 쿠키를 주거나 지우지 않는다`);
    }
    {
      // V22.9.151: ‘전체 요약’(/my/settings)은 같은 질의의 예산 화면으로 303 넘긴다.
      const [path, landing] = SETTINGS_REDIRECT;
      const old = await get(fx, path, withSp);
      const plain = await get(fx, path, user);
      eq([plain.status, plain.location], [303, landing], `3-a ${path}: 같은 질의의 예산 화면으로 넘긴다`);
      ok(same(old, plain), `3-a ${path}: 옛 쿠키를 보내도 넘김 응답이 같다`);
    }
    // 공개 화면: 사이트맵 전부 + 첫 화면·후원·방침·약관·둘러보기.
    const sitemap = await get(fx, "/sitemap.xml", "");
    const publicPaths = [...new Set([...[...sitemap.html.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname), "/", "/support", "/privacy", "/terms", "/demo", "/faq", "/articles"])];
    // V22.9.142: 생활비 글 9편을 합쳐 사이트맵이 51곳이다.
    ok(publicPaths.length >= 51, `3-b (준비) 공개 화면 ${publicPaths.length}곳(사이트맵 + 기본)`);
    const publicMiss = [];
    for (const path of publicPaths) if (!same(await get(fx, path, withSp), await get(fx, path, user))) publicMiss.push(path);
    eq(publicMiss, [], "3-b 공개 화면은 옛 쿠키를 보내도 응답이 같다");
    const adminMiss = [];
    for (const path of ["/admin-view", "/identity-audit?household_id=house-home", "/admin/supporters", "/ops-dashboard", "/?legacy=1", "/admin-view?return_to=%2Fadmin%2Fsupporters"]) {
      if (!same(await get(fx, path, `${admin}; ${user}; ab_sp=1`), await get(fx, path, `${admin}; ${user}`))) adminMiss.push(path);
    }
    eq(adminMiss, [], "3-c 관리자·운영 화면은 옛 쿠키를 보내도 응답이 같다");
    ok(same(await get(fx, "/my", "ab_user=forged-session; ab_sp=1"), await get(fx, "/my", "ab_user=forged-session")), "3-d 로그인 화면은 그대로");
    ok(same(await get(fx, "/my?mode=signup", "ab_sp=1"), await get(fx, "/my?mode=signup", "")), "3-d 가입 화면도 그대로");
    for (const path of ["/u/api/tx/search?q=%EC%A3%BC%EC%9C%A0&household_id=house-home&month=2026-07", "/robots.txt", "/sitemap.xml", ACCOUNTBOOK_SHELL_CSS_ASSET_PATH, "/no-such-page-v229121"]) {
      const a = await get(fx, path, withSp);
      ok(same(a, await get(fx, path, user)), `3-e ${path}(${a.status}): HTML 이 아니거나 200 이 아닌 응답은 그대로`);
    }
    ok(same(await get(fx, SHELL_PAGES[0], withSp, { method: "HEAD" }), await get(fx, SHELL_PAGES[0], user, { method: "HEAD" })), "3-e HEAD 는 그대로");
    const postA = await post(fx, "/support/visit", {}, { cookie: withSp });
    const postB = await post(fx, "/support/visit", {}, { cookie: user });
    ok(postA.status === postB.status && postA.text === postB.text && postA.setCookie === postB.setCookie && !/ab_sp=/.test(postA.setCookie), `3-e POST 응답(${postA.status})은 그대로`);

    const myLogout = await post(fx, "/my/logout", {}, { cookie: withSp });
    ok(myLogout.status === 303 && count(myLogout.setCookie, "ab_user=;") === 1 && !/ab_sp=/.test(myLogout.setCookie), "3-f /my/logout 은 세션만 지운다(없앤 쿠키는 하루 안에 저절로 없어진다)");
    const adminLogout = await post(fx, "/logout", {}, { cookie: `${admin}; ab_sp=1` });
    ok(adminLogout.status === 303 && adminLogout.location === "/" && adminLogout.setCookie.includes("ab_admin=; Path=/; Max-Age=0") && !/ab_sp=/.test(adminLogout.setCookie), "3-f /logout(관리자)은 ab_admin 만 지운다");
    const signup = await app.fetch(new Request(`${BASE}/my/local-signup`, {
      method: "POST",
      headers: { cookie: "ab_sp=1", "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" },
      body: new URLSearchParams({ login_name: "qa-carry-sp", display_name: "QA", access_code: "qa-carry-pass-1234", access_code_confirm: "qa-carry-pass-1234", consent: "1" }).toString(),
    }), fx.env, ctx);
    const lines = signup.headers.getSetCookie();
    ok(signup.status === 303 && lines.some((line) => /^ab_user=[^;]/.test(line)) && !lines.some((line) => /^ab_sp=/.test(line)), "3-g 새 로그인 세션을 주는 응답도 없앤 쿠키를 건드리지 않는다");
    fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => !String(row.key).startsWith("supporter:"));
  });
}));

// ── 4. 소스 ────────────────────────────────────────────────────────────────
await section("4 소스", async () => {
  const modules = read("../src/modules/MANIFEST.txt").split("\n").map((line) => line.trim()).filter((line) => line.endsWith(".js"));
  ok(modules.includes("my/merge-carry.js") && !modules.includes("my/supporter-accent.js") && modules.indexOf("my/supporters.js") < modules.indexOf("my/merge-carry.js"), "6-a 옮기기 모듈은 my/supporters.js 뒤에 있고, 포인트 색 모듈은 없다(V22.9.173)");
  const merge = read("../src/modules/admin/identity-merge.js");
  eq(count(merge, "carryUserSettingsAfterMergeV229121(env, primaryId, secondaryId"), 1, "6-b performIdentityMerge 가 옮기기를 한 번 부른다");
  const callAt = merge.indexOf("await carryUserSettingsAfterMergeV229121(");
  ok(callAt > merge.indexOf("await options.afterMerge(") && callAt > merge.indexOf("withGlobalIdentitySettingsRmw(env") && callAt > merge.indexOf("reassignKakaoGroupLinkOwner(env") && callAt > merge.lastIndexOf("identity_alias_cleanup_failed") && callAt > merge.indexOf("rpc/accountbook_merge_users_v227"), "6-b 자리: 합치기 RPC·세션·링크 표·방 연결·별명 정리 다음(맨 끝)");
  ok(merge.includes("  await carryUserSettingsAfterMergeV229121(env, primaryId, secondaryId, { path, hasRoom: dbRoom });\n  return { summary, primaryId, secondaryId };\n}"), "6-b 남은 호출(dbRoom)만 넘기고 바로 뒤가 함수 끝이다 — 옮기기 뒤에 DB 를 부르는 정리가 없다(독립 검토 1차·2차 P2)");
  ok(!/dbRoom\(calls \+ \d\)/.test(merge), "6-b 다른 정리 몫을 따로 남기는 셈(dbRoom(calls + n))이 없다 — 옮기기가 맨 끝이라 필요 없다");
  const carry = read("../src/modules/my/merge-carry.js");
  ok(carry.includes("saveSettingValue(env, keys.supporterPrimary") && carry.includes("saveSettingValue(env, keys.consentPrimary") && carry.includes("merge_settings_carry_failed"), "6-c 쓰기는 설정 upsert 도우미 · 실패 이벤트 이름");
});

if (failures.length) for (const line of failures) console.error(`실패: ${line}`);
if (failures.length) { console.error(`V22.9.121 후원 확인 기록 옮기기 검사 실패 checks ${checks} failed ${failures.length}`); process.exit(1); }
console.log(`V22.9.121 후원 확인 기록 옮기기 검사 통과 (${checks} checks)`);
