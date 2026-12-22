// V22.9.181 R5 금액 — 이어 쓴 금액을 일부만 읽어 저장하던 결함.
//  · 까닭: 공용 금액 읽기(client/shared-input-parsers.js moneyTokenSpans)가 이어 쓴 금액의 한쪽만 조각으로 낼 때가 있다. ‘적금 2천만3천원’ 은 3,000원(메모 ‘적금 2천만’), ‘커피 500 000원’ 은
//    500원(메모 ‘커피 000원’)으로 저장됐고, 예산 금액 단계는 ‘500 000원’ 을 500원 예산으로, 수정은 ‘금액 2천만3천원’ 을 3,000원으로, 결제수단 잔액은 ‘2천만 3천원’ 을 3,000원으로 바꿨다.
//  · 이제 그런 글인지 따로 보고(moneyTextCutV229181) 저장하지 않고 다시 묻는다. 금액을 조립하거나 더하지 않으므로 읽는 꼴은 넓어지지 않는다 — 끝까지 읽던 금액은 그대로다(KEEP·잔액 표).
//  · 금액 하나만 받는 자리(예산 금액 단계·결제수단 잔액·카카오 금액 엔티티)는 금액이 하나로 끝까지 읽힐 때만 받는다(nlu/amount-parser.js parseSingleAmountFieldV229122).
// 오프라인: 픽스처 + app.fetch, 시계 2026-12-21 12:00 KST. 바탕 코드(V22.9.180)에서는 막을 말의 단언이 대부분 실패한다.
import { normalizeInputText } from "../src/modules/client/shared-input-nlu.js";
import { moneyTextCutV229181, moneyTokenSpans } from "../src/modules/client/shared-input-parsers.js";
import { MOBILE_HOME_JS_ASSET_PATH, MOBILE_HOME_SHELL_JS_ASSET_PATH } from "../src/modules/assets/asset-registry.js";
import { amountTextCutV229181, parseSingleAmountFieldV229122 } from "../src/modules/nlu/amount-parser.js";
import { parseMultipleTransactions } from "../src/modules/nlu/transaction-parser.js";
import { kakaoDeferredReply } from "../src/modules/kakao/request-guards.js";
import { parseFlexibleImportRecords } from "../src/modules/import/flexible-import-parser.js";
import { fixture, post, settingValue, withClock } from "./lib-audit-v22934.mjs";
import { DAY, resetIsolate, run, savedJustNow, suite, WAYS } from "./lib-save-guard-v229181.mjs";
import { assetText, quickPage, webAdd } from "./lib-save-guard-web-v229181.mjs";

const { check, assert, show, finish } = suite("V22.9.181 금액 전체 읽기(이어 쓴 금액의 일부만 읽어 저장하지 않음, 읽던 금액은 그대로, 수정·예산·잔액·엔티티·웹·가져오기·늦은 답) 검사 통과");
const ASK = "금액을 끝까지 읽지 못해 저장하지 않았어요. 금액을 원 단위 숫자로 적고 전체 내용을 다시 보내 주세요.\n예: 적금 1,230,000원";
const textOf = (reply) => (reply?.template?.outputs || []).map((o) => o.simpleText?.text || [o.textCard?.title, o.textCard?.description].filter(Boolean).join("\n")).join("\n");
const inRoom = (text) => text.replace("예: ", "예: @말해가계부 ");
const today = (amount, category, memo) => `${DAY}|expense|${amount}|${category}|${memo}|`;

