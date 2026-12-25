// V22.9.187 첫 10분: 아직 기록이 없는 단톡방이 처음 받는 답을 메뉴 대신 ‘한 줄 보내 보세요’ 로 바꾼 것을 지킨다. 오프라인(픽스처 + app.fetch), 방마다 새 자료로 시작한다.
// A 새 방의 첫 카드와 첫 기록 답(글자·단추까지) / B 방 상태마다 무엇이 나가나 / C 이어지는 말 / D 첫 말 쉰여섯 가지 / E 읽기 실패·늦은 답·저장 실패·끄는 변수 / F 카카오 규칙과 저장소 호출 수 / G 1:1 은 그대로.
import { app, BASE, failure, fixture, intercept, withClock } from "./lib-audit-v22934.mjs";
import { followTestClock, resetIsolate, say, suite } from "./lib-save-guard-v229181.mjs";
import { openSkill, quietly } from "./lib-talk-table-v229186.mjs";
import { kakaoGroupFirstKeys } from "../src/modules/kakao/group-links-first-record.js";
followTestClock();

const DAY = "2026-12-24", ROOM = "v181-guard-room", FIRST = "v187-first", SECOND = "v187-second";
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
  if (law.length > 1 || (law.length && outputs.length > 1 && JSON.stringify(outputs.at(-1)) === law[0])) problems.push("약관이 두 번이거나 맨 끝");
  check(() => assert(!problems.length, problems.join(" · ")), `F ${name}: 카카오 규칙에 맞고 약관은 한 번·맨 앞이다`);
}

