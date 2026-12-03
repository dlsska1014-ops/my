// V22.9.153 백업 파일 두 가지 — 전체 점검(2026-12-02) 4번·5번을 좁게 고친 판의 검사.
//
// ── 무엇을 보나 ──
//  4번 한 시점 백업: 1,000건을 넘겨 쪽으로 읽는 사이 다른 구성원이 앞 쪽 기록 하나를 지우고 지난 날짜 기록 하나를 더하면(건수 그대로) 예전에는
//      지운 기록과 새 기록이 함께 담기고 내내 있던 기록 한 건이 빠진 1,001줄 파일이 200 으로 나갔다. 앞 쪽과 뒤 쪽의 기록을 하나씩 고친 경우도
//      어느 시점과도 맞지 않는 파일이었다. 이제 여러 쪽을 읽을 때 앞뒤의 바뀜 표식(같은 조건에서 마지막으로 바뀐 한 줄 + 전체 건수)이 다르면
//      처음부터 다시 읽고, 세 번 모두 다르면 파일을 만들지 않는다(‘읽는 사이 바뀌었다’ 안내). 바뀌지 않은 백업은 예전과 같은 파일이고,
//      더하는 조회는 한 쪽이면 1번(앞 표식), 여러 쪽이면 2번(앞뒤 표식)이다.
//  5번 나간 분의 지출: 백업 파일의 지출자 칸 ‘이전 구성원’·‘미지정’·‘…(나간 구성원)’ 은 지금 참여자 가운데 이름이 같은 분이 있어도 그분 앞으로
//      정하지 않는다 — 가져오는 분 이름으로 두고 확인 후 저장(처음에 체크 안 됨)이며, 이름이 같은 분을 이름으로 알린다. 예전 판 이름표(업데이트
//      전 이름)로도 찾지 않고, 이 말로 파일의 이름 규칙을 가리지도 않는다. 바뀌지 않은 가계부의 백업은 그대로 다시 가져와도 경고가 없다.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 실행: node validation/validate-v229153-backup.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import app from "../src/index.js";
import { BASE, ctx, fixture, intercept, post, putSetting } from "./lib-audit-v22934.mjs";
import * as rowsModule from "../src/modules/data/households-members-rows.js";

