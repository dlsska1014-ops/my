#!/usr/bin/env node
// V22.9.181 웹의 빈 날짜(A2-03·A7-13): 거래 추가·수정에서 비운 채 보낸 날짜는 오늘로 채우지 않고 거절한다(invalid_date — 다른 칸도 저장하지 않는다).
// 날짜 칸을 아예 보내지 않은 요청은 예전 그대로다(추가 = 오늘, 수정 = 원래 날짜). 폼의 날짜 칸은 비운 채 보내지 못하고(required), 삭제 단추는 그대로 된다.
// 예전 빠른 입력 스크립트(client/legacy-ui-runtime.js)도 읽지 못한 날짜·일부만 읽은 금액을 채워 두지 않는다. 픽스처 + app.fetch, 바깥 요청 없음.
import { app, BASE, ctx, fixture, formFields, page, post, withClock } from "./lib-audit-v22934.mjs";
import { suite } from "./lib-save-guard-v229181.mjs";
import { assetText, quickPage, webAdd } from "./lib-save-guard-web-v229181.mjs";
import { mobileUiUxClientMain } from "../src/modules/client/legacy-ui-runtime.js";
import * as parsers from "../src/modules/client/shared-input-parsers.js";
import * as nlu from "../src/modules/client/shared-input-nlu.js";
import { formatMessage } from "../src/modules/kakao/reply-texts.js";

const { check, assert, show, fail, finish } = suite("V22.9.181 웹 빈 날짜 — 보낸 빈 날짜는 거절, 안 보낸 날짜는 그대로 검사 통과");
const HH = "house-home", TODAY = "2026-12-21", OLD_DAY = "2026-07-07", ROW = "tx-v229181-date";
const MESSAGE = "날짜를 확인해 주세요. 기록은 변경되지 않았습니다.";
const paramOf = (location, name) => new URL(location || "/", BASE).searchParams.get(name);
let adminSeq = 0;
async function adminCookie(fx) {
  Object.assign(fx.env, { ADMIN_SESSION_SECRET: "qa-admin-session-secret", ADMIN_PASSWORD: "qa-admin-pass" });
  adminSeq += 1;
  const response = await app.fetch(new Request(`${BASE}/login`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE, "sec-fetch-site": "same-origin", accept: "text/html", "cf-connecting-ip": `198.51.100.${40 + adminSeq}` },
    body: new URLSearchParams({ password: "qa-admin-pass", return_to: "/?legacy=1" }).toString() }), fx.env, ctx);
  return ((response.headers.get("set-cookie") || "").match(/ab_admin=[^;]+/) || [""])[0];
}
const WHO = [["소유자", (fx) => fx.cookie, "user-bin"], ["구성원", (fx) => fx.cookieFor("user-wifi"), "user-wifi"], ["관리자", adminCookie, "user-bin"]];
const EDIT_KEYS = ["type", "transaction_date", "amount", "category", "memo", "payment_method", "user_id"];
const scene = (task) => withClock(TODAY, () => fixture(async (fx) => {
  fx.db.transactions.push({ id: ROW, household_id: HH, user_id: "user-bin", type: "expense", amount: 5000, category: "외식", memo: "점심", payment_method: "현금", transaction_date: OLD_DAY, source: "my_web", raw_text: "", created_at: "2026-07-07T03:00:00.000Z" });
  return task(fx);
}));
// 폼을 보내고 무엇이 저장됐는지 본다. fields 의 값이 undefined 면 그 칸을 아예 보내지 않는다.
async function send(fx, path, fields, cookie) {
  const before = new Map(fx.db.transactions.map((row) => [row.id, JSON.stringify(row)]));
  const res = await post(fx, path, Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)), { cookie });
  const row = (item) => `${item.transaction_date}|${item.amount}|${item.memo}`;
  // 이 검사의 어느 길도 기록을 지우지 않는다.
  const left = new Set(fx.db.transactions.map((item) => item.id));
  for (const [id, old] of before) if (!left.has(id)) fail(`${path} 가 기록을 지웠다: ${old.slice(0, 200)}`);
  return { ...res, err: paramOf(res.location, "err"), msg: paramOf(res.location, "msg"), added: fx.db.transactions.filter((item) => !before.has(item.id)).map(row), changed: fx.db.transactions.filter((item) => before.has(item.id) && before.get(item.id) !== JSON.stringify(item)).map(row) };
}
const add = (userId) => ({ household_id: HH, month: "2026-12", type: "expense", transaction_date: TODAY, amount: "4500", memo: "커피", category: "카페", payment_method: "현금", user_id: userId, return_to: "/app?household_id=house-home&month=2026-12" });
const update = (fx) => { const row = fx.db.transactions.find((item) => item.id === ROW); return { id: ROW, household_id: HH, month: "2026-07", type: "expense", transaction_date: row.transaction_date, amount: "6000", memo: "점심 고침", category: "외식", payment_method: "현금", user_id: row.user_id, return_to: "/app?household_id=house-home&month=2026-07",
  ...Object.fromEntries(EDIT_KEYS.map((key) => [`orig_${key}`, String(row[key] ?? "")])) }; };

