// V22.9.154 관리 화면(문의 처리) 검사.
//
// ── 무엇을 보나 ──
//  사용자 2026-12-03 “관리자 로그인하고 들어가면 화면이 엉망이야 좌측 탭 메뉴부터 필터 검색 아이디조회 등등 … 삭제나 가계부 권한 위임 등 문의사항이
//  너무 많이와 찾기도 힘들고 … 가계부 목록도 이름이 다 똑같아서 힘들어”. 예전 관리자 가계부 목록(fetchAdminHouseholds)은 모든 가계부를 오래된 순으로
//  한도 없이 읽어 운영 API 가 1,000줄에서 잘랐다 — 1,000곳 뒤에 만든 가계부(가장 최근 가계부)는 어느 관리자 화면에서도 고를 수 없었다.
//  가계부 2,000곳 픽스처(PostgREST 흉내의 줄 상한 1,000 = 운영 API 와 같은 값)로 본다. Codex 처음 검토(V22.9.154) 지적의 장면을 함께 둔다.
//   1 권한   새 주소는 관리자 세션만 · 관리 POST 는 같은 출처라는 적극적 증거(Origin 이 같은 출처, 또는 Origin 없음·null 에 Sec-Fetch-Site: same-origin)만 —
//            사이트 공통 확인이 들이는 Bearer·same-site·none·머리 없음도 막는다 · 막힌 POST 전후의 가계부·이름·역할·처리 기록 줄이 바이트 같다 ·
//            기록 줄 지우기는 처리 기록 줄만 남은 없는 가계부로 본다(처리기 거절과 섞지 않게) · 관리자 쿠키를 실은 옛 변경 경로(/admin/·/backup/)와
//            /admin/ 밖의 같이 쓰는 처리기도 같은 증거(사용자 세션만이면 예전 그대로, 관리자 API 토큰 그 자체도 그대로) · 출처 거절 사건은 고정된 경로 이름.
//   2 목록   최근 순 · 30곳씩 쪽 · 마지막 쪽까지 잘림 없음 · 줄마다 그 가계부 소유자의 회원 번호 · 없는 쪽은 줄을 읽지 않고 안내 · 이름 거르기의 ‘_’ 는 글자 ·
//            붙여 넣은 주소는 찾기로(채팅 키 없이) · DB 호출 수 상한 · 수를 세지 못하면 1,000쪽까지(그 쪽에는 ‘다음 쪽’ 없이 까닭을 적는다).
//   3 상세   id 로 바로 읽기(1,500번째·맨 처음·대문자 id) · 없는 id 404 · 참여자 1,200명인 방(정확한 수·앞 100명·1,000명 밖의 소유자·승인 대기가 보인다) ·
//            이어진 단톡방 수는 봇과 같은 함수로(새 연결 줄 먼저 — group_key 빠진 줄도, 옛 연결표는 새 줄이 없는 방만) · 소유자 20명·승인 대기 50명
//            정확히는 ‘넘었다’ 가 아니다 · DB 호출 수 상한.
//   4 찾기   붙여 넣은 주소(POST 로 받아 허용한 칸 이름의 uuid·회원 번호만 남긴 주소로 — 다른 칸·채팅 키 이름 뒤의 값은 옮기지 않는다) · 채팅 키가 주소·
//            화면·로그인 복귀 주소(경로마다 허용한 칸만 새로 만든다)에 남지 않는다 · id · 앞 8자리 · 회원 번호(겹치면 둘 다 보이고 넘어가지 않는다) ·
//            초대코드 · 이름 · 로그인 이름(가입과 같은 정규화 — 띄어쓰기·한글·회원 번호 꼴 · chatmonkey 같은 보통 낱말) · 2,000자 뒤는 읽지 않고 12만 자
//            글도 빨리 답한다 · 없을 때의 안내.
//   5 처리   소유자 바꾸기(1,000명 밖 소유자도 내림 · 내리기 실패면 되돌림 · 되돌리지도 못하면 ‘여러 명’ 을 보이고 상세에서 한 명으로 · 결과를 모르는
//            쓰기 — 응답만 잃음·다시 읽기 실패·늦게 반영·올리기 결과 모름·마지막 확인 실패 — 에도 소유자 0명이 없다 · 잠금 사이 소유자 집합이 바뀌면 다시) ·
//            회원 번호로 넣기(처음 입력도 POST → 표준 번호만 실은 확인 화면 → POST, 다른 사람 id·겹친 번호·기억 줄을 못 읽음·차단·넣는 사이 생긴 차단 줄·
//            잠금 사이 통합·사라진 계정 거절 · 소유자로 넣다 멈추면 넣기 전 상태로) · 이름 바꾸기 · 역할·내보내기 ·
//            영구 삭제(이름 확인 · 확인 뒤 바뀐 이름 · 이름 없는 가계부는 id 앞 8자리 · 호출 한도 · 대문자 id) · 처리 기록(그 가계부 잠금 안에서 · 실제 결과로 ·
//            못 쓰면 알림 · 최근 20줄 새것부터) · 지울 때 정리 못 한 기록 줄 지우기.
//   6 틀     관리 화면마다 관리 메뉴·찾기 칸(POST)이 한 번씩, 사용자 앱 메뉴·아래 탭·옛 판 이름이 없다 · 메뉴 주소는 모두 응답.
//   7 사용자 화면  사용자 범위 내비 출력이 바탕(dd349af4)과 바이트 같다(고정 시계 안에서 잰 sha256) · 사용자 화면에 관리 틀이 붙지 않는다.
//   8 가계부 고르기  fetchAdminHouseholds 는 맨 처음 + 최근 200곳 + 주소로 고른 가계부 · 관리자 /app·경로 점검은 없는 가계부 404, 못 읽으면 503(첫 가계부로 안 감).
//   9 정확한 수   백업센터·배포운영 점검·모든 가계부 백업의 가계부 수 · 복구 적용이 파일의 가계부(최근 목록 밖)를 골라 다시 그린다.
//  10 경로   끝의 / 는 끝에서 한 번만 훑는다(/ 가 길게 이어진 주소도 빨리 답한다).
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 실행: node validation/validate-v229154-admin-console.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { createHash } from "node:crypto";
import app from "../src/index.js";
import { BASE, ctx, failure, fixture, intercept, withClock } from "./lib-audit-v22934.mjs";
import { renderUnifiedNav } from "../src/modules/web/unified-nav.js";
import { fetchAdminHouseholds } from "../src/modules/data/households-members-rows.js";
import { memberCodesForUsersV229121 } from "../src/modules/my/member-code.js";
import { getLinkedKakaoGroupHousehold, kakaoGroupLinkItemSettingsKey } from "../src/modules/kakao/group-links-first-record.js";

