#!/usr/bin/env node
// V22.9.95 후원 검사 — 공개 후원 안내(/support)·관리자 후원 확인 기록(설정 키 supporter:<user_id>).
// V22.9.173: 후원 보상(배지·포인트 색 3가지·공개 명단·후원자 오픈채팅)을 없앴다 — 카카오 정책이 2027-01-31 뒤 챗봇 서비스에 ‘별도의 보상을 지급하지 않는
//   단순 후원’ 만 허용한다. 그래서 이 검사는 ‘보상이 보이는지’ 대신 ‘확인 기록이 켜져 있어도 어느 화면에도 보상이 없는지’ 를 본다.
//   1. /support: 200·제목·절 구성(왜 필요한가(비용 표 없음, E-18)·쓰는 곳·방법·이야기하는 곳·문의 — 보상·명단 절 없음), 운영 변수가 없으면 ‘열려 있는 창구 없음’ 한 줄과 송금 링크 0,
//      변수가 있으면 카카오페이·토스·소통 오픈채팅 링크 3 과 계좌 줄, http(s) 가 아닌 값은 무시, 없앤 후원자 방 변수가 남아 있어도 쓰지 않음,
//      광고 모드(AdSense live·애드핏)에서도 광고 없음, ‘기부’ 라는 말 없음, 사이트맵·사이트맵 페이지·꼬리말 링크, /contact 그대로.
//   2. 보상 없음: 확인 기록이 켜진 사람도 홈·내역·전체 메뉴·참여자 화면이 기록 없는 사람과 같은 글자이고, 그 화면들은 기록 줄을 읽지 않으며,
//      옛 포인트 색 쿠키(ab_sp)를 보내도 같다. 화면 코드·쿠키 이름이 모듈에 남아 있지 않다.
//   3. 관리자 /admin/supporters: 세션 없으면 비밀번호 화면, 추가(user_id·로그인 이름·표시 이름) → 설정 upsert 요청 모양(명단 이름 칸 없음), 고치기·검증,
//      기간 상태(켜짐·끝남·시작 전·값 오류), 제거(확인 문구) → DELETE, 다른 출처 POST 는 거부, 옛 명단 이름이 남은 줄의 안내. 운영 대시보드 링크.
// 실제 번들(src/index.js)의 app.fetch 와 QA 픽스처로 본다. DB·네트워크 없음. 장면 시계는 2026-07-15(KST) 로 고정한다.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { app, BASE, ctx, failure, fixture, intercept, page, post, putSetting, settingValue, withClock } from "./lib-audit-v22934.mjs";

let checks = 0;
const failures = [];
const show = (value) => { try { return String(JSON.stringify(value)).slice(0, 260); } catch (_) { return String(value).slice(0, 260); } };
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { checks += 1; if (!isDeepStrictEqual(actual, expected)) failures.push(`${msg} — 실제 ${show(actual)} · 기대 ${show(expected)}`); }
async function section(name, task) {
  try { await task(); } catch (error) {
    checks += 1;
    failures.push(`${name}: 구간이 끝까지 돌지 못했다 — ${String(error?.stack || error).split("\n").slice(0, 3).join(" ").slice(0, 320)}`);
  }
}
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const TODAY = "2026-07-15";
const SUPPORT_VARS = Object.freeze({
  SUPPORT_KAKAOPAY_URL: "https://qr.kakaopay.com/qa-v22995-kakaopay",
  SUPPORT_BANK_ACCOUNT: "QA은행 000-00-0000000 도담 네트워크",
  SUPPORT_TOSS_URL: "https://toss.me/qa-v22995-toss",
  COMMUNITY_OPENCHAT_URL: "https://open.kakao.com/o/qaV22995Community",
  // V22.9.173 부터 읽지 않는 옛 변수다. 운영에 남아 있어도 화면이 달라지지 않는지 보려고 둔다.
  SUPPORTER_OPENCHAT_URL: "https://open.kakao.com/o/qaV22995Supporters",
});
const VAR_NAMES = Object.keys(SUPPORT_VARS);
const READ_VAR_NAMES = VAR_NAMES.filter((name) => name !== "SUPPORTER_OPENCHAT_URL");
// V22.9.163: 누구나 들어오는 소통 오픈채팅방은 운영 변수가 아니라 고정 주소다(public/support-page.js COMMUNITY_ROOM_URL_V229163).
const COMMUNITY_ROOM_URL_V229163 = "https://open.kakao.com/o/gIXVPuYi";
const ADMIN_PASSWORD = "qa-v22995-support-admin";
const MENU = "/menu?household_id=house-home&month=2026-07";
const HOME = "/app?month=2026-07&household_id=house-home";
const MEMBERS = "/my/members?household_id=house-home&month=2026-07";
const flag = (since, until = null, extra = {}) => JSON.stringify({ since, until, note: "QA", public_name: null, ...extra });

