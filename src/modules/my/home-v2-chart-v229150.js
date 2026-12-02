// @build:imports-start
import { approxWon } from "../domain/metric-labels.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.150 홈 흐름 그래프(디자인 시스템 2판 월간 리포트의 ‘날마다 쌓인 지출과 예산을 고르게 쓸 때의 선’ 을 홈 머리 카드로).
// - 선은 SVG(viewBox 1000×100, 폭에 맞춰 늘림 — 선 굵기는 vector-effect 로 그대로), 글자·오늘 점·예산 소진 표시는 그 위의 HTML(%)이다.
//   SVG 안 글자를 쓰지 않는 까닭: 늘어나는 SVG 안의 글자는 찌그러지고, 휴대폰·PC 폭이 달라 글자 크기가 따라 변한다.
// - 금액 글자는 단위를 붙인 꼴(‘160만’·‘754,600원’)만 쓴다 — 금액 가리기(눈 단추)가 단위로 금액을 찾는다.
// - 이 함수는 그리기만 한다. 값은 home-v2-model-v229150.js 의 homeV2PaceModelV229150 이 화면 숫자와 같은 식으로 만든다.

const HOME_V2_CHART_TOP_V229150 = 8; // 위 여백(예산 선 글자 자리) — viewBox 단위

function homeV2Fixed1V229150(value) {
  const n = Math.round(Number(value) * 10) / 10;
  return Number.isFinite(n) ? String(n) : "0";
}

// 같은 기울기로 이어지는 가운데 점은 뺀다(빠진 점은 남은 선에서 y 0.06 안 — 그려지는 모양이 같다). 짚기 값은 data-* 에서 읽는다.
function homeV2TrimPointsV229150(points = []) {
  if (points.length < 3) return points;
  const out = [points[0]];
  let anchor = 0;
  for (let i = 2; i < points.length; i += 1) {
    const a = points[anchor];
    const c = points[i];
    const fits = points.slice(anchor + 1, i).every((b) => Math.abs(a[1] + ((c[1] - a[1]) * (b[0] - a[0])) / ((c[0] - a[0]) || 1) - b[1]) <= 0.06);
    if (!fits) { out.push(points[i - 1]); anchor = i - 1; }
  }
  out.push(points[points.length - 1]);
  return out;
}

// 축·눈금에 쓰는 짧은 금액: 1만 미만은 쉼표 + 원, 1억 미만은 ‘160만’·‘7.5만’, 그 위는 ‘1.2억’(단위가 붙어 금액 가리기가 찾는다).
function homeV2ShortWonV229150(amount = 0) {
  const n = Math.round(Number(amount) || 0);
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs < 10000) return `${sign}${numberWithCommas(abs)}원`;
  if (abs < 100000000) {
    const man = abs / 10000;
    const text = man >= 100 ? String(Math.round(man)) : String(Math.round(man * 10) / 10);
    return `${sign}${text}만`;
  }
  return `${sign}${Math.round(abs / 10000000) / 10}억`;
}

