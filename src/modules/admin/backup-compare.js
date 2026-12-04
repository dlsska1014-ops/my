// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { APP_VERSION } from "../public/site-config.js";
import { safeError } from "../runtime/leases.js";
import { htmlResponse, jsonResponse, redirectResponse } from "../runtime/http.js";
import { verifyAdminSession } from "../auth/crypto-admin-session.js";
import { normalizeTransactionType } from "./transactions-households.js";
import { fetchCustomCategories } from "../settings/categories-keywords.js";
import { fetchReservePlans } from "../settings/reserve-plans.js";
import {
  adminExactCountV229154, fetchAdminHouseholds, fetchAdminRows, fetchAdminRowsRange,
  fetchHouseholdMembers, fetchPostgrestRows, fetchRowsByPlainIds, isRowLimitExceededError,
  isRowsChangedDuringReadError, withRequestedAdminHouseholdsV229154,
} from "../data/households-members-rows.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import { refundLinksEnabled } from "../domain/refund-links.js";
import { fetchRefundLinksForBackup } from "../features/settlement-refund-links.js";
import { householdChoiceLabelV229118 } from "../my/access-control.js";
import { fetchBudgets, fetchRecurringStrict } from "../domain/budgets.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
import {
  adminChooserHrefV229155, adminHouseholdChoiceV229156, adminRequestHouseholdChoiceV229156,
  renderAdminLedgerChooserV229155,
} from "./admin-home-v229155.js";
// @build:imports-end

