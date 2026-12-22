#!/usr/bin/env node
// V22.9.181 R2(A5-02·A5-04·A7-04·A7-10·A7-11): 열린 수정 창과 다른 일이 겹칠 때.
//  1. 다음 말을 받을 물음(예산 메뉴·가계부 고르기·예산 확인)을 열면 이 대화의 열린 수정 창을 먼저 닫는다 — 그 물음의 답(‘전체 월 예산’·‘1’·‘7’)이 기록을 바꾸거나 지우지 않게.
//     한 줄 예산 설정과 조회는 창을 그대로 둔다. 창을 읽지 못했거나 닫지 못했거나 그사이 다른 창이 열렸으면 새 물음을 열지 않는다.
//  2. 수정 창의 고치기·지우기는 열 때 본 일곱 칸과 고친 시각이 지금 기록과 같을 때만 한다. 견준 뒤 쓰기 직전에 바뀐 것은 저장소의 조건(일곱 칸)이 막는다.
//     수정 창의 삭제는 조건부 삭제 함수만 쓰고, 함수가 없으면 지우지 않는다. 한 줄 삭제(‘삭제 01번’)는 예전 그대로다.
// 두 채널(1:1·단톡방) 모두 본다. 픽스처 + app.fetch, DB·바깥 요청 없음.
import { DAY, WAYS, run, say, suite } from "./lib-save-guard-v229181.mjs";

const { check, assert, show, finish } = suite("V22.9.181 열린 수정 창 — 새 물음 앞에서 닫기·열 때 본 기록과 견주기 검사 통과");

const STUCK = "수정 창을 닫지 못해 다음 단계로 넘어가지 않았어요. ‘취소’를 보낸 뒤 다시 시도해 주세요.";
const ROOT = "어떤 예산을 설정할까요?";
const CLOSED = (no = "01") => `열려 있던 ${no}번 수정은 닫았어요.`;
const MENTION_LINE = "\n\n단톡방에서는 말 앞에 @말해가계부 를 붙여 보내 주세요.";
// 단톡방 답에서 봇 부르기와 그 안내 줄을 뗀 글(두 채널의 글을 같은 기대로 견주려고).
const plain = (text) => String(text || "").replace(MENTION_LINE, "").replaceAll("@말해가계부 ", "");
const DELETE_RPC = "POST rpc/accountbook_delete_transaction_if_v22988", OLD_DELETE_RPC = "POST rpc/accountbook_delete_transaction_v227";
const labels = (out) => out.buttons.map((button) => button.label);

const windowRow = (fx) => fx.db.accountbook_settings.find((row) => /^kakao_edit_v4:/.test(row.key));
const windowOf = (fx) => { try { return JSON.parse(windowRow(fx)?.value || "null"); } catch { return null; } };
const changeWindow = (change) => (fx) => { const row = windowRow(fx), value = JSON.parse(row.value); change(value); row.value = JSON.stringify(value); };
const waterOf = (fx) => fx.db.transactions.find((row) => Number(row.amount) === 910 || row.id === fx.waterV229181);
// 다른 사람이 그 기록(생수)을 바꾼 일.
const someoneChanges = (patch) => (fx) => { const row = waterOf(fx); fx.waterV229181 = row.id; Object.assign(row, patch); };
const undoOf = (fx) => { try { return (JSON.parse(fx.db.accountbook_settings.find((row) => /^kakao_edit_undo_v4:/.test(row.key))?.value || "null")?.items || []).map((item) => `${item.row?.memo}|${item.row?.amount}`); } catch { return ["깨짐"]; } };
const isWindowKey = (request) => /^eq\.kakao_edit_v4:/.test(request.url.searchParams.get("key") || "");
const failed = (status = 503) => new Response(JSON.stringify({ code: "QA", message: "simulated failure" }), { status, headers: { "content-type": "application/json" } });
const secondRecord = (room) => async (fx) => { await say(fx, "우유 1500원", { room }); };
// 이 사람의 가계부를 하나 더 둔다(가계부 고르기 목록이 뜨게).
const secondHousehold = (fx) => {
  const first = fx.db.households.find((row) => row.id === waterOf(fx).household_id), member = fx.db.household_members.find((row) => row.household_id === first.id);
  fx.db.households.push({ ...first, id: "hh-v229181-second", name: "모임 가계부", invite_code: "SECOND", created_at: "2026-12-22T00:00:00.000Z" });
  fx.db.household_members.push({ ...member, id: "mm-v229181-second", household_id: "hh-v229181-second", user_id: member.user_id, role: "owner", created_at: "2026-12-22T00:00:00.000Z" });
};

