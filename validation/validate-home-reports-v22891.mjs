// V22.8.91 — 통합 작업지시서 4.3(중앙 리포트 4장) 검사.
//
// 통과 조건은 "홈이 기존 집계를 재사용(새 쿼리 0)"이다. 네 장은 전부 홈이 이미
// 계산해 둔 값으로 만든다 — 카드를 넣으려고 질의를 하나 더 던지면 홈이 느려지고
// 그 비용은 화면에 보이지 않는다. 그래서 질의 수를 직접 센다.
//
// 카드가 지켜야 하는 성질:
//   - 한 장은 한 질문에만 답한다(넷이 서로 다른 질문이어야 한다).
//   - 하단 한 줄은 숫자를 다시 적지 않고 뜻을 말한다.
//   - 링크는 카드마다 하나다.
//   - "쓰는 속도"는 이번 달 주차가 아니라 지난 4주다. 자료가 없는 주를 0원으로
//     그리면 "안 썼다"는 거짓말이 되므로 빈 자리로 둔다.

import { readFileSync } from "node:fs";

// V22.9.149: 시계를 2026-09-16 12:00 KST 로 고정한다(validate-prelaunch-cron-v229122 와 같은 가짜 시계 — 번들·픽스처를 불러오기 전에 바꿔
// 픽스처가 만드는 시각도 같은 시각이 되게). 예전에는 보는 달을 실제 UTC 날짜로, 홈은 실제 KST 날짜로 그려서 카드 대표 숫자가 날에 따라
// 생기거나 없어졌고(아래 4 의 ‘숫자가 있을 때만’ 단언) 검사 수가 40~42 로 달랐다 — 매달 1일 KST 00~09시(UTC 는 아직 지난달)에는 40 이라
// 하한(EXPECTED_MINIMUM_CHECKS)보다 적어 2026-12-01 07:51 KST 의 main CI 가 떨어졌다. 9월 16일이면 평소 날과 같은 네 장(어디에 썼나·최근 7일·
// 예산 항목·앞으로 나갈 돈)이고, 숫자가 고정이라 아래 4·5 에서 대표 숫자와 쓰는 속도를 정해 둔 값으로 본다. 7월은 픽스처의 기본 기록이 있는
// 달이라 식비가 예산을 넘어 예산 카드가 ‘homeReport isOver’ 가 되므로 고르지 않았다.
const RealDate = globalThis.Date;
const FIXED_NOW = RealDate.parse("2026-09-16T12:00:00+09:00");
class FixedDate extends RealDate {
  constructor(...args) { if (args.length === 0) super(FIXED_NOW); else super(...args); }
  static now() { return FIXED_NOW; }
}

let checks = 0;
function ok(value, label) {
  if (!value) throw new Error(`FAIL: ${label}`);
  checks += 1;
}
function eq(actual, expected, label) {
  if (actual !== expected) throw new Error(`FAIL: ${label} (expected ${expected}, got ${actual})`);
  checks += 1;
}

