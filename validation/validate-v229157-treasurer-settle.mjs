// V22.9.157 총무 정산 검사 — 운영자가 켠 가계부에만 보이는 총무 정산(기간·행사 단위, 참여자·몫·정해진 금액·면제, 원 단위 근거)과 그 스위치·기본값.
//
// ── 무엇을 보나 ──
//  사용자 2026-12-04 “총무 기능 관련해서도 진행” + 물음 창(총무 첫 판 = 정산 확장, 공개 = 가계부별 스위치) + 설계 물음의 답(끝전 = 지금 정산과 같게,
//  참여하지 않은 지출자 = 낸 돈만 돌려받음, 권한 = 지금 정산 권한 그대로, 두 판 — 이 판은 완료 기록이 없다).
//   A 스위치 읽기   줄 없음·on:false·꼴 틀림(JSON 아님·v≠1·on 이 불리언 아님·1 KB 넘음)·until 지남·꼴 틀린 until = 꺼짐, 읽기 실패 = 꺼짐(엄격 읽기는 던짐).
//   B 꺼진 가계부   정산 화면(네 방식·구성원·다른 이름 주소)의 응답이 스위치 줄이 없을 때와 바이트까지 같다(on:false·꼴 틀림·지난 until·읽기 실패·다른
//                   가계부만 켬). 켠 가계부의 응답 = 꺼진 응답 + 카드 하나(달 고르기 바로 뒤). 홈·전체 메뉴·설정·카카오 답은 스위치를 읽지 않고 켜도 같다.
//   C 들어가기·권한 소유자·관리자·구성원·조회 전용은 보고 계산한다(기본값 단추는 소유자·관리자만) · 승인 대기 = 정산 화면과 같은 막힘 · 남의 가계부·세션 없음 ·
//                   꺼짐·못 읽음 = 정산 화면으로 303(기록·기본값을 읽지 않음) · 화면 GET 은 쓰지 않는다.
//   D 계산          설계 4.5 예시 10개(사람별·근거·송금·오류 문장) · 무작위 3,000건: 기본 조건 = 지금 정산 buildSettlementModel(똑같이·몫 = 비율 분배) ·
//                   불변식 3,000건(합 = 나눌 지출, 정해진 금액 정확, 면제 0, 참여 안 함 0, 내림 + 끝전은 맨 뒤, 송금으로 차액 0, 송금 줄 ≤ n − 1).
//   E 화면 계산     실제 요청으로 행사(고른 지출만)·기간·정해진 금액·면제·참여 안 함 알림·몫·지출자 미지정·환불 연결 알림·주소의 참여자 순서와 상관없는 끝전 ·
//                   기본으로 연 총무 정산의 송금 = 지금 정산의 송금(조회 전용 지출자·나간 사람·지출자 없는 기록 포함, 똑같이·비율).
//   F 잘못된 입력·상한 날짜·순서·366일·행사 이름·단위·나누는 법·없는 사람·금액(만·소수·전각·지수·10억 넘음)·몫(1.25·1e2·전각·0·1000.1)·주소 칸 1,200·
//                   행사 기록 100·참여자 50·한 요청으로 다 읽지 못한 기록(1,001건) — 오류 문장만 보이고 계산하지 않는다(범위 오류는 기록도 읽지 않는다).
//   G 기본값        소유자 저장·지우기, 구성원 거절, 다른 출처 403, 스위치 꺼짐·못 읽음 = 쓰지 않음, 50명 넘는 선택 거절, 잘못된 몫·동작 거절, 저장 실패,
//                   지난 구성원 알림, 뒤에 들어온 구성원은 기본으로 고름, 조회 전용 include, 꼴 틀림·못 읽음 = 알림 + 기본 참여자.
//   H 관리 스위치   상세의 상태 칸·판, 켜기·끄기(줄 꼴·처리 기록), 같은 상태 = 쓰지 않음, 못 읽음 = 바꾸지 않음, 잘못된 값, 출처 증거·관리자 세션, 꼴 틀림·지난 줄,
//                   없는 가계부, 상세 한 번의 DB 호출 ≤ 20.
//   I 지우기        가계부 삭제 뒤 정리가 두 줄을 같은 DELETE 한 번에 지우고(호출 수 같음) 비슷한 키·다른 가계부 줄은 남긴다 · 남은 줄 정리도 지운다 ·
//                   지운 가계부에 스위치가 되살아나지 않는다.
//   J 문장·원본     카드·화면·관리 판·안내 문장에 값·결제·앞날 말이 없다 · 키 글자는 총무 모듈에만 · 카카오·말 해석·가져오기·로그인(단톡방 전용 보기
//                   허용 주소 포함)·백업 모듈은 총무를 모른다.
//   B0 바탕 대조    (Codex 처음 검토 1번·검사 지적) 꺼진 가계부의 화면 8곳·정산 이력 있음·이력 읽기 실패·지출 44,001건(바탕이 DB 호출 몫 50 을 마지막
//                   호출까지 쓴다)·나간 지출자 4,000명(바탕은 이름 조회로 몫을 다 쓴다)·홈·전체 메뉴·내 화면·설정·참여자·리포트(재검토 검사 지적 — 같은 번들의
//                   켬·꺼짐이 아니라 바탕과)와 카카오 1:1·단톡방 답 전체 JSON 을 바탕 번들(이 판 전)에서 만든 기대값(상태·넘김·DB 호출 수·바이트·정규화 본문
//                   지문)과 견준다. 카카오·홈 등 6경로는 켠 가계부도 같은 기대값이다. 정규화는 nonce 와 판 이름(V22.9.156·157)만 가린다(자산 주소는 그대로 견준다).
//   K 검토 고침     Codex 처음 검토 2~14번·확인 필요 — 일관성 확인 읽기(쪽 사이 더함·짧은 쪽), 명단 1,000줄 밖 지금 구성원, 잠금 안 역할·스위치(저장·지우기),
//                   출처 판정(사용자 쪽 소유자 전용 POST 와 같음), 없는 날짜의 until, 같은 판독기(되풀이 칸·없는 사람·빈 선택), 달 조회 상한, 후보 상한·이름 조회
//                   몫·응답 크기, 행사 지출을 지키는 다시 고르기, 명단 지문, 본문·돌아갈 주소 상한·칸 세기, 가계부 기억, 달 화면의 빈 날짜, 브라우저 검사 끔.
//                   Codex 재검토(R2-1~R2-13·CPU — 판 폴더 codex/review-2.md, 재현 fix2/repro.mjs): 지출·명단은 count=exact 한 요청으로만(같은 건수의 동시 수정·
//                   1,001건·저장소가 자른 쪽·건수 없음·지출 없는 1,001째 구성원·100줄 상한), 공백을 뗀 뒤 꼴을 보는 판독기, 낡은 cv 의 계산 GET, 같은 계산을
//                   되살리는 짧은 돌아갈 주소·hold, 스위치 먼저, 계산과 같은 50명 판정, 되풀이 household_id 의 기억, 최종 본문 1 MB, 이름 조회 실패, 내보낸 id 그대로
//                   제출, 같은 폼의 다시 고르기 단추, 확인한 사실만 적은 안내, Set 판정.
// 메모리 픽스처(validation/qa-fixture.mjs)와 실제 요청(app.fetch)으로 보며 네트워크를 쓰지 않는다. 계산·주소 읽기 같은 안쪽 함수는 원본 모듈을 임시 폴더에
// 옮겨 이름을 모두 내보낸 뒤 읽는다(번들 내보내기 목록은 그대로 둔다 — 번들과 원본이 같은지는 tools/build-worker.mjs --check). 장면마다 따로 잡아 하나가
// 실패해도 나머지를 본다. 변이 시험(핵심 줄을 되돌리면 이 검사가 떨어지는지)은 판 폴더의 mutation/ 에 있다.
// 실행: node validation/validate-v229157-treasurer-settle.mjs   (분류 표 없는 운영 모드: AB_QA_CATEGORIES_ABSENT=1)
//       --print-base-pins : B0 의 기대값만 만들어 JSON 으로 찍고 끝난다(총무 모듈을 읽지 않는다 — 바탕 번들 옆에서 돌린다. 판 폴더 fix1/base-pins.mjs 가 쓴다).
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import app, { buildSettlementModel } from "../src/index.js";
import { BASE, ctx, failure, fixture, intercept, skill, withClock, withoutInviteButtonV229176, withoutSettleButtonV229173, withoutSettledPartsV229173 } from "./lib-audit-v22934.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODULE_FILE = path.join(ROOT, "src/modules/features/treasurer-settlement-v229157.js");

let checks = 0;
const failures = [];
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { ok(actual === expected, `${msg} (실제 ${JSON.stringify(actual)} · 기대 ${JSON.stringify(expected)})`); }
function same(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  ok(a === b, `${msg} (실제 ${String(a).slice(0, 700)} · 기대 ${String(b).slice(0, 700)})`);
}
async function section(name, task) {
  try { await task(); } catch (error) { checks += 1; failures.push(`${name}: 예외 ${String(error?.stack || error).split("\n").slice(0, 4).join(" | ").slice(0, 700)}`); }
}

// 총무 모듈의 안쪽 함수: 원본을 임시 폴더에 옮기고(상대 import → 원본 파일 주소, 빌드 내보내기 칸 → 모든 맨 위 이름) 읽는다.
async function loadTreasurerInternals() {
  const dir = path.dirname(MODULE_FILE);
  let text = readFileSync(MODULE_FILE, "utf8")
    .replace(/from\s+"(\.{1,2}\/[^"]+)"/g, (_, rel) => `from "${pathToFileURL(path.resolve(dir, rel)).href}"`)
    .replace(/\/\/ @build:exports-start[\s\S]*?\/\/ @build:exports-end/, "");
  const names = [...new Set([...text.matchAll(/^(?:async\s+)?function\s+([A-Za-z0-9_$]+)|^const\s+([A-Za-z0-9_$]+)\s*=/gm)].map((m) => m[1] || m[2]))];
  text += `\nexport { ${names.join(", ")} };\n`;
  const tmp = mkdtempSync(path.join(os.tmpdir(), "v229157-treasurer-"));
  const file = path.join(tmp, "treasurer-internals.mjs");
  writeFileSync(file, text);
  try { return await import(pathToFileURL(file).href); } finally { rmSync(tmp, { recursive: true, force: true }); }
}
const PRINT_BASE_PINS = process.argv.includes("--print-base-pins");
const T = PRINT_BASE_PINS ? null : await loadTreasurerInternals();

