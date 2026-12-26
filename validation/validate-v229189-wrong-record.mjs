// V22.9.189 ‘딴 기록 지우기·명세서 가져오기’: 마지막으로 보인 번호의 기록과 지금 그 번호의 기록이 다르면 지우거나 고치지 않고 묻는다(shown-number-v229189.js),
// 카드 명세서의 할인·적립·세금 금액 열과 외화 금액 열을 낸 돈으로 읽지 않고 취소 칸이 취소인 줄은 골라 두지 않는다(statement-columns-v229189.js).
// 장면 표의 꼴은 lib-talk-table-v229186.mjs 머리말. 오프라인(픽스처 + app.fetch)이고 예문·가맹점은 지어낸 것이다.
import { parseFlexibleImportRecords } from "../src/index.js";
import { importCanceledCellV229189, importNotPaidHeaderV229189 } from "../src/modules/import/statement-columns-v229189.js";
import { kakaoShownMismatchV229189, rememberKakaoShownListV229189, rememberKakaoShownNumberV229189 } from "../src/modules/kakao/shown-number-v229189.js";
import { failure, withClock } from "./lib-audit-v22934.mjs";
import { followTestClock, resetIsolate, run, suite, WAYS } from "./lib-save-guard-v229181.mjs";
import { bareReply, openSkill, quietly, runScenes, sceneList } from "./lib-talk-table-v229186.mjs";
followTestClock();

const { check, assert, show, finish } = suite("V22.9.189 딴 기록 지우기·명세서 가져오기 검사 통과");
const eq = (got, want, name) => check(() => assert(JSON.stringify(got) === JSON.stringify(want), `${show(got)} (바람 ${show(want)})`), name);

