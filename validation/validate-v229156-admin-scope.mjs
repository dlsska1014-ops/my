// V22.9.156 관리 화면 남은 것 검사 — 관리자 JSON API·백업의 가계부 범위, 옛 관리 화면 머리 글, 가계부 상세의 단톡방 세기 상한, 관제의 관리 홈 링크.
//
// ── 무엇을 보나 ──
//  사용자 2026-12-04 “다음판에 남은 관리 화면 후보들도 개선해줘” — V22.9.155 를 알릴 때 적은 다음 관리 판 후보들(추적표 V155:F-6·F-7 포함).
//   A 옛 관리 화면 머리  가계부를 고른 옛 화면의 작은 글 = ‘관리 · <가계부 이름>’(이름이 비면 ‘이름 없음’, 이름은 이스케이프) · 옛 ‘통합 가계부’·
//                      ‘전체 가계부’ 글 없음 · 가계부 없는 /?legacy=1 은 관리 홈·그 탭의 고르기, 없는 가계부는 ‘찾지 못함’(둘 다 이 머리를 그리지 않는다).
//   B 관리자 JSON API(V155:F-6)  /api/bootstrap·/api/transactions(GET·POST)·/api/transactions/batch(PATCH)·/api/stats·/api/calendar —
//                      가계부 없음 = 400 household_required(쉬운 안내, 거래를 읽지 않음) · 가계부 칸에 서로 다른 값 둘 = 400 household_many(같은 값 둘·
//                      앞뒤 빈칸은 하나) · bootstrap 의 가계부 목록 = 최근 순(만든 시각 → id) 30곳 + households_more(가계부 없는 400 에도 실린다) ·
//                      가계부를 실은 읽기는 그 가계부만(다른 가계부 합침 없음 — 합계·목록·DB 조건) · 일괄 수정은 요청의 가계부 = 모든 대상의 가계부일
//                      때만(다른 가계부 기록 섞임·다른 가계부 기록만·없는 기록 = 같은 409, 저장소 쓰기 0) · 가계부 칸은 수정 값(p_patch)에 들어가지 않음 ·
//                      단일 생성은 주소·본문의 가계부가 다르면 쓰지 않음 · 기록 하나 수정의 가계부 칸은 예전처럼 거절 · 관리자 세션 쿠키·API 토큰 모두.
//   C 백업(V155:F-7)  가계부 없는 /admin/export/json(한 달·전체 기간·연도별·빈 값·빈칸) = 파일 없이 백업 화면의 가계부 고르기 + 안내(저장소 읽기 =
//                      관리자 확인뿐) · 세션 없으면 예전처럼 /?legacy=1 · 가계부 하나의 백업(한 달·전체 기간)은 그대로 · 백업센터에 ‘모든 가계부’ 단추·
//                      그 안내·가계부 없는 백업 주소 없음.
//   D 가계부 상세의 이어진 단톡방  옛 연결표의 방이 아주 많으면(5,000곳) 500 없이 ‘1,000곳 이상(끝까지 세지 않았어요)’·종류 단톡방, 옛 연결 대조는
//                      10번(1,000곳)까지·상세 한 번의 DB 호출이 몫(50)보다 넉넉히 적다 · 새 연결 줄이 모두 다른 가계부로 가면 ‘확인 못 함(끝까지 세지
//                      않았어요)’·‘종류 확인 못 함’(웹으로 보이지 않음), 단톡방 꼴 id 는 단톡방 · 경계(1,000곳 = 정확한 수, 1,001곳 = ‘이상’) ·
//                      적을 때는 정확한 수 · 못 읽으면 ‘읽지 못함’ · 기록 관리 고정 머리(대조 두 번까지)는 그대로.
//   E 관제 2.0.1  판 이름·/health · 화면 머리의 ‘관리 홈’ 링크(앱 안 /ops-monitor = 상대 주소 /?legacy=1, 관제 주소에서 직접 연 화면 = 앱 주소) ·
//                      앞 판의 머리 단추·링크 그대로 · 앱의 /ops-monitor 가 넘기는 화면에도 링크가 있고 그 링크가 관리 홈을 연다.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 변이 시험(핵심 줄을 되돌리면 이 검사가 떨어지는지)은 판 폴더의 mutation/ 에 있다.
// 실행: node validation/validate-v229156-admin-scope.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { createHash } from "node:crypto";
import app from "../src/index.js";
import { BASE, ctx, failure, fixture, intercept, withClock } from "./lib-audit-v22934.mjs";
import { kakaoGroupLinkItemSettingsKey, kakaoGroupLinksSettingsKey } from "../src/modules/kakao/group-links-first-record.js";
import monitor from "../monitoring/worker.mjs";
import { MONITOR_VERSION } from "../monitoring/model.mjs";
import { dashboardHtml } from "../monitoring/dashboard.mjs";