function backupJsonResponse(body, filename) {
  return new Response(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}

function backupScopeParams(month, householdId) {
  const qs = new URLSearchParams();
  qs.set("month", month);
  if (householdId) qs.set("household_id", householdId);
  return qs.toString();
}

// V22.9.76 감사 E-16: 백업센터의 "전체 가계부 백업"은 고른 한 달 치만 담았다. 선택한 가계부의 전체 기간 백업
// (모든 달의 거래·예산, 거래 ADMIN_FULL_BACKUP_ROW_LIMIT 건까지)을 따로 두고, 한 달만 담는 단추에는 그 달을 적는다.
// 모든 가계부를 한꺼번에 담는 백업은 가계부마다 읽기가 다섯 번씩 늘어 요청 한도(50회)에 걸리므로 계속 한 달 단위다.
// 전체 기간 백업의 요청 수: 가계부 1 + 거래 쪽수(1,000건당 1, 최대 16) + 참여자·예산·정기·분류·적립 5~6.
// V22.9.153: 거래를 여러 쪽으로 읽으면 읽기 앞뒤 바뀜 표식 2번이 더해진다(한 쪽이면 1번 — fetchStableRowsV229131). 거래는 부속 자료 다음에 읽고,
// 남은 몫으로 끝까지 읽을 수 없는 크기는 쪽을 읽기 전에 413 으로 알린다(buildBackupPayload).
const ADMIN_FULL_BACKUP_ROW_LIMIT = 15000;
// V22.9.79 감사 E-16: 남은 두 가지. (1) 만든 파일이 복구 단계(미리보기·비교·후보 고르기)가 받는 크기(8MB, 글자 수)를 넘으면 받아도 쓸 수 없으므로
// 만들지 않는다(거래 15,000건이 긴 메모·원문을 가지면 들여쓴 JSON 이 8MB 를 넘을 수 있었다 → 전체 기간 백업은 들여쓰기 없이 만든다).
// (2) 모든 가계부 백업은 가계부마다 읽기가 7번(별명·참여자·예산·정기·분류 표·분류 설정·적립) 늘어 공통 읽기 3번과 합쳐 가계부 7개부터 요청
// 한도(50회)를 넘는다 — 읽다가 503 으로 끝나지 않게 가계부 5개까지만 받고, 그보다 많으면 읽기 전에 알린다. 전체 기간을 가계부마다 받는 단추와
// 거래가 15,000건을 넘는 가계부를 해마다 나눠 받는 연도별 단추(year=)를 백업센터에 둔다.
// V22.9.156 C: (2)의 ‘모든 가계부’ 백업은 없앴다 — 가계부를 고르지 않은 내보내기는 백업 화면의 가계부 고르기로 간다(가계부 5곳 상한도 함께 뺐다).
const ADMIN_BACKUP_FILE_MAX_CHARS = 8 * 1024 * 1024;
const ADMIN_BACKUP_CENTER_HOUSEHOLD_LINKS = 40;

async function fetchAllBudgetsForBackup(env, householdId) {
  const params = new URLSearchParams();
  params.set("select", "id,household_id,month,category,amount,created_at");
  params.set("household_id", `eq.${householdId}`);
  params.set("order", "month.asc,category.asc,id.asc");
  return fetchPostgrestRows(env, `/rest/v1/accountbook_budgets?${params.toString()}`, { maxRows: 20000 });
}

async function buildBackupPayload(env, { month, householdId, range = "month", year = "" }) {
  const allMonths = range === "all" && !!householdId;
  // V22.9.131 (Codex 점검 2026-11-19 3번): 고른 가계부는 id 로 바로 읽는다. 예전에는 전체 목록(읽기 한 번, 서버가 한 번에 주는 줄 수까지)에서 찾아서,
  // 지워진 가계부의 옛 링크는 가계부 0개·거래 0건인 파일이 정상으로 내려갔고, 목록 범위 밖의 가계부는 거래만 담기고 참여자·예산·정기·분류·적립이 빠졌다.
  // 못 찾으면 파일을 만들지 않는다(backup_household_not_found). 거래가 0건인 가계부는 가계부 1개·거래 0건인 정상 파일이라 둘이 구분된다.
  // V22.9.156 C(추적표 V155:F-7): 가계부를 고르지 않은 ‘모든 가계부’ 한 달 백업(V22.9.76 E-16 — 가계부 5곳까지)은 만들지 않는다. 내보내기 주소는 가계부
  // 없는 요청을 백업 화면의 가계부 고르기로 돌려보내고(handleAdminExportJson), 여기서도 가계부 없이 부르면 아무것도 읽지 않고 멈춘다.
  if (!householdId) throw Object.assign(new Error("백업할 가계부를 고르지 않았습니다."), { code: "backup_household_required" });
  const selectedHouseholds = safeArray(await fetchRowsByPlainIds(env, "households", [householdId], "id,name,invite_code,created_at")).filter((h) => String(h?.id || "") === householdId);
  if (!selectedHouseholds.length) throw Object.assign(new Error("백업할 가계부를 찾지 못했습니다."), { code: "backup_household_not_found" });
  const yearOnly = allMonths && /^20\d{2}$/.test(String(year || "")) ? String(year) : "";
  const membersByHousehold = Object.create(null);
  const budgetsByHousehold = Object.create(null);
  const recurringByHousehold = Object.create(null);
  const categoriesByHousehold = Object.create(null);
  const reservePlansByHousehold = Object.create(null);
  // V22.9.80 T-13: 플래그가 켜져 있으면 전체 기간 백업에 환불 연결(원지출·환급 거래 id 쌍)을 담는다. 플래그가 꺼져 있으면 파일이 예전과 같다.
  const refundLinksByHousehold = allMonths && refundLinksEnabled(env) ? Object.create(null) : null;
  // V22.9.34 감사 S10: 백업은 읽기 실패를 빈 값으로 넣지 않는다. 일부가 빈 백업 파일은 정상처럼 보여
  // 나중에 복원 기준이 되므로, 못 읽은 자료가 있으면 파일을 만들지 않는다.
  // V22.9.77 N-15: 분류·키워드와 구성원 별명도 엄격 조회로 읽는다(예전에는 실패하면 빈 목록이 들어간 파일이 정상으로 나갔다).
  for (const h of selectedHouseholds) {
    membersByHousehold[h.id] = await fetchHouseholdMembers(env, h.id, { strict: true });
    budgetsByHousehold[h.id] = allMonths ? (await fetchAllBudgetsForBackup(env, h.id)).filter((row) => !yearOnly || String(row.month || "").startsWith(`${yearOnly}-`)) : await fetchBudgets(env, h.id, month, { strict: true });
    recurringByHousehold[h.id] = await fetchRecurringStrict(env, h.id);
    categoriesByHousehold[h.id] = await fetchCustomCategories(env, h.id, { strict: true });
    reservePlansByHousehold[h.id] = await fetchReservePlans(env, h.id, { strict: true });
    if (refundLinksByHousehold) refundLinksByHousehold[h.id] = await fetchRefundLinksForBackup(env, h.id);
  }
  // V22.9.153 (Codex 처음 검토 P2): 거래는 가계부마다의 부속 자료를 다 읽은 뒤 마지막에 읽는다. 거래 읽기(fetchStableRowsV229131)가 앞 표식의 건수로 이번
  // 읽기에 드는 호출을 이 요청에 남은 DB 호출 몫과 미리 견줘, 모자라면 쪽을 읽기 전에 ‘너무 크다’(413)로 끝낸다 — 예전 차례(거래 먼저)에서는 바뀜 표식 2번
  // 때문에 거래를 다 읽은 뒤 부속 자료에서 몫이 떨어져 503 이었다(모든 가계부 5개 한 달 11,001건). 참여자·예산·정기·분류·적립은 거래와 따로 읽는다 —
  // 차례와 상관없이 같은 시점의 묶음이 아니다.
  const transactions = allMonths
    ? await fetchAdminRowsRange(env, { householdId, ...(yearOnly ? { start: `${yearOnly}-01-01`, end: `${Number(yearOnly) + 1}-01-01` } : {}), type: "all", limit: ADMIN_FULL_BACKUP_ROW_LIMIT, complete: true, stable: true })
    : await fetchAdminRows(env, { month, householdId, type: "all", stable: true });
  // 연도별 백업은 그해 거래와 이어진 연결만 담는다(한쪽이 다른 해에 있으면 그 id 도 그대로 적는다).
  if (refundLinksByHousehold) {
    const txIds = new Set(transactions.map((row) => String(row?.id || "")));
    for (const hid of Object.keys(refundLinksByHousehold)) refundLinksByHousehold[hid] = refundLinksByHousehold[hid].filter((link) => txIds.has(String(link?.expense_id || "")) || txIds.has(String(link?.refund_id || "")));
  }
  // V22.9.126 FC-27d: 파일에 초대코드와 카카오 사용자 키가 그대로 담겼다. 복구 단계는 이 값들을 쓰지 않으므로(거래만 견주어 저장한다) 파일에서 뺀다.
  // 거래의 source_user_key(카카오 기록의 사용자 키)도 뺀다 — 지금 읽는 칸 목록에는 없어 보통은 복사하지 않지만, 칸이 섞여 와도 파일에 담기지 않게 한다.
  const backupHouseholds = selectedHouseholds.map(({ invite_code: _inviteCode, ...household }) => household);
  const backupMembers = Object.create(null);
  for (const [hid, list] of Object.entries(membersByHousehold)) backupMembers[hid] = safeArray(list).map(({ kakao_user_key: _kakaoUserKey, ...member }) => member);
  const backupTransactions = transactions.some((row) => row && Object.hasOwn(row, "source_user_key")) ? transactions.map(({ source_user_key: _sourceUserKey, ...row }) => row) : transactions;
  // V22.9.79 E-16: 첫·마지막 날짜는 거래 수만큼 정렬하지 않고 한 번 훑어 구한다(1만 5천 건 정렬이 요청 CPU 를 불필요하게 썼다). 값은 같다.
  let firstDate = "", lastDate = "";
  if (allMonths) {
    for (const row of transactions) {
      const date = String(row.transaction_date || "").slice(0, 10);
      if (!date) continue;
      if (!firstDate || date < firstDate) firstDate = date;
      if (!lastDate || date > lastDate) lastDate = date;
    }
  }
  return {
    app: "kakao-accountbook",
    version: APP_VERSION,
    exported_at: new Date().toISOString(),
    scope: allMonths
      ? { month, range: "all", household_id: householdId, household_scope: "selected", ...(yearOnly ? { year: yearOnly } : {}), first_date: firstDate, last_date: lastDate }
      : { month, range: "month", household_id: householdId || "", household_scope: householdId ? "selected" : "all" },
    counts: {
      households: selectedHouseholds.length,
      transactions: transactions.length,
      members: Object.values(membersByHousehold).reduce((a, v) => a + v.length, 0),
      budgets: Object.values(budgetsByHousehold).reduce((a, v) => a + v.length, 0),
      recurring: Object.values(recurringByHousehold).reduce((a, v) => a + v.length, 0),
      categories: Object.values(categoriesByHousehold).reduce((a, v) => a + v.length, 0),
      reserve_plans: Object.values(reservePlansByHousehold).reduce((a, v) => a + v.length, 0),
      ...(refundLinksByHousehold ? { refund_links: Object.values(refundLinksByHousehold).reduce((a, v) => a + v.length, 0) } : {}),
    },
    households: backupHouseholds,
    household_members: backupMembers,
    transactions: backupTransactions,
    budgets: budgetsByHousehold,
    recurring: recurringByHousehold,
    categories: categoriesByHousehold,
    reserve_plans: reservePlansByHousehold,
    ...(refundLinksByHousehold ? { refund_links: refundLinksByHousehold } : {}),
    notes: [
      "이 파일은 백업용 JSON입니다.",
      "민감한 가계부 데이터가 포함될 수 있으므로 외부 공유를 피하세요.",
      "복구 자동 반영 기능은 아직 제공하지 않으며, 운영 안정화를 위해 먼저 내보내기만 제공합니다.",
      yearOnly
        ? `선택한 가계부의 ${yearOnly}년 거래와 예산만 담은 연도별 백업입니다. 다른 해는 해마다 따로 받으세요. 백업센터의 복구 단계는 한 달씩 진행합니다(비교·후보 화면에서 달을 고르세요).`
        : allMonths
        ? "선택한 가계부의 모든 달 거래와 예산을 담은 전체 기간 백업입니다. 백업센터의 복구 단계는 한 달씩 진행합니다(비교·후보 화면에서 달을 고르세요)."
        : `선택한 달(${month})의 거래와 예산만 담은 백업입니다.`,
      ...(refundLinksByHousehold ? ["환불 연결(refund_links)은 원지출·환급 거래 id 쌍입니다. 백업센터의 복구 단계는 기록을 새로 만들기 때문에 연결을 되살리지 않습니다. 복구한 뒤 정산 화면의 ‘환불·환급’에서 다시 연결해 주세요."]
        : !allMonths && refundLinksEnabled(env) ? ["달별 백업에는 환불 연결을 담지 않습니다. 연결 목록까지 보관하려면 가계부를 골라 전체 기간 백업을 받으세요."] : []),
    ],
  };
}

// V22.9.153 (Codex 재검토 P2): 관리자 JSON 백업을 ‘너무 커서’ 만들지 않았을 때의 안내 — 요청한 범위, 실제로 넘은 한도(건수 한도는 그 건수, DB 호출 몫,
// 복구 단계가 받는 8MB), 더 작게 받는 길(이 화면에서 더 나눌 수 없으면 그렇게)을 적는다. 예전에는 한 달 백업도 전체 기간 한도(15,000건)와 ‘연도별
// 백업’ 을, 8MB 를 넘은 한 달 백업에 ‘달별 백업’ 을 말했다.
function adminBackupTooLargeMessageV229153({ householdId = "", range = "month", year = "", month = "", error = null, file = false } = {}) {
  const scope = !householdId ? `모든 가계부의 ${month} 백업` : range === "all" ? (year ? `이 가계부의 ${year}년 백업` : "이 가계부의 전체 기간 백업") : `이 가계부의 ${month} 백업`;
  const limit = Number(error?.limit);
  const reason = file ? "파일이 복구 단계가 받는 크기(8MB)를 넘어"
    : error?.budget || !Number.isFinite(limit) || limit <= 0 ? "거래가 많아 요청 한 번에 읽을 수 있는 양을 넘어" : `거래가 ${numberWithCommas(limit)}건을 넘어`;
  const next = !householdId ? `백업센터에서 가계부를 하나씩 골라 ‘현재 가계부 ${month}만 백업’으로 받아 주세요.`
    : range === "all" ? (year ? `백업센터에서 ${year}년의 달을 하나씩 골라 달별 백업으로 받아 주세요.` : "연도별 백업을 이용해 주세요.")
      : "백업센터에서는 한 달보다 작게 나눠 받을 수 없습니다.";
  return `${scope}은 ${reason} 만들지 않았습니다.${file ? "" : " 일부만 담긴 파일을 내려보내지 않았습니다."} ${next}`;
}

async function handleAdminExportJson(request, env, url) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  // V22.9.156 C(추적표 V155:F-7): 가계부를 고르지 않은 요청(한 달·전체 기간·연도별 모두)은 모든 가계부를 내보내지 않고 백업 화면의 가계부 고르기로
  // 돌려보낸다(V22.9.155 의 /admin/csv·가져오기 이력 CSV 와 같은 꼴 — 고르기 위에 까닭을 알린다). 예전에는 가계부 5곳까지 모든 가계부의 한 달을 담았고
  // (화면 단추는 V22.9.155 부터 없음), 전체 기간은 400 이었다. 가계부 하나의 백업은 그대로다.
  // Codex 처음 검토(P1·P2): 가계부 칸은 모두 모아 다듬는다(adminHouseholdChoiceV229156) — 서로 다른 값이 둘 이상이면 파일을 만들지 않고(가계부·자료를
  // 읽기 전) 고르기로, uuid 는 소문자로 맞춰 대문자로 적은 주소도 그 가계부의 파일이다(예전에는 첫 값의 가계부 파일, 대문자면 404).
  const householdChoice = adminHouseholdChoiceV229156(url.searchParams);
  if (householdChoice.many) return redirectResponse(adminChooserHrefV229155("backup", "", url.searchParams.get("month"), { err: "admin_household_many" }));
  const householdId = householdChoice.id;
  if (!householdId) return redirectResponse(adminChooserHrefV229155("backup", "", url.searchParams.get("month"), { err: "admin_backup_household_required" }));
  const range = url.searchParams.get("range") === "all" ? "all" : "month";
  const yearParam = String(url.searchParams.get("year") || "").trim();
  if (yearParam && (range !== "all" || !/^20\d{2}$/.test(yearParam))) return jsonResponse({ ok: false, error: "invalid_year", message: "연도별 백업은 전체 기간 백업에서 2000년대 연도(예: 2026) 하나만 받을 수 있습니다." }, 400);
  let payload;
  try {
    payload = await buildBackupPayload(env, { month, householdId, range, year: yearParam });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_backup_export_failed", severity: "warn", path: "/admin/export/json", method: "GET", detail: safeError(err) });
    // V22.9.153 (Codex 처음 검토 P2): 건수 한도가 아니라 이 요청의 DB 호출 몫 때문에 끝까지 읽을 수 없는 크기(err.budget)는 그 이유와 더 작게 받는 길을 알린다.
    // V22.9.153 (Codex 재검토 P2): 요청한 범위·실제로 넘은 한도를 함께 적는다(adminBackupTooLargeMessageV229153).
    if (isRowLimitExceededError(err)) return jsonResponse({ ok: false, error: "backup_too_large", message: adminBackupTooLargeMessageV229153({ householdId, range, year: yearParam, month, error: err }) }, 413);
    // V22.9.131: 대상이 없으면 빈 파일 대신 404, 만드는 동안 거래가 바뀌어 겹치거나 빠질 뻔했으면(다시 읽어도 맞지 않음) 409 다.
    if (err?.code === "backup_household_not_found") return jsonResponse({ ok: false, error: "backup_household_not_found", message: "백업할 가계부를 찾지 못해 파일을 만들지 않았습니다. 삭제됐거나 예전에 저장한 주소일 수 있습니다. 백업센터에서 가계부를 다시 골라 주세요." }, 404);
    if (isRowsChangedDuringReadError(err)) return jsonResponse({ ok: false, error: "backup_rows_changed", message: "백업을 만드는 동안 거래가 바뀌어 파일을 만들지 않았습니다. 겹치거나 빠진 파일을 내려보내지 않았습니다. 잠시 뒤 다시 시도해 주세요." }, 409);
    return jsonResponse({ ok: false, error: "backup_read_failed", message: "백업에 넣을 자료 일부를 읽지 못해 파일을 만들지 않았습니다. 잠시 뒤 다시 시도해 주세요." }, 503);
  }
  // 전체 기간 백업은 들여쓰기 없이 만든다(같은 내용에서 약 22% 작고 만드는 시간이 짧다). 복구 단계가 받는 8MB 를 넘는 파일은 만들지 않는다.
  const body = JSON.stringify(payload, null, range === "all" ? 0 : 2);
  if (body.length > ADMIN_BACKUP_FILE_MAX_CHARS) {
    rememberOpsEvent({ kind: "admin_backup_export_failed", severity: "warn", path: "/admin/export/json", method: "GET", detail: `file_too_large:${body.length}` });
    return jsonResponse({ ok: false, error: "backup_too_large", message: adminBackupTooLargeMessageV229153({ householdId, range, year: yearParam, month, file: true }) }, 413);
  }
  const scope = householdId ? "household" : "all";
  return backupJsonResponse(body, `accountbook_backup_${range === "all" ? `all-months${yearParam ? `_${yearParam}` : ""}` : month}_${scope}.json`);
}

