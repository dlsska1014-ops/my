// V22.9.110 UI 점검 수정(Aside 운영 점검 + 오프라인 헤드리스 Chrome 전수 점검) 검사.
//  1. 홈 최근 피드가 필터·검색으로 비면 '첫 거래를 기록' 이 아니라 '조건에 맞는 기록이 없습니다' 를 띄운다(#10).
//     renderV8TxCards 의 여섯째 인자 { filtered } 로 가른다. 기존 호출(인자 5개 이하)은 예전 문구 그대로다(되돌림 없음).
//  2. /my/settings 정기 항목 추가 폼의 '일자' 칸에 보이는 라벨('매월 … 일')과 aria-label 을 둔다(F-B). 예전에는 값 '1' 만 보였다.
//     V22.9.149: 정기 항목 추가 폼은 /reserve-plans 의 새 정기 항목 칸(#add-recurring)으로 옮겼다. 같은 뜻(이름 붙은 칸·보이는 라벨·1~31·기본값)을 그 칸에서 본다.
// 판 이름 글자는 적지 않는다('판 번호 정본' 검사). 오프라인: 픽스처 + app.fetch, DB·바깥 요청 없음.
import { readFileSync } from "node:fs";
import { counter, fixture, page, withClock } from "./lib-audit-v22934.mjs";
import { renderV8TxCards } from "../src/modules/my/home-sections.js";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const { ok, eq, done } = counter("V22.9.110 UI 점검 수정(홈 필터 빈 상태 문구·정기 일자 라벨) 검사 통과");

const FILTERED = "조건에 맞는 기록이 없습니다";
const FIRST = "첫 거래를 기록";
const EMPTY = "아직 기록이 없습니다";

// ── 1. 홈 피드 빈 상태(#10): renderV8TxCards 단위 ──────────────────────
const txRow = { id: "t1", household_id: "house-home", user_id: "user-bin", type: "expense", amount: 1000, category: "카페/간식", memo: "커피", payment_method: "카드", transaction_date: "2026-07-10", __spenderMembers: [] };

const filteredEmpty = renderV8TxCards([], "", null, [], false, { filtered: true });
ok(filteredEmpty.includes(FILTERED), "필터로 빈 피드는 '조건에 맞는 기록이 없습니다' 를 띄운다");
ok(!filteredEmpty.includes(FIRST), "필터로 빈 피드는 '첫 거래를 기록' 을 띄우지 않는다");

const unfilteredEmpty = renderV8TxCards([], "", null, [], false, { filtered: false });
ok(unfilteredEmpty.includes(EMPTY) && unfilteredEmpty.includes(FIRST), "기록이 없어 빈 피드는 '아직 기록이 없습니다 … 첫 거래를 기록' 그대로다");

const defaultEmpty = renderV8TxCards([]);
ok(defaultEmpty.includes(EMPTY) && defaultEmpty.includes(FIRST), "여섯째 인자 없는 기존 호출은 예전 빈 상태 문구 그대로다(되돌림 없음)");
ok(!defaultEmpty.includes(FILTERED), "필터 인자 없는 빈 피드는 필터 문구를 쓰지 않는다");

const nonEmpty = renderV8TxCards([txRow], "", null, [], false, { filtered: true });
ok(!nonEmpty.includes(FILTERED) && !nonEmpty.includes(EMPTY), "행이 있으면 빈 상태 문구를 전혀 쓰지 않는다");
ok(nonEmpty.includes("커피"), "행이 있으면 그 기록을 그린다");

// ── 2. 판 단일 출처(글자 박지 않고 파일에서 읽어 비교) ─────────────────
const versionTxt = read("VERSION.txt").trim();
const appVersion = (read("src/index.js").match(/const APP_VERSION = "([^"]+)"/) || [])[1];
ok(versionTxt === appVersion, `VERSION.txt 와 번들 APP_VERSION 이 같다 (${appVersion})`);

