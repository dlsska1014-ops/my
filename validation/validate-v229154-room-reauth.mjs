// V22.9.154 카카오톡에서 본인 확인(방에서 번호 보내기) — 픽스처(운영 DB·망 없음)로 지킨다. 장면은 날짜를 고정한다(withClock).
// 문의(2026-12-03): 오픈채팅방에서 만든 가계부를 웹에서 지우거나 소유자를 넘길 수 없었다. 그 방 계정은 카카오 로그인·비밀번호가 없고, 1:1 웹 연결
// 코드는 1:1 계정(다른 계정)으로 로그인시켰다. 사용자 결정(2026-12-03): 방에서만 쓰는 계정의 본인 확인은 ‘방에서 번호 보내기’.
// 1부 = 삭제: 방 단추로 연 웹의 삭제 칸에서 시작 → 방에서 ‘@말해가계부 본인확인 번호’ → 웹에서 마치기 → 삭제. 같은 방 구성원·같은 사람의 1:1 계정이
//       번호를 보내도, 번호 화면이 없는 다른 세션·다른 사람 세션이 마치려 해도, 용도·가계부를 바꿔 보내도, 마친 뒤 다시 써도 안 된다.
// 2부 = 소유자 양도, 3부 = 내 계정·보안(첫 비밀번호 정하기). 4부 = 틀린 번호 5번(차례로·동시에)·만료(봇·마치기·지우는 순간)·시도 제한·취소·
//       스킬 Secret 이 없는 구성·줄 정리(가계부 삭제·오래된 줄). 5부 = 명령 꼴은 말 전체가 ‘본인확인 + 6자리’ 일 때만 — 그 꼴은 1:1·방(@ 붙임·안 붙임)
//       어디서도 기록이 되지 않고(기록 해석보다 먼저), 다른 꼴(지출 문장·‘기록’ 머리)은 예전 길. 6부 = ‘웹 연결 코드’ 별칭, 승인 대기·이용 제한 문구,
//       지운(또는 연결을 끊은) 방의 옛 [웹 가계부 열기] 단추(카카오 값 길·방 표식만 온 PC 길). 7부 = 되풀이 막기·늦은 답·관제에 번호가 남지 않는다,
//       화면 하나가 전역 식별 링크 표를 한 번만 읽는다.
// Codex 처음 검토(V22.9.154) 뒤: 동시 장면은 되풀이 막기 표시를 지우지 않고 보낸다(sayRaw). DB 호출 수는 답 뒤 일(waitUntil)까지 센 뒤 계수기를 푼다.
// 기록 여부는 요청 전후로 새로 생긴 줄만 본다. 틀린 번호는 받은 번호에서 1 이상 떨어진 값이다(otherCode).
// Codex 재검토(마지막 차례) 뒤: 시작은 삭제와 같은 가계부 잠금 안에서 권한을 다시 읽고 쓴다(4부 시작↔삭제), 로그인 전 PC 의 방 표식은 가계부가 있든
// 없든 같은 답이고 ‘지워졌어요’ 는 그 방이 만든 가계부일 때만(6부), 봇의 다시 시도는 같은 발급 건에서만(4부 새 번호 경쟁), 명령은 봇 호칭만 맨 앞에서
// 한 번 뗀다(0부·5부), 취소는 지운 것을 확인했을 때만 끝났다고 한다(4부 취소), 저장(POST)도 식별 링크 표를 한 번만 읽는다(7부), 줄 정리의 LIKE 는
// _ 를 글자 그대로 찾는다(4부 줄 정리 — 픽스처가 SQL LIKE 뜻으로 읽는다). 동시 오답은 요청마다 DB 호출을 따로 센다(AsyncLocalStorage).
// 실행: node validation/validate-v229154-room-reauth.mjs (분류 표 없는 운영 모드는 AB_QA_CATEGORIES_ABSENT=1)
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TREE = fileURLToPath(new URL("..", import.meta.url));
const imp = (p) => import(pathToFileURL(join(TREE, p)).href);
const runtime = await imp("src/index.js");
const { app, BASE, fixture, intercept, withClock, formFields } = await imp("validation/lib-audit-v22934.mjs");
const usersHouseholds = await imp("src/modules/domain/users-households.js");
const roomReauth = await imp("src/modules/auth/room-reauth.js");
const amountParser = await imp("src/modules/nlu/amount-parser.js");
const groupLinks = await imp("src/modules/kakao/group-links-first-record.js");
const requestGuards = await imp("src/modules/kakao/request-guards.js");

const results = [];
const ok = (cond, label) => { results.push({ name: label, ok: Boolean(cond) }); };
const SECRET = "v229154-room-reauth-secret";
const DAY = "2026-12-03";
const MONTH = "2026-12";
const key = (label) => createHash("sha256").update(`v229154-room-reauth-${label}`).digest("hex") + "ab";
const short = (text, n = 160) => String(text || "").replace(/\n/g, " ⏎ ").slice(0, n);
const INAPP = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.0";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const GENERIC = "번호가 맞지 않거나 시간이 지났어요. 웹 화면에서 새 번호를 받아 주세요.";
// 성공 답은 무엇을 위한 확인인지 적는다(직접 요청하지 않은 확인을 알아챌 수 있게).
const OK_OF = (label) => `✅ 본인 확인을 마쳤어요(${label}). 웹 화면에서 [보냈어요 — 확인]을 눌러 주세요.`;
const OK_DELETE = OK_OF("가계부 영구 삭제");
const OK_TRANSFER = OK_OF("소유자 양도");
const OK_CREDENTIAL = OK_OF("로그인 이름·비밀번호 정하기");
// Codex 처음 검토(P2): 확인하는 것은 보낸 사람의 카카오톡 계정이다(같은 계정으로 기록하는 방이면 어느 방이든). 오픈채팅방 계정은 1:1 계정과 다르다.
const OPEN_CHAT_NOTE = "오픈채팅방 계정은 1:1 채팅 계정과 달라서, 오픈채팅방에서만 기록했다면 그 오픈채팅방에서 보내야 해요.";
const NO_PENDING = `이 카카오톡 계정에는 기다리는 본인 확인이 없어요. 웹에서 번호를 받은 계정으로 기록하는 채팅방에서 보내 주세요. ${OPEN_CHAT_NOTE}`;
// 단톡방 답에는 방 답의 규칙(V22.9.134)대로 ‘@말해가계부 를 붙여’ 한 줄이 붙는다 — 그 줄만 더 받는다.
const ROOM_MENTION_HINT = "단톡방에서는 말 앞에 @말해가계부 를 붙여 보내 주세요.";
const isText = (text = "", expected = "") => text === expected || text === `${expected}\n\n${ROOM_MENTION_HINT}`;
const isNoPending = (text = "") => isText(text, NO_PENDING);
const FORMAT_TEXT = "웹 화면에 보이는 6자리 번호를 함께 보내 주세요. 예) 본인확인 123456";
const LIMITED_TEXT = "본인 확인 시도가 많아 잠시 막혔어요. 15분쯤 뒤 웹 화면에서 새 번호를 받아 다시 보내 주세요.";
const UNAVAILABLE_TEXT = "지금은 본인 확인을 하지 못했어요. 잠시 뒤 다시 보내 주세요.";
// Codex 처음 검토(P1): 되풀이 막기·늦은 답의 공통 문장은 보낸 말을 예시로 싣는다 — 본인 확인 명령에는 번호 없는 이 답.
const BUSY_TEXT = "같은 본인 확인 번호를 지금 확인하고 있어요. 잠시 뒤 웹 화면에서 [보냈어요 — 확인]을 눌러 주세요.";
const DEFERRED_TEXT = "본인 확인 번호를 확인하고 있어요. 잠시 뒤 웹 화면에서 [보냈어요 — 확인]을 눌러 주세요.";
const REAUTH_REPLIES = [GENERIC, NO_PENDING, FORMAT_TEXT, LIMITED_TEXT, UNAVAILABLE_TEXT, BUSY_TEXT, DEFERRED_TEXT, OK_DELETE, OK_TRANSFER, OK_CREDENTIAL];
const isReauthReply = (text = "") => REAUTH_REPLIES.some((reply) => String(text).includes(reply)) || String(text).includes("예) @말해가계부 본인확인");
const realNow = Date.now;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// 관제 지문(runtime/ops-telemetry.js nluOpsFingerprint 와 같은 셈 — 열쇠 없는 FNV-1a 32).
const fnvOf = (text = "") => {
  const input = amountParser.normalizeText(String(text || ""));
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) { h ^= input.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `nlu_${(h >>> 0).toString(16).padStart(8, "0")}`;
};

