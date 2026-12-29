// V22.9.177 검사 — 카카오 공식 ‘챗봇 초대하기 링크’(누르면 초대할 단톡방을 고르는 창이 뜬다 — 2026-12-18 휴대폰 카카오톡에서 확인)를 공개 웹 다섯 쪽과 1:1 채팅 두 곳에 둔다.
// 새 DB 표·칸·설정 키·SQL·Secret·운영 변수는 없다. 1:1 의 두 단추는 V22.9.176 의 운영 변수 KAKAO_INVITE_BUTTON_DISABLED 로 함께 꺼진다(공개 웹 단추는 그 변수와 상관없다).
// 모든 길의 DB 호출 수는 그대로다 — 걸음마다 앞 판(1aa3afc0)의 같은 픽스처에서 잰 값으로 고정한다(켜고 끈 두 번이 함께 느는 것도 잡는다 — Codex 처음 검토 검사 P2-4).
//  A. 주소 한 곳: site-config.js 가 채널 주소에서 1:1 채팅 주소와 초대 링크를 만든다. 표식(referer)은 정해 둔 값(V22.9.192 부터 여덟)만 붙이고 그 밖의 값은 표식 없는 주소다.
//     원본 모듈에서 채널 주소 글자와 초대 링크 꼴은 그 파일 한 곳뿐이고, 운영 변수를 읽는 곳은 앞 판의 한 군데뿐이다.
//  B. 공개 웹 다섯 쪽(/, /kakao-guide, /group-accountbook, /group-settlement, /shared-living-cost-rules): 머리 단추 묶음 끝에 [단톡방에 초대하기] 하나(쪽마다 표식).
//     앞 두 단추·수정일은 앞 판 그대로이고 그 쪽의 초대 주소는 그 단추 하나다. 운영 변수 KAKAO_INVITE_BUTTON_DISABLED 를 넣어도 다섯 쪽의 머리 단추는 같다.
//     사이트맵의 다른 모든 쪽과 소식·RSS·사이트맵(모두 200 으로 열린 쪽만 센다)에는 그 주소가 없다.
//     묶음은 예전부터 있는 규칙으로 줄을 바꿔 쌓인다(새 CSS 없음 — 화면은 창 없는 Chrome 으로 따로 봤다).
//  C. 1:1 ‘함께쓰기’: 카드는 앞 판 그대로(단추 넷 — 카드의 단추 수를 늘리지 않는다: 카카오 일반 챗봇 문서는 세로 단추를 3개까지로 적는다 — Codex 처음 검토 제품 P1 가능성),
//     그 뒤에 [단톡방에 초대하기](chattogether) 단추 하나만 단 카드를 따로 하나 붙인다. 끄면 그 카드만 빠진다. 단톡방 ‘함께쓰기’ 카드와 다른 설명서 화면은 앞 판 그대로다.
//  D. 1:1 에서 나누는 사람이 한 명이고 정산할 순지출이 남은 정산 답: 글 말풍선·바로가기는 그대로, 뒤에 카드 하나(글 + [단톡방에 초대하기](chatsettle)). 다른 달의 답에도 단다.
//     둘 이상이 나누는 답·정산할 지출이 없는 달·모두 정산 완료한 달·단톡방 답(혼자 쓰는 방의 [나도 정산] 포함)에는 없다. 카드 글은 기록할 수 없는 구성원(조회 전용)이 받아도 맞다
//     (Codex 처음 검토 제품 P2). 정산 글 속에 서비스 주소가 있으면(구성원 이름) 1:1 주소 변환이 단 ‘바로 열기’ 카드가 맨 끝, 초대 카드는 그 앞이다(제품 P3 — 그 순서를 둔다).
//  E. 끄고 켠 두 번: D 의 걸음을 운영 변수 없이·넣고 돌려 걸음마다 견준다 — 그 카드만 다르고(떼면 글자까지 같다 — lib-audit-v22934.mjs withoutInviteLinkV229177) DB 호출 수는 고정값.
//     그 비교 도우미는 카드 종류마다 정확한 꼴만 받는다. 그 주소는 어떤 답에서도 바로가기(quickReplies)로 나가지 않는다.
//  F. 문서: 운영 변수 문서(1:1 단추도 함께 끈다·공개 웹은 상관없다) · 카카오 규칙·요약 문서(확인한 날·쓰는 곳·표식은 아직 받지 않는다·일반 챗봇 문서의 세로 3개).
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
const MARKS = ["webhome", "webdemo", "webguide", "webgroup", "websettle", "webliving", "chattogether", "chatsettle"];
const link = (mark) => ({ label: LABEL, action: "webLink", webLinkUrl: `${INVITE_URL}?referer=${mark}` });
const msg = (text) => ({ label: text, action: "message", messageText: text });
const SETTLE_CARD_TEXT = "함께 쓴 돈은 같은 가계부에 기록하면 정산할 수 있어요. 같이 쓰는 단톡방에 말해가계부가 없으면 아래 단추로 초대해 보세요.";
const TOGETHER_CARD_TEXT = "같이 쓰는 단톡방에 말해가계부가 없으면 아래 단추로 초대해 보세요.";
// 1:1 의 [단톡방에 초대하기] 카드: 제목 없이 글과 그 단추 하나(두 곳 같은 꼴 — 글과 표식만 다르다).
const inviteCard = (mark, description) => ({ textCard: { description, buttons: [link(mark)], buttonLayout: "vertical" } });
const SETTLE_DONE = msg("12월 정산 완료"); // V22.9.185: 단추는 이번 달도 달 이름으로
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
check(() => eq((fs.readFileSync(new URL("../src/modules/public/site-config.js", import.meta.url), "utf8").match(/^const KAKAO_CHATBOT_INVITE_REFERERS_V229177 = Object\.freeze\((\[[^\]]*\])\);$/m) || ["", ""])[1], JSON.stringify(MARKS).replace(/,/g, ", "), "A 정해 둔 표식은 여덟 값이고(V22.9.192 에 webdemo 를 더했다) 바꿀 수 없다(Object.freeze)"), "A marks");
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
  "/": [`<a class="pubBtn" href="/shared-living-cost-rules#inline-worksheet">가입 없이 생활비 정산하기</a><a class="pubBtn secondary" href="${CHANNEL}/chat">카카오톡에서 시작하기</a>`, "webhome", SITE.PAYDAY_GUIDE_DATE_V229184], // V22.9.184: 첫 화면 목록의 급여일 글을 고쳐 첫 화면의 수정일도 그 날이다(앞 값 2026-12-01)
  "/kakao-guide": [`<a class="pubBtn" href="${CHANNEL}/chat">카카오톡에서 시작하기</a><a class="pubBtn secondary" href="/demo">예제로 확인하기</a>`, "webguide", "2026-12-29"], // V22.9.192: ‘단톡방에 말해가계부를 넣는 두 가지 길’ 절을 더한 날(앞 값 2026-12-01)
  "/group-accountbook": ['<a class="pubBtn" href="#inline-worksheet">모임 회비와 택시비 정산하기</a><a class="pubBtn secondary" href="/demo#tour-settle">카톡 정산 답변 예시 보기</a>', "webgroup", "2026-12-16"],
  "/group-settlement": ['<a class="pubBtn" href="#inline-worksheet">바로 계산하기</a><a class="pubBtn secondary" href="/group-accountbook">단톡방 정산 방법</a>', "websettle", "2026-11-26"],
  "/shared-living-cost-rules": ['<a class="pubBtn" href="#inline-worksheet">입력값을 바꿔 계산하기</a><a class="pubBtn secondary" href="/assets/living-worksheet-v229160-shared-living-cost-rules.html?download=1">계산표 파일 저장</a>', "webliving", "2026-11-22"],
};
// V22.9.192: 첫 화면은 600px 보다 넓은 폭의 묶음(pubDoorWide)이 앞 판 차례 그대로다. 휴대폰 폭의 묶음과 /demo·신호 스크립트는 validate-v229192-room-door 가 본다.
const heroOf = (html) => (html.match(/<div class="pubHeroActions(?: pubDoorWide)?">([\s\S]*?)<\/div>/) || ["", ""])[1];
const INVITE_COUNT = { "/": 2, "/kakao-guide": 2 }; // 첫 화면 = 두 폭의 묶음에 하나씩, /kakao-guide = 머리와 새 절. 나머지는 머리 단추 하나
const heroesOn = {}, invitesOn = {};
const invitesOf = (html) => [...html.matchAll(/<a class="[^"]*" href="[^"]*chatbot\/invite[^"]*">[^<]*<\/a>/g)].map((m) => m[0]).join("\n"); // 그 쪽의 모든 초대 단추(폭별 묶음·새 절·맨 아래 띠까지)
const publicGet = (fx, path) => app.fetch(new Request(`${BASE}${path}`, { headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" }, redirect: "manual" }), fx.env, ctx)
  .then(async (res) => ({ status: res.status, body: await res.text() }));
const modifiedOf = (html) => (html.match(/수정 <time datetime="(\d{4}-\d{2}-\d{2})">/) || ["", ""])[1];
await withClock("2026-12-18", () => fixture(async (fx) => {
  const get = (path) => publicGet(fx, path);
  const seen = new Set();
  for (const [path, [hero, mark, modified]] of Object.entries(HEROES)) {
    const page = await get(path);
    seen.add(path);
    heroesOn[path] = heroOf(page.body);
    invitesOn[path] = invitesOf(page.body);
    check(() => eq(page.status, 200, `B ${path} 열림`), `B status ${path}`);
    check(() => eq(heroOf(page.body), `${hero}<a class="pubBtn secondary" href="${INVITE_URL}?referer=${mark}">${LABEL}</a>`, `B ${path} 머리 단추: 앞 판 두 단추 + 끝에 [단톡방에 초대하기](${mark})`), `B hero ${path}`);
    check(() => eq((page.body.match(/chatbot\/invite/g) || []).length, INVITE_COUNT[path] || 1, `B ${path}: 초대 주소는 정해 둔 자리에만`), `B one ${path}`);
    check(() => eq(modifiedOf(page.body), modified, `B ${path}: 수정일은 그 쪽의 글을 마지막으로 고친 날`), `B modified ${path}`);
    check(() => ok(page.body.includes(".pubHeroActions{display:flex;flex-wrap:wrap;gap:10px;margin:24px 0}") && page.body.includes(".pubHeroActions .pubBtn{flex:1 1 auto}"), `B ${path}: 머리 단추 묶음은 예전부터 있는 규칙으로 줄을 바꿔 쌓인다`), `B css ${path}`);
  }
  const map = await get("/sitemap.xml");
  const paths = new Set([...map.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname));
  check(() => ok(Object.keys(HEROES).every((path) => paths.has(path)), "B 다섯 쪽은 사이트맵에 있는 쪽이다"), "B in sitemap");
  // 사이트맵 밖으로 더 보는 곳: 소식·RSS(/updates.xml)·사이트맵 자신과 사이트맵에 없는 공개 화면. 모두 200 으로 열려야 하고 200 인 쪽만 센다(Codex 처음 검토 검사 P3 — 예전에는 없는 주소의 404 화면도 셌다).
  for (const path of ["/updates", "/updates.xml", "/sitemap.xml", "/support", "/guides", "/faq", "/kakao-sentences"]) paths.add(path);
  invitesOn["/demo"] = invitesOf((await get("/demo")).body);
  paths.delete("/demo"); // V22.9.192: /demo 에도 초대 단추를 두었다(validate-v229192-room-door)
  let others = 0;
  for (const path of [...paths].sort()) {
    if (seen.has(path)) continue;
    const page = await get(path);
    check(() => eq(page.status, 200, `B ${path} 열림`), `B other status ${path}`);
    if (page.status === 200) others += 1;
    check(() => ok(!page.body.includes("chatbot/invite") && !page.body.includes(`>${LABEL}<`), `B ${path}: 초대 주소·단추가 없다`), `B other ${path}`);
  }
  check(() => ok(others >= 50, `B 여섯 쪽 밖의 공개 화면을 두루 봤다(200 으로 열린 ${others}곳)`), "B others");
}));
// 운영 변수를 넣은 트리: 다섯 쪽의 머리 단추는 넣지 않은 때와 글자까지 같다 — 공개 웹 단추는 그 변수와 상관없다(Codex 처음 검토 검사 P2-5). 새 픽스처·지운 전역 상태에서 연다.
await withClock("2026-12-18", () => fixture(async (fx) => {
  resetIsolateState();
  Object.assign(fx.env, OFF);
  for (const path of Object.keys(HEROES)) {
    const page = await publicGet(fx, path);
    check(() => ok(page.status === 200 && String(heroesOn[path] || "").includes("chatbot/invite") && heroOf(page.body) === heroesOn[path], `B 운영 변수를 넣어도 ${path} 의 머리 단추(초대 단추 포함)는 같다`), `B off ${path}`);
  }
  // V22.9.192: 머리 밖의 초대 단추(첫 화면의 휴대폰 폭 묶음, /demo 의 머리와 띠, /kakao-guide 의 새 절)도 그 변수와 상관없다.
  for (const [path, times] of [["/", 2], ["/demo", 2], ["/kakao-guide", 2]]) {
    const page = await publicGet(fx, path);
    check(() => ok(page.status === 200 && String(invitesOn[path] || "").split("\n").length === times && invitesOf(page.body) === invitesOn[path], `B 운영 변수를 넣어도 ${path} 의 초대 단추 ${times}개는 모두 같다`), `B off all ${path}`);
  }
}));

// ── C. 1:1 ‘함께쓰기’ 카드 ────────────────────────────────────────────────────────────────────────────────────────
// 앞 판의 1:1 ‘함께쓰기’ 카드(단추 넷) — 이 판에서도 글자까지 그대로다.
const TOGETHER_CARD = { textCard: { title: "함께쓰기", description: "같은 단톡방에서 기록하면\n모두 한 가계부를 함께 써요.", buttons: [msg("이름설정"), msg("단톡방연결"), msg("초대코드"), msg("도움말")], buttonLayout: "vertical" } };
// DB 호출 수: 앞 판(1aa3afc0)의 같은 픽스처·같은 걸음에서 잰 값(분류 표 있음/없음) — review-artifacts 의 판 폴더 work/calls 에서 쟀다. 이 판은 DB 를 부르는 길을 바꾸지 않았다.
const PINNED_CALLS_C = { "1:1 함께쓰기": [0, 0], "단톡방 함께쓰기": [3, 3] };
// 아래 ‘다른 설명서 화면’ 열여덟 걸음(1:1·단톡방 차례로)의 호출 수 — 두 모드가 같다.
// V22.9.187: 단톡방의 도움말·시작은 그 방에 기록이 있는지 한 줄을 더 읽는다(기록이 없으면 첫 카드로 답한다) — 5 → 6, 6 → 7. 1:1 은 그대로다.
const PINNED_CALLS_OTHERS = [4, 6, 5, 7, 0, 3, 0, 3, 0, 3, 0, 4, 0, 3, 0, 4, 0, 3];
const pinnedC = (name) => PINNED_CALLS_C[name][ABSENT ? 1 : 0];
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
  check(() => sameJson(on.direct.outputs, [TOGETHER_CARD, inviteCard("chattogether", TOGETHER_CARD_TEXT)], "C 1:1 ‘함께쓰기’: 카드는 앞 판 그대로(단추 넷, ‘초대코드’ 포함), 그 뒤에 [단톡방에 초대하기](chattogether) 단추 하나만 단 카드"), "C on");
  check(() => sameJson(off.direct.outputs, [TOGETHER_CARD], "C 끄면 1:1 ‘함께쓰기’ 는 앞 판 카드 하나"), "C off");
  check(() => ok(on.direct.outputs.every((output) => (output.textCard?.buttons || []).length <= 4), "C 1:1 ‘함께쓰기’ 답의 카드마다 세로 단추는 앞 판 수(넷) 이하 — 단추를 더하지 않고 카드를 따로 붙였다"), "C per card");
  check(() => ok(!on.direct.quick.length && !off.direct.quick.length, "C 1:1 ‘함께쓰기’ 에는 바로가기가 없다(켜든 끄든)"), "C quick");
  check(() => ok(on.direct.calls === pinnedC("1:1 함께쓰기") && off.direct.calls === pinnedC("1:1 함께쓰기"), `C 1:1 ‘함께쓰기’ 의 DB 호출 수는 앞 판에서 잰 값 그대로(켜든 끄든 — 실제 ${on.direct.calls}/${off.direct.calls})`), "C calls");
  check(() => ok(on.inRoom.calls === pinnedC("단톡방 함께쓰기") && off.inRoom.calls === pinnedC("단톡방 함께쓰기"), `C 단톡방 ‘함께쓰기’ 의 DB 호출 수도 앞 판에서 잰 값 그대로(실제 ${on.inRoom.calls}/${off.inRoom.calls})`), "C calls room");
  check(() => eq(withoutInviteLinkV229177(on.direct.raw, "chattogether"), off.direct.raw, "C 1:1 ‘함께쓰기’: 그 카드만 떼면 끈 답과 글자까지 같다"), "C strip");
  check(() => eq(togetherRuns["off-yes"].direct.raw, off.direct.raw, "C 값 ‘ Yes ’ 로 끈 답 = ‘1’ 로 끈 답"), "C yes");
  check(() => eq(togetherRuns["on-zero"].direct.raw, on.direct.raw, "C 값 ‘0’ 은 켜진 답"), "C zero");
  check(() => sameJson(on.inRoom.buttons.map((b) => [b.label, b.action]), [["친구 초대하기", "inviteMember"], ["이름설정", "message"], ["단톡방연결", "message"], ["다른 방에서도 쓰기", "invite"], ["기록하기", "mention"]], "C 단톡방 ‘함께쓰기’ 카드에는 그 주소가 없다(V22.9.187: 다섯째 단추가 [도움말 보기] 에서 [기록하기] 로)"), "C room");
  check(() => ok(!on.inRoom.anyLink && !off.inRoom.anyLink, "C 단톡방 ‘함께쓰기’ 에는 초대 주소·이름이 없다(켜든 끄든)"), "C room none");
  check(() => sameJson([on.others.map(([, reply]) => reply.calls), off.others.map(([, reply]) => reply.calls)], [PINNED_CALLS_OTHERS, PINNED_CALLS_OTHERS], "C 다른 설명서 화면의 DB 호출 수는 앞 판에서 잰 값 그대로(켜든 끄든)"), "C calls others");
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
// 걸음마다의 DB 호출 수: 앞 판(1aa3afc0)에서 잰 값 [분류 표 있음, 없음] — 켠 때·끈 때 모두 이 값이어야 한다.
// V22.9.179(답 줄이기): 1:1 한 건 저장은 지출자 줄이 없어져 기본 이름 사용자의 구성원 명단 읽기(한 번)가 빠졌다 — ‘첫 기록’ 47 → 46, ‘다음 기록’ 14/13 → 13/12. 단톡방 걸음은 그대로.
// V22.9.181(새 1:1 사용자의 첫 기록 고침): 완료 세 줄을 한 번에 쓰고 잠금 안 설정 넷을 묶어 읽어 ‘첫 기록’ 46 → 40.
const PINNED_CALLS = {
  "첫 기록": [40, 40], "혼자 정산": [9, 9], "혼자 이번 달 정산": [9, 9], "혼자 12월 정산": [9, 9], "빈 달(11월)": [9, 9], "다른 달(11월)": [9, 9],
  "둘이 나누는 1:1 정산": [9, 9], "둘이 나누는 1:1 정산(구성원)": [9, 9], "정산 완료 묻기": [10, 10], "정산 완료 표시": [15, 15], "모두 정산한 달": [9, 9],
  "다음 기록": [13, 12], "일부만 정산한 달": [9, 9], "단톡방 첫 기록": [36, 35], "단톡방 혼자 정산([나도 정산])": [10, 10], "단톡방 둘째 사람": [32, 32], "단톡방 둘이 나누는 정산": [10, 10],
};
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
  check(() => sameJson(solo.outputs, [soloOff.outputs[0], { textCard: { description: SETTLE_CARD_TEXT, buttons: [link("chatsettle")], buttonLayout: "vertical" } }], "D 혼자 쓰는 1:1 정산 답: 예전 글 말풍선 그대로 + 뒤에 카드 하나(글 + [단톡방에 초대하기](chatsettle))"), "D on shape");
  check(() => ok(JSON.stringify(solo.quick) === JSON.stringify([SETTLE_DONE]) && JSON.stringify(soloOff.quick) === JSON.stringify([SETTLE_DONE]), "D 바로가기는 켜든 끄든 예전처럼 [이번 달 정산 완료] 하나"), "D quick");
  check(() => ok([SETTLE_CARD_TEXT, TOGETHER_CARD_TEXT].every((text) => text.length <= 400 && !/https?:\/\//.test(text) && !text.includes("무료")), "D 두 카드 글: 카드 한도 안·주소 없음·‘무료’ 없음"), "D card text");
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
    check(() => ok(a.calls === PINNED_CALLS[name]?.[ABSENT ? 1 : 0] && b.calls === a.calls, `E ${name}: DB 호출 수는 앞 판에서 잰 값 그대로(켜든 끄든 — 실제 ${a.calls}/${b.calls}, 바람 ${PINNED_CALLS[name]?.[ABSENT ? 1 : 0]})`), `E calls ${name}`);
    check(() => ok(!b.anyLink, `E 끈 때 ${name}: 초대 주소·이름이 없다`), `E off ${name}`);
    if (a.anyLink) {
      linked += 1;
      check(() => eq(normIds(withoutInviteLinkV229177(a.raw, "chatsettle")), b.json, `E ${name}: 그 카드만 떼면 끈 답과 글자까지 같다`), `E strip ${name}`);
    } else if (a.invites.length) {
      // 단톡방 답의 ‘다른 방에서도 쓰기’(앞 판) — 같은 변수로 꺼진다. 그 단추만 떼면 끈 답과 같다(앞 판 도우미).
      check(() => eq(normIds(withoutInviteButtonV229176(a.raw)), b.json, `E ${name}: 단톡방의 ‘다른 방에서도 쓰기’ 만 떼면 끈 답과 글자까지 같다(앞 판 그대로)`), `E strip room ${name}`);
    } else check(() => eq(a.json, b.json, `E ${name}: 그 단추가 없는 답은 켜든 끄든 글자까지 같다`), `E same ${name}`);
  }
  check(() => eq(linked, 5, "E 카드가 붙은 걸음은 다섯(혼자 정산 셋·다른 달·일부만 정산한 달)"), "E coverage");
  check(() => eq(STEPS.filter((step) => step.length > 1).filter(([name]) => !PINNED_CALLS[name]).map(([name]) => name).join(", "), "", "E 모든 걸음에 앞 판에서 잰 호출 수가 있다"), "E pinned all");
}
// D. 기록할 수 없는 구성원(조회 전용)이 1:1 에서 받는 혼자 정산 답: 카드는 붙고(조건은 그대로) 글은 그 사람에게도 맞다 — ‘기록해 보세요’ 라고 시키지 않는다(Codex 처음 검토 제품 P2).
// 정산 글 속에 서비스 주소가 있으면(구성원 이름) 1:1 주소 변환이 그 주소를 맨 끝 ‘바로 열기’ 카드로 옮기고 초대 카드는 그 앞에 선다(제품 P3 — 이 순서를 둔다, 말풍선 셋).
// 두 장면도 운영 변수를 켜고 끈 두 번 돌려, DB 호출 수를 앞 판(1aa3afc0)의 같은 장면에서 잰 값(두 모드 모두 9 — 켜든 끄든)으로 고정하고, 그 카드만 떼면 끈 답과 글자까지 같은지 본다
// (Codex 재검토 검사 P2-3 — 예전에는 켠 때 한 번만 돌고 호출 수를 보지 않았다).
{
  const PINNED_SCENE_CALLS = 9;
  const viewerScene = (env) => scene(async (fx) => {
    const row = fx.db.household_members.find((r) => r.household_id === "house-home" && r.user_id === "user-wifi");
    row.role = "viewer";
    addTx(fx, { hid: "house-home", user: "user-bin", date: "2026-12-05", amount: 12000 });
    return say(fx, "정산", { user: WIFI });
  }, { env });
  const viewer = await viewerScene({}), viewerOff = await viewerScene(OFF);
  check(() => ok(String(viewer.outputs[0]?.simpleText?.text || "").includes("나눌 사람이 한 명뿐이에요") && JSON.stringify(viewer.outputs.slice(1)) === JSON.stringify([inviteCard("chatsettle", SETTLE_CARD_TEXT)]), `D 조회 전용 구성원이 1:1 에서 본 혼자 정산 답에도 같은 카드(${oneLine(viewer.text).slice(0, 80)})`), "D viewer");
  check(() => ok(!SETTLE_CARD_TEXT.includes("기록해 보세요") && SETTLE_CARD_TEXT.startsWith("함께 쓴 돈은 같은 가계부에 기록하면 정산할 수 있어요."), "D 카드 글은 기록하라고 시키지 않는다(정산은 같은 가계부 기준)"), "D viewer text");
  const namedScene = (env) => scene(async (fx) => {
    const key = hex("d-named");
    await say(fx, "점심 12000", { user: key });
    userByKey(fx, key).nickname = "민지 https://malhaebook.com/my"; // 구성원 이름은 사용자 이름(users.nickname)에서 읽는다
    check(() => ok(householdOf(fx, key), "D 준비: 이름에 주소를 넣은 사람의 가계부"), "D named setup");
    return say(fx, "정산", { user: key });
  }, { env });
  const named = await namedScene({}), namedOff = await namedScene(OFF);
  const open = named.outputs[2]?.textCard;
  check(() => ok(named.outputs.length === 3 && !/https?:\/\//.test(String(named.outputs[0]?.simpleText?.text || "")) && JSON.stringify(named.outputs[1]) === JSON.stringify(inviteCard("chatsettle", SETTLE_CARD_TEXT)) && open?.title === "바로 열기" && JSON.stringify((open?.buttons || []).map((b) => b.webLinkUrl)) === JSON.stringify([`${BASE}/my`]), `D 이름에 서비스 주소가 든 혼자 정산 답: 글 → 초대 카드 → ‘바로 열기’ 카드(${JSON.stringify(named.outputs).slice(0, 200)})`), "D named order");
  check(() => eq(JSON.stringify(JSON.parse(withoutInviteLinkV229177(named.raw, "chatsettle")).template.outputs.map((o) => Object.keys(o)[0])), JSON.stringify(["simpleText", "textCard"]), "D 그 답도 비교 도우미가 초대 카드만 뗀다(‘바로 열기’ 카드는 둔다)"), "D named strip");
  for (const [name, a, b] of [["조회 전용 구성원의 혼자 정산", viewer, viewerOff], ["이름에 주소가 든 구성원의 혼자 정산", named, namedOff]]) {
    check(() => ok(a.calls === PINNED_SCENE_CALLS && b.calls === PINNED_SCENE_CALLS, `D ${name}: DB 호출 수는 앞 판에서 잰 값 그대로(켜든 끄든 — 실제 ${a.calls}/${b.calls}, 바람 ${PINNED_SCENE_CALLS})`), `D scene calls ${name}`);
    check(() => ok(!b.anyLink, `D 끈 때 ${name}: 초대 주소·이름이 없다`), `D scene off ${name}`);
    check(() => eq(normIds(withoutInviteLinkV229177(a.raw, "chatsettle")), b.json, `D ${name}: 그 카드만 떼면 끈 답과 글자까지 같다`), `D scene strip ${name}`);
  }
}
// E. 비교 도우미는 카드 종류마다 정확한 꼴만 받는다(Codex 처음 검토 검사 P2-2 — 주소의 형, 카드별 표식·글, 단추 하나, 그 주소 글자가 답에 한 번).
{
  const wrap = (outputs, quickReplies) => JSON.stringify({ version: "2.0", template: quickReplies ? { outputs, quickReplies } : { outputs } });
  const strip = (outputs, referer, quickReplies) => { try { return JSON.parse(withoutInviteLinkV229177(wrap(outputs, quickReplies), referer)).template.outputs; } catch (error) { return `던짐: ${String(error?.message || error).slice(0, 40)}`; } };
  const bubble = { simpleText: { text: "글" } };
  const SETTLE = inviteCard("chatsettle", SETTLE_CARD_TEXT), TOGETHER = inviteCard("chattogether", TOGETHER_CARD_TEXT);
  const OPEN = { textCard: { title: "바로 열기", buttons: [{ label: "웹 가계부", action: "webLink", webLinkUrl: `${BASE}/my` }], buttonLayout: "vertical" } };
  const settleWith = (patch) => ({ textCard: { ...SETTLE.textCard, ...patch } });
  const openWith = (patch) => ({ textCard: { ...OPEN.textCard, buttons: [{ ...OPEN.textCard.buttons[0], ...patch }] } });
  const OPEN3 = { textCard: { ...OPEN.textCard, buttons: [OPEN.textCard.buttons[0], { label: "가".repeat(14), action: "webLink", webLinkUrl: `${BASE}/my/households` }, { label: "설정", action: "webLink", webLinkUrl: `${BASE}/my/settings` }] } };
  const manualWith = (buttons) => ({ textCard: { ...TOGETHER_CARD.textCard, buttons } });
  const buttonWith = (patch) => settleWith({ buttons: [{ ...link("chatsettle"), ...patch }] });
  const good = [
    ["‘함께쓰기’ 카드 뒤의 초대 카드 → 그 출력을 뗀다", [TOGETHER_CARD, TOGETHER], "chattogether", [TOGETHER_CARD]],
    ["정산 글 뒤의 초대 카드 → 그 출력을 뗀다", [bubble, SETTLE], "chatsettle", [bubble]],
    ["초대 카드 뒤의 ‘바로 열기’ 카드는 둔다", [bubble, SETTLE, OPEN], "chatsettle", [bubble, OPEN]],
    ["‘바로 열기’ 단추 셋·이름 14자까지는 둔다", [bubble, SETTLE, OPEN3], "chatsettle", [bubble, OPEN3]],
  ];
  for (const [name, outputs, referer, expected] of good) check(() => sameJson(strip(outputs, referer), expected, `E 비교 도우미 — ${name}`), `E good ${name}`);
  const bad = [
    ["어느 카드인지 모른다(표식 없음)", [bubble, SETTLE], undefined],
    ["어느 카드인지 모른다(공개 웹 표식)", [bubble, SETTLE], "webhome"],
    ["정산 카드를 ‘함께쓰기’ 카드로 떼려 한다", [bubble, SETTLE], "chattogether"],
    ["‘함께쓰기’ 카드를 정산 카드로 떼려 한다", [TOGETHER_CARD, TOGETHER], "chatsettle"],
    ["정산 카드에 ‘함께쓰기’ 표식", [bubble, settleWith({ buttons: [link("chattogether")] })], "chatsettle"],
    ["정산 카드에 ‘함께쓰기’ 카드 글", [bubble, settleWith({ description: TOGETHER_CARD_TEXT })], "chatsettle"],
    ["주소가 배열", [bubble, buttonWith({ webLinkUrl: [`${INVITE_URL}?referer=chatsettle`] })], "chatsettle"],
    ["표식 없는 주소", [bubble, buttonWith({ webLinkUrl: INVITE_URL })], "chatsettle"],
    ["다른 이름", [bubble, buttonWith({ label: "초대하기" })], "chatsettle"],
    ["덧붙은 키가 있는 단추", [bubble, buttonWith({ extra: 1 })], "chatsettle"],
    ["단추가 둘", [bubble, settleWith({ buttons: [link("chatsettle"), msg("하나")] })], "chatsettle"],
    ["카드에 제목", [bubble, settleWith({ title: "제목" })], "chatsettle"],
    ["늘어놓는 방향이 다른 카드", [bubble, settleWith({ buttonLayout: "horizontal" })], "chatsettle"],
    ["카드 글에도 그 주소", [bubble, settleWith({ description: `${SETTLE_CARD_TEXT} ${INVITE_URL}?referer=chatsettle` })], "chatsettle"],
    ["글 속에 그 주소", [{ simpleText: { text: `${INVITE_URL}?referer=chatsettle` } }, SETTLE], "chatsettle"],
    ["초대 카드 하나뿐인 답", [SETTLE], "chatsettle"],
    ["초대 카드 뒤에 글", [bubble, SETTLE, bubble], "chatsettle"],
    ["초대 카드 뒤에 바깥 주소를 여는 카드", [bubble, SETTLE, { textCard: { ...OPEN.textCard, buttons: [{ label: "바깥", action: "webLink", webLinkUrl: "https://example.com/" }] } }], "chatsettle"],
    ["초대 카드 뒤에 ‘바로 열기’ 카드 둘", [bubble, SETTLE, OPEN, OPEN], "chatsettle"],
    ["다른 카드의 단추 가운데 하나로", [{ textCard: { title: "함께쓰기", description: "글", buttons: [link("chattogether"), msg("하나")], buttonLayout: "vertical" } }], "chattogether"],
    ["한 출력에 말풍선 둘", [{ simpleText: { text: "글" }, textCard: SETTLE.textCard }], "chatsettle"],
    ["그 카드가 없다", [bubble], "chatsettle"],
    // Codex 재검토 검사 P2-2: 초대 카드 앞의 말풍선과 ‘바로 열기’ 카드도 표식마다 정해진 꼴만 받는다.
    ["앞 말풍선이 비어 있음(null)", [null, SETTLE], "chatsettle"],
    ["앞 말풍선이 빈 객체", [{}, SETTLE], "chatsettle"],
    ["앞 말풍선에 키 둘(글과 카드)", [{ simpleText: { text: "글" }, textCard: { title: "추가" } }, SETTLE], "chatsettle"],
    ["앞 글 말풍선에 글이 없음", [{ simpleText: {} }, SETTLE], "chatsettle"],
    ["앞 글 말풍선이 빈칸뿐", [{ simpleText: { text: "  " } }, SETTLE], "chatsettle"],
    ["정산 답의 앞이 카드", [TOGETHER_CARD, SETTLE], "chatsettle"],
    ["글 말풍선 셋 뒤의 초대 카드", [bubble, bubble, bubble, SETTLE], "chatsettle"],
    ["정산 글 뒤의 ‘함께쓰기’ 초대 카드", [bubble, TOGETHER], "chattogether"],
    ["‘함께쓰기’ 초대 카드 뒤에 ‘바로 열기’ 카드", [TOGETHER_CARD, TOGETHER, OPEN], "chattogether"],
    ["앞 설명서 카드의 단추가 다섯", [manualWith([...TOGETHER_CARD.textCard.buttons, msg("다섯째")]), TOGETHER], "chattogether"],
    ["앞 설명서 카드에 주소 단추", [manualWith([...TOGETHER_CARD.textCard.buttons.slice(0, 3), { label: "웹", action: "webLink", webLinkUrl: `${BASE}/my` }]), TOGETHER], "chattogether"],
    ["앞 설명서 카드에 제목이 없음", [{ textCard: { description: "글", buttons: TOGETHER_CARD.textCard.buttons, buttonLayout: "vertical" } }, TOGETHER], "chattogether"],
    ["‘바로 열기’ 단추 이름이 글이 아님", [bubble, SETTLE, openWith({ label: false })], "chatsettle"],
    ["‘바로 열기’ 단추 이름이 15자", [bubble, SETTLE, openWith({ label: "가".repeat(15) })], "chatsettle"],
    ["‘바로 열기’ 단추가 넷", [bubble, SETTLE, { textCard: { ...OPEN.textCard, buttons: [...OPEN3.textCard.buttons, OPEN.textCard.buttons[0]] } }], "chatsettle"],
    ["‘바로 열기’ 카드에 덧붙은 키", [bubble, SETTLE, { textCard: { ...OPEN.textCard, description: "글" } }], "chatsettle"],
  ];
  for (const [name, outputs, referer] of bad) check(() => ok(String(strip(outputs, referer)).startsWith("던짐: "), `E 비교 도우미 — ${name}: 떼지 않고 던진다(${JSON.stringify(strip(outputs, referer)).slice(0, 80)})`), `E bad ${name}`);
  check(() => ok(String(strip([bubble, SETTLE], "chatsettle", [{ label: "x", action: "message", messageText: `${INVITE_URL}?referer=chatsettle` }])).startsWith("던짐: "), "E 비교 도우미 — 바로가기에 그 주소가 있으면 던진다"), "E bad quick");
  // Codex 재검토 검사 P3-1: 그 주소 글자는 JSON 을 푼 뒤에 센다 — 빗금을 이스케이프한 꼴(‘chatbot\/invite’)로 다른 자리에 같은 주소를 넣어도 던진다.
  const escaped = wrap([{ simpleText: { text: "자리" } }, SETTLE]).replace('"자리"', JSON.stringify(`${INVITE_URL}?referer=chatsettle`).replaceAll("/", "\\/"));
  let escapedResult = "";
  try { escapedResult = withoutInviteLinkV229177(escaped, "chatsettle"); } catch (error) { escapedResult = `던짐: ${String(error?.message || error)}`; }
  check(() => ok(escaped.includes("chatbot\\/invite") && escapedResult.startsWith("던짐: 초대 주소 글자가 답에 2번"), `E 비교 도우미 — 빗금을 이스케이프한 같은 주소도 세어 던진다(${escapedResult.slice(0, 60)})`), "E bad escaped");
}

// ── F. 문서 ──────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const readDoc = (path) => { try { return fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8"); } catch (_) { return ""; } }; // 문서가 없는 트리에서는 빈 글 — 아래 확인이 떨어진다
  const config = readDoc("docs/OPERATIONS_CONFIG.md");
  check(() => ok(config.includes("V22.9.177 부터는 1:1 채팅의 [단톡방에 초대하기] 주소 단추 두 곳") && config.includes("끄면 그 카드만 빠지고 앞의 글·카드·바로가기는 그대로다") && config.includes("공개 웹 다섯 쪽의 같은 이름 단추는 이 변수와 상관없다."), "F 운영 변수 문서: 1:1 의 두 단추도 함께 끄고 공개 웹은 상관없다"), "F config");
  const rules = readDoc("docs/kakao-manual/03_KAKAO_CANONICAL_RULES_AND_CONFLICTS.md"), learned = readDoc("docs/kakao-manual/LEARNED_SUMMARY.md");
  check(() => ok(/- 2026-12-18 휴대폰 카카오톡에서 .*초대할 채팅방을 고르는 창이 뜨고.*V22\.9\.177 부터 공개 웹 다섯 쪽의 머리 단추와 1:1 채팅 두 곳.*referer 값은 아직 받지 않는다\./.test(rules), "F 카카오 규칙 문서: 확인한 날·쓰는 곳·표식은 아직 받지 않는다"), "F rules");
  // 카카오 일반 챗봇 문서의 세로 단추 3개 — 1:1 카드에 단추를 더하지 않고 따로 카드를 붙인 까닭(Codex 처음 검토 제품 P1 가능성).
  check(() => ok(rules.includes("카카오 일반 챗봇의 스킬 응답 문서(answer_json_format, 2026-12-18 확인)는 TextCard·BasicCard 의 세로 단추를 3개까지로 적는다") && learned.includes("카카오 일반 챗봇 스킬 응답 문서는 세로 3개까지로 적는다(2026-12-18 확인)"), "F 카카오 규칙·요약 문서: 일반 챗봇 문서의 세로 단추 3개와 1:1 카드에 단추를 더할 때의 규칙"), "F three");
  check(() => ok(/2026-12-18 휴대폰에서 이 링크로 방을 골라 챗봇이 초대되는 것을 확인했다\. V22\.9\.177 부터 공개 웹 다섯 쪽·1:1 두 곳\(그 단추 하나만 단 카드\)에 이 링크 단추를 둔다/.test(learned), "F 카카오 요약 문서: 같은 내용"), "F learned");
}

check(() => eq(quickLinks.join(" / "), "", "E 초대 주소는 어떤 답에서도 바로가기(quickReplies)로 나가지 않는다 — 카드 단추로만"), "E no quick link");

if (failures.length) {
  console.error(`FAIL: ${TITLE} [${MODE}] — ${failures.length} of ${checks} checks`);
  for (const item of failures) console.error(` - ${item}`);
  process.exit(1);
}
console.log(`PASS: ${TITLE} [${MODE}] — 공개 웹 다섯 쪽과 1:1 두 곳의 [단톡방에 초대하기], 같은 운영 변수로 끄기, 문서 (${checks} checks)`);
