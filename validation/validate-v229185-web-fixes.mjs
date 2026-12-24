// V22.9.185 웹·예약 실행·가계부 고르기 고침(12-24 전체 검토의 L 묶음)을 지킨다. 오프라인(픽스처 + app.fetch/app.scheduled, DB·바깥 요청 없음).
// L1 지운 가계부의 되살리기 자료·수정 창 / L3 자산 고치기 두 창 / L4 정산 복사 글 / L5 이번 달 몫을 넣지 않는 정기 항목의 안내 / L6 저장소가 모두를 거절한 말일 몫 /
// L7 고친 정기 항목의 지난달 화면 / L8 달이 바뀐 뒤 누른 정산 단추 / L9 카드 아닌 자산과 이름이 같은 결제수단·자산 목록을 못 읽음 / L10 빈칸만 다른 분류 이름의 예산 /
// L11 백업의 ‘일시불 (카드)’ / L14 가계부 고르기의 옛 번호 / L16 연결 질문을 닫는 글 / N16 웹 빠른 입력의 수입·지출 / F-27 정해 둔 챌린지를 읽지 못한 화면.
import { app, BASE, ctx, failure, fixture, formFields, intercept, page, post, putSetting, settingValue } from "./lib-audit-v22934.mjs";
import { at, clock, code, HH, ops, strip, TRIP } from "./lib-monthly-budget-v229183.mjs";
import { followTestClock, resetIsolate, say, suite } from "./lib-save-guard-v229181.mjs";
import { assetText, quickPage, webAdd } from "./lib-save-guard-web-v229181.mjs";

