// V22.9.164 서버·웹 결함 고침(외부 검토 2026-12-07 — W 갈래 W1~W12) 검사. 오프라인 픽스처(lib-audit + qa-fixture)만 — DB·네트워크 없음.
// 앱 요청 단위로 응답·저장 행·쿠키·DB 호출을 본다(W1 방 연결 1,000줄 상한, W2 1:1 별칭 확인의 전역 잠금, W3 결제수단만 다른 정기 규칙,
// W4 날짜 칸 끝 경계, W5 일정·정기 금액의 다른 돈 단위, W6 쿠키 안내·소비몬 쿠키, W7 키워드·예산 링크, W8 정기 카드 문구, W9 /reports 순지출,
// W10 로그아웃 쿠키, W11 백업 왕복(조회 전용 지출자·2029년 날짜), W12 방 보기·빈 가계부·송금 제안 낱말).
// Codex 처음 검토 고침(W-R1~W-R11·T-R4~T-R7)도 여기서 본다: W-R1 별칭 기억 10분·호환 키 기록의 사람·가계부, W-R2 /reports 부호 그대로(= /annual),
// W-R3 가져오기 날짜 칸 전체 꼴, W-R4 방별 줄 열쇠 100개씩·읽지 못함 알림, W-R6 관리 목록의 다 읽지 못함, W-R8 일정 금액 안내, W-R9 쿠키 안내 12시간,
// W-R10 방 전용 보기의 로그인 뒤 돌아갈 화면(rv_back), W-R11 백업 먼 해 날짜의 정확한 칸, T-R5 열쇠 순서 맨 끝 방, T-R7 리포트 링크를 끝까지 따라감.
// Codex 재검토 고침도 여기서 본다: W-R2 연결 환불 차감 한도 = 부호 포함 지출 합(홈과 같은 값, 연결 환불 켬·끔), W-R3 바탕이 읽던 시각 꼴 셋(소수 초 1~9자리·
// ‘날짜(요일)시각’·괄호 시간대), W-R4 옛 맵 읽기 실패와 빈 값을 가름·시작 안내의 ‘읽지 못함’, W-R11 원래 칸으로 보는 먼 해 예외(뒤 BOM·겹 BOM),
// 날짜 열 없는 줄의 넘친 날짜(2026-12-021), T-R4 별칭을 지운 뒤 9분 장면을 마지막 요청까지.
// 실행: node validation/validate-v229164-server-fixes.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import fs from "node:fs";
import { createHash } from "node:crypto";
import { app, BASE, fixture, counter, withClock, page, post, intercept } from "./lib-audit-v22934.mjs";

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
const BOM = String.fromCharCode(0xfeff);

// maxUrl: 주소가 이보다 길면 414(운영 앞단의 주소 길이 상한 흉내), fail(url): 참이면 그 저장소 요청을 500 으로 돌려준다(읽기 실패 흉내).
async function traced(task, { maxUrl = 0, fail = null } = {}) {
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(typeof input === "string" ? input : input.url);
    if (url.startsWith(SUPA)) {
      calls.push({ method: String(init.method || "GET").toUpperCase(), path: decodeURIComponent(url.slice(SUPA.length)), body: typeof init.body === "string" ? init.body : "", length: url.length });
      if (maxUrl && url.length > maxUrl) return new Response("URI Too Long", { status: 414 });
      if (fail && fail(url)) return new Response(JSON.stringify({ message: "qa read failure" }), { status: 500, headers: { "content-type": "application/json" } });
    }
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
  // Codex 처음 검토 W-R4: 방별 줄을 읽지 못하면 옛 맵만으로 연결을 정하지 않는다 — ‘없어요’ 대신 읽지 못했다고 알리고, 옛 맵의 방(낡은 것·옛 맵만의 것)을 보이지 않는다.
  const failed = await traced(() => page(fx, `/my/groups?household_id=${HH}`), { fail: (url) => url.includes("kakao_group_link_v2254") });
  t.eq(failed.value.status, 200, "W-R4 방별 줄 읽기가 실패해도 /my/groups 는 열린다");
  t.ok(failed.value.html.includes("단톡방 연결을 읽지 못했어요") && !failed.value.html.includes("아직 연결된 단톡방이 없어요"), "W-R4 방별 줄을 읽지 못하면 ‘아직 없어요’ 대신 읽지 못했다고 알린다");
  t.ok(!failed.value.html.includes("옛맵낡은방") && !failed.value.html.includes("옛맵만방") && !failed.value.html.includes("다른집으로옮김"), "W-R4 방별 줄을 확인하지 못하면 옛 맵만으로 방 연결을 보이지 않는다");
}));