// 방 하나: 새 자료에서 말을 차례로 보낸다. 걸음 = [말, 바라는 답(말풍선 글 목록 또는 함수), { by, nlu, saved, made, db, hook, env }]. by 가 둘째면 다른 사람이다. 함수 걸음은 자료를 고친다.
async function room(name, steps, { env = {}, group = true } = {}) {
  await withClock(DAY, () => fixture((fx) => quietly(async () => {
    resetIsolate();
    openSkill(fx); Object.assign(fx.env, env);
    try {
      for (const step of steps) {
        if (typeof step === "function") { await step(fx); continue; }
        const [text, want, more = {}] = step;
        if (more.env) Object.assign(fx.env, more.env);
        const before = { rows: fx.db.transactions.length, books: fx.db.households.length };
        const reply = await say(fx, text, { room: group, user: more.by === "둘째" ? SECOND : more.by === "셋째" ? "v187-third" : FIRST, hook: more.hook || null, raw: !!more.raw });
        const label = `${name}: ‘${text}’`;
        if (typeof want === "function") want(reply, fx, label); else if (want) eq(draw(reply), want, label);
        eq([fx.db.transactions.length - before.rows, fx.db.households.length - before.books], [more.saved || 0, more.made || 0], `${label} 뒤 늘어난 기록·가계부`);
        if (more.nlu) eq(`${reply.intent}/${reply.nlu}`, more.nlu, `${label} 관제 이름`);
        if (more.db) ok(reply.before <= more.db, `${label} 답 전 저장소 호출 ${more.db}번 안`, `${reply.before}번`);
        if (group) shaped(reply, label);
      }
    } finally { resetIsolate(); }
  })));
}
const book = (fx) => fx.db.households.at(-1);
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
  ["도움말 보기", [terms(), HELP], { nlu: "HELP/ok", db: 7 }],
  ["전체메뉴", [terms(), HOME], { nlu: "HELP/ok", db: 6 }],
]);
await room("A2 바로 첫 기록", [["점심 12000원", [terms(MADE), LUNCH[0]], { saved: 1, made: 1, db: 40 }], ["커피 4500원", (reply, fx, label) => ok(draw(reply)[0].endsWith(PIN), `${label} 끝에 고정 안내 한 번`, reply.text), { saved: 1 }]]);
await room("A3 도움말 뒤 첫 수입", [["도움말 보기", null, { made: 1 }], ["월급 250만원", [`01번 월급 · 수입 2,500,000원 · 급여 · 💰 수입 저장했어요\n${HINT("01")}\n${TOGETHER}\n${MORE}`], { saved: 1 }]]);
await room("A4 분류를 못 고른 첫 기록에는 분류 단추가 앞에", [["모모 9000원", [terms(MADE), `01번 모모 · 9,000원 · 기타지출 · 💸 지출 저장했어요\n${HINT("01")}\n${TOGETHER}\n[01번 모모 분류]${MORE}`], { saved: 1, made: 1 }]]);
await room("A5 숫자만 보낸 첫 기록", [["12000", [terms(MADE), `01번 기타지출 · 12,000원 · 💸 지출 저장했어요\n${HINT("01")}\n${TOGETHER}\n${MORE}`], { saved: 1, made: 1 }]]);
await room("A6 여러 건으로 시작", [["점심 12000원, 커피 4500원", (reply, fx, label) => { eq(draw(reply)[0], terms(MADE), `${label} 첫 말풍선`); eq(draw(reply)[1], `✅ 새로 저장 2건 · 합계 16,500원\n• 점심 · 12,000원\n• 커피 · 4,500원\n번호는 ‘${M}오늘 기록 보기’에서 확인해 주세요.\n${MORE}`, `${label} 두 건 답 끝에 [하나 더 기록]`); }, { saved: 2, made: 1 }]]);
await room("A7 인사·누구세요·모르는 말·고마워", [["안녕", [terms(MADE), start("안녕하세요 😊")], { made: 1, nlu: "GREETING/ok", db: 26 }], ["안녕", (reply, fx, label) => { ok(labels(reply).at(-1) === "기록하기", `${label} 예전 글에 [기록하기]`, labels(reply).join()); lacks(reply, label, "예시보기"); }]]);
await room("A7", [["누구세요?", [terms(MADE), start("말해가계부예요. 쓴 돈을 한 줄로 보내면 이 방 가계부에 저장해요.")], { made: 1, nlu: "NO_MATCH/fallback" }], ["ㅋㅋㅋ", (reply, fx, label) => ok(labels(reply).at(-1) === "기록하기" && !labels(reply).includes("예시보기"), `${label} 있는 방은 예전 글에 [기록하기]`, labels(reply).join())]]);
await room("A7", [["회비", [terms(MADE), start("무슨 뜻인지 이해하지 못했어요.")], { made: 1, nlu: "NO_MATCH/fallback" }], ["회비", [NO_MATCH]]]);
await room("A7", [["고마워", [terms(MADE), start("저도 고마워요 😊")], { made: 1 }]]);
await room("A8 금액 없는 말", [["커피", [terms(MADE), NO_AMOUNT("커피")], { made: 1, nlu: "NO_AMOUNT/fallback", db: 26 }], ["커피 4500원", (reply, fx, label) => ok(draw(reply)[0].startsWith("01번 커피 · 4,500원 · 카페/간식") && draw(reply)[0].endsWith(MORE), label, reply.text), { saved: 1 }], ["커피", [NO_AMOUNT("커피")]]]);
await room("A8 ‘지출’·‘점심 먹었어’ 는 산 것의 이름이 아니다", [["점심 먹었어", (reply, fx, label) => { has("내용과 금액을 한 문장으로")(reply, fx, label); ok(labels(reply).at(-1) === "기록하기", `${label} [기록하기]`, labels(reply).join()); }, { made: 1 }], ["지출", has("내용과 금액을 한 문장으로")]]);
await room("A9 시작", [["시작", [terms(MADE), start()], { made: 1, nlu: "START/ok", db: 25 }], ["시작", [terms(EMPTY), start()], { nlu: "START/ok", db: 7 }]]);

