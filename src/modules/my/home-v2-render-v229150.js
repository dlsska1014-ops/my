// @build:imports-start
import {
  homeInsightClipV229150, homeUpcomingItemsV229150, homeUpcomingWhenV229150,
  homeWeekAmountHtmlV229150,
} from "./home-insight-v229150.js";
import { categoryKey } from "../web/quick-chip-icons.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.150 홈 개편의 본문 조각(머리 카드 아래). 값은 home-v2-model-v229150.js 가 만든다 — 여기서는 그리기만 한다.
// 공통 규칙: 금액은 단위를 붙인 꼴(‘27,000원’·‘2.7만’)로 써서 금액 가리기가 찾게 한다. 날짜는 ‘7월 13일’ 꼴(ISO 날짜를 쓰지 않는다).
// 구성원끼리 견주는 말(순위·누가 더 썼나)은 쓰지 않는다.

const HOME_V2_WEEKDAYS_V229150 = ["월", "화", "수", "목", "금", "토", "일"];

function homeV2DayWordV229150(key = "") {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? `${Number(key.slice(5, 7))}월 ${Number(key.slice(8, 10))}일` : "";
}

// 기록 이어 가기 말(벌점·재촉 없이): 이틀 이상 이어질 때만. 오늘 아직 적지 않았으면 ‘어제까지’ 로 말한다.
function homeV2StreakTextV229150(streak = null, monthLabel = "") {
  if (!streak || streak.count < 2) return "";
  if (streak.fromMonthStart && streak.count >= 3) return streak.todayRecorded ? `${monthLabel} 매일 기록 중` : `어제까지 ${monthLabel} 매일 기록`;
  return streak.todayRecorded ? `${numberWithCommas(streak.count)}일째 기록 중` : `어제까지 ${numberWithCommas(streak.count)}일 연속`;
}

// 이번 주(월~일) 7칸: 요일 · 날짜 동그라미 · 금액. 직접 적은 기록이 있는 날(정기 자동 기록 제외 — ‘N일째 기록 중’ 과 같은 셈)은 형광펜 한 줄로
// 이어 긋는다(이어진 날끼리 띠가 붙는다 — CSS 의 li.is-rec + li.is-rec). 오지 않은 날에 정기 지출이 잡혀 있으면 마름모와 ‘예정’.
// 지난 날 중 지출이 없는 날은 ‘무지출’(분석·챌린지와 같은 셈). 칸 전체가 그림 하나(role="img")로 읽히고 이름표가 날마다의 값을 원 단위로 말한다.
function renderHomeV2WeekV229150(week = null, streak = null, { month = "", householdId = "", monthLabel = "" } = {}) {
  if (!week || !Array.isArray(week.cells)) return "";
  const said = [];
  const cells = week.cells.map((cell) => {
    const cls = [];
    if (cell.today) cls.push("is-today");
    if (cell.future) cls.push("is-future");
    if (!cell.future && !cell.known) cls.push("is-out");
    if (cell.recorded) cls.push("is-rec");
    const dayWord = homeV2DayWordV229150(cell.key);
    let label = "<span></span>";
    if (cell.future) {
      if (cell.scheduledAmount > 0) {
        cls.push("is-sched");
        label = "<span>예정</span>";
        said.push(`${dayWord} ${cell.scheduledNames.join("·") || "정기 지출"} 예정 ${numberWithCommas(cell.scheduledAmount)}원`);
      }
    } else if (!cell.known) {
      said.push(`${dayWord} 지난달 기록 못 읽음`);
    } else if (cell.amount > 0) {
      label = homeWeekAmountHtmlV229150(cell.amount);
      said.push(`${dayWord}${cell.today ? "(오늘)" : ""} ${numberWithCommas(cell.amount)}원`);
    } else if (cell.amount < 0) {
      label = homeWeekAmountHtmlV229150(cell.amount);
      said.push(`${dayWord} 돌아온 돈 ${numberWithCommas(-cell.amount)}원`);
    } else if (cell.noSpend && !cell.today) {
      cls.push("is-nospend");
      label = "<span>무지출</span>";
      said.push(`${dayWord} 무지출`);
    } else if (cell.today) {
      label = "<span>아직</span>";
      said.push(`${dayWord}(오늘) 아직 지출 없음`);
    } else {
      said.push(`${dayWord} 지출 없음`);
    }
    return `<li${cls.length ? ` class="${cls.join(" ")}"` : ""}${cell.today ? ' aria-current="date"' : ""}><b>${HOME_V2_WEEKDAYS_V229150[cell.weekday]}</b><em>${cell.day}</em>${label}</li>`;
  }).join("");
  const streakText = homeV2StreakTextV229150(streak, monthLabel);
  const hh = householdId ? `&household_id=${encodeURIComponent(householdId)}` : "";
  const calendarHref = `/app?month=${encodeURIComponent(month)}${hh}&view=calendar#calendar`;
  const partial = week.cells.some((cell) => !cell.future && cell.inPrev && !cell.known);
  const totalText = week.total < 0 ? `돌아온 돈 <b>${numberWithCommas(-week.total)}원</b>` : `<b>${numberWithCommas(week.total)}원</b>`;
  const foot = [`${partial ? `${monthLabel} 1일부터 ` : "이번 주 "}${totalText}`, week.noSpendDays ? `무지출 ${numberWithCommas(week.noSpendDays)}일` : ""].filter(Boolean).join(" · ");
  const recNote = week.cells.some((cell) => cell.recorded) ? " · 형광펜은 기록한 날" : "";
  return `<section class="hv2Card hv2Week" aria-labelledby="hv2WeekT"><div class="hv2Head"><h2 id="hv2WeekT">이번 주</h2>${streakText ? `<span class="hv2Streak">${escapeHtml(streakText)}</span>` : ""}</div>`
    + `<ol class="hv2Days" role="img" aria-label="${escapeHtml(`날마다 지출: ${said.join(", ")}${recNote}`)}">${cells}</ol>`
    + `<p class="hv2WeekFoot"><span>${foot}</span><a href="${escapeHtml(calendarHref)}">달력</a></p></section>`;
}

