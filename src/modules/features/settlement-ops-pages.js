// @build:imports-start
import {
  boundedRuntimeNumber, buildOpsSnapshot, getSkillOpsSnapshot, getTrafficOpsSnapshot,
  rememberOpsEvent,
} from "../runtime/ops-telemetry.js";
import { APP_VERSION, SETTLEMENT_COPY_SIGNATURE_V229192, appName } from "../public/site-config.js";
import { safeError, withHouseholdSettingsRmw } from "../runtime/leases.js";
import { htmlResponse, redirectPublicAwayFromAdmin, redirectResponse } from "../runtime/http.js";
import { sha256Hex, verifyAdminSession } from "../auth/crypto-admin-session.js";
import { fetchReservePlans } from "../settings/reserve-plans.js";
import {
  attachSpenderNames, fetchAdminRows, fetchFormerSpenderMembers, fetchHouseholdMembers,
  householdPersonLabels, memberNameMap,
} from "../data/households-members-rows.js";
import { safeArray } from "../admin/backup-compare.js";
import { maskKey, userHouseholdRoleLabel } from "../admin/ops-diagnostics-pages.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import { renderDuplicateSafetyHtml } from "../admin/meme-content-pages.js";
import {
  budgetAlertKakaoHint, buildBudgetAlertPolishModel, renderBudgetAlertRows,
  renderBudgetAlertStatusPill, renderPendingRecurringList,
} from "./budget-alerts-annual-goals.js";
import {
  handleSettlementRefundPreview, validateSettlementRefundLinks,
} from "./settlement-refund-preview.js";
import {
  refundDeductionNote, refundLinkMessage, refundLinksEnabled,
} from "../domain/refund-links.js";
import {
  loadRefundDeductions, loadRefundLinkMonthState, refundSettlementSpenderRows,
  settlementMonthCompleted, settlementRefundDigest, settlementRefundPageParts,
} from "./settlement-refund-links.js";
import {
  treasurerEntryCardV229157, treasurerHistoryItemV229158, treasurerSettlementHistoryRowV229158,
  treasurerSettlementSettingsV229157,
} from "./treasurer-settlement-v229157.js";
import {
  readBulkUndoTextV229173, readSettledMarksV229173, settledCountTextV229173, settledListPathV229173,
  settledMarksFromValuesV229173, settledMarksKeysV229173, settledRefundStateV229173,
  splitSettledRowsV229173, writeSettledMarksV229173,
} from "./settled-marks-v229173.js";
import { verifyUserSession } from "../auth/user-session.js";
import { fetchUserById, fetchUserHouseholds } from "../data/users-household-create.js";
import { auditRetentionDaysV22995, readScheduledRunLog } from "../cron/recurring-auto-apply.js";
import { parseJsonArraySettingStrict, parseJsonSetting } from "../my/reports-premium.js";
import {
  canManageMyHousehold, canReadMyHousehold, getMySelectedHousehold, householdChoiceLabelV229118,
  myAccessStatusResponse,
} from "../my/access-control.js";
import {
  fetchBudgets, fetchObservationMonthRows, fetchRecurringStrict,
} from "../domain/budgets.js";
import { spendingOutlookBreakdown } from "../domain/spending-outlook.js";
import { ACCOUNTBOOK_THEME_JS_ASSET_PATH } from "../assets/asset-registry.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { supabase } from "../data/supabase-client.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { escapeHtml, nextMonthStart, numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

async function handleBudgetAlertPolishPage(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const user = await fetchUserById(env, userId);
  const access = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
  if (access.restricted) return myAccessStatusResponse({ env, user, household: access.restricted, role: access.restricted.role, month });
  const households = access.households;
  const selected = access.selected;
  if (!selected) return redirectResponse("/my");
  const selectedHousehold = selected;
  const members = await fetchHouseholdMembers(env, selectedHousehold.id);
  const rows = attachSpenderNames(await fetchObservationMonthRows(env, selectedHousehold.id, month), members);
  const budgets = await fetchBudgets(env, selectedHousehold.id, month, { strict: true });
  // V22.9.79 V76 W-7: 월말 예상에 남은 정기지출 납부를 넣으려고 정기지출 항목을 규칙과 같은 단계에서 함께 읽는다(직렬 깊이 그대로).
  // 못 읽으면 null — 그 몫을 빼고 계산했다고 화면에 적는다.
  // V22.9.80 V76 M-7: 연결한 환불 차감도 같은 단계에서 읽는다(플래그가 꺼져 있으면 요청 없음).
  const [recurring, plans, refund] = await Promise.all([
    fetchRecurringStrict(env, selectedHousehold.id).catch(() => null),
    fetchReservePlans(env, selectedHousehold.id, { strict: true }).catch(() => null),
    loadRefundDeductions(env, { householdId: selectedHousehold.id, start: `${month}-01`, end: nextMonthStart(month) }),
  ]);
  // V22.9.126 FC-21: 위에서 읽은 참여자 목록을 넘겨 지출자 자격이 없는 규칙을 대기에서 뺀다(DB 호출은 늘지 않는다).
  const model = buildBudgetAlertPolishModel({ month, selectedHousehold, rows, budgets, recurring, plans, refundDeductions: refund.entries || [], members });
  return htmlResponse(renderBudgetAlertPolishHtml({ env, month, households, selectedHousehold, model, refundNote: refundDeductionNote(model.budget.refund, { failed: refund.failed }) }));
}

function renderBudgetAlertPolishHtml({ env, month, households, selectedHousehold, model, refundNote = "" }) {
  const title = escapeHtml(appName(env));
  const opts = safeArray(households).map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, safeArray(households)) || h.name || "가계부")}"${String(h.id) === String(selectedHousehold?.id) ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, safeArray(households)) || h.name || "가계부")}</option>`).join("");
  const appHref = `/app?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(selectedHousehold.id)}`;
  const budgetHref = `/budgets?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(selectedHousehold.id)}`;
  const recurringHref = `/reserve-plans?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(selectedHousehold.id)}`;
  const forecastLabel = model.forecastDiff == null ? (model.observation.status === "before" ? "관측 전 · 월말 예상 보류" : model.forecastExpense == null ? "확인 불가 · 월말 예상 보류" : "예산 설정 후 계산") : model.forecastDiff > 0 ? `예산보다 ${numberWithCommas(model.forecastDiff)}원 초과 예상` : model.totalBudget ? `예산보다 ${numberWithCommas(Math.abs(model.forecastDiff))}원 여유 예상` : "예산 설정 후 계산";
  // V22.9.79 V76 W-7: 예전 ‘관측 속도 예상’과 ‘대기 목록을 더한 가정값’ 두 줄은 월말 예상 하나로 합쳤다. 대신 그 내역을 한 줄로 적는다.
  const outlookBreakdown = spendingOutlookBreakdown(model.outlook);
  const observationMoney = amount => amount == null ? (model.observation.status === "before" ? "관측 전" : "확인 불가") : numberWithCommas(amount) + "원";
  const allowanceText = !model.sameMonth ? (model.pastMonth ? "종료된 달" : "관측 전") : !model.totalBudget ? "설정 필요" : observationMoney(model.dailyAllowance);
  const topWarn = [...model.dangerCategories, ...model.warningCategories].slice(0, 5).map((x) => `<span>${escapeHtml(x.category)} ${numberWithCommas(x.rate)}%</span>`).join("") || `<span>주의 분류 없음</span>`;
  // V22.9.79 F-4: 조회 줄(가계부 select·월·조회)이 모바일에서 1fr 한 열이라 긴 가계부 이름이 든 select 가 줄지 못해 줄 전체가 360px 밖(R=637)으로 나갔다.
  // 한 열을 minmax(0,1fr)로 두고 입력칸에 min-width:0 을 준다(연간·목표 화면에 V22.9.37 U11 이 한 것과 같다).
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${title} · 예산 알림</title><style>*,*:before,*:after{box-sizing:border-box}body{margin:0;background:#f7f8fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif;letter-spacing:-.025em}.wrap{max-width:1120px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:26px;padding:20px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#b45309));color:#fff}.hero p{color:#ffedd5;line-height:1.65}.filters{display:grid;grid-template-columns:minmax(0,1fr) 160px 110px;gap:8px;margin-top:12px}.filters select,.filters input,.filters button{min-width:0;width:100%;height:44px;border:1px solid #d1d5db;border-radius:14px;background:#fff;padding:0 12px;font:inherit}.filters button{background:#111827;color:#fff;font-weight:1000}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e8edf4;border-radius:20px;padding:15px}.metric span{display:block;color:#64748b;font-size:12px;font-weight:900}.metric b{display:block;font-size:24px;margin-top:4px}.pill,.state{display:inline-flex;border-radius:999px;padding:6px 10px;font-weight:500;font-size:12px}.pill.ok,.state.ok{background:#dcfce7;color:#166534}.pill.warn,.state.warn{background:#fef3c7;color:#92400e}.pill.bad,.state.bad{background:#fee2e2;color:#991b1b}.pill.setup{background:#eef2ff;color:#3730a3}.notice{border-radius:20px;padding:16px;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;line-height:1.65}.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.chips span{display:inline-flex;border-radius:999px;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;padding:8px 10px;font-size:12px;font-weight:500}.actions{display:flex;flex-wrap:wrap;gap:8px}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border-radius:14px;background:#111827;color:#fff!important;text-decoration:none;font-weight:1000;padding:0 12px}.btn.light{background:#eff6ff;color:#1e3a8a!important}.tableWrap{overflow:auto;border:1px solid #e8edf4;border-radius:18px}table{width:100%;border-collapse:collapse;min-width:760px;background:#fff}td,th{border-bottom:1px solid #e8edf4;padding:10px;text-align:left;font-size:13px;vertical-align:middle}.miniBar{height:9px;background:#eef2f7;border-radius:999px;overflow:hidden;min-width:110px}.miniBar span{display:block;height:100%;border-radius:999px;background:#16a34a}.miniBar span.warn{background:#f59e0b}.miniBar span.bad{background:#ef4444}.recList{display:grid;gap:8px;list-style:none;margin:0;padding:0}.recList li{display:grid;grid-template-columns:1fr auto;gap:6px;border:1px solid #e8edf4;border-radius:16px;padding:12px}.recList span{color:#64748b;font-size:13px}.recList strong{grid-row:1/3;grid-column:2;font-size:18px}.kakaoBox{background:#fefce8;border:1px solid #fde68a;border-radius:18px;padding:14px;color:#713f12;line-height:1.6}.muted{color:#64748b;line-height:1.6}@media(max-width:760px){.wrap{padding:12px}.hero h1{font-size:25px}.filters{grid-template-columns:minmax(0,1fr)}.metric b{font-size:21px}.recList li{grid-template-columns:1fr}.recList strong{grid-row:auto;grid-column:auto}}</style></head><body>${renderUnifiedNav("budget-alerts", { month, householdId: selectedHousehold.id, householdName: householdChoiceLabelV229118(selectedHousehold, safeArray(households)) || selectedHousehold.name, role: String(selectedHousehold.role || "") })}<main class="wrap"><section class="hero"><p>${renderBudgetAlertStatusPill(model.status)}</p><h1>예산 알림 센터</h1><p>${escapeHtml(model.statusMessage)}</p><form class="filters" method="get" action="/budget-alerts"><select name="household_id">${opts}</select><input type="month" name="month" value="${escapeHtml(month)}"/><button type="submit">조회</button></form></section><section class="grid"><div class="metric"><span>오늘 사용 가능</span><b>${escapeHtml(allowanceText)}</b></div><div class="metric"><span>월 전체 등록액</span><b>${numberWithCommas(model.spent)}원</b>${model.budget.uncoveredExpense ? `<small style="display:block;color:#64748b;margin-top:3px">예산 잡은 분류 기준 · 예산 밖 지출 ${numberWithCommas(model.budget.uncoveredExpense)}원 별도</small>` : ""}${refundNote ? `<small style="display:block;color:#64748b;margin-top:3px">${escapeHtml(refundNote)}</small>` : ""}</div><div class="metric"><span>남은 예산</span><b>${model.totalBudget ? numberWithCommas(model.remainingBudget) + "원" : "미설정"}</b></div><div class="metric"><span>${model.pastMonth ? "월 전체 실적" : "월말 예상 지출"}</span><b>${escapeHtml(observationMoney(model.forecastExpense))}</b><small>하루 평균 ${escapeHtml(observationMoney(model.avgDaily))}</small></div><div class="metric"><span>예산 사용률</span><b>${model.totalBudget ? numberWithCommas(model.rate) + "%" : "-"}</b></div><div class="metric"><span>고정지출 대기</span><b>${model.pendingRecurringTotal == null ? "판단 보류" : numberWithCommas(model.pendingRecurringTotal) + "원"}</b>${safeArray(model.spenderCheckRecurring).length ? `<small>지출자 확인 필요 ${numberWithCommas(model.spenderCheckRecurring.length)}건</small>` : ""}</div></section><section class="card"><h2>선택 월 예산 판단</h2><p class="muted">등록액·잔여 예산·분류별 사용액은 미래 날짜 기록을 포함한 월 전체 기준입니다. 월말 예상은 오늘까지 기록에 남은 고정지출·정기지출과 남은 날 예상(오늘까지 변동 지출의 하루 평균 × 남은 날)을 더한 값이며, 앞 날짜로 미리 적은 일반 지출은 더하지 않습니다. 과거 월은 월 전체 실적으로 표시합니다.</p><div class="notice"><b>${escapeHtml(model.statusText)}</b><br/>${model.pastMonth ? "월 전체 실적 · " : ""}${escapeHtml(forecastLabel.replace(/초과 예상/g, model.pastMonth ? "초과" : "초과 예상").replace(/여유 예상/g, model.pastMonth ? "여유" : "여유 예상"))}${outlookBreakdown ? ` · ${escapeHtml(outlookBreakdown)}` : ""}<div class="chips">${topWarn}</div></div></section><section class="card"><h2>분류별 초과/주의</h2><div class="tableWrap abStackWrap"><table class="abStackTable"><thead><tr><th>분류</th><th>예산</th><th>사용</th><th>남음</th><th>게이지</th><th>상태</th></tr></thead><tbody>${renderBudgetAlertRows(model)}</tbody></table></div></section><section class="card"><h2>남은 고정지출·정기지출 확인</h2>${renderPendingRecurringList(model)}</section><section class="card"><h2>카카오 안내 문구</h2><div class="kakaoBox">${escapeHtml(budgetAlertKakaoHint(model))}<br/><br/>추천 발화: <b>남은 예산</b>, <b>예산 현황</b>, <b>정기지출</b></div></section><section class="card"><h2>바로가기</h2><div class="actions"><a class="btn" href="${escapeHtml(appHref)}#quick">기록 입력</a><a class="btn light" href="${escapeHtml(budgetHref)}">예산 설정</a><a class="btn light" href="${escapeHtml(recurringHref)}">정기 수입·지출</a><a class="btn light" href="/budget-alert-guide">알림 기준</a></div></section></main></body></html>`;
}

async function handleBudgetAlertGuidePage(request, env, url) {
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 예산 알림 가이드</title><script src="${ACCOUNTBOOK_THEME_JS_ASSET_PATH}"></script><style>body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:960px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:20px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#b45309));color:#fff}.hero p{color:#ffedd5;line-height:1.65}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}.box{background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:16px}.box p{color:#64748b;line-height:1.6}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border-radius:14px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 14px}code{color:#111827}html[data-ab-resolved-theme="dark"] body{background:#141519;color:#edeff3}html[data-ab-resolved-theme="dark"] .box,html[data-ab-resolved-theme="dark"] .hero{background:#1e2026;border-color:#3b475a;color:#edeff3}html[data-ab-resolved-theme="dark"] .box p{color:#aeb6c8}html[data-ab-resolved-theme="dark"] code{color:#edeff3}</style></head><body><main class="wrap"><section class="hero"><h1>예산 알림 가이드</h1><p>예산 알림은 사용자를 재촉하는 기능이 아니라 오늘 얼마나 써도 되는지 알려주는 생활 안내판입니다.</p><p><a class="btn" href="/budget-alerts">예산 알림 센터</a></p></section><section class="grid"><div class="box"><h2>오늘 사용 가능</h2><p>남은 예산을 남은 날짜로 나눠 계산합니다. 이번 달 예산을 넘기지 않기 위한 하루 기준 금액입니다.</p></div><div class="box"><h2>월말 예상</h2><p>오늘까지 기록에 남은 고정지출·정기지출 납부와 남은 날 예상(오늘까지 변동 지출의 하루 평균 × 남은 날)을 더해 계산합니다. 이미 적힌 고정지출은 하루 평균에 넣지 않습니다.</p></div><div class="box"><h2>고정지출 반영 예정</h2><p>아직 이번 달에 반영되지 않은 고정지출과 납부일이 남은 정기지출을 목록으로 보여 주고 월말 예상에 넣습니다.</p></div><div class="box"><h2>초과/주의 분류</h2><p>분류별 예산 대비 85% 이상이면 주의, 100% 이상이면 초과로 표시합니다.</p></div></section><section class="card"><h2>운영 기준</h2><p>이 화면은 기존 거래 저장 로직과 권한 구조를 바꾸지 않습니다. 로그인 사용자는 자신이 참여한 가계부 범위 안에서만 예산 알림을 볼 수 있습니다.</p></section></main></body></html>`);
}