// ═══ 1. 새 물음을 열면 수정 창이 닫힌다 ═══════════════════════════════════════════════════════════════
for (const [way, room] of WAYS) {
  // 창의 단계마다: 메뉴(칸을 묻는 중)·내용·금액·분류·날짜 값을 묻는 중·내용 확인을 묻는 중.
  for (const open of room ? [["수정 01번", "4"], ["수정 01번", "1"], ["수정 01번", "6"]] : [["수정 01번"], ["수정 01번", "4"], ["수정 01번", "2"], ["수정 01번", "편의점에서 산 물"]]) {
    const name = `${way} [${open.join(" → ")}]`;
    const menu = await run([...open, "예산설정"], { room });
    check(() => assert(plain(menu.text) === `${ROOT}\n${CLOSED()}` && menu.windows === 0 && menu.flows.join() === "budget_setup/root" && menu.untouched && menu.nlu === "clarify",
      show([menu.text, menu.windows, menu.flows, menu.changed, menu.nlu])), `${name} 예산설정: 창을 닫고 예산 메뉴를 연다`);
    const total = await run([...open, "예산설정", "전체 월 예산"], { room });
    check(() => assert(plain(total.text) === "전체 월 예산을 얼마로 설정할까요?" && total.untouched && total.flows.join() === "budget_setup/amount", show([total.text, total.changed, total.flows])),
      `${name} 예산설정 → 전체 월 예산: 기록은 그대로, 금액을 묻는다`);
  }
  const saved = await run(["수정 01번", "4", "예산설정", "전체 월 예산", "50만원", { press: "설정하기" }], { room });
  check(() => assert(!saved.changed.length && !saved.added.length && saved.budgets.join() === `${DAY.slice(0, 7)}|__total|500000`, show([saved.text, saved.changed, saved.budgets])), `${way} 메뉴로 예산까지 정한다(기록은 그대로)`);
  for (const answer of ["1", "4", "7", "취소"]) {
    const out = await run(["수정 01번", "예산설정", answer], { room });
    check(() => assert(out.untouched && out.windows === 0 && !/번 (?:금액|내용)|삭제했어요/.test(out.text), show([out.text, out.removed, out.changed])), `${way} 메뉴 단계의 창 → 예산설정 → ‘${answer}’: 창의 번호로 읽지 않는다`);
  }
  // 가계부 고르기: 하나뿐이면(1:1) 바로 고르고, 목록이면 번호가 가계부를 고른다. 어느 쪽도 기록을 건드리지 않는다.
  for (const command of ["가계부전환", "다른 가계부"]) for (const answer of ["1", "7", "취소"]) {
    const out = await run(["수정 01번", ...(answer === "1" ? ["4"] : []), command, answer], { room });
    check(() => assert(out.untouched && out.windows === 0, show([out.text, out.changed, out.removed, out.windows])), `${way} 수정 창 → ${command} → ‘${answer}’: 기록을 바꾸거나 지우지 않는다`);
  }
  const list = await run(["수정 01번", "4", "가계부전환"], { room, prepare: secondHousehold });
  check(() => assert(plain(list.text).endsWith(CLOSED()) && list.windows === 0 && list.flows.join() === "household_choice/choose" && list.untouched, show([list.text, list.windows, list.flows])), `${way} 가계부가 둘: 목록을 열며 창을 닫았다고 알린다`);
  const picked = await run(["수정 01번", "4", "가계부전환", "2번"], { room, prepare: secondHousehold });
  check(() => assert(picked.untouched && (room ? /단톡방 연결을 변경할까요/.test(picked.text) : /모임 가계부.*선택했어요/.test(picked.text)), show([picked.text, picked.changed])), `${way} 가계부가 둘: ‘2번’ 은 둘째 가계부다`);
  // 시간이 지난 창이 남아 있어도 ‘1번’ 은 가계부 고르기의 답이다(예전에는 ‘수정이 끝났어요’ 안내를 받았다). 닫았다는 줄은 없다(이미 끝난 창).
  const stale = await run(["수정 01번", "4", changeWindow((value) => { value.updatedAt -= 10 * 60 * 1000; }), "가계부전환"], { room, prepare: secondHousehold });
  check(() => assert(!stale.text.includes("수정은 닫았어요") && stale.windows === 0 && stale.flows.join() === "household_choice/choose", show([stale.text, stale.windows])), `${way} 시간이 지난 창은 알리지 않고 비운다`);
  const staleAnswer = await run(["수정 01번", "4", changeWindow((value) => { value.updatedAt -= 10 * 60 * 1000; }), "가계부전환", "2번"], { room, prepare: secondHousehold });
  check(() => assert(staleAnswer.untouched && /모임 가계부/.test(staleAnswer.text), show(staleAnswer.text)), `${way} 시간이 지난 창 → 가계부전환 → 2번: 둘째 가계부`);
  // 단계 흐름이 열린 채 고치기 명령을 보내면 그 흐름이 먼저 닫힌다 — 창과 흐름은 함께 열려 있지 않다(그래서 흐름 안의 물음은 창을 다시 보지 않는다).
  for (const flow of [["예산설정"], ["예산설정", "전체 월 예산"], ["예산설정", "전체 월 예산", "전체 90만원"], ["예산설정", "카테고리별 예산"], ["이름설정"], ["가계부만들기"], ["초대코드참여"], ["가계부전환"]]) for (const open of room ? ["수정 01번", "01번 생수 분류"] : ["01번 수정", "방금 수정"]) {
    const both = await run([...flow, open], { room, prepare: secondHousehold });
    check(() => assert(!(both.windows && both.flows.length) && both.untouched, show([both.text, both.windows, both.flows])), `${way} [${flow.join(" → ")}] → ${open}: 창과 흐름이 함께 열리지 않는다`);
  }
}

