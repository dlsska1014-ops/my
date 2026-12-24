// @build:imports-start
import { APP_VERSION, appName } from "../public/site-config.js";
import { htmlResponse, redirectResponse } from "../runtime/http.js";
import { fetchReservePlans } from "../settings/reserve-plans.js";
import {
  attachSpenderNames, fetchAdminRowsRange, fetchHouseholdMembers,
} from "../data/households-members-rows.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import { loadRefundDeductions } from "../features/settlement-refund-links.js";
import { verifyUserSession } from "../auth/user-session.js";
import { handleMyLogout } from "../auth/kakao-oauth.js";
import { fetchUserById } from "../data/users-household-create.js";
import { fetchSettingValuesByKeysV22995 } from "./supporters.js";
import {
  buildReportChallengeForHousehold, buildReportDashboardSummary, getMyPageContext,
  renderAnalysisViewTabs, renderReportChallenge, renderReportDashboard, renderReportMonthNavigator,
  reportChallengeSettingsKey, reportUxCss,
} from "./report-challenge.js";
import {
  paydayAheadRangeV229184, paydayClientCycleV229184, paydayReadPlanV229184, paydayViewKeyV229184,
  paydayViewStateV229184, renderPaydayBarV229184, renderPaydayNavigatorV229184,
  renderPaydaySummaryV229184,
} from "./payday-view-v229184.js";
import {
  budgetExpenseRows, insightClientMain, insightObservedWindow, insightPaceComparison,
  insightPeriodCoverage,
} from "../client/insight-main.js";
import { computeFairMoM, renderMyAnalysisHtml } from "./analysis-page.js";
import {
  canManageMyHousehold, getMySelectedHousehold, householdIdWasRemembered, householdNotFoundResponse,
  myAccessStatusResponse,
} from "./access-control.js";
import {
  budgetSummary, fetchBudgets, fetchObservationMonthRows, fetchRecurringStrict,
} from "../domain/budgets.js";
import { isRecurringSourceRow, monthSpendingOutlook } from "../domain/spending-outlook.js";
import { paydayAddDaysV229184 } from "../domain/payday-cycle-v229184.js";
import { PAYDAY_VIEW_CSS_ASSET_PATH } from "../assets/asset-registry.js";
import {
  buildWeeklyReport, detectRecurringCandidates, findAnomalousExpenses,
} from "../admin/pc-analysis-calendar.js";
import { renderMyStartChoiceHtml } from "../auth/local-login-pages.js";
import { addMonthsYm, calculateExtendedAnalytics, householdStartYmd } from "../domain/analytics.js";
import { formatDate, nowKstDate } from "../nlu/date-payment.js";
import { escapeHtml, nextMonthStart } from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.76 감사 C-3: 분석 화면의 ?err= 는 화면 안 오류 문구 표(errorMessages)에서 찾는다. constructor·toString 처럼
// 모든 객체가 물려받는 이름이 오면 그 함수 본문("function Object() { [native code] }")이 보였으므로, 그런 이름은
// 표에 없는 코드로 바꿔 넘긴다(일반 안내 "요청을 처리하지 못했습니다."가 나온다). 렌더러(renderMyAnalysisHtml)는
// validate-polish-v22940 가 고정한 본문이라 손대지 않고 여기서 거른다.
function analysisFlashCode(value) {
  const code = String(value || "");
  return code && code in Object.prototype ? "unknown" : code;
}

