// V22.9.187 첫 10분: 아직 기록이 없는 단톡방이 처음 받는 답을 메뉴 대신 ‘한 줄 보내 보세요’ 로 바꾼 것을 지킨다. 오프라인(픽스처 + app.fetch), 방마다 새 자료로 시작한다.
// A 새 방의 첫 카드와 첫 기록 답(글자·단추까지) / B 방 상태마다 무엇이 나가나 / C 이어지는 말 / D 첫 말 쉰여섯 가지 / E 읽기 실패·늦은 답·저장 실패·끄는 변수 / F 카카오 규칙과 저장소 호출 수 / G 1:1 은 그대로.
import { createHash } from "node:crypto";
import { app, BASE, failure, fixture, intercept, withClock } from "./lib-audit-v22934.mjs";
import { followTestClock, resetIsolate, say, suite } from "./lib-save-guard-v229181.mjs";
import { openSkill, quietly } from "./lib-talk-table-v229186.mjs";
import { kakaoGroupFirstKeys } from "../src/modules/kakao/group-links-first-record.js";
followTestClock();

const DAY = "2026-12-24", ROOM = "v181-guard-room", FIRST = "v187-first", SECOND = "v187-second";
// 분류 표가 있는 모드에서는 저장할 때 분류를 한 번 더 읽는다(운영은 분류 표가 없는 모드다).
const READS = process.env.AB_QA_CATEGORIES_ABSENT === "1" ? 0 : 1;
const { check, assert, show, finish } = suite("V22.9.187 첫 10분 검사 통과");
const eq = (got, want, name) => check(() => assert(JSON.stringify(got) === JSON.stringify(want), `${show(got)} (바람 ${show(want)})`), name);
const ok = (value, name, more = "") => check(() => assert(!!value, `${more}`), name);

// 답을 글로: 말풍선마다 글과 단추. [이름] = 이름을 그대로 보내는 단추, [이름]@ = 입력창에 봇 부르기를 넣는 단추, [이름]→/길 = 웹.
const button = (b) => `[${b.label}]${b.action === "message" ? (b.messageText && b.messageText !== b.label ? `“${b.messageText}”` : "") : b.action === "mention" ? "@" : b.action === "webLink" ? `→${new URL(b.webLinkUrl).pathname}` : `→${b.action}`}`;
const bubble = (o) => o.simpleText ? o.simpleText.text : [o.textCard?.title, o.textCard?.description, (o.textCard?.buttons || []).map(button).join("")].filter(Boolean).join("\n");
const draw = (reply) => [...(reply.data?.template?.outputs || []).map(bubble), ...((reply.data?.template?.quickReplies || []).length ? [`빠른 답 ${reply.data.template.quickReplies.map(button).join("")}`] : [])];

const M = "@말해가계부 ";
const MADE = "이 방의 공동 가계부를 준비했어요. 방금 부른 분이 소유자예요.";
const EMPTY = "이 방 가계부: 이 방의 공동 가계부";
const LAW = "말해가계부를 이용하면 이용약관에 동의한 것으로 봐요.\n[이용약관]→/terms[개인정보처리방침]→/privacy";
const LAW_LINE = LAW.split("\n")[0];
const terms = (first = "") => `${first ? `${first}\n` : ""}${LAW}`;
const start = (lead = "") => `방금 쓴 돈을 한 줄로 보내 보세요\n${lead ? `${lead}\n` : ""}예) ${M}점심 12000원\n바로 저장돼요. 이 방 누구나 같은 가계부에 함께 적을 수 있어요.\n[기록하기]@[예시보기][전체메뉴]`;
const create = (lead = "") => `따로 만들지 않아도 바로 쓸 수 있어요\n${lead ? `${lead}\n` : ""}방금 쓴 돈을 한 줄로 보내 보세요.\n예) ${M}점심 12000원\n이름은 웹가계부에서 바꿀 수 있어요.\n[기록하기]@[예시보기][가계부 하나 더 만들기]`;
const HOME = `말해가계부 도움말\n하고 싶은 것을 눌러 보세요.\n기록은 ${M}점심 12000원 처럼 보내면 돼요.\n[리포트보기][예산정하기][함께쓰기][웹관리하기][기록하기]@`;
const HELP = HOME.replace("\n", `\n${EMPTY}\n\n`);
const HINT = (n) => `👉 ${M}수정 ${n}번 · ${M}삭제 ${n}번`;
const TOGETHER = `👥 이 방 누구나 ‘${M}커피 4500원’ 처럼 보내면 같은 가계부에 함께 기록돼요.`;
const PIN = "💡 이 채팅방을 상단에 고정해 두면 다음에도 바로 기록할 수 있어요.";
const MORE = "[하나 더 기록]@";
const NO_AMOUNT = (item) => `‘${item}’ 뒤에 금액을 붙여 한 줄로 보내면 저장돼요.\n예) ${M}${item} 12000원\n[기록방법][도움말 보기][기록하기]@`;
const NO_MATCH = `무슨 뜻인지 이해하지 못했어요. 아래처럼 보내 주세요.\n예) ${M}점심 12000원 국민카드\n[기록방법][도움말 보기][기록하기]@`;
const LUNCH = [`01번 점심 · 12,000원 · 외식 · 💸 지출 저장했어요\n${HINT("01")}\n${TOGETHER}\n${MORE}`];
const EXAMPLE = [`이렇게 쌓여요 (예시)\n‘${M}점심 12000원’ 을 보내면\n01번 점심 · 12,000원 · 외식 · 💸 지출 저장했어요\n\n한 달 뒤 ‘${M}이번달요약’ 을 보내면\n지출: 412,000원 · 23건\n• 외식: 180,000원\n• 장보기: 124,000원 …\n\n둘이 쓴 돈은 ‘${M}정산’ 을 보내면\n한 사람 몫: 206,000원\n• 민지 → 준호: 23,000원\n\n지어낸 예시예요. 이 방 기록에는 넣지 않았어요.\n[기록하기]@[전체메뉴]`];

// 카카오가 받아 주는 꼴인가: 말풍선 1~3개, 단추 이름 14자·세로 5개까지(가로는 2개·8자), 제목 50자·합쳐 400자, 바로답 없음(단톡방 미지원), 글에 주소 없음, 이름을 그대로 보내는 단추만.
function shaped(reply, name) {
  const outputs = reply.data?.template?.outputs || [], problems = [];
  if (outputs.length < 1 || outputs.length > 3) problems.push(`말풍선 ${outputs.length}`);
  if ((reply.data?.template?.quickReplies || []).length) problems.push("바로답");
  for (const card of outputs.map((o) => o.textCard).filter(Boolean)) {
    const side = card.buttonLayout === "horizontal", list = card.buttons || [];
    if (list.length > (side ? 2 : 5) || list.some((b) => b.label.length > (side ? 8 : 14))) problems.push(`단추 ${list.map((b) => b.label).join("/")}`);
    if (new Set(list.map((b) => b.label)).size !== list.length) problems.push(`같은 이름의 단추 ${list.map((b) => b.label).join("/")}`);
    if (list.some((b) => b.action === "message" && (b.messageText || b.label) !== b.label)) problems.push("이름과 다른 말을 보내는 단추");
    if (String(card.title || "").length > 50 || `${card.title || ""}${card.description || ""}`.length > 400) problems.push("글이 길다");
  }
  if (/https?:\/\/|malhaebook/.test(reply.text)) problems.push("글에 주소");
  const law = outputs.map((o) => JSON.stringify(o)).filter((text) => text.includes("이용약관에 동의한 것으로"));
  if (law.length > 1 || (law.length && JSON.stringify(outputs[0]) !== law[0])) problems.push("약관이 두 번이거나 맨 앞이 아니다");
  check(() => assert(!problems.length, problems.join(" · ")), `F ${name}: 카카오 규칙에 맞고 약관은 있으면 한 번·맨 앞이다`);
}

