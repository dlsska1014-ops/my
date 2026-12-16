// @build:imports-start
import { renderAccountbookEmptyState } from "../web/lucian-onboarding.js";
import { appName } from "../public/site-config.js";
import { quickSmartInputController } from "../client/shared-input-parsers.js";
import { htmlResponse, redirectResponse } from "../runtime/http.js";
import { verifyAdminSession } from "../auth/crypto-admin-session.js";
import { isValidTransactionDateString } from "../admin/transactions-households.js";
import {
  categorySettingsKey, storedCategoryNamesV229173,
} from "../settings/categories-keywords.js";
import { reserveDashboard } from "../settings/reserve-plans.js";
import {
  attachSpenderNames, fetchAdminHouseholds, fetchAdminRows, fetchFormerSpenderMembers,
  fetchHouseholdMembers, fetchPostgrestRows, renderSpenderOptions,
} from "../data/households-members-rows.js";
import { getSettingValue } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import {
  refundAdjustedStats, refundDeductionApplied, refundDeductionNote, refundDeductionsInRange,
  refundLinksEnabled,
} from "../domain/refund-links.js";
import { loadRefundDeductions } from "../features/settlement-refund-links.js";
import { parseBulkUndoV229173 } from "../features/settled-marks-v229173.js";
import { verifyUserSession } from "../auth/user-session.js";
import { readDeleteRestoreTicket, readQuickUndoTicket } from "../auth/identity-reauth.js";
import { fetchUserById } from "../data/users-household-create.js";
import {
  backupLoginKnown, householdSetupStatus, setupBandHtml, setupStatusCookie,
} from "./setup-page.js";
import {
  activeSupporterFlag, supporterBadgeHtml, supporterHeadHtml, supporterHtmlAttr,
  supporterSettingsKey,
} from "./supporters.js";
import { abEchoQuickRequestId } from "./backup-import.js";
import { buildReportChallengeForHousehold, renderHomeChallenge } from "./report-challenge.js";
import {
  renderReadableDailyTrend, renderWeeklyTrend, shiftMonthString, shortWonLabel,
} from "./analysis-page.js";
import {
  MEMBER_POLICY_RECORD_ONLY, canWriteMyHousehold, getMySelectedHousehold,
  householdChoiceLabelV229118, householdIdWasRemembered, householdNotFoundResponse,
  myAccessStatusResponse,
} from "./access-control.js";
import { activeSpenderExists, memberCanBeSpender } from "./transactions.js";
import {
  budgetCategoryScope, budgetCenterSummary, budgetSummary, fetchBudgets, fetchMobileHomeSettings,
  fetchRecurringStrict,
} from "../domain/budgets.js";
import { METRIC_LABELS, approxWon } from "../domain/metric-labels.js";
import {
  homeUpcomingOut, isRecurringSourceRow, monthSpendingOutlook,
} from "../domain/spending-outlook.js";
import {
  applyHomeLayoutSection, homeLayoutKey, lastNDaysExpense, normalizeHomeLayout,
  renderHomeReportCards, renderHomeSummaryCard, renderV8TxCards, renderV8TxDayGroups, todayExpense,
  txEditPath,
} from "./home-sections.js";
import { homeUpcomingItemsV229150 } from "./home-insight-v229150.js";
import {
  homeV2CategoryModelV229150, homeV2LastWeekModelV229150, homeV2MsgModelV229150,
  homeV2PaceModelV229150, homeV2PrevMonthV229150, homeV2StreakModelV229150, homeV2WeekModelV229150,
} from "./home-v2-model-v229150.js";
import { renderHomeV2ChartV229150 } from "./home-v2-chart-v229150.js";
import {
  renderHomeV2CatsV229150, renderHomeV2MsgV229150, renderHomeV2RecapV229150,
  renderHomeV2UpcomingV229150, renderHomeV2WeekV229150,
} from "./home-v2-render-v229150.js";
import {
  HOME_V2_CSS_ASSET_PATH, HOME_V2_JS_ASSET_PATH, MOBILE_HOME_CSS_ASSET_PATH,
} from "../assets/asset-registry.js";
import {
  renderBulkPickV229173, settledChipsV229173, settledListNoticeV229173, settledTabRequestV229173,
  settledTabStateV229173, settledTypeOptionsV229173,
} from "./bulk-pick-v229173.js";
import { renderMonthlySeriesChart } from "../admin/pc-analysis-calendar.js";
import { withSupporterAccentCookieV229121 } from "./supporter-accent.js";
import { renderMyStartChoiceHtml } from "../auth/local-login-pages.js";
import { withTermsNoticeBandV229114 } from "../auth/kakao-start-screen.js";
import { addMonthsYm, householdStartYmd, percentChange } from "../domain/analytics.js";
import {
  DEFAULT_CATEGORIES, DEFAULT_PAYMENTS, paymentListOptionsHtml,
} from "../admin/dashboard-fragments.js";
import {
  formatMessage, isMissingCategory, isMissingPayment, mergedOptions,
} from "../kakao/reply-texts.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
import {
  currentMonthKst, formatDate, nowKstDate, qaFixedNowMs, validMonth,
} from "../nlu/date-payment.js";
import {
  calculateStats, escapeHtml, filterNeedleTokens, filterRowMatchesToken, nextMonthStart,
  numberWithCommas,
} from "../domain/transactions-core.js";
// @build:imports-end

// Lucian UX/UI Prompt #092 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#092
// V22.9.86 T-18(디자인 작업 지시서 3단계 §3-6): 기록이 없는 달의 빈 상태 한 모양 — 점선 상자, 52px accent-soft 아이콘 칸(공책·펜, CSS 마스크),
// 제목, 한 줄, 빠른 입력 시트를 여는 단추("첫 기록 남기기", data-ab-quick-open 위임 · JS 가 없으면 #add 로 간다). 홈(다른 달에 기록이 있는
// 가계부)과 내역 탭이 같이 쓴다. 이번 달이 아니면 "이번 달"이라 하지 않는다. 쓰기 권한이 없으면 단추와 적으라는 말을 빼고 무엇이 보일지 말한다.
// 새 가계부 첫 화면(lucian-onboarding 빈 폴더·둘러보기)과 첫 사용 3단계는 온보딩 흐름이라 그대로 둔다.
function renderRecordEmptyState({ currentMonth = false, canWrite = false, extraClass = "" } = {}) {
  return `<div class="abEmptyState${extraClass ? ` ${extraClass}` : ""}"><span class="abEmptyIcon" aria-hidden="true"></span><h3>${currentMonth ? "아직 이번 달 기록이 없어요" : "이 달에는 기록이 없어요"}</h3><p>${canWrite ? "카카오톡에 “점심 만원”처럼 보내거나 여기서 바로 적어 보세요." : "기록이 생기면 여기에 보여요."}</p>${canWrite ? '<a class="abEmptyAction" href="#add" data-ab-quick-open>첫 기록 남기기</a>' : ""}</div>`;
}

function renderMobileTransactionEmptyState(rows, filters, params, canWrite, complete = true, currentMonth = false) {
  const linkFor = (keys) => {
    const next = new URLSearchParams(params);
    keys.forEach((key) => next.delete(key));
    next.delete("page");
    next.set("tab", "transactions");
    return `/app?${next.toString()}#abTxResults`;
  };
  if (!complete) return '<div class="abTxEmpty"><h3>기록을 모두 확인하지 못했습니다.</h3><p>목록을 다시 불러온 뒤 조건을 확인해 주세요.</p><a href="' + escapeHtml(linkFor([])) + '">목록 다시 불러오기</a></div>';
  if (!rows.length) return renderRecordEmptyState({ currentMonth, canWrite, extraClass: "abTxEmpty" });
  const choices = [
    ["date", "날짜 조건 해제", ["date"]], ["category", "분류 조건 해제", ["category", "category_text"]],
    ["payment_method", "결제수단 조건 해제", ["payment_method"]], ["type", "수입·지출 조건 해제", ["type"]],
    ["quality", "정리상태 조건 해제", ["quality"]], ["q", "검색어 조건 해제", ["q"]],
  ].filter(([key]) => filters[key] && filters[key] !== "all").map(([key, label, keys]) => {
    const relaxed = { ...filters };
    delete relaxed[key];
    return { label, keys, count: filterMobileTransactionRows(rows, relaxed).length };
  }).filter((choice) => choice.count > 0).sort((a, b) => b.count - a.count).slice(0, 2);
  const actions = choices.length
    ? choices.map((choice) => `<a data-ab-filter-relax href="${escapeHtml(linkFor(choice.keys))}">${escapeHtml(choice.label)} · ${numberWithCommas(choice.count)}건</a>`).join("")
    : `<a data-ab-filter-relax href="${escapeHtml(linkFor(["type", "quality", "q", "date", "category", "category_text", "payment_method"]))}">이 달의 전체 기록 보기</a>`;
  return `<div class="abTxEmpty"><h3>조건에 맞는 기록이 없습니다.</h3><p>다음 조건을 해제하면 기록을 볼 수 있습니다.</p><div class="abTxEmptyActions">${actions}</div></div>`;
}

function renderHomeCalendarSection(rows, month, baseQs = "", selectedDate = "") {
  const prevMonth = shiftMonthString(month, -1);
  const nextMonth = shiftMonthString(month, 1);
  const dayMap = Object.create(null);
  for (const r of safeArray(rows)) {
    const d = r.transaction_date || "";
    if (!d) continue;
    dayMap[d] = dayMap[d] || { expense: 0, income: 0, count: 0 };
    if (r.type === "income") dayMap[d].income += Number(r.amount || 0);
    else dayMap[d].expense += Number(r.amount || 0);
    dayMap[d].count += 1;
  }
  const hh = baseQs ? `&${baseQs}` : "";
  const baseParams = new URLSearchParams(baseQs || "");
  const calendarHouseholdId = baseParams.get("household_id") || "";
  const monthHref = (m) => `/app?month=${encodeURIComponent(m)}${hh}&view=calendar#calendar`;
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const daysInMonth = new Date(year, mon, 0).getDate();
  // V22.9.89 U-11(사용자 결정 D-6): 캘린더 한 줄도 월요일~일요일이다(앞 빈칸 = 1일의 요일을 월요일 0 으로 센 값). 토·일 색 표시는 그대로다.
  const firstDow = (new Date(Date.UTC(year, mon - 1, 1)).getUTCDay() + 6) % 7;
  const today = formatDate(nowKstDate());
  const weekHead = ["월", "화", "수", "목", "금", "토", "일"].map((w, i) => `<span class="calDow${i === 6 ? " sun" : i === 5 ? " sat" : ""}">${w}</span>`).join("");
  const blanks = Array.from({ length: firstDow }, () => `<span class="calDay blank"></span>`).join("");
  const cells = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const date = `${month}-${String(day).padStart(2, "0")}`;
    const dow = new Date(Date.UTC(year, mon - 1, day)).getUTCDay();
    const dayClass = `${dow === 0 ? " sun" : dow === 6 ? " sat" : ""}${today === date ? " isToday" : ""}`;
    const current = today === date ? ' aria-current="date"' : "";
    const v = dayMap[date];
    if (!v || !v.count) return `<span class="calDay noRec${dayClass}"${current}><b>${day}</b></span>`;
    const href = `/app?month=${encodeURIComponent(month)}${hh}&view=calendar&date=${encodeURIComponent(date)}&feed=all#feed`;
    return `<a class="calDay hasRec${selectedDate === date ? " sel" : ""}${dayClass}"${current} href="${escapeHtml(href)}" data-ab-day="${escapeHtml(date)}" data-ab-household-id="${escapeHtml(calendarHouseholdId)}" title="${escapeHtml(date)} 지출 ${numberWithCommas(v.expense)}원 · ${numberWithCommas(v.count)}건"><b>${day}</b><i class="calRecordDot" aria-hidden="true"></i>${v.expense ? `<strong>${v.expense < 0 ? "+" : "-"}${shortWonLabel(Math.abs(v.expense))}</strong>` : ""}${v.income ? `<em>${v.income < 0 ? "-" : "+"}${shortWonLabel(Math.abs(v.income))}</em>` : ""}<small>${numberWithCommas(v.count)}건</small></a>`;
  }).join("");
  const clearHref = `/app?month=${encodeURIComponent(month)}${hh}&view=calendar#calendar`;
  const closeHref = `/app?month=${encodeURIComponent(month)}${hh}`;
  return `<section id="calendar" class="panel homeCalendar"><div class="calHead"><h2>${escapeHtml(month)} 캘린더</h2><a class="calClose" href="${escapeHtml(closeHref)}">닫기</a></div><div class="calNav"><a href="${escapeHtml(monthHref(prevMonth))}" aria-label="이전 달">← 이전달</a><b>${escapeHtml(month)}</b><a href="${escapeHtml(monthHref(nextMonth))}" aria-label="다음 달">다음달 →</a></div>${selectedDate ? `<div class="calSelected"><b>${escapeHtml(selectedDate)}</b> 기록을 아래 최근 내역에서 확인·수정하세요. <a href="${escapeHtml(clearHref)}">선택 해제</a></div>` : ""}<div class="calGrid calDows">${weekHead}</div><div class="calGrid">${blanks}${cells}</div><p class="calHint">날짜를 누르면 지출·수입 합계와 실제 거래 항목이 팝업으로 열립니다. 전체 기록 보기는 기존 날짜 필터 화면으로 연결되며, 기록이 없는 날은 배경 없이 간결하게 표시됩니다.</p></section>`;
}

// V22.9.97 후원 진입점(휴대폰 홈): 홈 탭 맨 아래(최근 내역 다음)에 ‘후원하기’ 한 줄. 내역 탭·로그인 화면에는 없다. 글자색은 셸 링크 색(--ab12-accent,
// 밝은·다크 모두)이고, 셸 CSS(1년 캐시 자산)를 바꾸지 않으려고 모양은 속성으로 준다. 눌리는 높이 44px, 360px 폭에서 한 줄이다.
const HOME_SUPPORT_LINE_V22997 = '<p class="abHomeSupport" style="margin:10px 0 0;text-align:center;font-size:13px"><a href="/support" style="display:inline-flex;align-items:center;min-height:44px;padding:0 12px">후원하기 — 운영 비용 함께 나누기</a></p>';

// V22.9.126 FC-5: 예산 읽기가 실패한 때 홈 ‘예산 항목’ 카드의 ‘미설정·분류별 예산을 정하면…’ 만 ‘확인 불가·예산을 불러오지 못했어요’ 로 바꾼다.
// 카드 그리기(my/home-sections.js)는 그대로 두고 그 카드의 정확한 마크업만 찾는다(사용자 글은 이스케이프되어 이 마크업을 만들 수 없다).
function budgetReadFailedHomeCardsV229126(html, failed) {
  return failed ? html.replace('<b>미설정</b><div class="homeReportBars"></div><small>분류별 예산을 정하면 넘치는 항목을 미리 알려드려요</small>', '<b>확인 불가</b><div class="homeReportBars"></div><small>예산을 불러오지 못했어요</small>') : html;
}

