// V22.9.188 작은 고침 다섯: A ‘예산 10만원 올려줘’ 가 예산을 10만 원으로 덮지 않는다 / B ‘저녁 80000원 4명 정산’ 의 답에 한 사람 몫 한 줄 / C 카카오 로그인이 차례로 기다리는 걸음 수와 그대로인 답
// D 관리 화면에서 내보낸 사람의 별명이 남지 않는다 / E 금액이 든 고치기·지우기의 늦은 답. 오프라인(픽스처 + app.fetch)이고 예문은 지어낸 것이다.
import { app, BASE, failure, fixture, intercept, page, post, putSetting, settingValue, withClock } from "./lib-audit-v22934.mjs";
import { difference, followTestClock, resetIsolate, say, snapshot, suite } from "./lib-save-guard-v229181.mjs";
import { openSkill, quietly } from "./lib-talk-table-v229186.mjs";
import { kakaoSplitShareLineV229188 } from "../src/modules/kakao/split-share-v229188.js";
followTestClock();

const DAY = "2026-12-26";
const { check, assert, show, finish } = suite("V22.9.188 작은 고침 검사 통과");
const eq = (got, want, name) => check(() => assert(JSON.stringify(got) === JSON.stringify(want), `${show(got)} (바람 ${show(want)})`), name);
const ok = (value, name, more = "") => check(() => assert(!!value, `${more}`), name);
const scene = (task, { room = true, env = {} } = {}) => withClock(DAY, () => fixture((fx) => quietly(async () => {
  resetIsolate(); openSkill(fx); Object.assign(fx.env, env);
  try { await task(fx, (text, more = {}) => say(fx, text, { room, ...more })); } finally { resetIsolate(); }
})));
const book = (fx) => String(fx.db.transactions.at(-1).household_id);
const plan = (fx) => fx.db.accountbook_budgets.filter((row) => String(row.household_id) === book(fx)).map((row) => `${row.month}|${row.category}|${Number(row.amount)}`).sort();
const body = (reply) => reply.text.replaceAll("@말해가계부 ", "").replace(/\n+단톡방에서는 말 앞에 [^\n]*$/, "");

