// @build:imports-start
import { boundedRuntimeNumber, rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { appName } from "../public/site-config.js";
import { myBackupImportClientMain } from "../client/legacy-ui-runtime.js";
import {
  assertSettingsLeaseFresh, claimOperationLease, operationLeaseOwner, parseStrictSettingsObject,
  releaseOperationLease, safeError,
} from "../runtime/leases.js";
import { csvResponse, htmlResponse, jsonResponse, redirectResponse } from "../runtime/http.js";
import {
  makeMyImportPreviewToken, randomHex, sha256Hex, verifyMyImportPreviewToken,
} from "../auth/crypto-admin-session.js";
import {
  IMPORT_INCOME_REVERSED_WARNING_V229159, IMPORT_REFUND_WARNING_V229159, IMPORT_REJECTION_GUIDE,
  MY_IMPORT_WRITES_ENABLED_V22959, cleanImportedRowsForInsert, commitImportedTransactionRows,
  importRejection, importStorageTextIssue, parseFlexibleImportRecords,
} from "../import/flexible-import-parser.js";
import {
  attachSpenderNames, completeSpenderMembersV229154, fetchAdminRows, fetchAdminRowsRange,
  fetchHouseholdMembers, fetchPostgrestRows, isRowLimitExceededError, isRowsChangedDuringReadError,
  legacyMemberLabelCandidatesV229152, memberNameMap,
} from "../data/households-members-rows.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray, safeObject } from "../admin/backup-compare.js";
import { userHouseholdRoleLabel } from "../admin/ops-diagnostics-pages.js";
import { refundLinksEnabled } from "../domain/refund-links.js";
import { verifyUserSession } from "../auth/user-session.js";
import { fetchUserById } from "../data/users-household-create.js";
import {
  READABLE_CSV_COLUMNS, buildReadableTransactionsCsv, csvSafeText,
} from "../import/csv-duplicates.js";
import {
  cardImportClientMain, cardImportCss, renderCardImportSection,
} from "./card-import-guide.js";
import {
  importMappingClientMain, renderMyImportMappingEditor, renderMyImportSourceReselect,
} from "../client/lucian-d-import.js";
import {
  canManageMyHousehold, canWriteMyHousehold, getMySelectedHousehold, householdChoiceLabelV229118,
  householdIdWasRemembered, householdNotFoundResponse, myAccessStatusResponse,
} from "./access-control.js";
import { memberCanBeSpender } from "./transactions.js";
import { renderMyStartChoiceHtml } from "../auth/local-login-pages.js";
import { myNavCss, renderMySideNav } from "../web/login-page-side-nav.js";
import { formatMessage } from "../kakao/reply-texts.js";
import { isUncertainStorageWrite } from "../kakao/response-builders.js";
import { supabase } from "../data/supabase-client.js";
import { normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst, formatDate, nowKstDate, validMonth } from "../nlu/date-payment.js";
import {
  abTransactionRequestId, escapeHtml, numberWithCommas,
} from "../domain/transactions-core.js";
// @build:imports-end

// V22.9.78(V76 W-10): 백업 화면의 컬럼 안내는 실제 CSV 열 목록에서 만든다. 예전 안내에는 ‘지출자’가 빠져 있었다.
// 열 이름은 바꾸지 않고(가져오기 호환), 화면 용어와 다른 열만 괄호로 풀어 쓴다.
const BACKUP_CSV_COLUMN_HINTS = Object.freeze({ 구분: "수입·지출", 내용: "메모", 출처: "기록한 곳" });
function backupCsvColumnsNote() {
  return READABLE_CSV_COLUMNS.map((name) => (BACKUP_CSV_COLUMN_HINTS[name] ? `${name}(${BACKUP_CSV_COLUMN_HINTS[name]})` : name)).join(", ");
}

async function handleMyBackupPage(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const user = await fetchUserById(env, userId);
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const { households, selected, restricted, invalidRequested } = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
  if (restricted) return myAccessStatusResponse({ env, user, household: restricted, role: restricted.role, month });
  if (invalidRequested && households.length && !householdIdWasRemembered(request)) return householdNotFoundResponse({ env, user, requestedId: invalidRequested });
  if (!selected) return htmlResponse(renderMyStartChoiceHtml({ env, user, err: "no_household" }));
  const hh = `household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}`;
  const msg = url.searchParams.get("msg") || "";
  const err = url.searchParams.get("err") || "";
  const sample = ["날짜,구분,금액,분류,내용,결제수단", `${formatDate(nowKstDate())},지출,12000,식비,점심,국민카드`, `${formatDate(nowKstDate())},수입,2500000,급여,월급,통장`].join("\n");
  const opts = households.map((h) => `<option value="${escapeHtml(h.id)}" data-household-name="${escapeHtml(householdChoiceLabelV229118(h, households) || h.name || "가계부")}"${h.id === selected.id ? " selected" : ""}>${escapeHtml(householdChoiceLabelV229118(h, households) || h.name)} · ${escapeHtml(userHouseholdRoleLabel(h.role || "member"))}</option>`).join("");
  const canImport = canWriteMyHousehold(selected.role);
  const disabled = canImport ? "" : " disabled";
  // V22.9.85 R-4: 가져오기 메뉴(?mode=import)로 들어오면 공통 내비가 처음부터 가져오기를 켠다(html-postprocess legacyUiV5ActiveKey 가 읽는다).
  const navActiveMeta = url.searchParams.get("mode") === "import" ? '<meta name="ab-nav-active" content="import"/>' : "";
  // V22.9.118 U-9: ‘연도 없는 날짜의 기준’ 선택지는 390 폭에서 잘려 짧게 두고, 183일 규칙은 아래 설명 글로 옮겼다(동작·보내는 값은 그대로).
  return htmlResponse(`<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>${navActiveMeta}<title>${escapeHtml(appName(env))} · 백업/가져오기</title><style>${myNavCss()}*,*:before,*:after{box-sizing:border-box}body{margin:0;background:linear-gradient(180deg,#fff9d9,#f8fafc 48%,#eef2f7);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif;color:#101828;letter-spacing:-.025em}.wrap{max-width:1240px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e8edf4;border-radius:28px;padding:22px;margin:14px 0;box-shadow:0 18px 44px rgba(15,23,42,.075)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#2563eb));color:#fff}.hero p{color:#e5e7eb;line-height:1.6}.muted{color:#667085;line-height:1.6}.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.aliasGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}.alias{background:#f8fafc;border:1px solid #e5e7eb;border-radius:16px;padding:12px}.alias b{display:block}.alias span{display:block;color:#64748b;font-size:13px;line-height:1.5;margin-top:4px}input,select,textarea{width:100%;border:1px solid #cbd5e1;border-radius:14px;padding:11px;font:inherit;background:#fff;min-width:0}textarea{min-height:190px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}button,.btn{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:14px;background:#111827;color:#fff!important;padding:12px 14px;text-decoration:none;font-weight:1000;cursor:pointer}.secondary{background:#eef2f7!important;color:#111827!important;border:1px solid #d8dee8}.ok{background:#ecfdf5;color:#166534;border:1px solid #bbf7d0;border-radius:14px;padding:11px}.error,.warn{background:#fff7ed;color:#9a3412;border:1px solid #fed7aa;border-radius:14px;padding:11px;line-height:1.6}.fileStatus{background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;border-radius:14px;padding:10px;line-height:1.5}button:disabled,input:disabled,textarea:disabled{opacity:.55;cursor:not-allowed}@media(max-width:760px){.grid{grid-template-columns:1fr}.wrap{padding:12px}.hero,.card{border-radius:22px}}${cardImportCss()}</style></head><body><main class="wrap"><div class="appLayout">${renderMySideNav(selected, selected.role, month, "backup")}<div class="pageMain"><section class="hero"><h1>다른 가계부에서 안전하게 옮기기</h1><p>CSV·TSV·TXT·엑셀의 여러 시트를 받고, 제목 유사어와 자연어 행을 함께 분석합니다. 저장 전 미리보기에서 인식 결과와 중복 후보를 확인하고 필요한 행만 선택합니다.</p></section>${msg ? `<div class="ok">${formatMessage(msg)}</div>` : ""}${err ? `<div class="error">${formatMessage(err)}</div>` : ""}<section class="card"><form method="get" action="/my/backup"><select name="household_id">${opts}</select><input type="month" name="month" value="${escapeHtml(month)}" style="margin-top:8px"/><p><button type="submit">조회</button> <a class="btn secondary" href="/my?${hh}">내 가계부</a></p></form></section><section class="grid"><div class="card"><h2>백업 다운로드</h2><p class="muted">선택한 월의 기록을 읽기 쉬운 UTF-8 CSV로 받습니다. 입력한 원문 문장은 따로 담지 않아 완전 복원용 백업 형식은 아닙니다. 다시 가져오면 내용 칸의 글이 원문이 됩니다. 엑셀이 수식으로 읽지 않도록 =, +, -, @ 로 시작하는 칸 앞에 붙인 작은따옴표는 다시 가져올 때 자동으로 빼고, 원래 작은따옴표로 시작하는 글은 그대로 둡니다.</p><p><a class="btn" href="/my/backup.csv?${hh}">CSV 다운로드</a> <a class="btn" href="/my/backup.csv?${hh}&amp;range=all">전체 기간 CSV</a></p><p class="muted">컬럼: ${escapeHtml(backupCsvColumnsNote())}. 컬럼 이름은 예전 백업과 같아 가져오기에서 그대로 읽습니다. 가계부를 삭제하기 전에는 전체 기간 CSV를 받아 두세요.</p>${refundLinksEnabled(env) ? '<p class="muted" data-refund-csv-note>환불 연결은 CSV에 담기지 않아요. 복원하면 환불은 다시 ‘확인 대상’이 됩니다.</p>' : ""}</div><div class="card"><h2>파일·붙여넣기 가져오기</h2><p class="muted">첫 단계는 분석 미리보기이며 거래를 저장하지 않습니다. 미리보기에서 행을 선택하고 다시 확인해야 실제 저장됩니다.</p>${canImport ? "" : `<div class="warn"><b>조회 전용 권한</b><br/>현재 권한에서는 백업 다운로드만 가능하고 가져오기는 소유자·관리자·구성원만 할 수 있습니다.</div>`}<form id="myImportForm" method="post" action="/my/import" enctype="multipart/form-data"><input type="hidden" name="import_action" value="preview"/><input type="hidden" name="household_id" value="${escapeHtml(selected.id)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><p><input id="myImportFile" type="file" name="csv_file" accept=".csv,.tsv,.txt,.xls,.xlsx,text/csv,text/tab-separated-values,text/plain,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"${disabled}/></p><div id="myImportFileStatus" class="fileStatus">CSV·TSV·TXT는 서버에서 바로 읽습니다. XLS/XLSX는 이 브라우저에서 모든 시트를 텍스트 표로 변환합니다.</div><p><textarea id="myImportText" name="csv_text" placeholder="${escapeHtml(sample)}&#10;&#10;또는 자연어:&#10;어제 점심 12000원 국민카드&#10;7월 14일 월급 250만원"${disabled}></textarea></p><label class="muted">연도 없는 날짜의 기준<select name="date_basis_mode"${disabled}><option value="default"${month === currentMonthKst() ? " selected" : ""}>현재 기준일</option><option value="selected"${month !== currentMonthKst() ? " selected" : ""}>선택한 ${escapeHtml(month.slice(0,4))}년</option></select></label><p class="muted">현재 기준일: 연도 없는 날짜를 기준일의 해로 보되, 기준일보다 183일 넘게 뒤가 되면(예: 1월에 올리는 12월 날짜) 전년으로 봅니다. 선택한 ${escapeHtml(month.slice(0,4))}년: 미래 날짜도 그 해로 둡니다. 파일에 명시한 연도가 하나이면 그 연도를 우선합니다. 분석 결과에서 적용한 기준을 확인해 주세요.</p><label class="muted"><input type="checkbox" name="skip_duplicates" value="1" checked style="width:auto"${disabled}/> 같은 날짜·금액·내용은 중복 후보로 미리 제외</label><p><button id="myImportSubmit" type="submit"${disabled}>1. 분석 미리보기</button></p></form></div></section>${renderCardImportSection({ canImport })}<section class="card"><h2>자동 인식하는 제목 유사어</h2><div class="aliasGrid"><div class="alias"><b>날짜</b><span>날짜, 일자, 거래일, 사용일, 승인일, 결제일, date, datetime</span></div><div class="alias"><b>금액</b><span>금액, 거래금액, 승인금액, 결제금액, 지출·출금, 수입·입금, debit·credit</span></div><div class="alias"><b>내용</b><span>내용, 내역, 적요, 메모, 사용처, 가맹점, 상호, description, merchant</span></div><div class="alias"><b>분류</b><span>분류, 카테고리, 항목, 대·중·소분류, category, tag</span></div><div class="alias"><b>결제수단</b><span>결제수단, 카드, 계좌, 은행, 자산, payment, account</span></div><div class="alias"><b>지출자</b><span>지출자, 결제자, 사용자, 구성원, 담당자, payer, spender</span></div></div></section><section class="card"><h2>붙여넣기 예시</h2><textarea readonly>${escapeHtml(sample)}</textarea><p class="muted">날짜가 없는 자연어 행은 오늘 날짜로 보정하며 미리보기에 표시합니다. 제목이 있는 표에서 날짜가 없거나 형식이 잘못된 행은 임의 저장하지 않고 이유를 안내합니다.</p></section></div></div></main><script src="https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js"></script><script>(function(){var input=document.getElementById('myImportFile');var area=document.getElementById('myImportText');var status=document.getElementById('myImportFileStatus');var form=document.getElementById('myImportForm');var submit=document.getElementById('myImportSubmit');if(!input||!area||!form)return;function setStatus(text,bad){status.textContent=text;status.style.background=bad?'#fff7ed':'#eff6ff';status.style.borderColor=bad?'#fed7aa':'#bfdbfe';status.style.color=bad?'#9a3412':'#1e3a8a';}input.addEventListener('change',function(){var file=input.files&&input.files[0];if(!file)return;var name=String(file.name||'').toLowerCase();if(!/\.xlsx?$/.test(name)){setStatus('선택한 '+file.name+' 파일은 서버에서 제목 유사어와 자연어를 분석합니다.',false);return;}var reader=new FileReader();setStatus('엑셀의 모든 시트를 변환하고 있습니다…',false);reader.onload=function(event){try{if(!window.XLSX)throw new Error('엑셀 변환 라이브러리를 불러오지 못했습니다. 파일을 CSV로 저장하거나 표를 복사해 붙여넣어 주세요.');var workbook=XLSX.read(new Uint8Array(event.target.result),{type:'array',cellDates:false});var chunks=[];workbook.SheetNames.forEach(function(sheetName){var sheet=workbook.Sheets[sheetName];var tsv=XLSX.utils.sheet_to_csv(sheet,{FS:'\t',RS:'\n',rawNumbers:false});if(String(tsv||'').trim())chunks.push('# 시트: '+sheetName+'\n'+String(tsv).trim());});if(!chunks.length)throw new Error('값이 있는 시트를 찾지 못했습니다.');area.value=chunks.join('\n');input.value='';setStatus('엑셀 '+workbook.SheetNames.length+'개 시트를 변환했습니다. 아래 내용 확인 후 미리보기를 누르세요.',false);}catch(error){setStatus(error.message||String(error),true);}};reader.onerror=function(){setStatus('엑셀 파일을 읽지 못했습니다. CSV로 저장하거나 표를 복사해 붙여넣어 주세요.',true);};reader.readAsArrayBuffer(file);});form.addEventListener('submit',function(event){var file=input.files&&input.files[0];if(file&&/\.xlsx?$/.test(String(file.name||'').toLowerCase())){event.preventDefault();setStatus('엑셀 변환이 끝날 때까지 기다리거나 CSV로 저장해 주세요.',true);return;}if(submit&&!submit.disabled){submit.disabled=true;submit.setAttribute('aria-busy','true');submit.textContent='미리보기 분석 중…';}});})();</script><script id="cardImportRuntime">(${cardImportClientMain.toString()})({formId:"myImportForm",fileId:"myImportFile",textId:"myImportText"});</script></body></html>`);
}

async function handleMyBackupCsv(request, env, url) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const month = validMonth(url.searchParams.get("month")) || currentMonthKst();
  const user = await fetchUserById(env, userId);
  const { selected, restricted } = await getMySelectedHousehold(env, userId, url.searchParams.get("household_id") || "");
  if (restricted) return myAccessStatusResponse({ env, user, household: restricted, role: restricted.role, month });
  if (!selected) return redirectResponse("/my?err=no_household");
  let members = await fetchHouseholdMembers(env, selected.id);
  // V22.9.26: `range=all` 이면 전 기간을 내보낸다. 영구 삭제 전 백업이 한 달치뿐이면 나머지를 잃는다.
  const allRange = url.searchParams.get("range") === "all";
  // 한도를 넘으면 일부만 담긴 파일을 전체 백업처럼 내려보내지 않고 백업 화면에서 이유를 알린다(QA B05).
  // 전 기간 4만 건은 요청당 DB 호출 예산(50회) 안에서 끝까지 읽을 수 있는 크기다(V22.9.153: 읽기 앞뒤 바뀜 표식 2번을 더해 46회).
  // V22.9.131 (Codex 점검 2026-11-19 2번): 1,000건을 넘겨 읽는 사이 다른 구성원이 기록을 더하거나 지우면 같은 기록이 두 번 담기거나 한 건이 빠졌다.
  // stable 조회는 그런 일이 보이면 처음부터 다시 읽고, 끝내 맞지 않으면 파일을 만들지 않고 백업 화면에서 알린다(영구 삭제 전에 받는 파일이다).
  let rawRows;
  try {
    rawRows = allRange
      ? await fetchAdminRowsRange(env, { householdId: selected.id, start: "2000-01-01", end: "2100-01-01", type: "all", limit: 40000, stable: true })
      : await fetchAdminRows(env, { month, householdId: selected.id, type: "all", stable: true });
    // V22.9.154 재검토 #1: 명단(1,000줄에서 잘림) 밖의 지금 참여자가 ‘이전 구성원’ 으로 나가지 않게 기록에 나온 그런 사람의 참여 줄을 읽는다(잘렸을 때만 — 관리자 CSV 와 같은 함수).
    members = await completeSpenderMembersV229154(env, selected.id, rawRows, members);
  } catch (err) {
    if (isRowsChangedDuringReadError(err)) {
      rememberOpsEvent({ kind: "backup_rows_changed", severity: "warn", path: "/my/backup.csv", method: "GET", detail: `${allRange ? "all" : month}:${String(err.status || "")}` });
      return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}&err=backup_rows_changed`);
    }
    if (!isRowLimitExceededError(err)) throw err;
    // V22.9.153 (Codex 재검토 P2): 고른 범위와 넘은 한도에 맞게 알린다. 한 달 파일은 이 화면에서 더 나눌 수 없어 ‘월별 CSV로 나눠’ 라고 하지 않는다
    // (backup_too_large_month). 전체 기간은 4만 건 한도면 그 한도를 적고(backup_too_large_all), 요청의 DB 호출 몫 때문이면 예전 안내(backup_too_large)다.
    const code = !allRange ? "backup_too_large_month" : err.budget ? "backup_too_large" : "backup_too_large_all";
    return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}&err=${code}`);
  }
  const rows = attachSpenderNames(rawRows, members);
  const csv = buildReadableTransactionsCsv(rows);
  const file = `accountbook_${allRange ? "all" : month}_${String(selected.name || "backup").replace(/[^\w가-힣-]+/g, "_")}.csv`;
  return csvResponse(csv, file);
}

