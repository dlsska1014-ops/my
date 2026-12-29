// V22.9.34 감사 수정 검사들이 함께 쓰는 도구. 모든 재현은 메모리 픽스처(validation/qa-fixture.mjs)로
// 하며 네트워크를 쓰지 않는다.
import assert from "node:assert/strict";
import app from "../src/index.js";
import { createV2265QaFixture } from "./qa-fixture.mjs";

export { app };
export const BASE = "https://malhaebook.com";
export const ctx = { waitUntil() {}, passThroughOnException() {} };

// V22.9.134 M-1: 단톡방 답에만 붙는 봇 부르기(‘@말해가계부 ’)와 끝 한 줄을 뗀 글. 앞 판의 검사가 단톡방 답의 내용을 1:1 답과 같은 글로 견줄 때 쓴다
// (어디에 어떻게 붙는지는 validate-v229134-room-hints 가 본다). 원래 글에 봇 부르기가 적힌 답(‘예) @말해가계부 커피 4500원’)을 견줄 때는 기대하는
// 글에도 같이 써서 양쪽을 맞춘다 — 그 말도 떼어진다.
export const ROOM_MENTION_FOOTER = "단톡방에서는 말 앞에 @말해가계부 를 붙여 보내 주세요.";
export function withoutRoomMention(text = "") {
  return String(text).split(`\n\n${ROOM_MENTION_FOOTER}`).join("").split("@말해가계부 ").join("");
}

// V22.9.80 T-37 changes renderMyAnalysisHtml in exactly three places so the budget-usage table keeps readable
// category names at 360px: a comment block, class="budgetTable" on that table, and one CSS rule pair right
// before ${reportUxCss()}. Reversing them keeps the whole-renderer hashes guarding every other byte.
export function beforeDarkBudgetTable(block) {
  const comment = /  \/\/ V22\.9\.80 T-37:[^\n]*\n(?:  \/\/ [^\n]*\n)*/g;
  assert.equal((block.match(comment) || []).length, 1, "T-37 renderer comment must occur exactly once");
  block = block.replace(comment, () => "");
  const reversals = [
    ['<div class="scroll"><table class="budgetTable"><thead>', '<div class="scroll"><table><thead>'],
    [".budgetTable th:first-child,.budgetTable td:first-child{min-width:7.5em;word-break:keep-all;overflow-wrap:break-word}.budgetTable td:not(:first-child){white-space:nowrap}${reportUxCss()}", "${reportUxCss()}"],
  ];
  for (const [current, previous] of reversals) {
    assert.equal(block.split(current).length - 1, 1, "T-37 renderer exception must occur exactly once: " + current);
    block = block.replace(current, () => previous);
  }
  return block;
}

// V22.9.83 (화면 정리 1차) changes renderMyAnalysisHtml in exactly two places: the hero sentence that explained
// the two views is replaced by one line plus the view tabs (renderAnalysisViewTabs), and the "← 한눈에 보기(소비 분석)"
// button leaves the pcBox. Reversing them keeps the whole-renderer hashes guarding every other byte.
export function beforeUiClarityV22983(block) {
  const reversals = [
    [
      " · 예산, 소비 추이, 고정비, 반복지출, 분류별 지출을 한 달 단위로 모아 봅니다.</p>${renderAnalysisViewTabs(\"report\", qs)}<p class=\"muted\">",
      " · 깊게 보는 분석 화면입니다. <b>종합 리포트는 이번 달 전체를 고정해 보는 화면</b>이고, <b>소비 분석은 필터로 좁혀 보는 화면</b>입니다. 여기서는 예산, 소비 추이, 고정비, 반복지출, 분류별 지출을 한 화면에서 봅니다.</p><p class=\"muted\">",
    ],
    [
      "<div class=\"pcBox\"><a class=\"btn secondary\" href=\"/budgets?${qs}\">예산 설정</a>",
      "<div class=\"pcBox\"><a class=\"btn\" href=\"/my/analysis?${qs}#reportCockpitTitle\">← 한눈에 보기(소비 분석)</a><a class=\"btn secondary\" href=\"/budgets?${qs}\">예산 설정</a>",
    ],
  ];
  for (const [current, previous] of reversals) {
    assert.equal(block.split(current).length - 1, 1, "V22.9.83 renderer exception must occur exactly once: " + current);
    block = block.replace(current, () => previous);
  }
  return block;
}

// V22.9.89 (Codex Astra 리포트, 사용자 2026-10-29 "확인해서 반영이나 수정해야하는 사항 있으면 진행하고") changes renderMyAnalysisHtml in
// exactly three places — numbers and names only, no layout (V2 §8 R3: 소비 분석은 D-5 전 보호 화면이라 배치·탭·필터는 그대로다):
// Astra 4 (Z-4) 무지출일 is "-" when nothing was written by hand (noSpendDays null), Astra 3 (Z-3) the 월말 예상 지출 label says
// "정기 항목 빼고 계산" when the recurring rules could not be read, and Astra 7 (Z-7) the improvement tip uses the "정리할 기록" name.
// Reversing them keeps the whole-renderer hashes guarding every other byte.
export function beforeNumbersTrustV22989(block) {
  const reversals = [
    [
      '<b>${analysis.basisDays === 0 || analysis.noSpendDays == null ? "-" : `${numberWithCommas(analysis.noSpendDays)}일`}</b>',
      '<b>${analysis.basisDays === 0 ? "-" : `${numberWithCommas(analysis.noSpendDays || 0)}일`}</b>',
    ],
    [
      '<span class="muted">월말 예상 지출${analysis.spendingOutlook?.partial && analysis.burnForecast != null ? " · 정기 항목 빼고 계산" : ""}</span>',
      '<span class="muted">월말 예상 지출</span>',
    ],
    [
      '<div><b>정리할 기록 줄이기</b><br/><span class="muted">분류나 결제수단이 비어 있는 기록이 많으면 분석이 부정확해져요. 키워드 설정을 보강하세요.</span></div>',
      '<div><b>분류 누락 정리</b><br/><span class="muted">분류·결제수단 누락이 많으면 분석 정확도가 떨어지므로 키워드 설정을 보강하세요.</span></div>',
    ],
  ];
  for (const [current, previous] of reversals) {
    assert.equal(block.split(current).length - 1, 1, "V22.9.89 renderer exception must occur exactly once: " + current);
    block = block.replace(current, () => previous);
  }
  return block;
}

