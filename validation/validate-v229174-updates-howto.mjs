// V22.9.174 업데이트 소식의 ‘이렇게 쓰세요’ 와 ‘내 분류’ 칸 예시 — 사용자 요청(2026-12-17: 채널 소식 카드에 적은 쓰는 법을 웹 업데이트 소식에도 적고, 예시는 지어낸 이름으로)의 검사.
//
// ── 무엇을 보나 ──
//  U-1 /updates: 묶음 원본에 howto 가 있는 묶음만 바뀐 것 목록 뒤에 ‘이렇게 쓰세요’ 소제목(h4)과 목록을 그리고, 줄은 원본 그대로다. V22.9.171 묶음의 줄은 아래 넷이다.
//      howto 가 없는 묶음은 예전 꼴 그대로(소제목 없음). 소제목 규칙은 V22.9.125 눈금(14px·700 — 묶음 제목 18px 보다 작게).
//  U-2 /updates.xml: howto 가 있는 묶음의 설명 = 바뀐 것 줄 + ‘이렇게 쓰세요:’ + 그 줄들. 링크·guid 는 그대로이고, 다른 항목의 설명은 바뀐 것 줄 그대로다.
//  U-3 V22.9.171 묶음의 쓰는 법 넷을 줄에 적힌 말 그대로 해 본다(따옴표 안의 말을 줄에서 꺼내 쓴다 — 글과 동작이 따로 놀지 않게):
//      앞 판 꼴의 계획(분류에 없는 이름의 한도 줄)은 예산 화면이 ‘분류에 없는 이름’ 으로 알리고, 줄에 적힌 단추(‘이번 달 계획 저장’)로 다시 저장하면 그 이름이
//      이 가계부의 지출 분류가 된다. 카톡 ‘캠핑 12000’ → 그 분류로 저장·답의 예산 줄, ‘12월 15일 내역’ → 그날 번호 목록, ‘12월 15일 수정 01번 분류 캠핑’ →
//      그날 01번만 옮김, 웹 기록 수정의 분류 칸 → 옮김. 끝에 예산 화면이 셋을 모두 그 한도에 센다.
//  U-4 ‘내 분류’ 칸: 안내 글의 예(‘(예: 캠핑)’·‘(예: ‘캠핑 12000’)’)와 입력 칸의 예(‘예: 캠핑’·‘예: 텐트, 장작’). 입력 칸 예시대로 더하면 ‘텐트 30000’·‘장작 15000’ 이
//      그 분류로, 안내 글 예시대로 적은 ‘캠핑 12000’ 이 그 분류로 저장된다.
//  U-5 업데이트 소식·RSS·‘내 분류’ 칸에 예전 예시의 이름(아래 OLD_EXAMPLES)이 없다.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로만 보며 네트워크를 쓰지 않는다. 이름·금액은 모두 지어낸 것이다.
// 실행: node validation/validate-v229174-updates-howto.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { readFileSync } from "node:fs";
import { BASE, fixture, page, post, skill } from "./lib-audit-v22934.mjs";

const ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1";
const MODE = ABSENT ? "분류 표 없음" : "분류 표 있음";
const HOME = "house-home";
const MONTH = "2026-12";
const SELECT_KEY = "kakao_selected_household_v2251:user-bin";
const START_MS = Date.parse("2026-12-15T15:00:00+09:00");
const TODAY_MS = Date.parse("2026-12-16T10:00:00+09:00");
// 사용자가 고른 줄(2026-12-17 — 12-16 채널 소식 ‘■ 이렇게 쓰세요’ 넷과 같은 글).
const EXPECTED_HOWTO_V229171 = Object.freeze([
  "예산 화면에 직접 적은 한도 항목은 ‘이번 달 계획 저장’을 한 번 더 누르면 이 가계부의 분류로 들어갑니다.",
  "그 뒤에는 ‘캠핑 12000’처럼 분류 이름을 그대로 적으면 그 분류로 저장되고 그 예산에 셈합니다.",
  "이미 적은 기록은 카톡에서 ‘12월 15일 내역’으로 번호를 보고 ‘12월 15일 수정 01번 분류 캠핑’처럼 보내면 그 분류로 옮겨집니다.",
  "웹에서는 기록 수정의 분류 칸에 그 이름을 적어 저장하면 됩니다.",
]);
const OLD_EXAMPLES = Object.freeze(["소모품비", "안전보건", "안전화"]);