// Codex 처음 검토 W-R4: 옛 맵에 이 가계부로 적힌 방이 많아도(400곳) 그 방들의 줄 열쇠를 100개씩 나눠 읽는다 — 한 주소에 다 넣으면 20,000자를 넘어
// 주소 길이 상한(414)에 걸렸고, 그때 옛 맵만으로 연결을 정해 다른 가계부로 옮긴 방까지 이 가계부에 보였다.
const LEGACY_ROOMS = 400;
function seedLegacyHere(fx) {
  const legacy = {};
  for (let i = 0; i < LEGACY_ROOMS; i += 1) legacy[`room-v229164-${String(i).padStart(5, "0")}`] = { household_id: HH, household_name: `방${i}`, invite_code: `C${i}`, linked_by: "user-bin", linked_at: "2026-10-01T00:00:00.000Z" };
  fx.db.accountbook_settings.push({ id: "gl-v229164-legacy-400", key: "kakao_group_links", value: JSON.stringify(legacy), created_at: "2026-10-01T00:00:00.000Z" });
}
const hereTargets = () => ({ ...Object.fromEntries(Array.from({ length: LEGACY_ROOMS }, (_, i) => [i, { household_id: HH, household_name: `방${i}`, linked_by: "user-bin" }])), 5: { household_id: "hh-other", household_name: "다른집으로옮김", linked_by: "user-bin" } });
const shownRooms = (html) => (html.match(/방 구분 번호 <em>/g) || []).length;
await withClock("2026-12-07", () => fixture(async (fx) => {
  fx.db.__max_rows = 1000;
  seedRooms(fx, hereTargets());
  seedLegacyHere(fx);
  const groups = await traced(() => page(fx, `/my/groups?household_id=${HH}`), { maxUrl: 16384 });
  const reads = itemCalls(groups.calls);
  t.eq(groups.value.status, 200, "W-R4 옛 맵에 방 400곳이 있어도 /my/groups 가 열린다");
  t.ok(reads.length === 4 && reads.every((c) => c.length <= 8000), `W-R4 옛 맵의 이 가계부 방 400곳의 줄은 100개씩 네 번에 나눠 읽는다(주소 ${reads.map((c) => c.length).join("·")}자)`);
  t.ok(!groups.value.html.includes("다른집으로옮김") && !groups.value.html.includes("다 읽지 못") && !groups.value.html.includes("읽지 못했어요"), "W-R4 다른 가계부로 옮긴 방은 보이지 않고, 끝까지 읽었으니 알림도 없다");
  t.eq(shownRooms(groups.value.html), LEGACY_ROOMS - 1, "W-R4 이 가계부의 방 399곳이 모두 보인다");
  // 둘째 나눔부터 읽지 못하면: 첫 읽기(값에 이 가계부 번호가 든 줄)로 확인한 방만 보이고, 다 읽지 못했다고 함께 알린다.
  // (쪽 읽기는 주소의 질의를 다시 적어(URLSearchParams) 괄호·따옴표가 %28·%22 로 나간다 — 풀어 본다.)
  const partial = await traced(() => page(fx, `/my/groups?household_id=${HH}`), { fail: (url) => { const plain = decodeURIComponent(url); return plain.includes("kakao_group_link_v2254") && plain.includes("&key=in.("); } });
  t.ok(partial.value.status === 200 && partial.value.html.includes("단톡방 연결을 다 읽지 못해 확인한 방만 보여요"), "W-R4 나눠 읽기 중간에 실패하면 확인한 방만 보인다고 알린다");
  t.ok(shownRooms(partial.value.html) === LEGACY_ROOMS - 1 && !partial.value.html.includes("다른집으로옮김"), `W-R4 그때도 확인한 방만 보인다(${shownRooms(partial.value.html)}곳, 옮긴 방 없음)`);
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

// Codex 재검토 W-R4: 옛 통합 맵 읽기 실패와 ‘정상 빈 값’ 을 가른다 — 옛 맵만 실패하면 확인한 방별 줄의 방은 보이고 다 읽지 못했다고 알린다(/my/groups·관리 목록).
// 시작 안내는 확인한 방이 없고 다 읽지 못했으면 ‘단톡방 연결’ 에 ✓ 를 달지 않되 /my/groups 와 같은 글로 읽지 못했다고 알린다(방별 줄만 실패해도 같다).
// 장면: A 옛 맵만 실패(방별 줄 방 P + 옛 맵에만 방 L) · A2 옛 맵만 실패(옛 맵에만 방 L — Codex) · B 방별 줄만 실패(옛 맵에 방 L — Codex) · C 둘 다 성공·빈 값 · D 둘 다 성공(P + L).
const LEGACY_FAIL = (url) => url.includes("key=eq.kakao_group_links") && !url.includes("kakao_group_link_v2254");
const ITEM_FAIL = (url) => url.includes("kakao_group_link_v2254");
const W4_NAMES = { P: "방별줄방P", L: "옛맵만방L" };
async function linkScene({ legacy = null, items = [], fail = null } = {}) {
  return withClock("2026-12-07", () => fixture(async (fx) => {
    const key = (k) => `room-v229164-r2-${k}`;
    const item = (k) => ({ group_key: key(k), household_id: HH, household_name: W4_NAMES[k], invite_code: `R2${k}`, linked_by: "user-bin", linked_at: "2026-11-20T00:00:00.000Z" });
    if (legacy) fx.db.accountbook_settings.push({ id: "gl-v229164-r2-legacy", key: "kakao_group_links", value: JSON.stringify(Object.fromEntries(legacy.map((k) => [key(k), item(k)]))), created_at: "2026-10-01T00:00:00.000Z" });
    for (const k of items) fx.db.accountbook_settings.push({ id: `gl-v229164-r2-${k}`, key: GL.kakaoGroupLinkItemSettingsKey(key(k)), value: JSON.stringify(item(k)), created_at: "2026-11-20T00:00:00.000Z" });
    const shown = (html) => Object.entries(W4_NAMES).filter(([, name]) => html.includes(name)).map(([k]) => k).join("");
    const groups = await traced(() => page(fx, `/my/groups?household_id=${HH}`), { fail });
    const guide = await traced(() => page(fx, `/start-guide?household_id=${HH}`), { fail });
    fx.env.ADMIN_PASSWORD = "v229164-admin-password";
    fx.env.ADMIN_SESSION_SECRET = "v229164-admin-session-secret";
    const login = await post(fx, "/login", { password: fx.env.ADMIN_PASSWORD }, { cookie: "" });
    const adminCookie = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
    const admin = await traced(() => page(fx, "/kakao-group-links", { cookie: adminCookie }), { fail });
    const g = text(groups.value.html), s = text(guide.value.html), a = text(admin.value.html);
    return {
      groups: { status: groups.value.status, shown: shown(groups.value.html), partial: g.includes("단톡방 연결을 다 읽지 못해 확인한 방만 보여요"), unread: g.includes("단톡방 연결을 읽지 못했어요"), none: g.includes("아직 연결된 단톡방이 없어요"), calls: groupLinkCalls(groups.calls).length },
      guide: { status: guide.value.status, done: s.includes("✓ 단톡방 연결"), unknown: guide.value.html.includes("data-start-group-unknown") && s.includes("단톡방 연결을 읽지 못했어요. 잠시 뒤 이 화면을 다시 열어 주세요."), calls: groupLinkCalls(guide.calls).length },
      admin: { status: admin.value.status, shown: shown(admin.value.html), unread: a.includes("그룹방 연결을 읽지 못했습니다"), partial: a.includes("연결 목록을 다 읽지 못했습니다"), none: a.includes("저장된 그룹방 연결이 아직 없습니다") },
    };
  }));
}
{
  const A = await linkScene({ legacy: ["P", "L"], items: ["P"], fail: LEGACY_FAIL });
  t.ok(A.groups.status === 200 && A.groups.shown === "P" && A.groups.partial && !A.groups.unread && !A.groups.none, `W-R4 옛 맵만 읽지 못하면 /my/groups 는 확인한 방(P)을 보이고 ‘다 읽지 못해 확인한 방만’ 을 알린다(예전에는 알림 없이 L 이 빠짐, 보인 방 ${A.groups.shown || "-"})`);
  t.ok(A.guide.status === 200 && A.guide.done && !A.guide.unknown, "W-R4 그때 시작 안내는 확인한 방이 있으니 ‘✓ 단톡방 연결’ 그대로이고 읽지 못함 글이 없다");
  t.ok(A.admin.status === 200 && A.admin.shown === "P" && A.admin.partial && !A.admin.none, `W-R4 그때 관리 목록도 확인한 방(P)을 보이고 다 읽지 못했다고 알린다(보인 방 ${A.admin.shown || "-"})`);
  const A2 = await linkScene({ legacy: ["L"], items: [], fail: LEGACY_FAIL });
  t.ok(A2.groups.status === 200 && A2.groups.unread && !A2.groups.none && A2.groups.shown === "", "W-R4 옛 맵만 읽지 못했고 확인한 방이 없으면 /my/groups 는 ‘아직 연결된 단톡방이 없어요’ 대신 읽지 못했다고 알린다(Codex 장면)");
  t.ok(A2.guide.status === 200 && !A2.guide.done && A2.guide.unknown, "W-R4 그때 시작 안내는 ✓ 를 달지 않고 /my/groups 와 같은 글로 읽지 못했다고 알린다");
  t.ok(A2.admin.status === 200 && A2.admin.unread && !A2.admin.none, "W-R4 그때 관리 목록은 ‘저장된 그룹방 연결이 아직 없습니다’ 대신 읽지 못했다고 알린다");
  const B = await linkScene({ legacy: ["L"], items: [], fail: ITEM_FAIL });
  t.ok(B.groups.status === 200 && B.groups.unread && !B.groups.none, "W-R4 방별 줄만 읽지 못해도 /my/groups 는 읽지 못했다고 알린다");
  t.ok(B.guide.status === 200 && !B.guide.done && B.guide.unknown, "W-R4 a 방별 줄을 읽지 못하면 시작 안내가 ‘단톡방 연결’ 을 안 한 것으로 단정하지 않고 읽지 못했다고 알린다(Codex 장면 — 예전에는 알림 없이 ✓ 만 빠짐)");
  t.ok(B.admin.status === 200 && B.admin.unread && !B.admin.none, "W-R4 그때 관리 목록도 읽지 못했다고 알린다");
  const C = await linkScene({});
  t.ok(C.groups.status === 200 && C.groups.none && !C.groups.unread && !C.groups.partial && C.groups.shown === "", "W-R4 둘 다 읽었고 연결이 없으면 /my/groups 는 예전처럼 ‘아직 연결된 단톡방이 없어요’ 다");
  t.ok(C.guide.status === 200 && !C.guide.done && !C.guide.unknown, "W-R4 그때 시작 안내는 예전처럼 ✓ 없이, 읽지 못함 글도 없다");
  t.ok(C.admin.status === 200 && C.admin.none && !C.admin.unread && !C.admin.partial, "W-R4 그때 관리 목록은 예전처럼 ‘저장된 그룹방 연결이 아직 없습니다’ 다");
  const D = await linkScene({ legacy: ["P", "L"], items: ["P"] });
  t.ok(D.groups.status === 200 && D.groups.shown === "PL" && !D.groups.partial && !D.groups.unread && !D.groups.none, `W-R4 둘 다 읽으면 /my/groups 는 예전처럼 방별 줄의 방과 옛 맵에만 있는 방을 모두 보이고 알림이 없다(보인 방 ${D.groups.shown || "-"})`);
  t.ok(D.guide.status === 200 && D.guide.done && !D.guide.unknown, "W-R4 그때 시작 안내는 예전처럼 ‘✓ 단톡방 연결’ 이다");
  t.ok(D.admin.status === 200 && D.admin.shown === "PL" && !D.admin.partial && !D.admin.unread && !D.admin.none, `W-R4 그때 관리 목록도 예전처럼 두 방을 보이고 알림이 없다(보인 방 ${D.admin.shown || "-"})`);
  const scenes = [A, A2, B, C, D];
  t.ok(scenes.every((s) => s.groups.calls <= 2 && s.guide.calls <= 2), `W-R4 다섯 장면 모두 /my/groups·시작 안내의 연결 읽기는 두 번 이하다(옛 맵 + 방별 줄 — ${scenes.map((s) => `${s.groups.calls}/${s.guide.calls}`).join(" · ")})`);
}

// 관리 목록: 쪽마다 끝까지 읽는다.
// Codex 처음 검토 T-R5: 읽는 순서는 방 번호가 아니라 줄 열쇠(해시) 순서라, ‘2,400번째로 만든 방’ 이 첫 쪽에 들 수 있었다 — 열쇠 순서로 맨 끝인 방을 고르고,
// 방 2,400곳이 모두 한 줄씩 있는지도 센다.
const lastByKey = Array.from({ length: ROOMS }, (_, i) => [i, GL.kakaoGroupLinkItemSettingsKey(`room-v229164-${String(i).padStart(5, "0")}`)])
  .sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)).at(-1)[0];
const adminRows = (html) => (html.match(/<tr><td><code>/g) || []).length;
await withClock("2026-12-07", () => fixture(async (fx) => {
  fx.db.__max_rows = 1000;
  seedRooms(fx, { [lastByKey]: { household_id: HH, household_name: "마지막방", linked_by: "user-bin" } });
  fx.env.ADMIN_PASSWORD = "v229164-admin-password";
  fx.env.ADMIN_SESSION_SECRET = "v229164-admin-session-secret";
  const login = await post(fx, "/login", { password: fx.env.ADMIN_PASSWORD }, { cookie: "" });
  const adminCookie = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  t.ok(!!adminCookie, "W1 관리자 세션을 얻었다");
  const list = await traced(() => page(fx, "/kakao-group-links", { cookie: adminCookie }));
  t.eq(list.value.status, 200, "W1 관리 목록이 열린다");
  t.ok(list.value.html.includes("마지막방"), `W1 관리 목록이 줄 열쇠 순서로 맨 끝인 방(${lastByKey}번)까지 보인다`);
  t.eq(adminRows(list.value.html), ROOMS, "W1 관리 목록에 방 2,400곳이 모두 한 줄씩 있다");
  t.ok(itemCalls(list.calls).length >= 3 && itemCalls(list.calls).every((c) => c.path.includes("order=key.asc")), `W1 관리 목록은 key 순서로 쪽마다 읽는다(${itemCalls(list.calls).length}쪽)`);
  t.ok(!list.value.html.includes("다 읽지 못했습니다"), "W-R6 끝까지 읽은 관리 목록에는 ‘다 읽지 못함’ 알림이 없다");
  // Codex 처음 검토 W-R6: 쪽 읽기가 실패하면 읽은 데까지 보이고 ‘다 읽지 못함’ 을 알린다(예전에는 예외가 읽은 쪽까지 버려 ‘아직 없습니다’ 였다).
  const cut = await traced(() => page(fx, "/kakao-group-links", { cookie: adminCookie }), { fail: (url) => url.includes("kakao_group_link_v2254") && url.includes("offset=2000") });
  t.eq(cut.value.status, 200, "W-R6 쪽 읽기가 실패해도 관리 목록이 열린다");
  t.ok(cut.value.html.includes("연결 목록을 다 읽지 못했습니다") && !cut.value.html.includes("저장된 그룹방 연결이 아직 없습니다"), "W-R6 다 읽지 못하면 ‘아직 없습니다’ 대신 다 읽지 못했다고 알린다");
  t.eq(adminRows(cut.value.html), 2000, "W-R6 읽은 데까지(2,000곳)는 보인다");
  // 요청 하나의 DB 호출 상한: 닿기 전(한 번 남김)에 멈추고 읽은 데까지 돌려준다 — 방 50,000곳(48쪽)에서 예외로 모두 버리던 길.
  const budget = { used: 47, limit: 50 };
  const limited = await GL.fetchKakaoGroupLinkMap({ ...fx.env, __AB_DB_BUDGET: budget });
  t.ok(limited.incomplete === true && Object.keys(limited).length === 1000 && budget.used === 49, `W-R6 DB 호출 상한 앞에서 멈추고 읽은 데까지 돌려준다(${Object.keys(limited).length}곳, 호출 ${budget.used}/50)`);
  const roomy = { used: 0, limit: 50 };
  const whole = await GL.fetchKakaoGroupLinkMap({ ...fx.env, __AB_DB_BUDGET: roomy });
  t.ok(whole.incomplete !== true && Object.keys(whole).length === ROOMS, `W-R6 호출 몫이 넉넉하면 끝까지 읽고 incomplete 를 달지 않는다(${Object.keys(whole).length}곳)`);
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
  // Codex 처음 검토 W-R1·T-R4: 이 기억은 10분이다(앱 별칭의 24시간 칸과 따로). 표에서 별칭이 빠지면(운영 코드에는 그런 길이 없다 — 표를 손으로 고친 때만)
  // 기억하는 10분 동안은 다시 잇지 않고, 10분이 지나거나 새 isolate 면 다시 잇는다. 다시 이은 뒤에는 다른 봇 키(호환 키)로 같은 plusfriendUserKey 만
  // 보내도 같은 사람·같은 가계부에 저장된다. 기억의 나이는 실제 시계(Date.now)로 재므로 기억 칸의 at 을 당겨 만든다(고정 시계는 날짜 해석에만 쓰인다).
  const memory = () => globalThis.__AB_KAKAO_IDENTITY_WORK_DONE.get(`identity-alias\n${pfAlias}`);
  t.ok(memory()?.kind === "alias" && memory()?.userId === String(uid), "W-R1 확인한 별칭의 기억 칸은 kind ‘alias’ 이고 이 사용자다");
  const ageMemory = (ms) => { for (const value of globalThis.__AB_KAKAO_IDENTITY_WORK_DONE.values()) value.at -= ms; };
  const dropAlias = () => { const r = fx.db.accountbook_settings.find((x) => x.key === "user_identity_links"); const v = JSON.parse(r.value); delete v[pfAlias]; r.value = JSON.stringify(v); };
  const myHousehold = fx.db.transactions.find((r) => r.user_id === uid)?.household_id;
  const sayAdded = async (utterance, opts) => { const before = new Set(fx.db.transactions.map((r) => String(r.id))); const reply = await say(fx, utterance, opts); return { reply, added: fx.db.transactions.filter((r) => !before.has(String(r.id))) }; };
  dropAlias();
  ageMemory(9 * 60_000);
  const within = await traced(() => say(fx, "과자 1000원", { user: me, plusfriend }));
  t.ok(lockClaims(within.calls) === 0 && !identityLinks(fx)[pfAlias], "W-R1 기억이 10분 안이면 빠진 별칭을 다시 잇지 않는다(문서화한 한계 — 최대 10분)");
  ageMemory(60_000 + 1_000);
  const after = await traced(() => say(fx, "우유 2000원", { user: me, plusfriend }));
  t.ok(lockClaims(after.calls) >= 1 && identityLinks(fx)[pfAlias]?.user_id === uid, "W-R1 기억이 10분을 넘기면 빠진 별칭을 다시 잇는다(예전에는 24시간)");
  const compatAfter = await sayAdded("사과 3000원", { user: hex("w2-pf-compat-1"), plusfriend });
  t.ok(compatAfter.added.length === 1 && compatAfter.added[0].user_id === uid && compatAfter.added[0].household_id === myHousehold, `W-R1 10분 뒤 다시 이은 다음 호환 키 기록은 같은 사람·같은 가계부에 저장된다(${compatAfter.added[0]?.user_id === uid ? "같은 사람" : "다른 사람"})`);
  // 다른 사용자로 기억된 별칭은 쓰지 않는다.
  globalThis.__AB_KAKAO_IDENTITY_WORK_DONE.set(`identity-alias\n${pfAlias}`, { userId: "someone-else", at: Date.now(), kind: "alias" });
  const fifth = await traced(() => say(fx, "간식 2000원", { user: me, plusfriend }));
  t.eq(idReads(fifth.calls), 1, "W2 다른 사용자로 기억된 별칭은 다시 확인한다");
  // 별칭이 빠졌으면(바꿀 것이 있으면) 예전처럼 잠금 길이 다시 잇는다.
  const row = fx.db.accountbook_settings.find((r) => r.key === "user_identity_links");
  const links = JSON.parse(row.value); delete links[pfAlias]; row.value = JSON.stringify(links);
  globalThis.__AB_KAKAO_IDENTITY_WORK_DONE.clear();
  const sixth = await traced(() => say(fx, "빵 3000원", { user: me, plusfriend }));
  t.ok(lockClaims(sixth.calls) >= 1, "W2 연결이 빠진 별칭은 잠금 안에서 다시 잇는다");
  t.eq(identityLinks(fx)[pfAlias]?.user_id, uid, "W2 다시 이은 별칭의 주인이 같은 사용자다");
  const compatIsolate = await sayAdded("배 2500원", { user: hex("w2-pf-compat-2"), plusfriend });
  t.ok(compatIsolate.added.length === 1 && compatIsolate.added[0].user_id === uid && compatIsolate.added[0].household_id === myHousehold, "T-R4 새 isolate 에서 다시 이은 다음 호환 키 기록도 같은 사람·같은 가계부에 저장된다");
  resetKakao();
}));
// Codex 재검토 T-R4: 별칭을 지운 뒤 9분(기억 10분 안) 장면을 따로 픽스처에서 마지막 요청(호환 키 기록)까지 보낸다 — 누구의 어느 가계부로 가는가.
// 문서화한 한계: 식별 표를 손으로 고친 뒤 최대 10분 동안 그 isolate 는 빠진 별칭을 다시 잇지 않고, 그사이 호환 키만 보낸 말은 새 사용자의 새 개인 가계부로 간다.
// 그 별칭은 그 새 사용자에게 붙어 10분 뒤에도 호환 키 말은 그 사람에게 간다(운영 코드도 별칭이 빠진 사이 호환 키 말이 먼저 오면 같다 — 이 판은 그 사이가
// 최대 10분 길어질 수 있다). 본인의 두 키 말은 늘 본인·본인 가계부로 간다. 이보다 넓어지면(다른 기존 가계부·본인 가계부에 섞임) 여기서 떨어진다.
await withClock("2026-12-07", () => fixture(async (fx) => {
  resetKakao(); fx.env.KAKAO_SKILL_SECRET = SECRET;
  const me = hex("t-r4-nine-me"), other = hex("t-r4-nine-compat"), plusfriend = "pfV229164NineMin";
  const sayAdded = async (utterance, opts) => { const before = new Set(fx.db.transactions.map((r) => String(r.id))); const reply = await traced(() => say(fx, utterance, opts)); return { reply: reply.value, calls: reply.calls, added: fx.db.transactions.filter((r) => !before.has(String(r.id))) }; };
  const first = await sayAdded("점심 12000원", { user: me, plusfriend });
  const pfAlias = Object.keys(identityLinks(fx)).find((key) => key.startsWith("plusfriend_identity:"));
  const uid = identityLinks(fx)[pfAlias]?.user_id;
  const myHousehold = first.added[0]?.household_id;
  t.ok(first.added.length === 1 && first.added[0].user_id === uid && !!myHousehold, "T-R4 9분 장면: 두 키 첫 말이 본인의 개인 가계부에 저장된다");
  const usersBefore = new Set(fx.db.users.map((u) => String(u.id)));
  const householdsBefore = new Set(fx.db.households.map((h) => String(h.id)));
  const row = fx.db.accountbook_settings.find((r) => r.key === "user_identity_links");
  const value = JSON.parse(row.value); delete value[pfAlias]; row.value = JSON.stringify(value);
  for (const memo of globalThis.__AB_KAKAO_IDENTITY_WORK_DONE.values()) memo.at -= 9 * 60_000;
  const second = await sayAdded("커피 4500원", { user: me, plusfriend });
  t.ok(second.added.length === 1 && second.added[0].user_id === uid && second.added[0].household_id === myHousehold, "T-R4 9분 장면: 두 키 둘째 말은 본인·본인 가계부로 간다");
  t.ok(lockClaims(second.calls) === 0 && !identityLinks(fx)[pfAlias], "T-R4 9분 장면: 기억이 10분 안이라 빠진 별칭을 다시 잇지 않는다(문서화한 한계)");
  const compat = await sayAdded("사과 3000원", { user: other, plusfriend });
  const tx = compat.added[0];
  const newUsers = fx.db.users.filter((u) => !usersBefore.has(String(u.id))).map((u) => String(u.id));
  const ownerOfNew = fx.db.household_members.filter((m) => String(m.household_id) === String(tx?.household_id)).map((m) => `${m.user_id === tx?.user_id ? "기록한 사람" : "그 밖"}:${m.role}`);
  t.ok(compat.added.length === 1 && tx.user_id !== uid && newUsers.length === 1 && newUsers[0] === String(tx.user_id), `T-R4 9분 장면의 마지막 요청(호환 키 기록)은 새 사용자 한 명의 기록이 된다(새 사용자 ${newUsers.length}명)`);
  t.ok(!!tx && tx.household_id !== myHousehold && !householdsBefore.has(String(tx.household_id)) && ownerOfNew.join(",") === "기록한 사람:owner", `T-R4 그 기록은 그 새 사용자가 소유자인 새 개인 가계부에 있다 — 본인 가계부·다른 기존 가계부가 아니다(구성원 ${ownerOfNew.join(",") || "-"})`);
  t.eq(fx.db.transactions.filter((r) => r.household_id === myHousehold).length, 2, "T-R4 본인 가계부에는 본인의 두 말만 있다(호환 키 기록이 섞이지 않는다)");
  t.eq(identityLinks(fx)[pfAlias]?.user_id, tx?.user_id, "T-R4 (문서화한 한계의 결과) 그 plusfriend 별칭은 새 사용자에게 붙는다");
  for (const memo of globalThis.__AB_KAKAO_IDENTITY_WORK_DONE.values()) memo.at -= 60_000 + 1_000;
  const later = await sayAdded("우유 2000원", { user: me, plusfriend });
  t.ok(later.added.length === 1 && later.added[0].user_id === uid && later.added[0].household_id === myHousehold, "T-R4 10분이 지난 뒤에도 본인의 두 키 말은 본인·본인 가계부로 간다");
  const laterCompat = await sayAdded("배 2500원", { user: other, plusfriend });
  t.ok(laterCompat.added.length === 1 && laterCompat.added[0].user_id === tx?.user_id && laterCompat.added[0].household_id === tx?.household_id, "T-R4 (문서화한 한계의 결과) 10분 뒤의 호환 키 말은 그 새 사용자·새 가계부로 간다 — 운영 코드도 별칭이 빠진 사이 호환 키 말이 먼저 오면 같다");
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
// Codex 처음 검토 W-R3: 날짜 열의 값은 칸 전체가 날짜(+ 시각·요일)일 때만 날짜다 — 앞에 숫자가 더 있거나, 뒤에 다른 글자·두 번째 날짜가 붙은 칸은
// 날짜로 읽지 않고 확인 필요(invalid_date)로 보낸다. 은행·카드사 내보내기 날짜 꼴은 그대로 받는다(대조). 카카오 문장 속 날짜는 이 확인을 거치지 않는다(위).
// Codex 재검토 W-R3: 바탕이 읽던 시각 꼴 셋(소수 초 1~9자리, 괄호 요일 바로 뒤 시각, 괄호에 든 시간대)은 다시 받는다 — 칸 전체 꼴 확인은 그대로라
// 그 꼴 뒤에 다른 글자가 붙은 칸(‘…(목)14:30원’)은 여전히 확인 필요다.
const W4_BAD = ["12026-12-10", "2026-12-10원", "2026-12-10~2026-12-12", "2026-12-10 ~ 2026-12-12", "02026-12-10", "2026-12-10-2", "2026-12-10 결제", "26.12.10 ~ 26.12.12", "2026-12-10(목)14:30원"];
const W4_GOOD = [
  ["2026.12.10 14:23:05", "2026-12-10"], ["2026/12/10", "2026-12-10"], ["2026년 12월 10일 (목)", "2026-12-10"], ["2026. 12. 10. 오후 2:23:05", "2026-12-10"],
  ["2026-12-10T05:23:05Z", "2026-12-10"], ["2026.12.10(목)", "2026-12-10"], ["26.12.10 14:23", "2026-12-10"], ["12/10/2026", "2026-12-10"],
  ["2026-12-10 14:23:05 KST", "2026-12-10"], ["2026-12-10 2:23 PM", "2026-12-10"], ["2026-12-10 14:23:05 +0900", "2026-12-10"], ["12월 10일", "2026-12-10"], ["46000", "2025-12-09"],
];
const W4_CODEX = ["2026-12-10T10:00:00.1234567+09:00", "2026-12-10T10:00:00.123456789Z", "2026-12-10(목)14:30", "2026-12-10 14:23:05 (KST)"];
await withClock("2026-12-12", () => fixture(async (fx) => {
  const cells = [...W4_BAD, ...W4_GOOD.map(([cell]) => cell), ...W4_CODEX];
  const label = (i) => `칸${String(i).padStart(2, "0")}`;
  const csv = `날짜,구분,금액,내용\n${cells.map((cell, i) => `"${cell}",지출,${1000 + i},${label(i)}`).join("\n")}\n`;
  const { payload } = tokenPayload((await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-12", csv_text: csv, skip_duplicates: "1" })).text);
  const ready = new Map((payload?.ready || []).map((e) => [e.row.memo, e.row.transaction_date]));
  const invalid = (payload?.outcomes || []).filter((o) => o.reason_code === "invalid_date").map((o) => String(o.raw || ""));
  W4_BAD.forEach((cell, i) => t.ok(!ready.has(label(i)) && invalid.some((raw) => raw.endsWith(`,${label(i)}`)), `W-R3 날짜 칸 ‘${cell}’ 은 날짜로 읽지 않고 확인 필요(invalid_date)로 보낸다`));
  t.deepEq(W4_GOOD.map((_, j) => ready.get(label(W4_BAD.length + j)) || ""), W4_GOOD.map(([, date]) => date), "W-R3 은행·카드사 내보내기 날짜 꼴(시각·요일·시간대·두 자리 해·엑셀 일련번호)은 그대로 받는다");
  W4_CODEX.forEach((cell, j) => t.eq(ready.get(label(W4_BAD.length + W4_GOOD.length + j)) || "", "2026-12-10", `W-R3 바탕이 읽던 시각 꼴 ‘${cell}’ 은 다시 12월 10일로 받는다(Codex 재검토)`));
}));

// Codex 재검토(날짜 열 없는 줄): 날짜 열이 없는 표·머리줄 없는 자연어 줄에서 글 속 날짜의 일 자리 뒤에 숫자가 더 붙으면(2026-12-021) 앞 두 자리만
// 잘라 그 날로 읽지 않고 확인 필요(invalid_date)로 보낸다 — 오늘 날짜로 채우지도 않는다. 보통 날짜·‘어제’ 같은 말·날짜 없는 줄은 예전 그대로다.
await withClock("2026-12-12", () => fixture(async (fx) => {
  const rows = [["2026-12-021 가게", ""], ["2026-12-100 가게", ""], ["2026년 12월 021일 가게", ""], ["주문번호 2026-12-0213 택배", ""],
    ["2026-12-02 가게", "2026-12-02"], ["2026-12-21 가게", "2026-12-21"], ["2026.12.03 가게", "2026-12-03"], ["어제 주문번호 2026-12-0213 택배", "2026-12-11"], ["2026-12-02 1번 가게", "2026-12-02"]];
  const table = `내용,금액\n${rows.map(([memo], i) => `${memo},${1000 + i}`).join("\n")}\n`;
  const { payload } = tokenPayload((await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-12", csv_text: table, skip_duplicates: "1" })).text);
  const readyBy = new Map((payload?.ready || []).map((e) => [Number(e.row.amount), e.row.transaction_date]));
  const invalid = (payload?.outcomes || []).filter((o) => o.reason_code === "invalid_date").map((o) => String(o.raw || ""));
  rows.forEach(([memo, want], i) => {
    if (want) t.eq(readyBy.get(1000 + i) || "", want, `날짜 열 없는 표의 ‘${memo}’ 는 예전처럼 ${want} 로 읽는다`);
    else t.ok(!readyBy.has(1000 + i) && invalid.some((raw) => raw.includes(memo) && raw.includes(String(1000 + i))), `날짜 열 없는 표의 ‘${memo}’ 는 앞 두 자리만 잘라 읽지 않고 확인 필요(invalid_date)로 보낸다(Codex 재검토)`);
  });
  const natural = tokenPayload((await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-12", csv_text: "2026-12-021 가게 5000원\n", skip_duplicates: "1" })).text).payload;
  t.ok((natural?.ready || []).length === 0 && natural?.outcomes?.[0]?.reason_code === "invalid_date", `머리줄 없는 자연어 줄 ‘2026-12-021 가게 5000원’ 도 오늘 날짜로 채우지 않고 확인 필요(invalid_date)다 (${natural?.outcomes?.[0]?.reason_code || "-"})`);
  const today = tokenPayload((await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-12", csv_text: "가게 1000원\n", skip_duplicates: "1" })).text).payload;
  t.eq((today?.ready || []).map((e) => e.row.transaction_date).join(","), "2026-12-12", "날짜 없는 자연어 줄은 예전처럼 오늘 날짜로 채운다(경고와 함께)");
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
  // Codex 처음 검토 W-R8: 안내의 ‘소수점은 받지 않아요’ 는 사실과 달랐다(1.5만원 = 15,000원은 받는다). 받는 꼴과 받지 않는 꼴을 사실대로 적는다 — 읽기는 그대로.
  const notice = text(shown.html);
  t.ok(notice.includes("일정 금액은 원 단위 숫자로 넣어 주세요(예: 850000 · 850,000원 · 85만원 · 1.5만원)") && notice.includes("원으로 딱 떨어지지 않는 금액(100.5원)과 달러·유로 같은 다른 돈 단위는 받지 않아요") && !notice.includes("소수점은 받지 않아요"), "W-R8 /reserve-plans 안내가 받는 꼴(1.5만원)과 받지 않는 꼴(100.5원·다른 돈 단위)을 사실대로 적는다");
  const decimalOk = await post(fx, "/admin/reserve-plan/create", { household_id: HH, month: "2026-12", name: "모임 회비", amount: "1.5만원", type: "expense", recurrence: "annual", due_month_1: "3", due_day: "10" });
  t.ok(!decimalOk.decoded.includes("err=") && plans().find((p) => p.name === "모임 회비")?.amount === 15000, `W-R8 안내대로 ‘1.5만원’ 일정은 15,000원으로 저장된다 (${decimalOk.decoded})`);
  const before100 = JSON.stringify(plans());
  const decimalBad = await post(fx, "/admin/reserve-plan/create", { household_id: HH, month: "2026-12", name: "잔돈", amount: "100.5원", type: "expense", recurrence: "annual", due_month_1: "4", due_day: "10" });
  t.ok(decimalBad.decoded.includes("err=reserve_amount_invalid") && JSON.stringify(plans()) === before100, "W-R8 안내대로 ‘100.5원’ 은 받지 않고 저장하지 않는다");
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
  // Codex 처음 검토 W-R9: ab_user 는 방 전용 보기로 열면 12시간이다(쿠키 수명 자체는 아래 W-R10 장면에서 43200초로 본다).
  t.ok(sixth.includes("ab_user: 로그인 유지(세션), 14일(카카오톡 단톡방 단추로 연 방 전용 보기는 12시간)"), "W-R9 쿠키 안내의 ab_user 줄에 방 전용 보기의 12시간이 적혀 있다");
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
  add("w9-e6", "2025-06-04", "expense", 8000, "점심");
  // Codex 처음 검토 W-R2·T-R6: /reports 의 지출 합은 /annual 처럼 부호 그대로다 — 앞 고침의 0 바닥을 뺐다(0 바닥은 연결한 환불 차감에만). 음수 달(5월)과
  // 그다음 달(6월)의 증감까지 같은 행으로 /annual 과 견준다. 숫자 앞 빼기표(- 또는 −)까지 읽는다(예전 읽기는 부호를 버렸다).
  const reportText = async (ym) => text((await page(fx, `/reports?month=${ym}&household_id=${HH}`)).html);
  const spentOf = (body) => Number(((body.match(/기간 요약 지출 \d{4}년 \d+월 · [^0-9−-]*?([−-]?[\d,]+) 원/) || [, "NaN"])[1]).replace(/,/g, "").replace("−", "-"));
  const spent = async (ym) => spentOf(await reportText(ym));
  t.eq(await spent("2025-03"), 38000, "W9 /reports 3월 지출은 옛 음수 지출을 뺀 순지출(50,000 − 12,000)이다");
  t.eq(await spent("2025-04"), 30000, "W9 /reports 4월 지출은 그대로다");
  const annual = text((await page(fx, `/annual?year=2025&household_id=${HH}`)).html);
  const annualMonth = (m) => Number(((annual.match(new RegExp(`${m}월 (-?[\\d,]+)원 (-?[\\d,]+)원`)) || [, "", "NaN"])[2]).replace(/,/g, ""));
  t.eq((annual.match(/3월 [\d,]+원 ([\d,]+)원/) || [, ""])[1], "38,000", "W9 /annual 3월 지출과 같다");
  const may = await reportText("2025-05");
  t.eq(spentOf(may), -7000, "W-R2 /reports 5월 지출은 부호 그대로 5,000 − 12,000 = −7,000원이다(예전 0 바닥 없음)");
  t.eq(spentOf(may), annualMonth(5), `T-R6 같은 행으로 /reports 5월(음수) = /annual 5월 (${annualMonth(5)})`);
  const june = await reportText("2025-06");
  t.eq(spentOf(june), annualMonth(6), "T-R6 /reports 6월 = /annual 6월");
  t.ok(/지난달 (?:전체|같은 기간)\S{0,3}보다 15,000원 더 썼어요/.test(june), `W-R2 6월 증감은 앞달 −7,000원에서 15,000원 더다(예전 0 바닥이면 8,000원) (${(june.match(/지난달[^.]{0,40}썼어요/) || [""])[0]})`);
}));

// Codex 재검토 W-R2: 연결한 환불 차감(M-7)의 한도도 옛 음수 지출을 더한 부호 포함 지출 합이다(이번·앞 기간) — 홈과 같은 값이고, 0 바닥은 차감 한도에만.
// 2월 = 30,000 + 옛 음수 −10,000 + 연결 환불 25,000 / 3월(Codex) = 10,000 + 옛 음수 −8,000 + 연결 환불 5,000 / 5월 = 5,000 + (−12,000) / 6월 = 8,000.
// 연결 환불을 켠 가계부(REFUND_LINKS_ENABLED=1 + 연결 줄)와 끈 가계부(같은 행) 둘 다 — 끈 가계부는 /annual 과도 같다.
const W2R_ROWS = [
  ["w2r-f1", "2025-02-03", "expense", 30000, "장보기"], ["w2r-f2", "2025-02-10", "expense", -10000, "옛 환불 음수 2월"], ["w2r-f3", "2025-02-12", "income", 25000, "장보기 환불"],
  ["w2r-e1", "2025-03-03", "expense", 10000, "마트"], ["w2r-e2", "2025-03-10", "expense", -8000, "옛 환불 음수"], ["w2r-r1", "2025-03-12", "income", 5000, "마트 환불"],
  ["w2r-m1", "2025-05-02", "expense", 5000, "간식"], ["w2r-m2", "2025-05-09", "expense", -12000, "옛 환불 음수 큼"], ["w2r-j1", "2025-06-04", "expense", 8000, "빵"],
];
const W2R_LINKS = [
  { id: "w2r-l0", household_id: HH, expense_id: "w2r-f1", refund_id: "w2r-f3", amount: 25000, created_by: "user-bin", created_at: "2025-02-12T01:00:00Z" },
  { id: "w2r-l1", household_id: HH, expense_id: "w2r-e1", refund_id: "w2r-r1", amount: 5000, created_by: "user-bin", created_at: "2025-03-12T01:00:00Z" },
];
const signed = (s) => (s == null ? NaN : Number(String(s).replace(/,/g, "").replace("−", "-")));
function readLivingReport(body) {
  return {
    spent: signed((body.match(/기간 요약 지출 \d{4}년 \d+월 · [^0-9−-]*?([−-]?[\d,]+) 원/) || [])[1]),
    income: signed((body.match(/수입 ([−-]?[\d,]+)원 기간 전체/) || [])[1]),
    applied: signed((body.match(/· 환불 차감 ([\d,]+)원 반영 비교 기준/) || [, "0"])[1]),
    delta: (body.match(/지난달 (?:전체|같은 기간)\S{0,3}보다 ([−-]?[\d,]+원 (?:더|덜)) 썼어요/) || [])[1] || (body.match(/지난달 전체 기록이 없어 비교하지 않아요|지난달과 같아요|지난달 전체와 같아요/) || ["?"])[0],
  };
}
function readHomeMonth(body, m) {
  // 홈 요약 칸은 지출이 0 보다 작으면 ‘돌아온 돈 N’ 으로 적는다(V22.9.76 D-15) — 여기서는 −N 으로 읽는다.
  const g = body.match(new RegExp(`${m}월 요약 홈 구성 (지출|돌아온 돈) ([−-]?[\\d,]+) 원 수입 ([−-]?[\\d,]+) 원`)) || [];
  const spent = signed(g[2]);
  return { spent: g[1] === "돌아온 돈" ? -spent : spent, income: signed(g[3]), applied: signed((body.match(/환불 차감 ([\d,]+)원 반영 리포트 보기/) || [, "0"])[1]) };
}
for (const linked of [true, false]) {
  await withClock("2026-12-07", () => fixture(async (fx) => {
    for (const [id, date, type, amount, memo] of W2R_ROWS) fx.db.transactions.push({ id, household_id: HH, user_id: "user-bin", transaction_date: date, type, amount, category: type === "income" ? "환급" : "식비", memo, payment_method: "현대카드", source: "web", raw_text: memo, created_at: `${date}T03:00:00Z` });
    let stop = () => {};
    if (linked) {
      fx.env.REFUND_LINKS_ENABLED = "1";
      fx.db.accountbook_refund_links = W2R_LINKS;
      const find = (id) => fx.db.transactions.find((r) => r.id === id) || null;
      const pick = (row, cols) => (row ? Object.fromEntries(cols.map((c) => [c, row[c] ?? null])) : null);
      stop = intercept(async ({ url, method }) => {
        if (url.pathname !== "/rest/v1/accountbook_refund_links" || method !== "GET" || !(url.searchParams.get("select") || "").includes("refund:transactions!")) return undefined;
        const range = url.searchParams.getAll("refund.transaction_date");
        const gte = range.find((v) => v.startsWith("gte."))?.slice(4) || "", lt = range.find((v) => v.startsWith("lt."))?.slice(3) || "";
        const body = W2R_LINKS.map((l) => ({ l, refund: find(l.refund_id), expense: find(l.expense_id) }))
          .filter(({ refund }) => refund && (!gte || refund.transaction_date >= gte) && (!lt || refund.transaction_date < lt))
          .map(({ l, refund, expense }) => ({ id: l.id, household_id: l.household_id, expense_id: l.expense_id, refund_id: l.refund_id, amount: l.amount, created_at: l.created_at,
            refund: pick(refund, ["id", "household_id", "user_id", "type", "amount", "category", "transaction_date"]), expense: pick(expense, ["id", "household_id", "user_id", "type", "amount", "category", "memo", "raw_text", "transaction_date"]) }));
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      });
    }
    try {
      const label = linked ? "연결 환불 켬" : "연결 환불 끔";
      const annual = text((await page(fx, `/annual?year=2025&household_id=${HH}`)).html);
      const annualMonth = (m) => signed((annual.match(new RegExp(`${m}월 (-?[\\d,]+)원 (-?[\\d,]+)원`)) || [])[2]);
      const months = {};
      for (const ym of ["2025-02", "2025-03", "2025-05", "2025-06"]) {
        const m = Number(ym.slice(5));
        months[m] = { report: readLivingReport(text((await page(fx, `/reports?month=${ym}&household_id=${HH}`)).html)), home: readHomeMonth(text((await page(fx, `/app?month=${ym}&household_id=${HH}`)).html), m), annual: annualMonth(m) };
      }
      const want = linked
        ? { 2: [0, 5000, 20000], 3: [0, 3000, 2000], 5: [-7000, 0, 0], 6: [8000, 0, 0] }
        : { 2: [20000, 25000, 0], 3: [2000, 5000, 0], 5: [-7000, 0, 0], 6: [8000, 0, 0] };
      for (const [m, [spent, income, applied]] of Object.entries(want)) {
        const { report, home } = months[m];
        t.deepEq([report.spent, report.income, report.applied], [spent, income, applied], `W-R2 ${label} ${m}월 /reports 지출·수입·환불 반영 = ${spent}·${income}·${applied}${linked && m === "3" ? "(Codex 장면 — 예전 바탕과 같음)" : ""}`);
        t.deepEq([home.spent, home.income, home.applied], [report.spent, report.income, report.applied], `W-R2 ${label} ${m}월 /reports 의 지출·수입·환불 반영이 홈(/app)과 같다`);
        if (!linked || m === "5" || m === "6") t.eq(report.spent, months[m].annual, `W-R2 ${label} ${m}월 /reports 지출 = /annual (${months[m].annual})`);
      }
      t.eq(months[3].report.delta, linked ? "지난달 전체와 같아요" : "18,000원 덜", `W-R2 ${label} 3월 증감은 앞달도 같은 규칙(부호 포함 지출 합 − 연결 환불 반영)으로 견준다`);
      t.eq(months[6].report.delta, "15,000원 더", `W-R2 ${label} 6월 증감은 앞달 −7,000원에서 15,000원 더다`);
    } finally { stop(); }
  }));
}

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
  const csv = (await exported.text()).replace(/^\ufeff/, "");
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
// Codex 처음 검토 W-R11: 앱 백업의 먼 해 예외는 칸의 실제 값이 정확한 YYYY-MM-DD 일 때만이다 — 맨 앞 BOM 하나와 짝이 맞는 바깥 따옴표만 벗긴다.
// 예전에는 한쪽에만 붙은 따옴표와 날짜 가운데의 U+FEFF 까지 지운 뒤 받았다.
await withClock("2026-12-07", () => fixture(async (fx) => {
  const cells = [["정확", "2099-12-30"], ["짝 따옴표", "'2099-12-29'"], ["앞 BOM", "\ufeff2099-12-28"], ["한쪽 따옴표", "'2099-12-27"], ["뒤쪽 따옴표", "2099-12-26'"], ["가운데 BOM", "2099-12-\ufeff25"]];
  const csv = `날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID\n${cells.map(([memo, date], i) => `${date},지출,${1000 + i},식비,${memo},,,web,`).join("\n")}\n`;
  const { payload } = tokenPayload((await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-12", csv_text: csv, skip_duplicates: "1" })).text);
  const ready = new Map((payload?.ready || []).map((e) => [e.row.memo, e.row.transaction_date]));
  t.deepEq(cells.map(([memo]) => ready.get(memo) || ""), ["2099-12-30", "2099-12-29", "2099-12-28", "", "", ""], "W-R11 앱 백업의 먼 해 날짜는 정확한 칸(짝 따옴표·맨 앞 BOM 만 벗김)만 받고, 한쪽 따옴표·가운데 BOM 은 받지 않는다");
}));
// Codex 재검토 W-R11: 먼 해 예외는 칸 읽기가 끝 공백을 벗기기 전의 원래 칸으로 본다 — 허용한 맨 앞 BOM 하나만 벗기므로 뒤 BOM·겹 BOM 은 확인 필요다
// (예전에는 칸 읽기의 trim 이 끝의 U+FEFF 를 지운 뒤 받았다). 쉼표 표(CSV — 큰따옴표 칸 포함)와 JSON 배열 두 길, 끝 빈칸은 그대로 받는다.
await withClock("2026-12-07", () => fixture(async (fx) => {
  const HEAD = ["날짜", "구분", "금액", "분류", "내용", "결제수단", "지출자", "출처", "기록ID"];
  const cells = [["앞 BOM 하나", `${BOM}2099-12-28`, "2099-12-28"], ["뒤 BOM", `2099-12-24${BOM}`, ""], ["앞 BOM 둘", `${BOM}${BOM}2099-12-23`, ""], ["앞 BOM 하나 + 뒤 BOM", `${BOM}2099-12-22${BOM}`, ""],
    ["앞 빈칸", " 2099-12-21", "2099-12-21"], ["뒤 빈칸", "2099-12-20 ", "2099-12-20"], ["앞 BOM + 짝 따옴표", `${BOM}'2099-12-19'`, "2099-12-19"], ["대조 올해 뒤 BOM", `2026-12-04${BOM}`, "2026-12-04"]];
  const csv = `${HEAD.join(",")}\n${cells.map(([memo, date], i) => `${date},지출,${1000 + i},식비,${memo},,,web,`).join("\n")}\n`;
  const json = JSON.stringify(cells.map(([memo, date], i) => Object.fromEntries(HEAD.map((h, j) => [h, [date, "지출", String(1000 + i), "식비", memo, "", "", "web", ""][j]]))));
  const quoted = [["따옴표 안 앞 BOM", `"${BOM}2099-12-18"`, "2099-12-18"], ["따옴표 안 뒤 BOM", `"2099-12-17${BOM}"`, ""], ["따옴표 안 앞 BOM 둘", `"${BOM}${BOM}2099-12-14"`, ""]];
  const csvQuoted = `${HEAD.join(",")}\n${quoted.map(([memo, cell], i) => `${cell},지출,${2000 + i},식비,${memo},,,web,`).join("\n")}\n`;
  for (const [kind, body, list] of [["CSV", csv, cells], ["JSON", json, cells], ["CSV 큰따옴표 칸", csvQuoted, quoted]]) {
    const { payload } = tokenPayload((await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: "2026-12", csv_text: body, skip_duplicates: "1" })).text);
    const ready = new Map((payload?.ready || []).map((e) => [e.row.memo, e.row.transaction_date]));
    t.deepEq(list.map(([memo]) => ready.get(memo) || ""), list.map(([, , want]) => want), `W-R11 ${kind}: 먼 해 날짜는 원래 칸에서 맨 앞 BOM 하나만 벗겨 보고, 뒤 BOM·겹 BOM 은 받지 않는다(끝 빈칸·올해 날짜는 그대로)`);
  }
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
  const cookies = setCookies(response);
  jar.take(cookies);
  return { status: response.status, location: response.headers.get("location") || "", html: await response.text(), cookies };
}
// 넘김을 끝까지 따라간다(마지막 주소·응답·지나며 받은 쿠키).
async function follow(fx, path, jar, hops = 6) {
  let at = path;
  let step = await go(fx, at, jar);
  const cookies = [...step.cookies];
  for (let hop = 0; hop < hops && step.status >= 300 && step.status < 400 && step.location; hop += 1) {
    at = step.location;
    step = await go(fx, at, jar);
    cookies.push(...step.cookies);
  }
  return { ...step, at, cookies };
}
const bandOf = (html) => (html.match(/<div class="abRoomViewBand"[\s\S]*?<\/div>/) || [""])[0];
const bandLoginReturn = (html) => {
  const href = ((bandOf(html).match(/<a[^>]*href="([^"]+)"[^>]*>[^<]*로그인/) || [, ""])[1]).replace(/&amp;/g, "&");
  return href ? new URL(href, BASE).searchParams.get("return_to") || "" : "";
};
// start: 단톡방에서 누른 웹 링크의 주소(카카오톡이 방 열기 값 botUserKey·appUserId·botGroupKey 를 붙인다). task 는 (홈 HTML, 가계부 번호, { fx, jar, at, cookies }).
async function roomViewScene(role, emptyLedger, task, { start = "/my" } = {}) {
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
    const tapped = new URL(start, BASE);
    tapped.searchParams.set("botUserKey", U_ALIAS); tapped.searchParams.set("appUserId", "1801267359"); tapped.searchParams.set("botGroupKey", ROOM);
    const step = await follow(fx, `${tapped.pathname}${tapped.search}`, jar, 4);
    const home = step.html.includes("homeSummary") || step.html.includes("homeOnboarding") ? step : await go(fx, `/app?household_id=${encodeURIComponent(household.id)}`, jar);
    await task(home.html, String(household.id), { fx, jar, at: step.at, cookies: step.cookies });
    resetKakao();
  }));
}
await roomViewScene("viewer", false, async (html, hid, { fx, jar }) => {
  t.ok(html.includes("방 전용 보기") || html.includes("data-ab-rv"), "W12 조회 전용 구성원의 방 전용 보기 홈이 열린다");
  const report = (html.match(/<a[^>]*href="([^"]*)"[^>]*>리포트 보기/) || [, ""])[1].replace(/&amp;/g, "&");
  t.ok(report.startsWith("/my/analysis?view=report"), `W12 조회 전용 방 보기의 ‘리포트 보기’ 는 열 수 있는 종합 리포트로 간다 (${report})`);
  // Codex 처음 검토 T-R7: 링크 머리만 보지 않고, 같은 방 전용 쿠키로 그 링크를 끝까지 따라가 마지막 화면과 가계부를 본다.
  const opened = await follow(fx, report, jar);
  const finalUrl = new URL(opened.at, BASE);
  const title = (opened.html.match(/<title>([^<]*)<\/title>/) || [, ""])[1];
  t.ok(opened.status === 200 && !finalUrl.searchParams.has("rv") && finalUrl.searchParams.get("household_id") === hid && opened.html.includes('id="abRoomViewBand"') && !opened.html.includes("방금 누른 화면은 로그인해야 열 수 있어요"),
    `T-R7 조회 전용 방 보기에서 ‘리포트 보기’ 를 같은 쿠키로 열면 그 방 가계부의 화면이 열린다(돌려보내지 않음 — ${opened.status} ${opened.at} ‘${title}’)`);
  t.ok(/분석/.test(title) && /<h1[^>]*>종합 리포트<\/h1>/.test(opened.html) && finalUrl.pathname === "/my/analysis" && finalUrl.searchParams.get("view") === "report", `T-R7 그 화면은 종합 리포트다(${finalUrl.pathname}?view=${finalUrl.searchParams.get("view")} · 제목 ‘${title}’)`);
});
// Codex 처음 검토 W-R10·W-R9: 방 전용 보기로 들어간 구성원이 단톡방 답의 [키워드 화면 열기](/my/settings?view=keywords)를 누르면 그 방 홈으로 돌아와 띠가
// 알리고, 띠의 [로그인] 은 로그인 뒤 누른 화면으로 돌아간다 — 같은 사람의 정식 로그인으로 그 주소를 따라가면 그 방 가계부의 키워드 화면이 열린다.
await roomViewScene("member", false, async (html, hid, { fx, jar, at, cookies }) => {
  const back = `/my/settings?view=keywords&household_id=${hid}`;
  t.eq(at, `/app?household_id=${hid}&rv=login&rv_back=${encodeURIComponent(back)}`, "W-R10 열 수 없는 화면은 그 방 홈으로 돌려보내며 누른 화면을 rv_back 으로 넘긴다");
  t.ok(bandOf(html).includes("방금 누른 화면은 로그인해야 열 수 있어요."), "W-R10 돌려보낸 홈의 띠가 까닭을 말한다");
  t.eq(bandLoginReturn(html), back, "W-R10 띠의 [로그인] 은 로그인 뒤 누른 화면으로 돌아간다(예전에는 이 방 홈 /my?room=)");
  for (const [who, uid] of [["구성원 본인", "user-wifi"], ["가계부 주인", fx.db.household_members.find((m) => m.household_id === hid && m.role === "owner")?.user_id]]) {
    const loggedIn = new Jar();
    loggedIn.take([`${String(await fx.cookieFor(uid)).split(";")[0]}; Path=/`]);
    const landed = await follow(fx, back, loggedIn);
    t.ok(landed.status === 200 && landed.at === `/keyword-guide?household_id=${hid}` && /<title>[^<]*키워드/.test(landed.html), `W-R10 정식 로그인 뒤(${who}) 그 방 가계부의 키워드 화면이 열린다 (${landed.status} ${landed.at})`);
  }
  // 꾸민 rv_back(다른 사이트·허용 밖 주소·로그아웃)은 쓰지 않고 예전처럼 이 방 홈으로 돌아온다. 돌려보내지 않은 띠(rv=login 없음)는 rv_back 을 보지 않는다.
  for (const crafted of ["//evil.example/x", "https://evil.example/x", "/admin/households", "/my/logout", "/my"]) {
    const shown = await go(fx, `/app?household_id=${hid}&rv=login&rv_back=${encodeURIComponent(crafted)}`, jar);
    t.eq(bandLoginReturn(shown.html), `/my?room=${hid}`, `W-R10 꾸민 rv_back ‘${crafted}’ 은 쓰지 않는다(이 방 홈으로)`);
  }
  const unbounced = await go(fx, `/app?household_id=${hid}&rv_back=${encodeURIComponent(back)}`, jar);
  t.eq(bandLoginReturn(unbounced.html), `/my?room=${hid}`, "W-R10 돌려보내지 않은 띠는 rv_back 을 보지 않는다");
  // W-R9: 방 전용 보기의 ab_user 수명 = 쿠키 안내의 12시간.
  const abUser = cookies.find((c) => c.startsWith("ab_user=") && !c.startsWith("ab_user=;")) || "";
  t.ok(/Max-Age=43200(?:;|$)/i.test(abUser), `W-R9 방 전용 보기로 받은 ab_user 는 12시간(43200초)이다 — 쿠키 안내와 같다 (${abUser.replace(/=[^;]+/, "=…").slice(0, 80)})`);
}, { start: "/my/settings?view=keywords" });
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