// ── A 예산 올려줘·줄여줘 ──
const NOT_YET = "아직 바꾸지 않았어요.", man = (amount) => `${amount / 10000}만원`;
for (const [way, room] of [["1:1", false], ["단톡방", true]]) {
  await scene(async (fx, tell) => {
    await tell("생수 910원"); await tell("예산 50만원");
    // 전체 예산만 있는 달
    for (const [text, next] of [["예산 10만원 올려줘", 600000], ["예산 10만원 줄여줘", 400000], ["예산을 10만원 올려주세요", 600000], ["예산 10만원만 줄여줘", 400000], ["예산 10만원 더 올려줘", 600000], ["예산 10만원 늘려줘", 600000], ["예산 10만원 낮춰줘", 400000], ["예산 10만원 깎아줘", 400000], ["예산설정 10만원 올려줘", 600000], ["전체 예산 10만원 올려줘", 600000], ["이번 달 예산 10만원 내려줘", 400000]]) {
      const before = snapshot(fx), reply = await tell(text);
      ok(difference(before, snapshot(fx)).untouched, `A ${way} ‘${text}’ 아무것도 바꾸지 않는다`);
      eq(body(reply), `지금 2026-12 전체 월 예산은 500,000원이에요. ${NOT_YET}\n${next.toLocaleString("en-US")}원으로 정하려면 이렇게 보내 주세요(예: 12월 예산 ${man(next)}).`, `A ${way} ‘${text}’ 답`);
      eq([reply.nlu, reply.buttons.map((b) => [b.label, b.say || b.label])], ["clarify", [[`12월 예산 ${man(next)}`, `12월 예산 ${man(next)}`]]], `A ${way} ‘${text}’ 단추와 관제 결과`);
    }
    // 올리고 줄이는 말과 말끝을 하나씩
    if (!room) for (const [verbs, next] of [[["올려", "늘려", "추가해", "추가 해", "증액해", "더해"], 600000], [["줄여", "낮춰", "내려", "깎아", "빼", "감액해"], 400000]]) for (const [i, verb] of verbs.entries()) for (const end of i ? ["줘", " 주세요"] : ["줘", " 줘", "줘요", "주세요", " 주라", "줄래", "줄래요"]) {
      const before = snapshot(fx), reply = await tell(`예산 10만원 ${verb}${end}`);
      eq([difference(before, snapshot(fx)).untouched, reply.buttons[0]?.label], [true, `12월 예산 ${man(next)}`], `A ‘예산 10만원 ${verb}${end}’`);
    }
    // 더해서 상한(20억 원)을 넘으면 권하지 않는다. 꼭 상한이면 권한다. 만 원으로 떨어지지 않는 금액은 원까지 적는다.
    eq(body(await tell("예산 1999500001원 올려줘")), `지금 2026-12 전체 월 예산은 500,000원이에요. ${NOT_YET}\n정할 금액을 보내 주세요(예: 12월 예산 60만원).`, `A ${way} 상한을 넘는 금액`);
    eq(body(await tell("예산 1999500000원 올려줘")).split("\n")[1], "2,000,000,000원으로 정하려면 이렇게 보내 주세요(예: 12월 예산 200000만원).", `A ${way} 꼭 상한인 금액`);
    eq(body(await tell("예산 12345원 올려줘")).split("\n")[1], "512,345원으로 정하려면 이렇게 보내 주세요(예: 12월 예산 512345원).", `A ${way} 원까지 적는 금액`);
    eq(plan(fx), ["2026-12|__total|500000"], `A ${way} 여기까지 예산 그대로`);
    const pressed = await tell("12월 예산 60만원"); ok(pressed.text.includes("설정 금액: 600,000원"), `A ${way} 단추를 누르면 정해진다`, pressed.text); eq(plan(fx), ["2026-12|__total|600000"], `A ${way} 단추 뒤 예산`);
    // 금액을 정해서 말하면 예전처럼 정한다
    for (const [text, amount] of [["예산 70만원으로 올려줘", 700000], ["예산 65만원으로 줄여줘", 650000], ["예산 60만원으로 해줘", 600000], ["예산 55만원 해줘", 550000]]) { await tell(text); eq(plan(fx), [`2026-12|__total|${amount}`], `A ${way} ‘${text}’ 는 그 금액으로 정한다`); }
    // 줄이면 0 아래가 되거나 예산이 없는 달·분류
    eq(body(await tell("예산 60만원 줄여줘")), `지금 2026-12 전체 월 예산은 550,000원이에요. ${NOT_YET}\n정할 금액을 보내 주세요(예: 12월 예산 60만원).`, `A ${way} 0원 아래로는 권하지 않는다`);
    eq(body(await tell("다음달 예산 10만원 줄여줘")), "2027-01 전체 월 예산이 아직 없어요. 바꾸지 않았어요.\n정할 금액을 보내 주세요(예: 1월 예산 60만원).", `A ${way} 예산이 없는 달`);
    // 권한 말을 그대로 보내면 이야기하던 달·분류의 예산만 바뀐다(예전 답은 달을 빼고 적어 이번 달 예산이 바뀌었다)
    for (const [text, want] of [["다음달 예산 10만원 줄여줘", "2027-01|__total|600000"], ["4월 예산 10만원 줄여줘", "2027-04|__total|600000"], ["2027년 9월 예산 10만원 줄여줘", "2027-09|__total|600000"], ["다음달 교통 예산 10만원 줄여줘", "2027-01|교통|600000"], ["11월 예산 10만원 줄여줘", "2026-11|__total|600000"]]) {
      const kept = fx.db.accountbook_budgets.map((row) => ({ ...row })), was = plan(fx), said = body(await tell(text)).match(/\(예: ([^)]+)\)/)?.[1] || "";
      await tell(said); eq(plan(fx).filter((row) => !was.includes(row)), [want], `A ${way} ‘${text}’ 이 권한 ‘${said}’`); eq(was.filter((row) => !plan(fx).includes(row)), [], `A ${way} ‘${text}’ 다른 예산은 그대로`);
      fx.db.accountbook_budgets.splice(0, fx.db.accountbook_budgets.length, ...kept);
    }
    eq(body(await tell("식비 예산 5만원 줄여줘")), "2026-12 식비 예산이 아직 없어요. 바꾸지 않았어요.\n정할 금액을 보내 주세요(예: 12월 식비 예산 60만원).", `A ${way} 예산이 없는 분류`);
    eq(plan(fx), ["2026-12|__total|550000"], `A ${way} 되물은 말들 뒤에도 예산 그대로`);
    // 예산이 없는데 더하는 말: 앞 판이 정하던 ‘올려줘’ 는 예전처럼 그 금액으로 정하고(올려도 새로 정해도 같은 금액), 앞 판이 읽지 않던 ‘추가해줘·늘려줘’ 는 그 금액으로 정하는 단추만 보인다
    for (const [text, name] of [["식비 예산 20만원 추가해줘", "12월 식비 "], ["교통 예산 20만원 늘려줘", "12월 교통 "], ["다음달 예산 20만원 더해줘", "1월 "], ["내년 11월 예산 20만원 더해줘", "2027년 11월 "]]) {
      const before = snapshot(fx), reply = await tell(text), label = name === "1월 " ? "2027-01 전체 월" : name === "2027년 11월 " ? "2027-11 전체 월" : name.replace("12월 ", "2026-12 ").trim(), set = `${name}예산 20만원`;
      ok(difference(before, snapshot(fx)).untouched, `A ${way} ‘${text}’ 아무것도 바꾸지 않는다`);
      eq([body(reply), reply.buttons.map((b) => b.label)], [`${label} 예산이 아직 없어요. 정하지 않았어요.\n200,000원으로 정하려면 이렇게 보내 주세요(예: ${set}).`, set.length <= 14 ? [set] : room ? ["기록하기"] : ["예산설정"]], `A ${way} ‘${text}’ 답과 단추`);
    }
    // 물음표로 끝난 말은 예산이 없어도 정하지 않는다(앞 판도 그랬다)
    for (const text of ["교통 예산 5만원 올려줄래?", "교통 예산 5만원 올려줘?", "4월 예산 10만원 올려주세요？"]) { const before = snapshot(fx), reply = await tell(text); ok(difference(before, snapshot(fx)).untouched && body(reply).includes("아직 없어요. 정하지 않았어요."), `A ${way} ‘${text}’ 묻는 말은 정하지 않는다`, reply.text); }
    await tell("교통 예산 5만원 올려줘"); ok(plan(fx).includes("2026-12|교통|50000"), `A ${way} 없던 예산의 ‘올려줘’ 는 예전처럼 정한다`, plan(fx).join(" "));
    fx.db.accountbook_budgets.splice(0, fx.db.accountbook_budgets.length, ...fx.db.accountbook_budgets.filter((row) => row.category !== "교통"));
    // 분류 예산·다음 달 예산
    await tell("식비 예산 30만원"); await tell("다음달 식비 예산 20만원");
    const food = await tell("식비 예산 5만원 올려줘");
    eq([body(food), food.buttons[0].label], [`지금 2026-12 식비 예산은 300,000원이에요. ${NOT_YET}\n350,000원으로 정하려면 이렇게 보내 주세요(예: 12월 식비 예산 35만원).`, "12월 식비 예산 35만원"], `A ${way} 분류 예산`);
    const later = await tell("다음달 식비 예산 5만원 줄여줘");
    eq(body(later), `지금 2027-01 식비 예산은 200,000원이에요. ${NOT_YET}\n150,000원으로 정하려면 이렇게 보내 주세요(예: 1월 식비 예산 15만원).`, `A ${way} 다음 달 분류 예산`);
    ok(later.buttons.every((b) => b.label.length <= 14), `A ${way} 단추 이름 14자 안`);
    await tell("1월 식비 예산 15만원"); ok(plan(fx).includes("2027-01|식비|150000"), `A ${way} 권한 말을 그대로 보내면 그 달에 정해진다`, plan(fx).join(" "));
    // 분류별 예산이 있는 달의 전체 예산: 합계를 알리고 분류를 묻는다
    eq(body(await tell("예산 10만원 올려줘")), "2026-12 예산은 분류별 예산을 더한 300,000원이에요. 바꾸지 않았어요.\n바꿀 분류와 금액을 보내 주세요(예: 12월 식비 예산 60만원).", `A ${way} 분류별 예산이 있는 달`);
    // 읽지 못하면 지어내지 않는다
    const broken = await tell("식비 예산 5만원 올려줘", { hook: ({ url, method }) => method === "GET" && /accountbook_budgets/.test(url.pathname) ? failure() : null });
    eq(body(broken), "지금은 예산을 읽지 못해서 바꾸지 않았어요.\n정할 금액을 보내 주세요(예: 12월 식비 예산 60만원).", `A ${way} 예산을 읽지 못함`);
    // 정했다는 말·묻는 말·지출은 예전 그대로
    const kept = plan(fx); for (const text of ["예산 10만원 잡음", "예산이 10만원이야?", "예산 10만원으로 할까"]) await tell(text); eq(plan(fx), kept, `A ${way} 알리는 말·묻는 말은 예산을 바꾸지 않는다`);
  }, { room });
}
// 권한 말을 달이 바뀐 뒤에 보내도 이야기하던 달의 예산만 바뀐다(하루 뒤·40일 뒤). 새해·연말·먼 달까지.
for (const [day, budgets, text, want] of [["2026-12-31", ["예산 50만원"], "예산 10만원 올려줘", "2026-12|__total|600000"], ["2026-12-31", ["다음달 예산 50만원"], "다음달 예산 10만원 올려줘", "2027-01|__total|600000"], ["2026-12-31", [], "다음달 예산 5만원 추가해줘", "2027-01|__total|50000"], ["2027-01-31", ["식비 예산 30만원"], "식비 예산 5만원 줄여줘", "2027-01|식비|250000"], ["2027-02-28", ["작년 10월 예산 50만원"], "작년 10월 예산 10만원 올려줘", "2026-10|__total|600000"], ["2026-12-31", ["7월 예산 50만원"], "7월 예산 10만원 올려줘", "2026-07|__total|600000"], ["2026-12-31", ["내년 6월 예산 50만원"], "내년 6월 예산 10만원 올려줘", "2027-06|__total|600000"]]) for (const later of [1, 40]) await withClock(day, () => fixture((fx) => quietly(async () => {
  resetIsolate(); openSkill(fx); const tell = (said) => say(fx, said, { room: false });
  await tell("생수 910원"); for (const set of budgets) await tell(set);
  const was = plan(fx), said = body(await tell(text)).match(/\(예: ([^)]+)\)/)?.[1] || "";
  globalThis.__AB_QA_FIXED_NOW_MS += later * 86400000; await tell(said);
  eq(plan(fx).filter((row) => !was.includes(row)), [want], `A ${day} ‘${text}’ → ${later}일 뒤 ‘${said}’`); ok(was.length === plan(fx).length - (budgets.length ? 0 : 1), `A ${day} ‘${text}’ → ${later}일 뒤 예산의 수`, plan(fx).join(" ")); resetIsolate();
})));
// 권한: 소유자·관리자가 아니면 예전 글
await scene(async (fx, tell) => { await tell("생수 910원"); await tell("예산 50만원"); fx.db.household_members.filter((row) => String(row.household_id) === book(fx)).forEach((row) => { row.role = "member"; }); const reply = await tell("예산 10만원 올려줘"); ok(reply.text.startsWith("예산은 가계부 소유자 또는 관리자만"), "A 구성원은 예전처럼 막는다", reply.text); eq(plan(fx), ["2026-12|__total|500000"], "A 구성원의 말 뒤 예산 그대로"); });

