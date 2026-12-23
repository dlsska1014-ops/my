// V22.9.184 소비 분석의 ‘월급날 기준’ 보기 — 화면(전환 줄·정하기 칸·이동 줄·기간 요약·아래 분석)과 저장. 기간 셈은 validate-v229184-payday-cycle.mjs.
//  · 정하지 않은 사람의 화면은 전환 줄 하나 말고 예전과 같고, 받는 기록에 그 달 뒤의 것이 섞이지 않는다. 정한 사람에게만, 그 가계부의 소비 분석에서만 바뀐다.
//  · 요약의 숫자는 이 파일에서 손으로 더한 값과 견준다. 앞 기간과의 비교는 ‘지난달 같은 날짜’ 까지다.
//  · 내 보기만 바꾸는 저장이라 조회 전용도 되고, 로그인하지 않았거나 그 가계부 사람이 아니면(승인 대기·막힘·방 전용 보기 포함) 저장하지 않는다.
//  · 1일 기준의 DB 요청(9번)과 받는 자료는 앞날에 적어 둔 기록이 몇 건이든 예전과 같다. 월급날 기준에서 기간이 다음 달로 넘어갈 때만 넘어간 날을 이어 읽는다(그 날의 기록 1,000건마다 요청 하나).
//  · 설정을 읽지 못하면 1일 기준으로 그리고 한 줄로 알린다. 저장은 가계부 설정 잠금 안에서 해 겹친 저장이 서로의 값을 되돌리지 않고, 결과를 모르는 저장은 잠금을 남겨 늦게 닿은 쓰기가 뒤에 고른 값을 덮지 않는다.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-10 12:00 KST.
import { app, BASE, beforePaydayViewV229184, ctx, failure, formFields, intercept, page, post, putSetting, settingValue } from "./lib-audit-v22934.mjs";
import { insightBrowser } from "./lib-insight-browser.mjs";
import { suite } from "./lib-save-guard-v229181.mjs";
import { dropSetting, here, HH, ops, sceneWith, setRole, strip, TRIP, watch } from "./lib-monthly-budget-v229183.mjs";
import { makeUserSession } from "../src/modules/auth/user-session.js";
import { insightClientMain } from "../src/modules/client/insight-main.js";
import { PAYDAY_GUIDE_DATE_V229184 } from "../src/modules/public/site-config.js";
import { paydayAddMonthsV229184 as addYm, paydayCompareWindowV229184 as compareWindow, paydayPeriodOfV229184 as periodOf, paydayPeriodV229184 as period } from "../src/modules/domain/payday-cycle-v229184.js";

const { check, assert, show, fail, finish } = suite("V22.9.184 소비 분석 월급날 기준 보기(전환·정하기·이동·요약·아래 분석·저장·권한·호출 수) 검사 통과");
const scene = sceneWith(fail, "2026-12-10 12:00");
const same = (actual, expected, name) => check(() => assert(JSON.stringify(actual) === JSON.stringify(expected), `실제 ${JSON.stringify(actual)?.slice(0, 700)} · 기대 ${JSON.stringify(expected)?.slice(0, 700)}`), name);
const has = (text, parts, name) => check(() => { const missing = [].concat(parts).filter((part) => !String(text).includes(part)); assert(!missing.length, `없는 글 ${show(missing)} · 있는 글 ${String(text).slice(0, 700)}`); }, name);
const hasNot = (text, parts, name) => check(() => { const found = [].concat(parts).filter((part) => String(text).includes(part)); assert(!found.length, `있으면 안 되는 글 ${show(found)}`); }, name);

const key = (hid = HH, uid = "user-bin") => `payday-view:v1:${hid}:${uid}`;
const setView = (fx, on, day = 25, off = "before", hid = HH, uid = "user-bin") => putSetting(fx, key(hid, uid), JSON.stringify({ on, day, off }));
const savedView = (fx, hid = HH, uid = "user-bin") => settingValue(fx, key(hid, uid)) ?? "없음";
const ANALYSIS = `/my/analysis?household_id=${HH}`;

// 지어낸 기록. 월급날 25일(앞 평일) → 지난 기간 10/23~11/24, 이번 기간 11/25~12/23, 다음 월급날 12/24.
const ROWS = [
  ["2026-10-23", "income", 3000000, "급여", "월급"], ["2026-10-24", "expense", 100000, "식비", "장보기"], ["2026-11-01", "expense", 500000, "주거/관리", "월세"], ["2026-11-10", "expense", 40000, "식비", "외식"],
  ["2026-11-11", "expense", 7000, "식비", "점심"], ["2026-11-24", "expense", 3000, "카페/간식", "앞 기간의 마지막 날"], ["2026-11-25", "income", 3000000, "급여", "월급"], ["2026-11-25", "expense", 20000, "식비", "이번 기간의 첫날"],
  ["2026-12-01", "expense", 500000, "주거/관리", "월세"], ["2026-12-05", "expense", 30000, "식비", "장보기"], ["2026-12-10", "expense", 10000, "식비", "오늘"], ["2026-12-20", "expense", 59000, "통신", "미리 적은 요금"],
  ["2026-12-23", "expense", 1000, "보험", "이번 기간의 마지막 날"], ["2026-12-24", "expense", 999, "식비", "다음 기간의 첫날"], ["2027-01-05", "expense", 777, "식비", "다음 달에 미리 적음"], ["2027-02-20", "expense", 555, "식비", "먼 앞날"],
];
const seedRows = (fx, rows = ROWS, hid = HH) => {
  const model = structuredClone(fx.db.transactions[0]);
  fx.db.transactions = [...fx.db.transactions.filter((row) => row.household_id !== hid), ...rows.map(([date, type, amount, category, memo], index) => ({ ...structuredClone(model), id: `cycle-${hid}-${index}`, household_id: hid, user_id: "user-bin", transaction_date: date, type, amount, category, memo, raw_text: memo, payment_method: "현금", source: "web", created_at: `${date}T03:00:00.000Z`, updated_at: `${date}T03:00:00.000Z` }))];
};
const pick = (html, pattern) => (String(html).match(pattern) || [""])[0];
const barOf = (html) => pick(html, /<div class="cycleBar">[\s\S]*?<\/div>(?:<span class="cycleRule">[\s\S]*?<\/span>)?<\/div>/);
const setOf = (html) => pick(html, /<section class="cycleSet"[\s\S]*?<\/section>/);
const navOf = (html) => pick(html, /<nav class="reportMonthNav cycleNav"[\s\S]*?<\/nav>/);
const sumOf = (html) => pick(html, /<section class="reportCockpit cycleSummary"[\s\S]*?<\/section>/);
const noticeOf = (html) => strip(pick(html, /<p class="cycleNotice"[^>]*>[\s\S]*?<\/p>/));
const dataOf = (html) => JSON.parse(html.match(/window\.__INSIGHT__=([\s\S]*?);<\/script>/)[1]);
const LINK = '<link rel="stylesheet" href="/assets/payday-view-v229184.css"/>';
const open = async (fx, query = "", options) => page(fx, `${ANALYSIS}${query}`, options);
const words = (html) => strip(html).replace(/\s+/g, " ").trim();
const fieldsOf = (html) => Object.fromEntries(formFields(html, "/my/payday-view/save").fields);
const rangeOf = (query) => { const asked = new URLSearchParams(query), [from, to] = asked.getAll("transaction_date").map((part) => part.replace(/^(?:gte|lt)\./, "")); return `${from}~${to} ${asked.get("limit")}`; };
const cookieOf = async (fx, uid, options) => `ab_user=${encodeURIComponent(await makeUserSession(fx.env, uid, options))}`;