let checks = 0;
const failures = [];
const ok = (condition, label) => { checks += 1; if (!condition) failures.push(`[${MODE}] ${label}`); };
const eq = (actual, expected, label) => ok(JSON.stringify(actual) === JSON.stringify(expected), `${label} (실제 ${JSON.stringify(actual)})`);
async function scene(label, task) {
  try { await fixture(async (fx) => { prepare(fx); await task(fx); }); }
  catch (err) { checks += 1; failures.push(`[${MODE}] ${label}: 예외 ${String(err?.stack || err).slice(0, 600)}`); }
}

const guideSource = readFileSync(new URL("../src/modules/public/guide-content.js", import.meta.url), "utf8");
const dataBlock = (guideSource.match(/const PUBLIC_UPDATES_V229143 = Object\.freeze\(\[([\s\S]*?)\n\]\);/) || ["", ""])[1];
const ENTRIES = Function(`"use strict"; return [${dataBlock}];`)();
const versionNumber = (v) => Number(String(v).split(".")[2]);
const idOf = (entry) => `v${String([...entry.versions].sort((a, b) => versionNumber(b) - versionNumber(a))[0]).replace(/[^0-9]/g, "")}`;
const decode = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const strip = (html) => String(html || "").replace(/<style>[\s\S]*?<\/style>/g, " ").replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const sectionOf = (html, cls) => (String(html || "").match(new RegExp(`<section class="[^"]*\\b${cls}\\b[^"]*"[\\s\\S]*?</section>`)) || [""])[0];
const locationParam = (res, name) => new URL(res.location || "/", BASE).searchParams.get(name) || "";
const lisOf = (html) => [...String(html || "").matchAll(/<li>([^<]*)<\/li>/g)].map((m) => decode(m[1]));

function resetIsolate() {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE"]) globalThis[name]?.clear?.();
}
function prepare(fx) {
  globalThis.__AB_QA_FIXED_NOW_MS = TODAY_MS;
  delete globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL;
  resetIsolate();
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== HOME);
  fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => row.household_id !== HOME);
  fx.db.accountbook_categories = (fx.db.accountbook_categories || []).filter((row) => row.household_id !== HOME);
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => ![SELECT_KEY, `custom_categories:${HOME}`, `category_keywords:${HOME}`].includes(row.key));
  fx.db.accountbook_settings.push({ id: "v174-select", key: SELECT_KEY, value: HOME, created_at: "2026-11-01T00:00:00.000Z" });
}
async function kakao(fx, text) {
  resetIsolate();
  globalThis.__AB_QA_FIXED_NOW_MS += 20000;
  return String(await skill(fx, text));
}
const parse = (value, fallback) => (typeof value === "string" ? JSON.parse(value || JSON.stringify(fallback)) : value ?? fallback);
function stored(fx) {
  if (!ABSENT) return (fx.db.accountbook_categories || []).filter((row) => row.household_id === HOME).map((row) => ({ name: row.name, type: row.type }));
  const row = fx.db.accountbook_settings.find((item) => item.key === `custom_categories:${HOME}`);
  const list = row ? parse(row.value, []) : [];
  return (Array.isArray(list) ? list : []).map((item) => ({ name: item.name, type: item.type }));
}
const homeRows = (fx) => fx.db.transactions.filter((row) => row.household_id === HOME && !row.deleted_at);
const budgetPage = (fx, extra = "") => page(fx, `/budgets?month=${MONTH}&household_id=${HOME}${extra}`);
const keywordPage = (fx) => page(fx, `/keyword-guide?month=${MONTH}&household_id=${HOME}`);

