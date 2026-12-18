// V22.9.177 검사 — 카카오 공식 ‘챗봇 초대하기 링크’(누르면 초대할 단톡방을 고르는 창이 뜬다 — 2026-12-18 휴대폰 카카오톡에서 확인)를 공개 웹 다섯 쪽과 1:1 채팅 두 곳에 둔다.
// 새 DB 표·칸·설정 키·SQL·Secret·운영 변수는 없다. 1:1 의 두 단추는 V22.9.176 의 운영 변수 KAKAO_INVITE_BUTTON_DISABLED 로 함께 꺼진다(공개 웹 단추는 그 변수와 상관없다).
// 모든 길의 DB 호출 수는 그대로다(‘끄고 켠 두 번’ 이 걸음마다 견준다).
//  A. 주소 한 곳: site-config.js 가 채널 주소에서 1:1 채팅 주소와 초대 링크를 만든다. 표식(referer)은 정해 둔 일곱 값만 붙이고 그 밖의 값은 표식 없는 주소다.
//     원본 모듈에서 채널 주소 글자와 초대 링크 꼴은 그 파일 한 곳뿐이고, 운영 변수를 읽는 곳은 앞 판의 한 군데뿐이다.
//  B. 공개 웹 다섯 쪽(/, /kakao-guide, /group-accountbook, /group-settlement, /shared-living-cost-rules): 머리 단추 묶음 끝에 [단톡방에 초대하기] 하나(쪽마다 표식).
//     앞 두 단추·수정일은 앞 판 그대로이고 그 쪽의 초대 주소는 그 단추 하나다. 사이트맵의 다른 모든 쪽과 소식·RSS·사이트맵에는 그 주소가 없다.
//     묶음은 예전부터 있는 규칙으로 줄을 바꿔 쌓인다(새 CSS 없음 — 화면은 창 없는 Chrome 으로 따로 봤다).
//  C. 1:1 ‘함께쓰기’ 카드: 1:1 에서 빠지던 첫 자리(단톡방 전용 ‘친구 초대하기’)에 [단톡방에 초대하기](chattogether) — 단추 다섯, ‘초대코드’ 는 그대로. 끄면 예전 단추 넷.
//     카드의 제목·글과 DB 호출 수는 켜든 끄든 같다. 단톡방 ‘함께쓰기’ 카드는 앞 판 그대로다(그 주소가 없다). 다른 설명서 화면에도 없다.
//  D. 1:1 에서 나누는 사람이 한 명뿐인 정산 답: 글 말풍선·바로가기는 그대로, 뒤에 카드 하나(글 한 줄 + [단톡방에 초대하기](chatsettle)). 다른 달의 답에도 단다.
//     둘 이상이 나누는 답·정산할 지출이 없는 달·모두 정산 완료한 달·단톡방 답(혼자 쓰는 방의 [나도 정산] 포함)에는 없다.
//  E. 끄고 켠 두 번: D 의 걸음을 운영 변수 없이·넣고 돌려 걸음마다 견준다 — 그 단추만 다르고(떼면 글자까지 같다 — lib-audit-v22934.mjs withoutInviteLinkV229177) DB 호출 수는 같다.
//     그 비교 도우미는 정해진 두 꼴만 받는다. 그 주소는 어떤 답에서도 바로가기(quickReplies)로 나가지 않는다.
//  F. 문서: 운영 변수 문서(1:1 단추도 함께 끈다·공개 웹은 상관없다) · 카카오 규칙·요약 문서(확인한 날·쓰는 곳·표식은 아직 받지 않는다).
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음). 장면마다 시계(앱의 ‘오늘’ 과 Date.now())를 그날 정오(KST)에 맞춘다 — 검사를 돌리는 날이 언제든 같다. 판 이름 글자는 적지 않는다.
// 실행: node validation/validate-v229177-invite-link.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import crypto from "node:crypto";
import fs from "node:fs";
import { app, BASE, ctx, fixture, intercept, putSetting, withClock, withoutInviteButtonV229176, withoutInviteLinkV229177 } from "./lib-audit-v22934.mjs";

const SITE = await import(new URL("../src/modules/public/site-config.js", import.meta.url).href);

const ABSENT = process.env.AB_QA_CATEGORIES_ABSENT === "1";
const MODE = ABSENT ? "분류 표 없음" : "분류 표 있음";
const TITLE = "V22.9.177 단톡방 초대 링크";
const SECRET = "validate-v229177-invite-link-secret";
const BIN = "kakao_login:2265"; // 픽스처 user-bin(house-home 소유자 — 구성원 user-wifi 와 둘이 나눈다)
const WIFI = "kakao_login:2266"; // 픽스처 user-wifi(house-home 구성원)
const hex = (label) => crypto.createHash("sha256").update(`v229177-invite-link-${label}`).digest("hex") + "ab";
// 셈: ok·eq 한 번이 검사 하나다. 떨어져도 멈추지 않고 모아 두었다가 끝에 한꺼번에 보인다. check 는 그 안에서 난 예외도 실패 하나로 센다.
let checks = 0;
const failures = [];
const oneLine = (value) => String(value).replace(/\n/g, "⏎");
const ok = (condition, message) => { checks += 1; if (!condition) failures.push(oneLine(`[${MODE}] ${message}`)); };
const eq = (actual, expected, message) => ok(actual === expected, `${message} — 실제 ${JSON.stringify(actual)?.slice(0, 500)} / 바람 ${JSON.stringify(expected)?.slice(0, 500)}`);
const check = (fn, label) => { try { fn(); } catch (error) { checks += 1; failures.push(oneLine(`[${MODE}] ${label}: 예외 ${String(error?.message || error).slice(0, 400)}`)); } };