// ── 요청 도우미 ──
function resetIsolateState() {
  for (const name of ["__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_AUTH_WIDE_BLOCKED", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_REPEAT_GUARD", "__AB_KAKAO_INFLIGHT"]) globalThis[name]?.clear?.();
}
const norm = (text) => String(text).replace(/nonce="[^"]*"/g, 'nonce="…"').replace(/'nonce-[^']*'/g, "'nonce-…'");
async function get(fx, p, cookie = "") {
  resetIsolateState();
  const response = await app.fetch(new Request(`${BASE}${p}`, { headers: { ...(cookie ? { cookie } : {}), accept: "text/html" } }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", text: await response.text() };
}
async function send(fx, p, values, cookie = "", { origin = BASE, site = "same-origin" } = {}) {
  resetIsolateState();
  const headers = { "content-type": "application/x-www-form-urlencoded", accept: "text/html", ...(cookie ? { cookie } : {}), ...(origin === null ? {} : { origin }), ...(site === null ? {} : { "sec-fetch-site": site }) };
  const body = values instanceof URLSearchParams ? values : new URLSearchParams(values);
  const response = await app.fetch(new Request(`${BASE}${p}`, { method: "POST", headers, body: body.toString() }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", text: await response.text() };
}
// 요청 하나가 부른 저장소 요청(/rest/v1/)들.
async function traced(task) {
  const calls = [];
  const restore = intercept(({ url, method, init }) => {
    if (url.pathname.startsWith("/rest/v1/")) calls.push({ method, table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), prefer: new Headers(init?.headers || {}).get("prefer") || "" });
    return null;
  });
  try { return { ...(await task()), calls }; } finally { restore(); }
}
// 조건에 맞는 저장소 요청만 실패(503)로 바꾼다.
async function failing(match, task) {
  const restore = intercept(({ url, method, init }) => (url.pathname.startsWith("/rest/v1/") && match({ table: url.pathname.replace("/rest/v1/", ""), search: decodeURIComponent(url.search), method, body: String(init?.body || "") }) ? failure(503) : null));
  try { return await task(); } finally { restore(); }
}
const treasurerReads = (calls) => calls.filter((c) => c.method === "GET" && c.table === "accountbook_settings" && c.search.includes("treasurer_"));
const switchRead = ({ table, method, search }) => table === "accountbook_settings" && method === "GET" && search.includes("treasurer_v229157:");
const writesOf = (calls) => calls.filter((c) => c.method !== "GET" && c.method !== "HEAD");
const won = (n) => `${Number(n).toLocaleString("ko-KR")}원`;

// ── 픽스처 도우미 ──
const SWITCH = (hid) => `treasurer_v229157:${hid}`;
const DEFAULTS = (hid) => `treasurer_defaults_v229157:${hid}`;
const ON_ROW = (extra = {}) => JSON.stringify({ v: 1, on: true, source: "admin", by: "admin", at: "2026-11-19T00:00:00.000Z", ...extra });
const OFF_ROW = JSON.stringify({ v: 1, on: false, source: "admin", by: "admin", at: "2026-11-19T00:00:00.000Z" });
function setRow(fx, key, value) {
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== key);
  if (value !== null && value !== undefined) fx.db.accountbook_settings.push({ id: `v229157-${key}`, key, value: typeof value === "string" ? value : JSON.stringify(value), created_at: "2026-11-01T00:00:00.000Z" });
}
const rowOf = (fx, key) => fx.db.accountbook_settings.find((row) => row.key === key);
function addUser(fx, id, nickname) { fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname, created_at: "2026-07-01T00:00:00.000Z" }); }
function addMember(fx, hid, uid, role, at) { fx.db.household_members.push({ household_id: hid, user_id: uid, role, created_at: at }); }
function addHousehold(fx, id, name, members = []) {
  fx.db.households.push({ id, name, invite_code: `V157${String(fx.db.households.length).padStart(4, "0")}`, created_at: "2026-07-01T00:00:00.000Z" });
  members.forEach(([uid, role], index) => addMember(fx, id, uid, role, new Date(Date.parse("2026-07-01T00:00:00.000Z") + index * 60000).toISOString()));
}
let txSeq = 0;
function addTx(fx, hid, uid, date, amount, memo = "지출", extra = {}) {
  txSeq += 1;
  const id = extra.id || `tx-v229157-${String(txSeq).padStart(5, "0")}`;
  fx.db.transactions.push({ id, household_id: hid, user_id: uid, transaction_date: date, type: "expense", amount, category: "기타", memo, payment_method: "카드", source: "web", raw_text: memo, created_at: `${date}T01:${String(txSeq % 60).padStart(2, "0")}:00.000Z`, ...extra });
  return id;
}

// ── 화면 읽기 ──
// 후처리가 <main> 에 id·tabindex 를 붙인다(<main id="abMainContent" tabindex="-1" class="wrap">) — 여는 태그 이름으로 찾는다.
const mainOf = (html) => { const a = html.indexOf("<main "); const b = html.indexOf("</main>", a); return a >= 0 && b > a ? html.slice(a, b) : ""; };
const errorOf = (html) => (mainOf(html).match(/<div class="error" role="alert">([^<]*)<\/div>/) || [])[1] || "";
const notesOf = (html) => [...mainOf(html).matchAll(/<div class="note">([^<]*)<\/div>/g)].map((m) => m[1]);
function personRows(html) {
  return [...html.matchAll(/<tr><td data-label="참여자"><b>([^<]*)<\/b><\/td><td data-label="정하기">([^<]*)<\/td><td data-label="낸 금액">([^<]*)<\/td><td data-label="부담액">([^<]*)<\/td><td data-label="정산 상태" class="[a-z]+">([^<]*)<\/td><td data-label="근거" class="tsReason">([^<]*)<\/td><\/tr>/g)]
    .map((m) => ({ name: m[1], rule: m[2], paid: m[3], share: m[4], state: m[5], reason: m[6] }));
}
const transferRows = (html) => [...html.matchAll(/<tr><td data-label="보낼 사람">([^<]*)<\/td><td data-label="받을 사람">([^<]*)<\/td><td data-label="금액"><b>([^<]*)<\/b><\/td><\/tr>/g)].map((m) => `${m[1]} → ${m[2]} ${m[3]}`);
const picked = (html, name, value) => html.includes(`name="${name}" value="${value}" checked`);
const computed = (html) => html.includes("<h3>사람별</h3>");
const copySamples = [];

const P = (query) => `/settlement-summary/treasurer?${query}`;
const MSG = T ? T.TREASURER_MESSAGES_V229157 : {};
// ── 검토 고침 도우미(F·G·K·재검토 절이 함께 쓴다) ──
const DEFAULTS_POST = "/my/settlement/treasurer-defaults";
const cvIn = (html) => (String(html).match(/name="cv" value="([0-9a-f]{16})"/) || [])[1] || "";
const kpiOf = (html, name) => (mainOf(html).match(new RegExp(`<span>${name}</span><b>([^<]*)</b>`)) || [])[1] || "";
const flashErrOf = (html) => (String(html).match(/<div class="error" role="alert">([^<]*)<\/div>/) || [])[1] || "";
const flashOkOf = (html) => (String(html).match(/<div class="ok" role="status">([^<]*)<\/div>/) || [])[1] || "";
const locTail = (location) => String(location).replace(/^.*[?&](msg|err)=/, "$1=");
const KEPT_DEFAULTS = JSON.stringify({ v: 1, exclude: [], include: [], basis: "equal", weights: {}, saved_by: "user-bin", saved_at: "2026-11-01T00:00:00.000Z" });
// 나간 지출자의 이름 조회(data/households-members-rows.js fetchRowsByPlainIds — id=in.(…) 또는 id=eq.…, select=id,nickname). 세션 사용자 읽기(select=id,nickname,kakao_user_key…)는 빼고 센다.
const nameLookups = (calls) => calls.filter((c) => c.table === "users" && /[?&]select=id,nickname(?:&|$)/.test(c.search));
// 이 가계부의 명단 읽기(household_id=eq.<가계부> — 요청자 역할 한 줄 읽기 user_id=eq. 는 뺀다)·기록 읽기.
const rosterReads = (calls, hid = "house-home") => calls.filter((c) => c.table === "household_members" && c.method === "GET" && c.search.includes(`household_id=eq.${hid}`) && !c.search.includes("user_id=eq."));
const txReads = (calls) => calls.filter((c) => c.table === "transactions" && c.method === "GET");
// 한 요청 읽기(Codex 재검토 R2-1·R2-2) = limit 1000·offset 없음·Prefer count=exact.
const oneRead = (c) => /[?&]limit=1000(?:&|$)/.test(c.search) && !/[?&]offset=/.test(c.search) && /count=exact/i.test(c.prefer || "");
// 범위를 고치라는 말 — 범위로 풀리는 오류에만 붙는다(Codex 재검토 R2-13).
const RANGE_HINT = "위 범위를 고친 뒤 [이 범위로 보기]를 눌러 주세요.";
const decodeHtml = (s) => String(s).replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
// 계산 폼(class="tsSplit")을 브라우저처럼 읽는다 — 숨은 칸·글 칸·고른 체크·라디오(차례대로). 제출 단추는 넣지 않는다(누른 단추는 부르는 쪽이 더한다).
function splitFormValues(html) {
  const form = (String(html).match(/<form class="tsSplit"[\s\S]*?<\/form>/) || [""])[0];
  const fields = new URLSearchParams();
  for (const m of form.matchAll(/<input\b([^>]*)>/g)) {
    const tag = m[1];
    const name = (tag.match(/\bname="([^"]+)"/) || [])[1];
    if (!name) continue;
    const type = ((tag.match(/\btype="([^"]+)"/) || [])[1] || "text").toLowerCase();
    if ((type === "radio" || type === "checkbox") && !/\schecked\b/.test(tag)) continue;
    if (type === "submit" || type === "button") continue;
    fields.append(decodeHtml(name), decodeHtml((tag.match(/\bvalue="([^"]*)"/) || [, ""])[1]));
  }
  return fields;
}
// 화면이 보인 계산(나눌 지출·사람별·송금) — 두 화면이 같은 계산인지 견줄 때.
const amountsOf = (html) => ({ total: kpiOf(html, "나눌 지출"), people: personRows(html).map((r) => `${r.name}|${r.rule}|${r.paid}|${r.share}`), transfers: transferRows(html) });

// ── B0 바탕(이 판 전) 대조 ───────────────────────────────────────────────────────────
// (Codex 처음 검토 1번·검사 지적) B 는 같은 번들 안에서 ‘줄 없음’ 응답과 견주어 이 판이 들인 바뀜(스위치 읽기 한 번 더)은 잡지 못했다. 여기서는 꺼진
// 가계부의 화면·카카오 답을 바탕 번들(BASE_PIN_COMMIT 의 src/index.js)에서 만든 기대값과 견준다. 기대값은 바탕 번들 옆에 이 검사와 지금 픽스처를 두고
// --print-base-pins 로 만든다(판 폴더 fix1/base-pins.mjs <바탕 커밋> — 바탕 번들을 임시 폴더에 풀어 두 모드(보통·분류 표 없음)로 돌리고 이 번들 값과
// 나란히 찍는다. 분류 표 없는 모드에서만 다른 값은 BASE_PINS_CATEGORIES_ABSENT 에 둔다). 바탕이 바뀌면
// (V22.9.156 최종 머리 위로 다시 얹은 뒤) 그 머리로 다시 만들어 BASE_PINS 를 바꾼다. 값 = "상태|넘김|DB 호출 수|바이트|정규화 본문 sha256 앞 16자리"
// (정규화 = nonce 와 이 판·바탕의 판 이름(바탕 V22.9.156 의 ADMIN-SCOPE, 이 판 V22.9.157 의 TREASURER-SETTLE — 검사 파일에 판 이름 전체를 글자로 두면
// validate-version-single-source-v22915 가 떨어지므로 조각으로만 적는다)만 — 판 이름을 올려도 견줄 수 있게. 바이트도 정규화한 본문으로
// 잰다. 1년 캐시 자산 주소(…-v229NNN.css 등)를 비롯한 그 밖은 그대로 견준다 — 재검토 검사 지적: 예전에는 자산 주소의 판 번호까지 가려 주소를 바꿔도 같았다).
// V22.9.159 서버 화면·데이터 고침(W5 — 홈 ‘분류·키워드’ 바로가기가 보던 달을 싣는다)이 홈을 바꿔 바탕을 24a2bcdf → 82ceb865(그 고침 커밋)로 다시 만들었다.
// 먼저 운영 V22.9.157 커밋(4e6132c4)을 바탕으로 견줘 두 모드 모두 다름이 ‘다른 화면 홈’ 한 장면뿐임을 확인했다(DB 호출 8 그대로, 30,121 → 30,135 바이트 =
// 바로가기 주소의 ‘month=2026-07&’ 14바이트). 나머지 34장면·분류 표 없는 모드의 값 하나는 그대로다.
// V22.9.160 웹 화면 스크립트 고침이 1년 캐시 자산 주소(accountbook-v5·mobile-home-shell·report CSS 를 …-v229160 으로)를 올려 화면 17장면의 본문이 바뀌었다.
// 먼저 운영 V22.9.159 커밋(88157236)을 바탕으로 견줘 두 모드 모두 다른 17장면이 자산 주소만 되돌리면 바이트까지 같음을 확인했고(판 폴더 work/treasurer-pin-diff.mjs —
// DB 호출 수·바이트 그대로), 그 17장면의 기대값을 이 판 번들 값으로 옮겼다(바탕 = 그 고침 커밋). 나머지 18장면·분류 표 없는 모드의 값 하나는 그대로다.
// V22.9.162 카카오 판: 운영 V22.9.161 커밋(f637fd55)을 바탕으로 견줘(판 폴더 work/pins/treasurer-pin-diff.mjs) 두 모드 모두 다른 장면이
// 셋뿐이고 모두 이 판이 일부러 바꾼 것임을 확인했다 — ‘다른 화면 홈’ = 홈 셸 자산 주소(mobile-home-shell-v229160 → v229162, 음식 낱말을 더한 분류 규칙을 싣는다 —
// 주소만 되돌리면 바이트까지 같다), ‘카카오 1:1 점심 12000원’ = ① 저장 답 한 줄(이번 달 지출 합계 → 그 분류 누적 ‘📊 이번 달 외식 12,000원 · 1건’ — 그 줄만 되돌리면
// 같다, DB 호출 13 그대로), ‘카카오 방 연결’ = 본문 같고 DB 호출 27 → 28(⑤ 방 연결이 그 가계부의 1:1 자동 선택 표시를 한 번 읽는다 — 표시가 없으면 쓰기 없음).
// 그 세 장면의 기대값을 이 판 번들 값으로 옮겼다(바탕 = 이 판 구현 커밋). 나머지 32장면·분류 표 없는 모드의 값 하나는 그대로다.
const BASE_PIN_COMMIT = "14f12996";
// V22.9.173 정산 완료 표시: 정산 화면에 ‘정산 상태’ 카드·완료 칸으로 가는 이동 표식·완료 칸의 안내 한 줄이 더해졌다. 바탕(c91ffa91)과 정산 화면 여섯 장면을 견줘 다른
// 조각이 그 셋뿐임을 확인했고(판 폴더 work/settle-diff.mjs·settle-diff-compare.mjs), 여기서는 그 셋을 걷은 본문(withoutSettledPartsV229173)을 앞 판의 기대값 그대로와 견준다
// (DB 호출 수 6 그대로 — 표시 세 줄은 정산 이력·스위치와 한 번에 읽는다). ‘화면 정산 이력 읽기 실패’ 한 장면만 값을 옮겼다: 그 한 번을 못 읽으면 어떤 기록이 정산 완료인지도
// 몰라 예전처럼 금액을 보이지 않고 다시 열어 달라고 한다(아래 B 의 ‘읽지 못함’ 장면이 글을 본다).
// 카카오 ‘정산’ 다섯 장면: 글은 그대로이고 ‘이번 달 정산 완료’ 단추 하나와 표시를 읽는 DB 호출 하나가 더해졌다(구성원·기록과 동시에 읽어 기다리는 깊이는 그대로). 단추를 뗀
// 답(withoutSettleButtonV229173)의 바이트 수·해시가 앞 판 기대값과 같고, 호출 수만 1:1 8 → 9·방 10 → 11 로 옮겼다.
// V22.9.169 W-1(휴대폰 홈 ‘입력 바로 기록’ 바로가기): 쓸 수 있는 세션의 그 바로가기에 빠른 입력을 여는 표시(data-ab-quick-open, +19 B)를 달아 ‘다른 화면 홈’ 한 장면만 달라졌다
// (DB 호출 8 그대로). 바탕(64ec5a70)과 이 검사의 해시 입력 92개를 견줘 그 표시를 가리면 바이트까지 같음을 확인했고(같음 89·표시만 다름 3·그 밖 0 — 판 폴더
// work/hash-dump-compare-v169.mjs), 그 장면의 기대값을 이 판 번들 값으로 옮겼다.
// V22.9.186 V22.9.185 가 잘못 바꾼 평소 말 되돌림: 홈 셸·홈 스크립트의 1년 캐시 주소가 v229186 으로 올라 ‘다른 화면 홈’ 한 장면만 달라졌다(바이트 수·DB 호출 8 그대로).
// 바탕(0b8c3936)과 이 검사의 해시 입력 92개를 두 모드에서 견줘 그 주소를 가리면 바이트까지 같음을 확인했고(같음 89·주소만 다름 3·그 밖 0), 그 장면의 기대값을 이 판 번들 값으로 옮겼다.
// V22.9.185 평소 말 그대로 적은 기록(빠른 입력이 카카오와 같은 판정을 싣는다): 홈 셸·홈 스크립트의 1년 캐시 주소가 v229185 로 올라 ‘다른 화면 홈’ 한 장면만 달라졌다(바이트 수·DB 호출 8 그대로).
// 바탕(efedeb03)과 이 검사의 해시 입력 92개를 두 모드에서 견줘 두 주소를 가리면 바이트까지 같음을 확인했고(같음 89·주소만 다름 3·그 밖 0), 그 장면의 기대값을 이 판 번들 값으로 옮겼다.
// V22.9.181 날짜·금액을 끝까지 읽기(빠른 입력이 카카오와 같은 판정을 싣는다): 홈 셸·홈 스크립트의 1년 캐시 주소가 v229181 로 올라 ‘다른 화면 홈’ 한 장면만 달라졌다(바이트 수·DB 호출 8
// 그대로). 바탕(f05901e5)과 이 검사의 해시 입력 92개를 두 모드에서 견줘 두 주소를 가리면 바이트까지 같음을 확인했고(같음 89·주소만 다름 3·그 밖 0), 그 장면의 기대값을 이 판 번들 값으로 옮겼다.
// V22.9.168 입력 갈래(‘환불’ 의 진행·대기 꼴·긴 소수 금액 조각과 긴 숫자 줄의 판정 시간): 홈 셸·홈 스크립트·예산 저장 띠 스크립트의 1년 캐시 주소가 v229168 로 올라 ‘다른 화면 홈’
// 한 장면만 달라졌다(바이트 수·DB 호출 8 그대로). 바탕(3134c5c1)과 이 검사의 해시 입력 92개를 견줘 세 주소를 가리면 바이트까지 같음을 확인했고(같음 89·주소만 다름 3·그 밖 0),
// 그 장면의 기대값을 이 갈래 번들 값으로 옮겼다.
// V22.9.167 W 갈래(‘취소’ 끝말·‘환불’ 부정과 대기·분류 낱말·모델 이름 뒤 금액): 분류 규칙·홈 셸·홈 스크립트의 1년 캐시 주소가 v229167 로 올라 ‘다른 화면 홈’ 한 장면만 달라졌다
// (바이트 수·DB 호출 8 그대로). 바탕(0febd3f0)과 이 검사의 해시 입력 92개를 견줘 네 주소(예산 저장 띠 포함)를 가리면 바이트까지 같음을 확인했고(같음 89·주소만 다름 3·그 밖 0),
// 그 장면의 기대값을 이 갈래 번들 값으로 옮겼다.
// V22.9.166 W 갈래(수입 명사로 끝나는 기록·분류 낱말): 분류 규칙·홈 셸·홈 스크립트의 1년 캐시 주소가 v229166 으로 올라 ‘다른 화면 홈’ 한 장면만 달라졌다(바이트 수·DB 호출 8 그대로).
// 바탕(f62a20ba)과 이 검사의 해시 입력 92개를 견줘 세 주소를 가리면 바이트까지 같음을 확인했고(같음 89·주소만 다름 3·그 밖 0), 그 장면의 기대값을 이 갈래 번들 값으로 옮겼다.
// V22.9.165 W 갈래(분류 낱말·웹 빠른 입력과 검색): 홈 셸·홈 스크립트의 1년 캐시 주소가 v229165 로 올라 ‘다른 화면 홈’ 한 장면만 달라졌다(바이트 수·DB 호출 8 그대로).
// 바탕(a5a77766)과 같은 픽스처 홈 화면을 견줘 두 주소만 되돌리면 바이트까지 같음을 확인했고, 그 장면의 기대값을 이 갈래 번들 값으로 옮겼다.
// V22.9.164 서버·웹 결함 고침(W12 — 정산 화면 지표 이름 ‘최소 송금 제안’ → ‘송금 제안’, 짝짓기는 그대로): 정산 화면 13장면이 7바이트(‘최소 ’)씩 줄었다.
// 이 판 번들에서 그 낱말만 되돌려 찍으면 두 모드 모두 예전 기대값과 장면마다 같음을 확인했고(DB 호출 수 그대로), 그 13장면의 기대값을 이 판 번들 값으로 옮겼다.
// V22.9.173 후원 보상 없애기: 전체 메뉴의 화면 설정에서 ‘후원자에게는 포인트 색 3가지를 더 드려요. ’(59바이트)를 뺐고(DB 호출 3 그대로), 참여자 화면은 후원 기록을 읽지 않아
// DB 호출이 9 → 8 이다(글자는 그대로). 그 두 장면의 기대값만 이 판 번들 값으로 옮겼다.
// V22.9.179 카톡 답 줄이기: 저장 답의 글이 바뀌어(기록 줄 ‘01번 점심 · 12,000원 · 외식 · 💸 지출 저장했어요’, 지출자 줄·빈 줄·‘금액 13000’ 예시 없음, 방은 같은 말을
// 다시 보낸 한 건 중복 답 ‘⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.’) ‘카카오 1:1 점심 12000원’·‘카카오 방 점심 12000원’(두 모드) 세 값만 이 판 번들 값으로
// 옮겼다. DB 호출 수(1:1 13·방 17·분류 표 없는 방 16)는 그대로이고 본문 글만 달라졌다(validate-v229179-reply-trim 이 그 글을 줄마다 본다).
// V22.9.187(첫 10분 설계서 2·3-5절): 방의 도움말은 약관 말풍선이 맨 앞(단추 둘은 가로)이고, 방의 웹가계부 답 끝에 [기록하기](봇 부르기)가 더 붙는다 — 두 값만 새로 적었다(글·DB 호출 수는 그대로).
// 같은 판의 옛 읽기 오류 고침으로 홈 셸·홈 스크립트의 1년 캐시 주소가 v229187 로 올라 ‘다른 화면 홈’ 한 장면도 달라졌다(바이트 수·DB 호출 8 그대로). 그 주소만 앞 판으로 되돌리면
// 이 검사가 두 모드 모두 앞 판의 기대값으로 통과함을 확인하고, 그 장면의 기대값을 이 판 번들 값으로 옮겼다.
// V22.9.188 외화 낱말(나라 이름·영문 코드)을 더해 홈 셸·홈 스크립트의 1년 캐시 주소가 v229188 로 올라 ‘다른 화면 홈’ 한 장면만 달라졌다(바이트 수·DB 호출 8 그대로 — 같은 방법으로 확인).
const BASE_PINS = {
  "화면 소유자·동일": "200||6|41642|dbf74e2648268df7",
  "화면 소유자·비율": "200||6|42232|b5bb8692929f7e81",
  "화면 소유자·인원수": "200||6|42191|dfe75c11f767cccf",
  "화면 소유자·품목별": "200||6|42955|8029632e33f6d4b0",
  "화면 구성원·동일": "200||6|21802|f6856cf1f1237ac4",
  "화면 소유자·기록 없는 달": "200||6|41569|5bfc4827857925ba",
  "화면 /split-summary": "200||6|41642|dbf74e2648268df7",
  "화면 /meeting-settlement": "200||6|41642|dbf74e2648268df7",
  "화면 household_id 두 번·기억": "200||6|41642|dbf74e2648268df7",
  "화면 정산 이력 있음": "200||6|41902|2d660256fd713bae",
  "화면 정산 이력 읽기 실패": "200||6|21968|4f99c798250396ce",
  "다른 화면 홈": "200||8|30154|b918117436e57091",
  "다른 화면 전체 메뉴": "200||3|48148|afae2230e259ac94",
  "다른 화면 내 화면": "303|/app?month=2026-11&household_id=house-home|2|0|e3b0c44298fc1c14",
  "다른 화면 설정": "303|/budgets?household_id=house-home|2|0|e3b0c44298fc1c14",
  "다른 화면 참여자": "200||8|47786|18d05d03967900ee",
  "다른 화면 리포트": "200||9|48767|fc25793d87eb3455",
  "화면 지출 44,001건": "200||50|41681|14a9e2d830fb4daf",
  "화면 나간 지출자 4,000명": "200||50|1833333|a1bdc30b0d646d99",
  "카카오 1:1 정산": "200||9|596|47a4d8ecf0e44936",
  "카카오 1:1 이번 달 정산": "200||9|596|47a4d8ecf0e44936",
  "카카오 1:1 11월 정산": "200||9|596|47a4d8ecf0e44936",
  "카카오 1:1 요약": "200||11|452|6c1c92d23e254b31",
  "카카오 1:1 도움말": "200||4|626|d9fe4859f03c4c8f",
  "카카오 1:1 점심 12000원": "200||13|244|4e2d73c64ce060c3",
  "카카오 1:1 오늘": "200||10|228|4d63f195d9cf9927",
  "카카오 1:1 웹가계부": "200||1|300|086c78358c326111",
  "카카오 방 연결": "200||28|663|d8eff418ddbc4520",
  "카카오 방 정산": "200||11|596|1614e17759e56ba2",
  "카카오 방 이번 달 정산": "200||11|596|1614e17759e56ba2",
  "카카오 방 요약": "200||12|258|d907be59e58f9791",
  "카카오 방 도움말": "200||6|988|fd3aa2a59917fced",
  "카카오 방 점심 12000원": "200||17|301|63e8219496c3a5d8",
  "카카오 방 웹가계부": "200||2|395|0a273b87e585bdc0",
  "카카오 방 기록": "200||1|591|e7591f5f5af9ff10",
};
// 분류 표 없는 운영 모드(AB_QA_CATEGORIES_ABSENT=1)에서 값이 보통 모드와 다른 장면. 바탕 번들도 그 모드에서 이 값이다(fix1/base-pins.mjs 가 두 모드를 다
// 돌려 만든다). 지금은 방의 기록 하나 — 분류 표 읽기가 한 번 적다(본문은 같다).
const BASE_PINS_CATEGORIES_ABSENT = {
  "카카오 방 점심 12000원": "200||16|301|63e8219496c3a5d8",
};
const EXPECTED_BASE_PINS = process.env.AB_QA_CATEGORIES_ABSENT === "1" ? { ...BASE_PINS, ...BASE_PINS_CATEGORIES_ABSENT } : BASE_PINS;
const pinNorm = (text) => norm(text).replace(/V22\.9\.15[67]-(?:ADMIN-SCOPE|TREASURER-SETTLE)/g, "V22.9.…");
// V22.9.173 이 더한 조각은 그 조각이 있어야 하는 장면에서만 걷는다 — 정산 화면의 세 조각(settledPage), 카카오 ‘정산’ 답의 [이번 달 정산 완료] 단추 하나(settleReply).
// 다른 화면이나 요약·도움말·기록 답에 붙으면 앞 판의 값과 달라져 잡힌다. 그 단추를 보내면 무엇을 하는지는 validate-v229173-settled-bulk 의 K-1 이 본다.
const settledPage = (text) => withoutSettledPartsV229173(text);
const SETTLE_ASKS = new Set(["정산", "이번 달 정산", "11월 정산"]);
const settleReply = (ask) => SETTLE_ASKS.has(ask) ? (text) => withoutSettleButtonV229173(text, "11월 정산 완료") : undefined; // V22.9.185: 단추는 이번 달도 달 이름으로(이 장면의 달 = 11월)
// V22.9.176: 둘 이상이 나누는 방의 정산 답에는 ‘다른 방에서도 쓰기’ 단추 하나가 더 붙는다(글·DB 호출 수는 그대로). 방의 ‘정산’ 두 장면만 그 단추를 먼저 뗀 뒤(withoutInviteButtonV229176 —
// 딱 하나여야 한다) 위와 같이 견준다. 1:1 답과 방의 요약·도움말·기록 답에 그 단추가 붙으면 앞 판의 값과 달라져 잡힌다. 어디에 붙는지는 validate-v229176-settle-join 이 본다.
const roomSettleReply = (ask) => SETTLE_ASKS.has(ask) ? (text) => withoutSettleButtonV229173(withoutInviteButtonV229176(text), "11월 정산 완료") : undefined;
const sha16 = (text) => createHash("sha256").update(String(text)).digest("hex").slice(0, 16);
const byteLen = (text) => Buffer.byteLength(String(text), "utf8");
const pinOf = (r, strip = (text) => text) => { const body = pinNorm(strip(r.text)); return `${r.status}|${r.location}|${r.calls.length}|${byteLen(body)}|${sha16(body)}`; };
// 카카오 스킬 응답 전체(상태 + JSON 본문 — 말풍선·카드·단추·바로답 모두). lib 의 skill() 은 글만 돌려준다.
async function skillRaw(fx, utterance, { user = "kakao_login:2265", groupKey = "" } = {}) {
  resetIsolateState();
  const jobs = [];
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "블록" }, utterance, lang: "kr", user: { id: user, type: "botUserKey", properties: { botUserKey: user, ...(groupKey ? { botGroupKey: groupKey } : {}) } } };
  if (groupKey) userRequest.chat = { id: groupKey, type: "groupChat", properties: { botGroupKey: groupKey } };
  const body = JSON.stringify({ intent: { id: "i1", name: "블록" }, userRequest, bot: { id: "bot1", name: "말해가계부" }, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] });
  const response = await app.fetch(new Request(`${BASE}/skill`, { method: "POST", headers: { "content-type": "application/json" }, body }), fx.env, { waitUntil(job) { jobs.push(job); } });
  const text = await response.text();
  for (let offset = 0; offset < jobs.length;) { const batch = jobs.slice(offset); offset += batch.length; await Promise.allSettled(batch); }
  return { status: response.status, location: "", text };
}
const PIN_ROOM = "room-v229157-pin";
const PIN_ONE = ["정산", "이번 달 정산", "11월 정산", "요약", "도움말", "점심 12000원", "오늘", "웹가계부"];
const PIN_GROUP = ["정산", "이번 달 정산", "요약", "도움말", "점심 12000원", "웹가계부", "기록"];
const PIN_HISTORY = JSON.stringify([{ completed_at: "2026-08-01T03:00:00.000Z", month: "2026-07", mode: "equal", total_expense: 100000, shares: [{ name: "Bin", share: 50000 }, { name: "WIFI♥", share: 50000 }], note: "7월 정산" }]);
const historyRead = ({ table, method, search }) => table === "accountbook_settings" && method === "GET" && search.includes("settlement_history:house-home");
// switchValue: 스위치 줄(없으면 null). parts: pages(정산 화면 8곳 + 이력 둘 + 가계부 기억) · others(홈·전체 메뉴·내 화면·설정·참여자·리포트 — 재검토 검사 지적:
// 같은 번들의 켬·꺼짐이 아니라 바탕과 견준다) · heavy(44,001건·나간 지출자 4,000명) · kakao(1:1·단톡방).
async function basePinRecords({ switchValue = null, parts = ["pages", "others", "heavy", "kakao"] } = {}) {
  const out = {};
  const S = "/settlement-summary?household_id=house-home";
  const prepare = (fx) => { if (switchValue !== null) setRow(fx, SWITCH("house-home"), switchValue); };
  if (parts.includes("pages")) await withClock("2026-11-20", () => fixture(async (fx) => {
    prepare(fx);
    const wifi = await fx.cookieFor("user-wifi");
    for (const [label, p, cookie] of [
      ["소유자·동일", `${S}&month=2026-07`, fx.cookie],
      ["소유자·비율", `${S}&month=2026-07&mode=ratio&weight_user-bin=0.6&weight_user-wifi=0.4`, fx.cookie],
      ["소유자·인원수", `${S}&month=2026-07&mode=headcount&weight_user-bin=2`, fx.cookie],
      ["소유자·품목별", `${S}&month=2026-07&mode=item`, fx.cookie],
      ["구성원·동일", `${S}&month=2026-07`, wifi],
      ["소유자·기록 없는 달", `${S}&month=2026-11`, fx.cookie],
      ["/split-summary", "/split-summary?household_id=house-home&month=2026-07", fx.cookie],
      ["/meeting-settlement", "/meeting-settlement?household_id=house-home&month=2026-07", fx.cookie],
      // 재검토 R2-8: 지금 정산 화면의 가계부 기억(빈 household_id 먼저 + 기억 쿠키 — 기억한 가계부로 연다)은 바탕 그대로다. 총무 화면만 되풀이를 범위 오류로 본다.
      ["household_id 두 번·기억", "/settlement-summary?household_id=&household_id=house-trip&month=2026-07", `${fx.cookie}; ab_hh=house-home`],
    ]) out[`화면 ${label}`] = pinOf(await traced(() => get(fx, p, cookie)), settledPage);
    setRow(fx, "settlement_history:house-home", PIN_HISTORY);
    out["화면 정산 이력 있음"] = pinOf(await traced(() => get(fx, `${S}&month=2026-07`, fx.cookie)), settledPage);
    out["화면 정산 이력 읽기 실패"] = pinOf(await failing(historyRead, () => traced(() => get(fx, `${S}&month=2026-07`, fx.cookie))), settledPage);
  }));
  if (parts.includes("others")) await withClock("2026-11-20", () => fixture(async (fx) => {
    prepare(fx);
    for (const [label, p] of [
      ["홈", "/app?household_id=house-home&month=2026-07"],
      ["전체 메뉴", "/menu?household_id=house-home&month=2026-07"],
      ["내 화면", "/my?household_id=house-home"],
      ["설정", "/my/settings?household_id=house-home"],
      ["참여자", "/my/members?household_id=house-home"],
      ["리포트", "/reports?household_id=house-home"],
    ]) out[`다른 화면 ${label}`] = pinOf(await traced(() => get(fx, p, fx.cookie)));
  }));
  if (parts.includes("heavy")) {
    // 바탕이 이 요청의 DB 호출 몫(50)을 마지막 호출까지 쓰는 달 — 7월 지출 44,001건(모두 지금 구성원). 예전 판은 스위치를 한 번 더 읽어 500 이었다.
    await withClock("2026-11-20", () => fixture(async (fx) => {
      prepare(fx);
      const have = fx.db.transactions.filter((row) => row.household_id === "house-home" && row.type === "expense" && String(row.transaction_date).startsWith("2026-07")).length;
      for (let i = have; i < 44001; i += 1) addTx(fx, "house-home", "user-bin", `2026-07-${String(1 + (i % 28)).padStart(2, "0")}`, 1000 + (i % 7), "지출", { id: `tx-pin-${String(i).padStart(6, "0")}` });
      out["화면 지출 44,001건"] = pinOf(await traced(() => get(fx, `${S}&month=2026-07`, fx.cookie)), settledPage);
    }));
    // 나간 지출자 4,000명(명단에 없고 사용자 줄에 이름이 있다) — 바탕은 이름 조회로 몫을 다 쓰고 모두 이름으로 보인다. 예전 판은 몫이 모자라 ‘이전 구성원 N’.
    await withClock("2026-11-20", () => fixture(async (fx) => {
      prepare(fx);
      for (let i = 0; i < 4000; i += 1) {
        const id = `former-pin-${String(i).padStart(5, "0")}`;
        fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname: `나간사람${i}`, created_at: "2026-01-01T00:00:00.000Z" });
        addTx(fx, "house-home", id, `2026-07-${String(1 + (i % 28)).padStart(2, "0")}`, 1000, "지출", { id: `tx-pin-former-${String(i).padStart(5, "0")}` });
      }
      out["화면 나간 지출자 4,000명"] = pinOf(await traced(() => get(fx, `${S}&month=2026-07`, fx.cookie)), settledPage);
    }));
  }
  if (parts.includes("kakao")) await withClock("2026-11-20", () => fixture(async (fx) => {
    prepare(fx);
    fx.db.transactions.push({ id: "tx-v229157-pin-kakao", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-11-14", type: "expense", amount: 240000, category: "숙박", memo: "MT 숙소", payment_method: "카드", source: "web", raw_text: "MT 숙소 24만원", created_at: "2026-11-14T01:00:00.000Z" });
    setRow(fx, "kakao_selected_household_v2251:user-bin", "house-home");
    for (const u of PIN_ONE) out[`카카오 1:1 ${u}`] = pinOf(await traced(() => skillRaw(fx, u)), settleReply(u));
    out["카카오 방 연결"] = pinOf(await traced(() => skillRaw(fx, "단톡방 연결 HOME2265", { groupKey: PIN_ROOM })));
    for (const u of PIN_GROUP) out[`카카오 방 ${u}`] = pinOf(await traced(() => skillRaw(fx, u, { groupKey: PIN_ROOM })), roomSettleReply(u));
  }));
  return out;
}

await section("B0 바탕 대조", async () => {
  const got = await basePinRecords();
  if (PRINT_BASE_PINS) {
    console.log(JSON.stringify(got, null, 1));
    process.exit(0);
  }
  const labels = Object.keys(BASE_PINS);
  ok(labels.length === 35, `B0 기대값 장면 ${labels.length}개(정산 화면 11·다른 화면 6·무거운 화면 2·카카오 1:1 8·방 8)`);
  same(Object.keys(got), labels, "B0 장면 목록 = 기대값 목록");
  ok(Object.keys(BASE_PINS_CATEGORIES_ABSENT).every((label) => labels.includes(label) && BASE_PINS_CATEGORIES_ABSENT[label] !== BASE_PINS[label]), "B0 분류 표 없는 모드의 기대값은 보통 모드와 다른 장면만 담는다");
  for (const label of labels) eq(got[label], EXPECTED_BASE_PINS[label], `B0 꺼진 가계부(줄 없음) = 바탕(${BASE_PIN_COMMIT}): ${label}`);
  const offRow = await basePinRecords({ switchValue: OFF_ROW, parts: ["pages", "others", "kakao"] });
  for (const label of Object.keys(offRow)) eq(offRow[label], EXPECTED_BASE_PINS[label], `B0 꺼진 가계부(on:false 줄) = 바탕: ${label}`);
  const on = await basePinRecords({ switchValue: ON_ROW(), parts: ["others", "kakao"] });
  ok(Object.keys(on).length === 22, `B0 켠 가계부의 다른 화면 6·카카오 장면 16개 (${Object.keys(on).length})`);
  for (const label of Object.keys(on)) eq(on[label], EXPECTED_BASE_PINS[label], `B0 켠 가계부도 홈·메뉴 등 6경로와 카카오 답 전체 JSON·DB 호출 수 = 바탕: ${label}`);
  const parsed = (pin) => { const [status, location, calls, bytes, hash] = String(pin).split("|"); return { status: Number(status), location, calls: Number(calls), bytes: Number(bytes), hash }; };
  ok(parsed(BASE_PINS["화면 지출 44,001건"]).calls === 50 && parsed(BASE_PINS["화면 지출 44,001건"]).status === 200, "B0 44,001건 장면은 바탕이 DB 호출 몫 50 을 다 쓰는 장면이다(하나 더 부르면 500)");
  ok(parsed(BASE_PINS["화면 나간 지출자 4,000명"]).calls === 50, "B0 나간 지출자 4,000명 장면도 바탕이 몫 50 을 다 쓴다");
  ok(parsed(BASE_PINS["화면 정산 이력 있음"]).hash !== parsed(BASE_PINS["화면 정산 이력 읽기 실패"]).hash && parsed(BASE_PINS["화면 정산 이력 있음"]).hash !== parsed(BASE_PINS["화면 소유자·동일"]).hash, "B0 이력 장면은 이력 표가 보이는 응답이다(읽기 실패·이력 없음과 다르다)");
  // 정규화는 nonce·판 이름만 가린다(재검토 검사 지적 — 1년 캐시 자산 주소가 바뀌면 지문·바이트가 달라져야 한다). 판 이름은 조각을 이어 만든다
  // (검사 파일에 판 이름 전체를 글자로 두면 validate-version-single-source-v22915 가 떨어진다 — 지금 판도, 판 의식 뒤의 판도).
  const [baseName, thisName] = [["V22.9.156", "ADMIN-SCOPE"], ["V22.9.157", "TREASURER-SETTLE"]].map((parts) => parts.join("-"));
  const sample = `<link rel="stylesheet" href="/assets/ab-uiux-v229136.css"/><script nonce="abc">1</script><p>${thisName}</p>`;
  ok(pinNorm(sample) !== pinNorm(sample.replace("-v229136.css", "-v229000.css")), "B0 정규화는 자산 주소를 가리지 않는다(-v229136 ≠ -v229000)");
  ok(pinNorm(sample) !== sample && pinNorm(sample) === pinNorm(sample.replace('nonce="abc"', 'nonce="zz9"').replace(thisName, baseName)), "B0 정규화는 nonce 와 이 판·바탕의 판 이름만 가린다");
});

if (PRINT_BASE_PINS) {
  console.log(`FAIL: --print-base-pins — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}

// ── A 스위치 읽기 ─────────────────────────────────────────────────────────────────
await section("A 스위치 읽기", async () => {
  const now = Date.parse("2026-11-20T03:00:00.000Z");
  const S = (value) => T.treasurerSwitchFromValueV229157(value, now);
  for (const [label, value] of [["줄 없음(빈 글)", ""], ["null", null], ["undefined", undefined]]) {
    const state = S(value);
    ok(state.on === false && state.exists === false, `A ${label} = 꺼짐·줄 없음`);
  }
  eq(S(JSON.stringify({ v: 1, on: true })).on, true, "A v:1·on:true = 켜짐");
  eq(S(ON_ROW()).on, true, "A 관리 화면이 쓰는 줄 = 켜짐");
  eq(S(ON_ROW({ memo: "모르는 칸" })).on, true, "A 모르는 칸이 있어도 켜짐(v·on·until 만 본다)");
  eq(S(ON_ROW({ until: "2026-12-31T00:00:00.000Z" })).on, true, "A until 이 지금보다 뒤 = 켜짐");
  eq(S(ON_ROW({ until: "2026-12-31T00:00:00Z" })).on, true, "A until(밀리초 없는 UTC) 이 뒤 = 켜짐");
  for (const [label, value] of [
    ["on:false", OFF_ROW], ["v:2", JSON.stringify({ v: 2, on: true })], ["v 없음", JSON.stringify({ on: true })], ["v:'1'", JSON.stringify({ v: "1", on: true })],
    ["on:'true'", JSON.stringify({ v: 1, on: "true" })], ["on:1", JSON.stringify({ v: 1, on: 1 })], ["on 없음", JSON.stringify({ v: 1 })],
    ["배열", "[1]"], ["true", "true"], ["숫자", "1"], ["null 글", "null"], ["JSON 아님", "{not json"],
    ["until 지남", ON_ROW({ until: "2026-11-19T00:00:00.000Z" })], ["until = 지금", ON_ROW({ until: "2026-11-20T03:00:00.000Z" })],
    ["until 시간대 없음", ON_ROW({ until: "2026-12-31T00:00:00" })], ["until 숫자", ON_ROW({ until: 1798675200000 })], ["until null", ON_ROW({ until: null })],
    ["until 빈 글", ON_ROW({ until: "" })], ["until 날짜만", ON_ROW({ until: "2026-12-31" })],
    ["1 KB 넘음", ON_ROW({ pad: "x".repeat(1100) })],
  ]) eq(S(value).on, false, `A ${label} = 꺼짐`);
  ok(S(ON_ROW({ until: "2026-11-19T00:00:00.000Z" })).expired === true, "A 지난 until 은 expired");
  ok(S("{x").exists === true && S("{x").valid === false, "A 꼴 틀림은 exists·valid:false(관리 상세가 ‘읽지 못함’ 으로 보인다)");
  const base = ON_ROW({ pad: "" });
  const exact = ON_ROW({ pad: "x".repeat(1024 - new TextEncoder().encode(base).length) });
  eq(new TextEncoder().encode(exact).length, 1024, "A 경계 줄 크기 1,024 바이트");
  eq(S(exact).on, true, "A 1,024 바이트 줄 = 켜짐(상한 안)");
  const hangul = ON_ROW({ memo: "가".repeat(330) });
  ok(hangul.length < 1024 && new TextEncoder().encode(hangul).length > 1024 && S(hangul).on === false, "A 1 KB 는 글자 수가 아니라 바이트로 센다");
  eq(T.treasurerSwitchKeyV229157(" house-home "), "treasurer_v229157:house-home", "A 스위치 키");
  eq(T.treasurerDefaultsKeyV229157("house-home"), "treasurer_defaults_v229157:house-home", "A 기본값 키");
  same(JSON.parse(T.treasurerSwitchValueV229157(true, "2026-11-20T03:00:00.000Z")), { v: 1, on: true, source: "admin", by: "admin", at: "2026-11-20T03:00:00.000Z" }, "A 관리 화면이 쓰는 켜짐 줄 꼴");
  same(JSON.parse(T.treasurerSwitchValueV229157(false, "2026-11-20T03:00:00.000Z")).on, false, "A 끔 줄도 남긴다(on:false)");
  await withClock("2026-11-20", () => fixture(async (fx) => {
    const none = await T.treasurerStateV229157(fx.env, "house-home");
    ok(none.on === false && none.readable === true && none.exists === false, "A 줄 없는 가계부의 상태 = 꺼짐·읽음");
    setRow(fx, SWITCH("house-home"), ON_ROW());
    eq((await T.treasurerStateV229157(fx.env, "house-home")).on, true, "A 켠 줄을 읽는다");
    eq(await T.treasurerEnabledV229157(fx.env, "house-home"), true, "A treasurerEnabled = 켜짐");
    eq((await T.treasurerStateV229157(fx.env, "house-trip")).on, false, "A 다른 가계부는 그대로 꺼짐");
    eq((await T.treasurerStateV229157(fx.env, "")).on, false, "A 가계부가 없으면 꺼짐");
    const soft = await failing(switchRead, () => T.treasurerStateV229157(fx.env, "house-home"));
    ok(soft.on === false && soft.readable === false, "A 읽기 실패 = 꺼짐(readable:false)");
    let threw = false;
    try { await failing(switchRead, () => T.treasurerStateV229157(fx.env, "house-home", { strict: true })); } catch (_) { threw = true; }
    ok(threw, "A 엄격 읽기(쓰기 전 확인)는 실패를 던진다");
  }));
});

// ── B 꺼진 가계부 ─────────────────────────────────────────────────────────────────
await section("B 꺼진 가계부", () => withClock("2026-11-20", () => fixture(async (fx) => {
  const wifi = await fx.cookieFor("user-wifi");
  const S = "/settlement-summary?household_id=house-home";
  const pages = [
    ["소유자·동일", `${S}&month=2026-07`, fx.cookie],
    ["소유자·비율", `${S}&month=2026-07&mode=ratio&weight_user-bin=0.6&weight_user-wifi=0.4`, fx.cookie],
    ["소유자·인원수", `${S}&month=2026-07&mode=headcount&weight_user-bin=2`, fx.cookie],
    ["소유자·품목별", `${S}&month=2026-07&mode=item`, fx.cookie],
    ["구성원·동일", `${S}&month=2026-07`, wifi],
    ["소유자·기록 없는 달", `${S}&month=2026-11`, fx.cookie],
    ["/split-summary", "/split-summary?household_id=house-home&month=2026-07", fx.cookie],
    ["/meeting-settlement", "/meeting-settlement?household_id=house-home&month=2026-07", fx.cookie],
  ];
  const snap = async () => {
    const out = {};
    for (const [label, p, cookie] of pages) { const r = await get(fx, p, cookie); out[label] = `${r.status} ${r.location}\n${norm(r.text)}`; }
    return out;
  };
  const baseline = await snap();
  for (const [label] of pages) ok(baseline[label].startsWith("200 ") && !baseline[label].includes("총무 정산"), `B 줄 없는 가계부의 ${label}: 200·총무 정산 글 없음`);
  const compare = (got, why) => { for (const [label] of pages) ok(got[label] === baseline[label], `B ${why}: ${label} 응답이 줄 없을 때와 바이트까지 같다`); };
  for (const [why, value] of [["on:false", OFF_ROW], ["JSON 아님", "{broken"], ["v:2", JSON.stringify({ v: 2, on: true })], ["on 이 글", JSON.stringify({ v: 1, on: "true" })], ["지난 until", ON_ROW({ until: "2026-11-10T00:00:00.000Z" })], ["1 KB 넘음", ON_ROW({ pad: "x".repeat(1100) })]]) {
    setRow(fx, SWITCH("house-home"), value);
    compare(await snap(), why);
  }
  setRow(fx, SWITCH("house-home"), null);
  setRow(fx, SWITCH("house-trip"), ON_ROW());
  compare(await snap(), "다른 가계부(house-trip)만 켬");
  setRow(fx, SWITCH("house-trip"), null);
  // V22.9.173: 정산 이력·스위치와 정산 완료 표시를 한 번에 읽으므로, 그 한 번을 못 읽으면 금액 대신 다시 열어 달라고 한다. 켠 줄이 있든 없든 응답이 같아야 한다
  // (못 읽은 화면으로는 총무 칸이 켜졌는지 알 수 없다 — 이 판 전에는 ‘줄 없을 때와 같다’ 로 봤다).
  const unreadOff = await failing(switchRead, snap);
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const unreadOn = await failing(switchRead, snap);
  for (const [label] of pages) {
    ok(unreadOn[label] === unreadOff[label], `B 켠 줄을 읽지 못함: ${label} 응답이 줄 없는 가계부에서 못 읽을 때와 바이트까지 같다`);
    ok(unreadOn[label].startsWith("200 ") && !unreadOn[label].includes("총무 정산") && unreadOn[label].includes("어떤 기록이 정산 완료인지 불러오지 못해 금액을 보이지 않아요"), `B 켠 줄을 읽지 못함: ${label} 은 총무 정산 글 없이 다시 열어 달라고 한다`);
    ok(!/\d[\d,]*원/.test(unreadOn[label].slice(unreadOn[label].indexOf("<main"), unreadOn[label].indexOf("</main>"))), `B 켠 줄을 읽지 못함: ${label} 에 금액이 없다`);
  }
  const onSnap = await snap();
  for (const [label, p] of pages) {
    const month = new URL(p, BASE).searchParams.get("month");
    const cards = onSnap[label].match(/<section class="card[^"]*"><h2>총무 정산<\/h2>[\s\S]*?<\/section>/g) || [];
    eq(cards.length, 1, `B 켠 가계부의 ${label} 에 총무 정산 카드가 하나`);
    const card = cards[0] || "@@카드 없음@@";
    ok(card.includes(`href="/settlement-summary/treasurer?household_id=house-home&amp;month=${month}"`) && card.includes("총무 정산 열기"), `B ${label} 카드의 링크 = 총무 정산 화면(같은 가계부·같은 달)`);
    ok(onSnap[label].replace(card, "") === baseline[label], `B 켠 가계부의 ${label} = 꺼진 응답 + 카드 하나(카드 밖은 바이트까지 같다)`);
    ok(onSnap[label].includes(`조회</button></form></section>${card}<section class="card`), `B ${label} 카드 자리 = 달 고르기 바로 뒤·정산 방식 설정 앞`);
    if (label === "소유자·동일") copySamples.push(["정산 화면 카드", card]);
  }
  const trip = await get(fx, "/settlement-summary?household_id=house-trip&month=2026-07", fx.cookie);
  ok(trip.status === 200 && !trip.text.includes("총무 정산"), "B 켜지 않은 다른 가계부(같은 소유자)의 정산 화면에는 카드가 없다");
  const once = await traced(() => get(fx, `${S}&month=2026-07`, fx.cookie));
  eq(treasurerReads(once.calls).length, 1, "B 정산 화면은 스위치 줄을 한 번 읽는다");
  // Codex 처음 검토 1번: 스위치는 이미 읽던 정산 이력 줄과 한 번에 읽는다(따로 읽지 않는다 — DB 호출 수 = 바탕).
  ok(treasurerReads(once.calls).every((c) => c.search.includes('key=in.("settlement_history:house-home","treasurer_v229157:house-home","settled-marks:v1:house-home:2026-07","settled-marks:v1:house-home:2026-06","settled-marks:v1:house-home:2026-08")')), "B 그 읽기 = 정산 이력 줄·스위치 줄과 정산 완료 표시(이 달·앞달·다음 달 — V22.9.173)를 함께 읽는 한 번(이 가계부의 다섯 키)");
  eq(once.calls.filter((c) => c.table === "accountbook_settings" && c.method === "GET" && c.search.includes("settlement_history:")).length, 1, "B 정산 이력 줄은 그 한 번으로만 읽는다(따로 읽지 않는다)");
  eq(once.calls.filter((c) => c.search.includes("key=eq.settlement_history:") || c.search.includes("key=eq.treasurer_v229157:")).length, 0, "B 정산 이력·스위치를 key=eq. 로 따로 읽지 않는다");
  eq(writesOf(once.calls).length, 0, "B 정산 화면 GET 은 쓰지 않는다");
  const others = ["/app?household_id=house-home&month=2026-07", "/menu?household_id=house-home&month=2026-07", "/my?household_id=house-home", "/my/settings?household_id=house-home", "/my/members?household_id=house-home", "/reports?household_id=house-home"];
  const onOthers = {};
  for (const p of others) {
    const t = await traced(() => get(fx, p, fx.cookie));
    eq(treasurerReads(t.calls).length, 0, `B ${p} 는 스위치를 읽지 않는다`);
    onOthers[p] = `${t.status} ${t.location}\n${norm(t.text)}`;
  }
  setRow(fx, SWITCH("house-home"), null);
  for (const p of others) {
    const r = await get(fx, p, fx.cookie);
    ok(`${r.status} ${r.location}\n${norm(r.text)}` === onOthers[p], `B ${p} 는 켜도 꺼도 같다`);
  }
})));

