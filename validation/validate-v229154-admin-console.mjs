// V22.9.154 관리 화면(문의 처리) 검사.
//
// ── 무엇을 보나 ──
//  사용자 2026-12-03 “관리자 로그인하고 들어가면 화면이 엉망이야 좌측 탭 메뉴부터 필터 검색 아이디조회 등등 … 삭제나 가계부 권한 위임 등 문의사항이
//  너무 많이와 찾기도 힘들고 … 가계부 목록도 이름이 다 똑같아서 힘들어”. 예전 관리자 가계부 목록(fetchAdminHouseholds)은 모든 가계부를 오래된 순으로
//  한도 없이 읽어 운영 API 가 1,000줄에서 잘랐다 — 1,000곳 뒤에 만든 가계부(가장 최근 가계부)는 어느 관리자 화면에서도 고를 수 없었다.
//  가계부 2,000곳 픽스처(PostgREST 흉내의 줄 상한 1,000 = 운영 API 와 같은 값)로 본다.
//   1 권한   새 주소는 관리자 세션만 — 로그인 없음·사용자 세션은 관리자 로그인으로 보내고, 사용자 세션의 POST 와 다른 출처 POST 는 아무것도 바꾸지 않는다.
//   2 목록   최근 순 · 30곳씩 쪽 · 마지막 쪽까지 잘림 없음 · 이름·기간·종류 거르기 · DB 호출 수 상한.
//   3 상세   목록을 읽지 않고 id 로 바로 읽는다(1,500번째·맨 처음·대문자 id) · 없는 id 는 404 · ?id= 는 바른 주소로 · DB 호출 수 상한.
//   4 찾기   붙여 넣은 주소(household_id=·/my?room=) · id 전체 · 앞 8자리(앞자리 범위 — 바로 옆 id 는 안 걸린다) · 회원 번호 · 초대코드 · 이름 · 로그인 이름.
//   5 처리   소유자 바꾸기(소유자 정확히 한 명, 전 소유자는 관리자, 소유자 둘이던 가계부도 한 명으로, 승인 대기는 거절) · 회원 번호로 넣기(구성원·소유자,
//            차단·없는 번호 거절) · 이름 바꾸기 · 역할 바꾸기·내보내기(옛 처리기) · 영구 삭제(이름이 틀리면 안 지움) · 처리 기록(값은 id·역할만).
//   6 틀     관리 화면마다 관리 메뉴·찾기 칸이 한 번씩, 사용자 앱 메뉴·아래 탭·옛 판 이름이 없다 · 메뉴 주소는 모두 응답 · 사용자 세션이 함께 있어도 관리 화면.
//   7 사용자 화면  사용자 범위 내비 출력이 바탕(dd349af4)과 바이트 같다(고정 sha256) · 사용자 화면에 관리 틀이 붙지 않는다.
//   8 가계부 고르기  fetchAdminHouseholds 는 맨 처음 가계부 + 최근 200곳 + 주소로 고른 가계부(1,000곳 밖도) · 계정 점검 화면이 1,500번째 가계부를 연다.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 실행: node validation/validate-v229154-admin-console.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { createHash } from "node:crypto";
import app from "../src/index.js";
import { BASE, ctx, fixture, intercept, withClock } from "./lib-audit-v22934.mjs";
import { renderUnifiedNav } from "../src/modules/web/unified-nav.js";
import { fetchAdminHouseholds } from "../src/modules/data/households-members-rows.js";
import { memberCodesForUsersV229121 } from "../src/modules/my/member-code.js";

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
async function send(fx, path, values, cookie = "", { origin = BASE, site = "same-origin" } = {}) {
  resetIsolateState();
  const response = await app.fetch(new Request(`${BASE}${path}`, {
    method: "POST",
    headers: { ...(cookie ? { cookie } : {}), "content-type": "application/x-www-form-urlencoded", origin, "sec-fetch-site": site, accept: "text/html" },
    body: new URLSearchParams(values).toString(),
  }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", text: await response.text() };
}
// 요청 하나가 저장소(/rest/v1/)를 몇 번 부르는지 센다(관리자 세션 확인 포함 — 운영의 요청당 상한 50 과 같은 셈).
async function counted(task) {
  let calls = 0;
  const restore = intercept(({ url }) => { if (url.pathname.startsWith("/rest/v1/")) calls += 1; return null; });
  try { return { ...(await task()), calls }; } finally { restore(); }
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
const kstDay = (iso) => new Date(Date.parse(iso) + 9 * 3600 * 1000).toISOString().slice(0, 10);

// 사용자 범위 내비(renderUnifiedNav 의 user) — 바탕 dd349af4 에서 같은 인자로 그린 출력의 sha256. 관리 틀은 관리자·운영 범위만 바꾸고 사용자 출력은
// 바이트 그대로여야 한다(사용자 화면 해시를 지키는 검사들과 소비 분석 화면 R3). 사용자 메뉴를 일부러 바꾸는 판은 이 값을 그 판 출력으로 새로 잰다.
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

await section("7 사용자 범위 내비 출력", async () => {
  const outputs = USER_NAV_CASES.map(([active, opts]) => renderUnifiedNav(active, opts));
  eq(createHash("sha256").update(outputs.join("\n\u0000\n")).digest("hex"), USER_NAV_SHA256_DD349AF4, "7 사용자 범위 내비 출력이 바탕(dd349af4)과 바이트 같다");
  ok(outputs.every((html) => !html.includes("adcNav") && !html.includes("adcBar")), "7 사용자 범위 내비에 관리 틀이 섞이지 않는다");
  ok(outputs.every((html) => userNavFound(html).length >= 3), "7 (검사 자체) 사용자 내비 표지가 사용자 출력에서 잡힌다");
  const admin = renderUnifiedNav("households");
  ok(admin.includes('<aside id="adcNav"') && admin.includes('data-nav-scope="admin"') && !admin.includes("abDesktopSidebar"), "7 옛 관리자 화면의 내비(인자 없는 households)는 관리 틀이다");
  const ops = renderUnifiedNav("skill-ops", { scope: "ops" });
  ok(ops.includes('<aside id="adcNav"') && ops.includes('data-nav-scope="ops"') && ops.includes('aria-current="page"'), "7 운영 범위도 관리 틀 — 지금 화면이 켜진다");
});

const N = 2000;
// 픽스처의 기본 가계부 두 곳(2026-07-01)보다 뒤 — 2026-07-10 부터 한 시간 간격(마지막 2026-09-30 무렵).
const T0 = Date.parse("2026-07-10T00:00:00.000Z");
const at = (i) => new Date(T0 + i * 3600 * 1000).toISOString();
const KIND = (i) => (i % 3 === 0 ? "room" : i % 3 === 1 ? "personal" : "web");
const NAME = (i) => (KIND(i) === "room" ? "이 방의 공동 가계부" : KIND(i) === "personal" ? "내 개인 가계부" : `우리집 ${i % 5}`);

await withClock("2026-12-03", () => fixture(async (fx) => {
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
  // 문의 장면에 쓰는 사람·가계부(모두 1,000곳 뒤 — 예전 목록에서는 고를 수 없던 곳).
  const T = homes[1499];
  const NAMED = homes[1234];
  db.households.find((h) => h.id === NAMED.id).name = "제주 한달살이 정산";
  const person = (label, nickname, day) => { const id = uuidOf(`person-${label}`); db.users.push({ id, kakao_user_key: `kakao_login:${label}`, nickname, created_at: `2026-11-${day}T03:00:00.000Z` }); return id; };
  const B = person("b", "민지", "20"); const P = person("p", "승인대기분", "20"); const C = person("c", "두번째소유자", "21");
  const X = person("x", "웹계정민지", "25"); const Y = person("y", "새소유자", "26"); const Z = person("z", "차단된분", "27"); const M = person("m", "구성원", "28");
  const OWN1 = homes[1800]; const OWN2 = homes[1801]; const ADD = homes[1802]; const DEL = homes[1803]; const REN = homes[1804]; const ROLE = homes[1805];
  db.household_members.push(
    { household_id: OWN1.id, user_id: B, role: "member", created_at: "2026-11-20T04:00:00.000Z" },
    { household_id: OWN1.id, user_id: P, role: "pending", created_at: "2026-11-20T05:00:00.000Z" },
    { household_id: OWN2.id, user_id: C, role: "owner", created_at: "2026-11-21T04:00:00.000Z" },
    { household_id: OWN2.id, user_id: B, role: "member", created_at: "2026-11-21T05:00:00.000Z" },
    { household_id: ADD.id, user_id: Z, role: "blocked", created_at: "2026-11-27T04:00:00.000Z" },
    { household_id: ROLE.id, user_id: M, role: "member", created_at: "2026-11-28T04:00:00.000Z" },
  );
  db.households.find((h) => h.id === DEL.id).name = "지울 가계부";
  (db.accountbook_user_identities ||= []).push({ user_id: X, provider: "local", provider_subject: "minji.web01", created_at: "2026-11-25T03:00:00.000Z" });
  for (let k = 0; k < 3; k += 1) db.transactions.push({ id: `tx-v229154-${k}`, household_id: T.id, user_id: T.owner, transaction_date: `2026-11-0${k + 1}`, type: "expense", amount: 1000 * (k + 1), category: "식비", memo: `점심 ${k}`, payment_method: "카드", source: "kakao", raw_text: `점심 ${k}`, created_at: `2026-11-0${k + 1}T03:00:00.000Z` });
  db.__max_rows = 1000;
  const codes = await memberCodesForUsersV229121(fx.env, [X, Y, Z, T.owner]);

  resetIsolateState();
  const loginResponse = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((loginResponse.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(A), "관리자 로그인 쿠키");
  const U = fx.cookie;
  const ordered = db.households.slice().sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : a.created_at < b.created_at ? 1 : -1));

  await section("1 권한", async () => {
    const paths = ["/admin/find?q=abc", "/admin/households", `/admin/households/${T.id}`, `/admin/households/backup.csv?household_id=${T.id}`, "/admin/users", `/admin/users/${X}`];
    for (const path of paths) {
      const none = await get(fx, path, "");
      ok(none.status === 303 && none.location.startsWith("/admin-view"), `1 로그인 없음 ${path} → 관리자 로그인 (${none.status} ${none.location})`);
      const user = await get(fx, path, U);
      ok(user.status === 303 && user.location.startsWith("/admin-view") && !user.text.includes(T.id), `1 사용자 세션 ${path} → 관리자 로그인 (${user.status} ${user.location})`);
    }
    const before = JSON.stringify([db.households.length, db.household_members.length, db.households.find((h) => h.id === OWN1.id).name]);
    const posts = [
      ["/admin/households/rename", { household_id: OWN1.id, name: "바뀐 이름" }],
      ["/admin/households/owner", { household_id: OWN1.id, user_id: B }],
      ["/admin/households/add-member", { household_id: OWN1.id, member_code: codes.get(X), role: "owner" }],
      ["/admin/households/member-role", { household_id: OWN1.id, user_id: B, role: "admin", return_to: `/admin/households/${OWN1.id}` }],
      ["/admin/households/remove-member", { household_id: OWN1.id, user_id: B, return_to: `/admin/households/${OWN1.id}` }],
      ["/admin/households/delete", { household_id: OWN1.id, confirm_name: NAME(1800) }],
    ];
    for (const [path, values] of posts) {
      const user = await send(fx, path, values, U);
      ok(user.status === 303 && !user.location.startsWith("/admin/households"), `1 사용자 세션 POST ${path} 는 처리하지 않는다 (${user.status} ${user.location})`);
      const cross = await send(fx, path, values, A, { origin: "https://evil.example", site: "cross-site" });
      ok(cross.status !== 303 || !cross.location.startsWith("/admin/households"), `1 다른 출처 POST ${path} 는 막힌다 (${cross.status} ${cross.location})`);
    }
    eq(JSON.stringify([db.households.length, db.household_members.length, db.households.find((h) => h.id === OWN1.id).name]), before, "1 막힌 POST 는 가계부·참여자를 바꾸지 않는다");
    const both = await get(fx, "/admin/households", `${A}; ${U}`);
    ok(both.status === 200 && both.text.includes('<aside id="adcNav"') && both.text.includes(ordered[0].id), "1 사용자 세션이 함께 있어도 /admin/households 는 관리자 목록");
    const userHouseholds = await get(fx, "/households", `${A}; ${U}`);
    ok(userHouseholds.status === 200 && !userHouseholds.text.includes('<aside id="adcNav"'), "1 /households 의 사용자 화면 동작은 그대로(사용자 세션이 먼저)");
  });

  await section("2 목록", async () => {
    const first = await counted(() => get(fx, "/admin/households", A));
    eq(first.status, 200, "2 목록 열림");
    const rows = linkIds(tableOf(first.text), "/admin/households");
    eq(rows.length, 30, "2 한 쪽 30곳");
    eq(rows.join(","), ordered.slice(0, 30).map((h) => h.id).join(","), "2 최근에 만든 순(만든 시각 → id)");
    ok(rows[0] === homes[N - 1].id, "2 가장 최근 가계부(예전 1,000줄 목록에서 빠지던 곳)가 첫 줄");
    ok(first.text.includes(`전체 ${(N + 2).toLocaleString("ko-KR")}곳 중 1–30`), "2 정확한 전체 수(잘리지 않은 수)");
    ok(first.text.includes('href="/admin/households?page=2"') && !first.text.includes("이전 쪽"), "2 첫 쪽은 다음 쪽만");
    callCounts.list = first.calls;
    ok(first.calls <= 8, `2 목록 DB 호출 ${first.calls}번 ≤ 8`);
    const tops = tableOf(first.text);
    ok(tops.includes('class="adcBadge room">단톡방') && tops.includes('class="adcBadge personal">1:1 개인') && tops.includes('class="adcBadge web">웹'), "2 종류 배지 세 가지");
    ok(tops.includes(`>${ordered[0].id.slice(0, 8)}<`) && tops.includes(codes.get(T.owner) ? "MB-" : "MB-"), "2 id 앞 8자리·소유자 회원 번호");
    const second = await get(fx, "/admin/households?page=2", A);
    eq(linkIds(tableOf(second.text), "/admin/households").join(","), ordered.slice(30, 60).map((h) => h.id).join(","), "2 둘째 쪽은 31–60번째");
    const lastPage = Math.ceil((N + 2) / 30);
    const last = await counted(() => get(fx, `/admin/households?page=${lastPage}`, A));
    const lastRows = linkIds(tableOf(last.text), "/admin/households");
    eq(lastRows.join(","), ordered.slice((lastPage - 1) * 30).map((h) => h.id).join(","), "2 마지막 쪽까지 잘림 없이(맨 처음 가계부 포함)");
    ok(lastRows.includes(homes[0].id) && !last.text.includes("다음 쪽") && last.text.includes("이전 쪽"), "2 마지막 쪽은 이전 쪽만");
    ok(last.calls <= 8, `2 마지막 쪽 DB 호출 ${last.calls}번 ≤ 8`);
    const named = await get(fx, `/admin/households?name=${encodeURIComponent("한달살이")}`, A);
    eq(linkIds(tableOf(named.text), "/admin/households").join(","), NAMED.id, "2 이름 거르기(전체에서)");
    const fromDay = kstDay(at(1500));
    const toDay = kstDay(at(1507));
    const ranged = await get(fx, `/admin/households?from=${fromDay}&to=${toDay}`, A);
    const expectRange = ordered.filter((h) => kstDay(h.created_at) >= fromDay && kstDay(h.created_at) <= toDay).map((h) => h.id);
    eq(linkIds(tableOf(ranged.text), "/admin/households").join(","), expectRange.slice(0, 30).join(","), "2 만든 날 기간 거르기(한국 날짜, ‘까지’ 는 그날 끝까지)");
    const kind = await get(fx, "/admin/households?kind=room", A);
    const kindRows = linkIds(tableOf(kind.text), "/admin/households");
    ok(kindRows.length > 0 && kindRows.every((id) => homes.find((h) => h.id === id)?.kind === "room") && kind.text.includes("이 쪽에서 단톡방"), "2 종류 거르기(이 쪽 안에서, 화면에 그렇게 적음)");
  });

  await section("3 상세", async () => {
    const shown = await counted(() => get(fx, `/admin/households/${T.id}`, A));
    eq(shown.status, 200, "3 1,500번째 가계부 상세가 열린다(1,000곳 밖)");
    ok(shown.text.includes(T.id) && shown.text.includes(`>${NAME(1499)}</h1>`), "3 상세에 id·이름");
    ok(shown.text.includes("3건") && shown.text.includes("2026-11-03"), "3 기록 수(정확한 수)·마지막 기록 날");
    ok(shown.text.includes(codes.get(T.owner)) && shown.text.includes(`>${KIND(1499) === "room" ? "단톡방" : KIND(1499) === "personal" ? "1:1 개인" : "웹"}<`), "3 소유자 회원 번호·종류");
    for (const [needle, label] of [['고를 참여자가 없어요', "소유자 혼자면 회원 번호로 넣으라는 안내"], ['action="/admin/households/add-member"', "회원 번호로 넣기"], ['action="/admin/households/rename"', "이름 바꾸기"], ['action="/admin/households/delete"', "영구 삭제"], [`/admin/households/backup.csv?household_id=${T.id}`, "CSV 받기"]]) {
      ok(shown.text.includes(needle), `3 한 화면에 ${label} (${needle})`);
    }
    callCounts.detail = shown.calls;
    ok(shown.calls <= 14, `3 상세 DB 호출 ${shown.calls}번 ≤ 14`);
    const many = await counted(() => get(fx, `/admin/households/${OWN1.id}`, A));
    ok(many.text.includes('action="/admin/households/owner"') && many.text.includes(`<option value="${B}">`) && !many.text.includes(`<option value="${P}">`), "3 참여자가 있으면 소유자 바꾸기 폼(승인 대기는 고를 수 없음)");
    ok(many.text.includes('action="/admin/households/member-role"') && many.text.includes('action="/admin/households/remove-member"') && many.text.includes("승인"), "3 참여자 줄마다 역할 바꾸기·내보내기, 승인 대기는 승인");
    callCounts.detail3 = many.calls;
    ok(many.calls <= 14, `3 참여자 셋인 상세 DB 호출 ${many.calls}번 ≤ 14`);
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
  });

  await section("4 찾기", async () => {
    const go = async (q) => counted(() => get(fx, `/admin/find?q=${encodeURIComponent(q)}`, A));
    const byUrl = await go(`https://malhaebook.com/my/settings?household_id=${T.id}&month=2026-12`);
    eq(byUrl.location, `/admin/households/${T.id}`, "4 붙여 넣은 주소(household_id=) → 그 가계부");
    const byRoom = await go(`malhaebook.com/my?room=${T.id}`);
    eq(byRoom.location, `/admin/households/${T.id}`, "4 /my?room= 주소 → 그 가계부");
    const byId = await go(T.id);
    eq(byId.location, `/admin/households/${T.id}`, "4 id 전체 → 그 가계부");
    const prefix = T.id.slice(0, 8);
    const clash = [...db.households, ...db.users].filter((row) => String(row.id).startsWith(prefix)).length;
    eq(clash, 1, "4 (픽스처) 앞 8자리가 하나뿐");
    const byPrefix = await go(prefix);
    eq(byPrefix.location, `/admin/households/${T.id}`, "4 앞 8자리 → 그 가계부(앞자리 범위)");
    // 바로 옆 id(앞 8자리 다음 값)는 범위 밖 — 앞자리를 0·f 로 채운 두 값 사이만 읽는다.
    const nextPrefix = (parseInt(prefix, 16) + 1).toString(16).padStart(8, "0");
    const neighbour = uuidOf("neighbour");
    const neighbourId = `${nextPrefix}${neighbour.slice(8)}`;
    db.households.push({ id: neighbourId, name: "옆 가계부", invite_code: "NEXT0001", created_at: "2025-01-01T00:00:00.000Z" });
    const stillOne = await go(prefix);
    eq(stillOne.location, `/admin/households/${T.id}`, "4 앞자리 범위는 바로 옆 id 를 넣지 않는다");
    db.households = db.households.filter((h) => h.id !== neighbourId);
    const byCode = await go(codes.get(X));
    eq(byCode.location, `/admin/users/${X}`, "4 회원 번호 → 그 사람");
    const byLooseCode = await go(codes.get(X).toLowerCase().replace(/-/g, " "));
    eq(byLooseCode.location, `/admin/users/${X}`, "4 소문자·띄어 쓴 회원 번호도");
    const byInvite = await go("INV01234");
    eq(byInvite.location, `/admin/households/${NAMED.id}`, "4 초대코드 → 그 가계부");
    const byName = await go("한달살이");
    eq(byName.location, `/admin/households/${NAMED.id}`, "4 이름 일부(하나) → 그 가계부");
    const byUser = await go("웹계정민지");
    eq(byUser.location, `/admin/users/${X}`, "4 사용자 이름 → 그 사람");
    const byLogin = await go("Minji.Web01");
    eq(byLogin.location, `/admin/users/${X}`, "4 로그인 이름 → 그 사람");
    const many = await go("공동 가계부");
    ok(many.status === 200 && linkIds(tableOf(many.text), "/admin/households").length === 20 && many.text.includes("앞 20곳만"), "4 이름이 같은 가계부가 많으면 목록(앞 20곳)");
    ok(/MB-[0-9A-Z]{4}-[0-9A-Z]{4}/.test(tableOf(many.text)) && tableOf(many.text).includes("1명</td>"), "4 같은 이름 가계부들은 소유자 회원 번호·참여자 수로 가른다");
    callCounts.find = Math.max(...[byUrl, byId, byPrefix, byCode, byInvite, byName, byLogin, many].map((r) => r.calls));
    ok([byUrl, byId, byPrefix, byCode, byInvite, byName, byLogin, many].every((r) => r.calls <= 12), `4 찾기 DB 호출 ≤ 12 (${[byUrl, byId, byPrefix, byCode, byInvite, byName, byLogin, many].map((r) => r.calls).join("·")})`);
    const nothing = await go("없는-가계부-이름-zz");
    ok(nothing.status === 200 && nothing.text.includes("찾지 못했어요"), "4 없으면 찾는 법 안내");
    const userByCode = await get(fx, `/admin/users/${codes.get(X)}`, A);
    eq(userByCode.location, `/admin/users/${X}`, "4 /admin/users/<회원 번호> → 그 사람 주소");
    const userPage = await get(fx, `/admin/users/${X}`, A);
    ok(userPage.status === 200 && userPage.text.includes(codes.get(X)) && userPage.text.includes("로그인 이름 minji.web01") && userPage.text.includes("카카오 로그인"), "4 사용자 상세 — 회원 번호·로그인 수단");
    const chatOwner = await get(fx, `/admin/users/${homes[0].owner}`, A);
    ok(chatOwner.status === 200 && chatOwner.text.includes("카톡 채팅 키") && !chatOwner.text.includes(db.users.find((u) => u.id === homes[0].owner).kakao_user_key), "4 채팅 키는 가려서");
    ok(chatOwner.text.includes(`/admin/households/${homes[0].id}`), "4 사용자 상세에 참여한 가계부 링크");
  });

  const membersOf = (hid) => db.household_members.filter((m) => m.household_id === hid);
  const roleOf = (hid, uid) => membersOf(hid).find((m) => m.user_id === uid)?.role || "";
  const owners = (hid) => membersOf(hid).filter((m) => m.role === "owner").map((m) => m.user_id);
  const logsOf = (hid) => db.accountbook_settings.filter((row) => String(row.key || "").startsWith(`admin_log_v229154:${hid}:`)).map((row) => JSON.parse(row.value));

  await section("5 소유자 바꾸기", async () => {
    const pending = await send(fx, "/admin/households/owner", { household_id: OWN1.id, user_id: P }, A);
    ok(pending.location.includes("err=admin_owner_target_invalid") && owners(OWN1.id).join() === OWN1.owner, "5 승인 대기는 소유자로 고를 수 없다");
    const moved = await send(fx, "/admin/households/owner", { household_id: OWN1.id, user_id: B }, A);
    eq(moved.location, `/admin/households/${OWN1.id}?msg=owner_changed`, "5 소유자 바꾸기 → 상세로");
    eq(owners(OWN1.id).join(), B, "5 소유자는 정확히 한 명(새 소유자)");
    eq(roleOf(OWN1.id, OWN1.owner), "admin", "5 전 소유자는 관리자");
    const twin = await send(fx, "/admin/households/owner", { household_id: OWN2.id, user_id: B }, A);
    ok(twin.location.endsWith("msg=owner_changed") && owners(OWN2.id).join() === B && roleOf(OWN2.id, C) === "admin" && roleOf(OWN2.id, OWN2.owner) === "admin", "5 소유자가 둘이던 가계부도 한 명으로");
    const log = logsOf(OWN1.id);
    ok(log.length === 1 && log[0].action === "owner" && log[0].target === B && Object.keys(log[0]).every((k) => ["at", "action", "target", "role"].includes(k)), "5 처리 기록 한 줄(값은 시각·한 일·대상 id·역할만)");
    const page = await get(fx, `/admin/households/${OWN1.id}?msg=owner_changed`, A);
    ok(page.text.includes("소유자를 바꿨어요") && page.text.includes("소유자 바꿈"), "5 상세에 결과 안내·처리 기록");
  });

  await section("5 회원 번호로 넣기", async () => {
    const bad = await send(fx, "/admin/households/add-member", { household_id: ADD.id, member_code: "MB-12", role: "member" }, A);
    ok(bad.location.includes("err=member_code_invalid"), "5 꼴이 틀린 번호");
    const unknown = await send(fx, "/admin/households/add-member", { household_id: ADD.id, member_code: "MB-ZZZZ-ZZZZ", role: "member" }, A);
    ok(unknown.location.includes("err=admin_member_code_not_found") || unknown.location.includes("err=member_code_invalid"), `5 없는 번호 (${unknown.location})`);
    const blocked = await send(fx, "/admin/households/add-member", { household_id: ADD.id, member_code: codes.get(Z), role: "member" }, A);
    ok(blocked.location.includes("err=admin_member_blocked") && roleOf(ADD.id, Z) === "blocked", "5 차단된 사람은 넣지 않는다");
    const added = await send(fx, "/admin/households/add-member", { household_id: ADD.id, member_code: codes.get(X), role: "member" }, A);
    ok(added.location.endsWith("msg=member_added") && roleOf(ADD.id, X) === "member", "5 회원 번호의 사람을 구성원으로");
    const again = await send(fx, "/admin/households/add-member", { household_id: ADD.id, member_code: codes.get(X), role: "member" }, A);
    ok(again.location.endsWith("msg=admin_member_exists"), "5 같은 역할로 다시 넣으면 그대로");
    const owner = await send(fx, "/admin/households/add-member", { household_id: ADD.id, member_code: codes.get(Y), role: "owner" }, A);
    ok(owner.location.endsWith("msg=member_added") && owners(ADD.id).join() === Y && roleOf(ADD.id, ADD.owner) === "admin", "5 소유자로 넣으면 소유자는 그 한 명, 전 소유자는 관리자");
    const log = logsOf(ADD.id);
    ok(log.length === 2 && log.every((row) => row.action === "add") && log.some((row) => row.target === Y && row.role === "owner"), "5 넣기 처리 기록");
  });

  await section("5 이름·역할·내보내기", async () => {
    const renamed = await send(fx, "/admin/households/rename", { household_id: REN.id, name: "  새 이름 가계부  " }, A);
    ok(renamed.location.endsWith("msg=renamed") && db.households.find((h) => h.id === REN.id).name === "새 이름 가계부", "5 이름 바꾸기");
    const empty = await send(fx, "/admin/households/rename", { household_id: REN.id, name: "   " }, A);
    ok(empty.location.includes("err=admin_name_required") && db.households.find((h) => h.id === REN.id).name === "새 이름 가계부", "5 빈 이름은 바꾸지 않는다");
    const toOwner = await send(fx, "/admin/households/member-role", { household_id: ROLE.id, user_id: M, role: "owner", return_to: `/admin/households/${ROLE.id}` }, A);
    ok(toOwner.location.includes("err=admin_member_is_owner") && roleOf(ROLE.id, M) === "member", "5 역할 바꾸기로 소유자를 만들지 않는다(소유자 바꾸기로)");
    const viewer = await send(fx, "/admin/households/member-role", { household_id: ROLE.id, user_id: M, role: "viewer", return_to: `/admin/households/${ROLE.id}` }, A);
    ok(viewer.location.startsWith(`/admin/households/${ROLE.id}`) && roleOf(ROLE.id, M) === "viewer", `5 역할 바꾸기(옛 처리기) → 이 화면으로 (${viewer.location})`);
    const removed = await send(fx, "/admin/households/remove-member", { household_id: ROLE.id, user_id: M, return_to: `/admin/households/${ROLE.id}` }, A);
    ok(removed.location.startsWith(`/admin/households/${ROLE.id}`) && roleOf(ROLE.id, M) === "", "5 내보내기(옛 처리기)");
    const actions = logsOf(ROLE.id).map((row) => row.action).sort().join(",");
    eq(actions, "remove,role", "5 역할·내보내기 처리 기록(거절된 것은 남기지 않음)");
    eq(logsOf(REN.id).map((row) => row.action).join(","), "rename", "5 이름 바꾸기 처리 기록");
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
    const done = await send(fx, "/admin/households/delete", { household_id: DEL.id, confirm_name: "지울 가계부" }, A);
    eq(done.location, "/admin/households?msg=deleted", "5 이름을 그대로 적으면 지우고 목록으로");
    ok(!db.households.some((h) => h.id === DEL.id) && !membersOf(DEL.id).length, "5 가계부·참여자가 지워졌다");
    eq(logsOf(DEL.id).length, 0, "5 지운 가계부의 처리 기록 줄은 앞서 남은 것까지 모두 지워지고 새로 쓰지 않는다");
    eq(logsOf(REN.id).length, renLogsBefore, "5 다른 가계부의 처리 기록 줄은 그대로");
    const gone = await get(fx, `/admin/households/${DEL.id}`, A);
    eq(gone.status, 404, "5 지운 가계부 상세는 404");
  });

  await section("5 처리 기록 최근 20줄", async () => {
    for (let k = 0; k < 23; k += 1) db.accountbook_settings.push({ key: `admin_log_v229154:${T.id}:202611${String(k + 1).padStart(2, "0")}000000000-aaaa${String(k).padStart(4, "0")}`, value: JSON.stringify({ at: `2026-11-${String(k + 1).padStart(2, "0")}T00:00:00.000Z`, action: "rename" }) });
    const page = await get(fx, `/admin/households/${T.id}`, A);
    const logTable = (page.text.match(/<h2>처리 기록<\/h2>([\s\S]*?)<\/section>/) || ["", ""])[1];
    eq((logTable.match(/<tr>/g) || []).length - 1, 20, "5 처리 기록은 최근 20줄");
    ok(logTable.includes("2026-11-23") && !logTable.includes("2026-11-03 09:00"), "5 처리 기록은 새것부터");
  });

  await section("6 관리 화면 틀", async () => {
  // 화면마다 메뉴에서 켜질 항목(주소 → 메뉴 글자).
  const CURRENT_LABEL = { "/admin/find": "찾기", "/admin/households": "가계부", "/admin/users": "사용자·회원 번호", "/?legacy=1": "관리 홈", "/households": "가계부", "/identity-audit": "계정 점검",
    "/admin/supporters": "후원자", "/settings": "보안 설정", "/backup": "백업", "/ops-dashboard": "운영 대시보드", "/skill-ops": "스킬 운영", "/nlu-ops": "자연어 운영", "/operation-center": "운영센터",
    "/diagnostics": "시스템 진단", "/deployment-check": "배포 점검", "/categories?household_id=house-home": "기록 관리", "/kakao-group-links": "가계부" };
    const pages = ["/admin/find", "/admin/households", `/admin/households/${T.id}`, "/admin/users", `/admin/users/${X}`, "/?legacy=1", "/admin-view", "/households", "/identity-audit", "/admin/supporters", "/settings", "/backup", "/ops-dashboard", "/skill-ops", "/nlu-ops", "/operation-center", "/diagnostics", "/deployment-check", "/categories?household_id=house-home", "/kakao-group-links"];
    for (const path of pages) {
      const shown = await get(fx, path, A);
      const text = shown.text;
      ok(shown.status === 200, `6 ${path} 열림 (${shown.status})`);
      eq((text.match(/<aside id="adcNav"/g) || []).length, 1, `6 ${path} 관리 메뉴 한 번`);
      ok((text.match(/id="adcBar"/g) || []).length === 1 && text.includes('action="/admin/find"'), `6 ${path} 맨 위 찾기 칸`);
      const found = userNavFound(text);
      ok(found.length === 0, `6 ${path} 사용자 앱 메뉴·아래 탭 없음 (${found.join(" ")})`);
      ok(!text.includes("V19.3-REPORT"), `6 ${path} 옛 판 이름 없음`);
      // 메뉴에서 지금 화면 항목 하나만 켜진다(운영 대시보드가 운영센터를 켜던 것 — 예전 사용자 앱 메뉴에서 같은 이름을 넘겼다).
      const currents = [...text.matchAll(/<a href="[^"]*" aria-current="page">([^<]+)<\/a>/g)].map((m) => m[1]);
      if (CURRENT_LABEL[path]) eq(currents.join(","), CURRENT_LABEL[path], `6 ${path} 메뉴에서 켜진 항목`);
      else ok(currents.length === 1, `6 ${path} 메뉴에서 켜진 항목 하나 (${currents.join(",")})`);
    }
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
    const oldestId = ordered[ordered.length - 1].id;
    eq(String(list[0]?.id), oldestId, "8 맨 앞은 예전처럼 맨 처음 가계부(주소에 가계부가 없을 때 고르는 곳)");
    ok(list.some((h) => h.id === homes[N - 1].id), "8 가장 최근 가계부가 들어 있다");
    ok(list.some((h) => h.id === T.id), "8 주소로 고른 1,500번째 가계부가 들어 있다(최근 200곳 밖)");
    ok(list.length <= 202, `8 한 번에 읽는 줄은 최근 200곳 + 맨 처음 + 고른 곳 (${list.length})`);
    const audit = await get(fx, `/identity-audit?household_id=${T.id}`, A);
    const optionOf = (html, id) => (String(html || "").match(new RegExp(`<option value="${id}"[^>]*>`)) || ["(없음)"])[0].slice(-60);
    ok(audit.status === 200 && new RegExp(`<option value="${T.id}"[^>]* selected>`).test(audit.text), `8 계정 점검 화면이 1,500번째 가계부를 고른다 (${audit.status} ${optionOf(audit.text, T.id)})`);
    const dash = await get(fx, `/?legacy=1&household_id=${homes[N - 1].id}`, A);
    ok(dash.status === 200 && new RegExp(`<option value="${homes[N - 1].id}"[^>]* selected>`).test(dash.text), `8 관리 홈에서 가장 최근 가계부를 고른다 (${dash.status} ${optionOf(dash.text, homes[N - 1].id)})`);
  });
}));

if (failures.length) {
  console.error(`FAIL: V22.9.154 관리 화면 — ${failures.length} of ${checks} checks`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`PASS: V22.9.154 관리 화면 — 권한·최근 순 목록·id 로 바로 읽는 상세·통합 찾기·소유자 한 명·회원 번호로 넣기·이름 확인 삭제·처리 기록·관리 틀·사용자 화면 그대로 — 저장소 호출 목록 ${callCounts.list}·상세 ${callCounts.detail}(참여자 셋 ${callCounts.detail3})·찾기 많아야 ${callCounts.find}·CSV ${callCounts.csv} (${checks} checks)`);