// 설명서의 다른 화면으로 처음 부르면 답 뒤에 들이고, 그 답에는 약관 안내가 없다(V22.9.118 에 정한 동작 — 운영 이벤트로 남긴다).
const JOINS_QUIETLY = ["기록", "입력", "지출 입력", "기록방법", "기록하기", "리포트보기", "예산정하기", "함께쓰기", "웹관리하기", "고치기"];
// 방 하나: 새 자료에서 말을 차례로 보낸다. 걸음 = [말, 바라는 답(말풍선 글 목록 또는 함수), { by, nlu, saved, made, came, db, calls, hook, env, silent }]. by 가 둘째면 다른 사람이다. 함수 걸음은 자료를 고친다.
// came = 이 말로 늘어난 구성원 수(적지 않으면 새로 생긴 가계부 수). 들어온 말(승인 대기에서 구성원이 된 말도)의 답에는 맨 앞 말풍선에 약관 안내가 꼭 있고, 구성원이 되는 자리가 아닌 말로는 역할이 바뀌지 않는다. calls = 답 뒤까지 모두 센 저장소 호출, silent = 약관 안내가 빠지는 답.
async function room(name, steps, { env = {}, group = true } = {}) {
  await withClock(DAY, () => fixture((fx) => quietly(async () => {
    resetIsolate();
    openSkill(fx); Object.assign(fx.env, env);
    try {
      for (const step of steps) {
        if (typeof step === "function") { await step(fx); continue; }
        const [text, want, more = {}] = step;
        if (more.env) Object.assign(fx.env, more.env);
        const before = { rows: fx.db.transactions.length, books: fx.db.households.length, members: fx.db.household_members.length, waiting: waiting(fx) };
        const reply = await say(fx, text, { room: group, user: more.by === "둘째" ? SECOND : more.by === "셋째" ? "v187-third" : FIRST, hook: more.hook || null, raw: !!more.raw });
        const label = `${name}: ‘${text}’`;
        if (typeof want === "function") want(reply, fx, label); else if (want) eq(draw(reply), want, label);
        const came = fx.db.household_members.length - before.members, raised = before.waiting - waiting(fx);
        eq([fx.db.transactions.length - before.rows, fx.db.households.length - before.books, came], [more.saved || 0, more.made || 0, more.came ?? more.made ?? 0], `${label} 뒤 늘어난 기록·가계부·구성원`);
        eq(raised, more.raised || 0, `${label} 승인 대기에서 구성원이 된 수`);
        if (group && (came || raised)) ok((more.silent || JOINS_QUIETLY.includes(text)) !== String(draw(reply)[0]).includes("이용약관에 동의한 것으로"), `${label} 들어온 답의 맨 앞 말풍선에 약관 안내`, draw(reply).join("|"));
        ok(/^[A-Z_]{1,40}$/.test(reply.intent), `${label} 관제가 받는 이름`, String(reply.intent));
        if (more.nlu) eq(`${reply.intent}/${reply.nlu}`, more.nlu, `${label} 관제 이름`);
        if (more.calls !== undefined) ok(reply.calls <= more.calls, `${label} 답 뒤까지 저장소 호출 ${more.calls}번 안`, `${reply.calls}번`);
        if (more.db) ok(reply.before <= more.db, `${label} 답 전 저장소 호출 ${more.db}번 안`, `${reply.before}번`);
        if (group) shaped(reply, label);
      }
    } finally { resetIsolate(); }
  })));
}
const book = (fx) => fx.db.households.at(-1);
const waiting = (fx) => fx.db.household_members.filter((row) => row.role === "pending").length;
const userId = (fx, key) => fx.db.users.find((row) => row.kakao_user_key === key)?.id;
const join = (role) => async (fx) => { await say(fx, "남은예산", { room: true, user: SECOND }); fx.db.household_members.find((row) => row.user_id === userId(fx, SECOND) && row.household_id === book(fx).id).role = role; };
const has = (...parts) => (reply, fx, label) => ok(parts.every((part) => reply.text.includes(part)), `${label} 답에 ${parts.join(" · ")}`, reply.text.slice(0, 300));
const lacks = (reply, label, ...parts) => ok(!parts.some((part) => JSON.stringify(reply.data).includes(part)), `${label} 답에 ${parts.join(" · ")} 이 없다`, reply.text.slice(0, 300));
const labels = (reply) => reply.buttons.map((b) => b.label);

// ── A. 새 방의 첫 카드와 그 방의 첫 기록 ──
await room("A1 도움말 뒤 첫 기록", [
  ["도움말 보기", [terms(MADE), start()], { made: 1, nlu: "HELP/ok", db: 25 }],
  ["점심 12000원", LUNCH, { saved: 1, nlu: "TRANSACTION/ok", db: 12 }],
  ["커피 4500원", [`02번 커피 · 4,500원 · 카페/간식 · 💸 지출 저장했어요\n📊 이번 달 카페/간식 4,500원 · 1건\n${PIN}`], { saved: 1 }],
  ["빵 3000원", [`03번 빵 · 3,000원 · 카페/간식 · 💸 지출 저장했어요\n📊 이번 달 카페/간식 7,500원 · 2건`], { saved: 1 }],
  ["도움말 보기", [terms(), HELP], { nlu: "HELP/ok", db: 6 }],
  ["전체메뉴", [terms(), HOME], { nlu: "HELP/ok", db: 6 }],
]);
await room("A2 바로 첫 기록", [["점심 12000원", [terms(MADE), LUNCH[0]], { saved: 1, made: 1, db: 40 }], ["커피 4500원", (reply, fx, label) => ok(draw(reply)[0].endsWith(PIN), `${label} 끝에 고정 안내 한 번`, reply.text), { saved: 1 }]]);
await room("A3 도움말 뒤 첫 수입", [["도움말 보기", null, { made: 1 }], ["월급 250만원", [`01번 월급 · 수입 2,500,000원 · 급여 · 💰 수입 저장했어요\n${HINT("01")}\n${TOGETHER}\n${MORE}`], { saved: 1 }]]);
await room("A4 분류를 못 고른 첫 기록에는 분류 단추가 앞에", [["모모 9000원", [terms(MADE), `01번 모모 · 9,000원 · 기타지출 · 💸 지출 저장했어요\n${HINT("01")}\n${TOGETHER}\n[01번 모모 분류]${MORE}`], { saved: 1, made: 1 }]]);
await room("A5 숫자만 보낸 첫 기록", [["12000", [terms(MADE), `01번 기타지출 · 12,000원 · 💸 지출 저장했어요\n${HINT("01")}\n${TOGETHER}\n${MORE}`], { saved: 1, made: 1 }]]);
await room("A6 여러 건으로 시작", [["점심 12000원, 커피 4500원", (reply, fx, label) => { eq(draw(reply)[0], terms(MADE), `${label} 첫 말풍선`); eq(draw(reply)[1], `✅ 새로 저장 2건 · 합계 16,500원\n• 점심 · 12,000원\n• 커피 · 4,500원\n번호는 ‘${M}오늘 기록 보기’에서 확인해 주세요.\n${MORE}`, `${label} 두 건 답 끝에 [하나 더 기록]`); }, { saved: 2, made: 1 }]]);
await room("A7 인사·누구세요·모르는 말·고마워", [["안녕", [terms(MADE), start("안녕하세요 😊")], { made: 1, nlu: "GREETING/ok", db: 26 }], ["안녕", (reply, fx, label) => { ok(labels(reply).at(-1) === "기록하기", `${label} 예전 글에 [기록하기]`, labels(reply).join()); lacks(reply, label, "예시보기"); }]]);
await room("A7", [["누구세요?", [terms(MADE), start("말해가계부예요. 쓴 돈을 한 줄로 보내면 이 방 가계부에 저장해요.")], { made: 1, nlu: "NO_MATCH/fallback" }], ["ㅋㅋㅋ", (reply, fx, label) => ok(labels(reply).at(-1) === "기록하기" && !labels(reply).includes("예시보기"), `${label} 있는 방은 예전 글에 [기록하기]`, labels(reply).join())]]);
for (const word of ["이거 뭐야?", "뭐야 이거"]) await room("A7", [[word, [terms(MADE), start("말해가계부예요. 쓴 돈을 한 줄로 보내면 이 방 가계부에 저장해요.")], { made: 1, nlu: "NO_MATCH/fallback" }]]);
await room("A7", [["회비", [terms(MADE), start("무슨 뜻인지 이해하지 못했어요.")], { made: 1, nlu: "NO_MATCH/fallback" }], ["회비", [NO_MATCH]]]);
await room("A7", [["고마워", [terms(MADE), start("저도 고마워요 😊")], { made: 1 }]]);
// 새 방의 첫 말이어도 까닭이나 다음 할 일을 따로 말하는 답은 첫 카드로 덮지 않는다 — 준비 안내와 약관만 앞 말풍선에 붙는다.
const TAIL = "[기록방법][도움말 보기][기록하기]@";
for (const [word, second] of [
  ["보험 12만3,400원", `금액을 끝까지 읽지 못해 저장하지 않았어요. 금액을 원 단위 숫자로 적고 전체 내용을 다시 보내 주세요.\n예: ${M}적금 1,230,000원\n${TAIL}`],
  ["입장료 15000*2", `곱하기가 있어서 저장하지 않았어요.\n합계 금액으로 다시 보내 주세요.\n예: ${M}입장료 30000원`],
  ["커피 - 4500", `금액 앞에 ‘-’ 가 있어서 저장하지 않았어요.\n‘-’ 를 빼고 다시 보내 주세요.\n예: ${M}커피 4500원\n${TAIL}`],
  ["입장료 - 4500", `금액 앞에 ‘-’ 가 있어서 저장하지 않았어요.\n‘-’ 를 빼고 다시 보내 주세요.\n예: ${M}커피 4500원\n${TAIL}`],
  ["이름 바꾸고 싶어", "어떤 이름을 바꾸시려는 건가요?\n[이름설정][가계부 관리]"],
  ["가계부 바꾸는 법", "가계부를 새로 만들거나, 초대코드로 참여하거나, 다른 가계부로 전환할 수 있어요.\n[새 가계부 만들기][초대코드로 참여][가계부전환]"],
  ["예산이 뭐야", "예산을 설정할까요, 현재 예산을 확인할까요?\n[예산설정][남은예산]"],
  ["가계부 초기화", `카카오톡에서는 기록을 번호로 한 건씩 지워요. 번호는 ‘오늘기록’ 으로 확인해 주세요.\n예) ${M}삭제 01번\n가계부 전체 삭제는 가계부 소유자만 웹의 ‘가계부 전환·관리’ 화면에서 할 수 있어요.\n[도움말 보기]`],
]) await room("A7 까닭을 말하는 답은 그대로", [[word, [terms(MADE), second], { made: 1, db: 26 }]]);
await room("A8 금액 없는 말", [["커피", [terms(MADE), NO_AMOUNT("커피")], { made: 1, nlu: "NO_AMOUNT/fallback", db: 26 }], ["커피 4500원", (reply, fx, label) => ok(draw(reply)[0].startsWith("01번 커피 · 4,500원 · 카페/간식") && draw(reply)[0].endsWith(MORE), label, reply.text), { saved: 1 }], ["커피", [NO_AMOUNT("커피")]]]);
await room("A8 ‘지출’·‘점심 먹었어’ 는 산 것의 이름이 아니다", [["점심 먹었어", (reply, fx, label) => { has("내용과 금액을 한 문장으로")(reply, fx, label); ok(labels(reply).at(-1) === "기록하기", `${label} [기록하기]`, labels(reply).join()); }, { made: 1 }], ["지출", has("내용과 금액을 한 문장으로")]]);
// 산 것·들어온 것의 이름 하나만 보냈을 때만(이름으로 끝나거나 값·비·료가 붙은 한 낱말) 그 이름을 넣어 말한다. 그 밖은 예전 글이다 — ‘커피만원’ 을 보낸 분께 ‘뒤에 금액을 붙여’ 라고 하지 않고, 지출이 되는 ‘커피환불 12000원’ 을 권하지 않는다.
await room("A8 이름만 보낸 말", ["점심", "커피", "마트", "병원", "월급", "주유", "택시", "보험", "세금", "학원", "공원", "의원", "유치원", "동물원",
  "점심값", "택시비", "택시비용", "보험료", "점심식사", "이마트", "영어학원", "오늘점심", "GS마트", "아주아주아주더큰커피"].map((word, at) => [word, [...(at ? [] : [terms(MADE)]), NO_AMOUNT(word).replace("월급 12000원", "월급 250만원")], { made: at ? 0 : 1, nlu: "NO_AMOUNT/fallback", db: at ? 7 : 26 }]));