// ── 1. 공용 판정: 일부만 읽힌 글 / 끝까지 읽히거나 이름인 글 ─────────────────────────────────────────────
const CUT = [
  "적금 2천만3천원", "적금 2천만3000원", "월급 2천만3천원", "저축 5천만8천원", "적금 1억5천만3천원", "대출 1억2천만 3천원", "적금 2천만3천원으로 이체", "월급 3백2십만5천원", "월급 1천만5천원", "월급 12백만5천원", "월급 2천만500원",
  "적금 100만원5천원", "커피 4500원3000원", "2만원3천원 커피", "적금 2천만 3천원", "적금 2천만 3000", "월급 3백만 2천원", "월급 2천만 50원", "2천만 3천원", "커피 500 000원", "생수 450 000", "커피 45 00원", "커피 1 000원", "커피 5,500 000원", "쿠팡 1 234 000원",
  // 이름의 끝 글자가 한글 수여도(‘공사’·‘이사’·‘아이’) 숫자부터 본다. 0 한 자리만 떨어져 있어도 같다.
  "공사2천만3천원", "이사2천만3천원", "아이2천만3천원", "적금,2천만3천원", "커피 500 0원", "커피 450 0", "어제 500 0원 커피",
  // 떨어진 0 묶음 뒤에 붙은 말(원 단위·맺는 말·결제 수단·마침표)이 있어도 같다. 이름 뒤에 한글로 적은 수(‘공사이천만’)도 숫자처럼 본다(Codex 재검토).
  "커피 500 00KRW", "커피 500 00입니다", "커피 500 00이요", "커피 500 00씩", "커피 500 0 카드", "커피 500 0 현금", "커피 500 0.", "공사이천만3천원", "공사삼천만3천원",
];
const WHOLE = [
  "적금 2천3백만원", "적금 3만 5천원", "적금 3만5천", "택시 만 오천원", "적금 백만 3천원", "적금 이천만3천원", "월급 삼백만 이천원", "월급 320만5천원", "대출 3억 5만원", "대출 1억 2천3백4십5만 6천7백8십9원", "월급 10만 5백원", "택시 1.5만원", "월급 1,000만5천원",
  "순천만3000원", "순천만 3000원 입장권", "제일3천원", "오일3천원", "천만다행3천원", "일억만두 3천원", "백만송이 꽃 3천원", "만원짜리 커피 2천원", "쇼핑백2천원", "1일2만원", "용돈 3일5천원", "커피2잔3천원", "세탁 2벌5천원",
  "커피 4500원 3000원", "커피 5000 3000", "택시 13500 00시 반", "커피 4500 00시30분", "커피 4500 00번", "택시 8000 00:30", "콜라 2000 0 칼로리", "콜라 1500 0칼로리", "택시 13500 00 시 반", "택시 13500 0 시 30 분", "커피 4500 00 번", "커피 4500 00카페", "생수 1000 0 도 보관", "학원비 250000 0 층", "공사 이천만3천원", "적금 2천만 택시 3천원", "적금 2천만원 커피 3천원", "적금 100만 원 5천원", "점심 9000원, 커피 4500원", "커피 4500", "커피", "",
];
// 공용 판정은 서버·화면이 넘기는 꼴(정규화한 글 — 띄어 쓴 한글 금액 ‘만 오천원’ 을 붙인다)로 묻는다.
const cutIn = (text) => moneyTextCutV229181(normalizeInputText(text));
await withClock(DAY, async () => {
  for (const text of CUT) check(() => { const rows = parseMultipleTransactions(text, {}); assert(cutIn(text) && amountTextCutV229181(text) && !rows.length && rows.blocked?.message === "amount_incomplete", show([moneyTokenSpans(text).map((s) => s.raw), rows, rows.blocked])); }, `1 일부만 읽힌 금액: ‘${text}’`);
  for (const text of WHOLE) check(() => { const rows = parseMultipleTransactions(text, {}); assert(!cutIn(text) && !amountTextCutV229181(text) && rows.blocked?.message !== "amount_incomplete", show([moneyTokenSpans(text).map((s) => s.raw), rows.blocked])); }, `1 아님: ‘${text}’`);
  // 줄이 다르면 다른 금액이다.
  check(() => { const rows = parseMultipleTransactions("적금 2천만\n3천원 커피", {}); assert(!amountTextCutV229181("적금 2천만\n3천원 커피") && show(rows.map((r) => [r.amount, r.memo])) === show([[20000000, "적금"], [3000, "커피"]]), show([rows, rows.blocked])); }, "1 다음 줄의 금액과 잇지 않는다");
  // 받는 글의 상한(1,500자)보다 훨씬 긴 글로 잰다 — 길이의 제곱이면 몇 초가 걸리고, 한 번만 훑으면 수십 ms 다(기계 차이에 흔들리지 않게).
  for (const [name, text] of [["긴 숫자 뒤의 다른 글자", `가${"1".repeat(60000)}x 2천만3천원`], ["쉼표가 이어진 숫자", `${"1,".repeat(30000)}가 3천원`], ["이어 쓴 단위", `${"만1".repeat(30000)}x 3천원`]]) {
    check(() => { const at = process.hrtime.bigint(); moneyTextCutV229181(text); const ms = Number(process.hrtime.bigint() - at) / 1e6; assert(ms < 700, `${ms.toFixed(1)} ms`); }, `1 긴 글에서도 빠르다(${name}, ${text.length}자)`);
  }
  check(() => { const at = process.hrtime.bigint(); for (const text of [`커피 5${" ".repeat(1400)}000원`, "2천만 ".repeat(300), "100만원".repeat(300), "1 000 ".repeat(250), "만".repeat(1400)]) amountTextCutV229181(text); const ms = Number(process.hrtime.bigint() - at) / 1e6; assert(ms < 400, `${ms.toFixed(1)} ms`); }, "1 되풀이한 금액에서도 빠르다");
  // 달 말 뒤에 날 숫자만 있는 글(‘지난달 25 커피’)의 그 숫자는 금액이 아니다(카카오는 금액 없는 글로 본다).
  for (const [text, want] of [["지난달 25 커피", true], ["지난달 3", true], ["이달 7 택시", true], ["지난달 25일 커피", false], ["지난달 25 커피 4500원", false], ["지난달 4500 커피", false], ["지난달 커피 25", false]]) check(() => assert(cutIn(text) === want, show(moneyTokenSpans(text))), `1 날 숫자뿐인 금액: ‘${text}’ = ${want}`);
  // 금액 하나 자리: 덧말만 붙은 금액은 받고, 금액이 둘이거나 일부만 읽힌 것은 받지 않는다.
  for (const [text, want] of [["50만원", 500000], ["월 90만원", 900000], ["90만원으로", 900000], ["3만 5천원", 35000], ["1,230,000", 1230000], ["12.000원", 12000], [5000, 5000], ["2천만3천원", 0], ["2천만 3천원", 0], ["이월 2천만3천원", 0], ["500 000원", 0], ["1 000", 0], ["50만원 60만원", 0], ["3번 50만원", 0], ["", 0], [null, 0]]) {
    check(() => { const got = parseSingleAmountFieldV229122(text); assert(got === want, show(got)); }, `1 금액 하나 자리: ${JSON.stringify(text)} = ${want}`);
  }
});