let checks = 0;
const failures = [];
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { ok(actual === expected, `${msg} (실제 ${JSON.stringify(actual)} · 기대 ${JSON.stringify(expected)})`); }
async function section(name, task) {
  try { await task(); } catch (error) { checks += 1; failures.push(`${name}: 예외 ${String(error?.stack || error).split("\n").slice(0, 3).join(" | ").slice(0, 500)}`); }
}
function resetIsolateState() {
  for (const name of ["__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_AUTH_WIDE_BLOCKED"]) globalThis[name]?.clear?.();
  if (Array.isArray(globalThis.__AB_OPS_EVENTS)) globalThis.__AB_OPS_EVENTS.length = 0;
}
async function get(fx, path, { cookie = fx.cookie } = {}) {
  globalThis.__AB_TRAFFIC_BUCKETS?.clear?.();
  const response = await app.fetch(new Request(`${BASE}${path}`, { headers: { ...(cookie ? { cookie } : {}), accept: "text/html" } }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", disposition: response.headers.get("content-disposition") || "", text: await response.text() };
}
const parse = (text) => { try { return JSON.parse(text); } catch (_) { return null; } };
const sameList = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const CSV_HEADER = "날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID";
// 백업 CSV(머리줄 + 줄마다 날짜·구분·금액·분류·내용·결제수단·지출자·출처·기록ID). 이 검사의 내용 칸에는 쉼표가 없다.
function fileRows(text) {
  return String(text || "").replace(/^﻿/, "").split("\r\n").slice(1).filter(Boolean).map((line) => {
    const cells = line.split(",");
    return { amount: Number(cells[2]), memo: cells[4], spender: cells[6], id: cells[8] };
  });
}

// ══ 4번 한 시점 백업 ═══════════════════════════════════════════════════════════════════════════
const BULK = "house-bulk";
const pad = (n) => String(n).padStart(5, "0");
// 기록마다 만든 때(created_at)·마지막으로 바뀐 때(updated_at — DB 기본값 now(), 고칠 때마다 트리거가 그 시각을 넣는다)를 다르게 둔다.
const seedAt = (n) => new Date(Date.UTC(2026, 7, 15) + n * 1000).toISOString();
let dbClock = Date.UTC(2026, 10, 10);
const dbNow = () => new Date(dbClock += 1000).toISOString(); // 처음 넣은 어느 기록보다 늦다(읽는 사이의 쓰기)
const bulkRow = (n, date = "2026-08-15", at = seedAt(n)) => ({ id: `bulk-${pad(n)}`, household_id: BULK, user_id: "user-bin", transaction_date: date, type: "expense", amount: 1000 + n, category: "식비", memo: `기록-${pad(n)}`, payment_method: "국민카드", source: "web", raw_text: `기록-${pad(n)}`, created_at: at, updated_at: at });
function seedBulk(fx, count = 1001) {
  fx.db.households.push({ id: BULK, name: "큰 가계부", invite_code: "BULK2265", created_at: "2026-07-01T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: BULK, user_id: "user-bin", role: "owner", created_at: "2026-07-01T00:00:00.000Z" });
  for (let n = 1; n <= count; n += 1) fx.db.transactions.push(bulkRow(n));
}
const bulkRows = (fx) => fx.db.transactions.filter((row) => row.household_id === BULK);
const bulkMemos = (fx) => bulkRows(fx).map((row) => row.memo);
const memosIn = (text) => (String(text).match(/기록-\d{5}/g) || []);
// 다른 구성원이 하는 일(DB 가 하는 대로 — 더한 기록은 updated_at 이 지금, 고친 기록은 트리거가 updated_at 을 지금으로).
const removeRow = (fx, n) => { fx.db.transactions = fx.db.transactions.filter((row) => row.id !== `bulk-${pad(n)}`); };
const addPast = (fx, n) => { const at = dbNow(); fx.db.transactions.push(bulkRow(n, "2026-08-01", at)); };
const touchRow = (fx, n, amount) => { const row = fx.db.transactions.find((item) => item.id === `bulk-${pad(n)}`); row.amount = amount; row.updated_at = dbNow(); };
const MARK_ORDER = "updated_at.desc,id.desc";
const filtersOf = (url) => { const params = new URLSearchParams(url.search); for (const key of ["select", "order", "limit", "offset"]) params.delete(key); return [...params.entries()].map(([key, value]) => `${key}=${value}`).sort().join("&"); };
// 큰 가계부의 기록 조회를 지켜본다. 쪽(기록 조회)과 바뀜 표식(마지막으로 바뀐 한 줄)을 따로 세고, 그 밖의 저장소 호출도 센다.
// onSecondPage(횟수) 는 둘째 쪽(offset=1000) 요청이 저장소에 닿기 직전에 불린다 — 첫 쪽을 읽은 뒤 다른 구성원이 기록을 바꾼 것처럼.
function watchBulk(fx, onSecondPage = null) {
  const seen = { pages: 0, firstPages: 0, secondPages: 0, marks: 0, other: 0, markUrls: [], pageUrls: [], markPrefer: [] };
  const restore = intercept(async ({ url, method, init }) => {
    if (url.hostname !== "mock.supabase.co") return null;
    if (method !== "GET" || !url.pathname.endsWith("/transactions") || !url.search.includes(encodeURIComponent(`eq.${BULK}`))) { seen.other += 1; return null; }
    if (url.searchParams.get("order") === MARK_ORDER) {
      seen.marks += 1;
      seen.markUrls.push(url);
      seen.markPrefer.push(new Headers(init.headers || {}).get("prefer") || "");
      return null;
    }
    seen.pages += 1;
    seen.pageUrls.push(url);
    const offset = Number(url.searchParams.get("offset") || 0);
    if (offset === 0) seen.firstPages += 1;
    if (offset === 1000) { seen.secondPages += 1; if (onSecondPage) onSecondPage(seen.secondPages); }
    return null;
  });
  return { seen, restore };
}
let adminSeq = 0;
async function adminCookie(fx) {
  fx.env.ADMIN_PASSWORD = "admin-pass";
  fx.env.ADMIN_SESSION_SECRET = "admin-secret";
  adminSeq += 1;
  const response = await app.fetch(new Request(`${BASE}/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html", "cf-connecting-ip": `198.51.100.${(adminSeq % 200) + 30}` },
    body: new URLSearchParams({ password: "admin-pass", return_to: "/backup" }).toString(),
  }), fx.env, ctx);
  return ((response.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
}

await section("4번 지우고 더함(건수 그대로)", async () => {
  for (const [label, query] of [["전체 기간", `household_id=${BULK}&month=2026-08&range=all`], ["한 달", `household_id=${BULK}&month=2026-08`]]) {
    // 첫 쪽(새 기록 1,000건)을 읽은 뒤 다른 구성원이 첫 쪽의 기록-00500 을 지우고 지난 날짜(8월 1일) 기록 하나를 더한다. 건수는 1,001 그대로라
    // 쪽마다의 전체 건수·id 겹침만 보던 예전 확인을 지나, 둘째 쪽이 새 기록을 주고 기록-00001 은 어느 쪽에도 담기지 않았다.
    await fixture(async (fx) => {
      resetIsolateState();
      seedBulk(fx);
      const watch = watchBulk(fx, (time) => { if (time === 1) { removeRow(fx, 500); addPast(fx, 2000); } });
      let csv;
      try { csv = await get(fx, `/my/backup.csv?${query}`); } finally { watch.restore(); }
      const memos = memosIn(csv.text);
      ok(csv.status === 200 && /attachment/.test(csv.disposition), `4번 ${label}·지우고 더함: 파일이 내려간다 (${csv.status} ${csv.location})`);
      eq(bulkRows(fx).length, 1001, `4번 ${label}·지우고 더함: 저장소의 건수는 그대로다(장면 확인)`);
      eq(memos.length, 1001, `4번 ${label}·지우고 더함: 줄 수 = 지금 기록 수`);
      ok(sameList(memos, bulkMemos(fx)), `4번 ${label}·지우고 더함: 파일의 기록 = 바뀐 뒤 저장소의 기록(한 시점)`);
      ok(memos.includes("기록-00001") && !memos.includes("기록-00500") && memos.includes("기록-02000"), `4번 ${label}·지우고 더함: 내내 있던 기록은 있고, 지운 기록은 없고, 새 기록은 있다 (00001 ${memos.includes("기록-00001")} · 00500 ${memos.includes("기록-00500")} · 02000 ${memos.includes("기록-02000")})`);
      eq(watch.seen.firstPages, 2, `4번 ${label}·지우고 더함: 처음부터 한 번 다시 읽었다`);
      eq(watch.seen.marks, 3, `4번 ${label}·지우고 더함: 바뀜 표식 = 앞 1 + 읽기마다 뒤 1`);
    });
  }
});

await section("4번 앞뒤 쪽을 고침", async () => {
  // 첫 쪽의 기록-00700 과 둘째 쪽의 기록-00001 을 고친다(건수·id 그대로). 예전에는 기록-00700 은 고치기 전 금액, 기록-00001 은 고친 뒤 금액이 담겨
  // 어느 시점과도 맞지 않았다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx);
    const watch = watchBulk(fx, (time) => { if (time === 1) { touchRow(fx, 700, 77000); touchRow(fx, 1, 11000); } });
    let csv;
    try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08&range=all`); } finally { watch.restore(); }
    const amounts = Object.fromEntries(fileRows(csv.text).map((row) => [row.memo, row.amount]));
    eq(csv.status, 200, "4번 앞뒤 쪽을 고침: 파일이 내려간다");
    ok(amounts["기록-00700"] === 77000 && amounts["기록-00001"] === 11000, `4번 앞뒤 쪽을 고침: 두 기록 모두 고친 뒤 금액이다 (${amounts["기록-00700"]} · ${amounts["기록-00001"]})`);
    const stored = Object.fromEntries(bulkRows(fx).map((row) => [row.memo, Number(row.amount)]));
    ok(Object.keys(amounts).length === 1001 && Object.entries(amounts).every(([memo, amount]) => stored[memo] === amount), "4번 앞뒤 쪽을 고침: 1,001건 모두 저장소와 같은 금액");
    eq(watch.seen.firstPages, 2, "4번 앞뒤 쪽을 고침: 처음부터 한 번 다시 읽었다");
  });
  // 서버가 전체 건수를 주지 않아도(쪽마다의 확인이 견줄 것이 없을 때) 마지막으로 바뀐 줄로 알아본다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx);
    fx.db.__omit_count_header = true;
    const watch = watchBulk(fx, (time) => { if (time === 1) { removeRow(fx, 500); addPast(fx, 2000); } });
    let csv;
    try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08&range=all`); } finally { watch.restore(); }
    const memos = memosIn(csv.text);
    ok(csv.status === 200 && memos.length === 1001 && sameList(memos, bulkMemos(fx)), `4번 건수를 주지 않는 서버·지우고 더함: 바뀐 뒤 저장소와 같은 파일 (${csv.status}, ${memos.length}줄)`);
    eq(watch.seen.firstPages, 2, "4번 건수를 주지 않는 서버·지우고 더함: 처음부터 한 번 다시 읽었다");
  });
});

await section("4번 바뀌지 않은 백업과 더하는 조회", async () => {
  // 1,001건(두 쪽): 파일은 예전과 같고, 더하는 조회는 앞뒤 표식 2번이다. 표식은 쪽과 같은 조건(가계부·기간)에서 한 줄만 읽는다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx);
    const watch = watchBulk(fx);
    let csv;
    try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08&range=all`); } finally { watch.restore(); }
    const rows = fileRows(csv.text);
    ok(csv.status === 200 && csv.text.replace(/^﻿/, "").startsWith(`${CSV_HEADER}\r\n`), `4번 그대로: 머리줄이 예전과 같다 (${csv.status})`);
    ok(rows.length === 1001 && sameList(rows.map((row) => row.memo), bulkMemos(fx)) && rows[0].memo === "기록-01001" && rows[1000].memo === "기록-00001", "4번 그대로: 1,001건이 예전 순서(새 기록부터)로 담긴다");
    eq(watch.seen.pages, 2, "4번 그대로: 기록 조회는 쪽마다 한 번(두 번)");
    eq(watch.seen.marks, 2, "4번 그대로: 더하는 조회는 앞뒤 표식 2번");
    const mark = watch.seen.markUrls[0];
    const firstPage = watch.seen.pageUrls[0];
    ok(mark && mark.searchParams.get("select") === "id,updated_at" && mark.searchParams.get("limit") === "1" && !mark.searchParams.has("offset") && /count=exact/i.test(watch.seen.markPrefer[0] || ""), `4번 그대로: 표식은 한 줄(id·updated_at)과 전체 건수만 읽는다 (${mark ? mark.search : "없음"})`);
    ok(mark && firstPage && filtersOf(mark) === filtersOf(firstPage) && filtersOf(mark).includes(`household_id=eq.${BULK}`), `4번 그대로: 표식은 쪽과 같은 조건이다 (${mark ? filtersOf(mark) : ""} / ${firstPage ? filtersOf(firstPage) : ""})`);
    ok(watch.seen.markUrls.every((url) => url.search === mark.search), "4번 그대로: 앞뒤 표식은 같은 조회다");
  });
  // 한 쪽으로 끝나는 가계부(보통의 한 달 백업): 한 번의 조회가 한 시점이라 뒤 표식은 읽지 않는다 — 더하는 조회 1번.
  await fixture(async (fx) => {
    resetIsolateState();
    let pages = 0, marks = 0;
    const restore = intercept(async ({ url, method }) => {
      if (url.hostname === "mock.supabase.co" && method === "GET" && url.pathname.endsWith("/transactions")) { if (url.searchParams.get("order") === MARK_ORDER) marks += 1; else pages += 1; }
      return null;
    });
    let csv;
    try { csv = await get(fx, "/my/backup.csv?household_id=house-home&month=2026-07"); } finally { restore(); }
    const stored = fx.db.transactions.filter((row) => row.household_id === "house-home" && String(row.transaction_date).startsWith("2026-07")).length;
    ok(csv.status === 200 && stored > 0 && fileRows(csv.text).length === stored, `4번 한 쪽짜리: ${stored}건이 담긴다 (${csv.status}, ${fileRows(csv.text).length}줄)`);
    eq(pages, 1, "4번 한 쪽짜리: 기록 조회 한 번");
    eq(marks, 1, "4번 한 쪽짜리: 더하는 조회는 앞 표식 1번");
  });
  // 1만 건(열 쪽): 더하는 조회는 여전히 앞뒤 표식 2번이다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 10000);
    const watch = watchBulk(fx);
    let csv;
    try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08&range=all`); } finally { watch.restore(); }
    const memos = memosIn(csv.text);
    ok(csv.status === 200 && memos.length === 10000 && new Set(memos).size === 10000, `4번 1만 건: 모두 한 번씩 담긴다 (${csv.status}, ${memos.length}줄)`);
    eq(watch.seen.pages, 10, "4번 1만 건: 기록 조회 열 번");
    eq(watch.seen.marks, 2, "4번 1만 건: 더하는 조회는 앞뒤 표식 2번");
    ok(watch.seen.pages + watch.seen.marks + watch.seen.other <= 50, `4번 1만 건: 요청 하나의 저장소 호출이 50번 안 (${watch.seen.pages + watch.seen.marks + watch.seen.other}번)`);
  });
  // 4만 건(전체 기간 백업의 한도): 앞뒤 표식을 더해도 요청 하나의 DB 호출 몫(50번) 안에서 끝까지 읽는다. 픽스처의 표를 4만 줄로 복사하지 않게
  // 기록 조회만 같은 꼴의 답(쪽 + 전체 건수)으로 바로 준다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 0);
    const TOTAL = 40000;
    let pages = 0, marks = 0, calls = 0;
    const restore = intercept(async ({ url, method }) => {
      if (url.hostname !== "mock.supabase.co") return null;
      calls += 1;
      if (method !== "GET" || !url.pathname.endsWith("/transactions") || !url.search.includes(encodeURIComponent(`eq.${BULK}`))) return null;
      if (url.searchParams.get("order") === MARK_ORDER) {
        marks += 1;
        return Response.json([{ id: `bulk-${pad(TOTAL)}`, updated_at: seedAt(TOTAL) }], { headers: { "content-range": `0-0/${TOTAL}` } });
      }
      pages += 1;
      const offset = Number(url.searchParams.get("offset") || 0);
      const count = Math.max(0, Math.min(Number(url.searchParams.get("limit") || 1000), TOTAL - offset));
      return Response.json(Array.from({ length: count }, (_, i) => bulkRow(TOTAL - offset - i)), { headers: { "content-range": count ? `${offset}-${offset + count - 1}/${TOTAL}` : `*/${TOTAL}` } });
    });
    let csv;
    try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08&range=all`); } finally { restore(); }
    ok(csv.status === 200 && memosIn(csv.text).length === TOTAL, `4번 4만 건: 파일이 내려간다 (${csv.status}, ${memosIn(csv.text).length}줄)`);
    ok(pages === 40 && marks === 2, `4번 4만 건: 기록 조회 40번 + 표식 2번 (${pages} + ${marks})`);
    ok(calls <= 50, `4번 4만 건: 요청 하나의 저장소 호출이 50번 안 (${calls}번)`);
  });
});

