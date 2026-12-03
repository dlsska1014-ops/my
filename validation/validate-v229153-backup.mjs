// V22.9.153 백업 파일 두 가지 — 전체 점검(2026-12-02) 4번·5번과 그 고침에 대한 Codex 처음 검토(P1·P2·P3)를 좁게 고친 판의 검사.
//
// ── 무엇을 보나 ──
//  4번 백업 읽기의 바뀜 확인: 1,000건을 넘겨 쪽으로 읽는 사이 다른 구성원이 앞 쪽 기록 하나를 지우고 지난 날짜 기록 하나를 더하면(건수 그대로) 예전에는
//      지운 기록과 새 기록이 함께 담기고 내내 있던 기록 한 건이 빠진 1,001줄 파일이 200 으로 나갔다. 앞 쪽과 뒤 쪽의 기록을 하나씩 고친 경우도 같았다.
//      이제 여러 쪽을 읽을 때 앞뒤의 바뀜 표식(같은 조건의 정확한 전체 건수 + 마지막으로 바뀐 20줄의 id·updated_at 차례)이 다르면 처음부터 다시 읽고,
//      세 번 모두 다르면 파일을 만들지 않는다(‘읽는 사이 바뀌었다’ 안내).
//      Codex 처음 검토: 한 줄짜리 표식은 같은 시각·더 작은 id 의 새 기록과 앞 표식의 최댓값보다 이른 시각의 늦은 커밋을 지움과 함께 놓쳤고, 건수를 주지 않는
//      서버에서는 지우기만 한 바뀜과 짧은 첫 응답(500줄)을 그대로 내보냈다. 이제 여러 쪽 읽기는 정확한 건수가 있어야 성공이고, 한 쪽 읽기는 그 쪽이 온전함을
//      보이거나 앞 표식의 건수와 받은 줄 수가 같아야 한다. 기록의 updated_at 은 DB 가 넣는 쓰기 시작 시각이라(한 트랜잭션으로 쓴 묶음은 같은 시각) 검사의
//      기록도 그렇게 둔다. 남는 틈(마지막으로 바뀐 20줄 밖으로 밀린 늦은 쓰기)은 코드 주석에 적었다 — 이 검사가 ‘어느 한 시점과 꼭 맞다’ 를 보이지는 않는다.
//      더하는 조회는 한 쪽이면 1번(앞 표식), 여러 쪽이면 2번(앞뒤 표식)이다. 앞 표식의 건수로 이번 읽기에 드는 호출을 미리 세어, 요청 하나의 DB 호출 몫
//      (50번) 안에서 끝까지 읽을 수 없으면 쪽을 읽기 전에 ‘너무 커서 만들지 않았다’ 로 알린다(처음 고친 판은 읽다가 몫이 떨어져 500·503). 관리자 CSV 의
//      분류·결제수단 하나와 가져오기 이력의 출처는 DB 조건으로 줄여, 걸러지는 기록이 바뀌어도 다시 읽지 않는다.
//  5번 나간 분의 지출: 백업 파일의 지출자 칸 ‘이전 구성원’·‘미지정’·‘…(나간 구성원)’ 은 지금 참여자 가운데 이름이 같은 분이 있어도 그분 앞으로
//      정하지 않는다 — 가져오는 분 이름으로 두고 확인 후 저장(처음에 체크 안 됨)이며, 이름이 같은 분을 이름으로 알린다(가져오는 분 자신이면 그렇게 적는다).
//      Codex 처음 검토: 그런 행이 다른 사람의 같은 거래와 중복으로 맞춰져 확인 화면에 오기 전에 빠졌다. 이제 같은 원본에서 앞서 저장한 행(고정 ID·출처
//      열쇠 — V22.9.126 FC-22)일 때만 자동으로 빼고, 내용만 같으면 중복 ‘후보’로 알린다. 지금 참여자의 기록만 있는 가계부의 백업은 그대로 다시 가져와도
//      경고가 없다.
//  Codex 재검토(마지막 — 이 판은 다시 검토받지 않는다): 한 쪽 응답은 그 응답의 정확한 건수가 받은 줄 수와 같을 때만 바로 돌려주고 건수가 빠졌으면 뒤 표식으로
//      확인한다(1번 — 앞 표식 500 → 501 의 건수 없는 500줄이 200 이었다). 표식의 추정 건수(count=planned·estimated)는 건수 없는 것으로 본다(3번). 첫 쪽의 정확한
//      건수가 앞 표식과 다르면 그 쪽에서 멈추고 몫을 다시 세며, 건수 없는 앞 표식으로는 쪽을 읽지 않는다 — 몫 부족은 500 이 아니라 안내다(4번). 안내는 고른 범위·
//      넘은 한도를 적고 더 나눌 수 없으면 그렇게 말한다(5번). 원본이 남은 같은 가계부로 다시 가져온 ‘미지정’ 행은 기록ID·날짜·구분·금액·내용이 같으면 뺀다(6번).
//      중복 후보 경고는 파일의 행 순서와 상관없다(7번). 최신 20줄 밖의 늦은 쓰기(2번)는 DB 변경이 있어야 막을 수 있어 고치지 않았다 — 아래 ‘알려진 틈’.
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

