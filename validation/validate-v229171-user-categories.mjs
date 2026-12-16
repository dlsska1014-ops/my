// V22.9.171 사용자 분류 — 12-16 채널 1:1 문의(예산 화면 ‘지출 분류별 한도’ 에 적은 이름 다섯 줄이 모두 0원, 카톡 기록은 생활용품)와 사용자 결정(12-16 — 결함 고침 +
// 분류를 사용자가 직접 더하고 키워드를 관리)의 검사.
//
// ── 무엇을 보나 ──
//  C-1 웹 예산 일괄 저장이 성공한 뒤, 저장한 지출 줄 이름 가운데 아는 분류(기본 분류·분류 규칙·카카오 기본 목록·키워드 안내 카드·옛 상위 분류·예산 별칭·기타 갈래)도
//      사용자 분류도 아닌 것을 이 가계부의 지출 사용자 분류로 넣는다(30개까지). 예전에는 그 이름이 분류가 아니라 기록이 그 줄에 들 수 없었다(‘소모품’ = 생활용품).
//      · 결과 글 셋(넣음·30개 다 참·넣지 못함 — 예산은 저장됨). 넣을 이름이 없으면 예전 글·설정 쓰기 없음.
//      · 예산 화면: 분류에 없는 이름의 한도 줄 안내(사용자 분류를 읽지 못했으면 말하지 않음)·이름 추천 목록에 사용자 지출 분류.
//      · 문의 꼴 끝까지: 저장 → 카톡 ‘소모품비/안전보건 12000’ → 그 분류로 저장·그 예산 12,000 / 400,000원.
//  C-2 분류·키워드 화면(/keyword-guide)의 ‘내 분류’: 소유자·관리자만 더하기·지우기(구성원은 목록만), 이름 규칙(빈 이름·80자 넘음·글자 없음·__·기본 분류·기타·같은 이름),
//      30개 한도, 키워드는 키워드 표 카드(빈 목록도 — 수입 분류 카드가 수입으로 그려짐), 같은 구분 다른 카드의 같은 낱말은 옮김, 지우기 = 항목과 카드(지난 기록 글 그대로),
//      이번 달 이후 예산 줄이 있으면 막음(지난 달 줄만이면 지움), 없는 분류·읽기 실패·잠금 바쁨·다른 출처 POST, 편집기는 사용자 분류 카드를 모두 그림.
//  C-3 카톡 분류 고르기 목록: 사용자 분류가 있으면 그 뒤에 그 구분의 기본 분류를 잇는다(끝 ‘기타’ — 12개까지). 사용자 분류가 없는 가계부의 목록은 그대로.
//      수입 기록도 기본 수입 분류(급여)를 고를 수 있다.
//  C-4 예산 화면 ‘들어오는 돈’: 예상 수입 줄 이름이 같은 분류가 없을 때만 별칭(월급→급여·상여/성과급→상여/보너스·부수입→부업/매출)으로 잇고 밑글에 적는다. 같은 이름이 먼저다.
//  C-5 카톡 ‘분류 추가’ 안내 글·메뉴 설명 한 줄.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 실행: node validation/validate-v229171-user-categories.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import app from "../src/index.js";
import { BASE, ctx, failure, fixture, intercept, page, post, skill } from "./lib-audit-v22934.mjs";

const ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1";
const MODE = ABSENT ? "분류 표 없음" : "분류 표 있음";
const HOME = "house-home";
const MONTH = "2026-12";
const SELECT_KEY = "kakao_selected_household_v2251:user-bin";
const START_MS = Date.parse("2026-12-16T09:30:00+09:00");

let checks = 0;
const failures = [];
const ok = (condition, label) => { checks += 1; if (!condition) failures.push(`[${MODE}] ${label}`); };
async function scene(label, task) {
  try { await fixture(async (fx) => { prepare(fx); await task(fx); }); }
  catch (err) { checks += 1; failures.push(`[${MODE}] ${label}: 예외 ${String(err?.stack || err).slice(0, 600)}`); }
}

