// V22.9.182 ‘만’·‘억’ 뒤를 쉼표로 적은 금액(‘보험 12만3,400원’·‘마트 3만 2,000원’) — 읽기는 넓히지 않고, 왜 저장하지 않았는지 말한다.
//  · 해석기는 예전부터 이 꼴을 금액으로 읽지 않는다. 그런데 답이 ‘내용과 금액을 한 문장으로 보내면 바로 기록돼요’ 라, 금액을 적은 사람은 무엇이 틀렸는지 알 수 없었다.
//  · 이제 알아듣지 못한 말의 안내가 나가던 자리와 처음 온 사람의 첫 안내 자리에서만 글을 ‘금액을 끝까지 읽지 못해 저장하지 않았어요…’(V22.9.181 의 글)와 입력 예시 링크로 바꾼다. 바로답·DB 호출 수·
//    관제 갈래는 앞 판 그대로다. 정산·요약·예산 현황·수정 창·이름 설정·예산 단계처럼 다른 처리기가 먼저 받는 말은 답도 저장도 그대로다.
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-21 12:00 KST. 바탕 코드(V22.9.181)에서는 1·2·3 이 실패하고 4 는 통과한다(그대로인 답).
import { BASE } from "./lib-audit-v22934.mjs";
import { run, suite, WAYS } from "./lib-save-guard-v229181.mjs";
import { kakaoManCommaAmountV229182 } from "../src/modules/kakao/request-guards.js";
import { parseMultipleTransactions } from "../src/modules/nlu/transaction-parser.js";

const { check, assert, show, finish } = suite("V22.9.182 쉼표를 섞은 만 단위 금액 — 저장하지 않은 까닭을 말함(읽기는 그대로, 다른 명령의 답도 그대로) 검사 통과");
const WHY = "금액을 끝까지 읽지 못해 저장하지 않았어요. 금액을 원 단위 숫자로 적고 전체 내용을 다시 보내 주세요.\n예: ";
const EXAMPLE = "입력 예시 보기→/kakao-guide";
const TERMS_LINE = "말해가계부를 이용하면 이용약관에 동의한 것으로 봐요.";
const nothing = (out) => out.untouched && !out.flows.length && !out.aliases.length && !out.households;

// ── 1. 꼴 ────────────────────────────────────────────────────────────────────────────────
for (const text of ["보험 12만3,400원", "마트 3만 2,000원", "보험 12 만3,400원", "12만3,400원", "보험 12만3,400", "3만 2,000", "보험 １２만３，４００원", "보험 1억2,000만원", "전세 1억 2,000만원", "보험 123만4,567,890원"]) {
  check(() => assert(kakaoManCommaAmountV229182(text) && !parseMultipleTransactions(text, {}).length, `${kakaoManCommaAmountV229182(text)}·읽은 기록 ${parseMultipleTransactions(text, {}).length}`), `1 이 꼴이고 기록으로 읽히지 않는다: ‘${text}’`);
}
for (const [text, amount] of [["보험 12만3400원", 123400], ["보험 123,400원", 123400], ["마트 3만2천원", 32000], ["택시 1만 5천원", 15000], ["생수 1,200원", 1200], ["보험 12만원", 120000], ["적금 1,230,000원", 1230000]]) {
  const rows = parseMultipleTransactions(text, {});
  check(() => assert(!kakaoManCommaAmountV229182(text) && rows.length === 1 && Number(rows[0].amount) === amount, show(rows)), `1 이 꼴이 아니고 예전처럼 읽는다: ‘${text}’ = ${amount}`);
}

