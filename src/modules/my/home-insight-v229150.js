// @build:imports-start
import { safeArray } from "../admin/backup-compare.js";
import { isRecurringSourceRow } from "../domain/spending-outlook.js";
import { addDays, formatDate, nowKstDate } from "../nlu/date-payment.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.150 홈 인사이트 시안 — 운영자 2026-12-01 “다음화면개편 진행해줘”(UI/UX 개편 계획서 5절 차례 3 ‘홈 인사이트’ + 운영자가 준
// 디자인 시스템 2판 앱 시안의 홈). 홈에 세 가지를 더하고, 누를 수 있는 홈 카드에 마우스·초점·누름 반응(계획서 ⑥)을 단다.
// 숫자는 모두 홈이 이미 읽은 값(그 달 기록·분류 통계·앞으로 나갈 돈)에서 낸다 — 새 DB 읽기가 없다(요청당 DB 호출 수 그대로).
//  ① 인사이트 한 문장: 그 달 지출에서 가장 큰 분류의 몫(홈 ‘카테고리’ 막대와 같은 분모·같은 반올림)과 가장 큰 한 건.
//  ② 이번 주 7칸: 월요일~일요일 날마다 지출 합(예전 ‘최근 7일’ 띠와 같은 셈 — 수입은 빼고 환불 차감 전 금액). 홈은 보는 달의 기록만
//     읽으므로 그 달 밖의 날(달이 바뀌는 주의 앞뒤 날)은 금액을 쓰지 않고 ‘다른 달’ 로 둔다 — 없는 기록을 0원이라 하지 않는다.
//  ③ 곧 나갈 정기 지출: ‘앞으로 나갈 돈’(homeUpcomingOut — 요약 카드의 같은 이름 칸과 같은 합계·같은 항목)을 날짜순으로 셋까지.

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

// 사용자가 적은 이름을 한 줄에 맞게 자른다(글자 단위 — 이모지·한글이 반쪽으로 갈리지 않게).
function homeInsightClipV229150(text = "", max = 16) {
  const chars = [...String(text || "").replace(/\s+/g, " ").trim()];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : chars.join("");
}

// 이번 주 칸의 짧은 금액: 1만 원 미만은 그대로(‘8,500’), 1억 원 미만은 만 원 단위 한 자리(‘7.2만’), 그 위는 억 단위 한 자리(‘1.2억’).
// 정확한 금액은 같은 칸의 읽기 프로그램용 글이 원 단위로 말한다.
function homeWeekAmountV229150(amount = 0) {
  const value = Math.max(0, Math.round(Number(amount) || 0));
  if (!value) return "";
  if (value < 10000) return numberWithCommas(value);
  if (value < 100000000) return `${String(Math.round(value / 1000) / 10).replace(/\.0$/, "")}만`;
  return `${String(Math.round(value / 10000000) / 10).replace(/\.0$/, "")}억`;
}

// ① 인사이트 값. 지출 기록이 3건 미만이거나 분류 합이 0원 이하면 null(카드를 그리지 않는다 — 첫 기록 한 건에 ‘100%’ 를 말하지 않는다).
// 백분율은 홈 ‘카테고리’ 막대(mobile-home.js topCatTotal·pct)와 같은 분모·같은 반올림이다: 환불 차감을 반영한 달은 분류 합, 아니면 그 달 지출 합계.
// 둘째 줄은 그 분류만 말한다 — 건수(분류 묶음과 같은 열쇠: 분류가 비면 ‘기타지출’)와 그 분류에서 가장 큰 한 건.
function homeInsightV229150({ month = "", rows = [], stats = null, isCurrentMonth = false } = {}) {
  const expenseRows = safeArray(rows).filter((row) => row && row.type !== "income" && Number(row.amount || 0) > 0);
  if (expenseRows.length < 3) return null;
  const cats = safeArray(stats?.categories).filter((c) => c && Number(c.expense || 0) > 0);
  if (!cats.length) return null;
  const total = stats?.refund ? cats.reduce((sum, c) => sum + Number(c.expense || 0), 0) : Number(stats?.totals?.expense || 0);
  if (!(total > 0)) return null;
  const top = cats[0];
  const category = String(top.category || "기타지출");
  const pct = Math.round((Number(top.expense || 0) / total) * 100);
  const monthName = homeInsightMonthNameV229150(month, isCurrentMonth);
  const topRows = expenseRows.filter((row) => String(row.category || "기타지출") === category);
  // 그 분류에서 가장 큰 한 건: 금액이 같으면 늦은 날짜, 같은 날이면 늦게 적은 것. 매달 자동 기록이면 그렇다고 덧붙인다(월세가 늘 1등인 달도 읽히게).
  const biggest = topRows.slice().sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0)
    || String(b.transaction_date || "").localeCompare(String(a.transaction_date || ""))
    || String(b.created_at || "").localeCompare(String(a.created_at || "")))[0] || null;
  const amountText = `${numberWithCommas(Number(top.expense || 0))}원`;
  let detail = `${category} ${amountText}`;
  if (biggest) {
    const name = homeInsightClipV229150(biggest.memo || category);
    const day = homeInsightDayLabelV229150(biggest.transaction_date);
    const auto = typeof isRecurringSourceRow === "function" && isRecurringSourceRow(biggest) ? "(매달 자동 기록)" : "";
    detail = topRows.length === 1
      ? `${category} ${amountText} · ${day ? `${day} ` : ""}${name} 한 건${auto}`
      : `${category} ${numberWithCommas(topRows.length)}건 ${amountText} · 가장 큰 건 ${day ? `${day} ` : ""}${name} ${numberWithCommas(Number(biggest.amount || 0))}원${auto}`;
  }
  return { kicker: `${monthName} 인사이트`, monthName, category, pct, detail };
}