// ═══ 2. 창을 그대로 두는 말 ══════════════════════════════════════════════════════════════════════
for (const [way, room] of WAYS) {
  for (const command of ["예산설정 50만원", "이번달요약", "남은예산", "오늘기록", "정산"]) {
    const kept = await run(["수정 01번", "4", command], { room });
    check(() => assert(kept.windows === 1 && !kept.changed.length && !kept.text.includes("수정은 닫았어요"), show([kept.text, kept.windows, kept.changed])), `${way} ‘${command}’ 는 창을 그대로 둔다`);
    const after = await run(["수정 01번", "4", command, "새메모"], { room });
    check(() => assert(after.changed.length === 1 && after.changed[0].endsWith("|새메모|"), show([after.text, after.changed])), `${way} ‘${command}’ 뒤에도 이어서 고친다`);
  }
  const plainMenu = await run("예산설정", { room });
  check(() => assert(plain(plainMenu.text) === ROOT && plainMenu.flows.join() === "budget_setup/root" && plainMenu.writes.length === 1, show([plainMenu.text, plainMenu.writes])), `${way} 창이 없으면 예전 답 그대로이고 쓰기는 메뉴 하나다`);
  const plainSwitch = await run("가계부전환", { room, prepare: secondHousehold });
  check(() => assert(!plainSwitch.text.includes("수정은 닫았어요") && plainSwitch.writes.length === 1, show([plainSwitch.text, plainSwitch.writes])), `${way} 창이 없으면 가계부전환도 예전 답 그대로다`);
}
// 권한이 없어 메뉴를 열지 않으면 창도 그대로다.
{
  const viewer = await run(["수정 01번", "4", (fx) => { for (const member of fx.db.household_members) if (member.household_id === waterOf(fx).household_id) member.role = "member"; }, "예산설정"], { room: false });
  check(() => assert(/소유자 또는 관리자만/.test(viewer.text) && viewer.windows === 1 && !viewer.flows.length && viewer.untouched, show([viewer.text, viewer.windows, viewer.flows])), "예산을 정할 권한이 없으면 메뉴도 열지 않고 창도 그대로다");
}