// ── 2. 일반 안내가 나가던 말 ────────────────────────────────────────────────────────────────
// 단추(1:1 | 단톡방)와 관제 갈래는 앞 판 V22.9.181 이 그 말에 낸 것이다. V22.9.187(첫 10분 설계서 3-3): 단톡방의 일반 안내는 입력 예시 링크 대신 맨 끝에 [기록하기](봇 부르기)를 단다 — 예산·가계부 안내와 1:1 은 그대로다.
const GENERAL = [`${EXAMPLE}·기록방법·도움말 보기`, "기록방법·도움말 보기·기록하기(봇 부르기)", "NO_AMOUNT/fallback"], BUDGET = [`${EXAMPLE}·예산설정·남은예산`, `${EXAMPLE}·예산설정·남은예산`, "NO_MATCH/clarify"];
const EXPLAINED = [
  ...["보험 12만3,400원", "마트 3만 2,000원", "보험 12 만3,400원", "12만3,400원", "밥 12만3,400원", "보험 １２만３，４００원", "보험 1억2,000만원", "내일 보험 12만3,400원", "보험 12만3,400원 5월 3일", "보험 12만3,400원 환불",
    "지난달 식비 12만3,400원 맞아?"].map((text) => [text, ...GENERAL]),
  ["보험 12만3,400원 취소", GENERAL[0], GENERAL[1], "CANCEL/fallback"],
  ["식비 예산 12만3,400원", ...BUDGET], ["예산설정 식비 12만3,400원", BUDGET[0], BUDGET[1], "BUDGET_SETUP/clarify"],
  ["가계부 12만3,400원", `${EXAMPLE}·새 가계부→새 가계부 만들기·코드로 참여→초대코드로 참여·가계부전환`, `${EXAMPLE}·새 가계부 만들기·초대코드로 참여·가계부전환`, "NO_MATCH/clarify"],
];
// 단추 이름과, 이름과 다르면 누를 때 보내는 말·여는 주소까지 적는다(이름만 견주면 보내는 말이 바뀌어도 모른다).
const labels = (out) => [...(out.replies.at(-1).data?.template?.outputs || []).flatMap((item) => item.textCard?.buttons || item.basicCard?.buttons || []), ...(out.replies.at(-1).data?.template?.quickReplies || [])]
  .map(({ label, action, messageText = "", webLinkUrl = "" }) => (action === "mention" ? `${label}(봇 부르기)` : webLinkUrl ? `${label}→${webLinkUrl.replace(BASE, "")}` : messageText === label ? label : `${label}→${messageText}`)).join("·");
for (const [text, direct, grouped, kind] of EXPLAINED) for (const [where, room] of WAYS) {
  const out = await run([text], { room });
  check(() => assert(nothing(out), show([out.added, out.changed, out.budgets, out.flows])), `2 ${where} ‘${text}’: 아무것도 저장하지 않는다`);
  check(() => assert(out.bubbles[0] === `${WHY}${room ? "@말해가계부 " : ""}적금 1,230,000원`, show(out.bubbles)), `2 ${where} ‘${text}’: 저장하지 않은 까닭을 말한다`);
  check(() => assert(labels(out) === (room ? grouped : direct), labels(out)), `2 ${where} ‘${text}’: 단추`);
  check(() => assert(`${out.intent}/${out.nlu}` === kind && out.calls === (room ? 7 : 6), `${out.intent}/${out.nlu}·DB ${out.calls}`), `2 ${where} ‘${text}’: 관제 갈래·DB 호출 수는 앞 판 그대로다`);
}
for (const [where, room] of WAYS) {
  const fixed = await run(["보험 12만3,400원", "보험 123,400원"], { room });
  check(() => assert(show(fixed.added) === show(["2026-12-21|expense|123400|보험|보험|"]) && !fixed.text.includes("끝까지"), `${show(fixed.added)} ${show(fixed.text)}`), `2 ${where}: 알려 준 대로 고쳐 보내면 저장된다`);
}