// V22.9.155 Codex 처음 검토(P1): 가계부를 고르지 않고 연 파일 화면(백업·가져오기 이력·복구 — target)은 예전에 가장 먼저 만든 가계부를 골라 그렸다.
// 이제 그 화면의 가계부 고르기(관리 틀)를 그린다. 주소에 적힌 가계부가 없으면 예전처럼 ‘다시 선택’ 화면이다.
// Codex 재검토(P2): 주소의 id 는 옛 탭과 같은 다듬기(앞뒤 빈칸 떼기, uuid 꼴이면 소문자 — adminLedgerHouseholdParamV229155)를 거쳐 읽고 견준다.
// V22.9.156 Codex 처음 검토(P1): 가계부 칸은 모두 모아 다듬는다(adminHouseholdChoiceV229156) — 서로 다른 값이 둘 이상이면 어느 가계부도 그리지 않고
// 그 화면의 가계부 고르기로 돌려보내 알린다(예전에는 첫 값의 가계부를 그렸다).
async function selectAdminFileHousehold(env, url, month, target = "backup") {
  const householdChoice = adminHouseholdChoiceV229156(url.searchParams);
  if (householdChoice.many) return { response: redirectResponse(adminChooserHrefV229155(target, "", url.searchParams.get("month"), { err: "admin_household_many" })) };
  const requested = householdChoice.id;
  if (!requested) return { response: htmlResponse(await renderAdminLedgerChooserV229155(env, url, target)) };
  const households = await fetchAdminHouseholds(env, [requested]);
  const selected = households.find((row) => row.id === requested);
  if (selected) return { households, hid: selected.id, selectedHousehold: selected };
  if (requested) {
    const rows = await fetchRowsByPlainIds(env, "households", [requested], "id,name,created_at");
    const household = rows.find((row) => row.id === requested);
    if (household) return { households: [...households, household], hid: household.id, selectedHousehold: household };
  }
  const options = households.map((row) => '<option value="' + escapeHtml(row.id) + '">' + escapeHtml(householdChoiceLabelV229118(row, households) || row.name) + '</option>').join("");
  const form = options ? '<form method="get"><input type="hidden" name="month" value="' + escapeHtml(month) + '"><label>가계부 <select name="household_id" required><option value="">선택해 주세요</option>' + options + '</select></label> <button>선택한 가계부 열기</button></form>' : '<p>선택할 가계부가 없습니다.</p>';
  const response = htmlResponse('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>가계부 다시 선택</title><main><h1>가계부를 다시 선택해 주세요</h1><p>요청한 가계부를 찾지 못해 거래와 파일을 열지 않았습니다.</p>' + form + '</main></html>', requested ? 404 : 200);
  return { response };
}

