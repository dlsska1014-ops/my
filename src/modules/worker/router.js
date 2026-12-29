// @build:imports-start
import { AB_REQUEST_SESSION_UNAVAILABLE } from "../runtime/global-state.js";
import {
  adminSameOriginProofV229154, adminStrictOriginRequiredV229154, checkTrafficGuard,
  cleanupNluOpsRetention, csrfOriginAllowed, csrfRejectedResponse, csrfSignalSummary,
  rememberOpsEvent, trafficLimitedResponse,
} from "../runtime/ops-telemetry.js";
import {
  CORS_HEADERS, READINESS_ALTERNATIVE_RPC_GROUPS, READINESS_CORE_RPCS, READINESS_OPTIONAL_TABLES,
  READINESS_REQUIRED_TABLES, missingRuntimeConfiguration, rememberedHouseholdRequest,
  withRememberedHouseholdCookie,
} from "../runtime/config-readiness.js";
import {
  abMonitorCompleted, abMonitorDatabaseProbe, abMonitorRequestContext, abMonitorUsageProbe,
  handleComprehensiveMonitor,
} from "../runtime/ops-monitor.js";
import {
  APP_MODE, APP_VERSION, KAKAO_SECONDARY_COMMANDS, adfitUnitStatus, adsMode, appName,
  canonicalRedirectResponse, handleKakaoCommandSystemPage, hiddenIncompleteFeatureResponse,
  kakaoChatCommandCatalog, kakaoRepresentativeCommands, pageNotFoundResponse, publicBaseUrl,
  renderSkillGetHealthHtml,
} from "../public/site-config.js";
import { supportGoResponseV22997, supportVisitResponseV22997 } from "../public/support-page.js";
import { inviteClickResponseV229192 } from "../public/invite-clicks-v229192.js";
import { handlePublicContentPage, publicDocumentResponse } from "../public/content-pages.js";
import { handleNoticeHideV22999, noticeBandResponse } from "../web/html-postprocess.js";
import { logWorkerError, safeError } from "../runtime/leases.js";
import {
  browserFormRequestFailed, constantTimeTextEqual, emergencyReturnUrl, headOnlyResponse,
  htmlResponse, htmlResponseWithCookies, isExplicitAdminUrl, isJsonApiPath, isMobileRequest,
  jsonResponse, mobileAppLocation, redirectPublicAwayFromAdmin, redirectResponse,
  renderEmergencyErrorHtml, renderSessionUnavailableHtmlV229122, safeHtmlRoute,
} from "../runtime/http.js";
import {
  kakaoSkillAuthSnapshot, skillLatencySnapshot, verifyAdminSession,
} from "../auth/crypto-admin-session.js";
import {
  handleAdminAddTransaction, handleAdminDeleteTransaction, handleAdminHouseholdCreate,
  handleAdminHouseholdDelete, handleAdminHouseholdRegenerate, handleAdminHouseholdUpdate,
  handleAdminLogin, handleAdminLogout, handleAdminMemberNickname, handleAdminMemberRemove,
  handleAdminMemberUpdate, handleAdminPage, handleAdminUpdateTransaction, handleTransactionEditPage,
} from "../admin/transactions-households.js";
import {
  handlePaymentAssetCreate, handlePaymentAssetDelete, handlePaymentAssetUpdate,
} from "../settings/payment-assets.js";
import {
  handleReservePlanCreate, handleReservePlanDelete, handleReservePlanUpdate, handleReservePlansPage,
} from "../settings/reserve-plans.js";
import {
  handleCategoryAdminPage, handleCategoryCreate, handleCategoryDelete, handleCategoryKeywordsSave,
  handleChatbotEditGuidePage, handleKeywordGuidePage, handleMyProfilePage, handleMyProfileUpdate,
} from "../admin/category-guide-pages.js";
import { handleAdminBulkUpdate, safeUserReturnPath } from "../admin/bulk-and-return-paths.js";
import {
  handleAdminCsv, handleAdminImportJson, handleImportTemplateCsv, handleImportTemplateXls,
} from "../import/flexible-import-parser.js";
import { getScopedHouseholdsForPage } from "../data/households-members-rows.js";
import {
  READINESS_EXTRA_CORE_RPCS_V22994, checkRpcAvailable, checkTableAvailable,
  handleRecordFlowAuditPage, handleRouteAuditPage, handleSettingsPage, handleSettingsPasswordUpdate,
  handleTopTabAuditPage, opsCronStatusV22994,
} from "../admin/settings-audit-pages.js";
import {
  handleAdminExportJson, handleBackupCenterPage, handleBackupComparePage, handleBackupComparePost,
  handleBackupPreviewPage, handleBackupPreviewPost,
} from "../admin/backup-compare.js";
import {
  handleBackupCandidateSelectPage, handleBackupCandidateSelectPost, handleImportApplyPage,
  handleImportApplyPost, handleImportFinalCheckPage, handleImportFinalCheckPost,
} from "../admin/backup-apply.js";
import {
  handleImportHistoryCsv, handleImportHistoryPage, handleRollbackCandidatePage,
  handleRollbackFinalCheckPage, handleRollbackFinalCheckPost,
} from "../admin/import-history-rollback.js";
import {
  handleDeployRunbookPage, handleFeatureMapPage, handleFilterPagingAuditPage,
  handleFinalReleasePage, handleOperationCenterPage, handleUiAuditPage, handleUserReadyCheckPage,
  handleUserReleaseCheckPage,
} from "../admin/release-audit-pages.js";
import { handleCardBenefitsPage } from "../features/card-benefits.js";
import { handlePaymentMethodsPage } from "../features/payment-methods-page.js";
import {
  handleDiagnosticsPage, handleHouseholdAdminPage, handleHouseholdUserPage,
  handleProductionOpsAuditPage,
} from "../admin/ops-diagnostics-pages.js";
import {
  handleBackupSafetyGuidePage, handleBetaChecklistPage, handleBetaStartPage,
  handleDeploymentCheckPage, handleHouseholdFlowGuidePage, handleKakaoGroupFlowPage,
  handleKakaoGroupLinksPage, handleKakaoLoginRecoveryGuidePage, handleMemeCardContentPage,
  handleMenuPolishGuidePage, handleMobileFirstFlowGuidePage, handleOpenBuilderFinalUtterancePage,
  handleQuickInputHelpPage, handleQuickInputQaPage, handleRealUserQaPage, handleReviewReadyPage,
  handleUiPolishCheckPage, handleUserPolishFinalPage,
} from "../admin/guide-pages.js";
import {
  MEME_CONTENT_LIBRARY, handleKakaoCommandsPage, handleMemeContentCenterPage,
  handleMemeMotionGuidePage, handleMemeReviewCheckPage, handleMemeShareKitPage,
  handleOpsSnapshotJson, handleReleaseDryRunPage, memeMotionPromptList, memeSafePolicyList,
} from "../admin/meme-content-pages.js";
import { handleAnnualReportPage, handleGoalsPage } from "../features/budget-alerts-annual-goals.js";
import {
  handleBrandKitPage, handleBudgetAlertGuidePage, handleBudgetAlertPolishPage,
  handleDuplicateSafetyPage, handleHouseholdCreateJoinGuidePage, handleMeetingArchiveGuidePage,
  handleMeetingHouseholdTemplatePage, handleOpsDashboardPage, handleReleaseCandidateCheckPage,
  handleSettlementHistorySave, handleSettlementSummaryPage, handleTrafficOpsPage,
} from "../features/settlement-ops-pages.js";
import { handleSettlementRefundPreview } from "../features/settlement-refund-preview.js";
import { refundLinksEnabled } from "../domain/refund-links.js";
import {
  handleRefundKeepPost, handleRefundLinkPicker, handleRefundLinkPost, handleRefundUnlinkPost,
  handleSettlementHistorySaveV22979, refundLinksReadiness,
} from "../features/settlement-refund-links.js";
import {
  handleTreasurerCompletePostV229158, handleTreasurerDefaultsPostV229157,
  handleTreasurerHistoryPostV229158, handleTreasurerSettlementPageV229157,
} from "../features/treasurer-settlement-v229157.js";
import {
  handleKakaoStabilityGuidePage, handleNluFailuresCsv, handleNluOpsJson, handleNluOpsPage,
  handleOpenBuilderGuidePage, handleOpenBuilderReportPage, handleSkillOpsPage,
  handleWelcomeLinkGuidePage,
} from "../admin/nlu-openbuilder-ops.js";
import { handleBeginnerGuidePage, handleUnifiedMenuPage } from "../web/menu-and-guides.js";
import { roomViewSessionOfRequestV229130, verifyUserSession } from "../auth/user-session.js";
import { boundedFormRequest, handleAccountReauth } from "../auth/identity-reauth.js";
import {
  handleKakaoLoginCallback, handleKakaoLoginStart, handleMyLogout,
  kakaoAccountLinkAuthorizeResponse,
} from "../auth/kakao-oauth.js";
import {
  handleMyMemberPolicySave, handleMyMembersPage, handleMyOwnerTransfer,
} from "../my/members-page.js";
import {
  handleMySetupMeSave, handleMySetupNameSave, handleMySetupPage, setupBandResponse,
} from "../my/setup-page.js";
import { memberCodeSeenResponseV229121 } from "../my/member-code.js";
import { handleMyBackupCsv, handleMyBackupPage, handleMyImport } from "../my/backup-import.js";
import {
  AUDIT_RETENTION_CALLS_V22995, SCHEDULED_RUN_LOG_CALLS, cleanupKakaoEditRowsV229185,
  cleanupTransactionAuditRetentionV22995, handleRecurringCronApply, mergeScheduledCleanupV22995,
  recordScheduledRun, runRecurringAutoApply, scheduledRunErrorCode,
} from "../cron/recurring-auto-apply.js";
import {
  handleMyBudgetBulkSave, handleMyBudgetCopyV229182, handleMyGroupsPage,
} from "../my/groups-budget-bulk.js";
import { handleMyMonthlyBudgetV229183 } from "../my/monthly-budget-v229183.js";
import { runMonthlyBudgetFillV229183 } from "../cron/monthly-budget-fill-v229183.js";
import { handleReportChallengeSave } from "../my/report-challenge.js";
import {
  handleAutomaticReportCron, handleCardTargetSave, handleFreeReportsPage, handleMyPremiumPage,
  handleReportPreferenceSave, runAutomaticReports,
} from "../my/reports-premium.js";
import {
  handleMyAnalysisPage, handleMyInsightPage, insightAppJsResponse,
} from "../my/insight-page.js";
import { handlePaydayViewSaveV229184 } from "../my/payday-view-v229184.js";
import {
  handleMyBudgetSave, handleMyCategoryKeywordsBulkSave, handleMyCategoryKeywordsSave,
  handleMyRecurringDelete, handleMyRecurringSave, handleMySettingsPage,
  handleMyUserCategoryAddV229171, handleMyUserCategoryDeleteV229171,
  handleRecurringCandidateConfirm,
} from "../my/settings-page.js";
import {
  handleMyAddTransaction, handleMyDeleteRestore, handleMyDeleteTransaction, handleMyQuickUndo,
  handleMyUpdateTransaction,
} from "../my/transactions.js";
import {
  handleMyCreate, handleMyHouseholdDelete, handleMyHouseholdLeave, handleMyHouseholdUpdate,
  handleMyHouseholdsPage, handleMyJoin, handleMyPage,
} from "../my/households-lifecycle.js";
import {
  handleMemeArchivePage, handleMemeDelete, handleMemeImage, handleMemeLabPage,
  handleMemePublicStatsPage, handleMemeRankPage, handleMemeReact, handleMemeSave,
  handleMemeSharePage, handlePublicMemeImage, handlePublicMemeLike, handlePublicMemeShareCount,
  handlePublicMemeSharePage,
} from "../features/meme-cards.js";
import { appIconAssetResponse } from "../assets/icons-manifest.js";
import { mobileHomePerformanceAssetResponse } from "../assets/asset-responses.js";
import { handleBulkPickPostV229173 } from "../my/bulk-pick-v229173.js";
import { handleMobileV8Page } from "../my/mobile-home.js";
import {
  handleBudgetDelete, handleBudgetSave, handlePcAnalysisPage, handlePcCalendarPage,
} from "../admin/pc-analysis-calendar.js";
import {
  handleCursorPreference, handleCursorPreferenceSave, handleHomeLayoutPage, handleHomeLayoutSave,
} from "../my/money-plan-home-layout.js";
import {
  handleBudgetCenterPage, handleRecurringApply, handleRecurringDelete, handleRecurringSave,
} from "../admin/budget-center-recurring.js";
import {
  handleMyBackupLoginPage, handleMyBackupLoginSave, handleMyLocalLogin, handleMyLocalSignup,
  renderKakaoLoginCheckHtml,
} from "../auth/local-login-pages.js";
import { handleMyKakaoClaim } from "../auth/kakao-web-claim.js";
import {
  handleMyAccountLinkPage, handleMyAccountLinkRun, handleMyAccountLinkStart,
  kakaoInAppAutoLoginResponse,
} from "../auth/kakao-account-link.js";
import { renderUserLoginHtml } from "../web/login-page-side-nav.js";
import { handleMyConsent, kakaoInAppStartResponse } from "../auth/kakao-start-screen.js";
import {
  kakaoRoomEntryResponse, kakaoRoomOpenResponse, roomViewBandResponseV229130,
  roomViewBounceResponseV229130, roomViewGateV229130,
} from "../auth/kakao-room-open.js";
import {
  handleRoomReauthFinishV229154, handleRoomReauthPageV229154, handleRoomReauthStartV229154,
  roomRetiredNoticeResponseV229154,
} from "../auth/room-reauth.js";
import {
  entryProgressGateV229132, entryProgressIsShellV229132, entryProgressShellResponseV229132,
} from "../web/entry-progress.js";
import { renderPublicShareCardHtml } from "../admin/dashboard-fragments.js";
import {
  detectKakaoAmbiguity, formatMessage, kakaoSkillSafeFallbackText,
} from "../kakao/reply-texts.js";
import {
  detectKakaoNaturalIntent, kakaoNluRegistrySummary, kakaoNluRuntimeConfig,
} from "../kakao/intent-nlu.js";
import {
  isUncertainStorageWrite, kakaoDefaultQuickReplies, kakaoText,
} from "../kakao/response-builders.js";
import { buildKakaoSkillTestPayload, kakaoQaRequestAllowed } from "../kakao/request-guards.js";
import { handleKakaoSkillStable } from "../kakao/skill-handler.js";
import { handleKakaoRecentDebug } from "../kakao/transaction-save.js";
import {
  handleUserDayTransactions, handleUserFavorites, handleUserGoals, handleUserNotifications,
  handleUserQuickInputClassification, handleUserRecentTransactions, handleUserTransactionPresence,
  handleUserTxSearch,
} from "../api/user-api.js";
import { handleApi } from "../api/admin-api.js";
import { handleIdentityAuditPage, handleIdentityMerge } from "../admin/identity-merge.js";
import {
  handleSupportersAdminPage, handleSupportersAdminRemove, handleSupportersAdminSave,
} from "../admin/supporters-admin.js";
import { currentMonthKst, qaFixedNowMs, validMonth } from "../nlu/date-payment.js";
import {
  handleBetaReleaseCandidateFinalPage, handleDomainMigrationGuidePage,
  handleGroupChatbotLaunchGuidePage, handleGroupChatbotTrafficScalePage, handlePersonalUrlAuditPage,
} from "../admin/launch-guide-pages.js";
import { routeAdminConsoleV229154 } from "../admin/admin-console-v229154.js";
// @build:imports-end