// V22.9.184 (사용자 2026-12-23 시안 승인 — 소비 분석 ‘월급날 기준’ 보기) changes insightClientMain (V2 §8 R3 보호 화면) in exactly nine places. All of them run only when the
// server sends DATA.cycle; without it the client is the previous one: the CYCLE/DATA_END/cycleRange lines, the presets (two names·ranges, two calendar ends), one setPreset call before
// readUrl, cyclePrevWindow, its use and its hold in observedPeriod, two reasons and two ‘기준 월’ sentences (the budget card hides because the server sends no total). Reversing them keeps the whole-client hashes
// (validate-ux-principles·validate-ads-gate-v22940·validate-polish-v22940 through beforePrelaunchP1V229116) guarding every other byte.
export function beforePaydayViewV229184(block) {
  const reversals = [
    [
      String.raw`  // V22.9.184 월급날 기준 보기: 서버가 cycle(기간 첫날들 starts 와 보고 있는 자리 at)을 넘긴 때만 아래 조각들이 돈다. 없으면 1일 기준 — 예전과 똑같이 돈다.
  var CYCLE = DATA.cycle || null;
  if (CYCLE) DATA_END = DATA.end;
  function cycleRange(at) { return [CYCLE.starts[at], addDays(CYCLE.starts[at + 1], -1)]; }
`,
      "",
    ],
    [
      String.raw`  if (CYCLE) {
    PRESETS[0] = { id: "month", label: CYCLE.live ? "이번 기간" : "이 기간", range: function () { return cycleRange(CYCLE.at); } };
    PRESETS[1] = { id: "prevMonth", label: CYCLE.live ? "지난 기간" : "앞 기간", range: function () { return cycleRange(CYCLE.at - 1); } };
    PRESETS[5].range = function () { return [addMonthsYm(MONTH, -5) + "-01", monthEnd(MONTH)]; };
    PRESETS[6].range = function () { return [DATA_START, monthEnd(MONTH)]; };
  }
`,
      "",
    ],
    [
      String.raw`  if (CYCLE) setPreset("month");
`,
      "",
    ],
    [
      String.raw`  // V22.9.184: 보는 범위가 한 월급 기간이면 앞 기간과 견준다. 진행 중이면 앞 기간의 ‘지난달 같은 날짜’ 까지다(domain/payday-cycle-v229184.js paydayCompareWindowV229184 와 같은 규칙).
  // hold = 위 요약과 똑같이 견주지 않는 까닭: 지난달 같은 날짜가 앞 기간의 첫날보다 앞이거나(막 시작한 기간), 가계부를 앞 기간의 첫날보다 뒤에 시작했다.
  function cyclePrevWindow() {
    var at = CYCLE ? CYCLE.starts.indexOf(state.start) : -1;
    if (at < 1 || at > CYCLE.starts.length - 2 || state.end !== cycleRange(at)[1]) return null;
    var before = cycleRange(at - 1), stop = before[1], hold = "";
    if (state.start <= TODAY && TODAY <= state.end) {
      var pm = addMonthsYm(ymOf(TODAY), -1), same = pm + TODAY.slice(7);
      if (same > monthEnd(pm)) same = monthEnd(pm);
      if (same < before[0]) { same = before[0]; hold = "cycle-early"; }
      if (same < stop) stop = same;
    }
    if (CYCLE.since > before[0]) hold = "cycle-since";
    return { start: before[0], end: stop, span: dayDiff(before[0], stop) + 1, label: CYCLE.live && at === CYCLE.at ? "지난 기간" : "앞 기간", hold: hold };
  }
`,
      "",
    ],
    [
      String.raw`unreceived: "조회 범위 밖의 자료입니다. " + (CYCLE ? "월급 기간" : "기준 월") + "을 바꿔 주세요.",`,
      String.raw`unreceived: "조회 범위 밖의 자료입니다. 기준 월을 바꿔 주세요.",`,
    ],
    [
      String.raw`      "cycle-early": "기간이 막 시작해 앞 기간과 견줄 날이 아직 없습니다.",
      "cycle-since": "앞 기간이 시작된 뒤에 쓰기 시작한 가계부라 비교를 보류합니다.",
`,
      "",
    ],
    [
      String.raw`var pw = cyclePrevWindow() || prevWindow();`,
      String.raw`var pw = prevWindow();`,
    ],
    [
      String.raw`"before" : pw.hold || insightPeriodCoverage({ start: pw.start,`,
      String.raw`"before" : insightPeriodCoverage({ start: pw.start,`,
    ],
    [
      String.raw`var message = "선택 기간의 자료를 수신하지 못했습니다. " + (CYCLE ? "월급 기간" : "기준 월") + "을 바꾸거나 조회 기간을 다시 선택해 주세요.";`,
      String.raw`var message = "선택 기간의 자료를 수신하지 못했습니다. 기준 월을 바꾸거나 조회 기간을 다시 선택해 주세요.";`,
    ],
  ];
  for (const [current, previous] of reversals) {
    assert.equal(block.split(current).length - 1, 1, "V22.9.184 analysis client exception must occur exactly once: " + current.slice(0, 80));
    block = block.replace(current, () => previous);
  }
  return block;
}