// ── 1. 카카오톡 장면 ──
await runScenes({ check, assert }, sceneList(String.raw`
■ 어제 목록을 본 뒤 번호로 지우기 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
삭제 01번 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요. ‖ clarify
{단추 1 = 01번 910원 삭제} ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 어제 목록을 본 뒤 어제 기록 고르기 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
삭제 01번 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요. ‖ clarify
12월 23일 01번 5000원 삭제 ⇒ －12-23 저녁 5000 외식 ‖ 🗑️ 12월 23일 01번 기록을 삭제했어요. ‖ ok
■ 어제 목록을 본 뒤 번호로 고치기 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
수정 01번 금액 7000 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 고치지 않았어요. ‖ clarify
12월 23일 지금 수정 01번 금액 7000 ⇒ ～12-23 저녁 5000 외식 → 12-23 저녁 7000 외식 ‖ ✅ 01번 금액을 7,000원으로 변경했어요. ‖ ok
■ 어제 기록을 저장한 뒤 | 커피 4500; 12월 23일 저녁 5000
12월 23일 간식 3000원 ⇒ ＋12-23 간식 3000 카페/간식 ‖ 12월 23일 02번 간식 · 3,000원 · 카페/간식 · 💸 지출 저장했어요 ‖ ok
삭제 02번 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 02번인지 몰라 아직 지우지 않았어요. ‖ clarify
■ 날짜를 적은 말은 묻지 않음 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
오늘 삭제 01번 ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
12월 23일 삭제 01번 ⇒ －12-23 저녁 5000 외식 ‖ 🗑️ 12월 23일 01번 기록을 삭제했어요. ‖ ok
■ 어제에 없는 번호는 오늘 번호 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
삭제 02번 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
■ 어제 목록 뒤 오늘 목록 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
삭제 01번 ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 어제 목록 뒤 새 기록 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
빵 3000원 ⇒ ＋빵 3000 카페/간식 ‖ 03번 빵 · 3,000원 · 카페/간식 · 💸 지출 저장했어요 ‖ ok
삭제 01번 ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 어제 목록을 본 지 11분 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
(11분 뒤)
삭제 01번 ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 날짜를 옮긴 뒤 옛 번호 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
삭제 02번 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요. ‖ clarify
{단추 2 = 01번 4500원 삭제} ⇒ －커피 4500 카페/간식 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 날짜를 옮긴 바로 그 번호 | 커피 4500; 택시 9000
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
삭제 01번 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요. ‖ clarify
(30초 뒤)
삭제 01번 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 날짜를 옮긴 뒤 옛 번호로 고치기 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
수정 02번 금액 6000 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 고치지 않았어요. ‖ clarify
지금 수정 01번 금액 6000 ⇒ ～커피 4500 카페/간식 → 커피 6000 카페/간식 ‖ ✅ 01번 금액을 6,000원으로 변경했어요. ‖ ok
■ 날짜를 옮긴 뒤 값 없는 번호 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
수정 02번 ⇒ - ‖ 02번 택시 · 9,000원 ‖ ok
■ 날짜를 옮긴 뒤 번호와 금액 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
02번 9000원 삭제 ⇒ －택시 9000 택시 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
02번 9000원 삭제 ⇒ - ‖ 12월 24일 02번 기록을 찾지 못했어요. 이 날 기록은 01번까지예요. ‖ ok
■ 다른 분이 지운 뒤 | 커피 4500; 택시 9000
1:1┃B:삭제 01번 ⇒ - ‖ 친구와 함께 말 한마디로 기록하는 말해가계부입니다. ‖ clarify
방┃B:삭제 01번 ⇒ －생수 910 장보기 ‖ 이 방 가계부 ‘이 방의 공동 가계부’에 참여했어요. ‖ ok
1:1┃삭제 01번 ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
방┃삭제 01번 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요. ‖ clarify
(30초 뒤)
삭제 01번 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 다른 분이 지운 뒤 고치기 | 커피 4500; 택시 9000
1:1┃B:삭제 01번 ⇒ - ‖ 친구와 함께 말 한마디로 기록하는 말해가계부입니다. ‖ clarify
방┃B:삭제 01번 ⇒ －생수 910 장보기 ‖ 이 방 가계부 ‘이 방의 공동 가계부’에 참여했어요. ‖ ok
1:1┃수정 02번 금액 6000 ⇒ ～커피 4500 카페/간식 → 커피 6000 카페/간식 ‖ ✅ 02번 금액을 6,000원으로 변경했어요. ‖ ok
방┃수정 02번 금액 6000 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 고치지 않았어요. ‖ clarify
■ 다른 분이 지운 뒤 목록을 봄 | 커피 4500; 택시 9000
1:1┃B:삭제 01번 ⇒ - ‖ 친구와 함께 말 한마디로 기록하는 말해가계부입니다. ‖ clarify
방┃B:삭제 01번 ⇒ －생수 910 장보기 ‖ 이 방 가계부 ‘이 방의 공동 가계부’에 참여했어요. ‖ ok
1:1┃B:오늘기록 ⇒ - ‖ 친구와 함께 말 한마디로 기록하는 말해가계부입니다. ‖ clarify
방┃B:오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
1:1┃삭제 01번 ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
방┃삭제 01번 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 다른 분이 어제 목록을 봄 | 커피 4500; 12월 23일 저녁 5000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
1:1┃B:어제기록 ⇒ - ‖ 친구와 함께 말 한마디로 기록하는 말해가계부입니다. ‖ clarify
방┃B:어제기록 ⇒ - ‖ 이 방 가계부 ‘이 방의 공동 가계부’에 참여했어요. ‖ ok
삭제 01번 ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 방금은 번호가 아님 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
방금 삭제 ⇒ －12-23 저녁 5000 외식 ‖ 🗑️ 12월 23일 01번 기록을 삭제했어요. ‖ ok
■ 날짜를 옮긴 뒤 금액이 같은 기록 | 커피 4500; 빵 4500
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
02번 4500원 삭제 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요. ‖ clarify
01번 4500원 삭제 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 되살린 기록의 번호 | 커피 4500; 택시 9000
삭제 02번 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
복구 ⇒ ＋커피 4500 카페/간식 ‖ ↩️ 기록을 복구했어요. ‖ ok
삭제 02번 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
■ 지운 뒤 새로 적은 기록 | 커피 4500
삭제 02번 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
빵 3000원 ⇒ ＋빵 3000 카페/간식 ‖ 02번 빵 · 3,000원 · 카페/간식 · 💸 지출 저장했어요 ‖ ok
삭제 02번 ⇒ －빵 3000 카페/간식 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
`));

