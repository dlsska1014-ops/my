// V22.8.96 — 홈 탭 정지점을 **세는 법**과 그 수를 고정한다.
//
// 지시서 PR6 의 통과 조건은 "홈 탭 정지점 54 → 30 이하(달력은 1개)"였고, 지금까지
// 이 숫자는 아무도 재지 않았다. 재지 않는 목표는 지킬 수 없다. 그래서 세는 법부터
// 코드로 고정한다.
//
// 세는 법이 이 파일의 절반이다. 흔한 오답 셋:
//   1) 닫힌 <details> 안의 요소를 센다 — 접어 둔 것은 탭 순서에 들어가지 않는다.
//      이걸 무시하면 실제 56 인 화면이 104 로 나온다(실제로 그렇게 나왔다).
//   2) type="hidden" 인풋과 disabled·tabindex="-1" 을 센다 — 전부 정지점이 아니다.
//   3) 한 HTML 을 그대로 센다 — /app 은 데스크톱과 모바일에 **바이트 동일한 HTML**
//      을 보내고, 어느 내비가 살아 있는지는 CSS 가 정한다. 그래서 총합이 아니라
//      화면 폭별로 따로 세야 뜻이 있다. 지시서의 "54"는 모바일 기준 숫자다.
//
// 그리고 이 파일은 **양쪽을 다 지킨다.** 정지점을 줄이라는 요구와, M4 가 1단에
// 두라고 정한 입력 요소들은 서로 반대 방향으로 당긴다. 숫자를 맞추려고 빠른 입력을
// 접어 버리는 "개선"이 들어오면 여기서 실패한다.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const eq = (actual, expected, message) => { assert.equal(actual, expected, message); checks += 1; };
const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const ORIGIN = "https://malhaebook.com";

function countTabStops(html) {
  const tokens = [...html.matchAll(/<(\/?)(details|summary|a|button|input|select|textarea)((?:\s[^>]*)?)>/g)];
  let depth = 0;      // 열린 <details> 중첩 깊이
  let closedAt = -1;  // 닫힌 <details> 가 시작된 깊이 (-1 이면 열린 곳에 있다)
  const stops = [];
  for (const match of tokens) {
    const [, slash, tag, attrs = ""] = match;
    if (tag === "details") {
      if (slash) { depth -= 1; if (closedAt > depth) closedAt = -1; continue; }
      depth += 1;
      if (closedAt === -1 && !/\sopen(\s|=|$)/.test(attrs)) closedAt = depth;
      continue;
    }
    if (slash) continue;
    // 닫힌 details 안에서는 그 details 의 summary 하나만 정지점이다.
    if (closedAt !== -1 && !(tag === "summary" && depth === closedAt)) continue;
    if (/\stabindex="-1"/.test(attrs)) continue;
    if (/\sdisabled(\s|=|>|$)/.test(attrs)) continue;
    if (tag === "a" && !/\shref=/.test(attrs)) continue;
    if (tag === "input" && /type="hidden"/.test(attrs)) continue;
    stops.push({ tag, attrs });
  }
  return stops;
}

// ---------------------------------------------------------------------------
// 세는 법이 결함을 잡는지 먼저 확인한다(11장: "검사가 결함을 잡는지 먼저 확인한 뒤
// 신뢰합니다"). 이 자체 점검이 없으면 counter 가 조용히 0을 세도 알 수 없다.
// ---------------------------------------------------------------------------
eq(countTabStops('<a href="/x">x</a>').length, 1, "링크를 센다");
eq(countTabStops("<a>앵커 아님</a>").length, 0, "href 없는 <a> 는 세지 않는다");
eq(countTabStops('<input type="hidden" name="x"/>').length, 0, "히든 인풋은 세지 않는다");
eq(countTabStops('<button disabled>x</button>').length, 0, "비활성 버튼은 세지 않는다");
eq(countTabStops('<a href="/x" tabindex="-1">x</a>').length, 0, "tabindex=-1 은 세지 않는다");
eq(countTabStops('<details><summary>s</summary><a href="/a">a</a><a href="/b">b</a></details>').length, 1, "닫힌 접기 안은 summary 하나만 센다");
eq(countTabStops('<details open><summary>s</summary><a href="/a">a</a><a href="/b">b</a></details>').length, 3, "열린 접기 안은 전부 센다");
eq(countTabStops('<details><summary>s</summary><details open><summary>t</summary><a href="/a">a</a></details></details>').length, 1, "닫힌 접기 안의 열린 접기도 세지 않는다");
eq(countTabStops('<details open><summary>s</summary><details><summary>t</summary><a href="/a">a</a></details></details>').length, 2, "열린 접기 안의 닫힌 접기는 summary 만 센다");

