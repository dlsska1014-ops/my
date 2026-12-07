// V22.9.164 서버·웹 결함 고침(외부 검토 2026-12-07 — W 갈래 W1~W12) 검사. 오프라인 픽스처(lib-audit + qa-fixture)만 — DB·네트워크 없음.
// 앱 요청 단위로 응답·저장 행·쿠키·DB 호출을 본다(W1 방 연결 1,000줄 상한, W2 1:1 별칭 확인의 전역 잠금, W3 결제수단만 다른 정기 규칙,
// W4 날짜 칸 끝 경계, W5 일정·정기 금액의 다른 돈 단위, W6 쿠키 안내·소비몬 쿠키, W7 키워드·예산 링크, W8 정기 카드 문구, W9 /reports 순지출,
// W10 로그아웃 쿠키, W11 백업 왕복(조회 전용 지출자·2029년 날짜), W12 방 보기·빈 가계부·송금 제안 낱말).
// 실행: node validation/validate-v229164-server-fixes.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import fs from "node:fs";
import { createHash } from "node:crypto";
import { app, BASE, fixture, counter, withClock, page, post } from "./lib-audit-v22934.mjs";

const GL = await import("../src/modules/kakao/group-links-first-record.js");
const t = counter("V22.9.164 서버·웹 결함 고침 (W1~W12)");
const ctx = { waitUntil() {}, passThroughOnException() {} };
const SUPA = "https://mock.supabase.co";
const SECRET = "v229164-server-fixes-secret";
const HH = "house-home";
const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const text = (html = "") => String(html).replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const hex = (label) => createHash("sha256").update(`v229164-server-${label}`).digest("hex");

async function traced(task) {
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(typeof input === "string" ? input : input.url);
    if (url.startsWith(SUPA)) calls.push({ method: String(init.method || "GET").toUpperCase(), path: decodeURIComponent(url.slice(SUPA.length)), body: typeof init.body === "string" ? init.body : "" });
    return previous(input, init);
  };
  try { return { value: await task(), calls }; } finally { globalThis.fetch = previous; }
}

const KAKAO_GLOBALS = ["__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD",
  "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_KAKAO_IDENTITY_WORK_DONE", "__AB_KAKAO_LOGIN_CONFLICT_TRACED"];