function settlementRoleAllowed(role = "") {
  return !["blocked"].includes(String(role || "").toLowerCase());
}

// V22.9.76 감사 D-20: 조회 전용(viewer)은 기록할 수 없는데도 정산의 1/N 부담자로 들어가 늘 "보낼 금액"이 생겼다.
// 기본 참여자에서 빼고, 이 달에 실제로 돈이 오간 경우(지출을 냈거나 환급을 받았을 때)에만 정산에 넣는다.
function settlementBaseParticipant(member = {}) {
  const role = String(member?.role || "member").toLowerCase();
  return Boolean(member?.user_id) && settlementRoleAllowed(role) && role !== "pending" && role !== "viewer";
}

function buildSettlementModel(rows = [], members = [], options = {}) {
  const memberMap = memberNameMap(members);
  // V22.9.76 감사 D-20: 나간 사람은 모두 "이전 구성원"으로 같아져 정산 표와 송금 제안에서 누가 누구인지 알 수 없었다.
  // 기록 목록과 같은 조회(fetchFormerSpenderMembers)로 받은 사용자 이름을 쓰고, 이름을 모르면 번호를 붙여 구분한다.
  const formerMap = memberNameMap(safeArray(options.formerMembers));
  const participantIds = new Set();
  for (const m of safeArray(members)) {
    if (settlementBaseParticipant(m)) participantIds.add(m.user_id);
  }
  const paidBy = Object.create(null);
  const expenseRows = [];
  let totalExpense = 0;
  let unknownPaid = 0;
  for (const row of safeArray(rows)) {
    if (row.type === "income") continue;
    const amount = Math.round(Number(row.amount || 0));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const uid = String(row.user_id || "").trim() || "__unknown";
    if (uid === "__unknown") { unknownPaid += amount; continue; }
    totalExpense += amount;
    expenseRows.push({ ...row, amount, user_id: uid });
    paidBy[uid] = (paidBy[uid] || 0) + amount;
    participantIds.add(uid);
  }
  // V22.9.79 D-5: 환불 연결 플래그가 켜지면 표에 저장한 연결(refundNetting, domain/refund-links.js)로 뺀다. 미리보기(refundLinks)는 그대로다.
  const refundAdjustments = options.refundLinks?.length ? validateSettlementRefundLinks(rows, members, options) : (options.refundNetting || null);
  const grossExpense = totalExpense;
  if (refundAdjustments) {
    totalExpense -= refundAdjustments.total;
    for (const [id, amount] of refundAdjustments.received) { paidBy[id] = (paidBy[id] || 0) - amount; participantIds.add(id); }
  }
  const ids = [...participantIds];
  const participantCount = Math.max(1, ids.length || 1);
  const mode = ["equal", "ratio", "headcount", "item"].includes(String(options.mode || "")) ? String(options.mode) : "equal";
  const weights = Object.create(null);
  for (const id of ids) {
    const raw = mode === "equal" || mode === "item" ? 1 : Number(options.weights?.[id] || 1);
    weights[id] = Math.max(0.1, Math.min(1000, Number.isFinite(raw) ? raw : 1));
  }
  const owedBy = Object.fromEntries(ids.map((id) => [id, 0]));
  // V22.9.148 V147:G-2: 몫 칸은 0.1 단위라 0.7 : 0.3 같은 소수 몫이 들어온다. 예전에는 금액에 소수 몫을 실수로 곱해 내림해서
  // 90,000원이 62,999원 / 27,001원(90,000 × 0.7 = 62,999.999…), 0.1 셋에 30,000원이 9,999 / 9,999 / 10,002 가 됐다.
  // 몫을 0.001 단위의 정수로 바꿔(0.7 → 700) BigInt 로 나눈다 — 나누어떨어지면 정확히 그 값이고, 내림과 ‘남는 원은 마지막 사람’ 규칙은 예전과 같다
  // (정수 몫의 결과는 예전과 같다 — 공개 모임 정산 계산기 public/group-settlement-v229147.js 와 같은 값).
  // V22.9.148(Codex 검토): 0.001 단위로 반올림할 때 실수 곱셈의 오차를 걷어 낸다(0.5005 × 1000 = 500.49999999999994 → 500 이던 것을 501).
  // V22.9.148(Codex 2차 검토): 반올림은 몫의 십진 글자로 한 번만 한다. 앞 고침(곱을 소수 여섯째 자리에서 끊은 뒤 반올림)은 두 번 반올림해, 주소로 들어온
  // 0.5004999999 가 501 단위(정답 500)가 됐다. 몫은 바로 위에서 0.1~1000 의 유한한 수로 잘렸으므로(품목별은 1) String() 은 지수 표기 없는 가장 짧은
  // 십진 글자다(0.7 → "0.7" → 700). 넷째 자리가 5 이상이면 올린다(반 올림). 그 꼴이 아닌 값은 오지 않지만, 오면 예전 식(곱해 반올림, 1 단위 이상)이다.
  const allocationUnitsV229148 = (weight) => {
    const value = Number(weight || 1);
    const decimal = /^(\d+)(?:\.(\d+))?$/.exec(String(value));
    if (!decimal) return BigInt(Math.max(1, Math.round(Number.isFinite(value) ? value * 1000 : 1000)));
    const fraction = `${decimal[2] || ""}0000`;
    return BigInt(decimal[1]) * 1000n + BigInt(fraction.slice(0, 3)) + (fraction[3] >= "5" ? 1n : 0n);
  };
  const floorDivV229148 = (numerator, denominator) => {
    const quotient = numerator / denominator;
    return numerator % denominator < 0n ? quotient - 1n : quotient;
  };
  const allocate = (amount, selectedIds, selectedWeights = {}) => {
    const targets = selectedIds.filter((id) => ids.includes(id));
    if (!targets.length) return;
    const units = targets.map((id) => allocationUnitsV229148(selectedWeights[id]));
    const sumUnits = units.reduce((sum, unit) => sum + unit, 0n);
    const total = BigInt(Math.round(Number(amount) || 0));
    let allocated = 0n;
    targets.forEach((id, index) => {
      const value = index === targets.length - 1 ? total - allocated : floorDivV229148(total * units[index], sumUnits);
      owedBy[id] = (owedBy[id] || 0) + Number(value);
      allocated += value;
    });
  };
  if (mode === "item") {
    for (const row of expenseRows) {
      const selected = safeArray(options.itemParticipants?.[row.id]).map(String).filter((id) => ids.includes(id));
      allocate(row.amount - (refundAdjustments?.byExpense.get(String(row.id)) || 0), selected.length ? selected : ids, Object.fromEntries(ids.map((id) => [id, 1])));
    }
    // 원래 지출이 이 달 정산 행에 없으면(지난달 지출의 환불) 그 몫을 모든 참여자에게 똑같이 나눠 뺀다.
    if (options.refundNetting && !options.refundLinks?.length) {
      const itemIds = new Set(expenseRows.map((row) => String(row.id)));
      for (const [expenseId, amount] of options.refundNetting.byExpense) if (!itemIds.has(expenseId)) allocate(-amount, ids, Object.fromEntries(ids.map((id) => [id, 1])));
    }
  } else {
    allocate(totalExpense, ids, weights);
  }
  const share = Math.round(totalExpense / participantCount);
  const departedIds = ids.filter((id) => !memberMap[id]);
  const departedName = (id) => formerMap[id] ? `${formerMap[id]}(나간 구성원)` : departedIds.length > 1 ? `이전 구성원 ${departedIds.indexOf(id) + 1}` : "이전 구성원";
  // V22.9.152 재검토: 지금 구성원의 이름(원래 닉네임 포함)이 나간 사람의 ‘이름(나간 구성원)’ 과 같으면 송금 줄 양쪽이 같은 이름으로 보였다 —
  // 카카오 요약(householdPersonLabels, 같은 규칙)처럼 끝에 한 번 더 겹치지 않게 맞춘다. 겹치지 않으면 이름은 예전과 같다(입력칸도 이 이름을 쓴다).
  const finalNames = householdPersonLabels(members, options.formerMembers, ids);
  const people = ids.map((id) => {
    const paid = Math.round(paidBy[id] || 0);
    const personShare = Math.round(owedBy[id] || 0);
    const balance = paid - personShare;
    return { user_id: id, name: finalNames.get(id) || memberMap[id] || departedName(id), paid, share: personShare, balance, weight: weights[id] || 1 };
  }).sort((a, b) => b.paid - a.paid);
  const creditors = people.filter((p) => p.balance > 0).map((p) => ({ ...p, remain: p.balance })).sort((a,b)=>b.remain-a.remain);
  const debtors = people.filter((p) => p.balance < 0).map((p) => ({ ...p, remain: -p.balance })).sort((a,b)=>b.remain-a.remain);
  const transfers = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].remain, creditors[j].remain);
    if (amount > 0) transfers.push({ from: debtors[i].name, to: creditors[j].name, amount: Math.round(amount) });
    debtors[i].remain -= amount;
    creditors[j].remain -= amount;
    if (debtors[i].remain <= 0) i++;
    if (creditors[j].remain <= 0) j++;
  }
  return { ...(refundAdjustments ? {grossExpense,refundTotal:refundAdjustments.total} : {}), mode, totalExpense, participantCount, share, people, transfers, unknownPaid, itemCount: expenseRows.length };
}

function renderTemplateCreateForm(title, description, suggestedName, emoji, templateKey = "") {
  const href = `/my/households?template=${encodeURIComponent(templateKey)}&suggested_name=${encodeURIComponent(suggestedName)}#create`;
  // V22.9.118 U-14: 다음 화면(/my/households#create)은 가계부 이름과 내 이름만 묻고 비밀번호는 묻지 않는다 — 위 설명(‘이름만 확인한 뒤 생성’)과 같은 말로.
  return `<article class="tmpl"><div class="emoji">${escapeHtml(emoji)}</div><b>${escapeHtml(title)}</b><p>${escapeHtml(description)}</p><small>추천 이름: ${escapeHtml(suggestedName)}</small><a class="templateStart" href="${escapeHtml(href)}">이름 확인 후 만들기</a></article>`;
}

async function handleReleaseCandidateCheckPage(request, env, url) {
  const blocked = await redirectPublicAwayFromAdmin(request, env, "/my");
  if (blocked) return blocked;
  const checks = [
    ["사업자 정보 하단 푸터", true, "도담 네트워크 / 729-24-02288 / 경기도 평택시 신촌3로 12"],
    ["/my 첫 진입", true, "로그인 또는 기존 세션 기준 사용자 홈 진입"],
    ["/app 모바일 입력", true, "V19.5.6 이후 상단 헤더 안정화 유지"],
    ["/my/households 실제 경로", true, "가계부 전환·새 가계부 만들기·초대코드 참여 화면"],
    ["/households 사용자 관리", true, "참여자 관리 화면에도 생성/참여 폼 보강"],
    ["권한 범위", true, "owner/admin/member/viewer/pending/blocked 구조 유지"],
    ["중복/트래픽 방어", true, "V20.2 중복 저장·반복 발화 방어 유지"],
    ["예산 알림", true, "오늘 예산·월말 예상·정기지출 예정 안내 유지"],
    ["카카오 단톡방/OpenBuilder", true, "V20.5 안내/점검 경로 유지"],
    ["베타 UX 가이드", true, "V20.6 사용자 폴리시 가이드 유지"],
  ];
  const rows = checks.map(([name, ok, detail]) => `<tr><td>${escapeHtml(name)}</td><td><span class="${ok ? "okb" : "badb"}">${ok ? "준비" : "확인"}</span></td><td>${escapeHtml(detail)}</td></tr>`).join("");
  const links = [["사용자 홈","/my"],["모바일 앱","/app"],["가계부 전환·추가","/my/households"],["생성·참여 가이드","/household-create-join"],["참여자 관리","/households"],["심사 준비","/review-ready"],["베타 체크","/beta-checklist"],["운영 대시보드","/ops-dashboard"],["중복 방어","/ops-duplicates"],["카카오 발화","/openbuilder-final"]].map(([a,b]) => `<a class="link" href="${escapeHtml(b)}"><b>${escapeHtml(a)}</b><span>${escapeHtml(b)}</span></a>`).join("");
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 릴리스 후보 점검</title><style>body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1100px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:20px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#1d4ed8));color:#fff}.hero p{color:#dbeafe;line-height:1.6}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}.link{display:block;text-decoration:none;color:#111827;background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:14px}.link span{display:block;color:#64748b;margin-top:5px;font-size:12px}.tableWrap{overflow:auto}table{width:100%;border-collapse:collapse;min-width:720px}td,th{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left}.okb,.badb{display:inline-flex;border-radius:999px;padding:5px 9px;font-size:12px;font-weight:1000}.okb{background:#dcfce7;color:#166534}.badb{background:#fee2e2;color:#991b1b}.note{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:16px;padding:12px;line-height:1.55}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 12px;margin:3px}@media(max-width:760px){.wrap{padding:12px}.hero h1{font-size:24px}}</style></head><body>${renderUnifiedNav("operation-center", { showOps: true })}<main class="wrap"><section class="hero"><h1>릴리스 후보 점검</h1><p>${escapeHtml(APP_VERSION)} 기준으로 심사·베타·운영·가계부 생성/참여 흐름을 최종 확인합니다.</p><p><a class="btn" href="/operation-center">운영센터</a><a class="btn" href="/deployment-check">배포점검</a></p></section><section class="card"><h2>최종 확인 항목</h2><div class="tableWrap"><table><tbody>${rows}</tbody></table></div></section><section class="card"><h2>핵심 경로 바로가기</h2><div class="grid">${links}</div></section><section class="card"><h2>이번 후보판 기준</h2><div class="note">이번 단계는 핵심 저장 로직과 Supabase 구조를 변경하지 않고, 실제 누락되었던 /my/households 진입 경로와 가계부 생성·초대코드 참여 화면을 명확히 노출하는 것을 포함합니다.</div></section></main></body></html>`);
}