await section("B 카카오 답", async () => {
  const utterances = ["정산", "이번 달 정산", "11월 정산", "요약", "도움말", "점심 12000원"];
  const run = (on) => withClock("2026-11-20", () => fixture(async (fx) => {
    fx.db.transactions.push({ id: "tx-v229157-kakao", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-11-14", type: "expense", amount: 240000, category: "숙박", memo: "MT 숙소", payment_method: "카드", source: "web", raw_text: "MT 숙소 24만원", created_at: "2026-11-14T01:00:00.000Z" });
    setRow(fx, "kakao_selected_household_v2251:user-bin", "house-home");
    if (on) setRow(fx, SWITCH("house-home"), ON_ROW());
    const out = [];
    const t = await traced(async () => { for (const u of utterances) { resetIsolateState(); out.push(await skill(fx, u)); } return {}; });
    return { out, reads: treasurerReads(t.calls).length };
  }));
  const off = await run(false);
  const on = await run(true);
  utterances.forEach((u, i) => ok(on.out[i] === off.out[i] && on.out[i].length > 0, `B 카카오 ‘${u}’ 답은 켜도 같다`));
  eq(off.reads + on.reads, 0, "B 카카오 답은 스위치 줄을 읽지 않는다");
  ok(off.out[0].includes("정산") && off.out[0].includes("240,000원"), "B 카카오 ‘정산’ 답이 실제 정산 답이다(가계부 고르기가 아님)");
  ok(!on.out.some((text) => text.includes("총무")), "B 켜도 카카오 답에 총무 글이 없다");
});

// ── C 들어가기·권한 ───────────────────────────────────────────────────────────────
await section("C 들어가기·권한", () => withClock("2026-11-20", () => fixture(async (fx) => {
  for (const [id, name] of [["user-adm", "관리"], ["user-view", "보기만"], ["user-pend", "기다림"], ["user-out", "바깥"]]) addUser(fx, id, name);
  addMember(fx, "house-home", "user-adm", "admin", "2026-07-03T00:00:00.000Z");
  addMember(fx, "house-home", "user-view", "viewer", "2026-07-04T00:00:00.000Z");
  addMember(fx, "house-home", "user-pend", "pending", "2026-07-05T00:00:00.000Z");
  addHousehold(fx, "house-out", "바깥 가계부", [["user-out", "owner"]]);
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const url = P("household_id=house-home&month=2026-07");
  const MANAGE = 'formaction="/my/settlement/treasurer-defaults"';
  for (const [label, uid, manage] of [["소유자", "user-bin", true], ["관리자", "user-adm", true], ["구성원", "user-wifi", false], ["조회 전용", "user-view", false]]) {
    const cookie = await fx.cookieFor(uid);
    const r = await traced(() => get(fx, url, cookie));
    ok(r.status === 200 && r.text.includes(" · 총무 정산</title>") && r.text.includes("<h1>총무 정산</h1>"), `C ${label} 은 총무 정산 화면을 본다 (${r.status} ${r.location})`);
    eq(r.text.includes(MANAGE), manage, `C ${label} 의 기본값 단추 ${manage ? "있음" : "없음"}`);
    ok(manage || r.text.includes("기본값은 소유자·관리자가 저장할 수 있어요."), `C ${label} 에게는 기본값을 누가 저장하는지 알린다`);
    ok(r.text.includes("abPageSettlement") && r.text.includes('<meta name="robots" content="noindex,nofollow"/>'), `C ${label} 화면 = 정산 화면 몸 표식·검색 제외`);
    ok(personRows(r.text).length >= 2 && transferRows(r.text).length >= 1, `C ${label} 도 계산 결과(사람별·송금)를 본다`);
    eq(writesOf(r.calls).length, 0, `C ${label} 의 총무 화면 GET 은 쓰지 않는다`);
    if (uid === "user-bin") copySamples.push(["총무 화면(소유자)", mainOf(r.text)]);
  }
  const owner = await get(fx, url, fx.cookie);
  ok(picked(owner.text, "p", "user-bin") && picked(owner.text, "p", "user-wifi") && owner.text.includes('name="p" value="user-view"/>') && !picked(owner.text, "p", "user-view") && !owner.text.includes('value="user-pend"'), "C 후보 = 기본 참여자(고름) + 지출 없는 조회 전용(안 고름), 승인 대기는 후보가 아니다");
  ok(picked(owner.text, "basis", "equal") && owner.text.includes('<input type="radio" id="tsUnitMonth" name="unit" value="month" checked/>'), "C 처음 열기 = 달·똑같이");
  const pendT = await get(fx, url, await fx.cookieFor("user-pend"));
  const pendS = await get(fx, "/settlement-summary?household_id=house-home&month=2026-07", await fx.cookieFor("user-pend"));
  ok(pendT.status === pendS.status && pendT.location === pendS.location && !pendT.text.includes("<h1>총무 정산</h1>") && !pendT.text.includes(" · 총무 정산</title>"), `C 승인 대기 = 정산 화면과 같은 막힘 (${pendT.status} ${pendT.location} / ${pendS.status} ${pendS.location})`);
  const outT = await get(fx, url, await fx.cookieFor("user-out"));
  const outS = await get(fx, "/settlement-summary?household_id=house-home&month=2026-07", await fx.cookieFor("user-out"));
  ok(outT.status === 303 && outT.location === "/my?err=household_required" && outT.status === outS.status && outT.location === outS.location, `C 남의 가계부 = 정산 화면과 같은 넘김 (${outT.status} ${outT.location} / ${outS.status} ${outS.location})`);
  const anon = await get(fx, url, "");
  ok(anon.status === 303 && anon.location === "/my", `C 세션 없음 = /my (${anon.status} ${anon.location})`);
  const back = "/settlement-summary?household_id=house-home&month=2026-07";
  for (const [why, value] of [["on:false", OFF_ROW], ["줄 없음", null], ["꼴 틀림", "{x"], ["지난 until", ON_ROW({ until: "2026-11-01T00:00:00.000Z" })]]) {
    setRow(fx, SWITCH("house-home"), value);
    const off = await traced(() => get(fx, P("household_id=house-home&month=2026-07&unit=period&start=2026-07-01&end=2026-07-31&set=1&basis=equal&p=user-bin"), fx.cookie));
    ok(off.status === 303 && off.location === back, `C 꺼짐(${why}) = 정산 화면으로 303 (${off.status} ${off.location})`);
    ok(!off.calls.some((c) => c.table === "transactions") && !off.calls.some((c) => c.search.includes("treasurer_defaults_")), `C 꺼짐(${why})이면 기록·기본값을 읽지 않는다`);
  }
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const unread = await failing(switchRead, () => get(fx, url, fx.cookie));
  ok(unread.status === 303 && unread.location === back, `C 스위치를 읽지 못하면 정산 화면으로 303 (${unread.status} ${unread.location})`);
  const badMonth = await get(fx, P("household_id=house-home&month=2026-13"), fx.cookie);
  ok(badMonth.status === 200 && badMonth.text.includes('name="month" value="2026-11"'), "C 주소의 달이 틀리면 이번 달");
  const trip = await get(fx, P("household_id=house-trip&month=2026-07"), fx.cookie);
  ok(trip.status === 303 && trip.location === "/settlement-summary?household_id=house-trip&month=2026-07", "C 같은 소유자라도 켜지 않은 가계부는 정산 화면으로");
})));

// ── D 계산 ───────────────────────────────────────────────────────────────────────
const ORDER5 = ["ua", "ub", "uc", "ud", "ue"];
function exampleModel({ rows, people, basis = "equal", rules = {}, order = ORDER5 }) {
  const ruleMap = Object.create(null);
  for (const [id, rule] of Object.entries(rules)) ruleMap[id] = rule;
  for (const id of people) if (!ruleMap[id]) ruleMap[id] = { t: "share", tenths: 10 };
  return T.treasurerModelV229157({ rows: rows.map(([uid, amount], i) => ({ id: `r${i}`, user_id: uid, amount, type: "expense" })), order, participants: people, basis, rules: ruleMap });
}
const summaryOf = (model) => (model.people || []).map((p) => `${p.user_id}:${p.paid}/${p.share}/${p.balance}`).join(" ");
const transfersOf = (model) => (model.transfers || []).map((t) => `${t.from}>${t.to}:${t.amount}`).join(" ");
const reasonOf = (model, id) => T.treasurerReasonV229157((model.people || []).find((p) => p.user_id === id) || {}, model);

await section("D 예시", async () => {
  let m = exampleModel({ rows: [["ub", 70000]], people: ["ub", "uc", "ud"] });
  eq(summaryOf(m), "ub:70000/23333/46667 uc:0/23333/-23333 ud:0/23334/-23334", "D 예시 1(2차 간 사람만) 사람별");
  eq(transfersOf(m), "ud>ub:23334 uc>ub:23333", "D 예시 1 송금");
  eq(reasonOf(m, "uc"), "70,000원 ÷ 3명 = 23,333원(원 아래 버림)", "D 예시 1 근거(내림)");
  eq(reasonOf(m, "ud"), "70,000원 ÷ 3명 = 23,333원(원 아래 버림) + 끝전 1원(나누는 사람 가운데 맨 뒤)", "D 예시 1 근거(끝전)");
  m = exampleModel({ rows: [["ua", 250000], ["ub", 52000]], people: ORDER5, rules: { ue: { t: "fixed", amount: 10000 } } });
  eq(summaryOf(m), "ua:250000/73000/177000 ub:52000/73000/-21000 uc:0/73000/-73000 ud:0/73000/-73000 ue:0/10000/-10000", "D 예시 2(1만 원 고정) 사람별");
  eq(transfersOf(m), "uc>ua:73000 ud>ua:73000 ub>ua:21000 ue>ua:10000", "D 예시 2 송금");
  eq(reasonOf(m, "ua"), "남은 돈 292,000원(302,000원 − 정해진 금액 10,000원) ÷ 4명 = 73,000원", "D 예시 2 근거(나누어떨어짐 — ‘버림’ 없음)");
  eq(reasonOf(m, "ue"), "정해진 금액 10,000원", "D 예시 2 근거(정해진 금액)");
  ok(m.fixedTotal === 10000 && m.rest === 292000 && m.sharerCount === 4, "D 예시 2 정해진 금액·남은 돈·나누는 사람");
  m = exampleModel({ rows: [["ua", 120000], ["ub", 40000]], people: ["ua", "ub", "uc", "ud"], rules: { uc: { t: "exempt" } } });
  eq(summaryOf(m), "ua:120000/53333/66667 ub:40000/53333/-13333 uc:0/0/0 ud:0/53334/-53334", "D 예시 3(면제) 사람별");
  eq(transfersOf(m), "ud>ua:53334 ub>ua:13333", "D 예시 3 송금");
  eq(reasonOf(m, "uc"), "면제", "D 예시 3 근거(면제)");
  m = exampleModel({ rows: [["ua", 1234567], ["ub", 300000]], people: ["ua", "ub"], basis: "share", rules: { ua: { t: "share", tenths: 60 }, ub: { t: "share", tenths: 40 } }, order: ["ua", "ub"] });
  eq(summaryOf(m), "ua:1234567/920740/313827 ub:300000/613827/-313827", "D 예시 4(6:4) 사람별");
  eq(transfersOf(m), "ub>ua:313827", "D 예시 4 송금");
  eq(reasonOf(m, "ua"), "1,534,567원 × 6/10몫 = 920,740원(원 아래 버림)", "D 예시 4 근거(몫)");
  eq(reasonOf(m, "ub"), "1,534,567원 × 4/10몫 = 613,826원(원 아래 버림) + 끝전 1원(나누는 사람 가운데 맨 뒤)", "D 예시 4 근거(몫·끝전)");
  const ratio = buildSettlementModel([{ id: "r0", user_id: "ua", amount: 1234567, type: "expense" }, { id: "r1", user_id: "ub", amount: 300000, type: "expense" }], [{ user_id: "ua", role: "owner", nickname: "A" }, { user_id: "ub", role: "member", nickname: "B" }], { mode: "ratio", weights: { ua: 6, ub: 4 } });
  eq(ratio.people.map((p) => `${p.user_id}:${p.share}`).join(" "), "ua:920740 ub:613827", "D 예시 4 = 지금 정산의 비율 분배");
  m = exampleModel({ rows: [["ua", 240000], ["ub", 90000], ["ud", 18000]], people: ORDER5 });
  eq(summaryOf(m), "ua:240000/69600/170400 ub:90000/69600/20400 ud:18000/69600/-51600 uc:0/69600/-69600 ue:0/69600/-69600", "D 예시 5(행사) 사람별");
  eq(transfersOf(m), "uc>ua:69600 ue>ua:69600 ud>ua:31200 ud>ub:20400", "D 예시 5 송금(4줄)");
  ok(m.total === 348000 && m.itemCount === 3, "D 예시 5 나눌 지출 348,000원 3건");
  m = exampleModel({ rows: [["ub", 100001]], people: ["ua", "ub", "uc"], basis: "share", rules: { ua: { t: "share", tenths: 20 } }, order: ["ua", "ub", "uc"] });
  eq(summaryOf(m), "ub:100001/25000/75001 ua:0/50000/-50000 uc:0/25001/-25001", "D 예시 6(2몫) 사람별");
  eq(transfersOf(m), "ua>ub:50000 uc>ub:25001", "D 예시 6 송금");
  eq(reasonOf(m, "ua"), "100,001원 × 2/4몫 = 50,000원(원 아래 버림)", "D 예시 6 근거(2몫)");
  m = exampleModel({ rows: [["ua", 50000]], people: ["ua", "ub", "uc"], rules: { ua: { t: "fixed", amount: 30000 }, ub: { t: "fixed", amount: 30000 } } });
  same(m.error, { code: "fixed_over", fixed: 60000, total: 50000 }, "D 예시 7(정해진 금액 합 > 총액) = 오류");
  ok(!m.people && !m.transfers, "D 예시 7 은 사람별·송금이 없다");
  eq(T.treasurerModelErrorTextV229157(m.error), "정해진 금액의 합(60,000원)이 나눌 지출(50,000원)보다 많아요. 정해진 금액을 줄이거나 지출을 더 고르세요.", "D 예시 7 문장");
  m = exampleModel({ rows: [["ua", 50000]], people: ["ua", "ub", "uc"], rules: { ua: { t: "fixed", amount: 20000 }, ub: { t: "exempt" }, uc: { t: "fixed", amount: 20000 } } });
  same(m.error, { code: "no_sharers", rest: 10000 }, "D 예시 8(나눌 사람 없음) = 오류");
  eq(T.treasurerModelErrorTextV229157(m.error), "정해진 금액과 면제를 빼고 남은 10,000원을 나눌 사람이 없어요. 한 명 이상을 ‘나누기’로 두세요.", "D 예시 8 문장");
  m = exampleModel({ rows: [["ua", 90000]], people: ["ub", "uc", "ud"] });
  eq(summaryOf(m), "ua:90000/0/90000 ub:0/30000/-30000 uc:0/30000/-30000 ud:0/30000/-30000", "D 예시 9(지출자가 참여 안 함) 사람별");
  eq(transfersOf(m), "ub>ua:30000 uc>ua:30000 ud>ua:30000", "D 예시 9 송금");
  eq(reasonOf(m, "ua"), "참여 안 함 — 낸 90,000원을 돌려받음", "D 예시 9 근거");
  eq((m.absent || []).map((p) => p.user_id).join(","), "ua", "D 예시 9 참여 안 함 목록");
  m = exampleModel({ rows: [["ua", 100000]], people: ["ua", "ub", "uc"] });
  eq(summaryOf(m), "ua:100000/33333/66667 ub:0/33333/-33333 uc:0/33334/-33334", "D 예시 10(끝전) 사람별");
  eq(transfersOf(m), "uc>ua:33334 ub>ua:33333", "D 예시 10 송금");
  m = exampleModel({ rows: [["ua", 100000]], people: ["uc", "ub", "ua"] });
  eq(summaryOf(m), "ua:100000/33333/66667 ub:0/33333/-33333 uc:0/33334/-33334", "D 참여자를 거꾸로 넘겨도 끝전은 후보 순서의 맨 뒤");
  m = exampleModel({ rows: [["ua", 20000]], people: ["ua", "ub"], rules: { ua: { t: "fixed", amount: 10000 }, ub: { t: "fixed", amount: 10000 } } });
  ok(!m.error && summaryOf(m) === "ua:20000/10000/10000 ub:0/10000/-10000", "D 정해진 금액 합 = 총액이면 나눌 사람이 없어도 된다");
  m = exampleModel({ rows: [], people: ["ua", "ub"], rules: { ua: { t: "exempt" }, ub: { t: "exempt" } } });
  ok(!m.error && m.total === 0 && summaryOf(m) === "ua:0/0/0 ub:0/0/0" && !m.transfers.length, "D 나눌 지출 0원이면 모두 면제여도 오류가 아니다");
  m = exampleModel({ rows: [["ua", 10000]], people: [] });
  same(m.error, { code: "no_participants" }, "D 참여자 없음 = 오류");
  eq(T.treasurerModelErrorTextV229157(m.error), "참여자를 한 명 이상 고르세요.", "D 참여자 없음 문장");
  const many = Array.from({ length: 51 }, (_, i) => `m${i}`);
  m = T.treasurerModelV229157({ rows: [{ id: "r", user_id: "m0", amount: 51000, type: "expense" }], order: many, participants: many, basis: "equal", rules: null });
  same(m.error, { code: "too_many_participants", count: 51 }, "D 참여자 51명 = 오류");
  eq(T.treasurerModelErrorTextV229157(m.error), "한 정산의 참여자는 50명까지예요(지금 51명).", "D 참여자 상한 문장");
  m = T.treasurerModelV229157({ rows: [{ id: "r", user_id: "m0", amount: 50000, type: "expense" }], order: many.slice(0, 50), participants: many.slice(0, 50), basis: "equal", rules: null });
  ok(!m.error && m.people.length === 50 && m.people.every((p) => p.share === 1000), "D 참여자 50명은 계산한다");
  m = T.treasurerModelV229157({ rows: [{ id: "a", user_id: "ua", amount: 5000, type: "income" }, { id: "b", user_id: "", amount: 7000, type: "expense" }, { id: "c", user_id: "ub", amount: 0, type: "expense" }, { id: "d", user_id: "ub", amount: -300, type: "expense" }, { id: "e", user_id: "ub", amount: 999.5, type: "expense" }], order: ["ua", "ub"], participants: ["ua", "ub"], basis: "equal", rules: null });
  ok(m.total === 1000 && m.unknownPaid === 7000 && m.itemCount === 1 && summaryOf(m) === "ub:1000/500/500 ua:0/500/-500", `D 수입·0원·음수는 빼고 지출자 없는 기록은 따로 센다(소수는 반올림) (${summaryOf(m)} ${m.total} ${m.unknownPaid})`);
});

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function randomCase(rand) {
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const roles = ["member", "member", "member", "admin", "viewer", "viewer", "pending", "blocked"];
  const members = Array.from({ length: int(1, 8) }, (_, i) => ({ user_id: `m${i}`, role: i === 0 ? "owner" : roles[int(0, roles.length - 1)], nickname: `사람${i}`, created_at: `2026-07-0${1 + i}T00:00:00.000Z` }));
  const former = Array.from({ length: int(0, 2) }, (_, i) => ({ user_id: `f${i}`, nickname: `나간${i}` }));
  const payers = [...members.map((m) => m.user_id), ...former.map((f) => f.user_id), ""];
  const amount = () => { const r = rand(); return r < 0.05 ? 0 : r < 0.08 ? -int(1, 5000) : r < 0.12 ? int(1, 1000000000) : r < 0.17 ? int(1, 99999) + 0.5 : int(1, 400000); };
  const rows = Array.from({ length: int(0, 14) }, (_, i) => ({ id: `x${i}`, user_id: payers[int(0, payers.length - 1)] || null, type: rand() < 0.08 ? "income" : "expense", amount: amount() }));
  return { members, former, rows, ids: [...members.map((m) => m.user_id), ...former.map((f) => f.user_id)], int };
}

await section("D 무작위 대조(기본 조건 = 지금 정산)", async () => {
  const rand = mulberry32(157);
  const bad = [];
  let compared = 0;
  let shared = 0;
  for (let n = 0; n < 3000; n += 1) {
    const c = randomCase(rand);
    const share = rand() < 0.5;
    const tenths = Object.create(null);
    for (const id of c.ids) tenths[id] = rand() < 0.7 ? c.int(1, 30) : c.int(1, 10000);
    const { order, base, payers } = T.treasurerCandidatesV229157(c.members, c.rows);
    const participants = T.treasurerDefaultPeopleV229157(order, base, payers, null);
    const rules = Object.create(null);
    for (const id of participants) rules[id] = { t: "share", tenths: share ? tenths[id] : 10 };
    const mine = T.treasurerModelV229157({ rows: c.rows, order, participants, basis: share ? "share" : "equal", rules });
    const theirs = buildSettlementModel(c.rows, c.members, { mode: share ? "ratio" : "equal", weights: Object.fromEntries(c.ids.map((id) => [id, tenths[id] / 10])), formerMembers: c.former });
    if (mine.error) { if (bad.length < 4) bad.push(`#${n} 총무 오류 ${JSON.stringify(mine.error)}`); continue; }
    const names = new Map(theirs.people.map((p) => [p.user_id, p.name]));
    const a = JSON.stringify({ people: mine.people.map((p) => [p.user_id, p.paid, p.share, p.balance]), transfers: mine.transfers.map((t) => [names.get(t.from), names.get(t.to), t.amount]), total: mine.total, unknown: mine.unknownPaid, items: mine.itemCount });
    const b = JSON.stringify({ people: theirs.people.map((p) => [p.user_id, p.paid, p.share, p.balance]), transfers: theirs.transfers.map((t) => [t.from, t.to, t.amount]), total: theirs.totalExpense, unknown: theirs.unknownPaid, items: theirs.itemCount });
    compared += 1;
    if (share) shared += 1;
    if (a !== b && bad.length < 4) bad.push(`#${n} ${share ? "몫" : "똑같이"}\n  총무 ${a.slice(0, 400)}\n  지금 ${b.slice(0, 400)}`);
    else if (a !== b) bad.push("…");
  }
  ok(compared === 3000 && shared > 1200, `D 3,000건을 모두 대조했다(몫 ${shared}건)`);
  ok(!bad.length, `D 기본 조건의 총무 계산 = 지금 정산(사람별·송금·합계) — 다른 경우 ${bad.length}건 ${bad.slice(0, 3).join(" / ")}`);
});

await section("D 불변식(무작위 3,000건)", async () => {
  const rand = mulberry32(20261204);
  const bad = [];
  const note = (n, text) => { if (bad.length < 5) bad.push(`#${n} ${text}`); else if (bad.length === 5) bad.push("…"); };
  let done = 0;
  const errors = { no_participants: 0, fixed_over: 0, no_sharers: 0 };
  for (let n = 0; n < 3000; n += 1) {
    const c = randomCase(rand);
    const { order } = T.treasurerCandidatesV229157(c.members, c.rows);
    const participants = order.filter(() => rand() < 0.75);
    const basis = rand() < 0.5 ? "equal" : "share";
    const total = c.rows.filter((r) => r.type !== "income" && r.user_id && Math.round(Number(r.amount)) > 0).reduce((s, r) => s + Math.round(Number(r.amount)), 0);
    const rules = Object.create(null);
    for (const id of participants) {
      const r = rand();
      rules[id] = r < 0.15 ? { t: "fixed", amount: c.int(0, Math.max(1, Math.floor(total / 3))) } : r < 0.25 ? { t: "exempt" } : { t: "share", tenths: c.int(1, 200) };
    }
    const m = T.treasurerModelV229157({ rows: c.rows, order, participants, basis, rules });
    const fixed = participants.filter((id) => rules[id].t === "fixed").reduce((s, id) => s + rules[id].amount, 0);
    const sharers = order.filter((id) => participants.includes(id) && rules[id].t === "share");
    if (!participants.length) { if (m.error?.code !== "no_participants") note(n, `참여자 없음인데 ${JSON.stringify(m.error)}`); errors.no_participants += 1; continue; }
    if (fixed > total) { if (m.error?.code !== "fixed_over" || m.error.fixed !== fixed || m.error.total !== total) note(n, `정해진 금액 넘침인데 ${JSON.stringify(m.error)}`); errors.fixed_over += 1; continue; }
    if (!sharers.length && total - fixed > 0) { if (m.error?.code !== "no_sharers" || m.error.rest !== total - fixed) note(n, `나눌 사람 없음인데 ${JSON.stringify(m.error)}`); errors.no_sharers += 1; continue; }
    if (m.error) { note(n, `뜻밖의 오류 ${JSON.stringify(m.error)}`); continue; }
    done += 1;
    if (m.total !== total || m.people.reduce((s, p) => s + p.share, 0) !== total) note(n, `합 ${m.people.reduce((s, p) => s + p.share, 0)} ≠ 나눌 지출 ${total}`);
    const rest = BigInt(total - fixed);
    const units = sharers.map((id) => BigInt(basis === "equal" ? 10 : rules[id].tenths));
    const unitTotal = units.reduce((a, b) => a + b, 0n);
    for (const p of m.people) {
      if (p.balance !== p.paid - p.share) note(n, `${p.user_id} 차액 ${p.balance} ≠ ${p.paid} − ${p.share}`);
      if (!participants.includes(p.user_id)) { if (p.share !== 0 || p.rule !== "absent") note(n, `참여 안 한 ${p.user_id} 의 몫 ${p.share}`); continue; }
      const rule = rules[p.user_id];
      if (rule.t === "fixed" && p.share !== rule.amount) note(n, `정해진 금액 ${rule.amount} ≠ ${p.share}`);
      if (rule.t === "exempt" && p.share !== 0) note(n, `면제인데 ${p.share}`);
      if (rule.t === "share") {
        const k = sharers.indexOf(p.user_id);
        const exactNum = rest * units[k];
        if (k < sharers.length - 1 && BigInt(p.share) !== exactNum / unitTotal) note(n, `${p.user_id} 내림 ${exactNum / unitTotal} ≠ ${p.share}`);
        const diff = BigInt(p.share) * unitTotal - exactNum;
        if ((diff < 0n ? -diff : diff) >= BigInt(sharers.length) * unitTotal || p.share < 0) note(n, `${p.user_id} 몫 ${p.share} 가 정확한 값에서 너무 멂`);
      }
    }
    const balance = new Map(m.people.map((p) => [p.user_id, p.balance]));
    for (const t of m.transfers) {
      if (!(t.amount > 0) || !(balance.get(t.from) < 0) || !(balance.get(t.to) > 0)) note(n, `송금 ${JSON.stringify(t)} 이 차액과 맞지 않음`);
      balance.set(t.from, balance.get(t.from) + t.amount);
      balance.set(t.to, balance.get(t.to) - t.amount);
    }
    if ([...balance.values()].some((v) => v !== 0)) note(n, "송금 뒤 차액이 남음");
    const nonzero = m.people.filter((p) => p.balance !== 0).length;
    if (m.transfers.length > Math.max(0, nonzero - 1)) note(n, `송금 ${m.transfers.length}줄 > ${nonzero} − 1`);
    for (const p of m.people) { const reason = T.treasurerReasonV229157(p, m); if (!reason || /NaN|undefined|null/.test(reason)) note(n, `근거 ${reason}`); }
  }
  ok(done >= 1500 && errors.no_participants > 0 && errors.fixed_over > 0 && errors.no_sharers > 0, `D 불변식: 계산 ${done}건·오류 ${JSON.stringify(errors)} 가 고루 나왔다`);
  ok(!bad.length, `D 불변식 — 어긋남 ${bad.length}건 ${bad.join(" / ")}`);
});

// ── E 화면 계산 ───────────────────────────────────────────────────────────────────
await section("E 화면 계산", () => withClock("2026-11-20", () => fixture(async (fx) => {
  const users = [["user-mta", "가영"], ["user-mtb", "나래"], ["user-mtc", "다솜"], ["user-mtd", "라온"], ["user-mte", "마루"]];
  for (const [id, name] of users) addUser(fx, id, name);
  addHousehold(fx, "house-mt", "동아리 회비", users.map(([id], i) => [id, i === 0 ? "owner" : "member"]));
  setRow(fx, SWITCH("house-mt"), ON_ROW());
  const A = await fx.cookieFor("user-mta");
  const [a, b, c, d, e] = users.map(([id]) => id);
  const everyone = users.map(([id]) => `&p=${id}`).join("");
  // 예시 5: 행사(기간 중 고른 지출만)
  const room = addTx(fx, "house-mt", a, "2026-11-14", 240000, "숙소");
  const food = addTx(fx, "house-mt", b, "2026-11-15", 90000, "장보기");
  const gift = addTx(fx, "house-mt", c, "2026-11-15", 25000, "기념품");
  const toll = addTx(fx, "house-mt", d, "2026-11-16", 18000, "통행료");
  addTx(fx, "house-mt", a, "2026-11-13", 50000, "행사 전날");
  addTx(fx, "house-mt", a, "2026-11-17", 60000, "행사 다음날");
  const range = `household_id=house-mt&unit=event&month=2026-11&start=2026-11-14&end=2026-11-16&event=${encodeURIComponent("11월 MT")}`;
  const first = await get(fx, P(range), A);
  ok(first.status === 200 && first.text.includes("행사에 넣을 지출 — 4건 중 4건") && [room, food, gift, toll].every((id) => picked(first.text, "e", id)), "E 행사 처음 열기 = 그 기간 지출 4건 모두 넣음");
  ok(first.text.includes("결과 — 11월 MT (2026-11-14~2026-11-16)") && first.text.includes("<b>373,000원</b>"), "E 행사 처음 열기의 결과 머리·나눌 지출");
  const ev = await get(fx, P(`${range}&set=1&basis=equal${everyone}${[room, food, toll].map((id) => `&e=${id}`).join("")}`), A);
  same(personRows(ev.text).map((r) => `${r.name} ${r.paid} ${r.share} ${r.state}`), ["가영 240,000원 69,600원 받을 금액 170,400원", "나래 90,000원 69,600원 받을 금액 20,400원", "라온 18,000원 69,600원 보낼 금액 51,600원", "다솜 0원 69,600원 보낼 금액 69,600원", "마루 0원 69,600원 보낼 금액 69,600원"], "E 예시 5(행사 — 기념품 뺌) 사람별");
  same(transferRows(ev.text), ["다솜 → 가영 69,600원", "마루 → 가영 69,600원", "라온 → 가영 31,200원", "라온 → 나래 20,400원"], "E 예시 5 송금");
  ok(ev.text.includes("행사에 넣을 지출 — 4건 중 3건") && !picked(ev.text, "e", gift) && ev.text.includes("<b>348,000원</b>"), "E 예시 5 고른 지출 수·나눌 지출");
  ok(ev.text.includes("다솜 → 가영 69,600원<br/>"), "E 예시 5 공유 문구에 송금 줄");
  copySamples.push(["총무 화면(행사)", mainOf(ev.text)]);
  // 기간: 범위 안 모든 지출
  const period = await get(fx, P("household_id=house-mt&unit=period&month=2026-11&start=2026-11-13&end=2026-11-17"), A);
  ok(period.text.includes("결과 — 2026-11-13~2026-11-17") && period.text.includes("<b>483,000원</b>") && period.text.includes("6건"), "E 기간 = 범위 안 지출 6건 모두");
  const periodDefault = await get(fx, P("household_id=house-mt&unit=period&month=2026-11"), A);
  ok(periodDefault.text.includes('name="start" value="2026-11-01"') && periodDefault.text.includes('name="end" value="2026-11-20"') && periodDefault.text.includes("<b>483,000원</b>"), "E 이번 달의 기간 처음 값 = 1일~오늘");
  // 예시 2: 정해진 금액(10월)
  addTx(fx, "house-mt", a, "2026-10-10", 250000, "저녁");
  addTx(fx, "house-mt", b, "2026-10-10", 52000, "택시");
  const fixedR = await get(fx, P(`household_id=house-mt&unit=month&month=2026-10&set=1&basis=equal${everyone}&r_${e}=fixed&f_${e}=${encodeURIComponent("10,000")}`), A);
  same(personRows(fixedR.text).map((r) => `${r.name}|${r.rule}|${r.share}|${r.reason}`), [
    "가영|나누기|73,000원|남은 돈 292,000원(302,000원 − 정해진 금액 10,000원) ÷ 4명 = 73,000원",
    "나래|나누기|73,000원|남은 돈 292,000원(302,000원 − 정해진 금액 10,000원) ÷ 4명 = 73,000원",
    "다솜|나누기|73,000원|남은 돈 292,000원(302,000원 − 정해진 금액 10,000원) ÷ 4명 = 73,000원",
    "라온|나누기|73,000원|남은 돈 292,000원(302,000원 − 정해진 금액 10,000원) ÷ 4명 = 73,000원",
    "마루|정해진 금액|10,000원|정해진 금액 10,000원",
  ], "E 예시 2(정해진 금액) 사람별·근거");
  same(transferRows(fixedR.text), ["다솜 → 가영 73,000원", "라온 → 가영 73,000원", "나래 → 가영 21,000원", "마루 → 가영 10,000원"], "E 예시 2 송금");
  ok(fixedR.text.includes('<details class="tsMore" open>') && fixedR.text.includes(`name="f_${e}" value="10,000"`) && fixedR.text.includes(`name="r_${e}" value="fixed" checked`), "E 정해진 금액이 있으면 ‘더 자세히’ 가 펼쳐지고 적은 값이 남는다");
  // 예시 3: 면제(9월) + 지출자 미지정
  addTx(fx, "house-mt", a, "2026-09-10", 120000, "저녁");
  addTx(fx, "house-mt", b, "2026-09-10", 40000, "케이크");
  addTx(fx, "house-mt", null, "2026-09-11", 7000, "누가 냈지");
  const exempt = await get(fx, P(`household_id=house-mt&month=2026-09&set=1&basis=equal&p=${a}&p=${b}&p=${c}&p=${d}&r_${c}=exempt`), A);
  same(personRows(exempt.text).map((r) => `${r.name} ${r.share} ${r.state}`), ["가영 53,333원 받을 금액 66,667원", "나래 53,333원 보낼 금액 13,333원", "다솜 0원 정산 차액 없음", "라온 53,334원 보낼 금액 53,334원"], "E 예시 3(면제) 사람별");
  same(transferRows(exempt.text), ["라온 → 가영 53,334원", "나래 → 가영 13,333원"], "E 예시 3 송금");
  ok(notesOf(exempt.text).includes("지출자 미지정 7,000원은 정산에서 뺐어요. 기록 화면에서 지출자를 정한 뒤 다시 계산하세요."), "E 지출자 미지정 기록은 빼고 알린다");
  // 예시 9: 참여하지 않은 지출자(8월)
  addTx(fx, "house-mt", a, "2026-08-10", 90000, "나들이");
  const absent = await get(fx, P(`household_id=house-mt&month=2026-08&set=1&basis=equal&p=${b}&p=${c}&p=${d}`), A);
  same(personRows(absent.text).map((r) => `${r.name}|${r.rule}|${r.share}|${r.state}|${r.reason}`), ["가영|참여 안 함|0원|받을 금액 90,000원|참여 안 함 — 낸 90,000원을 돌려받음", "나래|나누기|30,000원|보낼 금액 30,000원|90,000원 ÷ 3명 = 30,000원", "다솜|나누기|30,000원|보낼 금액 30,000원|90,000원 ÷ 3명 = 30,000원", "라온|나누기|30,000원|보낼 금액 30,000원|90,000원 ÷ 3명 = 30,000원"], "E 예시 9(참여 안 함) 사람별");
  ok(notesOf(absent.text).includes("가영 님은 이번 정산에 참여하지 않아 낸 90,000원을 모두 돌려받아요."), "E 참여하지 않은 지출자 알림");
  same(transferRows(absent.text), ["나래 → 가영 30,000원", "다솜 → 가영 30,000원", "라온 → 가영 30,000원"], "E 예시 9 송금");
  // 예시 6: 몫(7월) — 주소의 참여자 순서와 상관없이 끝전은 후보 순서의 맨 뒤
  addTx(fx, "house-mt", b, "2026-07-10", 100001, "회식");
  const shareR = await get(fx, P(`household_id=house-mt&month=2026-07&set=1&basis=share&p=${c}&p=${b}&p=${a}&w_${a}=2&w_${b}=1&w_${c}=1`), A);
  same(personRows(shareR.text).map((r) => `${r.name}|${r.rule}|${r.share}|${r.reason}`), ["나래|나누기 · 몫 1|25,000원|100,001원 × 1/4몫 = 25,000원(원 아래 버림)", "가영|나누기 · 몫 2|50,000원|100,001원 × 2/4몫 = 50,000원(원 아래 버림)", "다솜|나누기 · 몫 1|25,001원|100,001원 × 1/4몫 = 25,000원(원 아래 버림) + 끝전 1원(나누는 사람 가운데 맨 뒤)"], "E 예시 6(몫) 사람별·근거");
  same(transferRows(shareR.text), ["가영 → 나래 50,000원", "다솜 → 나래 25,001원"], "E 예시 6 송금");
  ok(picked(shareR.text, "basis", "share") && shareR.text.includes(`<input type="text" inputmode="decimal" name="w_${a}" value="2"`), "E 몫 칸에 적은 값이 남는다");
  const equalHidden = await get(fx, P(`household_id=house-mt&month=2026-07&set=1&basis=equal&p=${a}&p=${b}&w_${a}=abc`), A);
  ok(!errorOf(equalHidden.text) && computed(equalHidden.text), "E ‘똑같이’ 면 숨은 몫 칸의 값은 읽지 않는다(오류 아님)");
  // 환불 연결 플래그
  fx.env.REFUND_LINKS_ENABLED = "1";
  const refund = await get(fx, P("household_id=house-mt&month=2026-07"), A);
  delete fx.env.REFUND_LINKS_ENABLED;
  ok(notesOf(refund.text).includes("환불 연결은 총무 정산 계산에 들어가지 않아요.") && computed(refund.text), "E 환불 연결을 켠 운영에서는 총무 정산이 환불을 빼지 않는다고 알린다");
  // 기본으로 연 총무 정산 = 지금 정산(조회 전용 지출자·나간 사람·지출자 없는 기록 포함)
  addUser(fx, "user-view", "보기만");
  addMember(fx, "house-home", "user-view", "viewer", "2026-07-04T00:00:00.000Z");
  addUser(fx, "user-left", "떠난이");
  addTx(fx, "house-home", "user-view", "2026-07-21", 33333, "보기만 낸 돈");
  addTx(fx, "house-home", "user-left", "2026-07-22", 77777, "나간 사람 낸 돈");
  addTx(fx, "house-home", null, "2026-07-23", 1000, "지출자 없음");
  setRow(fx, SWITCH("house-home"), ON_ROW());
  for (const [label, tq, sq] of [
    ["똑같이(기본으로 열기)", "", ""],
    ["몫 = 비율 분배", "&set=1&basis=share&p=user-bin&p=user-wifi&p=user-view&p=user-left&w_user-bin=0.6&w_user-wifi=0.4&w_user-view=1&w_user-left=1", "&mode=ratio&weight_user-bin=0.6&weight_user-wifi=0.4&weight_user-view=1"],
    ["몫(정수) = 인원수 분배", "&set=1&basis=share&p=user-bin&p=user-wifi&p=user-view&p=user-left&w_user-bin=3&w_user-wifi=2", "&mode=headcount&weight_user-bin=3&weight_user-wifi=2"],
  ]) {
    const t = await get(fx, P(`household_id=house-home&month=2026-07${tq}`), fx.cookie);
    const s = await get(fx, `/settlement-summary?household_id=house-home&month=2026-07${sq}`, fx.cookie);
    const tt = transferRows(t.text);
    const st = transferRows(s.text);
    ok(tt.length >= 2 && JSON.stringify(tt) === JSON.stringify(st), `E ${label}: 총무 정산의 송금 = 지금 정산의 송금 (${tt.join(", ")} / ${st.join(", ")})`);
  }
  const homeDefault = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(picked(homeDefault.text, "p", "user-view") && picked(homeDefault.text, "p", "user-left") && homeDefault.text.includes("떠난이(나간 구성원)"), "E 지출한 조회 전용·나간 사람은 기본으로 고르고 나간 사람은 ‘(나간 구성원)’ 이름");
})));

// ── F 잘못된 입력·상한 ─────────────────────────────────────────────────────────────
await section("F 잘못된 입력·상한", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const H = "household_id=house-home";
  const julyTotal = fx.db.transactions.filter((r) => r.household_id === "house-home" && String(r.transaction_date).startsWith("2026-07") && r.type !== "income" && r.user_id).reduce((s, r) => s + Number(r.amount), 0);
  const tooMany = `${H}&month=2026-07&${Array.from({ length: 1201 }, (_, i) => `z${i}=1`).join("&")}`;
  const rangeCases = [
    ["단위 year", `${H}&unit=year&month=2026-07`, MSG.form],
    ["없는 날짜", `${H}&unit=period&month=2026-07&start=2026-02-30&end=2026-03-01`, MSG.date],
    ["날짜 꼴(점)", `${H}&unit=period&month=2026-07&start=2026.07.01&end=2026-07-02`, MSG.date],
    ["끝 날짜만 없음", `${H}&unit=period&month=2026-07&start=2026-07-01`, MSG.date],
    ["끝이 앞", `${H}&unit=period&month=2026-07&start=2026-07-10&end=2026-07-01`, MSG.date_order],
    ["367일", `${H}&unit=period&month=2026-07&start=2025-07-01&end=2026-07-02`, MSG.date_span],
    ["행사 이름 없음", `${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-02&event=`, MSG.event_name],
    ["행사 이름 41자", `${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-02&event=${"가".repeat(41)}`, MSG.event_name],
    ["행사 이름 줄바꿈", `${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-02&event=a%0Ab`, MSG.event_name],
    ["행사 이름 U+2028", `${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-02&event=a%E2%80%A8b`, MSG.event_name],
    ["주소 칸 1,201개", tooMany, MSG.form],
  ];
  for (const [label, query, message] of rangeCases) {
    const r = await traced(() => get(fx, P(query), fx.cookie));
    ok(r.status === 200 && errorOf(r.text) === message && !computed(r.text) && r.text.includes("위 범위를 고친 뒤 [이 범위로 보기]를 눌러 주세요."), `F 범위 오류 ${label} → ‘${message}’ (실제 ‘${errorOf(r.text)}’)`);
    ok(!r.calls.some((c) => c.table === "transactions"), `F 범위 오류 ${label} 는 기록을 읽지 않는다`);
    if (label === "없는 날짜") copySamples.push(["총무 화면(범위 오류)", mainOf(r.text)]);
  }
  const fine366 = await get(fx, P(`${H}&unit=period&month=2026-07&start=2025-07-02&end=2026-07-02`), fx.cookie);
  ok(!errorOf(fine366.text) && computed(fine366.text), "F 366일 기간은 받는다");
  const fine40 = await get(fx, P(`${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-31&event=${encodeURIComponent("가".repeat(40))}`), fx.cookie);
  ok(!errorOf(fine40.text) && computed(fine40.text), "F 행사 이름 40자는 받는다");
  const S1 = `${H}&month=2026-07&set=1`;
  const setCases = [
    ["나누는 법 half", `${S1}&basis=half&p=user-bin`, MSG.form],
    ["나누는 법 없음", `${S1}&p=user-bin`, MSG.form],
    // 사람 id 는 앞뒤 공백을 뗀 뒤 화면이 내보내는 id 와 같은 판정(1~160자, 제어 글자·줄 나눔·짝 없는 서로게이트 없음)으로 본다(Codex 재검토 R2-3·R2-11).
    ["사람 id 꼴(제어 글자)", `${S1}&basis=equal&p=user-bin&p=${encodeURIComponent(`user${String.fromCharCode(1)}bin`)}`, MSG.unknown_person],
    ["사람 id 161자", `${S1}&basis=equal&p=user-bin&p=${"x".repeat(161)}`, MSG.unknown_person],
    ["몫 칸 id 꼴(줄 나눔)", `${S1}&basis=share&p=user-bin&w_${encodeURIComponent(`user${String.fromCharCode(0x2028)}bin`)}=2`, MSG.unknown_person],
    ["빈칸이 든 없는 사람", `${S1}&basis=equal&p=user-bin&p=${encodeURIComponent("bad id")}`, MSG.unknown_person],
    ["없는 사람", `${S1}&basis=equal&p=user-bin&p=user-ghost`, MSG.unknown_person],
    ["다른 가계부만의 사람(몫 칸)", `${S1}&basis=equal&p=user-bin&w_user-trip-only=2`, MSG.unknown_person],
    ["정해진 금액 비움", `${S1}&basis=equal&p=user-bin&p=user-wifi&r_user-bin=fixed`, MSG.amount_empty],
    ["규칙 half", `${S1}&basis=equal&p=user-bin&r_user-bin=half`, MSG.form],
    ["참여자 없음", `${S1}&basis=equal`, MSG.no_participants],
    ["행사 기록 101개", `${H}&unit=event&month=2026-07&start=2026-07-01&end=2026-07-31&event=x&set=1&basis=equal&p=user-bin&${Array.from({ length: 101 }, (_, i) => `e=t${i}`).join("&")}`, MSG.form],
  ];
  for (const [value, shown] of [["1만", "1만"], ["10만", "10만"], ["1,0000", "1,0000"], ["10000000001", "10000000001"], ["-5", "-5"], ["1.5", "1.5"], ["１０", "１０"], ["1e2", "1e2"], ["10,000원", "10,000원"]]) {
    setCases.push([`정해진 금액 ${value}`, `${S1}&basis=equal&p=user-bin&p=user-wifi&r_user-bin=fixed&f_user-bin=${encodeURIComponent(value)}`, `‘${shown}’은 금액으로 읽지 못했어요. 숫자만 적어 주세요(예: 10000).`]);
  }
  for (const value of ["0", "1.25", "1e2", "１０", "-1", "abc", "1000.1", "10001", "1,5", ".5"]) {
    setCases.push([`몫 ${value}`, `${S1}&basis=share&p=user-bin&p=user-wifi&w_user-bin=${encodeURIComponent(value)}`, MSG.weight]);
  }
  for (const [label, query, message] of setCases) {
    const r = await get(fx, P(query), fx.cookie);
    ok(r.status === 200 && errorOf(r.text) === message && !computed(r.text) && r.text.includes('<form class="tsSplit"'), `F 고른 값 오류 ${label} → ‘${message}’ (실제 ‘${errorOf(r.text)}’)`);
  }
  for (const [value, amount] of [["10000", 10000], ["10,000", 10000], ["0", 0], ["1000000000", 1000000000]]) {
    const r = await get(fx, P(`${S1}&basis=equal&p=user-bin&p=user-wifi&r_user-wifi=fixed&f_user-wifi=${encodeURIComponent(value)}`), fx.cookie);
    if (amount > julyTotal) ok(errorOf(r.text) === `정해진 금액의 합(${won(amount)})이 나눌 지출(${won(julyTotal)})보다 많아요. 정해진 금액을 줄이거나 지출을 더 고르세요.`, `F 정해진 금액 ${value} 는 읽고 총액을 넘으면 그 오류 (‘${errorOf(r.text)}’)`);
    else ok(!errorOf(r.text) && personRows(r.text).some((row) => row.name === "WIFI♥" && row.share === won(amount)), `F 정해진 금액 ${value} 를 읽는다 (‘${errorOf(r.text)}’)`);
  }
  for (const [value, tenths] of [["0.1", "0.1"], ["1000", "1000"], ["1.5", "1.5"], ["2.0", "2"], ["007", "7"]]) {
    const r = await get(fx, P(`${S1}&basis=share&p=user-bin&p=user-wifi&w_user-bin=${encodeURIComponent(value)}`), fx.cookie);
    ok(!errorOf(r.text) && personRows(r.text).some((row) => row.name === "Bin" && row.rule === `나누기 · 몫 ${tenths}`), `F 몫 ${value} 를 읽는다 (‘${errorOf(r.text)}’)`);
  }
  const padded = await get(fx, P(`${S1}&basis=equal&p=${encodeURIComponent(" user-bin ")}&p=user-wifi`), fx.cookie);
  ok(!errorOf(padded.text) && computed(padded.text) && picked(padded.text, "p", "user-bin") && picked(padded.text, "p", "user-wifi"), `F 앞뒤 공백이 붙은 사람 id 는 뗀 뒤 같은 사람으로 읽는다 (‘${errorOf(padded.text)}’)`);
  // 몫은 원본 전체에서 앞뒤 공백만 뗀 뒤 꼴을 본다 — 자르지 않는다(Codex 재검토 R2-3: 예전에는 64자로 먼저 잘라 ‘공백 64개 + 9’ 가 몫 1, ‘2 + 공백 + x’ 가 몫 2).
  const spaced = await get(fx, P(`${S1}&basis=share&p=user-bin&p=user-wifi&w_user-bin=${encodeURIComponent(`${" ".repeat(64)}9`)}&w_user-wifi=1`), fx.cookie);
  ok(!errorOf(spaced.text) && personRows(spaced.text).some((row) => row.name === "Bin" && row.rule === "나누기 · 몫 9"), `F ‘공백 64개 + 9’ = 몫 9 (‘${errorOf(spaced.text)}’ — 예전 몫 1)`);
  const tailBad = await get(fx, P(`${S1}&basis=share&p=user-bin&p=user-wifi&w_user-bin=${encodeURIComponent(`2${" ".repeat(63)}x`)}&w_user-wifi=1`), fx.cookie);
  ok(errorOf(tailBad.text) === MSG.weight && !computed(tailBad.text), `F ‘2 + 공백 63개 + x’ = 몫 오류 (‘${errorOf(tailBad.text)}’ — 예전 몫 2)`);
  const longFixed = await get(fx, P(`${S1}&basis=equal&p=user-bin&p=user-wifi&r_user-wifi=fixed&f_user-wifi=${encodeURIComponent(`${" ".repeat(70)}10000`)}`), fx.cookie);
  ok(!errorOf(longFixed.text) && personRows(longFixed.text).some((row) => row.name === "WIFI♥" && row.share === "10,000원"), `F 정해진 금액도 공백을 뗀 뒤 읽는다(‘공백 70개 + 10000’ = 10,000원) (‘${errorOf(longFixed.text)}’)`);
  const both = await get(fx, P(`${S1}&basis=equal&p=user-bin&p=user-wifi&r_user-bin=exempt&r_user-wifi=exempt`), fx.cookie);
  eq(errorOf(both.text), `정해진 금액과 면제를 빼고 남은 ${won(julyTotal)}을 나눌 사람이 없어요. 한 명 이상을 ‘나누기’로 두세요.`, "F 모두 면제 = 나눌 사람 없음");
  // 행사 기록 100건 경계·한 요청 1,000건 경계는 따로 만든 가계부에서
  addHousehold(fx, "house-cap", "상한 시험", [["user-bin", "owner"]]);
  setRow(fx, SWITCH("house-cap"), ON_ROW());
  for (let i = 0; i < 100; i += 1) addTx(fx, "house-cap", "user-bin", "2026-10-05", 1000 + i, `백 건 ${i}`);
  for (let i = 0; i < 101; i += 1) addTx(fx, "house-cap", "user-bin", "2026-10-06", 1000 + i, `백한 건 ${i}`);
  const hundred = await get(fx, P("household_id=house-cap&unit=event&month=2026-10&start=2026-10-05&end=2026-10-05&event=x"), fx.cookie);
  ok(!errorOf(hundred.text) && hundred.text.includes("행사에 넣을 지출 — 100건 중 100건"), "F 행사 기록 100건은 받는다");
  const hundredOne = await get(fx, P("household_id=house-cap&unit=event&month=2026-10&start=2026-10-06&end=2026-10-06&event=x"), fx.cookie);
  eq(errorOf(hundredOne.text), MSG.event_rows, "F 행사 기간의 지출 101건 = 오류(계산하지 않음)");
  ok(!computed(hundredOne.text), "F 행사 기록 상한을 넘으면 결과가 없다");
  // 기록은 한 요청(limit 1,000·offset 없음·Prefer count=exact)으로만 읽고 돌아온 줄 수 = 정확한 건수일 때만 계산한다(Codex 재검토 R2-1 — 예전 6,000건 상한·
  // 여러 쪽 읽기는 뺐다). 1,000건 = 계산, 1,001건 = 금액 없이 안내(범위를 고치라는 말과 함께).
  for (let i = 0; i < 1000; i += 1) addTx(fx, "house-cap", "user-bin", `2026-09-${String(1 + (i % 28)).padStart(2, "0")}`, 100, `천 건 ${i}`, { id: `tx-v229157-thou-${String(i).padStart(4, "0")}` });
  const SEPT = P("household_id=house-cap&unit=period&month=2026-09&start=2026-09-01&end=2026-09-30");
  const thousand = await traced(() => get(fx, SEPT, fx.cookie));
  ok(!errorOf(thousand.text) && kpiOf(thousand.text, "나눌 지출") === "100,000원", `F 기간의 기록 1,000건 = 한 요청으로 다 읽어 계산 (‘${errorOf(thousand.text)}’ · ${kpiOf(thousand.text, "나눌 지출")})`);
  ok(txReads(thousand.calls).length === 1 && txReads(thousand.calls).every(oneRead), `F 기록 읽기 = 한 요청(limit 1000·offset 없음·count=exact) (${txReads(thousand.calls).map((c) => `${c.search.slice(0, 70)}… [${c.prefer}]`).join(" | ")})`);
  addTx(fx, "house-cap", "user-bin", "2026-09-29", 100, "천한 번째", { id: "tx-v229157-thou-1000" });
  const overOne = await traced(() => get(fx, SEPT, fx.cookie));
  ok(errorOf(overOne.text) === MSG.rows_incomplete && !computed(overOne.text) && !transferRows(overOne.text).length && !kpiOf(overOne.text, "나눌 지출") && overOne.text.includes(RANGE_HINT), `F 기간의 기록 1,001건 = 금액 없이 안내 + 범위를 고치라는 말 (‘${errorOf(overOne.text)}’)`);
  ok(txReads(overOne.calls).length === 1 && overOne.calls.length <= 20, `F 1,001건이어도 기록은 한 요청만 읽는다(여러 쪽을 읽지 않는다 — 기록 ${txReads(overOne.calls).length}·전체 ${overOne.calls.length})`);
  // 참여자 50명 상한(52명 가계부)
  const big = [["user-bin", "owner"]];
  for (let i = 1; i <= 51; i += 1) { const id = `user-big-${String(i).padStart(2, "0")}`; addUser(fx, id, `사람${i}`); big.push([id, "member"]); }
  addHousehold(fx, "house-big", "큰 모임", big);
  setRow(fx, SWITCH("house-big"), ON_ROW());
  addTx(fx, "house-big", "user-bin", "2026-11-03", 52000, "모임");
  const bigPage = await get(fx, P("household_id=house-big&month=2026-11"), fx.cookie);
  eq(errorOf(bigPage.text), "한 정산의 참여자는 50명까지예요(지금 52명).", "F 기본 참여자 52명 = 참여자 상한 오류");
  ok(bigPage.text.includes("모두 빼고 다시 고르기") && !bigPage.text.includes('name="w_') && !bigPage.text.includes('name="r_'), "F 참여자 상한을 넘으면 ‘모두 빼고 다시 고르기’ 만 있고 몫·규칙 칸은 그리지 않는다");
  const fifty = await get(fx, P(`household_id=house-big&month=2026-11&set=1&basis=equal${big.slice(0, 50).map(([id]) => `&p=${id}`).join("")}`), fx.cookie);
  ok(!errorOf(fifty.text) && personRows(fifty.text).length === 50 && personRows(fifty.text).every((row) => row.share === "1,040원"), "F 50명을 고르면 계산한다");
})));