function resetIsolateState() {
  for (const name of ["__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_AUTH_WIDE_BLOCKED"]) globalThis[name]?.clear?.();
}
const skillRequest = (utterance, { user, room = "" }) => {
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  return new Request(`${BASE}/skill`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
    body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }),
  });
};
const replyText = (raw) => {
  let data = {};
  try { data = JSON.parse(raw); } catch (_) { data = {}; }
  const outputs = data?.template?.outputs || [];
  return outputs.map((o) => o.simpleText?.text || [o.textCard?.title, o.textCard?.description].filter(Boolean).join("\n") || "").filter(Boolean).join("\n");
};
// 카카오 스킬 요청 한 번(공식 그룹 챗봇 모양). 되풀이 막기 표시를 지우고 보낸다. 답 뒤 일(waitUntil)까지 마친 뒤 DB 호출 계수기를 푼다
// (답 뒤 일도 같은 요청의 몫이다). 걸린 시간은 답이 온 때까지.
async function say(fx, utterance, who) {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"]) globalThis[name]?.clear?.();
  const jobs = [];
  let dbCalls = 0;
  const restore = intercept(async ({ url }) => { if (url.pathname.startsWith("/rest/v1/")) dbCalls += 1; return null; });
  let raw = "", status = 0, elapsed = 0;
  try {
    const startedAt = realNow();
    const response = await app.fetch(skillRequest(utterance, who), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    elapsed = realNow() - startedAt;
    status = response.status;
    raw = await response.text();
    for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  } finally { restore(); }
  return { status, raw, text: replyText(raw), dbCalls, elapsed };
}
// 동시 장면용: 되풀이 막기 표시를 지우지 않는다. 답 뒤 일까지 마친다.
// Codex 재검토(검사): 동시 장면에도 요청마다 DB 호출 계수기를 둔다. 요청마다 가로채기를 걸고 풀면 겹친 요청끼리 fetch 덮어쓰기가 서로 풀리므로, 장면이
// 가로채기 하나(countCallsInScope)를 걸고 요청은 제 상자(AsyncLocalStorage)에 센다 — 답 뒤 일(waitUntil)도 그 요청의 비동기 흐름이라 같은 상자다.
// 답이 온 때까지의 호출 수(atReply)·걸린 시간(elapsed)과 답 뒤 일까지의 호출 수(total)를 따로 둔다. 가로채기를 걸지 않은 장면에서는 0 이다.
const callScope = new AsyncLocalStorage();
const countCallsInScope = () => intercept(async ({ url }) => { const box = callScope.getStore(); if (box && url.pathname.startsWith("/rest/v1/")) box.total += 1; return null; });
async function sayRaw(fx, utterance, who) {
  const box = { total: 0, atReply: 0, elapsed: 0 };
  return callScope.run(box, async () => {
    const jobs = [];
    const startedAt = realNow();
    const response = await app.fetch(skillRequest(utterance, who), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    box.elapsed = realNow() - startedAt;
    box.atReply = box.total;
    const raw = await response.text();
    for (let round = 0; round < 6 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
    return { status: response.status, raw, text: replyText(raw), calls: box };
  });
}
// 웹 요청 한 번. POST 는 같은 출처 머리글. DB 호출 수를 답 뒤 일까지 센다.
async function http(fx, method, path, { cookie = "", form = null, ua = PC } = {}) {
  if (method !== "GET") globalThis.__AB_TRAFFIC_BUCKETS?.clear?.();
  const headers = { "user-agent": ua, accept: "text/html", ...(cookie ? { cookie } : {}), ...(method !== "GET" ? { origin: BASE, "sec-fetch-site": "same-origin" } : {}) };
  let body;
  if (form) { headers["content-type"] = "application/x-www-form-urlencoded"; body = new URLSearchParams(form).toString(); }
  const jobs = [];
  let dbCalls = 0;
  const restore = intercept(async ({ url }) => { if (url.pathname.startsWith("/rest/v1/")) dbCalls += 1; return null; });
  let response, html = "";
  try {
    response = await app.fetch(new Request(new URL(path, BASE).href, { method, headers, ...(body !== undefined ? { body } : {}) }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
    html = await response.text();
    await Promise.allSettled(jobs);
  } finally { restore(); }
  const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  return { status: response.status, location: response.headers.get("location") || "", cookies, html, dbCalls };
}
const jarStr = (jar) => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
const applySet = (jar, setCookies) => {
  for (const line of setCookies) {
    const first = line.split(";")[0];
    const name = first.slice(0, first.indexOf("="));
    if (/Max-Age=0/i.test(line)) jar.delete(name); else jar.set(name, first.slice(first.indexOf("=") + 1));
  }
  return jar;
};
const fieldsOf = (html, action) => Object.fromEntries(formFields(html, action).fields);
const cookieLine = (cookies, name) => cookies.find((line) => line.startsWith(`${name}=`) && !/Max-Age=0/i.test(line)) || "";
const clears = (cookies, name) => cookies.some((line) => line.startsWith(`${name}=;`) && /Max-Age=0/i.test(line));
const sessionUserOf = (jar) => decodeURIComponent(jar.get("ab_user") || "").split("|")[0];
const userOf = (fx, k) => fx.db.users.find((u) => u.kakao_user_key === k);
const rowKey = (uid) => `room_reauth_v229154:${uid}`;
const rowOf = (fx, uid) => { const row = fx.db.accountbook_settings.find((r) => r.key === rowKey(uid)); return row ? JSON.parse(row.value) : null; };
// 줄의 원문(값 글자열)을 읽고 바꾼다 — 경쟁 장면에서 ‘그사이 다른 요청이 쓴 줄’ 을 끼워 넣을 때.
const rowRaw = (fx, uid) => fx.db.accountbook_settings.find((r) => r.key === rowKey(uid))?.value ?? null;
const setRowRaw = (fx, uid, raw) => { const row = fx.db.accountbook_settings.find((r) => r.key === rowKey(uid)); if (row) row.value = raw; else fx.db.accountbook_settings.push({ key: rowKey(uid), value: raw, updated_at: new Date(realNow()).toISOString() }); };
// 이 사람의 본인 확인 줄을 겨눈 요청인지(열쇠 = room_reauth_v229154:<사람>).
const hitsRow = (url, uid) => url.pathname.endsWith("/accountbook_settings") && url.searchParams.get("key") === `eq.${rowKey(uid)}`;
const panelOf = (html) => (html.match(/<(form|div)[^>]*class="dangerZone"[\s\S]*?<\/\1>/) || [""])[0];
const transferForms = (html) => html.split('action="/my/household/transfer-owner"').length - 1;
const codeOnPage = (html) => (html.match(/@말해가계부 본인확인 (\d{6})/) || [])[1] || "";
// 받은 번호에서 step(1 이상) 떨어진 번호 — 받은 번호와 늘 다르다.
const otherCode = (code, step = 1) => String((Number(code) + step) % 1000000).padStart(6, "0");
const txCount = (fx) => fx.db.transactions.length;
// 요청 전의 기록 줄(객체)을 잡아 두고, 그 뒤 새로 생긴 줄에서만 번호가 금액이나 원문으로 저장됐는지 본다(앞서 있던 줄의 금액이 번호와 우연히 같아도 섞이지 않게).
const txSnapshot = (fx) => new Set(fx.db.transactions);
const savedSince = (fx, snapshot, code) => fx.db.transactions.some((row) => !snapshot.has(row) && (String(row.amount) === String(Number(code)) || String(row.raw_text || "").includes(code)));
const cancelFieldsOf = (html) => {
  const at = html.indexOf('name="cancel" value="1"');
  if (at < 0) return null;
  return fieldsOf(html.slice(html.lastIndexOf("<form", at)), "/my/room-reauth/finish");
};
const titleOf = (html) => (html.match(/<h1[^>]*>([^<]*)<\/h1>/) || [])[1] || "";

async function scene(name, task) {
  try {
    await withClock(DAY, () => fixture(async (fx) => {
      resetIsolateState();
      fx.env.KAKAO_SKILL_SECRET = SECRET;
      try { await task(fx); } finally { resetIsolateState(); Date.now = realNow; }
    }));
  } catch (error) {
    ok(false, `${name}: 장면이 예외로 끝났다 (${String(error?.stack || error).split(/\r?\n/).slice(0, 3).join(" | ")})`);
  }
}
// 오픈채팅방 가계부: 첫 호출자(소유자)·둘째(구성원). 같은 사람의 1:1 계정은 다른 키(오픈채팅 계정과 다른 계정)로 따로 있다.
async function makeRoom(fx, label) {
  const owner = key(`${label}-owner`), member = key(`${label}-member`), room = key(`${label}-room`), dm = key(`${label}-owner-dm`);
  await say(fx, "점심 9000원", { user: owner, room });
  await say(fx, "커피 4000원", { user: member, room });
  await say(fx, "커피 3000원", { user: dm });
  const ownerId = String(userOf(fx, owner)?.id || ""), memberId = String(userOf(fx, member)?.id || ""), dmId = String(userOf(fx, dm)?.id || "");
  const hid = String(fx.db.household_members.find((m) => String(m.user_id) === ownerId && m.role === "owner")?.household_id || "");
  return { owner, member, room, dm, ownerId, memberId, dmId, hid, name: fx.db.households.find((h) => h.id === hid)?.name || "",
    managePath: `/my/households?month=${MONTH}&household_id=${encodeURIComponent(hid)}&manage=${encodeURIComponent(hid)}`,
    membersPath: `/my/members?household_id=${encodeURIComponent(hid)}&month=${MONTH}` };
}
// 방 단추(카카오가 botUserKey·botGroupKey 를 붙인 주소)를 카카오톡 안 브라우저로 열고 넘김을 따라간다.
async function openFromRoom(fx, room, user, ua = INAPP) {
  const jar = new Map();
  let r = await http(fx, "GET", `/my?botUserKey=${user}&botGroupKey=${room}`, { ua });
  applySet(jar, r.cookies);
  for (let hop = 0; hop < 5 && r.status >= 300 && r.status < 400 && r.location.startsWith("/"); hop += 1) {
    r = await http(fx, "GET", r.location, { cookie: jarStr(jar), ua });
    applySet(jar, r.cookies);
  }
  return jar;
}
// 칸의 시작 폼으로 번호를 받는다. 번호 화면까지 따라가 번호와 마치기 폼 값을 돌려준다.
async function startFrom(fx, jar, html, ua = INAPP) {
  const fields = fieldsOf(html, "/my/room-reauth/start");
  const start = await http(fx, "POST", "/my/room-reauth/start", { cookie: jarStr(jar), form: fields, ua });
  applySet(jar, start.cookies);
  const pageView = start.location === "/my/room-reauth" ? await http(fx, "GET", "/my/room-reauth", { cookie: jarStr(jar), ua }) : { html: "", status: 0 };
  return { fields, start, pageView, code: codeOnPage(pageView.html), finish: fieldsOf(pageView.html, "/my/room-reauth/finish") };
}
// 방을 만들고 소유자가 방 단추로 연 웹의 삭제 칸에서 번호를 받는다.
async function beginDelete(fx, label) {
  const r = await makeRoom(fx, label);
  const jar = await openFromRoom(fx, r.room, r.owner);
  const manage = await http(fx, "GET", r.managePath, { cookie: jarStr(jar), ua: INAPP });
  const s = await startFrom(fx, jar, manage.html);
  return { r, jar, manage, s };
}
// 따라가며 연다(넘김 몇 번까지). 마지막 화면과 거친 주소를 돌려준다.
async function follow(fx, path, jar, ua) {
  let last = await http(fx, "GET", path, { cookie: jarStr(jar), ua });
  applySet(jar, last.cookies);
  const first = last;
  const hops = [last.location || String(last.status)];
  for (let i = 0; i < 4 && last.status >= 300 && last.status < 400 && last.location.startsWith("/"); i += 1) {
    last = await http(fx, "GET", last.location, { cookie: jarStr(jar), ua });
    applySet(jar, last.cookies);
    hops.push(last.location || String(last.status));
  }
  return { first, last, hops: hops.join(" → ").replace(/room_gone=[^&\s]+/g, "room_gone=…").slice(0, 160) };
}

// ─── 0부. 말 꼴(순수 함수) ─────────────────────────────────────────────────────────────
// Codex 처음 검토(P1 — ‘본인확인 수수료 120000 카드’ 의 6자리를 번호로 가로챘다): 앞의 @말해가계부 부름과 빈칸만 빼고 말 전체가 정확히
// ‘본인확인’ + 6자리일 때만 명령이다(‘본인 확인’ 띄어쓰기·번호 앞 빈칸·전각 숫자는 된다). ‘본인확인’ 만 보낸 말은 번호를 알려 달라는 답(code = "").
{
  const parse = roomReauth.parseRoomReauthUtteranceV229154;
  const cases = [
    ["본인확인 123456", "123456"], ["본인 확인 123456", "123456"], ["본인확인123456", "123456"], ["  본인확인 123456  ", "123456"],
    ["본인확인 １２３４５６", "123456"], ["@말해가계부 본인확인 123456", "123456"], ["@말해가계부본인확인 123456", "123456"], ["말해가계부 본인 확인 123456", "123456"],
    ["본인확인", ""], ["@말해가계부 본인확인", ""], ["본인 확인", ""],
  ];
  for (const [text, code] of cases) ok(parse(text)?.code === code, `0부 ‘${text}’ → 번호 ‘${code}’ (${JSON.stringify(parse(text))})`);
  for (const text of [
    "본인확인 수수료 120000 카드", "본인확인 123456 카드", "기록 본인확인 123456", "기록하기 본인확인 123456", "/본인확인 123456", "본인확인번호 123456",
    "본인 확인: 123 456", "본인확인 123-456", "본인확인 12345", "본인확인 1234567", "본인확인 번호 123456 보냅니다", "본인확인 123456 123457",
    "본인확인서 발급 5000원", "본인확인비 3000원", "본인 확인했어", "본인확인 수수료 123,456원", "커피 123456원", "확인 123456", "123456 본인확인",
  ]) {
    ok(parse(text) === null, `0부 ‘${text}’ 은 본인 확인 명령이 아니다(예전 길)`);
  }
  ok(roomReauth.roomReauthMonitorTextV229154() === "본인확인", "0부 관제·중복 사건에 넘기는 이름은 고정된 ‘본인확인’(번호 없음)");
  // Codex 재검토(P2 — 처음 검토 #12 덜 고침): 공용 부름 떼기는 봇 이름 뒤 아무 ‘@이름 ’ 도 하나 더 뗐다 — ‘@가맹점 본인확인 654321’ 이 명령이 됐다. 이 명령은
  // 봇 호칭(@ 있음·없음, 옛 이름·‘봇’ 붙임)만 맨 앞에서 한 번 뗀다.
  for (const [text, code] of [["@말해가계부봇 본인확인 123456", "123456"], ["말해가계부봇본인확인 123456", "123456"], ["@말해가계부   본인확인 123456", "123456"]]) {
    ok(parse(text)?.code === code, `0부 봇 호칭 ‘${text}’ → 번호 ‘${code}’ (${JSON.stringify(parse(text))})`);
  }
  // 옛 이름은 검사 파일에 글로 쓰지 않는다(validate-brand-rename-v22920). 대신 이 명령의 봇 호칭 규칙이 공용 함수의 첫 규칙과 글자 하나까지 같은지 원문으로 보고,
  // 그 규칙에 든 이름마다(옛 이름 포함) ‘@이름 본인확인 번호’ 를 읽는지 본다.
  const botCallRule = (path) => (/\.replace\((\/\^@\?\(\?:[^\n]*?\/i), ""\)/.exec(readFileSync(join(TREE, path), "utf8")) || [])[1] || "";
  const reauthBotRule = botCallRule("src/modules/auth/room-reauth.js");
  ok(reauthBotRule && reauthBotRule === botCallRule("src/modules/kakao/request-guards.js"), `0부 봇 호칭 규칙은 공용 멘션 함수의 첫 규칙과 같다 (${reauthBotRule.length}자)`);
  const botNames = (/^\/\^@\?\(\?:([^)]+)\)/.exec(reauthBotRule) || [])[1]?.split("|") || [];
  ok(botNames.length >= 2 && botNames.every((name) => parse(`@${name} 본인확인 123456`)?.code === "123456" && parse(`${name}봇 본인확인 123456`)?.code === "123456"), `0부 규칙의 이름마다(옛 이름 포함) ‘@이름 본인확인 번호’·‘이름봇 본인확인 번호’ 를 읽는다 (${botNames.length}개)`);
  for (const text of ["@가맹점 본인확인 654321", "@말해가계부 @가맹점 본인확인 654321", "@가맹점 @말해가계부 본인확인 654321", "말해가계부 @가맹점 본인확인 654321",
    "@말해가계부 @말해가계부 본인확인 654321", "@가맹점본인확인 654321", "@다른봇 본인확인", "@ 본인확인 654321", "@@말해가계부 본인확인 654321"]) {
    ok(parse(text) === null, `0부 ‘${text}’ 은 본인 확인 명령이 아니다(봇 호칭이 아닌 @이름·두 번 부름)`);
  }
  // 공용 함수(다른 호출자)의 동작은 그대로다 — 봇 이름 뒤 @이름 하나를 더 뗀다.
  ok(requestGuards.stripKakaoBotMention("@가맹점 커피 3000") === "커피 3000" && requestGuards.stripKakaoBotMention("@말해가계부 @가맹점 커피 3000") === "커피 3000" && requestGuards.stripKakaoBotMention("@말해가계부봇 점심 9000") === "점심 9000", "0부 공용 부름 떼기(stripKakaoBotMention)의 동작은 그대로다");
}

// ─── 1부. 삭제: 오픈채팅방 소유자의 처음부터 끝까지 ─────────────────────────────────────
await scene("1부 삭제", async (fx) => {
  const r = await makeRoom(fx, "delete");
  ok(r.ownerId && r.memberId && r.dmId && r.hid && r.ownerId !== r.dmId, `1부 방 가계부(소유자·구성원)와 같은 사람의 1:1 계정(다른 계정)이 준비됐다 (${r.hid})`);
  const jar = await openFromRoom(fx, r.room, r.owner);
  ok(sessionUserOf(jar) === r.ownerId, `1부 방 단추로 연 웹은 방 계정(소유자)으로 로그인돼 있다 (${sessionUserOf(jar)})`);
  const manage = await http(fx, "GET", r.managePath, { cookie: jarStr(jar), ua: INAPP });
  const panel = panelOf(manage.html);
  ok(panel.includes('action="/my/room-reauth/start"') && panel.includes('name="purpose" value="household-delete"') && panel.includes(">카카오톡에서 본인 확인</button>"), `1부 삭제 칸에 ‘카카오톡에서 본인 확인’ 시작 단추가 있다 (${short(panel, 300)})`);
  // Codex 처음 검토(P2): 안내는 계정 기준(같은 계정으로 기록하는 방이면 어느 방이든) + 오픈채팅방 계정은 1:1 계정과 다르다는 한 줄.
  ok(panel.includes(`이 계정으로 기록하는 카카오톡 채팅방에서 ‘@말해가계부 본인확인 번호’ 를 보내고 돌아와 확인을 누르면 삭제 입력란이 열려요. ${OPEN_CHAT_NOTE} 가계부 비밀번호는 없어요.`) && !panel.includes("이 가계부에 기록하는") && !panel.includes("웹 연결 코드") && !panel.includes('action="/my/household/delete"'), "1부 방 계정 소유자에게 1:1 웹 연결 코드를 권하지 않고(계정 기준 안내), 확인 전에는 삭제 폼이 없다");
  const noProof = await http(fx, "POST", "/my/household/delete", { cookie: jarStr(jar), ua: INAPP, form: { household_id: r.hid, month: MONTH, confirm_name: r.name, understand_members: "1" } });
  ok(noProof.location.includes("err=account_reauth_required") && fx.db.households.some((h) => h.id === r.hid), `1부 확인 전 삭제는 거절 (${noProof.location})`);
  // 같은 출처 확인: 다른 사이트에서 보낸 시작 POST 는 라우터가 막는다(줄도 브라우저 표 쿠키도 생기지 않는다).
  const crossSite = await app.fetch(new Request(`${BASE}/my/room-reauth/start`, { method: "POST", headers: { "user-agent": INAPP, accept: "text/html", cookie: jarStr(jar), origin: "https://cross-site.example", "sec-fetch-site": "cross-site", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fieldsOf(manage.html, "/my/room-reauth/start")).toString() }), fx.env, { waitUntil() {}, passThroughOnException() {} });
  await crossSite.text();
  const crossCookies = typeof crossSite.headers.getSetCookie === "function" ? crossSite.headers.getSetCookie() : [];
  ok(crossSite.status === 403 && !rowOf(fx, r.ownerId) && !cookieLine(crossCookies, "ab_room_reauth"), `1부 다른 사이트에서 보낸 시작은 막힌다(줄·쿠키 없음) (${crossSite.status})`);

  const s = await startFrom(fx, jar, manage.html);
  const ticketLine = cookieLine(s.start.cookies, "ab_room_reauth");
  ok(s.start.status === 303 && s.start.location === "/my/room-reauth", `1부 시작 → 번호 화면으로 (${s.start.status} ${s.start.location})`);
  ok(/; Path=\/my\/room-reauth;/.test(ticketLine) && /HttpOnly/.test(ticketLine) && /Secure/.test(ticketLine) && /SameSite=Lax/.test(ticketLine) && /Max-Age=600/.test(ticketLine), `1부 브라우저 표 쿠키는 HttpOnly·Secure·SameSite=Lax·10분 (${ticketLine.replace(/=[^;]+/, "=…")})`);
  ok(/^\d{6}$/.test(s.code) && s.pageView.html.includes("번호를 다른 사람에게 알려 주지 마세요. 직접 요청하지 않았다면 보내지 마세요.") && s.pageView.html.includes("보냈어요 — 확인"), `1부 번호 화면: 6자리 번호·주의 문장·[보냈어요 — 확인] (${s.code})`);
  // 단톡방의 봇은 @ 로 고른 부름이 붙은 말만 받는다(붙여 넣은 글자 ‘@말해가계부’ 는 부름이 아닐 수 있다 — V22.9.134 M-3). 복사 단추는 부름을 뺀 글만 담는다.
  ok(s.pageView.html.includes(`data-copy="본인확인 ${s.code}"`) && s.pageView.html.includes("단톡방에서는 평소 기록할 때처럼 @말해가계부 를 불러 이어서 보내야 봇이 받아요."), "1부 복사 단추는 봇 부르기를 뺀 ‘본인확인 번호’ 만 담고, 단톡방에서는 봇을 불러 보내라고 적는다");
  ok(s.pageView.html.includes("이 계정으로 기록하는 카카오톡 채팅방에서 아래 글을 보내 주세요.") && s.pageView.html.includes(`같은 카카오톡 계정으로 기록하는 채팅방이면 어느 방에서 보내도 돼요. ${OPEN_CHAT_NOTE}`) && !s.pageView.html.includes("이 가계부에 기록하는"), "1부 번호 화면의 보낼 곳 안내는 계정 기준(Codex P2)");
  // Codex 처음 검토(P2): ‘취소하고 돌아가기’ 는 링크가 아니라 POST(cancel=1) — 줄과 브라우저 표를 버린다(아래 4부 취소).
  ok(!/<a [^>]*>취소하고 돌아가기<\/a>/.test(s.pageView.html) && JSON.stringify(cancelFieldsOf(s.pageView.html)) === JSON.stringify({ cancel: "1", purpose: "household-delete", household_id: r.hid }), `1부 번호 화면의 취소는 POST 폼 (${JSON.stringify(cancelFieldsOf(s.pageView.html))})`);
  const row = rowOf(fx, r.ownerId);
  ok(row && row.purpose === "household-delete" && row.household_id === r.hid && row.user_id === r.ownerId && row.wrong === 0 && row.confirmed_at === 0 && row.expires_at - realNow() > 9 * 60 * 1000 && row.expires_at - realNow() <= 10 * 60 * 1000, `1부 설정 줄: 용도·가계부·사람·틀린 횟수 0·확인 전·만료 10분 (${short(JSON.stringify(row), 200)})`);
  ok(row && !Object.values(row).some((v) => String(v) === s.code) && /^[A-Za-z0-9_-]{43}$/.test(row.code_mac) && /^[0-9a-f]{64}$/.test(row.browser_hash) && !ticketLine.includes(row.browser_hash), "1부 줄에는 번호 원문이 없고 번호는 HMAC, 브라우저 표는 해시만");
  ok(manage.dbCalls < 50 && s.start.dbCalls < 50 && s.pageView.dbCalls < 50, `1부 삭제 칸·시작·번호 화면의 DB 호출은 50 안(답 뒤 일 포함) (${manage.dbCalls}·${s.start.dbCalls}·${s.pageView.dbCalls})`);

  const before = txSnapshot(fx);
  const beforeCount = txCount(fx);
  const byMember = await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.member, room: r.room });
  ok(isNoPending(byMember.text) && rowOf(fx, r.ownerId).confirmed_at === 0, `1부 같은 방의 다른 구성원이 번호를 보내도 확인되지 않는다 (${short(byMember.text)})`);
  const byDm = await say(fx, `본인확인 ${s.code}`, { user: r.dm });
  ok(byDm.text === NO_PENDING && rowOf(fx, r.ownerId).confirmed_at === 0, `1부 같은 사람의 1:1 계정(다른 계정)이 보내도 확인되지 않는다 (${short(byDm.text)})`);
  const pending = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: s.finish });
  ok(pending.location === "/my/room-reauth?wait=1" && !cookieLine(pending.cookies, "ab_household_delete_reauth"), `1부 확인 전 [보냈어요 — 확인] 은 기다리는 화면으로 (${pending.location})`);
  const waitView = await http(fx, "GET", pending.location, { cookie: jarStr(jar), ua: INAPP });
  ok(waitView.html.includes("아직 카카오톡에서 이 번호를 받지 못했어요") && codeOnPage(waitView.html) === s.code, "1부 기다리는 화면은 같은 번호와 안내를 보인다");
  const byOwner = await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room });
  ok(byOwner.text === OK_DELETE && rowOf(fx, r.ownerId).confirmed_at > 0, `1부 소유자가 방에서 보내면 확인된다 (${short(byOwner.text)})`);
  ok(byOwner.dbCalls < 50 && byOwner.elapsed < 4000, `1부 봇 답의 DB 호출 50 안(답 뒤 일 포함)·4초 안 (${byOwner.dbCalls}·${byOwner.elapsed}ms)`);
  ok(txCount(fx) === beforeCount && !savedSince(fx, before, s.code), `1부 ‘본인확인 번호’ 는 어느 쪽에서도 기록으로 저장되지 않았다 (${beforeCount} → ${txCount(fx)})`);

  // 막혀야 하는 마치기: 번호 화면이 없는 다른 세션(같은 계정), 다른 사람 세션 + 이 브라우저 표, 용도·가계부 바꿔치기.
  const otherBrowser = await http(fx, "POST", "/my/room-reauth/finish", { cookie: await fx.cookieFor(r.ownerId), ua: PC, form: s.finish });
  ok(otherBrowser.location.includes("err=room_reauth_other_browser") && !cookieLine(otherBrowser.cookies, "ab_household_delete_reauth") && rowOf(fx, r.ownerId), `1부 브라우저 표가 없는 다른 세션은 마칠 수 없다 (${otherBrowser.location})`);
  const otherView = await http(fx, "GET", "/my/room-reauth", { cookie: await fx.cookieFor(r.ownerId), ua: PC });
  ok(!codeOnPage(otherView.html) && otherView.html.includes("번호가 없거나 시간이 지났어요"), "1부 다른 세션의 번호 화면에는 번호가 보이지 않는다");
  // 표가 없는 다른 세션의 취소는 이 브라우저가 시작한 줄을 지우지 않는다(쿠키만 버린다).
  const otherCancel = await http(fx, "POST", "/my/room-reauth/finish", { cookie: await fx.cookieFor(r.ownerId), ua: PC, form: { cancel: "1", purpose: "household-delete", household_id: r.hid } });
  ok(otherCancel.location === "/my/households?msg=room_reauth_cancelled" && rowOf(fx, r.ownerId)?.confirmed_at > 0, `1부 표가 없는 다른 세션의 취소는 줄을 건드리지 않는다 (${otherCancel.location})`);
  const strangerJar = new Map([["ab_room_reauth", jar.get("ab_room_reauth")]]);
  const stranger = await http(fx, "POST", "/my/room-reauth/finish", { cookie: `${await fx.cookieFor(r.memberId)}; ${jarStr(strangerJar)}`, ua: INAPP, form: s.finish });
  ok(stranger.location.includes("err=room_reauth_expired") && !cookieLine(stranger.cookies, "ab_household_delete_reauth") && rowOf(fx, r.ownerId), `1부 다른 사람 세션은 이 브라우저 표를 들고 와도 마칠 수 없다 (${stranger.location})`);
  const swapPurpose = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: { ...s.finish, purpose: "owner-transfer" } });
  const swapHousehold = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: { ...s.finish, household_id: "house-home" } });
  ok([swapPurpose, swapHousehold].every((x) => x.location.includes("err=room_reauth_mismatch") && !cookieLine(x.cookies, "ab_household_delete_reauth") && !cookieLine(x.cookies, "ab_credential_reauth")) && rowOf(fx, r.ownerId), `1부 용도·가계부를 바꿔 보내면 표를 주지 않는다 (${swapPurpose.location} · ${swapHousehold.location})`);
  const crossFinish = await app.fetch(new Request(`${BASE}/my/room-reauth/finish`, { method: "POST", headers: { "user-agent": INAPP, accept: "text/html", cookie: jarStr(jar), origin: "https://cross-site.example", "sec-fetch-site": "cross-site", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(s.finish).toString() }), fx.env, { waitUntil() {}, passThroughOnException() {} });
  await crossFinish.text();
  const crossFinishCookies = typeof crossFinish.headers.getSetCookie === "function" ? crossFinish.headers.getSetCookie() : [];
  ok(crossFinish.status === 403 && !cookieLine(crossFinishCookies, "ab_household_delete_reauth") && rowOf(fx, r.ownerId), `1부 다른 사이트에서 보낸 마치기도 막힌다(표 없음, 줄 그대로) (${crossFinish.status})`);

  const keep = new Map(jar);
  const done = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: s.finish });
  const reauthLine = cookieLine(done.cookies, "ab_household_delete_reauth");
  ok(done.location.startsWith(`${r.managePath}&msg=room_reauth_verified#manage`) && reauthLine && /Max-Age=300/.test(reauthLine) && clears(done.cookies, "ab_room_reauth") && !rowOf(fx, r.ownerId), `1부 마치기: 삭제 칸으로 돌아가고 5분 표를 받으며 줄과 브라우저 표는 지운다 (${done.location})`);
  ok(done.dbCalls < 50, `1부 마치기의 DB 호출은 50 안 (${done.dbCalls})`);
  applySet(jar, done.cookies);
  const replay = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(keep), ua: INAPP, form: s.finish });
  ok(replay.location.includes("err=room_reauth_expired") && !cookieLine(replay.cookies, "ab_household_delete_reauth"), `1부 마친 뒤 같은 표로 다시 마칠 수 없다 (${replay.location})`);
  const replayBot = await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room });
  ok(isNoPending(replayBot.text), `1부 쓴 번호를 다시 보내면(줄이 지워짐) 보낼 곳 답 (${short(replayBot.text)})`);
  const after = await http(fx, "GET", done.location.replace(/#.*$/, ""), { cookie: jarStr(jar), ua: INAPP });
  const verifiedPanel = panelOf(after.html);
  ok(verifiedPanel.includes('action="/my/household/delete"') && verifiedPanel.includes('<div class="reauthOk">카카오톡 본인 확인 완료 · 5분 동안 유효</div>') && after.html.includes("카카오톡에서 본인 확인을 마쳤어요. 5분 안에 삭제 확인을 마치세요."), "1부 돌아온 삭제 칸: ‘카카오톡 본인 확인 완료 · 5분’ 과 삭제 폼");
  // V22.9.154 관리 화면이 남긴 처리 기록 줄은 사용자가 지워도 함께 지워져야 한다(공용 삭제 함수).
  fx.db.accountbook_settings.push({ key: `admin_log_v229154:${r.hid}:20261101000000000-ffff0000`, value: JSON.stringify({ at: "2026-11-01T00:00:00.000Z", action: "rename" }) });
  const removed = await http(fx, "POST", "/my/household/delete", { cookie: jarStr(jar), ua: INAPP, form: { household_id: r.hid, month: MONTH, confirm_name: r.name, understand_members: "1" } });
  ok(removed.location.includes("msg=household_deleted") && !fx.db.households.some((h) => h.id === r.hid), `1부 그 표로 방 가계부가 삭제된다 (${removed.location})`);
  ok(!fx.db.accountbook_settings.some((row) => String(row.key || "").startsWith(`admin_log_v229154:${r.hid}:`)), "1부 사용자가 지운 가계부의 관리 처리 기록 줄도 함께 지워진다");
});

