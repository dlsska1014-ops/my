#!/usr/bin/env node
// V22.9.192 검사 — 단톡방으로 가는 문. 새 DB 표·칸·SQL·Secret·운영 변수는 없다(설정 표에 하루 한 줄 invite_clicks:<KST 날짜> 하나).
//   A. 첫 화면: 휴대폰 폭(600px 이하)의 단추 묶음은 [단톡방에 초대하기] → [카카오톡에서 혼자 시작하기] → [가입 없이 계산만 해 보기] 와 그 위 한 줄,
//      그보다 넓은 폭의 묶음은 앞 판 차례 그대로다. 두 묶음 가운데 한쪽만 보이는 규칙(서로 뒤집은 미디어 질문)이 버튼·묶음 규칙 뒤에 온다.
//   B. /demo: [계산 방법 읽기] 는 넓은 폭에서만, 그 자리에 [단톡방에 초대하기](webdemo)는 휴대폰 폭에서만. 맨 아래 띠도 휴대폰 폭에서만. 계산 방법 링크는 본문에 남는다.
//   C. /kakao-guide: ‘단톡방에 말해가계부를 넣는 두 가지 길’ 절(채팅방 메뉴의 글자 = 카카오 안내 그대로)과 그 절의 초대 단추, 수정일·사이트맵 날짜.
//   D. 나머지 공개 화면에는 이 판의 묶음·띠·신호 스크립트가 없다. 초대 단추가 있는 여섯 쪽에만 스크립트 하나.
//   E. 신호 스크립트를 가짜 문서에서 돌린다: 초대 단추를 누르면 그 자리의 신호 한 번(같은 화면에서 같은 자리는 다시 보내지 않음), 다른 링크는 보내지 않음, 이동을 막지 않음, 보내기 실패를 삼킴.
//   F. POST /invite/click: 늘 204. 자리별로 하루 한 줄에 더하고(DB 요청 둘), 적는 것은 자리와 수뿐이다. 모르는 자리·카카오톡 카드의 자리·봇·UA 없음·미리 받기·같은 출처 아님·관리자는
//      세지 않고 DB 도 부르지 않는다. 읽기 실패면 쓰지 않는다. 한국 날짜. 저장된 틀린 값 정리. 다른 출처의 POST 는 403, GET 은 세지 않는다.
//   G. 정산 글: 웹 정산(네 가지 방식)·총무 정산의 ‘공유 문구’ 맨 끝에 한 줄. 복사 단추는 그 칸의 글을 그대로 복사한다. 다른 복사 글에는 없다.
//   H. /cookies 의 문단과 수정일, 방침·약관 날짜는 그대로. 이 판이 더한 글에 ‘무료’ 가 없다.
// 실제 번들(src/index.js)의 app.fetch 와 QA 픽스처로 본다. DB·바깥 요청 없음. 화면 모양은 창 없는 Chrome 으로 따로 봤다.
import { readFileSync, readdirSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import vm from "node:vm";
import { app, BASE, failure, fixture, intercept, page, post, putSetting, settingValue, withClock } from "./lib-audit-v22934.mjs";

let checks = 0;
const failures = [];
const show = (value) => { try { return String(JSON.stringify(value)).slice(0, 300); } catch (_) { return String(value).slice(0, 300); } };
function ok(cond, msg) { checks += 1; if (!cond) failures.push(msg); }
function eq(actual, expected, msg) { checks += 1; if (!isDeepStrictEqual(actual, expected)) failures.push(`${msg} — 실제 ${show(actual)} · 기대 ${show(expected)}`); }
async function section(name, task) {
  try { await task(); } catch (error) { checks += 1; failures.push(`${name}: 구간이 끝까지 돌지 못했다 — ${String(error?.stack || error).split("\n").slice(0, 3).join(" ").slice(0, 320)}`); }
}
const count = (text, part) => String(text).split(part).length - 1;
const between = (text, from, to) => { const at = text.indexOf(from); if (at < 0) return ""; const end = text.indexOf(to, at + from.length); return end < 0 ? "" : text.slice(at + from.length, end); };
const plain = (html) => String(html).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');

const TODAY = "2027-01-05";
const KEY = `invite_clicks:${TODAY}`;
const CHAT = "https://pf.kakao.com/_WpNXX/chat";
const INVITE = (mark) => `https://pf.kakao.com/_WpNXX/chatbot/invite?referer=${mark}`;
const CALC = "/shared-living-cost-rules#inline-worksheet";
const GUIDE_DATE = "2026-12-29";
const LEAD = "같이 쓰는 단톡방에 넣고 @말해가계부 점심 12000원처럼 보내면 적혀요.";
const LEAD_HTML = '<p class="pubDoorLead">같이 쓰는 단톡방에 넣고 <b>@말해가계부 점심 12000원</b>처럼 보내면 적혀요.</p>';
const PHONE_CSS = "@media(max-width:600px){.pubDoorWide{display:none}}@media not all and (max-width:600px){.pubDoorPhone{display:none}}";
const HUMAN = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 25.4.0";
const SIGNATURE = "말해가계부 · malhaebook.com";
const PAGES = { "/": "webhome", "/demo": "webdemo", "/kakao-guide": "webguide", "/group-accountbook": "webgroup", "/group-settlement": "websettle", "/shared-living-cost-rules": "webliving" };
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// 요청 하나. waitUntil 로 넘긴 일은 끝까지 기다린다(값이 undefined 인 머리는 보내지 않는다).
async function open(fx, path, { method = "GET", cookie = "", ua = HUMAN, headers = {} } = {}) {
  const pending = [];
  const context = { waitUntil(task) { pending.push(task); }, passThroughOnException() {} };
  const sent = Object.entries({ accept: "text/html", ...(ua ? { "user-agent": ua } : {}), ...(cookie ? { cookie } : {}), ...headers }).filter(([, value]) => value !== undefined);
  const response = await app.fetch(new Request(`${BASE}${path}`, { method, headers: Object.fromEntries(sent) }), fx.env, context);
  const waited = pending.length, html = await response.text();
  await Promise.allSettled(pending);
  return { status: response.status, headers: response.headers, html, waited };
}
async function withDb(task, handler = null) {
  const log = [];
  const restore = intercept(async (request) => {
    const { url, method, init } = request;
    if (url.hostname.endsWith("supabase.co")) log.push({ method, path: `${url.pathname}${url.search}`, decoded: decodeURIComponent(`${url.pathname}${url.search}`), prefer: new Headers(init?.headers || {}).get("prefer") || "", body: typeof init?.body === "string" ? init.body : "" });
    return handler ? handler(request) : null;
  });
  try { return { result: await task(), log }; } finally { restore(); }
}
async function captureWarn(task) {
  const lines = [], previous = console.warn;
  console.warn = (...args) => { lines.push(args.map(String).join(" ")); };
  try { return { result: await task(), lines }; } finally { console.warn = previous; }
}
const show2 = (value) => (typeof value === "string" ? value : JSON.stringify(value) || "");
const stat = (fx, key = KEY) => { const value = settingValue(fx, key); return typeof value === "string" ? JSON.parse(value) : value ?? null; };
const clickRows = (fx) => fx.db.accountbook_settings.filter((row) => String(row.key).startsWith("invite_clicks:"));
const clear = (fx) => { fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => !String(row.key).startsWith("invite_clicks:")); };
const beacon = (fx, at, options = {}) => open(fx, `/invite/click${at === null ? "" : `?at=${at}`}`, { ...options, method: options.method || "POST",
  headers: { origin: BASE, "sec-fetch-site": "same-origin", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "empty", ...(options.headers || {}) } });