async function handleHouseholdCreateJoinGuidePage(request, env, url) {
  const userId = await verifyUserSession(request, env);
  const households = userId ? await fetchUserHouseholds(env, userId) : [];
  const rows = households.map((h) => {
    const readable = canReadMyHousehold(h.role);
    const invite = canManageMyHousehold(h.role) && h.invite_code ? `가계부 참여 ${h.invite_code}` : h.role === "pending" ? "승인 대기" : h.role === "blocked" ? "이용 제한" : "관리자만 확인";
    const action = readable ? `<a href="/app?household_id=${encodeURIComponent(h.id)}">열기</a>` : `<a href="/my?household_id=${encodeURIComponent(h.id)}">상태</a>`;
    return `<tr><td>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}</td><td>${escapeHtml(userHouseholdRoleLabel(h.role || "member"))}</td><td>${escapeHtml(invite)}</td><td>${action}</td></tr>`;
  }).join("") || `<tr><td colspan="4">로그인 후 /my/households에서 새 가계부를 만들거나 초대코드로 참여할 수 있습니다.</td></tr>`;
  const login = userId ? `<a class="btn" href="/my/households">내 가계부 전환·추가</a>` : `<a class="btn" href="/my">로그인하고 시작</a>`;
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 가계부 생성·참여 가이드</title><style>body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1040px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:20px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0f766e));color:#fff}.hero p{color:#ccfbf1;line-height:1.65}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.step{background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:16px}.step p{color:#64748b;line-height:1.55}.btn,.step a,td a{display:inline-flex;align-items:center;justify-content:center;min-height:38px;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 12px;margin:3px}.soft{background:#eef2f7!important;color:#111827!important}.tableWrap{overflow:auto}table{width:100%;border-collapse:collapse;min-width:720px}td,th{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left}.note{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:16px;padding:12px;line-height:1.55}@media(max-width:760px){.wrap{padding:12px}.hero h1{font-size:24px}}</style></head><body><main class="wrap"><section class="hero"><h1>가계부 생성·참여 흐름</h1><p>한 사용자가 여러 가계부를 만들거나 참여할 수 있습니다. 우리집 장부, 여행 장부, 모임비 장부를 나눠도 모든 조회는 내가 참여한 가계부 범위 안에서만 열립니다.</p><p>${login}<a class="btn soft" href="/households">참여자 관리</a></p></section><section class="grid"><div class="step"><h2>1. 새 가계부 만들기</h2><p>/my/households에서 이름을 입력하면 owner 권한의 새 가계부가 만들어집니다.</p><a href="/my/households">만들기</a></div><div class="step"><h2>2. 초대코드 공유</h2><p>선택 가계부의 “가계부 참여 코드” 문구를 가족/모임원에게 보냅니다.</p><a href="/my/households">초대코드 확인</a></div><div class="step"><h2>3. 다른 가계부 참여</h2><p>받은 초대코드를 /my/households 또는 /my 첫 화면에 입력해 참여합니다.</p><a href="/my/households">참여하기</a></div><div class="step"><h2>4. 권한 정리</h2><p>owner/admin은 참여자 화면에서 member/viewer/pending/blocked를 조정합니다.</p><a href="/households">권한 관리</a></div></section><section class="card"><h2>내 참여 가계부</h2><div class="tableWrap"><table><thead><tr><th>가계부</th><th>권한</th><th>초대 문구</th><th>진입</th></tr></thead><tbody>${rows}</tbody></table></div></section><section class="card"><h2>운영 원칙</h2><div class="note">새 가계부 생성과 초대코드 참여는 /my/create, /my/join 기존 안전 흐름을 사용합니다. viewer는 입력/수정/삭제가 제한되고, member는 가계부 기록 수정·삭제(‘기록만’ 정책이면 기록만), owner/admin은 전체 관리 기준을 유지합니다.</div></section></main></body></html>`);
}

async function handleMeetingHouseholdTemplatePage(request, env, url) {
  const userId = await verifyUserSession(request, env);
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const households = userId ? (await fetchUserHouseholds(env, userId)).filter((h) => canReadMyHousehold(h.role)) : [];
  // V22.9.80 T-21: 이 화면의 내비는 가계부 id 없이 그려져 참여자·단톡방 링크가 첫 가계부(households[0], getMySelectedHousehold 의 기본값)로 간다 — 그 역할을 넘긴다(추가 읽기 없음).
  const hhRows = households.length ? households.map((h) => `<tr><td>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}</td><td>${escapeHtml(userHouseholdRoleLabel(h.role || "member"))}</td><td><span class="miniRow"><a class="mini" href="/settlement-summary?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(h.id)}">정산</a><a class="mini light" href="/app?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(h.id)}">기록</a></span></td></tr>`).join("") : `<tr><td colspan="3">로그인 후 내가 참여한 가계부가 표시됩니다.</td></tr>`;
  // V22.9.118 U-2: 390 폭에서 이름 칸이 길면(‘이 방의 공동 가계부’) 셋째 칸이 좁아져 두 단추가 두 줄로 꺾이는데, 줄 간격(약 25px)보다 단추(43px)가 높아
  // ‘정산’ 아래와 ‘기록’ 위가 포개졌다. 두 단추를 간격 있는 묶음(.miniRow, inline-flex·wrap·gap)으로 감싸 꺾여도 겹치지 않게 한다(1280 은 한 줄·간격 4px 그대로).
  const templates = [
    ["여행 가계부", "숙소·식비·교통비를 참여자별로 기록하고 마지막에 1/N 정산합니다.", "우리 여행 경비", "✈️", "travel"],
    ["모임비 가계부", "정기 모임 회비, 식사, 장소 대관비를 따로 관리합니다.", "우리 모임 회비", "🍻", "meeting"],
    ["단발성 정산", "하루 행사나 공동구매처럼 짧게 쓰고 종료 후 보관합니다.", "단발성 정산", "🧾", "settlement"],
    ["가족 외식/행사", "가족 모임 지출을 기존 생활비와 분리해 확인합니다.", "가족 행사비", "👨‍👩‍👧‍👦", "family_event"],
  ].map((x) => renderTemplateCreateForm(...x)).join("");
  const loginHint = userId ? `<a class="btn" href="/my/households">가계부 전환·추가</a>` : `<a class="btn" href="/my">로그인하고 만들기</a>`;
  // V22.9.80 T-31: 다크 모드에서 서식 카드(.tmpl)와 운영 흐름 칸(.step)이 흰 바탕(#fff·#f8fafc)에 밝은 글씨(1.10~1.15:1)였다. 셸 다크 규칙은 .card 안의
  // 글씨를 밝게(color:inherit!important) 바꾸지만 이 두 칸의 바탕은 모르기 때문이다. 바탕·선만 다크 토큰으로 바꾼다(글씨는 셸이 이미 밝다).
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 모임·여행 가계부</title><style>*,*:before,*:after{box-sizing:border-box}body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif;letter-spacing:-.025em}.wrap{max-width:1080px;margin:0 auto;padding:16px 16px 110px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:22px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0891b2));color:#fff}.hero p{color:#cffafe;line-height:1.65}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}.tmpl{background:#fff;border:1px solid #e5e7eb;border-radius:22px;padding:17px;display:grid;gap:8px}.tmpl .emoji{font-size:32px}.tmpl b{font-size:18px}.tmpl p,.muted{color:#64748b;line-height:1.6}.tmpl small{color:#475569;font-weight:400}.templateStart,.btn,.mini{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border:0;border-radius:13px;background:#111827;color:#fff!important;text-decoration:none;font-weight:700;padding:0 12px;cursor:pointer}.mini{min-height:32px;font-size:12px}.miniRow{display:inline-flex;flex-wrap:wrap;gap:6px 4px}.mini.light,.btn.light{background:#eff6ff;color:#1e3a8a!important}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left}.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px}.step{background:#f8fafc;border:1px solid #e5e7eb;border-radius:16px;padding:12px;font-weight:400}html[data-ab-resolved-theme="dark"] :is(.tmpl,.step){background:var(--ab12-surface-raised,#282b33);border-color:var(--ab12-line,#3b475a)}@media(max-width:760px){.wrap{padding:12px 10px 120px}.hero h1{font-size:25px}.grid{grid-template-columns:1fr}.card{padding:16px;border-radius:19px}}</style></head><body>${renderUnifiedNav("households", { month, role: String(households[0]?.role || "") })}<main class="wrap"><section class="hero"><h1>모임·여행 가계부</h1><p>템플릿은 분류와 진행 순서를 제안할 뿐 이름을 날짜로 확정하지 않습니다. 다음 화면에서 가계부 이름과 이 가계부에서 보일 내 이름만 확인한 뒤 생성합니다.</p><p>${loginHint} <a class="btn light" href="/settlement-summary?month=${encodeURIComponent(month)}">정산 요약</a> <a class="btn light" href="/meeting-archive">보관 가이드</a></p></section><section class="card"><h2>빠른 템플릿</h2><div class="grid">${templates}</div></section><section class="card"><h2>운영 흐름</h2><div class="steps"><div class="step">1. 가계부 이름·내 표시 이름</div><div class="step">2. 가계부 생성</div><div class="step">3. 초대코드 공유</div><div class="step">4. 참여자별 기록·정산</div><div class="step">5. 백업 후 보관 또는 삭제</div></div></section><section class="card"><h2>내가 참여한 가계부</h2><table><thead><tr><th>가계부</th><th>권한</th><th>바로가기</th></tr></thead><tbody>${hhRows}</tbody></table></section></main></body></html>`);
}

// V22.9.124 (UI/UX 기준 점검): 휴대폰 폭에서 정산 표는 옆으로 밀어야 부담액·정산 상태·송금 금액이 보였다. 좁은 화면에서는 줄마다 카드로 쌓고
// (셸 CSS 의 .abStackTable, 767px 이하) 칸 위에 머리글을 보이게 data-label 을 단다. shareLabel 은 셋째 칸의 머리글(화면마다 ‘부담액’·‘1/N 기준’)이다.
function renderSettlementRows(model, shareLabel = "부담액") {
  if (!model.people.length) return `<tr><td colspan="4">정산할 참여자 또는 지출 기록이 없습니다.</td></tr>`;
  return model.people.map((p) => {
    const cls = p.balance > 0 ? "plus" : p.balance < 0 ? "minus" : "zero";
    const label = p.balance > 0 ? `받을 금액 ${numberWithCommas(p.balance)}원` : p.balance < 0 ? `보낼 금액 ${numberWithCommas(Math.abs(p.balance))}원` : "정산 차액 없음";
    return `<tr><td data-label="참여자"><b>${escapeHtml(p.name)}</b></td><td data-label="낸 금액">${numberWithCommas(p.paid)}원</td><td data-label="${escapeHtml(shareLabel)}">${numberWithCommas(p.share)}원</td><td data-label="정산 상태" class="${cls}">${label}</td></tr>`;
  }).join("");
}

function renderTransferRows(transfers = []) {
  if (!transfers.length) return `<tr><td colspan="3">송금 제안이 없습니다. 이미 균등하거나 지출 기록이 부족합니다.</td></tr>`;
  return transfers.map((t) => `<tr><td data-label="보낼 사람">${escapeHtml(t.from)}</td><td data-label="받을 사람">${escapeHtml(t.to)}</td><td data-label="금액"><b>${numberWithCommas(t.amount)}원</b></td></tr>`).join("");
}

async function handleSettlementSummaryPageLegacyV2265(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const user = await fetchUserById(env, userId);
  const access = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
  if (access.restricted) return myAccessStatusResponse({ env, user, household: access.restricted, role: access.restricted.role, month });
  const households = access.households;
  if (!households.length) return redirectResponse("/my?err=household_required");
  const selected = access.selected;
  if (!selected) return redirectResponse("/my?err=no_household");
  const members = await fetchHouseholdMembers(env, selected.id);
  const rows = await fetchAdminRows(env, { month, householdId: selected.id, type: "expense" });
  const model = buildSettlementModel(rows, members);
  const opts = households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}" ${String(h.id)===String(selected.id)?"selected":""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")} · ${escapeHtml(userHouseholdRoleLabel(h.role || "member"))}</option>`).join("");
  const shareText = model.totalExpense ? `${numberWithCommas(model.share)}원` : "-";
  const inviteText = canManageMyHousehold(selected.role) && selected.invite_code ? `가계부 참여 ${selected.invite_code}` : "초대코드는 소유자·관리자만 확인할 수 있습니다.";
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 정산 요약</title><style>*,*:before,*:after{box-sizing:border-box}body{margin:0;background:#f7f8fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif;letter-spacing:-.025em}.wrap{max-width:1120px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:24px;padding:22px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0f766e));color:#fff}.hero p{color:#ccfbf1;line-height:1.65}.filters{display:grid;grid-template-columns:1fr 160px 100px;gap:8px}.filters select,.filters input,.filters button{height:44px;border:1px solid #d1d5db;border-radius:14px;background:#fff;padding:0 12px;font:inherit}.filters button{background:#111827;color:#fff;font-weight:1000}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e8edf4;border-radius:20px;padding:15px}.metric span{display:block;color:#64748b;font-size:12px;font-weight:900}.metric b{display:block;font-size:24px;margin-top:4px}.tableWrap{overflow:auto;border:1px solid #e8edf4;border-radius:18px}table{width:100%;border-collapse:collapse;min-width:720px;background:#fff}td,th{border-bottom:1px solid #e8edf4;padding:10px;text-align:left;font-size:13px;vertical-align:middle}.plus{color:#166534;font-weight:700}.minus{color:#b91c1c;font-weight:700}.zero{color:#64748b;font-weight:1000}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;border-radius:13px;background:#111827;color:#fff!important;text-decoration:none;font-weight:1000;padding:0 12px;margin:3px}.btn.light{background:#eff6ff;color:#1e3a8a!important}.copy{background:#f8fafc;border:1px solid #e5e7eb;border-radius:16px;padding:13px;line-height:1.6}.muted{color:#64748b;line-height:1.6}@media(max-width:760px){.wrap{padding:12px}.filters{grid-template-columns:1fr}.metric b{font-size:21px}}</style></head><body>${renderUnifiedNav("settlement", { month, householdId: selected.id, householdName: householdChoiceLabelV229118(selected, households) || selected.name, role: String(selected.role || "") })}<main class="wrap"><section class="hero"><h1>정산 요약</h1><p>${escapeHtml(selected.name || "가계부")}의 ${escapeHtml(month)} 지출을 참여자별로 1/N 기준 정리합니다. 실제 송금 전에는 참여자와 금액을 반드시 확인하세요.</p><form class="filters" method="get" action="/settlement-summary"><select name="household_id">${opts}</select><input type="month" name="month" value="${escapeHtml(month)}"/><button type="submit">조회</button></form></section><section class="grid"><div class="metric"><span>총 지출</span><b>${numberWithCommas(model.totalExpense)}원</b></div><div class="metric"><span>참여자</span><b>${numberWithCommas(model.participantCount)}명</b></div><div class="metric"><span>1인 부담 기준</span><b>${shareText}</b></div><div class="metric"><span>지출 건수</span><b>${numberWithCommas(rows.length)}건</b></div></section><section class="card"><h2>참여자별 정산</h2><div class="tableWrap abStackWrap"><table class="abStackTable"><thead><tr><th>참여자</th><th>낸 금액</th><th>1/N 기준</th><th>정산 상태</th></tr></thead><tbody>${renderSettlementRows(model, "1/N 기준")}</tbody></table></div></section><section class="card"><h2>송금 제안</h2><div class="tableWrap abStackWrap"><table class="abStackTable"><thead><tr><th>보낼 사람</th><th>받을 사람</th><th>금액</th></tr></thead><tbody>${renderTransferRows(model.transfers)}</tbody></table></div><p class="muted">계산 방식은 단순 1/N입니다. 회비, 제외 인원, 개인별 부담 비율은 실제 모임 규칙에 맞게 확인하세요.</p></section><section class="card"><h2>공유 문구</h2><div class="copy">${escapeHtml(selected.name || "가계부")} 정산 요약<br/>총 지출: ${numberWithCommas(model.totalExpense)}원<br/>참여자: ${numberWithCommas(model.participantCount)}명<br/>1인 기준: ${shareText}<br/>초대/참여 문구: ${escapeHtml(inviteText)}</div><p><a class="btn" href="/app?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(selected.id)}#quick">기록 추가</a><a class="btn light" href="/meeting-households?month=${encodeURIComponent(month)}">템플릿</a><a class="btn light" href="/meeting-archive">보관 가이드</a></p></section></main></body></html>`);
}

function settlementHistoryKey(householdId = "") {
  return `settlement_history:${String(householdId || "").trim()}`.slice(0, 180);
}

// V22.9.81 U-27: 완료 이력은 최근 30건만 남긴다. 예전에는 잘려 나간 항목의 달이 ‘완료한 달’에서 빠져, 그 달의 환불 연결 잠금
// (앱 확인·검토용 SQL 의 refund_link_month_completed·환급 미리보기 409 — 모두 이력 항목의 month 를 본다)이 풀렸다.
// 이제 잘려 나가는 항목의 달에 남는 완료 항목이 없으면 금액 없는 ‘완료 달 표식’을 이력 맨 앞에 남긴다. 표식은 지우지 않고
// 화면에 보이지 않는다(정산 표에는 완료 항목만). 같은 줄에 있어 가계부 삭제(accountbook_purge_household_v22960)가 함께 지운다.
// 완료 항목이 30건 이하이면 저장 값은 예전과 같다(플래그와 상관없이 같은 규칙 — 플래그를 켜기 전에 완료한 달도 잠긴다).
const SETTLEMENT_HISTORY_LIMIT = 30;
const SETTLEMENT_MONTH_MARKER_KIND = "settlement_month_completed";

function isSettlementMonthMarker(item) {
  return Boolean(item) && typeof item === "object" && item.kind === SETTLEMENT_MONTH_MARKER_KIND;
}