function decodeImportUploadBytes(bytes = new Uint8Array()) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) return "";
  const decode = (encoding, offset = 0) => {
    try { return new TextDecoder(encoding, { fatal: false }).decode(bytes.subarray(offset)); }
    catch (_) { return ""; }
  };
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decode("utf-16le", 2);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decode("utf-16be", 2);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return decode("utf-8", 3);
  const sampleLength = Math.min(bytes.length, 1024);
  let evenNul = 0, oddNul = 0;
  for (let i = 0; i < sampleLength; i++) {
    if (bytes[i] !== 0) continue;
    if (i % 2) oddNul += 1;
    else evenNul += 1;
  }
  if (oddNul > sampleLength * 0.12 && oddNul > evenNul * 2) return decode("utf-16le");
  if (evenNul > sampleLength * 0.12 && evenNul > oddNul * 2) return decode("utf-16be");
  const utf8 = decode("utf-8");
  const replacementCount = (utf8.match(/\ufffd/g) || []).length;
  if (replacementCount > Math.max(2, utf8.length * 0.002)) {
    const eucKr = decode("euc-kr");
    const eucReplacementCount = (eucKr.match(/\ufffd/g) || []).length;
    if (eucKr && eucReplacementCount < replacementCount) return eucKr;
  }
  return utf8;
}

async function readImportUploadText(file) {
  if (!file) return "";
  if (typeof file.arrayBuffer === "function") {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes[0] === 0x50 && bytes[1] === 0x4b || bytes[0] === 0xd0 && bytes[1] === 0xcf || bytes[0] === 0x89 && bytes[1] === 0x50 || bytes[0] === 0xff && bytes[1] === 0xd8 || bytes[0] === 0x25 && bytes[1] === 0x50) throw new Error("import_binary_file");
    const text = decodeImportUploadBytes(bytes);
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text) || (text.match(/\ufffd/g) || []).length > Math.max(2, text.length * 0.002)) throw new Error("import_file_decode_invalid");
    return text;
  }
  if (typeof file.text === "function") return String(await file.text() || "");
  return "";
}

// V22.9.79 감사 E-15: 이름이 같은 구성원(단톡방 ‘카카오사용자’ 여럿)이 둘 이상이면 백업 CSV 의 지출자 칸에는 ‘이름 1’·‘이름 2’처럼 겹치지 않게
// 붙인 이름이 적힌다(attachSpenderNames). 가져올 때 이 이름으로도 그 구성원을 찾는다 — 예전에는 닉네임으로만 찾아 이런 행이 모두
// 지출자 오류로 빠졌다. 닉네임 그대로는 예전처럼 둘 이상이면 어느 쪽인지 알 수 없어 거절한다(이름이 하나뿐이면 번호가 붙지 않아 같은 이름이다).
// V22.9.126 FC-22: 번호는 내보낸 때의 참여 순서로 붙어서, 그 뒤 누가 나가거나 들어오면 같은 번호가 다른 사람을 가리킨다. 번호를 붙인
// 이름의 열쇠를 numbered 에 따로 적어(지금 이름표는 labels) 그 이름으로만 찾은 행은 확인 후 저장하게 하고 미리보기에 지출자를 보인다.
function buildMyImportMemberLookup(members = []) {
  const lookup = new Map();
  const labels = memberNameMap(members);
  const numbered = new Set();
  const keyOf = (name) => normalizeText(name || "").toLowerCase().replace(/\s+/g, "");
  const add = (name, member) => {
    const key = keyOf(name);
    if (!key) return;
    if (!lookup.has(key)) lookup.set(key, []);
    if (!lookup.get(key).includes(member)) lookup.get(key).push(member);
  };
  // V22.9.126 FC-22: 번호를 붙였는지는 memberNameMap 이 그 사람 혼자일 때 주는 이름(번호 없는 이름)과 가계부 전체에서 주는 이름이 다른지로 본다.
  // 빈 닉네임 기본값이나 ‘민수 2’ 같은 이름을 따로 가정하지 않는다. V22.9.152: 예전에는 혼자일 때의 이름이 둘 이상 겹치는지로 셌는데, 번호가
  // ‘기본 이름이 같은 사람끼리의 참여 순서’ 로 바뀌어(이름을 정한 사람도 자리를 차지한다) 기본 이름이 하나만 남아도 ‘카카오사용자 2’ 처럼 번호가
  // 붙는다 — 그런 이름도 번호 붙은 이름으로 적어, 내보낸 뒤 사람이 나가 같은 번호가 다른 사람을 가리키는 행을 확인 후 저장하게 한다.
  // V22.9.152: 지금 이름표(내보낼 때 적는 이름, 사람마다 다르다)로 먼저 찾고, 닉네임은 그 열쇠가 누구의 이름표도 아닐 때만 더한다 — 새 번호 규칙에서는
  // 한 사람의 이름표(별명 ‘Bin’)가 다른 사람의 닉네임(별명 없는 ‘Bin’, 이름표는 ‘Bin 2’)과 같을 수 있어, 둘을 한 열쇠에 섞으면 내보낸 ‘Bin’ 행이
  // 어느 쪽인지 알 수 없는 행이 됐다. 그런 이름표(다른 사람의 닉네임과도 같은 이름)로 찾은 행은 sharedNickname 에 적어 확인 후 저장하게 한다 — 그 다른
  // 사람이 혼자 ‘Bin’ 이던 때 내보낸 백업이면 그 사람의 행일 수 있다(예전에는 이런 이름을 거절했다).
  const baseOf = (member) => memberNameMap([member])[String(member?.user_id || "").trim()] || "";
  for (const member of safeArray(members)) {
    add(labels[member.user_id], member);
    if (labels[member.user_id] && keyOf(labels[member.user_id]) !== keyOf(baseOf(member))) numbered.add(keyOf(labels[member.user_id]));
  }
  const labelKeys = new Set(lookup.keys());
  const sharedNickname = new Set();
  for (const member of safeArray(members)) {
    const key = keyOf(member.nickname);
    if (!labelKeys.has(key)) add(member.nickname, member);
    else if (key && !(lookup.get(key) || []).includes(member)) sharedNickname.add(key);
    // V22.9.152 검토: 별명을 정한 사람의 원래 이름(base_nickname)이 다른 사람의 이름표와 같아도 확인 후 저장이다 — 그 사람이 별명을 정하기 전에
    // 내보낸 백업이면 그 이름은 그 사람의 행이다(nickname 에는 별명이 덮여 있어 예전에는 보지 못했다).
    const baseKey = typeof member.base_nickname === "string" ? keyOf(member.base_nickname) : "";
    if (baseKey && baseKey !== key && labelKeys.has(baseKey) && !(lookup.get(baseKey) || []).includes(member)) sharedNickname.add(baseKey);
  }
  // V22.9.152 검토: 이 판 전 규칙의 이름표(legacyMemberLabelsV229151, 별명 그대로·보이는 이름끼리 번호) — 그 판들이 내보낸 백업의 지출자 칸이
  // 지금 규칙으로는 다른 사람을 가리키면 그 행의 지출자를 정하지 않는다(prepareMyImportEntry).
  // V22.9.152 재검토: 같은 시각에 들어온 사람끼리는 그 판들의 순서를 알 수 없어 그 번호마다 후보를 모두 둔다(legacyMemberLabelCandidatesV229152).
  const legacy = new Map();
  for (const [label, ids] of legacyMemberLabelCandidatesV229152(members)) {
    const key = keyOf(label);
    if (!key) continue;
    for (const id of ids) {
      const member = safeArray(members).find((item) => String(item?.user_id || "").trim() === id);
      if (!member) continue;
      if (!legacy.has(key)) legacy.set(key, []);
      if (!legacy.get(key).includes(member)) legacy.get(key).push(member);
    }
  }
  lookup.sharedNickname = sharedNickname;
  lookup.numbered = numbered;
  lookup.labels = labels;
  lookup.legacy = legacy;
  // 파일이 어느 규칙으로 적혔는지 가릴 때 쓰는 지금 이름표 열쇠(닉네임은 넣지 않는다 — myImportSpenderRuleV229152).
  lookup.currentLabelKeys = new Set(Object.values(labels).map(keyOf).filter(Boolean));
  lookup.rule = "";
  return lookup;
}

// V22.9.152 재검토: 백업 파일의 지출자 칸이 어느 이름 규칙으로 적혔는지 — 지금 규칙에만 있는 이름표(앞사람이 이름을 정한 방의 ‘카카오사용자 3’ 처럼)가
// 있으면 지금 규칙(이 판 뒤에 내보낸 파일), 이 판 전 규칙에만 있는 이름표가 있으면 예전 규칙이다. 둘 다 있거나(내보낸 뒤 참여자가 바뀜) 둘 다 없으면
// 알 수 없어 행마다 정한다(prepareMyImportEntry). 이 판 뒤에 내보낸 파일을 그대로 다시 가져와도 지출자가 빠지지 않게 한다.
function myImportSpenderRuleV229152(entries = [], lookup = new Map()) {
  let current = false;
  let legacy = false;
  for (const entry of safeArray(entries)) {
    const key = normalizeText(entry?.row?._import_spender || "").toLowerCase().replace(/\s+/g, "");
    // V22.9.153: ‘이전 구성원’·‘미지정’·‘…(나간 구성원)’ 은 사람을 가리키지 않으므로(prepareMyImportEntry) 파일의 이름 규칙을 가리는 데도 쓰지 않는다 —
    // 그 말이 우연히 한쪽 규칙의 누군가의 이름표와 같아도 다른 행의 지출자를 그 규칙으로 정하게 하지 않는다.
    if (!key || BACKUP_SPENDER_PLACEHOLDER.test(String(entry?.row?._import_spender || "").trim())) continue;
    const inCurrent = !!lookup.currentLabelKeys?.has(key);
    const inLegacy = !!lookup.legacy?.has(key);
    if (inCurrent && !inLegacy) current = true;
    if (inLegacy && !inCurrent) legacy = true;
  }
  return current === legacy ? "" : current ? "current" : "legacy";
}

// V22.9.79 감사 E-15: 백업 CSV 의 지출자 칸에는 지금 참여자가 아닌 사람이 "이전 구성원"(나간 사람)·"미지정"(지출자 없음)으로 적힌다.
// 이 말은 지출자를 지정한 것이 아니므로(참여자 이름과 같지 않을 때만) 행을 버리지 않고 가져오는 사람 이름으로 두되 확인 후 저장하게 한다.
// V22.9.153: 참여자 이름과 같아도 같다 — 그 참여자로 찾지 않는다(prepareMyImportEntry).
const BACKUP_SPENDER_PLACEHOLDER = /^(?:미지정|이전 구성원(?: ?\d+)?|.{1,40}\(나간 구성원\))$/;

// V22.9.126 FC-22: 같은 원본에서 앞서 저장한 행(같은 고정 ID·출처 열쇠)은 ‘중복 건너뛰기’ 설정과 상관없이 다시 저장하지 않는다.
// 예전에는 이 행에도 ‘중복 건너뛰기가 켜져 있어…’ 안내가 붙어, 옵션을 끈 채 다음 묶음을 분석해도 켜져 있다고 말했다.
const MY_IMPORT_ALREADY_SAVED_SUGGESTION = "이 원본에서 앞서 저장한 행이라 다시 저장하지 않았습니다. 중복 건너뛰기 설정과 상관없이 같은 행은 한 번만 저장합니다.";
// V22.9.153 (Codex 재검토 P2): 지출자를 알 수 없는 백업 행이 기록ID 와 날짜·구분·금액·내용까지 이 가계부에 남아 있는 기록과 같을 때(createImportDuplicateMatcher 의 consumeRecord).
const MY_IMPORT_SAME_RECORD_SUGGESTION_V229153 = "이 가계부에 남아 있는 같은 기록(기록ID·날짜·구분·금액·내용이 같음)이라 다시 저장하지 않았습니다. 의도한 중복이면 중복 건너뛰기를 끄고 다시 가져오세요.";
// V22.9.169 I-1: 지출자를 아는 백업 행이 기록ID 로 이 가계부에 남은 바로 그 기록일 때(날짜·구분·금액이 같음 — 내용·분류·결제수단은 백업한 뒤 고쳤을 수 있다).
// 기록ID 로 찾은 기록이 내용으로도 같으면(consume 이 맞췄을 기록) 예전처럼 이 안내를 붙이지 않는다(sameContent).
const MY_IMPORT_SAME_ID_SUGGESTION_V229169 = "이 가계부에 같은 기록ID의 기록(날짜·구분·금액이 같음)이 남아 있어 다시 저장하지 않았습니다. 백업한 뒤 그 기록의 내용·분류·결제수단·지출자를 고쳤어도 같은 기록으로 봅니다. 의도한 중복이면 중복 건너뛰기를 끄고 다시 가져오세요.";
const MY_IMPORT_RECORD_ID_V229153 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// V22.9.164 W11(AGY 검토 C B3-3·N-3): 백업 행의 지출자 자격은 웹 저장과 같은 규칙이다. 소유자·관리자는 웹에서 대기·차단이 아닌 참여자 누구든(조회 전용 포함 —
// memberCanBeSpender) 지출자로 기록할 수 있는데, 가져오기만 기록 권한(canWriteMyHousehold)을 따져 조회 전용 참여자의 지출이 든 백업을 소유자가 되살려도
// ‘지출자 권한 확인 필요’ 로 거절했다(같은 앱이 내보낸 파일을 같은 가계부에 다시 넣지 못함). 소유자·관리자가 아니면 예전처럼 자기 기록만이다
// (가져오는 분은 위에서 기록 권한을 확인했다).
function myImportSpenderAllowedV229164(member = {}, selected = {}, userId = "") {
  return canManageMyHousehold(selected.role) ? memberCanBeSpender(member) : canWriteMyHousehold(member?.role) && String(member?.user_id || "") === String(userId || "");
}