// ── 3. 처음 온 사람 ─────────────────────────────────────────────────────────────────────────
{
  const first = await run(["보험 12만3,400원"], { seed: "" });
  check(() => assert(nothing(first) && first.bubbles[0].startsWith(WHY) && labels(first) === `${EXAMPLE}·기록방법·가계부만들기·초대코드참여·도움말 보기` && first.calls === 19 && first.intent === "FIRST_CONTACT" && first.nlu === "clarify", `${show(first.bubbles)} ${show(first.buttons)} ${first.intent}/${first.nlu}`), "3 1:1 처음 온 사람: 첫 안내 대신 까닭을 말하고 관제는 예전처럼 첫 안내로 센다");
  const hello = await run(["커피"], { seed: "" });
  check(() => assert(hello.bubbles[0].startsWith("친구와 함께 말 한마디로 기록하는 말해가계부입니다."), show(hello.bubbles)), "3 1:1 처음 온 사람의 다른 말은 예전 첫 안내 그대로다");
  // 이름·초대 말은 금액 까닭을 말하지 않는다 — 가계부가 있는 사람에게도 그 안내가 먼저다.
  for (const [asked, isRoom] of [["내 이름 12만3,400원으로", false], ["초대코드 12만3,400원", false], ["초대코드 12만3,400원", true], ["구성원 12만3,400원", false]]) {
    const other = await run([asked], { seed: "", room: isRoom });
    check(() => assert(other.bubbles[0].startsWith("친구와 함께 말 한마디로 기록하는 말해가계부입니다.") && !other.text.includes("끝까지"), show(other.bubbles)), `3 ${isRoom ? "단톡방" : "1:1"} 처음 온 사람의 ‘${asked}’: 예전 첫 안내 그대로다`);
  }
  const room = await run(["보험 12만3,400원"], { seed: "", room: true });
  check(() => assert(!room.added.length && room.bubbles.some((bubble) => bubble.startsWith("이 방의 공동 가계부를 준비했어요.")) && room.bubbles.some((bubble) => bubble.startsWith(WHY)), show(room.bubbles)), "3 단톡방 첫 말: 방 가계부 안내와 함께 까닭을 말한다");
  for (const [where, isRoom] of WAYS) {
    const record = await run(["보험 12만3,400원", "보험 123,400원"], { seed: "", room: isRoom });
    check(() => assert(show(record.added) === show(["2026-12-21|expense|123400|보험|보험|"]) && record.replies.every((reply) => reply.calls <= 45), `${show(record.added)} DB ${record.replies.map((reply) => reply.calls)}`), `3 ${where}: 고쳐 보낸 글이 첫 기록이 된다`);
  }
}

// ── 4. 다른 처리기가 먼저 받는 말은 그대로(기대는 앞 판 V22.9.181 의 실제 답) ─────────────────────────────
const SAME = [
  [["정산 12만3,400원"], /^📊 2026-12 정산/],
  [["이번달요약 12만3,400원"], /^📊 2026-12 요약/],
  [["남은예산 12만3,400원"], /^💰 2026-12 예산 현황/],
  [["오늘기록 12만3,400원"], /^🧾 12월 21일 기록/],
  [["도움말 12만3,400원"], /^말해가계부 도움말/],
  [["내 이름 12만3,400원으로"], /^이 가계부에서 표시할 이름을 바꾸려는 것으로 이해했어요/],
  [["보험 12만3,400원 삭제"], /^기록을 고치거나 지우려는 말로 보여서 새 기록으로 저장하지 않았어요\./],
  [["수정 01번", "보험 12만3,400원"], /^🤔 무엇을 바꿀지 못 알아들었어요\./],
  [["예산설정", "전체 월 예산", "보험 12만3,400원"], /^금액을 확인하지 못했어요\.\n예: (?:@말해가계부 )?50만원/],
];
for (const [steps, expected] of SAME) for (const [where, room] of WAYS) {
  const out = await run(steps, { room });
  check(() => assert(out.untouched && expected.test(out.bubbles.find((bubble) => bubble !== TERMS_LINE)) && /* V22.9.187: 단톡방은 약관 한 줄이 맨 앞 말풍선이다 */ !out.text.includes("금액을 끝까지"), `${show(out.added)} ${show(out.bubbles)}`), `4 ${where} ‘${steps.join(" → ")}’: 예전 답 그대로`);
}
for (const [where, room] of WAYS) {
  const two = await run(["커피 4500원, 보험 12만3,400원"], { room });
  check(() => assert(show(two.added) === show(["2026-12-21|expense|4500|카페/간식|커피|"]) && two.text.includes("금액을 읽지 못해 저장하지 않은 말: ‘보험 12만3,400원’"), `${show(two.added)} ${show(two.text)}`), `4 ${where}: 읽힌 기록이 함께 있으면 그것만 저장하고 나머지를 알리는 예전 답 그대로다`);
  const memo = await run(["수정 01번", "내용", "보험 12만3,400원"], { room });
  check(() => assert(memo.changed.length === 1 && memo.changed[0].includes("보험 12만3,400원") && !memo.added.length, show(memo.changed)), `4 ${where}: 수정 창에서 내용을 고치는 말은 예전처럼 내용이 된다`);
  const name = await run(["이름설정", "보험 12만3,400원"], { room });
  check(() => assert(name.aliases.join() === "보험 12만3,400원", show(name.aliases)), `4 ${where}: 이름을 묻는 자리의 답은 예전처럼 이름이 된다`);
}

finish();