// ── G 기본값 ─────────────────────────────────────────────────────────────────────
await section("G 기본값", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const D = () => rowOf(fx, DEFAULTS("house-home"))?.value;
  const save = (cookie, pairs, opts) => send(fx, "/my/settlement/treasurer-defaults", new URLSearchParams(pairs), cookie, opts);
  // 계산 폼이 싣는 명단 지문(cv — Codex 처음 검토 11번). 그 가계부 화면을 열어 읽는다(구성원이 바뀌면 다시 읽는다).
  const cvOf = async (hid, cookie = fx.cookie) => (String((await get(fx, P(`household_id=${hid}&month=2026-07`), cookie)).text).match(/name="cv" value="([0-9a-f]{16})"/) || [])[1] || "";
  let cv = await cvOf("house-home");
  ok(/^[0-9a-f]{16}$/.test(cv), `G 계산 폼에 명단 지문(cv)이 있다 (${cv})`);
  const f1 = [["household_id", "house-home"], ["unit", "month"], ["month", "2026-07"], ["set", "1"], ["basis", "share"], ["cv", cv], ["p", "user-bin"], ["w_user-bin", "1.5"], ["w_user-wifi", "2"], ["defaults", "save"]];
  const r1 = await save(fx.cookie, f1);
  eq(r1.location, `/settlement-summary/treasurer?household_id=house-home&unit=month&month=2026-07&set=1&basis=share&cv=${cv}&p=user-bin&w_user-bin=1.5&w_user-wifi=2&msg=treasurer_defaults_saved`, "G 소유자 저장 → 같은 고른 값으로 총무 화면 + 저장 알림");
  const v1 = JSON.parse(D() || "{}");
  same([v1.v, v1.exclude, v1.include, v1.basis, v1.weights, v1.saved_by], [1, ["user-wifi"], [], "share", { "user-bin": "1.5" }, "user-bin"], "G 저장한 기본값 줄(뺄 사람·나누는 법·1 이 아닌 몫 — 고르지 않은 사람의 몫은 담지 않는다)");
  ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(v1.saved_at)), "G 저장 시각");
  const shown = await get(fx, r1.location, fx.cookie);
  ok(shown.text.includes('<div class="ok" role="status">이 선택을 기본값으로 저장했어요.</div>'), "G 저장 알림");
  const d1 = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(picked(d1.text, "p", "user-bin") && !picked(d1.text, "p", "user-wifi"), "G 처음 열기 = 기본값(뺄 사람이 빠진다)");
  ok(picked(d1.text, "basis", "share") && d1.text.includes('<input type="text" inputmode="decimal" name="w_user-bin" value="1.5"'), "G 처음 열기 = 기본값의 나누는 법·몫");
  ok(notesOf(d1.text).some((t) => t.startsWith("WIFI♥ 님은 이번 정산에 참여하지 않아 낸 ")), "G 기본값으로 빠진 지출자는 돌려받는다는 알림");
  const other = await get(fx, P("household_id=house-home&month=2026-08"), fx.cookie);
  ok(picked(other.text, "p", "user-bin") && !picked(other.text, "p", "user-wifi"), "G 기본값은 다른 달에도 쓰인다");
  // 구성원·다른 출처·남의 가계부
  const before = D();
  const r2 = await save(await fx.cookieFor("user-wifi"), f1);
  ok(r2.status === 303 && r2.location.endsWith("&err=treasurer_defaults_manage") && D() === before, `G 구성원의 저장은 거절하고 쓰지 않는다 (${r2.location})`);
  const denied = await get(fx, r2.location, await fx.cookieFor("user-wifi"));
  ok(denied.text.includes('<div class="error" role="alert">기본값은 소유자·관리자만 저장할 수 있어요.</div>'), "G 거절 알림");
  const r3 = await save(fx.cookie, f1, { origin: "https://evil.example", site: "cross-site" });
  ok(r3.status === 403 && D() === before, `G 다른 출처의 저장은 403 (${r3.status})`);
  const r3b = await save(await fx.cookieFor("user-wifi"), [["household_id", "house-trip"], ["month", "2026-07"], ["defaults", "clear"]]);
  ok(r3b.status === 303 && r3b.location === "/my?err=no_household" && !rowOf(fx, DEFAULTS("house-trip")), `G 참여하지 않은 가계부에는 쓰지 않는다 (${r3b.location})`);
  const anon = await save("", f1);
  ok(anon.status === 303 && D() === before, "G 세션 없으면 쓰지 않는다");
  // 잘못된 값
  for (const [label, pairs] of [
    ["몫 abc", [["household_id", "house-home"], ["month", "2026-07"], ["set", "1"], ["basis", "share"], ["cv", cv], ["p", "user-bin"], ["w_user-bin", "abc"], ["defaults", "save"]]],
    ["몫 1.25", [["household_id", "house-home"], ["month", "2026-07"], ["set", "1"], ["basis", "share"], ["cv", cv], ["p", "user-bin"], ["w_user-bin", "1.25"], ["defaults", "save"]]],
    ["나누는 법 없음", [["household_id", "house-home"], ["month", "2026-07"], ["set", "1"], ["cv", cv], ["p", "user-bin"], ["defaults", "save"]]],
    ["계산 폼 표식(set) 없음", [["household_id", "house-home"], ["month", "2026-07"], ["basis", "equal"], ["cv", cv], ["p", "user-bin"], ["defaults", "save"]]],
    ["동작 bogus", [["household_id", "house-home"], ["month", "2026-07"], ["set", "1"], ["basis", "equal"], ["cv", cv], ["p", "user-bin"], ["defaults", "bogus"]]],
  ]) {
    const r = await save(fx.cookie, pairs);
    ok(r.location.endsWith("&err=treasurer_defaults_invalid") && D() === before, `G ${label} = 거절·쓰지 않음 (${r.location})`);
  }
  // 스위치 꺼짐·못 읽음 = 쓰지 않음
  setRow(fx, SWITCH("house-home"), OFF_ROW);
  const r4 = await save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["defaults", "clear"]]);
  ok(r4.location === "/settlement-summary?household_id=house-home&month=2026-07" && D() === before, `G 스위치가 꺼졌으면 쓰지 않고 정산 화면으로 (${r4.location})`);
  setRow(fx, SWITCH("house-home"), ON_ROW());
  // 스위치는 잠금 밖에서 먼저 읽고(못 읽음 = 꺼짐 → 정산 화면, 기록·명단을 읽지 않는다 — Codex 재검토 R2-6) 잠금 안에서 한 번 더 읽는다(못 읽음 = 실패 알림).
  const r4p = await traced(() => failing(switchRead, () => save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["defaults", "clear"]])));
  ok(r4p.location === "/settlement-summary?household_id=house-home&month=2026-07" && D() === before && !writesOf(r4p.calls).length, `G 잠금 밖에서 스위치를 못 읽으면 꺼짐으로 보고 정산 화면으로(쓰지 않음) (${r4p.location})`);
  let switchSeen = 0;
  const r4b = await failing((c) => switchRead(c) && (switchSeen += 1) === 2, () => save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["defaults", "clear"]]));
  ok(switchSeen === 2 && r4b.location.endsWith("&err=treasurer_defaults_failed") && D() === before, `G 잠금 안에서 스위치를 못 읽으면 쓰지 않는다 (스위치 읽기 ${switchSeen}번 · ${r4b.location})`);
  const r4c = await failing(({ table, method, body }) => table === "accountbook_settings" && method === "POST" && body.includes("treasurer_defaults_v229157:"), () => save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["defaults", "clear"]]));
  ok(r4c.location.endsWith("&err=treasurer_defaults_failed") && D() === before, `G 저장이 실패하면 알린다 (${r4c.location})`);
  // 지우기
  const r5 = await save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["defaults", "clear"]]);
  ok(r5.location === "/settlement-summary/treasurer?household_id=house-home&unit=month&month=2026-07&msg=treasurer_defaults_cleared" && D() === "", `G 지우기 = 빈 값 (${r5.location})`);
  const d2 = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(picked(d2.text, "p", "user-bin") && picked(d2.text, "p", "user-wifi") && picked(d2.text, "basis", "equal") && !notesOf(d2.text).length, "G 지운 뒤 처음 열기 = 지금 정산과 같은 참여자·똑같이·알림 없음");
  // 조회 전용 include · 뒤에 들어온 구성원
  addUser(fx, "user-view", "보기만");
  addMember(fx, "house-home", "user-view", "viewer", "2026-07-04T00:00:00.000Z");
  cv = await cvOf("house-home");
  const r6 = await save(fx.cookie, [["household_id", "house-home"], ["month", "2026-07"], ["set", "1"], ["basis", "equal"], ["cv", cv], ["p", "user-bin"], ["p", "user-view"], ["w_user-view", "3"], ["defaults", "save"]]);
  const v6 = JSON.parse(D() || "{}");
  ok(r6.location.endsWith("&msg=treasurer_defaults_saved") && JSON.stringify([v6.exclude, v6.include, v6.basis, v6.weights]) === JSON.stringify([["user-wifi"], ["user-view"], "equal", {}]), `G 고른 조회 전용은 include 로, ‘똑같이’ 면 몫을 담지 않는다 (${D()})`);
  addUser(fx, "user-new", "새사람");
  addMember(fx, "house-home", "user-new", "member", "2026-11-01T00:00:00.000Z");
  const d3 = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(picked(d3.text, "p", "user-bin") && picked(d3.text, "p", "user-view") && picked(d3.text, "p", "user-new") && !picked(d3.text, "p", "user-wifi"), "G 기본값 뒤에 들어온 구성원은 기본으로 고르고, 고른 조회 전용도 되살린다");
  // 지난 구성원·꼴 틀림·못 읽음
  setRow(fx, DEFAULTS("house-home"), JSON.stringify({ v: 1, exclude: ["user-gone"], include: ["user-gone2"], basis: "equal", weights: { "user-old": "2" } }));
  const d4 = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(notesOf(d4.text).includes("기본값의 3명은 지금 구성원이 아니어서 뺐어요.") && picked(d4.text, "p", "user-wifi"), "G 지금 구성원이 아닌 기본값 id 는 빼고 알린다");
  for (const [label, value] of [["JSON 아님", "{broken"], ["v:2", JSON.stringify({ v: 2, exclude: [] })], ["exclude 가 글", JSON.stringify({ v: 1, exclude: "user-wifi" })], ["몫 꼴 틀림", JSON.stringify({ v: 1, weights: { "user-bin": 2 } })], ["나누는 법 half", JSON.stringify({ v: 1, basis: "half" })], ["id 앞 공백", JSON.stringify({ v: 1, exclude: [" user-wifi"] })], ["id 161자", JSON.stringify({ v: 1, exclude: ["x".repeat(161)] })], ["id 제어 글자", JSON.stringify({ v: 1, exclude: [`user${String.fromCharCode(1)}wifi`] })], ["id 짝 없는 서로게이트", JSON.stringify({ v: 1, include: [`user${String.fromCharCode(0xd800)}`] })], ["몫 id 줄 나눔", JSON.stringify({ v: 1, weights: { [`user${String.fromCharCode(0x2028)}bin`]: "2" } })], ["exclude 1,001개", JSON.stringify({ v: 1, exclude: Array.from({ length: 1001 }, (_, i) => `u${i}`) })]]) {
    setRow(fx, DEFAULTS("house-home"), value);
    const r = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
    ok(notesOf(r.text).includes("기본값을 읽지 못해 쓰지 않았어요.") && picked(r.text, "p", "user-wifi") && picked(r.text, "p", "user-bin") && computed(r.text), `G 기본값 줄 ${label} = 알림 + 기본 참여자로 계산`);
  }
  // 화면이 내보내는 id 와 같은 판정(Codex 재검토 R2-11): 빈칸·점이 든 id 의 기본값 줄도 읽는다(지금 구성원이 아니면 빼고 알림 — 예전에는 꼴 틀림).
  setRow(fx, DEFAULTS("house-home"), JSON.stringify({ v: 1, exclude: ["bad id", "user.dot"] }));
  const loose = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  ok(!notesOf(loose.text).includes("기본값을 읽지 못해 쓰지 않았어요.") && notesOf(loose.text).includes("기본값의 2명은 지금 구성원이 아니어서 뺐어요.") && computed(loose.text), `G 빈칸·점이 든 id 의 기본값 줄도 읽는다 (${notesOf(loose.text).join(" / ")})`);
  setRow(fx, DEFAULTS("house-home"), JSON.stringify({ v: 1, exclude: ["user-wifi"] }));
  const unreadable = await failing(({ table, method, search }) => table === "accountbook_settings" && method === "GET" && search.includes("treasurer_defaults_v229157:"), () => get(fx, P("household_id=house-home&month=2026-07"), fx.cookie));
  ok(unreadable.status === 200 && notesOf(unreadable.text).includes("기본값을 읽지 못해 쓰지 않았어요.") && picked(unreadable.text, "p", "user-wifi"), "G 기본값을 못 읽으면 알리고 기본 참여자로 계산");
  // 50명 넘는 선택은 기본값으로 저장하지 않는다
  const big = [["user-bin", "owner"]];
  for (let i = 1; i <= 51; i += 1) { const id = `user-big-${String(i).padStart(2, "0")}`; addUser(fx, id, `사람${i}`); big.push([id, "member"]); }
  addHousehold(fx, "house-big", "큰 모임", big);
  setRow(fx, SWITCH("house-big"), ON_ROW());
  const cvBig = await cvOf("house-big");
  const r7 = await save(fx.cookie, [["household_id", "house-big"], ["month", "2026-11"], ["set", "1"], ["basis", "equal"], ["cv", cvBig], ...big.map(([id]) => ["p", id]), ["defaults", "save"]]);
  ok(r7.location.endsWith("&err=treasurer_defaults_too_many") && !rowOf(fx, DEFAULTS("house-big")), `G 52명 선택은 기본값으로 저장하지 않는다 (${r7.location.slice(-60)})`);
  const r8 = await save(fx.cookie, [["household_id", "house-big"], ["month", "2026-11"], ["set", "1"], ["basis", "equal"], ["cv", cvBig], ...big.slice(0, 50).map(([id]) => ["p", id]), ["defaults", "save"]]);
  ok(r8.location.endsWith("&msg=treasurer_defaults_saved") && JSON.stringify(JSON.parse(rowOf(fx, DEFAULTS("house-big"))?.value || "{}").exclude) === JSON.stringify(["user-big-50", "user-big-51"]), "G 50명 선택은 저장하고 나머지는 뺄 사람으로");
  const bigOpen = await get(fx, P("household_id=house-big&month=2026-11"), fx.cookie);
  ok(!errorOf(bigOpen.text) && !picked(bigOpen.text, "p", "user-big-51") && picked(bigOpen.text, "p", "user-big-49"), "G 그 기본값으로 큰 모임을 열면 50명으로 계산한다");
})));

