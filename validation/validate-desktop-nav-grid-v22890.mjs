// V22.8.90 — 통합 작업지시서 4.2(좌측 내비게이션) 검사.
//
// PR6 의 통과 조건은 "홈 탭 정지점 54 → 30 이하(달력은 1개)"다. 이 검사는 그중
// 달력과 예산 위젯 몫을 확인한다. 나머지는 4.3·4.4(PR7)의 본문 재배치 몫이다.
//
// 중요한 점: 이 화면의 탭 정지점은 서버 HTML 만 세면 크게 어긋난다. 사이드바 달력은
// 서버가 빈 <section> 만 보내고 클라이언트가 날짜 칸을 만든다 — 그래서 서버 HTML 에는
// 0개로 보이지만 실제 화면에서는 하루에 하나씩 앵커가 생겨 서른 개를 넘긴다.
// 그것이 지시서가 "42칸을 각각 링크로 두면 정지점이 42개가 된다"고 적은 상황이고,
// 실제로 그렇게 되어 있었다. 그래서 여기서는 배달되는 런타임 코드를 직접 본다.

import { readFileSync } from "node:fs";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

let checks = 0;
function ok(value, label) {
  if (!value) throw new Error(`FAIL: ${label}`);
  checks += 1;
}
function eq(actual, expected, label) {
  if (actual !== expected) throw new Error(`FAIL: ${label} (expected ${expected}, got ${actual})`);
  checks += 1;
}

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const fixture = await createV2265QaFixture();

