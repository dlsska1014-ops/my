// V22.9.76 — 정기 수입 항목을 지출처럼 안내하던 결함의 동작 검사.
//
// ── 이 파일이 왜 생겼는지 ──
// 사용자가 '수당'을 정기 수입으로 등록했는데 알림센터는 "수당 납부 4일 전 · 월 준비 300,000원"(경고 등급),
// 홈은 "수당 납부가 4일 남았습니다. 월 300,000원씩 준비하세요.", 리포트는 "30일 안에 나갈 적립 계획"에 수당을
// 적었다. V22.8.79 에서 정기 항목에 수입(type: "income")을 더할 때 정기 항목 화면과 카카오 요약만 고치고
// 나머지 화면은 지출 문구를 그대로 썼다. 기존 검사 2만여 개는 소스 문자열을 확인했을 뿐 수입 항목을 넣고
// 화면을 그려 본 적이 없어서 아무도 몰랐다.
//
// ── 어떻게 잡는가 ──
// 수입만·지출만·섞인 정기 항목으로 알림센터 JSON, 홈, 리포트, 정기 항목 화면, 카카오 답장을 실제로 만들고
// (1) 화면마다 기대 문구를 확인하고 (2) 모든 출력에서 수입 항목 이름 바로 뒤에 지출 낱말
// (납부·준비하세요·월 준비·준비 권장·나갈)이 붙는지 훑는다. 새 화면이 정기 항목을 보여 주면 (2)에 더한다.
import { counter, fixture as baseFixture, homeSummaryOf, withoutHomeSummary, withClock, page, api, skill, putSetting } from "./lib-audit-v22934.mjs";

// V22.9.137 U-13: 홈 구성을 저장하지 않은 홈은 리포트 카드가 꺼진 것이 기본이다 — 이 검사의 홈 정기·‘앞으로 나갈 돈’ 카드는 네 장을 켠 가계부로 본다.
// V22.9.150 홈 개편: 이번 달에 아직 나가지 않은 정기 지출(픽스처의 반영 대기 월세)이 있는 홈은 옛 정기 카드·리포트 카드·요약 칸 대신 새 ‘앞으로 나갈 돈’ 카드
// (.hv2Up — 합계 · 건수, 날짜순 줄, 납부·입금 일정 한 줄) 하나가 선다. 아래 장면의 홈 단언은 그 카드로 보고, 옛 카드 셋은 월세가 기록돼 남은 것이 없는 달
// (장면 1 끝)에서 그대로 본다. 새 홈 맨 위 한마디(.hv2Msg — 오늘·내일 나갈 정기 지출)도 수입 항목을 지출로 말하지 않는지 장면 4 에서 본다.
const fixture = (task, options = {}) => baseFixture(task, { homeReports: true, ...options });