// ── 2. 카카오 새 기록: 막을 말은 아무것도 쓰지 않고 되묻고, 지킬 말은 예전과 같은 금액·메모다 ────────────────────────────
for (const [way, room] of WAYS) {
  for (const text of ["적금 2천만3천원", "월급 2천만3천원", "저축 5천만8천원", "적금 1억5천만3천원", "적금 2천만3천원으로 이체", "적금 2천만 3천원", "커피 500 000원", "생수 450 000", "적금 100만원5천원", "커피 1 000원", "어제 적금 2천만3천원", "2천만 3천원", "500 000원", "커피 4500원\n적금 2천만3천원", "커피 4500원, 적금 2천만3천원", "공사2천만3천원", "아이2천만3천원", "기록 공사2천만3천원", "공사이천만3천원", "커피 500 00KRW", "커피 500 00입니다", "커피 500 0 카드", "커피 500 0.", "커피 500 0원", "어제 500 0원 커피"]) {
    const out = await run(text, { room });
    check(() => assert(out.untouched && !out.writes.some((w) => /transactions/.test(w)) && out.text === (room ? inRoom(ASK) : ASK) && out.nlu === "clarify", `${out.nlu} ${show([out.added, out.text])}`), `2 저장하지 않고 되묻는다(${way}): ${JSON.stringify(text)}`);
  }
  for (const [text, rows] of [["택시 13500 00시 반", [today(13500, "택시", "택시 00시 반")]], ["커피 4500 00번", [today(4500, "카페/간식", "커피 00번")]], ["커피 4500 00카페", [today(4500, "카페/간식", "커피 00카페")]], ["콜라 1500 0칼로리", [today(1500, "기타지출", "콜라 0칼로리")]], ["택시 13500 0 시 30 분", [today(13500, "택시", "택시 0 시 30 분")]], ["공사 이천만3천원", [today(20003000, "기타지출", "공사")]], ["적금 2천3백만원", [today(23000000, "저축/투자", "적금")]], ["적금 3만 5천원", [today(35000, "저축/투자", "적금")]], ["택시 만 오천원", [today(15000, "택시", "택시")]], ["적금 백만 3천원", [today(1003000, "저축/투자", "적금")]], ["커피 12.000원", [today(12000, "카페/간식", "커피")]], ["적금 20,003,000원", [today(20003000, "저축/투자", "적금")]], ["적금 1,230,000원", [today(1230000, "저축/투자", "적금")]], ["적금 2천만원, 커피 3천원", [today(20000000, "저축/투자", "적금"), today(3000, "카페/간식", "커피")]]]) {
    const out = await run(text, { room });
    check(() => assert(show([...out.added].sort()) === show([...rows].sort()), show([out.added, out.text])), `2 예전 그대로 저장(${way}): ${JSON.stringify(text)}`);
  }
  // 띄어 쓴 한글 금액은 앞 판의 되묻기 그대로다(나뉘어 읽힌 두 금액·고친 예문·숫자 단추).
  for (const [text, part, example, button] of [["택시 만 오천 현금영수증", "‘만 오천’ 부분이 두 금액(10,000원·5,000원)", "택시 15000원 현금영수증", "오늘기록"], ["만 오천 점심", "‘만 오천’ 부분이 두 금액(10,000원·5,000원)", "15000원 점심", "15000원 점심"], ["삼억 오십 오만 오천원", "‘삼억 오십오만오천원’ 부분이 두 금액(300,000,000원·555,000원)", "300555000원", "300555000원"]]) {
    const out = await run(text, { room });
    check(() => assert(out.untouched && out.text === `${part}으로 나뉘어 읽혀서 저장하지 않았어요.\n한 금액이면 숫자로 다시 보내 주세요.\n예: ${room ? "@말해가계부 " : ""}${example}` && out.nlu === "clarify" && show(out.buttons.map((b) => b.say.replace("@말해가계부 ", ""))) === show([button]), show([out.text, out.buttons])), `2 띄어 쓴 한글 금액은 예전 답 그대로다(${way}): ${text}`);
  }
  const first = await run("적금 2천만3천원", { room, seed: "" });
  check(() => assert(!first.added.length && first.text === (room ? inRoom(ASK) : ASK), show([first.added, first.text])), `2 처음 온 사람도 저장하지 않는다(${way})`);
}