// ── B 한 사람 몫 한 줄 ──
for (const [text, amount, want] of [["저녁 80000원 4명 정산", 80000, "4명이 나누면 한 사람 20,000원이에요."], ["저녁 8만원 4인 정산", 80000, "4명이 나누면 한 사람 20,000원이에요."], ["회식 100000원 3명 정산", 100000, "3명이 나누면 한 사람 약 33,333원이에요."], ["저녁 80000원 네명 정산", 80000, "4명이 나누면 한 사람 20,000원이에요."], ["저녁 80000원 둘이서 정산", 80000, "2명이 나누면 한 사람 40,000원이에요."], ["저녁 80000원 4명이서 나눠줘", 80000, "4명이 나누면 한 사람 20,000원이에요."], ["저녁 80000원 30명 정산", 80000, "30명이 나누면 한 사람 약 2,667원이에요."], ["저녁 80000원 4명정산", 80000, "4명이 나누면 한 사람 20,000원이에요."],
  ["저녁 80000원 4명", 80000, ""], ["저녁 80000원 정산", 80000, ""], ["저녁 80000원 1명 정산", 80000, ""], ["저녁 80000원 31명 정산", 80000, ""], ["저녁 80000원 어른 4명 아이 2명 정산", 80000, ""], ["저녁 80000원 어른 4명과 아이 2명 정산", 80000, ""], ["저녁 80000원 어른 셋 아이 2명 정산", 80000, ""], ["저녁 80000원 어른 2명 아이 둘 정산", 80000, ""], ["저녁 80000원 4명이랑 2명 정산", 80000, ""], ["저녁 80000원 5명 빼고 4명 정산", 80000, ""], ["각자 20000원 저녁 4명 정산", 20000, ""], ["각각 20000원 저녁 4명 정산", 20000, ""], ["각 20000원 저녁 4명 정산", 20000, ""], ["한 사람 20000원 저녁 4명 정산", 20000, ""], ["한 명 20000원 저녁 4명 정산", 20000, ""], ["1인 20000원 저녁 4명 정산", 20000, ""], ["떡볶이 4인분 30000원 3명 정산", 30000, "3명이 나누면 한 사람 10,000원이에요."], ["인각사 저녁 30000원 3명 정산", 30000, "3명이 나누면 한 사람 10,000원이에요."], ["넷마블 30000원 3명 정산", 30000, "3명이 나누면 한 사람 10,000원이에요."], ["저녁 20000원씩 4명 정산", 20000, ""], ["저녁 4명 정산 내 몫 20000원", 20000, ""], ["저녁 80000원 4명 정산 완료", 80000, ""], ["저녁 80000원 4명 정산금", 80000, ""], ["저녁 80000원 4명 정산함", 80000, ""], ["떡볶이 4인분 20000원 정산", 20000, ""], ["4인실 80000원 정산", 80000, ""], ["피자 30000원 3명 나눠 먹음", 30000, ""], ["껌 3원 4명 정산", 3, ""], ["저녁 4명 정산", 0, ""]]) {
  eq(kakaoSplitShareLineV229188(text, amount), want, `B 셈: ‘${text}’`);
}
for (const other of ["어른둘", "아이셋", "친구넷", "어른하나", "성인다섯", "아이둘과"]) eq(kakaoSplitShareLineV229188(`저녁 80000원 ${other} 4명 정산`, 80000), "", `B 붙여 쓴 사람 수: ‘${other} 4명’`);
// 사람 수로 보이는 말이 하나 더 있으면(조사가 붙어도) 셈하지 않는다. 한 사람 몫을 적은 말도 그렇다.
for (const other of ["1명과", "12명이서", "2명이", "3명은", "2명에", "2사람", "3인이서", "3인과", "5인", "한 명", "두 명", "세명", "네 사람", "다섯 명", "여섯명", "일곱 명", "여덟 명", "아홉 명", "열 명", "두 분", "세 분이", "세 분과", "두 분께", "하나", "둘", "셋", "넷", "다섯", "여섯", "둘이", "셋과", "둘하고", "둘은", "둘도", "3분", "3분과", "3 분이", "2분께"]) eq(kakaoSplitShareLineV229188(`저녁 80000원 어른 ${other} 4명 정산`, 80000), "", `B 사람 수가 둘: ‘어른 ${other} 4명’`);
for (const own of ["각자", "각각", "각", "한 사람", "한사람", "한 명", "한명이", "한 사람은", "한 명은", "한 사람에", "한 사람이", "한 사람는", "한 사람 몫", "한 사람몫", "1인", "1명", "1 사람", "1인기준", "1인 기준", "한 사람 기준", "한 사람당", "한 명앞", "인당", "명당", "사람당", "내 몫", "제 몫", "나의 몫", "내 거"]) eq(kakaoSplitShareLineV229188(`저녁 ${own} 20000원 4명 정산`, 20000), "", `B 한 사람 몫을 적은 말: ‘${own} 20000원’`);
for (const word of ["빼고", "제외"]) eq(kakaoSplitShareLineV229188(`저녁 80000원 민수 ${word} 4명 정산`, 80000), "", `B 누구를 뺀 말: ‘${word}’`);
// B 낱말 목록을 하나씩: 목록에서 낱말 하나가 빠지면 여기서 걸린다.
const lines = (list, text, want, name) => { for (const word of list.split("|")) eq(kakaoSplitShareLineV229188(text(word), 80000), want ? `${want}명이 나누면 한 사람 ${(80000 / want).toLocaleString("en-US")}원이에요.` : "", `B ${name}: ‘${text(word)}’`); };
lines("정산|나누기|나누면|나누자|나누어|나누는|나누고|나눌|나눠|나눠줘|더치|더치페이|엔빵|n빵|N빵|뿜빠이|반띵|1/n|1/N|1 / n", (word) => `저녁 80000원 4명 ${word}`, 4, "나누라는 말");
lines("정산금|정산비|정산서|정산표|정산내역|정산 내역|정산완료|정산 완료|정산 끝|정산 받음|정산 함|정산했음|정산 됨|정산된|정산됐음|나눠 먹음|나눠줌|나눠줬음|나눠주려고|나눠주는|나눠드림|나눠드렸음|1/nb", (word) => `저녁 80000원 4명 ${word}`, 0, "나누라는 말이 아닌 말");
lines("4명|4인|4명이|4명이서|4인이서|네 명|네명이서|네명이|넷이|넷이서", (word) => `저녁 80000원 ${word} 정산`, 4, "네 사람"); lines("4명|4인|4명이|네명|네 명이", (word) => `정산 80000원 저녁 ${word}`, 4, "맨 끝의 네 사람"); lines("넷이|넷이서", (word) => `정산 80000원 저녁 ${word}`, 4, "맨 끝의 넷이");
for (const [word, people] of [["두", 2], ["네", 4], ["다섯", 5], ["여덟", 8], ["열", 10]]) for (const tail of [" 명 정산", "명정산", "명나누기", "명나눠", "명더치", "명엔빵", "명이서 정산", "명이 정산"]) lines(`${word}${tail}`, (text) => `저녁 80000원 ${text}`, people, "한글로 적은 사람 수");
for (const [word, share] of [["세 명", "약 26,667"], ["여섯 명", "약 13,333"], ["일곱 명", "약 11,429"], ["아홉 명", "약 8,889"], ["셋이", "약 26,667"], ["여섯이", "약 13,333"]]) ok(kakaoSplitShareLineV229188(`저녁 80000원 ${word} 정산`, 80000).endsWith(`한 사람 ${share}원이에요.`), `B 나누어떨어지지 않는 몫: ‘${word}’`); lines("둘이", (word) => `저녁 80000원 ${word} 정산`, 2, "둘이"); lines("다섯이", (word) => `저녁 80000원 ${word} 정산`, 5, "다섯이");
lines("4명나누기|4명나눠|4명더치|4명엔빵|4명정산|4인정산", (word) => `저녁 80000원 ${word}`, 4, "붙여 쓴 말");
lines("한 명|두 명|다섯 명|여섯 명|일곱 명|여덟 명|아홉 명|열 명|두 분|세 분|네 분|두 분이|두 분과|두 분께|두 사람|2명|2 명|2사람|2인|2인이서|2인이|2인과|2인은|2인에|2분|3 분|2분이|2분과|2분께|둘|셋|넷|다섯|여섯|하나|둘이|둘과|둘하고|둘은|둘도", (word) => `저녁 80000원 4명 정산 아이 ${word} 더`, 0, "사람 수가 둘");
lines("둘|2인|두 분|2분|두 명", (word) => `저녁 80000원 4명 정산 아이 ${word}`, 0, "맨 끝에 사람 수가 하나 더");
lines("씩|인당|명당|사람당|각자|각각|각|내 꺼|내 거|내 것|내 몫|내 부담|제 몫|나의 몫|내몫|빼고|제외", (word) => `저녁 ${word} 80000원 4명 정산`, 0, "한 사람 몫을 적은 말"); lines("각80000원 저녁|각 80000원 저녁|각자 80000원 저녁", (word) => `${word} 4명 정산`, 0, "맨 앞의 한 사람 몫");
eq([kakaoSplitShareLineV229188(undefined, 80000), kakaoSplitShareLineV229188("저녁 4명 정산", undefined), kakaoSplitShareLineV229188("저녁 4명 정산", 0), kakaoSplitShareLineV229188("저녁 4명 정산", -80000), kakaoSplitShareLineV229188("저녁 1명 정산", 80000), kakaoSplitShareLineV229188("저녁 0명 정산", 80000), kakaoSplitShareLineV229188("저녁 30명 정산", 90000), kakaoSplitShareLineV229188("저녁 31명 정산", 93000), kakaoSplitShareLineV229188("간식 4명 정산", 3)], ["", "", "", "", "", "", "30명이 나누면 한 사람 3,000원이에요.", "", ""], "B 셈하지 않는 값");
for (const tail of ["셋", "아이 둘", "아이 두 분", "아이 3분", "아이 2명"]) eq(kakaoSplitShareLineV229188(`저녁 80000원 4명 정산 ${tail}`, 80000), "", `B 말끝에 사람 수가 하나 더: ‘${tail}’`);
for (const near of ["4인분", "4인실", "4인용", "2인조", "각도기", "한우", "두부", "둘레길", "셋톱", "넷플릭스", "하나로마트", "다섯손가락", "열무", "세트", "네네치킨", "분식", "1인분", "2분기", "2분할", "하나은행", "하나카드", "하나 카드", "하나페이", "하나 페이", "1층", "30분"]) eq(kakaoSplitShareLineV229188(`${near} 80000원 4명 정산`, 80000), "4명이 나누면 한 사람 20,000원이에요.", `B 사람 수가 아닌 말: ‘${near}’`);
for (const [way, room] of [["1:1", false], ["단톡방", true]]) await scene(async (fx, tell) => {
  await tell("생수 910원");
  const saved = async (text, line, row) => { const count = fx.db.transactions.length, reply = await tell(text); eq(fx.db.transactions.slice(count).map((item) => `${item.transaction_date} ${item.type} ${item.amount} ${item.memo}`), row ? [row] : [], `B ${way} ‘${text}’ 저장은 적은 금액 그대로`); eq(reply.text.match(/[^\n]*한 사람 [^\n]*/g), line ? [line] : null, `B ${way} ‘${text}’ 한 줄`); return reply; };
  await saved("저녁 80000원 4명 정산", "🧮 4명이 나누면 한 사람 20,000원이에요.", `${DAY} expense 80000 저녁 4명`);
  await saved("회식 100000원 3명 정산", "🧮 3명이 나누면 한 사람 약 33,333원이에요.", `${DAY} expense 100000 회식 3명`);
  await saved("어제 간식 24000원 4명 정산", "🧮 4명이 나누면 한 사람 6,000원이에요.", "2026-12-25 expense 24000 간식 4명");
  await saved("점심 48000원 정산", "", `${DAY} expense 48000 점심`); await saved("야식 48000원 4명", "", `${DAY} expense 48000 야식 4명`);
  await saved("저녁 80000원 4명 정산", "", ""); // 같은 기록을 막은 답에는 붙이지 않는다
  const ask = await saved("야식 60000원 4명 엔빵", "4명이 나누면 한 사람 15,000원이에요.", ""); ok(ask.text.startsWith("여럿이 나눠 낸 돈으로 보여서 저장하지 않았어요.\n4명이 나누면 한 사람 15,000원이에요.\n내가 낸 금액만 다시 보내 주세요."), `B ${way} 되묻는 답의 차례`, ask.text);
  await saved("야식 60000원 엔빵", "", "");
  await saved("수입 회비 60000원 4명 엔빵", "", ""); // 받은 돈에는 셈을 붙이지 않는다
  await saved("용돈 70000원 4명 정산", "", `${DAY} income 70000 용돈 4명`);
  await saved("모임 40000원 4명 정산\n커피 3.5", "", `${DAY} expense 40000 모임 4명`); // 읽지 못한 말을 알리는 답에도 붙이지 않는다
}, { room });