function resetIsolate() {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE"]) globalThis[name]?.clear?.();
}
function prepare(fx) {
  globalThis.__AB_QA_FIXED_NOW_MS = START_MS;
  delete globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL;
  resetIsolate();
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== HOME);
  fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => row.household_id !== HOME);
  fx.db.accountbook_categories = (fx.db.accountbook_categories || []).filter((row) => row.household_id !== HOME);
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => ![SELECT_KEY, `custom_categories:${HOME}`, `category_keywords:${HOME}`].includes(row.key));
  fx.db.accountbook_settings.push({ id: "v171-select", key: SELECT_KEY, value: HOME, created_at: "2026-11-01T00:00:00.000Z" });
}
async function kakao(fx, text) {
  resetIsolate();
  globalThis.__AB_QA_FIXED_NOW_MS += 20000;
  return skill(fx, text);
}
const parse = (value, fallback) => (typeof value === "string" ? JSON.parse(value || JSON.stringify(fallback)) : value ?? fallback);
function stored(fx) {
  if (!ABSENT) return (fx.db.accountbook_categories || []).filter((row) => row.household_id === HOME).map((row) => ({ id: String(row.id), name: row.name, type: row.type }));
  const row = fx.db.accountbook_settings.find((item) => item.key === `custom_categories:${HOME}`);
  const list = row ? parse(row.value, []) : [];
  return (Array.isArray(list) ? list : []).map((item) => ({ id: String(item.id), name: item.name, type: item.type, keywords: item.keywords }));
}
function keywordMap(fx) {
  const row = fx.db.accountbook_settings.find((item) => item.key === `category_keywords:${HOME}`);
  return row ? parse(row.value, {}) : {};
}
function seedCategories(fx, items) {
  if (!ABSENT) {
    items.forEach((item, index) => fx.db.accountbook_categories.push({ id: `cat-v171-${index}`, household_id: HOME, name: item.name, type: item.type || "expense", sort_order: 100, created_at: "2026-12-01T00:00:00Z" }));
    return;
  }
  const key = `custom_categories:${HOME}`;
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== key);
  fx.db.accountbook_settings.push({ id: "v171-cc", key, value: JSON.stringify(items.map((item, index) => ({ id: `settings_v171_${index}`, household_id: HOME, name: item.name, type: item.type || "expense", sort_order: 100, keywords: item.keywords || [], created_at: "2026-12-01T00:00:00Z" }))), created_at: "2026-12-01T00:00:00Z" });
}
function putKeywords(fx, map) {
  const key = `category_keywords:${HOME}`;
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== key);
  fx.db.accountbook_settings.push({ id: "v171-kw", key, value: JSON.stringify(map), created_at: "2026-12-01T00:00:00Z" });
}
function budgetRow(fx, month, category, amount) {
  fx.db.accountbook_budgets.push({ id: `b-v171-${fx.db.accountbook_budgets.length}-${month}-${category}`, household_id: HOME, month, category, amount, created_at: "2026-12-01T00:00:00Z" });
}
function txRow(fx, { type = "expense", amount, category, memo = "", date = "2026-12-10" }) {
  fx.db.transactions.push({ id: `tx-v171-${fx.db.transactions.length}`, household_id: HOME, user_id: "user-bin", transaction_date: date, type, amount, category, memo, payment_method: "", source: "web_user", raw_text: memo, created_at: "2026-12-10T03:00:00Z", updated_at: "2026-12-10T03:00:00Z" });
}
// 그 가계부 설정 잠금을 다른 쪽이 쥔 것처럼 둔다(같은 열쇠의 줄이 이미 있으면 그 줄을 고친다 — 픽스처는 첫 줄만 본다). 돌려준 함수가 푼다.
function holdSettingsLock(fx) {
  const key = `household-settings-rmw:${HOME}`;
  const until = new Date(Date.now() + 60000).toISOString();
  const row = fx.db.accountbook_operation_locks.find((item) => item.operation_key === key);
  if (row) Object.assign(row, { owner: "someone-else", locked_until: until });
  else fx.db.accountbook_operation_locks.push({ operation_key: key, owner: "someone-else", locked_until: until, updated_at: new Date().toISOString() });
  return () => { const held = fx.db.accountbook_operation_locks.find((item) => item.operation_key === key); if (held) held.locked_until = new Date(0).toISOString(); };
}
const locationParam = (res, name) => new URL(res.location || "/", BASE).searchParams.get(name) || "";
const strip = (html) => String(html || "").replace(/<style>[\s\S]*?<\/style>/g, " ").replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const sectionOf = (html, cls) => (String(html || "").match(new RegExp(`<section class="[^"]*\\b${cls}\\b[^"]*"[\\s\\S]*?</section>`)) || [""])[0];
const keywordPage = (fx, cookie) => page(fx, `/keyword-guide?month=${MONTH}&household_id=${HOME}`, cookie ? { cookie } : {});
const budgetPage = (fx, extra = "") => page(fx, `/budgets?month=${MONTH}&household_id=${HOME}${extra}`);
const addCategory = (fx, fields, options = {}) => post(fx, "/my/categories/add", { household_id: HOME, month: MONTH, ...fields }, options);
const deleteCategory = (fx, id, options = {}) => post(fx, "/my/categories/delete", { household_id: HOME, month: MONTH, category_id: id }, options);
function countCalls() {
  const seen = { calls: 0, writes: [] };
  const restore = intercept(async ({ url, method }) => {
    if (url.pathname.startsWith("/rest/v1/")) { seen.calls += 1; if (method !== "GET") seen.writes.push(`${method} ${url.pathname}`); }
    return null;
  });
  return { seen, restore };
}
async function saveBudget(fx, lines, incomes = []) {
  const view = await budgetPage(fx);
  const fingerprint = (view.html.match(/name="plan_fingerprint" value="([^"]+)"/) || [])[1] || "";
  const form = new URLSearchParams({ household_id: HOME, month: MONTH, plan_fingerprint: fingerprint });
  for (const [name, amount] of lines) { form.append("budget_category", name); form.append("budget_amount", String(amount)); }
  for (const [name, amount] of incomes) { form.append("income_name", name); form.append("income_amount", String(amount)); }
  const { seen, restore } = countCalls();
  try {
    const res = await post(fx, "/my/budget-bulk/save", form);
    return { ...res, msg: locationParam(res, "msg"), err: locationParam(res, "err"), calls: seen.calls, writes: seen.writes };
  } finally { restore(); }
}
const INQUIRY = [["생활용품", 150000], ["소모품비/인쇄비", 120000], ["소모품비/안전보건", 400000], ["소모품비/청소용품", 250000], ["통신비/인터넷비", 40000], ["교육훈련비/안전보건", 80000]];
const INQUIRY_NEW = INQUIRY.slice(1).map(([name]) => name);