function renderMobileV81Html({ title, setupBand = "", roomView = false, roomOnly = false, month, households, selectedHousehold, members, rows, filteredRows = null, stats, prevStats = null, budgets, reservePlans = [], reserveLoaded = true, monthlyTrend = [], budget, recurring = [], meme = null, categoryOptions, paymentOptions, paymentAssetNames = [], msg = "", err = "", mobileFeed = "10", mobileFilters = {}, focusTab = "home", txPage = 1, trendView = "", balert = "", homeView = "", calendarRows = null, reportChallenge = null, sessionRole = "admin", sessionUserId = "", isAdminSession = true, homeLayoutSetting = null, sharePrefill = "", spenderMembers = members, memberCanChangeRecords = true, ledgerHasRecords = rows.length > 0, refundDeductions = [], refundFailed = false, quickRetry = false, quickUndo = null, deleteRestore = null, supporter = null, budgetReadFailed = false, prevAmountRows = [], refundEntries = [], startedOn = "", settledTab = null, bulkPickHtml = "" }) {
  // 8.4: 저장된 홈 구성이 없거나 깨졌으면 기본 순서다. 이 폴백이 정상 경로다.
  const homeLayout = normalizeHomeLayout(homeLayoutSetting);
  const roleLower = String(sessionRole || "").toLowerCase();
  const appIsManager = isAdminSession || ["owner", "admin"].includes(roleLower);
  const appCanWrite = isAdminSession || canWriteMyHousehold(roleLower);
  // V22.9.43: 구성원 권한이 ‘기록만’이면 수정·삭제 단추를 두지 않는다(서버 경로도 따로 막는다).
  // V22.9.135 N-2(운영자 2026-11-21 — ‘구성원 누구나’): 구성원도 이 가계부의 다른 사람 기록에 수정·삭제 단추를 둔다(채팅과 같은 규칙, 예전에는 내 기록만).
  const appCanEditRow = () => appIsManager || (appCanWrite && memberCanChangeRecords && !!sessionUserId);
  const householdId = selectedHousehold?.id || "";
  // V22.9.173 정산 상태(거래 내역 탭에서만 — my/bulk-pick-v229173.js): 구분(type)의 값으로 미정산(open)·정산 완료(done)·정산 뒤 바뀜(changed)이 더 있다.
  const filterSettled = String(settledTab?.filter || "");
  const filterType = filterSettled || (mobileFilters.type === "income" ? "income" : mobileFilters.type === "expense" ? "expense" : "all");
  const filterQ = String(mobileFilters.q || "").trim();
  const filterQuality = ["missing_any", "missing_category", "missing_payment", "kakao_only", "web_only"].includes(String(mobileFilters.quality || "")) ? String(mobileFilters.quality) : "all";
  const filterDate = isValidTransactionDateString(mobileFilters.date || "") ? String(mobileFilters.date) : "";
  const filterCategory = String(mobileFilters.category || "").trim();
  const filterPayment = String(mobileFilters.payment_method || "").trim();
  const appParams = new URLSearchParams();
  appParams.set("month", month);
  if (householdId) appParams.set("household_id", householdId);
  if (filterType !== "all") appParams.set("type", filterType);
  if (filterQ) appParams.set("q", filterQ);
  if (filterQuality !== "all") appParams.set("quality", filterQuality);
  if (filterDate) appParams.set("date", filterDate);
  if (filterCategory) appParams.set("category", filterCategory);
  if (filterPayment) appParams.set("payment_method", filterPayment);
  if (homeView === "calendar") appParams.set("view", "calendar");
  const baseAppPath = `/app?${appParams.toString()}`;
  const resetAppPath = `/app?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}`;
  const hasMobileFilter = filterType !== "all" || filterQ || filterQuality !== "all" || filterDate || filterCategory || filterPayment;
  const feedMode = mobileFeed === "all" ? "all" : mobileFeed === "30" ? "30" : "10";
  const currentPath = `${baseAppPath}${feedMode !== "10" ? `&feed=${encodeURIComponent(feedMode)}` : ""}`;
  const feedSource = Array.isArray(filteredRows) ? filteredRows : rows;
  const feedLimit = feedMode === "all" ? feedSource.length : feedMode === "30" ? 30 : 10;
  // V22.9.40 A4(감사 H11): 지출자 이름은 나간 참여자(사용자 행 이름)까지 담은 spenderMembers 로 찾는다. 선택지·인원은 members 그대로.
  const feedRows = feedSource.slice(0, feedLimit).map((row) => ({ ...row, __spenderMembers: spenderMembers, __canEditSpender: appIsManager }));
  // V22.9.137 U-12: 거래 행의 지출자는 구성원이 둘 이상일 때, 또는 그 행의 지출자가 지금 구성원이 아닐 때(나간 사람 — 이름이 있어야 누구 기록인지 안다)만 쓴다.
  // 혼자 쓰는 가계부의 행마다 붙던 ‘지출자 (내 이름)’ 줄이 빠진다. 홈 최근 내역과 거래내역 탭이 같은 규칙이다.
  // 구성원은 지출자로 고를 수 있는 사람(memberCanBeSpender — 승인 대기·차단 제외)으로 센다: 승인 대기 한 명이 혼자 쓰는 가계부의 행마다 이름을 다시 붙이지 않게.
  const homeMemberIds = new Set(safeArray(members).filter(memberCanBeSpender).map((member) => String(member.user_id)));
  const homeShowSpender = (row) => homeMemberIds.size >= 2 || (!!row?.user_id && !homeMemberIds.has(String(row.user_id)));
  const todayStr = formatDate(nowKstDate());
  const todaySpend = rows.filter((r) => r.type !== "income" && String(r.transaction_date || "") === todayStr).reduce((a, r) => a + Number(r.amount || 0), 0);
  // 오늘 날짜의 지출 기록이 있는지 — 쓴 돈과 돌아온 돈이 같아 합이 0원인 날을 ‘아직 없어요’ 라 하지 않는다(V22.9.150 적용분 재검토).
  const todayHasSpend = rows.some((r) => r.type !== "income" && String(r.transaction_date || "") === todayStr);
  const isCurrentMonth = todayStr.slice(0, 7) === month;
  // 서버 기본값은 이미 이번 달이다(validMonth(...) || currentMonthKst()).
  // 문제는 URL 에 month 가 한 번 박히면 앱 내부 링크가 그 달을 계속 물고 다니는 것이라
  // 되돌아올 길만 만들어 준다. 서버가 특정 달로 리다이렉트하게 만들지는 않는다(공유링크가 깨진다).
  const appCurrentMonth = currentMonthKst();
  const backToCurrentMonthParams = new URLSearchParams(appParams);
  backToCurrentMonthParams.set("month", appCurrentMonth);
  // V22.9.34 2차 점검 U02: 다른 달의 날짜(date)는 이번 달에 맞지 않아 빼고, 보던 거래내역 탭은 유지한다.
  backToCurrentMonthParams.delete("date");
  if (focusTab === "transactions") backToCurrentMonthParams.set("tab", "transactions");
  const backToCurrentMonthPath = `/app?${backToCurrentMonthParams.toString()}`;
  // V22.9.118 U-18: 바로 앞·뒤 달일 때만 ‘지난달/다음 달’, 그 밖에는 달 이름(해가 다르면 해까지)으로 적는다.
  const [viewYear, viewMonthNo] = String(month).split("-").map(Number);
  const [nowYear, nowMonthNo] = String(appCurrentMonth).split("-").map(Number);
  const monthGap = (viewYear * 12 + viewMonthNo) - (nowYear * 12 + nowMonthNo);
  const monthAwayLabel = !Number.isFinite(monthGap) || Math.abs(monthGap) === 1
    ? (month < appCurrentMonth ? "지난달 보는 중" : "다음 달 보는 중")
    : (viewYear === nowYear ? `${viewMonthNo}월 보는 중` : `${viewYear}년 ${viewMonthNo}월 보는 중`);
  // V22.9.34 2차 점검 U02: 머리글의 달·가계부 선택은 보던 탭·필터·보기를 유지한다. 그 달에만 맞는 날짜(date)는 뺀다.
  const monthNavHidden = [
    ...[...appParams.entries()].filter(([key]) => !["month", "household_id", "date"].includes(key)),
    ...(focusTab === "transactions" ? [["tab", "transactions"]] : []),
    // V22.9.173: 고르기 화면에서 달을 옮겨도 고르기 화면이다.
    ...(bulkPickHtml ? [["pick", "1"]] : []),
    // V22.9.150: 고르지 않은 홈은 소비 흐름이 접혀 있어 ‘일별’ 도 고른 값이다 — 달을 옮겨도 그대로 둔다.
    ...(trendView ? [["trend", trendView]] : []),
    ...(mobileFeed === "all" || mobileFeed === "30" ? [["feed", mobileFeed]] : []),
  ].map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}"/>`).join("");
  const monthAwayHtml = isCurrentMonth
    ? ""
    : `<div class="appMonthAway"><span class="appMonthAwayBadge">${escapeHtml(monthAwayLabel)}</span><a class="appMonthAwayGo" href="${escapeHtml(backToCurrentMonthPath)}">이번 달로 이동</a></div>`;
  const daysInThisMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const remainDays = isCurrentMonth ? Math.max(1, daysInThisMonth - Number(todayStr.slice(8, 10)) + 1) : 0;
  const remainBudgetAmt = Math.max(0, Number(budget.totalBudget || 0) - Number(budget.budgetedExpense ?? budget.expense ?? 0));
  const dailyAllowanceAmt = (isCurrentMonth && budget.totalBudget) ? Math.floor(remainBudgetAmt / remainDays) : 0;
  // V22.9.89 U-01(V2): 오늘 쓴 돈은 한도 안이면 초록(수입 색)을 쓰지 않는다. 넘으면 "하루 한도를 넘었어요"를 경고 글자색의 글로 적고(V22.9.150 부터 금액은 본문색 — 색만으로
  // 알리지 않음), 0원이면 "아직 없어요"다. 한도 안의 본문색 지정은 셸 CSS 를 바꿔야 해 다음 판(1년 캐시 주소 갱신)에서 한다.
  // 넘었는지는 오늘 아침의 하루 한도(오늘 직접 적은 예산 분류 지출을 되돌린 남은 예산 ÷ 남은 날)와 그 지출로 견준다(V22.9.89 독립 검토).
  // 위 dailyAllowanceAmt 는 오늘 쓴 돈을 이미 뺀 앞으로의 하루 금액이라, 안내받은 하루 금액만큼만 써도 넘었다고 했다.
  // 예산을 정하지 않은 분류의 지출과 정기 자동 기록(월세 등)은 하루 한도와 견주지 않는다(금액 칸은 그대로 오늘 쓴 돈 전부다).
  const todayBudgetRange = budgetCategoryScope(budgets);
  const todayOwnBudgeted = rows.filter((r) => r.type !== "income" && String(r.transaction_date || "") === todayStr && !isRecurringSourceRow(r) && todayBudgetRange.includes(r.category)).reduce((a, r) => a + Number(r.amount || 0), 0);
  const todayStartRemainAmt = Math.max(0, Number(budget.totalBudget || 0) - (Number(budget.budgetedExpense ?? budget.expense ?? 0) - todayOwnBudgeted));
  const todayStartAllowanceAmt = (isCurrentMonth && budget.totalBudget) ? Math.floor(todayStartRemainAmt / remainDays) : 0;
  const todayOk = todayStartAllowanceAmt ? todayOwnBudgeted <= todayStartAllowanceAmt : true;
  // V22.8.88 통합 작업지시서 M3(하루 환산). 계산은 이미 위에 있었다 — remainDays 는
  // 오늘을 포함하고(8월 8일이면 24일) Math.max(1,…) 로 묶여 있어 마지막 날에도 0으로
  // 나누지 않는다. 없던 것은 그 값을 사람에게 보여 주는 자리였다. 지금까지 이 숫자는
  // "오늘 쓴 돈"의 글자색을 고르는 데만 쓰이고 화면에 나온 적이 없다.
  // 새 질의는 없다 — budget 과 rows 는 이미 위에서 받아 둔 값이다.
  const budgetOverAmt = Math.max(0, Number(budget.budgetedExpense ?? budget.expense ?? 0) - Number(budget.totalBudget || 0));
  // V22.9.79 V76 W-7: 하루 계획 아래 한 줄은 예산 알림·알림센터와 같은 월말 예상(monthSpendingOutlook, 예산 분류 범위)으로
  // 말한다 — 오늘까지 기록 + 남은 고정지출·정기지출 + 남은 날 예상(이미 적힌 고정지출은 속도에 넣지 않음). 예전 "이 속도면"은
  // 하루 평균 × 그 달 일수라 1일에 적힌 월세가 부풀고, 아직 안 적힌 고정지출은 빠졌다. 규칙·정기 항목은 위에서 이미 읽은 값이다
  // (추가 조회 없음). 예산이 바닥나는 날도 같은 근거로 센다.
  const homeOutlook = isCurrentMonth && Number(budget.totalBudget || 0) ? monthSpendingOutlook({ month, rows, today: todayStr, recurring, plans: reservePlans, budgets, scope: "budgeted", refundDeductions, members }) : null;
  // 고정지출 규칙을 못 읽은 달(partial)에는 남는 돈을 부풀려 말하지 않도록 이 한 줄을 쓰지 않는다(‘앞으로 나갈 돈’ 카드가 확인 불가를 알린다).
  const homeOutlookBudget = homeOutlook && !homeOutlook.partial ? homeOutlook.budget : null;
  const homeOutlookDiff = homeOutlookBudget ? homeOutlookBudget.diff : null;
  // V22.9.89 U-03(디자인 작업 지시서 V2): 이 줄은 예산을 정한 분류만 본다(scope budgeted). 무엇이 남는지(예산)를 말하고,
  // 추정치는 §5-2 대로 반올림해 ‘약’을 붙인다(approxWon). 예전 "월말 예상대로면 888,893원이 남아요"는 분석의 ‘월말 예상 지출’
  // (전체 분류 + 아직 안 나간 월세)과 반대로 읽혔다.
  const dailyPlanNote = homeOutlookDiff == null ? ""
    : homeOutlookDiff > 0
      ? (homeOutlookBudget.runOutDay && homeOutlookBudget.runOutDay > homeOutlook.elapsedDays ? `이대로면 예산이 ${homeOutlookBudget.daysEarly}일 먼저 끝나요` : `이대로면 월말에 예산을 ${approxWon(homeOutlookDiff)} 넘어요`)
      : homeOutlookDiff < 0 ? `이대로면 월말에 예산이 ${approxWon(-homeOutlookDiff)} 남아요` : "";
  // 예산에 넣지 않은 분류의 정기 항목이 이번 달에 아직 안 나갔으면 한 줄을 더한다(위 문장의 ‘남는 예산’과 따로 나가는 돈).
  // 월말 문장에 붙는 줄이라 그 문장이 없는 달(예산을 넘었거나 다 씀)에는 쓰지 않는다(아래 dailyPlanHtml).
  // 금액은 정해진 값이라 반올림하지 않는다. 계산은 월말 예상이 이미 나눠 둔 값(outsidePendingRules·outsideReservePlans)이다.
  const homeOutsideItems = homeOutlookBudget ? [
    ...safeArray(homeOutlook.notYetRecorded?.outsidePendingRules).map((rule) => ({ name: rule.memo || rule.category || "정기 항목", amount: Number(rule.amount || 0) })),
    ...safeArray(homeOutlook.notYetRecorded?.outsideReservePlans).map((entry) => ({ name: entry.plan?.name || "정기 항목", amount: Number(entry.plan?.amount || 0) })),
  ].filter((item) => item.amount > 0) : [];
  const homeOutsideTotal = homeOutsideItems.reduce((sum, item) => sum + item.amount, 0);
  const homeOutsideNote = homeOutsideItems.length
    ? `예산에 안 넣은 ${homeOutsideItems[0].name}${homeOutsideItems.length > 1 ? ` 등 ${homeOutsideItems.length}건` : ""} ${numberWithCommas(homeOutsideTotal)}원은 따로 나가요`
    : "";
  // 하루 계획 줄(dailyPlanHtml)은 카드 머리의 사용률(displayBudgetPercent)과 같은 값으로 말하므로 아래 budgetUsedRatio 뒤에서 만든다(V22.9.86 T-12).
  const freqMap = Object.create(null);
  for (const r of rows) {
    if (r.type === "income") continue;
    const label = String(r.memo || r.raw_text || "").trim().slice(0, 12);
    if (!label) continue;
    const key = label.toLowerCase();
    if (!freqMap[key]) freqMap[key] = { label, category: r.category || "", payment: r.payment_method || "", count: 0 };
    freqMap[key].count += 1;
    if (r.category) freqMap[key].category = r.category;
    if (r.payment_method) freqMap[key].payment = r.payment_method;
  }
  // V22.9.138 U-16(작업 지시서 7단계): 자주 쓰는 칩은 한 줄 가로 넘기기라 다섯 개까지다(옛 여섯 개 — 시트에서 두 줄을 차지했다).
  const freqChips = Object.values(freqMap).filter((c) => c.count >= 2).sort((a, b) => b.count - a.count).slice(0, 5);
  const defaultChips = [
    { label: "점심", category: "외식", payment: "" },
    { label: "커피", category: "카페/간식", payment: "" },
    { label: "쿠팡", category: "쇼핑", payment: "" },
    { label: "병원", category: "의료/병원", payment: "" },
    { label: "마트", category: "장보기", payment: "" },
  ];
  const inputChips = (freqChips.length >= 3 ? freqChips : defaultChips).map((c) => `<button type="button" data-memo="${escapeHtml(c.label)}" data-cat="${escapeHtml(c.category || "")}" data-pay="${escapeHtml(c.payment || "")}">${escapeHtml(c.label)}${c.count ? `<em>${numberWithCommas(c.count)}</em>` : ""}</button>`).join("");
  const payFreq = Object.create(null);
  // V22.9.76: 결제수단 칩은 지출 기록에서만 고른다. 월급이 들어오는 통장이 결제수단 첫 칩으로 올라왔다.
  for (const r of rows) { if (r.type === "income") continue; const pm = String(r.payment_method || "").trim(); if (pm) payFreq[pm] = (payFreq[pm] || 0) + 1; }
  const payChips = Object.entries(payFreq).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([pm]) => `<button type="button" data-pay-only="${escapeHtml(pm)}">${escapeHtml(pm)}</button>`).join("");
  const feedLabel = feedMode === "all" ? `전체 ${feedSource.length}건` : `최근 ${Math.min(feedLimit, feedSource.length)}건`;
  const feedLinks = `<div class="feedControls"><span>${escapeHtml(feedLabel)} 표시 중${hasMobileFilter ? ` · 필터 적용 ${numberWithCommas(feedSource.length)}건` : ""}</span><a class="${feedMode === "10" ? "active" : ""}" href="${escapeHtml(baseAppPath)}#feed">최근 10건</a><a class="${feedMode === "30" ? "active" : ""}" href="${escapeHtml(`${baseAppPath}&feed=30`)}#feed">최근 30건</a><a class="${feedMode === "all" ? "active" : ""}" href="${escapeHtml(`${baseAppPath}&feed=all`)}#feed">전체 조회</a></div>`;
  // ── 일/주/월 트렌드 토글 (P3-⑧) ────────────────────────────────────
  // 세 렌더 함수는 호출만 한다(내부 로직 변경 금지). 서버측 링크 전환으로 한 번에 하나만 그린다 —
  // 스크립트 없이도 동작하고, 고른 사람만 그 비용을 낸다.
  // V22.9.150: 고르지 않은 홈은 접힌 칸에 탭과 안내 한 줄만 싣는다(날마다 쌓인 흐름은 머리 카드 그래프가 늘 보인다 — 홈 HTML 35 KiB 예산).
  // ‘일별’ 은 고르면 예전처럼 그린다 — 날마다 그날 기록으로 들어가는 링크가 여기에만 있다(V150 Codex 22).
  const trendDrillBase = `/app?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}`;
  const trendTabPath = (key) => {
    const params = new URLSearchParams(appParams);
    params.set("trend", key);
    return `/app?${params.toString()}#homeTrend`;
  };
  const trendTabs = [["daily", "일별"], ["weekly", "주별"], ["monthly", "월별"]]
    .map(([key, label]) => trendView === key
      ? `<span class="homeTrendOn" aria-current="true">${label}</span>`
      : `<a href="${escapeHtml(trendTabPath(key))}">${label}</a>`)
    .join("");
  // V22.9.79 V44 D-16: ‘주별’ 탭은 요일별 합계(renderWeekdayTrend)가 아니라 그 달의 주별 합계를 그린다. 요일별은 종합 리포트에 있다.
  const trendBody = trendView === "daily"
    ? renderReadableDailyTrend(rows, month, trendDrillBase)
    : trendView === "monthly"
      ? renderMonthlySeriesChart(monthlyTrend)
      : trendView === "weekly"
        ? renderWeeklyTrend(rows, month)
        : `<p class="homeTrendHint">보고 싶은 기간을 고르면 그래프가 열립니다.</p>`;
  const homeTrendHtml = `<div class="homeTrend" id="homeTrend"><div class="homeTrendSeg">${trendTabs}</div><div class="homeTrendPanel">${trendBody}</div></div>`;

  // V22.9.137 U-13: 여기 있던 ‘수입 대비 사용’ 게이지(P3-①, 옛 homeMetrics 첫 칸)는 ‘이번 달 요약’ 카드(renderHomeSummaryCard)가 대신한다 —
  // 요약 카드가 지출과 수입을 함께 적는다(작업 지시서 7단계 U-13 ‘수입 대비 사용, 들어온 돈, 나간 돈을 대신한다’).

  // ── 정기 수입·지출 진입 요약 (P1-A) ──────────────────────────────────
  // 홈에 박혀 있던 고정지출 입력폼을 걷어내고 /reserve-plans 로 보내는 카드만 남긴다.
  // 집계는 기존 reserveDashboard 를 호출만 한다(로직 변경 없음).
  const homeReserve = reserveDashboard(reservePlans);
  const homeReserveCount = safeArray(reservePlans).length;
  const homeReserveHref = `/reserve-plans?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}`;
  // 정기항목은 이번 달을 볼 때만 불러온다(과거 달에서 질의를 늘리지 않으려는 기존 판단).
  // 안 불러온 달에서 "없음" 이라고 말하면 거짓이 되므로 건수를 단정하지 않는다.
  // V22.9.78 감사 V76 W-5: 리포트 넷째 카드(앞으로 나갈 돈)는 반영 대기 고정지출과 이번 달 남은 정기지출을 한 번씩만 더한다.
  // 아래에서 rows 가 최근 내역용 필터 결과로 바뀌므로 그 전에 그 달 전체 기록으로 센다(이미 기록된 고정지출을 빼는 데 쓴다).
  const homeUpcoming = homeUpcomingOut({ month, today: todayStr, rows, plans: reservePlans, recurring, members });
  // V22.9.89 U-07(V2, 사용자 결정 D-9 2026-10-29: 정기 수입·지출 = 매월 고정적으로 나가거나 들어오는 돈의 기록): 첫 줄은 매달 자동 기록
  // (accountbook_recurring) 합, 둘째 줄은 이번 달 아직 안 나간 항목(‘앞으로 나갈 돈’과 같은 homeUpcomingOut 대기 목록), 셋째 줄은
  // 납부·입금 일정(reserve_plans) 가운데 가장 가까운 것이다. 예전에는 납부·입금 일정만 세서 매달 나가는 월세 650,000원이 빠지고
  // "1건 · 매월 100,000원 준비 · 다가오는 납부 없음"이었다. 지난달·다음 달은 정기 항목을 읽지 않으므로(reserveLoaded) 금액을 단정하지 않는다.
  // V22.9.79 V78 S-2: 정기 항목을 못 읽었으면(null) ‘등록 없음’이라고 하지 않는다(‘앞으로 나갈 돈’ 카드는 확인 불가).
  const homeReserveUnread = reserveLoaded && (!Array.isArray(reservePlans) || !Array.isArray(recurring));
  const homeRecurringOn = reserveLoaded && Array.isArray(recurring) ? recurring.filter((rule) => rule && !(rule.is_active === false || String(rule.is_active) === "false") && Number(rule.amount || 0) > 0) : [];
  const homeRecurringIsIn = (rule) => String(rule.type || "expense") === "income";
  const homeRecurringOutCount = homeRecurringOn.filter((rule) => !homeRecurringIsIn(rule)).length;
  const homeRecurringOutTotal = homeRecurringOn.filter((rule) => !homeRecurringIsIn(rule)).reduce((sum, rule) => sum + Number(rule.amount || 0), 0);
  const homeRecurringInTotal = homeRecurringOn.filter(homeRecurringIsIn).reduce((sum, rule) => sum + Number(rule.amount || 0), 0);
  const homePendingFixed = safeArray(homeUpcoming.pendingFixed);
  const homeReserveHeadline = !reserveLoaded
    ? "이번 달 기준으로 관리해요"
    : homeReserveUnread
      ? "정기 항목을 불러오지 못했어요"
      : homeRecurringOn.length
        ? `매달 나감 ${numberWithCommas(homeRecurringOutTotal)}원 · 들어옴 ${numberWithCommas(homeRecurringInTotal)}원`
        : homeReserveCount ? "매달 자동 기록은 아직 없어요" : "아직 등록한 항목이 없어요";
  // V22.9.164 W8(AGY 검토 D C5-a = V150:F-43): 지출자가 기록할 수 없는 사람(나간 구성원 등)인 정기 지출만 남으면 대기 목록(pendingFixed)은 비지만 그 규칙은
  // 반영되지 않은 채다 — 예전에는 ‘모두 기록됐어요’ 라 하고 같은 화면의 요약 카드는 ‘지출자 확인 필요 1건’ 이라 했다. 그때는 요약 카드와 같은 말을 적는다
  // (같은 homeUpcomingOut 의 spenderCheckCount — 참여자 목록을 읽었을 때만 있다).
  const homeSpenderCheckCount = Math.max(0, Number(homeUpcoming.spenderCheckCount || 0));
  const homePendingText = homeRecurringOutCount
    ? (homePendingFixed.length
      ? `이번 달 아직 안 나감 ${numberWithCommas(homePendingFixed.length)}건(${homePendingFixed[0].memo || homePendingFixed[0].category || "정기 항목"} · ${Number(homePendingFixed[0].day_of_month || 1)}일)`
      : homeSpenderCheckCount ? `지출자 확인 필요 ${numberWithCommas(homeSpenderCheckCount)}건` : "이번 달 나갈 항목은 모두 기록됐어요")
    : "";
  // V22.9.87 V86:V-9(사용자 결정 2026-10-29): T-12 로 SMART NOTICE 띠가 빠지며 홈에서 사라진 ‘가장 가까운 정기 항목’ 한 건을 적는다.
  // 알림 기간이면 말은 알림센터 제목과 같다(‘통신비 납부 4일 전’·‘직무수당 입금 오늘’). 같은 날이면 옛 띠처럼 지출을 먼저 말한다.
  // 알림 기간 밖이면 가장 가까운 납부·입금 날짜를 적는다(올해면 ‘8월 1일’, 아니면 ‘2027년 8월’).
  const homeReserveNextOut = homeReserve.upcomingExpense[0];
  const homeReserveNextIn = homeReserve.upcomingIncome[0];
  const homeReserveNext = homeReserveNextOut && (!homeReserveNextIn || Number(homeReserveNextOut.days_left) <= Number(homeReserveNextIn.days_left)) ? homeReserveNextOut : homeReserveNextIn;
  const homeReserveNextIsOut = !!homeReserveNext && homeReserveNext === homeReserveNextOut;
  const homeReserveNearest = homeReserve.statuses[0];
  const homeReserveDueLabel = (due = "") => /^\d{4}-\d{2}-\d{2}$/.test(due) ? (due.slice(0, 4) === todayStr.slice(0, 4) ? `${Number(due.slice(5, 7))}월 ${Number(due.slice(8, 10))}일` : `${due.slice(0, 4)}년 ${Number(due.slice(5, 7))}월`) : "";
  const homeReserveNextText = homeReserveNext
    ? `${homeReserveNext.plan?.name || (homeReserveNextIsOut ? "정기지출" : "정기 수입")} ${homeReserveNextIsOut ? "납부" : "입금"} ${Number(homeReserveNext.days_left) > 0 ? `${homeReserveNext.days_left}일 전` : "오늘"}`
    : homeReserveNearest ? `${homeReserveNearest.plan?.name || "정기 항목"} ${homeReserveDueLabel(String(homeReserveNearest.due_date || ""))}`.trim() : "";
  const homeScheduleText = homeReserveCount ? `${METRIC_LABELS.reserveSchedule.label} ${numberWithCommas(homeReserveCount)}건${homeReserveNextText ? ` · ${homeReserveNextText}` : ""}` : "";
  const homeReserveSubs = !reserveLoaded
    ? ["세금·보험처럼 큰돈이 나가는 달을 미리 준비합니다"]
    : homeReserveUnread
      ? ["새로고침하면 다시 불러와요"]
      : homeRecurringOn.length || homeReserveCount
        ? [homePendingText, homeScheduleText].filter(Boolean)
        : ["월세·구독료·월급처럼 매달 같은 돈을 등록해 보세요"];
  // V22.9.150 홈 개편: 이번 달에 아직 나가지 않은 정기 항목이 있으면 이 카드 대신 ‘앞으로 나갈 돈’ 카드(home-v2-render)가 선다. 이 카드는 그 밖(항목 없음·못 읽음·다른 달)에 그대로 쓴다.
  const homeReserveCard = `<a class="homeReserveCard" href="${escapeHtml(homeReserveHref)}"><div class="homeReserveCopy"><span class="homeReserveEyebrow">${METRIC_LABELS.recurring.label}</span><b>${escapeHtml(homeReserveHeadline)}</b>${homeReserveSubs.map((line) => `<small>${escapeHtml(line)}</small>`).join("")}</div><span class="homeReserveGo" aria-hidden="true">관리 →</span></a>`;

  // ── 거래내역 전용 탭 (tab=transactions) ────────────────────────────────
  // 새 라우트를 만들지 않고 같은 함수 안에서 갈라진다. 서버 필터는 홈과 공유하는
  // filterMobileTransactionRows 결과(feedSource)를 그대로 쓰고 로직을 건드리지 않는다.
  const txAll = feedSource;
  const txPageSize = 50;
  const txTotalPages = Math.max(1, Math.ceil(txAll.length / txPageSize));
  const txCurrentPage = Math.min(Math.max(1, Number(txPage) || 1), txTotalPages);
  const txStart = (txCurrentPage - 1) * txPageSize;
  const txRows = txAll.slice(txStart, txStart + txPageSize).map((row) => ({ ...row, __spenderMembers: spenderMembers, __canEditSpender: appIsManager }));
  const txPagePath = (page) => {
    const params = new URLSearchParams(appParams);
    params.set("tab", "transactions");
    if (page > 1) params.set("page", String(page));
    return `/app?${params.toString()}`;
  };
  // 분류는 자유 입력(datalist)과 함께 select 도 제공한다. 모바일과 카카오 파서
  // 양쪽에서 고르는 편이 확실하다.
  const txCategorySelect = `<label class="txPickLabel"><span>분류로 보기</span><select name="category">${[`<option value="">분류 전체</option>`, ...categoryOptions.map((name) => `<option value="${escapeHtml(name)}"${normalizeText(name) === normalizeText(filterCategory) ? " selected" : ""}>${escapeHtml(name)}</option>`)].join("")}</select></label>`;
  const txSums = txAll.reduce((acc, r) => {
    if (r.type === "income") acc.income += Number(r.amount || 0);
    else acc.expense += Number(r.amount || 0);
    return acc;
  }, { income: 0, expense: 0 });
  const txPager = txTotalPages > 1
    ? `<nav class="txPager" aria-label="거래내역 페이지">${txCurrentPage > 1 ? `<a href="${escapeHtml(txPagePath(txCurrentPage - 1))}">‹ 이전</a>` : `<span aria-disabled="true">‹ 이전</span>`}<b>${txCurrentPage} / ${txTotalPages}</b>${txCurrentPage < txTotalPages ? `<a href="${escapeHtml(txPagePath(txCurrentPage + 1))}">다음 ›</a>` : `<span aria-disabled="true">다음 ›</span>`}</nav>`
    : "";

  const mobileFilterForm = `<form class="mobileFilterForm" method="get" action="/app"><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/>${homeView === "calendar" ? `<input type="hidden" name="view" value="calendar"/>` : ""}<input name="q" value="${escapeHtml(filterQ)}" placeholder="내용·금액·이름·결제수단" aria-label="내역 필터 검색어"/><div class="filterQuick"><select name="type"><option value="all"${filterType === "all" ? " selected" : ""}>수입·지출 전체</option><option value="expense"${filterType === "expense" ? " selected" : ""}>지출만</option><option value="income"${filterType === "income" ? " selected" : ""}>수입만</option></select><select name="quality"><option value="all"${filterQuality === "all" ? " selected" : ""}>정리상태 전체</option><option value="missing_any"${filterQuality === "missing_any" ? " selected" : ""}>정리 필요</option><option value="missing_category"${filterQuality === "missing_category" ? " selected" : ""}>미분류</option><option value="missing_payment"${filterQuality === "missing_payment" ? " selected" : ""}>결제수단 미입력</option></select></div><details class="filterAdvanced"${filterDate || filterCategory || filterPayment ? " open" : ""}><summary>날짜·분류·결제수단</summary><div class="filterAdvancedGrid"><input type="date" name="date" value="${escapeHtml(filterDate)}"/><input name="category" list="categoryList" value="${escapeHtml(filterCategory)}" placeholder="분류"/><input name="payment_method" list="paymentList" value="${escapeHtml(filterPayment)}" placeholder="결제수단"/></div></details><div class="filterQuick"><button type="submit">필터 적용</button><a href="${escapeHtml(resetAppPath)}#feed">초기화</a></div></form>`;

  // 필터를 걸어도 거래내역 탭에 남아 있어야 한다(tab hidden). 분류 select 도 얹는다.
  // V22.9.34 2차 점검 B10: select 와 직접 입력이 같은 이름(category)이면 직접 입력이 무시됐다. 거래내역 탭의
  // 직접 입력은 category_text 로 보내고 서버가 우선한다. 고른 분류가 목록에 있으면 select 에, 없으면 입력칸에 보인다.
  const filterCategoryIsOption = categoryOptions.some((name) => normalizeText(name) === normalizeText(filterCategory));
  // V22.9.173(V171:F-28): 바꿀 글은 함수로 넘긴다 — 글로 넘기면 분류 이름 속 ‘$$’·‘$&’ 가 replace 의 특수 꼴로 읽혀, ‘현장$$비품’ 이 ‘현장$비품’ 이 되어 골라도
  // 걸러지지 않았다.
  const txFilterForm = mobileFilterForm
    .replace('action="/app">', 'action="/app"><input type="hidden" name="tab" value="transactions"/>')
    .replace(">수입만</option>", `>수입만</option>${settledTypeOptionsV229173(settledTab)}`)
    .replace('<details class="filterAdvanced"', () => `${txCategorySelect}<details class="filterAdvanced"`)
    .replace(`<input name="category" list="categoryList" value="${escapeHtml(filterCategory)}"`, () => `<input name="category_text" list="categoryList" value="${escapeHtml(filterCategoryIsOption ? "" : filterCategory)}"`)
    .replace(`href="${escapeHtml(resetAppPath)}#feed"`, () => `href="${escapeHtml(`${resetAppPath}&tab=transactions`)}"`);
  // V22.8.92 (7.2): 자주 쓰는 필터는 한 줄 칩 바로 먼저 보이고, 나머지 조건은
  // 접어 둔다. 그리드 폼 하나만 두면 390px 에서 가로로 넘쳤다. 칩은 GET 링크라
  // JS 가 없어도 그대로 동작하고, 접힌 폼 안에 기존 조건이 전부 남는다.
  const txChipPath = (patch) => {
    const base = { type: filterType, quality: filterQuality, ...patch };
    const params = new URLSearchParams();
    params.set("month", month);
    if (householdId) params.set("household_id", householdId);
    params.set("tab", "transactions");
    if (filterQ) params.set("q", filterQ);
    if (filterDate) params.set("date", filterDate);
    if (filterCategory) params.set("category", filterCategory);
    if (filterPayment) params.set("payment_method", filterPayment);
    if (base.type && base.type !== "all") params.set("type", base.type);
    if (base.quality && base.quality !== "all") params.set("quality", base.quality);
    return `/app?${params.toString()}`;
  };
  const txChipBar = `<nav class="txChipBar" aria-label="거래내역 빠른 필터">${[
    ["전체", { type: "all", quality: "all" }, filterType === "all" && filterQuality === "all"],
    ...(settledTab?.chips || []),
    ["지출만", { type: "expense" }, filterType === "expense"],
    ["수입만", { type: "income" }, filterType === "income"],
    ["정리 필요", { quality: "missing_any" }, filterQuality === "missing_any"],
    ["미분류", { quality: "missing_category" }, filterQuality === "missing_category"],
    ["결제수단 미입력", { quality: "missing_payment" }, filterQuality === "missing_payment"],
  ].map(([label, patch, on]) => `<a class="txChip${on ? " isOn" : ""}" href="${escapeHtml(txChipPath(patch))}"${on ? ` aria-current="true"` : ""}>${escapeHtml(label)}</a>`).join("")}</nav>`;
  const txEmpty = focusTab === "transactions" && !txRows.length ? renderMobileTransactionEmptyState(rows, { type: filterType, quality: filterQuality, q: filterQ, date: filterDate, category: filterCategory, payment_method: filterPayment, settledOf: settledTab?.of }, appParams, appCanWrite, true, isCurrentMonth) : "";
  // V22.9.173: 소유자·관리자이고 이 달에 지출이 있으면 [여러 건 고르기]. 보던 조건을 그대로 들고 간다(혼자 쓰는 가계부에도 둔다 — 정산 완료 표시는 혼자서도 쓴다).
  const txPickHtml = settledTab?.canPick && rows.some((row) => row.type !== "income") ? `<a class="txTabHome txTabPick" href="${escapeHtml(`${txChipPath({})}&pick=1`)}">여러 건 고르기</a>` : "";
  const txViewHtml = bulkPickHtml || `<section class="txTabHead" data-count="${txAll.length}" data-income="${txSums.income}" data-expense="${txSums.expense}"><div><h2 id="abTxResults" tabindex="-1">거래내역</h2><p>${numberWithCommas(txAll.length)}건${hasMobileFilter ? " · 필터 적용" : ""} · <span style="white-space:nowrap">수입 ${numberWithCommas(txSums.income)}원</span> · <span style="white-space:nowrap">지출 ${numberWithCommas(txSums.expense)}원</span></p></div>${txPickHtml ? `<div style="display:flex;flex:none;gap:8px">${txPickHtml}` : ""}<a class="txTabHome" href="${escapeHtml(resetAppPath)}">홈으로</a>${txPickHtml ? "</div>" : ""}</section>${txChipBar}<section class="txTabFilter"><details class="txFilterMore"${hasMobileFilter && !(filterSettled && filterQuality === "all" && !filterQ && !filterDate && !filterCategory && !filterPayment) ? " open" : ""}><summary>날짜 · 분류 · 결제수단 · 검색어로 좁히기</summary>${txFilterForm}<input id="v8Search" placeholder="이 페이지에서 빠른 검색"/></details></section>${settledListNoticeV229173(settledTab)}<section class="txTabList">${txRows.length ? `<div id="v8Feed">${renderV8TxDayGroups(txRows, `${currentPath}&tab=transactions`, appCanEditRow, [], false, txAll, { showSpender: homeShowSpender, settledOf: settledTab?.states.size ? settledTab.of : null })}</div>` : txEmpty}${txPager}</section>`;
  const hidden = `<input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="return_to" value="${escapeHtml(currentPath)}"/>`;
  const today = formatDate(nowKstDate());
  const quickInputDate = filterDate || today;
  const calendarBaseQs = householdId ? `household_id=${encodeURIComponent(householdId)}` : "";
  // V22.9.137 U-13: 캘린더로 가는 길은 홈 가운데의 큰 단추(.homeCalendarToggle, 390폭 48px) 대신 ‘최근 내역’ 머리 오른쪽의 링크다(같은 주소).
  // 캘린더를 연 홈(view=calendar)은 예전처럼 그 자리(요약 카드 아래)에 캘린더를 그린다.
  const homeCalendarHtml = homeView === "calendar"
    ? renderHomeCalendarSection(calendarRows || rows, month, calendarBaseQs, filterDate)
    : "";
  const homeCalendarLink = homeView === "calendar"
    ? ""
    : `<a class="homeFeedCalendar" href="${escapeHtml(`/app?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}&view=calendar`)}#calendar">캘린더</a>`;
  const totalBudgetRow = budgets.find((b) => b.category === "__total");
  const activeSpenders = safeArray(members).filter(memberCanBeSpender);
  const defaultSpenderId = sessionUserId && activeSpenderExists(activeSpenders, sessionUserId) ? sessionUserId : (activeSpenders.length === 1 ? String(activeSpenders[0]?.user_id || "") : "");
  // V22.9.126 FC-7: 구성원이 고른 지출자는 서버가 말없이 본인으로 저장한다. 그래서 빠른 입력의 지출자 고르기는 소유자·관리자(appIsManager)에게만 그린다.
  const spenderOptions = renderSpenderOptions(members, defaultSpenderId, "지출자 선택");
  const todaySpent = todayExpense(rows);
  const weekSpent = lastNDaysExpense(rows, 7);
  const budgetCenter = budgetCenterSummary(rows, budgets, { refundDeductions });
  const budgetTotal = Number(budgetCenter.totalBudget || 0);
  // 분류별 예산만 잡은 달에는 그 분류들의 지출만 견준다(budgetSummary 와 같은 기준).
  const budgetUsed = Number(budget.budgetedExpense ?? stats.totals.expense ?? 0);
  // V22.9.76 감사 D-12: 예산이 없으면 '쓸 수 있는 돈'을 계산할 수 없다. 예전에는 수입−지출(음수도 됨)을 이 자리에
  // 보여 "이번 달 쓸 수 있는 돈 3,835,234원"처럼 읽혔다. 숫자 대신 "예산 미설정"을 보인다(아래 템플릿).
  const budgetRemaining = budgetTotal ? Math.max(0, budgetTotal - budgetUsed) : 0;
  // V22.9.87 V86:V-8(사용자 결정 2026-10-29): 지난달·다음 달을 볼 때도 카드 머리가 ‘이번 달 쓸 수 있는 돈’이라 무엇을 보는지 헷갈렸다.
  // 이번 달은 그대로, 지난달은 더 쓸 수 없는 돈이라 ‘N월 예산에서 남은 돈’, 다음 달은 ‘N월 쓸 수 있는 돈’이다. 해가 다르면 ‘YYYY년 N월’.
  const budgetMonthName = `${month.slice(0, 4) === todayStr.slice(0, 4) ? "" : `${month.slice(0, 4)}년 `}${Number(month.slice(5, 7))}월`;
  const budgetHeadLabel = isCurrentMonth ? "이번 달 쓸 수 있는 돈" : month < todayStr.slice(0, 7) ? `${budgetMonthName} 예산에서 남은 돈` : `${budgetMonthName} 쓸 수 있는 돈`;
  // V22.9.79 감사 V44 D-4: 분류별 예산이면 예산을 잡지 않은 분류의 지출(예: 장보기)은 사용률에 들지 않는다. 지출 옆에 따로 적는다.
  // V22.9.79 감사 V44 D-12: 예산이 없으면 ‘예산 사용률 0%’를 쓰지 않는다(아래 템플릿, 금액 자리는 이미 ‘예산 미설정’).
  // V22.9.89 U-02(V2 §5-1): 예산 카드 아래 줄은 ‘예산 ${총액}’ · ‘예산 쓴 돈’(예산을 정한 분류) 이고, 예산을 안 정한 분류의 지출은 둘째 줄
  // ‘예산 안 정한 지출’(옛 ‘예산 밖’)이다. 예전 ‘지출 319,100원’은 이번 달 지출(모든 분류 462,000원)과 이름이 같아 다른 화면과 어긋나 보였다.
  // 예산이 없으면 ‘예산 없음’과 ‘예산 안 정한 지출’(모든 지출)이다 — ‘예산 0원 · 예산 쓴 돈 N원’이라 하지 않는다.
  const budgetUncovered = budgetTotal && budget.basis === "category" ? Number(budget.uncoveredExpense || 0) : 0;
  const budgetPercent = budgetTotal ? Math.round((budgetUsed / budgetTotal) * 100) : 0;
  // 표기 숫자는 실제 사용률을 그대로 보여준다(207% 를 100% 로 깎으면 초과 사실이 가려진다). V22.9.150: 막대(게이지)는 흐름 그래프로 바뀌어 막대 너비 값은 없다.
  const displayBudgetPercent = Math.max(0, budgetPercent || 0);
  // 게이지는 100% 에서 멈추므로, 100% 와 384% 가 화면에서 똑같이 "가득 찬 막대"다.
  // 색까지 강조색이면 예산을 4배 쓴 달과 딱 맞춘 달이 구별되지 않는다 — 실제로
  // 384% 인 화면이 성공색으로 가득 차 있었고, 바로 아래 빨간 글씨는 "넘겼어요"라고
  // 말하고 있었다. 색이 글자와 반대말을 하면 사람은 색을 믿는다. 상태를 붙인다.
  const budgetGaugeState = !budgetTotal ? "" : budgetPercent > 100 ? " isOver" : budgetPercent >= 85 ? " isWarn" : "";
  // V22.8.93 (9.5): 퍼센트는 **비율**로 넘긴다. Intl 의 percent 스타일이 다시 100을
  // 곱하므로 26 을 넘기면 2,600% 가 된다. 화면 글자는 서버가 이미 완성해 두었고
  // (9.3), 이 값은 스크립트가 값을 굴릴 때만 쓰인다.
  const budgetUsedRatio = Math.round(Math.max(0, budgetPercent || 0)) / 100;
  // V22.9.86 T-12(디자인 작업 지시서 §3-6 속도 문장): 하루 계획 줄을 한 문장으로 말한다. 이번 달이 얼마나 지났는지(경과율 = KST 오늘 ÷ 그 달
  // 일수)와 예산을 얼마나 썼는지(카드 머리와 같은 반올림 사용률)를 견주고, 하루 금액은 위 dailyAllowanceAmt 그대로다.
  // - 홈의 SMART NOTICE 띠가 하던 예산 말(85%·100% 경고, ‘안정적’)은 이 문장이 맡아 띠를 뺐다. 정기 납부·입금 안내는 정기 항목 카드가 맡는다.
  // - 남은 예산이 딱 0원인 달은 지시서 세 갈래에 없다. ‘0원 넘었어요’·‘하루 0원’ 대신 ‘모두 썼어요’로 말한다.
  // - 지난달·다음 달은 문장 대신 ‘지난달 보는 중’ 배지를 따른다(예전 초과 줄은 지난달에도 ‘이번 달 예산을 넘겼어요’라고 했다).
  // - 게이지의 오늘 표시는 --ab-today 값(이번 달·예산이 있을 때만)으로 셸 CSS 가 그린다. 새 요소를 더하지 않는다.
  const monthElapsedPercent = isCurrentMonth ? Math.round((Number(todayStr.slice(8, 10)) / daysInThisMonth) * 100) : 0;
  const dailyAmountHtml = `<span data-ab-num="${dailyAllowanceAmt}" data-ab-num-unit="원">${numberWithCommas(dailyAllowanceAmt)}</span>원`;
  const budgetSpentAll = budgetOverAmt > 0 || !budgetRemaining;
  // V22.9.89 U-04(V2): 남은 날이 5일 이하이거나 하루 한도가 최근 7일 하루 평균의 3배를 넘으면 ‘하루 303,633원씩 쓰면 돼요’처럼
  // 쓸 수 없는 크기의 금액을 권하게 된다. 그때 예산이 넉넉하면(월말 예상이 예산 안, 못 읽으면 사용률 ≤ 경과율) 짧게 말하고,
  // 넘칠 위험이면 지금 문장을 쓰되 금액을 §5-2 대로 반올림한다. 최근 7일은 이 달 기록만 갖고 있어 7일 창이 이 달 안일 때(7일부터)만 본다.
  // 최근 7일에 지출이 없으면 견줄 속도가 없어 3배 조건을 보지 않는다(V2 수용 기준: 15일에는 지금 문장 유지).
  // V2 는 넉넉할 때 둘째 줄에 남은 예산을 두라고 했지만 카드 머리 큰 숫자가 이미 남은 예산이라 되풀이하지 않는다(둘째 줄은 U-03 월말 문장).
  const todayDayNum = isCurrentMonth ? Number(todayStr.slice(8, 10)) : 0;
  const recentWeekStart = todayDayNum >= 7 ? `${month}-${String(todayDayNum - 6).padStart(2, "0")}` : "";
  const recentWeekAvg = recentWeekStart ? rows.filter((r) => r.type !== "income" && r.transaction_date >= recentWeekStart && r.transaction_date <= todayStr).reduce((sum, r) => sum + Number(r.amount || 0), 0) / 7 : 0;
  const paceStretched = isCurrentMonth && !!dailyAllowanceAmt && (remainDays <= 5 || (recentWeekAvg > 0 && dailyAllowanceAmt > recentWeekAvg * 3));
  const paceRoomy = homeOutlookDiff == null ? displayBudgetPercent <= monthElapsedPercent : homeOutlookDiff <= 0;
  // V22.9.150(디자인 시스템 2판 홈): 속도 문장의 하루 금액에 형광펜 하나 — 카드에서 숫자 하나만 칠한다.
  const paceDailyText = `<mark>${paceStretched ? escapeHtml(approxWon(dailyAllowanceAmt)) : dailyAmountHtml}</mark>`;
  const paceSentenceHtml = budgetOverAmt > 0
    ? `예산을 ${numberWithCommas(budgetOverAmt)}원 넘었어요. 예산을 늘리거나 남은 기간 지출을 줄여 보세요.`
    : !budgetRemaining
      ? "예산을 모두 썼어요. 예산을 늘리거나 남은 기간 지출을 줄여 보세요."
      : paceStretched && paceRoomy
        ? `남은 ${remainDays}일, 예산이 넉넉해요.`
        : displayBudgetPercent <= monthElapsedPercent
          ? `이번 달의 ${monthElapsedPercent}%가 지났고 예산은 ${displayBudgetPercent}%만 썼어요. 하루 ${paceDailyText}씩 쓰면 돼요.`
          : `이번 달의 ${monthElapsedPercent}%가 지났는데 예산은 ${displayBudgetPercent}%를 썼어요. 남은 ${remainDays}일은 하루 ${paceDailyText} 안에서 써 보세요.`;
  // 세 갈래: 예산 없음(설정 안내 링크) · 이번 달이 아님(문장 없음) · 이번 달(속도 문장, 남는 예산이 있으면 월말 예상 한 줄).
  // V22.9.126 FC-5: 예산을 못 읽은 때(budgetReadFailed)는 예산이 없다고 하지 않는다 — 설정 안내 대신 아무것도 두지 않는다.
  const dailyPlanHtml = !budgetTotal
    ? budgetReadFailed ? "" : `<div class="homeDailyPlan homeDailyPlanEmpty"><a href="${escapeHtml(`/budgets?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}`)}">예산을 설정하면 하루 기준이 생겨요</a></div>`
    : !isCurrentMonth
      ? ""
      : `<div class="homeDailyPlan homePace${budgetSpentAll ? " homeDailyPlanOver" : ""}"><p>${paceSentenceHtml}</p>${!budgetSpentAll && dailyPlanNote ? `<small>${escapeHtml(dailyPlanNote)}</small>${homeOutsideNote ? `<small>${escapeHtml(homeOutsideNote)}</small>` : ""}` : ""}</div>`;
  // V22.8.93 (8.2): 저장하고 돌아온 화면에서 게이지가 **이전 값에서 출발해** 실제
  // 값으로 움직인다. 이전 값은 방금 저장한 기록을 사용액에서 빼면 나온다 — 새 질의도,
  // 쓰기 경로 변경도 필요 없다. 저장 직후가 아니거나 예산이 없으면 속성을 달지 않고,
  // 그때 게이지는 지금처럼 처음부터 실제 값에 있다.
  // V22.8.94 (8.4): 홈 구성. 설정이 없으면 기본 순서로 그린다 — 이 폴백이 정상
  // 경로다(설정 화면을 한 번도 연 적 없는 계정이 대다수).
  const homeLayoutHref = `/home-layout?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}`;
  const homeShortcutParts = {
    // V22.9.169 W-1(12-13 Codex UI·UX 연구): 쓸 수 있는 세션의 ‘입력 바로 기록’ 은 입력 바(.abEntryBar)처럼 빠른 입력을 여는 표시(data-ab-quick-open)를 단다.
    // 예전에는 같은 화면 링크(#add)만이라 899px 이하(시트가 #add 칸을 품어 본문에서 숨김 — body.abQuickSheetOnly)에서 눌러도 아무 일이 없었다.
    // 쓸 수 없는 세션은 입력 바가 없어 #add 칸(‘기록할 수 없어요’)이 보이므로 예전처럼 그 칸으로 간다. JS 가 없으면 둘 다 #add 로 간다.
    add: appCanWrite ? `<a href="#add" data-ab-quick-open><b>입력</b><span>바로 기록</span></a>` : `<a href="#add"><b>입력</b><span>바로 기록</span></a>`,
    budgets: `<a href="/budgets?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}"><b>예산</b><span>남은 돈</span></a>`,
    "reserve-plans": `<a href="/reserve-plans?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}"><b>정기 수입·지출</b><span>세금·보험</span></a>`,
    "smart-tools": `<a href="/smart-tools?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}"><b>스마트</b><span>스마트 도구</span></a>`,
    // V22.9.159 W5: 분류·키워드도 다른 바로가기처럼 보던 달을 싣는다(예전에는 지난달 홈에서 눌러도 이번 달 키워드 화면이 열렸다).
    categories: `<a href="/categories?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}"><b>분류</b><span>키워드</span></a>`,
    menu: `<a href="/menu?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}"><b>전체</b><span>메뉴</span></a>`,
  };
  const homeShortcutsInner = applyHomeLayoutSection(homeLayout.shortcuts, homeShortcutParts);
  const homeShortcutCount = safeArray(homeLayout.shortcuts?.order).filter((id) => !safeArray(homeLayout.shortcuts?.hidden).includes(id)).length;
  // 바로가기를 전부 꺼도 "홈 구성"으로 돌아갈 길은 남긴다. 길이 없으면 되돌릴 수 없다.
  // V22.8.96 (3장 P3 · M2): 바로가기는 **접기 한 곳**에 모은다. 카드로 펼쳐 두면
  // 홈의 답(P0)과 기록 사이에 진입점 여섯 개가 탭 정지점으로 끼어든다. 접어 두면
  // 정지점이 하나가 되고, 열면 그대로 여섯 개가 나온다 — 도달성은 그대로다.
  // <details> 는 JS 없이 열린다.
  const homeShortcutsHtml = homeShortcutsInner
    ? `<details class="homeQuickFold"><summary><b>바로가기</b><span>${escapeHtml(String(homeShortcutCount))}곳</span></summary><nav class="homeQuick">${homeShortcutsInner}</nav></details>`
    : `<nav class="homeQuick homeQuickEmpty"><a href="${escapeHtml(homeLayoutHref)}"><b>홈 구성</b><span>바로가기 다시 켜기</span></a></nav>`;
  const homeJustSaved = ["added", "created", "updated"].includes(String(msg || ""));
  const homeNewestRow = homeJustSaved
    ? safeArray(rows).filter((r) => r.type !== "income").sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))[0]
    : null;
  const homeCountsToward = homeNewestRow && (budget.basis !== "category"
    || safeArray(budget.coveredCategories).some((category) => normalizeText(category) === normalizeText(homeNewestRow.category || "기타")));
  // V22.8.89 통합 작업지시서 M4. "자세히"는 접힌 채로도 무엇이 들어가는지 보여야 한다.
  // 접힌 헤더가 비어 있으면 열어 보기 전에는 날짜가 오늘인지 어제인지 알 수 없고,
  // 그러면 접는 것이 위험해진다. 서버가 기본값으로 첫 요약을 만들고, 값이 바뀌면
  // 클라이언트가 같은 형식으로 갱신한다.
  const quickDefaultSpender = safeArray(members).find((m) => String(m.user_id || "") === String(sessionUserId));
  // V22.9.138 V137:H-7: 날짜는 ‘오늘’·‘어제’·‘7월 14일’(다른 해는 ‘2025년 12월 31일’)로 적는다 — ISO 날짜를 그대로 보이지 않는다.
  // 홈 스크립트의 abQuickSyncMore·빠른 입력 자산의 미리보기 줄·시트 머리 설명이 같은 꼴이다.
  const quickToday = nowKstDate();
  const quickYesterday = new Date(quickToday);
  quickYesterday.setDate(quickYesterday.getDate() - 1);
  const quickDayLabel = (day = "") => {
    if (day === formatDate(quickToday)) return "오늘";
    if (day === formatDate(quickYesterday)) return "어제";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
    return `${day.slice(0, 4) === formatDate(quickToday).slice(0, 4) ? "" : `${Number(day.slice(0, 4))}년 `}${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
  };
  const quickMoreSummaryText = [
    quickDayLabel(quickInputDate),
    quickDefaultSpender ? (quickDefaultSpender.display_name || quickDefaultSpender.name || "나") : "지출자 선택",
  ].filter(Boolean).join(" · ");
  // 저장 버튼 아래 한 줄. 누르기 전에 결과가 보여야 한다는 것이 M4 의 요구였다.
  // 금액을 아직 적지 않았으면 "저장하면"이라고 말할 수 없으므로 현재 값을 그대로 말한다.
  // JS 가 없어도 이 문장은 참이고, 금액을 적으면 클라이언트가 뺀 값으로 바꿔 쓴다.
  let quickBudgetScope = JSON.stringify([Number(formatDate(nowKstDate()).replace(/-/g,"")),budget.basis==="category" ? budget.coveredCategories : 0]);
  // V22.9.126 FC-5: 예산을 못 읽은 때는 범위를 ‘알 수 없음’(false)으로 보낸다. 입력 중 안내가 ‘예산을 설정할 수 있습니다’ 대신 ‘저장 후 확인’ 으로 나온다.
  // V22.9.150(적용분 재검토 P1): 환불 차감을 못 읽은 화면(refundFailed)의 남은 예산은 차감 전 금액으로 셈한 값이라(실제로 7,500원 남은 예산이 0원) 빠른 입력에서도
  // 말하지 않는다 — 범위를 ‘알 수 없음’ 으로 보내 입력 중 안내가 ‘저장 후 확인’ 으로 나오게 하고, 처음 문장은 까닭을 적는다.
  if (budgetReadFailed || refundFailed || new TextEncoder().encode(quickBudgetScope).length > 96) quickBudgetScope = JSON.stringify([Number(formatDate(nowKstDate()).replace(/-/g,"")),false]);
  const quickAfterBaseText = budgetTotal && refundFailed
    ? "환불 차감을 확인하지 못해 남은 예산은 보여 드리지 못해요"
    : budgetTotal
    ? `남은 예산 ${numberWithCommas(budgetRemaining)}원${dailyAllowanceAmt ? ` · 하루 ${numberWithCommas(dailyAllowanceAmt)}원` : ""}`
    : budgetReadFailed ? "예산을 불러오지 못해 남은 예산은 보여 드리지 못해요" : "예산을 설정하면 저장 후 남는 돈이 함께 보여요";
  // V22.9.86 T-14(디자인 작업 지시서 3단계): 예산 카드 아래 "한 줄로 기록하기" 입력 바. 같은 화면 링크(#add)라 JS 가 없어도 빠른 입력 칸으로 가고,
  // JS 가 있으면 [data-ab-quick-open] 위임(V5 자산)이 같은 빠른 입력 시트를 연다(하단 탭 ＋ 와 같은 경로). 900px 이상은 CSS 가 숨긴다.
  // 쓰기 권한이 없는 가계부에는 두지 않는다.
  const entryBarHtml = appCanWrite ? `<a class="abEntryBar" data-ab-quick-open href="#add">한 줄로 기록하기 <small>예: 점심 12000 국민카드</small></a>` : "";
  const firstRecordDone = rows.length > 0;
  // Existing empty ledgers retain the first-record CTA without an automatic tour.
  const createdAtMs = Date.parse(selectedHousehold?.created_at || "");
  const freshHousehold = createdAtMs <= qaFixedNowMs() && createdAtMs >= qaFixedNowMs() - 86400000;
  const onboardingDone = 1 + (firstRecordDone ? 1 : 0);
  // V22.9.164 W12(AGY 검토 D C4-e): 쓸 수 없는 세션(방 전용 보기·조회 전용·승인 대기)의 첫 사용 안내는 ‘기록하러 가기 →’(#add — 그 칸은 ‘기록할 수 없어요’ 만 적힘) 대신
  // 단톡방에서 말로 남긴 기록이 여기에 보인다고 적는다. 아래 ‘이번 달 요약’ 카드의 ‘리포트 보기’ 는 방 전용 보기면 역할과 상관없이(roomOnly — D C4-d,
  // 예전에는 쓸 수 있는 역할의 roomView 만이라 조회 전용 방 보기는 열 수 없는 /reports 로 갔다) 소비 분석의 종합 리포트로 보낸다.
  const onboardingHtml = ledgerHasRecords === true ? renderRecordEmptyState({ currentMonth: isCurrentMonth, canWrite: appCanWrite }) : ledgerHasRecords === false && appCanWrite ? renderAccountbookEmptyState({ householdId, named: !!selectedHousehold?.name, autoTour: freshHousehold }) : `<section class="homeOnboarding" data-household-id="${escapeHtml(householdId || "default")}" data-first-record="${firstRecordDone ? "1" : "0"}" aria-labelledby="homeOnboardingTitle"><div class="homeOnboardingHead"><div><h2 id="homeOnboardingTitle">첫 사용 3단계</h2><p class="muted">필수 흐름만 끝낸 뒤 예산·자산 설정은 필요할 때 추가하세요.</p></div><span>${onboardingDone}/3 완료</span></div><div class="homeOnboardingSteps"><div class="homeOnboardingStep done"><b>1. 가계부 준비</b><small>${escapeHtml(selectedHousehold?.name || "가계부")} 선택 완료</small></div><div class="homeOnboardingStep ${firstRecordDone ? "done" : "current"}"><b>2. 첫 기록</b><small>${firstRecordDone ? "첫 기록 완료" : appCanWrite ? "한 줄로 지출을 남겨보세요" : "단톡방에서 말로 남긴 기록이 여기에 보여요"}</small>${firstRecordDone || !appCanWrite ? "" : `<a href="#add">기록하러 가기 →</a>`}</div><div class="homeOnboardingStep ${firstRecordDone ? "current" : ""}"><b>3. 저장 결과 확인</b><small>${firstRecordDone ? "최근 기록에서 금액·내용을 확인하세요" : "첫 기록을 저장하면 확인할 수 있어요"}</small>${firstRecordDone ? `<a href="#feed" data-onboarding-result-check>최근 기록 확인 →</a>` : ""}</div></div></section>`;
  const topCatsForHome = stats.categories.filter((c) => c.expense > 0).slice(0, 4);
  // V22.9.80 V76 M-7: 환불 차감을 반영한 달은 분류가 0 에서 멈추므로 비율의 분모를 분류 합계로 둔다(막대 합이 100% 를 넘지 않게).
  const topCatTotal = (stats.refund ? safeArray(stats.categories).reduce((sum, c) => sum + Math.max(0, Number(c.expense || 0)), 0) : Number(stats.totals.expense || 0)) || 1;
  // V22.9.85 T-09: 이 자리에 있던 homeTimeline(옛 categoryInitial() 의 유일한 호출처)은 계산만 하고 어디에도 쓰지 않는 죽은 코드였다
  // (홈 거래 행은 renderAccountbookFeedRows 의 v8-tx 피드가 그린다). 판정을 categoryKey 로 합치면서 categoryInitial 과 함께 지웠다.
  const homeBars = topCatsForHome.map((c, idx) => {
    const pct = Math.round((Number(c.expense || 0) / topCatTotal) * 100);
    return `<div class="homeBarRow"><div><b>${escapeHtml(c.category)}</b><span>${pct}% · ${numberWithCommas(c.expense)}원</span></div><div class="homeBar"><i class="bar${idx % 4}" style="width:${Math.max(4, pct)}%"></i></div></div>`;
  }).join("") || `<p class="homeEmpty">카테고리 분석은 지출을 기록하면 표시됩니다.</p>`;
  // V22.9.86 T-12: 이 자리의 mainNotice(SMART NOTICE 띠 문구)는 띠와 함께 지웠다. 예산 말은 예산 카드의 속도 문장(dailyPlanHtml)이,
  // 정기 납부·입금 예정은 정기 항목 카드(homeReserveCard, ‘준비 알림 N건’)가 말한다. 예산이 없는 달의 설정 안내는 카드 안 링크 한 줄이다.
  const budgetAlert = budget.totalBudget ? (budget.diff > 0 ? `<div class="appAlert danger">예산보다 <b>${numberWithCommas(budget.diff)}원</b> 초과 지출 중입니다.</div>` : `<div class="appAlert good">예산까지 <b>${numberWithCommas(Math.abs(budget.diff))}원</b> 남았습니다.</div>`) : `<div class="appAlert">월 예산을 설정하면 초과 지출 알림이 표시됩니다.</div>`;
  const categoryList = categoryOptions.map((c) => `<option value="${escapeHtml(c)}"></option>`).join("");
  // V22.9.81 U-7: 기본 목록에만 있는 ‘자동이체’처럼 공유 판정이 다른 이름으로 읽는 말은 고를 수만 있다(data-ab-pick, paymentListOptionsHtml 참고).
  const paymentList = paymentListOptionsHtml(paymentOptions, paymentAssetNames);
  // V22.9.76 감사 D-3: 이번 달은 오늘까지의 기록만 지난달 같은 기간과 견준다. 미래 날짜로 미리 적은 지출(지정일 전에 반영한
  // 고정지출 등)까지 더하면 "지난달 1~3일보다 170,000원 더"처럼 아직 나가지 않은 돈을 쓴 것으로 말했다(/reports 는 "덜").
  const comparableGross = isCurrentMonth
    ? Number(calculateStats(safeArray(rows).filter((r) => String(r.transaction_date || "") <= todayStr)).totals.expense || 0)
    : Number(stats.totals.expense || 0);
  // V22.9.80 V76 M-7: 오늘까지 들어온 환불의 차감도 같은 기간 비교에 넣는다(지난달 쪽은 handleMobileV8Page 가 같은 규칙으로 뺐다).
  const comparableExpense = isCurrentMonth && safeArray(refundDeductions).length
    ? comparableGross - refundDeductionApplied(comparableGross, refundDeductionsInRange(refundDeductions, `${month}-01`, todayStr)).applied
    : comparableGross;
  const homeRefundNote = refundDeductionNote(stats.refund, { failed: refundFailed });
  const appMomRate = prevStats ? percentChange(comparableExpense, Number(prevStats.totals.expense || 0)) : null;
  const previousExpense = Number(prevStats?.totals?.expense || 0);
  const expenseDeltaAmount = comparableExpense - previousExpense;
  // 두 달 모두 0원인 새 가계부에 "지난달과 같은 금액"이라고 쓰면 없는 지난달 기록이 있는 것처럼 읽힌다.
  // V22.9.37 감사 D12: 이번 달은 지난달 같은 기간(1일~오늘)과 견준 값이므로 비교 대상을 "지난달 1~N일"로 적는다.
  // 홈 HTML 바이트 예산(35KiB)이 꽉 차 있어 괄호 설명 대신 문장 안에 넣는다.
  const deltaToday = formatDate(nowKstDate());
  // V22.9.119 N-14: 지난달이 더 짧으면(3월 31일 → 2월) 견준 날은 지난달 말일까지라 ‘지난달 1~28일’ 이라고 적는다(예전 ‘지난달 1~31일’). 글자 수는 같다.
  const prevLabel = month === deltaToday.slice(0, 7) ? `지난달 1~${Math.min(Number(deltaToday.slice(8, 10)), new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 0).getDate())}일` : "지난달";
  // V22.9.76: 지난 기간 지출 기록이 없으면 0원과 견주지 않는다(생활비 리포트의 "기록이 없어 비교하지 않아요"와 같은 말).
  // 첫 달 사용자는 늘 "지난달 1~N일보다 (이번 달 지출 전부)원 더 썼어요"를 봤다.
  const noPreviousExpense = !!prevStats && previousExpense === 0 && Number(stats.totals.expense || 0) > 0;
  // V22.9.89(Astra 4 와 같은 갈래): 이 달(이번 달이면 오늘까지)에 직접 적은 기록(정기 자동 기록 제외)이 없으면 0원은 덜 쓴 것이 아니다.
  // 지난달과 견주지 않고 그렇다고 말한다(생활비 리포트의 "직접 적은 기록이 없어 비교하지 않아요"와 같은 말).
  const noOwnRecords = !!prevStats && previousExpense > 0 && !safeArray(rows).some((r) => (!isCurrentMonth || String(r.transaction_date || "") <= todayStr) && !isRecurringSourceRow(r));
  const expenseDeltaText = !prevStats
    ? "이번 달 기록을 기준으로 소비 흐름을 보여드려요."
    : noPreviousExpense
      ? `${prevLabel} 기록이 없어 비교하지 않아요.`
    : noOwnRecords
      ? `직접 적은 기록이 없어 ${prevLabel}과 비교하지 않아요.`
    : expenseDeltaAmount > 0
      ? `${prevLabel}보다 ${numberWithCommas(expenseDeltaAmount)}원 더 썼어요.`
      : expenseDeltaAmount < 0
        ? `${prevLabel}보다 ${numberWithCommas(Math.abs(expenseDeltaAmount))}원 덜 썼어요.`
        : Number(stats.totals.expense || 0) === 0 && previousExpense === 0
          ? "아직 지출 기록이 없어요. 한 줄로 첫 기록을 남겨보세요."
          : `${prevLabel}과 같은 금액을 썼어요.`;
  const expenseDeltaClass = noPreviousExpense || noOwnRecords ? "spendFlat" : expenseDeltaAmount > 0 ? "spendUp" : expenseDeltaAmount < 0 ? "spendDown" : "spendFlat";
  // V22.8.97 (7.1): "N월 지출" 카드를 걷어낸다. 지시서는 이 카드와 "이번 달 쓸 수
  // 있는 돈" 카드를 **하나의 P0 로 합치라**고 했는데, PR4 는 오늘 쓴 돈과 하루 환산만
  // 흡수하고 이 카드를 남겨 뒀다. 남은 내용은 이미 두 곳에 그대로 있다 —
  // 지출·수입과 전월 대비는 homeMetrics 가, 남은 예산은 P0 헤드라인이 말한다.
  // 같은 이야기를 세 번 하던 것을 한 번으로 줄인다.
  // "챌린지 표시"를 끈 챌린지는 홈에 그리지 않는다(QA B07). 기간이 끝난 챌린지의 상태는 리포트의
  // 챌린지 화면이 기간과 함께 알린다.
  // V22.9.137 U-14(작업 지시서 7단계): 예전에는 끝났다는 이유만으로 홈에서 빼지 않아, 설정이 없을 때 쓰는 기본 챌린지(그 달 1~4일)가 매달 5일부터
  // 끝난 검은 카드로 그 달 내내 홈 위쪽에 있었다(N-14). 이제 진행 중·시작 전이면 밝은 카드, 끝났으면 다음 날부터 3일 동안 한 줄, 그 뒤에는 그리지
  // 않는다(renderHomeChallenge). 분석·리포트의 챌린지는 D-5 결정 전이라 그대로다. 사이드바 요약(budget.reportChallenge)은 예전처럼 넘긴다.
  const showHomeChallenge = !!reportChallenge && reportChallenge.enabled !== false;
  const homeChallengeHtml = showHomeChallenge ? renderHomeChallenge(reportChallenge, { householdId, canManage: appIsManager, today: todayStr }) : "";
  if (showHomeChallenge && budget && typeof budget === "object") budget.reportChallenge = reportChallenge;
  // V22.9.137 U-13: 리포트 카드 넷은 홈 구성을 저장하지 않은 사람에게 꺼져 있다(normalizeHomeLayout 의 새 기본값). 켜 둔 사람에게는 요약 카드 아래에 예전처럼
  // ‘이번 달 리포트’ 묶음으로 그린다. 그 묶음 머리에 ‘홈 구성’ 이 있으면 요약 카드 머리에는 두지 않는다(한 화면에 같은 링크 둘).
  // V22.9.150: 새 홈이 ‘어디에 썼나’·‘앞으로 나갈 돈’ 카드를 그리면, 켜 둔 리포트 묶음에서는 같은 카드(where·reserve)를 뺀다 — 한 화면에 같은 합계가 둘이었다
  // (V150 Codex P3). 나머지 카드와 저장된 순서는 그대로다.
  const homeUpItemsV2 = isCurrentMonth && reserveLoaded && !homeReserveUnread ? homeUpcomingItemsV229150(homeUpcoming, month) : [];
  const homeCatsModelV2 = homeV2CategoryModelV229150({ stats });
  const homeReportCardsHtml = budgetReadFailedHomeCardsV229126(renderHomeReportCards({ month, householdId, rows, stats, budgetAlerts: budget.categoryAlerts, upcoming: homeUpcoming, reserveHref: homeReserveHref, reserveLoaded, isCurrentMonth, refundFailed: !!refundFailed, futureMonth: month > todayStr.slice(0, 7), layout: homeLayout, layoutHref: homeLayoutHref, skip: [homeCatsModelV2 ? "where" : "", homeUpItemsV2.length ? "reserve" : ""].filter(Boolean) }), budgetReadFailed);
  // V22.9.111 #9: 홈 요약(주간 띠·리포트 카드·사이드바·속도)은 월 전체 rows 를 그대로 쓴다. 피드의 '전체 N건 조회' 수만
  // feedSource(필터 결과)로 센다(아래 템플릿에서 feedSource.length 로). 예전에는 여기서 rows=feedSource 로 바꿔, 홈에서
  // 맞지 않는 검색어를 넣으면 '최근 7일' 속도 카드가 월 전체 요약과 달리 0원으로 바뀌어 집계 범위가 섞여 보였다.
  const appNavActive = homeView === "calendar" ? "calendar" : focusTab === "transactions" ? "records" : "app";
  const feedbackKind = err ? "error" : balert ? "warning" : msg ? "success" : "";
  const feedbackTitle = err
    ? "요청을 완료하지 못했습니다"
    : balert
      ? "기록을 저장했고 예산을 확인해야 합니다"
      : msg === "deleted"
        ? "기록을 삭제했습니다"
        : msg === "undone"
          ? "저장을 취소했습니다"
        : msg === "restored"
          ? "기록을 되살렸습니다"
        : msg === "updated"
          ? "기록을 수정했습니다"
          : msg === "duplicate_skipped"
            ? "중복 기록을 저장하지 않았습니다"
            : "기록을 저장했습니다";
  // V22.8.89 M6: 성공 토스트는 "저장했습니다"에서 멈추지 않고 결과를 말한다.
  // 저장이 끝난 뒤 사용자가 알고 싶은 것은 저장 여부가 아니라 남은 돈이다.
  // 예산이 없으면 말할 남은 돈도 없으므로 붙이지 않는다. 오류·경고는 원문 그대로 둔다.
  // 저장은 msg=added, 그 밖에 created·updated·deleted 가 실제로 오는 값이다
  // ("saved" 는 이 앱이 쓰지 않는 이름이라 formatMessage 가 오류 문구로 되돌린다).
  const feedbackResultLine = !err && !balert && budgetTotal && !refundFailed && ["added", "created", "updated", "deleted", "undone", "restored"].includes(String(msg || ""))
    ? `남은 예산 ${numberWithCommas(budgetRemaining)}원${dailyAllowanceAmt ? ` · 하루 ${numberWithCommas(dailyAllowanceAmt)}원` : ""}`
    : "";
  const feedbackMessage = err ? formatMessage(err) : [msg ? formatMessage(msg) : "", balert ? escapeHtml(balert) : "", feedbackResultLine ? escapeHtml(feedbackResultLine) : ""].filter(Boolean).join("<br/>");
  // V22.9.86 T-15(디자인 작업 지시서 3단계 §3-4·§3-6): 표식 칸은 셋 다 비우고 CSS 아이콘 원(성공 체크·경고 삼각·오류 느낌표)이 그린다.
  // 종류는 제목 문구로도 말한다(지금 서버 문구 그대로). 버튼: 경고는 "예산 보기"(예산 알림 화면), 오류는 빠른 입력 저장이 실패해 돌아온
  // 때(quick=1 — 초안이 남아 있고 시트가 다시 열린다)만 "다시 시도"(V5 자산이 알림을 닫고 같은 시트로 초점을 옮긴다, JS 가 없으면 #add 로 간다).
  // role·aria-live 는 그대로다.
  // V22.9.87 T-16(사용자 결정 2026-10-29): 새 기록 저장 성공 알림에 "실행 취소". 서명한 표(handleMobileV8Page 의 quickUndo.ticket)가 있으면
  // POST /my/undo 폼 단추(JS 없이도 된다), 없으면 그 기록의 "수정·삭제 화면 열기" 링크다. 기록을 바꿀 수 없는 사람(조회 전용·‘기록만’ 구성원)에게는
  // 둘 다 두지 않는다. 오류(다시 시도) 알림은 그대로다.
  // 사용자 결정(2026-10-29 "예산 실행취소를 둬"): 저장했지만 예산을 확인해야 하는 경고 알림에도 같은 실행 취소를 "예산 보기" 뒤에 둔다.
  // 단추가 둘이면 문구 아래 한 줄(.abSaveFeedbackActions)로 내리고 알림에 hasActionRow 를 붙인다(표시 원·닫기를 위로 맞춘다).
  const undoAllowed = (feedbackKind === "success" || feedbackKind === "warning") && !!quickUndo && appCanWrite && (appIsManager || memberCanChangeRecords);
  const undoActionHtml = !undoAllowed ? ""
    : quickUndo.ticket ? `<form class="abSaveFeedbackUndo" method="post" action="/my/undo"><input type="hidden" name="ticket" value="${escapeHtml(quickUndo.ticket)}"><input type="hidden" name="month" value="${escapeHtml(month)}"><input type="hidden" name="return_to" value="${escapeHtml(quickUndo.returnTo)}"><button type="submit" class="abSaveFeedbackAction" data-ab-undo>실행 취소</button></form>`
    : `<a class="abSaveFeedbackAction" data-ab-undo-edit href="${escapeHtml(txEditPath(quickUndo.rid, quickUndo.returnTo))}">수정·삭제 화면 열기</a>`;
  // V22.9.90(사용자 피드백 2026-10-30 "삭제하면 … 바로 삭제되게하고 되돌리기를 5초 유지해줘"): 삭제 성공 알림(msg=deleted)에 ‘되돌리기’.
  // 서명한 표(handleMobileV8Page 의 deleteRestore.ticket)가 있을 때만 POST /my/restore 폼 단추(JS 없이도 된다)이고, 실행 취소와 같은 모양이다.
  // 알림은 5초 보인다(v5-bundle-mains.js accountbookSaveFeedbackClientMain 의 data-ab-restore). 기록을 바꿀 수 없는 사람에게는 두지 않는다.
  const restoreAllowed = feedbackKind === "success" && msg === "deleted" && !!deleteRestore?.ticket && appCanWrite && (appIsManager || memberCanChangeRecords);
  const restoreActionHtml = restoreAllowed
    ? `<form class="abSaveFeedbackUndo" method="post" action="/my/restore"><input type="hidden" name="ticket" value="${escapeHtml(deleteRestore.ticket)}"><input type="hidden" name="month" value="${escapeHtml(month)}"><input type="hidden" name="return_to" value="${escapeHtml(deleteRestore.returnTo)}"><button type="submit" class="abSaveFeedbackAction" data-ab-restore>되돌리기</button></form>`
    : "";
  const feedbackActionHtml = feedbackKind === "warning"
    ? `<a class="abSaveFeedbackAction" href="${escapeHtml(`/budget-alerts?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}`)}">예산 보기</a>${undoActionHtml}`
    : feedbackKind === "error" && quickRetry && appCanWrite ? `<a class="abSaveFeedbackAction" data-ab-feedback-retry href="#add">다시 시도</a>`
    : undoActionHtml || restoreActionHtml;
  const feedbackActionRow = feedbackKind === "warning" && !!undoActionHtml;
  const saveFeedbackHtml = feedbackKind
    ? `<div class="abSaveFeedback ${feedbackKind === "error" ? "isError" : feedbackKind === "warning" ? "isWarning" : "isSuccess"}${feedbackActionRow ? " hasActionRow" : ""}" data-ab-save-feedback data-ab-feedback-kind="${feedbackKind}" role="${feedbackKind === "error" ? "alert" : "status"}" aria-live="${feedbackKind === "error" ? "assertive" : "polite"}"><span class="abSaveFeedbackMark" aria-hidden="true"></span><div class="abSaveFeedbackCopy"><b>${escapeHtml(feedbackTitle)}</b><span>${feedbackMessage}</span>${feedbackActionRow ? `<div class="abSaveFeedbackActions">${feedbackActionHtml}</div>` : ""}</div>${feedbackActionRow ? "" : feedbackActionHtml}<button type="button" class="abSaveFeedbackClose" data-ab-feedback-close aria-label="알림 닫기"></button></div>`
    : "";
  // ── V22.9.150 홈 개편(디자인 시스템 2판 홈 — ‘흐름이 보이는 장부’) ─────────────────────────────────────────────
  // 머리 카드 = 큰 숫자 하나(쓸 수 있는 돈) + 흐름 그래프(날마다 쌓인 예산 지출 · 고르게 쓸 때 · 이대로면 · 지난달 같은 날) + 속도 문장.
  // 숫자·문장은 위에서 만든 값 그대로다(budgetRemaining·displayBudgetPercent·paceSentenceHtml·dailyPlanNote·todaySpend·todayOk).
  // 그래프 값은 home-v2-model 이 같은 식으로 날마다 다시 센다(오늘 값 = 예산 쓴 돈, 이대로면 끝 = 월말 예상, 지난달 오늘 값 = 요약 카드의 지난달 같은 기간).
  // 새 DB 읽기는 없다. 지난달 날짜별 금액·환불 항목은 처리 함수가 이미 읽어 둔 것을 넘겨받는다.
  const homeMonthLabelV2 = `${Number(month.slice(5, 7))}월`;
  const homePrevMonthLabelV2 = `${Number(homeV2PrevMonthV229150(month).slice(5, 7)) || ""}월`;
  const homePaceV2 = focusTab === "transactions" || budgetReadFailed ? null : homeV2PaceModelV229150({ month, todayStr, rows, budgets, budget, refundDeductions, prevRows: prevAmountRows, refundEntries, outlookBudget: homeOutlookBudget, outlookToDate: homeOutlookBudget ? homeOutlook.recorded?.toDate ?? null : null });
  // 방금 저장하고 돌아온 지출이 오늘까지의 누계에 든 몫(그 달·오늘까지 날짜·예산에 드는 분류일 때만) — 그래프의 오늘 점이 그만큼 아래에서 올라온다.
  const homeSavedDeltaV2 = homeCountsToward && homeNewestRow && String(homeNewestRow.transaction_date || "").slice(0, 7) === month && String(homeNewestRow.transaction_date || "") <= todayStr ? Math.max(0, Number(homeNewestRow.amount || 0)) : 0;
  // 그래프는 그 달에 그릴 흐름이 있으면 그린다 — 오늘 누계가 0원이어도 그 사이에 오르내린 달은 그린다(V150 Codex 15).
  const homeChartV2 = homePaceV2 && (homePaceV2.series.some((value) => value !== 0) || homePaceV2.total || homePaceV2.prev.length) ? renderHomeV2ChartV229150(homePaceV2, { monthLabel: homeMonthLabelV2, prevLabel: homePrevMonthLabelV2, savedDelta: homeSavedDeltaV2 }) : "";
  // 상태 표(한두 낱말 — 색만이 아니라 글과 모양으로): 넘음(빨강) · 다 씀 · 이대로면 넘거나 먼저 바닥남 · 85% 넘게 씀(경고색) · 그 밖 여유.
  // 월말 예상이 없는 달(정기 항목을 못 읽음 — 문장도 없다)은 넘음·다 씀·85% 만 말한다.
  // 지난 달(끝난 달)을 볼 때는 ‘넘음’ 만 단다(끝난 달의 사실 — 예전 홈도 지난 달 초과를 초과색으로 보였다). 다 씀·빠듯·거의 다 씀·여유는 이번 달의 말이다.
  // 아직 오지 않은 달에는 아무 상태도 달지 않는다 — 미리 적은 지출만으로 ‘넘었다’ 고 하지 않는다(적용분 Codex P2).
  // 하루 한도 경고(밑줄의 ‘하루 한도를 넘었어요’)도 같은 까닭으로 달지 않고, 예산이 없는 달의 큰 숫자(그 달 지출)에도 밑줄에 차감 전 금액임을 적는다(재검토).
  // 환불 차감을 읽지 못한 화면(refundFailed)의 쓴 돈은 차감 전 금액이다(실제 쓴 돈은 그보다 작거나 같다). 그 금액으로 매긴 넘음·다 씀·빠듯·거의 다 씀은
  // 실제와 다를 수 있어 상태 표를 달지 않는다. 차감 전 금액으로 예산이 남지 않았으면(넘었거나 꼭 다 씀) 단정하는 문장 대신 까닭을 적는다
  // (적용분 Codex P1 — 정상 조회면 1,000원 남는 달이 ‘7,000원 넘었어요’ 였다). 큰 숫자·사용률·그래프는 앞 판처럼 차감 전 금액 그대로이고 그 사실을 글로 밝힌다.
  const homeEndedMonthV2 = month < todayStr.slice(0, 7);
  const homeOverUnsureV2 = !!refundFailed && !!budgetTotal && budgetSpentAll;
  const homeHeroStateV2 = !budgetTotal || refundFailed ? ""
    : budgetOverAmt > 0 ? (isCurrentMonth || homeEndedMonthV2 ? "over" : "")
      : !isCurrentMonth ? ""
      : !budgetRemaining ? "spent"
        : homeOutlookDiff != null && homeOutlookDiff > 0 ? "tight"
          : budgetPercent >= 85 ? "warn"
            : homeOutlookDiff != null ? "ok" : "";
  const homeHeroChipV2 = { over: ["is-over", "예산을 넘었어요"], spent: ["is-warn", "예산을 다 썼어요"], tight: ["is-warn", "이대로면 빠듯해요"], warn: ["is-warn", "거의 다 썼어요"], ok: ["", "여유 있어요"] }[homeHeroStateV2] || null;
  const homeHeroClsV2 = homeHeroStateV2 === "over" ? " is-over" : ["spent", "tight", "warn"].includes(homeHeroStateV2) ? " is-tight" : "";
  const homeBudgetsHrefV2 = `/budgets?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}`;
  // 예산이 없는 달(읽기 실패 아님): 머리 카드의 큰 숫자 = 그 달 지출(budgetUsed — 예산이 없으면 요약 카드의 ‘지출’ 과 같은 값, 오늘 뒤 날짜로 미리 적은 지출 포함).
  // 옛 ‘예산 미설정’ 큰 글은 막다른 말이었다(V22.9.76 D-12 의 뜻 — 쓸 수 있는 돈을 지어내지 않는다 — 은 그대로: ‘쓸 수 있는 돈’ 이라 하지 않는다).
  const homeSpentHeroV2 = !budgetTotal && !budgetReadFailed;
  // 그 달 지출 합이 0 보다 작으면(환불·옛 음수 지출이 더 큰 달) 요약 카드와 같이 ‘돌아온 돈’ 으로 그 크기를 적는다 — 큰 숫자에 음수를 그대로 올리지 않는다
  // (검사 고쳐 쓰기 중 발견: 요약 카드는 ‘돌아온 돈 12,000원’, 머리 카드는 ‘이번 달 지출 -12,000원’ 이었다).
  const homeSpentBackV2 = homeSpentHeroV2 && budgetUsed < 0;
  const homeHeadV2 = homeSpentHeroV2 ? `${isCurrentMonth ? "이번 달" : budgetMonthName} ${homeSpentBackV2 ? "돌아온 돈" : "지출"}` : budgetHeadLabel;
  const homeBigV2 = budgetTotal ? budgetRemaining : Math.abs(budgetUsed);
  // 예산 설정 권유는 이번 달을 볼 때만(지난달에 하루 기준을 만들 수는 없다). 방 전용 보기는 예산을 보기만 하므로 두지 않는다 — 원래 역할과 상관없이
  // (roomOnly. roomView 는 로그인하면 쓸 수 있는 사람의 방 전용 보기만이다 — V150 Codex 13·재검토 13).
  // 문장·덧말 가운데 금액이 든 것에만 hv2Money — 금액 가리기의 첫 그림 흐림은 그것만 덮는다(금액 없는 문장은 늘 보인다 — 재검토 18).
  const homeMoneyClsV2 = (text) => (/\d[\d,]*(?:\.\d+)?\s*(?:억|천|만|원)/.test(String(text || "").replace(/<[^>]*>/g, "")) ? ' class="hv2Money"' : "");
  // V22.9.159 W9: 가계부 전체에 기록이 0건(아래 onboardingHtml 이 쓰는 같은 존재 확인 ledgerHasRecords — 더 읽지 않는다)이고 쓸 수 있으면, 이번 달
  // 머리 카드의 말은 ‘첫 기록 남기기’ 다(빠른 입력 시트를 여는 같은 장치 data-ab-quick-open — 스크립트가 없으면 #add 로 간다). 예산 설정 권유는 그 아래로
  // 내린다. 입력 바(.abEntryBar)는 900px 이상에서 화면 CSS 가 숨기지만 이 링크는 머리 카드의 말(.hv2Say a)이라 데스크톱에서도 보인다.
  // 기록이 하나라도 있거나, 0건인지 모르거나(읽기 실패·기록 탭), 쓸 수 없거나, 이번 달이 아니면 예전 그대로다.
  const homeFirstRecordV229159 = isCurrentMonth && ledgerHasRecords === false && appCanWrite ? `<a href="#add" data-ab-quick-open>첫 기록 남기기</a>` : "";
  const homeSayV2 = !budgetTotal
    ? (budgetReadFailed ? `<div class="hv2Say">${homeFirstRecordV229159}<p>예산을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</p></div>`
      : homeFirstRecordV229159 ? `<div class="hv2Say">${homeFirstRecordV229159}${roomOnly ? "" : `<small><a href="${escapeHtml(homeBudgetsHrefV2)}">예산을 설정하면 하루 기준이 생겨요</a></small>`}</div>`
      : !isCurrentMonth || roomOnly ? "" : `<div class="hv2Say"><a href="${escapeHtml(homeBudgetsHrefV2)}">예산을 설정하면 하루 기준이 생겨요</a></div>`)
    : homeOverUnsureV2 ? `<div class="hv2Say"><p>환불 차감을 확인하지 못했어요. 쓸 수 있는 돈과 사용률은 차감 전 금액으로 셈한 값이에요. 예산이 남았는지는 잠시 뒤 새로고침해 확인해 주세요.</p></div>`
    : !isCurrentMonth ? (homeEndedMonthV2 && budgetOverAmt > 0 ? `<div class="hv2Say is-over"><p class="hv2Money">예산을 ${numberWithCommas(budgetOverAmt)}원 넘었어요.</p></div>` : "")
      : `<div class="hv2Say${budgetOverAmt > 0 ? " is-over" : ""}">${homeFirstRecordV229159}<p${homeMoneyClsV2(paceSentenceHtml)}>${paceSentenceHtml}</p>${!budgetSpentAll && dailyPlanNote ? `<small${homeMoneyClsV2(dailyPlanNote)}>${escapeHtml(dailyPlanNote)}</small>${homeOutsideNote ? `<small${homeMoneyClsV2(homeOutsideNote)}>${escapeHtml(homeOutsideNote)}</small>` : ""}` : ""}</div>`;
  // 오늘 뒤 날짜의 기록(V150 Codex 1·재검토 1): 큰 숫자·‘예산 쓴 돈’ 은 예전처럼 그 달 전체 기록이고 그래프의 오늘 점은 오늘까지다. 그 차이를 이루는
  // 미리 적은 지출과 오늘 뒤 날짜의 환불을 따로 밝힌다(home-v2-model 의 aheadExpense·aheadRefund). 그래프가 없는 달에도 큰 숫자의 범위를 말한다.
  const homeAheadExpenseV2 = isCurrentMonth && homePaceV2 ? homePaceV2.aheadExpense : 0;
  const homeAheadRefundV2 = isCurrentMonth && homePaceV2 ? homePaceV2.aheadRefund : 0;
  const homeAheadLabelV2 = budgetTotal ? METRIC_LABELS.budgetSpent.label : homeHeadV2;
  const homeAheadPartsV2 = [
    homeAheadExpenseV2 > 0 ? `미리 적은 지출 ${numberWithCommas(homeAheadExpenseV2)}원` : homeAheadExpenseV2 < 0 ? `돌아온 돈 ${numberWithCommas(-homeAheadExpenseV2)}원` : "",
    homeAheadRefundV2 > 0 ? `환불 ${numberWithCommas(homeAheadRefundV2)}원` : "",
  ].filter(Boolean);
  const homeAheadNoteV2 = homeAheadExpenseV2 > 0 && !homeAheadRefundV2
    ? `${homeAheadLabelV2}에는 오늘 뒤 날짜로 미리 적은 지출 ${numberWithCommas(homeAheadExpenseV2)}원이 들어 있어요.`
    : homeAheadPartsV2.length ? `${homeAheadLabelV2}에는 오늘 뒤 날짜의 기록이 들어 있어요(${homeAheadPartsV2.join(" · ")}).` : "";
  const homeFootV2 = `<div class="hv2Foot"><div><span>예산</span><b${budgetTotal ? "" : ' class="is-muted"'}>${budgetTotal ? `${numberWithCommas(budgetTotal)}원` : budgetReadFailed ? "확인 불가" : "없음"}</b></div>`
    + (budgetTotal ? `<div><span>${METRIC_LABELS.budgetSpent.label}</span><b>${numberWithCommas(budgetUsed)}원</b></div>` : "")
    + (isCurrentMonth ? `<div><span>${todaySpend < 0 ? "오늘 돌아온 돈" : "오늘 쓴 돈"}</span><b${todaySpend || todayHasSpend ? "" : ' class="is-muted"'}>${todaySpend || todayHasSpend ? `${numberWithCommas(Math.abs(todaySpend))}원` : "아직 없어요"}</b>${todayOk || refundFailed ? "" : "<em>하루 한도를 넘었어요</em>"}</div>` : "")
    + (budgetUncovered ? `<p>${METRIC_LABELS.budgetUnset.label} ${numberWithCommas(budgetUncovered)}원</p>` : "")
    + (refundFailed && (budgetTotal || homeSpentHeroV2) && !homeOverUnsureV2 ? "<p>환불 차감을 확인하지 못했어요. 쓴 돈은 차감 전 금액이에요.</p>" : "")
    + (homeAheadNoteV2 ? `<p>${homeAheadNoteV2}${homeChartV2 ? " 그래프는 오늘까지예요." : ""}</p>` : "")
    + "</div>";
  const homeCelebrateV2 = month < currentMonthKst() && rows.length > 0 && budgetTotal > 0 && budgetUsed <= budgetTotal ? ` data-ab-celebrate="budget" data-ab-celebrate-key="${escapeHtml(householdId)}:${escapeHtml(month)}"` : "";
  // 큰 숫자가 1억 이상(쉼표 포함 11자 이상)이면 글자를 조금 줄인다(is-long). 사용률은 자리가 모자라면 다음 줄로 간다 — 320 폭에서 둘이 겹쳤다(V150 Codex 확인 필요).
  const homeHeroV2 = `<section class="hv2Card hv2Hero${homeHeroClsV2}"${homeCelebrateV2} aria-labelledby="hv2HeroT"><div class="hv2Top"><h2 class="hv2Eyebrow" id="hv2HeroT">${escapeHtml(homeHeadV2)}</h2>${homeHeroChipV2 ? `<span class="hv2Chip${homeHeroChipV2[0] ? ` ${homeHeroChipV2[0]}` : ""}">${homeHeroChipV2[1]}</span>` : ""}</div>`
    + `<div class="hv2Num"><p class="hv2Big${budgetTotal || homeSpentHeroV2 ? (numberWithCommas(homeBigV2).length >= 11 ? " is-long" : "") : " is-text"}">${budgetTotal || homeSpentHeroV2 ? `<b data-ab-num="${homeBigV2}" data-ab-num-unit="원" data-ab-num-label="${escapeHtml(homeHeadV2)}">${numberWithCommas(homeBigV2)}</b><small>원</small>` : "<b>확인 불가</b>"}</p>${budgetTotal ? `<span class="hv2Rate">예산 사용률 <b data-ab-num="${budgetUsedRatio}" data-ab-num-style="percent">${displayBudgetPercent}%</b></span>` : ""}</div>`
    + homeSayV2
    + (dailyAllowanceAmt && isCurrentMonth && !budgetOverAmt ? `<details class="abDailyHelp"><summary>하루 금액 계산</summary><p>남은 예산을 오늘 포함 ${remainDays}일로 나누며 원 미만은 버립니다.</p></details>` : "")
    + homeChartV2
    + `${homeFootV2}</section>`;
  // 이번 주·이어 가기·지난주 한 장(이번 달을 볼 때만 — 모델이 그 밖에는 null). 점선(고르게 쓸 때 하루)은 전체 예산 달에만 — 분류별 예산 달의 칸 금액에는
  // 예산을 정하지 않은 분류도 들어 있어 견줄 수 없다.
  // 다음 달로 넘어가는 주(일요일이 다음 달)의 예정 칸 = 다음 달 1일부터 그 일요일까지의 정기 지출(규칙·납부 항목 — 다음 달 기록은 아직 없어 빈 기록과 대조).
  // 이번 주 칸에만 쓴다 — ‘앞으로 나갈 돈’ 카드·한마디는 이번 달 범위 그대로다(V150 Codex 11).
  const homeWeekEndV2 = (() => { const ms = Date.parse(`${todayStr}T00:00:00Z`); return Number.isFinite(ms) ? new Date(ms + ((7 - new Date(ms).getUTCDay()) % 7) * 86400000).toISOString().slice(0, 10) : ""; })();
  const homeNextMonthV2 = shiftMonthString(month, 1);
  const homeWeekNextV2 = isCurrentMonth && reserveLoaded && !homeReserveUnread && homeWeekEndV2.slice(0, 7) === homeNextMonthV2
    ? homeUpcomingItemsV229150(homeUpcomingOut({ month: homeNextMonthV2, today: `${homeNextMonthV2}-01`, rows: [], plans: reservePlans, recurring, members }), homeNextMonthV2).filter((item) => item.date <= homeWeekEndV2)
    : [];
  // 이번 주·지난주 한 장의 ‘가계부를 시작한 날’ 은 지난달 기록까지 넣어 센다 — 만든 날보다 앞 날짜로 적은 기록이 지난달에만 있으면 이번 달 기록만으로는
  // 시작일이 만든 날로 남아 지난주 카드가 사라졌다(V150 Codex 재검토 11·12). 다른 카드가 쓰는 시작일(startedOn)은 그대로다.
  const homeStartV2 = householdStartYmd(selectedHousehold, [...safeArray(rows), ...safeArray(prevAmountRows)]) || startedOn;
  const homeWeekV2 = renderHomeV2WeekV229150(
    homeV2WeekModelV229150({ month, todayStr, rows, prevRows: prevAmountRows, upcomingItems: [...homeUpItemsV2, ...homeWeekNextV2], startedOn: homeStartV2 }),
    homeV2StreakModelV229150({ month, todayStr, rows, prevRows: prevAmountRows }),
    { month, householdId, monthLabel: homeMonthLabelV2 },
  );
  // 맨 위 한마디(이번 달만 — 카톡으로 막 들어온 기록 · 오늘·내일 나갈 정기 지출 · 오늘 기록 전이면 어제 쓴 돈). 저장·삭제 알림이 있는 화면에서는 그 알림이 한마디다.
  const homeMsgV2 = msg ? "" : renderHomeV2MsgV229150(homeV2MsgModelV229150({ month, todayStr, nowMs: qaFixedNowMs(), rows, prevRows: prevAmountRows, upcomingItems: homeUpItemsV2 }), { todayStr });
  const homeRecapV2 = renderHomeV2RecapV229150(homeV2LastWeekModelV229150({ month, todayStr, rows, prevRows: prevAmountRows, startedOn: homeStartV2 }));
  const homeCatsV2 = renderHomeV2CatsV229150(homeCatsModelV2, { month, householdId, monthLabel: isCurrentMonth ? "이번 달" : homeMonthLabelV2 });
  const homeUpV2 = homeUpItemsV2.length ? renderHomeV2UpcomingV229150({ upcoming: homeUpcoming, month, today: todayStr, href: roomOnly ? "" : homeReserveHref, schedule: homeScheduleText }) : "";
  const homePairV2 = (a = "", b = "") => (a && b ? `<div class="hv2Pair">${a}${b}</div>` : a || b);
  // ‘새로’ 표의 기준(V150 Codex 14): 이 응답의 최근 내역에 보인 기록(날짜 묶음이 그리는 앞 80행) 중 가장 늦은 저장 시각(밀리초).
  // 홈 스크립트는 이 값까지만 ‘본 것’ 으로 적는다 — 기기 시계·응답 뒤에 저장된 기록과 상관없다.
  const homeSeenMsV2 = safeArray(feedRows).slice(0, 80).reduce((max, row) => Math.max(max, Date.parse(String(row?.created_at || "")) || 0), 0);
  // V22.9.80 T-15: 빠른 입력의 결제수단 목록(기본 결제수단·등록 결제수단·지난 기록의 이름)은 낱말 끝에서만 맞는다(공유 판정 inputPaymentNameIn,
  // 카카오 저장의 등록 결제수단 판정과 같다). 예전에는 목록의 ‘토스’·‘현금’·‘카드’를 낱말 속에서도 찾아 "토스트 3000"이 결제수단 토스,
  // "현금영수증"이 현금, "교통카드 충전"·"라면 1500 현대 카드"가 카드였다(카카오는 없음·없음·현대카드).
  // V22.9.81 U-7: 고를 수만 있는 이름(data-ab-pick — 기본 목록의 ‘자동이체’)은 글에서 찾지 않고 공유 판정(detectInputPayment)에 맡긴다. 예전에는
  // "통신비 50000 자동이체"를 웹은 자동이체, 카카오는 계좌이체로 저장했다. 목록에서 직접 고르면 그대로 자동이체다.
  // V22.9.81 U-8: 분류 이름 맞춤(서버 분류를 부를 수 없을 때 쓰는 화면 안 추정 inferQuickCategory)도 낱말 끝에서만 맞는다. 예전에는 낱말 속 이름을
  // 찾아 "점심 9000 급여통장"이 급여였다(카카오 외식). 이름 뒤는 결제수단 이름과 같은 낱말 끝 규칙(공유 inputPaymentPatterns().after — 조사·
  // ‘했’ 같은 꼬리 허용, 영문·숫자로 끝나는 이름은 뒤에 영문·숫자가 없을 때)이고, 앞은 보지 않는다(‘대중교통’의 교통처럼 한국어 합성어는 끝이
  // 머리말이다). 비교는 양쪽 모두 소문자다(예전에는 이름만 대문자 그대로라 ‘OTT’ 같은 이름이 맞지 않았다).
  // V22.9.79 F-8: 날짜 칩(.dateChip) "오늘·어제"는 기기 시간대가 아니라 KST 날짜다. 예전에는 기기 시계의 로컬 getFullYear/getDate 를 써서
  // 미국·유럽에 있는 기기는 서버·한 줄 입력·카카오와 다른 날을 골랐다(LA 오전 10시 = KST 다음 날 02시). Date.now()+9h 의 UTC 날짜가 KST 날짜다
  // (한 줄 입력의 todayNow·insight-main 이 쓰는 방식과 같다). 이 스크립트는 홈 자산(mobile-home·mobile-home-shell)에 그대로 실린다.
  // V22.9.86 (V85:R-12, T-14): 날짜 칩의 고른 상태는 abQuickSyncMore 가 날짜 칸 값으로 정한다(aria-pressed + 옛 .on). 칩을 누를 때만이 아니라
  // 날짜를 직접 고르거나 한 줄 입력·초안 복원이 날짜를 바꿀 때도 맞는다. 요약 줄의 ‘오늘’도 같은 KST 날짜로 본다(예전에는 기기 시계라 F-8 과 같은 어긋남).
  // V22.9.86 (V86:V-5, T-18 빈 달): 들어온 돈·나간 돈 금액은 0원이면 부호를 붙이지 않는다(빈 달 홈이 ‘+0원 · -0원’이었다).
  // V22.9.90(사용자 피드백 2026-10-30 "점심 12000원 현금 이라고 적으면 점심 12000원 현 까지만 인식"): 한 줄 입력은 한글 조합 중에도 글자마다 읽는다.
  // 예전(V22.8.89)에는 조합 중 input 을 건너뛰어 마지막 글자(‘금’)가 띄어쓰기·다른 입력으로 조합이 끝날 때까지 결제수단·분류에 반영되지 않았다.
  // 읽기(applySmart(false))는 한 줄 입력 칸의 값을 바꾸지 않고 다른 칸만 채우므로 조합을 끊지 않는다. 조합 중 Enter 는 예전처럼 저장하지 않는다.
  // 조합 중 읽기는 composing 을 넘겨 가계부 분류 요청을 조합이 끝날 때(compositionend 의 읽기)로 미룬다(공유 컨트롤러 apply, 독립 검토).
  // V22.9.165 W4(V161:F-1 = AGY d-web C1): 거래내역 ‘이 페이지에서 빠른 검색’ 은 행 제목 칸의 글 전체(textContent)를 읽어 화면 읽기용 글(‘수정·삭제’·날짜·‘지출자’)과 두 벌 제목을
  // 함께 찾았다 — ‘수정’ 이 모든 행에 맞고, 금액 가리기를 켜도 숨긴 원래 제목의 ‘오천원’·‘7300’ 과 가린 금액으로 행이 찾혔다. 이제 행 본문(.v8-tx-main)에 지금 보이는 글만 찾는다:
  // 보이는 제목 한 벌(가리기를 켰으면 금액 낱말 없는 .abTitleSafe, 껐으면 원래 제목 .abTitleFull), 분류·결제수단·지출자 이름 줄(.v8-tx-meta 의 보이는 글), 금액(가리기를 끈
  // 때만 — 켜면 금액 strong 과 가린 금액 .abPrivateAmount 는 빼고). 빼는 것은 화면 읽기 전용 글(.srOnly — 날짜·‘지출자’·‘수정·삭제’), 숨긴 제목 한 벌, ‘새로’ 표(hv2New)다.
  // 글은 바탕처럼 보이는 글 그대로 이어 붙여 부분 일치로 찾는다(쉼표 무시 같은 새 규칙 없음). 편집 칸의 메모 값은 읽지 않는다(가린 금액이 다시 찾힌다).
  // Codex 처음 검토 W4(12-08): 칸을 그대로 이어 붙여 ‘주유교통’(제목 ‘주유’ + 분류 줄 ‘교통’)·‘월급급여’ 가 어느 줄에도 없는데 찾혔다 — 칸(제목 b·분류 줄 .v8-tx-meta·
  // 금액 strong·묶음 div) 앞뒤에 줄바꿈 글자(String.fromCharCode(10) — 검색 칸에 칠 수 없는 글자)를 두어 한 칸 안에서만 맞게 한다. 칸 안의 글(‘교통 · 국민카드’)은 그대로다.
  // 찾는 중에 가리기를 바꾸면(html 의 data-ab-hide-amounts) 같은 검색어로 다시 거른다. 분류·결제수단·날짜로 좁히기는 위 필터 양식도 한다.
  // V22.9.97 홈 HTML 예산(35 KiB, validate-ui-perf-v22940): 후원 줄·사이드바 후원 링크를 더하기 전 여유가 32 B 뿐이었다. 맨 끝의 바이트 줄이기(빈 요소의
  // ‘/>’ 빼기)에 빈 option 의 끝 태그 빼기를 더한다 — HTML 규칙상 생략할 수 있는 태그라 브라우저가 만드는 DOM 은 같다(분류·결제수단 목록 75개 = 675 B).
  return `<!doctype html><html lang="ko"${supporterHtmlAttr(!!supporter)}><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><meta name="theme-color" content="#3182f6"/><title>${title} · 모바일</title><link rel="stylesheet" href="${MOBILE_HOME_CSS_ASSET_PATH}"/>${focusTab === "transactions" ? "" : `<link rel="stylesheet" href="${HOME_V2_CSS_ASSET_PATH}"/><script>document.documentElement.classList.add("hv2Js")</script>`}${supporterHeadHtml({ viewer: !!supporter })}</head><body>${setupBand}${renderUnifiedNav(appNavActive, { month, householdId, householdName: householdChoiceLabelV229118(selectedHousehold, households) || selectedHousehold?.name || "가계부", showSidebarDashboard: true, sidebarRows: rows, sidebarBudget: budget, role: String(selectedHousehold?.role || "") })}<header class="appTop" id="top"><div class="topLine"><h1>${escapeHtml(householdChoiceLabelV229118(selectedHousehold, households) || selectedHousehold?.name || "가계부")}</h1>${supporter ? supporterBadgeHtml() : ""}</div><form class="selectLine" method="get" action="/app">${monthNavHidden}<select name="household_id" onchange="this.form.submit()">${households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}"${h.id === householdId ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name)}</option>`).join("")}</select><input type="month" name="month" value="${escapeHtml(month)}" onchange="this.form.submit()"/></form>${monthAwayHtml}</header><main class="wrap">${focusTab === "transactions" ? txViewHtml : `<div class="hv2" data-hv2-hh="${escapeHtml(householdId)}" data-hv2-seen="${homeSeenMsV2}">${homeMsgV2}${homeHeroV2}