// ── C 카카오 로그인: 차례로 기다리는 걸음 수(앞 판 27·12)와 답·쿠키·실패의 갈래 ──
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.0", CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const json = (value) => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
// 걸음 = 바깥 요청을 붙들어 두었다가 더 나오지 않으면 한꺼번에 놓아주기를 몇 번 하는가(시각을 재지 않아 느린 컴퓨터에서도 같다).
function steps() {
  const held = []; let waves = 0, last = Date.now, timer = null; const real = performance;
  let at = real.now(); const pump = () => { timer = setTimeout(() => { if (held.length && real.now() - at > 25) { waves += 1; held.splice(0).forEach((go) => go()); at = real.now(); } pump(); }, 5); }; pump(); void last;
  const stop = intercept(async ({ forward }) => { at = real.now(); await new Promise((go) => held.push(go)); return forward(); });
  return () => { clearTimeout(timer); stop(); held.splice(0).forEach((go) => go()); return waves; };
}
async function login(name, { ua = PHONE, warm = false, hook = null, want, waves = 0, agreed = null }) {
  await withClock(DAY, () => fixture((fx) => quietly(async () => {
    resetIsolate();
    Object.assign(fx.env, { KAKAO_SKILL_SECRET: "validate-v229188-login-secret", KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa", PUBLIC_BASE_URL: BASE, KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback`, KAKAO_ACCOUNT_LINK_ENABLED: "1", AB_IDENTITY_LINKS_LOOKUP: "" });
    const server = intercept(async ({ url, method, init }) => {
      if (url.href === "https://kauth.kakao.com/oauth/token") return json({ access_token: "t", token_type: "bearer" });
      if (url.href === "https://kapi.kakao.com/v2/user/me") return json({ id: 991, properties: { nickname: "가람" } });
      if (method === "POST" && url.pathname === "/rest/v1/rpc/accountbook_link_kakao_identity_v227") { const sent = JSON.parse(String(init.body || "{}")); fx.db.accountbook_user_identities.push({ provider: "kakao", provider_subject: String(sent.p_kakao_id), user_id: String(sent.p_user_id), login_name: sent.p_nickname, created_at: "2026-12-20T00:00:00Z" }); return json(true); }
      return null;
    });
    const once = async (measured) => {
      const jar = new Map(); const go = async (path) => { const reply = await app.fetch(new Request(new URL(path, BASE).href, { headers: { "user-agent": ua, accept: "text/html", "sec-fetch-mode": "navigate", cookie: [...jar].map(([key, value]) => `${key}=${value}`).join("; ") } }), fx.env, { waitUntil() {}, passThroughOnException() {} }); for (const line of reply.headers.getSetCookie()) { const pair = line.split(";")[0], cut = pair.indexOf("="); jar.set(pair.slice(0, cut), pair.slice(cut + 1)); } return reply; };
      const state = new URL((await go("/auth/kakao/start")).headers.get("location")).searchParams.get("state");
      const broken = measured && hook ? intercept(hook) : () => {}, count = measured && waves ? steps() : () => 0;
      const reply = await go(`/auth/kakao/callback?code=qa&state=${encodeURIComponent(state)}`); const walked = count(), told = fx.db.accountbook_settings.some((row) => String(row.key || row.setting_key || "").startsWith("consent:")); broken();
      return { walked, told, seen: [reply.status, reply.headers.get("location") || "", ...["ab_user", "ab_bk", "ab_cs"].map((key) => { const value = jar.get(key); return key === "ab_user" ? (value ? "세션" : "-") : value === undefined ? "-" : value || "지움"; })] };
    };
    const stay = (reason) => { ok(false, `C ${name}: 처리되지 않은 거절`, String(reason?.message || reason)); }; process.on("unhandledRejection", stay);
    try {
      if (warm) await once(false);
      const result = await once(true); eq(result.seen, want, `C ${name}: 답·쿠키`);
      if (agreed !== null) eq(result.told, agreed, `C ${name}: 답할 때 안내 확인 기록이 끝나 있다`);
      if (waves) ok(result.walked <= waves && result.walked > 3, `C ${name}: 차례로 기다린 걸음 ${waves} 안`, `${result.walked}걸음`);
      await new Promise((done) => setTimeout(done, 5));
    } finally { server(); process.off("unhandledRejection", stay); resetIsolate(); }
  })));
}
const fail = (...parts) => async ({ url, method, init }) => parts.every((part) => `${method} ${decodeURIComponent(url.pathname + url.search)} ${typeof init.body === "string" ? init.body : ""}`.includes(part)) ? failure() : null;
// 걸음 수는 가짜 저장소로 센 것이다: 앞 판 새 계정 27·있던 계정 12 안팎 → 이 판 22·8.
await login("새 계정(카카오톡 안)", { want: [303, "/app", "세션", "0", "1"], waves: 23 });
await login("있던 계정(카카오톡 안)", { warm: true, want: [303, "/my", "세션", "0", "1"], waves: 9 });
await login("있던 계정(바깥 브라우저)", { warm: true, ua: CHROME, want: [303, "/my/households?first=1#create", "세션", "0", "1"], waves: 9 });
await login("새 계정(바깥 브라우저)", { ua: CHROME, want: [303, "/my/households?first=1#create", "세션", "0", "1"] });
await login("안내 확인 기록을 남기지 못함", { hook: fail("POST /rest/v1/accountbook_settings", "consent:"), want: [303, "/app", "세션", "0", "지움"] });
await login("안내 확인 기록을 읽지 못함", { warm: true, hook: fail("GET /rest/v1/accountbook_settings", "consent:"), want: [303, "/my", "세션", "0", "지움"] });
await login("가계부 목록을 읽지 못함", { warm: true, hook: fail("GET /rest/v1/household_members"), want: [500, "", "-", "-", "-"] });
// 새 계정의 안내 확인 기록이 늦고 그 사이 다른 일이 실패해도, 기록을 마친 뒤에 답한다
const lateConsent = (hook) => async (call) => { if (call.method === "POST" && /accountbook_settings/.test(call.url.pathname) && String(call.init.body || "").includes("consent:")) await new Promise((done) => setTimeout(done, 60)); return hook(call); };
await login("새 계정인데 가계부 목록을 읽지 못함", { hook: lateConsent(fail("GET /rest/v1/household_members")), want: [500, "", "-", "-", "-"], agreed: true });
await login("새 계정인데 세션 판을 읽지 못함", { hook: lateConsent(fail("GET /rest/v1/accountbook_user_security")), want: [500, "", "-", "-", "-"], agreed: true });
await login("새 계정이고 기록이 늦음", { hook: lateConsent(async () => null), want: [303, "/app", "세션", "0", "1"], agreed: true });
await login("잇기 제안을 읽지 못함", { warm: true, hook: fail("GET /rest/v1/accountbook_settings", "kakao_login_link_offers"), want: [303, "/my", "세션", "0", "1"] });
await login("새 계정인데 잇기 제안을 읽지 못함", { hook: fail("GET /rest/v1/accountbook_settings", "kakao_login_link_offers"), want: [303, "/my/households?first=1#create", "세션", "0", "1"] });
await login("세션 판을 읽지 못함", { warm: true, hook: fail("GET /rest/v1/accountbook_user_security"), want: [500, "", "-", "-", "-"] });
await login("로그인 비밀번호 유무를 읽지 못함(예전처럼 0)", { warm: true, hook: fail("GET /rest/v1/accountbook_user_identities", "user_id=eq."), want: [303, "/my", "세션", "0", "1"] });

// ── D 내보낸 사람의 별명 ── 관리 화면의 내보내기는 가계부 잠금 안에서 별명 지우기를 부르며 그 잠금을 다시 잡으려 해 늘 지우지 못했다.
const ALIAS = "member_aliases:house-home", aliases = (fx) => { const value = settingValue(fx, ALIAS); return Object.keys(typeof value === "string" ? JSON.parse(value) : value || {}).sort(); };
const members = (fx) => fx.db.household_members.filter((row) => row.household_id === "house-home").map((row) => row.user_id).sort();
async function kick(name, { path = "/admin/member/remove", hook = null, cookieOf = null, want }) {
  await withClock(DAY, () => fixture((fx) => quietly(async () => {
    resetIsolate(); putSetting(fx, ALIAS, JSON.stringify({ "user-bin": "가람", "user-wifi": "나래" }));
    const stop = hook ? intercept(hook) : () => {};
    try {
      const reply = await post(fx, path, { household_id: "house-home", user_id: "user-wifi", understand_history: "1" }, cookieOf ? { cookie: await fx.cookieFor(cookieOf) } : {});
      eq([reply.decoded.match(/(?:msg|err)=[^&#]*/)?.[0] || "", members(fx), aliases(fx)], want, `D ${name}: [결과, 남은 참여자, 남은 별명]`);
    } finally { stop(); resetIsolate(); }
  })));
}
await kick("소유자가 내보냄", { want: ["msg=member_removed", ["user-bin"], ["user-bin"]] });
await kick("별명을 읽지 못하면 내보내기만 된다", { hook: ({ url, method }) => method === "GET" && decodeURIComponent(url.search).includes(ALIAS) ? failure() : null, want: ["msg=member_removed", ["user-bin"], ["user-bin", "user-wifi"]] });
await kick("내보낼 권한이 없으면 별명도 그대로", { cookieOf: "user-wifi", want: ["err=member_manage_not_allowed", ["user-bin", "user-wifi"], ["user-bin", "user-wifi"]] });

// ── E 금액이 든 고치기·지우기의 늦은 답(V22.9.187 시험 방에서 찾음) ── 기록으로도 읽히는 말이라 새 기록의 확인 글(‘기록 저장 확인이 …’)이 나갔다.
const slowly = async (fx, tell, text) => {
  fx.env.KAKAO_RESPONSE_BUDGET_MS = "200"; const stop = intercept(async () => { await new Promise((done) => setTimeout(done, 150)); return null; });
  try { return await tell(text); } finally { stop(); delete fx.env.KAKAO_RESPONSE_BUDGET_MS; }
};
const CHANGE = (list) => `기록 변경 확인이 조금 늦어지고 있어요 😊\n같은 명령을 다시 보내지 말고 잠시 뒤 ‘${list}’에서 확인해 주세요. 다시 보내면 다른 기록까지 바뀔 수 있어요.`, SAVE = "기록 저장 확인이 조금 늦어지고 있어요 😊";
for (const [way, room] of [["1:1", false], ["단톡방", true]]) await scene(async (fx, tell) => {
  await tell("생수 910원"); await tell("택시 7000원");
  for (const [text, starts] of [["수정 01번 금액 8000", CHANGE("오늘기록")], ["02번 7000원 삭제", CHANGE("오늘기록")], ["방금 거 5000원으로 고쳐줘", CHANGE("최근기록")], ["우동 9000원", SAVE], ["호텔 $180", "확인이 조금 늦어지고"], ["라멘 2400엔", "확인이 조금 늦어지고"], ["우유 3000원, 빵 4000원", SAVE]]) {
    const reply = await slowly(fx, tell, text); eq(reply.nlu, "deferred", `E ${way} ‘${text}’ 는 늦은 답`); ok(body(reply).startsWith(starts), `E ${way} ‘${text}’ 의 늦은 답`, reply.text);
  }
}, { room });
finish();
