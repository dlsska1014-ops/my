// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { safeError } from "../runtime/leases.js";
import { htmlResponse, redirectResponse } from "../runtime/http.js";
import { checkAdminPassword, verifyAdminSession } from "../auth/crypto-admin-session.js";
import {
  adminCsvChangedResponse, adminCsvTooLargeResponse,
} from "../import/flexible-import-parser.js";
import {
  fetchAdminHouseholds, fetchAdminRows, isRowLimitExceededError, isRowsChangedDuringReadError,
  withRequestedAdminHouseholdsV229154,
} from "../data/households-members-rows.js";
import { safeArray, safeObject, selectAdminFileHousehold } from "./backup-compare.js";
import { renderUnifiedNav } from "../web/unified-nav.js";
import { csvSafeText } from "../import/csv-duplicates.js";
import { householdChoiceLabelV229118 } from "../my/access-control.js";
import { hasDatabaseRoom } from "../auth/kakao-account-link.js";
import { postgrestQuotedValueV22979 } from "../kakao/edit-session-v4.js";
import { supabase } from "../data/supabase-client.js";
import { currentMonthKst, validMonth } from "../nlu/date-payment.js";
import { escapeHtml, numberWithCommas } from "../domain/transactions-core.js";
import { adminChooserHrefV229155, adminHouseholdChoiceV229156 } from "./admin-home-v229155.js";
// @build:imports-end

// V22.9.126 FC-27a: 복구 적용은 기록을 source "my_import" 로 저장한다(저장 RPC 가 backup_import_v19_3 밖의 가져오기 source 를 my_import 로 바꾸고,
// 옛 RPC 본문은 늘 my_import). backup_import_* 만 세어 복구 직후에도 이력·되돌리기 후보가 0건이었다. 저장 값은 그대로 두고 판정을 넓힌다.
function isBackupImportSource(value) {
  const source = String(value || "");
  return source.includes("backup_import_") || source === "my_import";
}

// V22.9.126 FC-27g: created_at(UTC)을 글자 그대로 잘라 배치·저장 시각이 9시간 이르게 보였다. 한국 시간으로 바꿔 보인다(모양이 틀리면 예전처럼 자른다).
function importHistoryKstV229126(value) {
  const text = String(value || "").trim();
  const ms = Date.parse(/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(text) ? text : `${text}Z`);
  if (!text || !Number.isFinite(ms)) return text.replace("T", " ").slice(0, 19);
  return new Date(ms + 9 * 60 * 60 * 1000).toISOString().replace("T", " ").slice(0, 19);
}

function importHistoryBatchKey(row) {
  const r = safeObject(row);
  const created = importHistoryKstV229126(r.created_at);
  const day = created.slice(0, 10) || String(r.transaction_date || "").slice(0, 10) || "날짜없음";
  const hour = created.slice(11, 13) || "00";
  return `${day} ${hour}시`;
}

async function fetchImportHistoryRows(env, { month, householdId, stable = false }) {
  // V22.9.153 (Codex 처음 검토 P2): 파일(stable)은 가져온 기록만 DB 조건으로 줄여 읽는다(fetchAdminRows importSourcesOnly) — 가져온 기록이 아닌 기록이
  // 읽는 사이 바뀌어도 ‘바뀌었다’ 로 끝나지 않게. 판정은 아래 isBackupImportSource 그대로다.
  const rows = await fetchAdminRows(env, { month, householdId, type: "all", stable, importSourcesOnly: true });
  return rows.filter((r) => isBackupImportSource(r.source));
}