// V22.9.116 (사용자 2026-11-10 "결함 개선 진행하자" — 출시 전 P1 ‘무지출일 리포트 ≠ 분석’, docs/codex/FOLLOWUP_FINDINGS_V22_9_116.md P-2·P-3)
// changes insightClientMain (소비 분석 클라이언트, V2 §8 R3 보호 화면) in exactly three places — the no-spend chip's number only, no layout:
// MARKS·STARTED are read from the payload after ROWS.sort, the chip calls noSpendDaysIn (same rule as 생활비 리포트·종합 리포트)
// and hides under row filters, and two helper functions follow renderInsights. Reversing them keeps the whole-client hashes
// (validate-ux-principles·validate-ads-gate-v22940·validate-polish-v22940) guarding every other byte.
export function beforePrelaunchP1V229116(block) {
  block = beforePaydayViewV229184(block);
  const reversals = [
    [
      String.raw`  // V22.9.116: 무지출일(noSpendDaysIn)의 ‘기록이 있는가’·‘가장 이른 기록’ 은 금액과 상관없이 받은 기록 전부로 본다(생활비 리포트와 같다).
  // 8번째 칸 1 = 정기 자동 기록. STARTED = 가계부를 만든 날(KST, 모르면 빈 값 — 그때는 기간 첫날부터 센다).
  var MARKS = (DATA.rows || []).map(function (a) { return { date: String(a[0] || ""), auto: a[7] === 1 }; })
    .filter(function (r) { return /^\d{4}-\d{2}-\d{2}$/.test(r.date); });
  var STARTED = /^\d{4}-\d{2}-\d{2}$/.test(String(DATA.started || "")) ? String(DATA.started) : "";
`,
      "",
    ],
    [
      String.raw`    // V22.9.116 (V110 #8): 무지출일은 생활비 리포트·종합 리포트와 같은 셈이다(noSpendDaysIn). 분류·결제수단·사람·금액·검색으로 좁힌 화면에서는
    // ‘그 조건의 지출이 없던 날’ 이 되어 무지출일과 뜻이 다르므로 이 칩을 보이지 않는다.
    if (state.type !== "income" && model.observed.status === "complete" && span <= 62 && !rowFilterActive()) {
      var endCount = state.end > TODAY ? TODAY : state.end;
      var noSpend = noSpendDaysIn(state.start, endCount);
      if (noSpend && noSpend.days > 0) box.appendChild(el("span", "iChip", "무지출 " + noSpend.days + "일 (" + noSpend.from + " ~ " + endCount + ")"));
    }
`,
      String.raw`    if (state.type !== "income" && model.observed.status === "complete" && span <= 62) {
      var endCount = state.end > TODAY ? TODAY : state.end;
      if (endCount >= state.start) {
        var days = dayDiff(state.start, endCount) + 1;
        var noSpend = days - Object.keys(byDay).filter(function (d2) { return d2 <= endCount; }).length;
        if (noSpend > 0) box.appendChild(el("span", "iChip", "무지출 " + noSpend + "일 (" + state.start + " ~ " + endCount + ")"));
      }
    }
`,
    ],
    [
      String.raw`  function rowFilterActive() {
    return !!(state.cats.length || state.pays.length || state.whos.length || state.min != null || state.max != null || state.q);
  }
  // V22.9.116 (V110 #8): 무지출일 = 기록을 시작한 날부터 그 기간 끝(오늘을 넘지 않음)까지 지출 기록 없이 지난 날. 시작한 날은 가계부를 만든 날이고,
  // 그 기간에 그보다 앞선 기록이 있으면 그 날이다. 그 기간에 직접 적은 기록(정기 자동 기록 제외)이 하나도 없으면 세지 않는다(null).
  // 생활비 리포트(buildLivingReport)·종합 리포트(noSpendDaysFrom)와 같은 규칙이다. 예전에는 기간 첫날부터 세어 11월 6일에 만든 가계부가
  // 같은 11월을 리포트 1일·소비 분석 5일로 달리 보였고, 정기 자동 기록만 있는 달도 무지출로 셌다.
  function noSpendDaysIn(start, end) {
    if (!(end >= start)) return null;
    var own = false, first = "";
    MARKS.forEach(function (r) {
      if (r.date < start || r.date > end) return;
      if (!r.auto) own = true;
      if (!first || r.date < first) first = r.date;
    });
    if (!own) return null;
    var startDay = STARTED && first && first < STARTED ? first : STARTED;
    var from = startDay && startDay > start ? startDay : start;
    if (from > end) return { days: 0, from: from };
    var spent = Object.create(null);
    ROWS.forEach(function (r) { if (!r.income && r.date >= from && r.date <= end) spent[r.date] = 1; });
    return { days: dayDiff(from, end) + 1 - Object.keys(spent).length, from: from };
  }
`,
      "",
    ],
  ];
  for (const [current, previous] of reversals) {
    assert.equal(block.split(current).length - 1, 1, "V22.9.116 analysis client exception must occur exactly once: " + current.slice(0, 80));
    block = block.replace(current, () => previous);
  }
  return block;
}

