#!/usr/bin/env node
// V22.9.181 R3(A8-06·B10-12·B10-13): 예산 설정 단계의 단추가 그 단계 밖에서·다른 질문에 눌려도 잘못 저장하지 않는다.
//  1. 전용 단추의 꼴은 글 전체가 정확히 ‘예산 금액 30만원’(30·50·100)·‘설정하기(kqmtb)’ 일 때만이다. 봇 부르기만 떼고 본다.
//  2. 단추만으로 끝까지 간다(두 채널, 전체·분류 예산). 확인 단추를 누르기 전에는 쓰지 않는다.
//  3. 단계가 없거나(연 적 없음·취소·끝남·만료·다른 단계·다른 사람) 가계부·달·역할이 바뀐 뒤 누르면 기록도 예산도 바뀌지 않는다. 열린 수정 창·다른 단계는 그대로고, 처음 온 사람의
//     계정·가계부도 만들지 않는다. 가계부가 바뀐 뒤에는 말로 한 승낙·금액·분류도 같다.
//  4. 확인 단추는 그 질문의 것만 받는다. 표식 없는 ‘설정하기’ 는 앞 판이 연 질문에서만 받는다.
//  5. 가계부 만들기에만 뜻이 있는 말은 예산 확인·단톡방 연결 확인의 승낙이 아니다. ‘네’·‘좋아요’ 는 예전처럼 승낙이다.
//  6. 단톡방의 맨 ‘30만원’·‘50만원’·‘100만원’(앞 판의 금액 단추가 보내던 글)은 저장하기 전에 한 번 묻는다. 1:1·다른 금액·덧말이 있는 말은 예전 그대로다.
//  7. 늦은 답·연달아 누름. 저장하는 사이 새로 물은 질문은 지우지 않는다.
// 픽스처 + app.fetch, DB·바깥 요청 없음.
import { readFileSync, readdirSync } from "node:fs";
import { BOT, DAY, WAYS, run, say, suite } from "./lib-save-guard-v229181.mjs";
import { failure } from "./lib-audit-v22934.mjs";
import {
  kakaoBudgetConfirmWordV229181, kakaoBudgetQuestionMarkV229181, kakaoRoomBareAmountAskV229181, parseKakaoBudgetButtonV229181,
} from "../src/modules/kakao/budget-buttons-v229181.js";
import { checkKakaoRepeatGuard, kakaoDeferredReply } from "../src/modules/kakao/request-guards.js";
import { isKakaoCreateConfirmYes, isKakaoPlainYesV229181 } from "../src/modules/kakao/household-budget-commands.js";
import { kakaoBudgetAmountQuickReplies } from "../src/modules/kakao/guided-flow-state.js";

const { check, assert, show, finish } = suite("V22.9.181 예산 설정 단추 — 지금 묻는 질문의 단추만 받는다 검사 통과");

const MONTH = DAY.slice(0, 7);
const GONE = "예산 설정이 끝났거나 가계부·달이 바뀌어서 아무것도 바꾸지 않았어요.\n예산을 정하려면 ‘예산설정’을 다시 보내 주세요.";
const AGAIN = "아직 예산을 정하지 않았어요. 지금 묻는 예산은 이거예요.";
const ROLE_FAILED = "권한을 확인하지 못해 아무것도 바꾸지 않았어요. 잠시 후 다시 보내 주세요.";
const question = (won, scope = "전체 월", month = MONTH) => `${month} ${scope} 예산을\n${won}원으로 설정할까요?`;
const MENTION_LINE = "\n\n단톡방에서는 말 앞에 @말해가계부 를 붙여 보내 주세요.";
const plain = (text) => String(text || "").replace(MENTION_LINE, "").replaceAll(`${BOT} `, "");
const labels = (out) => out.buttons.map((button) => button.label);
const AMOUNTS = ["예산 금액 30만원", "예산 금액 50만원", "예산 금액 100만원"];
const TOTAL = ["예산설정", "전체 월 예산"], FOOD = ["예산설정", "카테고리별 예산", "식비"];
const CONFIRM = /^설정하기\([a-z]{5}\)$/;
const ROOM_KEY = "v181-guard-room";

const parsed = (row) => { try { return JSON.parse(row?.value || "null"); } catch { return null; } };
const flowRow = (fx) => fx.db.accountbook_settings.find((row) => /^kakao_flow_v215:/.test(row.key) && parsed(row)?.flow);
const changeFlow = (change) => (fx) => { const row = flowRow(fx), value = parsed(row); change(value); row.value = JSON.stringify(value); };
const waterOf = (fx) => fx.db.transactions.find((row) => Number(row.amount) === 910);
const roleTo = (role) => (fx) => { fx.db.household_members.find((row) => row.household_id === waterOf(fx).household_id && row.user_id === waterOf(fx).user_id).role = role; };
// 이 사람의 가계부를 하나 더 두고, 이 대화가 쓰는 가계부를 그것으로 바꾼다(1:1 은 고른 가계부, 단톡방은 방에 이은 가계부).
const otherHousehold = (room) => (fx) => {
  const water = waterOf(fx), first = fx.db.households.find((row) => row.id === water.household_id), member = fx.db.household_members.find((row) => row.household_id === first.id && row.user_id === water.user_id);
  fx.db.households.push({ ...first, id: "hh-v229181-second", name: "모임 가계부", invite_code: "SECOND", created_at: "2026-12-20T00:00:00.000Z" });
  fx.db.household_members.push({ ...member, id: "mm-v229181-second", household_id: "hh-v229181-second", role: "owner" });
  const rows = fx.db.accountbook_settings.filter((row) => room ? /^kakao_group_link/.test(row.key) && String(row.value).includes(first.id) : row.key.startsWith("kakao_selected_household_v2251:") && row.value === first.id);
  if (!rows.length) throw new Error("바꿀 가계부 설정이 없다");
  for (const row of rows) row.value = String(row.value).replaceAll(first.id, "hh-v229181-second");
};
const membersDown = (request) => request.method === "GET" && request.url.pathname.endsWith("/household_members") ? failure() : null;
const quiet = (out) => out.untouched && !out.aliases.length && !out.households && !out.users;

