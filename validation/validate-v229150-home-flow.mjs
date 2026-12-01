// V22.9.150 웹 가계부 홈(/app) 전면 개편 — ‘이번 달 흐름이 보이는 장부’(한마디 · 큰 숫자 → 문장 → 흐름 그래프 → 밑줄 · 이번 주 이어 긋기 ·
// 지난주 한 장 · 앞으로 나갈 돈 · 어디에 썼나 · 최근 내역 ‘새로’)의 규칙과 Codex 검토(처음 검토 1~22·P3, 재검토 12건) 고침을 픽스처(운영 DB·망 없음)로 확인한다.
// 1부 = 처음 검토의 재현 장면(날마다 지출 = 달력 칸과 같은 셈, 분류 몫은 맞을 때만, 음수 예상·수입의 방향, 원문 금액, 월 경계의 주, 이름표 가리기, 첫 그림 흐림 등).
// 2부 = 재검토의 재현 장면(오늘 뒤 날짜의 지출·환불 따로, 원문 한글 금액, 읽은 범위 첫날에 닿은 이어 쓰기, 지난달 조회 칸, 빈 지지난주, 방 전용 보기 링크) +
//       홈 스크립트(1년 캐시 자산 /assets/home-v229150.js)를 가짜 DOM 에서 그대로 실행(뒤늦게 단 이름표 가리기, ‘새로’ 기준, 예산선 짚기, 손 뗀 뒤 복귀).
// 3부 = 자산·링크: 홈 HTML 은 화면 CSS·스크립트를 1년 캐시 자산 둘로만 싣고, 그 자산은 immutable 로 나간다.
// 4부 = 적용 판에서 등록 검사를 새 홈에 맞추다 나온 결함의 재현 장면(음수 달의 머리 카드, 지난 달의 넘긴 예산, 지난달 기록의 한마디 이름 — 조회 칸만 돌려받는
//       운영처럼, 예산을 못 읽은 홈의 까닭 한 줄, 말일의 이대로면 선, 가로 넘침, 보조선·강제 색 모드, 공개 /demo 미리보기).
// 5부 = 적용분 Codex 검토의 재현 장면(아직 오지 않은 달의 초과 안내, 환불 차감을 못 읽은 화면의 초과 판정, 오늘의 음수 지출, 그림 좌표가 같은 이대로면 선, 면의 닫힘).
// 6부 = 적용분 재검토의 재현 장면(환불 차감을 못 읽은 화면의 빠른 입력·저장 알림·하루 한도·예산 없는 달·‘예산 항목’ 카드, 합이 0원인 오늘).
import assert from "node:assert/strict";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { seedRich, HH } from "./lib-home-seed-v229150.mjs";

const TREE = fileURLToPath(new URL("..", import.meta.url));
const imp = (p) => import(pathToFileURL(join(TREE, p)).href);
const audit = await imp("validation/lib-audit-v22934.mjs");
const model = await imp("src/modules/my/home-v2-model-v229150.js");
const render = await imp("src/modules/my/home-v2-render-v229150.js");
const chart = await imp("src/modules/my/home-v2-chart-v229150.js");
const client = await imp("src/modules/client/home-v2-main-v229150.js");
const { budgetSummary } = await imp("src/modules/domain/budgets.js");
const css = (await imp("src/modules/assets/home-v2-css-v229150.js")).homeV2CssAssetV229150();
const js = client.homeV2JsAssetV229150();

const results = [];
const ok = (cond, label) => { results.push({ name: label, ok: Boolean(cond) }); };
const kst = (date, hm) => new Date(Date.parse(`${date}T${hm}:00+09:00`)).toISOString();