const V171 = ENTRIES.find((entry) => entry.versions.includes("V22.9.171"));
const HOWTO = Array.isArray(V171?.howto) ? V171.howto : [];

// ── U-1·U-2·U-5: 업데이트 소식과 RSS ─────────────────────────────────
await scene("U-1 /updates", async (fx) => {
  eq(HOWTO, EXPECTED_HOWTO_V229171, "U-1 V22.9.171 묶음 원본의 ‘이렇게 쓰세요’ 넷");
  const withHowto = ENTRIES.filter((entry) => entry.howto !== undefined);
  ok(withHowto.map(idOf).includes("v229171"), "U-1 howto 가 있는 묶음에 V22.9.171 이 있다");
  for (const entry of withHowto) ok(Array.isArray(entry.howto) && entry.howto.length >= 1 && entry.howto.length <= 5 && entry.howto.every((line) => typeof line === "string" && line.length <= 90 && /니다\.$/.test(line)), `U-1 ${idOf(entry)}: howto 는 1~5줄, 한 줄 90자 이내, ‘…니다.’ 로 끝난다`);
  const view = await page(fx, "/updates");
  ok(view.status === 200, `U-1 /updates 200 (실제 ${view.status})`);
  const blocks = new Map([...view.html.matchAll(/<div class="pubUpdate" id="(v\d+)">([\s\S]*?)<\/div>/g)].map((m) => [m[1], m[2]]));
  eq([...blocks.keys()], ENTRIES.map(idOf), "U-1 화면의 묶음 차례 = 원본 차례");
  for (const entry of ENTRIES) {
    const id = idOf(entry);
    const block = blocks.get(id) || "";
    const howto = Array.isArray(entry.howto) ? entry.howto : [];
    if (!howto.length) { ok(!block.includes("<h4") && !block.includes("pubHowto"), `U-1 ${id}: howto 가 없는 묶음은 예전 꼴(소제목 없음)`); continue; }
    const cut = block.indexOf("</ul>");
    const items = cut >= 0 ? block.slice(0, cut) : "";
    const rest = cut >= 0 ? block.slice(cut + "</ul>".length) : block;
    eq(lisOf(items), entry.items, `U-1 ${id}: 바뀐 것 목록이 먼저다`);
    const howtoPart = (rest.match(/^<h4>이렇게 쓰세요<\/h4><ul class="pubHowto">([\s\S]*?)<\/ul>$/) || [])[1];
    ok(howtoPart !== undefined, `U-1 ${id}: 바뀐 것 목록 바로 뒤에 ‘이렇게 쓰세요’ 소제목과 목록 (실제 ${rest.slice(0, 160)})`);
    eq(lisOf(howtoPart), howto, `U-1 ${id}: ‘이렇게 쓰세요’ 줄 = 원본`);
  }
  eq((view.html.match(/<h4>이렇게 쓰세요<\/h4>/g) || []).length, withHowto.length, "U-1 소제목 수 = howto 가 있는 묶음 수");
  ok(view.html.includes(".pubUpdate h4{margin:12px 0 4px;font-size:14px;font-weight:700;line-height:1.5}"), "U-1 소제목 규칙은 V22.9.125 눈금 안(14px·700 — 묶음 제목 18px 보다 작다)");
  for (const word of OLD_EXAMPLES) ok(!view.html.includes(word), `U-5 /updates 에 예전 예시 이름 ‘${word}’ 이 없다`);

  const feed = await page(fx, "/updates.xml");
  const items = new Map([...feed.html.matchAll(/<item>\s*<title>[^<]*<\/title>\s*<link>([^<]*)<\/link>\s*<guid isPermaLink="false">([^<]*)<\/guid>\s*<pubDate>[^<]*<\/pubDate>\s*<description>([^<]*)<\/description>\s*<\/item>/g)].map((m) => [m[2].replace(/^malhaebook-update-/, ""), { link: m[1], guid: m[2], text: decode(m[3]) }]));
  eq([...items.keys()], ENTRIES.map(idOf), "U-2 RSS 항목 차례 = 원본 차례");
  for (const entry of ENTRIES) {
    const id = idOf(entry);
    const item = items.get(id) || {};
    const howto = Array.isArray(entry.howto) ? entry.howto : [];
    const want = [...entry.items, ...(howto.length ? ["이렇게 쓰세요:", ...howto] : [])].join(" ");
    ok(item.text === want, `U-2 ${id}: RSS 설명 = 바뀐 것 줄${howto.length ? " + ‘이렇게 쓰세요:’ + 그 줄들" : ""} (실제 ${String(item.text).slice(0, 120)})`);
    ok(String(item.link || "").endsWith(`/updates#${id}`) && item.guid === `malhaebook-update-${id}`, `U-2 ${id}: 링크·guid 그대로`);
  }
  for (const word of OLD_EXAMPLES) ok(!feed.html.includes(word), `U-5 RSS 에 예전 예시 이름 ‘${word}’ 이 없다`);
});