globalThis.Date = FixedDate;
try {
  const { default: app } = await import("../src/index.js");
  const { createV2265QaFixture } = await import("./qa-fixture.mjs");

  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const month = new Date().toISOString().slice(0, 7); // 고정 시계 = 2026-09(UTC 03:00 이라 KST 와 같은 날)
  const householdId = "house-home";

  // V22.9.137 U-13: 홈 구성을 저장하지 않은 사람의 홈은 리포트 카드 넷이 꺼진 것이 기본이다(‘이번 달 요약’ 카드 한 장이 그 자리). 이 검사가 지키는 카드 내용은
  // ‘홈 구성’ 에서 네 장을 켜 둔 가계부(픽스처 homeReports)로 본다. 기본값의 모습은 맨 아래 9 와 validate-v229137-home-simplify 가 본다.
  async function renderHome(setup = () => {}, ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120", fixtureOptions = { homeReports: true }) {
    const fixture = await createV2265QaFixture(fixtureOptions);
    setup(fixture);
    const realFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (input, init = {}) => {
      const url = new URL(typeof input === "string" ? input : input.url);
      if (url.hostname === "mock.supabase.co") calls.push(url.pathname);
      return realFetch(input, init);
    };
    try {
      const response = await app.fetch(new Request(`https://malhaebook.com/app?month=${month}&household_id=${householdId}`, { headers: { cookie: fixture.cookie, "user-agent": ua } }), fixture.env, {});
      return { status: response.status, html: await response.text(), calls: calls.slice() };
    } finally {
      globalThis.fetch = realFetch;
      fixture.restore();
    }
  }

  const seed = (fixture) => {
    fixture.db.accountbook_budgets.push({ id: "rep-total", household_id: householdId, month, category: "__total", amount: 1000000, created_at: `${month}-01T00:00:00.000Z` });
    fixture.db.accountbook_budgets.push({ id: "rep-food", household_id: householdId, month, category: "식비", amount: 200000, created_at: `${month}-01T00:00:00.000Z` });
    for (let index = 0; index < 20; index += 1) {
      fixture.db.transactions.push({ id: `rep-${index}`, household_id: householdId, user_id: "user-bin", transaction_date: `${month}-${String((index % 11) + 1).padStart(2, "0")}`, type: "expense", amount: 15000 + index * 900, category: index % 3 === 0 ? "식비" : index % 3 === 1 ? "교통" : "쇼핑", memo: `기록 ${index}`, payment_method: "현금", source: "web", created_at: `${month}-01T09:00:00.000Z` });
    }
  };

  const home = await renderHome(seed);
  eq(home.status, 200, "데스크톱 홈이 렌더된다");

  // 1. 통과 조건 — 새 질의 0.
  // V22.8.94(8.4): 10 → 11. 홈 구성이 (가계부·사용자) 설정 한 줄을 더 읽는다.
  // PR4·PR7 이 지키던 것은 "화면을 더하려고 자료를 다시 받지 않는다"였고 그건 그대로다
  // — 거래·예산·가계부 조회는 한 번도 늘지 않았다. 늘어난 하나가 정확히 그 설정 한
  // 줄인지는 validate-home-layout-v22894.mjs 가 키까지 보고 확인한다.
  // V22.9.16: 11회 → 9회 이하(가계부 행 포함 조회 · 홈 구성 설정 묶음). 첫 요청 기준 상한이다.
  // V22.9.78(V76 W-5): 이번 달 홈은 ‘앞으로 나갈 돈’의 고정지출 규칙 조회 1회가 더해져 9회로 이 상한에 닿았다(리포트 네 장은 여전히 새 질의 0).
  // 홈에서 더 읽을 것이 생기면 조회를 합치거나 상한을 다시 정한다.
  ok(home.calls.length <= 9, `홈의 DB 질의 수가 늘지 않는다 (${home.calls.length}회, 상한 9회)`);
  ok(source.includes("renderHomeReportCards({ month, householdId, rows, stats, budgetAlerts: budget.categoryAlerts"), "리포트가 이미 받아 둔 값만 넘겨받는다");
  eq(source.includes("await fetchAdminRowsRange(env, { householdId, start: weekStart"), false, "리포트를 위해 새 조회를 덧붙이지 않았다");

  // 2. 네 장이 있고, 서로 다른 질문에 답한다.
  // V22.9.150 홈 개편: 네 질문 가운데 둘은 새 홈 카드가 답한다 — ‘어디에 썼나’ 는 .hv2Cats(그 달에 지출이 있을 때), ‘앞으로 나갈 돈’ 은 .hv2Up(이번 달에 남은
  // 정기 지출이 있을 때). 새 홈 카드가 선 화면에서는 켜 둔 리포트 묶음에서 그 두 장이 빠진다(한 화면에 같은 합계가 둘이 되지 않게). 그래서 이 화면의 네 장은
  // 리포트 묶음의 두 장(최근 7일·예산 항목)과 새 홈 카드 두 장이다. 아래 3·4 의 성질(링크 하나·같은 숫자를 다시 적지 않기)도 네 장 모두에서 본다.
  const section = (home.html.match(/<section class="homeReports"[\s\S]*?<\/section>/) || [""])[0];
  ok(section.length > 0, "리포트 섹션이 렌더된다");
  const cards = [...section.matchAll(/<article class="homeReport">([\s\S]*?)<\/article>/g)].map((m) => m[1]);
  eq(cards.length, 2, `리포트 묶음은 새 홈 카드가 대신하지 않는 두 장이다 (${cards.length})`);
  const paceName = (name) => (/^(?:최근 7일|마지막 7일|이번 달)$/.test(name) ? "최근 7일" : name); // V22.9.89 U-11: 카드 머리 = 기간 이름(보는 달에 따라 다름)
  const questions = cards.map((card) => paceName((card.match(/<span>([^<]*)<\/span>/) || [])[1] || ""));
  eq(questions.join(","), "최근 7일,예산 항목", `리포트 묶음의 두 질문이 지시서의 순서대로다 (${questions.join(", ")})`);
  const catsOf = (html) => (html.match(/<section class="hv2Card hv2Cats"[\s\S]*?<\/section>/) || [""])[0];
  const upOf = (html) => (html.match(/<section class="hv2Card hv2Up"[\s\S]*?<\/section>/) || [""])[0];
  const catsCard = catsOf(home.html);
  const upCard = upOf(home.html);
  ok(catsCard.length > 0 && upCard.length > 0, "새 홈 카드 둘(어디에 썼나·앞으로 나갈 돈)이 렌더된다");
  const titleOf = (card) => ((card.match(/<h2 id="[^"]*">([^<]*)<\/h2>/) || [])[1] || "").replace(/^이번 달 /, "");
  const allQuestions = [titleOf(catsCard), ...questions, titleOf(upCard)];
  eq(allQuestions.slice().sort().join(","), ["어디에 썼나", "최근 7일", "예산 항목", "앞으로 나갈 돈"].sort().join(","), `화면의 네 질문이 지시서의 넷과 같다 (${allQuestions.join(", ")})`);
  eq(new Set(allQuestions).size, 4, "네 질문이 서로 다르다");
  // 같은 질문에 두 번 답하지 않는다 — 새 홈 카드가 선 화면의 리포트 묶음·요약 카드에는 그 이름의 칸이 없다.
  eq(home.html.split("<span>어디에 썼나</span>").length - 1 + (home.html.split("<span>앞으로 나갈 돈</span>").length - 1) + (home.html.split("<dt>앞으로 나갈 돈</dt>").length - 1), 0, "새 홈 카드가 답하는 질문을 다른 카드가 다시 답하지 않는다");

  // 3. 카드마다 링크는 하나. 둘 이상이면 어디로 가는 카드인지 흐려진다.
  for (const [index, card] of cards.entries()) {
    const links = (card.match(/<a\b/g) || []).length;
    eq(links, 1, `${questions[index]} 카드의 링크는 하나다 (${links})`);
  }
  for (const [name, card] of [["어디에 썼나", catsCard], ["앞으로 나갈 돈", upCard]]) {
    const links = (card.match(/<a\b/g) || []).length;
    eq(links, 1, `${name} 카드의 링크는 하나다 (${links})`);
  }
  // 기존 분석 화면으로 간다 — 같은 계산을 두 번 구현하지 않고 진입점 역할만 한다(7.4).
  // V22.9.150 홈 개편: 소비 분석으로 가는 길은 ‘어디에 썼나’ 새 홈 카드가 맡는다(분류 몫을 보여 주는 종합 리포트 보기로). 정기 화면으로 가는 길도 본다.
  ok(catsCard.includes('href="/my/analysis?month='), "소비 분석으로 가는 길이 있다");
  ok(section.includes("view=report"), "종합 리포트로 가는 길이 있다");
  ok(section.includes('href="/budgets?month='), "예산 설정으로 가는 길이 있다");
  ok(upCard.includes('href="/reserve-plans?month='), "정기 수입·지출로 가는 길이 있다");

  // 4. 하단 한 줄은 해석이다. 대표 숫자를 그대로 다시 적으면 안 된다.
  // V22.9.149: 시계와 자료가 고정이라 카드마다 대표 줄을 미리 안다 — 대표 줄이 그 값과 통째로 같고, 그 숫자가 해석 줄에는 없는지 늘 본다. 예전에는
  // 대표 줄에서 네 자리 넘는 숫자를 찾았을 때만 봐서, 숫자가 사라지면 단언이 조용히 빠졌고(검사 수만 줄었다) ‘81%’ 같은 비율은 보지 못했다.
  // 부분 일치(includes)로 보면 ‘교통 1,168,000원’·‘식비 181%’ 도 통과하므로 통째로 견준다(Codex 재검토).
  // 168,000원 = 시드의 교통 일곱 건, 47,100원 = 9/10~9/16(10·11일 두 건), 81% = 식비 161,700원 / 식비 예산 200,000원, 650,000원 = 픽스처 월세(남은 고정지출 1건).
  const representative = { "어디에 썼나": ["교통 168,000원", "168,000"], "최근 7일": ["47,100원", "47,100"], "예산 항목": ["식비 81%", "81%"], "앞으로 나갈 돈": ["650,000원", "650,000"] };
  for (const [index, card] of cards.entries()) {
    const headline = (card.match(/<b>([^<]*)<\/b>/) || [])[1] || "";
    const read = (card.match(/<small>([^<]*)<\/small>/) || [])[1] || "";
    const [expectedHeadline, number] = representative[questions[index]];
    ok(read.length > 0, `${questions[index]} 카드에 해석 줄이 있다`);
    eq(headline, expectedHeadline, `${questions[index]} 카드의 대표 줄`);
    eq(read.includes(number), false, `${questions[index]} 해석이 대표 숫자를 그대로 반복하지 않는다 (${read})`);
  }
  // V22.9.150 홈 개편: 새 홈 카드 두 장의 대표 줄도 같은 값이다(자리가 옮겨졌을 뿐 계산은 그대로). 이 두 장에는 해석 줄 대신 내역이 있으므로 ‘같은 숫자를
  // 다시 적지 않는다’ 를 그 꼴에 맞게 본다 — 어디에 썼나는 대표 금액이 카드에 한 번만 나오고 그 옆 몫(%)이 그 달 지출(요약 카드)에 대한 비율이며,
  // 앞으로 나갈 돈은 합계가 아래 항목 금액의 합이고 건수가 항목 줄 수다(합계와 내역이 따로 놀지 않는다).
  const won = (text) => Number(String(text).replace(/[^\d]/g, ""));
  const catRows = [...catsCard.matchAll(/<li[^>]*>[\s\S]*?<p class="hv2CatName"><span>([^<]*)<\/span>(?:<small>([^<]*)<\/small>)?<\/p>[\s\S]*?<b>([\d,]+원)<\/b><\/li>/g)].map((m) => ({ name: m[1], share: m[2] || "", amount: m[3] }));
  const summaryExpense = won((home.html.match(/<section class="homeSummary"[\s\S]*?<dt>지출<\/dt><dd><b data-ab-num-unit="원">([\d,]+)<\/b>/) || [])[1] || "");
  eq(`${catRows[0]?.name} ${catRows[0]?.amount}`, representative["어디에 썼나"][0], "어디에 썼나 카드의 대표 줄(가장 많이 쓴 곳)");
  eq(catsCard.split(representative["어디에 썼나"][1]).length - 1, 1, "어디에 썼나 카드가 대표 숫자를 한 번만 적는다");
  eq(catRows[0]?.share, `${Math.round((won(catRows[0]?.amount) / summaryExpense) * 100)}%`, `어디에 썼나의 몫은 그 달 지출(요약 카드 ${summaryExpense}원)에 대한 비율이다`);
  eq(catRows.reduce((sum, row) => sum + won(row.amount), 0), summaryExpense, "어디에 썼나의 분류 금액을 더하면 요약 카드의 지출이다");
  const upSum = upCard.match(/<p class="hv2UpSum"><b>([\d,]+원)<\/b> · ([\d,]+)건<\/p>/) || [];
  const upItems = [...upCard.matchAll(/<li[^>]*>[\s\S]*?<em>([\d,]+원)<\/em><\/li>/g)].map((m) => won(m[1]));
  eq(upSum[1], representative["앞으로 나갈 돈"][0], "앞으로 나갈 돈 카드의 대표 줄(합계)");
  eq(upItems.length, Number(upSum[2]), `앞으로 나갈 돈의 건수가 항목 줄 수와 같다 (${upSum[2]}건 · ${upItems.length}줄)`);
  eq(upItems.reduce((sum, value) => sum + value, 0), won(upSum[1]), "앞으로 나갈 돈의 합계가 항목 금액의 합이다");

  // 5. 쓰는 속도 — 지난 4주. 자료가 없는 주는 빈 자리로 둔다.
  // V22.9.150 홈 개편: 리포트 묶음의 첫 장이 됐다(‘어디에 썼나’ 가 새 홈 카드로 빠져서) — 자리 번호 대신 이름으로 고른다.
  const paceCard = cards[questions.indexOf("최근 7일")];
  eq((paceCard.match(/<i\b/g) || []).length, 4, "막대는 네 개다");
  ok(source.includes("if (startKey < monthStart) return { covered: false, amount: 0 };"), "달 시작보다 앞선 주는 자료 없음으로 표시한다");
  ok(source.includes('class="isBlank"'), "자료 없는 주는 0원 막대가 아니라 빈 자리다");
  // V22.9.79 V78 S-3: 오늘이 속한 달은 오늘로, 지난·과거 달은 그 달 말일로 끝나는 지난 4주를 센다(창의 기준 날짜가 paceAnchor 다).
  ok(source.includes("const end = addDays(paceAnchor, -7 * back);"), "이번 달 주차가 아니라 기준 날짜로 끝나는 지난 4주를 센다");
  // V22.9.149: 고정한 9월 16일의 지난 4주는 8/20~8/26·8/27~9/2(달 시작보다 앞서 자료 없음)와 9/3~9/9(342,300원)·9/10~9/16(47,100원)이다.
  // 화면에서 앞의 두 자리가 비고 뒤의 둘만 막대인지, 해석이 이 달 안의 두 주를 견주는지 본다(예전에는 해석 줄이 비지 않았는지만 봤다 — 위 4 와 같은 단언).
  // 막대는 높이까지 본다 — 높이 0% 막대도 ‘막대’ 로 세면 지출이 있는 주가 안 보여도 통과한다(Codex 재검토). 342,300원이 가장 커 100%, 47,100원은 14%.
  const paceKinds = [...paceCard.matchAll(/<i\b([^>]*)>/g)].map((m) => (/class="isBlank"/.test(m[1]) ? "빈 자리" : ((m[1].match(/height:\s*([\d.]+%)/) || [])[1] || "높이 없음")));
  eq(paceKinds.join(","), "빈 자리,빈 자리,100%,14%", "달 시작보다 앞선 두 주는 빈 자리이고 이 달 안의 두 주는 지출에 맞는 높이의 막대다");
  const paceRead = (paceCard.match(/<small>([^<]*)<\/small>/) || [])[1] || "";
  eq(paceRead, "직전 7일보다 ▼ 295,200원 덜 쓰는 속도입니다", "쓰는 속도가 이 달 안의 두 주(342,300원 → 47,100원)를 견준다");

  // 6. 대표 숫자는 P0 하나뿐이라는 3장 규칙을 깨지 않는다 — 리포트는 num-lg 다.
  // V22.9.150 홈 개편: P0 의 대표 숫자는 머리 카드의 큰 숫자(.hv2Big — 옛 .homeBudgetAmount)다. 새 홈 카드의 합계(.hv2UpSum)·분류 금액도 그 크기를 쓰지 않는다.
  eq((home.html.match(/<p class="hv2Big[ "]/g) || []).length, 1, "34px 대표 숫자는 여전히 화면에 하나다");
  const homeCssPath = (home.html.match(/\/assets\/home-v\d+\.css/) || [""])[0];
  const shellFixture = await createV2265QaFixture();
  try {
    const shell = await app.fetch(new Request("https://malhaebook.com/assets/accountbook-shell-v229136.css"), shellFixture.env, {});
    const css = await shell.text();
    ok(css.includes("body.abV22812Shell .homeReport>b{font-size:var(--ab12-fs-num-lg,20px)"), "리포트 숫자는 num-lg 를 쓴다");
    ok(css.includes("body.abV22812Shell .homeReportGrid{display:grid;grid-template-columns:1fr 1fr"), "데스크톱은 2×2 로 놓는다");
    // 5장 M2 의 "리포트 2칸" — 같은 마크업을 CSS 로 나눈다.
    ok(css.includes("body.abV22812Shell .homeReport:nth-child(n+3){display:none}"), "모바일은 앞의 두 장만 보여 준다");
    // 4.4: 우측 열은 1180px 이하에서 사라진다.
    ok(css.includes("@media(min-width:1181px)"), "우측 열 기준점이 1180px 다");
    const railOnly = css.slice(css.indexOf("@media(min-width:1320px)"), css.indexOf("body.abV22812Shell .abActivityHead"));
    eq(railOnly.includes(".homeReport"), false, "1320px 사용 내역 기준점은 홈 리포트에 영향을 주지 않는다");
    // V22.9.150 홈 개편: 새 홈 카드의 숫자는 새 홈 스타일시트가 정한다. 그 자산에서 대표 숫자 크기(34px 이상이 될 수 있는 글자)를 쓰는 규칙은 머리 카드의
    // 큰 숫자(.hv2Big)뿐이어야 한다 — 어디에 썼나·앞으로 나갈 돈의 숫자가 P0 와 같은 크기가 되면 3장 규칙이 깨진다.
    const homeCssResponse = await app.fetch(new Request(`https://malhaebook.com${homeCssPath || "/assets/none.css"}`), shellFixture.env, {});
    const homeCss = (await homeCssResponse.text()).replace(/\/\*[\s\S]*?\*\//g, "");
    const bigRules = [...homeCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => {
      const size = (m[2].match(/(?:^|;)\s*font-size\s*:\s*([^;]+)/) || [])[1] || "";
      return [...size.matchAll(/([\d.]+)px/g)].some((n) => Number(n[1]) >= 34);
    }).map((m) => m[1].trim());
    eq(homeCssResponse.status, 200, "새 홈 스타일시트가 서빙된다");
    ok(bigRules.length > 0 && bigRules.every((selector) => selector.split(",").every((part) => part.trim().startsWith(".hv2Big"))),
      `새 홈 스타일시트에서 대표 숫자 크기를 쓰는 것은 머리 카드의 큰 숫자뿐이다 (${bigRules.join(" | ")})`);
  } finally {
    shellFixture.restore();
  }

  // 7. 모바일에서도 같은 마크업이 온다(바이트를 두 번 싣지 않는다).
  const mobile = await renderHome(seed, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
  const mobileSection = (mobile.html.match(/<section class="homeReports"[\s\S]*?<\/section>/) || [""])[0];
  eq(mobileSection, section, "모바일과 데스크톱이 같은 리포트 마크업을 받는다");
  // V22.9.150 홈 개편: 새 홈 카드 두 장도 같은 마크업이다.
  eq(catsOf(mobile.html) + upOf(mobile.html), catsCard + upCard, "모바일과 데스크톱이 같은 새 홈 카드 마크업을 받는다");
  // 모바일은 사이드바 대시보드를 그리지 않아 한 번 덜 묻는다. 늘지만 않으면 된다.
  ok(mobile.calls.length <= home.calls.length, `모바일도 질의 수가 늘지 않는다 (${mobile.calls.length} ≤ ${home.calls.length})`);

  // 8. 기록이 없는 계정에서도 깨지지 않는다.
  const empty = await renderHome((fixture) => { fixture.db.transactions = fixture.db.transactions.filter((row) => row.household_id !== householdId); });
  eq(empty.status, 200, "기록 0건에서도 홈이 열린다");
  const emptySection = (empty.html.match(/<section class="homeReports"[\s\S]*?<\/section>/) || [""])[0];
  ok(emptySection.includes("아직 기록 없음"), "기록이 없으면 그렇게 말한다");
  eq(/NaN|Infinity|undefined/.test(emptySection), false, "빈 상태에서 계산이 깨지지 않는다");
  // V22.9.150 홈 개편: 지출이 없는 달에는 ‘어디에 썼나’ 새 홈 카드가 서지 않는다 — 그때는 리포트 묶음의 그 카드가 돌아와 ‘아직 기록 없음’ 을 말한다
  // (질문이 화면에서 사라지지 않는다). ‘앞으로 나갈 돈’ 은 남은 정기 지출(월세)이 있어 여전히 새 홈 카드다.
  const emptyQuestions = [...emptySection.matchAll(/<article class="homeReport"><div class="homeReportTop"><span>([^<]*)<\/span>/g)].map((m) => paceName(m[1]));
  eq(emptyQuestions.join(","), "어디에 썼나,최근 7일,예산 항목", `지출이 없으면 ‘어디에 썼나’ 는 리포트 묶음의 카드가 답한다 (${emptyQuestions.join(", ")})`);
  ok(catsOf(empty.html) === "" && upOf(empty.html).length > 0, "지출이 없으면 새 ‘어디에 썼나’ 카드는 없고 ‘앞으로 나갈 돈’ 카드는 있다");
  eq(/NaN|Infinity|undefined/.test(upOf(empty.html)), false, "빈 상태에서 새 홈 카드의 계산도 깨지지 않는다");

  // 9. V22.9.137 U-13: 홈 구성을 저장하지 않은 가계부는 리포트 섹션 없이 ‘이번 달 요약’ 카드 한 장이고, 질의 수는 같다(요약 카드도 새 조회 0).
  const plain = await renderHome(seed, undefined, {});
  eq(plain.status, 200, "홈 구성을 저장하지 않은 홈이 열린다");
  eq(/<section class="homeReports"/.test(plain.html), false, "홈 구성을 저장하지 않았으면 리포트 섹션이 없다");
  eq((plain.html.match(/<section class="homeSummary"/g) || []).length, 1, "그 자리에 ‘이번 달 요약’ 카드가 한 장 있다");
  ok(plain.calls.length <= home.calls.length, `요약 카드도 새 조회를 더하지 않는다 (${plain.calls.length} ≤ ${home.calls.length})`);

} finally {
  // 실패해도 Date 를 돌려 둔다(validate-prelaunch-cron-v229122 와 같은 꼴 — 하네스는 검사마다 따로 프로세스라 다른 검사에는 번지지 않는다).
  globalThis.Date = RealDate;
}
console.log(`PASS: V22.8.91 home reports (${checks} checks)`);