function renderHomeInsightV229150({ month = "", householdId = "", rows = [], stats = null, isCurrentMonth = false } = {}) {
  const insight = homeInsightV229150({ month, rows, stats, isCurrentMonth });
  if (!insight) return "";
  const hh = householdId ? `&household_id=${encodeURIComponent(householdId)}` : "";
  // 소비 분석(/my/analysis)은 방 전용 보기 세션도 여는 주소다(auth/kakao-room-open.js ROOM_VIEW_PATHS_V229130).
  const href = `/my/analysis?month=${encodeURIComponent(month)}${hh}`;
  const icon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/></svg>`;
  return `<a class="homeInsight" href="${escapeHtml(href)}"><span class="homeInsightIcon" aria-hidden="true">${icon}</span><span class="homeInsightBody"><span class="homeInsightKicker">${escapeHtml(insight.kicker)}</span><b class="homeInsightHead">${escapeHtml(insight.monthName)} 지출의 <mark>${insight.pct}%</mark>를 ${escapeHtml(insight.category)}에 썼어요</b><span class="homeInsightDetail">${escapeHtml(insight.detail)}</span><span class="homeInsightGo">분석에서 자세히 보기 →</span></span></a>`;
}

// ② 이번 주 7칸(월요일 시작). 이번 달을 볼 때만 그린다(예전 ‘최근 7일’ 띠와 같은 조건).
function renderHomeThisWeekV229150({ rows = [], month = "", householdId = "", isCurrentMonth = false } = {}) {
  if (!isCurrentMonth) return "";
  const today = nowKstDate();
  const todayKey = formatDate(today);
  const mondayOffset = (new Date(`${todayKey}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = [];
  for (let i = 0; i < 7; i += 1) days.push(formatDate(addDays(today, i - mondayOffset)));
  const spend = Object.create(null);
  for (const row of safeArray(rows)) {
    if (!row || row.type === "income") continue;
    const key = String(row.transaction_date || "");
    if (days.includes(key)) spend[key] = (spend[key] || 0) + Number(row.amount || 0);
  }
  const inMonth = (key) => key.slice(0, 7) === String(month || "");
  const peak = Math.max(0, ...days.filter(inMonth).map((key) => Number(spend[key] || 0)));
  const total = days.filter(inMonth).reduce((sum, key) => sum + Math.max(0, Number(spend[key] || 0)), 0);
  const names = ["월", "화", "수", "목", "금", "토", "일"];
  const cells = days.map((key, index) => {
    const out = !inMonth(key);
    const amount = out ? 0 : Math.max(0, Number(spend[key] || 0));
    const future = key > todayKey;
    // 막대는 이번 주 가장 많이 쓴 날 대비 비율이다. 쓴 날인데 막대가 보이지 않게 되지 않도록 하한 8%.
    const height = !out && peak > 0 && amount > 0 ? Math.max(8, Math.round((amount / peak) * 100)) : 0;
    const cls = [key === todayKey ? "isToday" : "", future ? "isFuture" : "", out ? "isOut" : ""].filter(Boolean).join(" ");
    const sr = out ? "다른 달" : amount ? `지출 ${numberWithCommas(amount)}원` : future ? "아직" : "지출 없음";
    return `<li${cls ? ` class="${cls}"` : ""}${key === todayKey ? ' aria-current="date"' : ""}><b>${names[index]}</b><em>${Number(key.slice(8, 10))}</em><i${height ? ` style="--v:${height}%"` : ""}></i><span class="homeTwAmt" aria-hidden="true">${out ? "–" : escapeHtml(homeWeekAmountV229150(amount))}</span><span class="homeTwSr">${escapeHtml(`${homeInsightDayLabelV229150(key)} ${sr}`)}</span></li>`;
  }).join("");
  const hh = householdId ? `&household_id=${encodeURIComponent(householdId)}` : "";
  const calendarHref = `/app?month=${encodeURIComponent(month)}${hh}&view=calendar#calendar`;
  return `<section class="homeTw" aria-labelledby="homeTwTitle"><div class="homeTwHead"><h2 id="homeTwTitle">이번 주</h2><span class="homeTwSum">지출 <b>${numberWithCommas(total)}원</b></span><a href="${escapeHtml(calendarHref)}">달력</a></div><ol class="homeTwDays">${cells}</ol></section>`;
}