// Supabase 로 가는 요청만 적는다(픽스처 fetch 는 그대로 돈다).
async function withDb(task) {
  const log = [];
  const restore = intercept(({ url, method, init }) => {
    if (url.hostname.endsWith("supabase.co")) {
      const headers = new Headers(init?.headers || {});
      const path = `${url.pathname}${url.search}`;
      log.push({ method, path, decoded: decodeURIComponent(path), prefer: headers.get("prefer") || "", body: typeof init?.body === "string" ? init.body : "" });
    }
    return null;
  });
  try { return { result: await task(), log }; } finally { restore(); }
}
async function withEnv(fx, vars, task) {
  const previous = Object.fromEntries(Object.keys(vars).map((key) => [key, fx.env[key]]));
  Object.assign(fx.env, vars);
  try { return await task(); } finally {
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete fx.env[key]; else fx.env[key] = value; }
  }
}
function sectionsOf(html) {
  return [...html.matchAll(/<section class="pubSection" id="section-(\d+)"><h2>([^<]*)<\/h2>([\s\S]*?)<\/section>/g)].map((m) => ({ n: Number(m[1]), title: m[2], body: m[3] }));
}
const hrefs = (html) => [...String(html || "").matchAll(/<a href="([^"]*)"/g)].map((m) => m[1]);
const SUPPORTER_MARKERS = /data-supporter=|abSupporter|data-ab-accent|ab:appearance:accent|ab_sp|후원자/;

