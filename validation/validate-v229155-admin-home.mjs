// V22.9.155 관리 홈·기록 관리 검사.
//
// ── 무엇을 보나 ──
//  사용자 2026-12-04 “관리 홈이랑 기록 관리 개선해줘”. 관리자 로그인 뒤 첫 화면(/?legacy=1·/admin-view, 가계부를 고르지 않음)은 모든 가계부를 합친
//  옛 ‘통합 가계부’ 였고, 가계부를 고르지 않은 옛 탭(기록 관리 등)은 모든 가계부의 기록을 한 표에 놓고 일괄 수정·빠른 기록까지 열었다.
//   A 관리 홈   가계부 없음 + 탭 없음·overview·모르는 탭 = 관리 틀의 ‘관리 홈’ — 다섯 절 차례(자주 오는 문의·오늘·최근 만든 가계부·최근 처리 기록·운영) ·
//               옛 통합 화면 글·폼·사용자 앱 메뉴 없음 · 메뉴의 ‘관리 홈’ 이 지금 쪽 · 세션 없으면(사용자 세션만이어도) 로그인 · 오늘 수(한국 시간 0시
//               경계 앞뒤 픽스처, 시계를 0시 앞뒤로 옮긴 요청의 경계 값) · 못 세면 그 칸만 ‘확인 못 함’ · 최근 가계부 = /admin/households 첫 10줄과 같은
//               줄(만든 시각 → id 순, 새것부터) · 처리 기록은 가계부를 넘어 넣은 시각(updated_at) 순 10줄(키 순서와 다른 픽스처) · 관리 화면에서 한 이름
//               바꾸기가 맨 위 · 못 읽으면 알림 · DB 호출 수.
//   B 가계부 고르기  옛 탭 여덟(가계부 없음) — 제목(탭 이름)·안내·찾기 폼(숨은 for)·최근 10곳 링크(그 탭, month 는 꼴이 맞을 때만 이어 붙임) ·
//               기록 표·일괄·빠른 기록 폼 없음 · 메뉴의 지금 쪽 = 가계부를 고른 같은 탭과 같음 · 찾기 for(하나 → 그 탭, 여럿 → 결과 표 링크·사용자 결과는
//               그대로, 허용 밖 값은 무시, 채팅 키 든 주소는 그대로 막힘, 빈 찾기는 그 고르기로, 로그인 복귀 주소) · /admin/csv 가계부 없음(내보내지 않음).
//   C 가계부를 고른 옛 화면  가계부 select 없음·고정 머리(이름·종류·id 앞자리·‘가계부 상세’·‘다른 가계부’)·거르기 폼의 숨은 household_id · 탭 아홉 모두 ·
//               기록 관리의 접힌 두 패널(닫힘 — 빠른 기록·선택 기록 일괄) · 줄마다 수정·삭제와 표는 접기 밖 · 일괄 폼 household_id = 고른 가계부 ·
//               다른 가계부 기록이 섞인 일괄 거절(바뀜 없음) · 고른 가계부만의 일괄은 그대로 · 없는 가계부의 목록 링크(그 탭의 고르기·가계부 목록).
//   Codex 처음 검토 고침(V22.9.155 안에서):
//     A  처리 기록 읽기는 밑줄을 글자 그대로(\_) 찾고 키 꼴이 다른 줄은 그리지 않는다(비슷한 이름의 줄은 DB 조건에서 빠지고 열 줄이 그대로) · 안내 글은
//        소유자 조건·차례(넘겨받을 사람의 카드)·마지막 줄까지 차례대로, 사용자 화면에서 소유자만 영구 삭제·양도 칸을 본다 · 처리 기록 줄의 updated_at 은
//        쓰는 쪽이 보내지 않고 DB 기본값(넣은 시각)으로 채워진다(픽스처가 넣을 때 그 기본값을 흉내 — 넣은 뒤 고치지 않는다).
//     B  파일 화면 셋(백업·가져오기 이력·복구)도 가계부 없이 열면 그 화면의 가계부 고르기(찾기 for·최근 10곳 링크·메뉴 지금 쪽) · 가계부 없는 가져오기
//        이력 CSV 막기 · 세션이 끝난 뒤 보낸 찾기 POST 는 로그인 뒤 그 화면의 고르기로(찾던 글은 싣지 않음).
//     C  거르기 폼을 실제로 보내 같은 가계부·탭에 머무는지(예전에는 공개 첫 화면) · 주소 가계부 id 다듬기(빈칸·대문자 uuid) · 파일 탭의 두 번째 가계부
//        고르기 없음 · 고정 머리의 종류 = 상세와 같은 근거(이어진 단톡방) · 관리자 세션의 기록 하나 수정·삭제는 폼의 가계부 = 그 기록의 가계부일 때만 ·
//        고른 화면의 폼마다 household_id 는 하나.
//   Codex 재검토 고침(V22.9.155 안에서):
//     A  소유자 카드 = 상세의 고르기 목록 범위(앞 100명 가운데 관리자·구성원·조회 전용, 소유자가 둘 이상이면 지금 소유자들)·목록 밖은 회원 번호로·회원
//        번호 길의 거절 둘(차단·통합된 이전 계정) · 안내 글 끝 줄은 소유자에게 요청(대신 처리하겠다는 약속 없음).
//     C  관리자의 기록 하나 수정·삭제: 없는 기록과 다른 가계부의 기록이 같은 답(상태·복귀 주소·안내) · 거절 동안 저장소 쓰기 0 · 가계부 칸은 한 번만 정한다
//        (빈 값은 빼고 같은 값은 하나로 — [빈 값, A] = [A, 빈 값], 서로 다른 둘은 수정·삭제·빠른 기록·일괄 모두 거절) · 두 로그인(관리자+사용자)의 정상 폼은
//        그대로 · 고정 머리의 단톡방 대조는 하나를 찾으면 끝내고 두 번(200곳)까지만(옛 연결 5,000곳 픽스처 — 단톡방 또는 ‘종류 확인 못 함’, 기록 표 그대로,
//        DB 호출 수, 읽기 실패) · 파일 화면 셋·CSV 둘의 대문자 uuid · 파일 탭의 업로드 스크립트를 실제로 돌려 보낸 본문의 가계부.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 변이 시험(핵심 줄을 되돌리면 이 검사가 떨어지는지)은 판 폴더의 mutation/ 에 있다.
// 실행: node validation/validate-v229155-admin-home.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { createHash } from "node:crypto";
import vm from "node:vm";
import app from "../src/index.js";
import { BASE, ctx, failure, fixture, intercept, withClock } from "./lib-audit-v22934.mjs";
import { APP_VERSION } from "../src/modules/public/site-config.js";
import { kakaoGroupLinkItemSettingsKey, kakaoGroupLinksSettingsKey } from "../src/modules/kakao/group-links-first-record.js";

