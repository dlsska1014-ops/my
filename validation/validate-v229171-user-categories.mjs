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
//  C-4 (뺌 — Codex 처음 검토 P1-13) 예상 수입 줄 별칭은 넣지 않는다. 분류기가 성과급·상여·보너스도 급여로 정해 별칭이 그 돈을 월급 줄로 셌다. 예상 수입 화면은 바탕 그대로다.
//  C-5 카톡 ‘분류 추가’ 안내 글·메뉴 설명 한 줄.
//  R1 Codex 처음 검토 고침: 사용자 분류 이름은 기록에 적힌 그대로(온전한 낱말·비값료세 꼴)만 맞히고 수입 기록을 뒤집지 않는다(P1-1·P1-2, 카톡·웹 같은 답 — P1-3),
//      같은 이름 카드 보존(P1-7)·키워드 한도·다른 분류 이름 키워드 막음, 오래된 편집기가 지운 분류의 카드를 되살리지 않음(P1-4), 카드 없는 수입 분류의 카드 구분(P1-8),
//      표 모드 지우기 차례(카드 먼저 — P1-8), 예산 잠금 안의 넣기(P1-9)·잠금 차례·이미 넣은 이름은 잠금 없이 한 번 읽기, 빈 가계부 번호(P1-10), 이름 규칙(금액·결제수단·
//      constructor·빈칸·대소문자·폭 없는 글자·카톡 수입 이름 — P1-11·P1-12·P2), 결과 모름 글·깨진 설정 값, 카톡 일반 수정 창의 지운 분류(P1-5)·없는 이름 기억 안 함(P1-6),
//      분류 칸 창의 목록 이름 그대로 고르기(P1-11)·수입 목록 밖의 기본 수입 이름.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 실행: node validation/validate-v229171-user-categories.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import app from "../src/index.js";
import { BASE, api, ctx, failure, fixture, intercept, page, post, skill } from "./lib-audit-v22934.mjs";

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
    // 두 모드 모두 그 가계부의 사용자 분류를 이 목록으로 바꾼다(표 모드에서 같은 번호 줄이 겹치지 않게).
    fx.db.accountbook_categories = (fx.db.accountbook_categories || []).filter((row) => row.household_id !== HOME);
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
// DB 호출 수·쓰기·잠금 열쇠(잡은 차례대로 — Codex 처음 검토의 검사 지적: 잠금 횟수만 보면 0번도 통과했다).
function countCalls() {
  const seen = { calls: 0, writes: [], locks: [] };
  const restore = intercept(async ({ url, method, init }) => {
    if (url.pathname.startsWith("/rest/v1/")) {
      seen.calls += 1;
      if (method !== "GET") seen.writes.push(`${method} ${url.pathname}`);
      if (url.pathname === "/rest/v1/rpc/accountbook_claim_operation") { try { seen.locks.push(String(JSON.parse(String(init.body || "{}")).p_key || "")); } catch (_) { seen.locks.push("?"); } }
    }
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
    return { ...res, msg: locationParam(res, "msg"), err: locationParam(res, "err"), calls: seen.calls, writes: seen.writes, locks: seen.locks };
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
  ok(JSON.stringify(known.locks) === JSON.stringify([`budget-plan:${HOME}:${MONTH}`]), `C-1 아는 분류만이면 잠금은 예산 잠금 하나 (잠금 ${JSON.stringify(known.locks)})`);
  const fresh = await saveBudget(fx, [["외식", 300000], ["교통", 100000], ["식비", 500000], ["기타", 10000], ["안전보건", 20000]]);
  ok(fresh.msg === "budget_saved_categories_added" && stored(fx).map((item) => item.name).join() === "안전보건", `C-1 새 이름 하나 = 그 이름만 (실제 ${fresh.msg} ${JSON.stringify(stored(fx))})`);
  // 넣기 = 잠금 없이 한 번 읽기(설정·분류 표 — 표 없음은 기억) + 설정 잠금 안의 잡기·가계부 확인·분류 표·설정 읽기·쓰기·풀기.
  const limit = ABSENT ? 6 : 8;
  ok(fresh.calls - known.calls <= limit && fresh.calls - known.calls >= 5, `C-1 넣기가 더하는 DB 호출은 ${limit} 이하 (실제 ${known.calls} → ${fresh.calls})`);
  // Codex 처음 검토 P1-9: 넣기는 예산 잠금 안에서 한다 — 예산 잠금 → 설정 잠금 차례.
  ok(JSON.stringify(fresh.locks) === JSON.stringify([`budget-plan:${HOME}:${MONTH}`, `household-settings-rmw:${HOME}`]), `C-1 넣기 잠금 차례 = 예산 잠금 안의 설정 잠금 (잠금 ${JSON.stringify(fresh.locks)})`);
  // Codex 처음 검토 P2(DB 호출): 이미 넣은 이름만 다시 저장하면 잠금 없이 한 번 읽고 끝난다(예전 +4~5).
  const again = await saveBudget(fx, [["외식", 300000], ["교통", 100000], ["식비", 500000], ["기타", 10000], ["안전보건", 20000]]);
  ok(again.msg === "budget_saved" && stored(fx).length === 1, `C-1 이미 넣은 이름만 = 예전 글 (실제 ${again.msg})`);
  ok(again.calls - known.calls <= (ABSENT ? 1 : 2) && JSON.stringify(again.locks) === JSON.stringify([`budget-plan:${HOME}:${MONTH}`]), `C-1 이미 넣은 이름만이면 설정 잠금 없이 읽기 한 번(표 있음은 분류 표까지 둘) (실제 ${known.calls} → ${again.calls} · 잠금 ${JSON.stringify(again.locks)})`);
  const release = holdSettingsLock(fx);
  try {
    const busyAgain = await saveBudget(fx, [["외식", 300000], ["안전보건", 20000]]);
    ok(busyAgain.msg === "budget_saved", `C-1 이미 넣은 이름만이면 설정 잠금이 바빠도 넣지 못함 글이 없다 (실제 ${busyAgain.msg})`);
  } finally { release(); }
});

await scene("C-1 이름 꼴·대소문자·빈칸", async (fx) => {
  const res = await saveBudget(fx, [["  소모품비   / 안전보건 ", 10000], ["123", 5000], ["Office", 7000], ["office", 7100], ["생활 용품", 3000], ["출장비 2026", 4000], ["카드", 6000],
    ["안전\u200B보건", 8000], ["작업   소모품", 9000], ["constructor", 1000], ["월급", 2000], ["상여/성과급", 2100], ["4대보험", 5500]]);
  const names = stored(fx).map((item) => item.name);
  ok(res.msg === "budget_saved_categories_added", `C-1 꼴 장면 저장 (실제 ${res.msg} ${res.err})`);
  ok(!names.includes("123"), `C-1 글자 없는 이름(123)은 분류로 넣지 않는다 (실제 ${JSON.stringify(names)})`);
  ok(names.includes("Office") && !names.includes("office"), `C-1 대소문자만 다른 이름은 하나만(앞 줄) (실제 ${JSON.stringify(names)})`);
  ok(!names.includes("생활 용품"), `C-1 빈칸만 다른 기본 분류 이름(생활 용품)은 넣지 않는다 (실제 ${JSON.stringify(names)})`);
  ok(!names.includes("출장비 2026") && !names.includes("카드") && !names.includes("constructor"), `C-1 금액으로 읽히는 이름·결제수단 말뿐인 이름·constructor 는 넣지 않는다 (실제 ${JSON.stringify(names)})`);
  ok(!names.includes("월급") && !names.includes("상여/성과급"), `C-1 카톡이 수입으로 아는 이름(월급·상여/성과급)은 지출 분류로 넣지 않는다 (실제 ${JSON.stringify(names)})`);
  ok(names.includes("안전보건") && names.includes("작업 소모품") && names.includes("4대보험"), `C-1 폭 없는 글자는 빼고 빈칸은 하나로 — 금액이 아닌 숫자(4대보험)는 넣는다 (실제 ${JSON.stringify(names)})`);
  txRow(fx, { amount: 3300, category: "안전보건", memo: "보호구" });
  txRow(fx, { amount: 4400, category: "작업 소모품", memo: "테이프" });
  const cats = strip(sectionOf((await budgetPage(fx)).html, "pl2Cats"));
  ok(/안전.?보건 3,300 \/ 8,000원/.test(cats) && /작업 +소모품 4,400 \/ 9,000원/.test(cats), `C-1 정리한 이름의 기록이 그 한도 줄에 든다(폭 없는 글자·빈칸 여럿) (실제 ${cats.slice(0, 400)})`);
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
  // Codex 처음 검토 P2: 넣을 수 없는 이름·수입 분류와 같은 이름·30개가 찬 때·구성원에게는 그 사정대로 적는다.
  seedCategories(fx, [{ name: "안전보건" }, { name: "강의료", type: "income" }]);
  budgetRow(fx, MONTH, "출장비 2026", 50000);
  budgetRow(fx, MONTH, "강의료", 70000);
  const split = strip(sectionOf((await budgetPage(fx)).html, "pl2Cats"));
  ok(/분류에 없는 이름이라 기록이 들지 않는 줄: 소모품비 ?\./.test(split) && /분류 이름으로 쓸 수 없는 줄[^:]*: 출장비 2026/.test(split) && /수입 분류와 같은 이름이라 지출 한도에는 기록이 들지 않는 줄: 강의료/.test(split),
    `C-1 안내를 넣을 수 있는 이름·쓸 수 없는 이름·수입 분류 이름으로 나눈다 (실제 ${split.slice(-420)})`);
  const wifi = await fx.cookieFor("user-wifi");
  const memberView = await page(fx, `/budgets?month=${MONTH}&household_id=${HOME}`, { cookie: wifi });
  const memberCats = sectionOf(memberView.html, "pl2Cats");
  ok(strip(memberCats).includes("소유자·관리자가 계획을 저장하면 이 이름들이 이 가계부의 분류로 들어가요") && !memberCats.includes("/keyword-guide"), `C-1 구성원에게는 소유자·관리자가 저장하면 들어간다고만(분류·키워드 길 없음) (실제 ${strip(memberCats).slice(-300)})`);
  seedCategories(fx, Array.from({ length: 30 }, (_, index) => ({ name: `내분류${index + 1}` })));
  const full = strip(sectionOf((await budgetPage(fx)).html, "pl2Cats"));
  ok(full.includes("분류는 30개까지라 다 넣을 수 없어요") && !full.includes("계획을 한 번 더 저장하면"), `C-1 30개가 찼으면 다시 저장하라고 하지 않는다 (실제 ${full.slice(-300)})`);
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
// 번호 목록(‘1. 출장비 2026  2. 외식’ — 항목 사이는 빈칸 둘)을 이름까지 읽는다(Codex 처음 검토의 검사 지적: 예전에는 빈칸 든 이름의 첫 낱말만 읽었다).
function listedOptions(text) {
  return [...String(text || "").matchAll(/(?:^|\s)(\d{1,2})\.\s(.+?)(?=\s{2,}\d{1,2}\.\s|\n|$)/g)].map((match) => match[2].trim());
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

// ── C-4 뺌(Codex 처음 검토 P1-13) ───────────────────────────────────────
// 예상 수입 줄 별칭(월급→급여 등)은 넣지 않는다 — 분류기가 성과급·상여·보너스도 급여로 정해, 별칭이 그 합계를 모두 월급 줄로 셌다. 예상 수입 화면은 바탕 그대로다.
await scene("C-4 뺌 — 예상 수입 화면은 바탕 그대로", async (fx) => {
  budgetRow(fx, MONTH, "__income:월급", 3000000);
  budgetRow(fx, MONTH, "__income:상여/성과급", 3000000);
  budgetRow(fx, MONTH, "외식", 300000);
  txRow(fx, { type: "income", amount: 3000000, category: "급여", memo: "특별성과급" });
  const income = strip(sectionOf((await budgetPage(fx)).html, "pl2Income"));
  ok(/월급 0 \/ 3,000,000원 아직 들어온 기록이 없어요/.test(income) && /급여 3,000,000원 예상에 없던 수입/.test(income) && !income.includes("기록으로 셈"),
    `C-4 뺌: 월급 줄은 급여 기록을 세지 않는다(바탕 그대로) (실제 ${income.slice(0, 320)})`);
});

// ── R1: Codex 처음 검토 고침 ────────────────────────────────────────────
const unescapeAttr = (value) => String(value || "").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const newRow = (fx, before) => fx.db.transactions.find((row) => !before.has(row.id) && row.household_id === HOME);
async function kakaoRow(fx, text) {
  const before = new Set(fx.db.transactions.map((row) => row.id));
  const reply = await kakao(fx, text);
  return { reply, row: newRow(fx, before) };
}
const webCategory = async (fx, text, type = "expense") => (await api(fx, "/u/api/input-classification", "POST", { household_id: HOME, type, raw_text: text, memo: "" })).data?.category ?? "(실패)";

// P1-1·P1-2: 사용자 분류 이름은 기록에 적힌 그대로(온전한 낱말·비값료세 꼴)만 맞히고, 수입 기록을 지출로 뒤집지 않는다.
await scene("R1 분류기 — 사용자 분류 이름은 적힌 그대로만", async (fx) => {
  seedCategories(fx, [{ name: "알바" }, { name: "지원금" }, { name: "급" }, { name: "카페" }, { name: "의료" }, { name: "교" }, { name: "비" }]);
  // 낱말 속(부분 글자)으로는 수입을 뒤집지 않는다. 이름을 온전한 낱말로 적은 글은 V22.9.166 의 가르친 낱말처럼 그 지출 분류다(‘편의점 알바’ — 수입이면 ‘수입 알바 …’).
  const cases = [["편의점 알바 90000", "expense/알바"], ["주말알바 91000", "income/급여"], ["수입 알바 92000", "income/급여"], ["재난지원금 250000", "income/기타수입"], ["특별성과급 4000000", "income/급여"],
    ["쿠키 6500", "expense/카페/간식"], ["빵 8700", "expense/카페/간식"], ["병원 7500", "expense/의료/병원"], ["버스 3000", "expense/교통"], ["학원 5000", "expense/교육/학습"],
    ["휴대폰 3600", "expense/통신비"], ["카페 4800", "expense/카페"], ["의료비 9100", "expense/의료"]];
  for (const [text, want] of cases) {
    const { row } = await kakaoRow(fx, text);
    ok(`${row?.type}/${row?.category}` === want, `R1 카톡 ‘${text}’ = ${want} (실제 ${row?.type}/${row?.category})`);
    if (want.startsWith("expense/")) {
      const web = await webCategory(fx, text);
      ok(web === want.slice("expense/".length), `R1 웹 분류 ‘${text}’ = 카톡과 같은 ${want.slice("expense/".length)} (실제 ${web})`);
    }
  }
});

// P1-3: 같은 길이로 겨루면 사용자 분류 이름이 이기고, 키워드끼리 겨룰 때도 카카오·웹이 같은 차례로 본다.
await scene("R1 카톡·웹 같은 답", async (fx) => {
  putKeywords(fx, { "expense::외식": ["커피"], "expense::생활용품": ["휴지"], "expense::소모품": ["휴지"] });
  seedCategories(fx, [{ name: "커피" }, { name: "소모품" }]);
  const coffee = await kakaoRow(fx, "커피 4500");
  ok(coffee.row?.category === "커피" && (await webCategory(fx, "커피 4500")) === "커피", `R1 분류 이름 ‘커피’ 가 같은 길이 키워드(외식 카드의 커피)를 이긴다 — 카톡·웹 같게 (실제 ${coffee.row?.category})`);
  const tissue = await kakaoRow(fx, "휴지 3000");
  const web = await webCategory(fx, "휴지 3000");
  ok(tissue.row?.category === web && web === (ABSENT ? "생활용품" : "소모품"), `R1 같은 키워드 둘(생활용품·소모품 카드의 휴지) = 카톡·웹 같은 차례 (실제 카톡 ${tissue.row?.category} · 웹 ${web})`);
});

// P1-7·P2·P1-3·P1-10: 더하기 — 같은 이름 카드 보존·키워드 한도·다른 분류 이름 키워드·빈 가계부 번호.
await scene("R1 더하기 — 같은 이름 카드·키워드 한도·다른 분류 이름·빈 가계부 번호", async (fx) => {
  putKeywords(fx, { "expense::소모품": ["휴지", "물티슈"] });
  const kept = await addCategory(fx, { name: "소모품", type: "expense", keywords: "장갑" });
  ok(locationParam(kept, "msg") === "category_added" && JSON.stringify(keywordMap(fx)["expense::소모품"]) === JSON.stringify(["휴지", "물티슈", "장갑"]), `R1 같은 이름 카드의 키워드는 지우지 않고 더한다 (실제 ${kept.decoded} ${JSON.stringify(keywordMap(fx)["expense::소모품"])})`);
  const tooMany = await addCategory(fx, { name: "많은분류", type: "expense", keywords: Array.from({ length: 31 }, (_, i) => `낱말${i + 1}`).join(",") });
  const tooLong = await addCategory(fx, { name: "긴분류", type: "expense", keywords: "가".repeat(41) });
  putKeywords(fx, { ...keywordMap(fx), "expense::꽉찬카드": Array.from({ length: 29 }, (_, i) => `원래${i + 1}`) });
  const overMerged = await addCategory(fx, { name: "꽉찬카드", type: "expense", keywords: "새낱말1, 새낱말2" });
  ok([tooMany, tooLong, overMerged].every((res) => locationParam(res, "err") === "category_keywords_limit") && !stored(fx).some((c) => ["많은분류", "긴분류", "꽉찬카드"].includes(c.name)),
    `R1 키워드 31개·41자·카드와 합쳐 31개 = 한도 글·저장 없음 (실제 ${tooMany.decoded} · ${tooLong.decoded} · ${overMerged.decoded})`);
  const clash = await addCategory(fx, { name: "안전", type: "expense", keywords: "장비, 소모품" });
  ok(locationParam(clash, "err") === "category_keyword_is_category" && !stored(fx).some((c) => c.name === "안전") && !keywordMap(fx)["expense::안전"], `R1 다른 분류 이름(소모품)을 키워드로 = 막음·저장 없음 (실제 ${clash.decoded})`);
  for (const blank of ["", "   "]) {
    const before = JSON.stringify([fx.db.accountbook_settings.map((r) => [r.key, r.value]), (fx.db.accountbook_categories || []).length]);
    const add = await post(fx, "/my/categories/add", { household_id: blank, month: MONTH, name: "빈번호분류", type: "expense" });
    const del = await post(fx, "/my/categories/delete", { household_id: blank, month: MONTH, category_id: stored(fx)[0]?.id || "x" });
    const after = JSON.stringify([fx.db.accountbook_settings.map((r) => [r.key, r.value]), (fx.db.accountbook_categories || []).length]);
    ok(add.location === "/my?err=no_household" && del.location === "/my?err=no_household" && before === after, `R1 가계부 번호가 비면(‘${blank}’) 더하기·지우기 모두 막고 아무것도 쓰지 않는다 (실제 ${add.location} · ${del.location})`);
  }
});

// P1-4: 화면을 연 뒤 지운 분류의 카드를 오래된 편집기가 저장해도 되살리지 않는다.
await scene("R1 오래된 키워드 편집기", async (fx) => {
  await addCategory(fx, { name: "강의료", type: "income", keywords: "" });
  const view = await keywordPage(fx);
  const form = new URLSearchParams({ household_id: HOME, month: MONTH });
  for (const [, type, name, orig] of view.html.matchAll(/<details class="kwBox" data-type="([^"]*)" data-name="([^"]*)" data-orig="([^"]*)"/g)) {
    const cardName = unescapeAttr(name);
    form.append("kw_type", type); form.append("kw_name", cardName); form.append("kw_orig", unescapeAttr(orig)); form.append("kw_keywords", cardName === "강의료" ? "모모네" : unescapeAttr(orig));
  }
  ok(form.getAll("kw_name").includes("강의료"), "R1 편집기에 그 분류 카드가 있었다");
  await deleteCategory(fx, stored(fx).find((c) => c.name === "강의료")?.id);
  const res = await post(fx, "/my/category-keywords/bulk-save", form);
  ok(locationParam(res, "err") === "category_keywords_conflict", `R1 화면을 연 뒤 지운 분류의 카드 = 겹침 글 (실제 ${res.decoded})`);
  ok(!Object.keys(keywordMap(fx)).some((key) => key.endsWith("::강의료")), `R1 지운 분류의 키워드 카드를 다시 만들지 않는다 (실제 ${JSON.stringify(keywordMap(fx))})`);
  const { row } = await kakaoRow(fx, "모모네 12000");
  ok(row && row.category !== "강의료", `R1 그 낱말 기록은 지운 분류가 아니다 (실제 ${row?.type}/${row?.category})`);
});

// P1-8: 카드가 없는 수입 사용자 분류(표 모드에서 키워드 쓰기만 실패한 꼴)도 편집기는 수입 카드로 그리고 수입 키에 저장한다.
await scene("R1 편집기 카드 구분", async (fx) => {
  seedCategories(fx, [{ name: "강연료", type: "income" }]);
  const view = await keywordPage(fx);
  ok(/<details class="kwBox" data-type="income" data-name="강연료"/.test(view.html), "R1 카드 없는 수입 분류도 수입 카드로 그린다");
  const form = new URLSearchParams({ household_id: HOME, month: MONTH });
  form.append("kw_type", "income"); form.append("kw_name", "강연료"); form.append("kw_orig", ""); form.append("kw_keywords", "특강");
  const res = await post(fx, "/my/category-keywords/bulk-save", form);
  ok(locationParam(res, "msg") === "category_keywords_saved" && JSON.stringify(keywordMap(fx)["income::강연료"]) === JSON.stringify(["특강"]) && !keywordMap(fx)["expense::강연료"],
    `R1 그 카드의 키워드는 수입 키로 저장 (실제 ${res.decoded} ${JSON.stringify(keywordMap(fx))})`);
});

// P1-8·검사 지적: 표 모드 지우기 — 카드를 먼저 지우고 분류 줄을 지운다, 지우기 요청은 분류 번호와 가계부 조건을 함께 싣는다.
if (!ABSENT) await scene("R1 표 모드 지우기 차례·조건", async (fx) => {
  await addCategory(fx, { name: "안전보건", type: "expense", keywords: "안전화" });
  const id = stored(fx).find((c) => c.name === "안전보건")?.id;
  const deletes = [];
  let restore = intercept(async ({ url, method }) => {
    if (method === "DELETE" && url.pathname === "/rest/v1/accountbook_categories") { deletes.push(decodeURIComponent(url.search)); return failure(400); }
    return null;
  });
  let res;
  try { res = await deleteCategory(fx, id); } finally { restore(); }
  ok(locationParam(res, "err") === "category_delete_partial" && stored(fx).some((c) => c.name === "안전보건") && !Object.prototype.hasOwnProperty.call(keywordMap(fx), "expense::안전보건"),
    `R1 분류 줄 지우기가 실패하면 카드만 지워지고 분류는 남는다(다시 지울 수 있다) (실제 ${res.decoded} ${JSON.stringify(keywordMap(fx))})`);
  ok(deletes.length === 1 && deletes[0].includes(`id=eq.${id}`) && deletes[0].includes(`household_id=eq.${HOME}`), `R1 표 지우기 요청은 분류 번호와 가계부 조건을 함께 (실제 ${JSON.stringify(deletes)})`);
  putKeywords(fx, { "expense::안전보건": ["안전화"] });
  restore = intercept(async ({ url, method, init }) => {
    if (method === "POST" && url.pathname === "/rest/v1/accountbook_settings" && String(init.body || "").includes("category_keywords:")) return failure(400);
    return null;
  });
  try { res = await deleteCategory(fx, id); } finally { restore(); }
  ok(locationParam(res, "err") === "category_save_failed" && stored(fx).some((c) => c.name === "안전보건") && JSON.stringify(keywordMap(fx)["expense::안전보건"]) === JSON.stringify(["안전화"]),
    `R1 카드 쓰기가 실패하면 분류·카드 모두 그대로 (실제 ${res.decoded})`);
  const done = await deleteCategory(fx, id);
  ok(locationParam(done, "msg") === "category_deleted" && !stored(fx).some((c) => c.name === "안전보건") && !keywordMap(fx)["expense::안전보건"], `R1 다시 지우면 둘 다 지운다 (실제 ${done.decoded})`);
});

// P1-8(추가 실패)·검사 지적: 표 모드에서 분류 줄만 저장되고 카드 쓰기가 실패하면 그 글을 내고, 편집기는 수입 카드로 그려 다시 더할 수 있다.
if (!ABSENT) await scene("R1 표 모드 더하기 — 카드 쓰기 실패", async (fx) => {
  const restore = intercept(async ({ url, method, init }) => {
    if (method === "POST" && url.pathname === "/rest/v1/accountbook_settings" && String(init.body || "").includes("category_keywords:")) return failure(400);
    return null;
  });
  let res;
  try { res = await addCategory(fx, { name: "강의료", type: "income", keywords: "특강" }); } finally { restore(); }
  ok((locationParam(res, "err") || locationParam(res, "msg")) === "category_added_keywords_failed" && stored(fx).some((c) => c.name === "강의료" && c.type === "income") && !Object.keys(keywordMap(fx)).length,
    `R1 분류 줄만 저장되면 ‘키워드를 저장하지 못했다’ 글 (실제 ${res.decoded} ${JSON.stringify(keywordMap(fx))})`);
  const view = await keywordPage(fx);
  ok(/<details class="kwBox" data-type="income" data-name="강의료"/.test(view.html), "R1 그 분류 카드는 수입으로 그린다(다시 더하면 수입 키)");
});

// 검사 지적: 다른 가계부의 분류 번호로는 지우지 않는다(Codex 는 손으로 확인 — 검사로 남긴다).
await scene("R1 다른 가계부의 분류 번호", async (fx) => {
  if (ABSENT) fx.db.accountbook_settings.push({ id: "v171-trip-cc", key: "custom_categories:house-trip", value: JSON.stringify([{ id: "settings_trip_1", household_id: "house-trip", name: "여행소품", type: "expense", sort_order: 100, keywords: [], created_at: "2026-12-01T00:00:00Z" }]), created_at: "2026-12-01T00:00:00Z" });
  else fx.db.accountbook_categories.push({ id: "cat-trip-1", household_id: "house-trip", name: "여행소품", type: "expense", sort_order: 100, created_at: "2026-12-01T00:00:00Z" });
  const res = await deleteCategory(fx, ABSENT ? "settings_trip_1" : "cat-trip-1");
  const kept = ABSENT ? String(fx.db.accountbook_settings.find((row) => row.key === "custom_categories:house-trip")?.value || "").includes("여행소품") : fx.db.accountbook_categories.some((row) => row.id === "cat-trip-1");
  ok(locationParam(res, "err") === "category_gone" && kept, `R1 다른 가계부의 분류 번호 = 없음 글·그 분류 그대로 (실제 ${res.decoded} ${kept})`);
});

// P2: 지우기의 예산 줄 견줌은 예산 셈과 같다(빈칸 여럿), 쓰기 답을 받지 못하면 ‘확인하지 못했다’, 깨진 설정 값은 읽기 실패로 본다.
await scene("R1 지우기 견줌·결과 모름·깨진 값", async (fx) => {
  seedCategories(fx, [{ name: "작업 소모품" }]);
  budgetRow(fx, MONTH, "작업   소모품", 30000);
  const blocked = await deleteCategory(fx, stored(fx).find((c) => c.name === "작업 소모품")?.id);
  ok(locationParam(blocked, "err") === "category_in_budget" && stored(fx).some((c) => c.name === "작업 소모품"), `R1 빈칸이 여럿인 예산 줄도 같은 이름으로 본다 (실제 ${blocked.decoded})`);
  const restore = intercept(async ({ url, method }) => {
    if (method === "POST" && (url.pathname === "/rest/v1/accountbook_settings" || url.pathname === "/rest/v1/accountbook_categories")) return failure(503);
    return null;
  });
  let unknown;
  try { unknown = await addCategory(fx, { name: "안전보건", type: "expense" }); } finally { restore(); }
  ok(locationParam(unknown, "err") === "category_change_unknown", `R1 쓰기 답을 받지 못하면 ‘확인하지 못했다’ 글(그대로라고 하지 않음) (실제 ${unknown.decoded})`);
  const shown = await page(fx, `/keyword-guide?month=${MONTH}&household_id=${HOME}&err=category_change_unknown`);
  ok(strip(shown.html).includes("분류가 바뀌었는지 확인하지 못했습니다"), "R1 그 결과 글이 화면 글로");
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== `category_keywords:${HOME}`);
  fx.db.accountbook_settings.push({ id: "v171-kw-bad", key: `category_keywords:${HOME}`, value: "{broken", created_at: "2026-12-01T00:00:00Z" });
  const broken = await keywordPage(fx);
  const panel = sectionOf(broken.html, "ucPanel");
  ok(broken.status === 200 && strip(panel).includes("내 분류를 불러오지 못했습니다") && !panel.includes("<form"), `R1 깨진 설정 값이면 ‘내 분류’ 칸을 잠근다(빈 목록·폼 없음) (실제 ${strip(panel).slice(0, 160)})`);
  budgetRow(fx, MONTH, "분류에없는줄", 10000);
  ok(!strip(sectionOf((await budgetPage(fx)).html, "pl2Cats")).includes("분류에 없는 이름"), "R1 깨진 설정 값이면 예산 화면 안내도 말하지 않는다");
});

// P1-5: 일반 번호 수정 창(‘수정 01번’ → 분류)에서 창을 연 뒤 웹에서 지운 분류를 고르면 바꾸지 않고, 그 이름의 카드를 만들지 않는다.
await scene("R1 카톡 일반 수정 창의 지운 분류", async (fx) => {
  await addCategory(fx, { name: "안전보건", type: "expense", keywords: "" });
  await kakao(fx, "모모 6000원");
  await kakao(fx, "수정 01번");
  const listed = listedOptions(await kakao(fx, "2"));
  const at = listed.indexOf("안전보건") + 1;
  await deleteCategory(fx, stored(fx).find((c) => c.name === "안전보건")?.id);
  const reply = await kakao(fx, String(at));
  const row = fx.db.transactions.find((entry) => entry.household_id === HOME && Number(entry.amount) === 6000);
  ok(at > 0 && reply.includes("지금 가계부 분류 목록에 없어") && row?.category !== "안전보건", `R1 창을 연 뒤 지운 분류를 번호로 고르면 바꾸지 않는다 (실제 ${at} ${row?.category} · ${reply.replace(/\s+/g, " ").slice(0, 120)})`);
  ok(!Object.keys(keywordMap(fx)).some((key) => key.endsWith("::안전보건")), `R1 지운 분류의 키워드 카드가 생기지 않는다 (실제 ${JSON.stringify(keywordMap(fx))})`);
  const next = await kakaoRow(fx, "모모 7000원");
  ok(next.row?.category !== "안전보건", `R1 다음 같은 말도 지운 분류가 아니다 (실제 ${next.row?.category})`);
});

// P1-6: ‘수정 01번 분류 <목록에 없는 이름>’ 은 그 이름의 키워드 카드를 만들지 않는다(기록의 분류는 예전처럼 바뀐다). 지금 있는 사용자 분류에는 예전처럼 기억한다.
await scene("R1 카톡 기억 — 없는 분류 이름", async (fx) => {
  await kakao(fx, "모모 6000원");
  const reply = await kakao(fx, "수정 01번 분류 안전보건");
  ok(!Object.keys(keywordMap(fx)).some((key) => key.endsWith("::안전보건")) && !reply.includes("키워드로 기억했어요"), `R1 목록에 없는 이름으로 고쳐도 키워드 카드·기억 줄이 없다 (실제 ${JSON.stringify(keywordMap(fx))} · ${reply.replace(/\s+/g, " ").slice(0, 120)})`);
  const next = await kakaoRow(fx, "모모 7000원");
  ok(next.row?.category !== "안전보건", `R1 다음 같은 말은 그 이름으로 저장되지 않는다 (실제 ${next.row?.category})`);
  await addCategory(fx, { name: "작업복", type: "expense" });
  await kakao(fx, "조끼 8000원");
  const remembered = await kakao(fx, "수정 03번 분류 작업복");
  ok(remembered.includes("키워드로 기억했어요") && JSON.stringify(keywordMap(fx)["expense::작업복"]) === JSON.stringify(["조끼"]), `R1 지금 있는 사용자 분류에는 예전처럼 기억한다 (실제 ${JSON.stringify(keywordMap(fx)["expense::작업복"])} · ${remembered.replace(/\s+/g, " ").slice(0, 120)})`);
});

// P1-11·P1-12: 숫자 든 이름·빈칸만 다른 이름(예전 자료) — 분류 칸 창에서 목록 이름을 보내도 새 기록을 만들지 않고, 글자가 그대로 같은 이름을 먼저 고른다.
await scene("R1 카톡 분류 칸 — 숫자 든 이름·글자 그대로 먼저", async (fx) => {
  const refused = await addCategory(fx, { name: "출장비 2026", type: "expense" });
  ok(locationParam(refused, "err") === "category_name_amount" && !stored(fx).length, `R1 금액으로 읽히는 이름은 더하지 않는다 (실제 ${refused.decoded})`);
  seedCategories(fx, [{ name: "출장비 2026" }, { name: "생활 용품" }]);
  await kakao(fx, "점심 12000");
  await kakao(fx, "수정 01번 분류");
  const reply = await kakao(fx, "출장비 2026");
  ok(!fx.db.transactions.some((entry) => entry.household_id === HOME && Number(entry.amount) === 2026), `R1 분류 칸 창에서 목록 이름(출장비 2026)을 보내도 새 기록(2,026원)이 생기지 않는다 (실제 ${reply.replace(/\s+/g, " ").slice(0, 120)})`);
  ok(fx.db.transactions.find((entry) => entry.household_id === HOME && Number(entry.amount) === 12000)?.category === "출장비 2026", `R1 그 말은 그 분류 고르기다 (실제 ${reply.replace(/\s+/g, " ").slice(0, 120)})`);
  await kakao(fx, "취소");
  await kakao(fx, "수정 01번 분류");
  await kakao(fx, "생활용품");
  const row = fx.db.transactions.find((entry) => entry.household_id === HOME && Number(entry.amount) === 12000);
  ok(row?.category === "생활용품", `R1 기본 분류 이름을 그대로 보내면 빈칸만 다른 사용자 분류(생활 용품)가 아니라 그 분류 (실제 ${row?.category})`);
});

// P2: 사용자 수입 분류가 11개를 넘어도 목록 밖의 기본 수입 분류(급여)를 이름으로 고른다.
await scene("R1 카톡 수입 목록 밖 이름", async (fx) => {
  seedCategories(fx, Array.from({ length: 12 }, (_, i) => ({ name: `수입분류${i + 1}`, type: "income" })));
  await kakao(fx, "환급 30000원 들어옴");
  await kakao(fx, "수정 01번");
  const listed = listedOptions(await kakao(fx, "2"));
  await kakao(fx, "급여");
  const row = fx.db.transactions.find((entry) => entry.household_id === HOME && Number(entry.amount) === 30000);
  ok(!listed.includes("급여") && row?.category === "급여", `R1 수입 목록에 없는 기본 수입 분류도 이름으로 고른다 (목록 ${JSON.stringify(listed)} · 실제 ${row?.category})`);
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
console.log(`PASS: V22.9.171 사용자 분류 [${MODE}] — 예산 저장 뒤 새 이름을 분류로·‘내 분류’ 더하기와 지우기·카톡 분류 목록·안내 글·Codex 처음 검토 고침 (${checks} checks)`);