// ── C-1: 문의 꼴 끝까지 ──────────────────────────────────────────────
await scene("C-1 문의 꼴", async (fx) => {
  const saved = await saveBudget(fx, INQUIRY, [["월급", 3200000]]);
  ok(saved.status === 303 && saved.msg === "budget_saved_categories_added", `C-1 예산 저장 → 분류 넣음 글 (실제 ${saved.status} ${saved.decoded})`);
  const names = stored(fx).map((item) => item.name);
  ok(JSON.stringify(names) === JSON.stringify(INQUIRY_NEW), `C-1 분류에 없던 다섯 이름만 사용자 분류로 (실제 ${JSON.stringify(names)})`);
  ok(stored(fx).every((item) => item.type === "expense"), "C-1 넣은 분류는 지출");
  ok(!Object.keys(keywordMap(fx)).length, "C-1 예산 저장은 키워드 표를 쓰지 않는다");
  ok(fx.db.accountbook_budgets.filter((row) => row.household_id === HOME && row.month === MONTH).length === 7, "C-1 예산 줄 일곱(지출 여섯·예상 수입 하나)은 그대로 저장");
  const reply = await kakao(fx, "소모품비/안전보건 12000");
  const row = fx.db.transactions.find((item) => item.household_id === HOME && Number(item.amount) === 12000);
  ok(row?.category === "소모품비/안전보건", `C-1 카톡 ‘소모품비/안전보건 12000’ = 그 분류 (실제 ${row?.category})`);
  ok(reply.includes("소모품비/안전보건 12,000원 / 400,000원"), `C-1 저장 답의 예산 줄 (실제 ${reply.replace(/\s+/g, " ").slice(0, 200)})`);
  const view = await budgetPage(fx, `&msg=${saved.msg}`);
  const cats = strip(sectionOf(view.html, "pl2Cats"));
  ok(/소모품비\/안전보건 12,000 \/ 400,000원/.test(cats), `C-1 예산 화면 그 줄 12,000 / 400,000원 (실제 ${cats.slice(0, 300)})`);
  ok(!cats.includes("분류에 없는 이름"), "C-1 넣은 뒤에는 분류에 없는 이름 안내가 없다");
  ok(strip(view.html).includes("분류에 없던 이름은 이 가계부의 분류로 더했어요"), "C-1 예산 화면 머리 글(넣음)");
  const datalist = (view.html.match(/<datalist id="expenseBudgetSuggestions">[\s\S]*?<\/datalist>/) || [""])[0];
  ok(datalist.includes('value="소모품비/안전보건"') && datalist.includes('value="외식"'), "C-1 이름 추천 목록에 사용자 지출 분류와 기본 분류");
  const again = await saveBudget(fx, INQUIRY, [["월급", 3200000]]);
  ok(again.msg === "budget_saved" && stored(fx).length === 5, `C-1 같은 이름으로 다시 저장 = 예전 글·분류 그대로 (실제 ${again.msg} ${stored(fx).length})`);
});

await scene("C-1 넣을 이름 없음·호출 수", async (fx) => {
  const known = await saveBudget(fx, [["외식", 300000], ["교통", 100000], ["식비", 500000], ["기타", 10000]]);
  ok(known.msg === "budget_saved", `C-1 아는 분류만(외식·교통·식비·기타) = 예전 글 (실제 ${known.msg})`);
  ok(!stored(fx).length && !known.writes.some((write) => write.includes("accountbook_settings") || write.includes("accountbook_categories")), `C-1 아는 분류만이면 분류 쓰기 없음 (쓰기 ${JSON.stringify(known.writes)})`);
  ok(!known.writes.some((write) => write.includes("accountbook_claim_operation")) || known.writes.filter((write) => write.includes("accountbook_claim_operation")).length === 1, `C-1 아는 분류만이면 잠금은 예산 잠금 하나 (쓰기 ${JSON.stringify(known.writes)})`);
  const fresh = await saveBudget(fx, [["외식", 300000], ["교통", 100000], ["식비", 500000], ["기타", 10000], ["안전보건", 20000]]);
  ok(fresh.msg === "budget_saved_categories_added" && stored(fx).map((item) => item.name).join() === "안전보건", `C-1 새 이름 하나 = 그 이름만 (실제 ${fresh.msg} ${JSON.stringify(stored(fx))})`);
  ok(fresh.calls - known.calls <= 6, `C-1 넣기가 더하는 DB 호출은 6 이하(잠금·가계부 확인·분류 표·설정 읽기·쓰기·풀기) (실제 ${known.calls} → ${fresh.calls})`);
});