function summarizeImportHistory(rows = []) {
  const imported = safeArray(rows);
  const total = imported.length;
  const income = imported.filter((r) => r.type === "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const expense = imported.filter((r) => r.type !== "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const byBatch = Object.create(null);
  for (const r of imported) {
    const key = importHistoryBatchKey(r);
    if (!byBatch[key]) byBatch[key] = { key, count: 0, income: 0, expense: 0, first_created: r.created_at || "", last_created: r.created_at || "" };
    byBatch[key].count += 1;
    if (r.type === "income") byBatch[key].income += Number(r.amount || 0);
    else byBatch[key].expense += Number(r.amount || 0);
    if (r.created_at && (!byBatch[key].first_created || r.created_at < byBatch[key].first_created)) byBatch[key].first_created = r.created_at;
    if (r.created_at && (!byBatch[key].last_created || r.created_at > byBatch[key].last_created)) byBatch[key].last_created = r.created_at;
  }
  const batches = Object.values(byBatch).sort((a, b) => String(b.last_created || b.key).localeCompare(String(a.last_created || a.key)));
  return { total, income, expense, balance: income - expense, batches };
}

function renderImportHistoryRows(rows = []) {
  const arr = safeArray(rows).slice(0, 300);
  if (!arr.length) return `<tr><td colspan="9">가져오기 이력이 없습니다.</td></tr>`;
  return arr.map((r) => `<tr><td>${escapeHtml(importHistoryKstV229126(r.created_at))}</td><td>${escapeHtml(String(r.transaction_date || ""))}</td><td>${r.type === "income" ? "수입" : "지출"}</td><td>${numberWithCommas(r.amount || 0)}원</td><td>${escapeHtml(r.category || "")}</td><td>${escapeHtml(r.memo || r.raw_text || "")}</td><td>${escapeHtml(r.payment_method || "")}</td><td>${escapeHtml(r.source || "")}</td><td>${escapeHtml(r.id || "")}</td></tr>`).join("");
}

function renderImportHistoryBatchRows(batches = []) {
  const arr = safeArray(batches);
  if (!arr.length) return `<tr><td colspan="6">가져오기 배치가 없습니다.</td></tr>`;
  return arr.map((b) => `<tr><td><b>${escapeHtml(b.key)}</b></td><td>${numberWithCommas(b.count)}건</td><td>${numberWithCommas(b.income)}원</td><td>${numberWithCommas(b.expense)}원</td><td>${escapeHtml(importHistoryKstV229126(b.first_created))}</td><td>${escapeHtml(importHistoryKstV229126(b.last_created))}</td></tr>`).join("");
}

async function handleImportHistoryPage(request, env, url) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const { households, hid, selectedHousehold, response } = await selectAdminFileHousehold(env, url, month, "import-history");
  if (response) return response;
  const rows = await fetchImportHistoryRows(env, { month, householdId: hid });
  const summary = summarizeImportHistory(rows);
  const qs = new URLSearchParams();
  qs.set("month", month);
  if (hid) qs.set("household_id", hid);
  const householdOptions = households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}"${h.id === hid ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name)}</option>`).join("");
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>가져오기 이력</title><style>body{margin:0;background:#f6f7fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1180px;margin:0 auto;padding:18px}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#1e3a8a));color:#fff;border-radius:26px;padding:22px;margin:14px 0;box-shadow:0 18px 40px rgba(15,23,42,.18)}.hero h1{margin:0;font-size:30px}.hero p{line-height:1.6;opacity:.9}.filters{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.filters select,.filters input,.filters button{height:42px;border:1px solid #d1d5db;border-radius:13px;padding:0 12px;background:#fff;font:inherit}.filters button{background:#111827;color:#fff;font-weight:1000}.card{background:#fff;border:1px solid #e5e7eb;border-radius:22px;padding:18px;margin:12px 0;box-shadow:0 10px 28px rgba(15,23,42,.055)}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:15px}.metric span{display:block;color:#64748b}.metric b{display:block;font-size:24px;margin-top:6px}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 13px}.btn.light{background:#eff6ff;color:#1e3a8a}.note{color:#64748b;line-height:1.55}.warnBox{background:#fff7ed;border:1px solid #fed7aa;border-radius:16px;padding:12px;color:#9a3412;line-height:1.55}.tableWrap{overflow-x:auto}table{width:100%;border-collapse:collapse;background:#fff;min-width:980px}th,td{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left;font-size:13px;vertical-align:top}@media(max-width:760px){.wrap{padding:12px}.hero h1{font-size:24px}}</style></head><body>${renderUnifiedNav("import-history", { month, householdId: hid, role: "admin", scope: "admin" })}<main class="wrap"><section class="hero"><h1>가져오기 이력/감사 로그</h1><p>백업 가져오기로 실제 저장된 거래를 확인합니다. source 값이 가져오기(my_import·backup_import_*)인 거래를 집계하므로 백업 복구와 웹 파일 가져오기로 저장한 거래가 함께 보입니다. 시각은 한국 시간입니다.</p><form class="filters" method="get" action="/backup/import-history"><select name="household_id">${householdOptions}</select><input type="month" name="month" value="${escapeHtml(month)}"/><button type="submit">조회</button></form></section><section class="grid"><div class="metric"><span>가져오기 건수</span><b>${numberWithCommas(summary.total)}건</b></div><div class="metric"><span>수입 합계</span><b>${numberWithCommas(summary.income)}원</b></div><div class="metric"><span>지출 합계</span><b>${numberWithCommas(summary.expense)}원</b></div><div class="metric"><span>잔액 영향</span><b>${numberWithCommas(summary.balance)}원</b></div></section><section class="card"><h2>내보내기</h2><p class="warnBox">가져오기 이력은 실제 저장된 거래 기준입니다. 필요하면 CSV로 내려받아 보관하세요.</p><p><a class="btn light" href="/backup/import-history.csv?${escapeHtml(qs.toString())}">이력 CSV 다운로드</a> <a class="btn" href="/backup/apply?${escapeHtml(qs.toString())}">가져오기 실제 적용</a></p></section><section class="card"><h2>시간대별 요약</h2><div class="tableWrap"><table><thead><tr><th>배치 추정</th><th>건수</th><th>수입</th><th>지출</th><th>시작</th><th>마지막</th></tr></thead><tbody>${renderImportHistoryBatchRows(summary.batches)}</tbody></table></div></section><section class="card"><h2>상세 이력</h2><p class="note">최근 300건까지만 화면에 표시합니다. 전체는 CSV로 확인하세요.</p><div class="tableWrap"><table><thead><tr><th>저장시각</th><th>거래일</th><th>유형</th><th>금액</th><th>분류</th><th>메모</th><th>수단</th><th>source</th><th>ID</th></tr></thead><tbody>${renderImportHistoryRows(rows)}</tbody></table></div></section></main></body></html>`);
}

function csvCell(value) {
  return `"${csvSafeText(value).replace(/"/g, '""')}"`;
}