// ═══ 3. 닫지 못하면 새 물음을 열지 않는다 ═══════════════════════════════════════════════════════════
for (const [way, room] of WAYS) for (const command of ["예산설정", "가계부전환"]) {
  const readFail = await run(["수정 01번", "4", { text: command, hook: (request) => (request.method === "GET" && isWindowKey(request) ? failed() : null) }], { room, prepare: secondHousehold });
  check(() => assert(plain(readFail.text) === STUCK && !readFail.flows.length && readFail.windows === 1 && readFail.untouched && labels(readFail).join() === "취소", show([readFail.text, readFail.flows, readFail.windows, labels(readFail)])), `${way} ${command}: 창을 읽지 못하면 열지 않는다`);
  const writeFail = await run(["수정 01번", "4", { text: command, hook: (request) => (request.method === "PATCH" && isWindowKey(request) ? failed() : null) }], { room, prepare: secondHousehold });
  check(() => assert(plain(writeFail.text) === STUCK && !writeFail.flows.length && writeFail.windows === 1 && writeFail.untouched && writeFail.nlu === "error", show([writeFail.text, writeFail.flows, writeFail.nlu])), `${way} ${command}: 창을 닫지 못하면 열지 않는다`);
  // 읽은 뒤 닫기 전에 다른 기록(02번)의 창이 열렸다 — 그 창을 지우지 않고 새 물음도 열지 않는다.
  let swapped = null;
  const raced = await run(["수정 01번", "4", (fx) => { swapped = { fx }; }, { text: command, hook: (request) => {
    if (request.method === "PATCH" && isWindowKey(request) && !swapped.done) { swapped.done = true; changeWindow((value) => { value.entryId = "tx-v229181-other"; value.entryNo = "02"; value.updatedAt += 5; })(swapped.fx); }
    return null;
  } }], { room, prepare: secondHousehold, inspect: (fx) => windowOf(fx) });
  check(() => assert(swapped.done && plain(raced.text) === STUCK && !raced.flows.length && raced.inspected?.entryNo === "02" && raced.inspected?.step === "awaiting_value" && raced.untouched, show([raced.text, raced.flows, raced.inspected?.entryNo])),
    `${way} ${command}: 그사이 열린 다른 창은 지우지 않는다`);
  // 같은 기록이어도 그사이 다음 단계로 간 창이면 닫지 않는다.
  swapped = null;
  const moved = await run(["수정 01번", (fx) => { swapped = { fx }; }, { text: command, hook: (request) => {
    if (request.method === "PATCH" && isWindowKey(request) && !swapped.done) { swapped.done = true; changeWindow((value) => { value.step = "awaiting_value"; value.field = "content"; value.updatedAt += 1; })(swapped.fx); }
    return null;
  } }], { room, prepare: secondHousehold, inspect: (fx) => windowOf(fx) });
  check(() => assert(swapped.done && plain(moved.text) === STUCK && moved.inspected?.field === "content" && !moved.flows.length, show([moved.text, moved.inspected])), `${way} ${command}: 그사이 다음 단계로 간 창도 닫지 않는다`);
}