await section("4번 계속 바뀜", async () => {
  // 읽을 때마다 건수가 그대로인 바뀜(지우고 더함)이 생기면 세 번 읽고 그만둔다 — 파일 대신 백업 화면에서 이유를 알린다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx);
    let k = 0;
    const watch = watchBulk(fx, () => { k += 1; removeRow(fx, 500 + k); addPast(fx, 3000 + k); });
    let csv;
    try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08&range=all`); } finally { watch.restore(); }
    eq(csv.status, 303, "4번 계속 바뀜(지우고 더함): 파일을 만들지 않고 돌려보낸다");
    eq(csv.location, `/my/backup?household_id=${BULK}&month=2026-08&err=backup_rows_changed`, "4번 계속 바뀜(지우고 더함): 백업 화면으로");
    eq(watch.seen.firstPages, 3, "4번 계속 바뀜(지우고 더함): 세 번까지만 읽는다");
    eq(watch.seen.marks, 4, "4번 계속 바뀜(지우고 더함): 표식은 앞 1 + 읽기마다 뒤 1");
    ok(!/기록-\d{5}/.test(csv.text), "4번 계속 바뀜(지우고 더함): 응답에 기록이 실리지 않는다");
    const screen = await get(fx, csv.location);
    ok(screen.status === 200 && screen.text.includes("내려받는 동안 기록이 바뀌어 백업 파일을 만들지 않았습니다. 겹치거나 빠진 파일을 내려보내지 않았습니다. 잠시 후 다시 내려받아 주세요."), "4번 계속 바뀜(지우고 더함): 백업 화면이 이유를 알린다");
  });
  // 읽을 때마다 앞 쪽·뒤 쪽 기록을 하나씩 고쳐도 같다(건수·id 그대로).
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx);
    let k = 0;
    const watch = watchBulk(fx, () => { k += 1; touchRow(fx, 700, 70000 + k); touchRow(fx, 1, 10000 + k); });
    let csv;
    try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08`); } finally { watch.restore(); }
    ok(csv.status === 303 && csv.location.endsWith("err=backup_rows_changed") && !/기록-\d{5}/.test(csv.text), `4번 계속 바뀜(고침, 한 달): 파일을 만들지 않는다 (${csv.status} ${csv.location})`);
    eq(watch.seen.firstPages, 3, "4번 계속 바뀜(고침, 한 달): 세 번까지만 읽는다");
  });
  // 관리자 백업(JSON 전체 기간·CSV 한 달)도 같은 읽기를 쓴다 — 파일 없이 409.
  await fixture(async (fx) => {
    resetIsolateState();
    const cookie = await adminCookie(fx);
    seedBulk(fx);
    let k = 0;
    const watch = watchBulk(fx, () => { k += 1; removeRow(fx, 600 + k); addPast(fx, 4000 + k); });
    let res;
    try { res = await get(fx, `/admin/export/json?month=2026-08&household_id=${BULK}&range=all`, { cookie }); } finally { watch.restore(); }
    const body = parse(res.text);
    ok(res.status === 409 && body?.error === "backup_rows_changed" && !res.disposition && !body?.transactions, `4번 관리자 JSON 계속 바뀜: 409, 파일 없음 (${res.status} ${body?.error || ""})`);
    k = 0;
    const watchCsv = watchBulk(fx, () => { k += 1; removeRow(fx, 700 + k); addPast(fx, 5000 + k); });
    let adminCsv;
    try { adminCsv = await get(fx, `/admin/csv?month=2026-08&household_id=${BULK}`, { cookie }); } finally { watchCsv.restore(); }
    ok(adminCsv.status === 409 && adminCsv.text.includes("거래가 바뀌어 CSV 파일을 만들지 않았습니다.") && !/기록-\d{5}/.test(adminCsv.text), `4번 관리자 CSV 계속 바뀜: 409, 파일 없음 (${adminCsv.status})`);
  });
  // 관리자 JSON 백업: 한 번 바뀌면 다시 읽어 한 시점의 기록을 담는다.
  await fixture(async (fx) => {
    resetIsolateState();
    const cookie = await adminCookie(fx);
    seedBulk(fx);
    const watch = watchBulk(fx, (time) => { if (time === 1) { removeRow(fx, 500); addPast(fx, 2000); } });
    let res;
    try { res = await get(fx, `/admin/export/json?month=2026-08&household_id=${BULK}&range=all`, { cookie }); } finally { watch.restore(); }
    const memos = (parse(res.text)?.transactions || []).map((row) => row.memo);
    ok(res.status === 200 && memos.length === 1001 && sameList(memos, bulkMemos(fx)), `4번 관리자 JSON 지우고 더함: 바뀐 뒤 저장소와 같은 기록 (${res.status}, ${memos.length}건)`);
  });
});