async function handleImportHistoryCsv(request, env, url) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  // Codex 재검토(P2): 주소의 가계부 id 는 옛 탭과 같은 다듬기(앞뒤 빈칸 떼기, uuid 꼴이면 소문자)를 거쳐 읽는다.
  // V22.9.156 Codex 처음 검토(P1): 가계부 칸은 모두 모아 다듬는다 — 서로 다른 값이 둘 이상이면 파일을 만들지 않고(이력을 읽기 전) 이 화면의 고르기로.
  const householdChoice = adminHouseholdChoiceV229156(url.searchParams);
  if (householdChoice.many) return redirectResponse(adminChooserHrefV229155("import-history", "", month, { err: "admin_household_many" }));
  const householdId = householdChoice.id;
  // V22.9.155 Codex 처음 검토(P1): 가계부를 고르지 않은 가져오기 이력 CSV 는 모든 가계부의 가져온 기록을 내보냈다 — 기록 CSV(/admin/csv)처럼 막고 그 화면의 고르기로.
  if (!householdId) return redirectResponse(adminChooserHrefV229155("import-history", "", month, { err: "admin_import_csv_household_required" }));
  let rows;
  try { rows = await fetchImportHistoryRows(env, { month, householdId, stable: true }); }
  catch (error) {
    if (isRowsChangedDuringReadError(error)) return adminCsvChangedResponse();
    if (isRowLimitExceededError(error)) return adminCsvTooLargeResponse({ error, month, householdId, history: true });
    throw error;
  }
  const header = ["created_at", "transaction_date", "type", "amount", "category", "memo", "payment_method", "source", "id"];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push([r.created_at, r.transaction_date, r.type, r.amount, r.category, r.memo || r.raw_text || "", r.payment_method, r.source, r.id].map(csvCell).join(","));
  }
  return new Response("\ufeff" + lines.join("\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="accountbook_import_history_${month}.csv"`,
      "cache-control": "no-store",
    },
  });
}

function renderRollbackCandidateRows(rows = []) {
  const arr = safeArray(rows).slice(0, 500);
  if (!arr.length) return `<tr><td colspan="10">되돌리기 후보가 없습니다.</td></tr>`;
  return arr.map((r, idx) => {
    const row = safeObject(r);
    const json = escapeHtml(JSON.stringify({
      id: row.id || "",
      household_id: row.household_id || "",
      transaction_date: row.transaction_date || "",
      type: row.type === "income" ? "income" : "expense",
      amount: Number(row.amount || 0),
      category: row.category || "",
      memo: row.memo || row.raw_text || "",
      payment_method: row.payment_method || "",
      source: row.source || "",
      created_at: row.created_at || ""
    }));
    return `<tr data-rollback-row="1"><td><input class="rollbackCheck" type="checkbox" data-idx="${idx}" data-amount="${escapeHtml(row.amount || 0)}" data-type="${escapeHtml(row.type || "expense")}"/></td><td>${escapeHtml(importHistoryKstV229126(row.created_at))}</td><td>${escapeHtml(String(row.transaction_date || ""))}</td><td>${row.type === "income" ? "수입" : "지출"}</td><td>${numberWithCommas(row.amount || 0)}원</td><td>${escapeHtml(row.category || "")}</td><td>${escapeHtml(row.memo || row.raw_text || "")}</td><td>${escapeHtml(row.payment_method || "")}</td><td>${escapeHtml(row.source || "")}</td><td><code>${escapeHtml(row.id || "")}</code><input type="hidden" class="rollbackPayload" value="${json}"/></td></tr>`;
  }).join("");
}