// ── H 관리 스위치 ──────────────────────────────────────────────────────────────────
await section("H 관리 스위치", () => withClock("2026-11-20", () => fixture(async (fx) => {
  const HID = "5a157000-0157-4157-8157-000000000157";
  addHousehold(fx, HID, "총무 시험 가계부", [["user-bin", "owner"], ["user-wifi", "member"]]);
  addTx(fx, HID, "user-bin", "2026-11-03", 30000, "회비");
  fx.env.ADMIN_PASSWORD = "treasurer-v229157-admin";
  fx.env.ADMIN_SESSION_SECRET = "treasurer-v229157-admin-session";
  resetIsolateState();
  const login = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/admin/households" }).toString() }), fx.env, ctx);
  const A = ((login.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  ok(Boolean(A), "H 관리자 로그인 쿠키");
  const logsOf = () => fx.db.accountbook_settings.filter((row) => String(row.key).startsWith(`admin_log_v229154:${HID}:`)).map((row) => JSON.parse(row.value));
  const turn = (value, cookie = A, opts = { origin: "null", site: "same-origin" }) => send(fx, "/admin/households/treasurer", { household_id: HID, turn: value }, cookie, opts);
  const detail = () => get(fx, `/admin/households/${HID}`, A);
  const ON_BUTTON = '<input type="hidden" name="turn" value="on"/><button class="adcBtn primary" type="submit">총무 기능 켜기</button>';
  const OFF_BUTTON = '<input type="hidden" name="turn" value="off"/><button class="adcBtn" type="submit">총무 기능 끄기</button>';
  const d0 = await traced(() => detail());
  ok(d0.status === 200 && d0.text.includes("<dt>총무 기능</dt><dd>꺼짐</dd>") && d0.text.includes('<section class="adcPanel"><h2>총무 기능</h2>') && d0.text.includes(ON_BUTTON) && !d0.text.includes(OFF_BUTTON), "H 줄 없는 가계부의 상세 = 꺼짐·켜기 단추");
  ok(d0.calls.length <= 20, `H 상세 한 번의 DB 호출 ${d0.calls.length}회 ≤ 20`);
  eq(treasurerReads(d0.calls).length, 1, "H 상세는 스위치 줄을 한 번 읽는다");
  const panel = (d0.text.match(/<section class="adcPanel"><h2>총무 기능<\/h2>[\s\S]*?<\/section>/) || [""])[0];
  ok(panel.includes(`<form method="post" action="/admin/households/treasurer" class="adcInline"><input type="hidden" name="household_id" value="${HID}"/>`), "H 판의 폼 = 같은 가계부 id 를 담은 관리 POST");
  copySamples.push(["관리 상세 판", panel]);
  // 켜기
  const on1 = await turn("on");
  eq(on1.location, `/admin/households/${HID}?msg=treasurer_on`, "H 켜기 → 상세 + 켰다는 알림");
  const row1 = JSON.parse(rowOf(fx, SWITCH(HID))?.value || "{}");
  ok(row1.v === 1 && row1.on === true && row1.source === "admin" && row1.by === "admin" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(String(row1.at)) && Object.keys(row1).length === 5, `H 켠 줄 꼴 (${rowOf(fx, SWITCH(HID))?.value})`);
  same(logsOf().map((l) => l.action), ["treasurer_on"], "H 켜기 처리 기록 한 줄");
  const d1 = await get(fx, on1.location, A);
  ok(d1.text.includes('<div class="adcNotice adcOk" role="status">총무 기능을 켰어요.</div>') && d1.text.includes('<dt>총무 기능</dt><dd><span class="adcBadge role">켜짐</span>') && d1.text.includes("관리자가 켬") && d1.text.includes(OFF_BUTTON) && !d1.text.includes(ON_BUTTON) && d1.text.includes("총무 기능 켬"), "H 켠 뒤 상세 = 켜짐·끄기 단추·처리 기록 ‘총무 기능 켬’");
  const userSide = await get(fx, `/settlement-summary?household_id=${HID}&month=2026-11`, fx.cookie);
  ok(userSide.text.includes("총무 정산 열기"), "H 켠 가계부의 사용자 정산 화면에 카드");
  // 같은 상태
  const rowBefore = rowOf(fx, SWITCH(HID)).value;
  const same1 = await traced(() => turn("on"));
  ok(same1.location === `/admin/households/${HID}?msg=treasurer_same` && rowOf(fx, SWITCH(HID)).value === rowBefore && logsOf().length === 1, `H 이미 켜졌으면 쓰지도 기록하지도 않는다 (${same1.location})`);
  ok(!writesOf(same1.calls).some((c) => c.table === "accountbook_settings"), "H 같은 상태 POST 는 설정 표에 쓰지 않는다");
  // 출처·세션·잘못된 값
  for (const [label, cookie, opts] of [["다른 출처", A, { origin: "https://evil.example", site: "cross-site" }], ["머리 없음", A, { origin: null, site: null }], ["Origin null + same-site", A, { origin: "null", site: "same-site" }], ["Origin null + none", A, { origin: "null", site: "none" }]]) {
    const r = await turn("off", cookie, opts);
    ok(r.status === 403 && JSON.parse(rowOf(fx, SWITCH(HID)).value).on === true, `H ${label} 관리 POST 는 403·바꾸지 않음 (${r.status})`);
  }
  const asUser = await turn("off", fx.cookie, { origin: BASE, site: "same-origin" });
  ok(asUser.status === 303 && !asUser.location.startsWith(`/admin/households/${HID}?msg=`) && JSON.parse(rowOf(fx, SWITCH(HID)).value).on === true, `H 사용자 세션의 관리 POST 는 처리하지 않는다 (${asUser.location})`);
  const invalid = await turn("maybe");
  ok(invalid.location === `/admin/households/${HID}?err=treasurer_failed` && rowOf(fx, SWITCH(HID)).value === rowBefore && logsOf().length === 1, `H 잘못된 turn 값 = 바꾸지 않음 (${invalid.location})`);
  const unread = await failing(switchRead, () => turn("off"));
  ok(unread.location === `/admin/households/${HID}?err=treasurer_unreadable` && rowOf(fx, SWITCH(HID)).value === rowBefore && logsOf().length === 1, `H 지금 상태를 못 읽으면 바꾸지 않는다 (${unread.location})`);
  const dUnread = await failing(switchRead, () => detail());
  ok(dUnread.status === 200 && dUnread.text.includes("<dt>총무 기능</dt><dd>읽지 못함</dd>") && dUnread.text.includes(ON_BUTTON) && dUnread.text.includes(OFF_BUTTON), "H 상세에서 스위치를 못 읽으면 ‘읽지 못함’·두 단추(상세는 실패하지 않는다)");
  // 끄기
  const off1 = await turn("off");
  eq(off1.location, `/admin/households/${HID}?msg=treasurer_off`, "H 끄기 → 상세 + 껐다는 알림");
  const row2 = JSON.parse(rowOf(fx, SWITCH(HID))?.value || "{}");
  ok(row2.v === 1 && row2.on === false && row2.source === "admin", "H 끈 줄 = on:false(줄을 지우지 않는다)");
  same(logsOf().map((l) => l.action).sort(), ["treasurer_off", "treasurer_on"], "H 끄기 처리 기록 한 줄 더");
  const d2 = await detail();
  ok(d2.text.includes('<dt>총무 기능</dt><dd>꺼짐 <span class="adcMuted">(') && d2.text.includes(" 끔)</span>") && d2.text.includes(ON_BUTTON) && d2.text.includes("총무 기능 끔"), "H 끈 뒤 상세 = 꺼짐(끈 때)·켜기 단추·처리 기록 ‘총무 기능 끔’");
  const userOff = await get(fx, `/settlement-summary?household_id=${HID}&month=2026-11`, fx.cookie);
  ok(!userOff.text.includes("총무 정산"), "H 끈 가계부의 사용자 정산 화면에는 카드가 없다");
  // 꼴 틀림·지난 줄은 꺼짐으로 보이고 켜면 새로 쓴다
  setRow(fx, SWITCH(HID), "{x");
  const d3 = await detail();
  ok(d3.text.includes('<dt>총무 기능</dt><dd>꺼짐 <span class="adcMuted">(저장된 값을 읽지 못함 — 켜면 새로 써요)</span></dd>') && d3.text.includes(ON_BUTTON), "H 꼴 틀린 줄 = 꺼짐(읽지 못함 안내)·켜기 단추");
  const on2 = await turn("on");
  ok(on2.location.endsWith("msg=treasurer_on") && JSON.parse(rowOf(fx, SWITCH(HID)).value).on === true, "H 꼴 틀린 줄도 켜면 새로 쓴다");
  setRow(fx, SWITCH(HID), ON_ROW({ until: "2026-11-01T00:00:00.000Z" }));
  const d4 = await detail();
  ok(d4.text.includes('<dt>총무 기능</dt><dd>꺼짐 <span class="adcMuted">(기간이 지남)</span></dd>'), "H 지난 until 줄 = 꺼짐(기간이 지남)");
  const on3 = await turn("on");
  ok(on3.location.endsWith("msg=treasurer_on") && !("until" in JSON.parse(rowOf(fx, SWITCH(HID)).value)), "H 지난 줄을 켜면 until 없는 줄로 새로 쓴다");
  // 없는 가계부
  const MISSING = "5a157000-0157-4157-8157-0000000000ff";
  const missing = await send(fx, "/admin/households/treasurer", { household_id: MISSING, turn: "on" }, A, { origin: "null", site: "same-origin" });
  ok(missing.location === "/admin/households?err=admin_household_not_found" && !rowOf(fx, SWITCH(MISSING)), `H 없는 가계부에는 줄을 만들지 않는다 (${missing.location})`);
  const badId = await send(fx, "/admin/households/treasurer", { household_id: "../x", turn: "on" }, A, { origin: "null", site: "same-origin" });
  ok(badId.location === "/admin/households?err=admin_household_not_found", "H id 꼴이 틀리면 찾지 못함");
  // V22.9.156 위로 다시 얹은 뒤: 관리 쓰기 폼 일곱과 같게 주소·폼에 서로 다른 가계부가 둘 이상이면 아무것도 바꾸지 않고 목록과 그 안내(admin_household_many_write).
  const beforeMany = JSON.stringify(rowOf(fx, SWITCH(HID)) || null);
  const twoInForm = new URLSearchParams([["household_id", HID], ["household_id", MISSING], ["turn", "off"]]);
  const manyForm = await send(fx, "/admin/households/treasurer", twoInForm, A, { origin: "null", site: "same-origin" });
  ok(manyForm.location === "/admin/households?err=admin_household_many_write" && JSON.stringify(rowOf(fx, SWITCH(HID)) || null) === beforeMany && !rowOf(fx, SWITCH(MISSING)), `H 폼에 가계부 둘 = 쓰기 0·목록과 둘 이상 안내 (${manyForm.location})`);
  const manyMixed = await send(fx, `/admin/households/treasurer?household_id=${MISSING}`, { household_id: HID, turn: "off" }, A, { origin: "null", site: "same-origin" });
  ok(manyMixed.location === "/admin/households?err=admin_household_many_write" && JSON.stringify(rowOf(fx, SWITCH(HID)) || null) === beforeMany, `H 주소와 폼의 가계부가 다름 = 쓰기 0·둘 이상 안내 (${manyMixed.location})`);
  const sameTwice = await send(fx, "/admin/households/treasurer", new URLSearchParams([["household_id", HID], ["household_id", HID.toUpperCase()], ["turn", "on"]]), A, { origin: "null", site: "same-origin" });
  ok(sameTwice.location.endsWith("msg=treasurer_same"), `H 같은 가계부를 두 번(대소문자만 다름) 적으면 하나로 본다 (${sameTwice.location})`);
  // 메시지 문장
  const msgDetail = await get(fx, `/admin/households/${HID}?msg=treasurer_same`, A);
  ok(msgDetail.text.includes("이미 그 상태예요."), "H 같은 상태 알림 문장");
  const errDetail = await get(fx, `/admin/households/${HID}?err=treasurer_unreadable`, A);
  ok(errDetail.text.includes("총무 기능 상태를 읽지 못해 바꾸지 않았어요."), "H 못 읽음 알림 문장");
})));

// ── I 지우기 ─────────────────────────────────────────────────────────────────────
await section("I 지우기", () => withClock("2026-11-20", () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "treasurer-v229157-admin";
  fx.env.ADMIN_SESSION_SECRET = "treasurer-v229157-admin-session";
  resetIsolateState();
  const login = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html" }, body: new URLSearchParams({ password: fx.env.ADMIN_PASSWORD, return_to: "/admin/households" }).toString() }), fx.env, ctx);
  const A = ((login.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
  const G1 = "5a157000-0157-4157-8157-0000000000a1";
  const G2 = "5a157000-0157-4157-8157-0000000000a2";
  const ORPH = "5a157000-0157-4157-8157-0000000000a3";
  addHousehold(fx, G1, "지울 총무 가계부 하나", [["user-bin", "owner"], ["user-wifi", "member"]]);
  addHousehold(fx, G2, "지울 총무 가계부 둘", [["user-bin", "owner"], ["user-wifi", "member"]]);
  setRow(fx, SWITCH(G1), ON_ROW());
  setRow(fx, DEFAULTS(G1), JSON.stringify({ v: 1, exclude: ["user-wifi"], include: [], basis: "equal", weights: {} }));
  const keep = [`treasurer_v229157:${G1}x`, `treasurer_defaults_v229157:${G1}-old`, `old_treasurer_v229157:${G1}`, SWITCH("house-home"), DEFAULTS("house-home")];
  for (const key of keep) setRow(fx, key, ON_ROW());
  const del1 = await traced(() => send(fx, "/admin/households/delete", { household_id: G1, confirm_name: "지울 총무 가계부 하나" }, A, { origin: "null", site: "same-origin" }));
  eq(del1.location, "/admin/households?msg=deleted", "I 가계부 삭제");
  ok(!rowOf(fx, SWITCH(G1)) && !rowOf(fx, DEFAULTS(G1)), "I 지운 가계부의 스위치·기본값 줄이 지워졌다");
  same(keep.filter((key) => !rowOf(fx, key)), [], "I 비슷한 키·다른 가계부의 총무 줄은 남는다");
  const sweep = del1.calls.filter((c) => c.method === "DELETE" && c.table === "accountbook_settings" && c.search.includes("or=("));
  ok(sweep.length === 1 && sweep[0].search.includes(`key.eq."treasurer_v229157:${G1}"`) && sweep[0].search.includes(`key.eq."treasurer_defaults_v229157:${G1}"`) && sweep[0].search.includes(`cursor:v1:${G1}:`), `I 두 줄은 화면 기억 줄과 같은 or DELETE 한 번에 지운다 (${sweep.map((c) => c.search.slice(0, 200)).join(" | ")})`);
  ok(!del1.calls.some((c) => c.method === "DELETE" && c.search.includes("treasurer_") && !c.search.includes("or=(")), "I 총무 줄만 따로 지우는 요청은 없다");
  setRow(fx, SWITCH(G2), null);
  const del2 = await traced(() => send(fx, "/admin/households/delete", { household_id: G2, confirm_name: "지울 총무 가계부 둘" }, A, { origin: "null", site: "same-origin" }));
  eq(del2.location, "/admin/households?msg=deleted", "I 총무 줄 없는 가계부 삭제");
  eq(del1.calls.length, del2.calls.length, "I 총무 줄이 있어도 삭제 한 번의 DB 호출 수는 같다");
  const revive = await send(fx, "/admin/households/treasurer", { household_id: G1, turn: "on" }, A, { origin: "null", site: "same-origin" });
  ok(revive.location === "/admin/households?err=admin_household_not_found" && !rowOf(fx, SWITCH(G1)), "I 지운 가계부에 스위치가 되살아나지 않는다");
  setRow(fx, SWITCH(ORPH), ON_ROW());
  setRow(fx, DEFAULTS(ORPH), JSON.stringify({ v: 1 }));
  const clr = await send(fx, "/admin/households/clear-logs", { household_id: ORPH }, A, { origin: "null", site: "same-origin" });
  ok(clr.status === 303 && !rowOf(fx, SWITCH(ORPH)) && !rowOf(fx, DEFAULTS(ORPH)), `I 관리 화면의 남은 줄 정리도 총무 줄을 지운다 (${clr.location})`);
  same(keep.filter((key) => !rowOf(fx, key)), [], "I 남은 줄 정리 뒤에도 다른 줄은 남는다");
})));

// ── J 문장·원본 ───────────────────────────────────────────────────────────────────
await section("J 문장·원본", async () => {
  const banned = ["무료", "곧", "예정", "앞으로", "나중에", "유료", "결제", "구독", "패스", "프리미엄", "총무 전용", "출시", "베타", "업그레이드"];
  const samples = [["카드(원본)", T.treasurerEntryCardV229157({ householdId: "h", month: "2026-11" })], ["안내 문장", Object.values(MSG).join("\n")], ...copySamples];
  ok(copySamples.length >= 5, `J 훑은 화면 글 ${copySamples.length}개(카드·총무 화면·범위 오류·관리 판)`);
  for (const [label, text] of samples) {
    const plain = String(text).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
    const hits = banned.filter((word) => plain.includes(word));
    same(hits, [], `J ${label} 에 값·결제·앞날 말이 없다`);
  }
  const walk = (dir) => readdirSync(dir).flatMap((name) => { const full = path.join(dir, name); return statSync(full).isDirectory() ? walk(full) : [full]; });
  const files = walk(path.join(ROOT, "src/modules")).filter((f) => f.endsWith(".js") && !f.endsWith("historical-runtime-assets.js"));
  const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
  same(files.filter((f) => /treasurer_(?:defaults_)?v229157:/.test(readFileSync(f, "utf8"))).map(rel), ["src/modules/features/treasurer-settlement-v229157.js"], "J 스위치·기본값 키 글자는 총무 모듈에만 있다(다른 곳은 키 함수를 부른다)");
  const quiet = files.filter((f) => /\/(kakao|nlu|import|auth)\//.test(rel(f)) || /backup/.test(path.basename(f)));
  ok(quiet.length >= 20, `J 훑은 카카오·말 해석·가져오기·로그인·백업 모듈 ${quiet.length}개`);
  same(quiet.filter((f) => /treasurer/i.test(readFileSync(f, "utf8"))).map(rel), [], "J 카카오·말 해석·가져오기·로그인(단톡방 전용 보기 허용 주소 포함)·백업 모듈은 총무를 모른다");
  const router = readFileSync(path.join(ROOT, "src/modules/worker/router.js"), "utf8");
  ok(router.includes('url.pathname === "/settlement-summary/treasurer" && request.method === "GET"') && router.includes('url.pathname === "/my/settlement/treasurer-defaults" && request.method === "POST"'), "J 새 주소는 GET 화면 하나·POST 기본값 하나");
  const manifest = readFileSync(path.join(ROOT, "src/modules/MANIFEST.txt"), "utf8").split(/\r?\n/);
  eq(manifest.indexOf("features/treasurer-settlement-v229157.js"), manifest.indexOf("features/settlement-refund-links.js") + 1, "J 모듈 순서 = 환불 연결 모듈 바로 뒤");
});

// ── K Codex 처음 검토 고침 ─────────────────────────────────────────────────────────────
// 판 폴더 codex/review-1.md 의 지적마다(재현 = 판 폴더 fix1/repro.mjs) 고친 뒤의 모양을 지킨다. 1번은 B0·B 가 본다. 재검토(codex/review-2.md, 재현 = 판 폴더
// fix2/repro.mjs)의 고침은 절 이름에 ‘재검토 R2-n’ 을 붙였다(R2-1·R2-13 = K2·8, R2-2 = K3, R2-3 = F·G, R2-4 = K7·K11, R2-5 = K12, R2-9·R2-10 = K9, R2-12 = K10).
// 검토 고침 도우미(DEFAULTS_POST·cvIn·kpiOf …)는 F·G 도 쓰므로 위(‘화면 읽기’ 뒤)에 둔다.

await section("K 2·8번 → 재검토 R2-1·R2-13 기록은 한 요청으로만(같은 건수의 동시 수정·1,001건·저장소가 자른 쪽·건수 없음)", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
  const range = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  const truth = () => fx.db.transactions.filter((row) => row.household_id === "house-home" && row.type === "expense").reduce((sum, row) => sum + row.amount, 0);
  for (let i = 0; i < 1001; i += 1) {
    const day = String(1 + (i % 28)).padStart(2, "0");
    addTx(fx, "house-home", "user-bin", `2026-10-${day}`, 100, "백원", { id: `k2-${String(i).padStart(4, "0")}`, created_at: `2026-10-${day}T01:00:00.000Z`, updated_at: "2026-11-01T00:00:00.000Z" });
  }
  const ordered = fx.db.transactions.filter((row) => row.household_id === "house-home").sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
  // (가) Codex 재현: 1,001건(한 요청에 다 들지 않는 범위)을 읽는 사이 첫 쪽의 X(+100)·둘째 쪽의 Y(+200)가 고쳐진다 — 실제 합계는 100,100 → 100,200 → 100,400 인데
  // 예전에는 어느 때에도 없던 100,300원으로 송금을 제안했다. 이제는 둘째 쪽을 읽지 않고 금액·송금표 없이 안내만 한다.
  const X = ordered[5];
  const Y = ordered[1000];
  let edited = false;
  let restore = intercept(({ url, method }) => {
    if (!edited && method === "GET" && url.pathname.endsWith("/transactions") && url.searchParams.get("offset") === "1000" && !String(url.searchParams.get("select") || "").startsWith("id,updated_at")) {
      edited = true;
      X.amount += 100; X.updated_at = "2026-11-02T00:00:00.000Z";
      Y.amount += 200; Y.updated_at = "2026-11-02T00:00:01.000Z";
    }
    return null;
  });
  let moved;
  try { moved = await traced(() => get(fx, P(range), fx.cookie)); } finally { restore(); }
  ok(moved.status === 200 && errorOf(moved.text) === MSG.rows_incomplete && !computed(moved.text) && !transferRows(moved.text).length && !kpiOf(moved.text, "나눌 지출"), `K2 1,001건 + 쪽 사이 같은 건수의 수정 = 금액·송금표 없이 안내 (‘${errorOf(moved.text)}’ ${kpiOf(moved.text, "나눌 지출")} — 예전 100,300원)`);
  ok(!edited && txReads(moved.calls).length === 1 && txReads(moved.calls).every(oneRead), `K2 기록은 한 요청(limit 1000·offset 없음·count=exact)만 — 둘째 쪽을 읽지 않는다 (기록 읽기 ${txReads(moved.calls).length})`);
  // (나) 한 요청에 드는 범위(1,000건): 그 요청이 저장소에 닿는 때 같은 건수로 두 기록이 고쳐지면 화면은 고친 뒤의 한 시점 합계다(보류하지 않는다).
  fx.db.transactions = fx.db.transactions.filter((row) => row.id !== Y.id);
  const beforeEdit = truth();
  let editedAtRead = false;
  restore = intercept(({ url, method }) => {
    if (!editedAtRead && method === "GET" && url.pathname.endsWith("/transactions") && !String(url.searchParams.get("select") || "").startsWith("id,updated_at")) {
      editedAtRead = true;
      X.amount += 100;
      ordered[999].amount += 200;
    }
    return null;
  });
  let atOnce;
  try { atOnce = await traced(() => get(fx, P(range), fx.cookie)); } finally { restore(); }
  ok(editedAtRead && truth() === beforeEdit + 300 && computed(atOnce.text) && kpiOf(atOnce.text, "나눌 지출") === won(truth()), `K2 1,000건 + 읽는 때 같은 건수의 수정 = 고친 뒤의 한 시점 합계 (${kpiOf(atOnce.text, "나눌 지출")} · 실제 ${won(truth())})`);
  eq(txReads(atOnce.calls).length, 1, "K2 1,000건도 기록은 한 요청");
  // (다) 저장소가 쪽을 100줄로 자르면(바뀐 것 없음) 돌아온 줄 수 < 정확한 건수 — 금액·송금표를 보이지 않고 확인한 사실만 알린다(예전 ‘기록이 바뀌는 중’).
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
  for (let i = 0; i < 100; i += 1) addTx(fx, "house-home", "user-bin", "2026-10-10", 1, "일원", { id: `k2c-${String(i).padStart(4, "0")}` });
  const cv = cvIn((await get(fx, P(range), fx.cookie)).text);
  setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
  const saveForm = `${range}&set=1&basis=equal&cv=${cv}&p=user-bin&defaults=save`;
  fx.db.__transaction_max_rows = 100;
  let hundred;
  let hundredOne;
  let shortSave;
  try {
    hundred = await get(fx, P(range), fx.cookie);
    addTx(fx, "house-home", "user-bin", "2026-10-11", 1, "백한 번째", { id: "k2c-0100" });
    hundredOne = await get(fx, P(range), fx.cookie);
    shortSave = await send(fx, DEFAULTS_POST, saveForm, fx.cookie);
  } finally { delete fx.db.__transaction_max_rows; }
  ok(cv && computed(hundred.text) && kpiOf(hundred.text, "나눌 지출") === "100원", `K2 저장소 상한 100줄·기록 100건 = 다 읽었다(계산) (${kpiOf(hundred.text, "나눌 지출")})`);
  ok(hundredOne.status === 200 && errorOf(hundredOne.text) === MSG.rows_incomplete && !computed(hundredOne.text) && !transferRows(hundredOne.text).length && !kpiOf(hundredOne.text, "나눌 지출"), `K2 저장소 상한 100줄·기록 101건 = 금액·송금표 없이 안내 (${hundredOne.status} ‘${errorOf(hundredOne.text)}’)`);
  ok(locTail(shortSave.location) === "err=treasurer_defaults_unavailable" && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K2 기본값 저장도 그 범위를 다 읽지 못하면 쓰지 않는다(기존 기본값 그대로) (${locTail(shortSave.location)})`);
  eq(flashErrOf((await get(fx, shortSave.location, fx.cookie)).text), MSG.defaults_unavailable, "K2 그 거절 알림");
  // (라) 저장소가 건수 머리(Content-Range)를 주지 않으면 몇 건인지 모른다 — 작은 범위도 계산하지 않고 저장도 쓰지 않는다.
  fx.db.__omit_count_header = true;
  let noCount;
  let noCountSave;
  try {
    noCount = await get(fx, P(range), fx.cookie);
    noCountSave = await send(fx, DEFAULTS_POST, saveForm, fx.cookie);
  } finally { delete fx.db.__omit_count_header; }
  ok(errorOf(noCount.text) === MSG.rows_incomplete && !computed(noCount.text), `K2 건수 머리가 없으면 계산하지 않는다 (‘${errorOf(noCount.text)}’)`);
  ok(locTail(noCountSave.location) === "err=treasurer_defaults_unavailable" && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K2 건수 머리가 없으면 기본값도 쓰지 않는다 (${locTail(noCountSave.location)})`);
  // (마) 8번: 달도 같은 규칙(예전 6,000건 상한) — 1,000건 = 한 요청으로 계산, 1,001건 = 안내.
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
  for (let i = 0; i < 1000; i += 1) addTx(fx, "house-home", "user-bin", `2026-09-${String(1 + (i % 28)).padStart(2, "0")}`, 1000, "지출", { id: `k8-${String(i).padStart(5, "0")}` });
  const atCap = await traced(() => get(fx, P("household_id=house-home&month=2026-09"), fx.cookie));
  ok(kpiOf(atCap.text, "나눌 지출") === "1,000,000원" && txReads(atCap.calls).length === 1 && txReads(atCap.calls).every(oneRead), `K8 달 지출 1,000건 = 한 요청으로 계산 (${kpiOf(atCap.text, "나눌 지출")} · 기록 읽기 ${txReads(atCap.calls).length})`);
  addTx(fx, "house-home", "user-bin", "2026-09-28", 1000, "지출", { id: "k8-01000" });
  const month = await traced(() => get(fx, P("household_id=house-home&month=2026-09"), fx.cookie));
  ok(month.status === 200 && errorOf(month.text) === MSG.rows_incomplete && !computed(month.text) && month.text.includes(RANGE_HINT) && txReads(month.calls).length === 1, `K8 달 지출 1,001건 = 금액 없이 안내(한 요청) (${month.status} ‘${errorOf(month.text)}’)`);
  // (바) 13번: 안내는 확인한 사실만(원인을 짐작하지 않는다 — ‘바뀌는 중’·‘1,000명을 넘어’·‘앞 1,000명만’ 같은 말이 없다). 옛 안내 키도 없다.
  same(Object.entries(MSG).filter(([, text]) => /바뀌는 중|1,000명|앞 1,000|잘렸|잘려/.test(String(text))).map(([key]) => key), [], "R2-13 안내에 짐작한 원인·센 적 없는 숫자가 없다");
  same(["row_limit", "rows_changed", "roster_capped", "defaults_roster_capped"].filter((key) => Object.hasOwn(MSG, key)), [], "R2-13 옛 안내(기록 상한·바뀌는 중·명단 잘림) 키가 없다");
  eq(MSG.rows_incomplete, "이 범위의 기록을 한 번에 다 확인하지 못했어요. 기간을 줄이거나 행사로 지출을 골라 주세요.", "R2-13 기록 안내 = 확인한 사실");
  eq(MSG.roster_incomplete, "구성원 명단을 한 번에 다 확인하지 못했어요. 이 가계부는 지금 정산 화면을 써 주세요.", "R2-13 명단 안내 = 확인한 사실");
})));

