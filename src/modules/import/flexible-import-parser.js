// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import {
  explicitDateIntent, moneyTextCutV229181, moneyTokenSpans, quickInputDate,
} from "../client/shared-input-parsers.js";
import { foldInputWidth, inputPaymentPatterns } from "../client/shared-input-nlu.js";
import { safeError } from "../runtime/leases.js";
import { htmlResponse, jsonResponse, redirectResponse } from "../runtime/http.js";
import { sha256Hex, verifyAdminSession } from "../auth/crypto-admin-session.js";
import { MAX_TRANSACTION_AMOUNT } from "../admin/transactions-households.js";
import {
  IMPORT_STATEMENT_ASK_V229191, importCanceledCellV229191, importStatementColumnV229191,
  importStatementMoneyV229191,
} from "./statement-columns-v229191.js";
import {
  fetchAdminRows, fetchHouseholdMembers, isRowLimitExceededError, isRowsChangedDuringReadError,
} from "../data/households-members-rows.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import { csvCell } from "../admin/import-history-rollback.js";
import {
  myImportDeterministicTransactionId, reconcileImportedTransactionIds,
} from "../my/backup-import.js";
import { activeSpenderExists } from "../my/transactions.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { readJson } from "../api/admin-api.js";
import { supabase } from "../data/supabase-client.js";
import { parseTransaction } from "../nlu/transaction-parser.js";
import {
  detectType, detectTypeDetail, normalizeText, withNormalizeTextScope,
} from "../nlu/amount-parser.js";
import {
  currentMonthKst, detectPaymentMethod, formatDate, nowKstDate, parseDateStrict, safeYmd,
  validMonth, withKstNowScope,
} from "../nlu/date-payment.js";
import {
  CATEGORY_TAIL_SOURCE_MAX_V229162, cleanMemo, inferCategoryFromMemoV229162,
} from "../nlu/category-rules.js";
import { numberWithCommas } from "../domain/transactions-core.js";
import { parseStrictAmount, parseStrictDate } from "../domain/strict-input.js";
import {
  adminHouseholdChoiceV229156, adminLedgerTabHrefV229155,
} from "../admin/admin-home-v229155.js";
// @build:imports-end

async function handleImportTemplateCsv(request, env) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const header = ["날짜","구분","금액","분류","내용","결제수단","지출자"];
  const rows = [
    ["2026-06-18","지출","12000","식비","점심","카드",""],
    ["2026-06-18","지출","4500","카페/간식","커피","카카오페이",""],
    ["2026-06-25","수입","3000000","급여","월급","계좌이체",""],
  ];
  const csv = [header, ...rows].map(r => r.map(csvCell).join(",")).join("\n");
  return new Response("\ufeff" + csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="accountbook_import_template.csv"`,
      "cache-control": "no-store",
    },
  });
}

async function handleImportTemplateXls(request, env) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><table border="1"><thead><tr><th>날짜</th><th>구분</th><th>금액</th><th>분류</th><th>내용</th><th>결제수단</th><th>지출자</th></tr></thead><tbody><tr><td>2026-06-18</td><td>지출</td><td>12000</td><td>식비</td><td>점심</td><td>카드</td><td></td></tr><tr><td>2026-06-18</td><td>지출</td><td>4500</td><td>카페/간식</td><td>커피</td><td>카카오페이</td><td></td></tr><tr><td>2026-06-25</td><td>수입</td><td>3000000</td><td>급여</td><td>월급</td><td>계좌이체</td><td></td></tr></tbody></table></body></html>`;
  return new Response(html, {
    headers: {
      "content-type": "application/vnd.ms-excel; charset=utf-8",
      "content-disposition": `attachment; filename="accountbook_import_template.xls"`,
      "cache-control": "no-store",
    },
  });
}

const ADMIN_IMPORT_MAX_ROWS = 3000;
const ADMIN_IMPORT_BATCH_ROWS = 1000;

// V22.9.159 (Codex 처음 검토 21): 음수 금액 행을 어느 쪽으로 읽었는지 행마다 남기는 안내 글(예전 글 그대로). 미리보기 위 부호 설명(my/backup-import.js)이
// 표의 행을 이 글로 세어 행 판정과 맞춘다 — 해석 결과(rows·accepted·sign_convention)는 바꾸지 않는다.
const IMPORT_REFUND_WARNING_V229159 = "음수 금액이라 취소·환불(수입)로 처리했습니다. 확인 후 저장하세요.";
// V22.9.168 검토 R1-5: 글로 구분을 정한 행에서 공용 구분 판정(client/shared-input-parsers.js transactionTypeFromText 의 구분 확인 — 카카오가 저장하지 않고 수입·지출을 묻는 글)이 나오면
// 다는 경고 한 줄(행은 확인 필요 — 미리보기에서 처음에 체크되지 않는다).
const IMPORT_TYPE_ASK_WARNING_V229168 = "내용만으로는 수입인지 지출인지 정할 수 없어 확인이 필요합니다. 구분을 확인한 뒤 저장하세요.";
// V22.9.181 A8-11b: 부호 파일(양수 = 수입)의 양수 행인데 내용에 지출의 근거가 있는 행(importContentSaysExpenseV229181)에 다는 경고(예전 글 그대로). 예전에는 이 글을 달고도 처음에 체크돼 있어
// 그대로 저장됐다 — 이제 확인 필요로 두고(미리보기에서 처음에 체크되지 않는다) 관리자 가져오기는 저장하지 않고 돌려준다(type_ask).
const IMPORT_SIGN_ASK_WARNING_V229181 = "파일 전체의 부호 규칙(양수 = 수입)으로 수입 처리했습니다. 내용이 지출로 보여 확인이 필요합니다.";
// V22.9.191: 취소된 음수 줄이나 금액을 정하지 못한 음수 줄을 세느냐에 따라 ‘음수 = 지출’ 인지가 달라지는 파일의 행(detectImportSignConvention 의 unsure).
const IMPORT_SIGN_UNSURE_WARNING_V229191 = "이 파일의 음수 금액이 지출인지 취소인지 정할 수 없어 확인이 필요합니다. 구분을 확인한 뒤 저장하세요.";
const IMPORT_INCOME_REVERSED_WARNING_V229159 = "음수 수입 금액이라 수입 취소·정정(지출)으로 처리했습니다. 확인 후 저장하세요.";
// V22.9.159 (Codex 처음 검토 18): 관리자 가져오기가 저장하지 않은 방향 어긋남 행(D1)의 안내 — 행 번호(파일의 줄)와 까닭. 다시 올릴 때 이미 저장한 행이
// 겹치지 않게 그 행만 고쳐 따로 올리라고 한다(행 id 는 원문 전체로 정하므로 고친 파일 전체를 다시 올리면 저장한 행을 같은 행으로 알아보지 못한다).
function adminImportHeldRowV229159(entry = {}) {
  const conflict = safeObject(entry.type_conflict);
  const rowNumber = Number(entry.source_location?.start_line || entry.row_number || 0);
  const amountSide = conflict.amount === "income" ? "수입(입금)" : "지출(출금)";
  const typeRead = conflict.amount === "income" ? "지출로" : "수입으로";
  return { row_number: rowNumber, message: `${rowNumber}행: 구분 칸(‘${String(conflict.text || "")}’)은 ${typeRead} 읽히지만 금액이 ${amountSide} 금액 칸에 있어 저장하지 않았습니다. 이 행만 구분이나 금액 칸을 고쳐 따로 올려 주세요.` };
}
// V22.9.168 검토 R2-5: 관리자 가져오기도 이 판의 구분 확인 행(typeAskV229168 — 경고 IMPORT_TYPE_ASK_WARNING_V229168 을 단 행, 미리보기에서는 확인 필요로 기본 선택하지 않는 행)을
// D1 방향 어긋남 행처럼 저장하지 않고 보류 행으로 돌려준다 — 예전에는 구분 칸 없는 ‘2026-12-09,환불 아직,15000’ 을 수입 15,000원으로 바로 저장했다(경고 없음, 카카오는 같은 글을
// 묻는다). 까닭 글은 이미 있는 글(그 미리보기 경고)을 쓴다 — 행마다의 글은 ‘N행: ’ + 경고, 까닭별 묶음(400)의 까닭은 경고의 첫 문장이다. reason_code "type_ask" 로 D1 행과 나눈다
// (D1 행의 글·꼴·까닭 묶음은 예전 그대로). 행 id 는 예전처럼 저장 후보 전체의 순서로 정한다(다른 행의 id 는 그대로).
const ADMIN_IMPORT_TYPE_ASK_REASON_V229168 = IMPORT_TYPE_ASK_WARNING_V229168.slice(0, IMPORT_TYPE_ASK_WARNING_V229168.indexOf("."));
function adminImportAskRowV229168(entry = {}) {
  const rowNumber = Number(entry.source_location?.start_line || entry.row_number || 0);
  const sign = safeArray(entry.warnings).includes(IMPORT_SIGN_UNSURE_WARNING_V229191); // V22.9.191
  return { row_number: rowNumber, reason_code: sign ? "sign_unsure" : "type_ask", message: `${rowNumber}행: ${sign ? IMPORT_SIGN_UNSURE_WARNING_V229191 : IMPORT_TYPE_ASK_WARNING_V229168}` };
}
// V22.9.159 (Codex 재검토 — 관리자 보류 행): 저장할 행이 없을 때(400 import_rows_need_review) 까닭별로 행 번호(파일의 줄)를 묶는다 — 방향이 다른 행만이
// 아니라 해석기가 뺀 행(날짜·금액 오류, 제목·합계 행 등)도 까닭마다 보인다. 예전 글은 ‘방향이 다른 1행뿐’ 이라 함께 빠진 날짜 오류 행을 가렸다.
const ADMIN_IMPORT_TYPE_CONFLICT_REASON_V229159 = "구분 칸과 금액 칸의 수입·지출 방향이 다름";
function adminImportReasonGroupsV229159(heldRows = [], rejected = []) {
  const groups = new Map();
  const add = (code, reason, rowNumber) => {
    if (!groups.has(code)) groups.set(code, { reason_code: code, reason, rows: [] });
    groups.get(code).rows.push(rowNumber);
  };
  // V22.9.168 검토 R2-5: 구분 확인 행(reason_code "type_ask")은 따로 묶는다(까닭 = 미리보기 경고의 첫 문장). 그 밖의 보류 행은 예전처럼 방향 다름이다.
  for (const held of safeArray(heldRows)) {
    if (held?.reason_code === "type_ask") add("type_ask", ADMIN_IMPORT_TYPE_ASK_REASON_V229168, Number(held?.row_number || 0));
    else if (held?.reason_code === "sign_unsure") add("sign_unsure", IMPORT_SIGN_UNSURE_WARNING_V229191.slice(0, IMPORT_SIGN_UNSURE_WARNING_V229191.indexOf(".")), held.row_number); // V22.9.191
    else if (held?.reason_code === "canceled" || held?.reason_code === "money_ask") add(held.reason_code, held.reason_code === "canceled" ? "취소로 적힌 결제" : "낸 금액을 정하지 못함", Number(held?.row_number || 0)); // V22.9.191
    else add("type_conflict", ADMIN_IMPORT_TYPE_CONFLICT_REASON_V229159, Number(held?.row_number || 0));
  }
  for (const item of safeArray(rejected)) add(String(item?.reason_code || "unsupported_row"), String(item?.reason || "제외"), Number(item?.source_location?.start_line || item?.row_number || 0));
  return [...groups.values()];
}
// 까닭마다 ‘까닭 N행(2행, 3행 … 외 M행)’ — 행 번호는 앞 10개까지 적고 나머지는 수로 적는다(전체 번호는 held_rows·reasons 에 있다).
function adminImportReasonMessageV229159(groups = []) {
  const list = (rows) => `${rows.slice(0, 10).map((row) => `${row}행`).join(", ")}${rows.length > 10 ? ` 외 ${numberWithCommas(rows.length - 10)}행` : ""}`;
  const parts = safeArray(groups).map((group) => `${group.reason} ${numberWithCommas(group.rows.length)}행(${list(group.rows)})`);
  return `저장할 수 있는 행이 없어 아무것도 저장하지 않았습니다. 까닭별 행: ${parts.join(" · ")}. 행을 고친 뒤 다시 올려 주세요.`;
}

// V22.9.191: 금액 칸을 다시 보거나 취소 칸이 취소라고 말해 확인할 줄로 둔 행도 관리자 가져오기는 저장하지 않고 돌려준다(미리보기에서 처음에 체크되지 않는 행과 같다).
function adminImportMoneyHoldRowV229191(entry = {}) {
  const rowNumber = Number(entry.source_location?.start_line || entry.row_number || 0), canceled = entry.money_hold === "canceled";
  return { row_number: rowNumber, reason_code: canceled ? "canceled" : "money_ask", message: `${rowNumber}행: ${canceled ? "취소 칸에 취소로 적힌 결제라" : String(entry.money_hold || "").split(".")[0].replace(/ 앞의 값을 넣었습니다$|$/, (tail) => (tail ? "" : "."))} 저장하지 않았습니다. 넣으려면 ${canceled ? "취소 칸을 비우고" : "금액 열을 하나만 남기고"} 이 행만 따로 올려 주세요.` };
}
// V22.9.191: 행 id 는 저장 후보의 차례로 정한다. 금액 칸을 다시 보면 앞 판이 빼던 행이 후보가 되거나 후보가 빠져 뒤 행의 차례가 밀렸고, 앞 판에서 올린 파일을 다시 올리면 같은 행이 다른 id 로 한 번 더
// 저장됐다. 그래서 다시 본 칸이 있는 파일은 다시 보지 않았을 때의 차례를 쓰고(행 번호 → 차례), 그 차례에 없던 행은 행 번호로 따로 정한다 — 앞 판으로 되돌린 뒤 다시 올려도 같은 행은 같은 id 다.
function adminImportPlainOrderV229191(rawText = "", householdId = "", defaultUserId = "") {
  const order = new Map(), plain = parseImportedRecords(rawText, householdId, defaultUserId, { plainMoney: true });
  for (const entry of safeArray(plain.accepted)) if (cleanImportedRowsForInsert([entry.row])[0]) order.set(Number(entry.row_number), order.size + 1);
  return order;
}

async function handleAdminImportJson(request, env) {
  if (!MY_IMPORT_WRITES_ENABLED_V22959) return jsonResponse({ ok: false, error: "import_recovery_read_only", message: "복구 모드에서는 가져오기를 저장하지 않습니다. 원본과 기존 미리보기를 보관해 주세요." }, 503);
  try {
    if (!(await verifyAdminSession(request, env))) return jsonResponse({ ok: false, error: "unauthorized", message: "로그인 세션이 만료되었습니다. 새로고침 후 다시 로그인하세요." }, 401);
    const body = await readJson(request);
    const householdId = typeof body.household_id === "string" ? body.household_id.trim() : "";
    if (!householdId) return jsonResponse({ ok: false, error: "household_id_required", message: "가계부를 먼저 선택해주세요." }, 400);
    const rawText = String(body.raw_text || "");
    const defaultUserId = String(body.user_id || "").trim();
    const members = await fetchHouseholdMembers(env, householdId);
    if (!defaultUserId || !activeSpenderExists(members, defaultUserId)) {
      return jsonResponse({ ok: false, error: "spender_required", message: "업로드 기본 지출자를 현재 가계부 참여자 중에서 선택해주세요." }, 400);
    }
    const parsed = parseImportedRecords(rawText, householdId, defaultUserId);
    // V22.9.76 감사 E-8: 예전에는 1,000행을 넘는 부분을 말없이 버리고(건너뜀 0건), 행 id 를 요청마다 새로 만들어 응답이 끊긴 뒤
    // 같은 파일을 다시 내면 두 번 저장됐다. 이제 id 를 (가계부·기본 지출자·원문, 행 순서)로 정해 같은 파일을 다시 제출해도 이미
    // 저장된 행은 건너뛴다. 저장은 1,000행씩 나눠 최대 ADMIN_IMPORT_MAX_ROWS 행까지 하고(저장소 호출: 묶음당 1번 + 확인 80행당 1번),
    // 그보다 많거나 파일을 끝까지 읽지 못했으면 아무것도 저장하지 않고 나눠 올리라고 답한다.
    // V22.9.159 (Codex 처음 검토 18): 통장 꼴 표에서 구분 글과 금액 칸의 수입·지출 방향이 어긋난 행(D1 — 미리보기에서는 확인 필요로 기본 선택하지 않는
    // 행)은 이 길이 확인 없이 바로 저장하므로 저장하지 않고 행 번호·까닭을 돌려준다(held_rows·warnings). 행 id 는 예전처럼 저장 후보 전체의 순서로 정해
    // 같은 파일을 다시 내도 저장한 행은 다시 넣지 않는다. 다른 확인 필요 까닭(음수 환불·수입 정정·취소 말·연도 기준·외화 표시)은 예전처럼 저장한다.
    // (Codex 재검토) 보류한 행은 응답에 전부 싣는다(예전 20개까지). 저장할 행이 없으면 400 에 까닭별 행(reasons — 방향 다름·날짜 오류 등)을 싣는다.
    // 행 id 를 정하는 방식(원문 전체 + 저장 후보 전체의 순서)은 바탕 동작이라 바꾸지 않는다 — 고친 파일 전체를 다시 올리면 저장한 행이 다시 들어갈 수
    // 있어, 업로드 화면 글은 보류한 행만 고쳐 따로 올리라고 안내한다(web/menu-and-guides.js).
    const heldEntriesV229159 = new Map(safeArray(parsed.accepted).filter((entry) => entry?.type_conflict && entry.row).map((entry) => [entry.row, entry]));
    // V22.9.168 검토 R2-5: 구분 확인 행(경고 IMPORT_TYPE_ASK_WARNING_V229168 — adminImportAskRowV229168 의 주석)도 저장하지 않고 돌려준다. 해석 결과(rows·accepted)는 바꾸지 않는다.
    const askEntriesV229168 = new Map(safeArray(parsed.accepted).filter((entry) => entry?.row && !entry.type_conflict && (entry.type_ask === true || safeArray(entry.row._import_warnings).includes(IMPORT_TYPE_ASK_WARNING_V229168))).map((entry) => [entry.row, entry])); // V22.9.181: 부호와 내용이 어긋난 행(type_ask)도
    const entriesV229191 = new Map(safeArray(parsed.accepted).map((entry) => [entry.row, entry]));
    const plainOrderV229191 = parsed.money_reviewed ? adminImportPlainOrderV229191(rawText, householdId, defaultUserId) : null;
    const candidates = [];
    for (const parsedRow of safeArray(parsed.rows)) {
      const [clean] = cleanImportedRowsForInsert([parsedRow]);
      if (clean) candidates.push({ row: clean, held: heldEntriesV229159.get(parsedRow) || null, ask: askEntriesV229168.get(parsedRow) || null, entry: entriesV229191.get(parsedRow) || {} });
    }
    const cleaned = candidates.map((candidate) => candidate.row);
    if (parsed.analysis_complete === false || cleaned.length > ADMIN_IMPORT_MAX_ROWS) {
      return jsonResponse({ ok: false, error: "import_too_many_rows", rows: cleaned.length, max_rows: ADMIN_IMPORT_MAX_ROWS, message: `저장할 수 있는 행이 ${numberWithCommas(cleaned.length)}행${parsed.analysis_complete === false ? " 넘게 있어" : "이라"} 아무것도 저장하지 않았습니다. 한 번에 ${numberWithCommas(ADMIN_IMPORT_MAX_ROWS)}행까지 가져올 수 있으니 파일을 나눠 올려 주세요.` }, 413);
    }
    const idSeed = `admin:${await sha256Hex(`${householdId}|${defaultUserId}|${rawText}`)}`;
    const rows = [];
    const heldRows = [];
    for (const [index, candidate] of candidates.entries()) {
      if (candidate.held) { heldRows.push(adminImportHeldRowV229159(candidate.held)); continue; }
      if (candidate.ask) { heldRows.push(adminImportAskRowV229168(candidate.ask)); continue; }
      if (candidate.entry.money_hold) { heldRows.push(adminImportMoneyHoldRowV229191(candidate.entry)); continue; }
      const row = candidate.row, rowNumber = Number(candidate.entry.row_number), place = plainOrderV229191 ? plainOrderV229191.get(rowNumber) || 0 : index + 1;
      rows.push({ ...row, id: row.id || await myImportDeterministicTransactionId(place ? idSeed : `${idSeed}:v229191`, place || rowNumber), user_id: row.user_id || defaultUserId });
    }
    const heldWarnings = heldRows.map((item) => item.message);
    if (!rows.length && heldRows.length) {
      const reasons = adminImportReasonGroupsV229159(heldRows, parsed.rejected);
      return jsonResponse({ ok: false, error: "import_rows_need_review", held: heldRows.length, held_rows: heldRows, reasons, skipped: parsed.skipped + heldRows.length, warnings: [...heldWarnings, ...parsed.warnings].slice(0, 20), message: adminImportReasonMessageV229159(reasons) }, 400);
    }
    if (!rows.length) return jsonResponse({ ok: false, error: "no_valid_rows", message: "저장 가능한 행을 찾지 못했습니다.", skipped: parsed.skipped }, 400);
    if (rows.some((row) => !activeSpenderExists(members, row.user_id))) return jsonResponse({ ok: false, error: "spender_not_member", message: "가져오기 행의 지출자가 현재 가계부의 활성 참여자가 아닙니다." }, 400);
    let inserted = 0, duplicates = 0, committedRows = 0;
    try {
      for (let start = 0; start < rows.length; start += ADMIN_IMPORT_BATCH_ROWS) {
        const batch = rows.slice(start, start + ADMIN_IMPORT_BATCH_ROWS);
        const result = await commitImportedTransactionRows(env, householdId, batch);
        const summary = Array.isArray(result) ? result[0] : result;
        if (!Number.isInteger(summary?.inserted) || !Number.isInteger(summary?.duplicates) || summary.inserted < 0 || summary.duplicates < 0 || summary.inserted + summary.duplicates !== batch.length) throw Object.assign(new Error("import_summary_invalid"), { importSummaryInvalid: true });
        inserted += summary.inserted;
        duplicates += summary.duplicates;
        committedRows += batch.length;
      }
    } catch (err) {
      if (!committedRows && !isUncertainStorageWrite(err) && !err?.importSummaryInvalid) throw err;
      rememberOpsEvent({ kind: "admin_import_unconfirmed", severity: "error", path: "/admin/import/json", method: "POST", detail: safeError(err) });
      return jsonResponse({ ok: false, error: "import_write_unknown", inserted, confirmed_rows: committedRows, message: `${committedRows ? `앞의 ${numberWithCommas(committedRows)}행은 저장을 확인했지만 ` : ""}나머지 저장 결과를 확인하지 못했습니다. 같은 파일을 그대로 다시 제출하면 이미 저장된 행은 다시 넣지 않습니다.` }, 503);
    }
    const found = await reconcileImportedTransactionIds(env, householdId, rows.map(row => ({ ...row, source: "my_import" })));
    if (found.size !== rows.length) return jsonResponse({ ok: false, error: "import_write_unknown", inserted, message: "저장된 내용을 파일과 맞춰 보지 못했습니다. 거래 목록에서 결과를 확인해 주세요. 같은 파일을 그대로 다시 제출해도 이미 저장된 행은 다시 넣지 않습니다." }, 503);
    return jsonResponse({ ok: true, inserted, skipped: parsed.skipped + duplicates + heldRows.length, duplicates, rows: rows.length, date_samples: rows.slice(0, 5).map(r => r.transaction_date), warnings: [...heldWarnings, ...parsed.warnings].slice(0, 20), ...(heldRows.length ? { held: heldRows.length, held_rows: heldRows } : {}) });
  } catch (err) {
    rememberOpsEvent({ kind: "admin_import_failed", severity: "error", path: "/admin/import/json", method: "POST", detail: safeError(err) });
    return jsonResponse({ ok: false, error: "import_failed", message: "가져오기를 완료하지 못했습니다. 거래 목록에서 저장 결과를 확인한 뒤 같은 파일을 다시 제출해 주세요." }, 500);
  }
}