function summarizeRollbackCandidates(rows = []) {
  const arr = safeArray(rows);
  const income = arr.filter((r) => r.type === "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const expense = arr.filter((r) => r.type !== "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const bySource = Object.create(null);
  for (const r of arr) {
    const key = r.source || "unknown";
    bySource[key] = (bySource[key] || 0) + 1;
  }
  return { count: arr.length, income, expense, balance: income - expense, bySource };
}

function renderRollbackSourceRows(bySource = {}) {
  const entries = Object.entries(bySource).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return `<tr><td colspan="2">source별 후보가 없습니다.</td></tr>`;
  return entries.map(([source, count]) => `<tr><td>${escapeHtml(source)}</td><td>${numberWithCommas(count)}건</td></tr>`).join("");
}

async function handleRollbackCandidatePage(request, env, url) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const { households, hid, selectedHousehold, response } = await selectAdminFileHousehold(env, url, month, "rollback");
  if (response) return response;
  const sourceFilter = String(url.searchParams.get("source") || "").trim();
  let rows = await fetchImportHistoryRows(env, { month, householdId: hid });
  const allSources = summarizeRollbackCandidates(rows).bySource;
  if (sourceFilter) rows = rows.filter((r) => String(r.source || "") === sourceFilter);
  const summary = summarizeRollbackCandidates(rows);
  const qs = new URLSearchParams();
  qs.set("month", month);
  if (hid) qs.set("household_id", hid);
  const sourceOptions = Object.keys(allSources).sort().map((src) => `<option value="${escapeHtml(src)}"${src === sourceFilter ? " selected" : ""}>${escapeHtml(src)}</option>`).join("");
  const householdOptions = households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}"${h.id === hid ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name)}</option>`).join("");
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>되돌리기 후보</title><style>body{margin:0;background:#f6f7fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1200px;margin:0 auto;padding:18px}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#7c2d12));color:#fff;border-radius:26px;padding:22px;margin:14px 0;box-shadow:0 18px 40px rgba(15,23,42,.18)}.hero h1{margin:0;font-size:30px}.hero p{line-height:1.6;opacity:.9}.filters{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.filters select,.filters input,.filters button{height:42px;border:1px solid #d1d5db;border-radius:13px;padding:0 12px;background:#fff;font:inherit}.filters button{background:#111827;color:#fff;font-weight:1000}.card{background:#fff;border:1px solid #e5e7eb;border-radius:22px;padding:18px;margin:12px 0;box-shadow:0 10px 28px rgba(15,23,42,.055)}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:15px}.metric span{display:block;color:#64748b}.metric b{display:block;font-size:24px;margin-top:6px}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border:0;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 13px;cursor:pointer}.btn.light{background:#eff6ff;color:#1e3a8a}.btn.green{background:#059669}.note{color:#64748b;line-height:1.55}.warnBox{background:#fff7ed;border:1px solid #fed7aa;border-radius:16px;padding:12px;color:#9a3412;line-height:1.55}.selectedBar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0;padding:12px;border-radius:16px;background:#fff7ed;color:#9a3412;font-weight:1000}.actions{display:flex;gap:8px;flex-wrap:wrap}.tableWrap{overflow-x:auto}table{width:100%;border-collapse:collapse;background:#fff;min-width:1080px}th,td{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left;font-size:13px;vertical-align:top}.rollbackCheck{width:20px;height:20px}code{background:#f1f5f9;border-radius:8px;padding:3px 6px}@media(max-width:760px){.wrap{padding:12px}.hero h1{font-size:24px}}</style></head><body>${renderUnifiedNav("rollback-candidates", { month, householdId: hid, role: "admin", scope: "admin" })}<main class="wrap"><section class="hero"><h1>되돌리기 후보 화면</h1><p>가져오기 이력 중 되돌릴 후보만 선택해 계획 JSON을 만듭니다. 이 화면은 DB에서 삭제하지 않습니다.</p><form class="filters" method="get" action="/backup/rollback-candidates"><select name="household_id">${householdOptions}</select><input type="month" name="month" value="${escapeHtml(month)}"/><select name="source"><option value="">source 전체</option>${sourceOptions}</select><button type="submit">후보 조회</button></form></section><section class="grid"><div class="metric"><span>되돌리기 후보</span><b>${numberWithCommas(summary.count)}건</b></div><div class="metric"><span>수입 후보</span><b>${numberWithCommas(summary.income)}원</b></div><div class="metric"><span>지출 후보</span><b>${numberWithCommas(summary.expense)}원</b></div><div class="metric"><span>잔액 영향</span><b>${numberWithCommas(summary.balance)}원</b></div></section><section class="card"><h2>주의</h2><p class="warnBox">되돌리기 후보 화면은 계획 파일만 만듭니다. 실제 삭제는 다음 단계에서 관리자 비밀번호 재확인, 확인 문구, 중복/존재 재검사 후 제한적으로 처리하는 방식이 안전합니다.</p><div class="actions"><a class="btn light" href="/backup/import-history?${escapeHtml(qs.toString())}">가져오기 이력으로 돌아가기</a><button type="button" class="btn light" onclick="setRollbackChecks(true)">전체 선택</button><button type="button" class="btn light" onclick="setRollbackChecks(false)">선택 해제</button><button type="button" class="btn green" onclick="downloadRollbackPlan()">선택 계획 JSON 저장</button></div><div class="selectedBar"><b id="rollbackSelectedCount">0건 선택</b><span id="rollbackSelectedAmount">0원</span></div></section><section class="card"><h2>source별 후보</h2><div class="tableWrap"><table><thead><tr><th>source</th><th>건수</th></tr></thead><tbody>${renderRollbackSourceRows(summary.bySource)}</tbody></table></div></section><section class="card"><h2>되돌리기 후보 상세</h2><p class="note">최근 500건까지만 화면에 표시합니다. 선택 계획은 거래 ID와 거래 요약을 포함합니다.</p><div class="tableWrap"><table><thead><tr><th>선택</th><th>저장시각</th><th>거래일</th><th>유형</th><th>금액</th><th>분류</th><th>메모</th><th>수단</th><th>source</th><th>ID</th></tr></thead><tbody>${renderRollbackCandidateRows(rows)}</tbody></table></div></section></main><script>(function(){function money(n){n=Number(n||0);return n.toLocaleString('ko-KR')+'원'}window.setRollbackChecks=function(v){document.querySelectorAll('.rollbackCheck').forEach(function(x){x.checked=!!v});updateRollbackSelection()};function selectedRows(){var out=[];document.querySelectorAll('.rollbackCheck').forEach(function(x){if(!x.checked)return;var tr=x.closest('tr');var payload=tr?tr.querySelector('.rollbackPayload'):null;try{if(payload)out.push(JSON.parse(payload.value||'{}'))}catch(e){}});return out}function updateRollbackSelection(){var rows=selectedRows();var amount=0;rows.forEach(function(r){if((r.type||'expense')==='income')amount-=Number(r.amount||0);else amount+=Number(r.amount||0)});var c=document.getElementById('rollbackSelectedCount');var a=document.getElementById('rollbackSelectedAmount');if(c)c.textContent=rows.length+'건 선택';if(a)a.textContent='되돌리기 순지출 영향 '+money(amount)}document.querySelectorAll('.rollbackCheck').forEach(function(x){x.addEventListener('change',updateRollbackSelection)});window.downloadRollbackPlan=function(){var selected=selectedRows();var payload={app:'kakao-accountbook',version:'V19.8-BUDGET-ALERT',created_at:new Date().toISOString(),mode:'rollback_candidate_plan_only_no_db_write',month:${JSON.stringify(month)},household_id:${JSON.stringify(hid)},selected_count:selected.length,selected:selected};var blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='accountbook_import_rollback_candidate_plan.json';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},1000)};updateRollbackSelection();})();</script></body></html>`);
}