const t = counter("V22.9.76 정기 수입 항목 문구·집계 검사");
const HH = "house-home";
const strip = (html) => String(html || "").replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
// V22.9.149: 아래 훑기(sweepIncomeWording)용 글은 다른 칸이 시작·끝나는 자리 — 구획(section·article·aside·header·footer·nav·main)과 접는 칸(details)의
// 여닫는 태그, 제목(h1~h6)이 시작하는 태그 — 에 끊는 표시를 둔다. 훑기는 그 안만 본다. strip 은 모든 태그를 빈칸으로 지워, 정기 화면의 접힌 일정 칸
// 머리(‘가까운 일정 · 직무수당 … +300,000원 1건’) 뒤에 칸 안 다음 구획의 제목(‘다가오는 납부·입금’)을 이어 붙여 다른 칸의 ‘납부’ 를 수입 항목 바로 뒤의
// 말로 읽었다. 문단·목록 줄·표 칸·접는 칸 머리(summary)·div·span 에서는 끊지 않는다 — 같은 카드·같은 줄·제목 뒤 설명의 말은 예전처럼 이어 본다.
// V22.9.151 \uacc4\ud68d\u00b7\ub9ac\ud3ec\ud2b8 \uac1c\ud3b8: \uc77c\uc815 \uce78 \uc548\uc758 \uc61b \uad6c\ud68d(<section class="metricGrid"> \uc9c0\ud45c \uce78 \u2014 \uadf8 \uc55e \uc81c\ubaa9 h2 \ub3c4 \uc5c6\uc5b4\uc84c\ub2e4)\uc774 \uc694\uc57d \uc904 dl.rs2Sum \uc73c\ub85c \ubc14\ub00c\uc5b4, \uc811\ud78c \uc77c\uc815 \uce78 \uba38\ub9ac
// (\u2018\uac00\uae4c\uc6b4 \uc77c\uc815 \u00b7 \uc9c1\ubb34\uc218\ub2f9 \u2026 +300,000\uc6d0 1\uac74\u2019) \ub4a4\uc5d0 \uadf8 \uc904 \uccab \uce78\uc758 \uc774\ub984(\u2018\uc774\ubc88 \ub2ec \ub0a9\ubd80 \uc77c\uc815\u2019)\uc774 \uc774\uc5b4 \ubd99\uc5c8\ub2e4 \u2014 \uc608\uc804 \uad6c\ud68d \uc790\ub9ac\ucc98\ub7fc dl \uc758 \uc5ec\ub2eb\ub294 \ud0dc\uadf8\uc5d0\uc11c\ub3c4 \ub04a\ub294\ub2e4(dt\u00b7dd \uc0ac\uc774\ub294 \uc774\uc5b4 \ubcf8\ub2e4).
const BLOCK_BREAK = "\u2029";
const blockText = (html) => String(html || "").replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, " ")
  .replace(/<\/?(?:section|article|aside|header|footer|nav|main|details|dl)\b[^>]*>|<h[1-6]\b[^>]*>/gi, BLOCK_BREAK)
  .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/[^\S\u2029]+/g, " ");
const after = (text, marker, length = 160) => { const i = text.indexOf(marker); return i < 0 ? "" : text.slice(i, i + length); };
const EVERY_MONTH = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const INCOME = { id: "r-allow", name: "직무수당", amount: 300000, type: "income", is_recurring: true, recurrence: "monthly", due_months: EVERY_MONTH, due_day: 25, category: "급여" };
const PHONE = { id: "r-phone", name: "통신비", amount: 55000, type: "expense", is_recurring: true, recurrence: "monthly", due_months: EVERY_MONTH, due_day: 25, category: "통신" };
const CAR_TAX = { id: "r-tax", name: "자동차세", amount: 240000, type: "expense", recurrence: "semiannual", due_months: [6, 12], due_day: 16, category: "세금/수수료" };
const EXPENSE_WORDS = ["납부", "준비하세요", "월 준비", "준비 권장", "나갈"];