// V22.9.119 (사용자 2026-11-12 전체 점검 개선 승인 — 리포트·분석 숫자와 문장 맞추기 N-1·N-2·N-4·N-9·N-13) changes renderMyAnalysisHtml
// (종합 리포트, V2 §8 R3 보호 화면) in exactly seven places — sentences and expressions only, no layout (칸·순서·탭·필터·차트 그대로):
// one local declaration (reportText = reportSectionText(...)), the two basis captions after the 총 지출·총 수입 deltas (N-1, 미리 적은 금액이 있을 때만),
// the donut title/summary month name (N-13), the category-change section title/description/table call (N-2·N-9·N-13), the anomaly call options
// (N-9·N-13) and the ‘고정비 점검’ tip renamed to match the ‘주거·통신·보험·구독’ cells (N-4). Reversing them keeps the whole-renderer hashes
// (validate-ux-principles·validate-ads-gate-v22940·validate-polish-v22940·validate-d3-refund-guidance-v22958) guarding every other byte.
export function beforeReportNumbersV229119(block) {
  const reversals = [
    ["  const reportText = reportSectionText(ext, fair, month, analysis);\n", ""],
    ["${reportText.expenseBasis}", ""],
    ["${reportText.incomeBasis}", ""],
    [
      "<summary>${escapeHtml(reportText.monthLabel)} 지출 구성 (도넛 차트)</summary><div><h2>${escapeHtml(reportText.monthLabel)} 지출 구성</h2>",
      "<summary>이번 달 지출 구성 (도넛 차트)</summary><div><h2>이번 달 지출 구성</h2>",
    ],
    [
      "<summary>${escapeHtml(reportText.compareTitle)}</summary><div><h2>${escapeHtml(reportText.compareTitle)}</h2><p class=\"muted\">${escapeHtml(reportText.compareDesc)}</p>${renderCategoryCompareTable(reportText.compareItems, true, reportText.compareLabels)}",
      "<summary>전월 대비 분류 변화 TOP</summary><div><h2>전월 대비 분류 변화 TOP</h2><p class=\"muted\">지난달보다 크게 늘거나 줄어든 분류입니다.</p>${renderCategoryCompareTable(ext.categoryCompare, true)}",
    ],
    ["${renderAnomalyList(anomalies, reportText.anomaly)}", "${renderAnomalyList(anomalies)}"],
    ["<div><b>주거·통신·보험·구독 점검</b><br/>", "<div><b>고정비 점검</b><br/>"],
  ];
  for (const [current, previous] of reversals) {
    assert.equal(block.split(current).length - 1, 1, "V22.9.119 renderer exception must occur exactly once: " + current.slice(0, 80));
    block = block.replace(current, () => previous);
  }
  return block;
}

// V22.9.54 changes only these two money expressions in renderMyAnalysisHtml.
// Reversing them lets existing whole-renderer hashes keep guarding all other
// bytes. Actual future-month output is covered by validate-bot-observation.
export function beforeBotObservationRenderer(block) {
  block = beforeDarkBudgetTable(beforeUiClarityV22983(beforeNumbersTrustV22989(beforeReportNumbersV229119(block))));
  // V22.9.58 authorizes exactly two comparison spans and one local declaration.
  const reversals = [
    [
        "  const comparisonDisplay = fairMoMDisplay(fair);\n",
        ""
    ],
    [
        "<span class=\"${comparisonDisplay.expense.cls}\">${escapeHtml(comparisonDisplay.expense.text)}</span>",
        "<span class=\"${deltaClass(fair.expense)}\">${escapeHtml(fair.label)} ${formatSignedPercent(fair.expense)}</span>"
    ],
    [
        "<span class=\"${comparisonDisplay.income.cls}\">${escapeHtml(comparisonDisplay.income.text)}</span>",
        "<span class=\"${fair.income > 0 ? \"deltaDown\" : fair.income < 0 ? \"deltaUp\" : \"deltaFlat\"}\">${escapeHtml(fair.label)} ${formatSignedPercent(fair.income)}</span>"
    ],
    // V22.9.80 T-21: 분석 보고서(?view=report) 내비가 구성원에게 ‘관리자 전용’ 표시를 붙이도록 역할(role)을 넘기는 한 조각. 렌더러의 나머지 바이트는 그대로다.
    [
        "showSidebarDashboard: true, role: String(selected.role || \"\"), sidebarRows: rows,",
        "showSidebarDashboard: true, sidebarRows: rows,"
    ]
];
  for (const [current, previous] of reversals) {
    assert.equal(block.split(current).length - 1, 1, "D-3 renderer exception must occur exactly once: " + current);
    block = block.replace(current, previous);
  }
  return block
    .replace('${renderObservedMoney(analysis, analysis.avgExpense)}', '${numberWithCommas(analysis.avgExpense || 0)}원')
    .replace('${renderObservedMoney(analysis, analysis.burnForecast)}', '${numberWithCommas(analysis.burnForecast || 0)}원');
}