await room("A8 이름이 아닌 말", ["점심지출", "월급수입", "점심결제", "주유카드", "병원현금", "커피페이", "월급계좌", "월급이체", "점심얼마", "점심추천", "점심뭐", "커피줘", "커피살까", "커피사냐", "회원", "응원", "원래",
  "점심추천좀", "커피만원", "점심만오천원", "점심만이천오백원", "점심만원쯤", "커피사천", "커피사천오백", "점심만", "점심삭제", "커피취소", "커피수정", "보험변경", "커피내역", "점심조회", "커피합계", "점심기록", "학원등록", "커피입력", "커피얼만큼", "커피어디", "점심언제", "점심누가", "점심왜", "커피사줘요", "커피살까요",
  "커피환불", "커피반품", "점심값입금", "커피캐시백", "마트적립", "세금환급", "커피원두", "점심백반", "월급날", "지출점심", "수입월급", "결제커피", "카드점심", "현금커피", "페이커피", "계좌월급", "이체월급", "삭제커피", "취소점심", "수정커피", "환불커피", "반품커피", "만원커피", "오천원점심", "만이천오백원점심", "아주아주아주아주큰커피", "맛있는 점심", "GS25커피"].map((word, at) => [word, [...(at ? [] : [terms(MADE)]), `내용과 금액을 한 문장으로 보내면 바로 기록돼요.\n예) ${M}점심 12000원 국민카드\n[기록방법][도움말 보기][기록하기]@`], { made: at ? 0 : 1, nlu: word.includes("취소") ? "CANCEL/fallback" : "NO_AMOUNT/fallback" }]));
await room("A9 시작", [["시작", [terms(MADE), start()], { made: 1, nlu: "START/ok", db: 25 }], ["시작", [terms(EMPTY), start()], { nlu: "START/ok", db: 7 }]]);
await room("A9 한 번도 연결하지 않은 방의 ‘이 방에서 새로 시작’", [["이 방에서 새로 시작", [terms(MADE), start()], { made: 1 }], ["이 방에서 새로 시작", has("이미 ‘이 방의 공동 가계부’ 가계부에 연결돼 있어요. 새로 시작하지 않았어요.")], ["점심 12000원", LUNCH, { saved: 1 }]]);
await room("A9 새 방의 ‘이 방에서 새로 시작’ — 첫 카드를 끄면", [["이 방에서 새로 시작", [terms(), HOME.replace("\n", `\n${EMPTY}\n방금 부른 분이 소유자예요. 이 방에서 봇을 부르거나 기록하는 사람은 자동으로 구성원이 돼요.\n\n`)], { made: 1 }]], { env: { KAKAO_FIRST_CARD_DISABLED: "1" } });

// ── B. 방 상태 ──
// 이용약관 3절: 가계부 만들기처럼 어느 가계부를 쓸지 정하는 말로는 방 가계부를 준비하지도 구성원으로 들이지도 않는다 — 그 셋은 카드만 답하고, 나머지 셋은 예전처럼 방 가계부를 준비한다.
const OLD_AGAIN = (word) => [word, (reply, fx, label) => { lacks(reply, label, "예시보기", "따로 만들지 않아도"); ok(reply.text.length > 0, `${label} 기록이 있으면 예전 답`); }];
for (const word of ["가계부", "우리집 가계부", "가계부 등록"]) await room("B1 빈 방의 가계부 말", [[word, [terms(MADE), create()], { made: 1, db: 26, nlu: "CREATE_HOUSEHOLD/ok" }], [word, [create(EMPTY)]], ["점심 12000원", LUNCH, { saved: 1 }], OLD_AGAIN(word)]);
for (const word of ["가계부 만들기", "가계부만들기", "새 가계부 만들기"]) await room("B1 만드는 명령은 가계부를 준비하지 않는다", [[word, [create()], { db: 10, nlu: "HOUSEHOLD_CREATE/ok" }], [word, [create()]],
  ["점심 12000원", [terms(MADE), LUNCH[0]], { saved: 1, made: 1, db: 40 }], OLD_AGAIN(word)]);
await room("B1 구성원이 된 뒤의 만드는 명령", [["도움말 보기", null, { made: 1 }], ["가계부 만들기", [create(EMPTY)], { db: 7, nlu: "HOUSEHOLD_CREATE/ok" }], ["가계부", [create(EMPTY)], { db: 7, nlu: "CREATE_HOUSEHOLD/ok" }],
  ["가계부 만들기", (reply, fx, label) => { eq(draw(reply), [create(EMPTY)], label); ok(!userId(fx, SECOND) || !fx.db.household_members.some((row) => row.user_id === userId(fx, SECOND)), `${label} 구성원으로 들이지 않는다`); }, { by: "둘째" }],
  ["커피 4500원", (reply, fx, label) => { ok(draw(reply)[0].startsWith("이 방의 공동 가계부에 참여했어요. 이제 2명이 함께 써요."), `${label} 참여는 첫 기록이 한다`, reply.text); ok(fx.db.household_members.some((row) => row.user_id === userId(fx, SECOND) && row.role === "member"), `${label} 구성원이 됐다`); }, { by: "둘째", saved: 1, came: 1 }]]);