// ── U-3: V22.9.171 묶음의 쓰는 법을 줄에 적힌 말 그대로 ─────────────────
await scene("U-3 쓰는 법 넷", async (fx) => {
  const saveLabel = (HOWTO[0]?.match(/‘([^’]+ 저장)’/) || [])[1] || "";
  const [, recordText = "", NAME = "", amountText = ""] = HOWTO[1]?.match(/‘(([^’\s]+) (\d+))’처럼/) || [];
  const listText = (HOWTO[2]?.match(/‘(\d+월 \d+일 내역)’/) || [])[1] || "";
  const moveText = (HOWTO[2]?.match(/‘(\d+월 \d+일 수정 \d{2}번 분류 [^’]+)’/) || [])[1] || "";
  ok(saveLabel && recordText && NAME && listText && moveText, `U-3 줄에서 단추·예문을 꺼냈다 (${[saveLabel, recordText, listText, moveText].join(" | ")})`);
  ok(moveText.endsWith(` 분류 ${NAME}`) && listText.slice(0, listText.indexOf("일") + 1) === moveText.slice(0, moveText.indexOf("일") + 1), "U-3 옮기는 예문은 같은 날·같은 이름이다");
  ok(HOWTO[3]?.includes("기록 수정의 분류 칸"), "U-3 넷째 줄은 웹 기록 수정의 분류 칸");
  const amount = Number(amountText);
  const LIMIT = 100000;
  // 0) 분류를 더하기 전(12-15)에 적은 기록 하나 — 기본 분류로 저장된다.
  globalThis.__AB_QA_FIXED_NOW_MS = START_MS;
  await kakao(fx, "텐트 팩 8000");
  const early = homeRows(fx).find((row) => Number(row.amount) === 8000);
  ok(early && early.category !== NAME && early.transaction_date === "2026-12-15", `U-3 더하기 전 기록은 다른 분류 (실제 ${early?.category} · ${early?.transaction_date})`);
  // 웹 수정에 쓸 앞 기록(12-10).
  fx.db.transactions.push({ id: "tx-v174-web", household_id: HOME, user_id: "user-bin", transaction_date: "2026-12-10", type: "expense", amount: 5000, category: "생활용품", memo: "랜턴 건전지", payment_method: "", source: "web_user", raw_text: "랜턴 건전지", created_at: "2026-12-10T03:00:00Z", updated_at: "2026-12-10T03:00:00Z" });
  // 1) 앞 판 꼴의 계획: 분류에 없는 이름의 지출 한도 줄.
  for (const [category, value] of [["외식", 300000], [NAME, LIMIT]]) fx.db.accountbook_budgets.push({ id: `b-v174-${category}`, household_id: HOME, month: MONTH, category, amount: value, created_at: "2026-12-01T00:00:00Z" });
  globalThis.__AB_QA_FIXED_NOW_MS = TODAY_MS;
  const view = await budgetPage(fx);
  const cats = strip(sectionOf(view.html, "pl2Cats"));
  ok(cats.includes("분류에 없는 이름이라") && cats.includes(NAME), `U-3 예산 화면이 분류에 없는 이름의 한도 줄을 알린다 (실제 ${cats.slice(0, 260)})`);
  ok(view.html.includes(`type="submit">${saveLabel}</button>`), `U-3 예산 화면의 저장 단추 = 줄에 적힌 ‘${saveLabel}’`);
  const fingerprint = (view.html.match(/name="plan_fingerprint" value="([^"]+)"/) || [])[1] || "";
  const form = new URLSearchParams({ household_id: HOME, month: MONTH, plan_fingerprint: fingerprint });
  for (const row of fx.db.accountbook_budgets.filter((item) => item.household_id === HOME && item.month === MONTH)) { form.append("budget_category", row.category); form.append("budget_amount", String(row.amount)); }
  const saved = await post(fx, "/my/budget-bulk/save", form);
  ok(saved.status === 303 && locationParam(saved, "msg") === "budget_saved_categories_added", `U-3 그대로 다시 저장 = 분류 넣음 (실제 ${saved.status} ${locationParam(saved, "msg")} ${locationParam(saved, "err")})`);
  eq(stored(fx), [{ name: NAME, type: "expense" }], `U-3 ‘${NAME}’ 이 이 가계부의 지출 분류가 된다`);
  // 2) 카톡 ‘캠핑 12000’.
  const reply = await kakao(fx, recordText);
  const row = homeRows(fx).find((item) => Number(item.amount) === amount);
  ok(row?.category === NAME && row?.transaction_date === "2026-12-16", `U-3 ‘${recordText}’ = 그 분류로 저장 (실제 ${row?.category} · ${row?.transaction_date})`);
  ok(reply.includes(`${NAME} ${amount.toLocaleString("en-US")}원 / ${LIMIT.toLocaleString("en-US")}원`), `U-3 저장 답의 예산 줄 (실제 ${reply.replace(/\s+/g, " ").slice(0, 200)})`);
  // 3) 카톡 지난 날 번호 보기 → 옮기기.
  const list = await kakao(fx, listText);
  ok(/01번 - 텐트 팩 \/ 8,000원/.test(list) && list.includes("2026-12-15"), `U-3 ‘${listText}’ = 그날 번호 목록 (실제 ${list.replace(/\s+/g, " ").slice(0, 200)})`);
  const moved = await kakao(fx, moveText);
  const after = homeRows(fx).find((item) => Number(item.amount) === 8000);
  ok(after?.category === NAME && after?.transaction_date === "2026-12-15" && moved.includes(`'${NAME}'`), `U-3 ‘${moveText}’ = 그날 01번만 옮김 (실제 ${after?.category} · ${moved.replace(/\s+/g, " ").slice(0, 120)})`);
  ok(homeRows(fx).find((item) => Number(item.amount) === amount)?.category === NAME && homeRows(fx).find((item) => item.id === "tx-v174-web")?.category === "생활용품", "U-3 다른 기록은 그대로");
  // 4) 웹 기록 수정의 분류 칸.
  const upd = await post(fx, "/my/update", { id: "tx-v174-web", household_id: HOME, month: MONTH, type: "expense", transaction_date: "2026-12-10", amount: "5000", memo: "랜턴 건전지", category: NAME, payment_method: "" });
  ok(locationParam(upd, "msg") === "updated" && homeRows(fx).find((item) => item.id === "tx-v174-web")?.category === NAME, `U-3 웹 분류 칸에 그 이름 = 옮김 (실제 ${upd.status} ${locationParam(upd, "msg")})`);
  const end = strip(sectionOf((await budgetPage(fx)).html, "pl2Cats"));
  ok(end.includes(`${NAME} 25,000 / 100,000원`), `U-3 예산 화면이 셋을 그 한도에 센다(12,000 + 8,000 + 5,000) (실제 ${end.slice(0, 200)})`);
});