// ══ 4번 백업 읽기의 바뀜 확인 ═════════════════════════════════════════════════════════════════════
const BULK = "house-bulk";
const MARK_ROWS = "20"; // 바뀜 표식이 읽는 ‘마지막으로 바뀐 줄’ 수(households-members-rows.js STABLE_READ_MARK_ROWS_V229153)
const pad = (n) => String(n).padStart(5, "0");
// 기록의 updated_at 은 그 쓰기의 트랜잭션이 시작한 시각이다(DB 기본값 now() — 고칠 때는 트리거가 넣는다). 한 트랜잭션으로 여러 줄을 쓴 묶음(가져오기·여러 줄
// 메시지·정기 반영)은 같은 시각이고, 따로 쓴 기록은 몇십 초씩 떨어진다 — 처음 넣는 기록은 네 줄씩 같은 시각인 묶음으로 둔다(맨 위 = 기록-01000·01001).
const seedAt = (n) => new Date(Date.UTC(2026, 7, 15) + Math.floor(n / 4) * 37000).toISOString();
let dbClock = Date.UTC(2026, 10, 10);
const dbNow = () => new Date(dbClock += 1000).toISOString(); // 처음 넣은 어느 기록보다 늦다(읽는 사이에 시작해 끝난 쓰기)
const bulkRow = (n, date = "2026-08-15", at = seedAt(n)) => ({ id: `bulk-${pad(n)}`, household_id: BULK, user_id: "user-bin", transaction_date: date, type: "expense", amount: 1000 + n, category: "식비", memo: `기록-${pad(n)}`, payment_method: "국민카드", source: "web", raw_text: `기록-${pad(n)}`, created_at: at, updated_at: at });
function seedBulk(fx, count = 1001) {
  fx.db.households.push({ id: BULK, name: "큰 가계부", invite_code: "BULK2265", created_at: "2026-07-01T00:00:00.000Z" });
  fx.db.household_members.push({ household_id: BULK, user_id: "user-bin", role: "owner", created_at: "2026-07-01T00:00:00.000Z" });
  for (let n = 1; n <= count; n += 1) fx.db.transactions.push(bulkRow(n));
}
const bulkRows = (fx) => fx.db.transactions.filter((row) => row.household_id === BULK);
const bulkMemos = (fx) => bulkRows(fx).map((row) => row.memo);
const memosIn = (text) => (String(text).match(/기록-\d{5}/g) || []);
const latestAt = (fx) => bulkRows(fx).map((row) => row.updated_at).sort().pop();
// 다른 구성원이 하는 일(DB 가 하는 대로 — 더한 기록의 updated_at 은 그 쓰기의 시작 시각, 고친 기록은 트리거가 updated_at 을 지금으로).
const removeRow = (fx, n) => { fx.db.transactions = fx.db.transactions.filter((row) => row.id !== `bulk-${pad(n)}`); };
const addAt = (fx, n, at, id = "") => { fx.db.transactions.push({ ...bulkRow(n, "2026-08-01", at), ...(id ? { id } : {}) }); };
const addPast = (fx, n) => addAt(fx, n, dbNow());
const touchRow = (fx, n, amount) => { const row = fx.db.transactions.find((item) => item.id === `bulk-${pad(n)}`); row.amount = amount; row.updated_at = dbNow(); };
const MARK_ORDER = "updated_at.desc,id.desc";
const filtersOf = (url) => { const params = new URLSearchParams(url.search); for (const key of ["select", "order", "limit", "offset"]) params.delete(key); return [...params.entries()].map(([key, value]) => `${key}=${value}`).sort().join("&"); };
// 큰 가계부의 기록 조회를 지켜본다. 쪽(기록 조회)과 바뀜 표식을 따로 세고, 그 밖의 저장소 호출도 센다.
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
// 큰 가계부의 기록 조회에 같은 꼴의 답(쪽·표식 + 정확한 건수)을 바로 준다 — 픽스처의 표를 수만 줄로 복사하지 않는다(바뀌지 않는 가계부).
function syntheticBulk(TOTAL, { source = "web" } = {}) {
  const seen = { calls: 0, marks: 0, pages: 0 };
  const restore = intercept(async ({ url, method }) => {
    if (url.hostname !== "mock.supabase.co") return null;
    seen.calls += 1;
    if (method !== "GET" || !url.pathname.endsWith("/transactions") || !url.search.includes(encodeURIComponent(`eq.${BULK}`))) return null;
    const mark = url.searchParams.get("order") === MARK_ORDER;
    if (mark) seen.marks += 1; else seen.pages += 1;
    const limit = Number(url.searchParams.get("limit") || 1000);
    const offset = Number(url.searchParams.get("offset") || 0);
    const count = Math.max(0, Math.min(limit, TOTAL - offset));
    const rows = Array.from({ length: count }, (_, i) => ({ ...bulkRow(TOTAL - offset - i), source }));
    return Response.json(mark ? rows.map((row) => ({ id: row.id, updated_at: row.updated_at })) : rows, { headers: { "content-range": count ? `${offset}-${offset + count - 1}/${TOTAL}` : `*/${TOTAL}` } });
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
const ALL_RANGE = `household_id=${BULK}&month=2026-08&range=all`;
// 백업 화면이 ‘너무 커서 만들지 않았다’ 를 알리는 문구(kakao/reply-texts.js backup_too_large_month·backup_too_large_all — Codex 재검토 P2).
const MONTH_TOO_LARGE_TEXT = "선택한 달의 기록이 많아 한 번에 읽을 수 있는 양을 넘어 CSV 파일을 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 이 화면에서는 한 달보다 작게 나눠 내려받을 수 없습니다.";
const ALL_TOO_LARGE_TEXT = "전체 기간 기록이 4만 건을 넘어 한 CSV 파일로 내려받을 수 없습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 월별 CSV로 나눠 내려받아 주세요.";

await section("4번 지우고 더함(건수 그대로)", async () => {
  for (const [label, query] of [["전체 기간", ALL_RANGE], ["한 달", `household_id=${BULK}&month=2026-08`]]) {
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
      ok(sameList(memos, bulkMemos(fx)), `4번 ${label}·지우고 더함: 파일의 기록 = 바뀐 뒤 저장소의 기록`);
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
    try { csv = await get(fx, `/my/backup.csv?${ALL_RANGE}`); } finally { watch.restore(); }
    const amounts = Object.fromEntries(fileRows(csv.text).map((row) => [row.memo, row.amount]));
    eq(csv.status, 200, "4번 앞뒤 쪽을 고침: 파일이 내려간다");
    ok(amounts["기록-00700"] === 77000 && amounts["기록-00001"] === 11000, `4번 앞뒤 쪽을 고침: 두 기록 모두 고친 뒤 금액이다 (${amounts["기록-00700"]} · ${amounts["기록-00001"]})`);
    const stored = Object.fromEntries(bulkRows(fx).map((row) => [row.memo, Number(row.amount)]));
    ok(Object.keys(amounts).length === 1001 && Object.entries(amounts).every(([memo, amount]) => stored[memo] === amount), "4번 앞뒤 쪽을 고침: 1,001건 모두 저장소와 같은 금액");
    eq(watch.seen.firstPages, 2, "4번 앞뒤 쪽을 고침: 처음부터 한 번 다시 읽었다");
  });
});

await section("4번 한 줄 표식이 놓치던 바뀜", async () => {
  // 지우기만(건수를 주는 서버): 건수가 줄어 처음부터 다시 읽는다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx);
    const watch = watchBulk(fx, (time) => { if (time === 1) removeRow(fx, 500); });
    let csv;
    try { csv = await get(fx, `/my/backup.csv?${ALL_RANGE}`); } finally { watch.restore(); }
    const memos = memosIn(csv.text);
    ok(csv.status === 200 && memos.length === 1000 && sameList(memos, bulkMemos(fx)) && memos.includes("기록-00001") && !memos.includes("기록-00500"), `4번 지우기만: 바뀐 뒤 저장소와 같은 파일 (${csv.status}, ${memos.length}줄)`);
    eq(watch.seen.firstPages, 2, "4번 지우기만: 처음부터 한 번 다시 읽었다");
  });
  // 건수가 그대로인 바뀜 셋(옛 기록을 지운 만큼 더함). 한 줄짜리 표식(맨 위 기록-01001)으로는 앞뒤가 같아 보여 섞인 파일이 200 이었다.
  //  - 같은 시각·작은 id: 지금 마지막으로 바뀐 묶음(기록-01000·01001)과 같은 시각이고 id 가 더 작은 새 기록.
  //  - 늦은 커밋: 앞 표식을 읽을 때 이미 시작해 읽는 사이 끝난 쓰기 — 앞 표식의 최댓값보다 이른 시각이다.
  //  - 묶음 쓰기: 한 트랜잭션으로 세 줄(같은 시각)을 더하고 옛 기록 세 줄을 지움.
  for (const [label, change, added] of [
    ["같은 시각·작은 id", (fx) => { removeRow(fx, 500); addAt(fx, 2000, latestAt(fx), "bulk-00999z"); }, ["기록-02000"]],
    ["늦은 커밋", (fx) => { const late = new Date(Date.parse(latestAt(fx)) - 5000).toISOString(); removeRow(fx, 500); addAt(fx, 2000, late); }, ["기록-02000"]],
    ["묶음 쓰기", (fx) => { const at = dbNow(); for (const n of [500, 501, 502]) removeRow(fx, n); for (const n of [2001, 2002, 2003]) addAt(fx, n, at); }, ["기록-02001", "기록-02002", "기록-02003"]],
  ]) {
    await fixture(async (fx) => {
      resetIsolateState();
      seedBulk(fx);
      const watch = watchBulk(fx, (time) => { if (time === 1) change(fx); });
      let csv;
      try { csv = await get(fx, `/my/backup.csv?${ALL_RANGE}`); } finally { watch.restore(); }
      const memos = memosIn(csv.text);
      eq(bulkRows(fx).length, 1001, `4번 ${label}: 저장소의 건수는 그대로다(장면 확인)`);
      ok(csv.status === 200 && memos.length === 1001 && sameList(memos, bulkMemos(fx)), `4번 ${label}: 바뀐 뒤 저장소와 같은 파일 (${csv.status}, ${memos.length}줄)`);
      ok(memos.includes("기록-00001") && !memos.includes("기록-00500") && added.every((memo) => memos.includes(memo)), `4번 ${label}: 내내 있던 기록은 있고, 지운 기록은 없고, 새 기록은 있다`);
      eq(watch.seen.firstPages, 2, `4번 ${label}: 처음부터 한 번 다시 읽었다`);
    });
  }
  // 건수를 주지 않는 서버: 여러 쪽 파일은 앞뒤가 같은지 확인할 수 없어 만들지 않는다(바뀌지 않아도, 지우기만 해도 — 처음 고친 판은 지우기만 하면 지운 기록이
  // 담기고 내내 있던 기록이 빠진 1,000줄 파일이 200 이었다). 한 쪽짜리도 받은 줄이 전부인지 알 수 없어 같다. 사용자 안내는 ‘읽는 사이 바뀌었다’ 그대로다.
  for (const [label, change, query] of [["바뀌지 않음", null, ALL_RANGE], ["지우기만", (fx) => removeRow(fx, 500), ALL_RANGE], ["한 쪽짜리", null, "household_id=house-home&month=2026-07"]]) {
    await fixture(async (fx) => {
      resetIsolateState();
      seedBulk(fx);
      fx.db.__omit_count_header = true;
      const watch = watchBulk(fx, (time) => { if (time === 1 && change) change(fx); });
      let csv;
      try { csv = await get(fx, `/my/backup.csv?${query}`); } finally { watch.restore(); }
      const hid = new URLSearchParams(query).get("household_id");
      ok(csv.status === 303 && csv.location === `/my/backup?household_id=${hid}&month=${new URLSearchParams(query).get("month")}&err=backup_rows_changed` && !/기록-\d{5}/.test(csv.text), `4번 건수를 주지 않는 서버·${label}: 파일을 만들지 않고 백업 화면으로 (${csv.status} ${csv.location})`);
    });
  }
  // 앞 표식은 1,001건인데 첫 쪽 응답이 건수 없이 500줄이면(잘린 응답) 한 쪽으로 끝난 읽기처럼 보여 500줄 파일이 200 이었다 — 이제 다시 읽어 1,001건을 담는다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx);
    let shortened = 0;
    const watch = watchBulk(fx);
    const stop = intercept(async ({ url, method, forward }) => {
      if (url.hostname !== "mock.supabase.co" || method !== "GET" || !url.pathname.endsWith("/transactions") || !url.search.includes(encodeURIComponent(`eq.${BULK}`))) return null;
      if (url.searchParams.get("order") === MARK_ORDER || Number(url.searchParams.get("offset") || 0) !== 0 || shortened) return null;
      shortened += 1;
      const data = await (await forward()).json();
      return Response.json(data.slice(0, 500));
    });
    let csv;
    try { csv = await get(fx, `/my/backup.csv?${ALL_RANGE}`); } finally { stop(); watch.restore(); }
    const memos = memosIn(csv.text);
    ok(csv.status === 200 && memos.length === 1001 && sameList(memos, bulkMemos(fx)), `4번 짧은 첫 응답(건수 없음): 다시 읽어 1,001건을 담는다 (${csv.status}, ${memos.length}줄)`);
    eq(watch.seen.firstPages, 2, "4번 짧은 첫 응답(건수 없음): 처음부터 한 번 다시 읽었다");
  });
});

