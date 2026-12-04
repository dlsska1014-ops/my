// V22.9.156 관리 화면 남은 것 검사 — 관리자 JSON API·백업의 가계부 범위, 옛 관리 화면 머리 글, 가계부 상세의 단톡방 세기 상한, 관제의 관리 홈 링크.
//
// ── 무엇을 보나 ──
//  사용자 2026-12-04 “다음판에 남은 관리 화면 후보들도 개선해줘” — V22.9.155 를 알릴 때 적은 다음 관리 판 후보들(추적표 V155:F-6·F-7 포함).
//   A 옛 관리 화면 머리  가계부를 고른 옛 화면의 작은 글 = ‘관리 · <가계부 이름>’(이름이 비면 ‘이름 없음’, 이름은 이스케이프) · 옛 ‘통합 가계부’·
//                      ‘전체 가계부’ 글 없음 · 가계부 없는 /?legacy=1 은 관리 홈·그 탭의 고르기, 없는 가계부는 ‘찾지 못함’(둘 다 이 머리를 그리지 않는다).
//   B 관리자 JSON API(V155:F-6)  /api/bootstrap·/api/transactions(GET·POST)·/api/transactions/batch(PATCH)·/api/stats·/api/calendar —
//                      가계부 없음 = 400 household_required(쉬운 안내, 거래를 읽지 않음) · 가계부 칸에 서로 다른 값 둘 = 400 household_many(같은 값 둘·
//                      앞뒤 빈칸은 하나) · bootstrap 의 가계부 목록 = 최근 순(만든 시각 → id) 30곳 + households_more(가계부 없는 400 에도 실린다) ·
//                      가계부를 실은 읽기는 그 가계부만(다른 가계부 합침 없음 — 합계·목록·DB 조건) · 일괄 수정은 요청의 가계부 = 모든 대상의 가계부일
//                      때만(다른 가계부 기록 섞임·다른 가계부 기록만·없는 기록 = 같은 409, 저장소 쓰기 0) · 가계부 칸은 수정 값(p_patch)에 들어가지 않음 ·
//                      단일 생성은 주소·본문의 가계부가 다르면 쓰지 않음 · 기록 하나 수정의 가계부 칸은 예전처럼 거절 · 관리자 세션 쿠키·API 토큰 모두.
//   C 백업(V155:F-7)  가계부 없는 /admin/export/json(한 달·전체 기간·연도별·빈 값·빈칸) = 파일 없이 백업 화면의 가계부 고르기 + 안내(저장소 읽기 =
//                      관리자 확인뿐) · 세션 없으면 예전처럼 /?legacy=1 · 가계부 하나의 백업(한 달·전체 기간)은 그대로 · 백업센터에 ‘모든 가계부’ 단추·
//                      그 안내·가계부 없는 백업 주소 없음.
//   D 가계부 상세의 이어진 단톡방  옛 연결표의 방이 아주 많으면(5,000곳) 500 없이 ‘1,000곳 이상(끝까지 세지 않았어요)’·종류 단톡방, 옛 연결 대조는
//                      10번(1,000곳)까지·상세 한 번의 DB 호출이 몫(50)보다 넉넉히 적다 · 새 연결 줄이 모두 다른 가계부로 가면 ‘확인 못 함(끝까지 세지
//                      않았어요)’·‘종류 확인 못 함’(웹으로 보이지 않음), 단톡방 꼴 id 는 단톡방 · 경계(1,000곳 = 정확한 수, 1,001곳 = ‘이상’) ·
//                      적을 때는 정확한 수 · 못 읽으면 ‘읽지 못함’ · 기록 관리 고정 머리(대조 두 번까지)는 그대로.
//   E 관제 2.0.1  판 이름·/health · 화면 머리의 ‘관리 홈’ 링크(앱 안 /ops-monitor = 상대 주소 /?legacy=1, 관제 주소에서 직접 연 화면 = 앱 주소) ·
//                      앞 판의 머리 단추·링크 그대로 · 앱의 /ops-monitor 가 넘기는 화면에도 링크가 있고 그 링크가 관리 홈을 연다.
//  Codex 처음 검토(review-1)로 고친 것:
//   F1 가계부 칸 여럿(화면·파일)  주소에 서로 다른 가계부 둘(어느 순서든) = 옛 탭·백업 파일·기록 CSV·가져오기 이력 CSV·파일 화면 셋·카카오 저장 확인
//                      모두 가계부·자료를 읽기 전에 그 화면의 고르기 + 안내 admin_household_many · 빈 값은 빼고 같은 값(빈칸·대소문자)은 하나.
//   F2 카카오 저장 확인(/kakao-recent)  가계부 없이 = 고르기(기록 읽기 없음), 고르면 그 가계부의 카카오 기록만(DB 조건) · 다른 가계부 기록 없음 ·
//                      없는 가계부 = 고르기 + ‘찾지 못함’, 못 읽으면 503 · 모든 가계부를 여는 링크 대신 그 가계부의 기록 관리.
//   F3 쿠키로 부른 /api/ 쓰기  같은 출처 증거가 없으면(출처 머리 없음·same-site·다른 출처) 403·쓰기 0 · 토큰(Bearer)·읽기는 그대로.
//   F4 답의 칸  기록 하나 수정·생성의 item 에 채팅 키(source_user_key) 없음 · 목록은 DB 가 칸을 정해 읽는다(select 에 그 칸 없음).
//   F5 원문 JSON 의 가계부 칸 두 번(이스케이프한 이름 포함) = 400 household_many·쓰기 0, 글 값 안의 같은 글은 칸이 아니다.
//   F6 단톡방 세기  고른 가계부로 가는 새 연결 줄 1,000줄 = 정확한 수, 1,001줄 = ‘1,000곳 이상’(예전 ‘읽지 못함’·웹), 옛 연결표와 겹친 방은 한 번,
//                      못 읽으면 ‘읽지 못함’·‘종류 확인 못 함’(단톡방 꼴 id 는 단톡방).
//   F7 대소문자  같은 uuid 를 대·소문자로 적어도 한 가계부·한 기록(API·일괄·백업·옛 탭).
//   F8 일괄 ids 꼴  배열이고 원소마다 uuid 꼴 글자가 아니면 전체 400 invalid_ids(함수 0번) → 소문자·같은 값 하나 → 상한 500.
//   F9 사전 조회 뒤 DB 함수의 bulk_household_scope_mismatch·transaction_not_found = 사전 검사와 같은 409(같은 본문)·변경 0, 읽기 횟수도 같다.
//   F10 bootstrap 목록 칸 = id·이름·만든 시각(초대코드 없음), 30곳 경계(정확히 30곳 = ‘더 있음’ 아님).
//   F11 기록 하나 수정·삭제에 가계부를 적으면 그 가계부의 기록일 때만(다르거나 없으면 일괄과 같은 409), 적지 않으면 예전 그대로.
//   F12 백업센터 안내 = 찾기가 되는 가계부 고르기 링크·연도 단추가 주는 해. F13 관제 ‘관리 홈’ = 늘 앱 절대 주소, 단추 줄 맨 앞.
//  Codex 재검토(review-2)로 고친 것:
//   R2 F1 가계부 상세의 기록 CSV·회원 번호 넣기 확인·목록 바로 열기(?id=·?household_id=)에 서로 다른 가계부 둘 = 읽기 전에 목록 + 안내, 세션이 없을 때의
//                      로그인 복귀 주소도 목록 + 안내(첫 값의 가계부가 아님) · 같은 가계부 두 번은 그대로.
//   R2-9 관리 상세의 쓰기 폼(이름·소유자·역할·넣기·내보내기·삭제·남은 줄 정리)에 가계부 둘(폼 둘·주소와 폼이 다름) = 대상 읽기·쓰기 0, 목록 + 안내.
//   R2-10 백업 복구 네 단계(비교·후보·최종 확인·적용)에 가계부 둘(폼 둘·주소와 폼이 다름) = 400·가계부 목록·기록 읽기 0·쓰기 0, 가계부 하나는 그대로.
//   R2-7 카카오 저장 확인에 uuid 꼴이 아닌 가계부 값(DB 형 변환 오류 22P02) = ‘찾지 못함’(운영 경고 없음), 실제 읽기 장애만 503·경고.
//   R2 F3 틀린 토큰 + 쿠키 = 403, 같은 출처 Origin 만 = 저장, 설정 토큰 앞뒤 빈칸 = 토큰만·쿠키 동반 같은 판정.
//   R2 F5 본문 안쪽(객체·배열 속)의 가계부 칸 하나 = 400 household_nested·기록 읽기·쓰기 0. R2 F9 DB 오류 = SQLSTATE P0001 + message 로만(details·hint 안 봄).
//   R2 F10 bootstrap 가계부 둘 = 가계부 읽기 0·고르기 목록 없음, 목록 읽기 select = id,name,created_at. R2 F11 본문을 실은 삭제 = 400·읽기·쓰기 0(빈칸뿐인 본문은 그대로).
//   V-4 새 연결 줄의 앞 1,000줄이 모두 다른 가계부·1,001째만 이 가계부 = 수·종류 ‘확인 못 함’. F12 다른 해(2028)의 연도 단추·안내, 가계부 40곳·41곳의 ‘나머지’ 안내.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 장면마다 따로 잡아 하나가 실패해도 나머지를 본다.
// 변이 시험(핵심 줄을 되돌리면 이 검사가 떨어지는지)은 판 폴더의 mutation/ 에 있다.
// 실행: node validation/validate-v229156-admin-scope.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
import { createHash } from "node:crypto";
import app from "../src/index.js";
import { BASE, ctx, failure, fixture, intercept, withClock } from "./lib-audit-v22934.mjs";
import { kakaoGroupLinkItemSettingsKey, kakaoGroupLinksSettingsKey } from "../src/modules/kakao/group-links-first-record.js";
import monitor from "../monitoring/worker.mjs";
import { MONITOR_VERSION } from "../monitoring/model.mjs";
import { dashboardHtml } from "../monitoring/dashboard.mjs";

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
  return { status: response.status, location: response.headers.get("location") || "", type: response.headers.get("content-type") || "", disposition: response.headers.get("content-disposition") || "", text: await response.text() };
}
// 관리자 JSON API. 토큰(Bearer)과 관리자 세션 쿠키 가운데 준 것으로 부른다. 쓰기 요청도 실제 화면처럼 같은 출처 머리를 싣는다.
// raw = 본문 원문(그대로 보낸다 — 같은 칸 두 번 등), proof = false 면 같은 출처 머리(origin·sec-fetch-site)를 싣지 않는다, headers = 더하거나 덮을 머리.
const TOKEN = "v156-admin-api-token";
async function api(fx, path, { method = "GET", body, raw, cookie = "", token = TOKEN, proof = true, headers: extraHeaders = {} } = {}) {
  resetIsolateState();
  const hasBody = body !== undefined || raw !== undefined;
  const headers = { accept: "application/json", ...(proof ? { origin: BASE, "sec-fetch-site": "same-origin" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie ? { cookie } : {}), ...(hasBody ? { "content-type": "application/json" } : {}), ...extraHeaders };
  const response = await app.fetch(new Request(`${BASE}${path}`, { method, headers, body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body) }), fx.env, ctx);
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch (_) { data = null; }
  return { status: response.status, data, text };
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
// 저장소 쓰기(GET·HEAD 가 아닌 /rest/v1/ 요청 — 기록·일괄 함수·처리 기록 어느 것이든)를 센다.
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
const hex = (label) => createHash("sha256").update(label).digest("hex");
// 단톡방 첫 기록이 만드는 가계부 id 는 셋째 묶음이 5, 넷째 묶음이 8 로 시작한다(V22.9.154·155 검사와 같은 꼴). 나머지는 무작위 v4 꼴.
function uuidOf(label, kind = "web") {
  const h = hex(label).split("");
  h[12] = kind === "room" ? "5" : "4";
  h[16] = kind === "room" ? "8" : "a";
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}
const currentNav = (html) => [...String(html || "").matchAll(/<a href="[^"]*" aria-current="page">([^<]+)<\/a>/g)].map((m) => m[1]);
const factOf = (html, label) => (String(html || "").match(new RegExp(`<dt>${label}</dt><dd>([\\s\\S]*?)</dd>`)) || ["", "(없음)"])[1];
const transactionReads = (paths) => paths.filter((line) => /^(GET|HEAD) transactions\b/.test(line));
const HH = "house-home";
const TRIP = "house-trip";
const MONTH = "2026-07";

// 화면·답의 글(이 판의 문장).
const REQUIRED = "가계부를 하나 고른 뒤 다시 요청해 주세요(household_id). 모든 가계부를 합쳐 읽거나 고치지 않아요.";
const MANY = "가계부가 둘 이상 실려 처리하지 않았습니다. 요청에 가계부(household_id)를 하나만 실어 주세요.";
const MISMATCH = "고른 가계부에서 찾지 못한 기록이 있어 아무것도 바꾸지 않았습니다. 기록 목록을 새로 읽은 뒤 다시 골라 주세요.";
const BACKUP_NOTICE = "백업 파일(JSON)은 가계부를 하나 고른 뒤 받을 수 있어요. 모든 가계부를 한 파일로 내보내지 않아요.";
const CAPPED_UNKNOWN_BADGE = '<span class="adcBadge role" title="이어진 단톡방을 끝까지 세지 않아 종류를 정하지 못했어요.">종류 확인 못 함</span>';
const UNREAD_UNKNOWN_BADGE = '<span class="adcBadge role" title="이어진 단톡방을 읽지 못해 종류를 정하지 못했어요.">종류 확인 못 함</span>';
const MANY_NOTICE = "가계부가 둘 이상 실려 열지 않았습니다. 가계부를 하나만 골라 주세요.";
// 관리자 API 의 기록 답(item)에 실어도 되는 칸(기록 목록과 같은 칸 + 고친 시각). 채팅 키(source_user_key)는 없다.
const ITEM_FIELDS = new Set(["id", "household_id", "user_id", "type", "amount", "category", "memo", "payment_method", "transaction_date", "source", "raw_text", "created_at", "updated_at"]);
const LIST_SELECT = "id,household_id,user_id,type,amount,category,memo,payment_method,transaction_date,source,raw_text,created_at";
// PostgREST 가 DB 함수의 예외를 돌려주는 꼴(실제 SQL 의 이름 그대로 — schema_v22_7_0_auth_atomicity.sql).
const dbRaise = (name) => new Response(JSON.stringify({ code: "P0001", details: null, hint: null, message: name }), { status: 400, headers: { "content-type": "application/json" } });

// ── A·B·C·E(앱 쪽) — 한 픽스처 ──────────────────────────────────────────────────────────────
await withClock("2026-12-04", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "admin-scope-v229156";
  fx.env.ADMIN_SESSION_SECRET = "admin-scope-session-v229156";
  fx.env.ADMIN_API_TOKEN = TOKEN;
  const db = fx.db;
  // 가계부 33곳을 더한다(픽스처의 두 곳 = 2026-07-01 보다 뒤). 셋씩 만든 시각이 같다(id 순으로 가른다) — bootstrap 목록은 최근 30곳 + ‘더 있음’.
  const EXTRA = Array.from({ length: 33 }, (_, i) => ({ id: uuidOf(`v156-hh-${i}`, i % 4 === 0 ? "room" : "web"), name: `시험 가계부 ${i}`, invite_code: `V156${String(i).padStart(4, "0")}`, created_at: `2026-11-${String(1 + Math.floor(i / 3)).padStart(2, "0")}T01:00:00.000Z` }));
  for (const row of EXTRA) db.households.push(row);
  // 이름이 빈 가계부·이름에 HTML 이 든 가계부(머리 글의 ‘이름 없음’·이스케이프).
  const NONAME = uuidOf("v156-noname");
  const MARKUP = uuidOf("v156-markup");
  db.households.push({ id: NONAME, name: "", invite_code: "V156NONE", created_at: "2026-10-01T00:00:00.000Z" }, { id: MARKUP, name: "<b>우리 & \"집\"</b>", invite_code: "V156MARK", created_at: "2026-10-02T00:00:00.000Z" });
  for (const hid of [NONAME, MARKUP]) db.household_members.push({ household_id: hid, user_id: "user-bin", role: "owner", created_at: "2026-10-01T00:00:00.000Z" });
  // 일괄 장면의 기록(관리자 일괄은 uuid 꼴 id 만 읽는다 — 픽스처 기본 기록의 id 는 uuid 꼴이 아니다).
  const TX = ["home-1", "home-2", "home-3", "trip-1"].map((label) => uuidOf(`v156-tx-${label}`));
  for (const [i, id] of TX.entries()) {
    db.transactions.push({ id, household_id: i < 3 ? HH : TRIP, user_id: "user-bin", transaction_date: `2026-07-2${i}`, type: "expense", amount: 10000 + i, category: i < 3 ? "식비" : "여행", memo: `일괄 장면 ${i}`, payment_method: "카드", source: "web", raw_text: `일괄 장면 ${i}`, created_at: "2026-07-20T00:00:00.000Z" });
  }
  // Codex 처음 검토 장면: uuid 꼴 가계부(U1)의 기록 둘(대소문자), 두 가계부의 카카오 기록(채팅 키), 같은 날 두 가계부의 다른 금액(달력).
  const U1 = EXTRA[1].id;
  const TXU = ["u1-1", "u1-2"].map((label) => uuidOf(`v156-tx-${label}`));
  for (const [i, id] of TXU.entries()) db.transactions.push({ id, household_id: U1, user_id: "user-bin", transaction_date: "2026-07-15", type: "expense", amount: 3000 + i, category: "식비", memo: `대소문자 장면 ${i}`, payment_method: "카드", source: "web", raw_text: `대소문자 장면 ${i}`, created_at: "2026-07-15T01:00:00.000Z" });
  db.household_members.push({ household_id: U1, user_id: "user-bin", role: "owner", created_at: "2026-11-01T00:00:00.000Z" });
  const CHAT_HOME = "v156-chat-key-home-0001";
  const CHAT_TRIP = "v156-chat-key-trip-0002";
  const KH = uuidOf("v156-kakao-home");
  const KT = uuidOf("v156-kakao-trip");
  db.transactions.push(
    { id: KH, household_id: HH, user_id: "user-bin", transaction_date: "2026-07-16", type: "expense", amount: 5100, category: "식비", memo: "집 카카오 점심", payment_method: "", source: "kakao_skill", source_user_key: CHAT_HOME, raw_text: "점심 5100", created_at: "2026-12-03T01:00:00.000Z" },
    { id: KT, household_id: TRIP, user_id: "user-bin", transaction_date: "2026-07-16", type: "expense", amount: 7200, category: "식비", memo: "제주 카카오 저녁", payment_method: "", source: "kakao_skill", source_user_key: CHAT_TRIP, raw_text: "저녁 7200", created_at: "2026-12-03T02:00:00.000Z" },
  );
  const upper = (value) => String(value).toUpperCase();
  const ordered = () => db.households.slice().sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : a.created_at < b.created_at ? 1 : -1));
  const monthRows = (hid) => db.transactions.filter((row) => row.household_id === hid && String(row.transaction_date).startsWith(MONTH));
  const sumOf = (rows, type) => rows.filter((row) => (type === "income" ? row.type === "income" : row.type !== "income")).reduce((total, row) => total + Number(row.amount || 0), 0);
  // 일괄 함수(accountbook_bulk_transactions_v227)는 픽스처에 없어 메모리로 흉내 낸다 — 실제 SQL 과 같은 규칙·같은 예외 이름: 1~500건이 아니면
  // invalid_bulk_size, 그 가계부에서 찾은 수가 요청 수와 다르면 bulk_household_scope_mismatch(하나도 안 바꾼다), 아니면 모두 바꾼다.
  // raise = 사전 조회 뒤 DB 함수가 낼 예외 이름(그 사이 기록이 사라지거나 옮겨진 장면 — 아무것도 바꾸지 않고 그 예외).
  const bulkRpc = ({ raise = "" } = {}) => {
    const calls = [];
    const restore = intercept(({ url, init }) => {
      if (url.pathname !== "/rest/v1/rpc/accountbook_bulk_transactions_v227") return null;
      const rpc = JSON.parse(String(init.body || "{}"));
      calls.push(rpc);
      if (raise) return dbRaise(raise);
      const ids = (rpc.p_transaction_ids || []).map(String);
      if (ids.length < 1 || ids.length > 500) return dbRaise("invalid_bulk_size");
      const rows = db.transactions.filter((row) => ids.includes(String(row.id)) && row.household_id === rpc.p_household_id);
      if (rows.length !== ids.length) return dbRaise("bulk_household_scope_mismatch");
      for (const row of rows) Object.assign(row, rpc.p_patch || {});
      return new Response(JSON.stringify({ processed: ids.length, deleted: false }), { status: 200, headers: { "content-type": "application/json" } });
    });
    return { calls, restore };
  };

  resetIsolateState();
  const loginResponse = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((loginResponse.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(A), "관리자 로그인 쿠키");

  // ── A 옛 관리 화면 머리 ─────────────────────────────────────────────────────────────
  await section("A 머리 글", async () => {
    for (const tab of ["", "transactions", "calendar", "analysis", "cleanup"]) {
      const reply = await get(fx, `/?legacy=1&household_id=${HH}&month=${MONTH}${tab ? `&tab=${tab}` : ""}`, A);
      ok(reply.status === 200 && reply.text.includes('<div class="subtitle">관리 · 우리집 생활비</div>'), `A ${tab || "(탭 없음)"} 머리 글 = ‘관리 · 우리집 생활비’ (${reply.status})`);
      ok(!reply.text.includes("통합 가계부") && !reply.text.includes("전체 가계부"), `A ${tab || "(탭 없음)"} 옛 ‘통합 가계부’·‘전체 가계부’ 글 없음`);
    }
    const noname = await get(fx, `/?legacy=1&household_id=${NONAME}&tab=transactions`, A);
    ok(noname.status === 200 && noname.text.includes('<div class="subtitle">관리 · 이름 없음</div>') && !noname.text.includes("전체 가계부"), `A 이름이 빈 가계부의 머리 글 = ‘관리 · 이름 없음’(예전 ‘전체 가계부’) (${noname.status})`);
    const markup = await get(fx, `/?legacy=1&household_id=${MARKUP}&tab=transactions`, A);
    const subtitle = (markup.text.match(/<div class="subtitle">([^<]*)<\/div>/) || ["", ""])[1];
    ok(markup.status === 200 && subtitle.startsWith("관리 · ") && subtitle.includes("&lt;b&gt;") && subtitle.includes("&amp;") && !markup.text.includes('<div class="subtitle">관리 · <b>'), `A 가계부 이름은 이스케이프해 적는다 (${subtitle})`);
    // Codex 처음 검토(검사 P3): 빈칸뿐인 이름 = ‘이름 없음’, 앞뒤 빈칸이 붙은 이름은 떼고 적는다.
    const BLANK = uuidOf("v156-blank-name");
    const PADDED = uuidOf("v156-padded-name");
    db.households.push({ id: BLANK, name: "   ", invite_code: "V156BLNK", created_at: "2026-10-03T00:00:00.000Z" }, { id: PADDED, name: "  우리집 둘  ", invite_code: "V156PADD", created_at: "2026-10-04T00:00:00.000Z" });
    for (const hid of [BLANK, PADDED]) db.household_members.push({ household_id: hid, user_id: "user-bin", role: "owner", created_at: "2026-10-01T00:00:00.000Z" });
    const blank = await get(fx, `/?legacy=1&household_id=${BLANK}&tab=transactions`, A);
    ok(blank.status === 200 && blank.text.includes('<div class="subtitle">관리 · 이름 없음</div>'), `A 빈칸뿐인 이름 = ‘관리 · 이름 없음’ (${blank.status} ${(blank.text.match(/<div class="subtitle">([^<]*)<\/div>/) || ["", ""])[1]})`);
    const padded = await get(fx, `/?legacy=1&household_id=${PADDED}&tab=transactions`, A);
    ok(padded.status === 200 && padded.text.includes('<div class="subtitle">관리 · 우리집 둘</div>'), `A 앞뒤 빈칸이 붙은 이름은 떼고 적는다 (${(padded.text.match(/<div class="subtitle">([^<]*)<\/div>/) || ["", ""])[1]})`);
    // 가계부 없는 /?legacy=1 은 관리 홈(탭 없음)·그 탭의 고르기, 없는 가계부는 ‘찾지 못함’ — 어느 쪽도 이 머리를 그리지 않는다.
    for (const path of ["/?legacy=1", "/?legacy=1&tab=transactions", "/?legacy=1&tab=calendar&month=2026-07", `/?legacy=1&tab=transactions&household_id=${uuidOf("v156-missing-hh")}`]) {
      const reply = await get(fx, path, A);
      ok(reply.status < 500 && !reply.text.includes('<div class="subtitle">') && !reply.text.includes("통합 가계부"), `A ${path} 는 가계부 머리를 그리지 않는다 (${reply.status})`);
    }
    const home = await get(fx, "/?legacy=1", A);
    ok(home.status === 200 && currentNav(home.text).includes("관리 홈"), "A 가계부 없는 /?legacy=1 은 관리 홈");
  });

  // ── B 관리자 JSON API ─────────────────────────────────────────────────────────────
  const expectedList = () => ordered().slice(0, 30).map((h) => String(h.id));
  await section("B 가계부 없음·여럿", async () => {
    ok(db.households.length > 31, `B (장면) 가계부 ${db.households.length}곳 — 목록 상한(30)보다 많다`);
    ok(monthRows(TRIP).length > 0 && monthRows(HH).length > 0, "B (장면) 두 가계부 모두 2026-07 기록이 있다");
    for (const path of ["/api/bootstrap", "/api/transactions", "/api/stats", "/api/calendar"]) {
      for (const query of [`month=${MONTH}`, `month=${MONTH}&household_id=`, `month=${MONTH}&household_id=%20%20`, ""]) {
        const reply = await counted(() => api(fx, `${path}${query ? `?${query}` : ""}`));
        ok(reply.status === 400 && reply.data?.error === "household_required" && reply.data?.reason === "household_required" && reply.data?.message === REQUIRED && transactionReads(reply.paths).length === 0, `B ${path}?${query} 가계부 없음 = 400 household_required·거래 읽기 없음 (${reply.status} ${reply.data?.error} · 거래 읽기 ${transactionReads(reply.paths).length})`);
      }
      const many = await counted(() => api(fx, `${path}?month=${MONTH}&household_id=${HH}&household_id=${TRIP}`));
      ok(many.status === 400 && many.data?.error === "household_many" && many.data?.message === MANY && transactionReads(many.paths).length === 0, `B ${path} 가계부 칸에 서로 다른 값 둘 = 400 household_many·거래 읽기 없음 (${many.status} ${many.data?.error})`);
      const twice = await api(fx, `${path}?month=${MONTH}&household_id=${HH}&household_id=${HH}`);
      eq(twice.status, 200, `B ${path} 같은 가계부를 두 번 적은 요청은 하나로 본다`);
    }
    // bootstrap 의 400 에도 가계부 목록(최근 30곳)이 실린다 — 고를 수 있게.
    const none = await counted(() => api(fx, "/api/bootstrap?month=2026-07"));
    ok(JSON.stringify((none.data?.households || []).map((h) => h.id)) === JSON.stringify(expectedList()) && none.data?.households_more === true && none.data?.households_limit === 30, `B bootstrap 400 에도 최근 30곳 목록과 ‘더 있음’ (${(none.data?.households || []).length}곳)`);
    ok(none.paths.some((line) => line.startsWith("GET households") && line.includes("order=created_at.desc,id.desc") && line.includes("limit=31")) && !none.paths.some((line) => line.startsWith("GET households") && line.includes("created_at.asc")), `B bootstrap 의 가계부 읽기는 최근 순 31줄(30 + 더 있는지) (${none.paths.filter((line) => line.startsWith("GET households")).join(" | ")})`);
    // 세션 없이(토큰도 없이)는 예전처럼 401.
    const anon = await api(fx, `/api/bootstrap?household_id=${HH}`, { token: "" });
    ok(anon.status === 401 && anon.data?.error === "unauthorized", `B 로그인 없는 API 는 예전처럼 401 (${anon.status})`);
  });

  await section("B 가계부를 실은 읽기", async () => {
    const home = monthRows(HH);
    for (const [label, opts] of [["토큰", {}], ["관리자 세션", { token: "", cookie: A }]]) {
      const boot = await counted(() => api(fx, `/api/bootstrap?household_id=${HH}&month=${MONTH}`, opts));
      ok(boot.status === 200 && boot.data?.ok === true && boot.data.selected_household_id === HH && boot.data.default_household_id === HH && boot.data.month === MONTH, `B bootstrap(${label}) 200·고른 가계부 (${boot.status} ${boot.data?.selected_household_id} · 기본 ${boot.data?.default_household_id})`);
      eq(JSON.stringify((boot.data?.households || []).map((h) => h.id)), JSON.stringify(expectedList()), `B bootstrap(${label}) 가계부 목록 = 최근 순(만든 시각 → id) 30곳`);
      ok(boot.data?.households_more === true && boot.data?.households_limit === 30, `B bootstrap(${label}) ‘더 있음’ 표시`);
      ok(boot.data?.summary?.month_expense === sumOf(home, "expense") && boot.data?.summary?.month_income === sumOf(home, "income"), `B bootstrap(${label}) 합계 = 고른 가계부만 (지출 ${boot.data?.summary?.month_expense} · 기대 ${sumOf(home, "expense")}, 다른 가계부 지출 ${sumOf(monthRows(TRIP), "expense")} 은 넣지 않는다)`);
      ok(transactionReads(boot.paths).length > 0 && transactionReads(boot.paths).every((line) => line.includes(`household_id=eq.${HH}`)), `B bootstrap(${label}) 거래 읽기는 모두 그 가계부 조건 (${transactionReads(boot.paths).length}번)`);
    }
    const list = await counted(() => api(fx, `/api/transactions?household_id=${HH}&month=${MONTH}`));
    const items = list.data?.items || [];
    ok(list.status === 200 && items.length === home.length && items.every((row) => row.household_id === HH), `B 기록 목록은 그 가계부의 그 달 기록만 (${items.length}건 · 기대 ${home.length})`);
    ok(transactionReads(list.paths).length === 1 && transactionReads(list.paths)[0].includes(`household_id=eq.${HH}`), "B 기록 목록 읽기는 그 가계부 조건 하나");
    const spaced = await api(fx, `/api/transactions?household_id=%20${HH}%20&month=${MONTH}`);
    ok(spaced.status === 200 && (spaced.data?.items || []).length === home.length && spaced.data.items.every((row) => row.household_id === HH), "B 앞뒤 빈칸이 붙은 가계부 값은 뗀 값으로 읽는다");
    const trip = await api(fx, `/api/transactions?household_id=${TRIP}&month=${MONTH}`);
    ok(trip.status === 200 && (trip.data?.items || []).length === monthRows(TRIP).length && trip.data.items.every((row) => row.household_id === TRIP), "B 다른 가계부를 고르면 그 가계부 기록만");
    const stats = await api(fx, `/api/stats?household_id=${HH}&month=${MONTH}`);
    ok(stats.status === 200 && stats.data?.totals?.expense === sumOf(home, "expense") && stats.data?.totals?.income === sumOf(home, "income"), `B 통계는 그 가계부만 (${stats.data?.totals?.expense})`);
    const calendar = await api(fx, `/api/calendar?household_id=${HH}&month=${MONTH}`);
    ok(calendar.status === 200 && calendar.data?.ok === true && calendar.data?.month === MONTH, `B 달력은 가계부를 실으면 그대로 (${calendar.status})`);
  });

  await section("B 단일 생성", async () => {
    const body = { household_id: HH, user_id: "user-bin", type: "expense", amount: 4321, transaction_date: "2026-07-25", memo: "v156 생성", category: "식비", payment_method: "카드" };
    const before = db.transactions.length;
    const conflict = await writesDuring(() => api(fx, `/api/transactions?household_id=${TRIP}`, { method: "POST", body }));
    ok(conflict.status === 400 && conflict.data?.error === "household_many" && conflict.writes.length === 0 && db.transactions.length === before, `B 생성: 주소(다른 가계부)·본문의 가계부가 다르면 쓰지 않는다 (${conflict.status} ${conflict.data?.error} · 쓰기 ${conflict.writes.length})`);
    const missing = await writesDuring(() => api(fx, `/api/transactions?household_id=${HH}`, { method: "POST", body: { ...body, household_id: undefined } }));
    ok(missing.status === 400 && missing.data?.error === "household_required" && missing.writes.length === 0, `B 생성: 본문에 가계부가 없으면 예전처럼 400 household_required (${missing.status})`);
    const objectHousehold = await api(fx, "/api/transactions", { method: "POST", body: { ...body, household_id: { id: HH } } });
    ok(objectHousehold.status === 400 && objectHousehold.data?.error === "household_required", "B 생성: 가계부 칸이 문자열이 아니면 400");
    const same = await api(fx, `/api/transactions?household_id=${HH}`, { method: "POST", body: { ...body, memo: "v156 생성 같은 가계부" } });
    ok(same.status === 200 && same.data?.item?.household_id === HH && db.transactions.some((row) => row.memo === "v156 생성 같은 가계부" && row.household_id === HH), `B 생성: 주소·본문의 가계부가 같으면 저장 (${same.status})`);
    const plain = await api(fx, "/api/transactions", { method: "POST", body: { ...body, memo: "v156 생성 본문만" } });
    ok(plain.status === 200 && db.transactions.some((row) => row.memo === "v156 생성 본문만" && row.household_id === HH), `B 생성: 본문의 가계부만 실은 요청은 예전처럼 저장 (${plain.status})`);
    const spaced = await api(fx, "/api/transactions", { method: "POST", body: { ...body, household_id: ` ${HH} `, memo: "v156 생성 빈칸" } });
    ok(spaced.status === 200 && db.transactions.some((row) => row.memo === "v156 생성 빈칸" && row.household_id === HH), `B 생성: 앞뒤 빈칸을 뗀 가계부로 저장 (${spaced.status})`);
  });

  await section("B 일괄 수정", async () => {
    // 일괄 함수는 위 bulkRpc 로 흉내 낸다(그 가계부의 기록만, 다 바꾸거나 하나도 안 바꾼다 — 실제 SQL 의 예외 이름).
    const { calls: rpcCalls, restore: restoreRpc } = bulkRpc();
    try {
      const snapshot = () => JSON.stringify(db.transactions);
      const before = snapshot();
      const refusals = [];
      for (const [what, path, body, error, status] of [
        ["가계부 없음", "/api/transactions/batch", { ids: [TX[0]], category: "외식" }, "household_required", 400],
        ["가계부 빈 값", "/api/transactions/batch", { ids: [TX[0]], household_id: "  ", category: "외식" }, "household_required", 400],
        ["가계부가 문자열이 아님", "/api/transactions/batch", { ids: [TX[0]], household_id: 123, category: "외식" }, "household_required", 400],
        ["주소·본문의 가계부가 다름", `/api/transactions/batch?household_id=${TRIP}`, { ids: [TX[0]], household_id: HH, category: "외식" }, "household_many", 400],
        ["섞인 기록", "/api/transactions/batch", { ids: [TX[0], TX[3]], household_id: HH, category: "외식" }, "household_scope_mismatch", 409],
        ["다른 가계부 기록만", "/api/transactions/batch", { ids: [TX[3]], household_id: HH, category: "외식" }, "household_scope_mismatch", 409],
        ["없는 기록", "/api/transactions/batch", { ids: [TX[0], uuidOf("v156-tx-none")], household_id: HH, category: "외식" }, "household_scope_mismatch", 409],
        ["없는 기록만", "/api/transactions/batch", { ids: [uuidOf("v156-tx-none")], household_id: HH, category: "외식" }, "household_scope_mismatch", 409],
      ]) {
        const reply = await writesDuring(() => api(fx, path, { method: "PATCH", body }));
        refusals.push({ what, error, text: reply.text, status: reply.status });
        ok(reply.status === status && reply.data?.error === error && reply.writes.length === 0 && rpcCalls.length === 0 && snapshot() === before, `B 일괄 ${what} = ${status} ${error}, 저장소 쓰기 0·기록 그대로 (${reply.status} ${reply.data?.error} · 쓰기 ${reply.writes.length} · 함수 ${rpcCalls.length})`);
      }
      // 없는 기록·다른 가계부 기록은 같은 답(상태·본문 — 둘을 가를 수 없게).
      const mismatch = refusals.filter((item) => item.error === "household_scope_mismatch");
      ok(mismatch.length === 4 && mismatch.every((item) => item.status === 409 && item.text === mismatch[0].text) && JSON.parse(mismatch[0].text).message === MISMATCH, `B 일괄 섞임·다른 가계부만·없는 기록은 같은 답 (${[...new Set(mismatch.map((item) => item.text))].length}가지)`);
      ok(JSON.parse(refusals[0].text).message === REQUIRED && JSON.parse(refusals[3].text).message === MANY, "B 일괄 가계부 없음·여럿의 안내 문장");
      // 고른 가계부의 기록만이면 그대로 고친다 — 가계부 칸은 범위로만 쓰고 수정 값에는 넣지 않는다.
      const fine = await writesDuring(() => api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[0], TX[1]], household_id: HH, category: "외식" } }));
      ok(fine.status === 200 && fine.data?.ok === true && fine.data?.updatedCount === 2 && db.transactions.filter((row) => [TX[0], TX[1]].includes(row.id)).every((row) => row.category === "외식" && row.household_id === HH), `B 일괄 고른 가계부의 기록만 = 200·고침 (${fine.status} ${JSON.stringify(fine.data)})`);
      ok(rpcCalls.length === 1 && rpcCalls[0].p_household_id === HH && JSON.stringify(rpcCalls[0].p_patch) === JSON.stringify({ category: "외식" }), `B 일괄 함수에는 고른 가계부와 바꿀 칸만 (${JSON.stringify(rpcCalls[0]?.p_patch)})`);
      const viaQuery = await api(fx, `/api/transactions/batch?household_id=${HH}`, { method: "PATCH", body: { ids: [TX[2]], memo: "주소로 고른 가계부" } });
      ok(viaQuery.status === 200 && db.transactions.find((row) => row.id === TX[2])?.memo === "주소로 고른 가계부", `B 일괄 가계부를 주소로 실어도 된다 (${viaQuery.status})`);
      const sameTwice = await api(fx, `/api/transactions/batch?household_id=%20${HH}`, { method: "PATCH", body: { ids: [TX[2]], household_id: HH, memo: "같은 가계부 두 번" } });
      ok(sameTwice.status === 200 && db.transactions.find((row) => row.id === TX[2])?.memo === "같은 가계부 두 번", `B 일괄 주소·본문의 가계부가 같으면(빈칸은 뗌) 하나로 본다 (${sameTwice.status})`);
      const tripOwn = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[3]], household_id: TRIP, category: "숙소" } });
      ok(tripOwn.status === 200 && db.transactions.find((row) => row.id === TX[3])?.category === "숙소", `B 일괄 다른 가계부도 그 가계부를 고르면 그대로 (${tripOwn.status})`);
      const empty = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[0]], household_id: HH } });
      ok(empty.status === 400 && empty.data?.error === "empty_patch", `B 일괄 가계부만 실은 요청은 바꿀 것이 없다(empty_patch) (${empty.status} ${empty.data?.error})`);
      const source = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[0]], household_id: HH, source: "kakao" } });
      ok(source.status === 400 && source.data?.error === "immutable_field", `B 일괄 출처는 예전처럼 바꿀 수 없다 (${source.status} ${source.data?.error})`);
      const noIds = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { household_id: HH, category: "외식" } });
      ok(noIds.status === 400 && noIds.data?.error === "ids_required", "B 일괄 기록을 고르지 않으면 예전처럼 ids_required");
    } finally { restoreRpc(); }
    // 기록 하나 수정은 예전처럼 가계부 칸을 받지 않는다(그 기록의 가계부로 고친다).
    const single = await api(fx, `/api/transactions/${TX[0]}`, { method: "PATCH", body: { household_id: TRIP, memo: "옮기기" } });
    ok(single.status === 400 && single.data?.error === "immutable_field" && db.transactions.find((row) => row.id === TX[0])?.household_id === HH, `B 기록 하나 수정의 가계부 칸은 예전처럼 거절 (${single.status} ${single.data?.error})`);
  });

  // ── C 백업 ─────────────────────────────────────────────────────────────────────
  await section("C 가계부 없는 백업", async () => {
    for (const [query, location] of [
      [`month=${MONTH}`, `/backup?month=${MONTH}&err=admin_backup_household_required`],
      [`month=${MONTH}&range=all`, `/backup?month=${MONTH}&err=admin_backup_household_required`],
      [`month=${MONTH}&range=all&year=2026`, `/backup?month=${MONTH}&err=admin_backup_household_required`],
      [`month=${MONTH}&household_id=`, `/backup?month=${MONTH}&err=admin_backup_household_required`],
      [`household_id=%20%20&month=${MONTH}`, `/backup?month=${MONTH}&err=admin_backup_household_required`],
      ["month=bad", "/backup?err=admin_backup_household_required"],
      ["", "/backup?err=admin_backup_household_required"],
    ]) {
      const reply = await counted(() => get(fx, `/admin/export/json${query ? `?${query}` : ""}`, A));
      let parsed = null;
      try { parsed = JSON.parse(reply.text); } catch (_) { parsed = null; }
      ok(reply.status === 303 && reply.location === location && !parsed && !/attachment/.test(reply.disposition), `C /admin/export/json?${query} 는 파일 없이 백업 화면의 가계부 고르기로 (${reply.status} ${reply.location})`);
      ok(reply.calls <= 1 && !reply.paths.some((line) => /^(GET|HEAD) (households|transactions|household_members)\b/.test(line)), `C /admin/export/json?${query} 는 가계부·기록을 읽지 않는다(저장소 ${reply.calls}회 — 관리자 확인뿐)`);
    }
    const chooser = await get(fx, `/backup?month=${MONTH}&err=admin_backup_household_required`, A);
    ok(chooser.status === 200 && chooser.text.includes(`<div class="adcNotice adcErr" role="alert">${BACKUP_NOTICE}</div>`) && chooser.text.includes("어느 가계부를 볼지 먼저 고르세요."), `C 백업 고르기 위에 가계부를 하나 고른 뒤 받으라는 안내 (${chooser.status})`);
    ok(!chooser.text.includes("모든 가계부 ") && !chooser.text.includes('href="/admin/export/json?month='), "C 고르기 화면에 ‘모든 가계부’ 백업 길이 없다");
    const anon = await get(fx, `/admin/export/json?month=${MONTH}`);
    eq(`${anon.status} ${anon.location}`, "303 /?legacy=1", "C 세션 없는 백업 주소는 예전처럼 /?legacy=1 로");
  });

  await section("C 가계부 하나의 백업", async () => {
    const month = await counted(() => get(fx, `/admin/export/json?household_id=${HH}&month=${MONTH}`, A));
    let data = null;
    try { data = JSON.parse(month.text); } catch (_) { data = null; }
    ok(month.status === 200 && /attachment/.test(month.disposition) && month.disposition.includes(`accountbook_backup_${MONTH}_household.json`), `C 가계부 하나의 한 달 백업은 그대로 파일 (${month.status} ${month.disposition})`);
    ok(data?.scope?.household_id === HH && data.scope.household_scope === "selected" && data.scope.range === "month" && data.households.length === 1 && data.households[0].id === HH, "C 한 달 백업의 범위·가계부 = 고른 가계부 하나");
    ok(Array.isArray(data?.transactions) && data.transactions.length === monthRows(HH).length && data.transactions.every((row) => row.household_id === HH), `C 한 달 백업의 기록 = 그 가계부의 그 달 (${data?.transactions?.length})`);
    ok(month.calls <= 50 && month.paths.filter((line) => /^GET households\b/.test(line)).every((line) => line.includes(HH)), `C 한 달 백업은 고른 가계부만 읽는다(저장소 ${month.calls}회)`);
    const all = await get(fx, `/admin/export/json?household_id=${HH}&month=${MONTH}&range=all`, A);
    let allData = null;
    try { allData = JSON.parse(all.text); } catch (_) { allData = null; }
    ok(all.status === 200 && allData?.scope?.range === "all" && allData.scope.household_id === HH && allData.transactions.length === db.transactions.filter((row) => row.household_id === HH).length && all.disposition.includes("accountbook_backup_all-months_household.json"), `C 가계부 하나의 전체 기간 백업도 그대로 (${all.status} ${allData?.transactions?.length})`);
    const unknown = await get(fx, `/admin/export/json?household_id=${uuidOf("v156-gone")}&month=${MONTH}`, A);
    ok(unknown.status === 404 && JSON.parse(unknown.text)?.error === "backup_household_not_found", `C 없는 가계부의 백업은 예전처럼 404 (${unknown.status})`);
  });

  await section("C 백업센터", async () => {
    const center = await get(fx, `/backup?household_id=${HH}&month=${MONTH}`, A);
    const exportLinks = [...center.text.matchAll(/href="(\/admin\/export\/json\?[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    ok(center.status === 200 && exportLinks.length > 0 && exportLinks.every((href) => new URLSearchParams(href.split("?")[1]).get("household_id")), `C 백업센터의 백업 단추는 모두 가계부를 싣는다 (${exportLinks.length}개)`);
    // F12(Codex 처음 검토 P2): 다른 가계부는 찾기가 되는 가계부 고르기로, 연도 안내 = 단추가 주는 해(올해부터 다섯 해)와 더 오래된 해를 받는 길.
    const yearButtons = [...center.text.matchAll(/&amp;year=(\d{4})">\d{4}년만<\/a>/g)].map((m) => m[1]);
    eq(yearButtons.join(","), "2026,2025,2024,2023,2022", "F12 연도 단추 = 올해부터 다섯 해");
    ok(center.text.includes("아래 연도별 단추(2022~2026년)로 해마다 받고, 그보다 오래된 해는 위에서 달을 골라 ‘백업 기준 변경’ 뒤 그 달만 받으세요.") && center.text.includes('<button type="submit">백업 기준 변경</button>') && center.text.includes(`만 백업</a>`), "F12 연도 안내가 단추의 해와 같고, 더 오래된 해는 달을 골라 받는 길(그 단추·한 달 백업 단추가 화면에 있다)");
    ok(center.text.includes(`<a href="/backup?month=${MONTH}">가계부 고르기</a>에서 주소·가계부 id·회원 번호·이름으로 찾아 고르거나`) && !center.text.includes("위 선택 칸에서"), "F12 다른 가계부는 찾기가 되는 가계부 고르기 링크로(‘위 선택 칸에서’ 안내 없음)");
    const chooserLink = await get(fx, `/backup?month=${MONTH}`, A);
    ok(chooserLink.status === 200 && chooserLink.text.includes('action="/admin/find"') && chooserLink.text.includes('name="for" value="backup"'), `F12 그 링크는 찾기가 되는 백업 가계부 고르기를 연다 (${chooserLink.status})`);
    ok(!center.text.includes("모든 가계부 ") && !center.text.includes("단추를 두지 않았습니다") && center.text.includes("백업 파일은 가계부마다 따로 만듭니다"), "C 백업센터에 ‘모든 가계부’ 단추·그 한계 안내가 없고 가계부마다 받는 길을적는다");
  });

  // ── Codex 처음 검토(review-1)로 고친 것 ───────────────────────────────────────────────
  const adminOnly = (paths) => paths.every((line) => line.includes("accountbook_admin_security"));
  await section("F1 가계부 칸 여럿(화면·파일)", async () => {
    const pairs = [[`household_id=${HH}&household_id=${TRIP}`, "집 → 제주"], [`household_id=${TRIP}&household_id=${HH}`, "제주 → 집"], [`household_id=${HH}&household_id=&household_id=${TRIP}`, "집 → 빈 값 → 제주"]];
    for (const [what, pathOf, location] of [
      ["옛 탭(기록 관리)", (q) => `/?legacy=1&tab=transactions&${q}&month=${MONTH}`, `/?legacy=1&tab=transactions&month=${MONTH}&err=admin_household_many`],
      ["옛 탭(달력)", (q) => `/?legacy=1&tab=calendar&${q}`, "/?legacy=1&tab=calendar&err=admin_household_many"],
      ["옛 탭(탭 없음)", (q) => `/?legacy=1&${q}`, "/?legacy=1&tab=transactions&err=admin_household_many"],
      ["/admin-view", (q) => `/admin-view?${q}`, "/?legacy=1&tab=transactions&err=admin_household_many"],
      ["백업 파일(한 달)", (q) => `/admin/export/json?${q}&month=${MONTH}`, `/backup?month=${MONTH}&err=admin_household_many`],
      ["백업 파일(전체 기간)", (q) => `/admin/export/json?${q}&month=${MONTH}&range=all`, `/backup?month=${MONTH}&err=admin_household_many`],
      ["기록 CSV", (q) => `/admin/csv?${q}&month=${MONTH}`, `/?legacy=1&tab=transactions&month=${MONTH}&err=admin_household_many`],
      ["가져오기 이력 CSV", (q) => `/backup/import-history.csv?${q}&month=${MONTH}`, `/backup/import-history?month=${MONTH}&err=admin_household_many`],
      ["백업센터", (q) => `/backup?${q}&month=${MONTH}`, `/backup?month=${MONTH}&err=admin_household_many`],
      ["가져오기 이력", (q) => `/backup/import-history?${q}`, "/backup/import-history?err=admin_household_many"],
      ["복구 고르기", (q) => `/backup/rollback-candidates?${q}`, "/backup/rollback-candidates?err=admin_household_many"],
      ["카카오 저장 확인", (q) => `/kakao-recent?${q}`, "/kakao-recent?err=admin_household_many"],
    ]) {
      for (const [q, order] of pairs) {
        const reply = await counted(() => get(fx, pathOf(q), A));
        ok(reply.status === 303 && reply.location === location && !/attachment/.test(reply.disposition), `F1 ${what} 가계부 둘(${order}) = 그 화면의 고르기 + 안내 (${reply.status} ${reply.location})`);
        ok(adminOnly(reply.paths), `F1 ${what} 가계부 둘(${order})이면 가계부·자료를 읽지 않는다(관리자 확인뿐: ${reply.paths.join(" | ").slice(0, 160)})`);
      }
    }
    for (const path of [`/backup?month=${MONTH}&err=admin_household_many`, "/?legacy=1&tab=transactions&err=admin_household_many", "/backup/import-history?err=admin_household_many", "/kakao-recent?err=admin_household_many"]) {
      const reply = await get(fx, path, A);
      ok(reply.status === 200 && reply.text.includes(`<div class="adcNotice adcErr" role="alert">${MANY_NOTICE}</div>`) && reply.text.includes("어느 가계부를 볼지 먼저 고르세요."), `F1 ${path} = 고르기 위에 가계부 둘 안내 (${reply.status})`);
    }
    // 빈 값은 빼고, 같은 가계부(빈칸·대소문자만 다름)는 하나로 본다.
    for (const [what, query, expected] of [["빈 값 + 집", `household_id=&household_id=${HH}`, HH], ["집 + 빈칸 붙은 집", `household_id=${HH}&household_id=%20${HH}%20`, HH], ["대문자 + 소문자(uuid)", `household_id=${upper(U1)}&household_id=${U1}`, U1], ["대문자만(uuid)", `household_id=${upper(U1)}`, U1]]) {
      const reply = await get(fx, `/admin/export/json?${query}&month=${MONTH}`, A);
      let data = null;
      try { data = JSON.parse(reply.text); } catch (_) { data = null; }
      ok(reply.status === 200 && data?.scope?.household_id === expected && data.households.length === 1 && data.households[0].id === expected && data.transactions.every((row) => row.household_id === expected), `F1·F7 백업 파일 ${what} = 그 가계부 하나의 파일 (${reply.status} ${data?.scope?.household_id})`);
    }
    const legacySame = await get(fx, `/?legacy=1&tab=transactions&household_id=${upper(U1)}&household_id=%20${U1}&month=${MONTH}`, A);
    ok(legacySame.status === 200 && legacySame.text.includes(`<div class="subtitle">관리 · ${EXTRA[1].name}</div>`) && legacySame.text.includes("대소문자 장면 0"), `F1·F7 옛 탭: 같은 가계부의 대·소문자·빈칸 = 그 가계부 (${legacySame.status})`);
    const centerUpper = await get(fx, `/backup?household_id=${upper(U1)}&month=${MONTH}`, A);
    ok(centerUpper.status === 200 && centerUpper.text.includes(`value="${U1}" data-household-name=`) && centerUpper.text.includes(`household_id=${U1}`), `F7 백업센터: 대문자로 적은 가계부 = 그 가계부(예전 ‘다시 선택’ 404) (${centerUpper.status})`);
    const csvUpper = await get(fx, `/admin/csv?household_id=${upper(U1)}&month=${MONTH}`, A);
    ok(csvUpper.status === 200 && /text\/csv/.test(csvUpper.type) && csvUpper.text.includes("대소문자 장면 0") && !csvUpper.text.includes("일괄 장면"), `F7 기록 CSV: 대문자로 적은 가계부 = 그 가계부의 기록 (${csvUpper.status})`);
  });

  await section("F2 카카오 저장 확인", async () => {
    const chooser = await counted(() => get(fx, "/kakao-recent", A));
    ok(chooser.status === 200 && chooser.text.includes("어느 가계부를 볼지 먼저 고르세요.") && chooser.text.includes('name="for" value="kakao-recent"') && chooser.text.includes("가계부를 고르면 그 가계부의 최근 카카오 저장 기록만 보여요.") && chooser.text.includes('href="/kakao-recent?household_id='), `F2 가계부 없이 연 카카오 저장 확인 = 그 화면으로 돌아오는 가계부 고르기 (${chooser.status})`);
    ok(transactionReads(chooser.paths).length === 0 && !chooser.text.includes("집 카카오 점심") && !chooser.text.includes("제주 카카오 저녁") && !chooser.text.includes("점심 5100"), "F2 고르기는 기록을 읽지 않고 어느 가계부의 카카오 기록도 보이지 않는다(예전 = 모든 가계부의 최근 카카오 기록 표)");
    ok(currentNav(chooser.text).includes("시스템 진단"), `F2 고르기의 메뉴 지금 쪽 = 시스템 진단 (${currentNav(chooser.text).join(",")})`);
    const home = await counted(() => get(fx, `/kakao-recent?household_id=${HH}`, A));
    const reads = transactionReads(home.paths);
    ok(home.status === 200 && home.text.includes("집 카카오 점심") && !home.text.includes("제주 카카오 저녁") && !home.text.includes(`<code>${TRIP}</code>`), `F2 고른 가계부의 카카오 기록만 (${home.status})`);
    ok(reads.length === 1 && reads[0].includes(`household_id=eq.${HH}`) && reads[0].includes("source=eq.kakao_skill"), `F2 기록 읽기 = 그 가계부·카카오 조건 하나 (${reads.join(" | ").slice(0, 200)})`);
    ok(!home.text.includes(CHAT_HOME), "F2 채팅 키는 예전처럼 가려서만 보인다");
    ok(!home.text.includes("/ledger?all=1") && home.text.includes(`<a href="/?legacy=1&amp;tab=transactions&amp;household_id=${HH}">이 가계부의 기록 관리</a>`) && home.text.includes('<a href="/kakao-recent">다른 가계부</a>'), "F2 모든 가계부를 여는 ‘기록 전체 보기’ 대신 그 가계부의 기록 관리·다른 가계부 링크");
    const trip = await get(fx, `/kakao-recent?household_id=${TRIP}`, A);
    ok(trip.status === 200 && trip.text.includes("제주 카카오 저녁") && !trip.text.includes("집 카카오 점심"), "F2 다른 가계부를 고르면 그 가계부 것만");
    const missing = await counted(() => get(fx, `/kakao-recent?household_id=${uuidOf("v156-kakao-missing")}`, A));
    ok(missing.status === 303 && missing.location === "/kakao-recent?err=admin_household_not_found" && transactionReads(missing.paths).length === 0, `F2 없는 가계부 = 고르기 + ‘찾지 못함’, 기록 읽기 없음 (${missing.status} ${missing.location})`);
    for (const table of ["transactions", "households"]) {
      const failed = await failing((req) => req.table === table, () => get(fx, `/kakao-recent?household_id=${HH}`, A));
      ok(failed.status === 503 && failed.text.includes("가계부나 기록을 읽지 못했습니다.") && !failed.text.includes("집 카카오 점심"), `F2 ${table} 를 못 읽으면 503(빈 표로 보이지 않는다) (${failed.status})`);
    }
    const viaFind = await get(fx, `/admin/find?q=${U1}&for=kakao-recent`, A);
    ok(viaFind.status === 303 && viaFind.location === `/kakao-recent?household_id=${U1}`, `F2 고르기의 찾기로 한 곳이 맞으면 그 가계부의 카카오 저장 확인 (${viaFind.status} ${viaFind.location})`);
    const anon = await get(fx, "/kakao-recent");
    eq(`${anon.status} ${anon.location}`, "303 /?legacy=1", "F2 세션 없는 카카오 저장 확인은 예전처럼 /?legacy=1 로");
    const diagnostics = await get(fx, "/diagnostics", A);
    ok(diagnostics.status === 200 && diagnostics.text.includes('<a class="link" href="/kakao-recent">카카오 저장 확인(가계부별)</a>'), `F2 시스템 진단의 링크 글이 사실대로(가계부별) (${diagnostics.status})`);
  });

  await section("F3 쿠키로 부른 API 쓰기의 출처 확인", async () => {
    const body = { household_id: HH, user_id: "user-bin", type: "expense", amount: 2468, transaction_date: "2026-07-26", memo: "v156 출처 확인", category: "식비", payment_method: "카드" };
    const rpc = bulkRpc();
    try {
      const before = JSON.stringify(db.transactions);
      for (const [what, opts] of [
        ["출처 머리 없음", { proof: false }],
        ["Sec-Fetch-Site: same-site", { proof: false, headers: { "sec-fetch-site": "same-site" } }],
        ["Origin: null", { proof: false, headers: { origin: "null" } }],
        ["다른 출처", { proof: false, headers: { origin: "https://elsewhere.example", "sec-fetch-site": "cross-site" } }],
      ]) {
        for (const [method, path, payload] of [["POST", "/api/transactions", body], ["PATCH", "/api/transactions/batch", { ids: [TX[0]], household_id: HH, category: "출처" }], ["PATCH", `/api/transactions/${TX[0]}`, { memo: "출처" }], ["DELETE", `/api/transactions/${TX[1]}`, undefined]]) {
          const reply = await writesDuring(() => api(fx, path, { method, body: payload, cookie: A, token: "", ...opts }));
          ok(reply.status === 403 && reply.data?.error === "cross_site_request_blocked" && reply.writes.length === 0 && rpc.calls.length === 0 && JSON.stringify(db.transactions) === before, `F3 쿠키 ${method} ${path.replace(/[0-9a-f-]{36}/, ":id")}(${what}) = 403·쓰기 0 (${reply.status} ${reply.data?.error} · 쓰기 ${reply.writes.length})`);
        }
      }
      const read = await api(fx, `/api/transactions?household_id=${HH}&month=${MONTH}`, { cookie: A, token: "", proof: false });
      ok(read.status === 200 && read.data?.ok === true, `F3 쿠키 읽기(GET)는 출처 머리 없이도 그대로 (${read.status})`);
      for (const [what, memo, opts] of [
        ["토큰(Bearer)·출처 머리 없음", "v156 토큰 쓰기", { proof: false }],
        ["토큰과 쿠키·출처 머리 없음", "v156 토큰과 쿠키 쓰기", { cookie: A, proof: false }],
        ["쿠키·같은 출처(Origin)", "v156 쿠키 같은 출처", { cookie: A, token: "" }],
        ["쿠키·Sec-Fetch-Site: same-origin 만", "v156 쿠키 sec-fetch", { cookie: A, token: "", proof: false, headers: { "sec-fetch-site": "same-origin" } }],
      ]) {
        const reply = await api(fx, "/api/transactions", { method: "POST", body: { ...body, memo }, ...opts });
        ok(reply.status === 200 && db.transactions.some((row) => row.memo === memo && row.household_id === HH), `F3 ${what} 쓰기는 그대로 저장 (${reply.status} ${reply.data?.error || ""})`);
      }
    } finally { rpc.restore(); }
  });

  await section("F4 답의 칸(채팅 키)", async () => {
    const patched = await api(fx, `/api/transactions/${KH}`, { method: "PATCH", body: { memo: "집 카카오 점심(고침)" } });
    const keys = Object.keys(patched.data?.item || {});
    ok(patched.status === 200 && patched.data?.item?.id === KH && patched.data.item.memo === "집 카카오 점심(고침)" && keys.every((key) => ITEM_FIELDS.has(key) || (key.startsWith("__") && typeof patched.data.item[key] === "boolean")), `F4 기록 하나 수정의 item = 기록 칸만 (${keys.join(",")})`);
    ok(!keys.includes("source_user_key") && !patched.text.includes(CHAT_HOME), "F4 카카오 기록을 고친 답에 채팅 키가 없다(예전 = DB 함수가 돌려준 행 전체)");
    ok(db.transactions.find((row) => row.id === KH)?.source_user_key === CHAT_HOME && db.transactions.find((row) => row.id === KH)?.memo === "집 카카오 점심(고침)", "F4 (장면) 저장소는 고쳐졌고 채팅 키는 그대로");
    const created = await api(fx, "/api/transactions", { method: "POST", body: { household_id: HH, user_id: "user-bin", type: "expense", amount: 1357, transaction_date: "2026-07-27", memo: "v156 생성 칸" } });
    const createdKeys = Object.keys(created.data?.item || {});
    ok(created.status === 200 && created.data?.item?.household_id === HH && created.data.item.amount === 1357 && createdKeys.length > 0 && createdKeys.every((key) => ITEM_FIELDS.has(key) || (key.startsWith("__") && typeof created.data.item[key] === "boolean")), `F4 생성의 item = 기록 칸만 (${createdKeys.join(",")})`);
    // 실제 PostgREST 는 넣은 줄의 모든 칸을 돌려준다(픽스처는 넣은 칸만) — 그 꼴로 흉내 내도 생성의 item 은 기록 칸만이다.
    const createdId = uuidOf("v156-f4-created");
    const restoreInsert = intercept(({ url, method, init }) => {
      if (url.pathname !== "/rest/v1/transactions" || method !== "POST") return null;
      const sent = JSON.parse(String(init?.body || "{}"));
      const row = { ...(Array.isArray(sent) ? sent[0] : sent), id: createdId, created_at: "2026-12-04T00:00:00.000Z", updated_at: "2026-12-04T00:00:00.000Z", source_user_key: CHAT_TRIP, deleted_at: null };
      return new Response(JSON.stringify([row]), { status: 201, headers: { "content-type": "application/json" } });
    });
    let createdFull;
    try { createdFull = await api(fx, "/api/transactions", { method: "POST", body: { household_id: HH, user_id: "user-bin", type: "expense", amount: 2469, transaction_date: "2026-07-27", memo: "v156 생성 전체 칸" } }); } finally { restoreInsert(); }
    const fullKeys = Object.keys(createdFull.data?.item || {});
    ok(createdFull.status === 200 && createdFull.data?.item?.id === createdId && !fullKeys.includes("source_user_key") && !fullKeys.includes("deleted_at") && !createdFull.text.includes(CHAT_TRIP) && fullKeys.every((key) => ITEM_FIELDS.has(key)), `F4 생성: DB 가 모든 칸을 돌려줘도 item 은 기록 칸만 (${createdFull.status} ${fullKeys.join(",")})`);
    const list = await counted(() => api(fx, `/api/transactions?household_id=${HH}&month=${MONTH}`));
    const select = (transactionReads(list.paths)[0] || "").match(/select=([^&]*)/)?.[1] || "";
    eq(select, LIST_SELECT, "F4 기록 목록은 DB 에서 정한 칸만 읽는다(채팅 키 칸 없음)");
  });

  await section("F5 원문 JSON 의 가계부 칸 두 번", async () => {
    const tail = `"user_id":"user-bin","type":"expense","amount":2222,"transaction_date":"2026-07-28"`;
    const snapshot = JSON.stringify(db.transactions);
    const rpc = bulkRpc();
    try {
      for (const [what, path, method, raw] of [
        ["생성: 집 다음 제주", "/api/transactions", "POST", `{"household_id":"${HH}",${tail},"memo":"v156 중복 키","household_id":"${TRIP}"}`],
        ["생성: 같은 값 두 번", "/api/transactions", "POST", `{"household_id":"${HH}",${tail},"memo":"v156 같은 값 두 번","household_id":"${HH}"}`],
        ["생성: 둘째 이름을 \\u005f 로 적음", "/api/transactions", "POST", `{"household_id":"${HH}",${tail},"memo":"v156 이스케이프","household\\u005fid":"${TRIP}"}`],
        ["생성: 둘째가 안쪽 객체", "/api/transactions", "POST", `{"household_id":"${HH}",${tail},"memo":"v156 안쪽","meta":{"household_id":"${TRIP}"}}`],
        ["일괄: 집 다음 제주", "/api/transactions/batch", "PATCH", `{"household_id":"${HH}","ids":["${TX[3]}"],"category":"중복 키","household_id":"${TRIP}"}`],
        ["일괄: 제주 다음 이스케이프한 제주", "/api/transactions/batch", "PATCH", `{"household_id":"${TRIP}","ids":["${TX[3]}"],"category":"중복 키","\\u0068ousehold_id":"${TRIP}"}`],
        ["기록 하나 수정", `/api/transactions/${TX[3]}`, "PATCH", `{"memo":"중복 키","household_id":"${TRIP}","household_id":"${TRIP}"}`],
      ]) {
        const reply = await writesDuring(() => api(fx, path, { method, raw }));
        ok(reply.status === 400 && reply.data?.error === "household_many" && reply.data?.message === MANY && reply.writes.length === 0 && rpc.calls.length === 0 && JSON.stringify(db.transactions) === snapshot, `F5 ${what} = 400 household_many·쓰기 0 (${reply.status} ${reply.data?.error} · 쓰기 ${reply.writes.length})`);
      }
    } finally { rpc.restore(); }
    // 글 값 안의 "household_id": 는 칸이 아니다.
    const inside = await api(fx, "/api/transactions", { method: "POST", raw: `{"household_id":"${HH}",${tail},"memo":"메모 \\"household_id\\":\\"${TRIP}\\" 글"}` });
    ok(inside.status === 200 && db.transactions.some((row) => row.household_id === HH && row.memo === `메모 "household_id":"${TRIP}" 글`), `F5 글 값 안의 "household_id": 는 칸이 아니다(그대로 저장) (${inside.status} ${inside.data?.error || ""})`);
  });

  await section("F7 대소문자(API)", async () => {
    const U1U = upper(U1);
    const list = await counted(() => api(fx, `/api/transactions?household_id=${U1U}&household_id=${U1}&month=${MONTH}`));
    ok(list.status === 200 && (list.data?.items || []).length === 2 && list.data.items.every((row) => row.household_id === U1) && transactionReads(list.paths).length === 1 && transactionReads(list.paths)[0].includes(`household_id=eq.${U1}`), `F7 API 목록: 같은 가계부의 대·소문자 = 한 가계부(소문자로 읽음) (${list.status} ${list.data?.error || ""})`);
    const boot = await api(fx, `/api/bootstrap?household_id=${U1U}&month=${MONTH}`);
    ok(boot.status === 200 && boot.data?.selected_household_id === U1 && boot.data?.summary?.month_expense === 6001, `F7 bootstrap: 대문자 가계부 = 그 가계부 (${boot.status} ${boot.data?.selected_household_id} · ${boot.data?.summary?.month_expense})`);
    const rpc = bulkRpc();
    try {
      const batch = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { household_id: U1U, ids: [upper(TXU[0]), TXU[0], ` ${upper(TXU[1])} `], category: "대소문자" } });
      ok(batch.status === 200 && batch.data?.updatedCount === 2 && rpc.calls.length === 1 && rpc.calls[0].p_household_id === U1 && JSON.stringify(rpc.calls[0].p_transaction_ids) === JSON.stringify([TXU[0], TXU[1]]), `F7 일괄: 대문자 가계부·대문자 기록 id·같은 기록 두 번 = 두 건 고침(예전 409) (${batch.status} ${batch.data?.error || batch.data?.updatedCount} · ${JSON.stringify(rpc.calls[0]?.p_transaction_ids)})`);
      ok(db.transactions.filter((row) => TXU.includes(row.id)).every((row) => row.category === "대소문자"), "F7 일괄: 그 두 기록이 고쳐졌다");
    } finally { rpc.restore(); }
    const single = await api(fx, `/api/transactions/${upper(TXU[0])}?household_id=${U1U}`, { method: "PATCH", body: { memo: "대소문자 하나" } });
    ok(single.status === 200 && db.transactions.find((row) => row.id === TXU[0])?.memo === "대소문자 하나", `F7 기록 하나: 대문자 id·대문자 가계부 = 그 기록 (${single.status} ${single.data?.error || ""})`);
  });

  await section("F8 일괄 ids 꼴", async () => {
    const rpc = bulkRpc();
    try {
      const snapshot = JSON.stringify(db.transactions);
      for (const [what, ids] of [["문자열", TX[0]], ["배열 안 배열", [[TX[0]]]], ["빈 id 섞임", ["", TX[0]]], ["빈칸 id 섞임", ["   ", TX[0]]], ["숫자", [123]], ["null 섞임", [null, TX[0]]], ["객체 원소", [{ id: TX[0] }]], ["uuid 꼴이 아닌 글자", ["home-1"]], ["배열이 아닌 객체", { 0: TX[0] }]]) {
        const reply = await writesDuring(() => api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids, household_id: HH, category: "꼴" } }));
        ok(reply.status === 400 && reply.data?.error === "invalid_ids" && reply.writes.length === 0 && rpc.calls.length === 0 && JSON.stringify(db.transactions) === snapshot, `F8 ids ${what} = 400 invalid_ids·함수 0번 (${reply.status} ${reply.data?.error} · 함수 ${rpc.calls.length})`);
      }
      for (const ids of [[], null]) {
        const reply = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids, household_id: HH, category: "꼴" } });
        ok(reply.status === 400 && reply.data?.error === "ids_required" && rpc.calls.length === 0, `F8 ids ${JSON.stringify(ids)} = 예전처럼 ids_required (${reply.status} ${reply.data?.error})`);
      }
      const many = await writesDuring(() => api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: Array.from({ length: 501 }, (_, i) => uuidOf(`v156-f8-many-${i}`)), household_id: HH, category: "많음" } }));
      ok(many.status === 400 && many.data?.error === "too_many_ids" && many.writes.length === 0 && rpc.calls.length === 0, `F8 서로 다른 501건 = 400 too_many_ids·함수 0번 (${many.status} ${many.data?.error})`);
      const dup = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: Array.from({ length: 501 }, (_, i) => (i % 2 ? upper(TX[0]) : TX[0])), household_id: HH, category: "같은 기록" } });
      ok(dup.status === 200 && dup.data?.updatedCount === 1 && rpc.calls.length === 1 && JSON.stringify(rpc.calls[0].p_transaction_ids) === JSON.stringify([TX[0]]), `F8 같은 기록 501번(대·소문자 섞임) = 하나로 세어 상한 안·한 건 (${dup.status} ${dup.data?.error || dup.data?.updatedCount})`);
    } finally { rpc.restore(); }
  });

  await section("F9 사전 조회 뒤 DB 함수 오류·읽기 횟수", async () => {
    const missing = await counted(() => api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [uuidOf("v156-f9-none-1"), uuidOf("v156-f9-none-2")], household_id: HH, category: "x" } }));
    const other = await counted(() => api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[3], KT], household_id: HH, category: "x" } }));
    ok(missing.status === 409 && other.status === 409 && missing.text === other.text && missing.calls === other.calls && missing.paths.filter((line) => line.startsWith("GET transactions")).length === other.paths.filter((line) => line.startsWith("GET transactions")).length, `F9 없는 기록·다른 가계부 기록(각 2건) = 같은 답·같은 저장소 읽기 횟수 (${missing.calls} · ${other.calls})`);
    for (const name of ["bulk_household_scope_mismatch", "transaction_not_found"]) {
      const rpc = bulkRpc({ raise: name });
      try {
        const snapshot = JSON.stringify(db.transactions);
        const reply = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[0], TX[1]], household_id: HH, category: "사라짐" } });
        ok(reply.status === 409 && reply.text === missing.text && rpc.calls.length === 1 && JSON.stringify(db.transactions) === snapshot, `F9 사전 조회 뒤 일괄 함수가 ${name} = 사전 검사와 같은 409(같은 본문)·변경 0 (예전 500) (${reply.status} ${reply.data?.error})`);
      } finally { rpc.restore(); }
    }
    const rpc = bulkRpc({ raise: "invalid_bulk_size" });
    try {
      const reply = await api(fx, "/api/transactions/batch", { method: "PATCH", body: { ids: [TX[0]], household_id: HH, category: "다른 오류" } });
      ok(reply.status === 500, `F9 다른 DB 오류는 예전처럼 처리 못 한 오류(500)로 둔다 (${reply.status})`);
    } finally { rpc.restore(); }
    for (const [method, rpcName] of [["PATCH", "accountbook_update_transaction_v227"], ["DELETE", "accountbook_delete_transaction_v227"]]) {
      const restore = intercept(({ url }) => (url.pathname === `/rest/v1/rpc/${rpcName}` ? dbRaise("transaction_not_found") : null));
      try {
        const payload = method === "PATCH" ? { memo: "사라짐" } : undefined;
        const scoped = await api(fx, `/api/transactions/${TX[0]}?household_id=${HH}`, { method, body: payload });
        ok(scoped.status === 409 && scoped.text === missing.text, `F9 기록 하나 ${method}: 사전 조회 뒤 DB 함수가 transaction_not_found(가계부를 적음) = 일괄과 같은 409 (${scoped.status} ${scoped.data?.error})`);
        const plain = await api(fx, `/api/transactions/${TX[0]}`, { method, body: payload });
        ok(plain.status === 404 && plain.data?.error === "not_found", `F9 기록 하나 ${method}: 가계부를 적지 않으면 없는 기록과 같은 404 (예전 500) (${plain.status} ${plain.data?.error})`);
      } finally { restore(); }
    }
    ok(db.transactions.some((row) => row.id === TX[0]) && db.transactions.find((row) => row.id === TX[0])?.memo !== "사라짐", "F9 (장면) 그 기록은 그대로");
  });

  await section("F10 bootstrap 목록 칸·30곳 경계", async () => {
    const codes = db.households.map((row) => String(row.invite_code || "")).filter((code) => code.length >= 6);
    const none = await api(fx, `/api/bootstrap?month=${MONTH}`);
    const scoped = await api(fx, `/api/bootstrap?household_id=${HH}&month=${MONTH}`);
    for (const [label, reply] of [["가계부 없음 400", none], ["가계부 고름 200", scoped]]) {
      const listed = reply.data?.households || [];
      ok(listed.length === 30 && listed.every((row) => JSON.stringify(Object.keys(row)) === JSON.stringify(["id", "name", "created_at"])), `F10 bootstrap(${label}) 가계부 목록 칸 = id·name·created_at (${JSON.stringify(Object.keys(listed[0] || {}))})`);
      ok(!reply.text.includes("invite_code") && codes.every((code) => !reply.text.includes(code)), `F10 bootstrap(${label}) 답에 초대코드가 없다(예전 = 목록마다 실림)`);
    }
    const saved = db.households.slice();
    const keep = [saved.find((row) => row.id === HH), saved.find((row) => row.id === TRIP), ...saved.filter((row) => row.id !== HH && row.id !== TRIP)];
    try {
      for (const [total, more] of [[29, false], [30, false], [31, true]]) {
        db.households.length = 0;
        for (const row of keep.slice(0, total)) db.households.push(row);
        const reply = await api(fx, `/api/bootstrap?household_id=${HH}&month=${MONTH}`);
        ok(reply.status === 200 && (reply.data?.households || []).length === Math.min(total, 30) && reply.data.households_more === more, `F10 가계부 ${total}곳 = 목록 ${Math.min(total, 30)}곳·‘더 있음’ ${more} (${(reply.data?.households || []).length} · ${reply.data?.households_more})`);
      }
    } finally {
      db.households.length = 0;
      for (const row of saved) db.households.push(row);
    }
  });

  await section("F11 기록 하나 수정·삭제에 적은 가계부", async () => {
    const tripRow = () => JSON.stringify(db.transactions.find((row) => row.id === TX[3]));
    const before = tripRow();
    const refusals = [];
    for (const [what, method, path, payload] of [
      ["수정: 집을 적고 제주 기록", "PATCH", `/api/transactions/${TX[3]}?household_id=${HH}`, { memo: "범위 밖" }],
      ["삭제: 집을 적고 제주 기록", "DELETE", `/api/transactions/${TX[3]}?household_id=${HH}`, undefined],
      ["수정: 집을 적고 없는 기록", "PATCH", `/api/transactions/${uuidOf("v156-f11-none")}?household_id=${HH}`, { memo: "없음" }],
      ["삭제: 집을 적고 없는 기록", "DELETE", `/api/transactions/${uuidOf("v156-f11-none")}?household_id=${HH}`, undefined],
    ]) {
      const reply = await writesDuring(() => api(fx, path, { method, body: payload }));
      refusals.push(reply.text);
      ok(reply.status === 409 && reply.data?.error === "household_scope_mismatch" && reply.writes.length === 0 && tripRow() === before, `F11 ${what} = 409·쓰기 0(예전 = 그 기록을 고치거나 지움) (${reply.status} ${reply.data?.error} · 쓰기 ${reply.writes.length})`);
    }
    ok(new Set(refusals).size === 1 && JSON.parse(refusals[0]).message === MISMATCH, `F11 다른 가계부 기록·없는 기록은 같은 답(일괄과 같은 본문) (${new Set(refusals).size}가지)`);
    for (const method of ["PATCH", "DELETE"]) {
      const many = await writesDuring(() => api(fx, `/api/transactions/${TX[3]}?household_id=${HH}&household_id=${TRIP}`, { method, body: method === "PATCH" ? { memo: "둘" } : undefined }));
      ok(many.status === 400 && many.data?.error === "household_many" && many.writes.length === 0 && tripRow() === before, `F11 ${method} 가계부 둘 = 400 household_many·쓰기 0 (${many.status} ${many.data?.error})`);
    }
    const missingPlain = await api(fx, `/api/transactions/${uuidOf("v156-f11-none")}`, { method: "PATCH", body: { memo: "없음" } });
    ok(missingPlain.status === 404 && missingPlain.data?.error === "not_found", `F11 가계부를 적지 않은 없는 기록은 예전처럼 404 (${missingPlain.status})`);
    const own = await api(fx, `/api/transactions/${TX[3]}?household_id=%20${TRIP}%20`, { method: "PATCH", body: { memo: "제주 범위 안" } });
    ok(own.status === 200 && db.transactions.find((row) => row.id === TX[3])?.memo === "제주 범위 안", `F11 그 기록의 가계부를 적으면 고친다 (${own.status})`);
    const plain = await api(fx, `/api/transactions/${TX[3]}`, { method: "PATCH", body: { memo: "가계부 없이" } });
    ok(plain.status === 200 && db.transactions.find((row) => row.id === TX[3])?.memo === "가계부 없이", `F11 가계부를 적지 않으면 예전처럼 그 기록의 가계부로 고친다 (${plain.status})`);
    const victims = [uuidOf("v156-f11-victim-1"), uuidOf("v156-f11-victim-2")];
    for (const id of victims) db.transactions.push({ id, household_id: TRIP, user_id: "user-bin", transaction_date: "2026-07-29", type: "expense", amount: 900, category: "기타", memo: "지울 기록", payment_method: "", source: "web", raw_text: "지울 기록", created_at: "2026-07-29T00:00:00.000Z" });
    const delScoped = await api(fx, `/api/transactions/${victims[0]}?household_id=${TRIP}`, { method: "DELETE" });
    const delPlain = await api(fx, `/api/transactions/${victims[1]}`, { method: "DELETE" });
    ok(delScoped.status === 200 && delPlain.status === 200 && !db.transactions.some((row) => victims.includes(row.id)), `F11 삭제: 그 기록의 가계부를 적거나 적지 않으면 예전처럼 지운다 (${delScoped.status} · ${delPlain.status})`);
  });

  // ── Codex 재검토(review-2)로 고친 것 — 관리자 JSON API ─────────────────────────────────────────
  const writesOf = (paths) => paths.filter((line) => !/^(GET|HEAD) /.test(line));
  await section("R2 F3 토큰 판정·출처 확인", async () => {
    const body = { household_id: HH, user_id: "user-bin", type: "expense", amount: 3579, transaction_date: "2026-07-26", category: "식비", payment_method: "카드" };
    // 틀린 토큰 + 유효한 관리자 쿠키, 출처 증거 없음 = 쿠키로 부른 쓰기 → 403·쓰기 0(틀린 토큰이 출처 확인을 비켜 가지 않는다).
    const before = JSON.stringify(db.transactions);
    const wrong = await writesDuring(() => api(fx, "/api/transactions", { method: "POST", body: { ...body, memo: "v156 틀린 토큰" }, cookie: A, token: "v156-wrong-token", proof: false }));
    ok(wrong.status === 403 && wrong.data?.error === "cross_site_request_blocked" && wrong.writes.length === 0 && JSON.stringify(db.transactions) === before, `R2 F3 틀린 토큰 + 관리자 쿠키(출처 증거 없음) = 403·쓰기 0 (${wrong.status} ${wrong.data?.error} · 쓰기 ${wrong.writes.length})`);
    // 같은 출처 Origin 만(Sec-Fetch-Site 없음) = 출처 증거 → 저장.
    const originOnly = await api(fx, "/api/transactions", { method: "POST", body: { ...body, memo: "v156 Origin 만" }, cookie: A, token: "", proof: false, headers: { origin: BASE } });
    ok(originOnly.status === 200 && db.transactions.some((row) => row.memo === "v156 Origin 만"), `R2 F3 쿠키·같은 출처 Origin 만(Sec-Fetch-Site 없음) = 저장 (${originOnly.status} ${originOnly.data?.error || ""})`);
    // 설정 토큰에 앞뒤 빈칸 — 인증과 쿠키 동반 쓰기의 출처 예외가 같은 판정(예전 = 토큰만은 저장, 쿠키가 붙으면 403).
    const saved = fx.env.ADMIN_API_TOKEN;
    fx.env.ADMIN_API_TOKEN = `  ${TOKEN}  `;
    try {
      for (const [what, memo, opts] of [["토큰만", "v156 빈칸 설정 토큰만", { proof: false }], ["토큰과 쿠키", "v156 빈칸 설정 토큰과 쿠키", { cookie: A, proof: false }]]) {
        const reply = await api(fx, "/api/transactions", { method: "POST", body: { ...body, memo }, ...opts });
        ok(reply.status === 200 && db.transactions.some((row) => row.memo === memo), `R2 F3 설정 토큰 앞뒤 빈칸·${what}(출처 머리 없음) = 저장 (${reply.status} ${reply.data?.error || ""})`);
      }
      const wrongSpaced = await writesDuring(() => api(fx, "/api/transactions", { method: "POST", body: { ...body, memo: "v156 빈칸 설정 틀린 토큰" }, cookie: A, token: "v156-wrong-token", proof: false }));
      ok(wrongSpaced.status === 403 && wrongSpaced.writes.length === 0, `R2 F3 설정 토큰 앞뒤 빈칸·틀린 토큰 + 쿠키(출처 증거 없음) = 403·쓰기 0 (${wrongSpaced.status})`);
    } finally { fx.env.ADMIN_API_TOKEN = saved; }
  });

  await section("R2 F5 안쪽의 가계부 칸", async () => {
    const NESTED = "가계부(household_id)는 주소나 본문 맨 바깥에만 적어 주세요. 본문 안쪽(객체·배열 속)에 적힌 요청이라 아무것도 바꾸지 않았습니다.";
    const escapedName = `household${String.fromCharCode(92)}u005fid`;
    const tail = `"user_id":"user-bin","type":"expense","amount":2323,"transaction_date":"2026-07-28"`;
    const snapshot = JSON.stringify(db.transactions);
    const rpc = bulkRpc();
    try {
      for (const [what, path, method, raw] of [
        ["일괄: 주소 집·본문 안쪽 객체에 제주 하나", `/api/transactions/batch?household_id=${HH}`, "PATCH", `{"ids":["${TX[0]}"],"category":"안쪽","meta":{"household_id":"${TRIP}"}}`],
        ["일괄: 주소 없음·본문 안쪽에만 집", "/api/transactions/batch", "PATCH", `{"ids":["${TX[0]}"],"category":"안쪽","meta":{"household_id":"${HH}"}}`],
        ["일괄: 안쪽 칸 이름을 이스케이프로", `/api/transactions/batch?household_id=${HH}`, "PATCH", `{"ids":["${TX[0]}"],"category":"안쪽","meta":{"${escapedName}":"${TRIP}"}}`],
        ["기록 하나: 주소 집·안쪽 객체에 제주", `/api/transactions/${TX[0]}?household_id=${HH}`, "PATCH", `{"memo":"안쪽","meta":{"household_id":"${TRIP}"}}`],
        ["기록 하나: 주소 없음·배열 안 객체에 제주", `/api/transactions/${TX[0]}`, "PATCH", `{"memo":"배열 안","tags":[{"household_id":"${TRIP}"}]}`],
        ["생성: 안쪽에만 집", "/api/transactions", "POST", `{${tail},"memo":"v156 안쪽만","meta":{"household_id":"${HH}"}}`],
      ]) {
        const reply = await counted(() => api(fx, path, { method, raw }));
        ok(reply.status === 400 && reply.data?.error === "household_nested" && reply.data?.message === NESTED && writesOf(reply.paths).length === 0 && rpc.calls.length === 0 && transactionReads(reply.paths).length === 0 && JSON.stringify(db.transactions) === snapshot, `R2 F5 ${what} = 400 household_nested·기록 읽기 0·쓰기 0 (${reply.status} ${reply.data?.error} · 읽기 ${transactionReads(reply.paths).length} · 쓰기 ${writesOf(reply.paths).length})`);
      }
    } finally { rpc.restore(); }
    // 글 값 속의 "household_id": 는 칸이 아니다(기록 하나 수정도 그대로 고친다).
    const insideText = await api(fx, `/api/transactions/${TX[0]}?household_id=${HH}`, { method: "PATCH", raw: `{"memo":"안쪽 글 \\"household_id\\":\\"${TRIP}\\" 그대로"}` });
    ok(insideText.status === 200 && db.transactions.find((row) => row.id === TX[0])?.memo === `안쪽 글 "household_id":"${TRIP}" 그대로`, `R2 F5 글 값 속의 "household_id": 는 칸이 아니다(그대로 고침) (${insideText.status} ${insideText.data?.error || ""})`);
  });

  await section("R2 F9 DB 오류는 SQLSTATE·message 로만", async () => {
    // 다른 오류의 details·hint(기록 원문이 들어갈 수 있다)에 범위 오류 이름이 들어 있어도 409·404 로 바뀌지 않는다. SQLSTATE 가 P0001 이 아니면 이름이 같아도 그렇다.
    const json = (status, body) => () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    const dup = json(409, { code: "23505", details: "Key (household_id, source_user_key, transaction_date, type, amount, raw_text)=(x, y, 2026-07-20, expense, 10000, 점심 transaction_not_found bulk_household_scope_mismatch) already exists.", hint: null, message: "duplicate key value violates unique constraint \"transactions_kakao_request_unique_idx\"" });
    const otherRaise = json(400, { code: "P0001", details: "bulk_household_scope_mismatch transaction_not_found", hint: "transaction_not_found", message: "other_failure" });
    const otherCode = json(400, { code: "42501", details: null, hint: null, message: "transaction_not_found" });
    const cases = [
      ["일괄", "accountbook_bulk_transactions_v227", "PATCH", "/api/transactions/batch", { ids: [TX[0]], household_id: HH, category: "x" }],
      ["기록 하나 수정(가계부 적음)", "accountbook_update_transaction_v227", "PATCH", `/api/transactions/${TX[0]}?household_id=${HH}`, { memo: "x" }],
      ["기록 하나 수정", "accountbook_update_transaction_v227", "PATCH", `/api/transactions/${TX[0]}`, { memo: "x" }],
      ["기록 하나 삭제", "accountbook_delete_transaction_v227", "DELETE", `/api/transactions/${TX[0]}`, undefined],
    ];
    const snapshot = JSON.stringify(db.transactions);
    for (const [label, make, expect] of [
      ["카카오 같은 글 중복(23505·details 에 이름)", dup, (what, reply) => (what === "기록 하나 삭제" ? reply.status === 500 : reply.status === 409 && reply.data?.error === "record_same_kakao_text")],
      ["다른 DB 예외(P0001·details·hint 에 이름)", otherRaise, (_, reply) => reply.status === 500],
      ["SQLSTATE 가 P0001 이 아닌 같은 이름(42501)", otherCode, (_, reply) => reply.status === 500],
    ]) {
      for (const [what, rpcName, method, path, body] of cases) {
        const restore = intercept(({ url }) => (url.pathname === `/rest/v1/rpc/${rpcName}` ? make() : null));
        let reply;
        try { reply = await api(fx, path, { method, body }); } finally { restore(); }
        ok(expect(what, reply) && reply.data?.error !== "household_scope_mismatch" && reply.data?.error !== "not_found", `R2 F9 ${label} · ${what} = 범위·없음으로 바꾸지 않는다 (${reply.status} ${reply.data?.error || ""})`);
      }
    }
    ok(JSON.stringify(db.transactions) === snapshot, "R2 F9 (장면) 기록은 그대로");
  });

  await section("R2 F10 bootstrap 가계부 둘·목록 읽기 칸", async () => {
    const many = await counted(() => api(fx, `/api/bootstrap?household_id=${HH}&household_id=${TRIP}&month=${MONTH}`));
    const householdReads = many.paths.filter((line) => /^GET households\b/.test(line));
    ok(many.status === 400 && many.data?.error === "household_many" && householdReads.length === 0 && Boolean(many.data) && !("households" in many.data) && !("households_more" in many.data), `R2 F10 bootstrap 가계부 둘 = 400 household_many·가계부 읽기 0·고르기 목록 없음 (${many.status} ${many.data?.error} · 가계부 읽기 ${householdReads.length} · 목록 ${(many.data?.households || []).length})`);
    for (const [label, path] of [["가계부 없음", `/api/bootstrap?month=${MONTH}`], ["가계부 고름", `/api/bootstrap?household_id=${HH}&month=${MONTH}`]]) {
      const reply = await counted(() => api(fx, path));
      const reads = reply.paths.filter((line) => /^GET households\?/.test(line) && line.includes("order=created_at.desc,id.desc"));
      const select = (reads[0] || "").match(/[?&]select=([^&]*)/)?.[1] || "";
      ok(reads.length === 1 && select === "id,name,created_at", `R2 F10 bootstrap(${label})의 목록 읽기 칸 = 정확히 id,name,created_at (${reads.length}번 · ${select})`);
    }
  });

  await section("R2 F11 본문을 실은 삭제", async () => {
    const DELETE_BODY = "기록 삭제 요청에는 본문을 싣지 않아요. 가계부는 주소의 household_id 로 적어 주세요. 아무것도 지우지 않았습니다.";
    const victim = uuidOf("v156-r2-delete-body");
    db.transactions.push({ id: victim, household_id: HH, user_id: "user-bin", transaction_date: "2026-07-29", type: "expense", amount: 800, category: "기타", memo: "본문 삭제 장면", payment_method: "", source: "web", raw_text: "본문 삭제 장면", created_at: "2026-07-29T00:00:00.000Z" });
    for (const [what, path, raw] of [
      ["주소에 가계부 없음·본문에 다른 가계부", `/api/transactions/${victim}`, JSON.stringify({ household_id: TRIP })],
      ["주소 집·본문에 다른 가계부", `/api/transactions/${victim}?household_id=${HH}`, JSON.stringify({ household_id: TRIP })],
      ["주소 집·본문에 같은 가계부", `/api/transactions/${victim}?household_id=${HH}`, JSON.stringify({ household_id: HH })],
      ["빈 객체 본문", `/api/transactions/${victim}`, "{}"],
      ["JSON 이 아닌 본문", `/api/transactions/${victim}`, "지워 주세요"],
    ]) {
      const reply = await counted(() => api(fx, path, { method: "DELETE", raw }));
      ok(reply.status === 400 && reply.data?.error === "delete_body_not_allowed" && reply.data?.message === DELETE_BODY && transactionReads(reply.paths).length === 0 && writesOf(reply.paths).length === 0 && db.transactions.some((row) => row.id === victim), `R2 F11 삭제 ${what} = 400 delete_body_not_allowed·기록 읽기 0·쓰기 0·기록 남음 (${reply.status} ${reply.data?.error} · 읽기 ${transactionReads(reply.paths).length} · 쓰기 ${writesOf(reply.paths).length})`);
    }
    // 빈칸뿐인 본문은 본문 없는 삭제와 같다(그대로 지운다).
    const blank = await api(fx, `/api/transactions/${victim}`, { method: "DELETE", raw: "  \n " });
    ok(blank.status === 200 && !db.transactions.some((row) => row.id === victim), `R2 F11 빈칸뿐인 본문의 삭제 = 예전처럼 지운다 (${blank.status} ${blank.data?.error || ""})`);
  });

  await section("B 달력: 같은 날 두 가계부", async () => {
    const day = "2026-07-16";
    const homeDay = db.transactions.filter((row) => row.household_id === HH && row.transaction_date === day);
    const tripDay = db.transactions.filter((row) => row.household_id === TRIP && row.transaction_date === day);
    ok(homeDay.length > 0 && tripDay.length > 0 && sumOf(homeDay, "expense") !== sumOf(tripDay, "expense"), "B (장면) 같은 날 두 가계부의 지출이 다르다");
    const calendar = await counted(() => api(fx, `/api/calendar?household_id=${HH}&month=${MONTH}`));
    const cell = (calendar.data?.days || []).find((row) => row.date === day);
    ok(calendar.status === 200 && cell?.expense === sumOf(homeDay, "expense") && cell?.count === homeDay.length, `B 달력의 그 날 = 고른 가계부만 (지출 ${cell?.expense} · 기대 ${sumOf(homeDay, "expense")}, 건수 ${cell?.count} · 기대 ${homeDay.length})`);
    ok(transactionReads(calendar.paths).length > 0 && transactionReads(calendar.paths).every((line) => line.includes(`household_id=eq.${HH}`)), "B 달력의 거래 읽기는 모두 그 가계부 조건");
  });

  // ── E 앱의 /ops-monitor 가 넘기는 관제 화면 ─────────────────────────────────────────────
  await section("E 앱의 관제 화면", async () => {
    const MONITOR_TOKEN = "v156-monitor-token";
    fx.env.OPS_MONITOR_TOKEN = MONITOR_TOKEN;
    const calls = [];
    fx.env.OPS_MONITOR = { fetch: (url, init) => { calls.push(String(url)); return monitor.fetch(new Request(url, init), { MONITOR_DB: {}, OPS_MONITOR_TOKEN: MONITOR_TOKEN }, {}); } };
    try {
      const page = await get(fx, "/ops-monitor", A);
      const link = (page.text.match(/<a class="button" id="adminHome" href="([^"]*)">관리 홈<\/a>/) || ["", ""])[1];
      ok(page.status === 200 && calls.some((url) => url.endsWith("/dashboard?base=/ops-monitor")) && link === "https://malhaebook.com/?legacy=1" && (page.text.match(/id="adminHome"/g) || []).length === 1, `E 앱 /ops-monitor 화면 머리에 관리 홈 링크 하나 — 앱 정본 절대 주소(${link}) (${page.status})`);
      let target = null;
      try { target = new URL(link); } catch (_) { target = null; }
      ok(target?.origin === BASE, `E 그 링크는 앱과 같은 도메인(${target?.origin})`);
      const home = await get(fx, target ? `${target.pathname}${target.search}` : "/?legacy=1", A);
      ok(home.status === 200 && currentNav(home.text).includes("관리 홈"), `E 그 링크는 관리 홈을 연다 (${home.status})`);
      const anon = await get(fx, "/ops-monitor");
      ok(anon.status === 303 && !anon.text.includes("adminHome"), `E 세션 없는 /ops-monitor 는 예전처럼 로그인으로 (${anon.status})`);
    } finally {
      delete fx.env.OPS_MONITOR;
      delete fx.env.OPS_MONITOR_TOKEN;
    }
  });
}));