async function handleBackupCenterPage(request, env, url) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const { households, hid, selectedHousehold, response } = await selectAdminFileHousehold(env, url, month, "backup");
  if (response) return response;
  const rows = await fetchAdminRows(env, { month, householdId: hid, type: "all" });
  const members = hid ? await fetchHouseholdMembers(env, hid) : [];
  const budgets = hid ? await fetchBudgets(env, hid, month) : [];
  // V22.9.79: 고정항목 목록을 못 읽으면 0개가 아니라 '확인 불가'다.
  const recurring = hid ? await fetchRecurringStrict(env, hid).catch(() => null) : [];
  const categories = hid ? await fetchCustomCategories(env, hid) : [];
  const qs = backupScopeParams(month, hid);
  const allQs = backupScopeParams(month, "");
  const fullQs = `${qs}&range=all`;
  // V22.9.79 감사 E-16: 연도별 단추(거래 15,000건 넘는 가계부), 가계부별 전체 기간 단추. V22.9.156 C: ‘모든 가계부 한 달’ 단추와 그 안내는 뺐다(그 주소는
  // 가계부를 고르지 않으면 백업 화면의 가계부 고르기로 돌려보낸다 — handleAdminExportJson).
  const thisYear = Number(currentMonthKst().slice(0, 4));
  const yearLinks = hid ? [0, 1, 2, 3, 4].map((back) => `<a class="btn light" href="/admin/export/json?${escapeHtml(fullQs)}&amp;year=${thisYear - back}">${thisYear - back}년만</a>`).join("") : "";
  const householdLinks = households.slice(0, ADMIN_BACKUP_CENTER_HOUSEHOLD_LINKS).map((h) => `<a class="btn light" href="/admin/export/json?${escapeHtml(backupScopeParams(month, h.id))}&amp;range=all">${escapeHtml(h.name || "가계부")}</a>`).join("");
  // V22.9.154 Codex 처음 검토 P2: 가계부 수는 고르기 목록(맨 처음 + 최근 200곳)의 길이가 아니라 정확한 수로 본다. 셀 수 없으면 목록 길이(‘이상’).
  // V22.9.156: 그 수는 ‘처음 40개만 보여 줍니다’ 안내에만 쓰므로 가계부가 그보다 많을 때만 센다(‘모든 가계부’ 단추를 둘지 가르던 쓰임이 없어졌다).
  const householdTotal = households.length > ADMIN_BACKUP_CENTER_HOUSEHOLD_LINKS ? await adminExactCountV229154(env, "/rest/v1/households?select=id&limit=1") : NaN;
  const householdCountText = Number.isFinite(householdTotal) ? `${numberWithCommas(householdTotal)}개` : `${numberWithCommas(households.length)}개 이상`;
  // Codex 처음 검토(P2): 위 선택 칸은 맨 처음·최근 200곳·지금 가계부만 담아 가계부가 아주 많으면 고를 수 없는 가계부가 생긴다 — 다른 가계부는 찾기가
  // 되는 백업 화면의 가계부 고르기(/backup, 가계부 없이)로 안내한다. 연도 안내도 단추가 주는 해(올해부터 다섯 해)와 그보다 오래된 해를 받는 길을 적는다.
  const chooserHref = adminChooserHrefV229155("backup", "", month);
  const cards = [
    ["거래 기록", `${numberWithCommas(rows.length)}건`, "현재 선택한 월의 수입·지출 데이터"],
    ["참여자", `${numberWithCommas(members.length)}명`, "가계부 구성원 정보"],
    ["예산", `${numberWithCommas(budgets.length)}개`, "월 예산/분류 예산"],
    ["고정항목", recurring ? `${numberWithCommas(recurring.length)}개` : "확인 불가", "반복 기록 설정"],
    ["사용자 분류", `${numberWithCommas(categories.length)}개`, "직접 추가한 분류"],
  ].map(([label, value, desc]) => `<div class="metric"><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b><small>${escapeHtml(desc)}</small></div>`).join("");
  // V22.9.126 FC-26: 복구 단계 요청 본문은 라우터가 64KB 에서 자른다. 15,000건 안내만 있어 큰 백업을 올리면 오류가 났으니 복구에 올릴 크기를 함께 적는다.
  // 3·4단계 단추는 가계부를 싣지 않아 선택 칸이 ‘백업 파일의 가계부’ 로 열린다(2차 검토: 지금 보던 가계부가 미리 골라져 다른 가계부 백업이 한 번 멈췄다).
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>백업센터</title><style>body{margin:0;background:#f6f7fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1120px;margin:0 auto;padding:18px}.hero{background:linear-gradient(135deg,#0f172a,#1d4ed8);color:#fff;border-radius:26px;padding:22px;margin:14px 0;box-shadow:0 18px 40px rgba(15,23,42,.18)}.hero h1{margin:0;font-size:30px}.hero p{line-height:1.6;opacity:.9}.filters{display:flex;gap:8px;flex-wrap:wrap}.filters select,.filters input,.filters button{height:42px;border:1px solid #d1d5db;border-radius:13px;padding:0 12px;background:#fff;font:inherit}.filters button{background:#111827;color:#fff;font-weight:1000}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:15px;box-shadow:0 10px 28px rgba(15,23,42,.055)}.metric span,.metric small{display:block;color:#64748b}.metric b{display:block;font-size:25px;margin:6px 0}.card{background:#fff;border:1px solid #e5e7eb;border-radius:22px;padding:18px;margin:12px 0;box-shadow:0 10px 28px rgba(15,23,42,.055)}.actions{display:flex;gap:8px;flex-wrap:wrap}.stepActions{margin-top:10px;padding-top:10px;border-top:1px solid #e5e7eb}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 13px}.btn.green{background:#059669}.btn.light{background:#eff6ff;color:#1e3a8a}.warn{background:#fff7ed;border:1px solid #fed7aa;border-radius:16px;padding:12px;color:#9a3412;line-height:1.55}@media(max-width:640px){.wrap{padding:12px}.hero h1{font-size:24px}}</style></head><body>${renderUnifiedNav("backup", { month, householdId: hid, role: "admin", scope: "admin" })}<main class="wrap"><section class="hero"><h1>백업센터</h1><p>새 기능을 추가하기 전, 현재 가계부 데이터를 안전하게 내려받아 보관합니다. PC 로컬 저장 구조가 아니라 Supabase 클라우드 데이터를 export합니다.</p><form class="filters" method="get" action="/backup"><select name="household_id">${households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}"${h.id === hid ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name)}</option>`).join("")}</select><input type="month" name="month" value="${escapeHtml(month)}"/><button type="submit">백업 기준 변경</button></form></section><section class="grid">${cards}</section><section class="card"><h2>내보내기</h2><p class="warn">JSON 백업은 거래 기록, 예산, 고정항목, 사용자 분류, 참여자 정보를 함께 담습니다. CSV는 거래 목록 확인/엑셀 검토용입니다. 전체 기간 백업은 선택한 가계부의 모든 달(거래 ${numberWithCommas(ADMIN_FULL_BACKUP_ROW_LIMIT)}건까지)을 보관용으로, ‘${escapeHtml(month)}만’ 단추는 그 달만 담습니다. 거래가 ${numberWithCommas(ADMIN_FULL_BACKUP_ROW_LIMIT)}건을 넘는 가계부는 아래 연도별 단추(${thisYear - 4}~${thisYear}년)로 해마다 받고, 그보다 오래된 해는 위에서 달을 골라 ‘백업 기준 변경’ 뒤 그 달만 받으세요. 아래 복구 단계(2~6)에 올릴 수 있는 파일은 약 64KB까지라, 한 달 백업으로 거래 150건 안팎입니다. 복구할 때는 그 달만 담은 백업을 올리고, 그보다 큰 파일은 보관용으로 두세요. 백업 파일은 가계부마다 따로 만듭니다. 다른 가계부는 <a href="${escapeHtml(chooserHref)}">가계부 고르기</a>에서 주소·가계부 id·회원 번호·이름으로 찾아 고르거나, 아래 ‘가계부별 전체 기간 백업’ 에 단추가 있으면 거기서 받으세요.</p><div class="actions"><a class="btn green" href="/admin/export/json?${escapeHtml(fullQs)}">1. 현재 가계부 전체 기간 백업</a><a class="btn light" href="/admin/export/json?${escapeHtml(qs)}">현재 가계부 ${escapeHtml(month)}만 백업</a><a class="btn light" href="/admin/csv?${escapeHtml(qs)}">거래내역 엑셀용 CSV(${escapeHtml(month)})</a></div>${yearLinks ? `<h3>현재 가계부 연도별 전체 기간 백업</h3><div class="actions">${yearLinks}</div>` : ""}${householdLinks ? `<h3>가계부별 전체 기간 백업</h3><div class="actions">${householdLinks}</div>${households.length > ADMIN_BACKUP_CENTER_HOUSEHOLD_LINKS ? `<p class="muted">가계부가 ${householdCountText}라 처음 ${ADMIN_BACKUP_CENTER_HOUSEHOLD_LINKS}개만 보여 줍니다. 나머지 가계부는 <a href="${escapeHtml(chooserHref)}">가계부 고르기</a>에서 찾아 고른 뒤 받으세요.</p>` : ""}` : ""}<div class="actions stepActions"><a class="btn light" href="/backup/preview">2. 백업 파일 확인</a><a class="btn light" href="/backup/compare?${escapeHtml(allQs)}">3. 중복/충돌 확인</a><a class="btn light" href="/backup/select?${escapeHtml(allQs)}">4. 복구할 항목 고르기</a><a class="btn light" href="/backup/final-check?${escapeHtml(qs)}">5. 복구 전 최종 확인</a><a class="btn light" href="/backup/apply?${escapeHtml(qs)}">6. 선택 항목 복구 실행</a><a class="btn light" href="/backup/import-history?${escapeHtml(qs)}">복구 이력 보기</a><a class="btn light" href="/backup/rollback-candidates?${escapeHtml(qs)}">되돌릴 항목 고르기</a><a class="btn light" href="/backup/rollback-final-check?${escapeHtml(qs)}">되돌리기 전 최종 확인</a></div></section><section class="card"><h2>운영 안전 원칙</h2><ul><li>복구와 되돌리기는 단계별 확인 후 진행합니다. 실제 적용 전에는 반드시 현재 데이터를 먼저 백업하세요.</li><li>백업 파일에는 민감한 가계부 데이터가 포함되므로 외부 공유를 피하세요.</li><li>큰 구조 변경 전에는 이 화면에서 JSON 백업을 먼저 내려받으세요.</li></ul></section></main></body></html>`);
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function safeObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function countObjectArrays(obj) {
  const o = safeObject(obj);
  return Object.values(o).reduce((a, v) => a + (Array.isArray(v) ? v.length : 0), 0);
}

function validateBackupPayloadShape(payload) {
  const errors = [];
  const warnings = [];
  const p = safeObject(payload);
  if (!p || !Object.keys(p).length) errors.push("JSON 객체가 아닙니다.");
  if (p.app !== "kakao-accountbook") warnings.push("app 값이 kakao-accountbook이 아닙니다.");
  if (!String(p.version || "").startsWith("V")) warnings.push("백업 버전 정보가 없습니다.");
  if (!p.exported_at) warnings.push("exported_at 값이 없습니다.");
  if (!safeObject(p.scope).month) warnings.push("백업 기준 월(scope.month)이 없습니다.");
  if (!Array.isArray(p.households)) errors.push("households 배열이 없습니다.");
  if (!Array.isArray(p.transactions)) errors.push("transactions 배열이 없습니다.");
  if (!safeObject(p.household_members) || !Object.keys(safeObject(p.household_members)).length) warnings.push("household_members 정보가 없거나 비어 있습니다.");
  if (!safeObject(p.budgets)) warnings.push("budgets 객체가 없습니다.");
  if (!safeObject(p.recurring)) warnings.push("recurring 객체가 없습니다.");
  if (!safeObject(p.categories)) warnings.push("categories 객체가 없습니다.");

  const transactions = safeArray(p.transactions);
  const missingId = transactions.filter((t) => !safeObject(t).id).length;
  const missingDate = transactions.filter((t) => !safeObject(t).transaction_date).length;
  const badAmount = transactions.filter((t) => !Number.isFinite(Number(safeObject(t).amount))).length;
  if (missingId) warnings.push(`거래 ID가 없는 항목 ${missingId}건`);
  if (missingDate) warnings.push(`거래 날짜가 없는 항목 ${missingDate}건`);
  if (badAmount) warnings.push(`금액이 숫자가 아닌 항목 ${badAmount}건`);

  const counts = {
    households: safeArray(p.households).length,
    transactions: transactions.length,
    members: countObjectArrays(p.household_members),
    budgets: countObjectArrays(p.budgets),
    recurring: countObjectArrays(p.recurring),
    categories: countObjectArrays(p.categories),
  };
  return { ok: errors.length === 0, errors, warnings, counts };
}

function summarizeBackupPayload(payload) {
  const p = safeObject(payload);
  const transactions = safeArray(p.transactions);
  const expense = transactions.filter((t) => safeObject(t).type !== "income").reduce((a, t) => a + Number(safeObject(t).amount || 0), 0);
  const income = transactions.filter((t) => safeObject(t).type === "income").reduce((a, t) => a + Number(safeObject(t).amount || 0), 0);
  const categoryMap = Object.create(null);
  for (const t of transactions) {
    const row = safeObject(t);
    const c = row.category || "미분류";
    categoryMap[c] = (categoryMap[c] || 0) + Number(row.amount || 0);
  }
  const topCategories = Object.entries(categoryMap).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const byDate = Object.create(null);
  for (const t of transactions) {
    const row = safeObject(t);
    const d = row.transaction_date || "날짜없음";
    byDate[d] = (byDate[d] || 0) + 1;
  }
  const dateRange = Object.keys(byDate).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return {
    version: p.version || "",
    exported_at: p.exported_at || "",
    scope: safeObject(p.scope),
    income,
    expense,
    balance: income - expense,
    topCategories,
    firstDate: dateRange[0] || "",
    lastDate: dateRange[dateRange.length - 1] || "",
  };
}

function renderBackupPreviewHtml({ payload = null, validation = null, summary = null, error = "" } = {}) {
  const hasPayload = !!payload;
  const counts = validation?.counts || { households: 0, transactions: 0, members: 0, budgets: 0, recurring: 0, categories: 0 };
  const metricCards = [
    ["가계부", counts.households],
    ["거래", counts.transactions],
    ["참여자", counts.members],
    ["예산", counts.budgets],
    ["고정항목", counts.recurring],
    ["사용자 분류", counts.categories],
  ].map(([k, v]) => `<div class="metric"><span>${escapeHtml(k)}</span><b>${numberWithCommas(v || 0)}</b></div>`).join("");
  const errors = (validation?.errors || []).map((x) => `<li>${escapeHtml(x)}</li>`).join("");
  const warnings = (validation?.warnings || []).map((x) => `<li>${escapeHtml(x)}</li>`).join("");
  const topRows = (summary?.topCategories || []).map(([name, amount]) => `<tr><td>${escapeHtml(name)}</td><td>${numberWithCommas(amount)}원</td></tr>`).join("");
  const statusBox = error ? `<section class="card bad"><h2>파일을 읽지 못했습니다</h2><p>${escapeHtml(error)}</p></section>` : hasPayload ? `<section class="card ${validation.ok ? "good" : "bad"}"><h2>${validation.ok ? "검증 통과" : "검증 실패"}</h2><p>${validation.ok ? "백업 파일 구조가 정상입니다. 아직 복구 적용은 하지 않고 미리보기만 제공합니다." : "필수 구조가 부족합니다. 이 파일은 복구용으로 사용하지 않는 것이 안전합니다."}</p>${errors ? `<h3>오류</h3><ul>${errors}</ul>` : ""}${warnings ? `<h3>주의</h3><ul>${warnings}</ul>` : ""}</section>` : "";
  const summaryHtml = hasPayload ? `<section class="grid">${metricCards}</section><section class="card"><h2>백업 요약</h2><div class="summaryGrid"><div><span>백업 버전</span><b>${escapeHtml(summary.version || "미상")}</b></div><div><span>생성 시각</span><b>${escapeHtml(summary.exported_at || "미상")}</b></div><div><span>기간</span><b>${escapeHtml(summary.firstDate || "-")} ~ ${escapeHtml(summary.lastDate || "-")}</b></div><div><span>수입</span><b>${numberWithCommas(summary.income || 0)}원</b></div><div><span>지출</span><b>${numberWithCommas(summary.expense || 0)}원</b></div><div><span>잔액</span><b>${numberWithCommas(summary.balance || 0)}원</b></div></div></section><section class="card"><h2>상위 분류</h2><table><thead><tr><th>분류</th><th>금액</th></tr></thead><tbody>${topRows || `<tr><td colspan="2">표시할 분류가 없습니다.</td></tr>`}</tbody></table></section>` : "";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>백업 미리보기</title><style>body{margin:0;background:#f6f7fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1120px;margin:0 auto;padding:18px}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0f766e));color:#fff;border-radius:26px;padding:22px;margin:14px 0;box-shadow:0 18px 40px rgba(15,23,42,.18)}.hero h1{margin:0;font-size:30px}.hero p{line-height:1.6;opacity:.9}.card{background:#fff;border:1px solid #e5e7eb;border-radius:22px;padding:18px;margin:12px 0;box-shadow:0 10px 28px rgba(15,23,42,.055)}.card.good{border-color:#86efac;background:#f0fdf4}.card.bad{border-color:#fecaca;background:#fef2f2}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:15px}.metric span{display:block;color:#64748b}.metric b{display:block;font-size:25px;margin-top:6px}.upload{display:grid;gap:10px}.upload input[type=file]{padding:16px;border:2px dashed #cbd5e1;border-radius:18px;background:#f8fafc}.btn,.upload button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border:0;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 13px;cursor:pointer}.btn.light{background:#eff6ff;color:#1e3a8a}.summaryGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.summaryGrid div{background:#f8fafc;border:1px solid #e5e7eb;border-radius:16px;padding:12px}.summaryGrid span{display:block;color:#64748b;font-size:13px}.summaryGrid b{display:block;margin-top:4px}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left}.warn{background:#fff7ed;border:1px solid #fed7aa;border-radius:16px;padding:12px;color:#9a3412;line-height:1.55}@media(max-width:640px){.wrap{padding:12px}.hero h1{font-size:24px}}</style></head><body>${renderUnifiedNav("backup", { role: "admin", scope: "admin" })}<main class="wrap"><section class="hero"><h1>백업 미리보기</h1><p>내려받은 JSON 백업 파일을 복구하기 전에 구조와 건수를 확인합니다. 이 화면은 DB에 아무것도 저장하지 않습니다.</p><p><a class="btn light" href="/backup">백업센터로 돌아가기</a></p></section><section class="card"><h2>JSON 백업 파일 선택</h2><p class="warn">민감한 데이터가 포함될 수 있으므로 본인 백업 파일만 확인하세요. 현재 단계에서는 복구 자동 적용을 하지 않습니다.</p><form class="upload" method="post" action="/backup/preview" enctype="multipart/form-data"><input type="file" name="backup_file" accept="application/json,.json" required/><button type="submit">백업 파일 검증/미리보기</button></form></section>${statusBox}${summaryHtml}</main></body></html>`;
}

async function handleBackupPreviewPage(request, env, url) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  return htmlResponse(renderBackupPreviewHtml());
}

async function handleBackupPreviewPost(request, env) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  try {
    const form = await request.formData();
    const file = form.get("backup_file");
    if (!file || typeof file.text !== "function") {
      return htmlResponse(renderBackupPreviewHtml({ error: "업로드된 JSON 파일이 없습니다." }), 400);
    }
    const raw = await file.text();
    if (raw.length > 8 * 1024 * 1024) {
      return htmlResponse(renderBackupPreviewHtml({ error: "파일이 너무 큽니다. 8MB 이하 JSON만 먼저 확인하세요." }), 400);
    }
    const payload = JSON.parse(raw);
    const validation = validateBackupPayloadShape(payload);
    const summary = summarizeBackupPayload(payload);
    return htmlResponse(renderBackupPreviewHtml({ payload, validation, summary }), validation.ok ? 200 : 400);
  } catch (err) {
    rememberOpsEvent({ kind: "backup_preview_failed", severity: "warn", path: "/backup/preview", method: "POST", detail: safeError(err) });
    return htmlResponse(renderBackupPreviewHtml({ error: "JSON 파일 형식이나 백업 구조를 확인해 주세요. 원본 데이터는 변경되지 않았습니다." }), 400);
  }
}