// ── 3. 수정: 일부만 읽힌 금액으로 바꾸지 않고, 금액만 보낸 답이 새 기록이 되지 않는다 ───────────────────────────────
for (const [way, room] of WAYS) {
  for (const [steps, want] of [
    [["수정 01번 금액 2천만3천원"], /얼마로 바꿀까요/], [["수정 01번 금액 500 000원"], /얼마로 바꿀까요/], [["수정 01번", "1", "2천만 3천원"], /금액을 알아듣지 못했어요/], [["수정 01번", "1", "2천만3천원"], /금액을 알아듣지 못했어요/],
    [["01번 2천만3천원으로 바꿔줘"], /얼마로 바꿀까요/], [["01번 이만 5000원으로 바꿔줘"], /얼마로 바꿀까요/], [["01번 500 000원으로 바꿔줘"], /얼마로 바꿀까요/], [["방금꺼 2천만3천원으로 바꿔줘"], /얼마로 바꿀까요/], [["수정 01번", "500 000원으로 바꿔줘"], /얼마로 바꿀까요/], [["커피 2천만3천원으로 바꿔줘"], /금액을 끝까지 읽지 못해/],
    [["수정 01번", "금액 2천만3천원"], /얼마로 바꿀까요/], [["수정 01번", "1", "500 000원"], /금액을 알아듣지 못했어요/], [["수정 01번", "적금 2천만3천원"], /금액을 끝까지 읽지 못해/],
  ]) {
    const out = await run(steps, { room, prepare: savedJustNow });
    check(() => assert(out.untouched && want.test(out.text), show([out.added, out.changed, out.text])), `3 바꾸지도 새로 저장하지도 않는다(${way}): ${steps.join(" → ")}`);
  }
  for (const [steps, amount] of [[["수정 01번 금액 2천3백만원"], 23000000], [["수정 01번 금액 3만 5천원"], 35000], [["수정 01번", "1", "만 오천원"], 15000], [["01번 2천만3천원으로 바꿔줘", "20003000"], 20003000], [["01번 25000원으로 바꿔줘"], 25000]]) {
    const out = await run(steps, { room });
    check(() => assert(show(out.changed) === show([`${today(910, "장보기", "생수")} → ${today(amount, "장보기", "생수")}`]) && !out.added.length, show([out.changed, out.added, out.text])), `3 예전처럼 바꾼다(${way}): ${steps.join(" → ")}`);
  }
}