// 맨 위 한마디의 시각(KST, ‘오후 12:41’).
function homeV2ClockV229150(ms = 0) {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms + 9 * 3600000);
  const h = d.getUTCHours();
  return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

// 맨 위 한마디(homeV2MsgModelV229150): 앱 표시 + 말풍선(굵은 줄 + 흐린 줄) + 바깥 시각. 누를 곳이 없다(자세한 것은 아래 카드·최근 내역).
// 금액은 늘 단위를 붙인 글이라 금액 가리기 관찰자가 싼다(첫 그림은 CSS 흐림 목록의 .hv2Msg p).
function renderHomeV2MsgV229150(model = null, { todayStr = "" } = {}) {
  if (!model) return "";
  let lead = "";
  let sub = "";
  let at = "";
  if (model.kind === "kakao") {
    const row = model.row || {};
    const amount = Number(row.amount || 0);
    const date = String(row.transaction_date || "");
    const money = row.type === "income" ? `들어온 돈 ${numberWithCommas(Math.abs(amount))}원` : amount < 0 ? `돌아온 돈 ${numberWithCommas(-amount)}원` : `${numberWithCommas(amount)}원`;
    lead = model.count > 1 ? `카톡에서 ${numberWithCommas(model.count)}건 받아 적었어요.` : "카톡에서 받아 적었어요.";
    sub = `${date && date !== todayStr ? `${homeV2DayWordV229150(date)} · ` : ""}${homeV2RowTitleV229150(row)} ${money}`;
    at = homeV2ClockV229150(model.at);
  } else if (model.kind === "soon" && model.items.length) {
    const total = model.items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const what = model.items.length > 1 ? `정기 지출 ${numberWithCommas(model.items.length)}건` : String(model.items[0].name || "정기 지출");
    lead = `${model.today ? "오늘" : "내일"} ${what} ${numberWithCommas(total)}원이 나가요.`;
    sub = model.items.length > 1 ? model.items.map((item) => String(item.name || "정기 지출")).join(" · ") : "정기 수입·지출에 잡아 둔 항목이에요.";
  } else if (model.kind === "yesterday") {
    lead = `어제는 ${numberWithCommas(model.amount)}원 썼어요.`;
    sub = "오늘은 아직 기록 전이에요.";
  } else return "";
  return `<div class="hv2Msg"><i class="hv2MsgIco" aria-hidden="true"></i><p><b>${escapeHtml(lead)}</b><span>${escapeHtml(sub)}</span></p>${at ? `<small><i class="hv2Sr"> · </i>${at}</small>` : ""}</div>`;
}