// V22.9.150 홈 개편: 시계를 2026-07-15(수요일) 정오 KST 로 고정한다(서버의 검증 전용 고정 시계). 새 홈은 이번 달 화면에만 서는 카드가 정지점을 더한다
// (‘하루 금액 계산’ 접기, 이번 주의 ‘달력’ 링크, 앞으로 나갈 돈의 ‘정기 수입·지출’ 링크). 예전처럼 벽시계에 맡기면 이 검사의 달(2026-07)은 늘 지난달 화면이라
// 그 정지점을 재지 못하고, 벽시계의 달로 따로 뜨던 ‘이번 달’ 화면은 달마다 다른 화면이었다. 이제 한 화면(이번 달 홈)에서 천장과 이번 주 일곱 칸을 함께 잰다.
// 수요일인 까닭: 월·화요일에만 서는 ‘지난주 한 장’(‘요약 복사’ 단추 하나)과 달 초 7일까지의 챌린지(링크 하나)가 없는 평소 날이다.
const previousFixedNow = globalThis.__AB_QA_FIXED_NOW_MS;
globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-07-15T12:00:00+09:00");

const fixture = await createV2265QaFixture();
try {
  const response = await app.fetch(new Request(`${ORIGIN}/app?month=2026-07&household_id=house-home`, { headers: { cookie: fixture.cookie, "user-agent": "Mozilla/5.0" } }), fixture.env, {});
  eq(response.status, 200, "홈이 렌더된다");
  const html = await response.text();
  eq(html.includes('class="appMonthAway"'), false, "잰 홈이 이번 달이다(다른 달 보기 띠 없음)");

  // 화면 폭별로 살아 있는 내비가 다르다. 숨은 쪽은 탭 순서에서도 빠진다.
  const slice = (start, end) => countTabStops(html.slice(start, end)).length;
  const sidebar = slice(html.indexOf('<aside id="abDesktopSidebar"'), html.indexOf("</aside>"));
  const mobileTopStart = html.indexOf('<div class="abNavMobileTop"');
  const bottomStart = html.indexOf('<nav class="abNavBottom"');
  const mobileTop = slice(mobileTopStart, bottomStart);
  const bottomNav = slice(bottomStart, html.indexOf("</nav>", bottomStart));
  const total = countTabStops(html).length;
  const desktop = total - mobileTop - bottomNav;
  const mobile = total - sidebar;

  ok(sidebar > 0 && mobileTop > 0 && bottomNav > 0, `양쪽 내비가 모두 HTML 에 있다 (사이드바 ${sidebar} · 상단 ${mobileTop} · 하단 ${bottomNav})`);

  // 지금 값을 천장으로 고정한다. 늘어나면 실패한다 — 이 숫자가 조용히 되돌아가는
  // 것을 막는 것이 이 검사의 목적이다.
  // V22.9.83: 사이드바 묶음을 접지 않아(한 묶음만 열려 메뉴가 숨던 것) 데스크톱 정지점이 6개 늘었다(56→62·49→55).
  // 사이드바 달력과 하단 "전체" 탭이 빠져 모바일은 3개 줄었다(42→39). 본문 건너뛰기 링크가 첫 정지점이라 키보드로는 한 번에 본문으로 간다.
  // V22.9.86 T-14(디자인 작업 지시서 3단계): 예산 카드 아래 "한 줄로 기록하기" 입력 바(링크 하나)가 생겨 세 값이 1씩 늘었다(62→63·55→56·39→40).
  // 이 셈은 서버 HTML 그대로다. 실제 모바일에서는 JS 가 본문의 빠른 입력 칸(#add, 정지점 십여 개)을 숨기고 같은 폼을 시트로만 열며,
  // 900px 이상에서는 입력 바가 숨는다(CSS) — 화면에서 키보드로 지나는 정지점은 오히려 준다.
  // V22.9.97 후원 진입점(사용자 2026-11-02 "후원 페이지가 보이지 않아"): 홈 탭 맨 아래 ‘후원하기’ 한 줄(모든 폭)과 사이드바 아래 ‘후원하기’(데스크톱 사이드바·
  // 휴대폰 서랍) 링크가 하나씩 생겨 전체 63→65·데스크톱 56→58, 모바일(사이드바 제외)은 홈 줄만 늘어 40→41.
  // V22.9.150 홈 개편: 재는 화면이 이번 달 홈(고정 시계)이 되고 본문이 바뀌어 천장을 실측으로 다시 고정한다(65→63·58→56·41→39). 예전 천장은 V22.9.137 홈
  // 단순화가 줄인 값을 담지 않아 옛 홈 실측(같은 화면 61·54·37)보다 넉넉했다. 새 홈은 옛 홈보다 둘 많다 — 이번 주의 ‘달력’ 과 어디에 썼나의 ‘소비 분석’ 링크
  // (앞으로 나갈 돈의 ‘정기 수입·지출’ 은 옛 정기 카드 링크의 자리다). 본문의 정지점 29개: ‘하루 금액 계산’ 접기 1 · 한 줄로 기록하기 1 · ‘달력’ 1 ·
  // ‘정기 수입·지출’ 1 · 최근 내역 7(캘린더·필터 접기·행 다섯) · ‘소비 분석’ 1 · 요약 카드 2(홈 구성·리포트 보기) · 바로가기 접기 1 · 소비 흐름 접기 1 ·
  // 빠른 입력 12 · 후원하기 1.
  ok(total <= 63, `가벼운 픽스처의 전체 정지점이 63개 이하다 (${total})`);
  ok(desktop <= 56, `가벼운 픽스처의 데스크톱 정지점이 56개 이하다 (${desktop})`);
  ok(mobile <= 39, `가벼운 픽스처의 모바일 정지점이 39개 이하다 (${mobile})`);

  // -------------------------------------------------------------------------
  // 실사용 부하에서 다시 잰다 — 여기가 진짜 천장이다
  // -------------------------------------------------------------------------
  // V22.8.99: 처음에는 기본 픽스처(기록 5건)로만 쟀다. 그런데 정지점이 가장 많아지는
  // 곳은 최근 내역이고, 그 목록은 기록이 많을수록 길어진다(행마다 수정 접기 하나).
  // 기록 5건짜리 화면을 재고 "42개"라고 못 박으면, 정작 사람들이 쓰는 화면은
  // 재지 않은 채로 남는다 — 세는 법을 고쳐 놓고 쉬운 경우만 잰 셈이었다.
  // 성능 예산과 같은 200행 부하에서 다시 재고, 그 값을 천장으로 삼는다.
  const heavy = await createV2265QaFixture();
  let heavyHtml = "";
  try {
    const categories = ["식비", "교통", "쇼핑"];
    const payments = ["국민카드", "현금"];
    for (let index = 0; index < 200; index += 1) {
      const day = String((index % 28) + 1).padStart(2, "0");
      heavy.db.transactions.push({
        id: `stop-${index}`, household_id: "house-home", user_id: "user-bin",
        transaction_date: `2026-07-${day}`, type: index % 9 === 0 ? "income" : "expense",
        amount: 1000 + (index * 137) % 90000, category: categories[index % 3],
        memo: `기록 ${index}`, payment_method: payments[index % 2], source: "web",
        created_at: `2026-07-${day}T09:00:00.000Z`,
      });
    }
    const heavyResponse = await app.fetch(new Request(`${ORIGIN}/app?month=2026-07&household_id=house-home`, { headers: { cookie: heavy.cookie, "user-agent": "Mozilla/5.0" } }), heavy.env, {});
    heavyHtml = await heavyResponse.text();
  } finally {
    heavy.restore();
  }
  const heavySlice = (start, end) => countTabStops(heavyHtml.slice(start, end)).length;
  const heavySidebar = heavySlice(heavyHtml.indexOf('<aside id="abDesktopSidebar"'), heavyHtml.indexOf("</aside>"));
  const heavyMobileTopStart = heavyHtml.indexOf('<div class="abNavMobileTop"');
  const heavyBottomStart = heavyHtml.indexOf('<nav class="abNavBottom"');
  const heavyMobileTop = heavySlice(heavyMobileTopStart, heavyBottomStart);
  const heavyBottom = heavySlice(heavyBottomStart, heavyHtml.indexOf("</nav>", heavyBottomStart));
  const heavyTotal = countTabStops(heavyHtml).length;
  const heavyDesktop = heavyTotal - heavyMobileTop - heavyBottom;
  const heavyMobile = heavyTotal - heavySidebar;

  // 부하가 걸린 쪽이 실제로 더 많아야 한다. 같거나 적으면 픽스처가 부하를 만들지
  // 못한 것이고, 그러면 이 절이 아무것도 지키지 못한다.
  ok(heavyTotal > total, `부하 픽스처가 실제로 더 많은 정지점을 만든다 (${total} → ${heavyTotal})`);
  // V22.9.83: 위와 같은 까닭으로 62→68·55→61, 모바일 48→45.
  // V22.9.86 T-14: 같은 입력 바로 68→69·61→62·45→46.
  // V22.9.97 후원 진입점: 위와 같은 두 링크로 69→71·62→64·46→47.
  // V22.9.150 홈 개편: 위와 같은 까닭으로 71→68·64→61·47→44(이번 달 홈 실측 — 옛 홈의 같은 화면은 66·59·42. 최근 내역이 열 줄이라 가벼운 픽스처보다 행 다섯만큼 많다).
  ok(heavyTotal <= 68, `실사용 부하의 전체 정지점이 68개 이하다 (${heavyTotal})`);
  ok(heavyDesktop <= 61, `실사용 부하의 데스크톱 정지점이 61개 이하다 (${heavyDesktop})`);
  ok(heavyMobile <= 44, `실사용 부하의 모바일 정지점이 44개 이하다 (${heavyMobile})`);
  // 지시서의 출발점(모바일 54)보다는 부하가 걸린 쪽에서도 아래여야 한다.
  ok(heavyMobile < 54, `부하가 걸려도 모바일 정지점이 지시서 기준선 54보다 적다 (${heavyMobile})`);

  // -------------------------------------------------------------------------
  // 줄인 방법 — 3장 P3 "진입점은 접기 영역에 모음"
  // -------------------------------------------------------------------------
  ok(html.includes('<details class="homeQuickFold"><summary><b>바로가기</b>'), "바로가기는 접기 한 곳에 모인다");
  eq(/<details class="homeQuickFold" open/.test(html), false, "바로가기는 접힌 채로 시작한다");
  ok(html.includes('<details class="homeFeedFilter"'), "최근 내역의 찾기·거르기도 접힌다");
  // 접는 것은 숨기는 것이 아니다 — 열면 그대로 다 있어야 한다.
  const fold = html.slice(html.indexOf('<details class="homeQuickFold"'), html.indexOf("</details>", html.indexOf('<details class="homeQuickFold"')));
  const inside = [...fold.matchAll(/<a [^>]*href=/g)].length;
  ok(inside >= 6, `접기 안에 바로가기가 그대로 있다 (${inside}곳)`);
  // 조건이 걸려 있으면 필터는 스스로 펼쳐진다(걸어 둔 것을 숨기면 안 된다).
  const filtered = await app.fetch(new Request(`${ORIGIN}/app?month=2026-07&household_id=house-home&q=커피`, { headers: { cookie: fixture.cookie, "user-agent": "Mozilla/5.0" } }), fixture.env, {});
  const filteredHtml = await filtered.text();
  ok(filteredHtml.includes('<details class="homeFeedFilter" open>'), "필터가 걸려 있으면 접기가 펼쳐진 채로 온다");
  ok(filteredHtml.includes("적용 중"), "접힌 머리말이 필터가 걸렸다고 말한다");

  // -------------------------------------------------------------------------
  // 줄이지 **않는** 것 — M4 가 1단에 두라고 정한 것들
  // -------------------------------------------------------------------------
  // 숫자를 맞추려고 빠른 입력을 접으면 M4 위반이다. 1단은 항상 보여야 한다.
  // V22.8.99: 경계를 '<section id="budget"' 로 잡고 있었는데 그 섹션은 후처리에서
  // 걷어내져 응답에 없다. indexOf 가 -1 을 돌려주면 slice 는 "끝에서 한 글자 앞"
  // 까지를 뜻하므로, 이 조각은 사실상 문서 나머지 전체였다 — includes 검사는 그래도
  // 통과했지만 정지점 하한은 아무것도 재지 못하고 있었다. 실제로 있는 경계로 바꾼다.
  // Authenticated draft-scope attributes may follow the panel class.
  // V22.9.150 홈 개편: 빠른 입력이 본문 맨 아래로 내려가 최근 내역보다 뒤다. 끝 경계를 '<section id="feed"' 로 두면 시작보다 앞이라 구간이 빈다(위 V22.8.99 와
  // 같은 함정). 그 섹션 자신의 닫는 태그로 잡고, 그 태그가 정말 이 섹션의 것인지(안에 다른 섹션이 없는지)도 본다.
  const addStart = html.indexOf('<section id="add" class="panel"');
  const addEnd = html.indexOf("</section>", addStart);
  ok(addStart > 0 && addEnd > addStart, "빠른 입력 구간의 경계가 응답에 실제로 있다");
  const addPanel = html.slice(addStart, addEnd);
  eq((addPanel.match(/<section\b/g) || []).length, 1, "빠른 입력 구간 안에 다른 섹션이 없다(닫는 태그가 그 섹션의 것이다)");
  eq(/<details class="[^"]*"[^>]*>\s*<summary>[^<]*<\/summary>\s*<div class="smartLine"/.test(addPanel), false, "한 줄 입력을 접지 않는다");
  for (const [label, marker] of [
    ["한 줄 입력", 'id="smartInput"'],
    ["지출/수입", 'name="type" value="expense"'],
    ["금액", 'id="amountInput"'],
    ["내용", 'id="memoInput"'],
    ["분류 제안 칩", 'id="freqChips"'],
    ["자세히 접기", 'id="quickMore"'],
    ["저장", "기록 저장"],
  ]) {
    ok(addPanel.includes(marker), `M4 1단의 ${label} 이 그대로 보인다`);
  }
  // 1단이 실제로 접히지 않은 곳에 있는지 — 정지점으로 세어 확인한다.
  const addStops = countTabStops(addPanel).length;
  ok(addStops >= 10, `빠른 입력 1단이 정지점으로 살아 있다 (${addStops})`);

  // -------------------------------------------------------------------------
  // M2 블록 3 — 최근 7일 스트립은 정지점을 하나도 쓰지 않는다
  // -------------------------------------------------------------------------
  // 일곱 칸을 링크로 두면 그것만으로 정지점이 일곱 개 늘어난다. 달력에서 이미
  // 같은 실수를 했고(PR6), 그래서 이 블록은 정보 표시로만 만들었다.
  // V22.9.150 홈 개편: 옛 ‘최근 7일’ 띠(ol.homeWeek)는 없어지고 ‘이번 주’ 일곱 칸(월~일, ol.hv2Days)이 그 자리다. 일곱 칸 전체가 그림 하나(role="img")라
  // 칸에는 정지점이 없고, 달력으로 가는 길은 칸 밖의 링크 하나다. 시계가 고정이라 위에서 뜬 홈이 곧 이번 달 화면이다(예전에는 벽시계의 달로 따로 떴다).
  const thisMonthHtml = html;
  const stripStart = thisMonthHtml.indexOf('<ol class="hv2Days"');
  ok(stripStart > 0, "이번 달 홈에 이번 주 일곱 칸이 있다");
  const strip = thisMonthHtml.slice(stripStart, thisMonthHtml.indexOf("</ol>", stripStart));
  eq(countTabStops(strip).length, 0, "일곱 칸은 탭 정지점을 쓰지 않는다");
  eq((strip.match(/<li/g) || []).length, 7, "칸은 일곱 개다");
  eq((strip.match(/aria-current="date"/g) || []).length, 1, "오늘이 한 칸만 표시된다");
  eq(thisMonthHtml.includes('<ol class="homeWeek"'), false, "옛 최근 7일 띠는 없다(이번 주 일곱 칸이 대신한다)");
  const weekCard = (thisMonthHtml.match(/<section class="hv2Card hv2Week"[\s\S]*?<\/section>/) || [""])[0];
  eq(countTabStops(weekCard).length, 1, "이번 주 카드의 정지점은 달력으로 가는 링크 하나다");
  // 지난 달에는 그리지 않는다 — "이번 주"는 오늘 기준이라 지난 달에서는 뜻이 없다.
  const past = await app.fetch(new Request(`${ORIGIN}/app?month=2026-06&household_id=house-home`, { headers: { cookie: fixture.cookie, "user-agent": "Mozilla/5.0" } }), fixture.env, {});
  const pastHtml = await past.text();
  ok(past.status === 200 && pastHtml.includes('class="appMonthAway"'), "지난 달 화면을 떴다(다른 달 보기 띠가 있다)");
  eq(pastHtml.includes('<ol class="hv2Days"'), false, "지난 달 화면에는 이번 주 일곱 칸을 그리지 않는다");
  // 7.1 이 지시한 중복 제거가 되돌아가지 않았는지.
  eq(thisMonthHtml.includes('class="homeSpendHero"'), false, "'N월 지출' 카드가 다시 생기지 않았다");
  eq((thisMonthHtml.match(/<section class="hv2Card hv2Hero/g) || []).length, 1, "머리 카드(P0)는 화면에 하나다");

  // -------------------------------------------------------------------------
  // 달력은 정지점 하나 — PR6 이 정한 규칙이 되돌아가지 않았는지
  // -------------------------------------------------------------------------
  ok(source.includes('role="grid"'), "달력은 격자 하나다");
  ok(source.includes("function bindCalendarRoving("), "격자 안은 방향키로 옮긴다");
  ok(source.includes('tabindex="\' + (day === focusDay ? "0" : "-1") + \'"'), "격자 안 날짜는 하나만 정지점이다");

  // -------------------------------------------------------------------------
  // 도달성 — 접었다고 갈 수 없게 되면 안 된다
  // -------------------------------------------------------------------------
  ok(html.includes('class="abSkipLink" href="#abMainContent"'), "본문 바로가기가 남아 있다");
  for (const href of ["/budgets?", "/reserve-plans?", "/smart-tools?", "/menu?"]) {
    ok(html.includes(href), `접기 안의 ${href} 로 가는 길이 HTML 에 있다`);
  }
} finally {
  fixture.restore();
  if (previousFixedNow === undefined) delete globalThis.__AB_QA_FIXED_NOW_MS;
  else globalThis.__AB_QA_FIXED_NOW_MS = previousFixedNow;
}

console.log(`V22.8.96 홈 탭 정지점 검사 통과 (${checks} checks)`);