${entryBarHtml}
${homeRecapV2}
${homePairV2(homeWeekV2, homeUpV2 || homeReserveCard)}
${homeChallengeHtml}
<section id="feed" class="panel"><h2>최근 내역</h2>${homeCalendarLink}${firstRecordDone ? `<details class="homeFeedFilter"${hasMobileFilter ? " open" : ""}><summary><b>필터</b><span>${hasMobileFilter ? `적용 중 · ${numberWithCommas(feedSource.length)}건` : "전체"}</span></summary>${mobileFilterForm}${feedLinks}</details>` : ""}<div id="v8Feed">${firstRecordDone ? (feedRows.length ? renderV8TxDayGroups(feedRows, currentPath, appCanEditRow, [], false, feedSource, { showSpender: homeShowSpender, homeV2: true }) : renderV8TxCards([], currentPath, appCanEditRow, [], false, { filtered: hasMobileFilter })) : onboardingHtml}</div>${feedSource.length > feedRows.length ? `<a class="btn" style="margin-top:10px" href="${escapeHtml(`${baseAppPath}&feed=all`)}#feed">전체 ${numberWithCommas(feedSource.length)}건 조회</a>` : ""}</section>
${homePairV2(homeCatsV2, renderHomeSummaryCard({ month, householdId, stats, upcoming: homeUpV2 ? null : homeUpcoming, reserveLoaded, isCurrentMonth, layoutHref: homeReportCardsHtml ? "" : homeLayoutHref, deltaText: appMomRate === null ? "" : expenseDeltaText, deltaClass: expenseDeltaClass, refundNote: homeRefundNote, roomView: roomOnly }))}
${homeReportCardsHtml}
${homeCalendarHtml}
${homeShortcutsHtml}<details class="homeInsights hv2Trend"${trendView ? " open" : ""}><summary>소비 흐름</summary><section class="homeGrid"><div class="homeCard"><h2>소비 흐름</h2>${homeTrendHtml}</div></section></details>
<section id="add" class="panel" data-ab-draft-user="${escapeHtml(sessionUserId || "")}" data-ab-draft-household="${escapeHtml(householdId)}"><h2>빠른 입력</h2>${!appCanWrite ? `<div class="empty">${roomView ? "방 전용 보기에서는 기록할 수 없어요. 단톡방에서 말로 남기거나, 로그인하면 여기서 기록할 수 있어요." : "현재 권한(조회 전용/승인 대기)은 입력이 제한됩니다. 가계부 관리자에게 권한을 요청하세요."}</div>` : `<div class="smartLine"><input id="smartInput" type="text" autocomplete="off" enterkeyhint="done" placeholder="한 줄 입력: 점심 12000 국민카드"${sharePrefill ? ` value="${escapeHtml(sharePrefill)}" data-ab-shared="1"` : ""}/></div><p class="smartHint">내용·금액·결제수단을 적으면 아래 항목에 반영됩니다. 예: 커피 5천 현금</p><form class="form" method="post" action="/admin/transactions">${hidden}<input type="hidden" name="raw_text" id="rawTextInput"/><div class="seg"><label><input type="radio" name="type" value="expense" checked/><span>지출</span></label><label><input type="radio" name="type" value="income"/><span>수입</span></label></div><input id="amountInput" class="amountInput" type="text" name="amount" inputmode="numeric" autocomplete="off" placeholder="예: 12,000" required/><input id="memoInput" name="memo" placeholder="내용 예: 점심, 쿠팡, 병원"/><div class="chipRow" id="freqChips">${inputChips}</div><details class="quickMore" id="quickMore"><summary><span>자세히</span><em id="quickMoreSummary" data-ab-quick-summary>${escapeHtml(quickMoreSummaryText)}</em></summary><div class="quickMoreBody"><div class="dateRow"><input id="txDate" type="date" name="transaction_date" value="${escapeHtml(quickInputDate)}"/><button type="button" class="dateChip" data-day="0">오늘</button><button type="button" class="dateChip" data-day="-1">어제</button></div>${appIsManager ? `<div class="grid2"><select name="user_id">${spenderOptions}</select>` : "<div>"}<input name="payment_method" list="paymentList" id="payInput" placeholder="결제수단"/></div>${payChips ? `<div class="chipRow payChips"><span class="chipRowLabel">결제수단</span>${payChips}</div>` : ""}<input id="catInput" name="category" list="categoryList" placeholder="분류 자동추천"/></div></details><div class="quickSubmit"><button type="submit">기록 저장</button><p class="quickAfter" id="quickAfter" data-ab-quick-after data-bsc="${escapeHtml(quickBudgetScope)}" data-remaining="${refundFailed ? 0 : Math.max(0, Number(budgetRemaining) || 0)}" data-has-budget="${budgetTotal && !refundFailed ? "1" : "0"}" data-income="${Math.max(0, Number(stats.totals?.income || 0))}">${escapeHtml(quickAfterBaseText)}</p></div></form>`}</section>
${HOME_SUPPORT_LINE_V22997}</div>`}<datalist id="categoryList">${categoryList}</datalist><datalist id="paymentList">${paymentList}</datalist></main>${saveFeedbackHtml}<nav class="bottom"><a class="tab${focusTab === "transactions" ? "" : " active"}" href="${escapeHtml(resetAppPath)}#top"><i>🏠</i><span>홈</span></a><a class="tab${focusTab === "transactions" ? " active" : ""}" href="${escapeHtml(`${resetAppPath}&tab=transactions`)}"><i>📄</i><span>기록</span></a><a class="tab tabAdd" href="#add"><i>＋</i><span>입력</span></a><a class="tab" href="/budgets?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}"><i>📊</i><span>예산</span></a><a class="tab" href="/menu?month=${encodeURIComponent(month)}${householdId ? `&household_id=${encodeURIComponent(householdId)}` : ""}"><i>☰</i><span>전체</span></a></nav><script>(function(){var q=document.getElementById('v8Search');if(q){var f=function(){var s=q.value.toLowerCase(),hide=document.documentElement.hasAttribute('data-ab-hide-amounts'),h=hide?'abTitleFull':'abTitleSafe',see=function(n){if(n.nodeType===3)return n.nodeValue||'';if(n.nodeType!==1)return '';var c=n.classList;if(c.contains('srOnly')||c.contains(h)||c.contains('hv2New')||hide&&(n.tagName==='STRONG'||c.contains('abPrivateAmount')))return '';var t='',k=n.tagName==='B'||n.tagName==='STRONG'||n.tagName==='DIV'||c.contains('v8-tx-meta')?String.fromCharCode(10):'';for(var i=0;i<n.childNodes.length;i++)t+=see(n.childNodes[i]);return k+t+k;};document.querySelectorAll('.v8-tx').forEach(function(x){x.style.display=see(x.querySelector('.v8-tx-main')||x).toLowerCase().indexOf(s)>=0?'block':'none';});};q.addEventListener('input',f);if(window.MutationObserver)new MutationObserver(function(){if(q.value)f();}).observe(document.documentElement,{attributes:true,attributeFilter:['data-ab-hide-amounts']});}var amount=document.getElementById('amountInput');document.querySelectorAll('.chipRow button').forEach(function(btn){btn.addEventListener('click',function(){var payOnly=this.getAttribute('data-pay-only');var pay=document.getElementById('payInput');if(payOnly){if(pay){pay.value=payOnly;pay.dispatchEvent(new Event('change',{bubbles:true}));}return;}var memo=document.getElementById('memoInput');var cat=document.getElementById('catInput');if(memo)memo.value=this.getAttribute('data-memo')||'';if(cat)cat.value=this.getAttribute('data-cat')||'';var chipPay=this.getAttribute('data-pay');if(pay&&chipPay&&!pay.value){pay.value=chipPay;pay.dispatchEvent(new Event('change',{bubbles:true}));}if(cat)cat.dispatchEvent(new Event('change',{bubbles:true}));if(memo)memo.dispatchEvent(new Event('change',{bubbles:true}));if(amount&&!amount.value){amount.focus();}});});document.querySelectorAll('.dateChip').forEach(function(btn){btn.addEventListener('click',function(){var d=new Date(Date.now()+32400000+Number(this.getAttribute('data-day')||0)*86400000);var v=d.toISOString().slice(0,10);var inp=document.getElementById('txDate');if(inp){inp.value=v;inp.dispatchEvent(new Event('change',{bubbles:true}));}});});var _tabs=document.querySelectorAll('.bottom a.tab');function _setActive(hash){_tabs.forEach(function(t){var h=t.getAttribute('href')||'';t.classList.toggle('active',h===hash);});}_tabs.forEach(function(t){var h=t.getAttribute('href')||'';if(h.charAt(0)==='#'){t.addEventListener('click',function(){_setActive(h);});}});var _secs=[['#add','add'],['#feed','feed']];window.addEventListener('scroll',function(){var y=window.scrollY+120;var on='#top';_secs.forEach(function(p){var el=document.getElementById(p[1]);if(el&&el.offsetTop<=y)on=p[0];});_setActive(on);},{passive:true});var smart=document.getElementById('smartInput');function parseKoreanAmount(text){return parseMobileAmountText(text);}function abNorm(v){return String(v||'').replace(/[~!@#$%^&*_=+\`|\\\\{}\\[\\]:;"'<>?]/g,' ').replace(/[()]/g,' ').replace(/\\s+/g,' ').trim();}function detectQuickType(text){return transactionTypeFromText(text,window.AB_CATEGORY_RULES||[]);}function parseQuickDate(text){return quickInputDate(text);}function detectQuickPayment(text){var payOpts=[];document.querySelectorAll('#paymentList option').forEach(function(o){if(o.value&&!(o.getAttribute&&o.getAttribute('data-ab-pick')))payOpts.push(o.value);});payOpts.sort(function(a,b){return b.length-a.length;});for(var i=0;i<payOpts.length;i++){if(inputPaymentNameIn(text,payOpts[i]))return payOpts[i];}return detectInputPayment(normalizeInputText(text));}var quickRules=(window.AB_CATEGORY_RULES||[]);function inferQuickCategory(text,type){var raw=abNorm(text).toLowerCase(),after=inputPaymentPatterns().after;var optionHit='';document.querySelectorAll('#categoryList option').forEach(function(o){var v=abNorm(o.value).toLowerCase();if(!v||optionHit)return;for(var at=raw.indexOf(v),seen=0;at>=0&&seen<16;at=raw.indexOf(v,at+1),seen++){var rest=raw.slice(at+v.length);if(/[a-z0-9]$/.test(v)?!/^[a-z0-9]/.test(rest):after.test(rest)){optionHit=o.value;return;}}});if(optionHit)return optionHit;return inferInputCategory(normalizeInputText(text).toLowerCase(),type,quickRules);}function stripQuickMemo(text,amountText,payment,category,type){return cleanInputMemo(text,amountText,type,payment,category);}var abSmartState = (${quickSmartInputController.toString()})({amount:parseKoreanAmount,date:quickInputDate,type:detectQuickType,payment:detectQuickPayment,category:inferQuickCategory,memo:stripQuickMemo,sync:abQuickSyncMore});function applySmart(clearInput,composing){abSmartState.apply(clearInput,composing);}

function abQuickTypeLabels(){var inc=!!document.querySelector('#add input[name=type][value=income]:checked');var who=document.querySelector('#add select[name=user_id]');var o=who&&who.options[0];if(o&&!o.value)o.text=inc?'수입자 선택':'지출자 선택';var pay=document.getElementById('payInput');if(pay)pay.placeholder=inc?'입금 계좌·수단':'결제수단';}function abQuickSyncMore(){abQuickTypeLabels();var d=document.getElementById('txDate');var dv=d&&d.value?d.value:'';var kstDay=function(n){return new Date(Date.now()+32400000+n*86400000).toISOString().slice(0,10);};document.querySelectorAll('.dateChip').forEach(function(x){var on=!!dv&&dv===kstDay(Number(x.getAttribute('data-day')||0));x.setAttribute('aria-pressed',on?'true':'false');x.classList.toggle('on',on);});var out=document.querySelector('[data-ab-quick-summary]');if(!out)return;var pay=document.getElementById('payInput');var cat=document.getElementById('catInput');var who=document.querySelector('#add select[name=user_id]');var parts=[];parts.push(dv===kstDay(0)?'오늘':dv===kstDay(-1)?'어제':dv.length===10&&dv.charAt(4)==='-'&&dv.charAt(7)==='-'?(dv.slice(0,4)===kstDay(0).slice(0,4)?'':Number(dv.slice(0,4))+'년 ')+Number(dv.slice(5,7))+'월 '+Number(dv.slice(8,10))+'일':(dv||'날짜'));if(pay&&pay.value)parts.push(pay.value);if(who&&who.selectedIndex>=0&&who.options[who.selectedIndex]&&who.value)parts.push(who.options[who.selectedIndex].text);if(cat&&cat.value)parts.push(cat.value);out.textContent=parts.join(' · ');}function abQuickSyncAfter(){abSmartState.preview();}var abImeComposing=false;if(smart){smart.addEventListener('compositionstart',function(){abImeComposing=true;});smart.addEventListener('compositionend',function(){abImeComposing=false;applySmart(false);});smart.addEventListener('input',function(e){applySmart(false,abImeComposing||!!(e&&e.isComposing));});smart.addEventListener('keydown',function(e){if(e.key==='Enter'&&!abImeComposing&&!e.isComposing){e.preventDefault();applySmart(true);}});if(smart.value&&smart.getAttribute('data-ab-shared')){applySmart(false);}}['txDate','payInput','catInput','amountInput'].forEach(function(id){var el=document.getElementById(id);if(el){el.addEventListener('input',function(){abQuickSyncMore();abQuickSyncAfter();});el.addEventListener('change',function(){abQuickSyncMore();abQuickSyncAfter();});}});var whoSel=document.querySelector('#add select[name=user_id]');if(whoSel)whoSel.addEventListener('change',abQuickSyncMore);document.addEventListener('change',function(e){if(e.target&&e.target.name==='type'){abQuickTypeLabels();abQuickSyncAfter();}});abQuickSyncMore();abSmartState.preview(true);var addForm=document.querySelector('#add form.form');if(addForm)addForm.addEventListener('submit',function(){var rawEl=document.getElementById('rawTextInput');if(rawEl&&!rawEl.value){var memo=document.getElementById('memoInput')?.value||'';var amt=document.getElementById('amountInput')?.value||'';var pay=document.getElementById('payInput')?.value||'';var cat=document.getElementById('catInput')?.value||'';rawEl.value=[memo,amt,pay,cat].filter(Boolean).join(' ');}});window.copyMemeText=function(btn){var text=btn.getAttribute('data-share')||'';if(navigator.clipboard){navigator.clipboard.writeText(text).then(function(){btn.textContent='복사됨';});}else{btn.textContent=text;}};})();</script>${focusTab === "transactions" ? "" : `<script src="${HOME_V2_JS_ASSET_PATH}" defer></script>`}</body></html>`.replace(/(<(?:input|meta|link|br|hr)\b[^>]*?)\/>/g,"$1>").replace(/(<option\b[^>]*>)<\/option>/g,"$1");
}