await scene("C-1 이름 꼴·대소문자·빈칸", async (fx) => {
  const res = await saveBudget(fx, [["  소모품비   / 안전보건 ", 10000], ["123", 5000], ["Office", 7000]]);
  const names = stored(fx).map((item) => item.name);
  ok(res.msg === "budget_saved_categories_added", `C-1 꼴 장면 저장 (실제 ${res.msg} ${res.err})`);
  ok(!names.includes("123"), `C-1 글자 없는 이름(123)은 분류로 넣지 않는다 (실제 ${JSON.stringify(names)})`);
  ok(names.includes("Office"), `C-1 영문 이름은 넣는다 (실제 ${JSON.stringify(names)})`);
});

await scene("C-1 넣지 못함", async (fx) => {
  const restore = intercept(async ({ url, method, init }) => {
    if (method === "POST" && (url.pathname === "/rest/v1/accountbook_categories" || (url.pathname === "/rest/v1/accountbook_settings" && String(init.body || "").includes("custom_categories:")))) return failure(503);
    return null;
  });
  let res;
  try { res = await saveBudget(fx, INQUIRY); } finally { restore(); }
  ok(res.msg === "budget_saved_categories_failed", `C-1 분류 쓰기 실패 = 넣지 못함 글 (실제 ${res.msg} ${res.err})`);
  ok(fx.db.accountbook_budgets.filter((row) => row.household_id === HOME && row.month === MONTH).length === 6, "C-1 분류를 못 넣어도 예산은 저장된 그대로");
  ok(!stored(fx).length, "C-1 실패하면 분류가 반쯤 들지 않는다");
  const view = await budgetPage(fx, `&msg=${res.msg}`);
  ok(strip(view.html).includes("분류에 없던 이름을 분류로 더하지 못했어요"), "C-1 예산 화면 머리 글(넣지 못함)");
  const cats = strip(sectionOf(view.html, "pl2Cats"));
  ok(cats.includes("분류에 없는 이름이라 기록이 들지 않는 줄") && cats.includes("소모품비/안전보건") && !/줄: [^.]*생활용품/.test(cats), `C-1 못 넣은 줄은 안내에 남는다(아는 분류 생활용품은 빼고) (실제 ${cats.slice(-320)})`);
  ok(/href="\/keyword-guide\?month=2026-12&amp;household_id=house-home#myCategories"/.test(sectionOf(view.html, "pl2Cats")), "C-1 안내의 분류·키워드 링크");
  const release = holdSettingsLock(fx);
  const busy = await saveBudget(fx, INQUIRY);
  ok(busy.msg === "budget_saved_categories_failed" && !stored(fx).length, `C-1 설정 잠금이 바쁘면 넣지 못함 글·예산은 저장 (실제 ${busy.msg} ${busy.err})`);
  release();
  const retried = await saveBudget(fx, INQUIRY);
  ok(retried.msg === "budget_saved_categories_added" && stored(fx).length === 5, `C-1 잠금이 풀린 뒤 다시 저장하면 넣는다 (실제 ${retried.msg} ${stored(fx).length})`);
});

await scene("C-1 30개 한도", async (fx) => {
  seedCategories(fx, Array.from({ length: 29 }, (_, index) => ({ name: `내분류${index + 1}` })));
  const res = await saveBudget(fx, [["새이름가", 1000], ["새이름나", 1000], ["새이름다", 1000]]);
  ok(res.msg === "budget_saved_categories_full", `C-1 29개에 셋 = 30개 다 참 글 (실제 ${res.msg})`);
  const names = stored(fx).map((item) => item.name);
  ok(names.length === 30 && names.includes("새이름가") && !names.includes("새이름나"), `C-1 한도까지만 앞에서부터 (실제 ${names.length} ${names.slice(-2).join(",")})`);
});

await scene("C-1 예산 화면 안내", async (fx) => {
  seedCategories(fx, [{ name: "안전보건" }]);
  budgetRow(fx, MONTH, "안전보건", 100000);
  budgetRow(fx, MONTH, "소모품비", 200000);
  budgetRow(fx, MONTH, "외식", 300000);
  const view = await budgetPage(fx);
  const cats = strip(sectionOf(view.html, "pl2Cats"));
  ok(/분류에 없는 이름이라 기록이 들지 않는 줄: 소모품비 ?\. /.test(cats), `C-1 분류에 없는 줄만 이름을 적는다(사용자 분류·기본 분류는 빼고) (실제 ${cats.slice(-260)})`);
  ok(cats.includes("계획을 한 번 더 저장하면 이 이름들이 이 가계부의 분류로 들어가요"), "C-1 소유자에게는 다시 저장하면 들어간다고 적는다");
  let customGets = 0;
  const restore = intercept(async ({ url, method }) => {
    if (method === "GET" && url.pathname === "/rest/v1/accountbook_settings" && String(url.search).includes("custom_categories")) { customGets += 1; return failure(503); }
    return null;
  });
  let failed;
  try { failed = await budgetPage(fx); } finally { restore(); }
  ok(failed.status === 200 && !strip(sectionOf(failed.html, "pl2Cats")).includes("분류에 없는 이름"), "C-1 사용자 분류를 못 읽으면 안내를 띄우지 않는다(화면은 그대로)");
  ok(customGets === 1, `C-1 못 읽어도 사용자 분류는 한 번만 읽는다(실패가 두 번 세어지지 않게) (실제 ${customGets})`);
});