function settlementHistoryForSave(history = []) {
  const list = safeArray(history);
  const entries = list.filter((item) => !isSettlementMonthMarker(item));
  if (entries.length <= SETTLEMENT_HISTORY_LIMIT) return list;
  const kept = entries.slice(-SETTLEMENT_HISTORY_LIMIT);
  const keptMonths = new Set(kept.map((item) => (item && typeof item === "object" ? item.month : "")));
  const markers = new Map();
  for (const item of list) if (isSettlementMonthMarker(item) && validMonth(item.month)) markers.set(item.month, { kind: SETTLEMENT_MONTH_MARKER_KIND, month: item.month, status: "completed" });
  for (const item of entries.slice(0, entries.length - kept.length)) {
    const month = item && typeof item === "object" ? validMonth(item.month) : null;
    if (month && !keptMonths.has(month) && !markers.has(month)) markers.set(month, { kind: SETTLEMENT_MONTH_MARKER_KIND, month, status: "completed" });
  }
  return [...[...markers.values()].sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0)), ...kept];
}

// V22.9.158 (Codex 처음 검토 P1-1·P1-2): 정산 이력 줄(settlement_history:<가계부>)을 읽고-고치고-쓰는 네 길(지금 달 정산 완료·환불 연결을 켠 완료·총무 완료·
// 총무 취소/지우기)의 버전 확인 읽기·쓰기. 설정 표의 수정 시각(updated_at — 넣을 때 now(), 고칠 때마다 BEFORE UPDATE 트리거가 now())을 버전으로 쓴다.
//  읽기: 값과 수정 시각을 함께 읽는다. 응답이 배열이 아니거나(HTTP 200 의 깨진 본문 포함) 줄의 꼴이 틀리면 던진다 — 예전 읽기는 깨진 본문을 빈 이력으로 보아
//        기존 이력을 덮어쓸 수 있었다. 0줄 = 줄 없음.
//  쓰기: 줄이 있었으면 읽은 수정 시각 그대로일 때만 고친다(돌아온 줄 = 그 키 하나면 저장, 0줄 = 겹침, 그 밖 = 결과 모름). 줄이 없었으면 넣기만 한다
//        (on_conflict 없이 — 그사이 생긴 줄이면 409·23505 = 겹침, 돌아온 줄 = 그 키 하나면 저장, 그 밖의 2xx = 결과 모름 — Codex 재검토 P2-b). 예전 쓰기는 키만
//        보고 덮어써, 결과를 모른 채 늦게 반영된 쓰기가 뒤에 저장된 달 정산을 지울 수 있었다.
//  시한·연결 끊김·5xx 처럼 보낸 뒤 결과를 모르는 쓰기는 저장소 호출이 던진 ‘결과 불확실’ 오류 그대로 올린다(isUncertainStorageWrite 가 알아본다).
//  호출 수는 예전과 같다(읽기 1 + 쓰기 1).
function settingsReadMalformedV229158() {
  return Object.assign(new Error("settings_read_malformed"), { code: "settings_read_malformed" });
}

function settingsVersionConflictV229158() {
  return Object.assign(new Error("settings_version_conflict"), { code: "settings_version_conflict" });
}

function isSettingsVersionConflictV229158(err) {
  return err?.code === "settings_version_conflict";
}

async function readSettlementHistoryV229158(env, key) {
  const rows = await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(key)}&select=value,updated_at&limit=1`, { method: "GET" });
  if (!Array.isArray(rows) || rows.length > 1) throw settingsReadMalformedV229158();
  if (!rows.length) return { exists: false, value: "", version: "" };
  const row = rows[0];
  if (!row || typeof row !== "object" || Array.isArray(row) || typeof row.updated_at !== "string" || !row.updated_at || !(typeof row.value === "string" || row.value === null)) {
    throw settingsReadMalformedV229158();
  }
  return { exists: true, value: row.value ?? "", version: row.updated_at };
}

// V22.9.158 (Codex 재검토 P2-b): 쓰기 응답이 요청한 줄 하나(돌아온 key = 요청한 키)인가. 고치기·넣기 모두 select=key + return=representation 으로 받는다
// (운영 PostgREST 의 꼴은 [{"key":"…"}]). 2xx 인데 이 꼴이 아니면([null]·다른 key·줄 둘·HTML 글·빈 본문) 저장했다고 보지 않고 결과 모름이다 — 예전에는 배열
// 길이만 보았고(고치기) 넣기는 본문을 보지 않아, 저장하지 않은 200 응답도 ‘완료’ 로 안내했다.
function settingsWriteResultUnknownV229158() {
  return Object.assign(new Error("settings_write_result_unknown"), { code: "settings_write_result_unknown", uncertain_write: true });
}

function settingsWroteKeyV229158(rows, key) {
  return Array.isArray(rows) && rows.length === 1 && Boolean(rows[0]) && typeof rows[0] === "object" && !Array.isArray(rows[0]) && rows[0].key === key;
}

// V22.9.158 (Codex 재검토 P1·P2-c): 이력 쓰기를 보낸 뒤 결과를 모르는가 — 저장소 호출의 ‘결과 불확실’(supabase_write_result_unknown — 시한·연결 끊김·5xx·
// 본문 유실)과 위의 예상 밖 응답(settings_write_result_unknown) 모두 uncertain_write 표시를 단다(isUncertainStorageWrite 가 원인 사슬까지 본다). 네 길은 쓰기를
// 보낸 뒤(writing)에만 이 판정을 쓴다 — 결과 모름이면 ‘이력을 먼저 확인’ 안내와 함께 가계부 잠금을 풀지 않는다(runtime/leases.js keepLeaseOnError).
function settlementHistoryWriteUncertainV229158(err) {
  return isUncertainStorageWrite(err) || err?.uncertain_write === true;
}

async function writeSettlementHistoryV229158(env, key, read, value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const wanted = String(key).slice(0, 180);
  if (read?.exists) {
    const rows = await supabase(env, `/rest/v1/accountbook_settings?key=eq.${encodeURIComponent(wanted)}&updated_at=eq.${encodeURIComponent(read.version)}&select=key`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ value: text }),
    });
    if (settingsWroteKeyV229158(rows, wanted)) return;
    if (Array.isArray(rows) && rows.length === 0) throw settingsVersionConflictV229158();
    throw settingsWriteResultUnknownV229158();
  }
  let rows;
  try {
    rows = await supabase(env, "/rest/v1/accountbook_settings?select=key", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ key: wanted, value: text }),
    });
  } catch (err) {
    const message = String(err?.message || "");
    if (/^Supabase 409:/.test(message) && /"code"\s*:\s*"23505"/.test(message)) throw settingsVersionConflictV229158();
    throw err;
  }
  if (!settingsWroteKeyV229158(rows, wanted)) throw settingsWriteResultUnknownV229158();
}

async function handleSettlementHistorySave(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const householdId = String(form.get("household_id") || "").trim();
  const month = validMonth(String(form.get("month") || "")) || currentMonthKst();
  const rawMode = String(form.get("mode") || "");
  const mode = ["equal", "ratio", "headcount", "item"].includes(rawMode) ? rawMode : "equal";
  const returnTo = `/settlement-summary?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(householdId)}&mode=${encodeURIComponent(mode)}`;
  const { selected } = await getMySelectedHousehold(env, userId, householdId);
  if (!selected || String(selected.id) !== householdId) return redirectResponse("/my?err=no_household");
  if (!canManageMyHousehold(selected.role)) return redirectResponse(`${returnTo}&err=manage_required`);
  if (String(form.get("confirmed") || "") !== "yes") return redirectResponse(`${returnTo}&err=confirmation_required`);
  if (rawMode !== mode) return redirectResponse(`${returnTo}&err=invalid_mode`);
  let backTo = returnTo;
  // V22.9.158 (Codex 재검토 P1·P2-c): 이력 쓰기를 보낸 뒤인지 — 그 쓰기의 결과를 모를 때만 ‘결과 모름’ 이고 잠금을 시한에 맡긴다.
  let writing = false;
  try {
    const submittedDigest = String(form.get("preview_digest") || "").trim();
    const note = String(form.get("note") || "").trim().slice(0, 160);
    // 정산 이력은 JSON 한 행을 읽고 다시 쓴다. 가계부 설정 잠금(가계부 삭제와 같은 잠금, 감사 S9)으로
    // 서로 다른 완료 요청까지 직렬화해 이력 유실과 중복을 함께 막고, 지운 가계부에 이력을 되살리지 않는다.
    const outcome = await withHouseholdSettingsRmw(env, selected.id, async ({ assertFresh }) => {
      // V22.9.158: 이력은 버전 확인으로 읽는다(깨진 응답은 던진다) — 아래 쓰기가 읽은 버전 그대로일 때만 고친다.
      // V22.9.173: 기록·구성원·정산 완료 표시도 잠금 안에서 읽는다(환불 연결을 켠 저장과 같다). 밖에서 읽고 기다리면 그사이 다른 관리자가 끝낸 정산이나 지출자
      // 바꾸기를 모르고 낡은 금액을 이력에 남긴다. 이미 정산 완료로 표시한 기록은 화면처럼 빼고 계산한다(표시가 없으면 예전과 같은 행·같은 지문).
      const [monthRows, members, read, settledNow, undoNow] = await Promise.all([
        fetchAdminRows(env, { month, householdId: selected.id, type: "expense" }),
        fetchHouseholdMembers(env, selected.id),
        readSettlementHistoryV229158(env, settlementHistoryKey(selected.id)),
        readSettledMarksV229173(env, selected.id, month),
        readBulkUndoTextV229173(env, selected.id, userId),
      ]);
      const rows = splitSettledRowsV229173(monthRows, settledNow.marks, members).open;
      // V22.9.34 2차 점검 B11: 완료 폼이 실어 온 비율·인원수·품목별 조건으로 다시 계산한다. 예전에는 조건 없이
      // 다시 계산해 2:1 비율·품목별 부담이 모두 1:1 로 저장됐다. 화면을 연 뒤 기록이 바뀌었으면 저장하지 않는다.
      const conditions = parseSettlementConditions(form, members, rows);
      backTo = `${returnTo}${settlementConditionQuery(mode, conditions)}`;
      const formerMembers = await fetchFormerSpenderMembers(env, rows, members);
      const model = buildSettlementModel(rows, members, { mode, ...conditions, formerMembers });
      const digest = await settlementPreviewDigest({ month, mode, conditions, rows, members });
      // V22.9.173: 완료 단추를 두 번 누르면 둘째 요청이 볼 때는 첫째가 단 표시 때문에 계산이 이미 달라져 있다 — ‘바뀌어 저장하지 않음’ 이 아니라 ‘이미 완료’ 다.
      if (submittedDigest && submittedDigest !== digest) return settlementJustCompletedV229173(parseJsonSetting(read.value, []), { month, mode, userId, digest: submittedDigest }) ? "duplicate" : "changed";
      // 지문 없이 온 완료(옛 화면)를 두 번 보내도 둘째는 ‘이미 완료’ 다 — 기록을 잠금 안에서 읽으므로 둘째가 볼 때는 첫째의 표시로 남은 지출이 없다.
      if (monthRows.length && !model.itemCount) return !submittedDigest && settlementJustCompletedV229173(parseJsonSetting(read.value, []), { month, mode, userId }) ? "duplicate" : "nothing_open";
      const history = parseJsonArraySettingStrict(read.value, "settlement_history_json_invalid");
      // V22.9.148(Codex 3차 검토): 이 판 전 지문은 비교할 이력이 있을 때만 만든다(settlementDuplicateCompletionV229148).
      const legacyDigest = () => settlementPreviewDigest({ month, mode, conditions, rows, members, allocationFormula: false });
      const duplicate = await settlementDuplicateCompletionV229148(history, { month, mode, note, userId, model, digest, legacyDigest });
      const mark = () => markSettlementRowsV229173(env, { householdId: selected.id, month, rows, monthRows, members, userId, read: settledNow, undoBefore: undoNow, assertFresh });
      // V22.9.173: 이력은 있는데 이 계산의 기록에 표시가 없다(앞 저장이 표시를 못 달았거나 표시를 지움) — 이력은 그대로 두고 표시만 단다.
      if (duplicate) return await mark() || "duplicate";
      history.push({
        id: crypto.randomUUID(),
        schema_version: 2,
        month,
        mode,
        conditions,
        total_expense: model.totalExpense,
        participant_count: model.participantCount,
        shares: model.people.map((person) => ({ user_id: person.user_id, name: person.name, paid: person.paid, share: person.share, balance: person.balance })),
        transfers: model.transfers,
        rows_digest: digest,
        note,
        completed_by: userId,
        completed_at: new Date().toISOString(),
        status: "completed",
      });
      assertFresh();
      writing = true;
      await writeSettlementHistoryV229158(env, settlementHistoryKey(selected.id), read, settlementHistoryForSave(history));
      return await mark() || "saved";
    }, { keepLeaseOnError: (err) => writing && settlementHistoryWriteUncertainV229158(err) });
    return redirectResponse(`${backTo}&${SETTLEMENT_SAVED_MSG_V229173[outcome] ? `msg=${SETTLEMENT_SAVED_MSG_V229173[outcome]}` : `err=settlement_${outcome}`}`);
  } catch (err) {
    rememberOpsEvent({ kind: "settlement_history_save_failed", severity: "warn", path: "/my/settlement/save", method: "POST", detail: safeError(err) });
    if (/settings_rmw_busy/.test(safeError(err))) return redirectResponse(`${backTo}&err=settlement_busy`);
    // V22.9.158: 읽은 뒤 다른 저장이 이력을 바꿨다(버전이 다름·그사이 줄이 생김) — 쓰지 않았다.
    if (isSettingsVersionConflictV229158(err)) return redirectResponse(`${backTo}&err=settlement_history_conflict`);
    // V22.9.158 (Codex 재검토 P2-c): 이력 쓰기를 보낸 뒤 결과를 모른다 — 반영됐을 수 있어 ‘저장하지 못함’ 으로 단정하지 않는다(잠금은 시한에 맡겼다).
    if (writing && settlementHistoryWriteUncertainV229158(err)) return redirectResponse(`${backTo}&err=settlement_history_uncertain`);
    return redirectResponse(`${backTo}&err=settlement_save_failed`);
  }
}

const SETTLEMENT_SAVED_MSG_V229173 = Object.freeze({ saved: "settlement_completed", duplicate: "settlement_already_completed", unmarked: "settlement_completed_unmarked", unsure: "settlement_completed_unsure" });

// V22.9.173: 이 달을 마지막으로 정산 완료한 때(before — 그 뒤에 적은 지출은 그 정산에 들지 않았다)와 그때의 총 지출(sum — 환불을 뺀 정산이면 기록의 합과 달라 null).
// 달 표식만 남은 오래된 달은 시각을 몰라 before 가 "" 이다.
function settlementLastCompletionV229173(history = [], month = "") {
  const at = (item) => Date.parse(String(item?.completed_at || ""));
  const last = safeArray(history).filter((item) => item?.month === month && Number.isFinite(at(item))).sort((a, b) => at(a) - at(b)).pop();
  if (!last) return { before: "", sum: null };
  return { before: new Date(at(last)).toISOString(), sum: Number(last.refund_total) > 0 || !Number.isSafeInteger(last.total_expense) ? null : last.total_expense };
}

// V22.9.173: 방금(5분 안) 같은 사람이 같은 달·같은 방식·같은 지문으로 완료한 이력이 있는지(지문을 넘기지 않으면 지문은 보지 않는다).
function settlementJustCompletedV229173(history = [], { month = "", mode = "", userId = "", digest = "" } = {}) {
  const now = Date.now();
  return safeArray(history).some((item) => {
    const age = now - Date.parse(String(item?.completed_at || ""));
    return age >= 0 && age < 5 * 60 * 1000 && item.month === month && item.mode === mode && String(item.completed_by || "") === String(userId) && (!digest || item.rows_digest === digest);
  });
}

// V22.9.173: 완료 이력을 남긴 계산에 든 기록(지출자가 있는 지출과 거기서 뺀 환불 연결)에 ‘정산 완료’ 표시를 단다 — 같은 잠금 안, read 는 그 안에서 읽은 표시다.
// undoBefore 도 같은 때 읽은 앞의 되돌리기 줄이다. 이력은 이미 저장됐으므로 여기서 실패해도 던지지 않는다. 됐으면 ""(이미 달려 있음 포함), 못 달았으면(되돌리기 줄을
// 못 쓴 때 포함) "unmarked", 달렸는지 모르면 "unsure" — 화면이 그대로 알린다.
async function markSettlementRowsV229173(env, { householdId = "", month = "", rows = [], refundRows = [], monthRows = rows, members = [], userId = "", read = null, undoBefore = "", assertFresh = () => {} } = {}) {
  const counted = safeArray(rows).filter((row) => String(row.user_id || "").trim() && Math.round(Number(row.amount || 0)) > 0);
  let writing = false;
  try {
    await writeSettledMarksV229173(env, { householdId, month, rows: [...counted, ...refundRows], monthRows, members, userId, via: "settlement", read, before: undoBefore, assertFresh, onWrite: () => { writing = true; } });
    return "";
  } catch (err) {
    rememberOpsEvent({ kind: "settled_marks_save_failed", severity: "warn", path: "/my/settlement/save", method: "POST", detail: safeError(err) });
    return writing && settlementHistoryWriteUncertainV229158(err) ? "unsure" : "unmarked";
  }
}

// V22.9.34 2차 점검 B11: 미리보기 화면과 완료 저장이 같은 규칙으로 비율·인원수(weight_<참여자>)와
// 품목별 참여자(item_<기록>)를 읽는다. 값이 없는 참여자는 1, 고른 사람이 없는 품목은 전체 참여자다.
function parseSettlementConditions(params, members = [], rows = []) {
  const weights = Object.create(null);
  for (const member of safeArray(members)) {
    const raw = params.get(`weight_${member.user_id}`);
    if (raw === null || raw === undefined || String(raw).trim() === "") continue;
    const value = Number(raw);
    if (Number.isFinite(value)) weights[member.user_id] = Math.max(0.1, Math.min(1000, value));
  }
  const itemParticipants = Object.create(null);
  for (const row of safeArray(rows).slice(0, 40)) {
    const picked = params.getAll(`item_${row.id}`).map((value) => String(value || "").trim()).filter(Boolean);
    if (picked.length) itemParticipants[row.id] = picked;
  }
  return { weights, itemParticipants };
}

function settlementConditionPairs(mode, conditions = {}) {
  const pairs = [];
  if (mode === "ratio" || mode === "headcount") {
    for (const [id, weight] of Object.entries(conditions.weights || {})) pairs.push([`weight_${id}`, String(weight)]);
  }
  if (mode === "item") {
    for (const [rowId, ids] of Object.entries(conditions.itemParticipants || {})) for (const id of ids) pairs.push([`item_${rowId}`, String(id)]);
  }
  return pairs;
}

function settlementConditionQuery(mode, conditions = {}) {
  return settlementConditionPairs(mode, conditions).map(([key, value]) => `&${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("");
}