// ── 4. 예산 ───────────────────────────────────────────────────────────────────────────────
for (const [way, room] of WAYS) {
  for (const answer of ["500 000원", "500 000", "2천만3천원", "2천만 3천원"]) {
    const out = await run(["예산설정", "전체 월 예산", answer], { room });
    check(() => assert(out.untouched && /^금액을 확인하지 못했어요\./.test(out.text) && show(out.flows) === show(["budget_setup/amount"]), show([out.added, out.budgets, out.flows, out.text])), `4 금액 단계는 다시 묻고 그 단계에 남는다(${way}): ${answer}`);
    const next = await run(["예산설정", "전체 월 예산", answer, "50만원", { press: "설정하기" }], { room });
    check(() => assert(show(next.budgets) === show(["2026-12|__total|500000"]) && !next.added.length, show([next.budgets, next.added, next.text])), `4 이어서 제대로 적으면 그 금액 예산이다(${way}): ${answer} → 50만원`);
  }
  for (const answer of ["식비 500 000원", "적금 2천만3천원"]) {
    const out = await run(["예산설정", "전체 월 예산", answer], { room });
    check(() => assert(out.untouched && /^금액을 끝까지 읽지 못해/.test(out.text) && show(out.flows) === show(["budget_setup/amount"]), show([out.added, out.budgets, out.flows, out.text])), `4 금액 단계에 온 기록도 저장하지 않는다(${way}): ${answer}`);
  }
  for (const answer of ["50만원", "90만원으로", "1.5만원"]) {
    const out = await run(["예산설정", "전체 월 예산", answer, { press: "설정하기" }], { room });
    check(() => assert(show(out.budgets) === show([`2026-12|__total|${{ "50만원": 500000, "90만원으로": 900000, "1.5만원": 15000 }[answer]}`]) && !out.added.length, show([out.budgets, out.added, out.text])), `4 예전처럼 그 금액 예산이다(${way}): ${answer}`);
  }
  for (const text of ["예산설정 500 000원", "예산설정 2천만3천원", "식비 예산 500 000원", "예산설정 식비 2천만 3천원", "식비 예산설정 2천만3천원", "예산변경 500 000원"]) {
    const out = await run(text, { room });
    check(() => assert(out.untouched && /^예산을 정하시려는 건가요\? 저장하지 않았어요\./.test(out.text), show([out.budgets, out.added, out.text])), `4 한 줄 예산도 일부만 읽어 정하지 않는다(${way}): ${text}`);
  }
}
{
  const out = await run(["예산설정", "전체 월 예산", "월 90만원", { press: "설정하기" }], {});
  check(() => assert(show(out.budgets) === show(["2026-12|__total|900000"]), show([out.budgets, out.text])), "4 1:1 의 ‘월 90만원’ 은 예전 그대로다");
}

