// @build:imports-start
import { recurringDayLabelV229149 } from "../settings/reserve-plans.js";
import { safeArray } from "../admin/backup-compare.js";
import { refundDeductionNote } from "../domain/refund-links.js";
import {
  LIVING_REPORT_WEEKDAYS, livingReportChangeText, livingReportHref, livingReportWeeks, ownMessage,
  renderReportTopRows, shortYmdKo, ymdWithWeekday,
} from "./reports-premium.js";
import { categoryKey } from "../web/quick-chip-icons.js";
import { currentMonthKst, formatDate, nowKstDate, weekdayIndexOfYmd } from "../nlu/date-payment.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.151 리포트 개편 — /reports(생활비 리포트 월간·주간)와 /annual(연간 리포트)의 그리기 조각.
// 숫자는 모두 buildLivingReport(my/reports-premium.js)·buildAnnualReportModel(features/budget-alerts-annual-goals.js)이 만든 값을 옮겨 놓기만 한다 —
// 새로 셈하는 것은 막대의 길이·눈금 자리 비율뿐이다. 홈(V22.9.150)·예산(V22.9.151)과 같은 문법: 큰 숫자 하나 → 문장 → 그림 → 밑줄 값.
// 카드마다 강조 하나, 늘고 준 것은 모양(▲▼)과 글(+·−)로 말하고 색은 보조, 화면에 ISO 날짜·이모지 없음(카카오톡에 붙일 공유 글은 그대로).
// - 폼의 주소·칸 이름, 닻(#summary #daily #pattern #fixed #cards #reportShare #copyReport), 권한 갈래(canWrite·canManage)는 예전 그대로다.
// - 옛 이름을 남긴 곳: .lrSeg·.lrWeeks·.lrBars(i.isTop·i.isFuture)·.lrBadges·.lrTag(isOk·isWarn)·.lrTrack(role=progressbar)·.amt·textarea.share —
//   마크업을 보는 검사와 화면 CSS(assets/report-css-v229151.js)가 함께 기댄다.
// 금액 가리기: 숫자와 ‘원’ 이 한 글 조각이면 공용 스크립트가 싸고(‘N원’), 큰 숫자만 단위 표식(data-ab-num-unit)을 단다. 첫 그림 흐림(화면 CSS 끝줄)은
// 금액이 늘 드는 자리만 — 문장처럼 금액이 있을 때만 드는 자리는 has-won 을 달아 가린다.

const rp3WonV229151 = (value) => `${numberWithCommas(Math.round(Number(value) || 0))}원`;
const rp3PctV229151 = (value) => `${Math.max(0, Math.min(100, Number(value) || 0)).toFixed(1).replace(/\.0$/, "")}%`;
const rp3RatioV229151 = (value) => String(Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 1000) / 1000);
const rp3HasWonV229151 = (text) => (/\d원/.test(String(text)) ? " has-won" : "");
// 가운뎃점으로 이은 덧말은 마디마다 묶는다 — 줄이 마디 사이에서만 바뀐다(‘지출한 / 날 14일’ 처럼 마디 가운데가 끊기지 않게). 글자는 그대로다.
const rp3ChunksV229151 = (text) => {
  const parts = String(text).split(" · ");
  return parts.length < 2 ? escapeHtml(parts[0]) : parts.map((part, i) => `<span class="rp3Nb">${escapeHtml(part)}${i < parts.length - 1 ? " ·" : ""}</span>`).join(" ");
};

// 늘고 준 금액: 모양(▲▼)과 부호가 뜻을 전하고 색은 보조다. 견줄 기록이 없으면 금액을 지어내지 않는다.
function rp3DeltaHtmlV229151(delta = 0, prev = 0) {
  if (!(prev > 0) && delta === 0) return `<span class="rp3Delta">비교 기록 없음</span>`;
  if (delta === 0) return `<span class="rp3Delta">같음</span>`;
  return `<span class="rp3Delta has-won ${delta > 0 ? "is-up" : "is-down"}"><i aria-hidden="true">${delta > 0 ? "▲" : "▼"}</i>${delta > 0 ? "+" : "−"}${numberWithCommas(Math.abs(delta))}원</span>`;
}

// ‘8월 1일 · 16일 뒤’(예전 ‘2026-08-01 · D-16’). daysLeft 는 reservePlanStatus 가 0 아래로 내리지 않는다.
function rp3DueTextV229151(ymd = "", daysLeft = 0) {
  const day = /^\d{4}-\d{2}-\d{2}/.test(String(ymd)) ? `${Number(String(ymd).slice(5, 7))}월 ${Number(String(ymd).slice(8, 10))}일` : "";
  const left = Math.max(0, Math.round(Number(daysLeft) || 0));
  const when = left === 0 ? "오늘" : left === 1 ? "내일" : `${numberWithCommas(left)}일 뒤`;
  return day ? `${day} · ${when}` : when;
}

// 날짜 칸(홈 ‘앞으로 나갈 돈’ 과 같은 모양). 아래 작은 글은 ‘일’ 또는 ‘8월’.
function rp3DayBadgeV229151(day, unit = "일") {
  return `<span class="rp3Day" aria-hidden="true">${escapeHtml(String(day))}<small>${escapeHtml(unit)}</small></span>`;
}