// ── B. 방 상태 ──
// 이용약관 3절: 가계부 만들기처럼 어느 가계부를 쓸지 정하는 말로는 방 가계부를 준비하지도 구성원으로 들이지도 않는다 — 그 셋은 카드만 답하고, 나머지 셋은 예전처럼 방 가계부를 준비한다.
const OLD_AGAIN = (word) => [word, (reply, fx, label) => { lacks(reply, label, "예시보기", "따로 만들지 않아도"); ok(reply.text.length > 0, `${label} 기록이 있으면 예전 답`); }];
for (const word of ["가계부", "우리집 가계부", "가계부 등록"]) await room("B1 빈 방의 가계부 말", [[word, [terms(MADE), create()], { made: 1, db: 26, nlu: "CREATE_HOUSEHOLD/ok" }], [word, [create(EMPTY)]], ["점심 12000원", LUNCH, { saved: 1 }], OLD_AGAIN(word)]);
for (const word of ["가계부 만들기", "가계부만들기", "새 가계부 만들기"]) await room("B1 만드는 명령은 가계부를 준비하지 않는다", [[word, [create()], { db: 10, nlu: "HOUSEHOLD_CREATE/ok" }], [word, [create()]],
  ["점심 12000원", [terms(MADE), LUNCH[0]], { saved: 1, made: 1, db: 40 }], OLD_AGAIN(word)]);
await room("B1 구성원이 된 뒤의 만드는 명령", [["도움말 보기", null, { made: 1 }], ["가계부 만들기", [create(EMPTY)], { db: 9 }],
  ["가계부 만들기", (reply, fx, label) => { eq(draw(reply), [create(EMPTY)], label); ok(!userId(fx, SECOND) || !fx.db.household_members.some((row) => row.user_id === userId(fx, SECOND)), `${label} 구성원으로 들이지 않는다`); }, { by: "둘째" }],
  ["커피 4500원", (reply, fx, label) => { ok(draw(reply)[0].startsWith("이 방의 공동 가계부에 참여했어요. 이제 2명이 함께 써요."), `${label} 참여는 첫 기록이 한다`, reply.text); ok(fx.db.household_members.some((row) => row.user_id === userId(fx, SECOND) && row.role === "member"), `${label} 구성원이 됐다`); }, { by: "둘째", saved: 1 }]]);
await room("B2 여섯 말이 아니면 예전 길", [["여행 가계부 만들어줘", (reply, fx, label) => lacks(reply, label, "예시보기", "따로 만들지 않아도"), { made: 0 }]]);
await room("B3 준비됐지만 기록이 없는 방", [["도움말 보기", null, { made: 1 }], ["도움말 보기", [terms(EMPTY), start()], { db: 7 }], ["전체메뉴", [terms(), HOME]], ["점심 12000원", null, { saved: 1 }], ["오늘기록", null], ["삭제 01번", null, { saved: -1 }], ["도움말 보기", [terms(EMPTY), start()]]]);
await room("B4 둘째 분", [["도움말 보기", null, { made: 1 }], ["도움말 보기", [terms("이 방 가계부 ‘이 방의 공동 가계부’에 참여했어요."), start()], { by: "둘째" }], ["간식 3000원", (reply, fx, label) => ok(draw(reply)[0].startsWith("01번 간식 · 3,000원 · 카페/간식") && draw(reply)[0].includes(TOGETHER) && draw(reply)[0].endsWith(MORE), label, reply.text), { by: "둘째", saved: 1 }]]);
await room("B4 기록으로 막 참여한 둘째 분", [["점심 12000원", null, { made: 1, saved: 1 }], ["간식 3000원", [terms(`이 방의 공동 가계부에 참여했어요. 이제 2명이 함께 써요.\n이름은 ‘${M}내 이름 민지’ 처럼 정할 수 있어요.`), `02번 간식 · 3,000원 · 카페/간식 (카카오사용자 2) · 💸 지출 저장했어요\n${HINT("02")}\n${MORE}`], { by: "둘째", saved: 1 }], ["물 1000원", (reply, fx, label) => { ok(!draw(reply)[0].includes("참여했어요") && draw(reply).length === 1, `${label} 참여 안내는 한 번`, reply.text); lacks(reply, label, "하나 더 기록"); }, { by: "둘째", saved: 1 }]]);
await room("B4 숫자만 보내 막 참여한 둘째 분", [["점심 12000원", null, { made: 1, saved: 1 }], ["5000", (reply, fx, label) => ok(draw(reply).length === 2 && draw(reply)[1].startsWith("02번 기타지출 · 5,000원 (카카오사용자 2)") && draw(reply)[1].endsWith(MORE) && !draw(reply)[1].includes("👥"), label, draw(reply).join("|")), { by: "둘째", saved: 1 }]]);
for (const [role, word] of [["viewer", "조회"], ["blocked", "제한"]]) await room(`B5 ${role}`, [["도움말 보기", null, { made: 1 }], join(role),
  ...["도움말 보기", "시작", "안녕", "회비"].map((text) => [text, (reply, fx, label) => lacks(reply, label, "예시보기", "한 줄로 보내 보세요", "따로 만들지 않아도"), { by: "둘째" }]),
  ["점심 12000원", (reply, fx, label) => { lacks(reply, label, "하나 더 기록"); ok(reply.text.includes(word) || /권한|이용/.test(reply.text), `${label} 저장하지 않고 권한을 말한다`, reply.text); }, { by: "둘째" }],
  ["가계부 만들기", (reply, fx, label) => lacks(reply, label, "예시보기", "한 줄로 보내 보세요", "따로 만들지 않아도"), { by: "둘째" }]]);