function safeRollbackPlanRows(plan) {
  const p = safeObject(plan);
  const rows = Array.isArray(p.selected) ? p.selected : Array.isArray(p.rows) ? p.rows : [];
  return rows.map((r) => {
    const row = safeObject(r);
    return {
      id: String(row.id || "").trim(),
      household_id: String(row.household_id || "").trim(),
      transaction_date: String(row.transaction_date || "").slice(0, 10),
      type: row.type === "income" ? "income" : "expense",
      amount: Number(row.amount || 0),
      category: String(row.category || "").slice(0, 80),
      memo: String(row.memo || row.raw_text || "").slice(0, 160),
      payment_method: String(row.payment_method || "").slice(0, 40),
      source: String(row.source || "").slice(0, 80),
      created_at: String(row.created_at || ""),
    };
  }).filter((r) => r.id || r.transaction_date || r.memo || r.amount);
}

function validateRollbackCandidatePlan(plan) {
  const errors = [];
  const warnings = [];
  const p = safeObject(plan);
  if (!p || !Object.keys(p).length) errors.push("JSON 객체가 아닙니다.");
  if (p.app && p.app !== "kakao-accountbook") warnings.push("app 값이 kakao-accountbook이 아닙니다.");
  if (p.mode && p.mode !== "rollback_candidate_plan_only_no_db_write") warnings.push("v10.9 되돌리기 후보 계획 파일이 아닐 수 있습니다.");
  if (!Array.isArray(p.selected) && !Array.isArray(p.rows)) errors.push("selected 배열이 없습니다.");
  const rows = safeRollbackPlanRows(p);
  if (!rows.length) errors.push("되돌리기 후보가 0건입니다.");
  const missingId = rows.filter((r) => !r.id).length;
  const badAmount = rows.filter((r) => !Number.isFinite(Number(r.amount))).length;
  const nonImport = rows.filter((r) => !isBackupImportSource(r.source)).length;
  if (missingId) errors.push(`거래 ID가 없는 후보 ${missingId}건`);
  if (badAmount) errors.push(`금액이 숫자가 아닌 후보 ${badAmount}건`);
  if (nonImport) errors.push(`가져오기 source가 아닌 후보 ${nonImport}건`);
  const expected = Number(p.selected_count || rows.length);
  if (Number.isFinite(expected) && expected !== rows.length) warnings.push(`selected_count(${expected})와 실제 후보 수(${rows.length})가 다릅니다.`);
  const income = rows.filter((r) => r.type === "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  const expense = rows.filter((r) => r.type !== "income").reduce((a, r) => a + Number(r.amount || 0), 0);
  return { ok: errors.length === 0, errors, warnings, rows, counts: { selected: rows.length, income, expense, balance: income - expense } };
}

// V22.9.126 FC-27b: 거래를 한 건씩 읽어(최대 200회) 예산(50회)을 넘긴 뒤의 읽기 실패를 삼켰다 — 그 행들이 ‘현재 없음’ 이 되고, 빠진 행이 있어도
// ‘통과’ 였다. 고른 가계부 안에서 50건씩 묶어 읽고(id=in.(…)&household_id=eq.), 읽은 묶음의 id 만 확인한 것으로 센다(나머지는 ‘확인 불가’).
const ROLLBACK_READ_CHUNK_V229126 = 50;
const ROLLBACK_READ_MAX_V229126 = 200;
// 2차 검토: id 하나가 틀려도 묶음 전체가 사유 없이 ‘확인 불가’ 였다. 모양이 다른 id(fetchRowsByPlainIds 와 같은 기준)는 묻지 않고 그 행에만 사유를 적고,
// 읽지 못한 묶음은 사유를 적은 뒤 다음 묶음으로 간다. skipped 는 id → ‘확인 불가’ 사유다.
async function fetchTransactionsByIds(env, ids = [], householdId = "") {
  const rows = [];
  const checked = new Set();
  const skipped = new Map();
  const wanted = [];
  for (const id of new Set(safeArray(ids).map((x) => String(x || "").trim()).filter(Boolean))) {
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) skipped.set(id, "확인 불가: 거래 id 모양이 아님(영문·숫자·-·_ 160자까지) — 되돌리기 후보 화면에서 계획을 다시 만드세요");
    else if (wanted.length >= ROLLBACK_READ_MAX_V229126) skipped.set(id, `확인 불가: 한 번에 ${ROLLBACK_READ_MAX_V229126}건까지만 확인합니다 — 계획을 나눠 다시 확인하세요`);
    else wanted.push(id);
  }
  if (!householdId) return { rows, checked, skipped };
  for (let index = 0; index < wanted.length; index += ROLLBACK_READ_CHUNK_V229126) {
    const chunk = wanted.slice(index, index + ROLLBACK_READ_CHUNK_V229126);
    if (!hasDatabaseRoom(env, 1)) {
      for (const id of wanted.slice(index)) skipped.set(id, "확인 불가: 요청 한 번의 DB 호출 한도로 읽지 못함 — 계획을 나눠 다시 확인하세요");
      break;
    }
    let found = null;
    try {
      found = await supabase(env, `/rest/v1/transactions?id=in.(${chunk.map((id) => encodeURIComponent(postgrestQuotedValueV22979(id))).join(",")})&household_id=eq.${encodeURIComponent(householdId)}&select=*`, { method: "GET" });
    } catch (_) { found = null; }
    if (!Array.isArray(found)) {
      for (const id of chunk) skipped.set(id, `확인 불가: 이 행이 든 묶음(${chunk.length}건)을 읽지 못함 — 잠시 후 다시 확인하고, 계속되면 되돌리기 후보 화면에서 계획을 다시 만드세요`);
      continue;
    }
    rows.push(...found);
    for (const id of chunk) checked.add(id);
  }
  return { rows, checked, skipped };
}