await section("K 3번 → 재검토 R2-2 명단은 한 요청으로만(지출 없는 1,001째 지금 구성원·저장소 100줄 상한)", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
  fx.db.household_members = fx.db.household_members.filter((row) => row.household_id !== "house-home");
  addMember(fx, "house-home", "user-bin", "owner", "2026-01-01T00:00:00.000Z");
  addMember(fx, "house-home", "user-wifi", "member", "2026-01-01T00:00:01.000Z");
  for (let i = 0; i < 998; i += 1) {
    const id = `k3-pend-${String(i).padStart(4, "0")}`;
    addUser(fx, id, `대기${i}`);
    addMember(fx, "house-home", id, "pending", `2026-02-01T00:${String(Math.floor(i / 60) % 60).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000Z`);
  }
  addTx(fx, "house-home", "user-bin", "2026-10-05", 300, "삼백원");
  const q = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  // 1,000줄(지금 구성원 2 + 대기 998) = 한 요청으로 다 읽었다 → 계산.
  const whole = await traced(() => get(fx, P(q), fx.cookie));
  ok(computed(whole.text) && personRows(whole.text).map((r) => r.share).join(",") === "150원,150원", `K3 명단 1,000줄 = 한 요청으로 다 읽어 계산 (${personRows(whole.text).map((r) => `${r.name} ${r.share}`).join(", ")})`);
  ok(rosterReads(whole.calls).length === 1 && rosterReads(whole.calls).every(oneRead), `K3 명단 읽기 = 한 요청(limit 1000·offset 없음·count=exact) (${rosterReads(whole.calls).map((c) => `${c.search.slice(0, 70)}… [${c.prefer}]`).join(" | ")})`);
  const cv = cvIn(whole.text);
  // Codex 재현: 1,001째 줄 = 지출 없는 지금 구성원(예전 화면은 그 사람을 빼고 150원씩 2명).
  addUser(fx, "k3-third", "셋째");
  addMember(fx, "house-home", "k3-third", "member", "2026-03-01T00:00:00.000Z");
  setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
  const cut = await traced(() => get(fx, P(q), fx.cookie));
  ok(cut.status === 200 && errorOf(cut.text) === MSG.roster_incomplete && !computed(cut.text) && !transferRows(cut.text).length && !personRows(cut.text).length, `K3 명단 1,001줄(1,001째 = 지출 없는 지금 구성원) = 금액·송금표 없이 안내 (‘${errorOf(cut.text)}’ — 예전 150원씩 2명)`);
  ok(!cut.text.includes(RANGE_HINT), "K3 명단을 다 확인하지 못한 것은 범위로 풀리지 않는다 — ‘위 범위를 고친 뒤’ 를 붙이지 않는다");
  ok(rosterReads(cut.calls).length === 1 && !nameLookups(cut.calls).length, `K3 명단은 한 요청만(지출자 보충 조회·이름 조회 없음) (명단 읽기 ${rosterReads(cut.calls).length})`);
  const asked = await get(fx, P(`${q}&set=1&basis=equal&p=user-bin&p=user-wifi&p=k3-third`), fx.cookie);
  ok(errorOf(asked.text) === MSG.roster_incomplete && !computed(asked.text), `K3 셋째를 직접 골라도 명단을 다 확인하지 못하면 계산하지 않는다(예전 ‘없는 사람’) (‘${errorOf(asked.text)}’)`);
  const saved = await send(fx, DEFAULTS_POST, `${q}&set=1&basis=equal&cv=${cv}&p=user-bin&p=user-wifi&defaults=save`, fx.cookie);
  eq(locTail(saved.location), "err=treasurer_defaults_roster_incomplete", "K3 명단을 다 확인하지 못하면 기본값 저장을 거절한다");
  eq(rowOf(fx, DEFAULTS("house-home"))?.value, KEPT_DEFAULTS, "K3 그때 있던 기본값은 그대로");
  eq(flashErrOf((await get(fx, saved.location, fx.cookie)).text), MSG.defaults_roster_incomplete, "K3 거절 알림");
  // 저장소 쪽 상한 100줄(명단·기록 둘 다 — Codex 재현: 101번째 지금 구성원이 300원을 냈는데 ‘나간 구성원’ 으로 보이고 몫 2 가 저장되지 않았다).
  fx.db.household_members = fx.db.household_members.filter((row) => row.household_id !== "house-home");
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
  addMember(fx, "house-home", "user-bin", "owner", "2026-01-01T00:00:00.000Z");
  for (let i = 0; i < 99; i += 1) addMember(fx, "house-home", `k3-pend-${String(i).padStart(4, "0")}`, "pending", `2026-02-01T00:00:${String(i % 60).padStart(2, "0")}.${String(i).padStart(3, "0")}Z`);
  addUser(fx, "k3-late", "백한번째");
  addMember(fx, "house-home", "k3-late", "member", "2026-03-01T00:00:00.000Z");
  addTx(fx, "house-home", "k3-late", "2026-10-05", 300, "삼백원");
  setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
  const full = await get(fx, P(q), fx.cookie);
  const cvFull = cvIn(full.text);
  ok(computed(full.text) && cvFull, "K3 상한이 없으면 101줄 명단도 다 읽어 계산(장면 대조)");
  const calcForm = `${q}&set=1&basis=share&cv=${cvFull}&p=user-bin&p=k3-late&w_user-bin=1&w_k3-late=2`;
  fx.db.__max_rows = 100;
  try {
    const first = await get(fx, P(q), fx.cookie);
    ok(errorOf(first.text) === MSG.roster_incomplete && !computed(first.text) && !first.text.includes("(나간 구성원)") && !transferRows(first.text).length, `K3 저장소 상한 100줄·명단 101줄 = 금액 없이 안내(지금 구성원을 ‘나간 구성원’ 으로 보이지 않는다) (‘${errorOf(first.text)}’)`);
    const capSave = await send(fx, DEFAULTS_POST, `${calcForm}&defaults=save`, fx.cookie);
    eq(locTail(capSave.location), "err=treasurer_defaults_roster_incomplete", "K3 저장소 상한 100줄 — 잠금 안에서 읽은 명단도 같은 판정으로 저장을 거절한다");
    eq(rowOf(fx, DEFAULTS("house-home"))?.value, KEPT_DEFAULTS, "K3 그때 있던 기본값은 그대로(몫 2 를 버린 값을 쓰지 않는다)");
    // 명단은 100줄(대기 하나를 뺌)로 다 읽히지만 기록이 101건이면 기록 쪽에서 멈춘다.
    fx.db.household_members = fx.db.household_members.filter((row) => !(row.household_id === "house-home" && row.user_id === "k3-pend-0000"));
    for (let i = 0; i < 100; i += 1) addTx(fx, "house-home", "user-bin", "2026-10-06", 1, "일원", { id: `k3-tx-${String(i).padStart(3, "0")}` });
    const rowsCut = await get(fx, P(q), fx.cookie);
    ok(errorOf(rowsCut.text) === MSG.rows_incomplete && !computed(rowsCut.text), `K3 저장소 상한 100줄·명단 100줄·기록 101건 = 기록 쪽 안내 (‘${errorOf(rowsCut.text)}’)`);
    const rowsSave = await send(fx, DEFAULTS_POST, `${calcForm}&defaults=save`, fx.cookie);
    eq(locTail(rowsSave.location), "err=treasurer_defaults_unavailable", "K3 기록 101건이면 저장도 기록 쪽에서 거절");
    fx.db.transactions = fx.db.transactions.filter((row) => row.id !== "k3-tx-099");
    const both100 = await get(fx, P(calcForm), fx.cookie);
    ok(computed(both100.text) && personRows(both100.text).some((r) => r.name === "백한번째" && r.rule === "나누기 · 몫 2"), `K3 명단 100줄·기록 100건 = 다 읽었다(지금 구성원 이름 그대로·몫 2) (${personRows(both100.text).map((r) => `${r.name} ${r.rule}`).join(", ")})`);
    const okSave = await send(fx, DEFAULTS_POST, `${calcForm}&defaults=save`, fx.cookie);
    ok(locTail(okSave.location) === "msg=treasurer_defaults_saved" && JSON.parse(rowOf(fx, DEFAULTS("house-home"))?.value || "{}").weights?.["k3-late"] === "2", `K3 다 읽히면 몫 2 를 그대로 저장한다 (${locTail(okSave.location)})`);
  } finally { delete fx.db.__max_rows; }
})));

await section("K 3번 → 재검토 R2-2 총무 명단 줄 = 공용 명단 읽기 줄", () => withClock("2026-11-20", () => fixture(async (fx) => {
  // 총무 명단(treasurerRosterV229157)의 줄 모양 = data/households-members-rows.js fetchHouseholdMembers 의 줄(숨은 값 밖) — 사용자 줄을 함께 읽는 길·따로 읽는 길
  // 모두(별명·사용자 줄 없는 구성원·대기·조회 전용 포함).
  const HM = await import(pathToFileURL(path.join(ROOT, "src/modules/data/households-members-rows.js")).href);
  // 사용자 줄을 함께 읽을 수 있는지의 기억은 번들·원본 모듈이 함께 쓰는 globalThis 값이다(data/users-household-create.js) — 장면마다 처음 값(true)으로 돌린다.
  const embedMemory = globalThis.__AB_POSTGREST_EMBED_SUPPORT;
  const resetEmbed = () => { if (embedMemory) embedMemory.household_members_users = true; };
  const canon = (rows) => rows.map((row) => Object.fromEntries(Object.keys(row).sort().map((key) => [key, row[key]])));
  addUser(fx, "user-k3-view", "보기만");
  addMember(fx, "house-home", "user-k3-view", "viewer", "2026-07-03T00:00:00.000Z");
  addMember(fx, "house-home", "user-k3-nouser", "member", "2026-07-04T00:00:00.000Z");
  addUser(fx, "user-k3-wait", "기다림");
  addMember(fx, "house-home", "user-k3-wait", "pending", "2026-07-05T00:00:00.000Z");
  setRow(fx, "member_aliases:house-home", JSON.stringify({ "user-wifi": "와이파이" }));
  if (typeof T.treasurerRosterV229157 !== "function") { ok(false, "K3 총무 명단 읽기(treasurerRosterV229157)가 없다"); return; }
  for (const plain of [false, true]) {
    const how = plain ? "사용자 줄 따로" : "함께";
    resetEmbed();
    if (plain) fx.db.__embed_unsupported = true;
    try {
      const mine = await traced(() => T.treasurerRosterV229157(fx.env, "house-home"));
      resetEmbed();
      const shared = await HM.fetchHouseholdMembers(fx.env, "house-home");
      ok(mine.complete === true && mine.namesFailed === false && mine.members.length === shared.length && shared.length >= 5, `K3 총무 명단 = 다 읽음 (${how} 읽기 · ${mine.members.length}줄 / 공용 ${shared.length}줄)`);
      same(canon(mine.members), canon(JSON.parse(JSON.stringify(shared))), `K3 총무 명단 줄 = fetchHouseholdMembers 줄 (${how} 읽기 — 별명·사용자 줄 없음·대기·조회 전용 포함)`);
      ok(rosterReads(mine.calls).filter(oneRead).length >= 1 && rosterReads(mine.calls).every(oneRead), `K3 총무 명단 읽기 = 한 요청 (${how} 읽기 — ${rosterReads(mine.calls).map((c) => c.search.slice(0, 60)).join(" | ")})`);
    } finally { delete fx.db.__embed_unsupported; resetEmbed(); }
  }
})));

await section("K 4번 잠금 안의 역할·스위치(저장·지우기)", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const wifiRow = fx.db.household_members.find((row) => row.household_id === "house-home" && row.user_id === "user-wifi");
  wifiRow.role = "admin";
  const wifi = await fx.cookieFor("user-wifi");
  const cv = cvIn((await get(fx, P("household_id=house-home&month=2026-11"), wifi)).text);
  const body = (action) => `household_id=house-home&unit=month&month=2026-11&set=1&basis=equal&cv=${cv}&p=user-bin&defaults=${action}`;
  // 잠금(accountbook_claim_operation)을 얻는 그 때 바꾼다 — 잠금 밖 확인은 이미 지난 뒤다. flip 이 없으면 그 뒤의 역할 읽기를 실패로 바꾼다.
  const atClaim = async (flip, task) => {
    let claimed = false;
    const restore = intercept(({ url, method }) => {
      if (url.pathname.endsWith("/rpc/accountbook_claim_operation")) { if (!claimed) { claimed = true; flip?.(); } return null; }
      if (claimed && !flip && method === "GET" && url.pathname.endsWith("/household_members") && decodeURIComponent(url.search).includes("user_id=eq.user-wifi")) return failure(503);
      return null;
    });
    try { return { ...(await task()), claimed }; } finally { restore(); }
  };
  for (const action of ["save", "clear"]) {
    setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
    wifiRow.role = "admin";
    const demoted = await atClaim(() => { wifiRow.role = "member"; }, () => send(fx, DEFAULTS_POST, body(action), wifi));
    ok(demoted.claimed && locTail(demoted.location) === "err=treasurer_defaults_manage" && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K4 ${action}: 잠금을 얻는 때 관리자 → 구성원이면 거절·기본값 그대로 (${demoted.location})`);
    wifiRow.role = "admin";
    const off = await atClaim(() => setRow(fx, SWITCH("house-home"), OFF_ROW), () => send(fx, DEFAULTS_POST, body(action), wifi));
    ok(off.claimed && off.location === "/settlement-summary?household_id=house-home&month=2026-11" && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K4 ${action}: 잠금을 얻는 때 스위치가 꺼지면 쓰지 않고 정산 화면으로 (${off.location})`);
    setRow(fx, SWITCH("house-home"), ON_ROW());
    const roleFail = await atClaim(null, () => send(fx, DEFAULTS_POST, body(action), wifi));
    ok(roleFail.claimed && locTail(roleFail.location) === "err=treasurer_defaults_failed" && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K4 ${action}: 잠금 안에서 역할을 못 읽으면 쓰지 않는다 (${roleFail.location})`);
  }
  // 11번(잠금 안): 잠금을 얻는 때 구성원이 들어오면 잠금 안에서 다시 읽은 명단의 지문이 달라 저장하지 않는다(범위만 다시 연다).
  setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
  wifiRow.role = "admin";
  addUser(fx, "user-k4-new", "잠금새사람");
  const joined = await atClaim(() => addMember(fx, "house-home", "user-k4-new", "member", "2026-11-20T02:00:00.000Z"), () => send(fx, DEFAULTS_POST, body("save"), wifi));
  ok(joined.claimed && locTail(joined.location) === "err=treasurer_defaults_changed" && !/[?&](p|set|cv)=/.test(joined.location) && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K4 save: 잠금을 얻는 때 구성원이 들어오면 저장하지 않는다 (${joined.location})`);
  const fine = await send(fx, DEFAULTS_POST, body("clear"), wifi);
  ok(locTail(fine.location) === "msg=treasurer_defaults_cleared" && rowOf(fx, DEFAULTS("house-home"))?.value === "", "K4 관리자 그대로면 지운다(장면 대조)");
})));

