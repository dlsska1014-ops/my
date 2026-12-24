// V22.9.160 웹 화면 스크립트 고침 검사.
// 근거: 12-05 외부 검토·실사용 기록 확인(W1~W4·W6·W7·N2·K2d·D4)과 추적표 V159:F-37. 장면마다 기대값을 두고, 클라이언트 스크립트는 서버가 내주는
// 1년 캐시 자산(…-v229160.js)에서 그 함수를 잘라 가짜 DOM(lib-fake-dom-v229160.mjs)에서 그대로 돌린다. 클라이언트 fetch 는 같은 Worker(app.fetch)·
// 같은 픽스처 DB 로 보낸다(운영 DB·망 없음).
//   W1 즐겨찾기 = 기록 번호: 같은 날·같은 금액·같은 메모 두 건 중 누른 기록만 별, 저장 본문의 record_id, 옛 표식(날짜|구분|금액|메모)은 꼭 하나면 그 기록·
//      여럿이면 별을 켜지 않고 알림, 기록 번호로 다시 켜면 옛 항목을 바꿈.
//   W2 검색·즐겨찾기 링크로 온 기록: 기록 번호가 있으면 그 행만(지운 기록 = ‘지워졌거나 볼 수 없는 기록이에요.’), 번호 없는 옛 링크는 제목·금액·날짜가
//      모두 같은 행이 꼭 하나일 때만 강조.
//   W3 즐겨찾기 읽기 실패 = ‘불러오지 못했어요’ + 다시 시도, 저장 실패 = 서버 문구(role=status)·별 되돌림, 결과 모름(db_write_unknown·연결 끊김) = 다시 읽어
//      실제 상태로, 마지막 별을 끄면 목록을 다시 그림.
//   W4 빠른 입력: 입력 칸 없는 화면에서 연 시트 → 주소의 quick·qf·#quick 을 지우고, 닫으면 연 화면으로(방문 기록 한 칸 뒤로 또는 그 주소로 바꿔 열기) 돌아가
//      연 단추에 초점. 바꾼 짝 글자·바깥 주소는 따르지 않음. 겹친 창(빠른 입력·검색·알림)은 Esc 한 번에 맨 위 하나만.
//   W6 금액 가리기의 제목: 금액 낱말이 든 제목만 두 벌(원래 제목·분류명) — 홈·거래내역·검색 API·즐겨찾기 API 가 같은 규칙. ‘버스 7300’(금액 7,300)은
//      가리고 ‘7300번 버스’(금액 1,500)·‘2호선’·‘7층 식당’ 은 그대로. 가리기 정규식은 넓히지 않는다.
//   W7 검색 결과의 목록 항목 역할은 행에(링크 역할을 덮지 않음), 생활비 리포트의 고르지 않은 기간 탭 대비 4.5:1 이상(밝은·어두운 테마).
//   N2 즐겨찾기 표식을 달 행([data-fav-key])이 없는 화면은 즐겨찾기를 읽지 않음.
//   K2d 결제수단 낱말 메모 정리(‘피자 17000 계좌’ → 메모 ‘피자’) — 카카오 저장과 웹 빠른 입력이 같은 함수, 금액·날짜는 그대로.
//   D4 구독 계산표: 월 구독 한 행이 30일 구간 안의 청구를 모두 셈(2/1 기준 2/1·3/1), 월 환산은 한 번, ‘같은 구독은 한 행’ 안내·같은 이름 두 행 알림.
//   F-37 예산 편집기 저장 띠의 칸 이름 = ‘계획 차액(예상 수입 − 지출 예산)’(스크립트 문장 포함).
//   자산: 바뀐 1년 캐시 자산 여덟과 계산표 아홉은 새 주소(v229160), 옛 주소는 옛 바이트 그대로(sha256 고정).
//   Codex 1차 검토 고침(12-05): C1 결제일 당일 해지 확인(2월·윤년·말일), C2 정확히 64자인 옛 표식(온전함 = 전체 일치만, 잘렸을 수 있음 = 후보 수만),
//      C3 번호 없는 링크(구분·금액 부호·빠진 칸), C4·C5 금액 앞 물건 이름·띄어 쓴 결제 말, C6·C7 겹친 저장·늦은 응답·200 의 읽지 못한 본문,
//      C8 읽지 못한 뒤 검색 결과의 알림·별 막기, C9 옛 표식 맞춰 보기의 기록 읽기 횟수, C10 날짜 상세 위 검색의 Esc, C12 돌아갈 주소의 출처·시각,
//      C13 정규화한 제목·수량 단위, C14 행 읽기 이름·분류 동그라미, C15 활동 목록·날짜 상세·열린 상세 시트의 대체 제목. 검사 T1~T6: 번호 없는 링크 장면,
//      결과 모름 장면(서버에 없음·본문 못 읽음·응답 순서 바뀜), Esc 장면의 날짜 상세·방문 기록 따라가기, 원문만 있는 행 따로, K2d·D4 입력, 계산표 sha256 고정.
//   Codex 재검토 고침(12-05): R1 64번째 글자가 공백인 옛 표식(저장 그대로·끝 공백이 지워진 63자·잘린 스냅숏·POST — 다른 기록 번호·강조 없음), R2 확인된 결제 표현만
//      통째로 지우고 그 밖은 운영 메모(금액이 앞에 온 물건 이름 — 웹·카카오 1:1·단톡방 저장 행), R3 겹친 저장의 성공·거절 뒤 서버 목록 확정, R4 0건 검색 결과의
//      즐겨찾기 읽기 실패 안내, R5 오래 열어 둔 시트는 그 자리에서 닫기, R6 전각·한글 자릿수 수량, R7 계산표 상태 칸 = 해지 입력. 검사 R8 처리기 없는 거부 자기 검사,
//      R9 붙잡은 요청과 기다릴 요청 나누기(650 ms 요청), R10 위 장면들, R11(validate-v229138-quick-sheet D-4 범위).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { BASE, app, ctx, fixture, intercept, failure, page, api, skill, withClock } from "./lib-audit-v22934.mjs";
import { createWindow, bodyOf, FETCH_WAIT_TIMEOUTS } from "./lib-fake-dom-v229160.mjs";
import { cleanInputMemo, detectInputPayment, normalizeInputText } from "../src/modules/client/shared-input-nlu.js";
import { moneyTokenSpans } from "../src/modules/client/shared-input-parsers.js";
import { worksheetComputeV229106 } from "../src/modules/public/worksheet-calculations.js";
import { PUBLIC_WORKSHEETS_V229106 } from "../src/modules/public/worksheet-pages.js";
import { renderHomeV2MsgV229150, transactionTitlePrivacyV229160 } from "../src/modules/my/home-v2-render-v229150.js";

const failures = [];
let checks = 0;
const ok = (cond, label) => { checks += 1; if (!cond) failures.push(label); return !!cond; };
const eq = (actual, expected, label) => { checks += 1; const a = JSON.stringify(actual), e = JSON.stringify(expected); if (a !== e) failures.push(`${label} (실제 ${a} · 기대 ${e})`); return a === e; };
// 화면 스크립트(가짜 DOM 안)의 처리되지 않은 promise 거부는 실제 브라우저처럼 프로세스를 멈추지 않고 모았다가 끝에서 실패로 센다
// (고침이 되돌아가 스크립트가 비동기로 던져도 뒤 장면까지 센다 — 변이 C7a 는 예전에 여기서 TypeError 로 멈췄다). 검사 자신의 거부도 같은 줄에 남는다.
const unhandled = [];
process.on("unhandledRejection", (reason) => { unhandled.push(String((reason && reason.stack) || reason).split("\n")[0].slice(0, 200)); });
const sha = (text) => createHash("sha256").update(text).digest("hex");
const strip = (s) => String(s || "").replace(/\s+/g, " ").trim();
const HH = "house-home";
const HOME = `/app?month=2026-07&household_id=${HH}`;
const tx = (o) => ({ household_id: HH, user_id: "user-bin", type: "expense", category: "식비", source: "web", ...o });

// ── 서버가 내주는 자산·클라이언트 함수 ────────────────────────────────────────────────
async function served(fx, path) {
  const res = await app.fetch(new Request(`${BASE}${path}`), fx.env, ctx);
  const bytes = Buffer.from(await res.arrayBuffer());
  return { status: res.status, cache: res.headers.get("cache-control") || "", etag: res.headers.get("etag") || "", disposition: res.headers.get("content-disposition") || "", bytes, text: bytes.toString("utf8") };
}
function sliceMain(bundle, name, nextName) {
  const start = bundle.indexOf(`(function ${name}(`);
  const end = nextName ? bundle.indexOf(`(function ${nextName}(`, start + 1) : bundle.length;
  if (start < 0 || end < 0) throw new Error(`main ${name} not found`);
  return bundle.slice(start, end);
}
const M = {};
async function loadMains(fx) {
  if (M.SEARCH) return M;
  const v5 = await served(fx, "/assets/accountbook-v5-v229160.js");
  M.v5 = v5.text;
  M.SEARCH = sliceMain(v5.text, "accountbookSearchClientMain", "accountbookNotifClientMain");
  M.NOTIF = sliceMain(v5.text, "accountbookNotifClientMain", "accountbookFavRowsClientMain");
  M.FAVROWS = sliceMain(v5.text, "accountbookFavRowsClientMain", "accountbookSidebarDashboardClientMain");
  M.QUICK = sliceMain(v5.text, "accountbookQuickInputClientMain", "accountbookDayDetailClientMain");
  // Codex 1차 T3·C14·C15: 날짜 상세·활동 목록·거래 상세·분류 동그라미(묶음 안 차례: … 빠른 입력 > 날짜 상세 > 활동 목록 > 저장 알림 > 챌린지 > 거래 상세 > 둘러보기 > 분류 동그라미).
  M.DAY = sliceMain(v5.text, "accountbookDayDetailClientMain", "accountbookActivityRailClientMain");
  M.RAIL = sliceMain(v5.text, "accountbookActivityRailClientMain", "accountbookSaveFeedbackClientMain");
  M.DETAIL = sliceMain(v5.text, "accountbookDetailExperienceClientMain", "accountbookTourClientMain");
  M.CIRCLE = sliceMain(v5.text, "accountbookCategoryCircleClientMain", null);
  const a = v5.text.indexOf('(function(){try{if(!document.getElementById("abV5Search"))');
  M.OVERLAYS = v5.text.slice(a, v5.text.indexOf("(function accountbookCelebrationClientMain(", a));
  return M;
}
// 클라이언트 fetch → 같은 Worker·같은 픽스처 DB. 요청을 적어 둔다. override 가 응답(또는 throw)을 주면 그것을 쓴다.
// Codex 재검토 R9: 응답을 일부러 붙잡는 override 는 붙잡는 promise 를 hold(…) 로 감싼다 — 그동안만 flush 가 이 요청을 기다리지 않는다(나머지 요청은 끝날 때까지 기다린다).
function clientFetchFor(fx, requests, override = null) {
  return async (url, init = {}, { location, hold }) => {
    const full = new URL(url, location.href).href;
    const method = String(init.method || "GET").toUpperCase();
    requests.push({ method, url: full.replace(BASE, ""), body: init.body ? String(init.body) : "" });
    const real = async () => {
      const headers = { cookie: fx.cookie, accept: "application/json", ...(init.headers || {}) };
      if (method !== "GET") Object.assign(headers, { origin: BASE, "sec-fetch-site": "same-origin" });
      const res = await app.fetch(new Request(full, { method, headers, body: init.body }), fx.env, ctx);
      const text = await res.text();
      return { ok: res.ok, status: res.status, json: async () => JSON.parse(text), text: async () => text };
    };
    if (override) { const o = await override({ url: new URL(full), method, init, real, hold: hold || ((p) => p) }); if (o) return o; }
    return real();
  };
}
const fakeResponse = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
async function openPage(fx, path, { mobile = true, override = null, session = null, before = null, mains = [], mutations = false } = {}) {
  const requests = [];
  const shown = await page(fx, path);
  const w = createWindow({ url: `${BASE}${path}`, bodyHtml: bodyOf(shown.html), fetch: clientFetchFor(fx, requests, override), mobile, session, mutations });
  if (before) before(w);
  for (const src of mains) w.run(src);
  await w.flush(100);
  return { w, requests, html: shown.html, status: shown.status };
}
const searchMains = () => [M.OVERLAYS, M.SEARCH];
const resultRows = (w) => w.doc.querySelectorAll(".abV5SearchRow").map((row) => {
  const a = row.querySelector("a.abV5SearchRowLink"); const star = row.querySelector(".abV5SearchFav");
  return { row, a, star, memo: strip(row.querySelector(".abV5SearchRowMain b")?.textContent), meta: strip(row.querySelector(".abV5SearchRowMain small")?.textContent), note: strip(row.querySelector(".abV5SearchFavNote")?.textContent), fav: !!star?.classList.contains("isFav"), href: a?.getAttribute("href") || "" };
});
const resultsText = (w) => strip(w.doc.getElementById("abV5SearchResults")?.textContent);
const abidOf = (href) => new URL(href, BASE).searchParams.get("abid");
async function openSearch(w, query = "") {
  w.key("k", { ctrlKey: true });
  await w.flush(200);
  if (query) { w.input(w.doc.getElementById("abV5SearchInput"), query); await w.flush(1200); }
}
const posts = (requests) => requests.filter((r) => r.method === "POST" && r.url.startsWith("/u/api/favorites"));
const favGets = (requests) => requests.filter((r) => r.method === "GET" && r.url.startsWith("/u/api/favorites"));
const legacyKey = "2026-07-04|expense|148000|주말 장보기";
const legacyBody = { household: HH, id: legacyKey, tx: { id: legacyKey, type: "expense", amount: 148000, memo: "주말 장보기", category: "식비", payment_method: "국민카드", transaction_date: "2026-07-04", month: "2026-07" } };
const cashTwin = () => tx({ id: "probe-cash-148", transaction_date: "2026-07-04", amount: 148000, memo: "주말 장보기", payment_method: "현금", raw_text: "주말 장보기 148000 현금", created_at: "2026-07-04T01:00:00.000Z" });
const scene = (task) => withClock("2026-07-16", () => fixture(async (fx) => { await loadMains(fx); return task(fx); }));

// ── 가짜 DOM 자기 검사(Codex 재검토 R8·R9) ───────────────────────────────────────────
// R8: 창의 fetch 가 돌려준 promise 를 화면 스크립트가 처리하지 않으면 처리되지 않은 거부로 세져야 끝의 ‘거부 없음’ 검사가 뜻이 있다
// (예전 가짜 DOM 은 추적용 처리기를 붙인 같은 promise 를 돌려줘 0건이었다). 일부러 낸 거부는 센 뒤 목록에서 뺀다.
{
  const settle = async () => { for (let k = 0; k < 3; k += 1) await new Promise((r) => setImmediate(r)); };
  const failing = async () => { throw new TypeError("가짜 연결 끊김(자기 검사)"); };
  const before = unhandled.length;
  const bare = createWindow({ url: `${BASE}/app`, fetch: failing });
  bare.run('void fetch("/fixture");');
  await bare.flush(100);
  await settle();
  const seen = unhandled.slice(before);
  unhandled.splice(before);
  eq([seen.length, /가짜 연결 끊김/.test(seen[0] || "")], [1, true], "R8 자기 검사: 화면 스크립트가 처리하지 않은 실패 요청 한 건 = 처리되지 않은 거부 한 건");
  const handled = createWindow({ url: `${BASE}/app`, fetch: failing });
  handled.run('fetch("/fixture").catch(function () { window.__caught = true; });');
  await handled.flush(100);
  await settle();
  const extra = unhandled.slice(before);
  unhandled.splice(before);
  eq([extra.length, handled.win.__caught], [0, true], "R8 자기 검사: 처리한 실패 요청은 세지 않음");
}
// R9: flush 는 붙잡지 않은 요청이 끝날 때까지(시간 상한이 아니라 끝났다는 신호로) 기다리고, 장면이 hold 로 붙잡은 요청은 기다리지 않는다.
{
  const slowFetch = () => new Promise((resolve) => setTimeout(() => resolve(fakeResponse(200, { ok: true })), 650));
  const slow = createWindow({ url: `${BASE}/app`, fetch: slowFetch });
  slow.run('fetch("/slow").then(function (r) { return r.json(); }).then(function () { window.__slowDone = true; });');
  await slow.flush(100);
  eq([slow.win.__slowDone, slow.pendingFetches?.()], [true, { awaited: 0, held: 0 }], "R9 자기 검사: 650 ms 걸리는 요청도 flush 가 끝날 때까지 기다림(단언 전에 끝남)");
  let release = null;
  const gate = new Promise((resolve) => { release = resolve; });
  const heldWin = createWindow({ url: `${BASE}/app`, fetch: async (_url, _init, { hold } = {}) => { await (hold ? hold(gate) : gate); return fakeResponse(200, { ok: true }); } });
  heldWin.run('fetch("/held").then(function () { window.__heldDone = true; });');
  await heldWin.flush(100);
  eq([heldWin.win.__heldDone, heldWin.pendingFetches?.()], [undefined, { awaited: 0, held: 1 }], "R9 자기 검사: 장면이 붙잡은 요청은 기다리지 않고 돌아옴(끝나지 않은 채 held 1)");
  release();
  await heldWin.flush(100);
  eq([heldWin.win.__heldDone, heldWin.pendingFetches?.()], [true, { awaited: 0, held: 0 }], "R9 자기 검사: 풀어 준 요청은 다음 flush 가 끝날 때까지 기다림");
}

