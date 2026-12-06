// @build:imports-start
import { moneyTokenSpans } from "../client/shared-input-parsers.js";
import { normalizeInputText } from "../client/shared-input-nlu.js";
import {
  homeInsightClipV229150, homeUpcomingItemsV229150, homeUpcomingWhenV229150,
  homeWeekAmountHtmlV229150,
} from "./home-insight-v229150.js";
import { categoryKey } from "../web/quick-chip-icons.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.150 홈 개편의 본문 조각(머리 카드 아래). 값은 home-v2-model-v229150.js 가 만든다 — 여기서는 그리기만 한다.
// 공통 규칙: 금액은 단위를 붙인 꼴(‘27,000원’·‘2.7만’)로 써서 금액 가리기가 찾게 한다. 날짜는 ‘7월 13일’ 꼴(ISO 날짜를 쓰지 않는다).
// 구성원끼리 견주는 말(순위·누가 더 썼나)은 쓰지 않는다. 금액이 아닌 짧은 말(‘예정’·‘무지출’·‘아직’)은 <small> 이다 — 금액 가리기의 첫 그림
// 흐림은 금액 자리(<span>)에만 건다(흐림은 관찰자가 금액을 싼 뒤에야 풀린다 — V150 Codex 18).

const HOME_V2_WEEKDAYS_V229150 = ["월", "화", "수", "목", "금", "토", "일"];

function homeV2DayWordV229150(key = "") {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? `${Number(key.slice(5, 7))}월 ${Number(key.slice(8, 10))}일` : "";
}

// 기록 이어 가기 말(벌점·재촉 없이): 이틀 이상 이어질 때만. 오늘 아직 적지 않았으면 ‘어제까지’ 로 말한다.
function homeV2StreakTextV229150(streak = null, monthLabel = "") {
  if (!streak || streak.count < 2) return "";
  // 읽은 범위의 첫날까지 이어진 기록(open)은 그 앞을 모른다 — 날 수 대신 ‘N월부터 매일’(이번 달 1일부터면 ‘7월 매일’ — V150 Codex 재검토 11).
  if (streak.open) {
    const since = `${Number(String(streak.since || "").slice(5, 7)) || ""}월`;
    if (since !== monthLabel) return streak.todayRecorded ? `${since}부터 매일 기록 중` : `${since}부터 어제까지 매일 기록`;
    return streak.todayRecorded ? `${monthLabel} 매일 기록 중` : `어제까지 ${monthLabel} 매일 기록`;
  }
  if (streak.fromMonthStart && streak.count >= 3) return streak.todayRecorded ? `${monthLabel} 매일 기록 중` : `어제까지 ${monthLabel} 매일 기록`;
  return streak.todayRecorded ? `${numberWithCommas(streak.count)}일째 기록 중` : `어제까지 ${numberWithCommas(streak.count)}일 연속`;
}