async function handleMyAnalysisPage(request, env, url) {
  // V22.9.79 V76 W-7: 고정지출 규칙은 월말 예상과 함께 ctx 에서 읽는다(반복 후보도 같은 값). 이 화면의 추가 요청은 정기지출 항목 하나다.
  const ctx = await getMyPageContext(request, env, url, { observedComparison: true, outlook: true });
  if (ctx.redirect) return ctx.redirect;
  const householdId = ctx.selected?.id || "";
  const month = ctx.month;
  // V22.9.79: 못 읽은 목록(null)을 빈 목록으로 바꾸지 않는다 — 아래에서 반복 후보를 고르지 않고 '확인 불가'로 보인다.
  const registeredRecurring = ctx.recurring;
  const [prevRows, historyRaw, challengeValue] = await Promise.all([
    householdId ? fetchObservationMonthRows(env, householdId, addMonthsYm(month, -1)) : [],
    householdId ? fetchAdminRowsRange(env, { householdId, start: `${addMonthsYm(month, -11)}-01`, end: nextMonthStart(month), limit: 9001, complete: false }) : [],
    householdId ? getSettingValueStrict(env, reportChallengeSettingsKey(householdId)).catch(() => null) : "",
  ]);
  const truncated = historyRaw.length > 9000;
  const historyRows = historyRaw.slice(0, 9000);
  const yearPrefix = `${month.slice(0, 4)}-`;
  const yearRows = historyRows.filter((row) => String(row.transaction_date || "").startsWith(yearPrefix));
  // V22.9.119 N-2·N-6·N-9: 종합 리포트만 reportBasis 를 켠다 — 진행 중인 달의 ‘전월 대비’ 칸·분류 변화 표를 위 총 지출 카드와 같은 기간으로 견준다.
  const extended = calculateExtendedAnalytics({ month, allRows: ctx.rows, prevRows, historyRows, yearRows, rowsBase: ctx.rows, reportBasis: true });
  extended.fairMoM = computeFairMoM(month, ctx.rows, prevRows);
  // V22.9.79: 정기 항목 목록을 못 읽으면 이미 등록한 항목까지 반복 후보로 보이므로 후보를 고르지 않는다(null: '확인 불가').
  const recurringCandidates = registeredRecurring ? detectRecurringCandidates(historyRows, month, registeredRecurring) : null;
  const anomalies = findAnomalousExpenses(ctx.rows, historyRows, month);
  const weeklyReport = buildWeeklyReport(historyRows, month);
  const challenge = challengeValue === null ? { unread: true } : await buildReportChallengeForHousehold(env, { householdId, month, rows: ctx.rows, value: challengeValue, startedOn: householdStartYmd(ctx.selected, ctx.rows) });
  return htmlResponse(renderMyAnalysisHtml({ env, url, ...ctx, extended, recurringCandidates, anomalies, weeklyReport, challenge, truncated, msg: url.searchParams.get("msg") || "", err: analysisFlashCode(url.searchParams.get("err")) }));
}

// ---------------------------------------------------------------------------
// V22.2 분석 스튜디오: 최근 12개월 기록을 브라우저에서 자유롭게 필터링/시각화
// 서버는 데이터와 껍데기만 내려주고 모든 집계·차트는 클라이언트에서 즉시 계산한다.
// ---------------------------------------------------------------------------

// V22.9.184: 챌린지 설정과 월급날 설정을 한 요청(key=in.)으로 읽어 이 화면이 어느 기간인지 정한다. 월급날 기준인데 보는 기간이 다음 달로 넘어가면 넘어간 날의 기록만 이어서 읽는다 —
// 그때만 요청이 하나 는다. 그 달까지의 기록은 1일 기준이든 월급날 기준이든 예전과 같은 요청으로 읽는다(설정을 알기 전에 뒤까지 넉넉히 읽으면 앞날에 적어 둔 기록이
// 9,000건 한도를 먼저 차지해 1일 기준 화면까지 달라진다). 방 전용 보기는 예전처럼 챌린지 설정만 읽는다.
async function readInsightSettingsV229184(env, { householdId, userId, plan, url }) {
  const challengeKey = reportChallengeSettingsKey(householdId), paydayKey = plan.roomView ? "" : paydayViewKeyV229184(householdId, userId);
  let failed = false;
  const settings = await fetchSettingValuesByKeysV22995(env, [challengeKey, paydayKey], { onFailure: () => { failed = true; } });
  const payday = paydayViewStateV229184({ value: settings.get(paydayKey), failed, plan, url });
  const range = paydayAheadRangeV229184(payday, plan);
  const ahead = range ? await fetchAdminRowsRange(env, { householdId, ...range, limit: 9001, complete: false, analysisReceipt: true }) : null;
  return { challengeValue: settings.get(challengeKey) || "", challengeUnread: failed, payday, ahead };
}

// 이어 읽은 날(ahead)과 그 달까지의 기록(main)을 하나로. 이어 읽은 날은 모두 그 달 뒤라 앞에 붙이면 날짜 내림차순 그대로다. 받은 정보는 둘 다 온전할 때만 온전하다.
// 두 읽기 사이에 날짜를 고친 기록은 양쪽에 들어올 수 있다 — 한 번만 세고, 한 읽기 안에서 겹쳤을 때(fetchPostgrestRows)처럼 ‘어긋남’ 으로 알린다. 양쪽에서 빠진 것은 알 수 없다(새로고침하면 맞는다).
function joinAheadV229184(ahead, main) {
  const seen = new Set(ahead.rows.map((row) => row.id)), rest = main.rows.filter((row) => !seen.has(row.id));
  const one = ahead.receipt, two = main.receipt;
  return {
    rows: [...ahead.rows, ...rest],
    receipt: {
      status: rest.length < main.rows.length ? "inconsistent" : two.status === "complete" ? one.status : two.status,
      total: one.total === null || two.total === null ? null : one.total + two.total,
      received: one.received + two.received, pages: one.pages + two.pages,
    },
  };
}