function compareRollbackPlanToCurrent(planRows = [], currentRows = [], checkedIds = null, skippedReasons = null) {
  const currentById = new Map();
  for (const row of safeArray(currentRows)) currentById.set(String(safeObject(row).id || ""), safeObject(row));
  const deletable = [];
  const missing = [];
  const mismatch = [];
  const blocked = [];
  const unverified = [];
  for (const planRow of safeArray(planRows)) {
    const current = currentById.get(String(planRow.id || ""));
    if (!current && checkedIds && !checkedIds.has(String(planRow.id || ""))) {
      unverified.push({ plan: planRow, error: skippedReasons?.get(String(planRow.id || "")) || "확인 불가: 현재 거래를 읽지 못함" });
      continue;
    }
    if (!current) {
      missing.push({ plan: planRow, error: "고른 가계부에 이 거래가 없음" });
      continue;
    }
    if (!isBackupImportSource(current.source)) {
      blocked.push({ plan: planRow, current, error: "현재 거래 source가 가져오기 항목이 아님" });
      continue;
    }
    const diff = [];
    for (const field of ["transaction_date", "type", "amount", "category", "memo", "payment_method", "source"]) {
      const a = field === "amount" ? Number(planRow[field] || 0) : String(planRow[field] || "");
      const b = field === "amount" ? Number(current[field] || 0) : String((field === "memo" ? (current.memo || current.raw_text || "") : current[field]) || "");
      if (String(a) !== String(b)) diff.push(field);
    }
    if (diff.length) mismatch.push({ plan: planRow, current, diff, error: `현재 데이터와 차이: ${diff.join(", ")}` });
    else deletable.push({ plan: planRow, current });
  }
  const income = deletable.filter((x) => x.plan.type === "income").reduce((a, x) => a + Number(x.plan.amount || 0), 0);
  const expense = deletable.filter((x) => x.plan.type !== "income").reduce((a, x) => a + Number(x.plan.amount || 0), 0);
  return {
    ok: mismatch.length === 0 && blocked.length === 0 && missing.length === 0 && unverified.length === 0,
    counts: {
      plan: planRows.length,
      deletable: deletable.length,
      missing: missing.length,
      mismatch: mismatch.length,
      blocked: blocked.length,
      unverified: unverified.length,
      income,
      expense,
      balance: income - expense,
    },
    deletable,
    missing,
    mismatch,
    blocked,
    unverified,
  };
}

function renderRollbackFinalRows(items = [], mode = "plan") {
  const arr = safeArray(items).slice(0, 120);
  if (!arr.length) return `<tr><td colspan="8">표시할 항목이 없습니다.</td></tr>`;
  return arr.map((item) => {
    const row = safeObject(item.plan || item.current || item);
    const reason = item.error || (Array.isArray(item.diff) ? `차이: ${item.diff.join(", ")}` : "");
    return `<tr><td>${escapeHtml(String(row.id || ""))}</td><td>${escapeHtml(String(row.transaction_date || ""))}</td><td>${row.type === "income" ? "수입" : "지출"}</td><td>${numberWithCommas(row.amount || 0)}원</td><td>${escapeHtml(row.category || "")}</td><td>${escapeHtml(row.memo || row.raw_text || "")}</td><td>${escapeHtml(row.source || "")}</td><td>${escapeHtml(reason)}</td></tr>`;
  }).join("");
}

