#!/usr/bin/env node
// V22.9.181 R2(A5-02·A5-04·A7-04·A7-10·A7-11): 열린 수정 창과 다른 일이 겹칠 때.
//  1. 다음 말을 받을 물음(예산 메뉴·가계부 고르기·예산 확인)을 열면 이 대화의 열린 수정 창을 먼저 닫는다 — 그 물음의 답(‘전체 월 예산’·‘1’·‘7’)이 기록을 바꾸거나 지우지 않게.
//     한 줄 예산 설정과 조회는 창을 그대로 둔다. 창을 읽지 못했거나 닫지 못했거나 그사이 다른 창이 열렸으면 새 물음을 열지 않는다. 닫힌 창은 먼저 시작한 요청의 단계 저장으로 되살아나지
//     않는다(3-2).
//  2. 수정 창의 고치기·지우기는 열 때 본 일곱 칸과 고친 시각이 지금 기록과 같을 때만 한다. 견준 뒤 쓰기 직전에 바뀐 것은 저장소의 조건(일곱 칸)이 막는다.
//     수정 창의 삭제는 조건부 삭제 함수만 쓰고, 함수가 없으면 지우지 않는다. 한 줄 삭제(‘삭제 01번’)는 예전 그대로다.
// 두 채널(1:1·단톡방) 모두 본다. 픽스처 + app.fetch, DB·바깥 요청 없음.
import { DAY, WAYS, addCategory, run, say, suite } from "./lib-save-guard-v229181.mjs";
import { kakaoCategoryStepPickTextV229165 } from "../src/modules/kakao/edit-session-v4.js";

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
// 수정 창·복구 목록의 설정 줄을 읽거나 쓰는 요청(여러 열쇠를 함께 읽는 요청도).
const touches = (prefix) => (request) => `${decodeURIComponent(request.url.search)}${String(request.init?.body || "")}`.includes(prefix);
const touchesWindow = touches("kakao_edit_v4:"), touchesUndo = touches("kakao_edit_undo_v4:");
const failed = (status = 503) => new Response(JSON.stringify({ code: "QA", message: "simulated failure" }), { status, headers: { "content-type": "application/json" } });
const secondRecord = (room) => async (fx) => { await say(fx, "우유 1500원", { room }); };
// 이 사람의 가계부를 하나 더 둔다(가계부 고르기 목록이 뜨게). 목록은 늦게 만든 것부터라, 첫 가계부보다 하루 앞에 만든 것으로 두어 언제 돌려도 2번이다.
const secondHousehold = (fx) => {
  const first = fx.db.households.find((row) => row.id === waterOf(fx).household_id), member = fx.db.household_members.find((row) => row.household_id === first.id);
  const earlier = (row) => new Date(Date.parse(row.created_at) - 86400000).toISOString();
  fx.db.households.push({ ...first, id: "hh-v229181-second", name: "모임 가계부", invite_code: "SECOND", created_at: earlier(first) });
  fx.db.household_members.push({ ...member, id: "mm-v229181-second", household_id: "hh-v229181-second", user_id: member.user_id, role: "owner", created_at: earlier(member) });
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

// ═══ 3-2. 닫힌 창은 되살아나지 않는다(Codex 처음 검토 P1-03) ═══════════════════════════════════════════
// 요청 A 가 창을 읽고 다음 단계를 적기 직전에 요청 B 가 끼어든다.
const MOVED = "그사이 수정 창이 닫혔거나 바뀌었어요. 기록은 바꾸지 않았어요.\n이어서 고치려면 ‘오늘기록’에서 번호를 보고 다시 보내 주세요.";
const isStepSave = (request) => request.method === "PATCH" && isWindowKey(request) && /"entryId"/.test(String(request.init?.body || "").replaceAll("\\", ""));
// 끼어들기 하나: during(fx 를 담아 둔 상자, B 의 말) → A 의 hook. B 의 답은 상자의 between 에 남는다.
const during = (box, text, room, when = isStepSave) => async (request) => {
  if (box.between || !when(request)) return null;
  box.between = {};
  box.between = typeof text === "function" ? await text(box.fx) : await say(box.fx, text, { room });
  return null;
};
const boxed = (box) => (fx) => { box.fx = fx; };
// 시계를 한 시각(ms)에 묶는다 — 겹친 두 쓰기의 시각까지 같은 일을 만든다(창의 updatedAt 만으로는 두 쓰기를 가르지 못한다).
// 걸음 stop 부터 묶고(그 앞의 첫 기록은 보통 시계로 만든다) 끝나면 되돌린다.
const frozen = async (task) => { const now = Date.now; try { return await task(() => { const at = now(); Date.now = () => at; }); } finally { Date.now = now; } };
// 그 요청이 창의 설정 줄에 보낸 것을 차례대로 적는다(쓰기는 바뀐 줄 수까지). 끼어든 요청(box.between 이 아직 빈 동안)의 것은 적지 않는다.
const tracked = (box, inner = () => null) => async (request) => {
  await inner(request);
  if (!touchesWindow(request) || (box.between && !box.between.text)) return null;
  const response = await request.forward();
  (box.trail ||= []).push(request.method === "GET" ? "GET" : `${request.method} ${JSON.parse(await response.clone().text() || "[]").length}`);
  return response;
};
for (const [way, room] of WAYS) {
  // 메뉴에서 고른 번호·칸 이름·내용 확인 물음·도움말 — 모두 창을 이어 가는 답이다.
  for (const [label, open, answer] of [["내용 번호 ‘4’", ["수정 01번"], "4"], ["금액 번호 ‘1’", ["수정 01번"], "1"], ["분류 번호 ‘2’", ["수정 01번"], "2"], ["못 읽은 날짜", ["수정 01번", "6"], "모르는날"], ["내용 확인 물음", ["수정 01번"], "편의점에서 산 물"]]) {
    for (const [command, next, flow] of [["예산설정", "전체 월 예산", "budget_setup/amount"], ["취소", "커피 4500원", ""]]) {
      const box = {};
      const out = await run([...open, boxed(box), { text: answer, hook: during(box, command, room) }, next], { room, inspect: (fx) => windowOf(fx) });
      const late = out.replies[out.replies.length - 2];
      check(() => assert(box.between?.text && plain(late.text) === MOVED && labels(late).join() === "오늘기록" && late.nlu !== "error", show([box.between?.text, late.text, labels(late), late.nlu])), `${way} ${label} 를 적기 전에 ‘${command}’ 가 창을 닫음: 되살리지 않고 알린다`);
      check(() => assert(!out.changed.length && !out.removed.length && out.windows === 0 && out.flows.join() === flow && (command === "취소" ? out.added.join() === `${DAY}|expense|4500|카페/간식|커피|` : !out.added.length), show([out.text, out.changed, out.added, out.windows, out.flows])), `${way} ${label} … 이어 보낸 ‘${next}’ 은 01번을 바꾸지 않는다(${command})`);
    }
  }
  // 그사이 다른 기록의 창이 열렸으면 그 창을 덮지 않는다.
  {
    const box = {};
    const out = await run(["수정 01번", boxed(box), { text: "4", hook: during(box, "수정 02번", room) }, "금액 1700원"], { room, prepare: secondRecord(room) });
    check(() => assert(plain(out.replies[1].text) === MOVED && out.changed.length === 1 && /\|1500\|.*우유.* → .*\|1700\|.*우유/.test(out.changed[0]), show([out.replies[1].text, out.changed, out.text])), `${way} 그사이 연 02번의 창은 그대로고 이어 보낸 답은 02번의 것이다`);
  }
  // ‘선택한 기록 보기’ 와, 지우지 못해 다시 보게 하는 답도 같다.
  {
    const box = {};
    const look = await run(["수정 01번", someoneChanges({ memo: "탄산수" }), "7", boxed(box), { text: "선택한 기록 보기", hook: during(box, "예산설정", room) }, "전체 월 예산"], { room });
    check(() => assert(plain(look.replies[2].text) === MOVED && look.windows === 0 && look.flows.join() === "budget_setup/amount" && !look.changed.some((line) => line.includes("전체 월 예산")), show([look.replies[2].text, look.windows, look.flows, look.changed])), `${way} ‘선택한 기록 보기’ 를 적기 전에 창이 닫힘: 되살리지 않는다`);
    const box2 = {};
    const again = await run(["수정 01번", someoneChanges({ memo: "탄산수" }), boxed(box2), { text: "7", hook: during(box2, "예산설정", room) }, "전체 월 예산"], { room });
    check(() => assert(plain(again.replies[1].text) === MOVED && !again.removed.length && again.windows === 0 && again.flows.join() === "budget_setup/amount", show([again.replies[1].text, again.removed, again.windows])), `${way} 바뀐 기록을 알리는 답을 적기 전에 창이 닫힘: 되살리지 않는다`);
  }
  // 분류를 고르는 창에서 지운 분류의 단추를 누르면 창의 번호 목록을 다시 적는다. 그사이 창이 닫혔으면 되살리지 않고, 두 번 누른 것이면 같은 답이다.
  {
    const names = ["둘분류", "셋분류"];
    const removeSecond = (fx) => {
      fx.db.accountbook_categories = (fx.db.accountbook_categories || []).filter((row) => row.name !== names[0]);
      const row = fx.db.accountbook_settings.find((item) => /^custom_categories:/.test(item.key) && String(item.value).includes(names[0]));
      row.value = JSON.stringify(JSON.parse(row.value).filter((item) => item.name !== names[0]));
    };
    const open = ["모모 9000원", (fx) => names.forEach((name) => addCategory(fx, name)), "02번 모모 분류"];
    const plainPick = await run([...open, removeSecond, { press: names[0] }], { room, inspect: (fx) => windowOf(fx)?.valueOptions });
    check(() => assert(plain(plainPick.text).startsWith(`‘${names[0]}’ 분류는 지금 가계부 분류 목록에 없어 02번 기록의 분류를 바꾸지 않았어요.`) && plainPick.windows === 1 && !plainPick.inspected.includes(names[0]) && plainPick.inspected.includes(names[1]) && labels(plainPick).some((label) => label.startsWith(names[1])), show([plainPick.text, plainPick.inspected, labels(plainPick)])), `${way} 지운 분류의 단추: 창의 목록에서도 뺀다(예전 그대로)`);
    const box = {};
    const closed = await run([...open, removeSecond, boxed(box), { press: names[0], from: 1, hook: during(box, "예산설정", room) }, "전체 월 예산"], { room });
    check(() => assert(plain(closed.replies[2].text) === MOVED && closed.windows === 0 && closed.flows.join() === "budget_setup/amount" && !closed.changed.length, show([closed.replies[2].text, closed.windows, closed.flows, closed.changed])), `${way} … 목록을 다시 적기 전에 창이 닫힘: 되살리지 않는다`);
    const box2 = {};
    const twice = await run([...open, removeSecond, boxed(box2), { press: names[0], from: 1, hook: during(box2, (fx) => say(fx, kakaoCategoryStepPickTextV229165(names[0], "02", { id: windowOf(fx).entryId, room }), { room }), room) }], { room, inspect: (fx) => windowOf(fx)?.valueOptions });
    check(() => assert(box2.between?.text === twice.text && plain(twice.text) === plain(plainPick.text) && show(twice.inspected) === show(plainPick.inspected), show([box2.between?.text, twice.text, twice.inspected])), `${way} … 같은 단추를 두 번 누름(겹친 요청): 둘 다 같은 답이다`);
    // 목록만 갱신하는 쓰기는 시각을 바꾸지 않는다(창의 시한은 그대로). 그래도 먼저 창을 읽은 ‘도움말’ 이 앞 목록으로 되돌리지 않는다(Codex 재검토 P1-05): 예전에는 새로 보인 목록의 3번이 앞 목록의
    // 3번으로 저장됐다.
    const more = [names[0], names[1], "넷분류"], refresh = {};
    const third = await run(["모모 9000원", (fx) => more.forEach((name) => addCategory(fx, name)), "02번 모모 분류", removeSecond, boxed(refresh), { text: "도움말", hook: during(refresh, async (fx) => {
      refresh.before = windowOf(fx);
      const reply = await say(fx, kakaoCategoryStepPickTextV229165(names[0], "02", { id: refresh.before.entryId, room }), { room });
      refresh.after = windowOf(fx);
      return reply;
    }, room) }, "3"], { room });
    check(() => assert(refresh.after?.updatedAt === refresh.before?.updatedAt && refresh.after.valueOptions[2] !== refresh.before.valueOptions[2] && plain(third.replies[2].text) === MOVED && show(third.added) === show([`${DAY}|expense|9000|${refresh.after.valueOptions[2]}|모모|`]),
      show([refresh.before?.valueOptions?.slice(0, 4), refresh.after?.valueOptions?.slice(0, 4), third.replies[2].text, third.added])), `${way} … 목록을 갱신하는 사이의 ‘도움말’ 은 앞 목록으로 되돌리지 않고, ‘3’ 은 새로 보인 목록의 3번이다`);
  }
  // 같은 번호를 두 번 눌러 먼저 온 쪽이 같은 물음을 이미 적었으면 예전처럼 같은 물음을 보인다.
  for (const [first, field] of [["4", "content"], ["1", "amount"]]) {
    const box = {};
    const twice = await frozen((stop) => run([stop, "수정 01번", boxed(box), { text: first, hook: tracked(box, during(box, first, room)) }], { room, inspect: (fx) => windowOf(fx) }));
    check(() => assert(box.between?.text === twice.text && plain(twice.text) !== MOVED && twice.inspected?.field === field && twice.inspected?.step === "awaiting_value" && twice.untouched, show([box.between?.text, twice.text, twice.inspected])), `${way} ‘${first}’ 를 두 번 누름(겹친 요청): 둘 다 같은 물음이고 창이 열려 있다`);
    // 뒤에 온 요청은 적지 못하고(0줄) 지금 창을 한 번 다시 읽어 같은 물음인지 본다 — 같은 시각(ms)에 쓴 창이어도 0줄이다.
    check(() => assert(show(box.trail) === show(["GET", "PATCH 0", "GET"]), show(box.trail)), `${way} … 뒤에 온 요청: 읽기 → 0줄 → 다시 읽기`);
  }
  // 같은 시각에 쓴 창이라도 다른 물음이면 덮지 않는다(Codex 재검토 P1-05): 예전에는 두 쓰기가 모두 됐고, 금액을 묻는 창에 보낸 ‘1200’ 이 내용이 됐다.
  for (const [mine, theirs, answer, want] of [["4", "1", "1200", `${DAY}|expense|910|장보기|생수| → ${DAY}|expense|1200|장보기|생수|`], ["1", "4", "탄산수", `${DAY}|expense|910|장보기|생수| → ${DAY}|expense|910|장보기|탄산수|`]]) {
    const box = {};
    const out = await frozen((stop) => run([stop, "수정 01번", boxed(box), { text: mine, hook: tracked(box, during(box, theirs, room)) }, answer], { room }));
    check(() => assert(plain(out.replies[1].text) === MOVED && show(box.trail) === show(["GET", "PATCH 0", "GET"]) && show(out.changed) === show([want]) && !out.added.length, show([out.replies[1].text, box.trail, out.changed])), `${way} ‘${mine}’ 를 적기 전에 ‘${theirs}’ 가 먼저 적힘: 덮지 않고, 이어 보낸 ‘${answer}’ 은 먼저 적힌 칸의 값이다`);
  }
  // 같은 단계·같은 글이어도 확인할 값이 다르면 같은 물음이 아니다(Codex 재검토 P2-04).
  {
    const box = {};
    const out = await run(["수정 01번", "편의점에서 산 물", boxed(box), { text: "도움말", hook: during(box, async (fx) => { await say(fx, "동네에서 산 우유", { room }); return say(fx, "도움말", { room }); }, room) }, "네"], { room });
    check(() => assert(box.between?.text && plain(out.replies[2].text) === MOVED && show(out.changed) === show([`${DAY}|expense|910|장보기|생수| → ${DAY}|expense|910|장보기|동네에서 산 우유|`]), show([box.between?.text, out.replies[2].text, out.changed])), `${way} 확인할 값만 다른 두 창: 앞의 물음을 다시 보이지 않고 ‘네’ 는 지금 창의 값이다`);
    const box2 = {};
    const same = await run(["수정 01번", "편의점에서 산 물", boxed(box2), { text: "도움말", hook: during(box2, "도움말", room) }, "네"], { room });
    check(() => assert(plain(same.replies[2].text) !== MOVED && same.replies[2].text === box2.between?.text && show(same.changed) === show([`${DAY}|expense|910|장보기|생수| → ${DAY}|expense|910|장보기|편의점에서 산 물|`]), show([same.replies[2].text, box2.between?.text, same.changed])), `${way} … 확인할 값까지 같으면 같은 물음을 다시 보인다`);
  }
  // 저장소가 답하지 않으면 예전처럼 오류이고, 창은 앞 단계 그대로다.
  const down = await run(["수정 01번", { text: "4", hook: (request) => (isStepSave(request) ? failed() : null) }], { room, inspect: (fx) => windowOf(fx) });
  check(() => assert(down.nlu === "error" && down.untouched && down.inspected?.step === "awaiting_field" && plain(down.text) !== MOVED, show([down.text, down.nlu, down.inspected?.step])), `${way} 단계 저장이 실패하면 예전처럼 오류 안내다`);
  // 겹치지 않은 흐름의 DB 호출 수는 그대로다(단계 저장은 한 번의 쓰기).
  const plainTrail = {};
  const step = await run(["수정 01번", { text: "4", hook: tracked(plainTrail) }], { room });
  check(() => assert(step.writes.filter((write) => write.endsWith(" accountbook_settings")).join() === "PATCH accountbook_settings" && show(plainTrail.trail) === show(["GET", "PATCH 1"]), show([step.writes, plainTrail.trail])), `${way} 다음 단계 저장은 조건부 쓰기 한 번이고 창을 다시 읽지 않는다`);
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
  // 분명히 지우지 않았으면 복구 목록에서도 뺀다(Codex 처음 검토 P2-02) — 예전에는 이어 보낸 ‘복구’ 가 지우지 않은 01번을 되살렸다고 하고, 지운 02번은 그대로였다.
  const deletedMilk = async (fx) => { await secondRecord(room)(fx); await say(fx, "삭제 02번", { room }); };
  const refuse = (status, code) => (request) => (request.url.pathname.endsWith("/rpc/accountbook_delete_transaction_if_v22988") ? new Response(JSON.stringify({ code, message: "Could not find the function" }), { status, headers: { "content-type": "application/json" } }) : null);
  for (const [label, hook] of [["함수 없음", refuse(404, "PGRST202")], ["권한 거절", refuse(403, "42501")]]) {
    const kept = await run(["수정 01번", { text: "7", hook }], { room, prepare: deletedMilk, inspect: (fx) => undoOf(fx) });
    check(() => assert(kept.untouched && kept.inspected.join() === "우유|1500", show([kept.text, kept.removed, kept.inspected])), `${way} 지우지 못한 것이 분명하면(${label}) 복구 목록은 앞의 것 그대로다`);
    const back = await run(["수정 01번", { text: "7", hook }, "복구"], { room, prepare: deletedMilk });
    check(() => assert(back.added.length === 1 && back.added[0].includes("|1500|") && !back.changed.length && !back.removed.length && back.text.includes("우유"), show([back.text, back.added])), `${way} … 이어 보낸 ‘복구’ 는 앞서 지운 02번을 되살린다(${label})`);
  }
  // 되돌리는 쓰기가 답을 잃고 늦게 반영돼도, 그사이 지운 다른 기록의 복구 정보를 덮지 않는다(Codex 재검토 P1-01) — 앞 고침에서는 이어 보낸 ‘복구’ 가 ‘복구할 삭제 기록이 없어요’ 였다.
  for (const [label, hook] of [["함수 없음", refuse(404, "PGRST202")], ["권한 거절", refuse(403, "42501")], ["지우기 직전에 바뀜", null]]) {
    const box = {};
    const out = await run(["수정 01번", boxed(box), { text: "7", hook: async (request) => {
      const isDelete = request.url.pathname.endsWith("/rpc/accountbook_delete_transaction_if_v22988");
      if (isDelete) { box.refused = true; if (hook) return hook(request); someoneChanges({ category: "외식" })(box.fx); return null; }
      if (box.refused && request.method !== "GET" && touchesUndo(request)) { box.late ||= request.forward; throw new TypeError("synthetic lost response"); }
      return null;
    } }, "삭제 02번", async () => { await box.late(); }, "복구"], { room, prepare: secondRecord(room), inspect: (fx) => fx.db.transactions.filter((row) => ["생수", "우유"].includes(row.memo)).map((row) => `${row.memo}|${Number(row.amount)}`).sort() });
    check(() => assert(box.late && out.replies[2].text.includes("삭제했어요") && show(out.inspected) === show(["생수|910", "우유|1500"]) && out.text.includes("우유"), show([out.replies[1].text, out.replies[2].text, out.text, out.inspected])), `${way} 되돌리는 쓰기가 늦게 반영됨(${label}): 그사이 지운 02번을 ‘복구’ 로 되살린다`);
  }
  // 결과를 모르면(끊김) 지웠을 수 있으므로 복구 목록에 남긴다.
  const unknownDelete = await run(["수정 01번", { text: "7", hook: (request) => { if (request.url.pathname.endsWith("/rpc/accountbook_delete_transaction_if_v22988")) throw new TypeError("synthetic lost response"); return null; } }], { room, prepare: deletedMilk, inspect: (fx) => undoOf(fx) });
  check(() => assert(unknownDelete.inspected.includes("생수|910") && unknownDelete.inspected.includes("우유|1500"), show([unknownDelete.text, unknownDelete.inspected])), `${way} 지웠는지 모르면 복구 목록에 남긴다`);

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