// ③ 곧 나갈 정기 지출 목록. 항목 = homeUpcomingOut 의 대기 규칙(pendingFixed) + 짝 없는 정기지출 납부(planEntries) — 합계가 요약 카드의
// ‘앞으로 나갈 돈’ 과 같다. 날짜가 지났는데 아직 기록되지 않은 규칙은 ‘반영 대기’ 로 적는다(예약 실행이 다음에 넣는다).
function homeUpcomingItemsV229150(upcoming = null, month = "", today = "") {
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
  const items = homeUpcomingItemsV229150(upcoming, month, today);
  if (!items.length) return null;
  const shown = items.slice(0, 3).map((item) => `<li><span class="homeUpWhen">${escapeHtml(`${Number(item.date.slice(5, 7))}월 ${Number(item.date.slice(8, 10))}일`)}</span><span class="homeUpName">${escapeHtml(homeInsightClipV229150(item.name, 14))}</span><em class="homeUpChip">${escapeHtml(homeUpcomingWhenV229150(item.date, today))}</em><b class="homeUpAmt">${numberWithCommas(item.amount)}원</b></li>`).join("");
  const more = items.length > 3 ? `<li class="homeUpMore">외 ${numberWithCommas(items.length - 3)}건</li>` : "";
  return { count: items.length, total: Number(upcoming.total || 0), html: `<ul class="homeUpList">${shown}${more}</ul>` };
}