function prepareMyImportEntry(entry = {}, userId = "", selected = {}, memberLookup = new Map(), jti = "") {
  const internal = safeObject(entry.row);
  let spender = String(internal._import_spender || "").trim();
  const warnings = [...safeArray(entry.warnings), ...safeArray(internal._import_warnings)];
  let needsConfirmation = internal._import_needs_confirmation === true;
  const row = { ...internal, user_id: userId, source: "my_import" };
  delete row._import_spender;
  delete row._import_warnings;
  delete row._import_needs_confirmation;
  let errorCode = "";
  // V22.9.153 (Codex 처음 검토 P1): 지출자 칸이 자리 말(‘이전 구성원’·‘미지정’·‘…(나간 구성원)’)인 행 — 중복 판정이 이 행을 누구의 기록과도 맞추지 않게 표시한다.
  let placeholderRow = false;
  if (spender) {
    const key = normalizeText(spender).toLowerCase().replace(/\s+/g, "");
    const matches = memberLookup.get(key) || [];
    // V22.9.153 (점검 2026-12-02 5번): ‘이전 구성원’·‘미지정’·‘…(나간 구성원)’ 은 지출자를 가리키는 이름이 아니라 내보낼 때 참여자가 아니던 분(나간 분·
    // 지출자 없음)을 뜻하는 말이다. 예전에는 지금 참여자 가운데 그 말과 이름이 같은 분이 있으면(닉네임 ‘이전 구성원’) 나간 분의 8,500원 지출이 경고 없이,
    // 체크된 채 그분 앞으로 저장됐다. 이런 말은 이름이 같은 분이 있어도 그분으로 찾지 않는다 — 예전 판 이름표(legacy)로도 찾지 않고, 이름이 같은 분이
    // 없을 때처럼 가져오는 분 이름으로 두되 확인 후 저장하게 한다(처음에 체크되지 않는다). 이름이 같은 분이 있으면 그분을 이름으로 알린다.
    const placeholder = BACKUP_SPENDER_PLACEHOLDER.test(spender);
    // V22.9.152 검토: 이 판 전 규칙의 이름표로는 다른 사람(또는 여럿)을 가리키는 이름이면 지출자를 정하지 않는다. 언제 내보낸 백업인지 알 수 없어
    // 지금 규칙으로 고르면 다른 분의 기록이 될 수 있다 — 앞사람이 이름을 정한 가계부에서 이 판 전에 내보낸 ‘카카오사용자 2’ 는 지금 규칙의 셋째 사람이고,
    // 지금 규칙의 ‘카카오사용자 2’ 는 둘째 사람이다. 행은 지출자 확인 필요로 빼고, 지출자 칸을 지금 이름으로 고쳐 다시 분석하게 한다.
    // 두 규칙이 같은 사람(들)을 가리키면 백업한 때와 다를 것이 없으니 보통 길로 간다 — 한 사람이면 그 사람, 대소문자만 다른 ‘Mina’·‘mina’ 처럼
    // 여럿이면 예전처럼 지출자 오류다(그때는 ‘확인 필요’ 가 아니다).
    // V22.9.152 재검토: 파일이 어느 규칙으로 적혔는지 알면(memberLookup.rule — myImportSpenderRuleV229152) 그 규칙으로 찾는다. 지금 규칙이면 보통 길이다 —
    // 이 판 뒤에 내보낸 백업을 그대로 다시 가져와도 지출자가 빠지지 않는다. 알 수 없으면 한쪽 규칙에만 한 사람이 있을 때 그 사람으로 찾되 확인 후
    // 저장하게 하고, 다른 후보를 이름으로 알린다(확인할 행은 미리보기에서 체크되어 있지 않다). 한 사람으로 정할 수 없을 때만 지출자를 정하지 않는다.
    const legacyMatches = memberLookup.legacy?.get(key) || [];
    const people = (list) => [...new Map(list.map((member) => [String(member?.user_id || ""), member])).values()];
    const matchedIds = (list) => people(list).map((member) => String(member?.user_id || "")).sort().join("|");
    const rule = memberLookup.rule || "";
    const nameOf = (member) => `‘${String(memberLookup.labels?.[member.user_id] || member.nickname || "구성원").slice(0, 40)}’`;
    let picked = null;
    let pickedNote = "";
    if (!placeholder && rule !== "current" && legacyMatches.length && matchedIds(legacyMatches) !== matchedIds(matches)) {
      const now = people(matches);
      const before = people(legacyMatches);
      const shown = spender.slice(0, 40);
      if (rule === "legacy" ? before.length === 1 : (!now.length && before.length === 1)) {
        picked = before[0];
        pickedNote = `지출자 ‘${shown}’은 이름 번호가 바뀐 업데이트 전의 이름이라 지금 ${nameOf(picked)} 님으로 찾았습니다. 확인 후 저장하세요.`;
      } else if (!rule && now.length === 1) {
        picked = now[0];
        const others = before.filter((member) => String(member.user_id) !== String(picked.user_id));
        pickedNote = `지출자 ‘${shown}’은 지금 ${nameOf(picked)} 님의 이름입니다. 이름 번호가 바뀐 업데이트 전에 내려받은 백업이면 ${others.map(nameOf).join("·")} 님의 기록일 수 있으니 확인 후 저장하세요.`;
      } else {
        errorCode = "ambiguous_spender";
        warnings.push(`지출자 ‘${shown}’이 누구인지 한 분으로 정할 수 없어 저장하지 않았습니다(${people([...now, ...before]).map(nameOf).join("·")} 가운데 한 분). 지출자 칸을 그분의 지금 이름으로 고친 뒤 다시 분석해 주세요.`);
      }
    }
    if (errorCode) {
      // 위에서 한 사람으로 정하지 못했다.
    } else if (picked) {
      if (!myImportSpenderAllowedV229164(picked, selected, userId)) {
        errorCode = "invalid_spender";
        warnings.push("명시한 지출자를 현재 권한으로 저장할 수 없습니다. 지출자와 참여 권한을 확인한 뒤 다시 분석해 주세요.");
      } else {
        row.user_id = picked.user_id;
        warnings.push(pickedNote);
        needsConfirmation = true;
      }
    } else if (placeholder) {
      // V22.9.153: 이름이 같은 분(이 판 전 규칙의 이름표 포함)이 있으면 그분 앞으로 정하지 않았다는 것을 그분 이름과 함께 알린다.
      // V22.9.153 (Codex 처음 검토 P3): 가져오는 분 자신도 이름이 같으면 그렇게 적는다 — 예전에는 자신을 빼고 세어, 닉네임이 ‘미지정’ 인 분이 자기 파일을
      // 가져와도 ‘지금 참여자와 이어지지 않아’ 라고 했다(이름은 같지만 파일만으로는 누구의 기록인지 알 수 없는 경우다).
      const sameName = people([...matches, ...legacyMatches]);
      const self = sameName.some((member) => String(member?.user_id || "") === String(userId));
      const namesakes = sameName.filter((member) => String(member?.user_id || "") !== String(userId));
      const shown = spender.slice(0, 40);
      warnings.push(namesakes.length
        ? `지출자가 ‘${shown}’이라 누구의 기록인지 알 수 없어 가져오는 분 이름으로 저장합니다. ${self ? "가져오는 분과 " : ""}${namesakes.map(nameOf).join("·")} 님의 이름(업데이트 전 이름 포함)과 같지만, 백업 파일의 이 말은 내보낼 때 참여자가 아니던 분(나간 분·지출자 없음)을 뜻하기도 해 ${self ? `${namesakes.map(nameOf).join("·")} 님` : "그분"} 앞으로 정하지 않았습니다. 확인 후 저장하세요.`
        : self
          ? `지출자가 ‘${shown}’이라 누구의 기록인지 알 수 없어 가져오는 분 이름으로 저장합니다. 가져오는 분의 이름(업데이트 전 이름 포함)과 같지만, 백업 파일의 이 말은 내보낼 때 참여자가 아니던 분(나간 분·지출자 없음)을 뜻하기도 해 파일만으로는 가져오는 분의 기록인지 알 수 없습니다. 확인 후 저장하세요.`
          : `지출자가 ‘${shown}’이라 지금 참여자와 이어지지 않아 가져오는 분 이름으로 저장합니다. 확인 후 저장하세요.`);
      needsConfirmation = true;
      placeholderRow = true;
      spender = "";
    } else if (matches.length !== 1 || !myImportSpenderAllowedV229164(matches[0], selected, userId)) {
      errorCode = "invalid_spender";
      warnings.push("명시한 지출자를 현재 권한으로 저장할 수 없습니다. 지출자와 참여 권한을 확인한 뒤 다시 분석해 주세요.");
    } else {
      row.user_id = matches[0].user_id;
      if (memberLookup.numbered?.has(key)) {
        warnings.push(`지출자 ‘${spender.slice(0, 40)}’은 같은 이름이 여럿이라 붙인 번호로 찾았습니다. 백업한 뒤 참여자가 바뀌었으면 다른 분에게 붙을 수 있으니 지출자 칸을 확인한 뒤 저장하세요.`);
        needsConfirmation = true;
      } else if (memberLookup.sharedNickname?.has(key)) {
        // V22.9.152: 지금 이 이름으로 보이는 분으로 찾되, 다른 참여자의 원래 이름과도 같아 확인 후 저장하게 한다(위 sharedNickname).
        warnings.push(`지출자 ‘${spender.slice(0, 40)}’은 다른 참여자의 원래 이름과도 같아 지금 이 이름으로 보이는 분으로 찾았습니다. 백업한 뒤 이름을 바꾼 분이 있으면 다른 분에게 붙을 수 있으니 지출자 칸을 확인한 뒤 저장하세요.`);
        needsConfirmation = true;
      }
    }
  }
  if (jti) row.source_user_key = `import_v2264:${String(jti).slice(0, 48)}:${Number(entry.row_number || 0)}`;
  return {
    row_number: Number(entry.row_number || 0),
    source_location: entry.source_location,
    spender_explicit: !!spender && !errorCode,
    ...(placeholderRow ? { spender_placeholder: true } : {}),
    // V22.9.153 (Codex 재검토 P2): 지출자를 알 수 없는 앱 백업 행의 기록ID(기록 번호 꼴일 때만) — 같은 가계부에 남은 바로 그 기록이면 중복으로 뺀다.
    // V22.9.169 I-1: 지출자를 아는 행도 넘긴다(그 기록을 백업한 뒤 고쳤어도 같은 기록으로 뺀다 — createImportDuplicateMatcher 의 consumeRecord).
    ...(MY_IMPORT_RECORD_ID_V229153.test(String(entry.backup_record_id || "")) ? { backup_record_id: String(entry.backup_record_id).toLowerCase() } : {}),
    error_code: errorCode,
    raw: String(entry.raw || "").slice(0, 500),
    warnings: [...new Set(warnings.map((item) => String(item || "").trim()).filter(Boolean))],
    needs_confirmation: needsConfirmation,
    // V22.9.126 FC-22: 미리보기 표의 지출자 칸(저장될 지출자의 지금 이름표). 커밋 화면도 토큰만으로 다시 그리므로 여기 적어 둔다.
    ...(memberLookup.labels ? { spender_name: String(memberLookup.labels[row.user_id] || "").slice(0, 60) } : {}),
    row,
  };
}