await withClock(TODAY, () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = ADMIN_PASSWORD;
  fx.env.ADMIN_SESSION_SECRET = "qa-v22995-support-session";
  const login = await post(fx, "/login", { password: ADMIN_PASSWORD, return_to: "/admin/supporters" }, { cookie: "" });
  const admin = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  ok(admin.length > "ab_admin=".length, "0 관리자 로그인 쿠키를 받는다(검사 준비)");

  // ── 1. 공개 /support ────────────────────────────────────────────────────
  await section("1 /support 기본", async () => {
    const { result: support, log } = await withDb(() => page(fx, "/support", { cookie: "" }));
    eq(support.status, 200, "1-a /support 가 별칭(308)이 아니라 200 페이지다");
    ok(/<title>말해가계부 후원 안내 · [^<]+<\/title>/.test(support.html) && (support.html.match(/<h1\b/g) || []).length === 1 && support.html.includes(">말해가계부 후원 안내</h1>"), "1-b 제목과 h1 하나");
    ok(support.html.includes('<link rel="canonical" href="https://malhaebook.com/support"'), "1-c 정본 주소는 /support");
    const secs = sectionsOf(support.html);
    eq(secs.map((s) => s.title), ["왜 후원이 필요한가요", "후원금은 이렇게 써요", "후원하는 방법", "함께 이야기하는 곳", "문의"], "1-d 절 구성(보상 절·명단 절 없음, V22.9.173)");
    const cost = secs[0]?.body || "";
    ok(!/<table|달러|요금제|4만 5천|한 달 운영 비용/.test(cost) && cost.includes("운영 비용과 유지보수·업데이트에 큰 도움이 됩니다") && cost.includes("금액은 정해져 있지 않아요"), "1-e 첫 절: 비용 표·금액 없이 ‘서버 운영 비용과 유지보수·업데이트에 큰 도움’(E-18, 사용자 결정)");
    ok(!/달러|요금제|4만 5천|한 달 운영 비용/.test(support.html), "1-e′ 페이지 어디에도 요금제·달러·예정 금액이 없다(E-18)");
    ok(secs[1]?.body.includes("외부 저장소 비용") && !/계속 무료|후원하지 않아도/.test(support.html), "1-f 서버·저장소 비용 안내, 미래 이용료 약속 없음");
    const ways = secs[2]?.body || "";
    // V22.9.118 P-2: 없는 창구를 ‘준비 중(출시 뒤 안내)’ 으로 약속하지 않는다 — 지금 사실 한 줄로 기대값 갱신.
    ok(ways.includes("지금은 열려 있는 후원 창구가 없어요.") && hrefs(ways).length === 0 && !/<ul>/.test(ways), "1-g 변수가 없으면 ‘열려 있는 창구 없음’ 한 줄만, 링크 0");
    // V22.9.163: 소통 오픈채팅방(그룹방)은 운영 변수와 상관없이 고정 주소로 싣는다 — 변수가 없으면 송금 주소·1:1 후원방 경유 주소는 없고 소통방 주소 하나만 있다.
    const openchatAddressesV229163 = support.html.match(/https:\/\/open\.kakao\.com\/o\/[A-Za-z0-9]+/g) || [];
    ok(!/kakaopay|toss\.me|\/support\/go\/openchat/.test(support.html) && openchatAddressesV229163.length === 1 && openchatAddressesV229163[0] === COMMUNITY_ROOM_URL_V229163,
      `1-h 변수가 없으면 송금 주소·1:1 후원방 경유 주소가 없고 오픈채팅 주소는 소통방 하나뿐(V22.9.163): ${openchatAddressesV229163.join(",")}`);
    // V22.9.173: 보상 없는 단순 후원. ‘드리는 것’ 을 다시 적지 않는지 낱말로 본다(후원자 배지·포인트 색·명단·혜택·회원 번호 받기).
    ok(cost.includes("후원에 따로 드리는 보상은 없어요.") && !/후원자|배지|포인트 색|명단|혜택|회원 번호/.test(support.html), "1-i 따로 드리는 보상이 없다고 적고, 배지·포인트 색·명단·회원 번호 같은 보상 글이 페이지 어디에도 없다(V22.9.173)");
    ok(hrefs(secs[4]?.body).includes("mailto:admin@malhaebook.com") && hrefs(secs[4]?.body).includes("/contact"), "1-j 문의: admin@malhaebook.com 메일과 문의 안내 링크");
    ok(!support.html.includes("기부"), "1-k ‘기부’ 라는 말을 쓰지 않는다");
    ok(support.html.includes("729-24-02288") && /<footer class="pubFooter">[\s\S]*<a href="\/support">후원하기<\/a>[\s\S]*<\/footer>/.test(support.html), "1-l 사업자 정보 꼬리말과 꼬리말 ‘후원하기’ 링크");
    ok(!/01[016789]-?\d{3,4}-?\d{4}/.test(support.html), "1-m 전화번호를 싣지 않는다");
    const reads = log.filter((r) => r.method === "GET");
    eq([reads.length, log.length], [0, 0], "1-n GET 도 DB 를 읽지 않는다(공개 명단을 없앴다, V22.9.173)");
    const head = await withDb(() => app.fetch(new Request(`${BASE}/support`, { method: "HEAD" }), fx.env, ctx));
    ok(head.result.status === 200 && head.log.length === 0, "1-o HEAD 는 200 이고 DB 를 읽지 않는다");
    const slash = await page(fx, "/support/", { cookie: "" });
    ok(slash.status === 308 && slash.location.endsWith("/support"), "1-p 끝 빗금 /support/ 는 /support 로 308");
  });

  await section("1 /support 변수", async () => {
    const full = await withEnv(fx, SUPPORT_VARS, () => page(fx, "/support", { cookie: "" }));
    const secs = sectionsOf(full.html);
    const ways = secs.find((s) => s.title === "후원하는 방법")?.body || "";
    // V22.9.97 후원 지표: 송금·오픈채팅 단추는 변수 주소 대신 경유 주소(/support/go/<kind>)를 싣는다(누른 수를 세고 같은 주소로 302,
    // validate-v22997-support). 2-a·2-d·2-e·2-g 의 기대값을 변수 주소 → 경유 주소로 바꿨다. 순서·개수·새 창 규칙은 그대로다.
    eq(hrefs(ways), ["/support/go/kakaopay", "/support/go/toss"], "2-a 송금 링크는 카카오페이 → 토스 순서 둘(경유 주소, V22.9.97)");
    ok(ways.includes(`계좌이체: ${SUPPORT_VARS.SUPPORT_BANK_ACCOUNT}`) && ways.indexOf("카카오페이 송금") < ways.indexOf("계좌이체") && ways.indexOf("계좌이체") < ways.indexOf("토스 송금"), "2-b 계좌 줄은 글로, 카카오페이 → 계좌이체 → 토스 순서");
    ok(!ways.includes("준비하고 있어요") && ways.includes("영수증을 발행하지 않아요"), "2-c 창구가 있으면 ‘준비 중’ 줄이 없고 영수증 안내가 있다");
    const talk = secs.find((s) => s.title === "함께 이야기하는 곳")?.body || "";
    // V22.9.163(사용자 2026-12-07 "후원방 제외하고는 이 링크로 오게 … 후원방만 1:1후원방으로"): 이야기하는 곳 절은 소통방 고정 주소로 바로 간다(바깥 링크 — 새 창 + noopener).
    eq(hrefs(talk), [COMMUNITY_ROOM_URL_V229163], "2-d 누구나 들어오는 소통 오픈채팅방 링크 하나(V22.9.163 — 고정 주소, 1:1 후원방 경유 주소가 아님)");
    ok(talk.includes("[말해가계부] 가계부＆짠테크 소통방") && talk.includes(`<a href="${COMMUNITY_ROOM_URL_V229163}" target="_blank" rel="noopener noreferrer">`), "2-d′ 소통방 이름과 새 창 + noopener 링크(V22.9.163)");
    const configured = hrefs(full.html).filter((href) => href.startsWith("/support/go/") || Object.values(SUPPORT_VARS).includes(href));
    eq(configured, ["/support/go/kakaopay", "/support/go/toss"], "2-e 변수 링크는 페이지 전체에서 2개(카카오페이·토스, 경유 주소 — 변수 주소는 페이지에 없다, V22.9.97). V22.9.163: 송금 창구가 있으면 1:1 후원방 경유 주소는 없고 소통방은 고정 주소");
    ok(!full.html.includes(SUPPORT_VARS.SUPPORTER_OPENCHAT_URL) && !/후원자|supporter-openchat/.test(full.html), "2-f 없앤 후원자 오픈채팅방은 옛 변수가 남아 있어도 주소·안내 문장·경유 주소가 없다(V22.9.173)");
    ok(/<a href="\/support\/go\/kakaopay" target="_blank" rel="noopener noreferrer">/.test(ways), "2-g 바깥 송금 링크는 새 창 + noopener(경유 주소도 바깥 링크로 표시, V22.9.97)");
    const bad = await withEnv(fx, { SUPPORT_KAKAOPAY_URL: "javascript:alert(1)", SUPPORT_TOSS_URL: "ftp://toss.me/x", COMMUNITY_OPENCHAT_URL: "open.kakao.com/o/noScheme", SUPPORTER_OPENCHAT_URL: "https://open.kakao.com/o/x\"onmouseover=\"1", SUPPORT_BANK_ACCOUNT: "   " }, () => page(fx, "/support", { cookie: "" }));
    const badWays = sectionsOf(bad.html).find((s) => s.title === "후원하는 방법")?.body || "";
    // V22.9.118 P-2: ‘준비 중’ 대신 지금 사실 한 줄로 기대값 갱신.
    ok(badWays.includes("지금은 열려 있는 후원 창구가 없어요.") && hrefs(badWays).length === 0, "2-h http(s) 가 아닌 값·빈 계좌는 없는 것으로 본다(열려 있는 창구 없음)");
    ok(!/javascript:|ftp:|noScheme|onmouseover/.test(bad.html), "2-i 무시한 값은 페이지 어디에도 나오지 않는다");
    const bankOnly = await withEnv(fx, { SUPPORT_BANK_ACCOUNT: SUPPORT_VARS.SUPPORT_BANK_ACCOUNT }, () => page(fx, "/support", { cookie: "" }));
    const bankWays = sectionsOf(bankOnly.html).find((s) => s.title === "후원하는 방법")?.body || "";
    ok(bankWays.includes("계좌이체: ") && hrefs(bankWays).length === 0, "2-j 계좌만 있으면 계좌 줄만, 송금 링크 0");
    const health = await withEnv(fx, SUPPORT_VARS, () => page(fx, "/health", { cookie: "" }));
    const ready = await withEnv(fx, SUPPORT_VARS, () => page(fx, "/ready", { cookie: admin }));
    ok([health.html, ready.html].every((text) => !VAR_NAMES.some((name) => text.includes(name)) && !Object.values(SUPPORT_VARS).some((value) => text.includes(value))), "2-k /health·/ready 에 후원 변수 이름·값이 없다");
    for (const [label, vars] of [["애드핏", { ADS_MODE: "adfit", ADFIT_UNIT_CONTENT: "DAN-qaAdfit95Unit01", ADFIT_UNIT_SIZE: "320x100" }], ["AdSense live", { ADS_MODE: "live", ADS_SLOT_CONTENT: "1234567890" }]]) {
      const [own, guide] = await withEnv(fx, vars, async () => [await page(fx, "/support", { cookie: "" }), await page(fx, "/cash-flow-table", { cookie: "" })]);
      const pattern = /kakao_ad_area|data-ad-unit|adsbygoogle|data-ad-slot/;
      ok(!pattern.test(own.html) && pattern.test(guide.html), `2-l ${label} 모드에서 /support 에는 광고가 없다(같은 모드의 대표 글 /cash-flow-table 에는 있다)`);
    }
  });

  await section("1 사이트맵·별칭", async () => {
    const sitemap = await page(fx, "/sitemap.xml", { cookie: "" });
    ok(sitemap.html.includes("<loc>https://malhaebook.com/support</loc>"), "3-a XML 사이트맵에 /support");
    const siteMap = await page(fx, "/site-map", { cookie: "" });
    ok(hrefs(siteMap.html).includes("/support"), "3-b 사이트맵 페이지 ‘운영 정보와 정책’ 에 후원 안내");
    const contact = await page(fx, "/contact", { cookie: "" });
    ok(contact.status === 200 && contact.html.includes(">사용 문의와 잘못된 안내 신고</h1>"), "3-c /contact 는 그대로 문의 안내");
    const legacy = await page(fx, "/cookie-policy", { cookie: "" });
    ok(legacy.status === 308 && legacy.location.endsWith("/cookies"), "3-d 다른 별칭은 그대로(/cookie-policy → /cookies)");
    const home = await page(fx, "/", { cookie: "" });
    const footer = home.html.match(/<footer class="pubFooter">[\s\S]*?<\/footer>/)?.[0] || "";
    const links = hrefs(footer);
    ok(links.includes("/support") && links.at(-1) === "/support", "3-e 공개 꼬리말: ‘후원하기’ 는 공개 꼬리말 링크의 맨 끝이다(V22.9.139 서브도메인 분리)");
  });

  // ── 2. 보상 없음: 홈·거래 내역·전체 메뉴·참여자 ─────────────────────────────
  // V22.9.173: 후원 확인 기록(supporter:<id>)이 켜져 있어도 사용자 화면은 그 줄을 읽지 않고 글자까지 기록 없는 사람과 같다. 요청마다 새로 만드는 번호만 가리고 견준다.
  const USER_SCREENS = [["홈", HOME], ["거래 내역", `${HOME}&tab=transactions`], ["전체 메뉴", MENU], ["참여자", MEMBERS]];
  const masked = (html) => String(html || "").replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<id>");
  const dropSupporters = () => { fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => !String(row.key).startsWith("supporter:")); };
  await section("2 보상 없음", async () => {
    dropSupporters();
    const plain = new Map();
    for (const [name, path] of USER_SCREENS) {
      const { result, log } = await withDb(() => page(fx, path));
      ok(result.status === 200 && !SUPPORTER_MARKERS.test(result.html), `4-a ${name}: 배지·포인트 색·후원자라는 말이 없다(${result.status} · ${result.html.match(SUPPORTER_MARKERS)?.[0] || ""})`);
      ok(log.length > 0 && !log.some((r) => r.decoded.includes("supporter:")), `4-b ${name}: 후원 확인 기록을 읽지 않는다(DB 요청 ${log.length}번)`);
      plain.set(path, { html: masked(result.html), reads: log.length });
    }
    const menu = await page(fx, MENU);
    const details = menu.html.match(/<details class="advancedGroup">[\s\S]*?<\/details>/)?.[0] || "";
    const rows = [...details.matchAll(/<a class="menuRow" href="([^"]*)"/g)].map((m) => m[1]);
    ok(rows.at(-1) === "/support" && details.includes(">후원하기</span>"), "4-c ‘도움말과 안내’ 목록 끝에 ‘후원하기’(/support)는 그대로");
    putSetting(fx, "cursor:v1:user:user-bin", "off");
    const off = await page(fx, MENU);
    ok(off.html.includes("마우스 따라오는 표시") && !/name="cursor" value="on" checked/.test(off.html), "4-d 마우스 표시 꺼짐 설정은 그대로 읽는다");
    // 화면이 함께 읽는 설정(마우스 표시·구성원 별명)을 못 읽어도 예전처럼 기본값으로 그린다. 별명은 원래 이름(WIFI♥)과 다르게 둔다 — 같으면 못 읽은 때와 읽은 때를 가를 수 없다.
    const aliases = fx.db.accountbook_settings.find((row) => row.key === "member_aliases:house-home"), aliasWas = aliases.value;
    aliases.value = JSON.stringify({ "user-bin": "Bin", "user-wifi": "별명으로 바꾼 이름" });
    const named = (await page(fx, MEMBERS)).html;
    ok(named.includes("별명으로 바꾼 이름"), "4-e 참여자: 별명을 읽으면 별명으로 보인다");
    let refusedAliases = 0;
    const restore = intercept(({ url, method }) => {
      const search = decodeURIComponent(url.search);
      if (method !== "GET" || !url.pathname.endsWith("/accountbook_settings") || !/cursor:v1:|member_alias/.test(search)) return null;
      if (search.includes("member_alias")) refusedAliases += 1;
      return failure(503);
    });
    const unread = new Map();
    try { for (const [name, path] of USER_SCREENS) unread.set(name, await page(fx, path)); } finally { restore(); }
    for (const [name, result] of unread) ok(result.status === 200 && result.html.includes("우리집 생활비") && !SUPPORTER_MARKERS.test(result.html), `4-e ${name}: 설정을 못 읽어도 화면이 열린다(${result.status} ${result.location || ""})`);
    ok(/name="cursor" value="on" checked/.test(unread.get("전체 메뉴").html), "4-e 전체 메뉴: 마우스 표시는 기본(켜짐)이다 — 꺼 둔 값을 못 읽은 때");
    ok(refusedAliases > 0 && unread.get("참여자").html.includes("WIFI♥") && !unread.get("참여자").html.includes("별명으로 바꾼 이름"), `4-e 참여자: 별명을 못 읽으면 원래 이름으로 보인다(못 읽은 요청 ${refusedAliases}번)`);
    aliases.value = aliasWas;
    fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== "cursor:v1:user:user-bin");

    // 보는 사람과 다른 구성원 모두 확인 기록이 켜져 있고, 옛 판이 남긴 명단 이름·후원자 방 변수·포인트 색 쿠키까지 있는 자리.
    putSetting(fx, "supporter:user-bin", flag("2026-07-01", null, { public_name: "옛 명단 이름" }));
    putSetting(fx, "supporter:user-wifi", flag("2026-07-01"));
    for (const [name, path] of USER_SCREENS) {
      const { result, log } = await withEnv(fx, { SUPPORTER_OPENCHAT_URL: SUPPORT_VARS.SUPPORTER_OPENCHAT_URL }, () => withDb(() => page(fx, path, { cookie: `${fx.cookie}; ab_sp=1` })));
      eq([result.status, log.length, masked(result.html) === plain.get(path).html], [200, plain.get(path).reads, true], `5-a ${name}: 확인 기록·옛 쿠키(ab_sp)·옛 변수가 있어도 DB 요청 수와 글자가 기록 없는 사람과 같다`);
      ok(!/ab_sp/.test(result.setCookie || ""), `5-b ${name}: 포인트 색 쿠키를 적지 않는다`);
    }
    const { result: support, log } = await withDb(() => page(fx, "/support", { cookie: "" }));
    ok(support.status === 200 && !support.html.includes("옛 명단 이름") && !support.html.includes("고마운 후원자") && log.length === 0, "5-c 옛 명단 이름이 남아 있어도 /support 에 보이지 않고 읽지도 않는다");
    const adminHome = await page(fx, HOME, { cookie: admin });
    ok(adminHome.status === 200 && !SUPPORTER_MARKERS.test(adminHome.html), "5-d 관리자 세션의 홈에도 보상 표시가 없다");
    const logout = await post(fx, "/my/logout", {});
    ok(logout.status === 303 && /ab_user=;/.test(logout.setCookie) && !/ab_sp/.test(logout.setCookie), `5-e 로그아웃도 없앤 쿠키를 다루지 않는다: ${logout.status}`);
    dropSupporters();
  });

  // ── 3. 관리자 /admin/supporters ───────────────────────────────────────────
  await section("4 관리자", async () => {
    const anon = await page(fx, "/admin/supporters", { cookie: "" });
    ok(anon.status === 303 && anon.location.endsWith("/admin-view?return_to=%2Fadmin%2Fsupporters"), "8-a 세션 없으면 관리자 비밀번호 화면으로(돌아올 곳 /admin/supporters)");
    const gate = await page(fx, "/admin-view?return_to=%2Fadmin%2Fsupporters", { cookie: "" });
    ok(gate.status === 200 && /type="password"/.test(gate.html), "8-b 돌아간 곳은 비밀번호 화면");
    const userOnly = await page(fx, "/admin/supporters");
    ok(userOnly.status === 303 && userOnly.location.includes("/admin-view"), "8-c 일반 사용자 세션도 들어가지 못한다");
    const empty = await page(fx, "/admin/supporters", { cookie: admin });
    ok(empty.status === 200 && empty.html.includes("<h1>후원 확인 기록</h1>") && empty.html.includes("사용자 화면에 보이지 않아요") && empty.html.includes("아직 후원 확인 기록이 없어요.") && !empty.html.includes('name="public_name"') && /<form method="post" action="\/admin\/supporters\/save">/.test(empty.html) && /<select name="by">/.test(empty.html), "8-d 관리자 화면: 화면에 보이지 않는 기록이라는 안내, 빈 목록과 추가 폼(찾는 방법 선택, 공개 명단 이름 칸 없음)");

    const { result: saved, log } = await withDb(() => post(fx, "/admin/supporters/save", { by: "user_id", who: "user-wifi", since: "", until: "", note: "QA 송금 확인", public_name: "와이파이" }, { cookie: admin }));
    ok(saved.status === 303 && saved.location === "/admin/supporters?msg=saved", "8-e 추가하면 목록으로 돌아가며 저장 알림");
    const upsert = log.filter((r) => r.method === "POST" && r.path.startsWith("/rest/v1/accountbook_settings"));
    let body = null;
    try { body = JSON.parse(upsert[0]?.body || "null"); } catch (_) { body = null; }
    ok(upsert.length === 1 && upsert[0].path === "/rest/v1/accountbook_settings?on_conflict=key" && upsert[0].prefer.includes("resolution=merge-duplicates"), "8-f 설정 upsert 한 번(on_conflict=key, merge-duplicates)");
    eq(body && typeof body.value === "string" ? { key: body.key, value: JSON.parse(body.value) } : body, { key: "supporter:user-wifi", value: { since: TODAY, until: null, note: "QA 송금 확인" } }, "8-g 올린 값: 키 supporter:<user_id>, 시작일 오늘, 끝나는 날 null, 메모뿐(옛 폼이 보낸 명단 이름은 버린다, V22.9.173)");
    const list = await page(fx, "/admin/supporters", { cookie: admin });
    ok(list.html.includes("<code>user-wifi</code>") && list.html.includes("WIFI♥") && list.html.includes('<span class="state on">후원 중</span>') && list.html.includes("QA 송금 확인") && !list.html.includes("와이파이") && !list.html.includes("명단의 이름이 남아"), "8-h 목록: user_id·표시 이름·상태·메모(명단 이름 열 없음)");

    const before = settingValue(fx, "supporter:user-wifi");
    const backwards = await post(fx, "/admin/supporters/save", { user_id: "user-wifi", since: "2026-07-10", until: "2026-07-01", note: "", public_name: "" }, { cookie: admin });
    const badDate = await post(fx, "/admin/supporters/save", { user_id: "user-wifi", since: "", until: "2026-13-01", note: "", public_name: "" }, { cookie: admin });
    const nobody = await post(fx, "/admin/supporters/save", { by: "user_id", who: "user-nobody", until: "", note: "", public_name: "" }, { cookie: admin });
    ok(backwards.location.includes("err=until_before_since") && badDate.location.includes("err=until_invalid") && nobody.location.includes("err=user_not_found") && settingValue(fx, "supporter:user-wifi") === before, "8-i 끝나는 날이 시작일보다 빠르거나 날짜가 틀리거나 사용자가 없으면 저장하지 않는다");
    const edit = await page(fx, "/admin/supporters?user_id=user-wifi", { cookie: admin });
    ok(edit.html.includes("확인 기록 고치기") && edit.html.includes('<input type="hidden" name="user_id" value="user-wifi"/>') && edit.html.includes('value="QA 송금 확인"'), "8-j 고치기 폼은 지금 값으로 채워진다");
    const extended = await post(fx, "/admin/supporters/save", { user_id: "user-wifi", since: "", until: "2026-12-31", note: "연간", public_name: "와이파이" }, { cookie: admin });
    const extendedValue = JSON.parse(settingValue(fx, "supporter:user-wifi") || "{}");
    ok(extended.location === "/admin/supporters?msg=saved" && extendedValue.since === TODAY && extendedValue.until === "2026-12-31" && extendedValue.note === "연간", "8-k 고치면 시작일은 그대로 두고 끝나는 날·메모를 바꾼다");

    const byNickname = await post(fx, "/admin/supporters/save", { by: "nickname", who: "Bin", until: "", note: "", public_name: "" }, { cookie: admin });
    ok(byNickname.location === "/admin/supporters?msg=saved" && JSON.parse(settingValue(fx, "supporter:user-bin") || "{}").since === TODAY, "8-l 표시 이름(한 명)으로 찾아 넣는다");
    fx.db.accountbook_user_identities.push({ id: "qa-v22995-login", user_id: "user-trip", provider: "local", provider_subject: "qatrip95", created_at: "2026-07-01T00:00:00Z" });
    const tripUser = fx.db.users.find((row) => row.id === "user-trip");
    if (!tripUser) fx.db.users.push({ id: "user-trip", nickname: "여행 QA", created_at: "2026-07-01T00:00:00Z" });
    const byLogin = await post(fx, "/admin/supporters/save", { by: "login", who: "  QATrip95 ", until: "2026-07-01", since: "2026-06-01", note: "", public_name: "지난 후원자" }, { cookie: admin });
    ok(byLogin.location === "/admin/supporters?msg=saved" && JSON.parse(settingValue(fx, "supporter:user-trip") || "{}").until === "2026-07-01", "8-m 로그인 이름(대소문자·앞뒤 공백 정리)으로 찾아 넣는다");

    // 기간 상태는 이제 관리자 목록에만 보인다: 끝나는 날 당일까지 후원 중, 다음 날 끝남. jsonb 객체로 저장돼 있어도 읽고, 값 오류는 따로 적는다.
    const keepBin = settingValue(fx, "supporter:user-bin");
    const stateOf = async (value) => {
      putSetting(fx, "supporter:user-bin", value);
      const html = (await page(fx, "/admin/supporters", { cookie: admin })).html;
      return html.match(/<code>user-bin<\/code><\/td><td>[^<]*<\/td><td><span class="state [a-z]+">([^<]*)<\/span>/)?.[1] || "";
    };
    eq([await stateOf(flag("2026-06-01", "2026-07-14")), await stateOf(flag("2026-06-01", TODAY)), await stateOf(flag("2026-07-16")), await stateOf("{not json"), await stateOf(JSON.parse(flag("2026-07-01")))],
      ["끝남", "후원 중", "시작 전", "값 오류", "후원 중"], "8-n 기간 상태: 어제 끝남·오늘까지·내일 시작·값 오류·객체로 저장된 값");
    // V22.9.173: 없앤 공개 명단의 이름이 옛 줄에 남아 있으면 알리고, 고치기에서 저장하면 지워진다.
    for (const value of [flag("2026-07-01", null, { public_name: "옛 명단 이름" }), JSON.parse(flag("2026-07-01", null, { public_name: "옛 명단 이름" }))]) {
      putSetting(fx, "supporter:user-bin", value);
      const old = await page(fx, "/admin/supporters", { cookie: admin });
      ok((old.html.match(/없앤 공개 명단의 이름이 남아 있어요/g) || []).length === 1 && !old.html.includes("옛 명단 이름"), `8-o 옛 명단 이름이 남은 줄에만 안내 한 줄(${typeof value})`);
    }
    const rewritten = await post(fx, "/admin/supporters/save", { user_id: "user-bin", since: "2026-07-01", until: "", note: "QA" }, { cookie: admin });
    const rewrittenValue = settingValue(fx, "supporter:user-bin");
    ok(rewritten.location === "/admin/supporters?msg=saved" && !String(typeof rewrittenValue === "string" ? rewrittenValue : JSON.stringify(rewrittenValue)).includes("public_name") && !(await page(fx, "/admin/supporters", { cookie: admin })).html.includes("없앤 공개 명단의 이름이"), "8-o′ 고치기에서 저장하면 옛 명단 이름이 지워지고 안내도 없어진다");
    putSetting(fx, "supporter:user-bin", keepBin);

    const forged = await withDb(() => app.fetch(new Request(`${BASE}/admin/supporters/save`, { method: "POST", headers: { cookie: admin, "content-type": "application/x-www-form-urlencoded", origin: "https://evil.example", "sec-fetch-site": "cross-site", accept: "text/html" }, body: new URLSearchParams({ by: "user_id", who: "user-bin", note: "가짜" }).toString() }), fx.env, ctx));
    ok(forged.result.status === 403 && !forged.log.some((r) => r.method !== "GET"), "8-p 다른 출처 POST(CSRF)는 403 이고 아무것도 쓰지 않는다");
    const forgedRemove = await app.fetch(new Request(`${BASE}/admin/supporters/remove`, { method: "POST", headers: { cookie: admin, "content-type": "application/x-www-form-urlencoded", origin: "https://evil.example", "sec-fetch-site": "cross-site" }, body: "user_id=user-wifi&confirm_text=%EC%A0%9C%EA%B1%B0" }), fx.env, ctx);
    ok(forgedRemove.status === 403 && !!settingValue(fx, "supporter:user-wifi"), "8-q 다른 출처의 제거도 403 이고 줄이 남는다");
    const binBefore = settingValue(fx, "supporter:user-bin");
    const userPost = await post(fx, "/admin/supporters/save", { by: "user_id", who: "user-bin", note: "가짜" });
    ok(userPost.status === 303 && userPost.location.includes("/admin-view") && settingValue(fx, "supporter:user-bin") === binBefore, "8-r 관리자 세션이 없는 POST 는 비밀번호 화면으로 보내고 쓰지 않는다");

    const unconfirmed = await post(fx, "/admin/supporters/remove", { user_id: "user-wifi", confirm_text: "삭제" }, { cookie: admin });
    ok(unconfirmed.location.includes("err=confirm_required") && !!settingValue(fx, "supporter:user-wifi"), "8-s 확인 문구가 ‘제거’ 가 아니면 지우지 않는다");
    const { result: removed, log: removeLog } = await withDb(() => post(fx, "/admin/supporters/remove", { user_id: "user-wifi", confirm_text: "제거" }, { cookie: admin }));
    const deletes = removeLog.filter((r) => r.method === "DELETE");
    ok(removed.location === "/admin/supporters?msg=removed" && deletes.length === 1 && deletes[0].path === "/rest/v1/accountbook_settings?key=eq.supporter%3Auser-wifi" && settingValue(fx, "supporter:user-wifi") === undefined, "8-t 제거는 그 키 하나를 DELETE 한다");
    const dashboard = await page(fx, "/ops-dashboard", { cookie: admin });
    ok(dashboard.status === 200 && dashboard.html.includes('<a class="btn light" href="/admin/supporters">후원자 관리</a>'), "8-u 운영 대시보드에 ‘후원자 관리’ 링크 한 줄");
    fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => !String(row.key).startsWith("supporter:"));
  });
}));