async function fetchMonthAmountRows(env, month, householdId, { withDate = false, withSource = false } = {}) {
  if (!householdId) return [];
  const params = new URLSearchParams();
  params.set("select", "type,amount");
  // V22.9.37 감사 D12: 지난달 같은 기간 비교에만 날짜 칸을 더한다. 월별 추이는 예전처럼 금액만 읽는다.
  if (withDate) params.set("select", "type,amount,transaction_date");
  // V22.9.150 홈 개편: 지난달 기록의 출처·저장 시각·분류 — 달을 넘긴 이번 주의 기록 띠·기록 이어 가기·1일의 ‘방금 카톡’ 한마디(V150 Codex 8·11).
  // 같은 조회에 칸만 더한다(요청 수 그대로). 지난달 합계(prevStats)는 금액·종류·날짜만 쓰므로 그대로다.
  // 원문(raw_text)은 정기 자동 기록 판정(isRecurringSourceRow — 출처 칸이 비고 원문에만 ‘recurring:’ 표식이 있는 옛 기록 — 재검토 11)에,
  // 메모(memo)는 지난달 날짜로 방금 들어온 기록의 한마디 이름에 쓴다. 메모 칸을 읽지 않으면 메모가 있는 기록도 원문에서 만든 이름이 나갔다
  // (픽스처는 모든 칸을 돌려줘 가려져 있었다 — 조회 칸만 돌려주는 운영에서만. 검사 고쳐 쓰기 중 발견).
  if (withDate && withSource) params.set("select", "type,amount,transaction_date,source,created_at,category,raw_text,memo");
  params.set("transaction_date", `gte.${month}-01`);
  params.append("transaction_date", `lt.${nextMonthStart(month)}`);
  params.set("household_id", `eq.${householdId}`);
  params.set("order", "transaction_date.desc");
  return fetchPostgrestRows(env, `/rest/v1/transactions?${params.toString()}`, { maxRows: 10000 });
}