await section("4번 바뀌지 않은 백업과 더하는 조회", async () => {
  // 1,001건(두 쪽): 파일은 예전과 같고, 더하는 조회는 앞뒤 표식 2번이다. 표식은 쪽과 같은 조건(가계부·기간)에서 마지막으로 바뀐 20줄만 읽는다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx);
    const watch = watchBulk(fx);
    let csv;
    try { csv = await get(fx, `/my/backup.csv?${ALL_RANGE}`); } finally { watch.restore(); }
    const rows = fileRows(csv.text);
    ok(csv.status === 200 && csv.text.replace(/^﻿/, "").startsWith(`${CSV_HEADER}\r\n`), `4번 그대로: 머리줄이 예전과 같다 (${csv.status})`);
    ok(rows.length === 1001 && sameList(rows.map((row) => row.memo), bulkMemos(fx)) && rows[0].memo === "기록-01001" && rows[1000].memo === "기록-00001", "4번 그대로: 1,001건이 예전 순서(새 기록부터)로 담긴다");
    eq(watch.seen.pages, 2, "4번 그대로: 기록 조회는 쪽마다 한 번(두 번)");
    eq(watch.seen.marks, 2, "4번 그대로: 더하는 조회는 앞뒤 표식 2번");
    const mark = watch.seen.markUrls[0];
    const firstPage = watch.seen.pageUrls[0];
    ok(mark && mark.searchParams.get("select") === "id,updated_at" && mark.searchParams.get("limit") === MARK_ROWS && mark.searchParams.get("order") === MARK_ORDER && !mark.searchParams.has("offset") && /count=exact/i.test(watch.seen.markPrefer[0] || ""), `4번 그대로: 표식은 마지막으로 바뀐 ${MARK_ROWS}줄(id·updated_at)과 정확한 전체 건수만 읽는다 (${mark ? mark.search : "없음"})`);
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
    try { csv = await get(fx, `/my/backup.csv?${ALL_RANGE}`); } finally { watch.restore(); }
    const memos = memosIn(csv.text);
    ok(csv.status === 200 && memos.length === 10000 && new Set(memos).size === 10000, `4번 1만 건: 모두 한 번씩 담긴다 (${csv.status}, ${memos.length}줄)`);
    eq(watch.seen.pages, 10, "4번 1만 건: 기록 조회 열 번");
    eq(watch.seen.marks, 2, "4번 1만 건: 더하는 조회는 앞뒤 표식 2번");
    ok(watch.seen.pages + watch.seen.marks + watch.seen.other <= 50, `4번 1만 건: 요청 하나의 저장소 호출이 50번 안 (${watch.seen.pages + watch.seen.marks + watch.seen.other}번)`);
  });
  // 4만 건(전체 기간 백업의 한도): 앞뒤 표식을 더해도 요청 하나의 DB 호출 몫(50번) 안에서 끝까지 읽는다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 0);
    const synthetic = syntheticBulk(40000);
    let csv;
    try { csv = await get(fx, `/my/backup.csv?${ALL_RANGE}`); } finally { synthetic.restore(); }
    ok(csv.status === 200 && memosIn(csv.text).length === 40000, `4번 4만 건: 파일이 내려간다 (${csv.status}, ${memosIn(csv.text).length}줄)`);
    ok(synthetic.seen.pages === 40 && synthetic.seen.marks === 2, `4번 4만 건: 기록 조회 40번 + 표식 2번 (${synthetic.seen.pages} + ${synthetic.seen.marks})`);
    ok(synthetic.seen.calls <= 50, `4번 4만 건: 요청 하나의 저장소 호출이 50번 안 (${synthetic.seen.calls}번)`);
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
    try { csv = await get(fx, `/my/backup.csv?${ALL_RANGE}`); } finally { watch.restore(); }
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
  // 관리자 JSON 백업: 한 번 바뀌면 다시 읽어 바뀐 뒤의 기록을 담는다.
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
    // 몫 4 = 앞 표식 + 두 쪽 + 뒤 표식(두 쪽짜리를 읽기 시작할 수 있는 가장 작은 몫). 건수가 그대로인 바뀜을 뒤 표식이 알아보고, 다시 읽을 몫이 없으면
    // ‘읽는 사이 바뀌었다’ 로 끝난다.
    const watch = watchBulk(fx, (time) => { if (time === 1) { removeRow(fx, 500); addPast(fx, 2000); } });
    let changed = null, got = null;
    try { got = await read(4); } catch (err) { changed = err; } finally { watch.restore(); }
    ok(!got && rowsModule.isRowsChangedDuringReadError(changed) && changed?.status === "budget", `4번 몫 4·지우고 더함: ‘읽는 사이 바뀌었다’ 로 끝난다 (${changed?.code || (got ? `rows ${got.length}` : "no error")} ${changed?.status || ""})`);
    eq(watch.seen.firstPages, 1, "4번 몫 4·지우고 더함: 다시 읽을 몫이 없으면 쪽을 다시 읽지 않는다");
    const calm = await read(4);
    eq(calm.length, 1001, "4번 몫 4·그대로: 모두 읽는다");
    // 몫 3: 앞 표식의 건수(1,001 = 두 쪽)로 미리 세어 쪽을 읽기 전에 ‘너무 크다’(한도 오류 꼴 — 백업 화면이 범위를 좁혀 달라고 알린다)로 끝난다.
    // 처음 고친 판은 두 쪽을 다 읽은 뒤 뒤 표식에서 몫이 떨어져 그 오류(500)였다.
    const watchShort = watchBulk(fx);
    let short = null, shortRows = null;
    try { shortRows = await read(3); } catch (err) { short = err; } finally { watchShort.restore(); }
    ok(!shortRows && rowsModule.isRowLimitExceededError(short) && short?.budget === true && short?.rows === 1001, `4번 몫 3·그대로: 쪽을 읽기 전에 ‘너무 크다’ (${short?.code || (shortRows ? `rows ${shortRows.length}` : "no error")} · budget ${short?.budget})`);
    ok(watchShort.seen.pages === 0 && watchShort.seen.marks === 1, `4번 몫 3·그대로: 앞 표식 하나만 읽는다 (쪽 ${watchShort.seen.pages} · 표식 ${watchShort.seen.marks})`);
  });
});

await section("4번 호출 몫 경계", async () => {
  // 요청 하나의 DB 호출 몫(50번) = 그 밖의 호출 + 앞 표식 + 쪽 + 뒤 표식. 부르는 곳마다 그 밖의 호출을 세 쪽짜리에서 세어 경계(끝까지 읽는 가장 큰 크기)를
  // 구하고, 경계에서는 파일이, 한 건 더 크면 쪽을 읽기 전에 ‘너무 커서 만들지 않았다’ 안내가 나오는지 본다(처음 고친 판은 읽다가 몫이 떨어져 500·503).
  // 첫 요청은 한 번만 읽고 기억해 두는 조회(분류 표 없는 운영 모드의 표 확인 등)가 더 있을 수 있어, 같은 요청을 한 번 보낸 뒤 두 번째에서 센다.
  const measure = async (fx, path, cookie, source) => {
    let other = 0;
    for (let round = 0; round < 2; round += 1) {
      const synthetic = syntheticBulk(2001, { source });
      try { await get(fx, path, { cookie }); } finally { synthetic.restore(); }
      other = synthetic.seen.calls - synthetic.seen.pages - synthetic.seen.marks;
    }
    return (50 - other - 2) * 1000;
  };
  const sized = async (fx, total, path, cookie, source) => {
    const synthetic = syntheticBulk(total, { source });
    let res;
    try { res = await get(fx, path, { cookie }); } finally { synthetic.restore(); }
    return { res, ...synthetic.seen };
  };
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 0);
    // 내 백업 CSV 한 달: 경계에서 파일, 한 건 더 크면 백업 화면이 ‘한 파일로 내려받을 수 없다’ 를 알린다.
    const path = `/my/backup.csv?household_id=${BULK}&month=2026-08`;
    const boundary = await measure(fx, path, fx.cookie, "web");
    const at = await sized(fx, boundary, path, fx.cookie, "web");
    ok(at.res.status === 200 && memosIn(at.res.text).length === boundary && at.calls <= 50, `4번 경계·내 백업 한 달 ${boundary}건: 파일이 내려간다 (${at.res.status}, ${memosIn(at.res.text).length}줄, 호출 ${at.calls})`);
    const over = await sized(fx, boundary + 1, path, fx.cookie, "web");
    ok(over.res.status === 303 && over.res.location === `/my/backup?household_id=${BULK}&month=2026-08&err=backup_too_large_month` && over.pages === 0 && over.calls <= 50, `4번 경계·내 백업 한 달 ${boundary + 1}건: 쪽을 읽기 전에 ‘너무 크다’ 안내 (${over.res.status} ${over.res.location}, 쪽 ${over.pages}, 호출 ${over.calls})`);
    // Codex 재검토 P2: 이미 한 달을 고른 사람에게 ‘월별 CSV로 나눠’ 라고 하지 않는다 — 고른 범위(그 달)와 더 나눌 수 없다는 것을 알린다.
    const overScreen = await get(fx, over.res.location);
    ok(overScreen.status === 200 && overScreen.text.includes(MONTH_TOO_LARGE_TEXT) && !overScreen.text.includes("월별 CSV로 나눠"), `재검토 5번·내 백업 한 달: 그 달을 더 나눌 수 없다고 알리고 ‘월별 CSV로 나눠’ 라고 하지 않는다 (${overScreen.status})`);
    // 내 백업 전체 기간: 한도(4만 건)를 넘으면 쪽을 읽기 전에 같은 안내다(예전에는 4만 건을 읽은 뒤 알았다).
    const limit = await sized(fx, 40001, `/my/backup.csv?${ALL_RANGE}`, fx.cookie, "web");
    ok(limit.res.status === 303 && limit.res.location.endsWith("err=backup_too_large_all") && limit.pages === 0, `4번 경계·내 백업 전체 기간 40,001건: 쪽을 읽기 전에 한도 안내 (${limit.res.status} ${limit.res.location}, 쪽 ${limit.pages})`);
    const limitScreen = await get(fx, limit.res.location);
    ok(limitScreen.status === 200 && limitScreen.text.includes(ALL_TOO_LARGE_TEXT), `재검토 5번·내 백업 전체 기간: 넘은 한도(4만 건)를 적고 월별 CSV 를 권한다 (${limitScreen.status})`);
  });
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 0);
    const cookie = await adminCookie(fx);
    // Codex 재검토 P2: 요청한 범위와 넘은 한도를 적고, 그 화면에서 아직 고르지 않은 것만 골라 좁히라고 한다(가져오기 이력은 날짜를 읽지 않는다).
    const TOO_LARGE_CSV = "고른 가계부의 2026-08 거래가 한 번에 읽을 수 있는 양을 넘어 CSV 파일을 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 날짜를 골라 범위를 좁혀 다시 받아 주세요.";
    const TOO_LARGE_HISTORY = "고른 가계부의 2026-08 가져오기 기록이 한 번에 읽을 수 있는 양을 넘어 CSV 파일을 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 이 화면에서는 가계부 하나의 한 달보다 작게 나눠 받을 수 없습니다.";
    // 관리자 CSV 한 달: 경계에서 파일, 한 건 더 크면 413 안내(예전 500).
    const csvPath = `/admin/csv?month=2026-08&household_id=${BULK}`;
    const boundary = await measure(fx, csvPath, cookie, "web");
    const at = await sized(fx, boundary, csvPath, cookie, "web");
    ok(at.res.status === 200 && at.res.text.split("\n").length - 1 === boundary && at.calls <= 50, `4번 경계·관리자 CSV ${boundary}건: 파일이 내려간다 (${at.res.status}, 호출 ${at.calls})`);
    const over = await sized(fx, boundary + 1, csvPath, cookie, "web");
    ok(over.res.status === 413 && over.res.text.includes(TOO_LARGE_CSV) && over.pages === 0 && over.calls <= 50, `4번 경계·관리자 CSV ${boundary + 1}건: 쪽을 읽기 전에 413 안내 (${over.res.status}, 쪽 ${over.pages}, 호출 ${over.calls})`);
    // 가져오기 이력 CSV: 같은 경계·같은 안내.
    const historyPath = `/backup/import-history.csv?month=2026-08&household_id=${BULK}`;
    const historyBoundary = await measure(fx, historyPath, cookie, "my_import");
    const history = await sized(fx, historyBoundary + 1, historyPath, cookie, "my_import");
    ok(history.res.status === 413 && history.res.text.includes(TOO_LARGE_HISTORY) && !history.res.text.includes("날짜") && history.pages === 0, `4번 경계·가져오기 이력 CSV ${historyBoundary + 1}건: 쪽을 읽기 전에 413 안내(날짜를 권하지 않는다) (${history.res.status}, 쪽 ${history.pages})`);
    // 관리자 JSON 한 가계부 한 달: 몫이 모자라는 크기는 413 안내(예전 503). 전체 기간 한도(1만 5천 건)는 쪽을 읽기 전에 예전 안내.
    const jsonPath = `/admin/export/json?month=2026-08&household_id=${BULK}`;
    const jsonBoundary = await measure(fx, jsonPath, cookie, "web");
    const json = await sized(fx, jsonBoundary + 1, jsonPath, cookie, "web");
    ok(json.res.status === 413 && parse(json.res.text)?.error === "backup_too_large" && parse(json.res.text)?.message === "이 가계부의 2026-08 백업은 거래가 많아 요청 한 번에 읽을 수 있는 양을 넘어 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 백업센터에서는 한 달보다 작게 나눠 받을 수 없습니다." && json.pages === 0, `4번 경계·관리자 JSON 한 달 ${jsonBoundary + 1}건: 쪽을 읽기 전에 413 안내 (${json.res.status} ${parse(json.res.text)?.message || ""}, 쪽 ${json.pages})`);
    const all = await sized(fx, 15001, `${jsonPath}&range=all`, cookie, "web");
    ok(all.res.status === 413 && parse(all.res.text)?.message === "이 가계부의 전체 기간 백업은 거래가 15,000건을 넘어 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 연도별 백업을 이용해 주세요." && all.pages === 0, `4번 경계·관리자 JSON 전체 기간 15,001건: 쪽을 읽기 전에 한도 안내 (${all.res.status}, 쪽 ${all.pages})`);
  });
  // 관리자 JSON 모든 가계부(5개) 한 달: 거래를 부속 자료 다음에 읽어 남은 몫과 견준다 — 경계에서 파일, 한 건 더 크면 가계부마다 받으라는 413 안내(예전 503).
  const five = (total) => fixture(async (fx) => {
    resetIsolateState();
    const cookie = await adminCookie(fx);
    for (let i = 0; i < 3; i += 1) fx.db.households.push({ id: `extra-${i}`, name: `추가 가계부 ${i}`, invite_code: `X15${i}`, created_at: `2026-08-0${i + 1}T00:00:00.000Z` });
    await get(fx, "/admin/export/json?month=2026-07", { cookie }); // 첫 요청에만 있는 조회를 빼고 세려고 한 번 먼저 보낸다
    const existing = fx.db.transactions.filter((row) => String(row.transaction_date).startsWith("2026-07")).length;
    for (let n = 1; n <= total - existing; n += 1) fx.db.transactions.push({ ...bulkRow(n, "2026-07-15"), household_id: "extra-0" });
    const seen = { calls: 0, pages: 0, marks: 0 };
    const restore = intercept(async ({ url, method }) => {
      if (url.hostname !== "mock.supabase.co") return null;
      seen.calls += 1;
      if (method === "GET" && url.pathname.endsWith("/transactions") && String(url.searchParams.getAll("transaction_date")).includes("2026-07-01")) { if (url.searchParams.get("order") === MARK_ORDER) seen.marks += 1; else seen.pages += 1; }
      return null;
    });
    let res;
    try { res = await get(fx, "/admin/export/json?month=2026-07", { cookie }); } finally { restore(); }
    return { res, body: parse(res.text), households: fx.db.households.length, ...seen };
  });
  const small = await five(2001);
  const fiveBoundary = (50 - (small.calls - small.pages - small.marks) - 2) * 1000;
  eq(small.households, 5, "4번 경계·모든 가계부: 가계부 5개(장면 확인)");
  const fiveAt = await five(fiveBoundary);
  ok(fiveAt.res.status === 200 && fiveAt.body?.counts?.transactions === fiveBoundary && fiveAt.calls <= 50, `4번 경계·모든 가계부 한 달 ${fiveBoundary}건: 파일이 내려간다 (${fiveAt.res.status} ${fiveAt.body?.error || ""}, 거래 ${fiveAt.body?.counts?.transactions}, 호출 ${fiveAt.calls})`);
  const fiveOver = await five(fiveBoundary + 1);
  ok(fiveOver.res.status === 413 && fiveOver.body?.error === "backup_too_large" && fiveOver.body?.message === "모든 가계부의 2026-07 백업은 거래가 많아 요청 한 번에 읽을 수 있는 양을 넘어 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 백업센터에서 가계부를 하나씩 골라 ‘현재 가계부 2026-07만 백업’으로 받아 주세요." && fiveOver.pages === 0 && fiveOver.calls <= 50, `4번 경계·모든 가계부 한 달 ${fiveBoundary + 1}건: 쪽을 읽기 전에 413 안내 (${fiveOver.res.status} ${fiveOver.body?.message || ""}, 쪽 ${fiveOver.pages}, 호출 ${fiveOver.calls})`);
});

