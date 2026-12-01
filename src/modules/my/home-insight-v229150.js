// @build:imports-start
import { safeArray } from "../admin/backup-compare.js";
import { isRecurringSourceRow } from "../domain/spending-outlook.js";
import { AB_NAV_ICON_PATHS } from "../assets/icon-paths.js";
import { AB_ICON_MASK, iconMaskUrl } from "../assets/icon-mask-css.js";
import { addDays, formatDate, nowKstDate } from "../nlu/date-payment.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.150 홈 인사이트 시안 — 운영자 2026-12-01 “다음화면개편 진행해줘”(UI/UX 개편 계획서 5절 차례 3 ‘홈 인사이트’ + 운영자가 준
// 디자인 시스템 2판 앱 시안의 홈). 홈에 세 가지를 더하고, 누를 수 있는 홈 카드에 마우스·초점·누름 반응(계획서 ⑥)을 단다.
// 숫자는 모두 홈이 이미 읽은 값(그 달 기록·분류 통계·앞으로 나갈 돈)에서 낸다 — 새 DB 읽기가 없다(요청당 DB 호출 수 그대로).
//  ① 인사이트 한 문장: 그 달 지출에서 가장 큰 분류의 몫(홈 ‘카테고리’ 막대와 같은 분모·같은 반올림)과 그 분류의 가장 큰 한 건.
//  ② 이번 주 7칸: 월요일~일요일 날마다 지출 합(예전 ‘최근 7일’ 띠와 같은 셈 — 수입은 빼고 환불 연결 차감 전 금액, 옛 음수 지출은
//     돌아온 돈으로 뺀다). 오늘까지만 세고(미리 적은 앞날 기록은 ‘아직’), 홈은 보는 달의 기록만 읽으므로 그 달 앞의 날(달이 바뀌는 주)은
//     금액을 쓰지 않고 ‘지난달’ 로 둔다 — 없는 기록을 0원이라 하지 않는다. 그런 주의 합계는 ‘N월 1일부터’ 라고 범위를 밝힌다.
//  ③ 곧 나갈 정기 지출: ‘앞으로 나갈 돈’(homeUpcomingOut — 요약 카드의 같은 이름 칸과 같은 합계·같은 항목)을 날짜순으로 셋까지.
// Codex 처음 검토(2026-12-01, review-1.md)의 지적을 고친 판이다: 금액 가리기, 앞날 기록, 옛 음수 지출, 달이 바뀌는 주의 합계 범위,
// 분류 합과 그 달 지출이 다른 달의 문장, 환불 반영 표시, 환불 조회 실패, 이름 대체 순서, 방 전용 보기의 흐린 카드, 어두운 테마 막대.
// 재검토(review-2.md)의 지적도 고쳤다: 100% 를 조금 넘는 몫, 원문 이름의 금액, 오늘 뒤 환불, 움직임 줄이기·전환 시간, 320 폭 칸 금액의
// 단위, ‘지난달’·‘아직’ 글자 대비. 인사이트 링크는 같은 몫(%)이 있는 소비 분석 종합 리포트로 간다.

// 그 달 이름: 이번 달이면 ‘이번 달’, 올해의 다른 달이면 ‘7월’, 다른 해면 ‘2025년 12월’.
function homeInsightMonthNameV229150(month = "", isCurrentMonth = false) {
  if (isCurrentMonth) return "이번 달";
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(month || ""));
  if (!m) return "이번 달";
  const thisYear = formatDate(nowKstDate()).slice(0, 4);
  return `${m[1] === thisYear ? "" : `${Number(m[1])}년 `}${Number(m[2])}월`;
}