// V22.9.102(사용자 2026-11-05 “거래 검색 완전 엉망”): 홈·기록 탭의 필터 검색어는 띄어쓰기로 나눈 낱말마다 맞춘다(모두 맞아야 한다).
// 낱말은 내용·분류·결제수단·원문에 더해 지출자 이름(attachSpenderNames 의 spender_name)과 금액 숫자(‘4500’·‘4,500’·‘4500원’)에도 맞는다.
// 예전에는 검색어 전체를 한 덩어리로 내용·분류·결제수단·원문에만 대었다 — ‘카페 라떼’처럼 띄어 적거나 금액·이름을 적으면 0건이었다.
// V22.9.109 G-1·G-7: 낱말 규칙(filterNeedleTokens·filterRowMatchesToken)은 domain/transactions-core.js 로 옮겨 상단 통합 검색과 같이 쓴다.

function filterMobileTransactionRows(rows = [], filters = {}) {
  const type = filters.type === "income" ? "income" : filters.type === "expense" ? "expense" : "all";
  const tokens = filterNeedleTokens(filters.q);
  const quality = String(filters.quality || "all");
  const date = String(filters.date || "");
  const category = String(filters.category || "");
  const payment = String(filters.payment_method || "");
  const settled = typeof filters.settledOf === "function" && ["open", "done", "changed"].includes(filters.type) ? filters.type : "";
  return safeArray(rows).filter((row) => {
    if (settled && filters.settledOf(row) !== settled) return false;
    if (type !== "all" && row.type !== type) return false;
    if (date && String(row.transaction_date || "") !== date) return false;
    if (tokens.length && !tokens.every((token) => filterRowMatchesToken(row, token))) return false;
    if (category && !(category === "__missing" ? isMissingCategory(row.category) : String(row.category || "") === category)) return false;
    if (payment && !(payment === "__missing" ? isMissingPayment(row.payment_method) : String(row.payment_method || "") === payment)) return false;
    if (quality === "missing_category" && !isMissingCategory(row.category)) return false;
    if (quality === "missing_payment" && !(row.type === "expense" && isMissingPayment(row.payment_method))) return false;
    if (quality === "missing_any" && !(isMissingCategory(row.category) || (row.type === "expense" && isMissingPayment(row.payment_method)))) return false;
    if (quality === "kakao_only" && !String(row.source || "").includes("kakao")) return false;
    if (quality === "web_only" && !String(row.source || "").includes("web")) return false;
    return true;
  });
}