// ── C-2: ‘내 분류’ ─────────────────────────────────────────────────
await scene("C-2 권한", async (fx) => {
  const owner = await keywordPage(fx);
  const panel = sectionOf(owner.html, "ucPanel");
  ok(owner.status === 200 && panel.includes('action="/my/categories/add"') && strip(panel).includes("아직 직접 더한 분류가 없어요"), "C-2 소유자 화면 = ‘내 분류’ 칸과 더하기 폼");
  const wifi = await fx.cookieFor("user-wifi");
  const member = await keywordPage(fx, wifi);
  const memberPanel = sectionOf(member.html, "ucPanel");
  ok(member.status === 200 && memberPanel && !memberPanel.includes("<form") && strip(memberPanel).includes("소유자·관리자만"), "C-2 구성원 화면 = 목록만(폼 없음)");
  const denied = await addCategory(fx, { name: "안전보건", type: "expense" }, { cookie: wifi });
  ok(locationParam(denied, "err") === "category_manage_only" && !stored(fx).length, `C-2 구성원의 더하기 = 막음 (실제 ${denied.decoded})`);
  const cross = await app.fetch(new Request(`${BASE}/my/categories/add`, { method: "POST", headers: { cookie: fx.cookie, "content-type": "application/x-www-form-urlencoded", origin: "https://other.example", "sec-fetch-site": "cross-site", accept: "text/html" }, body: new URLSearchParams({ household_id: HOME, month: MONTH, name: "안전보건" }).toString() }), fx.env, ctx);
  ok(cross.status === 403 && !stored(fx).length, `C-2 다른 출처 POST 는 막힌다 (실제 ${cross.status})`);
  const anonymous = await addCategory(fx, { name: "안전보건" }, { cookie: "" });
  ok(anonymous.status === 302 || anonymous.status === 303 ? !stored(fx).length : false, `C-2 로그인 없는 더하기는 저장 없음 (실제 ${anonymous.status} ${anonymous.location})`);
});

await scene("C-2 더하기·키워드·카톡", async (fx) => {
  const added = await addCategory(fx, { name: "  안전보건 ", type: "expense", keywords: "안전화, 장갑" });
  ok(locationParam(added, "msg") === "category_added" && added.location.endsWith("#myCategories"), `C-2 더하기 = 더함 글·내 분류 칸으로 (실제 ${added.decoded})`);
  const item = stored(fx).find((entry) => entry.name === "안전보건");
  ok(item?.type === "expense", `C-2 이름 앞뒤 빈칸을 떼고 지출로 저장 (실제 ${JSON.stringify(stored(fx))})`);
  if (ABSENT) ok(Array.isArray(item?.keywords) && item.keywords.length === 0, "C-2 키워드는 분류 항목 안에 두지 않는다");
  ok(JSON.stringify(keywordMap(fx)["expense::안전보건"]) === JSON.stringify(["안전화", "장갑"]), `C-2 키워드는 키워드 표 카드 (실제 ${JSON.stringify(keywordMap(fx))})`);
  const view = await keywordPage(fx);
  const panel = strip(sectionOf(view.html, "ucPanel"));
  ok(panel.includes("안전보건 지출 · 키워드 2개"), `C-2 목록에 이름·구분·키워드 수 (실제 ${panel.slice(0, 300)})`);
  ok(/<details class="kwBox" data-type="expense" data-name="안전보건"/.test(view.html), "C-2 키워드 편집기에 그 분류 카드(지출)");
  const reply = await kakao(fx, "안전화 30000");
  const row = fx.db.transactions.find((entry) => entry.household_id === HOME && Number(entry.amount) === 30000);
  ok(row?.category === "안전보건", `C-2 카톡 ‘안전화 30000’ = 더한 분류 (실제 ${row?.category} · ${reply.replace(/\s+/g, " ").slice(0, 80)})`);
  const income = await addCategory(fx, { name: "강의료", type: "income", keywords: "" });
  ok(locationParam(income, "msg") === "category_added" && stored(fx).some((entry) => entry.name === "강의료" && entry.type === "income"), "C-2 수입 분류 더하기");
  ok(Object.prototype.hasOwnProperty.call(keywordMap(fx), "income::강의료") && keywordMap(fx)["income::강의료"].length === 0, "C-2 키워드 없는 수입 분류도 빈 카드를 둔다");
  const after = await keywordPage(fx);
  ok(/<details class="kwBox" data-type="income" data-name="강의료"/.test(after.html), "C-2 수입 분류 카드는 수입으로 그린다(지출 키로 저장되지 않게)");
});