// V22.9.76 감사 E-16: 전체 기간 백업 파일은 복구 단계에서 고른 달(비우면 백업 기준 월)의 거래만 비교한다. 다른 달
// 거래를 그 달의 현재 기록과 견주면 모두 '신규'로 보이기 때문이다. 한 달 백업 파일은 예전처럼 백업 기준 월을 쓴다.
function backupRestoreView(payload, formMonth = "") {
  const scope = safeObject(safeObject(payload).scope);
  const rows = safeArray(safeObject(payload).transactions);
  if (scope.range !== "all") return { month: validMonth(scope.month) || currentMonthKst(), rows, note: "" };
  const month = validMonth(String(formMonth || "")) || validMonth(scope.month) || currentMonthKst();
  const monthRows = rows.filter((row) => String(safeObject(row).transaction_date || "").slice(0, 7) === month);
  return { month, rows: monthRows, note: `전체 기간 백업(거래 ${numberWithCommas(rows.length)}건)에서 ${month} 거래 ${numberWithCommas(monthRows.length)}건만 비교합니다. 다른 달은 달을 바꿔 다시 올려 주세요.` };
}

function normalizeComparableText(value) {
  return String(value || "").trim();
}

function transactionComparable(row) {
  const r = safeObject(row);
  return {
    type: normalizeTransactionType(r.type),
    transaction_date: String(r.transaction_date || "").slice(0, 10),
    amount: Number(r.amount || 0),
    category: normalizeComparableText(r.category),
    memo: normalizeComparableText(r.memo || r.raw_text),
    payment_method: normalizeComparableText(r.payment_method),
    user_id: normalizeComparableText(r.user_id),
  };
}