// ─── 2부. 소유자 양도 ──────────────────────────────────────────────────────────────────
await scene("2부 양도", async (fx) => {
  const r = await makeRoom(fx, "transfer");
  const jar = await openFromRoom(fx, r.room, r.owner);
  const view = await http(fx, "GET", r.membersPath, { cookie: jarStr(jar), ua: INAPP });
  ok(view.dbCalls < 50, `2부 참여자 화면(양도 칸)의 DB 호출은 50 안 (${view.dbCalls})`);
  ok(transferForms(view.html) === 0 && view.html.includes('name="purpose" value="owner-transfer"') && view.html.includes(`소유자를 양도하려면 먼저 본인 확인을 해요. 아래 단추를 누르면 6자리 번호가 나와요. 이 계정으로 기록하는 카카오톡 채팅방에서 ‘@말해가계부 본인확인 번호’ 를 보내고 돌아와 확인을 누르면 양도 단추가 열려요. ${OPEN_CHAT_NOTE}`) && !view.html.includes("웹 연결 코드 넣기"), "2부 양도 칸: 확인 전에는 양도 폼 없이 ‘카카오톡에서 본인 확인’(계정 기준 안내)");
  const s = await startFrom(fx, jar, view.html);
  const said = await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room });
  const done = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: s.finish });
  ok(said.text === OK_TRANSFER && done.location === `${r.membersPath}&msg=room_reauth_verified_transfer` && cookieLine(done.cookies, "ab_household_delete_reauth"), `2부 방에서 확인 → 마치기 → 참여자 화면으로 (${done.location})`);
  applySet(jar, done.cookies);
  const delTry = await http(fx, "POST", "/my/household/delete", { cookie: jarStr(jar), ua: INAPP, form: { household_id: r.hid, month: MONTH, confirm_name: r.name, understand_members: "1" } });
  ok(delTry.location.includes("err=account_reauth_required") && fx.db.households.some((h) => h.id === r.hid), "2부 양도용 표로는 가계부를 지울 수 없다");
  const verified = await http(fx, "GET", r.membersPath, { cookie: jarStr(jar), ua: INAPP });
  const box = (verified.html.match(/<div class="transferBox">[\s\S]*?<\/div>/) || [""])[0];
  ok(transferForms(verified.html) >= 1 && verified.html.includes("카카오톡 본인 확인 완료 · 5분 동안 유효"), `2부 돌아온 참여자 화면: 확인 완료와 양도 폼 (${transferForms(verified.html)} · ${short(box.replace(/<[^>]+>/g, " "), 200)})`);
  const shown = await http(fx, "GET", done.location, { cookie: jarStr(jar), ua: INAPP });
  ok(shown.html.includes("카카오톡에서 본인 확인을 마쳤어요. 5분 안에 소유자 양도를 마치세요."), "2부 돌아온 참여자 화면의 안내 문장");
  const moved = await http(fx, "POST", "/my/household/transfer-owner", { cookie: jarStr(jar), ua: INAPP, form: { household_id: r.hid, user_id: r.memberId, month: MONTH } });
  const role = (uid) => fx.db.household_members.find((m) => m.household_id === r.hid && String(m.user_id) === uid)?.role;
  ok(moved.location.includes("msg=owner_transferred") && role(r.memberId) === "owner" && role(r.ownerId) === "admin", `2부 양도된다 (${moved.location} · ${role(r.ownerId)}/${role(r.memberId)})`);
});

// ─── 3부. 내 계정·보안(첫 비밀번호) ──────────────────────────────────────────────────────
await scene("3부 계정·보안", async (fx) => {
  const r = await makeRoom(fx, "credential");
  const jar = await openFromRoom(fx, r.room, r.owner);
  const page0 = await http(fx, "GET", "/my/backup-login?return_to=%2Fmy%2Fhouseholds", { cookie: jarStr(jar), ua: INAPP });
  const step1 = (page0.html.match(/<span class="stepNo">1<\/span>본인 확인<\/legend><p class="muted">([^<]*)<\/p>/) || [])[1] || "";
  ok(step1.includes("‘카카오톡에서 본인 확인’") && step1.includes(`나온 번호를 이 계정으로 기록하는 카카오톡 채팅방에 ‘@말해가계부 본인확인 번호’ 로 보내면 확인돼요. ${OPEN_CHAT_NOTE}`) && page0.html.includes('form="roomReauthCredentialStart">카카오톡에서 본인 확인</button>') && page0.html.includes('id="roomReauthCredentialStart"') && !page0.html.includes("reauth=credential-change"), `3부 1번 칸: 카카오톡에서 본인 확인 단추와 계정 기준 안내 (${short(step1, 200)})`);
  ok(page0.dbCalls < 50, `3부 내 계정·보안 화면의 DB 호출은 50 안 (${page0.dbCalls})`);
  const noProof = await http(fx, "POST", "/my/backup-login", { cookie: jarStr(jar), ua: INAPP, form: { login_name: "v154room", access_code: "v154-room-pass", access_code_confirm: "v154-room-pass", current_password: "", return_to: "/my/households" } });
  ok(noProof.status === 403 && noProof.html.includes("먼저 위 1번의 ‘카카오톡에서 본인 확인’ 으로 본인 확인을 완료하세요."), `3부 확인 전 저장은 거절하고 그 길을 가리킨다 (${noProof.status})`);
  const s = await startFrom(fx, jar, page0.html);
  ok(s.fields.purpose === "credential-change" && !s.fields.household_id && s.fields.return_to === "/my/backup-login?return_to=%2Fmy%2Fhouseholds", `3부 시작 폼 값 (${JSON.stringify(s.fields)})`);
  const said = await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room });
  const done = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: s.finish });
  ok(said.text === OK_CREDENTIAL && done.location === "/my/backup-login?return_to=%2Fmy%2Fhouseholds&msg=room_reauth_credential_verified" && cookieLine(done.cookies, "ab_credential_reauth") && !cookieLine(done.cookies, "ab_household_delete_reauth"), `3부 마치기 → 내 계정·보안으로, 5분 계정 표 (${done.location})`);
  applySet(jar, done.cookies);
  const page1 = await http(fx, "GET", done.location, { cookie: jarStr(jar), ua: INAPP });
  const step1b = (page1.html.match(/<span class="stepNo">1<\/span>본인 확인<\/legend><p class="muted">([^<]*)<\/p>/) || [])[1] || "";
  ok(step1b.startsWith("본인 확인을 마쳤어요.") && page1.html.includes("카카오톡에서 본인 확인을 마쳤어요. 5분 안에 아래 2번에서 로그인 이름과 비밀번호를 정해 저장하세요.") && !page1.html.includes('form="roomReauthCredentialStart"'), "3부 돌아온 화면: 1번 칸 ‘마쳤어요’, 시작 단추 없음");
  // 계정 표로는 가계부를 지울 수 없다(용도가 다른 표).
  const delTry = await http(fx, "POST", "/my/household/delete", { cookie: jarStr(jar), ua: INAPP, form: { household_id: r.hid, month: MONTH, confirm_name: r.name, understand_members: "1" } });
  ok(delTry.location.includes("err=account_reauth_required") && fx.db.households.some((h) => h.id === r.hid), `3부 계정 표로는 삭제되지 않는다 (${delTry.location})`);
  const saved = await http(fx, "POST", "/my/backup-login", { cookie: jarStr(jar), ua: INAPP, form: { login_name: "v154room", access_code: "v154-room-pass", access_code_confirm: "v154-room-pass", current_password: "", return_to: "/my/households" } });
  ok(saved.location.includes("msg=backup_login_saved") && fx.db.accountbook_user_identities.some((row) => row.provider === "local" && String(row.user_id) === r.ownerId), `3부 그 표로 첫 비밀번호를 정한다 (${saved.status} ${saved.location})`);
});