// ════ 1부: Codex 처음 검토의 재현 장면 ════════════════════════════════
{
const exp = (o = {}) => ({ type: "expense", source: "web", category: "식비", memo: "", ...o });
// ── 모델·그리기 단위 ───────────────────────────────────────────────
{ // 2: 이번 주 칸 = 그날 지출 합(환불 차감을 빼지 않음 — ‘오늘 쓴 돈’ 과 같은 셈)
  const week = model.homeV2WeekModelV229150({ month: "2026-07", todayStr: "2026-07-16", rows: [exp({ amount: 1200, transaction_date: "2026-07-16" })], prevRows: [] });
  ok(week.cells.find((c) => c.today).amount === 1200, "2 오늘 칸 1,200원");
}
{ // 3: 분류 몫은 양수 분류 합 = 그 달 지출일 때만
  const a = model.homeV2CategoryModelV229150({ stats: { totals: { expense: 15000 }, categories: [{ category: "A", expense: 10000 }, { category: "B", expense: 10000 }, { category: "C", expense: -5000 }] } });
  ok(a.shareOk === false && a.top.every((c) => c.share == null), "3 옛 음수 지출이 있으면 % 없음");
  const b = model.homeV2CategoryModelV229150({ stats: { totals: { expense: 50000 }, categories: [{ category: "A", expense: 100000 }] } });
  ok(b.shareOk === false && b.top[0].share == null, "3 지난달 지출의 환불로 분모가 다르면 % 없음");
  const c = model.homeV2CategoryModelV229150({ stats: { totals: { expense: 30000 }, categories: [{ category: "A", expense: 20000 }, { category: "B", expense: 10000 }] } });
  ok(c.shareOk && Math.abs(c.top[0].share - 2 / 3) < 1e-9, "3 합이 같으면 % 있음");
}
{ // 4: 월말 예상의 오늘까지 기록이 실선 오늘 값과 다르면 점선 없음
  const budgets = [{ household_id: HH, month: "2026-07", category: "A", amount: 300000 }, { household_id: HH, month: "2026-07", category: "B", amount: 300000 }];
  const rows = [exp({ category: "A", amount: 100000, transaction_date: "2026-07-16" })];
  const budget = { totalBudget: 600000, basis: "category" };
  const outlookBudget = { path: [[16, 50000], [31, 90000]], runOutDay: null };
  const differ = model.homeV2PaceModelV229150({ month: "2026-07", todayStr: "2026-07-16", rows, budgets, budget, outlookBudget, outlookToDate: 50000 });
  ok(differ.todayValue === 100000 && differ.path.length === 0, "4 기준이 다르면 점선 없음");
  const same = model.homeV2PaceModelV229150({ month: "2026-07", todayStr: "2026-07-16", rows, budgets, budget, outlookBudget: { path: [[16, 100000], [31, 140000]] }, outlookToDate: 100000 });
  ok(same.path.length === 2, "4 기준이 같으면 점선 있음");
}
{ // 5: 말일 예상이 0원 아래면 ‘돌아온 돈’, 한마디의 음수 수입은 부호 그대로
  const budgets = [{ household_id: HH, month: "2026-07", category: "__total", amount: 1000000 }];
  const rows = [exp({ amount: -12300, transaction_date: "2026-07-10" })];
  const pace = model.homeV2PaceModelV229150({ month: "2026-07", todayStr: "2026-07-16", rows, budgets, budget: { totalBudget: 1000000, basis: "total" }, outlookBudget: { path: [[16, -12300], [31, -12300]] }, outlookToDate: -12300 });
  const html = chart.renderHomeV2ChartV229150(pace, { monthLabel: "7월", prevLabel: "6월" });
  ok(/이대로면 말일까지 돌아온 돈 약 12,300원/.test(html), "5 그래프 요약: 돌아온 돈");
  const inc = render.renderHomeV2MsgV229150({ kind: "kakao", row: { type: "income", amount: -5000, transaction_date: "2026-07-16", memo: "정정" }, at: Date.parse("2026-07-16T03:00:00Z"), count: 1 }, { todayStr: "2026-07-16" });
  ok(inc.includes("들어온 돈 -5,000원"), "5 음수 수입은 부호 그대로");
  const back = render.renderHomeV2MsgV229150({ kind: "kakao", row: { type: "expense", amount: -3000, transaction_date: "2026-07-16", memo: "환불" }, at: Date.parse("2026-07-16T03:00:00Z"), count: 1 }, { todayStr: "2026-07-16" });
  ok(back.includes("돌아온 돈 3,000원"), "5 음수 지출은 돌아온 돈");
  ok(js.includes('"이대로면 " + (ahead < 0 ? "돌아온 돈 " + approx(-ahead) : approx(ahead))'), "5 짚기 말풍선도 부호 보존");
}
{ // 6: 한글 금액 낱말 빼기
  const t = (raw, extra = {}) => render.homeV2RowTitleV229150({ raw_text: raw, category: "식비", ...extra });
  ok(t("커피 오천원") === "커피", "6 커피 오천원 → 커피");
  ok(t("커피오천원") === "커피", "6 커피오천원 → 커피");
  ok(t("점심 만이천원") === "점심", "6 점심 만이천원 → 점심");
  ok(t("택시 삼만 원") === "택시", "6 택시 삼만 원 → 택시");
  ok(t("사원 식당 8000") === "사원 식당", "6 ‘사원’ 은 금액이 아님");
  ok(t("삼만원") === "식비", "6 금액만이면 분류");
  ok(t("마트 12,000원") === "마트", "6 숫자 금액도 빼기");
}
{ // 8: 지난달 날짜로 방금 카톡 기록 · 저장 시각이 서버보다 앞선 기록은 빼기
  const nowMs = Date.parse(kst("2026-07-16", "12:00"));
  const prevRows = [{ type: "expense", amount: 3000, transaction_date: "2026-06-30", source: "kakao", created_at: kst("2026-07-16", "11:59"), category: "식비" }];
  const m = model.homeV2MsgModelV229150({ month: "2026-07", todayStr: "2026-07-16", nowMs, rows: [], prevRows });
  ok(m && m.kind === "kakao" && m.count === 1, "8 6월 30일 거래를 방금 카톡으로 적은 것도 한마디");
  const ahead = model.homeV2MsgModelV229150({ month: "2026-07", todayStr: "2026-07-16", nowMs, rows: [exp({ amount: 1000, transaction_date: "2026-07-16", source: "kakao", created_at: new Date(nowMs + 30000).toISOString() })], prevRows: [] });
  ok(!ahead || ahead.kind !== "kakao", "8 서버보다 30초 앞선 저장 시각은 빼기");
  const html = render.renderHomeV2MsgV229150(m, { todayStr: "2026-07-16" });
  ok(html.includes("6월 30일 · 식비 3,000원"), "8 지난달 기록 이름 = 분류");
}
{ // 9: 1일의 ‘어제’ = 지난달 말일
  const m = model.homeV2MsgModelV229150({ month: "2026-07", todayStr: "2026-07-01", nowMs: Date.parse(kst("2026-07-01", "12:00")), rows: [], prevRows: [{ type: "expense", amount: 2500, transaction_date: "2026-06-30", source: "web", created_at: kst("2026-06-30", "20:00") }] });
  ok(m && m.kind === "yesterday" && m.amount === 2500, "9 7월 1일 한마디: 어제 2,500원");
}
{ // 10: 읽은 지난달 0건은 관측 가능한 0건
  const r = model.homeV2LastWeekModelV229150({ month: "2026-08", todayStr: "2026-08-03", rows: [exp({ amount: 3400, transaction_date: "2026-08-01" })], prevRows: [] });
  ok(r && r.total === 3400 && r.beforeTotal == null, "10 8월 3일 지난주 한 장(7월 0건 — 카드는 있고, 기록 없는 지지난주와는 견주지 않음: 재검토 12)");
}
{ // 11: 달을 넘긴 주 — 지난달 직접 기록 띠·무지출
  const w = model.homeV2WeekModelV229150({ month: "2026-07", todayStr: "2026-07-01", rows: [], prevRows: [{ type: "expense", amount: 4000, transaction_date: "2026-06-30", source: "kakao" }, { type: "expense", amount: 9000, transaction_date: "2026-06-27", source: "kakao" }] });
  const c30 = w.cells.find((c) => c.key === "2026-06-30");
  const c29 = w.cells.find((c) => c.key === "2026-06-29");
  ok(c30.recorded && c30.amount === 4000, "11 6월 30일 직접 기록 띠");
  ok(c29.noSpend, "11 6월 29일 무지출(6월에 직접 기록이 있음)");
  const auto = model.homeV2WeekModelV229150({ month: "2026-07", todayStr: "2026-07-01", rows: [], prevRows: [{ type: "expense", amount: 4000, transaction_date: "2026-06-30", source: "recurring_auto" }] });
  ok(!auto.cells.find((c) => c.key === "2026-06-30").recorded, "11 정기 자동 기록은 띠 없음");
  const streak = model.homeV2StreakModelV229150({ month: "2026-07", todayStr: "2026-07-01", rows: [exp({ amount: 1, transaction_date: "2026-07-01" })], prevRows: [{ type: "expense", amount: 1, transaction_date: "2026-06-30", source: "kakao" }, { type: "expense", amount: 1, transaction_date: "2026-06-29", source: "web" }] });
  ok(streak.count === 3 && !streak.fromMonthStart, "11 이어 가기가 달을 넘어 3일");
}
{ // 12: 가계부 시작 전 기간과 견주지 않음 · 기록 없는 주는 카드 없음(설계)
  const r = model.homeV2LastWeekModelV229150({ month: "2026-07", todayStr: "2026-07-20", rows: [exp({ amount: 3000, transaction_date: "2026-07-17" })], prevRows: [], startedOn: "2026-07-17" });
  ok(r && r.total === 3000 && r.diff == null, "12 7월 17일에 만든 가계부: 차이 말 없음");
  const none = model.homeV2LastWeekModelV229150({ month: "2026-07", todayStr: "2026-07-20", rows: [exp({ amount: 3000, transaction_date: "2026-07-10" })], prevRows: [], startedOn: "2026-05-01" });
  ok(none === null, "12 기록 없는 지난주는 카드 없음(설계)");
  const late = model.homeV2LastWeekModelV229150({ month: "2026-07", todayStr: "2026-07-20", rows: [exp({ amount: 3000, transaction_date: "2026-07-20" })], prevRows: [], startedOn: "2026-07-20" });
  ok(late === null, "12 지난주 뒤에 만든 가계부는 카드 없음");
}
{ // 13: 링크 없는 앞으로 나갈 돈
  const html = render.renderHomeV2UpcomingV229150({ upcoming: { available: true, total: 98000, pendingFixed: [{ memo: "보험", amount: 98000, day_of_month: 21 }], planEntries: [] }, month: "2026-07", today: "2026-07-16", href: "" });
  ok(html && !html.includes("<a "), "13 방 전용 보기: 정기 화면 링크 없음");
}
{ // 15: 오늘 0원이어도 오르내린 달은 그래프 · 면은 0원 기준선에서 닫힘
  const rows = [exp({ amount: 12300, transaction_date: "2026-07-02" }), exp({ amount: -12300, transaction_date: "2026-07-15" })];
  const pace = model.homeV2PaceModelV229150({ month: "2026-07", todayStr: "2026-07-16", rows, budgets: [], budget: { totalBudget: 0 } });
  ok(pace.todayValue === 0 && pace.series.some((v) => v !== 0), "15 오늘 0원·흐름 있음");
  const html = chart.renderHomeV2ChartV229150(pace, { monthLabel: "7월" });
  const area = /class="hv2Area"[^>]*d="([^"]+)"/.exec(html) || /d="([^"]+)"[^>]*class="hv2Area"/.exec(html);
  ok(area && !/ 100L0 100Z$/.test(area[1]) && /Z$/.test(area[1]), `15 면이 바닥이 아닌 0원선에서 닫힘 (${area ? area[1].slice(-24) : "면 없음"})`);
}
{ // 16·17: 짚기 범위·같은 날 실적과 예상·Esc 뒤 처음으로
  ok(js.includes("var last = f.length || total ? days : Math.max(s.length, p.length);"), "16 짚는 끝 = 이대로면·예산선이 있으면 말일, 없으면 그린 선 중 긴 쪽(재검토 16)");
  ok(js.includes("if (ahead != null && ahead !== actual)"), "16 같은 날 실적·예상 둘 다");
  ok(js.includes('(day > p.length ? " 말일까지 "'), "16 지난달이 짧으면 말일까지");
  ok(/function rest\(\) \{ cur = 0;/.test(js), "17 Esc 뒤 고른 날도 처음으로");
}
{ // 18·20·21·P3-2: CSS
  const blur = (/html\[data-ab-hide-amounts\] :is\(([^)]*(?:\([^)]*\)[^)]*)*)\):not\(\[data-ab-private-ready\]\)/.exec(css) || [])[1] || "";
  ok(blur && !/hv2RunOut|hv2Say(?! \.hv2Money)|li>small|\.hv2Big,/.test(blur), "18 흐림 목록에 금액 없는 자리 없음(문장은 금액이 든 것만 — 재검토 18)");
  ok(/\.hv2Recap #hv2RecapT\{color:inherit!important\}/.test(css), "20 어두운 테마 지난주 제목");
  ok(css.includes(".hv2Copy[hidden]{display:none}"), "21 복사 단추 숨김");
  ok(/\.hv2WeekFoot a\{[^}]*min-width:44px/.test(css), "P3-2 달력 링크 44px 너비");
}
{ // 18: 지난주 큰 숫자에 금액 표식
  const html = render.renderHomeV2RecapV229150({ from: "2026-07-13", to: "2026-07-19", amounts: [1000, 0, 0, 0, 0, 0, 0], total: 1000, beforeTotal: 1000, diff: 0, noSpendDays: 6, recordedDays: 1 });
  ok(html.includes('<b data-ab-num-unit="원">1,000</b>'), "18 지난주 큰 숫자 표식");
  ok(html.includes('class="hv2RecapDiff is-same"'), "18 같은 금액 문장은 흐림 밖");
}
{ // 19: 이번 주 그림 이름
  const week = model.homeV2WeekModelV229150({ month: "2026-07", todayStr: "2026-07-16", rows: [exp({ amount: 2000, transaction_date: "2026-07-14", source: "kakao" }), exp({ amount: 2000, transaction_date: "2026-07-15", source: "recurring_auto" })], prevRows: [] });
  const html = render.renderHomeV2WeekV229150(week, null, { month: "2026-07", householdId: HH, monthLabel: "7월" });
  const label = (/role="img" aria-label="([^"]+)"/.exec(html) || [])[1] || "";
  ok(label.includes("7월 14일 2,000원 직접 기록") && label.includes("7월 15일 2,000원,") && label.includes("7월 19일 남은 날"), "19 날마다 직접 기록·남은 날");
  ok(/<small>아직<\/small>|<span data-ab-num-unit/.test(html), "19 상태 말은 small");
}

// ── 픽스처 화면 ────────────────────────────────────────────────────
const MONEY = new RegExp((/var MONEY = \/(.+)\/g;/.exec(js) || [])[1] || "x^", "g");
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  seedRich(fx, { clock: "2026-07-16" });
  const at = (d) => d;
  // 1: 미리 적은 지출
  fx.db.transactions.push({ id: "probe-future", household_id: HH, user_id: "user-bin", type: "expense", amount: 100000, category: "식비", memo: "미리 적은 장보기", payment_method: "현금", transaction_date: "2026-07-20", source: "web", raw_text: "장보기 100000", created_at: kst("2026-07-15", "21:00") });
  const home = await audit.page(fx, `/app?household_id=${HH}&month=2026-07`);
  ok(home.status === 200, "홈 200");
  ok(home.html.includes("예산 쓴 돈에는 오늘 뒤 날짜로 미리 적은 지출 100,000원이 들어 있어요. 그래프는 오늘까지예요."), "1 미리 적은 지출 한 줄");
  // 7: 이름표의 금액을 가리면 숫자 금액이 남지 않음
  const labels = [...home.html.matchAll(/aria-label="([^"]*\d[^"]*원[^"]*)"/g)].map((m) => m[1]).filter((l) => /hv2|날마다|지출/.test(l) || true);
  const left = labels.map((l) => l.replace(MONEY, "금액 가림")).filter((l) => /\d[\d,]*\s*원/.test(l));
  ok(labels.length > 0 && left.length === 0, `7 이름표 금액 가림(${labels.length}개 중 남음 ${left.length})${left.length ? ` 예: ${left[0].slice(0, 80)}` : ""}`);
  // 14: ‘새로’ 기준 = 최근 내역 행 data-c 의 최댓값(밀리초)
  const seen = Number((/data-hv2-seen="(\d+)"/.exec(home.html) || [])[1] || 0);
  const cs = [...home.html.matchAll(/class="v8-tx"[^>]*data-c="(\d+)"/g)].map((m) => Number(m[1]));
  ok(seen > 1e12 && cs.length > 0 && seen === Math.max(...cs), `14 기준 = 보인 기록의 가장 늦은 저장 시각(${seen}, 행 ${cs.length})`);
  // 22: 일별
  const daily = await audit.page(fx, `/app?household_id=${HH}&month=2026-07&trend=daily`);
  ok(/<details class="homeInsights hv2Trend" open>/.test(daily.html) && /<span class="homeTrendOn" aria-current="true">일별<\/span>/.test(daily.html) && !daily.html.includes("보고 싶은 기간을 고르면"), "22 trend=daily 열림·일별 그림");
  const nav = /name="trend" value="daily"/.test(daily.html);
  ok(nav, "22 달을 옮겨도 trend=daily 유지");
  // P3-3: 리포트 카드를 켠 사람
  audit.showHomeReports(fx, { householdId: HH });
  const withReports = await audit.page(fx, `/app?household_id=${HH}&month=2026-07`);
  const reportsSection = (/<section class="homeReports"[\s\S]*?<\/section>/.exec(withReports.html) || [""])[0];
  ok(reportsSection && !reportsSection.includes("앞으로 나갈 돈") && !reportsSection.includes("어디에 썼나"), "P3-3 리포트 묶음에서 겹치는 두 카드 빠짐");
  ok(/최근 7일|마지막 7일|이번 주/.test(reportsSection) || reportsSection.includes("예산 항목"), "P3-3 나머지 리포트 카드는 남음");
}));
await audit.withClock("2026-07-30", () => audit.fixture(async (fx) => {
  seedRich(fx, { clock: "2026-07-30" });
  // 11: 8월 1일에 나갈 정기 지출(7월 몫은 이미 반영) · 7월 31일로 미리 만들어진 정기 자동 기록
  fx.db.accountbook_recurring.push({ id: "rec-rent", household_id: HH, type: "expense", amount: 500000, category: "주거", memo: "월세", payment_method: "계좌이체", day_of_month: 1, user_id: "user-bin", is_active: true, last_applied_month: "2026-07", created_at: "2026-05-01T00:00:00.000Z" });
  fx.db.transactions.push({ id: "probe-auto-31", household_id: HH, user_id: "user-bin", type: "expense", amount: 30000, category: "구독", memo: "클라우드", payment_method: "국민카드", transaction_date: "2026-07-31", source: "recurring_auto", raw_text: "recurring:rec-cloud:2026-07", created_at: kst("2026-07-01", "09:10") });
  const home = await audit.page(fx, `/app?household_id=${HH}&month=2026-07`);
  const label = (/class="hv2Days" role="img" aria-label="([^"]+)"/.exec(home.html) || [])[1] || "";
  ok(/8월 1일 월세(·[^,]+)? 예정 [\d,]+원/.test(label), `11 다음 달 1일 정기 예정 (${label.slice(-140)})`);
  ok((home.html.match(/<small>(예정|무지출|아직)<\/small>/g) || []).length >= 4, "18 이번 주 상태 말 small(예정·무지출·아직)");
  ok(label.includes("7월 31일 클라우드 예정 30,000원"), "11 미리 만들어진 정기 자동 기록도 예정");
}));
}