export function counter(label) {
  let checks = 0;
  return {
    ok(value, message) { assert.ok(value, message); checks += 1; },
    eq(actual, expected, message) { assert.equal(actual, expected, message); checks += 1; },
    deepEq(actual, expected, message) { assert.deepEqual(actual, expected, message); checks += 1; },
    done() { console.log(`${label} (${checks} checks)`); return checks; },
  };
}

export async function fixture(task, options = {}) {
  const fx = await createV2265QaFixture(options);
  fx.env.SKILL_RATE_LIMIT = 10000;
  const fixtureFetch = globalThis.fetch;
  try {
    return await task(fx);
  } finally {
    globalThis.fetch = fixtureFetch;
    fx.restore();
  }
}

// 픽스처 fetch 앞에 끼워 특정 요청만 실패시킨다. handler 가 Response 를 돌려주면 그 응답을 쓴다.
// forward() 는 원래 요청을 보낸다(저장은 되고 응답만 잃는 상황을 만들 때 쓴다).
export function intercept(handler) {
  const previous = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const method = String(init.method || (typeof input === "object" && input.method) || "GET").toUpperCase();
    const injected = await handler({ url, method, init, forward: () => previous(input, init) });
    if (injected) return injected;
    return previous(input, init);
  };
  return () => { globalThis.fetch = previous; };
}

export const failure = (status = 503, message = "simulated failure") => new Response(JSON.stringify({ code: "QA", message }), { status, headers: { "content-type": "application/json" } });

// V22.9.137 U-13: 홈 구성을 저장하지 않은 사람의 홈은 리포트 카드 넷이 꺼진 것이 기본이다. 옛 검사가 지키던 리포트 카드 내용은 ‘홈 구성’ 에서
// 네 장을 켠 채 저장한 사람으로 본다(픽스처 옵션 homeReports: true 와 같은 줄 — 이미 만든 픽스처에 더할 때 쓴다).
export function showHomeReports(fx, { householdId = "house-home", users = ["user-bin", "user-wifi"] } = {}) {
  for (const user of users) {
    const key = `home-layout:v1:${householdId}:${user}`;
    fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== key);
    fx.db.accountbook_settings.push({ id: `setting-home-layout-${householdId}-${user}`, key, value: JSON.stringify({ reports: { order: ["where", "pace", "budget", "reserve"], hidden: [] } }), created_at: "2026-07-01T00:00:00.000Z" });
  }
  return fx;
}

// V22.9.137 U-13: 홈의 ‘이번 달 요약’ 카드. 리포트 카드를 켠 홈에도 그 위에 있어 같은 이름의 칸(‘앞으로 나갈 돈’ 등)이 두 번 나온다 —
// 리포트 카드를 보는 검사는 withoutHomeSummary 로 요약을 떼고 보고, 요약 칸은 homeSummaryCell 로 따로 본다.
export const homeSummaryOf = (html) => (String(html || "").match(/<section class="homeSummary"[\s\S]*?<\/section>/) || [""])[0];
export const withoutHomeSummary = (html) => String(html || "").replace(/<section class="homeSummary"[\s\S]*?<\/section>/, "");
// V22.9.173: 정산 화면(/settlement-summary)이 더한 세 조각 — ‘정산 상태’ 카드·완료 칸으로 가는 이동 표식·완료 칸의 안내 한 줄 — 을 걷은 본문.
// 앞 판들이 적어 둔 그 화면의 기대값(바이트·해시)은 이 조각만 걷으면 그대로여야 한다(계산·문장·폼은 표시가 없는 달에서 바뀌지 않았다).
// V22.9.192: ‘공유 문구’ 맨 끝에 붙은 한 줄(말해가계부 · malhaebook.com — 복사 단추 바로 앞의 그 자리에서만)도 함께 걷는다. 붙는지는 validate-v229192-room-door 가 본다.
export const withoutSettledPartsV229173 = (html) => String(html || "")
  .replace(/<section class="card" id="settledStatus">[\s\S]*?<\/section>/, "")
  .replace('<span id="settlementComplete" style="scroll-margin-top:84px"></span>', "")
  .replace('<br/><br/>말해가계부 · malhaebook.com</div><p><button type="button" id="copySettlement">', '</div><p><button type="button" id="copySettlement">')
  .replace(/<p class="muted">저장하면 위 계산에 든 [\d,]+건에 ‘정산 완료’ 표시가 달려 다음 정산부터 빠져요\.<\/p>/, "");