// ── U-4·U-5: ‘내 분류’ 칸 ─────────────────────────────────────────
await scene("U-4 내 분류 칸", async (fx) => {
  const view = await keywordPage(fx);
  const panel = sectionOf(view.html, "ucPanel");
  const lead = strip((panel.match(/<p class="ucLead">[\s\S]*?<\/p>/) || [""])[0]);
  ok(view.status === 200 && lead.includes("기본 분류에 없는 이름(예: 캠핑)을 이 가계부의 분류로 더해요.") && lead.includes("기록에 분류 이름을 그대로 적거나(예: ‘캠핑 12000’)"), `U-4 안내 글의 예 (실제 ${lead.slice(0, 220)})`);
  ok(panel.includes('<input name="name" maxlength="80" required autocomplete="off" placeholder="예: 캠핑"/>'), "U-4 분류 이름 칸의 예 = ‘예: 캠핑’");
  ok(panel.includes('<input name="keywords" maxlength="600" autocomplete="off" placeholder="예: 텐트, 장작"/>'), "U-4 키워드 칸의 예 = ‘예: 텐트, 장작’");
  for (const word of OLD_EXAMPLES) ok(!panel.includes(word), `U-5 ‘내 분류’ 칸에 예전 예시 이름 ‘${word}’ 이 없다`);
  // 입력 칸의 예 그대로 더한다.
  const name = (panel.match(/name="name"[^>]*placeholder="예: ([^"]+)"/) || [])[1] || "";
  const keywords = (panel.match(/name="keywords"[^>]*placeholder="예: ([^"]+)"/) || [])[1] || "";
  const added = await post(fx, "/my/categories/add", { household_id: HOME, month: MONTH, name, type: "expense", keywords });
  ok(locationParam(added, "msg") === "category_added", `U-4 입력 칸 예시대로 더하기 = 더함 (실제 ${added.status} ${decodeURIComponent(String(added.location || ""))})`);
  for (const word of keywords.split(",").map((part) => part.trim()).filter(Boolean)) {
    const amount = word === "텐트" ? 30000 : 15000;
    await kakao(fx, `${word} ${amount}`);
    const row = homeRows(fx).find((item) => Number(item.amount) === amount);
    ok(row?.category === name, `U-4 키워드 ‘${word}’ 로 적은 ‘${word} ${amount}’ = ‘${name}’ (실제 ${row?.category})`);
  }
  const example = (lead.match(/\(예: ‘([^’]+)’\)/) || [])[1] || "";
  await kakao(fx, example);
  const row = homeRows(fx).find((item) => Number(item.amount) === Number(example.split(" ")[1]));
  ok(example && row?.category === name, `U-4 안내 글 예시 ‘${example}’ = ‘${name}’ (실제 ${row?.category})`);
});

delete globalThis.__AB_QA_FIXED_NOW_MS;
if (failures.length) {
  console.error(`FAIL: V22.9.174 업데이트 소식 쓰는 법 [${MODE}] — ${failures.length} of ${checks} checks`);
  for (const item of failures) console.error(` - ${item}`);
  process.exit(1);
}
console.log(`PASS: V22.9.174 업데이트 소식 쓰는 법 [${MODE}] — /updates·RSS 의 ‘이렇게 쓰세요’·그 쓰는 법을 줄에 적힌 말 그대로·‘내 분류’ 칸의 새 예시 (${checks} checks)`);