// ════ 2부: Codex 재검토의 재현 장면 ══════════════════════════════════
{
const exp = (o = {}) => ({ type: "expense", source: "kakao", category: "식비", memo: "", ...o });
const MONEY_TEXT = /\d[\d,]*(?:\.\d+)?\s*(?:억|천|만|원)/;
// ── 1: 오늘 뒤 날짜의 지출과 환불을 따로 ─────────────────────────────
{
  const budgets = [{ category: "식비", amount: 200000 }];
  const rows = [exp({ amount: 10000, transaction_date: "2026-07-15" }), exp({ amount: 6000, transaction_date: "2026-07-20" }), exp({ amount: 9000, transaction_date: "2026-07-22", category: "교통" })];
  const refundDeductions = [{ transaction_date: "2026-07-21", amount: 4000, category: "식비" }];
  const budget = budgetSummary(rows, budgets, { refundDeductions });
  const pace = model.homeV2PaceModelV229150({ month: "2026-07", todayStr: "2026-07-16", rows, budgets, budget, refundDeductions });
  ok(pace.todayValue === 10000 && budget.budgetedExpense === 12000, `1 실선 오늘 10,000 · 예산 쓴 돈 12,000 (${pace.todayValue} · ${budget.budgetedExpense})`);
  ok(pace.aheadExpense === 6000 && pace.aheadRefund === 4000, `1 미리 적은 지출 6,000 · 오늘 뒤 환불 4,000 (${pace.aheadExpense} · ${pace.aheadRefund})`);
  ok(pace.todayValue + pace.aheadExpense - pace.aheadRefund === budget.budgetedExpense, "1 두 몫의 합 = 예산 쓴 돈 − 실선 오늘 값");
  const only = model.homeV2PaceModelV229150({ month: "2026-07", todayStr: "2026-07-16", rows: rows.slice(0, 2), budgets, budget: budgetSummary(rows.slice(0, 2), budgets) });
  ok(only.aheadExpense === 6000 && only.aheadRefund === 0, "1 환불 없으면 미리 적은 지출만");
  const back = model.homeV2PaceModelV229150({ month: "2026-07", todayStr: "2026-07-16", rows: [exp({ amount: 10000, transaction_date: "2026-07-15" }), exp({ amount: -3000, transaction_date: "2026-07-25" })], budgets: [], budget: { totalBudget: 0 } });
  ok(back.aheadExpense === -3000, "1 오늘 뒤 음수 지출 = 돌아온 돈 몫");
}

// ── 6: 원문 제목의 한글 금액 ─────────────────────────────────────────
{
  const cases = [
    ["커피오천 원", "커피"], ["커피 (오천원)", "커피"], ["커피 오천원,", "커피"], ["커피오천원", "커피"], ["택시 만 오천 원", "택시"],
    ["커피 오 천 원", "커피"], ["점심 국밥 11000", "점심 국밥"], ["사원 식당 오천원", "사원 식당"], ["인천 공항 버스 만원", "인천 공항 버스"],
    ["에코백 삼만 원", "에코백"], ["일일 특가 이천원", "일일 특가"], ["구원 팔백원", "구원"], ["커피오천", "커피"], ["간식 [삼천원]", "간식"],
  ];
  for (const [raw, want] of cases) {
    const got = render.homeV2RowTitleV229150({ memo: "", raw_text: raw, category: "식비" });
    ok(got === want, `6 「${raw}」 → 「${want}」 (${got})`);
  }
  ok(render.homeV2RowTitleV229150({ memo: "", raw_text: "오천원", category: "식비" }) === "식비", "6 금액만 있는 원문은 분류");
  ok(render.homeV2RowTitleV229150({ memo: "커피 오천원", raw_text: "커피 오천원", category: "식비" }) === "커피 오천원", "6 사용자가 쓴 메모는 그대로");
}

// ── 11: 이어 쓴 기록 · 지난달 옛 자동 기록 ──────────────────────────
{
  const days = (from, to) => { const out = []; for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
  const june = days("2026-06-01", "2026-06-30").map((d) => exp({ amount: 1000, transaction_date: d }));
  const july1 = [exp({ amount: 1000, transaction_date: "2026-07-01" })];
  const streak = model.homeV2StreakModelV229150({ month: "2026-07", todayStr: "2026-07-01", rows: july1, prevRows: june });
  ok(streak.open === true && streak.since === "2026-06-01" && streak.count === 31, `11 5월 말부터 이어 쓴 기록 = 읽은 첫날까지 이어짐(open, ${streak.count}일)`);
  const week = model.homeV2WeekModelV229150({ month: "2026-07", todayStr: "2026-07-01", rows: july1, prevRows: june });
  const html = render.renderHomeV2WeekV229150(week, streak, { month: "2026-07", householdId: HH, monthLabel: "7월" });
  ok(html.includes(">6월부터 매일 기록 중<") && !html.includes("31일째"), "11 ‘6월부터 매일 기록 중’(31일째 아님)");
  const exact = model.homeV2StreakModelV229150({ month: "2026-07", todayStr: "2026-07-01", rows: july1, prevRows: june.filter((r) => r.transaction_date >= "2026-06-20") });
  ok(exact.open === false && exact.count === 12, "11 범위 안에서 끊긴 기록은 정확한 일수(12일)");
  const fromFirst = model.homeV2StreakModelV229150({ month: "2026-07", todayStr: "2026-07-05", rows: days("2026-07-01", "2026-07-05").map((d) => exp({ amount: 1, transaction_date: d })), prevRows: [] });
  const fromFirstHtml = render.renderHomeV2WeekV229150(model.homeV2WeekModelV229150({ month: "2026-07", todayStr: "2026-07-05", rows: [], prevRows: [] }), fromFirst, { month: "2026-07", householdId: HH, monthLabel: "7월" });
  ok(fromFirstHtml.includes(">7월 매일 기록 중<"), "11 지난달 말일 기록 없음 + 1일부터 = ‘7월 매일 기록 중’");
  // 지난달의 옛 자동 기록(출처 칸이 비고 원문에만 표식)
  const legacy = [{ type: "expense", amount: 500000, transaction_date: "2026-06-30", source: "", raw_text: "recurring:rule-1:2026-06", category: "주거" }];
  const w = model.homeV2WeekModelV229150({ month: "2026-07", todayStr: "2026-07-01", rows: july1, prevRows: legacy });
  const cell = w.cells.find((c) => c.key === "2026-06-30" || c.date === "2026-06-30") || w.cells[1];
  ok(cell && !cell.recorded, "11 6월 30일 옛 자동 기록은 직접 기록이 아님");
  const s2 = model.homeV2StreakModelV229150({ month: "2026-07", todayStr: "2026-07-01", rows: july1, prevRows: legacy });
  ok(s2.count === 1, "11 옛 자동 기록은 이어 가기에 들지 않음");
}

// ── 12: 기록 없는 지지난주와 견주지 않음 ─────────────────────────────
{
  const r = model.homeV2LastWeekModelV229150({ month: "2026-07", todayStr: "2026-07-06", rows: [exp({ amount: 1000, transaction_date: "2026-07-03" })], prevRows: [], startedOn: "2026-01-01" });
  ok(r && r.total === 1000 && r.beforeTotal == null && r.diff == null, "12 지지난주 기록 0건이면 차이 없음");
  const html = render.renderHomeV2RecapV229150(r);
  ok(html && !/더 썼어요|덜 썼어요/.test(html), "12 ‘그 전 주보다 … 더 썼어요’ 없음");
  const r2 = model.homeV2LastWeekModelV229150({ month: "2026-07", todayStr: "2026-07-06", rows: [exp({ amount: 1000, transaction_date: "2026-07-03" })], prevRows: [exp({ amount: 400, transaction_date: "2026-06-24" })], startedOn: "2026-01-01" });
  ok(r2 && r2.beforeTotal === 400 && r2.diff === 600, "12 지지난주에 기록이 있으면 견줌");
}

// ── 18: 문장의 금액 자리만 첫 그림 흐림 ─────────────────────────────
{
  const blur = (/html\[data-ab-hide-amounts\] :is\(([^)]*(?:\([^)]*\)[^)]*)*)\):not\(\[data-ab-private-ready\]\)/.exec(css) || [])[1] || "";
  ok(blur.includes(".hv2Say .hv2Money") && !/\.hv2Say(?! \.hv2Money)/.test(blur), "18 흐림 목록 = .hv2Say 안의 금액 든 문장만");
}