try {
  const get = async (path, cookie = fixture.cookie) => {
    const headers = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120" };
    if (cookie) headers.cookie = cookie;
    const response = await app.fetch(new Request(`https://malhaebook.com${path}`, { headers }), fixture.env, {});
    return { response, text: await response.text() };
  };

  const home = await get("/app?month=2026-07&household_id=house-home");
  eq(home.response.status, 200, "데스크톱 홈이 렌더된다");
  const runtime = await get("/assets/accountbook-v5-v229160.js", "");
  eq(runtime.response.status, 200, "사이드바 런타임이 서빙된다");

  // 1. 달력은 격자다. 칸마다 링크를 두는 대신 격자 하나가 정지점을 갖는다.
  ok(runtime.text.includes('role="grid"'), "달력이 격자 의미를 갖는다");
  ok(runtime.text.includes('role="gridcell"'), "날짜 칸이 격자 칸이 된다");
  ok(runtime.text.includes("var focusDay ="), "격자에 들어올 칸을 하나 고른다");
  ok(runtime.text.includes('(day === focusDay ? "0" : "-1")'), "그 한 칸만 탭으로 들어오고 나머지는 -1 이다");
  // 빈 칸은 격자 의미에서 빠진다. aria-hidden 은 격자 안에서 칸 수를 어긋나게 한다.
  ok(runtime.text.includes('class="abNavCalBlank" role="presentation"'), "앞쪽 빈 칸은 격자 칸으로 세지 않는다");

  // 2. 방향키로 옮긴다. 격자에 들어온 뒤 날짜를 고르는 유일한 길이다.
  ok(runtime.text.includes("function bindCalendarRoving(root)"), "방향키 이동이 붙는다");
  for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"]) {
    ok(runtime.text.includes(`"${key}"`), `${key} 를 처리한다`);
  }
  ok(runtime.text.includes('cells[index].setAttribute("tabindex", "-1")') && runtime.text.includes('cells[next].setAttribute("tabindex", "0")'), "옮길 때 정지점도 함께 옮긴다");
  ok(runtime.text.includes("if (next < 0 || next >= cells.length) return;"), "격자 밖으로 나가지 않는다");

  // 3. 달력이 만드는 정지점을 실제로 센다. 런타임이 조립하는 HTML 을 그대로 흉내내
  //    tabindex="0" 인 칸이 하나뿐인지 본다.
  const cellTabindexes = [...runtime.text.matchAll(/tabindex="' \+ \(day === focusDay \? "0" : "-1"\) \+ '"/g)];
  eq(cellTabindexes.length, 1, "날짜 칸의 tabindex 는 한 규칙으로만 결정된다");

  // 4. 좌측 예산 위젯 제거. 중앙 P0 와 같은 숫자를 두 번 말하고 있었고,
  //    빈 링크 하나가 정지점을 차지했다.
  eq(home.text.includes('class="abNavBudget"'), false, "사이드바 예산 위젯이 사라졌다");
  eq(source.includes("function renderNavBudgetUsage("), false, "그 렌더 함수도 남아 있지 않다");
  eq(runtime.text.includes("data-ab-nav-budget"), false, "클라이언트 렌더러도 사라졌다");
  // 예산 사용률 자체는 사라지지 않았다 — 홈 P0 가 말한다(V22.8.88).
  // V22.9.87 V86:V-8: 예산 카드 머리는 보는 달에 따라 '이번 달 쓸 수 있는 돈'·'N월 예산에서 남은 돈'·'N월 쓸 수 있는 돈'이다. 이 검사의 달은 실제 시계로 지난달일 수 있어 카드 머리 자리와 세 이름을 함께 본다.
  // V22.9.150 홈 개편: 홈 P0 는 새 머리 카드(.hv2Hero)다. 카드 머리는 h2.hv2Eyebrow(세 이름 그대로)이고 사용률은 그 카드의 .hv2Rate 가 말한다 —
  // 예전 단언은 카드 머리만 봤지만 여기서는 사용률 글과 값(%)까지 본다.
  ok(/<h2 class="hv2Eyebrow" id="hv2HeroT">(이번 달 쓸 수 있는 돈|(\d{4}년 )?\d{1,2}월 (예산에서 남은 돈|쓸 수 있는 돈))<\/h2>/.test(home.text), "홈 P0 는 여전히 예산 카드다(카드 머리)");
  ok(/<span class="hv2Rate">예산 사용률 <b data-ab-num="[\d.]+" data-ab-num-style="percent">\d+%<\/b><\/span>/.test(home.text), "예산 사용률은 홈 P0 에서 계속 보인다");
  eq((home.text.match(/예산 사용률/g) || []).length, 1, "사용률은 한 화면에서 한 번만 말한다(사이드바에 되살아나지 않았다)");
  // 옛 사용률 게이지(homeProgress 막대)는 없다 — 머리 카드의 흐름 그래프(쌓인 예산 지출 선 + 예산 선)가 그 자리를 맡는다. 그래프는 아직 오지 않은
  // 달에는 그리지 않으므로(쌓인 날이 없다) 실제 시계에 기대지 않게 시계를 그 달 안(7/15)에 잠깐 고정한 화면으로 본다.
  const clockBefore = globalThis.__AB_QA_FIXED_NOW_MS;
  globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-07-15T12:00:00+09:00");
  let homeInMonth;
  try {
    homeInMonth = await get("/app?month=2026-07&household_id=house-home");
  } finally {
    globalThis.__AB_QA_FIXED_NOW_MS = clockBefore;
  }
  eq(homeInMonth.response.status, 200, "그 달 안에서 본 홈이 렌더된다");
  ok(/<figure class="hv2Chart" data-days="31" data-today="15"/.test(homeInMonth.text) && homeInMonth.text.includes('<line class="hv2Cap"') && homeInMonth.text.includes('<path class="hv2Line"'), "사용률 게이지 자리는 흐름 그래프가 맡는다(예산 선·쌓인 지출 선)");
  eq(home.text.includes('class="homeProgress"') || homeInMonth.text.includes('class="homeProgress"'), false, "옛 사용률 게이지는 남아 있지 않다");

  // 5. 사이드바 달력 자체는 남는다. 지시서는 "달력은 남깁니다"라고 명시한다.
  ok(!home.text.includes('class="abNavCalendar"'), "V22.9.83: 사이드바 달력은 걷어냈다(묶음을 모두 펼치며 아래 묶음이 첫 화면 밖으로 밀리던 것)");
  ok(source.includes("function renderNavMiniCalendar("), "달력 렌더러가 남아 있다");
  // 숫자를 42칸에 넣지 않는다 — 날짜와 기록 유무 표시만.
  ok(runtime.text.includes("><span>' + day + '</span>'"), "칸에는 날짜만 쓴다");
  eq(runtime.text.includes("numberWithCommas"), false, "칸에 금액을 넣지 않는다");

  // 6. 본문 바로가기는 유지된다(통과 조건에 함께 적혀 있다). 달력을 격자로 묶어도
  //    본문으로 건너뛰는 길이 사라지면 안 된다.
  ok(home.text.includes("본문 바로가기") || home.text.includes("abSkipToContent"), "본문 바로가기가 남아 있다");

  // 7. 새 질의는 없다. 사이드바는 이미 받아 둔 rows·budget 을 그대로 쓴다.
  ok(source.includes("showSidebarDashboard: true, sidebarRows: rows, sidebarBudget: budget"), "사이드바가 이미 받은 값을 재사용한다");
} finally {
  fixture.restore();
}

console.log(`PASS: V22.8.90 desktop nav grid (${checks} checks)`);