// ── W1 즐겨찾기 = 기록 번호 ───────────────────────────────────────────────────────
await scene(async (fx) => {
  fx.db.transactions.push(cashTwin());
  const { w, requests } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w, "주말 장보기");
  let rows = resultRows(w);
  eq(rows.length, 2, "W1 같은 날·같은 금액·같은 메모 두 건이 검색 결과에 둘");
  eq(rows.map((r) => r.fav), [false, false], "W1 처음에는 둘 다 별 꺼짐");
  const cash = rows.find((r) => r.meta.includes("현금"));
  cash.star.click();
  ok(cash.star.classList.contains("isFav") && cash.star.getAttribute("aria-busy") === "true", "W1 누른 별은 바로 켜지고 응답을 기다리는 동안 aria-busy");
  await w.flush(800);
  const body = JSON.parse(posts(requests).at(-1)?.body || "{}");
  eq([body.id, body.record_id, body.tx?.id, body.tx?.record_id, body.remove], ["probe-cash-148", "probe-cash-148", "probe-cash-148", "probe-cash-148", undefined], "W1 저장 본문 = 기록 번호(id·record_id·tx.record_id)");
  rows = resultRows(w);
  eq(rows.map((r) => `${r.meta.includes("현금") ? "현금" : "카드"}:${r.fav}`).sort(), ["카드:false", "현금:true"], "W1 응답 뒤 누른 기록(현금)만 별");
  const saved = await api(fx, `/u/api/favorites?household=${HH}`);
  eq(saved.data?.favorites?.map((f) => [f.id, f.record_id, f.legacy === true]), [["probe-cash-148", "probe-cash-148", false]], "W1 저장된 항목의 표식 = 기록 번호(옛 표식 아님)");
  w.key("Escape"); await w.flush(100);
  await openSearch(w);
  w.input(w.doc.getElementById("abV5SearchInput"), "주말 장보기"); await w.flush(1200);
  eq(resultRows(w).map((r) => `${r.meta.includes("현금") ? "현금" : "카드"}:${r.fav}`).sort(), ["카드:false", "현금:true"], "W1 닫고 다시 열어도 현금 기록만 별");
  w.input(w.doc.getElementById("abV5SearchInput"), ""); await w.flush(1200);
  rows = resultRows(w);
  eq([rows.length, abidOf(rows[0]?.href || "")], [1, "probe-cash-148"], "W1 즐겨찾기 목록의 링크 = 그 기록 번호(abid)");
  eq(w.log, [], "W1 스크립트 오류 없음");
});
// 옛 표식(기록 번호 없음) — 같은 표식의 기록이 둘이면 어느 쪽도 별을 켜지 않고 알린다.
await scene(async (fx) => {
  fx.db.transactions.push(cashTwin());
  const pre = await api(fx, "/u/api/favorites", "POST", legacyBody);
  eq([pre.status, pre.data?.favorites?.[0]?.legacy, pre.data?.favorites?.[0]?.candidates, pre.data?.favorites?.[0]?.record_id], [200, true, 2, undefined], "W1 옛 표식 응답: legacy·후보 2·record_id 없음");
  const { w, requests } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w, "주말 장보기");
  const rows = resultRows(w);
  eq(rows.map((r) => r.fav), [false, false], "W1 옛 표식 후보가 둘이면 어느 행도 별을 켜지 않음");
  ok(/예전에 즐겨찾기한 기록 중 같은 날·금액·메모 기록이 여럿인 것은 별을 켜지 않았어요/.test(resultsText(w)) && w.doc.querySelectorAll("#abV5SearchResults [role=status]").length >= 1, "W1 검색 결과 위에 그 까닭을 알림(role=status)");
  w.input(w.doc.getElementById("abV5SearchInput"), ""); await w.flush(1200);
  const fav = resultRows(w);
  eq([fav.length, fav[0]?.fav, abidOf(fav[0]?.href || "")], [1, true, null], "W1 즐겨찾기 목록의 옛 항목은 별 켜짐·링크에 기록 번호 없음");
  ok(/같은 날·금액·메모 기록이 여럿이라 어느 기록인지 알 수 없어요/.test(fav[0]?.note || ""), "W1 옛 항목 아래 ‘여럿이라 알 수 없어요’");
  // 기록 번호로 다시 켜면 옛 항목을 그 기록의 항목으로 바꾼다.
  w.input(w.doc.getElementById("abV5SearchInput"), "주말 장보기"); await w.flush(1200);
  resultRows(w).find((r) => r.meta.includes("현금")).star.click();
  await w.flush(800);
  const after = await api(fx, `/u/api/favorites?household=${HH}`);
  eq(after.data?.favorites?.map((f) => f.id), ["probe-cash-148"], "W1 기록 번호로 켜면 같은 표식의 옛 항목은 그 항목으로 바뀜(둘이 남지 않음)");
  eq(posts(requests).length, 1, "W1 POST 한 번");
});
// 옛 표식 — 맞는 기록이 꼭 하나면 그 기록 번호를 붙여 그 행만 별.
await scene(async (fx) => {
  await api(fx, "/u/api/favorites", "POST", legacyBody);
  const got = await api(fx, `/u/api/favorites?household=${HH}`);
  eq([got.data?.favorites?.[0]?.legacy, got.data?.favorites?.[0]?.candidates, got.data?.favorites?.[0]?.record_id], [true, 1, "tx-expense-1"], "W1 옛 표식의 기록이 하나면 record_id 를 붙여 줌");
  eq(JSON.parse(fx.db.accountbook_settings.find((r) => r.key === `favorites:v5:${HH}:user-bin`)?.value || "[]").map((f) => [f.id, f.record_id]), [[legacyKey, undefined]], "W1 저장한 값은 그대로(응답에서만 맞춤)");
  const { w } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w, "주말 장보기");
  eq(resultRows(w).map((r) => r.fav), [true], "W1 옛 표식의 그 기록 행은 별");
  w.input(w.doc.getElementById("abV5SearchInput"), ""); await w.flush(1200);
  eq(abidOf(resultRows(w)[0]?.href || ""), "tx-expense-1", "W1 즐겨찾기 목록의 링크 = 맞춘 기록 번호");
  // 맞춰 보기를 읽지 못하면 후보 수를 모름(null) — 목록은 그대로 보인다.
  const stop = intercept(({ url, method }) => (method === "GET" && /\/rest\/v1\/transactions/.test(url.pathname) && /transaction_date=in\./.test(decodeURIComponent(url.search)) ? failure(503) : null));
  const unknown = await api(fx, `/u/api/favorites?household=${HH}`);
  stop();
  eq([unknown.status, unknown.data?.favorites?.[0]?.legacy, unknown.data?.favorites?.[0]?.candidates], [200, true, null], "W1 맞춰 보기 읽기 실패 = 후보 null(목록은 200)");
});
// Codex 1차 C2·T1: 정확히 64자인 온전한 옛 표식(스냅숏으로 같은 표식을 다시 만들 수 있음) — 그 기록을 지운 뒤 메모 끝에 ‘ 추가’ 가 붙은 다른 기록
// 하나만 남아도(그 기록 표식의 앞 64자 = 옛 표식) 그 기록을 가리키지 않는다. 목록 링크에도 번호·찾기 값이 없고, 그 링크로 와도 아무 행도 강조하지 않는다.
await scene(async (fx) => {
  const memo64 = ("장보기 메모 " + "가나다라마바사아자차카타파하".repeat(3)).slice(0, 38);
  const key64 = `2026-07-04|expense|148000|${memo64}`;
  ok(key64.length === 64, "C2 (옛 표식이 정확히 64자)");
  fx.db.transactions.push(tx({ id: "probe-long-plus", transaction_date: "2026-07-04", amount: 148000, memo: `${memo64} 추가`, raw_text: `${memo64} 추가 148000`, payment_method: "현금", created_at: "2026-07-04T02:00:00.000Z" }));
  await api(fx, "/u/api/favorites", "POST", { household: HH, id: key64, tx: { id: key64, type: "expense", amount: 148000, memo: memo64, category: "식비", payment_method: "현금", transaction_date: "2026-07-04", month: "2026-07" } });
  const got = (await api(fx, `/u/api/favorites?household=${HH}`)).data?.favorites?.find((f) => f.id === key64) || {};
  eq([got.legacy, got.candidates, got.record_id, got.cut], [true, 0, undefined, undefined], "C2 온전한 64자 옛 표식 = 전체 일치만(후보 0·기록 번호 없음 — ‘ 추가’ 기록을 가리키지 않음)");
  const { w } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w);
  const row = resultRows(w).find((r) => r.memo === memo64);
  const href = row?.href || "";
  const params = new URL(href || "/", BASE).searchParams;
  eq([!!row, params.get("abid"), params.has("abfm"), params.has("abfa"), params.has("abft")], [true, null, false, false, false], "C2·T1 즐겨찾기 목록 링크에 기록 번호·찾기 값 없음");
  ok(/이 기록을 찾지 못했어요/.test(row?.note || ""), "C2 그 항목 아래 ‘찾지 못했어요’");
  const shown = await landing(fx, href ? href.replace(/#.*$/, "") : HOME);
  eq([shown.focused, !!shown.w.doc.getElementById("tx-probe-long-plus")], ["", true], "C2·T1 그 링크로 와도 ‘ 추가’ 기록 행을 강조하지 않음(행은 화면에 있다)");
});
// Codex 1차 C2: 64자에서 잘려 저장됐을 수 있는 옛 표식(스냅숏 메모도 200자에서 잘려 화면의 표식을 다시 만들 수 없음) — 앞머리가 같은 기록이 하나여도
// 후보 수만 알리고 기록 번호는 붙이지 않는다(‘어느 기록인지 확인할 수 없어요’).
await scene(async (fx) => {
  const long = "아주 긴 메모 " + "가나다라마바사아자차카타파하".repeat(16);
  const cutKey = `2026-07-05|expense|5000|${long}`.slice(0, 64);
  fx.db.transactions.push(tx({ id: "probe-long-cut", transaction_date: "2026-07-05", amount: 5000, memo: long, raw_text: long, payment_method: "현금", created_at: "2026-07-05T02:00:00.000Z" }));
  await api(fx, "/u/api/favorites", "POST", { household: HH, id: cutKey, tx: { id: cutKey, type: "expense", amount: 5000, memo: long.slice(0, 200), category: "식비", payment_method: "현금", transaction_date: "2026-07-05", month: "2026-07" } });
  const got = (await api(fx, `/u/api/favorites?household=${HH}`)).data?.favorites?.[0] || {};
  eq([got.id?.length, got.legacy, got.candidates, got.cut, got.record_id], [64, true, 1, true, undefined], "C2 잘렸을 수 있는 64자 옛 표식 = 후보 수만(cut·기록 번호 없음)");
  const { w } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w);
  const row = resultRows(w)[0];
  const params = new URL(row?.href || "/", BASE).searchParams;
  eq([params.get("abid"), params.has("abfm")], [null, false], "C2 그 항목의 링크에 기록 번호·찾기 값 없음");
  ok(/예전 즐겨찾기라 어느 기록인지 확인할 수 없어요/.test(row?.note || ""), "C2 그 항목 아래 ‘어느 기록인지 확인할 수 없어요’");
});
// Codex 재검토 R1: 64번째 글자가 공백인 옛 표식. 옛 서버(V22.9.131 전)는 표식을 다듬은 뒤 64자에서 잘라, 메모가 ‘A 추가’ 인 기록의 표식이 ‘…|A ’(공백으로 끝남)로
// 남았다. 끝 공백을 지우면 63자 ‘…|A’ 가 되어 메모가 ‘A’ 인 다른 기록의 온전한 표식처럼 보였다(그 기록 번호를 붙였다 — 목적지 화면은 그 번호를 믿는다).
// 원본을 지우고 메모 ‘A’ 기록만 남겨도 그 기록을 가리키지 않는다: 저장된 그대로(64자·끝 공백), V22.9.131~159 가 목록을 다시 쓰며 끝 공백을 지운 63자,
// 스냅숏 메모가 200자에서 잘린 두 꼴, 지금 POST 로 넣은 꼴, 스냅숏에 메모가 없어 화면의 표식을 다시 만들 수 없는 두 꼴. 원본이 남아 있으면 온전한 스냅숏은
// 원본의 번호를, 나머지는 후보 수만 알린다(번호 없음).
{
  const memoA = ("공백 경계 메모 " + "가나다라마바사아자차카타파하".repeat(3)).slice(0, 37);
  const key63 = `2026-07-04|expense|148000|${memoA}`;
  const fullMemo = `${memoA} 추가`;
  const longMemo = `${memoA} 추가 ` + "아주 긴 설명 ".repeat(40);
  const favKey = `favorites:v5:${HH}:user-bin`;
  const snapshot = (id, memo) => ({ id, type: "expense", amount: 148000, memo, category: "식비", payment_method: "현금", transaction_date: "2026-07-04", month: "2026-07" });
  const memoARow = () => tx({ id: "probe-space-a", transaction_date: "2026-07-04", amount: 148000, memo: memoA, raw_text: `${memoA} 148000`, payment_method: "현금", created_at: "2026-07-04T03:00:00.000Z" });
  const origRow = (memo) => tx({ id: "probe-space-orig", transaction_date: "2026-07-04", amount: 148000, memo, raw_text: memo, payment_method: "현금", created_at: "2026-07-04T02:00:00.000Z" });
  const put = async (fx, id, memo, how) => {
    if (how === "db") fx.db.accountbook_settings.push({ id: "fav-r1", key: favKey, value: JSON.stringify([snapshot(id, memo)]), created_at: "2026-07-01T00:00:00Z" });
    else await api(fx, "/u/api/favorites", "POST", { household: HH, id, tx: snapshot(id, memo) });
  };
  ok(key63.length === 63 && `2026-07-04|expense|148000|${fullMemo}`.slice(0, 64) === `${key63} ` && `2026-07-04|expense|148000|${longMemo}`.slice(0, 64) === `${key63} `, "R1 (표식 꼴: 원본 표식의 앞 64자 = 63자 키 + 공백)");
  // [이름, 저장된 표식, 스냅숏 메모, 넣는 길, 메모 ‘A’ 기록만 있을 때의 후보 수, 원본도 남았을 때의 [기록 번호, 후보 수]]
  for (const [label, id, memo, how, alone, withOrig] of [
    ["저장된 그대로(64자·끝 공백)", `${key63} `, fullMemo, "db", 0, ["probe-space-orig", 1]],
    ["끝 공백이 지워진 63자", key63, fullMemo, "db", 0, ["probe-space-orig", 1]],
    ["스냅숏 메모가 잘린 64자·끝 공백", `${key63} `, longMemo.slice(0, 200), "db", 0, [undefined, 1]],
    ["스냅숏 메모가 잘린 63자", key63, longMemo.slice(0, 200), "db", 0, [undefined, 1]],
    ["지금 POST 로 넣은 64자·끝 공백", `${key63} `, fullMemo, "post", 0, ["probe-space-orig", 1]],
    // 스냅숏에 메모가 없으면 화면의 표식을 다시 만들 수 없다. 끝 공백을 지킨 64자는 잘린 표식으로만 견준다(메모 ‘A’ 기록은 후보가 아니다 — 지킨 끝 공백이
    // 그 차이를 안다). 끝 공백이 이미 지워진 63자는 메모 ‘A’ 기록의 표식과 글자가 같아 후보에서 뺄 수 없지만 번호는 붙이지 않는다.
    ["스냅숏에 메모가 없는 64자·끝 공백", `${key63} `, "", "db", 0, [undefined, 1]],
    ["스냅숏에 메모가 없는 63자", key63, "", "db", 1, [undefined, 1]],
  ]) {
    const rebuilt = withOrig[0] !== undefined;
    await scene(async (fx) => {
      fx.db.transactions.push(memoARow());
      await put(fx, id, memo, how);
      const got = (await api(fx, `/u/api/favorites?household=${HH}`)).data?.favorites?.[0] || {};
      eq([got.legacy, got.record_id, got.candidates, got.cut === true], [true, undefined, alone, !rebuilt], `R1 ${label}: 메모 ‘A’ 기록의 번호를 붙이지 않음(후보 ${alone}${rebuilt ? "" : "·어느 기록인지 확인할 수 없음"})`);
      const { w } = await openPage(fx, HOME, { mains: searchMains() });
      await openSearch(w);
      const row = resultRows(w)[0];
      const params = new URL(row?.href || "/", BASE).searchParams;
      eq([!!row, params.get("abid"), params.has("abfm")], [true, null, false], `R1 ${label}: 즐겨찾기 목록 링크에 기록 번호·찾기 값 없음`);
      const shown = await landing(fx, (row?.href || HOME).replace(/#.*$/, ""));
      eq([shown.focused, !!shown.w.doc.getElementById("tx-probe-space-a")], ["", true], `R1 ${label}: 그 링크로 와도 메모 ‘A’ 기록 행을 강조하지 않음(행은 화면에 있다)`);
      if (how === "db" && !rebuilt && id.endsWith(" ")) {
        // 끝 공백을 지킨 표식도 즐겨찾기 목록에서 별을 끄면 지워진다(보낸 표식 = 저장된 표식).
        row?.star.click();
        await w.flush(800);
        eq((await api(fx, `/u/api/favorites?household=${HH}`)).data?.count, 0, `R1 ${label}: 즐겨찾기 목록에서 별을 끄면 그 항목이 지워짐`);
      }
    });
    await scene(async (fx) => {
      fx.db.transactions.push(memoARow(), origRow(memo.length >= 200 ? longMemo : fullMemo));
      await put(fx, id, memo, how);
      const got = (await api(fx, `/u/api/favorites?household=${HH}`)).data?.favorites?.[0] || {};
      eq([got.record_id, got.candidates], withOrig, `R1 ${label}(원본이 남음): ${rebuilt ? "스냅숏으로 다시 만든 온전한 표식 = 원본의 기록 번호" : "기록 번호 없음(어느 기록인지 확인할 수 없음)"}`);
    });
  }
}
// Codex 1차 C9: 옛 표식 맞춰 보기는 기록을 한 번만 돈다 — 옛 항목 100개 × 기록 5,000건에서 기록의 날짜를 읽는 횟수를 센다(항목마다 기록 전체를 다시 돌면 50만 번).
// 이 함수는 다른 모듈이 부르지 않아 모듈 내보내기 목록(빌드가 만든다)에 없다 — 모듈 글에서 그 함수와 돕는 함수를 잘라 따로 만든다(예전 검사들과 같은 방법).
{
  const userApiText = readFileSync(new URL("../src/modules/api/user-api.js", import.meta.url), "utf8");
  const topFunction = (name) => { const at = userApiText.indexOf(`\nfunction ${name}(`); if (at < 0) return ""; const end = userApiText.indexOf("\n}\n", at); return end < 0 ? "" : userApiText.slice(at + 1, end + 2); };
  const topConst = (name) => (userApiText.match(new RegExp(`^const ${name} = [^\\n]*;$`, "m")) || [""])[0];
  const parts = [topConst("FAVORITE_ID_LEGACY_MAX_V229131"), topConst("FAVORITE_RECORD_ID_V229160"), ...["favoriteScreenKeyV229131", "favoriteTrimmedCutV229160", "favoriteLegacyRowKeyV229160", "favoriteLegacyIndexV229160", "favoriteLegacyLookupV229160", "favoriteDescribeRowsV229160"].map(topFunction)];
  const describe = parts.every(Boolean) ? new Function("transactionTitlePrivacyV229160", `${parts.join("\n")}\nreturn favoriteDescribeRowsV229160;`)(transactionTitlePrivacyV229160) : null;
  if (ok(typeof describe === "function", "C9 맞춰 보기 함수(favoriteDescribeRowsV229160)와 돕는 함수를 모듈 글에서 찾음")) {
    const dateOf = (i) => `2026-07-${String(1 + (i % 28)).padStart(2, "0")}`;
    const plain = Array.from({ length: 5000 }, (_, i) => ({ id: `r${i}`, type: "expense", amount: 1000 + (i % 100), category: "식비", memo: `기록 ${i % 100}`, raw_text: "", transaction_date: dateOf(i) }));
    plain.push({ id: "r-unique", type: "expense", amount: 777, category: "식비", memo: "하나뿐", raw_text: "", transaction_date: "2026-07-30" });
    let reads = 0;
    const counted = plain.map((row) => { const copy = { ...row }; delete copy.transaction_date; Object.defineProperty(copy, "transaction_date", { enumerable: true, get() { reads += 1; return row.transaction_date; } }); return copy; });
    const list = Array.from({ length: 100 }, (_, i) => ({ id: `${dateOf(i)}|expense|${1000 + i}|기록 ${i}`, type: "expense", amount: 1000 + i, memo: `기록 ${i}`, category: "식비", transaction_date: dateOf(i) }));
    list.push({ id: "2026-07-30|expense|777|하나뿐", type: "expense", amount: 777, memo: "하나뿐", category: "식비", transaction_date: "2026-07-30" });
    const out = describe(list, counted);
    ok(reads <= plain.length * 2, `C9 기록 날짜를 읽은 횟수 ${reads} ≤ 기록 수 × 2(${plain.length * 2})`);
    const keyOf = (r) => `${r.transaction_date}|${r.type}|${r.amount}|${r.memo || r.raw_text || r.category}`;
    const expected = list.map((f) => plain.filter((r) => keyOf(r) === f.id).length);
    eq(out.map((f) => f.candidates), expected, "C9 항목마다 후보 수 = 표식이 같은 기록 수(따로 센 값)");
    eq([out.at(-1).record_id, out.slice(0, -1).some((f) => f.record_id)], ["r-unique", false], "C9 꼭 하나인 항목에만 기록 번호");
    eq(describe(list.slice(0, 2), null).map((f) => f.candidates), [null, null], "C9 기록을 읽지 못했으면(null) 후보 수 모름");
  }
}

// ── W2 검색·즐겨찾기 링크로 온 기록 찾기 ─────────────────────────────────────────────
const bookRows = () => [
  tx({ id: "probe-book-cash", transaction_date: "2026-07-09", amount: 23000, memo: "도서 구입", payment_method: "현금", raw_text: "도서 구입 23000 현금", created_at: "2026-07-09T01:00:00.000Z" }),
  tx({ id: "probe-book-card", transaction_date: "2026-07-09", amount: 23000, memo: "도서 구입", payment_method: "국민카드", raw_text: "도서 구입 23000 국민카드", created_at: "2026-07-09T02:00:00.000Z" }),
  tx({ id: "probe-book-small", transaction_date: "2026-07-09", amount: 3000, memo: "도서", payment_method: "현금", raw_text: "도서 3000", created_at: "2026-07-09T00:30:00.000Z" }),
  // 제목이 ‘도서’ 로 시작하고 금액·날짜가 같은 다른 기록 — 부분 일치로 찾으면 ‘도서’ 링크의 후보가 둘이 된다.
  tx({ id: "probe-book-fee", transaction_date: "2026-07-09", amount: 3000, memo: "도서 반납 연체료", payment_method: "현금", raw_text: "도서 반납 연체료 3000", created_at: "2026-07-09T00:40:00.000Z" }),
];
// 번호 없는 옛 링크(V22.9.160 화면은 구분 abft 를 함께 싣는다 — Codex 1차 C3). 칸을 빼려면 그 값을 null 로.
const linkTo = (o) => `${HOME}${o.date === null ? "" : `&date=${o.date || "2026-07-09"}`}&abfm=${encodeURIComponent(o.memo)}${o.amount === null ? "" : `&abfa=${o.amount}`}${o.type === null ? "" : `&abft=${o.type || "expense"}`}${o.id ? `&abid=${o.id}` : ""}&feed=all`;
async function landing(fx, path) {
  const p = await openPage(fx, path, { mains: searchMains() });
  await p.w.flush(5000);
  const focused = p.w.doc.querySelector(".abV5Focus") || p.w.doc.__scrolled[0] || null;
  return { ...p, focused: focused?.id || "", note: strip(p.w.doc.querySelector(".abV5FocusNote")?.textContent), noteRole: p.w.doc.querySelector(".abV5FocusNote")?.getAttribute("role") || "" };
}
await scene(async (fx) => {
  fx.db.transactions.push(...bookRows());
  // 검색 결과가 만드는 링크(실제로 화면이 만든 것)를 쓴다.
  const { w } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w, "도서");
  const hrefs = resultRows(w).map((r) => r.href.replace(/#.*$/, ""));
  const cashHref = hrefs.find((h) => abidOf(h) === "probe-book-cash");
  ok(!!cashHref && /[?&]date=2026-07-09/.test(cashHref), "W2 검색 결과 링크에 기록 번호·날짜");
  const live = await landing(fx, cashHref);
  eq([live.focused, live.note], ["tx-probe-book-cash", ""], "W2 기록 번호의 행이 있으면 그 행만 강조");
  fx.db.transactions = fx.db.transactions.filter((t) => t.id !== "probe-book-cash");
  const gone = await landing(fx, cashHref);
  eq([gone.focused, gone.note, gone.noteRole], ["", "지워졌거나 볼 수 없는 기록이에요.", "status"], "W2 지운 기록의 링크 = 다른 행을 강조하지 않고 알림(role=status)");
  ok(!!gone.w.doc.getElementById("tx-probe-book-card"), "W2 (같은 메모·금액의 다른 기록은 화면에 있다 — 예전에는 이 행을 강조했다)");
});
await scene(async (fx) => {
  fx.db.transactions.push(...bookRows());
  const one = await landing(fx, linkTo({ memo: "도서", amount: 3000 }));
  eq([one.focused, one.note], ["tx-probe-book-small", ""], "W2 번호 없는 옛 링크: 제목·금액·날짜가 같은 행이 하나면 그 행(‘도서 구입’ 부분 일치는 보지 않음)");
  const two = await landing(fx, linkTo({ memo: "도서 구입", amount: 23000 }));
  eq([two.focused, two.note], ["", "같은 날·같은 금액·같은 메모 기록이 여럿이라 어느 기록인지 알 수 없어요."], "W2 번호 없는 옛 링크: 같은 행이 여럿이면 강조하지 않고 알림");
  const none = await landing(fx, linkTo({ memo: "도서", amount: 2999 }));
  eq([none.focused, none.note], ["", "지워졌거나 볼 수 없는 기록이에요."], "W2 번호 없는 옛 링크: 맞는 행이 없으면 알림");
  // Codex 1차 C3·T1: 빠진 칸이 있는 링크는 강조하지 않는다(구분이 없는 V22.9.160 전 링크 포함 — 기록 번호가 있는 링크는 번호로 찾는다).
  for (const [label, link] of [["금액 없음", linkTo({ memo: "도서", amount: null })], ["날짜 없음", linkTo({ memo: "도서", amount: 3000, date: null })], ["구분 없음", linkTo({ memo: "도서", amount: 3000, type: null })]]) {
    const shown = await landing(fx, link);
    eq([shown.focused, shown.note], ["", "지워졌거나 볼 수 없는 기록이에요."], `C3·T1 빠진 칸이 있는 번호 없는 링크(${label})는 ‘도서’ 행도 강조하지 않고 알림`);
  }
});
// Codex 1차 C3·T1: 번호 없는 링크는 구분(지출·수입)과 금액 부호까지 같아야 한다 — 지운 지출의 링크가 같은 날·같은 금액·같은 제목의 수입이나 돌려받은 지출을 강조하지 않는다.
await scene(async (fx) => {
  fx.db.transactions.push(tx({ id: "probe-refund-in", type: "income", category: "기타수입", transaction_date: "2026-07-09", amount: 5000, memo: "환불", raw_text: "환불 5000", payment_method: "현금", created_at: "2026-07-09T03:00:00.000Z" }));
  const opposite = await landing(fx, linkTo({ memo: "환불", amount: 5000 }));
  eq([opposite.focused, opposite.note], ["", "지워졌거나 볼 수 없는 기록이에요."], "C3·T1 지출 링크(환불 5,000)는 같은 날·같은 금액·같은 제목의 수입 행을 강조하지 않음");
  const income = await landing(fx, linkTo({ memo: "환불", amount: 5000, type: "income" }));
  eq([income.focused, income.note], ["tx-probe-refund-in", ""], "C3 수입 링크는 그 수입 행");
});
await scene(async (fx) => {
  // 지출 -5,000(돌려받은 돈 — 화면은 +5,000원)은 지출 5,000 링크(화면 -5,000원)의 행이 아니다.
  fx.db.transactions.push(tx({ id: "probe-refund-neg", transaction_date: "2026-07-09", amount: -5000, memo: "환불", raw_text: "환불 -5000", payment_method: "현금", created_at: "2026-07-09T03:00:00.000Z" }));
  const minusRow = (await page(fx, `${HOME}&date=2026-07-09&feed=all`)).html.match(/<article class="v8-tx" id="tx-probe-refund-neg"[\s\S]*?<strong[^>]*>([^<]*)<\/strong>/);
  eq(minusRow?.[1], "+5,000원", "C3 (지출 -5,000 행의 화면 금액은 +5,000원)");
  const plus = await landing(fx, linkTo({ memo: "환불", amount: 5000 }));
  eq([plus.focused, plus.note], ["", "지워졌거나 볼 수 없는 기록이에요."], "C3·T1 지출 5,000 링크는 부호가 다른 지출 -5,000 행을 강조하지 않음");
  const minus = await landing(fx, linkTo({ memo: "환불", amount: -5000 }));
  eq([minus.focused, minus.note], ["tx-probe-refund-neg", ""], "C3 지출 -5,000 링크는 그 행");
  // 화면 부호가 같아도 구분이 다르면 그 행이 아니다: 수입 5,000 링크(화면 +5,000원)는 지출 -5,000 행(화면 +5,000원)을 강조하지 않는다(구분 확인만 이 행을 거른다).
  const sameSign = await landing(fx, linkTo({ memo: "환불", amount: 5000, type: "income" }));
  eq([sameSign.focused, sameSign.note], ["", "지워졌거나 볼 수 없는 기록이에요."], "C3·T1 수입 5,000 링크는 화면 부호가 같은 지출 -5,000 행(+5,000원)도 강조하지 않음(구분까지 견줌)");
});

// ── W3 즐겨찾기 읽기·저장 실패 ───────────────────────────────────────────────────────
const favRead = ({ url, method }) => method === "GET" && /accountbook_settings/.test(url.pathname) && /favorites/.test(decodeURIComponent(url.search));
await scene(async (fx) => {
  await api(fx, "/u/api/favorites", "POST", legacyBody);
  const stop = intercept((r) => (favRead(r) ? failure(503) : null));
  const { w } = await openPage(fx, HOME, { mains: searchMains() });
  w.key("k", { ctrlKey: true });
  ok(/즐겨찾기를 불러오는 중이에요/.test(resultsText(w)), "W3 여는 순간 ‘불러오는 중’(빈 목록 안내가 아님)");
  await w.flush(800);
  ok(/즐겨찾기를 불러오지 못했어요/.test(resultsText(w)) && !/★로 자주 보는 거래를 즐겨찾기하세요/.test(resultsText(w)), "W3 읽기 실패(503) = ‘불러오지 못했어요’(빈 목록 안내가 아님)");
  const retry = w.doc.querySelector("#abV5SearchResults button.abV5SearchRetry");
  eq(strip(retry?.textContent), "다시 시도", "W3 [다시 시도] 단추");
  stop();
  retry?.click(); // 단추가 없으면 위 검사가 이미 떨어진다 — 예외로 멈추지 않고 뒤 검사까지 센다.
  await w.flush(800);
  eq([resultRows(w).length, resultRows(w)[0]?.memo], [1, "주말 장보기"], "W3 다시 시도 → 즐겨찾기 목록");
  ok(w.doc.activeElement === w.doc.getElementById("abV5SearchInput"), "W3 다시 시도 뒤 초점은 검색 칸");
});
// 즐겨찾기 값 쓰기(가계부 설정 표의 favorites:v5 줄)만 가로챈다 — 잠금 줄은 그대로 둔다.
const favWrite = ({ url, method, init }) => method !== "GET" && /accountbook_settings/.test(url.pathname) && /favorites:v5/.test(decodeURIComponent(url.search) + String(init?.body || ""));
await scene(async (fx) => {
  const { w } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w, "주말 장보기");
  // 확실한 실패(4xx — 쓰이지 않음): 서버는 save_failed 문구를 준다.
  const stop = intercept((r) => (favWrite(r) ? failure(400) : null));
  const row = resultRows(w)[0];
  row.star.click();
  await w.flush(800);
  stop();
  const status = w.doc.querySelector("#abV5SearchResults .abV5SearchFavStatus");
  eq([row.star.classList.contains("isFav"), row.star.getAttribute("aria-pressed"), row.star.hasAttribute("aria-busy")], [false, "false", false], "W3 저장 실패 = 별 되돌림");
  eq([status?.getAttribute("role"), strip(status?.textContent)], ["status", "즐겨찾기를 바꾸지 못했습니다. 기존 즐겨찾기는 그대로입니다. 잠시 후 다시 시도해 주세요."], "W3 저장 실패 = 서버 문구를 role=status 로");
  eq((await api(fx, `/u/api/favorites?household=${HH}`)).data?.count, 0, "W3 (저장 실패 뒤 저장된 즐겨찾기 없음)");
  w.input(w.doc.getElementById("abV5SearchInput"), "주말"); await w.flush(1200);
  ok(!w.doc.querySelector("#abV5SearchResults .abV5SearchFavStatus"), "W3 검색어를 바꾸면 실패 안내는 사라짐");
});
// 결과 모름: 서버에는 저장됐는데 답이 db_write_unknown(쓰기 응답 5xx — 실제 서버 경로) 또는 연결 끊김 — 별을 되돌리지 않고 다시 읽어 실제 상태로.
for (const [label, kind] of [["db_write_unknown", "unknown"], ["연결 끊김", "network"]]) {
  await scene(async (fx) => {
    const override = kind === "network" ? async ({ url, method, real }) => {
      if (method !== "POST" || !url.pathname.startsWith("/u/api/favorites")) return null;
      await real();
      throw new TypeError("Failed to fetch");
    } : null;
    const stopWrite = kind === "unknown" ? intercept(async (r) => (favWrite(r) ? (await r.forward(), failure(503)) : null)) : () => {};
    const { w, requests } = await openPage(fx, HOME, { mains: searchMains(), override });
    await openSearch(w, "주말 장보기");
    const before = favGets(requests).length;
    resultRows(w)[0].star.click();
    await w.flush(400);
    stopWrite();
    await w.flush(1200);
    const status = w.doc.querySelector("#abV5SearchResults .abV5SearchFavStatus");
    const last = posts(requests).length ? requests.indexOf(posts(requests).at(-1)) : -1;
    eq([favGets(requests).length, requests.slice(last + 1).some((r) => r.method === "GET" && r.url.startsWith("/u/api/favorites"))], [before + 1, true], `W3 결과 모름(${label}) = 저장 요청 뒤 즐겨찾기를 다시 읽음`);
    eq((await api(fx, `/u/api/favorites?household=${HH}`)).data?.count, 1, `W3 결과 모름(${label}) (서버에는 저장됨)`);
    eq([resultRows(w)[0].fav, resultRows(w)[0].star.getAttribute("aria-pressed")], [true, "true"], `W3 결과 모름(${label}) = 다시 읽은 실제 상태(저장됨 → 별 켜짐)`);
    eq([status?.getAttribute("role"), strip(status?.textContent)], ["status", kind === "network" ? "연결이 끊겨 즐겨찾기가 바뀌었는지 알 수 없어요. 즐겨찾기를 다시 확인할게요." : "처리 결과를 아직 확인하지 못했습니다. 기록·목표·참여 목록을 새로고침해 결과를 먼저 확인하고 같은 요청을 반복하지 마세요."], `W3 결과 모름(${label}) 안내(role=status — 서버 문구)`);
  });
}
// 마지막 별을 끄면 목록을 다시 그린다.
await scene(async (fx) => {
  await api(fx, "/u/api/favorites", "POST", legacyBody);
  const { w } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w);
  eq(resultRows(w).length, 1, "W3 (즐겨찾기 하나)");
  resultRows(w)[0]?.star.click(); // 행이 없으면 위 검사가 이미 떨어진다 — 예외로 멈추지 않고 뒤 검사까지 센다.
  await w.flush(800);
  eq([(await api(fx, `/u/api/favorites?household=${HH}`)).data?.count, resultRows(w).length], [0, 0], "W3 마지막 별을 끄면 저장도 화면 행도 0");
  ok(/★로 자주 보는 거래를 즐겨찾기하세요/.test(resultsText(w)), "W3 끈 뒤 빈 목록 안내로 다시 그림");
  ok(w.doc.activeElement === w.doc.getElementById("abV5SearchInput"), "W3 다시 그린 뒤 초점은 검색 칸(사라진 별에 남지 않음)");
});
const favCount = async (fx) => (await api(fx, `/u/api/favorites?household=${HH}`)).data?.count;
// Codex 1차 C6·C8: 즐겨찾기를 읽는 동안 누른 별은 저장하지 않고(읽기를 확인할 때까지 막힘), 늦게 온 읽기 응답 뒤 화면의 별 = 서버 상태.
await scene(async (fx) => {
  let release = null, held = 0;
  const gate = new Promise((resolve) => { release = resolve; });
  const override = async ({ url, method, real, hold }) => {
    if (method !== "GET" || !url.pathname.startsWith("/u/api/favorites") || held) return null;
    held += 1;
    const res = await real();
    await hold(gate);
    return res;
  };
  const { w, requests } = await openPage(fx, HOME, { mains: searchMains(), override });
  await openSearch(w, "주말 장보기");
  const star = resultRows(w)[0]?.star;
  eq(star?.getAttribute("aria-disabled"), "true", "C8 즐겨찾기를 읽는 동안 별은 aria-disabled");
  star?.click();
  await w.flush(800);
  eq([posts(requests).length, strip(w.doc.querySelector("#abV5SearchResults .abV5SearchFavStatus")?.textContent)], [0, "즐겨찾기를 확인한 뒤에 바꿀 수 있어요."], "C6·C8 읽는 동안 누른 별 = 저장 요청 없음·그 까닭(role=status)");
  release();
  await w.flush(1200);
  const row = resultRows(w)[0];
  eq([row?.fav, await favCount(fx), row?.star.hasAttribute("aria-disabled"), !!w.doc.querySelector("#abV5SearchResults .abV5SearchFavStatus")], [false, 0, false, false], "C6 늦게 온 읽기 뒤 화면의 별 = 서버 상태(둘 다 꺼짐)·별이 다시 눌리고 기다리라는 안내는 사라짐");
  row?.star.click();
  await w.flush(800);
  eq([resultRows(w)[0]?.fav, await favCount(fx)], [true, 1], "C6 읽은 뒤 누른 별은 저장");
});
// Codex 1차 C8: 검색어가 있을 때 즐겨찾기를 읽지 못하면 검색 결과 위에도 알리고 [다시 시도] — 그동안 별은 막힌다.
await scene(async (fx) => {
  await api(fx, "/u/api/favorites", "POST", legacyBody);
  const stop = intercept((r) => (favRead(r) ? failure(503) : null));
  const { w, requests } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w, "주말 장보기");
  const problem = w.doc.querySelector("#abV5SearchResults .abV5SearchFavProblem");
  ok(/즐겨찾기를 불러오지 못해 별 표시가 맞지 않을 수 있어요/.test(strip(problem?.textContent)) && !!problem?.querySelector("[role=status]") && !!problem?.querySelector("button.abV5SearchRetry"), "C8 검색 결과 위에 ‘불러오지 못해 별 표시가 맞지 않을 수 있어요’(role=status)·[다시 시도]");
  const star = resultRows(w)[0]?.star;
  eq(star?.getAttribute("aria-disabled"), "true", "C8 읽지 못한 동안 별은 aria-disabled");
  star?.click();
  await w.flush(800);
  eq(posts(requests).length, 0, "C8 그때 누른 별은 저장 요청을 보내지 않음");
  stop();
  problem?.querySelector("button.abV5SearchRetry")?.click();
  await w.flush(1200);
  eq([!!w.doc.querySelector("#abV5SearchResults .abV5SearchFavProblem"), resultRows(w)[0]?.star.hasAttribute("aria-disabled"), resultRows(w)[0]?.fav], [false, false, true], "C8 다시 시도 → 알림이 사라지고 별이 눌림(저장된 기록의 별은 켜짐)");
  ok(w.doc.activeElement === w.doc.getElementById("abV5SearchInput"), "C8 다시 시도 뒤 초점은 검색 칸");
});
// Codex 재검토 R4: 즐겨찾기를 읽지 못한 뒤 검색어를 결과 0건인 것으로 바꿔도 읽기 실패 안내와 [다시 시도]가 남는다(예전에는 ‘검색 결과가 없어요.’ 만 남았다).
await scene(async (fx) => {
  const stop = intercept((r) => (favRead(r) ? failure(503) : null));
  const { w } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w, "주말 장보기");
  ok(!!w.doc.querySelector("#abV5SearchResults .abV5SearchFavProblem button.abV5SearchRetry"), "R4 (결과가 있는 검색어 = 읽기 실패 안내·다시 시도)");
  w.input(w.doc.getElementById("abV5SearchInput"), "결과없는검색어"); await w.flush(1200);
  const problem = w.doc.querySelector("#abV5SearchResults .abV5SearchFavProblem");
  eq([/검색 결과가 없어요/.test(resultsText(w)), /즐겨찾기를 불러오지 못해 별 표시가 맞지 않을 수 있어요/.test(strip(problem?.textContent)), !!problem?.querySelector("[role=status]"), !!problem?.querySelector("button.abV5SearchRetry")], [true, true, true, true], "R4 검색 결과가 0건이어도 즐겨찾기 읽기 실패 안내(role=status)와 [다시 시도]");
  stop();
  problem?.querySelector("button.abV5SearchRetry")?.click();
  await w.flush(1200);
  eq([!!w.doc.querySelector("#abV5SearchResults .abV5SearchFavProblem"), /검색 결과가 없어요/.test(resultsText(w))], [false, true], "R4 다시 시도로 읽으면 안내가 사라지고 0건 안내는 그대로");
  ok(w.doc.activeElement === w.doc.getElementById("abV5SearchInput"), "R4 다시 시도 뒤 초점은 검색 칸");
});
// Codex 1차 T2: 결과 모름인데 서버에 저장되지 않았다(쓰기 응답 5xx·쓰이지 않음) — 다시 읽어 별을 끄고 목록도 비운다.
await scene(async (fx) => {
  const stopWrite = intercept((r) => (favWrite(r) ? failure(503) : null));
  const { w } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w, "주말 장보기");
  resultRows(w)[0]?.star.click();
  await w.flush(400);
  stopWrite();
  await w.flush(1200);
  eq([await favCount(fx), resultRows(w)[0]?.fav, resultRows(w)[0]?.star.getAttribute("aria-pressed")], [0, false, "false"], "T2 결과 모름·서버에 없음 = 다시 읽어 별 꺼짐");
  w.input(w.doc.getElementById("abV5SearchInput"), ""); await w.flush(1200);
  eq([resultRows(w).length, /★로 자주 보는 거래를 즐겨찾기하세요/.test(resultsText(w))], [0, true], "T2 즐겨찾기 목록도 비어 있음");
});
// Codex 1차 C7·T2: 서버가 저장하고 200 을 보냈지만 본문을 읽지 못함 — 실패가 아니라 결과 모름(다시 읽어 실제 상태로).
await scene(async (fx) => {
  const override = async ({ url, method, real }) => {
    if (method !== "POST" || !url.pathname.startsWith("/u/api/favorites")) return null;
    await real();
    return { ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected end of JSON input"); }, text: async () => "" };
  };
  const { w, requests } = await openPage(fx, HOME, { mains: searchMains(), override });
  await openSearch(w, "주말 장보기");
  const before = favGets(requests).length;
  resultRows(w)[0]?.star.click();
  await w.flush(1500);
  eq([await favCount(fx), resultRows(w)[0]?.fav, favGets(requests).length > before], [1, true, true], "C7·T2 200 인데 본문을 못 읽음 = 다시 읽은 실제 상태(저장됨 → 별 켜짐)");
  eq(strip(w.doc.querySelector("#abV5SearchResults .abV5SearchFavStatus")?.textContent), "응답을 확인하지 못해 즐겨찾기가 바뀌었는지 알 수 없어요. 즐겨찾기를 다시 확인할게요.", "C7 그 안내(role=status)");
  w.input(w.doc.getElementById("abV5SearchInput"), ""); await w.flush(1200);
  eq(resultRows(w).length, 1, "T2 즐겨찾기 목록 1건");
});
// Codex 1차 C6·T2: 먼저 보낸 저장의 응답이 나중 저장의 응답보다 늦게 온다 — 늦은 응답이 나중 별을 되돌리지 않고, 겹친 저장이 끝나면 서버 목록으로 한 번 확정한다.
await scene(async (fx) => {
  fx.db.transactions.push(...bookRows());
  let release = null, n = 0;
  const gate = new Promise((resolve) => { release = resolve; });
  const override = async ({ url, method, real, hold }) => {
    if (method !== "POST" || !url.pathname.startsWith("/u/api/favorites")) return null;
    n += 1;
    if (n !== 1) return null;
    const res = await real();
    await hold(gate);
    return res;
  };
  const { w, requests } = await openPage(fx, HOME, { mains: searchMains(), override });
  await openSearch(w, "도서 구입");
  const [first, second] = resultRows(w);
  first?.star.click();
  await w.flush(200);
  second?.star.click();
  await w.flush(800);
  release();
  await w.flush(1500);
  eq([await favCount(fx), first?.star.classList.contains("isFav"), second?.star.classList.contains("isFav")], [2, true, true], "C6·T2 먼저 보낸 저장의 응답이 늦게 와도 두 별 모두 켜짐(서버 2건)");
  const lastPost = requests.indexOf(posts(requests).at(-1));
  eq(requests.slice(lastPost + 1).filter((r) => r.method === "GET" && r.url.startsWith("/u/api/favorites")).length, 1, "C6 겹친 저장이 끝난 뒤 서버 목록으로 한 번 확정");
  w.input(w.doc.getElementById("abV5SearchInput"), ""); await w.flush(1200);
  eq(resultRows(w).length, 2, "T2 즐겨찾기 목록 2건");
});
// Codex 재검토 R3: 서로 다른 별을 연달아 눌러 저장이 겹치고, 응답은 보낸 차례대로 오는데 첫 저장은 성공·둘째 저장은 서버가 분명히 거절 — 첫 성공의 목록은
// 진행 중인 저장 때문에 버리고, 마지막(거절) 뒤에 서버 목록을 다시 읽지 않아 화면 0건·서버 1건이었다. 겹친 적이 있으면 마지막 저장이 끝날 때 한 번 다시 읽어 확정한다.
await scene(async (fx) => {
  fx.db.transactions.push(...bookRows());
  let firstDone = null, n = 0;
  const first = new Promise((resolve) => { firstDone = resolve; });
  const rejected = { ok: false, error: "save_failed", reason: "favorite_save_failed", message: "즐겨찾기를 바꾸지 못했습니다. 기존 즐겨찾기는 그대로입니다. 잠시 후 다시 시도해 주세요." };
  const override = async ({ url, method, real }) => {
    if (method !== "POST" || !url.pathname.startsWith("/u/api/favorites")) return null;
    n += 1;
    if (n === 1) { const res = await real(); firstDone(); return res; }
    if (n === 2) { await first; await new Promise((resolve) => setImmediate(resolve)); return fakeResponse(503, rejected); }
    return null;
  };
  const { w, requests } = await openPage(fx, HOME, { mains: searchMains(), override });
  await openSearch(w, "도서 구입");
  const [a, b] = resultRows(w);
  a?.star.click();
  b?.star.click();
  await w.flush(1500);
  const lastPost = requests.indexOf(posts(requests).at(-1));
  eq([posts(requests).length, requests.slice(lastPost + 1).filter((r) => r.method === "GET" && r.url.startsWith("/u/api/favorites")).length], [2, 1], "R3 겹친 저장의 성공·거절: 마지막 저장(거절)이 끝난 뒤 서버 목록을 한 번 다시 읽음");
  eq([await favCount(fx), a?.star.classList.contains("isFav"), b?.star.classList.contains("isFav")], [1, true, false], "R3 서버 1건 = 성공한 별만 켜짐(거절한 별은 꺼짐)");
  eq(strip(w.doc.querySelector("#abV5SearchResults .abV5SearchFavStatus")?.textContent), rejected.message, "R3 거절 안내(role=status — 서버 문구)는 남음");
  w.input(w.doc.getElementById("abV5SearchInput"), ""); await w.flush(1200);
  eq([resultRows(w).length, resultRows(w)[0]?.fav], [1, true], "R3 즐겨찾기 목록 = 서버(1건)");
});

// ── W7 검색 결과 역할 ─────────────────────────────────────────────────────────────
await scene(async (fx) => {
  const { w } = await openPage(fx, HOME, { mains: searchMains() });
  await openSearch(w, "주말 장보기");
  const box = w.doc.getElementById("abV5SearchResults");
  const row = box.querySelector(".abV5SearchRow");
  eq([box.getAttribute("role"), row?.getAttribute("role"), row?.querySelector("a.abV5SearchRowLink")?.hasAttribute("role")], ["list", "listitem", false], "W7 목록 항목 역할은 행(div)에, 링크에는 역할을 덮지 않음");
});

// ── N2 즐겨찾기 표식 행이 없으면 읽지 않음 ─────────────────────────────────────────────
await scene(async (fx) => {
  for (const path of [HOME, `/budgets?month=2026-07&household_id=${HH}`, `/reports?month=2026-07&household_id=${HH}`]) {
    const { w, requests } = await openPage(fx, path, { mains: [M.FAVROWS] });
    await w.flush(1500);
    eq(favGets(requests).length, 0, `N2 ${path.split("?")[0]} — [data-fav-key] 행이 없으면 즐겨찾기 조회 없음`);
  }
  const withRow = await openPage(fx, HOME, { mains: [M.FAVROWS], before: (w) => { const d = w.doc.createElement("div"); d.setAttribute("data-fav-key", legacyKey); w.doc.body.appendChild(d); } });
  await withRow.w.flush(1500);
  eq(favGets(withRow.requests).length, 1, "N2 [data-fav-key] 행이 있으면 한 번만 읽음");
  const late = await openPage(fx, HOME, { mains: [M.FAVROWS] });
  const d = late.w.doc.createElement("div"); d.setAttribute("data-fav-key", legacyKey); late.w.doc.body.appendChild(d);
  await late.w.flush(1500);
  eq(favGets(late.requests).length, 1, "N2 행이 나중에 생기면 그때 한 번 읽음");
});

// ── W4 빠른 입력 시트 ─────────────────────────────────────────────────────────────
const sheetOpen = (w) => { const o = w.doc.querySelector(".abQuickInputOverlay"); return !!o && !o.hasAttribute("hidden"); };
const searchOpen = (w) => { const o = w.doc.getElementById("abV5Search"); return !!o && !o.hidden; };
const notifOpen = (w) => { const o = w.doc.getElementById("abV5Notif"); return !!o && !o.hidden; };
const quickTriggers = (w) => w.doc.querySelectorAll('[data-ab-quick-open],a[href^="/app?"][href$="#add"],a[href^="/app?"][href$="#quick"]');
for (const [label, from] of [["예산", `/budgets?month=2026-07&household_id=${HH}`], ["소비 분석", `/my/analysis?month=2026-07&household_id=${HH}`], ["리포트", `/reports?month=2026-07&household_id=${HH}`]]) {
  await scene(async (fx) => {
    const session = new Map();
    // Codex 1차 T3: 화면에 실리는 날짜 상세 스크립트도 함께 돌리고, 이 탭의 방문 기록을 따라간다 — 창이 남긴 이동(주소 대입 = 새 칸, "back" = 한 칸 뒤,
    // "replace:<주소>" = 지금 칸 바꾸기)을 그대로 밟아 실제로 돌아간 화면을 연다(원하는 화면을 따로 만들어 열지 않는다).
    const mains = [M.OVERLAYS, M.SEARCH, M.QUICK, M.DAY];
    const tab = [`${BASE}${from}`];
    const follow = (w) => { for (const nav of w.navigations) { if (nav === "back") tab.pop(); else if (nav.startsWith("replace:")) tab[tab.length - 1] = nav.slice(8); else tab.push(new URL(nav, BASE).href); } return tab.at(-1) || ""; };
    const a = await openPage(fx, from, { mains, session });
    const triggers = quickTriggers(a.w);
    const trigger = triggers.at(-1);
    // 단추가 없으면 실패를 적고 이 장면을 끝낸다(예외로 멈추지 않는다).
    if (!ok(!!trigger && !a.w.doc.querySelector("section#add"), `W4 ${label}: 입력 칸 없는 화면의 ‘입력’ 단추`)) return;
    const opener = { idx: triggers.indexOf(trigger), text: strip(trigger.textContent), href: trigger.getAttribute("href") || "" };
    trigger.focus();
    trigger.click();
    await a.w.flush(100);
    const nav = a.w.navigations.at(-1) || "";
    const navUrl = new URL(nav, BASE);
    const saved = JSON.parse(session.get("abQuickFrom") || "null");
    ok(navUrl.pathname === "/app" && navUrl.searchParams.get("quick") === "1" && navUrl.hash === "#quick" && /^[a-z0-9]{4,}$/.test(navUrl.searchParams.get("qf") || ""), `W4 ${label}: 홈으로 넘어가며 짝 글자 qf 만 실음`);
    ok(!navUrl.searchParams.has("from") && !nav.includes(encodeURIComponent(from)), `W4 ${label}: 돌아갈 주소는 주소창에 싣지 않음`);
    eq([saved?.nonce === navUrl.searchParams.get("qf"), saved?.from, saved?.idx], [true, from, opener.idx], `W4 ${label}: 연 화면·연 단추를 이 탭의 sessionStorage 에`);
    // 넘어간 홈 — 방문 기록을 따라 연다(이 탭의 방문 기록 칸 수 = history.length).
    const next = follow(a.w);
    const b = await openPage(fx, next.replace(BASE, ""), { mains, session, before: (w) => { w.win.history.length = tab.length; } });
    tab[tab.length - 1] = b.w.url;
    eq([tab.length, sheetOpen(b.w), b.w.url.replace(BASE, "")], [2, true, HOME], `W4 ${label}: 홈에서 시트가 열리고 주소의 quick·qf·#quick 을 지움`);
    eq(session.has("abQuickFrom"), false, `W4 ${label}: 쓴 기록(abQuickFrom)은 지움`);
    b.w.key("Escape");
    await b.w.flush(100);
    eq([sheetOpen(b.w), b.w.navigations.at(-1)], [false, "back"], `W4 ${label}: Esc = 시트를 닫고 연 화면으로(방문 기록 한 칸 뒤로)`);
    const ret = JSON.parse(session.get("abQuickReturn") || "null");
    eq([ret?.from, ret?.idx], [from, opener.idx], `W4 ${label}: 돌아갈 화면의 초점 기록(abQuickReturn)`);
    // 돌아간 화면 = 방문 기록을 따라간 칸. pageshow 뒤 실제로 초점을 받은 단추가 연 단추(같은 자리·같은 글·같은 주소)인지 본다.
    const back = follow(b.w);
    eq(back, `${BASE}${from}`, `W4 ${label}: 방문 기록을 따라 돌아간 화면 = 연 화면`);
    const c = await openPage(fx, back.replace(BASE, "") || from, { mains, session });
    c.w.win.dispatchEvent(new c.w.win.Event("pageshow"));
    await c.w.flush(400);
    const focused = c.w.doc.activeElement;
    eq([quickTriggers(c.w).indexOf(focused), strip(focused?.textContent), focused?.getAttribute?.("href") || ""], [opener.idx, opener.text, opener.href], `W4 ${label}: 돌아온 화면에서 초점은 연 ‘입력’ 단추(같은 자리·같은 글·같은 주소)`);
    eq(session.has("abQuickReturn"), false, `W4 ${label}: 초점 기록은 한 번 쓰고 지움`);
    // 새로고침(지운 주소)으로는 시트가 다시 열리지 않는다.
    const again = await openPage(fx, b.w.url.replace(BASE, ""), { mains });
    eq(sheetOpen(again.w), false, `W4 ${label}: 지운 주소를 새로고침해도 시트가 다시 열리지 않음`);
  });
}
await scene(async (fx) => {
  // 방문 기록이 달라졌으면(이 탭의 첫 화면 등) 그 주소로 바꿔 연다.
  const session = new Map([["abQuickFrom", JSON.stringify({ nonce: "abc12345", from: `/budgets?month=2026-07&household_id=${HH}`, idx: 1, at: Date.parse("2026-07-16T03:00:00Z") })]]);
  const b = await openPage(fx, `${HOME}&quick=1&qf=abc12345#quick`, { mains: [M.OVERLAYS, M.SEARCH, M.QUICK, M.DAY], session });
  b.w.key("Escape"); await b.w.flush(100);
  eq(b.w.navigations.at(-1), `replace:${BASE}/budgets?month=2026-07&household_id=${HH}`, "W4 방문 기록이 한 칸이면 연 화면 주소로 바꿔 열기");
  // 바꾼 짝 글자·바깥 주소·오래된 기록은 따르지 않는다. Codex 1차 C12: 역슬래시로 시작해 브라우저가 바깥 주소로 읽는 꼴·미래 시각도.
  for (const [label, saved, qf] of [
    ["짝 글자가 다름", { nonce: "abc12345", from: "/budgets", idx: 0, at: Date.parse("2026-07-16T03:00:00Z") }, "zzz99999"],
    ["바깥 주소", { nonce: "abc12345", from: "//evil.example/x", idx: 0, at: Date.parse("2026-07-16T03:00:00Z") }, "abc12345"],
    ["10분 넘은 기록", { nonce: "abc12345", from: "/budgets", idx: 0, at: Date.parse("2026-07-16T02:40:00Z") }, "abc12345"],
    ["C12 역슬래시 바깥 주소(/\\…)", { nonce: "abc12345", from: "/\\evil.example/x", idx: 0, at: Date.parse("2026-07-16T03:00:00Z") }, "abc12345"],
    ["C12 미래 시각(30분 뒤)", { nonce: "abc12345", from: "/budgets", idx: 0, at: Date.parse("2026-07-16T03:30:00Z") }, "abc12345"],
  ]) {
    const s = new Map([["abQuickFrom", JSON.stringify(saved)]]);
    const p = await openPage(fx, `${HOME}&quick=1&qf=${qf}#quick`, { mains: [M.OVERLAYS, M.SEARCH, M.QUICK, M.DAY], session: s });
    ok(sheetOpen(p.w), `W4 ${label}: 시트는 열림`);
    p.w.key("Escape"); await p.w.flush(100);
    eq([sheetOpen(p.w), p.w.navigations.length, p.w.url.replace(BASE, "")], [false, 0, HOME], `W4 ${label}: 닫아도 넘어가지 않음(홈에 남고 주소는 지움)`);
  }
  // 홈에서 바로 연 시트: 닫으면 연 단추로 초점, 넘어가지 않음.
  const h = await openPage(fx, HOME, { mains: [M.OVERLAYS, M.SEARCH, M.QUICK, M.DAY] });
  const t = quickTriggers(h.w)[0];
  t.focus(); t.click(); await h.w.flush(100);
  ok(sheetOpen(h.w) && h.w.navigations.length === 0, "W4 홈에서 연 시트는 넘어가지 않음");
  h.w.key("Escape"); await h.w.flush(100);
  eq([sheetOpen(h.w), h.w.doc.activeElement === t, h.w.navigations.length], [false, true, 0], "W4 홈에서 닫으면 연 단추로 초점");
});
// Codex 재검토 R5: 입력 칸 없는 화면(예산)에서 연 시트를 오래 열어 두었다 닫는다 — 처음 적은 시각에서 10분이 지났으면 연 화면으로 넘어가지 않고 그 자리(홈)에서 닫는다
// (예전에는 읽을 때만 시각을 보고 그 시각을 버려, 600,001 ms 뒤에 닫아도 연 화면으로 넘어갔다). 10분 안이면 예전처럼 연 화면으로 돌아간다.
for (const [label, wait, expected] of [["9분 59초", 599000, "back"], ["10분 넘김(600,001 ms)", 600001, null]]) {
  await scene(async (fx) => {
    const from = `/budgets?month=2026-07&household_id=${HH}`;
    const session = new Map();
    const mains = [M.OVERLAYS, M.SEARCH, M.QUICK, M.DAY];
    const a = await openPage(fx, from, { mains, session });
    const trigger = quickTriggers(a.w).at(-1);
    if (!ok(!!trigger, `R5 ${label}: (예산 화면의 ‘입력’ 단추)`)) return;
    trigger.focus();
    trigger.click();
    await a.w.flush(100);
    const nav = new URL(a.w.navigations.at(-1) || "/", BASE);
    const b = await openPage(fx, `${nav.pathname}${nav.search}${nav.hash}`, { mains, session, before: (w) => { w.win.history.length = 2; } });
    ok(sheetOpen(b.w) && b.w.url.replace(BASE, "") === HOME, `R5 ${label}: (홈에서 시트가 열리고 주소를 지움)`);
    const overlay = b.w.doc.querySelector(".abQuickInputOverlay");
    ok(!!overlay && overlay.contains(b.w.doc.activeElement), `R5 ${label}: (열린 시트 안에 초점)`);
    await b.w.flush(wait);
    b.w.key("Escape");
    await b.w.flush(100);
    eq([sheetOpen(b.w), b.w.navigations.at(-1) ?? null, b.w.url.replace(BASE, "")], [false, expected, HOME], `R5 ${label}: ${expected ? "연 화면으로 돌아감(방문 기록 한 칸 뒤로)" : "넘어가지 않고 그 자리(홈)에서 닫음"}`);
    eq(session.has("abQuickReturn"), !!expected, `R5 ${label}: 돌아갈 화면의 초점 기록(abQuickReturn)은 ${expected ? "남김" : "남기지 않음"}`);
    // 그 자리에서 닫을 때는 시트를 연 때의 초점 자리(다른 화면에서 넘어와 열렸으면 본문)로 돌려준다 — 숨긴 시트 안의 입력 칸에 초점이 남지 않는다.
    if (!expected) eq([overlay.contains(b.w.doc.activeElement), b.w.doc.activeElement === b.w.doc.body], [false, true], `R5 ${label}: 닫은 뒤 초점이 숨긴 시트 안에 남지 않음(시트를 연 때의 자리 = 본문)`);
  });
}
await scene(async (fx) => {
  // 겹친 창: 빠른 입력 위 검색 → Esc 한 번 = 검색만, 한 번 더 = 시트.
  const { w } = await openPage(fx, HOME, { mobile: false, mains: [M.OVERLAYS, M.SEARCH, M.QUICK, M.DAY] });
  quickTriggers(w)[0].click(); await w.flush(100);
  w.key("k", { ctrlKey: true }); await w.flush(200);
  eq([sheetOpen(w), searchOpen(w)], [true, true], "W4 빠른 입력 위에 검색(Ctrl+K)");
  w.key("Escape"); await w.flush(100);
  eq([searchOpen(w), sheetOpen(w)], [false, true], "W4 Esc 한 번 = 맨 위(검색)만 닫음");
  w.key("Escape"); await w.flush(100);
  eq([searchOpen(w), sheetOpen(w)], [false, false], "W4 Esc 한 번 더 = 시트 닫음");
  // 검색 위에서 Ctrl+K 는 맨 위가 아니면 아무것도 하지 않는다(빠른 입력 위에 다시 연 검색 → 검색이 맨 위라 닫힘).
  quickTriggers(w)[0].click(); await w.flush(100);
  w.key("k", { ctrlKey: true }); await w.flush(200);
  w.key("k", { ctrlKey: true }); await w.flush(100);
  eq([searchOpen(w), sheetOpen(w)], [false, true], "W4 Ctrl+K 다시 = 맨 위 검색만 닫음");
});
await scene(async (fx) => {
  // 알림 센터 위 검색 → Esc 한 번 = 검색만. 몸통 표식은 둘 다 닫혀야 뗀다.
  const { w } = await openPage(fx, HOME, { mobile: false, mains: [M.OVERLAYS, M.SEARCH, M.NOTIF, M.QUICK, M.DAY] });
  const bell = w.doc.createElement("button"); bell.setAttribute("data-abv5-notif-open", ""); w.doc.body.appendChild(bell);
  bell.focus(); bell.click(); await w.flush(300);
  ok(notifOpen(w), "W4 알림 센터 열림");
  w.key("k", { ctrlKey: true }); await w.flush(200);
  eq([searchOpen(w), notifOpen(w)], [true, true], "W4 알림 위에 검색");
  w.key("Escape"); await w.flush(100);
  eq([searchOpen(w), notifOpen(w), w.doc.body.classList.contains("abV5SearchOpen")], [false, true, true], "W4 Esc 한 번 = 검색만 닫고 몸통 표식은 알림이 열려 있어 그대로");
  w.key("Escape"); await w.flush(100);
  eq([notifOpen(w), w.doc.body.classList.contains("abV5SearchOpen")], [false, false], "W4 Esc 한 번 더 = 알림 닫고 몸통 표식 뗌");
});
// Codex 1차 C10·T3: 달력에서 연 날짜 상세 위에 검색(Ctrl+K) — Esc 한 번에 맨 위(검색)만, 한 번 더 = 날짜 상세(연 날짜로 초점).
const dayOpen = (w) => { const o = w.doc.querySelector(".abDayDetailOverlay"); return !!o && !o.hasAttribute("hidden"); };
await scene(async (fx) => {
  const { w } = await openPage(fx, `${HOME}&view=calendar`, { mobile: false, mains: [M.OVERLAYS, M.SEARCH, M.NOTIF, M.QUICK, M.DAY] });
  const day = w.doc.querySelector("a.calDay.hasRec[data-ab-day]");
  if (!ok(!!day, "C10 (달력의 기록 있는 날 링크)")) return;
  day.focus(); day.click();
  await w.flush(800);
  ok(dayOpen(w), "C10 날짜 상세 열림");
  w.key("k", { ctrlKey: true }); await w.flush(200);
  eq([searchOpen(w), dayOpen(w)], [true, true], "C10 날짜 상세 위에 검색(Ctrl+K)");
  w.key("Escape"); await w.flush(100);
  eq([searchOpen(w), dayOpen(w)], [false, true], "C10 Esc 한 번 = 맨 위(검색)만 닫고 날짜 상세는 그대로");
  w.key("Escape"); await w.flush(100);
  eq([dayOpen(w), w.doc.activeElement === day], [false, true], "C10 Esc 한 번 더 = 날짜 상세 닫고 연 날짜로 초점");
  eq(w.log, [], "C10 스크립트 오류 없음");
});
// Codex 1차 C11 — 재현 안 됨의 근거(고치지 않음): ‘이 날 기록 추가’ 가 있는 날짜 상세는 홈(/app)의 달력 보기에서만 열리고, 그 화면에는 입력 칸
// (section#add)이 있어 빠른 입력이 그 자리에서 열린다 — 넘어가지 않으니 돌아갈 단추 번호(idx)를 적지 않고, 닫으면 연 날짜로 초점이 돌아온다.
// 입력 칸이 없는 화면(예산·소비 분석·리포트)에는 달력 날짜 링크가 없다. 이 장면이 떨어지면(달력이 입력 칸 없는 화면에 생기면) C11 을 다시 본다.
await scene(async (fx) => {
  const session = new Map();
  const { w } = await openPage(fx, `${HOME}&view=calendar`, { mobile: false, session, mains: [M.OVERLAYS, M.SEARCH, M.NOTIF, M.QUICK, M.DAY] });
  ok(!!w.doc.querySelector("section#add"), "C11 근거: 달력 화면에는 입력 칸(section#add)이 있다");
  const day = w.doc.querySelector("a.calDay.hasRec[data-ab-day]");
  if (!ok(!!day, "C11 근거 (달력의 기록 있는 날 링크)")) return;
  day.focus(); day.click();
  await w.flush(800);
  const add = w.doc.querySelector(".abDayDetailOverlay [data-ab-day-add]");
  if (!ok(!!add && !add.hasAttribute("hidden"), "C11 근거: 날짜 상세의 ‘이 날 기록 추가’")) return;
  add.click();
  await w.flush(300);
  eq([sheetOpen(w), w.navigations.length, session.has("abQuickFrom")], [true, 0, false], "C11 근거: ‘이 날 기록 추가’ = 그 자리에서 빠른 입력(넘어가지 않고 돌아갈 단추 번호를 적지 않음)");
  w.key("Escape"); await w.flush(200);
  eq([sheetOpen(w), w.doc.activeElement === day], [false, true], "C11 근거: 빠른 입력을 닫으면 연 날짜로 초점");
  for (const path of [`/budgets?month=2026-07&household_id=${HH}`, `/my/analysis?month=2026-07&household_id=${HH}`, `/reports?month=2026-07&household_id=${HH}`]) {
    const shown = await page(fx, path);
    ok(!/data-ab-day="/.test(shown.html) && !/<section[^>]*\bid="add"/.test(shown.html), `C11 근거: 입력 칸이 없는 화면(${path.split("?")[0]})에는 달력 날짜 링크도 없다`);
  }
});

// ── W6 금액 가리기의 제목 ─────────────────────────────────────────────────────────
const w6Rows = () => [
  tx({ id: "p-memo-bus", transaction_date: "2026-07-14", amount: 7300, category: "교통", memo: "버스 7300", raw_text: "버스 7300", payment_method: "현금", created_at: "2026-07-14T04:00:00Z" }),
  tx({ id: "p-bus-line", transaction_date: "2026-07-14", amount: 1500, category: "교통", memo: "7300번 버스", raw_text: "7300번 버스 1500", payment_method: "현금", created_at: "2026-07-14T05:00:00Z" }),
  tx({ id: "p-dessert", transaction_date: "2026-07-13", amount: 5000, category: "카페/간식", memo: "후식 오천원", raw_text: "후식 오천원", payment_method: "현금", created_at: "2026-07-13T03:00:00Z" }),
  tx({ id: "p-line2", transaction_date: "2026-07-13", amount: 1400, category: "교통", memo: "2호선", raw_text: "2호선 1400", payment_method: "현금", created_at: "2026-07-13T04:00:00Z" }),
  tx({ id: "p-floor7", transaction_date: "2026-07-12", amount: 9000, category: "식비", memo: "7층 식당", raw_text: "7층 식당 9000", payment_method: "현금", created_at: "2026-07-12T04:00:00Z" }),
  tx({ id: "p-raw-only", transaction_date: "2026-07-12", amount: 4500, category: "카페/간식", memo: "", raw_text: "커피 4500", source: "kakao", payment_method: "현금", created_at: "2026-07-12T05:00:00Z" }),
];
const W6_EXPECT = { "p-memo-bus": "교통", "p-bus-line": "", "p-dessert": "카페/간식", "p-line2": "", "p-floor7": "", "p-raw-only": "카페/간식" };
const titleCell = (html, id) => { const m = new RegExp(`<article class="v8-tx" id="tx-${id}"[\\s\\S]*?<b>([\\s\\S]*?)</b>`).exec(html); return m ? m[1] : null; };
await scene(async (fx) => {
  fx.db.transactions.push(...w6Rows());
  for (const [label, path] of [["홈", `${HOME}&feed=all`], ["거래내역", `${HOME}&tab=transactions`]]) {
    const shown = await page(fx, path);
    for (const [id, safe] of Object.entries(W6_EXPECT)) {
      const cell = titleCell(shown.html, id);
      // Codex 1차 T4: 행이 없으면 늘 실패로 센다(예전에는 홈의 원문만 있는 행이 빠져도 말없이 넘어갔다 — 그 행은 아래 따로 본다).
      if (!ok(cell !== null, `W6 ${label}: ${id} 행이 있어야 함`)) continue;
      const full = fx.db.transactions.find((t) => t.id === id);
      // 홈 행의 제목은 원문에서 금액을 뺀 글이다(home-v2-render homeV2RowTitleV229150 — 원문만 있는 카카오 기록 ‘커피 4500’ → ‘커피’). 거래내역은 원문 그대로.
      if (label === "홈" && !full.memo) { eq(cell, "커피", `W6 ${label}: 원문만 있는 기록은 금액을 뺀 제목(‘커피’) 그대로`); continue; }
      const title = full.memo || full.raw_text || full.category;
      // V22.9.161: 두 벌 제목은 bdi(1년 캐시 스타일의 `.v8-tx-main span` 규칙이 닿지 않게 — validate-v229161-title-fix).
      if (safe) eq(cell, `<bdi class="abTitleFull">${title}</bdi><bdi class="abTitleSafe" hidden>${safe}</bdi>`, `W6 ${label}: ‘${title}’ = 두 벌 제목(가리면 ‘${safe}’)`);
      else eq(cell, title, `W6 ${label}: ‘${title}’ 은 금액 낱말이 아니라 그대로`);
    }
    eq((shown.html.match(/<style id="abTitlePrivacyStyle">/g) || []).length, 1, `W6 ${label}: 제목 가리기 규칙 한 번(head)`);
    ok(shown.html.indexOf('<style id="abTitlePrivacyStyle">') < shown.html.indexOf("</head>"), `W6 ${label}: 규칙은 head 안`);
  }
  const plain = await page(fx, `/budgets?month=2026-07&household_id=${HH}`);
  ok(!plain.html.includes("abTitlePrivacyStyle"), "W6 두 벌 제목이 없는 화면에는 규칙을 붙이지 않음");
  const analysis = await page(fx, `/my/analysis?month=2026-07&household_id=${HH}`);
  ok(!analysis.html.includes("abTitlePrivacyStyle") && !analysis.html.includes("abTitleFull"), "W6 소비 분석(R3)에는 붙지 않음");
  // 검색 API·즐겨찾기 API 의 privacy_title.
  const found = await api(fx, `/u/api/tx/search?q=${encodeURIComponent("버스")}&household=${HH}`);
  const byId = Object.fromEntries((found.data?.results || []).map((r) => [r.id, r.privacy_title]));
  eq([byId["p-memo-bus"], byId["p-bus-line"]], ["교통", ""], "W6 검색 API: ‘버스 7300’ privacy_title = 교통, ‘7300번 버스’ = 빈 글");
  const fav = await api(fx, "/u/api/favorites", "POST", { household: HH, id: "p-memo-bus", record_id: "p-memo-bus", tx: { id: "p-memo-bus", record_id: "p-memo-bus", type: "expense", amount: 7300, memo: "버스 7300", category: "교통", payment_method: "현금", transaction_date: "2026-07-14", month: "2026-07" } });
  eq(fav.data?.favorites?.map((f) => [f.memo, f.privacy_title]), [["버스 7300", "교통"]], "W6 즐겨찾기 API privacy_title(저장한 메모는 그대로)");
  eq(fx.db.transactions.find((t) => t.id === "p-memo-bus").memo, "버스 7300", "W6 저장한 메모는 바꾸지 않음");
  // 검색 창: 금액 가리기를 켜면 privacy_title 이 보이고, 끄면 원래 제목.
  for (const hidden of [true, false]) {
    const { w } = await openPage(fx, HOME, { mains: searchMains(), before: (win) => { if (hidden) win.doc.documentElement.setAttribute("data-ab-hide-amounts", ""); } });
    await openSearch(w, "버스");
    const memos = Object.fromEntries(resultRows(w).map((r) => [abidOf(r.href), r.memo]));
    eq([memos["p-memo-bus"], memos["p-bus-line"]], hidden ? ["교통", "7300번 버스"] : ["버스 7300", "7300번 버스"], `W6 검색 창 제목(가리기 ${hidden ? "켬" : "끔"})`);
  }
});
{
  // 판정 함수(세 화면이 같은 함수): 넓히지 않은 금액 읽기 그대로.
  const cases = [["버스 7300", 7300, "교통"], ["7300번 버스", 1500, ""], ["7300번 버스", 7300, ""], ["2호선", 1400, ""], ["7층 식당", 9000, ""], ["후식 오천원", 5000, "카페/간식"], ["점심 12,000", 12000, "식비"], ["교통비 -7300", -7300, "교통"], ["아이폰 15 케이스", 30000, ""], ["주말 장보기", 148000, ""],
    // Codex 1차 C13: 정규화한 제목으로 판정(‘처넌’ → ‘천원’), 숫자 바로 뒤의 수량·규격 단위는 금액이 아니다 — 단위 앞 숫자가 금액과 같아도 그대로 보인다.
    ["커피 처넌", 1000, "카페/간식"], ["생수 500ml", 500, ""], ["이벤트 1500명", 1500, ""], ["원두 1000g", 1000, ""], ["회원 2000명 이벤트", 2000, ""],
    // 금액 읽기가 금액으로 읽는 단위 앞 맨숫자(띄어 쓴 단위·㎖ 같은 단위 글자 — 금액과 다른 수)도 단위로 보고 그대로 둔다.
    ["생수 2000㎖", 1500, ""], ["우유 1,000 ml", 2500, ""], ["회의실 1203 호", 5000, ""],
    // 수량과 금액이 함께 있으면 금액 낱말로 가린다.
    ["사과 3개 3000", 3000, "식비"], ["택시 2km 4800", 4800, "교통"], ["커피 2잔 9000원", 9000, "카페/간식"],
    // Codex 재검토 R6: 전각 단위·한글 자릿수가 붙은 수량도 두 판정 모두 정규화(NFKC)한 뒤 수량+단위로 본다(금액 읽기는 넓히지 않는다).
    ["우유 500ｍｌ", 500, ""], ["음료 ５００％", 500, ""], ["유산균 1만 개", 10000, ""], ["유산균 1만 개", 500, ""], ["인원 1천 명", 1000, ""], ["사과 오천 개", 5000, ""], ["생수 ２０００㎖", 1500, ""],
    // 금액은 그대로 가린다(전각 숫자 금액·‘만원’·단위가 뒤에 없는 한글 자릿수·수량과 금액이 함께).
    ["버스 ７３００", 7300, "교통"], ["회식 1만원", 10000, "식비"], ["택시 1만", 10000, "교통"], ["우유 500ｍｌ 2500", 2500, "식비"], ["간식 2천원 3개", 2000, "카페/간식"]];
  for (const [title, amount, expected] of cases) eq(transactionTitlePrivacyV229160(title, { amount, category: expected || "교통" }) ? (expected || "교통") : "", expected, `W6 판정: ‘${title}’(금액 ${amount})`);
  eq(transactionTitlePrivacyV229160("택시 9000", { amount: 9000, category: "", type: "income" }), "수입", "W6 판정: 분류가 없으면 ‘수입’·‘지출’");
  const msg = renderHomeV2MsgV229150({ kind: "kakao", count: 1, at: "2026-07-16T02:00:00Z", row: { transaction_date: "2026-07-16", type: "expense", amount: 7300, memo: "버스 7300", category: "교통" } }, { todayStr: "2026-07-16" });
  ok(msg.includes('<bdi class="abTitleFull">버스 7300</bdi><bdi class="abTitleSafe" hidden>교통</bdi>'), "W6 홈 ‘카톡에서 받아 적었어요’ 줄의 제목도 두 벌");
}
// Codex 1차 T4: 원문만 있는 카카오 기록(메모 없음·원문 ‘커피 4500’)을 따로 — 홈 행이 꼭 있고 제목은 금액을 뺀 ‘커피’, 거래내역은 원문의 두 벌 제목.
await scene(async (fx) => {
  fx.db.transactions.push(tx({ id: "p-raw-only", transaction_date: "2026-07-12", amount: 4500, category: "카페/간식", memo: "", raw_text: "커피 4500", source: "kakao", payment_method: "현금", created_at: "2026-07-12T05:00:00Z" }));
  const home = await page(fx, `${HOME}&feed=all`);
  eq(titleCell(home.html, "p-raw-only"), "커피", "T4 홈: 원문만 있는 기록 행이 있고 제목은 금액을 뺀 ‘커피’");
  const list = await page(fx, `${HOME}&tab=transactions`);
  eq(titleCell(list.html, "p-raw-only"), '<bdi class="abTitleFull">커피 4500</bdi><bdi class="abTitleSafe" hidden>카페/간식</bdi>', "T4 거래내역: 원문 그대로의 두 벌 제목");
});
// Codex 1차 C14: 홈 행의 읽기 이름 = 지금 보이는 제목 한 번·날짜 줄(.v8-tx-meta)·금액 — 두 벌 제목의 첫 span 을 날짜 줄로 읽지 않고, 가리기를 바꾸면 다시 단다.
// 분류 동그라미도 날짜 줄의 분류로 키를 얻는다. C15: 열린 거래 상세 시트의 제목도 가리기를 따라 바뀐다.
const withDialog = (win) => { win.win.HTMLDialogElement = function HTMLDialogElement() {}; win.win.HTMLDialogElement.prototype.showModal = function () {}; };
await scene(async (fx) => {
  fx.db.transactions.push(...w6Rows());
  const { w } = await openPage(fx, `${HOME}&feed=all`, { mains: [M.DETAIL], mutations: true, before: withDialog });
  const labelOf = (id) => w.doc.querySelector(`#tx-${id} .v8-tx-main`)?.getAttribute("aria-label") || "";
  const metaOf = (id) => strip(w.doc.querySelector(`#tx-${id} .v8-tx-meta`)?.textContent);
  ok(metaOf("p-memo-bus").startsWith("7월 14일 · 교통 · 현금"), "C14 (날짜 줄 = .v8-tx-meta)");
  eq(labelOf("p-memo-bus"), `버스 7300, ${metaOf("p-memo-bus")}, -7,300원, 수정·삭제 상세 보기`, "C14 읽기 이름 = 제목 한 번·날짜 줄·금액(두 벌 제목을 날짜 줄로 읽지 않음)");
  eq(labelOf("p-bus-line"), `7300번 버스, ${metaOf("p-bus-line")}, -1,500원, 수정·삭제 상세 보기`, "C14 금액 낱말 없는 제목의 행도 같은 꼴");
  w.doc.documentElement.setAttribute("data-ab-hide-amounts", "");
  await w.flush(50);
  eq(labelOf("p-memo-bus"), `교통, ${metaOf("p-memo-bus")}, -7,300원, 수정·삭제 상세 보기`, "C14 금액 가리기를 켜면 읽기 이름의 제목도 가린 제목(분류명)");
  w.doc.documentElement.removeAttribute("data-ab-hide-amounts");
  await w.flush(50);
  eq(labelOf("p-memo-bus").split(", ")[0], "버스 7300", "C14 끄면 읽기 이름도 원래 제목");
  // 열린 상세 시트.
  w.doc.querySelector("#tx-p-memo-bus .v8-tx-main")?.click();
  await w.flush(50);
  const sheetTitle = () => strip(w.doc.querySelector("dialog [data-ab-tx-overview] h3")?.textContent);
  eq(sheetTitle(), "버스 7300", "C15 거래 상세 시트 제목(가리기 끔)");
  w.doc.documentElement.setAttribute("data-ab-hide-amounts", "");
  await w.flush(50);
  eq(sheetTitle(), "교통", "C15 열린 상세 시트의 제목도 가리기를 켜면 가린 제목으로");
  w.doc.documentElement.removeAttribute("data-ab-hide-amounts");
  await w.flush(50);
  eq(sheetTitle(), "버스 7300", "C15 끄면 원래 제목으로");
  eq(w.log, [], "C14 스크립트 오류 없음");
  // 분류 동그라미: 분류 키 함수에 넘긴 분류 = 날짜 줄의 분류.
  const calls = [];
  await openPage(fx, `${HOME}&feed=all`, { mains: [M.CIRCLE], before: (win) => { win.win.abCategoryKey = (category, type, memo) => { calls.push([category, type, memo]); return "transport"; }; } });
  eq(calls.find((call) => call[2] === "버스 7300"), ["교통", "expense", "버스 7300"], "C14 분류 동그라미는 날짜 줄(.v8-tx-meta)의 분류로(두 벌 제목의 첫 span 이 아님)");
});
// Codex 1차 C15: 활동 목록(넓은 화면)과 달력 날짜 상세도 서버가 판정한 대체 제목(privacy_title)을 받아, 금액 가리기를 켜면 그 제목을 보이고 읽는다.
await scene(async (fx) => {
  fx.db.transactions.push(...w6Rows());
  const recent = await api(fx, `/u/api/recent-transactions?month=2026-07&household_id=${HH}`);
  const dayApi = await api(fx, `/u/api/day-transactions?date=2026-07-14&household_id=${HH}`);
  const pick = (list, id) => (list || []).find((r) => r.id === id) || {};
  eq([pick(recent.data?.rows, "p-memo-bus").privacy_title, pick(recent.data?.rows, "p-bus-line").privacy_title, pick(dayApi.data?.items, "p-memo-bus").privacy_title, pick(dayApi.data?.items, "p-bus-line").privacy_title], ["교통", "", "교통", ""], "C15 최근·날짜 기록 API 의 privacy_title(‘버스 7300’ = 교통, ‘7300번 버스’ = 빈 글)");
  const hide = (win) => win.doc.documentElement.setAttribute("data-ab-hide-amounts", "");
  // 활동 목록.
  const rail = await openPage(fx, HOME, { mobile: false, mains: [M.RAIL], mutations: true, before: hide });
  await rail.w.flush(800);
  const item = () => rail.w.doc.querySelectorAll("a.abActivityItem").find((a) => /p-memo-bus|2026-07-14/.test(a.getAttribute("href") || "") && (a.getAttribute("data-ab-title-full") === "버스 7300" || strip(a.querySelector("span > b")?.textContent) === "버스 7300"));
  eq([strip(item()?.querySelector("span > b")?.textContent), (item()?.getAttribute("aria-label") || "").split(", ")[0]], ["교통", "교통"], "C15 활동 목록: 가리기를 켜면 ‘버스 7300’ 은 화면 제목·읽기 이름 모두 ‘교통’");
  rail.w.doc.documentElement.removeAttribute("data-ab-hide-amounts");
  await rail.w.flush(50);
  eq([strip(item()?.querySelector("span > b")?.textContent), (item()?.getAttribute("aria-label") || "").split(", ")[0]], ["버스 7300", "버스 7300"], "C15 활동 목록: 끄면 원래 제목");
  const line = rail.w.doc.querySelectorAll("a.abActivityItem").find((a) => strip(a.querySelector("span > b")?.textContent) === "7300번 버스");
  eq([!!line, line?.hasAttribute("data-ab-title-safe")], [true, false], "C15 활동 목록: 금액 낱말 없는 제목은 한 벌");
  // 달력 날짜 상세.
  const cal = await openPage(fx, `${HOME}&view=calendar`, { mains: [M.DAY], mutations: true, before: hide });
  const day = cal.w.doc.querySelector('a.calDay.hasRec[data-ab-day="2026-07-14"]');
  if (!ok(!!day, "C15 (달력의 7월 14일 링크)")) return;
  day.click();
  await cal.w.flush(800);
  const titles = () => cal.w.doc.querySelectorAll(".abDayDetailItem .abDayDetailCopy b").map((b) => strip(b.textContent));
  ok(titles().includes("교통") && !titles().includes("버스 7300") && titles().includes("7300번 버스"), `C15 날짜 상세: 가리기를 켜면 ‘버스 7300’ → ‘교통’, ‘7300번 버스’ 는 그대로(${titles().join(" / ")})`);
  cal.w.doc.documentElement.removeAttribute("data-ab-hide-amounts");
  await cal.w.flush(50);
  ok(titles().includes("버스 7300") && titles().includes("7300번 버스"), `C15 날짜 상세: 끄면 원래 제목(${titles().join(" / ")})`);
  eq([rail.w.log, cal.w.log], [[], []], "C15 스크립트 오류 없음");
});

// ── W7 생활비 리포트 기간 탭 대비 ─────────────────────────────────────────────────────
{
  const hex = (h) => { const x = h.replace("#", ""); return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const mix = (fg, pct, bg) => fg.map((c, i) => c * pct + bg[i] * (1 - pct));
  await scene(async (fx) => {
    const shown = await page(fx, `/reports?month=2026-07&household_id=${HH}`);
    ok(shown.html.includes('href="/assets/report-v229160.css"') && !shown.html.includes("report-v229151.css"), "W7 /reports 는 새 리포트 CSS 주소");
    const css = (await served(fx, "/assets/report-v229160.css")).text;
    const shellHref = (/href="(\/assets\/accountbook-shell-v\d+\.css)"/.exec(shown.html) || [])[1];
    const shell = shellHref ? (await served(fx, shellHref)).text : "";
    // 셸 CSS 의 테마 토큰: 바탕·글자·흐린 글자가 함께 적힌 블록 가운데 마지막 밝은 블록(body.abV22812Shell)과 어두운 블록(data-ab-resolved-theme="dark").
    const blocks = [...shell.matchAll(/([^{}]*)\{([^{}]*--ab12-bg:[^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
    const pick = (b) => b ? { text: (/--ab12-text:(#[0-9a-f]{6})/.exec(b.body) || [])[1], bg: (/--ab12-bg:(#[0-9a-f]{6})/.exec(b.body) || [])[1], mut: (/--ab12-muted:(#[0-9a-f]{6})/.exec(b.body) || [])[1] } : {};
    const light = pick(blocks.filter((b) => !b.sel.includes("dark")).at(-1));
    const dark = pick(blocks.filter((b) => b.sel.includes('data-ab-resolved-theme="dark"')).at(-1));
    eq([light, dark], [{ text: "#191f28", bg: "#f2f4f6", mut: "#5f6b7a" }, { text: "#edeff3", bg: "#141519", mut: "#b3bdc9" }], "W7 테마 값(셸 CSS)");
    const seg = /\.lrSeg\{[^}]*background:color-mix\(in srgb,var\(--k-ink\) (\d+)%,transparent\)\}/.exec(css);
    const segDark = /html\[data-ab-resolved-theme="dark"\][^{]*\.lrSeg\{background:color-mix\(in srgb,var\(--k-ink\) (\d+)%,transparent\)\}/.exec(css);
    const tab = /\.lrSeg a\{[^}]*color:(#[0-9a-f]{6})!important/.exec(css);
    const tabDark = /html\[data-ab-resolved-theme="dark"\][^{]*\.lrSeg a:not\(\[aria-current="true"\]\)\{color:var\(--k-mut\)!important\}/.test(css);
    ok(!!seg && !!segDark && !!tab && tabDark, "W7 기간 탭 규칙(밝은·어두운)");
    const lightRatio = ratio(hex(tab?.[1] || "#000000"), mix(hex(light.text), Number(seg?.[1] || 0) / 100, hex(light.bg)));
    const darkRatio = ratio(hex(dark.mut), mix(hex(dark.text), Number(segDark?.[1] || 0) / 100, hex(dark.bg)));
    ok(lightRatio >= 4.5, `W7 밝은 테마 고르지 않은 탭 ${lightRatio.toFixed(2)}:1 ≥ 4.5`);
    ok(darkRatio >= 4.5, `W7 어두운 테마 고르지 않은 탭 ${darkRatio.toFixed(2)}:1 ≥ 4.5`);
    ok(/\.lrSeg a\[aria-current="true"\]\{background:var\(--k-ink\);font-weight:700;color:var\(--k-surf\)!important\}/.test(css), "W7 고른 탭 규칙은 그대로");
    const old = (await served(fx, "/assets/report-v229151.css")).text;
    ok(/\.lrSeg a\{[^}]*color:var\(--k-mut\)!important/.test(old), "W7 옛 주소(report-v229151.css)는 옛 규칙 그대로");
  });
}

// ── K2d 결제수단 낱말 메모 정리 ───────────────────────────────────────────────────────
{
  // Codex 재검토 R2: 통째로 지우는 것은 결제 표현으로 확인된 낱말뿐이다 — 첫 금액 뒤의 이름 없는 ‘카드’·‘계좌’·‘계좌이체’·‘체크카드’·‘신용카드’·‘교통카드’,
  // 카드·은행 이름(메모 정리가 이미 아는 이름 — 국민·신한·씨티·기업 …)이 붙은 카드·계좌, 그 뒤의 결제 말(결제·송금·이체·승인). 자리는 예전처럼 문장 끝이나
  // 로·으로·에서·결제 말 바로 앞뿐이다. 그 밖의 메모는 운영(88157236)이 남기던 그대로다(아래 PROD_SAME — 값은 운영 모듈로 따로 돌려 맞춘 것,
  // 기록 폴더 fix2/probe-r2-out.txt). 결제수단 감지·금액·날짜 읽기는 바꾸지 않는다.
  const K2D = [
    ["피자 17000 계좌", "피자", 17000, "계좌이체"],
    ["버스 1500 교통카드", "버스", 1500, "카드"],
    ["월세 500000 국민계좌로 이체", "월세", 500000, "계좌이체"],
    ["피자 17000 계좌 송금", "피자", 17000, "계좌이체"],
    ["피자 17000 계좌 이체", "피자", 17000, "계좌이체"],
    ["피자 17000 계좌송금", "피자", 17000, "계좌이체"],
    ["월세 500000 계좌 이체", "월세", 500000, "계좌이체"],
    ["커피 4500 카드 승인", "커피", 4500, "카드"],
  ];
  // 운영 메모 그대로인 꼴: 확인된 결제 표현이 아닌 ‘○○카드’(이 판의 앞선 고침 예 ‘스벅 5300 스벅카드’·‘점심 12000 신세계카드로 결제’ 포함), 금액이 앞에 온
  // 물건 이름(Codex 재검토 P1 — 고치기 전 95de9b08 은 ‘컴퓨터’·‘생일’), 금액 앞 낱말, 결제 말이 아닌 뒤 낱말.
  const PROD_SAME = [
    ["스벅 5300 스벅카드", "스벅 스벅", 5300, "카드"],
    ["점심 12000 신세계카드로 결제", "점심 신세계", 12000, "카드"],
    ["50000원 컴퓨터 그래픽카드", "컴퓨터 그래픽", 50000, "카드"],
    ["50000원 생일 선물카드", "생일 선물", 50000, "카드"],
    ["컴퓨터 그래픽카드 50000원", "컴퓨터 그래픽", 50000, "카드"],
    ["생일 선물카드 50000원", "생일 선물", 50000, "카드"],
    ["택시 8000 법인카드 승인", "택시 승인", 8000, "법인카드"], // V22.9.185 N10: 적은 카드 이름을 그대로 결제수단으로 읽는다(앞 판은 ‘카드’ 와 메모 ‘택시 법인 승인’).
    ["선물 30000 기프트카드", "선물 기프트", 30000, "카드"],
    ["교통카드 5000", "교통", 5000, "카드"],
    ["그래픽카드 50만원 쿠팡", "그래픽 쿠팡", 500000, "카드"],
    ["내일배움카드 50000", "내일배움", 50000, "카드"],
    ["계좌 개설 수수료 5000", "계좌 개설 수수료", 5000, "계좌이체"],
    ["수수료 5000 계좌 개설", "수수료 계좌 개설", 5000, "계좌이체"],
    ["우유 2500 KB 국민카드", "우유", 2500, "국민카드"],
    ["커피 4500 카드", "커피", 4500, "카드"],
    ["5000 교통카드", "교통", 5000, "카드"],
    ["카드로 커피 4500", "커피", 4500, "카드"],
    ["관리비 50000 생활비계좌", "관리비 생활비계좌", 50000, "계좌이체"],
  ];
  // 웹 빠른 입력이 부르는 꼴 그대로(legacy-ui-runtime.js cleanMemo: 첫 금액 낱말 · 결제수단 · 구분 · 분류).
  const webMemo = (text) => {
    const payment = detectInputPayment(text);
    return cleanInputMemo(text, (moneyTokenSpans(normalizeInputText(text))[0] || {}).raw || "", "expense", payment, "");
  };
  for (const [text, memo, , payment] of K2D) eq([webMemo(text), detectInputPayment(text)], [memo, payment], `K2d·R2 웹 빠른 입력(확인된 결제 표현): ‘${text}’ → 메모 ‘${memo}’·결제수단 ${payment}`);
  for (const [text, memo, , payment] of PROD_SAME) eq([webMemo(text), detectInputPayment(text)], [memo, payment], `R2 운영 메모 그대로: ‘${text}’ → 메모 ‘${memo}’·결제수단 ${payment}`);
  // 카카오 저장(1:1·단톡방): 같은 함수가 메모를 다듬는다 — 저장한 행의 메모·금액·결제수단·날짜.
  const clearGuards = () => { for (const name of ["__AB_SKILL_RATE_BUCKETS", "__AB_TRAFFIC_BUCKETS", "__AB_KAKAO_REPEAT_GUARD", "__AB_KAKAO_INFLIGHT"]) globalThis[name]?.clear?.(); };
  const ROOM = "v229160-r2-room";
  // 같은 날·같은 금액·같은 메모의 다음 저장은 중복으로 막히므로(‘중복 저장 안 함’) 저장한 행은 본 뒤 지운다.
  const kakaoSave = async (fx, text, room = "") => {
    clearGuards();
    const before = new Set(fx.db.transactions.map((r) => r.id));
    const reply = await skill(fx, room ? `@말해가계부 ${text}` : text, room ? { groupKey: room } : {});
    const added = fx.db.transactions.filter((r) => !before.has(r.id));
    fx.db.transactions = fx.db.transactions.filter((r) => before.has(r.id));
    return { reply: String(reply), added: added.length === 1 ? added[0] : { count: added.length } };
  };
  const AMOUNT_FIRST = PROD_SAME.filter(([text]) => /^\d/.test(text) && /카드$/.test(text) && !/교통카드$/.test(text));
  const C5 = K2D.filter(([text]) => /계좌 (?:송금|이체)$/.test(text) && text.startsWith("피자"));
  await scene(async (fx) => {
    fx.db.accountbook_settings.push({ id: "sel-v229160-k2d", key: "kakao_selected_household_v2251:user-bin", value: HH, created_at: "2026-07-01T00:00:00Z" });
    const mobile = (await served(fx, "/assets/mobile-home-v229185.js")).text;
    ok(mobile.includes(cleanInputMemo.toString()), "K2d 웹 빠른 입력 자산(mobile-home-v229185.js)에 실린 메모 정리 = 이 함수 그대로");
    eq([AMOUNT_FIRST.length, C5.length], [2, 2], "R10 (금액이 앞에 온 물건 이름 둘·C5 띄어 쓴 결제 말 둘)");
    for (const [text, memo, amount, payment] of [...K2D, ...AMOUNT_FIRST, PROD_SAME[0], PROD_SAME[1]]) {
      const { reply, added } = await kakaoSave(fx, text);
      eq([added.memo, Number(added.amount), added.payment_method, added.transaction_date, added.household_id], [memo, amount, payment, "2026-07-16", HH], `K2d·R2 카카오 1:1 저장: ‘${text}’ → 메모 ‘${memo}’·금액·결제수단·날짜 그대로`);
      ok(reply.includes(amount.toLocaleString("ko-KR")), `K2d 카카오 1:1 답에 금액(${text})`);
    }
    clearGuards();
    ok(/연결 완료/.test(await skill(fx, "@말해가계부 방 연결 HOME2265", { groupKey: ROOM })), "R10 (시험 단톡방을 이 가계부에 연결)");
    for (const [text, memo, amount, payment] of [...C5, ...AMOUNT_FIRST]) {
      const { reply, added } = await kakaoSave(fx, text, ROOM);
      eq([added.memo, Number(added.amount), added.payment_method, added.transaction_date, added.household_id], [memo, amount, payment, "2026-07-16", HH], `R10 카카오 단톡방 저장: ‘${text}’ → 메모 ‘${memo}’·금액·결제수단·날짜 그대로`);
      ok(reply.includes(amount.toLocaleString("ko-KR")), `R10 카카오 단톡방 답에 금액(${text})`);
    }
  });
}

// ── D4 구독 계산표 ───────────────────────────────────────────────────────────────
{
  const row = (o) => ({ name: "구독", amount: "9900", cycle: "monthly", next: "2026-02-01", cancel: "active", confirmed: "", until: "", refund: "0", ...o });
  const run = (basis, subscriptions) => worksheetComputeV229106("subscription-cleanup", { settings: { basis }, subscriptions });
  const one = run("2026-02-01", [row({})]);
  eq([one.before, one.after, one.tables[0].rows[0][1], one.tables[0].rows[0][2], one.tables[2].rows.map((r) => r[1])], [19800, 19800, 9900, 19800, [9900, 9900]], "D4 한 행(2/1 기준·다음 결제 2/1) = 30일에 2/1·3/1 두 번, 월 환산 9,900 한 번");
  const endMonth = run("2026-01-31", [row({ next: "2026-01-31" })]);
  eq([endMonth.before, endMonth.tables[0].rows[0][1]], [19800, 9900], "D4 1/31 결제 → 2/28(말일)도 30일 안");
  const plain = run("2026-11-05", [row({ next: "2026-11-05" })]);
  eq(plain.before, 9900, "D4 다음 청구가 30일 밖이면 한 번(11/5 → 12/5 는 구간 밖)");
  const annual = run("2026-02-01", [row({ cycle: "annual", amount: "120000", next: "2026-02-10" })]);
  eq([annual.before, annual.tables[0].rows[0][1]], [120000, 10000], "D4 연 구독은 그대로");
  const cancelled = run("2026-02-01", [row({ cancel: "confirmed", confirmed: "2026-01-20", until: "2026-01-31" })]);
  eq([cancelled.after, cancelled.tables[2].rows[1][1]], [0, 0], "D4 해지 완료 = 해지 뒤 0");
  // Codex 1차 C1·T5: 결제일 당일에 해지를 확인 — 그날 청구(이미 청구됐을 수 있음)는 남기고 그 뒤 청구만 뺀다. 표의 행·합계 표가 같은 값(인쇄·CSV 는 이 표를 그대로 쓴다).
  for (const [day, until] of [["2026-02-01", "2026-02-28"], ["2024-02-01", "2024-02-29"], ["2026-01-31", "2026-02-27"]]) {
    const same = run(day, [row({ next: day, cancel: "confirmed", confirmed: day, until })]);
    const first = same.tables[0].rows[0];
    eq([same.before, same.after, same.reduction, first[2], first[3], first[4], same.tables[1].rows.map((r) => r[1])], [19800, 9900, 9900, 19800, 9900, "갱신 해지 확인", [19800, 9900, 9900]], `C1 결제일 당일 해지(${day} 결제·${day} 해지 확인) = 그날 청구는 남기고 다음 청구만 뺌`);
  }
  // Codex 재검토 R7: 상태 칸은 입력한 해지 확인 여부로 정한다 — 청구일 비교는 전후 금액에만 쓴다(같은 해지 입력이면 날짜와 상관없이 같은 상태).
  for (const [day, amounts] of [["2026-03-01", [9900, 9900]], ["2026-02-01", [19800, 9900]]]) {
    const same = run(day, [row({ next: day, cancel: "confirmed", confirmed: day, until: day })]);
    eq([same.tables[0].rows[0][4], same.before, same.after], ["갱신 해지 확인", ...amounts], `R7 기준일·결제일·해지 확인일·이용 종료일이 모두 ${day} = 상태 ‘갱신 해지 확인’(전후 금액은 청구일로)`);
  }
  eq([run("2026-03-01", [row({ next: "2026-03-01" })]).tables[0].rows[0][4], run("2026-03-01", [row({ next: "2026-03-01", cancel: "requested" })]).tables[0].rows[0][4]], ["다음 결제 확인", "요청만 함: 청구 유지"], "R7 유지 = ‘다음 결제 확인’·해지 요청 = ‘요청만 함: 청구 유지’(그대로)");
  // 이 정책은 계산표 안내 글(계산 설명 둘째 문단)에 이미 적힌 것이다 — 글과 계산이 함께 간다.
  const sameDayNote = (run("2026-02-01", [row({ next: "2026-02-01", cancel: "confirmed", confirmed: "2026-02-01", until: "2026-02-28" })]).notes || [])[1] || "";
  ok(sameDayNote.includes("결제일 당일 해지는 이미 청구됐을 수 있어 자동 제외하지 않습니다."), "C1 안내 글 = 계산 정책(계산 설명의 ‘결제일 당일 해지는 이미 청구됐을 수 있어 자동 제외하지 않습니다.’)");
  const twice = run("2026-02-01", [row({ name: "넷플릭스" }), row({ name: "넷플릭스", next: "2026-03-01" })]);
  ok((twice.notes || []).some((n) => /같은 이름의 구독이 두 행 이상 있습니다\(넷플릭스\)\. 같은 구독이면 한 행으로 합쳐 주세요/.test(n)), "D4 같은 이름 두 행 = 한 행으로 합치라는 알림");
  ok(!(one.notes || []).some((n) => /같은 이름의 구독/.test(n)), "D4 한 행이면 그 알림 없음");
  ok(/같은 구독은 한 행으로 적으세요/.test((one.notes || [])[0] || "") && /월 환산 비용은 한 행에 한 번만 셉니다/.test((one.notes || [])[0] || ""), "D4 계산 설명(notes[0])에 ‘같은 구독은 한 행’·월 환산 한 번");
  const spec = PUBLIC_WORKSHEETS_V229106["subscription-cleanup"];
  const example = worksheetComputeV229106("subscription-cleanup", structuredClone(spec.example));
  eq([example.before, example.after, example.reduction], [36100, 26600, 9500], "D4 글의 예시 값은 그대로(36,100 → 26,600)");
  await scene(async (fx) => {
    const shown = await served(fx, "/assets/living-worksheet-v229160-subscription-cleanup.html");
    ok(shown.status === 200 && shown.text.includes("같은 구독은 한 행으로 적으세요 — 월 구독은 30일 구간 안의 청구를 모두 셉니다."), "D4 계산표 안내 = ‘같은 구독은 한 행’(안내 문단)");
    ok(shown.text.includes(worksheetComputeV229106.toString()), "C1 내려받는 계산표(화면·인쇄·CSV)가 쓰는 계산 = 이 함수 그대로");
    const article = await page(fx, "/subscription-cleanup", { cookie: "" });
    ok(article.status === 200 && article.html.includes("living-worksheet-v229160-subscription-cleanup.html") && !/living-worksheet-v2291(4[06]|39)-subscription-cleanup/.test(article.html), "D4 글 화면(/subscription-cleanup)은 새 계산표 주소만 가리킴");
    ok(article.html.includes("같은 구독은 한 행으로 적으세요 — 월 구독은 30일 구간 안의 청구를 모두 셉니다."), "D4 글 화면의 본문 계산표 안내도 ‘같은 구독은 한 행’");
  });
}

// ── F-37 예산 편집기 저장 띠 ─────────────────────────────────────────────────────────
await scene(async (fx) => {
  const shown = await page(fx, `/budgets?month=2026-07&household_id=${HH}`);
  ok(shown.html.includes('<dt>계획 차액(예상 수입 − 지출 예산)</dt><dd><output data-budget-total="net"'), "F-37 저장 띠 셋째 칸 = ‘계획 차액(예상 수입 − 지출 예산)’");
  ok(!shown.html.includes("계획상 남는 돈"), "F-37 예산 화면에 ‘계획상 남는 돈’ 없음");
  ok(shown.html.includes('src="/assets/accountbook-budget-preview-v229185.js"'), "F-37 저장 띠 스크립트 새 주소");
  const js = (await served(fx, "/assets/accountbook-budget-preview-v229185.js")).text;
  ok(js.includes("계획 차액은 예상 수입을 적으면 보여요") && !js.includes("계획상 남는 돈"), "F-37 스크립트가 읽어 주는 글도 ‘계획 차액’");
  const old = (await served(fx, "/assets/accountbook-budget-preview-v229151.js")).text;
  ok(old.includes("계획상 남는 돈은 예상 수입을 적으면 보여요"), "F-37 옛 주소는 옛 글 그대로");
});

// ── 1년 캐시 자산: 새 주소·옛 주소의 옛 바이트 ─────────────────────────────────────────
const OLD_ASSETS = {
  "/assets/accountbook-v5-v229138.js": ["332ddb700d1cb4b1b3770927f4d2bb66d22225ede9192f52c3ec30b61fe24bdc", "/assets/accountbook-v5-v229160.js"],
  "/assets/accountbook-search-v22979.js": ["23294f6783eab195046b6e17e49c48ea2fd43e017ad227c45bc1846d60409a48", "/assets/accountbook-search-v229160.js"],
  "/assets/accountbook-notif-v229138.js": ["9fe0f62b0323f1b016873320e31b043a808d00f71d2c4cf175f53abac0c30b7a", "/assets/accountbook-notif-v229160.js"],
  "/assets/accountbook-favrows-v22937.js": ["d74d3a6086ee62c5341e111f6766ec787ecb9670ffd54e0623ed963f0125696c", "/assets/accountbook-favrows-v229160.js"],
  "/assets/mobile-home-v229138.js": ["59b89011a2960ce38d8797999ba7e72cdaf44ec4b565e89dfb59fbe5e91eece7", "/assets/mobile-home-v229185.js"],
  "/assets/mobile-home-shell-v229138.js": ["3a8af399b4a53e2bfe351493c4e6ffcede3f324dfe367022009655bc32efdd49", "/assets/mobile-home-shell-v229185.js"],
  "/assets/report-v229151.css": ["932ed2bd196e77ce656cdb216650f9cb17bc8834602ab368d4135a79b1714c4a", "/assets/report-v229160.css"],
  "/assets/accountbook-budget-preview-v229151.js": ["2f0ec781934a4b12e6c3a53d072064ae238c3f7bcd1dd7fe11f7d5d1b4817f25", "/assets/accountbook-budget-preview-v229185.js"],
};
const OLD_WORKSHEETS = {
  "shared-living-cost-rules": "85110f5a0933d07e6dc60da91d1958b2aca81774209d08d10dd9bc2679dda738",
  "roommate-shared-ledger": "e00d9d1085a50fe4b1dadeaf39b31aa27defdb77ca0421f620c1ebb781b9ffdb",
  "cash-flow-table": "9e7abc3c06045eeae5a50137b14008d7c9360d70355255d7508222e71851f199",
  "sinking-fund-annual-expenses": "30a6c97c68f4426e356fe37c9492a9eabc1067c952b50bc5aac9703faddf3dd0",
  "monthly-closing-routine": "5cc0da21535b1ce7074acc5eb7c2bf5a8ccfaf5208bf680624940547c8ae16e3",
  "subscription-cleanup": "aaaa8eb82d23327c232168f0c3b5eb30349855059c4d678123a1ea1d101f37e6",
  "budget-ratio-guide": "e30783efa28943501aff622bb622241e99922d667d8c8e1948951823c43cfa9d",
  "emergency-fund-basics": "4fd9ce4382a078628bc94cd780aa42d3cb3142f6c4abf1c49ec50c1df73a3440",
  "card-spending-threshold": "80db3994e4e14b3e28ada5566dcddf8feb343271b469c56ace730fd685b90163",
};
// Codex 1차 T6: 새 계산표 주소 아홉의 바이트도 고정한다(예전에는 ‘옛 바이트와 다름’ 만 봤다 — 같은 판 안에서 또 바뀌어도 몰랐다). 계산 함수(C1)를 고친 마지막 바이트.
// 아직 운영에 나간 적이 없는 주소라 같은 판 안의 고침은 이 값만 다시 적는다(Codex 재검토 R7 — 상태 칸을 해지 입력으로 정한 마지막 바이트).
const NEW_WORKSHEETS = {
  "shared-living-cost-rules": "c669f31f83b68927f775c49cdcfaccda54b2e981f5a344a4e29ee1caeb65991b",
  "roommate-shared-ledger": "5c9fe898e93bad1f16051267c258d28a8349846da97fec08c8a2d5acab01ed83",
  "cash-flow-table": "b062b11413f50875d61fb630376950a4bf0b2d8d2b7af7a726f02bfe447eeea0",
  "sinking-fund-annual-expenses": "f027ac001e29b82e355f0d6ba734681819817ec4be7812f3fb29113ba1a763a6",
  "monthly-closing-routine": "21e51fcca0197b054abb6b07476a95988a83a115c6fb1f8a49692aa656420571",
  "subscription-cleanup": "6b8d8f2b314ae5e5db59ce63fb9ae050073ee351eacc554c8134aa34afbd0101",
  "budget-ratio-guide": "a6e0553fc3cbf38125263cfa84f68799ad5d506c4187406d52ba4a6668fe76ec",
  "emergency-fund-basics": "8c212a1404e5747af1ccabe8b7fe05f8c8825177f513696e9f2d0eb221a4a11c",
  "card-spending-threshold": "516836f1323bfce6c29085d47573306dc8a78724b24b4a0e8046f686408571bc",
};
await scene(async (fx) => {
  for (const [oldPath, [oldSha, newPath]] of Object.entries(OLD_ASSETS)) {
    const before = await served(fx, oldPath), after = await served(fx, newPath);
    eq([before.status, sha(before.bytes), /immutable/.test(before.cache)], [200, oldSha, true], `자산 옛 주소 ${oldPath} = 옛 바이트(1년 캐시)`);
    // 뒤 판이 같은 자산의 주소를 또 올리면(홈 셸 v229162 — 분류 규칙을 인라인으로 싣는다) ETag 의 판 번호는 그 주소의 번호다.
    eq([after.status, /immutable/.test(after.cache), after.etag.includes((newPath.match(/-(v\d{5,6})\.(?:js|css)$/) || [])[1] || "v229160"), sha(after.bytes) !== oldSha], [200, true, true, true], `자산 새 주소 ${newPath} = 새 바이트·판 번호 든 ETag`);
  }
  // 단독 자산(검색·알림·행 즐겨찾기)은 v5 묶음과 같은 함수.
  for (const [path, name] of [["/assets/accountbook-search-v229160.js", "accountbookSearchClientMain"], ["/assets/accountbook-notif-v229160.js", "accountbookNotifClientMain"], ["/assets/accountbook-favrows-v229160.js", "accountbookFavRowsClientMain"]]) {
    const one = (await served(fx, path)).text;
    const fn = (text) => { const start = text.indexOf(`function ${name}(`); const end = text.indexOf("\n}", start); return start >= 0 && end > start ? text.slice(start, end + 2) : `missing ${name}`; };
    eq(fn(one) === fn(M.v5), true, `자산 ${path} 의 ${name} = v5 묶음의 같은 함수`);
  }
  for (const [slug, oldSha] of Object.entries(OLD_WORKSHEETS)) {
    for (const version of ["v229146", "v229140"]) {
      const old = await served(fx, `/assets/living-worksheet-${version}-${slug}.html`);
      eq([old.status, sha(old.bytes), /immutable/.test(old.cache)], [200, oldSha, true], `계산표 옛 주소 ${version}-${slug} = 옛 바이트`);
    }
    const now = await served(fx, `/assets/living-worksheet-v229160-${slug}.html`);
    eq([now.status, /immutable/.test(now.cache), sha(now.bytes) !== oldSha, sha(now.bytes)], [200, true, true, NEW_WORKSHEETS[slug]], `계산표 새 주소 v229160-${slug} = 고정한 바이트(T6)`);
  }
  const download = await served(fx, "/assets/living-worksheet-v229146-subscription-cleanup.html?download=1");
  eq([download.status, /attachment/.test(download.disposition), /no-store/.test(download.cache), sha(download.bytes)], [200, true, true, OLD_WORKSHEETS["subscription-cleanup"]], "계산표 옛 주소 내려받기 = 옛 바이트·첨부·no-store");
  eq((await served(fx, "/assets/living-worksheet-v229139-subscription-cleanup.html")).status, 404, "계산표 v229139 주소는 그대로 404");
});

eq(unhandled, [], "화면 스크립트의 처리되지 않은 promise 거부 없음");
eq(FETCH_WAIT_TIMEOUTS, [], "가짜 창의 flush 가 장면이 붙잡지 않은 요청을 기다리다 안전 상한(30초)에 닿은 일 없음(Codex 재검토 R9)");
if (failures.length) {
  console.log(`FAIL: V22.9.160 웹 화면 스크립트 고침 — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.160 웹 화면 스크립트 고침 — 즐겨찾기 기록 번호·옛 표식, 지운 기록 링크, 즐겨찾기 실패 안내, 빠른 입력 돌아가기·Esc 한 겹, 금액 가리기 제목, 검색 역할·탭 대비, 즐겨찾기 조회 줄이기, 결제수단 낱말 메모, 구독 계산표, 계획 차액, 자산 주소 (${checks} checks)`);