// ── 픽스처 화면 ────────────────────────────────────────────────────
const sayParts = (html) => {
  const say = (/<div class="hv2Say[^"]*">([\s\S]*?)<\/div>/.exec(html) || [])[1] || "";
  return [...say.matchAll(/<(p|small)( class="hv2Money")?>([\s\S]*?)<\/\1>/g)].map((m) => ({ money: !!m[2], text: m[3].replace(/<[^>]*>/g, "") }));
};
await audit.withClock("2026-07-15", () => audit.fixture(async (fx) => {
  // 18: 예산이 있는 7월 15일 홈의 문장 — 금액이 든 문장만 금액 표식을 단다
  seedRich(fx, { clock: "2026-07-15" });
  const home = await audit.page(fx, `/app?household_id=${HH}&month=2026-07`);
  const parts = sayParts(home.html);
  ok(parts.length > 0 && parts.every((p) => p.money === MONEY_TEXT.test(p.text)), `18 문장마다 금액이 들면 hv2Money (${parts.map((p) => `${p.money ? "$" : "·"}${p.text.slice(0, 18)}`).join(" | ")})`);
  ok(parts.some((p) => p.money), "18 금액 든 문장이 하나 이상");
}));
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  // 확인 필요 1: 그래프가 없는 달에도 미리 적은 지출을 밝힌다(예산·지난달·오늘까지 기록 없음, 7월 20일 지출만)
  fx.db.transactions = fx.db.transactions.filter((r) => r.household_id !== HH);
  fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((b) => b.household_id !== HH || String(b.category || "").startsWith("__income:"));
  fx.db.transactions.push({ id: "p2-future", household_id: HH, user_id: "user-bin", type: "expense", amount: 6000, category: "식비", memo: "미리 적은 점심", payment_method: "현금", transaction_date: "2026-07-20", source: "web", raw_text: "", created_at: kst("2026-07-16", "09:00") });
  const home = await audit.page(fx, `/app?household_id=${HH}&month=2026-07`);
  ok(home.html.includes("이번 달 지출에는 오늘 뒤 날짜로 미리 적은 지출 6,000원이 들어 있어요.") && !home.html.includes('class="hv2Chart'), "확인 1 그래프 없는 달도 미리 적은 지출 안내(그래프 문장 없이)");
  ok(!home.html.includes("그래프는 오늘까지예요"), "확인 1 그래프가 없으면 ‘그래프는 오늘까지’ 없음");
}));
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  seedRich(fx, { clock: "2026-07-16" });
  // 11: 지난달 조회가 원문 칸을 함께 읽는다(요청 수 그대로)
  const seen = [];
  const stop = audit.intercept(({ url }) => { if (url.pathname.endsWith("/rest/v1/transactions")) seen.push(url.searchParams.get("select") || ""); return null; });
  let home;
  try { home = await audit.page(fx, `/app?household_id=${HH}&month=2026-07`); } finally { stop(); }
  const prevSelect = seen.find((s) => s.startsWith("type,amount,transaction_date,source")) || "";
  ok(home.status === 200 && prevSelect.split(",").includes("raw_text"), `11 지난달 조회 칸에 raw_text (${prevSelect})`);
}));
await audit.withClock("2026-07-06", () => audit.fixture(async (fx) => {
  // 11·12: 7월 6일에 만든 가계부 + 6월 29일로 적은 지출 → 7월 6일(월) 지난주 한 장
  fx.db.transactions = fx.db.transactions.filter((r) => r.household_id !== HH);
  for (const h of fx.db.households) if (h.id === HH) h.created_at = "2026-07-06T00:30:00.000Z";
  fx.db.transactions.push({ id: "p2-back", household_id: HH, user_id: "user-bin", type: "expense", amount: 5000, category: "식비", memo: "소급 점심", payment_method: "현금", transaction_date: "2026-06-29", source: "kakao", raw_text: "", created_at: kst("2026-07-06", "10:00") });
  fx.db.transactions.push({ id: "p2-today", household_id: HH, user_id: "user-bin", type: "expense", amount: 3000, category: "식비", memo: "커피", payment_method: "현금", transaction_date: "2026-07-06", source: "kakao", raw_text: "", created_at: kst("2026-07-06", "11:00") });
  const home = await audit.page(fx, `/app?household_id=${HH}&month=2026-07`);
  ok(home.status === 200 && home.html.includes('class="hv2Card hv2Recap"'), "12 만든 날보다 앞 날짜(지난달)로 적은 기록이 있으면 지난주 한 장");
}));
for (const role of ["viewer", "owner"]) {
  await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
    // 13: 방 전용 보기(원래 역할 viewer·owner) — 예산 설정 권유·정기 화면 링크 없음
    seedRich(fx, { clock: "2026-07-16", variant: "nobudget" });
    const upOf = (html) => (/<section class="hv2Card hv2Up"[\s\S]*?<\/section>/.exec(html) || [""])[0];
    const control = await audit.page(fx, `/app?household_id=${HH}&month=2026-07`);
    ok(control.html.includes("예산을 설정하면") && upOf(control.html).includes('href="/reserve-plans'), `13 (대조) 보통 세션에는 두 링크(${role})`);
    for (const m of fx.db.household_members) if (m.household_id === HH && m.user_id === "user-bin") m.role = role;
    fx.env.__AB_ROOM_VIEW = { userId: "user-bin", householdId: HH };
    const room = await audit.page(fx, `/app?household_id=${HH}&month=2026-07`);
    delete fx.env.__AB_ROOM_VIEW;
    const up = upOf(room.html);
    // 조회 역할(viewer)은 앞 판부터 정기 지출을 읽지 않아 ‘앞으로 나갈 돈’ 카드가 없다 — 카드가 있는 역할에서는 카드 안 링크를 본다.
    ok(room.status === 200 && !room.html.includes("예산을 설정하면") && !up.includes("/reserve-plans") && (role === "viewer" || up), `13 방 전용 보기(원래 역할 ${role}): 예산 권유·정기 화면 링크 없음${up ? "(카드 있음)" : "(카드 없음)"}`);
  }));
}