await section("4번 거르는 조건과 다시 읽기", async () => {
  // 관리자 CSV 의 분류·결제수단 하나, 가져오기 이력의 출처는 쪽·표식 조건에 들어간다 — 걸러지는 기록(식비·국민카드·직접 쓴 기록)이 읽을 때마다 바뀌어도
  // 409 가 아니다(처음 고친 판은 그 달 기록 전부를 읽어 세 번 다시 읽고 409).
  for (const [label, extra, query, wanted] of [
    ["분류", { category: "교통" }, "category=%EA%B5%90%ED%86%B5", "category=eq.교통"],
    ["결제수단", { payment_method: "현금" }, "payment_method=%ED%98%84%EA%B8%88", "payment_method=eq.현금"],
    ["가져오기 이력", { source: "my_import" }, "", ""],
  ]) {
    await fixture(async (fx) => {
      resetIsolateState();
      const cookie = await adminCookie(fx);
      seedBulk(fx);
      for (const n of [3001, 3002, 3003]) fx.db.transactions.push({ ...bulkRow(n), ...extra });
      let k = 0;
      const pageUrls = [];
      const restore = intercept(async ({ url, method }) => {
        if (url.hostname !== "mock.supabase.co" || method !== "GET" || !url.pathname.endsWith("/transactions") || !url.search.includes(encodeURIComponent(`eq.${BULK}`))) return null;
        if (url.searchParams.get("order") !== MARK_ORDER) pageUrls.push(url);
        k += 1;
        touchRow(fx, 700, 70000 + k); // 걸러지는 기록을 다른 구성원이 계속 고친다
        return null;
      });
      const path = label === "가져오기 이력" ? `/backup/import-history.csv?month=2026-08&household_id=${BULK}` : `/admin/csv?month=2026-08&household_id=${BULK}&${query}`;
      let res;
      try { res = await get(fx, path, { cookie }); } finally { restore(); }
      const lines = res.text.trim().split("\n").slice(1);
      ok(res.status === 200 && lines.length === 3 && lines.every((line) => /기록-0300[123]/.test(line)), `4번 거름·${label}: 걸러지는 기록이 바뀌어도 맞는 세 건이 내려간다 (${res.status}, ${lines.length}줄)`);
      eq(pageUrls.length, 1, `4번 거름·${label}: 맞는 기록만 한 쪽 읽는다`);
      if (wanted) ok(pageUrls.length > 0 && decodeURIComponent(pageUrls[0].search).includes(wanted), `4번 거름·${label}: 조건이 저장소 조회에 실린다 (${pageUrls[0] ? decodeURIComponent(pageUrls[0].search) : ""})`);
    });
  }
  // 빈칸이 든 분류는 옮기지 않는다(쪽 주소에서 빈칸이 ‘+’ 로 적힌다) — 예전처럼 읽은 뒤 거르고, 결과는 같다.
  await fixture(async (fx) => {
    resetIsolateState();
    const cookie = await adminCookie(fx);
    seedBulk(fx);
    for (const n of [3001, 3002]) fx.db.transactions.push({ ...bulkRow(n), category: "외식 비용" });
    const pageUrls = [];
    const restore = intercept(async ({ url, method }) => {
      if (url.hostname === "mock.supabase.co" && method === "GET" && url.pathname.endsWith("/transactions") && url.searchParams.get("order") !== MARK_ORDER && url.search.includes(encodeURIComponent(`eq.${BULK}`))) pageUrls.push(url);
      return null;
    });
    let res;
    try { res = await get(fx, `/admin/csv?month=2026-08&household_id=${BULK}&category=${encodeURIComponent("외식 비용")}`, { cookie }); } finally { restore(); }
    const lines = res.text.trim().split("\n").slice(1);
    ok(res.status === 200 && lines.length === 2 && pageUrls.length === 2 && pageUrls.every((url) => !url.searchParams.has("category")), `4번 거름·빈칸 든 분류: 읽은 뒤 걸러 두 건 (${res.status}, ${lines.length}줄, 쪽 ${pageUrls.length})`);
  });
});

// ══ Codex 재검토(마지막) — 4번 백업 읽기 ═══════════════════════════════════════════════════════════════
// 재검토 2번(알려진 틈 — 고치지 않고 적어 두기만 한다): 1,001건 첫 쪽을 읽은 뒤 기록-00500 을 지우고, 마지막으로 바뀐 20줄 바로 밖의 updated_at(앞 표식을 읽기 전에
// 시작해 뒤에 커밋된 쓰기)으로 기록 하나를 더하면 앞뒤 표식(건수·20줄)이 같아, 지운 기록이 담기고 내내 있던 기록-00001 이 빠진 1,001줄 파일이 200 이다
// (2026-12-03 재현 — review-artifacts 의 apply3/repro-after.txt r2). 표식으로는 막을 수 없고 한 스냅숏에서 읽는 DB 함수나 커밋 차례가 보장되는 변경 번호가
// 있어야 한다(DB 변경 — 추적표 ‘남음’). 앱·DB 코드는 updated_at 을 직접 적지 않아 이 장면은 긴 쓰기가 끝나기 전에 같은 조건에서 20줄 넘는 다른 쓰기가 먼저
// 커밋될 때만 생긴다(households-members-rows.js 의 ‘남는 틈’). 통과를 기대하는 단언으로 두지 않는다.