// ── 5. 카카오가 금액을 따로 실어 보낸 요청(엔티티) ─────────────────────────────────────────────────────
for (const [params, text, rows] of [
  [{ amount: "2천만3천원" }, "적금", []], [{ amount: "2천만 3천원" }, "적금 넣음", []], [{ amount: "50만원 60만원" }, "적금 넣음", []],
  [{ amount: "4500원" }, "커피 마심", [today(4500, "카페/간식", "커피 마심")]], [{ amount: 4500 }, "커피 마심", [today(4500, "카페/간식", "커피 마심")]], [{ amount: "3만 5천원" }, "커피 마심", [today(35000, "카페/간식", "커피 마심")]],
]) {
  const out = await run({ text, params }, {});
  const again = parseMultipleTransactions(text, { action: { params } });
  check(() => assert(show(again.map((r) => r.amount)) === show(rows.map((r) => Number(r.split("|")[2]))) && (rows.length || again.blocked?.message === "amount_incomplete"), show([again, again.blocked])), `5 금액 엔티티 ${JSON.stringify(params.amount)} 의 해석`);
  check(() => assert(show(out.added.map((r) => r.split("|")[2])) === show(rows.map((r) => r.split("|")[2])), show([out.added, out.text])), `5 금액 엔티티 ${JSON.stringify(params.amount)} + ‘${text}’`);
}

// ── 6. 결제수단·자산의 잔액 ────────────────────────────────────────────────────────────────────
await fixture(async (fx) => {
  resetIsolate();
  const where = { household_id: "house-home", month: "2026-07" }, assets = () => JSON.parse(settingValue(fx, "payment_assets:house-home")), of = (id) => assets().find((a) => a.id === id)?.balance;
  const start = of("asset-2"), count = assets().length;
  for (const balance of ["2천만 3천원", "2천만3천원", "1억 5천만 3천원", "1억5천만3천원", "1억원 5천만원", "100만원5천원", "50만원 60만원", "5000 3000", "12 34", "500 00", "2만3원", "2만3KRW", "2천만3천KRW"]) {
    const one = await post(fx, "/admin/payment-asset/update", { ...where, id: "asset-2", mode: "balance", balance });
    const edit = await post(fx, "/admin/payment-asset/update", { ...where, id: "asset-2", mode: "edit", name: "급여통장", kind: "bank_account", issuer: "", memo: "", balance, include_in_asset: "on" });
    const made = await post(fx, "/admin/payment-asset/create", { ...where, name: `새통장${balance.length}`, kind: "bank_account", issuer: "", memo: "", balance, include_in_asset: "on" });
    check(() => assert([one, edit, made].every((r) => /err=payment_asset_balance_invalid/.test(r.location)) && of("asset-2") === start && assets().length === count, show([one.location, edit.location, made.location, of("asset-2"), assets().length])), `6 잔액을 일부만 읽어 저장하지 않는다(잔액만·상세 수정·새로 등록): ‘${balance}’`);
  }
  for (const [balance, want] of [["50만KRW", 500000], ["50만 won", 500000], ["3만 5천 KRW", 35000], ["2천3백만원", 23000000], ["3만 5천원", 35000], ["1억 5천만원", 150000000], ["만 오천원", 15000], ["500 000", 500000], ["1 500 000원", 1500000], ["1,500,000", 1500000], ["₩ 50,000", 50000], ["₩오만원", 50000], ["50 만원", 500000], ["약 50만원", 500000], ["1500만", 15000000], ["1.5만원", 15000], ["0", 0]]) {
    const one = await post(fx, "/admin/payment-asset/update", { ...where, id: "asset-2", mode: "balance", balance });
    check(() => assert(/msg=payment_asset_balance_updated/.test(one.location) && of("asset-2") === want, show([one.location, of("asset-2")])), `6 예전처럼 받는다: ‘${balance}’ = ${want}`);
  }
  resetIsolate();
});