await withClock(TODAY, () => fixture(async (fx) => {
  fx.env.ADMIN_PASSWORD = "qa-v229192-room-door-admin";
  fx.env.ADMIN_SESSION_SECRET = "qa-v229192-room-door-session";
  const login = await post(fx, "/login", { password: fx.env.ADMIN_PASSWORD, return_to: "/admin/supporters" }, { cookie: "" });
  const admin = (login.setCookie.match(/ab_admin=[^;]+/) || [""])[0];
  ok(admin.length > "ab_admin=".length, "0 관리자 로그인 쿠키를 받는다(검사 준비)");
  const html = {};
  for (const path of Object.keys(PAGES)) { const got = await open(fx, path); eq(got.status, 200, `0 ${path} 열림`); html[path] = got.html; }

  await section("A 첫 화면", async () => {
    const home = html["/"];
    eq(between(home, '<div class="pubHeroActions pubDoorWide">', "</div>"), `<a class="pubBtn" href="${CALC}">가입 없이 생활비 정산하기</a><a class="pubBtn secondary" href="${CHAT}">카카오톡에서 시작하기</a><a class="pubBtn secondary" href="${INVITE("webhome")}">단톡방에 초대하기</a>`, "A 넓은 폭의 단추 셋은 앞 판 차례 그대로다");
    eq(between(home, '<div class="pubHeroActions pubDoorPhone">', "</div>"), `${LEAD_HTML}<a class="pubBtn" href="${INVITE("webhome")}">단톡방에 초대하기</a><a class="pubBtn secondary" href="${CHAT}">카카오톡에서 혼자 시작하기</a><a class="pubBtn secondary" href="${CALC}">가입 없이 계산만 해 보기</a>`, "A 휴대폰 폭의 단추: 단톡방에 초대하기 → 혼자 시작하기 → 계산만 해 보기, 그 위 한 줄");
    ok(home.includes('</a></div><div class="pubHeroActions pubDoorPhone">'), "A 두 묶음은 나란히 있다(머리 안)");
    eq(count(home, 'class="pubHeroActions'), 2, "A 첫 화면의 머리 단추 묶음은 둘뿐이다");
    ok(home.indexOf('class="pubHeroActions pubDoorPhone"') < home.indexOf("</header>", home.indexOf("<h1>")), "A 휴대폰 폭의 묶음도 머리(pubHero) 안이다");
    eq(modified(home), "2026-12-24", "A 첫 화면의 수정일은 그대로다(단추와 그 위 한 줄만 더했다)");
    ok(!home.includes("pubDoorEnd"), "A 첫 화면에는 /demo 의 맨 아래 띠가 없다(카카오 로그인 띠가 그대로 있다)");
    ok(Buffer.byteLength(home) < 36 * 1024, `A 첫 화면 HTML 이 36 KiB 예산 안이다 (${Buffer.byteLength(home)} B)`);
  });
  await section("A 폭 규칙", async () => {
    for (const path of ["/", "/demo"]) {
      const css = between(html[path], "<style>", "</style>");
      eq(count(css, PHONE_CSS), 1, `A ${path}: 한쪽만 보이는 규칙이 하나 있다(두 질문은 서로 뒤집은 꼴이라 어느 폭에서도 둘 다 보이거나 둘 다 숨지 않는다)`);
      // 같은 무게의 규칙은 뒤에 온 것이 이긴다: display 를 정하는 .pubHeroActions·.pubBtn 규칙보다 뒤여야 숨는다.
      ok([".pubHeroActions{display:flex", ".pubBtn{border:0;display:inline-flex"].every((rule) => css.includes(rule) && css.lastIndexOf(rule) < css.indexOf(PHONE_CSS)), `A ${path}: 그 규칙은 단추·묶음의 display 규칙 뒤에 온다`);
      ok(!css.slice(css.indexOf(PHONE_CSS) + PHONE_CSS.length).match(/\.pub(?:HeroActions|Btn|DoorEnd|DoorPhone|DoorWide)[^{}]*\{[^}]*display:/), `A ${path}: 그 뒤에 단추·묶음의 display 를 다시 정하는 규칙이 없다`);
      // 단추·묶음에 display 를 정하는 규칙은 아래가 전부여야 한다 — 무게가 더 큰 선택자(.pubHome .pubHeroActions 등)가 어디에 있든 숨기는 규칙을 이겨 두 묶음이 함께 보인다(검토 지적).
      // /demo 는 따로 부르는 홈 스타일 파일(home-v….css)도 함께 본다.
      const linked = [...html[path].matchAll(/<link rel="stylesheet" href="([^"]+\.css)"/g)].map((m) => m[1]);
      const sheets = [...html[path].matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
      for (const href of linked) { const sheet = await open(fx, href); ok(sheet.status === 200, `A ${path}: 스타일 파일 ${href}`); sheets.push(sheet.html); }
      const displays = sheets.flatMap((sheet) => [...sheet.matchAll(/([^{}]*\.pub(?:HeroActions|Btn|Door)[^{}]*)\{([^{}]*)\}/g)]).filter((m) => /(?:^|;)\s*display\s*:/.test(m[2])).map((m) => `${m[1].trim()}{${(m[2].match(/display\s*:[^;]*/) || [""])[0]}}`).sort();
      eq(displays, [".pubBtn{display:inline-flex}", ".pubDoorPhone{display:none}", ".pubDoorWide{display:none}", ".pubHeroActions{display:flex}"], `A ${path}: 단추·묶음의 display 를 정하는 규칙은 넷뿐이다`);
      ok(!/[{;]order:/.test(css), `A ${path}: 차례를 CSS order 로 바꾸지 않는다(보이는 차례와 초점 차례가 같다)`);
    }
  });

  await section("B 둘러보기", async () => {
    const demo = html["/demo"];
    eq(between(demo, '<div class="pubHeroActions">', "</div>"), `<a class="pubBtn" href="/my">내 가계부 시작하기</a><a class="pubBtn secondary pubDoorWide" href="/budget-guide">계산 방법 읽기</a><a class="pubBtn secondary pubDoorPhone" href="${INVITE("webdemo")}">단톡방에 초대하기</a>`, "B /demo 머리 단추: 계산 방법은 넓은 폭, 단톡방에 초대하기는 휴대폰 폭");
    const band = between(demo, '<section class="pubDoorEnd pubDoorPhone"', "</section>");
    eq(band, ` aria-labelledby="door-end"><h2 id="door-end">우리 단톡방에서 써 볼까요?</h2>${LEAD_HTML}<a class="pubBtn" href="${INVITE("webdemo")}">단톡방에 초대하기</a>`, "B /demo 맨 아래 띠: 제목·한 줄·단추(휴대폰 폭에서만)");
    ok(demo.indexOf('class="pubDoorEnd') > demo.indexOf('class="pubReadingNext"') && demo.indexOf('class="pubDoorEnd') < demo.indexOf('<footer class="pubFooter">'), "B 띠는 본문이 끝난 뒤, 바닥글 앞이다");
    ok(count(demo.replace(/<div class="pubHeroActions">[\s\S]*?<\/div>/, ""), 'href="/budget-guide"') >= 2, "B 계산 방법 링크는 본문에 남아 있다");
    eq(count(demo, "chatbot/invite"), 2, "B /demo 의 초대 주소는 두 곳(머리·띠)");
    eq(modified(demo), "2026-12-01", "B /demo 의 수정일은 그대로다(본문을 고치지 않았다)");
  });

  await section("C 카카오톡 안내", async () => {
    const guide = html["/kakao-guide"];
    const at = guide.indexOf("<h2>단톡방에 말해가계부를 넣는 두 가지 길</h2>");
    ok(at > 0 && at < guide.indexOf("<h2>단톡방에서 호출할 때</h2>"), "C 새 절은 ‘단톡방에서 호출할 때’ 앞이다");
    const body = guide.slice(at, guide.indexOf("</section>", at));
    eq((body.match(/<li>([^<]*)<\/li>/g) || []).map(plain), ["채팅방 메뉴에서 넣기: 단톡방 오른쪽 위 ☰를 누르고 ‘챗봇’을 열어요. 말해가계부를 찾아 ‘추가’를 눌러요.", "초대 단추로 넣기: 휴대폰에서 아래 [단톡방에 초대하기]를 누르고 넣을 단톡방을 골라요."], "C 두 가지 길(메뉴의 글자 ☰·챗봇·추가 = 카카오 ‘챗봇 사용하기’ 안내)");
    ok(plain(body).includes("‘@말해가계부 점심 12000원’처럼 보내요. @를 치면 챗봇을 고를 수 있어요.") && plain(body).includes("일반채팅과 팀채팅에서만 쓸 수 있고, 일반채팅은 카카오톡 25.4.0 이상"), "C 넣은 뒤 보내는 말과 카카오가 적은 조건(방 종류·버전)");
    ok(count(body, "<ul>") === 1 && !body.includes("<ol"), "C 두 길은 차례가 아니라 고르는 목록이다");
    ok(body.includes(`</ul><p><a class="pubBtn secondary" href="${INVITE("webguide")}">단톡방에 초대하기</a></p>`) && body.indexOf("chatbot/invite") < body.indexOf('<aside class="pubNote">'), "C 초대 단추는 두 길 바로 아래(‘아래’ 라는 말과 맞음)이고 머리 단추와 같은 표식이다");
    ok(body.includes('<a href="https://talktips.kakao.com/content/84" target="_blank" rel="noopener noreferrer">카카오 안내: 챗봇 사용하기'), "C 카카오 안내 링크");
    ok(guide.includes(">단톡방에 말해가계부를 넣는 두 가지 길</a>"), "C 목차에도 그 절이 있다");
    eq(count(guide, "chatbot/invite"), 2, "C /kakao-guide 의 초대 주소는 두 곳(머리·새 절)");
    eq([modified(guide), (guide.match(/"dateModified":"([^"]+)"/) || [])[1]], [GUIDE_DATE, GUIDE_DATE], "C 수정일과 구조화 데이터의 날짜");
    const map = (await open(fx, "/sitemap.xml")).html;
    for (const path of ["/kakao-guide", "/cookies"]) eq((map.match(new RegExp(`<loc>${BASE}${path}</loc>\\s*<lastmod>([^<]+)<`)) || [])[1], GUIDE_DATE, `C 사이트맵의 ${path} 날짜`);
  });

  let script = "";
  await section("D 다른 공개 화면", async () => {
    for (const [path, mark] of Object.entries(PAGES)) {
      const scripts = html[path].match(/<script>[^<]*\/invite\/click[^<]*<\/script>/g) || [];
      eq(scripts.length, 1, `D ${path}: 신호 스크립트 하나`);
      script ||= scripts[0] || "";
      eq(scripts[0], script, `D ${path}: 여섯 쪽의 스크립트는 같다`);
      ok(html[path].indexOf(script) > html[path].indexOf(`<footer class="pubFooter">`) && html[path].indexOf(script) < html[path].lastIndexOf(`<footer class="abBusinessFooter`), `D ${path}: 스크립트는 화면 바닥글 뒤, 사업자 바닥글 앞에 있다`);
      ok([...html[path].matchAll(/chatbot\/invite\?referer=([a-z]*)/g)].every((m) => m[1] === mark), `D ${path}: 초대 주소의 표식은 모두 ${mark}`);
    }
    const map = (await open(fx, "/sitemap.xml")).html;
    const paths = new Set([...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname));
    for (const path of ["/support", "/updates", "/faq", "/guides"]) paths.add(path);
    let others = 0;
    for (const path of [...paths].filter((path) => !PAGES[path]).sort()) {
      const got = await open(fx, path);
      ok(got.status === 200 && !/pubDoor|\/invite\/click|chatbot\/invite/.test(got.html), `D ${path}: 이 판의 묶음·띠·스크립트·초대 주소가 없다(${got.status})`);
      others += 1;
    }
    ok(others >= 45, `D 여섯 쪽 밖의 공개 화면을 두루 봤다(${others}곳)`);
    // 신호 스크립트 때문에 사업자 바닥글이 본문(main) 밖으로 밀려나면 안 된다 — 초대 단추가 없는 쪽과 끝이 같은 꼴이어야 한다.
    const tail = (text) => { const at = text.lastIndexOf('<footer class="abBusinessFooter'); return at > 0 && at < text.lastIndexOf("</main>") && text.trimEnd().endsWith("</footer></main></body></html>") && text.split("</main>").length === 2; };
    ok(tail((await open(fx, "/faq")).html), "D 견줄 쪽(/faq)의 사업자 바닥글은 본문 안의 끝이다");
    for (const path of Object.keys(PAGES)) ok(tail(html[path]), `D ${path}: 사업자 바닥글은 본문 안의 끝 그대로다`);
    for (const path of ["/kakao-guide", "/group-accountbook", "/group-settlement", "/shared-living-cost-rules"]) ok(!/pubDoor/.test(html[path]), `D ${path}: 폭별 묶음을 두지 않았다`);
    const signedIn = await page(fx, "/app?household_id=house-home&month=2026-07");
    ok(signedIn.status === 200 && !signedIn.html.includes("/invite/click"), "D 가계부 화면에는 신호 스크립트가 없다");
  });

  await section("E 신호 스크립트", async () => {
    const run = (send) => {
      const sent = [], listeners = [];
      vm.runInNewContext(script.replace(/^<script>|<\/script>$/g, ""), { document: { addEventListener: (type, fn) => listeners.push([type, fn]) }, navigator: { sendBeacon: (path) => { sent.push(path); return send ? send() : true; } }, encodeURIComponent });
      const click = (href, target) => { let prevented = 0; const link = href === null ? null : { getAttribute: (name) => (name === "href" ? href : null) };
        // 선택자가 실제로 고르는 것만 돌려준다: a[href*="?referer=web"]
        const node = { closest: (selector) => { const need = (/^a\[href\*="([^"]+)"\]$/.exec(selector) || [])[1]; return need && link && href.includes(need) ? link : null; } };
        for (const [type, fn] of listeners) if (type === "click") fn({ target: target === undefined ? node : target, preventDefault: () => { prevented += 1; } });
        return prevented; };
      return { sent, listeners, click };
    };
    const one = run();
    eq([one.listeners.map(([type]) => type), one.sent], [["click"], []], "E 듣는 것은 click 하나이고 화면을 여는 것만으로는 보내지 않는다");
    const prevented = [INVITE("webhome"), INVITE("webhome"), CHAT, CALC, "/demo", INVITE("webdemo"), INVITE("webhome"), INVITE("chattogether"), INVITE("chatsettle")].map((href) => one.click(href));
    eq(one.sent, ["/invite/click?at=webhome", "/invite/click?at=webdemo"], "E 공개 웹의 초대 단추만(카카오톡 카드의 자리는 아님), 같은 화면에서 자리마다 한 번만 보낸다");
    eq(prevented, [0, 0, 0, 0, 0, 0, 0, 0, 0], "E 단추의 이동을 막지 않는다");
    const odd = run();
    odd.click(null); odd.click(null, null); odd.click(null, {});
    eq(odd.sent, [], "E 링크가 아닌 곳·글자 노드(closest 없음)를 눌러도 오류가 없다");
    const broken = run(() => { throw new Error("no beacon"); });
    broken.click(INVITE("webguide"));
    eq(broken.sent, ["/invite/click?at=webguide"], "E 보내기가 실패해도 화면에 오류를 내지 않는다");
    ok([...Object.values(PAGES)].every((mark) => { const each = run(); each.click(INVITE(mark)); return each.sent[0] === `/invite/click?at=${mark}`; }), "E 여섯 쪽의 단추 주소에서 표식을 바르게 읽는다");
  });

  await section("F 누른 수", async () => {
    clear(fx);
    const first = await withDb(() => beacon(fx, "webhome"));
    eq([first.result.status, first.result.html, first.result.headers.get("cache-control"), first.result.headers.get("x-robots-tag"), first.result.headers.get("set-cookie"), first.result.waited], [204, "", "no-store", "noindex, nofollow", null, 1], "F 답은 204(몸·쿠키 없음)이고 세는 일은 waitUntil 로 넘긴다");
    eq(first.log.map((row) => `${row.method} ${row.decoded}`), [`GET /rest/v1/accountbook_settings?key=eq.${KEY}&select=value&limit=1`, "POST /rest/v1/accountbook_settings?on_conflict=key"], "F DB 요청은 둘(그날 줄 읽기·올리기)");
    eq([first.log[1]?.body, first.log[1]?.prefer.includes("resolution=merge-duplicates")], [JSON.stringify([{ key: KEY, value: { webhome: 1 } }]), true], "F 올리는 본문은 그날 키와 자리·수뿐이다(사용자 id·IP·UA·시각 없음)");
    await beacon(fx, "webhome", { cookie: fx.cookie, headers: { "cf-connecting-ip": "203.0.113.9" } });
    for (const mark of ["webdemo", "webguide", "webgroup", "websettle", "webliving"]) eq((await beacon(fx, mark)).status, 204, `F ${mark} 204`);
    eq([clickRows(fx).length, stat(fx)], [1, { webhome: 2, webdemo: 1, webguide: 1, webgroup: 1, websettle: 1, webliving: 1 }], "F 하루 한 줄에 자리별로 더한다(로그인한 사람도 id 없이)");
    const before = show(stat(fx));
    const silent = async (label, tasks, allowed = 0) => { for (const [index, task] of tasks.entries()) { const got = await withDb(task); const own = got.log.filter((row) => `${row.decoded}${row.body}`.includes("invite_clicks")).length; ok(got.result.status === 204 && own === 0 && got.log.length <= allowed && show(stat(fx)) === before, `F ${label} #${index + 1}: 204, 그날 줄을 읽지도 쓰지도 않는다 (${got.result.status} · ${own} · DB ${got.log.length})`); } };
    await silent("모르는 자리·카카오톡 카드의 자리", ["chattogether", "chatsettle", "news", "", "WEBHOME", "webhome%20", "webhome,webdemo", "__proto__", "constructor", null].map((at) => () => beacon(fx, at)));
    await silent("봇·UA 없음", ["Mozilla/5.0 (compatible; Googlebot/2.1)", "facebookexternalhit/1.1; kakaotalk-scrap/1.0", "Mozilla/5.0 (compatible; Yeti/1.1)", "Mozilla/5.0 HeadlessChrome/130.0", "", "   "].map((ua) => () => beacon(fx, "webhome", { ua })));
    await silent("미리 받기", [{ "sec-purpose": "prefetch" }, { "sec-purpose": "prefetch;prerender" }, { purpose: "prefetch" }].map((headers) => () => beacon(fx, "webhome", { headers })));
    await silent("같은 출처가 아닌 신호", ["same-site", "none"].map((site) => () => beacon(fx, "webhome", { headers: { "sec-fetch-site": site } })));
    await silent("관리자 세션", [() => beacon(fx, "webhome", { cookie: admin })], 1); // 관리자 세션을 확인하는 읽기 하나뿐
    const unsure = await captureWarn(() => withDb(() => beacon(fx, "webhome", { cookie: admin }), ({ url, method }) => (method === "GET" && url.pathname.endsWith("/accountbook_admin_security") ? failure(503) : null)));
    ok(unsure.result.result.status === 204 && unsure.result.log.some((row) => row.path.includes("/accountbook_admin_security")) && !unsure.result.log.some((row) => `${row.decoded}${row.body}`.includes("invite_clicks")) && show(stat(fx)) === before && unsure.lines.some((line) => line.includes('"event":"invite_clicks_failed"')), `F 관리자인지 확인하지 못하면 세지 않는다: ${show(unsure.lines)}`);
    const evil = await withDb(() => beacon(fx, "webhome", { headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } }));
    ok(evil.result.status === 403 && show(stat(fx)) === before, `F 다른 출처의 POST 는 받지 않는다: ${evil.result.status}`);
    for (const method of ["GET", "HEAD", "PUT", "DELETE"]) { const got = await withDb(() => beacon(fx, "webhome", { method })); ok(got.result.status !== 204 && show(stat(fx)) === before && !got.log.some((row) => row.decoded.includes("invite_clicks") || row.body.includes("invite_clicks")), `F ${method} /invite/click 은 세지 않는다(${got.result.status})`); }
    // 공개 화면은 Referrer-Policy: no-referrer 라 지금 브라우저의 신호는 Origin 이 null 이고 Sec-Fetch-Site 가 same-origin 이다.
    ok((await open(fx, "/")).headers.get("referrer-policy") === "no-referrer", "F 첫 화면의 Referrer-Policy 는 no-referrer 다(아래 두 조합의 까닭)");
    ok((await beacon(fx, "webhome", { headers: { origin: "null" } })).status === 204 && stat(fx).webhome === 3, "F 지금 브라우저의 조합(Origin null · Sec-Fetch-Site same-origin)은 센다");
    // Sec-Fetch-Site 를 보내지 않는 옛 브라우저: Origin 이 있으면 세고, null 이면 다른 출처와 가를 수 없어 받지 않는다(알고 둔 한계 — 후원 신호와 같다).
    ok((await beacon(fx, "webhome", { headers: { "sec-fetch-site": undefined } })).status === 204 && stat(fx).webhome === 4, "F Sec-Fetch-Site 없이 Origin 이 같은 옛 브라우저는 센다");
    const old = await captureWarn(() => beacon(fx, "webhome", { headers: { origin: "null", "sec-fetch-site": undefined } }));
    ok(old.result.status === 403 && stat(fx).webhome === 4, `F Sec-Fetch-Site 없이 Origin 이 null 인 옛 브라우저는 세지 못한다: ${old.result.status}`);

    // 한국 날짜(UTC 15:30 = 다음 날 00:30 KST)
    const clock = globalThis.__AB_QA_FIXED_NOW_MS;
    globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2027-01-05T15:30:00Z");
    try { await beacon(fx, "webguide"); } finally { globalThis.__AB_QA_FIXED_NOW_MS = clock; }
    eq(stat(fx, "invite_clicks:2027-01-06"), { webguide: 1 }, "F 날짜 키는 한국 날짜다");
    // 저장된 값 정리
    putSetting(fx, KEY, { webhome: 2, webdemo: "x", webguide: -1, webgroup: 1.5, chatsettle: 9, ip: "203.0.113.7" });
    await beacon(fx, "webdemo");
    eq(stat(fx), { webhome: 2, webdemo: 1 }, "F 저장된 값의 틀린 수·모르는 칸은 버리고 더한다");
    putSetting(fx, KEY, JSON.stringify({ websettle: 4 }));
    await beacon(fx, "websettle");
    eq(stat(fx), { websettle: 5 }, "F 글(JSON)로 저장된 값도 읽어 더한다");
    // 실패
    const kept = show(stat(fx));
    const readFail = await captureWarn(() => withDb(() => beacon(fx, "webhome"), ({ url, method }) => (method === "GET" && decodeURIComponent(url.search).includes("invite_clicks") ? failure(503) : null)));
    ok(readFail.result.result.status === 204 && !readFail.result.log.some((row) => row.method === "POST") && show(stat(fx)) === kept, "F 그날 줄을 읽지 못하면 쓰지 않는다(0 부터 다시 세어 덮지 않게)");
    ok(readFail.lines.some((line) => line.includes('"event":"invite_clicks_failed"') && line.includes('"mark":"webhome"')), "F 읽기 실패는 로그 한 줄");
    for (const body of ["null", "{}"]) { // 오류는 아닌데 줄 목록이 아닌 답
      const odd = await captureWarn(() => withDb(() => beacon(fx, "webhome"), ({ url, method }) => (method === "GET" && decodeURIComponent(url.search).includes("invite_clicks") ? new Response(body, { status: 200, headers: { "content-type": "application/json" } }) : null)));
      ok(odd.result.result.status === 204 && !odd.result.log.some((row) => row.method === "POST") && show(stat(fx)) === kept, `F 읽은 답이 줄 목록이 아니면(${body}) 쓰지 않는다`);
    }
    fx.db.__fail_next_settings_write = true;
    const writeFail = await captureWarn(() => beacon(fx, "webhome"));
    ok(writeFail.result.status === 204 && fx.db.__fail_next_settings_write === false && writeFail.lines.some((line) => line.includes('"event":"invite_clicks_failed"')), "F 쓰기 실패에도 답은 204, 로그 한 줄");
    clear(fx);
    for (const path of Object.keys(PAGES)) { const got = await withDb(() => open(fx, path)); ok(!got.log.some((row) => `${row.decoded}${row.body}`.includes("invite_clicks")), `F ${path} 를 여는 것만으로는 세지 않는다`); }
    eq(clickRows(fx).length, 0, "F GET 뒤에 그날 줄이 생기지 않았다");
  });

  await section("G 정산 글", async () => {
    const S = "/settlement-summary?household_id=house-home&month=2026-07";
    for (const [label, path] of [["동일", S], ["비율", `${S}&mode=ratio&weight_user-bin=0.6&weight_user-wifi=0.4`], ["인원수", `${S}&mode=headcount&weight_user-bin=2`], ["품목별", `${S}&mode=item`], ["기록 없는 달", "/settlement-summary?household_id=house-home&month=2026-11"]]) {
      const got = await page(fx, path);
      const box = between(got.html, '<div class="copy" id="settlementCopy">', "</div>");
      ok(got.status === 200 && box.endsWith(`<br/><br/>${SIGNATURE}`) && count(box, SIGNATURE) === 1 && box.length > SIGNATURE.length + 40, `G 웹 정산(${label})의 공유 문구 맨 끝 한 줄: ${show(box.slice(-80))}`);
      eq(count(got.html, SIGNATURE), 1, `G 웹 정산(${label}): 그 줄은 화면에 그 칸 한 곳뿐이다`);
      ok(got.html.includes("getElementById('settlementCopy')") && got.html.includes("var text=box.innerText"), `G 웹 정산(${label}): 복사 단추는 보이는 그 칸의 글을 그대로 복사한다`);
    }
    putSetting(fx, "treasurer_v229157:house-home", { v: 1, on: true, source: "admin", by: "admin", at: "2026-11-19T00:00:00.000Z" });
    fx.db.users.push({ ...fx.db.users.find((row) => row.id === "user-wifi"), id: "user-view192", display_name: "보기만", kakao_user_key: "v192-view" });
    fx.db.household_members.push({ household_id: "house-home", user_id: "user-view192", role: "viewer", created_at: "2026-07-04T00:00:00.000Z" });
    const viewer = await fx.cookieFor("user-view192");
    const T = "/settlement-summary/treasurer?household_id=house-home&month=2026-07&unit=";
    for (const [label, path, head] of [["달", `${T}month`, "총무 정산 · 2026-07<br/>"], ["기간", `${T}period&start=2026-07-01&end=2026-07-08`, "총무 정산 · 2026-07-01~2026-07-08<br/>"], ["행사", `${T}event&event=${encodeURIComponent("캠핑")}&start=2026-07-01&end=2026-07-20`, "총무 정산 · 캠핑 (2026-07-01~2026-07-20)<br/>"]]) for (const [who, cookie] of [["쓰는 사람", fx.cookie], ["보기 전용", viewer]]) {
      const treasurer = await open(fx, path, { cookie });
      const box = between(treasurer.html, '<div class="copy" id="treasurerCopy">', "</div>");
      ok(treasurer.status === 200 && box.includes(head) && box.endsWith(`<br/><br/>${SIGNATURE}`) && !box.endsWith(`<br/><br/><br/>${SIGNATURE}`) && count(treasurer.html, SIGNATURE) === 1, `G 총무 정산(${label} · ${who})의 공유 문구 맨 끝 한 줄: ${treasurer.status} · ${show(box.slice(-90))}`);
      ok(treasurer.html.includes("box=document.getElementById('treasurerCopy')") && treasurer.html.includes("var text=box.innerText"), `G 총무 정산(${label} · ${who}): 복사 단추는 보이는 그 칸의 글을 그대로 복사한다`);
    }
    const seen = await open(fx, S, { cookie: viewer });
    ok(seen.status === 200 && between(seen.html, '<div class="copy" id="settlementCopy">', "</div>").endsWith(`<br/><br/>${SIGNATURE}`), "G 웹 정산을 보기 전용으로 열어도 같다");
    // 새지 않는 곳: 카카오톡 정산 답(완료로 저장하기 전 — 보낼 돈을 셈한 답), 완료 이력(저장 값·화면), 내려받는 표
    putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
    fx.env.KAKAO_SKILL_SECRET = "validate-v229192-room-door-secret";
    const key = fx.db.users.find((row) => row.id === "user-bin").kakao_user_key;
    const reply = await app.fetch(new Request(`${BASE}/skill`, { method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": fx.env.KAKAO_SKILL_SECRET }, body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest: { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance: "2026년 7월 정산", lang: "ko", user: { id: key, type: "botUserKey", properties: { botUserKey: key } } }, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }) }), fx.env, { waitUntil() {}, passThroughOnException() {} });
    const said = await reply.text();
    ok(reply.status === 200 && said.includes("이렇게 보내면 돼요") && said.includes("23,700원") && !said.includes(SIGNATURE), `G 카카오톡 정산 답에는 그 줄이 없다: ${show(said.slice(0, 300))}`);
    const saved = await post(fx, "/my/settlement/save", { household_id: "house-home", month: "2026-07", mode: "equal", confirmed: "yes", note: "" });
    const history = show2(settingValue(fx, "settlement_history:house-home"));
    ok(saved.location.includes("msg=settlement_completed") && history.includes("2026-07") && !history.includes("malhaebook"), `G 정산 완료 이력에는 그 줄이 없다: ${saved.location.slice(-60)} · ${history.slice(0, 120)}`);
    const again = await page(fx, S), listed = between(again.html, "정산 완료·이력</h2>", "</section>");
    ok(again.status === 200 && listed.includes("2026-07") && !listed.includes("malhaebook"), `G 정산 화면의 완료 이력에도 그 줄이 없다: ${show(listed.slice(0, 160))}`);
    const csv = await page(fx, "/my/backup.csv?household_id=house-home&month=2026-07");
    ok(csv.status === 200 && csv.html.includes("28600") && !csv.html.includes("malhaebook"), "G 내려받는 표에는 그 줄이 없다");
    // 다른 복사 글·카카오톡 답에는 붙이지 않는다: 그 상수를 쓰는 원본은 정의와 두 정산 화면뿐이고, 글자를 따로 적은 곳도 없다.
    const walk = (dir) => readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(`${dir}/${entry.name}`) : entry.name.endsWith(".js") ? [`${dir}/${entry.name}`] : []));
    const files = walk("src/modules").filter((file) => !file.endsWith("historical-runtime-assets.js")).sort();
    eq(files.filter((file) => read(`../${file}`).includes("SETTLEMENT_COPY_SIGNATURE_V229192")), ["src/modules/features/settlement-ops-pages.js", "src/modules/features/treasurer-settlement-v229157.js", "src/modules/public/site-config.js"], "G 그 한 줄을 쓰는 곳은 웹 정산과 총무 정산뿐이다");
    // 업데이트 소식처럼 그 줄을 따옴표(‘…’)로 말하는 글은 뺀다.
    eq(files.filter((file) => read(`../${file}`).split(`‘${SIGNATURE}’`).join("").includes(SIGNATURE)), ["src/modules/public/site-config.js"], "G 그 글자를 적은 원본은 한 곳뿐이다");
    eq(files.filter((file) => read(`../${file}`).includes("invite_clicks")), ["src/modules/public/invite-clicks-v229192.js"], "F 집계 키는 한 모듈만 다룬다");
  });

  await section("H 쿠키 안내", async () => {
    const cookies = (await open(fx, "/cookies")).html;
    const body = plain(between(cookies, "<h2>방문 측정</h2>", "</section>"));
    ok(body.includes("공개 화면의 [단톡방에 초대하기] 단추는 어느 화면의 단추를 눌렀는지와 누른 횟수를 날짜별 합계로 셉니다. 한 화면에서 거듭 누르면 한 번으로 셉니다. 누른 사람을 알아볼 수 있는 정보나 IP 주소는 이 합계에 적지 않으며, 이 집계를 위해 쿠키를 만들지 않습니다."), `H 방문 측정 절의 문단: ${show(body.slice(-160))}`);
    ok(body.includes("Cloudflare Web Analytics로 화면별 방문 수"), "H 앞 문단은 그대로 있다");
    eq(modified(cookies), GUIDE_DATE, "H 쿠키 안내의 수정일");
    eq([modified((await open(fx, "/privacy")).html), modified((await open(fx, "/terms")).html)], ["2026-12-16", "2026-11-13"], "H 방침·약관의 수정일은 그대로다");
    const added = [plain(LEAD_HTML), plain(between(html["/demo"], '<section class="pubDoorEnd', "</section>")), plain(between(html["/kakao-guide"], "<h2>단톡방에 말해가계부를 넣는 두 가지 길</h2>", "</section>")), body, SIGNATURE, plain(between(html["/"], '<div class="pubHeroActions pubDoorPhone">', "</div>"))];
    eq(added[0], LEAD, "H 한 줄의 글");
    for (const path of ["/", "/demo"]) ok(html[path].includes(".pubDoorLead b{color:#172033}@media(min-width:300px){.pubDoorLead b{white-space:nowrap}}"), `H ${path}: 크게 확대해 폭이 300px 보다 좁아지면 굵은 예문도 줄을 바꾼다(글이 잘리지 않게)`);
    ok(added.every((text) => text.length > 10 && !/무료|평생|언제까지나|공짜/.test(text)), "H 이 판이 더한 글에 ‘무료’·앞날 약속이 없다");
  });
}));

function modified(html) { return (html.match(/수정 <time datetime="(\d{4}-\d{2}-\d{2})">/) || ["", ""])[1]; }

if (failures.length) {
  console.error(`FAIL: V22.9.192 단톡방으로 가는 문 — ${failures.length} of ${checks} checks`);
  for (const line of failures) console.error(` - ${line}`);
  process.exitCode = 1;
} else console.log(`PASS: V22.9.192 단톡방으로 가는 문 — 휴대폰 폭의 첫 단추·/demo 단추와 띠·단톡방에 넣는 두 가지 길·초대 단추를 누른 수·정산 글 끝 한 줄·쿠키 안내 (${checks} checks)`);