// ═══ 4. 수정 창의 삭제 — 열 때 본 기록일 때만 ══════════════════════════════════════════════════════
const CHANGES = [
  ["금액", { amount: 1910 }], ["내용", { memo: "탄산수" }], ["분류", { category: "외식" }], ["날짜", { transaction_date: "2026-12-20" }], ["결제수단", { payment_method: "국민카드" }],
  ["구분", { type: "income" }], ["지출자", { user_id: "user-v229181-other" }], ["고친 시각만", { updated_at: "2026-12-21T03:00:00.123456+00:00" }],
];
const LOOK = "‘선택한 기록 보기’";
for (const [way, room] of WAYS) {
  for (const [what, patch] of CHANGES) {
    // 창을 열 때 고친 시각이 있던 기록이다(운영의 모든 기록).
    const seed = (fx) => { waterOf(fx).updated_at = "2026-12-21T02:00:00.000001+00:00"; };
    const del = await run(["수정 01번", someoneChanges(patch), "7"], { room, prepare: seed, inspect: (fx) => ({ undo: undoOf(fx), window: windowOf(fx)?.step }) });
    check(() => assert(!del.removed.length && plain(del.text).startsWith("기록이 바뀌어 삭제하지 않았어요. 지금 기록:\n01번 ") && plain(del.text).includes(LOOK) && !del.writes.includes(DELETE_RPC) && !del.writes.includes(OLD_DELETE_RPC)
      && del.inspected.window === "choose_record_or_edit" && !del.inspected.undo.length && labels(del).join() === "선택한 기록 보기,취소", show([del.text, del.removed, del.writes, del.inspected])), `${way} 창을 연 뒤 바뀐 기록(${what})은 ‘7’ 로 지우지 않는다`);
    const edit = await run(["수정 01번", "4", someoneChanges(patch), "새메모"], { room, prepare: seed });
    check(() => assert(!edit.changed.some((line) => line.includes("새메모")) && plain(edit.text).startsWith("그사이 기록이 바뀌었어요. 지금 기록:\n01번 ") && labels(edit).join() === "선택한 기록 보기,취소", show([edit.text, edit.changed])), `${way} 창을 연 뒤 바뀐 기록(${what})은 고치지 않는다`);
  }
  // 고친 시각이 없는 기록이어도 일곱 칸으로 막는다. 빈 값(null)과 빈 글은 다른 값이다.
  for (const [what, patch] of [["내용", { memo: "탄산수" }], ["빈 결제수단 → null", { payment_method: null }]]) {
    const del = await run(["수정 01번", someoneChanges(patch), "7"], { room, prepare: (fx) => { waterOf(fx).payment_method = ""; } });
    check(() => assert(!del.removed.length && del.text.includes("삭제하지 않았어요"), show([del.text, del.removed])), `${way} 고친 시각이 없는 기록 — ${what}: 지우지 않는다`);
  }
  // 다시 보고 나서는 지금 기록으로 지우거나 고친다.
  const again = await run(["수정 01번", someoneChanges({ memo: "탄산수" }), "7", "선택한 기록 보기", "7"], { room });
  check(() => assert(again.replies[2].text.includes("탄산수") && again.removed.length === 1 && again.text.includes("삭제했어요"), show([again.text, again.removed])), `${way} 다시 본 뒤의 ‘7’ 은 지운다`);
  const againEdit = await run(["수정 01번", "4", someoneChanges({ category: "외식" }), "새메모", "선택한 기록 보기", "4", "새메모"], { room });
  check(() => assert(againEdit.changed.length === 1 && againEdit.changed[0].endsWith("|외식|새메모|"), show([againEdit.text, againEdit.changed])), `${way} 다시 본 뒤의 고치기는 바뀐 칸을 그대로 두고 고친다`);

  // 바뀌지 않은 기록: 조건부 삭제 함수로 열 때 본 일곱 칸을 견주며 지우고, 지운 기록은 되돌리기 목록에 있다.
  const ok = await run(["수정 01번", "7"], { room, inspect: (fx) => ({ undo: undoOf(fx), call: fx.db.__rpc_calls?.find?.((item) => item.name === "accountbook_delete_transaction_if_v22988")?.data?.p_expected }) });
  check(() => assert(ok.removed.length === 1 && ok.writes.includes(DELETE_RPC) && !ok.writes.includes(OLD_DELETE_RPC) && ok.inspected.undo.join() === "생수|910"
    && ["type", "amount", "transaction_date", "category", "memo", "payment_method", "user_id"].every((key) => Object.hasOwn(ok.inspected.call || {}, key)) && plain(ok.text).endsWith("되돌리려면: 복구 01번"), show([ok.text, ok.writes, ok.inspected])), `${way} 그대로인 기록의 ‘7’ 은 조건부 삭제 함수로 지운다`);
  for (const command of ["삭제 01번", "수정 01번 삭제"]) {
    const oldLine = await run(command, { room });
    check(() => assert(oldLine.removed.length === 1 && oldLine.writes.includes(OLD_DELETE_RPC) && !oldLine.writes.includes(DELETE_RPC), show([oldLine.text, oldLine.writes])), `${way} 한 줄 삭제 ‘${command}’ 는 예전 함수 그대로다`);
  }

  // 견준 뒤 지우기 직전에 바뀌면 함수가 막는다. 되돌리기 목록에는 앞서 지운 기록만 남는다.
  let shared = null;
  const lastMoment = await run(["수정 01번", (fx) => { shared = fx; }, { text: "7", hook: (request) => {
    if (request.url.pathname.endsWith("/rpc/accountbook_delete_transaction_if_v22988")) someoneChanges({ category: "외식" })(shared);
    return null;
  } }], { room, prepare: async (fx) => { await secondRecord(room)(fx); await say(fx, "삭제 02번", { room }); }, inspect: (fx) => ({ undo: undoOf(fx), window: windowOf(fx)?.step }) });
  check(() => assert(!lastMoment.removed.length && plain(lastMoment.text) === `기록이 바뀌어 삭제하지 않았어요. ${LOOK}로 다시 확인해 주세요.` && lastMoment.inspected.undo.join() === "우유|1500" && lastMoment.inspected.window === "choose_record_or_edit"
    && !lastMoment.text.includes("복구"), show([lastMoment.text, lastMoment.removed, lastMoment.inspected])), `${way} 지우기 직전에 바뀐 기록은 함수가 막고, 되돌리기 목록은 앞의 것 그대로다`);
  // 조건부 삭제 함수가 없으면 조건 없는 삭제로 바꾸지 않는다.
  const noRpc = await run(["수정 01번", { text: "7", hook: (request) => (request.url.pathname.endsWith("/rpc/accountbook_delete_transaction_if_v22988")
    ? new Response(JSON.stringify({ code: "PGRST202", message: "Could not find the function" }), { status: 404, headers: { "content-type": "application/json" } }) : null) }], { room });
  check(() => assert(!noRpc.removed.length && !noRpc.writes.includes(OLD_DELETE_RPC) && noRpc.text.startsWith("기록을 지우지 않았어요."), show([noRpc.text, noRpc.writes])), `${way} 조건부 삭제 함수가 없으면 지우지 않는다`);

  // 쓰기 직전에 다른 칸이 바뀌면 고치지 않는다(고친 시각이 없는 기록 — 일곱 칸 조건만으로).
  shared = null;
  let filters = null;
  const lastEdit = await run(["수정 01번", "4", (fx) => { shared = fx; }, { text: "새메모", hook: (request) => {
    if (request.method === "PATCH" && request.url.pathname.endsWith("/transactions")) { filters = [...request.url.searchParams.keys()]; someoneChanges({ category: "외식" })(shared); }
    return null;
  } }], { room });
  check(() => assert(lastEdit.changed.length === 1 && lastEdit.changed[0].endsWith("|외식|생수|") && plain(lastEdit.text).startsWith("그사이 기록이 바뀌었어요. 지금 기록:\n01번 생수"), show([lastEdit.text, lastEdit.changed])), `${way} 쓰기 직전에 분류가 바뀌면 내용도 바꾸지 않는다`);
  check(() => assert(["type", "amount", "transaction_date", "category", "memo", "payment_method", "user_id"].every((key) => filters?.includes(key)), show(filters)), `${way} 고치는 쓰기의 조건은 일곱 칸 모두다`);
  for (const [name, change, answer] of [["메모", { memo: "탄산수" }, "금액 8000원"], ["결제수단", { payment_method: "현금" }, "금액 8000원"], ["날짜", { transaction_date: "2026-12-20" }, "금액 8000원"], ["종류", { type: "income" }, "금액 8000원"], ["지출자", { user_id: "user-other" }, "금액 8000원"], ["금액", { amount: 1910 }, "내용 새메모"]]) {
    shared = null;
    const raced = await run(["수정 01번", (fx) => { shared = fx; }, { text: answer, hook: (request) => { if (request.method === "PATCH" && request.url.pathname.endsWith("/transactions")) someoneChanges(change)(shared); return null; } }], { room, inspect: (fx) => ({ ...waterOf(fx) }) });
    const row = raced.inspected;
    check(() => assert(Object.entries(change).every(([key, value]) => row[key] === value) && (change.amount ? row.memo === "생수" : Number(row.amount) === 910) && plain(raced.text).startsWith("그사이 기록이 바뀌었어요."), show([raced.text, row])), `${way} 쓰기 직전에 ${name} 이 바뀌면 ‘${answer}’ 도 바꾸지 않는다`);
  }
  const plainEdit = await run(["수정 01번", "내용 새메모"], { room });
  check(() => assert(plainEdit.changed.length === 1 && plainEdit.changed[0].endsWith("|새메모|") && plainEdit.windows === 0, show([plainEdit.text, plainEdit.changed])), `${way} 그대로인 기록은 예전처럼 고친다`);

  // 앞 판에서 연 창(견줄 일곱 칸이 없다): 고친 시각이 같으면 그대로 고치고 지운다. 그것도 없으면 지금 기록을 다시 보게 한다.
  const oldWindow = changeWindow((value) => { delete value.originalRow; }), blankWindow = changeWindow((value) => { delete value.originalRow; delete value.originalRevision; });
  const withRevision = (fx) => { waterOf(fx).updated_at = "2026-12-21T02:00:00.000001+00:00"; };
  const oldDelete = await run(["수정 01번", oldWindow, "7"], { room, prepare: withRevision });
  check(() => assert(oldDelete.removed.length === 1, show([oldDelete.text])), `${way} 앞 판에서 연 창 + 같은 고친 시각: 지운다`);
  const oldChanged = await run(["수정 01번", oldWindow, someoneChanges({ memo: "탄산수", updated_at: "2026-12-21T03:00:00.000001+00:00" }), "7"], { room, prepare: withRevision });
  check(() => assert(!oldChanged.removed.length && oldChanged.text.includes("기록이 바뀌어 삭제하지 않았어요."), show([oldChanged.text])), `${way} 앞 판에서 연 창 + 달라진 고친 시각: 지우지 않는다`);
  for (const [last, before] of [["7", ["수정 01번"]], ["새메모", ["수정 01번", "4"]]]) {
    const unknown = await run([...before, blankWindow, last], { room });
    check(() => assert(!unknown.removed.length && !unknown.changed.length && plain(unknown.text).startsWith("기록을 다시 확인해 주세요. 아무것도 바꾸지 않았어요. 지금 기록:\n01번 생수") && labels(unknown).join() === "선택한 기록 보기,취소", show([unknown.text, unknown.changed])), `${way} 견줄 값이 없는 옛 창 → ‘${last}’: 다시 확인하게 한다`);
  }
  // 분류 단추로 연 창도 같다.
  const step = await run(["모모 9000원", (fx) => { fx.waterV229181 = fx.db.transactions.find((row) => row.memo === "모모")?.id; }, "02번 모모 분류", (fx) => { Object.assign(fx.db.transactions.find((row) => row.id === fx.waterV229181), { memo: "모모상점" }); }, "외식"], { room });
  check(() => assert(!step.added.some((line) => line.includes("|외식|")) && /그사이 기록이 바뀌었어요/.test(step.text), show([step.text, step.added, step.changed])), `${way} 분류를 고르는 창도 그사이 바뀐 기록은 고치지 않는다`);
}

finish();