await section("4번 DB 호출 몫", async () => {
  // 조회 함수를 작은 몫으로 바로 불러 본다(두 쪽짜리 가계부).
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx);
    const read = (limit) => rowsModule.fetchAdminRowsRange({ ...fx.env, __AB_DB_BUDGET: { used: 0, limit } }, { householdId: BULK, start: "2000-01-01", end: "2100-01-01", type: "all", limit: 40000, stable: true });
    // 몫 4 = 앞 표식 + 두 쪽 + 뒤 표식. 건수가 그대로인 바뀜을 뒤 표식이 알아보고, 다시 읽다가 몫이 떨어지면 ‘읽는 사이 바뀌었다’ 로 끝난다.
    const watch = watchBulk(fx, (time) => { if (time === 1) { removeRow(fx, 500); addPast(fx, 2000); } });
    let changed = null, got = null;
    try { got = await read(4); } catch (err) { changed = err; } finally { watch.restore(); }
    ok(!got && rowsModule.isRowsChangedDuringReadError(changed) && changed?.status === "budget", `4번 몫 4·지우고 더함: ‘읽는 사이 바뀌었다’ 로 끝난다 (${changed?.code || (got ? `rows ${got.length}` : "no error")} ${changed?.status || ""})`);
    // 바뀌지 않으면 몫 4 안에서 끝난다. 몫 3 이면 뒤 표식을 읽지 못해 첫 읽기의 몫 부족(예전처럼 그 오류 그대로)이다 — 확인하지 못한 파일을 내지 않는다.
    const calm = await read(4);
    eq(calm.length, 1001, "4번 몫 4·그대로: 모두 읽는다");
    let short = null, shortRows = null;
    try { shortRows = await read(3); } catch (err) { short = err; }
    ok(!shortRows && String(short?.code || "") === "supabase_subrequest_budget_before_dispatch", `4번 몫 3·그대로: 뒤 표식을 못 읽으면 첫 읽기의 몫 부족 그대로 (${short?.code || (shortRows ? `rows ${shortRows.length}` : "no error")})`);
  });
});