await room("B2 여섯 말이 아니면 예전 길", [["여행 가계부 만들어줘", (reply, fx, label) => lacks(reply, label, "예시보기", "따로 만들지 않아도"), { made: 0 }]]);
// 하나뿐인 기록을 지우면 다시 기록이 없는 방이라 첫 카드로 돌아간다(설계서 3-0 — 방이 언제 만들어졌는지가 아니라 기록이 있는지로 본다).
await room("B3 준비됐지만 기록이 없는 방", [["도움말 보기", null, { made: 1 }], ["도움말 보기", [terms(EMPTY), start()], { db: 7 }], ["전체메뉴", [terms(), HOME]], ["점심 12000원", null, { saved: 1 }], ["오늘기록", null], ["삭제 01번", null, { saved: -1 }], ["도움말 보기", [terms(EMPTY), start()]]]);
await room("B4 둘째 분", [["도움말 보기", null, { made: 1 }], ["도움말 보기", [terms("이 방 가계부 ‘이 방의 공동 가계부’에 참여했어요."), start()], { by: "둘째", came: 1 }], ["간식 3000원", (reply, fx, label) => ok(draw(reply)[0].startsWith("01번 간식 · 3,000원 · 카페/간식") && draw(reply)[0].includes(TOGETHER) && draw(reply)[0].endsWith(MORE), label, reply.text), { by: "둘째", saved: 1 }]]);
const SECOND_HELP = HOME.replace("\n", `\n${EMPTY}\n내 권한: 구성원 · 방금 이 방 가계부에 참여했어요.\n\n`), JOINED = "이 방 가계부 ‘이 방의 공동 가계부’에 참여했어요.", JOINED_BY_RECORD = `이 방의 공동 가계부에 참여했어요. 이제 2명이 함께 써요.\n이름은 ‘${M}내 이름 민지’ 처럼 정할 수 있어요.`;
for (const [word, want, nlu] of [["도움말 보기", [terms(), SECOND_HELP], "HELP/ok"], ["시작", [terms(), SECOND_HELP], "START/ok"], ["가계부", [terms(JOINED), "가계부에서 무엇을 하시려는 건가요?\n[새 가계부 만들기][초대코드로 참여][가계부전환]"], "UNKNOWN/clarify"]])
  await room("B4 기록이 있는 방의 둘째 분", [["점심 12000원", null, { made: 1, saved: 1 }], [word, want, { by: "둘째", came: 1, nlu, db: 23, calls: 29 }]]);
await room("B4 이미 구성원인 둘째 분의 기록", [["커피 4500원", null, { made: 1, saved: 1 }], ["남은예산", null, { by: "둘째", came: 1 }], ["빵 3000원", [`02번 빵 · 3,000원 · 카페/간식 (카카오사용자 2) · 💸 지출 저장했어요\n📊 이번 달 카페/간식 7,500원 · 2건\n${HINT("02")}\n${PIN}`], { by: "둘째", saved: 1, db: 10 + READS, calls: 12 + READS }]]);
await room("B4 이름이 있는 둘째 분의 첫 기록", [["도움말 보기", null, { made: 1 }], ["가계부 만들기", null, { by: "둘째" }], (fx) => { fx.db.users.find((row) => row.kakao_user_key === SECOND).nickname = "민지"; }, ["점심 12000원", null, { saved: 1 }],
  ["간식 3000원", (reply, fx, label) => { ok(draw(reply)[0].startsWith("이 방의 공동 가계부에 참여했어요.") && draw(reply)[0].endsWith(LAW), `${label} 참여 안내`, reply.text); ok(draw(reply)[1].startsWith("02번 간식 · 3,000원 · 카페/간식 (민지) ·") && draw(reply)[1].endsWith(MORE), `${label} 낸 사람 이름`, reply.text); }, { by: "둘째", saved: 1, came: 1 }]]);
await room("B4 기록으로 막 참여한 둘째 분", [["점심 12000원", null, { made: 1, saved: 1 }], ["간식 3000원", [terms(`이 방의 공동 가계부에 참여했어요. 이제 2명이 함께 써요.\n이름은 ‘${M}내 이름 민지’ 처럼 정할 수 있어요.`), `02번 간식 · 3,000원 · 카페/간식 (카카오사용자 2) · 💸 지출 저장했어요\n${HINT("02")}\n${MORE}`], { by: "둘째", saved: 1, came: 1 }], ["물 1000원", (reply, fx, label) => { ok(!draw(reply)[0].includes("참여했어요") && draw(reply).length === 1, `${label} 참여 안내는 한 번`, reply.text); lacks(reply, label, "하나 더 기록"); }, { by: "둘째", saved: 1 }]]);
await room("B4 숫자만 보내 막 참여한 둘째 분", [["점심 12000원", null, { made: 1, saved: 1 }], ["5000", [terms("이 방 가계부 ‘이 방의 공동 가계부’에 참여했어요."), `02번 기타지출 · 5,000원 (카카오사용자 2) · 💸 지출 저장했어요\n${HINT("02")}\n${MORE}`], { by: "둘째", saved: 1, came: 1 }]]);
for (const [role, word] of [["viewer", "조회"], ["blocked", "제한"]]) await room(`B5 ${role}`, [["도움말 보기", null, { made: 1 }], join(role),
  ...["도움말 보기", "시작", "안녕", "회비"].map((text) => [text, (reply, fx, label) => lacks(reply, label, "예시보기", "한 줄로 보내 보세요", "따로 만들지 않아도"), { by: "둘째" }]),
  ["점심 12000원", (reply, fx, label) => { lacks(reply, label, "하나 더 기록"); ok(reply.text.includes(word) || /권한|이용/.test(reply.text), `${label} 저장하지 않고 권한을 말한다`, reply.text); }, { by: "둘째" }],
  ["가계부 만들기", (reply, fx, label) => lacks(reply, label, "예시보기", "한 줄로 보내 보세요", "따로 만들지 않아도"), { by: "둘째" }]]);
await room("B5 승인 대기는 부르면 구성원이 된다", [["도움말 보기", null, { made: 1 }], join("pending"), ["도움말 보기", (reply, fx, label) => { ok(draw(reply)[1] === start(), `${label} 첫 카드`, reply.text); ok(fx.db.household_members.find((row) => row.user_id === userId(fx, SECOND)).role === "member", `${label} 구성원이 됐다`); }, { by: "둘째", raised: 1 }]]);
await room("B5 승인 대기 + 가계부", [["도움말 보기", null, { made: 1 }], join("pending"), ["가계부", (reply, fx, label) => { eq(draw(reply), [terms(JOINED), create()], label); eq(fx.db.household_members.find((row) => row.user_id === userId(fx, SECOND)).role, "member", `${label} 구성원이 됐다`); }, { by: "둘째", raised: 1, nlu: "CREATE_HOUSEHOLD/ok", db: 21, calls: 22 }]]);
await room("B5 승인 대기 + 가계부 만들기는 들이지 않는다", [["도움말 보기", null, { made: 1 }], join("pending"), ["가계부 만들기", (reply, fx, label) => { eq(draw(reply), [create(EMPTY)], label); eq(fx.db.household_members.find((row) => row.user_id === userId(fx, SECOND)).role, "pending", `${label} 그대로 승인 대기`); }, { by: "둘째", db: 8, calls: 8 }]]);
await room("B5 승인 대기 + 첫 기록", [["점심 12000원", null, { made: 1, saved: 1 }], join("pending"), ["간식 3000원", (reply, fx, label) => { eq(draw(reply), [terms(JOINED_BY_RECORD), `02번 간식 · 3,000원 · 카페/간식 (카카오사용자 2) · 💸 지출 저장했어요\n${HINT("02")}\n${MORE}`], label); eq(fx.db.household_members.find((row) => row.user_id === userId(fx, SECOND)).role, "member", `${label} 구성원이 됐다`); }, { by: "둘째", saved: 1, raised: 1, db: 16 + READS, calls: 22 + READS }]]);
const retire = async (fx) => { const keys = await kakaoGroupFirstKeys(ROOM); fx.db.accountbook_settings.push({ id: "v187-retired", key: keys.retired, value: JSON.stringify({ version: 1, group_hash: keys.hash }), created_at: `${DAY}T00:00:00.000Z` }); };
await room("B6 연결을 해제한 방", [retire,
  ...["도움말 보기", "시작", "가계부 만들기", "가계부", "안녕", "점심 12000원"].map((text) => [text, (reply, fx, label) => lacks(reply, label, "예시보기", "한 줄로 보내 보세요", "따로 만들지 않아도", "하나 더 기록")])]);