// ─── 4부. 틀린 번호·만료·시도 제한·취소·Secret 없음·줄 정리 ─────────────────────────────────
await scene("4부 틀린 번호", async (fx) => {
  const { r, jar, s } = await beginDelete(fx, "wrong");
  const replies = [];
  for (let i = 1; i <= 5; i += 1) replies.push((await say(fx, `@말해가계부 본인확인 ${otherCode(s.code, i)}`, { user: r.owner, room: r.room })).text);
  ok(replies.every((text) => text === GENERIC) && rowOf(fx, r.ownerId).wrong === 5, `4부 틀린 번호 다섯 번은 일반 답, 틀린 횟수 5 (${rowOf(fx, r.ownerId)?.wrong})`);
  const late = await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room });
  ok(late.text === GENERIC && rowOf(fx, r.ownerId).confirmed_at === 0, `4부 다섯 번 틀린 뒤에는 맞는 번호도 받지 않는다 (${short(late.text)})`);
  const locked = await http(fx, "GET", "/my/room-reauth", { cookie: jarStr(jar), ua: INAPP });
  const tryFinish = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: s.finish });
  ok(locked.html.includes("틀린 번호가 여러 번 와서 이 번호는 더 쓸 수 없어요") && !codeOnPage(locked.html) && !cookieLine(tryFinish.cookies, "ab_household_delete_reauth"), "4부 잠긴 번호는 화면에서 새 번호를 받으라 하고 마칠 수 없다");
  const again = await startFrom(fx, jar, locked.html);
  const ok2 = await say(fx, `@말해가계부 본인확인 ${again.code}`, { user: r.owner, room: r.room });
  ok(again.code && ok2.text === OK_DELETE && rowOf(fx, r.ownerId).wrong === 0, `4부 새 번호(덮어씀)는 다시 쓸 수 있다 (${short(ok2.text)})`);
  // ‘본인확인’ 만 보내면 번호를 함께 보내 달라고 한다. 방에서는 예시에 @말해가계부 가 붙는다(방 답의 예시 규칙 — V22.9.134).
  const unknownRoom = await say(fx, "@말해가계부 본인확인", { user: r.owner, room: r.room });
  const unknownDm = await say(fx, "본인확인", { user: r.dm });
  ok(unknownRoom.text === FORMAT_TEXT.replace("예) 본인확인", "예) @말해가계부 본인확인") && unknownDm.text === FORMAT_TEXT, `4부 번호 없이 보내면 번호를 함께 보내 달라고 한다 (${short(unknownRoom.text)} · ${short(unknownDm.text)})`);
  // Codex 처음 검토(P1): 6자리가 아닌 말(‘본인확인 12345’)은 명령이 아니다 — 본인 확인 답이 아니라 예전 길(다섯 자리 금액이 든 지출 문장일 수 있다).
  const five = await say(fx, "본인확인 12345", { user: r.dm });
  ok(!isReauthReply(five.text), `4부 ‘본인확인 12345’ 는 본인 확인 답이 아니다(예전 길) (${short(five.text)})`);
});
// Codex 처음 검토(P1): 동시에 온 틀린 번호가 한 번으로 세졌다(조건부 쓰기에 지면 그냥 끝남). 진 요청은 다시 읽어 다시 쓴다.
await scene("4부 동시 오답", async (fx) => {
  const { r, s } = await beginDelete(fx, "concurrent-wrong");
  resetIsolateState();
  const restoreCount = countCallsInScope();
  let replies = [];
  try { replies = await Promise.all([1, 2, 3, 4, 5].map((i) => sayRaw(fx, `@말해가계부 본인확인 ${otherCode(s.code, i)}`, { user: r.owner, room: r.room }))); } finally { restoreCount(); }
  ok(replies.every((x) => x.text === GENERIC) && rowOf(fx, r.ownerId)?.wrong === 5, `4부 동시에 온 틀린 번호 다섯은 다섯 번으로 센다 (${rowOf(fx, r.ownerId)?.wrong} · ${[...new Set(replies.map((x) => short(x.text, 30)))].join(" / ")})`);
  // Codex 재검토(검사): 동시 장면도 요청마다 잰다 — 답이 온 때까지 4초·DB 50 안, 답 뒤 일(waitUntil)까지 DB 50 안. 진 조건부 쓰기마다 다시 읽기·다시 쓰기
  // (2회)가 붙는다. 한 번 이긴 요청은 끝나므로 k 번째로 끝난 요청은 많아야 k-1 번 진다 — 호출 수를 줄 세우면 i 번째는 가장 적은 것 + 2·i 를 넘지 않는다.
  const atReply = replies.map((x) => `${x.calls.atReply}회·${x.calls.elapsed}ms`).join(", ");
  const totals = replies.map((x) => x.calls.total);
  const sorted = [...totals].sort((a, b) => a - b);
  ok(replies.length === 5 && replies.every((x) => x.calls.atReply > 0 && x.calls.atReply < 50 && x.calls.elapsed < 4000), `4부 동시 오답 다섯 — 답이 온 때까지 요청마다 DB 50 안·4초 안 (${atReply})`);
  ok(replies.length === 5 && replies.every((x) => x.calls.total >= x.calls.atReply && x.calls.total < 50), `4부 동시 오답 다섯 — 답 뒤 일까지 요청마다 DB 50 안 (${totals.join("·")})`);
  ok(sorted.length === 5 && sorted.every((n, i) => n <= sorted[0] + 2 * i) && sorted[4] > sorted[0], `4부 동시 오답 — 진 횟수만큼만 2회씩 늘어난다(줄 세운 호출 수 ${sorted.join("·")}, Codex 실측 4·6·8·10·12)`);
  const late = await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room });
  ok(late.text === GENERIC && rowOf(fx, r.ownerId)?.confirmed_at === 0, `4부 그 뒤 맞는 번호는 받지 않는다 (${short(late.text)})`);
  // 맞는 번호와 틀린 번호 넷이 동시에 와도 맞는 번호는 진 경쟁 뒤 다시 읽어 확인된다(틀린 횟수가 5 에 닿지 않으니).
  const b = await beginDelete(fx, "concurrent-mixed");
  resetIsolateState();
  const mixed = await Promise.all([sayRaw(fx, `@말해가계부 본인확인 ${otherCode(b.s.code, 1)}`, { user: b.r.owner, room: b.r.room }), sayRaw(fx, `@말해가계부 본인확인 ${b.s.code}`, { user: b.r.owner, room: b.r.room }),
    sayRaw(fx, `@말해가계부 본인확인 ${otherCode(b.s.code, 2)}`, { user: b.r.owner, room: b.r.room }), sayRaw(fx, `@말해가계부 본인확인 ${otherCode(b.s.code, 3)}`, { user: b.r.owner, room: b.r.room }),
    sayRaw(fx, `@말해가계부 본인확인 ${otherCode(b.s.code, 4)}`, { user: b.r.owner, room: b.r.room })]);
  const mixedRow = rowOf(fx, b.r.ownerId);
  ok(mixed[1].text === OK_DELETE && mixedRow?.confirmed_at > 0 && mixedRow.wrong <= 4, `4부 맞는 번호와 틀린 번호 넷이 동시에 와도 맞는 번호는 확인된다 (${short(mixed[1].text, 40)} · 틀린 횟수 ${mixedRow?.wrong})`);
});
// Codex 재검토(P2 — 처음 검토 #10 고침이 만든 새 결함): 옛 번호에 대한 틀린 번호가 처리되는 사이 같은 사람이 웹에서 새 번호를 받으면, 진 조건부 쓰기 뒤
// 다시 읽은 새 줄(새 nonce)에 틀린 횟수를 더했다 — 새 번호가 받자마자 잠길 수 있었다. 다시 시도는 처음 읽은 발급 건(nonce)에서만 한다.
await scene("4부 새 번호 경쟁", async (fx) => {
  const { r, jar, manage, s } = await beginDelete(fx, "renew-race");
  const rawA = rowRaw(fx, r.ownerId);
  const s2 = await startFrom(fx, jar, manage.html); // 웹에서 새로 시작한 발급 건(번호 B) — 이 브라우저의 쿠키는 B 를 들고 있다.
  const rawB = rowRaw(fx, r.ownerId);
  const nonceA = JSON.parse(rawA).nonce, nonceB = JSON.parse(rawB).nonce;
  ok(s2.code && nonceA && nonceB && nonceA !== nonceB, "4부 새 번호 경쟁 준비: 발급 건 A·B 의 nonce 가 다르다");
  // A 의 줄로 되돌려 두고, A 에 대한 틀린 번호가 첫 조건부 쓰기를 보내기 직전에 B 의 시작이 끝난 것으로 만든다(B 의 실제 줄을 끼움).
  setRowRaw(fx, r.ownerId, rawA);
  let wrong = 1;
  while (otherCode(s.code, wrong) === s2.code) wrong += 1;
  let swapped = 0, patches = 0;
  const restore = intercept(async ({ url, method }) => {
    if (method === "PATCH" && hitsRow(url, r.ownerId)) { patches += 1; if (!swapped) { swapped = 1; setRowRaw(fx, r.ownerId, rawB); } }
    return null;
  });
  let reply;
  try { reply = await say(fx, `@말해가계부 본인확인 ${otherCode(s.code, wrong)}`, { user: r.owner, room: r.room }); } finally { restore(); }
  const after = rowOf(fx, r.ownerId);
  ok(swapped === 1 && reply.text === GENERIC && after?.nonce === nonceB && after.wrong === 0 && after.confirmed_at === 0 && patches === 1, `4부 옛 번호에 대한 틀린 번호는 새 번호(B)에 세지 않는다 — 다시 읽어 발급 건이 바뀌었으면 쓰지 않고 일반 답 (틀린 횟수 ${after?.wrong} · 조건부 쓰기 ${patches}번 · ${short(reply.text, 40)})`);
  const okB = await say(fx, `@말해가계부 본인확인 ${s2.code}`, { user: r.owner, room: r.room });
  ok(okB.text === OK_DELETE && rowOf(fx, r.ownerId)?.confirmed_at > 0, `4부 새 번호(B)는 그대로 쓸 수 있다 (${short(okB.text, 40)})`);
  // 같은 발급 건에서 진 쓰기(그사이 다른 틀린 번호가 셈)는 예전처럼 다시 읽어 다시 쓴다 — 위 ‘동시 오답’ 이 다섯 번을 모두 센다.
});
// Codex 재검토(P1 — 처음 검토 #8 덜 고침): 시작이 소유자 권한을 읽고 기다리는 사이 가계부 삭제가 끝나면, 그 뒤의 쓰기가 지운 가계부 번호·사용자 ID 줄을
// 다시 만들었다. 이제 가계부 대상 시작은 삭제와 같은 가계부 잠금(household-settings-rmw:<가계부>) 안에서 권한을 다시 읽고 쓴다 — 잠금이 가계부가 있는지
// 먼저 보고, 바쁘면(다른 곳이 지우는 중) 쓰지 않는다.
const START_PATH = "/my/room-reauth/start";
const reauthRowsFor = (fx, hid) => fx.db.accountbook_settings.filter((row) => row.key.startsWith("room_reauth_v229154:") && String(row.value || "").includes(hid));
await scene("4부 시작↔삭제", async (fx) => {
  // (가) 잠금 밖의 첫 권한 읽기가 끝난 뒤(답을 돌려주기 전) 삭제가 끝난다 → 잠금 안에서 가계부가 없음을 보고 쓰지 않는다.
  {
    const r = await makeRoom(fx, "start-purge");
    const jar = await openFromRoom(fx, r.room, r.owner);
    const manage = await http(fx, "GET", r.managePath, { cookie: jarStr(jar), ua: INAPP });
    let held = false;
    const restore = intercept(async ({ url, method, forward }) => {
      if (!held && method === "GET" && url.pathname.endsWith("/household_members") && url.searchParams.get("user_id") === `eq.${r.ownerId}` && url.searchParams.get("household_id") === `eq.${r.hid}`) {
        held = true;
        const answer = await forward();
        await runtime.purgeHouseholdData(fx.env, r.hid);
        return answer;
      }
      return null;
    });
    let start;
    try { start = await http(fx, "POST", START_PATH, { cookie: jarStr(jar), ua: INAPP, form: fieldsOf(manage.html, START_PATH) }); } finally { restore(); }
    ok(held && !fx.db.households.some((h) => h.id === r.hid) && start.location.includes("err=room_reauth_unavailable") && !cookieLine(start.cookies, "ab_room_reauth") && !rowOf(fx, r.ownerId) && reauthRowsFor(fx, r.hid).length === 0, `4부 권한을 읽은 뒤 삭제가 끝나면 시작은 줄을 쓰지 않는다(지운 가계부를 가리키는 줄 없음) (${start.location.slice(-40)})`);
  }
  // (나) 다른 곳(다른 Worker)이 이 가계부 잠금을 잡고 있다(지우는 중) → 바쁨 — 쓰지 않고 다시 시도 안내.
  {
    const r = await makeRoom(fx, "start-busy");
    const jar = await openFromRoom(fx, r.room, r.owner);
    const manage = await http(fx, "GET", r.managePath, { cookie: jarStr(jar), ua: INAPP });
    // 픽스처의 잠금 표는 열쇠마다 한 줄이다(방을 만들 때 잡았다 푼 줄이 이미 있다) — 그 줄을 다른 Worker 가 잡은 것으로 바꾼다.
    const lockKey = `household-settings-rmw:${r.hid}`;
    const held = { owner: "other-worker:purge", locked_until: new Date(realNow() + 60 * 1000).toISOString(), updated_at: new Date(realNow()).toISOString() };
    let lock = fx.db.accountbook_operation_locks.find((row) => row.operation_key === lockKey);
    const previous = lock ? { ...lock } : null;
    if (lock) Object.assign(lock, held); else fx.db.accountbook_operation_locks.push(lock = { operation_key: lockKey, ...held });
    let start;
    try { start = await http(fx, "POST", START_PATH, { cookie: jarStr(jar), ua: INAPP, form: fieldsOf(manage.html, START_PATH) }); }
    finally { if (previous) Object.assign(lock, previous); else fx.db.accountbook_operation_locks.splice(fx.db.accountbook_operation_locks.indexOf(lock), 1); }
    ok(start.location.includes("err=room_reauth_unavailable") && !cookieLine(start.cookies, "ab_room_reauth") && !rowOf(fx, r.ownerId), `4부 가계부 잠금이 바쁘면(지우는 중) 줄을 쓰지 않고 다시 시도 안내 (${start.location.slice(-40)})`);
    const shown = await http(fx, "GET", start.location.replace(/#.*$/, ""), { cookie: jarStr(jar), ua: INAPP });
    ok(shown.html.includes("지금은 카카오톡 본인 확인을 하지 못했어요. 잠시 후 다시 시도해 주세요. 바뀐 것은 없어요."), "4부 그 칸에 ‘잠시 후 다시 시도’ 안내가 보인다");
  }
  // (다) 첫 권한 읽기 뒤 소유자가 바뀌었다(양도가 끝남) → 잠금 안에서 다시 읽은 권한으로 거절한다.
  {
    const r = await makeRoom(fx, "start-role");
    const jar = await openFromRoom(fx, r.room, r.owner);
    const manage = await http(fx, "GET", r.managePath, { cookie: jarStr(jar), ua: INAPP });
    let flipped = false;
    const restore = intercept(async ({ url, method, forward }) => {
      if (!flipped && method === "GET" && url.pathname.endsWith("/household_members") && url.searchParams.get("user_id") === `eq.${r.ownerId}` && url.searchParams.get("household_id") === `eq.${r.hid}`) {
        flipped = true;
        const answer = await forward();
        for (const m of fx.db.household_members) if (m.household_id === r.hid) m.role = String(m.user_id) === r.ownerId ? "member" : String(m.user_id) === r.memberId ? "owner" : m.role;
        return answer;
      }
      return null;
    });
    let start;
    try { start = await http(fx, "POST", START_PATH, { cookie: jarStr(jar), ua: INAPP, form: fieldsOf(manage.html, START_PATH) }); } finally { restore(); }
    ok(flipped && start.location.includes("err=household_delete_owner_only") && !cookieLine(start.cookies, "ab_room_reauth") && !rowOf(fx, r.ownerId), `4부 첫 확인 뒤 소유자가 바뀌면 잠금 안에서 다시 읽어 거절한다 (${start.location.slice(-40)})`);
  }
  // (라) 평소의 시작: 잠금 잡기 → 권한 다시 읽기 → 줄 쓰기 → 잠금 풀기 차례이고, 잠금은 남지 않는다.
  {
    const r = await makeRoom(fx, "start-order");
    const jar = await openFromRoom(fx, r.room, r.owner);
    const manage = await http(fx, "GET", r.managePath, { cookie: jarStr(jar), ua: INAPP });
    const lockKey = `household-settings-rmw:${r.hid}`;
    const steps = [];
    const restore = intercept(async ({ url, method, init }) => {
      const body = (() => { try { return JSON.parse(String(init?.body || "null")); } catch (_) { return null; } })();
      if (method === "POST" && url.pathname.endsWith("/rpc/accountbook_claim_operation") && body?.p_key === lockKey) steps.push("claim");
      else if (method === "POST" && url.pathname.endsWith("/rpc/accountbook_release_operation") && body?.p_key === lockKey) steps.push("release");
      else if (method === "GET" && url.pathname.endsWith("/household_members") && url.searchParams.get("user_id") === `eq.${r.ownerId}` && url.searchParams.get("household_id") === `eq.${r.hid}`) steps.push("role");
      else if (method === "POST" && url.pathname.endsWith("/accountbook_settings") && body?.key === rowKey(r.ownerId)) steps.push("write");
      return null;
    });
    let start;
    try { start = await http(fx, "POST", START_PATH, { cookie: jarStr(jar), ua: INAPP, form: fieldsOf(manage.html, START_PATH) }); } finally { restore(); }
    const order = steps.join(" → ");
    ok(start.location === "/my/room-reauth" && order === "role → claim → role → write → release" && rowOf(fx, r.ownerId)?.household_id === r.hid && !fx.db.accountbook_operation_locks.some((row) => row.operation_key === lockKey && Date.parse(row.locked_until) > Date.now()), `4부 시작은 가계부 잠금 안에서 권한을 다시 읽고 쓴 뒤 잠금을 푼다 (${order} · DB ${start.dbCalls}회)`);
    ok(start.dbCalls < 50, `4부 잠금을 더한 시작의 DB 호출도 50 안 (${start.dbCalls})`);
  }
  // 계정·보안(가계부가 없는 용도)은 가계부 잠금을 잡지 않는다.
  {
    const c = await makeRoom(fx, "start-credential");
    const jar = await openFromRoom(fx, c.room, c.owner);
    const page = await http(fx, "GET", "/my/backup-login?return_to=%2Fmy%2Fhouseholds", { cookie: jarStr(jar), ua: INAPP });
    let claims = 0;
    const restore = intercept(async ({ url, method, init }) => {
      if (method === "POST" && url.pathname.endsWith("/rpc/accountbook_claim_operation") && String(init?.body || "").includes("household-settings-rmw:")) claims += 1;
      return null;
    });
    let s;
    try { s = await startFrom(fx, jar, page.html); } finally { restore(); }
    ok(s.code && rowOf(fx, c.ownerId)?.purpose === "credential-change" && claims === 0, `4부 계정·보안 용도의 시작은 가계부 잠금 없이 쓴다 (잠금 ${claims}번)`);
  }
});
await scene("4부 만료", async (fx) => {
  const { r, jar, manage, s } = await beginDelete(fx, "expire");
  Date.now = () => realNow() + 11 * 60 * 1000;
  let late;
  try { late = await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room }); } finally { Date.now = realNow; }
  // Codex 처음 검토(P1): 만료된 줄은 만난 김에 지운다(봇).
  ok(late.text === GENERIC && !rowOf(fx, r.ownerId), `4부 10분이 지난 번호는 봇이 받지 않고 그 줄을 지운다 (${short(late.text)})`);
  const s2 = await startFrom(fx, jar, manage.html);
  const said = await say(fx, `@말해가계부 본인확인 ${s2.code}`, { user: r.owner, room: r.room });
  Date.now = () => realNow() + 11 * 60 * 1000;
  let finish;
  try { finish = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: s2.finish }); } finally { Date.now = realNow; }
  ok(said.text === OK_DELETE && finish.location.includes("err=room_reauth_expired") && !cookieLine(finish.cookies, "ab_household_delete_reauth") && !rowOf(fx, r.ownerId), `4부 확인됐어도 10분이 지나면 웹에서 마칠 수 없고 그 줄을 지운다 (${finish.location})`);
  // Codex 처음 검토(P2): 만료는 줄을 쓰는(지우는) 그 순간에 건다 — 읽은 뒤 지우기 전에 시간이 지나면 표를 주지 않는다.
  const s3 = await startFrom(fx, jar, manage.html);
  await say(fx, `@말해가계부 본인확인 ${s3.code}`, { user: r.owner, room: r.room });
  const expiresAt = rowOf(fx, r.ownerId)?.expires_at || 0;
  let consumedLate;
  const restore = intercept(async ({ url, method }) => {
    if (method === "DELETE" && url.pathname.endsWith("/accountbook_settings") && String(url.searchParams.get("key") || "").startsWith("eq.room_reauth_v229154:")) Date.now = () => expiresAt + 1000;
    return null;
  });
  try { consumedLate = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: s3.finish }); } finally { restore(); Date.now = realNow; }
  ok(expiresAt > 0 && consumedLate.location.includes("err=room_reauth_expired") && !cookieLine(consumedLate.cookies, "ab_household_delete_reauth") && !rowOf(fx, r.ownerId), `4부 지우는 순간 만료가 지났으면 표를 주지 않는다(줄은 이미 쓰여 다시 못 쓴다) (${consumedLate.location})`);
});
await scene("4부 시도 제한", async (fx) => {
  const r = await makeRoom(fx, "limit");
  const jar = await openFromRoom(fx, r.room, r.owner);
  const manage = await http(fx, "GET", r.managePath, { cookie: jarStr(jar), ua: INAPP });
  fx.db.__enforce_auth_rate = true;
  fx.db.__auth_attempts = new Map();
  const starts = [];
  for (let i = 0; i < 11; i += 1) {
    const start = await http(fx, "POST", "/my/room-reauth/start", { cookie: jarStr(jar), ua: INAPP, form: fieldsOf(manage.html, "/my/room-reauth/start") });
    applySet(jar, start.cookies);
    starts.push(start.location);
  }
  ok(starts.slice(0, 10).every((loc) => loc === "/my/room-reauth") && starts[10].includes("err=room_reauth_limited"), `4부 시작은 15분에 10번까지 (${starts[10]})`);
  // 보낼 틀린 번호는 지금 줄의 번호(열 번째 시작의 번호)에서 떨어진 값이라 받은 번호와 겹치지 않는다(Codex 검토 T2 — 예전 100000+i 는 우연히 맞을 수 있었다).
  const current = codeOnPage((await http(fx, "GET", "/my/room-reauth", { cookie: jarStr(jar), ua: INAPP })).html);
  fx.db.__auth_attempts = new Map();
  const sends = [];
  for (let i = 0; i < 11; i += 1) sends.push((await say(fx, `@말해가계부 본인확인 ${otherCode(current, i + 1)}`, { user: r.owner, room: r.room })).text);
  ok(/^\d{6}$/.test(current) && sends.slice(0, 10).every((text) => text === GENERIC) && sends[10] === LIMITED_TEXT, `4부 보낸 사람마다 15분에 10번까지 (${short(sends[10])})`);
});
// Codex 처음 검토(P2): ‘취소하고 돌아가기’ 가 링크라 줄이 남아 돌아온 뒤에도 마칠 수 있었다. 이제 POST 취소가 줄·쿠키를 버린다.
await scene("4부 취소", async (fx) => {
  const { r, jar, s } = await beginDelete(fx, "cancel");
  await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room });
  const page = await http(fx, "GET", "/my/room-reauth", { cookie: jarStr(jar), ua: INAPP });
  const fields = cancelFieldsOf(page.html);
  ok(page.html.includes("카카오톡에서 확인됐어요") && fields?.cancel === "1" && !/<a [^>]*>취소하고 돌아가기<\/a>/.test(page.html), `4부 확인된 화면에도 취소는 POST 폼 (${JSON.stringify(fields)})`);
  const keep = new Map(jar);
  const cancelled = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: fields || {} });
  ok(cancelled.location === `${r.managePath}&msg=room_reauth_cancelled#manage` && clears(cancelled.cookies, "ab_room_reauth") && !cookieLine(cancelled.cookies, "ab_household_delete_reauth") && !rowOf(fx, r.ownerId), `4부 취소: 칸으로 돌아가고 줄과 브라우저 표를 버린다 (${cancelled.location})`);
  applySet(jar, cancelled.cookies);
  const shown = await http(fx, "GET", cancelled.location.replace(/#.*$/, ""), { cookie: jarStr(jar), ua: INAPP });
  ok(shown.html.includes("카카오톡 본인 확인을 취소했어요. 받은 번호는 더 쓸 수 없어요. 바뀐 것은 없어요."), "4부 돌아온 칸의 취소 안내");
  const after = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(keep), ua: INAPP, form: s.finish });
  const bot = await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room });
  ok(after.location.includes("err=room_reauth_expired") && !cookieLine(after.cookies, "ab_household_delete_reauth") && isNoPending(bot.text), `4부 취소한 번호로는 (예전 쿠키를 들고 와도) 마칠 수 없고 봇도 받지 않는다 (${after.location})`);
});
// Codex 재검토(P2 — 처음 검토 #16 덜 고침): 취소의 조건부 지우기가 0행(그사이 봇이 확인함)이거나 실패해도 ‘받은 번호는 더 쓸 수 없어요’ 라고 하고 쿠키를
// 버렸다 — 확인된 줄과 예전 쿠키로는 그대로 마칠 수 있었다. 이제 같은 발급 건(브라우저 표·nonce)이면 다시 읽어 지우고, 지운 것(또는 이 발급 건이 없어진 것)을
// 확인했을 때만 끝났다고 한다. 확인하지 못하면 쿠키를 두고 번호 화면에서 다시 누르라고 한다. 다른 브라우저가 새로 만든 줄은 건드리지 않는다.
const CANCEL_RETRY = "/my/room-reauth?cancel=retry";
const CANCEL_RETRY_NOTE = "취소를 마치지 못했어요. 잠시 뒤 ‘취소하고 돌아가기’ 를 다시 눌러 주세요.";
const CANCELLED_NOTE = "카카오톡 본인 확인을 취소했어요. 받은 번호는 더 쓸 수 없어요. 바뀐 것은 없어요.";
await scene("4부 취소 경쟁", async (fx) => {
  // (가) 취소의 지우기 직전에 봇이 같은 발급 건을 확인했다(조건부 지우기 0행) → 다시 읽어 같은 발급 건이면 지운다.
  {
    const { r, jar, s } = await beginDelete(fx, "cancel-race");
    const page = await http(fx, "GET", "/my/room-reauth", { cookie: jarStr(jar), ua: INAPP });
    const keep = new Map(jar);
    let deletes = 0;
    const restore = intercept(async ({ url, method }) => {
      if (method === "DELETE" && hitsRow(url, r.ownerId)) {
        deletes += 1;
        if (deletes === 1) { const value = rowOf(fx, r.ownerId); setRowRaw(fx, r.ownerId, JSON.stringify({ ...value, confirmed_at: Date.now() })); }
      }
      return null;
    });
    let cancelled;
    try { cancelled = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: cancelFieldsOf(page.html) || {} }); } finally { restore(); }
    ok(deletes === 2 && cancelled.location === `${r.managePath}&msg=room_reauth_cancelled#manage` && clears(cancelled.cookies, "ab_room_reauth") && !rowOf(fx, r.ownerId), `4부 취소 중 봇이 확인해도(지우기 0행) 같은 발급 건이면 다시 읽어 지우고 끝난다 (지우기 ${deletes}번 · ${cancelled.location.slice(-45)})`);
    const replay = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(keep), ua: INAPP, form: s.finish });
    ok(replay.location.includes("err=room_reauth_expired") && !cookieLine(replay.cookies, "ab_household_delete_reauth"), `4부 그 취소 뒤 예전 쿠키로 마쳐도 5분 표가 나가지 않는다 (${replay.location.slice(-40)})`);
  }
  // (나) 취소의 지우기가 실패했다(503) → 끝났다고 하지 않고 쿠키를 둔 채 번호 화면(다시 누르라는 한 줄)으로. 다시 누르면 끝난다.
  {
    const { r, jar, s } = await beginDelete(fx, "cancel-fail");
    await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room });
    const page = await http(fx, "GET", "/my/room-reauth", { cookie: jarStr(jar), ua: INAPP });
    const restore = intercept(async ({ url, method }) => (method === "DELETE" && hitsRow(url, r.ownerId) ? new Response(JSON.stringify({ code: "QA", message: "simulated" }), { status: 503, headers: { "content-type": "application/json" } }) : null));
    let failedCancel;
    try { failedCancel = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: cancelFieldsOf(page.html) || {} }); } finally { restore(); }
    ok(failedCancel.location === CANCEL_RETRY && !clears(failedCancel.cookies, "ab_room_reauth") && !failedCancel.location.includes("room_reauth_cancelled") && rowOf(fx, r.ownerId)?.confirmed_at > 0, `4부 취소의 지우기가 실패하면 끝났다고 하지 않고 쿠키를 둔다 (${failedCancel.location})`);
    applySet(jar, failedCancel.cookies);
    const retryView = await http(fx, "GET", failedCancel.location, { cookie: jarStr(jar), ua: INAPP });
    ok(retryView.status === 200 && retryView.html.includes(CANCEL_RETRY_NOTE) && !retryView.html.includes(CANCELLED_NOTE) && cancelFieldsOf(retryView.html)?.cancel === "1", "4부 다시 누르라는 번호 화면(취소 폼이 그대로 있다)");
    const plain = await http(fx, "GET", "/my/room-reauth", { cookie: jarStr(jar), ua: INAPP });
    ok(!plain.html.includes(CANCEL_RETRY_NOTE), "4부 그 한 줄은 취소를 확인하지 못하고 돌아온 화면에만");
    const again = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: cancelFieldsOf(retryView.html) || {} });
    ok(again.location === `${r.managePath}&msg=room_reauth_cancelled#manage` && clears(again.cookies, "ab_room_reauth") && !rowOf(fx, r.ownerId), `4부 다시 누르면 취소가 끝난다 (${again.location.slice(-45)})`);
  }
  // (다) 취소할 때 줄을 읽지 못했다 → 끝났다고 하지 않고 쿠키를 둔다(그사이 확인된 줄은 그대로 쓸 수 있으니).
  {
    const { r, jar, s } = await beginDelete(fx, "cancel-read");
    await say(fx, `@말해가계부 본인확인 ${s.code}`, { user: r.owner, room: r.room });
    const page = await http(fx, "GET", "/my/room-reauth", { cookie: jarStr(jar), ua: INAPP });
    const restore = intercept(async ({ url, method }) => (method === "GET" && hitsRow(url, r.ownerId) ? new Response(JSON.stringify({ code: "QA", message: "simulated" }), { status: 503, headers: { "content-type": "application/json" } }) : null));
    let unread;
    try { unread = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: cancelFieldsOf(page.html) || {} }); } finally { restore(); }
    ok(unread.location === CANCEL_RETRY && !clears(unread.cookies, "ab_room_reauth") && rowOf(fx, r.ownerId)?.confirmed_at > 0, `4부 취소할 때 줄을 읽지 못하면 끝났다고 하지 않고 쿠키를 둔다 (${unread.location})`);
  }
  // (라) 다른 브라우저의 새 줄은 지키는 비교 그대로: 이 브라우저(A)가 받은 뒤 다른 브라우저(B)가 새로 시작했으면 A 의 취소는 B 의 줄을 지우지 않는다 —
  // 미리 바뀐 경우(표가 다름)와 A 의 지우기 직전에 바뀐 경우(조건부 지우기 0행 → 다시 읽으니 다른 발급 건) 둘 다.
  {
    const { r, jar, manage } = await beginDelete(fx, "cancel-other");
    const pageA = await http(fx, "GET", "/my/room-reauth", { cookie: jarStr(jar), ua: INAPP });
    const jarB = new Map([["ab_user", jar.get("ab_user")]]);
    const sB = await startFrom(fx, jarB, manage.html, PC);
    const rawB = rowRaw(fx, r.ownerId);
    const early = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(jar), ua: INAPP, form: cancelFieldsOf(pageA.html) || {} });
    ok(sB.code && early.location.includes("msg=room_reauth_cancelled") && clears(early.cookies, "ab_room_reauth") && rowRaw(fx, r.ownerId) === rawB, `4부 다른 브라우저가 먼저 새로 시작했으면 A 의 취소는 B 의 줄을 그대로 둔다 (${early.location.slice(-40)})`);
    const c = await beginDelete(fx, "cancel-other-race");
    const pageC = await http(fx, "GET", "/my/room-reauth", { cookie: jarStr(c.jar), ua: INAPP });
    const jarD = new Map([["ab_user", c.jar.get("ab_user")]]);
    const rawC = rowRaw(fx, c.r.ownerId);
    await startFrom(fx, jarD, c.manage.html, PC);
    const rawD = rowRaw(fx, c.r.ownerId);
    setRowRaw(fx, c.r.ownerId, rawC);
    let swapped = 0, deletes = 0;
    const restore = intercept(async ({ url, method }) => {
      if (method === "DELETE" && hitsRow(url, c.r.ownerId)) { deletes += 1; if (!swapped) { swapped = 1; setRowRaw(fx, c.r.ownerId, rawD); } }
      return null;
    });
    let raced;
    try { raced = await http(fx, "POST", "/my/room-reauth/finish", { cookie: jarStr(c.jar), ua: INAPP, form: cancelFieldsOf(pageC.html) || {} }); } finally { restore(); }
    ok(swapped === 1 && deletes === 1 && raced.location.includes("msg=room_reauth_cancelled") && rowRaw(fx, c.r.ownerId) === rawD, `4부 A 의 지우기 직전에 B 가 새로 시작했으면(0행 → 다른 발급 건) B 의 줄을 지우지 않는다 (지우기 ${deletes}번)`);
  }
});
// Codex 처음 검토(P2): 스킬 Secret 이 없으면 봇은 보낸 사람을 정하지 않는다(채팅 처리기와 같은 조건) — 번호를 주면 막다른 길이라 단추도 번호도 없다.
await scene("4부 Secret 없음", async (fx) => {
  const r = await makeRoom(fx, "nosecret");
  const jar = await openFromRoom(fx, r.room, r.owner);
  delete fx.env.KAKAO_SKILL_SECRET;
  const manage = await http(fx, "GET", r.managePath, { cookie: jarStr(jar), ua: INAPP });
  const members = await http(fx, "GET", r.membersPath, { cookie: jarStr(jar), ua: INAPP });
  const security = await http(fx, "GET", "/my/backup-login?return_to=%2Fmy%2Fhouseholds", { cookie: jarStr(jar), ua: INAPP });
  ok(![manage, members, security].some((x) => x.html.includes('action="/my/room-reauth/start"')), "4부 Secret 이 없으면 세 칸 어디에도 시작 단추가 없다");
  const direct = await http(fx, "POST", "/my/room-reauth/start", { cookie: jarStr(jar), ua: INAPP, form: { purpose: "household-delete", household_id: r.hid, return_to: r.managePath } });
  ok(direct.location.includes("err=room_reauth_unavailable") && !cookieLine(direct.cookies, "ab_room_reauth") && !rowOf(fx, r.ownerId), `4부 시작 주소에 바로 보내도 번호를 주지 않는다 (${direct.location})`);
  fx.env.KAKAO_SKILL_SECRET = SECRET;
});
// Codex 처음 검토(P1): 중간에 그만둔 줄이 남았다 — 가계부를 지우면 그 가계부를 가리키는 줄을, 시작하면 오래된 줄을 지운다.
await scene("4부 줄 정리", async (fx) => {
  const a = await beginDelete(fx, "purge-a");
  const b = await beginDelete(fx, "purge-b");
  const c = await makeRoom(fx, "purge-c");
  const cjar = await openFromRoom(fx, c.room, c.owner);
  const cpage = await http(fx, "GET", "/my/backup-login?return_to=%2Fmy%2Fhouseholds", { cookie: jarStr(cjar), ua: INAPP });
  const cs = await startFrom(fx, cjar, cpage.html);
  ok(rowOf(fx, a.r.ownerId)?.household_id === a.r.hid && rowOf(fx, b.r.ownerId)?.household_id === b.r.hid && rowOf(fx, c.ownerId)?.purpose === "credential-change" && cs.code, "4부 세 사람의 줄(가계부 둘·계정 하나)");
  // V22.9.154 통합: 본인 확인 줄은 화면 기억 줄 둘(cursor:v1·home-layout:v1)과 한 번의 DELETE(PostgREST or 식)로 지운다 — 따로 지우면 호출이 늘어
  // 방 6개에 이어진 가계부를 지우지 못했다(validate-data-fixes-v22976 G-2). 지운 가계부의 줄만 지우고 다른 가계부의 같은 꼴 줄은 그대로인지 본다.
  const memoKeys = (hid) => [`cursor:v1:${hid}:user-a`, `home-layout:v1:${hid}:user-a`];
  for (const key of [...memoKeys(a.r.hid), ...memoKeys(b.r.hid)]) fx.db.accountbook_settings.push({ key, value: "x", updated_at: new Date(realNow()).toISOString() });
  const hasKey = (k) => fx.db.accountbook_settings.some((row) => row.key === k);
  // Codex 재검토(P2 — #8 고침이 만든 새 결함): 실제 LIKE 에서 _ 는 아무 한 글자다(픽스처도 이제 그렇게 읽는다). 열쇠 머리·값의 칸 이름 household_id 의 _ 자리만
  // 다른 줄은 본인 확인 줄이 아니니 지우지 않는다.
  const lookalikeValue = (field) => JSON.stringify({ v: 1, user_id: "lookalike-user", [field]: a.r.hid, nonce: "n" });
  const lookalikes = [
    { key: "room-reauth-v229154:lookalike-a", value: lookalikeValue("household_id") },
    { key: "roomXreauthXv229154:lookalike-b", value: lookalikeValue("household_id") },
    { key: "room_reauth_v229154:lookalike-c", value: lookalikeValue("household-id") },
    { key: "room_reauth_v229154:lookalike-d", value: lookalikeValue("householdXid") },
  ];
  for (const row of lookalikes) fx.db.accountbook_settings.push({ ...row, updated_at: new Date(realNow()).toISOString() });
  const logic = roomReauth.roomReauthHouseholdRowsLogicV229154(a.r.hid);
  ok(decodeURIComponent(logic) === `and(key.like."room\\\\_reauth\\\\_v229154:%",value.like."%\\"household\\\\_id\\":\\"${a.r.hid}\\"%")` && roomReauth.roomReauthHouseholdRowsLogicV229154("bad id!") === "", `4부 삭제 조건: 큰따옴표 값의 와일드카드는 %, _ 는 \\_(따옴표 안에서 \\\\_) — 꼴(논리식 한 조각, 틀린 번호면 '')은 그대로 (${decodeURIComponent(logic).slice(0, 90)})`);
  await runtime.purgeHouseholdData(fx.env, a.r.hid);
  ok(memoKeys(a.r.hid).every((k) => !hasKey(k)) && memoKeys(b.r.hid).every(hasKey), "4부 화면 기억 줄 둘도 같은 DELETE 로 — 지운 가계부의 것만 지워지고 다른 가계부의 것은 그대로");
  ok(!fx.db.households.some((h) => h.id === a.r.hid) && !rowOf(fx, a.r.ownerId) && rowOf(fx, b.r.ownerId)?.household_id === b.r.hid && rowOf(fx, c.ownerId)?.purpose === "credential-change", "4부 가계부를 지우면 그 가계부를 가리키는 줄만 지운다(다른 가계부·계정 줄은 그대로)");
  ok(lookalikes.every((row) => hasKey(row.key)), `4부 열쇠 머리·칸 이름의 _ 자리만 다른 줄은 가계부 삭제가 지우지 않는다(LIKE 의 _ 를 글자 그대로) (${lookalikes.filter((row) => !hasKey(row.key)).map((row) => row.key).join(", ") || "모두 남음"})`);
  // 시작할 때 오래된 줄(마지막으로 바뀐 지 20분이 지난 줄)을 지운다. 바뀐 시각이 없는 줄·20분이 안 된 줄·다른 열쇠는 그대로다.
  const stamp = (msAgo) => new Date(realNow() - msAgo).toISOString();
  const staleValue = JSON.stringify({ v: 1, user_id: "stale-user", purpose: "credential-change", household_id: "", return_to: "/my/households", nonce: "n", code_mac: "m", browser_hash: "h", expires_at: realNow() - 15 * 60 * 1000, wrong: 0, confirmed_at: 0 });
  fx.db.accountbook_settings.push(
    { key: "room_reauth_v229154:stale-user", value: staleValue, updated_at: stamp(25 * 60 * 1000) },
    { key: "room_reauth_v229154:fresh-user", value: staleValue, updated_at: stamp(5 * 60 * 1000) },
    { key: "room_reauth_v229154:nostamp-user", value: staleValue },
    { key: "room_reauth_note_v229154:other", value: "x", updated_at: stamp(60 * 60 * 1000) },
    // _ 자리만 다른 오래된 열쇠 — 실제 LIKE 에서 이스케이프하지 않은 _ 는 여기에도 맞는다.
    { key: "room-reauth-v229154:stale-lookalike", value: staleValue, updated_at: stamp(25 * 60 * 1000) },
    { key: "roomXreauthXv229154:stale-lookalike", value: staleValue, updated_at: stamp(25 * 60 * 1000) },
  );
  const has = (k) => fx.db.accountbook_settings.some((row) => row.key === k);
  const sweeps = [];
  const watch = intercept(async ({ url, method }) => { if (method === "DELETE" && url.pathname.endsWith("/accountbook_settings") && url.searchParams.has("updated_at")) sweeps.push(url.searchParams.get("key")); return null; });
  try { await startFrom(fx, b.jar, b.manage.html); } finally { watch(); }
  ok(!has("room_reauth_v229154:stale-user") && has("room_reauth_v229154:fresh-user") && has("room_reauth_v229154:nostamp-user") && has("room_reauth_note_v229154:other") && rowOf(fx, b.r.ownerId)?.household_id === b.r.hid, "4부 시작은 오래된 줄만 지운다(새 줄·바뀐 시각 없는 줄·다른 열쇠·방금 쓴 줄은 그대로)");
  // 꼴(보낸 조건 글)과 동작(실제로 남는 줄)을 따로 본다 — 동작 단언은 픽스처가 _ 를 SQL 뜻으로 읽을 때만 결함을 잡는다(예전 픽스처는 _ 를 글자 그대로 읽었다).
  ok(sweeps.length === 1 && sweeps[0] === "like.room\\_reauth\\_v229154:*", `4부 묵은 줄 정리의 조건 글은 _ 를 \\_ 로 보낸다 (${sweeps.join(" | ")})`);
  ok(has("room-reauth-v229154:stale-lookalike") && has("roomXreauthXv229154:stale-lookalike"), "4부 묵은 줄 정리는 _ 자리만 다른 오래된 열쇠를 지우지 않는다(LIKE 의 _ 를 글자 그대로)");
});