// Recovery candidates change only this build-time gate. No environment switch.
const MY_IMPORT_WRITES_ENABLED_V22959 = true;

async function commitImportedTransactionRows(env, householdId, rows, sourceHash = null, expectedValue = null) {
  if (!MY_IMPORT_WRITES_ENABLED_V22959) throw new Error("import_recovery_read_only");
  if (sourceHash !== null && (!/^[a-f0-9]{64}$/.test(sourceHash) || typeof expectedValue !== "string") || sourceHash === null && expectedValue !== null) throw new Error("import_source_scope_invalid");
  return supabase(env, "/rest/v1/rpc/accountbook_commit_import_v22960", {
    method: "POST", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ p_household_id: householdId, p_rows: rows, p_source_hash: sourceHash, p_expected_value: expectedValue }),
  });
}

function importStorageTextIssue(row = {}) {
  // PostgreSQL LEFT/text length counts Unicode code points, not UTF-16 units.
  for (const [field, max, code] of [["memo", 160, "memo_too_long"], ["payment_method", 40, "payment_too_long"]]) {
    const value = String(row[field] || "");
    if (/\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) return "invalid_field";
    if (Array.from(value).length > max) return code;
  }
  return "";
}

function cleanImportedRowsForInsert(rows = []) {
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return (rows || []).map((row) => {
    const out = { ...row };
    for (const key of Object.keys(out)) if (key.startsWith("_import_")) delete out[key];
    if (!uuidRe.test(String(out.user_id || ""))) delete out.user_id;
    if (!out.payment_method) out.payment_method = "";
    if (!out.memo) out.memo = "";
    if (!out.category) out.category = out.type === "income" ? "기타수입" : "기타지출";
    // V22.9.37 감사 SIM-7: 저장 직전 금액·날짜·구분을 공용 엄격 검증기로 다시 확인한다. Number("0x10")=16 처럼
    // 조용히 바뀌는 값은 저장하지 않고 행을 뺀다.
    out.amount = parseStrictAmount(out.amount, { min: 1 });
    out.transaction_date = parseStrictDate(out.transaction_date);
    return out;
  }).filter((row) => typeof row.household_id === "string" && row.household_id && (row.type === "income" || row.type === "expense") && row.amount !== null && row.transaction_date !== null && !importStorageTextIssue(row));
}

const IMPORT_FIELD_ALIASES = Object.freeze({
  currency: ["currency","currencycode","통화","통화코드","거래통화"],
  date: ["날짜","일자","일시","기준일","거래일","거래일자","거래일시","거래시간","사용일","사용일자","사용일시","이용일","이용일자","이용일시","승인일","승인일자","승인일시","결제일","결제일자","결제일시","매입일","작성일","등록일","발생일","회계일","전표일","date","datetime","transactiondate","transactiondatetime","purchasedate","approvaldate","postingdate"],
  type: ["구분","유형","종류","거래구분","거래유형","수입지출","수입지출구분","입출금","입출금구분","차변대변","debitcredit","type","transactiontype","inout"],
  income: ["수입","입금","입금액","수입액","수입금액","받은금액","대변","credit","income","deposit","moneyin","맡기신금액"],
  expense: ["지출","출금","출금액","지출액","지출금액","사용금액","사용액","이용액","실지출","실제지출","최종지출","승인금액","결제금액","매입금액","차변","debit","expense","withdrawal","withdraw","moneyout","지급","지급액","찾으신금액"],
  amount: ["금액","거래금액","거래액","원화금액","최종금액","청구금액","합계금액","이용금액","이용액","승인액","amount","value","price","total","transactionamount"],
  memo: ["내용","내역","내역명","거래내용","상세내역","지출내용","수입내용","적요","메모","비고","사용처","가맹점","가맹점명","상호","상호명","품목","품명","제목","설명","거래처","거래처명","수취인","보낸곳","받는분","memo","note","description","details","merchant","payee","title","item"],
  category: ["분류","카테고리","항목","대분류","중분류","소분류","세부분류","상세분류","지출분류","수입분류","태그","category","classification","class","tag"],
  payment: ["결제수단","결제방법","결제계정","지불수단","지급수단","수단","카드","카드명","계좌","계좌명","은행","금융기관","자산","payment","paymentmethod","method","card","account","bank","wallet"],
  spender: ["지출자","결제자","사용자","구성원","담당자","작성자","소유자","이름","닉네임","payer","spender","member","user","owner"],
  raw_text: ["원문","입력문","자연어","원본메모","원본내용","raw","rawtext","original","originaltext"],
  ignore: ["기록id","거래id","승인번호","전표번호","번호","순번","id","잔액","누계","통화","currency","상태","status"],
});

const IMPORT_FIELD_LABELS = Object.freeze({ date: "날짜", type: "구분", income: "수입금액", expense: "지출금액", amount: "금액", memo: "내용", category: "분류", payment: "결제수단", spender: "지출자", raw_text: "원문", ignore: "제외 열" });

const IMPORT_REJECTION_GUIDE = Object.freeze({
  preamble: ["제목·설명 행", "표 위의 제목이나 설명으로 판단했습니다. 거래 행은 그대로 두어도 되며 자동 제외됩니다."],
  repeated_header: ["반복된 제목 행", "여러 시트/표의 새 제목으로 인식해 다음 행부터 새 열 구성을 적용했습니다."],
  summary_row: ["합계·잔액 행", "합계와 잔액은 개별 거래가 아니어서 제외했습니다."],
  missing_date: ["날짜를 찾지 못함", "날짜/일자/거래일 열을 추가하거나 행에 ‘2026-07-15’처럼 날짜를 적어 주세요."],
  invalid_date: ["날짜 형식을 해석하지 못함", "예: 2026-07-15, 2026.7.15, 7월 15일, 46000(엑셀 날짜, 날짜 열) 형식으로 바꿔 주세요. 2000년~내년 밖의 연도는 날짜로 보지 않습니다."],
  missing_amount: ["금액을 찾지 못함", "금액·지출·수입·입금·출금 열을 추가하거나 ‘12,000원’처럼 적어 주세요."],
  invalid_amount: ["금액 형식을 해석하지 못함", "통화문자와 쉼표는 허용됩니다. 숫자 또는 ‘1만2천원’처럼 입력해 주세요."],
  amount_too_large: ["금액이 허용 범위를 초과함", "한 거래 금액은 20억 원 이하로 바꾼 뒤 다시 확인해 주세요. 자동으로 줄여 저장하지 않습니다."],
  ambiguous_amount: ["금액 후보가 여러 개라 확정하지 못함", "잔액/누계 열은 빼고 실제 거래금액 열의 제목을 금액·지출·수입 중 하나로 바꿔 주세요."],
  column_mismatch: ["제목 수와 값 수가 맞지 않음", "쉼표가 든 내용은 큰따옴표로 감싸거나, CSV 대신 탭으로 구분한 표를 붙여넣어 주세요."],
  both_income_expense: ["수입과 지출 금액이 한 행에 함께 있음", "한 거래 행에는 수입 또는 지출 금액 하나만 남겨 주세요."],
  unsupported_row: ["거래로 판단할 정보가 부족함", "날짜와 금액을 넣거나 ‘어제 점심 12000원 카드’처럼 한 문장으로 적어 주세요."],
  duplicate: ["기존 기록과 중복", "중복 건너뛰기가 켜져 있어 저장하지 않았습니다. 의도한 중복이면 옵션을 끄고 다시 가져오세요."],
  over_limit: ["한 번에 처리할 수 있는 행 수 초과", "분석 범위를 넘은 행은 파일을 나누어 다시 확인해 주세요. 앞의 저장 후보를 먼저 저장했다면 같은 연결로 다음 묶음을 분석할 수 있습니다."],
  write_failed: ["저장 안 됨", "이 행은 저장되지 않았어요. 원인을 확인한 뒤 이 행만 다시 가져와 주세요."],
  write_unknown: ["저장 여부 확인 필요", "저장됐는지 확인하지 못했어요. 다시 가져오기 전에 ‘가져온 기록 확인’에서 이 행이 있는지 먼저 확인해 주세요."],
  invalid_csv: ["CSV 따옴표 문법 오류", "표시한 원본 줄의 닫는 큰따옴표와 구분자를 확인해 주세요. 이 구간은 저장하지 않았습니다."],
  structure_limit: ["표 구조의 안전 한도 초과", "열이나 셀이 지나치게 많은 구간입니다. 필요한 거래 열만 남겨 표를 나눈 뒤 다시 확인해 주세요."],
  invalid_field: ["명시한 필드 값 확인 필요", "분류는 80자, 결제수단은 40자 이내이며 제어 문자를 포함할 수 없습니다. 다른 열에서 대신 채우지 않았습니다."],
  memo_too_long: ["메모 저장 한도 초과", "메모는 160자까지 저장할 수 있습니다. 원본을 자르거나 저장하지 않았습니다. 원본을 보관한 뒤 메모를 직접 수정해 다시 분석해 주세요."],
  payment_too_long: ["결제수단 저장 한도 초과", "결제수단은 40자까지 저장할 수 있습니다. 원본을 자르거나 저장하지 않았습니다. 원본을 보관한 뒤 결제수단을 직접 수정해 다시 분석해 주세요."],
  // V22.9.152 검토: 이 판 전 이름 규칙으로 내보낸 백업의 지출자 칸이 지금 규칙으로는 다른 사람을 가리키는 행(backup-import prepareMyImportEntry).
  ambiguous_spender: ["지출자 확인 필요", "지출자 칸의 이름이 누구인지 한 분으로 정할 수 없어 지출자를 정하지 않았습니다. 지출자 칸을 그분의 지금 이름으로 고친 뒤 다시 분석해 주세요."],
  invalid_spender: ["지출자 권한 확인 필요", "현재 가계부의 기록 가능한 참여자 한 명을 지정해야 합니다. 다른 사람의 지출자는 소유자·관리자만 지정할 수 있습니다."],
});

function normalizeImportHeader(value) {
  return String(value ?? "").normalize("NFKC").replace(/^\ufeff/, "").toLowerCase().replace(/[^0-9a-z가-힣]/g, "");
}

// Only the finite, product-owned aliases live for the lifetime of an isolate.
// User headers and source text are never retained in a global cache.
const IMPORT_ALIAS_INDEX = (() => {
  const exact = new Map(), fuzzy = [];
  let rank = 0;
  for (const [field, aliases] of Object.entries(IMPORT_FIELD_ALIASES)) {
    for (const alias of aliases) {
      const key = normalizeImportHeader(alias), item = { field, key, rank: rank++ };
      if (!exact.has(key)) exact.set(key, item);
      if (key.length >= 2) fuzzy.push(item);
    }
  }
  fuzzy.sort((a, b) => b.key.length - a.key.length || a.rank - b.rank);
  return { exact, fuzzy };
})();

// V22.9.80 T-29: 비슷한 이름으로 읽을 때 번호·주소 머리글은 내용·결제수단·금액으로 읽지 않는다. 머리글에 별칭 낱말이 들어 있기만 하면 읽어서
// ‘카드번호’(가린 카드번호 1234-56**-…)가 결제수단 이름으로, ‘입금계좌번호’가 수입 금액 열로 저장·판정되고 ‘가맹점주소’·‘가맹점번호’가 내용이
// 되어 주소 낱말(‘병원 앞’)이 분류를 정했다. 영문 ‘No.’ 도 ‘inout’(구분 별칭) 속 글자 둘이라 구분 열로 읽혀 행마다 경고가 붙었다.
// 이런 머리글은 제외 열(ignore)로 둔다 — 열 연결 화면에는 ‘제외 열’로 보이고 사용자가 직접 바꿀 수 있다. 정확히 같은 별칭(‘승인번호’·‘번호’ …)은
// 그대로이고, 예전에 아무 열로도 읽지 않던 머리글(‘주소’)도 그대로다.
const IMPORT_NUMBER_ADDRESS_HEADER = /번호|주소|number|address|^no$/;
// V22.9.81 U-12: 카드 끝자리 머리글(‘카드 끝 4자리’·‘카드뒷자리’·‘Card Last 4’)도 결제수단이 아니다. ‘카드’ 별칭이 들어 있어 결제수단으로 읽혀
// 끝 네 자리(‘1234’)가 결제수단 이름으로 저장됐다. 자리·끝자리 낱말이 든 머리글은 번호 머리글처럼 제외 열로 둔다(정확히 같은 별칭은 그대로).
const IMPORT_DIGIT_POSITION_HEADER = /자리|last\d|digits?$/;
// V22.9.81: 별칭이 더 긴 머리글 속에 든 쪽(앞 방향)에서 머리글이 다른 것을 뜻하는 경우(canonicalImportField 참고).
// 따로 쓴 낱말 ‘ID’(Record ID·user_id·UserId) — 낱말 속 글자(‘paid’·‘valid’)는 아니다.
const IMPORT_ID_WORD = /(?:^|[^A-Za-z])[Ii][Dd](?:$|[^A-Za-z])|[a-z]I[Dd](?:$|[^a-z])/;
const IMPORT_MONEY_FIELDS = new Set(["income", "expense", "amount"]);
// 금액 별칭 바로 뒤의 사람·곳 끝말(‘입금자명’·‘입금인’·‘지출처’·‘Depositor’) — 남은 꼬리 전체가 이 꼴일 때만 본다(‘입금자동이체금액’은 아니다).
const IMPORT_PERSON_PLACE_TAIL = /^(?:(?:자|인)(?:명|이름|성명)?|처(?:명)?|(?:or|er)s?(?:name)?)$/;
// 영문 금액 별칭 credit·debit 바로 뒤가 ‘card’ 하나뿐인 머리글(‘Credit Card’·‘Debit Card’ = 신용·체크카드)은 금액이 아니라 카드다.
// 한글 금액 별칭 뒤의 ‘카드’(‘지출(카드)’·‘결제금액(카드)’ = 카드로 낸 금액)와 ‘Credit Card Amount’는 예전 그대로 금액이다.
const IMPORT_CARD_TAIL = /^cards?$/;
// 금액 별칭 바로 뒤가 날짜 끝말(한글 네 자 이하 + ‘일’: ‘일’·‘처리일’·‘예정일’)인 머리글(‘지출일’·‘입금일’·‘입금처리일’)은 금액이 아니라 날짜다.
// ‘…요일’(요일 이름)은 날짜 칸이 아니라 빼고, ‘지출일자’·‘입금일시’는 예전처럼 날짜 별칭(일자·일시)으로 읽는다.
const IMPORT_DATE_TAIL = /^[가-힣]{0,4}일$/;
// 카드의 종류·구분 머리글(신용·체크·본인·가족이 적힌다). 머리글 전체가 이 꼴일 때만 본다(‘카드승인구분’처럼 다른 말이 든 머리글은 예전 그대로).
const IMPORT_CARD_KIND_HEADER = /^(?:이용|결제|사용)?(?:카드|card)(?:구분|종류|유형|type)$/;

function canonicalImportField(value = "") {
  const key = normalizeImportHeader(value);
  if (!key) return "";
  const exact = IMPORT_ALIAS_INDEX.exact.get(key)?.field;
  if (exact) return exact;
  // V22.9.81 U-12: 머리글이 별칭보다 짧은 쪽(별칭 속에 머리글이 든 경우)은 세 글자 이상이고 별칭의 앞부분일 때만 맞춘다(‘desc’→내용, ‘cat’→분류,
  // ‘pay’→결제수단). 예전에는 아무 자리든 맞춰 ‘결제’·‘사용’·‘이용’이 날짜(결제일자·사용일자·이용일자), ‘거래’가 통화(거래통화), ‘합계’가 금액,
  // ‘분’이 구분(수입지출구분), ‘in’이 원문(original)으로 읽혔다. 영문 ‘No’ 는 그렇게 맞춘 뒤 T-29 가 제외 열로 돌렸으므로 그대로 제외 열이다.
  if (key === "no") return "ignore";
  // V22.9.81: 별칭이 더 긴 머리글 속에 든 쪽(앞 방향)도 머리글이 다른 것을 뜻하면 그 별칭으로 맞추지 않는다. 열 연결 화면에서 직접 고를 수 있다.
  //  · 카드종류·카드구분·Card Type 은 수입·지출 구분이 아니라 카드 종류다(‘구분’·‘type’ 별칭). 예전에는 행마다 ‘구분 ‘신용’을 직접
  //    해석하지 못해’ 경고가 붙고, 영문 ‘Credit’(신용카드)은 수입으로 저장됐다. 제외 열로 둔다.
  if ((key.includes("카드") || key.includes("card")) && IMPORT_CARD_KIND_HEADER.test(normalizeImportHeader(String(value).replace(/\([^)]*\)|\[[^\]]*\]/g, "")))) return "ignore";
  let fuzzy = "";
  for (const item of IMPORT_ALIAS_INDEX.fuzzy) {
    if (key.includes(item.key)) {
      //  · 영문 ‘id’ 는 따로 쓴 낱말일 때만 기록ID(제외 열)다. ‘Paid’ 속 글자로 제외 열이 되지 않게 다음 별칭을 본다.
      if (item.key === "id" && !IMPORT_ID_WORD.test(String(value))) continue;
      //  · 금액 별칭 뒤에 사람·곳 끝말이 붙은 머리글(‘입금자명’·‘출금인’·‘지출처’)은 금액이 아니다. 예전에는 이름이 수입·지출 금액으로 읽혀
      //    그 행이 ‘금액 형식을 해석하지 못함’으로 빠졌다. 제외 열로 둔다.
      if (IMPORT_MONEY_FIELDS.has(item.field)) {
        const tail = key.slice(key.lastIndexOf(item.key) + item.key.length);
        if (IMPORT_PERSON_PLACE_TAIL.test(tail)) return "ignore";
        //  · 금액 별칭 뒤에 날짜 끝말이 붙은 머리글(‘지출일’·‘입금일’·‘입금처리일’)은 날짜다. 예전에는 날짜(‘2026-07-15’)가 수입·지출 금액으로 읽혀
        //    그 표의 모든 행이 ‘금액 형식을 해석하지 못함’으로 빠졌다(‘지출일,내용,금액’ 표 전체). 날짜 열로 둔다. 괄호 속 ‘(일)’(단위·주기)은
        //    날짜 끝말이 아니다(‘금액(일)’은 예전처럼 금액).
        if (tail.endsWith("일") && !tail.endsWith("요일")) {
          const bare = /[\[(]/.test(String(value)) ? normalizeImportHeader(String(value).replace(/\([^)]*\)|\[[^\]]*\]/g, "")) : key;
          const at = bare.lastIndexOf(item.key);
          if (at >= 0 && IMPORT_DATE_TAIL.test(bare.slice(at + item.key.length))) return "date";
        }
        //  · ‘Credit Card’·‘Debit Card’ 는 수입·지출 금액(credit·debit 별칭)이 아니라 신용·체크카드다. 예전에는 카드 이름(‘Visa 1234’)이 금액으로
        //    읽혀 행이 금액 오류로 빠졌다. 다음 별칭(‘card’ → 결제수단)을 본다 — ‘신용카드’·‘체크카드’ 머리글과 같다.
        if ((item.key === "credit" || item.key === "debit") && IMPORT_CARD_TAIL.test(tail)) continue;
      }
      fuzzy = item.field;
      break;
    }
    if (key.length >= 3 && item.key.startsWith(key)) { fuzzy = item.field; break; }
  }
  // V22.9.81: 따로 쓴 낱말 ‘ID’가 든 머리글(‘user_id’·‘Card ID’·‘Category ID’)도 번호 머리글처럼 식별값이다. 예전에는 ‘user’·‘card’ 별칭으로
  // 지출자·결제수단이 되어 ‘u_123’ 같은 값이 지출자·결제수단으로 읽혔다.
  return fuzzy && (IMPORT_NUMBER_ADDRESS_HEADER.test(key) || IMPORT_DIGIT_POSITION_HEADER.test(key) || IMPORT_ID_WORD.test(String(value))) ? "ignore" : fuzzy;
}

function canonicalImportHeaderField(value = "") {
  const key = normalizeImportHeader(value);
  if (!key) return "";
  const withoutBracketUnit = normalizeImportHeader(String(value || "").replace(/\([^)]*\)|\[[^\]]*\]/g, ""));
  const variants = [key, withoutBracketUnit, withoutBracketUnit.replace(/외화|원화|USD|EUR|JPY|KRW/gi,""), key.replace(/(?:kst|utc|서울시간|원화|krw|won|원|명|코드)$/i, "")].filter(Boolean);
  let first = null;
  for (const variant of variants) {
    const item = IMPORT_ALIAS_INDEX.exact.get(variant);
    if (item && (!first || item.rank < first.rank)) first = item;
  }
  return first?.field || "";
}

function importColumnMetadata(headers = []) {
  return headers.map((header) => {
    const key = normalizeImportHeader(header);
    const timeKey = (/[\[(]/.test(String(header)) ? normalizeImportHeader(String(header).replace(/\([^)]*\)|\[[^\]]*\]/g, "")) : key).replace(/(?:kst|utc|서울시간)$/, "");
    const timeOnly = /^(?:거래시간|사용시간|이용시간|승인시간|결제시간|시간|time|transactiontime)$/.test(timeKey);
    const field = timeOnly ? "time" : canonicalImportField(header);
    return { key, field, original_money: ["amount", "income", "expense"].includes(field), exact: timeOnly ? "time" : canonicalImportHeaderField(header), foreign: /외화|해외통화|USD|EUR|JPY|달러|엔화|유로/i.test(String(header)), local: /원화|KRW|won|\(원\)|\[원\]/i.test(String(header)), statement: importStatementColumnV229191(header) };
  });
}

const IMPORT_EDITABLE_FIELDS = Object.freeze(["date", "amount", "type", "income", "expense", "memo", "category", "payment", "spender", "ignore"]);