// ‘7월 4일’(다른 해는 ‘2025년 12월 31일’) — 화면에 ISO 날짜를 쓰지 않는다(지시서 V2 §5-2).
function homeInsightDayLabelV229150(day = "") {
  const value = String(day || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const thisYear = formatDate(nowKstDate()).slice(0, 4);
  return `${value.slice(0, 4) === thisYear ? "" : `${Number(value.slice(0, 4))}년 `}${Number(value.slice(5, 7))}월 ${Number(value.slice(8, 10))}일`;
}

// 사용자가 적은 이름을 한 줄에 맞게 자른다. 글자 묶음(grapheme) 단위라 ‘👩‍👩‍👦’ 같은 결합 이모지가 반쪽으로 갈리지 않는다
// (Intl.Segmenter 가 없는 곳에서만 코드 포인트 단위로 물러선다).
function homeInsightClipV229150(text = "", max = 16) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  let parts;
  try {
    parts = typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
      ? Array.from(new Intl.Segmenter("ko", { granularity: "grapheme" }).segment(value), (piece) => piece.segment)
      : [...value];
  } catch (_) {
    parts = [...value];
  }
  return parts.length > max ? `${parts.slice(0, max - 1).join("")}…` : value;
}

// 거래 이름: 최근 내역(home-sections.js renderMobileFeed)과 같은 대체 순서(메모 → 원문)다. 정기 기록의 기계 원문(‘recurring:…’)은
// 이름으로 쓰지 않고 분류로 물러선다. 원문에는 보통 금액이 들어 있고(‘점심 72000’) 금액 가리기는 단위 없는 숫자를 잡지 못하므로,
// 원문은 숫자가 든 낱말을 빼고 쓴다(‘점심’) — 남는 글이 없으면 분류(Codex 재검토 P1).
function homeInsightRowNameV229150(row = {}, fallback = "") {
  const memo = String(row?.memo || "").trim();
  if (memo) return memo;
  const raw = String(row?.raw_text || "").trim();
  if (raw && !raw.startsWith("recurring:")) {
    const words = raw.split(/\s+/).filter((word) => word && !/[0-9０-９]/.test(word)).join(" ");
    if (words) return words;
  }
  return fallback;
}

// 이번 주 칸의 짧은 금액(부호 없이): 1만 원 미만은 그대로(‘8,500’), 100만 원 미만은 만 원 단위 한 자리(‘7.2만’), 1억 원 미만은 만 원
// 단위 정수(‘123만’·‘1235만’ — 칸 폭 때문에 쉼표를 넣지 않는다), 그 위는 억 단위(‘1.2억’·‘123억’). 정확한 금액은 같은 칸의 읽기 프로그램용
// 글이 원 단위로 말한다.
function homeWeekAmountV229150(amount = 0) {
  const value = Math.abs(Math.round(Number(amount) || 0));
  if (!value) return "";
  if (value < 10000) return numberWithCommas(value);
  const man1 = Math.round(value / 1000) / 10;
  if (man1 < 100) return `${String(man1).replace(/\.0$/, "")}만`;
  const man = Math.round(value / 10000);
  if (man < 10000) return `${man}만`;
  const eok1 = Math.round(value / 10000000) / 10;
  if (eok1 < 100) return `${String(eok1).replace(/\.0$/, "")}억`;
  return `${Math.round(value / 100000000)}억`;
}

// 짧은 금액을 금액 가리기(client/lucian-e-mains.js accountbookAmountMaskClientMain)가 알아보게 싼다. ‘7.2만’·‘1.2억’ 은 단위가
// 붙어 있어 그대로 잡히고, 단위 없는 1만 원 미만(‘8,500’)만 금액 표식(data-ab-num-unit)을 단다 — 표식이 있으면 숫자만 가려 ‘만’
// 이 남으므로(크기가 드러난다) 단위가 붙은 꼴에는 달지 않는다.
function homeWeekAmountHtmlV229150(amount = 0) {
  const sign = Number(amount) < 0 ? "+" : "";
  const text = homeWeekAmountV229150(amount);
  if (!text) return "<span></span>";
  return Math.abs(Number(amount)) < 10000 ? `<span data-ab-num-unit="원">${sign}${escapeHtml(text)}</span>` : `<span>${sign}${escapeHtml(text)}</span>`;
}