// ─── 5부. 명령 꼴은 기록이 되지 않고, 다른 꼴은 예전 길 ─────────────────────────────────────
await scene("5부 기록 아님", async (fx) => {
  const r = await makeRoom(fx, "norecord");
  const before = txSnapshot(fx);
  const beforeCount = txCount(fx);
  const cases = [
    ["1:1", "본인확인 123456", { user: r.dm }], ["1:1 띄어 씀", "본인 확인 123456", { user: r.dm }], ["1:1 붙여 씀", "본인확인123456", { user: r.dm }],
    ["1:1 @ 붙임", "@말해가계부 본인확인 123456", { user: r.dm }], ["1:1 전각 숫자", "본인확인 １２３４５６", { user: r.dm }],
    ["방 @ 붙임", "@말해가계부 본인확인 123456", { user: r.owner, room: r.room }], ["방 @ 안 붙임", "본인확인 123456", { user: r.member, room: r.room }],
    ["방 띄어 씀", "@말해가계부 본인 확인 123456", { user: r.member, room: r.room }],
  ];
  for (const [label, text, who] of cases) {
    const reply = await say(fx, text, who);
    ok(isNoPending(reply.text), `5부 ${label} ‘${text}’ → 본인 확인 답(줄 없음) (${short(reply.text)})`);
  }
  ok(txCount(fx) === beforeCount && !savedSince(fx, before, "123456"), `5부 명령 꼴은 어느 말도 기록으로 저장되지 않았다 (${beforeCount} → ${txCount(fx)})`);
  // Codex 처음 검토(P1): 말 전체가 명령 꼴이 아니면 명령으로 읽지 않는다 — 지출 문장은 예전처럼 기록된다.
  for (const [label, text, amount] of [["지출 문장", "본인확인 수수료 120000 카드", 120000], ["방 지출 문장", "@말해가계부 본인확인 수수료 130000 카드", 130000]]) {
    const snapshot = txSnapshot(fx);
    const who = label.startsWith("방") ? { user: r.member, room: r.room } : { user: r.dm };
    const reply = await say(fx, text, who);
    ok(!isReauthReply(reply.text) && fx.db.transactions.some((row) => !snapshot.has(row) && Number(row.amount) === amount), `5부 ${label} ‘${text}’ 은 명령이 아니라 예전처럼 기록된다 (${short(reply.text, 80)})`);
  }
  // V22.9.181 R1(A1-04): ‘본인확인’ 바로 뒤에 여섯 자리가 오면 다른 말이 붙어 있어도(‘기록’ 머리·뒤의 ‘카드’) 그 번호를 금액으로 기록하지 않는다. 본인 확인으로 처리하지도 않고
  // 보내는 법만 알린다(번호는 답에 되풀이하지 않는다).
  for (const [label, text, who] of [["‘기록’ 머리", "기록 본인확인 123456", { user: r.dm }], ["방 뒤에 붙은 말", "@말해가계부 본인확인 123456 카드", { user: r.member, room: r.room }]]) {
    const count = txCount(fx), reply = await say(fx, text, who);
    ok(!isReauthReply(reply.text) && txCount(fx) === count && reply.text.startsWith("본인 확인 번호를 기록으로 저장하지 않았어요.") && !reply.raw.includes("123456"), `5부 ${label} ‘${text}’ 은 기록도 확인도 하지 않고 보내는 법을 알린다 (${short(reply.text, 80)})`);
  }
  const record = await say(fx, "본인확인서 발급 5000원", { user: r.dm });
  ok(!isReauthReply(record.text) && fx.db.transactions.some((row) => Number(row.amount) === 5000), "5부 ‘본인확인서 발급 5000원’ 은 예전처럼 기록이다(명령 꼴이 아님)");
  // Codex 재검토(P2 — #12 덜 고침): 봇 호칭이 아닌 @이름이 앞에 붙은 말은 명령이 아니다 — 본인 확인 답이 아니라 예전 길. 진짜 번호가 기다리는 줄이 있어도
  // 그 말로 확인되지 않는다.
  const g = await beginDelete(fx, "foreign-mention");
  for (const [label, text, who] of [["방 @가맹점", `@가맹점 본인확인 ${g.s.code}`, { user: g.r.owner, room: g.r.room }], ["방 봇 뒤 @가맹점", `@말해가계부 @가맹점 본인확인 ${g.s.code}`, { user: g.r.owner, room: g.r.room }], ["1:1 @가맹점", `@가맹점 본인확인 ${g.s.code}`, { user: g.r.dm }]]) {
    const reply = await say(fx, text, who);
    ok(!isReauthReply(reply.text) && rowOf(fx, g.r.ownerId)?.confirmed_at === 0, `5부 ${label} ‘${text.replace(g.s.code, "<번호>")}’ 은 본인 확인 명령이 아니다(예전 길·확인 안 됨) (${short(reply.text, 60).replace(g.s.code, "<번호>")})`);
  }
  const real = await say(fx, `@말해가계부 본인확인 ${g.s.code}`, { user: g.r.owner, room: g.r.room });
  ok(real.text === OK_DELETE, `5부 봇 호칭만 붙인 같은 번호는 그대로 확인된다 (${short(real.text, 40)})`);
  // 정책(Codex 처음 검토 P2 — 계정 소지 확인): 같은 카카오톡 계정이면 번호를 받은 방이 아닌 다른 방에서 보내도 확인된다.
  const d = await beginDelete(fx, "other-room");
  const elsewhere = await say(fx, `@말해가계부 본인확인 ${d.s.code}`, { user: d.r.owner, room: key("other-room-elsewhere") });
  ok(elsewhere.text === OK_DELETE && rowOf(fx, d.r.ownerId)?.confirmed_at > 0, `5부 같은 계정이 다른 방에서 보내도 확인된다(계정 기준 — 안내도 그렇게 적는다) (${short(elsewhere.text)})`);
});

