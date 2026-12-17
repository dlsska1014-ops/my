// V22.9.174 업데이트 소식의 ‘이렇게 쓰세요’ 와 ‘내 분류’ 칸 예시 — 사용자 요청(2026-12-17: 채널 소식 카드에 적은 쓰는 법을 웹 업데이트 소식에도 적고, 예시는 지어낸 이름으로)의 검사.
//
// ── 무엇을 보나 ──
//  U-1 /updates: 묶음 원본에 howto 가 있는 묶음만 바뀐 것 목록 뒤에 ‘이렇게 쓰세요’ 소제목(h4)과 목록을 그리고, 줄은 원본 그대로다. V22.9.171 묶음의 줄은 아래 다섯이다.
//      howto 가 없는 묶음은 예전 꼴 그대로(소제목 없음). 소제목 규칙은 V22.9.125 눈금(14px·700 — 묶음 제목 18px 보다 작게)이고 /updates 에만 싣는다.
//  U-2 /updates.xml: howto 가 있는 묶음의 설명 = 바뀐 것 줄 + ‘이렇게 쓰세요:’ + 그 줄들. 링크·guid 는 그대로이고, 다른 항목의 설명은 바뀐 것 줄 그대로다.
//  U-3 V22.9.171 묶음의 쓰는 법 다섯을 줄에 적힌 말 그대로 해 본다(따옴표 안의 말을 줄에서 꺼내 쓴다 — 글과 동작이 따로 놀지 않게). 폼은 화면이 그린 것을 그대로 보낸다.
//      ① 앞 판 꼴의 계획(분류에 없는 이름의 한도 줄)이 있으면 편집 칸이 접혀 있고(줄에 적은 ‘…고치기’), 그 안의 단추(‘이번 달 계획 저장’)로 다시 저장하면 그 이름이 지출 분류가 된다.
//      ② 구성원 화면에는 저장 단추가 없고 보내도 막힌다. 저장 뒤 안내 글이 분류로 더했다고 알린다(U-3b: 분류 30개가 찬 가계부는 다 더하지 못했다고 알리고 더하지 않는다).
//      ③ 카톡 1:1·단톡방·웹 빠른 입력에서 그 이름을 적으면 그 분류로 저장되고, 카톡 답과 웹 기록 목록에 그 분류가 보인다.
//      ④ ‘12월 15일 내역’ → 그날 번호 목록, ‘12월 15일 수정 01번 분류 캠핑’ → 그날 01번의 분류만 바뀐다(다른 기록·칸은 그대로). 같은 말로 수입 기록은 옮기지 않는다(줄이 ‘지출’ 인 까닭).
//      ⑤ 웹 기록 수정 화면의 분류 칸(적을 수 있는 칸 — 제안 목록은 기본 분류뿐이라 이름을 적는다, 추적표 V174:F-6)에 적어 저장하면 그 기록의 분류만 바뀐다.
//      끝에 예산 화면이 모두 그 한도에 센다.
//  U-4 ‘내 분류’ 칸: 안내 글의 예(‘(예: 캠핑)’·‘(예: ‘캠핑 12000’)’)와 입력 칸의 예(‘예: 캠핑’·‘예: 텐트, 장작’). 화면의 더하기 폼에 입력 칸 예시를 넣어 그대로 보내면(구분은 기본 지출)
//      ‘텐트 30000’·‘장작 15000’ 이 그 분류로, 안내 글 예시대로 적은 ‘캠핑 12000’ 이 그 분류로 저장된다.
//  U-5 업데이트 소식·RSS·‘내 분류’ 칸·카톡 ‘분류 추가’ 안내에 예전 예시의 낱말(아래 OLD_EXAMPLES)이 없다.
//  U-6 렌더러를 모듈 소스에서 꺼내(acorn — escapeHtml·safeArray 도 그 모듈의 것) 지어낸 묶음으로 그린다: howto 의 `<`·`&`·따옴표가 화면·RSS 에서 이스케이프되고,
//      howto 가 배열이 아니거나 빈 배열이면 없는 것과 같은 바이트다. 꺼낸 렌더러로 그린 실제 묶음 목록이 /updates 의 것과 같은지도 본다(번들과 모듈이 같은 코드인지).
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로만 보며 네트워크를 쓰지 않는다. 이름·금액은 모두 지어낸 것이다.
// 실행: node validation/validate-v229174-updates-howto.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { readFileSync } from "node:fs";
import { parse } from "../tools/vendor/acorn.mjs";
import { kakaoGroupLinkItemSettingsKey } from "../src/index.js";
import { BASE, fixture, formFields, page, post, putSetting, skill } from "./lib-audit-v22934.mjs";

const ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1";
const MODE = ABSENT ? "분류 표 없음" : "분류 표 있음";
const HOME = "house-home";
const MONTH = "2026-12";
const OWNER = "user-bin";
const MEMBER = "user-wifi";
const SELECT_KEY = `kakao_selected_household_v2251:${OWNER}`;
const ROOM = "v229174-room-key";
const START_MS = Date.parse("2026-12-15T15:00:00+09:00");
const TODAY_MS = Date.parse("2026-12-16T10:00:00+09:00");
// 사용자가 고른 줄(2026-12-17 — 12-16 채널 소식 ‘■ 이렇게 쓰세요’ 넷에서, Codex 처음 검토가 짚은 조건(접힌 편집 칸·저장할 수 있는 사람·저장 뒤 안내·‘지출’)을 더했다).
const EXPECTED_HOWTO_V229171 = Object.freeze([
  "예산 화면에 직접 적은 한도 항목은 ‘예산·예상 수입 고치기’를 펼쳐 ‘이번 달 계획 저장’을 한 번 더 누르면 이 가계부의 분류로 들어갑니다.",
  "계획은 예산을 고칠 수 있는 사람만 저장할 수 있고, 분류로 들어갔는지는 저장 뒤 나오는 안내 글로 알 수 있습니다.",
  "그 뒤에는 ‘캠핑 12000’처럼 분류 이름을 그대로 적으면 그 분류로 저장되고 그 예산에 셈합니다. 저장된 분류는 카톡 답과 웹 기록에 보입니다.",
  "이미 적은 지출은 카톡에서 ‘12월 15일 내역’으로 번호를 보고 ‘12월 15일 수정 01번 분류 캠핑’처럼 보내면 그 분류로 옮겨집니다.",
  "웹에서는 기록 수정의 분류 칸에 그 이름을 적어 저장하면 됩니다.",
]);
// 예전 예시의 낱말(‘안전화면’ 은 다른 낱말이라 뺀다).
const OLD_EXAMPLES = Object.freeze([["소모품비", /소모품비/], ["안전보건", /안전보건/], ["안전화", /안전화(?!면)/], ["장갑", /장갑/]]);
const MEMBER_NOTE = "가계부 소유자 또는 관리자만 계획을 바꿀 수 있어요.";
const ADDED_NOTE = "분류에 없던 이름은 이 가계부의 분류로 더했어요.";
const FULL_NOTE = "분류는 30개까지라 분류에 없던 이름을 다 더하지 못했어요.";
const HOWTO_CSS = ".pubUpdate h4{margin:12px 0 4px;font-size:14px;font-weight:700;line-height:1.5}";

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
const decode = (s) => String(s || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const strip = (html) => String(html || "").replace(/<style>[\s\S]*?<\/style>/g, " ").replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const sectionOf = (html, cls) => (String(html || "").match(new RegExp(`<section class="[^"]*\\b${cls}\\b[^"]*"[\\s\\S]*?</section>`)) || [""])[0];
const locationParam = (res, name) => new URL(res.location || "/", BASE).searchParams.get(name) || "";
const lisOf = (html) => [...String(html || "").matchAll(/<li>([^<]*)<\/li>/g)].map((m) => decode(m[1]));
const actionOf = (form) => decode((String(form || "").match(/<form\b[^>]*\baction="([^"]+)"/) || [])[1] || "");
const reEscape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const oneLine = (s) => String(s || "").replace(/\s+/g, " ").slice(0, 220);
// 여는 태그 자리에서 짝이 맞는 닫는 태그까지(안에 같은 태그가 또 있어도).
function elementFrom(html, open, tag) {
  const text = String(html || "");
  const start = text.indexOf(open);
  if (start < 0) return "";
  const re = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return text.slice(start, m.index + m[0].length);
  }
  return "";
}

function functionsFrom(path, names) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const body = parse(source, { ecmaVersion: "latest", sourceType: "module" }).body;
  return names.map((name) => { const node = body.find((n) => n.type === "FunctionDeclaration" && n.id?.name === name); return node ? source.slice(node.start, node.end) : ""; });
}
function resetIsolate() {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"]) globalThis[name]?.clear?.();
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
async function kakao(fx, text, options = {}) {
  resetIsolate();
  globalThis.__AB_QA_FIXED_NOW_MS += 20000;
  return String(await skill(fx, text, options));
}
const parseJson = (value, fallback) => (typeof value === "string" ? JSON.parse(value || JSON.stringify(fallback)) : value ?? fallback);
function stored(fx) {
  if (!ABSENT) return (fx.db.accountbook_categories || []).filter((row) => row.household_id === HOME).map((row) => ({ name: row.name, type: row.type }));
  const row = fx.db.accountbook_settings.find((item) => item.key === `custom_categories:${HOME}`);
  const list = row ? parseJson(row.value, []) : [];
  return (Array.isArray(list) ? list : []).map((item) => ({ name: item.name, type: item.type }));
}
const homeRows = (fx) => fx.db.transactions.filter((row) => row.household_id === HOME && !row.deleted_at);
const KEYS = ["type", "transaction_date", "amount", "category", "memo", "payment_method", "user_id"];
const snapshot = (fx) => new Map(homeRows(fx).map((row) => [row.id, Object.fromEntries(KEYS.map((key) => [key, key === "amount" ? Number(row[key]) : String(row[key] ?? "")]))]));
// 앞뒤 두 모습에서 바뀐 기록과 칸: [[id, [칸…]]…](없어지거나 생긴 기록은 ‘없음’·‘새로’).
function changes(before, after) {
  const out = [];
  for (const [id, was] of before) { const now = after.get(id); if (!now) { out.push([id, ["없음"]]); continue; } const keys = KEYS.filter((key) => was[key] !== now[key]); if (keys.length) out.push([id, keys]); }
  for (const id of after.keys()) if (!before.has(id)) out.push([id, ["새로"]]);
  return out;
}
const txRow = (id, date, amount, category, memo) => ({ id, household_id: HOME, user_id: OWNER, transaction_date: date, type: "expense", amount, category, memo, payment_method: "", source: "web_user", raw_text: memo, created_at: `${date}T03:00:00Z` });
const budgetPage = (fx, options) => page(fx, `/budgets?month=${MONTH}&household_id=${HOME}`, options);
const keywordPage = (fx) => page(fx, `/keyword-guide?month=${MONTH}&household_id=${HOME}`);

const V171 = ENTRIES.find((entry) => entry.versions.includes("V22.9.171"));
const HOWTO = Array.isArray(V171?.howto) ? V171.howto : [];

// ── U-1·U-2·U-5: 업데이트 소식과 RSS ─────────────────────────────────
await scene("U-1 /updates", async (fx) => {
  eq(HOWTO, EXPECTED_HOWTO_V229171, "U-1 V22.9.171 묶음 원본의 ‘이렇게 쓰세요’ 다섯");
  const withHowto = ENTRIES.filter((entry) => entry.howto !== undefined);
  ok(withHowto.map(idOf).includes("v229171"), "U-1 howto 가 있는 묶음에 V22.9.171 이 있다");
  for (const entry of withHowto) ok(Array.isArray(entry.howto) && entry.howto.length >= 1 && entry.howto.length <= 5 && entry.howto.every((line) => typeof line === "string" && line.length <= 90 && /니다\.$/.test(line)), `U-1 ${idOf(entry)}: howto 는 1~5줄(없으면 키를 두지 않는다), 한 줄 90자 이내, ‘…니다.’ 로 끝난다`);
  const view = await page(fx, "/updates");
  ok(view.status === 200, `U-1 /updates 200 (실제 ${view.status})`);
  const blocks = new Map([...view.html.matchAll(/<div class="pubUpdate" id="(v\d+)">([\s\S]*?)<\/div>/g)].map((m) => [m[1], m[2]]));
  eq([...blocks.keys()], ENTRIES.map(idOf), "U-1 화면의 묶음 차례 = 원본 차례");
  for (const entry of ENTRIES) {
    const id = idOf(entry);
    const parts = (blocks.get(id) || "").match(/^<h3>[\s\S]*?<\/h3><p class="pubMeta">[^<]*<\/p>(?:<ul>([\s\S]*?)<\/ul>)?(?:<h4>이렇게 쓰세요<\/h4><ul class="pubHowto">([\s\S]*?)<\/ul>)?$/);
    const howto = Array.isArray(entry.howto) ? entry.howto : [];
    ok(Boolean(parts), `U-1 ${id}: 묶음 꼴 = 제목·판 번호·바뀐 것 목록·(쓰는 법) (실제 ${oneLine(blocks.get(id)).slice(0, 160)})`);
    eq(lisOf(parts?.[1]), entry.items, `U-1 ${id}: 바뀐 것 목록이 먼저다`);
    if (!howto.length) { ok(parts?.[2] === undefined && !(blocks.get(id) || "").includes("<h4"), `U-1 ${id}: howto 가 없는 묶음은 예전 꼴(소제목 없음)`); continue; }
    ok(parts?.[2] !== undefined, `U-1 ${id}: 바뀐 것 목록 바로 뒤에 ‘이렇게 쓰세요’ 소제목과 목록, 그 뒤에 묶음이 끝난다`);
    eq(lisOf(parts?.[2]), howto, `U-1 ${id}: ‘이렇게 쓰세요’ 줄 = 원본`);
  }
  eq((view.html.match(/<h4>이렇게 쓰세요<\/h4>/g) || []).length, withHowto.length, "U-1 소제목 수 = howto 가 있는 묶음 수");
  eq(view.html.split(HOWTO_CSS).length - 1, 1, "U-1 소제목 규칙은 V22.9.125 눈금 안(14px·700 — 묶음 제목 18px 보다 작다)이고 한 번 실린다");
  for (const path of ["/", "/guides", "/faq", "/kakao-guide"]) {
    const other = await page(fx, path);
    ok(other.status === 200 && !other.html.includes(".pubUpdate h4{"), `U-1 소제목 규칙은 /updates 에만 싣는다 — ${path} 에는 없다 (${other.status})`);
  }
  for (const [word, re] of OLD_EXAMPLES) ok(!re.test(view.html), `U-5 /updates 에 예전 예시 낱말 ‘${word}’ 이 없다`);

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
  for (const [word, re] of OLD_EXAMPLES) ok(!re.test(feed.html), `U-5 RSS 에 예전 예시 낱말 ‘${word}’ 이 없다`);
});

// ── U-6: 렌더러를 모듈 소스에서 꺼내 지어낸 묶음으로 ─────────────────────
await scene("U-6 이스케이프와 이상한 값", async (fx) => {
  const NAMES = ["publicUpdateIdV229143", "publicUpdateVersionsLabelV229143", "publicUpdatesListV229143", "publicUpdateHowtoV229174", "publicUpdateFeedTextV229174", "publicUpdatesRfc822V229143", "handlePublicUpdatesFeedV229143"];
  const sources = [
    ...functionsFrom("../src/modules/public/content-pages.js", NAMES),
    ...functionsFrom("../src/modules/domain/transactions-core.js", ["escapeHtml"]),
    ...functionsFrom("../src/modules/admin/backup-compare.js", ["safeArray"]),
  ];
  ok(sources.every(Boolean), `U-6 렌더러 일곱과 escapeHtml·safeArray 를 모듈에서 찾았다 (없음 ${[...NAMES, "escapeHtml", "safeArray"].filter((_, i) => !sources[i]).join(",") || "-"})`);
  const build = (list) => new Function("publicBaseUrl", "PUBLIC_UPDATES_V229143", `${sources.join("\n")}\nreturn { escapeHtml, ${NAMES.join(", ")} };`)(() => BASE, list);
  const feedOf = async (list) => build(list).handlePublicUpdatesFeedV229143({}, new URL(`${BASE}/updates.xml`)).text();
  // 꺼낸 렌더러가 번들이 그린 것과 같은 코드인지: 실제 묶음 목록을 그려 /updates 에 그대로 있는지 본다.
  const view = await page(fx, "/updates");
  ok(view.html.includes(build([]).publicUpdatesListV229143(ENTRIES)), "U-6 꺼낸 렌더러로 그린 묶음 목록 = /updates 의 것(번들과 모듈이 같은 코드)");
  eq(await feedOf(ENTRIES), (await page(fx, "/updates.xml")).html, "U-6 꺼낸 렌더러로 만든 RSS = /updates.xml 의 바이트");
  const { escapeHtml } = build([]);
  const base = { date: "2026-12-17", versions: ["V22.9.999"], title: "지어낸 묶음 <b>", items: ["바뀐 것 <i>줄</i> & 끝입니다."] };
  const tricky = "<em>강조</em> & \"큰따옴표\" 'ㅇ' 줄입니다.";
  const html = build([]).publicUpdatesListV229143([{ ...base, howto: [tricky] }]);
  ok(html.includes(`<h4>이렇게 쓰세요</h4><ul class="pubHowto"><li>${escapeHtml(tricky)}</li></ul></div>`), `U-6 화면: howto 줄을 escapeHtml 로 그린다 (실제 ${oneLine(html.slice(html.indexOf("<h4>"))).slice(0, 200)})`);
  ok(html.includes("&lt;em&gt;강조&lt;/em&gt; &amp; &quot;큰따옴표&quot; &#39;ㅇ&#39; 줄입니다.") && !/<em>|<i>|<b>/.test(html), "U-6 화면: 줄 속 <·&·따옴표가 글자로 남고 태그가 되지 않는다");
  const xml = await feedOf([{ ...base, howto: [tricky] }]);
  const description = (xml.match(/<description>([^<]*)<\/description>\s*<\/item>/) || [])[1];
  eq(description, escapeHtml(`${base.items[0]} 이렇게 쓰세요: ${tricky}`), "U-6 RSS: 설명 = 바뀐 것 줄 + ‘이렇게 쓰세요:’ + 그 줄, 모두 이스케이프");
  ok(!/<em>|<i>/.test(xml), "U-6 RSS: 줄 속 태그가 태그로 남지 않는다");
  const plain = build([]).publicUpdatesListV229143([base]);
  const plainXml = await feedOf([base]);
  ok(!plain.includes("<h4") && !plainXml.includes("이렇게 쓰세요"), "U-6 howto 가 없는 묶음 = 소제목·‘이렇게 쓰세요:’ 없음");
  for (const [label, value] of [["null", null], ["빈 배열", []], ["글", "줄입니다."], ["객체", { 0: "줄입니다.", length: 1 }], ["undefined", undefined]]) {
    eq(build([]).publicUpdatesListV229143([{ ...base, howto: value }]), plain, `U-6 화면: howto 가 ${label}이면 없는 것과 같은 바이트`);
    eq(await feedOf([{ ...base, howto: value }]), plainXml, `U-6 RSS: howto 가 ${label}이면 없는 것과 같은 바이트`);
  }
});

// ── U-3: V22.9.171 묶음의 쓰는 법을 줄에 적힌 말 그대로 ─────────────────
await scene("U-3 쓰는 법 다섯", async (fx) => {
  const openLabel = (HOWTO[0]?.match(/‘([^’]+ 고치기)’를 펼쳐/) || [])[1] || "";
  const saveLabel = (HOWTO[0]?.match(/‘([^’]+ 저장)’/) || [])[1] || "";
  const [, recordText = "", NAME = "", amountText = ""] = HOWTO[2]?.match(/‘(([^’\s]+) (\d+))’처럼/) || [];
  const listText = (HOWTO[3]?.match(/‘(\d+월 \d+일 내역)’/) || [])[1] || "";
  const moveText = (HOWTO[3]?.match(/‘(\d+월 \d+일 수정 \d{2}번 분류 [^’]+)’/) || [])[1] || "";
  ok(openLabel && saveLabel && recordText && NAME && listText && moveText, `U-3 줄에서 칸 이름·단추·예문을 꺼냈다 (${[openLabel, saveLabel, recordText, listText, moveText].join(" | ")})`);
  ok(Boolean(HOWTO[1]?.includes("예산을 고칠 수 있는 사람만") && HOWTO[1]?.includes("저장 뒤 나오는 안내 글")), "U-3 둘째 줄은 저장할 수 있는 사람과 저장 뒤 안내 글");
  ok(Boolean(HOWTO[2]?.endsWith("저장된 분류는 카톡 답과 웹 기록에 보입니다.")), "U-3 셋째 줄 끝은 저장된 분류가 보이는 곳");
  ok(Boolean(HOWTO[3]?.startsWith("이미 적은 지출은")), "U-3 넷째 줄은 지출을 옮긴다고 적는다");
  ok(moveText.endsWith(` 분류 ${NAME}`) && listText.slice(0, listText.indexOf("일") + 1) === moveText.slice(0, moveText.indexOf("일") + 1), "U-3 옮기는 예문은 같은 날·같은 이름이다");
  ok(Boolean(HOWTO[4]?.includes("기록 수정의 분류 칸")), "U-3 다섯째 줄은 웹 기록 수정의 분류 칸");
  const amount = Number(amountText);
  const LIMIT = 100000;
  // 0) 분류를 더하기 전(12-15)에 카톡으로 적은 기록 셋 — 지출 둘(기본 분류)과 수입 하나.
  globalThis.__AB_QA_FIXED_NOW_MS = START_MS;
  await kakao(fx, "텐트 팩 8000");
  await kakao(fx, "점심 9500");
  await kakao(fx, "급여 100000 수입");
  const day = homeRows(fx).filter((row) => row.transaction_date === "2026-12-15");
  const tent = day.find((row) => Number(row.amount) === 8000);
  const lunch = day.find((row) => Number(row.amount) === 9500);
  const pay = day.find((row) => Number(row.amount) === 100000);
  ok(day.length === 3 && tent && tent.category !== NAME && lunch && lunch.category !== NAME && pay?.type === "income", `U-3 더하기 전 그날 기록 셋(지출 둘·수입 하나, 그 이름 아님) (실제 ${JSON.stringify(day.map((row) => [row.memo, row.type, row.category]))})`);
  // 웹 수정에 쓸 앞 기록(12-10)과 오늘의 다른 기록.
  fx.db.transactions.push(txRow("tx-v174-web", "2026-12-10", 5000, "생활용품", "랜턴 건전지"));
  fx.db.transactions.push(txRow("tx-v174-today", "2026-12-16", 4500, "카페/간식", "커피"));
  // 1) 앞 판 꼴의 계획: 분류에 없는 이름의 지출 한도 줄.
  for (const [category, value] of [["외식", 300000], [NAME, LIMIT]]) fx.db.accountbook_budgets.push({ id: `b-v174-${category}`, household_id: HOME, month: MONTH, category, amount: value, created_at: "2026-12-01T00:00:00Z" });
  globalThis.__AB_QA_FIXED_NOW_MS = TODAY_MS;
  const view = await budgetPage(fx);
  const cats = strip(sectionOf(view.html, "pl2Cats"));
  ok(cats.includes("분류에 없는 이름이라") && cats.includes(NAME), `U-3 예산 화면이 분류에 없는 이름의 한도 줄을 알린다 (실제 ${cats.slice(0, 260)})`);
  const editor = elementFrom(view.html, '<details class="k2Card pl2Edit" id="plan"', "details");
  ok(editor.startsWith('<details class="k2Card pl2Edit" id="plan">'), `U-3 계획이 있으면 편집 칸이 접혀 있다(줄의 ‘펼쳐’) (실제 ${editor.slice(0, 60)})`);
  ok(editor.includes(`><summary><span><b>${openLabel}</b>`), `U-3 접힌 칸의 이름 = 줄에 적힌 ‘${openLabel}’ (실제 ${oneLine(editor).slice(0, 120)})`);
  ok(editor.includes(`type="submit">${saveLabel}</button>`), `U-3 그 칸 안의 저장 단추 = 줄에 적힌 ‘${saveLabel}’`);
  const planForm = formFields(view.html, "/my/budget-bulk/save");
  ok(planForm.found && editor.includes(planForm.form) && planForm.fields.getAll("budget_category").includes(NAME), "U-3 화면의 계획 폼은 접힌 칸 안에 있고 그 한도 줄을 싣는다");
  // 2) 구성원 화면에는 저장 단추가 없고, 보내도 막힌다.
  const memberCookie = await fx.cookieFor(MEMBER);
  const memberView = await budgetPage(fx, { cookie: memberCookie });
  ok(memberView.status === 200 && !memberView.html.includes(`${saveLabel}</button>`) && memberView.html.includes(MEMBER_NOTE), `U-3 구성원 화면에는 저장 단추 대신 ‘${MEMBER_NOTE}’ (실제 ${memberView.status} ${memberView.location})`);
  const memberSave = await post(fx, actionOf(planForm.form), planForm.fields, { cookie: memberCookie });
  ok(locationParam(memberSave, "err") === "write_not_allowed" && stored(fx).length === 0, `U-3 구성원이 보내면 막히고 분류도 그대로 (실제 ${memberSave.status} ${locationParam(memberSave, "err")})`);
  // 3) 소유자가 화면의 폼을 그대로 보낸다 → 분류가 되고 안내 글이 알린다.
  const saved = await post(fx, actionOf(planForm.form), planForm.fields);
  ok(saved.status === 303 && locationParam(saved, "msg") === "budget_saved_categories_added", `U-3 그대로 다시 저장 = 분류 넣음 (실제 ${saved.status} ${locationParam(saved, "msg")} ${locationParam(saved, "err")})`);
  eq(stored(fx), [{ name: NAME, type: "expense" }], `U-3 ‘${NAME}’ 이 이 가계부의 지출 분류가 된다`);
  ok(strip((await page(fx, saved.location)).html).includes(ADDED_NOTE), `U-3 저장 뒤 안내 글이 ‘${ADDED_NOTE}’ 라고 알린다`);
  // 4) 카톡 1:1·단톡방·웹 빠른 입력에 그 이름을 적는다.
  const reply = await kakao(fx, recordText);
  const row = homeRows(fx).find((item) => Number(item.amount) === amount);
  ok(row?.category === NAME && row?.transaction_date === "2026-12-16", `U-3 ‘${recordText}’ = 그 분류로 저장 (실제 ${row?.category} · ${row?.transaction_date})`);
  ok(reply.includes(` / ${NAME} · 💸 지출 저장했어요.`), `U-3 카톡 답에 저장된 분류가 보인다 (실제 ${oneLine(reply)})`);
  ok(reply.includes(`${NAME} ${amount.toLocaleString("en-US")}원 / ${LIMIT.toLocaleString("en-US")}원`), `U-3 저장 답의 예산 줄 (실제 ${oneLine(reply)})`);
  putSetting(fx, kakaoGroupLinkItemSettingsKey(ROOM), JSON.stringify({ group_key: ROOM, household_id: HOME, household_name: "우리집 생활비" }));
  const roomReply = await kakao(fx, `@말해가계부 ${NAME} 7000`, { groupKey: ROOM });
  const roomRow = homeRows(fx).find((item) => Number(item.amount) === 7000);
  ok(roomRow?.category === NAME && roomReply.includes(` / ${NAME} · 💸 지출 저장했어요.`), `U-3 단톡방 ‘@말해가계부 ${NAME} 7000’ = 그 분류, 답에 분류가 보인다 (실제 ${roomRow?.category} · ${oneLine(roomReply)})`);
  const home = await page(fx, `/app?month=${MONTH}&household_id=${HOME}&quick=1`);
  const quick = formFields(home.html, "/admin/transactions");
  ok(quick.found && quick.fields.get("type") === "expense" && quick.fields.get("category") === "", `U-3 홈 빠른 입력 폼(구분은 기본 지출, 분류 칸은 비어 있어 자동 추천) (실제 ${quick.found} ${quick.fields?.get?.("type")} ${quick.fields?.get?.("category")})`);
  quick.fields.set("raw_text", `${NAME} 9000`); quick.fields.set("amount", "9000"); quick.fields.set("memo", NAME);
  const quickSaved = await post(fx, actionOf(quick.form), quick.fields);
  const quickRow = homeRows(fx).find((item) => Number(item.amount) === 9000);
  ok(locationParam(quickSaved, "msg") === "added" && quickRow?.category === NAME && quickRow?.source === "web_user", `U-3 웹 빠른 입력에 그 이름 = 그 분류 (실제 ${locationParam(quickSaved, "msg")} · ${quickRow?.category})`);
  const listView = await page(fx, `/app?month=${MONTH}&household_id=${HOME}&tab=transactions`);
  const article = (listView.html.match(new RegExp(`<article class="v8-tx" id="tx-${reEscape(row?.id || "-")}"[\\s\\S]*?</article>`)) || [""])[0];
  ok(new RegExp(`<span class="v8-tx-meta"><i class="srOnly">[^<]*</i>${reEscape(NAME)} · `).test(article), `U-3 웹 기록 목록에 저장된 분류가 보인다 (실제 ${oneLine(strip(article)).slice(0, 120)})`);
  // 5) 카톡 지난 날 번호 보기 → 01번만 옮기기 → 수입 기록은 옮기지 않기.
  const list = await kakao(fx, listText);
  const seqOf = new Map([...list.matchAll(/(\d{2,3})번 - ([^/\n]+?) \/ (?:수입 )?([\d,]+)원/g)].map((m) => [Number(m[3].replace(/,/g, "")), m[1]]));
  ok(seqOf.get(8000) === "01" && seqOf.has(9500) && seqOf.has(100000) && list.includes("2026-12-15"), `U-3 ‘${listText}’ = 그날 번호 목록(텐트 팩이 01번) (실제 ${oneLine(list)})`);
  const before = snapshot(fx);
  const moved = await kakao(fx, moveText);
  eq(changes(before, snapshot(fx)), [[tent?.id, ["category"]]], `U-3 ‘${moveText}’ = 그날 01번의 분류만 바뀐다(다른 기록·칸 그대로)`);
  ok(snapshot(fx).get(tent?.id)?.category === NAME, `U-3 01번이 ‘${NAME}’ 으로 (답 ${oneLine(moved).slice(0, 120)})`);
  const incomeMove = moveText.replace(/수정 \d{2}번/, `수정 ${seqOf.get(100000)}번`);
  const beforeIncome = snapshot(fx);
  const refused = await kakao(fx, incomeMove);
  eq(changes(beforeIncome, snapshot(fx)), [], `U-3 ‘${incomeMove}’ = 수입 기록은 그대로`);
  ok(refused.includes(`‘${NAME}’ 분류는 지출 분류라서 수입 기록에 넣지 않았어요.`), `U-3 수입 기록에는 지출 분류를 넣지 않는다고 답한다 (실제 ${oneLine(refused).slice(0, 120)})`);
  // 6) 웹 기록 수정 화면의 분류 칸.
  const edit = await page(fx, `/transactions/edit?id=tx-v174-web&household_id=${HOME}&month=${MONTH}`);
  const editForm = formFields(edit.html, "/admin/update");
  const catInput = (String(editForm.form || "").match(/<input\b[^>]*\bname="category"[^>]*>/) || [""])[0];
  ok(edit.status === 200 && editForm.found && /\blist="categoryList"/.test(catInput) && !/\b(readonly|disabled)\b/.test(catInput), `U-3 웹 기록 수정 화면의 분류 칸은 적을 수 있는 칸(제안 목록이 붙음) (실제 ${edit.status} ${catInput})`);
  editForm.fields.set("category", NAME);
  const beforeWeb = snapshot(fx);
  const upd = await post(fx, actionOf(editForm.form), editForm.fields);
  ok(locationParam(upd, "msg") === "updated", `U-3 웹 수정 저장 (실제 ${upd.status} ${upd.decoded.slice(0, 120)})`);
  eq(changes(beforeWeb, snapshot(fx)), [["tx-v174-web", ["category"]]], "U-3 웹 분류 칸에 그 이름 = 그 기록의 분류만 바뀐다");
  // 끝: 예산 화면이 다섯을 그 한도에 센다.
  const total = amount + 7000 + 9000 + 8000 + 5000;
  const end = strip(sectionOf((await budgetPage(fx)).html, "pl2Cats"));
  ok(end.includes(`${NAME} ${total.toLocaleString("en-US")} / ${LIMIT.toLocaleString("en-US")}원`), `U-3 예산 화면이 다섯을 그 한도에 센다(1:1·단톡방·빠른 입력·카톡 옮김·웹 수정 = ${total.toLocaleString("en-US")}) (실제 ${end.slice(0, 200)})`);
});

// ── U-3b: 분류 30개가 찬 가계부 ─────────────────────────────────────
await scene("U-3b 분류 30개", async (fx) => {
  const [, , NAME = ""] = HOWTO[2]?.match(/‘(([^’\s]+) (\d+))’처럼/) || [];
  const names = Array.from({ length: 30 }, (_, i) => `지은분류${String(i + 1).padStart(2, "0")}`);
  if (ABSENT) putSetting(fx, `custom_categories:${HOME}`, JSON.stringify(names.map((name) => ({ name, type: "expense" }))));
  else for (const [i, name] of names.entries()) fx.db.accountbook_categories.push({ id: `c-v174-${i}`, household_id: HOME, name, type: "expense", created_at: "2026-12-01T00:00:00Z" });
  fx.db.accountbook_budgets.push({ id: "b-v174-full", household_id: HOME, month: MONTH, category: NAME, amount: 100000, created_at: "2026-12-01T00:00:00Z" });
  const planForm = formFields((await budgetPage(fx)).html, "/my/budget-bulk/save");
  const saved = await post(fx, actionOf(planForm.form), planForm.fields);
  ok(locationParam(saved, "msg") === "budget_saved_categories_full", `U-3b 30개가 찬 가계부의 저장 (실제 ${locationParam(saved, "msg")} ${locationParam(saved, "err")})`);
  ok(stored(fx).length === 30 && !stored(fx).some((item) => item.name === NAME), "U-3b 그 이름은 더하지 않는다");
  ok(strip((await page(fx, saved.location)).html).includes(FULL_NOTE), `U-3b 저장 뒤 안내 글이 ‘${FULL_NOTE}’ 라고 알린다`);
});

// ── U-4·U-5: ‘내 분류’ 칸 ─────────────────────────────────────────
await scene("U-4 내 분류 칸", async (fx) => {
  const view = await keywordPage(fx);
  const panel = sectionOf(view.html, "ucPanel");
  const lead = strip((panel.match(/<p class="ucLead">[\s\S]*?<\/p>/) || [""])[0]);
  ok(view.status === 200 && lead.includes("기본 분류에 없는 이름(예: 캠핑)을 이 가계부의 분류로 더해요.") && lead.includes("기록에 분류 이름을 그대로 적거나(예: ‘캠핑 12000’)"), `U-4 안내 글의 예 (실제 ${lead.slice(0, 220)})`);
  ok(panel.includes('<input name="name" maxlength="80" required autocomplete="off" placeholder="예: 캠핑"/>'), "U-4 분류 이름 칸의 예 = ‘예: 캠핑’");
  ok(panel.includes('<input name="keywords" maxlength="600" autocomplete="off" placeholder="예: 텐트, 장작"/>'), "U-4 키워드 칸의 예 = ‘예: 텐트, 장작’");
  for (const [word, re] of OLD_EXAMPLES) ok(!re.test(panel), `U-5 ‘내 분류’ 칸에 예전 예시 낱말 ‘${word}’ 이 없다`);
  // 화면의 더하기 폼에 입력 칸의 예를 넣어 그대로 보낸다(구분은 화면의 기본값).
  const name = (panel.match(/name="name"[^>]*placeholder="예: ([^"]+)"/) || [])[1] || "";
  const keywords = (panel.match(/name="keywords"[^>]*placeholder="예: ([^"]+)"/) || [])[1] || "";
  const addForm = formFields(view.html, "/my/categories/add");
  ok(addForm.found && addForm.fields.get("type") === "expense" && addForm.fields.get("household_id") === HOME, `U-4 더하기 폼의 구분은 기본 지출, 이 가계부 (실제 ${addForm.found} ${addForm.fields?.get?.("type")} ${addForm.fields?.get?.("household_id")})`);
  addForm.fields.set("name", name);
  addForm.fields.set("keywords", keywords);
  const added = await post(fx, actionOf(addForm.form), addForm.fields);
  ok(locationParam(added, "msg") === "category_added", `U-4 입력 칸 예시대로 더하기 = 더함 (실제 ${added.status} ${added.decoded.slice(0, 160)})`);
  eq(stored(fx), [{ name, type: "expense" }], `U-4 ‘${name}’ 이 지출 분류가 된다`);
  for (const word of keywords.split(",").map((part) => part.trim()).filter(Boolean)) {
    const amount = word === "텐트" ? 30000 : 15000;
    await kakao(fx, `${word} ${amount}`);
    const row = homeRows(fx).find((item) => Number(item.amount) === amount);
    ok(row?.category === name, `U-4 키워드 ‘${word}’ 로 적은 ‘${word} ${amount}’ = ‘${name}’ (실제 ${row?.category})`);
  }
  const example = (lead.match(/\(예: ‘([^’]+)’\)/) || [])[1] || "";
  await kakao(fx, example);
  const row = homeRows(fx).find((item) => Number(item.amount) === Number(example.split(" ")[1]));
  ok(Boolean(example) && row?.category === name, `U-4 안내 글 예시 ‘${example}’ = ‘${name}’ (실제 ${row?.category})`);
  const help = await kakao(fx, "분류 추가");
  ok(help.includes("분류·키워드") && OLD_EXAMPLES.every(([, re]) => !re.test(help)), `U-5 카톡 ‘분류 추가’ 안내에 예전 예시 낱말이 없다 (실제 ${oneLine(help).slice(0, 120)})`);
});

delete globalThis.__AB_QA_FIXED_NOW_MS;
if (failures.length) {
  console.error(`FAIL: V22.9.174 업데이트 소식 쓰는 법 [${MODE}] — ${failures.length} of ${checks} checks`);
  for (const item of failures) console.error(` - ${item}`);
  process.exit(1);
}
console.log(`PASS: V22.9.174 업데이트 소식 쓰는 법 [${MODE}] — /updates·RSS 의 ‘이렇게 쓰세요’·그 쓰는 법을 줄에 적힌 말 그대로·‘내 분류’ 칸의 새 예시 (${checks} checks)`);