const dayPanel = (await import("node:fs")).readFileSync(new URL("../src/modules/client/v5-bundle-mains.js", import.meta.url), "utf8");

// ═══ 1. 네 길 × 사람 × 날짜 값 ════════════════════════════════════════════════════════════════════
const BAD = [["빈 글", ""], ["빈칸", "   "], ["전각 빈칸", "\u3000"], ["탭", "\t"], ["달력에 없는 날", "2026-02-30"], ["꼴이 다른 날", "2026/12/21"]];
for (const [who, cookieOf, userId] of WHO) for (const [path, kind] of [["/my/transactions", "추가"], ["/admin/transactions", "추가"], ["/my/update", "수정"], ["/admin/update", "수정"]]) {
  if (who === "관리자" && path.startsWith("/my/")) continue; // /my/* 는 사용자 세션의 길이다
  await scene(async (fx) => {
    const cookie = await cookieOf(fx), base = () => (kind === "추가" ? add(userId) : update(fx));
    for (const [what, value] of BAD) {
      const out = await send(fx, path, { ...base(), transaction_date: value }, cookie);
      check(() => assert(out.status === 303 && out.err === "invalid_date" && !out.added.length && !out.changed.length, show([out.status, out.location, out.added, out.changed])), `${who} ${path} ${what}: 저장하지 않고 날짜를 확인하라고 한다`);
    }
    // 안 보낸 날짜: 추가는 오늘, 수정은 원래 날짜(다른 칸은 저장된다). 옛 화면이 원래 값(orig_*)을 함께 보내든 안 보내든 같다.
    const missing = await send(fx, path, { ...base(), transaction_date: undefined }, cookie);
    check(() => assert(!missing.err && (kind === "추가" ? missing.added.join() === `${TODAY}|4500|커피` : missing.changed.join() === `${OLD_DAY}|6000|점심 고침`), show([missing.location, missing.added, missing.changed])), `${who} ${path} 날짜 칸 없음: 예전 그대로다`);
    if (kind === "수정") {
      const plain = Object.fromEntries(Object.entries({ ...base(), transaction_date: undefined, amount: "6100" }).filter(([key]) => !key.startsWith("orig_")));
      const noOriginal = await send(fx, path, plain, cookie);
      check(() => assert(!noOriginal.err && noOriginal.changed.join() === `${OLD_DAY}|6100|점심 고침`, show([noOriginal.location, noOriginal.changed])), `${who} ${path} 날짜 칸·원래 값 없음: 원래 날짜 그대로다`);
      const blank = await send(fx, path, { ...plain, transaction_date: "" }, cookie);
      check(() => assert(blank.err === "invalid_date" && !blank.changed.length, show([blank.location, blank.changed])), `${who} ${path} 원래 값 없이 빈 날짜: 저장하지 않는다`);
    }
    // 고른 날짜(앞뒤 빈칸은 뗀다)는 그대로 저장한다.
    const chosen = await send(fx, path, { ...base(), transaction_date: " 2026-12-03 ", memo: "고른 날" }, cookie);
    check(() => assert(!chosen.err && [...chosen.added, ...chosen.changed].join() === `2026-12-03|${kind === "추가" ? 4500 : 6000}|고른 날`, show([chosen.location, chosen.added, chosen.changed])), `${who} ${path} 고른 날짜는 그대로 저장한다`);
  });
}