await room("B7 기록만 할 수 있는 분", [["도움말 보기", null, { made: 1 }], ["구성원 권한 기록만", has("기록만")], ["모모 9000원", (reply, fx, label) => { eq(draw(reply), [terms(`이 방의 공동 가계부에 참여했어요. 이제 2명이 함께 써요.\n이름은 ‘${M}내 이름 민지’ 처럼 정할 수 있어요.\n내 권한: 기록만 (수정·삭제는 소유자·관리자가 해요)`), `01번 모모 · 9,000원 · 기타지출 (카카오사용자 2) · 💸 지출 저장했어요\n기록만 할 수 있어요 · 수정·삭제는 소유자나 관리자에게 요청해 주세요.\n${MORE}`], label); }, { by: "둘째", saved: 1, came: 1 }]]);

await room("B7 이미 들어온 ‘기록만’ 인 분의 방 첫 기록", [["도움말 보기", null, { made: 1 }], ["구성원 권한 기록만", null], ["남은예산", null, { by: "둘째", came: 1 }], ["모모 9000원", [`01번 모모 · 9,000원 · 기타지출 (카카오사용자 2) · 💸 지출 저장했어요\n기록만 할 수 있어요 · 수정·삭제는 소유자나 관리자에게 요청해 주세요.\n${MORE}`], { by: "둘째", saved: 1, db: 11, calls: 13 }]]);
const relink = (fx) => { const row = fx.db.accountbook_settings.find((item) => /^kakao_group_link_v2254:/.test(item.key)), trip = { ...book(fx), id: "00000000-0000-4000-8000-000000000777", name: "여행" };
  fx.db.households.push(trip); fx.db.household_members.push({ ...fx.db.household_members.at(-1), id: "00000000-0000-4000-8000-000000000778", household_id: trip.id }); row.value = JSON.stringify({ ...JSON.parse(row.value), household_id: trip.id, household_name: trip.name }); };
await room("B7 쓰던 다른 가계부를 연결한 방의 기록은 첫 기록 답이 아니다", [["도움말 보기", null, { made: 1 }], relink, ["점심 12000원", (reply, fx, label) => { ok(draw(reply)[0].startsWith("01번 점심 · 12,000원 · 외식 · 💸 지출 저장했어요\n📊 이번 달 외식 12,000원 · 1건"), label, reply.text); lacks(reply, label, "하나 더 기록", "👥"); }, { saved: 1, db: 11, calls: 13 }]]);
await room("B7 이틀 뒤의 둘째 기록에는 ‘다른 분도’ 한 줄만", [["점심 12000원", null, { made: 1, saved: 1 }], () => { globalThis.__AB_QA_FIXED_NOW_MS += 2 * 86400e3; }, ["커피 4500원", [`01번 커피 · 4,500원 · 카페/간식 · 💸 지출 저장했어요\n📊 이번 달 카페/간식 4,500원 · 1건\n${HINT("01")}\n👥 이 방 다른 분도 ‘${M}커피 4500원’ 처럼 보내면 같은 가계부에 함께 기록돼요.`], { saved: 1, db: 11, calls: 13 }]]);
await room("B7 이어지는 여러 건에는 [하나 더 기록] 이 없다", [["점심 12000원", null, { made: 1, saved: 1 }], ["빵 3000원, 물 1000원", [`✅ 새로 저장 2건 · 합계 4,000원\n• 빵 · 3,000원\n• 물 · 1,000원\n번호는 ‘${M}오늘 기록 보기’에서 확인해 주세요.`], { saved: 2, db: 9 + READS, calls: 11 + READS }]]);
// 카카오가 보낸 것이 아닌 요청(확인 머리말이 없는 요청)에는 첫 카드도, 방의 상태도 답하지 않는다.
await withClock(DAY, () => fixture((fx) => quietly(async () => {
  resetIsolate(); openSkill(fx); const secret = fx.env.KAKAO_SKILL_SECRET;
  try {
    for (const made of [false, true]) {
      if (made) { fx.env.KAKAO_SKILL_SECRET = secret; await say(fx, "도움말 보기", { room: true, user: FIRST }); }
      delete fx.env.KAKAO_SKILL_SECRET;
      const kept = [fx.db.households.length, fx.db.household_members.length, fx.db.transactions.length];
      for (const text of ["도움말 보기", "시작", "가계부 만들기", "가계부", "안녕", "커피"]) {
        const reply = await say(fx, text, { room: true, user: FIRST });
        eq([draw(reply), reply.calls <= (made ? 1 : 6)], [[made ? "이 방의 공동 가계부는 인증된 카카오 요청에서만 사용할 수 있어요. 이 요청으로 기록을 읽거나 저장하지 않았어요. 봇을 다시 호출해 주세요." : "skill_identity_untrusted: 인증된 카카오 요청에서 처음 기록을 시작해 주세요."], true], `B7 확인 안 된 요청 ‘${text}’(${made ? "있는" : "새"} 방)`);
      }
      eq([fx.db.households.length, fx.db.household_members.length, fx.db.transactions.length], kept, `B7 확인 안 된 요청은 아무것도 만들지 않는다(${made ? "있는" : "새"} 방)`);
    }
  } finally { resetIsolate(); }
})));

// 저장하지 않고 되묻는 말로 처음 불러도 답 뒤에 이 방 가계부에 들어온다. 다음 말부터는 이미 구성원이라 약관 안내를 받을 자리가 그 답뿐이다 — 맨 앞 말풍선에 한 번 붙는다.
// 들이지 않는 때(나간 분·해제한 방)와 이미 쓰던 분(합쳐진 계정)에게는 붙지 않는다.
const ASKED = [["커피 45", "금액이 45원으로 읽혀 저장하지 않았어요."], ["페이백 만원 취소", "페이백·캐시백을 받은 것인지 알 수 없어서 저장하지 않았어요."], ["저녁 60000원 먹었는데 15000원만 현금", "나온 금액과 낸 돈이 함께 적혀 있어서 저장하지 않았어요."], ["지난주 금욜 택시 12000", "날짜로 보이는 ‘"]];
const asked = (first, law) => (reply, fx, label) => { eq([draw(reply)[0] === terms(), draw(reply).length, JSON.stringify(reply.data).includes(LAW_LINE)], [law, law ? 2 : 1, law], `${label} 약관 안내 ${law ? "한 번, 맨 앞" : "없음"}`); ok(draw(reply).at(-1).startsWith(first), `${label} 되묻는 답`, draw(reply).join("|")); };
const leave = async (fx) => { const id = userId(fx, SECOND), at = fx.db.household_members.findIndex((row) => row.user_id === id && row.household_id === book(fx).id); if (at >= 0) fx.db.household_members.splice(at, 1);
  fx.db.accountbook_settings.push({ id: "v187-left", key: `kakao_group_departed_v22931:${createHash("sha256").update(id).digest("hex")}`, value: JSON.stringify({ version: 1, households: { [createHash("sha256").update(book(fx).id).digest("hex")]: true } }), created_at: `${DAY}T00:00:00.000Z` }); };
for (const [text, first] of ASKED) {
  await room("B8 되묻는 첫 말로 준비한 방", [[text, asked(first, true), { made: 1, db: 10, calls: 40 }], [text, asked(first, false)], ["점심 12000원", LUNCH, { saved: 1 }]]);
  await room("B8 되묻는 첫 말로 들어온 둘째 분", [["점심 12000원", null, { made: 1, saved: 1 }], [text, asked(first, true), { by: "둘째", came: 1, db: 14, calls: 40 }], [text, asked(first, false), { by: "둘째" }], leave, [text, asked(first, false), { by: "둘째" }]]);
}
await room("B8 연결을 해제한 방", [retire, ...ASKED.map(([text, first]) => [text, asked(first, false)])]);
await room("B8 합쳐진 계정", [["점심 12000원", null, { made: 1, saved: 1 }], ["남은예산", null, { by: "둘째", came: 1 }], (fx) => { fx.db.users.find((row) => row.kakao_user_key === SECOND).nickname = "둘째 (통합됨)"; }, ["커피 45", asked("금액이 45원으로 읽혀 저장하지 않았어요.", false), { by: "둘째" }]]);
// 합쳐지며 구성원 자리가 옮겨 간 계정: 들이지 않으므로 안내도 달지 않는다(이름의 꼬리표로도, 넘김 표시로도 안다)
for (const [name, mark] of [["이름의 꼬리표", (fx, row) => { row.nickname = "둘째 (통합됨)"; }], ["넘김 표시", (fx, row) => fx.db.accountbook_settings.push({ id: "v187-merged", key: `identity_merge_redirect:${row.id}`, value: JSON.stringify({ version: 1, secondary_user_id: row.id, primary_user_id: book(fx).owner_id }), created_at: `${DAY}T00:00:00.000Z` })]]) {
  await room(`B8 합쳐져 자리를 옮긴 계정 — ${name}`, [["점심 12000원", null, { made: 1, saved: 1 }], ["남은예산", null, { by: "둘째", came: 1 }],
    (fx) => { const row = fx.db.users.find((item) => item.kakao_user_key === SECOND); fx.db.household_members.splice(fx.db.household_members.findIndex((item) => item.user_id === row.id), 1); mark(fx, row); }, ["커피 45", asked("금액이 45원으로 읽혀 저장하지 않았어요.", false), { by: "둘째" }]]);
}