// ══ 5번 나간 분의 지출과 같은 이름의 지금 참여자 ════════════════════════════════════════════════════
// 저장은 UUID 사람 id 만 남긴다(cleanImportedRowsForInsert) — 픽스처의 사람 id 를 운영처럼 UUID 로 바꿔 저장된 지출자까지 본다.
const U = { bin: "00153000-0000-4000-8000-0000000000b1", wifi: "00153000-0000-4000-8000-0000000000b2", gone: "00153000-0000-4000-8000-0000000000b3", same: "00153000-0000-4000-8000-0000000000b4" };
const who = (id) => Object.entries(U).find(([, value]) => value === id)?.[0] || String(id ?? "null");
function useUuids(fx) {
  const map = new Map([["user-bin", U.bin], ["user-wifi", U.wifi]]);
  const swap = (value) => map.get(String(value)) || value;
  for (const user of fx.db.users) user.id = swap(user.id);
  for (const row of fx.db.household_members) row.user_id = swap(row.user_id);
  for (const row of fx.db.transactions) row.user_id = swap(row.user_id);
  putSetting(fx, "member_aliases:house-home", JSON.stringify({ [U.bin]: "Bin", [U.wifi]: "WIFI♥" }));
}
function addNamesake(fx, nickname) {
  fx.db.users.push({ id: U.same, kakao_user_key: "kakao_login:same153", nickname, created_at: "2026-07-02T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: "house-home", user_id: U.same, role: "member", created_at: "2026-07-02T00:00:00.000Z" });
}
function addGoneExpense(fx, userId = U.gone) {
  if (userId === U.gone && !fx.db.users.some((user) => user.id === U.gone)) fx.db.users.push({ id: U.gone, kakao_user_key: "kakao_login:gone153", nickname: "민수", created_at: "2026-07-01T00:00:00.000Z" });
  fx.db.transactions.push({ id: "tx-gone-1", household_id: "house-home", user_id: userId, transaction_date: "2026-07-20", type: "expense", amount: 8500, category: "식비", memo: "나간 분 점심", payment_method: "현금", source: "kakao", raw_text: "점심 8500", created_at: "2026-07-20T03:00:00.000Z", updated_at: "2026-07-20T03:00:00.000Z" });
}
async function exportCsv(fx, cookie, hid = "house-home", month = "2026-07") {
  globalThis.__AB_TRAFFIC_BUCKETS?.clear?.();
  const response = await app.fetch(new Request(`${BASE}/my/backup.csv?household_id=${hid}&month=${month}`, { headers: { cookie } }), fx.env, ctx);
  return { status: response.status, text: (await response.text()).replace(/^﻿/, "") };
}
async function importPreview(fx, cookie, csvText, { hid = "house-home", month = "2026-07" } = {}) {
  globalThis.__AB_TRAFFIC_BUCKETS?.clear?.();
  const res = await post(fx, "/my/import", { import_action: "preview", household_id: hid, month, csv_text: csvText, skip_duplicates: "1" }, { cookie });
  const token = res.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "";
  const payload = token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) : {};
  const ready = payload.ready || [];
  const checked = [...res.text.matchAll(/<input class="importPick" type="checkbox" name="selected_rows" value="(\d+)"[^>]*>/g)].filter((match) => / checked/.test(match[0])).map((match) => match[1]);
  const byMemo = (memo) => ready.find((entry) => entry?.row?.memo === memo);
  return { status: res.status, text: res.text, token, ready, checked, byMemo };
}
async function importCommit(fx, cookie, preview, rows, { hid = "house-home", month = "2026-07" } = {}) {
  globalThis.__AB_TRAFFIC_BUCKETS?.clear?.();
  const values = new URLSearchParams({ import_action: "commit", import_token: preview.token, household_id: hid, month });
  for (const n of rows) values.append("selected_rows", String(n));
  return post(fx, "/my/import", values, { cookie });
}
const lineOf = (csv, memo) => csv.split("\r\n").find((line) => line.includes(memo)) || "";
const stored8500 = (fx) => fx.db.transactions.filter((row) => row.household_id === "house-home" && Number(row.amount) === 8500);
const PLAIN_PLACEHOLDER_NOTE = (word) => `지출자가 ‘${word}’이라 지금 참여자와 이어지지 않아 가져오는 분 이름으로 저장합니다. 확인 후 저장하세요.`;
const NAMESAKE_NOTE = (word, names) => `지출자가 ‘${word}’이라 누구의 기록인지 알 수 없어 가져오는 분 이름으로 저장합니다. ${names} 님의 이름(업데이트 전 이름 포함)과 같지만, 백업 파일의 이 말은 내보낼 때 참여자가 아니던 분(나간 분·지출자 없음)을 뜻하기도 해 그분 앞으로 정하지 않았습니다. 확인 후 저장하세요.`;

// 나간 분(민수)의 8,500원 지출을 내보내고(지출자 칸 ‘이전 구성원’), 그 기록을 지운 뒤 그 파일을 다시 가져온다.
async function departedScene(fx, { namesake = "", userId = U.gone, word = "이전 구성원" } = {}) {
  resetIsolateState();
  useUuids(fx);
  addGoneExpense(fx, userId);
  if (namesake) addNamesake(fx, namesake);
  const cookie = fx.cookieFor(U.bin);
  const exported = await exportCsv(fx, await cookie);
  const line = lineOf(exported.text, "나간 분 점심");
  fx.db.transactions = fx.db.transactions.filter((row) => row.id !== "tx-gone-1");
  const preview = await importPreview(fx, await cookie, `${CSV_HEADER}\n${line}`);
  return { cookie: await cookie, exported, line, preview, entry: preview.byMemo("나간 분 점심"), word };
}

await section("5번 같은 이름이 없을 때(예전 그대로)", async () => {
  await fixture(async (fx) => {
    const scene = await departedScene(fx);
    ok(scene.line.split(",")[6] === "이전 구성원", `5번 같은 이름 없음: 나간 분의 지출자 칸은 ‘이전 구성원’ (${scene.line})`);
    ok(scene.entry && who(scene.entry.row.user_id) === "bin" && scene.entry.needs_confirmation === true, `5번 같은 이름 없음: 가져오는 분 이름으로, 확인 후 저장 (${scene.entry ? who(scene.entry.row.user_id) : "행 없음"})`);
    ok(JSON.stringify(scene.entry?.warnings || []) === JSON.stringify([PLAIN_PLACEHOLDER_NOTE("이전 구성원")]), `5번 같은 이름 없음: 예전 안내 그대로 (${JSON.stringify(scene.entry?.warnings || [])})`);
    eq(scene.preview.checked.length, 0, "5번 같은 이름 없음: 처음에 체크되어 있지 않다");
    await importCommit(fx, scene.cookie, scene.preview, scene.preview.checked);
    eq(stored8500(fx).length, 0, "5번 같은 이름 없음: 체크된 행만 저장하면 저장되지 않는다");
  });
});

await section("5번 닉네임이 ‘이전 구성원’ 인 지금 참여자", async () => {
  await fixture(async (fx) => {
    const scene = await departedScene(fx, { namesake: "이전 구성원" });
    ok(scene.line.split(",")[6] === "이전 구성원", `5번 닉네임 ‘이전 구성원’: 나간 분의 지출자 칸은 ‘이전 구성원’ (${scene.line})`);
    // 예전에는 이 행이 경고 없이, 체크된 채 닉네임 ‘이전 구성원’ 인 분(same) 앞으로 저장됐다.
    ok(scene.entry && who(scene.entry.row.user_id) === "bin" && scene.entry.needs_confirmation === true, `5번 닉네임 ‘이전 구성원’: 이름이 같은 분이 아니라 가져오는 분 이름으로, 확인 후 저장 (${scene.entry ? who(scene.entry.row.user_id) : "행 없음"} · ${scene.entry?.needs_confirmation})`);
    ok(JSON.stringify(scene.entry?.warnings || []) === JSON.stringify([NAMESAKE_NOTE("이전 구성원", "‘이전 구성원’")]), `5번 닉네임 ‘이전 구성원’: 이름이 같은 분을 알린다 (${JSON.stringify(scene.entry?.warnings || [])})`);
    ok(scene.preview.text.includes("그분 앞으로 정하지 않았습니다."), "5번 닉네임 ‘이전 구성원’: 미리보기 화면에 그 안내가 보인다");
    eq(scene.preview.checked.length, 0, "5번 닉네임 ‘이전 구성원’: 처음에 체크되어 있지 않다");
    await importCommit(fx, scene.cookie, scene.preview, scene.preview.checked);
    eq(stored8500(fx).length, 0, "5번 닉네임 ‘이전 구성원’: 체크된 행만 저장하면 아무 행도 저장되지 않는다");
    // 사용자가 그 행을 골라 저장해도 이름이 같은 분 앞으로 가지 않는다(가져오는 분 앞으로 저장되고, 지출자는 나중에 고친다).
    const again = await importPreview(fx, scene.cookie, `${CSV_HEADER}\n${scene.line}`);
    await importCommit(fx, scene.cookie, again, again.ready.map((entry) => entry.row_number));
    const saved = stored8500(fx);
    ok(saved.length === 1 && who(saved[0].user_id) === "bin", `5번 닉네임 ‘이전 구성원’: 골라 저장하면 가져오는 분 앞으로 (${JSON.stringify(saved.map((row) => who(row.user_id)))})`);
    eq(fx.db.transactions.filter((row) => row.user_id === U.same).length, 0, "5번 닉네임 ‘이전 구성원’: 이름이 같은 분 앞으로 저장된 기록 0건");
  });
});

await section("5번 닉네임이 ‘미지정’ 인 지금 참여자", async () => {
  // 지출자 없는 기록(user_id 없음)은 ‘미지정’ 으로 내보낸다.
  await fixture(async (fx) => {
    const scene = await departedScene(fx, { namesake: "미지정", userId: null });
    ok(scene.line.split(",")[6] === "미지정", `5번 닉네임 ‘미지정’: 지출자 없는 기록의 지출자 칸은 ‘미지정’ (${scene.line})`);
    ok(scene.entry && who(scene.entry.row.user_id) === "bin" && scene.entry.needs_confirmation === true, `5번 닉네임 ‘미지정’: 가져오는 분 이름으로, 확인 후 저장 (${scene.entry ? who(scene.entry.row.user_id) : "행 없음"})`);
    ok(JSON.stringify(scene.entry?.warnings || []) === JSON.stringify([NAMESAKE_NOTE("미지정", "‘미지정’")]), `5번 닉네임 ‘미지정’: 이름이 같은 분을 알린다 (${JSON.stringify(scene.entry?.warnings || [])})`);
    eq(scene.preview.checked.length, 0, "5번 닉네임 ‘미지정’: 처음에 체크되어 있지 않다");
    await importCommit(fx, scene.cookie, scene.preview, scene.preview.checked);
    eq(fx.db.transactions.filter((row) => row.user_id === U.same).length, 0, "5번 닉네임 ‘미지정’: 이름이 같은 분 앞으로 저장된 기록 0건");
  });
});

await section("5번 ‘…(나간 구성원)’ 꼴", async () => {
  // 정산·요약이 나간 분에게 붙이는 꼴을 지출자 칸에 적은 파일. 닉네임이 그 꼴인 지금 참여자가 있어도 그분 앞으로 정하지 않는다.
  await fixture(async (fx) => {
    resetIsolateState();
    useUuids(fx);
    addNamesake(fx, "서연(나간 구성원)");
    const cookie = await fx.cookieFor(U.bin);
    const preview = await importPreview(fx, cookie, `${CSV_HEADER}\n2026-07-21,지출,6200,식비,나간 꼴 행,현금,서연(나간 구성원),kakao,`);
    const entry = preview.byMemo("나간 꼴 행");
    ok(entry && who(entry.row.user_id) === "bin" && entry.needs_confirmation === true && (entry.warnings || []).some((line) => line.includes("그분 앞으로 정하지 않았습니다.")), `5번 ‘(나간 구성원)’ 꼴: 가져오는 분 이름으로, 확인 후 저장 (${entry ? who(entry.row.user_id) : "행 없음"} · ${JSON.stringify(entry?.warnings || [])})`);
    eq(preview.checked.length, 0, "5번 ‘(나간 구성원)’ 꼴: 처음에 체크되어 있지 않다");
  });
});

await section("5번 업데이트 전 별명 ‘이전 구성원’", async () => {
  // 디디는 이 판 전에 별명을 ‘이전 구성원’ 으로 저장해 두었다(지금은 기본 이름 꼴이라 쓰지 않아 ‘디디’ 로 보인다). 아빠(별명)·카카오사용자 둘과 함께.
  // 그 판들이 내보낸 백업이면 ‘이전 구성원’ 은 디디의 기록일 수도, 나간 분의 기록일 수도 있다 — 예전 판 이름표로도 디디 앞으로 정하지 않는다.
  // 이 말은 파일의 이름 규칙을 가리는 데도 쓰지 않아, 같은 파일의 ‘카카오사용자 2’(지금 규칙 = 둘째, 예전 규칙 = 셋째)는 규칙을 모르는 행으로 남는다.
  await fixture(async (fx) => {
    resetIsolateState();
    const HID = "house-legacy153";
    const P = { A: "00153000-0000-4000-8000-0000000000a1", B: "00153000-0000-4000-8000-0000000000a2", C: "00153000-0000-4000-8000-0000000000a3", D: "00153000-0000-4000-8000-0000000000a4" };
    const at = (n) => `2026-07-0${n}T00:00:00.000Z`;
    fx.db.households.push({ id: HID, name: "예전 별명 가계부", invite_code: "LEG153", created_at: at(1) });
    for (const [name, nickname, n] of [["A", "카카오사용자", 1], ["B", "카카오사용자", 2], ["C", "카카오사용자", 3], ["D", "디디", 4]]) {
      fx.db.users.push({ id: P[name], kakao_user_key: `kakao_login:legacy153-${name}`, nickname, created_at: at(n) });
      fx.db.household_members.push({ household_id: HID, user_id: P[name], role: name === "A" ? "owner" : "member", created_at: at(n) });
    }
    putSetting(fx, `member_aliases:${HID}`, JSON.stringify({ [P.A]: "아빠", [P.D]: "이전 구성원" }));
    const members = await rowsModule.fetchHouseholdMembers(fx.env, HID);
    const labels = rowsModule.memberNameMap(members);
    const legacy = rowsModule.legacyMemberLabelCandidatesV229152(members);
    ok(labels[P.A] === "아빠" && labels[P.B] === "카카오사용자 2" && labels[P.C] === "카카오사용자 3" && labels[P.D] === "디디", `5번 업데이트 전 별명: 지금 이름표(장면 확인 ${JSON.stringify(Object.values(labels))})`);
    ok(JSON.stringify(legacy.get("이전 구성원")) === JSON.stringify([P.D]) && JSON.stringify(legacy.get("카카오사용자 2")) === JSON.stringify([P.C]), `5번 업데이트 전 별명: 예전 이름표(장면 확인 ${JSON.stringify([...legacy.keys()])})`);
    const cookie = await fx.cookieFor(P.A);
    const csv = [CSV_HEADER, "2026-07-22,지출,7300,식비,예전 별명 행,현금,이전 구성원,kakao,", "2026-07-22,지출,4100,식비,둘째 번호 행,현금,카카오사용자 2,kakao,"].join("\n");
    const preview = await importPreview(fx, cookie, csv, { hid: HID });
    const placeholderRow = preview.byMemo("예전 별명 행");
    const numberedRow = preview.byMemo("둘째 번호 행");
    const person = (id) => Object.entries(P).find(([, value]) => value === id)?.[0] || String(id ?? "null");
    ok(placeholderRow && person(placeholderRow.row.user_id) === "A" && placeholderRow.needs_confirmation === true, `5번 업데이트 전 별명: ‘이전 구성원’ 행은 디디가 아니라 가져오는 분 이름으로, 확인 후 저장 (${placeholderRow ? person(placeholderRow.row.user_id) : "행 없음"})`);
    ok(JSON.stringify(placeholderRow?.warnings || []) === JSON.stringify([NAMESAKE_NOTE("이전 구성원", "‘디디’")]), `5번 업데이트 전 별명: 예전 이름이 같은 분을 알린다 (${JSON.stringify(placeholderRow?.warnings || [])})`);
    ok(numberedRow && person(numberedRow.row.user_id) === "B" && numberedRow.needs_confirmation === true && (numberedRow.warnings || []).some((line) => line.includes("업데이트 전에 내려받은 백업이면 ‘카카오사용자 3’ 님의 기록일 수 있으니")), `5번 업데이트 전 별명: ‘카카오사용자 2’ 는 규칙을 모르는 행(지금 이름의 분 + 다른 후보 안내) (${numberedRow ? person(numberedRow.row.user_id) : "행 없음"} · ${JSON.stringify(numberedRow?.warnings || [])})`);
    eq(preview.checked.length, 0, "5번 업데이트 전 별명: 두 행 모두 처음에 체크되어 있지 않다");
  });
});

await section("5번 바뀌지 않은 가계부의 백업 왕복", async () => {
  // 지금 참여자의 기록만 있는 가계부: 한 달 백업을 내려받아 그 달 기록을 지운 뒤 그 파일을 그대로 가져오면, 모든 행이 경고 없이 체크된 채 제 지출자로 돌아온다.
  await fixture(async (fx) => {
    resetIsolateState();
    useUuids(fx);
    const cookie = await fx.cookieFor(U.bin);
    const inMonth = (row) => row.household_id === "house-home" && String(row.transaction_date).startsWith("2026-07");
    const before = fx.db.transactions.filter(inMonth).map((row) => `${row.memo}|${Number(row.amount)}|${row.user_id}`).sort();
    const exported = await exportCsv(fx, cookie);
    const spenders = new Set(fileRows(exported.text).map((row) => row.spender));
    ok(exported.status === 200 && before.length > 0 && fileRows(exported.text).length === before.length && ![...spenders].some((name) => /이전 구성원|미지정|나간 구성원/.test(name)), `5번 왕복: ${before.length}건이 지금 참여자 이름으로 내려간다 (${[...spenders].join("·")})`);
    fx.db.transactions = fx.db.transactions.filter((row) => !inMonth(row));
    const preview = await importPreview(fx, cookie, exported.text);
    ok(preview.status === 200 && preview.ready.length === before.length, `5번 왕복: 모든 행이 저장 후보 (${preview.ready.length}/${before.length})`);
    ok(preview.ready.every((entry) => !entry.needs_confirmation && !(entry.warnings || []).length && !entry.error_code), `5번 왕복: 경고·확인 필요 없음 (${JSON.stringify(preview.ready.filter((entry) => entry.needs_confirmation || (entry.warnings || []).length).map((entry) => entry.warnings))})`);
    eq(preview.checked.length, before.length, "5번 왕복: 모든 행이 처음부터 체크되어 있다");
    await importCommit(fx, cookie, preview, preview.checked);
    const after = fx.db.transactions.filter(inMonth).map((row) => `${row.memo}|${Number(row.amount)}|${row.user_id}`).sort();
    ok(JSON.stringify(after) === JSON.stringify(before), `5번 왕복: 저장 뒤 내용·금액·지출자가 내려받기 전과 같다 (${after.length}/${before.length})`);
  });
});

if (failures.length) {
  console.error(`FAIL: V22.9.153 백업 — ${failures.length} of ${checks} checks`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`PASS: V22.9.153 백업 — 한 시점 백업(건수 그대로인 바뀜), 나간 분 지출의 같은 이름 (${checks} checks)`);