// ── 7. 웹 빠른 입력(화면·서버) ──────────────────────────────────────────────────────────────────
const homeScript = await assetText(MOBILE_HOME_JS_ASSET_PATH);
for (const [name, source] of [["홈 스크립트", homeScript], ["홈 셸", await assetText(MOBILE_HOME_SHELL_JS_ASSET_PATH)]]) check(() => assert(source.includes(moneyTextCutV229181.toString()) && source.includes(moneyTokenSpans.toString()), "서버와 다른 글"), `7 ${name} 은 서버와 같은 판정을 싣는다`);
await withClock(DAY, async () => {
  for (const text of ["적금 2천만3천원", "적금 500 000원", "적금 2천만 3천원", "생수 450 000", "공사2천만3천원"]) {
    const page = quickPage(homeScript), got = page.type(text);
    check(() => assert(got.amount === "" && got.block === "amount" && got.disabled === true && got.saves === false && /금액이 분명하지 않습니다/.test(got.after), show(got)), `7 화면: ‘${text}’ 은 금액을 채우지 않고 저장을 막는다`);
    check(() => assert(got.memo === text, show(got)), `7 화면: ‘${text}’ 의 메모에서 금액을 일부만 지우지 않는다`);
    const memoOnly = page.set("memoInput", "적금 고침");
    check(() => assert(memoOnly.amount === "" && memoOnly.block === "amount" && memoOnly.disabled === true && memoOnly.saves === false, show(memoOnly)), `7 화면: ‘${text}’ 뒤에 메모만 고쳐도 저장할 수 없다`);
    const fixed = page.set("amountInput", "20,003,000");
    check(() => assert(fixed.block === "" && fixed.disabled === false && fixed.saves === true, show(fixed)), `7 화면: ‘${text}’ 뒤에 금액 칸을 직접 채우면 저장할 수 있다`);
    const restored = quickPage(homeScript).restore(text, { amountInput: "3,000", memoInput: "적금" });
    check(() => assert(restored.amount === "" && restored.block === "amount" && restored.disabled === true, show(restored)), `7 화면: 임시저장에서 되살린 ‘${text}’ 의 옛 금액(3,000)을 쓰지 않는다`);
    const mine = quickPage(homeScript).restore(text, { amountInput: "20,003,000", memoInput: "적금" }, { amount: "1" });
    check(() => assert(mine.amount === "20,003,000" && mine.block === "" && mine.disabled === false, show(mine)), `7 화면: 임시저장의 직접 넣은 금액은 그대로다(‘${text}’)`);
  }
  for (const [text, amount] of [["적금 2천3백만원", "23,000,000"], ["적금 3만 5천원", "35,000"], ["택시 만 오천원", "15,000"], ["커피 4500원", "4,500"], ["순천만3000원", "3,000"]]) {
    const got = quickPage(homeScript).type(text);
    check(() => assert(got.amount === amount && got.block === "" && got.saves === true, show(got)), `7 화면: ‘${text}’ = ${amount}`);
  }
  // 달 말 뒤의 날 숫자를 금액으로 채우지 않는다(예전: 25원, 저장할 수 있음). 날짜는 읽은 대로 채운다 — 서버 검사(아래)와 같은 날의 화면에서 연·월·일을 모두 본다.
  { const got = quickPage(homeScript, { today: DAY }).type("지난달 25 커피"); check(() => assert(got.amount === "" && got.block === "amount" && got.saves === false && got.date === "2026-11-25", show(got)), "7 화면: ‘지난달 25 커피’ 는 금액을 채우지 않고 날짜는 2026-11-25 다"); }
  // 이 함수를 싣지 않은 화면(옛 자산)도 입력이 멈추지 않는다.
  check(() => { const got = quickPage(homeScript, { without: ["moneyTextCutV229181"] }).type("커피 4500원"); assert(got.amount === "4,500" && got.saves === true, show(got)); }, "7 화면: 판정 함수가 없는 화면에서도 입력이 된다");
  await fixture(async (fx) => {
    resetIsolate();
    for (const [text, amount, day = DAY] of [["적금 2천만3천원", "3000"], ["적금 500 000원", "500"], ["적금 2천만 3천원", "20000000"], ["커피 500\n000원", "500"], ["적금 2천만\n3천원", "20000000"], ["지난달 25 커피", "25", "2026-11-25"]]) {
      const old = await webAdd(fx, { raw_text: text, amount, memo: "적금", transaction_date: day });
      check(() => assert(old.err === "amount_required" && !old.added.length, show([old.err, old.added])), `7 서버: 열어 둔 옛 화면이 보낸 ‘${text}’ + ${amount} 을 저장하지 않는다`);
      const others = await webAdd(fx, { raw_text: text, amount, memo: "적금 고침", transaction_date: day, quick_manual_memo: "1", quick_manual_date: "1", quick_manual_category: "1", quick_manual_payment: "1", quick_manual_type: "1" });
      check(() => assert(others.err === "amount_required" && !others.added.length, show([others.err, others.added])), `7 서버: 금액이 아닌 칸만 고친 ‘${text}’ + ${amount} 도 저장하지 않는다`);
      const typed = await webAdd(fx, { raw_text: text, amount: "20003000", memo: "적금", transaction_date: day, quick_manual_amount: "1" });
      check(() => assert(!typed.err && typed.added.length === 1 && Number(typed.added[0].amount) === 20003000, show([typed.err, typed.added])), `7 서버: 금액 칸을 직접 채운 ‘${text}’ 은 그 금액으로 저장한다`);
      for (const row of typed.added) fx.db.transactions.splice(fx.db.transactions.indexOf(row), 1);
    }
    const plain = await webAdd(fx, { raw_text: "적금 3만 5천원", amount: "35000", memo: "적금" });
    check(() => assert(!plain.err && plain.added.length === 1 && Number(plain.added[0].amount) === 35000, show([plain.err, plain.added])), "7 서버: 끝까지 읽은 금액은 예전처럼 저장한다");
    resetIsolate();
  });
});