await room("B5 승인 대기는 부르면 구성원이 된다", [["도움말 보기", null, { made: 1 }], join("pending"), ["도움말 보기", (reply, fx, label) => { ok(draw(reply)[1] === start(), `${label} 첫 카드`, reply.text); ok(fx.db.household_members.find((row) => row.user_id === userId(fx, SECOND)).role === "member", `${label} 구성원이 됐다`); }, { by: "둘째" }]]);
await room("B6 연결을 해제한 방", [async (fx) => { const keys = await kakaoGroupFirstKeys(ROOM); fx.db.accountbook_settings.push({ id: "v187-retired", key: keys.retired, value: JSON.stringify({ version: 1, group_hash: keys.hash }), created_at: `${DAY}T00:00:00.000Z` }); },
  ...["도움말 보기", "시작", "가계부 만들기", "가계부", "안녕", "점심 12000원"].map((text) => [text, (reply, fx, label) => lacks(reply, label, "예시보기", "한 줄로 보내 보세요", "따로 만들지 않아도", "하나 더 기록")])]);
await room("B7 기록만 할 수 있는 분", [["도움말 보기", null, { made: 1 }], ["구성원 권한 기록만", has("기록만")], ["모모 9000원", (reply, fx, label) => { ok(draw(reply).length === 2 && draw(reply)[0].includes("‘기록만’") || reply.text.includes("기록만"), `${label} 권한 줄`, reply.text); lacks(reply, label, "모모 분류", "👥", "수정 01번"); ok(labels(reply).includes("하나 더 기록"), `${label} [하나 더 기록]`, labels(reply).join()); }, { by: "둘째", saved: 1 }]]);