async function handleMyInsightPage(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const user = await fetchUserById(env, userId);
  if (!user) return handleMyLogout();
  // V22.9.184: 월급날 기준 보기(my/payday-view-v229184.js)의 기간 주소(cycle)는 그 기간이 가장 많이 든 달로 연다.
  const plan = paydayReadPlanV229184(url, { today: formatDate(nowKstDate()), roomView: !!env?.__AB_ROOM_VIEW });
  const month = plan.month;
  const { households, selected, restricted, invalidRequested } = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
  if (restricted) return myAccessStatusResponse({ env, user, household: restricted, role: restricted.role, month });
  if (invalidRequested && households.length && !householdIdWasRemembered(request)) return householdNotFoundResponse({ env, user, requestedId: invalidRequested });
  if (!selected) return htmlResponse(renderMyStartChoiceHtml({ env, user, err: "no_household" }));

  const dataStart = `${addMonthsYm(month, -11)}-01`;
  // Reuse the existing paged transaction GETs, including their exact-count
  // metadata. Members, budget and settings still use the existing parallel read.
  // V22.9.79 V76 W-7: ‘월말 예상 지출’에 남은 고정지출·정기지출을 넣으려고 규칙·정기 항목을 같은 단계에서 읽는다(+2, 직렬 깊이 그대로).
  // V22.9.80 V76 M-7: 이번 달 환불 차감(위 요약·예산 속도·월말 예상에만 반영, 아래 분석 그래프는 기록 그대로)도 같은 단계에서 읽는다.
  // V22.9.126 FC-5: 예산 읽기가 잠깐 실패한 달을 ‘월 예산 미설정’ 으로 그리지 않도록 엄격하게 읽고, 실패는 표시만 해 둔다(빈 목록으로 계산한다).
  let budgetReadFailed = false;
  const [members, budgets, history, { challengeValue, challengeUnread, payday, ahead }, recurring, reservePlans, refund] = await Promise.all([
    fetchHouseholdMembers(env, selected.id),
    fetchBudgets(env, selected.id, month, { strict: true }).catch(() => { budgetReadFailed = true; return []; }),
    fetchAdminRowsRange(env, { householdId: selected.id, start: dataStart, end: plan.monthNext, limit: 9001, complete: false, analysisReceipt: true }),
    readInsightSettingsV229184(env, { householdId: selected.id, userId, plan, url }),
    fetchRecurringStrict(env, selected.id).catch(() => null),
    fetchReservePlans(env, selected.id, { strict: true }).catch(() => null),
    loadRefundDeductions(env, { householdId: selected.id, start: `${month}-01`, end: nextMonthStart(month) }),
  ]);
  if (payday.go) return redirectResponse(payday.go);
  const refundDeductions = refund.entries || [];
  const { rows: rawRows, receipt: received } = ahead ? joinAheadV229184(ahead, history) : history;
  const truncated = rawRows.length > 9000;
  const receipt = { ...received, ...(truncated ? { status: "limit" } : {}) };
  const rows = attachSpenderNames(rawRows.slice(0, 9000), members);
  const currentStart = `${month}-01`;
  const currentEnd = nextMonthStart(month);
  const currentRows = rows.filter((r) => String(r.transaction_date || "").slice(0, 10) >= currentStart && String(r.transaction_date || "").slice(0, 10) < currentEnd);
  const budget = budgetSummary(currentRows, budgets, { refundDeductions });
  const challenge = challengeUnread ? { unread: true } : await buildReportChallengeForHousehold(env, { householdId: selected.id, month, rows: currentRows, value: challengeValue, startedOn: householdStartYmd(selected, currentRows) });
  const outlook = monthSpendingOutlook({ month, rows: currentRows, receipt, recurring, plans: reservePlans, refundDeductions, members });
  const dashboard = { ...buildReportDashboardSummary(currentRows, budget, month, { outlook, refundDeductions, refundFailed: !!refund.failed }), householdId: selected.id };
  const html = renderMyInsightHtml({ env, month, selected, rows, currentRows, budget, dashboard, challenge, dataStart, dataEnd: ahead ? payday.period.next : plan.monthNext, truncated, receipt, payday, refundEnabled: !!refund.enabled });
  return htmlResponse(budgetReadFailed ? budgetReadFailedCockpitV229126(html) : html);
}

// V22.9.126 FC-5: 한눈에 보기의 예산 칸 셋(사용률 아래 줄·남은 예산·안내 문장)만 ‘못 불러왔다’ 로 바꾼다. 칸·순서는 그대로다(R3).
// 요약 그리기(my/report-challenge.js)는 그대로 두고, 읽기가 실패한 때만 그린 글에서 그 칸의 정확한 마크업을 찾아 바꾼다.
function budgetReadFailedCockpitV229126(html) {
  return html
    .replace("<span>예산 사용</span></div></div><p>월 예산 미설정</p>", "<span>예산 사용</span></div></div><p>예산을 불러오지 못했어요</p>")
    .replace("<span>남은 예산</span><b>설정 전</b>", "<span>남은 예산</span><b>확인 불가</b>")
    .replace("<p>예산을 설정하면 현재 소비 속도와 남은 하루 한도를 함께 안내합니다.</p>", "<p>예산을 불러오지 못해 소비 속도는 안내하지 않았어요. 잠시 뒤 새로고침해 주세요.</p>");
}