let checks = 0;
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
  return { status: response.status, location: response.headers.get("location") || "", type: response.headers.get("content-type") || "", disposition: response.headers.get("content-disposition") || "", text: await response.text() };
}
// 관리자 JSON API. 토큰(Bearer)과 관리자 세션 쿠키 가운데 준 것으로 부른다. 쓰기 요청도 실제 화면처럼 같은 출처 머리를 싣는다.
const TOKEN = "v156-admin-api-token";
async function api(fx, path, { method = "GET", body, cookie = "", token = TOKEN } = {}) {
  resetIsolateState();
  const headers = { accept: "application/json", origin: BASE, "sec-fetch-site": "same-origin", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) };
  const response = await app.fetch(new Request(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), fx.env, ctx);
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch (_) { data = null; }
  return { status: response.status, data, text };
}
// 요청 하나가 저장소(/rest/v1/)를 몇 번 부르는지(관리자 세션 확인 포함 — 운영의 요청당 상한 50 과 같은 셈)와 그 요청 줄.
async function counted(task) {
  const paths = [];
  const restore = intercept(({ url, method }) => { if (url.pathname.startsWith("/rest/v1/")) paths.push(`${method} ${url.pathname.replace("/rest/v1/", "")}${decodeURIComponent(url.search)}`); return null; });
  try { return { ...(await task()), calls: paths.length, paths }; } finally { restore(); }
}
// 조건에 맞는 저장소 요청만 실패로 바꾼다.
async function failing(match, task) {
  const restore = intercept(({ url, method }) => (url.pathname.startsWith("/rest/v1/") && match({ table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), method }) ? failure(503) : null));
  try { return await task(); } finally { restore(); }
}
// 저장소 쓰기(GET·HEAD 가 아닌 /rest/v1/ 요청 — 기록·일괄 함수·처리 기록 어느 것이든)를 센다.
async function writesDuring(task) {
  const writes = [];
  const restore = intercept(({ url, method }) => { if (url.pathname.startsWith("/rest/v1/") && method !== "GET" && method !== "HEAD") writes.push(`${method} ${url.pathname.replace("/rest/v1/", "")}`); return null; });
  try { return { ...(await task()), writes }; } finally { restore(); }
}
// 설정 표의 줄을 제자리에서 걸러 낸다(픽스처가 같은 배열을 계속 읽는다).
function keepSettings(db, keep) {
  const rows = db.accountbook_settings.filter(keep);
  db.accountbook_settings.length = 0;
  for (const row of rows) db.accountbook_settings.push(row);
}
const hex = (label) => createHash("sha256").update(label).digest("hex");
// 단톡방 첫 기록이 만드는 가계부 id 는 셋째 묶음이 5, 넷째 묶음이 8 로 시작한다(V22.9.154·155 검사와 같은 꼴). 나머지는 무작위 v4 꼴.
function uuidOf(label, kind = "web") {
  const h = hex(label).split("");
  h[12] = kind === "room" ? "5" : "4";
  h[16] = kind === "room" ? "8" : "a";
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}
const currentNav = (html) => [...String(html || "").matchAll(/<a href="[^"]*" aria-current="page">([^<]+)<\/a>/g)].map((m) => m[1]);
const factOf = (html, label) => (String(html || "").match(new RegExp(`<dt>${label}</dt><dd>([\\s\\S]*?)</dd>`)) || ["", "(없음)"])[1];
const transactionReads = (paths) => paths.filter((line) => /^(GET|HEAD) transactions\b/.test(line));
const HH = "house-home";
const TRIP = "house-trip";
const MONTH = "2026-07";

// 화면·답의 글(이 판의 문장).
const REQUIRED = "가계부를 하나 고른 뒤 다시 요청해 주세요(household_id). 모든 가계부를 합쳐 읽거나 고치지 않아요.";
const MANY = "가계부가 둘 이상 실려 처리하지 않았습니다. 요청에 가계부(household_id)를 하나만 실어 주세요.";
const MISMATCH = "고른 가계부에서 찾지 못한 기록이 있어 아무것도 바꾸지 않았습니다. 기록 목록을 새로 읽은 뒤 다시 골라 주세요.";
const BACKUP_NOTICE = "백업 파일(JSON)은 가계부를 하나 고른 뒤 받을 수 있어요. 모든 가계부를 한 파일로 내보내지 않아요.";
const CAPPED_UNKNOWN_BADGE = '<span class="adcBadge role" title="이어진 단톡방을 끝까지 세지 않아 종류를 정하지 못했어요.">종류 확인 못 함</span>';

// ── A·B·C·E(앱 쪽) — 한 픽스처 ──────────────────────────────────────────────────────────────
await withClock("2026-12-04", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "admin-scope-v229156";
  fx.env.ADMIN_SESSION_SECRET = "admin-scope-session-v229156";
  fx.env.ADMIN_API_TOKEN = TOKEN;
  const db = fx.db;
  // 가계부 33곳을 더한다(픽스처의 두 곳 = 2026-07-01 보다 뒤). 셋씩 만든 시각이 같다(id 순으로 가른다) — bootstrap 목록은 최근 30곳 + ‘더 있음’.
  const EXTRA = Array.from({ length: 33 }, (_, i) => ({ id: uuidOf(`v156-hh-${i}`, i % 4 === 0 ? "room" : "web"), name: `시험 가계부 ${i}`, invite_code: `V156${String(i).padStart(4, "0")}`, created_at: `2026-11-${String(1 + Math.floor(i / 3)).padStart(2, "0")}T01:00:00.000Z` }));
  for (const row of EXTRA) db.households.push(row);
  // 이름이 빈 가계부·이름에 HTML 이 든 가계부(머리 글의 ‘이름 없음’·이스케이프).
  const NONAME = uuidOf("v156-noname");
  const MARKUP = uuidOf("v156-markup");
  db.households.push({ id: NONAME, name: "", invite_code: "V156NONE", created_at: "2026-10-01T00:00:00.000Z" }, { id: MARKUP, name: "<b>우리 & \"집\"</b>", invite_code: "V156MARK", created_at: "2026-10-02T00:00:00.000Z" });
  for (const hid of [NONAME, MARKUP]) db.household_members.push({ household_id: hid, user_id: "user-bin", role: "owner", created_at: "2026-10-01T00:00:00.000Z" });
  // 일괄 장면의 기록(관리자 일괄은 uuid 꼴 id 만 읽는다 — 픽스처 기본 기록의 id 는 uuid 꼴이 아니다).
  const TX = ["home-1", "home-2", "home-3", "trip-1"].map((label) => uuidOf(`v156-tx-${label}`));
  for (const [i, id] of TX.entries()) {
    db.transactions.push({ id, household_id: i < 3 ? HH : TRIP, user_id: "user-bin", transaction_date: `2026-07-2${i}`, type: "expense", amount: 10000 + i, category: i < 3 ? "식비" : "여행", memo: `일괄 장면 ${i}`, payment_method: "카드", source: "web", raw_text: `일괄 장면 ${i}`, created_at: "2026-07-20T00:00:00.000Z" });
  }
  const ordered = () => db.households.slice().sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : a.created_at < b.created_at ? 1 : -1));
  const monthRows = (hid) => db.transactions.filter((row) => row.household_id === hid && String(row.transaction_date).startsWith(MONTH));
  const sumOf = (rows, type) => rows.filter((row) => (type === "income" ? row.type === "income" : row.type !== "income")).reduce((total, row) => total + Number(row.amount || 0), 0);

  resetIsolateState();
  const loginResponse = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((loginResponse.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(A), "관리자 로그인 쿠키");

  // ── A 옛 관리 화면 머리 ─────────────────────────────────────────────────────────────
  await section("A 머리 글", async () => {
    for (const tab of ["", "transactions", "calendar", "analysis", "cleanup"]) {
      const reply = await get(fx, `/?legacy=1&household_id=${HH}&month=${MONTH}${tab ? `&tab=${tab}` : ""}`, A);
      ok(reply.status === 200 && reply.text.includes('<div class="subtitle">관리 · 우리집 생활비</div>'), `A ${tab || "(탭 없음)"} 머리 글 = ‘관리 · 우리집 생활비’ (${reply.status})`);
      ok(!reply.text.includes("통합 가계부") && !reply.text.includes("전체 가계부"), `A ${tab || "(탭 없음)"} 옛 ‘통합 가계부’·‘전체 가계부’ 글 없음`);
    }
    const noname = await get(fx, `/?legacy=1&household_id=${NONAME}&tab=transactions`, A);
    ok(noname.status === 200 && noname.text.includes('<div class="subtitle">관리 · 이름 없음</div>') && !noname.text.includes("전체 가계부"), `A 이름이 빈 가계부의 머리 글 = ‘관리 · 이름 없음’(예전 ‘전체 가계부’) (${noname.status})`);
    const markup = await get(fx, `/?legacy=1&household_id=${MARKUP}&tab=transactions`, A);
    const subtitle = (markup.text.match(/<div class="subtitle">([^<]*)<\/div>/) || ["", ""])[1];
    ok(markup.status === 200 && subtitle.startsWith("관리 · ") && subtitle.includes("&lt;b&gt;") && subtitle.includes("&amp;") && !markup.text.includes('<div class="subtitle">관리 · <b>'), `A 가계부 이름은 이스케이프해 적는다 (${subtitle})`);
    // 가계부 없는 /?legacy=1 은 관리 홈(탭 없음)·그 탭의 고르기, 없는 가계부는 ‘찾지 못함’ — 어느 쪽도 이 머리를 그리지 않는다.
    for (const path of ["/?legacy=1", "/?legacy=1&tab=transactions", "/?legacy=1&tab=calendar&month=2026-07", `/?legacy=1&tab=transactions&household_id=${uuidOf("v156-missing-hh")}`]) {
      const reply = await get(fx, path, A);
      ok(reply.status < 500 && !reply.text.includes('<div class="subtitle">') && !reply.text.includes("통합 가계부"), `A ${path} 는 가계부 머리를 그리지 않는다 (${reply.status})`);
    }
    const home = await get(fx, "/?legacy=1", A);
    ok(home.status === 200 && currentNav(home.text).includes("관리 홈"), "A 가계부 없는 /?legacy=1 은 관리 홈");
  });

  // ── B 관리자 JSON API ─────────────────────────────────────────────────────────────
  const expectedList = () => ordered().slice(0, 30).map((h) => String(h.id));
  await section("B 가계부 없음·여럿", async () => {
    ok(db.households.length > 31, `B (장면) 가계부 ${db.households.length}곳 — 목록 상한(30)보다 많다`);
    ok(monthRows(TRIP).length > 0 && monthRows(HH).length > 0, "B (장면) 두 가계부 모두 2026-07 기록이 있다");
    for (const path of ["/api/bootstrap", "/api/transactions", "/api/stats", "/api/calendar"]) {
      for (const query of [`month=${MONTH}`, `month=${MONTH}&household_id=`, `month=${MONTH}&household_id=%20%20`, ""]) {
        const reply = await counted(() => api(fx, `${path}${query ? `?${query}` : ""}`));
        ok(reply.status === 400 && reply.data?.error === "household_required" && reply.data?.reason === "household_required" && reply.data?.message === REQUIRED && transactionReads(reply.paths).length === 0, `B ${path}?${query} 가계부 없음 = 400 household_required·거래 읽기 없음 (${reply.status} ${reply.data?.error} · 거래 읽기 ${transactionReads(reply.paths).length})`);
      }
      const many = await counted(() => api(fx, `${path}?month=${MONTH}&household_id=${HH}&household_id=${TRIP}`));
      ok(many.status === 400 && many.data?.error === "household_many" && many.data?.message === MANY && transactionReads(many.paths).length === 0, `B ${path} 가계부 칸에 서로 다른 값 둘 = 400 household_many·거래 읽기 없음 (${many.status} ${many.data?.error})`);
      const twice = await api(fx, `${path}?month=${MONTH}&household_id=${HH}&household_id=${HH}`);
      eq(twice.status, 200, `B ${path} 같은 가계부를 두 번 적은 요청은 하나로 본다`);
    }
    // bootstrap 의 400 에도 가계부 목록(최근 30곳)이 실린다 — 고를 수 있게.
    const none = await counted(() => api(fx, "/api/bootstrap?month=2026-07"));
    ok(JSON.stringify((none.data?.households || []).map((h) => h.id)) === JSON.stringify(expectedList()) && none.data?.households_more === true && none.data?.households_limit === 30, `B bootstrap 400 에도 최근 30곳 목록과 ‘더 있음’ (${(none.data?.households || []).length}곳)`);
    ok(none.paths.some((line) => line.startsWith("GET households") && line.includes("order=created_at.desc,id.desc") && line.includes("limit=31")) && !none.paths.some((line) => line.startsWith("GET households") && line.includes("created_at.asc")), `B bootstrap 의 가계부 읽기는 최근 순 31줄(30 + 더 있는지) (${none.paths.filter((line) => line.startsWith("GET households")).join(" | ")})`);
    // 세션 없이(토큰도 없이)는 예전처럼 401.
    const anon = await api(fx, `/api/bootstrap?household_id=${HH}`, { token: "" });
    ok(anon.status === 401 && anon.data?.error === "unauthorized", `B 로그인 없는 API 는 예전처럼 401 (${anon.status})`);
  });

  await section("B 가계부를 실은 읽기", async () => {
    const home = monthRows(HH);
    for (const [label, opts] of [["토큰", {}], ["관리자 세션", { token: "", cookie: A }]]) {
      const boot = await counted(() => api(fx, `/api/bootstrap?household_id=${HH}&month=${MONTH}`, opts));
      ok(boot.status === 200 && boot.data?.ok === true && boot.data.selected_household_id === HH && boot.data.default_household_id === HH && boot.data.month === MONTH, `B bootstrap(${label}) 200·고른 가계부 (${boot.status} ${boot.data?.selected_household_id} · 기본 ${boot.data?.default_household_id})`);
      eq(JSON.stringify((boot.data?.households || []).map((h) => h.id)), JSON.stringify(expectedList()), `B bootstrap(${label}) 가계부 목록 = 최근 순(만든 시각 → id) 30곳`);
      ok(boot.data?.households_more === true && boot.data?.households_limit === 30, `B bootstrap(${label}) ‘더 있음’ 표시`);
      ok(boot.data?.summary?.month_expense === sumOf(home, "expense") && boot.data?.summary?.month_income === sumOf(home, "income"), `B bootstrap(${label}) 합계 = 고른 가계부만 (지출 ${boot.data?.summary?.month_expense} · 기대 ${sumOf(home, "expense")}, 다른 가계부 지출 ${sumOf(monthRows(TRIP), "expense")} 은 넣지 않는다)`);
      ok(transactionReads(boot.paths).length > 0 && transactionReads(boot.paths).every((line) => line.includes(`household_id=eq.${HH}`)), `B bootstrap(${label}) 거래 읽기는 모두 그 가계부 조건 (${transactionReads(boot.paths).length}번)`);
    }
    const list = await counted(() => api(fx, `/api/transactions?household_id=${HH}&month=${MONTH}`));
    const items = list.data?.items || [];
    ok(list.status === 200 && items.length === home.length && items.every((row) => row.household_id === HH), `B 기록 목록은 그 가계부의 그 달 기록만 (${items.length}건 · 기대 ${home.length})`);
    ok(transactionReads(list.paths).length === 1 && transactionReads(list.paths)[0].includes(`household_id=eq.${HH}`), "B 기록 목록 읽기는 그 가계부 조건 하나");
    const spaced = await api(fx, `/api/transactions?household_id=%20${HH}%20&month=${MONTH}`);
    ok(spaced.status === 200 && (spaced.data?.items || []).length === home.length && spaced.data.items.every((row) => row.household_id === HH), "B 앞뒤 빈칸이 붙은 가계부 값은 뗀 값으로 읽는다");
    const trip = await api(fx, `/api/transactions?household_id=${TRIP}&month=${MONTH}`);
    ok(trip.status === 200 && (trip.data?.items || []).length === monthRows(TRIP).length && trip.data.items.every((row) => row.household_id === TRIP), "B 다른 가계부를 고르면 그 가계부 기록만");
    const stats = await api(fx, `/api/stats?household_id=${HH}&month=${MONTH}`);
    ok(stats.status === 200 && stats.data?.totals?.expense === sumOf(home, "expense") && stats.data?.totals?.income === sumOf(home, "income"), `B 통계는 그 가계부만 (${stats.data?.totals?.expense})`);
    const calendar = await api(fx, `/api/calendar?household_id=${HH}&month=${MONTH}`);
    ok(calendar.status === 200 && calendar.data?.ok === true && calendar.data?.month === MONTH, `B 달력은 가계부를 실으면 그대로 (${calendar.status})`);
  });

  await section("B 단일 생성", async () => {
    const body = { household_id: HH, user_id: "user-bin", type: "expense", amount: 4321, transaction_date: "2026-07-25", memo: "v156 생성", category: "식비", payment_method: "카드" };
    const before = db.transactions.length;
    const conflict = await writesDuring(() => api(fx, `/api/transactions?household_id=${TRIP}`, { method: "POST", body }));
    ok(conflict.status === 400 && conflict.data?.error === "household_many" && conflict.writes.length === 0 && db.transactions.length === before, `B 생성: 주소(다른 가계부)·본문의 가계부가 다르면 쓰지 않는다 (${conflict.status} ${conflict.data?.error} · 쓰기 ${conflict.writes.length})`);
    const missing = await writesDuring(() => api(fx, `/api/transactions?household_id=${HH}`, { method: "POST", body: { ...body, household_id: undefined } }));
    ok(missing.status === 400 && missing.data?.error === "household_required" && missing.writes.length === 0, `B 생성: 본문에 가계부가 없으면 예전처럼 400 household_required (${missing.status})`);
    const objectHousehold = await api(fx, "/api/transactions", { method: "POST", body: { ...body, household_id: { id: HH } } });
    ok(objectHousehold.status === 400 && objectHousehold.data?.error === "household_required", "B 생성: 가계부 칸이 문자열이 아니면 400");
    const same = await api(fx, `/api/transactions?household_id=${HH}`, { method: "POST", body: { ...body, memo: "v156 생성 같은 가계부" } });
    ok(same.status === 200 && same.data?.item?.household_id === HH && db.transactions.some((row) => row.memo === "v156 생성 같은 가계부" && row.household_id === HH), `B 생성: 주소·본문의 가계부가 같으면 저장 (${same.status})`);
    const plain = await api(fx, "/api/transactions", { method: "POST", body: { ...body, memo: "v156 생성 본문만" } });
    ok(plain.status === 200 && db.transactions.some((row) => row.memo === "v156 생성 본문만" && row.household_id === HH), `B 생성: 본문의 가계부만 실은 요청은 예전처럼 저장 (${plain.status})`);
    const spaced = await api(fx, "/api/transactions", { method: "POST", body: { ...body, household_id: ` ${HH} `, memo: "v156 생성 빈칸" } });
    ok(spaced.status === 200 && db.transactions.some((row) => row.memo === "v156 생성 빈칸" && row.household_id === HH), `B 생성: 앞뒤 빈칸을 뗀 가계부로 저장 (${spaced.status})`);
  });

  await section("B 일괄 수정", async () => {
    // 일괄 함수(accountbook_bulk_transactions_v227)는 픽스처에 없어 메모리로 흉내 낸다(V22.9.155 검사와 같은 꼴 — 그 가계부의 기록만, 다 바꾸거나 하나도 안 바꾼다).
    const rpcCalls = [];
    const restoreRpc = intercept(({ url, init }) => {
      if (url.pathname !== "/rest/v1/rpc/accountbook_bulk_transactions_v227") return null;
      const rpc = JSON.parse(String(init.body || "{}"));
      rpcCalls.push(rpc);
      const ids = (rpc.p_transaction_ids || []).map(String);
      const rows = ids.map((id) => db.transactions.find((row) => String(row.id) === id && row.household_id === rpc.p_household_id));
      if (rows.some((row) => !row)) return new Response(JSON.stringify({ code: "P0001", message: "bulk_transaction_not_found" }), { status: 400, headers: { "content-type": "application/json" } });
      for (const row of rows) Object.assign(row, rpc.p_patch || {});
      return new Response(JSON.stringify([{ affected: ids.length }]), { status: 200, headers: { "content-type": "application/json" } });
    });
    try {
      const snapshot = () => JSON.stringify(db.transactions);
      const before = snapshot();
      const refusals = [];
      for (const [what, path, body, error, status] of [
        ["가계부 없음", "/api/transactions/batch", { ids: [TX[0]], category: "외식" }, "household_required", 400],
        ["가계부 빈 값", "/api/transactions/batch", { ids: [TX[0]], household_id: "  ", category: "외식" }, "household_required", 400],
        ["가계부가 문자열이 아님", "/api/transactions/batch", { ids: [TX[0]], household_id: 123, category: "외식" }, "household_required", 400],
        ["주소·본문의 가계부가 다름", `/api/transactions/batch?household_id=${TRIP}`, { ids: [TX[0]], household_id: HH, category: "외식" }, "household_many", 400],
        ["섞인 기록", "/api/transactions/batch", { ids: [TX[0], TX[3]], household_id: HH, category: "외식" }, "household_scope_mismatch", 409],
        ["다른 가계부 기록만", "/api/transactions/batch", { ids: [TX[3]], household_id: HH, category: "외식" }, "household_scope_mismatch", 409],
        ["없는 기록", "/api/transactions/batch", { ids: [TX[0], uuidOf("v156-tx-none")], household_id: HH, category: "외식" }, "household_scope_mismatch", 409],
        ["없는 기록만", "/api/transactions/batch", { ids: [uuidOf("v156-tx-none")], household_id: HH, category: "외식" }, "household_scope_mismatch", 409],
      ]) {
        const reply = await writesDuring(() => api(fx, path, { method: "PATCH", body }));
        refusals.push({ what, error, text: reply.text, status: reply.status });
        ok(reply.status === status && reply.data?.error === error && reply.writes.length === 0 && rpcCalls.length === 0 && snapshot() === before, `B 일괄 ${what} = ${status} ${error}, 저장소 쓰기 0·기록 그대로 (${reply.status} ${reply.data?.error} · 쓰기 ${reply.writes.length} · 함수 ${rpcCalls.length})`);
      }
      // 없는 기록·다른 가계부 기록은 같은 답(상태·본문 — 둘을 가를 수 없게).
      const mismatch = refusals.filter((item) => item.error === "household_scope_mismatch");
      ok(mismatch.length === 4 && mismatch.every((item) => item.status === 409 && item.text === mismatch[0].text) && JSON.parse(mismatch[0].text).message === MISMATCH, `B 일괄 섞임·다른 가계부만·없는 기록은 같은 답 (${[...new Set(mismatch.map((item) => item.text))].length}가지)`);
      ok(JSON.parse(refusals[0].text).message === REQUIRED && JSON.parse(refusals[3].text).message === MANY, "B 일괄 가계부 없음·여럿의 안내 문장");
      // 고른 가계부의 기록만이면 그대로 고친다 — 가계부 칸은 범위로만 쓰고 수정 값에는 넣지 않는다.
      const fine = await writesDuring(() => api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[0], TX[1]], household_id: HH, category: "외식" } }));
      ok(fine.status === 200 && fine.data?.ok === true && fine.data?.updatedCount === 2 && db.transactions.filter((row) => [TX[0], TX[1]].includes(row.id)).every((row) => row.category === "외식" && row.household_id === HH), `B 일괄 고른 가계부의 기록만 = 200·고침 (${fine.status} ${JSON.stringify(fine.data)})`);
      ok(rpcCalls.length === 1 && rpcCalls[0].p_household_id === HH && JSON.stringify(rpcCalls[0].p_patch) === JSON.stringify({ category: "외식" }), `B 일괄 함수에는 고른 가계부와 바꿀 칸만 (${JSON.stringify(rpcCalls[0]?.p_patch)})`);
      const viaQuery = await api(fx, `/api/transactions/batch?household_id=${HH}`, { method: "PATCH", body: { ids: [TX[2]], memo: "주소로 고른 가계부" } });
      ok(viaQuery.status === 200 && db.transactions.find((row) => row.id === TX[2])?.memo === "주소로 고른 가계부", `B 일괄 가계부를 주소로 실어도 된다 (${viaQuery.status})`);
      const sameTwice = await api(fx, `/api/transactions/batch?household_id=%20${HH}`, { method: "PATCH", body: { ids: [TX[2]], household_id: HH, memo: "같은 가계부 두 번" } });
      ok(sameTwice.status === 200 && db.transactions.find((row) => row.id === TX[2])?.memo === "같은 가계부 두 번", `B 일괄 주소·본문의 가계부가 같으면(빈칸은 뗌) 하나로 본다 (${sameTwice.status})`);
      const tripOwn = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[3]], household_id: TRIP, category: "숙소" } });
      ok(tripOwn.status === 200 && db.transactions.find((row) => row.id === TX[3])?.category === "숙소", `B 일괄 다른 가계부도 그 가계부를 고르면 그대로 (${tripOwn.status})`);
      const empty = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[0]], household_id: HH } });
      ok(empty.status === 400 && empty.data?.error === "empty_patch", `B 일괄 가계부만 실은 요청은 바꿀 것이 없다(empty_patch) (${empty.status} ${empty.data?.error})`);
      const source = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[0]], household_id: HH, source: "kakao" } });
      ok(source.status === 400 && source.data?.error === "immutable_field", `B 일괄 출처는 예전처럼 바꿀 수 없다 (${source.status} ${source.data?.error})`);
      const noIds = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { household_id: HH, category: "외식" } });
      ok(noIds.status === 400 && noIds.data?.error === "ids_required", "B 일괄 기록을 고르지 않으면 예전처럼 ids_required");
    } finally { restoreRpc(); }
    // 기록 하나 수정은 예전처럼 가계부 칸을 받지 않는다(그 기록의 가계부로 고친다).
    const single = await api(fx, `/api/transactions/${TX[0]}`, { method: "PATCH", body: { household_id: TRIP, memo: "옮기기" } });
    ok(single.status === 400 && single.data?.error === "immutable_field" && db.transactions.find((row) => row.id === TX[0])?.household_id === HH, `B 기록 하나 수정의 가계부 칸은 예전처럼 거절 (${single.status} ${single.data?.error})`);
  });

  // ── C 백업 ─────────────────────────────────────────────────────────────────────
  await section("C 가계부 없는 백업", async () => {
    for (const [query, location] of [
      [`month=${MONTH}`, `/backup?month=${MONTH}&err=admin_backup_household_required`],
      [`month=${MONTH}&range=all`, `/backup?month=${MONTH}&err=admin_backup_household_required`],
      [`month=${MONTH}&range=all&year=2026`, `/backup?month=${MONTH}&err=admin_backup_household_required`],
      [`month=${MONTH}&household_id=`, `/backup?month=${MONTH}&err=admin_backup_household_required`],
      [`household_id=%20%20&month=${MONTH}`, `/backup?month=${MONTH}&err=admin_backup_household_required`],
      ["month=bad", "/backup?err=admin_backup_household_required"],
      ["", "/backup?err=admin_backup_household_required"],
    ]) {
      const reply = await counted(() => get(fx, `/admin/export/json${query ? `?${query}` : ""}`, A));
      let parsed = null;
      try { parsed = JSON.parse(reply.text); } catch (_) { parsed = null; }
      ok(reply.status === 303 && reply.location === location && !parsed && !/attachment/.test(reply.disposition), `C /admin/export/json?${query} 는 파일 없이 백업 화면의 가계부 고르기로 (${reply.status} ${reply.location})`);
      ok(reply.calls <= 1 && !reply.paths.some((line) => /^(GET|HEAD) (households|transactions|household_members)\b/.test(line)), `C /admin/export/json?${query} 는 가계부·기록을 읽지 않는다(저장소 ${reply.calls}회 — 관리자 확인뿐)`);
    }
    const chooser = await get(fx, `/backup?month=${MONTH}&err=admin_backup_household_required`, A);
    ok(chooser.status === 200 && chooser.text.includes(`<div class="adcNotice adcErr" role="alert">${BACKUP_NOTICE}</div>`) && chooser.text.includes("어느 가계부를 볼지 먼저 고르세요."), `C 백업 고르기 위에 가계부를 하나 고른 뒤 받으라는 안내 (${chooser.status})`);
    ok(!chooser.text.includes("모든 가계부 ") && !chooser.text.includes('href="/admin/export/json?month='), "C 고르기 화면에 ‘모든 가계부’ 백업 길이 없다");
    const anon = await get(fx, `/admin/export/json?month=${MONTH}`);
    eq(`${anon.status} ${anon.location}`, "303 /?legacy=1", "C 세션 없는 백업 주소는 예전처럼 /?legacy=1 로");
  });

  await section("C 가계부 하나의 백업", async () => {
    const month = await counted(() => get(fx, `/admin/export/json?household_id=${HH}&month=${MONTH}`, A));
    let data = null;
    try { data = JSON.parse(month.text); } catch (_) { data = null; }
    ok(month.status === 200 && /attachment/.test(month.disposition) && month.disposition.includes(`accountbook_backup_${MONTH}_household.json`), `C 가계부 하나의 한 달 백업은 그대로 파일 (${month.status} ${month.disposition})`);
    ok(data?.scope?.household_id === HH && data.scope.household_scope === "selected" && data.scope.range === "month" && data.households.length === 1 && data.households[0].id === HH, "C 한 달 백업의 범위·가계부 = 고른 가계부 하나");
    ok(Array.isArray(data?.transactions) && data.transactions.length === monthRows(HH).length && data.transactions.every((row) => row.household_id === HH), `C 한 달 백업의 기록 = 그 가계부의 그 달 (${data?.transactions?.length})`);
    ok(month.calls <= 50 && month.paths.filter((line) => /^GET households\b/.test(line)).every((line) => line.includes(HH)), `C 한 달 백업은 고른 가계부만 읽는다(저장소 ${month.calls}회)`);
    const all = await get(fx, `/admin/export/json?household_id=${HH}&month=${MONTH}&range=all`, A);
    let allData = null;
    try { allData = JSON.parse(all.text); } catch (_) { allData = null; }
    ok(all.status === 200 && allData?.scope?.range === "all" && allData.scope.household_id === HH && allData.transactions.length === db.transactions.filter((row) => row.household_id === HH).length && all.disposition.includes("accountbook_backup_all-months_household.json"), `C 가계부 하나의 전체 기간 백업도 그대로 (${all.status} ${allData?.transactions?.length})`);
    const unknown = await get(fx, `/admin/export/json?household_id=${uuidOf("v156-gone")}&month=${MONTH}`, A);
    ok(unknown.status === 404 && JSON.parse(unknown.text)?.error === "backup_household_not_found", `C 없는 가계부의 백업은 예전처럼 404 (${unknown.status})`);
  });

  await section("C 백업센터", async () => {
    const center = await get(fx, `/backup?household_id=${HH}&month=${MONTH}`, A);
    const exportLinks = [...center.text.matchAll(/href="(\/admin\/export\/json\?[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    ok(center.status === 200 && exportLinks.length > 0 && exportLinks.every((href) => new URLSearchParams(href.split("?")[1]).get("household_id")), `C 백업센터의 백업 단추는 모두 가계부를 싣는다 (${exportLinks.length}개)`);
    ok(!center.text.includes("모든 가계부 ") && !center.text.includes("단추를 두지 않았습니다") && center.text.includes("백업 파일은 가계부마다 따로 만듭니다"), "C 백업센터에 ‘모든 가계부’ 단추·그 한계 안내가 없고 가계부마다 받는 길을 적는다");
  });

  // ── E 앱의 /ops-monitor 가 넘기는 관제 화면 ─────────────────────────────────────────────
  await section("E 앱의 관제 화면", async () => {
    const MONITOR_TOKEN = "v156-monitor-token";
    fx.env.OPS_MONITOR_TOKEN = MONITOR_TOKEN;
    const calls = [];
    fx.env.OPS_MONITOR = { fetch: (url, init) => { calls.push(String(url)); return monitor.fetch(new Request(url, init), { MONITOR_DB: {}, OPS_MONITOR_TOKEN: MONITOR_TOKEN }, {}); } };
    try {
      const page = await get(fx, "/ops-monitor", A);
      const link = (page.text.match(/<a class="button" id="adminHome" href="([^"]*)">관리 홈<\/a>/) || ["", ""])[1];
      ok(page.status === 200 && calls.some((url) => url.endsWith("/dashboard?base=/ops-monitor")) && link === "/?legacy=1" && (page.text.match(/id="adminHome"/g) || []).length === 1, `E 앱 /ops-monitor 화면 머리에 관리 홈 링크 하나(${link}) (${page.status})`);
      const home = await get(fx, link || "/?legacy=1", A);
      ok(home.status === 200 && currentNav(home.text).includes("관리 홈"), `E 그 링크는 관리 홈을 연다 (${home.status})`);
      const anon = await get(fx, "/ops-monitor");
      ok(anon.status === 303 && !anon.text.includes("adminHome"), `E 세션 없는 /ops-monitor 는 예전처럼 로그인으로 (${anon.status})`);
    } finally {
      delete fx.env.OPS_MONITOR;
      delete fx.env.OPS_MONITOR_TOKEN;
    }
  });
}));