// V22.9.79 감사 E-15: 백업 CSV 내보내기(csvSafeText)는 =, +, -, @, 탭, 캐리지리턴으로 시작하는 글 앞에 엑셀 수식 방지용 작은따옴표를 붙인다.
// 다시 가져올 때 그 작은따옴표를 뺀다. 작은따옴표가 하나 이상 이어진 뒤에 수식 기호가 올 때만 하나를 빼므로, 진짜로 작은따옴표로
// 시작하는 글('점심')은 그대로 남고, 작은따옴표 뒤에 수식 기호가 오는 글('=x)은 내보낼 때 이미 하나가 더 붙어 있어 되돌아온다.
const IMPORT_GUARDED_FIELDS = new Set(["memo", "category", "payment", "spender", "raw_text"]);
function unguardImportText(value) {
  return typeof value === "string" && value.charCodeAt(0) === 39 && /^'+[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

// V22.9.79 감사 E-15: 이 앱이 내보낸 백업 CSV(열 9개가 모두 있는 표)인지. 내보낸 파일의 빈 칸은 "값이 없음"이므로 가져올 때 글에서 추측해
// 채우지 않는다. 열 이름은 import/csv-duplicates.js READABLE_CSV_COLUMNS 와 같아야 한다(검사기가 맞춰 본다).
const BACKUP_EXPORT_HEADER_KEYS = ["날짜", "구분", "금액", "분류", "내용", "결제수단", "지출자", "출처", "기록ID"].map(normalizeImportHeader);
function isBackupExportColumns(columns = []) {
  const keys = new Set(safeArray(columns).map((column) => column?.key));
  return BACKUP_EXPORT_HEADER_KEYS.every((key) => keys.has(key));
}

// V22.9.79 감사 E-11: 카드 명세서의 ‘결제방법’ 열에는 결제수단이 아니라 일시불·할부 같은 결제 방식이 적힌다. 이 값을 결제수단 이름으로 쓰면
// 결제수단별 통계에 ‘일시불’이 한 갈래로 생긴다. 이런 말만 적힌 칸은 결제수단으로 읽지 않는다(‘이용카드’ 열이 있으면 그 값을 쓴다).
// V22.9.185: 이 앱이 내보낸 백업의 결제수단 칸은 사람이 적은 값 그대로다. 예전에는 ‘일시불 (국민카드)’·‘3개월 할부’ 로 적은 기록을 백업에서 되가져오면
// 결제수단이 빈 채로 저장됐다(카드값 합계에서도 빠졌다). 백업 표는 거르지 않는다.
const IMPORT_INSTALLMENT_LABEL = /^(?:일시불(?:\s*\([^)]*\))?|할부|무이자(?:\s*할부)?|\d{1,2}\s*개월(?:\s*(?:무이자\s*)?할부)?|할부\s*\d{1,2}\s*개월?|\d{1,2}\s*회\s*할부)$/;
function isInstallmentLabel(value) {
  return IMPORT_INSTALLMENT_LABEL.test(String(value ?? "").trim());
}