// ── 홈 스크립트(가짜 DOM에서 실제 자산 글자를 실행) ────────────────
function harness({ hide = false, seen = "0", hh = HH, rows = [], labels = [], chart = null, store = null } = {}) {
  const queue = [];
  const observers = [];
  class El {
    constructor(tag = "div", attrs = {}) {
      this.nodeType = 1; this.tagName = tag.toUpperCase(); this.a = new Map(); this.cls = new Set(); this.kids = []; this.style = {}; this.ls = {};
      this.dataset = {}; this.textContent = ""; this.hidden = false; this.clientWidth = 310; this.offsetWidth = 120; this.q = new Map(); this.tabIndex = -1;
      for (const [k, v] of Object.entries(attrs)) this.setAttribute(k, v);
    }
    get className() { return [...this.cls].join(" "); }
    set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
    get classList() { const s = this.cls; return { add: (...c) => c.forEach((x) => s.add(x)), remove: (...c) => c.forEach((x) => s.delete(x)), contains: (c) => s.has(c) }; }
    getAttribute(n) { return this.a.has(n) ? this.a.get(n) : null; }
    hasAttribute(n) { return this.a.has(n); }
    setAttribute(n, v) { if (n === "class") { this.className = v; return; } this.a.set(n, String(v)); queue.push({ type: "attributes", target: this, attributeName: n }); }
    removeAttribute(n) { this.a.delete(n); queue.push({ type: "attributes", target: this, attributeName: n }); }
    appendChild(c) { this.kids.push(c); return c; }
    querySelector(s) { return (this.q.get(s) || [])[0] || null; }
    querySelectorAll(s) { return this.q.get(s) || []; }
    addEventListener(t, fn) { (this.ls[t] ||= []).push(fn); }
    fire(t, e = {}) { for (const fn of this.ls[t] || []) fn({ preventDefault() {}, ...e }); }
    getBoundingClientRect() { return { left: 0, width: this.clientWidth }; }
    set innerHTML(v) { this._html = v; if (v === "<b></b><small></small>") { this.firstChild = new El("b"); this.lastChild = new El("small"); } }
    get innerHTML() { return this._html || ""; }
  }
  const htmlEl = new El("html");
  if (hide) htmlEl.a.set("data-ab-hide-amounts", "");
  const root = new El("div", { class: "hv2", "data-hv2-hh": hh, "data-hv2-seen": seen });
  const rowEls = rows.map((c) => { const art = new El("article", { class: "v8-tx", "data-c": String(c) }); const b = new El("b"); art.q.set(".v8-tx-main b", [b]); return art; });
  root.q.set("#feed article.v8-tx[data-c]", rowEls);
  const labelEls = labels.map((l) => new El("ol", { "aria-label": l }));
  root.q.set("[aria-label]", labelEls);
  let plot = null, fig = null;
  if (chart) {
    fig = new El("figure", { class: "hv2Chart" });
    Object.assign(fig.dataset, chart);
    plot = new El("div", { class: "hv2Plot", "aria-label": "요약 문장 845,400원" });
    fig.q.set(".hv2Plot", [plot]);
    root.q.set(".hv2Chart", [fig]);
  }
  queue.length = 0;
  const timers = new Map(); let tid = 0; let now = 0;
  const fakeSet = (fn, ms) => { tid += 1; timers.set(tid, { fn, at: now + ms }); return tid; };
  const fakeClear = (id) => { timers.delete(id); };
  const advance = (ms) => { now += ms; for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); } };
  class MO { constructor(cb) { this.cb = cb; } observe(target, opts) { observers.push({ cb: this.cb, target, opts }); } }
  const flush = () => {
    for (let round = 0; queue.length && round < 20; round += 1) {
      const recs = queue.splice(0);
      for (const o of observers) {
        const filter = o.opts.attributeFilter || [];
        const mine = recs.filter((r) => (r.type === "childList" ? !!o.opts.childList && o.target === root : filter.includes(r.attributeName) && (o.opts.subtree ? r.target !== htmlEl : r.target === o.target)));
        if (mine.length) o.cb(mine);
      }
    }
    return queue.length === 0;
  };
  const storage = store || (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; })();
  const doc = { documentElement: htmlEl, prerendering: false, querySelector: (s) => (s === ".hv2" ? root : null), createElement: (t) => new El(t), addEventListener() {} };
  new Function("document", "window", "navigator", "MutationObserver", "setTimeout", "clearTimeout", js)(doc, { localStorage: storage }, {}, MO, fakeSet, fakeClear);
  return { El, root, htmlEl, rowEls, labelEls, plot, fig, flush, queue, advance, storage };
}
{ // 7: 공통 스크립트가 홈 스크립트 뒤에 단 행 이름도 가린다(가리기 켠 채 연 홈 · 껐다 켜기)
  const h = harness({ hide: true, labels: ["날마다 지출: 7월 14일 2,000원 직접 기록"] });
  h.flush();
  ok(h.labelEls[0].getAttribute("aria-label") === "날마다 지출: 7월 14일 금액 가림 직접 기록", `7 처음 있던 이름표 가림 (${h.labelEls[0].getAttribute("aria-label")})`);
  const row = new h.El("summary");
  row.setAttribute("aria-label", "카페, 7월 3일, -28,600원, 수정·삭제 상세 보기");
  const settled = h.flush();
  ok(settled && row.getAttribute("aria-label") === "카페, 7월 3일, 금액 가림, 수정·삭제 상세 보기", `7 뒤에 단 행 이름 가림 (${row.getAttribute("aria-label")})`);
  const added = new h.El("summary", { "aria-label": "점심, 7월 4일, -9,000원, 상세 보기" });
  h.queue.length = 0;
  const box = new h.El("article"); box.q.set("[aria-label]", [added]);
  h.queue.push({ type: "childList", target: h.root, addedNodes: [box] });
  h.flush();
  ok(added.getAttribute("aria-label") === "점심, 7월 4일, 금액 가림, 상세 보기", "7 새로 붙은 행의 이름도 가림");
  h.htmlEl.removeAttribute("data-ab-hide-amounts"); h.flush();
  ok(row.getAttribute("aria-label") === "카페, 7월 3일, -28,600원, 수정·삭제 상세 보기" && h.labelEls[0].getAttribute("aria-label").includes("2,000원"), "7 가리기를 끄면 원래 이름");
  row.setAttribute("aria-label", "카페, 7월 3일, -30,000원, 수정·삭제 상세 보기"); h.flush();
  h.htmlEl.setAttribute("data-ab-hide-amounts", ""); h.flush();
  ok(row.getAttribute("aria-label") === "카페, 7월 3일, 금액 가림, 수정·삭제 상세 보기", "7 다시 켜면 가장 최근 이름을 가림");
  h.htmlEl.removeAttribute("data-ab-hide-amounts"); h.flush();
  ok(row.getAttribute("aria-label") === "카페, 7월 3일, -30,000원, 수정·삭제 상세 보기", "7 다시 끄면 가장 최근 원래 이름");
}
{ // 14: 처음 연 빈 가계부도 기준(0)을 적는다 → 첫 기록에 ‘새로’
  const store = (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; })();
  harness({ seen: "0", rows: [], store });
  ok(store.m.get(`hv2.seenMs.${HH}`) === "0", "14 빈 가계부 처음 열기 = 기준 0 저장");
  const second = harness({ seen: "1784160000000", rows: [1784160000000], store });
  ok(second.rowEls[0].cls.has("is-new"), "14 그 뒤 첫 기록에 ‘새로’");
  const fresh = harness({ seen: "1784160000000", rows: [1784160000000] });
  ok(!fresh.rowEls[0].cls.has("is-new") && fresh.storage.m.get(`hv2.seenMs.${HH}`) === "1784160000000", "14 기록 있는 가계부 처음 열기 = 표 없이 기준만");
  // 두 탭: 이 탭이 읽은 뒤 다른 탭이 더 늦은 기준(3000)을 적고, 이 탭(응답 기준 2500)이 나중에 적는 차례
  const m = new Map([[`hv2.seenMs.${HH}`, "2000"]]);
  let reads = 0;
  const race = { getItem: (k) => { reads += 1; const v = m.has(k) ? m.get(k) : null; if (reads === 1) m.set(k, "3000"); return v; }, setItem: (k, v) => m.set(k, String(v)), m };
  harness({ seen: "2500", rows: [2500], store: race });
  ok(m.get(`hv2.seenMs.${HH}`) === "3000", `14 기준이 뒤로 가지 않음(3000 → ${m.get(`hv2.seenMs.${HH}`)})`);
}
const series16 = Array.from({ length: 16 }, (_, i) => (i + 1) * 6000);
{ // 16: 예상선 없이 예산선만 말일까지 — End 로 31일까지 짚는다
  const h = harness({ chart: { days: "31", today: "16", total: "200000", min: "0", span: "200000", s: series16.join(","), p: "", f: "", m: "7월" } });
  ok(h.plot.getAttribute("aria-valuemax") === "31", `16 짚는 끝 = 31일 (${h.plot.getAttribute("aria-valuemax")})`);
  h.plot.fire("keydown", { key: "End" });
  const text = h.plot.getAttribute("aria-valuetext") || "";
  ok(h.plot.getAttribute("aria-valuenow") === "31" && text.includes("고르게 쓸 때 200,000원") && !text.includes("쓴 돈 "), `16 31일 = 고르게 쓸 때 200,000원 (${text})`);
  const mark = h.plot.kids.find((k) => k.className === "hv2Mark");
  ok(mark && mark.style.visibility === "" && Number.parseFloat(mark.style.top) < 10, `16 점은 예산선 위(${mark && mark.style.top})`);
}
{ // 16-b(적용분 재검토): 그림 좌표가 같아 선을 뺀 예상(실적 314,990원 · 예상 315,010원)도 End 로 말일을 짚으면 실적과 예상을 함께 읽는다
  const series = Array.from({ length: 31 }, (_, i) => (i === 30 ? 314990 : (i + 1) * 10000));
  const html = chart.renderHomeV2ChartV229150({ days: 31, series, prev: [], path: [[31, 315010]], total: 2000000, todayValue: 314990, isCurrent: true, basis: "total", runOutDay: null }, { monthLabel: "8월" });
  const plotTag = (/<figure class="hv2Chart[^>]*>/.exec(html) || [""])[0];
  const plotData = Object.fromEntries([...plotTag.matchAll(/ data-([a-z]+)="([^"]*)"/g)].map((found) => [found[1], found[2]]));
  const h = harness({ chart: plotData });
  h.plot.fire("keydown", { key: "End" });
  const endText = h.plot.getAttribute("aria-valuetext") || "";
  ok(plotData.f === "315010" && endText.includes("314,990원") && endText.includes("약 32만 원"), `16-b End 로 말일을 짚으면 실적과 예상을 함께 읽는다(${endText})`);
}
{ // 17: 손을 뗀 뒤 2.2초 안에 다른 탭에서 가리기를 바꿔도 처음으로 돌아간다
  const h = harness({ chart: { days: "31", today: "16", total: "200000", min: "0", span: "200000", s: series16.join(","), p: "", f: "", m: "7월" } });
  h.plot.fire("pointerdown", { clientX: 100, pointerType: "touch" });
  h.plot.fire("pointerup", { pointerType: "touch" });
  h.advance(1000);
  h.htmlEl.setAttribute("data-ab-hide-amounts", ""); h.flush();
  ok(h.plot.cls.has("is-scrub") && (h.plot.getAttribute("aria-valuetext") || "").includes("금액 가림"), "17 가리기를 바꾸면 고른 날 글만 다시 씀");
  h.advance(1300);
  ok(!h.plot.cls.has("is-scrub") && h.plot.getAttribute("aria-valuenow") === "16", "17 2.2초 뒤 처음(오늘)으로");
}

}

// ════ 3부: 자산·링크 ═════════════════════════════════════════════════
await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
  seedRich(fx, { clock: "2026-07-16" });
  const home = await audit.page(fx, `/app?household_id=${HH}&month=2026-07`);
  const cssHref = (home.html.match(/<link[^>]* href="(\/assets\/home-v\d+\.css)"[^>]*>/) || [])[1] || "";
  const jsSrc = (home.html.match(/<script[^>]* src="(\/assets\/home-v\d+\.js)"[^>]*><\/script>/) || [])[1] || "";
  ok(cssHref && jsSrc, `3부 홈은 화면 CSS·스크립트를 자산 둘로 싣는다(${cssHref || "-"} · ${jsSrc || "-"})`);
  ok(![...home.html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].some((m) => /\.hv2[A-Za-z]/.test(m[1])), "3부 홈 HTML 안에 새 홈 규칙(.hv2…)을 인라인으로 싣지 않는다");
  for (const [href, body, type] of [[cssHref, css, "text/css"], [jsSrc, js, "javascript"]]) {
    if (!href) { ok(false, `3부 자산 주소 없음(${type})`); continue; }
    const response = await audit.app.fetch(new Request(`${audit.BASE}${href}`), fx.env, audit.ctx);
    const got = await response.text();
    ok(response.status === 200 && got === body, `3부 ${href} = 모듈이 만든 글 그대로(${got.length} 자)`);
    ok(String(response.headers.get("content-type") || "").includes(type), `3부 ${href} 종류 ${type}`);
    ok(/max-age=31536000/.test(response.headers.get("cache-control") || "") && /immutable/.test(response.headers.get("cache-control") || ""), `3부 ${href} 1년 캐시·immutable`);
  }
  const tab = await audit.page(fx, `/app?household_id=${HH}&month=2026-07&tab=transactions`);
  ok(tab.status === 200 && !tab.html.includes('class="hv2Card'), "3부 거래내역 탭에는 새 홈 카드가 없다(손대지 않은 화면)");
}));