// 화면을 그릴 때와 완료할 때의 조건·기록이 같은지 대조하는 지문이다.
// V22.9.126 FC-20: members 를 넘기면 기본 참여자의 id·역할도 넣어, 미리 본 뒤 참여자가 바뀌면 완료 저장을 거절한다. 넘기지 않으면 예전 지문 그대로다.
// V22.9.148(Codex 2차 검토): allocationFormula: false 는 계산식 표지가 없는 이 판 전의 지문이다 — 5분 안의 같은 완료를 가릴 때만 쓴다(아래 settlementSameCompletionV229148).
async function settlementPreviewDigest({ month, mode, conditions = {}, rows = [], members = null, allocationFormula = true }) {
  const canonical = JSON.stringify([
    month,
    mode,
    settlementConditionPairs(mode, conditions).sort(),
    safeArray(rows).filter((row) => row.type !== "income").map((row) => [String(row.id), Math.round(Number(row.amount || 0)), String(row.user_id || "")]).sort(),
    ...(Array.isArray(members) ? [members.filter(settlementBaseParticipant).map((m) => [String(m.user_id), String(m.role || "member").toLowerCase()]).sort()] : []),
    ...(allocationFormula ? settlementAllocationFormulaV229148(mode) : []),
  ]);
  return (await sha256Hex(canonical)).slice(0, 32);
}

// V22.9.148(Codex 검토): 비율·인원수 몫의 계산식이 이 판에서 바뀌었다(V147:G-2 — 몫을 0.001 단위 정수로 바꿔 BigInt 로 나눈다). 지문에는 조건과 기록만
// 있어, 이 판 전에 연 화면(90,000원 0.7 : 0.3 = 62,999원 / 27,001원)으로 완료하면 대조를 지나 이력에 다른 금액(63,000원 / 27,000원)이 저장됐다.
// 두 방식의 지문에 계산식 표지를 넣어 그 완료를 거절한다(‘화면을 연 뒤 … 바뀌어 저장하지 않았습니다’ — 다시 열면 새 금액으로 완료된다).
// 결과가 그대로인 동일·품목별 지문은 예전과 같다. 계산식을 다시 바꾸면 이 표지도 바꾼다(지문은 5분 안의 중복 막기에만 다시 쓰인다).
const SETTLEMENT_ALLOCATION_FORMULA_V229148 = "allocation-milli-units-v229148";
function settlementAllocationFormulaV229148(mode = "") {
  return mode === "ratio" || mode === "headcount" ? [SETTLEMENT_ALLOCATION_FORMULA_V229148] : [];
}

// V22.9.148(Codex 2차 검토): 5분 안의 같은 완료(중복)인지. 지문이 같으면(또는 지문이 없던 예전 이력이면) 같은 완료다. 계산식 표지가 생기기 전의 지문
// (legacyDigest)이 같으면, 저장된 몫이 지금 계산과 같을 때만 같은 완료로 본다 — 배포 직전에 1 : 1 로 완료하고 배포 뒤 새로 연 화면으로 다시 완료하면
// 지문만 달라 같은 완료가 두 건 저장됐다. 예전 식으로 몫이 달랐던 완료(0.7 : 0.3 의 62,999원 / 27,001원)를 바로잡는 완료는 새로 저장한다.
// 옛 화면에서 보낸 완료를 거절하는 미리 본 지문 대조는 그대로다(이 함수는 중복 확인에만 쓴다).
// V22.9.148(Codex 3차 검토): 몫은 칸이 모두 있을 때만 견준다 — 빠진 칸(paid 없음)을 0원으로 읽어 지금 계산의 0원과 같다고 보면, 불완전한 이력이 새 완료로
// 바로잡힐 기회까지 막았다. 행 순서와 숫자 글자(‘45000’)는 그대로 받는다.
const SETTLEMENT_SHARE_FIELDS_V229148 = Object.freeze(["paid", "share", "balance"]);
function settlementSharesKeyV229148(list = []) {
  const amount = (value) => ((typeof value === "number" || (typeof value === "string" && value.trim() !== "")) && Number.isFinite(Number(value)) ? Number(value) : null);
  const entries = safeArray(list).map((p) => (p && typeof p === "object" && String(p.user_id || "") ? [String(p.user_id), ...SETTLEMENT_SHARE_FIELDS_V229148.map((key) => amount(p[key]))] : null));
  return entries.every((entry) => entry && entry.every((value) => value !== null)) ? JSON.stringify(entries.sort()) : null;
}
function settlementSameCompletionV229148(item = {}, { digest = "", legacyDigest = "", model = {} } = {}) {
  if (!item.rows_digest || item.rows_digest === digest) return true;
  if (!legacyDigest || item.rows_digest !== legacyDigest) return false;
  const stored = settlementSharesKeyV229148(item.shares);
  return stored !== null && stored === settlementSharesKeyV229148(model.people);
}

// V22.9.148(Codex 3차 검토): 두 저장 길(일반·환불 연결)의 5분 중복 확인. 같은 사람·같은 달·같은 방식·같은 합계·같은 메모의 5분 안 이력이 있을 때만,
// 그리고 그 이력의 지문이 지금 지문과 다를 때만 이 판 전 지문(legacyDigest — 부르면 만드는 함수)을 한 번 만든다. 예전에는 완료마다(제출 지문이 틀려 곧
// 거절할 때도) 월 전체 행을 두 번 정렬·직렬화·해시했다(Workers 요청당 CPU 시간). 동일·품목별은 계산식 표지가 없어 두 지문이 같으니 만들지 않는다.
async function settlementDuplicateCompletionV229148(history = [], { month = "", mode = "", note = "", userId = "", model = {}, digest = "", legacyDigest = null } = {}) {
  const now = Date.now();
  const candidates = safeArray(history).filter((item) => {
    if (!item || typeof item !== "object") return false;
    const completedAt = Date.parse(String(item.completed_at || ""));
    const recent = Number.isFinite(completedAt) && now - completedAt >= 0 && now - completedAt < 5 * 60 * 1000;
    return recent && item.month === month && item.mode === mode && Number(item.total_expense || 0) === Number(model.totalExpense || 0) && String(item.note || "") === note && String(item.completed_by || "") === String(userId);
  });
  if (!candidates.length) return false;
  if (candidates.some((item) => settlementSameCompletionV229148(item, { digest, model }))) return true;
  if (!settlementAllocationFormulaV229148(mode).length || typeof legacyDigest !== "function") return false;
  const legacy = await legacyDigest();
  return candidates.some((item) => settlementSameCompletionV229148(item, { digest, legacyDigest: legacy, model }));
}

function renderSettlementConfig({ mode = "equal", members = [], rows = [], weights = {}, itemParticipants = {}, month = currentMonthKst(), householdId = "", people = null, extraHidden = "" }) {
  // V22.9.76 감사 D-20: 정산 계산과 같은 참여자만 보여 준다(조회 전용은 이 달에 지출을 냈을 때만).
  const paidIds = new Set(safeArray(rows).filter((row) => row.type !== "income" && Number(row.amount || 0) > 0 && row.user_id).map((row) => String(row.user_id)));
  const activeMembers = safeArray(members).filter((m) => settlementBaseParticipant(m) || (String(m.role || "").toLowerCase() === "viewer" && paidIds.has(String(m.user_id || ""))));
  const hidden = `<input type="hidden" name="household_id" value="${escapeHtml(householdId)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="mode" value="${escapeHtml(mode)}"/>${extraHidden}`;
  // V22.9.152 검토: 입력칸의 이름도 결과표와 같은 이름(계산의 참여자 people, 없으면 memberNameMap — 같은 이름이면 참여 순서 번호)으로 쓴다. 예전에는
  // 원래 닉네임을 그대로 써 이름이 같은 두 사람(‘카카오사용자’ 둘)의 부담 비율·품목 칸을 가릴 수 없었다(값은 사람 id 로 저장된다).
  const memberLabels = memberNameMap(members);
  const peopleLabels = new Map(safeArray(people).map((p) => [String(p.user_id), p.name]));
  const shownName = (m) => peopleLabels.get(String(m.user_id)) || memberLabels[m.user_id] || m.nickname || "구성원";
  if (mode === "equal") return `<div class="note">모든 참여자가 같은 금액을 부담합니다. 총액의 원 단위 나머지는 마지막 참여자에게 자동 보정됩니다.</div>`;
  if (mode === "ratio" || mode === "headcount") {
    const label = mode === "ratio" ? "부담 비율" : "적용 인원수";
    const fields = activeMembers.map((m) => `<label class="weight"><span>${escapeHtml(shownName(m))}</span><input type="number" name="weight_${escapeHtml(m.user_id)}" min="0.1" max="1000" step="0.1" value="${escapeHtml(weights[m.user_id] || 1)}"/><small>${label}</small></label>`).join("");
    return `<form method="get" action="/settlement-summary">${hidden}<div class="weightGrid">${fields}</div><button type="submit">${label}로 다시 계산</button></form>`;
  }
  const memberMap = memberNameMap(members);
  // V22.9.126 FC-20: 품목별 후보를 계산의 참여자(people — 이 달에 돈을 낸 나간 사람·환급을 받은 조회 전용 포함)와 같게, 계산과 같은 순서로 둔다.
  // 예전에는 활성 구성원만 그려 바꾸지 않고 ‘다시 계산’만 눌러도 나간 사람 몫이 빠졌다. 지출자가 없는 행은 계산에 들지 않아 목록에서 뺀다.
  const peopleNames = new Map(safeArray(people).map((p) => [String(p.user_id), p.name]));
  const order = [...new Set([...safeArray(members).filter(settlementBaseParticipant).map((m) => String(m.user_id)), ...safeArray(rows).filter((row) => row.type !== "income" && Math.round(Number(row.amount || 0)) > 0).map((row) => String(row.user_id || "").trim()), ...peopleNames.keys()])];
  const candidates = Array.isArray(people) ? order.filter((id) => peopleNames.has(id)).map((id) => ({ user_id: id, nickname: safeArray(members).find((m) => String(m.user_id) === id)?.nickname || peopleNames.get(id) })) : activeMembers;
  const items = safeArray(rows).slice(0, 40).filter((row) => !Array.isArray(people) || String(row.user_id || "").trim()).map((row) => {
    const selected = safeArray(itemParticipants[row.id]);
    const hasSelection = selected.length > 0;
    const checks = candidates.map((m) => `<label><input type="checkbox" name="item_${escapeHtml(row.id)}" value="${escapeHtml(m.user_id)}"${!hasSelection || selected.includes(String(m.user_id)) ? " checked" : ""}/> ${escapeHtml(shownName(m))}</label>`).join("");
    return `<article class="itemSplit"><div><b>${escapeHtml(row.memo || row.raw_text || row.category || "지출")}</b><span>${escapeHtml(row.transaction_date || "")} · 결제 ${escapeHtml(memberMap[row.user_id] || peopleNames.get(String(row.user_id || "")) || "지출자 미지정")} · ${numberWithCommas(row.amount)}원</span></div><div class="checks">${checks}</div></article>`;
  }).join("") || `<p>분배할 지출 기록이 없습니다.</p>`;
  return `<form method="get" action="/settlement-summary">${hidden}<p class="note">각 지출을 함께 부담할 참여자를 선택하세요. 선택이 없는 항목은 전체 참여자에게 동일 분배됩니다.</p><div class="itemGrid">${items}</div>${rows.length > 40 ? `<p class="note">화면 성능을 위해 최근 표시 40건까지만 품목별 지정합니다. 나머지는 전체 참여자에게 동일 분배됩니다.</p>` : ""}<button type="submit">품목별 참여자로 다시 계산</button></form>`;
}

// V22.9.80(T-40): completed_at 은 new Date().toISOString() 으로 찍은 UTC 시각이라 앞 10글자를 그대로 보이면 한국 시각 00~09시에 끝낸 정산이
// 전날로 보였다. 시간대가 적힌 값만 한국 날짜로 바꿔 보인다(저장 값은 그대로, 시간대가 없는 옛 값은 예전처럼 앞 10글자).
function settlementCompletedDayKst(value) {
  const text = String(value || "");
  const ms = /(?:[zZ]|[+-][0-9]{2}:?[0-9]{2})$/.test(text) ? Date.parse(text) : NaN;
  return Number.isFinite(ms) ? new Date(ms + 32400000).toISOString().slice(0, 10) : text.slice(0, 10);
}

function renderSettlementHistory(history = []) {
  // V22.9.81 U-27: 완료 달 표식(잘려 나간 달의 잠금용)은 정산 표에 보이지 않는다.
  // V22.9.93 X-17: 손으로 고친 이력의 null·객체 아닌 항목은 건너뛴다.
  // V22.9.158: 총무 정산 항목(kind treasurer_v229157 — month 칸 없음)은 총무 모듈이 그린다(대상 월 칸 = 기간·행사면 ‘이름 · 기간’, 방식 칸 = ‘총무 정산’·
  // ‘총무 정산(취소)’, 단추 없음 — 취소·지우기는 총무 화면에서만). 다른 항목의 줄은 예전 글 그대로라 총무 항목이 없으면 표는 바이트까지 같다.
  const rows = safeArray(history).filter((item) => item && typeof item === "object" && !isSettlementMonthMarker(item)).reverse().slice(0, 8);
  if (!rows.length) return `<p class="muted">완료 처리한 정산이 아직 없습니다.</p>`;
  return `<div class="tableWrap"><table><thead><tr><th>완료일</th><th>대상 월</th><th>방식</th><th>총 지출</th><th>부담액</th><th>메모</th></tr></thead><tbody>${rows.map((item) => treasurerHistoryItemV229158(item) ? treasurerSettlementHistoryRowV229158(item, settlementCompletedDayKst(item.completed_at)) : `<tr><td>${escapeHtml(settlementCompletedDayKst(item.completed_at))}</td><td>${escapeHtml(item.month || "")}</td><td>${escapeHtml({ equal: "동일", ratio: "비율", headcount: "인원수", item: "품목별" }[item.mode] || item.mode || "동일")}</td><td>${numberWithCommas(item.total_expense)}원${Number(item.refund_total) > 0 ? ` (환불 ${numberWithCommas(item.refund_total)}원 뺌)` : ""}</td><td>${Array.isArray(item.shares) && item.shares.length ? item.shares.map((share) => `${escapeHtml(share.name || "구성원")} ${numberWithCommas(share.share)}원`).join(" · ") : "-"}</td><td>${escapeHtml(item.note || "-")}</td></tr>`).join("")}</tbody></table></div>`;
}