// 바뀌는 건수·머리를 주는 큰 가계부 응답(쪽·표식). totalOf() 는 그때의 전체 건수, markHeaders·pageHeaders 로 머리를 바꾸고, onPage(n) 은 n 번째 쪽 요청 직전에 불린다.
function syntheticShift(totalOf, { source = "web", markHeaders = null, pageHeaders = null, onPage = null } = {}) {
  const seen = { calls: 0, marks: 0, pages: 0 };
  const restore = intercept(async ({ url, method }) => {
    if (url.hostname !== "mock.supabase.co") return null;
    seen.calls += 1;
    if (method !== "GET" || !url.pathname.endsWith("/transactions") || !url.search.includes(encodeURIComponent(`eq.${BULK}`))) return null;
    const mark = url.searchParams.get("order") === MARK_ORDER;
    if (mark) seen.marks += 1; else { seen.pages += 1; if (onPage) onPage(seen.pages); }
    const TOTAL = totalOf();
    const limit = Number(url.searchParams.get("limit") || 1000);
    const offset = Number(url.searchParams.get("offset") || 0);
    const count = Math.max(0, Math.min(limit, TOTAL - offset));
    const rows = Array.from({ length: count }, (_, i) => ({ ...bulkRow(TOTAL - offset - i), source }));
    const exact = { "content-range": count ? `${offset}-${offset + count - 1}/${TOTAL}` : `*/${TOTAL}`, "range-unit": "items", "preference-applied": "count=exact" };
    const headers = mark ? (markHeaders ? markHeaders(exact) : exact) : (pageHeaders ? pageHeaders(exact) : exact);
    return Response.json(mark ? rows.map((row) => ({ id: row.id, updated_at: row.updated_at })) : rows, { headers });
  });
  return { seen, restore };
}
// 부르는 곳의 그 밖의 호출을 세어 경계(앞 표식 + 쪽 + 뒤 표식이 요청 하나의 몫 50번에 드는 가장 큰 크기)를 구한다(같은 요청을 한 번 먼저 보낸 뒤 센다).
async function boundaryFor(fx, path, cookie, source = "web") {
  let other = 0;
  for (let round = 0; round < 2; round += 1) {
    const synthetic = syntheticShift(() => 2001, { source });
    try { await get(fx, path, { cookie }); } finally { synthetic.restore(); }
    other = synthetic.seen.calls - synthetic.seen.pages - synthetic.seen.marks;
  }
  return (50 - other - 2) * 1000;
}
// 앞 표식은 from 건, 첫 쪽 요청 직전에 to 건이 된다(다른 구성원이 더하거나 지움).
async function shiftedRead(fx, path, cookie, from, to, source = "web") {
  let total = from;
  const synthetic = syntheticShift(() => total, { source, onPage: (n) => { if (n === 1) total = to; } });
  let res;
  try { res = await get(fx, path, { cookie }); } finally { synthetic.restore(); }
  return { res, ...synthetic.seen };
}
const isBulkGet = (url, method) => url.hostname === "mock.supabase.co" && method === "GET" && url.pathname.endsWith("/transactions") && url.search.includes(encodeURIComponent(`eq.${BULK}`));

await section("재검토 1번 한 쪽으로 끝난 읽기", async () => {
  // Codex 재검토 P1: 앞 표식(500건) 뒤에 한 건이 더해지고 첫 응답이 건수 없이 최신 500줄만 오면, 받은 줄 수가 앞 표식의 건수와 같아 내내 있던 기록-00001 이
  // 빠진 500줄 파일이 200 이었다. 이제 한 쪽 응답은 그 응답의 정확한 건수가 받은 줄 수와 같을 때만 바로 돌려주고, 건수가 빠졌으면 뒤 표식으로 확인한다.
  const shortFirst = async (fx, change) => {
    let first = 0;
    const watch = watchBulk(fx);
    const stop = intercept(async ({ url, method, forward }) => {
      if (!isBulkGet(url, method) || url.searchParams.get("order") === MARK_ORDER || first) return null;
      first += 1;
      if (change) change(fx);
      const data = await (await forward()).json();
      return Response.json(data.slice(0, 500)); // 건수 머리 없이 앞 500줄
    });
    let csv;
    try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08`); } finally { stop(); watch.restore(); }
    return { csv, memos: memosIn(csv.text), seen: watch.seen };
  };
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 500);
    const { csv, memos, seen } = await shortFirst(fx, (f) => f.db.transactions.push(bulkRow(2000, "2026-08-20", dbNow())));
    eq(bulkRows(fx).length, 501, "재검토 1번 더함: 저장소는 501건(장면 확인)");
    ok(csv.status === 200 && memos.length === 501 && sameList(memos, bulkMemos(fx)) && memos.includes("기록-00001") && memos.includes("기록-02000"), `재검토 1번 앞 표식 500 → 501·건수 없는 500줄 첫 응답: 지금 저장소와 같은 501건 (${csv.status} ${csv.location}, ${memos.length}줄, 기록-00001 ${memos.includes("기록-00001")})`);
    eq(seen.firstPages, 2, "재검토 1번 더함: 뒤 표식이 바뀜을 보고 처음부터 한 번 다시 읽었다");
  });
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 500);
    const { csv, memos, seen } = await shortFirst(fx, null);
    ok(csv.status === 200 && memos.length === 500 && sameList(memos, bulkMemos(fx)), `재검토 1번 그대로·건수 없는 첫 응답: 뒤 표식으로 확인하고 500건 (${csv.status}, ${memos.length}줄)`);
    ok(seen.firstPages === 1 && seen.marks === 2, `재검토 1번 그대로: 다시 읽지 않고 앞뒤 표식으로 확인한다 (쪽 ${seen.firstPages} · 표식 ${seen.marks})`);
  });
  // 첫 응답의 정확한 건수가 앞 표식과 달라도 그 한 응답이 전부(501줄 = 건수)면 그 한 시점의 전부다 — 다시 읽지 않는다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 500);
    let first = 0;
    const watch = watchBulk(fx);
    const stop = intercept(async ({ url, method }) => {
      if (!isBulkGet(url, method) || url.searchParams.get("order") === MARK_ORDER || first) return null;
      first += 1;
      fx.db.transactions.push(bulkRow(2000, "2026-08-20", dbNow()));
      return null;
    });
    let csv;
    try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08`); } finally { stop(); watch.restore(); }
    const memos = memosIn(csv.text);
    ok(csv.status === 200 && memos.length === 501 && sameList(memos, bulkMemos(fx)), `재검토 1번 정확한 건수 501(앞 표식 500)·501줄 전부: 그대로 담는다 (${csv.status}, ${memos.length}줄)`);
    ok(watch.seen.firstPages === 1 && watch.seen.marks === 1, `재검토 1번 정확한 건수가 다른 한 쪽 전부: 다시 읽지 않는다 (쪽 ${watch.seen.firstPages} · 표식 ${watch.seen.marks})`);
  });
});