// ════ 4부: 적용 판에서 등록 검사를 새 홈에 맞추다 나온 결함의 재현 장면 ═══════════════
{
  const heroOf = (html) => (/<section class="hv2Card hv2Hero[^"]*"[\s\S]*?<\/section>/.exec(html) || [""])[0];
  const textOf = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  // (가) 예산이 없는 달의 지출 합이 음수: 큰 숫자에 음수를 올리지 않고 요약 카드처럼 ‘돌아온 돈’ + 크기
  await audit.withClock("2026-08-20", () => audit.fixture(async (fx) => {
    fx.db.transactions.push({ id: "p4-back", household_id: HH, user_id: "user-bin", type: "expense", amount: -12000, category: "식비", memo: "환불", payment_method: "카드", transaction_date: "2026-08-03", source: "web", raw_text: "", created_at: kst("2026-08-03", "10:00") });
    const home = await audit.page(fx, `/app?month=2026-08&household_id=${HH}`);
    const hero = heroOf(home.html);
    ok(hero.includes(">이번 달 돌아온 돈</h2>") && hero.includes('data-ab-num="12000"') && />12,000<\/b><small>원<\/small>/.test(hero), "4부 (가) 음수 달의 머리 카드 = ‘이번 달 돌아온 돈’ 12,000원");
    ok(!/-12,000|data-ab-num="-12000"/.test(hero), "4부 (가) 머리 카드에 음수 금액 없음");
    ok(hero.includes('class="hv2Chart') && /aria-label="[^"]*오늘까지 돌아온 돈 12,000원/.test(hero), "4부 (가) 음수 달에도 흐름 그래프가 있고 요약은 ‘돌아온 돈’");
    ok(/돌아온 돈[\s\S]{0,80}12,000/.test((/<section class="homeSummary"[\s\S]*?<\/section>/.exec(home.html) || [""])[0]), "4부 (가) 요약 카드와 같은 말");
  }));
  // (나) 지난 달을 볼 때도 예산을 넘긴 달은 ‘넘음’ 을 단다(다 씀·빠듯·여유는 이번 달의 말)
  await audit.withClock("2026-08-15", () => audit.fixture(async (fx) => {
    seedRich(fx, { variant: "over" });
    const past = heroOf((await audit.page(fx, `/app?month=2026-07&household_id=${HH}`)).html);
    ok(/class="hv2Card hv2Hero is-over"/.test(past) && past.includes('class="hv2Chip is-over">예산을 넘었어요<'), "4부 (나) 지난 달의 넘긴 예산: 상태 표");
    ok(/<div class="hv2Say is-over"><p class="hv2Money">예산을 [\d,]+원 넘었어요\.<\/p><\/div>/.test(past), "4부 (나) 지난 달의 넘긴 예산: 문장");
    ok(!past.includes("하루 ") && !past.includes("오늘 쓴 돈"), "4부 (나) 지난 달에는 하루 금액·오늘 쓴 돈 없음");
  }));
  await audit.withClock("2026-08-15", () => audit.fixture(async (fx) => {
    seedRich(fx, {});
    const past = heroOf((await audit.page(fx, `/app?month=2026-07&household_id=${HH}`)).html);
    ok(/class="hv2Card hv2Hero"/.test(past) && !past.includes("hv2Chip") && !past.includes("hv2Say"), "4부 (나) 지난 달의 예산 안: 상태 표·문장 없음");
  }));
  // (다) 지난달 날짜로 방금 들어온 카톡 기록의 한마디: 조회 칸만 돌려받는 운영에서도 메모가 이름이다(원문에서 만든 이름이 아님)
  await audit.withClock("2026-08-01", () => audit.fixture(async (fx) => {
    const before = new Set(fx.db.transactions.map((row) => row.id));
    audit.putSetting(fx, "kakao_selected_household_v2251:user-bin", HH);
    await audit.skill(fx, "어제 스타벅스 커피 4500원 삼성카드");
    const saved = fx.db.transactions.filter((row) => !before.has(row.id));
    ok(saved.length === 1 && saved[0].transaction_date === "2026-07-31" && saved[0].memo, `4부 (다) 장면: 어제 날짜 기록 한 건(${saved.length} · ${saved[0]?.transaction_date} · ${saved[0]?.memo})`);
    for (const row of saved) row.created_at = "2026-08-01T02:55:00.000Z";
    const seen = [];
    for (const honor of [false, true]) {
      fx.db.__honor_select = honor;
      const html = (await audit.page(fx, `/app?month=2026-08&household_id=${saved[0]?.household_id || HH}`)).html;
      seen.push(textOf((/<div class="hv2Msg">[\s\S]*?<\/div>/.exec(html) || [""])[0]));
    }
    fx.db.__honor_select = false;
    ok(seen[0] && seen[0] === seen[1], `4부 (다) 한마디가 조회 칸만 돌려받아도 같다(${seen[1]})`);
    ok(seen[1].includes(`${saved[0]?.memo} 4,500원`) && !seen[1].includes("삼성카드"), "4부 (다) 한마디의 이름 = 메모(원문의 결제수단 낱말 없음)");
  }));
  // (라) 예산을 못 읽은 홈: 까닭 한 줄(거짓 ‘없음·설정하면’ 을 말하지 않는다)
  await audit.withClock("2026-07-16", () => audit.fixture(async (fx) => {
    seedRich(fx, {});
    const stop = audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/rest/v1/accountbook_budgets") ? audit.failure() : null));
    let home;
    try { home = await audit.page(fx, `/app?month=2026-07&household_id=${HH}`); } finally { stop(); }
    const hero = heroOf(home.html);
    ok(hero.includes("<b>확인 불가</b>") && hero.includes('<div class="hv2Say"><p>예산을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</p></div>'), "4부 (라) 예산을 못 읽은 홈: ‘확인 불가’ + 까닭 한 줄");
    ok(!hero.includes("예산을 설정하면") && !hero.includes(">없음<") && !hero.includes("hv2Chip"), "4부 (라) 못 읽은 홈은 설정 권유·‘없음’·상태 표를 말하지 않음");
  }));
  // (마) 말일의 흐름 그래프: 더 나아갈 날이 없으면 ‘이대로면’ 선도 범례도 없다
  await audit.withClock("2026-07-31", () => audit.fixture(async (fx) => {
    seedRich(fx, { variant: "over" });
    const hero = heroOf((await audit.page(fx, `/app?month=2026-07&household_id=${HH}`)).html);
    const proj = (/<polyline class="hv2Proj" points="([^"]*)"/.exec(hero) || [])[1] || "";
    const distinct = new Set(proj.split(" ").filter(Boolean));
    ok(hero.includes('class="hv2Chart') && (proj ? distinct.size > 1 : true), `4부 (마) 말일: 길이 0 인 ‘이대로면’ 선 없음(${proj || "선 없음"})`);
    ok(hero.includes('class="hv2KeyProj"') === Boolean(proj), "4부 (마) 범례의 ‘이대로면’ 은 선이 있을 때만");
  }));
  {
    const flat = chart.renderHomeV2ChartV229150({ days: 31, series: Array.from({ length: 31 }, (_, i) => (i + 1) * 1000), prev: [], path: [[31, 31000]], total: 50000, todayValue: 31000, isCurrent: true, basis: "total", runOutDay: null }, { monthLabel: "7월" });
    ok(!flat.includes("hv2Proj") && !flat.includes("hv2KeyProj") && !flat.includes("data-f="), "4부 (마) 오늘 점 하나뿐인 길은 그리지 않는다(선·범례·짚기 값)");
    const jump = chart.renderHomeV2ChartV229150({ days: 31, series: Array.from({ length: 31 }, (_, i) => (i + 1) * 1000), prev: [], path: [[31, 36000]], total: 50000, todayValue: 31000, isCurrent: true, basis: "total", runOutDay: null }, { monthLabel: "7월" });
    ok(jump.includes("hv2Proj") && jump.includes("hv2KeyProj"), "4부 (마) 말일에 반영 대기 지출로 값이 다르면 그린다");
    const back = chart.renderHomeV2ChartV229150({ days: 31, series: [0, 0, -5000, -5000], prev: [-2000, -2000, -2000, -3000], path: [], total: 0, todayValue: -5000, isCurrent: true, basis: "" }, { monthLabel: "7월", prevLabel: "6월" });
    ok(back.includes("오늘까지 돌아온 돈 5,000원") && back.includes("6월 같은 날까지 돌아온 돈 3,000원") && !/쓴 돈 -|까지 -/.test(back), "4부 (가) 그래프 요약: 음수 누계는 ‘돌아온 돈’");
  }
  // (바) 가로 넘침: 한 칸짜리 격자의 칸이 자식의 가장 긴 낱말만큼 넓어지지 않는다
  ok(/\.hv2\{[^}]*display:grid;grid-template-columns:minmax\(0,1fr\)/.test(css) && css.includes(".hv2>*{min-width:0}"), "4부 (바) 새 홈 격자의 칸 최소 폭 0");
  // (사) 그래프 보조선·강제 색 모드·아이콘 표기
  {
    // 셸 토큰의 값(assets/accountbook-shell-css.js): 흐린 글자·카드 면·브랜드(파랑·초록·보라·호박) — 밝게 / 어둡게.
    const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const mix = (fg, bg, a) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join("");
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const fillShare = Number((/\.hv2Area\{fill:color-mix\(in srgb,var\(--hv-brand\) (\d+)%,transparent\)\}/.exec(css) || [])[1]) / 100;
    const themes = [["밝게", "#5f6b7a", "#ffffff", ["#3182f6", "#157a54", "#7c3aed", "#b45309"]], ["어둡게", "#b3bdc9", "#1e2026", ["#4e96fa", "#3baa7c", "#8b5cf6", "#d97706"]]];
    const low = [];
    // 적용되는 값이 아래에서 읽는 그 규칙의 값인지(적용분 재검토 — --hv-mut 을 다른 색으로 바꾸거나 더 구체적인 규칙으로 불투명도를 덮어도 통과했다):
    // 뿌리(.hv2)가 세 토큰을 셸 토큰으로 한 번씩만 정하고, 세 클래스와 면(.hv2Area)을 건드리는 규칙은 바탕 규칙 + 넘긴 달의 면 + 강제 색 규칙뿐이다.
    const rootRule = (/\.hv2\{([^}]*)\}/.exec(css) || [])[1] || "";
    const defCount = (token) => (css.match(new RegExp(`${token}\\s*:`, "g")) || []).length;
    if (!(rootRule.includes("--hv-mut:var(--ab12-muted,#5f6b7a);") && rootRule.includes("--hv-brand:var(--ab12-brand,#3182f6);") && rootRule.includes("--hv-surf:var(--ab12-surface,#fff);") && rootRule.includes("--hv-over:var(--ab12-gauge-over,#b91c1c);")
      && ["--hv-mut", "--hv-brand", "--hv-surf", "--hv-over"].every((token) => defCount(token) === 1))) low.push("뿌리 토큰(--hv-mut·--hv-brand·--hv-surf·--hv-over)이 셸 토큰으로 한 번씩 정해지지 않음");
    const rulesOf = (name) => (css.match(new RegExp(`[^{}]*\\.${name}(?![A-Za-z0-9_-])[^{}]*\\{[^}]*\\}`, "g")) || []).map((rule) => rule.trim());
    const FORCED_LINES = ".hv2Even,.hv2Cap,.hv2Prev{stroke:GrayText;stroke-opacity:1}";
    for (const name of ["hv2Even", "hv2Cap", "hv2Prev"]) {
      const stray = rulesOf(name).filter((rule) => rule !== FORCED_LINES && !rule.startsWith(`.${name}{`));
      if (rulesOf(name).length !== 2 || stray.length) low.push(`${name}: 바탕 규칙·강제 색 규칙 밖의 규칙 ${stray.map((rule) => rule.slice(0, 50)).join(" / ") || rulesOf(name).length}`);
    }
    const overShare = Number((/\.hv2Hero\.is-over \.hv2Area\{fill:color-mix\(in srgb,var\(--hv-over\) (\d+)%,transparent\)\}/.exec(css) || [])[1]) / 100;
    if (rulesOf("hv2Area").length !== 3 || !(overShare > 0) || !rulesOf("hv2Area").includes(".hv2Area{fill:none}")) low.push(`hv2Area: 규칙 ${rulesOf("hv2Area").length}개(바탕·넘긴 달·강제 색이어야 한다)`);
    // 넘긴 달은 면이 붉게 바뀐다(셸 토큰 --ab12-gauge-over: 밝게 #b91c1c · 어둡게 #f87171) — 그 위에서도 3:1.
    for (const [theme, mut, surf, over] of [["밝게", "#5f6b7a", "#ffffff", "#b91c1c"], ["어둡게", "#b3bdc9", "#1e2026", "#f87171"]]) {
      for (const name of ["hv2Even", "hv2Cap", "hv2Prev"]) {
        const alphaOver = Number((/stroke-opacity:(\.\d+|1)/.exec((new RegExp(`\\.${name}\\{([^}]*)\\}`).exec(css) || [])[1] || "") || [])[1]);
        const bg = mix(over, surf, overShare || 0);
        const value = ratio(mix(mut, bg, alphaOver || 0), bg);
        if (!(value >= 3)) low.push(`${name} ${theme} 넘긴 달의 면 ${Number(value).toFixed(2)}`);
      }
    }
    for (const name of ["hv2Even", "hv2Cap", "hv2Prev"]) {
      const rule = (new RegExp(`\\.${name}\\{([^}]*)\\}`).exec(css) || [])[1] || "";
      const alpha = Number((/stroke-opacity:(\.\d+|1)/.exec(rule) || [])[1]);
      if (!rule.includes("stroke:var(--hv-mut)") || !(alpha > 0)) { low.push(`${name}: 규칙을 읽지 못함`); continue; }
      for (const [theme, mut, surf, brands] of themes) {
        for (const bg of [surf, ...brands.map((brand) => mix(brand, surf, fillShare))]) {
          const value = ratio(mix(mut, bg, alpha), bg);
          if (value < 3) low.push(`${name} ${theme} ${bg} ${value.toFixed(2)}`);
        }
      }
    }
    ok(fillShare > 0 && low.length === 0, `4부 (사) 그래프 보조선(고르게 쓸 때·예산 선·지난달 선)은 카드 면과 누계 아래 채움 위에서 3:1 이상${low.length ? ` — ${low.join(" · ")}` : ""}`);
  }
  ok(/@media \(forced-colors:active\)\{[^@]*\.hv2Dot,\.hv2CatBar i,\.hv2RecapBars i,\.hv2RecapBars li\.is-max i\{forced-color-adjust:none;background:CanvasText\}/.test(css), "4부 (사) 강제 색 모드에서 배경색으로 그린 표시가 남는다(가장 큰 날의 막대 포함 — 더 구체적인 규칙이 덮지 않게)");
  ok(css.startsWith("/*! Lucide icons (lucide-static 1.56.0) ISC"), "4부 (사) 자산 머리의 아이콘 표기");
  // (아) 공개 /demo 의 홈 미리보기 = 새 머리 카드(그래프는 앱 홈과 같은 함수, 꾸밈은 앱 홈 CSS 자산)
  await audit.fixture(async (fx) => {
    const demo = await audit.page(fx, "/demo", { cookie: "" });
    const preview = (/<figure class="pubPreview">[\s\S]*?<\/figure>\s*<\/figure>|<figure class="pubPreview">[\s\S]*?<figcaption>[\s\S]*?<\/figcaption><\/figure>/.exec(demo.html) || [""])[0];
    ok(demo.status === 200 && preview.includes('class="hv2Card hv2Hero"') && !/class="homeBudget|class="homeProgress/.test(demo.html), "4부 (아) /demo 미리보기 = 새 머리 카드(옛 예산 카드 없음)");
    ok(/<link rel="stylesheet" href="\/assets\/home-v\d+\.css"\/>/.test(demo.html), "4부 (아) /demo 가 앱 홈 CSS 자산을 링크한다");
    const series = ((/data-s="([^"]*)"/.exec(preview) || [])[1] || "").split(",").map(Number);
    ok(series.length === 17 && series[series.length - 1] === 225000 && preview.includes("<span>예산 쓴 돈</span><b>225,000원</b>"), `4부 (아) 미리보기 그래프의 오늘 값 = 밑줄의 예산 쓴 돈(${series[series.length - 1]})`);
    ok(preview.includes('<p class="hv2Big"><b>175,000</b><small>원</small></p>') && preview.includes("<p>예산 안 정한 지출 30,000원</p>"), "4부 (아) 미리보기의 큰 숫자·예산 안 정한 지출");
  });
}