await scene("C-2 이름 규칙", async (fx) => {
  seedCategories(fx, [{ name: "안전보건" }]);
  const cases = [
    ["외식", "category_exists_default"], ["기타", "category_exists_default"], ["교통/차량", "category_exists_default"], ["통신", "category_exists_default"],
    ["안전보건", "category_exists"], [" 안전보건 ", "category_exists"], ["", "category_name_missing"], ["   ", "category_name_missing"],
    ["__total", "category_name_invalid"], ["123", "category_name_invalid"], ["!!!", "category_name_invalid"], ["가".repeat(81), "category_name_too_long"],
  ];
  for (const [name, code] of cases) {
    const res = await addCategory(fx, { name, type: "expense" });
    ok(locationParam(res, "err") === code, `C-2 ‘${name.slice(0, 12)}’ = ${code} (실제 ${res.decoded})`);
  }
  ok(stored(fx).length === 1, `C-2 막힌 이름은 아무것도 저장하지 않는다 (실제 ${stored(fx).length})`);
  const incomeDup = await addCategory(fx, { name: "안전보건", type: "income" });
  ok(locationParam(incomeDup, "err") === "category_exists", "C-2 다른 구분의 같은 이름도 막는다");
  const view = await page(fx, `/keyword-guide?month=${MONTH}&household_id=${HOME}&err=category_exists`);
  ok(strip(view.html).includes("같은 이름의 분류가 이미 있어 더하지 않았습니다"), "C-2 결과 글 코드가 화면 글로");
});

await scene("C-2 30개 한도·편집기", async (fx) => {
  seedCategories(fx, Array.from({ length: 30 }, (_, index) => ({ name: `내분류${index + 1}` })));
  const res = await addCategory(fx, { name: "하나더", type: "expense" });
  ok(locationParam(res, "err") === "category_limit" && stored(fx).length === 30, `C-2 30개면 더하지 않는다 (실제 ${res.decoded})`);
  const view = await keywordPage(fx);
  const panel = sectionOf(view.html, "ucPanel");
  ok(!panel.includes('action="/my/categories/add"') && strip(panel).includes("30개까지"), "C-2 30개면 더하기 폼 대신 안내");
  ok(view.html.includes('data-name="내분류30"') && view.html.includes('data-name="내분류17"'), "C-2 키워드 편집기는 사용자 분류 카드를 모두 그린다(예전 48장 자름)");
});

await scene("C-2 키워드 옮김", async (fx) => {
  seedCategories(fx, [{ name: "작업복", keywords: ["장갑", "조끼"] }]);
  putKeywords(fx, { "expense::생활용품": ["장갑", "휴지"], "income::부수입": ["장갑"] });
  const res = await addCategory(fx, { name: "안전용품", type: "expense", keywords: "장갑" });
  ok(locationParam(res, "msg") === "category_added_moved", `C-2 다른 카드의 같은 낱말 = 옮김 글 (실제 ${res.decoded})`);
  const map = keywordMap(fx);
  ok(JSON.stringify(map["expense::생활용품"]) === JSON.stringify(["휴지"]) && JSON.stringify(map["expense::안전용품"]) === JSON.stringify(["장갑"]), `C-2 같은 구분 카드에서 옮긴다 (실제 ${JSON.stringify(map)})`);
  ok(JSON.stringify(map["income::부수입"]) === JSON.stringify(["장갑"]), "C-2 다른 구분(수입) 카드는 그대로");
  if (ABSENT) ok(JSON.stringify(stored(fx).find((entry) => entry.name === "작업복")?.keywords) === JSON.stringify(["조끼"]), "C-2 사용자 분류 자체 키워드에서도 옮긴다");
  const reply = await kakao(fx, "장갑 5000");
  const row = fx.db.transactions.find((entry) => entry.household_id === HOME && Number(entry.amount) === 5000);
  ok(row?.category === "안전용품", `C-2 옮긴 뒤 ‘장갑 5000’ = 새 분류 (실제 ${row?.category} · ${reply.replace(/\s+/g, " ").slice(0, 60)})`);
});