// V22.9.34 감사 SIM-10: 사용자가 정한 이름이 일반 객체의 키로 쓰여 "__proto__" 가 들어오면 Object.prototype 이
// 바뀌고, 같은 인스턴스에서 처리하는 다른 가계부 요청까지 값이 번졌다. 집계 맵은 원형 없는 객체로 바꿨고
// (validate-proto-safety-v22934), 놓친 곳이 있어도 다음 요청으로 번지지 않게 요청 앞뒤에서 원형에 붙은
// 열거 가능 속성을 지우고 운영 이벤트로 남긴다. 내장 속성은 열거되지 않으므로 오염된 키만 걸린다.
function scrubPrototypePollution(where = "") {
  const polluted = [];
  for (const key in Object.prototype) polluted.push(key);
  for (const key of polluted) {
    try { delete Object.prototype[key]; } catch (_) {}
  }
  if (polluted.length) rememberOpsEvent({ kind: "prototype_pollution_scrubbed", severity: "error", path: where, method: "", detail: polluted.slice(0, 12).join(",").slice(0, 200) });
  return polluted.length;
}

// V22.9.94 R-2: /ready 는 인증 없는 공개 GET 인데 부를 때마다 Supabase 를 표 14·함수 18 = 32번 불렀다(이 판부터 함수 19). 같은 인스턴스에서는
// 마지막 점검 결과(성공·실패 모두)를 60초 동안 다시 쓰고, 다시 쓴 답에는 cached:true 와 실제 점검 시각 checked_at 을 붙인다.
// 판·카카오 인증·광고 칸처럼 설정에서 나오는 값은 요청마다 새로 계산한다. 진행 중인 점검을 다른 요청과 나누지 않는다(Workers 는 입출력이
// 요청에 묶인다). 시계는 qaFixedNowMs()(검사가 고정·이동한다)이고, 시계가 점검 시각보다 앞이면 다시 쓰지 않는다. 같은 Supabase 주소·
// 환불 연결 플래그·전송(globalThis.fetch)일 때만 다시 쓴다(운영에서는 전송이 늘 같고, 검사 픽스처는 장면마다 바꿔 끼워 서로 섞이지 않는다).
const READINESS_CACHE_MS_V22994 = 60000;
let readinessCacheV22994 = null;

async function readinessReportV22994(env) {
  const refundEnabled = !!refundLinksEnabled(env);
  const key = `${String(env.SUPABASE_URL || "")}|${refundEnabled ? "refund" : "-"}`;
  const transport = globalThis.fetch;
  const now = qaFixedNowMs();
  const cached = readinessCacheV22994;
  if (cached && cached.key === key && cached.transport === transport && now >= cached.at && now - cached.at < READINESS_CACHE_MS_V22994) {
    return { ...cached.report, cached: true };
  }
  // 같은 함수를 두 번 점검하지 않는다(나중에 V88 함수가 config-readiness.js 목록으로 옮겨 가도 그대로 19개).
  const coreRpcs = [...new Set([...READINESS_CORE_RPCS, ...READINESS_EXTRA_CORE_RPCS_V22994])];
  const [checks, optionalChecks, rpcResults, alternativeRpcResults, refundLinksReady] = await Promise.all([
    Promise.all(READINESS_REQUIRED_TABLES.map((name) => checkTableAvailable(env, name))),
    Promise.all(READINESS_OPTIONAL_TABLES.map((name) => checkTableAvailable(env, name))),
    Promise.all(coreRpcs.map((name) => checkRpcAvailable(env, name))),
    Promise.all(READINESS_ALTERNATIVE_RPC_GROUPS.map(async (group) => Promise.all(group.map((name) => checkRpcAvailable(env, name))))),
    refundEnabled ? refundLinksReadiness(env) : null,
  ]);
  const failedGroups = READINESS_ALTERNATIVE_RPC_GROUPS.map((group, index) => ({ group, results: alternativeRpcResults[index] })).filter((item) => !item.results.some((result) => result.ok));
  const missingRpcs = [...coreRpcs.filter((_name, index) => !rpcResults[index].ok), ...failedGroups.map((item) => item.group.join("|"))];
  // missing_rpcs 는 예전처럼 쓸 수 없는 함수 이름 전부다. 함수 없음(missing)이 아닌 실패(권한·불일치·확인 불가)는 분류와 원인 코드를
  // rpc_failures 로 함께 알린다(대체 묶음은 묶음 전체가 실패일 때만).
  const rpcFailures = [
    ...coreRpcs.map((name, index) => ({ rpc: name, result: rpcResults[index] })),
    ...failedGroups.flatMap((item) => item.group.map((name, index) => ({ rpc: name, result: item.results[index] }))),
  ].filter((item) => !item.result.ok && item.result.status !== "missing").map((item) => ({ rpc: item.rpc, status: item.result.status, reason: item.result.reason }));
  const failedTables = READINESS_REQUIRED_TABLES.filter((_name, index) => !checks[index].ok);
  const report = {
    ready: failedTables.length === 0 && missingRpcs.length === 0,
    checkedRpcs: coreRpcs.length + READINESS_ALTERNATIVE_RPC_GROUPS.reduce((sum, group) => sum + group.length, 0),
    failedTables,
    unavailableOptionalTables: READINESS_OPTIONAL_TABLES.filter((_name, index) => !optionalChecks[index].ok),
    missingRpcs,
    rpcFailures,
    refundLinksReady,
    checkedAt: new Date(now).toISOString(),
  };
  readinessCacheV22994 = { key, transport, at: now, report };
  return { ...report, cached: false };
}

// V22.9.94 R-4: 관제 1.5.0 은 이용 현황 요청(한 시간에 한 번)에 x-ab-monitor-cron: 1 을 실어 앱 예약 실행의 마지막 기록을 함께 받는다.
// 인증은 abMonitorUsageProbe 와 같은 토큰 비교이고, 틀리면 그 함수의 401 을 그대로 낸다(기록을 읽지 않는다). 기록 읽기(Supabase 한 번)는
// 이용 현황 집계와 함께 돌고, 실패해도 이용 현황 답(200·503)은 그대로이며 cron 칸만 ok:false 다. 머리가 없으면 이 함수를 거치지 않는다.
async function opsUsageWithCronV22994(request, env) {
  if (!env.OPS_MONITOR_TOKEN || !constantTimeTextEqual(request.headers.get("authorization") || "", `Bearer ${env.OPS_MONITOR_TOKEN}`)) return await abMonitorUsageProbe(request, env);
  const [response, cron] = await Promise.all([abMonitorUsageProbe(request, env), opsCronStatusV22994(env)]);
  let body = null;
  try { body = JSON.parse(await response.text()); } catch (_) { body = null; }
  if (!body || typeof body !== "object" || Array.isArray(body)) body = { ok: false, error_code: "invalid_reply" };
  return jsonResponse({ ...body, cron }, response.status);
}

// V22.9.119 O-3·O-5: 요청 한 번(DB_CALL_BUDGET)·예약 실행 한 번(CRON_DB_CALL_BUDGET)의 저장소 호출 예산. 변수가 없거나 50~900 의 정수가 아니면
// 50 이다(지금까지의 고정값 = Workers Free 의 한 실행 하위 요청 한도). boundedRuntimeNumber 만 쓰면 범위 밖 값이 끝값(5000 → 900, 10 → 50)으로
// 당겨지는데, 잘못 넣은 값이 큰 예산이 되지 않게 범위 밖은 기본값 50 으로 둔다. Workers Paid 로 바꾼 뒤에만 올린다(Free 에서 50 을 넘기면 하위
// 요청이 플랫폼 한도에서 실패한다). 50 이 아니면 __AB_DB_BUDGET_BASE_V229119 에 예산을 적어 예약 실행 단계의 한 실행 상한이 같은 비율로 커진다.
// 후속(독립 검토 D): 변수가 있는데 잘못된 값(범위 밖·정수 아님)이면 50 으로 두되 조용히 넘어가지 않고 운영 이벤트 db_call_budget_invalid(warn)를
// 격리 공간마다 변수·값 한 쌍에 한 번 남긴다(감사 보존 일수 audit_retention_days_invalid 와 같은 방식, 값은 40자까지). 없거나 빈 글자는 기본값이라 알리지 않는다.
const DB_CALL_BUDGET_DEFAULT_V229119 = 50;
const DB_CALL_BUDGET_MAX_V229119 = 900;
const DB_CALL_BUDGET_INVALID_SEEN_V229119 = new Set();
function dbCallBudgetV229119(value, name = "DB_CALL_BUDGET") {
  const raw = value === undefined || value === null ? "" : String(value).trim();
  if (!raw) return DB_CALL_BUDGET_DEFAULT_V229119;
  const parsed = /^\d{1,4}$/.test(raw) ? Number(raw) : NaN;
  if (parsed >= DB_CALL_BUDGET_DEFAULT_V229119 && parsed <= DB_CALL_BUDGET_MAX_V229119) return parsed;
  const seen = `${name}=${raw.slice(0, 40)}`;
  if (!DB_CALL_BUDGET_INVALID_SEEN_V229119.has(seen)) {
    DB_CALL_BUDGET_INVALID_SEEN_V229119.add(seen);
    rememberOpsEvent({ kind: "db_call_budget_invalid", severity: "warn", path: "/config", method: name === "CRON_DB_CALL_BUDGET" ? "SCHEDULED" : "FETCH", detail: `${seen} default:${DB_CALL_BUDGET_DEFAULT_V229119}` });
  }
  return DB_CALL_BUDGET_DEFAULT_V229119;
}

function dbCallBudgetBaseV229119(budget) {
  return budget === DB_CALL_BUDGET_DEFAULT_V229119 ? {} : { __AB_DB_BUDGET_BASE_V229119: budget };
}

// V22.9.126 FC-17: 로그인 없이 열리는 /health·/ready·/kakao-new-bot-config.json 에는 모드·설정 여부만 싣는다.
// 통과·거부 건수·시각과 헤더 누락 추정은 싣지 않는다 — 새로 뜬 인스턴스에 아무나 /skill 을 두 번 보내면 추정이 켜져 운영자를 헷갈리게 한다.
// 그 값 전체는 관리자 전용 /ops-snapshot.json 의 skill_caller_auth 에 있다.
function publicSkillAuthSnapshotV229126(env) {
  const { mode, configured } = kakaoSkillAuthSnapshot(env);
  return { mode, configured };
}