// ── 2. 묻는 답의 글 전체와 DB 호출 ──
const DAY = "2026-12-24", SEEDS = ["커피 4500원", "택시 9000원", "12월 23일 저녁 5000원", "오늘기록"];
const spread = (fx) => { const at = Date.now(); fx.db.transactions.filter((row) => row.transaction_date >= "2026-12-23").forEach((row, index) => { row.created_at = row.updated_at = new Date(at - 3600e3 + index * 60e3).toISOString(); }); };
const talk = (steps, options = {}) => quietly(() => run([...SEEDS, spread, ...steps], { clock: DAY, prepare: openSkill, ...options }));
const drop = (memo) => (fx) => { fx.db.transactions.splice(fx.db.transactions.findIndex((row) => row.memo === memo && row.transaction_date === DAY), 1); };
for (const [way, room] of WAYS) {
  const text = async (steps, options) => bareReply((await talk(steps, { room, ...options })).text);
  eq(await text(["어제기록", "삭제 01번"]), "앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요.\n오늘 01번: 생수 · 910원\n12월 23일 01번: 저녁 · 5,000원\n맞는 기록의 지금 번호와 금액으로 ‘12월 23일 01번 5000원 삭제’처럼 보내 주세요.", `${way} 다른 날 번호 물음`);
  eq(await text(["오늘기록", "수정 01번 날짜 어제", "삭제 02번"]), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.\n지금 02번: 택시 · 9,000원\n앞서 본 02번: 커피 · 4,500원 (지금 01번)\n맞는 기록의 지금 번호와 금액으로 ‘01번 4500원 삭제’처럼 보내 주세요.", `${way} 당겨진 번호 물음`);
  eq(await text([drop("생수"), "삭제 01번"]), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.\n지금 01번: 커피 · 4,500원\n앞서 본 01번 기록은 지금 오늘 목록에 없어요.\n맞는 기록의 지금 번호와 금액으로 ‘01번 4500원 삭제’처럼 보내 주세요.", `${way} 없어진 기록 물음(웹에서 지운 것도 같다)`);
  eq(await text([drop("생수"), "삭제 03번"]), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.\n지금은 03번 기록이 없어요.\n앞서 본 03번: 택시 · 9,000원 (지금 02번)\n맞는 기록의 지금 번호와 금액으로 ‘02번 9000원 삭제’처럼 보내 주세요.", `${way} 끝 번호가 없어진 물음`);
  // 다른 날 목록을 읽지 못하면 어느 기록인지 보이지 못하므로 지우지 않는다.
  const unread = await talk(["어제기록", { text: "삭제 01번", hook: (request) => request.method === "GET" && request.url.pathname.endsWith("/transactions") && request.url.search.includes("2026-12-23") ? failure(503, "57014") : null }], { room });
  eq([unread.nlu, unread.removed.length, !bareReply(unread.text).startsWith("번호가 바뀌었는지 확인하지 못해 아무것도 바꾸지 않았어요.")], ["error", 0, false], `${way} 다른 날 목록을 못 읽으면 지우지 않는다`);
  // 다른 Worker 가 받은 요청은 기억이 없어 앞 판과 같다(지우고 되돌리는 말을 알린다).
  const cold = await talk(["어제기록", () => resetIsolate(), "삭제 01번"], { room });
  eq([cold.nlu, cold.removed.length], ["ok", 1], `${way} 기억이 없으면 앞 판과 같다`);
  // 묻지 않는 길은 DB 를 더 읽지 않는다(V22.9.188 과 같은 수). 다른 날을 물을 때만 그날 목록 한 번을 더 읽는다.
  const calls = async (steps) => (await talk(steps, { room })).calls;
  eq([await calls(["오늘기록"]), await calls(["삭제 02번"]), await calls(["수정 02번 금액 5000"]), await calls(["빵 3000원"])], room ? [7, 14, 19, 13] : [6, 13, 16, 14], `${way} DB 호출 수`);
}

// ── 3. 기억의 범위 ──
const NOW = 1_800_000_000_000, rows = (...ids) => ids.map((id) => ({ id, amount: 1000 })), A = { room: "r1", userKey: "a", householdId: "h1" }, B = { ...A, userKey: "b" };
const ask = (talkOf, more) => kakaoShownMismatchV229189(talkOf, { date: DAY, seq: 1, rows: rows("y", "z"), now: NOW + 5000, ...more });
const fresh = () => globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229189.clear();
fresh(); rememberKakaoShownListV229189(A, DAY, rows("x", "y", "z"), NOW);
eq(ask(A), { id: "x", seq: 0 }, "본 번호의 기록이 없어졌다");
eq(ask(A, { seq: 2 }), { id: "y", seq: 1 }, "본 번호의 기록이 다른 번호에 있다");
eq(ask(B), { id: "x", seq: 0 }, "단톡방의 번호는 함께 본다");
for (const [name, other] of [["다른 방", { ...A, room: "r2" }], ["1:1", { ...A, room: "" }], ["다른 가계부", { ...A, householdId: "h2" }]]) eq(ask(other), null, `${name}의 기억은 따로다`);
eq(ask(A, { rows: rows("x", "y") }), null, "그대로인 번호");
eq(ask(A, { rows: [], seq: 1 }), null, "둘 다 없으면 번호가 없다는 답에 맡긴다");
eq(ask(A, { seq: 9 }), null, "본 적 없는 번호");
eq([ask(A, { now: NOW + 599_999 }) !== null, ask(A, { now: NOW + 600_001 })], [true, null], "10분까지만 기억한다");
eq([ask(A, { seq: 2, amount: 1000 }), ask(A, { seq: 2, amount: 2000 }), ask(A, { amount: 1000 })], [{ id: "y", seq: 1 }, null, null], "금액을 적은 말은 앞서 본 기록이 그 금액으로 다른 번호에 있을 때만");
fresh(); rememberKakaoShownListV229189(A, DAY, rows("x", "y", "z"), NOW); rememberKakaoShownNumberV229189(B, DAY, 1, { id: "y" }, { deleted: "x", at: NOW + 1000 });
eq([ask(A), ask(A, { now: NOW + 22_000 }), ask(B)], [{ id: "x", seq: 0 }, null, null], "다른 분이 지운 답 뒤 20초는 앞서 본 기록으로 본다(지운 사람 것은 V22.9.185 가 본다)");
fresh(); rememberKakaoShownListV229189(A, "2026-12-23", rows("p"), NOW);
eq([ask(A, { bare: true }), ask(A), ask(A, { bare: true, seq: 2 }), ask(B, { bare: true })], [{ day: "2026-12-23", id: "p" }, null, null, { day: "2026-12-23", id: "p" }], "다른 날 목록 뒤의 번호는 날짜 없는 말만 묻는다");
rememberKakaoShownListV229189(B, DAY, rows("y"), NOW + 1);
eq([ask(A, { bare: true })?.day, ask(B, { bare: true })], ["2026-12-23", null], "마지막으로 본 날은 사람마다 따로다");
fresh(); for (let at = 0; at < 320; at += 1) rememberKakaoShownListV229189({ room: `r${at}`, userKey: "a", householdId: "h" }, DAY, rows("x"), NOW);
for (let at = 0; at < 50; at += 1) rememberKakaoShownListV229189({ room: "r319", userKey: `u${at}`, householdId: "h" }, `2026-11-${String(at % 28 + 1).padStart(2, "0")}`, Array.from({ length: 200 }, (_, n) => ({ id: `t${n}`, memo: "비밀", amount: 7 })), NOW);
const memory = globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229189, last = memory.get("room:r319|h");
eq([memory.size, last.days.size, last.looked.size, Math.max(...[...last.days.values()].map((day) => day.size))], [300, 3, 30, 99], "기억의 크기가 정해져 있다");
eq(JSON.stringify([...last.days.values()].map((day) => [...day.values()])).includes("비밀"), false, "내용은 기억하지 않는다");
fresh(); rememberKakaoShownListV229189(A, "", rows("x")); rememberKakaoShownNumberV229189(A, DAY, 0, { id: "x" }); rememberKakaoShownNumberV229189(A, DAY, 100, { id: "x" });
eq(memory.size, 0, "날짜나 번호가 없는 것은 기억하지 않는다"); fresh();

// ── 4. 카드 명세서 ──
const HEAD = "이용일,가맹점,", LINE = "2026-12-24,테스트상점,";
const statement = [
  ["통화,승인금액,원화금액", "USD,100,145000", "145000"], ["통화,해외승인금액,원화금액", "USD,100,145000", "145000"], ["승인금액,통화,원화금액", "12000,KRW,12000", "12000"], ["통화,승인금액,원화금액", "USD,100,", "-"],
  ["이용금액(원),해외이용금액($)", "12000,0.00", "12000"], ["이용금액(원),해외이용금액($)", "29000,20.15", "29000"], ["해외이용금액,이용금액(원)", "20,29000", "29000"], ["현지금액,이용금액", "20,29000", "29000"], ["이용금액($),이용금액", "20.15,29000", "29000"],
  ["이용금액($),이용금액", "20,", "-"], ["금액(₩),금액($)", "12000,8", "12000"], ["금액(＄),금액(￦)", "20,29000", "29000"], ["금액($)", "12", "-"], ["해외승인금액(US$),청구금액", "20,29000", "29000"],
  ["해외이용금액,국내이용금액", "15000,", "15000"], ["국내이용금액,해외이용금액", "12000,0", "12000"], ["이용금액(USD),이용금액(원)", "20,29000", "29000"],
  ["할인금액,청구금액", "1500,10500", "10500"], ["청구금액,할인금액", "10500,1500", "10500"], ["적립포인트금액,이용금액", "120,12000", "12000"], ["포인트사용금액,결제금액", "2000,8000", "8000"], ["부가세금액,이용금액", "1000,11000", "11000"], ["봉사료금액,부가세금액,합계금액", "500,1000,11500", "11500"], ["쿠폰할인금액,결제금액", "3000,9000", "9000"],
  ["할인후금액,이용금액", "10500,12000", "10500"], ["할인된금액,비고", "10500,", "10500"], ["부가세포함금액,비고", "11000,", "11000"], ["할인금액,비고", "1500,", "1500"],
  ["승인금액,승인상태", "50000,승인취소", "50000 확인"], ["승인금액,승인상태", "50000,정상", "50000"], ["승인금액,취소여부", "50000,Y", "50000 확인"], ["승인금액,취소여부", "50000,N", "50000"], ["승인금액,취소여부", "50000,", "50000"], ["승인금액,취소여부", "50000,미취소", "50000"], ["승인금액,상태", "50000,취소가능", "50000"], ["승인금액,상태", "50000,환불완료", "50000 확인"], ["승인금액,Status", "50000,Refunded", "50000 확인"], ["승인금액,비고", "50000,Y", "50000"],
];
await withClock("2026-12-26", async () => {
  const read = (text) => { const out = parseFlexibleImportRecords(text, "house-home", "user-bin", { source: "my_import" }); return out.accepted.map((entry) => `${entry.row.type === "expense" ? "" : `${entry.row.type} `}${entry.row.amount}${entry.row._import_needs_confirmation ? " 확인" : ""}`).join(" / ") || "-"; };
  for (const [head, line, want] of statement) eq(read(`${HEAD}${head}\n${LINE}${line}`), want, `명세서 ${head} = ${line}`);
  eq(read(`${HEAD}이용금액,할인금액,승인상태\n${LINE}12000,1000,정상\n${LINE}13000,0,취소\n2026-12-23,테스트가게,9000,,정상`), "12000 / 13000 확인 / 9000", "여러 줄 — 취소인 줄만 확인할 줄");
  const canceled = parseFlexibleImportRecords(`${HEAD}승인금액,취소여부\n${LINE}50000,Y`, "house-home", "user-bin", { source: "my_import" }).accepted[0];
  eq(JSON.stringify(canceled).includes("취소 거래입니다. 원거래·취소 금액과 구분을 확인한 뒤 직접 선택하세요."), true, "취소 줄의 까닭");
});
eq(["할인금액", "즉시할인금액", "적립금액", "부가세"].map((key) => importNotPaidHeaderV229189(key)).concat(["할인후금액", "할인적용금액", "할인제외금액", "이용금액", "금액"].map((key) => importNotPaidHeaderV229189(key))), [true, true, true, true, false, false, false, false, false], "낸 돈이 아닌 금액 열");
eq([["취소여부", "예"], ["취소", "○"], ["취소구분", "부분취소"], ["거래상태", "매입 취소"], ["취소여부", "취소 안함"], ["취소여부", "0"], ["승인상태", "Y"], ["취소수수료", "Y"], ["상태", "not refunded"], ["상태", "반품불가"]].map(([key, value]) => importCanceledCellV229189(key, value)), [true, true, true, true, false, false, false, false, false, false], "취소 칸");

finish();