async function surfaces(fx, plans, { kakao = true } = {}) {
  putSetting(fx, `reserve_plans:${HH}`, JSON.stringify(plans));
  const month = "2026-10";
  const notifications = (await api(fx, `/u/api/notifications?household_id=${HH}&month=${month}`)).data?.notifications || [];
  // V22.9.137 U-13: 리포트 카드를 켠 홈(아래 fixture)에도 위에 ‘이번 달 요약’ 카드가 있다 — 카드 문장을 볼 때 요약의 같은 이름 칸을 먼저 집지 않게 떼어 두고, 요약은 따로 본다.
  const homeHtml = (await page(fx, `/app?household_id=${HH}&month=${month}`)).html;
  const home = strip(withoutHomeSummary(homeHtml));
  const homeSummary = strip(homeSummaryOf(homeHtml));
  const reportsRaw = (await page(fx, `/reports?household_id=${HH}&month=${month}`)).html;
  const reserveRaw = (await page(fx, `/reserve-plans?household_id=${HH}&month=${month}`)).html;
  let summary = "";
  if (kakao) {
    // 이번 달 기록이 하나도 없으면 이번달요약은 '아직 기록이 없어요' 안내만 낸다. 기록 한 건을 두고 묻는다.
    if (!fx.db.transactions.some((row) => row.id === "tx-oct-lunch")) {
      fx.db.transactions.push({ ...fx.db.transactions.find((row) => row.id === "tx-expense-1"), id: "tx-oct-lunch", transaction_date: "2026-10-20", amount: 12000, memo: "점심", category: "식비" });
    }
    await skill(fx, "오늘기록");
    await skill(fx, "2");
    summary = await skill(fx, "이번달요약");
  }
  // V22.9.149: 훑기용 글(blocks)은 화면 HTML 을 다른 칸이 시작·끝나는 자리에서 끊은 것이다(위 blockText). 위 확인들은 예전 strip 글을 그대로 쓴다.
  const blocks = { home: blockText(withoutHomeSummary(homeHtml)), homeSummary: blockText(homeSummaryOf(homeHtml)), reports: blockText(reportsRaw), reserve: blockText(reserveRaw) };
  // V22.9.150 홈 개편: homeRaw = 홈 HTML 그대로, homeUp = 새 ‘앞으로 나갈 돈’ 카드의 글(없으면 빈 글).
  const homeUp = strip((homeHtml.match(/<section class="hv2Card hv2Up"[\s\S]*?<\/section>/) || [""])[0]);
  return { notifications, home, homeRaw: homeHtml, homeUp, homeSummary, reports: strip(reportsRaw), reserveRaw, reserve: strip(reserveRaw), summary, blocks };
}

// 모든 출력에서 수입 항목 이름 바로 뒤(40자)에 지출 낱말이 붙는지 훑는다.
// V22.9.149: 화면 글은 같은 칸 안의 40자만 본다(다른 칸이 시작·끝나는 자리에서 끊는다 — 위 blockText). 알림센터 글·카카오 답은 예전 그대로다.
function sweepIncomeWording(label, out, incomeName) {
  const texts = {
    notifications: out.notifications.map((n) => `${n.title} | ${n.body}`).join(" / "),
    home: out.blocks.home, homeSummary: out.blocks.homeSummary, reports: out.blocks.reports, reserve: out.blocks.reserve, summary: out.summary,
    // V22.9.150 홈 개편: 남은 정기 지출이 없는 달의 홈(옛 정기 카드·리포트 카드·요약 칸이 서는 화면)을 그린 장면은 그 화면도 함께 훑는다.
    ...(out.blocks.homeSettled ? { homeSettled: out.blocks.homeSettled, homeSummarySettled: out.blocks.homeSummarySettled } : {}),
  };
  let seen = 0;
  for (const [surface, text] of Object.entries(texts)) {
    let i = -1;
    while ((i = text.indexOf(incomeName, i + 1)) >= 0) {
      seen += 1;
      const tail = text.slice(i + incomeName.length, i + incomeName.length + 40).split(BLOCK_BREAK)[0];
      const hit = EXPENSE_WORDS.find((w) => tail.includes(w));
      t.ok(!hit, `[${label}] ${surface}: 수입 항목 '${incomeName}' 뒤에 지출 낱말 '${hit}'이 붙지 않는다 — …${text.slice(Math.max(0, i - 20), i + incomeName.length + 40).split(BLOCK_BREAK).join(" ¦ ")}…`);
    }
  }
  // V22.9.149: 훑기가 빈 글을 보고 통과하지 않게 — 정기 화면(일정 칸의 카드·가장 가까운 일정)에는 수입 항목 이름이 늘 있다.
  t.ok(seen > 0 && texts.reserve.includes(incomeName), `[${label}] 훑기가 정기 화면에서 수입 항목 '${incomeName}' 을 찾았다(${seen}곳)`);
}