function renderRollbackFinalCheckHtml({ households = [], householdId = "", month = "", validation = null, finalCheck = null, error = "" } = {}) {
  const householdOptions = households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}"${h.id === householdId ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name)}</option>`).join("");
  const errorBox = error ? `<section class="card bad"><h2>최종 확인 실패</h2><p>${escapeHtml(error)}</p></section>` : "";
  const validationBox = validation ? `<section class="card ${validation.ok ? "good" : "bad"}"><h2>계획 파일 검증: ${validation.ok ? "정상" : "확인 필요"}</h2><div class="grid mini"><div class="metric"><span>선택 후보</span><b>${numberWithCommas(validation.counts.selected)}</b></div><div class="metric"><span>수입 후보</span><b>${numberWithCommas(validation.counts.income)}원</b></div><div class="metric"><span>지출 후보</span><b>${numberWithCommas(validation.counts.expense)}원</b></div><div class="metric"><span>잔액 영향</span><b>${numberWithCommas(validation.counts.balance)}원</b></div></div>${validation.errors?.length ? `<h3>오류</h3><ul>${validation.errors.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : ""}${validation.warnings?.length ? `<h3>주의</h3><ul>${validation.warnings.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : ""}</section>` : "";
  const finalHtml = finalCheck ? `<section class="card ${finalCheck.ok ? "good" : "warn"}"><h2>${finalCheck.ok ? "삭제 전 최종 확인 통과" : "삭제 전 확인 필요"}</h2><p>${finalCheck.ok ? "계획 파일의 후보가 현재 DB에도 동일하게 존재합니다. 그래도 이 화면은 DB에서 삭제하지 않습니다." : "일부 후보가 현재 DB와 다르거나, 고른 가계부에 없거나, 읽지 못해 확인하지 못했거나, 삭제 대상이 아닙니다. 실제 삭제 전 계획을 다시 만드는 것이 안전합니다."}</p><div class="grid mini"><div class="metric"><span>계획 후보</span><b>${numberWithCommas(finalCheck.counts.plan)}</b></div><div class="metric"><span>삭제 가능 후보</span><b>${numberWithCommas(finalCheck.counts.deletable)}</b></div><div class="metric"><span>현재 없음</span><b>${numberWithCommas(finalCheck.counts.missing)}</b></div><div class="metric"><span>확인 불가</span><b>${numberWithCommas(finalCheck.counts.unverified || 0)}</b></div><div class="metric"><span>내용 차이</span><b>${numberWithCommas(finalCheck.counts.mismatch)}</b></div><div class="metric"><span>차단</span><b>${numberWithCommas(finalCheck.counts.blocked)}</b></div><div class="metric"><span>지출 되돌림 영향</span><b>${numberWithCommas(finalCheck.counts.expense)}원</b></div></div></section><section class="card"><h2>삭제 가능 후보</h2><p class="note">다음 실제 되돌리기 단계에서 대상이 될 수 있는 항목입니다. 이 화면에서는 삭제하지 않습니다.</p><div class="tableWrap"><table><thead><tr><th>ID</th><th>거래일</th><th>유형</th><th>금액</th><th>분류</th><th>메모</th><th>source</th><th>상태</th></tr></thead><tbody>${renderRollbackFinalRows(finalCheck.deletable)}</tbody></table></div></section><section class="card"><h2>삭제 제외/확인 필요</h2><p class="note">현재 없거나, 읽지 못해 확인하지 못했거나, source가 다르거나, 내용이 달라진 항목입니다.</p><div class="tableWrap"><table><thead><tr><th>ID</th><th>거래일</th><th>유형</th><th>금액</th><th>분류</th><th>메모</th><th>source</th><th>사유</th></tr></thead><tbody>${renderRollbackFinalRows([...finalCheck.missing, ...safeArray(finalCheck.unverified), ...finalCheck.mismatch, ...finalCheck.blocked])}</tbody></table></div></section>` : "";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>되돌리기 최종 확인</title><style>body{margin:0;background:#f6f7fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1160px;margin:0 auto;padding:18px}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#7f1d1d));color:#fff;border-radius:26px;padding:22px;margin:14px 0;box-shadow:0 18px 40px rgba(15,23,42,.18)}.hero h1{margin:0;font-size:30px}.hero p{line-height:1.6;opacity:.9}.card{background:#fff;border:1px solid #e5e7eb;border-radius:22px;padding:18px;margin:12px 0;box-shadow:0 10px 28px rgba(15,23,42,.055)}.card.good{border-color:#86efac;background:#f0fdf4}.card.warn{border-color:#fde68a;background:#fffbeb}.card.bad{border-color:#fecaca;background:#fef2f2}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.metric{background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:15px}.metric span{display:block;color:#64748b}.metric b{display:block;font-size:24px;margin-top:6px}.upload{display:grid;grid-template-columns:1fr 160px 170px 170px;gap:10px}.upload input,.upload select,.upload button{min-height:42px;border:1px solid #d1d5db;border-radius:13px;padding:0 12px;background:#fff;font:inherit}.upload input[type=file]{padding:10px}.upload button,.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border:0;border-radius:13px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 13px;cursor:pointer}.btn.light{background:#eff6ff;color:#1e3a8a}.note{color:#64748b;line-height:1.55}.warnBox{background:#fff7ed;border:1px solid #fed7aa;border-radius:16px;padding:12px;color:#9a3412;line-height:1.55}.tableWrap{overflow-x:auto}table{width:100%;border-collapse:collapse;background:#fff;min-width:900px}th,td{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left;font-size:13px;vertical-align:top}@media(max-width:840px){.wrap{padding:12px}.hero h1{font-size:24px}.upload{grid-template-columns:1fr}.card{overflow-x:auto}}</style></head><body>${renderUnifiedNav("rollback-final", { month, householdId, role: "admin", scope: "admin" })}<main class="wrap"><section class="hero"><h1>되돌리기 최종 확인</h1><p>v10.9에서 만든 되돌리기 계획 JSON을 실제 삭제 전 다시 검증하고, 관리자 비밀번호를 재확인합니다. 이 단계도 DB에서 아무것도 삭제하지 않습니다.</p><p><a class="btn light" href="/backup/rollback-candidates">되돌리기 후보</a> <a class="btn light" href="/backup/import-history">가져오기 이력</a></p></section><section class="card"><h2>되돌리기 계획 파일 최종 확인</h2><p class="warnBox">계획 JSON과 관리자 비밀번호를 함께 확인합니다. 비밀번호가 맞아도 아직 Supabase에서 삭제하지 않습니다.</p><form class="upload" method="post" action="/backup/rollback-final-check" enctype="multipart/form-data"><input type="file" name="rollback_plan_file" accept="application/json,.json" required/><select name="household_id"><option value="">가계부 선택</option>${householdOptions}</select><input type="month" name="month" value="${escapeHtml(month || currentMonthKst())}"/><input type="password" name="admin_password" placeholder="관리자 비밀번호" autocomplete="current-password" required/><button type="submit">최종 확인</button></form></section>${errorBox}${validationBox}${finalHtml}</main></body></html>`;
}

async function handleRollbackFinalCheckPage(request, env, url) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  const households = await fetchAdminHouseholds(env, [url.searchParams.get("household_id")]);
  const householdId = url.searchParams.get("household_id") || households[0]?.id || "";
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  return htmlResponse(renderRollbackFinalCheckHtml({ households, householdId, month }));
}