let checks = 0;
const callCounts = {};
const failures = [];
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { ok(actual === expected, `${msg} (실제 ${JSON.stringify(actual)} · 기대 ${JSON.stringify(expected)})`); }
async function section(name, task) {
  try { await task(); } catch (error) { checks += 1; failures.push(`${name}: 예외 ${String(error?.stack || error).split("\n").slice(0, 3).join(" | ").slice(0, 500)}`); }
}
function resetIsolateState() {
  for (const name of ["__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_AUTH_WIDE_BLOCKED", "__AB_EFFECTIVE_USER_CACHE"]) globalThis[name]?.clear?.();
}
async function get(fx, path, cookie = "") {
  resetIsolateState();
  const response = await app.fetch(new Request(`${BASE}${path}`, { headers: { ...(cookie ? { cookie } : {}), accept: "text/html" } }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", type: response.headers.get("content-type") || "", text: await response.text() };
}
// POST. origin·site 가 null 이면 그 머리를 보내지 않는다(출처 증거가 없는 요청). 실제 화면의 폼 제출은 referrer-policy: no-referrer 라 Origin: null 이다.
async function send(fx, path, values, cookie = "", { origin = BASE, site = "same-origin", headers = {} } = {}) {
  resetIsolateState();
  const h = { "content-type": "application/x-www-form-urlencoded", accept: "text/html", ...(cookie ? { cookie } : {}), ...(origin === null ? {} : { origin }), ...(site === null ? {} : { "sec-fetch-site": site }), ...headers };
  const response = await app.fetch(new Request(`${BASE}${path}`, { method: "POST", headers: h, body: new URLSearchParams(values).toString() }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", text: await response.text() };
}
async function upload(fx, path, fields, cookie) {
  resetIsolateState();
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value && typeof value === "object" && "file" in value) form.set(key, new File([value.file], "plan.json", { type: "application/json" }));
    else form.set(key, String(value));
  }
  const response = await app.fetch(new Request(`${BASE}${path}`, { method: "POST", headers: { cookie, origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: form }), fx.env, ctx);
  return { status: response.status, text: await response.text() };
}
// 찾기의 넘김(찾기 → 줄인 찾기 → 상세)을 따라간다.
async function follow(fx, path, cookie) {
  let current = await get(fx, path, cookie);
  const hops = [path];
  for (let i = 0; i < 3 && current.status === 303 && current.location.startsWith("/admin/find"); i += 1) {
    hops.push(current.location);
    current = await get(fx, current.location, cookie);
  }
  if (current.status === 303) hops.push(current.location);
  return { ...current, hops };
}
// 요청 하나가 저장소(/rest/v1/)를 몇 번 부르는지 센다(관리자 세션 확인 포함 — 운영의 요청당 상한 50 과 같은 셈).
async function counted(task) {
  let calls = 0;
  const restore = intercept(({ url }) => { if (url.pathname.startsWith("/rest/v1/")) calls += 1; return null; });
  try { return { ...(await task()), calls }; } finally { restore(); }
}
// 요청 하나가 남긴 운영 사건(rememberOpsEvent — 관리 화면·라우터의 출처 거절 포함).
async function eventsOf(task) {
  const mark = new Set(globalThis.__AB_OPS_EVENTS || []);
  const result = await task();
  return { ...result, opsEvents: (globalThis.__AB_OPS_EVENTS || []).filter((event) => !mark.has(event)) };
}
// 로그인으로 보낸 주소(/admin-view?return_to=…)의 복귀 주소.
const returnToOf = (location) => { try { return new URL(location, BASE).searchParams.get("return_to") || ""; } catch (_) { return ""; } };
const bodyOf = (init) => { try { const parsed = JSON.parse(String(init?.body || "{}")); return Array.isArray(parsed) ? parsed[0] || {} : parsed; } catch (_) { return {}; } };
// 저장소에 보낸 잠금·쓰기를 차례로 적는다: claim:<잠금 키> · release:<잠금 키> · log:<가계부>(처리 기록 줄 쓰기) · logdel:<가계부>(처리 기록 줄 지우기) · <방법>:<표>.
async function traced(task) {
  const events = [];
  const restore = intercept(({ url, method, init }) => {
    const path = url.pathname.replace("/rest/v1/", "");
    if (path === "rpc/accountbook_claim_operation") events.push(`claim:${bodyOf(init).p_key}`);
    else if (path === "rpc/accountbook_release_operation") events.push(`release:${bodyOf(init).p_key}`);
    else if (path === "accountbook_settings" && method === "POST" && String(bodyOf(init).key || "").startsWith("admin_log_v229154:")) events.push(`log:${String(bodyOf(init).key).split(":")[1]}`);
    else if (path === "accountbook_settings" && method === "DELETE" && String(url.searchParams.get("key") || "").startsWith("like.admin_log_v229154:")) events.push(`logdel:${String(url.searchParams.get("key")).split(":")[1]}`);
    else if (method !== "GET" && method !== "HEAD") events.push(`${method}:${path}`);
    return null;
  });
  try { return { ...(await task()), events }; } finally { restore(); }
}
// 그 가계부 잠금(가계부 설정 잠금 — 삭제도 같은 키를 잡는다)을 잡은 뒤, 풀기 전에 marker 가 있었는지.
function insideHouseholdLock(events, hid, marker) {
  const claim = events.indexOf(`claim:household-settings-rmw:${hid}`);
  const at = events.indexOf(marker, claim + 1);
  const release = events.indexOf(`release:household-settings-rmw:${hid}`, at + 1);
  return claim >= 0 && at > claim && release > at;
}
// 저장소 요청 주소를 바꿔 보낸다(운영 PostgreSQL 과 픽스처가 다르게 읽는 것을 흉내 낼 때).
function rewriteFetch(transform) {
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const next = transform(url);
    if (!next) return previous(input, init);
    return previous(typeof input === "string" ? next.toString() : new Request(next.toString(), input), init);
  };
  return () => { globalThis.fetch = previous; };
}
// PostgreSQL uuid 칸은 대소문자를 가리지 않는다(픽스처는 글자 그대로 견준다) — id·household_id·user_id 의 uuid 를 소문자로 바꿔 보낸다.
function pgUuidCase(url) {
  let changed = false;
  const next = new URL(url.toString());
  for (const key of ["id", "household_id", "user_id"]) {
    const values = next.searchParams.getAll(key);
    const lowered = values.map((value) => value.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (m) => m.toLowerCase()));
    if (lowered.some((value, i) => value !== values[i])) {
      changed = true;
      next.searchParams.delete(key);
      for (const value of lowered) next.searchParams.append(key, value);
    }
  }
  return changed ? next : null;
}
// SQL LIKE 의 밑줄(아무 한 글자)과 \ 이스케이프를 흉내 낸다 — 픽스처의 ilike 는 밑줄을 글자로만 본다. 이스케이프한 \_ 는 밑줄 글자로, 맨 밑줄은 * 로
// (한 글자보다 넓지만 ‘a_b’ 가 ‘axb’ 에 걸리는지 보기에는 충분하다). 가계부 이름·사용자 이름 찾기에만 건다.
function sqlLikeNames(url) {
  if (!/^\/rest\/v1\/(?:households|users)$/.test(url.pathname)) return null;
  let changed = false;
  const next = new URL(url.toString());
  for (const key of ["name", "nickname"]) {
    const value = next.searchParams.get(key);
    if (!value || !value.startsWith("ilike.")) continue;
    const pattern = value.slice(6);
    let out = "";
    for (let i = 0; i < pattern.length; i += 1) {
      if (pattern[i] === "\\" && i + 1 < pattern.length) { out += pattern[i + 1]; i += 1; continue; }
      out += pattern[i] === "_" ? "*" : pattern[i];
    }
    if (out !== pattern) { next.searchParams.set(key, `ilike.${out}`); changed = true; }
  }
  return changed ? next : null;
}
const hex = (label) => createHash("sha256").update(label).digest("hex");
// 단톡방 첫 기록이 만드는 가계부 id 는 셋째 묶음이 5, 넷째 묶음이 8 로 시작한다(kakaoGroupCandidateId). 나머지는 무작위 v4 꼴.
function uuidOf(label, kind = "web") {
  const h = hex(label).split("");
  h[12] = kind === "room" ? "5" : "4";
  h[16] = kind === "room" ? "8" : "a";
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}
const linkIds = (html, base) => [...String(html || "").matchAll(new RegExp(`href="${base}/([0-9a-zA-Z_-]+)"`, "g"))].map((m) => m[1]);
const tableOf = (html) => (String(html || "").match(/<table class="adcTable">[\s\S]*?<\/table>/) || [""])[0];
const rowsOf = (table) => [...String(table || "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1]).filter((row) => !row.includes("<th>"));
const kstDay = (iso) => new Date(Date.parse(iso) + 9 * 3600 * 1000).toISOString().slice(0, 10);
const selectedOption = (html) => (String(html).match(/<select name="household_id"[^>]*>([\s\S]*?)<\/select>/)?.[1].match(/<option value="([^"]*)"[^>]*\bselected\b/) || [, ""])[1];

// 사용자 범위 내비(renderUnifiedNav 의 user) — 바탕 dd349af4 에서 같은 인자·같은 고정 시계(2026-12-03 12:00 KST)로 그린 출력의 sha256. 관리 틀은
// 관리자·운영 범위만 바꾸고 사용자 출력은 바이트 그대로여야 한다(사용자 화면 해시를 지키는 검사들과 소비 분석 화면 R3). 달을 생략한 인자는 그날의 달로
// 그려지므로 고정 시계 안에서 잰다(Codex 처음 검토 P2 — 시계 밖에서 재면 달이 바뀔 때 실패했다). 사용자 메뉴를 일부러 바꾸는 판은 이 값을 새로 잰다.
const USER_NAV_CASES = [
  ["home", {}],
  ["home", { month: "2026-12", householdId: "house-home" }],
  ["records", { month: "2026-11", householdId: "11111111-2222-4333-8444-555555555555", scope: "user" }],
  ["analysis", { scope: "user", month: "2026-07" }],
  ["budgets", { month: "2026-12", householdId: "house-home", role: "member" }],
  ["members", { householdId: "house-home", role: "owner", scope: "user" }],
  ["households", { householdId: "house-home", scope: "user" }],
  ["settings", { scope: "user", month: "2026-12" }],
  ["calendar", { month: "2026-02", householdName: "우리집 생활비" }],
  ["smart-tools", { month: "2026-12", householdId: "house-trip" }],
];
const USER_NAV_SHA256_DD349AF4 = "44d3c7d6b8b35559f1c95e6ff5a8cb8427ffadb3987d452b40c1ccb523477071";
// 사용자 앱 메뉴·아래 탭은 요소로 본다(관리 틀의 숨김 CSS 가 같은 이름을 적으므로 낱말로는 보지 않는다).
const USER_NAV_PATTERNS = [/data-nav-scope="user"/, /id="abDesktopSidebar"/, /<nav class="[^"]*\babNavBottom\b/, /<div class="abNavMobileTop"/, /<aside[^>]*class="[^"]*\babLayoutNav\b/];
const userNavFound = (html) => USER_NAV_PATTERNS.filter((pattern) => pattern.test(String(html || ""))).map(String);

const N = 2000;
// 픽스처의 기본 가계부 두 곳(2026-07-01)보다 뒤 — 2026-07-10 부터 한 시간 간격(마지막 2026-09-30 무렵).
const T0 = Date.parse("2026-07-10T00:00:00.000Z");
const at = (i) => new Date(T0 + i * 3600 * 1000).toISOString();
const KIND = (i) => (i % 3 === 0 ? "room" : i % 3 === 1 ? "personal" : "web");
const NAME = (i) => (KIND(i) === "room" ? "이 방의 공동 가계부" : KIND(i) === "personal" ? "내 개인 가계부" : `우리집 ${i % 5}`);
// 픽스처 비밀값(USER_SESSION_SECRET)에서 회원 번호(HMAC 앞 40비트)가 같은 두 사람 — 생일 탐색으로 찾은 꼬리표(검사 안에서 번호가 같은지 다시 본다).
const COLLIDE_A = "collide-559428";
const COLLIDE_B = "collide-855042";
const SECRET_WORDS = ["SECRETUSERKEY123", "SECRETGROUPKEY456"];
// 화면이 보이는 안내 글(관리 화면 모듈의 글과 같아야 한다).
const ADMIN_TEXT = { blocked: "이 가계부에서 차단된 사람이에요" };

await withClock("2026-12-03", () => fixture(async (fx) => {
  await section("7 사용자 범위 내비 출력", async () => {
    const outputs = USER_NAV_CASES.map(([active, opts]) => renderUnifiedNav(active, opts));
    eq(createHash("sha256").update(outputs.join("\n\u0000\n")).digest("hex"), USER_NAV_SHA256_DD349AF4, "7 사용자 범위 내비 출력이 바탕(dd349af4)과 바이트 같다(고정 시계 안)");
    ok(outputs.every((html) => !html.includes("adcNav") && !html.includes("adcBar")), "7 사용자 범위 내비에 관리 틀이 섞이지 않는다");
    ok(outputs.every((html) => userNavFound(html).length >= 3), "7 (검사 자체) 사용자 내비 표지가 사용자 출력에서 잡힌다");
    const admin = renderUnifiedNav("households");
    ok(admin.includes('<aside id="adcNav"') && admin.includes('data-nav-scope="admin"') && !admin.includes("abDesktopSidebar"), "7 옛 관리자 화면의 내비(인자 없는 households)는 관리 틀이다");
    const ops = renderUnifiedNav("skill-ops", { scope: "ops" });
    ok(ops.includes('<aside id="adcNav"') && ops.includes('data-nav-scope="ops"') && ops.includes('aria-current="page"'), "7 운영 범위도 관리 틀 — 지금 화면이 켜진다");
  });

  fx.env.ADMIN_PASSWORD = "admin-console-v229154";
  fx.env.ADMIN_SESSION_SECRET = "admin-console-session-v229154";
  const db = fx.db;
  const homes = [];
  for (let i = 0; i < N; i += 1) {
    const kind = KIND(i);
    const id = uuidOf(`hh-${i}`, kind);
    const owner = uuidOf(`owner-${i}`);
    homes.push({ id, owner, kind, index: i });
    db.households.push({ id, name: NAME(i), invite_code: `INV${String(i).padStart(5, "0")}`, created_at: at(i) });
    db.users.push({ id: owner, kakao_user_key: kind === "web" ? `kakao_login:${9000 + i}` : hex(`chat-${i}`).slice(0, 40), nickname: "카카오사용자", created_at: at(i) });
    db.household_members.push({ household_id: id, user_id: owner, role: "owner", created_at: at(i) });
  }
  // 문의 장면에 쓰는 사람·가계부(모두 1,000곳 뒤 — 예전 목록에서는 고를 수 없던 곳). 사람은 최근 가입(회원 번호 훑기의 최근 500명 안).
  const T = homes[1499];
  const NAMED = homes[1234];
  db.households.find((h) => h.id === NAMED.id).name = "제주 한달살이 정산";
  const person = (label, nickname, day, key = `kakao_login:${label}`) => { const id = uuidOf(`person-${label}`); db.users.push({ id, kakao_user_key: key, nickname, created_at: `2026-11-${day}T03:00:00.000Z` }); return id; };
  const B = person("b", "민지", "20"); const P = person("p", "승인대기분", "20"); const C = person("c", "두번째소유자", "21");
  const X = person("x", "웹계정민지", "25"); const Y = person("y", "새소유자", "26"); const Z = person("z", "차단된분", "27"); const M = person("m", "구성원", "28");
  const R1 = person("r1", "되돌림구성원", "22"); const R2 = person("r2", "반쯤소유자", "22"); const W = person("w", "겹침대상", "23");
  const V = person("v", "통합될분", "23"); const Q = person("q", "사라질분", "23"); const UM = person("um", "대문자구성원", "24");
  const [OWN1, OWN2, ADD, DEL, REN, ROLE, OWN3, OWN4, CONF, MRG, GONE, NONAME, RACE, UPC, LOGM, HUGE, RC, ORPH, DELU, ADD2] = homes.slice(1800, 1820);
  // Codex 재검토 장면: 소유자 바꾸기의 결과를 모르는 쓰기(OU1~OU6) · 소유자로 넣다 멈춤(AO1~AO4) · 관리자 전용 옛 경로(LEG) · 소유자 20명·승인 대기 50명(CAP).
  const [OU1, OU2, OU3, OU4, OU5, OU6, AO1, AO2, AO3, AO4, LEG, CAP] = homes.slice(1820, 1832);
  db.household_members.push(
    { household_id: OWN1.id, user_id: B, role: "member", created_at: "2026-11-20T04:00:00.000Z" },
    { household_id: OWN1.id, user_id: P, role: "pending", created_at: "2026-11-20T05:00:00.000Z" },
    { household_id: OWN2.id, user_id: C, role: "owner", created_at: "2026-11-21T04:00:00.000Z" },
    { household_id: OWN2.id, user_id: B, role: "member", created_at: "2026-11-21T05:00:00.000Z" },
    { household_id: ADD.id, user_id: Z, role: "blocked", created_at: "2026-11-27T04:00:00.000Z" },
    { household_id: ROLE.id, user_id: M, role: "member", created_at: "2026-11-28T04:00:00.000Z" },
    { household_id: OWN3.id, user_id: R1, role: "member", created_at: "2026-11-22T04:00:00.000Z" },
    { household_id: OWN4.id, user_id: R2, role: "member", created_at: "2026-11-22T05:00:00.000Z" },
    { household_id: UPC.id, user_id: UM, role: "member", created_at: "2026-11-24T04:00:00.000Z" },
  );
  const nameOf = (hid) => db.households.find((h) => h.id === hid)?.name;
  const setName = (hid, name) => { db.households.find((h) => h.id === hid).name = name; };
  setName(DEL.id, "지울 가계부"); setName(NONAME.id, ""); setName(RACE.id, "경주 가계부"); setName(ORPH.id, "기록 남을 가계부"); setName(DELU.id, "대문자로 지울 가계부");
  (db.accountbook_user_identities ||= []).push(
    { user_id: X, provider: "local", provider_subject: "minji.web01", created_at: "2026-11-25T03:00:00.000Z" },
    { user_id: B, provider: "local", provider_subject: "민지 웹", created_at: "2026-11-20T03:00:00.000Z" },
    { user_id: Y, provider: "local", provider_subject: "mb-2345-6789", created_at: "2026-11-26T03:00:00.000Z" },
  );
  for (let k = 0; k < 3; k += 1) db.transactions.push({ id: `tx-v229154-${k}`, household_id: T.id, user_id: T.owner, transaction_date: `2026-11-0${k + 1}`, type: "expense", amount: 1000 * (k + 1), category: "식비", memo: `점심 ${k}`, payment_method: "카드", source: "kakao", raw_text: `점심 ${k}`, created_at: `2026-11-0${k + 1}T03:00:00.000Z` });
  // 참여자 1,200명인 방(참여 순서 마지막이 소유자 — 1,000명 밖). 사람은 오래전 가입(회원 번호 훑기의 최근 500명을 밀어내지 않게), 차단된 BL 만 최근 가입.
  const BIG = { id: uuidOf("big-household", "room") };
  db.households.push({ id: BIG.id, name: "이 방의 공동 가계부", invite_code: "BIG00001", created_at: "2026-07-05T00:00:00.000Z" });
  const bigMembers = [];
  for (let j = 0; j < 1200; j += 1) {
    const uid = uuidOf(`big-member-${j}`);
    const role = j === 1197 ? "blocked" : j === 1198 ? "pending" : j === 1199 ? "owner" : "member";
    const created = j === 1197 ? "2026-11-29T03:00:00.000Z" : new Date(Date.parse("2026-06-01T00:00:00.000Z") + j * 1000).toISOString();
    db.users.push({ id: uid, kakao_user_key: hex(`big-chat-${j}`).slice(0, 40), nickname: j === 1199 ? "큰방주인" : j === 1198 ? "큰방대기" : `큰방${j}`, created_at: created });
    db.household_members.push({ household_id: BIG.id, user_id: uid, role, created_at: new Date(Date.parse("2026-07-05T01:00:00.000Z") + j * 60000).toISOString() });
    bigMembers.push(uid);
  }
  const [BL, PD, OBIG] = [bigMembers[1197], bigMembers[1198], bigMembers[1199]];
  // 회원 번호가 겹치는 두 사람.
  const CA = uuidOf(COLLIDE_A); const CB = uuidOf(COLLIDE_B);
  db.users.push({ id: CA, kakao_user_key: "kakao_login:collide-a", nickname: "겹친번호가", created_at: "2026-11-29T05:00:00.000Z" });
  db.users.push({ id: CB, kakao_user_key: "kakao_login:collide-b", nickname: "겹친번호나", created_at: "2026-11-29T06:00:00.000Z" });
  // 밑줄 이름 둘(오래된 가계부 — 첫 쪽에 섞이지 않게).
  const UNDERSCORE = uuidOf("hh-a_b"); const LOOKALIKE = uuidOf("hh-axb");
  db.households.push({ id: UNDERSCORE, name: "a_b 모임", invite_code: "UND00001", created_at: "2026-07-06T00:00:00.000Z" });
  db.households.push({ id: LOOKALIKE, name: "axb 모임", invite_code: "UND00002", created_at: "2026-07-06T01:00:00.000Z" });
  // 이어진 단톡방: 새 연결 줄(방마다 한 줄)과 옛 연결표(한 설정 줄). 봇은 방마다 그 방의 새 줄을 먼저 보고(getLinkedKakaoGroupHousehold — 줄에 group_key 가
  // 빠졌으면 그 방 키로 채워 읽는다), 줄이 있는데 읽을 수 없으면 어디로도 보내지 않으며, 줄이 없을 때만 옛 연결표를 본다.
  //  rc-g6·rc-g7·rc-g8 은 group_key 가 빠진 호환 꼴 줄(rc-g6·rc-g8 은 옛 연결표에도 있다), rc-g9 는 읽을 수 없는 줄(가계부 id 없음)과 옛 연결표.
  const linkRow = (groupKey, hid) => ({ key: kakaoGroupLinkItemSettingsKey(groupKey), value: JSON.stringify({ group_key: groupKey, household_id: hid, household_name: "방", invite_code: "", linked_by: "", linked_at: "2026-11-01T00:00:00.000Z" }) });
  const compatRow = (groupKey, hid) => ({ key: kakaoGroupLinkItemSettingsKey(groupKey), value: JSON.stringify({ household_id: hid, household_name: "방", invite_code: "", linked_by: "", linked_at: "2026-11-01T00:00:00.000Z" }) });
  db.accountbook_settings.push(linkRow("rc-g1", RC.id), linkRow("rc-g2", RC.id), linkRow("rc-g5", homes[5].id));
  db.accountbook_settings.push(compatRow("rc-g6", RC.id), compatRow("rc-g7", RC.id), compatRow("rc-g8", homes[5].id));
  db.accountbook_settings.push({ key: kakaoGroupLinkItemSettingsKey("rc-g9"), value: JSON.stringify({ group_key: "rc-g9", household_name: "방" }) });
  for (let k = 0; k < 20; k += 1) db.accountbook_settings.push(linkRow(`huge-room-${k}`, HUGE.id));
  const legacyRow = db.accountbook_settings.find((row) => row.key === "kakao_group_links");
  const legacy = legacyRow ? JSON.parse(typeof legacyRow.value === "string" ? legacyRow.value : JSON.stringify(legacyRow.value || {})) : {};
  Object.assign(legacy, { "rc-g1": { household_id: RC.id }, "rc-g4": { household_id: RC.id }, "rc-g5": { household_id: RC.id }, "rc-g6": { household_id: RC.id }, "rc-g8": { household_id: RC.id }, "rc-g9": { household_id: RC.id } });
  if (legacyRow) legacyRow.value = JSON.stringify(legacy); else db.accountbook_settings.push({ key: "kakao_group_links", value: JSON.stringify(legacy) });
  db.__max_rows = 1000;
  const codes = await memberCodesForUsersV229121(fx.env, [X, Y, Z, W, V, Q, BL, CA, CB, T.owner]);
  // 이름 찾기의 LIKE 흉내(sqlLikeNames)는 걸지 않는다 — 픽스처(qa-fixture wildcardRegex)가 이제 like·ilike 를 운영 PostgreSQL 뜻(_ = 한 글자, \_ = 밑줄 글자)으로
  // 읽는다(V22.9.154 재검토 갈래 A). 흉내를 함께 걸면 \_ 를 _ 로 바꿔 한 글자 와일드카드가 되어 ‘axb 모임’ 까지 걸린다(두 번 옮김).

  resetIsolateState();
  const loginResponse = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((loginResponse.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(A), "관리자 로그인 쿠키");
  const U = fx.cookie;
  const ordered = () => db.households.slice().sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : a.created_at < b.created_at ? 1 : -1));
  const membersOf = (hid) => db.household_members.filter((m) => m.household_id === hid);
  const roleOf = (hid, uid) => membersOf(hid).find((m) => m.user_id === uid)?.role || "";
  const owners = (hid) => membersOf(hid).filter((m) => m.role === "owner").map((m) => m.user_id).sort();
  const logsOf = (hid) => db.accountbook_settings.filter((row) => String(row.key || "").startsWith(`admin_log_v229154:${hid}:`)).map((row) => JSON.parse(row.value));
  const snapshot = () => hex(JSON.stringify({
    households: db.households.map((h) => `${h.id}|${h.name}`).sort(),
    members: db.household_members.map((m) => `${m.household_id}|${m.user_id}|${m.role}`).sort(),
    logs: db.accountbook_settings.filter((row) => String(row.key || "").startsWith("admin_log_v229154:")).map((row) => `${row.key}|${row.value}`).sort(),
  }));

  await section("1 권한", async () => {
    const paths = ["/admin/find?q=abc", "/admin/households", `/admin/households/${T.id}`, `/admin/households/backup.csv?household_id=${T.id}`, `/admin/households/add-member?household_id=${ADD.id}&member_code=${codes.get(X)}&role=member`, "/admin/users", `/admin/users/${X}`];
    for (const path of paths) {
      const none = await get(fx, path, "");
      ok(none.status === 303 && none.location.startsWith("/admin-view"), `1 로그인 없음 ${path} → 관리자 로그인 (${none.status} ${none.location})`);
      const user = await get(fx, path, U);
      ok(user.status === 303 && user.location.startsWith("/admin-view") && !user.text.includes(T.id), `1 사용자 세션 ${path} → 관리자 로그인 (${user.status} ${user.location})`);
    }
    // 이 장면의 POST 는 모두 처리되면 무언가 바뀐다 — 막힌 뒤 가계부·이름·참여자 역할·처리 기록 줄이 그대로인지 한 번에 본다(행 수만 보면 역할 바꾸기·기록 줄을 놓친다).
    // 기록 줄 지우기는 가계부는 이미 없고 처리 기록 줄만 남은 상태로 본다(Codex 재검토 — 예전 장면은 있는 가계부라 처리기가 스스로 거절해, 출처 확인이 빠져도
    // 줄이 남았다).
    const GONE_LOGS = uuidOf("gone-household-with-logs");
    ok(!db.households.some((h) => h.id === GONE_LOGS), "1 (장면) 처리 기록 줄만 남은 가계부는 없다");
    db.accountbook_settings.push({ key: `admin_log_v229154:${GONE_LOGS}:20261101000000000-bbbb0000`, value: JSON.stringify({ at: "2026-11-01T00:00:00.000Z", action: "rename" }) });
    const before = snapshot();
    const posts = [
      ["/admin/find", { q: T.id }],
      ["/admin/households/rename", { household_id: OWN1.id, name: "바뀐 이름" }],
      ["/admin/households/owner", { household_id: OWN1.id, user_id: B }],
      ["/admin/households/add-member", { household_id: OWN1.id, user_id: X, member_code: codes.get(X), role: "owner" }],
      ["/admin/households/member-role", { household_id: OWN1.id, user_id: B, role: "admin", return_to: `/admin/households/${OWN1.id}` }],
      ["/admin/households/remove-member", { household_id: OWN1.id, user_id: B, return_to: `/admin/households/${OWN1.id}` }],
      ["/admin/households/delete", { household_id: OWN1.id, confirm_name: NAME(1800) }],
      ["/admin/households/clear-logs", { household_id: GONE_LOGS }],
      // V22.9.157 총무 기능 켜기(처리되면 처리 기록 줄이 생긴다 — 아래 snapshot 이 잡는다).
      ["/admin/households/treasurer", { household_id: OWN1.id, turn: "on" }],
    ];
    // 사이트 공통 확인은 들이지만 관리 화면은 막아야 하는 머리 조합(같은 출처라는 적극적 증거가 없다).
    const weak = [
      ["Bearer 머리·Origin 없음", { origin: null, site: null, headers: { authorization: "Bearer qa-token" } }],
      ["Origin null + same-site", { origin: "null", site: "same-site" }],
      ["Origin null + none", { origin: "null", site: "none" }],
      ["출처 머리 없음", { origin: null, site: null }],
      // http(s) 가 아닌 Origin(확장 프로그램 등)은 증거가 아니다 — Bearer 머리가 있으면 사이트 공통 확인은 들이므로 관리 화면이 따로 막아야 한다.
      ["Bearer 머리 + 확장 프로그램 Origin + same-origin", { origin: "chrome-extension://qa-extension", site: "same-origin", headers: { authorization: "Bearer qa-token" } }],
    ];
    for (const [path, values] of posts) {
      const user = await send(fx, path, values, U);
      ok(user.status === 303 && !user.location.startsWith("/admin/households") && !user.location.startsWith("/admin/find?q="), `1 사용자 세션 POST ${path} 는 처리하지 않는다 (${user.status} ${user.location})`);
      const cross = await send(fx, path, values, A, { origin: "https://evil.example", site: "cross-site" });
      ok(cross.status === 403, `1 다른 출처 POST ${path} 는 막힌다 (${cross.status} ${cross.location})`);
      for (const [label, opts] of weak) {
        const blocked = await send(fx, path, values, A, opts);
        eq(blocked.status, 403, `1 ${label} POST ${path} 는 막힌다(관리 화면은 같은 출처 증거가 있어야 한다)`);
      }
    }
    eq(snapshot(), before, "1 막힌 POST 는 가계부·이름·참여자 역할·처리 기록 줄을 바꾸지 않는다");
    // 실제 화면의 폼 제출(Origin: null + Sec-Fetch-Site: same-origin)은 지난다.
    const real = await send(fx, "/admin/find", { q: T.id }, A, { origin: "null", site: "same-origin" });
    eq(real.location, `/admin/find?q=${T.id}`, "1 실제 폼 제출(Origin null + same-origin)은 처리한다");
    eq(logsOf(GONE_LOGS).length, 1, "1 막힌 기록 줄 지우기 뒤에도 없는 가계부의 처리 기록 줄이 남아 있다(처리기가 아니라 출처 확인이 막았다)");
    await send(fx, "/admin/households/clear-logs", { household_id: GONE_LOGS }, A, { origin: "null", site: "same-origin" });
    eq(logsOf(GONE_LOGS).length, 0, "1 같은 출처의 관리자 POST(실제 폼 제출)는 그 가계부의 처리 기록 줄을 지운다");
    // 관리자 전용 옛 변경 경로(Codex 재검토 P1 #29): 관리자 쿠키를 싣고 온 옛 이름 바꾸기·삭제 POST 도 같은 출처라는 적극적 증거가 있어야 한다(예전에는
    // 사이트 공통 확인만 지나, Bearer 머리·same-site·none·머리 없음 요청이 관리자 권한으로 처리됐다).
    const legacyName = nameOf(LEG.id);
    const legacyBefore = snapshot();
    let legacyLast = null;
    for (const [path, values] of [["/admin/household/update", { id: LEG.id, name: "옛 경로로 바꾼 이름" }], ["/admin/household/delete", { id: LEG.id, confirm_text: "삭제" }]]) {
      const cross = await send(fx, path, values, A, { origin: "https://evil.example", site: "cross-site" });
      eq(cross.status, 403, `1 다른 출처의 옛 관리자 POST ${path} 는 막힌다`);
      for (const [label, opts] of weak) {
        legacyLast = await eventsOf(() => send(fx, path, values, A, opts));
        eq(legacyLast.status, 403, `1 ${label} 옛 관리자 POST ${path} 도 막힌다(관리자 쿠키가 있으면 같은 출처 증거가 있어야 한다)`);
      }
    }
    eq(snapshot(), legacyBefore, "1 막힌 옛 관리자 POST 는 가계부·이름을 바꾸지 않는다");
    ok(Boolean(legacyLast?.opsEvents.some((event) => event.kind === "admin_origin_blocked" && event.path === "/admin/household/delete")), `1 옛 경로의 출처 거절도 운영 사건으로 남는다 (${(legacyLast?.opsEvents || []).map((e) => `${e.kind} ${e.path}`).join(" · ")})`);
    const backupWeak = await send(fx, "/backup/apply", { household_id: T.id }, A, { origin: null, site: null });
    eq(backupWeak.status, 403, "1 관리자 쿠키를 실은 /backup/ POST 도 같은 출처 증거가 없으면 막힌다");
    // 실제 화면의 폼 제출은 옛 경로도 그대로 처리하고, 관리자 API 토큰 그 자체(Bearer — 브라우저가 저절로 싣지 않는다)로 부른 요청도 예전 그대로다.
    await send(fx, "/admin/household/update", { id: LEG.id, name: "옛 경로로 바꾼 이름" }, A, { origin: "null", site: "same-origin" });
    eq(nameOf(LEG.id), "옛 경로로 바꾼 이름", "1 실제 폼 제출의 옛 이름 바꾸기는 처리한다");
    fx.env.ADMIN_API_TOKEN = "qa-admin-api-token-v229154";
    try {
      await send(fx, "/admin/household/update", { id: LEG.id, name: "토큰으로 바꾼 이름" }, A, { origin: null, site: null, headers: { authorization: `Bearer ${fx.env.ADMIN_API_TOKEN}` } });
    } finally { delete fx.env.ADMIN_API_TOKEN; }
    eq(nameOf(LEG.id), "토큰으로 바꾼 이름", "1 관리자 API 토큰 그 자체로 부른 옛 경로는 예전처럼 처리한다");
    setName(LEG.id, legacyName);
    // 사용자 경로는 그대로: 관리자 쿠키 없이 사용자 세션으로 부른 같이 쓰는 처리기(/admin/update)는 출처 머리가 없어도 이 확인에 막히지 않는다.
    const userShared = await send(fx, "/admin/update", { id: "tx-v229154-0", amount: "1000" }, U, { origin: null, site: null });
    ok(!(userShared.status === 403 && userShared.text.includes("요청을 안전하게 차단했습니다")), `1 사용자 세션의 같이 쓰는 처리기는 예전 그대로(관리자 출처 확인 밖) (${userShared.status} ${userShared.location})`);
    // /admin/ 밖의 같이 쓰는 처리기(표시 설정 저장 두 곳 — 사용자 세션이 없으면 관리자 권한으로 공용 설정을 쓴다)도 관리자 쿠키를 싣고 오면 같은 증거가
    // 있어야 한다. 사용자 세션만이면 예전 그대로다(없는 가계부를 보내 처리기의 참여 확인에서 끝나게 해 설정을 쓰지 않는다).
    const sharedPosts = [["/cursor-preference/save", { household_id: GONE_LOGS, cursor: "on" }], ["/home-layout/save", { household_id: GONE_LOGS }]];
    const settingsBefore = JSON.stringify(db.accountbook_settings);
    for (const [path, values] of sharedPosts) {
      const adminWeak = await send(fx, path, values, A, { origin: null, site: null });
      eq(adminWeak.status, 403, `1 관리자 쿠키를 실은 같이 쓰는 처리기 ${path} 도 같은 출처 증거가 없으면 막힌다`);
      const userWeak = await send(fx, path, values, U, { origin: null, site: null });
      ok(userWeak.status === 303 && userWeak.location.includes("err=household_scope"), `1 사용자 세션의 ${path} 는 예전 그대로(처리기까지 간다) (${userWeak.status} ${userWeak.location})`);
    }
    eq(JSON.stringify(db.accountbook_settings), settingsBefore, "1 막힌 표시 설정 저장은 공용 설정을 쓰지 않는다");
    const sharedReal = await send(fx, "/cursor-preference/save", { cursor: "on" }, A, { origin: "null", site: "same-origin" });
    ok(sharedReal.status === 303 && sharedReal.location.includes("msg=cursor_saved"), `1 실제 폼 제출의 표시 설정 저장은 관리자 쿠키로도 처리한다 (${sharedReal.status} ${sharedReal.location})`);
    db.accountbook_settings = JSON.parse(settingsBefore);
    // 출처 거절 사건의 경로는 고정된 이름이다(Codex 재검토 P1 #9 — 예전에는 받은 경로를 120자까지 그대로 남겨, 경로에 붙여 넣은 글이 운영 사건에 남았다).
    const consoleBlocked = await eventsOf(() => send(fx, `/admin/households/${SECRET_WORDS[0]}`, { household_id: T.id }, "", { origin: null, site: null }));
    ok(consoleBlocked.status === 403 && consoleBlocked.opsEvents.some((event) => event.kind === "admin_console_origin_blocked" && event.path === "/admin/households/:id"), `1 관리 화면의 출처 거절 사건은 고정된 경로 이름 (${consoleBlocked.opsEvents.map((e) => `${e.kind} ${e.path}`).join(" · ")})`);
    const routerBlocked = await eventsOf(() => send(fx, `/admin/${SECRET_WORDS[1]}/update`, { id: T.id }, A, { origin: null, site: null }));
    ok(routerBlocked.status === 403 && routerBlocked.opsEvents.some((event) => event.kind === "admin_origin_blocked" && event.path === "/admin/*"), `1 라우터의 관리자 출처 거절 사건도 고정된 경로 이름 (${routerBlocked.opsEvents.map((e) => `${e.kind} ${e.path}`).join(" · ")})`);
    ok(![...consoleBlocked.opsEvents, ...routerBlocked.opsEvents].some((event) => SECRET_WORDS.some((word) => JSON.stringify(event).includes(word))), "1 출처 거절 사건에 경로에 붙여 넣은 글이 남지 않는다");
    const both = await get(fx, "/admin/households", `${A}; ${U}`);
    ok(both.status === 200 && both.text.includes('<aside id="adcNav"') && both.text.includes(ordered()[0].id), "1 사용자 세션이 함께 있어도 /admin/households 는 관리자 목록");
    const userHouseholds = await get(fx, "/households", `${A}; ${U}`);
    ok(userHouseholds.status === 200 && !userHouseholds.text.includes('<aside id="adcNav"'), "1 /households 의 사용자 화면 동작은 그대로(사용자 세션이 먼저)");
  });

  await section("2 목록", async () => {
    const list = ordered();
    const first = await counted(() => get(fx, "/admin/households", A));
    eq(first.status, 200, "2 목록 열림");
    const rows = linkIds(tableOf(first.text), "/admin/households");
    eq(rows.length, 30, "2 한 쪽 30곳");
    eq(rows.join(","), list.slice(0, 30).map((h) => h.id).join(","), "2 최근에 만든 순(만든 시각 → id)");
    ok(rows[0] === homes[N - 1].id, "2 가장 최근 가계부(예전 1,000줄 목록에서 빠지던 곳)가 첫 줄");
    ok(first.text.includes(`전체 ${db.households.length.toLocaleString("ko-KR")}곳 중 1–30`), "2 정확한 전체 수(잘리지 않은 수)");
    ok(first.text.includes('href="/admin/households?page=2"') && !first.text.includes("이전 쪽"), "2 첫 쪽은 다음 쪽만");
    callCounts.list = first.calls;
    ok(first.calls <= 8, `2 목록 DB 호출 ${first.calls}번 ≤ 8`);
    const tops = tableOf(first.text);
    ok(tops.includes('class="adcBadge room">단톡방') && tops.includes('class="adcBadge personal">1:1 개인') && tops.includes('class="adcBadge web">웹'), "2 종류 배지 세 가지");
    // 줄마다 그 가계부 소유자의 회원 번호(Codex 처음 검토 P2 — 예전 단언은 양쪽이 모두 ‘MB-’ 라 남의 번호도 통과했다).
    const ownerOf = new Map(homes.map((h) => [h.id, h.owner]));
    const pageCodes = await memberCodesForUsersV229121(fx.env, rows.map((id) => ownerOf.get(id)));
    const perRow = rowsOf(tops).map((row) => {
      const id = (row.match(/href="\/admin\/households\/([0-9a-f-]+)"/) || [])[1] || "";
      const ownerCell = (row.match(/data-label="소유자">([\s\S]*?)<\/td>/) || [, ""])[1];
      const code = (ownerCell.match(/MB-[0-9A-Z]{4}-[0-9A-Z]{4}/) || [""])[0];
      return { id, code, short: row.includes(`>${id.slice(0, 8)}<`) };
    });
    eq(perRow.length, 30, "2 (검사 자체) 표의 줄 30");
    const wrongCode = perRow.filter((row) => row.code !== pageCodes.get(ownerOf.get(row.id)));
    eq(wrongCode.map((row) => row.id.slice(0, 8)).join(","), "", "2 줄마다 소유자 칸의 회원 번호 = 그 가계부 소유자의 번호");
    ok(perRow.every((row) => row.short), "2 줄마다 그 가계부 id 앞 8자리");
    const second = await get(fx, "/admin/households?page=2", A);
    eq(linkIds(tableOf(second.text), "/admin/households").join(","), list.slice(30, 60).map((h) => h.id).join(","), "2 둘째 쪽은 31–60번째");
    const lastPage = Math.ceil(db.households.length / 30);
    const last = await counted(() => get(fx, `/admin/households?page=${lastPage}`, A));
    const lastRows = linkIds(tableOf(last.text), "/admin/households");
    eq(lastRows.join(","), list.slice((lastPage - 1) * 30).map((h) => h.id).join(","), "2 마지막 쪽까지 잘림 없이(맨 처음 가계부 포함)");
    ok(lastRows.includes(homes[0].id) && !last.text.includes("다음 쪽") && last.text.includes("이전 쪽"), "2 마지막 쪽은 이전 쪽만");
    ok(last.calls <= 8, `2 마지막 쪽 DB 호출 ${last.calls}번 ≤ 8`);
    // 없는 쪽(Codex 처음 검토 P2 — 예전에는 1,000쪽까지 빈 쪽이 열렸다): 줄을 읽지 않고 마지막 쪽을 안내한다.
    const over = await counted(() => get(fx, "/admin/households?page=999", A));
    ok(over.status === 200 && over.text.includes("999쪽은 없어요") && over.text.includes(`href="/admin/households?page=${lastPage}"`) && !tableOf(over.text), `2 없는 쪽은 마지막 쪽(${lastPage}쪽) 안내`);
    ok(over.calls <= 2, `2 없는 쪽은 수만 센다 (DB 호출 ${over.calls}번 ≤ 2)`);
    // 정확한 수를 세지 못하면(HEAD 실패) 1,000쪽까지만 열고 다음 쪽은 한 줄 더 읽어 정한다 — 1,000쪽에서는 ‘다음 쪽’ 을 두지 않고 까닭을 적는다(Codex 재검토
    // P2 #22 — 예전에는 1,000쪽에도 ‘다음 쪽’ 이 생겨 1,001쪽을 누르면 같은 1,000쪽이 다시 열렸다). 1,000쪽의 줄은 가짜로 채운다(픽스처는 2천 곳).
    const fillHouseholds = list.slice(0, 31);
    const fillUsers = db.users.slice(0, 31);
    const uncounted = intercept(({ url, method }) => {
      if (url.pathname !== "/rest/v1/households" && url.pathname !== "/rest/v1/users") return null;
      if (method === "HEAD") return failure(503);
      if (method === "GET" && url.searchParams.get("offset") === "29970") return new Response(JSON.stringify(url.pathname.endsWith("households") ? fillHouseholds : fillUsers), { status: 200, headers: { "content-type": "application/json" } });
      return null;
    });
    let midH; let lastH; let pastH; let lastU; let pastU;
    try {
      midH = await get(fx, "/admin/households?page=2", A);
      lastH = await get(fx, "/admin/households?page=1000", A);
      pastH = await get(fx, "/admin/households?page=1001", A);
      lastU = await get(fx, "/admin/users?page=1000", A);
      pastU = await get(fx, "/admin/users?page=5000", A);
    } finally { uncounted(); }
    ok(midH.text.includes('href="/admin/households?page=3"') && !midH.text.includes("전체 수를 세지 못해"), "2 수를 세지 못해도 중간 쪽은 한 줄 더 읽어 다음 쪽을 둔다");
    ok(lastH.status === 200 && linkIds(tableOf(lastH.text), "/admin/households").length === 30 && !lastH.text.includes("page=1001") && lastH.text.includes('href="/admin/households?page=999"'), "2 수를 세지 못한 1,000쪽은 ‘다음 쪽’ 없이(이전 쪽만)");
    ok(lastH.text.includes("전체 수를 세지 못해 1,000쪽까지만 열어요. 더 뒤의 가계부는 이름·만든 날로 걸러 찾아 주세요."), "2 1,000쪽에서 멈춘 까닭과 더 뒤를 찾는 길을 적는다");
    ok(pastH.status === 200 && !pastH.text.includes("page=1001") && pastH.text.includes("전체 수를 세지 못해 1,000쪽까지만 열어요 — 1,000쪽을 보여요."), "2 1,001쪽을 달라고 하면 1,000쪽을 보이고 그렇다고 적는다");
    ok(lastU.status === 200 && !lastU.text.includes("page=1001") && lastU.text.includes('href="/admin/users?page=999"') && lastU.text.includes("전체 수를 세지 못해 1,000쪽까지만 열어요. 더 뒤의 사용자는 위 찾기(회원 번호·이름)로 찾아 주세요."), "2 사용자 목록도 수를 세지 못하면 1,000쪽에서 ‘다음 쪽’ 없이 까닭을 적는다");
    ok(pastU.status === 200 && !pastU.text.includes("page=1001") && pastU.text.includes("— 1,000쪽을 보여요."), "2 사용자 목록의 더 뒤 쪽도 1,000쪽으로");
    const named = await get(fx, `/admin/households?name=${encodeURIComponent("한달살이")}`, A);
    eq(linkIds(tableOf(named.text), "/admin/households").join(","), NAMED.id, "2 이름 거르기(전체에서)");
    const under = await get(fx, `/admin/households?name=${encodeURIComponent("a_b")}`, A);
    eq(linkIds(tableOf(under.text), "/admin/households").join(","), UNDERSCORE, "2 이름 거르기의 ‘_’ 는 글자(‘axb 모임’ 은 안 걸린다)");
    const fromDay = kstDay(at(1500));
    const toDay = kstDay(at(1507));
    const ranged = await get(fx, `/admin/households?from=${fromDay}&to=${toDay}`, A);
    const expectRange = list.filter((h) => kstDay(h.created_at) >= fromDay && kstDay(h.created_at) <= toDay).map((h) => h.id);
    eq(linkIds(tableOf(ranged.text), "/admin/households").join(","), expectRange.slice(0, 30).join(","), "2 만든 날 기간 거르기(한국 날짜, ‘까지’ 는 그날 끝까지)");
    const kind = await get(fx, "/admin/households?kind=room", A);
    const kindRows = linkIds(tableOf(kind.text), "/admin/households");
    ok(kindRows.length > 0 && kindRows.every((id) => homes.find((h) => h.id === id)?.kind === "room") && kind.text.includes("이 쪽에서 단톡방"), "2 종류 거르기(이 쪽 안에서, 화면에 그렇게 적음)");
    // 이름 칸에 붙여 넣은 주소(채팅 키 포함)는 찾기로 — 채팅 키 없이.
    const pasted = await get(fx, `/admin/households?name=${encodeURIComponent(`https://malhaebook.com/my?room=${T.id}&botUserKey=${SECRET_WORDS[0]}`)}`, A);
    ok(pasted.status === 303 && pasted.location === `/admin/find?q=${T.id}&from=url` && !SECRET_WORDS.some((word) => pasted.location.includes(word)), `2 이름 칸의 주소는 찾기로(채팅 키 없이) (${pasted.location})`);
    // 거르기 폼은 POST — 받은 칸을 확인한 GET 주소로 보낸다(이름 칸에 붙여 넣은 원문이 주소창·브라우저 기록에 남지 않게).
    ok(first.text.includes('<form class="adcFilters" method="post" action="/admin/households">'), "2 거르기 폼은 POST");
    const filterPost = await send(fx, "/admin/households", { name: "  한달살이 ", from: fromDay, to: "2026-13-99", kind: "room" }, A);
    eq(filterPost.location, `/admin/households?name=${encodeURIComponent("한달살이")}&from=${fromDay}&kind=room`, "2 거르기 POST → 확인한 칸만 담은 GET 주소(틀린 날짜는 뺀다)");
    const filterUrl = await send(fx, "/admin/households", { name: `https://malhaebook.com/my?room=${T.id}&botUserKey=${SECRET_WORDS[0]}`, kind: "web" }, A);
    eq(filterUrl.location, `/admin/find?q=${T.id}&from=url`, "2 거르기 POST 의 이름 칸에 붙여 넣은 주소는 찾기로(채팅 키 없이)");
    const filterBad = await send(fx, "/admin/households", { name: "x", kind: "evil" }, A);
    eq(filterBad.location, "/admin/households?name=x", "2 모르는 종류는 버린다");
    const directUrl = await get(fx, `/admin/households?id=${encodeURIComponent(`https://malhaebook.com/my?room=${T.id}&botGroupKey=${SECRET_WORDS[1]}`)}`, A);
    eq(directUrl.location, `/admin/find?q=${T.id}&from=url`, "2 ?id= 에 주소를 넣어도 줄인 찾기 주소로(원문을 경로에 옮겨 적지 않는다)");
    const directUser = await get(fx, `/admin/users?user_id=${encodeURIComponent(`https://malhaebook.com/my?botUserKey=${SECRET_WORDS[0]}`)}`, A);
    eq(directUser.location, "/admin/find?err=admin_find_url_no_id", "2 사용자 ?user_id= 에 id 없는 주소 → 안내만");
  });

  await section("3 상세", async () => {
    const shown = await counted(() => get(fx, `/admin/households/${T.id}`, A));
    eq(shown.status, 200, "3 1,500번째 가계부 상세가 열린다(1,000곳 밖)");
    ok(shown.text.includes(T.id) && shown.text.includes(`>${NAME(1499)}</h1>`), "3 상세에 id·이름");
    ok(shown.text.includes("3건") && shown.text.includes("2026-11-03"), "3 기록 수(정확한 수)·마지막 기록 날");
    ok(shown.text.includes(codes.get(T.owner)) && shown.text.includes(`>${KIND(1499) === "room" ? "단톡방" : KIND(1499) === "personal" ? "1:1 개인" : "웹"}<`), "3 소유자 회원 번호·종류");
    ok(shown.text.includes("<h2>참여자 1명</h2>"), "3 참여자 수(정확한 수)");
    for (const [needle, label] of [["고를 참여자가 없어요", "소유자 혼자면 회원 번호로 넣으라는 안내"], ['<form method="post" action="/admin/households/add-member" class="adcInline"><input type="hidden" name="household_id"', "회원 번호로 넣기(처음 입력도 POST — 먼저 사람 확인)"], ['action="/admin/households/rename"', "이름 바꾸기"], ['action="/admin/households/delete"', "영구 삭제"], [`/admin/households/backup.csv?household_id=${T.id}`, "CSV 받기"]]) {
      ok(shown.text.includes(needle), `3 한 화면에 ${label} (${needle})`);
    }
    callCounts.detail = shown.calls;
    ok(shown.calls <= 20, `3 상세 DB 호출 ${shown.calls}번 ≤ 20`);
    const many = await counted(() => get(fx, `/admin/households/${OWN1.id}`, A));
    ok(many.text.includes('action="/admin/households/owner"') && many.text.includes(`<option value="${B}">`) && !many.text.includes(`<option value="${P}">`), "3 참여자가 있으면 소유자 바꾸기 폼(승인 대기는 고를 수 없음)");
    ok(many.text.includes('action="/admin/households/member-role"') && many.text.includes('action="/admin/households/remove-member"') && many.text.includes("승인"), "3 참여자 줄마다 역할 바꾸기·내보내기, 승인 대기는 승인");
    callCounts.detail3 = many.calls;
    ok(many.calls <= 20, `3 참여자 셋인 상세 DB 호출 ${many.calls}번 ≤ 20`);
    const oldest = await get(fx, `/admin/households/${homes[0].id}`, A);
    ok(oldest.status === 200 && oldest.text.includes(homes[0].id), "3 맨 처음 가계부도 열린다");
    const upper = await get(fx, `/admin/households/${T.id.toUpperCase()}`, A);
    ok(upper.status === 200 && upper.text.includes(T.id), "3 대문자로 붙여 넣은 id 도 같은 가계부");
    const missing = await get(fx, `/admin/households/${uuidOf("missing")}`, A);
    eq(missing.status, 404, "3 없는 가계부는 404");
    const query = await get(fx, `/admin/households?id=${T.id}`, A);
    ok(query.status === 303 && query.location === `/admin/households/${T.id}`, `3 ?id= 는 바른 주소로 (${query.location})`);
    const csv = await counted(() => get(fx, `/admin/households/backup.csv?household_id=${T.id}`, A));
    ok(csv.status === 200 && /text\/csv/.test(csv.type) && csv.text.includes("점심 2"), "3 기록 CSV 받기");
    callCounts.csv = csv.calls;
    ok(csv.calls <= 50, `3 CSV DB 호출 ${csv.calls}번 ≤ 50`);
    // 기록이 4만 건을 넘는 가계부(바뀜 표식의 정확한 건수 50,000): CSV 를 만들지 않고 백업센터의 연도별 백업을 알린다(Codex 처음 검토 P2 — 예전에는
    // ‘처리하지 못했어요’ 만 보여 운영자가 다음에 할 일을 몰랐다).
    const markTooBig = intercept(({ url, method }) => {
      if (method !== "GET" || url.pathname !== "/rest/v1/transactions" || url.searchParams.get("select") !== "id,updated_at" || url.searchParams.get("household_id") !== `eq.${T.id}`) return null;
      const rows = Array.from({ length: 20 }, (_, i) => ({ id: `mark-${i}`, updated_at: "2026-11-30T00:00:00.000Z" }));
      return new Response(JSON.stringify(rows), { status: 206, headers: { "content-type": "application/json", "content-range": "0-19/50000" } });
    });
    let tooBig;
    try { tooBig = await get(fx, `/admin/households/backup.csv?household_id=${T.id}`, A); } finally { markTooBig(); }
    eq(tooBig.location, `/admin/households/${T.id}?err=backup_too_large`, "3 기록이 4만 건을 넘으면 CSV 를 만들지 않는다");
    const tooBigPage = await get(fx, tooBig.location, A);
    ok(tooBigPage.text.includes("백업센터에서 연도별 백업(JSON)으로 나눠 받아 주세요") && tooBigPage.text.includes(`href="/backup?household_id=${T.id}"`), "3 CSV 가 너무 크면 백업센터의 연도별 백업을 알리고 그 길을 둔다");
    // 이름이 빈 가계부는 이름 대신 id 앞 8자리를 적어 지운다(‘삭제’ 는 아무 가계부에나 맞는 글이라 받지 않는다).
    const blank = await get(fx, `/admin/households/${NONAME.id}`, A);
    ok(blank.status === 200 && blank.text.includes(`id 앞 8자리(<b class="adcMono">${NONAME.id.slice(0, 8)}</b>)`), "3 이름 없는 가계부의 지우기 안내는 id 앞 8자리");
  });

  await section("3 이어진 단톡방 수(봇의 기준)", async () => {
    // 기대값은 봇이 방 하나의 가계부를 고르는 함수(getLinkedKakaoGroupHousehold)를 방마다 불러 센다(Codex 재검토 P2 #25 — 예전 셈은 줄에 group_key 가
    // 빠진 호환 꼴 줄을 읽지 못해, 그 줄로 이 가계부에 오는 방을 빼거나 옛 연결표로 잘못 셌다).
    const roomKeys = ["rc-g1", "rc-g2", "rc-g4", "rc-g5", "rc-g6", "rc-g7", "rc-g8", "rc-g9"];
    const botRooms = new Map([[RC.id, []], [homes[5].id, []]]);
    for (const key of roomKeys) {
      let linked = null;
      try { linked = await getLinkedKakaoGroupHousehold(fx.env, key); } catch (_) { linked = null; }
      if (botRooms.has(linked?.id)) botRooms.get(linked.id).push(key);
    }
    eq(botRooms.get(RC.id).join(","), "rc-g1,rc-g2,rc-g4,rc-g6,rc-g7", "3 (픽스처) 봇이 RC 로 보내는 방: 새 줄 rc-g1·rc-g2, 옛 연결표에만 rc-g4, group_key 빠진 줄 rc-g6·rc-g7(rc-g5·rc-g8 은 새 줄이 다른 가계부, rc-g9 는 읽을 수 없는 줄)");
    eq(botRooms.get(homes[5].id).join(","), "rc-g5,rc-g8", "3 (픽스처) 봇이 다른 가계부로 보내는 방: rc-g5·rc-g8(group_key 빠진 줄)");
    const page = await get(fx, `/admin/households/${RC.id}`, A);
    ok(page.text.includes(`<dt>이어진 단톡방</dt><dd>${botRooms.get(RC.id).length}곳</dd>`), `3 상세의 이어진 단톡방 수 = 봇이 그 가계부로 보내는 방 수(${botRooms.get(RC.id).length}곳 — 새 줄 먼저 · group_key 빠진 줄도 · 읽을 수 없는 줄의 방은 어디로도 · 옛 연결표는 새 줄 없는 방만)`);
    const other = await get(fx, `/admin/households/${homes[5].id}`, A);
    ok(other.text.includes(`<dt>이어진 단톡방</dt><dd>${botRooms.get(homes[5].id).length}곳</dd>`), `3 group_key 빠진 줄이 가리키는 다른 가계부도 봇과 같게 센다(${botRooms.get(homes[5].id).length}곳)`);
    const huge = await get(fx, `/admin/households/${HUGE.id}`, A);
    ok(huge.text.includes("<dt>이어진 단톡방</dt><dd>20곳</dd>"), "3 이어진 단톡방 20곳");
  });

  await section("3 참여자 1,200명인 방", async () => {
    const shown = await counted(() => get(fx, `/admin/households/${BIG.id}`, A));
    eq(shown.status, 200, "3 큰 방 상세 열림");
    ok(shown.text.includes("<h2>참여자 1,200명</h2>"), "3 참여자 수는 정확한 수(1,200명 — 1,000줄 상한에 잘리지 않음)");
    ok(shown.text.includes("앞 100명과 소유자·승인 대기만 보여요"), "3 잘라 그린 명단은 그렇다고 적는다");
    ok(shown.text.includes(`/admin/users/${OBIG}`) && shown.text.includes("<dt>소유자</dt><dd>큰방주인"), "3 참여 순서 1,200번째(1,000명 밖) 소유자가 보인다");
    ok(shown.text.includes(`/admin/users/${PD}`) && shown.text.includes('name="role" value="member"/><button class="adcBtn small primary" type="submit">승인'), "3 1,000명 밖의 승인 대기도 보이고 승인할 수 있다");
    callCounts.big = shown.calls;
    ok(shown.calls <= 20, `3 큰 방 상세 DB 호출 ${shown.calls}번 ≤ 20`);
    // 1,000명 밖의 소유자도 잠그고 내린다(예전에는 참여 줄을 한 번에 읽어 1,000줄에서 잘려 소유자가 둘 남았다).
    const target = bigMembers[5];
    const moved = await send(fx, "/admin/households/owner", { household_id: BIG.id, user_id: target }, A);
    eq(moved.location, `/admin/households/${BIG.id}?msg=owner_changed`, "3 큰 방 소유자 바꾸기");
    eq(owners(BIG.id).join(), target, "3 큰 방의 소유자는 정확히 한 명(1,000명 밖의 전 소유자도 내렸다)");
    eq(roleOf(BIG.id, OBIG), "admin", "3 1,000명 밖의 전 소유자는 관리자");
    // 1,000명 밖의 차단된 사람은 회원 번호로 다시 들이지 않는다(대상 줄을 직접 읽는다).
    const confirm = await get(fx, `/admin/households/add-member?household_id=${BIG.id}&member_code=${codes.get(BL)}&role=member`, A);
    ok(confirm.status === 200 && confirm.text.includes(ADMIN_TEXT.blocked) && !confirm.text.includes('<form method="post" action="/admin/households/add-member"'), "3 확인 화면이 1,000명 밖의 차단을 알리고 넣는 단추를 두지 않는다");
    const forced = await send(fx, "/admin/households/add-member", { household_id: BIG.id, user_id: BL, member_code: codes.get(BL), role: "member" }, A);
    ok(forced.location.includes("err=admin_member_blocked") && roleOf(BIG.id, BL) === "blocked", `3 1,000명 밖의 차단된 사람은 넣지 않는다 (${forced.location})`);
  });

  await section("3 소유자 20명·승인 대기 50명", async () => {
    // 정확히 20명·50명이면 ‘넘었다’ 고 하지 않는다 — 보이는 수보다 한 줄 더 읽어 가른다(Codex 재검토 P3 #1). 사람은 오래전 가입(회원 번호 훑기의 최근 500명 밖).
    const addCapMembers = (role, count, tag) => {
      for (let j = 0; j < count; j += 1) {
        const uid = uuidOf(`cap-${tag}-${j}`);
        db.users.push({ id: uid, kakao_user_key: `kakao_login:cap-${tag}-${j}`, nickname: `${tag}${j}`, created_at: "2026-05-01T00:00:00.000Z" });
        db.household_members.push({ household_id: CAP.id, user_id: uid, role, created_at: new Date(Date.parse("2026-11-01T00:00:00.000Z") + j * 60000).toISOString() });
      }
    };
    addCapMembers("owner", 19, "capowner");
    addCapMembers("pending", 50, "cappending");
    eq(`${owners(CAP.id).length}/${membersOf(CAP.id).filter((m) => m.role === "pending").length}`, "20/50", "3 (장면) 소유자 20명·승인 대기 50명");
    const exact = await get(fx, `/admin/households/${CAP.id}`, A);
    ok(exact.status === 200 && !exact.text.includes("소유자가 20명을 넘어") && !exact.text.includes("승인 대기가 50명을 넘어"), "3 소유자 정확히 20명·승인 대기 정확히 50명이면 ‘넘었다’ 고 하지 않는다");
    addCapMembers("owner", 1, "capowner-more");
    addCapMembers("pending", 1, "cappending-more");
    const over = await get(fx, `/admin/households/${CAP.id}`, A);
    ok(over.text.includes("소유자가 20명을 넘어 앞 20명만 보여요.") && over.text.includes("승인 대기가 50명을 넘어 앞 50명만 보여요."), "3 21명·51명이면 넘었다고 알린다");
    db.household_members = db.household_members.filter((m) => !(m.household_id === CAP.id && m.user_id !== CAP.owner));
  });

  await section("4 찾기", async () => {
    const go = async (q) => counted(() => follow(fx, `/admin/find?q=${encodeURIComponent(q)}`, A));
    const pastedUrl = `https://malhaebook.com/my/settings?household_id=${T.id}&month=2026-12&botUserKey=${SECRET_WORDS[0]}&botGroupKey=${SECRET_WORDS[1]}`;
    const byUrl = await go(pastedUrl);
    eq(byUrl.hops[1], `/admin/find?q=${T.id}&from=url`, "4 주소 꼴 글은 uuid·회원 번호만 남긴 찾기 주소로 다시 보낸다");
    eq(byUrl.location, `/admin/households/${T.id}`, "4 붙여 넣은 주소(household_id=) → 그 가계부");
    const byRoom = await go(`malhaebook.com/my?room=${T.id}`);
    eq(byRoom.location, `/admin/households/${T.id}`, "4 /my?room= 주소 → 그 가계부");
    // 찾기 칸은 POST — 붙여 넣은 원문(채팅 키)이 주소창·브라우저 기록·결과 화면·로그인 복귀 주소에 남지 않는다(Codex 처음 검토 P1).
    const posted = await send(fx, "/admin/find", { q: pastedUrl }, A);
    eq(posted.location, `/admin/find?q=${T.id}&from=url`, "4 찾기 POST 는 허용한 식별자만 남긴 주소로");
    const two = await send(fx, "/admin/find", { q: `${pastedUrl} https://malhaebook.com/my?room=${NAMED.id}&botUserKey=${SECRET_WORDS[0]}` }, A);
    const twoPage = await get(fx, two.location, A);
    ok(twoPage.status === 200 && linkIds(tableOf(twoPage.text), "/admin/households").length === 2, `4 두 가계부 주소 → 결과 화면 (${two.location})`);
    ok(![posted.location, two.location, twoPage.text].some((text) => SECRET_WORDS.some((word) => text.includes(word))), "4 채팅 키는 넘김 주소·결과 화면(찾기 칸 포함)에 없다");
    ok(twoPage.text.includes(`value="${T.id} ${NAMED.id}"`), "4 찾기 칸에는 줄인 글만");
    const noId = await send(fx, "/admin/find", { q: `https://malhaebook.com/my?botUserKey=${SECRET_WORDS[0]}` }, A);
    eq(noId.location, "/admin/find?err=admin_find_url_no_id", "4 id 없는 주소는 안내만(채팅 키로는 찾지 않는다)");
    // 주소에서는 허용한 칸(가계부·방·사용자 id 의 uuid 전체, 회원 번호)만 읽는다 — 다른 칸·채팅 키 칸의 값은 uuid 꼴이어도 옮기지 않는다(Codex 재검토 P1 #9:
    // 예전에는 원문 어디서나 uuid 꼴을 뽑았다).
    const decoy = uuidOf("decoy-value-not-an-id");
    const fieldOnly = await send(fx, "/admin/find", { q: `https://malhaebook.com/my?ref=${decoy}&household_id=${T.id}&botUserKey=${decoy}` }, A);
    eq(fieldOnly.location, `/admin/find?q=${T.id}&from=url`, "4 주소의 허용한 칸만 읽는다(ref·botUserKey 칸의 uuid 꼴 값은 옮기지 않는다)");
    const keyUuid = await send(fx, "/admin/find", { q: `https://malhaebook.com/my?botUserKey=${decoy}` }, A);
    eq(keyUuid.location, "/admin/find?err=admin_find_url_no_id", "4 채팅 키 칸의 값이 uuid 꼴이어도 찾지 않는다");
    const labelled = await send(fx, "/admin/find", { q: `botUserKey: ${decoy}` }, A);
    eq(labelled.location, "/admin/find?err=admin_find_url_no_id", "4 ‘botUserKey: <값>’ 처럼 채팅 키 이름 뒤에 붙은 값도 옮기지 않는다");
    const adminPath = await send(fx, "/admin/find", { q: `https://malhaebook.com/admin/households/${T.id}?botGroupKey=${decoy}` }, A);
    eq(adminPath.location, `/admin/find?q=${T.id}&from=url`, "4 관리 화면 주소는 경로의 id 만 읽는다");
    // 로그인 복귀 주소도 경로마다 허용한 칸만 새로 만든다 — 이름 자체가 민감한 칸은 값이 평범해도 남기지 않는다(Codex 재검토 P1 #9). 라우터가 먼저 떼는
    // 카카오 값 이름(botUserKey·appUserId·botGroupKey 그대로의 글자)이 아닌 것으로 본다: 대소문자가 다른 BotUserKey·plusfriendUserKey·kakao_user_key·모르는 칸.
    for (const cookie of ["", U]) {
      const listBack = await get(fx, `/admin/households?id=${T.id}&BotUserKey=PLAINVALUE&plusfriendUserKey=PLAINVALUE&page=2`, cookie);
      eq(returnToOf(listBack.location), `/admin/households?id=${T.id}&page=2`, `4 목록 주소의 로그인 복귀 주소는 허용한 칸만(${cookie ? "사용자 세션" : "로그인 없음"})`);
      const detailBack = await get(fx, `/admin/households/${T.id}?msg=owner_changed&kakao_user_key=PLAINVALUE&ref=${decoy}`, cookie);
      eq(returnToOf(detailBack.location), `/admin/households/${T.id}?msg=owner_changed`, `4 상세 주소의 로그인 복귀 주소는 id·안내 코드만(${cookie ? "사용자 세션" : "로그인 없음"})`);
      const findBack = await get(fx, `/admin/find?q=${encodeURIComponent(`https://malhaebook.com/my?ref=${decoy}&household_id=${T.id}`)}&BOTUSERKEY=PLAINVALUE`, cookie);
      eq(returnToOf(findBack.location), `/admin/find?q=${T.id}&from=url`, `4 찾기 주소의 로그인 복귀 주소는 허용한 칸의 id 만(${cookie ? "사용자 세션" : "로그인 없음"})`);
      const otherBack = await get(fx, `/admin/users/${SECRET_WORDS[0]}?plusfriendUserKey=${SECRET_WORDS[1]}`, cookie);
      eq(returnToOf(otherBack.location), "/admin/users", `4 꼴이 아닌 사용자 주소의 로그인 복귀 주소는 목록으로(${cookie ? "사용자 세션" : "로그인 없음"})`);
    }
    for (const cookie of ["", U]) {
      const loginReturn = await get(fx, `/admin/find?q=${encodeURIComponent(pastedUrl)}`, cookie);
      ok(loginReturn.status === 303 && loginReturn.location.startsWith("/admin-view") && !SECRET_WORDS.some((word) => decodeURIComponent(loginReturn.location).includes(word)), `4 로그인 복귀 주소에 채팅 키가 없다(${cookie ? "사용자 세션" : "로그인 없음"}) (${loginReturn.location.slice(0, 120)})`);
      const listReturn = await get(fx, `/admin/households?name=${encodeURIComponent(pastedUrl)}`, cookie);
      ok(listReturn.status === 303 && !SECRET_WORDS.some((word) => decodeURIComponent(listReturn.location).includes(word)), "4 목록 이름 칸의 주소도 로그인 복귀 주소에 남지 않는다");
      const idReturn = await get(fx, `/admin/households?id=${encodeURIComponent(pastedUrl)}&page=2`, cookie);
      ok(idReturn.status === 303 && idReturn.location.startsWith("/admin-view") && !SECRET_WORDS.some((word) => decodeURIComponent(decodeURIComponent(idReturn.location)).includes(word)) && decodeURIComponent(idReturn.location).includes("page=2"), `4 ?id= 칸의 주소도 로그인 복귀 주소에 남지 않는다(다른 칸은 그대로) (${idReturn.location.slice(0, 120)})`);
    }
    const byId = await go(T.id);
    eq(byId.location, `/admin/households/${T.id}`, "4 id 전체 → 그 가계부");
    const prefix = T.id.slice(0, 8);
    const clash = [...db.households, ...db.users].filter((row) => String(row.id).startsWith(prefix)).length;
    eq(clash, 1, "4 (픽스처) 앞 8자리가 하나뿐");
    const byPrefix = await go(prefix);
    eq(byPrefix.location, `/admin/households/${T.id}`, "4 앞 8자리 → 그 가계부(앞자리 범위)");
    // 바로 옆 id(앞 8자리 다음 값)는 범위 밖 — 앞자리를 0·f 로 채운 두 값 사이만 읽는다.
    const nextPrefix = (parseInt(prefix, 16) + 1).toString(16).padStart(8, "0");
    const neighbourId = `${nextPrefix}${uuidOf("neighbour").slice(8)}`;
    db.households.push({ id: neighbourId, name: "옆 가계부", invite_code: "NEXT0001", created_at: "2025-01-01T00:00:00.000Z" });
    const stillOne = await go(prefix);
    eq(stillOne.location, `/admin/households/${T.id}`, "4 앞자리 범위는 바로 옆 id 를 넣지 않는다");
    db.households = db.households.filter((h) => h.id !== neighbourId);
    const byCode = await go(codes.get(X));
    eq(byCode.location, `/admin/users/${X}`, "4 회원 번호 → 그 사람");
    const byLooseCode = await go(codes.get(X).toLowerCase().replace(/-/g, " "));
    eq(byLooseCode.location, `/admin/users/${X}`, "4 소문자·띄어 쓴 회원 번호도");
    // 번호가 겹치면(40비트) 둘 다 보이고 바로 넘어가지 않는다(Codex 처음 검토 P1).
    eq(codes.get(CA), codes.get(CB), "4 (픽스처) 두 사람의 회원 번호가 같다");
    const twin = await go(codes.get(CA));
    ok(twin.status === 200 && twin.text.includes(`/admin/users/${CA}`) && twin.text.includes(`/admin/users/${CB}`) && twin.text.includes("맞는 사람이 둘 이상"), "4 겹친 회원 번호는 두 사람과 안내");
    const twinUser = await get(fx, `/admin/users/${codes.get(CA)}`, A);
    eq(twinUser.location, `/admin/find?q=${codes.get(CA)}`, "4 /admin/users/<겹친 번호> 는 찾기 결과로");
    const nobody = await go("MB-ZZZZ-ZZZZ");
    ok(nobody.status === 200 && nobody.text.includes("‘내 계정·보안’ 화면을 연 뒤이거나 최근 가입한 500명 안일 때만"), "4 없는 회원 번호는 찾을 수 있는 조건을 사실대로 알린다");
    const byInvite = await go("INV01234");
    eq(byInvite.location, `/admin/households/${NAMED.id}`, "4 초대코드 → 그 가계부");
    const byName = await go("한달살이");
    eq(byName.location, `/admin/households/${NAMED.id}`, "4 이름 일부(하나) → 그 가계부");
    const byUnderscore = await go("a_b");
    eq(byUnderscore.location, `/admin/households/${UNDERSCORE}`, "4 이름의 ‘_’ 는 글자(‘axb 모임’ 은 안 걸린다)");
    const byUser = await go("웹계정민지");
    eq(byUser.location, `/admin/users/${X}`, "4 사용자 이름 → 그 사람");
    const byLogin = await go("Minji.Web01");
    eq(byLogin.location, `/admin/users/${X}`, "4 로그인 이름 → 그 사람");
    const bySpacedLogin = await go("  민지   웹 ");
    eq(bySpacedLogin.location, `/admin/users/${B}`, "4 한글·띄어쓰기 로그인 이름(가입과 같은 정규화)");
    const byCodeLikeLogin = await go("MB-2345-6789");
    eq(byCodeLikeLogin.location, `/admin/users/${Y}`, "4 회원 번호 꼴 로그인 이름도 로그인 이름으로 찾는다");
    // 보통 낱말(‘chatmonkey’ — 예전 주소 판별은 ‘chat…key’ 를 채팅 키 이름으로 보고 버렸다)은 로그인 이름으로 정확히 찾는다(Codex 재검토 P2 #21).
    const CM = uuidOf("person-chatmonkey");
    db.users.push({ id: CM, kakao_user_key: "kakao_login:chatmonkey", nickname: "원숭이", created_at: "2026-05-03T00:00:00.000Z" });
    db.accountbook_user_identities.push({ user_id: CM, provider: "local", provider_subject: "chatmonkey", created_at: "2026-05-03T00:00:00.000Z" });
    const byWordLogin = await go("chatmonkey");
    eq(byWordLogin.location, `/admin/users/${CM}`, "4 ‘chatmonkey’ 같은 보통 낱말은 로그인 이름으로 찾는다(주소 꼴로 보지 않는다)");
    const byWordPost = await send(fx, "/admin/find", { q: "chatmonkey" }, A);
    eq(byWordPost.location, "/admin/find?q=chatmonkey", "4 찾기 POST 도 보통 낱말은 그대로 넘긴다");
    // 붙여 넣은 글은 어떤 판별보다 먼저 2,000자로 자른다 — 그 뒤의 글은 읽지 않는다(Codex 재검토 P2 #21·#9).
    const padded = await send(fx, "/admin/find", { q: `${"가".repeat(2000)} https://malhaebook.com/my?room=${T.id}` }, A);
    ok(padded.status === 303 && !padded.location.includes(T.id) && !padded.location.includes("from=url"), `4 2,000자 뒤에 붙은 주소는 읽지 않는다 (${padded.location.slice(0, 60)})`);
    // 긴 글도 빨리 답한다(예전 주소 판별 정규식은 같은 낱말이 이어진 글을 자리마다 다시 훑어 12만 자에 2초 가까이 걸렸다).
    const longText = "chat".repeat(30000);
    for (const [label, task] of [["찾기 POST", () => send(fx, "/admin/find", { q: longText }, A)], ["찾기 GET", () => get(fx, `/admin/find?q=${longText}`, A)], ["목록 이름 칸", () => get(fx, `/admin/households?name=${longText}`, A)], ["거르기 POST", () => send(fx, "/admin/households", { name: longText }, A)]]) {
      const started = performance.now();
      const shown = await task();
      const ms = Math.round(performance.now() - started);
      ok(shown.status < 500 && ms < 1000, `4 12만 자 글의 ${label}도 빨리 답한다 (${shown.status} · ${ms}ms < 1000)`);
    }
    const many = await go("공동 가계부");
    ok(many.status === 200 && linkIds(tableOf(many.text), "/admin/households").length === 20 && many.text.includes("앞 20곳만"), "4 이름이 같은 가계부가 많으면 목록(앞 20곳)");
    ok(/MB-[0-9A-Z]{4}-[0-9A-Z]{4}/.test(tableOf(many.text)) && tableOf(many.text).includes("1명</td>"), "4 같은 이름 가계부들은 소유자 회원 번호·참여자 수로 가른다");
    const all = [byUrl, byId, byPrefix, byCode, byInvite, byName, byLogin, many, twin];
    callCounts.find = Math.max(...all.map((r) => r.calls));
    ok(all.every((r) => r.calls <= 16), `4 찾기 DB 호출 ≤ 16 (넘김 포함 — ${all.map((r) => r.calls).join("·")})`);
    const nothing = await go("없는-가계부-이름-zz");
    ok(nothing.status === 200 && nothing.text.includes("찾지 못했어요"), "4 없으면 찾는 법 안내");
    const userByCode = await get(fx, `/admin/users/${codes.get(X)}`, A);
    eq(userByCode.location, `/admin/users/${X}`, "4 /admin/users/<회원 번호> → 그 사람 주소");
    const userPage = await get(fx, `/admin/users/${X}`, A);
    ok(userPage.status === 200 && userPage.text.includes(codes.get(X)) && userPage.text.includes("로그인 이름 minji.web01") && userPage.text.includes("카카오 로그인"), "4 사용자 상세 — 회원 번호·로그인 수단");
    const chatOwner = await get(fx, `/admin/users/${homes[0].owner}`, A);
    ok(chatOwner.status === 200 && chatOwner.text.includes("카톡 채팅 키") && !chatOwner.text.includes(db.users.find((u) => u.id === homes[0].owner).kakao_user_key), "4 채팅 키는 가려서");
    ok(chatOwner.text.includes(`/admin/households/${homes[0].id}`), "4 사용자 상세에 참여한 가계부 링크");
    // 사용자 상세의 가계부 수는 정확한 수, 표는 최근 200곳(Codex 처음 검토 P2 — 예전에는 그린 줄 수를 전체 수로 보였다).
    for (let k = 0; k < 250; k += 1) db.household_members.push({ household_id: homes[k].id, user_id: M, role: "member", created_at: new Date(Date.parse("2026-10-01T00:00:00.000Z") + k * 60000).toISOString() });
    const busy = await counted(() => get(fx, `/admin/users/${M}`, A));
    const busyCount = membersOf(ROLE.id).some((m) => m.user_id === M) ? 251 : 250;
    ok(busy.text.includes(`참여한 가계부 ${busyCount}곳</h2>`) && busy.text.includes("최근 참여한 200곳만 보여요"), `4 사용자 상세의 가계부 수(${busyCount}곳)와 그린 줄(200곳)을 가른다`);
    ok(busy.calls <= 10, `4 사용자 상세 DB 호출 ${busy.calls}번 ≤ 10`);
    db.household_members = db.household_members.filter((m) => !(m.user_id === M && homes.slice(0, 250).some((h) => h.id === m.household_id)));
  });

  await section("5 소유자 바꾸기", async () => {
    const pending = await send(fx, "/admin/households/owner", { household_id: OWN1.id, user_id: P }, A);
    ok(pending.location.includes("err=admin_owner_target_invalid") && owners(OWN1.id).join() === OWN1.owner, "5 승인 대기는 소유자로 고를 수 없다");
    const moved = await traced(() => send(fx, "/admin/households/owner", { household_id: OWN1.id, user_id: B }, A));
    eq(moved.location, `/admin/households/${OWN1.id}?msg=owner_changed`, "5 소유자 바꾸기 → 상세로");
    eq(owners(OWN1.id).join(), B, "5 소유자는 정확히 한 명(새 소유자)");
    eq(roleOf(OWN1.id, OWN1.owner), "admin", "5 전 소유자는 관리자");
    ok(insideHouseholdLock(moved.events, OWN1.id, `log:${OWN1.id}`), `5 처리 기록은 그 가계부 잠금 안에서 쓴다 (${moved.events.join(" ")})`);
    const twin = await send(fx, "/admin/households/owner", { household_id: OWN2.id, user_id: B }, A);
    ok(twin.location.endsWith("msg=owner_changed") && owners(OWN2.id).join() === B && roleOf(OWN2.id, C) === "admin" && roleOf(OWN2.id, OWN2.owner) === "admin", "5 소유자가 둘이던 가계부도 한 명으로");
    const log = logsOf(OWN1.id);
    ok(log.length === 1 && log[0].action === "owner" && log[0].target === B && Object.keys(log[0]).every((k) => ["at", "action", "target", "role"].includes(k)), "5 처리 기록 한 줄(값은 시각·한 일·대상 id·역할만)");
    const page = await get(fx, `/admin/households/${OWN1.id}?msg=owner_changed`, A);
    ok(page.text.includes("소유자를 바꿨어요") && page.text.includes("소유자 바꿈"), "5 상세에 결과 안내·처리 기록");
  });

  await section("5 소유자 바꾸기 — 내리기 실패", async () => {
    // 새 소유자를 올린 뒤 전 소유자를 내리지 못하면 바꾼 것을 되돌린다(저장소에 한 번짜리 옮기기가 없다 — Codex 처음 검토 P1). 여기서는 반영되지 않은 것이
    // 분명한 실패(409)다 — 결과를 모르는 실패(503·시한)는 아래 ‘결과를 모르는 쓰기’ 장면.
    const demoteFails = intercept(({ url, method }) => (method === "PATCH" && url.pathname === "/rest/v1/household_members" && url.searchParams.get("user_id") === `eq.${OWN3.owner}` && url.searchParams.get("role") === "eq.owner" ? failure(409) : null));
    let back;
    try { back = await send(fx, "/admin/households/owner", { household_id: OWN3.id, user_id: R1 }, A); } finally { demoteFails(); }
    ok(back.location.includes("err=owner_transfer_rolled_back"), `5 내리기 실패 → 되돌렸다고 알림 (${back.location})`);
    eq(owners(OWN3.id).join(), OWN3.owner, "5 되돌린 뒤 소유자는 원래 한 명");
    eq(roleOf(OWN3.id, R1), "member", "5 올렸던 사람은 원래 역할로");
    eq(logsOf(OWN3.id).length, 0, "5 바뀐 것이 없으면 처리 기록도 없다(처리기의 실제 결과로 쓴다)");
    // 되돌리기도 실패하면 소유자가 둘 — ‘끝나지 않음’ 으로 알리고 기록, 상세에서 남길 한 명을 고르면 정리된다.
    const bothFail = intercept(({ url, method }) => (method === "PATCH" && url.pathname === "/rest/v1/household_members" && url.searchParams.get("role") === "eq.owner" && [`eq.${OWN4.owner}`, `eq.${R2}`].includes(url.searchParams.get("user_id")) && bodyOf({ body: "{}" }) ? failure(409) : null));
    let partial;
    try { partial = await send(fx, "/admin/households/owner", { household_id: OWN4.id, user_id: R2 }, A); } finally { bothFail(); }
    ok(partial.location.includes("err=owner_transfer_partial"), `5 되돌리지도 못하면 ‘끝나지 않음’ (${partial.location})`);
    eq(owners(OWN4.id).join(), [OWN4.owner, R2].sort().join(), "5 (장면) 소유자가 둘 남았다");
    ok(logsOf(OWN4.id).some((row) => row.action === "owner_partial" && row.target === R2), "5 끝나지 않은 바꾸기도 처리 기록에 남는다");
    const detail = await get(fx, `/admin/households/${OWN4.id}?err=owner_transfer_partial`, A);
    ok(detail.text.includes("소유자가 2명이에요") && detail.text.includes(`<option value="${OWN4.owner}">`) && detail.text.includes("지금 소유자") && detail.text.includes("이 사람만 소유자로"), "5 상세가 소유자 둘을 알리고 지금 소유자도 고르게 한다");
    const settle = await send(fx, "/admin/households/owner", { household_id: OWN4.id, user_id: OWN4.owner }, A);
    ok(settle.location.endsWith("msg=owner_changed") && owners(OWN4.id).join() === OWN4.owner && roleOf(OWN4.id, R2) === "admin", "5 남길 한 명을 고르면 소유자는 그 한 명, 다른 소유자는 관리자");
    // 올리기·내리기는 됐는데 마지막에 다시 읽은 소유자가 그 한 명이 아니면(잠금을 잡지 않는 길이 그 사이 소유자를 더한 장면) ‘끝나지 않음’ 으로 알리고 기록한다.
    let sneaked = false;
    const sneak = intercept(({ url, method }) => {
      if (!sneaked && method === "PATCH" && url.pathname === "/rest/v1/household_members" && url.searchParams.get("user_id") === `eq.${OWN3.owner}` && url.searchParams.get("role") === "eq.owner") {
        sneaked = true;
        db.household_members.push({ household_id: OWN3.id, user_id: C, role: "owner", created_at: "2026-11-30T04:00:00.000Z" });
      }
      return null;
    });
    let after;
    try { after = await send(fx, "/admin/households/owner", { household_id: OWN3.id, user_id: R1 }, A); } finally { sneak(); }
    ok(sneaked && after.location.includes("err=owner_transfer_partial") && !after.location.includes("log=missed"), `5 마지막 확인에서 소유자가 여럿이면 ‘끝나지 않음’ (${after.location})`);
    eq(owners(OWN3.id).join(), [R1, C].sort().join(), "5 (장면) 새 소유자와 끼어든 소유자가 남았다");
    ok(logsOf(OWN3.id).some((row) => row.action === "owner_partial" && row.target === R1), "5 바뀐 것이 있으니 ‘끝나지 않음’ 으로 처리 기록에 남는다");
    const settle3 = await send(fx, "/admin/households/owner", { household_id: OWN3.id, user_id: R1 }, A);
    ok(settle3.location.endsWith("msg=owner_changed") && owners(OWN3.id).join() === R1 && roleOf(OWN3.id, C) === "admin", "5 다시 고르면 소유자는 그 한 명");
    // 잠금 밖에서 읽은 소유자와 잠금 안의 소유자가 다르면(그 사이 소유자가 생김 — 그 사람의 계정 잠금은 잡지 않았다) 아무것도 바꾸지 않고 다시 하게 한다.
    const SNEAK = uuidOf("sneaky-owner");
    let planted = false;
    const plant = intercept(({ url, method, init }) => {
      if (!planted && method === "POST" && url.pathname === "/rest/v1/rpc/accountbook_claim_operation" && bodyOf(init).p_key === `household-settings-rmw:${OWN3.id}`) {
        planted = true;
        db.household_members.push({ household_id: OWN3.id, user_id: SNEAK, role: "owner", created_at: "2026-11-30T05:00:00.000Z" });
      }
      return null;
    });
    let retry;
    try { retry = await send(fx, "/admin/households/owner", { household_id: OWN3.id, user_id: C }, A); } finally { plant(); }
    ok(planted && retry.location.includes("err=admin_owner_retry") && roleOf(OWN3.id, C) === "admin" && owners(OWN3.id).join() === [R1, SNEAK].sort().join(), `5 잠금 사이 소유자가 바뀌면 바꾸지 않고 다시 하게 한다 (${retry.location})`);
    db.household_members = db.household_members.filter((m) => !(m.household_id === OWN3.id && m.user_id === SNEAK));
  });

  await section("5 소유자 바꾸기 — 결과를 모르는 쓰기", async () => {
    // 저장소 쓰기는 응답이 끊기거나(5xx·시한) 늦게 반영될 수 있다(Codex 재검토 P1·P2 #2). 소유자가 0명이 되는 길이 없어야 하고, 둘이 남으면 알리고 기록한다.
    // 사람은 오래전 가입(회원 번호 훑기의 최근 500명을 밀어내지 않게).
    const memberOf = (home, label) => {
      const uid = uuidOf(`owner-case-${label}`);
      db.users.push({ id: uid, kakao_user_key: `kakao_login:owner-case-${label}`, nickname: `양도${label}`, created_at: "2026-05-02T00:00:00.000Z" });
      db.household_members.push({ household_id: home.id, user_id: uid, role: "member", created_at: "2026-11-22T06:00:00.000Z" });
      return uid;
    };
    const isPatch = (url, method, uid, from) => method === "PATCH" && url.pathname === "/rest/v1/household_members" && url.searchParams.get("user_id") === `eq.${uid}` && url.searchParams.get("role") === `eq.${from}`;
    const transfer = async (home, uid, handler) => {
      const restore = intercept(handler);
      try { return await send(fx, "/admin/households/owner", { household_id: home.id, user_id: uid }, A); } finally { restore(); }
    };
    // ① 내리기는 반영됐는데 응답만 잃었다: 다시 읽어 반영된 것을 확인하고 끝까지 간다(예전에는 실패로 보고 새 소유자까지 내려 소유자가 0명이 됐다).
    const N1 = memberOf(OU1, "n1");
    const lost = await transfer(OU1, N1, async ({ url, method, forward }) => {
      if (!isPatch(url, method, OU1.owner, "owner")) return null;
      await forward();
      return failure(503);
    });
    eq(lost.location, `/admin/households/${OU1.id}?msg=owner_changed`, "5 내리기 응답만 잃었으면 다시 읽어 확인하고 바꾼다");
    eq(owners(OU1.id).join(), N1, "5 응답을 잃은 내리기 뒤에도 소유자는 정확히 한 명(새 소유자)");
    eq(roleOf(OU1.id, OU1.owner), "admin", "5 응답을 잃은 내리기의 전 소유자는 관리자");
    ok(logsOf(OU1.id).some((row) => row.action === "owner" && row.target === N1), "5 끝까지 된 바꾸기로 기록");
    // ② 내리기 응답을 잃고 다시 읽기도 한 번 실패했다(결과 모름): 잠금 안에서 원래 소유자를 다시 읽어 내려가 있으면 다시 올리고, 원래 소유자 한 명이 소유자인
    //    것을 확인한 뒤에만 새 소유자를 원래 역할로 내린다.
    const N2 = memberOf(OU2, "n2");
    let readFailed = false;
    const back2 = await transfer(OU2, N2, async ({ url, method, forward }) => {
      if (isPatch(url, method, OU2.owner, "owner")) { await forward(); return failure(503); }
      if (!readFailed && method === "GET" && url.pathname === "/rest/v1/household_members" && url.searchParams.get("household_id") === `eq.${OU2.id}` && url.searchParams.get("user_id") === `eq.${OU2.owner}`) { readFailed = true; return failure(503); }
      return null;
    });
    ok(readFailed && back2.location.includes("err=owner_transfer_rolled_back"), `5 내리기 결과를 모르면 잠금 안에서 다시 읽어 원래대로 (${back2.location})`);
    eq(owners(OU2.id).join(), OU2.owner, "5 원래 소유자 한 명으로 돌아왔다(내려간 전 소유자를 다시 올렸다)");
    eq(roleOf(OU2.id, N2), "member", "5 새 소유자는 원래 역할로");
    eq(logsOf(OU2.id).length, 0, "5 원래대로 돌린 바꾸기는 처리 기록이 없다");
    // ③ 내리기가 반영되지 않았는데 결과를 모른다(503 — 다시 읽어도 아직 소유자): 늦게 반영될 수 있으니 새 소유자를 내리지 않는다(내렸다가 그 내리기가 늦게
    //    반영되면 소유자가 0명이 된다). ‘결과 확인 못 함’ 으로 알리고 기록한다.
    const N3 = memberOf(OU3, "n3");
    const unknown3 = await transfer(OU3, N3, ({ url, method }) => (isPatch(url, method, OU3.owner, "owner") ? failure(503) : null));
    eq(unknown3.location, `/admin/households/${OU3.id}?err=owner_transfer_unknown`, "5 내리기 결과를 모르면 ‘결과 확인 못 함’");
    eq(owners(OU3.id).join(), [OU3.owner, N3].sort().join(), "5 (장면) 새 소유자를 내리지 않아 소유자 둘이 남았다");
    ok(logsOf(OU3.id).some((row) => row.action === "owner_unknown" && row.target === N3), "5 결과를 모르는 바꾸기도 처리 기록에 남는다");
    const unknownPage = await get(fx, unknown3.location, A);
    ok(unknownPage.text.includes("소유자 바꾸기 결과를 확인하지 못했어요") && unknownPage.text.includes("소유자 바꾸기(결과 확인 못 함)") && unknownPage.text.includes("소유자가 2명이에요"), "5 상세가 결과를 확인하지 못했다고 알리고 소유자 둘·처리 기록을 보인다");
    db.household_members.find((m) => m.household_id === OU3.id && m.user_id === OU3.owner).role = "admin";
    eq(owners(OU3.id).join(), N3, "5 그 내리기가 늦게 반영돼도 소유자가 0명이 아니다(새 소유자)");
    // ④ 마지막 확인 읽기만 실패했다: 바꾼 것은 끝났지만 확인하지 못했다고 알리고 기록한다(소유자 읽기: 잠금 밖·잠금 안·마지막 확인).
    const N4 = memberOf(OU4, "n4");
    let ownerReads = 0;
    const unverified = await transfer(OU4, N4, ({ url, method }) => {
      if (method !== "GET" || url.pathname !== "/rest/v1/household_members" || url.searchParams.get("household_id") !== `eq.${OU4.id}` || url.searchParams.get("role") !== "eq.owner" || url.searchParams.get("limit") !== "100") return null;
      ownerReads += 1;
      return ownerReads === 3 ? failure(503) : null;
    });
    eq(unverified.location, `/admin/households/${OU4.id}?err=owner_transfer_unverified`, `5 마지막 확인 읽기가 실패하면 ‘마지막 확인 못 함’ (소유자 읽기 ${ownerReads}번)`);
    eq(owners(OU4.id).join(), N4, "5 (장면) 바꾸기는 끝났다");
    ok(logsOf(OU4.id).some((row) => row.action === "owner_unverified" && row.target === N4), "5 ‘마지막 확인 못 함’ 으로 기록");
    // ⑤ 올리기 결과를 모른다: 아무도 내리지 않고 ‘결과 확인 못 함’ — 올리기가 늦게 반영돼도 소유자가 0명이 되지 않는다.
    const N5 = memberOf(OU5, "n5");
    const promoteUnknown = await transfer(OU5, N5, ({ url, method }) => (isPatch(url, method, N5, "member") ? failure(503) : null));
    eq(promoteUnknown.location, `/admin/households/${OU5.id}?err=owner_transfer_unknown`, "5 올리기 결과를 모르면 ‘결과 확인 못 함’");
    eq(`${owners(OU5.id).join()}|${roleOf(OU5.id, N5)}`, `${OU5.owner}|member`, "5 올리기 결과를 모르면 아무도 내리지 않는다");
    ok(logsOf(OU5.id).some((row) => row.action === "owner_unknown" && row.target === N5), "5 올리기 결과를 모르는 것도 기록");
    // ⑥ 잠금을 잡는 사이 소유자 집합이 바뀌면(소유자가 빠짐·대상이 소유자가 됨) 아무것도 바꾸지 않고 다시 하게 한다(Codex 재검토 P2 #2 — 예전에는 새로 생긴
    //    소유자만 봤다).
    const N6 = memberOf(OU6, "n6");
    const atClaim = (change) => {
      let done = false;
      return ({ url, method, init }) => {
        if (!done && method === "POST" && url.pathname === "/rest/v1/rpc/accountbook_claim_operation" && bodyOf(init).p_key === `household-settings-rmw:${OU6.id}`) { done = true; change(); }
        return null;
      };
    };
    const rowOf = (uid) => db.household_members.find((m) => m.household_id === OU6.id && m.user_id === uid);
    const dropped = await transfer(OU6, N6, atClaim(() => { rowOf(OU6.owner).role = "admin"; }));
    ok(dropped.location.includes("err=admin_owner_retry") && rowOf(N6).role === "member", `5 잠금 사이 소유자가 빠지면 바꾸지 않고 다시 하게 한다 (${dropped.location})`);
    rowOf(OU6.owner).role = "owner";
    const became = await transfer(OU6, N6, atClaim(() => { rowOf(N6).role = "owner"; }));
    ok(became.location.includes("err=admin_owner_retry") && rowOf(OU6.owner).role === "owner", `5 잠금 사이 대상이 소유자가 되면 바꾸지 않고 다시 하게 한다 (${became.location})`);
    rowOf(N6).role = "member";
    eq(logsOf(OU6.id).length, 0, "5 다시 하게 한 바꾸기는 처리 기록이 없다");
  });

  await section("5 회원 번호로 넣기", async () => {
    const bad = await get(fx, `/admin/households/add-member?household_id=${ADD.id}&member_code=MB-12&role=member`, A);
    ok(bad.location.includes("err=member_code_invalid"), "5 꼴이 틀린 번호");
    const unknown = await get(fx, `/admin/households/add-member?household_id=${ADD.id}&member_code=MB-ZZZZ-ZZZZ&role=member`, A);
    ok(unknown.location.includes("err=admin_member_code_not_found"), `5 없는 번호 (${unknown.location})`);
    const blocked = await get(fx, `/admin/households/add-member?household_id=${ADD.id}&member_code=${codes.get(Z)}&role=member`, A);
    ok(blocked.status === 200 && blocked.text.includes(ADMIN_TEXT.blocked) && !blocked.text.includes('<form method="post" action="/admin/households/add-member"'), "5 차단된 사람은 확인 화면에서 막는다");
    const blockedPost = await send(fx, "/admin/households/add-member", { household_id: ADD.id, user_id: Z, member_code: codes.get(Z), role: "member" }, A);
    ok(blockedPost.location.includes("err=admin_member_blocked") && roleOf(ADD.id, Z) === "blocked", "5 차단된 사람은 넣지 않는다");
    // 1단계: 사람 확인(이름·가입일·로그인 수단) — 넣지 않는다.
    const confirm = await counted(() => get(fx, `/admin/households/add-member?household_id=${ADD.id}&member_code=${codes.get(X)}&role=member`, A));
    ok(confirm.status === 200 && confirm.text.includes("웹계정민지") && confirm.text.includes("2026-11-25") && confirm.text.includes("로그인 이름 minji.web01") && confirm.text.includes(`name="user_id" value="${X}"`), "5 확인 화면에 이름·가입일·로그인 수단과 그 사람 id");
    eq(roleOf(ADD.id, X), "", "5 확인 화면만으로는 넣지 않는다");
    callCounts.confirm = confirm.calls;
    ok(confirm.calls <= 12, `5 확인 화면 DB 호출 ${confirm.calls}번 ≤ 12`);
    // 확인을 거치지 않은 POST 는 확인 화면으로, 확인한 사람과 번호가 다르면 넣지 않는다.
    // 상세 화면의 처음 입력(회원 번호 칸)도 POST 다 — 확인 화면 주소에는 다시 만든 값(가계부 id·표준 회원 번호·고른 역할)만 싣는다(Codex 재검토 P1 #9:
    // 예전 상세 폼은 GET 이라 잘못 붙여 넣은 글이 검사 전에 브라우저 기록에 남았고, 이 길은 받은 원문을 Location 에 옮겨 적었다).
    const skipped = await send(fx, "/admin/households/add-member", { household_id: ADD.id, member_code: `  ${codes.get(X).toLowerCase().replace(/-/g, " ")} `, role: "member" }, A);
    eq(skipped.location, `/admin/households/add-member?household_id=${ADD.id}&member_code=${codes.get(X)}&role=member`, "5 사람 id 없는 POST(처음 입력)는 표준 회원 번호만 실은 확인 화면 주소로");
    eq(roleOf(ADD.id, X), "", "5 처음 입력만으로는 넣지 않는다");
    const pastedCode = await send(fx, "/admin/households/add-member", { household_id: ADD.id, member_code: `https://malhaebook.com/my?botUserKey=${SECRET_WORDS[0]}`, role: "member" }, A);
    eq(pastedCode.location, `/admin/households/${ADD.id}?err=member_code_invalid`, "5 회원 번호 칸에 붙여 넣은 다른 글은 원문을 주소에 옮기지 않고 안내만");
    const badRole = await send(fx, "/admin/households/add-member", { household_id: ADD.id, member_code: codes.get(X), role: SECRET_WORDS[1] }, A);
    eq(badRole.location, `/admin/households/${ADD.id}?err=admin_role_invalid`, "5 모르는 역할도 원문을 주소에 옮기지 않는다");
    const swapped = await send(fx, "/admin/households/add-member", { household_id: ADD.id, user_id: Y, member_code: codes.get(X), role: "member" }, A);
    ok(swapped.location.includes("err=admin_member_code_mismatch") && roleOf(ADD.id, Y) === "", "5 확인한 번호와 다른 사람 id 는 넣지 않는다");
    const added = await traced(() => send(fx, "/admin/households/add-member", { household_id: ADD.id, user_id: X, member_code: codes.get(X), role: "member" }, A));
    ok(added.location.endsWith("msg=member_added") && roleOf(ADD.id, X) === "member", "5 확인한 사람을 구성원으로");
    ok(insideHouseholdLock(added.events, ADD.id, `log:${ADD.id}`), "5 넣기 처리 기록은 그 가계부 잠금 안에서");
    const again = await send(fx, "/admin/households/add-member", { household_id: ADD.id, user_id: X, member_code: codes.get(X), role: "member" }, A);
    ok(again.location.endsWith("msg=admin_member_exists"), "5 같은 역할로 다시 넣으면 그대로");
    const owner = await send(fx, "/admin/households/add-member", { household_id: ADD.id, user_id: Y, member_code: codes.get(Y), role: "owner" }, A);
    ok(owner.location.endsWith("msg=member_added") && owners(ADD.id).join() === Y && roleOf(ADD.id, ADD.owner) === "admin", "5 소유자로 넣으면 소유자는 그 한 명, 전 소유자는 관리자");
    const log = logsOf(ADD.id);
    ok(log.length === 2 && log.every((row) => row.action === "add") && log.some((row) => row.target === Y && row.role === "owner"), "5 넣기 처리 기록");
    // 겹친 번호는 POST 로도 넣지 않는다.
    const twinConfirm = await get(fx, `/admin/households/add-member?household_id=${ADD2.id}&member_code=${codes.get(CA)}&role=member`, A);
    ok(twinConfirm.location.includes("err=admin_member_code_ambiguous"), "5 겹친 번호는 확인 화면에서 멈춘다");
    const twinPost = await send(fx, "/admin/households/add-member", { household_id: ADD2.id, user_id: CA, member_code: codes.get(CA), role: "member" }, A);
    ok(twinPost.location.includes("err=admin_member_code_ambiguous") && roleOf(ADD2.id, CA) === "", "5 겹친 번호는 POST 로도 넣지 않는다");
    // 찾기로 찾을 수 없는 사람(최근 가입 500명 밖·기억 줄 없음)은 번호가 맞아도 넣지 않는다 — 같은 번호의 다른 사람이 없는지 확인할 수 없다
    // (확인 화면은 이 사람을 보여 주지 않으니 옛 화면·손으로 만든 요청이다).
    const oldUser = bigMembers[5];
    const oldCode = (await memberCodesForUsersV229121(fx.env, [oldUser])).get(oldUser);
    const unseen = await send(fx, "/admin/households/add-member", { household_id: ADD2.id, user_id: oldUser, member_code: oldCode, role: "member" }, A);
    ok(Boolean(oldCode) && unseen.location.includes("err=admin_member_code_not_found") && roleOf(ADD2.id, oldUser) === "", `5 찾기로 찾을 수 없는 사람은 번호가 맞아도 넣지 않는다 (${unseen.location})`);
    // 회원 번호 찾기의 두 자료원(기억 줄·최근 500명) 중 하나라도 읽지 못하면 권한을 주지 않는다(Codex 재검토 P1 #3 — 예전에는 기억 줄을 못 읽으면 ‘기억된
    // 사람 없음’ 으로 보고 훑기에서 찾은 한 사람에게 넣었다: 기억 줄에만 있는 같은 번호의 다른 사람을 놓친다). 찾는 범위는 그대로다.
    const cacheKey = `member_code:${codes.get(X)}`;
    const cacheDown = intercept(({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/accountbook_settings" && url.searchParams.get("key") === `eq.${cacheKey}` ? failure(503) : null));
    let cacheConfirm; let cachePost; let cacheFind; let cacheUser;
    try {
      cacheConfirm = await get(fx, `/admin/households/add-member?household_id=${ADD2.id}&member_code=${codes.get(X)}&role=member`, A);
      cachePost = await send(fx, "/admin/households/add-member", { household_id: ADD2.id, user_id: X, member_code: codes.get(X), role: "member" }, A);
      cacheFind = await get(fx, `/admin/find?q=${codes.get(X)}`, A);
      cacheUser = await get(fx, `/admin/users/${codes.get(X)}`, A);
    } finally { cacheDown(); }
    eq(cacheConfirm.location, `/admin/households/${ADD2.id}?err=member_code_lookup_failed`, "5 기억 줄을 읽지 못하면 확인 화면(넣는 단추)으로 가지 않는다");
    ok(cachePost.location.endsWith("err=member_code_lookup_failed") && roleOf(ADD2.id, X) === "", `5 기억 줄을 읽지 못하면 POST 로도 넣지 않는다 (${cachePost.location})`);
    ok(cacheFind.status === 200 && cacheFind.text.includes("같은 번호의 다른 사람이 없는지 확인할 수 없어요") && cacheFind.text.includes(`/admin/users/${X}`), "5 찾기는 찾은 사람을 보이되 넘어가지 않고 확인할 수 없다고 알린다");
    eq(cacheUser.location, `/admin/find?q=${codes.get(X)}`, "5 /admin/users/<회원 번호> 도 한 사람으로 넘어가지 않고 찾기 결과로");
    db.accountbook_settings.push({ key: cacheKey, value: "{깨진 값" });
    const badRow = await get(fx, `/admin/households/add-member?household_id=${ADD2.id}&member_code=${codes.get(X)}&role=member`, A);
    db.accountbook_settings = db.accountbook_settings.filter((row) => row.key !== cacheKey);
    eq(badRow.location, `/admin/households/${ADD2.id}?err=member_code_lookup_failed`, "5 기억 줄의 값을 읽을 수 없어도 넣는 화면으로 가지 않는다");
    const healthy = await get(fx, `/admin/households/add-member?household_id=${ADD2.id}&member_code=${codes.get(X)}&role=member`, A);
    ok(healthy.status === 200 && healthy.text.includes(`name="user_id" value="${X}"`), "5 (장면) 두 자료원을 모두 읽으면 확인 화면이 열린다");
  });

  await section("5 회원 번호로 넣기 — 그 사이 바뀐 것", async () => {
    // 넣는 사이(확인 뒤) 같은 사람의 차단 줄이 생겼으면 덮어쓰지 않는다(겹치면 건너뛰고 다시 읽어 판정 — 예전에는 merge 로 역할을 덮어썼다).
    const ok1 = await get(fx, `/admin/households/add-member?household_id=${CONF.id}&member_code=${codes.get(W)}&role=member`, A);
    ok(ok1.status === 200 && ok1.text.includes('<form method="post" action="/admin/households/add-member"'), "5 (장면) 확인 화면에서는 넣을 수 있었다");
    const race = intercept(({ url, method, init }) => {
      if (method === "POST" && url.pathname === "/rest/v1/household_members" && bodyOf(init).household_id === CONF.id && !membersOf(CONF.id).some((m) => m.user_id === W)) {
        db.household_members.push({ household_id: CONF.id, user_id: W, role: "blocked", created_at: "2026-12-03T00:00:00.000Z" });
      }
      return null;
    });
    let raced;
    try { raced = await send(fx, "/admin/households/add-member", { household_id: CONF.id, user_id: W, member_code: codes.get(W), role: "member" }, A); } finally { race(); }
    ok(raced.location.includes("err=admin_member_blocked") && roleOf(CONF.id, W) === "blocked", `5 넣는 사이 생긴 차단 줄은 덮어쓰지 않는다 (${raced.location})`);
    eq(logsOf(CONF.id).length, 0, "5 넣지 않았으면 처리 기록도 없다");
    // 확인 뒤 계정 통합(같은 사용자 잠금을 잡는다)으로 이전 계정이 됐으면 잠금 안에서 다시 읽어 넣지 않는다(Codex 처음 검토 P1).
    const merge = intercept(({ url, init }) => {
      if (url.pathname === "/rest/v1/rpc/accountbook_claim_operation" && String(bodyOf(init).p_key || "").endsWith(`:${V}`)) {
        const row = db.users.find((u) => u.id === V);
        if (row) row.kakao_user_key = `merged:${X}`;
      }
      return null;
    });
    let merged;
    try { merged = await send(fx, "/admin/households/add-member", { household_id: MRG.id, user_id: V, member_code: codes.get(V), role: "member" }, A); } finally { merge(); }
    ok(merged.location.includes("err=admin_member_merged") && roleOf(MRG.id, V) === "", `5 잠금 사이 통합된 계정은 넣지 않는다 (${merged.location})`);
    const vanish = intercept(({ url, init }) => {
      if (url.pathname === "/rest/v1/rpc/accountbook_claim_operation" && String(bodyOf(init).p_key || "").endsWith(`:${Q}`)) db.users = db.users.filter((u) => u.id !== Q);
      return null;
    });
    let gone;
    try { gone = await send(fx, "/admin/households/add-member", { household_id: GONE.id, user_id: Q, member_code: codes.get(Q), role: "member" }, A); } finally { vanish(); }
    ok(gone.location.includes("err=admin_member_user_missing") && roleOf(GONE.id, Q) === "", `5 잠금 사이 사라진 계정은 넣지 않는다 (${gone.location})`);
  });

  await section("5 소유자로 넣다 멈춤(넣기 전 상태로)", async () => {
    // 회원 번호로 소유자를 넣다 소유자 옮기기가 되지 않으면 넣기 전 상태(참여 안 함·승인 대기)로 돌리고, 안내는 실제 상태와 같아야 한다(Codex 재검토 P1 #2 —
    // 예전에는 이번에 넣은 사람을 관리자로 남겨 둔 채 ‘원래대로 돌려놓았어요’ 라고 했다). 사람은 최근 가입(회원 번호 훑기의 최근 500명 안).
    const P1 = person("ao1", "소유자로넣기하나", "24"); const P2 = person("ao2", "소유자로넣기둘", "24");
    const P3 = person("ao3", "소유자로넣기셋", "24"); const P4 = person("ao4", "소유자로넣기넷", "24");
    const aoCodes = await memberCodesForUsersV229121(fx.env, [P1, P2, P3, P4]);
    const demoteFails = (home) => ({ url, method }) => (method === "PATCH" && url.pathname === "/rest/v1/household_members" && url.searchParams.get("user_id") === `eq.${home.owner}` && url.searchParams.get("role") === "eq.owner" ? failure(409) : null);
    const addOwner = async (home, uid, handler) => {
      const restore = intercept(handler);
      try { return await send(fx, "/admin/households/add-member", { household_id: home.id, user_id: uid, member_code: aoCodes.get(uid), role: "owner" }, A); } finally { restore(); }
    };
    // ① 참여하지 않던 사람: 전 소유자를 내리지 못해 되돌리면 이번에 만든 참여 줄도 지운다.
    const none = await addOwner(AO1, P1, demoteFails(AO1));
    eq(none.location, `/admin/households/${AO1.id}?err=owner_transfer_rolled_back`, "5 소유자로 넣다 되돌리면 ‘원래대로 돌려놓았어요’");
    ok(roleOf(AO1.id, P1) === "" && owners(AO1.id).join() === AO1.owner, `5 원래대로 = 그 사람은 참여하지 않고 소유자는 그대로(이번에 만든 줄을 지웠다) (${roleOf(AO1.id, P1)})`);
    eq(logsOf(AO1.id).length, 0, "5 되돌린 넣기는 처리 기록이 없다");
    // ② 승인 대기였던 사람: 되돌리면 승인 대기로.
    db.household_members.push({ household_id: AO2.id, user_id: P2, role: "pending", created_at: "2026-11-24T05:00:00.000Z" });
    const pend = await addOwner(AO2, P2, demoteFails(AO2));
    ok(pend.location.endsWith("err=owner_transfer_rolled_back") && roleOf(AO2.id, P2) === "pending" && owners(AO2.id).join() === AO2.owner, `5 승인 대기였던 사람은 되돌리면 승인 대기로 (${pend.location} · ${roleOf(AO2.id, P2)})`);
    eq(logsOf(AO2.id).length, 0, "5 승인 대기로 돌린 넣기도 처리 기록이 없다");
    // ③ 이번에 만든 줄 지우기도 실패하면 관리자로 남았을 수 있다고 알리고, 관리자로 넣은 것으로 기록한다.
    const leftAdmin = await addOwner(AO3, P3, (args) => demoteFails(AO3)(args) || (args.method === "DELETE" && args.url.pathname === "/rest/v1/household_members" && args.url.searchParams.get("user_id") === `eq.${P3}` ? failure(409) : null));
    eq(leftAdmin.location, `/admin/households/${AO3.id}?err=admin_member_left_admin`, "5 넣기 전으로 돌리지 못하면 관리자로 남았다고 알린다");
    ok(roleOf(AO3.id, P3) === "admin" && owners(AO3.id).join() === AO3.owner, "5 (장면) 그 사람은 관리자로 남았고 소유자는 그대로");
    ok(logsOf(AO3.id).some((row) => row.action === "add" && row.target === P3 && row.role === "admin"), "5 관리자로 남은 넣기는 관리자로 넣었다고 기록");
    const leftPage = await get(fx, leftAdmin.location, A);
    ok(leftPage.text.includes("소유자로 넣지 못했어요") && leftPage.text.includes("관리자로 남아 있으면"), "5 상세가 관리자로 남았을 수 있다고 알린다");
    // ④ 소유자로 올리기가 분명히 실패하면(409) 이번에 만든 줄을 지우고 실패로 알린다.
    const promoteFails = await addOwner(AO4, P4, ({ url, method }) => (method === "PATCH" && url.pathname === "/rest/v1/household_members" && url.searchParams.get("user_id") === `eq.${P4}` && url.searchParams.get("role") === "eq.admin" ? failure(409) : null));
    eq(promoteFails.location, `/admin/households/${AO4.id}?err=admin_action_failed`, "5 소유자로 올리지 못하면 실패로 알린다");
    ok(roleOf(AO4.id, P4) === "" && owners(AO4.id).join() === AO4.owner && logsOf(AO4.id).length === 0, `5 올리지 못한 넣기는 이번에 만든 줄을 지우고 기록하지 않는다 (${roleOf(AO4.id, P4)})`);
  });

  await section("5 이름·역할·내보내기", async () => {
    // 실제 화면의 폼 제출 모양(Origin: null + same-origin)으로 보낸다.
    const renamed = await traced(() => send(fx, "/admin/households/rename", { household_id: REN.id, name: "  새 이름 가계부  " }, A, { origin: "null" }));
    ok(renamed.location.endsWith("msg=renamed") && nameOf(REN.id) === "새 이름 가계부", "5 이름 바꾸기");
    ok(insideHouseholdLock(renamed.events, REN.id, "PATCH:households") && insideHouseholdLock(renamed.events, REN.id, `log:${REN.id}`), `5 이름 바꾸기와 처리 기록은 삭제와 같은 가계부 잠금(household-settings-rmw) 안에서 (${renamed.events.join(" ")})`);
    const empty = await send(fx, "/admin/households/rename", { household_id: REN.id, name: "   " }, A);
    ok(empty.location.includes("err=admin_name_required") && nameOf(REN.id) === "새 이름 가계부", "5 빈 이름은 바꾸지 않는다");
    const toOwner = await send(fx, "/admin/households/member-role", { household_id: ROLE.id, user_id: M, role: "owner", return_to: `/admin/households/${ROLE.id}` }, A);
    ok(toOwner.location.includes("err=admin_member_is_owner") && roleOf(ROLE.id, M) === "member", "5 역할 바꾸기로 소유자를 만들지 않는다(소유자 바꾸기로)");
    const stranger = await send(fx, "/admin/households/member-role", { household_id: ROLE.id, user_id: X, role: "viewer", return_to: `/admin/households/${ROLE.id}` }, A);
    ok(stranger.location.startsWith(`/admin/households/${ROLE.id}`) && roleOf(ROLE.id, X) === "", `5 참여자가 아닌 사람의 역할은 바꾸지 않는다 (${stranger.location})`);
    const viewer = await traced(() => send(fx, "/admin/households/member-role", { household_id: ROLE.id, user_id: M, role: "viewer", return_to: `/admin/households/${ROLE.id}` }, A));
    ok(viewer.location.startsWith(`/admin/households/${ROLE.id}`) && roleOf(ROLE.id, M) === "viewer", `5 역할 바꾸기(옛 처리기) → 이 화면으로 (${viewer.location})`);
    ok(insideHouseholdLock(viewer.events, ROLE.id, `log:${ROLE.id}`), "5 역할 바꾸기 처리 기록은 옛 처리기의 가계부 잠금 안에서");
    const removed = await send(fx, "/admin/households/remove-member", { household_id: ROLE.id, user_id: M, return_to: `/admin/households/${ROLE.id}` }, A);
    ok(removed.location.startsWith(`/admin/households/${ROLE.id}`) && roleOf(ROLE.id, M) === "", "5 내보내기(옛 처리기)");
    eq(logsOf(ROLE.id).map((row) => row.action).sort().join(","), "remove,role", "5 역할·내보내기 처리 기록(거절된 것은 남기지 않음 — 처리기가 실제로 바꾼 뒤에만)");
    eq(logsOf(REN.id).map((row) => row.action).join(","), "rename", "5 이름 바꾸기 처리 기록");
    // 처리 기록 줄을 못 쓰면 처리는 끝났다고 하되 ‘기록 없음’ 을 따로 알린다(Codex 처음 검토 P2).
    const logDown = intercept(({ url, method, init }) => (method === "POST" && url.pathname === "/rest/v1/accountbook_settings" && String(bodyOf(init).key || "").startsWith(`admin_log_v229154:${LOGM.id}:`) ? failure(503) : null));
    let missed;
    try { missed = await send(fx, "/admin/households/rename", { household_id: LOGM.id, name: "기록 못 남긴 이름" }, A); } finally { logDown(); }
    ok(missed.location.endsWith("msg=renamed&log=missed") && nameOf(LOGM.id) === "기록 못 남긴 이름", `5 기록 줄을 못 쓰면 log=missed (${missed.location})`);
    const missedPage = await get(fx, missed.location, A);
    ok(missedPage.text.includes("처리는 끝났지만 처리 기록 줄을 남기지 못했어요"), "5 상세가 기록을 못 남긴 것을 알린다");
  });

  await section("5 대문자 id(표준 id 로 잠금·기록)", async () => {
    // 운영 DB 는 uuid 를 대소문자 없이 견준다 — 대문자로 보낸 id 도 같은 가계부지만, 잠금 키·처리 기록 키는 표준(소문자) id 여야 같은 가계부의 잠금을 비켜 가지 않는다.
    const restore = rewriteFetch(pgUuidCase);
    let roleChange;
    let removal;
    try {
      roleChange = await traced(() => send(fx, "/admin/households/member-role", { household_id: UPC.id.toUpperCase(), user_id: UM.toUpperCase(), role: "viewer", return_to: `/admin/households/${UPC.id.toUpperCase()}` }, A));
      db.accountbook_settings.push({ key: `admin_log_v229154:${DELU.id}:20261101000000000-cccc0000`, value: JSON.stringify({ at: "2026-11-01T00:00:00.000Z", action: "rename" }) });
      removal = await traced(() => send(fx, "/admin/households/delete", { household_id: DELU.id.toUpperCase(), confirm_name: "대문자로 지울 가계부" }, A));
    } finally { restore(); }
    ok(roleChange.location.startsWith(`/admin/households/${UPC.id}`) && roleOf(UPC.id, UM) === "viewer", `5 대문자 id 의 역할 바꾸기 → 표준 id 화면 (${roleChange.location})`);
    ok(roleChange.events.includes(`claim:household-settings-rmw:${UPC.id}`) && !roleChange.events.some((e) => e.includes(UPC.id.toUpperCase())), `5 잠금 키는 표준 id (${roleChange.events.filter((e) => e.startsWith("claim:")).join(" ")})`);
    ok(logsOf(UPC.id).some((row) => row.action === "role") && !db.accountbook_settings.some((row) => String(row.key).includes(UPC.id.toUpperCase())), "5 처리 기록 키는 표준 id");
    eq(removal.location, "/admin/households?msg=deleted", "5 대문자 id 로도 이름을 맞게 적으면 지운다");
    ok(!db.households.some((h) => h.id === DELU.id) && logsOf(DELU.id).length === 0, "5 대문자 id 로 지워도 그 가계부의 처리 기록 줄까지 지운다");
    ok(removal.events.includes(`claim:household-settings-rmw:${DELU.id}`) && !removal.events.some((e) => e.includes(DELU.id.toUpperCase())), "5 지우기의 잠금 키도 표준 id");
  });

  await section("5 영구 삭제", async () => {
    const wrong = await send(fx, "/admin/households/delete", { household_id: DEL.id, confirm_name: "삭제" }, A);
    ok(wrong.location.includes("err=admin_delete_name_mismatch") && db.households.some((h) => h.id === DEL.id), "5 이름이 틀리면(‘삭제’ 만 적어도) 지우지 않는다");
    const near = await send(fx, "/admin/households/delete", { household_id: DEL.id, confirm_name: "지울 가계부 " + "x" }, A);
    ok(near.location.includes("err=admin_delete_name_mismatch") && db.households.some((h) => h.id === DEL.id), "5 비슷한 이름도 지우지 않는다");
    ok(!logsOf(DEL.id).length, "5 지우지 않은 시도는 처리 기록이 없다");
    // 앞서 남은 처리 기록 줄(값에 참여자 id)과 다른 가계부의 줄을 하나씩 둔다 — 지운 가계부 것만 함께 지워져야 한다.
    db.accountbook_settings.push({ key: `admin_log_v229154:${DEL.id}:20261101000000000-dddd0000`, value: JSON.stringify({ at: "2026-11-01T00:00:00.000Z", action: "owner", target: DEL.owner }) });
    db.accountbook_settings.push({ key: `admin_log_v229154:${REN.id}:20261101000000000-eeee0000`, value: JSON.stringify({ at: "2026-11-01T00:00:00.000Z", action: "rename" }) });
    const renLogsBefore = logsOf(REN.id).length;
    const done = await traced(() => send(fx, "/admin/households/delete", { household_id: DEL.id, confirm_name: "지울 가계부" }, A));
    eq(done.location, "/admin/households?msg=deleted", "5 이름을 그대로 적으면 지우고 목록으로");
    ok(!db.households.some((h) => h.id === DEL.id) && !membersOf(DEL.id).length, "5 가계부·참여자가 지워졌다");
    eq(logsOf(DEL.id).length, 0, "5 지운 가계부의 처리 기록 줄은 앞서 남은 것까지 모두 지워지고 새로 쓰지 않는다");
    ok(insideHouseholdLock(done.events, DEL.id, `logdel:${DEL.id}`), `5 처리 기록 줄은 지우기 잠금(이름 바꾸기·처리 기록과 같은 가계부 잠금) 안에서 지운다 (${done.events.join(" ").slice(0, 300)})`);
    eq(logsOf(REN.id).length, renLogsBefore, "5 다른 가계부의 처리 기록 줄은 그대로");
    const gone = await get(fx, `/admin/households/${DEL.id}`, A);
    eq(gone.status, 404, "5 지운 가계부 상세는 404");
    // 확인한 뒤 지우기 직전에 이름이 바뀌었으면(잠금 안에서 다시 대 본다) 지우지 않는다(Codex 처음 검토 P1).
    const renameDuringDelete = intercept(({ url, method }) => {
      if (method === "GET" && url.pathname === "/rest/v1/households" && url.searchParams.get("id") === `eq.${RACE.id}` && url.searchParams.get("select") === "id,name") setName(RACE.id, "경주 가계부(바뀜)");
      return null;
    });
    let raced;
    try { raced = await send(fx, "/admin/households/delete", { household_id: RACE.id, confirm_name: "경주 가계부" }, A); } finally { renameDuringDelete(); }
    ok(raced.location.includes("err=household_delete_name_changed") && db.households.some((h) => h.id === RACE.id), `5 확인 뒤 이름이 바뀌면 지우지 않는다 (${raced.location})`);
    // 이름이 빈 가계부: ‘삭제’ 는 받지 않고 id 앞 8자리(대소문자 무관)를 받는다.
    const blankWord = await send(fx, "/admin/households/delete", { household_id: NONAME.id, confirm_name: "삭제" }, A);
    ok(blankWord.location.includes("err=admin_delete_id_mismatch") && db.households.some((h) => h.id === NONAME.id), "5 이름 없는 가계부는 ‘삭제’ 로 지우지 않는다");
    const blankId = await send(fx, "/admin/households/delete", { household_id: NONAME.id, confirm_name: NONAME.id.slice(0, 8).toUpperCase() }, A);
    ok(blankId.location === "/admin/households?msg=deleted" && !db.households.some((h) => h.id === NONAME.id), "5 이름 없는 가계부는 id 앞 8자리로 지운다");
    // 이어진 방이 많아 한 요청의 호출 한도 안에서 지울 수 없으면 지우지 않고 까닭과 할 일을 알린다.
    const tooLarge = await send(fx, "/admin/households/delete", { household_id: HUGE.id, confirm_name: nameOf(HUGE.id) }, A);
    ok(tooLarge.location.includes("err=household_delete_too_large") && db.households.some((h) => h.id === HUGE.id), `5 호출 한도를 넘는 삭제는 하지 않는다 (${tooLarge.location})`);
    const tooLargePage = await get(fx, tooLarge.location, A);
    ok(tooLargePage.text.includes("가계부는 지우지 않았어요") && tooLargePage.text.includes("따로 정리해야 해요"), "5 호출 한도 안내는 까닭과 할 일");
  });

  await section("5 지울 때 남은 처리 기록 줄", async () => {
    db.accountbook_settings.push({ key: `admin_log_v229154:${ORPH.id}:20261101000000000-ffff0000`, value: JSON.stringify({ at: "2026-11-01T00:00:00.000Z", action: "owner", target: ORPH.owner }) });
    const cleanupDown = intercept(({ url, method }) => (method === "DELETE" && url.pathname === "/rest/v1/accountbook_settings" && String(url.searchParams.get("key") || "").startsWith(`like.admin_log_v229154:${ORPH.id}:`) ? failure(503) : null));
    let deleted;
    try { deleted = await send(fx, "/admin/households/delete", { household_id: ORPH.id, confirm_name: "기록 남을 가계부" }, A); } finally { cleanupDown(); }
    ok(!db.households.some((h) => h.id === ORPH.id) && logsOf(ORPH.id).length === 1, "5 (장면) 지우기는 끝났고 기록 줄 정리만 실패했다");
    // 정리가 실패한 것을 그 자리에서 알리고 그 id 의 주소로 보낸다(운영 사건에는 가계부 id 가 없어 나중에는 어느 id 인지 모른다).
    eq(deleted.location, `/admin/households/${ORPH.id}?msg=deleted_logs_left`, "5 기록 줄 정리가 실패하면 그 id 의 주소로 보낸다");
    const leftPage = await get(fx, deleted.location, A);
    ok(leftPage.status === 404 && leftPage.text.split("가계부는 영구 삭제했어요. 다만 이 가계부의 처리 기록 줄").length === 2 && leftPage.text.includes('action="/admin/households/clear-logs"') && !leftPage.text.includes("그 가계부를 찾지 못했어요"), "5 지운 뒤 남은 기록 줄을 한 번만 알리고 지우는 단추를 둔다");
    const orphan = await get(fx, `/admin/households/${ORPH.id}`, A);
    ok(orphan.status === 404 && orphan.text.includes('action="/admin/households/clear-logs"') && orphan.text.includes("그 가계부를 찾지 못했어요"), "5 나중에 열어도 없는 가계부의 상세가 남은 처리 기록 줄을 지우는 단추를 보인다");
    const kept = logsOf(OWN1.id).length;
    const refuse = await send(fx, "/admin/households/clear-logs", { household_id: OWN1.id }, A);
    ok(refuse.location.startsWith(`/admin/households/${OWN1.id}`) && logsOf(OWN1.id).length === kept, "5 있는 가계부의 처리 기록 줄은 지우지 않는다");
    const cleared = await send(fx, "/admin/households/clear-logs", { household_id: ORPH.id }, A);
    ok(cleared.location === "/admin/households?msg=admin_logs_cleared" && logsOf(ORPH.id).length === 0, "5 남은 처리 기록 줄 지우기");
    const reload = await get(fx, `/admin/households/${ORPH.id}?msg=deleted_logs_left`, A);
    ok(reload.status === 404 && reload.text.split("가계부를 영구 삭제했어요.").length === 2 && !reload.text.includes("처리 기록 줄을 지우지 못했어요") && !reload.text.includes('action="/admin/households/clear-logs"'), "5 기록 줄을 지운 뒤 같은 주소를 다시 열면 ‘영구 삭제했어요’ 한 번만");
  });

  await section("5 처리 기록 최근 20줄", async () => {
    for (let k = 0; k < 23; k += 1) db.accountbook_settings.push({ key: `admin_log_v229154:${T.id}:202611${String(k + 1).padStart(2, "0")}000000000-aaaa${String(k).padStart(4, "0")}`, value: JSON.stringify({ at: `2026-11-${String(k + 1).padStart(2, "0")}T00:00:00.000Z`, action: "rename" }) });
    const page = await get(fx, `/admin/households/${T.id}`, A);
    const logTable = (page.text.match(/<h2>처리 기록<\/h2>([\s\S]*?)<\/section>/) || ["", ""])[1];
    const times = [...logTable.matchAll(/<td data-label="시각">([^<]*)<\/td>/g)].map((m) => m[1]);
    // 시각 배열을 그대로 견준다(Codex 처음 검토 P2 — 포함 여부만 보면 거꾸로 그려도 통과했다): 11-23 부터 11-04 까지 새것부터 20줄.
    const expected = Array.from({ length: 20 }, (_, i) => `2026-11-${String(23 - i).padStart(2, "0")} 09:00`);
    eq(times.join(","), expected.join(","), "5 처리 기록은 최근 20줄, 새것부터");
  });

  await section("6 관리 화면 틀", async () => {
  // 화면마다 메뉴에서 켜질 항목(주소 → 메뉴 글자).
  const CURRENT_LABEL = { "/admin/find": "찾기", "/admin/households": "가계부", "/admin/users": "사용자·회원 번호", "/?legacy=1": "관리 홈", "/households": "가계부", "/identity-audit": "계정 점검",
    "/admin/supporters": "후원자", "/settings": "보안 설정", "/backup": "백업", "/ops-dashboard": "운영 대시보드", "/skill-ops": "스킬 운영", "/nlu-ops": "자연어 운영", "/operation-center": "운영센터",
    "/diagnostics": "시스템 진단", "/deployment-check": "배포 점검", "/categories?household_id=house-home": "기록 관리", "/kakao-group-links": "가계부" };
    const pages = ["/admin/find", "/admin/households", `/admin/households/${T.id}`, `/admin/households/add-member?household_id=${ADD2.id}&member_code=${codes.get(W)}&role=member`, "/admin/users", `/admin/users/${X}`, "/?legacy=1", "/admin-view", "/households", "/identity-audit", "/admin/supporters", "/settings", "/backup", "/ops-dashboard", "/skill-ops", "/nlu-ops", "/operation-center", "/diagnostics", "/deployment-check", "/categories?household_id=house-home", "/kakao-group-links"];
    for (const path of pages) {
      const shown = await get(fx, path, A);
      const text = shown.text;
      ok(shown.status === 200, `6 ${path} 열림 (${shown.status})`);
      eq((text.match(/<aside id="adcNav"/g) || []).length, 1, `6 ${path} 관리 메뉴 한 번`);
      ok((text.match(/id="adcBar"/g) || []).length === 1 && text.includes('<form class="adcFind" method="post" action="/admin/find"'), `6 ${path} 맨 위 찾기 칸(POST)`);
      const found = userNavFound(text);
      ok(found.length === 0, `6 ${path} 사용자 앱 메뉴·아래 탭 없음 (${found.join(" ")})`);
      ok(!text.includes("V19.3-REPORT"), `6 ${path} 옛 판 이름 없음`);
      // 메뉴에서 지금 화면 항목 하나만 켜진다(운영 대시보드가 운영센터를 켜던 것 — 예전 사용자 앱 메뉴에서 같은 이름을 넘겼다).
      const currents = [...text.matchAll(/<a href="[^"]*" aria-current="page">([^<]+)<\/a>/g)].map((m) => m[1]);
      if (CURRENT_LABEL[path]) eq(currents.join(","), CURRENT_LABEL[path], `6 ${path} 메뉴에서 켜진 항목`);
      else ok(currents.length === 1, `6 ${path} 메뉴에서 켜진 항목 하나 (${currents.join(",")})`);
    }
    const usersPage = await get(fx, "/admin/users", A);
    ok(usersPage.text.includes('<form class="adcFilters" method="post" action="/admin/find">'), "6 사용자 화면의 찾기 폼도 POST");
    const nav = renderUnifiedNav("households");
    const hrefs = [...nav.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    ok(hrefs.length >= 17, `6 메뉴 링크 ${hrefs.length}개`);
    for (const href of hrefs) {
      const shown = await get(fx, href, A);
      // 관제(/ops-monitor)는 다른 Worker 가 그리는 화면이다 — 픽스처에는 그 연결이 없어 ‘연결 없음’ 안내(503)가 맞다.
      const monitorUnbound = href === "/ops-monitor" && shown.status === 503 && shown.text.includes("종합 관제");
      ok(shown.status === 200 || monitorUnbound || (shown.status === 303 && !/\/admin-view|\/my\b/.test(shown.location)), `6 메뉴 ${href} 응답 (${shown.status} ${shown.location})`);
    }
    const narrow = (await get(fx, "/admin/households", A)).text;
    ok(narrow.includes("@media (max-width:1023px)") && narrow.includes('id="adcMenuBtn"') && narrow.includes('aria-controls="adcNav"'), "6 좁은 화면은 [메뉴] 로 여는 서랍");
    // 화면의 전역 규칙(예: 계정 점검의 button{width:100%})이 머리줄 단추·찾기 칸을 늘리지 않게 너비를 못박는다.
    ok(/#adcBar \.adcFind input\{[^}]*width:auto!important/.test(narrow) && /#adcBar \.adcFind button,#adcBar \.adcMenuBtn\{[^}]*width:auto!important/.test(narrow) && /#adcNav \.adcNavClose\{[^}]*width:auto!important/.test(narrow), "6 머리줄 단추·찾기 칸·[닫기] 너비를 못박는다");
    for (const path of ["/app?month=2026-07&household_id=house-home", "/my/settings?household_id=house-home", "/households"]) {
      const user = await get(fx, path, U);
      ok(!user.text.includes("adcNav") && !user.text.includes("adcBar"), `7 사용자 화면 ${path} 에 관리 틀 없음`);
    }
  });

  await section("8 가계부 고르기(fetchAdminHouseholds 33곳)", async () => {
    const env = { ...fx.env };
    const list = await fetchAdminHouseholds(env, [T.id, "not-a-uuid"]);
    const all = ordered();
    eq(String(list[0]?.id), all[all.length - 1].id, "8 맨 앞은 예전처럼 맨 처음 가계부(주소에 가계부가 없을 때 고르는 곳)");
    ok(list.some((h) => h.id === homes[N - 1].id), "8 가장 최근 가계부가 들어 있다");
    ok(list.some((h) => h.id === T.id), "8 주소로 고른 1,500번째 가계부가 들어 있다(최근 200곳 밖)");
    ok(list.length <= 202, `8 한 번에 읽는 줄은 최근 200곳 + 맨 처음 + 고른 곳 (${list.length})`);
    const audit = await get(fx, `/identity-audit?household_id=${T.id}`, A);
    const optionOf = (html, id) => (String(html || "").match(new RegExp(`<option value="${id}"[^>]*>`)) || ["(없음)"])[0].slice(-60);
    ok(audit.status === 200 && new RegExp(`<option value="${T.id}"[^>]* selected>`).test(audit.text), `8 계정 점검 화면이 1,500번째 가계부를 고른다 (${audit.status} ${optionOf(audit.text, T.id)})`);
    // V22.9.155: 가계부를 고른 옛 화면은 거르기 칸의 가계부 select 대신 고른 가계부를 고정해 보인다(‘가계부 상세’ 링크 + 숨은 household_id) —
    // 지키려던 것(1,000곳 밖의 가장 최근 가계부가 그 화면의 가계부다)을 고정 머리로 본다.
    const dash = await get(fx, `/?legacy=1&household_id=${homes[N - 1].id}`, A);
    const fixedOf = (html) => (String(html || "").match(/<div class="adlFixed" id="adlFixedHousehold"[\s\S]*?<\/div><input type="hidden" name="household_id" value="[^"]*"\/>/) || ["(없음)"])[0];
    ok(dash.status === 200 && fixedOf(dash.text).includes(`<a href="/admin/households/${homes[N - 1].id}">가계부 상세</a>`) && fixedOf(dash.text).endsWith(`<input type="hidden" name="household_id" value="${homes[N - 1].id}"/>`) && !/<select name="household_id"/.test(dash.text), `8 관리 홈(가계부를 고른 옛 화면)이 가장 최근 가계부를 고정해 보인다 (${dash.status} ${fixedOf(dash.text).slice(-200)})`);
    // 관리자 /app: 주소의 가계부가 없으면 404, 읽지 못하면 503 — 첫 가계부로 그리지 않는다(빠른 입력·숨은 칸이 다른 가계부로 가던 길, Codex 처음 검토 P1).
    const appPage = await get(fx, `/app?household_id=${T.id}`, A);
    ok(appPage.status === 200 && appPage.text.includes(T.id) && !appPage.text.includes(`value="${all[all.length - 1].id}" selected`), "8 관리자 /app 은 주소의 가계부(1,000곳 밖)");
    const appMissing = await get(fx, `/app?household_id=${uuidOf("missing-app")}`, A);
    eq(appMissing.status, 404, "8 관리자 /app 의 없는 가계부는 404(첫 가계부로 가지 않는다)");
    const readDown = intercept(({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/households" && String(url.searchParams.get("id") || "").startsWith("in.(") && String(url.searchParams.get("id")).includes(T.id) ? failure(503) : null));
    let appDown;
    let routeDown;
    try {
      appDown = await get(fx, `/app?household_id=${T.id}`, A);
      routeDown = await get(fx, `/route-audit?household_id=${T.id}`, A);
    } finally { readDown(); }
    ok(appDown.status === 503 && !appDown.text.includes(all[all.length - 1].id), `8 관리자 /app 은 고른 가계부를 못 읽으면 503 (${appDown.status})`);
    eq(routeDown.status, 503, "8 경로 점검도 고른 가계부를 못 읽으면 503");
    const routeMissing = await get(fx, `/route-audit?household_id=${uuidOf("missing-route")}`, A);
    eq(routeMissing.status, 404, "8 경로 점검의 없는 가계부는 404");
    const appUpper = await get(fx, `/app?household_id=${T.id.toUpperCase()}`, A);
    eq(appUpper.status, 200, "8 관리자 /app 은 대문자 id 도 그 가계부");
  });

  await section("9 정확한 수", async () => {
    const total = db.households.length;
    // V22.9.155 Codex 처음 검토: 가계부 없이 연 백업센터는 가계부 고르기를 그린다(가장 먼저 만든 가계부를 고르지 않는다) — 가계부를 고른 백업센터로 본다.
    const center = await get(fx, `/backup?household_id=${encodeURIComponent(T.id)}`, A);
    // V22.9.156 C: ‘모든 가계부’ 단추와 그 안내(‘지금은 가계부가 N개라 … 두지 않았습니다’)는 없앴다 — 가계부 수는 ‘가계부별 전체 기간 백업’ 의 ‘처음 40개만’ 안내에 남는다.
    ok(center.text.includes(`가계부가 ${total.toLocaleString("ko-KR")}개라 처음 40개만 보여 줍니다`) && !center.text.includes("모든 가계부 "), `9 백업센터의 가계부 수는 정확한 수(${total}개 — 고르기 목록 길이가 아니다)`);
    const opsAudit = await get(fx, "/ops-audit", A);
    ok(opsAudit.text.includes(`<span>가계부</span><b>${total.toLocaleString("ko-KR")}개</b>`), "9 배포운영 점검의 가계부 수는 정확한 수");
    // V22.9.156 C(추적표 V155:F-7): 가계부를 고르지 않은 백업은 가계부 수를 세거나 읽지 않고 백업 화면의 가계부 고르기로 간다(예전: 413 과 가계부 수).
    const allBackup = await get(fx, "/admin/export/json?month=2026-11", A);
    let body = null;
    try { body = JSON.parse(allBackup.text); } catch (_) { body = null; }
    ok(allBackup.status === 303 && allBackup.location === "/backup?month=2026-11&err=admin_backup_household_required" && !body, `9 가계부 없는 백업은 파일·가계부 수 대신 백업 화면의 가계부 고르기로 (${allBackup.status} ${allBackup.location})`);
    // 복구 적용: 파일의 가계부가 최근 목록 밖이어도 선택 칸에 넣어 그 가계부를 고른 채 다시 그린다(Codex 처음 검토 P2).
    const plan = JSON.stringify({ app: "kakao-accountbook", mode: "candidate_plan_only_no_db_write", selected_count: 1, household_id: T.id, selected: [{ transaction_date: "2026-11-21", type: "expense", amount: 4100, category: "식비", memo: "복구 한 줄", payment_method: "현금", user_id: T.owner }] });
    const before = db.transactions.length;
    const applied = await upload(fx, "/backup/apply", { plan_file: { file: plan }, household_id: homes[N - 1].id, month: "2026-11", admin_password: fx.env.ADMIN_PASSWORD, confirm_text: "가져오기 적용" }, A);
    ok(applied.status === 400 && selectedOption(applied.text) === T.id && applied.text.includes("아무 행도 저장하지 않았습니다"), `9 복구 적용이 다른 가계부면 파일의 가계부(최근 목록 밖)를 고른 채 멈춘다 (${applied.status} ${selectedOption(applied.text).slice(0, 8)})`);
    eq(db.transactions.length, before, "9 복구 적용이 아무 행도 저장하지 않았다");
  });

  await section("10 경로", async () => {
    const slash = await get(fx, "/admin/households///", A);
    ok(slash.status === 200 && slash.text.includes("<h1>가계부</h1>"), "10 끝의 / 여러 개도 목록");
    const detailSlash = await get(fx, `/admin/households/${T.id}/`, A);
    ok(detailSlash.status === 200 && detailSlash.text.includes(T.id), "10 상세 끝의 /");
    // 가운데에 / 가 길게 이어진 주소: 끝에서 한 번만 훑는다(예전 /\/+$/ 는 자리마다 다시 훑어 길이의 제곱만큼 걸렸다).
    const long = `/admin/households/${"/".repeat(60000)}x`;
    const started = performance.now();
    const shown = await get(fx, long, A);
    const ms = Math.round(performance.now() - started);
    ok(shown.status === 404 && ms < 500, `10 / 6만 개가 이어진 주소도 빨리 답한다(관리 경로 정리·공개 경로 정리 모두 한 번 훑기 — 예전에는 둘 다 2초 가까이) (${shown.status} · ${ms}ms < 500)`);
  });
}));

// ── 재검토 갈래 C ──
// V22.9.154 Codex 재검토(마지막 차례)의 갈래 C — 예전 관리 처리기·공용 삭제·자료 읽기. 앞 장면과 따로 픽스처를 하나 더 잡는다(가계부 몇십 곳 — 최근 목록
// 200곳 안, 줄 상한 1,000 은 같다). 장면마다 그 결함을 되살리면 떨어지는 단언을 둔다(변이 시험은 판 폴더의 fix2-legacy/REPORT.md).
//  #1      예전 역할 바꾸기(/admin/member/update)가 참여자 전체를 한 번에 읽어(1,000줄에서 잘림) 그 밖의 소유자를 못 보고 둘째 소유자를 만들던 것 ·
//          소유자 줄이 읽는 상한(50줄)에 닿으면 판정하지 않는다(닫힌 쪽)
//  #5      예전 이름 바꾸기(/admin/household/update)·사용자 이름 바꾸기가 가계부 잠금 없이 PATCH 하던 것 — 표준 번호의 잠금 안에서, 잡혀 있으면 바꾸지 않는다
//  #7      예전 관리자 삭제가 대문자 번호를 그대로 넘겨 다른 잠금·다른 글자 키를 보던 것 — 공용 삭제가 첫 잠금 전에 표준형으로
//  #6·#8   삭제 뒤 정리 실패를 ‘지웠다’ 로만 알리던 것 — 그 번호의 주소·안내·[남은 줄 정리], 운영 사건에 가계부 번호(사용자 ID 없음) · 남은 줄 정리는
//          가계부가 있거나 있는지 못 읽으면 거절, 남은 방 연결이 많아도 한 요청 50회 안(남으면 다시 알린다)
//  #1(CSV) 명단(1,000줄) 밖의 지금 참여자가 CSV 에 ‘이전 구성원’ 으로 나가던 것(관리자 CSV·사용자 백업 CSV)
//  #13     관리자 /app 의 최근 목록 읽기 실패가 500 이던 것 → 503
//  #23     진단·배포운영 점검의 ‘가계부 있음’ — 정확한 수로, 둘 다 못 읽으면 ‘확인 불가’
//  #24     복구 계획의 가계부가 선택지에 없는데 ‘바꿔 두었다’ 고 하던 것 — 없음·못 읽음을 가른다
//  #26     내보내기 DELETE 가 0줄이어도 ‘내보냈다’ 고 기록하던 것
//  #27     삭제 거절의 까닭(줄 수·범위)과 CSV 의 호출 몫 부족을 가른다(삭제의 호출 몫은 위 ‘5 영구 삭제’)
await withClock("2026-12-03", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "admin-console-v229154";
  fx.env.ADMIN_SESSION_SECRET = "admin-console-session-v229154";
  const db = fx.db;
  db.__max_rows = 1000;
  const home = (label, name, createdAt) => {
    const id = uuidOf(`c2-hh-${label}`);
    const owner = uuidOf(`c2-owner-${label}`);
    db.households.push({ id, name, invite_code: `CC${hex(label).slice(0, 6).toUpperCase()}`, created_at: createdAt });
    db.users.push({ id: owner, kakao_user_key: `kakao_login:c2-${label}`, nickname: `${name} 주인`, created_at: createdAt });
    db.household_members.push({ household_id: id, user_id: owner, role: "owner", created_at: createdAt });
    return { id, owner };
  };
  const nameOf = (hid) => db.households.find((h) => h.id === hid)?.name;
  const exists = (hid) => db.households.some((h) => h.id === hid);
  const membersOf = (hid) => db.household_members.filter((m) => m.household_id === hid);
  const owners = (hid) => membersOf(hid).filter((m) => m.role === "owner").map((m) => m.user_id).sort();
  const logsOf = (hid) => db.accountbook_settings.filter((row) => String(row.key || "").startsWith(`admin_log_v229154:${hid}:`)).map((row) => JSON.parse(row.value));
  const keysWith = (hid) => db.accountbook_settings.filter((row) => String(row.key || "").includes(hid)).map((row) => row.key).sort();
  // 다른 요청이 그 잠금을 쥐고 있다(픽스처의 잠금 표는 키마다 한 줄 — 앞서 풀린 줄이 있으면 그 줄을 다시 쥔 것으로 바꾼다).
  const holdLock = (key) => {
    const held = { operation_key: key, owner: "c2-other-request", locked_until: new Date(Date.now() + 10 * 60 * 1000).toISOString(), updated_at: new Date(Date.now()).toISOString() };
    const row = db.accountbook_operation_locks.find((item) => item.operation_key === key);
    if (row) Object.assign(row, held); else db.accountbook_operation_locks.push(held);
  };
  const dropLock = (key) => { const at = db.accountbook_operation_locks.findIndex((row) => row.operation_key === key); if (at >= 0) db.accountbook_operation_locks.splice(at, 1); };
  // 복귀 주소의 안내 글(URLSearchParams 꼴 — 빈칸이 +)을 읽는다.
  const where = (res) => { try { return decodeURIComponent(String(res.location || "").replace(/\+/g, " ")); } catch (_) { return String(res.location || ""); } };
  const opsNow = () => new Set(globalThis.__AB_OPS_EVENTS || []);
  const opsSince = (seen) => (globalThis.__AB_OPS_EVENTS || []).filter((event) => !seen.has(event));
  // 삭제 함수(RPC)의 uuid 인자도 PostgreSQL 에서는 대소문자를 가리지 않는다(픽스처는 글자 그대로 견준다) — 본문의 uuid 를 소문자로 바꿔 보낸다. 그래야 표준형을
  // 빼먹은 코드가 ‘삭제 실패’ 가 아니라 운영과 같은 모습(가계부는 지웠지만 다른 글자의 잠금·남은 글자 키 줄)으로 드러난다.
  const pgUuidRpcBody = () => {
    const previous = globalThis.fetch;
    globalThis.fetch = async (input, init = {}) => {
      const url = new URL(typeof input === "string" ? input : input.url);
      if (!url.pathname.startsWith("/rest/v1/rpc/") || typeof init?.body !== "string") return previous(input, init);
      return previous(input, { ...init, body: init.body.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (m) => m.toLowerCase()) });
    };
    return () => { globalThis.fetch = previous; };
  };
  resetIsolateState();
  const login = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((login.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(A), "C 관리자 로그인 쿠키");

  await section("C #1 예전 역할 바꾸기(1,000줄 밖 소유자)", async () => {
    const BIGO = uuidOf("c2-hh-bigo");
    db.households.push({ id: BIGO, name: "참여자 많은 방", invite_code: "CCBIGO01", created_at: "2026-08-01T00:00:00.000Z" });
    const first = uuidOf("c2-bigo-member-0");
    for (let j = 0; j < 1100; j += 1) {
      const uid = j === 0 ? first : uuidOf(`c2-bigo-member-${j}`);
      db.users.push({ id: uid, kakao_user_key: hex(`c2-bigo-chat-${j}`).slice(0, 40), nickname: `방사람${j}`, created_at: "2026-06-01T00:00:00.000Z" });
      db.household_members.push({ household_id: BIGO, user_id: uid, role: "member", created_at: new Date(Date.parse("2026-08-01T01:00:00.000Z") + j * 1000).toISOString() });
    }
    // 소유자 줄은 어느 차례로 읽어도(넣은 차례·참여 시각·사용자 번호) 1,000줄 밖이다.
    const OWNER = "ffffffff-ffff-4fff-afff-fffffffffff1";
    db.users.push({ id: OWNER, kakao_user_key: hex("c2-bigo-owner").slice(0, 40), nickname: "큰방주인", created_at: "2026-06-01T00:00:00.000Z" });
    db.household_members.push({ household_id: BIGO, user_id: OWNER, role: "owner", created_at: "2026-08-02T00:00:00.000Z" });
    const promoted = await send(fx, "/admin/member/update", { household_id: BIGO, user_id: first, role: "owner" }, A);
    ok(where(promoted).includes("이미 소유자가 있습니다") && owners(BIGO).join(",") === OWNER, `C #1 예전 역할 바꾸기는 1,000줄 밖의 소유자를 보고 둘째 소유자를 만들지 않는다 (${where(promoted).slice(0, 120)} · 소유자 ${owners(BIGO).length})`);
    eq(membersOf(BIGO).find((m) => m.user_id === first)?.role, "member", "C #1 대상의 역할은 그대로");
    const restore = rewriteFetch(pgUuidCase);
    let upper;
    try { upper = await traced(() => send(fx, "/admin/member/update", { household_id: BIGO.toUpperCase(), user_id: first, role: "owner" }, A)); } finally { restore(); }
    ok(where(upper).includes("이미 소유자가 있습니다") && owners(BIGO).join(",") === OWNER, "C #1 대문자 번호로 보내도 둘째 소유자를 만들지 않는다");
    ok(upper.events.includes(`claim:household-settings-rmw:${BIGO}`) && !upper.events.some((e) => e.includes(BIGO.toUpperCase())), `C #1 예전 역할 바꾸기의 잠금 키는 표준 번호(새 양도와 같은 잠금) (${upper.events.filter((e) => e.startsWith("claim:")).join(" ")})`);
    // 소유자로 적힌 줄이 읽는 상한(50줄)에 닿으면 다 읽었는지 모르니 판정하지 않는다(닫힌 쪽).
    const MANY = home("many-owners", "소유자 줄 많은 가계부", "2026-08-05T00:00:00.000Z");
    for (let j = 0; j < 50; j += 1) db.household_members.push({ household_id: MANY.id, user_id: uuidOf(`c2-many-owner-${j}`), role: "owner", created_at: "2026-08-05T01:00:00.000Z" });
    const ownersBefore = owners(MANY.id).length;
    const demote = await send(fx, "/admin/member/update", { household_id: MANY.id, user_id: MANY.owner, role: "member" }, A);
    ok(where(demote).includes("소유자로 적힌 줄이 너무 많아 역할을 바꾸지 않았습니다") && owners(MANY.id).length === ownersBefore, `C #1 소유자 줄이 상한에 닿으면 역할을 바꾸지 않는다 (${where(demote).slice(0, 120)})`);
  });

  await section("C #5 예전 이름 바꾸기·사용자 이름 바꾸기(가계부 잠금)", async () => {
    const RENO = home("reno", "예전 화면 이름", "2026-08-06T00:00:00.000Z");
    const restore = rewriteFetch(pgUuidCase);
    let renamed;
    try { renamed = await traced(() => send(fx, "/admin/household/update", { id: RENO.id.toUpperCase(), name: "예전 화면 새 이름" }, A)); } finally { restore(); }
    ok(renamed.location.includes("msg=updated") && nameOf(RENO.id) === "예전 화면 새 이름", `C #5 예전 이름 바꾸기(대문자 번호) (${renamed.location})`);
    ok(insideHouseholdLock(renamed.events, RENO.id, "PATCH:households") && !renamed.events.some((e) => e.includes(RENO.id.toUpperCase())), `C #5 예전 이름 바꾸기는 DB 에서 읽은 표준 번호의 가계부 잠금 안에서 (${renamed.events.join(" ")})`);
    holdLock(`household-settings-rmw:${RENO.id}`);
    let busy;
    try { busy = await send(fx, "/admin/household/update", { id: RENO.id, name: "잠금 중 이름" }, A); } finally { dropLock(`household-settings-rmw:${RENO.id}`); }
    ok(busy.location.includes("err=household_update_failed") && nameOf(RENO.id) === "예전 화면 새 이름", `C #5 그 가계부 잠금(삭제·관리 화면 이름 바꾸기와 같은 잠금)이 잡혀 있으면 바꾸지 않는다 (${busy.location})`);
    const userRenamed = await traced(() => send(fx, "/my/household/update", { household_id: "house-home", month: "2026-12", household_name: "우리집 새 이름" }, fx.cookie));
    ok(userRenamed.location.includes("msg=household_updated") && nameOf("house-home") === "우리집 새 이름" && insideHouseholdLock(userRenamed.events, "house-home", "PATCH:households"), `C #5 사용자 이름 바꾸기도 가계부 잠금 안에서 (${userRenamed.events.join(" ")})`);
    holdLock("household-settings-rmw:house-home");
    let userBusy;
    try { userBusy = await send(fx, "/my/household/update", { household_id: "house-home", month: "2026-12", household_name: "잠금 중 이름" }, fx.cookie); } finally { dropLock("household-settings-rmw:house-home"); }
    ok(userBusy.location.includes("err=household_update_failed") && nameOf("house-home") === "우리집 새 이름", `C #5 잠금이 잡혀 있으면 사용자 이름 바꾸기도 바꾸지 않는다 (${userBusy.location})`);
    // 통합 때 더함 — 첫 설정 화면의 이름 저장(/my/setup/name)도 같은 잠금 안에서, 잠금이 잡혀 있으면 바꾸지 않는다.
    const setupRenamed = await traced(() => send(fx, "/my/setup/name", { household_id: "house-home", month: "2026-12", household_name: "설정 화면 새 이름" }, fx.cookie));
    ok(setupRenamed.location.includes("msg=household_updated") && nameOf("house-home") === "설정 화면 새 이름" && insideHouseholdLock(setupRenamed.events, "house-home", "PATCH:households"), `C #5 첫 설정의 이름 저장도 가계부 잠금 안에서 (${setupRenamed.location} · ${setupRenamed.events.join(" ")})`);
    holdLock("household-settings-rmw:house-home");
    let setupBusy;
    try { setupBusy = await send(fx, "/my/setup/name", { household_id: "house-home", month: "2026-12", household_name: "잠금 중 설정 이름" }, fx.cookie); } finally { dropLock("household-settings-rmw:house-home"); }
    ok(setupBusy.location.includes("err=household_update_failed") && nameOf("house-home") === "설정 화면 새 이름", `C #5 잠금이 잡혀 있으면 첫 설정의 이름 저장도 바꾸지 않는다 (${setupBusy.location})`);
  });

  await section("C #7 예전 관리자 삭제(대문자 번호 — 표준형으로)", async () => {
    const UPD = home("upd", "대문자 예전 삭제", "2026-08-07T00:00:00.000Z");
    db.accountbook_settings.push(
      { key: `cursor:v1:${UPD.id}:${UPD.owner}`, value: "{}" },
      { key: `home-layout:v1:${UPD.id}:${UPD.owner}`, value: "{}" },
      { key: `admin_log_v229154:${UPD.id}:20261101000000000-c2c2c2c2`, value: JSON.stringify({ at: "2026-11-01T00:00:00.000Z", action: "rename" }) },
    );
    const restore = rewriteFetch(pgUuidCase);
    const restoreRpc = pgUuidRpcBody();
    let gone;
    try { gone = await traced(() => send(fx, "/admin/household/delete", { id: UPD.id.toUpperCase(), confirm_text: "삭제" }, A)); } finally { restoreRpc(); restore(); }
    eq(gone.location, "/households?msg=deleted", "C #7 예전 관리자 삭제가 대문자 번호로도 끝난다");
    ok(!exists(UPD.id), "C #7 가계부가 지워졌다");
    ok(gone.events.includes(`claim:transaction-import:${UPD.id}`) && gone.events.includes(`claim:household-settings-rmw:${UPD.id}`) && !gone.events.some((e) => e.includes(UPD.id.toUpperCase())), `C #7 첫 잠금(가져오기)부터 표준 번호 (${gone.events.filter((e) => e.startsWith("claim:")).join(" ")})`);
    eq(keysWith(UPD.id).join(","), "", "C #7 표준 번호의 글자 키 줄(화면 기억·처리 기록)까지 지웠다");
    // 공용 삭제 진입점 자체도 첫 잠금 전에 표준형으로 바꾼다 — 부르는 쪽이 대문자 번호를 넘겨도 같은 잠금·같은 줄(모듈을 바로 불러 본다).
    const { purgeHouseholdData } = await import("../src/modules/my/households-lifecycle.js");
    const UPP = home("upp", "공용 삭제 대문자", "2026-08-07T01:00:00.000Z");
    db.accountbook_settings.push({ key: `cursor:v1:${UPP.id}:${UPP.owner}`, value: "{}" });
    const restoreDirect = rewriteFetch(pgUuidCase);
    const restoreDirectRpc = pgUuidRpcBody();
    let direct;
    try { direct = await traced(async () => ({ result: await purgeHouseholdData({ ...fx.env, __AB_DB_BUDGET: { used: 0, limit: 50 } }, UPP.id.toUpperCase(), { opsPath: "/validation/purge" }) })); } finally { restoreDirectRpc(); restoreDirect(); }
    ok(!exists(UPP.id) && direct.events.includes(`claim:transaction-import:${UPP.id}`) && direct.events.includes(`claim:household-settings-rmw:${UPP.id}`) && !direct.events.some((e) => e.includes(UPP.id.toUpperCase())), `C #7 purgeHouseholdData 는 대문자 번호를 받아도 첫 잠금부터 표준 번호 (${direct.events.filter((e) => e.startsWith("claim:")).join(" ")})`);
    ok(keysWith(UPP.id).length === 0 && Array.isArray(direct.result?.cleanupPending) && direct.result.cleanupPending.length === 0, `C #7 그 표준 번호의 글자 키 줄까지 지우고 결과의 cleanupPending 은 빈 배열 (${JSON.stringify(direct.result?.cleanupPending)})`);
  });

  await section("C #6·#8 삭제 뒤 정리가 남으면 — 남은 줄 정리", async () => {
    const screenDown = (hid) => intercept(({ url, method }) => (method === "DELETE" && String(url.searchParams.get("or") || "").includes(`cursor:v1:${hid}:`) ? failure(503) : null));
    const CLN = home("cln", "정리 남을 가계부", "2026-08-08T00:00:00.000Z");
    db.accountbook_settings.push({ key: `cursor:v1:${CLN.id}:${CLN.owner}`, value: "{}" }, { key: `home-layout:v1:${CLN.id}:${CLN.owner}`, value: "{}" });
    const seen = opsNow();
    let down = screenDown(CLN.id);
    let res;
    try { res = await send(fx, "/admin/households/delete", { household_id: CLN.id, confirm_name: "정리 남을 가계부" }, A); } finally { down(); }
    ok(!exists(CLN.id) && keysWith(CLN.id).length === 2, "C #6 (장면) 가계부는 지웠고 화면 기억 줄 정리만 실패했다");
    eq(res.location, `/admin/households/${CLN.id}?msg=deleted_cleanup_left`, "C #6 정리가 남으면 ‘지웠다’ 로 끝내지 않고 그 id 의 주소로");
    const events = opsSince(seen);
    eq(events.filter((e) => e.kind === "household_cleanup_pending").map((e) => `${e.label}|${e.detail}`).join(";"), `가계부 ${CLN.id}|steps screen_rows`, "C #6 운영 사건 하나에 가계부 번호와 남은 단계");
    ok(!JSON.stringify(events).includes(CLN.owner), "C #6 운영 사건에 사용자 ID 가 없다");
    const left = await get(fx, res.location, A);
    ok(left.status === 404 && left.text.split("가계부는 지웠지만 정리하지 못한 줄이 남았어요").length === 2 && left.text.includes('action="/admin/households/clear-logs"') && left.text.includes(">남은 줄 정리</button>"), "C #6 그 주소가 ‘가계부는 지웠지만 정리하지 못한 줄이 남았어요’ 를 한 번 보이고 [남은 줄 정리] 단추를 둔다");
    const readDown = intercept(({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/households" && url.searchParams.get("id") === `eq.${CLN.id}` && url.searchParams.get("select") === "id" ? failure(503) : null));
    let unreadable;
    try { unreadable = await send(fx, "/admin/households/clear-logs", { household_id: CLN.id }, A); } finally { readDown(); }
    ok(unreadable.location.includes("err=admin_action_failed") && keysWith(CLN.id).length === 2, `C #8 가계부가 있는지 읽지 못하면 남은 줄을 지우지 않는다 (${unreadable.location})`);
    const cleaned = await counted(() => send(fx, "/admin/households/clear-logs", { household_id: CLN.id }, A));
    eq(cleaned.location, "/admin/households?msg=admin_logs_cleared", "C #8 남은 줄 정리가 끝나면 목록으로");
    eq(keysWith(CLN.id).join(","), "", "C #8 남은 화면 기억 줄까지 정리했다");
    ok(cleaned.calls <= 15, `C #8 남은 줄 정리(남은 방 연결 없음)는 호출 ${cleaned.calls}회`);
    callCounts["C 남은 줄 정리(방 연결 없음)"] = cleaned.calls;
    const LIVE = home("live", "있는 가계부", "2026-08-09T00:00:00.000Z");
    db.accountbook_settings.push({ key: `cursor:v1:${LIVE.id}:${LIVE.owner}`, value: "{}" });
    const refused = await send(fx, "/admin/households/clear-logs", { household_id: LIVE.id }, A);
    ok(refused.location.startsWith(`/admin/households/${LIVE.id}`) && !refused.location.includes("msg=") && keysWith(LIVE.id).length === 1, `C #8 있는 가계부의 줄은 남은 줄 정리가 지우지 않는다 (${refused.location})`);
    const LGP = home("lgp", "예전 화면 정리 남음", "2026-08-10T00:00:00.000Z");
    db.accountbook_settings.push({ key: `cursor:v1:${LGP.id}:${LGP.owner}`, value: "{}" });
    down = screenDown(LGP.id);
    let legacy;
    try { legacy = await send(fx, "/admin/household/delete", { id: LGP.id, confirm_text: "삭제" }, A); } finally { down(); }
    ok(!exists(LGP.id) && legacy.location === `/admin/households/${LGP.id}?msg=deleted_cleanup_left`, `C #6 예전 관리자 삭제도 정리가 남으면 관리 화면의 그 id 주소로 (${legacy.location})`);
    // 지운 가계부를 가리키는 방 연결이 6개 남았다: 한 번에 50회 안에서 몫만큼 지우고, 남으면 다시 알린다(1:1 선택 정리는 거르지 않는다).
    const GHOST = uuidOf("c2-ghost-household");
    for (let k = 0; k < 6; k += 1) db.accountbook_settings.push({ key: kakaoGroupLinkItemSettingsKey(`c2-ghost-room-${k}`), value: JSON.stringify({ group_key: `c2-ghost-room-${k}`, household_id: GHOST, household_name: "방", invite_code: "", linked_by: "", linked_at: "2026-11-01T00:00:00.000Z" }) });
    const ghostLinks = () => db.accountbook_settings.filter((row) => String(row.key).startsWith("kakao_group_link_v2254:") && String(row.value).includes(GHOST)).length;
    const rounds = [];
    for (let round = 0; round < 4 && ghostLinks() > 0; round += 1) {
      const before = ghostLinks();
      const step = await counted(() => send(fx, "/admin/households/clear-logs", { household_id: GHOST }, A));
      rounds.push(`${before}→${ghostLinks()} ${step.calls}회 ${step.location.replace(/^.*\?/, "")}`);
      ok(step.calls <= 50, `C #8 남은 방 연결 정리 한 번은 50회 안 (${step.calls}회)`);
    }
    callCounts["C 남은 줄 정리(방 연결 6개)"] = rounds.join(" / ");
    ok(ghostLinks() === 0 && rounds.length >= 2 && rounds[rounds.length - 1].endsWith("msg=admin_logs_cleared") && rounds.slice(0, -1).every((r) => r.endsWith("msg=deleted_cleanup_left")), `C #8 남은 방 연결 6개는 몫만큼씩 지우고 남으면 다시 알린다 (${rounds.join(" / ")})`);
  });

  await section("C #1(CSV) 명단 1,000줄 밖의 지금 참여자 이름", async () => {
    const CSVH = home("csvh", "참여자 많은 가계부", "2026-08-11T00:00:00.000Z");
    db.household_members.find((m) => m.household_id === CSVH.id && m.user_id === CSVH.owner).created_at = "2026-08-12T00:00:00.000Z";
    for (let j = 0; j < 1000; j += 1) {
      const uid = uuidOf(`c2-csv-front-${j}`);
      db.users.push({ id: uid, kakao_user_key: hex(`c2-csv-front-${j}`).slice(0, 40), nickname: `앞사람${j}`, created_at: "2026-06-01T00:00:00.000Z" });
      db.household_members.push({ household_id: CSVH.id, user_id: uid, role: "member", created_at: new Date(Date.parse("2026-08-11T01:00:00.000Z") + j * 1000).toISOString() });
    }
    const LATE = uuidOf("c2-csv-late");
    db.users.push({ id: LATE, kakao_user_key: "kakao_login:c2-csv-late", nickname: "늦게온사람", created_at: "2026-06-01T00:00:00.000Z" });
    db.household_members.push({ household_id: CSVH.id, user_id: LATE, role: "member", created_at: "2026-08-13T00:00:00.000Z" });
    const LEFT = uuidOf("c2-csv-left");
    const tx = (id, user, memo) => db.transactions.push({ id, household_id: CSVH.id, user_id: user, transaction_date: "2026-11-05", type: "expense", amount: 5300, category: "식비", memo, payment_method: "카드", source: "web", raw_text: memo, created_at: "2026-11-05T03:00:00.000Z" });
    tx("tx-c2-late", LATE, "늦게 온 사람 점심"); tx("tx-c2-owner", CSVH.owner, "주인 점심"); tx("tx-c2-left", LEFT, "나간 사람 점심");
    const csv = await counted(() => get(fx, `/admin/households/backup.csv?household_id=${CSVH.id}`, A));
    const lineOf = (memo) => csv.text.split(/\r?\n/).find((line) => line.includes(memo)) || "";
    ok(csv.status === 200 && lineOf("늦게 온 사람 점심").includes("늦게온사람") && !lineOf("늦게 온 사람 점심").includes("이전 구성원"), `C #1 관리자 CSV: 명단 1,000줄 밖의 지금 참여자는 이름으로 (${csv.status} ${lineOf("늦게 온 사람 점심").slice(0, 120)})`);
    ok(lineOf("주인 점심") && !lineOf("주인 점심").includes("이전 구성원"), `C #1 관리자 CSV: 1,000줄 밖의 소유자도 ‘이전 구성원’ 이 아니다 (${lineOf("주인 점심").slice(0, 120)})`);
    ok(lineOf("나간 사람 점심").includes("이전 구성원"), "C #1 관리자 CSV: 나간 사람은 그대로 ‘이전 구성원’");
    ok(csv.calls <= 50, `C #1 관리자 CSV 의 호출 ${csv.calls}회`);
    callCounts["C 관리자 CSV(명단 밖 2명 보충)"] = csv.calls;
    // 사용자 백업 CSV(/my/backup.csv?range=all)도 같은 함수 — 명단 앞을 1,000명으로 채워 기록이 있는 지금 참여자 둘을 명단 밖으로 보낸다.
    const userCsv = () => get(fx, "/my/backup.csv?household_id=house-home&range=all", fx.cookie);
    const previous = (text) => String(text || "").split("이전 구성원").length - 1;
    const baseline = await userCsv();
    for (let j = 0; j < 1000; j += 1) db.household_members.push({ household_id: "house-home", user_id: `c2-front-${String(j).padStart(4, "0")}`, role: "member", created_at: "2026-06-30T00:00:00.000Z" });
    let after;
    try { after = await userCsv(); } finally { for (let i = db.household_members.length - 1; i >= 0; i -= 1) if (String(db.household_members[i].user_id).startsWith("c2-front-")) db.household_members.splice(i, 1); }
    ok(baseline.status === 200 && after.status === 200 && previous(after.text) === previous(baseline.text) && after.text.includes("Bin"), `C #1 사용자 백업 CSV: 명단 1,000줄 밖으로 밀린 지금 참여자도 ‘이전 구성원’ 이 아니다 (이전 구성원 ${previous(baseline.text)} → ${previous(after.text)} · ${after.status})`);
  });

  await section("C #27 CSV — 호출 몫이 모자라면 backup_budget", async () => {
    const BUD = home("bud", "기록한 사람 많은 가계부", "2026-08-14T00:00:00.000Z");
    for (let j = 0; j < 1000; j += 1) db.household_members.push({ household_id: BUD.id, user_id: uuidOf(`c2-bud-front-${j}`), role: "member", created_at: "2026-08-13T00:00:00.000Z" });
    const late = (from, to) => {
      for (let j = from; j < to; j += 1) {
        const uid = uuidOf(`c2-bud-late-${j}`);
        db.household_members.push({ household_id: BUD.id, user_id: uid, role: "member", created_at: "2026-08-15T00:00:00.000Z" });
        db.transactions.push({ id: `tx-c2-bud-${j}`, household_id: BUD.id, user_id: uid, transaction_date: "2026-11-06", type: "expense", amount: 1000, category: "식비", memo: `기록 ${j}`, payment_method: "카드", source: "web", raw_text: `기록 ${j}`, created_at: "2026-11-06T03:00:00.000Z" });
      }
    };
    const previousOf = (text) => String(text || "").split("이전 구성원").length - 1;
    // 명단 밖 기록한 사람 2,400명(100명씩 24번): 명단을 사용자 줄과 함께 읽었으니 보충도 한 번씩이라 몫 안에서 다 읽는다(조각마다 두 번으로 어림하면 여기서 거절한다).
    late(0, 2400);
    const fits = await counted(() => get(fx, `/admin/households/backup.csv?household_id=${BUD.id}`, A));
    ok(fits.status === 200 && previousOf(fits.text) === 0 && fits.calls <= 50, `C #27 명단 밖 2,400명은 이 요청의 몫 안에서 다 읽어 CSV 를 만든다 (${fits.status} · ${fits.calls}회 · 이전 구성원 ${previousOf(fits.text)} · ${fits.location})`);
    callCounts["C 관리자 CSV(명단 밖 2,400명 보충)"] = fits.calls;
    // 4,800명(48번)은 끝까지 읽을 몫이 없다 — 보충 읽기 전에 멈추고 몫 부족으로 알린다(4만 건 한도와 다른 까닭).
    late(2400, 4800);
    const csv = await counted(() => get(fx, `/admin/households/backup.csv?household_id=${BUD.id}`, A));
    eq(csv.location, `/admin/households/${BUD.id}?err=backup_budget`, `C #27 명단 밖 기록한 사람을 다 읽을 몫이 없으면 CSV 를 만들지 않고 몫 부족으로 알린다 (${csv.status} · ${csv.calls}회)`);
    ok(csv.calls <= 20, `C #27 몫 부족은 보충 읽기 전에 멈춘다 (${csv.calls}회)`);
    callCounts["C 관리자 CSV(명단 밖 4,800명 — 몫 부족)"] = csv.calls;
    const shown = await get(fx, csv.location, A);
    ok(shown.text.includes("한 요청의 저장소 호출 한도(50번) 안에서 기록을 끝까지 읽지 못해 CSV 를 만들지 않았어요"), "C #27 상세가 몫 부족(4만 건 한도와 다른 까닭)을 알린다");
    // 보충 중에 함께 읽기가 거절되면(드묾 — 그 뒤로는 사용자 줄을 따로 읽어 조각마다 두 번) 몫이 읽는 사이에 떨어진다. 사용자 백업 CSV 도 500 이 아니라 백업 화면의
    // 몫 부족 안내로 돌아간다(관리자 CSV 와 같은 함수).
    const support = globalThis.__AB_POSTGREST_EMBED_SUPPORT;
    const added = (row) => String(row?.user_id || "").startsWith("c2-mid-");
    for (let j = 0; j < 1000; j += 1) db.household_members.push({ household_id: "house-home", user_id: `c2-mid-front-${String(j).padStart(4, "0")}`, role: "member", created_at: "2026-06-30T00:00:00.000Z" });
    for (let j = 0; j < 2400; j += 1) {
      const uid = `c2-mid-late-${String(j).padStart(4, "0")}`;
      db.household_members.push({ household_id: "house-home", user_id: uid, role: "member", created_at: "2026-08-20T00:00:00.000Z" });
      db.transactions.push({ id: `tx-c2-mid-${j}`, household_id: "house-home", user_id: uid, transaction_date: "2026-11-07", type: "expense", amount: 1000, category: "식비", memo: `중간 ${j}`, payment_method: "카드", source: "web", raw_text: `중간 ${j}`, created_at: "2026-11-07T03:00:00.000Z" });
    }
    const rejectEmbed = intercept(({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/household_members" && String(url.searchParams.get("user_id") || "").startsWith("in.(") && String(url.searchParams.get("select") || "").includes("users(")
      ? new Response(JSON.stringify({ code: "PGRST200", message: "c2 embed rejected" }), { status: 400, headers: { "content-type": "application/json" } })
      : null));
    let mid;
    try { mid = await counted(() => get(fx, "/my/backup.csv?household_id=house-home&range=all", fx.cookie)); } finally {
      rejectEmbed();
      if (support) support.household_members_users = true;
      for (let i = db.household_members.length - 1; i >= 0; i -= 1) if (added(db.household_members[i])) db.household_members.splice(i, 1);
      for (let i = db.transactions.length - 1; i >= 0; i -= 1) if (added(db.transactions[i])) db.transactions.splice(i, 1);
    }
    ok(/^\/my\/backup\?/.test(mid.location) && mid.location.includes("err=backup_too_large") && !mid.location.includes("backup_too_large_all") && mid.calls <= 50, `C #27 사용자 백업 CSV: 보충 중에 몫이 떨어지면 500 이 아니라 몫 부족 안내로 (${mid.status} · ${mid.calls}회 · ${mid.location})`);
  });

  await section("C #13 관리자 /app — 최근 목록을 못 읽으면 503", async () => {
    const down = intercept(({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/households" && String(url.searchParams.get("order") || "").startsWith("created_at.desc") ? failure(503) : null));
    let shown;
    try { shown = await get(fx, "/app", A); } finally { down(); }
    ok(shown.status === 503 && shown.text.includes("가계부를 읽지 못했어요"), `C #13 관리자 /app 의 최근 가계부 목록 읽기가 실패하면 500 이 아니라 503 ‘가계부를 읽지 못했어요’ (${shown.status})`);
  });

  await section("C #23 진단·배포운영 점검 — 가계부 있음은 정확한 수로", async () => {
    const total = db.households.length;
    const sampleRead = ({ url, method }) => method === "GET" && url.pathname === "/rest/v1/households" && url.searchParams.get("select") === "id,name" && url.searchParams.get("limit") === "50";
    const countRead = ({ url, method }) => method === "HEAD" && url.pathname === "/rest/v1/households" && url.searchParams.get("select") === "id";
    let restore = intercept((request) => (sampleRead(request) ? failure(503) : null));
    let diag;
    try { diag = await get(fx, "/diagnostics", A); } finally { restore(); }
    ok(diag.status === 200 && !diag.text.includes("가계부가 없습니다") && diag.text.includes(`${total}개`) && diag.text.includes("가계부 목록을 읽지 못했습니다(확인 불가)"), `C #23 표본 읽기만 실패하면 정확한 수(${total}개)로 판정한다 — ‘가계부가 없습니다’ 가 아니다`);
    restore = intercept((request) => (sampleRead(request) || countRead(request) ? failure(503) : null));
    let both;
    let audit;
    try { both = await get(fx, "/diagnostics", A); audit = await get(fx, "/ops-audit", A); } finally { restore(); }
    ok(both.text.includes("가계부 수를 읽지 못했습니다(확인 불가).") && !both.text.includes("가계부가 없습니다"), "C #23 둘 다 못 읽으면 진단은 ‘확인 불가’");
    ok(audit.text.includes("<span>가계부</span><b>확인 불가</b>") && audit.text.includes("가계부 수를 읽지 못했습니다(확인 불가).") && !audit.text.includes("운영 전 /households에서 생성 필요"), "C #23 배포운영 점검도 ‘확인 불가’(‘생성 필요’ 가 아니다)");
  });

  await section("C #24 복구 계획의 가계부가 선택지에 없을 때", async () => {
    const CHOSEN = home("chosen", "고른 가계부", "2026-08-16T00:00:00.000Z");
    const ABSENT = uuidOf("c2-plan-absent");
    const plan = JSON.stringify({ app: "kakao-accountbook", mode: "candidate_plan_only_no_db_write", selected_count: 1, household_id: ABSENT, selected: [{ transaction_date: "2026-11-21", type: "expense", amount: 4100, category: "식비", memo: "복구 한 줄", payment_method: "현금", user_id: CHOSEN.owner }] });
    const fields = { plan_file: { file: plan }, household_id: CHOSEN.id, month: "2026-11", admin_password: fx.env.ADMIN_PASSWORD, confirm_text: "가져오기 적용" };
    const before = db.transactions.length;
    const absent = await upload(fx, "/backup/apply", fields, A);
    ok(absent.status === 400 && selectedOption(absent.text) === CHOSEN.id && absent.text.includes("계획의 가계부를 찾지 못해(지웠거나 다른 곳에서 만든 파일) 선택 칸은 그대로 두었습니다") && !absent.text.includes("바꿔 두었으니") && absent.text.includes("아무 행도 저장하지 않았습니다"), `C #24 적용: 계획의 가계부가 없으면 ‘바꿔 두었다’ 고 하지 않고 고른 가계부를 그대로 둔다 (${absent.status} ${selectedOption(absent.text).slice(0, 8)})`);
    const readDown = intercept(({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/households" && String(url.searchParams.get("id") || "").includes(ABSENT) ? failure(503) : null));
    let unreadable;
    try { unreadable = await upload(fx, "/backup/apply", fields, A); } finally { readDown(); }
    ok(unreadable.status === 400 && selectedOption(unreadable.text) === CHOSEN.id && unreadable.text.includes("계획의 가계부를 지금 읽지 못해 선택 칸은 그대로 두었습니다") && !unreadable.text.includes("바꿔 두었으니"), `C #24 적용: 계획의 가계부를 읽지 못하면 그렇다고 알리고 고른 가계부를 그대로 둔다 (${unreadable.status})`);
    const finalCheck = await upload(fx, "/backup/final-check", { plan_file: { file: plan }, household_id: CHOSEN.id, month: "2026-11", admin_password: fx.env.ADMIN_PASSWORD }, A);
    ok(finalCheck.status === 400 && selectedOption(finalCheck.text) === CHOSEN.id && finalCheck.text.includes("계획의 가계부를 찾지 못해") && !finalCheck.text.includes("바꿔 두었으니"), `C #24 최종 확인도 같다 (${finalCheck.status})`);
    // 백업 파일 후보 고르기(/backup/select)도 같다 — 백업의 가계부가 없으면 고른 가계부를 그대로 두고, 있으면 예전처럼 그 가계부로 바꿔 둔다.
    const backupOf = (hid) => JSON.stringify({ app: "kakao-accountbook", version: "V22.9.154", exported_at: "2026-12-01T00:00:00.000Z", scope: { month: "2026-11", household_id: hid }, households: [], transactions: [], household_members: {}, budgets: {}, recurring: {}, categories: {} });
    const pickAbsent = await upload(fx, "/backup/select", { backup_file: { file: backupOf(ABSENT) }, household_id: CHOSEN.id, month: "2026-11" }, A);
    ok(pickAbsent.status === 400 && selectedOption(pickAbsent.text) === CHOSEN.id && pickAbsent.text.includes("백업의 가계부를 찾지 못해(지웠거나 다른 곳에서 만든 파일) 선택 칸은 그대로 두었습니다") && !pickAbsent.text.includes("바꿔 두었으니"), `C #24 후보 고르기: 백업의 가계부가 없으면 ‘바꿔 두었다’ 고 하지 않는다 (${pickAbsent.status} ${selectedOption(pickAbsent.text).slice(0, 8)})`);
    const pickPresent = await upload(fx, "/backup/select", { backup_file: { file: backupOf("house-trip") }, household_id: CHOSEN.id, month: "2026-11" }, A);
    ok(pickPresent.status === 400 && selectedOption(pickPresent.text) === "house-trip" && pickPresent.text.includes("선택 칸을 백업의 가계부로 바꿔 두었으니"), `C #24 후보 고르기: 백업의 가계부가 선택지에 있으면 예전처럼 그 가계부로 바꿔 둔다 (${pickPresent.status} ${selectedOption(pickPresent.text)})`);
    // 가계부가 다르다는 까닭이 아닐 때(모든 가계부 백업을 가계부 없이 올림)는 ‘바꿔 두었다’ 를 말하지 않는 예전 안내 그대로다 — 가계부 선택 확인을 거치지 않는다.
    const pickAll = await upload(fx, "/backup/select", { backup_file: { file: backupOf("") }, household_id: "", month: "2026-11" }, A);
    ok(pickAll.status === 400 && pickAll.text.includes("복구할 가계부를 하나 고른 뒤") && !pickAll.text.includes("찾지 못해(지웠거나") && !pickAll.text.includes("지금 읽지 못해"), `C #24 후보 고르기: 다른 까닭(모든 가계부 백업을 가계부 없이 올림)은 예전 안내 그대로 (${pickAll.status})`);
    eq(db.transactions.length, before, "C #24 아무 행도 저장하지 않았다");
  });

  await section("C #26 내보내기 — 지운 줄이 없으면 ‘내보냈다’ 고 하지 않는다", async () => {
    const RMV = home("rmv", "내보내기 경주", "2026-08-17T00:00:00.000Z");
    const MR = uuidOf("c2-rmv-member");
    db.users.push({ id: MR, kakao_user_key: "kakao_login:c2-rmv", nickname: "경주구성원", created_at: "2026-06-01T00:00:00.000Z" });
    const join = () => db.household_members.push({ household_id: RMV.id, user_id: MR, role: "member", created_at: "2026-08-17T01:00:00.000Z" });
    // 앞선 확인 뒤 지우기 직전에 다른 요청이 그 줄을 지웠다 — 지운 줄이 없는 DELETE.
    const vanish = () => intercept(({ url, method }) => {
      if (method !== "DELETE" || url.pathname !== "/rest/v1/household_members" || url.searchParams.get("user_id") !== `eq.${MR}`) return null;
      for (let i = db.household_members.length - 1; i >= 0; i -= 1) if (db.household_members[i].household_id === RMV.id && db.household_members[i].user_id === MR) db.household_members.splice(i, 1);
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    });
    join();
    let stop = vanish();
    let viaConsole;
    try { viaConsole = await send(fx, "/admin/households/remove-member", { household_id: RMV.id, user_id: MR, return_to: `/admin/households/${RMV.id}` }, A); } finally { stop(); }
    ok(!logsOf(RMV.id).some((row) => row.action === "remove") && !viaConsole.location.includes("msg=member_removed"), `C #26 관리 화면 내보내기: 지운 줄이 없으면 ‘내보냄’ 처리 기록을 쓰지 않는다 (${where(viaConsole).slice(0, 120)})`);
    join();
    stop = vanish();
    let viaLegacy;
    try { viaLegacy = await send(fx, "/admin/member/remove", { household_id: RMV.id, user_id: MR }, A); } finally { stop(); }
    ok(where(viaLegacy).includes("삭제할 참여자를 찾지 못했습니다") && !viaLegacy.location.includes("msg=member_removed"), `C #26 예전 내보내기도 지운 줄이 없으면 ‘내보냈다’ 고 하지 않는다 (${where(viaLegacy).slice(0, 120)})`);
    join();
    const real = await send(fx, "/admin/households/remove-member", { household_id: RMV.id, user_id: MR, return_to: `/admin/households/${RMV.id}` }, A);
    ok(!membersOf(RMV.id).some((m) => m.user_id === MR) && logsOf(RMV.id).some((row) => row.action === "remove"), `C #26 실제로 지우면 내보내고 처리 기록을 남긴다 (${where(real).slice(0, 120)})`);
  });

  await section("C 내보낸 함수의 꼴(통합 계약)", async () => {
    const lifecycle = await import("../src/modules/my/households-lifecycle.js");
    const canon = lifecycle.canonicalHouseholdIdV229154;
    eq(canon(" {ABCDEF01-2345-4678-89AB-CDEF01234567} "), "abcdef01-2345-4678-89ab-cdef01234567", "C canonicalHouseholdIdV229154: 중괄호·대문자 → 소문자 표준형");
    eq(canon("ABCDEF0123454678 89AB-CDEF01234567".replace(" ", "")), "abcdef01-2345-4678-89ab-cdef01234567", "C canonicalHouseholdIdV229154: 하이픈 없는 꼴도 표준형");
    eq(canon(" house-home "), "house-home", "C canonicalHouseholdIdV229154: uuid 가 아닌 번호는 앞뒤 빈칸만 뗀다");
    const refusal = lifecycle.householdPurgeRefusalCodeV229154;
    const rowLimit = Object.assign(new Error("조회 결과가 안전 한도 1000건을 넘었습니다."), { code: "row_limit_exceeded", limit: 1000 });
    eq(refusal(rowLimit), "household_delete_rows_too_many", "C 거절 까닭: 줄 수(row_limit_exceeded)");
    eq(refusal(Object.assign(new Error("몫"), { code: "row_limit_exceeded", budget: true })), "household_delete_too_large", "C 거절 까닭: 읽을 몫 부족(row_limit_exceeded + budget)");
    eq(refusal(new Error("household_purge_too_large")), "household_delete_too_large", "C 거절 까닭: 삭제의 호출 몫");
    eq(refusal(Object.assign(new Error("budget"), { code: "supabase_subrequest_budget_before_dispatch" })), "household_delete_too_large", "C 거절 까닭: 호출 전 몫 부족");
    eq(refusal(new Error("household_purge_scope_too_large")), "household_delete_scope_too_large", "C 거절 까닭: 범위(앱)");
    eq(refusal(new Error('Supabase 400: {"code":"P0001","message":"household_purge_scope_too_large"}')), "household_delete_scope_too_large", "C 거절 까닭: 범위(삭제 함수)");
    eq(refusal(new Error("household_import_busy")), "", "C 거절 까닭이 아니면 빈 글자(부르는 쪽의 예전 판정)");
    const cleanup = lifecycle.cleanupDeletedHouseholdLeftoversV229154;
    const invalid = await cleanup({ ...fx.env, __AB_DB_BUDGET: { used: 0, limit: 50 } }, "bad id!");
    eq(JSON.stringify(invalid), JSON.stringify({ status: "invalid", cleanupPending: [] }), "C cleanupDeletedHouseholdLeftoversV229154: 번호 꼴이 아니면 invalid(저장소를 부르지 않는다)");
    const live = await cleanup({ ...fx.env, __AB_DB_BUDGET: { used: 0, limit: 50 } }, "house-trip");
    eq(JSON.stringify(live), JSON.stringify({ status: "exists", cleanupPending: [] }), "C cleanupDeletedHouseholdLeftoversV229154: 있는 가계부는 exists(지우지 않는다)");
  });

  await section("C #27 삭제 거절의 까닭 — 줄 수·범위", async () => {
    const R1K = home("r1k", "참여자 천 명 넘는 가계부", "2026-08-18T00:00:00.000Z");
    for (let j = 0; j < 1001; j += 1) db.household_members.push({ household_id: R1K.id, user_id: uuidOf(`c2-r1k-${j}`), role: "member", created_at: "2026-08-18T01:00:00.000Z" });
    const rows = await send(fx, "/admin/households/delete", { household_id: R1K.id, confirm_name: "참여자 천 명 넘는 가계부" }, A);
    ok(rows.location.includes("err=household_delete_rows_too_many") && exists(R1K.id), `C #27 관리 화면: 참여자가 1,000줄을 넘으면 줄 수 까닭으로 (${rows.location})`);
    const rowsPage = await get(fx, rows.location, A);
    ok(rowsPage.text.includes("참여자나 첫 기록 표식이 1,000개를 넘어 한 번에 다 읽을 수 없어요") && rowsPage.text.includes("가계부는 지우지 않았어요"), "C #27 관리 화면이 줄 수 까닭을 알린다");
    const legacyRows = await send(fx, "/admin/household/delete", { id: R1K.id, confirm_text: "삭제" }, A);
    ok(legacyRows.location.includes("err=household_delete_rows_too_many") && exists(R1K.id), `C #27 예전 화면도 줄 수 까닭 (${legacyRows.location})`);
    const legacyPage = await get(fx, legacyRows.location, A);
    ok(legacyPage.text.includes("참여자나 첫 기록 표식이 1,000개를 넘어 한 번에 삭제할 수 없습니다"), "C #27 예전 화면이 줄 수 까닭을 알린다");
    const SCP = home("scp", "방이 아주 많은 가계부", "2026-08-19T00:00:00.000Z");
    const legacyRow = db.accountbook_settings.find((row) => row.key === "kakao_group_links");
    const saved = legacyRow ? legacyRow.value : null;
    const map = legacyRow ? JSON.parse(typeof legacyRow.value === "string" ? legacyRow.value : JSON.stringify(legacyRow.value || {})) : {};
    for (let k = 0; k < 1001; k += 1) map[`c2-scope-room-${k}`] = { household_id: SCP.id };
    if (legacyRow) legacyRow.value = JSON.stringify(map); else db.accountbook_settings.push({ key: "kakao_group_links", value: JSON.stringify(map) });
    let scope;
    try { scope = await send(fx, "/admin/households/delete", { household_id: SCP.id, confirm_name: "방이 아주 많은 가계부" }, A); } finally {
      const at = db.accountbook_settings.findIndex((row) => row.key === "kakao_group_links");
      if (saved === null) db.accountbook_settings.splice(at, 1); else db.accountbook_settings[at].value = saved;
    }
    ok(scope.location.includes("err=household_delete_scope_too_large") && exists(SCP.id), `C #27 관리 화면: 이어진 방이 1,000개를 넘으면 범위 까닭으로 (${scope.location})`);
    const scopePage = await get(fx, scope.location, A);
    ok(scopePage.text.includes("이어진 단톡방이나 가져오기 기록이 1,000개를 넘어 한 번에 지울 수 없어요"), "C #27 관리 화면이 범위 까닭을 알린다");
  });
}));

if (failures.length) {
  console.error(`FAIL: V22.9.154 관리 화면 — ${failures.length} of ${checks} checks`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`PASS: V22.9.154 관리 화면 — 권한(같은 출처 증거)·최근 순 목록·id 로 바로 읽는 상세(참여자 1,200명)·통합 찾기(채팅 키 없음)·소유자 한 명(되돌림)·회원 번호로 넣기(확인·겹침·사이 바뀜)·이름 확인 삭제(사이 바뀜)·처리 기록(잠금 안)·관리 틀·사용자 화면 그대로·정확한 수 — 저장소 호출 목록 ${callCounts.list}·상세 ${callCounts.detail}(참여자 셋 ${callCounts.detail3}·1,200명 ${callCounts.big})·찾기 많아야 ${callCounts.find}·확인 화면 ${callCounts.confirm}·CSV ${callCounts.csv} (${checks} checks)`);