// 1) 수입 항목만 있는 가계부 — 사용자가 겪은 상황 그대로.
await withClock("2026-10-21", () => fixture(async (fx) => {
  const out = await surfaces(fx, [INCOME]);
  const n = out.notifications.find((x) => String(x.title).startsWith("직무수당"));
  t.ok(n, "알림센터에 직무수당 알림이 있다");
  t.eq(n.title, "직무수당 입금 4일 전", "수입 항목 알림 제목은 '입금 N일 전'이다");
  t.eq(n.body, "300,000원 · 2026-10-25 들어올 예정", "수입 항목 알림 본문에 '월 준비'를 쓰지 않는다");
  t.eq(n.level, "info", "수입 항목 알림은 경고(warn) 등급이 아니다");
  // V22.9.86 T-12: 홈 SMART NOTICE 띠를 예산 카드 속도 문장으로 합쳐, 홈은 띠가 하던 정기 항목 문장을 말하지 않는다. 가장 가까운 입금·납부는
  // 알림센터(위)와 정기 항목 화면이 말하고 홈 정기 카드는 건수를 센다(아래). 카드에 가장 가까운 한 건을 적을지는 사용자가 정한다(V86:V-9).
  t.ok(!out.home.includes("SMART NOTICE") && !out.home.includes("들어올 예정이에요"), "홈에 정기 항목 안내 띠가 없다(T-12)");
  t.ok(!out.home.includes("직무수당 납부"), "홈에 '직무수당 납부'가 없다");
  // V22.9.89 U-07(사용자 결정 D-9): 홈 정기 카드 첫 줄은 매달 자동 기록(accountbook_recurring: 픽스처의 월세) 합이고, 납부·입금 일정(이 수입 항목)은
  // 셋째 줄에 가장 가까운 한 건을 알림센터 제목과 같은 말로 적는다. 수입 항목은 ‘입금’이고 ‘준비’·‘납부’가 아니다.
  // V22.9.150 홈 개편: 반영 대기 월세가 있는 이 홈은 정기 카드 대신 새 ‘앞으로 나갈 돈’ 카드가 선다 — 아직 안 나간 매달 자동 기록(월세)을 줄로 먼저 적고,
  // 납부·입금 일정(이 수입 항목)은 맨 아래 한 줄에 같은 말(‘입금’)로 적는다. 옛 정기 카드의 첫 줄(매달 나감 · 들어옴)은 장면 끝의 ‘남은 것이 없는 달’ 에서 본다.
  t.ok(!out.homeRaw.includes('class="homeReserveCard"') && out.homeUp.includes(" 월세 10월 5일 · 반영 대기 650,000원 납부·입금 일정 1건 · 직무수당 입금 4일 전 "), `홈 ‘앞으로 나갈 돈’ 카드(정기 카드 자리)는 아직 안 나간 매달 자동 기록을 먼저 적고 수입 일정은 ‘입금’으로 적는다 (${out.homeUp})`);
  t.ok(!out.home.includes("준비 알림") && !out.home.includes("직무수당 준비"), "홈 정기 카드는 수입 일정을 '준비 알림'으로 세지 않는다");
  const outCard = after(out.home, "앞으로 나갈 돈");
  // V22.9.78 W-5: 카드는 반영 대기 고정지출(픽스처의 월세 650,000원)도 센다. 수입 항목은 합계에도 건수에도 없다.
  // V22.9.150 홈 개편: 새 카드의 글 = 제목 · 정기 화면 링크 · 합계 650,000원 · 1건 · 월세 한 줄 · 일정 한 줄. 수입 항목(300,000원)은 합계·건수·줄 어디에도 없다.
  t.ok(outCard.startsWith("앞으로 나갈 돈 정기 수입·지출 650,000원 · 1건 5 일 월세 10월 5일 · 반영 대기 650,000원 납부·입금 일정 1건 · 직무수당 입금 4일 전 "), `'앞으로 나갈 돈' 카드에 수입 항목을 세지 않는다 (${outCard.slice(0, 110)})`);
  // V22.9.150 홈 개편: 새 카드가 선 홈의 요약 카드는 같은 칸을 두지 않는다(합계는 카드 한 곳 — 요약 칸의 값은 아래 ‘남은 것이 없는 달’ 에서 본다).
  t.ok(out.homeSummary.includes("이번 달 요약") && !out.homeSummary.includes("앞으로 나갈 돈"), `새 카드가 선 홈의 요약 카드에는 ‘앞으로 나갈 돈’ 칸이 없다 (${out.homeSummary.trim().slice(0, 60)})`);
  t.ok(!out.reports.includes("30일 안에 나갈 적립 계획"), "리포트의 '30일 안에 나갈 적립 계획'에 수입 항목을 넣지 않는다");
  t.ok(out.reserveRaw.includes("<title>정기 수입·지출</title>"), "정기 항목 화면 제목이 메뉴 이름과 같다");
  t.ok(/<body[^>]*class="[^"]*abPageReserve/.test(out.reserveRaw), "제목을 바꿔도 화면 꾸밈(abPageReserve)이 그대로 붙는다");
  // V22.9.151 계획·리포트 개편: 일정 칸의 지표 칸(<span>이름</span><b>값</b>)이 요약 줄 dl.rs2Sum(<dt>이름</dt><dd><b>값</b><small>…</small></dd>)으로 바뀌었다 — ‘입금 예정’ 은 준비 알림 칸 안의 작은 글이다.
  t.ok(out.reserveRaw.includes('<dt>준비 알림</dt><dd><b>0건</b><small class="is-in">입금 예정 1건</small></dd>'), "정기 항목 화면의 '준비 알림'은 지출만 세고 수입은 '입금 예정'으로 따로 센다");
  t.ok(out.reserve.includes("이번 달 나갈 항목 없음"), "'이번 달 나갈 정기지출' 아래에 수입 항목 이름을 적지 않는다");
  // V22.9.151 계획·리포트 개편: 일정 칸 안의 목록 제목(<h2>다가오는 납부·입금</h2>)이 없어지고, 접힌 일정 칸 머리의 제목 ‘납부·입금 일정’ 이 목록 제목을 겸한다.
  t.ok(out.reserveRaw.includes("<summary><span><b>납부·입금 일정</b>") && !out.reserve.includes("다가오는 납부·입금"), "정기 항목 목록 제목이 수입도 포함한다");
  t.ok(out.summary.includes("직무수당: 4일 후 300,000원 들어올 예정"), "카카오 이번달요약의 정기 알림은 들어올 돈으로 말한다");
  // V22.9.150 홈 개편: 남은 것이 없는 달 — 월세가 이번 달에 기록되면(표식 10월) 새 카드는 서지 않고 옛 정기 카드·리포트 카드·요약 칸이 선다. 그 셋의 문구·집계는 예전 그대로다.
  fx.db.accountbook_recurring.find((rule) => rule.id === "recurring-rent").last_applied_month = "2026-10";
  const settledHtml = (await page(fx, `/app?household_id=${HH}&month=2026-10`)).html;
  const settled = strip(withoutHomeSummary(settledHtml));
  t.ok(!settledHtml.includes('class="hv2Card hv2Up"') && settled.includes(" 정기 수입·지출 매달 나감 650,000원 · 들어옴 0원 이번 달 나갈 항목은 모두 기록됐어요 납부·입금 일정 1건 · 직무수당 입금 4일 전 "),
    "홈 정기 카드는 매달 자동 기록을 먼저 적고 수입 일정은 ‘입금’으로 적는다");
  t.ok(!settled.includes("준비 알림") && !settled.includes("직무수당 준비") && !settled.includes("직무수당 납부"), "남은 것이 없는 달의 홈 정기 카드도 수입 일정을 '준비 알림'·'납부' 로 세지 않는다");
  const settledCard = after(settled, "앞으로 나갈 돈");
  t.ok(settledCard.startsWith("앞으로 나갈 돈 정기지출 0원 이번 달 남은 고정·정기지출이 없어요 "), `리포트 카드 '앞으로 나갈 돈' 에 수입 항목을 세지 않는다 (${settledCard.slice(0, 90)})`);
  const settledSummary = strip(homeSummaryOf(settledHtml));
  t.ok(after(settledSummary, "앞으로 나갈 돈", 40).startsWith("앞으로 나갈 돈 0 원 "), `요약 카드의 ‘앞으로 나갈 돈’ 도 수입 항목을 세지 않는다 (${after(settledSummary, "앞으로 나갈 돈", 40)})`);
  out.blocks.homeSettled = blockText(withoutHomeSummary(settledHtml));
  out.blocks.homeSummarySettled = blockText(homeSummaryOf(settledHtml));
  t.ok(out.blocks.homeSettled.includes("직무수당"), "훑기가 남은 것이 없는 달의 홈에서도 수입 항목 '직무수당' 을 찾는다(정기 카드의 일정 줄)");
  sweepIncomeWording("수입만", out, "직무수당");
}));