await section("재검토 3번 표식의 추정 건수", async () => {
  // 표식 응답의 Preference-Applied 가 count=exact 가 아니면(planned·estimated) 그 건수를 쓰지 않는다 — 예전에는 count=planned 의 60,100 을 믿고 실제로는
  // 1,001건인 한 달 백업을 ‘너무 크다’ 로 끝냈다. 건수 없는 표식으로는 쪽을 읽지 않고 표식만 다시 읽는다. 쪽과 같이 Range-Unit 이 items 가 아니거나 상태가
  // 200·206 이 아닌 표식도 그 건수(여기서는 맞는 1,001)를 쓰지 않는다.
  const estimatedMarks = (times, { applied = "count=exact", unit = "items", status = 200, total = 60100 } = {}) => {
    let n = 0;
    return intercept(async ({ url, method, forward }) => {
      if (!isBulkGet(url, method) || url.searchParams.get("order") !== MARK_ORDER || ++n > times) return null;
      const data = await (await forward()).json();
      return Response.json(data, { status, headers: { "content-range": `0-${data.length - 1}/${total}`, "range-unit": unit, "preference-applied": applied } });
    });
  };
  for (const [label, shape] of [["count=planned", { applied: "count=planned" }], ["count=estimated", { applied: "count=estimated" }], ["Range-Unit bytes", { unit: "bytes", total: 1001 }], ["상태 203", { status: 203, total: 1001 }]]) {
    await fixture(async (fx) => {
      resetIsolateState();
      seedBulk(fx);
      const watch = watchBulk(fx);
      const stop = estimatedMarks(Infinity, shape);
      let csv;
      try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08`); } finally { stop(); watch.restore(); }
      ok(csv.status === 303 && csv.location.endsWith("err=backup_rows_changed") && watch.seen.pages === 0 && watch.seen.marks === 3, `재검토 3번 늘 ${label}(실제 1,001건): 그 건수를 쓰지 않고 확인하지 못했다고 알리며 쪽을 읽지 않는다 (${csv.status} ${csv.location}, 쪽 ${watch.seen.pages}, 표식 ${watch.seen.marks})`);
    });
  }
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx);
    const watch = watchBulk(fx);
    const stop = estimatedMarks(1, { applied: "count=planned" });
    let csv;
    try { csv = await get(fx, `/my/backup.csv?household_id=${BULK}&month=2026-08`); } finally { stop(); watch.restore(); }
    const memos = memosIn(csv.text);
    ok(csv.status === 200 && memos.length === 1001 && sameList(memos, bulkMemos(fx)), `재검토 3번 첫 표식만 추정 건수: 표식을 다시 읽어 1,001건 (${csv.status}, ${memos.length}줄)`);
    ok(watch.seen.pages === 2 && watch.seen.marks === 3, `재검토 3번 첫 표식만 추정 건수: 표식 3번(추정·정확·뒤) + 쪽 2번 (쪽 ${watch.seen.pages} · 표식 ${watch.seen.marks})`);
  });
});

await section("재검토 4번 첫 쪽의 건수로 몫을 다시 센다", async () => {
  // Codex 재검토 P2: 앞 표식이 경계(그 요청의 몫으로 끝까지 읽는 가장 큰 크기)일 때 첫 쪽 전에 한 건이 늘면, 예전에는 경계만큼 쪽을 다 읽은 뒤 뒤 표식에서
  // 몫이 떨어져 500 이었다. 이제 첫 쪽의 정확한 건수가 앞 표식과 다르면 그 쪽에서 멈추고 새 건수로 남은 몫을 다시 센다 — 처음부터 읽어도 이 요청의 몫을
  // 넘으면 ‘너무 크다’, 아니면 ‘읽는 사이 바뀌었다’(지금 몫으로는 다시 읽을 수 없을 때) 또는 다시 읽어 파일이다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 0);
    const path = `/my/backup.csv?household_id=${BULK}&month=2026-08`;
    const boundary = await boundaryFor(fx, path, fx.cookie);
    const grow = await shiftedRead(fx, path, fx.cookie, boundary, boundary + 1);
    ok(grow.res.status === 303 && grow.res.location.endsWith("err=backup_too_large_month") && grow.pages === 1 && grow.marks === 1 && grow.calls <= 50, `재검토 4번 내 백업 한 달 ${boundary} → ${boundary + 1}(첫 쪽 전에 한 건 더함): 첫 쪽의 건수로 몫을 다시 세어 표식을 다시 읽지 않고 ‘너무 크다’ (${grow.res.status} ${grow.res.location}, 쪽 ${grow.pages}, 표식 ${grow.marks}, 호출 ${grow.calls})`);
    const shrink = await shiftedRead(fx, path, fx.cookie, boundary, boundary - 1);
    ok(shrink.res.status === 303 && shrink.res.location.endsWith("err=backup_rows_changed") && shrink.pages === 1 && shrink.calls <= 50, `재검토 4번 내 백업 한 달 ${boundary} → ${boundary - 1}(한 건 지움): 다시 읽을 몫이 없어 ‘읽는 사이 바뀌었다’ (${shrink.res.status} ${shrink.res.location}, 쪽 ${shrink.pages}, 호출 ${shrink.calls})`);
    const room = await shiftedRead(fx, path, fx.cookie, boundary - 10000, boundary - 9999);
    ok(room.res.status === 200 && memosIn(room.res.text).length === boundary - 9999 && room.calls <= 50, `재검토 4번 내 백업 한 달 ${boundary - 10000} → ${boundary - 9999}: 몫이 남아 처음부터 다시 읽어 파일 (${room.res.status}, ${memosIn(room.res.text).length}줄, 호출 ${room.calls})`);
    // 앞 표식에 건수 머리만 빠진 크기(경계 + 2,001건): 쪽을 읽지 않고 표식만 다시 읽은 뒤 사용자 안내(예전에는 쪽을 읽다가 몫이 떨어져 500).
    const headless = syntheticShift(() => boundary + 2001, { markHeaders: () => ({}) });
    let res;
    try { res = await get(fx, path); } finally { headless.restore(); }
    ok(res.status === 303 && res.location.endsWith("err=backup_rows_changed") && headless.seen.pages === 0 && headless.seen.marks === 3 && headless.seen.calls <= 50, `재검토 4번 앞 표식 건수 없음·${boundary + 2001}건: 쪽을 읽지 않고 안내 (${res.status} ${res.location}, 쪽 ${headless.seen.pages}, 표식 ${headless.seen.marks})`);
    // 전체 기간(한도 4만 건): 첫 쪽의 건수가 한도를 넘으면 그 쪽에서 멈추고 한도 안내.
    const over = await shiftedRead(fx, `/my/backup.csv?${ALL_RANGE}`, fx.cookie, 40000, 40001);
    ok(over.res.status === 303 && over.res.location.endsWith("err=backup_too_large_all") && over.pages === 1, `재검토 4번 내 백업 전체 기간 40,000 → 40,001: 첫 쪽에서 멈추고 한도 안내 (${over.res.status} ${over.res.location}, 쪽 ${over.pages})`);
  });
  // 관리자 CSV·가져오기 이력 CSV·관리자 JSON 한 달도 같은 읽기다 — 경계에서 첫 쪽 전에 한 건이 늘어도 500 이 아니라 413 안내.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 0);
    const cookie = await adminCookie(fx);
    for (const [label, path, source] of [
      ["관리자 CSV", `/admin/csv?month=2026-08&household_id=${BULK}`, "web"],
      ["가져오기 이력 CSV", `/backup/import-history.csv?month=2026-08&household_id=${BULK}`, "my_import"],
      ["관리자 JSON 한 달", `/admin/export/json?month=2026-08&household_id=${BULK}`, "web"],
    ]) {
      const boundary = await boundaryFor(fx, path, cookie, source);
      const grow = await shiftedRead(fx, path, cookie, boundary, boundary + 1, source);
      ok(grow.res.status === 413 && grow.pages === 1 && grow.calls <= 50, `재검토 4번 ${label} ${boundary} → ${boundary + 1}: 첫 쪽에서 멈추고 413 안내 (${grow.res.status}, 쪽 ${grow.pages}, 호출 ${grow.calls})`);
    }
  });
  // 조회 함수를 작은 몫으로 바로 불러 본다: 몫 4(두 쪽짜리를 읽기 시작할 수 있는 가장 작은 몫)에서 첫 쪽의 건수가 1,001 → 1,002 면 그 쪽에서 멈추고, 처음부터
  // 읽어도 몫 4 로는 모자라지 않으니(2쪽 + 표식 2) ‘읽는 사이 바뀌었다’ 다. 건수를 모르는 채 몫이 떨어진 읽기는 ‘너무 크다’(rows 없음)다.
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 0);
    const read = (limit) => rowsModule.fetchAdminRowsRange({ ...fx.env, __AB_DB_BUDGET: { used: 0, limit } }, { householdId: BULK, start: "2000-01-01", end: "2100-01-01", type: "all", limit: 40000, stable: true });
    let total = 1001;
    const synthetic = syntheticShift(() => total, { onPage: (n) => { if (n === 1) total = 1002; } });
    let err = null, rows = null;
    try { rows = await read(4); } catch (error) { err = error; } finally { synthetic.restore(); }
    ok(!rows && rowsModule.isRowsChangedDuringReadError(err) && err?.status === "budget" && synthetic.seen.pages === 1, `재검토 4번 몫 4·1,001 → 1,002: 첫 쪽에서 멈추고 ‘읽는 사이 바뀌었다’ (${err?.code || (rows ? `rows ${rows.length}` : "no error")} ${err?.status || ""}, 쪽 ${synthetic.seen.pages})`);
    const headless = syntheticShift(() => 1001, { markHeaders: () => ({}) });
    let none = null, noneRows = null;
    try { noneRows = await read(2); } catch (error) { none = error; } finally { headless.restore(); }
    ok(!noneRows && rowsModule.isRowLimitExceededError(none) && none?.budget === true && none?.rows === null && headless.seen.pages === 0, `재검토 4번 몫 2·표식 건수 없음: 표식만 읽다 몫이 떨어지면 일반 오류가 아니라 ‘너무 크다’ (${none?.code || (noneRows ? `rows ${noneRows.length}` : "no error")} · rows ${none?.rows})`);
  });
});

await section("재검토 5번 고른 범위와 넘은 한도", async () => {
  // Codex 재검토 P2: 안내가 요청한 범위·파일 종류·실제로 넘은 한도를 전하고, 그 화면에서 더 나눌 수 없으면 그렇게 말한다.
  const sizedOver = async (fx, total, path, cookie, source = "web") => {
    const synthetic = syntheticShift(() => total, { source });
    let res;
    try { res = await get(fx, path, { cookie }); } finally { synthetic.restore(); }
    return { res, ...synthetic.seen };
  };
  await fixture(async (fx) => {
    resetIsolateState();
    seedBulk(fx, 0);
    const cookie = await adminCookie(fx);
    // 관리자 CSV 에 가계부와 날짜를 모두 골랐으면 더 나눌 것이 없다(날짜는 꼴이 맞을 때만 적는다).
    const day = await sizedOver(fx, 60000, `/admin/csv?month=2026-08&household_id=${BULK}&date=2026-08-15`, cookie);
    ok(day.res.status === 413 && day.res.text.includes("고른 가계부의 2026-08-15 거래가 한 번에 읽을 수 있는 양을 넘어 CSV 파일을 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 이 화면에서는 가계부 하나의 하루보다 작게 나눠 받을 수 없습니다.") && day.pages === 0, `재검토 5번 관리자 CSV 가계부·날짜를 고름: 더 나눌 수 없다고 알린다 (${day.res.status})`);
    // 가져오기 이력 CSV 는 날짜를 읽지 않는다 — date 를 주어도 같은 안내이고 날짜를 권하지 않는다.
    const history = await sizedOver(fx, 60000, `/backup/import-history.csv?month=2026-08&household_id=${BULK}&date=2026-08-15`, cookie, "my_import");
    ok(history.res.status === 413 && history.res.text.includes("고른 가계부의 2026-08 가져오기 기록이 한 번에 읽을 수 있는 양을 넘어 CSV 파일을 만들지 않았습니다.") && !history.res.text.includes("날짜") && history.pages === 0, `재검토 5번 가져오기 이력 CSV(date 줌): 날짜를 권하지 않는다 (${history.res.status})`);
    // 관리자 JSON 한 달은 월 한도(100,000건)를 적는다 — 예전에는 전체 기간 한도(15,000건)와 ‘연도별 백업’ 을 말했다.
    const month = await sizedOver(fx, 100001, `/admin/export/json?month=2026-08&household_id=${BULK}`, cookie);
    eq(parse(month.res.text)?.message, "이 가계부의 2026-08 백업은 거래가 100,000건을 넘어 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 백업센터에서는 한 달보다 작게 나눠 받을 수 없습니다.", `재검토 5번 관리자 JSON 한 달 100,001건(${month.res.status}, 쪽 ${month.pages}): 월 한도와 더 나눌 수 없음`);
    // 연도별 백업은 그해 한도(15,000건)와 달별 백업으로 받는 길.
    const year = await sizedOver(fx, 15001, `/admin/export/json?month=2026-08&household_id=${BULK}&range=all&year=2026`, cookie);
    eq(parse(year.res.text)?.message, "이 가계부의 2026년 백업은 거래가 15,000건을 넘어 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. 백업센터에서 2026년의 달을 하나씩 골라 달별 백업으로 받아 주세요.", `재검토 5번 관리자 JSON 2026년 15,001건(${year.res.status}, 쪽 ${year.pages}): 그해 한도와 달별 백업`);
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
async function importPreview(fx, cookie, csvText, { hid = "house-home", month = "2026-07", previousToken = "" } = {}) {
  globalThis.__AB_TRAFFIC_BUCKETS?.clear?.();
  const res = await post(fx, "/my/import", { import_action: "preview", household_id: hid, month, csv_text: csvText, skip_duplicates: "1", ...(previousToken ? { previous_import_token: previousToken } : {}) }, { cookie });
  const token = res.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "";
  const payload = token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) : {};
  const ready = payload.ready || [];
  const checked = [...res.text.matchAll(/<input class="importPick" type="checkbox" name="selected_rows" value="(\d+)"[^>]*>/g)].filter((match) => / checked/.test(match[0])).map((match) => match[1]);
  const byMemo = (memo) => ready.find((entry) => entry?.row?.memo === memo);
  return { status: res.status, text: res.text, token, ready, checked, byMemo, jti: payload.jti || "", reasonCounts: payload.reason_counts || {}, outcomes: payload.outcomes || [] };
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
const SELF_NOTE = (word) => `지출자가 ‘${word}’이라 누구의 기록인지 알 수 없어 가져오는 분 이름으로 저장합니다. 가져오는 분의 이름(업데이트 전 이름 포함)과 같지만, 백업 파일의 이 말은 내보낼 때 참여자가 아니던 분(나간 분·지출자 없음)을 뜻하기도 해 파일만으로는 가져오는 분의 기록인지 알 수 없습니다. 확인 후 저장하세요.`;
const SELF_AND_NOTE = (word, names) => `지출자가 ‘${word}’이라 누구의 기록인지 알 수 없어 가져오는 분 이름으로 저장합니다. 가져오는 분과 ${names} 님의 이름(업데이트 전 이름 포함)과 같지만, 백업 파일의 이 말은 내보낼 때 참여자가 아니던 분(나간 분·지출자 없음)을 뜻하기도 해 ${names} 님 앞으로 정하지 않았습니다. 확인 후 저장하세요.`;
const DUPLICATE_NOTE = (label) => `날짜·구분·금액·내용이 같은 기록(${label})이 이미 있어 중복일 수 있습니다. 지출자를 알 수 없는 행이라 중복으로 빼지 않았습니다. 같은 기록이면 선택하지 말고, 다른 기록일 때만 선택해 저장하세요.`;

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
    const P = { A: "00153000-0000-4000-8000-0000000000a1", B: "00153000-0000-4000-8000-0000000000a2", C: "00153000-0000-4000-8000-0000000000a3", D: "00153000-0000-4000-8000-0000000000a4", E: "00153000-0000-4000-8000-0000000000a5", F: "00153000-0000-4000-8000-0000000000a6" };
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
    // Codex 처음 검토 P3: 닉네임이 ‘이전 구성원’ 인 두 분(E·F)이 들어오면 지금 이름표는 ‘이전 구성원 1’(E)·‘이전 구성원 2’(F), 예전 이름표는 디디가
    // ‘이전 구성원 1’ 이다. E 가 ‘이전 구성원 1’ 행을 가져오면 가져오는 분 자신(지금 이름)과 디디(예전 이름)가 함께 이름이 같다 — 둘 다 적는다.
    for (const [name, n] of [["E", 5], ["F", 6]]) {
      fx.db.users.push({ id: P[name], kakao_user_key: `kakao_login:legacy153-${name}`, nickname: "이전 구성원", created_at: at(n) });
      fx.db.household_members.push({ household_id: HID, user_id: P[name], role: "member", created_at: at(n) });
    }
    const byE = await importPreview(fx, await fx.cookieFor(P.E), [CSV_HEADER, "2026-07-23,지출,5200,식비,번호 붙은 자리 말 행,현금,이전 구성원 1,kakao,"].join("\n"), { hid: HID });
    const selfRow = byE.byMemo("번호 붙은 자리 말 행");
    ok(selfRow && person(selfRow.row.user_id) === "E" && selfRow.needs_confirmation === true, `5번 가져오는 분과 다른 분이 같은 이름: 가져오는 분 이름으로, 확인 후 저장 (${selfRow ? person(selfRow.row.user_id) : "행 없음"})`);
    ok(JSON.stringify(selfRow?.warnings || []) === JSON.stringify([SELF_AND_NOTE("이전 구성원 1", "‘디디’")]), `5번 가져오는 분과 다른 분이 같은 이름: 둘 다 알린다 (${JSON.stringify(selfRow?.warnings || [])})`);
    eq(byE.checked.length, 0, "5번 가져오는 분과 다른 분이 같은 이름: 처음에 체크되어 있지 않다");
  });
});

await section("5번 가져오는 분 자신이 같은 이름", async () => {
  // Codex 처음 검토 P3: 닉네임이 ‘미지정’ 인 분이 자기 기록을 내보내 다시 가져오면, 예전에는 자신을 빼고 세어 ‘지금 참여자와 이어지지 않아’ 라고 했다.
  await fixture(async (fx) => {
    resetIsolateState();
    useUuids(fx);
    addNamesake(fx, "미지정");
    fx.db.transactions.push({ id: "tx-self-1", household_id: "house-home", user_id: U.same, transaction_date: "2026-07-20", type: "expense", amount: 8500, category: "식비", memo: "자기 점심", payment_method: "현금", source: "kakao", raw_text: "자기 점심 8500", created_at: "2026-07-20T03:00:00.000Z", updated_at: "2026-07-20T03:00:00.000Z" });
    const cookie = await fx.cookieFor(U.same);
    const exported = await exportCsv(fx, cookie);
    const line = lineOf(exported.text, "tx-self-1");
    fx.db.transactions = fx.db.transactions.filter((row) => row.id !== "tx-self-1");
    const preview = await importPreview(fx, cookie, `${CSV_HEADER}\n${line}`);
    const entry = preview.byMemo("자기 점심");
    ok(line.split(",")[6] === "미지정" && entry && who(entry.row.user_id) === "same" && entry.needs_confirmation === true, `5번 자신이 같은 이름: 가져오는 분 이름으로, 확인 후 저장 (${line} · ${entry ? who(entry.row.user_id) : "행 없음"})`);
    ok(JSON.stringify(entry?.warnings || []) === JSON.stringify([SELF_NOTE("미지정")]), `5번 자신이 같은 이름: 가져오는 분의 이름과 같다고 알린다 (${JSON.stringify(entry?.warnings || [])})`);
    eq(preview.checked.length, 0, "5번 자신이 같은 이름: 처음에 체크되어 있지 않다");
  });
});

await section("5번 자리 말 행과 다른 사람의 같은 거래", async () => {
  // Codex 처음 검토 P1: 닉네임이 ‘미지정’ 인 참여자(same)의 8,500원 지출을 내보내고 원본을 지운 뒤, 같은 날·구분·금액·내용·분류·결제수단인 WIFI 의 거래가
  // 남은 가계부에 그 파일을 ‘중복 건너뛰기’(기본)로 가져온다. 처음 고친 판은 그 행을 WIFI 의 거래와 중복으로 맞춰 저장 후보 0건(duplicate 1)이었다.
  const lunch = (id, userId) => ({ id, household_id: "house-home", user_id: userId, transaction_date: "2026-07-20", type: "expense", amount: 8500, category: "식비", memo: "같은 점심", payment_method: "현금", source: "kakao", raw_text: "점심 8500", created_at: "2026-07-20T03:00:00.000Z", updated_at: "2026-07-20T03:00:00.000Z" });
  await fixture(async (fx) => {
    resetIsolateState();
    useUuids(fx);
    addNamesake(fx, "미지정");
    fx.db.transactions.push(lunch("tx-unset-1", U.same), lunch("tx-wifi-1", U.wifi));
    const cookie = await fx.cookieFor(U.bin);
    const exported = await exportCsv(fx, cookie);
    const line = lineOf(exported.text, "tx-unset-1");
    ok(line.split(",")[6] === "미지정", `5번 자리 말·다른 사람의 같은 거래: 지출자 칸은 ‘미지정’ (${line})`);
    fx.db.transactions = fx.db.transactions.filter((row) => row.id !== "tx-unset-1");
    const csvText = `${CSV_HEADER}\n${line}`;
    const preview = await importPreview(fx, cookie, csvText);
    const entry = preview.byMemo("같은 점심");
    ok(entry && who(entry.row.user_id) === "bin" && entry.needs_confirmation === true && !preview.reasonCounts.duplicate, `5번 자리 말·다른 사람의 같은 거래: 중복으로 빼지 않고 저장 후보로 (${entry ? who(entry.row.user_id) : "행 없음"} · ${JSON.stringify(preview.reasonCounts)})`);
    ok(JSON.stringify(entry?.warnings || []) === JSON.stringify([NAMESAKE_NOTE("미지정", "‘미지정’"), DUPLICATE_NOTE("‘WIFI♥’ 님의 기록")]), `5번 자리 말·다른 사람의 같은 거래: 같은 이름과 같은 기록(누구의 것인지)을 알린다 (${JSON.stringify(entry?.warnings || [])})`);
    ok(preview.text.includes("지출자를 알 수 없는 행이라 중복으로 빼지 않았습니다."), "5번 자리 말·다른 사람의 같은 거래: 미리보기 화면에 그 안내가 보인다");
    eq(preview.checked.length, 0, "5번 자리 말·다른 사람의 같은 거래: 처음에 체크되어 있지 않다");
    await importCommit(fx, cookie, preview, preview.checked);
    ok(stored8500(fx).length === 1 && stored8500(fx)[0].id === "tx-wifi-1", `5번 자리 말·다른 사람의 같은 거래: 체크된 행만 저장하면 WIFI 의 거래만 남는다 (${stored8500(fx).length}건)`);
    // 사용자가 고르면 가져오는 분 앞으로 저장되고(저장 때도 WIFI 의 거래와 중복으로 빼지 않는다) WIFI 의 거래는 그대로다.
    await importCommit(fx, cookie, preview, [entry.row_number]);
    const saved = stored8500(fx);
    ok(saved.length === 2 && saved.some((row) => row.id === "tx-wifi-1" && who(row.user_id) === "wifi") && saved.some((row) => row.id !== "tx-wifi-1" && who(row.user_id) === "bin"), `5번 자리 말·다른 사람의 같은 거래: 고르면 가져오는 분 앞으로 저장된다 (${JSON.stringify(saved.map((row) => who(row.user_id)))})`);
    eq(fx.db.transactions.filter((row) => row.user_id === U.same).length, 0, "5번 자리 말·다른 사람의 같은 거래: 이름이 같은 분 앞으로 저장된 기록 0건");
    // 같은 미리보기로 다시 저장해도(고정 ID) 늘지 않는다.
    await importCommit(fx, cookie, preview, [entry.row_number]);
    eq(stored8500(fx).length, 2, "5번 자리 말·같은 미리보기로 다시 저장: 늘지 않는다(고정 ID)");
    // 앞 미리보기와 이어서 다시 분석하면(같은 출처 열쇠 — V22.9.126 FC-22) 앞서 저장한 행이라 자동으로 뺀다.
    const again = await importPreview(fx, cookie, csvText, { previousToken: preview.token });
    ok(again.status === 200 && again.jti === preview.jti && again.ready.length === 0 && again.outcomes.some((outcome) => outcome.reason_code === "duplicate" && String(outcome.suggestion || "").includes("앞서 저장한 행")), `5번 자리 말·같은 원본 다시 분석: 앞서 저장한 행이라 뺀다 (${again.status} · ready ${again.ready.length} · ${JSON.stringify(again.outcomes.map((outcome) => outcome.reason_code))})`);
    // 새로 분석하면(새 출처 열쇠) 같은 원본인지 알 수 없다 — 가져오는 분의 같은 기록을 알리고 체크 안 된 후보로 둔다.
    const fresh = await importPreview(fx, cookie, csvText);
    const freshEntry = fresh.byMemo("같은 점심");
    ok(freshEntry && fresh.checked.length === 0 && (freshEntry.warnings || []).includes(DUPLICATE_NOTE("가져오는 분의 기록")), `5번 자리 말·새로 분석: 가져오는 분의 같은 기록을 알리고 체크 안 된 후보 (${JSON.stringify(freshEntry?.warnings || [])})`);
  });
  // 지출자가 적힌 행(지금 참여자 이름)은 예전처럼 같은 사람의 같은 거래와 중복으로 자동으로 빠진다.
  await fixture(async (fx) => {
    resetIsolateState();
    useUuids(fx);
    fx.db.transactions.push(lunch("tx-wifi-1", U.wifi));
    const cookie = await fx.cookieFor(U.bin);
    const exported = await exportCsv(fx, cookie);
    const preview = await importPreview(fx, cookie, `${CSV_HEADER}\n${lineOf(exported.text, "tx-wifi-1")}`);
    ok(preview.ready.length === 0 && preview.reasonCounts.duplicate === 1, `5번 지출자가 적힌 행: 같은 사람의 같은 거래는 예전처럼 중복으로 빠진다 (ready ${preview.ready.length} · ${JSON.stringify(preview.reasonCounts)})`);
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
    // 같은 파일을 지우지 않은 가계부에 다시 가져오면 모두 같은 사람의 같은 거래라 중복으로 빠지고 경고가 없다.
    const twice = await importPreview(fx, cookie, exported.text);
    ok(twice.ready.length === 0 && twice.reasonCounts.duplicate === before.length, `5번 왕복·다시 가져옴: 모두 중복으로 빠진다 (ready ${twice.ready.length} · ${JSON.stringify(twice.reasonCounts)})`);
  });
});

// ══ Codex 재검토(마지막) — 5번 가져오기 ════════════════════════════════════════════════════════════════
const lunch153 = (id, userId, extra = {}) => ({ id, household_id: "house-home", user_id: userId, transaction_date: "2026-07-20", type: "expense", amount: 8500, category: "식비", memo: "같은 점심", payment_method: "현금", source: "kakao", raw_text: "점심 8500", created_at: "2026-07-20T03:00:00.000Z", updated_at: "2026-07-20T03:00:00.000Z", ...extra });
const SAME_RECORD_NOTE = "이 가계부에 남아 있는 같은 기록(기록ID·날짜·구분·금액·내용이 같음)이라 다시 저장하지 않았습니다. 의도한 중복이면 중복 건너뛰기를 끄고 다시 가져오세요.";

await section("재검토 6번 원본이 남은 같은 가계부로 다시 가져오기", async () => {
  // Codex 재검토 P2: 지출자 없는 8,500원(‘미지정’)의 원본이 남은 가계부로 그 백업을 다시 가져오면, 그 행이 중복 후보로만 남아 고르면 같은 기록이 새 ID 로
  // 한 번 더 저장됐다. 이제 앱 백업의 기록ID 가 이 가계부에 남은 기록의 번호이고 날짜·구분·금액·내용이 같으면 바로 그 기록이라 중복으로 뺀다.
  const TX = "00153000-0000-4000-8000-0000000000c1";
  await fixture(async (fx) => {
    resetIsolateState();
    useUuids(fx);
    fx.db.transactions.push(lunch153(TX, null));
    const cookie = await fx.cookieFor(U.bin);
    const line = lineOf((await exportCsv(fx, cookie)).text, TX);
    ok(line.split(",")[6] === "미지정" && line.split(",")[8] === TX, `재검토 6번: 지출자 칸 ‘미지정’·기록ID = 원본 번호 (${line})`);
    const preview = await importPreview(fx, cookie, `${CSV_HEADER}\n${line}`);
    const outcome = preview.outcomes.find((item) => item.reason_code === "duplicate");
    ok(preview.ready.length === 0 && preview.reasonCounts.duplicate === 1 && outcome?.suggestion === SAME_RECORD_NOTE, `재검토 6번 원본이 남은 같은 가계부: 같은 기록이라 중복으로 뺀다 (ready ${preview.ready.length} · ${JSON.stringify(preview.reasonCounts)} · ${outcome?.suggestion || ""})`);
    await importCommit(fx, cookie, preview, [outcome?.row_number || 2]);
    ok(stored8500(fx).length === 1 && stored8500(fx)[0].id === TX, `재검토 6번: 그 행을 골라 보내도 원본 하나뿐 (${stored8500(fx).map((row) => row.id).join(" · ")})`);
    // 기록ID 가 다른 가계부의 번호면(이 가계부에 그 번호가 없음) 예전처럼 체크 안 된 후보로 두고, 내용이 같은 이 가계부의 기록은 중복 후보로 알린다.
    const OTHER = "00153000-0000-4000-8000-0000000000c9";
    fx.db.transactions.push(lunch153(OTHER, null, { household_id: "house-other153" }));
    const foreign = await importPreview(fx, cookie, `${CSV_HEADER}\n${line.replace(TX, OTHER)}`);
    const foreignEntry = foreign.byMemo("같은 점심");
    ok(foreignEntry && !foreign.reasonCounts.duplicate && foreign.checked.length === 0 && (foreignEntry.warnings || []).includes(DUPLICATE_NOTE("지출자가 없는 기록")), `재검토 6번 다른 가계부의 기록ID: 빼지 않고 중복 후보로 알린다 (ready ${foreign.ready.length} · ${JSON.stringify(foreign.reasonCounts)})`);
    // 같은 번호라도 값(내용)이 다르면 같은 기록이 아니다 — 체크 안 된 후보 그대로.
    const edited = await importPreview(fx, cookie, `${CSV_HEADER}\n${line.replace("같은 점심", "고친 점심")}`);
    ok(edited.byMemo("고친 점심") && !edited.reasonCounts.duplicate && edited.checked.length === 0, `재검토 6번 같은 기록ID·다른 내용: 빼지 않는다 (ready ${edited.ready.length} · ${JSON.stringify(edited.reasonCounts)})`);
    // 같은 번호·같은 날짜·금액이어도 구분이 다르면(수입) 빼지 않는다.
    const income = await importPreview(fx, cookie, `${CSV_HEADER}\n${line.replace(",지출,", ",수입,")}`);
    ok(income.ready.length === 1 && !income.reasonCounts.duplicate, `재검토 6번 같은 기록ID·다른 구분: 빼지 않는다 (ready ${income.ready.length} · ${JSON.stringify(income.reasonCounts)})`);
    // 중복 건너뛰기를 끄면 빼지 않는다(의도한 중복).
    const off = await post(fx, "/my/import", { import_action: "preview", household_id: "house-home", month: "2026-07", csv_text: `${CSV_HEADER}\n${line}` }, { cookie });
    const offToken = off.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "";
    const offPayload = offToken ? JSON.parse(Buffer.from(offToken.split(".")[0], "base64url").toString("utf8")) : {};
    ok((offPayload.ready || []).length === 1 && !(offPayload.reason_counts || {}).duplicate, `재검토 6번 중복 건너뛰기를 끔: 빼지 않는다 (ready ${(offPayload.ready || []).length})`);
  });
  // 미리보기 때는 원본이 없어(지운 뒤) 후보였다가 저장 전에 원본이 되살아나면, 저장 단계도 같은 기록이라 저장하지 않는다.
  await fixture(async (fx) => {
    resetIsolateState();
    useUuids(fx);
    fx.db.transactions.push(lunch153(TX, null));
    const cookie = await fx.cookieFor(U.bin);
    const line = lineOf((await exportCsv(fx, cookie)).text, TX);
    const original = fx.db.transactions.find((row) => row.id === TX);
    fx.db.transactions = fx.db.transactions.filter((row) => row.id !== TX);
    const preview = await importPreview(fx, cookie, `${CSV_HEADER}\n${line}`);
    const entry = preview.byMemo("같은 점심");
    ok(entry && entry.backup_record_id === TX && preview.checked.length === 0, `재검토 6번 저장 단계: 원본이 없을 때는 체크 안 된 후보(기록ID 를 지님) (${entry ? entry.backup_record_id : "행 없음"})`);
    fx.db.transactions.push(original);
    await importCommit(fx, cookie, preview, [entry?.row_number || 2]);
    ok(stored8500(fx).length === 1 && stored8500(fx)[0].id === TX, `재검토 6번 저장 단계: 고른 행이 되살아난 원본과 같은 기록이면 저장하지 않는다 (${stored8500(fx).map((row) => row.id).join(" · ")})`);
  });
});

await section("재검토 7번 행 순서와 중복 후보 경고", async () => {
  // Codex 재검토 P2: 같은 8,500원에 정상 지출자 행(WIFI♥)과 ‘미지정’ 행이 한 파일에 있으면, 정상 행이 앞에 있을 때 그 행이 기존 기록을 차지해 ‘미지정’ 행의
  // 중복 후보 경고가 사라졌다(순서만 바꿔도 달랐다). 이제 경고용 조회는 기존 기록 전체를 보고, 차지는 자동으로 빼는 판정에만 쓴다.
  await fixture(async (fx) => {
    resetIsolateState();
    useUuids(fx);
    fx.db.transactions.push(lunch153("00153000-0000-4000-8000-0000000000c2", U.wifi));
    const cookie = await fx.cookieFor(U.bin);
    const named = "2026-07-20,지출,8500,식비,같은 점심,현금,WIFI♥,kakao,";
    const unset = "2026-07-20,지출,8500,식비,같은 점심,현금,미지정,kakao,";
    for (const [label, rows] of [["미지정 먼저", [unset, named]], ["WIFI♥ 먼저", [named, unset]]]) {
      const preview = await importPreview(fx, cookie, [CSV_HEADER, ...rows].join("\n"));
      const entry = preview.ready.find((item) => (item.warnings || []).some((text) => text.includes("‘미지정’이라")));
      ok(preview.ready.length === 1 && preview.reasonCounts.duplicate === 1 && entry && (entry.warnings || []).includes(DUPLICATE_NOTE("‘WIFI♥’ 님의 기록")), `재검토 7번 ${label}: 이름이 적힌 행은 중복으로 빠지고 ‘미지정’ 행에는 같은 기록 경고가 붙는다 (ready ${preview.ready.length} · ${JSON.stringify(preview.reasonCounts)} · ${JSON.stringify(entry?.warnings || [])})`);
    }
  });
});

if (failures.length) {
  console.error(`FAIL: V22.9.153 백업 — ${failures.length} of ${checks} checks`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`PASS: V22.9.153 백업 — 바뀜 표식(건수·마지막으로 바뀐 20줄)·호출 몫 경계, 나간 분 지출의 같은 이름·자리 말 행의 중복 후보 (${checks} checks)`);