// ① 인사이트 값. 지출 기록(수입·0원·음수를 뺀 기록)이 3건 미만이거나 분류 합이 0원 이하면 null(카드를 그리지 않는다 — 첫 기록 한 건에
// ‘100%’ 를 말하지 않는다). 백분율은 홈 ‘카테고리’ 막대(mobile-home.js topCatTotal·pct)와 같은 분모·같은 반올림이다: 환불 차감을 반영한
// 달은 분류 합, 아니면 그 달 지출 합계. 다만 그 분모가 요약 카드의 ‘지출’(stats.totals.expense)과 다르거나(다른 분류·다른 달 거래의
// 환불이 그 달 지출만 줄인 달) 100% 를 넘으면(다른 분류의 옛 음수 지출) ‘지출의 몇 %’ 라고 말할 수 없으므로 백분율 없이 가장 큰 분류만 말한다.
// 그 달에 오늘보다 뒤 날짜의 기록이 그 달 지출 통계에 들어 있으면 ‘썼어요’ 대신 ‘몫이에요’ 로 말한다(아직 일어나지 않은 돈이 분모나
// 분류 금액에 있다): 미리 적은 지출, 옛 음수 지출(돌아온 돈), 환불 날짜가 오늘 뒤인 연결 환불 차감(refundDeductions — 홈이 그 달 통계에
// 넣은 항목, 환불 날짜 = transaction_date)(Codex 재검토 P2).
function homeInsightV229150({ month = "", rows = [], stats = null, isCurrentMonth = false, refundFailed = false, refundDeductions = [] } = {}) {
  const expenseRows = safeArray(rows).filter((row) => row && row.type !== "income" && Number(row.amount || 0) > 0);
  if (expenseRows.length < 3) return null;
  const cats = safeArray(stats?.categories).filter((c) => c && Number(c.expense || 0) > 0);
  if (!cats.length) return null;
  const catSum = cats.reduce((sum, c) => sum + Number(c.expense || 0), 0);
  const netExpense = Number(stats?.totals?.expense || 0);
  const barTotal = stats?.refund ? catSum : netExpense;
  const top = cats[0];
  const topExpense = Number(top.expense || 0);
  const category = String(top.category || "기타지출");
  // 반올림 전에 본다: 1등 분류가 분모보다 크면(다른 분류의 옛 음수 지출로 그 달 지출이 줄어든 달) 100.01% 가 ‘100%’ 로 반올림되어
  // 통과하지 않게(Codex 재검토 P1).
  const pct = barTotal > 0 && topExpense <= barTotal && barTotal === netExpense ? Math.round((topExpense / barTotal) * 100) : null;
  const todayKey = formatDate(nowKstDate());
  const hasFuture = safeArray(rows).some((row) => row && row.type !== "income" && Number(row.amount || 0) !== 0 && String(row.transaction_date || "") > todayKey)
    || safeArray(refundDeductions).some((entry) => String(entry?.transaction_date || "") > todayKey);
  const monthName = homeInsightMonthNameV229150(month, isCurrentMonth);
  const topRows = expenseRows.filter((row) => String(row.category || "기타지출") === category);
  // 그 분류에서 가장 큰 한 건: 금액이 같으면 늦은 날짜, 같은 날이면 늦게 적은 것.
  const biggest = topRows.slice().sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0)
    || String(b.transaction_date || "").localeCompare(String(a.transaction_date || ""))
    || String(b.created_at || "").localeCompare(String(a.created_at || "")))[0] || null;
  // 분류 금액이 그 분류 기록의 합과 다르면(연결된 환불을 뺐거나 옛 음수 지출이 있다) 그렇다고 적는다 — 한 건뿐인 분류에서 그 결제가
  // 환불 뒤 금액으로 읽히지 않게 결제 금액을 따로 말한다.
  const rowsSum = topRows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const adjusted = rowsSum !== topExpense;
  const amountText = `${numberWithCommas(topExpense)}원${adjusted ? "(환불 반영)" : ""}`;
  let detail = `${category} ${amountText}`;
  if (biggest) {
    const name = homeInsightClipV229150(homeInsightRowNameV229150(biggest, category));
    const day = homeInsightDayLabelV229150(biggest.transaction_date);
    const bigAmount = `${numberWithCommas(Number(biggest.amount || 0))}원`;
    // 정기 규칙으로 들어온 기록(예약 실행·‘지금 반영’ 모두 같은 표시를 남긴다)과 미리 적은 앞날 기록은 그렇다고 덧붙인다.
    const tags = `${isRecurringSourceRow(biggest) ? "(정기 규칙으로 기록)" : ""}${String(biggest.transaction_date || "") > todayKey ? "(미리 적음)" : ""}`;
    const where = `${day ? `${day} ` : ""}${name}`;
    detail = topRows.length === 1
      ? (adjusted ? `${category} ${amountText} · ${where} 결제 ${bigAmount}${tags}` : `${category} ${amountText} · ${where} 한 건${tags}`)
      : `${category} ${numberWithCommas(topRows.length)}건 ${amountText} · 가장 큰 건 ${where} ${bigAmount}${tags}`;
  }
  // 환불 조회가 실패한 요청은 차감 전 숫자다(요약 카드도 ‘환불 차감 확인 불가’ 를 적는다).
  if (refundFailed) detail += " · 환불 차감 전 기록 기준";
  return { kicker: `${monthName} 인사이트`, monthName, category, pct, future: hasFuture, detail };
}