// 지난주 한 장(월·화요일에만 — 모델이 그 밖에는 null). 어두운 카드 하나, 큰 숫자 하나(지난주 지출).
function renderHomeV2RecapV229150(recap = null) {
  if (!recap) return "";
  const from = recap.from;
  const to = recap.to;
  const range = `${homeV2DayWordV229150(from)} ~ ${from.slice(5, 7) === to.slice(5, 7) ? `${Number(to.slice(8, 10))}일` : homeV2DayWordV229150(to)}`;
  const total = Number(recap.total || 0);
  const big = total < 0
    ? `<p class="hv2RecapBig"><small>돌아온 돈 </small>${numberWithCommas(-total)}<small>원</small></p>`
    : `<p class="hv2RecapBig">${numberWithCommas(total)}<small>원</small></p>`;
  const diff = recap.diff == null ? "" : recap.diff > 0
    ? `그 전 주보다 ${numberWithCommas(recap.diff)}원 더 썼어요.`
    : recap.diff < 0 ? `그 전 주보다 ${numberWithCommas(-recap.diff)}원 덜 썼어요.` : "그 전 주와 같은 금액이에요.";
  const peak = Math.max(1, ...recap.amounts.map((value) => Math.max(0, value)));
  const maxIndex = recap.amounts.findIndex((value) => value > 0 && value === peak);
  const said = recap.amounts.map((value, i) => `${HOME_V2_WEEKDAYS_V229150[i]} ${value < 0 ? `돌아온 돈 ${numberWithCommas(-value)}원` : `${numberWithCommas(value)}원`}`);
  const bars = recap.amounts.map((value, i) => `<li${i === maxIndex ? ' class="is-max"' : ""}><i style="--h:${value > 0 ? Math.max(6, Math.round((value / peak) * 100)) : 0}%"></i><b>${HOME_V2_WEEKDAYS_V229150[i]}</b></li>`).join("");
  const foot = [
    recap.noSpendDays != null ? `무지출 ${numberWithCommas(recap.noSpendDays)}일` : "",
    recap.recordedDays != null ? `기록한 날 ${numberWithCommas(recap.recordedDays)}일` : "",
  ].filter(Boolean);
  const copyText = `지난주(${range}) ${total < 0 ? `돌아온 돈 ${numberWithCommas(-total)}원` : `지출 ${numberWithCommas(total)}원`}${diff ? ` · ${diff.replace(/\.$/, "")}` : ""}${foot.length ? ` · ${foot.join(" · ")}` : ""}`;
  return `<section class="hv2Card hv2Recap" aria-labelledby="hv2RecapT"><div class="hv2Head"><h2 id="hv2RecapT">지난주 한 장</h2><span>${escapeHtml(range)}</span></div>${big}${diff ? `<p class="hv2RecapDiff">${escapeHtml(diff)}</p>` : ""}`
    + `<ol class="hv2RecapBars" role="img" aria-label="${escapeHtml(`지난주 날마다 지출: ${said.join(", ")}`)}">${bars}</ol>`
    + `<p class="hv2RecapFoot">${foot.map((text) => `<span>${escapeHtml(text)}</span>`).join("")}<button type="button" class="hv2Copy" data-hv2-copy="${escapeHtml(copyText)}" hidden>요약 복사</button></p></section>`;
}

// 어디에 썼나: 분류 위 넷 + 그 밖(막대 = 그 달 지출에서의 몫). 몫을 말할 수 없는 달(환불·옛 음수 지출로 분모가 어긋남)은 막대를 1등 분류 대비로
// 그리고 % 를 쓰지 않는다. 링크는 소비 분석의 종합 리포트(분류 몫 — 기본 보기의 분류 옆 % 는 예산 사용률이라 다른 숫자다).
function renderHomeV2CatsV229150(model = null, { month = "", householdId = "", monthLabel = "" } = {}) {
  if (!model || !model.top.length) return "";
  const hh = householdId ? `&household_id=${encodeURIComponent(householdId)}` : "";
  const href = `/my/analysis?month=${encodeURIComponent(month)}${hh}&view=report`;
  const first = Math.max(1, model.top[0].amount);
  const row = (name, amount, share, key, extra = "") => {
    const width = share != null ? Math.max(2, Math.round(share * 1000) / 10) : Math.max(2, Math.round((amount / first) * 1000) / 10);
    const pct = share != null ? `<small>${Math.round(share * 100)}%</small>` : "";
    return `<li${key ? ` data-ck="${key}"` : ""}${extra}><span class="abCat"${key ? ` data-ck="${key}"` : ""} aria-hidden="true"><i class="abCatIcon"></i></span><div><p class="hv2CatName"><span>${escapeHtml(name)}</span>${pct}</p><div class="hv2CatBar"><i style="--w:${width}%"></i></div></div><b>${numberWithCommas(amount)}원</b></li>`;
  };
  const rows = model.top.map((cat) => row(homeInsightClipV229150(cat.name, 14), cat.amount, cat.share, categoryKey(cat.name, "expense", ""))).join("");
  const rest = model.rest ? row(`그 밖 ${numberWithCommas(model.rest.count)}개 분류`, model.rest.amount, model.rest.share, "", ' class="is-rest"') : "";
  const note = model.shareOk ? "" : `<p class="hv2CatsNote">환불·돌아온 돈이 있어 몫(%) 대신 금액만 견줘요.</p>`;
  return `<section class="hv2Card hv2Cats" aria-labelledby="hv2CatsT"><div class="hv2Head"><h2 id="hv2CatsT">${escapeHtml(monthLabel || "이번 달")} 어디에 썼나</h2><a href="${escapeHtml(href)}">소비 분석</a></div><ul>${rows}${rest}</ul>${note}</section>`;
}