// ── C. 이어지는 말 ──
await room("C1 가계부 만들기 뒤 기록은 흐름에 걸리지 않는다", [["가계부 만들기", null], ["모모 9000원", (reply, fx, label) => ok(labels(reply).join() === "이용약관,개인정보처리방침,01번 모모 분류,하나 더 기록", label, labels(reply).join()), { saved: 1, made: 1 }]]);
await room("C1 가계부 뒤 기록", [["가계부", null, { made: 1 }], ["모모 9000원", (reply, fx, label) => ok(labels(reply).join() === "01번 모모 분류,하나 더 기록", label, labels(reply).join()), { saved: 1 }]]);
await room("C1 이름을 짓는 단계에서 보낸 ‘우리집 가계부’ 는 이름이다", [["도움말 보기", null, { made: 1 }], ["가계부 하나 더 만들기", null], ["가족", has("가계부 이름을 정해 주세요.")], ["우리집 가계부", ["가계부 이름: 우리집 가계부\n용도: 가족 생활비\n이 이름으로 만들까요?\n[이 이름으로 만들기][이름 다시 입력][종류 다시 선택][취소]"]]]);
// 다른 단계(예산·내 이름·가계부 만들기)가 열려 있으면 앞 판의 답이다 — 그 단계가 다음 한 줄을 받으므로 ‘바로 쓸 수 있어요’ 라고 하지 않는다.
for (const [open, step] of [["예산설정", "어떤 예산을 설정할까요?"], ["내 이름 설정", "이름"]]) await room("C1 다른 단계가 열린 빈 방의 ‘가계부’", [["안녕", null, { made: 1 }], [open, has(step)], ["가계부", ["가계부에서 무엇을 하시려는 건가요?\n[새 가계부 만들기][초대코드로 참여][가계부전환]"]]]);
await room("C1 만들기 단계에서 다시 보낸 ‘가계부 만들기’", [["안녕", null, { made: 1 }], ["가계부 하나 더 만들기", has("어떤 용도로 쓸 가계부인가요?")], ["가계부 만들기", has("어떤 용도로 쓸 가계부인가요?")]]);
await room("C2 하나 더 만들기 → 취소 → 기록", [["가계부 만들기", null], ["가계부 하나 더 만들기", has("어떤 용도로 쓸 가계부인가요?")], ["취소", (reply, fx, label) => lacks(reply, label, "예시보기")], ["점심 12000원", [terms(MADE), LUNCH[0]], { saved: 1, made: 1 }], (fx) => ok(fx.db.transactions.at(-1).household_id === book(fx).id, "C2 기록은 이 방 가계부에 있다")]);
await room("C3 예시보기는 두 번 눌러도 같고 기록을 만들지 않는다", [["도움말 보기", null, { made: 1 }], ["예시보기", EXAMPLE, { nlu: "EXAMPLE_VIEW/ok", raw: true, db: 1 }], ["예시보기", EXAMPLE, { raw: true }], ["점심 12000원", LUNCH, { saved: 1 }]]);
await room("C3 참여 전인 분이 눌러도 들이지 않고, 참여와 약관 안내는 다음 말의 답이 한다", [["도움말 보기", null, { made: 1 }], ["예시보기", EXAMPLE, { by: "둘째", calls: 0 }], ["간식 3000원", (reply, fx, label) => ok(draw(reply)[0] === terms(`이 방의 공동 가계부에 참여했어요. 이제 2명이 함께 써요.\n이름은 ‘${M}내 이름 민지’ 처럼 정할 수 있어요.`) && draw(reply)[1].startsWith("01번 간식 · 3,000원"), label, draw(reply).join("|")), { by: "둘째", saved: 1, came: 1 }]]);
await room("C3 새 방의 첫 말이 예시보기", [["예시보기", EXAMPLE, { calls: 0 }], ["점심 12000원", [terms(MADE), LUNCH[0]], { saved: 1, made: 1 }]]);
await room("C4 열린 단계에서 새 단추", [["점심 12000원", null, { made: 1, saved: 1 }], ["예산설정", has("어떤 예산을 설정할까요?")], ["예시보기", EXAMPLE], ["전체메뉴", [terms(), HOME]], ["커피 4500원", (reply, fx, label) => ok(draw(reply)[0].startsWith("02번 커피"), label, reply.text), { saved: 1 }]]);
// 도움말은 열린 단계를 닫지 않는다 — 다음 한 줄이 그 단계의 답이 되므로 ‘바로 저장돼요’ 라는 첫 카드 대신 예전 도움말로 답하고, 단계를 닫으면 다시 첫 카드다.
for (const [open, step] of [["가계부 하나 더 만들기", "어떤 용도로 쓸 가계부인가요?"], ["초대코드참여", "초대코드를 입력해 주세요."], ["예산설정", "어떤 예산을 설정할까요?"]]) await room("C4 단계가 열린 빈 방의 도움말", [["도움말 보기", null, { made: 1 }], [open, has(step)], ["도움말 보기", [terms(), HELP], { db: 7 }],
  ...(open === "예산설정" ? [] : [["점심 12000원", has("아직 저장하지 않았어요.", "취소")]]), ["취소", null], ["도움말 보기", [terms(EMPTY), start()], { db: 7 }], ["점심 12000원", LUNCH, { saved: 1 }]]);