// ── 4. 소스 ────────────────────────────────────────────────────────────────
await section("5 소스", async () => {
  const modules = read("../src/modules/MANIFEST.txt").split("\n").map((line) => line.trim()).filter((line) => line.endsWith(".js"));
  const readers = modules.filter((file) => READ_VAR_NAMES.some((name) => read(`../src/modules/${file}`).includes(name)));
  eq(readers, ["public/support-page.js"], "9-a 후원 변수는 한 곳(public/support-page.js)에서만 읽는다");
  eq(modules.filter((file) => read(`../src/modules/${file}`).includes("SUPPORTER_OPENCHAT_URL")), [], "9-a′ 없앤 후원자 방 변수는 아무 모듈도 읽지 않는다(V22.9.173)");
  ok(["public/support-page.js", "my/supporters.js", "admin/supporters-admin.js"].every((file) => modules.includes(file) && !read(`../src/modules/${file}`).includes("기부")), "9-b 후원 모듈 셋이 MANIFEST 에 있고 ‘기부’ 라는 말이 없다");
  // 다시 생기면 안 되는 것: 배지·포인트 색의 화면 코드와 쿠키. 옛 자산 문자열(assets/historical-*)은 1년 캐시 주소의 보관본이라 빼고 본다.
  const rewards = /data-supporter|abSupporter|data-ab-accent|ab:appearance:accent|ab_sp=|"ab_sp"|fetchPublicSupporterNames|supporter-openchat"/;
  eq(modules.filter((file) => !file.includes("historical") && rewards.test(read(`../src/modules/${file}`))), [], "9-b′ 배지·포인트 색·명단·후원자 방의 화면 코드와 쿠키가 모듈에 남아 있지 않다(V22.9.173)");
  const paths = read("../src/modules/public/site-config.js");
  const adKeys = paths.slice(paths.indexOf("const AD_PAGE_KEYS"), paths.indexOf("]", paths.indexOf("const AD_PAGE_KEYS")));
  ok(!adKeys.includes('"/support"'), "9-c /support 는 광고 화면 목록(AD_PAGE_KEYS)에 없다");
});

if (failures.length) for (const line of failures) console.error(`실패: ${line}`);
if (failures.length) { console.error(`V22.9.95 후원 검사 실패 checks ${checks} failed ${failures.length}`); process.exit(1); }
console.log(`V22.9.95 후원 검사 통과 (${checks} checks)`);