const resetKakao = () => { for (const name of KAKAO_GLOBALS) globalThis[name]?.clear?.(); };
async function say(fx, utterance, { user, room = "", plusfriend = "", extra = {} } = {}) {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"]) globalThis[name]?.clear?.();
  globalThis.__AB_QA_FIXED_NOW_MS += 60_000;
  const jobs = [];
  const properties = { botUserKey: user, ...(plusfriend ? { plusfriendUserKey: plusfriend } : {}), ...extra };
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const response = await app.fetch(new Request(`${BASE}/skill`, {
    method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
    body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }),
  }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const data = await response.json().catch(() => ({}));
  for (let round = 0; round < 8 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  const links = [];
  JSON.stringify(data, (key, value) => { if (value && typeof value === "object" && value.action === "webLink") links.push({ label: String(value.label || ""), url: String(value.webLinkUrl || "") }); return value; });
  const outputs = data?.template?.outputs || [];
  const said = outputs.map((o) => o?.simpleText?.text || o?.textCard?.description || o?.textCard?.title || o?.basicCard?.description || "").join("\n");
  return { status: response.status, text: said, links };
}
const setCookies = (response) => (typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : []);

// ── W1 방 연결 줄이 1,000줄을 넘을 때 ───────────────────────────────────────────────
const ROOMS = 2400;
function seedRooms(fx, targets = {}) {
  for (let i = 0; i < ROOMS; i += 1) {
    const groupKey = `room-v229164-${String(i).padStart(5, "0")}`;
    const target = targets[i] || {};
    const value = { group_key: groupKey, household_id: target.household_id || `hh-${i}`, household_name: target.household_name || `방${i}`, invite_code: `C${i}`, linked_by: target.linked_by || `u-${i}`, linked_at: "2026-11-20T00:00:00.000Z" };
    fx.db.accountbook_settings.push({ id: `gl-v229164-${i}`, key: GL.kakaoGroupLinkItemSettingsKey(groupKey), value: JSON.stringify(value), created_at: "2026-11-20T00:00:00.000Z" });
  }
}
const groupLinkCalls = (calls) => calls.filter((c) => c.path.includes("kakao_group_link"));
const itemCalls = (calls) => calls.filter((c) => c.path.includes("kakao_group_link_v2254"));

await withClock("2026-12-07", () => fixture(async (fx) => {
  fx.db.__max_rows = 1000;
  seedRooms(fx, { 1999: { household_id: HH, household_name: "이천번째방", linked_by: "user-bin" } });
  const groups = await traced(() => page(fx, `/my/groups?household_id=${HH}`));
  t.eq(groups.value.status, 200, "W1 /my/groups 가 열린다");
  t.ok(!groups.value.html.includes("아직 연결된 단톡방이 없어요") && groups.value.html.includes("이천번째방"), "W1 1,000줄 밖(2,000번째)의 방 연결도 /my/groups 에 보인다");
  t.eq(itemCalls(groups.calls).length, 1, "W1 /my/groups 의 방별 줄 읽기는 한 번이다");
  t.ok(groupLinkCalls(groups.calls).length <= 2, `W1 /my/groups 의 연결 읽기는 예전처럼 두 번 이하다(옛 맵 + 방별 줄, 실제 ${groupLinkCalls(groups.calls).length})`);
  const narrowed = itemCalls(groups.calls)[0]?.path || "";
  t.ok(narrowed.includes(`value=like.*${HH}*`) && narrowed.includes("order=key.asc") && !narrowed.includes("limit=5000"), `W1 방별 줄은 그 가계부 번호가 든 줄만 key 순서로 읽는다 (${narrowed.slice(0, 160)})`);
  const guide = await traced(() => page(fx, `/start-guide?household_id=${HH}`));
  t.ok(guide.value.html.includes("✓ 단톡방 연결"), "W1 /start-guide 의 ‘단톡방 연결’ 이 1,000줄 밖의 연결도 끝난 것으로 본다");
  t.eq(itemCalls(guide.calls).length, 1, "W1 /start-guide 의 방별 줄 읽기도 한 번이다");
}));

// 옛 통합 맵(거울)이 낡았을 때: 다른 가계부로 다시 연결된 방은 빠지고, 방별 줄 없이 옛 맵에만 있는 방은 남는다.
await withClock("2026-12-07", () => fixture(async (fx) => {
  fx.db.__max_rows = 1000;
  seedRooms(fx, { 5: { household_id: "hh-other", household_name: "다른집으로옮김", linked_by: "user-bin" } });
  const legacy = {
    "room-v229164-00005": { household_id: HH, household_name: "옛맵낡은방", invite_code: "OLD5", linked_by: "user-bin", linked_at: "2026-10-01T00:00:00.000Z" },
    "room-v229164-legacy-only": { household_id: HH, household_name: "옛맵만방", invite_code: "OLDX", linked_by: "user-bin", linked_at: "2026-10-01T00:00:00.000Z" },
  };
  fx.db.accountbook_settings.push({ id: "gl-v229164-legacy", key: "kakao_group_links", value: JSON.stringify(legacy), created_at: "2026-10-01T00:00:00.000Z" });
  const groups = await traced(() => page(fx, `/my/groups?household_id=${HH}`));
  t.ok(groups.value.html.includes("옛맵만방"), "W1 방별 줄이 없는 옛 맵의 연결은 그대로 보인다");
  t.ok(!groups.value.html.includes("옛맵낡은방") && !groups.value.html.includes("다른집으로옮김"), "W1 다른 가계부로 다시 연결된 방(낡은 옛 맵)은 이 가계부에 보이지 않는다");
  t.eq(itemCalls(groups.calls).length, 1, "W1 옛 맵이 있어도 방별 줄 읽기는 한 번이다(그 방의 줄을 같은 읽기에 함께)");
  t.ok(itemCalls(groups.calls)[0]?.path.includes("or=("), "W1 옛 맵에 이 가계부로 적힌 방의 줄은 같은 읽기의 or 조건으로 함께 읽는다");
}));

// 계정 통합: 1,000줄 밖의 방도 연결한 사람을 옮긴다(옮길 방만 읽는다).
await withClock("2026-12-07", () => fixture(async (fx) => {
  fx.db.__max_rows = 1000;
  seedRooms(fx, { 1999: { household_id: HH, household_name: "옮길방", linked_by: "user-secondary" } });
  const moved = await traced(() => GL.reassignKakaoGroupLinkOwner(fx.env, "user-secondary", "user-primary", {}));
  const row = fx.db.accountbook_settings.find((r) => r.key === GL.kakaoGroupLinkItemSettingsKey("room-v229164-01999"));
  t.eq(moved.value.changed, 1, "W1 계정 통합이 1,000줄 밖의 방 하나를 옮긴다");
  t.eq(JSON.parse(row.value).linked_by, "user-primary", "W1 옮긴 방의 연결한 사람이 새 계정이다");
  t.ok(itemCalls(moved.calls).some((c) => c.method === "GET" && c.path.includes("value=like.*user-secondary*")), "W1 계정 통합은 옮기는 사람 번호가 든 방 줄만 읽는다");
}));

// 관리 목록: 쪽마다 끝까지 읽는다.
await withClock("2026-12-07", () => fixture(async (fx) => {
  fx.db.__max_rows = 1000;
  seedRooms(fx, { 2399: { household_id: HH, household_name: "마지막방", linked_by: "user-bin" } });
  fx.env.ADMIN_PASSWORD = "v229164-admin-password";
  fx.env.ADMIN_SESSION_SECRET = "v229164-admin-session-secret";
  const login = await post(fx, "/login", { password: fx.env.ADMIN_PASSWORD }, { cookie: "" });
  const adminCookie = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  t.ok(!!adminCookie, "W1 관리자 세션을 얻었다");
  const list = await traced(() => page(fx, "/kakao-group-links", { cookie: adminCookie }));
  t.eq(list.value.status, 200, "W1 관리 목록이 열린다");
  t.ok(list.value.html.includes("마지막방"), "W1 관리 목록이 2,400번째 방까지 보인다");
  t.ok(itemCalls(list.calls).length >= 3 && itemCalls(list.calls).every((c) => c.path.includes("order=key.asc")), `W1 관리 목록은 key 순서로 쪽마다 읽는다(${itemCalls(list.calls).length}쪽)`);
}));

// ── W2 1:1 plusfriendUserKey 별칭 확인 ─────────────────────────────────────────────
const idReads = (calls) => calls.filter((c) => c.method === "GET" && c.path.includes("user_identity_links")).length;
const lockClaims = (calls) => calls.filter((c) => c.path.includes("/rpc/") && c.body.includes("user_identity_links")).length;
const identityLinks = (fx) => JSON.parse(fx.db.accountbook_settings.find((r) => r.key === "user_identity_links")?.value || "{}");
let plainSecondCalls = 0;
await withClock("2026-12-07", () => fixture(async (fx) => {
  resetKakao(); fx.env.KAKAO_SKILL_SECRET = SECRET;
  const me = hex("w2-plain");
  await say(fx, "점심 12000원", { user: me });
  const second = await traced(() => say(fx, "커피 4500원", { user: me }));
  plainSecondCalls = second.calls.length;
  t.ok(second.value.text.includes("저장했어요"), "W2 별칭 없는 1:1 둘째 말이 저장된다(대조)");
  resetKakao();
}));
await withClock("2026-12-07", () => fixture(async (fx) => {
  resetKakao(); fx.env.KAKAO_SKILL_SECRET = SECRET;
  const me = hex("w2-pf");
  const plusfriend = "pfV229164Key001";
  const first = await say(fx, "점심 12000원", { user: me, plusfriend });
  t.ok(first.text.includes("저장했어요"), "W2 plusfriendUserKey 가 실린 1:1 첫 말이 저장된다");
  const pfAlias = Object.keys(identityLinks(fx)).find((key) => key.startsWith("plusfriend_identity:"));
  t.ok(!!pfAlias, "W2 첫 말 뒤에 plusfriend 별칭이 식별 표에 있다");
  const uid = identityLinks(fx)[pfAlias]?.user_id;
  const second = await traced(() => say(fx, "커피 4500원", { user: me, plusfriend }));
  t.ok(second.value.text.includes("저장했어요"), "W2 둘째 말이 저장된다");
  t.eq(idReads(second.calls), 0, "W2 둘째 말은 식별 표를 다시 읽지 않는다(이 isolate 에서 확인한 별칭)");
  t.eq(lockClaims(second.calls), 0, "W2 둘째 말은 전역 식별 잠금을 잡지 않는다");
  t.eq(second.calls.length, plainSecondCalls, `W2 둘째 말의 DB 호출이 별칭 없는 1:1 과 같다(${second.calls.length} = ${plainSecondCalls})`);
  // isolate 가 바뀌면(기억 없음) 잠금 없이 한 번 읽어 확인하고 기억한다.
  globalThis.__AB_KAKAO_IDENTITY_WORK_DONE.clear(); globalThis.__AB_EFFECTIVE_USER_CACHE?.clear?.();
  const third = await traced(() => say(fx, "버스 1500원", { user: me, plusfriend }));
  t.eq(idReads(third.calls), 1, "W2 새 isolate 의 첫 말은 식별 표를 잠금 없이 한 번 읽는다");
  t.eq(lockClaims(third.calls), 0, "W2 이미 연결된 별칭이면 잠금을 잡지 않는다");
  const fourth = await traced(() => say(fx, "택시 8000원", { user: me, plusfriend }));
  t.eq(idReads(fourth.calls) + lockClaims(fourth.calls), 0, "W2 그다음 말은 다시 읽지도 잠그지도 않는다");
  // 다른 사용자로 기억된 별칭은 쓰지 않는다.
  globalThis.__AB_KAKAO_IDENTITY_WORK_DONE.set(`identity-alias\n${pfAlias}`, { userId: "someone-else", at: Date.now(), kind: "verified" });
  const fifth = await traced(() => say(fx, "간식 2000원", { user: me, plusfriend }));
  t.eq(idReads(fifth.calls), 1, "W2 다른 사용자로 기억된 별칭은 다시 확인한다");
  // 별칭이 빠졌으면(바꿀 것이 있으면) 예전처럼 잠금 길이 다시 잇는다.
  const row = fx.db.accountbook_settings.find((r) => r.key === "user_identity_links");
  const links = JSON.parse(row.value); delete links[pfAlias]; row.value = JSON.stringify(links);
  globalThis.__AB_KAKAO_IDENTITY_WORK_DONE.clear();
  const sixth = await traced(() => say(fx, "빵 3000원", { user: me, plusfriend }));
  t.ok(lockClaims(sixth.calls) >= 1, "W2 연결이 빠진 별칭은 잠금 안에서 다시 잇는다");
  t.eq(identityLinks(fx)[pfAlias]?.user_id, uid, "W2 다시 이은 별칭의 주인이 같은 사용자다");
  resetKakao();
}));

// ── W3 결제수단만 다른 정기 규칙 ───────────────────────────────────────────────────
await withClock("2026-12-07", () => fixture(async (fx) => {
  const base = { household_id: HH, month: "2026-12", type: "expense", memo: "휴대폰 요금", amount: "55000", day_of_month: "25", category: "통신" };
  const first = await post(fx, "/admin/recurring/save", { ...base, payment_method: "신한카드" });
  globalThis.__AB_QA_FIXED_NOW_MS += 60_000;
  const second = await post(fx, "/admin/recurring/save", { ...base, payment_method: "현대카드" });
  globalThis.__AB_QA_FIXED_NOW_MS += 60_000;
  const third = await post(fx, "/admin/recurring/save", { ...base, payment_method: "현대카드" });
  const rules = (fx.db.accountbook_recurring || []).filter((r) => r.memo === "휴대폰 요금");
  t.ok(first.decoded.includes("added=") && second.decoded.includes("added="), `W3 결제수단만 다른 둘째 규칙도 새로 저장된다 (${second.decoded})`);
  t.deepEq(rules.map((r) => r.payment_method).sort(), ["신한카드", "현대카드"], "W3 저장된 규칙 둘의 결제수단");
  t.ok(!third.decoded.includes("added=") && rules.length === 2, "W3 결제수단까지 같은 규칙은 예전처럼 한 번만 저장된다");
}));

// ── W4 날짜 칸 끝 경계(좁히는 쪽) ──────────────────────────────────────────────────
const tokenPayload = (html) => { const token = String(html).match(/name="import_token" value="([^"]+)"/)?.[1] || ""; return { token, payload: token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) : null }; };
await withClock("2026-12-07", () => fixture(async (fx) => {
  const csv = "날짜,구분,금액,내용\n2026-12-100,지출,1000,가\n2026-12-021,지출,2000,나\n2026-12-32,지출,3000,다\n2026-12-10,지출,4000,라\n2026.12.11(목),지출,5000,마\n";
  const preview = await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-12", csv_text: csv, skip_duplicates: "1" });
  const { payload } = tokenPayload(preview.text);
  t.deepEq((payload?.ready || []).map((e) => `${e.row.transaction_date}|${e.row.memo}`), ["2026-12-10|라", "2026-12-11|마"], "W4 칸 끝에 숫자가 더 붙은 날짜(12-100·12-021)는 날짜로 읽지 않는다 — 보통 날짜는 그대로");
  resetKakao(); fx.env.KAKAO_SKILL_SECRET = SECRET;
  const me = hex("w4-kakao");
  await say(fx, "2026-12-03 커피 4500원", { user: me });
  await say(fx, "2026.12.04(금) 점심 9000원", { user: me });
  const mine = fx.db.transactions.filter((r) => [4500, 9000].includes(Number(r.amount)) && /커피|점심/.test(String(r.memo || "")));
  t.deepEq(mine.map((r) => `${r.transaction_date}|${r.amount}`).sort(), ["2026-12-03|4500", "2026-12-04|9000"], "W4 카카오 문장의 보통 날짜는 그대로 읽는다");
  resetKakao();
}));

// ── W5 일정·정기 금액의 다른 돈 단위 ───────────────────────────────────────────────
await withClock("2026-12-07", () => fixture(async (fx) => {
  const plans = () => JSON.parse(fx.db.accountbook_settings.find((r) => r.key === `reserve_plans:${HH}`)?.value || "[]");
  for (const amount of ["$100", "USD 100", "100 USD", "EUR 125", "100달러", "100 유로", "월 30만원"]) {
    const before = JSON.stringify(plans());
    const res = await post(fx, "/admin/reserve-plan/create", { household_id: HH, month: "2026-12", name: `해외 ${amount}`, amount, type: "expense", recurrence: "annual", due_month_1: "1", due_day: "10" });
    t.ok(res.decoded.includes("err=reserve_amount_invalid"), `W5 일정 금액 ‘${amount}’ 은 원 금액만 받는다는 안내로 돌아간다 (${res.decoded})`);
    t.eq(JSON.stringify(plans()), before, `W5 일정 금액 ‘${amount}’ 은 저장하지 않는다`);
  }
  const ok = await post(fx, "/admin/reserve-plan/create", { household_id: HH, month: "2026-12", name: "재산세", amount: "85만원", type: "expense", recurrence: "annual", due_month_1: "7", due_day: "10" });
  t.ok(!ok.decoded.includes("err="), `W5 ‘85만원’ 일정은 저장된다 (${ok.decoded})`);
  t.eq(plans().find((p) => p.name === "재산세")?.amount, 850000, "W5 ‘85만원’ = 850000원");
  const target = plans().find((p) => p.name === "자동차보험");
  const upd = await post(fx, "/admin/reserve-plan/update", { household_id: HH, month: "2026-12", id: target.id, name: target.name, amount: "$100", type: "expense", recurrence: "annual", due_month_1: "8", due_day: "10" });
  t.ok(upd.decoded.includes("err=reserve_amount_invalid") && plans().find((p) => p.id === target.id)?.amount === target.amount, "W5 있던 일정을 ‘$100’ 으로 고치면 거절하고 금액은 그대로다");
  const shown = await page(fx, `/reserve-plans?month=2026-12&household_id=${HH}&err=reserve_amount_invalid`);
  t.ok(text(shown.html).includes("일정 금액은 원 단위 숫자로만 넣어 주세요"), "W5 /reserve-plans 가 원 금액만 받는다는 안내를 보인다");
  const recurringBefore = (fx.db.accountbook_recurring || []).length;
  const bad = await post(fx, "/my/recurring/save", { household_id: HH, month: "2026-12", memo: "해외 구독", amount: "$100", type: "expense", category: "구독", day_of_month: "5", payment_method: "국민카드" });
  t.ok(bad.decoded.includes("err=recurring_amount_invalid") && (fx.db.accountbook_recurring || []).length === recurringBefore, "W5 정기 저장 ‘$100’ 은 금액 꼴 오류로 돌아가고 저장하지 않는다");
  const budgets = await page(fx, `/budgets?month=2026-12&household_id=${HH}&err=recurring_amount_invalid`);
  t.ok(text(budgets.html).includes("달러·유로 같은 다른 돈 단위는 받지 않으며"), "W5 정기 금액 안내가 다른 돈 단위를 받지 않는다고 적는다");
}));

// ── W6 쿠키 안내·소비몬 쿠키 ─────────────────────────────────────────────────────
await fixture(async (fx) => {
  const privacy = await page(fx, "/privacy", { cookie: "" });
  const sixth = text(privacy.html.slice(privacy.html.indexOf('id="section-6"'), privacy.html.indexOf('id="section-7"')));
  t.ok(sixth.includes("ab_room_reauth: 카카오톡 채팅방에서 하는 본인 확인") && sixth.includes("sobimon_liked_*·sobimon_viewed_*: 소비몬 카드 공유 화면(그 기능을 연 경우에만)"), "W6 쿠키 안내에 ab_room_reauth·소비몬 표시 쿠키가 적혀 있다");
  // 소비몬 공유 화면은 운영 기본값에서 닫혀 있다(INCOMPLETE_FEATURE_QA_ENABLED·MEME_CARDS_ENABLED 둘 다 켜야 열림) — 닫힌 동안은 이 쿠키를 쓰지 않는다.
  const closed = await app.fetch(new Request(`${BASE}/share/meme/like`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin" }, body: "id=card164" }), fx.env, ctx);
  t.ok(closed.status === 404 && !setCookies(closed).some((c) => c.startsWith("sobimon_")), "W6 기능이 닫혀 있으면(운영 기본값) 소비몬 쿠키를 쓰지 않는다");
  Object.assign(fx.env, { INCOMPLETE_FEATURE_QA_ENABLED: "1", MEME_CARDS_ENABLED: "1" });
  const liked = await app.fetch(new Request(`${BASE}/share/meme/like`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin" }, body: "id=card164" }), fx.env, ctx);
  const line = setCookies(liked).find((c) => c.startsWith("sobimon_liked_card164=")) || "";
  t.ok(/;\s*HttpOnly/i.test(line) && /;\s*Secure/i.test(line), `W6 소비몬 좋아요 쿠키는 HttpOnly·Secure 다 (${line})`);
});

// ── W7 키워드·예산 링크 ─────────────────────────────────────────────────────────
await withClock("2026-07-15", () => fixture(async (fx) => {
  resetKakao(); fx.env.KAKAO_SKILL_SECRET = SECRET;
  const reply = await say(fx, "키워드 안내", { user: hex("w7-kakao") });
  const link = reply.links.find((l) => l.url.includes("/my/settings"));
  t.ok(reply.text.includes("키워드 등록·수정은 웹 가계부 키워드 화면에서 할 수 있어요."), "W7 카카오 키워드 안내 글은 ‘키워드 화면’ 이다");
  t.eq(link?.url, `${BASE}/my/settings?view=keywords`, "W7 키워드 단추는 방 열기가 붙는 /my 길의 키워드 주소다");
  t.ok(link?.label === "키워드 화면 열기" && Array.from(link.label).length <= 14, `W7 키워드 단추 이름(${link?.label})`);
  resetKakao();
  const keywords = await page(fx, `/my/settings?view=keywords&household_id=${HH}`);
  t.ok(keywords.status === 303 && /^\/keyword-guide\?/.test(keywords.location) && keywords.location.includes(`household_id=${HH}`) && !keywords.location.includes("view="), `W7 /my/settings?view=keywords → 키워드 화면 (${keywords.location})`);
  t.eq((await page(fx, keywords.location)).status, 200, "W7 넘어간 키워드 화면이 열린다");
  const plain = await page(fx, `/my/settings?household_id=${HH}`);
  t.ok(plain.status === 303 && /^\/budgets\?/.test(plain.location), "W7 view 없는 /my/settings 는 예전처럼 예산 화면으로 간다");
  for (const path of [`/start-guide?household_id=${HH}&month=2026-07`, `/my/groups?household_id=${HH}&month=2026-07`, `/my/households?household_id=${HH}&month=2026-07`, `/beta-start?household_id=${HH}&month=2026-07`]) {
    const html = (await page(fx, path)).html;
    t.ok(!/href="\/my\/settings\?/.test(html), `W7 ${path.split("?")[0]} 에 넘김만 하는 /my/settings 링크가 없다`);
  }
  const guide = (await page(fx, `/start-guide?household_id=${HH}&month=2026-07`)).html;
  t.ok(/href="\/keyword-guide\?/.test(guide) && /href="\/budgets\?/.test(guide), "W7 소유자 시작가이드에 키워드 화면·예산 화면 링크가 있다");
}));

// ── W8 정기 카드 문구 ─────────────────────────────────────────────────────────
for (const [label, spender, applied, expected, absent] of [
  ["지출자가 나간 사람·이번 달 아직 안 나감", "user-gone", "2026-06", "지출자 확인 필요 1건", "모두 기록됐어요"],
  ["지출자가 나간 사람·이번 달 이미 기록", "user-gone", "2026-07", "이번 달 나갈 항목은 모두 기록됐어요", "지출자 확인 필요"],
  ["지출자가 지금 구성원·이번 달 이미 기록", "user-bin", "2026-07", "이번 달 나갈 항목은 모두 기록됐어요", "지출자 확인 필요"],
]) {
  await withClock("2026-07-03", () => fixture(async (fx) => {
    Object.assign(fx.db.accountbook_recurring[0], { user_id: spender, last_applied_month: applied });
    const home = await page(fx, `/app?household_id=${HH}&month=2026-07`);
    const card = text((home.html.match(/<a class="homeReserveCard"[\s\S]*?<\/a>/) || [""])[0]);
    t.ok(card.includes(expected) && !card.includes(absent), `W8 ${label}: 정기 카드 ‘${expected}’ (${card.slice(0, 120)})`);
  }));
}

// ── W9 /reports 순지출 ────────────────────────────────────────────────────────
await withClock("2026-12-07", () => fixture(async (fx) => {
  const add = (id, date, type, amount, memo) => fx.db.transactions.push({ id, household_id: HH, user_id: "user-bin", transaction_date: date, type, amount, category: "식비", memo, payment_method: "현대카드", source: "web", raw_text: memo, created_at: `${date}T03:00:00Z` });
  add("w9-e1", "2025-03-03", "expense", 50000, "마트");
  add("w9-e2", "2025-03-10", "expense", -12000, "옛 환불 음수");
  add("w9-e3", "2025-04-02", "expense", 30000, "주유");
  add("w9-e4", "2025-05-02", "expense", 5000, "간식");
  add("w9-e5", "2025-05-09", "expense", -12000, "옛 환불 음수 큼");
  const spent = async (ym) => Number((text((await page(fx, `/reports?month=${ym}&household_id=${HH}`)).html).match(/기간 요약 지출 \d{4}년 \d+월 · [^0-9]*?([\d,]+) 원/) || [, "-1"])[1].replace(/,/g, ""));
  t.eq(await spent("2025-03"), 38000, "W9 /reports 3월 지출은 옛 음수 지출을 뺀 순지출(50,000 − 12,000)이다");
  t.eq(await spent("2025-04"), 30000, "W9 /reports 4월 지출은 그대로다");
  t.eq(await spent("2025-05"), 0, "W9 순지출이 0 아래면 0 으로 적는다(환불 차감과 같은 바닥)");
  const annual = text((await page(fx, `/annual?year=2025&household_id=${HH}`)).html);
  t.eq((annual.match(/3월 [\d,]+원 ([\d,]+)원/) || [, ""])[1], "38,000", "W9 /annual 3월 지출과 같다");
}));

// ── W10 로그아웃이 본인 확인·계정 잇기 쿠키를 지운다 ─────────────────────────────────
await fixture(async (fx) => {
  const res = await app.fetch(new Request(`${BASE}/my/logout`, {
    method: "POST", headers: { cookie: `${fx.cookie}; ab_room_reauth=x; ab_credential_reauth=x; ab_household_delete_reauth=x; ab_account_link=x`, origin: BASE, "sec-fetch-site": "same-origin", "content-type": "application/x-www-form-urlencoded" }, body: "",
  }), fx.env, ctx);
  const lines = setCookies(res);
  const cleared = (name, path) => lines.some((c) => c.startsWith(`${name}=;`) && /Max-Age=0\b/i.test(c) && new RegExp(`Path=${path.replace(/\//g, "\\/")}(;|$)`, "i").test(c));
  t.ok(cleared("ab_room_reauth", "/my/room-reauth"), "W10 로그아웃이 ab_room_reauth 를 만든 경로(/my/room-reauth)로 지운다");
  t.ok(cleared("ab_credential_reauth", "/"), "W10 로그아웃이 ab_credential_reauth 를 지운다");
  t.ok(cleared("ab_household_delete_reauth", "/"), "W10 로그아웃이 ab_household_delete_reauth 를 지운다");
  t.ok(cleared("ab_account_link", "/my/account-link"), "W10 로그아웃이 ab_account_link 를 만든 경로(/my/account-link)로 지운다");
  t.ok(lines.some((c) => c.startsWith("ab_user=;") && /Max-Age=0\b/i.test(c)), "W10 로그인 쿠키도 예전처럼 지운다");
});

// ── W11 내보내기 → 빈 가계부 가져오기 → 같은 행 ───────────────────────────────────
const BIN = "11111111-1111-4111-8111-111111111111";
const WIFI = "22222222-2222-4222-8222-222222222222";
await withClock("2026-10-14", () => fixture(async (fx) => {
  for (const [name, rows] of Object.entries(fx.db)) if (Array.isArray(rows)) fx.db[name] = JSON.parse(JSON.stringify(rows).replaceAll("user-bin", BIN).replaceAll("user-wifi", WIFI));
  fx.cookie = await fx.cookieFor(BIN);
  fx.db.__import_rpc_available = true;
  fx.db.household_members.find((m) => m.user_id === WIFI && m.household_id === HH).role = "viewer";
  fx.db.transactions = fx.db.transactions.filter((r) => r.household_id !== HH);
  const row = (n, user_id, transaction_date, type, amount, category, memo, payment_method) => ({ id: `aaaaaaaa-aaaa-4aaa-8aaa-00000000016${n}`, household_id: HH, user_id, transaction_date, type, amount, category, memo, payment_method, source: "web", raw_text: memo, created_at: `${transaction_date}T03:00:00.000Z`, updated_at: `${transaction_date}T03:00:00.000Z` });
  fx.db.transactions.push(
    row(1, BIN, "2026-10-03", "expense", 8500, "식비", "점심 왕복", "현대카드"),
    row(2, WIFI, "2026-10-05", "expense", 12000, "카페/간식", "커피 왕복(조회 전용)", ""),
    row(3, BIN, "2029-01-10", "expense", 120000, "여행", "미리 산 숙소 왕복", ""),
    row(4, BIN, "2026-10-07", "income", 30000, "용돈", "왕복 수입", ""),
  );
  const keyOf = (r) => [r.transaction_date, r.type, Number(r.amount), r.category, r.memo, r.payment_method || "", r.user_id].join("|");
  const originals = fx.db.transactions.filter((r) => r.household_id === HH).map(keyOf).sort();
  const exported = await app.fetch(new Request(`${BASE}/my/backup.csv?household_id=${HH}&month=2026-10&range=all`, { headers: { cookie: fx.cookie } }), fx.env, ctx);
  const csv = (await exported.text()).replace(/^﻿/, "");
  t.eq(csv.split(/\r?\n/)[0], "날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID", "W11 백업 CSV 머리줄(앱이 알아보는 9칸)");
  fx.db.transactions = fx.db.transactions.filter((r) => r.household_id !== HH);
  const preview = await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-10", csv_text: csv, skip_duplicates: "1" });
  const { token, payload } = tokenPayload(preview.text);
  const ready = payload?.ready || [];
  t.eq(ready.length, 4, `W11 내보낸 네 줄이 모두 가져올 줄이다(조회 전용 지출자·2029년 날짜 포함, 실제 ${ready.length})`);
  const values = new URLSearchParams({ import_action: "commit", import_token: token, household_id: HH, month: "2026-10" });
  for (const entry of ready) values.append("selected_rows", String(entry.row_number));
  const saved = await post(fx, "/my/import", values);
  t.eq(saved.status, 200, "W11 가져오기 저장이 끝난다");
  t.deepEq(fx.db.transactions.filter((r) => r.household_id === HH).map(keyOf).sort(), originals, "W11 되살린 행이 내보낸 행과 같다(날짜·구분·금액·분류·내용·결제수단·지출자)");
}));
// 앱 백업 머리줄이 아닌 파일·다른 꼴은 예전 범위(내년까지) 그대로다.
await withClock("2026-12-07", () => fixture(async (fx) => {
  const plainCsv = "날짜,구분,금액,내용\n2029-01-10,지출,1000,먼 날\n2027-01-10,지출,2000,내년\n";
  const { payload } = tokenPayload((await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-12", csv_text: plainCsv, skip_duplicates: "1" })).text);
  t.deepEq((payload?.ready || []).map((e) => e.row.transaction_date), ["2027-01-10"], "W11 앱 백업이 아닌 표의 2029년 날짜는 예전처럼 받지 않는다");
}));

// ── W12 방 보기 리포트 링크·빈 가계부 안내·송금 제안 낱말 ──────────────────────────
const DAY = "2026-11-18";
const ROOM = hex("w12-room") + "ab", U1 = hex("w12-u1") + "ab", U2 = hex("w12-u2") + "ab", U_ALIAS = hex("w12-alias") + "ab";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
class Jar {
  constructor() { this.items = new Map(); }
  take(lines) {
    for (const line of lines) {
      const [pair, ...attrs] = line.split(";").map((s) => s.trim());
      const at = pair.indexOf("=");
      const name = pair.slice(0, at), value = pair.slice(at + 1);
      const maxAge = attrs.find((s) => /^max-age=/i.test(s));
      if (!value || (maxAge && Number(maxAge.split("=")[1]) <= 0)) this.items.delete(name); else this.items.set(name, value);
    }
  }
  header() { return [...this.items].map(([n, v]) => `${n}=${v}`).join("; "); }
}
async function go(fx, path, jar) {
  const jobs = [];
  const line = jar.header();
  const response = await app.fetch(new Request(new URL(path, BASE).href, { headers: { "user-agent": PC, accept: "text/html", "sec-fetch-mode": "navigate", "sec-fetch-site": "none", ...(line ? { cookie: line } : {}) } }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  await Promise.allSettled(jobs);
  jar.take(setCookies(response));
  return { status: response.status, location: response.headers.get("location") || "", html: await response.text() };
}
async function roomViewScene(role, emptyLedger, task) {
  return withClock(DAY, () => fixture(async (fx) => {
    resetKakao(); fx.env.KAKAO_SKILL_SECRET = SECRET;
    Object.assign(fx.env, { KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa-rest-api-key", PUBLIC_BASE_URL: BASE, KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback`, KAKAO_ACCOUNT_LINK_ENABLED: "1" });
    await say(fx, "별빛국수 12000원", { user: U1, room: ROOM });
    await say(fx, "달빛라떼 4500원", { user: U2, room: ROOM });
    const u1 = fx.db.users.find((u) => u.kakao_user_key === U1);
    const household = fx.db.households.find((h) => fx.db.household_members.some((m) => m.user_id === u1?.id && m.household_id === h.id && m.role === "owner"));
    if (emptyLedger) fx.db.transactions = fx.db.transactions.filter((r) => r.household_id !== household.id);
    const row = fx.db.accountbook_settings.find((r) => r.key === "user_identity_links");
    const links = JSON.parse(row?.value || "{}");
    links[`skill_identity:${U_ALIAS}`] = { user_id: "user-wifi", source: "skill", linked_at: `${DAY}T01:00:00Z` };
    if (row) row.value = JSON.stringify(links); else fx.db.accountbook_settings.push({ key: "user_identity_links", value: JSON.stringify(links) });
    fx.db.household_members.push({ household_id: household.id, user_id: "user-wifi", role, created_at: `${DAY}T01:00:00Z` });
    resetKakao();
    const jar = new Jar();
    const tapped = new URL("/my", BASE);
    tapped.searchParams.set("botUserKey", U_ALIAS); tapped.searchParams.set("appUserId", "1801267359"); tapped.searchParams.set("botGroupKey", ROOM);
    let step = await go(fx, `${tapped.pathname}${tapped.search}`, jar);
    for (let hop = 0; hop < 4 && step.status >= 300 && step.status < 400 && step.location; hop += 1) step = await go(fx, step.location, jar);
    const home = step.html.includes("homeSummary") || step.html.includes("homeOnboarding") ? step : await go(fx, `/app?household_id=${encodeURIComponent(household.id)}`, jar);
    await task(home.html, String(household.id));
    resetKakao();
  }));
}
await roomViewScene("viewer", false, async (html) => {
  t.ok(html.includes("방 전용 보기") || html.includes("data-ab-rv"), "W12 조회 전용 구성원의 방 전용 보기 홈이 열린다");
  const report = (html.match(/<a[^>]*href="([^"]*)"[^>]*>리포트 보기/) || [, ""])[1].replace(/&amp;/g, "&");
  t.ok(report.startsWith("/my/analysis?view=report"), `W12 조회 전용 방 보기의 ‘리포트 보기’ 는 열 수 있는 종합 리포트로 간다 (${report})`);
});
for (const role of ["member", "viewer"]) {
  await roomViewScene(role, true, async (html) => {
    t.ok(!html.includes('href="#add">기록하러 가기') && html.includes("단톡방에서 말로 남긴 기록이 여기에 보여요"), `W12 방 보기(${role})의 빈 가계부는 ‘기록하러 가기’ 대신 단톡방 안내다`);
  });
}
await withClock(DAY, () => fixture(async (fx) => {
  fx.db.household_members.push({ household_id: "house-trip", user_id: "user-wifi", role: "viewer", created_at: `${DAY}T01:00:00Z` });
  fx.db.transactions = fx.db.transactions.filter((r) => r.household_id !== "house-trip");
  const html = (await page(fx, "/app?household_id=house-trip", { cookie: await fx.cookieFor("user-wifi") })).html;
  t.ok(!html.includes('href="#add">기록하러 가기') && html.includes("단톡방에서 말로 남긴 기록이 여기에 보여요"), "W12 보통 로그인 조회 전용의 빈 가계부도 ‘기록하러 가기’ 를 두지 않는다");
  const ownerSettle = await page(fx, `/settlement-summary?household_id=${HH}&month=2026-07`);
  t.ok(ownerSettle.html.includes("<span>송금 제안</span>") && !ownerSettle.html.includes("최소 송금 제안"), "W12 정산 화면 지표 이름은 ‘송금 제안’ 이다(짝짓기는 그대로)");
}));
t.ok(!read("src/modules/my/reports-premium.js").includes("최소 송금 제안") && !read("src/modules/features/settlement-ops-pages.js").includes("최소 송금 제안"), "W12 화면 글에 ‘최소 송금 제안’ 이 남지 않았다");

t.done();