const { check, assert, show, fail, finish } = suite("V22.9.185 웹·예약 실행 고침 검사 통과");
const BIN = "user-bin", WIFI = "user-wifi", BIN_KEY = "kakao_login:2265", WIFI_KEY = "kakao_login:2266", M = "2026-12";
const setNow = (when) => { globalThis.__AB_QA_FIXED_NOW_MS = at(when); };
const quiet = async (task) => {
  const keep = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = () => {};
  try { return await task(); } finally { Object.assign(console, keep); }
};
const scene = (label, when, task) => clock(when, () => fixture(async (fx) => {
  fx.env.KAKAO_SKILL_SECRET = "validate-v229181-save-guard-secret";
  resetIsolate();
  try { await quiet(() => task(fx)); } catch (error) { fail(`${label}: ${String(error?.stack || error).slice(0, 700)}`); } finally { resetIsolate(); }
}));
const talk = (fx, words, options = {}) => say(fx, words, { user: BIN_KEY, ...options });
const choose = (fx, hid = HH, user = BIN) => putSetting(fx, `kakao_selected_household_v2251:${user}`, hid);
const cron = async (fx, when) => {
  setNow(when);
  const jobs = [];
  await app.scheduled({ cron: "10 0 * * *", scheduledTime: globalThis.__AB_QA_FIXED_NOW_MS }, fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  await Promise.allSettled(jobs);
};
const days = (from, to) => { const out = []; for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
const daily = async (fx, from, to) => { for (const day of days(from, to)) await cron(fx, `${day} 09:10`); };
const entity = (text) => String(text).replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
// 같은 주소로 보내는 폼이 여럿인 화면: 폼마다 브라우저처럼 직렬화한다.
const forms = (html, action) => [...String(html).matchAll(/<form\b[^>]*action="([^"]*)"[^>]*>[\s\S]*?<\/form>/g)].filter((m) => entity(m[1]).split("?")[0] === action).map((m) => formFields(m[0], m[1]).fields);
const row = (fields) => ({ household_id: HH, user_id: BIN, transaction_date: "2026-12-10", type: "expense", category: "식비", payment_method: "", source: "web_user", raw_text: "", created_at: "2026-12-10T03:00:00.000Z", updated_at: "2026-12-10T03:00:00.000Z", ...fields });
const kept = (fx, prefix) => fx.db.accountbook_settings.filter((item) => item.key.startsWith(prefix) && item.value);

// 카카오로 적고 ‘방금 삭제’ 로 지우는 장면은 만든 시각도 시험 시계를 따른다(달을 옮기는 장면은 로그인 유효 시간이 지나 쓰지 않는다).
const sceneOnTestClock = (label, when, task) => { const back = followTestClock(); return scene(label, when, task).finally(back); };

// ── L1 가계부를 영구 삭제하면 카카오 되살리기 자료·수정 창의 그 가계부 몫도 없어진다. 다른 가계부의 몫은 남는다.
const pairs = (headers) => headers.getSetCookie().map((value) => value.split(";")[0]);
const json = (value) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
async function reauth(fx, hid) {
  Object.assign(fx.env, { KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa-rest-api-key", KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback` });
  const stop = intercept(({ url }) => (url.hostname === "kauth.kakao.com" ? json({ access_token: "t", token_type: "bearer" }) : url.hostname === "kapi.kakao.com" ? json({ id: 2265, properties: { nickname: "Bin" } }) : undefined));
  try {
    const back = `/my/households?month=${M}&household_id=${hid}&manage=${hid}#manage`;
    const start = await app.fetch(new Request(`${BASE}/auth/kakao/start?reauth=household-delete&household_id=${hid}&return_to=${encodeURIComponent(back)}`, { headers: { cookie: fx.cookie } }), fx.env, ctx);
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const done = await app.fetch(new Request(`${BASE}/auth/kakao/callback?code=qa&state=${encodeURIComponent(state)}`, { headers: { cookie: [fx.cookie, ...pairs(start.headers)].join("; ") } }), fx.env, ctx);
    return pairs(done.headers).find((value) => value.startsWith("ab_household_delete_reauth=")) || "";
  } finally { stop(); }
}
await sceneOnTestClock("L1 가계부 삭제", "2026-12-24 12:00", async (fx) => {
  choose(fx);
  for (const words of ["산책 커피 4500원", "주차비 2400원", "삭제 01번", "수정 01번"]) await talk(fx, words);
  await talk(fx, "방 연결 HOME2265", { room: true });
  for (const words of ["비밀 선물 87000원", "방금 삭제"]) await talk(fx, words, { room: true, user: WIFI_KEY });
  check(() => assert(kept(fx, "kakao_edit_v4:").some((item) => item.value.includes("주차비")), "열린 창이 없다"), "L1 준비: 지우기 전에는 이 가계부의 수정 창이 있다");
  choose(fx, TRIP);
  for (const words of ["취소", "숙소 간식 7700원", "방금 삭제"]) await talk(fx, words);
  // 창은 한 사람에 하나라 여행 가계부의 것으로 바뀌었다 — 우리집 것을 다시 연다.
  choose(fx, HH);
  await talk(fx, "수정 01번");
  const text = () => fx.db.accountbook_settings.map((item) => `${item.key}=${item.value}`).join("\n");
  const before = text();
  check(() => assert(["산책 커피", "비밀 선물", "숙소 간식", "주차비"].every((word) => before.includes(word)), "준비가 모자라다"), "L1 준비: 두 가계부의 지운 기록과 열린 창이 설정 표에 있다");
  const done = await post(fx, "/my/household/delete", { household_id: HH, month: M, confirm_name: "우리집 생활비", understand_members: "1" }, { cookie: [fx.cookie, await reauth(fx, HH)].join("; ") });
  const after = text();
  check(() => assert(/household_deleted/.test(done.location), done.decoded), "L1 가계부가 지워진다");
  check(() => assert(!["산책 커피", "비밀 선물", "주차비", HH].some((word) => after.includes(word)), ["산책 커피", "비밀 선물", "주차비", HH].filter((word) => after.includes(word)).join()), "L1 지운 가계부의 기록 내용·번호가 설정 표에 남지 않는다");
  check(() => assert(after.includes("숙소 간식"), "여행 가계부의 몫까지 지워졌다"), "L1 다른 가계부의 되살리기 몫은 남는다");
  choose(fx, TRIP);
  const back = await talk(fx, "복구");
  check(() => assert(/되살렸어요|복구했어요|되돌렸어요/.test(back.text) && fx.db.transactions.some((item) => item.household_id === TRIP && item.memo === "숙소 간식"), back.text), "L1 다른 가계부의 지운 기록은 그대로 되살아난다");
});

// 가계부를 지우는 동안 그 사람이 다른 가계부의 기록을 또 지워도(되살리기 자료가 읽은 뒤에 바뀜) 방금 지운 기록의 몫은 남는다. 끝내 바꾸지 못하면 덮어쓰지 않고 ‘남은 줄’ 로 남긴다(Codex ⑧).
const isUndoPatch = (request) => request.method === "PATCH" && decodeURIComponent(request.url.search).includes("kakao_edit_undo_v4:");
for (const busy of [1, 9]) await sceneOnTestClock(`L1 겹친 삭제 ${busy}`, "2026-12-24 12:00", async (fx) => {
  choose(fx);
  for (const words of ["산책 커피 4500원", "방금 삭제"]) await talk(fx, words);
  choose(fx, TRIP);
  for (const words of ["숙소 간식 7700원", "방금 삭제"]) await talk(fx, words);
  const undo = () => fx.db.accountbook_settings.find((item) => item.key.startsWith("kakao_edit_undo_v4:")), memos = () => (JSON.parse(undo()?.value || "{}").items || []).map((item) => item.row.memo).join();
  const start = memos(), cookie = [fx.cookie, await reauth(fx, HH)].join("; ");
  let patches = 0;
  const stop = intercept((request) => {
    if (!isUndoPatch(request)) return null;
    patches += 1;
    if (patches > busy) return null;
    const saved = JSON.parse(undo().value), [first] = saved.items;
    undo().value = JSON.stringify({ mark: `a1b2c3d${patches}`, items: [{ ...first, row: { ...first.row, id: `later-${patches}`, memo: `나중 라면${patches}` } }, ...saved.items], expires_at: saved.expires_at });
    return null;
  });
  let done;
  try { done = await post(fx, "/my/household/delete", { household_id: HH, month: M, confirm_name: "우리집 생활비", understand_members: "1" }, { cookie }); } finally { stop(); }
  check(() => assert(start === "숙소 간식,산책 커피" && /household_deleted/.test(done.location), `${start} / ${done.decoded}`), `L1 겹친 삭제 ${busy}: 준비와 가계부 삭제`);
  if (busy === 1) check(() => assert(patches === 2 && memos() === "나중 라면1,숙소 간식" && !ops("household_selection_cleanup_failed").length, `${patches} ${memos()}`), "L1 읽은 뒤에 바뀐 되살리기 자료는 다시 읽어 지운 가계부의 몫만 뺀다");
  else check(() => assert(patches === 3 && memos() === "나중 라면3,나중 라면2,나중 라면1,숙소 간식,산책 커피" && ops("household_selection_cleanup_failed").length === 1, `${patches} ${memos()} ${show(ops("household_selection_cleanup_failed"))}`), "L1 세 번 모두 바뀌면 덮어쓰지 않고 남은 줄로 표시한다");
});

// 세 번째에도 어긋났지만 그사이 지운 가계부의 몫이 이미 빠졌으면 끝난 것이다. 한 사람의 줄이 끝내 어긋나도 다른 사람의 줄은 마저 정리한다(재검토 P2-08).
for (const way of ["마지막에 이미 빠짐", "한 사람만 어긋남"]) await sceneOnTestClock(`L1 ${way}`, "2026-12-24 12:00", async (fx) => {
  choose(fx);
  for (const words of ["산책 커피 4500원", "방금 삭제"]) await talk(fx, words);
  choose(fx, TRIP);
  for (const words of ["숙소 간식 7700원", "방금 삭제"]) await talk(fx, words);
  choose(fx, HH, WIFI);
  for (const words of ["야식 라면 5500원", "방금 삭제"]) await talk(fx, words, { user: WIFI_KEY });
  const memos = (value) => (JSON.parse(value || "{}").items || []).map((entry) => entry.row.memo).join(), left = (key) => memos(fx.db.accountbook_settings.find((item) => item.key === key)?.value);
  const rows = fx.db.accountbook_settings.filter((item) => item.key.startsWith("kakao_edit_undo_v4:")), mine = rows.find((item) => memos(item.value).includes("산책")), theirs = rows.find((item) => memos(item.value).includes("야식"));
  const cookie = [fx.cookie, await reauth(fx, HH)].join("; ");
  let patches = 0;
  const stop = intercept((request) => {
    if (!isUndoPatch(request) || !decodeURIComponent(request.url.search).includes(mine.key)) return null;
    patches += 1;
    const saved = JSON.parse(mine.value), without = saved.items.filter((item) => item.row.memo !== "산책 커피");
    mine.value = JSON.stringify({ mark: `b1b2c3d${patches}`, items: way === "마지막에 이미 빠짐" && patches === 3 ? without : saved.items, expires_at: saved.expires_at });
    return null;
  });
  let done;
  try { done = await post(fx, "/my/household/delete", { household_id: HH, month: M, confirm_name: "우리집 생활비", understand_members: "1" }, { cookie }); } finally { stop(); }
  const failed = ops("household_selection_cleanup_failed").length, clean = way === "마지막에 이미 빠짐";
  check(() => assert(!!mine && !!theirs && /household_deleted/.test(done.location) && patches === 3, `${patches} ${done.decoded}`), `L1 ${way}: 준비와 가계부 삭제`);
  check(() => assert(left(mine.key) === (clean ? "숙소 간식" : "숙소 간식,산책 커피") && failed === (clean ? 0 : 1), `${left(mine.key)} ${failed}`), `L1 ${way}: ${clean ? "남은 몫이 없으면 끝난 것이다" : "어긋난 줄은 덮어쓰지 않고 표시한다"}`);
  check(() => assert(!left(theirs.key).includes("야식"), left(theirs.key)), `L1 ${way}: 다른 사람의 줄은 정리된다`);
});

// 사흘이 지난 되살리기 자료·수정 창은 매일 예약 실행이 한 번에 지운다(떼어 둔 몫이 없으면 다음 날, 실패는 표시만).
const isSweep = (request) => request.method === "DELETE" && request.url.pathname.endsWith("/accountbook_settings") && decodeURIComponent(request.url.search).includes("kakao_edit_undo_v4:");
await scene("L1 사흘 정리", "2026-12-24 12:00", async (fx) => {
  const old = "2026-12-20T00:00:00.000Z", fresh = "2026-12-23T12:00:00.000Z";
  const add = (key, value, updated_at) => fx.db.accountbook_settings.push({ key, value, updated_at });
  add("kakao_edit_undo_v4:old", "{\"items\":[]}", old); add("kakao_edit_v4:old", "{}", old); add("kakao_edit_undo_v4:new", "{\"items\":[]}", fresh); add("kakao_edit_v4:new", "{}", fresh); add("member_aliases:old", "{}", old);
  const seen = [];
  const stop = intercept((request) => { if (isSweep(request)) seen.push(decodeURIComponent(request.url.search)); return null; });
  try { await cron(fx, "2026-12-24 09:10"); } finally { stop(); }
  const left = fx.db.accountbook_settings.map((item) => item.key);
  check(() => assert(seen.length === 1 && /updated_at=lt\.2026-12-21T00:10:00\.000Z/.test(seen[0]), show(seen)), "L1 정리는 하루 한 번, 사흘 전보다 오래된 줄만");
  check(() => assert(!left.includes("kakao_edit_undo_v4:old") && !left.includes("kakao_edit_v4:old") && ["kakao_edit_undo_v4:new", "kakao_edit_v4:new", "member_aliases:old"].every((key) => left.includes(key)), show(left.filter((key) => /edit|aliases:old/.test(key)))), "L1 정리는 그 두 가지 줄만 지운다");
});
await scene("L1 정리 실패", "2026-12-24 12:00", async (fx) => {
  const stop = intercept((request) => (isSweep(request) ? failure(503, "simulated") : null));
  try { await cron(fx, "2026-12-24 09:10"); } finally { stop(); }
  const log = fx.db.accountbook_settings.find((item) => /cron_run_log/.test(item.key))?.value || "";
  check(() => assert(ops("kakao_edit_rows_cleanup_failed").length === 1 && ops("kakao_edit_rows_cleanup_failed")[0].severity === "warn", show(ops("kakao_edit_rows_cleanup_failed"))), "L1 정리가 실패하면 표시만 남긴다");
  check(() => assert(/"status":"ok"/.test(log) && !/"status":"(?:error|partial)"/.test(log), log.slice(0, 300)), "L1 정리 실패가 그날 예약 실행을 실패로 만들지 않는다");
});

// ── L3 자산 ‘상세 정보 수정’: 다른 창에서 먼저 저장한 칸을 옛값으로 되돌리지 않는다. 고친 칸만 저장된다.
const assetsAt = `/payment-methods?month=${M}&household_id=${HH}`;
const asset = (fx) => JSON.parse(settingValue(fx, `payment_assets:${HH}`)).find((item) => item.id === "asset-2");
const assetForm = (html, mode) => forms(html, "/admin/payment-asset/update").find((fields) => fields.get("mode") === mode && fields.get("id") === "asset-2");
const saveAsset = (fx, fields) => post(fx, "/admin/payment-asset/update", fields);
await scene("L3 두 창", "2026-12-24 12:00", async (fx) => {
  const screen = (await page(fx, assetsAt)).html, edit = assetForm(screen, "edit"), balance = assetForm(screen, "balance"), renamed = assetForm(screen, "edit");
  balance.set("balance", "6100000");
  await saveAsset(fx, balance);
  edit.set("memo", "급여일 25일");
  const done = await saveAsset(fx, edit);
  check(() => assert(code(done.location) === "msg=payment_asset_updated" && asset(fx).balance === 6100000 && asset(fx).memo === "급여일 25일", show(asset(fx))), "L3 먼저 열어 둔 창에서 메모만 고쳐도 잔액이 되돌아가지 않는다");
  renamed.set("name", "월급통장");
  await saveAsset(fx, renamed);
  check(() => assert(asset(fx).name === "월급통장" && asset(fx).balance === 6100000 && asset(fx).memo === "급여일 25일", show(asset(fx))), "L3 이름만 고친 저장은 잔액·메모를 그대로 둔다");
  const both = assetForm((await page(fx, assetsAt)).html, "edit");
  both.set("balance", "1000"); both.set("memo", ""); both.delete("include_in_asset");
  await saveAsset(fx, both);
  check(() => assert(asset(fx).balance === 1000 && !asset(fx).memo && asset(fx).include_in_asset === false, show(asset(fx))), "L3 고친 칸은 모두 저장된다(메모 비우기·합계에서 빼기 포함)");
});
for (const broken of ["", "{", "[]", "null", "7"]) await scene(`L3 was=${broken}`, "2026-12-24 12:00", async (fx) => {
  const edit = assetForm((await page(fx, assetsAt)).html, "edit");
  edit.set("was", broken); edit.set("balance", "777"); edit.set("name", "통장 이름");
  await saveAsset(fx, edit);
  check(() => assert(asset(fx).balance === 777 && asset(fx).name === "통장 이름", show(asset(fx))), `L3 숨은 칸이 깨졌으면(${broken || "빈 값"}) 온 칸을 그대로 저장한다`);
});

// ── L9 카드가 아닌 자산과 이름이 똑같은 결제수단은 카드값이 아니다. 자산 목록을 못 읽으면 ‘0원·첫 자산’ 이 아니라 확인 불가라고 한다.
const cardTotal = (html) => (strip(html).match(/12월 카드 결제\s*([\d,]+)원/) || [])[1];
for (const [assets, method, total] of [
  [[["토스", "credit_card"], ["토스페이", "easy_pay"]], "토스페이", "0"], [[["신한", "credit_card"], ["신한통장", "bank_account"]], "신한통장", "0"],
  [[["삼성", "credit_card"]], "삼성페이", "8,400"], [[["토스", "credit_card"], ["토스페이", "easy_pay"]], "토스", "8,400"], [[["토스", "credit_card"], ["토스페이", "easy_pay"]], "토스카드", "8,400"],
]) await scene(`L9 ${method}`, "2026-12-24 12:00", async (fx) => {
  fx.db.transactions = [row({ id: "l9-1", amount: 8400, memo: "분식", payment_method: method })];
  putSetting(fx, `payment_assets:${HH}`, JSON.stringify(assets.map(([name, kind], index) => ({ id: `a-${index}`, name, kind, balance: 0, include_in_asset: true, balance_updated_at: "2026-12-20T00:00:00.000Z" }))));
  const got = cardTotal((await page(fx, assetsAt)).html);
  check(() => assert(got === total, `카드 결제 ${got}원`), `L9 자산 ${assets.map(([name]) => name).join("·")} · 결제수단 ‘${method}’ 은 카드값 ${total}원`);
});
await scene("L9 못 읽음", "2026-12-24 12:00", async (fx) => {
  const stop = intercept((request) => (request.method === "GET" && decodeURIComponent(request.url.search).includes("payment_assets:") ? failure(503) : null));
  let bad;
  try { bad = await page(fx, assetsAt); } finally { stop(); }
  const text = strip(bad.html);
  check(() => assert(bad.status === 200 && /현재 순자산\s*확인 불가/.test(text) && /자산 목록을 불러오지 못했어요/.test(text) && !/아직 등록된 자산이 없어요|첫 자산 등록하기/.test(text), text.slice(0, 200)), "L9 자산 목록을 못 읽으면 확인 불가라고 하고 첫 등록을 권하지 않는다");
  check(() => assert(!/현재 순자산\s*0원/.test(text), "0원으로 보인다"), "L9 못 읽은 순자산을 0원으로 적지 않는다");
  const good = strip((await page(fx, assetsAt)).html);
  check(() => assert(/현재 순자산\s*5,200,000원/.test(good) && !/자산 목록을 불러오지 못했어요/.test(good), good.slice(0, 200)), "L9 다시 읽히면 예전 화면 그대로다");
});

// ── L4 정산 완료분까지 넣은 화면의 복사 글에는 참고용 계산이라고 적는다. 미정산만 보는 화면의 글은 그대로다.
const settleAt = (more = "") => `/settlement-summary?month=${M}&household_id=${HH}&mode=equal${more}`;
const copyText = (html) => strip((html.match(/<div class="copy" id="settlementCopy">([\s\S]*?)<\/div>/) || [])[1] || "");
await scene("L4 복사 글", "2026-12-24 12:00", async (fx) => {
  fx.db.transactions = fx.db.transactions.filter((item) => item.household_id !== HH);
  fx.db.transactions.push(row({ id: "00000000-0000-4000-8000-0000000185a1", amount: 40000, memo: "저녁" }));
  const { fields } = formFields((await page(fx, settleAt())).html, "/my/settlement/save");
  fields.set("confirmed", "yes");
  await post(fx, "/my/settlement/save", fields);
  fx.db.transactions.push(row({ id: "00000000-0000-4000-8000-0000000185a2", user_id: WIFI, amount: 20000, memo: "장보기" }));
  const open = copyText((await page(fx, settleAt())).html), all = copyText((await page(fx, settleAt("&settled=all"))).html);
  check(() => assert(/정산 완료한 1건 · 40,000원까지 넣은 참고용 계산이에요/.test(all) && /60,000원/.test(all), all), "L4 완료분까지 넣은 복사 글에 참고용이라고 적힌다");
  check(() => assert(/20,000원/.test(open) && !/참고용 계산이에요/.test(open), open), "L4 미정산만 보는 복사 글에는 적지 않는다");
});

// ── L5 이름·금액이 같은 기록이 이미 있어 이번 달 몫을 넣지 않은 정기 항목은 저장 안내가 그렇게 알린다.
const saveRule = async (fx, fields) => post(fx, "/admin/recurring/save", { household_id: HH, month: M, type: "expense", category: "보험", payment_method: "", user_id: BIN, return_to: `/reserve-plans?month=${M}&household_id=${HH}#fixed`, ...fields });
const autos = (fx) => fx.db.transactions.filter((item) => item.source === "recurring_auto").map((item) => `${item.transaction_date} ${item.memo} ${Number(item.amount)} ${item.payment_method || "-"}`);
await scene("L5 안내", "2026-12-03 12:00", async (fx) => {
  fx.db.accountbook_recurring = []; fx.db.transactions = [];
  const first = await saveRule(fx, { amount: "12345", memo: "보험료", day_of_month: "5", payment_method: "신한카드" });
  await daily(fx, "2026-12-04", "2026-12-06");
  setNow("2026-12-06 12:00");
  const second = await saveRule(fx, { amount: "12345", memo: "보험료", day_of_month: "25", payment_method: "현대카드" });
  check(() => assert(code(first.location) === "msg=recurring_saved" && code(second.location) === "msg=recurring_saved_month_recorded", `${code(first.location)} / ${code(second.location)}`), "L5 같은 이름·금액의 기록이 있을 때만 안내가 다르다");
  const shown = strip((await page(fx, second.location.replace(BASE, ""))).html);
  check(() => assert(/이번 달에는 이름과 금액이 같은 기록이 이미 있어 이번 달 몫은 넣지/.test(shown), shown.slice(0, 200)), "L5 안내가 화면에 보인다");
  await daily(fx, "2026-12-07", "2026-12-31");
  check(() => assert(autos(fx).join() === "2026-12-05 보험료 12345 신한카드", autos(fx).join()), "L5 판정은 그대로다(같은 지출을 두 번 넣지 않는다)");
  await daily(fx, "2027-01-01", "2027-01-31");
  check(() => assert(autos(fx).slice(1).join() === "2027-01-05 보험료 12345 신한카드,2027-01-25 보험료 12345 현대카드", autos(fx).join()), "L5 다음 달부터는 두 항목이 모두 들어간다");
});

// ── L6 저장소가 모두를 거절한 말일 몫(인증·한도·너무 잦음)은 다음 날 이어서 넣는다. 그 규칙의 값이 틀려 거절된 것(400·409)은 예전처럼 끝난 것으로 본다.
for (const [status, expected] of [[401, 1], [402, 1], [403, 1], [429, 1], [503, 1], [400, 0], [422, 0]]) await scene(`L6 ${status}`, "2026-12-30 08:00", async (fx) => {
  fx.db.transactions = [];
  fx.db.accountbook_recurring = [{ id: "r-target", household_id: HH, type: "expense", amount: 70000, category: "교육", memo: "학원비", payment_method: "신한카드", day_of_month: 31, user_id: BIN, is_active: true, last_applied_month: "2026-11", created_at: "2026-10-01T00:00:00.000Z", updated_at: "2026-10-01T00:00:00.000Z" }];
  await cron(fx, "2026-12-30 09:10");
  const stop = intercept((request) => (request.method === "POST" && request.url.pathname.endsWith("/rest/v1/transactions") ? failure(status, "simulated") : null));
  try { await cron(fx, "2026-12-31 09:10"); } finally { stop(); }
  const missed = fx.db.transactions.length;
  await daily(fx, "2027-01-01", "2027-01-03");
  check(() => assert(missed === 0 && autos(fx).filter((line) => line.startsWith("2026-12-31 학원비")).length === expected, `그날 ${missed}건, 뒤 ${autos(fx).join()}`), `L6 말일 저장이 ${status} 로 거절되면 다음 날 ${expected ? "이어서 넣는다(한 번만)" : "다시 넣지 않는다"}`);
});

// ── L7 고정지출을 고친 뒤에도 지난달 화면은 그달에 기록된 값이다. 이번 달은 지금 규칙이고 다르게 기록된 몫을 한 줄로 알린다. 고치기 칸은 늘 지금 규칙이다.
const planAt = (month) => `/reserve-plans?month=${month}&household_id=${HH}`;
const ruleRow = (html) => strip((html.match(/<li class="rp2Item[^"]*"[\s\S]*?<\/summary>/) || [])[0]).replace(/\s+/g, " ").trim();
const ruleForm = (html) => forms(html, "/admin/recurring/save").find((fields) => fields.get("id"));
const recordedRule = async (fx) => {
  fx.db.accountbook_recurring = [{ id: "r-ins", household_id: HH, type: "expense", amount: 12345, category: "보험", memo: "보험료", payment_method: "신한카드", day_of_month: 5, user_id: BIN, is_active: true, last_applied_month: "2026-11", created_at: "2026-10-01T00:00:00.000Z", updated_at: "2026-10-01T00:00:00.000Z" }];
  fx.db.transactions = [];
  await daily(fx, "2026-12-04", "2026-12-06");
};
const editRule = async (fx, month, change) => { const fields = ruleForm((await page(fx, planAt(month))).html); for (const [name, value] of Object.entries(change)) fields.set(name, value); return post(fx, "/admin/recurring/save", fields); };
await scene("L7 지난달", "2026-12-04 12:00", async (fx) => {
  await recordedRule(fx);
  setNow("2027-01-02 12:00");
  const before = ruleRow((await page(fx, planAt(M))).html);
  await editRule(fx, "2027-01", { amount: "22222", day_of_month: "25" });
  const html = (await page(fx, planAt(M))).html, after = ruleRow(html), form = ruleForm(html);
  check(() => assert(/^5 일 보험료 .*-12,345원 기록됨$/.test(before) && !/지금은/.test(before), before), "L7 고치기 전 지난달 줄");
  check(() => assert(/^5 일 보험료 .*지금은 매달 25일 22,222원 -12,345원 기록됨$/.test(after), after), "L7 고친 뒤에도 지난달 줄은 기록된 날짜·금액이고 지금 규칙을 한 줄로 알린다");
  check(() => assert(form.get("amount").replace(/,/g, "") === "22222" && form.get("day_of_month") === "25", `${form.get("amount")} ${form.get("day_of_month")}`), "L7 지난달 화면에서도 고치기 칸은 지금 규칙이다");
  const next = ruleRow((await page(fx, planAt("2027-01"))).html);
  check(() => assert(/^25 일 보험료 .*-22,222원/.test(next) && !/기록됐어요|지금은/.test(next), next), "L7 이번 달 줄은 고친 규칙이다");
});
await scene("L7 이번 달", "2026-12-04 12:00", async (fx) => {
  await recordedRule(fx);
  setNow("2026-12-10 12:00");
  const same = ruleRow((await page(fx, planAt(M))).html);
  check(() => assert(!/기록됐어요/.test(same) && /기록됨/.test(same), same), "L7 규칙과 같게 기록됐으면 알림 줄이 없다");
  await editRule(fx, M, { amount: "22222" });
  const line = ruleRow((await page(fx, planAt(M))).html);
  check(() => assert(/이번 달은 12,345원으로 기록됐어요 -22,222원 기록됨$/.test(line), line), "L7 이번 달 몫이 다르게 기록됐으면 한 줄로 알린다");
  check(() => assert(autos(fx).join() === "2026-12-05 보험료 12345 신한카드", autos(fx).join()), "L7 고쳐도 기록은 그대로다");
});
await scene("L7 구분", "2026-12-04 12:00", async (fx) => {
  await recordedRule(fx);
  setNow("2027-01-02 12:00");
  await editRule(fx, "2027-01", { type: "income", category: "기타수입" });
  const line = ruleRow((await page(fx, planAt(M))).html);
  check(() => assert(/지출 · 보험 .*지금은 매달 5일 수입 12,345원 -12,345원 기록됨$/.test(line), line), "L7 지출을 수입으로 고친 뒤에도 지난달 줄은 지출이다");
});

// ‘기록됨’ 인데 이 항목으로 넣은 기록이 없으면 그렇다고 적고(기록 한 건을 두 항목이 함께 제 것으로 보이지 않게), 그달 기록을 읽지 못했으면 지금 항목의 값이라고 적는다(Codex ⑳·㉑).
const ruleRows = (html) => [...String(html).matchAll(/<li class="rp2Item[^"]*"[\s\S]*?<\/summary>/g)].map((m) => strip(m[0]).replace(/\s+/g, " ").trim()).filter((line) => line.includes("보험료"));
await scene("L7 기록이 없는 ‘기록됨’", "2026-12-04 12:00", async (fx) => {
  await recordedRule(fx);
  setNow("2026-12-10 12:00");
  fx.db.accountbook_recurring.push({ ...fx.db.accountbook_recurring[0], id: "r-two", payment_method: "현대카드", last_applied_month: M, created_at: "2026-12-09T00:00:00.000Z" });
  const lines = ruleRows((await page(fx, planAt(M))).html), mine = lines.find((line) => line.includes("신한카드")), other = lines.find((line) => line.includes("현대카드"));
  check(() => assert(lines.length === 2 && !/기록은 없어요/.test(mine) && /기록됨$/.test(mine), mine), "L7 이 항목이 넣은 기록이 있으면 알림 줄이 없다");
  check(() => assert(/이 항목으로 넣은 기록은 없어요\(이미 적은 같은 금액의 기록으로 봤거나, 지운 기록이에요\) -12,345원 기록됨$/.test(other), other), "L7 같은 금액의 다른 기록으로 본 항목은 그렇다고 적는다");
  setNow("2027-01-02 12:00");
  await editRule(fx, "2027-01", { amount: "22222", day_of_month: "25" });
  const stop = intercept((request) => (request.method === "GET" && request.url.pathname.endsWith("/transactions") && decodeURIComponent(request.url.search).includes("raw_text=like.recurring:") ? failure(503, "simulated") : null));
  let unread;
  try { unread = ruleRows((await page(fx, planAt(M))).html); } finally { stop(); }
  check(() => assert(unread.length === 2 && unread.every((line) => /그달 기록을 읽지 못해 지금 항목의 값으로 보여 드려요/.test(line) && !/기록은 없어요/.test(line)), show(unread)), "L7 그달 기록을 읽지 못하면 지금 항목의 값이라고 적는다");
  const next = ruleRows((await page(fx, planAt("2027-02"))).html);
  check(() => assert(next.length === 2 && next.every((line) => !/읽지 못해|기록은 없어요/.test(line)), show(next)), "L7 아직 넣지 않은 달에는 알림 줄이 없다");
});

// ── L8 12월 31일에 받은 정산 답의 단추를 1월 1일에 눌러도 12월을 묻고 12월에 표시한다.
await scene("L8 달이 바뀐 뒤", "2026-12-31 23:50", async (fx) => {
  await talk(fx, "방 연결 HOME2265", { room: true });
  await talk(fx, "저녁 30000원", { room: true });
  const settle = await talk(fx, "정산", { room: true }), button = settle.buttons.find((item) => /정산 완료/.test(item.label));
  check(() => assert(button?.label === "12월 정산 완료" && button.say === button.label, show(settle.buttons)), "L8 정산 답의 단추에 달 이름이 있다");
  setNow("2027-01-01 09:00");
  await talk(fx, "택시 30000원", { room: true, user: WIFI_KEY });
  const ask = await talk(fx, button.say, { room: true }), yes = ask.buttons.find((item) => /표시하기/.test(item.label));
  check(() => assert(/2026년 12월 지출을 정산 완료로 표시할까요/.test(ask.text) && yes?.label === "12월 1건 표시하기", `${ask.text} ${show(ask.buttons)}`), "L8 새해에 눌러도 12월을 묻는다");
  await talk(fx, yes.say, { room: true });
  const marks = kept(fx, "settled-marks:v1:").map((item) => item.key.split(":").pop());
  check(() => assert(marks.join() === "2026-12", marks.join()), "L8 표시는 12월에만 남는다");
});

// ── L10 빈칸·대소문자만 다른 분류 이름은 같은 예산으로 센다. 똑같은 이름의 예산 줄이 따로 있으면 그 줄에서만 센다.
const budgetRow = (category, amount) => ({ id: `b-${category}`, household_id: HH, month: M, category, amount, type: "category", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" });
const leftLine = async (fx, name) => (((await talk(fx, "남은예산")).text.split("\n").find((line) => line.includes(`${name}:`)) || "없음").trim());
await scene("L10 빈칸만 다름", "2026-12-24 12:00", async (fx) => {
  choose(fx);
  fx.db.transactions = []; fx.db.accountbook_budgets = [budgetRow("생활용품", 100000), budgetRow("Pet", 50000)];
  const added = await webAdd(fx, { transaction_date: "2026-12-24", amount: "42000", memo: "수건", raw_text: "수건 42000", category: "생활 용품", quick_manual_category: "1" });
  check(() => assert(added.added[0]?.category === "생활 용품", show(added.added)), "L10 적은 분류 이름은 바꾸지 않는다");
  fx.db.transactions.push(row({ id: "l10-pet", amount: 7000, category: "pet", memo: "간식" }));
  const line = await leftLine(fx, "생활용품"), pet = await leftLine(fx, "Pet");
  check(() => assert(/42,000원 사용 \/ 58,000원 남음/.test(line), line), "L10 카톡 남은예산이 빈칸만 다른 이름을 함께 센다");
  check(() => assert(/7,000원 사용 \/ 43,000원 남음/.test(pet), pet), "L10 대소문자만 다른 이름도 함께 센다");
  const home = strip((await page(fx, `/app?month=${M}&household_id=${HH}`)).html), budgets = strip((await page(fx, `/budgets?month=${M}&household_id=${HH}`)).html);
  check(() => assert(/예산 사용률\s*33%/.test(home), (home.match(/예산 사용률.{0,30}/) || [])[0]), "L10 홈의 예산 사용률이 그 지출을 센다");
  check(() => assert(!/예산 밖[^가-힣]{0,12}42,000원/.test(budgets), (budgets.match(/예산 밖.{0,60}/) || [])[0]), "L10 예산 화면이 그 지출을 예산 밖으로 세지 않는다");
  const more = await talk(fx, "휴지 3000원 생활 용품");
  check(() => assert(/생활용품 45,000원 \/ 100,000원/.test(more.text), more.text), "L10 카톡 저장 답의 예산 줄도 함께 센 값이다");
});
await scene("L10 똑같은 줄이 있음", "2026-12-24 12:00", async (fx) => {
  choose(fx);
  fx.db.accountbook_budgets = [budgetRow("생활용품", 100000), budgetRow("생활 용품", 20000)];
  fx.db.transactions = [row({ id: "l10-a", amount: 9000, category: "생활 용품", memo: "수건" }), row({ id: "l10-b", amount: 4000, category: "생활용품", memo: "휴지" })];
  const reply = (await talk(fx, "남은예산")).text;
  check(() => assert(/사용 금액: 13,000원/.test(reply), reply), "L10 똑같은 이름의 예산 줄이 따로 있어도 지출은 한 번씩만 센다");
  check(() => assert(/생활용품: 4,000원 사용/.test(reply) && /생활 용품: 9,000원 사용/.test(reply), reply), "L10 똑같은 이름의 예산 줄이 따로 있으면 지출은 제 이름의 줄에서만 빠진다");
  // 두 줄 어느 쪽과도 글자까지 같지 않은 이름의 지출은 한 줄에서만 빠진다(Codex ⑲).
  fx.db.transactions = [row({ id: "l10-c", amount: 5000, category: "생 활용품", memo: "수건" })];
  const third = (await talk(fx, "남은예산")).text, used = [...third.matchAll(/• 생활 ?용품: ([\d,]+)원 사용/g)].map((m) => m[1]).sort().join(" ");
  check(() => assert(/사용 금액: 5,000원/.test(third) && used === "0 5,000", `${used} / ${third}`), "L10 이름이 빈칸만 다른 예산 줄이 둘이면 한 지출은 한 줄에서만 빠진다");
});

// ── L11 이 앱의 백업에 든 ‘일시불 (카드)’·‘3개월 할부’ 는 사람이 적은 결제수단이라 그대로 되가져온다. 카드 명세서의 할부 칸은 예전처럼 결제수단이 아니다.
const UUID = { [BIN]: "11111111-1111-4111-8111-111111111111", [WIFI]: "22222222-2222-4222-8222-222222222222" };
const importReady = async (fx) => {
  for (const [name, rows] of Object.entries(fx.db)) if (Array.isArray(rows)) fx.db[name] = JSON.parse(JSON.stringify(rows).replaceAll(BIN, UUID[BIN]).replaceAll(WIFI, UUID[WIFI]));
  fx.cookie = await fx.cookieFor(UUID[BIN]);
  fx.db.__import_rpc_available = true;
  fx.db.transactions = [];
};
const reimport = async (fx, csv) => {
  const preview = await post(fx, "/my/import", { import_action: "preview", household_id: HH, month: M, csv_text: csv, skip_duplicates: "1" });
  const token = preview.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "", body = new URLSearchParams({ import_action: "commit", import_token: token, household_id: HH, month: M });
  for (const pick of preview.text.matchAll(/<input class="importPick"[^>]*value="(\d+)"[^>]*>/g)) body.append("selected_rows", pick[1]);
  await post(fx, "/my/import", body);
  return fx.db.transactions.map((item) => `${item.memo}=${item.payment_method || "-"}`).sort().join();
};
await scene("L11 백업", "2026-12-24 12:00", async (fx) => {
  await importReady(fx);
  for (const [index, [memo, payment_method]] of [["신발", "일시불 (국민카드)"], ["노트북", "3개월 할부"], ["코트", "일시불(신한)"], ["분식", "토스페이"]].entries()) fx.db.transactions.push(row({ id: `aaaaaaaa-0000-4000-8000-00000000000${index}`, user_id: UUID[BIN], amount: 105000 + index, category: "의류", memo, payment_method }));
  const csv = (await (await app.fetch(new Request(`${BASE}/my/backup.csv?household_id=${HH}&month=${M}&range=all`, { headers: { cookie: fx.cookie } }), fx.env, ctx)).text()).replace(/^\ufeff/, "");
  fx.db.transactions = [];
  const got = await reimport(fx, csv);
  check(() => assert(got === "노트북=3개월 할부,분식=토스페이,신발=일시불 (국민카드),코트=일시불(신한)", got), "L11 백업의 결제수단을 적힌 그대로 되가져온다");
});
await scene("L11 카드 명세서", "2026-12-24 12:00", async (fx) => {
  await importReady(fx);
  const got = await reimport(fx, "이용일자,이용가맹점,이용금액,결제방법\n2026-12-03,신발가게,105000,일시불\n2026-12-04,전자상가,300000,3개월 할부\n");
  check(() => assert(!/일시불|할부/.test(got) && /신발가게/.test(got), got), "L11 명세서의 할부 칸은 결제수단으로 읽지 않는다");
});

// ── L14 가계부 고르기: 번호는 그 답에 보인 차례로 푼다. 그 사이 웹에서 나간 가계부가 앞에 있어도 옆 가계부가 골라지지 않고, 없어진 번호는 새 목록으로 다시 묻는다.
const CAMP = "house-camp", picked = (fx) => settingValue(fx, `kakao_selected_household_v2251:${BIN}`);
const listed = (text) => [...String(text).matchAll(/^(\d)\. (.+?) · /gm)].map((line) => line[2]);
const chooseScene = (label, options, task) => scene(`L14 ${label}`, "2026-12-24 12:00", async (fx) => {
  const trip = fx.db.households.find((item) => item.id === TRIP), mine = fx.db.household_members.find((item) => item.household_id === TRIP && item.user_id === BIN);
  fx.db.households.push({ ...trip, id: CAMP, name: "캠핑모임", invite_code: "CAMPING" });
  fx.db.household_members.push({ ...mine, household_id: CAMP, ...(mine.id ? { id: "member-camp" } : {}) });
  const names = listed((await talk(fx, "가계부전환", options)).text);
  check(() => assert(names.join() === "7월 제주여행,캠핑모임,우리집 생활비" && !picked(fx), `${names} ${picked(fx)}`), `L14 ${label}: 세 가계부 가운데 고르라고 묻는다`);
  fx.db.household_members = fx.db.household_members.filter((item) => !(item.household_id === TRIP && item.user_id === BIN));
  resetIsolate();
  await task(fx);
});
for (const [words, id] of [["2", CAMP], ["가계부 선택 2", CAMP], ["2번", CAMP], ["3", HH], ["캠핑모임", CAMP]]) await chooseScene(words, {}, async (fx) => {
  const reply = await talk(fx, words);
  check(() => assert(picked(fx) === id && reply.text.includes(`‘${id === CAMP ? "캠핑모임" : "우리집 생활비"}’ 가계부를 선택했어요`), `${picked(fx)} ${reply.text.slice(0, 80)}`), `L14 ${words}: 앞에서 본 그 가계부를 고른다`);
});
for (const words of ["1", "없는 이름", "커피 4500원"]) await chooseScene(words, {}, async (fx) => {
  const count = fx.db.transactions.length, reply = await talk(fx, words);
  check(() => assert(!picked(fx) && fx.db.transactions.length === count && listed(reply.text).join() === "캠핑모임,우리집 생활비", `${picked(fx)} ${reply.text}`), `L14 ${words}: 고르지 않고 지금 목록을 이름과 함께 다시 보인다`);
  await talk(fx, "1");
  check(() => assert(picked(fx) === CAMP, String(picked(fx))), `L14 ${words}: 다시 보인 목록의 번호로 고른다`);
});
for (const words of ["2", "가계부 선택 2"]) await chooseScene(`방 ${words}`, { room: true }, async (fx) => {
  const reply = await talk(fx, words, { room: true });
  check(() => assert(/변경: 캠핑모임/.test(reply.text), reply.text), `L14 방 ${words}: 앞에서 본 그 가계부를 이을지 묻는다`);
});
await chooseScene("방 없어진 번호", { room: true }, async (fx) => {
  const reply = await talk(fx, "1", { room: true }), names = listed(reply.text);
  check(() => assert(names.join() === "캠핑모임,우리집 생활비" && reply.buttons.filter((item) => /^가계부 선택 [12]$/.test(item.label)).length === 2, reply.text), "L14 방 1: 번호만 있는 단추 위에 이름이 적힌 새 목록이 있다");
  const next = await talk(fx, "가계부 선택 2", { room: true });
  check(() => assert(/변경: 우리집 생활비/.test(next.text), next.text), "L14 방 1: 새 목록의 번호로 고른다");
});

// ── L16 새 가계부를 이 방에 이을지 묻는 중에 온 기록은 저장하지 않았다고 두 번 다 알린다.
await scene("L16 연결 질문", "2026-12-24 12:00", async (fx) => {
  const room = { room: true };
  for (const words of ["방 연결 HOME2265", "새 가계부 만들기", "여행 경비", "경주여행", "이 이름으로 만들기"]) await talk(fx, words, room);
  const count = fx.db.transactions.length, first = await talk(fx, "커피 4500원", room), second = await talk(fx, "점심 8000원", room);
  check(() => assert(/방금 보낸 내용은 저장하지 않았어요/.test(first.text) && /방금 보낸 내용은 저장하지 않았어요/.test(second.text) && fx.db.transactions.length === count, `${first.text} / ${second.text}`), "L16 닫는 답도 저장하지 않았다고 알린다");
  const third = await talk(fx, "간식 3000원", room);
  check(() => assert(/저장했어요/.test(third.text) && fx.db.transactions.length === count + 1, third.text), "L16 질문을 닫은 뒤의 기록은 원래 가계부에 저장된다");
});

// ── N16 웹 빠른 입력: 손으로 고르지 않은 구분은 글이 정한다(카톡과 같은 판정). 홈 화면이 싣는 스크립트의 판정도 같다.
const TYPES = [["월급 3000000", "income"], ["중고 판매금 30000", "income"], ["카카오페이 페이백 1200", "income"], ["보험금 탐 500000", "income"], ["로또 당첨 50000", "income"], ["회비 걷음 120000", "income"],
  ["손님 환불해줌 20000", "expense"], ["조카 세뱃돈 50000", "expense"], ["커피 4500", "expense"], ["보험료 120000", "expense"]];
await scene("N16 홈 스크립트", "2026-12-24 12:00", async (fx) => {
  const home = (await page(fx, `/app?month=${M}&household_id=${HH}`)).html, src = home.match(/src="(\/assets\/mobile-home-[^"]+\.js)[^"]*"/)?.[1] || "";
  const source = await (await app.fetch(new Request(`${BASE}${src}`), {}, ctx)).text(), start = source.indexOf("function transactionTypeFromText(");
  check(() => assert(!!src && start >= 0, src), "N16 홈 스크립트에 구분 판정이 실려 있다");
  const { parseExpressionAt } = await import("../tools/vendor/acorn.mjs"), node = parseExpressionAt(source, start, { ecmaVersion: "latest" });
  const read = Function(`${source.slice(node.start, node.end)}; return transactionTypeFromText;`)();
  for (const [text, type] of TYPES) check(() => assert(read(text, []) === type, String(read(text, []))), `N16 홈 스크립트 ‘${text}’ = ${type === "income" ? "수입" : "지출"}`);
});
// ── N41·N43 수입인지 지출인지 모르는 글: 웹 빠른 입력도 카톡처럼 고르게 하고, 서버도 손으로 고르지 않았으면 저장하지 않는다(재검토 P1-19 — 예전에는 지출이나 수입으로 골라 저장했다).
await scene("N43 구분 모르는 글", "2026-12-24 12:00", async (fx) => {
  const home = (await page(fx, `/app?month=${M}&household_id=${HH}`)).html, source = await assetText(home.match(/src="(\/assets\/mobile-home-[^"]+\.js)[^"]*"/)?.[1] || "/");
  const quick = quickPage(source, { today: "2026-12-24" });
  for (const [text, amount, memo, type] of [["수입 과일 9000", "9000", "수입 과일", "expense"], ["월급 받고 치킨 20000", "20000", "월급 받고 치킨", "expense"], ["월급 들어와서 적금 50만원 이체", "500000", "월급 들어와서 적금", "income"]]) {
    const shown = quick.type(text);
    check(() => assert(/수입인지 지출인지 헷갈려요\. 수입 또는 지출을 직접 선택/.test(shown.after) && !shown.saves, show(shown)), `N43 웹 빠른 입력 ‘${text}’ 은 구분을 고르게 한다`);
    const blocked = await webAdd(fx, { transaction_date: "2026-12-24", raw_text: text, amount, memo, type });
    check(() => assert(blocked.err === "mixed_type_required" && !blocked.added.length, show(blocked)), `N43 웹 저장 ‘${text}’ 은 구분을 고르지 않았으면 저장하지 않는다`);
    const chosen = await webAdd(fx, { transaction_date: "2026-12-24", raw_text: text, amount, memo, type: "expense", quick_manual_type: "1" });
    check(() => assert(chosen.added.length === 1 && chosen.added[0].type === "expense" && chosen.added[0].amount === Number(amount), show(chosen)), `N43 웹 저장 ‘${text}’ 은 손으로 고르면 저장한다`);
  }
  for (const [text, amount, memo, type] of [["월급 받고 삼백만원", "3000000", "월급 받고", "income"], ["월급 수입 3000000", "3000000", "월급", "income"], ["치킨 20000", "20000", "치킨", "expense"]]) {
    const shown = quick.type(text), saved = await webAdd(fx, { transaction_date: "2026-12-24", raw_text: text, amount, memo, type });
    check(() => assert(!/헷갈려요/.test(shown.after) && saved.added.length === 1 && saved.added[0].type === type, `${show(shown)} ${show(saved)}`), `N43 웹 ‘${text}’ 은 그대로 저장된다`);
  }
  const told = entity(strip((await page(fx, `/app?month=${M}&household_id=${HH}&err=mixed_type_required`)).html));
  check(() => assert(/수입인지 지출인지 헷갈려 저장하지 않았습니다/.test(told) && !/요청을 처리하지 못했습니다/.test(told), told.slice(0, 300)), "N43 웹 저장을 막은 까닭을 화면에 적는다");
});
// ── F-27(V184) 정해 둔 챌린지를 읽지 못한 순간: 기본 챌린지(무지출 데이 4일)를 내 것처럼 보이지 않고, 저장하면 정해 둔 것을 덮는 설정 폼도 내지 않는다. 읽히면 정해 둔 것이 그대로 보인다.
await scene("F-27 못 읽은 챌린지", "2026-12-24 12:00", async (fx) => {
  const INSIGHT = `/my/analysis?month=${M}&household_id=${HH}`, REPORT = `/my/analysis?view=report&month=${M}&household_id=${HH}`, HOME = `/app?month=${M}&household_id=${HH}`;
  const card = (html) => html.match(/<(section|p)\b[^>]*id="reportChallenge"[\s\S]*?<\/\1>/)?.[0] || "";
  const form = forms((await page(fx, REPORT)).html, "/my/report-challenge/save")[0];
  await post(fx, "/my/report-challenge/save", { ...Object.fromEntries(form), title: "배달 줄이기", start_date: "2026-12-20", target_date: "2026-12-29" });
  const read = async (path) => card((await page(fx, path)).html);
  for (const [name, path] of [["소비 분석", INSIGHT], ["종합 리포트", REPORT], ["홈", HOME]]) {
    const before = await read(path);
    const stop = intercept((request) => (request.method === "GET" && request.url.pathname.endsWith("/accountbook_settings") && decodeURIComponent(request.url.search).includes("report_challenge:") ? failure(503, "simulated") : null));
    let broken;
    try { broken = await read(path); } finally { stop(); }
    const after = await read(path);
    check(() => assert(/배달 줄이기/.test(before) && before === after, show([strip(before).slice(0, 200), strip(after).slice(0, 200)])), `F-27 ${name}: 정해 둔 챌린지가 보이고, 다시 읽히면 그대로다`);
    check(() => assert(!/무지출 데이|배달 줄이기|<form/.test(broken) && (name === "홈" ? !broken : /챌린지를 불러오지 못했어요/.test(broken)), show(strip(broken).slice(0, 300))), `F-27 ${name}: 읽지 못하면 기본 챌린지도 설정 폼도 보이지 않는다`);
  }
});
finish();