// ═══ 2. 보이는 안내와 폼 ══════════════════════════════════════════════════════════════════════════
check(() => assert(formatMessage("invalid_date") === MESSAGE, formatMessage("invalid_date")), "invalid_date 의 안내 글");
await scene(async (fx) => {
  for (const [path, fields] of [["/my/update", update(fx)], ["/admin/update", update(fx)], ["/my/transactions", add("user-bin")], ["/admin/transactions", add("user-bin")]]) {
    const out = await send(fx, path, { ...fields, transaction_date: "" }, fx.cookie);
    let landing = await page(fx, out.location.split("#")[0]);
    for (let step = 0; step < 3 && landing.status >= 300 && landing.status < 400; step += 1) landing = await page(fx, landing.location.replace(BASE, "").split("#")[0]);
    check(() => assert(landing.status === 200 && landing.html.includes(MESSAGE) && !landing.html.includes("요청을 처리하지 못했습니다"), show([out.location, landing.status])), `${path} 빈 날짜 뒤 화면이 날짜를 확인하라고 한다`);
  }
  // 관리자 화면도 코드 글자 대신 그 안내를 보인다.
  const admin = await adminCookie(fx);
  const back = await send(fx, "/admin/update", { ...update(fx), transaction_date: "", return_to: "/?legacy=1&tab=transactions&household_id=house-home&month=2026-07" }, admin), screen = await page(fx, back.location, { cookie: admin });
  check(() => assert(screen.html.includes(MESSAGE) && !screen.html.includes(">invalid_date<"), show([back.location, screen.status])), "관리자 화면의 안내");
  // 실제 수정 화면의 폼: 날짜 칸은 비울 수 없고(required) 삭제 단추는 그 확인을 건너뛴다. 그 폼에서 날짜만 비워 보내면(스크립트·옛 화면) 서버가 막는다.
  const edit = await page(fx, `/transactions/edit?id=${ROW}&household_id=${HH}&month=2026-07`), form = formFields(edit.html, "/admin/update");
  check(() => assert(form.found && /<input type="date" name="transaction_date" value="2026-07-07" required aria-label="거래 날짜"\/>/.test(form.form), form.form.slice(0, 400)), "수정 화면의 날짜 칸은 required 다");
  check(() => assert(/<button class="danger" type="submit" formaction="\/admin\/delete" formnovalidate/.test(form.form), "없음"), "수정 화면의 삭제 단추는 formnovalidate 다");
  form.fields.set("transaction_date", "");
  const fromForm = await send(fx, "/admin/update", Object.fromEntries(form.fields), fx.cookie);
  check(() => assert(fromForm.err === "invalid_date" && !fromForm.changed.length, show([fromForm.location, fromForm.changed])), "수정 화면의 폼에서 날짜만 비워 보내도 저장하지 않는다");
  const dashboard = await page(fx, "/?legacy=1&tab=transactions&household_id=house-home&month=2026-07", { cookie: admin });
  const quickAdd = formFields(dashboard.html, "/admin/transactions"), modal = formFields(dashboard.html, "/admin/update");
  const dateInput = (form) => (form.match(/<input\b[^>]*name="transaction_date"[^>]*>/) || [""])[0];
  check(() => assert([quickAdd, modal].every(({ form }) => /\srequired\b/.test(dateInput(form))), show([dateInput(quickAdd.form), dateInput(modal.form)])), "관리자 화면의 추가·수정 폼도 required 다");
});
check(() => assert(/<input type="date" name="transaction_date" value="' \+ esc\(date\) \+ '" required\/>/.test(dayPanel), "없음"), "날짜별 기록 창의 수정 폼은 예전부터 required 다");

// ═══ 3. 홈 빠른 입력 — 비운 날짜·읽지 못한 날짜 ══════════════════════════════════════════════════════
const home = await assetText("/assets/mobile-home-v229186.js");
await withClock(TODAY, () => fixture(async (fx) => {
  const cleared = quickPage(home);
  cleared.type("커피 4500원");
  const blank = cleared.set("txDate", "");
  check(() => assert(blank.block === "date" && blank.date === "", show(blank)), "날짜 칸을 손으로 비우면 화면이 저장을 막는다");
  const sent = await webAdd(fx, { transaction_date: "", quick_manual_date: "1", amount: "4,500", memo: "커피", raw_text: "커피 4500원", user_id: "user-bin" });
  check(() => assert(sent.err === "invalid_date" && !sent.added.length, show([sent.err, sent.added.length])), "손으로 비운 날짜가 그대로 와도 서버가 막는다");
  const auto = await webAdd(fx, { transaction_date: "", quick_manual_date: "0", amount: "4,500", memo: "커피", raw_text: "커피 4500원", user_id: "user-bin" });
  check(() => assert(auto.err === "invalid_date" && !auto.added.length, show([auto.err, auto.added.length])), "손대지 않은 표시와 빈 날짜가 함께 와도 오늘로 저장하지 않는다");
  // 임시저장에서 되살릴 때도 원문의 날짜를 다시 본다: 옛 화면이 채운 날짜(‘지난달 25만원 학원비’ → 25일)는 비우고, 손으로 고른 날짜와 읽히는 날짜는 그대로 둔다.
  const drafted = quickPage(home).restore("지난달 25만원 학원비", { amountInput: "250,000", memoInput: "학원비", txDate: "2026-11-25" });
  check(() => assert(drafted.date === "" && drafted.block === "date" && drafted.saves === false, show(drafted)), "임시저장: 끝까지 읽지 못하는 날짜면 옛 날짜를 비우고 저장을 막는다");
  const chosen = quickPage(home).restore("지난달 25만원 학원비", { amountInput: "250,000", memoInput: "학원비", txDate: "2026-11-25" }, { date: "1" });
  check(() => assert(chosen.date === "2026-11-25" && chosen.block === "" && chosen.saves === true, show(chosen)), "임시저장: 손으로 고른 날짜는 그대로다");
  // 화면이 저장하게 두는 것과 서버가 받는 것이 같다: 읽히는 날짜여도 저장해 둔 날짜와 다르면(하루 지나 되살린 ‘어제 …’·옛 화면이 오늘로 채운 ‘말일당일 …’) 비워 다시 고르게 하고, 서버도 그 글을 받지 않는다(Codex 재검토 P2-02).
  for (const [text, day, saves] of [["커피 4500원", "2026-12-05", true], ["지난달 25일 커피 4500원", "2026-11-25", true], ["말일당일 월세 50만원", "2026-12-31", true], ["어제 커피 4500원", "2026-12-20", true], ["말일당일 월세 50만원", TODAY, false], ["어제 커피 4500원", "2026-12-19", false], ["지난달 25일치킨 18000원", TODAY, false], ["지난달 25만원 학원비", "2026-11-25", false]]) {
    const got = quickPage(home, { today: TODAY }).restore(text, { amountInput: "4,500", memoInput: "커피", txDate: day });
    check(() => assert(got.saves === saves && got.date === (saves ? day : "") && got.block === (saves ? "" : "date"), show(got)), `임시저장: ‘${text}’ + ${day} → ${saves ? "그대로 저장할 수 있다" : "날짜를 비우고 저장을 막는다"}`);
    const server = await webAdd(fx, { transaction_date: day, amount: "4,500", memo: "커피", raw_text: text, user_id: "user-bin" });
    check(() => assert(saves ? !server.err && server.added.length === 1 && server.added[0].transaction_date === day : server.err === "invalid_date" && !server.added.length, show([server.err, server.added])), `… 같은 칸을 그대로 받은 서버도 같다: ‘${text}’ + ${day}`);
  }
  const fine = await webAdd(fx, { amount: "4,500", memo: "커피", raw_text: "커피 4500원", user_id: "user-bin" });
  check(() => assert(!fine.err && fine.added.length === 1 && fine.added[0].transaction_date === TODAY, show([fine.err, fine.added])), "평소의 빠른 입력은 그대로 저장한다");
}));