// ── 8. 늦은 답·가져오기 ──────────────────────────────────────────────────────────────────────
await withClock(DAY, async () => {
  const late = async (text) => textOf(await kakaoDeferredReply(text, {}).json());
  for (const text of ["적금 2천만3천원", "커피 500 000원", "커피 4500원\n적금 2천만3천원"]) { const got = await late(text); check(() => assert(got === ASK, show(got)), `8 늦은 답도 같은 안내다: ${JSON.stringify(text)}`); }
  for (const text of ["적금 3만 5천원", "수정 01번 금액 2천만3천원", "2천만 3천원"]) { const got = await late(text); check(() => assert(got && got !== ASK, show(got)), `8 늦은 답이 금액을 묻지 않는다: ${JSON.stringify(text)}`); }
  const parse = (text) => parseFlexibleImportRecords(text, "house-home", "", { referenceDate: DAY });
  for (const text of ["12/18 적금 2천만3천원", "12/18 적금 2천만 3천원", "12/18 커피 500 000원"]) check(() => { const got = parse(text); assert(!got.rows.length && got.rejected.length === 1, show([got.rows, got.rejected])); }, `8 가져오기: 일부만 읽힌 금액의 줄은 저장할 줄이 아니다 — ${text}`);
  for (const [text, amount] of [["12/18 적금 2천3백만원", 23000000], ["12/18 적금 3만 5천원", 35000], ["12/18 순천만3000원", 3000]]) check(() => { const got = parse(text); assert(got.rows.length === 1 && Number(got.rows[0].amount) === amount, show([got.rows.map((r) => r.amount), got.rejected])); }, `8 가져오기: 예전 그대로 — ${text} = ${amount}`);
});
finish();