// V22.9.173: 카카오톡 ‘정산’ 답에 더한 것은 ‘<달> 정산 완료’ 단추 하나다(표시가 하나도 없는 달의 글은 그대로). 부른 쪽이 정한 그 단추(word — 이름과 보내는 글이 모두 같고
// 딱 하나여야 한다)를 떼어 앞 판의 답 모양으로 되돌린 JSON 글. 단톡방은 단추가 붙으면 글 말풍선이 카드가 되므로 그 카드도 글 말풍선으로 되돌린다.
// 정산 답이 아닌 답에는 쓰지 않는다 — 거기에 이 단추가 붙었다면 앞 판의 값과 달라져야 한다.
export function withoutSettleButtonV229173(json, word) {
  const data = JSON.parse(json), template = data?.template || {};
  const settle = (button) => button?.messageText === word && button?.label === word && button?.action === "message";
  let removed = 0;
  const keep = (buttons) => buttons.filter((button) => !settle(button) || !(removed += 1));
  if (Array.isArray(template.quickReplies)) {
    const rest = keep(template.quickReplies);
    if (rest.length) template.quickReplies = rest; else delete template.quickReplies;
  }
  template.outputs = (template.outputs || []).map((output) => {
    if (!output.textCard?.buttons?.some(settle)) return output;
    const buttons = keep(output.textCard.buttons);
    return buttons.length || output.textCard.title ? { textCard: { ...output.textCard, buttons } } : { simpleText: { text: output.textCard.description } };
  });
  if (removed !== 1) throw new Error(`‘${word}’ 단추가 ${removed}개다(하나여야 한다)`);
  return JSON.stringify(data);
}
// V22.9.176: 단톡방 답에 더한 것은 ‘다른 방에서도 쓰기’ 단추(카카오 그룹 챗봇의 기본 단추 — action "invite") 하나다. 그 단추(이름·action 이 그것이고 다른 키가 없으며 딱 하나여야
// 한다)를 떼어 앞 판의 답 모양으로 되돌린 JSON 글. 이 단추가 붙어야 하는 답(둘 이상이 나누는 방의 정산 답 등)에만 쓴다 — 단추가 없거나 둘 이상이면 던진다.
// Codex 처음 검토(검사 P2-5): 그 단추가 놓일 수 있는 카드 모양만 받는다 — 모양이 다르면 떼지 않고 던진다(예전에는 그 단추뿐인 카드를 통째로 지워, 잘못 붙은 제목·덧붙은 키도 함께 사라졌다).
//  (가) 다른 단추 뒤의 마지막 단추: 그 단추만 뗀다. 카드의 글·제목·그 밖의 키는 그대로 남는다(앞 판의 카드와 견줄 때 달라진 것이 드러난다).
//  (나) 그 단추뿐인 카드 — 두 꼴만: 글과 단추만 있는 카드(제목 없음)는 앞 판의 글 말풍선으로 되돌리고, 답 맨 끝에 따로 붙은 제목 카드(글 없음, 제목은 정해진 글)는 앞 판에 없던 것이라 없앤다.
// Codex 재검토(검사 지적 ④): 출력 하나는 말풍선 하나다 — 한 출력에 키가 둘 이상이거나(글 말풍선과 카드가 함께 · 덧붙은 키) 없으면 떼지 않고 던진다(카드 안만 보면 그런 답이 앞 판의 모양으로 보인다).
export const INVITE_ONLY_CARD_TITLE_V229176 = "다른 모임 방에서도 쓸 수 있어요";
export function withoutInviteButtonV229176(json) {
  const data = JSON.parse(json), template = data?.template || {};
  const invite = (button) => button?.action === "invite" && button?.label === "다른 방에서도 쓰기" && Object.keys(button).length === 2;
  if (JSON.stringify(template.quickReplies || []).includes('"invite"')) throw new Error("‘다른 방에서도 쓰기’ 가 바로가기에 남아 있다(단톡방 카드 단추여야 한다)");
  const keysOf = (card) => Object.keys(card).sort().join(",");
  let removed = 0;
  template.outputs = (template.outputs || []).flatMap((output, index, all) => {
    if (!output || typeof output !== "object" || Object.keys(output).length !== 1) throw new Error(`출력 하나의 모양이 다르다(말풍선 하나여야 한다): ${JSON.stringify(output).slice(0, 200)}`);
    const card = output.textCard;
    const found = (card?.buttons || []).filter(invite).length;
    if (!found) return [output];
    removed += found;
    if (found !== 1 || !invite(card.buttons.at(-1))) throw new Error("‘다른 방에서도 쓰기’ 는 그 카드의 마지막 단추 하나여야 한다");
    const buttons = card.buttons.slice(0, -1);
    if (buttons.length) return [{ textCard: { ...card, buttons } }];
    if (keysOf(card) === "buttonLayout,buttons,description" && card.buttonLayout === "vertical" && typeof card.description === "string" && card.description) return [{ simpleText: { text: card.description } }];
    if (keysOf(card) === "buttonLayout,buttons,title" && card.buttonLayout === "vertical" && card.title === INVITE_ONLY_CARD_TITLE_V229176 && index > 0 && index === all.length - 1) return [];
    throw new Error(`‘다른 방에서도 쓰기’ 만 있는 카드의 모양이 다르다(글과 단추만 있는 카드이거나 답 맨 끝의 ‘${INVITE_ONLY_CARD_TITLE_V229176}’ 카드여야 한다): ${JSON.stringify(card).slice(0, 200)}`);
  });
  if (removed !== 1) throw new Error(`‘다른 방에서도 쓰기’ 단추가 ${removed}개다(하나여야 한다)`);
  return JSON.stringify(data);
}
// V22.9.177: 1:1 답에서 [단톡방에 초대하기] 카드(카카오 공식 챗봇 초대하기 링크를 여는 주소 단추 하나만 단 카드)를 떼어, 운영 변수 KAKAO_INVITE_BUTTON_DISABLED 로 끈 답과 견주게 한다.
// 부르는 곳이 어느 카드인지 표식(referer)으로 알려 준다 — chattogether: ‘함께쓰기’ 카드 뒤, chatsettle: 나누는 사람이 한 명뿐인 정산 답 뒤. 그 카드의 글·모양·주소가 정확히 그 카드의
// 것이어야 하고(글자·키·단추 하나·주소 문자열), 답 전체에서 그 주소 글자는 그 단추 한 곳뿐이어야 한다(바로가기·글·다른 단추에 없다 — JSON 을 푼 뒤에 센다). 하나라도 다르면
// 떼지 않고 던진다(Codex 처음 검토 검사 P2-2). 답의 꼴도 표식마다 하나다(Codex 재검토 검사 P2-2·P3-1):
//   chattogether = [‘함께쓰기’ 설명서 카드(제목·글·말 단추 1~4개 — 앞 판 꼴), 초대 카드]
//   chatsettle   = [정산 글 말풍선, 초대 카드] 또는 그 뒤에 1:1 주소 변환이 정산 글 속 서비스 주소를 옮겨 단 ‘바로 열기’ 카드(우리 주소를 여는 단추 1~3개) 하나
// 말풍선마다 키는 하나, 단추 이름은 1~14자 글이다. 떼고 나면 그 주소 글자가 남지 않는다.
const INVITE_LINK_LABEL_V229177 = "단톡방에 초대하기";
const INVITE_LINK_CARDS_V229177 = Object.freeze({
  chattogether: "같이 쓰는 단톡방에 말해가계부가 없으면 아래 단추로 초대해 보세요.",
  chatsettle: "함께 쓴 돈은 같은 가계부에 기록하면 정산할 수 있어요. 같이 쓰는 단톡방에 말해가계부가 없으면 아래 단추로 초대해 보세요.",
});
export function withoutInviteLinkV229177(json, referer) {
  if (typeof referer !== "string" || !Object.hasOwn(INVITE_LINK_CARDS_V229177, referer)) throw new Error(`어느 카드인지(표식) 모른다: ${String(referer)}`);
  const data = JSON.parse(String(json)), template = data?.template;
  if (!template || typeof template !== "object" || Array.isArray(template)) throw new Error("답에 template 이 없다");
  const count = JSON.stringify(data).split("chatbot/invite").length - 1; // 푼 뒤에 센다: ‘chatbot\/invite’ 처럼 빗금을 이스케이프한 꼴도 같은 글자다
  if (count !== 1) throw new Error(`초대 주소 글자가 답에 ${count}번 있다(그 단추 한 곳이어야 한다)`);
  const outputs = Array.isArray(template.outputs) ? template.outputs : [];
  const keysOf = (value) => (value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value).sort().join(",") : "");
  const isText = (value) => typeof value === "string" && value.trim().length > 0;
  const isLabel = (value) => isText(value) && [...value].length <= 14;
  const url = `https://pf.kakao.com/_WpNXX/chatbot/invite?referer=${referer}`;
  const isInviteCard = (output) => {
    const card = output?.textCard, button = Array.isArray(card?.buttons) && card.buttons.length === 1 ? card.buttons[0] : null;
    return keysOf(output) === "textCard" && keysOf(card) === "buttonLayout,buttons,description" && card.buttonLayout === "vertical"
      && card.description === INVITE_LINK_CARDS_V229177[referer] && keysOf(button) === "action,label,webLinkUrl" && button.action === "webLink"
      && button.label === INVITE_LINK_LABEL_V229177 && typeof button.webLinkUrl === "string" && button.webLinkUrl === url;
  };
  const isOpenCard = (output) => {
    const card = output?.textCard;
    return keysOf(output) === "textCard" && keysOf(card) === "buttonLayout,buttons,title" && card.title === "바로 열기" && card.buttonLayout === "vertical"
      && Array.isArray(card.buttons) && card.buttons.length >= 1 && card.buttons.length <= 3
      && card.buttons.every((button) => keysOf(button) === "action,label,webLinkUrl" && button.action === "webLink" && isLabel(button.label) && typeof button.webLinkUrl === "string" && button.webLinkUrl.startsWith(`${BASE}/`));
  };
  const isManualCard = (output) => {
    const card = output?.textCard;
    return keysOf(output) === "textCard" && keysOf(card) === "buttonLayout,buttons,description,title" && card.buttonLayout === "vertical" && isText(card.title) && isText(card.description)
      && Array.isArray(card.buttons) && card.buttons.length >= 1 && card.buttons.length <= 4
      && card.buttons.every((button) => keysOf(button) === "action,label,messageText" && button.action === "message" && isLabel(button.label) && isText(button.messageText));
  };
  const isTextBubble = (output) => keysOf(output) === "simpleText" && keysOf(output.simpleText) === "text" && isText(output.simpleText.text);
  const together = referer === "chattogether";
  if (!(outputs.length >= 2 && isInviteCard(outputs[1]))) throw new Error(`정해진 꼴의 [단톡방에 초대하기] 카드(${referer})가 답의 둘째 말풍선에 없다`);
  if (!(together ? isManualCard(outputs[0]) : isTextBubble(outputs[0]))) throw new Error(together ? "초대 카드 앞이 ‘함께쓰기’ 설명서 카드(제목·글·말 단추 1~4개)가 아니다" : "초대 카드 앞이 정산 글 말풍선 하나가 아니다");
  const after = outputs.slice(2);
  if (!(after.length === 0 || (!together && after.length === 1 && isOpenCard(after[0])))) throw new Error(together ? "‘함께쓰기’ 뒤 초대 카드 뒤에는 아무것도 없어야 한다" : "정산 답의 초대 카드 뒤에는 ‘바로 열기’ 카드 하나만 올 수 있다");
  template.outputs = [outputs[0], ...after];
  const result = JSON.stringify(data);
  if (result.includes("chatbot/invite")) throw new Error("떼고 난 답에 초대 주소 글자가 남는다");
  return result;
}
// 요약 카드 한 칸의 값(‘지출’·‘돌아온 돈’·‘수입’·‘앞으로 나갈 돈’): 금액은 ‘650,000원’, 못 읽은 값은 ‘확인 불가’, 그 칸이 없으면 "".
export function homeSummaryCell(html, label) {
  const match = homeSummaryOf(html).match(new RegExp(`<div><dt>${label}</dt><dd>([\\s\\S]*?)</dd></div>`));
  return match ? match[1].replace(/<[^>]+>/g, "") : "";
}