// ─── 6부. ‘웹 연결 코드’ 별칭·승인 대기 문구·지운 방의 옛 단추 ─────────────────────────────
await scene("6부 웹 연결 코드", async (fx) => {
  const r = await makeRoom(fx, "alias");
  const codeOf = (text) => (String(text).match(/\b([A-Z0-9]{8}(?:-[A-Z0-9]{8}){3})\b/) || [])[1] || "";
  const base = await say(fx, "웹 가계부 열기", { user: r.dm });
  ok(codeOf(base.text), `6부 기준: 1:1 ‘웹 가계부 열기’ 는 웹 연결 코드를 준다 (${short(base.text)})`);
  for (const text of ["웹 연결 코드", "웹연결코드", "연결 코드", "연결코드"]) {
    const reply = await say(fx, text, { user: r.dm });
    ok(codeOf(reply.text) && reply.text.replace(codeOf(reply.text), "") === base.text.replace(codeOf(base.text), ""), `6부 1:1 ‘${text}’ 도 같은 답(코드 발급) (${short(reply.text)})`);
  }
  const roomBase = await say(fx, "@말해가계부 웹 가계부 열기", { user: r.member, room: r.room });
  const roomLink = (raw) => (raw.match(/https:\/\/malhaebook\.com\/my\?room=[0-9a-f-]+/) || [])[0] || "";
  ok(roomLink(roomBase.raw), "6부 기준: 방 ‘웹 가계부 열기’ 는 웹 가계부 단추");
  for (const text of ["@말해가계부 웹 연결 코드", "@말해가계부 연결코드"]) {
    const reply = await say(fx, text, { user: r.member, room: r.room });
    ok(roomLink(reply.raw) === roomLink(roomBase.raw) && reply.text === roomBase.text, `6부 방 ‘${text}’ 도 방의 웹 가계부 단추 (${short(reply.text)})`);
  }
});
await scene("6부 승인 대기", async (fx) => {
  const pending = usersHouseholds.roleBlockedMessage("pending", "우리집 생활비");
  const blocked = usersHouseholds.roleBlockedMessage("blocked", "우리집 생활비");
  ok(!pending.includes("/households") && pending.endsWith("가계부 소유자나 관리자가 웹 가계부의 ‘참여자·초대’ 화면에서 승인하면 기록할 수 있어요."), `6부 승인 대기 문구 (${short(pending, 200)})`);
  ok(!blocked.includes("/households") && blocked.endsWith("가계부 소유자나 관리자에게 웹 가계부의 ‘참여자·초대’ 화면에서 내 권한을 바꿔 달라고 요청해 주세요."), `6부 이용 제한 문구 (${short(blocked, 200)})`);
  const outsider = key("pending-outsider");
  const join = await say(fx, "가계부 참여 HOME2265", { user: outsider });
  ok(join.text.startsWith("🕒 아직 승인 대기 중입니다.\n가계부: 우리집 생활비") && join.text.includes("‘참여자·초대’") && !join.text.includes("/households"), `6부 초대코드로 참여한 사람의 답 (${short(join.text, 220)})`);
});
const NOTICE_DELETED = ["이 방의 가계부는 지워졌어요", "이 단톡방에서 쓰던 가계부는 삭제됐어요. 단톡방에서 @말해가계부 를 부르면 이 방에서 새로 시작할 수 있어요."];
const NOTICE_ROOM = ["이 방에서 가계부를 열 수 없어요", "이 단톡방에는 지금 이어진 가계부가 없어요. 쓰던 가계부가 삭제됐거나 이 방과의 연결이 해제됐어요. 단톡방에서 @말해가계부 를 부르면 이 방에서 새로 시작할 수 있어요."];
const NOTICE_ACCOUNT = ["이 링크로 가계부를 열 수 없어요", "지금 로그인한 계정으로는 이 링크의 가계부를 열 수 없어요."];
const showsNotice = (x, [title, text]) => x.last.status === 200 && titleOf(x.last.html) === title && x.last.html.includes(text) && x.first.status === 303 && x.first.location.startsWith("/my?room_gone=");
// Codex 재검토(P1 — #20 고침이 만든 새 결함): 로그인 전 PC 의 방 표식(room=<번호>, 서명 없음)은 그 번호의 가계부가 있든 없든 같은 답이어야 한다 — 앞 고침은
// 없는 가계부면 안내, 있으면 로그인이라 번호 하나로 가계부가 있는지 알 수 있었다. 답을 번호만 가린 꼴로 견준다(상태·넘길 곳·쿠키 이름·본문).
// 가계부 표(households)를 읽지도 않는다.
const anonymousShape = (res, hid) => JSON.stringify({ status: res.status, location: res.location.split(hid).join("<번호>"), cookies: res.cookies.map((line) => line.split("=")[0]).sort(), html: res.html.split(hid).join("<번호>") });
async function anonymousRoomEntry(fx, hid) {
  let householdReads = 0;
  const restore = intercept(async ({ url }) => { if (url.pathname.endsWith("/rest/v1/households")) householdReads += 1; return null; });
  try { const res = await http(fx, "GET", `/my?room=${hid}`, { ua: PC }); return { res, householdReads, shape: anonymousShape(res, hid) }; } finally { restore(); }
}
await scene("6부 지운 방", async (fx) => {
  fx.env.ENTRY_PROGRESS_DISABLED = "1";
  const r = await makeRoom(fx, "deleted");
  const button = `/my?room=${r.hid}&botUserKey=${r.owner}&botGroupKey=${r.room}`;
  const oldJar = await openFromRoom(fx, r.room, r.owner);
  ok(sessionUserOf(oldJar) === r.ownerId, "6부 지우기 전 방 단추로 연 브라우저(옛 세션)");
  await runtime.purgeHouseholdData(fx.env, r.hid);
  const marker = fx.db.accountbook_settings.some((row) => row.key.startsWith("kakao_group_first_retired_v22931:"));
  ok(!fx.db.households.some((h) => h.id === r.hid) && marker, "6부 관리자 삭제 뒤 가계부는 없고 방의 은퇴 표식이 있다");
  for (const [where, ua] of [["카카오톡 안", INAPP], ["PC", PC]]) {
    for (const [label, source] of [["옛 세션 있음", oldJar], ["쿠키 없음", new Map()]]) {
      const jar = new Map(source);
      const hadSession = jar.has("ab_user");
      const x = await follow(fx, button, jar, ua);
      ok(x.first.status === 303 && x.first.location.startsWith("/my?room_gone=") && !/botUserKey|botGroupKey|room=/.test(x.first.location.replace("room_gone=", "")), `6부 ${where} · ${label}: 안내 주소로(카카오 값·가계부 번호 없음) (${x.first.location.slice(0, 40)})`);
      // 단추의 방 표식(room)이 가리킨 가계부가 없음을 확인했으니 ‘지워졌어요’.
      ok(showsNotice(x, NOTICE_DELETED) && !x.last.html.includes(r.hid) && !x.last.html.includes(r.name), `6부 ${where} · ${label}: ‘이 방의 가계부는 지워졌어요’ 로 끝난다 (${x.hops})`);
      ok(hadSession || !jar.has("ab_user"), `6부 ${where} · ${label}: 세션을 새로 주지 않는다`);
    }
  }
  // Codex 처음 검토(P2): 방 표식이 없는 옛 단추는 지웠는지 연결을 끊었는지 모른다 — 확인한 사실(이 방에 이어진 가계부가 없음)만.
  const keysOnly = await follow(fx, `/my?botUserKey=${r.owner}&botGroupKey=${r.room}`, new Map(), INAPP);
  ok(showsNotice(keysOnly, NOTICE_ROOM) && !keysOnly.last.html.includes("지워졌어요"), `6부 표식 없는 옛 단추: ‘이 방에서 가계부를 열 수 없어요’ (${keysOnly.hops})`);
  // Codex 처음 검토(P2): PC 에서 방 표식(room)만 온 옛 단추 — 옛 세션이면 이 계정으로 열 수 없다는 안내.
  const pcSession = await follow(fx, `/my?room=${r.hid}`, new Map(oldJar), PC);
  ok(showsNotice(pcSession, NOTICE_ACCOUNT) && pcSession.last.html.includes('href="/my">내 가계부 열기</a>'), `6부 PC 표식만 · 옛 세션: ‘이 링크로 가계부를 열 수 없어요’(이 계정으로) (${pcSession.hops})`);
  // Codex 재검토(P1): 쿠키가 없으면(로그인 전) 지운 가계부·있는 가계부(다른 방)·없는 번호 모두 같은 답(로그인 화면 — 돌아올 주소에 표식만)이고 가계부를 읽지 않는다.
  const live = await makeRoom(fx, "deleted-neighbor");
  const randomHid = "0f1e2d3c-4b5a-4968-8776-655443322110";
  const anonDeleted = await anonymousRoomEntry(fx, r.hid);
  const anonLive = await anonymousRoomEntry(fx, live.hid);
  const anonRandom = await anonymousRoomEntry(fx, randomHid);
  ok(fx.db.households.some((h) => h.id === live.hid) && !fx.db.households.some((h) => h.id === randomHid) && anonDeleted.shape === anonLive.shape && anonLive.shape === anonRandom.shape, `6부 PC 표식만 · 쿠키 없음: 지운 가계부·있는 가계부·없는 번호의 답이 같다 (${anonDeleted.res.status} ${anonDeleted.res.location.split(r.hid).join("<번호>").slice(0, 70)})`);
  ok(anonDeleted.res.status === 303 && !anonDeleted.res.location.startsWith("/my?room_gone=") && anonDeleted.res.location.includes("return_to=") && [anonDeleted, anonLive, anonRandom].every((x) => x.householdReads === 0), `6부 PC 표식만 · 쿠키 없음: 안내가 아니라 로그인 화면이고 가계부를 읽지 않는다 (읽기 ${[anonDeleted, anonLive, anonRandom].map((x) => x.householdReads).join("·")})`);
  const pcNoCookie = await follow(fx, `/my?room=${r.hid}`, new Map(), PC);
  ok(pcNoCookie.last.status === 200 && !pcNoCookie.hops.includes("room_gone") && !pcNoCookie.last.html.includes("지워졌어요") && !pcNoCookie.last.html.includes("이 링크로 가계부를 열 수 없어요"), `6부 PC 표식만 · 쿠키 없음: 따라가도 안내가 아니라 로그인 화면으로 끝난다 (${pcNoCookie.hops})`);
  // Codex 재검토(P2): 은퇴한 방의 카카오 값에 그 방과 관계없는 번호를 붙여도 ‘지워졌어요’ 와 ‘열 수 없어요’ 가 갈리지 않는다 — ‘지워졌어요’ 는 그 방이 만든
  // 가계부(방의 첫 기록 완료 표식이 가리키는 번호)일 때만이고, 그 밖의 번호는 가계부를 읽지 않고 ‘이 방에서 가계부를 열 수 없어요’ 다.
  for (const [label, hid] of [["없는 번호", randomHid], ["다른 방의 있는 가계부", live.hid]]) {
    let householdReads = 0;
    const restore = intercept(async ({ url }) => { if (url.pathname.endsWith("/rest/v1/households")) householdReads += 1; return null; });
    let x;
    try { x = await follow(fx, `/my?room=${hid}&botUserKey=${r.owner}&botGroupKey=${r.room}`, new Map(), INAPP); } finally { restore(); }
    ok(showsNotice(x, NOTICE_ROOM) && !x.last.html.includes("지워졌어요") && householdReads === 0, `6부 은퇴한 방 + ${label}: ‘이 방에서 가계부를 열 수 없어요’ 이고 가계부를 읽지 않는다 (${x.hops} · 읽기 ${householdReads})`);
  }
  // 서명 표에는 정한 값만 실린다 — 서명 없는 값(room)은 안내 종류를 바꾸지 못한다.
  const own = await follow(fx, button, new Map(), INAPP);
  const tokenKind = (loc) => { const token = new URL(loc, BASE).searchParams.get("room_gone") || ""; try { return JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).k || ""; } catch (_) { return ""; } };
  ok(tokenKind(own.first.location) === "deleted" && showsNotice(own, NOTICE_DELETED), `6부 그 방이 만든 가계부의 번호면 ‘지워졌어요’(서명 표의 값 deleted) (${tokenKind(own.first.location)})`);
  const tampered = await http(fx, "GET", "/my?room_gone=abc.def", { ua: PC });
  ok(tampered.status === 303 && tampered.location === "/my", `6부 서명이 틀린 안내 주소는 /my 로 (${tampered.location})`);
  const never = key("never-room");
  const fresh = await http(fx, "GET", `/my?botUserKey=${r.member}&botGroupKey=${never}`, { ua: PC });
  ok(fresh.status === 303 && fresh.location === "/my", `6부 가계부가 이어진 적 없는 방(표식 없음)은 예전처럼 값을 뺀 주소로 (${fresh.location})`);
});
await scene("6부 연결 끊은 방", async (fx) => {
  fx.env.ENTRY_PROGRESS_DISABLED = "1";
  const u = await makeRoom(fx, "unlinked");
  await groupLinks.removeKakaoGroupLink(fx.env, u.room);
  ok(fx.db.households.some((h) => h.id === u.hid) && fx.db.accountbook_settings.some((row) => row.key.startsWith("kakao_group_first_retired_v22931:")), "6부 연결만 끊은 방: 가계부는 그대로, 방의 은퇴 표식은 있다");
  // 은퇴 표식은 지움과 연결 끊기가 함께 쓴다 — 가계부가 있으면 ‘지워졌어요’ 라고 하지 않는다(Codex 처음 검토 P2).
  const x = await follow(fx, `/my?room=${u.hid}&botUserKey=${u.owner}&botGroupKey=${u.room}`, new Map(), INAPP);
  ok(showsNotice(x, NOTICE_ROOM) && !x.last.html.includes("지워졌어요"), `6부 연결만 끊은 방의 옛 단추: ‘이 방에서 가계부를 열 수 없어요’ (${x.hops})`);
  // 로그인한 다른 사람(구성원 아님)이 PC 에서 방 표식 링크를 열면 이 계정으로 열 수 없다는 안내(예전: 말없이 그 사람의 가계부로).
  const other = await makeRoom(fx, "unlinked-other");
  const ojar = await openFromRoom(fx, other.room, other.owner);
  const o = await follow(fx, `/my?room=${u.hid}`, ojar, PC);
  ok(showsNotice(o, NOTICE_ACCOUNT), `6부 PC 표식만 · 구성원 아닌 세션: 이 계정으로 열 수 없다는 안내 (${o.hops})`);
  // 가계부가 있는데 쿠키가 없으면(누군지 모름) 예전처럼 로그인으로 간다. 구성원 세션은 예전처럼 그 가계부로 열린다.
  const n = await http(fx, "GET", `/my?room=${u.hid}`, { ua: PC });
  ok(n.status === 303 && !n.location.startsWith("/my?room_gone=") && n.location.includes("return_to="), `6부 PC 표식만 · 쿠키 없음 · 가계부 있음: 예전처럼 로그인 화면 (${n.location.slice(0, 60)})`);
  const mine = await http(fx, "GET", `/my?room=${u.hid}`, { cookie: await fx.cookieFor(u.memberId), ua: PC });
  ok(mine.status === 303 && mine.location === `/app?household_id=${u.hid}`, `6부 PC 표식만 · 구성원 세션: 예전처럼 그 가계부로 (${mine.location})`);
  // 승인 대기 구성원은 예전처럼 /my 의 상태 화면이다(안내로 보내지 않는다).
  const seat = fx.db.household_members.find((m) => m.household_id === u.hid && String(m.user_id) === u.memberId);
  fx.db.household_members.push({ ...seat, id: `pending-${u.dmId}`, user_id: u.dmId, role: "pending" });
  const waiting = await http(fx, "GET", `/my?room=${u.hid}`, { cookie: await fx.cookieFor(u.dmId), ua: PC });
  ok(waiting.status === 303 && waiting.location === "/my", `6부 PC 표식만 · 승인 대기 세션: 예전처럼 /my (${waiting.location})`);
});