// ── D 가계부 상세의 이어진 단톡방 — 따로 잡은 픽스처 ─────────────────────────────────────────
await withClock("2026-12-04", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "admin-scope-d-v229156";
  fx.env.ADMIN_SESSION_SECRET = "admin-scope-d-session-v229156";
  const db = fx.db;
  const ROOMHH = uuidOf("v156-room-hh", "room");
  db.households.push({ id: ROOMHH, name: "방 꼴 가계부", invite_code: "V156ROOM", created_at: "2026-11-01T00:00:00.000Z" });
  db.household_members.push({ household_id: ROOMHH, user_id: "user-bin", role: "owner", created_at: "2026-11-01T00:00:00.000Z" });
  resetIsolateState();
  const loginResponse = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((loginResponse.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  const LEGACY_KEY = kakaoGroupLinksSettingsKey();
  const legacyValue = (hid) => ({ household_id: hid, household_name: "옛 연결", invite_code: "", linked_by: "", linked_at: "2026-10-01T00:00:00.000Z" });
  const setLegacy = (entries) => {
    keepSettings(db, (row) => row.key !== LEGACY_KEY && !String(row.key).startsWith("kakao_group_link_v2254:"));
    if (entries.length) db.accountbook_settings.push({ key: LEGACY_KEY, value: JSON.stringify(Object.fromEntries(entries)) });
  };
  const rooms = (prefix, count, hid) => Array.from({ length: count }, (_, i) => [`${prefix}-${i}`, legacyValue(hid)]);
  const detail = (hid) => counted(() => get(fx, `/admin/households/${hid}`, A));
  const chunkReads = (paths) => paths.filter((line) => line.startsWith("GET accountbook_settings") && line.includes("key=in.(")).length;
  const kindOf = (html) => factOf(html, "종류");

  await section("D 적을 때는 정확한 수", async () => {
    setLegacy([]);
    const none = await detail(HH);
    ok(none.status === 200 && factOf(none.text, "이어진 단톡방") === "0곳" && kindOf(none.text).includes('class="adcBadge web">웹'), `D 옛 연결 없음 = ‘0곳’·웹 (${none.status} ${factOf(none.text, "이어진 단톡방")})`);
    setLegacy(rooms("v156-few", 3, HH));
    const few = await detail(HH);
    ok(few.status === 200 && factOf(few.text, "이어진 단톡방") === "3곳" && kindOf(few.text).includes('class="adcBadge room">단톡방'), `D 옛 연결 3곳 = ‘3곳’·단톡방 (${factOf(few.text, "이어진 단톡방")})`);
    setLegacy([...rooms("v156-mid", 150, HH), ...rooms("v156-other", 40, TRIP)]);
    const mid = await detail(HH);
    ok(mid.status === 200 && factOf(mid.text, "이어진 단톡방") === "150곳" && chunkReads(mid.paths) === 2, `D 옛 연결 150곳(다른 가계부 40곳 섞임) = 정확히 ‘150곳’, 대조 두 번 (${factOf(mid.text, "이어진 단톡방")} · 대조 ${chunkReads(mid.paths)})`);
  });

  await section("D 상한 경계", async () => {
    setLegacy(rooms("v156-edge", 1000, HH));
    const atCap = await detail(HH);
    ok(atCap.status === 200 && factOf(atCap.text, "이어진 단톡방") === "1000곳" && chunkReads(atCap.paths) === 10, `D 옛 연결 1,000곳 = 끝까지 센 정확한 수 (${factOf(atCap.text, "이어진 단톡방")} · 대조 ${chunkReads(atCap.paths)})`);
    setLegacy(rooms("v156-edge", 1001, HH));
    const over = await detail(HH);
    ok(over.status === 200 && factOf(over.text, "이어진 단톡방") === "1,000곳 이상(끝까지 세지 않았어요)" && chunkReads(over.paths) === 10 && kindOf(over.text).includes('class="adcBadge room">단톡방'), `D 옛 연결 1,001곳 = ‘1,000곳 이상(끝까지 세지 않았어요)’·단톡방, 대조 10번에서 멈춤 (${factOf(over.text, "이어진 단톡방")} · 대조 ${chunkReads(over.paths)})`);
  });

  await section("D 아주 많을 때", async () => {
    setLegacy([]);
    const plain = await detail(HH);
    setLegacy(rooms("v156-many", 5000, HH));
    const many = await detail(HH);
    ok(many.status === 200 && factOf(many.text, "이어진 단톡방") === "1,000곳 이상(끝까지 세지 않았어요)" && kindOf(many.text).includes('class="adcBadge room">단톡방'), `D 옛 연결 5,000곳 = 500 없이 ‘1,000곳 이상(끝까지 세지 않았어요)’·단톡방 (${many.status} ${factOf(many.text, "이어진 단톡방")})`);
    ok(chunkReads(many.paths) === 10 && many.calls === plain.calls + 10 && many.calls <= 40, `D 옛 연결 5,000곳: 대조 10번까지, 상세 한 번 DB ${many.calls}회(연결 없을 때 ${plain.calls}회 + 10 — 몫 50 보다 넉넉히 적다)`);
    ok(many.text.includes("<dt>기록</dt>") && many.text.includes("<dt>소유자</dt>") && many.text.includes('id="adcFullId"'), "D 상세의 나머지 칸은 그대로 그린다");
    // 같은 방들의 새 연결 줄이 모두 다른 가계부로 간다 — 1,000곳을 대조해도 이 가계부로 가는 방을 못 찾으면 수를 말하지 않고 종류도 정하지 않는다.
    const elsewhere = rooms("v156-many", 5000, HH).map(([groupKey]) => ({ key: kakaoGroupLinkItemSettingsKey(groupKey), value: JSON.stringify({ group_key: groupKey, household_id: TRIP, household_name: "제주", invite_code: "", linked_by: "", linked_at: "2026-11-01T00:00:00.000Z" }) }));
    for (const row of elsewhere) db.accountbook_settings.push(row);
    const undecided = await detail(HH);
    ok(undecided.status === 200 && factOf(undecided.text, "이어진 단톡방") === "확인 못 함(끝까지 세지 않았어요)" && kindOf(undecided.text) === CAPPED_UNKNOWN_BADGE && !/class="adcBadge (web|room|personal)">/.test(kindOf(undecided.text)), `D 새 줄이 모두 다른 가계부 = ‘확인 못 함(끝까지 세지 않았어요)’·‘종류 확인 못 함’(웹으로 보이지 않는다) (${factOf(undecided.text, "이어진 단톡방")} · ${kindOf(undecided.text).replace(/<[^>]+>/g, "")})`);
    ok(undecided.calls <= 40 && chunkReads(undecided.paths) === 10, `D 그때도 DB ${undecided.calls}회·대조 10번`);
    // 기록 관리 고정 머리(대조 두 번까지 — V22.9.155)는 그대로 ‘종류 확인 못 함’.
    const ledger = await get(fx, `/?legacy=1&tab=transactions&household_id=${HH}&month=2026-07`, A);
    ok(ledger.status === 200 && ledger.text.includes('<span class="adlBadge unknown"') && ledger.text.includes('class="ledgerTable"'), `D 기록 관리 고정 머리는 V22.9.155 그대로(‘종류 확인 못 함’·기록 표) (${ledger.status})`);
    // 단톡방 꼴 id 의 가계부는 대조를 못 끝내도 단톡방이다.
    const roomRows = rooms("v156-roomhh", 1500, ROOMHH);
    keepSettings(db, (row) => row.key !== LEGACY_KEY);
    db.accountbook_settings.push({ key: LEGACY_KEY, value: JSON.stringify(Object.fromEntries([...rooms("v156-many", 5000, HH), ...roomRows])) });
    for (const [groupKey] of roomRows) db.accountbook_settings.push({ key: kakaoGroupLinkItemSettingsKey(groupKey), value: JSON.stringify({ group_key: groupKey, household_id: TRIP, household_name: "제주", invite_code: "", linked_by: "", linked_at: "2026-11-01T00:00:00.000Z" }) });
    const roomUndecided = await detail(ROOMHH);
    ok(roomUndecided.status === 200 && factOf(roomUndecided.text, "이어진 단톡방") === "확인 못 함(끝까지 세지 않았어요)" && kindOf(roomUndecided.text).includes('class="adcBadge room">단톡방'), `D 단톡방 꼴 id 는 끝까지 세지 않아도 단톡방 (${kindOf(roomUndecided.text).replace(/<[^>]+>/g, "")})`);
    setLegacy([]);
  });

  await section("D 못 읽음", async () => {
    setLegacy(rooms("v156-fail", 20, HH));
    const fail = await failing(({ table, search }) => table === "accountbook_settings" && search.includes("kakao_group_links"), () => get(fx, `/admin/households/${HH}`, A));
    ok(fail.status === 200 && factOf(fail.text, "이어진 단톡방") === "읽지 못함" && kindOf(fail.text).includes('class="adcBadge web">웹'), `D 옛 연결표를 못 읽으면 예전처럼 ‘읽지 못함’(종류는 id·이름으로) (${fail.status} ${factOf(fail.text, "이어진 단톡방")})`);
    setLegacy([]);
  });
}));