// V22.9.122 F-1(출시 전 점검 2026-11-14): 서명·만료가 맞는 세션 쿠키인데 DB 가 잠깐 답하지 못해 로그인 확인을 못 하면, 예전에는 로그인하지 않은 사람처럼 /my 로
// 보내 로그인 화면이 떴다 — 로그아웃된 것처럼 보인다(쿠키는 그대로라 조금 뒤 다시 열면 돌아온다). 세션은 여전히 받아들이지 않되, 화면 요청(HTML 을 바라는
// GET·폼 POST)이 로그인 화면으로 가려던 때만 ‘잠시 뒤 다시’ 안내(503)로 바꾼다. 공개 화면·JSON API·다른 곳으로 가는 응답(카카오 자동 로그인 등)은 그대로다.
function sessionUnavailableResponseV229122(request, env, response) {
  try {
    if (!(AB_REQUEST_SESSION_UNAVAILABLE.has(request) || env?.__AB_SESSION_UNAVAILABLE === true)) return response;
    if (!["GET", "POST"].includes(request.method) || !/text\/html/i.test(String(request.headers.get("accept") || ""))) return response;
    const url = new URL(request.url);
    if (isJsonApiPath(url.pathname) || url.pathname === "/skill") return response;
    const location = String(response.headers.get("location") || "");
    const toLogin = response.status >= 300 && response.status < 400 && /^(?:https?:\/\/[^/]+)?\/my(?:[?#]|$)/.test(location);
    const loginScreen = request.method === "GET" && url.pathname === "/my" && response.status === 200;
    if (!toLogin && !loginScreen) return response;
    // 바꾸기 전 응답이 싣던 쿠키(가계부 기억 등)는 그대로 싣는다(독립 검토 1).
    // 세션 쿠키(ab_user)를 건드리는 쿠키는 싣지 않는다 — 확인을 못 했을 뿐 로그아웃이 아니다.
    const cookies = (typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : []).filter((cookie) => !/^\s*ab_user=/i.test(String(cookie)));
    return htmlResponseWithCookies(renderSessionUnavailableHtmlV229122(url, request.method === "POST"), 503, cookies, { "retry-after": "10", "cache-control": "no-store" });
  } catch (_) {
    return response;
  }
}

const ACCOUNTBOOK_WORKER = {
  async fetch(request, env, ctx) {
    scrubPrototypePollution("fetch:start");
    const monitoring = abMonitorRequestContext(request, env);
    const requestDbBudget = dbCallBudgetV229119(env?.DB_CALL_BUDGET, "DB_CALL_BUDGET");
    const requestEnv = { ...env, ...(monitoring ? { __AB_MONITOR_REQUEST: monitoring } : {}), __AB_REQUEST_USER_ROWS: new Map(), __AB_IDENTITY_CONFIRMED: new Map(), __AB_MEMBER_POLICY: new Map(), __AB_DB_BUDGET: {used: 0, limit: requestDbBudget}, ...dbCallBudgetBaseV229119(requestDbBudget) };
    if (new URL(request.url).pathname === "/skill") requestEnv.__AB_KAKAO_REQUEST = { settings: new Map(), afterReply: [], messageLeases: [], createdUsers: new Set(), enabled: false };
    // V22.9.132 여는 중 화면: ‘여는 중’ 화면이 표식(_o=<숫자>)을 붙여 이어 보낸 요청은 표식을 뗀 주소의 요청으로 바꾼다. 그 밖의 요청은 받은 그대로다
    // (web/entry-progress.js entryProgressGateV229132 — 머리는 건드리지 않고 저장소도 읽지 않는다).
    request = entryProgressGateV229132(request, requestEnv, ctx);
    // V22.9.130 방 전용 보기: 세션 쿠키가 방 전용 표(가계부 하나·보기 전용)면 요청별 env 에 적어 둔다(서명·만료만 본다 — 보통 세션에는 계산을 더하지 않는다).
    // 그 브라우저에서는 가계부 기억 쿠키(ab_hh)를 쓰지도 새로 적지도 않는다 — 열리는 가계부는 늘 그 방 가계부다. 관문은 route() 의 방 열기 바로 다음에 있다.
    const roomViewToken = await roomViewSessionOfRequestV229130(request, requestEnv);
    if (roomViewToken) requestEnv.__AB_ROOM_VIEW_TOKEN = roomViewToken;
    const routed = roomViewToken ? { request, eligible: false, injected: false, remembered: "" } : rememberedHouseholdRequest(request);
    try {
      // V22.9.95 공지 띠: NOTICE_TEXT 가 있을 때만 HTML 을 다시 쓴다(없으면 응답 그대로). html-postprocess.js attachNoticeBand 참고.
      // V22.9.102 가계부 기본 설정 띠: 홈이 적은 쿠키(ab_setup)만 보고 주요 화면에 붙인다(DB 읽기 없음). my/setup-page.js 참고.
      // V22.9.130 방 전용 보기: 방 전용 세션으로 그린 화면에는 띠를 붙이고(맨 안쪽), 볼 수 없는 화면을 열어 로그인 화면으로 보내지는 응답은 그 방 가계부 홈으로
      // 돌려보낸다(맨 바깥). 방 전용 세션이 아닌 요청에서는 두 함수 모두 받은 응답을 그대로 돌려준다(auth/kakao-room-open.js).
      // 방 전용 세션을 뗀 요청이면 응답 마무리 함수들도 뗀 요청을 본다(쿠키만 보고 띠·색을 붙이는 함수들이 로그인하지 않은 사람과 같은 판정을 하게 —
      // 독립 검토 2). 관문이 적어 둔 뗀 요청으로 routed.request 를 바꿔 끼운다. 방 전용 세션이 아닌 요청에서는 아무것도 바뀌지 않는다.
      const routedResponse = await ACCOUNTBOOK_WORKER.route(routed.request, requestEnv, ctx);
      // V22.9.132: ‘여는 중’ 화면은 띠·색·쿠키 마무리를 거치지 않고 그대로 나간다(둘째 요청의 응답이 그것들을 받는다). 관제 표본에도 넣지 않는다 —
      // 저장소를 읽지 않는 이 화면의 빠른 답이 화면 응답 시간 표본에 섞이면 가계부 화면이 빨라진 것처럼 보인다.
      if (entryProgressIsShellV229132(requestEnv, routedResponse)) return routedResponse;
      if (requestEnv.__AB_ROOM_VIEW_STRIPPED_REQUEST) routed.request = requestEnv.__AB_ROOM_VIEW_STRIPPED_REQUEST;
      const response = roomViewBounceResponseV229130(routed.request, requestEnv, sessionUnavailableResponseV229122(routed.request, requestEnv, await setupBandResponse(routed.request, env, await noticeBandResponse(routed.request, env, await roomViewBandResponseV229130(routed.request, requestEnv, routedResponse)))));
      abMonitorCompleted(requestEnv, ctx, response);
      return withRememberedHouseholdCookie(routed, response);
    } catch (error) {
      abMonitorCompleted(requestEnv, ctx, null);
      throw error;
    } finally {
      scrubPrototypePollution("fetch:end");
    }
  },
  async route(request, env, ctx) {
    try {
      let url = new URL(request.url);
      if (["POST", "PUT", "PATCH"].includes(request.method) && url.pathname !== "/skill") {
        request = await boundedFormRequest(request, /\/import(?:\/|$)/.test(url.pathname) ? 16 * 1024 * 1024 : 64 * 1024);
      }

      if (url.pathname === "/internal/ops-metrics" && request.method === "GET") {
        return await abMonitorDatabaseProbe(request, env);
      }

      // V22.9.82: 관제 1.4.0 의 이용 현황 수집(한 시간에 한 번, 같은 토큰). 합계 숫자만 답한다.
      // V22.9.94 R-4: 관제 1.5.0 이 x-ab-monitor-cron: 1 을 보내면 예약 실행 마지막 기록(cron 칸)을 붙인다. 머리가 없으면 예전 답 그대로다.
      if (url.pathname === "/internal/ops-usage" && request.method === "GET") {
        if (request.headers.get("x-ab-monitor-cron") === "1") return await opsUsageWithCronV22994(request, env);
        return await abMonitorUsageProbe(request, env);
      }

      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      const canonicalRedirect = canonicalRedirectResponse(request, env, url);
      if (canonicalRedirect) return canonicalRedirect;

      const optimizedHomeAsset = mobileHomePerformanceAssetResponse(request, url);
      if (optimizedHomeAsset) return optimizedHomeAsset;

      // 브라우저가 링크 태그 없이도 자동으로 요청하는 아이콘 경로.
      // 홈 HTML 예산(35KB·44KB)을 늘리지 않으려고 마크업 대신 실제 파일만 제공한다.
      const appIcon = await appIconAssetResponse(request, url);
      if (appIcon) return appIcon;

      // V22.9.94 C-5: V22.6.1 의 ‘통합된 보조 계정의 옛 웹 세션을 주 계정 세션으로 자동 복구’ 호출은 V22.9.30 S-4 뒤로 한 번도 돌지 않던
      // 죽은 코드라 지웠다(auth/user-session.js 의 설명 참고). 통합된 보조 계정 쿠키는 다시 로그인한다.

      const trafficGuard = checkTrafficGuard(request, env, url);
      if (!trafficGuard.ok) return trafficLimitedResponse(url, request, trafficGuard, env);

      if (!csrfOriginAllowed(request, url)) {
        rememberOpsEvent({ kind: "csrf_blocked", severity: "warn", path: url.pathname, method: request.method, detail: csrfSignalSummary(request, url) });
        return csrfRejectedResponse(url, request);
      }

      // V22.9.154 재검토 #29: 관리자 세션 쿠키를 싣고 온 관리자 전용 변경 요청(옛 이름 바꾸기·삭제 POST 포함)은 새 관리 화면 POST 와 같은
      // 적극적 같은 출처 증거를 요구한다(runtime/ops-telemetry.js 의 설명). 사건 경로는 고정된 경로 이름으로 남는다.
      if (adminStrictOriginRequiredV229154(request, url, env) && !adminSameOriginProofV229154(request, url)) {
        rememberOpsEvent({ kind: "admin_origin_blocked", severity: "warn", path: url.pathname, method: request.method, detail: csrfSignalSummary(request, url) });
        return csrfRejectedResponse(url, request);
      }

      // V22.9.132 여는 중 화면(사용자 2026-11-20): 사람이 바로 연 가계부 첫 요청(/my·/app·/m — 카카오톡 안의 브라우저이거나 세션 쿠키가 있는 브라우저)에는
      // 저장소를 읽기 전에 ‘여는 중’ 화면을 먼저 보낸다. 그 화면이 같은 주소를 다시 열고, 그 둘째 요청이 아래 처리를 예전 그대로 받는다. 카카오가 식별 값을
      // 붙인 주소(바로 아래의 방 열기)와 카카오톡 밖 브라우저의 방 표식 주소에는 주지 않는다 — 그 처리는 ‘사람이 바로 연 이동’ 인지를 보는데 둘째 요청은
      // 그 값이 달라진다(web/entry-progress.js 의 설명). 끄기: ENTRY_PROGRESS_DISABLED=1.
      const entryProgressShell = entryProgressShellResponseV229132(request, env, url, ctx);
      if (entryProgressShell) return entryProgressShell;

      // V22.9.105 R-1: 단톡방 링크 단추를 누르면 카카오가 누른 사람의 botUserKey 와 방 botGroupKey 를 주소에 붙인다. 그 사람의 원래 채팅 계정이 그 방
      // 가계부 구성원이면 로그인 화면 없이 바로 그 방 가계부 홈으로 보낸다(auth/kakao-room-open.js). 안 맞으면 카카오 값을 뺀 같은 주소로 보내고, 그 뒤는
      // 아래 자동 로그인·시작 팝업 그대로다. 로그인 뒤 화면이 아닌 주소(공개 문서 등)는 값만 지우므로 숨긴 기능·공지·후원·공개 문서보다 먼저 부른다.
      const kakaoRoomOpen = await kakaoRoomOpenResponse(request, env, url, ctx);
      if (kakaoRoomOpen) return kakaoRoomOpen;
      // V22.9.130 방 전용 보기 관문: 이 요청의 세션 쿠키가 방 전용 표면(fetch 가 env.__AB_ROOM_VIEW_TOKEN 에 적어 둠) 여기서 갈린다.
      //  · 보기 화면·조회 API 의 GET 이면 그 방 가계부로 묶인 조회 전용 세션으로 계속 간다(env.__AB_ROOM_VIEW, 주소의 가계부 번호를 그 방 것으로).
      //  · 그 밖의 모든 요청은 세션 쿠키를 뗀 요청으로 바꿔 계속 간다 — 아래의 어떤 처리도 이 사람을 로그인한 사람으로 보지 않는다.
      // 방 열기(위)는 이보다 먼저다: 다른 방의 단추를 누르면 그 방으로 다시 정해야 하고, 거기의 구성원 확인은 범위에 걸리면 안 된다.
      if (env?.__AB_ROOM_VIEW_TOKEN) {
        const gated = roomViewGateV229130(request, env, url, env.__AB_ROOM_VIEW_TOKEN);
        request = gated.request;
        url = gated.url;
      }
      // V22.9.129: 카카오 값 없이 방 표식(/my?room=<그 방 가계부 번호>)만 온 길 — PC 카카오톡의 ‘웹 가계부 열기’. 세션이 있으면 그 가계부(읽을 수 있을 때)로,
      // 없으면 화면 없는 카카오 로그인을 한 번 해 본 뒤 로그인 화면으로 간다(auth/kakao-room-open.js kakaoRoomEntryResponse).
      const kakaoRoomEntry = await kakaoRoomEntryResponse(request, env, url, ctx);
      if (kakaoRoomEntry) return kakaoRoomEntry;
      // V22.9.154: 지운(또는 연결을 끊은) 방의 옛 [웹 가계부 열기] 단추 — 방 열기가 그 방의 은퇴 표식을 보고 보낸 서명 주소(/my?room_gone=…)는
      // 로그인·자동 로그인 전에 ‘이 방의 가계부는 지워졌어요’ 안내로 끝낸다(auth/room-reauth.js). 서명이 틀리거나 지났으면 /my 로 보낸다.
      const roomRetiredNotice = await roomRetiredNoticeResponseV229154(request, env, url);
      if (roomRetiredNotice) return roomRetiredNotice;

      const hiddenFeature = hiddenIncompleteFeatureResponse(request, env, url);
      if (hiddenFeature) return hiddenFeature;

      if (url.pathname === "/notice/hide") return await handleNoticeHideV22999(request, env);

      // V22.9.97 후원 지표: /support/go/<kind> 는 송금·오픈채팅 주소로 보내는 경유 주소다(누른 수만 센다). /support/visit 는 /support 화면이
      // 실제로 보일 때 보내는 방문 신호(POST, 204)다. 둘 다 public/support-page.js.
      const supportVisit = supportVisitResponseV22997(request, env, url, ctx);
      if (supportVisit) return supportVisit;
      const supportGo = await supportGoResponseV22997(request, env, url, ctx);
      if (supportGo) return supportGo;
      // V22.9.192: 공개 웹의 [단톡방에 초대하기] 를 누를 때 그 화면이 보내는 신호(POST, 204 — public/invite-clicks-v229192.js). 자리별로 하루 한 줄에 센다.
      const inviteClick = inviteClickResponseV229192(request, env, url, ctx);
      if (inviteClick) return inviteClick;

      const publicDocument = await publicDocumentResponse(request, env, url);
      if (publicDocument) return publicDocument;

      // V22.9.91: 카카오톡 인앱 브라우저에서 세션 없이 /my·/app 을 열면 로그인 화면 대신 카카오 자동 로그인(prompt=none)을 먼저 해 본다.
      // 회원이면 화면 없이 로그인되고, 아니면 지금처럼 로그인 화면이 나온다(auth/kakao-account-link.js).
      // V22.9.130: 방 전용 세션을 뗀 요청(허용 밖의 화면)에서는 이 함수가 아무것도 하지 않는다(auth/kakao-account-link.js 의 첫 줄).
      const kakaoAutoLogin = await kakaoInAppAutoLoginResponse(request, env, url);
      if (kakaoAutoLogin) return kakaoAutoLogin;
      // V22.9.104 L-1: 자동 로그인을 보내지 않은(이미 해 봤거나 auto=0·할 수 없는) 인앱 브라우저의 세션 없는 /my·/app·/m 은 긴 로그인 화면 대신
      // 홈 모양 미리보기 위의 ‘카카오 계정으로 가계부 열기’ 팝업을 그린다(auth/kakao-start-screen.js). login=1·관리자 쿠키·인앱 아닌 브라우저는 예전 그대로다.
      const kakaoStart = await kakaoInAppStartResponse(request, env, url);
      if (kakaoStart) return kakaoStart;

      if (request.method === "HEAD" && url.pathname === "/" && !isExplicitAdminUrl(url) && url.searchParams.get("legacy") !== "1") {
        return headOnlyResponse(await handlePublicContentPage(request, env, url, "home"));
      }

      if (url.pathname === "/" && request.method === "GET") {
        // V22.4: 공개 루트는 AdSense 심사와 신규 사용자 이해를 위한 서비스 소개 페이지입니다.
        // 기존 관리자 화면은 ?legacy=1 또는 명시적 관리자 URL에서 그대로 유지합니다.
        const explicitAdmin = isExplicitAdminUrl(url) || url.searchParams.get("legacy") === "1";
        if (!explicitAdmin) return await handlePublicContentPage(request, env, url, "home");
        const adminOk = await verifyAdminSession(request, env);
        if (isMobileRequest(request) && url.searchParams.get("desktop") !== "1" && url.searchParams.get("legacy") !== "1" && adminOk) {
          return redirectResponse(mobileAppLocation(url));
        }
        return safeHtmlRoute(request, url, () => handleAdminPage(request, env, url), "관리자 화면");
      }

      if ((url.pathname === "/manage" || url.pathname === "/admin" || url.pathname === "/home" || url.pathname === "/pc") && request.method === "GET") {
        return redirectResponse("/admin-view");
      }

      if (url.pathname === "/ledger" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        const qs = new URLSearchParams(url.search);
        qs.set("legacy", "1");
        qs.set("tab", "transactions");
        return redirectResponse(`/?${qs.toString()}`);
      }

      if (url.pathname === "/admin-view" && request.method === "GET") {
        return safeHtmlRoute(request, url, () => handleAdminPage(request, env, url), "관리자 화면");
      }

      if ((url.pathname === "/app" || url.pathname === "/m") && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => {
          return await handleMobileV8Page(request, env, url);
        }, "PC 전체 화면");
      }

      if (url.pathname === "/login" && request.method === "POST") {
        return await handleAdminLogin(request, env);
      }

      if (url.pathname === "/logout" && request.method === "POST") {
        return await handleAdminLogout();
      }

      if (url.pathname === "/my" && request.method === "GET") {
        return safeHtmlRoute(request, url, () => handleMyPage(request, env, url), "내 가계부");
      }

      if (url.pathname === "/my/households" && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => handleMyHouseholdsPage(request, env, url), "가계부 전환·생성·참여");
      }
      // V22.9.102: 자동으로 만들어진 가계부의 기본 설정(가계부 이름·내 이름·로그인 비밀번호) 안내와 저장.
      if (url.pathname === "/my/setup" && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => handleMySetupPage(request, env, url), "가계부 기본 설정");
      }
      if (url.pathname === "/my/setup/name" && request.method === "POST") {
        return await handleMySetupNameSave(request, env);
      }
      if (url.pathname === "/my/setup/me" && request.method === "POST") {
        return await handleMySetupMeSave(request, env);
      }

      if (url.pathname === "/my/local-login" && request.method === "POST") {
        return await handleMyLocalLogin(request, env);
      }
      if (url.pathname === "/my/account-reauth" && request.method === "POST") {
        return await handleAccountReauth(request, env);
      }
      // V22.9.154: 카카오톡에서 본인 확인(웹에서 번호 받기 → 카카오톡에서 ‘본인확인 번호’ → 웹에서 마치기). auth/room-reauth.js.
      if (url.pathname === "/my/room-reauth" && request.method === "GET") {
        return await handleRoomReauthPageV229154(request, env, url);
      }
      if (url.pathname === "/my/room-reauth/start" && request.method === "POST") {
        return await handleRoomReauthStartV229154(request, env);
      }
      if (url.pathname === "/my/room-reauth/finish" && request.method === "POST") {
        return await handleRoomReauthFinishV229154(request, env);
      }

      if (url.pathname === "/my/kakao-claim" && request.method === "GET") {
        return htmlResponse(renderUserLoginHtml(env, "", safeUserReturnPath(url.searchParams.get("return_to") || "", ""), "kakao_claim"));
      }

      if (url.pathname === "/my/kakao-claim" && request.method === "POST") {
        return await handleMyKakaoClaim(request, env);
      }

      if (url.pathname === "/my/local-signup" && request.method === "POST") {
        return await handleMyLocalSignup(request, env);
      }

      if (url.pathname === "/my/join" && request.method === "POST") {
        return await handleMyJoin(request, env);
      }

      if (url.pathname === "/my/create" && request.method === "POST") {
        return await handleMyCreate(request, env);
      }

      if (url.pathname === "/my/household/update" && request.method === "POST") {
        return await handleMyHouseholdUpdate(request, env);
      }

      if (url.pathname === "/my/household/delete" && request.method === "POST") {
        return await handleMyHouseholdDelete(request, env);
      }

      if (url.pathname === "/my/household/leave" && request.method === "POST") {
        return await handleMyHouseholdLeave(request, env);
      }

      // V22.9.43: 소유자가 정하는 구성원 권한(기록만/기록·수정).
      if (url.pathname === "/my/member-policy/save" && request.method === "POST") {
        return await handleMyMemberPolicySave(request, env);
      }

      // V22.9.115: 소유자 양도(참여자·초대 화면). 소유자만, 대상은 관리자·구성원.
      if (url.pathname === "/my/household/transfer-owner" && request.method === "POST") {
        return await handleMyOwnerTransfer(request, env);
      }

      if (url.pathname === "/my/transactions" && request.method === "POST") {
        return await handleMyAddTransaction(request, env);
      }

      if (url.pathname === "/my/backup" && request.method === "GET") {
        return await handleMyBackupPage(request, env, url);
      }

      if (url.pathname === "/my/backup.csv" && request.method === "GET") {
        return await handleMyBackupCsv(request, env, url);
      }

      if (url.pathname === "/my/import" && request.method === "POST") {
        return await handleMyImport(request, env);
      }

      if (url.pathname === "/my/settings" && request.method === "GET") {
        return await handleMySettingsPage(request, env, url);
      }

      if (url.pathname === "/my/analysis" && request.method === "GET") {
        if (url.searchParams.get("view") === "report") return safeHtmlRoute(request, url, () => handleMyAnalysisPage(request, env, url), "종합 리포트");
        return safeHtmlRoute(request, url, () => handleMyInsightPage(request, env, url), "분석 화면");
      }

      if ((url.pathname === "/smart-tools" || url.pathname === "/my/premium") && request.method === "GET") {
        return safeHtmlRoute(request, url, () => handleMyPremiumPage(request, env, url), "스마트 도구");
      }

      // 영수증 사진 등록은 인식률 문제로 없앴다. 예전 북마크·홈 화면 바로가기는 홈으로 보낸다.
      if (url.pathname === "/receipts" && request.method === "GET") {
        const keep = new URLSearchParams();
        for (const key of ["month", "household_id"]) if (url.searchParams.get(key)) keep.set(key, url.searchParams.get(key));
        return redirectResponse(keep.toString() ? `/app?${keep.toString()}` : "/app");
      }

      if (url.pathname === "/reports" && request.method === "GET") {
        return safeHtmlRoute(request, url, () => handleFreeReportsPage(request, env, url), "자동 리포트");
      }

      if (url.pathname === "/my/report-preference/save" && request.method === "POST") {
        return await handleReportPreferenceSave(request, env);
      }

      if (url.pathname === "/my/card-target/save" && request.method === "POST") {
        return await handleCardTargetSave(request, env);
      }

      if (url.pathname === "/my/report-challenge/save" && request.method === "POST") {
        return await handleReportChallengeSave(request, env);
      }

      if (url.pathname === "/my/recurring/from-candidate" && request.method === "POST") {
        return await handleRecurringCandidateConfirm(request, env);
      }

      // V22.9.184 소비 분석의 월급날 기준 보기: 월급날 정하기와 [1일 기준 | 월급날 기준] 전환(내 보기만 바꾼다 — my/payday-view-v229184.js).
      if (url.pathname === "/my/payday-view/save" && request.method === "POST") {
        return await handlePaydayViewSaveV229184(request, env);
      }

      if (url.pathname === "/my/analysis/app.js" && request.method === "GET") {
        return insightAppJsResponse();
      }

      if (url.pathname === "/my/calendar" && request.method === "GET") {
        const next = new URL("/app", url);
        next.searchParams.set("month", validMonth(url.searchParams.get("month")) || currentMonthKst());
        const hid = url.searchParams.get("household_id");
        if (hid) next.searchParams.set("household_id", hid);
        next.searchParams.set("view", "calendar");
        return redirectResponse(next.pathname + "?" + next.searchParams.toString() + "#calendar");
      }

      if (url.pathname === "/my/groups" && request.method === "GET") {
        return await handleMyGroupsPage(request, env, url);
      }

      if (url.pathname === "/my/members" && request.method === "GET") {
        return await handleMyMembersPage(request, env, url);
      }

      if (url.pathname === "/my/budget/save" && request.method === "POST") {
        return await handleMyBudgetSave(request, env);
      }

      if (url.pathname === "/my/budget-bulk/save" && request.method === "POST") {
        return await handleMyBudgetBulkSave(request, env);
      }

      if (url.pathname === "/my/budget-copy/save" && request.method === "POST") {
        return await handleMyBudgetCopyV229182(request, env);
      }

      // V22.9.183 매달 같은 예산: 켜기·바꾸기, 끄기, 빈 달에 지금 넣기(소유자·관리자 — my/monthly-budget-v229183.js).
      if (url.pathname === "/my/monthly-budget/save" && request.method === "POST") {
        return await handleMyMonthlyBudgetV229183(request, env, "save");
      }

      if (url.pathname === "/my/monthly-budget/off" && request.method === "POST") {
        return await handleMyMonthlyBudgetV229183(request, env, "off");
      }

      if (url.pathname === "/my/monthly-budget/fill" && request.method === "POST") {
        return await handleMyMonthlyBudgetV229183(request, env, "fill");
      }

      if (url.pathname === "/my/category-keywords/save" && request.method === "POST") {
        return await handleMyCategoryKeywordsSave(request, env);
      }

      if (url.pathname === "/my/category-keywords/bulk-save" && request.method === "POST") {
        return await handleMyCategoryKeywordsBulkSave(request, env);
      }

      // V22.9.171 C-2: 분류·키워드 화면의 ‘내 분류’ 더하기·지우기(소유자·관리자 — my/settings-page.js).
      if (url.pathname === "/my/categories/add" && request.method === "POST") {
        return await handleMyUserCategoryAddV229171(request, env);
      }

      if (url.pathname === "/my/categories/delete" && request.method === "POST") {
        return await handleMyUserCategoryDeleteV229171(request, env);
      }

      if (url.pathname === "/my/recurring/save" && request.method === "POST") {
        return await handleMyRecurringSave(request, env);
      }

      if (url.pathname === "/my/recurring/delete" && request.method === "POST") {
        return await handleMyRecurringDelete(request, env);
      }

      if (url.pathname === "/cron/recurring/apply" && request.method === "POST") {
        return await handleRecurringCronApply(request, env, url);
      }

      if (url.pathname === "/cron/reports/generate" && request.method === "POST") {
        return await handleAutomaticReportCron(request, env, url);
      }

      if (url.pathname === "/my/update" && request.method === "POST") {
        return await handleMyUpdateTransaction(request, env);
      }

      if (url.pathname === "/my/delete" && request.method === "POST") {
        return await handleMyDeleteTransaction(request, env);
      }

      // V22.9.87 T-16: 저장 알림의 실행 취소(서명한 표가 있어야 지운다 — my/transactions.js handleMyQuickUndo).
      if (url.pathname === "/my/undo" && request.method === "POST") {
        return await handleMyQuickUndo(request, env);
      }

      // V22.9.90: 웹 삭제의 ‘되돌리기’(삭제 응답에 실린 서명 표가 있어야 되살린다 — my/transactions.js handleMyDeleteRestore).
      if (url.pathname === "/my/restore" && request.method === "POST") {
        return await handleMyDeleteRestore(request, env);
      }

      // V22.9.173: 거래 내역 ‘여러 건 고르기’ 의 정산 완료 표시·지우기·지출자 바꾸기·되돌리기(my/bulk-pick-v229173.js handleBulkPickPostV229173 — 소유자·관리자만).
      if (url.pathname === "/my/transactions/bulk" && request.method === "POST") {
        return await handleBulkPickPostV229173(request, env);
      }

      if (url.pathname === "/my/logout" && request.method === "POST") {
        return await handleMyLogout({ explicit: true });
      }

      // V22.9.104 L-3 → V22.9.114: 안내 확인 기록이 없는 로그인 사용자가 홈 약관 안내 띠에서 누르는 ‘확인’(같은 출처 검사는 위의 csrfOriginAllowed 가 먼저 한다).
      if (url.pathname === "/my/consent" && request.method === "POST") {
        return await handleMyConsent(request, env);
      }

      // V22.9.91 계정 잇기: 확인 화면(GET), 카카오로 다시 확인(POST), 합치기(GET, 카카오 확인 뒤 콜백이 준 5분짜리 표가 있어야 한다).
      if (url.pathname === "/my/account-link" && request.method === "GET") {
        return safeHtmlRoute(request, url, () => handleMyAccountLinkPage(request, env, url), "계정 잇기");
      }

      if (url.pathname === "/my/account-link" && request.method === "POST") {
        return await handleMyAccountLinkStart(request, env, kakaoAccountLinkAuthorizeResponse);
      }

      if (url.pathname === "/my/account-link/run" && request.method === "GET") {
        return safeHtmlRoute(request, url, () => handleMyAccountLinkRun(request, env), "계정 잇기");
      }

      if ((url.pathname === "/auth/kakao/start" || url.pathname === "/my/kakao-link") && request.method === "GET") {
        if (url.pathname === "/my/kakao-link") url.searchParams.set("link", "1");
        return await handleKakaoLoginStart(request, env, url);
      }

      if (url.pathname === "/auth/kakao/callback" && request.method === "GET") {
        return await handleKakaoLoginCallback(request, env, url);
      }

      if (url.pathname === "/kakao-login-check" && request.method === "GET") {
        // V22.9.26: 설정 여부를 보여 주는 진단 화면이라 관리자만 연다.
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return htmlResponse(renderKakaoLoginCheckHtml(env, url));
      }
      if (url.pathname === "/share" && request.method === "GET") {
        return htmlResponse(renderPublicShareCardHtml(url, env));
      }

      if (url.pathname === "/admin/transactions" && request.method === "POST") {
        return await handleAdminAddTransaction(request, env);
      }

      if (url.pathname === "/admin/delete" && request.method === "POST") {
        return await handleAdminDeleteTransaction(request, env);
      }

      if (url.pathname === "/admin/update" && request.method === "POST") {
        return await handleAdminUpdateTransaction(request, env);
      }

      if (url.pathname === "/transactions/edit" && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => {
          return await handleTransactionEditPage(request, env, url);
        }, "기록 수정 화면");
      }

      if (url.pathname === "/admin/bulk" && request.method === "POST") {
        return await handleAdminBulkUpdate(request, env);
      }

      if (url.pathname === "/admin/budget/save" && request.method === "POST") {
        return await handleBudgetSave(request, env);
      }

      if (url.pathname === "/analysis" && request.method === "GET") {
        const adminOk = await verifyAdminSession(request, env);
        if (!adminOk) {
          const userId = await verifyUserSession(request, env);
          if (userId) {
            // V22.9.37 감사 U7: 조회 조건(month·household_id)을 버려 지난달 홈에서도 이번 달 분석이 열렸다. 그대로 넘긴다.
            const next = new URL("/my/analysis", url);
            next.search = url.search;
            return redirectResponse(next.pathname + next.search);
          }
        }
        return safeHtmlRoute(request, url, async () => {
          return await handlePcAnalysisPage(request, env, url);
        }, "PC 분석 화면");
      }

      if (url.pathname === "/calendar" && request.method === "GET") {
        const adminOk = await verifyAdminSession(request, env);
        if (!adminOk) {
          const userId = await verifyUserSession(request, env);
          if (userId) {
            const next = new URL("/app", url);
            next.searchParams.set("month", validMonth(url.searchParams.get("month")) || currentMonthKst());
            const hid = url.searchParams.get("household_id");
            if (hid) next.searchParams.set("household_id", hid);
            next.searchParams.set("view", "calendar");
            return redirectResponse(next.pathname + "?" + next.searchParams.toString() + "#calendar");
          }
        }
        return safeHtmlRoute(request, url, async () => {
          return await handlePcCalendarPage(request, env, url);
        }, "PC 캘린더 화면");
      }

      if (url.pathname === "/budgets" && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => {
          return await handleBudgetCenterPage(request, env, url);
        }, "PC 예산 화면");
      }

      if (url.pathname === "/cursor-preference" && request.method === "GET") {
        return await handleCursorPreference(request, env, url);
      }

      if (url.pathname === "/cursor-preference/save" && request.method === "POST") {
        return await handleCursorPreferenceSave(request, env);
      }

      if (url.pathname === "/home-layout" && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => {
          return await handleHomeLayoutPage(request, env, url);
        }, "홈 구성 화면");
      }

      if (url.pathname === "/home-layout/save" && request.method === "POST") {
        return await handleHomeLayoutSave(request, env);
      }

      if (url.pathname === "/admin/budget/delete" && request.method === "POST") {
        return await handleBudgetDelete(request, env);
      }

      if (url.pathname === "/admin/recurring/save" && request.method === "POST") {
        return await handleRecurringSave(request, env);
      }

      if (url.pathname === "/admin/recurring/delete" && request.method === "POST") {
        return await handleRecurringDelete(request, env);
      }

      if (url.pathname === "/admin/recurring/apply" && request.method === "POST") {
        return await handleRecurringApply(request, env);
      }

      // V22.9.154 관리 화면: 찾기·가계부·사용자 주소는 관리자 세션을 먼저 본다 — 운영자 브라우저에 사용자 로그인이 함께 있어도 사용자 화면에 가려지지 않는다.
      // 모르는 하위 주소는 null 을 돌려 아래 경로(끝내 404)로 간다. /households 의 사용자 화면 동작은 그대로다.
      if (url.pathname === "/admin/find" || url.pathname === "/admin/find/" || url.pathname.startsWith("/admin/households") || url.pathname.startsWith("/admin/users")) {
        const consoleResponse = await routeAdminConsoleV229154(request, env, url);
        if (consoleResponse) return consoleResponse;
      }

      if (url.pathname === "/households" && request.method === "GET") {
        const userId = await verifyUserSession(request, env);
        if (userId) return await handleHouseholdUserPage(request, env, url, userId);
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleHouseholdAdminPage(request, env, url);
      }

      if (url.pathname === "/identity-audit" && request.method === "GET") {
        return await handleIdentityAuditPage(request, env, url);
      }

      if (url.pathname === "/admin/identity/merge" && request.method === "POST") {
        return await handleIdentityMerge(request, env);
      }

      // V22.9.95 후원: 관리자 후원자 설정. POST 는 라우터 앞단의 전역 CSRF 확인(같은 출처만)을 지난 뒤에 온다.
      if (url.pathname === "/admin/supporters" && request.method === "GET") {
        return await handleSupportersAdminPage(request, env, url);
      }

      if (url.pathname === "/admin/supporters/save" && request.method === "POST") {
        return await handleSupportersAdminSave(request, env, ctx);
      }

      if (url.pathname === "/admin/supporters/remove" && request.method === "POST") {
        return await handleSupportersAdminRemove(request, env);
      }

      if (url.pathname === "/categories" && request.method === "GET") {
        const userId = await verifyUserSession(request, env);
        if (userId) return redirectResponse(`/keyword-guide?month=${encodeURIComponent(validMonth(url.searchParams.get("month")) || currentMonthKst())}${url.searchParams.get("household_id") ? `&household_id=${encodeURIComponent(url.searchParams.get("household_id"))}` : ""}`);
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/keyword-guide");
        if (blocked) return blocked;
        return await handleCategoryAdminPage(request, env, url);
      }

      if (url.pathname === "/keyword-guide" && request.method === "GET") {
        return await handleKeywordGuidePage(request, env, url);
      }

      if (url.pathname === "/chatbot-edit-guide" && request.method === "GET") {
        return await handleChatbotEditGuidePage(request, env, url);
      }

      if (url.pathname === "/admin/member/update" && request.method === "POST") {
        return await handleAdminMemberUpdate(request, env);
      }

      if (url.pathname === "/admin/member/remove" && request.method === "POST") {
        return await handleAdminMemberRemove(request, env);
      }

      if (url.pathname === "/admin/member/nickname" && request.method === "POST") {
        return await handleAdminMemberNickname(request, env);
      }

      if (url.pathname === "/admin/category/create" && request.method === "POST") {
        return await handleCategoryCreate(request, env);
      }

      if (url.pathname === "/admin/category/delete" && request.method === "POST") {
        return await handleCategoryDelete(request, env);
      }

      if (url.pathname === "/admin/category-keywords/save" && request.method === "POST") {
        return await handleCategoryKeywordsSave(request, env);
      }

      if (url.pathname === "/my/profile" && request.method === "GET") {
        return await handleMyProfilePage(request, env, url);
      }

      if (url.pathname === "/my/profile" && request.method === "POST") {
        return await handleMyProfileUpdate(request, env);
      }

      // V22.9.121: 회원 번호를 보인 ‘내 계정·보안’ 화면이 실제로 보일 때 보내는 신호(POST, 늘 204) — 관리자가 번호로 바로 찾도록 기억 줄을
      // 없을 때만 넣는다. 화면 GET 은 쓰지 않는다(미리 렌더링 규칙과 GET 무변경 약속, my/member-code.js).
      const memberCodeSeen = await memberCodeSeenResponseV229121(request, env, url, ctx);
      if (memberCodeSeen) return memberCodeSeen;

      if (url.pathname === "/my/backup-login" && request.method === "GET") {
        return await handleMyBackupLoginPage(request, env, url);
      }

      if (url.pathname === "/my/backup-login" && request.method === "POST") {
        return await handleMyBackupLoginSave(request, env);
      }

      if (url.pathname === "/admin/household/create" && request.method === "POST") {
        return await handleAdminHouseholdCreate(request, env);
      }

      if (url.pathname === "/admin/household/update" && request.method === "POST") {
        return await handleAdminHouseholdUpdate(request, env);
      }

      if (url.pathname === "/admin/household/regenerate" && request.method === "POST") {
        return await handleAdminHouseholdRegenerate(request, env);
      }

      if (url.pathname === "/admin/household/delete" && request.method === "POST") {
        return await handleAdminHouseholdDelete(request, env);
      }

      if (url.pathname === "/admin/csv" && request.method === "GET") {
        return await handleAdminCsv(request, env, url);
      }

      if (url.pathname === "/admin/import/template.csv" && request.method === "GET") {
        return await handleImportTemplateCsv(request, env);
      }

      if (url.pathname === "/admin/import/template.xls" && request.method === "GET") {
        return await handleImportTemplateXls(request, env);
      }

      if (url.pathname === "/admin/import/json" && request.method === "POST") {
        return await handleAdminImportJson(request, env);
      }

      if (url.pathname === "/health") {
        const missing = missingRuntimeConfiguration(env);
        return jsonResponse({ ok: true, alive: true, status: "alive", configured: missing.length === 0, app: appName(env), version: APP_VERSION, mode: APP_MODE, integrity: "auth-atomicity-spender-audit", missing_count: missing.length, skill_caller_auth_configured: !!String(env.KAKAO_SKILL_SECRET || "").trim(), skill_caller_auth: publicSkillAuthSnapshotV229126(env), skill_latency: skillLatencySnapshot(), ready_endpoint: "/ready", time: new Date().toISOString() });
      }

      if (url.pathname === "/ready") {
        const missing = missingRuntimeConfiguration(env);
        // V22.9.40 (B): ads_mode 는 운영자가 광고 게이트 상태("review"|"live")를 확인하는 값이다. /health 의 모양은 바꾸지 않는다. V22.9.92: ads_mode 에 "adfit"(카카오 애드핏)이 생겼고, 그때만 광고 단위 상태 adfit_unit("ok"·"missing")를 더한다.
        if (missing.length) return jsonResponse({ ok: false, ready: false, error: "missing_required_configuration", reason: "missing_required_configuration", message: "필수 설정이 비어 있어 요청을 처리할 수 없습니다.", missing_count: missing.length, ads_mode: adsMode(env), ...(adfitUnitStatus(env) ? { adfit_unit: adfitUnitStatus(env) } : {}) }, 503);
        // V22.9.79 D-5: 환불 연결은 플래그가 켜졌을 때만 따로 알린다(ready 판정·필수 표 13개에는 넣지 않는다).
        // V22.9.94 R-2: 점검은 readinessReportV22994 가 하고 60초 동안 다시 쓴다. 칸 순서는 V22.9.93 그대로이고, 함수 없음이 아닌 실패가
        // 있을 때만 rpc_failures 를, 다시 쓴 답일 때만 cached·checked_at 을 더한다.
        const report = await readinessReportV22994(env);
        return jsonResponse({ ok: report.ready, ready: report.ready, version: APP_VERSION, skill_caller_auth_configured: !!String(env.KAKAO_SKILL_SECRET || "").trim(), skill_caller_auth: publicSkillAuthSnapshotV229126(env), checked_tables: READINESS_REQUIRED_TABLES.length + READINESS_OPTIONAL_TABLES.length, checked_required_tables: READINESS_REQUIRED_TABLES.length, checked_optional_tables: READINESS_OPTIONAL_TABLES.length, checked_rpcs: report.checkedRpcs, failed_tables: report.failedTables, unavailable_optional_tables: report.unavailableOptionalTables, missing_rpcs: report.missingRpcs, ...(report.rpcFailures.length ? { rpc_failures: report.rpcFailures } : {}), ads_mode: adsMode(env), ...(adfitUnitStatus(env) ? { adfit_unit: adfitUnitStatus(env) } : {}), ...(report.refundLinksReady ? { refund_links: report.refundLinksReady } : {}), ...(report.cached ? { cached: true, checked_at: report.checkedAt } : {}), time: new Date().toISOString() }, report.ready ? 200 : 503);
      }

      if ((url.pathname === "/nlu-intents.json" || url.pathname === "/nlu-runtime.json") && request.method === "GET") {
        return jsonResponse({ ok: true, version: APP_VERSION, mode: APP_MODE, runtime: kakaoNluRuntimeConfig(env), intents: kakaoNluRegistrySummary() });
      }

      if (url.pathname === "/nlu-detect.json" && request.method === "GET") {
        const q = String(url.searchParams.get("q") || "").slice(0, 300);
        const detected = detectKakaoNaturalIntent(q);
        const ambiguity = detectKakaoAmbiguity(q);
        return jsonResponse({ ok: true, version: APP_VERSION, input_length: q.length, detected, ambiguity: ambiguity ? { type: ambiguity.type, confidence: ambiguity.confidence } : null });
      }

      if (url.pathname === "/nlu-ops" && request.method === "GET") {
        return await handleNluOpsPage(request, env, url);
      }

      if (url.pathname === "/nlu-ops.json" && request.method === "GET") {
        return await handleNluOpsJson(request, env, url);
      }

      if (url.pathname === "/nlu-failures.csv" && request.method === "GET") {
        return await handleNluFailuresCsv(request, env, url);
      }

      if (url.pathname === "/ops-audit" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleProductionOpsAuditPage(request, env, url);
      }

      if (url.pathname === "/card-benefits" && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => {
          const scoped = await getScopedHouseholdsForPage(request, env);
          if (scoped.scope === "none") return redirectResponse("/my");
          const requestedHouseholdId = String(url.searchParams.get("household_id") || "").trim();
          if (requestedHouseholdId && !scoped.households.some((household) => String(household.id) === requestedHouseholdId)) {
            return redirectResponse("/my?err=no_household");
          }
          return await handleCardBenefitsPage(request, env, url);
        }, "카드혜택");
      }

      if (url.pathname === "/payment-methods" && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => {
          return await handlePaymentMethodsPage(request, env, url);
        }, "자산·결제수단");
      }

      if (url.pathname === "/reserve-plans" && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => {
          return await handleReservePlansPage(request, env, url);
        }, "정기 수입·지출");
      }

      if ((url.pathname === "/annual" || url.pathname === "/annual-report") && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => {
          return await handleAnnualReportPage(request, env, url);
        }, "연간 리포트");
      }

      if ((url.pathname === "/goals" || url.pathname === "/savings-goals") && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => {
          return await handleGoalsPage(request, env, url);
        }, "저축·목표");
      }

      if (url.pathname === "/admin/reserve-plan/create" && request.method === "POST") {
        return await handleReservePlanCreate(request, env);
      }

      if (url.pathname === "/admin/reserve-plan/update" && request.method === "POST") {
        return await handleReservePlanUpdate(request, env);
      }

      if (url.pathname === "/admin/reserve-plan/delete" && request.method === "POST") {
        return await handleReservePlanDelete(request, env);
      }

      if (url.pathname === "/admin/payment-asset/create" && request.method === "POST") {
        return await handlePaymentAssetCreate(request, env);
      }

      if (url.pathname === "/admin/payment-asset/update" && request.method === "POST") {
        return await handlePaymentAssetUpdate(request, env);
      }

      if (url.pathname === "/admin/payment-asset/delete" && request.method === "POST") {
        return await handlePaymentAssetDelete(request, env);
      }

      if (url.pathname === "/operation-center" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleOperationCenterPage(request, env, url);
      }

      if (url.pathname === "/release-check" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleUserReleaseCheckPage(request, env, url);
      }

      if (url.pathname === "/user-ready-check" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleUserReadyCheckPage(request, env, url);
      }

      if (url.pathname === "/deployment-check" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleDeploymentCheckPage(request, env, url);
      }

      if (url.pathname === "/ui-polish-check" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleUiPolishCheckPage(request, env, url);
      }

      if (url.pathname === "/final-release" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleFinalReleasePage(request, env, url);
      }

      if (url.pathname === "/feature-map" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleFeatureMapPage(request, env, url);
      }

      if (url.pathname === "/deploy-runbook" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleDeployRunbookPage(request, env, url);
      }

      if (url.pathname === "/kakao-recent" && request.method === "GET") {
        if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
        return await handleKakaoRecentDebug(request, env, url);
      }

      if (url.pathname === "/diagnostics" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleDiagnosticsPage(request, env, url);
      }

      if (url.pathname === "/ui-audit" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleUiAuditPage(request, env, url);
      }

      if (url.pathname === "/route-audit" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleRouteAuditPage(request, env, url);
      }

      if (url.pathname === "/nav-audit" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleTopTabAuditPage(request, env, url);
      }

      if (url.pathname === "/flow-audit" && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleRecordFlowAuditPage(request, env, url);
      }

      if (url.pathname === "/filter-audit" && request.method === "GET") {
        return await handleFilterPagingAuditPage(request, env, url);
      }

      if (url.pathname === "/backup" && request.method === "GET") {
        return await handleBackupCenterPage(request, env, url);
      }

      if (url.pathname === "/backup/preview" && request.method === "GET") {
        return await handleBackupPreviewPage(request, env, url);
      }

      if (url.pathname === "/backup/preview" && request.method === "POST") {
        return await handleBackupPreviewPost(request, env);
      }

      if (url.pathname === "/backup/compare" && request.method === "GET") {
        return await handleBackupComparePage(request, env, url);
      }

      if (url.pathname === "/backup/compare" && request.method === "POST") {
        return await handleBackupComparePost(request, env);
      }

      if (url.pathname === "/backup/select" && request.method === "GET") {
        return await handleBackupCandidateSelectPage(request, env, url);
      }

      if (url.pathname === "/backup/select" && request.method === "POST") {
        return await handleBackupCandidateSelectPost(request, env);
      }

      if (url.pathname === "/backup/final-check" && request.method === "GET") {
        return await handleImportFinalCheckPage(request, env, url);
      }

      if (url.pathname === "/backup/final-check" && request.method === "POST") {
        return await handleImportFinalCheckPost(request, env);
      }

      if (url.pathname === "/backup/apply" && request.method === "GET") {
        return await handleImportApplyPage(request, env, url);
      }

      if (url.pathname === "/backup/apply" && request.method === "POST") {
        return await handleImportApplyPost(request, env);
      }

      if (url.pathname === "/backup/import-history" && request.method === "GET") {
        return await handleImportHistoryPage(request, env, url);
      }

      if (url.pathname === "/backup/import-history.csv" && request.method === "GET") {
        return await handleImportHistoryCsv(request, env, url);
      }

      if (url.pathname === "/backup/rollback-candidates" && request.method === "GET") {
        return await handleRollbackCandidatePage(request, env, url);
      }

      if (url.pathname === "/backup/rollback-final-check" && request.method === "GET") {
        return await handleRollbackFinalCheckPage(request, env, url);
      }

      if (url.pathname === "/backup/rollback-final-check" && request.method === "POST") {
        return await handleRollbackFinalCheckPost(request, env);
      }

      if (url.pathname === "/admin/export/json" && request.method === "GET") {
        return await handleAdminExportJson(request, env, url);
      }

      if (url.pathname === "/menu" && request.method === "GET") {
        return await handleUnifiedMenuPage(request, env, url);
      }

      if (url.pathname === "/start-guide" && request.method === "GET") {
        return await handleBeginnerGuidePage(request, env, url);
      }

      if (url.pathname === "/welcome" && request.method === "GET") {
        return await handleWelcomeLinkGuidePage(request, env, url);
      }

      if (url.pathname === "/safe-links" && request.method === "GET") {
        return await handleWelcomeLinkGuidePage(request, env, url);
      }

      if (url.pathname === "/kakao-stability" && request.method === "GET") {
        return await handleKakaoStabilityGuidePage(request, env, url);
      }

      if ((url.pathname === "/openbuilder-guide" || url.pathname === "/kakao-openbuilder" || url.pathname === "/openbuilder-check") && request.method === "GET") {
        return await handleOpenBuilderGuidePage(request, env, url);
      }

      if ((url.pathname === "/openbuilder-report" || url.pathname === "/kakao-review" || url.pathname === "/review-check") && request.method === "GET") {
        return await handleOpenBuilderReportPage(request, env, url);
      }

      if ((url.pathname === "/brand-kit" || url.pathname === "/brand-guide" || url.pathname === "/review-copy") && request.method === "GET") {
        return await handleBrandKitPage(request, env, url);
      }





      if ((url.pathname === "/review-ready" || url.pathname === "/beta-ready") && request.method === "GET") {
        return await handleReviewReadyPage(request, env, url);
      }

      if ((url.pathname === "/beta-start" || url.pathname === "/onboarding" || url.pathname === "/user-onboarding") && request.method === "GET") {
        return await handleBetaStartPage(request, env, url);
      }

      if ((url.pathname === "/household-flow" || url.pathname === "/multi-household-guide") && request.method === "GET") {
        return await handleHouseholdFlowGuidePage(request, env, url);
      }

      if ((url.pathname === "/backup-safety" || url.pathname === "/backup-guide") && request.method === "GET") {
        return await handleBackupSafetyGuidePage(request, env, url);
      }

      if ((url.pathname === "/kakao-commands" || url.pathname === "/chatbot-commands") && request.method === "GET") {
        return await handleKakaoCommandsPage(request, env, url);
      }

      if ((url.pathname === "/kakao-group-flow" || url.pathname === "/group-chat-flow" || url.pathname === "/group-household-flow" || url.pathname === "/group-chat-setup") && request.method === "GET") {
        return await handleKakaoGroupFlowPage(request, env, url);
      }

      if ((url.pathname === "/group-household-links" || url.pathname === "/kakao-group-links") && request.method === "GET") {
        return await handleKakaoGroupLinksPage(request, env, url);
      }

      if ((url.pathname === "/kakao-login-recovery" || url.pathname === "/login-recovery-guide" || url.pathname === "/backup-login-guide") && request.method === "GET") {
        return await handleKakaoLoginRecoveryGuidePage(request, env, url);
      }

      if ((url.pathname === "/openbuilder-final" || url.pathname === "/openbuilder-utterances" || url.pathname === "/kakao-openbuilder-final") && request.method === "GET") {
        return await handleOpenBuilderFinalUtterancePage(request, env, url);
      }

      if ((url.pathname === "/user-polish-final" || url.pathname === "/user-polish" || url.pathname === "/ux-final") && request.method === "GET") {
        return await handleUserPolishFinalPage(request, env, url);
      }

      if ((url.pathname === "/mobile-first-flow" || url.pathname === "/mobile-flow" || url.pathname === "/mobile-ux-guide") && request.method === "GET") {
        return await handleMobileFirstFlowGuidePage(request, env, url);
      }

      if ((url.pathname === "/quick-input-help" || url.pathname === "/input-guide" || url.pathname === "/smart-input-guide") && request.method === "GET") {
        return await handleQuickInputHelpPage(request, env, url);
      }

      if ((url.pathname === "/menu-polish" || url.pathname === "/navigation-polish" || url.pathname === "/simple-menu-guide") && request.method === "GET") {
        return await handleMenuPolishGuidePage(request, env, url);
      }

      if ((url.pathname === "/beta-checklist" || url.pathname === "/beta-final-check" || url.pathname === "/user-beta-check") && request.method === "GET") {
        return await handleBetaChecklistPage(request, env, url);
      }

      if ((url.pathname === "/real-user-qa" || url.pathname === "/qa-stability" || url.pathname === "/user-qa") && request.method === "GET") {
        return await handleRealUserQaPage(request, env, url);
      }

      if ((url.pathname === "/quick-input-qa" || url.pathname === "/input-sample-check" || url.pathname === "/classification-samples") && request.method === "GET") {
        return await handleQuickInputQaPage(request, env, url);
      }

      if ((url.pathname === "/meme-card-content" || url.pathname === "/meme-card-plan" || url.pathname === "/meme-cards") && request.method === "GET") {
        return await handleMemeCardContentPage(request, env, url);
      }

      if ((url.pathname === "/meme-content-center" || url.pathname === "/meme-library" || url.pathname === "/meme-publish-center") && request.method === "GET") {
        return await handleMemeContentCenterPage(request, env, url);
      }

      if ((url.pathname === "/meme-motion-guide" || url.pathname === "/nanobanana-prompts" || url.pathname === "/meme-animation-guide") && request.method === "GET") {
        return await handleMemeMotionGuidePage(request, env, url);
      }

      if ((url.pathname === "/meme-review-check" || url.pathname === "/meme-safety-check" || url.pathname === "/meme-policy-check") && request.method === "GET") {
        return await handleMemeReviewCheckPage(request, env, url);
      }

      if ((url.pathname === "/meme-share-kit" || url.pathname === "/meme-kakao-share-kit" || url.pathname === "/meme-share-copy") && request.method === "GET") {
        return await handleMemeShareKitPage(request, env, url);
      }

      if (url.pathname === "/meme-card-catalog.json" && request.method === "GET") {
        return jsonResponse({ ok: true, version: APP_VERSION, mode: APP_MODE, cards: MEME_CONTENT_LIBRARY, policy: memeSafePolicyList(), prompts: memeMotionPromptList(publicBaseUrl(env, url)) });
      }

      if ((url.pathname === "/release-dry-run" || url.pathname === "/final-smoke-check" || url.pathname === "/beta-release-readiness") && request.method === "GET") {
        return await handleReleaseDryRunPage(request, env, url);
      }

      if ((url.pathname === "/beta-release-candidate" || url.pathname === "/release-candidate-final" || url.pathname === "/v21-final-check" || url.pathname === "/final-candidate-check") && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleBetaReleaseCandidateFinalPage(request, env, url);
      }

      if ((url.pathname === "/domain-migration" || url.pathname === "/custom-domain-guide" || url.pathname === "/domain-check" || url.pathname === "/canonical-domain-check") && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleDomainMigrationGuidePage(request, env, url);
      }

      if ((url.pathname === "/group-chatbot-launch" || url.pathname === "/new-group-chatbot-setup" || url.pathname === "/kakao-group-chatbot-start" || url.pathname === "/openbuilder-start-blocks") && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleGroupChatbotLaunchGuidePage(request, env, url);
      }

      if ((url.pathname === "/group-chatbot-scale" || url.pathname === "/traffic-scale-readiness" || url.pathname === "/kakao-traffic-scale" || url.pathname === "/launch-traffic-check") && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handleGroupChatbotTrafficScalePage(request, env, url);
      }

      if ((url.pathname === "/personal-url-audit" || url.pathname === "/public-url-audit" || url.pathname === "/private-address-check" || url.pathname === "/personal-handle-clean-check") && request.method === "GET") {
        const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
        if (blocked) return blocked;
        return await handlePersonalUrlAuditPage(request, env, url);
      }

      if ((url.pathname === "/kakao-command-system" || url.pathname === "/chat-command-guide" || url.pathname === "/quickreply-guide") && request.method === "GET") {
        return await handleKakaoCommandSystemPage(request, env, url);
      }

      if (url.pathname === "/kakao-command-menu.json" && request.method === "GET") {
        return jsonResponse({
          ok: true,
          version: APP_VERSION,
          mode: APP_MODE,
          representative_commands: kakaoRepresentativeCommands(),
          secondary_commands: KAKAO_SECONDARY_COMMANDS,
          commands: kakaoChatCommandCatalog(publicBaseUrl(env, url)),
          quick_replies: kakaoDefaultQuickReplies(),
          registration_note: "관리자센터가 슬래시를 자동 표시하면 label/messageText를, 직접 입력 방식이면 command 값을 사용하세요.",
        });
      }

      if (url.pathname === "/kakao-new-bot-config.json" && request.method === "GET") {
        // V22.9.126 FC-17: 요청 제한 값(SKILL_RATE_LIMIT·TRAFFIC_GUARD_LIMIT)은 싣지 않는다 — 로그인 없이 열리는 안내라 피해 갈 한도만 알려 준다.
        const publicBase = publicBaseUrl(env, url);
        return jsonResponse({ ok: true, version: APP_VERSION, mode: APP_MODE, service: appName(env), public_base_url: publicBase, skill_url: `${publicBase}/skill`, skill_caller_auth_configured: !!String(env.KAKAO_SKILL_SECRET || "").trim(), skill_caller_auth: publicSkillAuthSnapshotV229126(env), user_home: `${publicBase}/my`, kakao_redirect_uri: `${publicBase}/auth/kakao/callback`, privacy_url: `${publicBase}/privacy`, terms_url: `${publicBase}/terms`, group_chatbot_routes: ["/group-chatbot-launch", "/openbuilder-start-blocks", "/group-chatbot-scale", "/personal-url-audit", "/kakao-command-system"], forbidden_public_patterns: ["personal handle", "private workers.dev URL", "direct user email in public copy"], skill_ip_guard: "high_ceiling_only; botUserKey guard handles normal traffic", chat_first: true, quick_replies: "direct_guided_flows_only; group_converted_to_typed_choices" });
      }

      if ((url.pathname === "/release-candidate" || url.pathname === "/rc-check" || url.pathname === "/release-candidate-check") && request.method === "GET") {
        return await handleReleaseCandidateCheckPage(request, env, url);
      }

      if ((url.pathname === "/household-create-join" || url.pathname === "/household-start" || url.pathname === "/invite-code-guide" || url.pathname === "/join-household-guide") && request.method === "GET") {
        return await handleHouseholdCreateJoinGuidePage(request, env, url);
      }

      if ((url.pathname === "/meeting-households" || url.pathname === "/travel-households" || url.pathname === "/household-templates") && request.method === "GET") {
        return await handleMeetingHouseholdTemplatePage(request, env, url);
      }

      if (url.pathname === "/my/settlement/refund-preview" && ["GET","POST"].includes(request.method)) {
        return await handleSettlementRefundPreview(request,env,url);
      }
      if ((url.pathname === "/settlement-summary" || url.pathname === "/split-summary" || url.pathname === "/meeting-settlement") && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => handleSettlementSummaryPage(request, env, url), "모임 정산 요약");
      }

      // V22.9.157 총무 정산: 운영자가 켠 가계부만 열린다(꺼짐 = 지금 정산 화면으로). 기본값 저장은 소유자·관리자(features/treasurer-settlement-v229157.js).
      if (url.pathname === "/settlement-summary/treasurer" && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => handleTreasurerSettlementPageV229157(request, env, url), "총무 정산");
      }
      if (url.pathname === "/my/settlement/treasurer-defaults" && request.method === "POST") {
        return await handleTreasurerDefaultsPostV229157(request, env);
      }
      // V22.9.158 총무 정산 완료·취소·지우기: 소유자·관리자만, 잠금 안에서 스위치를 다시 읽는다(꺼짐 = 쓰지 않고 지금 정산 화면으로).
      if (url.pathname === "/my/settlement/treasurer-complete" && request.method === "POST") {
        return await handleTreasurerCompletePostV229158(request, env);
      }
      if (url.pathname === "/my/settlement/treasurer-history" && request.method === "POST") {
        return await handleTreasurerHistoryPostV229158(request, env);
      }

      if (url.pathname === "/my/settlement/save" && request.method === "POST") {
        // V22.9.79 D-5: 환불 연결 플래그가 켜지면 연결한 환불을 뺀 정산을 완료 이력에 남긴다(꺼지면 예전 처리 그대로).
        if (refundLinksEnabled(env)) return await handleSettlementHistorySaveV22979(request, env);
        return await handleSettlementHistorySave(request, env);
      }
      // V22.9.79 D-5·M-7: 환불 연결 고르기·걸기·풀기·수입으로 두기. 플래그가 꺼져 있으면 예전처럼 없는 주소다.
      if (url.pathname === "/my/settlement/refund-link" && request.method === "GET" && refundLinksEnabled(env)) {
        return safeHtmlRoute(request, url, async () => handleRefundLinkPicker(request, env, url), "환불 연결");
      }
      if (url.pathname === "/my/settlement/refund-link" && request.method === "POST" && refundLinksEnabled(env)) {
        return await handleRefundLinkPost(request, env);
      }
      if (url.pathname === "/my/settlement/refund-unlink" && request.method === "POST" && refundLinksEnabled(env)) {
        return await handleRefundUnlinkPost(request, env);
      }
      if (url.pathname === "/my/settlement/refund-keep" && request.method === "POST" && refundLinksEnabled(env)) {
        return await handleRefundKeepPost(request, env);
      }

      if ((url.pathname === "/meeting-archive" || url.pathname === "/household-archive-guide") && request.method === "GET") {
        return await handleMeetingArchiveGuidePage(request, env, url);
      }

      if ((url.pathname === "/budget-alerts" || url.pathname === "/today-budget" || url.pathname === "/monthly-forecast" || url.pathname === "/fixed-preview") && request.method === "GET") {
        return safeHtmlRoute(request, url, async () => handleBudgetAlertPolishPage(request, env, url), "예산 알림 센터");
      }

      if ((url.pathname === "/budget-alert-guide" || url.pathname === "/budget-polish-guide") && request.method === "GET") {
        return await handleBudgetAlertGuidePage(request, env, url);
      }

      if ((url.pathname === "/ops-dashboard" || url.pathname === "/ops-events" || url.pathname === "/ops-health") && request.method === "GET") {
        return await handleOpsDashboardPage(request, env, url);
      }

      if (url.pathname === "/ops-monitor" || url.pathname.startsWith("/ops-monitor/")) {
        return await handleComprehensiveMonitor(request, env, url);
      }

      if (url.pathname === "/ops-snapshot.json" && request.method === "GET") {
        return await handleOpsSnapshotJson(request, env, url);
      }

      if ((url.pathname === "/ops-duplicates" || url.pathname === "/duplicate-safety") && request.method === "GET") {
        return await handleDuplicateSafetyPage(request, env, url);
      }

      if ((url.pathname === "/ops-traffic" || url.pathname === "/traffic-ops") && request.method === "GET") {
        return await handleTrafficOpsPage(request, env, url);
      }

      if ((url.pathname === "/skill-ops" || url.pathname === "/ops-skill") && request.method === "GET") {
        return await handleSkillOpsPage(request, env, url);
      }

      if (url.pathname === "/settings" && request.method === "GET") {
        if (!(await verifyAdminSession(request, env))) {
          const userId = await verifyUserSession(request, env);
          if (userId) {
            const returnTo = safeUserReturnPath(url.searchParams.get("return_to") || "/my/households", "/my/households");
            return redirectResponse(`/my/backup-login?return_to=${encodeURIComponent(returnTo)}`);
          }
        }
        return await handleSettingsPage(request, env, url);
      }

      if (url.pathname === "/share/meme" && request.method === "GET") {
        return await handlePublicMemeSharePage(request, env, url);
      }

      if (url.pathname === "/share/meme/like" && request.method === "POST") {
        return await handlePublicMemeLike(request, env);
      }

      if (url.pathname === "/share/meme/share" && request.method === "POST") {
        return await handlePublicMemeShareCount(request, env);
      }

      if (url.pathname === "/share/meme-image" && request.method === "GET") {
        return await handlePublicMemeImage(request, env, url);
      }

      if (url.pathname === "/meme" && request.method === "GET") {
        return await handleMemeSharePage(request, env, url);
      }

      if (url.pathname === "/meme-image" && request.method === "GET") {
        return await handleMemeImage(request, env, url);
      }

      if (url.pathname === "/meme-lab" && request.method === "GET") {
        return await handleMemeLabPage(request, env, url);
      }

      if (url.pathname === "/meme-archive" && request.method === "GET") {
        return await handleMemeArchivePage(request, env, url);
      }

      if (url.pathname === "/meme-rank" && request.method === "GET") {
        return await handleMemeRankPage(request, env, url);
      }

      if (url.pathname === "/meme-stats" && request.method === "GET") {
        return await handleMemePublicStatsPage(request, env, url);
      }

      if (url.pathname === "/admin/meme/react" && request.method === "POST") {
        return await handleMemeReact(request, env);
      }

      if (url.pathname === "/admin/meme/save" && request.method === "POST") {
        return await handleMemeSave(request, env);
      }

      if (url.pathname === "/admin/meme/delete" && request.method === "POST") {
        return await handleMemeDelete(request, env);
      }

      if (url.pathname === "/admin/settings/password" && request.method === "POST") {
        return await handleSettingsPasswordUpdate(request, env);
      }

      if (url.pathname === "/skill" && request.method === "GET") {
        return htmlResponse(renderSkillGetHealthHtml(env, url));
      }

      if (url.pathname === "/kakao-skill-test-payload.json" && request.method === "GET") {
        if (!(await kakaoQaRequestAllowed(request, env))) return jsonResponse({ ok: false, error: "not_found", reason: "not_found", message: "요청한 내용을 찾지 못했습니다." }, 404);
        return jsonResponse(buildKakaoSkillTestPayload(url.searchParams.get("q") || "메뉴"));
      }

      if (url.pathname === "/skill" && request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: { ...CORS_HEADERS, "access-control-max-age": "86400" } });
      }

      if (url.pathname === "/skill" && request.method === "POST") {
        return await handleKakaoSkillStable(request, env, ctx);
      }

      if (url.pathname === "/u/api/tx/search" && request.method === "GET") {
        return await handleUserTxSearch(request, env, url);
      }

      if (url.pathname === "/u/api/tx/presence" && request.method === "GET") {
        return await handleUserTransactionPresence(request, env, url);
      }

      if (url.pathname === "/u/api/input-classification" && request.method === "POST") {
        return await handleUserQuickInputClassification(request, env);
      }

      if (url.pathname === "/u/api/recent-transactions" && request.method === "GET") {
        return await handleUserRecentTransactions(request, env, url);
      }

      if (url.pathname === "/u/api/day-transactions" && request.method === "GET") {
        return await handleUserDayTransactions(request, env, url);
      }

      if (url.pathname === "/u/api/notifications" && request.method === "GET") {
        return await handleUserNotifications(request, env, url);
      }

      if (url.pathname === "/u/api/favorites" && (request.method === "GET" || request.method === "POST")) {
        return await handleUserFavorites(request, env, url);
      }

      if (url.pathname === "/u/api/goals" && (request.method === "GET" || request.method === "POST")) {
        return await handleUserGoals(request, env, url);
      }

      if (url.pathname.startsWith("/api/")) {
        return await handleApi(request, env, url);
      }

      // V22.9.93 Q-5: 브라우저 주소창에 원시 JSON 이 보이지 않게 한다. API·스크립트 요청은 그대로 JSON 이다.
      if (request.method === "GET" && !url.pathname.startsWith("/u/api/") && String(request.headers.get("accept") || "").includes("text/html")) {
        return pageNotFoundResponse();
      }
      return jsonResponse({ ok: false, error: "not_found", reason: "not_found", message: "요청한 내용을 찾지 못했습니다." }, 404);
    } catch (err) {
      if (err?.httpStatus === 400 || err?.httpStatus === 413) return jsonResponse({ ok: false, error: err.httpStatus === 413 ? "body_too_large" : "invalid_body", message: "입력 내용을 확인해 주세요." }, err.httpStatus);
      // V22.9.154 Codex 처음 검토 P1: 관리자가 주소로 고른 가계부를 id 로 읽지 못했다(withRequestedAdminHouseholdsV229154). 첫 가계부로 넘어가지 않고
      // 잠시 뒤 다시 하라는 503 으로 답한다(화면 GET 은 안전모드 화면, 그 밖은 JSON).
      if (err?.code === "admin_household_read_failed") {
        let readFailUrl = null;
        try { readFailUrl = new URL(request.url); } catch (_urlErr) {}
        rememberOpsEvent({ kind: "admin_household_read_failed", severity: "warn", path: readFailUrl?.pathname || "", method: request.method || "GET", detail: safeError(err?.cause || err) });
        if (readFailUrl && request.method === "GET" && !isJsonApiPath(readFailUrl.pathname)) return htmlResponse(renderEmergencyErrorHtml(readFailUrl, err, "가계부를 읽지 못했어요"), 503);
        return jsonResponse({ ok: false, error: "household_read_failed", reason: "household_read_failed", message: "가계부를 읽지 못했어요. 잠시 뒤 다시 시도해 주세요." }, 503);
      }
      let failedRequestUrl = null;
      try { failedRequestUrl = new URL(request.url); } catch (_urlErr) {}
      logWorkerError({ event: "unhandled_request_error", path: failedRequestUrl?.pathname || "", method: request.method || "GET", error: err });
      try {
        const failUrlForOps = new URL(request.url);
        rememberOpsEvent({ kind: "server_error", severity: "error", path: failUrlForOps.pathname, method: request.method || "GET", detail: safeError(err) });
      } catch (opsErr) {}
      try {
        const failUrl = new URL(request.url);
        if (failUrl.pathname === "/skill") {
          return kakaoText(kakaoSkillSafeFallbackText(failUrl.origin));
        }
      } catch (fallbackErr) {}
      try {
        const failUrl = new URL(request.url);
        // V22.9.26: JSON 을 돌려주는 경로(/api, /u/api, *.json)는 GET 이라도 HTML 안전모드가
        // 아니라 JSON 오류로 답한다. 화면 안의 fetch() 가 JSON 으로 파싱하는 경로다.
        if (request.method === "GET" && !isJsonApiPath(failUrl.pathname)) {
          return htmlResponse(renderEmergencyErrorHtml(failUrl, err), 500);
        }
        // V22.9.26: 브라우저 폼 제출(POST)이 실패하면 JSON 본문이 아니라 같은 안전모드
        // 화면을 보여 준다. "다시 시도"는 제출한 화면(같은 출처 referer)으로 돌아간다.
        if (browserFormRequestFailed(request, failUrl)) {
          return htmlResponse(renderEmergencyErrorHtml(emergencyReturnUrl(request, failUrl), err, "요청을 완료하지 못했어요"), 500);
        }
      } catch (htmlFallbackErr) {}
      if (isUncertainStorageWrite(err)) return jsonResponse({ ok: false, error: "db_write_unknown", reason: "db_write_unknown", uncertain: true, message: formatMessage("db_write_unknown") }, 503);
      return jsonResponse({ ok: false, error: "server_error", message: "요청을 처리하지 못했습니다. 기존 데이터는 변경되지 않았으니 잠시 후 다시 시도해 주세요." }, 500);
    }
  },
  async scheduled(controller, env, ctx) {
    scrubPrototypePollution("scheduled:start");
    // V22.9.78 N-18: 실행 요약 기록(읽기·저장 SCHEDULED_RUN_LOG_CALLS 회) 몫을 남겨 두고 세 단계를 돈다. 기록은 마지막에 50회 한도로 쓴다.
    // V22.9.95 R-12: 감사 기록 정리 몫(AUDIT_RETENTION_CALLS_V22995)도 처음부터 떼어 두었다가 정리 단계에서 푼다(리포트 단계가 다 쓰지 않게).
    // V22.9.119 O-3: 한 실행 예산은 CRON_DB_CALL_BUDGET(없거나 범위 밖이면 50 = 지금 그대로). 떼어 두는 몫·푸는 순서는 같다.
    const cronBudget = dbCallBudgetV229119(env?.CRON_DB_CALL_BUDGET, "CRON_DB_CALL_BUDGET");
    env = { ...env, __AB_DB_BUDGET: { used: 0, limit: cronBudget - SCHEDULED_RUN_LOG_CALLS - AUDIT_RETENTION_CALLS_V22995 }, ...dbCallBudgetBaseV229119(cronBudget) };
    ctx.waitUntil((async () => {
      // V22.9.26: 세 단계를 각각 격리한다. 예전에는 정기지출 단계(가계부 목록 조회)가 던지면
      // 자동 리포트와 NLU 보존 정리가 통째로 건너뛰었다. 오류는 모두 실행한 뒤 다시 던진다.
      // V22.9.119 O-3 후속 2(재검토 P3): 이 실행이 쓴 DB 호출 상한을 실행 기록에 남긴다(db_budget) — 변수를 넣은 다음 날 기록에서 값이 먹었는지 본다.
      const run = { started_at: new Date(qaFixedNowMs()).toISOString(), db_budget: cronBudget, errors: [] };
      let firstError = null;
      try {
        const recurringResult = await runRecurringAutoApply(env);
        run.recurring = recurringResult;
        if (!recurringResult.ok) { if (recurringResult.failed > 0) { firstError = firstError || new Error("scheduled_recurring_failed"); run.errors.push("recurring:failed"); } rememberOpsEvent({ kind: "scheduled_partial", severity: "warn", path: "/cron/recurring/apply", method: "SCHEDULED", detail: `recurring failed=${recurringResult.failed};partial=${!!recurringResult.partial}` }); }
      } catch (err) {
        firstError = firstError || err;
        run.recurring = { error: scheduledRunErrorCode(err) };
        run.errors.push(`recurring:${scheduledRunErrorCode(err)}`);
        rememberOpsEvent({ kind: "scheduled_error", severity: "error", path: "/cron/recurring/apply", method: "SCHEDULED", detail: safeError(err) });
      }
      // V22.9.183 매달 같은 예산: 남는 몫을 다 쓰는 자동 리포트보다 먼저 돈다(뒤에 두면 큰 규모에서 차례가 오지 않는다). 뒤 단계의 몫은 단계가 스스로 남긴다. 읽을 수 없는 매달 값(failed)은
      // 다음 날에도 그대로라 실행 전체를 오류로 올리지 않고 일부 처리(partial)로 남긴다. 저장소 오류로 던진 것은 다른 단계와 같다.
      try {
        const budgetResult = await runMonthlyBudgetFillV229183(env);
        run.budgets = budgetResult;
        if (!budgetResult.ok) { if (budgetResult.failed > 0) run.errors.push("budgets:failed"); rememberOpsEvent({ kind: "scheduled_partial", severity: "warn", path: "/cron/budgets/fill", method: "SCHEDULED", detail: `budgets failed=${budgetResult.failed};left=${!!budgetResult.left}` }); }
      } catch (err) {
        firstError = firstError || err;
        run.budgets = { error: scheduledRunErrorCode(err) };
        run.errors.push(`budgets:${scheduledRunErrorCode(err)}`);
        rememberOpsEvent({ kind: "scheduled_error", severity: "error", path: "/cron/budgets/fill", method: "SCHEDULED", detail: safeError(err) });
      }
      try {
        const reportResult = await runAutomaticReports(env);
        run.reports = reportResult;
        if (!reportResult.ok) { if (reportResult.failed > 0) { firstError = firstError || new Error("scheduled_reports_failed"); run.errors.push("reports:failed"); } rememberOpsEvent({ kind: "scheduled_partial", severity: "warn", path: "/cron/reports/generate", method: "SCHEDULED", detail: `reports failed=${reportResult.failed};partial=${!!reportResult.partial}` }); }
      } catch (err) {
        firstError = firstError || err;
        run.reports = { error: scheduledRunErrorCode(err) };
        run.errors.push(`reports:${scheduledRunErrorCode(err)}`);
        rememberOpsEvent({ kind: "scheduled_error", severity: "error", path: "/cron/reports/generate", method: "SCHEDULED", detail: safeError(err) });
      }
      try { run.cleanup = await cleanupNluOpsRetention(env); } catch (nluErr) {
        run.cleanup = { error: scheduledRunErrorCode(nluErr) };
        run.errors.push(`cleanup:${scheduledRunErrorCode(nluErr)}`);
        rememberOpsEvent({ kind: "nlu_retention_error", severity: "warn", path: "/cron/nlu-retention", method: "SCHEDULED", detail: safeError(nluErr) });
      }
      // V22.9.95 R-12: 같은 정리 단계에서 오래된 거래 변경 감사 기록을 지운다. 떼어 둔 몫을 풀고 부른다. 던지지 않고, 실패는 정리 오류(partial)다.
      env.__AB_DB_BUDGET.limit = cronBudget - SCHEDULED_RUN_LOG_CALLS;
      const auditCleanup = await cleanupTransactionAuditRetentionV22995(env);
      run.cleanup = mergeScheduledCleanupV22995(run.cleanup, auditCleanup);
      if (auditCleanup.error) run.errors.push(`cleanup:${auditCleanup.error}`);
      await cleanupKakaoEditRowsV229185(env); // V22.9.185 L1: 기한이 지난 카카오 되살리기 자료·수정 창(떼어 둔 몫이 남을 때만, 던지지 않는다)
      rememberOpsEvent({ kind: "scheduled", severity: "info", path: "/cron/recurring/apply", method: "SCHEDULED", detail: firstError ? "recurring auto apply + free reports + nlu retention completed with errors" : "recurring auto apply + free reports + nlu retention completed" });
      // N-18: 아래에서 던질 실행은 error, 단계 하나라도 덜 끝났거나 정리가 실패하면 partial. 기록 저장은 실패해도 던지지 않는다.
      run.status = firstError ? "error" : (run.recurring?.ok === false || run.budgets?.ok === false || run.reports?.ok === false || run.cleanup?.error) ? "partial" : "ok";
      env.__AB_DB_BUDGET.limit = cronBudget;
      await recordScheduledRun(env, run);
      // V22.9.37(관제): 가계부 5개·구독 2개 단위의 부분 처리(partial)는 정상 동작이라 던지지 않는다(매일 "실패"로 보이던 소음).
      // 내부에서 잡아 failed 로 집계한 저장소 오류와 실제 예외는 Workers Logs 에 남기고 다시 던진다.
      if (firstError) { logWorkerError({ event: "scheduled_failed", path: "/cron", method: "SCHEDULED", error: firstError }); throw firstError; }
    })());
  },
};

export default ACCOUNTBOOK_WORKER;
