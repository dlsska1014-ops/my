// V22.9.174 업데이트 소식의 ‘이렇게 쓰세요’ 와 ‘내 분류’ 칸 예시 — 사용자 요청(2026-12-17: 채널 소식 카드에 적은 쓰는 법을 웹 업데이트 소식에도 적고, 예시는 지어낸 이름으로)의 검사.
//
// ── 무엇을 보나 ──
//  U-1 /updates: 묶음 원본에 howto 가 있는 묶음만 바뀐 것 목록 뒤에 ‘이렇게 쓰세요’ 소제목(h4)과 목록을 그리고, 줄은 원본 그대로다. V22.9.171 묶음의 줄은 아래 다섯이다.
//      howto 가 없는 묶음은 예전 꼴 그대로(소제목 없음). 소제목 규칙은 V22.9.125 눈금(14px·700 — 묶음 제목 18px 보다 작게)이고 /updates 에만 싣는다.
//  U-2 /updates.xml: howto 가 있는 묶음의 설명 = 바뀐 것 줄 + ‘이렇게 쓰세요:’ + 그 줄들. 링크·guid 는 그대로이고, 다른 항목의 설명은 바뀐 것 줄 그대로다.
//  U-3 V22.9.171 묶음의 쓰는 법 다섯을 줄에 적힌 말 그대로 해 본다(따옴표 안의 말을 줄에서 꺼내 쓴다 — 글과 동작이 따로 놀지 않게). 폼은 화면이 그린 것을 그대로 보내고,
//      값을 넣는 칸은 화면에 있고 막히지 않은 칸인지, 폼은 post 이고 막히지 않은 제출 단추가 있는지 먼저 본다.
//      ① 앞 판 꼴의 계획(분류에 없는 이름의 한도 줄)이 있으면 편집 칸이 접혀 있고(줄에 적은 ‘…고치기’), 그 안의 단추(‘이번 달 계획 저장’)로 다시 저장하면 그 이름이 지출 분류가 되고
//         ‘분류·키워드’ 화면의 ‘내 분류’ 목록에 보인다. 구성원 화면에는 저장 단추가 없고 보내도 막힌다(U-3b: 분류 30개가 찬 가계부는 다 더하지 못했다고 알리고 더하지 않는다).
//      ② 카톡 1:1·단톡방(개인 선택은 다른 가계부로 돌려 두고 방에 이은 가계부에만 생기는지)·웹 빠른 입력(화면 스크립트가 묻는 분류 요청의 답으로, 또 분류 칸이 빈 채로)에서
//         그 이름을 적으면 그 분류로 저장된다. 카톡 답과 웹 기록 목록에 분류가 보이는지는 메모와 분류가 다른 기록(옮긴 ‘텐트 팩’·웹에서 고친 ‘랜턴 건전지’·키워드 기록)으로 본다.
//      ③ ‘12월 15일 내역’ → 그날 번호 목록(번호·메모·금액·구분 모두, 번호 겹침 없음 — 세 기록의 생성 시각을 정해 둔다), ‘12월 15일 수정 01번 분류 캠핑’ → 성공 답(번호·분류·기록)과
//         그날 01번의 분류만 바뀜(다른 기록·칸 그대로). 같은 말로 수입 기록은 옮기지 않는다(줄이 ‘지출’ 인 까닭).
//      ④ 웹 기록 목록의 그 기록을 누르면 열리는 수정 주소(목록 행의 링크)를 따라가, 분류 칸(적을 수 있는 칸)에 적어 저장하면 그 기록의 분류만 정확히 그 이름으로 바뀐다.
//         운영 모드(분류 표 없음)에서는 분류 칸 제안 목록에 그 이름이 있다(분류 표가 있는 모드는 없다 — 추적표 V174:F-6). 끝에 예산 화면이 모두 그 한도에 센다.
//  U-4 ‘내 분류’ 칸: 안내 글의 예(‘(예: 캠핑)’·‘(예: ‘캠핑 12000’)’)와 입력 칸의 예(‘예: 캠핑’·‘예: 텐트, 장작’). 화면의 더하기 폼에 입력 칸 예시를 넣어 그대로 보내면(구분은 기본 지출)
//      ‘내 분류’ 목록에 보이고, ‘텐트 30000’·‘장작 15000’ 이 그 분류로(답에 메모와 분류가 따로 보임), 안내 글 예시대로 적은 ‘캠핑 12000’ 이 그 분류로 저장된다.
//  U-5 업데이트 소식·RSS·‘내 분류’ 칸·카톡 ‘분류 추가’ 안내에 예전 예시의 낱말(아래 OLD_EXAMPLES)이 없다.
//  U-6 렌더러를 모듈 소스에서 꺼내(acorn — escapeHtml·safeArray 도 그 모듈의 것) 지어낸 묶음으로 그린다: howto 의 `<`·`&`·따옴표가 화면·RSS 에서 이스케이프되고,
//      howto 가 배열이 아니거나 빈 배열이면 없는 것과 같은 바이트다. 꺼낸 렌더러로 그린 실제 묶음 목록(비어 있지 않음)이 /updates 의 묶음 목록 영역과 같은 바이트인지도 본다.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로만 보며 네트워크를 쓰지 않는다. 이름·금액은 모두 지어낸 것이다.
// 실행: node validation/validate-v229174-updates-howto.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { readFileSync } from "node:fs";
import { parse } from "../tools/vendor/acorn.mjs";
import { kakaoGroupLinkItemSettingsKey } from "../src/index.js";
import { BASE, api, fixture, formFields, page, post, putSetting, skill } from "./lib-audit-v22934.mjs";

const ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1";
const MODE = ABSENT ? "분류 표 없음" : "분류 표 있음";
const HOME = "house-home";
const OTHER = "house-trip";
const MONTH = "2026-12";
const OWNER = "user-bin";
const MEMBER = "user-wifi";
const SELECT_KEY = `kakao_selected_household_v2251:${OWNER}`;
const ROOM = "v229174-room-key";
const START_MS = Date.parse("2026-12-15T15:00:00+09:00");
const TODAY_MS = Date.parse("2026-12-16T10:00:00+09:00");
// 사용자가 고른 줄(2026-12-17 — 12-16 채널 소식 ‘■ 이렇게 쓰세요’ 넷에서, Codex 검토 두 번이 짚은 조건(접힌 편집 칸·이번 달·저장할 수 있는 사람·확인하는 곳·
// 저장되면 셈함·고칠 수 있는 사람·‘지출’)을 더했다).
const EXPECTED_HOWTO_V229171 = Object.freeze([
  "이번 달 지출 한도에 새 이름을 적었다면 ‘예산·예상 수입 고치기’를 펼쳐 ‘이번 달 계획 저장’을 한 번 더 누르면 이 가계부의 분류로 들어갑니다.",
  "계획은 예산을 고칠 수 있는 사람만 저장할 수 있습니다. 들어갔는지는 저장 뒤 ‘분류·키워드’ 화면의 ‘내 분류’에서 확인할 수 있습니다.",
  "그 뒤에는 ‘캠핑 12000’처럼 적어 캠핑 지출로 저장되면 그 예산에 셈합니다. 저장된 분류는 카톡 답과 웹 기록에 보입니다.",
  "기록을 고칠 수 있다면 이미 적은 지출도 카톡에서 ‘12월 15일 내역’으로 번호를 보고 ‘12월 15일 수정 01번 분류 캠핑’처럼 보내 옮길 수 있습니다.",
  "웹에서는 고칠 기록을 눌러 분류 칸에 그 이름을 적고 저장합니다.",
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
const won = (n) => `${Number(n).toLocaleString("en-US")}원`;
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
// 폼 안의 칸: 화면에 있고 막히지 않은 칸만 채울 수 있다(숨긴 칸은 화면 스크립트가 채우는 칸일 때만 hidden:true 로 받는다).
const fieldTag = (form, name) => (String(form || "").match(new RegExp(`<(?:input|select|textarea)\\b[^>]*\\bname="${reEscape(name)}"[^>]*>`)) || [""])[0];
const fillable = (form, name, { hidden = false } = {}) => { const tag = fieldTag(form, name); return Boolean(tag) && !/\b(disabled|readonly)\b/.test(tag) && (hidden || !/\btype="hidden"/.test(tag)); };
// 보낼 수 있는 폼: method=post 이고, 폼 안에 막히지 않은 제출 단추가 있다(label 을 주면 그 글의 단추).
function submittable(form, label = "") {
  const open = (String(form || "").match(/^<form\b[^>]*>/) || [""])[0];
  const buttons = [...String(form || "").matchAll(/<button\b([^>]*)>([^<]*)<\/button>/g)].filter((m) => !/\btype="(button|reset)"/.test(m[1]) && (!label || m[2] === label));
  return /\bmethod="post"/.test(open) && buttons.some((m) => !/\bdisabled\b/.test(m[1]));
}
function functionsFrom(path, names) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const body = parse(source, { ecmaVersion: "latest", sourceType: "module" }).body;
  return names.map((name) => { const node = body.find((n) => n.type === "FunctionDeclaration" && n.id?.name === name); return node ? source.slice(node.start, node.end) : ""; });
}
function resetIsolate() {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"]) globalThis[name]?.clear?.();
}
function select(fx, householdId) {
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== SELECT_KEY);
  fx.db.accountbook_settings.push({ id: `v174-select-${householdId}`, key: SELECT_KEY, value: householdId, created_at: "2026-11-01T00:00:00.000Z" });
}
function prepare(fx) {
  globalThis.__AB_QA_FIXED_NOW_MS = TODAY_MS;
  delete globalThis.__AB_CATEGORY_TABLE_ABSENT_UNTIL;
  resetIsolate();
  fx.db.transactions = fx.db.transactions.filter((row) => ![HOME, OTHER].includes(row.household_id));
  fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => row.household_id !== HOME);
  fx.db.accountbook_categories = (fx.db.accountbook_categories || []).filter((row) => row.household_id !== HOME);
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => ![`custom_categories:${HOME}`, `category_keywords:${HOME}`].includes(row.key));
  select(fx, HOME);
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
const otherRows = (fx) => fx.db.transactions.filter((row) => row.household_id === OTHER && !row.deleted_at);
const KEYS = ["type", "transaction_date", "amount", "category", "memo", "payment_method", "user_id"];
const snapshot = (fx) => new Map(homeRows(fx).map((row) => [row.id, Object.fromEntries(KEYS.map((key) => [key, key === "amount" ? Number(row[key]) : String(row[key] ?? "")]))]));
// 앞뒤 두 모습에서 바뀐 기록과 칸: [[id, [칸…]]…](없어지거나 생긴 기록은 ‘없음’·‘새로’).
function changes(before, after) {
  const out = [];
  for (const [id, was] of before) { const now = after.get(id); if (!now) { out.push([id, ["없음"]]); continue; } const keys = KEYS.filter((key) => was[key] !== now[key]); if (keys.length) out.push([id, keys]); }
  for (const id of after.keys()) if (!before.has(id)) out.push([id, ["새로"]]);
  return out;
}
// 카톡 날짜 목록의 줄: [번호, 메모, 구분, 금액, 분류].
// V22.9.179(답 줄이기): 기록 줄이 ‘01번 메모 · 금액 · (결제수단 ·) 분류’ 꼴로 바뀌어 그 꼴을 읽는다(분류는 마지막 칸 — 메모와 같거나 비면 칸이 없어 "").
const kakaoListRows = (text) => [...String(text || "").matchAll(/^(\d{2,3})번 (.+?) · (수입 )?([\d,]+)원((?: · [^\n·]+?)*)(?: \([^()\n]+\))?$/gm)].map((m) => { const rest = m[5].split(" · ").map((part) => part.trim()).filter(Boolean); return [m[1], m[2], m[3] ? "income" : "expense", Number(m[4].replace(/,/g, "")), rest.length ? rest[rest.length - 1] : ""]; });
const txRow = (id, date, amount, category, memo) => ({ id, household_id: HOME, user_id: OWNER, transaction_date: date, type: "expense", amount, category, memo, payment_method: "", source: "web_user", raw_text: memo, created_at: `${date}T03:00:00Z` });
const budgetPage = (fx, options) => page(fx, `/budgets?month=${MONTH}&household_id=${HOME}`, options);
const keywordPage = (fx) => page(fx, `/keyword-guide?month=${MONTH}&household_id=${HOME}`);
const listPage = (fx) => page(fx, `/app?month=${MONTH}&household_id=${HOME}&tab=transactions`);
const articleOf = (html, id) => elementFrom(html, `<article class="v8-tx" id="tx-${id}"`, "article");
// 웹 기록 목록 한 줄의 제목(메모)과 분류.
const rowShows = (article, memo, category) => article.includes(`<b>${memo}</b>`) && new RegExp(`<span class="v8-tx-meta"><i class="srOnly">[^<]*</i>${reEscape(category)} · `).test(article);
// ‘분류·키워드’ 화면 ‘내 분류’ 목록의 한 분류(이름과 구분).
const panelLists = (panel, name, typeText) => panel.includes(`<span class="ucName"><b>${name}</b><small>${typeText} · `);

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
  // 꺼낸 렌더러가 번들이 그린 것과 같은 코드인지: 실제 묶음 목록을 그려 /updates 의 묶음 목록 영역과 바이트로 견준다.
  const view = await page(fx, "/updates");
  const region = [...view.html.matchAll(/<section class="pubSection pubUpdates" id="m-\d{4}-\d{2}">[\s\S]*?<\/section>/g)].map((m) => m[0]).join("");
  const rendered = build([]).publicUpdatesListV229143(ENTRIES);
  ok(rendered.startsWith('<section class="pubSection pubUpdates" id="m-') && rendered.includes('<div class="pubUpdate" id="v229171">'), `U-6 꺼낸 렌더러가 묶음 목록을 그린다(비어 있지 않음, 길이 ${rendered.length})`);
  ok(region.length > 0 && rendered === region, `U-6 꺼낸 렌더러로 그린 묶음 목록 = /updates 의 묶음 목록 영역(번들과 모듈이 같은 코드) (길이 ${rendered.length} / ${region.length})`);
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
  ok(plain.includes('<div class="pubUpdate" id="v229999">') && !plain.includes("<h4") && plainXml.includes("<item>") && !plainXml.includes("이렇게 쓰세요"), "U-6 howto 가 없는 묶음 = 소제목·‘이렇게 쓰세요:’ 없음");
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
  ok(Boolean(HOWTO[0]?.startsWith("이번 달 지출 한도에")) && saveLabel.startsWith("이번 달 "), "U-3 첫 줄은 이번 달 계획(다른 달 단추는 ‘11월 계획 저장’ 꼴이다)");
  ok(Boolean(HOWTO[1]?.includes("예산을 고칠 수 있는 사람만") && HOWTO[1]?.includes("‘분류·키워드’ 화면의 ‘내 분류’에서 확인")), "U-3 둘째 줄은 저장할 수 있는 사람과 확인하는 곳");
  ok(Boolean(HOWTO[2]?.includes(`${NAME} 지출로 저장되면`) && HOWTO[2]?.endsWith("저장된 분류는 카톡 답과 웹 기록에 보입니다.")), "U-3 셋째 줄은 그 분류의 지출로 저장되면 셈하고, 분류가 보이는 곳을 적는다");
  ok(Boolean(HOWTO[3]?.startsWith("기록을 고칠 수 있다면 이미 적은 지출도")), "U-3 넷째 줄은 고칠 수 있는 사람의 지출을 옮긴다고 적는다");
  ok(moveText.endsWith(` 분류 ${NAME}`) && listText.slice(0, listText.indexOf("일") + 1) === moveText.slice(0, moveText.indexOf("일") + 1), "U-3 옮기는 예문은 같은 날·같은 이름이다");
  ok(Boolean(HOWTO[4]?.includes("고칠 기록을 눌러 분류 칸에")), "U-3 다섯째 줄은 웹 기록을 눌러 분류 칸");
  const amount = Number(amountText);
  const LIMIT = 100000;
  // 0) 분류를 더하기 전(12-15)에 카톡으로 적은 기록 셋 — 지출 둘(기본 분류)과 수입 하나. 날짜 목록의 차례(생성 시각·id)가 흔들리지 않게 생성 시각을 정해 둔다.
  globalThis.__AB_QA_FIXED_NOW_MS = START_MS;
  await kakao(fx, "텐트 팩 8000");
  await kakao(fx, "점심 9500");
  await kakao(fx, "급여 100000 수입");
  const day = homeRows(fx).filter((row) => row.transaction_date === "2026-12-15");
  const tent = day.find((row) => Number(row.amount) === 8000);
  const lunch = day.find((row) => Number(row.amount) === 9500);
  const pay = day.find((row) => Number(row.amount) === 100000);
  ok(day.length === 3 && tent && tent.category !== NAME && lunch && lunch.category !== NAME && pay?.type === "income", `U-3 더하기 전 그날 기록 셋(지출 둘·수입 하나, 그 이름 아님) (실제 ${JSON.stringify(day.map((row) => [row.memo, row.type, row.category]))})`);
  for (const [row, at] of [[tent, "06:00"], [lunch, "06:05"], [pay, "06:10"]]) if (row) row.created_at = `2026-12-15T${at}:00.000Z`;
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
  const planForm = formFields(view.html, "/my/budget-bulk/save");
  ok(planForm.found && editor.includes(planForm.form) && planForm.fields.getAll("budget_category").includes(NAME), "U-3 화면의 계획 폼은 접힌 칸 안에 있고 그 한도 줄을 싣는다");
  ok(submittable(planForm.form, saveLabel), `U-3 그 폼 안에 막히지 않은 저장 단추 = 줄에 적힌 ‘${saveLabel}’, post 로 보낸다`);
  const panelBefore = sectionOf((await keywordPage(fx)).html, "ucPanel");
  ok(panelBefore.includes('<p class="ucEmpty">') && !panelLists(panelBefore, NAME, "지출"), "U-3 저장 전 ‘내 분류’ 목록에는 그 이름이 없다");
  // 2) 구성원 화면에는 저장 단추가 없고, 보내도 막힌다.
  const memberCookie = await fx.cookieFor(MEMBER);
  const memberView = await budgetPage(fx, { cookie: memberCookie });
  ok(memberView.status === 200 && !memberView.html.includes(`${saveLabel}</button>`) && memberView.html.includes(MEMBER_NOTE), `U-3 구성원 화면에는 저장 단추 대신 ‘${MEMBER_NOTE}’ (실제 ${memberView.status} ${memberView.location})`);
  const memberSave = await post(fx, actionOf(planForm.form), planForm.fields, { cookie: memberCookie });
  ok(locationParam(memberSave, "err") === "write_not_allowed" && stored(fx).length === 0, `U-3 구성원이 보내면 막히고 분류도 그대로 (실제 ${memberSave.status} ${locationParam(memberSave, "err")})`);
  // 3) 소유자가 화면의 폼을 그대로 보낸다 → 분류가 되고 안내 글이 알리고, ‘내 분류’ 목록에 보인다.
  const saved = await post(fx, actionOf(planForm.form), planForm.fields);
  ok(saved.status === 303 && locationParam(saved, "msg") === "budget_saved_categories_added", `U-3 그대로 다시 저장 = 분류 넣음 (실제 ${saved.status} ${locationParam(saved, "msg")} ${locationParam(saved, "err")})`);
  eq(stored(fx), [{ name: NAME, type: "expense" }], `U-3 ‘${NAME}’ 이 이 가계부의 지출 분류가 된다`);
  ok(strip((await page(fx, saved.location)).html).includes(ADDED_NOTE), `U-3 저장 뒤 안내 글이 ‘${ADDED_NOTE}’ 라고 알린다`);
  ok(panelLists(sectionOf((await keywordPage(fx)).html, "ucPanel"), NAME, "지출"), `U-3 저장 뒤 ‘분류·키워드’ 화면 ‘내 분류’ 목록에 ‘${NAME}’(지출)이 보인다(줄의 확인하는 곳)`);
  // 4) 카톡 1:1 에 그 이름을 적는다.
  const reply = await kakao(fx, recordText);
  const row = homeRows(fx).find((item) => Number(item.amount) === amount);
  ok(row?.category === NAME && row?.type === "expense" && row?.transaction_date === "2026-12-16", `U-3 ‘${recordText}’ = 그 분류의 지출로 저장 (실제 ${row?.category} · ${row?.type} · ${row?.transaction_date})`);
  // V22.9.179(답 줄이기): 기록 줄이 ‘02번 캠핑 · 12,000원’ 꼴이 되고, 분류가 메모와 같으면 한 번만 적는다(끝의 마침표도 없다).
  // 번호는 보지 않는다 — 픽스처의 ‘오늘’ 기록 수가 실행 날짜에 따라 달라 번호와 안내 줄(그날 첫 기록에만)이 날마다 다르다(날짜 시험이 잡음).
  ok(new RegExp(`^\\d{2}번 ${reEscape(NAME)} · ${reEscape(won(amount))} · 💸 지출 저장했어요$`, "m").test(reply) && !reply.includes(`${NAME} · ${won(amount)} · ${NAME}`), `U-3 카톡 답에 저장된 분류가 보인다 (실제 ${oneLine(reply)})`);
  ok(reply.includes(`${NAME} ${won(amount)} / ${won(LIMIT)}`), `U-3 저장 답의 예산 줄 (실제 ${oneLine(reply)})`);
  // 5) 단톡방: 개인 선택을 다른 가계부로 돌려 두고(1:1 은 그쪽으로 감을 먼저 본다), 방에 이은 가계부에만 기록이 생기는지 본다.
  select(fx, OTHER);
  await kakao(fx, "우산 3000");
  ok(otherRows(fx).some((item) => Number(item.amount) === 3000) && !homeRows(fx).some((item) => Number(item.amount) === 3000), "U-3 (대조) 개인 선택을 돌리면 1:1 기록은 그 가계부로 간다");
  putSetting(fx, kakaoGroupLinkItemSettingsKey(ROOM), JSON.stringify({ group_key: ROOM, household_id: HOME, household_name: "우리집 생활비" }));
  const otherBefore = otherRows(fx).length;
  const roomReply = await kakao(fx, `@말해가계부 ${NAME} 7000`, { groupKey: ROOM });
  const roomRow = homeRows(fx).find((item) => Number(item.amount) === 7000);
  ok(roomRow?.category === NAME && otherRows(fx).length === otherBefore, `U-3 단톡방 ‘@말해가계부 ${NAME} 7000’ = 방에 이은 가계부에만 그 분류로 (실제 ${roomRow?.category} · 다른 가계부 ${otherRows(fx).length - otherBefore}건)`);
  // V22.9.179(답 줄이기): 단톡방 답에는 가계부 줄이 없고 기록 줄 끝에 지출자 이름이 붙는다. 안내 줄(👉 — 그날 첫 기록에만)이 있으면 그 명령마다 봇 부르기가 있고, 봇 부르기 없는 명령은 없다.
  // 번호와 안내 줄 유무는 실행 날짜의 픽스처 기록 수에 따라 다르다 — 보지 않는다.
  ok(new RegExp(`^\\d{2}번 ${reEscape(NAME)} · ${reEscape(won(7000))} \\([^()\\n]+\\) · 💸 지출 저장했어요$`, "m").test(roomReply) && !roomReply.includes("가계부:") && roomReply.split("\n").filter((line) => line.startsWith("👉")).every((line) => /^👉 @말해가계부 수정 \d{2}번 · @말해가계부 삭제 \d{2}번$/.test(line)) && !/(^|[^@가-힣])(수정|삭제) \d{2}번/.test(roomReply.replace(/@말해가계부 (수정|삭제) \d{2}번/g, "")), `U-3 단톡방 답 꼴(분류·가계부 이름·봇 부르는 예문) (실제 ${oneLine(roomReply)})`);
  select(fx, HOME);
  // 6) 웹 빠른 입력: 화면 스크립트가 묻는 분류 요청의 답으로 채워 보내고, 분류 칸이 빈 채로도 보낸다.
  const home = await page(fx, `/app?month=${MONTH}&household_id=${HOME}&quick=1`);
  const quick = formFields(home.html, "/admin/transactions");
  ok(quick.found && submittable(quick.form) && ["amount", "memo", "category"].every((name) => fillable(quick.form, name)) && fillable(quick.form, "raw_text", { hidden: true }) && quick.fields.get("type") === "expense" && quick.fields.get("category") === "", `U-3 홈 빠른 입력 폼(금액·메모·분류는 채울 수 있는 칸, 구분은 기본 지출, 분류 칸은 빈 채로 시작) (실제 ${quick.found} ${quick.fields?.get?.("type")} ${quick.fields?.get?.("category")})`);
  // 화면 스크립트와 같은 요청: 문장 칸에 적은 말은 raw_text 로, 문장에서 저절로 채운 메모는 넣지 않는다(client/shared-input-parsers.js resolveCategory 의 hint).
  const asked = await api(fx, "/u/api/input-classification", "POST", { household_id: HOME, type: quick.fields.get("type"), raw_text: `${NAME} 9000`, memo: "" });
  ok(asked.status === 200 && asked.data?.ok === true && asked.data?.household_id === HOME && asked.data?.category === NAME, `U-3 빠른 입력 스크립트가 묻는 분류 = ‘${NAME}’ (실제 ${asked.status} ${JSON.stringify(asked.data)})`);
  const filled = new URLSearchParams(quick.fields);
  filled.set("raw_text", `${NAME} 9000`); filled.set("amount", "9000"); filled.set("memo", NAME); filled.set("category", String(asked.data?.category || ""));
  const quickSaved = await post(fx, actionOf(quick.form), filled);
  const quickRow = homeRows(fx).find((item) => Number(item.amount) === 9000);
  ok(locationParam(quickSaved, "msg") === "added" && quickRow?.category === NAME && quickRow?.source === "web_user", `U-3 웹 빠른 입력(분류 요청의 답으로 채움) = 그 분류 (실제 ${locationParam(quickSaved, "msg")} · ${quickRow?.category})`);
  const blank = new URLSearchParams(quick.fields);
  blank.set("raw_text", `${NAME} 6000`); blank.set("amount", "6000"); blank.set("memo", NAME);
  const blankSaved = await post(fx, actionOf(quick.form), blank);
  const blankRow = homeRows(fx).find((item) => Number(item.amount) === 6000);
  ok(locationParam(blankSaved, "msg") === "added" && blankRow?.category === NAME, `U-3 웹 빠른 입력(분류 칸이 빈 채로) = 서버가 그 분류로 채움 (실제 ${locationParam(blankSaved, "msg")} · ${blankRow?.category})`);
  // 7) 카톡 지난 날 번호 보기 → 01번만 옮기기 → 옮긴 기록이 목록에 그 분류로 → 수입 기록은 옮기지 않기.
  const list = await kakao(fx, listText);
  const parsed = kakaoListRows(list);
  eq(parsed.map(([seq, memo, type, value]) => [seq, memo, type, value]), [["01", "텐트 팩", "expense", 8000], ["02", "점심", "expense", 9500], ["03", "급여", "income", 100000]], `U-3 ‘${listText}’ = 그날 번호 목록(번호·메모·구분·금액)`);
  // V22.9.179(답 줄이기): 목록 제목이 ‘🧾 12월 15일 기록’ 꼴이다(ISO 날짜 아님).
  ok(list.startsWith("🧾 12월 15일 기록") && !list.includes("2026-12-15") && new Set(parsed.map(([seq]) => seq)).size === parsed.length, "U-3 그날 목록의 날짜, 번호가 겹치지 않는다");
  const before = snapshot(fx);
  const moved = await kakao(fx, moveText);
  eq(changes(before, snapshot(fx)), [[tent?.id, ["category"]]], `U-3 ‘${moveText}’ = 그날 01번의 분류만 바뀐다(다른 기록·칸 그대로)`);
  eq(snapshot(fx).get(tent?.id)?.category, NAME, `U-3 01번이 ‘${NAME}’ 으로`);
  // V22.9.179(답 줄이기): 수정 결과의 ‘기록:’ 줄이 ‘메모 · 금액 · 12월 15일’ 꼴이다.
  ok(moved.includes(`01번 분류를 '${NAME}'으로 변경했어요.`) && moved.includes(`기록: 텐트 팩 · ${won(8000)} · 12월 15일`), `U-3 옮김 답 = 번호·분류·그 기록 (실제 ${oneLine(moved).slice(0, 140)})`);
  const relisted = kakaoListRows(await kakao(fx, listText));
  eq(relisted.find(([seq]) => seq === "01"), ["01", "텐트 팩", "expense", 8000, NAME], "U-3 옮긴 뒤 그날 목록: 01번의 메모는 그대로, 분류 자리에 그 이름(카톡 답에 분류가 보인다)");
  const incomeMove = moveText.replace(/수정 \d{2}번/, "수정 03번");
  const beforeIncome = snapshot(fx);
  const refused = await kakao(fx, incomeMove);
  eq(changes(beforeIncome, snapshot(fx)), [], `U-3 ‘${incomeMove}’ = 수입 기록은 그대로`);
  ok(refused.includes(`‘${NAME}’ 분류는 지출 분류라서 수입 기록에 넣지 않았어요.`), `U-3 수입 기록에는 지출 분류를 넣지 않는다고 답한다 (실제 ${oneLine(refused).slice(0, 120)})`);
  // 8) 웹: 기록 목록의 그 기록을 눌러 열리는 수정 주소를 따라가 분류 칸에 적는다.
  const listed = await listPage(fx);
  ok(rowShows(articleOf(listed.html, tent?.id), "텐트 팩", NAME), "U-3 웹 기록 목록: 카톡으로 옮긴 ‘텐트 팩’ 줄에 메모와 따로 그 분류가 보인다");
  const webArticle = articleOf(listed.html, "tx-v174-web");
  const editHref = decode((webArticle.match(/<a class="v8-editOpen" href="([^"]+)"/) || [])[1] || "");
  ok(webArticle.includes('<details class="v8-editWrap"') && editHref.startsWith("/transactions/edit?"), `U-3 웹 기록 목록의 그 기록은 눌러 여는 줄이고 수정 주소가 붙어 있다 (실제 ${editHref})`);
  const edit = await page(fx, editHref || "/transactions/edit");
  const editForm = formFields(edit.html, "/admin/update");
  ok(edit.status === 200 && editForm.found && submittable(editForm.form) && fillable(editForm.form, "category") && /\blist="categoryList"/.test(fieldTag(editForm.form, "category")), `U-3 수정 화면의 분류 칸은 적을 수 있는 칸(제안 목록이 붙음)이고 폼은 보낼 수 있다 (실제 ${edit.status} ${fieldTag(editForm.form, "category")})`);
  if (ABSENT) {
    const datalist = (edit.html.match(/<datalist id="categoryList">([\s\S]*?)<\/datalist>/) || [])[1] || "";
    ok(new RegExp(`<option value="${reEscape(NAME)}"`).test(datalist), "U-3 (운영 모드) 분류 칸 제안 목록에 그 이름이 있다");
  }
  editForm.fields.set("category", NAME);
  const beforeWeb = snapshot(fx);
  const upd = await post(fx, actionOf(editForm.form), editForm.fields);
  ok(locationParam(upd, "msg") === "updated", `U-3 웹 수정 저장 (실제 ${upd.status} ${upd.decoded.slice(0, 120)})`);
  eq(changes(beforeWeb, snapshot(fx)), [["tx-v174-web", ["category"]]], "U-3 웹 분류 칸에 그 이름 = 그 기록의 분류만 바뀐다");
  eq(snapshot(fx).get("tx-v174-web")?.category, NAME, "U-3 웹 수정으로 적은 분류 이름이 그대로 저장된다");
  ok(rowShows(articleOf((await listPage(fx)).html, "tx-v174-web"), "랜턴 건전지", NAME), "U-3 웹 기록 목록: 고친 ‘랜턴 건전지’ 줄에 메모와 따로 그 분류가 보인다");
  // 끝: 예산 화면이 모두 그 한도에 센다.
  const total = amount + 7000 + 9000 + 6000 + 8000 + 5000;
  const end = strip(sectionOf((await budgetPage(fx)).html, "pl2Cats"));
  ok(end.includes(`${NAME} ${total.toLocaleString("en-US")} / ${won(LIMIT)}`), `U-3 예산 화면이 모두 그 한도에 센다(1:1·단톡방·빠른 입력 둘·카톡 옮김·웹 수정 = ${total.toLocaleString("en-US")}) (실제 ${end.slice(0, 200)})`);
});

