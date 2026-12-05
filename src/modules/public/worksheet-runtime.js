// @build:imports-start
import {
  GROUP_SETTLEMENT_SPEC_V229147, groupSettlementComputeV229147,
} from "./group-settlement-v229147.js";
import {
  GROUP_SETTLEMENT_CSS_V229147, groupSettlementClientV229147,
} from "./group-settlement-client-v229147.js";
import { worksheetComputeV229106 } from "./worksheet-calculations.js";
import {
  GROUP_TREASURER_WORKSHEET, PUBLIC_ALL_CALCULATORS_V229139, PUBLIC_ARTICLE_CHARTS_V229139,
  PUBLIC_ARTICLE_CTA_MAP_V229139, PUBLIC_MINI_CALCULATORS_V229139, PUBLIC_WORKSHEETS_V229106,
  PUBLIC_WORKSHEET_ASSET_PREVIOUS_VERSIONS_V229107, PUBLIC_WORKSHEET_ASSET_VERSION_V229107,
  publicWorksheetPathV229106,
} from "./worksheet-pages.js";
import { AB_HISTORICAL_WORKSHEETS_V229160 } from "../assets/historical-runtime-assets.js";
import { escapeHtml } from "../domain/transactions-core.js";
// @build:imports-end

function worksheetClientV229106(slug, spec, calculate) {
  const form = document.getElementById("worksheet-form");
  const output = document.getElementById("worksheet-result");
  const status = document.getElementById("worksheet-status");
  const exportButton = document.getElementById("worksheet-export");
  let last = null;
  const element = (tag, text) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; };
  const field = (schema, value, prefix) => {
    const [key, title, type, options] = schema;
    const label = element("label");
    label.append(element("span", title));
    const node = element(type === "select" ? "select" : "input");
    if (type !== "select") { node.type = type; if (type === "number") node.step = "1"; if (type === "text") node.maxLength = 500; }
    else for (const [v, title] of options) { const option = element("option", title); option.value = v; node.append(option); }
    node.name = key; node.id = prefix + "-" + key; node.value = String(value ?? "");
    label.htmlFor = node.id; label.append(node); return label;
  };
  // V22.9.107 D-4: 입력을 고치면 이전 결과를 지우지 않고 ‘변경 전 결과’ 로 흐리게 남긴다(숫자를 조정하며 비교할 수 있게). CSV 저장은 다시 계산할 때까지 막는다.
  const printButton = document.getElementById("worksheet-print");
  const resetButton = document.getElementById("worksheet-reset");
  let shareControls;
  const invalidate = () => { last = null; printButton.disabled = true; exportButton.disabled = true; if (output.childElementCount) output.dataset.stale = "1"; if (shareControls) shareControls.disabled = true; status.textContent = "입력값이 바뀌었습니다. 아래 결과는 바꾸기 전 값입니다. ‘결과 계산’을 눌러 다시 확인해 주세요."; };
  let sequence = 0;
  const addRow = (group, holder, row = {}) => {
    if (holder.children.length >= (group.max || 100)) { status.textContent = `최대 ${group.max || 100}행까지 입력할 수 있습니다.`; return; }
    const box = element("fieldset"); box.dataset.row = "true";
    box.append(element("legend", group.label + " 입력"));
    const grid = element("div"); grid.className = "fields";
    for (const column of group.columns) grid.append(field(column, row[column[0]] ?? (column[2] === "select" ? column[3][0][0] : ""), "row-" + sequence));
    sequence++;
    const remove = element("button", "이 행 삭제"); remove.type = "button"; remove.className = "secondary";
    remove.addEventListener("click", () => { box.remove(); invalidate(); });
    box.append(grid, remove); holder.append(box);
  };
  const read = () => {
    const input = { settings: Object.create(null) };
    for (const node of form.querySelectorAll("#worksheet-settings input, #worksheet-settings select")) input.settings[node.name] = node.value;
    for (const group of spec.groups) input[group.key] = [...form.querySelector(`[data-group="${group.key}"]`).children].map((box) => {
      const row = Object.create(null); for (const node of box.querySelectorAll("input,select")) row[node.name] = node.value; return row;
    });
    return input;
  };
  const run = () => {
    output.replaceChildren(); delete output.dataset.stale; last = null; printButton.disabled = true; exportButton.disabled = true;
    try {
      const input = read(), result = calculate(slug, input);
      for (const data of result.tables) {
        const region = element("div"); region.className = "table-scroll"; region.tabIndex = 0; region.setAttribute("role", "region"); region.setAttribute("aria-label", data.caption);
        const table = element("table"); table.append(element("caption", data.caption));
        const head = element("thead"), row = element("tr"); for (const title of data.headers) { const th = element("th", title); th.scope = "col"; row.append(th); } head.append(row); table.append(head);
        const body = element("tbody");
        for (const values of data.rows) { const tr = element("tr"); values.forEach((value, i) => { const cell = element(i ? "td" : "th", typeof value === "number" ? value.toLocaleString("ko-KR", { maximumFractionDigits: 2 }) : String(value)); if (!i) cell.scope = "row"; tr.append(cell); }); body.append(tr); }
        table.append(body); region.append(table); output.append(region);
      }
      for (const note of result.notes) output.append(element("p", note));
      if (result.shareText) {
        const label = element("label", "단톡방에 공유할 결산 문구");
        const summary = element("textarea");
        summary.readOnly = true; summary.rows = result.shareText.split("\n").length; summary.value = result.shareText;
        label.append(summary);
        shareControls = element("fieldset");
        shareControls.className = "group-summary";
        shareControls.append(element("legend", "결산 공유"));
        const copyButton = element("button", "결산 문구 복사"); copyButton.type = "button";
        copyButton.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(summary.value);
            if (last?.result === result) status.textContent = "결산 문구를 복사했어요. 보낼 단톡방에 붙여 넣으세요.";
          } catch {
            if (last?.result !== result) return;
            summary.focus(); summary.select();
            status.textContent = "결산 문구를 선택했어요. 기기의 복사 기능을 사용해 주세요.";
          }
        });
        shareControls.append(label, copyButton);
        output.append(shareControls);
      }
      last = { input, result }; printButton.disabled = false; exportButton.disabled = false;
      status.textContent = "계산했습니다. 결과와 처리 이유를 확인하고 필요한 경우 CSV로 저장하세요.";
    } catch (error) { status.textContent = error.message || "입력값을 확인해 주세요."; }
  };
  let example = spec.example;
  const reset = () => {
    form.replaceChildren();
    const settings = element("div"); settings.id = "worksheet-settings"; settings.className = "fields";
    for (const schema of spec.fields) settings.append(field(schema, example.settings[schema[0]], "setting"));
    form.append(settings);
    for (const group of spec.groups) {
      const section = element("section"); section.append(element("h3", group.label));
      const holder = element("div"); holder.dataset.group = group.key;
      for (const row of example[group.key]) addRow(group, holder, row);
      const add = element("button", "행 추가"); add.type = "button"; add.className = "secondary";
      add.addEventListener("click", () => { addRow(group, holder); invalidate(); });
      section.append(holder, add); form.append(section);
    }
    const submit = element("button", "결과 계산"); submit.type = "submit"; form.append(submit); run();
  };
  form.addEventListener("submit", (event) => { event.preventDefault(); run(); });
  form.addEventListener("input", invalidate);
  form.addEventListener("change", invalidate);
  let exampleSelect;
  if (spec.otherExamples?.length) {
    const label = element("label", "비교할 예제 ");
    exampleSelect = element("select");
    for (const title of [spec.exampleLabel, ...spec.otherExamples.map((e) => e.label)]) exampleSelect.append(element("option", title));
    exampleSelect.addEventListener("change", () => {
      example = spec.otherExamples[exampleSelect.selectedIndex - 1]?.input || spec.example;
      reset();
    });
    label.append(exampleSelect);
    form.before(label);
  }
  resetButton.addEventListener("click", () => {
    if (exampleSelect) exampleSelect.selectedIndex = 0;
    example = spec.example;
    reset();
  });
  printButton.addEventListener("click", () => { if (last) window.print(); });
  exportButton.addEventListener("click", () => {
    if (!last) return;
    const exportValue = (schema, value) => schema[2] === "select" ? schema[3].find((option) => option[0] === value)?.[1] || value : schema[2] === "number" && value !== "" ? Number(value) : value;
    const rows = [[spec.title], ["예제를 바꿔 계산한 결과입니다. 입력과 계산 조건을 함께 보관하세요."], ["설정", "입력값"], ...spec.fields.map((schema) => [schema[1], exportValue(schema, last.input.settings[schema[0]])])];
    for (const group of spec.groups) rows.push([], [group.label], group.columns.map((c) => c[1]), ...last.input[group.key].map((r) => group.columns.map((c) => exportValue(c, r[c[0]]))));
    for (const table of last.result.tables) rows.push([], [table.caption], table.headers, ...table.rows);
    rows.push([], ...last.result.notes.map((n) => [n]));
    const cell = (value) => { let text = String(value ?? ""); if (typeof value !== "number" && /^[\s]*[=+@-]/.test(text)) text = "'" + text; return '"' + text.replace(/"/g, '""') + '"'; };
    const url = URL.createObjectURL(new Blob(["\ufeff", rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = element("a"); a.href = url; a.download = slug + "-result.csv"; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  reset();
  resetButton.disabled = false;
}

function renderPublicWorksheetV229106(slug, spec) {
  const json = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
  const title = escapeHtml(spec.title);
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'"><title>${title} · 말해가계부</title><style>
  :root{color-scheme:light dark;--bg:#f6f7f9;--surface:#fff;--text:#172337;--muted:#4d596a;--line:#cbd2dc;--accent:#1d4e9e}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:17px/1.7 system-ui,-apple-system,sans-serif}main{max-width:980px;margin:auto;padding:28px 20px 70px}h1{font-size:clamp(1.7rem,5vw,2.5rem);line-height:1.3;margin:26px 0 18px;word-break:keep-all}h2{font-size:1.3rem;margin:36px 0 16px}p{max-width:72ch}a{color:var(--accent);text-underline-offset:4px}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:16px}fieldset{min-width:0;margin:14px 0;padding:16px;border:1px solid var(--line);border-radius:8px;background:var(--surface)}legend{padding:0 6px;font-weight:650}label{display:flex;flex-direction:column;gap:6px;font-size:15px}input,select{font:inherit;font-size:17px;color:var(--text);background:var(--surface);min-height:46px;width:100%;border:1px solid var(--line);border-radius:6px;padding:8px;caret-color:var(--accent)}button{font:inherit;font-weight:650;min-height:46px;padding:9px 17px;margin:14px 8px 0 0;border:1px solid var(--accent);border-radius:7px;background:var(--accent);color:#fff;cursor:pointer}button.secondary{background:var(--surface);color:var(--accent)}button:disabled{opacity:.55;cursor:not-allowed}button:hover:not(:disabled){filter:brightness(.92)}:focus-visible{outline:3px solid var(--accent);outline-offset:3px}::selection{background:#c9dbff;color:#102b58}.table-scroll{overflow:auto;max-width:100%;margin:24px 0}table{border-collapse:collapse;width:100%;background:var(--surface);font-variant-numeric:tabular-nums}caption{text-align:left;font-weight:700;margin:0 0 12px}th,td{border-bottom:1px solid var(--line);padding:10px 14px;text-align:left;vertical-align:top;min-width:100px}th{font-weight:650}#worksheet-status{font-weight:650;min-height:2em;margin-top:24px}#worksheet-result[data-stale="1"]::before{content:"입력값을 바꾸기 전 결과입니다. ‘결과 계산’을 누르면 새 결과로 바뀝니다.";display:block;font-weight:650;color:var(--muted);margin:0 0 8px}#worksheet-result[data-stale="1"] .table-scroll,#worksheet-result[data-stale="1"] p{opacity:.55}.meta{color:var(--muted);font-size:15px}.top{font-size:15px;color:var(--muted);word-break:keep-all}.foot{margin-top:44px;padding-top:16px;border-top:1px solid var(--line);font-size:14px;color:var(--muted);word-break:keep-all}.actions{display:flex;flex-wrap:wrap;gap:4px}details{margin:24px 0}summary{cursor:pointer;font-weight:650}@media(max-width:640px){.fields{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}fieldset{padding:12px}label{font-size:14px}input,select{font-size:16px;padding:8px 6px}th,td{min-width:72px;padding:8px 10px}}@media(prefers-color-scheme:dark){:root{--bg:#141922;--surface:#1c2430;--text:#edf1f7;--muted:#c0cad8;--line:#566276;--accent:#9bc1ff}button{color:#101b2e}button.secondary{color:var(--accent)}}@media print{:root{color-scheme:light;--bg:#fff;--surface:#fff;--text:#000;--muted:#333;--line:#777;--accent:#000}body{background:#fff;color:#000}button,.actions,.foot{display:none}#worksheet-result[data-stale="1"] .table-scroll,#worksheet-result[data-stale="1"] p{opacity:1}fieldset{break-inside:avoid}.fields{grid-template-columns:repeat(2,minmax(0,1fr))}input,select{border:0;padding:0;min-height:0;background:#fff;color:#000}main{max-width:none;padding:0}.table-scroll{overflow:visible}table{font-size:10pt}th,td{min-width:0;padding:5px}a{color:#000}}
  </style></head><body><main><nav class="top" aria-label="현재 위치"><a href="https://malhaebook.com/">말해가계부</a> › <a href="https://malhaebook.com/articles">생활비 가이드 글</a> › <a href="https://malhaebook.com/${slug}">설명 글과 계산 근거로 돌아가기</a></nav><h1>${title}</h1><p>${escapeHtml(spec.outcome)}</p><p>${escapeHtml(spec.instruction)}</p><p class="meta">편집용 예제 · 2026-11-07 작성 · 도담 네트워크 운영팀<br>계산표는 이 브라우저 안에서만 작동합니다. 입력값은 서버 전송·광고·방문 분석·브라우저 저장소에 사용하지 않습니다. 새로고침하면 입력이 초기화되므로 필요한 결과는 CSV로 보관하세요.</p><details><summary>예제 결과와 확인할 예외</summary><ul>${spec.checks.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul></details><noscript><p>계산하려면 JavaScript가 필요합니다. 위 설명 글에서 원본 예제와 결과 표를 읽을 수 있습니다.</p></noscript><form id="worksheet-form" action="#" novalidate></form><p id="worksheet-status" role="status" aria-live="polite"></p><h2>계산 결과</h2><div id="worksheet-result"></div><div class="actions"><button type="button" id="worksheet-export" disabled>입력과 결과 CSV 저장</button><button type="button" class="secondary" id="worksheet-print">결과 인쇄</button><button type="button" class="secondary" id="worksheet-reset">예제로 되돌리기</button></div><p class="meta">이 자료는 합의와 검산을 돕는 별도 계산표입니다. 실제 거래 저장·송금·가입·구독 해지를 실행하지 않습니다. CSV에는 입력한 내용이 포함됩니다.</p><footer class="foot"><a href="https://malhaebook.com/${slug}">설명 글로 돌아가기</a> · <a href="https://malhaebook.com/articles">다른 생활비 글</a> · <a href="https://malhaebook.com/privacy">개인정보처리방침</a> · <a href="https://malhaebook.com/terms">이용약관</a> · <a href="https://malhaebook.com/contact">문의</a></footer></main><script>(${worksheetClientV229106.toString()})(${json(slug)},${json(spec)},${worksheetComputeV229106.toString()});</script></body></html>`;
}

function renderInlineWorksheetV229139(slug) {
  // V22.9.147: 모임 정산 계산기(/group-settlement)는 같은 화면 틀에 자기 계산 함수(group-settlement-v229147.js — 웹 정산
  // buildSettlementModel 과 같은 규칙)와 자기 브라우저 스크립트·CSS(group-settlement-client-v229147.js)를 쓴다. 아래 groupSettlement
  // 갈래는 이 쪽에서만 쓰이고, 다른 계산표 화면과 1년 캐시 계산표 자산의 바이트는 그대로다(공용 스크립트 worksheetClientV229106 은 고치지 않았다).
  const groupSettlement = slug === "group-settlement";
  const spec = groupSettlement ? GROUP_SETTLEMENT_SPEC_V229147 : slug === "group-accountbook" ? GROUP_TREASURER_WORKSHEET
    : PUBLIC_WORKSHEETS_V229106[slug] || PUBLIC_MINI_CALCULATORS_V229139[slug] || PUBLIC_ALL_CALCULATORS_V229139[slug];
  if (!spec || !PUBLIC_ARTICLE_CHARTS_V229139 || !PUBLIC_ARTICLE_CTA_MAP_V229139) return null;
  const compute = groupSettlement ? groupSettlementComputeV229147 : worksheetComputeV229106;
  const json = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
  const title = escapeHtml(spec.title);
  const initial = compute(slug, spec.example);
  const renderField = (schema, value, prefix) => {
    const [key, labelText, type, options, extra] = schema;
    const id = `${prefix}-${key}`;
    // V22.9.147: 다섯째 값(모임 정산 계산기의 칸만 가진다)은 칸 표식(data-col·data-modes·wsWide)과 글자 칸의 길이·inputmode·자리 표시다.
    const mark = extra ? ` data-col="${escapeHtml(key)}"${extra.modes ? ` data-modes="${escapeHtml(extra.modes.join(" "))}"` : ""}${extra.wide ? ' class="wsWide"' : ""}` : "";
    const attrs = extra ? `${extra.maxLength ? ` maxlength="${Number(extra.maxLength)}"` : ""}${extra.inputMode ? ` inputmode="${escapeHtml(extra.inputMode)}"` : ""}${extra.placeholder ? ` placeholder="${escapeHtml(extra.placeholder)}"` : ""} autocomplete="off"` : "";
    if (type === "select") {
      const opts = (options || []).map(([v, t]) => `<option value="${escapeHtml(v)}"${String(value) === String(v) ? " selected" : ""}>${escapeHtml(t)}</option>`).join("");
      return `<label for="${escapeHtml(id)}"${mark}><span>${escapeHtml(labelText)}</span><select id="${escapeHtml(id)}" name="${escapeHtml(key)}">${opts}</select></label>`;
    }
    return `<label for="${escapeHtml(id)}"${mark}><span>${escapeHtml(labelText)}</span><input id="${escapeHtml(id)}" name="${escapeHtml(key)}" type="${escapeHtml(type)}" value="${escapeHtml(String(value ?? ""))}"${type === "number" ? ' step="1"' : ""}${attrs}/></label>`;
  };
  const ssrSettings = `<div id="worksheet-settings" class="fields">${spec.fields.map((schema) => renderField(schema, spec.example.settings?.[schema[0]], "setting")).join("")}</div>`;
  let seq = 0;
  const ssrGroups = spec.groups.map((group) => {
    const rows = (spec.example[group.key] || []).map((row, index) => {
      const inputs = group.columns.map((col) => renderField(col, row[col[0]] ?? (col[2] === "select" ? col[3][0][0] : ""), `row-${seq}`)).join("");
      seq += 1;
      // V22.9.147: 모임 정산 계산기는 브라우저 스크립트가 그리는 행과 같은 모양(번호 붙은 legend·삭제 단추)으로 먼저 그린다.
      if (groupSettlement) return `<fieldset class="wsRow" data-row="true"><legend>${escapeHtml(group.label)} ${index + 1}</legend><div class="fields">${inputs}</div><button type="button" class="secondary wsRemove" aria-label="${escapeHtml(group.label)} ${index + 1} 삭제">삭제</button></fieldset>`;
      return `<fieldset data-row="true"><legend>${escapeHtml(group.label)} 입력</legend><div class="fields">${inputs}</div></fieldset>`;
    }).join("");
    return `<div class="wsInlineGroup"><h3 class="wsGroupTitle">${escapeHtml(group.label)}</h3><div data-group="${escapeHtml(group.key)}">${rows}</div></div>`;
  }).join("");
  const ssrTables = initial.tables.map((data) => `<div class="table-scroll" role="region" aria-label="${escapeHtml(data.caption)}" tabindex="0"><table><caption>${escapeHtml(data.caption)}</caption><thead><tr>${data.headers.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${data.rows.map((r) => `<tr>${r.map((v, i) => `<${i ? "td" : 'th scope="row"'}>${escapeHtml(typeof v === "number" ? v.toLocaleString("ko-KR", { maximumFractionDigits: 2 }) : String(v))}</${i ? "td" : "th"}>`).join("")}</tr>`).join("")}</tbody></table></div>`).join("");
  const ssrNotes = initial.notes.map((n) => `<p>${escapeHtml(n)}</p>`).join("");
  const ssrChecks = (spec.checks || []).length ? `<details class="pubToolChecks"><summary>예제 검산 보기</summary><ul>${spec.checks.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul></details>` : "";
  const cssHtml = `.group-summary textarea{display:block;width:100%;box-sizing:border-box;font:inherit}.group-summary button{margin-top:8px}.pubInlineTool{margin:28px 0;padding:24px;border:1px solid #c8d9ff;border-radius:18px;background:#f8fbff}.pubInlineToolHead .pubToolBadge{display:inline-flex;padding:4px 10px;border-radius:999px;background:#e8f3ff;color:#1d4ed8;font-size:12.5px;font-weight:700}.pubInlineTool .pubToolHeading{margin:10px 0 8px;font-size:22px;color:#172033}.pubInlineTool p{margin:6px 0;color:#43516a;line-height:1.75;font-size:15px}.pubToolChecks{margin:12px 0;padding:10px 14px;border:1px solid #dce3ef;border-radius:12px;background:#fff}.pubToolChecks summary{cursor:pointer;font-weight:700;font-size:14px;color:#1e293b}.pubToolChecks ul{margin:8px 0 2px;padding-left:20px;font-size:14px;color:#43516a;line-height:1.7}.pubInlineTool .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:12px;margin:14px 0}.pubInlineTool fieldset{min-width:0;margin:12px 0;padding:14px;border:1px solid #dce3ef;border-radius:12px;background:#fff}.pubInlineTool legend,.pubInlineTool .wsGroupTitle{font-weight:700;font-size:15px;color:#1e293b;margin:12px 0 6px}.pubInlineTool label{display:flex;flex-direction:column;gap:6px;font-size:14px;color:#344054}.pubInlineTool input,.pubInlineTool select{font:inherit;font-size:16px;color:#172033;background:#fff;min-height:44px;width:100%;border:1px solid #9ca8bd;border-radius:8px;padding:8px 10px}.pubInlineTool button{font:inherit;font-weight:700;min-height:44px;padding:8px 16px;margin:10px 8px 0 0;border:1px solid #1d4ed8;border-radius:10px;background:#1d4ed8;color:#fff;cursor:pointer}.pubInlineTool button.secondary{background:#fff;color:#1d4ed8}.pubInlineTool button:disabled{opacity:.55;cursor:not-allowed}.pubInlineTool .table-scroll{overflow-x:auto;margin:16px 0;border:1px solid #dce3ef;border-radius:12px;background:#fff}.pubInlineTool table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}.pubInlineTool caption{text-align:left;padding:12px 14px;font-weight:700;color:#1e293b}.pubInlineTool th,.pubInlineTool td{padding:10px 14px;border-top:1px solid #e1e7f0;text-align:left}.pubInlineTool thead th{background:#f1f5fb}#worksheet-status{font-weight:600;color:#1d4ed8;margin-top:14px}#worksheet-result[data-stale="1"]::before{content:"입력값을 바꾸기 전 결과입니다. ‘결과 계산’을 누르면 새 결과로 바뀝니다.";display:block;font-weight:650;color:#4d596a;margin:0 0 8px}#worksheet-result[data-stale="1"] .table-scroll,#worksheet-result[data-stale="1"] .pubTableWrap,#worksheet-result[data-stale="1"] p{opacity:.55}.pubInlineTool .actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}@media(max-width:640px){.pubInlineTool{padding:18px 14px}.pubInlineTool .fields{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}}` + (groupSettlement ? GROUP_SETTLEMENT_CSS_V229147 : "");
  // V22.9.147: 모임 정산 계산기는 쪽의 머리(h1) 바로 아래에 오므로 계산기 제목을 h2 로 둔다(다른 쪽은 절 뒤라 h3 그대로).
  // 폼의 data-mode 는 방식에 쓰지 않는 칸을 CSS 로 숨기는 표식이다(브라우저 스크립트가 방식을 바꿀 때 고친다).
  const headingTag = groupSettlement ? "h2" : "h3";
  const formMode = groupSettlement ? ` data-mode="${escapeHtml(spec.example.settings.mode)}"` : "";
  const sectionHtml = `<section class="pubInlineTool" id="inline-worksheet" aria-label="${title}"><div class="pubInlineToolHead"><span class="pubToolBadge">인터랙티브 계산표 · 브라우저 즉시 검산</span><${headingTag} class="pubToolHeading">${title}</${headingTag}><p>${escapeHtml(spec.outcome)} ${escapeHtml(spec.instruction)}</p>${ssrChecks}</div><form id="worksheet-form" action="#inline-worksheet" novalidate${formMode}><fieldset disabled><legend>기본 예제 입력값</legend>${ssrSettings}${ssrGroups}<button type="button" disabled>결과 계산</button></fieldset></form><p id="worksheet-status" role="status" aria-live="polite">기본 예제의 결과입니다. 브라우저에서 계산 기능이 준비되면 입력값을 바꿀 수 있습니다.</p><div id="worksheet-result">${ssrTables}${ssrNotes}</div><div class="actions"><button type="button" id="worksheet-export" disabled>입력과 결과 CSV 저장</button><button type="button" class="secondary" id="worksheet-print" disabled>결과 인쇄</button><button type="button" class="secondary" id="worksheet-reset" disabled>예제 값으로 되돌리기</button></div></section>`;
  const client = groupSettlement ? groupSettlementClientV229147 : worksheetClientV229106;
  const scriptHtml = `<script>(${client.toString()})(${json(slug)},${json(spec)},${compute.toString()});</script>`;
  return { cssHtml, sectionHtml, scriptHtml };
}

function publicWorksheetResponseV229106(request, url) {
  if (!["GET", "HEAD"].includes(request.method)) return null;
  // V22.9.107: 현재 판 주소와 바로 앞 판 주소(옛 글 캐시의 링크)를 같은 내용으로 낸다. 두 판 전 주소는 맞지 않아 404 다.
  // V22.9.160: 지금 판 주소만 지금 내용을 그린다. 앞 판 주소(v229146·v229140)는 운영 V22.9.159 가 내던 옛 바이트(보관본)를 같은 머리글로 낸다 — 1년 캐시로 받아 간
  // 브라우저와 새로 받는 브라우저가 같은 주소에서 같은 바이트를 본다. 보관본이 없는 앞 판 주소는 내지 않는다(404).
  const slugs = Object.keys(PUBLIC_ALL_CALCULATORS_V229139);
  let slug = slugs.find((key) => publicWorksheetPathV229106(key, PUBLIC_WORKSHEET_ASSET_VERSION_V229107) === url.pathname);
  let archived = null;
  if (!slug) {
    const version = PUBLIC_WORKSHEET_ASSET_PREVIOUS_VERSIONS_V229107.find((v) => AB_HISTORICAL_WORKSHEETS_V229160.versions.includes(v) && slugs.some((key) => publicWorksheetPathV229106(key, v) === url.pathname));
    slug = version ? slugs.find((key) => publicWorksheetPathV229106(key, version) === url.pathname) : undefined;
    archived = slug ? AB_HISTORICAL_WORKSHEETS_V229160.bodies[slug] : null;
    if (typeof archived !== "string") return null;
  }
  const download = url.searchParams.get("download") === "1";
  return new Response(request.method === "HEAD" ? null : archived ?? renderPublicWorksheetV229106(slug, PUBLIC_ALL_CALCULATORS_V229139[slug]), { headers: {
    "content-type": "text/html; charset=utf-8", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, follow", "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "cache-control": download ? "no-store" : "public, max-age=31536000, immutable",
    ...(download ? { "content-disposition": `attachment; filename="${slug}.html"` } : {}),
  } });
}

// @build:exports-start
export { publicWorksheetResponseV229106, renderInlineWorksheetV229139 };
// @build:exports-end