async function myImportDeterministicTransactionId(jti = "", rowNumber = 0) {
  const hex = await sha256Hex(`my_import_v2264|${String(jti)}|${Number(rowNumber || 0)}`);
  const chars = hex.slice(0, 32).split("");
  chars[12] = "4";
  chars[16] = ["8", "9", "a", "b"][parseInt(chars[16] || "0", 16) % 4];
  const value = chars.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20, 32)}`;
}

async function findMyImportIdempotencyDuplicate(env, row = {}) {
  const householdId = String(row.household_id || "").trim();
  const sourceKey = String(row.source_user_key || "").trim();
  const transactionId = String(row.id || "").trim();
  if (!householdId || (!sourceKey && !transactionId)) return null;
  try {
    const params = new URLSearchParams();
    params.set("select", "id,household_id,source_user_key");
    params.set("household_id", `eq.${householdId}`);
    if (transactionId) params.set("id", `eq.${transactionId}`);
    else params.set("source_user_key", `eq.${sourceKey}`);
    params.set("limit", "1");
    const rows = await supabase(env, `/rest/v1/transactions?${params.toString()}`, { method: "GET" }) || [];
    return rows[0] || null;
  } catch (err) {
    rememberOpsEvent({ kind: "my_import_idempotency_check_failed", severity: "warn", path: "/my/import", method: "POST", detail: safeError(err) });
    return null;
  }
}

async function importDuplicateCandidates(env, householdId, rows = []) {
  if (!rows.length) return [];
  const amounts = [...new Set(rows.map(row => Math.round(Number(row.amount || 0))))];
  const dates = rows.map(row => row.transaction_date).filter(Boolean).sort();
  const found = [];
  const seenIds = new Set();
  let queries = 0;
  const checkBudget = () => {
    if (++queries > 32 || env.__AB_DB_BUDGET && env.__AB_DB_BUDGET.used >= env.__AB_DB_BUDGET.limit - 6) throw new Error("import_duplicate_query_limit");
  };
  for (let i = 0; i < amounts.length; i += 500) {
    const params = new URLSearchParams({household_id:`eq.${householdId}`, amount:`in.(${amounts.slice(i,i+500).join(",")})`, select:"id,household_id,user_id,transaction_date,type,amount,category,memo,payment_method,raw_text,source,source_user_key", order:"id.asc", limit:"1000"});
    params.append("transaction_date", `gte.${dates[0]}`); params.append("transaction_date", `lte.${dates.at(-1)}`);
    checkBudget();
    const countResponse = await supabase(env, `/rest/v1/transactions?${params}`, { method: "HEAD", headers: { Prefer: "count=exact" }, rawHeadResponse: true });
    const countMatch = String(countResponse.headers.get("content-range") || "").match(/\/(\d+)$/);
    if (!countResponse.ok || !countMatch) throw new Error("import_duplicate_count_unknown");
    const total = Number(countMatch[1]);
    if (found.length + total > 40000) throw new Error("import_duplicate_candidate_limit");
    for (let offset = 0; offset < total;) {
      checkBudget(); params.set("offset", String(offset));
      const page = await supabase(env, `/rest/v1/transactions?${params}`, {method:"GET"});
      if (!Array.isArray(page) || !page.length || offset + page.length > total) throw new Error("import_duplicate_source_incomplete");
      for (const row of page) {
        if (!row.id || seenIds.has(String(row.id))) throw new Error("import_duplicate_source_changed");
        seenIds.add(String(row.id));
      }
      found.push(...page);
      offset += page.length;
    }
  }
  return found;
}

function createImportDuplicateMatcher(candidates = [], reservedIds = []) {
  const used = new Set(reservedIds.map(String)), groups = new Map(), nearUsed = new Set();
  const normal = row => ({ raw: normalizeText(row.raw_text || ""), basic: JSON.stringify([normalizeText(row.category || ""), normalizeText(row.memo || ""), normalizeText(row.payment_method || "")]) });
  const key = row => JSON.stringify([row.household_id, row.transaction_date, row.type, Number(row.amount)]);
  // V22.9.79 감사 E-1: 후보 행의 내용 정규화는 같은 날짜·구분·금액인 행과 견줄 때 처음 한 번만 한다. 예전에는 후보 전체(최대 4만 건,
  // 건당 정규화 4번)를 미리 정규화해, 기존 기록이 1만 건인 가계부에서 120행 미리보기가 약 100ms 더 걸렸다. 견줘 보는 규칙은 그대로다.
  for (const row of candidates) {
    const groupKey = key(row); if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push({ row, normal: null });
  }
  const groupIds = new Map();
  const byId = (row, id) => {
    const groupKey = key(row);
    let index = groupIds.get(groupKey);
    if (!index) {
      index = new Map();
      for (const entry of groups.get(groupKey) || []) { const own = String(entry.row.id || "").toLowerCase(); if (own && !index.has(own)) index.set(own, entry); }
      groupIds.set(groupKey, index);
    }
    return index.get(id) || null;
  };
  const nearText = text => String(text || "").normalize("NFKC").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  // V22.9.169 I-1(Codex 재검토 P2): 비슷한 기록 찾기는 묶음마다 내용별 색인을 처음 찾을 때 한 번 만든다(예전에는 행마다 묶음 전체를 견줘, 같은 날짜·금액의 기록
  // 2,000건과 행 2,000개면 800만 번이었다). 이미 차지된 후보(used·nearUsed — 늘기만 한다)는 찾다가 색인에서 뺀다.
  const groupNear = new Map();
  const nearIndex = (row) => {
    const groupKey = key(row);
    let index = groupNear.get(groupKey);
    if (!index) {
      index = new Map();
      for (const entry of groups.get(groupKey) || []) {
        const near = entry.near || (entry.near = [nearText(entry.row.memo), nearText(csvSafeText(entry.row.memo || ""))]);
        for (const text of new Set(near)) { if (!text) continue; if (!index.has(text)) index.set(text, []); index.get(text).push(entry); }
      }
      groupNear.set(groupKey, index);
    }
    return index;
  };
  const find = (row, explicitSpender, anyUsed = false) => {
    const value = normal(row);
    return (groups.get(key(row)) || []).find(item => {
      if (!anyUsed && used.has(String(item.row.id)) || explicitSpender && String(item.row.user_id) !== String(row.user_id)) return false;
      const known = item.normal || (item.normal = normal(item.row));
      return value.raw && value.raw === known.raw || value.basic === known.basic;
    });
  };
  return { consume(row, explicitSpender = false) {
    const other = find(row, explicitSpender);
    if (!other) return null;
    used.add(String(other.row.id)); return other.row;
  },
  // V22.9.153 (Codex 처음 검토 P1): 맞는 기록을 차지하지 않고 보기만 한다 — 지출자를 알 수 없는 행(자리 말)은 중복으로 빼지 않고 ‘같은 기록이 있다’ 고만 알린다.
  // V22.9.153 (Codex 재검토 P2): 이미 다른 행이 중복으로 차지한 기록도 본다 — 예전에는 같은 8,500원의 정상 지출자 행이 파일에서 앞에 있으면 그 행이 기록을
  // 차지해 ‘미지정’ 행의 경고가 사라졌다(행 순서만 바꿔도 경고가 달랐다). 차지(used)는 자동으로 빼는 판정(consume)에만 쓴다.
  peek(row) {
    const other = find(row, false, true);
    return other ? other.row : null;
  },
  // V22.9.153 (Codex 재검토 P2): 앱 백업의 기록ID 가 이 가계부에 남아 있는 기록의 번호이고 날짜·구분·금액·내용이 같으면 바로 그 기록이다 — 지출자를 알 수
  // 없는 행이어도 이미 있는 기록으로 뺀다. 번호는 같은 가계부·날짜·구분·금액의 후보 묶음(groups)에서만 찾는다 — 다른 가계부의 번호(후보에 없음)나 값이
  // 다르면 null(예전 그대로 후보)이다. 후보 전체로 번호 표를 따로 만들지 않는다(후보 4만 건이면 그것만 수 ms). 같은 기록을 가리키는 행이 둘이면 둘 다 뺀다.
  // 내용은 내보낼 때 칸 머리에 붙인 작은따옴표(csvSafeText — 수식으로 읽히지 않게)가 남은 꼴도 같은 내용으로 본다.
  // V22.9.169 I-1(12-13 Codex 정밀 검토 R03): 지출자를 아는 행(options.knownSpender)도 기록ID 로 맞춘다. 그 번호의 기록이 같은 날짜·구분·금액 묶음에 있으면 백업한 뒤
  // 내용·분류·결제수단을 고쳤어도 바로 그 기록이다 — 예전에는 내용 비교(consume)만 해 고친 기록이 옛 값으로 한 번 더 저장됐다. 자리 말 행은 예전 그대로다.
  // V22.9.169 I-1(Codex 처음 검토 P1): 부르는 쪽(미리보기·저장)이 모든 행의 기록ID 를 내용 비교보다 먼저 맞추므로, 이미 다른 행이 같은 번호로 맞춘 기록도 다시
  // 맞춘다 — 같은 번호의 행이 둘이면 둘 다 그 기록이다(예전에는 지출자를 적은 행이 뒤에 있으면 새 거래로 기본 선택됐다). 번호 표는 묶음마다 처음 찾을 때 한 번 만든다
  // (예전에는 행마다 묶음 전체를 훑었다 — 같은 날짜·금액의 기록 2,000건이면 200만 번).
  consumeRecord(row, recordId = "", options = {}) {
    const id = String(recordId || "").toLowerCase();
    const knownSpender = options.knownSpender === true;
    const item = id ? byId(row, id) : null;
    if (!item) return null;
    const content = normalizeText(row.memo || row.raw_text || "");
    if (!knownSpender && ![item.row.memo || item.row.raw_text || "", csvSafeText(item.row.memo || item.row.raw_text || "")].some(text => normalizeText(text) === content)) return null;
    used.add(String(item.row.id)); return item.row;
  },
  // V22.9.169 I-1(12-13 Codex 정밀 검토 R03 — 운영 기록에서도 같은 꼴을 확인함): 날짜·구분·금액·내용이 같고 결제수단이나 분류만 다른 기록 — 같은 거래를 다른 열 연결로 두 번
  // 가져오면 이렇게 남는다(예전에는 원문이 같거나 분류·내용·결제수단이 모두 같을 때만 중복으로 봐 그대로 두 번 저장됐다). 중복으로 빼지 않고 알리기만
  // 한다 — 부르는 쪽(미리보기)이 그 행을 처음에 고르지 않은 채로 둔다. 내용이 빈 행은 보지 않는다. 지출자 규칙은 consume 과 같다(지출자를 적은 행은 그 사람의 기록만).
  // 다른 행이 중복으로 차지한 기록(used)은 보지 않고, 한 기록은 한 행에만 알린다(nearUsed — 파일에 같은 행이 둘이고 가계부에 하나면 하나만 알린다).
  // V22.9.169 I-1: 기록ID 로 찾은 기록이 내용으로도 같은지(consume 의 비교와 같다 — 지출자를 적은 행은 지출자도) — 같으면 예전처럼 따로 안내하지 않는다.
  sameContent(row, record, explicitSpender = false) {
    if (explicitSpender && String(record?.user_id) !== String(row?.user_id)) return false;
    const value = normal(row), known = normal(record || {});
    return !!(value.raw && value.raw === known.raw || value.basic === known.basic);
  },
  // V22.9.169 I-1(Codex 처음 검토 P2): 이 비교의 내용은 적은 글 그대로 본다(nearText — 머리의 ‘@이름’ 을 지우는 normalizeText 를 쓰지 않는다. 예전에는
  // ‘@강남점 커피’ 와 ‘@인천점 커피’ 가 같은 내용으로 보였다). 내보낼 때 붙인 머리 작은따옴표(csvSafeText)가 남은 꼴은 consumeRecord 처럼 같은 내용이다.
  // 후보의 비교 값은 처음 견줄 때 한 번만 만든다(예전에는 견줄 때마다 정규화했다).
  consumeNear(row, explicitSpender = false) {
    const memo = nearText(row.memo);
    if (!memo) return null;
    const list = nearIndex(row).get(memo) || [];
    let item = null;
    for (let at = 0; at < list.length; at += 1) {
      const entry = list[at], id = String(entry.row.id);
      if (used.has(id) || nearUsed.has(id)) { list.splice(at, 1); at -= 1; continue; }
      if (explicitSpender && String(entry.row.user_id) !== String(row.user_id)) continue;
      item = entry; break;
    }
    if (!item) return null;
    nearUsed.add(String(item.row.id)); return item.row;
  } };
}

// V22.9.153 (Codex 처음 검토 P1): 지출자를 알 수 없는 행과 날짜·구분·금액·내용이 같은 기록이 가계부에 이미 있을 때 그 행에 붙이는 안내(그 기록의 지출자도 적는다).
function myImportRecordOwnerLabelV229169(similar = {}, userId = "", memberLookup = new Map()) {
  const owner = String(similar?.user_id || "");
  return !owner ? "지출자가 없는 기록"
    : owner === String(userId) ? "가져오는 분의 기록"
      : memberLookup.labels?.[owner] ? `‘${String(memberLookup.labels[owner]).slice(0, 40)}’ 님의 기록` : "지금 참여자가 아닌 분의 기록";
}

// V22.9.169 I-1(12-13 Codex 정밀 검토 R03): 날짜·구분·금액·내용이 같고 결제수단이나 분류만 다른 기록이 가계부에 있을 때 그 행에 붙이는 안내(consumeNear).
// 무엇이 다른지와 그 기록의 지출자를 적는다. 이 행은 처음에 고르지 않은 채로 둔다(handleMyImport 미리보기).
function myImportNearDuplicateNoteV229169(similar = {}, row = {}, userId = "", memberLookup = new Map()) {
  const differs = [];
  if (normalizeText(similar?.payment_method || "") !== normalizeText(row?.payment_method || "")) differs.push("결제수단");
  if (normalizeText(similar?.category || "") !== normalizeText(row?.category || "")) differs.push("분류");
  const what = differs.length ? `${differs.join("·")}만 다른` : "원문만 다른";
  return `날짜·구분·금액·내용이 같고 ${what} 기록(${myImportRecordOwnerLabelV229169(similar, userId, memberLookup)})이 이미 있어 중복일 수 있습니다. 같은 거래를 다시 가져온 것이면 선택하지 말고, 다른 거래일 때만 선택해 저장하세요.`;
}

function myImportPlaceholderDuplicateNoteV229153(similar = {}, userId = "", memberLookup = new Map()) {
  const label = myImportRecordOwnerLabelV229169(similar, userId, memberLookup);
  return `날짜·구분·금액·내용이 같은 기록(${label})이 이미 있어 중복일 수 있습니다. 지출자를 알 수 없는 행이라 중복으로 빼지 않았습니다. 같은 기록이면 선택하지 말고, 다른 기록일 때만 선택해 저장하세요.`;
}

function importedRowDuplicate(candidates, row, exact = true) {
  const norm = v => normalizeText(v || "");
  return candidates.some(other => other.source_user_key && other.source_user_key === row.source_user_key || exact && other.transaction_date === row.transaction_date && other.type === row.type && Number(other.amount) === Number(row.amount) && (norm(row.raw_text) && norm(other.raw_text) === norm(row.raw_text) || norm(other.category) === norm(row.category) && norm(other.memo) === norm(row.memo) && norm(other.payment_method) === norm(row.payment_method)));
}

function myImportStoredValue(row = {}) {
  return JSON.stringify([row.id, row.household_id, row.user_id, row.transaction_date, row.type, Number(row.amount), row.category || "", row.memo || "", row.payment_method || "", row.raw_text || "", row.source || "", row.source_user_key || ""]);
}

async function myImportSourceScope(householdId, sourceHash, stateKey) {
  if (!householdId || !/^[a-f0-9]{64}$/.test(sourceHash) || stateKey !== `my_import_source_v22955:${await sha256Hex(`${householdId}|${sourceHash}`)}`) throw new Error("import_source_scope_invalid");
  return { v: 1, household_id: householdId, source_hash: sourceHash, state_key: stateKey };
}

async function myImportScopePrefix(householdId) {
  return `my_import_scope_v22959:${await sha256Hex(householdId)}:`;
}

async function registerMyImportSourceScope(env, householdId, sourceHash, stateKey, lease) {
  assertSettingsLeaseFresh(lease);
  await myImportSourceStateRpc(env, householdId, sourceHash, stateKey, null, null);
}

async function myImportSourceStateRpc(env, householdId, sourceHash, stateKey, expectedValue, nextValue) {
  const scope = await myImportSourceScope(householdId, sourceHash, stateKey);
  const result = await supabase(env, "/rest/v1/rpc/accountbook_import_source_v22960", {
    method: "POST", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ p_household_id: householdId, p_source_hash: sourceHash, p_expected_value: expectedValue, p_next_value: nextValue }),
  });
  if (!result || Array.isArray(result) || result.key !== stateKey || result.scope_key !== `${await myImportScopePrefix(householdId)}${sourceHash}` || result.scope_value !== JSON.stringify(scope) || result.value !== null && typeof result.value !== "string") throw new Error("import_source_scope_changed");
  return result;
}

async function persistReconciledMyImportState(env, householdId, sourceHash, key, state, assertFresh) {
  // readMyImportSourceState returns logical completion only after comparing every
  // persisted field hash. Persist it with the entire original pending value.
  if (state.state === "complete" && state.stored_value && JSON.parse(state.stored_value).state === "pending") {
    assertFresh();
    return changeMyImportSourceState(env, householdId, sourceHash, key, state, state);
  }
  return state;
}

async function householdMyImportSources(env, householdId, assertFresh) {
  const prefix = await myImportScopePrefix(householdId);
  const rows = await fetchPostgrestRows(env, `/rest/v1/accountbook_settings?key=like.${encodeURIComponent(prefix + "*")}&select=key,value&order=key.asc`, { maxRows: 1000 });
  const scopes = [];
  for (const row of rows) {
    const scope = parseStrictSettingsObject(row.value, "import_source_scope");
    const expected = await myImportSourceScope(householdId, scope.source_hash, scope.state_key);
    if (row.key !== prefix + scope.source_hash || JSON.stringify(scope) !== JSON.stringify(expected)) throw new Error("import_source_scope_invalid");
    const observed = await readMyImportSourceState(env, scope.state_key, householdId);
    const state = await persistReconciledMyImportState(env, householdId, scope.source_hash, scope.state_key, observed, assertFresh);
    // Even after a lease expires, absence does not cancel an earlier RPC.
    if (state.state === "pending") throw new Error("household_import_pending");
    scopes.push({ ...scope, owner_key: row.key, owner_value: row.value, state_value: state.stored_value || "" });
  }
  return scopes;
}

async function importFixedTransactionRows(env, householdId, entries, jti) {
  const prefix = `import_v2264:${jti}:`;
  const filters = [{ source_user_key: `gte.${prefix}` }];
  const ids = [...new Set(entries.map(entry => String(entry.row?.id || "")))];
  if (!/^[a-f0-9]{24}$/i.test(jti) || ids.some(id => !/^[a-f0-9-]{36}$/i.test(id))) throw new Error("import_fixed_id_invalid");
  for (let i = 0; i < ids.length; i += 80) filters.push({ id: `in.(${ids.slice(i, i + 80).join(",")})` });
  const found = new Map(); let queries = 0;
  const checkBudget = () => {
    if (++queries > 32 || env.__AB_DB_BUDGET && env.__AB_DB_BUDGET.used >= env.__AB_DB_BUDGET.limit - 6) throw new Error("import_fixed_id_query_limit");
  };
  for (const filter of filters) {
    const params = new URLSearchParams({ household_id: `eq.${householdId}`, ...filter, select: "*", order: "id.asc", limit: "1000" });
    if (filter.source_user_key) params.append("source_user_key", `lt.${prefix}\uffff`);
    checkBudget();
    const head = await supabase(env, `/rest/v1/transactions?${params}`, { method: "HEAD", headers: { Prefer: "count=exact" }, rawHeadResponse: true });
    const count = String(head.headers.get("content-range") || "").match(/\/(\d+)$/);
    // A single commit contains at most 1,000 rows, but previous_import_token
    // can continue the same jti across the existing 5,000-record input range.
    // The namespace read bound is distinct from the per-commit save limit.
    if (!head.ok || !count || Number(count[1]) > (filter.source_user_key ? 5000 : 80)) throw new Error("import_fixed_id_count_unknown");
    const total = Number(count[1]), seen = new Set();
    for (let offset = 0; offset < total;) {
      checkBudget(); params.set("offset", String(offset));
      const page = await supabase(env, `/rest/v1/transactions?${params}`, { method: "GET" });
      if (!Array.isArray(page) || !page.length || offset + page.length > total) throw new Error("import_fixed_id_source_incomplete");
      for (const row of page) {
        const id = String(row.id || "");
        if (!id || seen.has(id) || found.has(id) && myImportStoredValue(found.get(id)) !== myImportStoredValue(row)) throw new Error("import_fixed_id_source_changed");
        seen.add(id); found.set(id, row);
      }
      offset += page.length;
    }
  }
  return [...found.values()];
}

async function readMyImportSourceState(env, key, householdId) {
  const raw = await getSettingValueStrict(env, key);
  if (!raw) return {};
  const state = parseStrictSettingsObject(raw, "import_source_state");
  if (state.v !== 1 || !/^[a-f0-9]{32}$/.test(state.revision) || !raw.startsWith(`{"revision":"${state.revision}",`) || !["preview", "pending", "complete", "failed"].includes(state.state) || !Array.isArray(state.rows) || state.rows.length > 1000) throw new Error("import_source_state_invalid");
  if (typeof state.jti !== "string" || !state.jti || (state.state === "pending" ? !state.rows.length : state.rows.length !== 0) || state.rows.some(row => !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(String(row.id)) || !/^[a-f0-9]{64}$/.test(String(row.hash))) || new Set(state.rows.map(row => row.id)).size !== state.rows.length) throw new Error("import_source_state_invalid");
  if (state.mapping && (!/^[a-f0-9]{32}$/.test(state.mapping.revision) || !/^[a-f0-9]{64}$/.test(state.mapping.hash) || state.mapping.jti !== state.jti || typeof state.mapping.used !== "boolean" || !state.mapping.date_basis)) throw new Error("import_mapping_state_invalid");
  state.stored_value = raw;
  if (state.state !== "pending") return state;
  if (!state.rows.length) throw new Error("import_source_state_invalid");
  const found = new Map();
  for (let i = 0; i < state.rows.length; i += 80) {
    const ids = state.rows.slice(i, i + 80).map(row => row.id);
    if (ids.some(id => !/^[0-9a-f-]{36}$/i.test(String(id)))) throw new Error("import_source_state_invalid");
    const params = new URLSearchParams({ household_id: `eq.${householdId}`, id: `in.(${ids.join(",")})`, select: "*", limit: "80" });
    const rows = await supabase(env, `/rest/v1/transactions?${params}`, { method: "GET" });
    if (!Array.isArray(rows)) throw new Error("import_source_state_unknown");
    for (const row of rows) found.set(String(row.id), await sha256Hex(myImportStoredValue(row)));
  }
  if (state.rows.every(row => found.get(String(row.id)) === row.hash)) {
    const complete = { ...state, state: "complete", rows: [], stored_value: raw };
    // Reads (including preview) must never overwrite a later import's pending
    // state. Only the lease-protected commit path may persist transitions.
    return complete;
  }
  // Absence never proves that an in-flight request failed. Keep the original
  // IDs fenced until every exact stored value can be confirmed.
  return state;
}

async function changeMyImportSourceState(env, householdId, sourceHash, key, next, expected = {}) {
  const revision = randomHex(16);
  const mapping = next.mapping || expected.mapping;
  const value = JSON.stringify({ revision, v: 1, state: next.state, jti: next.jti, rows: next.rows, ...(mapping ? { mapping } : {}) });
  if (expected.stored_value && !/^[a-f0-9]{32}$/.test(expected.revision)) throw new Error("import_source_revision_invalid");
  const result = await myImportSourceStateRpc(env, householdId, sourceHash, key, expected.stored_value ?? null, value);
  if (result.value !== value) throw new Error("import_source_state_changed");
  return { ...next, ...(mapping ? { mapping } : {}), revision, stored_value: value };
}

function myImportHtmlResponse(form, html, status = 200) {
  return form.get("import_response") === "json" ? jsonResponse({ ok: status < 400, html }, status) : htmlResponse(html, status);
}

function myImportReasonCounts(outcomes = []) {
  const counts = Object.create(null);
  for (const item of safeArray(outcomes)) {
    const code = String(item?.reason_code || "unsupported_row").slice(0, 40);
    counts[code] = (counts[code] || 0) + 1;
  }
  return counts;
}

function rememberMyImportSummary(kind = "my_import_preview", detail = {}) {
  const safeDetail = {
    total: Number(detail.total || 0),
    recognized: Number(detail.recognized || 0),
    ready: Number(detail.ready || 0),
    selected: Number(detail.selected || 0),
    imported: Number(detail.imported || 0),
    duplicate: Number(detail.duplicate || 0),
    failed: Number(detail.failed || 0),
    limited: Number(detail.limited || 0),
    reasons: safeObject(detail.reasons),
  };
  rememberOpsEvent({ kind, severity: safeDetail.failed ? "warn" : "info", path: "/my/import", method: "POST", detail: JSON.stringify(safeDetail).slice(0, 500) });
}

async function handleMyImport(request, env) {
  const userId = await verifyUserSession(request, env);
  if (!userId) return redirectResponse("/my");
  const form = await request.formData();
  const importAction = String(form.get("import_action") || "preview").trim().toLowerCase();
  const previewToken = String(form.get("import_token") || "");
  const tokenPayload = importAction === "commit" ? await verifyMyImportPreviewToken(env, previewToken) : null;
  if (importAction === "commit" && (!tokenPayload || tokenPayload.user_id !== userId || form.get("household_id") && form.get("household_id") !== tokenPayload.household_id)) return redirectResponse("/my/backup?err=import_preview_expired");
  const householdId = String(tokenPayload?.household_id || form.get("household_id") || "").trim();
  const month = validMonth(String(tokenPayload?.month || form.get("month") || "")) || currentMonthKst();
  const user = await fetchUserById(env, userId);
  const { selected, restricted } = await getMySelectedHousehold(env, userId, householdId);
  if (restricted) return myAccessStatusResponse({ env, user, household: restricted, role: restricted.role, month });
  if (!selected) return redirectResponse("/my?err=no_household");
  if (!canWriteMyHousehold(selected.role)) return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}&err=write_not_allowed`);
  if (!MY_IMPORT_WRITES_ENABLED_V22959 && importAction === "commit") return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "복구 모드에서는 가져오기를 저장하지 않습니다. 원래 미리보기와 고정 ID를 보관해 주세요. 기존 요청의 결과가 불명확하면 새 ID로 다시 저장하지 않습니다." }), 503);

  if (importAction === "commit") {
    if (!tokenPayload || tokenPayload.user_id !== userId || tokenPayload.household_id !== selected.id) {
      return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}&err=import_preview_expired`);
    }
    const selectedRows = new Set(form.getAll("selected_rows").map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0));
    const ready = safeArray(tokenPayload.ready);
    if (!selectedRows.size) {
      return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "저장할 행을 한 개 이상 선택해 주세요." }));
    }
    const entries = ready.filter((entry) => selectedRows.has(Number(entry.row_number || 0)));
    if (!entries.length) return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "현재 미리보기에 있는 행을 선택해 주세요." }), 400);
    // V22.9.34 proto (B12): one household import lease covers the duplicate check and the insert.
    let importLease = null;
    try {
      importLease = await claimOperationLease(env, { key: `transaction-import:${selected.id}`, owner: operationLeaseOwner("import"), leaseSeconds: 60 });
    } catch (leaseError) {
      rememberOpsEvent({ kind: "my_import_lease_failed", severity: "warn", path: "/my/import", method: "POST", detail: safeError(leaseError) });
      return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "저장을 시작하지 못했어요. 아직 아무 행도 저장하지 않았어요. 잠시 후 ‘선택한 항목 저장’을 다시 눌러 주세요." }), 503);
    }
    if (!importLease.acquired) {
      return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "다른 가져오기를 저장하고 있어요. 이 미리보기의 행은 아직 저장하지 않았어요. 잠시 후 ‘선택한 항목 저장’을 다시 눌러 주세요." }), 409);
    }
    try {
    const outcomes = safeArray(tokenPayload.outcomes).slice();
    const acceptedWarnings = [];
    const skipDuplicates = tokenPayload.skip_duplicates !== false;
    const members = await fetchHouseholdMembers(env, selected.id);
    const actor = members.find(member => String(member.user_id) === userId);
    // V22.9.164 W11: 저장 때 다시 보는 지출자 자격도 미리보기와 같은 규칙이다(소유자·관리자 = memberCanBeSpender, 그 밖 = 자기 기록만 — 아래 조건).
    const memberIds = new Set(members.filter(member => canManageMyHousehold(actor?.role) ? memberCanBeSpender(member) : canWriteMyHousehold(member.role)).map(member => String(member.user_id)));
    if (!actor || !canWriteMyHousehold(actor.role) || entries.some(entry => String(entry.row?.household_id) !== selected.id || !memberIds.has(String(entry.row?.user_id)) || String(entry.row?.user_id) !== userId && !canManageMyHousehold(actor.role))) {
      return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "미리보기 이후 참여 권한이나 지출자 자격이 바뀌었습니다. 현재 권한과 지출자를 확인한 뒤 새로 분석해 주세요. 거래는 저장하지 않았습니다." }), 409);
    }
    const stateKey = String(tokenPayload.source_state_key || "");
    if (!/^my_import_source_v22955:[a-f0-9]{64}$/.test(stateKey)) return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "이전 버전의 미리보기입니다. 현재 원본을 다시 분석해 주세요." }), 409);
    await myImportSourceScope(selected.id, tokenPayload.source_hash, stateKey);
    let sourceState = await readMyImportSourceState(env, stateKey, selected.id);
    sourceState = await persistReconciledMyImportState(env, selected.id, tokenPayload.source_hash, stateKey, sourceState, () => assertSettingsLeaseFresh(importLease));
    if (sourceState.state === "pending" && sourceState.jti !== tokenPayload.jti) return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "이 원본의 이전 저장 결과를 확인하지 못했습니다. 새 거래 ID로 다시 저장하지 않습니다. 기존 미리보기에서 같은 행으로 확인해 주세요." }), 409);
    if (sourceState.mapping) {
      const mapping = sourceState.mapping;
      if (tokenPayload.mapping_revision !== mapping.revision || tokenPayload.mapping_hash !== mapping.hash || tokenPayload.jti !== mapping.jti) return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "열 연결이나 분석 기준이 바뀐 이전 결과입니다. 최신 분석 결과를 확인한 뒤 저장할 행을 다시 선택해 주세요. 거래는 저장하지 않았습니다." }), 409);
    } else if (tokenPayload.mapping_revision) return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, error: "현재 열 연결 상태를 확인하지 못했습니다. 거래는 저장하지 않았습니다. 원본과 최신 분석 결과를 다시 확인해 주세요." }), 409);
    await registerMyImportSourceScope(env, selected.id, tokenPayload.source_hash, stateKey, importLease);
    if (sourceState.mapping && !sourceState.mapping.used) {
      assertSettingsLeaseFresh(importLease);
      sourceState = await changeMyImportSourceState(env, selected.id, tokenPayload.source_hash, stateKey, { ...sourceState, mapping: { ...sourceState.mapping, used: true } }, sourceState);
    }
    let imported = 0, duplicate = 0, failed = 0, unknown = 0;
    const pendingRows = [];
    const pendingEntries = [];
    const fixedRows = await importFixedTransactionRows(env, selected.id, entries, tokenPayload.jti);
    const knownIds = new Map(fixedRows.map(row => [String(row.id), row]));
    const knownKeys = new Map(fixedRows.filter(row => row.source_user_key).map(row => [String(row.source_user_key), row]));
    // V22.9.126 FC-22: 중복 후보는 ‘중복 건너뛰기’가 켜졌을 때만 쓰므로 그때만 읽는다. 읽지 못하면 500 화면 대신 미리보기와 같은 안내(503)로
    // 돌린다(아직 저장 0건, 잠금은 아래 finally 가 푼다).
    let duplicateCandidates = [];
    try { duplicateCandidates = skipDuplicates ? await importDuplicateCandidates(env, selected.id, ready.map(entry => entry.row)) : []; }
    catch (_) { return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "기존 거래를 끝까지 확인하지 못해 저장을 중단했습니다. 거래는 저장하지 않았습니다. 잠시 후 ‘선택한 항목 저장’을 다시 눌러 주세요." }), 503); }
    const matcher = createImportDuplicateMatcher(duplicateCandidates, [...safeArray(tokenPayload.duplicate_basis), ...ready.map(entry => String(entry.row?.id || ""))]);
    // Allocate competing DB occurrences over the entire signed file order
    // before applying this request's partial selection.
    // V22.9.169 I-1(Codex 처음 검토 P1): 미리보기와 같은 차례로 맞춘다 — 저장할 값을 행마다 먼저 만들고(rowsV229169), 모든 행의 기록ID 를 먼저 맞춘 뒤(idHitsV229169)
    // 남은 행을 지출자를 적은 행부터 내용으로 견준다(contentHitsV229169). 결과 줄은 아래 반복이 예전처럼 미리보기 차례로 쓴다.
    const rowsV229169 = ready.map((entry) => {
      const candidate = { ...safeObject(entry.row) };
      if (String(candidate.household_id || "") !== selected.id) return { candidate, row: null, foreign: true };
      // V22.9.37 감사 T10: 미리보기에서 행별로 바꾼 구분(row_type_N)을 저장 전에 반영한다. 환급으로 뒤집혔던 행을
      // 지출로 되돌리면 분류도 환급에서 되돌린다. 값은 income·expense 둘만 받는다.
      const typeOverride = String(form.get(`row_type_${Number(entry.row_number || 0)}`) || "");
      if ((typeOverride === "income" || typeOverride === "expense") && typeOverride !== candidate.type) {
        candidate.type = typeOverride;
        if (typeOverride === "expense" && candidate.category === "환급") candidate.category = "기타지출";
        else if (typeOverride === "income" && candidate.category === "기타지출") candidate.category = "기타수입";
      }
      return { candidate, row: cleanImportedRowsForInsert([candidate])[0] || null, foreign: false };
    });
    const openRowV229169 = (index) => {
      const { row } = rowsV229169[index];
      return row && !knownIds.has(String(row.id)) && !(row.source_user_key && knownKeys.has(String(row.source_user_key))) ? row : null;
    };
    const idHitsV229169 = new Map(), contentHitsV229169 = new Set();
    if (skipDuplicates) {
      ready.forEach((entry, index) => {
        const row = openRowV229169(index);
        if (!row || !entry.backup_record_id) return;
        const record = matcher.consumeRecord(row, entry.backup_record_id, { knownSpender: entry.spender_placeholder !== true });
        if (record) idHitsV229169.set(index, record);
      });
      for (const explicit of [true, false]) ready.forEach((entry, index) => {
        const row = openRowV229169(index);
        if (!row || idHitsV229169.has(index) || entry.spender_placeholder === true || (entry.spender_explicit === true) !== explicit) return;
        if (matcher.consume(row, explicit)) contentHitsV229169.add(index);
      });
    }
    for (const [index, entry] of ready.entries()) {
      const picked = selectedRows.has(Number(entry.row_number || 0));
      const { candidate, row, foreign } = rowsV229169[index];
      if (foreign) {
        if (!picked) continue;
        failed += 1;
        outcomes.push(importRejection("write_failed", entry.row_number, entry.raw));
        continue;
      }
      if (!row) {
        if (!picked) continue;
        const issue = importStorageTextIssue(candidate);
        if (sourceState.state === "pending") {
          unknown += 1;
          const rejection = importRejection("write_unknown", entry.row_number, entry.raw);
          rejection.suggestion = "이전 미리보기의 값이 현재 저장 한도를 넘습니다. 원래 값과 고정 ID를 유지하며 새 요청을 보내지 않았습니다. 저장 결과를 확인하기 전에는 수정한 원본으로 다시 저장하지 마세요.";
          outcomes.push(rejection);
        } else {
          failed += 1;
          outcomes.push(importRejection(issue || "write_failed", entry.row_number, entry.raw));
        }
        continue;
      }
      const retryHash = sourceState.state === "pending" && picked ? await sha256Hex(myImportStoredValue(row)) : "";
      if (sourceState.state === "pending" && picked && !sourceState.rows.some(item => item.id === row.id && item.hash === retryHash)) {
        return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload: tokenPayload, token: previewToken, error: "이전 저장 결과가 불명확한 동안에는 원래 행·구분·고정 ID만 다시 확인할 수 있습니다. 새 분석이나 다른 값으로 저장하지 않았습니다." }), 409);
      }
      if (knownIds.has(String(row.id)) || row.source_user_key && knownKeys.has(String(row.source_user_key))) {
        if (!picked) continue;
        const stored = knownIds.get(String(row.id)) || knownKeys.get(String(row.source_user_key));
        if (myImportStoredValue(stored) !== myImportStoredValue(row)) {
          const conflict = importRejection(sourceState.state === "pending" ? "write_unknown" : "write_failed", entry.row_number, entry.raw);
          conflict.suggestion = "같은 고정 ID의 기존 기록과 값이 다릅니다. 기존 기록을 덮어쓰거나 새 ID로 다시 저장하지 않았습니다. 원래 미리보기와 기록을 확인해 주세요.";
          outcomes.push(conflict); if (sourceState.state === "pending") unknown++; else failed++; continue;
        }
        duplicate += 1;
        outcomes.push({ ...importRejection("duplicate", entry.row_number, entry.raw), suggestion: MY_IMPORT_ALREADY_SAVED_SUGGESTION });
        continue;
      }
      // V22.9.153 (Codex 처음 검토 P1): 지출자를 알 수 없는 행(자리 말)은 내용만 같은 기록과 맞춰 빼지 않는다 — 미리보기에서 중복 후보로 알리고, 고른 행만 저장한다.
      // V22.9.153 (Codex 재검토 P2): 다만 기록ID 로 이 가계부에 남은 바로 그 기록이면(미리보기 뒤에 되살아난 경우 등) 미리보기와 같이 뺀다.
      // V22.9.169 I-1: 기록ID 로 찾은 기록(위 idHitsV229169 — 자리 말 행은 내용도 같을 때만)이면 뺀다.
      const sameIdV229169 = idHitsV229169.get(index) || null;
      if (sameIdV229169 && entry.spender_placeholder === true) {
        if (!picked) continue;
        duplicate += 1;
        outcomes.push({ ...importRejection("duplicate", entry.row_number, entry.raw), suggestion: MY_IMPORT_SAME_RECORD_SUGGESTION_V229153 });
        continue;
      }
      // V22.9.169 I-1: 지출자를 아는 행도 기록ID 로 이 가계부에 남은 바로 그 기록이면 미리보기와 같이 뺀다(그 뒤에 되살아난 경우 등).
      if (sameIdV229169) {
        if (!picked) continue;
        duplicate += 1;
        outcomes.push({ ...importRejection("duplicate", entry.row_number, entry.raw), ...(matcher.sameContent(row, sameIdV229169, entry.spender_explicit === true) ? {} : { suggestion: MY_IMPORT_SAME_ID_SUGGESTION_V229169 }) });
        continue;
      }
      if (contentHitsV229169.has(index)) {
        if (!picked) continue;
        duplicate += 1;
        outcomes.push(importRejection("duplicate", entry.row_number, entry.raw));
        continue;
      }
      if (!picked) continue;
      pendingRows.push(row);
      pendingEntries.push(entry);
    }
    if (pendingRows.length) {
      const signatures = sourceState.state === "pending" ? sourceState.rows.slice() : [];
      if (sourceState.state !== "pending") for (const row of pendingRows) signatures.push({ id: row.id, hash: await sha256Hex(myImportStoredValue(row)) });
      assertSettingsLeaseFresh(importLease);
      const pendingState = await changeMyImportSourceState(env, selected.id, tokenPayload.source_hash, stateKey, { v: 1, state: "pending", jti: tokenPayload.jti, rows: signatures }, sourceState);
      assertSettingsLeaseFresh(importLease);
      let rpcSucceeded = false;
      try {
        const result = await commitImportedTransactionRows(env, selected.id, pendingRows, tokenPayload.source_hash, pendingState.stored_value);
        rpcSucceeded = true;
        const summary = Array.isArray(result) ? result[0] : result;
        const inserted = Number(summary?.inserted), duplicates = Number(summary?.duplicates);
        const found = await reconcileImportedTransactionIds(env, selected.id, pendingRows);
        const confirmed = Number.isInteger(inserted) && inserted >= 0 && Number.isInteger(duplicates) && duplicates >= 0 && inserted + duplicates === pendingRows.length && found.size === pendingRows.length;
        if (confirmed) { imported += inserted; duplicate += duplicates; }
        else {
          // HTTP success and an RPC count alone do not confirm stored values.
          unknown += pendingRows.length;
          for (const entry of pendingEntries) outcomes.push(importRejection("write_unknown", entry.row_number, entry.raw));
        }
        try {
          assertSettingsLeaseFresh(importLease);
          if (confirmed) {
            if (pendingRows.length === pendingState.rows.length) await changeMyImportSourceState(env, selected.id, tokenPayload.source_hash, stateKey, { state: "complete", jti: pendingState.jti, rows: [] }, pendingState);
            else {
              const observed = await readMyImportSourceState(env, stateKey, selected.id);
              if (observed.stored_value === pendingState.stored_value) await persistReconciledMyImportState(env, selected.id, tokenPayload.source_hash, stateKey, observed, () => assertSettingsLeaseFresh(importLease));
            }
          }
        }
        catch (_) { rememberOpsEvent({ kind: "my_import_state_confirm_pending", severity: "warn", path: "/my/import", method: "POST", detail: `rows=${pendingRows.length}` }); }
        for (const entry of confirmed ? pendingEntries : []) {
          if (safeArray(entry.warnings).length) acceptedWarnings.push({ row_number: entry.row_number, raw: entry.raw, warnings: entry.warnings });
        }
      } catch (err) {
        // V22.9.34 proto (B15): definite failure (4xx: the RPC is one SQL transaction, nothing stored) vs unknown (5xx/timeout).
        if (rpcSucceeded || isUncertainStorageWrite(err)) {
          let found = null;
          try { found = await reconcileImportedTransactionIds(env, selected.id, pendingRows); } catch (_) { found = null; }
          if (found?.size === pendingRows.length) {
            try {
              const observed = await readMyImportSourceState(env, stateKey, selected.id);
              if (observed.stored_value === pendingState.stored_value) await persistReconciledMyImportState(env, selected.id, tokenPayload.source_hash, stateKey, observed, () => assertSettingsLeaseFresh(importLease));
            } catch (_) { /* Keep the original pending when confirmation/CAS is unavailable. */ }
          }
          pendingEntries.forEach((entry, index) => {
            if (found && found.has(String(pendingRows[index].id))) {
              imported += 1;
              if (safeArray(entry.warnings).length) acceptedWarnings.push({ row_number: entry.row_number, raw: entry.raw, warnings: entry.warnings });
            } else {
              unknown += 1;
              outcomes.push(importRejection("write_unknown", entry.row_number, entry.raw));
            }
          });
        } else if (sourceState.state === "pending") {
          // This retry was rejected, but an earlier dispatched request with
          // these same IDs may still finish. Its fence must remain pending.
          unknown += pendingRows.length;
          for (const entry of pendingEntries) outcomes.push(importRejection("write_unknown", entry.row_number, entry.raw));
        } else {
          assertSettingsLeaseFresh(importLease);
          await changeMyImportSourceState(env, selected.id, tokenPayload.source_hash, stateKey, { v: 1, state: "failed", jti: tokenPayload.jti, rows: [] }, pendingState);
          failed += pendingRows.length;
          for (const entry of pendingEntries) outcomes.push(importRejection("write_failed", entry.row_number, entry.raw));
        }
        rememberOpsEvent({ kind: "my_import_batch_failed", severity: "error", path: "/my/import", method: "POST", detail: `rows=${pendingRows.length} unknown=${unknown} ${safeError(err)}` });
      }
    }
    rememberMyImportSummary("my_import_commit", {
      total: tokenPayload.parsed?.total_rows,
      recognized: tokenPayload.parsed?.accepted_count,
      ready: ready.length,
      selected: entries.length,
      imported,
      duplicate,
      failed,
      limited: tokenPayload.limited,
      reasons: myImportReasonCounts(outcomes),
    });
    return myImportHtmlResponse(form, renderMyImportResultHtml({
      env,
      user,
      selected,
      month,
      parsed: safeObject(tokenPayload.parsed),
      outcomes,
      acceptedWarnings,
      imported,
      duplicate,
      failed,
      unknown,
      limited: Number(tokenPayload.limited || 0),
      importLimit: Number(tokenPayload.import_limit || ready.length || 120),
      selectedCount: entries.length,
    }));
    } finally { await releaseOperationLease(env, importLease); }
  }

  let csvText = String(form.get("csv_text") || "");
  const file = form.get("csv_file");
  const source = String(form.get("input_source") || "");
  const hasFile = !!file && Number(file.size || 0) > 0;
  if (source && !["file", "text", "converted"].includes(source) || !source && hasFile && csvText.trim()) return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}&err=import_source_conflict`);
  if (source === "file") csvText = "";
  const useFile = source === "file" || !source && !csvText.trim();
  const maxBytes = boundedRuntimeNumber(env.MY_IMPORT_MAX_BYTES, 5 * 1024 * 1024, 1024 * 1024, 15 * 1024 * 1024);
  const fileName = String(file?.name || "").toLowerCase();
  const isExcelBinary = /\.xlsx?$/.test(fileName) || !/\.(?:csv|tsv|txt)$/.test(fileName) && /(?:spreadsheetml|ms-excel)/i.test(String(file?.type || ""));
  if (useFile && isExcelBinary) {
    return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}&err=excel_conversion_required`);
  }
  if (useFile && file && Number(file.size || 0) > maxBytes) {
    return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}&err=import_file_too_large`);
  }
  if (useFile && file && (typeof file.arrayBuffer === "function" || typeof file.text === "function")) {
    try {
      const t = await readImportUploadText(file);
      if (String(t || "").trim()) csvText = t;
    } catch (err) {
      rememberOpsEvent({ kind: "my_import_file_read_failed", severity: "warn", path: "/my/import", method: "POST", detail: safeError(err) });
      return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}&err=import_file_read_failed`);
    }
  }
  if (new TextEncoder().encode(csvText).length > maxBytes) return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}&err=import_file_too_large`);
  if (!String(csvText || "").trim()) return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}&err=empty_import`);
  // V22.9.76 감사 E-4: 기준을 보내지 않은 요청은 화면 기본값과 같게 고른다(이번 달이면 183일 규칙, 다른 달이면 그 해).
  const dateMode = String(form.get("date_basis_mode") || (validMonth(String(form.get("month") || "")) && String(form.get("month")) !== currentMonthKst() ? "selected" : "default"));
  if (!["default", "selected"].includes(dateMode)) return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&err=import_date_basis_invalid`);
  const sourceHash = await sha256Hex(csvText);
  const sourceStateKey = `my_import_source_v22955:${await sha256Hex(`${selected.id}|${sourceHash}`)}`;
  const previousToken = String(form.get("previous_import_token") || "");
  const previous = previousToken ? await verifyMyImportPreviewToken(env, previousToken) : null;
  if (previousToken && (!previous || previous.user_id !== userId || previous.household_id !== selected.id || previous.source_hash !== sourceHash)) return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&err=import_preview_expired`);
  const mappingProtocol = form.get("mapping_protocol") === "1";
  const mappingError = (message, status = 409) => myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, error: message }), status);
  let mappingDelta = [], mappingOffset = 0;
  if (["mapping_protocol", "mapping_delta", "mapping_offset", "previous_import_token", "date_basis_mode", "csv_file", "csv_text", "input_source", "household_id"].some(name => form.getAll(name).length > 1)) return mappingError("같은 입력 항목이 중복되었습니다. 원본과 연결을 확인한 뒤 다시 분석해 주세요.", 400);
  if (form.has("mapping_delta") && !mappingProtocol || form.has("mapping_protocol") && !mappingProtocol) return mappingError("열 연결 요청 형식을 확인해 주세요.", 400);
  if (mappingProtocol) {
    if (!MY_IMPORT_WRITES_ENABLED_V22959) return mappingError("복구 모드에서는 새 가져오기 상태를 만들지 않습니다. 원래 미리보기와 원본을 보관해 주세요.", 503);
    const rawDelta = String(form.get("mapping_delta") || "[]"), rawOffset = String(form.get("mapping_offset") || "0");
    if (new TextEncoder().encode(rawDelta).length > 16384 || !/^(?:0|[1-9]\d{0,5})$/.test(rawOffset)) return mappingError("열 연결 요청이 너무 크거나 표시 범위가 올바르지 않습니다.", 400);
    try { mappingDelta = JSON.parse(rawDelta); } catch (_) { return mappingError("열 연결 요청을 읽지 못했습니다. 연결을 다시 확인해 주세요.", 400); }
    if (!previous && (!Array.isArray(mappingDelta) || mappingDelta.length)) return mappingError("열 연결을 수정하려면 유효한 이전 분석 결과가 필요합니다. 원본을 먼저 분석한 뒤 연결을 수정해 주세요.", 400);
    mappingOffset = Number(rawOffset);
  }
  let previewLease = null;
  if (mappingProtocol) {
    try { previewLease = await claimOperationLease(env, { key: `transaction-import:${selected.id}`, owner: operationLeaseOwner("import-preview"), leaseSeconds: 60 }); }
    catch (_) { return mappingError("분석 상태를 준비하지 못했습니다. 입력과 연결을 유지한 채 잠시 후 다시 분석해 주세요.", 503); }
    if (!previewLease.acquired) return mappingError("다른 가져오기를 저장하거나 분석하고 있습니다. 입력과 연결을 유지한 채 잠시 후 다시 분석해 주세요.");
  }
  try {
  let sourceState = await readMyImportSourceState(env, sourceStateKey, selected.id);
  if (!previewLease && MY_IMPORT_WRITES_ENABLED_V22959 && sourceState.state === "complete" && sourceState.stored_value && JSON.parse(sourceState.stored_value).state === "pending") {
    previewLease = await claimOperationLease(env, { key: `transaction-import:${selected.id}`, owner: operationLeaseOwner("import-preview-reconcile"), leaseSeconds: 60 });
    if (!previewLease.acquired) return mappingError("다른 가져오기를 처리하고 있습니다. 기존 미리보기와 원본을 보관하고 잠시 후 다시 확인해 주세요.");
  }
  if (previewLease) sourceState = await persistReconciledMyImportState(env, selected.id, sourceHash, sourceStateKey, sourceState, () => assertSettingsLeaseFresh(previewLease));
  if (sourceState.state === "pending") return mappingError("이 원본의 이전 저장 결과를 확인하지 못해 새 분석을 중단했습니다. 기존 미리보기의 고정 ID를 유지합니다. 가져온 기록을 확인해 주세요.");
  if (sourceState.mapping && !mappingProtocol) return mappingError("이 원본의 열 연결을 확인한 최신 분석 화면을 사용해 주세요. 이전 화면에서는 거래를 저장하지 않습니다.");
  if (mappingProtocol && sourceState.stored_value && !sourceState.mapping && !previous) return mappingError("이 원본은 이미 저장을 시작한 기록이 있습니다. 기존 미리보기와 가져온 기록을 먼저 확인해 주세요. 새로운 연결과 거래 ID로 저장하지 않습니다.");
  const storedBasis = sourceState.mapping?.date_basis;
  const previousBasis = previous?.parsed?.date_basis || (sourceState.mapping?.used ? storedBasis : null);
  const sameBasis = previousBasis && (previousBasis.requested_mode || previousBasis.mode) === dateMode && (dateMode === "default" || Number(previous?.month?.slice(0, 4) || sourceState.mapping?.requested_year) === Number(month.slice(0, 4)));
  let parseBasis = sameBasis ? previousBasis : null;
  if (mappingProtocol && parseBasis?.file_year) {
    // Keep the verified clock/requested basis, but derive file-year evidence
    // again when the date column itself may have changed.
    parseBasis = { reference_date: parseBasis.reference_date, max_year: parseBasis.max_year, mode: parseBasis.requested_mode || dateMode, year: dateMode === "default" ? Number(parseBasis.reference_date.slice(0, 4)) : Number(month.slice(0, 4)) };
  }
  let parsed;
  try { parsed = parseFlexibleImportRecords(csvText, selected.id, userId, { source: "my_import", maxRows: 5000, importYear: Number(month.slice(0,4)), dateBasisMode: dateMode, ...(parseBasis ? { dateContext: parseBasis } : {}), ...(mappingProtocol ? { mappingMetadata: true, mappingDelta, mappingOffset } : {}) }); }
  catch (error) { if (String(error.message).startsWith("import_mapping_invalid:")) return mappingError(error.message.slice("import_mapping_invalid:".length), 400); throw error; }
  const basisIdentity = [parsed.date_basis?.reference_date, parsed.date_basis?.year, parsed.date_basis?.mode, parsed.date_basis?.requested_mode || parsed.date_basis?.mode, parsed.date_basis?.max_year, parsed.date_basis?.file_year || 0];
  const mappingHash = mappingProtocol ? await sha256Hex(JSON.stringify([parsed.mapping_delta, basisIdentity, dateMode, dateMode === "selected" ? Number(month.slice(0, 4)) : null])) : "";
  const currentMapping = sourceState.mapping;
  let retryCurrentMapping = false;
  if (mappingProtocol && sourceState.stored_value && !currentMapping && (parsed.mapping_delta.length || !sameBasis)) return mappingError("이 원본은 이전 화면에서 저장을 시작했습니다. 기존 연결과 날짜 기준을 유지해 주세요. 새로운 연결로 저장하지 않습니다.");
  if (currentMapping) {
    const currentPrevious = previous?.mapping_revision === currentMapping.revision && previous.jti === currentMapping.jti;
    const responseRetry = previous?.mapping_revision === currentMapping.request_revision && previous?.jti === currentMapping.request_jti && mappingHash === currentMapping.hash;
    const editingInFlight = !currentMapping.used && !!currentMapping.request_revision && previous?.mapping_revision === currentMapping.parent_revision && previous?.jti === currentMapping.parent_jti;
    if (previous && !currentPrevious && !responseRetry && !editingInFlight) return mappingError("다른 화면에서 열 연결이 바뀌었습니다. 최신 분석 결과를 확인한 뒤 다시 시도해 주세요.");
    if (currentMapping.used && mappingHash !== currentMapping.hash) return mappingError("이 원본은 저장을 시작했으므로 열 연결이나 날짜 기준을 바꿀 수 없습니다. 같은 연결로 다음 묶음을 분석하거나 가져온 기록을 확인해 주세요.");
    retryCurrentMapping = responseRetry;
  }
  const importLimit = boundedRuntimeNumber(env.MY_IMPORT_LIMIT, 120, 10, 1000);
  const outcomes = parsed.rejected.slice();
  let limited = 0;
  const skipDuplicates = form.get("skip_duplicates") === "1";
  // V22.9.152 검토: 지출자 칸을 이름표로 찾으므로 별명을 읽지 못하면(빈 별명으로 보면 다른 사람의 이름표가 된다) 분석하지 않는다.
  let members;
  try { members = await fetchHouseholdMembers(env, selected.id, { strict: true }); }
  catch (error) {
    rememberOpsEvent({ kind: "my_import_members_unavailable", severity: "warn", path: "/my/import", method: "POST", detail: safeError(error) });
    return mappingError("참여자 이름을 지금 확인하지 못해 분석하지 않았습니다. 잠시 뒤 다시 분석해 주세요.", 503);
  }
  const actor = members.find(member => String(member.user_id) === userId);
  if (!actor || !canWriteMyHousehold(actor.role)) return redirectResponse(`/my/backup?household_id=${encodeURIComponent(selected.id)}&err=write_not_allowed`);
  const memberLookup = buildMyImportMemberLookup(members);
  memberLookup.rule = myImportSpenderRuleV229152(parsed.accepted, memberLookup);
  const jti = retryCurrentMapping ? currentMapping.jti : sameBasis ? (previous?.jti || currentMapping?.jti) : randomHex(12);
  const ready = [];
  const duplicateBasis = [];
  let duplicateCandidates;
  try { duplicateCandidates = skipDuplicates || sameBasis ? await importDuplicateCandidates(env, selected.id, parsed.accepted.map(entry => entry.row)) : []; }
  catch (_) { return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, error: "기존 거래를 끝까지 확인하지 못해 분석을 중단했습니다. 거래는 저장하지 않았습니다. 잠시 후 다시 분석해 주세요." }), 503); }
  const knownKeys = new Map(duplicateCandidates.filter(row => row.source_user_key).map(row => [row.source_user_key, row]));
  const ownIds = duplicateCandidates.filter(row => String(row.source_user_key || "").startsWith(`import_v2264:${jti}:`)).map(row => String(row.id));
  const matcher = createImportDuplicateMatcher(duplicateCandidates, ownIds);
  // V22.9.169 I-1(Codex 처음 검토 P1): 중복 판정이 행 차례에 매이지 않게 셋으로 나눈다 — ① 모든 행의 기록ID 로 바로 그 기록을 먼저 찾고(같은 번호의 행이 여럿이면
  // 모두 그 기록이다), ② 남은 행을 내용으로 견주고, ③ 그래도 남은 행에서 결제수단·분류만 다른 기록을 찾는다(아래 batchV229169 위). ②·③ 은 지출자를 적은 행을 먼저
  // 본다 — 그 사람의 기록에만 맞출 수 있어서다(예전에는 지출자 칸이 빈 행이 파일에서 앞에 있으면 그 기록을 먼저 차지해, 지출자를 적은 행이 새 거래로 저장됐다).
  // 예전에는 한 행씩 ①·② 를 이어 해, 백업한 뒤 고친 기록의 옛 줄이 다른 행에 내용으로 먼저 차지되면 옛 값이 새 거래로 저장됐다. 결과 줄은 아래 반복이 파일 차례로 쓴다.
  const itemsV229169 = parsed.accepted.map(entry => ({ entry, prepared: prepareMyImportEntry(entry, userId, { ...selected, role: actor.role }, memberLookup, jti) }));
  const openV229169 = item => !item.prepared.error_code && !knownKeys.get(item.prepared.row.source_user_key);
  const hitsV229169 = new Map(), nearV229169 = new Set();
  // V22.9.169 I-1(12-13 Codex 정밀 검토 R03 — 운영 기록에서도 같은 꼴을 확인함): 중복으로 빼지 않은 행 가운데 날짜·구분·금액·내용이 같고 결제수단이나 분류만 다른 기록이 있는 행은
  // 안내를 붙이고 처음에 고르지 않은 채로 둔다(확인 필요 — 사용자가 고르면 저장한다). 아래 ①·② 가 중복을 먼저 차지한 뒤에 보므로 같은 기록이 있는 행부터
  // 빠지고 남은 기록만 알린다. 자리 말 행은 예전 그대로(아래 peek 안내). 내용 칸이 비어 해석기가 분류 이름을 내용으로 넣은 행(memo_filled)은 보지 않는다
  // (Codex 처음 검토 P2 — ‘식비,,국민카드’ 뒤의 ‘식비,,현금’ 이 내용이 같은 기록으로 보였다). 저장할 때는 고른 행만 저장한다.
  const nearPassV229169 = (explicit) => {
    for (const item of itemsV229169) {
      if (!openV229169(item) || hitsV229169.has(item) || item.prepared.spender_placeholder || item.entry.memo_filled === true || !!item.prepared.spender_explicit !== explicit) continue;
      const near = matcher.consumeNear(item.prepared.row, item.prepared.spender_explicit);
      if (!near) continue;
      item.prepared.warnings.push(myImportNearDuplicateNoteV229169(near, item.prepared.row, userId, memberLookup));
      item.prepared.needs_confirmation = true;
      nearV229169.add(item);
    }
  };
  if (skipDuplicates) {
    for (const item of itemsV229169) {
      if (!openV229169(item) || !item.prepared.backup_record_id) continue;
      const record = matcher.consumeRecord(item.prepared.row, item.prepared.backup_record_id, { knownSpender: !item.prepared.spender_placeholder });
      if (record) hitsV229169.set(item, { record, byId: true });
    }
    // V22.9.169 I-1(Codex 재검토 P1): ②·③ 은 지출자를 적은 행을 모두 본 뒤(내용 → 비슷한 기록) 지출자 칸이 빈 행을 본다 — 빈칸 행은 누구의 기록과도 맞출 수 있어,
    // 같은 내용의 기록이 둘(Bin·다른 사람)이면 빈칸 행이 기록 차례대로 Bin 의 기록을 먼저 차지해 Bin 의 결제수단만 다른 행이 안내 없이 체크됐다(기록 차례에 따라 갈렸다).
    // 내용 비교(consume)는 비슷한 기록 표시(nearUsed)를 보지 않으므로 빈칸 행의 중복 판정은 예전 그대로다.
    for (const explicit of [true, false]) {
      for (const item of itemsV229169) {
        if (!openV229169(item) || hitsV229169.has(item) || item.prepared.spender_placeholder || !!item.prepared.spender_explicit !== explicit) continue;
        const record = matcher.consume(item.prepared.row, item.prepared.spender_explicit);
        if (record) hitsV229169.set(item, { record, byId: false });
      }
      nearPassV229169(explicit);
    }
  }
  // V22.9.169 I-1(Codex 처음 검토 P2): 이번 묶음(importLimit)은 위 ③ 으로 확인이 필요해진 행보다 다른 저장 후보를 먼저 채우고, 남는 자리에 그런 행을 파일 차례로
  // 둔다 — 파일 차례 그대로 채우면 앞 120행이 모두 그런 행일 때 고르지 않고는 다음 묶음으로 넘어가지 못했다(같은 파일을 다시 분석해도 같은 120행이 나왔다).
  const batchV229169 = new Set();
  for (const deferred of [false, true]) for (const item of itemsV229169) {
    if (batchV229169.size >= importLimit) break;
    if (openV229169(item) && !hitsV229169.has(item) && nearV229169.has(item) === deferred) batchV229169.add(item);
  }
  for (const item of itemsV229169) {
    const { entry, prepared } = item;
    if (prepared.error_code) { const rejected = importRejection(prepared.error_code === "ambiguous_spender" ? "ambiguous_spender" : "invalid_spender", entry.row_number, entry.raw); rejected.source_location = entry.source_location; if (prepared.error_code === "ambiguous_spender" && prepared.warnings.length) rejected.suggestion = prepared.warnings[prepared.warnings.length - 1]; outcomes.push(rejected); continue; }
    const savedBefore = knownKeys.get(prepared.row.source_user_key);
    // V22.9.153 (Codex 처음 검토 P1): 지출자를 알 수 없는 행(자리 말 — spender_placeholder)은 같은 원본에서 앞서 저장한 행(같은 출처 열쇠, V22.9.126 FC-22)일
    // 때만 자동으로 뺀다. 내용만 같은 기록은 누구의 것이든 맞출 수 있어 — 예전에는 다른 사람의 같은 거래와 맞춰 확인 화면에 오기 전에 빠졌다 — 중복 ‘후보’로
    // 알리고 고르게 한다(이 행은 이미 확인 필요라 처음에 체크되어 있지 않다). 저장할 때도 같은 규칙이다(handleMyImport 의 commit 쪽).
    // V22.9.153 (Codex 재검토 P2): 그런 행도 앱 백업의 기록ID 가 이 가계부에 남아 있는 기록이고 날짜·구분·금액·내용이 같으면 바로 그 기록이라 뺀다 — 예전에는
    // 원본이 남은 가계부로 다시 가져와 그 행을 고르면 같은 8,500원이 새 ID 로 한 번 더 저장됐다. 다른 가계부의 번호이거나 값이 다르면 예전처럼 후보다.
    // V22.9.169 I-1: 지출자를 아는 행도 기록ID 로 바로 그 기록을 먼저 찾는다(내용 비교보다 앞 — 고친 기록도 같은 기록이다). 찾지 못하면 예전처럼 내용으로 견준다
    // (둘 다 위 ①·② 에서 미리 했다 — hitsV229169).
    const hit = savedBefore ? null : hitsV229169.get(item);
    const sameRecord = hit?.byId ? hit.record : null;
    const matched = savedBefore || hit?.record || null;
    if (!matched && skipDuplicates && prepared.spender_placeholder) {
      const similar = matcher.peek(prepared.row);
      if (similar) prepared.warnings.push(myImportPlaceholderDuplicateNoteV229153(similar, userId, memberLookup));
    }
    if (matched) {
      if (mappingProtocol && matched.source_user_key === prepared.row.source_user_key && myImportStoredValue({ ...prepared.row, id: matched.id }) !== myImportStoredValue(matched)) {
        const conflict = { ...importRejection("write_failed", entry.row_number, entry.raw), source_location: entry.source_location };
        conflict.suggestion = "이미 사용한 고정 ID의 기록과 현재 후보 값이 다릅니다. 같은 저장 성공이나 단순 중복으로 처리하지 않았습니다. 가져온 기록과 이전 구분 수정을 확인해 주세요.";
        outcomes.push(conflict);
        continue;
      }
      duplicateBasis.push(String(matched.id));
      outcomes.push({ ...importRejection("duplicate", entry.row_number, entry.raw), source_location: entry.source_location, ...(savedBefore ? { suggestion: MY_IMPORT_ALREADY_SAVED_SUGGESTION } : sameRecord && prepared.spender_placeholder ? { suggestion: MY_IMPORT_SAME_RECORD_SUGGESTION_V229153 } : sameRecord && !matcher.sameContent(prepared.row, sameRecord, prepared.spender_explicit) ? { suggestion: MY_IMPORT_SAME_ID_SUGGESTION_V229169 } : {}) });
      continue;
    }
    if (!batchV229169.has(item)) { limited++; outcomes.push({ ...importRejection("over_limit", entry.row_number, entry.raw), source_location: entry.source_location }); continue; }
    prepared.row.id = await myImportDeterministicTransactionId(jti, entry.row_number);
    ready.push(prepared);
  }
  const parsedMeta = {
    format: parsed.format,
    delimiter: parsed.delimiter,
    total_rows: Number(parsed.total_rows || 0),
    header_row: Number(parsed.header_row || 0),
    accepted_count: parsed.accepted.length,
    mappings: safeArray(parsed.mappings).slice(0, 40).map(item => mappingProtocol ? { ...item, source: String(item.source || "").slice(0, 80) } : item),
    warnings: safeArray(parsed.warnings).slice(0, 30),
    sign_convention: safeObject(parsed.sign_convention),
    two_digit_year_rows: Number(parsed.two_digit_year_rows || 0),
    date_basis: parsed.date_basis,
    analysis_complete: parsed.analysis_complete,
    unprocessed_rows: parsed.unprocessed_rows || 0,
    total_rows_known: parsed.total_rows_known,
    ...(mappingProtocol ? { mapping_schema: parsed.mapping_schema, mapping_delta: parsed.mapping_delta } : {}),
  };
  let mapping = null;
  if (mappingProtocol) {
    await registerMyImportSourceScope(env, selected.id, sourceHash, sourceStateKey, previewLease);
    const keep = currentMapping && currentMapping.hash === mappingHash && (previous || currentMapping.used);
    mapping = keep ? currentMapping : { revision: randomHex(16), parent_revision: currentMapping?.revision || "", parent_jti: currentMapping?.jti || "", request_revision: previous?.mapping_revision || "", request_jti: previous?.jti || "", hash: mappingHash, jti, used: !!sourceState.stored_value && (!currentMapping || currentMapping.used), date_basis: parsed.date_basis, requested_year: Number(month.slice(0, 4)) };
    if (!keep) {
      assertSettingsLeaseFresh(previewLease);
      sourceState = await changeMyImportSourceState(env, selected.id, sourceHash, sourceStateKey, { state: "preview", jti, rows: [], mapping }, sourceState);
    }
  }
  const payload = {
    v: 1,
    exp: Math.floor(Date.now() / 1000) + 30 * 60,
    jti,
    source_hash: sourceHash,
    source_state_key: sourceStateKey,
    ...(mapping ? { mapping_revision: mapping.revision, mapping_hash: mapping.hash, mapping_locked: mapping.used } : {}),
    duplicate_basis: duplicateBasis,
    user_id: userId,
    household_id: selected.id,
    month,
    skip_duplicates: skipDuplicates,
    import_limit: importLimit,
    limited,
    parsed: parsedMeta,
    ready,
    outcomes: outcomes.slice(0, 160),
    reason_counts: myImportReasonCounts(outcomes),
  };
  const token = await makeMyImportPreviewToken(env, payload);
  if (token.length > 2 * 1024 * 1024) return mappingError("미리보기의 크기가 안전 한도를 넘었습니다. 긴 내용이나 행이 많은 원본은 파일을 나누어 다시 분석해 주세요. 거래는 저장하지 않았습니다.", 413);
  rememberMyImportSummary("my_import_preview", {
    total: parsed.total_rows,
    recognized: parsed.accepted.length,
    ready: ready.length,
    duplicate: Number(payload.reason_counts.duplicate || 0),
    limited,
    reasons: payload.reason_counts,
  });
  return myImportHtmlResponse(form, renderMyImportPreviewHtml({ env, selected, month, payload, token }));
  } finally { if (previewLease) await releaseOperationLease(env, previewLease); }
}

function importPreviewClientMain() {
  "use strict";
  var form = document.getElementById("myImportCommitForm");
  if (!form || form.dataset.abImportBound) return;
  form.dataset.abImportBound = "1";
  var picks = Array.from(form.querySelectorAll(".importPick"));
  var submit = document.getElementById("commitImport");
  var busy = false;
  function update() {
    var selected = picks.filter(function(pick) { return pick.checked; });
    var income = 0, expense = 0, review = 0;
    selected.forEach(function(pick) {
      var amount = Number(pick.dataset.amount || 0);
      if (pick.dataset.type === "income") income += amount;
      else expense += amount;
      if (pick.dataset.reviewNeeded === "1") review += 1;
    });
    document.getElementById("selectedImportCount").textContent = selected.length.toLocaleString("ko-KR") + "건 선택";
    document.getElementById("selectedImportIncome").textContent = income.toLocaleString("ko-KR") + "원";
    document.getElementById("selectedImportExpense").textContent = expense.toLocaleString("ko-KR") + "원";
    document.getElementById("selectedImportReview").textContent = review ? "선택한 항목 중 확인 필요 " + review + "건" : "선택한 항목에 추가 확인 표시가 없습니다.";
    if (submit) submit.disabled = busy || form.dataset.importStale === "1" || !selected.length;
  }
  picks.forEach(function(pick) { pick.addEventListener("change", update); });
  document.getElementById("selectAllImport").addEventListener("click", function() { picks.forEach(function(pick) { pick.checked = true; }); update(); });
  document.getElementById("clearImport").addEventListener("click", function() { picks.forEach(function(pick) { pick.checked = false; }); update(); });
  Array.from(form.querySelectorAll(".importTypePick")).forEach(function(select) {
    select.addEventListener("change", function() {
      var pick = form.querySelector('.importPick[value="' + select.getAttribute("data-row") + '"]');
      if (pick) pick.dataset.type = select.value === "income" ? "income" : "expense";
      update();
    });
  });
  var reviewButton = document.getElementById("reviewImportRows");
  if (reviewButton) reviewButton.addEventListener("click", function() {
    var onlyReview = reviewButton.getAttribute("aria-pressed") !== "true";
    reviewButton.setAttribute("aria-pressed", onlyReview ? "true" : "false");
    reviewButton.textContent = onlyReview ? "모든 후보 보기" : "확인 필요한 행 보기";
    picks.forEach(function(pick) { pick.closest("tr").hidden = onlyReview && pick.dataset.reviewNeeded !== "1"; });
  });
  form.addEventListener("submit", function(event) {
    if (busy || !picks.some(function(pick) { return pick.checked; })) { event.preventDefault(); return; }
    busy = true;
    if (submit) { submit.disabled = true; submit.setAttribute("aria-busy", "true"); submit.textContent = "선택 항목 저장 중…"; }
  });
  function shown() {
    busy = false;
    if (submit) { submit.removeAttribute("aria-busy"); submit.textContent = "선택한 항목 저장"; }
    update();
  }
  window.addEventListener("pageshow", shown);
  form.addEventListener("ab:import-preview-dispose", function() { window.removeEventListener("pageshow", shown); }, { once: true });
  update();
}

function myImportLocationLabel(entry = {}) {
  const location = entry.source_location;
  if (!location?.start_line) return `${Number(entry.row_number || 0)}번 기록`;
  return `${location.start_line}${location.end_line > location.start_line ? `~${location.end_line}` : ""}행 · 표 ${Number(location.section || 1)}`;
}

function myImportBasisNotice(parsed = {}, limited = 0) {
  const basis = parsed.date_basis;
  const dateNotice = basis ? `<p class="notice" id="importDateBasis">기준일 ${escapeHtml(basis.reference_date)} · 연도 없는 날짜는 ${basis.mode === "file" ? "파일에 명시한" : basis.mode === "selected" ? "선택한" : "현재 기본"} ${Number(basis.year)}년을 기준으로 읽었습니다.${basis.mode === "default" ? " 183일 넘게 뒤인 월일은 전년으로 보정합니다." : ""}</p>` : "";
  const incomplete = parsed.analysis_complete === false ? `<p class="notice" id="importIncomplete">전체 입력의 분석이 완료되지 않았습니다.${parsed.unprocessed_rows ? ` 뒤 ${Number(parsed.unprocessed_rows)}행은 분석하지 않았습니다.` : " 제외 사유에 표시한 오류 구간과 뒤 입력을 확인해 주세요."}${parsed.total_rows_known === false ? " 전체 행 수는 확정하지 않았습니다." : ""}</p>` : "";
  return `${dateNotice}${incomplete}${limited ? `<p class="notice">중복을 제외한 저장 후보 중 ${Number(limited)}행은 이번 저장 한도를 넘었습니다. 이번 묶음을 저장한 뒤 같은 파일을 다시 분석해 다음 묶음을 확인해 주세요.</p>` : ""}`;
}

function renderMyImportPreviewHtml({ env, selected, month, payload = {}, token = "", error = "" }) {
  const ready = safeArray(payload.ready);
  const outcomes = safeArray(payload.outcomes);
  const reasonCounts = safeObject(payload.reason_counts);
  const duplicate = Number(reasonCounts.duplicate || 0);
  const income = ready.filter((entry) => entry.row?.type === "income").reduce((sum, entry) => sum + Number(entry.row?.amount || 0), 0);
  const expense = ready.filter((entry) => entry.row?.type !== "income").reduce((sum, entry) => sum + Number(entry.row?.amount || 0), 0);
  // V22.9.159 D1: ‘N건 선택’·‘선택한 수입·지출’ 의 처음 값은 처음에 체크된 행(확인 필요가 아닌 행)만 더한다 — 화면 스크립트가 그리는 값·기본 선택 그대로 저장한 결과와
  // 같다. 예전에는 저장 후보 전체를 적어, 확인 필요로 체크를 푼 행(구분 충돌·음수 환불 등)이 스크립트 전·스크립트 없는 화면에서 ‘선택한’ 합계에 들어 있었다.
  const selectedReadyV229159 = ready.filter((entry) => !entry.needs_confirmation);
  const selectedIncomeV229159 = selectedReadyV229159.filter((entry) => entry.row?.type === "income").reduce((sum, entry) => sum + Number(entry.row?.amount || 0), 0);
  const selectedExpenseV229159 = selectedReadyV229159.filter((entry) => entry.row?.type !== "income").reduce((sum, entry) => sum + Number(entry.row?.amount || 0), 0);
  const back = `/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}`;
  const rows = ready.map((entry) => {
    const row = safeObject(entry.row);
    const reviewNeeded = entry.needs_confirmation === true || safeArray(entry.warnings).length > 0 || /취소|환불|승인취소|cancel|refund/i.test([entry.raw, row.memo].join(" "));
    const warning = safeArray(entry.warnings).map((item) => `<small>${escapeHtml(item)}</small>`).join("");
    return `<tr${reviewNeeded ? ' class="importReviewRow"' : ""}><td data-label="선택"><label class="importPickTarget"><input class="importPick" type="checkbox" name="selected_rows" value="${Number(entry.row_number || 0)}" data-amount="${Number(row.amount || 0)}" data-type="${row.type === "income" ? "income" : "expense"}" data-review-needed="${reviewNeeded ? "1" : "0"}"${entry.needs_confirmation ? "" : " checked"} aria-label="${escapeHtml(myImportLocationLabel(entry))} 저장 선택${reviewNeeded ? " · 확인 필요" : ""}"/></label></td><td data-label="행">${escapeHtml(myImportLocationLabel(entry))}</td><td data-label="날짜">${escapeHtml(row.transaction_date || "-")}</td><td data-label="구분"><select class="importTypePick" name="row_type_${Number(entry.row_number || 0)}" data-row="${Number(entry.row_number || 0)}" aria-label="${escapeHtml(myImportLocationLabel(entry))} 구분"><option value="expense"${row.type === "income" ? "" : " selected"}>지출</option><option value="income"${row.type === "income" ? " selected" : ""}>수입</option></select></td><td data-label="금액">${numberWithCommas(row.amount || 0)}원</td><td data-label="지출자">${escapeHtml(entry.spender_name || "-")}</td><td data-label="분류·내용">${escapeHtml(row.category || "-")}<small>${escapeHtml(row.memo || "-")}</small>${reviewNeeded ? '<small class="importReviewBadge">확인 필요 · 취소·환불 또는 보정 내용을 확인하세요.</small>' : ""}</td><td data-label="결제수단·보정">${escapeHtml(row.payment_method || "-")}${warning}</td></tr>`;
  }).join("") || `<tr><td colspan="8">저장 가능한 행이 없습니다. 제외 사유를 확인해 원본의 해당 행만 수정해 주세요.</td></tr>`;
  const rejectedRows = outcomes.slice(0, 40).map((item) => `<tr><td>${escapeHtml(myImportLocationLabel(item))}</td><td><b>${escapeHtml(item.reason || "제외")}</b><small>${escapeHtml(item.suggestion || "")}</small></td><td>${escapeHtml(item.raw || "-")}</td></tr>`).join("") || `<tr><td colspan="3">제외된 행이 없습니다.</td></tr>`;
  const mappings = safeArray(payload.parsed?.mappings).map((item) => `<span>${escapeHtml(item.source || "-")} → <b>${escapeHtml(item.label || item.field || "-")}</b></span>`).join("") || "제목 행 없이 자연어·행 위치를 기준으로 분석했습니다.";
  // V22.9.37 감사 T10·D6: 추론한 부호 규칙과 두 자리 연도 해석을 미리보기에 밝힌다. 구분은 아래 표에서 행마다 바꿀 수 있다.
  const sign = safeObject(payload.parsed?.sign_convention);
  // V22.9.159 (Codex 처음 검토 21): 음수 행은 쪽에 따라 다르게 읽는다 — 지출 쪽(출금 칸·구분 없는 금액·구분 ‘지출’)은 취소·환불(수입), 수입 쪽(입금 칸·구분
  // ‘수입’)은 수입 취소·정정(지출). 예전 설명은 늘 ‘모두 취소·환불(수입)’ 이라 입금 −10,000원을 지출 정정으로 읽은 행과 어긋났다. 아래 표의 행을 그 행의
  // 안내 글(해석기가 행마다 남기는 예전 글)로 세어, 수입 정정 행이 있으면 행 판정대로 쓰고 없으면 예전 글 그대로다. 해석 결과는 바꾸지 않는다.
  // (Codex 재검토 21) 행 수도 아래 표의 고를 수 있는 행(ready — 중복·날짜 오류 등으로 빠진 행은 빼고)에서만 센다. 그런 행이 없으면 이 설명을 싣지 않는다.
  // 예전에는 해석기의 음수 행 수(sign.negative_rows)로 ‘취소·환불(수입)’ 을 적어, 빠진 수입 정정 행 하나와 정상 지출 8,000원만 남은 표에도 그 글이 떴다.
  const negativeRowsReadAsV229159 = (warningText) => ready.filter((entry) => safeArray(entry.warnings).includes(warningText)).length;
  const reversedRowsV229159 = negativeRowsReadAsV229159(IMPORT_INCOME_REVERSED_WARNING_V229159);
  const refundRowsV229159 = negativeRowsReadAsV229159(IMPORT_REFUND_WARNING_V229159);
  const negativeReadingV229159 = reversedRowsV229159 > 0
    ? (refundRowsV229159 > 0
      ? `음수 금액 가운데 지출 쪽 ${numberWithCommas(refundRowsV229159)}행은 취소·환불(수입)로, 수입 쪽 ${numberWithCommas(reversedRowsV229159)}행은 수입 취소·정정(지출)으로`
      : `음수 금액 ${numberWithCommas(reversedRowsV229159)}행은 수입 쪽이라 수입 취소·정정(지출)으로`)
    : `음수 금액 ${numberWithCommas(refundRowsV229159)}행은 취소·환불(수입)로`;
  const signNotice = sign.mode === "signed"
    ? `<p class="notice" id="importSignConvention">부호 규칙: 금액이 있는 ${numberWithCommas(sign.amount_rows || 0)}행 중 ${numberWithCommas(sign.negative_rows || 0)}행이 음수라 <b>음수 = 지출, 양수 = 수입</b>으로 읽었습니다. ${sign.unsure ? "다만 이 규칙이 맞는지 정하지 못해 확인할 행으로 두었습니다. " : ""}아래 표의 구분을 행마다 바꿀 수 있습니다.</p>`
    : refundRowsV229159 + reversedRowsV229159 > 0 ? `<p class="notice" id="importSignConvention">부호 규칙: ${negativeReadingV229159} 읽고 확인 필요로 표시했습니다. 아래 표의 구분을 행마다 바꿀 수 있습니다.</p>` : "";
  const twoDigitNotice = Number(payload.parsed?.two_digit_year_rows || 0) > 0 ? `<p class="notice" id="importTwoDigitYear">두 자리 연도 날짜(예: 10/12/25) ${numberWithCommas(payload.parsed.two_digit_year_rows)}행은 월/일/연도 순서로 읽었습니다. 날짜 열을 확인해 주세요.</p>` : "";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><meta name="robots" content="noindex,nofollow"/><title>${escapeHtml(appName(env))} · 가져오기 미리보기</title><style>${myNavCss()}*,*:before,*:after{box-sizing:border-box}body{margin:0;background:#f6f7fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1240px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:26px;padding:21px;margin:13px 0;box-shadow:0 12px 32px rgba(15,23,42,.06)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#1d4ed8));color:#fff}.hero p{color:#dbeafe;line-height:1.6}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:9px}.metric{background:#fff;border:1px solid #e5e7eb;border-radius:19px;padding:14px}.metric span{display:block;color:#64748b;font-size:12px;font-weight:900}.metric b{display:block;font-size:23px;margin-top:4px}.notice,.error{border-radius:16px;padding:12px;line-height:1.6}.notice{background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a}.error{background:#fef2f2;border:1px solid #fecaca;color:#991b1b}.mapping{display:flex;flex-wrap:wrap;gap:7px}.mapping span{background:#f8fafc;border:1px solid #e5e7eb;border-radius:999px;padding:7px 10px;font-size:12px}.toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0}.btn,button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;border:0;border-radius:14px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 14px;cursor:pointer}.soft{background:#eef2f7;color:#111827}.tableWrap{overflow:auto;border:1px solid #e5e7eb;border-radius:17px}table{width:100%;border-collapse:collapse;min-width:860px}th,td{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left;vertical-align:top;font-size:13px}td small{display:block;color:#64748b;line-height:1.45;margin-top:4px}.importPick{width:22px;height:22px}.importTypePick{min-height:36px;border:1px solid #cbd5e1;border-radius:10px;padding:4px 8px;font:inherit;background:#fff;color:#111827}button:disabled{opacity:.55;cursor:not-allowed}@media(max-width:760px){.wrap{padding:12px}.hero{border-radius:22px}.metrics{grid-template-columns:1fr 1fr}.card{padding:16px}.btn,button{width:100%}}</style></head><body class="abImportPreview"><main class="wrap"><div class="appLayout">${renderMySideNav(selected, selected.role, month, "backup")}<div class="pageMain"><section class="hero"><h1>저장 전 미리보기</h1><p>${escapeHtml(selected.name || "가계부")}에 저장될 후보를 확인하고 필요한 행만 선택하세요. 아직 거래는 저장되지 않았습니다.</p></section>${error ? `<div class="error">${escapeHtml(error)}</div>` : ""}${renderMyImportSourceReselect(selected, month, payload)}<div id="myImportWorkspace">${renderMyImportMappingEditor(payload)}<section class="metrics"><div class="metric"><span>원본 행</span><b>${numberWithCommas(payload.parsed?.total_rows || 0)}</b></div><div class="metric"><span>인식 행</span><b>${numberWithCommas(payload.parsed?.accepted_count || 0)}</b></div><div class="metric"><span>저장 후보</span><b>${numberWithCommas(ready.length)}</b></div><div class="metric"><span>중복 제외</span><b>${numberWithCommas(duplicate)}</b></div><div class="metric"><span>저장 후보 전체 수입</span><b>${numberWithCommas(income)}원</b></div><div class="metric"><span>저장 후보 전체 지출</span><b>${numberWithCommas(expense)}원</b></div></section><section class="card"><h2>인식 기준</h2><div class="mapping">${mappings}</div>${signNotice}${twoDigitNotice}${myImportBasisNotice(payload.parsed, payload.limited)}<p class="notice"><b>안전 확인 단계</b><br/>체크한 행만 저장합니다. 이 미리보기는 30분 뒤 만료되며, 저장 직전에 중복과 권한을 다시 확인합니다.</p></section><form id="myImportCommitForm" method="post" action="/my/import"><input type="hidden" name="import_action" value="commit"/><input type="hidden" name="household_id" value="${escapeHtml(selected.id)}"/><input type="hidden" name="month" value="${escapeHtml(month)}"/><input type="hidden" name="import_token" value="${escapeHtml(token)}"/><section class="card"><h2>저장할 행 선택</h2><div class="toolbar"><button id="selectAllImport" type="button" class="soft">전체 선택</button><button id="clearImport" type="button" class="soft">전체 해제</button><button id="reviewImportRows" type="button" class="soft" aria-pressed="false">확인 필요한 행 보기</button><b id="selectedImportCount" aria-live="polite">${numberWithCommas(selectedReadyV229159.length)}건 선택</b></div><div class="tableWrap"><table><thead><tr><th>선택</th><th>행</th><th>날짜</th><th>구분</th><th>금액</th><th>지출자</th><th>분류·내용</th><th>결제수단·보정</th></tr></thead><tbody>${rows}</tbody></table></div><section class="importSelectionSummary" aria-label="선택한 항목의 저장 예정 금액"><div><span>선택한 수입</span><b id="selectedImportIncome">${numberWithCommas(selectedIncomeV229159)}원</b></div><div><span>선택한 지출</span><b id="selectedImportExpense">${numberWithCommas(selectedExpenseV229159)}원</b></div><p id="selectedImportReview" role="status"></p><small>선택한 행 기준입니다. 저장 직전 중복 검사를 거치면 실제 저장 건수와 금액이 줄어들 수 있습니다. 확인 필요 필터를 바꿔도 선택은 유지됩니다.</small></section><div class="toolbar"><button id="commitImport" type="submit"${ready.length ? "" : " disabled"}>선택한 항목 저장</button><a class="btn soft" href="${escapeHtml(back)}">취소하고 돌아가기</a></div></section></form><section class="card"><h2>제외된 행과 이유</h2><div class="tableWrap"><table><thead><tr><th>행</th><th>이유 / 해결 방법</th><th>원본 미리보기</th></tr></thead><tbody>${rejectedRows}</tbody></table></div>${outcomes.length > 40 ? `<p class="notice">처음 40행만 표시했습니다. 전체 사유 건수는 분석 결과에 반영되어 있습니다.</p>` : ""}</section></div></div></div></main><script>(${myBackupImportClientMain.toString()})();(${importMappingClientMain.toString()})(${importPreviewClientMain.toString()});</script></body></html>`;
}