// /reports 의 절들. 돌려주는 값은 renderFreeReportsHtml 이 순서대로 놓는다.
function renderLivingReportPartsV229151({ report, selected, month, range = "month", canWrite = false, canManage = false, settingsUnavailable = false, preference = null, savedSummaryHtml = "", share = "", msg = "", err = "" } = {}) {
  const p = report.period;
  const hid = selected.id;
  const won = rp3WonV229151;
  const pct = rp3PctV229151;
  const hrefMonth = livingReportHref({ month, householdId: hid, range: "month" });
  const hrefWeek = livingReportHref({ month, householdId: hid, range: "week", week: range === "week" ? p.start : "" });
  const weeks = livingReportWeeks(month, formatDate(nowKstDate()));
  const reserveHref = (targetMonth) => `/reserve-plans?month=${encodeURIComponent(targetMonth)}&household_id=${encodeURIComponent(hid)}#fixed`;
  const paymentHref = `/payment-methods?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(hid)}`;
  // V22.9.80 V76 M-7: 지출 칸에 환불 차감 반영(또는 확인 불가)을 적는다. 차감이 없으면 빈 문자열이다.
  const refundNote = refundDeductionNote(report.refund, { failed: !!report.refund?.failed });
  // V22.9.76: 지난 기간 지출 기록이 없으면 요약은 "비교하지 않아요"라고 하면서 아래 항목은 0원과 견준 "+N원",
  // "…보다 N원 늘었어요"를 적었다. 요약과 같이 항목별 증감과 '가장 늘어난 항목' 문장도 숨긴다.
  // V22.9.89: 이 기간에 직접 적은 기록이 없을 때도 같다(요약은 "직접 적은 기록이 없어 비교하지 않아요").
  // V22.9.151(Codex 리포트 7): 지난 기간에 기록이 있었는지는 건수로 본다. 환불로 0원이 된 기간은 ‘기록 없음’ 이 아니라 0원이다 — 0원과 견준다.
  const prevRecorded = report.prevExpenseCount === undefined ? report.prevExpense > 0 : report.prevExpenseCount > 0;
  const noPrevious = report.comparisonAvailable && (!prevRecorded || report.ownRecorded === false);
  const showDelta = report.comparisonAvailable && !noPrevious;
  const basisName = String(p.basisLabel || "").replace(/ 대비$/, "");
  // V22.9.151(Codex 리포트 2): 환불 차감을 읽지 못한 기간의 합계는 이번·지난 기간 모두 차감 전 금액이라 더·덜이 뒤집힐 수 있다. 표지는 지난 기간과
  // 견주지 않는다(문장은 livingReportChangeText 가 보류하고, 두 줄 막대는 그리지 않는다). 생활 패턴·카드의 증감은 차감과 상관없이 늘 기록 그대로라
  // (buildLivingReport 의 규칙) 조회에 실패해도 같은 값이다.
  const refundHold = !!report.refund?.failed;
  // 생활 패턴 아래 한 문장: 견줄 수 없는 까닭(위 noPrevious 의 두 갈래)을 그 까닭대로 적는다.
  const noPreviousText = !prevRecorded ? `${basisName} 기록이 없어 비교하지 않아요.` : "이 기간에 직접 적은 기록이 없어 비교하지 않아요.";
  // V22.9.151: ‘(지난달 같은 기간(1~16일) 대비)’ 를 줄마다 되풀이하지 않고 카드 머리에 한 번 적는다. 견줄 수 없으면 그 사실을 한 번.
  const basisHead = showDelta ? `<span>증감은 ${escapeHtml(p.basisLabel)}</span>` : !report.comparisonAvailable ? `<span>비교 확인 불가</span>` : "";

  const segment = `<div class="lrSeg noPrint" role="group" aria-label="리포트 기간 단위"><a href="${escapeHtml(hrefMonth)}"${range === "month" ? ' aria-current="true"' : ""}>월간</a><a href="${escapeHtml(hrefWeek)}"${range === "week" ? ' aria-current="true"' : ""}>주간</a></div>`;
  const weekChips = range === "week" ? `<ul class="lrWeeks noPrint" aria-label="주 선택">${weeks.map((w) => `<li><a href="${escapeHtml(livingReportHref({ month, householdId: hid, range: "week", week: w.start }))}"${w.start === p.start ? ' aria-current="true"' : ""} class="${w.future ? "isFuture" : ""}">${escapeHtml(shortYmdKo(w.start))}~${escapeHtml(shortYmdKo(w.end))}${w.current ? " · 이번 주" : ""}</a></li>`).join("")}</ul>` : "";

  // V22.9.76 감사 C-3: 주소의 msg·err 는 표에 직접 적은 코드만 찾는다(?msg=constructor 가 함수 본문을 보였다).
  // V22.9.151: 카드 실적 목표의 알림은 저장 뒤 돌아오는 자리(#cards) 안에, 자동 생성 설정의 알림은 화면 위에 둔다(예전에는 둘 다 화면 맨 위라
  // #cards 로 돌아온 사람에게 보이지 않았다). 알림이 있는 쪽의 접힌 폼은 열어 둔다.
  const cardOk = ownMessage({ card_target_saved: "카드 실적 목표를 저장했어요.", card_target_cleared: "카드 실적 목표를 지웠어요." }, msg) || "";
  const prefOk = ownMessage({ preference_saved: "자동 리포트 설정을 저장했습니다." }, msg) || "";
  const cardErr = ownMessage({ card_target_invalid: "실적 목표는 1,000원 이상의 금액으로 적어 주세요. 비우면 목표를 지웁니다.", card_target_write_not_allowed: "조회 전용 참여자는 실적 목표를 바꿀 수 없어요.", member_record_only: "구성원 권한이 ‘기록만’이라 실적 목표를 바꿀 수 없어요.", member_policy_unavailable: "구성원 권한을 확인하지 못해 실적 목표를 바꾸지 않았어요.", card_target_busy: "다른 설정 변경을 처리 중이에요. 잠시 뒤 다시 시도해 주세요.", card_target_asset_missing: "그 카드를 찾지 못했어요. 자산·결제수단에서 카드가 남아 있는지 확인해 주세요.", card_target_save_failed: "실적 목표를 저장하지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요." }, err) || "";
  const prefErr = !cardErr && err ? "설정을 저장하지 못했습니다. 가계부 관리 권한과 연결 상태를 확인해 주세요." : "";
  const flashOf = (ok, bad) => `${ok ? `<p class="k2Flash" role="status">${escapeHtml(ok)}</p>` : ""}${bad ? `<p class="k2Flash is-error" role="alert">${escapeHtml(bad)}</p>` : ""}`;
  const flash = flashOf(prefOk, prefErr);
  const cardFlash = flashOf(cardOk, cardErr);

  // ── 표지: 큰 숫자(지출) → 찾은 것 한 문장 → 덧말 → 이번 기간·지난 기간 두 줄 막대 → 밑줄 값(수입·하루 평균·기록) → 배지.
  const coverTop = `<h2 class="k2Sr">기간 요약</h2><div class="k2Top"><p class="k2Eyebrow">지출</p><p class="rp3Scope">${escapeHtml(p.title)}${p.live ? " · 오늘까지" : ""} · ${escapeHtml(selected.name || "가계부")}</p></div>`;
  let summary;
  if (!report.currentAvailable) {
    summary = `<section class="k2Card rp3Cover is-plain" id="summary">${coverTop}<p class="k2Big is-text"><b>확인 불가</b></p><p class="rp3Say">선택한 주의 일부 날짜를 불러오지 못해 <span class="rp3Nb">합계·기록 수·무지출 일수를</span> 확인할 수 없어요.</p></section>`;
  } else {
    const compared = showDelta && !refundHold;
    const deltaWon = `${numberWithCommas(Math.abs(report.delta))}원`;
    const changeHtml = escapeHtml(livingReportChangeText(report));
    // 찾은 것 한 문장의 증감 금액에만 형광펜(문장 틀이 바뀌어 금액 자리를 못 찾으면 글 그대로 둔다).
    const marked = compared && report.delta !== 0 && changeHtml.includes(`보다 ${deltaWon} `);
    const sayHtml = marked ? changeHtml.replace(`보다 ${deltaWon} `, `보다 <mark>${deltaWon}</mark> `) : changeHtml;
    const asideText = `${p.elapsed ? `${p.live ? "오늘까지 " : ""}${p.elapsed}일 동안` : "기록 없음"}${report.futureExpense ? ` · 오늘 뒤 날짜 ${won(report.futureExpense)} 제외` : ""}${refundNote ? ` · ${refundNote}` : ""}`;
    const cmpScale = Math.max(report.expense, report.prevExpense, 1);
    const cmpHtml = compared
      ? `<div class="rp3Cmp"><div><p><span>${escapeHtml(p.label)}${p.live ? " 오늘까지" : ""}</span><b>${won(report.expense)}</b></p><span aria-hidden="true"><i style="--f:${pct(report.expense / cmpScale * 100)}"></i></span></div>`
        + `<div class="is-prev"><p><span>${escapeHtml(basisName)}</span><b>${won(report.prevExpense)}</b></p><span aria-hidden="true"><i style="--f:${pct(report.prevExpense / cmpScale * 100)}"></i></span></div></div>`
      : "";
    const foot = `<dl class="k2Foot"><div><dt>수입</dt><dd class="has-won">${won(report.income)}</dd><dd class="rp3FootNote">${p.live ? "오늘까지" : p.elapsed ? "기간 전체" : "아직 오지 않은 기간"}</dd></div>`
      + `<div><dt>하루 평균</dt><dd class="has-won">${won(report.dailyAvg)}</dd><dd class="rp3FootNote">${rp3ChunksV229151(`${p.elapsed ? `${p.elapsed}일 평균 · ` : ""}지출한 날 ${numberWithCommas(report.spendDays)}일`)}</dd></div>`
      + `<div><dt>기록</dt><dd>${numberWithCommas(report.count)}건</dd><dd class="rp3FootNote">${rp3ChunksV229151(`지출 ${numberWithCommas(report.expenseCount)} · 수입 ${numberWithCommas(report.incomeCount)}${!p.elapsed ? "" : report.noSpendDays == null ? " · 직접 적은 기록 없음" : ` · 무지출 ${numberWithCommas(report.noSpendDays)}일`}`)}</dd></div></dl>`;
    // 배지의 이모지는 공유 글에만 쓴다(웹 화면은 글과 표식).
    const badges = report.badges.length ? `<ul class="lrBadges" aria-label="달성 배지">${report.badges.map((b) => `<li>${escapeHtml(b.text)}</li>`).join("")}</ul>` : "";
    summary = `<section class="k2Card rp3Cover" id="summary">${coverTop}`
      // V22.9.151(Codex 재검토 17): 환불 차감을 읽지 못한 금액은 큰 숫자 바로 옆에 ‘환불 차감 전’ 이라고 적는다 — 아래 문장이 무엇이든(이력 조회까지 실패해
      // ‘이전 기록을 불러오지 못해 …’ 가 와도) 금액의 기준이 남는다. 공유 글은 같은 뜻을 금액 옆 괄호에 적는다(livingReportShareText).
      + `<p class="k2Big${numberWithCommas(report.expense).length >= 11 ? " is-long" : ""}"><b data-ab-num-unit="원">${numberWithCommas(Math.round(Number(report.expense) || 0))}</b><small>원</small>${refundHold ? `<em class="rp3BigTag">환불 차감 전</em>` : ""}</p>`
      + `<p class="rp3Say${marked ? " has-won" : ""}">${sayHtml}</p>`
      + `<p class="rp3Aside${rp3HasWonV229151(asideText)}">${rp3ChunksV229151(asideText)}</p>`
      + `<details class="rp3Basis"><summary>비교 기준</summary><p>기준: ${escapeHtml(p.basisLabel)} · ${escapeHtml(p.basisNote)} 비교 기준은 한 가지만 씁니다.</p></details>`
      + `${cmpHtml}<div class="rp3CoverFoot">${foot}${badges}</div></section>`;
  }

  // ── 날마다: 막대(지출 큰 날 셋은 진하게, 오늘 뒤 날짜는 흐리게) + 하루 평균 눈금 + ‘지출이 큰 날’ 한 줄.
  let daily;
  if (!report.currentAvailable) {
    daily = `<section class="k2Card rp3Daily" id="daily"><div class="k2Head"><h2>날짜별 지출</h2></div><p class="rp3Empty">선택한 주의 날짜별 기록을 모두 불러온 뒤 표시합니다.</p></section>`;
  } else {
    const topDaysText = report.topDays.length ? report.topDays.map((d) => `${ymdWithWeekday(d.date)} ${won(d.amount)}`).join(" · ") : "아직 지출한 날이 없어요";
    const maxDay = Math.max(1, ...report.days.map((d) => d.amount));
    const topSet = new Set(report.topDays.map((d) => d.date));
    // V22.9.151(Codex 리포트 9 와 같은 문제): 날마다의 금액을 막대의 title 에 두면 마우스로만 보이고(휴대폰에서는 볼 길이 없다) 금액 가리기를 켜도
    // 원금액이 남는다. 연간 그래프처럼 title·대체 글에서 금액을 빼고, 같은 값을 아래 접힌 표(지출한 날만)로 준다 — 표의 금액은 공용 금액 가리기가 싼다.
    const dayRows = report.days.filter((d) => d.amount > 0);
    const dayTable = dayRows.length
      ? `<details class="rp3Fold rp3DayTable"><summary>날짜별 금액 보기</summary><div class="tableWrap tableFit"><table><thead><tr><th scope="col">날짜</th><th scope="col">지출</th></tr></thead><tbody>${dayRows.map((d) => `<tr><th scope="row">${escapeHtml(ymdWithWeekday(d.date))}</th><td>${won(d.amount)}</td></tr>`).join("")}</tbody></table></div></details>`
      : "";
    const bars = report.days.map((d) => `<span><i class="${topSet.has(d.date) ? "isTop" : d.future ? "isFuture" : ""}" style="--h:${rp3RatioV229151(d.amount / maxDay)}" title="${escapeHtml(ymdWithWeekday(d.date))}"></i><b>${p.range === "week" ? escapeHtml(LIVING_REPORT_WEEKDAYS[weekdayIndexOfYmd(d.date)] || "") : Number(d.date.slice(8, 10)) % 5 === 1 || d.date.slice(8, 10) === "01" ? Number(d.date.slice(8, 10)) : ""}</b></span>`).join("");
    // 하루 평균 눈금: 표지의 ‘하루 평균’ 과 같은 값을 막대와 같은 눈금에 놓는다(지출이 없으면 긋지 않는다).
    const avgOn = p.elapsed > 0 && report.dailyAvg > 0;
    // V22.9.151(Codex 리포트 6): 막대는 결제일의 기록 그대로이고 하루 평균은 환불 차감 뒤 순지출을 나눈 값이다. 차감이 있는 기간에는 두 기준이 달라
    // (막대만 더하면 평균보다 크다) 그 사실을 한 줄 적는다. 차감이 없으면 두 기준이 같아 적지 않는다.
    const barBasisNote = Number(report.refund?.applied) > 0 && report.days.some((d) => d.amount > 0)
      ? `<p class="rp3Hint rp3BarNote">${avgOn ? "막대는 결제일 지출, 점선은 환불 차감 뒤 하루 평균이에요." : "막대는 결제일 지출이에요(환불 차감 전)."}</p>`
      : "";
    daily = `<section class="k2Card rp3Daily${report.days.some((d) => d.amount > 0) ? "" : " is-flat"}" id="daily"><div class="k2Head"><h2>날짜별 지출</h2>${avgOn ? `<span class="rp3AvgKey">하루 평균 ${won(report.dailyAvg)}</span>` : ""}</div>`
      + `<div class="lrBars" role="img" aria-label="${escapeHtml(p.title)} 날짜별 지출 막대 그림. ${report.topDays.length ? "지출이 큰 날과 날마다의 금액은 바로 아래에 글과 표로 있어요." : "아직 지출한 날이 없어요."}">${bars}${avgOn ? `<u class="rp3Avg" style="--y:${rp3RatioV229151(report.dailyAvg / maxDay)}"></u>` : ""}</div>`
      + `${barBasisNote}<p class="rp3Aside${report.topDays.length ? " has-won" : ""}">지출이 큰 날: ${rp3ChunksV229151(topDaysText)}</p>${dayTable}</section>`;
  }

  // ── 어디에 썼나(절 제목은 ‘지출 상위 분류’ 그대로): 몫을 보이는 한 줄 띠 + 표(공개 화면과 같이 쓰는 renderReportTopRows 출력 그대로).
  // V22.9.151(Codex 리포트 1): 띠의 분모는 모델이 몫(share)을 셈한 바로 그 값 — 전체 분류 합(categoryTotal)이다. 예전에는 순지출(report.expense)에서
  // 상위 합을 빼 ‘그 밖’ 을 구해, 다른 달 지출의 환불이 낀 달에는 여섯째 분류가 사라지고 상위 다섯이 20%씩으로 그려졌다(표·대체 글은 17%).
  // 띠·대체 글·‘그 밖’ 한 줄이 같은 분모를 쓴다.
  const cats = report.currentAvailable ? safeArray(report.topCategories) : [];
  const catsSum = cats.reduce((sum, c) => sum + Math.max(0, Number(c.amount) || 0), 0);
  const catsBase = Math.max(catsSum, Number(report.categoryTotal) || 0);
  const catsRest = catsBase - catsSum;
  const restShare = catsBase > 0 ? Math.round(catsRest / catsBase * 100) : 0;
  const mixWeight = (amount) => Math.max(1, Math.round(Math.max(0, Number(amount) || 0) / catsBase * 1000));
  const mix = catsSum > 0
    ? `<div class="rp3Mix" role="img" aria-label="지출 상위 분류의 몫. ${escapeHtml(cats.map((c) => `${c.name} ${c.share}%`).join(", "))}${catsRest > 0 ? `, 그 밖 ${restShare}%` : ""}">${cats.map((c) => `<i style="--g:${mixWeight(c.amount)}"></i>`).join("")}${catsRest > 0 ? `<i class="is-rest" style="--g:${mixWeight(catsRest)}"></i>` : ""}</div>`
    : "";
  const top = `<section class="k2Card rp3Cats"><div class="k2Head"><h2>지출 상위 분류</h2><a href="${escapeHtml(`/my/analysis?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(hid)}`)}">소비 분석</a></div>`
    + `<p class="rp3Lead">${escapeHtml(p.title)}${p.live ? " 오늘까지" : ""} 기준</p>${mix}`
    // V22.9.151(재검토 22 와 같은 갈래 — 스스로 찾음): 지출 기록이 있는데 분류 금액이 모두 0원이면(전액 환불·0원 기록) 공용 표의 ‘분류할 지출 기록이 없습니다’ 가
    // 밑줄 값 ‘지출 N’ 과 어긋난다. 그때만 이 화면의 문장을 쓴다(renderReportTopRows 의 출력은 그대로 — 공개 화면과 함께 쓴다).
    + `<div class="tableWrap tableFit"><table><thead><tr><th>분류</th><th>금액</th><th>건수</th></tr></thead><tbody>${!report.currentAvailable ? `<tr><td colspan="3">기간 기록 확인 불가</td></tr>` : !cats.length && report.expenseCount > 0 ? `<tr><td colspan="3">지출 기록은 있지만 분류별 금액이 모두 0원이에요.</td></tr>` : renderReportTopRows({ top_categories: report.topCategories })}</tbody></table></div>`
    + `${catsSum > 0 && catsRest > 0 ? `<p class="rp3Hint rp3RestLine has-won">그 밖의 분류 ${won(catsRest)} (${restShare}%)</p>` : ""}</section>`;

  // ── 생활 패턴: 다섯 묶음을 한 줄씩(이름 · 금액 · 건수 · 증감). 막대는 이번 기간, 세로 눈금은 지난 기간 금액(같은 눈금).
  let pattern;
  if (!report.currentAvailable) {
    pattern = `<section class="card" id="pattern"><div class="k2Head"><h2>생활 패턴</h2></div><p class="rp3Empty">기간 기록을 확인할 수 없어요.</p></section>`;
  } else {
    const weekendOn = Boolean(report.weekend.weekdayDays && report.weekend.days);
    const weekendLine = weekendOn ? `<span class="rp3Nb">주말 하루 평균 ${won(report.weekend.avg)} ·</span> <span class="rp3Nb">평일 하루 평균 ${won(report.weekend.weekdayAvg)}</span> <span class="rp3Nb">(주말 비중 ${escapeHtml(String(report.weekend.share))}%)</span>` : "주말과 평일을 견줄 기록이 아직 없어요.";
    const bucketScale = Math.max(1, ...report.buckets.map((b) => Math.max(b.amount, showDelta ? b.prevAmount : 0)));
    const ticks = showDelta && report.buckets.some((b) => b.prevAmount > 0);
    const rows = report.buckets.map((b) => `<li><div class="rp3RowTop"><b>${escapeHtml(b.name)}</b><strong>${won(b.amount)}</strong></div>`
      + `<div class="rp3Track" aria-hidden="true"><i style="--f:${pct(b.amount / bucketScale * 100)}"></i>${showDelta && b.prevAmount > 0 ? `<u style="--n:${pct(b.prevAmount / bucketScale * 100)}"></u>` : ""}</div>`
      + `<div class="rp3RowSub"><span>${numberWithCommas(b.count)}건</span>${showDelta ? rp3DeltaHtmlV229151(b.delta, b.prevAmount) : ""}</div></li>`).join("");
    const note = noPrevious ? escapeHtml(noPreviousText) : !report.comparisonAvailable ? "기간 비교를 확인할 수 없어요." : report.biggestIncrease ? `${escapeHtml(report.biggestIncrease.name)} 지출이 ${escapeHtml(basisName)}보다 ${won(report.biggestIncrease.delta)} 늘었어요. 줄일 곳을 찾는다면 여기부터 보면 좋아요. 늘어난 금액이 곧 낭비라는 뜻은 아니에요.` : "지난 기간보다 늘어난 생활비 항목이 없어요.";
    pattern = `<section class="card" id="pattern"><div class="k2Head"><h2>생활 패턴</h2>${basisHead}</div><p class="rp3Lead${weekendOn ? " has-won" : ""}">${weekendLine}</p>`
      + `<ul class="rp3Rows${report.buckets.some((b) => b.amount > 0 || (showDelta && b.prevAmount > 0)) ? "" : " is-flat"}">${rows}</ul>${ticks ? `<p class="rp3Key"><span>세로 눈금은 ${escapeHtml(basisName)} 금액</span></p>` : ""}<p class="k2Note">${note}</p></section>`;
  }

  // ── 고정비와 구독: 등록한 정기 항목(상태는 글로) → 구독으로 보이는 지출 한 줄 → 접어 둔 반복 지출 후보 → 30일 안에 나갈 적립 계획.
  // V22.9.89 Astra 5: 끝난 기간은 그 기간에 자동 기록된 정기 지출을 보이고, 지금 등록한 정기 항목은 오늘 기준 한 줄로 따로 적는다(반영 꼬리표 없음).
  // V22.9.151(Codex 리포트 4): 달을 걸친 주의 기록을 일부만 읽었으면(currentAvailable 아님) 끝난 기간의 정기 지출을 0원·‘없어요’ 라고 단정하지 않는다 —
  // 못 읽은 날에 자동 기록이 있었을 수 있다(6/30 월세). 표지와 같이 ‘확인 불가’ 다. 금액 자리(b)는 금액일 때만 가리기 표식(has-won)을 단다.
  const registeredNowHint = `<p class="rp3Hint${report.recurringAvailable ? " has-won" : ""}">${report.recurringAvailable ? `지금 등록한 정기 지출은 ${numberWithCommas(report.ruleItems.length)}건, 매달 ${won(report.fixedTotal)}이에요(오늘 기준).` : "지금 등록한 정기 항목은 불러오지 못했어요."} <a href="${escapeHtml(reserveHref(currentMonthKst()))}">정기 수입·지출</a></p>`;
  const fixedMain = report.past && !report.currentAvailable
    ? `<h3 class="rp3Sub">이 기간에 기록된 정기 지출 <b>확인 불가</b></h3><p class="rp3Empty">선택한 주의 일부 날짜를 불러오지 못해 이 기간의 정기 지출을 확인할 수 없어요.</p>${registeredNowHint}`
    : report.past
    ? `<h3 class="rp3Sub">이 기간에 기록된 정기 지출 <b class="has-won">${won(report.pastFixedTotal)}</b></h3>`
      + (report.pastFixedRows.length ? `<ul class="rp3List">${report.pastFixedRows.map((r) => `<li class="has-day">${rp3DayBadgeV229151(Number(String(r.date).slice(8, 10)) || "")}<div><b>${escapeHtml(r.memo)}</b><small>${escapeHtml(ymdWithWeekday(r.date))}</small></div><div class="amt">${won(r.amount)}</div></li>`).join("")}</ul>` : `<p class="rp3Empty">이 기간에는 정기 항목으로 자동 기록된 지출이 없어요.</p>`)
      + registeredNowHint
    : `<h3 class="rp3Sub">${range === "week" ? "월 정기 예정액" : "매달 나가는 정기 항목"} <b${report.recurringAvailable ? ' class="has-won"' : ""}>${report.recurringAvailable ? won(report.fixedTotal) : "확인 불가"}</b></h3>`
      + (!report.recurringAvailable ? `<p class="rp3Empty">정기 항목을 불러오지 못했습니다. 새로고침하면 다시 시도합니다.</p>`
        : report.ruleItems.length ? `<ul class="rp3List">${report.ruleItems.map((r) => `<li class="has-day">${rp3DayBadgeV229151(r.day)}<div><b>${escapeHtml(r.memo)}</b><small>매월 ${r.day}일${r.category ? ` · ${escapeHtml(r.category)}` : ""}</small></div><div class="amt">${won(r.amount)}<span class="lrTag ${r.applied ? "isOk" : r.spenderCheck && report.historyAvailable ? "isWarn" : ""}">${!report.historyAvailable ? "반영 확인 불가" : r.applied ? month === currentMonthKst() ? "이번 달 반영" : "선택한 달 반영" : r.spenderCheck ? "지출자 확인 필요" : "반영 전"}</span></div></li>`).join("")}</ul>`
          : `<p class="rp3Empty">등록한 정기 지출이 없어요. <a href="${escapeHtml(reserveHref(month))}">정기 수입·지출</a>에서 월세·통신비 같은 고정비를 등록하면 여기에 모입니다.</p>`);
  // V22.9.159 D3+: 본 날이 모두 말일인 후보는 지정일이 31 이다 — ‘매월 31일 무렵’ 이 아니라 정기 화면과 같은 ‘매월 말일 무렵’ 이다(1~30 은 예전 글 그대로).
  const candidateBlock = !report.historyAvailable || !report.recurringAvailable
    ? `<p class="rp3Hint">조회하지 못한 기록이나 정기 항목이 있어 반복 지출 후보를 확인할 수 없어요.</p>`
    : report.candidates.length
      ? `<details class="rp3Fold"><summary>반복으로 보이는 지출 ${numberWithCommas(report.candidates.length)}건</summary><p class="rp3Line">최근 석 달에 두 번 이상 보인 지출(후보)</p><ul class="rp3List">${report.candidates.map((c) => `<li><div><b>${escapeHtml(c.memo || c.category || "반복 지출")}</b><small>${c.hitMonths}개월 반복 · 매월 ${recurringDayLabelV229149(c.dayOfMonth)} 무렵</small></div><div class="amt">${won(c.amount)}</div></li>`).join("")}</ul><p class="rp3Hint">후보는 기록상 패턴일 뿐이에요. 정기 지출이 맞으면 <a href="${escapeHtml(reserveHref(month))}">정기 항목으로 등록</a>하세요.</p></details>`
      : `<p class="rp3Hint">반복 지출 후보가 아직 없어요. 석 달 넘게 기록이 쌓이면 찾아 드립니다.</p>`;
  const upcomingBlock = report.upcoming.length
    ? `<h3 class="rp3Sub">30일 안에 나갈 적립 계획</h3><ul class="rp3List">${report.upcoming.map((u) => `<li class="has-day">${rp3DayBadgeV229151(Number(String(u.due_date).slice(8, 10)) || "", `${Number(String(u.due_date).slice(5, 7)) || ""}월`)}<div><b>${escapeHtml(u.name)}</b><small>${escapeHtml(rp3DueTextV229151(u.due_date, u.days_left))}</small></div><div class="amt">${won(u.amount)}</div></li>`).join("")}</ul>`
    : "";
  const fixed = `<section class="k2Card" id="fixed"><div class="k2Head"><h2>고정비와 구독</h2>${!report.past && report.recurringAvailable && report.ruleItems.length ? `<a href="${escapeHtml(reserveHref(month))}">정기 수입·지출</a>` : ""}</div>`
    + `<p class="rp3Lead">정기 항목으로 등록한 지출과, 기록에서 반복이 보이는 지출입니다. 등록하지 않은 반복 지출은 "후보"로만 보여 줍니다.</p>${fixedMain}`
    + `<h3 class="rp3Sub">구독·반복 지출</h3>${report.currentAvailable ? `<p class="rp3Line">구독으로 보이는 지출 <b>${won(report.subscription.amount)}</b> (${numberWithCommas(report.subscription.count)}건)</p>` : `<p class="rp3Line">기간 구독 지출 확인 불가</p>`}`
    + `${candidateBlock}${upcomingBlock}</section>`;

  // ── 카드별 사용액과 실적 목표: 카드마다 한 줄(이름 · 금액 · 건수 · 증감) + 목표 막대. 목표 폼은 접어 두되 저장 알림이 있으면 열어 둔다.
  // V22.9.89 U-09: 등록하지 않은 카드로 적은 지출을 목록 끝에 금액·건수와 등록 길로 보인다(예전에는 말없이 빠졌다).
  const unregisteredHtml = report.currentAvailable && report.settingsAvailable && report.unregisteredCards.length ? `<p class="rp3Hint has-won">등록 안 된 카드: ${report.unregisteredCards.map((u) => `${escapeHtml(u.name)} ${won(u.amount)}(${numberWithCommas(u.count)}건)`).join(" · ")}. <a href="${escapeHtml(paymentHref)}">자산·결제수단</a>에 등록하면 위 목록에 함께 보여요.</p>` : "";
  const targetOpen = Boolean(cardOk || cardErr);
  const cardRows = report.cards.map((c) => {
    const goal = c.target && range === "month" && report.historyAvailable && p.elapsed > 0
      ? `<div class="lrTrack" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, c.rate)}" aria-label="${escapeHtml(c.name)} 실적 목표 진행률"><i class="${c.reached ? "isOver" : ""}" style="width:${Math.min(100, c.rate)}%"></i></div><p class="rp3Goal has-won">${rp3ChunksV229151(`목표 ${won(c.target)} 중 ${c.rate}% · ${c.reached ? "예상 실적 목표 달성" : `${won(c.remaining)} 남음(예상)`}`)}</p>`
      : c.target ? `<p class="rp3Goal has-won">월 실적 목표 ${won(c.target)}</p>` : `<p class="rp3Goal">실적 목표가 없어요.</p>`;
    const form = canWrite
      ? `<details class="rp3Fold rp3Target"${targetOpen ? " open" : ""}><summary>${c.target ? "실적 목표 바꾸기" : "실적 목표 정하기"}</summary><form method="post" action="/my/card-target/save"><input type="hidden" name="household_id" value="${escapeHtml(hid)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="range" value="${escapeHtml(range)}"/><input type="hidden" name="week" value="${escapeHtml(range === "week" ? p.start : "")}"/><input type="hidden" name="asset_id" value="${escapeHtml(c.id)}"/><input type="text" inputmode="numeric" name="target" value="${c.target ? escapeHtml(numberWithCommas(c.target)) : ""}" placeholder="월 실적 목표(원)" aria-label="${escapeHtml(c.name)} 월 실적 목표"/><button type="submit">${c.target ? "목표 바꾸기" : "목표 저장"}</button></form><p class="rp3Hint">1,000원 이상으로 적어요. 비워서 저장하면 목표를 지워요.</p></details>`
      : "";
    return `<li><div class="rp3RowTop"><b>${escapeHtml(c.name)}</b><strong>${won(c.amount)}</strong></div><div class="rp3RowSub"><span>${numberWithCommas(c.count)}건</span>${showDelta ? rp3DeltaHtmlV229151(c.amount - c.prevAmount, c.prevAmount) : ""}</div>${goal}${form}</li>`;
  }).join("");
  const cards = `<section class="k2Card" id="cards"><div class="k2Head"><h2>카드별 사용액과 실적 목표</h2>${report.currentAvailable && report.settingsAvailable && report.cards.length ? basisHead : ""}</div>`
    + `<p class="rp3Lead">기록된 결제수단 기준 사용액이에요. 카드사가 인정하는 실적과 다를 수 있으니 "예상"으로 보세요. 실적 목표는 카드마다 직접 적습니다${range === "week" ? " (목표 진행률은 월간에서 봅니다)" : ""}.</p>${cardFlash}`
    + (!report.currentAvailable ? `<p class="rp3Empty">기간 기록을 모두 불러오지 못해 카드 사용액을 확인할 수 없어요.</p>`
      : !report.settingsAvailable ? `<p class="rp3Empty">카드 설정을 불러오지 못해 사용액과 목표를 확인할 수 없어요.</p>`
        : report.cards.length ? `<ul class="rp3Cards">${cardRows}</ul>`
          : `<p class="rp3Empty">등록한 카드가 없어요. <a href="${escapeHtml(paymentHref)}">자산·결제수단</a>에 카드를 등록하면 카드별 사용액과 실적 목표를 볼 수 있어요.</p>`)
    + `${unregisteredHtml}</section>`;

  // ── 나누기·저장(절 제목은 ‘카카오톡에 공유할 문구’ 그대로): 공유 글 복사와 인쇄·PDF 저장을 한 카드에 모은다.
  // V22.9.151(Codex 리포트 10): 공유 글은 입력 칸(textarea)이라 공용 금액 가리기가 건드리지 않는다 — 금액 가리기를 켠 화면에도 원문 금액이 그대로 보였다.
  // 문구 칸을 접어 두고(‘문구 미리 보기’) 복사는 접힌 채로 된다. 복사 스크립트가 기대는 #reportShare·#copyReport 는 그대로다(reportPageMainV229151 참고).
  const shareCard = `<section class="k2Card noPrint rp3Share"><div class="k2Head"><h2>카카오톡에 공유할 문구</h2></div>`
    + `<div class="rp3Actions"><button type="button" id="copyReport">문구 복사</button><button type="button" class="is-quiet" onclick="window.print()">인쇄·PDF 저장</button></div>`
    + `<details class="rp3Fold rp3Peek"><summary>문구 미리 보기</summary><textarea id="reportShare" class="share" readonly aria-label="카카오톡에 공유할 문구">${escapeHtml(share)}</textarea></details>`
    + `<p class="rp3Hint">서비스가 사용자 대신 임의로 메시지를 보내지 않습니다. 문구를 복사해 원하는 대화방에 직접 공유하면 오발송을 막을 수 있습니다.</p></section>`;

  // ── 자동 생성 설정: 접어 두고, 저장 알림(msg=preference_saved·그 밖의 err)이 있으면 연다. 칸 이름·권한 갈래는 예전 그대로.
  const autoBody = settingsUnavailable ? `<p>설정을 확인할 수 없어 변경할 수 없습니다. 새로고침한 뒤 다시 확인해 주세요.</p>`
    : canManage ? `<form class="settings" method="post" action="/my/report-preference/save"><input type="hidden" name="household_id" value="${escapeHtml(hid)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><label><input type="checkbox" name="enabled" value="1"${preference?.enabled ? " checked" : ""}/> 자동 리포트 생성 사용</label><label><input type="checkbox" name="weekly" value="1"${preference?.weekly ? " checked" : ""}/> 매주 일요일 주간 리포트</label><label><input type="checkbox" name="monthly" value="1"${preference?.monthly ? " checked" : ""}/> 매월 말 월간 리포트</label><button type="submit">설정 저장</button></form>`
      : `<p>현재 권한에서는 리포트 조회·복사·PDF 저장을 사용할 수 있고, 자동 생성 설정은 소유자·관리자가 변경합니다.</p>`;
  const auto = `<section class="k2Card noPrint rp3Auto"><details${prefOk || prefErr ? " open" : ""}><summary><h2>자동 생성 설정</h2><span>${!settingsUnavailable && canManage ? (preference?.enabled ? "켜짐" : "꺼짐") : ""}</span></summary>`
    + `<div class="rp3AutoBody"><p class="k2Note">자동 생성은 가계부 전체 설정이므로 소유자·관리자만 바꿀 수 있습니다. 생성 상태: ${savedSummaryHtml}</p>${autoBody}</div></details></section>`;

  return { segment, weekChips, flash, summary, daily, top, pattern, fixed, cards, shareCard, auto };
}