await room("C4 새 방에서 단계를 먼저 연 분의 도움말", [["가계부 하나 더 만들기", has("어떤 용도로 쓸 가계부인가요?")], ["도움말 보기", (reply, fx, label) => { lacks(reply, label, "예시보기", "바로 저장돼요"); ok(draw(reply)[0] === terms() && draw(reply)[1].startsWith("말해가계부 도움말"), `${label} 예전 도움말`, draw(reply).join("|")); }, { made: 1, db: 25 }], ["점심 12000원", has("아직 저장하지 않았어요.")], ["시작", [terms(EMPTY), start()]], ["점심 12000원", LUNCH, { saved: 1 }]]);
await room("C5 수정 창이 열린 채 [가계부 하나 더 만들기]", [["점심 12000원", null, { made: 1, saved: 1 }], ["수정 01번", has("무엇을 바꿀까요?")], ["가계부 하나 더 만들기", (reply, fx, label) => ok(fx.db.transactions[0] && fx.db.transactions.at(-1).memo === "점심", `${label} 기록의 내용은 그대로`, JSON.stringify(fx.db.transactions.at(-1)?.memo))]]);
await room("C6 전부 중복이면 [하나 더 기록] 을 달지 않는다", [["점심 12000원", null, { made: 1, saved: 1 }], ["점심 12000원", (reply, fx, label) => { ok(/저장하지 않았어요|이미/.test(reply.text), `${label} 중복 안내`, reply.text); lacks(reply, label, "하나 더 기록", "👥"); }]]);
await room("C7 읽지 못한 말이 섞인 첫 기록", [["점심 9000카드 커피 4500원", (reply, fx, label) => { ok(reply.text.includes("‘점심 9000카드’") && reply.text.includes("01번 커피 · 4,500원"), `${label} 읽지 못한 말을 알린다`, reply.text); lacks(reply, label, "커피 분류"); }, { made: 1, saved: 1 }]]);
await room("C8 예산을 한 줄로 정한 뒤 [기록하기]", [["예산 50만원", (reply, fx, label) => ok(labels(reply).at(-1) === "기록하기" && reply.text.includes("500,000원"), label, labels(reply).join()), { made: 1 }]]);
// 관제에 저장하는 이름(record_nlu_metric 으로 보내는 것)까지 본다 — 화면마다 몇 번 불렸는지 셀 수 있게(예전에는 다섯이 ‘알 수 없음’ 에 섞였다).
let stored = [];
const metrics = ({ method, url, init }) => { if (method !== "POST" || !url.pathname.endsWith("/rpc/record_nlu_metric")) return null; const row = JSON.parse(String(init?.body)); stored.push(`${row.p_intent}/${row.p_result}`); return new Response(null, { status: 204 }); };
await room("C9 설명서 화면마다 [기록하기] 와 관제 이름", [["리포트보기", "REPORT_GUIDE"], ["예산정하기", "BUDGET_SETUP"], ["함께쓰기", "TOGETHER_GUIDE"], ["웹관리하기", "WEB_GUIDE"], ["고치기", "EDIT_GUIDE"], ["매달 나가는 돈", "RECURRING_GUIDE"], ["정기지출", "RESERVE_GUIDE"] /* 자연어 판별이 이미 준 이름이 먼저다 */, ["기록방법", "INPUT_EXAMPLE"], ["예시보기", "EXAMPLE_VIEW"], ["전체메뉴", "HELP"], ["웹가계부", "WEB_LINK"]].map(([text, name], at) => [text, (reply, fx, label) => {
  const buttons = reply.data.template.outputs.at(-1).textCard.buttons;
  ok(buttons.at(text === "예시보기" ? 0 : -1).action === "mention" && buttons.filter((b) => b.action === "mention").length === 1, `${label} [기록하기] 하나`, labels(reply).join());
  eq(stored.splice(0), [`${name}/ok`], `${label} 관제에 저장한 이름`);
}, { made: at ? 0 : 1, hook: metrics }]), { env: { NLU_METRICS_ENABLED: "1" } });
// ‘웹 링크’ 라는 이름은 웹가계부를 부른 말에만 붙는다 — 같은 자리에서 답하는 다른 안내는 제 이름 그대로다.
await room("C9 웹 링크가 아닌 안내의 관제 이름", [["개인정보", null, { nlu: "DATA_POLICY/ok" }], ["키워드", null, { nlu: "KEYWORD_GUIDE/ok" }]]);
// 방의 몇째 기록인지는 이번 달 자료로 센다(저장소 호출을 늘리지 않으려고) — 방을 준비한 달이 지나면 첫 기록으로 보지 않고, 이번 달 기록이 하나도 남지 않았으면 그다음 기록이 다시 ‘첫 기록’ 이다.
// 아래 둘은 그 한계다(V187 추적표의 남음): 안내 줄이 한 번 더 나올 뿐 저장은 같다.
await room("C10 한계: 지난달 날짜로 시작한 방의 둘째 기록", [["11월 30일 점심 12000원", null, { saved: 1, made: 1 }], ["커피 4500원", [`01번 커피 · 4,500원 · 카페/간식 · 💸 지출 저장했어요\n${HINT("01")}\n${TOGETHER}\n${MORE}`], { saved: 1 }], ["빵 3000원", (reply, fx, label) => { ok(draw(reply)[0].startsWith("02번 빵") && draw(reply)[0].endsWith(PIN), label, reply.text); lacks(reply, label, "하나 더 기록"); }, { saved: 1 }]]);
await room("C10 다음 달의 첫 기록은 첫 기록 답이 아니다", [["도움말 보기", null, { made: 1 }], () => { globalThis.__AB_QA_FIXED_NOW_MS += 9 * 86400e3; }, ["점심 12000원", (reply, fx, label) => lacks(reply, label, "하나 더 기록", "👥"), { saved: 1 }]]);

// ── D. 새 방의 첫 말 쉰여섯 가지(마지막은 봇만 부른 것): 저장됐거나, [기록하기](입력창에 봇 부르기)가 있다. 저장되지 않은 말 가운데 예산을 고르는 물음만 뺀다 ──
const WORDS = ["도움말 보기", "도움말", "시작", "시작하기", "메뉴", "전체메뉴", "사용법", "어떻게 써", "뭐 할 수 있어", "안녕", "안녕하세요", "ㅎㅇ", "하이", "테스트", "test", "뭐야 이거", "이거 뭐야", "?", "누구세요", "가계부", "가계부 시작", "가계부 만들기", "가계부 등록", "우리집 가계부", "기록", "입력", "지출", "수입", "지출 입력", "기록방법", "기록하기", "리포트보기", "예산정하기", "함께쓰기", "웹관리하기", "고치기", "오늘기록", "이번달요약", "최근기록", "남은예산", "예산설정", "예산 50만원", "정산", "웹가계부", "이번달 얼마 썼어", "커피", "점심 먹었어", "회비", "여행", "모임통장", "12000", "만원", "커피 4500", "점심 12000원", "월급 250만원", ""];
ok(WORDS.length === 56 && new Set(WORDS).size === 56, "D 첫 말은 쉰여섯 가지", String(WORDS.length));
for (const word of WORDS) await room("D 첫 말", [[word, (reply, fx, label) => {
  const last = reply.data.template.outputs.at(-1), more = (last.textCard?.buttons || []).some((b) => b.action === "mention");
  ok(more === (word !== "예산설정"), `${label} 맨 아래 말풍선에 입력창을 여는 단추`, draw(reply).at(-1));
  ok(reply.nlu !== "error" && !/^UNKNOWN$/.test(word === "어떻게 써" ? "" : reply.intent), `${label} 관제 이름이 있다`, reply.intent);
}, { saved: ["12000", "만원", "커피 4500", "점심 12000원", "월급 250만원"].includes(word) ? 1 : 0, made: ["메뉴", "전체메뉴", "가계부 만들기"].includes(word) ? 0 : 1, db: 40 }]]);

// ── E. 읽기 실패·늦음·저장 실패·끄는 변수 ──
const empties = (work) => ({ url }) => url.pathname === "/rest/v1/transactions" && url.searchParams.get("select") === "id" && url.searchParams.get("limit") === "1" ? work() : null;
await room("E1 기록이 있는지 읽지 못하면 예전 답", [["도움말 보기", null, { made: 1 }], ["도움말 보기", (reply, fx, label) => { lacks(reply, label, "예시보기"); ok(draw(reply)[1].startsWith("말해가계부 도움말"), `${label} 지금 도움말`, draw(reply).join("|")); }, { hook: empties(() => failure(500)) }],
  ["도움말 보기", (reply, fx, label) => { lacks(reply, label, "예시보기"); ok(draw(reply)[1].startsWith("말해가계부 도움말"), `${label} 늦으면 지금 도움말`, draw(reply).join("|")); }, { hook: empties(async () => { await new Promise((done) => setTimeout(done, 900)); return null; }) }], ["도움말 보기", [terms(EMPTY), start()]]]);
const flows = (work) => ({ method, url }) => method === "GET" && url.pathname === "/rest/v1/accountbook_settings" && /kakao_flow/.test(url.search) ? work() : null;
for (const [how, hook] of [["읽지 못하면", flows(() => failure(500))], ["늦으면", flows(async () => { await new Promise((done) => setTimeout(done, 900)); return null; })]]) await room(`E1 열린 단계를 ${how} 예전 도움말`, [["도움말 보기", null, { made: 1 }], ["도움말 보기", (reply, fx, label) => { lacks(reply, label, "예시보기"); ok(draw(reply)[1].startsWith("말해가계부 도움말"), label, draw(reply).join("|")); }, { hook }], ["도움말 보기", [terms(EMPTY), start()]]]);
// 참여 저장이 실패한 요청은 같은 참여를 되풀이하지 않는다(답까지 23번·답 뒤까지 28번 — 앞 판은 22·27번, 되풀이하면 답까지 36번).
await room("E2 여섯 말의 참여가 실패하면", [["도움말 보기", null, { made: 1 }], ["가계부", (reply, fx, label) => { lacks(reply, label, "예시보기", "따로 만들지 않아도"); has("아직 이 방 가계부에 참여 전이에요.")(reply, fx, label); }, { by: "둘째", db: 23, calls: 28, hook: ({ method, url }) => method === "POST" && url.pathname === "/rest/v1/household_members" ? failure(500) : null }]]);
// 그 참여의 결과를 모르는 60초 동안은 한 줄을 보내도 저장되지 않는다 — ‘가계부 만들기’ 에 ‘바로 쓸 수 있어요’ 라고 하지 않고 앞 판처럼 답한다. 60초가 지나면 첫 카드이고, 그 예문을 보내면 들어오며 저장된다.
await room("E2 참여가 실패한 직후의 ‘가계부 만들기’", [["도움말 보기", null, { made: 1 }], ["가계부", has("아직 이 방 가계부에 참여 전이에요."), { by: "둘째", hook: ({ method, url }) => method === "POST" && url.pathname === "/rest/v1/household_members" ? failure(500) : null }],
  ["점심 12000원", has("공동 가계부 준비 결과를 아직 확정하지 못했어요"), { by: "둘째" }], ["가계부 만들기", (reply, fx, label) => { has("어떤 용도로 쓸 가계부인가요?")(reply, fx, label); lacks(reply, label, "예시보기", "따로 만들지 않아도"); }, { by: "둘째", db: 10 }], ["취소", null, { by: "둘째" }],
  (fx) => { // 표식의 열쇠는 앞 판과 글자까지 같다 — 두 판이 섞여 도는 동안에도 서로의 표식을 본다(방·사용자·가계부마다 하나)
    const sha = (text) => createHash("sha256").update(text).digest("hex"), marks = fx.db.accountbook_settings.map((row) => row.key).filter((key) => key.startsWith("kakao_group_member_attempt_v22943:"));
    eq(marks.map((key) => key.split(":").slice(2)), [[sha(userId(fx, SECOND)), sha(book(fx).id)]], "E2 참여 표식의 열쇠");
    globalThis.__AB_QA_FIXED_NOW_MS += 61e3;
  }, ["가계부 만들기", [create(EMPTY)], { by: "둘째", db: 8, calls: 8 }], ["점심 12000원", [terms(JOINED_BY_RECORD), `01번 점심 · 12,000원 · 외식 (카카오사용자 2) · 💸 지출 저장했어요\n${HINT("01")}\n${MORE}`], { by: "둘째", saved: 1, came: 1 }]]);
