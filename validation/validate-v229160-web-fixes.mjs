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
import { createHash } from "node:crypto";
import { BASE, app, ctx, fixture, intercept, failure, page, api, skill, withClock } from "./lib-audit-v22934.mjs";
import { createWindow, bodyOf } from "./lib-fake-dom-v229160.mjs";
import { cleanInputMemo, detectInputPayment, normalizeInputText } from "../src/modules/client/shared-input-nlu.js";
import { moneyTokenSpans } from "../src/modules/client/shared-input-parsers.js";
import { worksheetComputeV229106 } from "../src/modules/public/worksheet-calculations.js";
import { PUBLIC_WORKSHEETS_V229106 } from "../src/modules/public/worksheet-pages.js";
import { renderHomeV2MsgV229150, transactionTitlePrivacyV229160 } from "../src/modules/my/home-v2-render-v229150.js";

const failures = [];
let checks = 0;
const ok = (cond, label) => { checks += 1; if (!cond) failures.push(label); return !!cond; };
const eq = (actual, expected, label) => { checks += 1; const a = JSON.stringify(actual), e = JSON.stringify(expected); if (a !== e) failures.push(`${label} (실제 ${a} · 기대 ${e})`); return a === e; };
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
  const a = v5.text.indexOf('(function(){try{if(!document.getElementById("abV5Search"))');
  M.OVERLAYS = v5.text.slice(a, v5.text.indexOf("(function accountbookCelebrationClientMain(", a));
  return M;
}
// 클라이언트 fetch → 같은 Worker·같은 픽스처 DB. 요청을 적어 둔다. override 가 응답(또는 throw)을 주면 그것을 쓴다.
function clientFetchFor(fx, requests, override = null) {
  return async (url, init = {}, { location }) => {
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
    if (override) { const o = await override({ url: new URL(full), method, init, real }); if (o) return o; }
    return real();
  };
}
const fakeResponse = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
async function openPage(fx, path, { mobile = true, override = null, session = null, before = null, mains = [] } = {}) {
  const requests = [];
  const shown = await page(fx, path);
  const w = createWindow({ url: `${BASE}${path}`, bodyHtml: bodyOf(shown.html), fetch: clientFetchFor(fx, requests, override), mobile, session });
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

// ── W2 검색·즐겨찾기 링크로 온 기록 찾기 ─────────────────────────────────────────────
const bookRows = () => [
  tx({ id: "probe-book-cash", transaction_date: "2026-07-09", amount: 23000, memo: "도서 구입", payment_method: "현금", raw_text: "도서 구입 23000 현금", created_at: "2026-07-09T01:00:00.000Z" }),
  tx({ id: "probe-book-card", transaction_date: "2026-07-09", amount: 23000, memo: "도서 구입", payment_method: "국민카드", raw_text: "도서 구입 23000 국민카드", created_at: "2026-07-09T02:00:00.000Z" }),
  tx({ id: "probe-book-small", transaction_date: "2026-07-09", amount: 3000, memo: "도서", payment_method: "현금", raw_text: "도서 3000", created_at: "2026-07-09T00:30:00.000Z" }),
  // 제목이 ‘도서’ 로 시작하고 금액·날짜가 같은 다른 기록 — 부분 일치로 찾으면 ‘도서’ 링크의 후보가 둘이 된다.
  tx({ id: "probe-book-fee", transaction_date: "2026-07-09", amount: 3000, memo: "도서 반납 연체료", payment_method: "현금", raw_text: "도서 반납 연체료 3000", created_at: "2026-07-09T00:40:00.000Z" }),
];
const linkTo = (o) => `${HOME}&date=2026-07-09&abfm=${encodeURIComponent(o.memo)}&abfa=${o.amount}${o.id ? `&abid=${o.id}` : ""}&feed=all`;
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
    const a = await openPage(fx, from, { mains: [M.OVERLAYS, M.SEARCH, M.QUICK], session });
    const triggers = quickTriggers(a.w);
    const trigger = triggers.at(-1);
    ok(!!trigger && !a.w.doc.querySelector("section#add"), `W4 ${label}: 입력 칸 없는 화면의 ‘입력’ 단추`);
    trigger.focus();
    trigger.click();
    await a.w.flush(100);
    const nav = a.w.navigations.at(-1) || "";
    const navUrl = new URL(nav, BASE);
    const saved = JSON.parse(session.get("abQuickFrom") || "null");
    ok(navUrl.pathname === "/app" && navUrl.searchParams.get("quick") === "1" && navUrl.hash === "#quick" && /^[a-z0-9]{4,}$/.test(navUrl.searchParams.get("qf") || ""), `W4 ${label}: 홈으로 넘어가며 짝 글자 qf 만 실음`);
    ok(!navUrl.searchParams.has("from") && !nav.includes(encodeURIComponent(from)), `W4 ${label}: 돌아갈 주소는 주소창에 싣지 않음`);
    eq([saved?.nonce === navUrl.searchParams.get("qf"), saved?.from, saved?.idx], [true, from, triggers.indexOf(trigger)], `W4 ${label}: 연 화면·연 단추를 이 탭의 sessionStorage 에`);
    // 넘어간 홈 — 방문 기록이 한 칸 늘어난 상태(history.length 2).
    const b = await openPage(fx, nav.replace(BASE, ""), { mains: [M.OVERLAYS, M.SEARCH, M.QUICK], session, before: (w) => { w.win.history.length = 2; } });
    eq([sheetOpen(b.w), b.w.url.replace(BASE, "")], [true, HOME], `W4 ${label}: 홈에서 시트가 열리고 주소의 quick·qf·#quick 을 지움`);
    eq(session.has("abQuickFrom"), false, `W4 ${label}: 쓴 기록(abQuickFrom)은 지움`);
    b.w.key("Escape");
    await b.w.flush(100);
    eq([sheetOpen(b.w), b.w.navigations.at(-1)], [false, "back"], `W4 ${label}: Esc = 시트를 닫고 연 화면으로(방문 기록 한 칸 뒤로)`);
    const ret = JSON.parse(session.get("abQuickReturn") || "null");
    eq([ret?.from, ret?.idx], [from, triggers.indexOf(trigger)], `W4 ${label}: 돌아갈 화면의 초점 기록(abQuickReturn)`);
    // 돌아온 화면: pageshow 뒤 연 단추로 초점.
    const c = await openPage(fx, from, { mains: [M.OVERLAYS, M.SEARCH, M.QUICK], session });
    c.w.win.dispatchEvent(new c.w.win.Event("pageshow"));
    await c.w.flush(400);
    const back = quickTriggers(c.w)[triggers.indexOf(trigger)];
    ok(!!back && c.w.doc.activeElement === back, `W4 ${label}: 돌아온 화면에서 초점은 연 ‘입력’ 단추`);
    eq(session.has("abQuickReturn"), false, `W4 ${label}: 초점 기록은 한 번 쓰고 지움`);
    // 새로고침(지운 주소)으로는 시트가 다시 열리지 않는다.
    const again = await openPage(fx, b.w.url.replace(BASE, ""), { mains: [M.OVERLAYS, M.SEARCH, M.QUICK] });
    eq(sheetOpen(again.w), false, `W4 ${label}: 지운 주소를 새로고침해도 시트가 다시 열리지 않음`);
  });
}
await scene(async (fx) => {
  // 방문 기록이 달라졌으면(이 탭의 첫 화면 등) 그 주소로 바꿔 연다.
  const session = new Map([["abQuickFrom", JSON.stringify({ nonce: "abc12345", from: `/budgets?month=2026-07&household_id=${HH}`, idx: 1, at: Date.parse("2026-07-16T03:00:00Z") })]]);
  const b = await openPage(fx, `${HOME}&quick=1&qf=abc12345#quick`, { mains: [M.OVERLAYS, M.SEARCH, M.QUICK], session });
  b.w.key("Escape"); await b.w.flush(100);
  eq(b.w.navigations.at(-1), `replace:${BASE}/budgets?month=2026-07&household_id=${HH}`, "W4 방문 기록이 한 칸이면 연 화면 주소로 바꿔 열기");
  // 바꾼 짝 글자·바깥 주소·오래된 기록은 따르지 않는다.
  for (const [label, saved, qf] of [
    ["짝 글자가 다름", { nonce: "abc12345", from: "/budgets", idx: 0, at: Date.parse("2026-07-16T03:00:00Z") }, "zzz99999"],
    ["바깥 주소", { nonce: "abc12345", from: "//evil.example/x", idx: 0, at: Date.parse("2026-07-16T03:00:00Z") }, "abc12345"],
    ["10분 넘은 기록", { nonce: "abc12345", from: "/budgets", idx: 0, at: Date.parse("2026-07-16T02:40:00Z") }, "abc12345"],
  ]) {
    const s = new Map([["abQuickFrom", JSON.stringify(saved)]]);
    const p = await openPage(fx, `${HOME}&quick=1&qf=${qf}#quick`, { mains: [M.OVERLAYS, M.SEARCH, M.QUICK], session: s });
    ok(sheetOpen(p.w), `W4 ${label}: 시트는 열림`);
    p.w.key("Escape"); await p.w.flush(100);
    eq([sheetOpen(p.w), p.w.navigations.length, p.w.url.replace(BASE, "")], [false, 0, HOME], `W4 ${label}: 닫아도 넘어가지 않음(홈에 남고 주소는 지움)`);
  }
  // 홈에서 바로 연 시트: 닫으면 연 단추로 초점, 넘어가지 않음.
  const h = await openPage(fx, HOME, { mains: [M.OVERLAYS, M.SEARCH, M.QUICK] });
  const t = quickTriggers(h.w)[0];
  t.focus(); t.click(); await h.w.flush(100);
  ok(sheetOpen(h.w) && h.w.navigations.length === 0, "W4 홈에서 연 시트는 넘어가지 않음");
  h.w.key("Escape"); await h.w.flush(100);
  eq([sheetOpen(h.w), h.w.doc.activeElement === t, h.w.navigations.length], [false, true, 0], "W4 홈에서 닫으면 연 단추로 초점");
});
await scene(async (fx) => {
  // 겹친 창: 빠른 입력 위 검색 → Esc 한 번 = 검색만, 한 번 더 = 시트.
  const { w } = await openPage(fx, HOME, { mobile: false, mains: [M.OVERLAYS, M.SEARCH, M.QUICK] });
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
  const { w } = await openPage(fx, HOME, { mobile: false, mains: [M.OVERLAYS, M.SEARCH, M.NOTIF, M.QUICK] });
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
      if (cell === null) { if (id !== "p-raw-only" || label !== "홈") ok(false, `W6 ${label}: ${id} 행이 있어야 함`); continue; }
      const full = fx.db.transactions.find((t) => t.id === id);
      // 홈 행의 제목은 원문에서 금액을 뺀 글이다(home-v2-render homeV2RowTitleV229150 — 원문만 있는 카카오 기록 ‘커피 4500’ → ‘커피’). 거래내역은 원문 그대로.
      if (label === "홈" && !full.memo) { eq(cell, "커피", `W6 ${label}: 원문만 있는 기록은 금액을 뺀 제목(‘커피’) 그대로`); continue; }
      const title = full.memo || full.raw_text || full.category;
      if (safe) eq(cell, `<span class="abTitleFull">${title}</span><span class="abTitleSafe" hidden>${safe}</span>`, `W6 ${label}: ‘${title}’ = 두 벌 제목(가리면 ‘${safe}’)`);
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
  const cases = [["버스 7300", 7300, "교통"], ["7300번 버스", 1500, ""], ["7300번 버스", 7300, ""], ["2호선", 1400, ""], ["7층 식당", 9000, ""], ["후식 오천원", 5000, "카페/간식"], ["점심 12,000", 12000, "식비"], ["교통비 -7300", -7300, "교통"], ["아이폰 15 케이스", 30000, ""], ["주말 장보기", 148000, ""]];
  for (const [title, amount, expected] of cases) eq(transactionTitlePrivacyV229160(title, { amount, category: expected || "교통" }) ? (expected || "교통") : "", expected, `W6 판정: ‘${title}’(금액 ${amount})`);
  eq(transactionTitlePrivacyV229160("택시 9000", { amount: 9000, category: "", type: "income" }), "수입", "W6 판정: 분류가 없으면 ‘수입’·‘지출’");
  const msg = renderHomeV2MsgV229150({ kind: "kakao", count: 1, at: "2026-07-16T02:00:00Z", row: { transaction_date: "2026-07-16", type: "expense", amount: 7300, memo: "버스 7300", category: "교통" } }, { todayStr: "2026-07-16" });
  ok(msg.includes('<span class="abTitleFull">버스 7300</span><span class="abTitleSafe" hidden>교통</span>'), "W6 홈 ‘카톡에서 받아 적었어요’ 줄의 제목도 두 벌");
}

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
  const K2D = [
    ["피자 17000 계좌", "피자", 17000, "계좌이체"],
    ["스벅 5300 스벅카드", "스벅", 5300, "카드"],
    ["버스 1500 교통카드", "버스", 1500, "카드"],
    ["월세 500000 국민계좌로 이체", "월세", 500000, "계좌이체"],
    ["점심 12000 신세계카드로 결제", "점심", 12000, "카드"],
  ];
  const KEEP = [
    ["교통카드 5000", "교통"],
    ["그래픽카드 50만원 쿠팡", "그래픽 쿠팡"],
    ["계좌 개설 수수료 5000", "계좌 개설 수수료"],
    ["우유 2500 KB 국민카드", "우유"],
    ["커피 4500 카드", "커피"],
  ];
  // 웹 빠른 입력이 부르는 꼴 그대로(legacy-ui-runtime.js cleanMemo: 첫 금액 낱말 · 결제수단 · 구분 · 분류).
  const webMemo = (text) => {
    const payment = detectInputPayment(text);
    return cleanInputMemo(text, (moneyTokenSpans(normalizeInputText(text))[0] || {}).raw || "", "expense", payment, "");
  };
  for (const [text, memo, , payment] of K2D) eq([webMemo(text), detectInputPayment(text)], [memo, payment], `K2d 웹 빠른 입력: ‘${text}’ → 메모 ‘${memo}’`);
  for (const [text, memo] of KEEP) eq(webMemo(text), memo, `K2d 그대로인 꼴: ‘${text}’ → 메모 ‘${memo}’`);
  await scene(async (fx) => {
    fx.db.accountbook_settings.push({ id: "sel-v229160-k2d", key: "kakao_selected_household_v2251:user-bin", value: HH, created_at: "2026-07-01T00:00:00Z" });
    const mobile = (await served(fx, "/assets/mobile-home-v229160.js")).text;
    ok(mobile.includes(cleanInputMemo.toString()), "K2d 웹 빠른 입력 자산(mobile-home-v229160.js)에 실린 메모 정리 = 이 함수 그대로");
    for (const [text, memo, amount, payment] of K2D) {
      const before = fx.db.transactions.length;
      const reply = await skill(fx, text);
      const added = fx.db.transactions.slice(before).at(-1) || {};
      eq([added.memo, Number(added.amount), added.payment_method, added.transaction_date], [memo, amount, payment, "2026-07-16"], `K2d 카카오 저장: ‘${text}’ → 메모 ‘${memo}’·금액·결제수단·날짜 그대로`);
      ok(String(reply).includes(amount.toLocaleString("ko-KR")), `K2d 카카오 답에 금액(${text})`);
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
  ok(shown.html.includes('src="/assets/accountbook-budget-preview-v229160.js"'), "F-37 저장 띠 스크립트 새 주소");
  const js = (await served(fx, "/assets/accountbook-budget-preview-v229160.js")).text;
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
  "/assets/mobile-home-v229138.js": ["59b89011a2960ce38d8797999ba7e72cdaf44ec4b565e89dfb59fbe5e91eece7", "/assets/mobile-home-v229160.js"],
  "/assets/mobile-home-shell-v229138.js": ["3a8af399b4a53e2bfe351493c4e6ffcede3f324dfe367022009655bc32efdd49", "/assets/mobile-home-shell-v229160.js"],
  "/assets/report-v229151.css": ["932ed2bd196e77ce656cdb216650f9cb17bc8834602ab368d4135a79b1714c4a", "/assets/report-v229160.css"],
  "/assets/accountbook-budget-preview-v229151.js": ["2f0ec781934a4b12e6c3a53d072064ae238c3f7bcd1dd7fe11f7d5d1b4817f25", "/assets/accountbook-budget-preview-v229160.js"],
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
await scene(async (fx) => {
  for (const [oldPath, [oldSha, newPath]] of Object.entries(OLD_ASSETS)) {
    const before = await served(fx, oldPath), after = await served(fx, newPath);
    eq([before.status, sha(before.bytes), /immutable/.test(before.cache)], [200, oldSha, true], `자산 옛 주소 ${oldPath} = 옛 바이트(1년 캐시)`);
    eq([after.status, /immutable/.test(after.cache), after.etag.includes("v229160"), sha(after.bytes) !== oldSha], [200, true, true, true], `자산 새 주소 ${newPath} = 새 바이트·판 번호 든 ETag`);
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
    eq([now.status, /immutable/.test(now.cache), sha(now.bytes) !== oldSha], [200, true, true], `계산표 새 주소 v229160-${slug}`);
  }
  const download = await served(fx, "/assets/living-worksheet-v229146-subscription-cleanup.html?download=1");
  eq([download.status, /attachment/.test(download.disposition), /no-store/.test(download.cache), sha(download.bytes)], [200, true, true, OLD_WORKSHEETS["subscription-cleanup"]], "계산표 옛 주소 내려받기 = 옛 바이트·첨부·no-store");
  eq((await served(fx, "/assets/living-worksheet-v229139-subscription-cleanup.html")).status, 404, "계산표 v229139 주소는 그대로 404");
});

if (failures.length) {
  console.log(`FAIL: V22.9.160 웹 화면 스크립트 고침 — ${failures.length} of ${checks} checks`);
  for (const message of failures) console.log(` - ${message}`);
  process.exit(1);
}
console.log(`PASS: V22.9.160 웹 화면 스크립트 고침 — 즐겨찾기 기록 번호·옛 표식, 지운 기록 링크, 즐겨찾기 실패 안내, 빠른 입력 돌아가기·Esc 한 겹, 금액 가리기 제목, 검색 역할·탭 대비, 즐겨찾기 조회 줄이기, 결제수단 낱말 메모, 구독 계산표, 계획 차액, 자산 주소 (${checks} checks)`);