function transactionSignature(row) {
  const r = transactionComparable(row);
  return [r.type, r.transaction_date, r.amount, r.category, r.memo, r.payment_method].join("|");
}

function transactionDiffFields(a, b) {
  const aa = transactionComparable(a);
  const bb = transactionComparable(b);
  const fields = ["type", "transaction_date", "amount", "category", "memo", "payment_method", "user_id"];
  return fields.filter((f) => String(aa[f]) !== String(bb[f]));
}

// V22.9.76 감사 E-7: 같은 날 같은 내용의 거래 두 건 중 한 건이 복구에서 영구히 빠졌다. '내용이 같은 현재 기록이
// 하나라도 있으면 중복'으로 봤기 때문이다. 이제 백업 행 하나가 현재 기록 하나와만 짝을 이룬다(먼저 같은 ID, 다음 같은
// 내용). 짝이 없는 행이 신규 후보이고, 후보마다 그 내용으로 이미 짝지은 개수(occurrence_base)를 적어 둔다. 최종 확인과
// 적용은 '현재 개수 < occurrence_base + 계획 안에서 몇 번째'일 때만 신규로 보므로, 같은 계획을 다시 적용해도 늘지 않는다.
function compareBackupTransactions(backupRows, currentRows) {
  const backup = safeArray(backupRows).map((row) => safeObject(row));
  const current = safeArray(currentRows).map((row) => safeObject(row));
  const currentById = new Map();
  for (const r of current) if (r.id) currentById.set(String(r.id), r);
  const paired = new Set();
  const idPairs = new Map();
  backup.forEach((r, index) => {
    const cur = r.id ? currentById.get(String(r.id)) : null;
    if (cur && !paired.has(cur)) { idPairs.set(index, cur); paired.add(cur); }
  });
  const freeBySignature = new Map();
  for (const r of current) {
    if (paired.has(r)) continue;
    const sig = transactionSignature(r);
    if (!freeBySignature.has(sig)) freeBySignature.set(sig, []);
    freeBySignature.get(sig).push(r);
  }

  const matchedBySignature = new Map();
  const sameId = [];
  const contentDuplicates = [];
  const conflicts = [];
  const unmatched = [];

  backup.forEach((r, index) => {
    const sig = transactionSignature(r);
    const cur = idPairs.get(index);
    if (cur) {
      const diff = transactionDiffFields(r, cur);
      if (diff.length) conflicts.push({ backup: r, current: cur, diff });
      else { sameId.push(r); matchedBySignature.set(sig, (matchedBySignature.get(sig) || 0) + 1); }
      return;
    }
    const free = freeBySignature.get(sig);
    if (free && free.length) {
      const match = free.shift();
      paired.add(match);
      contentDuplicates.push({ backup: r, current: match });
      matchedBySignature.set(sig, (matchedBySignature.get(sig) || 0) + 1);
      return;
    }
    unmatched.push({ r, sig });
  });
  const newCandidates = unmatched.map(({ r, sig }) => ({ ...r, occurrence_base: matchedBySignature.get(sig) || 0 }));
  const currentOnly = current.filter((r) => !paired.has(r));

  const risk = conflicts.length ? "danger" : (sameId.length || contentDuplicates.length) ? "warn" : "good";
  return {
    risk,
    counts: {
      backup: backup.length,
      current: current.length,
      same_id: sameId.length,
      same_content: contentDuplicates.length,
      conflicts: conflicts.length,
      new_candidates: newCandidates.length,
      current_only: currentOnly.length,
    },
    sameId,
    contentDuplicates,
    conflicts,
    newCandidates,
    currentOnly,
  };
}