// 사건 기록에서 번호가 새어 나갈 수 있는 칸(runtime/ops-telemetry.js 가 남기는 칸 가운데 말·글이 들어가는 것). 시각·버전·지연 같은 칸과 서버가 만든 요청 번호는
// 보지 않는다. 칸 안의 UUID 모양(스킬 상세의 맨 앞 ‘request_id=<UUID>; ’ 등 서버가 만든 번호)은 가린 뒤 찾는다.
const LEAK_FIELDS_V229154 = {
  __AB_NLU_RUNTIME_EVENTS: (e) => [e.sample, e.sample_hash, e.reason, e.block, e.intent],
  __AB_SKILL_EVENTS: (e) => [e.utterance, e.detail, e.kind],
  __AB_DUPLICATE_EVENTS: (e) => [e.detail, e.source, e.transaction_date, e.amount],
  __AB_OPS_EVENTS: (e) => [e.detail, e.label, e.path, e.kind],
};
const UUID_ANYWHERE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const snapshotStores = () => Object.fromEntries(Object.keys(LEAK_FIELDS_V229154).map((name) => [name, Array.isArray(globalThis[name]) ? globalThis[name].slice() : []]));
function findLeaks(stores, codes, fingerprints) {
  const found = [];
  for (const [name, events] of Object.entries(stores)) {
    for (const event of events || []) {
      for (const field of LEAK_FIELDS_V229154[name](event || {})) {
        const text = String(field ?? "").replace(UUID_ANYWHERE, "<uuid>");
        const hit = codes.find((code) => code && text.includes(code)) || fingerprints.find((fp) => fp && text.includes(fp));
        if (hit) found.push(`${name}:${hit}`);
      }
    }
  }
  return found;
}