// ── C. 이어지는 말 ──
await room("C1 가계부 만들기 뒤 기록은 흐름에 걸리지 않는다", [["가계부 만들기", null], ["모모 9000원", (reply, fx, label) => ok(labels(reply).join() === "이용약관,개인정보처리방침,01번 모모 분류,하나 더 기록", label, labels(reply).join()), { saved: 1, made: 1 }]]);
await room("C1 가계부 뒤 기록", [["가계부", null, { made: 1 }], ["모모 9000원", (reply, fx, label) => ok(labels(reply).join() === "01번 모모 분류,하나 더 기록", label, labels(reply).join()), { saved: 1 }]]);
await room("C2 하나 더 만들기 → 취소 → 기록", [["가계부 만들기", null], ["가계부 하나 더 만들기", has("어떤 용도로 쓸 가계부인가요?")], ["취소", (reply, fx, label) => lacks(reply, label, "예시보기")], ["점심 12000원", [terms(MADE), LUNCH[0]], { saved: 1, made: 1 }], (fx) => ok(fx.db.transactions.at(-1).household_id === book(fx).id, "C2 기록은 이 방 가계부에 있다")]);
await room("C3 예시보기는 두 번 눌러도 같고 기록을 만들지 않는다", [["도움말 보기", null, { made: 1 }], ["예시보기", EXAMPLE, { nlu: "EXAMPLE_VIEW/ok", raw: true, db: 1 }], ["예시보기", EXAMPLE, { raw: true }], ["점심 12000원", LUNCH, { saved: 1 }]]);
await room("C4 열린 단계에서 새 단추", [["점심 12000원", null, { made: 1, saved: 1 }], ["예산설정", has("어떤 예산을 설정할까요?")], ["예시보기", EXAMPLE], ["전체메뉴", [terms(), HOME]], ["커피 4500원", (reply, fx, label) => ok(draw(reply)[0].startsWith("02번 커피"), label, reply.text), { saved: 1 }]]);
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
await room("E2 방은 준비됐는데 저장에 실패한 첫 기록 → 다시 보내기", [["점심 12000원", (reply, fx, label) => { lacks(reply, label, "하나 더 기록", "01번 점심"); ok(reply.text.length > 0, `${label} 안내`); }, { made: 1, hook: ({ method, url }) => method === "POST" && url.pathname === "/rest/v1/transactions" ? failure(500) : null }],
  ["점심 12000원", (reply, fx, label) => ok(draw(reply).at(-1).startsWith("01번 점심 · 12,000원"), label, reply.text), { saved: 1 }]]);
for (const value of ["1", " TRUE ", "on", "Yes"]) await room(`E3 KAKAO_FIRST_CARD_DISABLED=${value}`, [["도움말 보기", (reply, fx, label) => { lacks(reply, label, "예시보기"); ok(draw(reply)[0].endsWith(LAW) && draw(reply)[1].startsWith("말해가계부 도움말"), `${label} 예전 도움말, 약관은 위`, draw(reply).join("|")); }, { made: 1 }], ["점심 12000원", LUNCH, { saved: 1 }]], { env: { KAKAO_FIRST_CARD_DISABLED: value } });
await room("E3 끄면 인사·모르는 말·가계부 만들기도 예전 글", [["안녕", (reply, fx, label) => { lacks(reply, label, "예시보기", "한 줄로 보내 보세요"); ok(labels(reply).at(-1) === "기록하기", `${label} [기록하기] 는 그대로`, labels(reply).join()); }, { made: 1 }], ["회비", [NO_MATCH]], ["커피", [NO_AMOUNT("커피")]], ["가계부 만들기", has("어떤 용도로 쓸 가계부인가요?")]], { env: { KAKAO_FIRST_CARD_DISABLED: "1" } });
await room("E3 다른 값이면 켜져 있다", [["도움말 보기", [terms(MADE), start()], { made: 1 }]], { env: { KAKAO_FIRST_CARD_DISABLED: "0" } });

// ── G. 1:1 채팅은 앞 판 그대로다 ──
const SOLO = "‘커피 4500원’처럼 첫 기록을 보내면 바로 시작돼요.";
await room("G 1:1", [["도움말", (reply, fx, label) => { ok(reply.text.startsWith("말해가계부 도움말\n첫 기록을 보내면"), label, reply.text); lacks(reply, label, "예시보기", '"mention"'); }], ["안녕", has(SOLO)], ["커피", has(SOLO)], ["가계부 만들기", has("어떤 용도로 쓸 가계부인가요?")], ["취소", null],
  ["점심 12000원", (reply, fx, label) => { eq(draw(reply), [`웹 로그인 없이 내 개인 가계부를 준비했어요.\n이름·예산은 나중에 웹에서 설정할 수 있어요.\n\n01번 점심 · 12,000원 · 외식 · 💸 지출 저장했어요\n👉 수정 01번 · 삭제 01번\n${PIN}`, LAW], label); lacks(reply, label, "하나 더 기록", '"mention"', "👥"); }, { saved: 1, made: 1, db: 45 }],
  ["커피", (reply, fx, label) => { ok(reply.text.startsWith("‘커피’ 뒤에 금액을 붙여 한 줄로 보내면 저장돼요.\n예) 커피 12000원"), label, reply.text); lacks(reply, label, '"mention"'); }]], { group: false });

finish();