function insightAppJsResponse() {
  const body = `${budgetExpenseRows.toString()}\n${insightPeriodCoverage.toString()}\n${insightObservedWindow.toString()}\n${insightPaceComparison.toString()}\n(${insightClientMain.toString()})();`;
  return new Response(body, {
    status: 200,
    headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=600", "x-content-type-options": "nosniff" },
  });
}

function renderMyInsightHtml({ env, month, selected, rows, currentRows = [], budget = {}, dashboard = {}, challenge = {}, dataStart, dataEnd = "", truncated = false, receipt = { status: "unknown" }, payday = { shown: false, period: null }, refundEnabled = false }) {
  const title = escapeHtml(appName(env));
  const qs = `household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}`;
  const slim = safeArray(rows).map((r) => [
    String(r.transaction_date || "").slice(0, 10),
    r.type === "income" ? 1 : 0,
    Number(r.amount || 0),
    String(r.category || "").slice(0, 40),
    String(r.payment_method || "").slice(0, 40),
    String(r.memo || r.raw_text || "").slice(0, 90),
    String(r.spender_name || "").slice(0, 30),
    // V22.9.116: 정기 자동 기록은 8번째 칸 1(아니면 칸 없음). 무지출일의 ‘직접 적은 기록’ 판정에 쓴다(생활비 리포트·종합 리포트와 같은 셈).
    ...(isRecurringSourceRow(r) ? [1] : []),
  ]);
  const payload = {
    month,
    start: dataStart,
    today: payday.period ? payday.today : formatDate(nowKstDate()),
    // V22.9.184 월급날 기준: end = 받은 기록의 마지막 날(그 달 말일을 넘을 수 있다), cycle = 기간 첫날들과 보고 있는 자리. 1일 기준이면 두 칸이 없다.
    // 예산은 1일부터 말일까지 기준이라 월급날 기준에서는 총액을 0 으로 보내 아래 ‘이번 달 예산’ 칸을 그리지 않는다.
    ...(payday.period ? { end: paydayAddDaysV229184(dataEnd, -1), cycle: paydayClientCycleV229184(payday, householdStartYmd(selected, rows)) } : {}),
    // V22.9.116: 가계부를 만든 날(KST). 무지출일은 이 날(그 기간에 더 앞선 기록이 있으면 그 날)부터 센다 — 생활비 리포트와 같은 값(householdStartYmd 행 없이).
    started: householdStartYmd(selected),
    name: String(selected.name || ""),
    hid: String(selected.id || ""),
    budget: {
      month,
      total: payday.period ? 0 : Number(budget.totalBudget || 0),
      basis: budget.basis,
      cats: safeArray(budget.coveredCategories).map((category) => [category, 0]),
    },
    rows: slim,
    truncated: !!truncated,
    receipt,
  };
  const dataJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  // V22.9.79 V44 F-6: 머리말의 ‘예산 설정’(/my/settings)은 소유자·관리자 전용이라 구성원·조회 전용이 누르면 403 이었다. 그들에게는 볼 수 있는 /budgets 로 잇는다.
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${title} · 분석</title><style>
*,*:before,*:after{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:#F7F8FA;color:#191F28;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif;letter-spacing:-.02em}
.wrap{max-width:1240px;margin:0 auto;padding:16px}
.hero,.card{background:#fff;border:1px solid #E8EBEF;border-radius:20px;padding:20px;margin:12px 0;box-shadow:0 2px 14px rgba(15,23,42,.05)}
.heroTop{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap}
.hero h1{margin:0 0 4px;font-size:21px}
.hero p{margin:0;color:#6B7280;font-size:13px;line-height:1.55}
.heroBtns{display:flex;gap:6px;flex-wrap:wrap}
.heroBtns a{display:inline-flex;align-items:center;background:#F2F4F6;color:#333D4B;border-radius:11px;padding:8px 11px;text-decoration:none;font-weight:800;font-size:12px}
.filterBar{position:sticky;top:0;z-index:30;background:rgba(247,248,250,.96);backdrop-filter:blur(8px);margin:0 -4px;padding:8px 4px 2px;border-bottom:1px solid #E8EBEF}
.chipScroll{display:flex;gap:6px;overflow-x:auto;padding:2px;scrollbar-width:none}
.chipScroll::-webkit-scrollbar{display:none}
.pchip{flex:0 0 auto;border:1px solid #E5E8EB;background:#fff;color:#4E5968;border-radius:999px;padding:8px 13px;font:inherit;font-size:13px;font-weight:800;cursor:pointer;white-space:nowrap}
.pchip.on{background:#191F28;border-color:#191F28;color:#fff}
.fRow{display:flex;gap:6px;align-items:center;margin:8px 2px;flex-wrap:wrap}
.seg{display:inline-flex;background:#EDF0F3;border-radius:12px;padding:3px;flex:0 0 auto}
.seg button{border:0;background:transparent;border-radius:9px;padding:7px 13px;font:inherit;font-size:13px;font-weight:800;color:#6B7684;cursor:pointer}
.seg button.on{background:#fff;color:#191F28;box-shadow:0 1px 5px rgba(15,23,42,.12)}
.searchBox{flex:1 1 150px;min-width:120px;position:relative}
.searchBox input{width:100%;border:1px solid #E5E8EB;border-radius:12px;background:#fff;padding:9px 12px;font:inherit;font-size:13px}
.fBtn{border:1px solid #E5E8EB;background:#fff;color:#4E5968;border-radius:12px;padding:9px 12px;font:inherit;font-size:13px;font-weight:800;cursor:pointer;white-space:nowrap}
.fBtn.on{border-color:#3182F6;color:#1D6BF3;background:#EFF6FF}
.fPanel{background:#fff;border:1px solid #E8EBEF;border-radius:16px;padding:12px;margin:0 2px 8px;display:grid;gap:12px}
.fGroup b{display:block;font-size:12px;color:#6B7684;margin:0 0 7px;font-weight:900}
.tchips{display:flex;gap:6px;flex-wrap:wrap}
.tchip{border:1px solid #E5E8EB;background:#F9FAFB;color:#4E5968;border-radius:999px;padding:6px 11px;font:inherit;font-size:12px;font-weight:800;cursor:pointer}
.tchip.on{background:#EFF6FF;border-color:#3182F6;color:#1D6BF3}
.tchip small{color:#8B95A1;font-weight:700;margin-left:3px}
.tchip.on small{color:#5c9bf5}
.rangeRow{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.rangeRow input{border:1px solid #E5E8EB;border-radius:11px;padding:8px 10px;font:inherit;font-size:13px;background:#fff;min-width:0}
.rangeRow input[type=number]{width:110px}
.applyBtn{border:0;background:#191F28;color:#fff;border-radius:11px;padding:9px 13px;font:inherit;font-size:13px;font-weight:800;cursor:pointer}
.activeChips{display:flex;gap:6px;flex-wrap:wrap;margin:0 2px 8px}
.aChip{display:inline-flex;align-items:center;gap:6px;background:#EFF6FF;color:#1D6BF3;border-radius:999px;padding:6px 10px;font-size:12px;font-weight:800;border:0;cursor:pointer}
.aChip i{font-style:normal;opacity:.7}
.kpiRow{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:12px 0}
.kpi{background:#fff;border:1px solid #E8EBEF;border-radius:16px;padding:14px;min-width:0}
.kpi span{display:block;color:#6B7684;font-size:12px;font-weight:800}
.kpi b{display:block;font-size:20px;margin-top:5px;letter-spacing:-.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpi small{display:block;margin-top:4px;font-size:11px;font-weight:500;color:#8B95A1}
.kpi small.up{color:#D03B3B}.kpi small.down{color:#006300}
.insightChips{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 4px}
.iChip{background:#fff;border:1px solid #E8EBEF;border-radius:999px;padding:7px 11px;font-size:12px;font-weight:500;color:#4E5968}
.iChip.good{background:#F0FAF4;border-color:#cdeeda;color:#006300}
.iChip.bad{background:#FDF3F3;border-color:#f3d5d5;color:#B3261E}
.cardHead{display:flex;justify-content:space-between;gap:10px;align-items:baseline;flex-wrap:wrap;margin:0 0 6px}
.cardHead h2{margin:0!important;font-size:16px}
.cardHead .sub{color:#8B95A1;font-size:12px;font-weight:500}
.chartBox{position:relative}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0}
.grid2>.card{margin:0}
.tt{position:absolute;pointer-events:none;background:#191F28;color:#fff;border-radius:12px;padding:9px 11px;font-size:12px;line-height:1.5;box-shadow:0 8px 22px rgba(15,23,42,.28);opacity:0;transition:opacity var(--ab12-dur-fast,120ms) var(--ab12-ease,cubic-bezier(.2,.8,.2,1));z-index:5;min-width:120px}
.tt b{display:block;font-size:11px;color:#B0B8C1;font-weight:800;margin-bottom:3px}
.tt .row{display:flex;align-items:center;gap:6px;white-space:nowrap}
.tt .key{display:inline-block;width:10px;height:3px;border-radius:2px}
.tt .val{font-weight:900;font-variant-numeric:tabular-nums}
.legendRow{display:flex;gap:12px;align-items:center;color:#6B7684;font-size:12px;font-weight:800}
.legendRow i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px}
.donutWrap{display:grid;grid-template-columns:180px minmax(0,1fr);gap:16px;align-items:center}
.dLegend{display:grid;gap:4px}
.dRow{display:grid;grid-template-columns:12px minmax(0,1fr) auto auto;gap:8px;align-items:center;border:0;background:transparent;padding:7px 8px;border-radius:12px;font:inherit;text-align:left;cursor:pointer}
.dRow:hover{background:#F5F7F9}
.dRow.dim{opacity:.45}
.dRow.sel{background:#EFF6FF}
.dRow i{width:10px;height:10px;border-radius:3px}
.dRow b{font-size:13px;color:#191F28;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dRow .pct{color:#8B95A1;font-size:12px;font-weight:600}
.dRow .amt{font-size:13px;font-weight:600;color:#333D4B;font-variant-numeric:tabular-nums;white-space:nowrap}
.hRows{display:grid;grid-template-columns:minmax(0,1fr);gap:4px}
.hRow{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;border:0;background:transparent;padding:8px;border-radius:12px;font:inherit;text-align:left;cursor:pointer}
.hRow:hover{background:#F5F7F9}
.hRow.dim{opacity:.45}
.hRow.sel{background:#EFF6FF}
.hTop{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.hTop b{min-width:0;font-size:13px;color:#191F28;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hTop span{font-size:13px;font-weight:600;color:#333D4B;font-variant-numeric:tabular-nums;white-space:nowrap}
.hTop span small{color:#8B95A1;font-weight:600;margin-left:4px}
.hTrack{height:8px;background:#EFF3F8;border-radius:999px;overflow:hidden}
.hFill{display:block;height:100%;border-radius:999px;background:#2a78d6}
.meterBig{height:14px;background:#EFF3F8;border-radius:999px;overflow:hidden;margin:10px 0 6px}
.meterBig i{display:block;height:100%;border-radius:999px}
.bRow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;padding:8px 0;border-bottom:1px solid #F2F4F6}
.bRow:last-child{border-bottom:0}
.bRow b{font-size:13px}
.bRow .m{grid-column:1/-1}
.bRow span{font-size:12px;color:#6B7684;font-variant-numeric:tabular-nums;white-space:nowrap}
.txGroup{margin:0 0 4px}
.txDate{display:flex;justify-content:space-between;gap:8px;align-items:baseline;padding:10px 2px 6px;border-bottom:1px solid #F2F4F6}
.txDate b{font-size:12px;color:#6B7684;font-weight:900}
.txDate span{font-size:12px;color:#8B95A1;font-weight:500;font-variant-numeric:tabular-nums}
.txRow{display:grid;grid-template-columns:8px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 6px;border-bottom:1px solid #F7F8FA}
a.txRow{text-decoration:none;color:inherit;border-radius:12px}
a.txRow:hover{background:#F5F7F9}
.txRow .dot{width:8px;height:8px;border-radius:999px}
.txRow .mid b{display:block;font-size:14px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.txRow .mid span{display:block;font-size:12px;color:#8B95A1;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.txRow .amt{font-size:14px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.txRow .amt.in{color:#006300}
.moreBtn{display:block;width:100%;border:1px solid #E5E8EB;background:#fff;border-radius:13px;padding:12px;font:inherit;font-weight:800;color:#4E5968;cursor:pointer;margin-top:10px}
.csvBtn{border:1px solid #E5E8EB;background:#fff;border-radius:11px;padding:8px 11px;font:inherit;font-size:12px;font-weight:800;color:#4E5968;cursor:pointer}
.emptyBox{padding:26px 10px;text-align:center;color:#8B95A1;font-size:13px;line-height:1.6}
details.twin{margin-top:10px}
.paceChart{min-width:0;--pace-current:#246bbd;--pace-previous:#7544b5;--pace-budget:#647083;--pace-ink:#4e5968;--pace-grid:#d9dee4}
html[data-ab-resolved-theme="dark"] .paceChart{--pace-current:#7eb9ff;--pace-previous:#c5a5ff;--pace-budget:#b3bdc9;--pace-ink:#d2dbe6;--pace-grid:#455164}
.paceScope,.paceSelection,.paceUnavailable{overflow-wrap:anywhere}
.paceLegend{display:flex;gap:8px 16px;flex-wrap:wrap;font-size:12px;line-height:1.6;color:var(--pace-ink)}
.paceLegend>span{display:inline-flex;align-items:center;gap:6px}
.paceLegend i{width:24px;border-top:3px solid var(--pace-current)}
.paceLegend i.previous{border-color:var(--pace-previous);border-top-style:dashed}
.paceLegend i.budget{border-color:var(--pace-budget);border-top-style:dotted}
.paceDateLabel{display:block;font-weight:800;font-size:13px}
.paceDate{display:block;min-height:44px;width:100%;margin:0;accent-color:var(--pace-current)}
#budgetCard .paceDate:focus-visible,#budgetCard .paceTableScroll:focus-visible,#budgetCard .paceTable summary:focus-visible{outline:3px solid var(--pace-current)!important;outline-offset:3px!important;border-radius:6px}
.paceSelection{font-size:13px;line-height:1.6;color:var(--pace-ink);font-variant-numeric:tabular-nums}
.paceSelection p,.paceTip p{margin:4px 0}
.paceTip{max-width:calc(100% - 8px);white-space:normal!important;pointer-events:none}
.paceTable{min-width:0;max-width:100%}
.paceTable summary{display:flex;align-items:center;min-height:44px}
.paceTableScroll{overflow-x:auto;max-width:100%;min-width:0;overscroll-behavior-x:contain}
.paceTableScroll table{min-width:900px}
.paceTableScroll caption{text-align:left;white-space:normal;line-height:1.6;color:var(--pace-ink)}
.paceTableScroll th,.paceTableScroll td{color:var(--pace-ink)}
details.twin summary{cursor:pointer;font-size:12px;font-weight:600;color:#1D6BF3;list-style:none}
details.twin summary::-webkit-details-marker{display:none}
details.twin table{width:100%;border-collapse:collapse;margin-top:8px}
details.twin th,details.twin td{border-bottom:1px solid #F2F4F6;padding:8px 6px;text-align:right;font-size:12px;font-variant-numeric:tabular-nums}
details.twin th:first-child,details.twin td:first-child{text-align:left}
details.twin th{color:#8B95A1;font-weight:800}
.dataNote{color:#8B95A1;font-size:12px;line-height:1.6;margin:16px 4px 24px}
svg text{font-family:inherit}
@media(max-width:820px){.grid2{grid-template-columns:1fr}.donutWrap{grid-template-columns:150px minmax(0,1fr)}.kpi b{font-size:18px}}
@media(max-width:520px){.donutWrap{grid-template-columns:1fr;justify-items:center}.dLegend{width:100%}}
${reportUxCss()}
</style>${payday.shown ? `<link rel="stylesheet" href="${PAYDAY_VIEW_CSS_ASSET_PATH}"/>` : ""}</head><body>${renderUnifiedNav("stats", { month, householdId: selected.id || "", householdName: selected.name || "가계부", showSidebarDashboard: true, role: String(selected.role || ""), sidebarRows: currentRows, sidebarBudget: budget, reportChallenge: challenge })}<main class="wrap reportPageWrap"><div class="pageMain">
<section class="hero abV5PageHeader"><div class="heroTop abV5PageHeaderTop"><div class="abV5PageTitle"><h1>소비 분석</h1><p>${escapeHtml(selected.name)} · 최근 12개월 기록을 기간·분류·결제수단·구성원·금액·검색어로 좁혀 봅니다.</p></div><div class="heroBtns abV5HeaderActions">${canManageMyHousehold(selected.role) ? `<a href="/my/settings?${qs}">예산 설정</a>` : `<a href="/budgets?${qs}">예산 보기</a>`}</div></div>${renderAnalysisViewTabs("summary", qs)}</section>
${payday.shown ? renderPaydayBarV229184({ state: payday, householdId: selected.id, month }) : ""}${payday.period ? renderPaydayNavigatorV229184({ state: payday, householdId: selected.id }) : renderReportMonthNavigator({ path: "/my/analysis", month, householdId: selected.id })}
${receipt.status === "complete" && !truncated ? payday.period ? renderPaydaySummaryV229184({ state: payday, rows, householdId: selected.id, month, startedOn: householdStartYmd(selected, rows), refundNote: refundEnabled ? "위 금액은 연결한 환불을 빼지 않은 기록 그대로예요. " : "" }) : renderReportDashboard(dashboard) + (dashboard.refund?.applied ? '<p class="dataNote" data-refund-deduction-note>위 요약·예산 속도·월말 예상은 연결한 환불을 뺀 금액이에요. 아래 분석 그래프와 목록은 기록 그대로예요.</p>' : "") : '<section class="card" data-insight-incomplete><b>자료를 모두 확인하지 못했습니다.</b><p class="dataNote">아래 합계·구성·목록은 현재 수신한 자료만 표시합니다. 관측 평균·소비 속도·챌린지 달성은 확인을 보류합니다. 새로고침한 뒤 다시 확인해 주세요.</p></section>'}
${receipt.status === "complete" && !truncated ? renderReportChallenge(challenge, { householdId: selected.id, canManage: canManageMyHousehold(selected.role) }) : ""}
<section class="filterBar abV5FilterBar" id="filterBar">
  <div class="chipScroll" id="periodChips"></div>
  <div class="fRow">
    <div class="seg" id="typeSeg"></div>
    <div class="searchBox"><input id="searchInput" type="search" placeholder="메모·분류·결제수단 검색" aria-label="기록 검색"/></div>
    <button class="fBtn" id="panelBtn" type="button">상세 필터</button>
    <button class="fBtn" id="resetBtn" type="button">초기화</button>
  </div>
  <div class="rangeRow" id="customRange" hidden>
    <input type="date" id="startDate" aria-label="시작일"/><span>~</span><input type="date" id="endDate" aria-label="종료일"/>
    <button class="applyBtn" id="rangeApply" type="button">적용</button>
  </div>
  <div class="fPanel" id="filterPanel" hidden>
    <div class="fGroup"><b>분류</b><div class="tchips" id="catChips"></div></div>
    <div class="fGroup"><b>결제수단</b><div class="tchips" id="payChips"></div></div>
    <div class="fGroup" id="whoGroup"><b>구성원</b><div class="tchips" id="whoChips"></div></div>
    <div class="fGroup"><b>금액대</b><div class="rangeRow"><input type="number" id="minAmt" inputmode="numeric" placeholder="최소 금액"/><span>~</span><input type="number" id="maxAmt" inputmode="numeric" placeholder="최대 금액"/><button class="applyBtn" id="amtApply" type="button">적용</button></div></div>
  </div>
  <div class="activeChips" id="activeChips"></div>
</section>
<div class="card" id="insightLoadErr" hidden><b>분석 화면을 불러오지 못했어요.</b><p class="dataNote" style="margin:6px 0 0">네트워크 문제일 수 있어요. 새로고침하거나 <a href="/my/analysis?view=report&${qs}">종합 리포트</a>를 이용해 주세요.</p></div>
<section class="kpiRow abV5KpiGrid" id="kpis"></section>
<div class="insightChips" id="insights"></div>
<section class="card"><div class="cardHead"><h2 id="trendTitle">지출 흐름</h2><span class="legendRow" id="trendLegend"></span></div><div class="chartBox" id="trendChart"></div><details class="twin"><summary>표로 보기</summary><div id="trendTable"></div></details></section>
<div class="grid2">
  <section class="card"><div class="cardHead"><h2 id="catTitle">분류별 구성</h2><span class="sub" id="catSub"></span></div><div id="catChart"></div></section>
  <section class="card"><div class="cardHead"><h2>요일 패턴</h2><span class="sub" id="weekSub"></span></div><div class="chartBox" id="weekChart"></div></section>
</div>
<div class="grid2">
  <section class="card"><div class="cardHead"><h2 id="payTitle">결제수단별</h2></div><div id="payChart"></div></section>
  <section class="card" id="whoCard"><div class="cardHead"><h2 id="whoTitle">구성원별</h2></div><div id="whoChart"></div></section>
</div>
<section class="card" id="budgetCard" hidden><div class="cardHead"><h2>예산 소비 페이스</h2><span class="sub">한눈에 보기의 예산 요약을 날짜별 속도로 펼쳐 봅니다. 비교 범위는 아래에서 확인해 주세요.</span></div><div id="budgetBox"></div></section>
<section class="card"><div class="cardHead"><h2 id="topTitle">큰 금액 TOP</h2><span class="sub" id="topSub"></span></div><div id="topList"></div></section>
<section class="card"><div class="cardHead"><h2>기록 <span class="sub" id="txCount"></span></h2><button class="csvBtn" id="csvBtn" type="button">CSV 내려받기</button></div><div id="txList"></div><button class="moreBtn" id="moreBtn" type="button" hidden>더 보기</button></section>
<p class="dataNote">${truncated ? "최근 12개월 중 최신 9,000건만 수신했습니다. 비교·관측 평균·무지출 일수는 확정하지 않습니다." : receipt.status !== "complete" ? "자료 완전성을 확인하지 못했습니다. 표시된 합계와 그래프는 현재 수신한 자료의 범위이며, 비교·관측 평균·무지출 일수는 확정하지 않습니다. 새로고침해 주세요." : `이 화면은 ${escapeHtml(dataStart)} 이후 최근 12개월 기록을 기준으로 계산합니다.`} 그 이전 기록은 백업·가져오기에서 CSV로 확인할 수 있어요. 주간 리포트·반복지출 탐지는 <a href="/my/analysis?view=report&${qs}">종합 리포트</a>에 있습니다.</p>
</div></main>
<noscript><p style="text-align:center;color:#6B7280">분석 화면은 자바스크립트가 필요합니다. <a href="/my/analysis?view=report&${qs}">종합 리포트</a>를 이용해 주세요.</p></noscript>
<script>window.__INSIGHT__=${dataJson};</script>
<script src="/my/analysis/app.js?v=${encodeURIComponent(APP_VERSION)}" onerror="(function(){var e=document.getElementById('insightLoadErr');if(e)e.hidden=false;})()"></script>
</body></html>`;
}
// @build:exports-start
export { handleMyAnalysisPage, handleMyInsightPage, insightAppJsResponse };
// @build:exports-end