// 2) 지출 항목만 — 예전 문구와 알림 등급이 그대로인지(회귀 방지).
await withClock("2026-10-21", () => fixture(async (fx) => {
  const out = await surfaces(fx, [PHONE, CAR_TAX], { kakao: false });
  const phone = out.notifications.find((x) => String(x.title).startsWith("통신비"));
  t.eq(phone?.title, "통신비 납부 4일 전", "지출 항목 알림 제목은 그대로 '납부 N일 전'이다");
  t.eq(phone?.body, "55,000원 · 2026-10-25 예정 · 월 준비 55,000원", "지출 항목 알림 본문은 그대로 월 준비액을 적는다");
  t.eq(phone?.level, "warn", "7일 안의 지출 항목은 경고 등급이다");
  const tax = out.notifications.find((x) => String(x.title).startsWith("자동차세"));
  t.eq(tax?.title, "자동차세 납부 56일 전", "반기 지출 항목 알림");
  t.eq(tax?.level, "info", "7일보다 먼 지출 항목은 안내 등급이다");
  // V22.9.86 T-12: 띠가 빠져 홈은 납부 기한 문장을 말하지 않는다(알림센터 ‘통신비 납부 4일 전’은 위에서 본다).
  t.ok(!out.home.includes("SMART NOTICE") && !out.home.includes("남았습니다. 월 55,000원씩 준비하세요."), "홈에 정기 항목 안내 띠가 없다(T-12)");
  // V22.9.89 U-07: 홈 정기 카드는 매달 자동 기록(월세)을 먼저 적고, 납부·입금 일정은 건수와 가장 가까운 한 건이다(월 준비 권장액은 정기 항목 화면의 일정 칸).
  // V22.9.150 홈 개편: 이 홈도 정기 카드 대신 새 ‘앞으로 나갈 돈’ 카드가 선다 — 아직 안 나간 매달 자동 기록(월세)과 가장 가까운 납부(일정 한 줄)를 적는다.
  t.ok(!out.homeRaw.includes('class="homeReserveCard"') && out.homeUp.includes(" 월세 10월 5일 · 반영 대기 650,000원 ") && out.homeUp.includes(" 납부·입금 일정 2건 · 통신비 납부 4일 전 "), `지출만 있는 가계부의 홈 ‘앞으로 나갈 돈’ 카드(정기 카드 자리)는 아직 안 나간 매달 자동 기록과 가장 가까운 납부를 적는다 (${out.homeUp})`);
  // V22.9.78 W-5: 이번 달 남은 지출의 합계다(대기 월세 650,000 + 25일 통신비 55,000, 12월 자동차세 제외).
  // V22.9.150 홈 개편: 새 카드의 글 = 합계 705,000원 · 2건 · 날짜순 두 줄(월세 · 통신비) · 일정 한 줄. 12월 자동차세는 줄에 없다.
  t.ok(after(out.home, "앞으로 나갈 돈", 200).startsWith("앞으로 나갈 돈 정기 수입·지출 705,000원 · 2건 5 일 월세 10월 5일 · 반영 대기 650,000원 25 일 통신비 10월 25일 · 4일 뒤 55,000원 납부·입금 일정 2건 · 통신비 납부 4일 전 "), `'앞으로 나갈 돈' 카드는 이번 달 남은 지출 항목을 센다 (${after(out.home, "앞으로 나갈 돈", 140)})`);
  t.ok(out.reports.includes("30일 안에 나갈 적립 계획") && after(out.reports, "30일 안에 나갈 적립 계획").includes("통신비"), "리포트는 30일 안의 지출 항목을 적는다");
  // V22.9.151 계획·리포트 개편: 지표 칸이 요약 줄 dl.rs2Sum 의 dt·dd 로 바뀌었다(값 그대로). 지출만 있으면 ‘입금 예정’ 글이 없다.
  t.ok(out.reserveRaw.includes("<dt>준비 알림</dt><dd><b>2건</b></dd>"), "정기 항목 화면의 준비 알림은 지출 항목 수다");
}));