// ── Codex 재검토(review-2)로 고친 것 — 관리 상세·백업 복구·카카오 저장 확인(uuid 가계부 둘의 픽스처) ──────────────────────
await withClock("2026-12-04", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "admin-scope-g-v229156";
  fx.env.ADMIN_SESSION_SECRET = "admin-scope-g-session-v229156";
  const db = fx.db;
  const GA = uuidOf("v156-g-a");
  const GB = uuidOf("v156-g-b");
  const GU = uuidOf("v156-g-user");
  db.users.push({ id: GU, kakao_user_key: "kakao_login:5150", nickname: "G 사람", created_at: "2026-11-01T00:00:00.000Z" });
  db.households.push({ id: GA, name: "G 가계부 A", invite_code: "V156GA01", created_at: "2026-11-20T00:00:00.000Z" }, { id: GB, name: "G 가계부 B", invite_code: "V156GB01", created_at: "2026-11-21T00:00:00.000Z" });
  for (const hid of [GA, GB]) db.household_members.push({ household_id: hid, user_id: GU, role: "owner", created_at: "2026-11-20T00:00:00.000Z" }, { household_id: hid, user_id: "user-bin", role: "member", created_at: "2026-11-20T00:00:00.000Z" });
  const GTX = [uuidOf("v156-g-tx-a1"), uuidOf("v156-g-tx-a2"), uuidOf("v156-g-tx-b1")];
  db.transactions.push(
    { id: GTX[0], household_id: GA, user_id: GU, transaction_date: "2026-07-10", type: "expense", amount: 1111, category: "식비", memo: "G A 기록", payment_method: "카드", source: "web", raw_text: "G A 기록", created_at: "2026-07-10T01:00:00.000Z" },
    { id: GTX[1], household_id: GA, user_id: GU, transaction_date: "2026-07-11", type: "expense", amount: 1212, category: "교통", memo: "G A 기록 둘", payment_method: "현금", source: "web", raw_text: "G A 기록 둘", created_at: "2026-07-11T01:00:00.000Z" },
    { id: GTX[2], household_id: GB, user_id: GU, transaction_date: "2026-07-10", type: "expense", amount: 2222, category: "식비", memo: "G B 기록", payment_method: "카드", source: "web", raw_text: "G B 기록", created_at: "2026-07-10T02:00:00.000Z" },
  );
  resetIsolateState();
  const loginResponse = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((loginResponse.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(A), "G 관리자 로그인 쿠키");
  const upper = (value) => String(value).toUpperCase();
  const adminOnly = (paths) => paths.every((line) => line.includes("accountbook_admin_security"));
  const writesOf = (paths) => paths.filter((line) => !/^(GET|HEAD) /.test(line));
  const others = (paths) => paths.filter((line) => !line.includes("accountbook_admin_security")).join(" | ").slice(0, 140);
  const returnTo = (location) => { try { return new URL(location, BASE).searchParams.get("return_to") || ""; } catch (_) { return ""; } };
  // 관리 화면 폼 POST(같은 출처 머리). 값이 배열이면 같은 칸을 여러 번 싣는다. multipart = 복구 단계(파일 + 칸).
  const post = async (path, fields, { multipart = false } = {}) => {
    resetIsolateState();
    const headers = { cookie: A, accept: "text/html", origin: BASE, "sec-fetch-site": "same-origin" };
    let body;
    if (multipart) {
      body = new FormData();
      for (const [key, value] of Object.entries(fields)) {
        for (const item of Array.isArray(value) ? value : [value]) {
          if (item && typeof item === "object" && "file" in item) body.append(key, new File([item.file], "file.json", { type: "application/json" }));
          else body.append(key, String(item));
        }
      }
    } else {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(fields)) for (const item of Array.isArray(value) ? value : [value]) params.append(key, String(item));
      body = params.toString();
      headers["content-type"] = "application/x-www-form-urlencoded";
    }
    const response = await app.fetch(new Request(`${BASE}${path}`, { method: "POST", headers, body }), fx.env, ctx);
    return { status: response.status, location: response.headers.get("location") || "", text: await response.text() };
  };
  const MANY_REDIRECT = "/admin/households?err=admin_household_many";
  const MANY_WRITE_REDIRECT = "/admin/households?err=admin_household_many_write";
  const MANY_WRITE_NOTICE = "가계부가 둘 이상 실려 아무것도 바꾸지 않았습니다. 목록에서 가계부를 하나 골라 다시 해 주세요.";
  const RESTORE_MANY = "가계부가 둘 이상 실려 처리하지 않았습니다. 파일 내용은 보지 않았고 아무 행도 저장하지 않았습니다. 화면을 새로고침한 뒤 가계부를 하나만 골라 주세요.";
  const pairs = [[`household_id=${GA}&household_id=${GB}`, "A → B"], [`household_id=${GB}&household_id=${GA}`, "B → A"], [`household_id=${GA}&household_id=&household_id=${GB}`, "A → 빈 값 → B"], [`household_id=${GA}&household_id=${upper(GB)}`, "A → 대문자 B"]];

  await section("R2 F1 가계부 상세의 기록 CSV·회원 번호 넣기 확인·목록 바로 열기(가계부 둘)", async () => {
    for (const [what, pathOf] of [
      ["상세 기록 CSV", (q) => `/admin/households/backup.csv?${q}`],
      ["회원 번호 넣기 확인", (q) => `/admin/households/add-member?${q}&member_code=AB12-CD34&role=member`],
      ["목록 바로 열기", (q) => `/admin/households?${q}`],
    ]) {
      for (const [q, order] of pairs) {
        const reply = await counted(() => get(fx, pathOf(q), A));
        ok(reply.status === 303 && reply.location === MANY_REDIRECT && !/attachment/.test(reply.disposition) && adminOnly(reply.paths), `R2 F1 ${what} 가계부 둘(${order}) = 목록 + 안내, 가계부·명단·기록 읽기 없음 (${reply.status} ${reply.location} · ${others(reply.paths)})`);
        const anon = await get(fx, pathOf(q));
        eq(returnTo(anon.location), MANY_REDIRECT, `R2 F1 세션 없이 연 ${what} 가계부 둘(${order})의 로그인 복귀 주소 = 목록 + 안내(첫 값의 가계부가 아님)`);
      }
    }
    for (const [q, order] of [[`id=${GA}&household_id=${GB}`, "id A · household_id B"], [`id=${GA}&id=${GB}`, "id 둘"], [`household_id=${GB}&id=${GA}`, "household_id B · id A"]]) {
      const reply = await counted(() => get(fx, `/admin/households?${q}`, A));
      ok(reply.status === 303 && reply.location === MANY_REDIRECT && adminOnly(reply.paths), `R2 F1 목록 바로 열기 ${order} = 목록 + 안내 (${reply.status} ${reply.location})`);
      const anon = await get(fx, `/admin/households?${q}`);
      eq(returnTo(anon.location), MANY_REDIRECT, `R2 F1 세션 없이 연 목록 바로 열기 ${order}의 로그인 복귀 주소 = 목록 + 안내`);
    }
    // 가계부 하나(같은 값 두 번·대소문자 포함)는 예전 그대로.
    const csv = await get(fx, `/admin/households/backup.csv?household_id=${GA}&household_id=${upper(GA)}`, A);
    ok(csv.status === 200 && /text\/csv/.test(csv.type) && csv.text.includes("G A 기록") && !csv.text.includes("G B 기록"), `R2 F1 같은 가계부를 두 번 적은 상세 기록 CSV = 그 가계부의 CSV (${csv.status} ${csv.type})`);
    const direct = await get(fx, `/admin/households?id=${GA}&household_id=${GA}`, A);
    eq(`${direct.status} ${direct.location}`, `303 /admin/households/${GA}`, "R2 F1 목록 바로 열기에 같은 가계부 두 번 = 그 상세");
    const anonCsv = await get(fx, `/admin/households/backup.csv?household_id=${GA}`);
    eq(returnTo(anonCsv.location), `/admin/households/backup.csv?household_id=${GA}`, "R2 F1 세션 없이 연 상세 기록 CSV(가계부 하나)의 로그인 복귀 주소는 예전 그대로");
    for (const [err, notice] of [["admin_household_many", MANY_NOTICE], ["admin_household_many_write", MANY_WRITE_NOTICE]]) {
      const page = await get(fx, `/admin/households?err=${err}`, A);
      ok(page.status === 200 && page.text.includes(notice), `R2 F1 목록 위 안내 ${err} = ‘${notice.slice(0, 26)}…’ (${page.status})`);
    }
  });

  await section("R2-9 관리 상세의 쓰기 폼(가계부 둘·주소와 폼이 다름)", async () => {
    const state = () => JSON.stringify([db.households, db.household_members, db.transactions, db.accountbook_settings]);
    const before = state();
    for (const [what, path, fields] of [
      ["이름 바꾸기", "/admin/households/rename", { name: "바뀐 이름" }],
      ["소유자 바꾸기", "/admin/households/owner", { user_id: "user-bin" }],
      ["구성원 역할", "/admin/households/member-role", { user_id: "user-bin", role: "admin" }],
      ["회원 번호로 넣기", "/admin/households/add-member", { member_code: "AB12-CD34", role: "member" }],
      ["내보내기", "/admin/households/remove-member", { user_id: "user-bin" }],
      ["영구 삭제", "/admin/households/delete", { confirm_name: "G 가계부 A" }],
      ["남은 줄 정리", "/admin/households/clear-logs", {}],
    ]) {
      for (const [label, url, household] of [["폼 [A, B]", path, [GA, GB]], ["폼 [B, A]", path, [GB, GA]], ["주소 B·폼 A", `${path}?household_id=${GB}`, GA], ["주소 [A, B]·폼 없음", `${path}?household_id=${GA}&household_id=${GB}`, undefined]]) {
        const reply = await counted(() => post(url, household === undefined ? fields : { household_id: household, ...fields }));
        ok(reply.status === 303 && reply.location === MANY_WRITE_REDIRECT && adminOnly(reply.paths) && writesOf(reply.paths).length === 0 && state() === before, `R2-9 ${what} ${label} = 목록 + ‘아무것도 바꾸지 않았습니다’, 대상 읽기·쓰기 0 (${reply.status} ${reply.location} · ${others(reply.paths)})`);
      }
    }
    // 가계부 하나(주소와 폼이 같은 값이어도)면 예전처럼 바꾼다.
    const renamed = await post(`/admin/households/rename?household_id=${GA}`, { household_id: GA, name: "G 가계부 A 새 이름" });
    ok(renamed.status === 303 && renamed.location.startsWith(`/admin/households/${GA}`) && db.households.find((row) => row.id === GA)?.name === "G 가계부 A 새 이름" && db.households.find((row) => row.id === GB)?.name === "G 가계부 B", `R2-9 주소·폼이 같은 가계부의 이름 바꾸기 = 그 가계부만 바꾼다 (${renamed.status} ${renamed.location})`);
    const role = await post("/admin/households/member-role", { household_id: GA, user_id: "user-bin", role: "admin" });
    ok(role.status === 303 && db.household_members.find((row) => row.household_id === GA && row.user_id === "user-bin")?.role === "admin" && db.household_members.find((row) => row.household_id === GB && row.user_id === "user-bin")?.role === "member", `R2-9 폼에 가계부 하나인 구성원 역할 = 그 가계부만 바꾼다 (${role.status} ${role.location})`);
  });

  await section("R2-7 카카오 저장 확인의 가계부 값 꼴", async () => {
    const events = globalThis.__AB_OPS_EVENTS || [];
    const failedEvents = () => events.filter((event) => event.kind === "kakao_recent_read_failed").length;
    for (const value of ["abc123", "G 가계부"]) {
      const restore = intercept(({ url }) => (url.pathname === "/rest/v1/households" && decodeURIComponent(url.search).includes(`id=eq.${value}`) ? new Response(JSON.stringify({ code: "22P02", details: null, hint: null, message: `invalid input syntax for type uuid: "${value}"` }), { status: 400, headers: { "content-type": "application/json" } }) : null));
      events.length = 0;
      let reply;
      try { reply = await counted(() => get(fx, `/kakao-recent?household_id=${encodeURIComponent(value)}`, A)); } finally { restore(); }
      ok(reply.status === 303 && reply.location === "/kakao-recent?err=admin_household_not_found" && transactionReads(reply.paths).length === 0 && failedEvents() === 0, `R2-7 uuid 꼴이 아닌 가계부 값(${value} — DB 형 변환 오류 22P02) = 고르기 + ‘찾지 못함’, 운영 경고 없음 (${reply.status} ${reply.location} · 경고 ${failedEvents()})`);
    }
    for (const [what, make] of [["저장소 503", () => new Response("upstream down", { status: 503 })], ["다른 400(42501)", () => new Response(JSON.stringify({ code: "42501", details: null, hint: null, message: "permission denied for table households" }), { status: 400, headers: { "content-type": "application/json" } })]]) {
      const restore = intercept(({ url }) => (url.pathname === "/rest/v1/households" ? make() : null));
      events.length = 0;
      let reply;
      try { reply = await get(fx, `/kakao-recent?household_id=${GA}`, A); } finally { restore(); }
      ok(reply.status === 503 && failedEvents() === 1, `R2-7 ${what} = 예전처럼 503·운영 경고 kakao_recent_read_failed 하나 (${reply.status} · 경고 ${failedEvents()})`);
    }
  });

  await section("R2-10 백업 복구 단계(가계부 둘)", async () => {
    const exported = await get(fx, `/admin/export/json?household_id=${GA}&month=2026-07`, A);
    let parsed = null;
    try { parsed = JSON.parse(exported.text); } catch (_) { parsed = null; }
    ok(exported.status === 200 && parsed?.scope?.household_id === GA && (parsed?.transactions || []).length === 2, `R2-10 (장면) A 의 백업 파일 (${exported.status} · ${(parsed?.transactions || []).length}건)`);
    const backup = exported.text;
    db.transactions.splice(0, db.transactions.length, ...db.transactions.filter((row) => row.household_id !== GA));
    const casesOf = (fileField, file, extra) => [
      ["폼 [A, B]", "", { [fileField]: { file }, household_id: [GA, GB], month: "2026-07", ...extra }],
      ["폼 [B, A]", "", { [fileField]: { file }, household_id: [GB, GA], month: "2026-07", ...extra }],
      ["주소 B·폼 A", `?household_id=${GB}`, { [fileField]: { file }, household_id: GA, month: "2026-07", ...extra }],
    ];
    const stage = async (what, path, cases) => {
      for (const [label, query, fields] of cases) {
        const reply = await counted(() => post(`${path}${query}`, fields, { multipart: true }));
        ok(reply.status === 400 && reply.text.includes(RESTORE_MANY) && adminOnly(reply.paths) && writesOf(reply.paths).length === 0 && !db.transactions.some((row) => row.household_id === GA), `R2-10 ${what} ${label} = 400·안내, 가계부 목록·기록 읽기 0·쓰기 0 (${reply.status} · ${others(reply.paths)})`);
      }
    };
    await stage("비교", "/backup/compare", casesOf("backup_file", backup, {}));
    await stage("후보 고르기", "/backup/select", casesOf("backup_file", backup, {}));
    // 가계부 하나면 예전처럼 비교·후보·최종 확인·적용.
    const compared = await post("/backup/compare", { backup_file: { file: backup }, household_id: GA, month: "2026-07" }, { multipart: true });
    ok(compared.status === 200 && !compared.text.includes(RESTORE_MANY), `R2-10 비교(가계부 하나)는 그대로 (${compared.status})`);
    const selectedPage = await post("/backup/select", { backup_file: { file: backup }, household_id: GA, month: "2026-07" }, { multipart: true });
    const unescape = (text) => String(text).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    let selected = [];
    try { selected = JSON.parse(unescape((selectedPage.text.match(/id="candidateJson" value="([^"]*)"/) || ["", "[]"])[1])); } catch (_) { selected = []; }
    ok(selectedPage.status === 200 && Array.isArray(selected) && selected.length === 2, `R2-10 후보 고르기(가계부 하나)는 그대로 — 후보 ${selected.length}건 (${selectedPage.status})`);
    const plan = JSON.stringify({ app: "kakao-accountbook", version: "V22.9.156", created_at: "2026-07-20T03:00:00.000Z", mode: "candidate_plan_only_no_db_write", household_id: GA, selected_count: selected.length, selected });
    const password = fx.env.ADMIN_PASSWORD;
    await stage("최종 확인", "/backup/final-check", casesOf("plan_file", plan, { admin_password: password }));
    await stage("적용", "/backup/apply", casesOf("plan_file", plan, { admin_password: password, confirm_text: "가져오기 적용" }));
    const checked = await post("/backup/final-check", { plan_file: { file: plan }, household_id: GA, month: "2026-07", admin_password: password }, { multipart: true });
    ok(checked.status === 200 && !checked.text.includes(RESTORE_MANY), `R2-10 최종 확인(가계부 하나)은 그대로 (${checked.status})`);
    const applied = await post("/backup/apply", { plan_file: { file: plan }, household_id: GA, month: "2026-07", admin_password: password, confirm_text: "가져오기 적용" }, { multipart: true });
    const restored = db.transactions.filter((row) => row.household_id === GA).length;
    ok(applied.status === 200 && restored === 2 && db.transactions.filter((row) => row.household_id === GB).length === 1, `R2-10 적용(가계부 하나)은 그대로 — A 의 기록 ${restored}건, B 그대로 (${applied.status})`);
  });
}));

// ── D 가계부 상세의 이어진 단톡방 — 따로 잡은 픽스처 ─────────────────────────────────────────
await withClock("2026-12-04", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "admin-scope-d-v229156";
  fx.env.ADMIN_SESSION_SECRET = "admin-scope-d-session-v229156";
  const db = fx.db;
  const ROOMHH = uuidOf("v156-room-hh", "room");
  db.households.push({ id: ROOMHH, name: "방 꼴 가계부", invite_code: "V156ROOM", created_at: "2026-11-01T00:00:00.000Z" });
  db.household_members.push({ household_id: ROOMHH, user_id: "user-bin", role: "owner", created_at: "2026-11-01T00:00:00.000Z" });
  resetIsolateState();
  const loginResponse = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((loginResponse.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  const LEGACY_KEY = kakaoGroupLinksSettingsKey();
  const legacyValue = (hid) => ({ household_id: hid, household_name: "옛 연결", invite_code: "", linked_by: "", linked_at: "2026-10-01T00:00:00.000Z" });
  const setLegacy = (entries) => {
    keepSettings(db, (row) => row.key !== LEGACY_KEY && !String(row.key).startsWith("kakao_group_link_v2254:"));
    if (entries.length) db.accountbook_settings.push({ key: LEGACY_KEY, value: JSON.stringify(Object.fromEntries(entries)) });
  };
  const rooms = (prefix, count, hid) => Array.from({ length: count }, (_, i) => [`${prefix}-${i}`, legacyValue(hid)]);
  const detail = (hid) => counted(() => get(fx, `/admin/households/${hid}`, A));
  const chunkReads = (paths) => paths.filter((line) => line.startsWith("GET accountbook_settings") && line.includes("key=in.(")).length;
  const kindOf = (html) => factOf(html, "종류");

  await section("D 적을 때는 정확한 수", async () => {
    setLegacy([]);
    const none = await detail(HH);
    ok(none.status === 200 && factOf(none.text, "이어진 단톡방") === "0곳" && kindOf(none.text).includes('class="adcBadge web">웹'), `D 옛 연결 없음 = ‘0곳’·웹 (${none.status} ${factOf(none.text, "이어진 단톡방")})`);
    setLegacy(rooms("v156-few", 3, HH));
    const few = await detail(HH);
    ok(few.status === 200 && factOf(few.text, "이어진 단톡방") === "3곳" && kindOf(few.text).includes('class="adcBadge room">단톡방'), `D 옛 연결 3곳 = ‘3곳’·단톡방 (${factOf(few.text, "이어진 단톡방")})`);
    setLegacy([...rooms("v156-mid", 150, HH), ...rooms("v156-other", 40, TRIP)]);
    const mid = await detail(HH);
    ok(mid.status === 200 && factOf(mid.text, "이어진 단톡방") === "150곳" && chunkReads(mid.paths) === 2, `D 옛 연결 150곳(다른 가계부 40곳 섞임) = 정확히 ‘150곳’, 대조 두 번 (${factOf(mid.text, "이어진 단톡방")} · 대조 ${chunkReads(mid.paths)})`);
  });

  await section("D 상한 경계", async () => {
    setLegacy(rooms("v156-edge", 1000, HH));
    const atCap = await detail(HH);
    ok(atCap.status === 200 && factOf(atCap.text, "이어진 단톡방") === "1000곳" && chunkReads(atCap.paths) === 10, `D 옛 연결 1,000곳 = 끝까지 센 정확한 수 (${factOf(atCap.text, "이어진 단톡방")} · 대조 ${chunkReads(atCap.paths)})`);
    setLegacy(rooms("v156-edge", 1001, HH));
    const over = await detail(HH);
    ok(over.status === 200 && factOf(over.text, "이어진 단톡방") === "1,000곳 이상(끝까지 세지 않았어요)" && chunkReads(over.paths) === 10 && kindOf(over.text).includes('class="adcBadge room">단톡방'), `D 옛 연결 1,001곳 = ‘1,000곳 이상(끝까지 세지 않았어요)’·단톡방, 대조 10번에서 멈춤 (${factOf(over.text, "이어진 단톡방")} · 대조 ${chunkReads(over.paths)})`);
  });

  await section("D 아주 많을 때", async () => {
    setLegacy([]);
    const plain = await detail(HH);
    setLegacy(rooms("v156-many", 5000, HH));
    const many = await detail(HH);
    ok(many.status === 200 && factOf(many.text, "이어진 단톡방") === "1,000곳 이상(끝까지 세지 않았어요)" && kindOf(many.text).includes('class="adcBadge room">단톡방'), `D 옛 연결 5,000곳 = 500 없이 ‘1,000곳 이상(끝까지 세지 않았어요)’·단톡방 (${many.status} ${factOf(many.text, "이어진 단톡방")})`);
    ok(chunkReads(many.paths) === 10 && many.calls === plain.calls + 10 && many.calls <= 40, `D 옛 연결 5,000곳: 대조 10번까지, 상세 한 번 DB ${many.calls}회(연결 없을 때 ${plain.calls}회 + 10 — 몫 50 보다 넉넉히 적다)`);
    ok(many.text.includes("<dt>기록</dt>") && many.text.includes("<dt>소유자</dt>") && many.text.includes('id="adcFullId"'), "D 상세의 나머지 칸은 그대로 그린다");
    // 같은 방들의 새 연결 줄이 모두 다른 가계부로 간다 — 1,000곳을 대조해도 이 가계부로 가는 방을 못 찾으면 수를 말하지 않고 종류도 정하지 않는다.
    const elsewhere = rooms("v156-many", 5000, HH).map(([groupKey]) => ({ key: kakaoGroupLinkItemSettingsKey(groupKey), value: JSON.stringify({ group_key: groupKey, household_id: TRIP, household_name: "제주", invite_code: "", linked_by: "", linked_at: "2026-11-01T00:00:00.000Z" }) }));
    for (const row of elsewhere) db.accountbook_settings.push(row);
    const undecided = await detail(HH);
    ok(undecided.status === 200 && factOf(undecided.text, "이어진 단톡방") === "확인 못 함(끝까지 세지 않았어요)" && kindOf(undecided.text) === CAPPED_UNKNOWN_BADGE && !/class="adcBadge (web|room|personal)">/.test(kindOf(undecided.text)), `D 새 줄이 모두 다른 가계부 = ‘확인 못 함(끝까지 세지 않았어요)’·‘종류 확인 못 함’(웹으로 보이지 않는다) (${factOf(undecided.text, "이어진 단톡방")} · ${kindOf(undecided.text).replace(/<[^>]+>/g, "")})`);
    ok(undecided.calls <= 40 && chunkReads(undecided.paths) === 10, `D 그때도 DB ${undecided.calls}회·대조 10번`);
    // 기록 관리 고정 머리(대조 두 번까지 — V22.9.155)는 그대로 ‘종류 확인 못 함’.
    const ledger = await get(fx, `/?legacy=1&tab=transactions&household_id=${HH}&month=2026-07`, A);
    ok(ledger.status === 200 && ledger.text.includes('<span class="adlBadge unknown"') && ledger.text.includes('class="ledgerTable"'), `D 기록 관리 고정 머리는 V22.9.155 그대로(‘종류 확인 못 함’·기록 표) (${ledger.status})`);
    // 단톡방 꼴 id 의 가계부는 대조를 못 끝내도 단톡방이다.
    const roomRows = rooms("v156-roomhh", 1500, ROOMHH);
    keepSettings(db, (row) => row.key !== LEGACY_KEY);
    db.accountbook_settings.push({ key: LEGACY_KEY, value: JSON.stringify(Object.fromEntries([...rooms("v156-many", 5000, HH), ...roomRows])) });
    for (const [groupKey] of roomRows) db.accountbook_settings.push({ key: kakaoGroupLinkItemSettingsKey(groupKey), value: JSON.stringify({ group_key: groupKey, household_id: TRIP, household_name: "제주", invite_code: "", linked_by: "", linked_at: "2026-11-01T00:00:00.000Z" }) });
    const roomUndecided = await detail(ROOMHH);
    ok(roomUndecided.status === 200 && factOf(roomUndecided.text, "이어진 단톡방") === "확인 못 함(끝까지 세지 않았어요)" && kindOf(roomUndecided.text).includes('class="adcBadge room">단톡방'), `D 단톡방 꼴 id 는 끝까지 세지 않아도 단톡방 (${kindOf(roomUndecided.text).replace(/<[^>]+>/g, "")})`);
    setLegacy([]);
  });

  // Codex 처음 검토(P1): 고른 가계부로 가는 새 연결 줄이 1,000줄을 넘어도 앞의 1,000줄로 센다(예전 = 읽기 예외 → ‘읽지 못함’·종류 ‘웹’).
  const newRow = (groupKey, hid) => ({ key: kakaoGroupLinkItemSettingsKey(groupKey), value: JSON.stringify({ group_key: groupKey, household_id: hid, household_name: "새 연결", invite_code: "", linked_by: "", linked_at: "2026-11-20T00:00:00.000Z" }) });
  const newLinkRead = ({ table, search }) => table === "accountbook_settings" && search.includes("key=like.kakao_group_link_v2254:");
  await section("D 새 연결 줄(고른 가계부)", async () => {
    for (const [count, shown] of [[1000, "1000곳"], [1001, "1,000곳 이상(끝까지 세지 않았어요)"]]) {
      setLegacy([]);
      for (let i = 0; i < count; i += 1) db.accountbook_settings.push(newRow(`v156-new-${i}`, HH));
      const reply = await detail(HH);
      ok(reply.status === 200 && factOf(reply.text, "이어진 단톡방") === shown && kindOf(reply.text).includes('class="adcBadge room">단톡방'), `D 고른 가계부로 가는 새 연결 ${count}줄 = ‘${shown}’·단톡방 (${reply.status} ${factOf(reply.text, "이어진 단톡방")} · ${kindOf(reply.text).replace(/<[^>]+>/g, "")})`);
      const newReads = reply.paths.filter((line) => line.includes("key=like.kakao_group_link_v2254:")).length;
      ok(reply.calls <= 40 && newReads <= 2, `D 새 연결 ${count}줄: 상세 DB ${reply.calls}회(새 연결 읽기 ${newReads}번)`);
      const ledger = await get(fx, `/?legacy=1&tab=transactions&household_id=${HH}&month=2026-07`, A);
      ok(ledger.status === 200 && ledger.text.includes('<span class="adlBadge room">단톡방</span>'), `D 새 연결 ${count}줄: 기록 관리 고정 머리도 단톡방 (${ledger.status})`);
    }
    // 옛 연결표와 겹친 방은 한 번, 옛 연결표에서는 이 가계부였지만 새 줄이 다른 가계부로 간 방은 빼고: 새 줄 600곳(그중 300곳은 옛 연결표에도 이 가계부)
    // + 옛 연결표에만 있는 200곳 = 800곳(옮긴 100곳 제외).
    setLegacy([...rooms("v156-ov-both", 300, HH), ...rooms("v156-ov-legacy", 200, HH), ...rooms("v156-ov-moved", 100, HH)]);
    for (let i = 0; i < 300; i += 1) db.accountbook_settings.push(newRow(`v156-ov-both-${i}`, HH), newRow(`v156-ov-new-${i}`, HH));
    for (let i = 0; i < 100; i += 1) db.accountbook_settings.push(newRow(`v156-ov-moved-${i}`, TRIP));
    const overlap = await detail(HH);
    ok(overlap.status === 200 && factOf(overlap.text, "이어진 단톡방") === "800곳" && chunkReads(overlap.paths) === 3, `D 새 연결·옛 연결표가 겹친 방은 한 번, 다른 가계부로 옮긴 방은 빼고 = 800곳 (${factOf(overlap.text, "이어진 단톡방")} · 대조 ${chunkReads(overlap.paths)})`);
    // 새 연결 줄을 못 읽으면 ‘읽지 못함’·‘종류 확인 못 함’(예전 = 웹), 단톡방 꼴 id 는 단톡방.
    setLegacy(rooms("v156-nf", 5, HH));
    const failWeb = await failing(newLinkRead, () => get(fx, `/admin/households/${HH}`, A));
    ok(failWeb.status === 200 && factOf(failWeb.text, "이어진 단톡방") === "읽지 못함" && kindOf(failWeb.text) === UNREAD_UNKNOWN_BADGE, `D 새 연결 줄을 못 읽으면 ‘읽지 못함’·‘종류 확인 못 함’ (${failWeb.status} ${factOf(failWeb.text, "이어진 단톡방")} · ${kindOf(failWeb.text)})`);
    const failRoom = await failing(newLinkRead, () => get(fx, `/admin/households/${ROOMHH}`, A));
    ok(failRoom.status === 200 && factOf(failRoom.text, "이어진 단톡방") === "읽지 못함" && kindOf(failRoom.text).includes('class="adcBadge room">단톡방'), `D 못 읽어도 단톡방 꼴 id 는 단톡방 (${failRoom.status})`);
    const failLedger = await failing(newLinkRead, () => get(fx, `/?legacy=1&tab=transactions&household_id=${HH}&month=2026-07`, A));
    ok(failLedger.status === 200 && failLedger.text.includes('<span class="adlBadge unknown"'), `D 기록 관리 고정 머리도 못 읽으면 ‘종류 확인 못 함’ (${failLedger.status})`);
    setLegacy([]);
  });

  // Codex 재검토(검사 V-4): 이 가계부 id 가 값에 든 새 연결 줄의 앞 1,000줄(키 순)이 모두 다른 가계부로 가고 1,001째 줄만 이 가계부로 가면, 앞 1,000줄
  // 안에서는 이 가계부로 가는 방을 못 찾았고 끝까지 세지 않았으니 수·종류 모두 ‘확인 못 함’ 이다(‘0곳’·웹이 아니다).
  await section("D 새 연결 줄 — 앞 1,000줄이 모두 다른 가계부", async () => {
    setLegacy([]);
    const lines = Array.from({ length: 1001 }, (_, i) => `v156-v4-${i}`).map((groupKey) => ({ groupKey, itemKey: kakaoGroupLinkItemSettingsKey(groupKey) })).sort((a, b) => (a.itemKey < b.itemKey ? -1 : 1));
    for (const [i, { groupKey, itemKey }] of lines.entries()) {
      const here = i === lines.length - 1;
      db.accountbook_settings.push({ key: itemKey, value: JSON.stringify({ group_key: groupKey, household_id: here ? HH : TRIP, household_name: here ? "새 연결" : `${HH} 에서 옮김`, invite_code: "", linked_by: "", linked_at: "2026-11-20T00:00:00.000Z" }) });
    }
    const reply = await detail(HH);
    ok(reply.status === 200 && factOf(reply.text, "이어진 단톡방") === "확인 못 함(끝까지 세지 않았어요)" && kindOf(reply.text) === CAPPED_UNKNOWN_BADGE, `D 앞 1,000줄이 모두 다른 가계부·1,001째만 이 가계부 = 수·종류 모두 ‘확인 못 함’(‘0곳’·웹 아님) (${factOf(reply.text, "이어진 단톡방")} · ${kindOf(reply.text).replace(/<[^>]+>/g, "")})`);
    const newReads = reply.paths.filter((line) => line.includes("key=like.kakao_group_link_v2254:"));
    ok(newReads.length === 2 && newReads.every((line) => line.includes("order=key.asc")) && newReads[0].includes("limit=1000&offset=0") && newReads[1].includes("limit=1&offset=1000"), `D 그때 새 연결 읽기 = 키 순 1,000줄 + 그다음 1줄(1,001줄째가 있는지) (${newReads.length}번 · ${newReads.map((line) => (line.match(/limit=[0-9]+&offset=[0-9]+/) || ["?"])[0]).join(" , ")})`);
    setLegacy([]);
  });

  await section("D 못 읽음", async () => {
    setLegacy(rooms("v156-fail", 20, HH));
    const fail = await failing(({ table, search }) => table === "accountbook_settings" && search.includes("kakao_group_links"), () => get(fx, `/admin/households/${HH}`, A));
    ok(fail.status === 200 && factOf(fail.text, "이어진 단톡방") === "읽지 못함" && kindOf(fail.text) === UNREAD_UNKNOWN_BADGE, `D 옛 연결표를 못 읽으면 ‘읽지 못함’·‘종류 확인 못 함’(Codex 처음 검토 — 예전 = 웹) (${fail.status} ${factOf(fail.text, "이어진 단톡방")} · ${kindOf(fail.text)})`);
    setLegacy([]);
  });
}));

// ── E 관제 2.0.1 ───────────────────────────────────────────────────────────────────
await section("E 관제 판·머리 링크", async () => {
  eq(MONITOR_VERSION, "2.0.1", "E 관제 판 이름은 2.0.1");
  const health = await (await monitor.fetch(new Request("https://monitor.example/health"), {}, {})).json();
  eq(health.version, "2.0.1", "E /health 가 2.0.1 을 알린다");
  // Codex 처음 검토(P2): ‘관리 홈’ 은 base 와 상관없이 늘 앱 정본 절대 주소다(관제 주소에서 직접 열어 base=/ops-monitor 를 붙여도 관제 호스트의
  // /?legacy=1 로 가지 않는다). 단추 줄의 맨 앞 링크다.
  const HOME = "https://malhaebook.com/?legacy=1";
  for (const [base, other] of [["/ops-monitor", '<a class="button" href="/ops-monitor/open">별도 관제 열기</a>'], ["", '<a class="button" href="https://malhaebook.com/ops-dashboard">기존 운영 화면</a>']]) {
    const html = dashboardHtml(base);
    const actions = (html.match(/<div class="actions">([\s\S]*?)<\/div><\/header>/) || ["", ""])[1];
    ok(actions.startsWith(`<a class="button" id="adminHome" href="${HOME}">관리 홈</a>`) && (html.match(/관리 홈/g) || []).length === 1, `E ${base || "관제 주소에서 직접"}: 머리 단추 줄의 첫 링크 = 관리 홈 하나(${HOME}) (${actions.slice(0, 90)})`);
    ok(actions.includes('<button class="primary" id="refresh">최신 기록 조회</button>') && actions.includes(other), `E ${base || "관제 주소에서 직접"}: 앞 판의 머리 단추·링크 그대로`);
  }
  // 관제 Worker 가 화면을 그리는 길 — 어느 base 로 불러도 같은 절대 주소.
  const env = { MONITOR_DB: {}, OPS_MONITOR_TOKEN: "v156-monitor-direct" };
  for (const [path, home] of [["/dashboard?base=/ops-monitor", HOME], ["/dashboard", HOME], ["/dashboard?base=/elsewhere", HOME], ["/?base=/ops-monitor", HOME]]) {
    const response = await monitor.fetch(new Request(`https://monitor.example${path}`, { headers: { authorization: `Bearer ${env.OPS_MONITOR_TOKEN}` } }), env, {});
    const html = await response.text();
    ok(response.status === 200 && html.includes(`id="adminHome" href="${home}"`), `E 관제 Worker ${path} 의 관리 홈 링크 = ${home} (${response.status})`);
  }
});

// ── F12 백업센터: 다른 해·가계부 40곳과 41곳(Codex 재검토 — 검사) ─────────────────────────────────────
await withClock("2028-03-15", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "admin-scope-f12-v229156";
  fx.env.ADMIN_SESSION_SECRET = "admin-scope-f12-session-v229156";
  const db = fx.db;
  resetIsolateState();
  const loginResponse = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  const A = ((loginResponse.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(A), "F12 관리자 로그인 쿠키");
  const center = () => get(fx, `/backup?household_id=${HH}&month=2028-03`, A);
  const householdButtons = (html) => {
    const block = (String(html).match(/<h3>가계부별 전체 기간 백업<\/h3><div class="actions">([\s\S]*?)<\/div>/) || ["", ""])[1];
    return [...block.matchAll(/<a class="btn light" href="\/admin\/export\/json\?/g)].length;
  };

  await section("F12 다른 해의 연도 단추·안내", async () => {
    const page = await center();
    const years = [...page.text.matchAll(/&amp;year=(\d{4})">\d{4}년만<\/a>/g)].map((m) => m[1]);
    eq(years.join(","), "2028,2027,2026,2025,2024", "F12 2028년의 연도 단추 = 2028년부터 다섯 해");
    ok(page.status === 200 && page.text.includes("아래 연도별 단추(2024~2028년)로 해마다 받고, 그보다 오래된 해는 위에서 달을 골라 ‘백업 기준 변경’ 뒤 그 달만 받으세요.") && !page.text.includes("(2022~2026년)"), `F12 2028년의 연도 안내 = 단추가 주는 해 (${page.status})`);
  });

  await section("F12 가계부 40곳·41곳", async () => {
    const first = db.households.length;
    for (let i = 0; db.households.length < 40; i += 1) db.households.push({ id: uuidOf(`v156-f12-hh-${i}`), name: `F12 가계부 ${i}`, invite_code: `V156F${String(i).padStart(3, "0")}`, created_at: `2028-01-${String(1 + (i % 28)).padStart(2, "0")}T00:00:00.000Z` });
    const forty = await center();
    ok(forty.status === 200 && householdButtons(forty.text) === 40 && !forty.text.includes("개만 보여 줍니다"), `F12 가계부 40곳 = 가계부별 단추 40개·‘처음 40개만’ 안내 없음 (단추 ${householdButtons(forty.text)}, 픽스처 처음 ${first}곳)`);
    db.households.push({ id: uuidOf("v156-f12-hh-41"), name: "F12 가계부 마흔하나", invite_code: "V156F041", created_at: "2028-02-01T00:00:00.000Z" });
    const fortyOne = await center();
    const notice = (fortyOne.text.match(/<p class="muted">(가계부가 [^<]*개만 보여 줍니다\.[^<]*<a href="[^"]*">가계부 고르기<\/a>[^<]*)<\/p>/) || ["", ""])[1];
    eq(notice, "가계부가 41개라 처음 40개만 보여 줍니다. 나머지 가계부는 <a href=\"/backup?month=2028-03\">가계부 고르기</a>에서 찾아 고른 뒤 받으세요.", "F12 가계부 41곳 = ‘나머지 가계부’ 안내(정확한 수)와 고르기 링크");
    eq(householdButtons(fortyOne.text), 40, "F12 가계부 41곳이어도 가계부별 단추는 40개");
    const chooser = await get(fx, "/backup?month=2028-03", A);
    ok(chooser.status === 200 && chooser.text.includes('action="/admin/find"') && chooser.text.includes('name="for" value="backup"'), `F12 그 링크 = 찾기가 되는 백업 가계부 고르기 (${chooser.status})`);
  });
}));

if (failures.length) {
  console.log(`FAIL: V22.9.156 관리 화면 남은 것 — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.156 관리 화면 남은 것 — 관리자 JSON API·백업의 가계부 범위·옛 관리 화면 머리·가계부 상세의 단톡방 세기 상한·관제 2.0.1 관리 홈 링크 (${checks} checks)`);