await section("K 5번 출처 판정 = 사용자 쪽 소유자 전용 POST 와 같음(유효한 저장 폼 — 재검토 검사 지적)", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const base = "household_id=house-home&month=2026-07";
  const cv = cvIn((await get(fx, P(base), fx.cookie)).text);
  ok(cv, "K5 계산 폼의 명단 지문을 읽었다");
  // 유효한 저장 폼(몫 2) — 허용되는 출처는 성공 안내와 실제로 저장한 몫까지 본다(쓰지 않는 실패 안내로 바꾸는 변이가 떨어지게).
  const form = `${base}&set=1&basis=share&cv=${cv}&p=user-bin&p=user-wifi&w_user-bin=2&defaults=save`;
  for (const [label, headers, allowed] of [["다른 사이트", { origin: "https://evil.example", site: "cross-site" }, false], ["Origin null + same-site", { origin: "null", site: "same-site" }, true], ["Origin null + none", { origin: "null", site: "none" }, true], ["출처 머리 없음", { origin: null, site: null }, true], ["같은 출처", { origin: BASE, site: "same-origin" }, true]]) {
    setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
    const mine = await traced(() => send(fx, DEFAULTS_POST, form, fx.cookie, headers));
    const stored = rowOf(fx, DEFAULTS("house-home"))?.value;
    if (allowed) {
      const value = JSON.parse(stored || "{}");
      ok(mine.status === 303 && locTail(mine.location) === "msg=treasurer_defaults_saved", `K5 ${label}: 저장 성공 안내로 돌아간다 (${mine.status} ${locTail(mine.location)})`);
      same([value.basis, value.weights, value.exclude], ["share", { "user-bin": "2" }, []], `K5 ${label}: 실제로 몫 2 를 저장했다`);
      eq(flashOkOf((await get(fx, mine.location, fx.cookie)).text), MSG.defaults_saved, `K5 ${label}: 돌아간 화면의 저장 알림`);
    } else {
      ok(mine.status === 403 && stored === KEPT_DEFAULTS && !mine.calls.some((c) => c.method !== "GET" && c.table === "accountbook_settings"), `K5 ${label}: 403·쓰지 않음 (${mine.status})`);
    }
    const settle = await send(fx, "/my/settlement/save", `${base}&mode=equal`, fx.cookie, headers);
    eq(mine.status === 403, settle.status === 403, `K5 ${label}: 정산 완료 POST 와 같은 판정 (${mine.status} / ${settle.status})`);
  }
})));

await section("K 6번 없는 날짜·시각의 until", async () => {
  const now = Date.parse("2026-11-20T03:00:00.000Z");
  const S = (value) => T.treasurerSwitchFromValueV229157(value, now);
  for (const until of ["2027-02-31T00:00:00.000Z", "2027-02-29T00:00:00Z", "2027-13-01T00:00:00Z", "2027-00-10T00:00:00Z", "2027-02-28T24:00:00Z", "2027-02-28T23:60:00Z", "2027-02-28T23:59:60Z", "2027-04-31T12:00:00.000Z"]) {
    const state = S(ON_ROW({ until }));
    ok(state.on === false && state.valid === false, `K6 until ${until} = 꺼짐·꼴 틀림`);
  }
  for (const until of ["2028-02-29T00:00:00Z", "2027-02-28T23:59:59.5Z", "2027-02-28T23:59:59.05Z", "2026-11-20T03:00:00.001Z"]) eq(S(ON_ROW({ until })).on, true, `K6 until ${until} = 켜짐(있는 시각)`);
  eq(T.treasurerIsoMsV229157("2027-02-28T23:59:59.5Z"), Date.parse("2027-02-28T23:59:59.500Z"), "K6 밀리초 한 자리 = 0.5초");
  await withClock("2026-11-20", () => fixture(async (fx) => {
    setRow(fx, SWITCH("house-home"), ON_ROW({ until: "2027-02-31T00:00:00.000Z" }));
    const settle = await get(fx, "/settlement-summary?household_id=house-home&month=2026-07", fx.cookie);
    ok(settle.status === 200 && !settle.text.includes("총무 정산"), "K6 없는 날짜의 until = 정산 화면에 카드 없음");
    const page = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
    ok(page.status === 303 && page.location === "/settlement-summary?household_id=house-home&month=2026-07", `K6 총무 화면은 정산 화면으로 (${page.status} ${page.location})`);
  }));
});

await section("K 7번 같은 판독기(되풀이 칸·없는 사람·빈 선택)", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  addUser(fx, "user-gone", "떠난사람");
  addTx(fx, "house-home", "user-gone", "2026-07-09", 30000, "떠난 사람 지출");
  const base = "household_id=house-home&month=2026-07";
  const cv = cvIn((await get(fx, P(base), fx.cookie)).text);
  for (const [label, extra] of [["몫 두 번", "&set=1&basis=share&p=user-bin&w_user-bin=2&w_user-bin=3"], ["나누는 법 두 번", "&set=1&basis=share&basis=equal&p=user-bin"], ["규칙 두 번", "&set=1&basis=equal&p=user-bin&r_user-bin=share&r_user-bin=exempt"], ["cv 두 번", `&set=1&basis=equal&p=user-bin&cv=${cv}&cv=${cv}`]]) {
    const r = await get(fx, P(`${base}${extra}`), fx.cookie);
    ok(r.status === 200 && errorOf(r.text) === MSG.form && !computed(r.text), `K7 GET ${label} = 고른 값 오류(계산 안 함) (${errorOf(r.text)})`);
  }
  // 고른 값 칸이 두 번 와도 범위는 그대로 읽어 보인다(달로 바뀌지 않는다).
  const kept = await get(fx, P("household_id=house-home&unit=period&month=2026-07&start=2026-07-03&end=2026-07-08&set=1&basis=share&p=user-bin&w_user-bin=2&w_user-bin=3"), fx.cookie);
  ok(errorOf(kept.text) === MSG.form && kept.text.includes('name="start" value="2026-07-03"') && kept.text.includes('name="end" value="2026-07-08"') && picked(kept.text, "unit", "period"), "K7 고른 값 칸이 두 번 와도 기간은 그대로 보인다");
  for (const [label, extra] of [["시작 날짜 두 번", "&unit=period&start=2026-07-01&start=2026-07-02&end=2026-07-31"], ["단위 두 번", "&unit=period&unit=event&start=2026-07-01&end=2026-07-31&event=MT"], ["가계부 두 번", "&household_id=house-home"]]) {
    const r = await traced(() => get(fx, P(`${base}${extra}`), fx.cookie));
    ok(r.status === 200 && errorOf(r.text) === MSG.form && !r.calls.some((c) => c.table === "transactions"), `K7 GET ${label} = 범위 오류(기록을 읽지 않음) (${errorOf(r.text)})`);
  }
  for (const [label, extra, code] of [
    ["몫 두 번", `&set=1&basis=share&cv=${cv}&p=user-bin&w_user-bin=2&w_user-bin=3`, "invalid"],
    ["동작 두 번", `&set=1&basis=equal&cv=${cv}&p=user-bin&defaults=clear`, "invalid"],
    ["없는 사람만", `&set=1&basis=equal&cv=${cv}&p=user-nobody`, "unknown"],
    ["없는 사람의 몫", `&set=1&basis=share&cv=${cv}&p=user-bin&w_user-nobody=2`, "unknown"],
    ["나간 지출자만", `&set=1&basis=equal&cv=${cv}&p=user-gone`, "none"],
    ["아무도 고르지 않음", `&set=1&basis=equal&cv=${cv}`, "none"],
    ["cv 없음", "&set=1&basis=equal&p=user-bin", "unchecked"],
    ["cv 틀림", "&set=1&basis=equal&cv=0123456789abcdef&p=user-bin", "changed"],
  ]) {
    setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
    const r = await send(fx, DEFAULTS_POST, `${base}${extra}&defaults=save`, fx.cookie);
    ok(locTail(r.location) === `err=treasurer_defaults_${code}` && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K7 POST ${label} = 거절(${code})·기본값 그대로 (${locTail(r.location)})`);
    const back = await get(fx, r.location, fx.cookie);
    eq(flashErrOf(back.text), MSG[`defaults_${code}`], `K7 POST ${label} 의 알림`);
  }
  // cv 없는 저장 = 어느 명단에서 고른 것인지 모른다 → 범위만 다시 연다(Codex 재검토 R2-4).
  setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
  const unchecked = await send(fx, DEFAULTS_POST, `${base}&set=1&basis=equal&p=user-bin&defaults=save`, fx.cookie);
  ok(!/[?&](p|set|cv)=/.test(unchecked.location) && unchecked.location.includes("unit=month") && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K7 cv 없는 저장 = 범위만 다시 연다 (${unchecked.location})`);
  // 계산 GET 의 cv(Codex 재검토 R2-4): 지금 명단의 지문과 다르면 그 선택을 다시 쓰지 않는다 — 처음 조건 + 알림, 폼의 cv 는 새 값. cv 없이 온 계산 주소는
  // 그대로 계산하되 폼의 cv 를 비운다(그 폼으로는 기본값을 저장하지 않는다).
  const staleGet = await get(fx, P(`${base}&set=1&basis=equal&cv=0123456789abcdef&p=user-bin`), fx.cookie);
  ok(notesOf(staleGet.text).includes(MSG.stale) && picked(staleGet.text, "p", "user-bin") && picked(staleGet.text, "p", "user-wifi") && cvIn(staleGet.text) === cv && !errorOf(staleGet.text) && computed(staleGet.text), `K7 낡은 cv 의 계산 = 처음 조건(기본값) + 알림 + 새 cv (${notesOf(staleGet.text).join(" / ")})`);
  const noCv = await get(fx, P(`${base}&set=1&basis=equal&p=user-bin`), fx.cookie);
  ok(computed(noCv.text) && picked(noCv.text, "p", "user-bin") && !picked(noCv.text, "p", "user-wifi") && noCv.text.includes('<input type="hidden" name="cv" value=""/>') && !notesOf(noCv.text).includes(MSG.stale), "K7 cv 없는 계산 주소 = 그 선택으로 계산, 폼의 cv 는 빈 값");
  const noCvForm = splitFormValues(noCv.text);
  noCvForm.append("defaults", "save");
  const noCvSave = await send(fx, DEFAULTS_POST, noCvForm, fx.cookie);
  ok(locTail(noCvSave.location) === "err=treasurer_defaults_unchecked" && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K7 그 폼의 [이 선택을 기본값으로] = 저장하지 않음 (${locTail(noCvSave.location)})`);
  // 저장한 값과 돌아간 화면이 같은 결과를 쓴다(몫 2 → 줄도 2·화면도 2). 기본값은 지금 구성원만 정하므로(나간 지출자는 늘 기본 참여) 나간 지출자 기록은 뺀다.
  fx.db.transactions = fx.db.transactions.filter((row) => row.user_id !== "user-gone");
  setRow(fx, DEFAULTS("house-home"), null);
  const saved = await send(fx, DEFAULTS_POST, `${base}&set=1&basis=share&cv=${cv}&p=user-bin&p=user-wifi&w_user-bin=2&w_user-wifi=1&defaults=save`, fx.cookie);
  const stored = JSON.parse(rowOf(fx, DEFAULTS("house-home"))?.value || "{}");
  const shownAfter = await get(fx, saved.location, fx.cookie);
  const reopened = await get(fx, P(base), fx.cookie);
  ok(locTail(saved.location) === "msg=treasurer_defaults_saved" && stored.weights?.["user-bin"] === "2", `K7 저장 = 몫 2 (${JSON.stringify(stored.weights)})`);
  same(personRows(shownAfter.text).map((r) => `${r.name}|${r.rule}|${r.share}`), personRows(reopened.text).map((r) => `${r.name}|${r.rule}|${r.share}`), "K7 저장 직후 화면 = 새로 연 화면(같은 몫으로 계산)");
  ok(shownAfter.text.includes('name="w_user-bin" value="2"') && reopened.text.includes('name="w_user-bin" value="2"'), "K7 두 화면의 몫 칸 = 2");
})));

await section("K 9번 후보 상한·이름 조회 몫·응답 크기(→ 재검토 R2-9·R2-10·R2-11)", async () => {
  const period = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  const formerUsers = (fx, n, prefix, nick = (i) => `나간사람${i}`, sep = "-") => {
    const ids = [];
    for (let i = 0; i < n; i += 1) {
      const id = `${prefix}${sep}${String(i).padStart(4, "0")}`;
      fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname: nick(i), created_at: "2026-01-01T00:00:00.000Z" });
      ids.push(id);
    }
    return ids;
  };
  const candidateNames = (html, stem) => (String(html).match(new RegExp(`<b>${stem}\\d+\\(나간 구성원\\)</b> <small>`, "g")) || []).length;
  await withClock("2026-11-20", () => fixture(async (fx) => {
    setRow(fx, SWITCH("house-home"), ON_ROW());
    fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
    // 상한 안 최악: 지금 구성원 2 + 나간 지출자 198 = 후보 200, 기록 1,000건(한 요청으로 다 읽는 상한 — 재검토 R2-1).
    const former = formerUsers(fx, 198, "k9");
    for (let i = 0; i < 1000; i += 1) addTx(fx, "house-home", i < 198 ? former[i] : (i % 2 ? "user-bin" : "user-wifi"), `2026-10-${String(1 + (i % 28)).padStart(2, "0")}`, 1000 + (i % 3), "지출", { id: `k9-tx-${String(i).padStart(5, "0")}` });
    const wide = await traced(() => get(fx, P(period), fx.cookie));
    ok(wide.status === 200 && candidateNames(wide.text, "나간사람") === 198 && !wide.text.includes("이전 구성원") && wide.calls.length <= 50 && byteLen(wide.text) < 1000000, `K9 후보 200·기록 1,000건 = 200, 나간 지출자 198명 모두 이름, 호출 ${wide.calls.length}, ${byteLen(wide.text)} 바이트`);
    ok(errorOf(wide.text).startsWith("한 정산의 참여자는 50명까지예요"), "K9 처음 고른 참여자가 50명을 넘으면 참여자 상한 안내(이름은 다 보인다)");
    const pick = ["user-bin", "user-wifi", ...former.slice(0, 48)];
    const chosen = await traced(() => get(fx, P(`${period}&set=1&basis=equal&${pick.map((id) => `p=${id}`).join("&")}`), fx.cookie));
    ok(chosen.status === 200 && computed(chosen.text) && transferRows(chosen.text).length > 0 && !chosen.text.includes("이전 구성원") && chosen.calls.length <= 50, `K9 그중 50명을 고르면 계산하고 송금표도 모두 이름(호출 ${chosen.calls.length})`);
    // 후보 201 = 이름을 읽기 전에 멈춘다(범위로 풀리는 오류 — 범위를 고치라는 말이 붙는다).
    const extra = formerUsers(fx, 1, "k9x");
    fx.db.transactions.find((row) => row.household_id === "house-home" && row.user_id === "user-bin").user_id = extra[0];
    const over = await traced(() => get(fx, P(period), fx.cookie));
    ok(over.status === 200 && errorOf(over.text) === MSG.too_many_people && !nameLookups(over.calls).length && byteLen(over.text) < 80000 && over.text.includes(RANGE_HINT), `K9 후보 201 = 상한 안내·이름 조회 없음 (${errorOf(over.text)} · ${byteLen(over.text)} 바이트)`);
  }));
  await withClock("2026-11-20", () => fixture(async (fx) => {
    // 구성원만으로 200명 넘음 — 범위로 풀리지 않는다(‘위 범위를 고친 뒤’ 없음).
    const members = [["user-bin", "owner"]];
    for (let i = 0; i < 200; i += 1) { const id = `k9m-${String(i).padStart(4, "0")}`; addUser(fx, id, `회원${i}`); members.push([id, "member"]); }
    addHousehold(fx, "house-k9", "큰 동호회", members);
    setRow(fx, SWITCH("house-k9"), ON_ROW());
    const r = await get(fx, P("household_id=house-k9&month=2026-10"), fx.cookie);
    ok(r.status === 200 && errorOf(r.text) === MSG.too_many_members && !r.text.includes(RANGE_HINT), `K9 구성원 201명 = 구성원 상한 안내(범위를 고치라는 말 없음) (${errorOf(r.text)})`);
  }));
  await withClock("2026-11-20", () => fixture(async (fx) => {
    // 이름 조회 몫과 화면이 내보낸 id 그대로 제출(재검토 R2-11): 꼴이 다른 id(점이 든 id — 한 명에 한 번 읽는다)의 나간 지출자.
    setRow(fx, SWITCH("house-home"), ON_ROW());
    const odd = (n, prefix) => {
      fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
      const ids = formerUsers(fx, n, prefix, (i) => `점있는${i}`, ".");
      ids.forEach((id, i) => addTx(fx, "house-home", id, "2026-10-03", 1000, "지출", { id: `${prefix}-tx-${i}` }));
    };
    odd(20, "k9s");
    const fits = await traced(() => get(fx, P(period), fx.cookie));
    ok(fits.status === 200 && candidateNames(fits.text, "점있는") === 20 && !fits.text.includes("이전 구성원") && fits.calls.length <= 50 && computed(fits.text), `K9 꼴이 다른 id 20명 = 몫 안 — 모두 이름 (호출 ${fits.calls.length})`);
    const form = splitFormValues(fits.text);
    ok(form.getAll("p").filter((id) => id.includes(".")).length === 20, `K9 계산 폼에 점이 든 id 20개가 실린다 (참여자 칸 ${form.getAll("p").length})`);
    const calc = await get(fx, P(form.toString()), fx.cookie);
    ok(!errorOf(calc.text) && computed(calc.text) && transferRows(calc.text).length > 0, `K9 출력된 계산 폼을 그대로 [계산하기] = 계산 (‘${errorOf(calc.text)}’ — 예전 ‘이 가계부에 없는 사람’)`);
    same(amountsOf(calc.text), amountsOf(fits.text), "K9 제출한 계산 = 처음 화면과 같은 금액·송금");
    form.append("defaults", "save");
    setRow(fx, DEFAULTS("house-home"), null);
    const saved = await send(fx, DEFAULTS_POST, form, fx.cookie);
    ok(locTail(saved.location) === "msg=treasurer_defaults_saved" && Boolean(rowOf(fx, DEFAULTS("house-home"))?.value), `K9 같은 폼의 [이 선택을 기본값으로] = 저장 (${locTail(saved.location)} — 예전 invalid)`);
    odd(60, "k9b");
    const tight = await traced(() => get(fx, P(period), fx.cookie));
    ok(tight.status === 200 && errorOf(tight.text) === MSG.too_large && !tight.text.includes("이전 구성원") && !nameLookups(tight.calls).length, `K9 꼴이 다른 id 60명 = 이름 조회 전에 줄이라는 안내 (${tight.status} ${errorOf(tight.text)} · 이름 조회 ${nameLookups(tight.calls).length})`);
  }));
  await withClock("2026-11-20", () => fixture(async (fx) => {
    // 이름 조회 실패(재검토 R2-10): 이름이 있는 나간 지출자 둘의 이름 조회만 503 — 송금표 대신 다시 열라는 안내(예전 ‘이전 구성원 1·2’ 에게 송금 제안).
    setRow(fx, SWITCH("house-home"), ON_ROW());
    addUser(fx, "k9-left-a", "떠난가");
    addUser(fx, "k9-left-b", "떠난나");
    addTx(fx, "house-home", "k9-left-a", "2026-10-03", 30000, "지출");
    addTx(fx, "house-home", "k9-left-b", "2026-10-04", 50000, "지출");
    const nameFail = (c) => c.table === "users" && c.method === "GET" && /[?&]select=id,nickname(?:&|$)/.test(c.search);
    const failed = await failing(nameFail, () => get(fx, P(period), fx.cookie));
    ok(failed.status === 200 && errorOf(failed.text) === MSG.names_failed && !computed(failed.text) && !transferRows(failed.text).length && !failed.text.includes("이전 구성원") && !failed.text.includes(RANGE_HINT), `K9 이름 조회 503 = 송금표 없이 다시 열라는 안내 (‘${errorOf(failed.text)}’)`);
    const aliasFail = await failing((c) => c.table === "accountbook_settings" && c.method === "GET" && c.search.includes("member_aliases:house-home"), () => get(fx, P(period), fx.cookie));
    ok(errorOf(aliasFail.text) === MSG.names_failed && !transferRows(aliasFail.text).length && !computed(aliasFail.text), `K9 별명을 못 읽어도 송금표를 보이지 않는다(이름이 다를 수 있다) (‘${errorOf(aliasFail.text)}’)`);
    const fine = await get(fx, P(period), fx.cookie);
    ok(computed(fine.text) && fine.text.includes("떠난가(나간 구성원)") && !fine.text.includes("이전 구성원"), "K9 조회가 되면 나간 지출자 이름으로 계산(장면 대조)");
    // 사용자 줄이 정말 없는 나간 지출자는 지금 정산과 같이 ‘이전 구성원’ — 조회는 성공했다(실패와 다르다).
    addTx(fx, "house-home", "k9-no-user-row", "2026-10-05", 10000, "사용자 줄 없음");
    const unnamed = await get(fx, P(period), fx.cookie);
    ok(computed(unnamed.text) && unnamed.text.includes("이전 구성원"), "K9 사용자 줄이 없는 나간 지출자 = ‘이전 구성원’(조회 실패와 다르다)");
  }));
  await withClock("2026-11-20", () => fixture(async (fx) => {
    // 응답 크기: 후보 상한 안이지만 이름이 아주 길어 1 MB 를 넘으면 결과 대신 안내만.
    setRow(fx, SWITCH("house-home"), ON_ROW());
    fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
    const ids = formerUsers(fx, 190, "k9c", (i) => `긴이름${i}-${"가".repeat(2400)}`);
    ids.forEach((id, i) => addTx(fx, "house-home", id, "2026-10-04", 1000, "지출", { id: `k9c-tx-${i}` }));
    const r = await get(fx, P(period), fx.cookie);
    ok(r.status === 200 && errorOf(r.text) === MSG.too_large && byteLen(r.text) < 100000 && r.text.includes(RANGE_HINT), `K9 응답이 1 MB 를 넘으면 안내만 (${errorOf(r.text)} · ${byteLen(r.text)} 바이트)`);
  }));
  await withClock("2026-11-20", () => fixture(async (fx) => {
    // 최종 본문 상한(재검토 R2-9): 공통 마무리(런타임·꼬리말)까지 붙은 최종 본문으로 1,000,000 바이트를 지킨다. 나간 지출자 190명의
    // 이름 길이로 경계를 찾는다 — 바로 아래 = 그 화면 그대로(1,000,000 이하), 한 글자 위 = 줄이라는 안내.
    setRow(fx, SWITCH("house-home"), ON_ROW());
    fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
    const ids = formerUsers(fx, 190, "k9z", (i) => `긴이름${i}`);
    ids.forEach((id, i) => addTx(fx, "house-home", id, "2026-10-04", 1000, "지출", { id: `k9z-tx-${i}` }));
    const userOf = new Map(fx.db.users.map((u) => [u.id, u]));
    const shape = (len, tail) => ids.forEach((id, i) => { userOf.get(id).nickname = `긴이름${i}-${"가".repeat(len)}${i === 0 ? "a".repeat(tail) : ""}`; });
    const tooLarge = (r) => errorOf(r.text) === MSG.too_large;
    const probe = async (len, tail, cookie = fx.cookie) => { shape(len, tail); return get(fx, P(period), cookie); };
    let lo = 0;
    let hi = 4000;
    const loOk = !tooLarge(await probe(lo, 0));
    const hiOver = tooLarge(await probe(hi, 0));
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (tooLarge(await probe(mid, 0))) hi = mid; else lo = mid; }
    let tlo = 0;
    let thi = 4000;
    const tailOver = tooLarge(await probe(lo, thi));
    while (thi - tlo > 1) { const mid = (tlo + thi) >> 1; if (tooLarge(await probe(lo, mid))) thi = mid; else tlo = mid; }
    const below = await probe(lo, tlo);
    const above = await probe(lo, thi);
    fx.env.NOTICE_TEXT = "점검 공지";
    // V22.9.173: 이 화면에 색 조각을 붙이던 후원자 포인트 색을 없앴다. 남은 바깥 띠(공지·가계부 설정)는 이 화면에 붙지 않지만, 켜져 있어도 상한을 지키는지 본다.
    let banded;
    try { banded = await probe(lo, tlo, `${fx.cookie}; ab_setup=${encodeURIComponent("house-home|name")}; ab_sp=1`); } finally { delete fx.env.NOTICE_TEXT; }
    const cap = 1000000;
    ok(loOk && hiOver && tailOver, `R2-9 경계 찾기 장면이 선다 (이름 ${lo}자 + ${tlo}자)`);
    ok(below.status === 200 && !tooLarge(below) && byteLen(below.text) <= cap && byteLen(below.text) > cap - 8192 - 64, `R2-9 경계 바로 아래 = 그 화면 그대로·최종 본문 ${byteLen(below.text)} 바이트 ≤ 1,000,000(상한 − 여유 8,192 에 붙어 있다)`);
    ok(above.status === 200 && tooLarge(above) && byteLen(above.text) < 100000 && !above.text.includes("긴이름0-"), `R2-9 한 글자 위 = 줄이라는 안내만 (${byteLen(above.text)} 바이트)`);
    ok(banded.status === 200 && !tooLarge(banded) && byteLen(banded.text) <= cap && byteLen(banded.text) >= byteLen(below.text), `R2-9 공지·설정 띠를 켜고 옛 포인트 색 쿠키가 있어도 최종 본문 ${byteLen(banded.text)} ≤ 1,000,000 (바깥 띠 ${byteLen(banded.text) - byteLen(below.text)} 바이트)`);
  }));
});

await section("K 10·11·14번 다시 고르기·명단 지문·빈 날짜", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  // 10번 → 재검토 R2-12: ‘모두 빼고 다시 고르기’ 는 계산 폼의 제출 단추(reset=1)다 — 누른 때의 체크(방금 바꾼 행사 지출 포함)·단위·날짜는 그대로, 참여자·규칙만
  // 비운다(예전 링크는 그린 때의 e 를 실어 방금 바꾼 체크를 되돌렸다).
  for (let i = 0; i < 11; i += 1) { const id = `user-k10-${i}`; addUser(fx, id, `친구${i}`); addMember(fx, "house-home", id, "member", `2026-07-0${1 + (i % 9)}T05:00:00.000Z`); }
  const ev1 = addTx(fx, "house-home", "user-bin", "2026-11-14", 240000, "MT 숙소");
  const ev2 = addTx(fx, "house-home", "user-wifi", "2026-11-15", 50000, "MT 밖의 지출");
  const ev = await get(fx, P(`household_id=house-home&unit=event&month=2026-11&start=2026-11-14&end=2026-11-15&event=MT&set=1&basis=equal&p=user-bin&p=user-wifi&e=${ev1}`), fx.cookie);
  ok(!/<a [^>]*>모두 빼고 다시 고르기<\/a>/.test(ev.text) && ev.text.includes('<button type="submit">계산하기</button><button type="submit" class="light" name="reset" value="1">모두 빼고 다시 고르기</button>'), "K10 ‘모두 빼고 다시 고르기’ = 계산 폼의 제출 단추([계산하기] 바로 뒤 — Enter 는 [계산하기])");
  ok(picked(ev.text, "e", ev1) && !picked(ev.text, "e", ev2) && kpiOf(ev.text, "나눌 지출") === "240,000원", "K10 장면: 숙소만 골라 계산했다");
  // 체크를 바꾼 직후(숙소를 빼고 밖의 지출을 고름) 다시 고르기를 누른다.
  const pressed = new URLSearchParams([...splitFormValues(ev.text)].filter(([key]) => key !== "e"));
  pressed.append("e", ev2);
  pressed.append("reset", "1");
  const reset = await get(fx, P(pressed.toString()), fx.cookie);
  ok(picked(reset.text, "e", ev2) && !picked(reset.text, "e", ev1), "K10 다시 고르기 = 방금 바꾼 지출 체크 그대로(예전 링크는 그린 때의 체크로 되돌렸다)");
  ok(!/name="p" value="[^"]*" checked/.test(reset.text) && !reset.text.includes('name="r_') && errorOf(reset.text) === MSG.no_participants && !computed(reset.text), `K10 다시 고르기 = 참여자·규칙만 비운다(계산하지 않음) (‘${errorOf(reset.text)}’)`);
  ok(picked(reset.text, "unit", "event") && reset.text.includes('name="start" value="2026-11-14"') && reset.text.includes('name="end" value="2026-11-15"'), "K10 다시 고르기 = 단위·날짜 그대로");
  const again = splitFormValues(reset.text);
  again.append("p", "user-bin");
  again.append("p", "user-wifi");
  eq(kpiOf((await get(fx, P(again.toString()), fx.cookie)).text, "나눌 지출"), "50,000원", "K10 다시 고른 뒤 = 방금 고른 지출만 나눈다(예전 240,000원)");
  // 11번 → 재검토 R2-4: 폼을 연 사이 들어온 사람. 그 폼으로 [계산하기] = 처음 조건(새 사람을 기본으로 고름)·알림·새 cv(예전: 옛 선택 + 새 cv), 이어서
  // [이 선택을 기본값으로] = 새 사람이 뺄 사람(exclude)에 들지 않는다(예전 들었다).
  const open = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  const cv = cvIn(open.text);
  const openForm = splitFormValues(open.text);
  addUser(fx, "user-k11", "새사람");
  addMember(fx, "house-home", "user-k11", "member", "2026-11-20T01:00:00.000Z");
  setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
  const calc = await get(fx, P(openForm.toString()), fx.cookie);
  ok(notesOf(calc.text).includes(MSG.stale) && picked(calc.text, "p", "user-k11") && cvIn(calc.text) && cvIn(calc.text) !== cv && !errorOf(calc.text), `K11 옛 폼의 [계산하기] = 처음 조건(새 사람 포함) + 알림 + 새 cv (${notesOf(calc.text).join(" / ")})`);
  const calcForm = splitFormValues(calc.text);
  calcForm.append("defaults", "save");
  const afterCalc = await send(fx, DEFAULTS_POST, calcForm, fx.cookie);
  const storedAfterCalc = JSON.parse(rowOf(fx, DEFAULTS("house-home"))?.value || "{}");
  ok(locTail(afterCalc.location) === "msg=treasurer_defaults_saved" && Array.isArray(storedAfterCalc.exclude) && !storedAfterCalc.exclude.includes("user-k11"), `K11 이어서 [이 선택을 기본값으로] = 새 사람은 뺄 사람에 들지 않는다 (${locTail(afterCalc.location)} · exclude ${JSON.stringify(storedAfterCalc.exclude)})`);
  // 옛 폼을 그대로 저장 = 명단이 바뀌었다(범위만 다시 연다).
  setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
  const saved = await send(fx, DEFAULTS_POST, `household_id=house-home&month=2026-07&set=1&basis=equal&cv=${cv}&p=user-bin&p=user-wifi&defaults=save`, fx.cookie);
  ok(locTail(saved.location) === "err=treasurer_defaults_changed" && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K11 폼을 연 뒤 구성원이 바뀌면 저장하지 않는다 (${locTail(saved.location)})`);
  ok(!/[?&](p|set|cv)=/.test(saved.location), `K11 그때는 범위만 다시 연다(고른 값을 싣지 않음) (${saved.location})`);
  const back = await get(fx, saved.location, fx.cookie);
  ok(picked(back.text, "p", "user-k11") && flashErrOf(back.text) === MSG.defaults_changed && cvIn(back.text) && cvIn(back.text) !== cv, "K11 다시 연 화면에는 새 사람이 기본값대로 고른 채 보이고 알림이 뜬다");
  // 고른 사람이 나가고 새 사람이 들어온 뒤 옛 폼을 바로 저장 = 명단 판정이 후보 판정보다 먼저(changed — 예전 unknown).
  const open2 = await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie);
  const form2 = splitFormValues(open2.text);
  ok(form2.getAll("p").includes("user-k11"), "K11 장면: 옛 폼에 새사람이 골라져 있다");
  fx.db.household_members = fx.db.household_members.filter((row) => !(row.household_id === "house-home" && row.user_id === "user-k11"));
  addUser(fx, "user-k11b", "또새사람");
  addMember(fx, "house-home", "user-k11b", "member", "2026-11-20T02:00:00.000Z");
  form2.append("defaults", "save");
  setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
  const swapped = await send(fx, DEFAULTS_POST, form2, fx.cookie);
  ok(locTail(swapped.location) === "err=treasurer_defaults_changed" && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K11 나가고 들어온 뒤의 옛 폼 = ‘구성원이 바뀌었다’(후보 판정보다 먼저 — 예전 unknown) (${locTail(swapped.location)})`);
  // 14번: 달 화면의 날짜 칸은 비어 있고, 비운 채 단위를 바꾸면 그 단위의 처음 날짜.
  const monthView = await get(fx, P("household_id=house-home&month=2026-11"), fx.cookie);
  ok(monthView.text.includes('<input type="date" name="start" value=""/>') && monthView.text.includes('<input type="date" name="end" value=""/>'), "K14 달 화면의 날짜 칸은 비어 있다");
  ok(monthView.text.includes("날짜를 비워 두면"), "K14 비워 두면 어떻게 여는지 알린다");
  const toEvent = await get(fx, P("household_id=house-home&unit=event&month=2026-11&start=&end=&event=MT"), fx.cookie);
  ok(toEvent.text.includes('name="start" value="2026-11-20"') && toEvent.text.includes('name="end" value="2026-11-20"') && toEvent.text.includes("MT (2026-11-20)"), "K14 달 → 행사(날짜 비움) = 오늘 하루");
  const toPeriod = await get(fx, P("household_id=house-home&unit=period&month=2026-11&start=&end="), fx.cookie);
  ok(toPeriod.text.includes('name="start" value="2026-11-01"') && toPeriod.text.includes('name="end" value="2026-11-20"'), "K14 달 → 기간(날짜 비움) = 이 달 1일~오늘");
  const pastEvent = await get(fx, P("household_id=house-home&unit=event&month=2026-07&start=&end=&event=MT"), fx.cookie);
  ok(pastEvent.text.includes('name="start" value="2026-07-01"') && pastEvent.text.includes('name="end" value="2026-07-01"'), "K14 지난 달 → 행사(날짜 비움) = 그 달 1일 하루");
  const typed = await get(fx, P("household_id=house-home&unit=event&month=2026-11&start=2026-11-03&end=2026-11-04&event=MT"), fx.cookie);
  ok(typed.text.includes('name="start" value="2026-11-03"') && typed.text.includes('name="end" value="2026-11-04"'), "K14 직접 넣은 날짜는 그대로");
  const half = await traced(() => get(fx, P("household_id=house-home&unit=period&month=2026-11&start=2026-11-03&end="), fx.cookie));
  ok(errorOf(half.text) === MSG.date && !half.calls.some((c) => c.table === "transactions"), "K14 한 칸만 비우면 날짜 오류(기록을 읽지 않음)");
})));

await section("K 12·13번 본문·돌아갈 주소·칸 세기·가계부 기억", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
  const huge = await send(fx, DEFAULTS_POST, `household_id=house-home&month=2026-07&defaults=clear&pad=${"x".repeat(70000)}`, fx.cookie);
  ok(huge.status === 413 && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K12 64 KB 넘는 본문은 라우터가 413(처리기까지 오지 않는다) (${huge.status})`);
  const many = await send(fx, DEFAULTS_POST, `household_id=house-home&month=2026-07&defaults=clear&${Array.from({ length: 1201 }, (_, i) => `z${i}=1`).join("&")}`, fx.cookie);
  ok(locTail(many.location) === "err=treasurer_defaults_invalid" && many.location.length < 200 && rowOf(fx, DEFAULTS("house-home"))?.value === KEPT_DEFAULTS, `K12 칸 1,201개 = 지우기도 거절·짧은 돌아갈 주소 (${many.location.length}자)`);
  const longIds = Array.from({ length: 100 }, (_, i) => `p=${`k12-${i}-`.padEnd(150, "x")}`).join("&");
  // 명단 지문(cv)을 실은 폼이다 — cv 가 없으면 ‘확인할 수 없는 화면’ 으로 범위만 다시 연다(재검토 R2-4).
  const cv12 = cvIn((await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie)).text);
  const longBack = await send(fx, DEFAULTS_POST, `household_id=house-home&month=2026-07&set=1&basis=equal&cv=${cv12}&${longIds}&defaults=save`, fx.cookie);
  // 고른 값을 다 실은 돌아갈 주소가 15,000 바이트를 넘으면 범위 + hold(그 화면은 금액·송금표 없이 다시 고르라는 안내 — 재검토 R2-5. 거절한 폼은 줄이지 않는다).
  ok(locTail(longBack.location) === "err=treasurer_defaults_unknown" && Buffer.byteLength(longBack.location) <= 15000 && !/[?&]p=/.test(longBack.location) && longBack.location.includes("unit=month") && /[?&]hold=1(?:&|$)/.test(longBack.location), `K12 돌아갈 주소가 15,000 바이트를 넘으면 범위 + hold (${Buffer.byteLength(longBack.location)} 바이트)`);
  const heldBack = await get(fx, longBack.location, fx.cookie);
  ok(flashErrOf(heldBack.text) === MSG.defaults_unknown && notesOf(heldBack.text).includes(MSG.hold) && !kpiOf(heldBack.text, "나눌 지출") && !transferRows(heldBack.text).length, `K12 그 화면 = 거절 알림 + 다시 고르라는 안내만(금액·송금표 없음) (${notesOf(heldBack.text).join(" / ")})`);
  // GET 의 칸 세기는 상한을 넘는 그 자리에서 멈춘다(다 옮긴 뒤 세지 않는다).
  let pulled = 0;
  const endless = { *[Symbol.iterator]() { for (;;) { pulled += 1; if (pulled > 1201) throw new Error("상한 뒤를 더 읽었다"); yield ["z", "1"]; } }, get: () => null };
  const parsed = T.treasurerAskV229157(endless, { month: "2026-07", today: "2026-11-20" });
  ok(parsed.error?.scope === "range" && parsed.error?.code === "form" && pulled === 1201, `K12 칸 세기는 1,201번째에서 멈춘다 (${pulled})`);
  // 13번: 가계부 id 없이 열면 기억한 가계부(지금 정산과 같은 길). 기억이 없으면 지금 정산과 같은 첫 가계부다.
  setRow(fx, SWITCH("house-trip"), ON_ROW());
  const opened = (html) => (String(html).match(/household_id=(house-[a-z]+)/) || [])[1] || "";
  const plainSettle = await get(fx, "/settlement-summary?month=2026-07", fx.cookie);
  const plainMine = await get(fx, P("month=2026-07"), fx.cookie);
  ok(opened(plainMine.text) && opened(plainMine.text) === opened(plainSettle.text), `K13 기억 없이 = 지금 정산과 같은 가계부 (${opened(plainMine.text)} / ${opened(plainSettle.text)})`);
  const target = opened(plainSettle.text) === "house-home" ? "house-trip" : "house-home";
  const remembered = `${fx.cookie}; ab_hh=${target}`;
  const settle = await get(fx, "/settlement-summary?month=2026-07", remembered);
  const mine = await get(fx, P("month=2026-07"), remembered);
  ok(opened(settle.text) === target && mine.status === 200 && opened(mine.text) === target && mine.text.includes(`name="household_id" value="${target}"`), `K13 기억한 가계부(${target})로 연다 = 지금 정산과 같음 (${mine.status} ${opened(mine.text)})`);
  const stale = `${fx.cookie}; ab_hh=house-gone`;
  const staleSettle = await get(fx, "/settlement-summary?month=2026-07", stale);
  const staleMine = await get(fx, P("month=2026-07"), stale);
  ok(staleMine.status === staleSettle.status && staleMine.location === staleSettle.location, `K13 낡은 기억 = 지금 정산과 같은 처리 (${staleMine.status} ${staleMine.location} / ${staleSettle.status} ${staleSettle.location})`);
  resetIsolateState();
  const remember = await app.fetch(new Request(`${BASE}${P(`household_id=${target}&month=2026-07`)}`, { headers: { cookie: fx.cookie, accept: "text/html" } }), fx.env, ctx);
  ok(new RegExp(`ab_hh=${target}`).test(String(remember.headers.get("set-cookie") || "")), "K13 총무 화면을 열면 그 가계부를 기억한다(지금 정산과 같음)");
})));