const CHANNEL = "https://pf.kakao.com/_WpNXX";
const INVITE_URL = `${CHANNEL}/chatbot/invite`;
const LABEL = "단톡방에 초대하기";
const MARKS = ["webhome", "webguide", "webgroup", "websettle", "webliving", "chattogether", "chatsettle"];
const link = (mark) => ({ label: LABEL, action: "webLink", webLinkUrl: `${INVITE_URL}?referer=${mark}` });
const msg = (text) => ({ label: text, action: "message", messageText: text });
const SETTLE_CARD_TEXT = "함께 쓴 돈을 나누려면 같이 쓰는 단톡방에서 기록해 보세요. 그 방에 말해가계부가 없으면 아래 단추로 초대할 수 있어요.";
const SETTLE_DONE = msg("이번 달 정산 완료");
const OFF = { KAKAO_INVITE_BUTTON_DISABLED: "1" };
const KEEP_GLOBALS = new Set(["__AB_QA_FIXED_NOW_MS", "__AB_CATEGORY_TABLE_ABSENT_UNTIL"]);
function resetIsolateState() {
  for (const name of Object.keys(globalThis)) {
    if (!name.startsWith("__AB_") || KEEP_GLOBALS.has(name)) continue;
    const value = globalThis[name];
    if (value instanceof Map || value instanceof Set) value.clear();
    else if (Array.isArray(value)) value.length = 0;
  }
}
const clearGuards = () => { for (const name of ["__AB_SKILL_RATE_BUCKETS", "__AB_TRAFFIC_BUCKETS", "__AB_KAKAO_REPEAT_GUARD", "__AB_KAKAO_INFLIGHT"]) globalThis[name]?.clear?.(); };
const payloadFor = (utterance, { user, room = "" }) => {
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  return { bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] };
};
// 가계부 번호(주소 속 household_id)는 픽스처가 그때그때 만든다 — 두 번 돌린 답을 견줄 때는 가린다.
const quickLinks = []; // 초대 주소가 바로가기(quickReplies)에 실려 나간 답(있으면 안 된다 — 카드 단추로만 나간다)
const normIds = (text) => String(text).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>");
// 스킬 요청 한 번(단톡방이면 앞에 봇 부르기). calls = 답 뒤의 일(waitUntil)까지 센 DB 호출 수, txWrites = 기록 표 쓰기.
async function say(fx, utterance, { user = BIN, room = "" } = {}) {
  clearGuards();
  wait(1 / 3);
  const jobs = [];
  let calls = 0, txWrites = 0;
  const restore = intercept(async ({ url, method }) => {
    if (url.pathname.startsWith("/rest/v1/")) calls += 1;
    if (method !== "GET" && url.pathname === "/rest/v1/transactions") txWrites += 1;
    return null;
  });
  let raw = "";
  try {
    const response = await app.fetch(new Request(`${BASE}/skill`, {
      method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
      body: JSON.stringify(payloadFor(room ? `@말해가계부 ${utterance}` : utterance, { user, room })),
    }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    raw = await response.text();
    for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  } finally { restore(); }
  let body = null;
  try { body = JSON.parse(raw); } catch (_) {}
  const outputs = body?.template?.outputs || [];
  const quick = body?.template?.quickReplies || [];
  const buttons = outputs.flatMap((o) => o?.textCard?.buttons || []);
  if (JSON.stringify(quick).includes("chatbot/invite")) quickLinks.push(`${room ? "단톡방" : "1:1"} ‘${utterance}’`);
  const texts = outputs.map((o) => o?.simpleText?.text ?? o?.textCard?.description ?? "");
  return {
    raw, json: normIds(raw), body, outputs, quick, buttons, texts, text: texts.join("\n"), calls, txWrites,
    labels: buttons.map((b) => b.label),
    invites: [...buttons, ...quick].filter((b) => b?.action === "invite"),
    links: buttons.filter((b) => String(b?.webLinkUrl || "").includes("chatbot/invite")),
    anyLink: raw.includes("chatbot/invite") || raw.includes("단톡방에 초대하기"),
  };
}
const userByKey = (fx, key) => fx.db.users.find((row) => row.kakao_user_key === key);
const householdOf = (fx, key) => { const u = userByKey(fx, key); return u ? fx.db.household_members.find((r) => String(r.user_id) === String(u.id))?.household_id || "" : ""; };
const membersOf = (fx, hid) => new Set(fx.db.household_members.filter((r) => r.household_id === hid).map((r) => String(r.user_id))).size;
let txSeq = 0;
const addTx = (fx, { hid, user, date, amount, category = "외식", memo = "지어낸 기록", type = "expense" }) => {
  txSeq += 1;
  const row = { id: `tx-v177-${String(txSeq).padStart(5, "0")}`, household_id: hid, user_id: user, transaction_date: date, type, amount, category, memo, payment_method: "", source: "web", raw_text: memo, created_at: `${date}T01:00:00.000Z` };
  fx.db.transactions.push(row);
  return row;
};
const sha = (text) => crypto.createHash("sha256").update(String(text)).digest("hex");
const won = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
// 그 사람의 단계 상태(설정 줄 kakao_flow_v215:<사용자>:<방> 의 flow/step)와 열려 있는 수정 창의 기록 번호(kakao_edit_v4:…) — 단계가 실제로 열렸는지·닫혔는지를 저장된 값으로 본다.
const flowOf = (fx, key) => {
  const uid = String(userByKey(fx, key)?.id || "");
  const read = (row) => { try { return JSON.parse(String(row?.value || "{}")) || {}; } catch (_) { return {}; } };
  const state = read(fx.db.accountbook_settings.find((row) => String(row.key).startsWith(`kakao_flow_v215:${uid}:`)));
  const entry = fx.db.accountbook_settings.filter((row) => String(row.key).startsWith("kakao_edit_v4:")).map((row) => read(row).entryNo).find(Boolean) || "";
  return `${state.flow || "-"}/${state.step || "-"}${entry ? ` · 수정 ${entry}번` : ""}`;
};
// 장면의 시계: 앱의 ‘오늘’(withClock)과 Date.now()·인자 없는 new Date() 를 그날 한국 시각 정오에서 시작해 wait 로 앞으로만 보낸다. 장면이 끝나면 실제 시각으로 돌아온다.
// [상세 분석 보기] 의 간격(같은 사람·같은 가계부에 24시간)과 기록·정산 표시가 적힌 때가 Date.now() 로 재어지므로, 검사를 돌리는 날과 상관없이 앞뒤가 같아야 한다.
const RealDate = globalThis.Date;
let ahead = 0;
class SceneDate extends RealDate {
  constructor(...args) { super(...(args.length ? args : [SceneDate.now()])); }
  static now() { return RealDate.now() + ahead; }
}
const wait = (minutes) => { ahead += minutes * 60000; globalThis.__AB_QA_FIXED_NOW_MS += minutes * 60000; };
const NEXT_DAY = 25 * 60; // [상세 분석 보기] 가 다시 나갈 만큼(하루 넘게)
const scene = (task, { today = "2026-12-09", env = {} } = {}) => withClock(today, async () => {
  ahead = RealDate.parse(`${today}T12:00:00+09:00`) - RealDate.now();
  globalThis.Date = SceneDate;
  try {
    return await fixture(async (fx) => {
      resetIsolateState();
      fx.env.KAKAO_SKILL_SECRET = SECRET;
      Object.assign(fx.env, env);
      putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
      putSetting(fx, "kakao_selected_household_v2251:user-wifi", "house-home");
      try { return await task(fx); } finally { resetIsolateState(); }
    });
  } finally { globalThis.Date = RealDate; ahead = 0; }
});
const card = (reply, index = 0) => reply.outputs[index]?.textCard || null;
const sameJson = (actual, expected, message) => eq(JSON.stringify(actual), JSON.stringify(expected), message);

// ── A. 주소 한 곳 ─────────────────────────────────────────────────────────────────────────────────────────────────
check(() => eq(SITE.KAKAO_CHANNEL_CHAT_URL_V229177, `${CHANNEL}/chat`, "A 1:1 채팅 주소는 앞 판 값 그대로"), "A chat url");
check(() => eq(SITE.KAKAO_CHATBOT_INVITE_LABEL_V229177, LABEL, "A 단추 이름 ‘단톡방에 초대하기’"), "A label");
// 표식 목록은 다른 모듈이 가져가지 않아 내보내지 않는다(빌드가 내보내기 묶음을 가져가는 이름으로 맞춘다) — 원본 글로 본다.
check(() => eq((fs.readFileSync(new URL("../src/modules/public/site-config.js", import.meta.url), "utf8").match(/^const KAKAO_CHATBOT_INVITE_REFERERS_V229177 = Object\.freeze\((\[[^\]]*\])\);$/m) || ["", ""])[1], JSON.stringify(MARKS).replace(/,/g, ", "), "A 정해 둔 표식은 일곱 값이고 바꿀 수 없다(Object.freeze)"), "A marks");
for (const mark of MARKS) check(() => ok(/^[a-z]+$/.test(mark) && SITE.kakaoChatbotInviteUrlV229177(mark) === `${INVITE_URL}?referer=${mark}`, `A 표식 ${mark} → 그 표식을 붙인 주소(영문 소문자)`), `A mark ${mark}`);
for (const odd of [undefined, null, "", "news", "WebHome", "webhome ", " webhome", "webhome&x=1", "webhome#top", "web home", "chatsettle?x=1", "webhome\n", 1, true, ["webhome"], { toString: () => "webhome" }]) {
  check(() => eq(SITE.kakaoChatbotInviteUrlV229177(odd), INVITE_URL, `A 정해 두지 않은 값 ${oneLine(JSON.stringify(odd) ?? String(odd))} → 표식 없는 주소`), `A odd ${String(odd)}`);
}
check(() => eq(SITE.kakaoChatbotInviteUrlV229177(), INVITE_URL, "A 값 없이 부르면 표식 없는 주소"), "A none");
{
  const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const walk = (dir) => fs.readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(`${dir}/${entry.name}`) : entry.name.endsWith(".js") ? [`${dir}/${entry.name}`] : []);
  const files = walk("src/modules").filter((file) => !file.endsWith("historical-runtime-assets.js")).sort();
  const counts = (pattern) => files.map((file) => [file, (read(file).match(pattern) || []).length]).filter(([, n]) => n);
  check(() => ok(files.length > 100, `A 원본 모듈 ${files.length}개를 읽었다`), "A files");
  check(() => sameJson(counts(/pf\.kakao\.com\//g), [["src/modules/public/site-config.js", 1]], "A 카카오톡 채널 주소 글자는 원본 모듈에 한 곳(site-config.js)"), "A channel literal");
  check(() => sameJson(counts(/chatbot\/invite/g), [["src/modules/public/site-config.js", 1]], "A 초대 링크 꼴도 그 파일 한 곳"), "A invite literal");
  check(() => sameJson(files.filter((file) => read(file).includes("kakaoChatbotInviteUrlV229177(")), ["src/modules/kakao/manual-guides.js", "src/modules/kakao/settle-commands-v229173.js", "src/modules/public/content-pages.js", "src/modules/public/site-config.js"], "A 초대 링크를 만드는 곳: 공개 쪽 머리 단추·‘함께쓰기’ 카드·정산 답(과 정의)"), "A callers");
  check(() => sameJson(files.filter((file) => /env\??\.KAKAO_INVITE_BUTTON_DISABLED/.test(read(file))), ["src/modules/kakao/response-builders.js"], "A 운영 변수를 읽는 곳은 앞 판의 한 군데뿐(새 변수 없음)"), "A env read");
  check(() => ok(!files.filter((file) => file.startsWith("src/modules/client/") || file.startsWith("src/modules/nlu/")).some((file) => read(file).includes("V229177")), "A 웹 화면 스크립트·공용 해석기(client·nlu) 파일에는 이 판의 이름이 없다"), "A client untouched");
}

// ── B. 공개 웹 다섯 쪽 ───────────────────────────────────────────────────────────────────────────────────────────
// 앞 두 단추와 수정일은 앞 판에서 그린 값이다.
const HEROES = {
  "/": [`<a class="pubBtn" href="/shared-living-cost-rules#inline-worksheet">가입 없이 생활비 정산하기</a><a class="pubBtn secondary" href="${CHANNEL}/chat">카카오톡에서 시작하기</a>`, "webhome", "2026-12-01"],
  "/kakao-guide": [`<a class="pubBtn" href="${CHANNEL}/chat">카카오톡에서 시작하기</a><a class="pubBtn secondary" href="/demo">예제로 확인하기</a>`, "webguide", "2026-12-01"],
  "/group-accountbook": ['<a class="pubBtn" href="#inline-worksheet">모임 회비와 택시비 정산하기</a><a class="pubBtn secondary" href="/demo#tour-settle">카톡 정산 답변 예시 보기</a>', "webgroup", "2026-12-16"],
  "/group-settlement": ['<a class="pubBtn" href="#inline-worksheet">바로 계산하기</a><a class="pubBtn secondary" href="/group-accountbook">단톡방 정산 방법</a>', "websettle", "2026-11-26"],
  "/shared-living-cost-rules": ['<a class="pubBtn" href="#inline-worksheet">입력값을 바꿔 계산하기</a><a class="pubBtn secondary" href="/assets/living-worksheet-v229160-shared-living-cost-rules.html?download=1">계산표 파일 저장</a>', "webliving", "2026-11-22"],
};
const heroOf = (html) => (html.match(/<div class="pubHeroActions">([\s\S]*?)<\/div>/) || ["", ""])[1];
const modifiedOf = (html) => (html.match(/수정 <time datetime="(\d{4}-\d{2}-\d{2})">/) || ["", ""])[1];
await withClock("2026-12-18", () => fixture(async (fx) => {
  const get = async (path) => {
    const res = await app.fetch(new Request(`${BASE}${path}`, { headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" }, redirect: "manual" }), fx.env, ctx);
    return { status: res.status, body: await res.text() };
  };
  const seen = new Set();
  for (const [path, [hero, mark, modified]] of Object.entries(HEROES)) {
    const page = await get(path);
    seen.add(path);
    check(() => eq(page.status, 200, `B ${path} 열림`), `B status ${path}`);
    check(() => eq(heroOf(page.body), `${hero}<a class="pubBtn secondary" href="${INVITE_URL}?referer=${mark}">${LABEL}</a>`, `B ${path} 머리 단추: 앞 판 두 단추 + 끝에 [단톡방에 초대하기](${mark})`), `B hero ${path}`);
    check(() => eq((page.body.match(/chatbot\/invite/g) || []).length, 1, `B ${path}: 초대 주소는 그 단추 한 곳`), `B one ${path}`);
    check(() => eq(modifiedOf(page.body), modified, `B ${path}: 수정일은 앞 판 그대로(글은 고치지 않았다)`), `B modified ${path}`);
    check(() => ok(page.body.includes(".pubHeroActions{display:flex;flex-wrap:wrap;gap:10px;margin:24px 0}") && page.body.includes(".pubHeroActions .pubBtn{flex:1 1 auto}"), `B ${path}: 머리 단추 묶음은 예전부터 있는 규칙으로 줄을 바꿔 쌓인다`), `B css ${path}`);
  }
  const map = await get("/sitemap.xml");
  const paths = new Set([...map.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname));
  check(() => ok(Object.keys(HEROES).every((path) => paths.has(path)), "B 다섯 쪽은 사이트맵에 있는 쪽이다"), "B in sitemap");
  for (const path of ["/updates", "/updates.xml", "/rss.xml", "/sitemap.xml", "/support", "/demo", "/guides", "/faq", "/kakao-sentences", "/guide"]) paths.add(path);
  let others = 0;
  for (const path of [...paths].sort()) {
    if (seen.has(path)) continue;
    const page = await get(path);
    others += 1;
    check(() => ok(!page.body.includes("chatbot/invite") && !page.body.includes(`>${LABEL}<`), `B ${path}: 초대 주소·단추가 없다`), `B other ${path}`);
  }
  check(() => ok(others >= 50, `B 다섯 쪽 밖의 공개 화면을 두루 봤다(${others}곳)`), "B others");
}));

// ── C. 1:1 ‘함께쓰기’ 카드 ────────────────────────────────────────────────────────────────────────────────────────
const TOGETHER_ON = [link("chattogether"), msg("이름설정"), msg("단톡방연결"), msg("초대코드"), msg("도움말")];
const TOGETHER_OFF = [msg("이름설정"), msg("단톡방연결"), msg("초대코드"), msg("도움말")];
const togetherRuns = {};
for (const [name, env] of [["on", {}], ["off", OFF], ["off-yes", { KAKAO_INVITE_BUTTON_DISABLED: " Yes " }], ["on-zero", { KAKAO_INVITE_BUTTON_DISABLED: "0" }]]) {
  togetherRuns[name] = await scene(async (fx) => {
    const room = hex("c-room"), A = hex("c-a");
    await say(fx, "점심 12000", { user: A, room });
    const direct = await say(fx, "함께쓰기", { user: BIN });
    const inRoom = await say(fx, "함께쓰기", { user: A, room });
    const others = [];
    for (const ask of ["도움말", "시작", "기록하기", "리포트보기", "예산정하기", "웹관리하기", "고치기", "정기지출 방법", "기록 방법"]) {
      others.push([`1:1 ‘${ask}’`, await say(fx, ask, { user: BIN })]);
      others.push([`단톡방 ‘${ask}’`, await say(fx, ask, { user: A, room })]);
    }
    return { direct, inRoom, others };
  }, { env });
}
{
  const { on, off } = togetherRuns;
  check(() => sameJson(on.direct.outputs, [{ textCard: { title: "함께쓰기", description: "같은 단톡방에서 기록하면\n모두 한 가계부를 함께 써요.", buttons: TOGETHER_ON, buttonLayout: "vertical" } }], "C 1:1 ‘함께쓰기’ 카드: 첫 자리에 [단톡방에 초대하기](chattogether), ‘초대코드’ 그대로 — 단추 다섯"), "C on");
  check(() => sameJson(off.direct.outputs, [{ textCard: { title: "함께쓰기", description: "같은 단톡방에서 기록하면\n모두 한 가계부를 함께 써요.", buttons: TOGETHER_OFF, buttonLayout: "vertical" } }], "C 끄면 1:1 ‘함께쓰기’ 카드는 예전 단추 넷"), "C off");
  check(() => ok(!on.direct.quick.length && !off.direct.quick.length, "C 1:1 ‘함께쓰기’ 에는 바로가기가 없다(켜든 끄든)"), "C quick");
  check(() => eq(on.direct.calls, off.direct.calls, "C 1:1 ‘함께쓰기’ 의 DB 호출 수는 켜든 끄든 같다"), "C calls");
  check(() => eq(withoutInviteLinkV229177(on.direct.raw), off.direct.raw, "C 1:1 ‘함께쓰기’: 그 단추만 떼면 끈 답과 글자까지 같다"), "C strip");
  check(() => eq(togetherRuns["off-yes"].direct.raw, off.direct.raw, "C 값 ‘ Yes ’ 로 끈 답 = ‘1’ 로 끈 답"), "C yes");
  check(() => eq(togetherRuns["on-zero"].direct.raw, on.direct.raw, "C 값 ‘0’ 은 켜진 답"), "C zero");
  check(() => sameJson(on.inRoom.buttons.map((b) => [b.label, b.action]), [["친구 초대하기", "inviteMember"], ["이름설정", "message"], ["단톡방연결", "message"], ["다른 방에서도 쓰기", "invite"], ["도움말 보기", "message"]], "C 단톡방 ‘함께쓰기’ 카드는 앞 판 그대로(그 주소 없음)"), "C room");
  check(() => ok(!on.inRoom.anyLink && !off.inRoom.anyLink, "C 단톡방 ‘함께쓰기’ 에는 초대 주소·이름이 없다(켜든 끄든)"), "C room none");
  for (const [index, [label, reply]] of on.others.entries()) {
    check(() => ok(!reply.anyLink, `C ${label}: 초대 주소·이름이 없다(‘함께쓰기’ 카드에만)`), `C other ${label}`);
    check(() => eq(reply.json, off.others[index][1].json, `C ${label}: 켜든 끄든 글자까지 같다`), `C other same ${label}`);
  }
}

// ── D·E. 1:1 에서 나누는 사람이 한 명뿐인 정산 답 · 끄고 켠 두 번 ─────────────────────────────────────────────────
// 걸음: [이름, 사람, 말, 방] — 사람 S 는 1:1 에서 처음 기록해 혼자 쓰는 가계부를 만든다. BIN 은 둘이 나누는 가계부(house-home)다.
const STEPS = [
  ["첫 기록", "S", "점심 12000"],
  ["혼자 정산", "S", "정산"],
  ["혼자 이번 달 정산", "S", "이번 달 정산"],
  ["혼자 12월 정산", "S", "12월 정산"],
  ["빈 달(11월)", "S", "11월 정산"],
  ["+11월 기록"],
  ["다른 달(11월)", "S", "11월 정산"],
  ["+둘 기록"],
  ["둘이 나누는 1:1 정산", "BIN", "정산"],
  ["둘이 나누는 1:1 정산(구성원)", "WIFI", "정산"],
  ["정산 완료 묻기", "S", "이번 달 정산 완료"],
  ["정산 완료 표시", "S", "12월 1건 표시하기"],
  ["모두 정산한 달", "S", "정산"],
  ["다음 기록", "S", "커피 3000"],
  ["일부만 정산한 달", "S", "정산"],
  ["단톡방 첫 기록", "R", "점심 9000", "room"],
  ["단톡방 혼자 정산([나도 정산])", "R", "정산", "room"],
  ["단톡방 둘째 사람", "R2", "나도 정산", "room"],
  ["단톡방 둘이 나누는 정산", "R", "정산", "room"],
];
const runSteps = (env) => scene(async (fx) => {
  const keys = { S: hex("d-solo"), BIN, WIFI, R: hex("d-room-a"), R2: hex("d-room-b") }, room = hex("d-room");
  const out = {};
  for (const [name, who, text, where] of STEPS) {
    if (name === "+11월 기록") { addTx(fx, { hid: householdOf(fx, keys.S), user: userByKey(fx, keys.S).id, date: "2026-11-20", amount: 30000 }); continue; }
    if (name === "+둘 기록") {
      addTx(fx, { hid: "house-home", user: "user-bin", date: "2026-12-05", amount: 40000 });
      addTx(fx, { hid: "house-home", user: "user-wifi", date: "2026-12-06", amount: 20000 });
      continue;
    }
    out[name] = await say(fx, text, { user: keys[who], room: where ? room : "" });
  }
  out.soloMembers = membersOf(fx, householdOf(fx, keys.S));
  return out;
}, { env });
const on = await runSteps({}), off = await runSteps(OFF);
{
  check(() => eq(on.soloMembers, 1, "D 1:1 에서 처음 기록한 사람의 가계부는 혼자 쓰는 가계부다"), "D solo members");
  const solo = on["혼자 정산"], soloOff = off["혼자 정산"];
  const SOLO_HEAD = "📊 2026-12 정산\n이번 달 쓴 돈은 12,000원이에요. 나눌 사람이 한 명뿐이에요.\n\n💸 서로 주고받을 돈이 없어요.";
  check(() => ok(soloOff.outputs.length === 1 && String(soloOff.outputs[0]?.simpleText?.text || "").startsWith(SOLO_HEAD), "D 끈 때 혼자 쓰는 1:1 정산 답은 예전 글 말풍선 하나"), "D off shape");
  check(() => sameJson(solo.outputs, [soloOff.outputs[0], { textCard: { description: SETTLE_CARD_TEXT, buttons: [link("chatsettle")], buttonLayout: "vertical" } }], "D 혼자 쓰는 1:1 정산 답: 예전 글 말풍선 그대로 + 뒤에 카드 하나(글 한 줄 + [단톡방에 초대하기](chatsettle))"), "D on shape");
  check(() => ok(JSON.stringify(solo.quick) === JSON.stringify([SETTLE_DONE]) && JSON.stringify(soloOff.quick) === JSON.stringify([SETTLE_DONE]), "D 바로가기는 켜든 끄든 예전처럼 [이번 달 정산 완료] 하나"), "D quick");
  check(() => ok(SETTLE_CARD_TEXT.length <= 400 && !/https?:\/\//.test(SETTLE_CARD_TEXT) && !SETTLE_CARD_TEXT.includes("무료"), "D 카드 글: 카드 한도 안·주소 없음·‘무료’ 없음"), "D card text");
  for (const name of ["혼자 이번 달 정산", "혼자 12월 정산"]) check(() => eq(on[name].json, solo.json, `D ‘${name}’ 도 같은 답`), `D same ${name}`);
  const november = on["다른 달(11월)"];
  check(() => ok(String(november.outputs[0]?.simpleText?.text || "").startsWith("📊 2026-11 정산\n11월에 쓴 돈은 30,000원이에요. 나눌 사람이 한 명뿐이에요.") && JSON.stringify(november.outputs[1]) === JSON.stringify({ textCard: { description: SETTLE_CARD_TEXT, buttons: [link("chatsettle")], buttonLayout: "vertical" } }) && november.outputs.length === 2, "D 다른 달(11월)의 혼자 쓰는 정산 답에도 같은 카드"), "D november");
  for (const name of ["첫 기록", "빈 달(11월)", "둘이 나누는 1:1 정산", "둘이 나누는 1:1 정산(구성원)", "정산 완료 묻기", "정산 완료 표시", "모두 정산한 달", "다음 기록", "단톡방 첫 기록", "단톡방 혼자 정산([나도 정산])", "단톡방 둘째 사람", "단톡방 둘이 나누는 정산"]) {
    check(() => ok(!on[name].anyLink, `D ${name}: 초대 주소·이름이 없다`), `D none ${name}`);
  }
  check(() => ok(String(on["둘이 나누는 1:1 정산"].text).includes("💸 이렇게 보내면 돼요"), "D 둘이 나누는 1:1 정산 답은 보낼 돈을 알린다(카드 없음 — 위)"), "D two");
  check(() => ok(String(on["모두 정산한 달"].text).includes("모두 정산 완료"), "D 모두 정산한 달의 답(카드 없음 — 위)"), "D all done");
  const partly = on["일부만 정산한 달"];
  check(() => ok(partly.outputs.length === 2 && String(partly.outputs[0]?.simpleText?.text || "").startsWith("📊 2026-12 정산\n이번 달 아직 정산하지 않은 지출은 3,000원이에요.") && JSON.stringify(partly.links) === JSON.stringify([link("chatsettle")]), "D 일부만 정산한 달의 혼자 쓰는 정산 답에도 카드(남은 지출을 나눌 사람이 한 명뿐)"), "D partly");
  check(() => ok(on["단톡방 혼자 정산([나도 정산])"].labels.join("|") === "나도 정산" && on["단톡방 둘이 나누는 정산"].invites.length === 1, "D 단톡방 답은 앞 판 그대로([나도 정산]·‘다른 방에서도 쓰기’)"), "D room");
  // E. 끄고 켠 두 번
  let linked = 0;
  for (const [name] of STEPS.filter((step) => step.length > 1)) {
    const a = on[name], b = off[name];
    check(() => eq(a.calls, b.calls, `E ${name}: DB 호출 수는 켜든 끄든 같다`), `E calls ${name}`);
    check(() => ok(!b.anyLink, `E 끈 때 ${name}: 초대 주소·이름이 없다`), `E off ${name}`);
    if (a.anyLink) {
      linked += 1;
      check(() => eq(normIds(withoutInviteLinkV229177(a.raw)), b.json, `E ${name}: 그 단추만 떼면 끈 답과 글자까지 같다`), `E strip ${name}`);
    } else if (a.invites.length) {
      // 단톡방 답의 ‘다른 방에서도 쓰기’(앞 판) — 같은 변수로 꺼진다. 그 단추만 떼면 끈 답과 같다(앞 판 도우미).
      check(() => eq(normIds(withoutInviteButtonV229176(a.raw)), b.json, `E ${name}: 단톡방의 ‘다른 방에서도 쓰기’ 만 떼면 끈 답과 글자까지 같다(앞 판 그대로)`), `E strip room ${name}`);
    } else check(() => eq(a.json, b.json, `E ${name}: 그 단추가 없는 답은 켜든 끄든 글자까지 같다`), `E same ${name}`);
  }
  check(() => eq(linked, 5, "E 카드가 붙은 걸음은 다섯(혼자 정산 셋·다른 달·일부만 정산한 달)"), "E coverage");
}
// E. 비교 도우미는 정해진 두 꼴만 받는다.
{
  const wrap = (outputs, quickReplies) => JSON.stringify({ version: "2.0", template: quickReplies ? { outputs, quickReplies } : { outputs } });
  const strip = (outputs, quickReplies) => { try { return JSON.parse(withoutInviteLinkV229177(wrap(outputs, quickReplies))).template.outputs; } catch (error) { return `던짐: ${String(error?.message || error).slice(0, 40)}`; } };
  const bubble = { simpleText: { text: "글" } };
  const cardOf = (card) => ({ textCard: { ...card, buttonLayout: "vertical" } });
  const good = [
    ["카드의 첫 단추 → 그 단추만 뗀다", [cardOf({ title: "함께쓰기", description: "글", buttons: [link("chattogether"), msg("하나")] })], [cardOf({ title: "함께쓰기", description: "글", buttons: [msg("하나")] })]],
    ["답 끝의 글과 그 단추만 있는 카드 → 그 출력을 뗀다", [bubble, cardOf({ description: "글", buttons: [link("chatsettle")] })], [bubble]],
  ];
  for (const [name, outputs, expected] of good) check(() => sameJson(strip(outputs), expected, `E 비교 도우미 — ${name}`), `E good ${name}`);
  const bad = [
    ["그 단추가 없다", [cardOf({ description: "글", buttons: [msg("하나")] })]],
    ["그 단추가 첫 자리가 아니다", [cardOf({ description: "글", buttons: [msg("하나"), link("chattogether")] })]],
    ["그 단추가 둘", [cardOf({ description: "글", buttons: [link("chattogether"), link("chatsettle")] })]],
    ["두 출력에 하나씩", [cardOf({ description: "글", buttons: [link("chattogether"), msg("하나")] }), cardOf({ description: "글", buttons: [link("chatsettle")] })]],
    ["정해 두지 않은 표식", [cardOf({ description: "글", buttons: [{ ...link("chattogether"), webLinkUrl: `${INVITE_URL}?referer=webhome` }, msg("하나")] })]],
    ["표식 없는 주소", [cardOf({ description: "글", buttons: [{ ...link("chattogether"), webLinkUrl: INVITE_URL }, msg("하나")] })]],
    ["다른 이름", [cardOf({ description: "글", buttons: [{ ...link("chattogether"), label: "초대하기" }, msg("하나")] })]],
    ["덧붙은 키가 있는 단추", [cardOf({ description: "글", buttons: [{ ...link("chattogether"), extra: 1 }, msg("하나")] })]],
    ["카드 하나뿐인 답", [cardOf({ description: "글", buttons: [link("chatsettle")] })]],
    ["답 끝이 아니다", [bubble, cardOf({ description: "글", buttons: [link("chatsettle")] }), bubble]],
    ["제목이 붙은 단추 하나 카드", [bubble, cardOf({ title: "제목", description: "글", buttons: [link("chatsettle")] })]],
    ["늘어놓는 방향이 다른 카드", [bubble, { textCard: { description: "글", buttons: [link("chatsettle")], buttonLayout: "horizontal" } }]],
    ["한 출력에 말풍선 둘", [{ simpleText: { text: "글" }, textCard: { description: "글", buttons: [link("chatsettle")], buttonLayout: "vertical" } }]],
    ["글 속에 그 주소", [{ simpleText: { text: `${INVITE_URL}?referer=chatsettle` } }, cardOf({ description: "글", buttons: [link("chatsettle")] })]],
  ];
  for (const [name, outputs] of bad) check(() => ok(String(strip(outputs)).startsWith("던짐: "), `E 비교 도우미 — ${name}: 떼지 않고 던진다(${JSON.stringify(strip(outputs)).slice(0, 80)})`), `E bad ${name}`);
  check(() => ok(String(strip([bubble, cardOf({ description: "글", buttons: [link("chatsettle")] })], [{ label: "x", action: "message", messageText: INVITE_URL }])).startsWith("던짐: "), "E 비교 도우미 — 바로가기에 그 주소가 있으면 던진다"), "E bad quick");
}

// ── F. 문서 ──────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const readDoc = (path) => { try { return fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8"); } catch (_) { return ""; } }; // 문서가 없는 트리에서는 빈 글 — 아래 확인이 떨어진다
  const config = readDoc("docs/OPERATIONS_CONFIG.md");
  check(() => ok(config.includes("V22.9.177 부터는 1:1 채팅의 [단톡방에 초대하기] 주소 단추 두 곳") && config.includes("공개 웹 다섯 쪽의 같은 이름 단추는 이 변수와 상관없다."), "F 운영 변수 문서: 1:1 의 두 단추도 함께 끄고 공개 웹은 상관없다"), "F config");
  const rules = readDoc("docs/kakao-manual/03_KAKAO_CANONICAL_RULES_AND_CONFLICTS.md"), learned = readDoc("docs/kakao-manual/LEARNED_SUMMARY.md");
  check(() => ok(/- 2026-12-18 휴대폰 카카오톡에서 .*초대할 채팅방을 고르는 창이 뜨고.*V22\.9\.177 부터 공개 웹 다섯 쪽의 머리 단추와 1:1 채팅 두 곳.*referer 값은 아직 받지 않는다\./.test(rules), "F 카카오 규칙 문서: 확인한 날·쓰는 곳·표식은 아직 받지 않는다"), "F rules");
  check(() => ok(/2026-12-18 휴대폰에서 이 링크로 방을 골라 챗봇이 초대되는 것을 확인했다\. V22\.9\.177 부터 공개 웹 다섯 쪽·1:1 두 곳에 이 링크 단추를 둔다/.test(learned), "F 카카오 요약 문서: 같은 내용"), "F learned");
}

check(() => eq(quickLinks.join(" / "), "", "E 초대 주소는 어떤 답에서도 바로가기(quickReplies)로 나가지 않는다 — 카드 단추로만"), "E no quick link");

if (failures.length) {
  console.error(`FAIL: ${TITLE} [${MODE}] — ${failures.length} of ${checks} checks`);
  for (const item of failures) console.error(` - ${item}`);
  process.exit(1);
}
console.log(`PASS: ${TITLE} [${MODE}] — 공개 웹 다섯 쪽과 1:1 두 곳의 [단톡방에 초대하기], 같은 운영 변수로 끄기, 문서 (${checks} checks)`);