// ═══ 4. 예전 빠른 입력 스크립트(홈 자산을 받지 못한 화면의 대비) ═══════════════════════════════════════
await withClock(TODAY, async () => {
  const element = (value = "") => ({ value, focused: 0, checked: false, listeners: {}, textContent: "", addEventListener(type, task) { this.listeners[type] = task; }, setAttribute() {}, getAttribute() { return null; }, focus() { this.focused += 1; } });
  const run = (typed, date = "2026-12-05") => {
    const nodes = { smartInput: element(typed), amountInput: element(), memoInput: element(), payInput: element(), catInput: element(), txDate: element(date), rawTextInput: element() }, hint = element(), radios = { income: element(), expense: element() };
    const document = { getElementById: (id) => nodes[id] || null, querySelector: (query) => (query === ".smartHint" ? hint : radios[(/value="(\w+)"/.exec(query) || [])[1]] || null), querySelectorAll: () => [], addEventListener() {}, body: { classList: { add() {}, remove() {}, contains: () => false } }, documentElement: { classList: { add() {}, remove() {}, contains: () => false } }, createElement: () => element(), readyState: "complete" };
    const names = { ...parsers, ...nlu };
    const window = { AB_CATEGORY_RULES: [], addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), location: { search: "", pathname: "/app" } };
    try { new Function("document", "window", "location", "navigator", "localStorage", "sessionStorage", "MutationObserver", "requestAnimationFrame", ...Object.keys(names), `(${mobileUiUxClientMain.toString()})()`)(document, window, window.location, { userAgent: "qa" }, { getItem: () => null, setItem() {} }, { getItem: () => null, setItem() {} }, class { observe() {} }, () => {}, ...Object.values(names)); } catch (error) { if (!nodes.smartInput.listeners.keydown) throw error; }
    nodes.smartInput.listeners.keydown({ key: "Enter", preventDefault() {}, stopImmediatePropagation() {} });
    return { date: nodes.txDate.value, amount: nodes.amountInput.value, memo: nodes.memoInput.value, hint: hint.textContent };
  };
  for (const [typed, date, amount] of [["커피 4500원", "2026-12-05", "4,500"], ["12월 3일 커피 4500원", "2026-12-03", "4,500"], ["11월 31일 커피 4500원", "", "4,500"], ["2026-02-30 커피 4500원", "", "4,500"], ["적금 2천만3천원", "2026-12-05", ""], ["커피 500 000원", "2026-12-05", ""], ["적금 1,230,000원", "2026-12-05", "1,230,000"]]) {
    const out = run(typed);
    check(() => assert(out.date === date && out.amount === amount && out.memo !== "", show(out)), `예전 빠른 입력 ‘${typed}’`);
  }
});

finish();