function isImportSheetMarker(cells = []) {
  return /^(?:#\s*)?(?:시트|sheet)\s*[:：]/i.test(String(cells[0] || "").trim());
}

function importMappingPlan(table, headerIndex, maxRows, options = {}) {
  const delta = options.mappingDelta === undefined ? [] : options.mappingDelta;
  const fail = (message) => { throw new Error(`import_mapping_invalid:${message}`); };
  if (!Array.isArray(delta) || delta.length > 256) fail("열 연결은 한 번에 256개 이하로 수정해 주세요.");
  const sections = new Map();
  if (headerIndex >= 0) {
    let id = 1;
    sections.set(id, { id, header_index: headerIndex, headers: table[headerIndex], base: importColumnMetadata(table[headerIndex]) });
    for (let i = headerIndex + 1; i < Math.min(table.length, maxRows); i++) {
      if (!table[i].csv_error && !isImportSheetMarker(table[i]) && looksLikeImportHeader(table[i], options)) {
        id++;
        sections.set(id, { id, header_index: i, headers: table[i], base: importColumnMetadata(table[i]) });
      }
    }
  }
  const seen = new Set(), normalized = [];
  for (const item of delta) {
    if (!item || typeof item !== "object" || Array.isArray(item) || Object.keys(item).sort().join(",") !== "column_index,field,section") fail("열 연결 요청 형식을 확인해 주세요.");
    if (!Number.isInteger(item.section) || !Number.isInteger(item.column_index) || item.section < 1 || item.column_index < 0 || typeof item.field !== "string" || !IMPORT_EDITABLE_FIELDS.includes(item.field)) fail("표 구간·열 번호와 연결할 항목을 확인해 주세요.");
    const section = sections.get(item.section), key = `${item.section}:${item.column_index}`;
    if (!section || item.column_index >= section.headers.length || seen.has(key)) fail("없는 열이나 중복된 열 연결을 요청했습니다. 연결을 다시 확인해 주세요.");
    seen.add(key);
    const original = section.base[item.column_index];
    if (["currency", "raw_text", "time"].includes(original.field)) fail("통화·원문·시간 열은 자동 연결을 유지합니다. 이 열은 수정할 수 없습니다.");
    if (original.field !== item.field) normalized.push({ section: item.section, column_index: item.column_index, field: item.field });
  }
  normalized.sort((a, b) => a.section - b.section || a.column_index - b.column_index);
  for (const section of sections.values()) section.columns = section.base;
  for (const item of normalized) {
    const section = sections.get(item.section);
    if (section.columns === section.base) section.columns = section.base.map(column => ({ ...column }));
    Object.assign(section.columns[item.column_index], { field: item.field, exact: item.field, mapped: true }); // mapped: 사용자가 직접 연결한 열(V22.9.191 — 명세서 규칙이 건드리지 않는다)
  }
  for (const section of sections.values()) {
    if (section.columns === section.base) continue;
    const count = (columns, field) => columns.filter(column => column.field === field).length;
    for (const field of ["date", "amount", "type", "income", "expense", "payment", "spender"]) {
      if (count(section.columns, field) > Math.max(1, count(section.base, field))) fail(`${section.id}번째 표에서 ‘${IMPORT_FIELD_LABELS[field] || field}’ 연결이 겹칩니다. 기존 연결을 무시로 바꾸거나 새 연결을 해제해 주세요.`);
    }
    const mixed = columns => count(columns, "amount") > 0 && (count(columns, "income") > 0 || count(columns, "expense") > 0);
    if (mixed(section.columns) && !mixed(section.base)) fail(`${section.id}번째 표에 단일 금액과 수입·지출 금액이 함께 연결되었습니다. 사용할 금액 방식 하나를 선택해 주세요.`);
  }
  return { sections, headerIndexes: new Set([...sections.values()].map(section => section.header_index)), delta: normalized };
}

function effectiveImportColumns(headers, section, options = {}) {
  return options.mappingPlan?.sections.get(section)?.columns || importColumnMetadata(headers);
}

function importMappingSchema(table, plan, options = {}) {
  const limit = 64, total = [...plan.sections.values()].reduce((sum, section) => sum + section.headers.length, 0);
  const offset = Math.min(Math.max(0, Number.isInteger(options.mappingOffset) ? options.mappingOffset : 0), Math.max(0, total - 1));
  const sections = [];
  let position = 0;
  for (const section of plan.sections.values()) {
    const columns = [];
    const next = plan.sections.get(section.id + 1)?.header_index ?? table.length;
    const sample = table.slice(section.header_index + 1, Math.min(next, section.header_index + 4)).find(row => !row.csv_error && row.some(cell => String(cell).trim()));
    const aligned = sample ? alignImportCells(section.headers, sample, section.columns) : null;
    for (let index = 0; index < section.headers.length; index++, position++) {
      if (position < offset || position >= offset + limit) continue;
      const column = section.columns[index], base = section.base[index];
      columns.push({ column_index: index, title: String(section.headers[index]).slice(0, 80), automatic: base.field || "", field: column.field || "", readonly: ["currency", "raw_text", "time"].includes(base.field), sample: String((aligned?.matched ? aligned.cells : sample)?.[index] ?? "").slice(0, 48).replace(/\s+/g, " ") });
    }
    if (columns.length) sections.push({ section: section.id, header_row: section.header_index + 1, total_columns: section.headers.length, columns });
  }
  return { total_columns: total, offset, limit, shown: Math.min(limit, Math.max(0, total - offset)), sections };
}

function importHeaderScore(row = [], options = {}) {
  const cells = safeArray(row);
  // V22.9.26: 날짜나 숫자 금액이 든 행은 제목 행이 아니다. "2026-07-01,지출,4500,스타벅스,카페/간식,카드"
  // 처럼 구분·결제수단 셀이 제목 별칭과 같은 가장 흔한 거래 행이 반복 제목으로 오인돼 저장 0건이 됐다.
  const dataLike = cells.some((cell) => {
    const text = String(cell ?? "").trim();
    return /^[-+]?[\d,]+(?:\.\d+)?\s*원?$/.test(text) && Math.abs(Number(text.replace(/[^\d.-]/g, ""))) >= 1;
  }) || !!findImportDateInValues(cells, options);
  if (dataLike) return { score: 0, fields: new Set(), isHeader: false };
  const fields = new Set(cells.map(canonicalImportHeaderField).filter((field) => field && field !== "ignore"));
  const hasMoney = ["amount", "income", "expense"].some((field) => fields.has(field));
  let score = 0;
  if (fields.has("date")) score += 2;
  if (hasMoney) score += 3;
  if (fields.has("type")) score += 1;
  if (fields.has("memo")) score += 1;
  if (fields.has("category")) score += 1;
  if (fields.has("payment")) score += 1;
  return { score, fields, isHeader: !dataLike && hasMoney && fields.size >= 2 && score >= 4 };
}

function detectImportDelimiter(text = "") {
  const src = String(text || "").replace(/^\ufeff/, "");
  const sample = src.slice(0, 65536);
  const candidates = ["\t", ",", ";", "|"];
  let best = { delimiter: "", score: 0 };
  for (const delimiter of candidates) {
    const rows = parseDelimitedText(sample, delimiter, { retainRows: 30, sample: true });
    const widths = rows.map((row) => row.length).filter((n) => n > 1);
    if (!widths.length) continue;
    const common = widths.reduce((map, n) => (map[n] = (map[n] || 0) + 1, map), {});
    const stable = Math.max(...Object.values(common));
    const score = widths.length * 10 + stable * 4 + Math.max(...widths);
    if (score > best.score) best = { delimiter, score };
  }
  return best.delimiter;
}

function parseDelimitedText(text, delimiter = "", options = {}) {
  const src = String(text || "").replace(/^\ufeff/, "");
  const delim = delimiter || detectImportDelimiter(src) || "\t";
  const rows = [], retainRows = options.retainRows || 10100;
  let row = [], state = "start", line = 1, startLine = 1, total = 0, cells = 0, error = "", firstBreak = -1, recovered = false;
  let cellStart = 0, segmentStart = 0, parts = null, chunks = null, recordStart = 0;
  // An escaped quote must not allocate an array entry for the entire cell's
  // lifetime. Compact small fragments into bounded chunks while scanning.
  const addPart = part => {
    if (!part) return;
    parts.push(part);
    if (parts.length >= 1024) { chunks.push(parts.join("")); parts = []; }
  };
  // V22.9.164 Codex 재검토 W-R11: 칸은 끝 공백을 벗겨 돌려주는데 trim() 은 U+FEFF 도 벗긴다. U+FEFF 가 든 칸만 벗기기 전 글(큰따옴표를 푼 뒤)을 줄의
  // raw_cells(열거되지 않는 칸, 칸 번호 → 글)에 남긴다 — 백업 먼 해 날짜 예외(importBackupExactDateV229164)가 ‘맨 앞 BOM 하나’ 를 원래 칸에서 본다.
  let rawCells = null;
  const value = end => {
    let raw;
    if (!parts) raw = src.slice(cellStart, end);
    else {
      if (segmentStart >= 0) addPart(src.slice(segmentStart, end));
      chunks.push(parts.join(""));
      raw = chunks.join("");
    }
    if (raw.includes("\ufeff")) (rawCells ||= [])[row.length] = raw;
    return raw.trim();
  };
  const resetCell = start => { cellStart = start; segmentStart = start; parts = null; chunks = null; state = "start"; };
  const finish = end => {
    row.push(value(end));
    if (row.some(item => String(item).trim()) || error) {
      total++;
      if (rows.length < retainRows) {
        Object.defineProperties(row, { source_location: { value: { start_line: startLine, end_line: line, record: total } }, csv_error: { value: error }, ...(rawCells ? { raw_cells: { value: rawCells } } : {}) });
        rows.push(row);
      }
    }
    row = []; rawCells = null; resetCell(end + 1); error = ""; firstBreak = -1;
  };
  for (let i = 0; i <= src.length; i++) {
    if (i === src.length) {
      if (state === "quoted") {
        error = "unclosed_quote";
        // Recover once at the first physical break. A second malformed tail is
        // explicitly rejected as a range, avoiding quadratic rescans.
        if (firstBreak >= 0 && !recovered && !options.sample) {
          recovered = true;
          const resume = firstBreak;
          row = []; rawCells = null; parts = null; cellStart = recordStart; state = "plain";
          line = startLine; finish(resume);
          i = resume; line++; startLine = line; recordStart = resume + 1;
          continue;
        }
      }
      finish(i); break;
    }
    const ch = src[i], next = src[i + 1];
    if (state === "quoted") {
      if (ch === '"' && next === '"') { addPart(src.slice(segmentStart, i)); addPart('"'); segmentStart = i + 2; i++; }
      else if (ch === '"') { addPart(src.slice(segmentStart, i)); segmentStart = -1; state = "closed"; }
      else if (ch === "\n" || ch === "\r") {
        if (firstBreak < 0) firstBreak = ch === "\r" && next === "\n" ? i + 1 : i;
        line++; if (ch === "\r" && next === "\n") i++;
      }
    } else if (ch === delim) {
      row.push(value(i)); resetCell(i + 1); cells++;
      if (row.length >= 4096 || cells >= 250000) { error = "structure_limit"; finish(i + 1); rows.limited = true; break; }
    } else if (ch === "\n" || ch === "\r") {
      finish(i); if (ch === "\r" && next === "\n") { i++; resetCell(i + 1); }
      line++; startLine = line; recordStart = i + 1;
      if (options.sample && rows.length >= retainRows) break;
    } else if (ch === '"' && state === "start" && !src.slice(cellStart, i).trim()) { state = "quoted"; parts = []; chunks = []; segmentStart = i + 1; }
    else if (state === "closed") { if (!/\s/.test(ch)) error = "unexpected_after_quote"; }
    else state = "plain";
  }
  rows.total_rows = total; rows.physical_lines = line;
  return rows;
}

function splitDelimitedLine(line) {
  return parseDelimitedText(String(line || ""), detectImportDelimiter(line))[0] || [String(line || "").trim()];
}

function looksLikeImportHeader(row, options = {}) {
  return importHeaderScore(row, options).isHeader;
}

function getImportValue(obj, patterns) {
  const entries = Object.entries(obj || {}).map(([key, value]) => [normalizeImportHeader(key), value]);
  for (const pattern of patterns || []) {
    const p = normalizeImportHeader(pattern);
    const exact = entries.find(([key]) => key === p);
    if (exact && String(exact[1] ?? "").trim()) return exact[1];
  }
  return "";
}

function canonicalImportValue(obj = {}, field = "") {
  const direct = safeObject(obj.__canonical)[field];
  if (direct !== undefined && String(direct ?? "").trim()) return String(direct).trim();
  if (obj.__mapped === true) return "";
  for (const [key, value] of Object.entries(obj || {})) {
    if (key.startsWith("__")) continue;
    if (["amount","income","expense"].includes(field) && /외화|해외통화|USD|EUR|JPY|달러|엔화|유로/i.test(key)) continue;
    if (canonicalImportField(key) === field && String(value ?? "").trim()) return String(value).trim();
  }
  return "";
}

function findImportDateInValues(values, options = {}) {
  for (const value of values || []) {
    const d = parseImportDateCell(value, options);
    if (d) return d;
  }
  return "";
}

// V22.9.37 감사 N5·D6: 가져오기 날짜 전용 해석. 카카오·웹이 함께 쓰는 parseDateStrict 는 그대로 두고, 가져오기만
// 다음을 다르게 본다. (1) 다섯 자리 숫자(엑셀 일련번호)는 날짜 열 값일 때만(allowSerial) 날짜다 — 금액 칸의 38000·
// 52000 이 2004·2042년이 되지 않는다. (2) 두 자리 연도의 세 토막 날짜는 SheetJS 가 날짜 셀을 적는 M/D/YY 를 먼저
// 본다(10/12/25 → 2025-10-12). 월이 13 이상이면 YY/MM/DD 다(25.10.12 → 2025-10-12). (3) 연도는 2000년부터
// 내년까지만 받는다. 그 밖은 날짜가 아니라고 보고 행을 확인 필요(invalid_date)로 보낸다.
function importDateContext(options = {}) {
  if (options.dateContext) return options.dateContext;
  const referenceDate = parseStrictDate(options.referenceDate) || formatDate(nowKstDate());
  const explicit = Number.isInteger(Number(options.importYear)) && Number(options.importYear) >= 2000;
  const mode = ["default", "selected", "file"].includes(options.dateBasisMode) ? options.dateBasisMode : explicit ? "selected" : "default";
  return { reference_date: referenceDate, year: explicit ? Number(options.importYear) : Number(referenceDate.slice(0, 4)), mode, max_year: Number(referenceDate.slice(0, 4)) + 1 };
}

function importDateYearAllowed(ymd = "", options = {}) {
  const year = Number(String(ymd || "").slice(0, 4));
  return Number.isFinite(year) && year >= 2000 && year <= importDateContext(options).max_year ? String(ymd) : "";
}

// V22.9.164 W11(AGY 검토 C B3-4·N-3): 이 앱이 내보낸 백업 표(머리줄 9칸 — isBackupExportColumns, obj.__backup)의 날짜 칸이 YYYY-MM-DD 꼴 그대로이면
// 웹 저장과 같은 2000~2099년의 달력 날짜로 받는다. 위 ‘내년까지’ 는 은행·카드사 파일에서 금액·번호를 날짜로 잘못 읽지 않으려는 것인데, 앱이 웹에서 저장한
// 2028·2029년 기록(미리 산 숙소 등)을 내보낸 백업은 같은 앱에 다시 넣으면 ‘날짜 형식을 해석하지 못함’ 으로 빠졌다. 꼴이 정확히 YYYY-MM-DD 일 때만이고
// (다른 꼴·다른 파일은 예전 그대로), 달력에 없는 날(2028-02-30)과 2100년 이후는 여전히 날짜가 아니다(parseStrictDate).
// V22.9.164 Codex 처음 검토 W-R11: 칸의 실제 값만 본다 — 맨 앞 BOM 하나와 짝이 맞는 바깥 따옴표만 벗긴다. 예전에는 한쪽에만 붙은 작은따옴표(‘'2099-12-30’)와
// 날짜 가운데의 U+FEFF 까지 지운 뒤 먼 해 예외로 받았다(앱이 내보낸 백업 칸은 늘 따옴표 없는 YYYY-MM-DD 다).
// V22.9.164 Codex \uc7ac\uac80\ud1a0 W-R11: \uce78 \ub05d\uc744 \ubc97\uae30\uae30 \uc804 \uae00(obj.__date_raw \u2014 importObjectFromHeaders \uac00 \ub454\ub2e4, CSV \ub294 \ud070\ub530\uc634\ud45c\ub97c \ud47c \ub4a4)\uc5d0\uc11c \ubcf8\ub2e4. \ub9e8 \uc55e BOM \ud558\ub098\ub9cc
// \ubc97\uae30\uace0 \ub2e4\ub978 \uc790\ub9ac(\ub4a4\u00b7\uacb9\uce5c BOM)\uc5d0 U+FEFF \uac00 \ub0a8\uc73c\uba74 \uc608\uc678\ub85c \ubc1b\uc9c0 \uc54a\ub294\ub2e4 \u2014 \uce78 \uc77d\uae30\uc758 trim() \uc774 U+FEFF \ub3c4 \ubc97\uaca8, \uc608\uc804\uc5d0\ub294 \ub4a4 BOM\u00b7\uacb9\uce5c BOM \ub3c4 \ubc1b\uc558\ub2e4.
// \uc6d0\ub798 \uae00\uc744 \ubaa8\ub974\uba74(\uce78\uc744 \ud569\uce5c \uc904) \uc608\uc678\ub85c \ubc1b\uc9c0 \uc54a\ub294\ub2e4(\ubc14\ud0d5\ucc98\ub7fc \ub0b4\ub144\uae4c\uc9c0\uc758 \ub0a0\uc9dc\ub9cc).
function importBackupExactDateV229164(obj = {}) {
  if (obj?.__backup !== true || typeof obj.__date_raw !== "string") return "";
  let text = obj.__date_raw.replace(/^\ufeff/, "");
  if (text.includes("\ufeff")) return "";
  text = text.trim();
  const paired = text.match(/^(["'])(.*)\1$/);
  if (paired) text = paired[2].trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? (parseStrictDate(text) || "") : "";
}

// V22.9.164 Codex 처음 검토 W-R3: 날짜 열(머리줄의 날짜 칸)의 값은 칸 전체가 날짜(+ 시각·요일)일 때만 날짜로 읽는다. 아래 해석(parseDateStrict — 카카오
// 문장 속 날짜 찾기와 같은 함수)은 칸 안 어디서든 연-월-일을 찾아, ‘12026-12-10’·‘2026-12-10원’·‘2026-12-10~2026-12-12’ 가 모두 2026-12-10 으로 저장할
// 줄이 됐다. 세 토막(연·월·일) 날짜가 든 칸만 본다: 앞에 다른 글자가 없고, 날 뒤에는 빈칸/T + 시각(오전·오후·초·소수 초·시간대)과 요일(‘(목)’·‘목요일’)만 온다.
// 은행·카드사 내보내기 꼴(2026.12.10 14:23:05 · 2026/12/10 · 2026년 12월 10일 · 2026. 12. 10. 오후 2:23:05 · 2026.12.10(목) · 26.12.10 · 12/10/2026)은
// 그대로 받는다. 세 토막 날짜가 없는 칸(‘12/10’·‘12월 10일’·‘20261210’·엑셀 일련번호·‘어제’)과 날짜 열이 없는 줄·카카오 문장은 이 확인을 거치지 않는다(예전 그대로).
// 앞뒤 BOM·따옴표는 아래 readImportDateCell 과 같게 벗긴 뒤 본다(바탕에서 받던 ‘'2026-12-10’ 은 그대로). 칸이 64자를 넘으면 날짜 칸이 아니다.
// V22.9.164 Codex 재검토 W-R3: 바탕이 읽던 정확한 시각 꼴 셋을 다시 받는다 — 소수 초 1~9자리(‘10:00:00.1234567+09:00’·‘.123456789Z’), 괄호 요일 바로 뒤
// 시각(‘2026-12-10(목)14:30’ — 빈칸 없음), 괄호에 든 시간대(‘14:23:05 (KST)’·‘(UTC+09:00)’). 칸 전체 꼴 확인은 그대로라 위의 나쁜 꼴은 여전히 날짜가 아니다.
const IMPORT_DATE_THREE_PART_V229164 = /\d{1,4}\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]\s*\d{1,4}/;
const IMPORT_DATE_WEEKDAY_V229164 = String.raw`(?:\(\s*(?:[월화수목금토일](?:요일)?|mon|tue|wed|thu|fri|sat|sun)\s*\)|[월화수목금토일]요일|[월화수목금토일](?![가-힣]))`;
const IMPORT_DATE_ZONE_V229164 = String.raw`(?:kst|utc|gmt|(?:utc|gmt)?\s*[+-]\d{2}(?::?\d{2})?)`;
const IMPORT_DATE_TIME_V229164 = String.raw`(?:(?:오전|오후|am|pm)\s*)?\d{1,2}(?::\d{2}(?::\d{2}(?:\.\d{1,9})?)?|\s*시(?:\s*\d{1,2}\s*분(?:\s*\d{1,2}\s*초)?)?)(?:\s*(?:am|pm))?(?:\s*(?:z|${IMPORT_DATE_ZONE_V229164}|\(\s*${IMPORT_DATE_ZONE_V229164}\s*\)))?`;
const IMPORT_DATE_CELL_SHAPE_V229164 = new RegExp(String.raw`^(?:20\d{2}\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]\s*\d{1,2}\s*(?:일|\.)?|\d{1,2}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*(?:20\d{2}|\d{1,2})\.?)`
  + String.raw`(?:\s*${IMPORT_DATE_WEEKDAY_V229164})?(?:(?:\s+|t|(?<=\)))${IMPORT_DATE_TIME_V229164})?(?:\s*${IMPORT_DATE_WEEKDAY_V229164})?\s*$`, "i");
function importDateCellShapeOkV229164(value) {
  const text = String(value ?? "").replace(/\ufeff/g, "").trim().replace(/^["']|["']$/g, "").trim();
  if (!IMPORT_DATE_THREE_PART_V229164.test(text)) return true;
  return text.length <= 64 && IMPORT_DATE_CELL_SHAPE_V229164.test(text);
}

function isTwoDigitYearImportDate(value = "") {
  return /^\d{1,2}\s*[.\/-]\s*\d{1,2}\s*[.\/-]\s*\d{2}(?:\s|$)/.test(String(value ?? "").trim());
}

// V22.9.79 감사 E-1: 한 번의 해석 동안만 쓰는 기억 칸. 같은 날짜 칸을 제목 행 판정·합계 행 판정·부호 규칙·연도 찾기·본 해석에서
// 행마다 네다섯 번 읽는데, 값과 날짜 기준(dateContext)이 같으면 결과도 같다. 사용자 칸 값은 전역에 남기지 않고 해석이 끝나면 버린다.
let importParseScope = null;
const IMPORT_SCOPE_DATE_LIMIT = 8192;
const IMPORT_SCOPE_TYPE_LIMIT = 4096;

function parseImportDateCell(value, options = {}) {
  const scope = importParseScope, context = options.dateContext;
  if (!scope || !context) return readImportDateCell(value, options);
  let known = scope.dates.get(context);
  if (!known) scope.dates.set(context, known = new Map());
  const key = (options.allowSerial === true ? "s|" : "-|") + String(value ?? "");
  let date = known.get(key);
  if (date === undefined) {
    date = readImportDateCell(value, options);
    if (known.size < IMPORT_SCOPE_DATE_LIMIT) known.set(key, date);
  }
  return date;
}

function readImportDateCell(value, options = {}) {
  const text = String(value ?? "").replace(/\ufeff/g, "").trim().replace(/^["']|["']$/g, "").trim();
  if (!text) return "";
  if (/^\d{5}(?:\.\d+)?$/.test(text)) return options.allowSerial === true ? importDateYearAllowed(parseDateStrict(text), options) : "";
  const parts = text.match(/^(\d{1,2})\s*[.\/-]\s*(\d{1,2})\s*[.\/-]\s*(\d{1,2})(?:\s|$)/);
  if (parts) {
    const monthDayYear = parts[3].length === 2 ? safeYmd(2000 + Number(parts[3]), Number(parts[1]), Number(parts[2])) : "";
    const yearMonthDay = parts[1].length === 2 ? safeYmd(2000 + Number(parts[1]), Number(parts[2]), Number(parts[3])) : "";
    return importDateYearAllowed(monthDayYear || yearMonthDay, options);
  }
  const short = text.match(/^(\d{1,2})\s*(?:[./-]|월\s*)(\d{1,2})\s*일?$/);
  if (short) {
    const context = importDateContext(options);
    let year = context.year;
    const date = safeYmd(year, Number(short[1]), Number(short[2]));
    if (date && context.mode === "default" && (Date.parse(date) - Date.parse(context.reference_date)) / 86400000 > 183) year--;
    return importDateYearAllowed(safeYmd(year, Number(short[1]), Number(short[2])), options);
  }
  return importDateYearAllowed(parseDateStrict(text), options);
}

// V22.9.164 Codex 재검토(날짜 열 없는 줄): 글 속 첫 연-월-일 토막(quickInputDate 가 읽는 ‘2026-12-02’ 꼴 — 그 읽기는 일 뒤 경계를 보지 않는다)의 일 자리에
// 숫자가 세 자리 넘게 이어지면(‘2026-12-021 가게’·‘2026-12-100 가게’) 그 토막으로 읽은 날짜는 날짜가 아니다 — 예전에는 2026-12-02·2026-12-10 으로 저장할 줄이
// 됐다. 읽은 날짜가 그 토막의 앞 두 자리로 만든 날짜와 같을 때만이다(‘어제’ 처럼 다른 말로 읽은 날짜는 그대로). quickInputDate 는 1년 캐시 자산과 같은 코드라
// 바꾸지 않고 여기서 거른다(카카오 날짜 읽기도 그대로).
const IMPORT_FREE_DATE_TOKEN_V229164 = /(?:^|\s)(20\d{2})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d+)/;
function importFreeTextDateOverrunV229164(raw = "", read = "") {
  const m = String(raw).match(IMPORT_FREE_DATE_TOKEN_V229164);
  if (!m || m[3].length <= 2 || !read) return false;
  return read === `${m[1]}-${m[2].padStart(2, "0")}-${m[3].slice(0, 2).padStart(2, "0")}`;
}

// V22.9.181 R4: 달·연도·월·말일을 쓴 날짜 말을 끝까지 읽지 못한 줄(‘지난달 25만원 학원비’·‘2026-12-021 가게’·‘작년 12-31 택시’)도 넘친 토막과 같다 — 날짜 없는 줄처럼 오늘로 채우지 않는다.
// 날짜가 아닐 수 있는 숫자 꼴(‘노트북 할부 13/24’)은 예전처럼 둔다.
const IMPORT_CUT_DATE_V229181 = /(?:달|년|해|월)\s*\d|말일|(?:^|\s)20\d{2}[.\-/]/;
// 띄어 쓴 돈 단위가 이어지는가(‘2월 29 만원’ 의 29 는 날이 아니라 금액이다).
const IMPORT_DAY_MONEY_V229181 = /^\s*(?:원(?![가-힣])|[억만천백십])/;
// 머리글 없는 줄의 첫머리나 칸 하나가 달·날 꼴인데 그 해에 없는 날이다(2025년을 고른 파일의 ‘2/29’, ‘4/31’) — 날짜 없는 줄처럼 오늘로 채우지 않는다. 달·날로 볼 수 없는 수(‘13/24’)는 예전 그대로다.
const IMPORT_MONTH_DAY_HEAD_V229181 = /^\s*(0?[1-9]|1[0-2])\s*(?:[./-]|월\s*)(0?[1-9]|[12]\d|3[01])\s*일?(?=\s|$)/;
function importNoSuchDayV229181(value, options = {}) {
  const text = foldInputWidth(String(value ?? "")), m = IMPORT_MONTH_DAY_HEAD_V229181.exec(text);
  return !!m && !IMPORT_DAY_MONEY_V229181.test(text.slice(m[0].length)) && !safeYmd(importDateContext(options).year, Number(m[1]), Number(m[2]));
}

// 자연어·행 전체 텍스트에서 날짜를 찾을 때도 다섯 자리 숫자 하나뿐인 텍스트는 엑셀 일련번호로 읽지 않는다.
// state 를 넘기면 위 넘친 토막으로 날짜를 버렸을 때 state.overrun = true 로 알린다(부르는 쪽이 ‘날짜 없음 → 오늘’ 대신 invalid_date 로 보낸다).
function importDateFromFreeText(text = "", options = {}, state = null) {
  const raw = String(text ?? "").trim();
  if (!raw || /^\d{5}(?:\.\d+)?$/.test(raw)) return "";
  const strict = parseImportDateCell(raw, options);
  if (strict) return strict;
  const context = importDateContext(options);
  const monthDay = raw.match(/(?:^|\s)(\d{1,2})\s*(?:월\s*|[./-])(\d{1,2})\s*일?(?=\s|$|[.,!?](?!\d))/);
  // V22.9.181 R4: 연도를 지정한 가져오기도 공용 날짜 읽기(quickInputDate)가 읽는 글에서만 그 달·날을 지정 연도로 바꾼다 — ‘12월 2.5’·‘12월 25 만원’ 은 날짜를 끝까지 읽지 못한 글이다.
  // 2월 29일은 기준일의 해에 없어도 지정 연도에는 있을 수 있다. 지정 연도에 없는 날이면 오늘로 채우지 않고 읽지 못한 날짜로 알린다.
  const quick = quickInputDate(raw, context.reference_date), leapDay = !!monthDay && Number(monthDay[1]) === 2 && Number(monthDay[2]) === 29
    && (/[일/]/.test(monthDay[0]) || !IMPORT_DAY_MONEY_V229181.test(raw.slice(monthDay.index + monthDay[0].length)));
  if (monthDay && context.mode !== "default" && (quick || leapDay) && !/(?:재작년|작년|지난\s*해|올해|금년|내년|다음\s*해)/.test(raw)) {
    const chosen = parseImportDateCell(`${monthDay[1]}/${monthDay[2]}`, options);
    if (!chosen && state && IMPORT_CUT_DATE_V229181.test(raw)) state.overrun = true;
    return chosen;
  }
  if (importFreeTextDateOverrunV229164(raw, quick) || (!quick && IMPORT_CUT_DATE_V229181.test(raw) && explicitDateIntent(raw))) {
    if (state) state.overrun = true;
    return "";
  }
  return importDateYearAllowed(quick, options);
}

// V22.9.159 (Codex 처음 검토 16·17): 금액 칸이 수입·지출 방향을 정하는 규칙(D1)은 수입(입금)·지출(출금) 금액 칸이 둘 다 있는 표 — 통장 꼴 — 에서만 쓴다.
// ‘승인금액’·‘결제금액’ 처럼 지출 칸 별칭인 금액 칸 하나만 있는 카드 명세서는 승인과 취소를 한 칸에 적으므로 구분 글·취소 문맥이 먼저다(예전 그대로).
// 외화 금액 칸은 세지 않는다(해석이 원화 금액 칸만 쓰는 것과 같다).
// V22.9.159 (Codex 재검토 16): 통장 꼴로 세는 칸은 제목이 수입·지출 금액 칸 별칭과 꼭 같은 칸(‘입금액’·‘출금액(원)’·‘맡기신금액’·‘찾으신금액’ 등 —
// canonicalImportHeaderField)이나 열 연결에서 수입·지출 금액으로 지정한 칸뿐이다(두 경우 모두 칸의 exact 가 field 와 같다). ‘입금상태’·‘입금계좌’·
// ‘입금은행’ 처럼 ‘입금’ 이 든 금액 아닌 칸은 열 연결이 예전처럼 수입 칸으로 어림해 읽어도 통장 꼴을 만들지 않는다 — 처음 고침은 빈 ‘입금상태’ 칸 하나로
// ‘승인금액’ 하나뿐인 카드 명세서를 통장 꼴로 보아 ‘수입·카드취소 10,000’ 을 지출 후보로 바꿨다(관리자 길은 저장하지 않았다).
const IMPORT_FOREIGN_HEADER_V229159 = /외화|해외통화|USD|EUR|JPY|달러|엔화|유로/i;
function importBankbookColumnsV229159(columns = [], headers = []) {
  const has = (field) => safeArray(columns).some((column, index) => column?.field === field && column.exact === field && !column.foreign && !IMPORT_FOREIGN_HEADER_V229159.test(String(headers[index] ?? "")));
  return has("income") && has("expense");
}
// 한 행(가져오기 객체)이 통장 꼴 표에서 왔는가. 제목 행으로 만든 객체는 표의 칸 구성(__bankbook)을, 그 밖의 객체는 칸 이름(키)이 수입·지출 금액 칸
// 별칭과 꼭 같은지를 본다(Codex 재검토 16 — 어림해 읽은 칸 이름과 그 이름으로 채운 __canonical 의 칸은 세지 않는다).
function importBankbookRowV229159(obj = {}) {
  if (obj.__mapped === true) return obj.__bankbook === true;
  const fields = new Set();
  for (const header of safeArray(obj.__headers)) if (!IMPORT_FOREIGN_HEADER_V229159.test(String(header))) fields.add(canonicalImportHeaderField(header));
  for (const key of Object.keys(obj || {})) if (!key.startsWith("__") && !IMPORT_FOREIGN_HEADER_V229159.test(key)) fields.add(canonicalImportHeaderField(key));
  return fields.has("income") && fields.has("expense");
}

// V22.9.159 (Codex 재검토 17): 한 행에서 금액을 읽을 칸의 차례 — 행 해석(normalizeImportedRecordDetailed)과 파일 부호 추론(detectImportSignConvention)이
// 이 함수 하나를 같이 쓴다. 수입(입금) 금액 칸 > 지출(출금) 금액 칸 > 금액 칸 차례로 금액이 0 보다 큰 칸을 고른다(행 해석의 예전 차례 그대로).
// 예전에는 부호 추론만 표의 왼쪽부터 처음 금액이 든 칸을 골라, ‘거래금액,입금액,출금액’ 에 ‘-10000,-10000,(빈칸)’ 인 두 행이 거래금액이 앞이면
// 음수 = 지출 파일(행은 수입 둘, 기본 선택), 입금액이 앞이면 보통 파일(행은 지출 둘, 확인 필요)이 됐다.
function importPickMoneyV229159(incomeInfo = {}, expenseInfo = {}, amountInfo = {}) {
  if (incomeInfo.amount > 0) return { info: incomeInfo, field: "income" };
  if (expenseInfo.amount > 0) return { info: expenseInfo, field: "expense" };
  return { info: amountInfo, field: "amount" };
}
// 부호 추론에서 한 행의 수입·지출·금액 칸마다 값을 읽을 칸 번호(없으면 -1). 가져오기 객체(importObjectFromHeaders)가 행 해석에 넘기는 값과 같은 칸을
// 고른다 — 외화 칸은 빼고, 값이 든 첫 칸, 원화 표시 칸(local)이 있으면 그 칸.
function importMoneyColumnIndexesV229159(columns = [], headers = [], cells = []) {
  const indexes = { income: -1, expense: -1, amount: -1 };
  safeArray(columns).forEach((column, index) => {
    const field = column?.field;
    if (!["income", "expense", "amount"].includes(field) || column.foreign || IMPORT_FOREIGN_HEADER_V229159.test(String(headers[index] ?? ""))) return;
    if (!String(cells[index] ?? "").trim()) return;
    if (column.local || indexes[field] < 0) indexes[field] = index;
  });
  return indexes;
}
// V22.9.191(V188:F-25): 위에서 고른 칸이 할인·적립·세금이나 외국 돈의 칸이면 다시 본다(statement-columns-v229191.js). 행 해석과 파일 부호 추론이 같은 칸을 쓰도록 이 함수 하나로 정한다.
// 돌려주는 indexes 는 다시 본 칸이고, review 는 그 까닭이다(null = 고른 칸 그대로).
function importReviewedMoneyV229191(columns = [], headers = [], cells = []) {
  const indexes = importMoneyColumnIndexesV229159(columns, headers, cells);
  if (importParseScope?.plainMoney) return { indexes, review: null }; // 관리자 가져오기의 행 차례(adminImportPlainOrderV229191)
  const at = safeArray(columns).findIndex((column, index) => column?.field === "currency" && String(cells[index] ?? "").trim());
  const currency = at < 0 ? "" : importForeignCurrencyCellV229181(String(cells[at])) ? "foreign" : "won";
  const review = importStatementMoneyV229191(safeArray(columns), cells, indexes, currency, parseImportAmountCell);
  if (review && importParseScope) importParseScope.moneyReviewed = true;
  if (!review || review.reject) return { indexes, review };
  const reviewed = { ...indexes, [review.field]: review.index };
  // 까닭 없이 다른 칸으로 바꾼 줄도 운영판이 읽던 금액과 다르면(운영판이 읽지 못하던 줄이면) 확인할 줄이다 — 운영판과 다른 금액은 확인 없이 저장하지 않는다. 읽지 못하는 칸이 있어 운영판이 뺀 줄도 같다(‘출금액(VND)’ 이 ‘정산중’ 이고 ‘원화금액’ 이 3000).
  // 숫자가 같아도 운영판이 외화라 받지 않던 줄이면 같다: 고른 칸에 외화 기호가 있거나(‘$100’ 옆의 ‘100’), 외화 통화·외화 열이 있는데 운영판이 고른 칸이 원화 열(column.local)이 아닌 줄(‘이용금액(단위:원)’).
  if (!review.ask) {
    const infos = (from) => ["income", "expense", "amount"].map((field) => parseImportAmountCell(from[field] >= 0 ? String(cells[from[field]] ?? "").trim() : ""));
    const before = infos(indexes), was = importPickMoneyV229159(...before).info, now = importPickMoneyV229159(...infos(reviewed)).info;
    const abroad = currency === "foreign" || safeArray(columns).some((column) => column?.foreign), local = Object.values(indexes).some((index) => columns[index]?.local);
    if (IMPORT_FOREIGN_MARK_V22994.test(was.raw) || abroad && !local || before.some((info) => !info.valid) || was.amount !== now.amount || !!was.negative !== !!now.negative) review.ask = "changed";
  }
  return { indexes: reviewed, review };
}
// V22.9.191: 취소 칸이 취소라고 말하는 줄인가. 행 해석과 파일 부호 추론이 같이 쓴다. 사용자가 직접 연결한 열은 보지 않는다.
const importCanceledRowV229191 = (columns = [], cells = []) => !importParseScope?.plainMoney && safeArray(columns).some((column, index) => !column.mapped && importCanceledCellV229191(column.statement?.cancel, cells[index]));

// V22.9.181 A2-11: 금액 열(금액·수입·지출 — 외화 열은 아니다)이 있는 행인가. 그 칸이 모두 비었으면 금액을 적지 않은 행이다: 내용의 숫자(‘버스 1001’·‘주차 1204’)를 금액으로
// 찾지 않는다. ‘키: 값’ 줄은 값이 빈 ‘금액:’ 도 금액 열이다(importKeyValueObject 가 빈 값으로 남긴다). 금액 열이 없는 표·글은 예전처럼 행 안에서 금액을 찾는다.
const IMPORT_MONEY_FIELDS_V229181 = new Set(["amount", "income", "expense"]);
function importHasMoneyFieldV229181(obj = {}) {
  if (obj.__mapped === true) return obj.__has_money === true;
  return Object.keys(obj || {}).some((key) => !key.startsWith("__") && IMPORT_MONEY_FIELDS_V229181.has(canonicalImportField(key)));
}

// 날짜 열(제목 표의 date 필드, 키:값 행의 날짜 항목, 객체의 날짜 키)이 있는 행인지.
function importHasDateField(obj = {}) {
  if (obj.__mapped === true) return obj.__has_date === true;
  if (safeArray(obj.__headers).some((header) => canonicalImportField(header) === "date")) return true;
  if (Object.prototype.hasOwnProperty.call(safeObject(obj.__canonical), "date")) return true;
  return Object.keys(obj || {}).some((key) => !key.startsWith("__") && canonicalImportField(key) === "date");
}

// V22.9.37 감사 T9: 칸 경계가 곧 단어 경계다. "합계,,123000" 처럼 쉼표로 이은 행의 합계 칸은 쉼표에 붙어 있어 예전의
// 공백 경계 규칙에 걸리지 않았고, 날짜가 있으면 지출로 저장됐다. 합계·총계·소계·월계는 칸 하나가 그 말이면(앞에
// "7월"·"지출"·"총" 같은 말, 뒤에 숫자·콜론만 허용) 날짜가 있어도 거래가 아니다. 누계·잔액은 메모에 섞일 수 있어
// 예전처럼 날짜 없는 행에서만 본다.
function isImportSummaryRow(cells = [], raw = "", options = {}) {
  const summaryCell = (cell, pattern) => {
    const match = cell.match(pattern);
    if (!match) return false;
    const prefix = cell.slice(0, match.index).trim();
    return !prefix || /^[0-9A-Za-z가-힣\s]+$/.test(prefix) && prefix.split(/\s+/).length <= 3;
  };
  const totalCell = /(?:합계|총계|소계|월계)\s*[:：]?\s*(?:[-−]?[\d,.]+\s*원?)?$/;
  const balanceCell = /(?:누계|잔액)\s*[:：]?\s*(?:[-−]?[\d,.]+\s*원?)?$/;
  const values = safeArray(cells).map((cell) => String(cell ?? "").replace(/\s+/g, " ").trim()).filter(Boolean);
  if (values.some((cell) => summaryCell(cell, totalCell))) return true;
  if (findImportDateInValues(values, options)) return false;
  return values.some((cell) => summaryCell(cell, balanceCell)) || /(?:^|\s)(합계|총계|소계|월계|누계|잔액)(?:\s|$)/.test(String(raw || ""));
}

// V22.9.37 감사 T10: 파일 전체의 부호 규칙. 금액이 있는 행 중 둘 이상·절반 이상이 음수이고, 양수인데 지출로 적힌 행과
// 음수인데 수입으로 적힌 행이 하나도 없으면 "음수 = 지출, 양수 = 수입"으로 내보낸 파일(signed)이다. 그 밖(양수 지출
// 사이의 음수 몇 건)은 예전처럼 취소·환불로 본다(default). 제목 행이 없는 표·자연어는 규칙을 정하지 않는다.
// V22.9.94 C-8: 환불 말(환불·환급·반품·취소·refund·cancel)이 든 음수 행은 부호 규칙의 근거로 세지 않는다. 은행식 부호 파일에서는 환불이 양수로 오므로
// 음수 환불 행은 예전 규칙(음수 = 취소·환불)에 맞는 행이다. 예전에는 이런 행이 둘 이상이면 그것만으로 부호 파일이 되어, 한 행이면 환급(수입)·확인
// 필요이던 ‘지출,-100,커피 환불’ 이 두 행이면 둘 다 양수 지출로 기본 선택되고 같은 파일의 양수 행(‘점심 3000’)은 수입이 됐다.
// 수수료·위약금·배송비·반품비(비용), 환불·취소 불가, 입금·수입 취소는 환불 말로 보지 않는다.
const IMPORT_REFUND_WORD_V22994 = /환불|환급|반품|취소|refund|cancel/i;
const IMPORT_REFUND_EXCEPT_V22994 = /수수료|위약금|배송비|택배비|반송비|반품비|(?:환불|취소)\s*불가|(?:입금|수입)\s*취소|\bfees?\b/i;
function importRefundContextV22994(text = "") {
  const value = String(text ?? "");
  return IMPORT_REFUND_WORD_V22994.test(value) && !IMPORT_REFUND_EXCEPT_V22994.test(value);
}

// V22.9.181 A2-12: 부호 규칙은 저장 후보가 될 수 있는 행만 보고 정한다. 예전에는 날짜가 없어 빠지는 음수 행 둘(‘,버스,-1500’·‘,커피,-4900’)이 규칙을 정해 같은 파일의 ‘점심 12000’ 이
// 수입으로 기본 선택됐다. 음수 행이 둘 이상이라 부호 파일일 수 있을 때만 본다(그 밖의 파일은 예전과 같은 일만 한다). 행 해석(normalizeImportedRecordDetailed)이 거절하는 까닭 — 읽지 못한 금액 칸, 수입·지출 금액이 함께 든 행, 외화, 금액 상한, 글자 수, 날짜 — 을 같은 함수로 본다.
// 결제수단 칸(비었으면 결제수단을 적은 구분 칸 — ‘신한카드’)과, 분류·결제수단 칸이 저장할 수 없는 글(너무 긴 분류·제어 문자)인가. 행 해석과 부호 규칙이 같은 함수를 쓴다.
function importPaymentCellV229181(obj) {
  const payment = canonicalImportValue(obj, "payment"), typeVal = canonicalImportValue(obj, "type");
  return !payment && typeVal && !normalizeImportTypeValue(typeVal) && /(카드|현금|계좌|페이|은행)/i.test(typeVal) ? typeVal : payment;
}
function importLabelIssueV229181(obj) {
  const category = canonicalImportValue(obj, "category");
  return category.length > 80 || [importPaymentCellV229181(obj), category].some((value) => /[\u0000-\u001f\u007f]/.test(value));
}
function importSignRowSavableV229181(obj, infos, options) {
  const money = importPickMoneyV229159(...infos).info;
  if (infos.some((info) => info.present && !info.valid) || infos[0].amount > 0 && infos[1].amount > 0) return false;
  if (money.amount > MAX_TRANSACTION_AMOUNT || IMPORT_FOREIGN_MARK_V22994.test(money.raw || "")) return false;
  if (!obj.__local_money && (obj.__foreign_money || importForeignCurrencyCellV229181(canonicalImportValue(obj, "currency")))) return false;
  if (importLabelIssueV229181(obj) || importStorageTextIssue({ memo: canonicalImportValue(obj, "memo"), payment_method: importPaymentCellV229181(obj) })) return false;
  return !!(importRowDateV229181(obj, obj.__context, obj.__context.join(" "), options) || importBackupExactDateV229164(obj));
}

function detectImportSignConvention(table = [], headerIndex = -1, maxRows = 5000, options = {}) {
  const summary = { mode: "default", amount_rows: 0, negative_rows: 0 };
  if (headerIndex < 0 || !safeArray(table[headerIndex]).length) return summary;
  let headers = table[headerIndex];
  let sectionId = 1;
  let columns = effectiveImportColumns(headers, sectionId, options);
  let fields = columns.map((column) => column.field);
  let bankbook = importBankbookColumnsV229159(columns, headers);
  let backupTable = isBackupExportColumns(columns);
  let positiveExpense = 0;
  let negativeIncome = 0;
  let refundNegative = 0;
  let canceledNegative = 0;
  let replaced = false;
  const moneyRows = [], doubtful = [];
  for (let i = headerIndex + 1; i < Math.min(table.length, maxRows); i++) {
    const cells = safeArray(table[i]);
    if (!cells.some((cell) => String(cell ?? "").trim())) continue;
    if (cells.csv_error) continue;
    if (isImportSheetMarker(cells)) continue;
    if (options.mappingPlan?.headerIndexes.has(i)) { headers = cells; columns = effectiveImportColumns(headers, ++sectionId, options); fields = columns.map(column => column.field); bankbook = importBankbookColumnsV229159(columns, headers); backupTable = isBackupExportColumns(columns); continue; }
    const aligned = alignImportCells(headers, cells, columns);
    let money = null;
    let moneyField = "";
    let moneyInfos = [];
    let typed = "", unsure = false;
    if (aligned.matched) {
      // V22.9.159 (Codex 재검토 17): 금액 칸은 행 해석과 같은 차례(importPickMoneyV229159)로 고른 칸 하나만 본다 — 칸마다 행 해석이 읽는 값(외화 칸은
      // 빼고, 값이 든 첫 칸, 원화 표시 칸이 있으면 그 칸)을 놓고 수입 > 지출 > 금액. 예전에는 왼쪽부터 처음 금액이 든 칸이라 칸 순서에 따라 행 해석과
      // 다른 칸을 봤다. 구분 칸의 글과 고른 금액 칸 가운데 뒤에 있는 쪽이 구분(typed)이 되는 것은 예전 그대로다(통장 꼴은 아래에서 금액 칸으로 정한다).
      const reviewed = backupTable ? null : importReviewedMoneyV229191(columns, headers, aligned.cells), moneyIndexes = reviewed ? reviewed.indexes : importMoneyColumnIndexesV229159(columns, headers, aligned.cells);
      unsure = !!reviewed?.review?.ask && reviewed.review.ask !== "changed";
      if (reviewed?.review) replaced = true;
      if (reviewed?.review?.reject) continue; // 외화뿐이라 저장하지 않는 줄
      const infoAt = (index) => parseImportAmountCell(index >= 0 ? String(aligned.cells[index] ?? "").trim() : "");
      moneyInfos = [infoAt(moneyIndexes.income), infoAt(moneyIndexes.expense), infoAt(moneyIndexes.amount)];
      const picked = importPickMoneyV229159(...moneyInfos);
      const pickedIndex = picked.info.amount > 0 ? moneyIndexes[picked.field] : -1;
      fields.forEach((field, index) => {
        const value = String(aligned.cells[index] ?? "").trim();
        if (!value) return;
        if (field === "type") typed = normalizeImportTypeValue(value) || typed;
        if (index !== pickedIndex) return;
        money = picked.info; moneyField = picked.field; if (moneyField !== "amount") typed = moneyField;
      });
    }
    // V22.9.159 (Codex 처음 검토 17): 통장 꼴 표는 행 해석(D1)처럼 금액이 든 수입·지출 칸이 구분 글보다 먼저다 — 열을 다 본 뒤 정하므로 칸 순서와 상관없다.
    // 예전에는 구분 칸이 금액 칸 뒤에 있으면 구분 글이, 앞에 있으면 금액 칸이 이겨, 같은 행을 칸 순서만 바꿔도 파일의 부호 규칙(음수 = 지출인가)과
    // 행의 구분이 달라졌다(입금액 −10,000 + 구분 ‘출금’ 두 행 = 수입 둘 / 지출 둘). 금액 칸이 하나뿐인 표는 예전 그대로다.
    if (bankbook && (moneyField === "income" || moneyField === "expense")) typed = moneyField;
    // 금액이 없는 행만 제목 행인지 본다(제목 판정은 비싸고, 금액이 있는 행은 제목이 아니다).
    if (!money) {
      if (!options.mappingPlan && looksLikeImportHeader(cells, options)) { headers = cells; columns = effectiveImportColumns(headers, ++sectionId, options); fields = columns.map((column) => column.field); bankbook = importBankbookColumnsV229159(columns, headers); backupTable = isBackupExportColumns(columns); }
      continue;
    }
    const inferenceCells = aligned.cells.filter((_, index) => ["date", "amount", "income", "expense", "memo", "type", "category", "payment"].includes(columns[index]?.field));
    if (isImportSummaryRow(inferenceCells, inferenceCells.join(" "), options)) continue;
    const refund = money.negative && typed !== "income" && importRefundContextV22994(inferenceCells.join(" "));
    // V22.9.191: 금액을 정하지 못한 줄은 파일의 부호 규칙을 정하는 데 쓰지 않고 따로 센다(아래). 취소 칸이 취소라고 말하는 음수 줄도 따로 센다.
    const canceled = !unsure && money.negative && typed !== "income" && !backupTable && importCanceledRowV229191(columns, aligned.cells);
    (unsure ? doubtful : moneyRows).push({ negative: money.negative, typed, refund, canceled, infos: moneyInfos, headers, columns, cells, aligned: aligned.cells });
  }
  const mayBeSigned = [...moneyRows, ...doubtful].filter((row) => row.negative).length >= 2;
  const savable = (row) => importSignRowSavableV229181(importObjectFromHeaders(row.headers, row.aligned, row.columns, isBackupExportColumns(row.columns), row.cells), row.infos, options);
  for (const row of mayBeSigned ? moneyRows.filter(savable) : moneyRows) {
    summary.amount_rows += 1;
    if (row.negative) {
      summary.negative_rows += 1;
      if (row.typed === "income") negativeIncome += 1;
      else if (row.refund) refundNegative += 1;
      else if (row.canceled) canceledNegative += 1;
    }
    else if (row.typed === "expense") positiveExpense += 1;
  }
  // 음수 행 수(negative_rows)는 미리보기 안내용으로 그대로 두고, 판정에는 환불 말이 없는 음수 행만 쓴다(행 수와 절반 비교 모두).
  const signedNegative = summary.negative_rows - refundNegative, plainNegative = signedNegative - canceledNegative;
  const signed = (negative, rows) => negative >= 2 && negative * 2 >= rows && positiveExpense === 0 && negativeIncome === 0;
  if (signed(signedNegative, summary.amount_rows)) {
    // V22.9.191: 음수인 취소 줄은 부호 파일의 취소된 지출일 수도, 카드 명세서의 취소 금액일 수도 있다. 취소 줄을 빼고 세어도 같은 규칙이면 그대로 정하고, 달라지면 정하지 못한 파일(unsure)로 두어
    // 구분이 없는 행을 모두 확인할 행으로 남긴다 — 세면 ‘취소 둘 + 지출’ 의 지출이 수입이 되고, 빼면 ‘-12000 · 취소 -9000 · 50000’ 의 수입이 지출이 됐다. 읽는 값은 취소가 아닌 음수가 있으면 예전 그대로다.
    if (!signed(plainNegative, summary.amount_rows - canceledNegative)) summary.unsure = true;
    if (plainNegative > 0) summary.mode = "signed";
  }
  // V22.9.191: 금액을 정하지 못한 줄까지 세면 부호 규칙이 달라지는 파일도 정하지 못한 파일이다 — 빼고만 세면 ‘-10000? · -20000? · 50000’ 의 수입이 확인 표시 없는 지출이 됐다.
  const doubts = mayBeSigned ? doubtful.filter(savable) : [], doubtNegative = doubts.filter((row) => row.negative && row.typed !== "income" && !row.refund).length;
  if (signed(signedNegative, summary.amount_rows) !== signed(signedNegative + doubtNegative, summary.amount_rows + doubts.length)) summary.unsure = true;
  // 다시 본 칸이 있는 파일은 운영판이 읽던 금액으로 정한 규칙과도 견준다 — 다르면 다시 보지 않은 줄의 구분까지 말없이 뒤집힌다.
  if (replaced && importParseScope && !importParseScope.plainMoney) {
    importParseScope.plainMoney = true;
    try { if (detectImportSignConvention(table, headerIndex, maxRows, options).mode !== summary.mode) summary.unsure = true; } finally { importParseScope.plainMoney = false; }
  }
  return summary;
}

// V22.9.95 R-19: 가져오기에서 금액·자연어로 읽는 칸(칸이 하나인 줄은 그 줄)의 글자 수 상한. 메모 저장 한도(160자)와 같다.
// 더 긴 칸은 금액 정규식과 자연어 해석이 길이의 제곱으로 느려져(숫자 4만 자 칸 하나에 4초 넘게) 읽지 않는다. 앞 160자만 잘라 읽지도 않는다 —
// 잘라 읽으면 ‘5000 …(긴 빈칸)… 만’ 처럼 예전에 거절하던 칸이 다른 금액이 된다. 긴 칸은 예전처럼 ‘잘못된 금액’·‘메모 저장 한도 초과’ 로 빠진다.
const IMPORT_CELL_TEXT_MAX_V22995 = 160;

// 글자(코드 포인트) 수가 상한을 넘는지. 긴 글 전체를 배열로 만들지 않고 상한 + 1 자까지만 센다.
function importTextOverCapV22995(text = "") {
  const value = String(text ?? "");
  if (value.length <= IMPORT_CELL_TEXT_MAX_V22995) return false;
  let count = 0;
  for (const _ of value) if (++count > IMPORT_CELL_TEXT_MAX_V22995) return true;
  return false;
}

// V22.9.126 FC-6(4차): 점 금액 칸. 아래 칸 읽기가 통화 표시·괄호·부호를 뗀 숫자(numeric)가
//  (가) 천 단위 점 꼴(12.000·1.200.000, 맨 앞 묶음은 0 으로 시작하지 않음)이거나
//  (나) 고치기 전 이 읽기가 ‘.0…’ 끝으로만 받던 꼴 중 0 이 셋 이상(12000.000·1,000.000·12.0000)이면 dotted 다.
//      정수 부분이 0 인 칸(0.000·000.000·0,000.000)은 되물을 금액이 없으므로 넣지 않는다(5차, 앞의 (?=…[1-9])).
// 칸 읽기는 이 꼴을 금액으로 받지 않는다(그대로 읽지 못한 칸). dotted 는 머리글 없는 표가 그 줄을 자연어 해석으로 넘기지 않고 되묻는 데만 쓴다.
// 전화번호(010.1234.5678·02.123.4567)·환율(1,350.500)·좌표(37.5665)·무게(0.500)는 이 꼴이 아니다.
const IMPORT_THOUSANDS_DOT_NUMBER_V229126 = /^[1-9]\d{0,2}(?:\.\d{3})+$/;
const IMPORT_OLD_ZERO_TAIL_NUMBER_V229126 = /^(?=[\d,]*[1-9])(?:\d+|\d{1,3}(?:,\d{3})+)\.0{3,}$/;

function parseImportAmountCell(value = "") {
  const raw = String(value ?? "").normalize("NFKC").trim();
  if (!raw || /^(?:-|—|–)$/.test(raw)) return { amount: 0, present: !!raw, valid: true, negative: false, raw };
  // V22.9.95 R-19: 상한을 넘는 칸은 금액으로 읽지 않는다(잘못된 금액). 외화 표시 검사는 예전처럼 칸 전체(raw)로 한다.
  if (importTextOverCapV22995(raw)) return { amount: 0, present: true, valid: false, negative: false, raw };
  let numeric = raw, negative = false, signs = 0, won = false, clash = false;
  if (/^\(.*\)$/.test(numeric)) { negative = true; signs++; numeric = numeric.slice(1, -1).trim(); }
  // V22.9.95 R-19: 끝의 ‘원’·krw·won 을 뗄 때 `\s*(?:원|krw|won)$` 꼴은 긴 빈칸 뒤에서 제곱 시간이 걸려, 끝 글자만 맞춘 뒤 앞 빈칸은 trimEnd 로 뗀다(결과 같음).
  const stripCurrency = text => {
    const head = text.replace(/^(?:₩|￦|\$|krw(?=[\d\s−△▲-])|won(?=[\d\s−△▲-]))\s*/i, "");
    const unit = /(?:원|krw|won)$/i.exec(head);
    if (unit) won = true;
    return (unit ? head.slice(0, unit.index).trimEnd() : head).trim();
  };
  numeric = stripCurrency(numeric);
  if (/^[-−△▲]/.test(numeric)) { negative = true; signs++; numeric = numeric.slice(1).trim(); }
  if (/[-−]$/.test(numeric)) { negative = true; signs++; numeric = numeric.slice(0, -1).trim(); }
  numeric = stripCurrency(numeric);
  let amount = 0;
  if (signs > 1) amount = NaN;
  // V22.9.126 FC-6: 소수점 뒤 0은 두 자리까지만 원 단위의 끝(12000.00)으로 본다. ‘12.000원’ 은 천 단위 점일 수 있어 12원으로 읽지 않고 금액을 읽지 못한 칸으로 둔다.
  else if (/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.0{1,2})?$/.test(numeric)) amount = Number(numeric.replace(/,/g, ""));
  else if (numeric.length <= 120 && /^[0-9일이삼사오육칠팔구십백천만억영공.,\s]+$/.test(numeric) && /[십백천만억]/.test(numeric)) {
    const whole = (text) => { const spans = moneyTokenSpans(text); return spans.length === 1 && spans[0].start === 0 && spans[0].end === text.length ? spans[0].amount : NaN; };
    amount = whole(numeric);
    // V22.9.181 A7-01: ‘원’ 을 떼고 읽은 금액이 칸 그대로 읽은 금액과 다르면(‘2만3원’ 은 20,003원인데 떼면 ‘2만3’ = 23,000원, ‘1천2원’·‘1억2원’) 어느 쪽인지 정하지 않고 읽지 못한 칸으로 둔다.
    // clash 는 머리글 없는 표가 그 줄을 자연어 해석으로 넘겨 다른 금액으로 저장하지 않게 하는 표시다(dotted 와 같은 쓰임).
    // 이어 쓴 두 금액(‘2천만3천원’)처럼 일부만 읽히는 칸도 같다 — 자연어 해석이 뒤쪽 3,000원만 읽는다.
    if (Number.isFinite(amount) ? won && whole(`${numeric}원`) !== amount : moneyTextCutV229181(won ? `${numeric}원` : numeric)) { amount = NaN; clash = true; }
  }
  else {
    amount = NaN;
    // ‘원’ 이 가운데 든 칸(‘2천만원 3천원’·‘5000원 3000원’)은 금액이 둘이다 — 자연어 해석이 뒤쪽 하나만 읽어 저장할 줄로 만들지 않게 같은 표시를 한다.
    if (numeric.length <= 120 && numeric.includes("원") && /[\d십백천만억]/.test(numeric) && /^[0-9일이삼사오육칠팔구십백천만억영공원.,\s]+$/.test(numeric)) clash = true;
  }
  const valid = Number.isSafeInteger(amount) && amount >= 0;
  const dotted = !valid && (IMPORT_THOUSANDS_DOT_NUMBER_V229126.test(numeric) || IMPORT_OLD_ZERO_TAIL_NUMBER_V229126.test(numeric));
  return { amount: Number.isFinite(amount) ? amount : 0, present: true, valid, negative, raw, dotted, clash };
}

// V22.9.94 C-7: 외화 표시. 머리글 있는 표의 금액 칸과 머리글 없는 행에서 금액을 찾은 칸이 같은 기준을 쓴다(₩·￦·원·KRW·won 은 원화).
// 예전에는 머리글 없는 행의 금액 추론이 이 검사 앞에 있어 ‘2026-07-01,커피,$100’ 이 100원 지출로 기본 선택됐다.
const IMPORT_FOREIGN_MARK_V22994 = /[$¥€£]|USD|EUR|JPY|GBP|CNY|달러|유로|엔화|파운드|위안/i;
const IMPORT_LOCAL_MARK_V22994 = /원|[₩￦]|krw|won/i;
// 숫자에 붙은 외화 표시(앞: $100·US$ 100·USD 100·¥1,000·$1.5만, 뒤: 100$·100 EUR·100 dollars·3달러). 자연어 해석(parseTransaction)은
// $·€ 같은 기호를 빈칸으로 지우고 숫자만 읽으므로(‘커피 €100’ 이 100원), 이 꼴을 지운 글에서도 같은 금액이 읽힐 때만 원화 금액으로 본다.
// 뒤에 붙는 꼴은 숫자 덩어리의 첫 자리에서만 시작하고(?<![\d,.]) 부호 앞뒤 빈칸을 한 번만 읽어, 긴 숫자·빈칸 칸에서도 시간이 길이에 비례한다.
const IMPORT_FOREIGN_AMOUNT_TOKEN_V22994 = /(?:[$¥€£]|(?<![A-Za-z])(?:USD|EUR|JPY|GBP|CNY|RMB|HKD|AUD|CAD|CHF|SGD|TWD|THB|VND|PHP|NZD)(?![A-Za-z]))\s*(?:[-−+]\s*)?\d(?:[\d,.]*\d)?(?:\s*[십백천만억])*|(?<![\d,.])\d(?:[\d,.]*\d)?(?:\s*[십백천만억])*\s*(?:[$¥€£]|(?:USD|EUR|JPY|GBP|CNY|RMB|HKD|AUD|CAD|CHF|SGD|TWD|THB|VND|PHP|NZD|dollars?|euros?|yen|yuan)(?![A-Za-z])|달러|유로|엔화|파운드|위안)/gi;
// 머리글 없는 표에서 통화 코드·기호만 적힌 칸(제목 없는 통화 열).
const IMPORT_FOREIGN_CODE_CELL_V22994 = /^(?:[$¥€£]|US\$|USD|EUR|JPY|GBP|CNY|RMB|HKD|AUD|CAD|CHF|SGD|TWD|THB|VND|PHP|NZD|달러|유로|엔|엔화|파운드|위안)$/i;

function importForeignAmountRejectionV22994(rowNumber = 0, rawText = "") {
  return { row: null, rejection: importRejection("ambiguous_amount", rowNumber, rawText), warnings: ["외화 금액을 원화로 자동 환산하지 않습니다."] };
}

// 칸 전체가 외화 금액인지(‘€1’·‘USD 1’·‘(-$100)’·‘000$’). 메모 속 외화(‘커피 €3’·‘PHP7 교재’)는 아니다.
function importForeignAmountOnlyV22994(value = "") {
  const text = String(value ?? "").normalize("NFKC");
  const rest = text.replace(IMPORT_FOREIGN_AMOUNT_TOKEN_V22994, "");
  return rest !== text && !rest.replace(/[\s()+\-−]/g, "");
}

function importForeignNaturalAmountV22994(text = "", amount = 0) {
  const folded = String(text ?? "").normalize("NFKC");
  const stripped = folded.replace(IMPORT_FOREIGN_AMOUNT_TOKEN_V22994, " ");
  if (stripped === folded) return false;
  const rest = parseTransaction(stripped, {});
  return !rest.ok || rest.amount !== amount;
}

// V22.9.81: 머리글 없는 쉼표 표에 따옴표 없이 쓴 천 단위 쉼표(‘2026-07-15,5,000원,커피’)는 칸이 ‘5’·‘000원’으로 나뉘어, 0원인 ‘000원’이
// 후보에서 빠지고 ‘5’ 하나가 금액(5원)이 됐다(메모 ‘000원 커피’, 기본 선택). 0으로 시작하는 3자리 칸(‘000’·‘050’, 끝에 ‘원’ 가능)은 홀로 쓴
// 수가 아니므로 바로 앞의 1~3자리 칸(또는 이미 이은 금액)에 이어 한 금액으로 읽는다(‘1,000,000원’도 같다, ‘원’이 붙은 칸에서 끝).
// 0으로 시작하지 않는 3자리 칸(‘3,500’·‘2,500원’·‘1,000,500’의 500)은 따로 쓴 수량·횟수·금액일 수 있어 잇지 않는다 — 예전처럼 금액 후보가
// 여럿이면 확인 필요로 뺀다.
const IMPORT_SPLIT_LEAD = /^[-−]?[₩￦]?[1-9]\d{0,2}$/;
const IMPORT_SPLIT_GROUP = /^(0\d{2})(\s*원)?$/;
function joinImportSplitThousandCells(cells = []) {
  let out = null;
  for (let i = 0; i < cells.length; i++) {
    const lead = String(cells[i] ?? "").normalize("NFKC").trim();
    let group = IMPORT_SPLIT_LEAD.test(lead) && i + 1 < cells.length ? String(cells[i + 1] ?? "").normalize("NFKC").trim().match(IMPORT_SPLIT_GROUP) : null;
    if (!group) { if (out) out.push(cells[i]); continue; }
    const parts = [lead];
    let j = i + 1;
    while (group) {
      parts.push(group[0]);
      j += 1;
      group = !group[2] && j < cells.length ? String(cells[j] ?? "").normalize("NFKC").trim().match(IMPORT_SPLIT_GROUP) : null;
    }
    out = out || cells.slice(0, i);
    out.push(parts.join(","));
    i = j - 1;
  }
  if (!out) return cells;
  if (cells.source_location) out.source_location = cells.source_location;
  return out;
}

// V22.9.79 감사 E-1: 구분 칸은 "지출"·"수입"처럼 같은 값이 거의 모든 행에서 반복된다. 빈 칸은 바로 돌려주고, 같은 값은 해석 한 번 안에서 다시 계산하지 않는다.
function normalizeImportTypeValue(value = "") {
  if (value === "" || value === null || value === undefined) return "";
  const scope = importParseScope;
  if (scope && typeof value === "string") {
    let type = scope.types.get(value);
    if (type === undefined) {
      type = readImportTypeValue(value);
      if (scope.types.size < IMPORT_SCOPE_TYPE_LIMIT) scope.types.set(value, type);
    }
    return type;
  }
  return readImportTypeValue(value);
}

const IMPORT_EXPENSE_WORD_V229181 = /(지출|출금|사용|결제|구매|매입|차변|debit|expense|withdraw|money\s*out|\bout\b)/i;
function readImportTypeValue(value = "") {
  const text = normalizeText(value).toLowerCase();
  if (!text) return "";
  if (/(수입|입금|받음|급여|매출|대변|credit|income|deposit|money\s*in|\bin\b)/i.test(text)) return "income";
  if (IMPORT_EXPENSE_WORD_V229181.test(text)) return "expense";
  return "";
}

function importRejection(code = "unsupported_row", rowNumber = 0, raw = "") {
  const [reason, suggestion] = IMPORT_REJECTION_GUIDE[code] || IMPORT_REJECTION_GUIDE.unsupported_row;
  return { row_number: rowNumber, reason_code: code, reason, suggestion, raw: String(raw || "").replace(/\s+/g, " ").trim().slice(0, 240) };
}

function importObjectFromHeaders(headers = [], cells = [], columns = importColumnMetadata(headers), backup = false, sourceRow = null) {
  const obj = Object.assign(Object.create(null), { __canonical: Object.create(null), __mapped: true, __backup: backup === true, __has_date: columns.some((column) => column.field === "date"), __has_money: columns.some((column) => IMPORT_MONEY_FIELDS_V229181.has(column.field) && !column.foreign), __context: [], __headers: headers, __cells: cells });
  const localMoney = new Set();
  let dateIndex = -1;
  headers.forEach((header, index) => {
    const column = columns[index];
    const key = column.key || `col${index + 1}`;
    const field = column.field;
    const cell = cells[index] ?? "";
    const value = IMPORT_GUARDED_FIELDS.has(field) ? unguardImportText(cell) : cell;
    const moneyField = ["amount", "income", "expense"].includes(field);
    const foreign = column.foreign;
    if (foreign && (moneyField || column.original_money || /금액|amount|통화|currency/i.test(String(header)))) { obj.__foreign_money = true; return; }
    obj[key] = value;
    const local = moneyField && column.local;
    if (["date", "amount", "income", "expense", "memo", "type", "category", "payment"].includes(field)) obj.__context.push(value);
    if (field && !["ignore", "time"].includes(field) && String(value).trim() && !(field === "payment" && backup !== true && isInstallmentLabel(value))) {
      if (local || !obj.__canonical[field]) {
        obj.__canonical[field] = String(value).trim();
        if (field === "date") dateIndex = index;
      } else if (field === "memo" || field === "category") obj.__canonical[field] = `${obj.__canonical[field]} / ${String(value).trim()}`;
      if (local) localMoney.add(field);
    }
  });
  obj.__local_money = localMoney.size > 0;
  // V22.9.191(V188:F-25): 고른 금액 칸이 낸 돈이 아니거나 외국 돈이면 다시 본 칸의 값을 쓴다. 정하지 못했으면 까닭(__money_ask)을 남겨 확인할 줄로 둔다. 취소 칸이 취소라고 말하는 줄도 표시한다.
  if (backup !== true) {
    const { review } = importReviewedMoneyV229191(columns, headers, cells);
    if (review?.reject) { obj.__foreign_money = true; obj.__local_money = false; }
    else if (review) {
      obj.__canonical[review.field] = String(cells[review.index] ?? "").trim();
      obj.__money_ask = IMPORT_STATEMENT_ASK_V229191[review.ask] || "";
      if (review.won) obj.__local_money = true;
    }
    obj.__canceled = importCanceledRowV229191(columns, cells);
  }
  // V22.9.164 Codex 재검토 W-R11: 백업 표는 날짜로 읽은 칸의 벗기기 전 글을 __date_raw(열거되지 않는 칸)에 둔다 — CSV 는 U+FEFF 가 든 칸만 표 읽기가
  // 남긴 글(sourceRow.raw_cells)이고 나머지 칸은 벗겨도 같은 글이다(JSON 표 칸은 벗기지 않은 글). 칸 수를 맞추느라 칸을 합친 줄(alignImportCells)은 원래 칸
  // 자리를 알 수 없어, 원래 글이 남은 줄이면 모르는 것(null)으로 둔다.
  if (backup === true && dateIndex >= 0) {
    const rawCells = sourceRow?.raw_cells;
    const raw = !rawCells ? cells[dateIndex] : sourceRow.length === cells.length ? (rawCells[dateIndex] ?? cells[dateIndex]) : null;
    Object.defineProperty(obj, "__date_raw", { value: raw == null ? null : String(raw) });
  }
  // V22.9.159 (Codex 처음 검토 16): 행 칸이 비어도 표가 통장 꼴인지 알 수 있게 칸 구성으로 적어 둔다(__canonical 에는 값이 든 칸만 있다).
  obj.__bankbook = importBankbookColumnsV229159(columns, headers);
  return obj;
}

function alignImportCells(headers = [], cells = [], columns = null) {
  const out = safeArray(cells).slice();
  const warnings = [];
  if (!headers.length || out.length <= headers.length) return { cells: out, warnings, matched: true };
  const fields = (columns || importColumnMetadata(headers)).map((column) => column.exact);
  const moneyIndexes = fields.map((field, index) => (["amount", "income", "expense"].includes(field) ? index : -1)).filter((index) => index >= 0);
  for (const index of moneyIndexes) {
    while (out.length > headers.length && index + 1 < out.length) {
      const left = String(out[index] || "").normalize("NFKC").trim().replace(/[₩￦$\s]/g, "");
      const right = String(out[index + 1] || "").normalize("NFKC").trim().replace(/[₩￦$\s]/g, "");
      if (!/^\(?-?\d{1,3}(?:,\d{3})*$/.test(left) || !/^\d{3}(?:\.\d+)?(?:원|krw|won)?\)?$/i.test(right)) break;
      out.splice(index, 2, `${out[index]},${out[index + 1]}`);
      if (!warnings.includes("따옴표 없이 쉼표가 들어간 금액을 한 값으로 복원했습니다.")) warnings.push("따옴표 없이 쉼표가 들어간 금액을 한 값으로 복원했습니다.");
    }
  }
  if (out.length > headers.length) {
    if (moneyIndexes.some(index => /^[-−]?\d+$/.test(String(out[index] || "").trim()) && /^\d{1,2}$/.test(String(out[index + 1] || "").trim()))) return { cells: out, warnings, matched: false };
    const memoIndex = fields.findIndex((field) => field === "memo");
    if (memoIndex >= 0 && memoIndex < out.length) {
      const extra = out.length - headers.length;
      out.splice(memoIndex, extra + 1, out.slice(memoIndex, memoIndex + extra + 1).join(", "));
      warnings.push("따옴표 없이 쉼표가 들어간 내용을 한 값으로 합쳤습니다.");
    }
  }
  return { cells: out, warnings, matched: out.length === headers.length };
}

// V22.9.80 T-28: ‘키: 값’ 줄에서 분류를 추정하는 데 쓰는 항목. 내용·분류·구분·원문의 값만 글로 읽는다(날짜·금액·결제수단·지출자·제외 열은 글이 아니다).
const IMPORT_EVIDENCE_FIELDS = new Set(["memo", "category", "type", "raw_text"]);

// V22.9.181: 쉼표로 이은 ‘키: 값’ 줄(‘날짜: 2026-12-20, 내용: 버스 1001, 금액: 1500’)은 항목으로 나누지 않고 줄에서 금액을 찾는다. 그 줄에 금액 항목이 적혀 있으면 그 값의 글을 돌려준다(비었으면 "") —
// 찾은 금액이 그 값과 다르면 저장할 줄로 만들지 않는다(예전에는 버스 번호 1,001원, ‘금액: 12,500’ 은 쉼표 뒤 500원이 됐다). 금액 항목이 없으면 null.
function importStatedMoneyTextV229181(line = "") {
  const label = (part) => /^\s*([^:=：＝]{1,40})[:=：＝]([^]*)$/.exec(part);
  const parts = String(line || "").split(/[,，|;\t]/), at = parts.findIndex((part) => { const m = label(part); return !!m && IMPORT_MONEY_FIELDS_V229181.has(canonicalImportField(m[1])); });
  if (at < 0) return null;
  const rest = parts.slice(at + 1), next = rest.findIndex((part) => label(part));
  return [label(parts[at])[2], ...(next < 0 ? rest : rest.slice(0, next))].join(",").trim();
}

function importKeyValueObject(line = "") {
  // V22.9.181: 항목 이름 뒤의 전각 쌍점(‘금액： 1500’)도 쌍점이다 — 예전에는 그 항목을 읽지 못해 내용의 숫자(‘버스 1001’)가 금액이 됐다.
  const parts = String(line || "").split(/[|;\t]+/).map((part) => part.trim().replace(/^([^:=：＝]{1,40})[：＝]/, "$1:")).filter(Boolean);
  const pairs = [];
  // V22.9.80 T-28: 분류 근거로 읽을 말. 위 항목의 값과 ‘키: 값’ 꼴이 아닌 글만 든다. 알 수 없는 키(‘지점: 인터넷’)의 값과 날짜·금액·결제수단
  // 같은 항목은 뺀다 — 예전에는 줄 전체를 근거로 써서 ‘인터넷’이 통신비를 정했다(제목이 있는 표가 읽는 열의 글만 근거로 쓰는 것과 같은 기준).
  const evidence = [];
  const blankMoney = [];
  for (const part of parts) {
    const match = part.match(/^([^:=]{1,40})\s*[:=]\s*(.+)$/);
    // V22.9.181 A2-11: 값이 빈 ‘금액:’ 은 적지 않은 금액이다 — 빈 값으로 남겨 다른 항목의 숫자를 금액으로 찾지 않게 한다(importHasMoneyFieldV229181).
    const blank = match ? null : part.match(/^([^:=]{1,40})[:=]$/);
    if (blank && IMPORT_MONEY_FIELDS_V229181.has(canonicalImportField(blank[1]))) { blankMoney.push(blank[1]); continue; }
    const field = match ? canonicalImportField(match[1]) : "";
    if (field) {
      pairs.push([match[1], match[2]]);
      if (IMPORT_EVIDENCE_FIELDS.has(field)) evidence.push(match[2]);
    } else if (!match || !/[A-Za-z가-힣]/.test(match[1])) evidence.push(part);
  }
  // 빈 금액 항목이 있으면 읽은 항목이 적어도 이 줄은 금액을 적지 않은 줄이다(‘2026-12-20 | 버스 1001 | 금액:’).
  if (blankMoney.length ? parts.length < 2 : pairs.length < 2) return null;
  const obj = { __canonical: {}, __cells: pairs.map(([, value]) => value), __evidence: evidence };
  for (const key of blankMoney) obj[normalizeImportHeader(key)] = "";
  for (const [key, value] of pairs) {
    obj[normalizeImportHeader(key)] = value;
    const field = canonicalImportField(key);
    if (field && field !== "ignore" && !obj.__canonical[field]) obj.__canonical[field] = value;
  }
  return obj;
}

function parseImportJsonTable(text = "", options = {}) {
  const source = String(text || "").trim();
  if (!/^[\[{]/.test(source)) return null;
  try {
    const parsed = JSON.parse(source);
    let records = Array.isArray(parsed) ? parsed : [];
    if (!records.length && parsed && typeof parsed === "object") {
      for (const key of ["transactions", "records", "items", "data", "rows", "history"]) {
        if (Array.isArray(parsed[key])) { records = parsed[key]; break; }
      }
      if (!records.length && Object.values(parsed).some((value) => typeof value !== "object" || value === null)) records = [parsed];
    }
    records = records.filter((record) => record && typeof record === "object" && !Array.isArray(record));
    const totalRecords = records.length;
    records = records.slice(0, (options.maxRows || 10000) + 100);
    if (!records.length) return null;
    const flatRecords = records.map((record) => {
      const out = Object.create(null);
      for (const [key, value] of Object.entries(record)) {
        if (value && typeof value === "object" && !Array.isArray(value)) {
          for (const [childKey, childValue] of Object.entries(value)) out[`${key}.${childKey}`] = childValue;
        } else out[key] = Array.isArray(value) ? value.join(" ") : value;
      }
      return out;
    });
    const headers = [...new Set(flatRecords.flatMap((record) => Object.keys(record)))];
    if (headers.length > 4096 || headers.length * flatRecords.length > 250000) {
      const row = ["JSON structure limit"];
      Object.defineProperty(row, "csv_error", { value: "structure_limit" });
      const table = [row]; table.limited = true; table.total_rows = totalRecords + 1; return table;
    }
    const table = [headers, ...flatRecords.map((record) => headers.map((header) => record[header] == null ? "" : String(record[header])))];
    table.total_rows = totalRecords + 1;
    return table;
  } catch (err) {
    return null;
  }
}

// V22.9.80 T-28: 제목 행이 없는 줄(‘키: 값’ 줄·머리글 없는 표)에서 분류를 추정할 근거 글. 예전에는 줄 전체를 썼다.
//  · ‘키: 값’ 줄은 importKeyValueObject 가 모은 글(읽는 키의 값과 키 없는 글)만 쓴다 — 알 수 없는 키(‘지점: 인터넷’)의 값은 뺀다.
//  · 머리글 없는 표는 칸의 뜻을 모르므로 금액·날짜·결제수단으로 읽은 것만 뺀다: 날짜나 금액으로 읽히는 칸은 통째로, 결제수단은 그 판정을 한 낱말
//    (‘카페이’·‘신한카드’)만 칸 안에서 지운다. 나머지 글은 그대로 근거다(칸의 뜻을 모르므로 ‘인터넷’ 같은 칸이 남는 것은 어쩔 수 없다).
// 제목 있는 표는 읽는 열의 글(contextText)이라 그대로다.
function importCategoryEvidence(obj = {}, contextText = "", cells = [], payment = "", options = {}) {
  if (obj.__mapped === true) return contextText;
  if (Array.isArray(obj.__evidence)) return obj.__evidence.join(" ");
  const paymentWord = payment ? inputPaymentPatterns().methods.find(([, method]) => method === payment)?.[0] : null;
  const pieces = [];
  for (const cell of safeArray(cells).length ? cells : [contextText]) {
    const piece = String(cell ?? "").trim();
    if (!piece || parseImportDateCell(piece, options) || parseImportAmountCell(piece).amount > 0) continue;
    pieces.push(paymentWord ? normalizeText(piece).replace(paymentWord, " ") : piece);
  }
  return pieces.join(" ");
}

// 통화 칸이 원화가 아닌가(빈 칸은 원화로 본다).
function importForeignCurrencyCellV229181(currency = "") {
  return !!currency && !/^(?:KRW|WON|원|원화|₩|￦)$/i.test(String(currency).trim());
}

// V22.9.37 감사 N5·D6: 날짜 열이 있는 행은 그 칸에서만 날짜를 읽는다. 비었거나 해석되지 않으면 다른 칸(금액 38000 →
// 2004년)에서 날짜를 찍어 내지 않고 missing_date·invalid_date 로 확인 필요에 보낸다. 날짜 열이 없는 행만 예전처럼
// 행 안의 다른 값과 자연어에서 날짜를 찾는다(엑셀 일련번호 제외).
// V22.9.181 A2-12: 행 해석 안에 있던 것을 그대로 옮겼다 — 파일 부호 추론(importSignRowSavableV229181)도 같은 읽기로 그 행이 저장 후보가 되는지 본다.
function importRowDateV229181(obj, contextCells, contextText, opts, freeDateState = { overrun: false }) {
  const dateVal = canonicalImportValue(obj, "date");
  // V22.9.164 Codex 처음 검토 W-R3: 날짜 칸 전체가 날짜 꼴이 아니면(앞에 숫자·뒤에 다른 글자) 날짜를 읽지 않고 확인 필요(invalid_date)로 보낸다.
  if (dateVal && !importDateCellShapeOkV229164(dateVal)) return "";
  let value = dateVal ? parseImportDateCell(dateVal, { ...opts, allowSerial: true }) : "";
  if (!value && dateVal && /[가-힣]/.test(dateVal)) value = importDateFromFreeText(dateVal, opts);
  // V22.9.93 Q-71: 문장 칸의 날짜도 거래 해석기와 같은 입구로 읽는다. ‘10월 3일에 커피 4000’ 의 금액은 읽으면서 날짜는 못 읽어 오늘로 저장될 뻔했다(확인 필요 표시만 남았다).
  if (!value && !importHasDateField(obj)) {
    value = findImportDateInValues(contextCells, opts) || importDateFromFreeText(foldInputWidth(contextText), opts, freeDateState);
    if (!value && [contextText, ...safeArray(contextCells)].some((cell) => importNoSuchDayV229181(cell, opts))) freeDateState.overrun = true;
  }
  return value;
}

// V22.9.181 A8-11b: 내용에 지출의 근거가 있는가 — 지출을 뜻하는 구분 말(결제·출금·사용 …)이나 지출 분류의 낱말(‘커피’ → 카페/간식). 이름이나 ‘이체’ 만 적힌 입금(‘홍길동’)은
// 공용 구분 판정의 기본값이 지출일 뿐 근거가 없어 부호 규칙과 어긋난 것으로 보지 않는다. 공용 구분 판정이 지출인 글에만 묻는다 — 수입 글자가 들었다고(‘수입맥주 구매’·‘급여로 커피 결제’)
// 구분 칸 읽기(normalizeImportTypeValue — 수입 낱말이 먼저다)를 따르지 않는다.
function importContentSaysExpenseV229181(text = "") {
  return IMPORT_EXPENSE_WORD_V229181.test(normalizeText(text)) || inferCategoryFromMemoV229162(text, "expense") !== "기타지출";
}

function normalizeImportedRecordDetailed(obj = {}, householdId = "", raw = "", cells = [], defaultUserId = "", options = {}) {
  const rawText = String(raw || safeArray(cells).join(" ") || Object.values(obj).filter((v) => typeof v !== "object").join(" ")).replace(/\s+/g, " ").trim();
  options = { ...options, dateContext: importDateContext(options) };
  const contextCells = obj.__mapped === true ? obj.__context : cells;
  const contextText = obj.__mapped === true ? contextCells.join(" ") : rawText;
  const warnings = [];
  const natural = !!options.natural;
  const backup = obj.__backup === true;
  const currency = canonicalImportValue(obj,"currency");
  if (importForeignCurrencyCellV229181(currency) && !obj.__local_money) return {row:null,rejection:importRejection("ambiguous_amount",options.rowNumber,rawText),warnings:["원화 통화와 금액을 확인해 주세요. 외화는 자동 환산하지 않습니다."]};
  if (obj.__foreign_money && !obj.__local_money) return {row:null, rejection:importRejection("ambiguous_amount",options.rowNumber,rawText), warnings:["원화 금액 열을 확인해 주세요. 외화는 자동 환산하지 않습니다."]};
  const dateVal = canonicalImportValue(obj, "date");
  const resolveImportRowDate = (opts) => importRowDateV229181(obj, contextCells, contextText, opts, freeDateState);
  // V22.9.164 Codex 재검토(날짜 열 없는 줄): 글 속 날짜 토막의 일 자리가 넘쳐(‘2026-12-021 가게’) 날짜를 버린 줄은 날짜 없는 자연어 줄처럼 오늘로 채우지 않고
  // 날짜를 해석하지 못한 줄(invalid_date — 확인 필요)로 보낸다.
  const freeDateState = { overrun: false };
  let transactionDate = resolveImportRowDate(options) || importBackupExactDateV229164(obj);
  // V22.9.76 감사 E-4: ‘선택한 연도’ 기준이면 연도 없는 날짜를 그 해로 둔다. 그 결과가 오늘 뒤 날짜이고 기본 기준(183일 넘게
  // 뒤면 전년, 웹·카카오와 같음)과 다르면(1월에 가져온 12/28 → 올해 12월) 미래 날짜로 조용히 저장하지 않게 경고와 확인 필요를 남긴다.
  let yearBasisReview = false;
  if (transactionDate && options.dateContext.mode === "selected") {
    const reference = String(options.dateContext.reference_date || "");
    const basisDate = resolveImportRowDate({ ...options, dateContext: { ...options.dateContext, mode: "default", year: Number(reference.slice(0, 4)) } });
    if (basisDate && basisDate !== transactionDate && transactionDate > reference) {
      yearBasisReview = true;
      warnings.push(`연도 없는 날짜를 선택한 ${options.dateContext.year}년으로 읽어 오늘 뒤 날짜(${transactionDate})가 됐습니다. 지난 거래라면 ${basisDate}입니다. 확인 후 저장하세요.`);
    }
  }
  if (!transactionDate && natural && !freeDateState.overrun) {
    transactionDate = options.dateContext.reference_date;
    warnings.push("날짜가 없어 오늘 날짜로 보정했습니다.");
  }
  if (!transactionDate) return { row: null, rejection: importRejection(dateVal || freeDateState.overrun ? "invalid_date" : "missing_date", options.rowNumber, rawText), warnings };

  const incomeInfo = parseImportAmountCell(canonicalImportValue(obj, "income"));
  const expenseInfo = parseImportAmountCell(canonicalImportValue(obj, "expense"));
  const amountInfo = parseImportAmountCell(canonicalImportValue(obj, "amount"));
  if ([incomeInfo, expenseInfo, amountInfo].some((info) => info.present && !info.valid)) return { row: null, rejection: importRejection("invalid_amount", options.rowNumber, rawText), warnings };
  if (incomeInfo.amount > 0 && expenseInfo.amount > 0) return { row: null, rejection: importRejection("both_income_expense", options.rowNumber, rawText), warnings };

  // V22.9.159 (Codex 재검토 17): 금액 칸의 차례는 파일 부호 추론과 같은 함수로 정한다(수입 > 지출 > 금액 — 예전 차례 그대로).
  const pickedMoneyV229159 = importPickMoneyV229159(incomeInfo, expenseInfo, amountInfo);
  let chosen = pickedMoneyV229159.info;
  if (IMPORT_FOREIGN_MARK_V22994.test(chosen.raw || "")) return importForeignAmountRejectionV22994(options.rowNumber, rawText);
  let forcedType = pickedMoneyV229159.field === "amount" ? "" : pickedMoneyV229159.field;
  const anyAmountPresent = amountInfo.present || incomeInfo.present || expenseInfo.present;
  // V22.9.181 A2-11: 금액 열이 있는데 그 칸이 비었으면 금액을 적지 않은 행이다(내용의 숫자를 금액으로 찾지 않는다).
  if (!chosen.amount && !anyAmountPresent && importHasMoneyFieldV229181(obj)) return { row: null, rejection: importRejection("missing_amount", options.rowNumber, rawText), warnings };
  let inferredAmount = false, inferredLocal = false;
  if (!chosen.amount && !canonicalImportValue(obj, "amount") && !canonicalImportValue(obj, "income") && !canonicalImportValue(obj, "expense")) {
    const amountCandidates = [];
    let foreignAmountCell = false, unreadAmountCell = false;
    for (const cell of contextCells || []) {
      if (!String(cell || "").trim() || parseImportDateCell(cell, options) || normalizeImportTypeValue(cell)) continue;
      const info = parseImportAmountCell(cell);
      if (info.amount > 0) amountCandidates.push(info);
      else if (importForeignAmountOnlyV22994(info.raw)) foreignAmountCell = true;
      else if (info.dotted || info.clash) unreadAmountCell = true;
    }
    // V22.9.126 FC-6: 머리글 없는 표의 점 금액 칸(‘12.000원’·‘(12.000)’·‘12000.000’ 등, 칸 읽기의 dotted)은 금액으로 읽지 않고 자연어 해석으로도 넘기지 않는다.
    // 고치기 전에는 칸 읽기가 ‘.0…’ 끝을 떼어 ‘12.000원’ 을 12원으로 읽었다. 그 칸만 읽지 못하게 하면 줄이 자연어 해석으로 넘어가
    // 12,000원 지출이 되거나 ‘(12.000)’ 환불의 부호가 사라졌다(4차에서 확인). 그래서 그 칸뿐이면 머리글 있는 표와 같은 ‘금액 형식을 해석하지 못함’,
    // 읽을 수 있는 금액 칸이 함께 있으면 ‘금액 후보가 여러 개’ 로 되묻는다(고치기 전에도 그 칸을 12 로 읽어 후보가 둘이었다).
    // V22.9.181 A7-01: ‘원’ 을 떼면 다른 금액이 되는 칸(‘2만3원’ — clash)도 같다.
    if (unreadAmountCell) return { row: null, rejection: importRejection(amountCandidates.length ? "ambiguous_amount" : "invalid_amount", options.rowNumber, rawText), warnings };
    const unique = [...new Map(amountCandidates.map((item) => [item.amount, item])).values()];
    if (unique.length === 1) {
      // V22.9.94 C-7: 찾은 금액 칸(같은 금액의 칸 모두)에 외화 표시가 있으면 머리글 경로처럼 거절한다. 외화 금액만 적힌 칸(‘€1’·‘USD 1’·‘000$’ —
      // 따옴표 없는 천 단위 쉼표로 나뉜 ‘€1,234’·‘1,000$’)이 함께 있으면 남은 숫자(‘234’·‘1’)는 원화 표시가 있을 때만 금액으로 쓴다.
      inferredLocal = amountCandidates.some((item) => IMPORT_LOCAL_MARK_V22994.test(item.raw || ""));
      if (amountCandidates.some((item) => IMPORT_FOREIGN_MARK_V22994.test(item.raw || "")) || (foreignAmountCell && !inferredLocal)) return importForeignAmountRejectionV22994(options.rowNumber, rawText);
      chosen = unique[0]; inferredAmount = true; warnings.push("금액 제목이 없어 행의 숫자에서 금액을 찾았습니다.");
    }
    else if (unique.length > 1) return { row: null, rejection: importRejection("ambiguous_amount", options.rowNumber, rawText), warnings };
  }

  let naturalParsed = null;
  if (!chosen.amount && !anyAmountPresent) {
    // V22.9.95 R-19: 자연어 해석(parseTransaction)은 긴 글에서 제곱 시간이다(글자 4만 자 2초, 숫자 4만 자 4.5초). 가져오기에서는 상한을 넘는 글을
    // 자연어로 읽지 않고 메모 저장 한도 초과로 뺀다(원본을 자르거나 저장하지 않는다). 카카오·웹 입력은 바꾸지 않는다.
    if (importTextOverCapV22995(contextText.replace(/\s+/g, " ").trim())) return { row: null, rejection: importRejection("memo_too_long", options.rowNumber, rawText), warnings };
    naturalParsed = parseTransaction(contextText, {});
    // V22.9.181 R4: 이 줄의 날짜는 위에서 이미 읽었다. 칸을 띄어 쓴 연·월·일(‘2025년 12 월 10일 커피 4500원’)은 공용 날짜 읽기가 읽지 않는 꼴이라, 금액·분류는 이어 쓴 날짜로 바꿔 다시 읽는다(예전과 같은 결과).
    if (naturalParsed.message === "invalid_transaction_date") naturalParsed = parseTransaction(contextText.replace(/(20\d{2})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/, "$1-$2-$3 "), {});
    if (naturalParsed.ok) {
      // V22.9.94 C-7: 자연어로 읽은 금액이 외화 표시가 붙은 숫자(‘€100’·‘USD 100’·‘커피 $100’)에서 왔으면 거절한다.
      if (importForeignNaturalAmountV22994(contextText, naturalParsed.amount)) return importForeignAmountRejectionV22994(options.rowNumber, rawText);
      chosen = { amount: naturalParsed.amount, negative: false, present: true, valid: true, raw: String(naturalParsed.amount) };
      inferredAmount = true;
    }
  }
  const statedMoney = inferredAmount && obj.__mapped !== true ? importStatedMoneyTextV229181(rawText) : null;
  if (statedMoney !== null && !moneyTokenSpans(normalizeText(statedMoney)).some((span) => span.amount === chosen.amount)) {
    return { row: null, rejection: importRejection(statedMoney ? "ambiguous_amount" : "missing_amount", options.rowNumber, rawText), warnings };
  }
  if (!chosen.amount) return { row: null, rejection: importRejection(anyAmountPresent ? "invalid_amount" : "missing_amount", options.rowNumber, rawText), warnings };
  if (Math.abs(Math.round(Number(chosen.amount || 0))) > MAX_TRANSACTION_AMOUNT) {
    return { row: null, rejection: importRejection("amount_too_large", options.rowNumber, rawText), warnings };
  }
  // V22.9.94 C-7: 머리글 없는 행에 통화 코드만 적힌 칸(‘2026-07-01,커피,100,USD’)이 있으면 찾은 금액이 원화인지 알 수 없다. 금액에 원화 표시가
  // 없으면 저장 후보로 남기되 확인 필요로 두어 기본 선택하지 않는다(머리글 있는 표의 통화 열은 위에서 거절한다).
  const foreignCodeCell = inferredAmount && obj.__mapped !== true && !inferredLocal
    && [...safeArray(contextCells), ...safeArray(obj.__cells)].some((cell) => IMPORT_FOREIGN_CODE_CELL_V22994.test(String(cell ?? "").normalize("NFKC").trim()));
  if (foreignCodeCell) warnings.push("같은 행에 외화 통화 표시가 있어 원화 금액인지 확인이 필요합니다. 확인 후 저장하세요.");

  const typeVal = canonicalImportValue(obj, "type");
  const normalizedType = normalizeImportTypeValue(typeVal);
  // V22.9.159 D1: 금액이 수입(입금)·지출(출금) 금액 칸 가운데 한쪽에만 있으면 그 칸이 방향을 정한다. 구분 글이 반대로 읽히면(출금 칸 + ‘입금’·
  // ‘급여이체 출금’·‘Credit Card Purchase’, 입금 칸 + ‘출금’) 금액 칸을 따르고 구분 글은 없던 것처럼 본다(음수의 환불·수입 정정 규칙도 금액 칸으로).
  // 예전에는 구분 글이 이겨 출금 칸의 돈이 수입으로 저장됐다. 그 행은 까닭 글과 함께 확인 필요로 두어 미리보기에서 기본 선택하지 않는다.
  // 구분 글이 금액 칸과 같은 쪽이거나, 금액 칸이 하나뿐인 표(부호·구분 글로 정하는 표)는 예전 그대로다. 금액·날짜 읽기는 넓히지 않는다.
  // (Codex 처음 검토 16) 이 규칙은 수입·지출 금액 칸이 둘 다 있는 표(통장 꼴)에만 쓴다. ‘승인금액’·‘결제금액’ 은 지출 칸 별칭이지만 그 칸 하나뿐인 카드
  // 명세서는 승인과 취소를 같은 칸에 적는다 — 예전처럼 구분 글(‘수입’)·취소 문맥이 먼저다(이 판 처음 고침은 ‘수입·카드취소 10,000’ 을 지출로 저장했다).
  const typeConflictV229159 = !!(importBankbookRowV229159(obj) && normalizedType && forcedType && normalizedType !== forcedType);
  const directionTypeV229159 = typeConflictV229159 ? "" : normalizedType;
  if (typeConflictV229159) warnings.push(`구분 칸(‘${String(typeVal).slice(0, 30)}’)은 ${normalizedType === "income" ? "수입으로" : "지출로"} 읽히지만 금액이 ${forcedType === "income" ? "수입(입금)" : "지출(출금)"} 금액 칸에 있어 금액 칸을 따랐습니다. 확인 후 저장하세요.`);
  // V22.9.37 감사 T9: 문맥으로 구분을 정할 때는 칸을 구분자 대신 공백으로 이어 본다. "…,급여,월급,…" 처럼 쉼표에
  // 붙은 수입 말은 단어 경계(공백) 규칙에 걸리지 않아 월급·판매가 지출이 됐다. 규칙 자체는 공용 detectType(D2)이다.
  const cellsText = safeArray(contextCells).length > 1 ? contextCells.map((cell) => String(cell ?? "")).join(" ") : contextText;
  // V22.9.37 감사 T10: 파일 전체가 부호로 수입·지출을 적은 내보내기(음수 = 지출, 양수 = 수입)면 음수를 환불로 뒤집지 않는다.
  const signedFile = options.signConvention === "signed";
  let type = directionTypeV229159 || forcedType || (chosen.negative ? "expense" : "");
  let signAskV229181 = false;
  if (!type && signedFile) {
    type = "income";
    if (detectType(cellsText) === "expense") {
      signAskV229181 = importContentSaysExpenseV229181(cellsText);
      warnings.push(signAskV229181 ? IMPORT_SIGN_ASK_WARNING_V229181 : "파일 전체의 부호 규칙(양수 = 수입)으로 수입 처리했습니다.");
    }
  }
  // V22.9.168 검토 R1-5: 글로 구분을 정한 행(구분 칸·금액 칸 방향·부호로 정하지 못한 행)에서 공용 구분 판정이 구분 확인을 내면(자연어 해석의 type_confirmation "mixed_cues" —
  // ‘환불’ 의 부정·대기 꼴(‘환불 신청 15000’·‘환불 아직 15000’)·수입 낱말과 쓰는 말이 함께 있는 글, 칸 글이면 detectTypeDetail 의 ambiguous) 확인 필요로 두고 경고 한 줄을 단다.
  // 예전에는 그 행을 수입(환급)으로 읽어 기본 선택 그대로 저장했다(카카오는 같은 글을 저장하지 않고 묻는다). 구분·금액·분류 읽기는 그대로다(새 칸·새 화면 없음).
  let typeAskV229168 = false;
  if (!type) {
    const typeDetailV229168 = naturalParsed ? null : detectTypeDetail(cellsText);
    type = naturalParsed?.type || typeDetailV229168.type;
    typeAskV229168 = naturalParsed ? naturalParsed.type_confirmation === "mixed_cues" : !!typeDetailV229168.ambiguous;
    if (typeVal) warnings.push(`구분 ‘${String(typeVal).slice(0, 30)}’을 직접 해석하지 못해 문맥으로 ${type === "income" ? "수입" : "지출"} 처리했습니다.`);
    if (typeAskV229168) warnings.push(IMPORT_TYPE_ASK_WARNING_V229168);
  }
  // V22.9.191: 파일의 부호 규칙을 정하지 못했으면 구분이 적히지 않은 행은 확인할 행이다(취소 줄은 취소로 따로 알린다). 지출이라고 적힌 음수 행도 규칙에 따라 지출이거나 환급이라 같다.
  const signUnsure = options.signUnsure === true && obj.__canceled !== true && (chosen.negative || !directionTypeV229159 && !forcedType);
  if (signUnsure) warnings.push(IMPORT_SIGN_UNSURE_WARNING_V229191);
  type = type === "income" ? "income" : "expense";
  // V22.9.26: 구분 열이 지출인데 금액이 음수면 카드사 명세서의 취소·환불 표기다. 양수 지출로
  // 더하면 원거래와 취소가 둘 다 지출로 집계된다. 환급(수입)으로 돌리고 확인 표시를 남긴다.
  let refundFlipped = false;
  // V22.9.79 감사 E-15: 이 앱이 내보낸 백업 CSV 는 구분(수입·지출)이 이미 정해져 있고 취소·환불 표기를 풀어 읽을 파일이 아니므로 메모의 ‘취소’
  // 같은 말로 확인 필요 표시를 하지 않는다(예전에는 그런 행이 기본 선택에서 빠져 복원 때 조용히 빠졌다).
  const cancellation = !backup && (obj.__canceled === true || /취소|승인취소|결제취소|cancel(?:led|lation)?|refund/i.test(contextText) && !/취소\s*수수료/.test(contextText));
  if (obj.__money_ask) warnings.push(obj.__money_ask); // V22.9.191
  if (cancellation && !chosen.negative) warnings.push("취소 거래입니다. 원거래·취소 금액과 구분을 확인한 뒤 직접 선택하세요.");
  const genericNegative = chosen.negative && !String(typeVal || "").trim() && !forcedType;
  // V22.9.94 C-8: 부호 파일(음수 = 지출)이라도 환불 말이 든 음수 행은 부호 규칙과 맞지 않는다(그런 파일의 환불은 양수다). 행 수로 뜻이 바뀌지
  // 않게 한 행만 가져올 때와 같이 환급(수입)·확인 필요로 둔다. 예전에는 같은 행이 둘 이상이면 양수 지출로 기본 선택됐다.
  const signedRefund = signedFile && chosen.negative && !backup && (obj.__canceled === true || importRefundContextV22994(contextText));
  if ((!signedFile || signedRefund) && chosen.negative && (directionTypeV229159 === "expense" || forcedType === "expense" || genericNegative)) {
    type = "income";
    refundFlipped = true;
    warnings.push(IMPORT_REFUND_WARNING_V229159);
    if (signedRefund) warnings.push("환불·취소 내용이 있는 음수 금액이라 파일의 부호 규칙(음수 = 지출)을 적용하지 않았습니다.");
  }
  // V22.9.76 감사 P1-3: 구분 열이 수입인데 금액이 음수면 수입 취소·정정이다. 예전에는 부호를 떼어 양수 수입으로 저장해
  // 수입이 오히려 늘었다. 음수 지출과 같은 규칙으로 반대 구분(지출)으로 돌리고, 확인 표시를 남겨 미리보기에서 기본 선택하지 않는다.
  let incomeReversed = false;
  if (!signedFile && chosen.negative && !refundFlipped && (directionTypeV229159 === "income" || (!directionTypeV229159 && forcedType === "income"))) {
    type = "expense";
    incomeReversed = true;
    warnings.push(IMPORT_INCOME_REVERSED_WARNING_V229159);
  }

  const paymentVal = importPaymentCellV229181(obj);
  const categoryVal = canonicalImportValue(obj, "category");
  const memoVal = canonicalImportValue(obj, "memo");
  const rawField = canonicalImportValue(obj, "raw_text");
  if (importLabelIssueV229181(obj)) return { row: null, rejection: importRejection("invalid_field", options.rowNumber, rawText), warnings };
  // V22.9.79 감사 E-15: 이 앱이 내보낸 백업 CSV 는 빈 결제수단·분류·내용 칸이 "값이 없음"이다. 내용 글에서 결제수단·분류를 추측하거나 빈 내용을
  // 분류 이름으로 채우지 않고 파일에 적힌 그대로 되살린다(분류가 비면 구분별 기본 분류).
  const payment = paymentVal ? String(paymentVal).trim() : backup ? "" : (naturalParsed?.payment_method || detectPaymentMethod(contextText));
  // 분류 근거 글(T-28)은 분류와 메모(U-11)가 함께 쓰므로 한 번만 만든다.
  let evidenceText = null;
  const evidence = () => (evidenceText ??= importCategoryEvidence(obj, contextText, cells, payment, options));
  // V22.9.81 U-11: 제목 없는 줄(‘키: 값’ 줄·칸이 여럿인 머리글 없는 표)의 메모는 읽는 키의 값과 남은 글(분류 근거와 같은 글)로만 만든다. 예전에는
  // 줄 전체를 다듬어 키 이름(‘날짜 금액 지점 인터넷’)과 구분자(‘, ,스타벅스,인터넷’)가 메모가 됐다. 제목 있는 표·칸이 하나인 자연어 줄은 예전 그대로다.
  const memoSource = obj.__mapped !== true && (Array.isArray(obj.__evidence) || safeArray(cells).length > 1) ? evidence() : contextText;
  // V22.9.162(Codex 재검토 P1-6): 위험한 음식 낱말은 메모(메모 칸이 있으면 그 칸, 아니면 아래 메모를 만드는 글 — 금액·날짜·결제수단 말을 뺀 것)가 그 말로 끝나는
  // 한 낱말일 때만 그 분류다(category-rules.js inferCategoryFromMemoV229162 — 기본 규칙이 기타일 때만 다듬는다).
  // 메모 칸은 5 MiB 까지 들어온다 — 상한(CATEGORY_TAIL_SOURCE_MAX_V229162)을 넘는 글은 다듬지 않고 그대로 넘겨 기본 규칙 답 그대로다(그 줄은 메모 160자 상한으로 거절).
  const tailMemo = () => { const source = String(memoVal || memoSource || ""); return source.length > CATEGORY_TAIL_SOURCE_MAX_V229162 ? source : cleanMemo(source, memoVal ? "" : (chosen.raw || String(chosen.amount)), type, memoVal ? "" : payment, ""); };
  const category = refundFlipped ? "환급" : incomeReversed ? "기타지출" : (categoryVal || (backup ? (type === "income" ? "기타수입" : "기타지출") : naturalParsed?.category || inferCategoryFromMemoV229162(obj.__mapped === true ? contextText : `${evidence()} ${memoVal}`, type, tailMemo)));
  // V22.9.169 I-1(Codex 처음 검토 P2): 내용 칸이 빈 행(칸으로 읽은 표에서 내용 값이 없는 행 — 메모는 다른 칸의 글이나 분류 이름으로 채운다)과 메모를 분류 이름으로 넣은
  // 행은 표시해 둔다(memoFromCategoryV229169 → 받은 행의 memo_filled) — 웹 가져오기의 ‘결제수단·분류만 다른 기록’ 비교가 그 행을 보지 않는다(‘식비,,국민카드’ 뒤의
  // ‘식비,,현금’ 이 내용이 같은 기록으로 보였다). 메모 값과 cleanMemo 를 부르는 차례는 예전 그대로다.
  const memoCleanedV229169 = backup || memoVal || naturalParsed?.memo ? "" : cleanMemo(memoSource, chosen.raw || String(chosen.amount), type, payment, category);
  const memo = backup ? memoVal : (memoVal || naturalParsed?.memo || memoCleanedV229169 || category);
  // V22.9.169 I-1(Codex 재검토 P2): 칸으로 읽은 표(__mapped)는 내용 값이 없으면(내용 열이 없거나 그 칸이 빈 행) 모두 이 표시다 — 메모는 날짜·금액·분류·결제수단 칸의
  // 글이나 분류 이름으로 채운 것이라 사용자가 적은 내용이 아니다(예전에는 내용 열이 없는 표의 ‘식비·국민카드’ 뒤 ‘식비·현금’ 이 내용이 같은 기록으로 보였다).
  const memoAbsentV229169 = obj.__mapped === true || Object.keys(obj || {}).some((key) => !key.startsWith("__") && canonicalImportField(key) === "memo");
  const memoFromCategoryV229169 = !backup && !memoVal && (memoAbsentV229169 || !naturalParsed?.memo && !memoCleanedV229169);
  const textIssue = importStorageTextIssue({ memo, payment_method: payment });
  if (textIssue) return { row: null, rejection: importRejection(textIssue, options.rowNumber, rawText), warnings };
  const spender = canonicalImportValue(obj, "spender");
  const row = {
    household_id: householdId,
    ...(defaultUserId ? { user_id: defaultUserId } : {}),
    type,
    amount: Math.abs(Math.round(chosen.amount)),
    category: String(category || (type === "income" ? "기타수입" : "기타지출")).slice(0, 80),
    memo: String(memo || ""),
    payment_method: String(payment || ""),
    transaction_date: transactionDate,
    source: options.source || "import_smart",
    // 백업 CSV 에는 원문(raw_text) 열이 없고 내보낼 때 내용 칸에 메모(메모가 비면 원문)를 적는다. 열 전체를 이은 글(기록ID·출처까지 든 줄)을
    // 원문으로 남기지 않고 내용 칸 값을 원문으로 둔다 — 메모가 비어 있던 기록은 원문이 그대로 돌아온다.
    raw_text: String(rawField || (backup ? memoVal : rawText)).slice(0, 500),
    _import_spender: String(spender || "").slice(0, 80),
    _import_warnings: warnings.slice(),
    _import_needs_confirmation: refundFlipped || incomeReversed || cancellation || yearBasisReview || foreignCodeCell || typeConflictV229159 || typeAskV229168 || signAskV229181 || signUnsure || !!obj.__money_ask,
  };
  // V22.9.159 (Codex 처음 검토 18): D1 방향 어긋남은 행 밖에 함께 돌려준다(저장할 행의 값에는 넣지 않는다 — 관리자 가져오기가 그 행을 저장하지 않는다).
  // 어긋난 행에만 붙여 다른 행의 결과는 예전과 같다.
  return {
    row, rejection: null, warnings, twoDigitYear: isTwoDigitYearImportDate(dateVal),
    ...(typeConflictV229159 ? { typeConflict: { text: String(typeVal).slice(0, 30), amount: forcedType } } : {}),
    ...(memoFromCategoryV229169 ? { memoFromCategory: true } : {}),
    ...(signAskV229181 || signUnsure ? { typeAsk: true } : {}),
    ...(obj.__money_ask || obj.__canceled ? { moneyHold: obj.__canceled ? "canceled" : obj.__money_ask } : {}),
  };
}

// V22.9.77 감사 E-1: 해석 한 번 동안 KST 현재 시각 형식기를 하나만 쓴다(자연어 행마다 새로 만들던 것). 결과는 그대로다.
// V22.9.79 감사 E-1: 같은 범위에서 날짜 칸·구분 칸의 해석 결과와 같은 글의 정규화 결과도 기억한다(importParseScope, withNormalizeTextScope).
// 해석이 끝나면(예외로 끝나도) 버린다. 검사용: options.scopeMemo === false 면 기억 없이 예전처럼 매번 계산한다(결과는 같다).
function parseFlexibleImportRecords(rawText, householdId, defaultUserId = "", options = {}) {
  if (options?.scopeMemo === false) return withKstNowScope(() => parseFlexibleImportRecordsInScope(rawText, householdId, defaultUserId, options));
  const outer = importParseScope;
  const scope = importParseScope = { dates: new WeakMap(), types: new Map(), plainMoney: options?.plainMoney === true, moneyReviewed: false };
  try {
    const parsed = withNormalizeTextScope(() => withKstNowScope(() => parseFlexibleImportRecordsInScope(rawText, householdId, defaultUserId, options)));
    if (scope.moneyReviewed) parsed.money_reviewed = true; // V22.9.191: 다시 본 금액 칸이 있는 파일
    return parsed;
  } finally {
    importParseScope = outer;
  }
}

function parseFlexibleImportRecordsInScope(rawText, householdId, defaultUserId = "", options = {}) {
  const text = String(rawText || "").replace(/^\ufeff/, "");
  const result = { rows: [], accepted: [], rejected: [], skipped: 0, warnings: [], mappings: [], delimiter: "", format: "natural_text", header_row: 0, total_rows: 0, sign_convention: { mode: "default", amount_rows: 0, negative_rows: 0 }, two_digit_year_rows: 0 };
  if (!text.trim()) return result;
  const maxRows = Math.min(10000, Math.max(100, Number(options.maxRows || 5000)));
  options = { ...options, dateContext: importDateContext(options) };
  result.date_basis = { ...options.dateContext };
  const requestedDateContext = { ...options.dateContext };
  if (new TextEncoder().encode(text).length > 5 * 1024 * 1024) {
    result.rejected.push(importRejection("over_limit", 1, "입력은 5 MiB 이하여야 합니다.")); result.skipped = 1; result.analysis_complete = false; return result;
  }
  const jsonTable = parseImportJsonTable(text, { maxRows });
  const delimiter = jsonTable ? "" : detectImportDelimiter(text);
  const table = jsonTable || parseDelimitedText(text, delimiter, { retainRows: maxRows + 100 });
  result.delimiter = jsonTable ? "JSON" : delimiter === "\t" ? "탭(TSV)" : delimiter === "," ? "쉼표(CSV)" : delimiter === ";" ? "세미콜론" : delimiter === "|" ? "파이프" : "자연어";
  result.total_rows = table.total_rows ?? table.length;
  result.physical_lines = table.physical_lines || 0;
  result.analysis_complete = !table.limited && result.total_rows <= maxRows;
  result.total_rows_known = !table.limited;
  if (table.limited) result.warnings.push("표 구조의 안전 한도에 도달해 뒤 입력은 분석하지 않았습니다. 원본 전체 분석이 완료된 결과가 아닙니다.");
  let headerIndex = -1;
  for (let i = 0; i < Math.min(100, table.length); i++) {
    if (!table[i].csv_error && !isImportSheetMarker(table[i]) && looksLikeImportHeader(table[i], options)) { headerIndex = i; break; }
  }
  result.header_row = headerIndex >= 0 ? headerIndex + 1 : 0;
  result.format = headerIndex >= 0 ? "table" : (delimiter ? "headerless_table" : "natural_text");
  let twoDigitYearRows = 0;

  const addRejected = (rejection) => {
    const location = table[rejection.row_number - 1]?.source_location;
    if (location) rejection.source_location = { ...location, section: sectionId };
    result.rejected.push(rejection); result.warnings.push(`${location?.start_line || rejection.row_number}행: ${rejection.reason}`);
  };
  let sectionId = 1;
  let currentHeaders = headerIndex >= 0 ? table[headerIndex] : [];
  let columns = effectiveImportColumns(currentHeaders, sectionId, options);
  let backupExport = isBackupExportColumns(columns);
  // An unambiguous explicit year in a dated table is stronger evidence than a
  // missing year. No request-global clock or module-load year is used.
  if (headerIndex >= 0 && !options.dateContext.file_year) {
    const years = new Set();
    let yearColumns = columns, yearSectionId = 1;
    for (let i = headerIndex + 1; i < Math.min(table.length, maxRows); i++) {
      if (table[i].csv_error || isImportSheetMarker(table[i])) continue;
      if (looksLikeImportHeader(table[i], options)) { yearColumns = effectiveImportColumns(table[i], ++yearSectionId, options); continue; }
      yearColumns.forEach((column, index) => {
        const value = String(table[i][index] || "");
        if (column.field !== "date" || !/(?:20\d{2})|^\d{1,2}[./-]\d{1,2}[./-]\d{2}(?:\s|$)/.test(value)) return;
        const date = parseImportDateCell(value, options); if (date) years.add(Number(date.slice(0, 4)));
      });
    }
    if (years.size === 1) {
      const year = [...years][0];
      options.dateContext = { ...options.dateContext, mode: "file", requested_mode: options.dateContext.mode, year, file_year: year };
      result.date_basis = { ...options.dateContext };
    }
  }
  if (options.mappingMetadata || options.mappingDelta !== undefined) {
    // Freeze source header identities after the baseline file-year pass. A
    // mapping edit must not silently retarget section IDs when a leap date
    // changes whether a data row resembles another header.
    options.mappingPlan = importMappingPlan(table, headerIndex, maxRows, options);
    result.mapping_delta = options.mappingPlan.delta;
    columns = effectiveImportColumns(currentHeaders, sectionId, options);
    if (result.mapping_delta.length) {
      const years = new Set();
      let dateColumns = columns, dateHeaders = currentHeaders, dateSection = 1;
      for (let i = headerIndex + 1; headerIndex >= 0 && i < Math.min(table.length, maxRows); i++) {
        if (table[i].csv_error || isImportSheetMarker(table[i])) continue;
        if (options.mappingPlan.headerIndexes.has(i)) { dateHeaders = table[i]; dateColumns = effectiveImportColumns(dateHeaders, ++dateSection, options); continue; }
        const aligned = alignImportCells(dateHeaders, table[i], dateColumns);
        if (!aligned.matched) continue;
        dateColumns.forEach((column, index) => {
          const value = String(aligned.cells[index] || "");
          if (column.field !== "date" || !/(?:20\d{2})|^\d{1,2}[./-]\d{1,2}[./-]\d{2}(?:\s|$)/.test(value)) return;
          const date = parseImportDateCell(value, options); if (date) years.add(Number(date.slice(0, 4)));
        });
      }
      const mode = requestedDateContext.requested_mode || requestedDateContext.mode;
      const basis = { reference_date: requestedDateContext.reference_date, max_year: requestedDateContext.max_year, mode, year: mode === "default" ? Number(requestedDateContext.reference_date.slice(0, 4)) : Number(options.importYear || requestedDateContext.year) };
      options.dateContext = years.size === 1 ? { ...basis, mode: "file", requested_mode: mode, year: [...years][0], file_year: [...years][0] } : basis;
      result.date_basis = { ...options.dateContext };
    }
    if (options.mappingMetadata) result.mapping_schema = importMappingSchema(table, options.mappingPlan, options);
  }
  // V22.9.37 감사 T10: 본 해석 전에 파일 전체의 부호 규칙을 정한다(제목 행이 있는 표만). V22.9.181 A2-12: 행의 날짜를 읽어 보고 정하므로 파일의 연도와 열 연결을 정한 뒤에 한 번만 한다.
  const signConvention = detectImportSignConvention(table, headerIndex, maxRows, options);
  result.sign_convention = signConvention;
  if (signConvention.mode === "signed") result.warnings.push(`부호 규칙: 금액이 있는 ${signConvention.amount_rows}행 중 ${signConvention.negative_rows}행이 음수라 음수를 지출, 양수를 수입으로 읽었습니다.`);
  const registerMappings = (headers) => {
    for (const [index, header] of headers.entries()) {
      const field = columns[index].field;
      if (!field) continue;
      const key = `${sectionId}:${index}`;
      result.mappings.push({ key, section: sectionId, column_index: index, source: String(header).trim(), field, label: IMPORT_FIELD_LABELS[field] || field });
    }
  };
  if (currentHeaders.length) registerMappings(currentHeaders);

  for (let i = 0; i < Math.min(table.length, maxRows); i++) {
    const rowNumber = i + 1;
    const cells = table[i];
    const raw = cells.join(delimiter || " | ").trim();
    if (cells.csv_error) {
      const rejection = importRejection(cells.csv_error === "structure_limit" ? "structure_limit" : "invalid_csv", rowNumber, raw);
      rejection.syntax_error = cells.csv_error;
      if (cells.csv_error === "unclosed_quote") rejection.suggestion = "이 줄에서 연 큰따옴표가 파일 끝까지 닫히지 않았습니다. 첫 줄바꿈 뒤의 거래는 따로 복구하여 분석했습니다.";
      if (cells.csv_error === "unexpected_after_quote") rejection.suggestion = "닫는 큰따옴표 뒤에는 구분자나 줄바꿈만 올 수 있습니다. 뒤에 붙은 문자를 확인해 주세요.";
      addRejected(rejection);
      result.analysis_complete = false; continue;
    }
    if (!raw) continue;
    if (i < headerIndex) { addRejected(importRejection("preamble", rowNumber, raw)); continue; }
    if (i === headerIndex) continue;
    if (isImportSheetMarker(cells)) { addRejected(importRejection("preamble", rowNumber, raw)); continue; }
    if (options.mappingPlan ? options.mappingPlan.headerIndexes.has(i) : looksLikeImportHeader(cells, options)) {
      sectionId++;
      currentHeaders = cells;
      columns = effectiveImportColumns(currentHeaders, sectionId, options);
      backupExport = isBackupExportColumns(columns);
      registerMappings(currentHeaders);
      addRejected(importRejection("repeated_header", rowNumber, raw));
      continue;
    }
    // V22.9.37 감사 T9: 합계 칸은 칸 단위로 본다(제목 행 판정 뒤 — "잔액" 열이 있는 제목 행을 합계로 오인하지 않는다).
    let obj = null;
    let natural = headerIndex < 0;
    let effectiveCells = cells;
    let alignmentWarnings = [];
    if (currentHeaders.length) {
      const aligned = alignImportCells(currentHeaders, cells, columns);
      if (!aligned.matched) { addRejected(importRejection("column_mismatch", rowNumber, raw)); continue; }
      effectiveCells = aligned.cells;
      alignmentWarnings = aligned.warnings;
      obj = importObjectFromHeaders(currentHeaders, effectiveCells, columns, backupExport, cells);
    } else obj = importKeyValueObject(raw) || { __canonical: {}, __cells: cells.slice() };
    const summaryCells = obj.__mapped === true ? obj.__context : cells;
    // V22.9.80 T-25: 이 앱이 내보낸 백업 표(열 9개)의 날짜가 읽히는 행은 기록이다. 합계 행 거르기는 은행·카드사 파일에 끼는 합계 줄을 위한 것이라,
    // 메모가 ‘카드값 합계’·‘7월 소계’로 끝나는 기록까지 합계 행으로 빼고 있었다(되살리기에서 조용히 빠졌다). 날짜가 읽히지 않는 행(엑셀에서 손으로
    // 더한 ‘합계’ 줄)은 예전처럼 합계 행 안내와 함께 제외한다.
    const backupRecord = obj.__backup === true && !!(parseImportDateCell(canonicalImportValue(obj, "date"), { ...options, allowSerial: true }) || importBackupExactDateV229164(obj));
    if (!backupRecord && isImportSummaryRow(summaryCells, summaryCells.join(" "), options)) { addRejected(importRejection("summary_row", rowNumber, raw)); continue; }
    if (obj && Object.keys(safeObject(obj.__canonical)).length) natural = false;
    if (!currentHeaders.length && delimiter === "," && /\d{1,3},\d{3}(?:,\d{3})*(?:원)?(?:\s|$)/.test(raw) && !findImportDateInValues(cells, options)) effectiveCells = [raw];
    else if (!currentHeaders.length && delimiter === ",") effectiveCells = joinImportSplitThousandCells(cells);
    const detailed = normalizeImportedRecordDetailed(obj, householdId, raw, effectiveCells, defaultUserId, { ...options, natural, rowNumber, source: options.source || "import_smart", signConvention: signConvention.mode, signUnsure: signConvention.unsure === true });
    if (!detailed.row) { addRejected(detailed.rejection || importRejection("unsupported_row", rowNumber, raw)); continue; }
    if (detailed.twoDigitYear) twoDigitYearRows += 1;
    if (alignmentWarnings.length) {
      detailed.warnings = [...alignmentWarnings, ...safeArray(detailed.warnings)];
      detailed.row._import_warnings = [...alignmentWarnings, ...safeArray(detailed.row._import_warnings)];
    }
    result.rows.push(detailed.row);
    // V22.9.153 (Codex 재검토 P2): 이 앱이 내보낸 백업 표면 기록ID 칸(내보낼 때의 기록 번호)을 행 밖에 함께 넘긴다 — 같은 가계부로 다시 가져올 때 지출자를
    // 알 수 없는 행이 가계부에 남아 있는 바로 그 기록인지 가리는 데만 쓴다(my/backup-import.js). 저장할 행의 값에는 넣지 않는다.
    const backupRecordId = obj.__backup === true ? String(obj[BACKUP_EXPORT_HEADER_KEYS[8]] ?? "").trim().slice(0, 80) : "";
    result.accepted.push({ row_number: rowNumber, source_location: { ...(cells.source_location || { record: rowNumber }), section: sectionId }, raw: raw.slice(0, 240), row: detailed.row, warnings: detailed.warnings || [], ...(backupRecordId ? { backup_record_id: backupRecordId } : {}), ...(detailed.typeConflict ? { type_conflict: detailed.typeConflict } : {}), ...(detailed.moneyHold ? { money_hold: detailed.moneyHold } : {}), ...(detailed.memoFromCategory ? { memo_filled: true } : {}), ...(detailed.typeAsk ? { type_ask: true } : {}) });
  }
  if (result.total_rows > maxRows) {
    for (let i = maxRows; i < Math.min(table.length, maxRows + 100); i++) addRejected(importRejection("over_limit", i + 1, table[i].join(delimiter || " | ")));
    result.unprocessed_rows = result.total_rows - maxRows;
    if (result.total_rows > maxRows + 100) result.warnings.push(`${result.total_rows - maxRows - 100}개 행은 표시 한도를 넘어 요약만 남겼습니다. 이 행들은 분석하지 않았습니다.`);
  }
  result.two_digit_year_rows = twoDigitYearRows;
  if (twoDigitYearRows) result.warnings.push(`두 자리 연도 날짜(예: 10/12/25) ${twoDigitYearRows}행은 월/일/연도 순서로 읽었습니다. 날짜 열을 확인해 주세요.`);
  result.skipped = result.rejected.length;
  return result;
}

function parseImportedRecords(rawText, householdId, defaultUserId = "", options = {}) {
  return parseFlexibleImportRecords(rawText, householdId, defaultUserId, { ...options, source: "import_smart", maxRows: 5000 });
}

function normalizeImportedArray(cells, householdId, raw, defaultUserId = "") {
  return normalizeImportedRecordDetailed({ __canonical: {}, __cells: cells }, householdId, raw || cells.join(" "), cells, defaultUserId, { natural: true, rowNumber: 1, source: "import_smart" }).row;
}

function normalizeImportedObject(obj, householdId, raw, cells = [], defaultUserId = "") {
  return normalizeImportedRecordDetailed(obj, householdId, raw, cells, defaultUserId, { natural: false, rowNumber: 1, source: "import_smart" }).row;
}

function adminCsvChangedResponse() {
  return htmlResponse('<!doctype html><html lang="ko"><meta charset="utf-8"><title>CSV 다시 받기</title><p>거래가 바뀌어 CSV 파일을 만들지 않았습니다. 잠시 뒤 다시 시도해 주세요.</p></html>', 409);
}

// V22.9.153 (Codex 처음 검토 P2): 거래가 많아 이 요청의 DB 호출 몫 안에서 끝까지 읽을 수 없으면(읽기 앞뒤 바뀜 표식이 몫을 두 번 더 쓴다) 쪽을 읽기 전에
// 끝내고 이렇게 알린다. 예전에는 읽다가 몫이 떨어져 500 이었다.
// V22.9.153 (Codex 재검토 P2): 요청한 범위(가계부·달 또는 날짜)와 넘은 한도를 적고, 그 화면에서 아직 고르지 않은 것만 골라 좁히라고 한다. 가져오기 이력
// CSV(history)는 가계부와 달만 읽으므로 날짜를 권하지 않는다. 더 나눌 것이 없으면 그렇게 말한다. 날짜는 꼴이 맞을 때만 적는다(주소의 글을 그대로 싣지 않는다).
function adminCsvTooLargeResponse({ error = null, month = "", date = "", householdId = "", history = false } = {}) {
  const limit = Number(error?.limit);
  const reason = error?.budget || !Number.isFinite(limit) || limit <= 0 ? "한 번에 읽을 수 있는 양을 넘어" : `${numberWithCommas(limit)}건을 넘어`;
  const day = !history && /^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) ? String(date) : "";
  const period = day || (!history && date ? "고른 날짜" : /^\d{4}-\d{2}$/.test(String(month || "")) ? String(month) : "고른 달");
  const scope = `${householdId ? "고른 가계부" : "모든 가계부"}의 ${period} ${history ? "가져오기 기록이" : "거래가"}`;
  const narrow = [!householdId ? "가계부" : "", !history && !date ? "날짜" : ""].filter(Boolean);
  const next = narrow.length ? `${narrow.join("나 ")}를 골라 범위를 좁혀 다시 받아 주세요.` : `이 화면에서는 가계부 하나의 ${history ? "한 달" : "하루"}보다 작게 나눠 받을 수 없습니다.`;
  return htmlResponse(`<!doctype html><html lang="ko"><meta charset="utf-8"><title>CSV 나눠 받기</title><p>${scope} ${reason} CSV 파일을 만들지 않았습니다. 일부만 담긴 파일을 내려보내지 않았습니다. ${next}</p></html>`, 413);
}

async function handleAdminCsv(request, env, url) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  // V22.9.155 Codex 재검토(P2): 주소의 가계부 id 는 옛 탭과 같은 다듬기(앞뒤 빈칸 떼기, uuid 꼴이면 소문자)를 거쳐 읽는다.
  // V22.9.156 Codex 처음 검토(P1): 가계부 칸은 모두 모아 다듬는다 — 서로 다른 값이 둘 이상이면 파일을 만들지 않고(기록을 읽기 전) 기록 관리의 고르기로
  // 돌려보내 알린다(예전에는 첫 값의 가계부 기록을 내보냈다).
  const householdChoice = adminHouseholdChoiceV229156(url.searchParams);
  if (householdChoice.many) return redirectResponse(adminLedgerTabHrefV229155("transactions", "", url.searchParams.get("month"), { err: "admin_household_many" }));
  const householdId = householdChoice.id;
  // V22.9.155: 가계부를 고르지 않으면 모든 가계부의 기록을 내보내지 않는다 — 기록 관리의 가계부 고르기로 돌려보내 알린다.
  if (!householdId) return redirectResponse(adminLedgerTabHrefV229155("transactions", "", url.searchParams.get("month"), { err: "admin_csv_household_required" }));
  const type = url.searchParams.get("type") || "all";
  const date = url.searchParams.get("date") || "";
  const q = url.searchParams.get("q") || "";
  const quality = url.searchParams.get("quality") || "all";
  const category = url.searchParams.get("category") || "";
  const paymentMethod = url.searchParams.get("payment_method") || "";
  let rows;
  try { rows = await fetchAdminRows(env, { month, householdId, type, date, q, quality, category, payment_method: paymentMethod, stable: true }); }
  catch (error) {
    if (isRowsChangedDuringReadError(error)) return adminCsvChangedResponse();
    if (isRowLimitExceededError(error)) return adminCsvTooLargeResponse({ error, month, date, householdId });
    throw error;
  }
  const header = ["date", "type", "amount", "category", "memo", "payment_method", "source", "raw_text"];
  const lines = [header.join(",")];
  for (const t of rows) {
    const row = [t.transaction_date, t.type, t.amount, t.category, t.memo, t.payment_method, t.source, t.raw_text].map(csvCell);
    lines.push(row.join(","));
  }
  return new Response("\ufeff" + lines.join("\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="accountbook_${month}.csv"`,
      "cache-control": "no-store",
    },
  });
}
// @build:exports-start
export {
  IMPORT_EDITABLE_FIELDS, IMPORT_INCOME_REVERSED_WARNING_V229159, IMPORT_REFUND_WARNING_V229159,
  IMPORT_REJECTION_GUIDE, MY_IMPORT_WRITES_ENABLED_V22959, adminCsvChangedResponse,
  adminCsvTooLargeResponse, alignImportCells, canonicalImportField, cleanImportedRowsForInsert,
  commitImportedTransactionRows, handleAdminCsv, handleAdminImportJson, handleImportTemplateCsv,
  handleImportTemplateXls, importRejection, importStorageTextIssue, normalizeImportedRecordDetailed,
  parseFlexibleImportRecords,
};
// @build:exports-end