function renderHomeInsightV229150({ month = "", householdId = "", rows = [], stats = null, isCurrentMonth = false, refundFailed = false, refundDeductions = [] } = {}) {
  const insight = homeInsightV229150({ month, rows, stats, isCurrentMonth, refundFailed, refundDeductions });
  if (!insight) return "";
  const hh = householdId ? `&household_id=${encodeURIComponent(householdId)}` : "";
  // 소비 분석(/my/analysis)은 방 전용 보기 세션도 여는 주소다(auth/kakao-room-open.js ROOM_VIEW_PATHS_V229130).
  // 종합 리포트 보기(view=report)로 보낸다 — 같은 몫(%)이 ‘이번 달 지출 구성’ 에 있고, 기본 보기에서 분류 옆 %는 예산 사용률이다.
  // 홈 ‘카테고리 비율’ 의 ‘월간 리포트 →’(home-sections.js reportHref)와 같은 주소.
  const href = `/my/analysis?view=report&month=${encodeURIComponent(month)}${hh}`;
  const m = escapeHtml(insight.monthName);
  const c = escapeHtml(insight.category);
  // 조사가 바뀌지 않는 꼴만 쓴다(‘…에 썼어요’·‘… 몫이에요’) — 사용자가 지은 분류 이름의 받침을 따지지 않는다.
  const head = insight.pct === null
    ? (insight.future ? `${m} ${c} 몫이 가장 커요` : `${m} ${c}에 가장 많이 썼어요`)
    : (insight.future ? `${m} 지출의 <mark>${insight.pct}%</mark>가 ${c} 몫이에요` : `${m} 지출의 <mark>${insight.pct}%</mark>를 ${c}에 썼어요`);
  // 홈 HTML 35 KiB 예산 때문에 안쪽 요소에는 class 를 달지 않는다(CSS 는 .homeInsight 의 자식 선택자로 찾는다). 아이콘은 빈 <i> 의 CSS 마스크다.
  return `<a class="homeInsight" href="${escapeHtml(href)}"><i></i><span><small>${escapeHtml(insight.kicker)}</small><b>${head}</b><span>${escapeHtml(insight.detail)}</span><em>분석에서 자세히 보기 →</em></span></a>`;
}