let checks = 0;
const failures = [];
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { ok(actual === expected, `${msg} (실제 ${JSON.stringify(actual)} · 기대 ${JSON.stringify(expected)})`); }
async function section(name, task) {
  try { await task(); } catch (error) { checks += 1; failures.push(`${name}: 예외 ${String(error?.stack || error).split("\n").slice(0, 3).join(" | ").slice(0, 500)}`); }
}
function resetIsolateState() {
  for (const name of ["__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_AUTH_WIDE_BLOCKED", "__AB_EFFECTIVE_USER_CACHE"]) globalThis[name]?.clear?.();
}
async function get(fx, path, cookie = "") {
  resetIsolateState();
  const response = await app.fetch(new Request(`${BASE}${path}`, { headers: { ...(cookie ? { cookie } : {}), accept: "text/html" } }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", type: response.headers.get("content-type") || "", text: await response.text() };
}
// POST. 관리 화면 POST 는 같은 출처 증거가 있어야 한다(V22.9.154) — 실제 폼처럼 Origin·Sec-Fetch-Site 를 보낸다. values 는 객체 또는 [이름, 값] 줄의 배열.
async function send(fx, path, values, cookie = "", { origin = BASE, site = "same-origin", headers = {} } = {}) {
  resetIsolateState();
  const h = { "content-type": "application/x-www-form-urlencoded", accept: "text/html", ...(cookie ? { cookie } : {}), ...(origin === null ? {} : { origin }), ...(site === null ? {} : { "sec-fetch-site": site }), ...headers };
  const response = await app.fetch(new Request(`${BASE}${path}`, { method: "POST", headers: h, body: new URLSearchParams(values).toString() }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", text: await response.text() };
}
// 넘김(303)을 끝까지(많아야 4번) GET 으로 따라간다.
async function follow(fx, first, cookie) {
  const hops = [];
  let current = first;
  for (let i = 0; i < 4 && current.status === 303 && current.location; i += 1) {
    hops.push(current.location);
    current = await get(fx, current.location, cookie);
  }
  return { ...current, hops };
}
// 요청 하나가 저장소(/rest/v1/)를 몇 번 부르는지(관리자 세션 확인 포함 — 운영의 요청당 상한 50 과 같은 셈)와 그 요청 줄.
async function counted(task) {
  const paths = [];
  const restore = intercept(({ url, method }) => { if (url.pathname.startsWith("/rest/v1/")) paths.push(`${method} ${url.pathname.replace("/rest/v1/", "")}${decodeURIComponent(url.search)}`); return null; });
  try { return { ...(await task()), calls: paths.length, paths }; } finally { restore(); }
}
// 조건에 맞는 저장소 요청만 실패로 바꾼다.
async function failing(match, task) {
  const restore = intercept(({ url, method }) => (url.pathname.startsWith("/rest/v1/") && match({ table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), method }) ? failure(503) : null));
  try { return await task(); } finally { restore(); }
}

const hex = (label) => createHash("sha256").update(label).digest("hex");
// 단톡방 첫 기록이 만드는 가계부 id 는 셋째 묶음이 5, 넷째 묶음이 8 로 시작한다(V22.9.154 검사와 같은 꼴). 나머지는 무작위 v4 꼴.
function uuidOf(label, kind = "web") {
  const h = hex(label).split("");
  h[12] = kind === "room" ? "5" : "4";
  h[16] = kind === "room" ? "8" : "a";
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}
const amp = (text) => String(text).replace(/&/g, "&amp;");
const mainOf = (html) => (String(html || "").match(/<main class="adcMain"[\s\S]*?<\/main>/) || [""])[0];
const between = (html, from, to = "") => {
  const text = String(html || "");
  const start = text.indexOf(from);
  if (start < 0) return "";
  const end = to ? text.indexOf(to, start + from.length) : -1;
  return text.slice(start, end < 0 ? undefined : end);
};
const tableOf = (html) => (String(html || "").match(/<table class="adcTable">[\s\S]*?<\/table>/) || [""])[0];
const rowsOf = (table) => [...String(table || "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1]).filter((row) => !row.includes("<th>"));
const firstHref = (row) => (String(row || "").match(/href="([^"]+)"/) || ["", ""])[1];
const textOf = (html) => String(html || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
// 폼 하나가 GET 으로 보낼 칸(브라우저와 같은 규칙의 간단한 흉내): 이름 있는 input(누르는 단추·파일 빼고, 체크 칸은 checked 만)과 select(selected, 없으면 첫 option).
const unamp = (text) => String(text || "").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function formParams(formHtml) {
  const params = new URLSearchParams();
  const attr = (attrs, name) => { const m = String(attrs).match(new RegExp(`\\b${name}="([^"]*)"`)); return m ? m[1] : null; };
  // input 과 select 를 문서 차례대로(select 만 닫는 태그까지 — input 뒤의 칸을 삼키지 않게 두 꼴을 나눠 적는다).
  for (const [tag, attrs, inner] of [...String(formHtml || "").matchAll(/<input\b([^>]*)>|<select\b([^>]*)>([\s\S]*?)<\/select>/g)].map((m) => (m[1] !== undefined ? ["input", m[1], ""] : ["select", m[2], m[3] || ""]))) {
    const name = attr(attrs, "name");
    if (!name || /\bdisabled\b/.test(attrs)) continue;
    if (tag === "input") {
      const type = (attr(attrs, "type") || "text").toLowerCase();
      if (["submit", "button", "reset", "file", "image"].includes(type)) continue;
      if ((type === "checkbox" || type === "radio") && !/\bchecked\b/.test(attrs)) continue;
      params.append(name, unamp(attr(attrs, "value") ?? (type === "checkbox" ? "on" : "")));
    } else {
      const options = [...inner.matchAll(/<option\b([^>]*)>([^<]*)/g)].map((m) => ({ value: unamp(attr(m[1], "value") ?? m[2]), selected: /\bselected\b/.test(m[1]) }));
      const chosen = options.find((option) => option.selected) || options[0];
      if (chosen) params.append(name, chosen.value);
    }
  }
  return params;
}
const currentNav = (html) => [...String(html || "").matchAll(/<a href="[^"]*" aria-current="page">([^<]+)<\/a>/g)].map((m) => m[1]);
const statOf = (html, key) => (String(html || "").match(new RegExp(`<div class="adhStat" data-adh-stat="${key}"><span>[^<]*</span><b[^>]*>([^<]*)</b></div>`)) || ["", "(없음)"])[1];
const kst = (iso) => new Date(Date.parse(iso) + 9 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ");
const SECRET_WORDS = ["SECRETUSERKEY123", "SECRETGROUPKEY456"];
const hasSecret = (text) => SECRET_WORDS.some((word) => String(text || "").includes(word));
// 사용자 앱 메뉴·아래 탭(관리 화면에 붙으면 안 된다 — V22.9.154 검사와 같은 표지).
const USER_NAV_PATTERNS = [/data-nav-scope="user"/, /id="abDesktopSidebar"/, /<nav class="[^"]*\babNavBottom\b/, /<div class="abNavMobileTop"/, /<aside[^>]*class="[^"]*\babLayoutNav\b/];

// 옛 탭 여덟과 고르기 화면 제목(= 옛 화면 탭 줄의 이름).
const TABS = [["transactions", "기록 관리"], ["calendar", "달력"], ["analysis", "분석"], ["cleanup", "정리"], ["import", "파일"], ["guide", "가이드"], ["premium", "스마트"], ["partners", "생활비 팁"]];
const LEAD = "어느 가계부를 볼지 먼저 고르세요. 모든 가계부를 한꺼번에 보거나 고치지 않아요.";
const CHOOSER_HINT = "가계부 상세의 ‘기록 관리’ 단추로도 들어올 수 있어요.";
// 옛 통합 화면(모든 가계부를 합친 표·분석·일괄 수정)의 표지.
const OLD_MARKERS = ["통합 가계부", "처음 시작하기", "현재 모든 가계부의 기록을 합쳐 보고 있습니다", "전체 가계부 보기", 'class="desktopLedger', 'action="/admin/bulk"', 'action="/admin/transactions"', '<select name="household_id"', 'class="ledgerTable"', 'id="quickAddSection"', 'id="bulkForm"'];
const oldFound = (html) => OLD_MARKERS.filter((marker) => String(html || "").includes(marker));
const LOG_LABELS = { rename: "이름 바꿈", owner: "소유자 바꿈", add: "회원 번호로 넣음", role: "역할 바꿈", remove: "내보냄", delete: "영구 삭제" };
const CSV_NOTICE = "기록 CSV 는 가계부를 하나 고른 뒤 받을 수 있어요. 모든 가계부의 기록을 한꺼번에 내보내지 않아요.";
// 가계부 칸에 서로 다른 값이 둘 이상 실린 쓰기의 안내(Codex 재검토 P2 — 수정·삭제·빠른 기록·일괄 같은 문장).
const MANY_ERR = "가계부가 둘 이상 실려 처리하지 않았습니다. 화면을 새로고침해 주세요.";
// 저장소 쓰기(GET·HEAD 가 아닌 /rest/v1/ 요청 — 기록·처리 기록·잠금 어느 것이든)를 센다(Codex 재검토 검사 지적 — 기록 표만 견주면 처리 기록만 쓰는
// 회귀를 놓친다).
async function writesDuring(task) {
  const writes = [];
  const restore = intercept(({ url, method }) => { if (url.pathname.startsWith("/rest/v1/") && method !== "GET" && method !== "HEAD") writes.push(`${method} ${url.pathname.replace("/rest/v1/", "")}`); return null; });
  try { return { ...(await task()), writes }; } finally { restore(); }
}
// 설정 표의 줄을 제자리에서 걸러 낸다(픽스처가 같은 배열을 계속 읽는다).
function keepSettings(db, keep) {
  const rows = db.accountbook_settings.filter(keep);
  db.accountbook_settings.length = 0;
  for (const row of rows) db.accountbook_settings.push(row);
}

// 가계부 13곳(픽스처의 기본 두 곳 2026-07-01 보다 뒤). 9·10 번째는 만든 시각이 같다(id 순으로 가른다). 끝 셋은 한국 시간 0시 경계 앞(어제 23:59:59)·
// 경계(오늘 0시)·오늘 11시.
const CREATED = [
  "2026-11-24T01:00:00.000Z", "2026-11-25T01:00:00.000Z", "2026-11-26T01:00:00.000Z", "2026-11-27T01:00:00.000Z", "2026-11-28T01:00:00.000Z",
  "2026-11-29T01:00:00.000Z", "2026-11-30T01:00:00.000Z", "2026-12-01T01:00:00.000Z", "2026-12-02T01:00:00.000Z", "2026-12-02T01:00:00.000Z",
  "2026-12-03T14:59:59.000Z", "2026-12-03T15:00:00.000Z", "2026-12-04T02:00:00.000Z",
];

await withClock("2026-12-04", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "admin-home-v229155";
  fx.env.ADMIN_SESSION_SECRET = "admin-home-session-v229155";
  const db = fx.db;
  const R = CREATED.map((createdAt, i) => {
    const kind = i % 3 === 0 ? "room" : "web";
    const id = uuidOf(`v155-hh-${i}`, kind);
    const owner = uuidOf(`v155-owner-${i}`);
    db.households.push({ id, name: i === 3 || i === 4 ? "같은 이름 모임" : `시험 가계부 ${i}`, invite_code: `V155${String(i).padStart(4, "0")}`, created_at: createdAt });
    db.users.push({ id: owner, kakao_user_key: `kakao_login:v155-${i}`, nickname: `주인${i}`, created_at: createdAt });
    db.household_members.push({ household_id: id, user_id: owner, role: "owner", created_at: createdAt });
    return { id, owner, createdAt };
  });
  // 오늘 가입했지만 가계부가 없는 사람(새 사용자 수와 새 가계부 수가 다르게) — 이름이 ‘같은 이름 모임’ 을 품어 찾기의 사용자 결과로도 쓴다.
  const LONE = uuidOf("v155-lone-user");
  db.users.push({ id: LONE, kakao_user_key: "kakao_login:v155-lone", nickname: "같은 이름 모임 총무", created_at: "2026-12-04T01:00:00.000Z" });
  db.household_members.push({ household_id: R[12].id, user_id: R[0].owner, role: "member", created_at: "2026-12-04T02:10:00.000Z" });
  // 처리 기록 12줄 — 가계부 셋(A·B·C)에 걸쳐 시각이 엇갈린다(키 순서로 읽으면 가계부별로 묶여 시각 순과 달라진다).
  const [HA, HB, HC] = [R[12].id, R[6].id, R[2].id];
  const LOGS = [
    [HA, "2026-12-01T01:00:00.000Z", "rename"], [HB, "2026-12-01T02:00:00.000Z", "owner", R[6].owner], [HA, "2026-12-01T03:00:00.000Z", "add", R[1].owner, "member"],
    [HB, "2026-12-01T04:00:00.000Z", "role", R[1].owner, "admin"], [HA, "2026-12-02T01:00:00.000Z", "remove", R[1].owner], [HC, "2026-12-02T02:00:00.000Z", "rename"],
    [HB, "2026-12-02T03:00:00.000Z", "rename"], [HA, "2026-12-03T01:00:00.000Z", "owner", R[0].owner], [HC, "2026-12-03T02:00:00.000Z", "add", R[3].owner, "member"],
    [HB, "2026-12-03T03:00:00.000Z", "rename"], [HA, "2026-12-03T04:00:00.000Z", "role", R[0].owner, "member"], [HC, "2026-12-03T05:00:00.000Z", "remove", R[3].owner],
  ].map(([hid, at, action, target, role], i) => ({ hid, at, action, target, role, key: `admin_log_v229154:${hid}:${at.replace(/[-:.TZ]/g, "").slice(0, 17)}-${hex(`v155-log-${i}`).slice(0, 8)}` }));
  for (const log of LOGS) {
    db.accountbook_settings.push({ key: log.key, value: JSON.stringify({ at: log.at, action: log.action, ...(log.target ? { target: log.target } : {}), ...(log.role ? { role: log.role } : {}) }), created_at: log.at, updated_at: log.at });
  }
  // 일괄 장면의 기록(관리자 일괄 처리는 uuid 꼴 id 만 읽는다 — fetchTransactionRowsByIds. 픽스처 기본 기록의 id 는 uuid 꼴이 아니라 늘 거절된다).
  const TX = ["home-1", "home-2", "home-3", "trip-1"].map((label) => uuidOf(`v155-tx-${label}`));
  for (const [i, id] of TX.entries()) {
    db.transactions.push({ id, household_id: i < 3 ? "house-home" : "house-trip", user_id: "user-bin", transaction_date: `2026-07-2${i}`, type: "expense", amount: 10000 + i, category: i < 3 ? "식비" : "여행", memo: `일괄 장면 ${i}`, payment_method: "카드", source: "web", raw_text: `일괄 장면 ${i}`, created_at: "2026-07-20T00:00:00.000Z" });
  }
  const ordered = () => db.households.slice().sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : a.created_at < b.created_at ? 1 : -1));
  const recentIds = () => ordered().slice(0, 10).map((h) => String(h.id));

  resetIsolateState();
  const loginResponse = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((loginResponse.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(A), "관리자 로그인 쿠키");
  eq(new URL(loginResponse.headers.get("location") || "/", BASE).pathname + new URL(loginResponse.headers.get("location") || "/", BASE).search, "/?legacy=1", "A 관리자 로그인 뒤 돌아갈 곳은 그대로 /?legacy=1(= 관리 홈)");
  const U = fx.cookie;

  // ── A 관리 홈 ─────────────────────────────────────────────────────────────
  await section("A 관리 홈 틀·다섯 절", async () => {
    for (const path of ["/?legacy=1", "/admin-view", "/?legacy=1&tab=overview", "/admin-view?tab=overview", "/?legacy=1&tab=nope", "/?legacy=1&month=2026-07&tab=__proto__"]) {
      const home = await get(fx, path, A);
      const main = mainOf(home.text);
      ok(home.status === 200 && home.text.includes("<title>관리 홈 · 관리</title>") && main.includes("<h1>관리 홈</h1>"), `A ${path} 는 관리 홈 (${home.status})`);
      const ids = ["adhFaqPanel", "adhToday", "adhRecent", "adhLogs", "adhOps"].map((id) => main.indexOf(`id="${id}"`));
      ok(ids.every((at) => at > 0) && ids.every((at, i) => i === 0 || at > ids[i - 1]), `A ${path} 다섯 절이 차례대로(자주 오는 문의·오늘·최근 만든 가계부·최근 처리 기록·운영) (${ids.join(",")})`);
      eq(oldFound(home.text).join(" | "), "", `A ${path} 옛 통합 화면의 글·폼·표가 없다`);
      eq(USER_NAV_PATTERNS.filter((pattern) => pattern.test(home.text)).map(String).join(" | "), "", `A ${path} 사용자 앱 메뉴·아래 탭이 없다`);
      eq(currentNav(home.text).join(","), "관리 홈", `A ${path} 메뉴의 ‘관리 홈’ 이 지금 쪽`);
      ok(home.text.includes('<aside id="adcNav"') && (home.text.match(/<form class="adcFind"/g) || []).length === 1, `A ${path} 관리 틀(왼쪽 관리 메뉴·맨 위 찾기 칸 하나)`);
      ok(!/무료/.test(main), `A ${path} 화면 글에 ‘무료’ 가 없다`);
    }
    const home = await get(fx, "/?legacy=1", A);
    const faq = between(home.text, 'id="adhFaqPanel"', 'id="adhToday"');
    for (const [id, title] of [["adhFaqDelete", "가계부를 지워 주세요"], ["adhFaqOwner", "소유자를 바꿔 주세요"], ["adhFaqSelf", "단톡방·오픈채팅 가계부를 직접 지우거나 넘기고 싶어요"], ["adhFaqRecords", "기록이 잘못 들어갔어요"]]) {
      const card = between(faq, `id="${id}"`, "</section>");
      ok(card.includes(`<h3>${title}</h3>`) && /<ol class="adhSteps"><li>/.test(card) && card.includes('href="/admin/find"'), `A 자주 오는 문의 카드 ‘${title}’ — 처리 순서와 찾기 링크`);
    }
    const del = textOf(between(faq, 'id="adhFaqDelete"', "</section>"));
    ok(["‘기록 CSV 받기’", "‘전체 백업(JSON) 받기’", "‘영구 삭제’"].every((word) => del.includes(word)) && del.indexOf("백업") < del.indexOf("‘영구 삭제’"), "A 지우기 카드: 백업을 먼저 받고 영구 삭제(상세 화면의 단추 이름)");
    const owner = textOf(between(faq, 'id="adhFaqOwner"', "</section>"));
    ok(owner.includes("‘소유자 바꾸기’") && owner.includes("‘회원 번호로 사람 넣기’") && owner.includes("‘내 계정·보안’"), "A 소유자 카드: 소유자 바꾸기·회원 번호로 사람 넣기(상세 화면의 절 이름)");
    // Codex 처음 검토(P2)·재검토(P2): 상세의 고르기 목록(admin-console-v229154.js ownerChoices) = 참여자 앞 100명 가운데 관리자·구성원·조회 전용, 소유자가
    // 둘 이상인 가계부면 따로 읽은 지금 소유자들도. 목록 밖 참여자(앞 100명 밖·승인 대기)와 참여하지 않은 사람은 회원 번호로, 차단된 사람·통합된 이전
    // 계정은 회원 번호 길에서도 거절된다(그 길의 안내 글 admin_member_blocked·admin_member_merged 와 같은 말).
    const ownerSteps = [...between(faq, 'id="adhFaqOwner"', "</section>").matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => unamp(m[1]));
    eq(ownerSteps.length, 4, "A 소유자 카드는 네 단계(상세 열기·목록에서 고르기·회원 번호로 넣기·회원 번호 길의 거절 둘)");
    const [, pick = "", byNumber = "", refused = ""] = ownerSteps;
    ok(pick.includes("‘소유자 바꾸기’ 목록에서 골라요") && pick.includes("앞 100명 가운데 관리자·구성원·조회 전용") && pick.includes("소유자가 둘 이상인 가계부면 지금 소유자들도 나와요") && pick.includes("고른 사람만 소유자로 남아요"), `A 소유자 카드 2 = 고르기 목록의 범위(앞 100명·고를 수 있는 역할·소유자가 둘 이상일 때) (${pick})`);
    ok(byNumber.includes("앞 100명 밖·승인 대기") && byNumber.includes("아직 참여하지 않은 사람") && byNumber.includes("‘회원 번호로 사람 넣기’"), `A 소유자 카드 3 = 목록 밖 참여자·참여하지 않은 사람은 회원 번호로 (${byNumber})`);
    ok(refused.includes("차단된 사람은 참여자 표에서 역할을 먼저 바꿔야") && refused.includes("통합된 이전 계정은 통합된 쪽 계정의 회원 번호로"), `A 소유자 카드 4 = 회원 번호 길에서도 거절되는 둘 (${refused})`);
    const script = textOf(between(faq, 'id="adhSelfScript"', "</div>"));
    ok(["‘@말해가계부 웹가계부’", "[웹 가계부 열기]", "‘가계부 영구 삭제’", "‘소유자 양도’", "‘카카오톡에서 본인 확인’", "‘@말해가계부 본인확인 123456’", "5분 안에"].every((word) => script.includes(word)), `A 직접 지우기·넘기기 안내 글: 웹 가계부 열기 → 본인 확인 → 방에 번호 → 5분 안에 (${script.slice(0, 80)})`);
    // Codex 처음 검토(P2): 낱말이 있는지만이 아니라 줄 차례와 소유자 조건을 본다 — 첫 줄 = 소유자만, 1~5 차례, 2 = 지우기 자리와 넘겨받을 사람의 카드,
    // 3 = 본인 확인 단추, 4 = 방에 번호, 5 = [보냈어요 — 확인] 뒤 5분 안에 이름 적어 삭제 또는 ‘소유자 양도’, 끝 줄 = 소유자가 아니면.
    const scriptRaw = (faq.match(/<div class="adhScript" id="adhSelfScript" tabindex="0">([\s\S]*?)<\/div>/) || ["", ""])[1].replace(/&amp;/g, "&");
    const lines = scriptRaw.split("\n");
    eq(lines.length, 7, "A 안내 글은 일곱 줄(소유자 조건·1~5·소유자가 아니면)");
    ok(lines[0].includes("소유자만 할 수 있어요") && lines[0].includes("소유자가 그 단톡방(오픈채팅방)에서"), `A 안내 글 첫 줄 = 소유자만 (${lines[0]})`);
    ok([1, 2, 3, 4, 5].every((n) => (lines[n] || "").startsWith(`${n}. `)), "A 안내 글 1~5 가 차례대로");
    ok((lines[1] || "").includes("‘@말해가계부 웹가계부’") && (lines[1] || "").includes("[웹 가계부 열기]"), "A 1 = 방에서 웹 가계부 열기");
    ok((lines[2] || "").includes("‘설정 → 가계부 전환·추가’") && (lines[2] || "").includes("맨 아래 ‘가계부 영구 삭제’") && (lines[2] || "").includes("‘함께 → 참여자·초대’") && (lines[2] || "").includes("넘겨받을 사람(관리자나 구성원)의 카드"), "A 2 = 지우기 자리·넘겨받을 사람의 카드");
    ok((lines[3] || "").includes("‘카카오톡에서 본인 확인’") && (lines[3] || "").includes("6자리 번호"), "A 3 = 본인 확인 단추 → 6자리 번호");
    ok((lines[4] || "").includes("‘@말해가계부 본인확인 123456’") && (lines[4] || "").includes("오픈채팅방에서 보내야"), "A 4 = 같은 방에 번호(오픈채팅방 계정 구분)");
    ok((lines[5] || "").includes("[보냈어요 — 확인]") && (lines[5] || "").indexOf("[보냈어요 — 확인]") < (lines[5] || "").indexOf("5분 안에") && (lines[5] || "").includes("가계부 이름을 그대로") && (lines[5] || "").includes("그 카드의 ‘소유자 양도’"), "A 5 = 확인 뒤 5분 안에 이름 적어 삭제 또는 소유자 양도");
    // Codex 재검토(P2): 끝 줄은 소유자에게 요청하라는 말로 끝난다 — 소유자가 아닌 사람에게 지우기·넘기기를 대신 해 주겠다는 약속이 없다.
    eq(lines[6] || "", "소유자가 아니면 이 단추들이 보이지 않아요. 가계부 소유자에게 요청해 주세요.", "A 끝 줄 = 소유자가 아니면 소유자에게 요청");
    ok(!/저희가 처리|처리해 드려요|보내 주시면/.test(scriptRaw), "A 안내 글에 대신 처리해 주겠다는 약속이 없다");
    ok(between(faq, 'id="adhFaqRecords"', "</section>").includes(`href="${amp("/?legacy=1&tab=transactions")}"`), "A 기록 카드: 기록 관리(가계부 고르기)로 가는 링크");
    const ops = between(home.text, 'id="adhOps"', "</section>");
    ok(["/ops-dashboard", "/ops-monitor", "/skill-ops", "/deployment-check"].every((href) => ops.includes(`href="${href}"`)), "A 운영 절: 운영 대시보드·관제·스킬 운영·배포 점검 링크");
    ok(ops.includes(`<span class="adcMono" id="adhVersion">${APP_VERSION}</span>`), `A 운영 절: 지금 판 이름(${APP_VERSION})`);
    for (const href of ["/ops-dashboard", "/skill-ops", "/deployment-check", "/admin/find", "/admin/households", "/admin/users"]) {
      const target = await get(fx, href, A);
      ok(target.status === 200 || target.status === 303, `A 관리 홈 링크 ${href} 가 응답한다 (${target.status})`);
    }
  });

  await section("A 세션 없으면 로그인", async () => {
    for (const path of ["/?legacy=1", "/admin-view", "/?legacy=1&tab=transactions", "/admin-view?tab=calendar&month=2026-07"]) {
      for (const [who, cookie] of [["세션 없음", ""], ["사용자 세션", U]]) {
        const reply = await get(fx, path, cookie);
        ok(reply.status === 200 && reply.text.includes('name="password"') && !reply.text.includes('id="adhFaqPanel"') && !reply.text.includes(LEAD) && !reply.text.includes("adlChooser"), `A ${who} ${path} 는 로그인 화면(관리 홈·고르기 없음) (${reply.status})`);
      }
    }
  });

  await section("A 오늘 수·한국 시간 경계", async () => {
    const home = await get(fx, "/?legacy=1", A);
    const today = between(home.text, 'id="adhToday"', 'id="adhRecent"');
    ok(today.includes("2026-12-04 한국 시간"), "A 오늘 = 2026-12-04(한국 시간)");
    eq(statOf(home.text, "new-households"), "2곳", "A 오늘 새 가계부 = 0시(경계 그 시각 포함)·11시 두 곳 — 어제 23:59:59 는 빠진다");
    eq(statOf(home.text, "new-users"), "3명", "A 오늘 새 사용자 = 가계부 주인 둘 + 가계부 없는 한 명");
    eq(statOf(home.text, "all-households"), `${db.households.length}곳`, "A 전체 가계부 = 정확한 수");
    eq(statOf(home.text, "all-users"), `${db.users.length}명`, "A 전체 사용자 = 정확한 수");
    // 시계를 한국 시간 0시 바로 뒤·바로 앞으로 옮기면 그날의 0시가 경계다(요청의 created_at 거르기 값).
    const saved = globalThis.__AB_QA_FIXED_NOW_MS;
    try {
      for (const [clock, ymd, since] of [["2026-12-03T15:00:30.000Z", "2026-12-04", "2026-12-03T15:00:00.000Z"], ["2026-12-03T14:59:30.000Z", "2026-12-03", "2026-12-02T15:00:00.000Z"]]) {
        globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(clock);
        const reply = await counted(() => get(fx, "/?legacy=1", A));
        const heads = reply.paths.filter((line) => line.startsWith("HEAD ") && line.includes("created_at="));
        ok(reply.status === 200 && between(reply.text, 'id="adhToday"', 'id="adhRecent"').includes(`${ymd} 한국 시간`), `A 시계 ${clock} → 오늘 ${ymd}`);
        ok(heads.length === 2 && heads.some((line) => line.startsWith("HEAD households?") && line.includes(`created_at=gte.${since}`)) && heads.some((line) => line.startsWith("HEAD users?") && line.includes(`created_at=gte.${since}`)), `A 시계 ${clock} → 새 가계부·새 사용자는 ${since} 부터 센다 (${heads.join(" ; ")})`);
      }
    } finally { globalThis.__AB_QA_FIXED_NOW_MS = saved; }
  });

  await section("A 못 세면 ‘확인 못 함’", async () => {
    const one = await failing(({ table, search, method }) => method === "HEAD" && table === "households" && search.includes("created_at="), () => get(fx, "/?legacy=1", A));
    ok(one.status === 200 && statOf(one.text, "new-households") === "확인 못 함" && statOf(one.text, "new-users") === "3명" && statOf(one.text, "all-households") === `${db.households.length}곳`, `A 새 가계부 수만 못 세면 그 칸만 ‘확인 못 함’ (${statOf(one.text, "new-households")} · ${statOf(one.text, "new-users")})`);
    ok(rowsOf(tableOf(between(one.text, 'id="adhRecent"', 'id="adhLogs"'))).length === 10, "A 수를 못 세도 최근 가계부는 보인다");
    db.__omit_count_header = true;
    try {
      const none = await get(fx, "/?legacy=1", A);
      eq(["new-households", "new-users", "all-households", "all-users"].map((key) => statOf(none.text, key)).join(","), "확인 못 함,확인 못 함,확인 못 함,확인 못 함", "A 응답에 수가 없으면 넷 다 ‘확인 못 함’(목록을 다시 읽어 세지 않는다)");
      ok(none.status === 200 && rowsOf(tableOf(between(none.text, 'id="adhLogs"', 'id="adhOps"'))).length === 10, "A 수가 없어도 처리 기록은 보인다");
    } finally { delete db.__omit_count_header; }
  });

  await section("A 최근 만든 가계부", async () => {
    const home = await get(fx, "/?legacy=1", A);
    const recent = between(home.text, 'id="adhRecent"', 'id="adhLogs"');
    const rows = rowsOf(tableOf(recent));
    const expected = recentIds();
    eq(rows.map((row) => firstHref(row).replace("/admin/households/", "")).join(","), expected.join(","), "A 최근 만든 가계부 10곳 = 만든 시각 → id 순(새것부터)");
    ok(expected.indexOf(R[8].id) >= 0 && expected.indexOf(R[9].id) >= 0 && (R[8].id > R[9].id) === (expected.indexOf(R[8].id) < expected.indexOf(R[9].id)), "A (검사 자체) 만든 시각이 같은 두 곳은 id 가 큰 쪽이 먼저");
    ok(!rows.some((row) => row.includes(R[2].id) || row.includes("house-home") || row.includes("house-trip")), "A 11번째부터는 없다(10곳)");
    ok(recent.includes('<a class="adcBtn" href="/admin/households">가계부 전체 보기</a>'), "A ‘가계부 전체 보기’ → /admin/households");
    const list = await get(fx, "/admin/households", A);
    const listRows = rowsOf(tableOf(mainOf(list.text))).slice(0, 10);
    ok(list.status === 200 && listRows.length === 10 && listRows.every((row, i) => row === rows[i]), "A 최근 만든 가계부 줄 = /admin/households 첫 10줄과 바이트 같다(종류 표·id 앞자리·소유자 회원 번호·참여자 수)");
    ok(rows[0].includes("주인12") && /2명/.test(textOf(rows[0])), `A 줄에 소유자·참여자 수가 보인다 (${textOf(rows[0]).slice(0, 120)})`);
    const broken = await failing(({ table, search, method }) => method === "GET" && table === "households" && search.includes("order=created_at.desc"), () => get(fx, "/?legacy=1", A));
    const brokenRecent = between(broken.text, 'id="adhRecent"', 'id="adhLogs"');
    ok(broken.status === 200 && brokenRecent.includes("최근 가계부를 읽지 못했어요") && !tableOf(brokenRecent) && statOf(broken.text, "all-households") === `${db.households.length}곳`, "A 최근 가계부를 못 읽으면 알림(나머지 절은 그대로)");
    const noMembers = await failing(({ table, method }) => method === "GET" && table === "household_members", () => get(fx, "/?legacy=1", A));
    const noMembersRecent = between(noMembers.text, 'id="adhRecent"', 'id="adhLogs"');
    ok(noMembers.status === 200 && noMembersRecent.includes("소유자·참여자 수를 읽지 못했어요") && rowsOf(tableOf(noMembersRecent)).length === 10, "A 소유자·참여자를 못 읽으면 알리고 목록은 보인다");
  });

  await section("A 최근 처리 기록", async () => {
    const byTime = LOGS.slice().sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 10);
    const byKey = LOGS.slice().sort((a, b) => (a.key < b.key ? 1 : -1)).slice(0, 10);
    ok(byTime.map((log) => log.key).join() !== byKey.map((log) => log.key).join(), "A (검사 자체) 키 순서로 읽은 10줄과 시각 순 10줄이 다르다");
    const home = await get(fx, "/?legacy=1", A);
    const logs = between(home.text, 'id="adhLogs"', 'id="adhOps"');
    const rows = rowsOf(tableOf(logs));
    const shown = rows.map((row) => {
      const cells = [...row.matchAll(/<td data-label="([^"]+)">([\s\S]*?)<\/td>/g)].map((m) => m[2]);
      return { time: textOf(cells[0]), label: textOf(String(cells[1] || "").split("<span")[0]), hid: (cells[2]?.match(/href="\/admin\/households\/([^"]+)"/) || ["", ""])[1], target: (cells[3]?.match(/href="\/admin\/users\/([^"]+)"/) || ["", ""])[1] };
    });
    eq(shown.length, 10, "A 처리 기록 10줄");
    eq(shown.map((row) => `${row.hid}|${row.label}`).join(","), byTime.map((log) => `${log.hid}|${LOG_LABELS[log.action]}`).join(","), "A 처리 기록은 가계부를 넘어 넣은 시각 순(새것부터)");
    eq(shown.map((row) => row.time).join(","), byTime.map((log) => kst(log.at)).join(","), "A 시각은 한국 시간");
    eq(shown.map((row) => row.target).join(","), byTime.map((log) => log.target || "").join(","), "A 대상은 사용자 상세 링크(없으면 -)");
    ok(rows.every((row) => !row.includes("<a") || /href="\/admin\/(households|users)\/[0-9a-f-]{36}"/.test(row)) && rows.some((row) => row.includes(`>${HA.slice(0, 8)}</a>`)), "A 가계부 칸은 id 앞자리 → 상세 링크");
    ok(rows.some((row) => row.includes('<span class="adcBadge role">')), "A 역할을 바꾼 줄은 역할 표");
    // 관리 화면에서 이름을 바꾸면 그 줄이 맨 위. 설정 표의 updated_at 은 운영 DB 가 넣을 때 채운다(default now() — 2026-11-19 운영 스키마 덤프:
    // ‘updated_at timestamptz DEFAULT now() NOT NULL’ + BEFORE UPDATE 트리거). 쓰는 쪽은 이 칸을 보내지 않는다 — Codex 처음 검토(P2): 넣은 뒤에 검사가
    // 고치지 않고, 픽스처가 넣는 순간 DB 기본값을 흉내 낸다(DB 시계 = 시드보다 뒤의 고정 시각).
    const before = new Set(db.accountbook_settings.map((row) => row.key));
    const DB_CLOCK = "2026-12-04T02:59:00.000Z";
    const settingsRows = db.accountbook_settings;
    const pushBefore = settingsRows.push;
    const sentUpdatedAt = [];
    settingsRows.push = function pushWithDefaultNow(...rows) {
      for (const row of rows) {
        if (String(row?.key || "").startsWith("admin_log_v229154:")) sentUpdatedAt.push(Object.hasOwn(row, "updated_at"));
        if (row && !row.updated_at) row.updated_at = DB_CLOCK;
      }
      return pushBefore.apply(this, rows);
    };
    let renamed;
    try { renamed = await send(fx, "/admin/households/rename", { household_id: R[7].id, name: "이름 바꾼 가계부" }, A); } finally { settingsRows.push = pushBefore; }
    const fresh = db.accountbook_settings.filter((row) => !before.has(row.key) && String(row.key || "").startsWith(`admin_log_v229154:${R[7].id}:`));
    ok(renamed.status === 303 && fresh.length === 1, `A (장면) 관리 화면 이름 바꾸기가 처리 기록 한 줄을 남긴다 (${renamed.status} ${fresh.length})`);
    ok(sentUpdatedAt.length === 1 && sentUpdatedAt[0] === false && fresh[0]?.updated_at === DB_CLOCK, `A 처리 기록 줄의 updated_at 은 쓰는 쪽이 보내지 않고 DB 기본값(넣은 시각)으로 채워진다 (${sentUpdatedAt.join(",")})`);
    const after = await get(fx, "/?legacy=1", A);
    const top = rowsOf(tableOf(between(after.text, 'id="adhLogs"', 'id="adhOps"')));
    ok(top.length === 10 && top[0].includes(`/admin/households/${R[7].id}`) && textOf(top[0]).includes("이름 바꿈") && !top.some((row) => row.includes(byTime[9].key.split(":")[1]) && textOf(row).includes(kst(byTime[9].at))), "A 방금 한 이름 바꾸기가 맨 위, 가장 오래된 줄이 밀려난다");
    if (fresh[0]) db.accountbook_settings.splice(db.accountbook_settings.indexOf(fresh[0]), 1);
    // 처리 기록 읽기의 DB 조건: 밑줄은 글자 그대로(\_ — LIKE 의 밑줄은 아무 한 글자다, Codex 처음 검토 P2).
    const logRead = await counted(() => get(fx, "/?legacy=1", A));
    ok(logRead.paths.some((line) => line.startsWith("GET accountbook_settings?key=like.admin\\_log\\_v229154:*&")), `A 처리 기록은 밑줄을 글자 그대로 찾는다(key=like.admin\\_log\\_v229154:*) (${logRead.paths.filter((line) => line.includes("accountbook_settings")).join(" / ").slice(0, 200)})`);
    const broken = await failing(({ table, search, method }) => method === "GET" && table === "accountbook_settings" && search.includes("admin\\_log\\_v229154"), () => get(fx, "/?legacy=1", A));
    const brokenLogs = between(broken.text, 'id="adhLogs"', 'id="adhOps"');
    ok(broken.status === 200 && brokenLogs.includes("처리 기록을 읽지 못했어요") && !tableOf(brokenLogs) && rowsOf(tableOf(between(broken.text, 'id="adhRecent"', 'id="adhLogs"'))).length === 10, "A 처리 기록을 못 읽으면 ‘읽지 못했어요’(다른 절은 그대로)");
    // 기준: 방금 넣은 줄을 뺀 지금(시드 12줄)의 화면 — 가장 새 10줄.
    const logRowsOf = async () => rowsOf(tableOf(between((await get(fx, "/?legacy=1", A)).text, 'id="adhLogs"', 'id="adhOps"')));
    const baseline = await logRowsOf();
    ok(baseline.length === 10 && textOf(baseline[0]).includes(kst(byTime[0].at)), `A (장면) 기준 화면은 시드의 가장 새 10줄 (${baseline.length})`);
    // 밑줄 자리만 다른 비슷한 이름의 줄(가장 새것)은 DB 조건에서 빠진다 — 기준과 똑같은 10줄(밑줄을 아무 한 글자로 읽으면 이 줄이 읽기 한도 한 칸을
    // 차지해 화면은 아홉 줄이 된다).
    const lookalike = { key: `adminXlogXv229154:${HA}:20261204025830000-0000abcd`, value: JSON.stringify({ at: "2026-12-04T02:58:30.000Z", action: "rename" }), updated_at: "2026-12-04T02:58:30.000Z" };
    db.accountbook_settings.push(lookalike);
    try {
      const lookRows = await logRowsOf();
      ok(lookRows.length === 10 && lookRows.join("|") === baseline.join("|") && !textOf(lookRows.join("")).includes(kst("2026-12-04T02:58:30.000Z")), `A 밑줄 자리만 다른 비슷한 이름의 줄은 처리 기록에 없다(기준과 같은 10줄) (${lookRows.length})`);
    } finally { db.accountbook_settings.splice(db.accountbook_settings.indexOf(lookalike), 1); }
    // 키 꼴이 쓰는 쪽과 다른 줄(가계부 id·시각 없음)은 그리지 않는다 — 가장 새것이어도 빠진다(읽기 한도 10 의 한 칸이라 화면은 그 아래 줄들만).
    // 값이 깨진 줄은 키 꼴이 맞으면 한 일 ‘-’·DB 시각으로 그린다.
    const odd = { key: "admin_log_v229154:", value: "not json", updated_at: "2026-12-04T02:58:00.000Z" };
    const brokenValue = { key: `admin_log_v229154:${HB}:20261204025700000-0000beef`, value: "not json", updated_at: "2026-12-04T02:57:00.000Z" };
    db.accountbook_settings.push(odd, brokenValue);
    try {
      const oddRows = await logRowsOf();
      ok(oddRows.length === 9 && !oddRows.some((row) => /<td data-label="가계부">-<\/td>/.test(row)) && oddRows.slice(1).join("|") === baseline.slice(0, 8).join("|"), `A 키 꼴이 다른 처리 기록 줄은 그리지 않는다(그 줄 자리만 빠지고 나머지는 기준 차례 그대로) (${oddRows.length})`);
      ok(oddRows[0]?.includes(`/admin/households/${HB}`) && /<td data-label="한 일">-<\/td>/.test(oddRows[0] || "") && textOf(oddRows[0]).includes(kst("2026-12-04T02:57:00.000Z")), "A 값이 깨진 줄은 키 꼴이 맞으면 한 일 ‘-’·DB 시각으로 그린다");
    } finally {
      db.accountbook_settings.splice(db.accountbook_settings.indexOf(odd), 1);
      db.accountbook_settings.splice(db.accountbook_settings.indexOf(brokenValue), 1);
    }
  });

  await section("A DB 호출 수", async () => {
    const reply = await counted(() => get(fx, "/?legacy=1", A));
    ok(reply.status === 200 && reply.calls <= 15, `A 관리 홈 한 번의 저장소 호출은 15번 안쪽 (${reply.calls}: ${reply.paths.map((line) => line.split("?")[0]).join(", ")})`);
    ok(!reply.paths.some((line) => line.includes("transactions")), "A 관리 홈은 기록 표를 읽지 않는다(모든 가계부 합계 없음)");
    const chooser = await counted(() => get(fx, "/?legacy=1&tab=transactions", A));
    ok(chooser.status === 200 && chooser.calls <= 8 && !chooser.paths.some((line) => line.includes("transactions")), `B 가계부 고르기는 기록을 읽지 않고 저장소 호출 8번 안쪽 (${chooser.calls})`);
  });

  // ── B 가계부 고르기 ────────────────────────────────────────────────────────
  await section("B 옛 탭 여덟 = 가계부 고르기", async () => {
    const expected = recentIds();
    for (const [tab, title] of TABS) {
      for (const month of ["", "2026-07"]) {
        const path = `/?legacy=1&tab=${tab}${month ? `&month=${month}` : ""}`;
        const reply = await get(fx, path, A);
        const main = mainOf(reply.text);
        ok(reply.status === 200 && reply.text.includes(`<title>${title} · 관리</title>`) && main.includes(`<h1>${title}</h1>`) && main.includes(`<p class="adcLead">${LEAD}</p>`), `B ${path} 제목 ‘${title}’·안내 (${reply.status})`);
        ok(main.includes(`<form class="adcFilters" method="post" action="/admin/find" role="search"><input type="hidden" name="for" value="${tab}"/>`) && main.includes('name="q"'), `B ${path} 찾기 폼(POST /admin/find, 숨은 for=${tab})`);
        eq(oldFound(reply.text).join(" | "), "", `B ${path} 기록 표·일괄·빠른 기록 폼·가계부 select 가 없다`);
        const hrefs = rowsOf(tableOf(main)).map(firstHref);
        eq(hrefs.join(","), expected.map((id) => amp(`/?legacy=1&tab=${tab}&household_id=${id}${month ? `&month=${month}` : ""}`)).join(","), `B ${path} 최근 10곳 링크 = 그 탭·그 가계부${month ? "·같은 달" : ""}`);
        ok(textOf(main).includes(CHOOSER_HINT), `B ${path} ‘가계부 상세의 ‘기록 관리’ 단추로도’ 안내`);
        ok(!/무료/.test(main), `B ${path} 화면 글에 ‘무료’ 가 없다`);
      }
      const chosen = await get(fx, `/?legacy=1&tab=${tab}&household_id=house-home`, A);
      const chooser = await get(fx, `/?legacy=1&tab=${tab}`, A);
      eq(currentNav(chooser.text).join(","), currentNav(chosen.text).join(","), `B ${tab} 고르기의 메뉴 지금 쪽 = 가계부를 고른 같은 탭과 같다`);
    }
    eq(currentNav((await get(fx, "/?legacy=1&tab=transactions", A)).text).join(","), "기록 관리", "B 기록 관리 고르기는 메뉴의 ‘기록 관리’ 가 지금 쪽");
    for (const bad of ["2026-13", "2026-7", "<b>", "2026-07-01"]) {
      const reply = await get(fx, `/?legacy=1&tab=calendar&month=${encodeURIComponent(bad)}`, A);
      ok(reply.status === 200 && !mainOf(reply.text).includes("month=") && rowsOf(tableOf(mainOf(reply.text))).length === 10, `B 꼴이 틀린 month(${bad}) 는 잇지 않는다`);
    }
    const viaView = await get(fx, "/admin-view?tab=analysis&month=2026-07", A);
    ok(viaView.status === 200 && mainOf(viaView.text).includes("<h1>분석</h1>") && firstHref(rowsOf(tableOf(mainOf(viaView.text)))[0]) === amp(`/?legacy=1&tab=analysis&household_id=${expected[0]}&month=2026-07`), "B /admin-view 의 옛 탭도 같은 고르기(링크는 /?legacy=1)");
    const broken = await failing(({ table, search, method }) => method === "GET" && table === "households" && search.includes("order=created_at.desc"), () => get(fx, "/?legacy=1&tab=transactions", A));
    ok(broken.status === 200 && mainOf(broken.text).includes("최근 가계부를 읽지 못했어요") && mainOf(broken.text).includes('name="for" value="transactions"') && !tableOf(mainOf(broken.text)), "B 최근 가계부를 못 읽으면 알리고 찾기 폼은 그대로");
  });

  await section("B 찾기 for", async () => {
    const one = R[7].id;
    // 하나만 맞으면 그 탭으로(POST → 줄인 GET → 그 탭).
    for (const [tab, values] of [["transactions", { q: one, for: "transactions" }], ["calendar", { q: one.slice(0, 8), for: "calendar" }], ["premium", { q: "V1550007", for: "premium" }]]) {
      const posted = await send(fx, "/admin/find", values, A);
      ok(posted.status === 303 && posted.location.startsWith("/admin/find?") && new URL(posted.location, BASE).searchParams.get("for") === tab, `B 찾기 POST 는 for=${tab} 를 GET 으로 잇는다 (${posted.location})`);
      const landed = await follow(fx, posted, A);
      eq(landed.hops[landed.hops.length - 1], `/?legacy=1&tab=${tab}&household_id=${one}`, `B 가계부 하나만 맞으면(${values.q.slice(0, 12)}) 상세 대신 그 탭(${tab})으로`);
      ok(landed.status === 200 && landed.text.includes(`<input type="hidden" name="household_id" value="${one}"/>`) && landed.text.includes('id="adlFixedHousehold"'), `B 넘어간 곳은 그 가계부를 고른 ${tab} 화면`);
    }
    // 여럿이면 결과 표의 가계부 링크가 그 탭으로(사용자 결과는 그대로).
    const many = await follow(fx, await send(fx, "/admin/find", { q: "같은 이름 모임", for: "calendar" }, A), A);
    const manyMain = mainOf(many.text);
    const householdHrefs = [...manyMain.matchAll(/<td class="adcMainCell" data-label="가계부"><a href="([^"]+)"/g)].map((m) => m[1]);
    ok(many.status === 200 && householdHrefs.length === 2 && householdHrefs.every((href) => href.startsWith(amp("/?legacy=1&tab=calendar&household_id="))) && [R[3].id, R[4].id].every((id) => householdHrefs.some((href) => href.includes(id))), `B 여럿이면 가계부 링크가 그 탭(달력)으로 (${householdHrefs.join(" ")})`);
    ok(manyMain.includes(`href="/admin/users/${LONE}"`) && manyMain.includes("가계부를 누르면 그 가계부의 ‘달력’ 화면으로 가요"), "B 사용자 결과는 그대로 사용자 상세로, 안내 한 줄");
    const plain = await follow(fx, await send(fx, "/admin/find", { q: "같은 이름 모임" }, A), A);
    ok([R[3].id, R[4].id].every((id) => mainOf(plain.text).includes(`href="/admin/households/${id}"`)) && !mainOf(plain.text).includes("legacy=1&amp;tab="), "B for 가 없는 찾기는 예전처럼 가계부 상세로");
    // 허용 밖 값은 무시(예전 찾기 그대로 — 하나면 상세).
    for (const bad of ["overview", "bulk", "__proto__", "constructor", "Transactions", "transactions&household_id=x", "../admin"]) {
      const posted = await send(fx, "/admin/find", { q: one, for: bad }, A);
      ok(posted.status === 303 && !posted.location.includes("for="), `B 허용 밖 for(${bad}) 는 GET 으로 잇지 않는다 (${posted.location})`);
      const landed = await follow(fx, posted, A);
      eq(landed.hops[landed.hops.length - 1], `/admin/households/${one}`, `B 허용 밖 for(${bad}) 는 무시하고 상세로`);
      const direct = await get(fx, `/admin/find?q=${one}&for=${encodeURIComponent(bad)}`, A);
      eq(direct.location, `/admin/households/${one}`, `B GET 의 허용 밖 for(${bad}) 도 무시`);
    }
    // 채팅 키가 든 주소는 그대로 막힌다(주소·화면·넘김 어디에도 남지 않는다).
    const pasted = `https://malhaebook.com/app?household_id=${one}&user_key=${SECRET_WORDS[0]}&group_key=${SECRET_WORDS[1]}`;
    const postedUrl = await send(fx, "/admin/find", { q: pasted, for: "transactions" }, A);
    const viaUrl = await follow(fx, postedUrl, A);
    ok(postedUrl.status === 303 && !hasSecret(postedUrl.location) && postedUrl.location.includes("from=url") && postedUrl.location.includes("for=transactions"), `B 채팅 키 든 주소: 줄인 주소(from=url·for)로 (${postedUrl.location})`);
    ok(!viaUrl.hops.some(hasSecret) && viaUrl.hops[viaUrl.hops.length - 1] === `/?legacy=1&tab=transactions&household_id=${one}` && !hasSecret(viaUrl.text), "B 채팅 키 든 주소도 가계부 하나면 그 탭으로, 키는 어디에도 없다");
    const getUrl = await get(fx, `/admin/find?q=${encodeURIComponent(pasted)}&for=calendar`, A);
    ok(getUrl.status === 303 && !hasSecret(getUrl.location) && getUrl.location === `/admin/find?q=${encodeURIComponent(one)}&from=url&for=calendar`, `B GET 으로 온 채팅 키 든 주소도 줄인 주소 + for (${getUrl.location})`);
    const noId = await send(fx, "/admin/find", { q: `https://malhaebook.com/app?user_key=${SECRET_WORDS[0]}`, for: "transactions" }, A);
    eq(noId.location, "/?legacy=1&tab=transactions&err=admin_find_url_no_id", "B 가계부 id 가 없는 주소는 그 고르기로(오류 안내)");
    const noIdPage = await get(fx, noId.location, A);
    ok(noIdPage.status === 200 && noIdPage.text.includes('<div class="adcNotice adcErr" role="alert">') && !hasSecret(noIdPage.text) && mainOf(noIdPage.text).includes(LEAD), "B 그 고르기에 오류 안내가 보인다");
    eq((await send(fx, "/admin/find", { q: "  ", for: "guide" }, A)).location, "/?legacy=1&tab=guide", "B 빈 찾기 + for 는 그 고르기로");
    eq((await get(fx, "/admin/find?for=guide", A)).location, "/?legacy=1&tab=guide", "B GET 빈 찾기 + for 도 그 고르기로");
    eq((await send(fx, "/admin/find", { q: "" }, A)).location, "/admin/find", "B for 없는 빈 찾기는 예전처럼 찾기 화면");
    // 로그인 복귀 주소: 허용한 for 만 남는다.
    for (const [value, kept] of [["transactions", true], ["evil", false]]) {
      const anon = await get(fx, `/admin/find?q=abc&for=${value}`);
      const back = new URL(anon.location || "/", BASE).searchParams.get("return_to") || "";
      ok(anon.status === 303 && back.startsWith("/admin/find?") && back.includes("q=abc") && back.includes("for=transactions") === kept && !back.includes("evil"), `B 세션 없는 찾기의 로그인 복귀 주소에 ${kept ? "for 가 남는다" : "허용 밖 for 는 없다"} (${back})`);
    }
  });

  await section("B /admin/csv 가계부 없음", async () => {
    for (const [query, location] of [["month=2026-07", "/?legacy=1&tab=transactions&month=2026-07&err=admin_csv_household_required"], ["month=2026-07&household_id=", "/?legacy=1&tab=transactions&month=2026-07&err=admin_csv_household_required"], ["household_id=%20%20&month=bad", "/?legacy=1&tab=transactions&err=admin_csv_household_required"], ["", "/?legacy=1&tab=transactions&err=admin_csv_household_required"]]) {
      const reply = await counted(() => get(fx, `/admin/csv${query ? `?${query}` : ""}`, A));
      ok(reply.status === 303 && reply.location === location && !reply.type.includes("csv") && !reply.paths.some((line) => line.includes("transactions")), `B /admin/csv?${query} 는 기록을 읽지 않고 기록 관리 고르기로 (${reply.status} ${reply.location})`);
    }
    const back = await get(fx, "/?legacy=1&tab=transactions&month=2026-07&err=admin_csv_household_required", A);
    ok(back.status === 200 && back.text.includes(`<div class="adcNotice adcErr" role="alert">${CSV_NOTICE}</div>`) && mainOf(back.text).includes(LEAD), "B 고르기에 ‘가계부를 하나 고른 뒤’ 안내");
    const one = await get(fx, "/admin/csv?month=2026-07&household_id=house-home", A);
    ok(one.status === 200 && one.type.includes("csv") && one.text.includes("주말 장보기") && !one.text.includes("숙소 예약"), `B 가계부를 고른 CSV 는 그대로(그 가계부 기록만) (${one.status} ${one.type})`);
    const anon = await get(fx, "/admin/csv?month=2026-07");
    eq(`${anon.status} ${anon.location}`, "303 /?legacy=1", "B 세션 없는 CSV 는 예전처럼 /?legacy=1 로");
  });

  // ── B′ 파일 화면 셋(백업·가져오기 이력·복구) — Codex 처음 검토 P1: 가계부 없이 열면 가장 먼저 만든 가계부를 골라 그렸다 ─────────
  const FILES = [["backup", "/backup", "백업"], ["import-history", "/backup/import-history", "가져오기 이력"], ["rollback", "/backup/rollback-candidates", "복구"]];
  const FILE_HINT = "가계부 상세에서도 그 가계부의 기록 CSV·전체 백업을 받을 수 있어요.";
  await section("B 파일 화면 셋 = 가계부 고르기", async () => {
    const expected = recentIds();
    for (const [key, path, label] of FILES) {
      for (const query of ["", "?household_id=", "?household_id=%20%20", "?month=2026-07"]) {
        const reply = await counted(() => get(fx, `${path}${query}`, A));
        const main = mainOf(reply.text);
        const month = query.includes("month=") ? "2026-07" : "";
        ok(reply.status === 200 && reply.text.includes(`<title>${label} · 관리</title>`) && main.includes(`<h1>${label}</h1>`) && main.includes(`<p class="adcLead">${LEAD}</p>`), `B ${path}${query} 는 ‘${label}’ 가계부 고르기 (${reply.status})`);
        ok(main.includes(`<form class="adcFilters" method="post" action="/admin/find" role="search"><input type="hidden" name="for" value="${key}"/>`), `B ${path}${query} 찾기 폼(POST /admin/find, 숨은 for=${key})`);
        eq(rowsOf(tableOf(main)).map(firstHref).join(","), expected.map((id) => amp(`${path}?household_id=${id}${month ? `&month=${month}` : ""}`)).join(","), `B ${path}${query} 최근 10곳 링크 = 그 화면·그 가계부${month ? "·같은 달" : ""}`);
        ok(!/<select\b[^>]*\bname="household_id"/.test(reply.text) && !reply.text.includes("가계부 다시 선택") && textOf(main).includes(FILE_HINT), `B ${path}${query} 가계부 select·옛 ‘다시 선택’ 화면 없음, 상세 안내 한 줄`);
        eq(currentNav(reply.text).join(","), label, `B ${path}${query} 메뉴의 ‘${label}’ 이 지금 쪽`);
        ok(reply.calls <= 8 && !reply.paths.some((line) => line.startsWith("GET transactions")), `B ${path}${query} 기록을 읽지 않고 저장소 호출 8번 안쪽 (${reply.calls}: ${reply.paths.map((line) => line.split("?")[0]).join(", ")})`);
        eq(oldFound(reply.text).join(" | "), "", `B ${path}${query} 옛 통합 화면의 글·폼·표가 없다`);
      }
      const chosen = await get(fx, `${path}?household_id=house-home`, A);
      ok(chosen.status === 200 && !mainOf(chosen.text).includes(LEAD) && !chosen.text.includes(`<input type="hidden" name="for" value="${key}"/>`), `B ${path}?household_id=house-home 는 예전처럼 그 가계부의 화면 (${chosen.status})`);
      const anon = await get(fx, path);
      eq(`${anon.status} ${anon.location}`, "303 /?legacy=1", `B 세션 없는 ${path} 는 예전처럼 /?legacy=1 로`);
    }
    // 가계부를 고르지 않은 가져오기 이력 CSV: 가져온 기록을 읽지 않고 그 화면의 고르기로(그 화면에 맞는 안내).
    const IMPORT_CSV_NOTICE = "가져오기 이력 CSV 는 가계부를 하나 고른 뒤 받을 수 있어요. 모든 가계부의 가져온 기록을 한꺼번에 내보내지 않아요.";
    for (const [query, location] of [["", "/backup/import-history?month=2026-12&err=admin_import_csv_household_required"], ["?month=2026-07", "/backup/import-history?month=2026-07&err=admin_import_csv_household_required"], ["?month=2026-07&household_id=", "/backup/import-history?month=2026-07&err=admin_import_csv_household_required"], ["?household_id=%20", "/backup/import-history?month=2026-12&err=admin_import_csv_household_required"]]) {
      const reply = await counted(() => get(fx, `/backup/import-history.csv${query}`, A));
      ok(reply.status === 303 && reply.location === location && !reply.type.includes("csv") && reply.calls <= 1, `B /backup/import-history.csv${query} 는 가져온 기록을 읽지 않고 그 화면의 고르기로 (${reply.status} ${reply.location} · 저장소 ${reply.calls})`);
    }
    const back = await get(fx, "/backup/import-history?month=2026-07&err=admin_import_csv_household_required", A);
    ok(back.status === 200 && back.text.includes(`<div class="adcNotice adcErr" role="alert">${IMPORT_CSV_NOTICE}</div>`) && mainOf(back.text).includes(LEAD) && firstHref(rowsOf(tableOf(mainOf(back.text)))[0]) === amp(`/backup/import-history?household_id=${expected[0]}&month=2026-07`), "B 가져오기 이력 고르기에 ‘가계부를 하나 고른 뒤’ 안내, 링크는 같은 달");
    const one = await get(fx, "/backup/import-history.csv?month=2026-07&household_id=house-home", A);
    ok(one.status === 200 && one.type.includes("csv"), `B 가계부를 고른 가져오기 이력 CSV 는 그대로 (${one.status} ${one.type})`);
    const anonCsv = await get(fx, "/backup/import-history.csv?month=2026-07");
    eq(`${anonCsv.status} ${anonCsv.location}`, "303 /?legacy=1", "B 세션 없는 가져오기 이력 CSV 는 예전처럼 /?legacy=1 로");
  });

  await section("B 찾기 for = 파일 화면", async () => {
    const one = R[7].id;
    for (const [key, path, label] of FILES) {
      const posted = await send(fx, "/admin/find", { q: one.slice(0, 8), for: key }, A);
      ok(posted.status === 303 && posted.location.startsWith("/admin/find?") && new URL(posted.location, BASE).searchParams.get("for") === key, `B 찾기 POST 는 for=${key} 를 GET 으로 잇는다 (${posted.location})`);
      const landed = await follow(fx, posted, A);
      eq(landed.hops[landed.hops.length - 1], `${path}?household_id=${one}`, `B 가계부 하나만 맞으면 그 가계부의 ‘${label}’ 화면으로`);
      ok(landed.status === 200 && !mainOf(landed.text).includes(LEAD), `B 넘어간 곳은 그 가계부를 고른 ${path}`);
      eq((await send(fx, "/admin/find", { q: "  ", for: key }, A)).location, path, `B 빈 찾기 + for=${key} 는 그 화면의 고르기로`);
      eq((await send(fx, "/admin/find", { q: `https://malhaebook.com/app?user_key=${SECRET_WORDS[0]}`, for: key }, A)).location, `${path}?err=admin_find_url_no_id`, `B 가계부 id 가 없는 주소 + for=${key} 는 그 화면의 고르기로(오류 안내)`);
      const anon = await get(fx, `/admin/find?q=abc&for=${key}`);
      const backTo = new URL(anon.location || "/", BASE).searchParams.get("return_to") || "";
      ok(anon.status === 303 && backTo.startsWith("/admin/find?") && backTo.includes(`for=${key}`), `B 세션 없는 찾기의 로그인 복귀 주소에 for=${key} 가 남는다 (${backTo})`);
    }
    const many = await follow(fx, await send(fx, "/admin/find", { q: "같은 이름 모임", for: "rollback" }, A), A);
    const manyMain = mainOf(many.text);
    const hrefs = [...manyMain.matchAll(/<td class="adcMainCell" data-label="가계부"><a href="([^"]+)"/g)].map((m) => m[1]);
    ok(many.status === 200 && hrefs.length === 2 && hrefs.every((href) => href.startsWith("/backup/rollback-candidates?household_id=")) && [R[3].id, R[4].id].every((id) => hrefs.some((href) => href.includes(id))) && manyMain.includes("가계부를 누르면 그 가계부의 ‘복구’ 화면으로 가요"), `B 여럿이면 결과 표의 가계부 링크가 ‘복구’ 화면으로, 안내 한 줄 (${hrefs.join(" ")})`);
    for (const bad of ["Backup", "backup/../admin", "/backup", "import_history"]) {
      const posted = await send(fx, "/admin/find", { q: one, for: bad }, A);
      ok(posted.status === 303 && !posted.location.includes("for="), `B 허용 밖 for(${bad}) 는 잇지 않는다 (${posted.location})`);
    }
  });

  await section("B 세션이 끝난 뒤 보낸 찾기", async () => {
    // 고르기를 열어 둔 사이 관리자 세션이 끝나 찾기를 보내면, 로그인 뒤 그 화면의 고르기로(찾던 글은 복귀 주소에 싣지 않는다 — for 는 허용 목록만).
    for (const [values, returnTo] of [
      [{ q: "abc-v155", for: "transactions" }, "/?legacy=1&tab=transactions"], [{ q: "abc-v155", for: "calendar" }, "/?legacy=1&tab=calendar"],
      [{ q: "abc-v155", for: "backup" }, "/backup"], [{ q: "abc-v155", for: "import-history" }, "/backup/import-history"], [{ q: "abc-v155", for: "rollback" }, "/backup/rollback-candidates"],
      [{ q: "abc-v155" }, ""], [{ q: "abc-v155", for: "evil" }, ""], [{ q: "abc-v155", for: "/backup" }, ""],
    ]) {
      for (const [who, cookie] of [["세션 없음", ""], ["사용자 세션", U]]) {
        const reply = await send(fx, "/admin/find", values, cookie);
        const expectedLocation = returnTo ? `/admin-view?return_to=${encodeURIComponent(returnTo)}` : "/admin-view";
        ok(reply.status === 303 && reply.location === expectedLocation && !reply.location.includes("abc-v155"), `B ${who} 찾기 POST(for=${values.for || "없음"}) 는 ${returnTo ? `로그인 뒤 ${returnTo}` : "관리자 로그인"} 으로 (${reply.status} ${reply.location})`);
      }
    }
    // 로그인하면 그 고르기로 돌아온다(복귀 주소 그대로).
    resetIsolateState();
    const login = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/backup" }).toString() }), fx.env, ctx);
    const landing = login.headers.get("location") || "";
    ok(login.status === 303 && new URL(landing, BASE).pathname + new URL(landing, BASE).search === "/backup", `B 로그인 뒤 복귀 주소(/backup)로 돌아간다 (${login.status} ${landing})`);
  });

  // ── C 가계부를 고른 옛 화면 ────────────────────────────────────────────────
  await section("C 고정 머리(탭 아홉)", async () => {
    for (const tab of ["", ...TABS.map(([key]) => key)]) {
      for (const month of ["", "2026-07"]) {
        const path = `/?legacy=1${tab ? `&tab=${tab}` : ""}&household_id=house-home${month ? `&month=${month}` : ""}`;
        const reply = await get(fx, path, A);
        const fixed = (reply.text.match(/<div class="field adlFixedField">[\s\S]*?<\/div><input type="hidden" name="household_id" value="[^"]*"\/><\/div>/) || [""])[0];
        const other = tab ? amp(`/?legacy=1&tab=${tab}${month ? `&month=${month}` : ""}`) : "/admin/households";
        // 속성 차례와 상관없이 household_id 를 고르는 select 가 없다(파일 탭의 두 번째 고르기 importHouseholdSelect 포함 — Codex 처음 검토 검사 지적).
        ok(reply.status === 200 && !/<select\b[^>]*\bname="household_id"/.test(reply.text) && !reply.text.includes('id="importHouseholdSelect"') && !reply.text.includes("전체 가계부</option>"), `C ${path} 가계부 select 가 없다 (${reply.status})`);
        // 폼마다 household_id 는 많아야 하나(숨은 칸이 둘이면 서버는 첫 값을 읽는다 — 겹치면 안 된다).
        const doubled = (reply.text.match(/<form\b[\s\S]*?<\/form>/g) || []).filter((form) => (form.match(/\bname="household_id"/g) || []).length > 1);
        eq(doubled.length, 0, `C ${path} 폼마다 household_id 는 많아야 하나`);
        ok(fixed.includes('<b class="adlFixedName" title="우리집 생활비">우리집 생활비</b>') && fixed.includes('<span class="adlBadge web">웹</span>') && fixed.includes('<span class="adlFixedId" title="house-home">house-ho</span>'), `C ${path} 고정 머리: 이름·종류·id 앞자리`);
        ok(fixed.includes('<a href="/admin/households/house-home">가계부 상세</a>') && fixed.includes(`<a href="${other}">다른 가계부</a>`), `C ${path} 고정 머리: ‘가계부 상세’·‘다른 가계부’(→ ${tab ? "그 탭의 고르기" : "가계부 목록"})`);
        const filter = (reply.text.match(/<form method="get" action="\/" class="calmFilters">[\s\S]*?<\/form>/) || [""])[0];
        ok(filter.includes(fixed) && fixed.endsWith('<input type="hidden" name="household_id" value="house-home"/></div>') && filter.includes('name="month"') && filter.includes('name="type"') && filter.includes('name="q"'), `C ${path} 거르기 폼: 숨은 household_id + 월·구분·검색 그대로`);
        eq((filter.match(/\bname="household_id"/g) || []).length, 1, `C ${path} 거르기 폼의 household_id 는 하나`);
        // 거르기 폼을 실제로 보낸다(폼의 칸 그대로 GET /) — 같은 가계부·같은 탭의 옛 관리 화면에 머문다(예전에는 legacy 가 빠져 공개 첫 화면으로 갔다 — Codex 처음
        // 검토 P1).
        const params = formParams(filter);
        const submitted = await get(fx, `/?${params.toString()}`, A);
        ok(params.get("legacy") === "1" && params.get("tab") === (tab || "overview") && params.getAll("household_id").join(",") === "house-home", `C ${path} 거르기 폼이 보내는 칸: legacy=1·tab·household_id 하나 (${params.toString().slice(0, 160)})`);
        ok(submitted.status === 200 && submitted.text.includes('id="adlFixedHousehold"') && submitted.text.includes('<input type="hidden" name="household_id" value="house-home"/>') && submitted.text.includes('<aside id="adcNav"') === reply.text.includes('<aside id="adcNav"') && submitted.text.includes('class="calmFilters"'), `C ${path} 거르기 폼을 보내도 같은 가계부의 옛 관리 화면 (${submitted.status})`);
        ok(reply.text.includes(`<a class="btn ghost" href="${amp(`/?legacy=1&household_id=house-home&tab=${tab || "overview"}`)}">초기화</a>`), `C ${path} 초기화는 고른 가계부·탭에 머문다`);
        ok(reply.text.includes('<style id="adminLedgerStyleV229155">') && !reply.text.includes("현재 모든 가계부의 기록을 합쳐 보고 있습니다"), `C ${path} 고정 머리 style, 합친 보기 안내 없음`);
      }
    }
    const trip = await get(fx, "/?legacy=1&tab=calendar&household_id=house-trip&month=2026-07", A);
    ok(trip.text.includes('<b class="adlFixedName" title="7월 제주여행">7월 제주여행</b>') && trip.text.includes('<input type="hidden" name="household_id" value="house-trip"/>') && !trip.text.includes('value="house-home"/></div>'), "C 다른 가계부(house-trip)도 그 가계부를 고정한다");
    const room = await get(fx, `/?legacy=1&tab=transactions&household_id=${R[12].id}`, A);
    ok(room.text.includes('<span class="adlBadge room">단톡방</span>') && room.text.includes(`<span class="adlFixedId" title="${R[12].id}">${R[12].id.slice(0, 8)}</span>`), "C 단톡방 가계부는 단톡방 표");
    // id 꼴로는 웹 가계부지만 단톡방이 이어진 가계부(‘단톡방연결 초대코드’) — 고정 머리의 종류는 가계부 상세와 같은 근거(이어진 단톡방 수)로 단톡방
    // (Codex 처음 검토 P2 — 예전에는 id 꼴만 보고 ‘웹’).
    const linked = R[7].id;
    const linkRow = { key: kakaoGroupLinkItemSettingsKey("v155-linked-room"), value: JSON.stringify({ group_key: "v155-linked-room", household_id: linked, household_name: "방", invite_code: "", linked_by: "", linked_at: "2026-11-01T00:00:00.000Z" }) };
    const plainWeb = await get(fx, `/?legacy=1&tab=transactions&household_id=${linked}`, A);
    ok(plainWeb.text.includes('<span class="adlBadge web">웹</span>'), "C (장면) 이어진 단톡방이 없으면 웹 표");
    db.accountbook_settings.push(linkRow);
    try {
      const linkedPage = await get(fx, `/?legacy=1&tab=transactions&household_id=${linked}`, A);
      const detail = await get(fx, `/admin/households/${linked}`, A);
      ok(linkedPage.text.includes('<span class="adlBadge room">단톡방</span>') && detail.text.includes('class="adcBadge room">단톡방'), "C 단톡방이 이어진 웹 꼴 가계부는 고정 머리도 상세처럼 단톡방 표");
    } finally { db.accountbook_settings.splice(db.accountbook_settings.indexOf(linkRow), 1); }
    // 옛 연결표(kakao_group_links)에 이 가계부로 가는 방이 아주 많을 때(Codex 재검토 P1 — 예전에는 고정 머리의 종류 하나를 위해 방마다 새 연결 줄을 100곳씩
    // 끝까지 대조해 요청당 DB 몫을 다 쓰고 500): 이어진 방 하나를 찾는 대로 끝내고(대조 한 번), 두 번 대조해도 못 정하면 ‘종류 확인 못 함’ — 어느 쪽이든
    // 기록 표가 그대로 나온다. 가계부 상세는 V22.9.156 부터 대조 10번(1,000곳)까지만 센다(이 장면 밖 — validate-v229156-admin-scope D).
    const LEGACY_KEY = kakaoGroupLinksSettingsKey();
    const legacyBefore = db.accountbook_settings.filter((row) => row.key === LEGACY_KEY);
    const ROOMS = Array.from({ length: 5000 }, (_, i) => `v155-legacy-room-${i}`);
    const legacyMap = Object.fromEntries(ROOMS.map((groupKey) => [groupKey, { household_id: "house-home", household_name: "우리집 생활비", invite_code: "", linked_by: "", linked_at: "2026-10-01T00:00:00.000Z" }]));
    const elsewhereRows = ROOMS.map((groupKey) => ({ key: kakaoGroupLinkItemSettingsKey(groupKey), value: JSON.stringify({ group_key: groupKey, household_id: "house-trip", household_name: "제주", invite_code: "", linked_by: "", linked_at: "2026-11-01T00:00:00.000Z" }) }));
    const ledgerPath = "/?legacy=1&tab=transactions&household_id=house-home&month=2026-07";
    const bodyOk = (reply) => reply.status === 200 && reply.text.includes('class="ledgerTable"') && reply.text.includes("tx-expense-1") && reply.text.includes('id="adlFixedHousehold"');
    const UNKNOWN_BADGE = '<span class="adlBadge unknown" title="이어진 단톡방을 다 확인하지 못했어요. 가계부 상세에서 다시 봐요.">종류 확인 못 함</span>';
    const plainLedger = await counted(() => get(fx, ledgerPath, A));
    ok(bodyOk(plainLedger) && plainLedger.text.includes('<span class="adlBadge web">웹</span>'), `C (장면) 옛 연결이 없으면 웹 표·기록 표 (${plainLedger.status} DB ${plainLedger.calls})`);
    keepSettings(db, (row) => row.key !== LEGACY_KEY);
    db.accountbook_settings.push({ key: LEGACY_KEY, value: JSON.stringify(legacyMap) });
    try {
      // (가) 새 연결 줄이 없는 방 5,000곳 — 첫 대조(100곳)에서 이어진 방을 찾아 끝낸다.
      const manyLegacy = await counted(() => get(fx, ledgerPath, A));
      ok(bodyOk(manyLegacy) && manyLegacy.text.includes('<span class="adlBadge room">단톡방</span>') && manyLegacy.calls <= plainLedger.calls + 1, `C 옛 연결 5,000곳(새 줄 없음): 단톡방 표·기록 표, 대조 한 번 (${manyLegacy.status} DB ${manyLegacy.calls} · 연결 없을 때 ${plainLedger.calls})`);
      // (나) 같은 방들의 새 연결 줄이 모두 다른 가계부로 간다 — 두 번 대조해도 못 정하면 ‘종류 확인 못 함’(웹으로 보이지 않는다), 기록 표는 그대로.
      for (const row of elsewhereRows) db.accountbook_settings.push(row);
      try {
        const undecided = await counted(() => get(fx, ledgerPath, A));
        ok(bodyOk(undecided) && undecided.text.includes(UNKNOWN_BADGE) && !/<span class="adlBadge (web|room|personal)">/.test(undecided.text) && undecided.calls <= plainLedger.calls + 2, `C 옛 연결 5,000곳(새 줄은 다른 가계부): ‘종류 확인 못 함’·기록 표, 대조 두 번까지 (${undecided.status} DB ${undecided.calls} · 연결 없을 때 ${plainLedger.calls})`);
      } finally { const drop = new Set(elsewhereRows); keepSettings(db, (row) => !drop.has(row)); }
    } finally {
      keepSettings(db, (row) => row.key !== LEGACY_KEY);
      for (const row of legacyBefore) db.accountbook_settings.push(row);
    }
    // (다) 연결 줄을 읽지 못하면 ‘종류 확인 못 함’(예전에는 0 으로 셈해 웹 표), 기록 표는 그대로.
    const readFail = await failing(({ table, search }) => table === "accountbook_settings" && search.includes("kakao_group_link_v2254"), () => get(fx, ledgerPath, A));
    ok(bodyOk(readFail) && readFail.text.includes(UNKNOWN_BADGE), `C 연결 줄을 읽지 못하면 ‘종류 확인 못 함’·기록 표 (${readFail.status})`);
    // id·이름으로 단톡방인 가계부는 대조하지 않는다 — 읽기가 실패해도 단톡방 표.
    const roomFail = await failing(({ table, search }) => table === "accountbook_settings" && search.includes("kakao_group_link_v2254"), () => get(fx, `/?legacy=1&tab=transactions&household_id=${R[12].id}`, A));
    ok(roomFail.status === 200 && roomFail.text.includes('<span class="adlBadge room">단톡방</span>'), `C 단톡방 꼴 가계부는 연결 줄을 읽지 못해도 단톡방 표 (${roomFail.status})`);
    // 주소의 가계부 id 다듬기(Codex 처음 검토 P2): 앞뒤 빈칸은 떼고, 대문자로 적은 uuid 는 소문자로 — 같은 가계부를 고정하고 숨은 칸·링크도 다듬은 값.
    // 빈칸뿐이면 가계부를 고르지 않은 것(그 탭의 고르기).
    const spaced = await get(fx, "/?legacy=1&tab=transactions&household_id=%20house-home%20", A);
    // 되돌아갈 주소(숨은 return_to = 요청 주소 그대로 — 그 주소도 다시 열 때 같은 다듬기를 거친다)만 빼고 본다.
    const withoutReturn = (html) => String(html || "").replace(/<input type="hidden" name="return_to" value="[^"]*"\/>/g, "");
    ok(spaced.status === 200 && spaced.text.includes('<input type="hidden" name="household_id" value="house-home"/>') && spaced.text.includes('<a href="/admin/households/house-home">가계부 상세</a>') && !withoutReturn(spaced.text).includes("%20house-home") && !withoutReturn(spaced.text).includes("house-home%20") && !spaced.text.includes('value=" house-home'), "C 앞뒤 빈칸이 붙은 household_id 는 뗀 값으로 고정(링크·숨은 칸 모두)");
    const upper = await get(fx, `/?legacy=1&tab=calendar&household_id=${R[12].id.toUpperCase()}`, A);
    ok(upper.status === 200 && upper.text.includes(`<input type="hidden" name="household_id" value="${R[12].id}"/>`) && upper.text.includes(`<span class="adlFixedId" title="${R[12].id}">`) && !withoutReturn(upper.text).includes(R[12].id.toUpperCase()), "C 대문자 uuid 는 소문자로 고정(찾지 못함이 아니다 — 링크·숨은 칸 모두)");
    const blank = await get(fx, "/?legacy=1&tab=transactions&household_id=%20%20", A);
    ok(blank.status === 200 && mainOf(blank.text).includes(LEAD) && !blank.text.includes('id="adlFixedHousehold"'), "C 빈칸뿐인 household_id 는 기록 관리의 가계부 고르기");
  });

  await section("C 파일 탭의 업로드 대상", async () => {
    // 파일 탭에 있던 두 번째 가계부 고르기(importHouseholdSelect)를 뺐다 — 올리는 곳은 위 ‘가계부’ 칸(고정 머리)의 가계부 하나(Codex 처음 검토 P1).
    const reply = await get(fx, "/?legacy=1&tab=import&household_id=house-trip", A);
    ok(reply.status === 200 && !reply.text.includes('id="importHouseholdSelect"') && !/<select\b[^>]*\bname="household_id"/.test(reply.text), "C 파일 탭에 가계부 고르기가 없다");
    ok(reply.text.includes('현재 업로드 대상: <b id="importTargetName">7월 제주여행</b> — 위 ‘가계부’ 칸의 가계부예요.') && reply.text.includes("위 ‘가계부’ 칸의 가계부에 올립니다. 다른 가계부에 올리려면 그 칸의 ‘다른 가계부’ 를 누르세요."), "C 파일 탭: 업로드 대상 = 고정 머리의 가계부(이름)·안내");
    ok(reply.text.includes('window.__IMPORT_HOUSEHOLD_ID__="house-trip";') && reply.text.includes('<input type="hidden" name="household_id" value="house-trip"/>'), "C 파일 탭의 업로드 스크립트가 쓰는 가계부 = 고른 가계부");
    // 업로드 스크립트를 실제로 돌려 보낸 본문의 가계부를 본다(Codex 재검토 검사 지적 — 화면의 값만 보면 스크립트가 다른 id 를 실어도 통과한다). 화면에 있는
    // id 의 요소만 돌려주는 문서 흉내 + 보낸 요청을 받아 두는 fetch 흉내로, 두 가계부 각각의 파일 탭에서 부른다.
    for (const hid of ["house-trip", "house-home"]) {
      const pageHtml = hid === "house-trip" ? reply.text : (await get(fx, `/?legacy=1&tab=import&household_id=${hid}`, A)).text;
      const uploadScript = [...pageHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((code) => code.includes("function uploadImportRows")) || "";
      const sent = [];
      const elements = new Map();
      const element = (id) => ({ id, value: id === "importText" ? "날짜,금액,메모\n2026-07-01,1000,시험" : "", innerHTML: "", textContent: "", className: "", style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, removeAttribute() {} });
      const context = {
        console: { log() {}, error() {}, warn() {} }, TextDecoder, setTimeout, clearTimeout, JSON,
        document: { getElementById: (id) => (pageHtml.includes(`id="${id}"`) ? (elements.get(id) || elements.set(id, element(id)).get(id)) : null), querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
        fetch: async (url, init) => { sent.push({ url, init }); return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, inserted: 1, skipped: 0 }) }; },
      };
      context.window = context;
      let ran = "";
      try {
        vm.createContext(context);
        vm.runInContext(uploadScript, context);
        await vm.runInContext("uploadImportRows()", context);
      } catch (error) { ran = String(error?.message || error).slice(0, 120); }
      const body = sent[0] ? JSON.parse(String(sent[0].init?.body || "{}")) : {};
      ok(Boolean(uploadScript) && !ran && sent.length === 1 && sent[0].url === "/admin/import/json" && body.household_id === hid && body.raw_text === "날짜,금액,메모\n2026-07-01,1000,시험", `C 파일 탭(${hid})의 업로드 스크립트가 보내는 household_id = 고른 가계부 (${ran || `${sent.length}번 ${JSON.stringify(body).slice(0, 100)}`})`);
    }
  });

  await section("C 파일 화면·CSV 의 대문자 uuid", async () => {
    // 파일 화면 셋과 CSV 둘도 옛 탭과 같은 다듬기(앞뒤 빈칸 떼기, uuid 꼴이면 소문자)로 주소의 가계부를 읽는다(Codex 재검토 P2 — 예전에는 파일 화면이
    // 대문자 주소를 ‘가계부를 다시 선택해 주세요’(404)로 받았다). CSV 둘은 운영 DB 의 uuid 칸이 대소문자와 상관없이 찾지만 메모리 픽스처는 글자로 견주므로,
    // 같은 다듬기를 거쳐 읽는지를 여기서 본다.
    const hid = R[12].id;
    const UP = hid.toUpperCase();
    const added = [
      { id: uuidOf("v155-upper-web"), household_id: hid, user_id: R[12].owner, transaction_date: "2026-12-03", type: "expense", amount: 4100, category: "식비", memo: "대문자 장면 기록", payment_method: "카드", source: "web", raw_text: "대문자 장면 기록 4100", created_at: "2026-12-03T01:00:00.000Z" },
      { id: uuidOf("v155-upper-import"), household_id: hid, user_id: R[12].owner, transaction_date: "2026-12-03", type: "expense", amount: 4200, category: "식비", memo: "대문자 장면 가져온 기록", payment_method: "카드", source: "my_import", raw_text: "대문자 장면 가져온 기록 4200", created_at: "2026-12-03T01:00:00.000Z" },
    ];
    for (const row of added) db.transactions.push(row);
    try {
      for (const path of ["/backup", "/backup/import-history", "/backup/rollback-candidates"]) {
        const lower = await get(fx, `${path}?household_id=${hid}&month=2026-12`, A);
        const upper = await get(fx, `${path}?household_id=${UP}&month=2026-12`, A);
        const spaced = await get(fx, `${path}?household_id=%20${UP}%20&month=2026-12`, A);
        ok(lower.status === 200 && !lower.text.includes("가계부를 다시 선택해 주세요") && lower.text.includes(hid), `C ${path} 소문자 uuid 는 그 가계부 (${lower.status})`);
        ok(upper.status === 200 && !upper.text.includes("가계부를 다시 선택해 주세요") && upper.text.includes(hid), `C ${path} 대문자 uuid 도 그 가계부(‘다시 선택’ 이 아니다) (${upper.status})`);
        ok(spaced.status === 200 && !spaced.text.includes("가계부를 다시 선택해 주세요") && spaced.text.includes(hid), `C ${path} 앞뒤 빈칸 + 대문자 uuid 도 그 가계부 (${spaced.status})`);
      }
      for (const [path, memo] of [["/admin/csv", "대문자 장면 기록"], ["/backup/import-history.csv", "대문자 장면 가져온 기록"]]) {
        const lower = await get(fx, `${path}?household_id=${hid}&month=2026-12`, A);
        const upper = await get(fx, `${path}?household_id=${UP}&month=2026-12`, A);
        ok(lower.status === 200 && lower.text.includes(memo), `C ${path} 소문자 uuid 는 그 가계부의 기록을 담는다 (${lower.status})`);
        ok(upper.status === 200 && upper.text.includes(memo) && upper.text === lower.text, `C ${path} 대문자 uuid 도 같은 CSV (${upper.status} ${upper.text.length}/${lower.text.length})`);
      }
    } finally { db.transactions = db.transactions.filter((row) => !added.includes(row)); }
  });

  await section("C 관리자 기록 하나 수정·삭제는 고른 가계부의 기록만", async () => {
    // 관리자 세션의 기록 하나 수정·삭제는 폼의 household_id(서로 다른 값 여럿·빈 값·없음은 안 됨)가 그 기록의 가계부와 같을 때만(Codex 처음 검토 P1 —
    // 예전에는 기록 행의 가계부로 처리해 A 화면의 폼에 B 의 기록 id 가 들어가면 B 의 기록을 고치거나 지웠다). 거절하면 아무것도 쓰지 않는다.
    const SCOPE_ERR = "지금 고른 가계부에서 이 기록을 찾지 못해 처리하지 않았습니다. 화면을 새로고침해 주세요.";
    // 이 장면만의 기록 넷(다른 장면의 TX 를 건드리지 않는다): 앞 셋 = 우리집 생활비, 끝 = 7월 제주여행.
    const SX = ["scope-home-1", "scope-home-2", "scope-home-3", "scope-trip-1"].map((label) => uuidOf(`v155-${label}`));
    for (const [i, id] of SX.entries()) {
      db.transactions.push({ id, household_id: i < 3 ? "house-home" : "house-trip", user_id: "user-bin", transaction_date: `2026-07-1${i}`, type: "expense", amount: 20000 + i, category: i < 3 ? "식비" : "여행", memo: `가계부 확인 장면 ${i}`, payment_method: "카드", source: "web", raw_text: `가계부 확인 장면 ${i}`, created_at: "2026-07-10T00:00:00.000Z" });
    }
    const decoded = (location) => decodeURIComponent(String(location || "")).replace(/\+/g, " ");
    const page = await get(fx, "/?legacy=1&tab=transactions&household_id=house-home&month=2026-07", A);
    const deleteForm = (page.text.match(/<form method="post" action="\/admin\/delete"[^>]*>[\s\S]*?<\/form>/) || [""])[0];
    const hidden = [...deleteForm.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"\/>/g)].map((m) => [m[1], m[2].replace(/&amp;/g, "&")]);
    ok(hidden.filter(([name]) => name === "household_id").length === 1 && hidden.find(([name]) => name === "household_id")?.[1] === "house-home", "C 줄마다 삭제 폼의 household_id 는 하나, 고른 가계부");
    const base = hidden.filter(([name]) => name !== "id" && name !== "household_id");
    const snapshot = () => JSON.stringify(db.transactions);
    const rowOf = (id) => db.transactions.find((row) => String(row.id) === id) || null;
    const editValues = (row, householdValues, changes = {}) => {
      const fields = { id: row.id, month: "2026-07", return_to: "/?legacy=1&tab=transactions&household_id=house-home&month=2026-07", type: row.type, transaction_date: row.transaction_date, amount: String(row.amount), memo: row.memo ?? "", category: row.category ?? "", payment_method: row.payment_method ?? "", user_id: row.user_id, ...changes };
      for (const key of ["type", "transaction_date", "amount", "category", "memo", "payment_method", "user_id"]) fields[`orig_${key}`] = String(row[key] ?? "");
      return [...Object.entries(fields), ...householdValues.map((value) => ["household_id", value])];
    };
    // 가계부 칸의 꼴마다 기대: 다른 가계부의 기록 = 이 판의 안내, 서로 다른 값 둘 = ‘가계부가 둘 이상’, 빈 값·없음 = 예전 안내 ‘가계부를 선택하세요.’(수정·삭제
    // 같은 문장 — Codex 재검토 P1). [빈 값, A]·[A, 빈 값] 은 A 하나로 본다(처리기 넷 모두 — Codex 재검토 P2). 거절 동안 저장소 쓰기는 없다.
    const CASES = [
      ["다른 가계부의 기록 id", SX[3], ["house-home"], SCOPE_ERR],
      ["서로 다른 household_id 둘", SX[1], ["house-home", "house-trip"], MANY_ERR],
      ["서로 다른 household_id 둘(뒤가 기록의 가계부)", SX[1], ["house-trip", "house-home"], MANY_ERR],
      ["빈 household_id", SX[1], [""], "가계부를 선택하세요."],
      ["household_id 없음", SX[1], [], "가계부를 선택하세요."],
      ["빈 값과 다른 가계부(앞이 빈 값)", SX[1], ["", "house-trip"], SCOPE_ERR],
      ["다른 가계부와 빈 값(뒤가 빈 값)", SX[1], ["house-trip", ""], SCOPE_ERR],
    ];
    for (const [what, txId, householdValues, expected] of CASES) {
      const before = snapshot();
      const removed = await writesDuring(() => send(fx, "/admin/delete", [...base, ["id", txId], ...householdValues.map((value) => ["household_id", value])], A));
      ok(removed.status === 303 && decoded(removed.location).includes(`err=${expected}`) && snapshot() === before && removed.writes.length === 0, `C 관리자 삭제: ${what} 은 거절(‘${expected.slice(0, 14)}…’), 쓰기 없음 (${removed.status} ${decoded(removed.location).slice(0, 100)} 쓰기 ${removed.writes.join(",")})`);
      const edited = await writesDuring(() => send(fx, "/admin/update", editValues(rowOf(txId), householdValues, { memo: "고치면 안 되는 메모" }), A));
      ok(edited.status === 303 && decoded(edited.location).includes(`err=${expected}`) && snapshot() === before && edited.writes.length === 0, `C 관리자 수정: ${what} 은 거절(‘${expected.slice(0, 14)}…’), 쓰기 없음 (${edited.status} ${decoded(edited.location).slice(0, 100)} 쓰기 ${edited.writes.join(",")})`);
    }
    // 없는 기록 id 와 다른 가계부의 기록 id 는 관리자에게 같은 답(상태·복귀 주소·안내가 글자까지 같다 — 둘을 가를 수 없다, Codex 재검토 P1). JSON 은 둘 다 404.
    const missing = uuidOf("v155-scope-missing");
    for (const [path, valuesOf] of [["/admin/delete", (txId) => [...base, ["id", txId], ["household_id", "house-home"]]], ["/admin/update", (txId) => editValues(rowOf(SX[3]), ["house-home"], { id: txId, memo: "고치면 안 되는 메모" })]]) {
      const before = snapshot();
      const other = await writesDuring(() => send(fx, path, valuesOf(SX[3]), A));
      const none = await writesDuring(() => send(fx, path, valuesOf(missing), A));
      ok(other.status === 303 && none.status === other.status && none.location === other.location && decoded(other.location).includes(`err=${SCOPE_ERR}`) && snapshot() === before && other.writes.length + none.writes.length === 0, `C 관리자 ${path}: 없는 기록과 다른 가계부의 기록이 같은 답 (${other.status}/${none.status} ${decoded(other.location).slice(0, 70)} | ${decoded(none.location).slice(0, 70)})`);
    }
    for (const [what, txId] of [["다른 가계부의 기록", SX[3]], ["없는 기록", missing]]) {
      const before = snapshot();
      const json = await writesDuring(() => send(fx, "/admin/delete", [["id", txId], ["household_id", "house-home"]], A, { headers: { accept: "application/json" } }));
      ok(json.status === 404 && JSON.parse(json.text || "{}").error === "record_not_found" && snapshot() === before && json.writes.length === 0, `C 관리자 JSON 삭제: ${what} 은 404, 쓰기 없음 (${json.status})`);
    }
    const jsonMany = await writesDuring(() => send(fx, "/admin/delete", [["id", SX[0]], ["household_id", "house-home"], ["household_id", "house-trip"]], A, { headers: { accept: "application/json" } }));
    ok(jsonMany.status === 400 && JSON.parse(jsonMany.text || "{}").error === "invalid_scope" && rowOf(SX[0]) && jsonMany.writes.length === 0, `C 관리자 JSON 삭제: 서로 다른 household_id 둘은 400, 쓰기 없음 (${jsonMany.status})`);
    // 고른 가계부의 기록이면 예전처럼 고치고 지운다(같은 값을 두 번 적어도 하나로 본다).
    const edited = await send(fx, "/admin/update", editValues(rowOf(SX[2]), ["house-home", "house-home"], { memo: "관리자가 고친 메모" }), A);
    ok(edited.status === 303 && !decoded(edited.location).includes("err=") && rowOf(SX[2])?.memo === "관리자가 고친 메모", `C 고른 가계부의 기록은 예전처럼 고친다(같은 household_id 두 번은 하나로) (${decoded(edited.location).slice(0, 100)})`);
    const removed = await send(fx, "/admin/delete", [...base, ["id", SX[1]], ["household_id", "house-home"]], A);
    ok(removed.status === 303 && !decoded(removed.location).includes("err=") && !rowOf(SX[1]) && rowOf(SX[3]), `C 고른 가계부의 기록은 예전처럼 지운다(다른 가계부 기록은 그대로) (${decoded(removed.location).slice(0, 100)})`);
    // [빈 값, 고른 가계부]·[고른 가계부, 빈 값] 은 고른 가계부 하나로 본다(예전에는 수정이 첫 값만 읽어 앞이 빈 값이면 ‘가계부를 선택하세요.’ 였다).
    for (const [householdValues, memo] of [[["", "house-home"], "빈 값 앞 관리자 메모"], [["house-home", ""], "빈 값 뒤 관리자 메모"]]) {
      const fixed = await send(fx, "/admin/update", editValues(rowOf(SX[2]), householdValues, { memo }), A);
      ok(fixed.status === 303 && !decoded(fixed.location).includes("err=") && rowOf(SX[2])?.memo === memo, `C 관리자 수정: [${householdValues.map((v) => v || "빈 값").join(", ")}] 은 고른 가계부로 고친다 (${decoded(fixed.location).slice(0, 100)})`);
    }
    // 관리자 로그인과 사용자 로그인이 함께 있는 브라우저(운영자)의 사용자 앱 폼: 그 기록의 가계부 하나를 실어 보내므로 그대로 고치고 지운다(Codex 재검토
    // 검사 지적 — 관리자 세션이 먼저라 관리자 기준으로 확인한다).
    const both = `${A}; ${U}`;
    const userEdit = await send(fx, "/admin/update", editValues(rowOf(SX[0]), ["house-home"], { memo: "두 로그인으로 고친 메모" }), both);
    ok(userEdit.status === 303 && !decoded(userEdit.location).includes("err=") && rowOf(SX[0])?.memo === "두 로그인으로 고친 메모", `C 두 로그인(관리자+사용자)의 정상 수정 폼은 그대로 고친다 (${decoded(userEdit.location).slice(0, 100)})`);
    const userJson = await send(fx, "/admin/delete", [["id", SX[0]], ["household_id", "house-home"]], both, { headers: { accept: "application/json" } });
    const userJsonBody = JSON.parse(userJson.text || "{}");
    ok(userJson.status === 200 && userJsonBody.ok === true && userJsonBody.deleted === true && !rowOf(SX[0]), `C 두 로그인의 정상 JSON 삭제는 그대로 지운다 (${userJson.status} ${userJson.text.slice(0, 80)})`);
    const tailDelete = await send(fx, "/admin/delete", [...base, ["id", SX[2]], ["household_id", "house-home"], ["household_id", ""]], A);
    ok(tailDelete.status === 303 && !decoded(tailDelete.location).includes("err=") && !rowOf(SX[2]) && rowOf(SX[3]), `C 관리자 삭제: [고른 가계부, 빈 값] 은 고른 가계부로 지운다 (${decoded(tailDelete.location).slice(0, 100)})`);
    // 빠른 기록(관리자 입력)도 같은 규칙: 서로 다른 둘이면 저장하지 않고, [빈 값, 고른 가계부] 는 고른 가계부에 저장한다(Codex 재검토 P2 — 예전에는 첫 값).
    const quick = (householdValues, memo) => [["month", "2026-07"], ["return_to", "/?legacy=1&tab=transactions&household_id=house-home&month=2026-07"], ["type", "expense"], ["transaction_date", "2026-07-15"], ["amount", "3300"], ["category", "식비"], ["memo", memo], ["payment_method", "카드"], ["user_id", "user-bin"], ...householdValues.map((value) => ["household_id", value])];
    const quickBefore = snapshot();
    const quickMany = await writesDuring(() => send(fx, "/admin/transactions", quick(["house-home", "house-trip"], "두 가계부 빠른 기록"), A));
    ok(quickMany.status === 303 && decoded(quickMany.location).includes(`err=${MANY_ERR}`) && snapshot() === quickBefore && quickMany.writes.length === 0, `C 빠른 기록: 서로 다른 household_id 둘은 저장하지 않는다 (${quickMany.status} ${decoded(quickMany.location).slice(0, 100)})`);
    const quickBlank = await send(fx, "/admin/transactions", quick(["", "house-home"], "빈 값 앞 빠른 기록"), A);
    const quickRow = db.transactions.find((row) => row.memo === "빈 값 앞 빠른 기록") || null;
    ok(quickBlank.status === 303 && !decoded(quickBlank.location).includes("err=") && quickRow?.household_id === "house-home", `C 빠른 기록: [빈 값, 고른 가계부] 는 고른 가계부에 저장한다 (${decoded(quickBlank.location).slice(0, 100)} → ${quickRow?.household_id || "없음"})`);
    if (quickRow) db.transactions = db.transactions.filter((row) => row !== quickRow);
  });

  await section("C 기록 관리의 접힌 두 패널", async () => {
    const reply = await get(fx, "/?legacy=1&tab=transactions&household_id=house-home&month=2026-07", A);
    const html = reply.text;
    ok(reply.status === 200 && html.includes('<details class="adlFold adlQuickFold" id="adlQuickAddFold"><summary>이 가계부에 기록 넣기(관리자 입력)</summary>'), "C 빠른 기록 입력은 닫힌 접기(‘이 가계부에 기록 넣기(관리자 입력)’)");
    ok(html.includes('<details class="adlFold adlBulkFold" id="adlBulkFold"><summary>선택한 기록 한꺼번에 바꾸기</summary>'), "C 선택 기록 일괄 바꾸기는 닫힌 접기(‘선택한 기록 한꺼번에 바꾸기’)");
    eq((html.match(/<details\b[^>]*\bopen\b[^>]*>/g) || []).join(" "), "", "C 열린 채로 그리는 접기가 없다");
    ok(html.includes('.adlFold>summary::after{content:"열기"') && html.includes('.adlFold[open]>summary::after{content:"접기"}'), "C 두 접기의 머리에 ‘열기’·‘접기’ 표가 붙는다(옛 화면 CSS 가 summary 의 펼침 표시를 지운다)");
    const quickFold = between(html, 'id="adlQuickAddFold"', "</details>");
    ok(quickFold.includes('<form method="post" action="/admin/transactions"') && quickFold.includes('<input type="hidden" name="household_id" value="house-home"/>'), "C 빠른 기록 폼은 접기 안, 고른 가계부로 저장");
    const bulkStart = html.indexOf('id="adlBulkFold"');
    const bulkEnd = html.indexOf("</details></details>", bulkStart);
    const bulkFold = bulkStart > 0 && bulkEnd > bulkStart ? html.slice(bulkStart, bulkEnd) : "";
    ok(bulkFold.includes('class="bulkQuickPanel"') && bulkFold.includes('<form id="bulkForm" method="post" action="/admin/bulk"'), "C 일괄 유형 바꾸기·일괄 수정/삭제 폼은 접기 안");
    const tableAt = html.indexOf('class="ledgerTable"');
    ok(tableAt > bulkEnd && bulkEnd > 0 && html.slice(tableAt).includes("openTxEdit(") && html.slice(tableAt).includes("tx-expense-1") && !html.slice(tableAt).includes("tx-trip-1"), "C 기록 표·줄마다 수정은 접기 밖에 그대로(그 가계부 기록만)");
    const bulkForm = (html.match(/<form id="bulkForm"[\s\S]*?<\/form>/) || [""])[0];
    const hidden = Object.fromEntries([...bulkForm.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"\/>/g)].map((m) => [m[1], m[2].replace(/&amp;/g, "&")]));
    eq(hidden.household_id, "house-home", "C 일괄 폼의 household_id = 고른 가계부");
    const cleanup = await get(fx, "/?legacy=1&tab=cleanup&household_id=house-home&month=2026-07", A);
    ok(cleanup.status === 200 && cleanup.text.includes('<form id="bulkForm"') && !cleanup.text.includes('id="adlBulkFold"') && !cleanup.text.includes('id="adlQuickAddFold"'), "C 정리 탭은 예전 그대로(접기 없음)");
    // 일괄: 다른 가계부 기록이 섞이면 일괄 함수에 닿기 전에 거절하고 아무것도 바꾸지 않는다(서버 처리 그대로 — 회귀 검사).
    // 일괄 함수(accountbook_bulk_transactions_v227)는 픽스처에 없어 메모리로 흉내 낸다(validate-roles-v22981 과 같은 꼴 — 그 가계부의 기록만, 다 바꾸거나
    // 하나도 안 바꾼다). 부른 횟수를 세어 섞인 요청이 함수까지 가지 않았는지 본다.
    const rpcCalls = [];
    const restoreRpc = intercept(({ url, init }) => {
      if (url.pathname !== "/rest/v1/rpc/accountbook_bulk_transactions_v227") return null;
      const body = JSON.parse(String(init.body || "{}"));
      rpcCalls.push(body);
      const ids = (body.p_transaction_ids || []).map(String);
      const rows = ids.map((id) => db.transactions.find((row) => String(row.id) === id && row.household_id === body.p_household_id));
      if (rows.some((row) => !row)) return new Response(JSON.stringify({ code: "P0001", message: "bulk_transaction_not_found" }), { status: 400, headers: { "content-type": "application/json" } });
      if (body.p_delete) db.transactions = db.transactions.filter((row) => !ids.includes(String(row.id)));
      else for (const row of rows) Object.assign(row, body.p_patch || {});
      return new Response(JSON.stringify([{ affected: ids.length }]), { status: 200, headers: { "content-type": "application/json" } });
    });
    try {
      const snapshot = () => JSON.stringify(db.transactions);
      const before = snapshot();
      for (const [what, ids, extra] of [["섞인 삭제", [TX[0], TX[3]], { bulk_delete: "1" }], ["섞인 유형", [TX[1], TX[3]], { bulk_quick_type: "income" }], ["다른 가계부만", [TX[3]], { bulk_category: "식비" }], ["없는 기록", [TX[1], uuidOf("v155-tx-none")], { bulk_delete: "1" }]]) {
        const values = [...Object.entries(hidden), ...ids.map((id) => ["ids", id]), ...Object.entries(extra)];
        const reply2 = await send(fx, "/admin/bulk", values, A);
        ok(reply2.status === 303 && decodeURIComponent(reply2.location).replace(/\+/g, " ").includes("다른 가계부 기록이 섞여") && snapshot() === before && rpcCalls.length === 0, `C 일괄 ${what} 은 일괄 함수 전에 거절, 기록 그대로 (${reply2.status} 함수 ${rpcCalls.length}번)`);
      }
      // 가계부 칸에 서로 다른 값이 둘이면 일괄 함수 전에 거절(Codex 재검토 P2 — 예전에는 첫 값으로 진행했다).
      const bulkMany = await writesDuring(() => send(fx, "/admin/bulk", [...Object.entries(hidden).filter(([name]) => name !== "household_id"), ["household_id", "house-home"], ["household_id", "house-trip"], ["ids", TX[1]], ["bulk_category", "생활"]], A));
      ok(bulkMany.status === 303 && decodeURIComponent(bulkMany.location).replace(/\+/g, " ").includes(MANY_ERR) && snapshot() === before && rpcCalls.length === 0 && bulkMany.writes.length === 0, `C 일괄: 서로 다른 household_id 둘은 일괄 함수 전에 거절 (${bulkMany.status} 함수 ${rpcCalls.length}번 쓰기 ${bulkMany.writes.length})`);
      // 고른 가계부 기록만이면 예전처럼 바뀐다(폼의 숨은 칸 그대로 + 고른 기록).
      const good = await send(fx, "/admin/bulk", [...Object.entries(hidden), ["ids", TX[1]], ["ids", TX[2]], ["bulk_category", "생활"]], A);
      const changed = db.transactions.filter((row) => row.id === TX[1] || row.id === TX[2]);
      ok(good.status === 303 && !decodeURIComponent(good.location).includes("err=") && changed.length === 2 && changed.every((row) => row.category === "생활") && db.transactions.find((row) => row.id === TX[0])?.category === "식비" && db.transactions.find((row) => row.id === TX[3])?.category === "여행" && rpcCalls.length === 1 && rpcCalls[0].p_household_id === "house-home", `C 고른 가계부 기록만의 일괄은 그대로 바뀐다 (${good.status} ${decodeURIComponent(good.location).slice(0, 120)})`);
      // [빈 값, 고른 가계부] 는 고른 가계부 하나로 본다(기록 하나 수정·삭제·빠른 기록과 같은 규칙 — Codex 재검토 P2).
      const bulkBlank = await send(fx, "/admin/bulk", [...Object.entries(hidden).filter(([name]) => name !== "household_id"), ["household_id", ""], ["household_id", "house-home"], ["ids", TX[1]], ["ids", TX[2]], ["bulk_category", "식비"]], A);
      const restored = db.transactions.filter((row) => row.id === TX[1] || row.id === TX[2]);
      ok(bulkBlank.status === 303 && !decodeURIComponent(bulkBlank.location).includes("err=") && restored.length === 2 && restored.every((row) => row.category === "식비") && rpcCalls.length === 2 && rpcCalls[1].p_household_id === "house-home", `C 일괄: [빈 값, 고른 가계부] 는 고른 가계부로 바꾼다 (${decodeURIComponent(bulkBlank.location).slice(0, 100)} 함수 ${rpcCalls.length}번)`);
    } finally { restoreRpc(); }
  });

  await section("C 없는 가계부", async () => {
    for (const [path, list] of [["/?legacy=1&tab=transactions&household_id=missing-v155", "/?legacy=1&tab=transactions"], ["/?legacy=1&tab=calendar&household_id=missing-v155&month=2026-07", "/?legacy=1&tab=calendar&month=2026-07"], ["/?legacy=1&household_id=missing-v155", "/admin/households"], ["/admin-view?household_id=missing-v155&tab=overview", "/admin/households"]]) {
      const reply = await get(fx, path, A);
      ok(reply.status === 200 && reply.text.includes(`<a class="btn" href="${amp(list)}">가계부 목록으로</a>`) && !reply.text.includes('href="/households"') && !reply.text.includes('id="adlFixedHousehold"'), `C ${path} 는 ‘찾지 못함’, 목록 링크는 ${list}`);
    }
  });
}));

if (failures.length) {
  console.log(`FAIL: V22.9.155 관리 홈·기록 관리 — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.155 관리 홈·기록 관리 (${checks} checks)`);