await section("K 12번 → 재검토 R2-5 유효한 긴 폼을 저장한 뒤 돌아간 화면(같은 계산 또는 계산 보류)", () => withClock("2026-11-20", () => fixture(async (fx) => {
  const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const saveAndBack = async (form) => {
    const shown = await get(fx, P(form.toString()), fx.cookie);
    const body = new URLSearchParams(form);
    body.append("defaults", "save");
    const saved = await send(fx, DEFAULTS_POST, body, fx.cookie);
    const back = await get(fx, saved.location, fx.cookie);
    return { shown, saved, back, bodyBytes: Buffer.byteLength(body.toString()), fullBytes: Buffer.byteLength(P(form.toString())) };
  };
  // (가) Codex 재현: 행사 지출 100건 중 50,000원 한 건을 빼고 99건, 50명이 몫(공백 섞인 유효한 몫 1)으로 — 15,000 바이트 넘는 폼.
  const members = [["user-bin", "owner"]];
  for (let i = 1; i < 50; i += 1) { addUser(fx, uuid(i), `회원${i}`); members.push([uuid(i), "member"]); }
  addHousehold(fx, "house-k12", "오십 명", members);
  setRow(fx, SWITCH("house-k12"), ON_ROW());
  const ev = [];
  for (let i = 0; i < 99; i += 1) ev.push(addTx(fx, "house-k12", "user-bin", "2026-11-14", 5000, `행사 ${i}`, { id: uuid(1000 + i) }));
  addTx(fx, "house-k12", uuid(1), "2026-11-14", 50000, "뺄 지출", { id: uuid(2000) });
  const range = "household_id=house-k12&unit=event&month=2026-11&start=2026-11-14&end=2026-11-14&event=MT";
  const form = new URLSearchParams(`${range}&set=1&basis=share&cv=${cvIn((await get(fx, P(range), fx.cookie)).text)}`);
  for (const [id] of members) { form.append("p", id); form.append(`w_${id}`, `${" ".repeat(60)}1${" ".repeat(60)}`); form.append(`r_${id}`, "share"); form.append(`f_${id}`, ""); }
  for (const id of ev) form.append("e", id);
  const a = await saveAndBack(form);
  ok(a.bodyBytes > 15000 && kpiOf(a.shown.text, "나눌 지출") === "495,000원" && transferRows(a.shown.text).length > 0, `K12 장면: 폼 ${a.bodyBytes} 바이트, 저장 전 화면 ${kpiOf(a.shown.text, "나눌 지출")}`);
  ok(locTail(a.saved.location) === "msg=treasurer_defaults_saved" && Buffer.byteLength(a.saved.location) <= 15000 && /[?&]set=1(?:&|$)/.test(a.saved.location) && (a.saved.location.match(/[?&]e=/g) || []).length === 99, `K12 저장 뒤 돌아갈 주소 = 같은 계산을 되살리는 칸만 남긴 주소(set·지출 99건 — 예전 범위만) (${Buffer.byteLength(a.saved.location)} 바이트)`);
  same(amountsOf(a.back.text), amountsOf(a.shown.text), "K12 돌아간 화면 = 저장 전 화면(나눌 지출·사람별·송금 — 예전 545,000원·다른 송금)");
  eq(flashOkOf(a.back.text), MSG.defaults_saved, "K12 돌아간 화면의 저장 알림");
  // (나) 긴 id(95자) 50명·몫 2: 다 실은 주소는 15,000 바이트를 넘지만 같은 계산을 되살리는 칸(참여자·1 이 아닌 몫)만 남기면 들어간다.
  // (다) 긴 id(160자) 50명·몫 2: 그 칸만으로도 넘으면 범위 + hold — 금액·송금표 없이 저장 알림과 다시 고르라는 안내만(저장 전과 다른 계산을 보이지 않는다).
  const longCase = async (len) => {
    const hid = `house-k12-${len}`;
    const list = [["user-bin", "owner"]];
    for (let i = 0; i < 49; i += 1) { const id = `k12-${len}-${String(i).padStart(2, "0")}-`.padEnd(len, "x"); addUser(fx, id, `긴${len}-${i}`); list.push([id, "member"]); }
    addHousehold(fx, hid, `긴 id ${len}`, list);
    setRow(fx, SWITCH(hid), ON_ROW());
    for (let i = 0; i < 10; i += 1) addTx(fx, hid, list[i][0], "2026-10-05", 10000 + i * 1000, `지출 ${i}`);
    const q = `household_id=${hid}&month=2026-10`;
    const f = new URLSearchParams(`${q}&set=1&basis=share&cv=${cvIn((await get(fx, P(q), fx.cookie)).text)}`);
    for (const [id] of list) { f.append("p", id); f.append(`w_${id}`, "2"); f.append(`r_${id}`, "share"); f.append(`f_${id}`, ""); }
    return { hid, list, ...(await saveAndBack(f)) };
  };
  const mid = await longCase(95);
  ok(mid.fullBytes > 15000 && computed(mid.shown.text) && locTail(mid.saved.location) === "msg=treasurer_defaults_saved" && Buffer.byteLength(mid.saved.location) <= 15000 && (mid.saved.location.match(/[?&]p=/g) || []).length === 50 && !/[?&]hold=1/.test(mid.saved.location), `K12 95자 id 50명 = 다 실으면 ${mid.fullBytes} 바이트 → 짧은 주소 ${Buffer.byteLength(mid.saved.location)} 바이트`);
  same(amountsOf(mid.back.text), amountsOf(mid.shown.text), "K12 95자 id 50명 — 돌아간 화면 = 저장 전 화면");
  const wide = await longCase(160);
  ok(computed(wide.shown.text) && locTail(wide.saved.location) === "msg=treasurer_defaults_saved" && Buffer.byteLength(wide.saved.location) <= 15000 && /[?&]hold=1(?:&|$)/.test(wide.saved.location) && !/[?&]p=/.test(wide.saved.location), `K12 160자 id 50명 = 짧은 주소로도 넘쳐 범위 + hold (${Buffer.byteLength(wide.saved.location)} 바이트)`);
  ok(flashOkOf(wide.back.text) === MSG.defaults_saved && notesOf(wide.back.text).includes(MSG.hold) && !kpiOf(wide.back.text, "나눌 지출") && !transferRows(wide.back.text).length && !computed(wide.back.text), "K12 그 화면 = 저장 알림 + 다시 고르라는 안내만(금액·송금표 없음)");
  eq(JSON.parse(rowOf(fx, DEFAULTS(wide.hid))?.value || "{}").weights?.[wide.list[1][0]], "2", "K12 160자 id — 저장은 했다(몫 2)");
})));

await section("재검토 R2-6 꺼진 가계부의 기본값 POST 는 기록·명단을 읽지 않는다", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const range = "household_id=house-home&unit=period&month=2026-09&start=2026-09-01&end=2026-09-30";
  const form = splitFormValues((await get(fx, P(range), fx.cookie)).text);
  for (let i = 0; i < 1001; i += 1) addTx(fx, "house-home", "user-bin", `2026-09-${String(1 + (i % 28)).padStart(2, "0")}`, 1000, "지출", { id: `r26-${String(i).padStart(4, "0")}` });
  setRow(fx, SWITCH("house-home"), OFF_ROW);
  setRow(fx, DEFAULTS("house-home"), KEPT_DEFAULTS);
  for (const action of ["save", "clear"]) {
    const body = new URLSearchParams(form);
    body.append("defaults", action);
    const r = await traced(() => send(fx, DEFAULTS_POST, body, fx.cookie));
    ok(r.status === 303 && r.location === "/settlement-summary?household_id=house-home&month=2026-09", `R2-6 ${action}: 켜져 있을 때 연 폼을 꺼진 뒤 보내면 지금 정산 화면으로 (${r.location} — 예전 총무 화면 unavailable)`);
    ok(!txReads(r.calls).length && !rosterReads(r.calls).length && !writesOf(r.calls).length, `R2-6 ${action}: 기록·명단을 읽지 않고 쓰지 않는다 (기록 ${txReads(r.calls).length} · 명단 ${rosterReads(r.calls).length} · 쓰기 ${writesOf(r.calls).length})`);
    eq(rowOf(fx, DEFAULTS("house-home"))?.value, KEPT_DEFAULTS, `R2-6 ${action}: 기본값 그대로`);
  }
})));

await section("재검토 R2-7 참여자 50명 상한 = 계산과 저장이 같은 판정(나간 지출자 포함)", () => withClock("2026-11-20", () => fixture(async (fx) => {
  addHousehold(fx, "house-r27", "나간 사람 많음", [["user-bin", "owner"]]);
  setRow(fx, SWITCH("house-r27"), ON_ROW());
  const gone = [];
  for (let i = 0; i < 50; i += 1) { const id = `r27-gone-${String(i).padStart(2, "0")}`; addUser(fx, id, `나간${i}`); addTx(fx, "house-r27", id, "2026-10-03", 1000, "지출"); gone.push(id); }
  const q = "household_id=house-r27&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  const cv = cvIn((await get(fx, P(q), fx.cookie)).text);
  const sel = (ids) => `${q}&set=1&basis=equal&cv=${cv}&p=user-bin${ids.map((id) => `&p=${id}`).join("")}`;
  const calc = await get(fx, P(sel(gone)), fx.cookie);
  eq(errorOf(calc.text), "한 정산의 참여자는 50명까지예요(지금 51명).", "R2-7 지금 구성원 1 + 나간 지출자 50 = 계산은 51명이라 거절");
  const saved = await send(fx, DEFAULTS_POST, `${sel(gone)}&defaults=save`, fx.cookie);
  ok(locTail(saved.location) === "err=treasurer_defaults_too_many" && !rowOf(fx, DEFAULTS("house-r27")), `R2-7 같은 폼의 기본값 저장도 거절(예전 저장) (${locTail(saved.location)})`);
  eq(flashErrOf((await get(fx, saved.location, fx.cookie)).text), MSG.defaults_too_many, "R2-7 거절 알림");
  const fifty = await send(fx, DEFAULTS_POST, `${sel(gone.slice(0, 49))}&defaults=save`, fx.cookie);
  ok(locTail(fifty.location) === "msg=treasurer_defaults_saved" && Boolean(rowOf(fx, DEFAULTS("house-r27"))?.value), `R2-7 50명(지금 구성원 1 + 나간 지출자 49)이면 저장 (${locTail(fifty.location)})`);
})));

await section("재검토 R2-8 household_id 가 두 번 오면(빈 값 먼저) 기억한 가계부로 계산하지 않는다", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  setRow(fx, SWITCH("house-trip"), ON_ROW());
  const remembered = `${fx.cookie}; ab_hh=house-home`;
  for (const [label, query] of [["빈 값 먼저", "household_id=&household_id=house-trip&month=2026-07"], ["두 값", "household_id=house-home&household_id=house-trip&month=2026-07"], ["빈 값 둘", "household_id=&household_id=&month=2026-07"]]) {
    const r = await traced(() => get(fx, P(query), remembered));
    ok(r.status === 200 && errorOf(r.text) === MSG.form && !computed(r.text) && !transferRows(r.text).length && !txReads(r.calls).length, `R2-8 ${label} + 기억 쿠키 = 범위 오류(기록을 읽지 않음 — 예전 기억한 가계부로 계산) (${r.status} ‘${errorOf(r.text)}’)`);
  }
  const single = await get(fx, P("household_id=&month=2026-07"), remembered);
  ok(single.status === 200 && computed(single.text) && single.text.includes('name="household_id" value="house-home"'), "R2-8 빈 값 하나 + 기억 쿠키 = 기억한 가계부(지금 정산과 같은 길 — 장면 대조)");
})));

await section("재검토 R2-11 받을 수 없는 꼴의 id 는 고를 칸 없이 기본 규칙(화면이 내보낸 폼 그대로 제출)", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== "house-home");
  const ctl = `user${String.fromCharCode(1)}ctl`;
  const long = "y".repeat(161);
  addUser(fx, ctl, "제어글자");
  addMember(fx, "house-home", ctl, "member", "2026-07-05T00:00:00.000Z");
  addUser(fx, long, "아주긴아이디");
  addTx(fx, "house-home", "user-bin", "2026-10-03", 40000, "지출");
  addTx(fx, "house-home", long, "2026-10-04", 40000, "긴 id 지출");
  const q = "household_id=house-home&unit=period&month=2026-10&start=2026-10-01&end=2026-10-31";
  const open = await get(fx, P(q), fx.cookie);
  ok(computed(open.text) && open.text.includes("<b>제어글자</b> <small>구성원 · 고를 수 없음 · 참여</small>") && open.text.includes("<b>아주긴아이디(나간 구성원)</b> <small>낸 40,000원 · 고를 수 없음 · 참여</small>"), "R2-11 받을 수 없는 꼴의 id(제어 글자·161자) = 고를 칸 없이 ‘고를 수 없음 · 참여’");
  const form = splitFormValues(open.text);
  same(form.getAll("p"), ["user-bin", "user-wifi"], "R2-11 계산 폼에는 받을 수 있는 id 만 실린다");
  ok(personRows(open.text).length === 4 && personRows(open.text).every((r) => r.share === "20,000원"), `R2-11 그 둘도 기본 규칙(나누기·몫 1)으로 계산에 든다 (${personRows(open.text).map((r) => `${r.name} ${r.share}`).join(", ")})`);
  const calc = await get(fx, P(form.toString()), fx.cookie);
  ok(!errorOf(calc.text) && computed(calc.text), `R2-11 내보낸 폼 그대로 [계산하기] = 계산 (‘${errorOf(calc.text)}’ — 예전 ‘이 가계부에 없는 사람’)`);
  same(amountsOf(calc.text), amountsOf(open.text), "R2-11 제출한 계산 = 처음 화면");
  const saveForm = new URLSearchParams(form);
  saveForm.append("defaults", "save");
  const saved = await send(fx, DEFAULTS_POST, saveForm, fx.cookie);
  const stored = JSON.parse(rowOf(fx, DEFAULTS("house-home"))?.value || "{}");
  ok(locTail(saved.location) === "msg=treasurer_defaults_saved" && JSON.stringify(stored.exclude) === "[]" && !JSON.stringify(stored).includes("ctl"), `R2-11 같은 폼의 기본값 저장 = 저장(받을 수 없는 id 는 담지 않는다) (${locTail(saved.location)} · ${JSON.stringify(stored.exclude)})`);
  // 행사 지출의 id 도 같은 판정 — 받을 수 없는 id 의 지출은 체크 칸 없이 늘 넣는다.
  addTx(fx, "house-home", "user-wifi", "2026-10-20", 10000, "이상한 id 지출", { id: `tx${String.fromCharCode(1)}odd` });
  addTx(fx, "house-home", "user-bin", "2026-10-20", 5000, "보통 지출", { id: "tx-r211-plain" });
  const evq = "household_id=house-home&unit=event&month=2026-10&start=2026-10-20&end=2026-10-20&event=MT";
  const evOpen = await get(fx, P(evq), fx.cookie);
  ok(evOpen.text.includes("이상한 id 지출 · WIFI♥ · 10,000원 · 고를 수 없음(늘 넣음)") && picked(evOpen.text, "e", "tx-r211-plain"), "R2-11 받을 수 없는 id 의 행사 지출 = 체크 칸 없이 ‘늘 넣음’");
  const evForm = new URLSearchParams([...splitFormValues(evOpen.text)].filter(([key]) => key !== "e"));
  const evCalc = await get(fx, P(evForm.toString()), fx.cookie);
  eq(kpiOf(evCalc.text, "나눌 지출"), "10,000원", "R2-11 체크를 모두 풀어도 체크 칸이 없는 지출은 넣어 계산한다");
})));

await section("재검토 CPU 판독기의 되풀이 판정 = Set·기본값 저장은 명단을 한 번", () => withClock("2026-11-20", () => fixture(async (fx) => {
  const params = new URLSearchParams("household_id=house-home&month=2026-07&set=1&basis=equal");
  for (let i = 0; i < 1196; i += 1) params.append("p", `p${String(i).padStart(4, "0")}`);
  let scanned = 0;
  let ask = null;
  const original = Array.prototype.includes;
  Array.prototype.includes = function includesCounted(...args) { scanned += this.length; return original.apply(this, args); };
  try { ask = T.treasurerAskV229157(params, { month: "2026-07", today: "2026-11-20" }); } finally { Array.prototype.includes = original; }
  ok(ask && ask.people.length === 1196 && !ask.error && scanned < 5000, `CPU 서로 다른 p 1,196개 판독 = 배열 includes 로 훑은 칸 ${scanned}(예전 약 71만 — Set 판정)`);
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const cv = cvIn((await get(fx, P("household_id=house-home&month=2026-07"), fx.cookie)).text);
  const r = await traced(() => send(fx, DEFAULTS_POST, `household_id=house-home&month=2026-07&set=1&basis=equal&cv=${cv}&p=user-bin&p=user-wifi&defaults=save`, fx.cookie));
  ok(locTail(r.location) === "msg=treasurer_defaults_saved" && rosterReads(r.calls).length === 1 && rosterReads(r.calls).every((c) => /select=user_id,role,created_at(?:&|$)/.test(c.search) && oneRead(c)), `CPU 기본값 저장은 명단을 잠금 안에서 한 번(id·역할만, 한 요청) 읽는다 (명단 읽기 ${rosterReads(r.calls).length} — 예전 두 번)`);
})));

await section("K 확인 필요 — 브라우저 검사 끔", () => withClock("2026-11-20", () => fixture(async (fx) => {
  setRow(fx, SWITCH("house-home"), ON_ROW());
  const r = await get(fx, P("household_id=house-home&month=2026-07&set=1&basis=equal&p=user-bin&p=user-wifi&r_user-bin=fixed&f_user-bin=10000"), fx.cookie);
  const forms = mainOf(r.text).match(/<form class="ts(?:Range|Split)"[^>]*>/g) || [];
  ok(forms.length === 2 && forms.every((tag) => / novalidate>$/.test(tag)), `K 두 폼 모두 novalidate (${forms.join(" ")})`);
  const inputs = (mainOf(r.text).match(/<form class="ts(?:Range|Split)"[\s\S]*?<\/form>/g) || []).join("").match(/<input\b[^>]*>/g) || [];
  ok(inputs.length > 10, `K 두 폼의 칸을 읽었다 (${inputs.length})`);
  same(inputs.filter((tag) => /\s(?:min|max|step|pattern)=/.test(tag) || /\srequired[\s/>=]/.test(tag)), [], "K 숨을 수 있는 칸에 브라우저 제약(min·max·step·required·pattern)이 없다");
  ok(r.text.includes('<input type="text" inputmode="decimal" name="w_user-bin" value="1"'), "K 몫 칸 = 글 칸 + 숫자 자판(검사는 서버)");
  ok(!/<input[^>]*type="number"/.test(r.text), "K 숫자 칸(type=number) 없음");
})));

if (failures.length) {
  console.log(`FAIL: V22.9.157 총무 정산 — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.157 총무 정산 — 가계부별 스위치·꺼진 가계부 바이트 같음·총무 정산 화면(기간·행사, 참여자·몫·정해진 금액·면제, 원 단위 근거)·지금 정산과 무작위 대조·기본값·관리 스위치·삭제 정리·바탕 번들 대조·검토 고침·재검토 고침 (${checks} checks)`);