export async function withClock(ymd, task) {
  const previous = globalThis.__AB_QA_FIXED_NOW_MS;
  globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${ymd}T12:00:00+09:00`);
  try { return await task(); } finally { globalThis.__AB_QA_FIXED_NOW_MS = previous; }
}

export async function page(fx, path, { cookie = fx.cookie, headers = {} } = {}) {
  const response = await app.fetch(new Request(`${BASE}${path}`, { headers: { ...(cookie ? { cookie } : {}), accept: "text/html", ...headers } }), fx.env, ctx);
  return { status: response.status, location: response.headers.get("location") || "", setCookie: response.headers.get("set-cookie") || "", html: await response.text() };
}

export async function post(fx, path, values, { cookie = fx.cookie, accept = "text/html" } = {}) {
  const body = values instanceof URLSearchParams ? values : new URLSearchParams(values);
  const response = await app.fetch(new Request(`${BASE}${path}`, {
    method: "POST",
    headers: { ...(cookie ? { cookie } : {}), "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept },
    body: body.toString(),
  }), fx.env, ctx);
  const location = response.headers.get("location") || "";
  return { status: response.status, location, decoded: decodeURIComponent(location), setCookie: response.headers.get("set-cookie") || "", text: await response.text() };
}

export async function api(fx, path, method = "GET", body) {
  const response = await app.fetch(new Request(`${BASE}${path}`, {
    method,
    headers: { cookie: fx.cookie, "content-type": "application/json", accept: "application/json", ...(method === "GET" ? {} : { origin: BASE, "sec-fetch-site": "same-origin" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), fx.env, ctx);
  let data = null;
  try { data = await response.json(); } catch (_) {}
  return { status: response.status, data };
}

export async function skill(fx, utterance, { user = "kakao_login:2265", groupKey = "" } = {}) {
  const jobs = [];
  const userRequest = {
    timezone: "Asia/Seoul",
    params: {},
    block: { id: "b1", name: "블록" },
    utterance,
    lang: "kr",
    user: { id: user, type: "botUserKey", properties: { botUserKey: user, ...(groupKey ? { botGroupKey: groupKey } : {}) } },
  };
  if (groupKey) userRequest.chat = { id: groupKey, type: "groupChat", properties: { botGroupKey: groupKey } };
  const response = await app.fetch(new Request(`${BASE}/skill`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      intent: { id: "i1", name: "블록" },
      userRequest,
      bot: { id: "bot1", name: "말해가계부" },
      action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} },
      contexts: [],
    }),
  }), fx.env, { waitUntil(job) { jobs.push(job); } });
  const raw = await response.text();
  for (let offset = 0; offset < jobs.length;) { const batch = jobs.slice(offset); offset += batch.length; await Promise.allSettled(batch); }
  try {
    const data = JSON.parse(raw);
    return String(data?.template?.outputs?.map((o) => o?.simpleText?.text || o?.textCard?.description || "").join("\n") || raw);
  } catch (_) {
    return raw;
  }
}

// 그린 화면의 폼 하나를 브라우저처럼 직렬화한다(선택된 옵션·체크된 칸만).
export function formFields(html, actionPath) {
  const form = html.match(new RegExp(`<form\\b[^>]*action="${actionPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>[\\s\\S]*?</form>`))?.[0] || "";
  const fields = new URLSearchParams();
  for (const m of form.matchAll(/<input\b([^>]*)>/g)) {
    const tag = m[1];
    const name = (tag.match(/\bname="([^"]+)"/) || [])[1];
    if (!name || /\bdisabled\b/.test(tag)) continue;
    const type = ((tag.match(/\btype="([^"]+)"/) || [])[1] || "text").toLowerCase();
    if ((type === "radio" || type === "checkbox") && !/\bchecked\b/.test(tag)) continue;
    if (type === "submit" || type === "button") continue;
    fields.append(name, ((tag.match(/\bvalue="([^"]*)"/) || [, ""])[1]).replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  }
  for (const m of form.matchAll(/<select\b[^>]*\bname="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const selected = (m[2].match(/<option\b[^>]*value="([^"]*)"[^>]*\bselected\b/) || m[2].match(/<option\b[^>]*value="([^"]*)"/) || [, ""])[1];
    fields.append(m[1], selected.replace(/&amp;/g, "&"));
  }
  for (const m of form.matchAll(/<textarea\b[^>]*\bname="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g)) fields.append(m[1], m[2].replace(/&amp;/g, "&"));
  return { found: !!form, form, fields };
}

export const settingValue = (fx, key) => fx.db.accountbook_settings.find((row) => row.key === key)?.value;
export function putSetting(fx, key, value) {
  const row = fx.db.accountbook_settings.find((item) => item.key === key);
  if (row) row.value = value;
  else fx.db.accountbook_settings.push({ id: `qa-${key}`, key, value, created_at: new Date().toISOString() });
}