// 시안 단계의 화면 CSS(적용하면 1년 캐시 자산으로 옮긴다). 색은 셸 공용 토큰만 써서 어두운 테마·컬러톤을 따라간다.
// 글자·선은 accent, 채운 막대만 action, 형광펜은 카드마다 숫자 하나(디자인 시스템 2판 규칙 — V22.9.149 정기 화면과 같다).
// 마우스 반응은 마우스가 있는 기기에서 누를 수 있는 카드에만, 움직임 줄이기 설정이면 끈다.
const HOME_INSIGHT_CSS_V229150 = `
.homeInsight{display:flex;gap:14px;align-items:flex-start;margin:12px 0 0;padding:16px 18px;border:1px solid var(--ab12-line,#e9ebee);border-radius:20px;background:var(--ab12-surface,#fff);color:var(--ab12-text,#191f28);text-decoration:none}
.homeInsightIcon{flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:var(--ab12-text,#191f28);color:var(--ab12-surface,#fff)}
.homeInsightIcon svg{width:20px;height:20px}
.homeInsightBody{display:flex;flex-direction:column;gap:4px;min-width:0}
.homeInsightKicker{font-size:12px;font-weight:700;color:var(--ab12-accent,#1d4ed8)}
.homeInsightHead{font-size:17px;font-weight:700;line-height:1.4;letter-spacing:-.02em;word-break:keep-all;color:var(--ab12-text,#191f28)}
.homeInsightHead mark,.homePace mark.homeMk{background:color-mix(in srgb,var(--ab12-brand,#3182f6) 22%,transparent);color:inherit;border-radius:4px;padding:0 2px}
.homeInsightDetail{font-size:13px;line-height:1.5;color:var(--ab12-muted,#5f6b7a);word-break:keep-all}
.homeInsightGo{margin-top:2px;font-size:13px;font-weight:700;color:var(--ab12-accent,#1d4ed8)}
.homeTw{margin:12px 0 0;padding:14px 12px 12px;border:1px solid var(--ab12-line,#e9ebee);border-radius:20px;background:var(--ab12-surface,#fff)}
.homeTwHead{display:flex;align-items:baseline;gap:10px;padding:0 4px 10px}
.homeTwHead h2{margin:0;font-size:16px;font-weight:700;letter-spacing:-.02em}
.homeTwSum{margin-left:auto;font-size:13px;color:var(--ab12-muted,#5f6b7a)}
.homeTwSum b{color:var(--ab12-text,#191f28);font-variant-numeric:tabular-nums}
.homeTwHead a{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;margin:-12px -8px -12px 0;font-size:13px;font-weight:700;color:var(--ab12-accent,#1d4ed8);text-decoration:none}
.homeTwDays{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin:0;padding:0;list-style:none}
.homeTwDays li{position:relative;display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0;padding:8px 0 6px;border-radius:12px;background:var(--ab12-surface-raised,#f4f6f8)}
.homeTwDays li.isToday{outline:2px solid var(--ab12-accent,#1d4ed8);outline-offset:-2px;background:var(--ab12-accent-soft,#e8f3ff)}
.homeTwDays li.isFuture,.homeTwDays li.isOut{background:transparent;box-shadow:inset 0 0 0 1px var(--ab12-line,#e9ebee)}
.homeTwDays li>b{font-size:12px;font-weight:500;color:var(--ab12-muted,#5f6b7a)}
.homeTwDays li>em{font-style:normal;font-size:15px;font-weight:700}
.homeTwDays li>i{position:relative;display:block;width:6px;height:26px;overflow:hidden;border-radius:999px;background:var(--ab12-line,#e9ebee)}
.homeTwDays li>i::after{content:"";position:absolute;left:0;right:0;bottom:0;height:var(--v,0%);border-radius:999px;background:var(--ab12-action,#2563eb)}
.homeTwAmt{min-height:15px;font-size:11px;font-weight:600;color:var(--ab12-muted,#5f6b7a);font-variant-numeric:tabular-nums;white-space:nowrap}
.homeTwSr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.homeReserveCard.homeUpcomingCard{position:relative;display:block}
.homeUpcomingCard .homeReserveGo{position:absolute;top:14px;right:14px}
.homeUpcomingCard .homeReserveEyebrow,.homeUpcomingCard .homeReserveCopy>b{padding-right:78px}
.homeUpList{display:flex;flex-direction:column;gap:7px;margin:10px 0 4px;padding:0;list-style:none}
.homeUpList li{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;align-items:center;gap:8px}
.homeUpWhen{min-width:46px;font-size:12px;font-weight:600;color:var(--ab12-muted,#5f6b7a);font-variant-numeric:tabular-nums}
.homeUpName{overflow:hidden;font-size:14px;font-weight:600;color:var(--ab12-text,#191f28);text-overflow:ellipsis;white-space:nowrap}
.homeUpChip{padding:2px 7px;border-radius:999px;background:var(--ab12-accent-soft,#e8f3ff);color:var(--ab12-accent,#1d4ed8);font-size:11px;font-style:normal;font-weight:700;white-space:nowrap}
.homeUpList b.homeUpAmt{font-size:14px;font-weight:700;color:var(--ab12-text,#191f28);font-variant-numeric:tabular-nums;white-space:nowrap}
.homeUpList li.homeUpMore{display:block;font-size:12px;color:var(--ab12-muted,#5f6b7a)}
.homeInsight:focus-visible,.homeReserveCard:focus-visible,.abEntryBar:focus-visible,.homeTwHead a:focus-visible,.homeSummaryGo:focus-visible{outline:3px solid var(--ab12-accent,#1d4ed8);outline-offset:3px}
@media (hover:hover) and (pointer:fine){
.homeInsight,.homeReserveCard,.abEntryBar{transition:border-color .18s cubic-bezier(.2,.8,.2,1),box-shadow .18s cubic-bezier(.2,.8,.2,1),transform .12s cubic-bezier(.2,.8,.2,1)}
.homeInsight:hover,.homeReserveCard:hover,.abEntryBar:hover{border-color:var(--ab12-brand,#3182f6);box-shadow:0 0 0 1px var(--ab12-brand,#3182f6),0 0 18px color-mix(in srgb,var(--ab12-brand,#3182f6) 28%,transparent)}
html[data-ab-resolved-theme="dark"] .homeInsight:hover,html[data-ab-resolved-theme="dark"] .homeReserveCard:hover,html[data-ab-resolved-theme="dark"] .abEntryBar:hover{box-shadow:0 0 0 1px var(--ab12-brand,#4e96fa),0 0 24px color-mix(in srgb,var(--ab12-brand,#4e96fa) 45%,transparent)}
}
.homeInsight:active,.homeReserveCard:active,.abEntryBar:active{transform:scale(.985)}
@media (prefers-reduced-motion:reduce){.homeInsight,.homeReserveCard,.abEntryBar{transition:none}.homeInsight:active,.homeReserveCard:active,.abEntryBar:active{transform:none}}
`;
// @build:exports-start
export {
  HOME_INSIGHT_CSS_V229150, renderHomeInsightV229150, renderHomeThisWeekV229150,
  renderHomeUpcomingListV229150,
};
// @build:exports-end