await scene("C-2 지우기", async (fx) => {
  seedCategories(fx, [{ name: "강의료", type: "income" }, { name: "소모품비/안전보건" }, { name: "지난달분류" }]);
  putKeywords(fx, { "income::강의료": ["특강"], "expense::소모품비/안전보건": ["안전화"], "expense::생활용품": ["휴지"] });
  budgetRow(fx, MONTH, "소모품비/안전보건", 400000);
  budgetRow(fx, "2026-11", "지난달분류", 10000);
  budgetRow(fx, "2027-01", "__income:강의료", 50000);
  txRow(fx, { type: "expense", amount: 9000, category: "지난달분류", memo: "지난 기록" });
  const ids = Object.fromEntries(stored(fx).map((entry) => [entry.name, entry.id]));
  const view = await keywordPage(fx);
  const panel = sectionOf(view.html, "ucPanel");
  ok((panel.match(/<details class="ucDel">/g) || []).length === 3 && panel.includes(`name="category_id" value="${ids["강의료"]}"`), "C-2 줄마다 접힌 지우기(분류 번호를 싣는다)");
  const blocked = await deleteCategory(fx, ids["소모품비/안전보건"]);
  ok(locationParam(blocked, "err") === "category_in_budget" && stored(fx).some((entry) => entry.name === "소모품비/안전보건"), `C-2 이번 달 예산 줄이 있으면 지우지 않는다 (실제 ${blocked.decoded})`);
  const nextMonth = await deleteCategory(fx, ids["강의료"]);
  ok(locationParam(nextMonth, "err") === "category_in_budget", `C-2 다음 달 예상 수입 줄(__income:)도 막는다 (실제 ${nextMonth.decoded})`);
  const pastOnly = await deleteCategory(fx, ids["지난달분류"]);
  ok(locationParam(pastOnly, "msg") === "category_deleted" && !stored(fx).some((entry) => entry.name === "지난달분류"), `C-2 지난 달 예산 줄만이면 지운다 (실제 ${pastOnly.decoded})`);
  ok(fx.db.transactions.find((entry) => entry.memo === "지난 기록")?.category === "지난달분류", "C-2 지운 분류의 지난 기록 글은 그대로");
  fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => row.category !== "__income:강의료");
  const income = await deleteCategory(fx, ids["강의료"]);
  ok(locationParam(income, "msg") === "category_deleted" && !Object.prototype.hasOwnProperty.call(keywordMap(fx), "income::강의료"), `C-2 지우면 키워드 카드도 지운다 (실제 ${income.decoded} ${JSON.stringify(keywordMap(fx))})`);
  ok(JSON.stringify(keywordMap(fx)["expense::생활용품"]) === JSON.stringify(["휴지"]) && JSON.stringify(keywordMap(fx)["expense::소모품비/안전보건"]) === JSON.stringify(["안전화"]), "C-2 다른 카드는 그대로");
  const gone = await deleteCategory(fx, ids["강의료"]);
  ok(locationParam(gone, "err") === "category_gone", `C-2 이미 없는 분류 = 없음 글 (실제 ${gone.decoded})`);
  const wifi = await fx.cookieFor("user-wifi");
  const denied = await deleteCategory(fx, ids["소모품비/안전보건"], { cookie: wifi });
  ok(locationParam(denied, "err") === "category_manage_only" && stored(fx).some((entry) => entry.name === "소모품비/안전보건"), "C-2 구성원의 지우기 = 막음");
});

await scene("C-2 읽기 실패·잠금 바쁨", async (fx) => {
  let customGets = 0;
  const restore = intercept(async ({ url, method }) => {
    if (method === "GET" && url.pathname === "/rest/v1/accountbook_settings" && String(url.search).includes("custom_categories")) { customGets += 1; return failure(503); }
    return null;
  });
  let res;
  let view;
  let pageGets = 0;
  try {
    res = await addCategory(fx, { name: "안전보건", type: "expense" });
    customGets = 0;
    view = await keywordPage(fx);
    pageGets = customGets;
  } finally { restore(); }
  ok(pageGets === 1, `C-2 화면은 못 읽어도 사용자 분류를 한 번만 읽는다 (실제 ${pageGets})`);
  ok(locationParam(res, "err") === "category_save_failed" && !stored(fx).length && !Object.keys(keywordMap(fx)).length, `C-2 읽기 실패 = 저장 실패 글·아무것도 안 씀 (실제 ${res.decoded})`);
  const panel = sectionOf(view.html, "ucPanel");
  ok(view.status === 200 && strip(panel).includes("내 분류를 불러오지 못했습니다") && !panel.includes("<form"), "C-2 화면에서 못 읽으면 그 칸만 잠근다(빈 목록·폼을 그리지 않음)");
  holdSettingsLock(fx);
  const busy = await addCategory(fx, { name: "안전보건", type: "expense" });
  ok(locationParam(busy, "err") === "category_busy" && !stored(fx).length, `C-2 잠금이 바쁘면 바쁨 글 (실제 ${busy.decoded})`);
});

// ── C-3: 카톡 분류 고르기 목록 ──────────────────────────────────────
function listedOptions(text) {
  return [...String(text || "").matchAll(/(?:^|\s)(\d{1,2})\.\s([^\s]+)/g)].map((match) => match[2]);
}
await scene("C-3 사용자 분류가 있는 가계부", async (fx) => {
  seedCategories(fx, [{ name: "반려동물2" }, { name: "작업복" }, { name: "강의료수입", type: "income" }]);
  await kakao(fx, "점심 12000원");
  await kakao(fx, "환급 30000원 들어옴");
  await kakao(fx, "수정 01번");
  const expenseOptions = listedOptions(await kakao(fx, "2"));
  ok(expenseOptions.includes("반려동물2") && expenseOptions.includes("작업복") && expenseOptions.includes("외식") && expenseOptions.includes("배달") && expenseOptions.at(-1) === "기타" && expenseOptions.length <= 12 && !expenseOptions.includes("강의료수입"),
    `C-3 지출 목록 = 사용자 분류 + 기본 분류 + 기타(12개까지) (실제 ${JSON.stringify(expenseOptions)})`);
  ok(expenseOptions.indexOf("반려동물2") < expenseOptions.indexOf("외식"), "C-3 사용자 분류가 앞");
  await kakao(fx, "취소");
  await kakao(fx, "수정 02번");
  const incomeOptions = listedOptions(await kakao(fx, "2"));
  ok(incomeOptions.includes("강의료수입") && incomeOptions.includes("급여") && incomeOptions.at(-1) === "기타" && !incomeOptions.includes("작업복"), `C-3 수입 목록 = 수입 사용자 분류 + 기본 수입 분류 + 기타 (실제 ${JSON.stringify(incomeOptions)})`);
  await kakao(fx, "급여");
  const income = fx.db.transactions.find((entry) => entry.household_id === HOME && Number(entry.amount) === 30000);
  ok(income?.category === "급여", `C-3 수입 기록을 기본 수입 분류(급여)로 고를 수 있다 (실제 ${income?.category})`);
});