function renderMyImportResultHtml({ env, selected, month, parsed, outcomes = [], acceptedWarnings = [], imported = 0, duplicate = 0, failed = 0, unknown = 0, limited = 0, importLimit = 120, selectedCount = 0 }) {
  const ignoredCodes = new Set(["preamble", "repeated_header", "summary_row"]);
  const ignored = outcomes.filter((item) => ignoredCodes.has(item.reason_code)).length;
  const notRecognized = outcomes.filter((item) => !ignoredCodes.has(item.reason_code) && !["duplicate", "over_limit", "write_failed", "write_unknown"].includes(item.reason_code)).length;
  const reasonCounts = Object.create(null);
  for (const item of outcomes) reasonCounts[item.reason_code] = (reasonCounts[item.reason_code] || 0) + 1;
  const reasonSummary = Object.entries(reasonCounts).map(([code, count]) => {
    const guide = IMPORT_REJECTION_GUIDE[code] || IMPORT_REJECTION_GUIDE.unsupported_row;
    return `<li><b>${escapeHtml(guide[0])}</b><span>${numberWithCommas(count)}행</span></li>`;
  }).join("") || `<li><b>제외된 행 없음</b><span>0행</span></li>`;
  const outcomeRows = outcomes.slice(0, 160).map((item) => `<tr><td>${escapeHtml(myImportLocationLabel(item))}</td><td><b>${escapeHtml(item.reason)}</b><small>${escapeHtml(item.suggestion)}</small></td><td>${escapeHtml(item.raw || "-")}</td></tr>`).join("") || `<tr><td colspan="3">인식하지 못하거나 제외한 행이 없습니다.</td></tr>`;
  const mappingRows = safeArray(parsed.mappings).map((item) => `<tr><td>${escapeHtml(item.source || "-")}</td><td>→</td><td><b>${escapeHtml(item.label || item.field || "-")}</b></td></tr>`).join("") || `<tr><td colspan="3">제목 행 없이 자연어·행 위치를 기준으로 분석했습니다.</td></tr>`;
  const warningRows = acceptedWarnings.slice(0, 100).map((item) => `<tr><td>${escapeHtml(myImportLocationLabel(item))}</td><td>${item.warnings.map((warning) => `<span>${escapeHtml(warning)}</span>`).join("")}</td><td>${escapeHtml(item.raw || "-")}</td></tr>`).join("") || `<tr><td colspan="3">자동 보정 주의사항이 없습니다.</td></tr>`;
  const back = `/my/backup?household_id=${encodeURIComponent(selected.id)}&month=${encodeURIComponent(month)}`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><meta name="robots" content="noindex,nofollow"/><title>${escapeHtml(appName(env))} · 가져오기 결과</title><style>${myNavCss()}*,*:before,*:after{box-sizing:border-box}body{margin:0;background:#f6f7fb;color:#111827;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif}.wrap{max-width:1240px;margin:0 auto;padding:16px}.hero,.card{background:#fff;border:1px solid #e5e7eb;border-radius:26px;padding:21px;margin:13px 0;box-shadow:0 12px 32px rgba(15,23,42,.06)}.hero{background:linear-gradient(135deg,#111827,var(--ab12-action,#0f766e));color:#fff}.hero p{color:#ccfbf1;line-height:1.6}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:9px}.metric{background:#fff;border:1px solid #e5e7eb;border-radius:19px;padding:14px}.metric span{display:block;color:#64748b;font-size:12px;font-weight:900}.metric b{display:block;font-size:24px;margin-top:4px}.ok b{color:#166534}.warn b{color:#9a3412}.bad b{color:#b91c1c}.meta{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:16px;padding:12px;line-height:1.6}.reasonList{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}.reasonList li{display:flex;justify-content:space-between;gap:8px;border:1px solid #e5e7eb;border-radius:15px;padding:11px}.reasonList span{color:#64748b}.tableWrap{overflow:auto;border:1px solid #e5e7eb;border-radius:17px}table{width:100%;border-collapse:collapse;min-width:760px}th,td{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left;vertical-align:top;font-size:13px}td small,td span{display:block;color:#64748b;line-height:1.5;margin-top:4px}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;border-radius:14px;background:#111827;color:#fff;text-decoration:none;font-weight:1000;padding:0 14px}.soft{background:#eef2f7;color:#111827}.notice{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:16px;padding:12px;line-height:1.6}@media(max-width:760px){.wrap{padding:12px}.hero{border-radius:22px}.metrics{grid-template-columns:1fr 1fr}.card{padding:16px}table{min-width:680px}.btn{width:100%;margin:4px 0}}</style></head><body><main class="wrap"><div class="appLayout">${renderMySideNav(selected, selected.role, month, "backup")}<div class="pageMain" data-import-unknown="${Number(unknown || 0)}"><section class="hero"><h1>가져오기 결과</h1><p>${escapeHtml(selected.name || "가계부")} · ${escapeHtml(parsed.format === "table" ? "제목이 있는 표" : parsed.format === "headerless_table" ? "제목 없는 표" : "자연어 목록")} · ${escapeHtml(parsed.delimiter || "자연어")}로 인식했습니다.</p><p><a class="btn soft" href="${escapeHtml(back)}">백업·가져오기로 돌아가기</a></p></section><section class="metrics"><div class="metric"><span>선택한 행</span><b>${numberWithCommas(selectedCount || imported + duplicate + failed)}</b></div><div class="metric ok"><span>저장 완료</span><b>${numberWithCommas(imported)}</b></div><div class="metric warn"><span>중복 제외</span><b>${numberWithCommas(duplicate)}</b></div><div class="metric"><span>설명·합계 제외</span><b>${numberWithCommas(ignored)}</b></div><div class="metric bad"><span>미인식</span><b>${numberWithCommas(notRecognized)}</b></div><div class="metric bad"><span>저장 안 됨</span><b>${numberWithCommas(failed)}</b></div><div class="metric warn"><span>확인 필요</span><b>${numberWithCommas(unknown)}</b></div><div class="metric warn"><span>처리 한도 초과</span><b>${numberWithCommas(limited)}</b></div></section><section class="card"><h2>분석 기준</h2><div class="meta">원본 ${numberWithCommas(parsed.total_rows || 0)}행 · 인식 가능 ${numberWithCommas(parsed.accepted_count || parsed.accepted?.length || 0)}행 · 1회 저장 한도 ${numberWithCommas(importLimit)}행${parsed.header_row ? ` · 제목 행 ${numberWithCommas(parsed.header_row)}번째` : " · 제목 행 없음"}</div><p class="notice"><b>원본 파일은 수정하지 않았습니다.</b><br/>저장하지 못한 행은 아래 원인과 수정 방법을 확인한 뒤 해당 행만 다시 가져오면 됩니다. 중복 제외 행도 새 기록으로 만들지 않았습니다.</p></section><section class="card"><h2>인식한 행 제목</h2><div class="tableWrap"><table><thead><tr><th>원본 제목</th><th></th><th>인식 필드</th></tr></thead><tbody>${mappingRows}</tbody></table></div></section><section class="card"><h2>제외·미인식 사유 요약</h2><ul class="reasonList">${reasonSummary}</ul></section><section class="card"><h2>행별 원인과 수정 방법</h2><div class="tableWrap"><table><thead><tr><th>행</th><th>이유 / 해결 방법</th><th>원본 미리보기</th></tr></thead><tbody>${outcomeRows}</tbody></table></div>${outcomes.length > 160 ? `<p class="notice">화면에는 처음 160행만 표시했습니다. 같은 사유 ${numberWithCommas(outcomes.length - 160)}행은 요약에 포함되어 있습니다.</p>` : ""}</section><section class="card"><h2>저장했지만 자동 보정한 행</h2><div class="tableWrap"><table><thead><tr><th>행</th><th>보정 내용</th><th>원본 미리보기</th></tr></thead><tbody>${warningRows}</tbody></table></div></section><section class="card"><a class="btn" href="${escapeHtml(back)}">다른 파일 가져오기</a> <a class="btn soft" href="/app?month=${encodeURIComponent(month)}&household_id=${encodeURIComponent(selected.id)}&feed=all#feed">가져온 기록 확인</a></section></div></div></main><script>try{history.replaceState(null,"",${JSON.stringify(back)});}catch(e){}</script></body></html>`;
}
async function reconcileImportedTransactionIds(env, householdId, expectedRows = []) {
  const found = new Set();
  const expected = new Map(expectedRows.map(row => [String(row.id), myImportStoredValue(row)]));
  const clean = [...expected.keys()].filter(Boolean);
  for (let i = 0; i < clean.length; i += 80) {
    const params = new URLSearchParams({ select: "*", household_id: `eq.${householdId}`, id: `in.(${clean.slice(i, i + 80).join(",")})`, limit: "80" });
    const rows = await supabase(env, `/rest/v1/transactions?${params}`, { method: "GET" });
    if (!Array.isArray(rows)) throw new Error("import_reconcile_invalid");
    for (const row of rows) if (expected.get(String(row.id)) === myImportStoredValue(row)) found.add(String(row.id));
  }
  return found;
}

// Only error renders carry the id back (normal home renders add 0 bytes).
function abEchoQuickRequestId(url, err, html) {
  const rid = abTransactionRequestId(url.searchParams.get("rid"));
  if (!rid || !err) return html;
  return String(html).replace(/<input type="hidden" name="raw_text" id="rawTextInput"\/?>/, (m) => `<input type="hidden" name="request_id" value="${rid}">${m}`);
}

// @build:exports-start
export {
  abEchoQuickRequestId, decodeImportUploadBytes, handleMyBackupCsv, handleMyBackupPage,
  handleMyImport, householdMyImportSources, importPreviewClientMain,
  myImportDeterministicTransactionId, myImportReasonCounts, myImportStoredValue,
  prepareMyImportEntry, reconcileImportedTransactionIds, renderMyImportPreviewHtml,
  renderMyImportResultHtml,
};
// @build:exports-end