// 그 가계부에서 나간 분은 기록을 보내도 다시 들어오지 않는다 — ‘바로 쓸 수 있어요’ 라고 하지 않고 앞 판처럼 답한다.
const GONE = "이 가계부에서 나간 이력이 있어 이 방에서 기록을 보내도 자동으로 참여하지 않아요.", KIND = "어떤 용도로 쓸 가계부인가요?";
for (const [word, first, calls] of [["가계부", GONE, 19], ["우리집 가계부", GONE, 19], ["가계부 등록", GONE, 19], ["가계부 만들기", KIND, 9], ["가계부만들기", KIND, 9], ["새 가계부 만들기", KIND, 9]])
  await room(`E2 나간 분의 ‘${word}’`, [["도움말 보기", null, { made: 1 }], ["도움말 보기", null, { by: "둘째", came: 1 }], leave, [word, (reply, fx, label) => { ok(reply.text.startsWith(first), `${label} 앞 판의 답`, reply.text); lacks(reply, label, "예시보기", "따로 만들지 않아도"); }, { by: "둘째", db: calls, calls }]]);
// 저장에 실패한 답에는 앞 판부터 약관 안내가 없다(V187 추적표의 남음).
await room("E2 방은 준비됐는데 저장에 실패한 첫 기록 → 다시 보내기", [["점심 12000원", (reply, fx, label) => { lacks(reply, label, "하나 더 기록", "01번 점심"); ok(reply.text.length > 0, `${label} 안내`); }, { made: 1, silent: true, hook: ({ method, url }) => method === "POST" && url.pathname === "/rest/v1/transactions" ? failure(500) : null }],
  ["점심 12000원", (reply, fx, label) => ok(draw(reply).at(-1).startsWith("01번 점심 · 12,000원"), label, reply.text), { saved: 1 }]]);
for (const value of ["1", " TRUE ", "on", "Yes"]) await room(`E3 KAKAO_FIRST_CARD_DISABLED=${value}`, [["도움말 보기", (reply, fx, label) => { lacks(reply, label, "예시보기"); ok(draw(reply)[0].endsWith(LAW) && draw(reply)[1].startsWith("말해가계부 도움말"), `${label} 예전 도움말, 약관은 위`, draw(reply).join("|")); }, { made: 1 }], ["점심 12000원", LUNCH, { saved: 1 }]], { env: { KAKAO_FIRST_CARD_DISABLED: value } });
await room("E3 끄면 인사·모르는 말·가계부 만들기도 예전 글", [["안녕", (reply, fx, label) => { lacks(reply, label, "예시보기", "한 줄로 보내 보세요"); ok(labels(reply).at(-1) === "기록하기", `${label} [기록하기] 는 그대로`, labels(reply).join()); }, { made: 1 }], ["회비", [NO_MATCH]], ["커피", [NO_AMOUNT("커피")]], ["가계부 만들기", has("어떤 용도로 쓸 가계부인가요?")]], { env: { KAKAO_FIRST_CARD_DISABLED: "1" } });
// 끄면 첫 카드 때문에 더한 읽기(열린 단계·기록이 있는지)도 하지 않는다 — 저장소 호출 수가 앞 판과 같다.
await room("E3 끄면 저장소 호출 수도 앞 판 그대로", [["도움말 보기", null, { made: 1, db: 24, calls: 31 }], ["도움말 보기", null, { db: 5, calls: 5 }], ["도움말 보기", null, { by: "둘째", came: 1, db: 21, calls: 27 }], ["시작", null, { db: 6, calls: 6 }], ["가계부", null, { db: 6, calls: 6 }], ["안녕", null, { db: 7, calls: 7 }], ["점심 12000원", null, { saved: 1, db: 11 + READS, calls: 13 + READS }], ["도움말 보기", null, { db: 5, calls: 5 }]], { env: { KAKAO_FIRST_CARD_DISABLED: "1" } });
await room("E3 다른 값이면 켜져 있다", [["도움말 보기", [terms(MADE), start()], { made: 1 }]], { env: { KAKAO_FIRST_CARD_DISABLED: "0" } });

// ── G. 1:1 채팅은 앞 판 그대로다 ──
const SOLO = "‘커피 4500원’처럼 첫 기록을 보내면 바로 시작돼요.";
await room("G 1:1", [["도움말", (reply, fx, label) => { ok(reply.text.startsWith("말해가계부 도움말\n첫 기록을 보내면"), label, reply.text); lacks(reply, label, "예시보기", '"mention"'); }], ["안녕", has(SOLO)], ["커피", has(SOLO)], ["가계부 만들기", has("어떤 용도로 쓸 가계부인가요?")], ["취소", null],
  ["점심 12000원", (reply, fx, label) => { eq(draw(reply), [`웹 로그인 없이 내 개인 가계부를 준비했어요.\n이름·예산은 나중에 웹에서 설정할 수 있어요.\n\n01번 점심 · 12,000원 · 외식 · 💸 지출 저장했어요\n👉 수정 01번 · 삭제 01번\n${PIN}`, LAW], label); lacks(reply, label, "하나 더 기록", '"mention"', "👥"); }, { saved: 1, made: 1, db: 44 }],
  ["커피", (reply, fx, label) => { ok(reply.text.startsWith("‘커피’ 뒤에 금액을 붙여 한 줄로 보내면 저장돼요.\n예) 커피 12000원"), label, reply.text); lacks(reply, label, '"mention"'); }],
  ["지출로 기록", ["이 단추만으로는 어떤 기록인지 알 수 없어요.\n앞에 ‘지출’ 이나 ‘수입’ 을 붙여 한 문장으로 다시 보내 주세요.\n예) 수입 지원금 30만원", "빠른 답 [기록방법][도움말 보기]"]],
  ["예시보기", (reply, fx, label) => { eq(labels(reply), ["기록방법", "전체메뉴"], `${label} 1:1 단추`); ok(reply.text.startsWith("이렇게 쌓여요 (예시)\n‘점심 12000원’ 을 보내면"), label, reply.text); lacks(reply, label, '"mention"', "@말해가계부"); }, { nlu: "EXAMPLE_VIEW/ok", calls: 0 }]], { group: false });
// 1:1 에는 첫 카드가 없다 — 기록을 모두 지운 가계부에서도 앞 판의 답 그대로이고(저장소를 더 읽지 않는다), 단톡방에만 있는 단추(예시보기·입력창에 봇 부르기)도 없다.
await room("G 1:1 기록이 없는 가계부", [["점심 12000원", null, { made: 1, saved: 1 }], ["오늘기록", null], ["삭제 01번", null, { saved: -1 }],
  ...[["도움말", "말해가계부 도움말\n하고 싶은 것을 눌러 보세요.", 4], ["시작", "말해가계부 도움말\n지금 가계부: 내 개인 가계부\n", 5], ["가계부", "가계부에서 무엇을 하시려는 건가요?", 5], ["가계부 만들기", "어떤 용도로 쓸 가계부인가요?", 6], ["취소", "진행 중인 설정을 취소했어요.", 7], ["안녕", "안녕하세요 😊 무엇을 도와드릴까요?", 6], ["회비", "무슨 뜻인지 이해하지 못했어요.", 6], ["가계부 등록", "가계부를 새로 만들거나, 초대코드로 참여하거나", 6]]
    .map(([word, first, calls]) => [word, (reply, fx, label) => { ok(reply.text.startsWith(first), `${label} 앞 판의 답`, reply.text); lacks(reply, label, "예시보기", '"mention"', "따로 만들지 않아도", "한 줄로 보내 보세요"); }, { calls }])], { group: false });

finish();