// /annual 의 절들. 표지 = 남긴 돈(큰 숫자) → 수입 가운데 얼마를 썼나(문장) → 열두 달 수입·지출 막대 → 밑줄 값.
function renderAnnualReportPartsV229151({ model, nowYear = 0, nowMonthIdx = -1, appHref = "/app" } = {}) {
  const won = rp3WonV229151;
  const live = model.year === nowYear;
  const cur = live ? nowMonthIdx : -1;
  const income = Number(model.totalInc || 0);
  const expense = Number(model.totalExp || 0);
  // V22.9.151(Codex 리포트 3): 연간 합계에는 그 해 날짜로 적은 기록이 모두 든다 — 오늘 뒤 날짜로 미리 적은 것까지(buildAnnualReportModel). 그런 기록이
  // 들어 있으면 ‘지금까지’·‘들어왔고’·‘썼어요’ 처럼 이미 일어난 일로 말하지 않고(12월 25일 수입만 미리 적어도 ‘수입 100만원이 들어왔고’ 였다),
  // 적은 기록 기준이라고 밝힌 뒤 오늘 뒤 날짜 몫을 밑줄 값에 적는다. 합계는 그대로다.
  const futureExp = Number(model.futureExp || 0);
  const futureInc = Number(model.futureInc || 0);
  // V22.9.151(Codex 리포트 7 · 재검토 18·22·24): ‘기록이 있는지’ 는 금액이 아니라 건수로 본다 — 0원 기록도 기록이다. 표지 문장(기록 없음·지출 기록 없음·수입 기록 없이),
  // ‘지금까지’ 를 쓸지(오늘 뒤 날짜 기록이 있는지), 그래프 대체 글과 월별 표(기록이 있는 달)가 모두 모델의 같은 건수를 쓴다. 건수 칸이 없는 옛 모양은 금액으로 가른다.
  const expCount = model.expCount === undefined ? (expense > 0 ? 1 : 0) : Number(model.expCount) || 0;
  const incCount = model.incCount === undefined ? (income > 0 ? 1 : 0) : Number(model.incCount) || 0;
  const futureCount = model.futureExpCount === undefined ? (futureExp > 0 || futureInc > 0 ? 1 : 0) : (Number(model.futureExpCount) || 0) + (Number(model.futureIncCount) || 0);
  const monthsCount = Array.isArray(model.monthsCount) ? model.monthsCount : model.monthsExp.map((exp, i) => (exp > 0 || Number(model.monthsInc[i] || 0) > 0 ? 1 : 0));
  const recorded = expCount + incCount > 0;
  const planned = live && futureCount > 0;
  const say = !recorded ? (live ? "이 해에는 아직 기록이 없어요." : "이 해에는 기록이 없어요.")
    : !income && !expense ? "기록은 있지만 수입과 지출이 모두 0원이에요."
      : planned ? (income && expense ? (expense > income ? `지출 <mark>${won(expense)}</mark>이 수입 ${won(income)}보다 많아요.` : `수입 ${won(income)} 가운데 지출이 <mark>${won(expense)}</mark>이에요.`)
        : income ? (expCount ? `수입은 ${won(income)}, 지출은 0원이에요.` : `수입은 ${won(income)}, 지출 기록은 없어요.`)
          : (incCount ? `수입은 0원, 지출은 <mark>${won(expense)}</mark>이에요.` : `수입 기록 없이 지출이 <mark>${won(expense)}</mark>이에요.`))
        : income && expense ? (expense > income ? `수입 ${won(income)}보다 많은 <mark>${won(expense)}</mark>을 썼어요.` : `수입 ${won(income)} 가운데 <mark>${won(expense)}</mark>을 썼어요.`)
          : income ? (expCount ? `수입 ${won(income)}이 들어왔고 지출은 0원이에요.` : `수입 ${won(income)}이 들어왔고 지출 기록은 없어요.`)
            : (incCount ? `수입은 0원이고 <mark>${won(expense)}</mark>을 썼어요.` : `수입 기록 없이 <mark>${won(expense)}</mark>을 썼어요.`);
  const scale = Math.max(1, ...model.monthsExp, ...model.monthsInc);
  // 그릴 막대가 있는지는 금액으로(0원뿐이면 낮은 빈 그림), 기록이 있는 달은 건수로 본다.
  const hasAmounts = model.monthsExp.some((exp, i) => exp > 0 || Number(model.monthsInc[i] || 0) > 0);
  const monthsWithRows = monthsCount.map((count, i) => ({ i, count: Number(count) || 0 })).filter((m) => m.count > 0);
  // V22.9.151(Codex 리포트 9): 달마다의 정확한 금액은 막대의 title(마우스로만 보이고, 금액 가리기를 켜도 원금액이 남았다)이 아니라 아래 접힌 표로 준다.
  // 표의 금액은 ‘N원’ 글자라 공용 금액 가리기가 싼다. 막대 묶음의 대체 글에도 금액을 싣지 않는다(같은 값이 표에 있다).
  const months = model.monthsExp.map((exp, i) => {
    const inc = Number(model.monthsInc[i] || 0);
    return `<span class="${i === cur ? "is-cur" : live && i > cur ? "is-later" : ""}"><i class="isIn${inc > 0 ? "" : " isZero"}" style="--h:${rp3RatioV229151(inc / scale)}"></i><i class="isOut${exp > 0 ? "" : " isZero"}" style="--h:${rp3RatioV229151(exp / scale)}"></i><b>${i + 1}</b></span>`;
  }).join("");
  const monthsLabel = `${model.year}년 월별 수입과 지출 막대 그림. ${monthsWithRows.length ? `기록이 있는 달은 ${monthsWithRows.map((m) => `${m.i + 1}월`).join("·")}이고, 달마다의 금액은 바로 아래 ‘월별 금액 보기’ 표에 있어요.` : "기록이 있는 달이 없어요."}`;
  const monthTable = monthsWithRows.length
    ? `<details class="rp3Fold rp3MonthTable"><summary>월별 금액 보기</summary><div class="tableWrap tableFit"><table><thead><tr><th scope="col">달</th><th scope="col">수입</th><th scope="col">지출</th></tr></thead><tbody>${model.monthsExp.map((exp, i) => `<tr><th scope="row">${i + 1}월</th><td>${won(model.monthsInc[i])}</td><td>${won(exp)}</td></tr>`).join("")}</tbody></table></div></details>`
    : "";
  const savings = Number(model.savings || 0);
  const cover = `<section class="k2Card rp3Cover"><h2 class="k2Sr">한 해 요약</h2><div class="k2Top"><p class="k2Eyebrow">연간 ${savings >= 0 ? "저축" : "적자"}</p><p class="rp3Scope">${model.year}년 ${live ? (planned ? "날짜로 적은 기록" : "지금까지") : "한 해"}</p></div>`
    + `<p class="k2Big${numberWithCommas(Math.abs(savings)).length >= 11 ? " is-long" : ""}"><b data-ab-num-unit="원">${numberWithCommas(Math.abs(savings))}</b><small>원</small></p>`
    + `<p class="rp3Say${rp3HasWonV229151(say)}">${say}</p>`
    + `<figure class="rp3Fig${hasAmounts ? "" : " is-flat"}"><div class="rp3Months" role="img" aria-label="${escapeHtml(monthsLabel)}">${months}</div><figcaption class="rp3Keys"><span class="isIn">수입</span><span class="isOut">지출</span></figcaption>${monthTable}</figure>`
    + `<section class="grid"><dl class="k2Foot"><div><dt>연간 수입</dt><dd class="has-won">${won(income)}</dd>${planned && futureInc ? `<dd class="rp3FootNote has-won">오늘 뒤 날짜 기록 ${won(futureInc)} 포함</dd>` : ""}</div><div><dt>연간 지출</dt><dd class="has-won">${won(expense)}</dd>${model.futureExp ? `<dd class="rp3FootNote has-won">오늘 뒤 날짜 기록 ${won(model.futureExp)} 포함</dd>` : ""}</div><div>${model.avgMonths ? `<dt class="rp3FootSplit"><span>월 평균 지출</span><i> · </i><span class="rp3FootNote">${planned ? "오늘까지 " : ""}기록 있는 ${model.avgMonths}개월</span></dt>` : "<dt>월 평균 지출</dt>"}<dd class="has-won">${won(model.monthAvgExp)}</dd></div></dl></section></section>`;
  const catMax = Math.max(1, ...model.catTop.map((c) => c.amount));
  const catRows = model.catTop.map((c) => {
    const key = categoryKey(c.category, "expense", "");
    return `<li data-ck="${escapeHtml(key)}"><span class="abCat" data-ck="${escapeHtml(key)}" aria-hidden="true"><i class="abCatIcon"></i></span><div><p><span>${escapeHtml(c.category)}</span></p><span aria-hidden="true"><i style="--w:${rp3PctV229151(c.amount / catMax * 100)}"></i></span></div><b>${won(c.amount)}</b></li>`;
  }).join("");
  const top = `<section class="k2Card rp3Top6"><div class="k2Head"><h2>연간 카테고리 TOP6</h2></div>${model.catTop.length ? `<ul class="rp3CatList">${catRows}</ul>` : `<p class="rp3Empty">이 해에는 지출 기록이 없습니다.</p>`}</section>`;
  // V22.9.89 U-08(V2, 사용자 결정 D-8 = A, Astra 6): 연말정산 칸에는 ‘예상 N원’(사용액 × 15%·30%)을 두지 않는다. 사용액 두 칸과 참고용 안내만 둔다(문구 그대로).
  const savingsLabel = savings >= 0 ? `저축 ${numberWithCommas(savings)}원` : `적자 ${numberWithCommas(Math.abs(savings))}원`;
  const tax = `<section class="k2Card rp3Tax"><div class="k2Head"><h2>연말정산 참고</h2></div><p class="rp3Lead has-won">${rp3ChunksV229151(`${savingsLabel} · 연간 총수입 ${won(income)}`)}</p>`
    + `<div class="rp3Deduct"><div><small>신용카드 사용액</small><b>${won(model.creditSpend)}</b><small>공제율 15%</small></div><div><small>체크·현금·간편결제</small><b>${won(model.deductibleSpend)}</b><small>공제율 30%</small></div></div>`
    + `<p>공제는 총급여의 25%를 넘게 쓴 부분부터 계산돼요. 문턱을 넘은 뒤에는 체크카드·현금영수증 공제율이 더 높아요.</p><p class="k2Note">여기 표시되는 금액과 공제율은 참고용 안내입니다. 실제 소득공제는 국세청 연말정산 간소화 자료와 공제 한도·총급여 기준에 따라 달라집니다.</p></section>`;
  const exportCard = `<section class="k2Card rp3Export"><div class="k2Head"><h2>내보내기</h2></div><div class="actions rp3Actions"><button type="button" class="btn" onclick="window.print()">PDF로 저장 / 인쇄</button><a class="btn light is-quiet" href="${escapeHtml(appHref)}">가계부로 이동</a></div></section>`;
  return { cover, top, tax, exportCard };
}