// ② 이번 주 7칸(월요일 시작). 이번 달을 볼 때만 그린다(예전 ‘최근 7일’ 띠와 같은 조건).
function renderHomeThisWeekV229150({ rows = [], month = "", householdId = "", isCurrentMonth = false } = {}) {
  if (!isCurrentMonth) return "";
  const today = nowKstDate();
  const todayKey = formatDate(today);
  const mondayOffset = (new Date(`${todayKey}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = [];
  for (let i = 0; i < 7; i += 1) days.push(formatDate(addDays(today, i - mondayOffset)));
  // 날마다 부호 있는 합: 옛 음수 지출(환불을 음수로 적은 기록)은 그날 지출에서 빠진다(요약 카드의 ‘지출’ 셈과 같다).
  const spend = Object.create(null);
  for (const row of safeArray(rows)) {
    if (!row || row.type === "income") continue;
    const key = String(row.transaction_date || "");
    if (days.includes(key)) spend[key] = (spend[key] || 0) + Number(row.amount || 0);
  }
  const inMonth = (key) => key.slice(0, 7) === String(month || "");
  // 센 날 = 보는 달 안이고 오늘까지인 날. 합계·막대 기준은 그 날들만 쓴다.
  const counted = days.filter((key) => inMonth(key) && key <= todayKey);
  const peak = Math.max(0, ...counted.map((key) => Number(spend[key] || 0)));
  const total = counted.reduce((sum, key) => sum + Number(spend[key] || 0), 0);
  const names = ["월", "화", "수", "목", "금", "토", "일"];
  // 읽기 프로그램용 날짜: 보는 달의 날은 ‘6일’, 다른 달의 날은 ‘6월 29일’. 이어진 ‘아직’·‘지난달’ 날은 한 범위로 묶는다(‘10~12일 아직’).
  const dayWord = (key) => (inMonth(key) ? `${Number(key.slice(8, 10))}일` : homeInsightDayLabelV229150(key));
  const rangeWord = (from, to) => (from === to ? dayWord(from)
    : inMonth(from) && inMonth(to) ? `${Number(from.slice(8, 10))}~${Number(to.slice(8, 10))}일`
      : from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(5, 7))}월 ${Number(from.slice(8, 10))}~${Number(to.slice(8, 10))}일`
        : `${dayWord(from)}~${dayWord(to)}`);
  const said = [];
  let run = null;
  const flush = () => { if (run) said.push(`${rangeWord(run.from, run.to)} ${run.word}`); run = null; };
  const cells = days.map((key, index) => {
    const future = key > todayKey;
    const before = !future && !inMonth(key);
    const amount = future || before ? 0 : Number(spend[key] || 0);
    // 막대는 이번 주 가장 많이 쓴 날 대비 비율이다. 쓴 날인데 막대가 보이지 않게 되지 않도록 하한 8%. 돌아온 돈만 있는 날은 막대가 없다.
    const height = peak > 0 && amount > 0 ? Math.max(8, Math.round((amount / peak) * 100)) : 0;
    const cls = [key === todayKey ? "isToday" : "", future ? "isFuture" : "", before ? "isOut" : ""].filter(Boolean).join(" ");
    const day = Number(key.slice(8, 10));
    if (future || before) {
      const word = future ? "아직" : "지난달";
      if (run && run.word === word) run.to = key; else { flush(); run = { from: key, to: key, word }; }
      // 오지 않은 날·지난달 날은 막대 자리 없이 상태 글만(칸 높이는 같은 줄의 다른 칸이 정하고, 글은 아래로 붙는다).
      return `<span class="${cls}"><b>${names[index]}</b>${day}<span>${word}</span></span>`;
    }
    flush();
    said.push(`${dayWord(key)}${key === todayKey ? " 오늘" : ""} ${amount < 0 ? `돌아온 돈 ${numberWithCommas(-amount)}원` : `${numberWithCommas(amount)}원`}`);
    return `<span${cls ? ` class="${cls}"` : ""}><b>${names[index]}</b>${day}<i${height ? ` style="--v:${height}%"` : ""}></i>${amount ? homeWeekAmountHtmlV229150(amount) : ""}</span>`;
  }).join("");
  flush();
  // 달이 바뀌는 주: 그 달 앞의 날은 이 홈이 읽지 않았으므로 합계가 ‘이번 주 전체’ 가 아니다 — 범위를 밝힌다.
  const partial = days.some((key) => key <= todayKey && !inMonth(key));
  const range = partial ? `${Number(String(month).slice(5, 7))}월 1일부터 ` : "";
  const sum = `${range}${total < 0 ? "돌아온 돈" : "지출"} <b>${numberWithCommas(Math.abs(total))}원</b>`;
  const hh = householdId ? `&household_id=${encodeURIComponent(householdId)}` : "";
  const calendarHref = `/app?month=${encodeURIComponent(month)}${hh}&view=calendar#calendar`;
  // 7칸은 그림 하나(role="img")로 읽히고 이름표 하나가 날마다의 값을 말한다 — 칸마다 숨긴 글을 두던 꼴보다 홈 HTML 이 1 KB 가까이 작고(홈 35 KiB 예산),
  // 읽기 프로그램은 한 번에 한 주를 듣는다. 화면의 칸 글자(‘7.2만’·‘아직’·‘지난달’)는 그림의 일부라 따로 읽히지 않는다.
  return `<section class="homeTw"><div><h2>이번 주</h2><span>${sum}</span><a href="${escapeHtml(calendarHref)}">달력</a></div><div class="homeTwDays" role="img" aria-label="${escapeHtml(`날마다 지출: ${said.join(", ")}`)}">${cells}</div></section>`;
}

// ③ 곧 나갈 정기 지출 목록. 항목 = homeUpcomingOut 의 대기 규칙(pendingFixed) + 짝 없는 정기지출 납부(planEntries) — 합계가 요약 카드의
// ‘앞으로 나갈 돈’ 과 같다. 날짜가 지났는데 아직 기록되지 않은 규칙은 ‘반영 대기’ 로 적는다(예약 실행이 다음에 넣는다).
function homeUpcomingItemsV229150(upcoming = null, month = "") {
  if (!upcoming || !upcoming.available) return [];
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || ""));
  if (!m) return [];
  const lastDay = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  const ruleItems = safeArray(upcoming.pendingFixed).map((rule) => {
    const day = Math.min(lastDay, Math.max(1, Number(rule?.day_of_month || 1)));
    return { name: String(rule?.memo || rule?.category || "정기 지출"), amount: Number(rule?.amount || 0), date: `${month}-${String(day).padStart(2, "0")}` };
  });
  const planItems = safeArray(upcoming.planEntries).map((entry) => ({ name: String(entry?.plan?.name || "정기 지출"), amount: Number(entry?.plan?.amount || 0), date: String(entry?.date || "") }));
  return [...ruleItems, ...planItems]
    // 금액으로 거르지 않는다 — ‘N건’ 이 요약 카드·월말 예상의 건수(pendingFixed + planEntries)와 늘 같아야 한다.
    .filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item.date))
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "ko"));
}