// V22.9.173: 정산 화면 머리의 ‘정산 상태’. 미정산만 계산하고, 뺀 기록이 몇 건·얼마인지와 다음에 할 일을 한 자리에 둔다. 이 달에 지출이 없으면 두지 않는다.
function settlementStatusCardV229173({ settled = {}, showAll = false, householdId = "", month = "", canManage = false, completedBefore = false, completion = {}, allPath = "", openPath = "" } = {}) {
  const { open = [], done = [], changed = [] } = settled;
  if (!open.length && !done.length && !changed.length) return "";
  const list = (options) => escapeHtml(settledListPathV229173(householdId, month, options));
  const card = (lines, buttons = [], links = []) => `<section class="card" id="settledStatus"><h2>정산 상태</h2>${lines.map((line, index) => `<p${index ? ' class="muted"' : ""}>${line}</p>`).join("")}${buttons.length ? `<p>${buttons.join("")}</p>` : ""}${links.length ? `<p class="abLinkRow">${links.join("")}</p>` : ""}</section>`;
  const button = (href, label, light = false) => `<a class="btn${light ? " light" : ""}" href="${href}">${label}</a>`;
  const link = (href, label) => `<a href="${href}">${label}</a>`;
  if (showAll) return card(["<b>정산 완료한 기록까지 넣어 계산한 화면이에요.</b>", "보기만 하는 계산이에요. 정산 완료 저장은 미정산만 볼 때 할 수 있어요."], [button(escapeHtml(openPath), "미정산만 보기")]);
  const marked = done.length + changed.length > 0;
  const countable = open.some((row) => String(row.user_id || "").trim());
  const lines = [`<b>${open.length ? `아직 정산하지 않은 지출 ${settledCountTextV229173(open)}` : changed.length ? "아직 정산하지 않은 지출은 없어요." : `이 달 지출 ${settledCountTextV229173(done)}은 모두 정산 완료예요.`}</b>`];
  if (done.length && (open.length || changed.length)) lines.push(`정산 완료한 ${settledCountTextV229173(done)}은 빼고 계산했어요.`);
  if (changed.length) lines.push(`정산한 뒤 금액이나 지출자가 바뀐 ${settledCountTextV229173(changed)}은 계산에 넣지 않았어요. ${link(list({ state: "changed", pick: canManage ? "1" : "" }), "바뀐 기록 보기")}`);
  if (open.length && !countable) lines.push("지출자가 없어 정산 계산에 들지 않아요. 지출자를 정하면 들어가요.");
  else if (!marked && completedBefore) lines.push(canManage ? "이 달은 정산 완료로 저장한 이력이 있지만 기록에는 표시가 없어 모두 다시 계산했어요. 이미 주고받은 정산이면 기록에 표시해 주세요." : "이 달은 정산 완료로 저장한 이력이 있지만 기록에는 표시가 없어 모두 다시 계산했어요.");
  else if (!marked && canManage) lines.push("돈을 주고받은 뒤 정산 완료로 저장하면 그 기록은 다음 정산부터 빠져요. 기록과 낸 사람은 그대로 남아요.");
  const buttons = !canManage || !open.length ? [] : !countable ? [button(list({ pick: "1", by: "-" }), "지출자 정하기")] : !marked && completedBefore
    ? [...(completion.before ? [button(list({ pick: "all", ...completion }), "정산한 기록에 표시하기")] : []), button(list({ pick: "1" }), "몇 건만 골라 표시", !!completion.before)]
    : [button("#settlementComplete", "정산 완료로 저장"), button(list({ pick: "1" }), "몇 건만 골라 표시", true)];
  return card(lines, buttons, marked ? [link(list({ state: done.length ? "done" : "changed" }), "정산 완료한 기록 보기"), link(escapeHtml(allPath), "정산 완료한 기록까지 넣어 보기")] : []);
}

async function handleSettlementSummaryPage(request, env, url) {
  if (url.searchParams.get("refund_preview") === "1") return await handleSettlementRefundPreview(request,env,url);
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const user = await fetchUserById(env, userId);
  const access = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
  if (access.restricted) return myAccessStatusResponse({ env, user, household: access.restricted, role: access.restricted.role, month });
  if (!access.selected) return redirectResponse("/my?err=household_required");
  const selected = access.selected;
  // V22.9.79 D-5: 환불 연결 플래그가 켜지면 같은 달 환급 행까지 한 번에 읽어 연결을 붙인다. 정산 계산·지문·설정에는 지출 행만 쓴다.
  const refundLinksOn = refundLinksEnabled(env);
  // V22.9.157 총무 정산: 운영자가 관리 화면에서 켠 가계부만 머리 아래에 ‘총무 정산’ 카드를 둔다(features/treasurer-settlement-v229157.js — 못 읽으면 꺼짐).
  // 꺼진 가계부는 카드 자리가 빈 글이라 응답이 예전과 바이트까지 같다. 스위치는 정산 이력 줄과 한 번에 읽어 DB 호출 수도 예전과 같다(Codex 처음 검토 1번).
  // V22.9.173: 정산 완료 표시 세 줄(앞달·이 달·다음 달)도 그 한 번에 읽는다. 못 읽었거나 깨졌으면 marks 가 null 이고 금액을 보이지 않는다.
  const [members, monthRows, { historyValue, treasurerOn, extra }] = await Promise.all([fetchHouseholdMembers(env, selected.id), fetchAdminRows(env, { month, householdId: selected.id, type: refundLinksOn ? "all" : "expense" }), treasurerSettlementSettingsV229157(env, selected.id, settlementHistoryKey(selected.id), settledMarksKeysV229173(selected.id, month))]);
  const treasurerCard = treasurerOn ? treasurerEntryCardV229157({ householdId: selected.id, month }) : "";
  const marks = extra ? settledMarksFromValuesV229173((key) => extra.get(key), selected.id, month) : null;
  const expenseRows = refundLinksOn ? monthRows.filter((row) => row.type === "expense") : monthRows;
  // V22.9.173: 계산·지문·설정 칸은 미정산 지출만 쓴다(표시가 하나도 없으면 예전과 같은 행). settled=all 은 정산 완료한 것까지 넣어 보는 화면이다(저장 없음).
  const settled = splitSettledRowsV229173(expenseRows, marks, members);
  const showAll = url.searchParams.get("settled") === "all" && settled.states.size > 0;
  const rows = showAll ? expenseRows : settled.open;
  const refundFull = refundLinksOn ? await loadRefundLinkMonthState(env, { householdId: selected.id, monthRows, withExpenses: true }) : null;
  const refundState = showAll ? refundFull : settledRefundStateV229173(refundFull, marks);
  const mode = ["equal", "ratio", "headcount", "item"].includes(String(url.searchParams.get("mode") || "")) ? String(url.searchParams.get("mode")) : "equal";
  // V22.9.34 2차 점검 B11: 완료 저장과 같은 규칙으로 조건을 읽고, 완료 폼에 조건과 미리보기 지문을 싣는다.
  const conditions = parseSettlementConditions(url.searchParams, members, rows);
  const { weights, itemParticipants } = conditions;
  const formerMembers = await fetchFormerSpenderMembers(env, refundState ? refundSettlementSpenderRows(rows, refundState) : rows, members);
  const model = buildSettlementModel(rows, members, { mode, weights, itemParticipants, formerMembers, ...(refundState?.netting ? { refundNetting: refundState.netting } : {}) });
  const previewDigest = refundState ? await settlementRefundDigest({ month, mode, conditions, rows, links: refundState.links, members }) : await settlementPreviewDigest({ month, mode, conditions, rows, members });
  const completionHidden = [...settlementConditionPairs(mode, conditions), ["preview_digest", previewDigest]].map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}"/>`).join("");
  const history = parseJsonSetting(historyValue, []);
  const opts = access.households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, access.households) || h.name || "가계부")}"${String(h.id) === String(selected.id) ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, access.households) || h.name || "가계부")} · ${escapeHtml(userHouseholdRoleLabel(h.role || "member"))}</option>`).join("");
  // V22.9.118 U-13: 분배 방식 선택기는 보이는 이름표가 없어 화면 읽기 프로그램이 ‘mode’ 로 읽었다 — aria-label ‘정산 방식’.
  const modeOptions = [["equal", "동일 분배"], ["ratio", "비율 분배"], ["headcount", "인원수 분배"], ["item", "품목별 참여자"]].map(([value, label]) => `<option value="${value}"${mode === value ? " selected" : ""}>${label}</option>`).join("");
  const modeLabel = { equal: "동일 분배", ratio: "비율 분배", headcount: "인원수 분배", item: "품목별 분배" }[mode];
  const transferText = model.transfers.map((t) => `${t.from} → ${t.to} ${numberWithCommas(t.amount)}원`).join("\n") || "송금 제안 없음";
  // V22.9.118 U-5: 정산 결과만 단톡방에 붙여도 초대코드가 같이 나가던 ‘초대/참여 문구’ 줄을 공유 문구에서 뺐다(초대코드는 ‘참여자·초대’ 화면에서 따로 공유).
  const canComplete = canManageMyHousehold(selected.role);
  // V22.9.79 D-5: 플래그가 켜지면 안내·연결 구역·완료 확인 문장을 환불 연결 기준으로 바꾼다(꺼지면 예전 문장 그대로).
  const refundParts = refundState ? settlementRefundPageParts({ state: refundFull, counted: refundState, marks, model, month, householdId: selected.id, canManage: canComplete, history, members, url }) : null;
  const refundNotice = refundParts ? refundParts.notice : "환급 계산은 미리보기로만 제공합니다. 일반 정산 금액과 완료 이력에는 반영하지 않습니다.";
  const refundLink = refundParts?.linkHtml || (canComplete ? `<a href="/my/settlement/refund-preview?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}">환급 연결 미리보기</a>` : "소유자·관리자가 환급 미리보기를 확인할 수 있습니다.");
  // 미정산만·모두 보기를 오가도 정한 부담 비율·인원수·품목별 참여자가 남게 조건을 싣는다(품목별 값은 보기마다 앞 40건까지만 읽으므로 둘을 합친다).
  const keptItems = [expenseRows, settled.open].map((list) => parseSettlementConditions(url.searchParams, members, list).itemParticipants);
  const pagePath = `/settlement-summary?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(selected.id)}&mode=${encodeURIComponent(mode)}${settlementConditionQuery(mode, { weights, itemParticipants: { ...keptItems[0], ...keptItems[1] } })}`;
  const keepAll = showAll ? '<input type="hidden" name="settled" value="all"/>' : "";
  const statusCard = settlementStatusCardV229173({ settled, showAll, householdId: selected.id, month, canManage: canComplete, completedBefore: settlementMonthCompleted(history, month), completion: settlementLastCompletionV229173(history, month), allPath: `${pagePath}&settled=all`, openPath: pagePath });
  const marksFailedCard = `<section class="card" id="settledStatus"><h2>정산 상태</h2><div class="error">어떤 기록이 정산 완료인지 불러오지 못해 금액을 보이지 않아요. 잠시 뒤 다시 열어 주세요.</div><p><a class="btn" href="${escapeHtml(pagePath)}">다시 열기</a></p></section>`;
  // 완료 저장 칸: 계산에 든 미정산 지출이 있을 때(또는 이 달에 지출이 하나도 없을 때 — 예전 그대로)만 둔다.
  const completeBlocked = showAll ? "정산 완료 저장은 미정산만 볼 때 할 수 있어요." : expenseRows.length && !model.itemCount && !refundState?.links?.length ? (rows.length ? "지출자가 있는 미정산 기록이 없어 저장할 것이 없어요." : "미정산 기록이 없어 새로 저장할 것이 없어요.") : "";
  const completeHint = model.itemCount && !showAll ? `<p class="muted">저장하면 위 계산에 든 ${numberWithCommas(model.itemCount)}건에 ‘정산 완료’ 표시가 달려 다음 정산부터 빠져요.</p>` : "";
  // 카톡의 ‘정산 완료’ 와 거래 내역의 표시는 기록에만 남고 아래 이력에는 들지 않는다 — 이 달 이력이 없는데 표시가 있으면 까닭을 적는다.
  const unlistedNote = settled.states.size && !settlementMonthCompleted(history, month) ? '<p class="note">카톡이나 거래 내역에서 표시한 정산은 이 이력에 남지 않아요.</p>' : "";
  const settlementMessage = url.searchParams.get("msg") || "";
  const pickLink = (options, label) => `<a href="${escapeHtml(settledListPathV229173(selected.id, month, options))}">${label}</a>`;
  const message = settlementMessage === "settlement_completed"
    ? `<div class="ok">정산 완료 상태와 이력을 저장했습니다. ${refundNotice}${settled.done.length ? ` 계산에 든 기록에 ‘정산 완료’ 표시를 달아 다음 정산부터 빠져요. ${pickLink({ state: "done", pick: "1" }, "거래 내역에서 되돌리기")}` : ""}</div>`
    : settlementMessage === "settlement_already_completed"
      ? `<div class="ok">같은 조건의 완료 이력이 이미 있어 중복 저장하지 않았습니다. ${refundNotice}</div>`
    : settlementMessage === "settlement_completed_unmarked"
      ? `<div class="error">완료 이력은 저장했지만 기록에 ‘정산 완료’ 표시를 달지 못했어요. 표시가 없으면 다음 정산에도 그대로 들어가요. ${pickLink({ pick: "all", ...settlementLastCompletionV229173(history, month) }, "지금 표시하기")}</div>`
    : settlementMessage === "settlement_completed_unsure"
      ? `<div class="error">완료 이력은 저장했지만 기록에 ‘정산 완료’ 표시가 달렸는지 확인하지 못했어요. 미정산으로 남은 기록이 있는지 확인해 주세요. ${pickLink({ pick: "1" }, "미정산 기록 보기")}</div>`
      : "";
  const settlementError = refundParts?.flashHtml && refundLinkMessage(url.searchParams.get("err") || "") ? "" : url.searchParams.get("err") || "";
  const error = settlementError === "settlement_busy"
    ? `<div class="error">다른 정산 저장이 진행 중입니다. 같은 버튼을 반복해서 누르지 말고 잠시 후 이력을 확인해 주세요.</div>`
    : settlementError === "settlement_changed"
      ? `<div class="error">화면을 연 뒤 이 달 지출 기록이나 참여자가 바뀌어 저장하지 않았습니다. 바뀐 내용으로 다시 계산된 금액을 확인한 뒤 완료해 주세요.</div>`
    : settlementError === "settlement_nothing_open"
      ? `<div class="error">새로 정산할 지출이 없어 저장하지 않았어요. 이미 정산 완료로 표시했거나 지출자가 없는 기록이에요.</div>`
    : settlementError === "settlement_history_conflict"
      ? `<div class="error">정산 이력이 방금 바뀌어 저장하지 않았어요. 이력을 확인한 뒤 다시 완료해 주세요.</div>`
    : settlementError === "settlement_history_uncertain"
      ? `<div class="error">처리 결과를 확인하지 못했어요. 정산 이력을 먼저 확인해 주세요.</div>`
    : settlementError === "settlement_save_failed"
      ? `<div class="error">정산 완료 이력을 저장하지 못했습니다. 기존 이력은 유지됩니다. 같은 버튼을 반복하지 말고 잠시 후 다시 시도해 주세요.</div>`
    : settlementError
      ? `<div class="error">정산 상태를 저장하지 못했습니다. 확인 체크와 관리 권한을 확인해 주세요.</div>`
      : "";
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><meta name="robots" content="noindex,nofollow"/><title>${escapeHtml(appName(env))} · 고급 정산</title><style>*{box-sizing:border-box}body{margin:0;background:#f7f8fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1120px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:24px;padding:20px;margin:12px 0;box-shadow:0 12px 30px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0f766e));color:#fff}.hero p{color:#ccfbf1;line-height:1.6}.filters{display:grid;grid-template-columns:1fr 150px 160px 100px;gap:8px}.filters select,.filters input,.filters button,.weight input{height:44px;border:1px solid #d1d5db;border-radius:14px;background:#fff;padding:0 11px;font:inherit}.filters button,button{background:#111827;color:#fff;border:0;font-weight:1000}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e8edf4;border-radius:19px;padding:15px}.metric span{display:block;color:#64748b;font-size:12px;font-weight:900}.metric b{display:block;font-size:23px;margin-top:4px}.tableWrap{overflow:auto;border:1px solid #e8edf4;border-radius:18px}table{width:100%;border-collapse:collapse;min-width:680px}td,th{border-bottom:1px solid #e8edf4;padding:10px;text-align:left;font-size:13px}.plus{color:#166534;font-weight:700}.minus{color:#b91c1c;font-weight:700}.zero{color:#64748b;font-weight:1000}.weightGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:10px 0}.weight{display:grid;gap:5px;border:1px solid #e5e7eb;border-radius:16px;padding:11px}.weight span{font-weight:1000}.weight small{color:#64748b}.itemGrid{display:grid;gap:9px;margin:10px 0}.itemSplit{border:1px solid #e5e7eb;border-radius:17px;padding:13px}.itemSplit span{display:block;color:#64748b;font-size:12px;margin-top:4px}.checks{display:flex;gap:8px;flex-wrap:wrap;margin-top:9px}.checks label{background:#f8fafc;border-radius:999px;padding:7px 10px;font-size:12px}.btn,button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border-radius:13px;padding:0 12px;text-decoration:none;color:#fff!important;cursor:pointer}.light{background:#eff6ff!important;color:#1e3a8a!important}.note,.copy,.ok,.error{border-radius:16px;padding:12px;line-height:1.6}.note,.copy{background:#f8fafc;border:1px solid #e5e7eb;color:#475467;overflow-wrap:anywhere}.ok{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46}.error{background:#fef2f2;border:1px solid #fecaca;color:#991b1b}.muted{color:#64748b;line-height:1.6}.complete{display:grid;gap:8px}.complete input[type=text]{width:100%;border:1px solid #cbd5e1;border-radius:14px;padding:11px;font:inherit}@media(max-width:760px){.wrap{padding:12px}.filters{grid-template-columns:1fr}.btn,button{width:100%;margin:4px 0}.checks{display:grid}.hero h1{font-size:25px}}</style></head><body>${renderUnifiedNav("settlement", { month, householdId: selected.id, householdName: householdChoiceLabelV229118(selected, access.households) || selected.name, role: String(selected.role || "") })}<main class="wrap">${message}${error}${refundParts?.flashHtml || ""}<section class="hero"><h1>고급 정산</h1><p>${escapeHtml(selected.name || "가계부")} · 동일, 비율, 인원수, 품목별 참여자 중 실제 모임 규칙에 맞는 방식을 선택하세요.</p><form class="filters" method="get" action="/settlement-summary"><select name="household_id">${opts}</select><input type="month" name="month" value="${escapeHtml(month)}"/><select name="mode" aria-label="정산 방식">${modeOptions}</select><button type="submit">조회</button>${keepAll}</form></section>${treasurerCard}${marks ? `${statusCard}<section class="card"><h2>${escapeHtml(modeLabel)} 설정</h2><p class="abLinkRow">${refundLink}</p><p class="note">${refundNotice}</p>${renderSettlementConfig({ mode, members, rows, weights, itemParticipants, month, householdId: selected.id, people: model.people, extraHidden: keepAll })}</section>${refundParts?.sectionHtml || ""}<section class="grid"><div class="metric"><span>정산 대상 지출</span><b>${numberWithCommas(model.totalExpense)}원</b></div><div class="metric"><span>참여자</span><b>${numberWithCommas(model.participantCount)}명</b></div><div class="metric"><span>평균 부담</span><b>${numberWithCommas(model.share)}원</b></div><div class="metric"><span>지출 건수</span><b>${numberWithCommas(model.itemCount)}건</b></div><div class="metric"><span>송금 제안</span><b>${numberWithCommas(model.transfers.length)}건</b></div>${refundParts?.metricHtml || ""}</section>${model.unknownPaid ? `<section class="card"><div class="error">지출자 미지정 ${numberWithCommas(model.unknownPaid)}원은 정산에서 제외했습니다. 기록 화면에서 지출자를 지정한 뒤 다시 계산하세요.</div></section>` : ""}<section class="card"><h2>참여자별 정산</h2><div class="tableWrap abStackWrap"><table class="abStackTable"><thead><tr><th>참여자</th><th>낸 금액</th><th>부담액</th><th>정산 상태</th></tr></thead><tbody>${renderSettlementRows(model)}</tbody></table></div></section><section class="card"><h2>송금 횟수를 줄인 제안</h2><div class="tableWrap abStackWrap"><table class="abStackTable"><thead><tr><th>보낼 사람</th><th>받을 사람</th><th>금액</th></tr></thead><tbody>${renderTransferRows(model.transfers)}</tbody></table></div><p class="muted">받을 금액과 보낼 금액을 큰 순서로 맞춰 불필요한 교차 송금을 줄였습니다. 실제 송금 전에 참여자와 금액을 확인하세요.</p></section><section class="card"><h2>공유 문구</h2><div class="copy" id="settlementCopy">${escapeHtml(selected.name || "가계부")} ${escapeHtml(month)} 정산<br/>${refundNotice}<br/>방식: ${escapeHtml(modeLabel)}<br/>총 지출: ${numberWithCommas(model.totalExpense)}원${settled.done.length ? (showAll ? `<br/>※ 정산 완료한 ${settledCountTextV229173(settled.done)}까지 넣은 참고용 계산이에요. 이미 주고받은 돈이 들어 있어요.` : ` (정산 완료한 ${settledCountTextV229173(settled.done)} 뺌)`) : ""}<br/>참여자: ${numberWithCommas(model.participantCount)}명<br/><br/>${escapeHtml(transferText).replace(/\n/g, "<br/>")}<br/><br/>${escapeHtml(SETTLEMENT_COPY_SIGNATURE_V229192)}</div><p><button type="button" id="copySettlement">문구 복사</button><a class="btn light" href="/app?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(selected.id)}#quick">기록 추가</a></p></section><section class="card"><h2>정산 완료·이력</h2><span id="settlementComplete" style="scroll-margin-top:84px"></span><p class="note">${refundNotice} 완료 이력은 저장 당시 일반 정산 결과입니다. 과거 이력은 다시 계산하거나 변경하지 않습니다.</p>${canComplete && completeBlocked ? `<p class="note">${completeBlocked}</p>` : canComplete ? `<form class="complete" method="post" action="/my/settlement/save"><input type="hidden" name="household_id" value="${escapeHtml(selected.id)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="mode" value="${escapeHtml(mode)}"/>${completionHidden}<input type="text" name="note" placeholder="예: 7월 여행 정산 완료" maxlength="160"/><label><input type="checkbox" name="confirmed" value="yes" required/> ${refundParts?.confirmText || "참여자와 환급 미리보기 계산이 포함되지 않은 금액을 확인했고 완료 이력으로 저장합니다."}</label>${completeHint}<button type="submit">정산 완료로 저장</button></form>` : `<p class="note">소유자·관리자가 완료 상태를 저장할 수 있습니다.</p>`}${unlistedNote}${renderSettlementHistory(history)}</section><section class="card"><h2>공동 생활비·정산 참고 계산표</h2><p class="note">소득·이용량·합의 비율 비교나 중도 입퇴거 일할 계산이 필요할 때 공개 계산표에서 바로 비교할 수 있습니다.</p><p><a class="btn light" href="/shared-living-cost-rules">공동 생활비 4가지 분담 계산표</a><a class="btn light" href="/roommate-shared-ledger">중도 입퇴거 일할 계산표</a><a class="btn light" href="/group-accountbook">공동 가계부·모임 정산 가이드</a></p></section>` : marksFailedCard}</main><script>(function(){var b=document.getElementById('copySettlement'),box=document.getElementById('settlementCopy');if(!b||!box)return;b.addEventListener('click',function(){var text=box.innerText;var done=function(){b.textContent='복사됨';};if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done);else{window.prompt('복사하세요',text);}});})();</script></body></html>`);
}