// ════ 5부: 적용분 Codex 검토의 재현 장면 ════════════════════════════════════════
{
  const heroOf = (html) => (/<section class="hv2Card hv2Hero[^"]*"[\s\S]*?<\/section>/.exec(html) || [""])[0];
  const tx = (id, date, amount, extra = {}) => ({ id, household_id: HH, user_id: "user-bin", type: "expense", amount, category: "식비", memo: "장보기", payment_method: "카드", transaction_date: date, source: "web", raw_text: "", created_at: kst(date, "10:00"), ...extra });
  const budgetRow = (month, amount) => ({ household_id: HH, month, category: "__total", amount });
  const clearMonth = (fx, month) => {
    fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== HH || String(row.transaction_date || "").slice(0, 7) !== month);
    fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => row.household_id !== HH || row.month !== month);
  };
  // (가) 아직 오지 않은 달: 미리 적은 지출이 예산을 넘어도 ‘넘었어요’ 를 달지 않는다(끝난 달과 이번 달에만)
  await audit.withClock("2026-08-20", () => audit.fixture(async (fx) => {
    clearMonth(fx, "2026-09");
    fx.db.accountbook_budgets.push(budgetRow("2026-09", 10000));
    fx.db.transactions.push(tx("p5-future", "2026-09-20", 17000));
    const hero = heroOf((await audit.page(fx, `/app?month=2026-09&household_id=${HH}`)).html);
    ok(hero.length > 0 && !hero.includes("is-over") && !hero.includes("넘었어요") && !hero.includes("hv2Chip"), "5부 (가) 아직 오지 않은 달에는 초과 상태·문장이 없다");
  }));
  // (나) 환불 차감을 읽지 못한 화면: 차감 전 금액으로는 넘었어도 ‘넘음’ 을 확정하지 않고 까닭을 적는다(끝난 달·이번 달 모두). 상태 표는 어느 경우에도 달지 않는다.
  for (const [clock, label] of [["2026-09-10", "끝난 달"], ["2026-08-20", "이번 달"]]) {
    await audit.withClock(clock, () => audit.fixture(async (fx) => {
      clearMonth(fx, "2026-08");
      fx.db.accountbook_budgets.push(budgetRow("2026-08", 10000));
      fx.db.transactions.push(tx("p5-over", "2026-08-05", 17000));
      fx.env.REFUND_LINKS_ENABLED = "1";
      const sure = heroOf((await audit.page(fx, `/app?month=2026-08&household_id=${HH}`)).html);
      ok(/class="hv2Card hv2Hero is-over"/.test(sure) && sure.includes("7,000원"), `5부 (나) (대조·${label}) 환불 조회가 되면 넘은 달은 ‘넘음’`);
      const stop = audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/rest/v1/accountbook_refund_links") ? audit.failure() : null));
      let unsure;
      try { unsure = heroOf((await audit.page(fx, `/app?month=2026-08&household_id=${HH}`)).html); } finally { stop(); }
      ok(unsure.length > 0 && !unsure.includes("is-over") && !unsure.includes("hv2Chip") && !unsure.includes("넘었어요"), `5부 (나) (${label}) 환불 차감을 못 읽으면 ‘넘음’ 을 확정하지 않는다`);
      ok(unsure.includes('<div class="hv2Say"><p>환불 차감을 확인하지 못했어요. 쓸 수 있는 돈과 사용률은 차감 전 금액으로 셈한 값이에요. 예산이 남았는지는 잠시 뒤 새로고침해 확인해 주세요.</p></div>') && !unsure.includes("모두 썼어요"), `5부 (나) (${label}) 까닭 문장 하나(단정하는 문장 없음)`);
    }));
  }
  await audit.withClock("2026-08-20", () => audit.fixture(async (fx) => {
    clearMonth(fx, "2026-08");
    fx.db.accountbook_budgets.push(budgetRow("2026-08", 10000));
    fx.db.transactions.push(tx("p5-near", "2026-08-05", 9500));
    fx.env.REFUND_LINKS_ENABLED = "1";
    const sure = heroOf((await audit.page(fx, `/app?month=2026-08&household_id=${HH}`)).html);
    ok(sure.includes("hv2Chip") && !sure.includes("환불 차감"), "5부 (나) (대조·거의 다 씀) 환불 조회가 되면 상태 표가 있고 안내는 없다");
    const failRefund = () => audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/rest/v1/accountbook_refund_links") ? audit.failure() : null));
    let stop = failRefund();
    let near;
    try { near = heroOf((await audit.page(fx, `/app?month=2026-08&household_id=${HH}`)).html); } finally { stop(); }
    ok(near.length > 0 && !near.includes("hv2Chip") && !near.includes("is-tight") && !near.includes("is-over"), "5부 (나) (거의 다 씀) 환불 차감을 못 읽으면 상태 표를 달지 않는다");
    ok(near.includes("<p>환불 차감을 확인하지 못했어요. 쓴 돈은 차감 전 금액이에요.</p>") && /class="hv2Say"><p[^>]*>이번 달의 /.test(near), "5부 (나) (거의 다 씀) 평소 문장 + 밑줄에 차감 전 금액 안내");
    fx.db.transactions.push(tx("p5-exact", "2026-08-06", 500));
    stop = failRefund();
    let exact;
    try { exact = heroOf((await audit.page(fx, `/app?month=2026-08&household_id=${HH}`)).html); } finally { stop(); }
    ok(exact.includes("예산이 남았는지는 잠시 뒤 새로고침해 확인해 주세요.") && !exact.includes("모두 썼어요") && !exact.includes("hv2Chip"), "5부 (나) (꼭 다 씀) ‘모두 썼어요’ 대신 까닭 문장");
    ok(!exact.includes("<p>환불 차감을 확인하지 못했어요. 쓴 돈은 차감 전 금액이에요.</p>"), "5부 (나) (꼭 다 씀) 같은 안내를 밑줄에 되풀이하지 않는다");
  }));
  // (다) 오늘 날짜의 음수 지출: 밑줄도 ‘오늘 돌아온 돈’ + 크기(같은 카드의 제목·그래프와 같은 말)
  await audit.withClock("2026-08-20", () => audit.fixture(async (fx) => {
    clearMonth(fx, "2026-08");
    fx.db.transactions.push(tx("p5-today-back", "2026-08-20", -12000, { memo: "환불", source: "kakao" }));
    const hero = heroOf((await audit.page(fx, `/app?month=2026-08&household_id=${HH}`)).html);
    ok(hero.includes("<div><span>오늘 돌아온 돈</span><b>12,000원</b></div>") && !hero.includes("오늘 쓴 돈") && !/-12,000/.test(hero), "5부 (다) 오늘의 음수 지출 = ‘오늘 돌아온 돈 12,000원’");
  }));
  // (라) 말일의 이대로면 선: 값은 달라도 그리는 좌표가 같으면 선·범례를 두지 않는다(값은 요약·짚기에 남는다)
  {
    // 실적 314,990원 · 예상 315,010원: 그림 좌표는 같고(예산 200만 원의 눈금), 읽는 글은 다르다(쓴 돈 314,990원 / 약 32만 원) — 둘이 뒤바뀌면 떨어진다(적용분 재검토).
    const series = Array.from({ length: 31 }, (_, i) => (i === 30 ? 314990 : (i + 1) * 10000));
    const html = chart.renderHomeV2ChartV229150({ days: 31, series, prev: [], path: [[31, 315010]], total: 2000000, todayValue: 314990, isCurrent: true, basis: "total", runOutDay: null }, { monthLabel: "8월" });
    ok(!html.includes("hv2Proj") && !html.includes("hv2KeyProj"), "5부 (라) 그림 좌표가 같은 ‘이대로면’ 길은 선·범례가 없다");
    ok(html.includes('data-f="315010"') && /오늘까지 쓴 돈 314,990원/.test(html) && /이대로면 말일까지 약 32만 원/.test(html), "5부 (라) 그 값은 짚기 값과 요약에 남는다(실적 314,990원 · 예상 약 32만 원)");
  }
  // (마) 면은 0원 기준선에서 닫는다 — 0원 아래로 내려간 날이 있어 기준선이 그림 바닥과 다른 달
  {
    const html = chart.renderHomeV2ChartV229150({ days: 30, series: [5000, -3000, -3000, 2000], prev: [], path: [], total: 0, todayValue: 2000, isCurrent: true, basis: "" }, { monthLabel: "9월" });
    const area = (/<path class="hv2Area" d="([^"]*)"/.exec(html) || [])[1] || "";
    const firstY = (/^M0 ([\d.]+)/.exec(area) || [])[1];
    const closeY = (/L\d+ ([\d.]+)Z$/.exec(area) || [])[1];
    ok(firstY && closeY === firstY && Number(firstY) < 100, `5부 (마) 면의 닫힘 = 0원 기준선(y ${firstY}) — 그림 바닥(100)이 아니다`);
  }
}