function renderBackupCompareRows(rows, type = "new") {
  const arr = safeArray(rows).slice(0, 30);
  if (!arr.length) return `<tr><td colspan="6">표시할 항목이 없습니다.</td></tr>`;
  return arr.map((item) => {
    const row = safeObject(item.backup || item);
    const diff = Array.isArray(item.diff) && item.diff.length ? ` · 차이: ${item.diff.join(", ")}` : "";
    return `<tr><td>${escapeHtml(String(row.transaction_date || ""))}</td><td>${row.type === "income" ? "수입" : "지출"}</td><td>${numberWithCommas(row.amount || 0)}원</td><td>${escapeHtml(row.category || "")}</td><td>${escapeHtml(row.memo || row.raw_text || "")}</td><td>${escapeHtml(row.id || "")}${escapeHtml(diff)}</td></tr>`;
  }).join("");
}

function renderBackupCompareHtml({ payload = null, validation = null, summary = null, compare = null, month = "", householdId = "", households = [], error = "", note = "" } = {}) {
  const noteBox = note ? `<section class="card warn"><p>${escapeHtml(note)}</p></section>` : "";
  const hasResult = !!compare;
  const riskLabel = compare?.risk === "danger" ? "충돌 위험" : compare?.risk === "warn" ? "중복 가능성" : "안전";
  const riskText = compare?.risk === "danger" ? "같은 ID인데 내용이 다른 거래가 있습니다. 자동 복구/가져오기는 위험합니다." : compare?.risk === "warn" ? "이미 존재하는 거래가 있어 중복 저장 위험이 있습니다. 가져오기 전에 확인이 필요합니다." : "현재 데이터와 충돌·중복 위험이 낮습니다.";
  const cards = compare ? [
    ["백업 거래", compare.counts.backup],
    ["현재 거래", compare.counts.current],
    ["동일 ID", compare.counts.same_id],
    ["동일 내용", compare.counts.same_content],
    ["충돌", compare.counts.conflicts],
    ["신규 후보", compare.counts.new_candidates],
    ["현재만 있음", compare.counts.current_only],
  ].map(([label, value]) => `<div class="metric"><span>${escapeHtml(label)}</span><b>${numberWithCommas(value || 0)}</b></div>`).join("") : "";
  const householdOptions = households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}"${h.id === householdId ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name)}</option>`).join("");
  const errorBox = error ? `<section class="card bad"><h2>비교 실패</h2><p>${escapeHtml(error)}</p></section>` : "";
  const validationBox = validation ? `<section class="card ${validation.ok ? "good" : "bad"}"><h2>백업 파일 구조: ${validation.ok ? "정상" : "확인 필요"}</h2>${validation.errors?.length ? `<h3>오류</h3><ul>${validation.errors.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : ""}${validation.warnings?.length ? `<h3>주의</h3><ul>${validation.warnings.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : ""}</section>` : "";
  const resultHtml = hasResult ? `<section class="card ${compare.risk}"><h2>비교 결과: ${escapeHtml(riskLabel)}</h2><p>${escapeHtml(riskText)}</p></section><section class="grid">${cards}</section><section class="card"><h2>충돌 항목</h2><p class="note">같은 ID인데 백업과 현재 데이터 내용이 다른 항목입니다.</p><table><thead><tr><th>날짜</th><th>유형</th><th>금액</th><th>분류</th><th>메모</th><th>ID/차이</th></tr></thead><tbody>${renderBackupCompareRows(compare.conflicts, "conflict")}</tbody></table></section><section class="card"><h2>신규 후보</h2><p class="note">현재 데이터에 없어 보이는 백업 거래입니다. 아직 DB에 저장하지 않습니다.</p><table><thead><tr><th>날짜</th><th>유형</th><th>금액</th><th>분류</th><th>메모</th><th>ID</th></tr></thead><tbody>${renderBackupCompareRows(compare.newCandidates, "new")}</tbody></table></section><section class="card"><h2>중복 가능 항목</h2><p class="note">ID 또는 내용 기준으로 이미 존재하는 거래입니다.</p><table><thead><tr><th>날짜</th><th>유형</th><th>금액</th><th>분류</th><th>메모</th><th>ID</th></tr></thead><tbody>${renderBackupCompareRows([...compare.sameId.slice(0, 15), ...compare.contentDuplicates.slice(0, 15)], "dup")}</tbody></table></section>` : "";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>백업 비교</title><style>body{margin:0;background:#f6f7fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1140px;margin:0 auto;padding:18px}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#7c2d12));color:#fff;border-radius:26px;padding:22px;margin:14px 0;box-shadow:0 18px 40px rgba(15,23,42,.18)}.hero h1{margin:0;font-size:30px}.hero p{line-height:1.6;opacity:.9}.card{background:#fff;border:1px solid #e5e7eb;border-radius:22px;padding:18px;margin:12px 0;box-shadow:0 10px 28px rgba(15,23,42,.055)}.card.good{border-color:#86efac;background:#f0fdf4}.card.warn{border-color:#fde68a;background:#fffbeb}.card.danger,.card.bad{border-color:#fecaca;background:#fef2f2}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:15px}.metric span{display:block;color:#64748b}.metric b{display:block;font-size:25px;margin-top:6px}.upload{display:grid;grid-template-columns:1fr 160px 170px;gap:10px}.upload input,.upload select,.upload button{min-height:42px;border:1px solid #d1d5db;border-radius:13px;padding:0 12px;background:#fff;font:inherit}.upload input[type=file]{padding:10px}.upload button{background:#111827;color:#fff;font-weight:1000;cursor:pointer}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 13px}.btn.light{background:#eff6ff;color:#1e3a8a}.note{color:#64748b;line-height:1.55}table{width:100%;border-collapse:collapse;background:#fff}th,td{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left;font-size:13px;vertical-align:top}.warnBox{background:#fff7ed;border:1px solid #fed7aa;border-radius:16px;padding:12px;color:#9a3412;line-height:1.55}@media(max-width:760px){.wrap{padding:12px}.hero h1{font-size:24px}.upload{grid-template-columns:1fr}.card{overflow-x:auto}table{min-width:760px}}</style></head><body>${renderUnifiedNav("backup", { month, householdId, role: "admin", scope: "admin" })}<main class="wrap"><section class="hero"><h1>백업 비교/중복 위험 분석</h1><p>백업 JSON을 현재 Supabase 데이터와 비교해, 복구 전에 중복·충돌 위험을 확인합니다. 이 화면은 DB에 아무것도 저장하지 않습니다.</p><p><a class="btn light" href="/backup">백업센터</a> <a class="btn light" href="/backup/preview">백업 미리보기</a></p></section><section class="card"><h2>백업 파일 비교</h2><p class="warnBox">복구 자동 적용 전 단계입니다. 같은 ID, 같은 내용, 충돌 항목, 신규 후보만 분석합니다.</p><form class="upload" method="post" action="/backup/compare" enctype="multipart/form-data"><input type="file" name="backup_file" accept="application/json,.json" required/><select name="household_id"><option value="">백업 파일의 가계부</option>${householdOptions}</select><label class="note">전체 기간 백업이면 비교할 달 <input type="month" name="month" value="${escapeHtml(month || currentMonthKst())}"/></label><button type="submit">비교 분석</button></form></section>${errorBox}${noteBox}${validationBox}${resultHtml}</main></body></html>`;
}

// V22.9.126 FC-26: 복구 단계가 백업의 가계부를 보지 않아, 고른 가계부(선택 칸 기본값 = 첫 가계부)와 다른 가계부의 백업이나 모든 가계부 백업의
// 다른 가계부 기록이 그대로 비교·후보·적용으로 넘어가 고른 가계부에 저장됐다. 백업의 가계부와 고른 가계부가 다르면 멈추고(선택 칸은 백업의
// 가계부로 돌려 둔다), 가계부가 정해지지 않으면 고르게 하고, 비교에는 그 가계부의 기록만 쓴다.
function backupHouseholdLabelV229126(households = [], id = "") {
  const found = safeArray(households).find((h) => String(h?.id || "") === id);
  return found ? householdChoiceLabelV229118(found, households) || found.name || id : id;
}

function backupHouseholdScopeV229126({ households = [], payload = null, formHouseholdId = "", rows = [] } = {}) {
  const scopeId = String(safeObject(safeObject(payload).scope).household_id || "").trim();
  const formId = String(formHouseholdId || "").trim();
  if (scopeId && formId && scopeId !== formId) {
    return { householdId: scopeId, rows: [], note: "", error: `이 파일은 ‘${backupHouseholdLabelV229126(households, scopeId)}’ 가계부의 백업이라 고른 가계부(‘${backupHouseholdLabelV229126(households, formId)}’)와 다릅니다. 다른 가계부에 기록을 옮겨 담지 않도록 멈췄습니다. 선택 칸을 백업의 가계부로 바꿔 두었으니 파일을 다시 골라 올려 주세요.` };
  }
  const list = safeArray(rows);
  const rowHouseholdOf = (row) => String(safeObject(row).household_id || "").trim();
  // 2차 검토: scope 에도 거래에도 가계부가 없으면 어느 가계부의 기록인지 알 수 없다(‘다른 가계부’ 가 아니다). 모두 그렇다면 멈춘다.
  const unknown = scopeId ? 0 : list.filter((row) => !rowHouseholdOf(row)).length;
  if (unknown && unknown === list.length) return { householdId: formId, rows: [], note: "", error: "가계부를 알 수 없는 백업입니다. 파일의 범위(scope)와 거래 어디에도 가계부가 적혀 있지 않아, 다른 가계부의 기록이 섞이지 않도록 멈췄습니다. 백업센터에서 가계부를 골라 새로 받은 백업을 올려 주세요." };
  const householdId = formId || scopeId;
  if (!householdId) return { householdId: "", rows: [], note: "", error: "모든 가계부를 담은 백업입니다. 복구할 가계부를 하나 고른 뒤 파일을 다시 올려 주세요. 고른 가계부의 기록만 비교합니다." };
  const kept = list.filter((row) => {
    const rowHouseholdId = rowHouseholdOf(row);
    return rowHouseholdId ? rowHouseholdId === householdId : scopeId === householdId;
  });
  const other = list.filter((row) => rowHouseholdOf(row) && rowHouseholdOf(row) !== householdId).length;
  const dropped = [other ? `다른 가계부의 기록 ${numberWithCommas(other)}건` : "", unknown ? `가계부가 적혀 있지 않은 기록 ${numberWithCommas(unknown)}건` : ""].filter(Boolean);
  return { householdId, rows: kept, note: dropped.length ? `${dropped.join("과 ")}은 빼고 고른 가계부의 기록만 비교합니다.` : "", error: "" };
}

async function handleBackupComparePage(request, env, url) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const households = await fetchAdminHouseholds(env, [url.searchParams.get("household_id")]);
  // V22.9.126 FC-26: 주소에 가계부가 없으면 첫 가계부 대신 ‘백업 파일의 가계부’ 를 기본으로 둔다.
  const householdId = url.searchParams.get("household_id") || "";
  return htmlResponse(renderBackupCompareHtml({ households, householdId, month: currentMonthKst() }));
}