// ─── 7부. 되풀이 막기·늦은 답·관제에 번호가 남지 않는다 · 식별 링크 표는 화면마다 한 번 ─────────
await scene("7부 관제", async (fx) => {
  fx.env.NLU_PERSIST_FAILURE_SAMPLES = "1"; // 실패 사례 저장을 켠 가장 나쁜 경우로 본다.
  const { r, s } = await beginDelete(fx, "telemetry");
  // 늦은 답 장면의 방도 먼저 만든다(만드는 기록 말이 사건 목록에 섞이지 않게 — 아래에서 목록을 비운다).
  const t = await beginDelete(fx, "telemetry-late");
  for (const name of ["__AB_NLU_RUNTIME_EVENTS", "__AB_SKILL_EVENTS", "__AB_DUPLICATE_EVENTS", "__AB_OPS_EVENTS"]) if (Array.isArray(globalThis[name])) globalThis[name].length = 0;
  const wrong = otherCode(s.code, 7);
  // 처리 중에 같은 말이 다시 온다(카카오의 재전송) — 공통 되풀이 막기 답은 보낸 말을 ‘별도 구매 추가 …’ 예시로 싣는다(Codex 처음 검토 P1).
  resetIsolateState();
  const text = `@말해가계부 본인확인 ${s.code}`;
  const twice = await Promise.all([sayRaw(fx, text, { user: r.owner, room: r.room }), sayRaw(fx, text, { user: r.owner, room: r.room })]);
  ok(twice.every((x) => !x.raw.includes(s.code)) && twice.some((x) => isText(x.text, BUSY_TEXT)) && twice.every((x) => x.text === OK_DELETE || isText(x.text, BUSY_TEXT)) && rowOf(fx, r.ownerId)?.confirmed_at > 0, `7부 같은 말이 처리 중 다시 오면 번호 없는 본인 확인 답 (${twice.map((x) => short(x.text, 40)).join(" / ")})`);
  await say(fx, `@말해가계부 본인확인 ${wrong}`, { user: r.owner, room: r.room });
  // 늦은 답(응답 예산 200ms, 저장소가 느림): 공통 늦은 답 대신 번호 없는 본인 확인 답. 처리는 답 뒤에 끝까지 간다.
  fx.env.KAKAO_RESPONSE_BUDGET_MS = "200";
  const slow = intercept(async ({ url }) => { if (url.pathname.startsWith("/rest/v1/")) await sleep(120); return null; });
  let late;
  try { resetIsolateState(); late = await sayRaw(fx, `@말해가계부 본인확인 ${t.s.code}`, { user: t.r.owner, room: t.r.room }); } finally { slow(); delete fx.env.KAKAO_RESPONSE_BUDGET_MS; }
  ok(isText(late.text, DEFERRED_TEXT) && !late.raw.includes(t.s.code) && rowOf(fx, t.r.ownerId)?.confirmed_at > 0, `7부 늦은 답은 번호 없는 본인 확인 답, 확인은 답 뒤에 끝난다 (${short(late.text, 60)})`);
  // 관제·중복 사건: 원문·지문 어디에도 번호가 없다 — 지문은 고정된 명령 이름(‘본인확인’)의 지문뿐이다(Codex 처음 검토 P2 — 100만 번호를 넣어 보면 번호가 나왔다).
  // Codex 재검토(검사): 사건 JSON 전체에서 여섯 글자를 찾으면 서버가 따로 만든 요청 번호(UUID)와 겹쳐 거짓 실패가 났다. 번호가 새어 나갈 수 있는 칸(말·표본·
  // 상세·지문·까닭·금액 등)만 보고, 그 칸 안의 서버가 만든 UUID(스킬 상세의 맨 앞 request_id 등)는 가린 뒤 찾는다.
  const codes = [s.code, wrong, t.s.code];
  const sentTexts = codes.flatMap((code) => [`@말해가계부 본인확인 ${code}`, `본인확인 ${code}`]);
  const fingerprints = sentTexts.map(fnvOf);
  const leaks = findLeaks(snapshotStores(), codes, fingerprints);
  ok(leaks.length === 0, `7부 관제·중복 사건의 말·표본·상세·지문 칸 어디에도 번호 원문·번호 문장의 지문이 없다 (${leaks.slice(0, 3).join(" | ") || "없음"})`);
  // 찾는 함수 자체 확인: 칸에 번호를 심으면 잡고, 서버 요청 번호(UUID) 안에서만 겹치는 여섯 글자는 잡지 않는다.
  const planted = findLeaks({ __AB_NLU_RUNTIME_EVENTS: [{ request_id: `0${s.code}0-0000-4000-8000-000000000000`, sample: `본인확인 ${s.code}`, sample_hash: "nlu_00000000" }] }, [s.code], []);
  const uuidOnly = findLeaks({ __AB_NLU_RUNTIME_EVENTS: [{ request_id: `0${s.code}0-0000-4000-8000-000000000000`, sample: "", sample_hash: "nlu_00000000" }], __AB_SKILL_EVENTS: [{ detail: `request_id=${s.code}00-0000-4000-8000-000000000000; kind=x` }] }, [s.code], []);
  ok(planted.length === 1 && uuidOnly.length === 0, `7부 번호 찾기: 표본 칸의 번호는 잡고(${planted.length}) 요청 번호 UUID 안의 여섯 글자는 잡지 않는다(${uuidOnly.length})`);
  const nlu = (globalThis.__AB_NLU_RUNTIME_EVENTS || []);
  const dup = (globalThis.__AB_DUPLICATE_EVENTS || []).filter((e) => e.kind === "kakao_repeat");
  ok(nlu.length >= 3 && nlu.every((e) => e.sample_hash === fnvOf("본인확인") && (!e.sample || e.sample === "본인확인")) && dup.length >= 1 && dup.every((e) => String(e.detail || "").includes(fnvOf("본인확인"))), `7부 NLU 사건·되풀이 사건의 지문은 고정된 이름의 것 (${nlu.length}·${dup.length} · ${nlu[0]?.sample_hash})`);
});
// Codex 처음 검토(P2): 화면 하나가 전역 식별 링크 표를 판정(비밀번호·카카오 로그인·카카오톡 본인 확인)마다 따로 읽었다 — 같은 요청 안에서는 한 번만.
await scene("7부 식별 표 읽기", async (fx) => {
  const counts = { now: 0 };
  const restore = intercept(async ({ url, method }) => {
    if (method === "GET" && url.pathname.endsWith("/accountbook_settings") && url.searchParams.get("key") === "eq.user_identity_links") counts.now += 1;
    return null;
  });
  try {
    for (const [label, path] of [["내 계정·보안", "/my/backup-login?return_to=%2Fmy%2Fhouseholds"], ["가계부 관리(삭제 칸)", `/my/households?month=${MONTH}&household_id=house-home&manage=house-home`], ["참여자(양도 칸)", `/my/members?household_id=house-home&month=${MONTH}`]]) {
      counts.now = 0;
      const view = await http(fx, "GET", path, { cookie: fx.cookie });
      ok(view.status === 200 && counts.now <= 1, `7부 ${label}: 식별 링크 표는 한 번까지 읽는다 (${counts.now}번)`);
    }
    // 채팅 키로 말하는 방 계정은 사용자 행만으로 정해져 표를 읽지 않는다(시작 단추가 있다).
    const r = await makeRoom(fx, "links-room");
    const jar = await openFromRoom(fx, r.room, r.owner);
    counts.now = 0;
    const manage = await http(fx, "GET", r.managePath, { cookie: jarStr(jar), ua: INAPP });
    ok(panelOf(manage.html).includes('action="/my/room-reauth/start"') && counts.now <= 1, `7부 방 계정의 삭제 칸: 식별 링크 표는 한 번까지 (${counts.now}번)`);
    // Codex 재검토(P2 — #19 덜 고침): 저장(POST /my/backup-login)의 오류 화면도 GET 처럼 한 번까지 — 비밀번호 유무와 화면의 계정 상태가 같은 읽기를 쓴다.
    // 입력 오류(이름 짧음·비밀번호 짧음·확인 다름)와 본인 확인 전 거절은 계정 상태를 그린 뒤 돌아간다.
    for (const [label, form] of [
      ["이름 짧음", { login_name: "a", access_code: "v154-pass-1", access_code_confirm: "v154-pass-1", return_to: "/my/households" }],
      ["확인 다름", { login_name: "v154links", access_code: "v154-pass-1", access_code_confirm: "v154-pass-2", return_to: "/my/households" }],
      ["본인 확인 전", { login_name: "v154links", access_code: "v154-pass-1", access_code_confirm: "v154-pass-1", current_password: "", return_to: "/my/households" }],
    ]) {
      for (const [who, cookie] of [["시험 계정", fx.cookie], ["방 계정", jarStr(jar)]]) {
        counts.now = 0;
        const saved = await http(fx, "POST", "/my/backup-login", { cookie, form, ua: who === "방 계정" ? INAPP : PC });
        ok(saved.status >= 400 && saved.html.includes("내 계정") && counts.now <= 1, `7부 저장 오류 화면(${label} · ${who}): 식별 링크 표는 한 번까지 (${saved.status} · ${counts.now}번)`);
      }
    }
  } finally { restore(); }
});

const failed = results.filter((r) => !r.ok);
// V229154_VERBOSE=1 이면 통과한 단언도 모두 적는다(증거용 — 잰 값이 이름에 들어 있다).
if (process.env.V229154_VERBOSE === "1") for (const r of results) console.log(`${r.ok ? "통과" : "실패"} · ${r.name}`);
for (const r of failed) console.log(`실패 · ${r.name}`);
assert.equal(failed.length, 0, `카카오톡 본인 확인 검사 실패 ${failed.length}건 / ${results.length}`);
console.log(`카카오톡 본인 확인(방에서 번호 보내기)·웹 연결 코드 별칭·승인 대기 문구·지운 방 안내 검사 통과 (${results.length} checks)`);