// ── 1. 정하지 않은 사람: 전환 줄 하나 말고 예전과 같다 ─────────────────────────────────────────────────────────
await scene("1 정하지 않은 화면", async (fx) => {
  seedRows(fx);
  const { html, status } = await open(fx);
  same([status, words(barOf(html)), html.split('class="cycleBar"').length - 1, html.split(LINK).length - 1], [200, "1일 기준 월급날 기준", 1, 1], "1 처음 여는 화면에는 전환 줄 하나와 그 CSS 가 있다");
  same([!!setOf(html), !!navOf(html), !!sumOf(html), noticeOf(html)], [false, false, false, ""], "1 정하기 칸·월급 이동 줄·월급 요약은 없다");
  const bar = barOf(html);
  same([bar.match(/aria-current="true"/g)?.length, /<a href="[^"]*" aria-current="true">1일 기준<\/a>/.test(bar), /<a href="\/my\/analysis\?household_id=house-home&amp;month=2026-12&amp;setup=payday#payday">월급날 기준<\/a>/.test(bar), /<form/.test(bar)], [1, true, true, false], "1 고른 쪽은 1일 기준이고, 월급날 기준은 정하기 칸으로 가는 링크다(정한 적이 없어 저장 단추가 아니다)");
  const data = dataOf(html);
  same([Object.hasOwn(data, "cycle"), Object.hasOwn(data, "end"), data.rows.length, data.rows.some((row) => row[0] >= "2027-01-01"), data.receipt.total, data.receipt.received], [false, false, 14, false, 14, 14], "1 화면에 넘기는 자료에 월급 기간이 없고, 그 달 뒤에 적은 기록과 건수가 섞이지 않는다");
  has(html, ['class="reportMonthNav"', 'id="reportCockpitTitle"'], "1 달 이동 줄과 달 요약은 그대로다");
  // 꺼 둔 화면은 정한 적 없는 화면과 전환 줄만 다르다(반대쪽이 저장 단추가 된다).
  setView(fx, false);
  const offPage = (await open(fx)).html;
  check(() => assert(offPage.replace(barOf(offPage), "") === html.replace(bar, ""), "전환 줄 밖이 다르다"), "1 꺼 둔 화면은 전환 줄 말고 글자까지 같다");
  same([fieldsOf(offPage), words(barOf(offPage)), /<button type="submit" class="secondary">월급날 기준<\/button>/.test(barOf(offPage))], [{ household_id: HH, month: "2026-12", on: "1" }, "1일 기준 월급날 기준", true], "1 꺼 둔 사람의 [월급날 기준] 은 켜기만 보내는 단추다");
  // 앞날 기록이 있어도 없어도 1일 기준의 화면은 같다.
  seedRows(fx, ROWS.filter(([date]) => date < "2027-01-01"));
  const without = (await open(fx)).html;
  check(() => assert(without === offPage, "앞날 기록이 화면을 바꾼다"), "1 그 달 뒤의 기록은 1일 기준 화면을 한 글자도 바꾸지 않는다");
});

// ── 2. 정하기 칸 → 저장 → 월급 기간 ──────────────────────────────────────────────────────────────────
await scene("2 정하기", async (fx) => {
  seedRows(fx);
  const { html } = await open(fx, "&setup=payday"), box = setOf(html), form = fieldsOf(html);
  has(words(box), ["월급날이 며칠인가요?", "닫기", "월급날부터 다음 월급날 전날까지를 한 달로 묶어 보여 드려요. 나에게만 이렇게 보이고, 예산과 정산은 바뀌지 않아요.", "월급날이 쉬는 날이면", "앞 평일에 받아요 다음 평일에 받아요 날짜 그대로 볼게요", "월급날 기준으로 보기"], "2 정하기 칸의 글");
  same([form.household_id, form.month, form.on, form.off, form.day], [HH, "2026-12", "1", "before", ""], "2 처음에는 월급날이 비어 있고 앞 평일이 골라져 있다");
  same([(box.match(/<option /g) || []).length, /<option value="31">말일<\/option>/.test(box), /<select name="day" required>/.test(box), /<section class="cycleSet" id="payday"/.test(box)], [32, true, true, true], "2 월급날은 1일~30일과 말일에서 고르고, 고르지 않으면 브라우저가 막는다");
  same([/aria-current="true">월급날 기준</.test(barOf(html)), barOf(html).match(/aria-current/g).length, /class="cycleSetHead"><h2 id="cycleSetTitle">[^<]*<\/h2><a href="\/my\/analysis\?household_id=house-home&amp;month=2026-12">닫기/.test(box)], [true, 1, true], "2 칸을 열면 전환 줄은 월급날 기준 쪽이 골라져 보이고, [닫기] 는 보던 화면으로 간다");
  const saved = await post(fx, "/my/payday-view/save", { ...form, day: "25" });
  same([saved.status, here(saved.location), savedView(fx)], [303, ANALYSIS, '{"on":true,"day":25,"off":"before"}'], "2 저장하면 지금 기간이 열린다");
  const now = (await open(fx)).html;
  same([!!setOf(now), !!sumOf(now), !!navOf(now), now.includes('id="reportCockpitTitle"'), /class="reportMonthNav"/.test(now)], [false, true, true, false, false], "2 달 이동 줄과 달 요약 자리에 월급 기간의 것이 하나씩 들어간다");
  same(words(barOf(now)), "1일 기준 월급날 기준 월급날 25일 바꾸기", "2 켠 화면의 전환 줄에는 정한 월급날과 [바꾸기] 가 있다");
  same([fieldsOf(now), /<button type="submit" class="secondary">1일 기준<\/button>/.test(barOf(now)), barOf(now).match(/aria-current="true"/g).length], [{ household_id: HH, month: "2026-12", on: "0" }, true, 1], "2 켠 화면의 [1일 기준] 은 끄기만 보내는 단추다(고른 쪽은 하나)");
  const again = (await open(fx, "&setup=payday")).html;
  same([/<option value="25" selected>/.test(setOf(again)), /골라 주세요/.test(setOf(again)), /value="before" checked/.test(setOf(again)), !!sumOf(again), fieldsOf(again).on, fieldsOf(setOf(again))], [true, false, true, true, "0", { household_id: HH, month: "2026-12", on: "1", off: "before", day: "25" }], "2 [바꾸기] 를 열면 지금 월급날과 규칙이 골라져 있고 요약도 그대로 보인다");
  setView(fx, true, 31, "after");
  const last = setOf((await open(fx, "&setup=payday")).html);
  same([(last.match(/ checked/g) || []).length, /value="after" checked/.test(last), /<option value="31" selected>말일</.test(last)], [1, true, true], "2 다음 평일·말일로 정한 사람에게는 그 둘이 골라져 있다");
});

// ── 3. 요약의 숫자 ─────────────────────────────────────────────────────────────────────────────
await scene("3 요약", async (fx) => {
  seedRows(fx); setView(fx, true);
  const live = words(sumOf((await open(fx)).html));
  has(live, ["월급 기간 요약 11월 25일 ~ 12월 23일", "12월 25일은 쉬는 날이라 다음 월급날은 12월 24일 목요일이에요.", "21% 쓴 비율 들어온 돈 3,000,000원 기준", "쓴 돈 · 미리 적은 60,000원 포함 620,000원", "들어온 돈 3,000,000원", "남은 돈 2,380,000원", "다음 월급날 12/24(목) 14일 남음",
    "남은 돈을 다음 월급날까지 나누면 하루 170,000원이에요.", "지난달 10일까지(10/23 ~ 11/10)보다 80,000원 덜 썼어요.", "예산은 1일부터 말일까지 기준이라 여기에는 나오지 않아요. 예산 보기"], "3 진행 중인 기간: 쓴 돈·들어온 돈·남은 돈·남은 날·하루·앞 기간과의 비교");
  hasNot(live, ["환불", "더 쓴 돈", "일째"], "3 해당 없는 글은 없다");
  const past = words(sumOf((await open(fx, "&cycle=2026-10-23")).html));
  has(past, ["10월 23일 ~ 11월 24일", "10월 25일은 쉬는 날이라 10월 23일 금요일부터 셌어요.", "22% 쓴 비율", "쓴 돈 650,000원", "남은 돈 2,350,000원", "하루 평균 쓴 돈 19,697원"], "3 지난 기간: 시작이 밀린 까닭과 하루 평균");
  hasNot(past, ["미리 적은", "나누면 하루", "썼어요", "다음 월급날"], "3 지난 기간에는 남은 날·하루 나누기가 없고, 앞 기간에 기록이 없으면 비교하지 않는다");
  has(words(sumOf((await open(fx, "&cycle=2026-09-23")).html)), ["9월 23일 ~ 10월 22일", "9월 25일은 쉬는 날이라 9월 23일 수요일부터 셌어요. 10월 25일은 쉬는 날이라 10월 22일 목요일까지 셌어요."], "3 지난 기간은 끝이 밀린 까닭도 ‘까지 셌어요’ 로 말한다");
  seedRows(fx, [...ROWS, ["2026-10-01", "expense", 500000, "주거/관리", "월세"]]);
  has(words(sumOf((await open(fx, "&cycle=2026-10-23")).html)), "앞 기간(9/23 ~ 10/22)보다 150,000원 더 썼어요.", "3 끝난 기간은 앞 기간 전체와 견주고 그렇게 말한다"); seedRows(fx);
  const link = sumOf((await open(fx)).html);
  has(link, ['href="/app?month=2026-12&amp;household_id=house-home&amp;view=calendar#calendar"', 'href="/budgets?month=2026-12&amp;household_id=house-home"', "--report-rate:21%"], "3 달력·예산 링크는 그 달로 간다");
});
await scene("3 수입이 없는 기간", async (fx) => {
  seedRows(fx, ROWS.filter(([, type]) => type !== "income")); setView(fx, true);
  const live = words(sumOf((await open(fx)).html)), past = words(sumOf((await open(fx, "&cycle=2026-10-23")).html));
  has(live, ["16일째 29일 가운데 11월 25일부터", "들어온 돈 적은 수입 없음", "남은 돈 –", "14일 남음", "월급을 수입으로 적어 두면 남은 돈과 하루에 쓸 수 있는 돈도 보여 드려요.", "80,000원 덜 썼어요."], "3 수입을 적지 않은 기간은 지난 날수를 보이고, 0원을 남은 돈으로 말하지 않는다");
  has(past, ["33일 이 기간", "들어온 돈 적은 수입 없음", "월급을 수입으로 적어 두면 남은 돈도 보여 드려요."], "3 지난 기간도 같다");
  hasNot(live + past, ["%", "나누면 하루"], "3 비율과 하루 나누기는 없다");
});
await scene("3 더 쓴 기간·같은 금액·큰 비율", async (fx) => {
  setView(fx, true);
  seedRows(fx, [["2026-10-24", "expense", 90000, "식비", "가"], ["2026-11-25", "income", 50000, "급여", "월급"], ["2026-12-02", "expense", 90000, "식비", "나"]]);
  const over = words(sumOf((await open(fx)).html));
  has(over, ["180% 쓴 비율", "더 쓴 돈 40,000원", "지난달 10일까지(10/23 ~ 11/10)과 같은 금액을 썼어요."], "3 들어온 돈보다 더 쓴 기간");
  hasNot(over, ["나누면 하루", "-40,000", "남은 돈"], "3 더 쓴 기간에는 하루 나누기도 음수 금액도 없다");
  seedRows(fx, [["2026-11-25", "income", 100, "급여", "월급"], ["2026-12-02", "expense", 90000, "식비", "나"], ["2026-10-25", "expense", 1000, "식비", "가"]]);
  has(words(sumOf((await open(fx)).html)), ["999%+ 쓴 비율", "89,000원 더 썼어요."], "3 비율은 999% 넘게 적지 않는다");
  seedRows(fx, [["2026-11-25", "income", 90500, "급여", "월급"], ["2026-12-02", "expense", 90000, "식비", "나"]]);
  hasNot(words(sumOf((await open(fx)).html)), ["나누면 하루"], "3 하루 몫이 100원이 안 되면 말하지 않는다");
});
await scene("3 미리 적은 수입", async (fx) => {
  seedRows(fx, [["2026-11-25", "expense", 4000, "식비", "가"], ["2026-12-10", "income", 1000000, "급여", "오늘 받음"], ["2026-12-22", "income", 2000000, "급여", "미리 적음"]]); setView(fx, true);
  has(words(sumOf((await open(fx)).html)), ["들어온 돈 · 미리 적은 2,000,000원 포함 3,000,000원", "남은 돈 2,996,000원", "하루 214,000원이에요. 미리 적은 수입까지 넣은 금액이에요."], "3 아직 들어오지 않은 수입이 섞이면 들어온 돈과 하루 몫에 그렇게 적는다");
  seedRows(fx, [["2026-11-25", "expense", 4000, "식비", "가"], ["2026-12-10", "income", 3000000, "급여", "오늘 받음"]]);
  hasNot(words(sumOf((await open(fx)).html)), ["미리 적은"], "3 오늘까지 들어온 수입에는 그 말이 없다");
});
await scene("3 가계부를 만든 날", async (fx) => {
  seedRows(fx); setView(fx, true);
  const home = fx.db.households.find((row) => row.id === HH);
  home.created_at = "2026-11-02T00:00:00.000Z";
  has(words(sumOf((await open(fx)).html)), "80,000원 덜 썼어요.", "3 만든 날보다 앞선 기록이 앞 기간 첫날부터 있으면 견준다");
  same(dataOf((await open(fx)).html).cycle.since, "2026-10-23", "3 아래 분석에 넘기는 시작한 날도 가장 이른 기록의 날이다");
  seedRows(fx, ROWS.filter(([date]) => date >= "2026-11-02"));
  hasNot(words(sumOf((await open(fx)).html)), ["썼어요"], "3 앞 기간 가운데에 시작한 가계부는 견주지 않는다(기록하지 않은 날과 견주면 늘 더 쓴 것이 된다)");
});
for (const [when, parts, not] of [
  // 11/24 의 3,000원은 앞 기간에 들지만 지난달 23일까지에는 들지 않는다: 620,000 − 647,000 = 27,000원 덜.
  ["2026-12-23 12:00", ["1일 남음", "내일이 월급날이에요.", "지난달 23일까지(10/23 ~ 11/23)보다 27,000원 덜 썼어요."], ["나누면 하루", "앞 기간("]],
  ["2026-12-24 12:00", ["12월 24일 ~ 1월 24일", "12월 25일은 쉬는 날이라 12월 24일 목요일부터 셌어요.", "32일 남음"], ["썼어요", "내일이"]],
  ["2026-11-25 12:00", ["11월 25일 ~ 12월 23일", "29일 남음", "지난달 25일까지(10/23 ~ 10/25)보다"], ["내일이"]],
]) await scene(`3 ${when}`, async (fx) => { seedRows(fx); setView(fx, true); const text = words(sumOf((await open(fx)).html)); has(text, parts, `3 ${when.slice(0, 10)} 의 요약`); hasNot(text, not, `3 ${when.slice(0, 10)} 에 없는 글`); }, { when });
await scene("3 앞 기간을 다 견주는 진행 중인 날", async (fx) => {
  // 11/1 은 일요일이라 월급날이 11/2 로 밀렸고, 지난달 같은 날짜(10/1)는 앞 기간(9/1~9/30) 뒤다.
  seedRows(fx, [["2026-09-30", "expense", 100, "식비", "앞 기간의 마지막 날"], ["2026-10-01", "expense", 100, "식비", "이번 기간의 첫날"]]); setView(fx, true, 1, "after");
  const text = words(sumOf((await open(fx)).html));
  has(text, ["10월 1일 ~ 11월 1일", "1일 남음", "앞 기간(9/1 ~ 9/30)과 같은 금액을 썼어요."], "3 앞 기간의 끝까지 다 견주면 ‘앞 기간’ 이라고 적는다");
  hasNot(text, ["지난달"], "3 9월 30일을 ‘지난달 30일’ 이라고 하지 않는다(11월 1일의 지난달은 10월이다)");
}, { when: "2026-11-01 12:00" });
await scene("3 달을 넘기는 기간", async (fx) => {
  seedRows(fx); setView(fx, true);
  const { html } = await open(fx), data = dataOf(html);
  has(words(sumOf(html)), ["12월 24일 ~ 1월 24일", "쓴 돈 · 미리 적은 777원 포함 1,776원", "28일 남음"], "3 다음 달로 넘어가는 기간은 다음 달에 미리 적은 기록까지 센다");
  const dates = data.rows.map((row) => row[0]);
  same([data.month, data.end, dates[0], dates.join() === [...dates].sort().reverse().join(), data.rows.length, data.receipt.total], ["2026-12", "2027-01-24", "2027-01-05", true, 15, 15], "3 아래 분석에도 그 기간의 끝까지 새 날짜부터 넘긴다(그 뒤의 기록은 뺀다)");
}, { when: "2026-12-28 12:00" });
await scene("3 해가 다른 기간·환불", async (fx) => {
  seedRows(fx, [["2025-11-25", "expense", 4000, "식비", "나"], ["2025-12-24", "income", 1000000, "급여", "월급"], ["2026-01-03", "expense", 5000, "식비", "가"]]); setView(fx, true);
  const old = await open(fx, "&cycle=2025-12-24"), older = await open(fx, "&cycle=2025-11-25");
  has(words(sumOf(old.html)), ["2025년 12월 24일 ~ 1월 22일", "쓴 돈 5,000원"], "3 해가 다른 지난 기간에는 해를 적는다");
  same([old, older].map(({ html }) => [(navOf(html).match(/<option /g) || []).length, (navOf(html).match(/<option [^>]*selected>[^<]*</) || [])[0]]), [[12, '<option value="2025-12-24" selected>2025년 12/24 ~ 1/22<'], [13, '<option value="2025-11-25" selected>2025년 11/25 ~ 12/23<']], "3 목록의 열두 기간보다 앞을 열면 그 기간을 목록 끝에 더한다");
  fx.env.REFUND_LINKS_ENABLED = "1";
  const refund = await open(fx);
  check(() => assert(refund.status === 200 && /환불/.test(words(sumOf(refund.html))), words(sumOf(refund.html)).slice(-200)), "3 환불 연결이 켜져 있으면 이 요약은 결제한 금액 그대로라고 알린다");
});

// ── 4. 이동 줄 ───────────────────────────────────────────────────────────────────────────────
await scene("4 이동 줄", async (fx) => {
  seedRows(fx); setView(fx, true);
  const live = navOf((await open(fx)).html), past = navOf((await open(fx, "&cycle=2026-10-23")).html);
  const options = [...live.matchAll(/<option value="([^"]*)"( selected)?>([^<]*)</g)].map(([, value, on, label]) => [value, !!on, label]);
  same([options.length, options[0], options[1], options[11]], [12, ["", true, "11/25 ~ 12/23"], ["2026-10-23", false, "10/23 ~ 11/24"], ["2025-12-24", false, "2025년 12/24 ~ 1/22"]], "4 목록은 최근 열두 기간이고 지금 기간의 값은 비어 있다");
  has(live, ['href="/my/analysis?household_id=house-home&amp;cycle=2026-10-23" aria-label="앞 기간 10/23 ~ 11/24로 이동"', '<a class="reportMonthArrow" role="link" aria-disabled="true" aria-label="다음 기간은 아직 없어요">', '<span class="reportMonthCurrent" aria-current="date">이번 기간</span>', '<form method="get" action="/my/analysis"'], "4 지금 기간: 앞 기간으로 가고 다음 기간은 누를 수 없다");
  has(past, ['cycle=2026-09-23" aria-label="앞 기간 9/23 ~ 10/22로 이동"', '<a class="reportMonthArrow" href="/my/analysis?household_id=house-home" aria-label="다음 기간 11/25 ~ 12/23로 이동">', '<a class="reportMonthCurrent" href="/my/analysis?household_id=house-home">이번 기간</a>', '<option value="2026-10-23" selected>'], "4 지난 기간: 다음 기간이 지금이면 cycle 없는 주소로 간다");
  same([(await open(fx, "&cycle=")).status, words(sumOf((await open(fx, "&cycle=")).html)).startsWith("월급 기간 요약 11월 25일 ~ 12월 23일")], [200, true], "4 목록에서 지금 기간을 고른 주소(cycle 빈 값)도 지금 기간이다");
  same([await open(fx, "&month=2026-10"), await open(fx, "&cycle=2026-11-01"), await open(fx, "&month=2027-03")].map(({ status, location }) => [status, here(location)]), [[303, `${ANALYSIS}&cycle=2026-09-23`], [303, `${ANALYSIS}&cycle=2026-10-23`], [303, ANALYSIS]], "4 다른 화면의 달 링크와 첫날이 아닌 날짜는 그 기간의 주소로 한 번 넘어간다");
});

// ── 5. 화면 스크립트(아래 분석) ───────────────────────────────────────────────────────────────────
await scene("5 아래 분석", async (fx) => {
  seedRows(fx); setView(fx, false);
  fx.db.accountbook_budgets.push({ id: "cycle-budget", household_id: HH, month: "2026-12", category: "식비", amount: 400000, created_at: "2026-12-01T00:00:00.000Z" });
  same(dataOf((await open(fx)).html).budget.total, 400000, "5 1일 기준에는 그 달 예산을 넘긴다");
  setView(fx, true);
  const script = await (await app.fetch(new Request(`${BASE}/my/analysis/app.js`), fx.env, ctx)).text();
  const chips = (browser) => browser.get("periodChips").children.map((chip) => `${chip.textContent}${chip.className.split(" ").includes("on") ? "*" : ""}`);
  const data = dataOf((await open(fx)).html), live = insightBrowser(script, data);
  same([data.cycle.starts.slice(-3), data.cycle.at, data.cycle.live, data.end, data.budget.total, data.rows.length], [["2026-10-23", "2026-11-25", "2026-12-24"], 11, true, "2026-12-31", 0, 14], "5 자료: 기간 첫날들·보는 자리·받은 기록의 끝, 예산 총액은 0(예산 칸을 그리지 않는다)");
  same(chips(live).slice(0, 2), ["이번 기간*", "지난 기간"], "5 처음 고른 기간은 ‘이번 기간’ 이다");
  has(live.get("kpis").textContent, ["620,000원", "3,000,000원", "2026-10-23 ~ 2026-11-10", "640,000원"], "5 위 요약과 같은 금액이고 앞 기간과의 비교 범위도 같다");
  same(live.get("budgetCard").hidden, true, "5 1일 기준인 예산 칸은 나오지 않는다");
  const before = insightBrowser(script, data, "?p=prevMonth");
  has(before.get("kpis").textContent, ["650,000원", "2026-09-23 ~ 2026-10-22"], "5 [지난 기간] 은 앞 기간 전체이고 그 앞 기간 전체와 견준다");
  const past = insightBrowser(script, dataOf((await open(fx, "&cycle=2026-10-23")).html));
  same(chips(past).slice(0, 2), ["이 기간*", "앞 기간"], "5 지난 기간을 열면 단추 이름도 그 기간 기준이다");
  has(past.get("kpis").textContent, ["650,000원", "2026-09-23 ~ 2026-10-22"], "5 지난 기간의 숫자");
  // 다른 기간 단추(최근 7일·직접 고르기)는 예전 방식으로 견준다.
  const custom = insightBrowser(script, data, "?p=custom&s=2026-12-01&e=2026-12-05");
  has(custom.get("kpis").textContent, ["530,000원", "2026-11-26 ~ 2026-11-30"], "5 직접 고른 범위는 앞의 같은 날수와 견준다");
  // 최근 6개월·12개월은 1일 기준과 같은 달력 범위다: 기간이 다음 달로 넘어가도 다음 달 기록이 섞이지 않는다.
  const crossing = { ...data, today: "2026-12-28", end: "2027-01-24", cycle: { starts: [...data.cycle.starts.slice(1), "2027-01-25"], at: 11, live: true, since: "2026-01-01" }, rows: [["2027-01-05", 0, 777, "식비", "현금", "다음 달", "나"], ["2026-12-24", 0, 4000, "식비", "현금", "이번 달", "나"]], receipt: { status: "complete", total: 2, received: 2, pages: 2 } };
  const textOf = (payload, search) => insightBrowser(script, payload, search).get("kpis").textContent;
  same(["", "?p=m6", "?p=m12"].map((search) => [textOf(crossing, search).includes("지출4,777원"), textOf(crossing, search).includes("지출4,000원")]), [[true, false], [false, true], [false, true]], "5 넘어가는 기간에는 다음 달에 적은 것까지 들고, 최근 6개월·12개월에는 들지 않는다");
  // 스크립트의 비교 범위 = 서버의 비교 범위(규칙·날마다). 서버가 견주지 않는 날(막 시작한 기간·앞 기간 뒤에 시작한 가계부)에는 스크립트도 견주지 않고 까닭만 적는다.
  const wrong = [], hint = { early: "기간이 막 시작해 앞 기간과 견줄 날이 아직 없습니다.", since: "앞 기간이 시작된 뒤에 쓰기 시작한 가계부라 비교를 보류합니다." };
  let tried = 0, held = 0;
  for (const rule of [{ day: 1, off: "same" }, { day: 5, off: "after" }, { day: 10, off: "before" }, { day: 15, off: "before" }, { day: 21, off: "before" }, { day: 25, off: "before" }, { day: 28, off: "after" }, { day: 30, off: "same" }, { day: 31, off: "before" }]) for (const today of ["2026-12-01", "2026-12-10", "2026-12-23", "2026-12-24", "2026-12-31", "2027-01-31", "2027-02-26", "2027-03-01", "2027-03-31", "2027-05-31"]) for (const late of [false, true]) {
    const one = periodOf(today, rule), want = compareWindow(one, today, rule), month = today.slice(0, 7);
    const starts = Array.from({ length: 13 }, (_, index) => period(addYm(one.ym, index - 11), rule).start);
    const rows = [[want.start, 0, 1000, "식비", "현금", "가", "나"], [today, 0, 3000, "식비", "현금", "가", "나"]];
    const since = late ? period(addYm(one.ym, -1), rule).next > want.start ? new Date(Date.parse(want.start) + 86400000).toISOString().slice(0, 10) : "" : want.start;
    const seen = textOf({ month, start: `${addYm(month, -11)}-01`, today, end: one.end > `${month}-31` ? one.end : period(month, { day: 1, off: "same" }).end, cycle: { starts, at: 11, live: true, since }, started: since, name: "", hid: "h", budget: { month, total: 0, basis: "none", cats: [] }, rows, truncated: false, receipt: { status: "complete", total: 2, received: 2, pages: 1 } }, "");
    tried += 1;
    const range = seen.includes(`${want.start} ~ ${want.end}`), percent = /대비/.test(seen), reason = late ? hint.since : want.early ? hint.early : "";
    if (reason) held += 1;
    if (reason ? range || percent || !seen.includes(reason) : !range || !percent || seen.includes(hint.early) || seen.includes(hint.since)) wrong.push(`${rule.day}·${rule.off} ${today}${late ? " 늦게 시작" : ""} 기대 ${reason || `${want.start} ~ ${want.end}`}: ${seen.slice(0, 160)}`);
  }
  same([tried, held > 90 && held < 130, wrong], [180, true, []], "5 스크립트가 견주는 범위와 견주지 않는 날은 서버 요약과 같다(규칙 9 × 날 10 × 시작한 날 둘)");
  same(dataOf((await open(fx)).html).cycle.since, "2026-07-01", "5 시작한 날은 가계부를 만든 날(더 앞선 기록이 있으면 그 날)이다");
  // cycle 이 없는 자료(1일 기준)에서는 이 판의 조각을 뺀 옛 코드와 화면이 글자까지 같다.
  const now = insightClientMain.toString(), old = beforePaydayViewV229184(now), helpers = script.slice(0, script.lastIndexOf(`(${now})();`));
  setView(fx, false);
  const plain = dataOf((await open(fx)).html), earlier = dataOf((await open(fx, "&month=2026-11")).html);
  const drawn = (code, payload, search) => { const browser = insightBrowser(`${helpers}(${code})();`, payload, search); return browser.body.textContent + JSON.stringify(browser.urls); };
  const differ = [["", plain], ["?p=prevMonth", plain], ["?p=d7", plain], ["?p=d90", plain], ["?p=m6", plain], ["?p=m12", plain], ["?t=income", plain], ["?p=custom&s=2026-11-25&e=2026-12-23", plain], ["", earlier]].filter(([search, payload]) => drawn(now, payload, search) !== drawn(old, payload, search)).map(([search]) => search);
  same([now.length > old.length + 1000, helpers.length > 500, differ, drawn(now, plain, "").includes("600,999원")], [true, true, [], true], "5 1일 기준의 아래 분석은 옛 코드와 글자까지 같다");
});

// ── 6. DB 요청 ────────────────────────────────────────────────────────────────────────────────
await scene("6 호출 수", async (fx) => {
  seedRows(fx);
  const run = async (query = "") => { const { result, log } = await watch(() => open(fx, query)); return { status: result.status, count: log.length, settings: log.filter((r) => r.table === "accountbook_settings").map((r) => r.query), read: log.filter((r) => r.table === "transactions").map((r) => rangeOf(r.query)) }; };
  await run();
  const none = await run(), month = await run("&month=2026-10"); setView(fx, false); const off = await run(); setView(fx, true); const live = await run(), past = await run("&cycle=2026-10-23");
  setView(fx, true, 10, "same"); const crossing = await run(), older = await run("&cycle=2026-10-10"), moved = await run("&month=2026-10");
  same([none, off, month, live, past, crossing, older, moved].map(({ status, count }) => [status, count]), [[200, 9], [200, 9], [200, 9], [200, 9], [200, 9], [200, 10], [200, 10], [303, 9]], "6 정한 적 없음·끔·지난 달·켬·지난 기간은 9번이고, 다음 달로 넘어가는 기간만 10번이다(넘기는 응답은 9번)");
  same([none, live, past].map(({ settings }) => settings.filter((query) => /report_challenge|payday-view/.test(query))), Array(3).fill([`?key=in.("report_challenge:${HH}","${key()}")&select=key,value&limit=2`]), "6 월급날 설정은 챌린지 설정과 한 요청으로 읽는다");
  same([none.read, off.read, month.read, live.read, past.read, crossing.read, older.read], [["2026-01-01~2027-01-01 1000"], ["2026-01-01~2027-01-01 1000"], ["2025-11-01~2026-11-01 1000"], ["2026-01-01~2027-01-01 1000"], ["2025-12-01~2026-12-01 1000"], ["2026-01-01~2027-01-01 1000", "2027-01-01~2027-01-10 1000"], ["2025-11-01~2026-11-01 1000", "2026-11-01~2026-11-10 1000"]], "6 기록은 늘 그 달까지 열두 달을 읽고, 넘어가는 기간에서만 넘어간 날을 이어 읽는다");
});

// 받을 수 있는 기록은 9,000건까지다. 1일 기준의 요청 수·받은 정보는 앞날에 적어 둔 기록이 몇 건이든 예전 읽기(그 달까지·9,001건)와 같다.
await scene("6 건수 경계", async (fx) => {
  const many = (count) => Array.from({ length: count }, (_, index) => [new Date(Date.UTC(2026, 0, 5) + (index % 330) * 86400000).toISOString().slice(0, 10), "expense", 100, "식비", "많은 기록"]);
  const later = (count) => Array.from({ length: count }, () => ["2027-01-05", "expense", 7, "식비", "앞날"]);
  const look = async (count, ahead, on, day = 25) => { seedRows(fx, [...many(count), ...later(ahead)]); setView(fx, on, day, "same"); const { result, log } = await watch(() => open(fx)), data = dataOf(result.html), { status, total, received, pages } = data.receipt; return [log.length, data.rows.length, data.truncated, status, total, received, pages, result.html.includes("data-insight-incomplete"), !!sumOf(result.html) || result.html.includes('id="reportCockpitTitle"')].join(" "); };
  const plain = []; for (const [count, ahead] of [[0, 1001], [999, 2], [1000, 1], [8999, 3], [9000, 1000], [9001, 3], [9002, 0]]) plain.push(await look(count, ahead, false));
  same(plain, ["9 0 false complete 0 0 1 false true", "9 999 false complete 999 999 1 false true", "9 1000 false complete 1000 1000 1 false true", "17 8999 false complete 8999 8999 9 false true", "17 9000 false complete 9000 9000 9 false true", "18 9000 true limit 9001 9001 10 true false", "18 9000 true limit 9002 9001 10 true false"], "6 1일 기준: 앞날 기록은 요청 수·건수·판정에 들지 않는다(요청·줄·넘침·상태·전체·받은 수·쪽·모자람 안내·요약)");
  const cycle = []; for (const [count, ahead, day] of [[8990, 3, 25], [999, 2, 10], [0, 999, 10], [0, 1000, 10], [0, 1001, 10], [8998, 2, 10], [8999, 2, 10], [9001, 0, 10]]) cycle.push(await look(count, ahead, true, day));
  same(cycle, ["17 8990 false complete 8990 8990 9 false true", "10 1001 false complete 1001 1001 2 false true", "10 999 false complete 999 999 2 false true", "10 1000 false complete 1000 1000 2 false true", "11 1001 false complete 1001 1001 3 false true", "18 9000 false complete 9000 9000 10 false true", "18 9000 true limit 9001 9001 10 true false", "19 9000 true limit 9001 9001 11 true false"], "6 월급날 기준: 넘어간 날의 기록까지 더해 9,000건이면 모두 받은 것이고, 넘으면 요약을 그리지 않는다. 넘어간 날도 1,000건씩 끝까지 읽는다");
});
await scene("6 두 읽기 사이에 날짜를 고침", async (fx) => {
  // 그 달까지의 기록을 읽은 뒤, 넘어간 날을 읽기 전에 12/30 의 지출이 1/5 로 옮겨진다 → 두 읽기에 모두 들어온다.
  seedRows(fx, [["2026-12-10", "expense", 4000, "식비", "가"], ["2026-12-30", "expense", 100, "식비", "옮긴 기록"]]); setView(fx, true, 10, "same");
  const stop = intercept(async ({ url, method, forward }) => {
    if (method !== "GET" || !url.pathname.endsWith("/transactions") || !url.search.includes("transaction_date=gte.2027-01-01")) return null;
    await new Promise((done) => setTimeout(done, 40));
    fx.db.transactions.find((row) => row.memo === "옮긴 기록").transaction_date = "2027-01-05";
    return forward();
  });
  try {
    const { status, html } = await open(fx), data = dataOf(html);
    same([status, data.rows.map((row) => [row[0], row[2]]), data.receipt.status, html.includes("data-insight-incomplete"), !!sumOf(html)], [200, [["2027-01-05", 100], ["2026-12-10", 4000]], "inconsistent", true, false], "6 같은 기록이 두 읽기에 들어오면 한 번만 세고, 다 받지 못한 화면으로 그린다(두 배가 된 금액을 맞는 것처럼 보이지 않는다)");
  } finally { stop(); }
  has(words(sumOf((await open(fx)).html)), "쓴 돈 · 미리 적은 100원 포함 4,100원", "6 다시 열면 맞는 금액이다");
});
await scene("6 이어 읽기가 온전하지 않음", async (fx) => {
  seedRows(fx); setView(fx, true, 10, "same");
  const isAhead = ({ url, method }) => method === "GET" && url.pathname.endsWith("/transactions") && url.search.includes("transaction_date=gte.2027-01-01"), isMain = ({ url, method }) => method === "GET" && url.pathname.endsWith("/transactions") && url.search.includes("transaction_date=gte.2026-01-01");
  const read = async (answer, match = isAhead) => { const stop = intercept(async (request) => (match(request) ? answer(request) : null)); try { const { status, html } = await open(fx); const receipt = status === 200 ? dataOf(html).receipt : {}; return [status, receipt.status, receipt.total, html.includes("data-insight-incomplete"), !!sumOf(html)]; } finally { stop(); } };
  const uncounted = async ({ forward }) => { const whole = await forward(), rows = await whole.text(); return new Response(rows, { status: 200, headers: { "content-type": "application/json" } }); };
  same([await read(uncounted), await read(uncounted, isMain)], Array(2).fill([200, "unknown", null, true, false]), "6 그 달의 기록이든 이어 읽은 날이든 건수를 확인하지 못하면 다 받지 못한 화면으로 그린다");
  same((await read(() => failure(503)))[0] >= 500, true, "6 이어 읽기가 실패하면 그 달의 기록을 읽지 못했을 때와 같다(모자란 숫자를 보이지 않는다)");
});

// ── 7. 저장 ──────────────────────────────────────────────────────────────────────────────────
// 폼의 month 는 보던 달, cycle 은 지난 기간을 볼 때만 있는 그 기간의 첫날이다.
const save = (fx, form, options) => post(fx, "/my/payday-view/save", { household_id: HH, month: "2026-12", ...form }, options);
await scene("7 저장", async (fx) => {
  seedRows(fx);
  const rows = JSON.stringify(fx.db.transactions), budgets = JSON.stringify(fx.db.accountbook_budgets);
  const step = async (label, form, location, value) => { const result = await save(fx, form); same([result.status, here(result.location), savedView(fx)], [303, location, value], `7 ${label}`); };
  await step("정한 적이 없는데 켜기만 오면 정하기 칸을 연다", { on: "1" }, `${ANALYSIS}&setup=payday#payday`, "없음");
  await step("정한 적이 없는데 끄기가 오면 바꾸는 것 없이 돌아간다", { on: "0" }, ANALYSIS, "없음");
  await step("월급날을 고르지 않으면 저장하지 않고 다시 묻는다", { on: "1", day: "", off: "before" }, `${ANALYSIS}&setup=payday&err=payday_day_required#payday`, "없음");
  has(noticeOf((await open(fx, "&setup=payday&err=payday_day_required")).html), "월급날을 골라 주세요.", "7 다시 묻는 칸에 까닭이 적힌다");
  for (const [day, off] of [["0", "before"], ["32", "before"], ["1e1", "before"], ["25", "later"], ["25", ""], ["-3", "same"], ["25;", "same"]]) { const result = await save(fx, { on: "1", day, off }); same([here(result.location), savedView(fx)], [`${ANALYSIS}&setup=payday&err=payday_day_required#payday`, "없음"], `7 받지 않는 값(${day}·${off || "없음"})`); }
  await step("말일·다음 평일", { on: "1", day: "31", off: "after" }, ANALYSIS, '{"on":true,"day":31,"off":"after"}');
  await step("끄면 월급날은 남는다", { on: "0" }, ANALYSIS, '{"on":false,"day":31,"off":"after"}');
  await step("다시 켜면 남은 월급날로 켜진다", { on: "1" }, ANALYSIS, '{"on":true,"day":31,"off":"after"}');
  await step("지난 달을 보다가 켜면 그 달이 가장 많이 든 기간으로 간다", { on: "1", day: "25", off: "before", month: "2026-10" }, `${ANALYSIS}&cycle=2026-09-23`, '{"on":true,"day":25,"off":"before"}');
  await step("지난 기간을 보다가 끄면 그 달로 간다", { on: "0", month: "2026-10" }, `${ANALYSIS}&month=2026-10`, '{"on":false,"day":25,"off":"before"}');
  await step("앞날 달에서 켜면 지금 기간이다", { on: "1", month: "2027-04" }, ANALYSIS, '{"on":true,"day":25,"off":"before"}');
  // 지난 기간에서 보낸 폼(cycle)은 저장한 뒤 보던 기간으로 돌아온다. 월급날이 바뀌면 보던 기간의 가운데 날이 든 새 기간이다.
  await step("지난 기간을 보다가 그대로 다시 저장하면 그 기간이다", { on: "1", day: "25", off: "before", month: "2026-11", cycle: "2026-10-23" }, `${ANALYSIS}&cycle=2026-10-23`, '{"on":true,"day":25,"off":"before"}');
  await step("쉬는 날 규칙만 바꾸면 첫날이 이틀 밀린 같은 기간이다", { on: "1", day: "25", off: "same", month: "2026-11", cycle: "2026-10-23" }, `${ANALYSIS}&cycle=2026-10-25`, '{"on":true,"day":25,"off":"same"}');
  await step("월급날을 10일로 바꾸면 보던 기간의 가운데(11/9)가 든 기간이다", { on: "1", day: "10", off: "same", month: "2026-11", cycle: "2026-10-25" }, `${ANALYSIS}&cycle=2026-10-10`, '{"on":true,"day":10,"off":"same"}');
  await step("보던 기간이 새 기준의 지금 기간에 들면 cycle 없는 주소다", { on: "1", day: "5", off: "same", month: "2026-12", cycle: "2026-11-25" }, ANALYSIS, '{"on":true,"day":5,"off":"same"}');
  await step("날짜가 아닌 cycle 은 없는 것과 같다", { on: "1", day: "25", off: "before", month: "2026-10", cycle: "2026-02-31" }, `${ANALYSIS}&cycle=2026-09-23`, '{"on":true,"day":25,"off":"before"}');
  await step("지난 기간에서 월급날을 비워 보내면 그 기간의 칸을 다시 연다", { on: "1", day: "", off: "before", month: "2026-11", cycle: "2026-10-23" }, `${ANALYSIS}&cycle=2026-10-23&setup=payday&err=payday_day_required#payday`, '{"on":true,"day":25,"off":"before"}');
  await step("지난 기간을 보다가 1일 기준으로 가면 그 달이다", { on: "0", month: "2026-11", cycle: "2026-10-23" }, `${ANALYSIS}&month=2026-11`, '{"on":false,"day":25,"off":"before"}');
  await step("달이 없거나 달이 아니어도 저장된다", { on: "0", month: "2026-13" }, ANALYSIS, '{"on":false,"day":25,"off":"before"}');
  same([fx.db.accountbook_settings.filter((row) => row.key.startsWith("payday-view:")).length, JSON.stringify(fx.db.transactions) === rows, JSON.stringify(fx.db.accountbook_budgets) === budgets], [1, true, true], "7 바뀌는 것은 설정 한 줄뿐이다(기록·예산 그대로)");
  const got = await page(fx, "/my/payday-view/save");
  same([got.status >= 400 || got.status === 303, savedView(fx)], [true, '{"on":false,"day":25,"off":"before"}'], "7 저장 주소를 그냥 열면 아무것도 바뀌지 않는다");
  // 화면이 실제로 보내는 칸: 지난 기간을 볼 때만 cycle 이 붙는다.
  setView(fx, true);
  const past = (await open(fx, "&cycle=2026-10-23&setup=payday")).html, now = (await open(fx, "&setup=payday")).html;
  same([fieldsOf(barOf(past)), fieldsOf(setOf(past)), fieldsOf(barOf(now)), fieldsOf(setOf(now))].map(({ month, cycle }) => [month, cycle ?? "없음"]), [["2026-11", "2026-10-23"], ["2026-11", "2026-10-23"], ["2026-12", "없음"], ["2026-12", "없음"]], "7 지난 기간의 전환 단추와 정하기 칸은 보던 기간의 첫날을 함께 보낸다");
});
// 기간의 가운데가 이번 달에 든 지난 기간(12/26 에 본 11/25~12/23)은 달만으로는 지금 기간과 가릴 수 없다.
await scene("7 달이 같은 지난 기간", async (fx) => {
  seedRows(fx); setView(fx, true);
  const { html } = await open(fx, "&cycle=2026-11-25&setup=payday"), form = fieldsOf(setOf(html));
  has(words(sumOf(html)), "11월 25일 ~ 12월 23일", "7 보던 기간");
  same([form.month, here((await save(fx, form)).location)], ["2026-12", `${ANALYSIS}&cycle=2026-11-25`], "7 바꾸지 않고 그대로 저장하면 지금 기간(12/24~1/24)으로 넘어가지 않는다");
}, { when: "2026-12-26 12:00" });
await scene("7 겹친 저장", async (fx) => {
  seedRows(fx); setView(fx, true);
  // 전환 단추가 저장된 월급날(25일)을 읽고 쓰기 직전에 다른 탭이 10일로 바꾼다 → 다른 탭의 저장은 앞 저장이 끝난 뒤에 돌아 10일이 남는다.
  let other = null;
  const isWrite = ({ url, method }) => method === "POST" && url.pathname.endsWith("/accountbook_settings");
  const stop = intercept(async (request) => { if (!isWrite(request) || other) return null; other = save(fx, { on: "1", day: "10", off: "same" }); await Promise.race([other, new Promise((done) => setTimeout(done, 40))]); return request.forward(); });
  try { const first = await save(fx, { on: "0" }), second = await other; same([here(first.location), here(second.location), savedView(fx)], [ANALYSIS, ANALYSIS, '{"on":true,"day":10,"off":"same"}'], "7 보기만 끄는 저장이 다른 탭에서 바꾼 월급날을 옛 값으로 되돌리지 않는다"); } finally { stop(); }
  // 잠금은 가계부 지우기·챌린지 저장과 같은 줄이고, 끝나면 푼다.
  const { result, log } = await watch(() => save(fx, { on: "0" })), rpc = (name) => log.findIndex((r) => r.query.includes(name) || r.table === name || String(r.path || "").includes(name));
  same(here(result.location), ANALYSIS, "7 저장 뒤의 주소");
  const steps = log.map((r) => `${r.method} ${r.table}`), claim = steps.findIndex((step) => /accountbook_claim_operation/.test(step)), write = steps.findIndex((step) => step === "POST accountbook_settings"), release = steps.findIndex((step) => /accountbook_release_operation/.test(step));
  check(() => assert(claim >= 0 && claim < write && write < release, steps.join(" · ")), "7 가계부 설정 잠금을 잡고 쓴 뒤 푼다");
  const lockOf = (list) => list.filter((r) => /accountbook_claim_operation/.test(r.table)).map((r) => JSON.parse(r.body).p_key);
  const challenge = await watch(() => post(fx, "/my/report-challenge/save", { household_id: HH, month: "2026-12", title: "무지출", target_days: "4", start_date: "2026-12-01", target_date: "2026-12-31", enabled: "1" }));
  same([lockOf(log), lockOf(challenge.log)], Array(2).fill([`household-settings-rmw:${HH}`]), "7 잠그는 것은 그 가계부의 설정이고 챌린지 저장과 같은 줄이다");
  const count = ops("my_payday_view_failed").length;
  const locked = intercept(async (request) => (request.url.pathname.endsWith("/rpc/accountbook_claim_operation") ? new Response(JSON.stringify([{ acquired: false, locked_until: "2026-12-10T03:05:00.000Z" }]), { status: 200, headers: { "content-type": "application/json" } }) : null));
  try { const busy = await save(fx, { on: "1", month: "2026-11", cycle: "2026-10-23" }); same([here(busy.location), savedView(fx), ops("my_payday_view_failed").length - count], [`${ANALYSIS}&cycle=2026-10-23&err=payday_save_busy`, '{"on":false,"day":10,"off":"same"}', 0], "7 다른 저장이 잠금을 쥐고 있으면 바꾸지 않고 겹쳤다고 한다(운영 사건은 아니다)"); } finally { locked(); }
  has(noticeOf((await open(fx, "&err=payday_save_busy")).html), "다른 저장과 겹쳤어요. 지금 보이는 기준이 고른 것과 다르면 잠시 뒤 다시 눌러 주세요.", "7 겹친 저장의 안내 한 줄");
  const gone = intercept(async (request) => (request.method === "GET" && request.url.pathname.endsWith("/households") && request.url.searchParams.get("select") === "id" ? new Response("[]", { status: 200, headers: { "content-type": "application/json" } }) : null));
  try { const late = await save(fx, { on: "1" }); same([here(late.location), savedView(fx)], [`${ANALYSIS}&err=payday_save_failed`, '{"on":false,"day":10,"off":"same"}'], "7 그 사이 가계부가 지워졌으면 설정 한 줄을 되살리지 않는다"); } finally { gone(); }
});
await scene("7 저장 실패", async (fx) => {
  seedRows(fx); setView(fx, false);
  const isWrite = ({ url, method }) => method === "POST" && url.pathname.endsWith("/accountbook_settings"), isRead = ({ url, method }) => method === "GET" && url.pathname.endsWith("/accountbook_settings") && url.search.includes("payday-view");
  const broken = async (match, answer, form = { on: "1" }) => { const count = ops("my_payday_view_failed").length, stop = intercept(async (request) => (match(request) ? answer(request) : null)); try { const result = await save(fx, form); return [here(result.location), ops("my_payday_view_failed").length - count]; } finally { stop(); } };
  same([await broken(isWrite, () => failure(400, "refused")), savedView(fx)], [[`${ANALYSIS}&err=payday_save_failed`, 1], '{"on":false,"day":25,"off":"before"}'], "7 저장소가 거절하면 저장하지 못했다고 하고 운영 사건 하나를 남긴다");
  same(await broken(isRead, () => failure(503)), [`${ANALYSIS}&err=payday_save_failed`, 1], "7 저장된 월급날을 읽지 못하면 켜지도 끄지도 않는다");
  const cut = await broken(isRead, () => { throw new TypeError("connection lost"); });
  same([cut, here((await save(fx, { on: "1" })).location), savedView(fx)], [[`${ANALYSIS}&err=payday_save_failed`, 1], ANALYSIS, '{"on":true,"day":25,"off":"before"}'], "7 쓰기 전에 끊긴 저장은 잠금을 남기지 않아 곧바로 다시 누를 수 있다");
  setView(fx, false);
  same([await broken(({ url }) => url.pathname.endsWith("/rpc/accountbook_claim_operation"), () => { throw new TypeError("connection lost"); }), savedView(fx)], [[`${ANALYSIS}&err=payday_save_failed`, 1], '{"on":false,"day":25,"off":"before"}'], "7 쓰기 전(잠금)에 끊겼으면 저장됐는지 모르는 것이 아니라 저장하지 못한 것이다");
  const lost = await broken(isWrite, async (request) => { await request.forward(); throw new TypeError("connection lost"); }, { on: "1", month: "2026-10" });
  same([lost, savedView(fx)], [[`${ANALYSIS}&month=2026-10&err=payday_save_unknown`, 1], '{"on":true,"day":25,"off":"before"}'], "7 답만 잃으면 확인하지 못했다고 하고 보던 달로 돌아간다");
  setView(fx, false);
  has(noticeOf((await open(fx, "&err=payday_save_failed")).html), "저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.", "7 실패 안내 한 줄"); has(noticeOf((await open(fx, "&err=payday_save_unknown")).html), "저장됐는지 확인하지 못했어요. 지금 보이는 기준이 고른 것과 다르면 2분쯤 뒤에 다시 눌러 주세요.", "7 모르는 결과의 안내 한 줄");
  same(noticeOf((await open(fx, "&err=%3Cscript%3E")).html), "", "7 모르는 까닭은 적지 않는다");
  // 설정 읽기 실패: 1일 기준 + 한 줄, 켜 둔 사람도 넘기지 않는다.
  setView(fx, true);
  const stop = intercept(({ url, method }) => (isRead({ url, method }) ? failure(503) : null));
  try { for (const query of ["", "&cycle=2026-10-23", "&month=2026-10&setup=payday"]) { const { status, html } = await open(fx, query); same([status, noticeOf(html), !!barOf(html), !!setOf(html), !!sumOf(html), html.includes('id="reportCockpitTitle"'), Object.hasOwn(dataOf(html), "cycle")], [200, "월급날 보기 설정을 불러오지 못해 1일 기준으로 보여 드려요. 잠시 뒤 새로고침해 주세요.", false, false, false, true, false], `7 설정을 읽지 못하면 1일 기준과 한 줄(${query || "주소 값 없음"})`); }
    const both = (await open(fx, "&err=payday_save_unknown")).html; same([...both.matchAll(/<p class="cycleNotice"[^>]*>([\s\S]*?)<\/p>/g)].map(([, line]) => strip(line).split(". ")[0]), ["월급날 보기 설정을 불러오지 못해 1일 기준으로 보여 드려요", "저장됐는지 확인하지 못했어요"], "7 저장 결과를 모르는데 설정도 읽지 못하면 두 줄을 모두 적는다"); } finally { stop(); }
  for (const value of ["{", "[]", "", '{"on":true,"day":99,"off":"before"}', '{"on":true,"day":[25],"off":"before"}', '{"on":true,"day":{"toString":1},"off":"before"}', '{"on":true,"day":25,"off":{"toString":1}}']) { putSetting(fx, key(), value); const { status, html } = await open(fx); same([status, words(barOf(html)), !!sumOf(html)], [200, "1일 기준 월급날 기준", false], `7 풀 수 없는 설정(${value || "빈 글"})은 정하지 않은 것과 같다`); }
});

const isSettingWrite = ({ url, method }) => method === "POST" && url.pathname.endsWith("/accountbook_settings");
await scene("7 늦게 닿은 저장", async (fx) => {
  // 25일로 바꾸는 저장의 연결이 끊기고, 그 쓰기는 한참 뒤에 저장소에 닿는다.
  seedRows(fx); setView(fx, true, 10, "same");
  let arrive = null;
  const stop = intercept(async (request) => { if (!isSettingWrite(request) || arrive) return null; arrive = () => request.forward(); throw new TypeError("connection lost"); });
  try {
    const first = await save(fx, { on: "1", day: "25", off: "same" }), second = await save(fx, { on: "1", day: "5", off: "same" });
    same([here(first.location), here(second.location), savedView(fx)], [`${ANALYSIS}&err=payday_save_unknown`, `${ANALYSIS}&err=payday_save_busy`, '{"on":true,"day":10,"off":"same"}'], "7 결과를 모르는 저장이 남아 있는 동안에는 다음 저장을 받지 않는다(받았다고 해 놓고 늦게 닿은 쓰기가 덮지 않게)");
    await arrive();
    const lock = fx.db.accountbook_operation_locks.find((row) => row.operation_key === `household-settings-rmw:${HH}`), held = (Date.parse(lock.locked_until) - Date.now()) / 1000;
    same([savedView(fx), held > 60 && held <= 90], ['{"on":true,"day":25,"off":"same"}', true], "7 늦게 닿은 쓰기는 그대로 들어가고, 남긴 잠금은 90초 안에 풀린다(안내의 ‘2분쯤 뒤’)");
    lock.locked_until = new Date(Date.now() - 1000).toISOString();
    same([here((await save(fx, { on: "1", day: "5", off: "same" })).location), savedView(fx)], [ANALYSIS, '{"on":true,"day":5,"off":"same"}'], "7 시한이 지난 뒤 다시 누르면 고른 월급날로 바뀐다");
    const free = fx.db.accountbook_operation_locks.find((row) => row.operation_key === `household-settings-rmw:${HH}`);
    same(Date.parse(free.locked_until) <= Date.now(), true, "7 끝난 저장은 잠금을 남기지 않는다");
  } finally { stop(); }
});
// 답만 잃은 저장은 옛 월급날로도 새 월급날로도 읽힐 수 있다. 어느 쪽이든 보던 기간이 다시 열려야 한다(정상 저장 뒤와 같은 자리).
for (const [label, arrives, form, first, last, title] of [
  ["저장은 됨", true, { on: "1", day: "5", off: "same" }, "&cycle=2026-11-09&err=payday_save_unknown", "&err=payday_save_unknown&cycle=2026-11-05", "11월 5일 ~ 12월 4일"],
  ["저장도 안 됨", false, { on: "1", day: "5", off: "same" }, "&cycle=2026-11-09&err=payday_save_unknown", "&err=payday_save_unknown&cycle=2026-10-25", "10월 25일 ~ 11월 24일"],
  ["끄기 — 저장은 됨", true, { on: "0" }, "&cycle=2026-10-25&err=payday_save_unknown", "&err=payday_save_unknown&month=2026-11", ""],
  ["끄기 — 저장도 안 됨", false, { on: "0" }, "&cycle=2026-10-25&err=payday_save_unknown", "", "10월 25일 ~ 11월 24일"],
]) await scene(`7 지난 기간에서 답을 잃음: ${label}`, async (fx) => {
  seedRows(fx); setView(fx, true, 25, "same");
  const stop = intercept(async (request) => { if (!isSettingWrite(request)) return null; if (arrives) await request.forward(); throw new TypeError("connection lost"); });
  let sent;
  try { sent = await save(fx, { ...form, month: "2026-11", cycle: "2026-10-25" }); } finally { stop(); }
  same(here(sent.location), `${ANALYSIS}${first}`, `7 돌아가는 주소(${label})`);
  const once = await open(fx, first), shown = once.location ? await open(fx, here(once.location).replace(ANALYSIS, "")) : once;
  same([once.location ? here(once.location) : "", shown.status], [last ? `${ANALYSIS}${last}` : "", 200], `7 많아야 한 번 넘어간다(${label})`);
  has(`${words(sumOf(shown.html))} ${noticeOf(shown.html)}`, [title, "저장됐는지 확인하지 못했어요."], `7 보던 기간과 안내(${label})`);
});

// ── 8. 누가 바꾸고 누구에게 보이나 ────────────────────────────────────────────────────────────────────
await scene("8 권한", async (fx) => {
  seedRows(fx);
  const wifi = await cookieOf(fx, "user-wifi"), want = { on: "1", day: "10", off: "same" };
  for (const role of ["owner", "admin", "member", "viewer"]) { setRole(fx, role, "user-wifi"); dropSetting(fx, key(HH, "user-wifi")); const result = await save(fx, want, { cookie: wifi }); same([here(result.location), savedView(fx, HH, "user-wifi"), savedView(fx)], [ANALYSIS, '{"on":true,"day":10,"off":"same"}', "없음"], `8 ${role} 도 자기 보기를 바꾸고, 다른 사람의 것은 그대로다`); }
  setRole(fx, "viewer", "user-wifi");
  const mine = await open(fx, "", { cookie: wifi }), other = await open(fx);
  same([words(barOf(mine.html)), !!sumOf(mine.html), words(barOf(other.html)), !!sumOf(other.html)], ["1일 기준 월급날 기준 월급날 10일 바꾸기", true, "1일 기준 월급날 기준", false], "8 조회 전용이 정한 보기는 그 사람에게만 보인다");
  dropSetting(fx, key(HH, "user-wifi"));
  for (const role of ["pending", "blocked"]) { setRole(fx, role, "user-wifi"); const result = await save(fx, want, { cookie: wifi }); same([here(result.location), savedView(fx, HH, "user-wifi")], ["/app?err=household_scope", "없음"], `8 ${role} 는 저장하지 못한다`); }
  setRole(fx, "member", "user-wifi");
  for (const [label, form] of [["다른 가계부", { household_id: TRIP }], ["없는 가계부", { household_id: "house-none" }], ["가계부 없음", { household_id: "" }]]) { const result = await save(fx, { ...want, ...form }, { cookie: wifi }); same([result.status, /err=household_scope/.test(result.location), fx.db.accountbook_settings.filter((row) => row.key.startsWith("payday-view:")).length], [303, true, 0], `8 ${label}에는 저장하지 못한다`); }
  const anonymous = await save(fx, want, { cookie: "" });
  same([here(anonymous.location), fx.db.accountbook_settings.filter((row) => row.key.startsWith("payday-view:")).length], ["/my", 0], "8 로그인하지 않으면 저장하지 않는다");
  const cross = await app.fetch(new Request(`${BASE}/my/payday-view/save`, { method: "POST", headers: { cookie: fx.cookie, "content-type": "application/x-www-form-urlencoded", origin: "https://example.test", "sec-fetch-site": "cross-site" }, body: new URLSearchParams({ household_id: HH, ...want }).toString() }), fx.env, ctx);
  same([cross.status >= 400, savedView(fx)], [true, "없음"], "8 다른 사이트에서 보낸 폼은 받지 않는다");
  const stop = intercept(({ url, method }) => (method === "GET" && url.pathname.endsWith("/household_members") ? failure(503) : null));
  try { const result = await save(fx, want); same([/err=household_role_check_failed/.test(result.location), savedView(fx)], [true, "없음"], "8 권한을 확인하지 못하면 저장하지 않는다"); } finally { stop(); }
});
await scene("8 다른 가계부·다른 화면", async (fx) => {
  seedRows(fx); seedRows(fx, ROWS, TRIP);
  const screens = [["/app?", "이번 달"], ["/reports?", "생활비 리포트"], ["/annual?", "연간"], ["/budgets?", "예산"], ["/my/analysis?view=report&", "종합 리포트"], ["/settlement-summary?", "정산"]].map(([path, mark]) => [`${path}household_id=${HH}&month=2026-12`, mark]);
  screens.push([`/my/analysis?household_id=${TRIP}`, "소비 분석"]);
  const read = async () => { const out = []; for (const [path, mark] of screens) { const { status, html } = await page(fx, path); out.push([path, status, html, strip((html.match(/<h1[^>]*>[\s\S]*?<\/h1>/g) || []).join(" ") + (html.match(/<title>[\s\S]*?<\/title>/) || [""])[0]).includes(mark) || html.includes(mark)]); } return out; };
  await read();
  const before = await read(); setView(fx, true); const after = await read();
  same(before.map(([path, status, html, marked]) => [path, status, marked, html.length > 5000]), screens.map(([path]) => [path, 200, true, true]), "8 견줄 화면 일곱이 모두 그 화면으로 열린다");
  same(after.filter(([, status, html], index) => status !== before[index][1] || html !== before[index][2]).map(([path]) => path), [], "8 홈·생활비 리포트·연간·예산·종합 리포트·정산과 다른 가계부의 소비 분석은 켜도 글자까지 같다");
});
await scene("8 방 전용 보기", async (fx) => {
  const room = "0b7f4c52-6f0e-4d1c-9a35-2c8e4f7d1a90";
  fx.db.households.push({ id: room, name: "시험 방 가계부", invite_code: "ROOM0184", created_at: "2026-07-01T00:00:00.000Z" }); fx.db.household_members.push({ household_id: room, user_id: "user-bin", role: "member", created_at: "2026-07-01T00:00:00.000Z" });
  seedRows(fx, ROWS, room); setView(fx, true, 25, "before", room);
  const path = `/my/analysis?household_id=${room}`, scoped = await cookieOf(fx, "user-bin", { roomViewHouseholdId: room });
  const full = await page(fx, path), { result: view, log } = await watch(() => page(fx, `${path}&cycle=2026-10-23&setup=payday`, { cookie: scoped }));
  same([full.status, !!sumOf(full.html), view.status, view.html.includes("cycleBar"), view.html.includes("payday-view-v229184.css"), !!sumOf(view.html), !!setOf(view.html), view.html.includes('id="reportCockpitTitle"'), Object.hasOwn(dataOf(view.html), "cycle"), dataOf(view.html).month], [200, true, 200, false, false, false, false, true, false, "2026-12"], "8 단톡방에서 연 조회 전용 화면에는 전환이 없고 1일 기준 그대로다");
  same([log.filter((r) => r.query.includes("payday-view")).length, log.filter((r) => r.table === "transactions").map((r) => (r.query.match(/transaction_date=lt\.([\d-]+)/) || [])[1])], [0, ["2027-01-01"]], "8 그 화면은 월급날 설정을 읽지 않고 기록도 그 달까지만 읽는다");
  const before = savedView(fx, room), result = await save(fx, { household_id: room, on: "0" }, { cookie: scoped });
  same([result.status, here(result.location).startsWith("/my"), savedView(fx, room)], [303, true, before], "8 그 세션으로는 저장하지 못한다");
});

// ── 9. 가계부 지우기·자산·공개 글 ───────────────────────────────────────────────────────────────────
async function deleteReauth(fx) { // 가계부 지우기의 본인 확인(카카오 로그인 흉내) 쿠키 — validate-v229183-monthly-budget 과 같은 방법.
  Object.assign(fx.env, { KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa-rest-api-key", KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback` });
  const answer = (value) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } }), pairs = (headers) => headers.getSetCookie().map((value) => value.split(";")[0]);
  const stop = intercept(({ url }) => (url.hostname === "kauth.kakao.com" ? answer({ access_token: "synthetic-token", token_type: "bearer" }) : url.hostname === "kapi.kakao.com" ? answer({ id: 2265, properties: { nickname: "Bin" } }) : null));
  try {
    const start = await app.fetch(new Request(`${BASE}/auth/kakao/start?reauth=household-delete&household_id=${HH}&return_to=${encodeURIComponent(`/my/households?month=2026-12&household_id=${HH}&manage=${HH}#manage`)}`, { headers: { cookie: fx.cookie } }), fx.env, ctx);
    const done = await app.fetch(new Request(`${BASE}/auth/kakao/callback?code=qa-code&state=${encodeURIComponent(new URL(start.headers.get("location")).searchParams.get("state"))}`, { headers: { cookie: [fx.cookie, ...pairs(start.headers)].join("; ") } }), fx.env, ctx);
    return pairs(done.headers).find((value) => value.startsWith("ab_household_delete_reauth=")) || "";
  } finally { stop(); }
}
await scene("9 가계부 지우기", async (fx) => {
  setView(fx, true); setView(fx, false, 10, "same", HH, "user-wifi"); setView(fx, true, 5, "after", TRIP);
  const reauth = await deleteReauth(fx);
  const { result, log } = await watch(() => post(fx, "/my/household/delete", { household_id: HH, month: "2026-12", confirm_name: "우리집 생활비", understand_members: "1" }, { cookie: [fx.cookie, reauth].join("; ") }));
  same([fx.db.households.some((row) => row.id === HH), savedView(fx), savedView(fx, HH, "user-wifi"), savedView(fx, TRIP), log.filter((r) => r.method === "DELETE" && r.query.includes("payday-view:v1")).length, log.some((r) => r.method === "DELETE" && r.query.includes("payday-view:v1") && r.query.includes("home-layout:v1"))], [false, "없음", "없음", '{"on":true,"day":5,"off":"after"}', 1, true], `9 가계부를 지우면 그 가계부의 월급날 설정도 같은 요청 하나로 지운다(${result.decoded.slice(0, 80)})`);
});
await scene("9 자산과 공개 글", async (fx) => {
  const get = (method, path) => app.fetch(new Request(`${BASE}${path}`, { method }), fx.env, ctx), css = await get("GET", "/assets/payday-view-v229184.css"), head = await get("HEAD", "/assets/payday-view-v229184.css"), body = await css.text();
  same([css.status, css.headers.get("content-type"), css.headers.get("cache-control"), head.status, (await head.text()).length, head.headers.get("etag") === css.headers.get("etag")], [200, "text/css; charset=utf-8", "public, max-age=31536000, immutable", 200, 0, true], "9 CSS 는 1년 캐시 자산이다");
  has(body, [".cycleSeg", ".cycleSet", ".cycleNav", ".cycleSummary"], "9 네 조각의 CSS 가 있다");
  const article = words((await page(fx, "/payday-budget-cycle", { cookie: "" })).html);
  has(article, ["웹의 소비 분석에서 ‘월급날 기준’을 누르고 월급날을 고르세요", "달력의 1일부터 말일까지를 한 달로 계산합니다"], "9 공개 글이 쓰는 법을 알려 준다"); hasNot(article, ["급여일 기준 주기를 설정하는 기능은 없으므로"], "9 공개 글에 이 기능이 없다는 말이 없다");
  same([PAYDAY_GUIDE_DATE_V229184, (await (await get("GET", "/sitemap.xml")).text()).match(/payday-budget-cycle<\/loc>\s*<lastmod>([\d-]+)/)?.[1]], ["2026-12-24", "2026-12-24"], "9 그 글의 고친 날(다른 검사들은 이 상수를 따라가므로 날짜는 여기에서 고정한다)");
});
finish();