await withClock("2026-07-15", () => fixture(async (fx) => {
  const HH = "household_id=house-home";

  // #10 종단: 홈에서 맞지 않는 검색어 → 필터 빈 상태 문구
  const homeFiltered = await page(fx, `/app?month=2026-07&${HH}&q=zzzznomatch`);
  eq(homeFiltered.status, 200, "홈(검색 불일치) 200");
  ok(homeFiltered.html.includes(FILTERED), "홈 피드가 필터로 비면 '조건에 맞는 기록이 없습니다' 를 띄운다");
  ok(!homeFiltered.html.includes(FIRST), "홈 피드가 필터로 비어도 '첫 거래를 기록' 을 띄우지 않는다");

  // 필터 없는 홈: 기록이 있으므로 필터 빈 상태 문구가 없다
  const homePlain = await page(fx, `/app?month=2026-07&${HH}`);
  eq(homePlain.status, 200, "홈(필터 없음) 200");
  ok(!homePlain.html.includes(FILTERED), "필터 없는 홈에는 필터 빈 상태 문구가 없다");

  // 거래 탭은 예전처럼 올바른 문구(회귀 아님 확인)
  const txTab = await page(fx, `/app?month=2026-07&${HH}&tab=transactions&q=zzzznomatch`);
  ok(txTab.html.includes(FILTERED), "거래 탭도 필터 빈 상태에 '조건에 맞는 기록이 없습니다' 를 띄운다(그대로)");

  // F-B: 정기 항목 추가 폼의 '일자' 라벨
  // V22.9.151 계획·리포트 개편: ‘전체 요약’(/my/settings)은 예산 화면(/budgets)으로 303 넘긴다(달·가계부는 그대로). 그 화면에서 보던 것은 넘겨 간 /budgets 에서 본다.
  const settingsMoved = await page(fx, `/my/settings?${HH}&month=2026-07`);
  eq(`${settingsMoved.status} ${settingsMoved.location}`, "303 /budgets?month=2026-07&household_id=house-home", "설정 화면은 같은 달·가계부의 예산 화면으로 넘긴다(303)");
  const settings = await page(fx, settingsMoved.location);
  eq(settings.status, 200, "넘겨 간 예산 화면 200");
  // V22.9.149: 설정 화면의 정기 항목 표·추가 폼은 없어졌다 — 설정 화면은 요약과 정기 수입·지출 화면(/reserve-plans)으로 가는 단추만 둔다.
  ok(!settings.html.includes('name="day_of_month"') && !settings.html.includes('action="/my/recurring/save"'), "설정(→ 예산) 화면에는 정기 항목 추가 폼(일자 칸)이 더는 없다");
  // V22.9.151 계획·리포트 개편: 정기 화면으로 가는 단추(‘정기 수입·지출 열기’)는 예산 화면의 정기 요약 카드(카드 전체가 링크, 이름 ‘정기 수입·지출’)다.
  ok(/<a\b[^>]*class="k2Card pl2Rec"[^>]*href="\/reserve-plans\?[^"]*\bhousehold_id=house-home\b[^"]*"[^>]*><div><b>정기 수입·지출<\/b>/.test(settings.html), "설정(→ 예산) 화면은 정기 항목을 넣는 정기 수입·지출 화면으로 가는 카드 링크를 보인다");
  // V22.9.149: 일자 칸은 /reserve-plans 새 정기 항목 칸(#add-recurring)의 select(1~31, 31 = 말일)이고 보이는 라벨 '매달 며칠'이 감싼다 — 라벨 글이 칸 이름이라 aria-label 이 없고, 고른 값도 'N일'·'말일'로 보인다.
  const addCardOf = (html) => (String(html).match(/<section\b[^>]*\bid="add-recurring"[\s\S]*?<\/section>/) || [""])[0];
  const dayLabelOf = (card) => (card.match(/<label\b[^>]*>((?:(?!<\/?label\b)[\s\S])*?<select name="day_of_month"[^>]*>[\s\S]*?<\/select>(?:(?!<\/?label\b)[\s\S])*?)<\/label>/) || [])[1] || "";
  const dayChoicesOf = (card) => {
    const options = [...dayLabelOf(card).matchAll(/<option value="(\d+)"( selected)?>([^<]*)<\/option>/g)];
    return { values: options.map((m) => Number(m[1])), texts: options.map((m) => m[3]), selected: (options.find((m) => m[2]) || options[0] || [])[1] || "" };
  };
  const reserve = await page(fx, `/reserve-plans?${HH}&month=2026-07`);
  eq(reserve.status, 200, "정기 수입·지출 화면 200");
  const dayLabel = dayLabelOf(addCardOf(reserve.html));
  ok(Boolean(dayLabel), "정기 일자 칸(새 정기 항목 칸의 select)이 라벨로 감싸진다");
  eq(dayLabel.replace(/<select[\s\S]*<\/select>/, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), "매달 며칠", "정기 일자 칸의 이름은 감싼 라벨의 보이는 글 '매달 며칠'이다(예전 aria-label '반복 일자(매월 며칠)' 자리)");
  const julyDays = dayChoicesOf(addCardOf(reserve.html));
  eq(julyDays.texts.join(" "), [...Array.from({ length: 30 }, (_, i) => `${i + 1}일`), "말일"].join(" "), "정기 일자 칸에 보이는 '매달 며칠 … N일' 글이 있다(고른 날이 1일~30일·말일로 보인다)");
  // V22.9.149: 기본값은 이번 달을 보면 오늘(7월 15일), 다른 달을 보면 예전처럼 1일이다(예전 폼은 늘 1).
  const augDays = dayChoicesOf(addCardOf((await page(fx, `/reserve-plans?${HH}&month=2026-08`)).html));
  eq(`${julyDays.values.join(",") === Array.from({ length: 31 }, (_, i) => i + 1).join(",") ? "1~31" : julyDays.values.join(",")} · 이번 달 기본 ${julyDays.selected} · 다른 달 기본 ${augDays.selected}`, "1~31 · 이번 달 기본 15 · 다른 달 기본 1", "정기 일자 입력은 1~31(31 = 말일)이고 기본값은 이번 달이면 오늘, 다른 달이면 1이다");
  // V22.9.149: 옛 설정 폼(.rowform — 일자 열 132px)이 없어졌다. 새 칸은 라벨 ‘매달 며칠’ 을 칸 위에 두어 열 너비에 기대지 않는다(위 라벨 단언).
  // 설정 화면 인라인 style 에 남았던 쓰는 요소 없는 옛 규칙도 지웠다 — 남아 있으면 이 단언이 죽은 규칙을 읽고 늘 통과했다.
  // 셸 CSS(1년 캐시 자산)의 `.abPageSettings .rowform` 한 줄은 자산 바이트를 바꾸지 않으려고 그대로 둔다(validate-responsive-operations-v22923).
  ok(!/\.rowform|recurDay/.test(settings.html), "설정(→ 예산) 화면에 옛 정기 폼(.rowform·.recurDay)의 칸·CSS 가 남지 않는다");
}));

done();