// V22.9.151(Codex 리포트 8·10): 두 리포트 화면이 함께 싣는 작은 스크립트. 문서에 글자로 실리므로(toString) 바깥 이름을 쓰지 않는다.
// - 인쇄: 접어 둔 반복 지출 후보·비교 기준·월별 표는 본문이라 PDF 에도 남아야 한다. 인쇄 직전에 펴고 끝나면 되돌린다. 카드 목표 폼(조작 요소)과
//   화면 전용 절(.noPrint)은 펴지 않는다. 스크립트가 없는 브라우저는 화면 CSS 의 인쇄 규칙(::details-content)이 같은 일을 한다.
// - 공유 문구: 문구 칸은 접혀 있어도 복사된다(복사는 livingReportCopyMain 이 한다 — 이 스크립트를 그 앞에 실어 누름을 먼저 듣는다). 클립보드 API 가
//   없는 브라우저는 고른 글을 복사하는 옛 길을 쓰는데 그 길은 칸이 보여야 하므로 누를 때 펴 주고, 복사가 막혀 ‘직접 복사’ 안내로 넘어가면
//   그때 칸을 펴서 고른 글이 보이게 한다.
//   V22.9.151(Codex 재검토 25): 옛 길로 복사가 되면(‘복사됨’) 펴기 전 상태로 되돌린다 — 접혀 있던 칸이 복사 뒤에 원문 금액을 보인 채 남았다.
//   펴 둔 채로 두는 것은 사람이 직접 복사해야 할 때(‘직접 복사’ 안내)와 사람이 먼저 펴 둔 때뿐이다.
function reportPageMainV229151() {
  var main = document.querySelector("main.rp3");
  if (!main) return;
  var opened = [];
  window.addEventListener("beforeprint", function () {
    opened = Array.prototype.filter.call(main.querySelectorAll("details"), function (el) { return !el.open && !el.classList.contains("rp3Target") && !el.closest(".noPrint"); });
    opened.forEach(function (el) { el.open = true; });
  });
  window.addEventListener("afterprint", function () { opened.forEach(function (el) { el.open = false; }); opened = []; });
  var button = document.getElementById("copyReport"), text = document.getElementById("reportShare");
  var peek = text && text.closest ? text.closest("details") : null;
  if (!button || !text || !peek) return;
  button.addEventListener("click", function () {
    if (navigator.clipboard && navigator.clipboard.writeText) return;
    var wasOpen = peek.open;
    peek.open = true;
    setTimeout(function () { if (!wasOpen && button.textContent.indexOf("직접 복사") < 0) peek.open = false; }, 0);
  });
  if (typeof MutationObserver !== "function") return;
  new MutationObserver(function () {
    if (peek.open || button.textContent.indexOf("직접 복사") < 0) return;
    peek.open = true; text.focus(); text.select();
  }).observe(button, { childList: true, characterData: true, subtree: true });
}

// @build:exports-start
export { renderAnnualReportPartsV229151, renderLivingReportPartsV229151, reportPageMainV229151 };
// @build:exports-end