await scene("C-3 사용자 분류가 없는 가계부", async (fx) => {
  await kakao(fx, "점심 12000원");
  await kakao(fx, "수정 01번");
  const options = listedOptions(await kakao(fx, "2"));
  ok(JSON.stringify(options) === JSON.stringify(["외식", "배달", "카페/간식", "장보기", "편의점", "교통", "생활용품", "쇼핑", "의료/병원", "문화/여가", "기타지출"]), `C-3 사용자 분류가 없으면 기본 목록 그대로 (실제 ${JSON.stringify(options)})`);
});

// ── C-4: 예상 수입 줄 별칭 ───────────────────────────────────────────
await scene("C-4 예상 수입", async (fx) => {
  budgetRow(fx, MONTH, "__income:월급", 3200000);
  budgetRow(fx, MONTH, "__income:부수입", 300000);
  budgetRow(fx, MONTH, "외식", 300000);
  txRow(fx, { type: "income", amount: 3200000, category: "급여", memo: "월급" });
  txRow(fx, { type: "income", amount: 150000, category: "부업/매출", memo: "스마트스토어" });
  const view = await budgetPage(fx);
  const income = strip(sectionOf(view.html, "pl2Income"));
  ok(/월급 3,200,000 \/ 3,200,000원 예상한 만큼 들어왔어요 · ‘급여’ 기록으로 셈/.test(income), `C-4 월급 줄 = 급여 기록 (실제 ${income.slice(0, 320)})`);
  ok(/부수입 150,000 \/ 300,000원 예상까지 150,000원 남았어요 · ‘부업\/매출’ 기록으로 셈/.test(income), "C-4 부수입 줄 = 부업/매출 기록");
  ok(!income.includes("예상에 없던 수입"), `C-4 이은 분류는 ‘예상에 없던 수입’ 으로 따로 나오지 않는다 (실제 ${income.slice(0, 320)})`);
});

await scene("C-4 같은 이름 먼저", async (fx) => {
  budgetRow(fx, MONTH, "__income:월급", 1000000);
  budgetRow(fx, MONTH, "__income:급여", 3000000);
  budgetRow(fx, MONTH, "외식", 300000);
  txRow(fx, { type: "income", amount: 3000000, category: "급여", memo: "급여" });
  const view = await budgetPage(fx);
  const income = strip(sectionOf(view.html, "pl2Income"));
  ok(/급여 3,000,000 \/ 3,000,000원 예상한 만큼 들어왔어요/.test(income) && /월급 0 \/ 1,000,000원 아직 들어온 기록이 없어요/.test(income) && !income.includes("기록으로 셈"),
    `C-4 같은 이름 줄(급여)이 먼저 — 별칭(월급)이 가져가지 않는다 (실제 ${income.slice(0, 320)})`);
});

// ── C-5: 글 ─────────────────────────────────────────────────────────
await scene("C-5 카톡 안내·메뉴", async (fx) => {
  const reply = await kakao(fx, "분류 추가");
  ok(reply.includes("분류를 더하거나 지우는 일과 낱말마다 들어갈 분류는 웹 가계부 ‘분류·키워드’ 화면에서 할 수 있어요.") && reply.includes("수정 01번 분류 외식"), `C-5 ‘분류 추가’ 안내 (실제 ${reply.replace(/\s+/g, " ").slice(0, 200)})`);
  const guide = await page(fx, `/start-guide?household_id=${HOME}&month=${MONTH}`);
  ok(strip(guide.html).includes("분류는 ‘내 분류’에서 더하고, 키워드는 ×/+로 관리합니다."), `C-5 메뉴 설명 한 줄 (실제 ${guide.status})`);
});

if (failures.length) {
  console.error(`FAIL: V22.9.171 사용자 분류 [${MODE}] — ${failures.length} of ${checks} checks`);
  for (const item of failures) console.error(` - ${item}`);
  process.exit(1);
}
console.log(`PASS: V22.9.171 사용자 분류 [${MODE}] — 예산 저장 뒤 새 이름을 분류로·‘내 분류’ 더하기와 지우기·카톡 분류 목록·예상 수입 별칭·안내 글 (${checks} checks)`);