// ════ 6부: 적용분 재검토의 재현 장면 ════════════════════════════════════════════
{
  const heroOf = (html) => (/<section class="hv2Card hv2Hero[^"]*"[\s\S]*?<\/section>/.exec(html) || [""])[0];
  const tx = (id, date, amount, extra = {}) => ({ id, household_id: HH, user_id: "user-bin", type: "expense", amount, category: "식비", memo: "장보기", payment_method: "카드", transaction_date: date, source: "web", raw_text: "", created_at: kst(date, "10:00"), ...extra });
  const clearMonth = (fx, month) => {
    fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== HH || String(row.transaction_date || "").slice(0, 7) !== month);
    fx.db.accountbook_budgets = fx.db.accountbook_budgets.filter((row) => row.household_id !== HH || row.month !== month);
  };
  const failRefund = () => audit.intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/rest/v1/accountbook_refund_links") ? audit.failure() : null));
  const withRefundDown = async (fx, path) => { const stop = failRefund(); try { return (await audit.page(fx, path)).html; } finally { stop(); } };
  // (가) 환불 차감을 못 읽은 화면: 빠른 입력·저장 알림이 ‘남은 예산’ 을 말하지 않고, 하루 한도 경고도 달지 않는다
  await audit.withClock("2026-08-20", () => audit.fixture(async (fx) => {
    clearMonth(fx, "2026-08");
    fx.db.accountbook_budgets.push({ household_id: HH, month: "2026-08", category: "식비", amount: 10000 });
    fx.db.transactions.push(tx("p6-a", "2026-08-05", 9900), tx("p6-b", "2026-08-20", 600));
    fx.env.REFUND_LINKS_ENABLED = "1";
    const sure = (await audit.page(fx, `/app?month=2026-08&household_id=${HH}&msg=added`)).html;
    ok(/data-ab-quick-after[^>]*data-has-budget="1"[^>]*>남은 예산 /.test(sure) && /남은 예산 [\d,]+원/.test(sure.replace(/<[^>]*>/g, " ")), "6부 (가) (대조) 환불 조회가 되면 빠른 입력·저장 알림이 남은 예산을 말한다");
    const down = await withRefundDown(fx, `/app?month=2026-08&household_id=${HH}&msg=added`);
    const downText = down.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]*>/g, " ");
    ok(/data-ab-quick-after[^>]*data-remaining="0"[^>]*data-has-budget="0"[^>]*>환불 차감을 확인하지 못해 남은 예산은 보여 드리지 못해요</.test(down), "6부 (가) 빠른 입력의 처음 문장 = 까닭(남은 예산 없음)");
    ok(/data-bsc="[^"]*false[^"]*"/.test(down), "6부 (가) 입력 중 안내의 범위 = 알 수 없음(저장 후 확인)");
    ok(!/남은 예산 [\d,]+원/.test(downText), "6부 (가) 환불 차감을 못 읽은 화면 어디에도 ‘남은 예산 N원’ 이 없다(빠른 입력·저장 알림)");
    ok(!heroOf(down).includes("하루 한도를 넘었어요"), "6부 (가) 하루 한도 경고도 달지 않는다");
  }));
  // (나) 예산이 없는 달: 큰 숫자(그 달 지출)가 차감 전 금액임을 머리 카드 밑줄에 적는다
  await audit.withClock("2026-08-20", () => audit.fixture(async (fx) => {
    clearMonth(fx, "2026-08");
    fx.db.transactions.push(tx("p6-c", "2026-08-05", 9900));
    fx.env.REFUND_LINKS_ENABLED = "1";
    const sure = heroOf((await audit.page(fx, `/app?month=2026-08&household_id=${HH}`)).html);
    const down = heroOf(await withRefundDown(fx, `/app?month=2026-08&household_id=${HH}`));
    ok(sure.includes("이번 달 지출") && !sure.includes("환불 차감"), "6부 (나) (대조) 환불 조회가 되면 안내가 없다");
    ok(down.includes("이번 달 지출") && down.includes("<p>환불 차감을 확인하지 못했어요. 쓴 돈은 차감 전 금액이에요.</p>"), "6부 (나) 예산 없는 달의 머리 카드에도 차감 전 금액 안내");
  }));
  // (다) 홈 구성에서 켠 ‘예산 항목’ 카드: 환불 차감을 못 읽으면 사용률·판정을 내지 않고, 아직 오지 않은 달은 ‘넘었습니다’·경고색을 달지 않는다
  const budgetCardOf = (html) => (/<article class="homeReport[^"]*"><div class="homeReportTop"><span>예산 항목<\/span>[\s\S]*?<\/article>/.exec(html) || [""])[0];
  await audit.withClock("2026-08-20", () => audit.fixture(async (fx) => {
    clearMonth(fx, "2026-08");
    clearMonth(fx, "2026-09");
    fx.db.accountbook_budgets.push({ household_id: HH, month: "2026-08", category: "식비", amount: 10000 }, { household_id: HH, month: "2026-09", category: "식비", amount: 10000 });
    fx.db.transactions.push(tx("p6-d", "2026-08-05", 10500), tx("p6-e", "2026-09-20", 17000));
    fx.env.REFUND_LINKS_ENABLED = "1";
    const sure = budgetCardOf((await audit.page(fx, `/app?month=2026-08&household_id=${HH}`)).html);
    ok(sure.includes("homeReport isOver") && sure.includes("식비 105%") && sure.includes("예산을 넘었습니다"), `6부 (다) (대조) 환불 조회가 되면 넘긴 분류를 말한다(${sure.replace(/<[^>]*>/g, " ").trim().slice(0, 80)})`);
    const down = budgetCardOf(await withRefundDown(fx, `/app?month=2026-08&household_id=${HH}`));
    ok(down.length > 0 && !down.includes("isOver") && !down.includes("isWarn") && !down.includes("105%") && !down.includes("넘었습니다") && down.includes("<b>확인 불가</b>") && down.includes("환불 차감을 확인하지 못해 분류별 사용률은 보여 드리지 못해요"), "6부 (다) 환불 차감을 못 읽으면 ‘예산 항목’ 카드는 확인 불가");
    const future = budgetCardOf((await audit.page(fx, `/app?month=2026-09&household_id=${HH}`)).html);
    ok(future.length > 0 && !future.includes("isOver") && !future.includes("넘었습니다") && future.includes("식비 170%") && future.includes("아직 오지 않은 달이에요. 미리 적은 지출만 센 값이에요"), "6부 (다) 아직 오지 않은 달의 ‘예산 항목’ 카드는 수치만(넘었다고 하지 않는다)");
  }, { homeReports: true }));
  // (라) 오늘 쓴 돈과 돌아온 돈이 같아 합이 0원인 날: ‘아직 없어요’·‘아직’ 이 아니라 0원
  await audit.withClock("2026-08-20", () => audit.fixture(async (fx) => {
    clearMonth(fx, "2026-08");
    fx.db.transactions.push(tx("p6-f", "2026-08-20", 600), tx("p6-g", "2026-08-20", -600, { memo: "환불" }));
    const html = (await audit.page(fx, `/app?month=2026-08&household_id=${HH}`)).html;
    const hero = heroOf(html);
    ok(hero.includes("<div><span>오늘 쓴 돈</span><b>0원</b></div>") && !hero.includes("아직 없어요"), "6부 (라) 합이 0원인 오늘 = ‘오늘 쓴 돈 0원’");
    const week = (/<section class="hv2Card hv2Week[^"]*"[\s\S]*?<\/section>/.exec(html) || [""])[0];
    const todayCell = (/<li[^>]*aria-current="date"[^>]*>[\s\S]*?<\/li>/.exec(week) || [""])[0];
    ok(todayCell.includes("<small>0원</small>") && !todayCell.includes("아직") && /aria-label="[^"]*\(오늘\) 0원/.test(week) && !/aria-label="[^"]*아직 지출 없음/.test(week), `6부 (라) 이번 주의 오늘 칸도 0원(${todayCell.replace(/<[^>]*>/g, " ").trim()})`);
    fx.db.transactions = fx.db.transactions.filter((row) => !["p6-f", "p6-g"].includes(row.id));
    const none = heroOf((await audit.page(fx, `/app?month=2026-08&household_id=${HH}`)).html);
    ok(none.includes("아직 없어요"), "6부 (라) (대조) 지출 기록이 없는 오늘은 ‘아직 없어요’");
  }));
}

const failed = results.filter((r) => !r.ok);
for (const r of failed) console.log(`실패 · ${r.name}`);
assert.equal(failed.length, 0, `홈 개편 검사 실패 ${failed.length}건 / ${results.length}`);
console.log(`홈 개편(흐름이 보이는 장부) 검사 통과 (${results.length} checks)`);