// ── U-3b: 분류 30개가 찬 가계부 ─────────────────────────────────────
await scene("U-3b 분류 30개", async (fx) => {
  const [, , NAME = ""] = HOWTO[2]?.match(/‘(([^’\s]+) (\d+))’처럼/) || [];
  const names = Array.from({ length: 30 }, (_, i) => `지은분류${String(i + 1).padStart(2, "0")}`);
  if (ABSENT) putSetting(fx, `custom_categories:${HOME}`, JSON.stringify(names.map((name) => ({ name, type: "expense" }))));
  else for (const [i, name] of names.entries()) fx.db.accountbook_categories.push({ id: `c-v174-${i}`, household_id: HOME, name, type: "expense", created_at: "2026-12-01T00:00:00Z" });
  fx.db.accountbook_budgets.push({ id: "b-v174-full", household_id: HOME, month: MONTH, category: NAME, amount: 100000, created_at: "2026-12-01T00:00:00Z" });
  const planForm = formFields((await budgetPage(fx)).html, "/my/budget-bulk/save");
  ok(planForm.found && submittable(planForm.form), "U-3b 계획 폼은 보낼 수 있다");
  const saved = await post(fx, actionOf(planForm.form), planForm.fields);
  ok(locationParam(saved, "msg") === "budget_saved_categories_full", `U-3b 30개가 찬 가계부의 저장 (실제 ${locationParam(saved, "msg")} ${locationParam(saved, "err")})`);
  ok(stored(fx).length === 30 && !stored(fx).some((item) => item.name === NAME), "U-3b 그 이름은 더하지 않는다");
  ok(strip((await page(fx, saved.location)).html).includes(FULL_NOTE), `U-3b 저장 뒤 안내 글이 ‘${FULL_NOTE}’ 라고 알린다`);
  ok(!panelLists(sectionOf((await keywordPage(fx)).html, "ucPanel"), NAME, "지출"), "U-3b ‘내 분류’ 목록에도 그 이름이 없다(줄의 확인하는 곳에서 알 수 있다)");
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
  ok(addForm.found && submittable(addForm.form) && fillable(addForm.form, "name") && fillable(addForm.form, "keywords") && addForm.fields.get("type") === "expense" && addForm.fields.get("household_id") === HOME, `U-4 더하기 폼(이름·키워드는 채울 수 있는 칸, 구분은 기본 지출, 이 가계부) (실제 ${addForm.found} ${addForm.fields?.get?.("type")} ${addForm.fields?.get?.("household_id")})`);
  addForm.fields.set("name", name);
  addForm.fields.set("keywords", keywords);
  const added = await post(fx, actionOf(addForm.form), addForm.fields);
  ok(locationParam(added, "msg") === "category_added", `U-4 입력 칸 예시대로 더하기 = 더함 (실제 ${added.status} ${added.decoded.slice(0, 160)})`);
  eq(stored(fx), [{ name, type: "expense" }], `U-4 ‘${name}’ 이 지출 분류가 된다`);
  ok(panelLists(sectionOf((await keywordPage(fx)).html, "ucPanel"), name, "지출"), `U-4 ‘내 분류’ 목록에 ‘${name}’(지출)이 보인다`);
  for (const word of keywords.split(",").map((part) => part.trim()).filter(Boolean)) {
    const value = word === "텐트" ? 30000 : 15000;
    const reply = await kakao(fx, `${word} ${value}`);
    const row = homeRows(fx).find((item) => Number(item.amount) === value);
    ok(row?.category === name, `U-4 키워드 ‘${word}’ 로 적은 ‘${word} ${value}’ = ‘${name}’ (실제 ${row?.category})`);
    // V22.9.179(답 줄이기): 기록 줄이 ‘01번 텐트 · 30,000원 · 캠핑’ 꼴이다(끝의 마침표 없음).
    ok(reply.includes(`번 ${word} · ${won(value)} · ${name} · 💸 지출 저장했어요`), `U-4 그 답에 메모(‘${word}’)와 따로 분류 ‘${name}’ 이 보인다 (실제 ${oneLine(reply).slice(0, 120)})`);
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
