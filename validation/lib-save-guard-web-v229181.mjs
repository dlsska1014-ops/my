// V22.9.181 ‘잘못 저장 막기’ 검사들의 웹 도우미: 홈 스크립트 자산의 빠른 입력을 가짜 브라우저에서 돌리고(quickPage), 거래 추가 폼을 서버에 보낸다(webAdd).
import { parseExpressionAt } from "../tools/vendor/acorn.mjs";
import { app, BASE, ctx, post } from "./lib-audit-v22934.mjs";
import { createInputBrowser } from "./lib-lucian-a-browser.mjs";

export const assetText = async (path) => (await app.fetch(new Request(`${BASE}${path}`), {}, ctx)).text();
const functionIn = (source, name) => {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`자산에 ${name} 이 없다`);
  const node = parseExpressionAt(source, start, { ecmaVersion: "latest" });
  return source.slice(node.start, node.end);
};
const QUICK_FUNCTIONS = ["quickAmountFieldState", "moneyTokenSpans", "moneyTextCutV229181", "quickAmountCount", "explicitDateIntent", "quickInputDate", "parseMobileAmountText", "transactionTypeFromText", "normalizeInputText",
  "foldInputWidth", "joinSpacedKoreanAmount", "inputPaymentPatterns", "foreignCurrencyAmountIn", "quickLoanInterestIncome"];

// 빠른 입력 한 화면. source = 홈 스크립트 자산의 글, without = 함께 싣지 않은 함수(옛 자산 흉내), today = 서버가 화면에 적어 준 오늘(날짜 칸과 예산 줄의 날 — 서버 검사와 같은 날로 견줄 때).
export function quickPage(source, { without = [], today = "" } = {}) {
  const browser = createInputBrowser(), { fields } = browser;
  if (today) {
    const line = JSON.parse(fields.after.getAttribute("data-bsc") || "[]");
    line[0] = today.replaceAll("-", "");
    fields.after.setAttribute("data-bsc", JSON.stringify(line));
    fields.txDate.setAttribute("value", today);
  }
  const submit = browser.element("button", { class: "quickSubmit", type: "submit" }, browser.form);
  browser.run(QUICK_FUNCTIONS.filter((name) => !without.includes(name)).map((name) => functionIn(source, name)).join("\n"));
  browser.run(`const state=(${functionIn(source, "quickSmartInputController")})({amount:parseMobileAmountText,date:quickInputDate,type:text=>transactionTypeFromText(text,[]),category:()=>"",payment:()=>"",memo:(text,token)=>text.replace(token,"").trim()});`);
  const screen = () => ({ amount: fields.amountInput.value, date: fields.txDate.value, memo: fields.memoInput.value, block: fields.after.getAttribute?.("data-ab-quick-block") ?? "", after: String(fields.after.textContent || ""), disabled: submit.disabled, saves: browser.fire(browser.form, "submit") });
  return {
    browser, fields, screen,
    type(text) { browser.smart.value = text; browser.run("state.apply(false)"); return screen(); },
    set(id, value) { fields[id].value = value; browser.fire(fields[id], "input"); return screen(); },
    restore(text, values = {}, manual = {}) {
      browser.element("input", { id: "rawTextInput", type: "hidden", name: "raw_text" }, browser.form).value = text;
      for (const [id, value] of Object.entries(values)) fields[id].value = value;
      browser.fire(browser.form, "ab:quick-restore", { detail: { manual } });
      return screen();
    },
  };
}

const outcome = async (fx, path, values) => {
  const before = new Map(fx.db.transactions.map((row) => [row.id, JSON.stringify(row)]));
  const response = await post(fx, path, values);
  const err = decodeURIComponent((/[?&]err=([^&#]*)/.exec(response.location || "") || [])[1] || "");
  return { status: response.status, location: response.location || "", err, added: fx.db.transactions.filter((row) => !before.has(row.id)), changed: fx.db.transactions.filter((row) => before.has(row.id) && before.get(row.id) !== JSON.stringify(row)) };
};
// 거래 추가 폼(빠른 입력이 보내는 칸 그대로 — 손으로 고친 칸이 없으면 quick_manual_* 는 "0").
export const webAdd = (fx, fields) => outcome(fx, "/admin/transactions", { household_id: "house-home", month: "2026-12", transaction_date: "2026-12-21", type: "expense", category: "", payment_method: "",
  return_to: "/app?household_id=house-home&month=2026-12", quick_manual_amount: "0", quick_manual_date: "0", quick_manual_category: "0", quick_manual_payment: "0", quick_manual_memo: "0", quick_manual_type: "0", ...fields });
