// V22.8.93 — 통합 작업지시서 8.2(저장 직후 영향 피드백) + 9장(숫자 전환) 검사.
//
// 11장이 건 통과 조건은 셋이다:
//   · JS 를 끈 상태에서 모든 금액이 **완성된 글자**로 보인다
//   · 동작 줄이기를 켜면 회전 없이 최종 값
//   · 초기 HTML 증가가 라이브러리 때문이 아니다
//
// 9.3 이 이 장의 핵심이다. <number-flow> 는 JS 가 실행되기 전까지 비어 있으므로,
// 서버가 처음부터 <number-flow> 를 보내면 홈 P0 의 대표 숫자가 빈칸으로 뜬다 —
// 지금 구조에서 가장 큰 후퇴다. 그래서 서버는 완성된 글자 + data-ab-num 만 보내고,
// 스크립트는 **값이 처음 바뀌는 순간에만** 그 자리를 엘리먼트로 바꾼다.
// 이 파일은 그 계약이 지켜지는지를 렌더 결과와 소스 양쪽에서 본다.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";
import { withClock } from "./lib-audit-v22934.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const ORIGIN = "https://malhaebook.com";

// ---------------------------------------------------------------------------
// 9.4 로드 방식 — 버전 주소로 배포하고, 초기 HTML 에는 넣지 않는다
// ---------------------------------------------------------------------------
ok(source.includes('const NUMBER_FLOW_ASSET_PATH = "/assets/number-flow-v22893.mjs";'), "라이브러리를 버전 주소로 배포한다");
// CDN 을 런타임에 참조하지 않는다 — 카카오톡 인앱에서 외부 도메인이 막히는 경우가
// 있다. (영수증 OCR 의 tesseract 는 이 장 밖의 오래된 외부 의존이라 여기서 보지
// 않는다. 여기서 지키는 것은 "숫자 전환이 외부 도메인에 기대지 않는다"뿐이다.)
// (자산 본문 자체는 라이브러리 코드라 여기서 훑지 않는다. 주소를 정하는 두 자리 —
// 상수 선언과 어댑터의 import() — 만 보면 충분하다.)
const assetPathLine = (source.match(/^const NUMBER_FLOW_ASSET_PATH = .*$/m) || [""])[0];
eq(/https?:\/\//.test(assetPathLine), false, `자산 주소가 외부 도메인이 아니다 (${assetPathLine})`);
ok(assetPathLine.includes('"/assets/'), "자산은 같은 출처의 /assets 아래에 있다");
// 정적 import 로 바꾸면 이 자산이 초기 번들에 섞인다.
eq(/^import .*number-flow/m.test(source), false, "라이브러리를 정적으로 import 하지 않는다");

// ---------------------------------------------------------------------------
// 9.5 값 — 라이브러리의 기본값과 다른 것만 명시한다
// ---------------------------------------------------------------------------
const navStart = source.indexOf("function accountbookStage4NavClientMain");
const nav = source.slice(navStart, source.indexOf("\nfunction accountbookStage4NavJsAsset", navStart));
ok(nav.includes('var spin = { duration: 620, easing: "cubic-bezier(.2,.8,.2,1)" };'), "transform/spin 은 620ms · 지정 이징이다");
ok(nav.includes("flow.transformTiming = spin;") && nav.includes("flow.spinTiming = spin;"), "두 타이밍이 같은 값을 쓴다");
ok(nav.includes('flow.opacityTiming = { duration: 340, easing: "ease-out" };'), "opacityTiming 은 340ms ease-out 이다");
// 설정 시점: 업그레이드 후 · update() 전. 정의되기 전에 대입하면 죽은 속성이 된다.
ok(nav.indexOf('customElements.whenDefined("number-flow")') < nav.indexOf("flow.transformTiming"), "타이밍은 엘리먼트가 정의된 뒤에 대입한다");
ok(nav.indexOf("flow.transformTiming") < nav.indexOf("flow.update("), "타이밍은 첫 update() 전에 대입한다");
// 퍼센트는 비율을 받는다. 29 를 넘기면 Intl 이 다시 100 을 곱해 2,900% 가 된다.
ok(nav.includes('flow.format = { style: "percent" }'), "퍼센트는 Intl 의 percent 스타일로 그린다");
ok(source.includes("const budgetUsedRatio = Math.round(Math.max(0, budgetPercent || 0)) / 100;"), "서버는 퍼센트를 비율로 넘긴다");
ok(nav.includes('flow.style.lineHeight = "0.85"'), "line-height 0.85");
ok(nav.includes('flow.style.fontVariantNumeric = "tabular-nums"'), "자릿수가 늘어도 옆이 밀리지 않게 tabular-nums 를 쓴다");
// 기본값을 유지해야 하는 둘 — 건드리면 동작 줄이기가 무시되거나 중간 값이 실제 값처럼 읽힌다.
eq(/respectMotionPreference\s*=/.test(nav), false, "respectMotionPreference 를 끄지 않는다");
eq(/flow\.plugins\s*=/.test(nav), false, "plugins 를 쓰지 않는다(continuous 는 금액에서 중간 값이 실제 값처럼 읽힌다)");
eq(/flow\.trend\s*=/.test(nav), false, "trend 는 기본값(부호 따라)을 쓴다");
// 단위는 옆에 놓는 보통 글자다. numberPrefix/numberSuffix 는 숫자 데이터 안으로
// 들어가 자릿수와 함께 굴러가므로 "원"에는 쓰지 않는다.
eq(/numberSuffix|numberPrefix/.test(nav), false, "단위를 숫자 데이터 안에 넣지 않는다");
ok(nav.includes('host.setAttribute("aria-label", abFlowLabel('), "값이 바뀔 때마다 완성 문장을 다시 붙인다");
ok(nav.includes('(host.getAttribute("data-ab-num-unit") || "")'), "aria 문장에 단위까지 포함한다");
// 값이 그대로면 굴리지 않는다 — 바뀌지 않은 숫자가 구르면 거짓 신호가 된다.
ok(nav.includes("if (abNumValue(host) === Number(next)) return;"), "값이 그대로면 아무것도 하지 않는다");

// ---------------------------------------------------------------------------
// 8.2 게이지 — 숫자와 같은 620ms · 같은 이징, 동작 줄이기면 전환 없음
// ---------------------------------------------------------------------------
// V22.9.12: 속도를 눈금(--ab12-dur-gauge)에서 가져오게 바뀌었다. 지키려던 성질은
// 그대로다 — **막대와 숫자가 같은 속도로 움직인다**. 리터럴이 아니라 그 성질을 본다.
const gaugeMs = Number((source.match(/--ab12-dur-gauge:(\d+)ms/) || [])[1]);
const spinMs = Number((nav.match(/var spin = \{ duration: (\d+),/) || [])[1]);
ok(gaugeMs > 0 && spinMs > 0, `두 속도를 모두 찾았다 (게이지 ${gaugeMs}ms · 숫자 ${spinMs}ms)`);
eq(gaugeMs, spinMs, "게이지는 숫자와 같은 속도로 움직인다 — 어긋나면 같은 값을 말하는 둘이 따로 논다");
ok(source.includes("--ab12-ease-gauge:cubic-bezier(.2,.8,.2,1)") && nav.includes('easing: "cubic-bezier(.2,.8,.2,1)"'), "이징도 같다");
// V22.9.150 홈 개편: 홈은 이 예산 막대(.homeProgress)를 더 그리지 않는다 — 저장 직후 움직이는 것은 흐름 그래프의 오늘 점이고, 아래 8.2 에서 그 점이
// 같은 눈금·같은 이징으로 움직이는지 본다. 아래 넷은 1년 캐시 자산(홈 CSS·내비 JS)에 남아 있는 옛 막대의 규칙과 처리가 그대로인지를 지킨다.
ok(source.includes(".homeProgress i{display:block;height:100%;background:#FEE500;border-radius:999px;transition:width var(--ab12-dur-gauge,620ms)"), "홈 게이지가 그 눈금을 쓴다");
ok(source.includes("@media(prefers-reduced-motion:reduce){.homeProgress i{transition:none}}"), "동작 줄이기를 켜면 게이지 전환이 없다");
ok(nav.includes("function bindGaugeHandoff("), "게이지가 이전 값에서 출발하는 처리가 있다");
ok(nav.includes('bar.style.width = bar.getAttribute("data-ab-prev-used") + "%";'), "서버가 담아 준 이전 값에서 시작한다");

// ---------------------------------------------------------------------------
// 9.2 붙이지 않는 자리 — 목록·표·건수·날짜
// ---------------------------------------------------------------------------
// 거래 한 줄을 그리는 함수 안에 data-ab-num 이 들어가면 한 화면에서 30~50개가
// 한꺼번에 회전한다. 읽을 수 없고 스크롤이 걸린다.
const cards = source.slice(source.indexOf("function renderV8TxCards("), source.indexOf("function lastNDaysExpense("));
eq(cards.includes("data-ab-num"), false, "목록 안의 금액에는 붙이지 않는다");

const month = "2026-07";
const householdId = "house-home";
const fixture = await createV2265QaFixture();
try {
  const call = async (path) => {
    const response = await app.fetch(new Request(`${ORIGIN}${path}`, { headers: { cookie: fixture.cookie, "user-agent": "Mozilla/5.0" } }), fixture.env, {});
    return { status: response.status, text: await response.text(), headers: response.headers };
  };

  // -------------------------------------------------------------------------
  // 9.4 자산이 실제로 그 주소에서, 불변 캐시로, 바이트 그대로 내려온다
  // -------------------------------------------------------------------------
  const assetResponse = await app.fetch(new Request(`${ORIGIN}/assets/number-flow-v22893.mjs`), fixture.env, {});
  eq(assetResponse.status, 200, "라이브러리가 버전 주소에서 내려온다");
  const assetBytes = Buffer.from(await assetResponse.arrayBuffer());
  eq(assetResponse.headers.get("content-type"), "text/javascript; charset=utf-8", "모듈로 내려온다");
  eq(assetResponse.headers.get("cache-control"), "public, max-age=31536000, immutable", "1년 불변 캐시다");
  eq(assetResponse.headers.get("etag"), '"number-flow-v22893-mjs"', "ETag 가 주소와 맞는다");
  // 바이트 고정 — 내용이 바뀌면 주소를 함께 올려야 한다(불변 자산 규칙).
  eq(createHash("sha256").update(assetBytes).digest("hex"), "90e66faa389d74080139dbf264e87f1496138388940afab6bbef079f1a6407fd", "라이브러리 바이트가 고정돼 있다");
  eq(assetBytes.length, 23300, `번들 크기가 그대로다 (${assetBytes.length} bytes)`);
  // 원본 그대로인지 — 라이선스 표시와 커스텀 엘리먼트 등록이 살아 있어야 한다.
  const assetText = assetBytes.toString("utf8");
  ok(assetText.includes("number-flow v0.6.2") && assetText.includes("MIT"), "라이선스 표시가 남아 있다");
  ok(assetText.includes('customElements.define(n, t)'), "커스텀 엘리먼트 등록이 살아 있다");
  eq(/^import\s/m.test(assetText), false, "한 파일로 합쳐져 상대 경로 import 가 남아 있지 않다");

  // -------------------------------------------------------------------------
  // 통과 조건 1 — JS 를 끈 상태에서 모든 금액이 완성된 글자
  // -------------------------------------------------------------------------
  // 서버 응답이 곧 "JS 끈 상태"다. 여기에 빈 <number-flow> 가 하나라도 있으면
  // 그 숫자는 스크립트가 도착할 때까지 빈칸으로 보인다.
  for (const [label, path] of [
    ["홈", `/app?month=${month}&household_id=${householdId}`],
    ["소비 분석", `/my/analysis?month=${month}&household_id=${householdId}`],
    ["자산", `/budgets?month=${month}&household_id=${householdId}`],
  ]) {
    const page = await call(path);
    eq(page.status, 200, `${label} 화면이 열린다`);
    eq(page.text.includes("<number-flow"), false, `${label} 은 빈 엘리먼트를 보내지 않는다`);
    for (const match of page.text.matchAll(/<(b|span)([^>]*\bdata-ab-num=[^>]*)>([^<]*)</g)) {
      const text = match[3].trim();
      ok(text.length > 0, `${label}: data-ab-num 자리에 완성된 글자가 있다`);
      ok(/[\d,]/.test(text), `${label}: 완성된 글자가 실제 숫자다 (${text})`);
    }
  }

  // 값과 글자가 어긋나면 스크립트가 엉뚱한 값에서 출발한다.
  const home = await call(`/app?month=${month}&household_id=${householdId}`);
  const nums = [...home.text.matchAll(/<(?:b|span)[^>]*\bdata-ab-num="([^"]*)"(?:[^>]*?)>([^<]*)</g)];
  ok(nums.length >= 2, `홈 P0 의 숫자에 값이 실려 있다 (${nums.length}개)`);
  for (const [, raw, text] of nums) {
    const value = Number(raw);
    ok(isFinite(value), `data-ab-num 이 숫자다 (${raw})`);
    const shown = Number(text.replace(/[^\d]/g, ""));
    // 퍼센트는 비율로 실리므로(0.26 ↔ "26%") 100 을 곱해 견준다.
    const expected = raw.includes(".") ? Math.round(value * 100) : value;
    eq(shown, expected, `실린 값과 보이는 글자가 같다 (${raw} ↔ ${text})`);
  }
  // 9.1 이 정한 자리만 — 홈에서 세 자리를 넘기면 화면이 다시 시끄러워진다.
  ok(nums.length <= 3, `홈의 전환 대상은 9.1 이 정한 자리뿐이다 (${nums.length}개)`);

  // -------------------------------------------------------------------------
  // 통과 조건 3 — 초기 HTML 이 라이브러리 때문에 커지지 않는다
  // -------------------------------------------------------------------------
  eq(home.text.includes("number-flow"), false, "초기 HTML 은 라이브러리를 언급조차 하지 않는다");
  eq(home.text.includes("/assets/number-flow"), false, "초기 HTML 에 라이브러리 주소가 없다");
  // 어댑터도 초기 HTML 이 아니라 이미 내려가던 내비 자산 안에 있다.
  ok(source.includes('const ACCOUNTBOOK_STAGE4_NAV_JS_ASSET_PATH = "/assets/accountbook-nav-v22987.js";'), "어댑터는 이미 내려가던 자산에 실린다");
  const navAsset = await app.fetch(new Request(`${ORIGIN}/assets/accountbook-nav-v22987.js`), fixture.env, {});
  eq(navAsset.status, 200, "내비 자산이 새 주소에서 내려온다");
  ok((await navAsset.text()).includes('import("/assets/number-flow-v22893.mjs")'), "어댑터가 그 자산 안에 들어 있다");

  // -------------------------------------------------------------------------
  // 9.1 · 9.3 — 새 홈(V22.9.150)의 값이 실린 자리와 금액 가리기 표시
  // -------------------------------------------------------------------------
  // V22.9.150 홈 개편: 홈 P0 가 머리 카드(.hv2Hero)가 됐다. 값이 실린 자리는 여전히 9.1 의 셋이다 — 큰 숫자(.hv2Big b)·예산 사용률(.hv2Rate b)·
  // 속도 문장에 하루 금액이 나올 때 그 금액(형광펜 <mark> 안의 span). 위의 두 홈 읽기는 벽시계 그대로라 2026-07 이 지난달이다(문장이 없다) —
  // 이번 달 홈의 세 자리는 시계를 그 달 가운데(2026-07-15)로 고정해 본다. 큰 숫자가 표시를 다는 법(src/modules/my/mobile-home.js 의 머리 카드):
  //   <p class="hv2Big"><b data-ab-num="값" data-ab-num-unit="원" data-ab-num-label="머리 카드 제목">981,400</b><small>원</small></p>
  //   · data-ab-num = 숫자 움직임의 출발 값(보이는 글자와 같은 정수) · data-ab-num-unit="원" = 금액 가리기가 단위 없는 숫자 마디를 금액으로 찾는 표시
  //     (단위 ‘원’ 은 숫자 밖의 <small> 이라 표시가 없으면 못 찾는다)이자 숫자가 구를 때 붙는 aria 문장의 끝말 · data-ab-num-label = 그 문장의 앞말
  //     (옛 예산 카드처럼 .homeBudget 상자 안이 아니라서 어댑터가 상자의 첫 글에서 이름을 얻지 못한다 — 제목을 직접 실었다).
  //   예산이 없는 달은 같은 표시로 그 달 지출을, 예산을 못 읽은 달은 표시 없는 글 ‘확인 불가’(.hv2Big.is-text)를 보인다.
  const numsOf = (text) => [...text.matchAll(/<(?:b|span)[^>]*\bdata-ab-num="([^"]*)"(?:[^>]*?)>([^<]*)</g)];
  const wonOf = (text) => Number(String(text).replace(/[^\d]/g, ""));
  const footOf = (text, label) => wonOf((text.match(new RegExp(`<div><span>${label}</span><b[^>]*>([^<]*)</b>`)) || [])[1]);
  const bigOf = (text) => text.match(/<p class="hv2Big[^"]*"><b data-ab-num="(\d+)" data-ab-num-unit="원" data-ab-num-label="([^"]*)">([\d,]+)<\/b><small>원<\/small><\/p>/);
  const rateOf = (text) => text.match(/<span class="hv2Rate">예산 사용률 <b data-ab-num="([\d.]+)" data-ab-num-style="percent">(\d+)%<\/b><\/span>/);
  const headOf = (text) => (text.match(/<h2 class="hv2Eyebrow" id="hv2HeroT">([^<]*)<\/h2>/) || [])[1];
  const assetAt = async (text, pattern) => { const path = (text.match(pattern) || [])[1] || ""; const response = path ? await app.fetch(new Request(`${ORIGIN}${path}`), fixture.env, {}) : null; return { path, status: response ? response.status : 0, body: response ? await response.text() : "" }; };
  let homeCss = "";
  let homeScale = 0;
  await withClock("2026-07-15", async () => {
    const now = await call(`/app?month=${month}&household_id=${householdId}`);
    eq(now.status, 200, "이번 달 홈(시계 2026-07-15)이 열린다");
    const big = bigOf(now.text);
    ok(big, "큰 숫자(.hv2Big b)는 완성된 글자에 값(data-ab-num)·금액 표시(data-ab-num-unit=원)·읽기 이름(data-ab-num-label)을 달고, 단위 ‘원’ 은 숫자 밖의 보통 글자(<small>)다");
    eq(Number(big[1]), wonOf(big[3]), `큰 숫자에 실린 값과 보이는 글자가 같다 (${big[1]} ↔ ${big[3]})`);
    eq(big[2], headOf(now.text), "큰 숫자의 읽기 이름은 머리 카드 제목과 같다(숫자가 구를 때 ‘이번 달 쓸 수 있는 돈 981,400원’ 으로 읽힌다)");
    ok(nav.includes('var label = (host.getAttribute("data-ab-num-label") || "").trim();'), "어댑터는 읽기 이름(data-ab-num-label)을 상자의 첫 글보다 먼저 쓴다");
    eq(Number(big[1]), footOf(now.text, "예산") - footOf(now.text, "예산 쓴 돈"), `큰 숫자 = 밑줄의 예산 − 예산 쓴 돈 (${footOf(now.text, "예산")} − ${footOf(now.text, "예산 쓴 돈")})`);
    const rate = rateOf(now.text);
    ok(rate, "예산 사용률(.hv2Rate b)은 비율 값(data-ab-num)·percent 표시만 단다(금액이 아니라 금액 표시가 없다)");
    eq(Math.round(Number(rate[1]) * 100), Number(rate[2]), `사용률에 실린 비율과 보이는 글자가 같다 (${rate[1]} ↔ ${rate[2]}%)`);
    eq(Number(rate[2]), Math.round((footOf(now.text, "예산 쓴 돈") / footOf(now.text, "예산")) * 100), "사용률 = 예산 쓴 돈 ÷ 예산(반올림)");
    eq(numsOf(now.text).length, 2, "하루 금액을 말하지 않는 문장(‘넉넉해요’)의 홈에는 값이 실린 자리가 둘이다");
    // 금액 가리기: 숫자 마디의 금액 표시를 가림 스크립트(먼저 도는 테마 자산)가 찾고, 스크립트가 싸기 전의 첫 그림은 CSS 가 흐린다.
    const theme = await assetAt(now.text, /<script src="(\/assets\/accountbook-theme-v\d+\.js)"/);
    ok(theme.status === 200 && theme.body.includes(`closest('[data-ab-num-unit="원"]')`), `금액 가리기 스크립트(${theme.path})는 금액 표시 안의 단위 없는 숫자를 금액으로 싼다`);
    const css = await assetAt(now.text, /<link rel="stylesheet" href="(\/assets\/home-v\d+\.css)"/);
    eq(css.status, 200, `새 홈 CSS 자산(${css.path})이 내려온다`);
    homeCss = css.body;
    ok(/html\[data-ab-hide-amounts\] :is\([^)]*\.hv2Big:not\(\.is-text\)[^{]*\):not\(\[data-ab-private-ready\]\)\{filter:blur\(8px\)\}/.test(homeCss)
      && source.includes('html[data-ab-hide-amounts] [data-ab-num-unit="원"]:not([data-ab-private-ready]){filter:blur(10px)}'), "금액 가리기의 첫 그림 흐림이 큰 숫자를 덮는다(글자 ‘확인 불가’ 는 빼고)");
    const script = await assetAt(now.text, /<script src="(\/assets\/home-v\d+\.js)"/);
    homeScale = Number((script.body.match(/function y\(v\) \{ return 100 - \(\(v - vmin\) \/ span\) \* (\d+); \}/) || [])[1]);
    ok(script.status === 200 && homeScale > 0 && homeScale < 100, `새 홈 스크립트(${script.path})의 세로 눈금 식을 읽었다 (그래프 높이의 ${homeScale}%)`);

    // 속도 문장이 하루 금액을 말하는 달(분류 예산을 줄여 ‘주의’ 를 만든다): 셋째 자리가 형광펜 안에 생긴다.
    const budgets = fixture.db.accountbook_budgets.filter((row) => row.household_id === householdId && row.month === month && !String(row.category).startsWith("__"));
    const kept = budgets.map((row) => row.amount);
    budgets.forEach((row) => { row.amount = 100000; });
    const tight = await call(`/app?month=${month}&household_id=${householdId}`);
    budgets.forEach((row, index) => { row.amount = kept[index]; });
    const tightNums = numsOf(tight.text);
    eq(tightNums.length, 3, "하루 금액을 말하는 홈에는 값이 실린 자리가 셋이다(9.1 이 정한 자리뿐)");
    for (const [, raw, text] of tightNums) eq(wonOf(text), raw.includes(".") ? Math.round(Number(raw) * 100) : Number(raw), `실린 값과 보이는 글자가 같다 (${raw} ↔ ${text})`);
    const daily = tight.text.match(/<div class="hv2Say[^"]*"><p[^>]*>[^<]*<mark><span data-ab-num="(\d+)" data-ab-num-unit="원">([\d,]+)<\/span>원<\/mark>[^<]*<\/p>/);
    ok(daily && bigOf(tight.text) && rateOf(tight.text), "세 자리는 큰 숫자·예산 사용률·속도 문장의 하루 금액(형광펜 안, 단위 ‘원’ 은 숫자 밖)이다");
    const remainDays = Number((tight.text.match(/남은 예산을 오늘 포함 (\d+)일로 나누며 원 미만은 버립니다/) || [])[1]);
    eq(Number(daily[1]), Math.floor(Number(bigOf(tight.text)[1]) / remainDays), `하루 금액 = 큰 숫자 ÷ 오늘 포함 ${remainDays}일(원 미만 버림)`);
    for (const page of [now, tight]) eq(page.text.includes("<number-flow"), false, "이번 달 홈도 빈 엘리먼트를 보내지 않는다");
  });

  // -------------------------------------------------------------------------
  // 8.2 — 저장하고 돌아왔을 때만 게이지가 이전 값을 들고 온다
  // -------------------------------------------------------------------------
  // V22.9.150 홈 개편: 홈의 예산 막대가 흐름 그래프가 됐다. 저장하고 돌아오면 움직이는 것은 그래프의 오늘 점(.hv2Dot)이고, 이전 값은 막대의
  // data-ab-prev-used(너비 %) 대신 점의 --from(세로 자리 %)에 실린다 — 그래프에는 is-saved 가 붙는다. 스크립트 없이 CSS 가 --from 에서 제 자리로
  // 올린다(위 nav 자산의 bindGaugeHandoff 는 다른 화면에 남은 옛 막대용이다). 오늘 점은 이번 달을 볼 때만 움직이므로 시계를 고정한다.
  const riseRule = ".hv2Js .hv2Chart.is-saved .hv2Dot{opacity:1;animation:hv2Rise var(--ab12-dur-gauge,620ms) var(--hv-ease) .25s backwards}";
  ok(homeCss.includes(riseRule) && homeCss.includes("@keyframes hv2Rise{from{top:var(--from)}}"), "홈 그래프의 오늘 점이 그 눈금(--ab12-dur-gauge)으로, 서버가 담아 준 이전 자리(--from)에서 올라온다 — 숫자와 같은 속도다");
  ok(/\.hv2\{[^}]*--hv-ease:var\(--ab12-ease,cubic-bezier\(\.2,\.8,\.2,1\)\)/.test(homeCss) && source.includes("--ab12-ease:cubic-bezier(.2,.8,.2,1)"), "오늘 점의 이징도 숫자와 같다(cubic-bezier(.2,.8,.2,1))");
  const motionAt = homeCss.indexOf("@media (prefers-reduced-motion:no-preference){");
  let motionEnd = -1;
  for (let depth = 0, i = homeCss.indexOf("{", motionAt); motionAt >= 0 && i < homeCss.length; i += 1) {
    if (homeCss[i] === "{") depth += 1;
    else if (homeCss[i] === "}") { depth -= 1; if (depth === 0) { motionEnd = i; break; } }
  }
  const outsideMotion = motionEnd > motionAt ? homeCss.slice(0, motionAt) + homeCss.slice(motionEnd + 1) : homeCss;
  ok(motionAt >= 0 && motionEnd > motionAt && !outsideMotion.includes("hv2Rise") && !/(?:animation(?:-name)?|transition):/.test(outsideMotion), "동작 줄이기를 켜면 오늘 점은 움직이지 않는다(새 홈의 움직임은 모두 ‘동작 줄이기 없음’ 안에만 있다)");
  await withClock("2026-07-15", async () => {
    const figOf = (text) => text.match(/<figure class="(hv2Chart[^"]*)" ([^>]*)>/);
    const dotOf = (text) => text.match(/<i class="hv2Dot" style="left:([\d.]+)%;top:([\d.]+)%(?:;--from:([\d.]+)%)?"><\/i>/);
    const dataOf = (fig, name) => (fig[2].match(new RegExp(`\\bdata-${name}="([^"]*)"`)) || [])[1];
    const plain = await call(`/app?month=${month}&household_id=${householdId}`);
    eq(/data-ab-prev-used|--from:|is-saved/.test(plain.text), false, "그냥 열었을 때는 이전 값이 없다(움직일 이유가 없다)");
    const before = dotOf(plain.text);
    ok(figOf(plain.text) && figOf(plain.text)[1] === "hv2Chart" && before, "그냥 연 이번 달 홈에도 그래프와 오늘 점은 있다");
    // 방금 저장한 기록: 오늘 날짜·예산을 정한 분류(식비) 12,000원. 저장 시각이 있는 기록은 이것뿐이라 ‘가장 새 기록’ 이 이것으로 정해진다.
    const justSaved = { id: "tx-v22893-just-saved", household_id: householdId, user_id: "user-bin", transaction_date: "2026-07-15", type: "expense", amount: 12000, category: "식비", memo: "방금 점심", payment_method: "현금", source: "web", created_at: "2026-07-15T02:59:00.000Z" };
    fixture.db.transactions.push(justSaved);
    const saved = await call(`/app?month=${month}&household_id=${householdId}&msg=added`);
    eq(saved.status, 200, "저장하고 돌아온 화면이 열린다");
    const fig = figOf(saved.text);
    const dot = dotOf(saved.text);
    ok(fig && fig[1] === "hv2Chart is-saved" && dot && dot[3] !== undefined, "저장하고 돌아오면 이전 값이 실린다(그래프에 is-saved, 오늘 점에 --from)");
    ok(dot && /^\d/.test(dot[2]), "오늘 점의 실제 값이 여전히 style 로 그려진다");
    ok(Number(dot[3]) >= Number(dot[2]), `이전 값은 실제 값보다 작거나 같다 (점이 아래 ${dot[3]}% 에서 ${dot[2]}% 로 올라온다 — 세로 자리는 클수록 아래다)`);
    ok(Number(dot[3]) >= 0 && Number(dot[3]) <= 100, "이전 값이 0~100% 안에 있다");
    // 이전 값은 방금 저장한 기록을 뺀 값이어야 한다 — 새 질의 없이 계산한다(그래프가 실은 누계·눈금으로 다시 센다).
    const monthExpense = fixture.db.transactions
      .filter((t) => t.household_id === householdId && String(t.transaction_date).startsWith(month) && t.type !== "income");
    const newest = monthExpense.slice().sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))[0];
    ok(newest && newest.id === justSaved.id, "이번 달에 지출 기록이 있고, 가장 새 기록은 방금 저장한 것이다");
    const series = String(dataOf(fig, "s") || "").split(",").map(Number);
    const beforeSeries = String(dataOf(figOf(plain.text), "s") || "").split(",").map(Number);
    const todayValue = series[series.length - 1];
    eq(`${dataOf(fig, "today")}/${series.length}`, "15/15", "그래프의 누계는 1일부터 오늘(15일)까지다");
    eq(todayValue - beforeSeries[beforeSeries.length - 1], Number(newest.amount), `오늘 누계가 방금 저장한 금액만큼 늘었다 (${beforeSeries[beforeSeries.length - 1]} → ${todayValue})`);
    const spot = (value) => Math.max(0, Math.min(100, Math.round((100 - ((value - Number(dataOf(fig, "min") || 0)) / Number(dataOf(fig, "span"))) * homeScale) * 10) / 10));
    eq(Number(dot[2]), spot(todayValue), "오늘 점은 오늘 누계의 자리에 있다(스크립트의 짚기 눈금과 같은 식)");
    eq(Number(dot[3]), spot(todayValue - Number(newest.amount)), `이전 값은 방금 저장한 기록을 뺀 누계(${todayValue - Number(newest.amount)}원)의 자리다`);
    eq(Number(dot[3]), Number(before[2]), "이전 값은 저장하기 전 화면의 오늘 점 자리와 같다");
    eq(saved.text.includes("<number-flow"), false, "저장하고 돌아온 화면도 완성된 글자로 온다");
    const again = await call(`/app?month=${month}&household_id=${householdId}`);
    eq(/--from:|is-saved/.test(again.text), false, "같은 자료를 그냥 다시 열면 이전 값이 없다(저장 알림이 있을 때만 움직인다)");
    // 오늘 누계를 바꾸지 않은 저장에는 이전 값을 싣지 않는다 — 바뀌지 않은 점이 움직이면 거짓 신호다(위 ‘값이 그대로면 굴리지 않는다’ 와 같은 뜻).
    for (const [label, extra] of [["예산을 정하지 않은 분류(쇼핑)", { category: "쇼핑" }], ["오늘 뒤 날짜(7월 17일)", { transaction_date: "2026-07-17" }]]) {
      const still = { ...justSaved, id: "tx-v22893-still", amount: 7000, memo: "누계 밖", created_at: "2026-07-15T02:59:30.000Z", ...extra };
      fixture.db.transactions.push(still);
      const page = await call(`/app?month=${month}&household_id=${householdId}&msg=added`);
      fixture.db.transactions = fixture.db.transactions.filter((t) => t.id !== still.id);
      const stillSeries = String(dataOf(figOf(page.text), "s") || "").split(",").map(Number);
      ok(stillSeries[stillSeries.length - 1] === todayValue && !/--from:|is-saved/.test(page.text), `${label}로 저장한 기록은 오늘 누계를 바꾸지 않아 점이 움직이지 않는다`);
    }
    fixture.db.transactions = fixture.db.transactions.filter((t) => t.id !== justSaved.id);
  });

  // -------------------------------------------------------------------------
  // 9.2 — 첫 진입의 모든 숫자는 0 에서 올라오지 않는다
  // -------------------------------------------------------------------------
  // 서버가 완성된 글자를 보내고 스크립트가 값이 바뀔 때만 교체하므로, 첫 진입에서
  // 굴릴 이전 값 자체가 없다. 그 성질을 코드로 고정한다.
  eq(nav.includes("flow.update(0)"), false, "0 에서 올라오는 카운트업을 만들지 않는다");
  ok(nav.includes("flow.update(abNumValue(host));"), "첫 교체는 지금 화면에 있는 값에서 출발한다");
} finally {
  fixture.restore();
}

console.log(`V22.8.93 저장 직후 영향 피드백·숫자 전환 검사 통과 (${checks} checks)`);