// 3) 수입·지출이 섞인 가계부 — 지출 기한이 먼저, 수입은 따로.
await withClock("2026-10-21", () => fixture(async (fx) => {
  const out = await surfaces(fx, [INCOME, PHONE, CAR_TAX]);
  t.ok(out.notifications.some((x) => x.title === "직무수당 입금 4일 전" && x.level === "info"), "섞인 경우에도 수입 항목은 입금 알림이다");
  t.ok(out.notifications.some((x) => x.title === "통신비 납부 4일 전" && x.level === "warn"), "섞인 경우 지출 항목은 납부 알림이다");
  // V22.9.86 T-12: 띠가 빠져 홈은 어느 항목도 문장으로 말하지 않는다(두 알림은 위 알림센터에서 본다).
  t.ok(!out.home.includes("통신비 납부가 4일 남았습니다.") && !out.home.includes("들어올 예정이에요"), "홈에 정기 항목 안내 띠가 없다(T-12)");
  // V22.9.89 U-07: 같은 날(25일)이면 지출(납부)을 먼저 말한다. 수입 일정은 건수에만 들고 ‘준비’로 세지 않는다.
  // V22.9.150 홈 개편: 그 한 줄은 새 ‘앞으로 나갈 돈’ 카드의 일정 줄이다(정기 카드 자리).
  t.ok(out.homeUp.includes(" 납부·입금 일정 3건 · 통신비 납부 4일 전 "), `홈 ‘앞으로 나갈 돈’ 카드의 일정 줄은 같은 날이면 납부를 먼저 적는다 (${out.homeUp})`);
  t.ok(!out.home.includes("준비 알림") && !out.home.includes("직무수당 준비"), "홈 정기 카드는 수입 일정을 준비 알림으로 세지 않는다");
  // V22.9.150 홈 개편: 새 카드의 글 = 합계 705,000원 · 2건 · 월세 · 통신비 두 줄 · 일정 한 줄(3건은 수입 일정까지 센 일정 수다 — 합계·건수·줄에는 직무수당이 없다).
  t.ok(after(out.home, "앞으로 나갈 돈", 200).startsWith("앞으로 나갈 돈 정기 수입·지출 705,000원 · 2건 5 일 월세 10월 5일 · 반영 대기 650,000원 25 일 통신비 10월 25일 · 4일 뒤 55,000원 납부·입금 일정 3건 · 통신비 납부 4일 전 "), `'앞으로 나갈 돈' 카드는 수입 항목을 빼고 센다 (${after(out.home, "앞으로 나갈 돈", 140)})`);
  const list = after(out.reports, "30일 안에 나갈 적립 계획", 200);
  t.ok(list.includes("통신비") && !list.includes("직무수당"), `리포트의 나갈 적립 계획에 수입 항목이 없다 (${list.slice(0, 120)})`);
  t.ok(out.summary.includes("통신비: 4일 후 55,000원") && out.summary.includes("준비 권장: 월 55,000원"), "카카오 요약은 지출 항목에 준비 권장액을 적는다");
  sweepIncomeWording("섞임", out, "직무수당");
}));