// ── E 관제 2.0.1 ───────────────────────────────────────────────────────────────────
await section("E 관제 판·머리 링크", async () => {
  eq(MONITOR_VERSION, "2.0.1", "E 관제 판 이름은 2.0.1");
  const health = await (await monitor.fetch(new Request("https://monitor.example/health"), {}, {})).json();
  eq(health.version, "2.0.1", "E /health 가 2.0.1 을 알린다");
  for (const [base, home, other] of [["/ops-monitor", "/?legacy=1", '<a class="button" href="/ops-monitor/open">별도 관제 열기</a>'], ["", "https://malhaebook.com/?legacy=1", '<a class="button" href="https://malhaebook.com/ops-dashboard">기존 운영 화면</a>']]) {
    const html = dashboardHtml(base);
    const actions = (html.match(/<div class="actions">([\s\S]*?)<\/div><\/header>/) || ["", ""])[1];
    ok(actions.includes(`<a class="button" id="adminHome" href="${home}">관리 홈</a>`) && (html.match(/관리 홈/g) || []).length === 1, `E ${base || "관제 주소에서 직접"}: 머리에 관리 홈 링크 하나(${home})`);
    ok(actions.includes('<button class="primary" id="refresh">최신 기록 조회</button>') && actions.includes(other), `E ${base || "관제 주소에서 직접"}: 앞 판의 머리 단추·링크 그대로`);
  }
  // 관제 Worker 가 화면을 그리는 길(앱이 base=/ops-monitor 로 부를 때만 상대 주소).
  const env = { MONITOR_DB: {}, OPS_MONITOR_TOKEN: "v156-monitor-direct" };
  for (const [path, home] of [["/dashboard?base=/ops-monitor", "/?legacy=1"], ["/dashboard", "https://malhaebook.com/?legacy=1"], ["/dashboard?base=/elsewhere", "https://malhaebook.com/?legacy=1"]]) {
    const response = await monitor.fetch(new Request(`https://monitor.example${path}`, { headers: { authorization: `Bearer ${env.OPS_MONITOR_TOKEN}` } }), env, {});
    const html = await response.text();
    ok(response.status === 200 && html.includes(`id="adminHome" href="${home}"`), `E 관제 Worker ${path} 의 관리 홈 링크 = ${home} (${response.status})`);
  }
});

if (failures.length) {
  console.log(`FAIL: V22.9.156 관리 화면 남은 것 — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.156 관리 화면 남은 것 — 관리자 JSON API·백업의 가계부 범위·옛 관리 화면 머리·가계부 상세의 단톡방 세기 상한·관제 2.0.1 관리 홈 링크 (${checks} checks)`);