async function handleRollbackFinalCheckPost(request, env) {
  if (!(await verifyAdminSession(request, env))) return redirectResponse("/?legacy=1");
  let households = [];
  try { households = await fetchAdminHouseholds(env); } catch (_) {}
  try {
    const form = await request.formData();
    const password = String(form.get("admin_password") || "").trim();
    const month = validMonth(form.get("month")) || currentMonthKst();
    const householdId = String(form.get("household_id") || "").trim();
    households = await withRequestedAdminHouseholdsV229154(env, households, [householdId], { soft: true });
    if (!(await checkAdminPassword(env, password))) {
      return htmlResponse(renderRollbackFinalCheckHtml({ households, month, householdId, error: "관리자 비밀번호 재확인에 실패했습니다." }), 401);
    }
    const file = form.get("rollback_plan_file");
    if (!file || typeof file.text !== "function") {
      return htmlResponse(renderRollbackFinalCheckHtml({ households, month, householdId, error: "업로드된 되돌리기 계획 JSON 파일이 없습니다." }), 400);
    }
    const raw = await file.text();
    if (raw.length > 4 * 1024 * 1024) {
      return htmlResponse(renderRollbackFinalCheckHtml({ households, month, householdId, error: "파일이 너무 큽니다. 4MB 이하 되돌리기 계획 파일만 확인하세요." }), 400);
    }
    const plan = JSON.parse(raw);
    const validation = validateRollbackCandidatePlan(plan);
    if (!validation.ok) {
      return htmlResponse(renderRollbackFinalCheckHtml({ households, month, householdId, validation, error: "되돌리기 계획 파일 구조를 먼저 확인해야 합니다." }), 400);
    }
    // V22.9.126 FC-27b: 고른 가계부(비었으면 계획 파일의 가계부) 안에서만 읽는다.
    const planHouseholdId = typeof safeObject(plan).household_id === "string" ? safeObject(plan).household_id.trim() : "";
    const scopeHouseholdId = householdId || planHouseholdId;
    households = await withRequestedAdminHouseholdsV229154(env, households, [planHouseholdId], { soft: true });
    if (!scopeHouseholdId) {
      return htmlResponse(renderRollbackFinalCheckHtml({ households, month, householdId, validation, error: "되돌릴 가계부를 고른 뒤 다시 올려 주세요." }), 400);
    }
    const read = await fetchTransactionsByIds(env, validation.rows.map((r) => r.id), scopeHouseholdId);
    const finalCheck = compareRollbackPlanToCurrent(validation.rows, read.rows, read.checked, read.skipped);
    return htmlResponse(renderRollbackFinalCheckHtml({ households, month, householdId: scopeHouseholdId, validation, finalCheck }));
  } catch (err) {
    rememberOpsEvent({ kind: "rollback_final_check_failed", severity: "warn", path: "/rollback/final-check", method: "POST", detail: safeError(err) });
    return htmlResponse(renderRollbackFinalCheckHtml({ households, error: "되돌리기 최종 확인을 완료하지 못했습니다. 계획 파일을 다시 생성해 주세요." }), 400);
  }
}
// @build:exports-start
export {
  csvCell, handleImportHistoryCsv, handleImportHistoryPage, handleRollbackCandidatePage,
  handleRollbackFinalCheckPage, handleRollbackFinalCheckPost,
};
// @build:exports-end