// ── 1. 꼴 ──────────────────────────────────────────────────────────────────────────────────
for (const [raw, want] of [
  ["예산 금액 30만원", { kind: "amount", text: "예산 금액 30만원", amount: 300000 }],
  ["예산 금액 50만원", { kind: "amount", text: "예산 금액 50만원", amount: 500000 }],
  ["예산 금액 100만원", { kind: "amount", text: "예산 금액 100만원", amount: 1000000 }],
  [`${BOT} 예산 금액 30만원`, { kind: "amount", text: "예산 금액 30만원", amount: 300000 }],
  [" 예산 금액 30만원 ", { kind: "amount", text: "예산 금액 30만원", amount: 300000 }],
  ["설정하기(kqmtb)", { kind: "confirm", text: "설정하기(kqmtb)", mark: "kqmtb" }],
  [`${BOT} 설정하기(abzzz)`, { kind: "confirm", text: "설정하기(abzzz)", mark: "abzzz" }],
]) check(() => assert(show(parseKakaoBudgetButtonV229181(raw)) === show(want), show(parseKakaoBudgetButtonV229181(raw))), `1 단추: ${JSON.stringify(raw)}`);
for (const raw of [
  "", "예산 금액", "예산액30만원", "예산금액30만원", "예산금액 30만원", "예산 금액30만원", "예산  금액 30만원", "예산 금액 30 만원", "예산 금액 ３０만원", "예산 금액 40만원", "예산 금액 300만원", "예산 금액 30만원으로", "예산 금액 30만원.", "예산 금액 30만원\n커피 4500원",
  "커피 4500원\n예산 금액 30만원", "식비 예산 금액 30만원", "기록 예산 금액 30만원",
  "30만원", "설정하기", "설정하기()", "설정하기(abc)", "설정하기(abcd)", "설정하기(abcdef)", "설정하기(ABCDE)", "설정하기(가나다라마)", "설정하기(12345)", "설정하기 (abcde)", "설정하기(abcde)요", "이 이름으로 만들기(abcde)",
]) check(() => assert(parseKakaoBudgetButtonV229181(raw) === null, show(parseKakaoBudgetButtonV229181(raw))), `1 단추가 아니다: ${JSON.stringify(raw)}`);
{
  const marks = Array.from({ length: 400 }, (_, i) => kakaoBudgetQuestionMarkV229181("hh", MONTH, "__total", 300000, 1700000000000 + i));
  check(() => assert(marks.every((mark) => /^[a-hjkmnp-z]{5}$/.test(mark)), show(marks.filter((mark) => !/^[a-hjkmnp-z]{5}$/.test(mark)))), "1 표식은 영문 소문자 다섯(숫자·헷갈리는 글자 없음)");
  check(() => assert(new Set(marks).size === marks.length, String(new Set(marks).size)), "1 같은 금액을 다시 물어도 표식이 다르다(400번 모두)");
  // 세 글자이던 때 같은 표식이 된 두 질문(Codex 처음 검토 P1-06 — 5.7초 사이의 30만원·50만원). 시각을 고정해 견준다.
  const at = (amount, now) => kakaoBudgetQuestionMarkV229181("00000000-0000-4000-8000-000000000001", MONTH, "__total", amount, now);
  check(() => assert(at(300000, 1797822000000) !== at(500000, 1797822005661), show([at(300000, 1797822000000), at(500000, 1797822005661)])), "1 세 글자에서 겹치던 두 질문의 표식이 다르다");
  check(() => assert(kakaoBudgetConfirmWordV229181("kqmtb") === "설정하기(kqmtb)" && ["", undefined, "KQMTB", "12", "kqm", "kqmtbx"].every((mark) => kakaoBudgetConfirmWordV229181(mark) === "설정하기"), "글"), "1 확인 단추의 글 — 표식이 없으면(앞 판이 연 질문) ‘설정하기’");
  const quick = kakaoBudgetAmountQuickReplies().map((item) => `${item.label ?? item[0]}→${item.messageText ?? item[1]}`);
  check(() => assert(show(quick) === show([...AMOUNTS, "직접 입력", "취소"].map((word) => `${word}→${word}`)), show(quick)), "1 금액 단추는 이름 = 보내는 글이다(단톡방 단추는 이름을 보낸다)");
}
// 이 단추들의 글이 다른 곳의 바로답으로 다시 맨 금액이 되지 않게: 카톡 모듈 어디에도 맨 금액을 보내는 단추가 없다.
{
  const dir = new URL("../src/modules/kakao/", import.meta.url), found = [];
  for (const name of readdirSync(dir)) if (name.endsWith(".js")) for (const hit of readFileSync(new URL(name, dir), "utf8").matchAll(/\[\s*["'`]\d[\d,]*\s*(?:천|만|억)?원["'`]\s*,\s*["'`]\d[\d,]*\s*(?:천|만|억)?원["'`]/g)) found.push(`${name}: ${hit[0]}`);
  check(() => assert(!found.length, show(found)), "1 카톡 모듈에 맨 금액을 보내는 단추가 없다");
}

for (const [way, room] of WAYS) {
  const name = (text) => `${text} (${way})`;

  // ── 2. 단추만으로 끝까지 ──────────────────────────────────────────────────────────────────────
  for (const [path, scope, category] of [[TOTAL, "전체 월", "__total"], [FOOD, "식비", "식비"]]) {
    const asked = await run(path, { room });
    check(() => assert(labels(asked).join() === [...AMOUNTS, "직접 입력", "취소"].join() && asked.buttons.every((button) => !button.say || button.say === button.label), show(asked.buttons)), name(`2 ${scope} 금액 물음의 단추`));
    for (const [button, won, amount] of [["예산 금액 30만원", "300,000", 300000], ["예산 금액 50만원", "500,000", 500000], ["예산 금액 100만원", "1,000,000", 1000000]]) {
      const confirm = await run([...path, { press: button }], { room });
      check(() => assert(plain(confirm.text) === question(won, scope) && confirm.untouched && show(confirm.flows) === show(["budget_setup/confirm"]) && confirm.nlu === "clarify" && confirm.intent === "BUDGET_SETUP", show([confirm.text, confirm.budgets, confirm.added, confirm.flows, confirm.nlu, confirm.intent])), name(`2 ${scope} [${button}] → 확인 물음(아직 쓰지 않는다)`));
      check(() => assert(CONFIRM.test(labels(confirm)[0]) && labels(confirm).slice(1).join() === "다시 입력,취소" && labels(confirm).every((label) => label.length <= 14), show(confirm.buttons)), name(`2 ${scope} [${button}] → 확인 단추는 그 질문의 표식을 싣는다`));
      const saved = await run([...path, { press: button }, { press: "설정하기" }], { room });
      check(() => assert(show(saved.budgets) === show([`${MONTH}|${category}|${amount}`]) && !saved.added.length && !saved.changed.length && !saved.removed.length && !saved.flows.length && saved.nlu === "ok", show([saved.budgets, saved.added, saved.flows, saved.text, saved.nlu])), name(`2 ${scope} [${button}][설정하기] → 그 예산만 저장하고 단계를 닫는다`));
      check(() => assert(saved.text.startsWith(`✅ ${scope} 예산을 설정했어요.\n\n설정 금액: ${won}원`) && labels(saved).slice(room ? -3 : -2).join() === (room ? "예산설정,남은예산,기록하기" : "예산설정,남은예산") /* V22.9.187: 단톡방은 맨 끝에 [기록하기] */ && saved.before <= 12, show([saved.text, labels(saved), saved.before])), name(`2 ${scope} [${button}][설정하기] 답·단추는 예전 그대로`));
    }
  }
  {
    const typed = await run([...TOTAL, "45만원", { press: "설정하기" }], { room });
    check(() => assert(show(typed.budgets) === show([`${MONTH}|__total|450000`]) && !typed.added.length, show([typed.budgets, typed.added, typed.text])), name("2 금액을 친 뒤에도 확인 단추로 저장한다"));
    const asked = await run([...TOTAL, "식비로 90만원", "예산으로 정하기", { press: "설정하기" }], { room });
    check(() => assert(show(asked.budgets) === show([`${MONTH}|__total|900000`]) && !asked.added.length, show([asked.budgets, asked.added, asked.text])), name("2 되묻기의 [예산으로 정하기] 뒤에도 확인 단추로 저장한다"));
    const swapped = await run([...TOTAL, { press: "예산 금액 30만원" }, { press: "예산 금액 50만원", from: 1 }], { room });
    check(() => assert(plain(swapped.text) === question("500,000") && swapped.untouched && labels(swapped)[0] !== labels(swapped.replies[2])[0], show([swapped.text, labels(swapped)])), name("2 확인을 묻는 중 앞 카드의 다른 금액을 누르면 그 금액으로 다시 묻는다"));
    const swappedSaved = await run([...TOTAL, { press: "예산 금액 30만원" }, { press: "예산 금액 50만원", from: 1 }, { press: "설정하기" }], { room });
    check(() => assert(show(swappedSaved.budgets) === show([`${MONTH}|__total|500000`]), show(swappedSaved.budgets)), name("2 … 그 확인 단추는 바꾼 금액을 저장한다"));
    const swappedOld = await run([...TOTAL, { press: "예산 금액 30만원" }, { press: "예산 금액 50만원", from: 1 }, { press: "설정하기", from: 2 }], { room });
    check(() => assert(swappedOld.untouched && plain(swappedOld.text) === `${AGAIN}\n${question("500,000")}`, show([swappedOld.budgets, swappedOld.text])), name("2 … 앞 금액의 확인 단추는 저장하지 않는다"));
  }

  // ── 3. 단계 밖 ────────────────────────────────────────────────────────────────────────────
  const done = [...TOTAL, { press: "예산 금액 30만원" }, { press: "설정하기" }];
  const expire = changeFlow((flow) => { if (!(flow.expires_at > Date.now())) throw new Error("열린 단계가 아니다"); flow.expires_at = Date.now() - 1000; });
  for (const [label, before, words = ["예산 금액 30만원", "설정하기(abcde)"], flows = []] of [
    ["단계를 연 적 없음", []],
    ["취소한 뒤", [...TOTAL, "취소"]],
    ["예산 메뉴만 연 뒤", ["예산설정"], ["예산 금액 30만원", "설정하기(abcde)"], ["budget_setup/root"]],
    ["분류를 고르는 중", ["예산설정", "카테고리별 예산"], ["예산 금액 30만원", "설정하기(abcde)"], ["budget_setup/category"]],
    ["이름을 묻는 중", ["내 이름 설정"], ["예산 금액 30만원", "예산 금액 100만원", "설정하기(abcde)"], ["member_alias/name"]],
    ["단계가 만료된 뒤", [...TOTAL, expire]],
  ]) for (const word of words) {
    const out = await run([...before, word], { room });
    check(() => assert(plain(out.text) === GONE && quiet(out) && show(out.flows) === show(flows) && out.nlu === "clarify" && labels(out).join() === "예산설정,오늘기록", show([out.text, out.added, out.budgets, out.flows, out.aliases, out.nlu])), name(`3 ${label} [${word}] → 아무것도 바꾸지 않는다`));
    // 만료된 단계의 줄은 읽을 때마다 비운다(예전 그대로) — 그 쓰기 하나만 있다.
    check(() => assert(show(out.writes) === show(label === "단계가 만료된 뒤" ? ["POST accountbook_settings"] : []), show(out.writes)), name(`3 ${label} [${word}] → DB 에 쓰지 않는다`));
  }
  for (const [label, steps] of [
    ["[예산 금액 30만원]", [...done, { press: "예산 금액 30만원", from: 1 }]],
    ["[설정하기]", [...done, { press: "설정하기", from: 2 }]],
  ]) {
    const out = await run(steps, { room });
    check(() => assert(plain(out.text) === GONE && !out.added.length && show(out.budgets) === show([`${MONTH}|__total|300000`]) && !out.writes.length, show([out.text, out.added, out.budgets, out.writes])), name(`3 저장까지 끝난 뒤 다시 누른 ${label} → 처음 정한 예산 그대로, 지출 없음`));
  }
  // 열린 수정 창은 그대로 있고, 이어 보낸 말이 그 칸의 값이 된다.
  for (const word of ["예산 금액 30만원", "설정하기(abcde)"]) {
    const out = await run(["수정 01번", "1", word], { room });
    check(() => assert(plain(out.text) === GONE && quiet(out) && out.windows === 1, show([out.text, out.changed, out.windows])), name(`3 금액을 묻는 수정 창에서 [${word}] → 기록도 창도 그대로`));
    const next = await run(["수정 01번", "1", word, "1200"], { room });
    check(() => assert(show(next.changed) === show([`${DAY}|expense|910|장보기|생수| → ${DAY}|expense|1200|장보기|생수|`]) && !next.added.length, show([next.changed, next.added, next.text])), name(`3 … 이어 보낸 ‘1200’ 은 그 창의 금액이다 [${word}]`));
  }
  // 처음 온 사람: 계정·가계부·방 연결을 만들지 않는다.
  for (const word of ["예산 금액 30만원", "설정하기(abcde)"]) {
    const out = await run([word], { room, seed: "" });
    check(() => assert(plain(out.text) === GONE && quiet(out) && !out.writes.length && out.calls <= 3, show([out.text, out.users, out.households, out.writes, out.calls])), name(`3 처음 온 사람의 [${word}] → 계정도 가계부도 만들지 않는다`));
  }
  // 가계부가 바뀐 뒤.
  for (const [label, steps] of [
    ["[예산 금액 30만원]", [...TOTAL, otherHousehold(room), "예산 금액 30만원"]],
    ["[설정하기]", [...TOTAL, { press: "예산 금액 30만원" }, otherHousehold(room), { press: "설정하기" }]],
  ]) {
    const out = await run(steps, { room });
    check(() => assert(plain(out.text) === GONE && out.untouched && !out.flows.length, show([out.text, out.added, out.budgets, out.flows])), name(`3 단계를 연 뒤 이 대화의 가계부가 바뀌면 ${label} → 어느 가계부의 예산도 바꾸지 않고 단계를 닫는다`));
    // 닫혔으므로 다음 말은 옛 가계부의 금액 물음에 걸리지 않는다(Codex 재검토 P2-02·P2-T05). 단계를 닫지 못해도(저장소 실패) 아무것도 바꾸지 않는다.
    const next = await run([...steps, "커피 4500원"], { room });
    check(() => assert(show(next.added) === show([`${DAY}|expense|4500|카페/간식|커피| @다른 가계부`]) && !next.budgets.length && !next.flows.length, show([next.text, next.added, next.budgets, next.flows])), name(`3 … ${label} 다음의 기록은 지금 가계부에 저장된다`));
    const last = steps[steps.length - 1], stuck = await run([...steps.slice(0, -1), { ...(last.press ? last : { text: last }), hook: (request) => request.method === "PATCH" && /kakao_flow_v215:/.test(decodeURIComponent(request.url.search)) ? failure() : null }], { room });
    check(() => assert(plain(stuck.text) === GONE && stuck.untouched && stuck.flows.length === 1, show([stuck.text, stuck.budgets, stuck.flows])), name(`3 … 단계를 닫지 못해도 ${label} 은 아무것도 바꾸지 않는다`));
  }
  // 금액을 묻는 중의 한 줄 예산 말·기록 말: 옛 가계부의 물음으로 되묻지 않고 닫는다(Codex 재검토 P2-02). 가계부가 그대로면 예전처럼 되묻는다.
  const MOVED_ASK = "그사이 가계부가 바뀌어 예산 설정을 멈췄어요. 이번 내용은 저장하지 않았어요.\n예산이면 ‘식비 예산 30만원’처럼 한 줄에 하나씩 보내 주세요.\n기록이면 같은 내용을 다시 보내 주세요.";
  for (const word of ["식비 90만원", "월 90만원", "예산정하기 20만원"]) {
    const kept = await run([...TOTAL, word], { room });
    const out = await run([...TOTAL, otherHousehold(room), word], { room });
    // 1:1 의 ‘월 90만원’ 은 강한 기록이 아니라 단계가 금액으로 받는다(예전 그대로) — 가계부가 바뀌었으면 말로 이어 간 금액과 같은 답이다.
    const asAmount = !room && word === "월 90만원";
    check(() => assert(kept.untouched && show(kept.flows) === show([`budget_setup/${asAmount ? "confirm" : "amount"}`]) && ![MOVED_ASK, GONE].includes(plain(kept.text)), show([kept.text, kept.flows, kept.added])), name(`3 가계부가 그대로면 금액을 묻는 중의 ‘${word}’ 는 저장하지 않고 되묻는다`));
    check(() => assert(out.untouched && !out.flows.length && plain(out.text) === (asAmount ? GONE : MOVED_ASK), show([out.text, out.flows, out.added])), name(`3 가계부가 바뀌면 금액을 묻는 중의 ‘${word}’ 는 저장하지 않고 단계를 닫는다`));
    check(() => assert(out.calls <= kept.calls + 1, show([out.calls, kept.calls])), name(`3 … 그 답이 DB 를 더 부르지 않는다(‘${word}’)`));
  }
  // 말로 이어 가는 답도 같다(Codex 처음 검토 P1-09): 예산 물음에는 가계부 이름이 없어, 예전에는 ‘네’ 가 앞서 고른 가계부의 예산을 바꿨다. 표식 없는 ‘설정하기’(앞 판의 단추)도 같은 길이다.
  for (const [label, steps] of [
    ["‘네’", [...TOTAL, { press: "예산 금액 30만원" }, otherHousehold(room), "네"]],
    ["앞 판이 연 물음의 ‘설정하기’", [...TOTAL, "30만원", changeFlow((flow) => { delete flow.data.mark_v229181; }), otherHousehold(room), "설정하기"]],
    ["금액 ‘45만원’", [...TOTAL, otherHousehold(room), "45만원"]],
    ["분류 ‘식비’", ["예산설정", "카테고리별 예산", otherHousehold(room), "식비"]],
    ["메뉴 ‘전체 월 예산’", ["예산설정", otherHousehold(room), "전체 월 예산"]],
  ]) {
    const out = await run(steps, { room });
    check(() => assert(plain(out.text) === GONE && out.untouched && !out.flows.length, show([out.text, out.added, out.budgets, out.flows])), name(`3 … 말로 이어 간 ${label} → 어느 가계부의 예산도 바꾸지 않고 단계를 닫는다`));
  }
  {
    const stopped = await run([...TOTAL, otherHousehold(room), "취소"], { room });
    check(() => assert(stopped.untouched && !stopped.flows.length && /취소/.test(stopped.text), show([stopped.text, stopped.flows])), name("3 … ‘취소’ 는 예전처럼 취소다"));
    const alias = await run(["내 이름 설정", otherHousehold(room), "겨울이"], { room });
    check(() => assert(alias.aliases.join() === "겨울이" && !alias.flows.length, show([alias.text, alias.aliases, alias.flows])), name("3 … 이름을 묻는 단계는 예전처럼 그 단계를 연 가계부의 것이다"));
  }
  // 달이 바뀐 뒤: 금액 단추는 지금 달의 것이 아니고, 확인 단추는 물음에 적힌 달을 저장한다.
  {
    const lastMonth = changeFlow((flow) => { flow.data.month = "2026-11"; });
    const amount = await run([...TOTAL, lastMonth, "예산 금액 30만원"], { room });
    check(() => assert(plain(amount.text) === GONE && amount.untouched, show([amount.text, amount.budgets])), name("3 달이 바뀐 뒤의 금액 단추 → 아무것도 바꾸지 않는다"));
    const confirm = await run([...TOTAL, { press: "예산 금액 30만원" }, lastMonth, { press: "설정하기" }], { room });
    check(() => assert(show(confirm.budgets) === show(["2026-11|__total|300000"]), show([confirm.budgets, confirm.text])), name("3 확인 단추는 그 물음에 적힌 달의 예산을 저장한다"));
  }
  // 역할.
  for (const role of ["member", "viewer"]) for (const [label, steps] of [["금액 단추", [...TOTAL, roleTo(role), "예산 금액 30만원"]], ["확인 단추", [...TOTAL, { press: "예산 금액 30만원" }, roleTo(role), { press: "설정하기" }]]]) {
    const out = await run(steps, { room });
    check(() => assert(plain(out.text) === "예산은 가계부 주인·관리자만 정할 수 있어요." && out.untouched && !out.flows.length, show([out.text, out.budgets, out.flows])), name(`3 단계를 연 뒤 ${role} 이 된 사람의 ${label} → 거절하고 단계를 닫는다`));
  }
  {
    const amount = await run([...TOTAL, { text: "예산 금액 30만원", hook: membersDown }], { room });
    check(() => assert(plain(amount.text) === ROLE_FAILED && amount.untouched && show(amount.flows) === show(["budget_setup/amount"]), show([amount.text, amount.flows])), name("3 역할을 읽지 못하면 금액 단추는 단계를 그대로 둔다"));
    const confirm = await run([...TOTAL, { press: "예산 금액 30만원" }, { press: "설정하기", hook: membersDown }], { room });
    check(() => assert(plain(confirm.text) === ROLE_FAILED && confirm.untouched && show(confirm.flows) === show(["budget_setup/confirm"]), show([confirm.text, confirm.budgets, confirm.flows])), name("3 역할을 읽지 못하면 확인 단추는 저장하지 않는다"));
    const again = await run([...TOTAL, { press: "예산 금액 30만원" }, { press: "설정하기", hook: membersDown }, { press: "설정하기", from: 2 }], { room });
    check(() => assert(show(again.budgets) === show([`${MONTH}|__total|300000`]), show([again.budgets, again.text])), name("3 … 같은 단추를 다시 누르면 이어진다"));
  }
  // 저장소가 답하지 않으면 오류 안내이고 아무것도 바뀌지 않는다.
  for (const [label, path] of [["사용자", "/users"], ["단계", "/accountbook_settings"]]) {
    const down = (request) => request.method === "GET" && request.url.pathname.endsWith(path) ? failure() : null;
    const out = await run([...TOTAL, { press: "예산 금액 30만원" }, { press: "설정하기", hook: down }], { room });
    check(() => assert(out.untouched && out.text && !/설정했어요/.test(out.text), show([out.text, out.budgets])), name(`3 ${label} 읽기가 실패하면 저장하지 않는다`));
  }

  // ── 4. 다른 질문의 확인 단추 ────────────────────────────────────────────────────────────────
  for (const [label, middle] of [["취소하고 새로", ["취소", ...TOTAL]], ["다시 입력해서", ["다시 입력"]]]) {
    const at = 3 + middle.length;
    const old = await run([...TOTAL, { press: "예산 금액 30만원" }, ...middle, { press: "예산 금액 100만원" }, { press: "설정하기", from: 2 }], { room });
    check(() => assert(old.untouched && plain(old.text) === `${AGAIN}\n${question("1,000,000")}` && show(old.flows) === show(["budget_setup/confirm"]) && old.nlu === "clarify" && !old.writes.length, show([old.text, old.budgets, old.flows, old.writes])), name(`4 30만원 물음을 ${label} 100만원을 묻는 중 옛 확인 단추 → 저장하지 않고 지금 물음을 다시 보인다`));
    check(() => assert(labels(old)[0] === labels(old.replies[at])[0] && CONFIRM.test(labels(old)[0]), show([labels(old), labels(old.replies[at])])), name(`4 … 다시 보인 물음의 단추는 지금 물음의 것이다(${label})`));
    const saved = await run([...TOTAL, { press: "예산 금액 30만원" }, ...middle, { press: "예산 금액 100만원" }, { press: "설정하기", from: 2 }, { press: "설정하기" }], { room });
    check(() => assert(show(saved.budgets) === show([`${MONTH}|__total|1000000`]) && !saved.added.length, show([saved.budgets, saved.text])), name(`4 … 그 단추를 누르면 100만원이다(${label})`));
  }
  {
    const amountStep = await run([...TOTAL, { press: "예산 금액 30만원" }, "다시 입력", { press: "설정하기", from: 2 }], { room });
    check(() => assert(amountStep.untouched && plain(amountStep.text) === "아직 예산을 정하지 않았어요.\n전체 월 예산을 얼마로 설정할까요?" && show(amountStep.flows) === show(["budget_setup/amount"]) && labels(amountStep)[0] === "예산 금액 30만원", show([amountStep.text, amountStep.budgets, amountStep.flows])), name("4 ‘다시 입력’ 뒤의 옛 확인 단추 → 저장하지 않고 금액을 다시 묻는다"));
    const bare = await run([...TOTAL, { press: "예산 금액 30만원" }, "설정하기", "설정하기", "설정하기"], { room });
    check(() => assert(bare.untouched && plain(bare.text) === `${AGAIN}\n${question("300,000")}` && show(bare.flows) === show(["budget_setup/confirm"]), show([bare.text, bare.budgets, bare.flows])), name("4 표식 없는 옛 ‘설정하기’ → 몇 번이든 저장하지 않고 지금 물음을 다시 보인다"));
    // 앞 판이 연 물음(표식 없음): 그 판의 단추 ‘설정하기’ 를 그대로 받고, 표식 있는 단추는 받지 않는다(올린 직후 30분).
    const noMark = changeFlow((flow) => { delete flow.data.mark_v229181; });
    const before = await run([...TOTAL, "50만원", noMark, "설정하기"], { room });
    check(() => assert(show(before.budgets) === show([`${MONTH}|__total|500000`]) && !before.flows.length, show([before.budgets, before.text])), name("4 앞 판이 연 물음은 그 판의 ‘설정하기’ 로 저장한다"));
    const mixed = await run([...TOTAL, "50만원", noMark, "설정하기(abcde)"], { room });
    check(() => assert(mixed.untouched && plain(mixed.text) === `${AGAIN}\n${question("500,000")}` && labels(mixed)[0] === "설정하기", show([mixed.text, mixed.budgets, labels(mixed)])), name("4 앞 판이 연 물음에 표식 있는 단추 → 저장하지 않고 그 물음을 다시 보인다"));
  }

  // ── 5. 승낙 ───────────────────────────────────────────────────────────────────────────────
  for (const word of ["이 이름으로 만들기", "이대로 만들기", "만들기", "만들어줘", "만들어 주세요", "생성", "생성해줘", "생성해 주세요"]) {
    const out = await run([...TOTAL, { press: "예산 금액 30만원" }, word], { room });
    check(() => assert(out.untouched && plain(out.text) === `${AGAIN}\n${question("300,000")}` && show(out.flows) === show(["budget_setup/confirm"]), show([out.text, out.budgets, out.flows])), name(`5 예산 확인 중 ‘${word}’ → 저장하지 않고 지금 물음을 다시 보인다`));
  }
  for (const word of ["네", "예", "응", "좋아요", "확인", "진행해줘", "이대로 진행", "ok"]) {
    const out = await run([...TOTAL, { press: "예산 금액 30만원" }, word], { room });
    check(() => assert(show(out.budgets) === show([`${MONTH}|__total|300000`]) && !out.added.length && !out.flows.length, show([out.budgets, out.text])), name(`5 예산 확인 중 ‘${word}’ → 예전처럼 저장한다`));
  }
  {
    const twice = await run([...TOTAL, { press: "예산 금액 30만원" }, "만들기", "만들기"], { room });
    check(() => assert(twice.untouched && !twice.flows.length && /^예산 설정을 멈췄어요\./.test(plain(twice.text)), show([twice.text, twice.flows])), name("5 못 알아들은 말이 두 번이면 예전처럼 단계를 닫는다"));
    const no = await run([...TOTAL, { press: "예산 금액 30만원" }, "아니요"], { room });
    check(() => assert(no.untouched && show(no.flows) === show(["budget_setup/amount"]) && labels(no)[0] === "예산 금액 30만원", show([no.text, no.flows])), name("5 ‘아니요’ → 금액을 다시 묻는다"));
  }

  // ── 6. 맨 금액 ─────────────────────────────────────────────────────────────────────────────
  for (const [word, amount] of [["30만원", 300000], ["50만원", 500000], ["100만원", 1000000]]) {
    const out = await run([word], { room });
    if (!room) {
      check(() => assert(show(out.added) === show([`${DAY}|expense|${amount}|기타지출|기타지출|`]), show([out.added, out.text])), `6 1:1 의 ‘${word}’ 는 예전처럼 지출이다`);
      continue;
    }
    check(() => assert(quiet(out) && plain(out.text) === `‘${word}’만으로는 쓴 돈인지 예산인지 알 수 없어 저장하지 않았어요.\n쓴 돈이면 ‘지출 ${word}’, 들어온 돈이면 ‘수입 ${word}’을 눌러 주세요. 예산은 ‘예산설정’부터 다시 골라 주세요.` && labels(out).join() === `지출 ${word},수입 ${word},예산설정` && out.nlu === "clarify", show([out.text, out.added, labels(out), out.nlu])), `6 단톡방의 ‘${word}’ → 저장하지 않고 묻는다`);
    const other = await run([...TOTAL, "취소", { text: word, user: "v181-guard-other" }], { room });
    check(() => assert(other.untouched, show([other.added, other.text])), `6 단톡방의 다른 사람이 옛 단추 글 ‘${word}’ 를 보내도 저장하지 않는다`);
    const spent = await run([word, { press: "지출" }], { room }), income = await run([word, { press: "수입" }], { room }), menu = await run([word, { press: "예산설정" }], { room });
    check(() => assert(show(spent.added) === show([`${DAY}|expense|${amount}|기타지출|기타지출|`]), show([spent.added, spent.text])), `6 … [지출 ${word}] → 지출로 저장한다`);
    check(() => assert(show(income.added) === show([`${DAY}|income|${amount}|기타수입|기타수입|`]), show([income.added, income.text])), `6 … [수입 ${word}] → 수입으로 저장한다`);
    check(() => assert(menu.untouched && show(menu.flows) === show(["budget_setup/root"]), show([menu.flows, menu.text])), "6 … [예산설정] → 예산 메뉴를 연다");
    const first = await run([word], { room, seed: "" });
    check(() => assert(!first.added.length && first.text.includes(`‘${word}’만으로는`), show([first.added, first.text])), `6 처음 부른 단톡방의 ‘${word}’ 도 저장하지 않는다`);
  }
  for (const [text, row] of [["20만원", "expense|200000|기타지출|기타지출"], ["30만 원", "expense|300000|기타지출|기타지출"], ["300000원", "expense|300000|기타지출|기타지출"], ["30만원 의자", "expense|300000|기타지출|의자"], ["지출 30만원", "expense|300000|기타지출|기타지출"], ["월급 100만원", "income|1000000|급여|월급"]]) {
    const out = await run([text], { room });
    check(() => assert(show(out.added) === show([`${DAY}|${row}|`]), show([out.added, out.text])), name(`6 ‘${text}’ 는 예전처럼 저장한다`));
  }
  {
    const edited = await run(["수정 01번", "1", "30만원"], { room });
    check(() => assert(show(edited.changed) === show([`${DAY}|expense|910|장보기|생수| → ${DAY}|expense|300000|장보기|생수|`]) && !edited.added.length, show([edited.changed, edited.added, edited.text])), name("6 금액을 묻는 수정 창의 ‘30만원’ 은 그 기록의 금액이다"));
    const step = await run([...TOTAL, "30만원"], { room });
    check(() => assert(step.untouched && plain(step.text) === question("300,000"), show([step.text, step.added])), name("6 예산 금액을 묻는 중의 ‘30만원’ 은 예산 금액이다"));
  }
}
check(() => assert(kakaoRoomBareAmountAskV229181("30만원", {}) === null && kakaoRoomBareAmountAskV229181("30만원", { userRequest: { chat: { id: ROOM_KEY, properties: { botGroupKey: ROOM_KEY } } } })?.kind === "budget_tap", "판정"), "6 맨 금액 되묻기는 단톡방에서만이다");

// 단톡방에서 다른 사람이 누른 단추: 그 사람의 단계가 아니므로 아무것도 바꾸지 않고, 연 사람의 단계는 그대로다.
for (const [label, steps, flow] of [
  ["금액 단추", [...TOTAL, { text: "예산 금액 30만원", user: "v181-guard-other" }], "budget_setup/amount"],
  ["확인 단추", [...TOTAL, { press: "예산 금액 30만원" }, { press: "설정하기", user: "v181-guard-other" }], "budget_setup/confirm"],
]) {
  const out = await run(steps, { room: true });
  check(() => assert(plain(out.text) === GONE && quiet(out) && show(out.flows) === show([flow]) && !out.writes.length, show([out.text, out.budgets, out.flows, out.users, out.writes])), `3 단톡방의 다른 사람이 누른 ${label} → 아무것도 바꾸지 않고 연 사람의 단계도 그대로`);
}
// 1:1 에서 연 단계의 단추를 단톡방에서 누르거나 그 반대: 대화마다 단계가 따로다.
{
  const out = await run([...TOTAL, { press: "예산 금액 30만원" }, { press: "설정하기", room: true }], { room: false });
  check(() => assert(plain(out.text) === GONE && out.untouched && show(out.flows) === show(["budget_setup/confirm"]), show([out.text, out.budgets, out.flows])), "3 1:1 의 확인 단추 글을 단톡방에서 보내면 저장하지 않는다");
}

// ── 5-2. 단톡방 연결 확인: 가계부를 만든 직후의 [이 이름으로 만들기] 를 한 번 더 눌러도 방의 가계부가 바뀌지 않는다 ─────────────────
{
  const make = ["새 가계부 만들기", "모임", "겨울 캠핑", "이 이름으로 만들기"];
  const linked = (fx) => fx.db.accountbook_settings.filter((row) => /^kakao_group_link/.test(row.key)).map((row) => String(row.value)).join();
  let start = "";
  const remember = (fx) => { start = linked(fx); };
  const asked = await run([remember, ...make], { room: true });
  check(() => assert(/바꿀까요/.test(asked.text) && asked.households === 1 && labels(asked).slice(-2).join() === "연결하기,아니요", show([asked.text, asked.households, labels(asked)])), "5-2 단톡방에서 가계부를 만들면 이 방에 이을지 묻는다");
  for (const word of ["이 이름으로 만들기", "만들기", "생성"]) {
    const again = await run([remember, ...make, word], { room: true, inspect: (fx) => linked(fx) === start });
    check(() => assert(again.inspected === true && /아직 이 단톡방을/.test(again.text) && again.households === 1, show([again.text, again.inspected, again.households])), `5-2 … 이어서 ‘${word}’ → 방의 가계부는 그대로고 다시 묻는다`);
  }
  for (const word of ["연결하기", "네"]) {
    const bound = await run([remember, ...make, word], { room: true, inspect: (fx) => linked(fx) === start });
    check(() => assert(bound.inspected === false && !/아직 이 단톡방을/.test(bound.text), show([bound.text, bound.inspected])), `5-2 … ‘${word}’ → 예전처럼 새 가계부로 바꾼다`);
  }
}
for (const word of ["이 이름으로 만들기", "이대로 만들기", "만들기", "만들어줘", "만들어 주세요", "생성", "생성해줘", "생성해 주세요"]) check(() => assert(isKakaoCreateConfirmYes(word) && isKakaoCreateConfirmYes(`${word}.`) && !isKakaoPlainYesV229181(word), word), `5 가계부 만들기의 승낙은 예전 그대로다: ${word}`);
for (const word of ["이대로 해줘", "이대로 진행", "확인", "확인했어", "진행", "진행해줘", "좋아", "좋아요", "그래", "그래요", "맞아", "맞아요", "네", "넵", "예", "응", "ㅇㅇ", "오케이", "OK", "Okay", "네!"]) check(() => assert(isKakaoCreateConfirmYes(word) && isKakaoPlainYesV229181(word), word), `5 어느 물음에나 쓰는 승낙: ${word}`);

// ── 7. 늦은 답·연달아 누름 ─────────────────────────────────────────────────────────────────────
for (const [way, room] of WAYS) {
  const payload = { userRequest: { user: { id: "u", properties: { botUserKey: "u" } }, ...(room ? { chat: { id: ROOM_KEY, properties: { botGroupKey: ROOM_KEY } } } : {}) } };
  const late = async (text) => { const body = await kakaoDeferredReply(room ? `${BOT} ${text}` : text, payload).json(); return { text: body.template.outputs.map((item) => item.simpleText?.text || item.textCard?.description || "").join("\n"), buttons: (body.template.quickReplies || []).map((item) => item.label) }; };
  for (const word of AMOUNTS) {
    const out = await late(word);
    check(() => assert(out.text === `확인이 조금 늦어지고 있어요 😊\n잠시 뒤 ‘${word}’ 버튼을 다시 눌러 주세요.` && show(out.buttons) === show([word]), show(out)), `7 늦은 답 [${word}] — 예산 안내나 기록 확인이 아니다(${way})`);
  }
  // 앞 판의 금액 단추가 보내던 맨 금액(Codex 처음 검토 P2-03): 단톡방에서는 묻거나 열린 창·단계가 받으므로 ‘기록 저장 확인’ 이라고 하지 않는다. 1:1 은 예전처럼 기록이다.
  for (const word of ["30만원", "50만원", "100만원"]) {
    const out = await late(word);
    check(() => assert(room ? plain(out.text) === `확인이 조금 늦어지고 있어요 😊\n잠시 뒤 ‘${word}’ 버튼을 눌러 다시 물어봐 주세요.` && show(out.buttons) === show([word]) : out.text.startsWith("기록 저장 확인이 조금 늦어지고 있어요 😊"), show(out)), `7 늦은 답 [${word}] — ${room ? "저장했는지 단정하지 않는다" : "예전처럼 기록 확인이다"}(${way})`);
  }
  const confirm = await late("설정하기(kqmtb)");
  check(() => assert(confirm.text === "예산 저장 확인이 조금 늦어지고 있어요 😊\n잠시 뒤 ‘남은예산’에서 확인해 주세요." && show(confirm.buttons) === show(["남은예산"]), show(confirm)), `7 늦은 답 [설정하기(kqmtb)] — 다시 누르라고 하지 않는다(${way})`);
  for (const word of ["예산 금액 30만원", "설정하기(kqmtb)"]) check(() => assert([1, 2, 3].every(() => { const guard = checkKakaoRepeatGuard("v181-repeat", word, {}, payload); return guard.ok && guard.skipped; }), "반복 방지"), `7 [${word}] 은 반복 방지의 기록 안내를 받지 않는다(${way})`);
  // 금액 단추를 연달아 눌러 앞 요청이 먼저 확인을 물었으면 그 물음을 그대로 보인다(다른 표식으로 덮지 않는다).
  let fixtureNow = null, raced = "";
  const race = (request) => {
    if (raced || request.method !== "PATCH" || !/kakao_flow_v215:/.test(decodeURIComponent(request.url.search))) return null;
    const row = flowRow(fixtureNow), value = parsed(row);
    raced = "abcde";
    row.value = JSON.stringify({ ...value, step: "confirm", data: { ...value.data, amount: 300000, mark_v229181: raced } });
    return null;
  };
  const out = await run([...TOTAL, (fx) => { fixtureNow = fx; }, { press: "예산 금액 30만원", hook: race }], { room });
  check(() => assert(raced === "abcde" && out.untouched && plain(out.text) === question("300,000") && labels(out)[0] === "설정하기(abcde)", show([raced, out.text, labels(out)])), `7 연달아 누른 금액 단추 → 앞 요청이 연 물음을 그대로 보인다(${way})`);
  // 확인 단추의 요청이 저장하는 사이 이 대화의 다른 말이 끼어든다(Codex 처음 검토 P1-05). 먼저 누른 30만원은 누른 차례대로 저장하고, 새로 물은 질문은 남아 이어진다 — 예전에는 저장 뒤의
  // 정리가 그 질문까지 지웠다.
  let between = null;
  const during = (text) => async (request) => {
    if (between || request.method === "GET" || !request.url.pathname.endsWith("/accountbook_budgets")) return null;
    between = {};
    between = await say(fixtureNow, text, { room });
    return null;
  };
  for (const [label, yes] of [["확인 단추", { press: "설정하기" }], ["말로 한 ‘네’", { text: "네" }]]) {
    between = null;
    const kept = await run([...TOTAL, (fx) => { fixtureNow = fx; }, { press: "예산 금액 30만원" }, { ...yes, hook: during("예산 금액 50만원") }], { room });
    check(() => assert(plain(between?.text) === question("500,000") && show(kept.budgets) === show([`${MONTH}|__total|300000`]) && show(kept.flows) === show(["budget_setup/confirm"]) && kept.text.startsWith("✅ 전체 월 예산을 설정했어요."),
      show([between?.text, kept.text, kept.budgets, kept.flows])), `7 ${label}로 30만원을 저장하는 사이 물은 50만원 질문은 남는다(${way})`);
    between = null;
    const next = await run([...TOTAL, (fx) => { fixtureNow = fx; }, { press: "예산 금액 30만원" }, { ...yes, hook: during("예산 금액 50만원") }, (fx) => say(fx, between.buttons[0].label, { room }), "오늘기록"], { room });
    check(() => assert(show(next.budgets) === show([`${MONTH}|__total|500000`]) && !next.flows.length && !next.added.length, show([next.budgets, next.flows])), `7 … 그 질문의 확인 단추로 50만원을 저장한다(${label}, ${way})`);
    between = null;
    const cancelled = await run([...TOTAL, (fx) => { fixtureNow = fx; }, { press: "예산 금액 30만원" }, { ...yes, hook: during("취소") }], { room });
    check(() => assert(show(cancelled.budgets) === show([`${MONTH}|__total|300000`]) && !cancelled.flows.length && !cancelled.added.length, show([between?.text, cancelled.budgets, cancelled.flows])), `7 … 저장하는 사이의 ‘취소’ 뒤에도 닫힌 채다(${label}, ${way})`);
    // 정리 쓰기만 실패하면 예산은 저장하고 정리가 늦어졌다고 알린다(예전 글 그대로).
    const stuck = await run([...TOTAL, { press: "예산 금액 30만원" }, { ...yes, hook: (request) => request.method === "PATCH" && /kakao_flow_v215:/.test(decodeURIComponent(request.url.search)) ? failure() : null }], { room });
    check(() => assert(show(stuck.budgets) === show([`${MONTH}|__total|300000`]) && stuck.text.includes("진행 상태 정리가 지연됐어요") && show(stuck.flows) === show(["budget_setup/confirm"]), show([stuck.text, stuck.budgets, stuck.flows])), `7 … 정리만 실패하면 저장했다고 답하고 정리가 늦어졌다고 알린다(${label}, ${way})`);
  }
  // 저장하는 사이 알아듣지 못한 말이 같은 물음을 다시 보이면 횟수만 바뀐다(Codex 재검토 P1-02). 저장을 마치면 그 물음도 닫는다 — 앞 고침에서는 남아, 웹에서 80만원으로 바꾼 뒤 이미 쓴
  // 확인 단추를 다시 누르면 30만원으로 돌아갔다. 겹치는 차례 둘(확인이 먼저 읽음·알아듣지 못한 말이 먼저 읽음)을 모두 본다.
  const webTo80 = (fx) => { fx.db.accountbook_budgets.find((row) => row.month === MONTH && row.category === "__total" && row.household_id === waterOf(fx).household_id).amount = 800000; };
  const isFlowSave = (request) => request.method !== "GET" && /kakao_flow_v215:/.test(decodeURIComponent(request.url.search) + String(request.init?.body || ""));
  for (const [label, yes] of [["확인 단추", { press: "설정하기" }], ["말로 한 ‘네’", { text: "네" }]]) {
    between = null;
    const closed = await run([...TOTAL, (fx) => { fixtureNow = fx; }, { press: "예산 금액 30만원" }, { ...yes, hook: during("무슨말이지") }, webTo80, { press: "설정하기", from: 2 }], { room });
    check(() => assert(plain(between?.text).endsWith(question("300,000")) && closed.replies[3].text.startsWith("✅ 전체 월 예산을 설정했어요.") && plain(closed.text) === GONE && show(closed.budgets) === show([`${MONTH}|__total|800000`]) && !closed.flows.length && !closed.added.length,
      show([between?.text, closed.replies[3].text, closed.text, closed.budgets, closed.flows])), `7 ${label}로 저장하는 사이 같은 물음을 다시 보였어도 그 물음은 닫힌다 — 쓴 단추는 웹에서 바꾼 예산을 되돌리지 않는다(${way})`);
  }
  let saved = null;
  const saveFirst = async (request) => { if (saved || !isFlowSave(request)) return null; saved = {}; saved = await say(fixtureNow, `설정하기(${parsed(flowRow(fixtureNow)).data.mark_v229181})`, { room }); return null; };
  const unsaid = await run([...TOTAL, (fx) => { fixtureNow = fx; }, { press: "예산 금액 30만원" }, { text: "무슨말이지", hook: saveFirst }, webTo80, { press: "설정하기", from: 2 }], { room });
  check(() => assert(saved?.text.startsWith("✅ 전체 월 예산을 설정했어요.") && plain(unsaid.replies[3].text) === GONE && plain(unsaid.text) === GONE && show(unsaid.budgets) === show([`${MONTH}|__total|800000`]) && !unsaid.flows.length, show([saved?.text, unsaid.replies[3].text, unsaid.text, unsaid.budgets, unsaid.flows])),
    `7 알아듣지 못한 말이 물음을 다시 적기 전에 저장이 끝났으면 물음을 되살리지 않는다(${way})`);
  {
    let twin = null;
    const both = await run([...TOTAL, (fx) => { fixtureNow = fx; }, { press: "예산 금액 30만원" }, { text: "무슨말이지", hook: async (request) => { if (twin || !isFlowSave(request)) return null; twin = {}; twin = await say(fixtureNow, "무슨말이지", { room }); return null; } }], { room });
    check(() => assert(twin?.text === both.text && plain(both.text).endsWith(question("300,000")) && show(both.flows) === show(["budget_setup/confirm"]) && both.untouched, show([twin?.text, both.text, both.flows])), `7 같은 말을 두 번 보내 겹쳐도 둘 다 같은 물음을 다시 보인다(${way})`);
  }
  // 같은 Worker 에서 겹친 확인 단추 두 번: 둘 다 저장했다고 답하고 예산은 한 줄이다(같은 값을 덮는다).
  {
    const twins = [];
    const twice = await run([...TOTAL, { press: "예산 금액 30만원" }, async (fx) => {
      const word = `설정하기(${parsed(flowRow(fx)).data.mark_v229181})`;
      twins.push(...await Promise.all([say(fx, word, { room }), say(fx, word, { room, together: true })]));
    }, "오늘기록"], { room, inspect: (fx) => fx.db.accountbook_budgets.filter((row) => row.month === MONTH && row.category === "__total" && row.household_id === waterOf(fx).household_id).length });
    check(() => assert(twins.length === 2 && twins.every((item) => item.text.startsWith("✅ 전체 월 예산을 설정했어요.\n\n설정 금액: 300,000원")) && twice.inspected === 1 && show(twice.budgets) === show([`${MONTH}|__total|300000`]) && !twice.flows.length, show([twins.map((item) => item.text), twice.inspected, twice.budgets, twice.flows])), `7 같은 Worker 에서 겹친 확인 단추 두 번 → 예산은 한 줄이고 둘 다 저장했다고 답한다(${way})`);
  }
  let replaced = "";
  const other = (request) => {
    if (replaced || request.method !== "PATCH" || !/kakao_flow_v215:/.test(decodeURIComponent(request.url.search))) return null;
    replaced = "yes";
    flowRow(fixtureNow).value = JSON.stringify({ flow: "member_alias", step: "name", data: { household_id: waterOf(fixtureNow).household_id }, attempts: 0, state_version: "v2254", expires_at: Date.now() + 600000 });
    return null;
  };
  const lost = await run([...TOTAL, (fx) => { fixtureNow = fx; }, { press: "예산 금액 30만원", hook: other }], { room });
  check(() => assert(replaced && plain(lost.text) === GONE && lost.untouched && show(lost.flows) === show(["member_alias/name"]), show([lost.text, lost.flows])), `7 그사이 다른 단계가 열렸으면 덮지 않는다(${way})`);
}

finish();