// 이번 주(월~일) 7칸: 요일 · 날짜 동그라미 · 금액. 직접 적은 기록이 있는 날(정기 자동 기록 제외 — ‘N일째 기록 중’ 과 같은 셈)은 형광펜 한 줄로
// 이어 긋고(이어진 날끼리 띠가 붙는다 — CSS 의 li.is-rec + li.is-rec) 날짜를 굵게 쓴다(색만으로 말하지 않는다). 오지 않은 날에 정기 지출이나
// 미리 적은 지출이 잡혀 있으면 마름모와 ‘예정’. 지난 날 중 지출이 없는 날은 ‘무지출’(분석·챌린지와 같은 셈).
// 칸 전체가 그림 하나(role="img")로 읽히고, 이름표가 날마다 금액(원 단위)·직접 기록 여부·예정·남은 날을 말한다(V150 Codex 19).
function renderHomeV2WeekV229150(week = null, streak = null, { month = "", householdId = "", monthLabel = "" } = {}) {
  if (!week || !Array.isArray(week.cells)) return "";
  const said = [];
  const cells = week.cells.map((cell) => {
    const cls = [];
    if (cell.today) cls.push("is-today");
    if (cell.future) cls.push("is-future");
    if (!cell.future && !cell.known) cls.push("is-out");
    if (cell.recorded) cls.push("is-rec");
    const dayWord = `${homeV2DayWordV229150(cell.key)}${cell.today ? "(오늘)" : ""}`;
    const rec = cell.recorded ? " 직접 기록" : "";
    let label = "<span></span>";
    if (cell.future) {
      if (cell.scheduledAmount > 0) {
        cls.push("is-sched");
        label = "<small>예정</small>";
        said.push(`${dayWord} ${cell.scheduledNames.filter(Boolean).join("·") || "정기 지출"} 예정 ${numberWithCommas(cell.scheduledAmount)}원`);
      } else said.push(`${dayWord} 남은 날`);
    } else if (!cell.known) {
      said.push(`${dayWord} 지난달 기록 못 읽음`);
    } else if (cell.amount > 0) {
      label = homeWeekAmountHtmlV229150(cell.amount);
      said.push(`${dayWord} ${numberWithCommas(cell.amount)}원${rec}`);
    } else if (cell.amount < 0) {
      label = homeWeekAmountHtmlV229150(cell.amount);
      said.push(`${dayWord} 돌아온 돈 ${numberWithCommas(-cell.amount)}원${rec}`);
    } else if (cell.noSpend && !cell.today) {
      cls.push("is-nospend");
      label = "<small>무지출</small>";
      said.push(`${dayWord} 무지출${rec}`);
    } else if (cell.spent) {
      label = "<small>0원</small>";
      said.push(`${dayWord} 0원${rec}`);
    } else if (cell.today) {
      label = "<small>아직</small>";
      said.push(`${dayWord} 아직 지출 없음${rec}`);
    } else {
      said.push(`${dayWord} 지출 없음${rec}`);
    }
    return `<li${cls.length ? ` class="${cls.join(" ")}"` : ""}${cell.today ? ' aria-current="date"' : ""}><b>${HOME_V2_WEEKDAYS_V229150[cell.weekday]}</b><em>${cell.day}</em>${label}</li>`;
  }).join("");
  const streakText = homeV2StreakTextV229150(streak, monthLabel);
  const hh = householdId ? `&household_id=${encodeURIComponent(householdId)}` : "";
  const calendarHref = `/app?month=${encodeURIComponent(month)}${hh}&view=calendar#calendar`;
  const partial = week.cells.some((cell) => !cell.future && cell.inPrev && !cell.known);
  const totalText = week.total < 0 ? `돌아온 돈 <b>${numberWithCommas(-week.total)}원</b>` : `<b>${numberWithCommas(week.total)}원</b>`;
  const foot = [`${partial ? `${monthLabel} 1일부터 ` : "이번 주 "}${totalText}`, week.noSpendDays ? `무지출 ${numberWithCommas(week.noSpendDays)}일` : ""].filter(Boolean).join(" · ");
  return `<section class="hv2Card hv2Week" aria-labelledby="hv2WeekT"><div class="hv2Head"><h2 id="hv2WeekT">이번 주</h2>${streakText ? `<span class="hv2Streak">${escapeHtml(streakText)}</span>` : ""}</div>`
    + `<ol class="hv2Days" role="img" aria-label="${escapeHtml(`날마다 지출: ${said.join(", ")}`)}">${cells}</ol>`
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
// 금액은 늘 단위를 붙인 글이라 금액 가리기 관찰자가 싼다(첫 그림은 CSS 흐림 목록의 .hv2Msg p). 금액의 부호·방향은 최근 내역 행과 같게
// 쓴다 — 옛 음수 지출은 ‘돌아온 돈’, 수입은 부호 그대로(V150 Codex 5: 예전에는 음수 수입도 ‘들어온 돈’ 으로 부호를 지웠다).
function renderHomeV2MsgV229150(model = null, { todayStr = "" } = {}) {
  if (!model) return "";
  let lead = "";
  let sub = "";
  let subHtml = "";
  let at = "";
  if (model.kind === "kakao") {
    const row = model.row || {};
    const amount = Number(row.amount || 0);
    const date = String(row.transaction_date || "");
    const money = row.type === "income" ? `들어온 돈 ${numberWithCommas(amount)}원` : amount < 0 ? `돌아온 돈 ${numberWithCommas(-amount)}원` : `${numberWithCommas(amount)}원`;
    lead = model.count > 1 ? `카톡에서 ${numberWithCommas(model.count)}건 받아 적었어요.` : "카톡에서 받아 적었어요.";
    // V22.9.160 W6: 기록 제목에 금액 낱말이 있으면 금액 가리기를 켰을 때 분류명으로 바뀐다(최근 내역 행과 같은 규칙).
    subHtml = `${escapeHtml(date && date !== todayStr ? `${homeV2DayWordV229150(date)} · ` : "")}${transactionTitleHtmlV229160(homeV2RowTitleV229150(row), row)} ${escapeHtml(money)}`;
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
  return `<div class="hv2Msg"><i class="hv2MsgIco" aria-hidden="true"></i><p><b>${escapeHtml(lead)}</b><span>${subHtml || escapeHtml(sub)}</span></p>${at ? `<small><i class="hv2Sr"> · </i>${at}</small>` : ""}</div>`;
}

// 지난주 한 장(월·화요일에만 — 모델이 그 밖에는 null). 어두운 카드 하나, 큰 숫자 하나(지난주 지출 — 숫자 마디에 금액 표식을 달아
// 금액 가리기가 숫자를 싼다: 단위(<small>원</small>)가 다른 마디라 표식 없이는 못 찾았다 — V150 Codex 18).
function renderHomeV2RecapV229150(recap = null) {
  if (!recap) return "";
  const from = recap.from;
  const to = recap.to;
  const range = `${homeV2DayWordV229150(from)} ~ ${from.slice(5, 7) === to.slice(5, 7) ? `${Number(to.slice(8, 10))}일` : homeV2DayWordV229150(to)}`;
  const total = Number(recap.total || 0);
  const big = `<p class="hv2RecapBig">${total < 0 ? "<small>돌아온 돈 </small>" : ""}<b data-ab-num-unit="원">${numberWithCommas(Math.abs(total))}</b><small>원</small></p>`;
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
  return `<section class="hv2Card hv2Recap" aria-labelledby="hv2RecapT"><div class="hv2Head"><h2 id="hv2RecapT">지난주 한 장</h2><span>${escapeHtml(range)}</span></div>${big}${diff ? `<p class="hv2RecapDiff${recap.diff ? "" : " is-same"}">${escapeHtml(diff)}</p>` : ""}`
    + `<ol class="hv2RecapBars" role="img" aria-label="${escapeHtml(`지난주 날마다 지출: ${said.join(", ")}`)}">${bars}</ol>`
    + `<p class="hv2RecapFoot">${foot.map((text) => `<span>${escapeHtml(text)}</span>`).join("")}<button type="button" class="hv2Copy" data-hv2-copy="${escapeHtml(copyText)}" hidden>요약 복사</button></p></section>`;
}

// 어디에 썼나: 분류 위 넷 + 그 밖(막대 = 그 달 지출에서의 몫). 몫을 말할 수 없는 달(환불·옛 음수 지출로 분류 합이 그 달 지출과 다름)은
// 막대를 1등 분류 대비로 그리고 % 를 쓰지 않는다. 링크는 소비 분석의 종합 리포트(분류 몫 — 기본 보기의 분류 옆 % 는 예산 사용률이라 다른 숫자다).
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
// href 가 없으면(방 전용 보기 — 정기 화면은 그 세션의 주소가 아니다) 머리 링크를 두지 않는다(V150 Codex 13).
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
  return `<section class="hv2Card hv2Up" aria-labelledby="hv2UpT"><div class="hv2Head"><h2 id="hv2UpT">앞으로 나갈 돈</h2>${href ? `<a href="${escapeHtml(href)}">정기 수입·지출</a>` : ""}</div><p class="hv2UpSum"><b>${numberWithCommas(Number(upcoming.total || 0))}원</b> · ${numberWithCommas(items.length)}건</p><ul>${shown}${more}</ul>${note}</section>`;
}

// 원문에서 뺄 금액(금액 가리기 관찰자는 숫자로 시작하는 금액만 싸므로 한글 금액이 가림을 지나갔다 — V150 Codex 6·재검토 6).
// 문장부호(괄호·쉼표 등)는 띄어쓰기로 보고 낱말로 나눈 뒤:
//  · 숫자가 든 낱말은 뺀다.
//  · ‘원’ 으로 끝나는 한글 금액(‘오천원’·‘커피오천원’ → ‘커피’)과 띄어 쓴 ‘원’ 앞의 한글 수(‘만 오천 원’·‘커피오천 원’ → ‘커피’)를 뺀다.
//  · 한글 수 낱말이 이어진 묶음은 단위 글자(십·백·천·만·억)가 하나라도 있으면 묶음째 뺀다(‘삼만’·‘만 오천’). ‘일일’·‘구구’ 처럼 단위가 없으면 남긴다.
//  · 낱말 끝의 두 글자 넘는 한글 수(단위 포함)는 뗀다(‘커피오천’ → ‘커피’). 한 글자(‘인천’·‘에코백’)는 남긴다.
// 단위 글자가 없는 ‘원’ 낱말(‘사원’·‘구원’)은 금액이 아니다.
const HOME_V2_KO_NUM_V229150 = /^[일이삼사오육칠팔구십백천만억]+$/;
const HOME_V2_KO_UNIT_V229150 = /[십백천만억]/;
function homeV2RawTitleV229150(raw = "") {
  const words = String(raw).replace(/[()[\]{}<>,.!?~:;"'“”‘’…·|/\\]+/g, " ").split(/\s+/).filter(Boolean);
  const keep = [];
  const dropNumTail = () => { while (keep.length && HOME_V2_KO_NUM_V229150.test(keep[keep.length - 1])) keep.pop(); };
  for (const word of words) {
    if (/[0-9０-９]/.test(word)) continue;
    if (word === "원") {
      const before = keep.length;
      dropNumTail();
      if (keep.length === before && keep.length) {
        const prev = keep[keep.length - 1];
        const tail = /[일이삼사오육칠팔구십백천만억]+$/.exec(prev);
        if (tail && HOME_V2_KO_UNIT_V229150.test(tail[0])) {
          if (tail.index > 0) keep[keep.length - 1] = prev.slice(0, tail.index);
          else keep.pop();
        }
      }
      continue;
    }
    const won = /([일이삼사오육칠팔구십백천만억]+)원$/.exec(word);
    if (won && HOME_V2_KO_UNIT_V229150.test(won[1])) {
      if (won.index > 0) keep.push(word.slice(0, won.index));
      else dropNumTail();
      continue;
    }
    keep.push(word);
  }
  const out = [];
  for (let i = 0; i < keep.length;) {
    if (HOME_V2_KO_NUM_V229150.test(keep[i])) {
      let j = i;
      let unit = false;
      while (j < keep.length && HOME_V2_KO_NUM_V229150.test(keep[j])) { unit = unit || HOME_V2_KO_UNIT_V229150.test(keep[j]); j += 1; }
      if (!unit) out.push(...keep.slice(i, j));
      i = j;
      continue;
    }
    const tail = /[일이삼사오육칠팔구십백천만억]{2,}$/.exec(keep[i]);
    out.push(tail && tail.index > 0 && HOME_V2_KO_UNIT_V229150.test(tail[0]) ? keep[i].slice(0, tail.index) : keep[i]);
    i += 1;
  }
  return out.join(" ").trim();
}

// 홈 최근 내역 행의 제목: 메모, 없으면 원문에서 금액 낱말을 뺀 글(금액 가리기가 단위 없는 숫자·한글 금액을 못 잡으므로), 그것도 없으면 분류.
function homeV2RowTitleV229150(row = {}) {
  const memo = String(row?.memo || "").trim();
  if (memo) return memo;
  const raw = String(row?.raw_text || "").trim();
  if (raw && !raw.startsWith("recurring:")) {
    const words = homeV2RawTitleV229150(raw);
    if (words) return words;
  }
  return String(row?.category || "").trim() || (row?.type === "income" ? "수입" : "지출");
}

// V22.9.160 W6: 금액 가리기를 켜도 기록 제목의 금액 낱말(‘버스 7300’·‘후식 오천원’)은 보였다 — 가리기 관찰자는 단위가 붙은 금액(‘7,300원’)만 싸고,
// 그 정규식을 넓히면 ‘2호선’·‘7층’ 까지 가려진다. 그래서 정규식은 그대로 두고 서버가 제목을 기록 해석과 같은 금액 낱말 읽기(moneyTokenSpans)로 본다.
// 금액 낱말이 있거나 그 기록의 금액이 숫자 그대로(‘-7300’ 처럼 해석이 읽지 않는 꼴) 들어 있으면 가렸을 때 보일 제목 — 분류명(없으면 ‘수입’·‘지출’) — 을
// 돌려주고, 아니면 빈 글이다. ‘7300번 버스’(금액 1,500)는 금액 낱말이 아니라 그대로 보인다(뒤가 ‘번·호·층’ 인 숫자는 금액 그대로여도 세지 않는다).
// 저장한 메모는 바꾸지 않는다. 홈·거래내역 행(home-sections.js)과 거래 검색·즐겨찾기 API(api/user-api.js)가 이 한 함수를 쓴다.
// V22.9.160 (Codex 1차 C13): 숫자 바로 뒤에 오면 금액이 아니라 수량·규격으로 보는 단위 — 이 가리기 판정에만 쓴다(기록 해석의 금액 읽기는 넓히지 않는다).
// ‘생수 500ml’(500원)·‘이벤트 1500명’(1,500원)은 제목 그대로, ‘버스 7300’(7,300원)은 가린다. 단위 뒤에 한글·영문이 이어지면(‘7300일산’) 단위로 보지 않는다.
const TITLE_PRIVACY_UNIT_V229160 = "(?:번|호|층|ml|㎖|l|ℓ|mg|g|kg|㎏|개월|개|명|장|매|병|캔|인분|회|분|시간|일|주|년|%|cm|mm|km|㎞|m|gb|mb)(?![가-힣A-Za-z])";
// V22.9.160 (Codex 재검토 R6): 두 판정 모두 제목을 NFKC 로 정규화한 뒤 본다 — 전각 단위(‘500ｍｌ’·‘５００％’)·묶음 글자(‘㎖’)가 단위로 읽힌다. 원·₩ 없이 쓴 수는
// 숫자만이 아니어도(‘1만’·‘1천’·‘오천’) 뒤에 단위가 오면 수량이다(‘유산균 1만 개’·‘인원 1천 명’ — 예전에는 숫자만 된 것만 봐서 가렸다). ‘1만원’·‘택시 1만’ 은 가린다.
function transactionTitlePrivacyV229160(title = "", row = {}) {
  const text = String(title || "").trim();
  if (!text) return "";
  let folded = text;
  try { folded = text.normalize("NFKC"); } catch (_error) { folded = text; }
  // 정규화한 제목으로 판정한다(‘커피 처넌’ → ‘커피 천원’ — 정규화 전 글자만 보면 숫자도 수 낱말도 없어 그냥 보였다).
  let normalized = folded;
  try { normalized = normalizeInputText(folded); } catch (_error) { normalized = folded; }
  if (!/[0-9０-９일이삼사오육칠팔구십백천만억]/.test(`${normalized} ${folded}`)) return "";
  const unitAfter = new RegExp(`^\\s*${TITLE_PRIVACY_UNIT_V229160}`, "i");
  let amountWord = false;
  try { amountWord = moneyTokenSpans(normalized).some((span) => !(!/[원₩￦]/.test(String(span.raw || "")) && unitAfter.test(normalized.slice(span.end)))); } catch (_error) { amountWord = false; }
  if (!amountWord) {
    const amount = Math.abs(Math.round(Number(row?.amount || 0)));
    const digits = folded.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
    if (Number.isSafeInteger(amount) && amount >= 100) {
      const shape = String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ",?");
      amountWord = new RegExp(`(?:^|[^0-9,])${shape}(?![0-9,]|\\s*${TITLE_PRIVACY_UNIT_V229160})`, "i").test(digits);
    }
  }
  if (!amountWord) return "";
  return String(row?.category || "").trim() || (row?.type === "income" ? "수입" : "지출");
}

// 제목 HTML: 금액 낱말이 든 제목은 원래 제목과 가렸을 때의 제목을 함께 그린다. 가렸을 때의 제목은 hidden 이라 원래 제목만 보이고,
// 금액 가리기를 켠 화면(html[data-ab-hide-amounts])에서는 web/html-postprocess.js 가 붙이는 인라인 규칙이 둘을 맞바꾼다(테마 스크립트가 head 에서 표식을 달아 첫 그림부터).
// V22.9.161: 두 벌 제목은 span 이 아니라 bdi 다. 1년 캐시 스타일(mobile-home-v229138.css)의 `.v8-tx-main span{display:block;font-size:12px}` 가
// span 이던 두 제목에 걸려 hidden 을 이기고(가렸을 때의 분류명이 둘째 줄로 보임) 제목을 12px 로 줄였다(12-06 운영 확인). bdi 는 어느 자산의 규칙도
// 고르지 않는 꾸밈 없는 글 요소이고, 사용자가 쓴 글을 감싸는 요소라 뜻도 맞다. 화면 스크립트는 요소 이름이 아니라 class 로 두 제목을 찾는다.
function transactionTitleHtmlV229160(title = "", row = {}) {
  const privacy = transactionTitlePrivacyV229160(title, row);
  return privacy ? `<bdi class="abTitleFull">${escapeHtml(title)}</bdi><bdi class="abTitleSafe" hidden>${escapeHtml(privacy)}</bdi>` : escapeHtml(title);
}

// 행 끝에 붙는 출처 표: 정기 규칙이 적은 기록만 ‘자동’(손으로 적지 않은 줄이 왜 있는지). 카톡 기록은 거의 모든 줄이라 표를 달지 않는다 —
// 운영 홈도 출처 표가 없었고, 방금 들어온 기록은 ‘새로’ 가 말한다.
function homeV2RowSourceV229150(row = {}) {
  const raw = String(row?.raw_text || "");
  const source = String(row?.source || "");
  return source === "recurring" || source === "recurring_auto" || raw.startsWith("recurring:") ? "자동" : "";
}

// @build:exports-start
export {
  homeV2RowSourceV229150, homeV2RowTitleV229150, renderHomeV2CatsV229150, renderHomeV2MsgV229150,
  renderHomeV2RecapV229150, renderHomeV2UpcomingV229150, renderHomeV2WeekV229150,
  transactionTitleHtmlV229160, transactionTitlePrivacyV229160,
};
// @build:exports-end