// 4) 기한 당일 — "0일 전"이 아니라 "오늘".
await withClock("2026-10-25", () => fixture(async (fx) => {
  const out = await surfaces(fx, [INCOME, PHONE], { kakao: false });
  t.ok(out.notifications.some((x) => x.title === "직무수당 입금 오늘"), "당일 수입 알림은 '입금 오늘'이다");
  t.ok(out.notifications.some((x) => x.title === "통신비 납부 오늘"), "당일 지출 알림은 '납부 오늘'이다");
  // V22.9.86 T-12: 띠가 빠져 홈은 당일 납부 문장을 말하지 않는다(알림센터 ‘통신비 납부 오늘’은 위에서 본다).
  t.ok(!out.home.includes("납부일입니다"), "홈에 정기 항목 안내 띠가 없다(T-12)");
  // V22.9.150 홈 개편: 새 홈 맨 위 한마디(.hv2Msg)는 오늘 나갈 정기 지출만 말한다 — 같은 날 들어오는 수입 항목(직무수당 300,000원)을 ‘나가요’ 에 넣지 않는다.
  const todayMsg = strip((out.homeRaw.match(/<div class="hv2Msg">[\s\S]*?<\/div>/) || [""])[0]).trim();
  t.eq(todayMsg, "오늘 통신비 55,000원이 나가요. 정기 수입·지출에 잡아 둔 항목이에요.", "홈 한마디는 오늘 나갈 지출(통신비)만 말하고 수입 항목을 세지 않는다");
}));