// V22.9.34 2차 점검 B10: 같은 이름의 값이 여러 번 오면(예전 화면의 category=&category=교통) 마지막의 비어 있지 않은 값을 쓴다.
function lastNonEmptyParam(params, name) {
  const values = params.getAll(name).map((value) => String(value || "").trim()).filter(Boolean);
  return values.length ? values[values.length - 1] : "";
}

async function handleMobileV8Page(request, env, url) {
  const [userId, adminOk] = await Promise.all([
    verifyUserSession(request, env),
    verifyAdminSession(request, env),
  ]);
  if (!userId && !adminOk) return redirectResponse("/my");
  const title = escapeHtml(appName(env));
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  let households = [];
  let selectedHousehold = null;
  if (userId) {
    const access = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
    if (access.restricted) {
      const user = await fetchUserById(env, userId);
      return myAccessStatusResponse({ env, user, household: access.restricted, role: access.restricted.role, month });
    }
    households = access.households;
    selectedHousehold = access.selected;
    // V22.9.63 감사(웹 2): 내 가계부가 아닌 ID 는 시작 화면이 아니라 찾을 수 없음(404)으로 답한다(V22.9.37 H9, /menu 와 같다).
    if (access.invalidRequested && households.length && !householdIdWasRemembered(request)) {
      const user = await fetchUserById(env, userId);
      return householdNotFoundResponse({ env, user, requestedId: access.invalidRequested });
    }
    if (!selectedHousehold) {
      const user = await fetchUserById(env, userId);
      return htmlResponse(renderMyStartChoiceHtml({ env, user, err: "no_household" }));
    }
  } else {
    households = await fetchAdminHouseholds(env, [url.searchParams.get("household_id")]);
    // V22.9.154 Codex 처음 검토 P1: 주소의 가계부가 없으면 첫 가계부로 바꿔 그리지 않는다(빠른 입력·숨은 칸이 다른 가계부로 가던 길). 없으면 404,
    // 읽기가 실패하면 fetchAdminHouseholds 가 던져 라우터가 503 으로 답한다. 주소에 가계부가 없을 때만 첫 가계부다(예전 그대로).
    const requestedId = String(url.searchParams.get("household_id") || "").trim();
    if (requestedId) {
      selectedHousehold = households.find((h) => String(h.id).toLowerCase() === requestedId.toLowerCase()) || null;
      if (!selectedHousehold) return householdNotFoundResponse({ env, requestedId, listHref: "/admin/households" });
    } else {
      selectedHousehold = households[0] || null;
    }
  }
  const householdId = selectedHousehold?.id || "";
  const mobileType = url.searchParams.get("type") === "income" ? "income" : url.searchParams.get("type") === "expense" ? "expense" : "all";
  const mobileQ = String(url.searchParams.get("q") || "").trim();
  const mobileQuality = ["missing_any", "missing_category", "missing_payment", "kakao_only", "web_only"].includes(String(url.searchParams.get("quality") || "")) ? String(url.searchParams.get("quality")) : "all";
  const mobileDate = isValidTransactionDateString(url.searchParams.get("date") || "") ? String(url.searchParams.get("date")) : "";
  const mobileCategory = String(url.searchParams.get("category_text") || "").trim() || lastNonEmptyParam(url.searchParams, "category");
  const mobilePayment = String(url.searchParams.get("payment_method") || "").trim();
  const canLoadWriteOptions = !!selectedHousehold && (adminOk || canWriteMyHousehold(String(selectedHousehold.role || "")));
  const includeReserve = !!selectedHousehold && month === currentMonthKst();
  // V22.9.80 V76 M-7: 플래그가 켜진 홈은 연결한 환불 차감을 한 번 더 읽는다. 대신 홈 구성 줄을 아래 설정 조회에 합쳐 홈 조회 9회를 지킨다.
  const refundOn = !!selectedHousehold && refundLinksEnabled(env);
  const layoutKey = homeLayoutKey(selectedHousehold?.id || "", userId || "shared");
  // V22.9.95 후원: 로그인한 사용자의 후원자 표시도 아래 설정 조회 한 번에 얹는다(홈 조회 9회 그대로). 관리자 세션은 읽지 않는다.
  const homeSupporterKey = !adminOk && userId && !env?.__AB_ROOM_VIEW ? supporterSettingsKey(userId) : "";
  const trendMonthly = !!selectedHousehold && url.searchParams.get("tab") !== "transactions" && url.searchParams.get("trend") === "monthly";
  // V22.9.173: 거래 내역 탭이면 정산 완료 표시 줄(과 고르기 화면의 되돌리기 줄)을 같은 설정 조회 한 번에 얹어 읽는다.
  // V171:F-27: 기록할 수 있는 사람의 홈은 분류 목록 줄도 얹어, 기록 칸의 분류 제안에 ‘내 분류’ 이름이 든다.
  const categoryKey = canLoadWriteOptions ? categorySettingsKey(householdId) : "";
  const settledRequest = settledTabRequestV229173({ url, userId, household: selectedHousehold, month, roomView: !!env?.__AB_ROOM_VIEW });
  const homeSettingsPromise = selectedHousehold
    ? fetchMobileHomeSettings(env, householdId, month, { includeReserve, includePayment: canLoadWriteOptions, includeMemberPolicy: !adminOk && String(selectedHousehold?.role || "").toLowerCase() === "member", extraKeys: [...(refundOn ? [layoutKey] : []), homeSupporterKey, categoryKey, ...(settledRequest?.keys || [])].filter(Boolean) })
    : Promise.resolve({ aliases: {}, reservePlans: [], paymentAssets: [], challengeValue: {} });
  // V22.8.94 (8.4): 홈 구성은 (가계부·사용자)별 설정 한 줄이다. 읽지 못해도 홈은
  // 기본 순서로 그려야 하므로 실패를 삼킨다 — 설정 조회가 홈을 막을 이유는 없다.
  // V22.9.16: 렌더 직전에 따로 기다리던 것을 아래 묶음에 같이 넣었다(왕복 한 단계 절감).
  const homeLayoutSettingPromise = refundOn
    ? homeSettingsPromise.then((settings) => settings.extra?.get(layoutKey) || "")
    : getSettingValue(env, layoutKey).catch(() => "");
  // 차감 읽기 범위: 지난달 1일(같은 기간 비교)부터, 월별 흐름을 보면 그 6개월 첫날부터 이번 달 끝까지.
  const refundPromise = refundOn
    ? loadRefundDeductions(env, { householdId, start: `${addMonthsYm(month, trendMonthly ? -5 : -1)}-01`, end: nextMonthStart(month) })
    : Promise.resolve(null);
  // V22.9.126 FC-5: 예산 읽기가 잠깐 실패해도 홈이 ‘예산 미설정’ 이라고 하지 않도록 엄격하게 읽고, 실패는 표시만 해 둔다(빈 목록으로 그린다).
  let budgetReadFailed = false;
  const [members, rawMonthlyRows, prevAmountRows, monthlyTrendRows, budgets, homeSettings, homeLayoutSetting, recurringRules, refundRead] = await Promise.all([
    selectedHousehold ? fetchHouseholdMembers(env, selectedHousehold.id, { aliasesPromise: homeSettingsPromise.then((settings) => settings.aliases) }) : [],
    selectedHousehold ? fetchAdminRows(env, { month, householdId, type: "all" }) : [],
    // V22.9.37 감사 D12: 지난달 비교는 같은 기간(1일~오늘)끼리 하므로 날짜 칸을 함께 읽는다.
    selectedHousehold ? fetchMonthAmountRows(env, addMonthsYm(month, -1), householdId, { withDate: true, withSource: true }) : [],
    // P3-⑧ 월별 트렌드: 금액만, 최근 6개월까지. 거래내역 탭에서는 쓰지 않으므로 건너뛴다.
    trendMonthly
      ? Promise.all(Array.from({ length: 6 }, (_, i) => {
          const ym = addMonthsYm(month, i - 5);
          return fetchMonthAmountRows(env, ym, householdId).then((rs) => {
            const st = calculateStats(safeArray(rs));
            return { month: ym, income: st.totals.income, expense: st.totals.expense };
          // V22.9.37 감사 D14: 조회 실패를 0원으로 그리지 않고 확인 불가로 표시한다.
          }).catch(() => ({ month: ym, income: 0, expense: 0, failed: true }));
        }))
      : [],
    selectedHousehold ? fetchBudgets(env, householdId, month, { strict: true }).catch(() => { budgetReadFailed = true; return []; }) : [],
    homeSettingsPromise,
    homeLayoutSettingPromise,
    // V22.9.78 감사 V76 W-5: '앞으로 나갈 돈'이 반영 대기 고정지출을 센다. 정기 항목과 같은 조건(이번 달)에서만 같은 묶음으로
    // 읽어 직렬 깊이는 그대로다. 못 읽으면 null 이고 카드는 0원으로 단정하지 않고 '확인 불가'라고 적는다.
    includeReserve ? fetchRecurringStrict(env, householdId).catch(() => null) : [],
    refundPromise,
  ]);
  const reservePlans = homeSettings.reservePlans;
  const paymentAssetRows = homeSettings.paymentAssets;
  const rows = attachSpenderNames(rawMonthlyRows, members);
  const mobileFilters = { type: mobileType, q: mobileQ, quality: mobileQuality, date: mobileDate, category: mobileCategory, payment_method: mobilePayment };
  const settledState = settledRequest ? settledTabStateV229173({ settings: homeSettings, rows, members, householdId, month, filter: String(url.searchParams.get("type") || "") }) : null;
  const filteredRows = filterMobileTransactionRows(rows, { ...mobileFilters, type: settledState?.filter || mobileType, settledOf: settledState?.of });
  const settledTab = settledState ? { ...settledState, canPick: settledRequest.canPick, chips: settledChipsV229173(settledState, filterMobileTransactionRows(rows, { ...mobileFilters, type: "expense" })) } : null;
  // V22.9.80 V76 M-7: 차감(환급 날짜의 달에 원지출 분류로)을 이번 달·지난달 같은 기간·월별 흐름에 반영한다. 플래그가 꺼져 있으면 빈 목록이다.
  const refundEntries = safeArray(refundRead?.entries);
  const monthEntries = refundDeductionsInRange(refundEntries, `${month}-01`, `${month}-31`);
  const stats = refundAdjustedStats(calculateStats(rows), monthEntries);
  // V22.9.37 감사 D12: 이번 달은 지난달 "같은 기간(1일~오늘)"과 견준다. 지난달 전체와 견주면 월초에는 늘 덜 쓴 것처럼 보였다.
  const todayKey = formatDate(nowKstDate());
  const prevMonthKey = addMonthsYm(month, -1);
  const prevSameDay = month === todayKey.slice(0, 7);
  const prevStats = refundAdjustedStats(calculateStats(prevSameDay ? safeArray(prevAmountRows).filter((row) => String(row.transaction_date || "").slice(8, 10) <= todayKey.slice(8, 10)) : prevAmountRows), refundDeductionsInRange(refundEntries, `${prevMonthKey}-01`, `${prevMonthKey}-${prevSameDay ? todayKey.slice(8, 10) : "31"}`));
  const budget = budgetSummary(rows, budgets, { refundDeductions: monthEntries });
  const monthlyTrend = refundEntries.length ? safeArray(monthlyTrendRows).map((item) => {
    if (item.failed) return item;
    const applied = refundDeductionApplied(item.expense, refundDeductionsInRange(refundEntries, `${item.month}-01`, `${item.month}-31`)).applied;
    return applied ? { ...item, income: item.income - applied, expense: item.expense - applied } : item;
  }) : monthlyTrendRows;
  // V22.9.40 A4(감사 H11): 나간 참여자의 기록은 참여 행이 지워져 "이전 참여자"로 보였다. /u/api/* 와 같은 조회로 명단에 없는
  // 지출자가 있을 때만 사용자 행 이름을 한 번에 읽는다(없으면 추가 조회 0, 실패하면 예전 문구). 챌린지 조회와 함께 기다려 깊이를 덜 늘린다.
  // Lucian E #088: only an empty month with no previous-month rows needs the
  // user-authorized, household-scoped existence read. An error is unknown, not zero.
  const [reportChallenge, formerSpenders, ledgerHasRecords] = await Promise.all([
    buildReportChallengeForHousehold(env, { householdId, month, rows, value: homeSettings.challengeValue, startedOn: householdStartYmd(selectedHousehold, rows) }),
    fetchFormerSpenderMembers(env, rawMonthlyRows, members),
    rawMonthlyRows.length || prevAmountRows.length ? true
      : householdId && url.searchParams.get("tab") !== "transactions"
        ? supabase(env, `/rest/v1/transactions?household_id=eq.${encodeURIComponent(householdId)}&select=id&limit=1`)
          .then((records) => Array.isArray(records) ? records.length > 0 : null).catch(() => null)
        : null,
  ]);
  const spenderMembers = formerSpenders.length ? [...members, ...formerSpenders] : members;
  const categoryOptions = mergedOptions(DEFAULT_CATEGORIES, [...(categoryKey ? storedCategoryNamesV229173(homeSettings.extra?.get(categoryKey), householdId) : []), ...rows.map((r) => r.category).filter(Boolean)]);
  const paymentOptions = mergedOptions(DEFAULT_PAYMENTS, [...paymentAssetRows.map((p) => p.name).filter(Boolean), ...rows.map((r) => r.payment_method).filter(Boolean)]);
  // V22.9.173 여러 건 고르기(pick=1): 거래 내역 탭의 본문만 바꿔 그린다. 되돌리기 줄을 못 읽었거나 지났으면 단추만 없다.
  const bulkPickHtml = settledRequest?.pick ? renderBulkPickV229173({ params: url.searchParams, pick: settledRequest.pick, rows, state: settledState, undo: parseBulkUndoV229173(homeSettings.extra?.get(settledRequest.undoKey)), members, spenderMembers, householdId, month }) : "";
  const msg = url.searchParams.get("msg") || "";
  const err = url.searchParams.get("err") || "";
  const mobileFeed = url.searchParams.get("feed") === "all" ? "all" : url.searchParams.get("feed") === "30" ? "30" : "10";
  const focusTab = url.searchParams.get("tab") === "transactions" ? "transactions" : "home";
  const txPage = Math.max(1, Math.min(9999, Math.floor(Number(url.searchParams.get("page")) || 1)));
  // 기본값이 빈 문자열이라 "소비 흐름" 카드는 늘 "고르면 열립니다" 만 띄우고 있었다.
  // 홈에서 가장 크게 자리를 차지하는 카드가 아무것도 안 보여 주는 상태가 기본이었다.
  // 인라인 style 을 걷어내 일별 격자가 싸졌으므로(27KB → 3KB) 이제 기본으로 켠다.
  // V22.9.150 홈 개편: 기간(trend)을 고르지 않은 홈은 접힌 ‘소비 흐름’ 칸에 그래프를 싣지 않는다(세 탭이 링크이고 안내 한 줄) — 홈 HTML 35 KiB 예산.
  // 날마다 쌓인 흐름은 머리 카드 그래프가 늘 보인다. 일·주·월을 고르거나 옛 주소(trend=daily 등)로 열면 칸이 열린 채 예전 그래프를 그린다(V150 Codex 22).
  const trendView = ["daily", "weekly", "monthly"].includes(String(url.searchParams.get("trend") || "")) ? String(url.searchParams.get("trend")) : "";
  const balert = String(url.searchParams.get("balert") || "").slice(0, 120);
  // V22.9.87 T-16: 방금 저장한 기록(msg=added·saved_rid)의 실행 취소 표가 이 로그인 사용자·이 가계부·같은 기록 번호이고 60초 안이면
  // 알림에 ‘실행 취소’ 단추(POST /my/undo), 아니면(관리자 세션·시간 지남·표 없음) ‘수정·삭제 화면 열기’ 링크다. 돌아갈 곳은 지금 화면에서
  // 알림·표 값을 뺀 주소다. 표를 다시 확인하는 것은 /my/undo 이고, 여기서는 단추를 그릴지만 정한다.
  const savedRid = msg === "added" ? String(url.searchParams.get("saved_rid") || "").slice(0, 80) : "";
  const undoTicket = savedRid && userId && !adminOk ? String(url.searchParams.get("undo") || "") : "";
  const undoPayload = undoTicket ? await readQuickUndoTicket(env, undoTicket, userId) : null;
  const undoBack = new URLSearchParams(url.search);
  for (const key of ["msg", "err", "balert", "saved_rid", "saved_qd", "undo", "restore", "quick", "day_detail", "rid"]) undoBack.delete(key);
  const quickUndo = savedRid ? {
    rid: savedRid,
    ticket: undoPayload && String(undoPayload.r) === savedRid && String(undoPayload.h) === String(householdId) ? undoTicket : "",
    returnTo: `${url.pathname}${undoBack.toString() ? `?${undoBack.toString()}` : ""}`,
  } : null;
  // V22.9.90(사용자 피드백 2026-10-30): 방금 지운 기록(msg=deleted)의 되살리기 표(restore)가 이 로그인 사용자·이 가계부 것이고 60초 안이면
  // 삭제 알림에 ‘되돌리기’ 단추(POST /my/restore)를 둔다. 표를 다시 확인하는 것은 /my/restore 이고, 여기서는 단추를 그릴지만 정한다.
  const restoreTicket = msg === "deleted" && userId && !adminOk ? String(url.searchParams.get("restore") || "") : "";
  const restorePayload = restoreTicket ? await readDeleteRestoreTicket(env, restoreTicket, userId) : null;
  const deleteRestore = restorePayload && String(restorePayload.h) === String(householdId)
    ? { ticket: restoreTicket, returnTo: `${url.pathname}${undoBack.toString() ? `?${undoBack.toString()}` : ""}` }
    : null;
  const homeView = url.searchParams.get("view") === "calendar" ? "calendar" : "";
  // V22.9.8: 공유 시트로 들어온 텍스트. 매니페스트의 share_target 이 카드 결제 알림·문자를
  // 이 세 파라미터로 넘긴다. 제목·본문 순으로 붙이는데, 안드로이드 공유는 앱마다
  // 어느 쪽에 내용을 담는지가 달라서 둘 다 봐야 한다(문자 앱은 text, 알림 공유는 title
  // 에 담는 경우가 있다). 주소는 붙이지 않는다 — 금액·가맹점과 섞여 파서를 헷갈리게 한다.
  const sharePrefill = [url.searchParams.get("share_title") || "", url.searchParams.get("share_text") || ""]
    .map((part) => String(part).replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ")
    .slice(0, 200);
  const calendarRows = rows;
  // V22.9.102 가계부 기본 설정 띠: 이미 읽은 가계부·구성원 행과 쿠키(ab_bk)만으로 판정한다(DB 읽기 0회). 판정은 쿠키 ab_setup(1시간)에 적어
  // 전체 메뉴·가계부 전환 등 다른 화면이 같은 띠를 붙인다. 관리자 세션(로그인 사용자 없음)에는 띠가 없다. my/setup-page.js 참고.
  // V22.9.130: 방 전용 보기(가계부 하나·보기 전용 세션, env.__AB_ROOM_VIEW)에는 설정 띠를 붙이지 않고 쿠키도 적지 않는다 — 설정 화면은 로그인해야 열린다.
  const setupStatus = userId && selectedHousehold && !env?.__AB_ROOM_VIEW ? householdSetupStatus({ household: selectedHousehold, members, userId, backupKnown: backupLoginKnown(request) }) : null;
  const setupBand = setupStatus && !setupStatus.done ? setupBandHtml({ householdId, missing: setupStatus.missing, month }) : "";
  const setupHeaders = setupStatus ? { "set-cookie": setupStatusCookie(householdId, setupStatus) } : {};
  // V22.9.121: 보는 사람의 후원자 표시(위 설정 조회 한 번에 얹어 읽은 값). 홈 그리기와 포인트 색 쿠키(ab_sp)가 같은 값을 쓴다(추가 조회 없음).
  // 관리자 세션은 표시를 읽지 않으므로 쿠키도 그대로 둔다(my/supporter-accent.js).
  const homeSupporter = homeSupporterKey ? activeSupporterFlag(homeSettings.extra?.get(homeSupporterKey)) : null;
  // V22.9.104 L-3: 동의 기록이 없다고 확인된 사용자(쿠키 ab_cs=0)만 홈 위에 동의 팝업을 붙인다(DB 읽기 0회, 관리자 세션 제외).
  return withSupporterAccentCookieV229121(request, htmlResponse(withTermsNoticeBandV229114(request, url, !!userId && !adminOk, abEchoQuickRequestId(url, err, renderMobileV81Html({ title, setupBand, roomView: !adminOk && !!env?.__AB_ROOM_VIEW && canWriteMyHousehold(selectedHousehold?.room_view_role), roomOnly: !adminOk && !!env?.__AB_ROOM_VIEW, month, households, selectedHousehold, members, rows, filteredRows, stats, prevStats, budgets, budgetReadFailed, reservePlans, budget, recurring: recurringRules, meme: null, categoryOptions, paymentOptions, paymentAssetNames: paymentAssetRows.map((p) => p.name), msg, err, quickRetry: url.searchParams.get("quick") === "1", mobileFeed, mobileFilters, settledTab, bulkPickHtml, focusTab, txPage, trendView, reserveLoaded: includeReserve, monthlyTrend, balert, homeView, calendarRows, reportChallenge, sessionRole: adminOk ? "admin" : String(selectedHousehold?.role || ""), sessionUserId: userId || "", isAdminSession: !!adminOk, supporter: homeSupporter, homeLayoutSetting, sharePrefill, spenderMembers, ledgerHasRecords, memberCanChangeRecords: homeSettings.memberPolicy !== MEMBER_POLICY_RECORD_ONLY, refundDeductions: monthEntries, refundFailed: !!refundRead?.failed, quickUndo, deleteRestore, prevAmountRows, refundEntries, startedOn: householdStartYmd(selectedHousehold, rows) }))), 200, setupHeaders), homeSupporterKey ? !!homeSupporter : null);
}
// @build:exports-start
export { filterMobileTransactionRows, handleMobileV8Page, lastNonEmptyParam, renderMobileV81Html };
// @build:exports-end