// 앞으로 나갈 돈: 이번 달 아직 나가지 않은 정기 지출(요약 카드의 ‘앞으로 나갈 돈’ 과 같은 항목·같은 합계). 넷까지, 그 밖은 ‘외 N건’.
function renderHomeV2UpcomingV229150({ upcoming = null, month = "", today = "", href = "", schedule = "" } = {}) {
  const items = homeUpcomingItemsV229150(upcoming, month);
  if (!items.length) return "";
  const shown = items.slice(0, 4).map((item) => {
    const when = homeUpcomingWhenV229150(item.date, today);
    const soon = when === "오늘" || when === "내일" || when === "반영 대기";
    return `<li${soon ? ' class="is-soon"' : ""}><span class="hv2UpDay" aria-hidden="true">${Number(item.date.slice(8, 10))}<small>일</small></span><span class="hv2UpName"><b>${escapeHtml(homeInsightClipV229150(item.name, 16))}</b><small>${escapeHtml(`${homeV2DayWordV229150(item.date)} · ${when}`)}</small></span><em>${numberWithCommas(item.amount)}원</em></li>`;
  }).join("");
  const more = items.length > 4 ? `<li class="is-more">외 ${numberWithCommas(items.length - 4)}건</li>` : "";
  // 요약 카드가 이 카드와 함께일 때는 ‘앞으로 나갈 돈’ 칸을 빼므로, 그 칸 밑에 있던 ‘지출자 확인 필요 N건’ 은 여기서 말한다.
  const check = Number(upcoming?.spenderCheckCount || 0);
  const note = (check > 0 ? `<p class="hv2UpNote">지출자 확인 필요 ${numberWithCommas(check)}건</p>` : "")
    + (schedule ? `<p class="hv2UpFoot">${escapeHtml(schedule)}</p>` : "");
  return `<section class="hv2Card hv2Up" aria-labelledby="hv2UpT"><div class="hv2Head"><h2 id="hv2UpT">앞으로 나갈 돈</h2><a href="${escapeHtml(href)}">정기 수입·지출</a></div><p class="hv2UpSum"><b>${numberWithCommas(Number(upcoming.total || 0))}원</b> · ${numberWithCommas(items.length)}건</p><ul>${shown}${more}</ul>${note}</section>`;
}

// 홈 최근 내역 행의 제목: 메모, 없으면 원문에서 숫자가 든 낱말을 뺀 글(금액 가리기가 단위 없는 숫자를 못 잡으므로), 그것도 없으면 분류.
function homeV2RowTitleV229150(row = {}) {
  const memo = String(row?.memo || "").trim();
  if (memo) return memo;
  const raw = String(row?.raw_text || "").trim();
  if (raw && !raw.startsWith("recurring:")) {
    const words = raw.split(/\s+/).filter((word) => word && !/[0-9０-９]/.test(word)).join(" ");
    if (words) return words;
  }
  return String(row?.category || "").trim() || (row?.type === "income" ? "수입" : "지출");
}

// 행 끝에 붙는 출처 표(카톡으로 적은 기록·정기 규칙이 적은 기록). 웹에서 적은 기록은 표가 없다(지금 보는 곳).
function homeV2RowSourceV229150(row = {}) {
  const raw = String(row?.raw_text || "");
  const source = String(row?.source || "");
  // 정기 자동 기록만 표시한다(손으로 적지 않은 줄이 왜 있는지). 카톡 기록은 거의 모든 줄이라 표시하지 않는다 — 방금 들어온 기록은 ‘새로’ 가 말한다.
  return source === "recurring" || source === "recurring_auto" || raw.startsWith("recurring:") ? "자동" : "";
}

// @build:exports-start
export {
  homeV2RowSourceV229150, homeV2RowTitleV229150, renderHomeV2CatsV229150, renderHomeV2MsgV229150,
  renderHomeV2RecapV229150, renderHomeV2UpcomingV229150, renderHomeV2WeekV229150,
};
// @build:exports-end