// 5) 지난달 화면 — 정기 항목을 불러오지 않은 달에 '등록 없음'이라고 단정하지 않는다.
await withClock("2026-10-21", () => fixture(async (fx) => {
  putSetting(fx, `reserve_plans:${HH}`, JSON.stringify([PHONE]));
  const past = strip((await page(fx, `/app?household_id=${HH}&month=2026-07`)).html);
  const card = after(past, "앞으로 나갈 돈");
  t.ok(card.includes("이번 달 기준") && !card.includes("등록 없음"), `지난달 홈의 '앞으로 나갈 돈' 카드는 '등록 없음'이라고 하지 않는다 (${card.slice(0, 90)})`);
}));

// 6) 카카오 정기 항목 안내(감사 A-11) — 안내의 예시를 보내면 오늘 지출로 저장되던 문구를 바꿨다.
await withClock("2026-10-21", () => fixture(async (fx) => {
  await skill(fx, "오늘기록");
  await skill(fx, "2");
  for (const utterance of ["알림", "자동차세", "준비금"]) {
    const before = fx.db.transactions.length;
    const reply = await skill(fx, utterance);
    t.eq(fx.db.transactions.length, before, `'${utterance}'은 기록을 만들지 않는다`);
    t.ok(reply.includes("웹 > 예산 > 정기 수입·지출") && reply.includes("수당·월세처럼 정해진 날 들어오는 돈"), `'${utterance}' 안내는 등록 위치와 수입 항목을 말한다`);
    t.ok(!reply.includes("입력 예시") && !reply.includes("120만원 8월"), `'${utterance}' 안내에 정기 항목으로 오해할 입력 예시가 없다`);
  }
}));

t.done();