function homeUpcomingWhenV229150(date = "", today = "") {
  if (!date || !today) return "";
  if (date < today) return "반영 대기";
  if (date === today) return "오늘";
  const diff = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  return diff === 1 ? "내일" : `${diff}일 뒤`;
}

function renderHomeUpcomingListV229150({ upcoming = null, month = "", today = "" } = {}) {
  const items = homeUpcomingItemsV229150(upcoming, month);
  if (!items.length) return null;
  // 한 줄 = 날짜(span) · 이름(span) · 때(em) · 금액(b). 홈 HTML 예산 때문에 class 없이 순서로 찾는다(‘외 N건’ 줄만 small).
  const shown = items.slice(0, 3).map((item) => `<li><span>${escapeHtml(`${Number(item.date.slice(5, 7))}월 ${Number(item.date.slice(8, 10))}일`)}</span><span>${escapeHtml(homeInsightClipV229150(item.name, 14))}</span><em>${escapeHtml(homeUpcomingWhenV229150(item.date, today))}</em><b>${numberWithCommas(item.amount)}원</b></li>`).join("");
  const more = items.length > 3 ? `<li><small>외 ${numberWithCommas(items.length - 3)}건</small></li>` : "";
  return { count: items.length, total: Number(upcoming.total || 0), html: `<ul class="homeUpList">${shown}${more}</ul>` };
}