async function handleMeetingArchiveGuidePage(request, env, url) {
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${escapeHtml(appName(env))} · 모임 보관 가이드</title><style>body{margin:0;background:#f8fafc;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:960px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:24px;padding:22px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#7c3aed));color:#fff}.hero p{color:#ede9fe;line-height:1.65}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.box{background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:16px}.box p{color:#64748b;line-height:1.6}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 12px;margin:3px}.note{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:16px;padding:13px;line-height:1.6}</style></head><body><main class="wrap"><section class="hero"><h1>모임 종료·보관 가이드</h1><p>단발성 모임이나 여행 가계부는 정산 후 삭제보다 보관을 권장합니다. 기록을 남기되, 추가 입력을 막는 방식은 권한 조정으로 운영합니다.</p><p><a class="btn" href="/my/households">가계부 전환·참여</a><a class="btn" href="/settlement-summary">정산 요약</a></p></section><section class="grid"><div class="box"><h2>1. 정산 완료</h2><p>/settlement-summary에서 참여자별 금액과 송금 제안을 확인합니다.</p></div><div class="box"><h2>2. 백업</h2><p>/backup에서 CSV 또는 JSON 백업을 받은 뒤 종료 처리를 진행합니다.</p></div><div class="box"><h2>3. 권한 조정</h2><p>owner/admin이 참여자를 viewer로 바꾸면 조회는 가능하고 추가 입력은 제한됩니다.</p></div><div class="box"><h2>4. 이름 정리</h2><p>가계부 이름 앞에 [종료] 또는 [보관]을 붙여 실사용 장부와 구분합니다.</p></div></section><section class="card"><h2>운영 원칙</h2><div class="note">이번 버전은 별도 보관 테이블을 만들지 않습니다. 기존 권한 구조와 가계부 범위 안전성을 유지하면서 “정산 완료 후 viewer 전환 + 이름 변경 + 백업” 흐름으로 관리합니다.</div></section></main></body></html>`);
}

async function handleDuplicateSafetyPage(request, env, url) {
  const adminOk = await verifyAdminSession(request, env);
  if (!adminOk) return redirectResponse("/admin-view");
  return htmlResponse(renderDuplicateSafetyHtml(env));
}

// V22.9.78 N-18: 저장된 예약 실행 요약 한 줄. 값은 recordScheduledRun 이 거른 건수·짧은 코드뿐이다.
function renderScheduledRunRow(run = {}) {
  const kst = (iso) => { const ms = Date.parse(iso); return Number.isFinite(ms) ? new Date(ms + 9 * 3600000).toISOString().slice(0, 16).replace("T", " ") : ""; };
  const statusLabel = { ok: "정상", partial: "일부 남음", error: "오류" }[run.status] || "오류";
  const statusClass = run.status === "ok" ? "ok" : run.status === "partial" ? "warn" : "bad";
  const reasonLabel = { page_cap: "읽기 한도", budget: "호출 한도", error: "오류", report_queue: "스냅숏 대기", remaining: "남은 규칙" };
  const count = (value) => numberWithCommas(Number(value || 0));
  const r = run.recurring || {};
  const recurring = !run.recurring ? "-" : r.error ? `오류 ${r.error}` : r.skipped_run ? "다른 실행이 처리 중이라 건너뜀"
    : `적용 ${count(r.applied)} · 건너뜀 ${count(r.skipped)} · 실패 ${count(r.failed)} · 남음 ${count(r.remaining)} · ${count(r.pages)}쪽${r.partial_reason ? ` · ${reasonLabel[r.partial_reason] || r.partial_reason}` : ""}`;
  // V22.9.183: 매달 같은 예산 단계(cron/monthly-budget-fill-v229183.js) — 넣을 날이 된 가계부가 없던 날은 ‘넣을 곳 없음’, 칸이 없던 예전 기록은 ‘-’ 이다.
  const b = run.budgets || {};
  const budgets = !run.budgets ? "-" : b.error ? `오류 ${b.error}` : b.skipped_run ? "다른 실행이 처리 중이라 건너뜀"
    : !Number(b.due || 0) ? (b.left ? "다음 실행으로 넘김" : "넣을 곳 없음")
    : `넣음 ${count(b.filled)} · 이미 있음 ${count(b.kept)}${Number(b.off || 0) > 0 ? ` · 꺼짐 ${count(b.off)}` : ""}${Number(b.gone || 0) > 0 ? ` · 지운 가계부 ${count(b.gone)}` : ""}${Number(b.failed || 0) > 0 ? ` · 읽지 못한 값 ${count(b.failed)}` : ""}${b.left ? " · 다음 실행에 이어서" : ""}`;
  const p = run.reports || {};
  const reports = !run.reports ? "-" : p.error ? `오류 ${p.error}` : p.skipped_run ? "다른 실행이 처리 중이라 건너뜀"
    : `생성 ${count(p.generated)} · 실패 ${count(p.failed)}${Number(p.retry_queued || 0) > 0 ? ` · 다시 넣음 ${count(p.retry_queued)}` : ""}${Number(p.gave_up || 0) > 0 ? ` · 그만둠 ${count(p.gave_up)}` : ""}`;
  // V22.9.131: ‘다시 넣음’ = 확정 생성이 실패해 다음 실행이 다시 만들 범위, ‘그만둠’ = 세 번 다시 해도 실패해 그만둔 가계부(그 기간은 미리 보기로 남는다).
  // V22.9.95: 판(이 실행을 돌린 앱 판)과 남은 범위(자동 리포트가 이번 실행에 다 못 돈 범위 수, 칸이 없던 기록은 ‘-’)를 따로 보인다.
  const version = run.version || "-";
  const pending = !run.reports || p.error || p.pending_scopes === undefined ? "-" : count(p.pending_scopes);
  const c = run.cleanup || {};
  // V22.9.95 R-12: 지운 감사 기록 수를 붙인다(0 이면 ‘완료’만). 더 남았으면 다음 실행이 잇는다.
  const audited = Number(c.audit_deleted || 0) > 0 ? ` · 감사 ${count(c.audit_deleted)}건` : "";
  const cleanup = !run.cleanup ? "-" : c.error ? `오류 ${c.error}${audited}` : c.skipped ? "건너뜀" : `완료${audited}${c.audit_more ? " · 다음 실행에 이어서" : ""}`;
  return `<tr><td>${escapeHtml(kst(run.started_at))}</td><td>${escapeHtml(version)}</td><td class="${statusClass}">${statusLabel}</td><td>${escapeHtml(recurring)}</td><td>${escapeHtml(budgets)}</td><td>${escapeHtml(reports)}</td><td>${escapeHtml(pending)}</td><td>${escapeHtml(cleanup)}</td><td>${escapeHtml((run.errors || []).join(", ") || "-")}</td></tr>`;
}

async function handleOpsDashboardPage(request, env, url) {
  const adminOk = await verifyAdminSession(request, env);
  if (!adminOk) return redirectResponse("/admin-view");
  // V22.9.154 관리 화면: 관리 틀 메뉴에 ‘운영 대시보드’ 가 따로 있어 그 항목을 켠다(예전에는 운영센터와 같은 이름을 넘겼다).
  const title = escapeHtml(appName(env));
  const snap = buildOpsSnapshot(env);
  const traffic = snap.traffic || {};
  const skill = snap.skill || {};
  const events = snap.events || {};
  const errCount = Number((events.bySeverity || {}).error || 0);
  const warnCount = Number((events.bySeverity || {}).warn || 0);
  const skillRows = (skill.recent || []).slice(0, 12).map((e) => `<tr><td>${escapeHtml(e.at)}</td><td>${escapeHtml(e.kind)}</td><td>${escapeHtml(maskKey(e.user_key || ""))}</td><td>${escapeHtml(e.utterance || "")}</td><td>${escapeHtml(e.detail || "")}</td></tr>`).join("") || `<tr><td colspan="5">최근 카카오 발화 이벤트가 없습니다.</td></tr>`;
  const opsRows = (events.recent || []).slice(0, 16).map((e) => `<tr><td>${escapeHtml(e.at)}</td><td>${escapeHtml(e.severity)}</td><td>${escapeHtml(e.kind)}</td><td>${escapeHtml(e.method)}</td><td>${escapeHtml(e.path)}</td><td>${escapeHtml(e.detail)}</td></tr>`).join("") || `<tr><td colspan="6">최근 운영 이벤트가 없습니다.</td></tr>`;
  const trafficRows = (traffic.recent || []).slice(0, 12).map((e) => `<tr><td>${escapeHtml(e.at)}</td><td>${escapeHtml(e.kind)}</td><td>${escapeHtml(e.method)}</td><td>${escapeHtml(e.path)}</td><td>${escapeHtml(e.detail)}</td></tr>`).join("") || `<tr><td colspan="5">최근 제한 이벤트가 없습니다.</td></tr>`;
  // V22.9.78 N-18: 예약 실행 요약은 설정 키에 남아 다른 인스턴스·재시작 뒤에도 보인다. 읽지 못하면 그렇다고만 보인다.
  let runLog = null;
  try { runLog = await readScheduledRunLog(env); } catch (_) { runLog = null; }
  // V22.9.95: 표에 판·남은 범위 열을 더했다(V22.9.183 매달 예산 열까지 아홉 칸). 표 아래에 감사 기록 보존 기간(AUDIT_RETENTION_DAYS, 잘못된 값이면 기본)을 적는다.
  const runRows = !runLog ? `<tr><td colspan="9">예약 실행 기록을 불러오지 못했어요.</td></tr>`
    : runLog.entries.map(renderScheduledRunRow).join("") || `<tr><td colspan="9">${runLog.invalid ? "저장된 예약 실행 기록이 깨져 있어요. 다음 예약 실행이 새로 씁니다." : "아직 저장된 예약 실행 기록이 없어요."}</td></tr>`;
  const auditKeep = auditRetentionDaysV22995(env);
  const status = errCount ? "주의" : warnCount ? "관찰" : "정상";
  const statusClass = errCount ? "bad" : warnCount ? "warn" : "ok";
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${title} · 운영 대시보드</title><style>*,*:before,*:after{box-sizing:border-box}body{margin:0;background:#f8fafc;color:#101828;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif;letter-spacing:-.025em}.wrap{max-width:1180px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:24px;padding:20px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#1d4ed8));color:#fff}.hero p{color:#dbeafe;line-height:1.65}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}.box{background:#fff;border:1px solid #e8edf4;border-radius:20px;padding:15px}.box span{display:block;color:#64748b;font-size:12px;font-weight:900}.box b{display:block;margin-top:6px;font-size:25px}.ok{color:#166534}.warn{color:#b45309}.bad{color:#b91c1c}td.ok,td.warn,td.bad{white-space:nowrap}.scroll{overflow:auto;border:1px solid #e8edf4;border-radius:18px;background:#fff}table{width:100%;border-collapse:collapse;min-width:780px}td,th{border-bottom:1px solid #e8edf4;padding:10px;text-align:left;font-size:13px;vertical-align:top}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 12px;margin:3px}.btn.light{background:#eff6ff;color:#1e3a8a}.note{color:#64748b;line-height:1.6}.badge{display:inline-flex;border-radius:999px;padding:7px 11px;background:#eff6ff;color:#1e3a8a;font-size:12px;font-weight:1000}@media(max-width:760px){.wrap{padding:12px}.hero h1{font-size:25px}table{min-width:680px}}</style></head><body>${renderUnifiedNav("ops-dashboard", { showOps: true })}<main class="wrap"><section class="hero"><span class="badge">${escapeHtml(APP_VERSION)}</span><h1>운영 대시보드</h1><p>최근 오류, 과도 요청 제한, 카카오 발화 이벤트를 한 화면에서 확인합니다. 예약 실행 요약 말고는 장기 저장을 하지 않는 인스턴스 메모리 기반 운영 패널입니다.</p><p><a class="btn light" href="/operation-center">운영센터</a><a class="btn light" href="/ops-monitor">종합 관제 · 사용량과 이력</a><a class="btn light" href="/admin/supporters">후원자 관리</a><a class="btn light" href="/ops-traffic">트래픽</a><a class="btn light" href="/ops-duplicates">중복 방어</a><a class="btn light" href="/skill-ops">스킬 운영</a><a class="btn light" href="/ops-snapshot.json">JSON 스냅샷</a></p></section><section class="grid"><div class="box"><span>현재 인스턴스의 관측 상태</span><b class="${statusClass}">${status}</b></div><div class="box"><span>최근 오류</span><b>${numberWithCommas(errCount)}</b></div><div class="box"><span>최근 경고</span><b>${numberWithCommas(warnCount)}</b></div><div class="box"><span>Traffic 활성 버킷</span><b>${numberWithCommas(traffic.activeBuckets || 0)}</b></div><div class="box"><span>Skill 활성 버킷</span><b>${numberWithCommas(skill.activeBuckets || 0)}</b></div><div class="box"><span>쓰기 제한 기준</span><b>${numberWithCommas(snap.limits.traffic_guard_limit)}/분</b></div></section><section class="card"><h2>최근 예약 실행</h2><div class="scroll"><table><thead><tr><th>시작(KST)</th><th>판</th><th>상태</th><th>정기 반영</th><th>매달 예산</th><th>자동 리포트</th><th>남은 범위</th><th>기록 정리</th><th>오류 코드</th></tr></thead><tbody>${runRows}</tbody></table></div><p class="note">매일 예약 실행(정기 반영·매달 같은 예산·자동 리포트·기록 정리)의 결과 요약입니다. 저장소에 최근 14번까지 남아 인스턴스가 바뀌어도 보입니다. 기록 정리의 ‘감사 n건’은 보존 기간(${auditKeep.days}일${auditKeep.invalid ? ", AUDIT_RETENTION_DAYS 값이 잘못돼 기본값" : ""})이 지나 지운 거래 변경 감사 기록 수입니다.</p></section><section class="card"><h2>최근 운영 이벤트</h2><div class="scroll"><table><thead><tr><th>시간</th><th>등급</th><th>종류</th><th>Method</th><th>Path</th><th>상세</th></tr></thead><tbody>${opsRows}</tbody></table></div><p class="note">안전모드 전환, 서버 오류, 예약 실행 오류, 과도 요청 제한이 여기에 표시됩니다.</p></section><section class="card"><h2>최근 과도 요청 제한</h2><div class="scroll"><table><thead><tr><th>시간</th><th>종류</th><th>Method</th><th>Path</th><th>상세</th></tr></thead><tbody>${trafficRows}</tbody></table></div></section><section class="card"><h2>최근 카카오 발화 이벤트</h2><div class="scroll"><table><thead><tr><th>시간</th><th>종류</th><th>User Key</th><th>발화</th><th>상세</th></tr></thead><tbody>${skillRows}</tbody></table></div></section></main></body></html>`);
}

async function handleTrafficOpsPage(request, env, url) {
  const adminOk = await verifyAdminSession(request, env);
  if (!adminOk) return redirectResponse("/admin-view");
  const title = escapeHtml(appName(env));
  const traffic = getTrafficOpsSnapshot();
  const skill = getSkillOpsSnapshot();
  const trafficRows = traffic.recent.map((e) => `<tr><td>${escapeHtml(e.at)}</td><td>${escapeHtml(e.kind)}</td><td>${escapeHtml(e.method)}</td><td>${escapeHtml(e.path)}</td><td>${escapeHtml(e.detail)}</td></tr>`).join("") || `<tr><td colspan="5">최근 제한 이벤트가 없습니다.</td></tr>`;
  const skillKind = Object.entries(skill.byKind || {}).map(([k,v]) => `<span>${escapeHtml(k)} ${numberWithCommas(v)}건</span>`).join("") || "<span>스킬 이벤트 없음</span>";
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${title} · 트래픽 운영</title><style>body{margin:0;background:#f8fafc;color:#101828;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1160px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:24px;padding:20px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#7c2d12));color:#fff}.hero p{color:#fed7aa;line-height:1.65}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}.box{background:#f8fafc;border:1px solid #e8edf4;border-radius:18px;padding:14px}.box b{display:block;font-size:24px;margin-top:5px}.chips{display:flex;gap:8px;flex-wrap:wrap}.chips span{border-radius:999px;padding:7px 10px;background:#eef2ff;color:#3730a3;font-size:12px;font-weight:900}.scroll{overflow:auto;border:1px solid #e8edf4;border-radius:18px}table{width:100%;border-collapse:collapse;background:#fff;min-width:760px}td,th{border-bottom:1px solid #e8edf4;padding:10px;text-align:left;font-size:13px}.note{color:#64748b;line-height:1.6}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 12px;margin:3px}.btn.light{background:#eff6ff;color:#1e3a8a}</style></head><body><main class="wrap"><section class="hero"><h1>트래픽 운영센터</h1><p>쓰기 요청과 카카오 스킬 요청의 과도 호출을 1차로 방어하고, 최근 제한 이벤트를 확인합니다.</p><p><a class="btn light" href="/operation-center">운영센터</a><a class="btn light" href="/skill-ops">스킬 운영</a><a class="btn light" href="/deployment-check">배포점검</a></p></section><section class="grid"><div class="box"><span>Traffic 활성 버킷</span><b>${numberWithCommas(traffic.activeBuckets)}</b></div><div class="box"><span>Traffic 제한 이벤트</span><b>${numberWithCommas(traffic.recent.length)}</b></div><div class="box"><span>Skill 활성 버킷</span><b>${numberWithCommas(skill.activeBuckets)}</b></div><div class="box"><span>쓰기 제한 기준</span><b>${numberWithCommas(boundedRuntimeNumber(env.TRAFFIC_GUARD_LIMIT, 240, 20, 10000))}/분</b></div></section><section class="card"><h2>스킬 이벤트 요약</h2><div class="chips">${skillKind}</div><p class="note">인스턴스 메모리 기반 임시 상태입니다. 장기 통계가 필요하면 다음 단계에서 Supabase 운영 로그 테이블 또는 외부 로그 저장소로 분리합니다.</p></section><section class="card"><h2>최근 과도 요청 제한</h2><div class="scroll"><table><thead><tr><th>시간</th><th>종류</th><th>Method</th><th>Path</th><th>상세</th></tr></thead><tbody>${trafficRows}</tbody></table></div></section></main></body></html>`);
}

async function handleBrandKitPage(request, env, url) {
  const title = escapeHtml(appName(env));
  const slogan = "말하면 알아서 정리되는 우리집 가계부";
  const review = [
    "말해가계부는 카카오톡에서 지출·수입을 간단히 기록하고, 가족/모임 가계부를 함께 확인할 수 있는 생활비 기록 도우미입니다.",
    "사용자가 봇에게 직접 보낸 명령어와 가계부 기록에 필요한 데이터만 처리합니다.",
    "정기지출, 예산, 최근 기록, 월별 요약은 사용자 웹 화면에서 직접 확인하고 관리할 수 있습니다.",
  ];
  const avoid = ["카카오가계부", "카톡가계부", "공식가계부", "AI은행", "투자비서", "대출도우미"].map((x) => `<span>${escapeHtml(x)}</span>`).join("");
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${title} · 브랜드 가이드</title><style>*,*:before,*:after{box-sizing:border-box}body{margin:0;background:linear-gradient(180deg,#fff9d9,#f8fafc 48%,#eef2f7);color:#101828;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif;letter-spacing:-.025em}.wrap{max-width:1060px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:28px;padding:22px;margin:14px 0;box-shadow:0 18px 44px rgba(15,23,42,.075)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#f59e0b));color:#fff}.hero p{color:#fff7ed}.logo{width:112px;height:112px;border-radius:30px;background:#fff7d6;border:8px solid #111827;display:grid;place-items:center;font-size:48px;box-shadow:inset 0 -12px 0 rgba(245,158,11,.22)}.brand{display:flex;gap:18px;align-items:center;flex-wrap:wrap}.brand h1{font-size:42px;margin:0;letter-spacing:-.08em}.muted{color:#667085;line-height:1.65}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.chip{display:flex;gap:8px;flex-wrap:wrap}.chip span{border-radius:999px;padding:8px 12px;background:#f1f5f9;border:1px solid #e8edf4;font-weight:900;font-size:13px}.bad span{background:#fee2e2;color:#991b1b;border-color:#fecaca}textarea{width:100%;min-height:150px;border:1px solid #cbd5e1;border-radius:18px;padding:14px;font:inherit;line-height:1.6}@media(max-width:760px){.grid{grid-template-columns:1fr}.brand h1{font-size:32px}}</style></head><body><main class="wrap"><section class="hero"><div class="brand"><div class="logo">📒</div><div><h1>${title}</h1><p>${escapeHtml(slogan)}</p></div></div></section><section class="grid"><div class="card"><h2>브랜드 톤</h2><div class="chip"><span>직관적</span><span>친근함</span><span>가족 생활비</span><span>기록 도우미</span><span>비금융사</span></div><p class="muted">서비스 설명은 투자/대출/금융 조언이 아니라 생활비 기록과 공동 가계부 관리로 표현합니다.</p></div><div class="card"><h2>로고 방향</h2><p class="muted">둥근 장부, 차곡차곡 쌓이는 동전, 체크 표시를 조합합니다. 카카오 말풍선이나 카카오 공식 CI처럼 보이는 형태는 피합니다.</p></div></section><section class="card"><h2>심사 문구 초안</h2><textarea readonly>${escapeHtml(review.join("\\n\\n"))}</textarea></section><section class="card"><h2>피해야 할 이름/표현</h2><div class="chip bad">${avoid}</div><p class="muted">카카오 공식 서비스로 오인될 수 있는 명칭, 금융회사·투자·대출처럼 보이는 표현은 사용하지 않습니다.</p></section></main></body></html>`);
}

async function handleDataPolicyPage(request, env, url) {
  const title = escapeHtml(appName(env));
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${title} · 개인정보 안내</title><style>body{margin:0;background:#f8fafc;color:#101828;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:900px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:24px;padding:22px;margin:14px 0;box-shadow:0 14px 34px rgba(15,23,42,.055)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0f766e));color:#fff}.hero p{color:#d1fae5}.muted{color:#667085;line-height:1.7}li{margin:8px 0}.ok{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:18px;padding:14px;line-height:1.65}</style></head><body><main class="wrap"><section class="hero"><h1>개인정보·데이터 안내</h1><p>${title}는 봇에게 직접 보낸 명령어와 가계부 기록에 필요한 데이터만 처리합니다.</p></section><section class="card"><h2>처리하는 데이터</h2><ul><li>사용자가 입력한 수입·지출 기록</li><li>가계부 이름, 참여자 권한, 초대코드</li><li>가계부 안 표시명, 예산, 분류 키워드, 정기지출 설정</li><li>카카오 봇 사용자키, 그룹방 연결키 같은 식별키</li></ul></section><section class="card"><h2>하지 않는 것</h2><div class="ok">단톡방 전체 대화를 읽거나 학습하지 않습니다.<br/>봇에게 전달된 명령어와 기록 요청만 처리합니다.<br/>카카오 공식 서비스로 오인되도록 표현하지 않습니다.</div></section><section class="card"><h2>보관 기간과 삭제</h2><p class="muted">입력한 기록과 설정값은 <b>가계부를 이용하는 동안 보관</b>합니다. 사용자가 웹 화면에서 직접 수정·삭제할 수 있고, 삭제한 기록은 서비스에서 제거됩니다. 가계부 나가기는 참여 권한을 종료하고 공동 거래 이력은 보존합니다. 가계부 소유자의 영구 삭제는 해당 가계부의 거래·관련 설정을 삭제합니다. 계정 자체 탈퇴·삭제는 온라인에서 제공하지 않으며 문의 경로를 통해 요청해야 합니다. 카카오 발화 원문은 기록 처리에 필요한 범위에서만 저장하며 같은 기준으로 관리합니다. 백업으로 내려받은 파일은 사용자가 직접 보관·관리합니다. 참여자 권한과 표시명은 관리자 또는 가계부 설정 화면에서 관리합니다.</p></section></main></body></html>`);
}
// @build:exports-start
export {
  SETTLEMENT_SAVED_MSG_V229173, buildSettlementModel, handleBrandKitPage,
  handleBudgetAlertGuidePage, handleBudgetAlertPolishPage, handleDuplicateSafetyPage,
  handleHouseholdCreateJoinGuidePage, handleMeetingArchiveGuidePage,
  handleMeetingHouseholdTemplatePage, handleOpsDashboardPage, handleReleaseCandidateCheckPage,
  handleSettlementHistorySave, handleSettlementSummaryPage, handleTrafficOpsPage,
  isSettingsVersionConflictV229158, markSettlementRowsV229173, parseSettlementConditions,
  readSettlementHistoryV229158, renderSettlementRows, renderTransferRows,
  settlementAllocationFormulaV229148, settlementBaseParticipant, settlementCompletedDayKst,
  settlementConditionPairs, settlementConditionQuery, settlementDuplicateCompletionV229148,
  settlementHistoryForSave, settlementHistoryKey, settlementHistoryWriteUncertainV229158,
  settlementJustCompletedV229173, settlementPreviewDigest, settlementRoleAllowed,
  writeSettlementHistoryV229158,
};
// @build:exports-end