async function handleBackupComparePost(request, env) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  // V22.9.156 Codex 재검토(P1): 폼을 먼저 읽고 가계부 칸(주소 + 폼)이 서로 다른 둘 이상이면 가계부 목록·파일·DB 를 읽기 전에 멈춘다(backupRestoreFormV229156).
  const restoreForm = await backupRestoreFormV229156(request);
  if (restoreForm.many) return htmlResponse(renderBackupCompareHtml({ households: [], month: restoreForm.month, error: BACKUP_RESTORE_HOUSEHOLD_MANY_V229156 }), 400);
  let households = [];
  try { households = await fetchAdminHouseholds(env); } catch (_) {}
  try {
    if (restoreForm.error) throw restoreForm.error;
    const form = restoreForm.form;
    const file = form.get("backup_file");
    if (!file || typeof file.text !== "function") {
      return htmlResponse(renderBackupCompareHtml({ households, error: "업로드된 JSON 파일이 없습니다." }), 400);
    }
    const raw = await file.text();
    if (raw.length > 8 * 1024 * 1024) {
      return htmlResponse(renderBackupCompareHtml({ households, error: "파일이 너무 큽니다. 8MB 이하 JSON만 먼저 비교하세요." }), 400);
    }
    const payload = JSON.parse(raw);
    const validation = validateBackupPayloadShape(payload);
    const summary = summarizeBackupPayload(payload);
    const scope = safeObject(payload.scope);
    const view = backupRestoreView(payload, form.get("month"));
    const month = view.month;
    const formHouseholdId = restoreForm.householdId;
    const householdId = formHouseholdId || String(scope.household_id || "").trim();
    households = await withRequestedAdminHouseholdsV229154(env, households, [formHouseholdId, String(scope.household_id || "").trim()], { soft: true });
    if (!validation.ok) {
      return htmlResponse(renderBackupCompareHtml({ payload, validation, summary, households, month, householdId }), 400);
    }
    const scoped = backupHouseholdScopeV229126({ households, payload, formHouseholdId, rows: view.rows });
    if (scoped.error) return htmlResponse(renderBackupCompareHtml({ payload, validation, summary, households, month, householdId: scoped.householdId, error: scoped.error }), 400);
    const currentRows = await fetchAdminRows(env, { month, householdId, type: "all" });
    const compare = compareBackupTransactions(scoped.rows, currentRows);
    return htmlResponse(renderBackupCompareHtml({ payload, validation, summary, compare, households, month, householdId, note: [view.note, scoped.note].filter(Boolean).join(" ") }));
  } catch (err) {
    rememberOpsEvent({ kind: "backup_compare_failed", severity: "warn", path: "/backup/compare", method: "POST", detail: safeError(err) });
    return htmlResponse(renderBackupCompareHtml({ households, error: "백업 비교를 완료하지 못했습니다. 파일 구조와 선택한 가계부를 확인해 주세요." }), 400);
  }
}
// V22.9.156 Codex 재검토(P1): 백업 복구 단계(비교·후보 고르기·최종 확인·적용 — POST)의 폼을 먼저 읽고 가계부 칸(주소의 household_id + 폼의 household_id 모두)을
// 공용 판정(adminRequestHouseholdChoiceV229156)으로 본다. 서로 다른 값이 둘 이상이면 many — 부르는 곳은 가계부 목록·백업(계획) 파일·DB 를 읽거나 쓰기 전에
// 400 으로 멈춘다(그 뒤의 파일 가계부 대조는 예전 그대로). 예전에는 폼의 첫 값만 읽어 [A, B] 는 A 로, 주소 B·폼 A 는 A 로 비교·복구했다(적용 단계는
// 계획 파일의 가계부가 첫 값과 같으면 저장했다). 폼을 읽지 못하면 error 를 돌려준다(부르는 곳이 예전과 같은 실패 길로 던진다).
const BACKUP_RESTORE_HOUSEHOLD_MANY_V229156 = "가계부가 둘 이상 실려 처리하지 않았습니다. 파일 내용은 보지 않았고 아무 행도 저장하지 않았습니다. 화면을 새로고침한 뒤 가계부를 하나만 골라 주세요.";
async function backupRestoreFormV229156(request) {
  let form = null;
  try { form = await request.formData(); } catch (err) { return { form: null, error: err, householdId: "", many: false, month: currentMonthKst() }; }
  const choice = adminRequestHouseholdChoiceV229156(request, form);
  return { form, error: null, householdId: choice.id, many: choice.many, month: validMonth(form.get("month")) || currentMonthKst() };
}
// @build:exports-start
export {
  BACKUP_RESTORE_HOUSEHOLD_MANY_V229156, backupHouseholdLabelV229126, backupHouseholdScopeV229126,
  backupRestoreFormV229156, backupRestoreView, compareBackupTransactions, handleAdminExportJson,
  handleBackupCenterPage, handleBackupComparePage, handleBackupComparePost, handleBackupPreviewPage,
  handleBackupPreviewPost, safeArray, safeObject, selectAdminFileHousehold, transactionComparable,
  transactionSignature, validateBackupPayloadShape,
};
// @build:exports-end