// pace = homeV2PaceModelV229150 의 결과. monthLabel = ‘7월’.
// savedDelta = 방금 저장하고 돌아온 기록이 오늘 누계에 더한 금액(있으면 브라우저가 오늘 점을 그만큼 아래에서 올린다 — 예전 게이지의 data-ab-prev-used).
function renderHomeV2ChartV229150(pace = null, { monthLabel = "", prevLabel = "", savedDelta = 0 } = {}) {
  if (!pace || !pace.days || !Array.isArray(pace.series) || !pace.series.length) return "";
  const days = pace.days;
  const series = pace.series;
  const prev = Array.isArray(pace.prev) ? pace.prev : [];
  const total = Number(pace.total || 0);
  // 이대로면 선은 오늘 점에서 더 나아갈 때만 그린다. 말일에는 길(path)이 오늘 점 하나뿐이라 길이 0 인 선과 범례 ‘이대로면’ 만 남았다(검사 고쳐 쓰기 중 발견).
  const pathAll = Array.isArray(pace.path) ? pace.path : [];
  const path = pathAll.some(([day, value]) => Number(day) > pace.series.length || Math.round(Number(value)) !== Math.round(Number(pace.todayValue))) ? pathAll : [];
  const values = [0, ...series, ...prev, ...path.map((p) => p[1]), total];
  const vMax = Math.max(1, ...values);
  const vMin = Math.min(0, ...values);
  const span = (vMax - vMin) * 1.06 || 1;
  const x = (day) => Math.round((day / days) * 1000);
  const y = (value) => 100 - ((value - vMin) / span) * (100 - HOME_V2_CHART_TOP_V229150);
  const pct = (value, of) => `${Math.max(0, Math.min(100, Math.round((value / of) * 1000) / 10))}%`;
  const f = homeV2Fixed1V229150;
  const pts = (list) => homeV2TrimPointsV229150(list).map(([px, py]) => `${px},${f(py)}`).join(" ");
  const line = `M${pts([[0, y(0)], ...series.map((value, i) => [x(i + 1), y(value)])]).replace(/ /g, "L").replace(/,/g, " ")}`;
  const lastX = x(series.length);
  // 면은 0원 기준선(y(0))에서 닫는다 — 바닥에서 닫으면 옛 음수 지출로 0원 아래가 있는 달에 지출 없던 기간까지 칠했다(V150 Codex 15).
  const area = `${line}L${lastX} ${f(y(0))}Z`;
  const prevPts = prev.length ? pts([[0, y(0)], ...prev.map((value, i) => [x(i + 1), y(value)])]) : "";
  // 이대로면: 오늘 점에서 시작해(반영 대기 고정지출이 있으면 그 값으로 바로 올라간다) 말일까지.
  const projPtsAll = path.length ? pts([[lastX, y(pace.todayValue)], ...path.map(([day, value]) => [x(day), y(value)])]) : "";
  // 선과 범례는 그리는 좌표가 서로 다를 때만 둔다 — 말일에 반영 대기 1,000원처럼 값은 달라도 그림 좌표가 같으면(반올림) 길이 0 인 선이 남았다(적용분 Codex).
  // 그 값의 차이는 읽기용 요약·짚기 값(data-f)에 그대로 남는다.
  const projPts = new Set(projPtsAll.split(" ").filter(Boolean)).size > 1 ? projPtsAll : "";
  const todayDay = series.length;
  const dotLeft = pct(x(todayDay), 1000);
  const dotTop = pct(y(pace.todayValue), 100);
  // 저장하고 돌아온 화면: 오늘 점이 방금 기록만큼 아래(--from)에서 올라온다(움직임 줄이기면 그대로). 그래프 전체 펼침은 하지 않는다.
  const rise = pace.isCurrent && Number(savedDelta) > 0 && Number(savedDelta) <= pace.todayValue - vMin ? `;--from:${pct(y(pace.todayValue - Number(savedDelta)), 100)}` : "";
  const capTop = total ? pct(y(total), 100) : "";
  const evenToday = total ? Math.round((total * todayDay) / days) : 0;
  const runOutAhead = !!(pace.runOutDay && total && pace.isCurrent && pace.runOutDay > series.length);
  const runOut = runOutAhead ? `<i class="hv2RunOut" style="left:${pct(x(pace.runOutDay), 1000)};top:${capTop}"><b>${pace.runOutDay}일</b></i>` : "";
  const todayLabel = pace.isCurrent ? "오늘" : `${days}일`;
  const todayLeftNum = (x(todayDay) / 1000) * 100;
  const axisToday = pace.isCurrent && todayLeftNum > 9 && todayLeftNum < 91 ? `<span class="hv2AxisToday" style="left:${dotLeft}">${todayLabel}</span>` : "";
  const axisEnd = pace.isCurrent && todayLeftNum >= 91 ? `<span class="hv2AxisNow">${todayLabel}</span>` : `<span>${days}일</span>`;
  const axisStart = pace.isCurrent && todayLeftNum <= 9 ? `<span class="hv2AxisNow">${todayLabel}</span>` : "<span>1일</span>";
  // 읽기 프로그램용 한 문장(그래프 전체 = 그림 하나 — 안의 글·점은 그림의 일부라 따로 읽히지 않는다). 스크립트가 짚기를 붙이면 이 문장은 슬라이더의 처음 값 글이 된다.
  const sayParts = [`${monthLabel} 1일부터 ${pace.isCurrent ? "오늘" : `${days}일`}까지 ${total && pace.basis === "category" ? "예산을 정한 분류에 " : ""}${pace.todayValue < 0 ? `돌아온 돈 ${numberWithCommas(-pace.todayValue)}원` : `쓴 돈 ${numberWithCommas(pace.todayValue)}원`}`];
  if (total) sayParts.push(`예산 ${numberWithCommas(total)}원을 고르게 쓰면 ${pace.isCurrent ? "오늘까지" : "말일까지"} ${numberWithCommas(pace.isCurrent ? evenToday : total)}원`);
  // 지난달이 이번 달보다 짧으면(3월 31일의 2월) 지난달 선은 말일에서 끝난다 — ‘같은 날’ 이 아니라 ‘말일까지’ 다(V150 Codex 16).
  if (prev.length && pace.isCurrent) sayParts.push(`${prevLabel || "지난달"} ${todayDay > prev.length ? "말일" : "같은 날"}까지 ${(prev[Math.min(prev.length, todayDay) - 1] || 0) < 0 ? `돌아온 돈 ${numberWithCommas(-(prev[Math.min(prev.length, todayDay) - 1] || 0))}원` : `${numberWithCommas(prev[Math.min(prev.length, todayDay) - 1] || 0)}원`}`);
  // 말일 예상이 0원 아래(옛 음수 지출만 남은 달)면 부호를 지우지 않고 ‘돌아온 돈’ 으로 말한다(V150 Codex 5).
  const projEnd = path.length ? Number(path[path.length - 1][1]) : 0;
  if (path.length) sayParts.push(`이대로면 말일까지 ${projEnd < 0 ? `돌아온 돈 ${approxWon(-projEnd)}` : approxWon(projEnd)}${runOutAhead ? `, ${pace.runOutDay}일쯤 예산을 다 써요` : ""}`);
  const say = `${sayParts.join(", ")}.`;
  const legend = [
    `<span class="hv2KeyNow">${escapeHtml(monthLabel || "이번 달")}</span>`,
    total ? `<span class="hv2KeyEven">고르게 쓸 때</span>` : "",
    projPts ? `<span class="hv2KeyProj">이대로면</span>` : "",
    prev.length ? `<span class="hv2KeyPrev">${escapeHtml(prevLabel || "지난달")}</span>` : "",
  ].join("");
  const data = [
    `data-days="${days}"`, `data-today="${todayDay}"`, `data-total="${total}"`, `data-m="${escapeHtml(monthLabel)}"`, `data-pm="${escapeHtml(prevLabel)}"`,
    `data-s="${series.join(",")}"`, prev.length ? `data-p="${prev.join(",")}"` : "", path.length ? `data-f="${path.map((p) => p[1]).join(",")}"` : "",
    vMin ? `data-min="${Math.round(vMin)}"` : "", `data-span="${Math.round(span)}"`,
  ].filter(Boolean).join(" ");
  return `<figure class="hv2Chart${rise ? " is-saved" : ""}${pace.isCurrent ? "" : " is-past"}" ${data}><div class="hv2Plot" role="img" aria-label="${escapeHtml(say)}"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">`
    + `<path class="hv2Area" d="${area}"/>`
    + (total ? `<line class="hv2Cap" x1="0" y1="${f(y(total))}" x2="1000" y2="${f(y(total))}" vector-effect="non-scaling-stroke"/><line class="hv2Even" x1="0" y1="${f(y(0))}" x2="1000" y2="${f(y(total))}" vector-effect="non-scaling-stroke"/>` : "")
    + (prevPts ? `<polyline class="hv2Prev" points="${prevPts}" vector-effect="non-scaling-stroke"/>` : "")
    + (projPts ? `<polyline class="hv2Proj" points="${projPts}" vector-effect="non-scaling-stroke"/>` : "")
    + `<path class="hv2Line" d="${line}" vector-effect="non-scaling-stroke"/></svg>`
    + (total ? `<span class="hv2CapLabel" style="top:${capTop}">예산 ${homeV2ShortWonV229150(total)}</span>` : "")
    + runOut
    + `<i class="hv2Dot" style="left:${dotLeft};top:${dotTop}${rise}"></i></div>`
    + `<div class="hv2Axis" aria-hidden="true">${axisStart}${axisToday}${axisEnd}</div>`
    + `<figcaption class="hv2Keys">${legend}</figcaption></figure>`;
}

// @build:exports-start
export { renderHomeV2ChartV229150 };
// @build:exports-end