// 시안 단계의 화면 CSS(적용하면 1년 캐시 자산으로 옮긴다). 색은 셸 공용 토큰만 써서 어두운 테마·컬러톤을 따라가고, 움직임은 셸의 움직임
// 눈금(--ab12-dur·--ab12-dur-fast·--ab12-ease)만 쓴다. 글자·선은 accent, 채운 막대는 밝은 테마 action·어두운 테마 accent(어두운 바탕의
// 선 색과 구별되게), 형광펜은 카드마다 숫자 하나(디자인 시스템 2판 규칙 — V22.9.149 정기 화면과 같다). 마우스 반응은 마우스가 있는 기기에서
// 누를 수 있는 카드에만(방 전용 보기가 흐리게 만든 카드 — aria-disabled — 는 빼고). 전환과 누름 축소는 ‘움직임 줄이기 설정 없음’
// (prefers-reduced-motion:no-preference) 안에만 둔다 — 줄이기 규칙을 따로 두면 :not() 이 더한 명시도에 져서 축소가 남았다. 전환 규칙은
// 셸 공용 링크 전환(body.abV22812Shell :is(a,…) — 같은 명시도, 뒤에 실림)에 덮이지 않게 같은 live 선택자를 쓴다(Codex 재검토 P2·P3).
// 칸 금액은 자르지 않는다(가장 긴 ‘+9999만’ 이 320 폭 칸보다 3px 남짓 넓다 — 잘리면 ‘만’ 이 빠져 9,999원으로 읽힌다. 가운데 맞춤이라
// 칸 사이 틈으로 양쪽 1.5px 씩 나간다). 아이콘 묶음(assets/icon-paths.js)이 이 모듈보다 뒤에 이어 붙으므로 함수로 두어 그릴 때 읽는다.
function homeInsightCssV229150() {
  const cards = ":is(.homeInsight,.homeReserveCard,.abEntryBar)";
  const live = `body.abV22812Shell ${cards}:not([aria-disabled="true"])`;
  return `
.homeInsight{display:flex;gap:14px;align-items:flex-start;margin:12px 0 0;padding:16px 18px;border:1px solid var(--ab12-line,#e9ebee);border-radius:20px;background:var(--ab12-surface,#fff);color:var(--ab12-text,#191f28);text-decoration:none}
.homeInsight>i{flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:var(--ab12-text,#191f28)}
.homeInsight>i::before{content:"";width:20px;height:20px;background:var(--ab12-surface,#fff);--ab-ico:${iconMaskUrl(AB_NAV_ICON_PATHS.stats)};${AB_ICON_MASK}}
.homeInsight>span{display:flex;flex-direction:column;gap:4px;min-width:0}
.homeInsight>span>small{font-size:12px;font-weight:700;color:var(--ab12-accent,#1d4ed8)}
.homeInsight>span>b{font-size:17px;font-weight:700;line-height:1.4;letter-spacing:-.02em;word-break:keep-all;color:var(--ab12-text,#191f28)}
.homeInsight mark,.homePace mark{background:color-mix(in srgb,var(--ab12-brand,#3182f6) 22%,transparent);color:inherit;border-radius:4px;padding:0 2px}
.homeInsight>span>span{font-size:13px;line-height:1.5;color:var(--ab12-muted,#5f6b7a);word-break:keep-all;overflow-wrap:anywhere}
.homeInsight>span>em{margin-top:2px;font-size:13px;font-style:normal;font-weight:700;color:var(--ab12-accent,#1d4ed8)}
.homeTw{margin:12px 0 0;padding:14px 12px 12px;border:1px solid var(--ab12-line,#e9ebee);border-radius:20px;background:var(--ab12-surface,#fff)}
.homeTw>div:first-child{display:flex;align-items:baseline;gap:10px;padding:0 4px 10px}
.homeTw h2{margin:0;font-size:16px;font-weight:700;letter-spacing:-.02em;white-space:nowrap}
.homeTw>div:first-child>span{margin-left:auto;min-width:0;font-size:13px;color:var(--ab12-muted,#5f6b7a);text-align:right}
.homeTw>div:first-child>span>b{color:var(--ab12-text,#191f28);font-variant-numeric:tabular-nums;white-space:nowrap}
.homeTw>div:first-child>a{display:inline-flex;flex:none;align-items:center;justify-content:center;min-width:44px;min-height:44px;margin:-12px -8px -12px 0;font-size:13px;font-weight:700;color:var(--ab12-accent,#1d4ed8);text-decoration:none}
.homeTwDays{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.homeTwDays>span{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0;padding:8px 0 6px;border-radius:12px;background:var(--ab12-surface-raised,#f4f6f8);color:var(--ab12-text,#191f28);font-size:15px;font-weight:700;line-height:1.25}
.homeTwDays>span.isToday{outline:2px solid var(--ab12-accent,#1d4ed8);outline-offset:-2px;background:var(--ab12-accent-soft,#e8f3ff)}
.homeTwDays>span:is(.isFuture,.isOut){background:transparent;box-shadow:inset 0 0 0 1px var(--ab12-line,#e9ebee)}
.homeTwDays b{font-size:12px;font-weight:500;color:var(--ab12-muted,#5f6b7a)}
.homeTwDays i{position:relative;display:block;width:8px;height:26px;overflow:hidden;border-radius:999px;background:var(--ab12-line,#e9ebee)}
.homeTwDays i::after{content:"";position:absolute;left:0;right:0;bottom:0;height:var(--v,0%);border-radius:999px;background:var(--ab12-action,#2563eb)}
html[data-ab-resolved-theme="dark"] .homeTwDays i::after{background:var(--ab12-accent,#93c5fd)}
.homeTwDays span span{margin-top:auto;font-size:11px;font-weight:600;color:var(--ab12-muted,#5f6b7a);font-variant-numeric:tabular-nums;white-space:nowrap}
.homeTwDays :is(.isFuture,.isOut) span{font-weight:500}
@media (max-width:359px){.homeTwDays{gap:4px}.homeTwDays span span{font-size:10px;letter-spacing:-.03em}}
.homeReserveCard.homeUpcomingCard{position:relative;display:block}
.homeUpcomingCard .homeReserveGo{position:absolute;top:14px;right:14px}
.homeUpcomingCard .homeReserveEyebrow,.homeUpcomingCard .homeReserveCopy>b{padding-right:78px}
.homeUpList{display:flex;flex-direction:column;gap:7px;margin:10px 0 4px;padding:0;list-style:none}
.homeUpList li{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;align-items:center;gap:8px}
.homeReserveCard .homeUpList li>span:first-child{min-width:46px;font-size:12px;font-weight:600;color:var(--ab12-muted,#5f6b7a);font-variant-numeric:tabular-nums}
.homeReserveCard .homeUpList li>span+span{overflow:hidden;font-size:14px;font-weight:600;color:var(--ab12-text,#191f28);text-overflow:ellipsis;white-space:nowrap}
.homeReserveCard .homeUpList em{padding:2px 7px;border-radius:999px;background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-accent,#1d4ed8);font-size:11px;font-style:normal;font-weight:700;white-space:nowrap}
.homeReserveCard .homeUpList b{font-size:14px;font-weight:700;color:var(--ab12-text,#191f28);font-variant-numeric:tabular-nums;white-space:nowrap}
.homeReserveCard .homeUpList small{grid-column:1/-1;font-size:12px;color:var(--ab12-muted,#5f6b7a)}
.homeInsight:focus-visible,.homeReserveCard:focus-visible,.abEntryBar:focus-visible,.homeTw a:focus-visible,.homeSummaryGo:focus-visible{outline:3px solid var(--ab12-accent,#1d4ed8);outline-offset:3px}
@media (hover:hover) and (pointer:fine){
${live}:hover{border-color:var(--ab12-brand,#3182f6);box-shadow:0 0 0 1px var(--ab12-brand,#3182f6),0 0 18px color-mix(in srgb,var(--ab12-brand,#3182f6) 28%,transparent)}
html[data-ab-resolved-theme="dark"] ${live}:hover{box-shadow:0 0 0 1px var(--ab12-brand,#4e96fa),0 0 24px color-mix(in srgb,var(--ab12-brand,#4e96fa) 45%,transparent)}
}
@media (hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference){${live}{transition:border-color var(--ab12-dur) var(--ab12-ease),box-shadow var(--ab12-dur) var(--ab12-ease),transform var(--ab12-dur-fast) var(--ab12-ease)}}
@media (prefers-reduced-motion:no-preference){${live}:active{transform:scale(.985)}}
`;
}
// @build:exports-start
export {
  homeInsightCssV229150, renderHomeInsightV229150, renderHomeThisWeekV229150,
  renderHomeUpcomingListV229150,
};
// @build:exports-end
