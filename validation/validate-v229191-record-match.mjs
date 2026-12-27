// V22.9.191 ‘딴 기록 지우기·명세서 가져오기’: 마지막으로 보인 번호의 기록과 지금 그 번호의 기록이 다르면 지우거나 고치지 않고 묻고, 물은 답에 보인 그 기록일 때만 ‘지금 삭제 01번’ 을 한다(shown-number-v229191.js).
// 카드 명세서에서 고른 금액 칸이 할인·적립·세금이나 외국 돈이면 다시 보고, 정하지 못하면 확인할 줄로 둔다(statement-columns-v229191.js).
// 장면 표의 꼴은 lib-talk-table-v229186.mjs 머리말. 오프라인(픽스처 + app.fetch)이고 예문·가맹점은 지어낸 것이다.
import worker, { parseFlexibleImportRecords } from "../src/index.js";
import { importCanceledCellV229191, importStatementColumnV229191 } from "../src/modules/import/statement-columns-v229191.js";
import { kakaoAskedSameV229191, kakaoShownMismatchV229191, rememberKakaoAskedNumberV229191, rememberKakaoShownDeletedV229191, rememberKakaoShownListV229191, rememberKakaoShownNumberV229191, settleKakaoShownV229191 } from "../src/modules/kakao/shown-number-v229191.js";
import { failure, fixture, withClock } from "./lib-audit-v22934.mjs";
import { followTestClock, resetIsolate, run, say, suite, WAYS } from "./lib-save-guard-v229181.mjs";
import { bareReply, openSkill, quietly, runScenes, sceneList } from "./lib-talk-table-v229186.mjs";
import { createV2265QaFixture } from "./qa-fixture.mjs";
followTestClock();

const { check, assert, show, finish } = suite("V22.9.191 딴 기록 지우기·명세서 가져오기 검사 통과");
const eq = (got, want, name) => check(() => assert(JSON.stringify(got) === JSON.stringify(want), `${show(got)} (바람 ${show(want)})`), name);

// ── 1. 카카오톡 장면 ──
await runScenes({ check, assert }, sceneList(String.raw`
■ 어제 목록을 본 뒤 번호로 지우기 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
삭제 01번 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요. ‖ clarify
{따옴표 2 = 오늘 삭제 01번} ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 어제 목록을 본 뒤 어제 기록 고르기 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
삭제 01번 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요. ‖ clarify
{따옴표 1 = 12월 23일 삭제 01번} ⇒ －12-23 저녁 5000 외식 ‖ 🗑️ 12월 23일 01번 기록을 삭제했어요. ‖ ok
■ 물음 없이 보낸 지금 | 커피 4500; 택시 9000
지금 삭제 02번 ⇒ - ‖ 지금 02번이 어느 기록인지 확인해 주세요. 아직 지우지 않았어요. ‖ clarify
{따옴표 1 = 지금 삭제 02번} ⇒ －커피 4500 카페/간식 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
지금 수정 02번 금액 5000 ⇒ - ‖ 지금 02번이 어느 기록인지 확인해 주세요. 아직 고치지 않았어요. ‖ clarify
{따옴표 1 = 지금 수정 02번 금액 5000} ⇒ ～택시 9000 택시 → 택시 5000 택시 ‖ ✅ 02번 금액을 5,000원으로 변경했어요. ‖ ok
지금 수정 02번 ⇒ - ‖ 02번 택시 · 5,000원 ‖ ok
■ 날짜를 붙인 지금 | 커피 4500; 12월 23일 저녁 5000; 12월 23일 간식 3000
12월 23일 지금 삭제 02번 ⇒ - ‖ 지금 12월 23일 02번이 어느 기록인지 확인해 주세요. 아직 지우지 않았어요. ‖ clarify
지금 삭제 02번 ⇒ - ‖ 지금 02번이 어느 기록인지 확인해 주세요. 아직 지우지 않았어요. ‖ clarify
12월 23일 지금 삭제 02번 ⇒ －12-23 간식 3000 카페/간식 ‖ 🗑️ 12월 23일 02번 기록을 삭제했어요. ‖ ok
■ 물은 지 11분 | 커피 4500; 택시 9000
지금 삭제 02번 ⇒ - ‖ 지금 02번이 어느 기록인지 확인해 주세요. 아직 지우지 않았어요. ‖ clarify
(11분 뒤)
지금 삭제 02번 ⇒ - ‖ 지금 02번이 어느 기록인지 확인해 주세요. 아직 지우지 않았어요. ‖ clarify
■ 물은 뒤 그 번호가 또 바뀜 | 커피 4500; 택시 9000; 빵 3000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
수정 02번 금액 6000 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 고치지 않았어요. ‖ clarify
오늘 수정 01번 날짜 12월 22일 ⇒ ～커피 4500 카페/간식 → 12-22 커피 4500 카페/간식 ‖ ✅ 01번 날짜를 2026-12-22로 변경했어요. ‖ ok
지금 수정 01번 금액 6000 ⇒ - ‖ 지금 01번이 어느 기록인지 확인해 주세요. 아직 고치지 않았어요. ‖ clarify
■ 금액이 같은 기록이 이어질 때 | 커피 4500; 빵 4500; 껌 4500
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
삭제 02번 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
(5분 뒤)
02번 4500원 삭제 ⇒ - ‖ 02번은 방금 지웠어요. 지금 02번은 다른 기록이라 아직 지우지 않았어요. ‖ clarify
{따옴표 1 = 지금 삭제 02번} ⇒ －빵 4500 카페/간식 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
지금 삭제 02번 ⇒ - ‖ 지금 02번이 어느 기록인지 확인해 주세요. 아직 지우지 않았어요. ‖ clarify
■ 어제와 오늘의 이름이 같음 | 12월 23일 생수 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
삭제 01번 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요. ‖ clarify
{따옴표 1 = 12월 23일 삭제 01번} ⇒ －12-23 생수 5000 장보기 ‖ 🗑️ 12월 23일 01번 기록을 삭제했어요. ‖ ok
■ 날짜만 물은 답은 번호를 보여 주지 않음 | 커피 4500; 택시 9000; 12월 23일 저녁 5000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
12월 23일 수정 02번 ⇒ - ‖ 02번 저녁 · 5,000원 · 외식 ‖ ok
수정 02번 금액 7000 ⇒ - ‖ 지금 12월 23일 기록을 고치고 있어서, 어느 날의 번호인지 몰라 아직 바꾸지 않았어요. ‖ clarify
오늘 수정 02번 금액 7000 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 고치지 않았어요. ‖ clarify
■ 값을 다시 물은 답은 번호를 보여 주지 않음 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
지금 수정 02번 금액 0 ⇒ - ‖ 지금 02번이 어느 기록인지 확인해 주세요. 아직 고치지 않았어요. ‖ clarify
취소 ⇒ - ‖ 삭제할 기록의 번호를 먼저 확인해 주세요. ‖ ok
삭제 02번 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요. ‖ clarify
■ 어제 목록을 본 뒤 번호로 고치기 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
수정 01번 금액 7000 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 고치지 않았어요. ‖ clarify
{따옴표 1 = 12월 23일 수정 01번 금액 7000} ⇒ ～12-23 저녁 5000 외식 → 12-23 저녁 7000 외식 ‖ ✅ 01번 금액을 7,000원으로 변경했어요. ‖ ok
■ 어제 목록을 본 뒤 오늘 기록을 어제로 옮기기 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
■ 어제 목록을 본 뒤 다른 날로 옮기기 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
수정 01번 날짜 12월 3일 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 고치지 않았어요. ‖ clarify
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
{따옴표 1 = 지금 삭제 01번} ⇒ －커피 4500 카페/간식 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
지금 삭제 01번 ⇒ - ‖ 지금 01번이 어느 기록인지 확인해 주세요. 아직 지우지 않았어요. ‖ clarify
■ 날짜를 옮긴 바로 그 번호 | 커피 4500; 택시 9000
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
삭제 01번 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요. ‖ clarify
(30초 뒤)
삭제 01번 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요. ‖ clarify
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
삭제 01번 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 날짜를 옮긴 뒤 옛 번호로 고치기 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
수정 02번 금액 6000 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 고치지 않았어요. ‖ clarify
{따옴표 1 = 지금 수정 01번 금액 6000} ⇒ ～커피 4500 카페/간식 → 커피 6000 카페/간식 ‖ ✅ 01번 금액을 6,000원으로 변경했어요. ‖ ok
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
■ 어제 기록을 지운 뒤 어제에서 본 다음 번호 | 커피 4500; 12월 23일 저녁 5000; 12월 23일 간식 3000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
12월 23일 삭제 01번 ⇒ －12-23 저녁 5000 외식 ‖ 🗑️ 12월 23일 01번 기록을 삭제했어요. ‖ ok
삭제 02번 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 02번인지 몰라 아직 지우지 않았어요. ‖ clarify
{따옴표 1 = 12월 23일 삭제 01번} ⇒ －12-23 간식 3000 카페/간식 ‖ 🗑️ 12월 23일 01번 기록을 삭제했어요. ‖ ok
■ 어제 기록을 오늘로 옮긴 뒤 오늘 번호 | 12월 23일 저녁 5000; 12월 23일 간식 3000; 커피 4500
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
12월 23일 수정 01번 날짜 오늘 ⇒ ～12-23 저녁 5000 외식 → 저녁 5000 외식 ‖ ✅ 01번 날짜를 2026-12-24로 변경했어요. ‖ ok
삭제 02번 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 02번인지 몰라 아직 지우지 않았어요. ‖ clarify
■ 두 날을 본 뒤 어제 기록을 옮김 | 12월 23일 저녁 5000; 12월 23일 간식 3000; 커피 4500
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
12월 23일 수정 01번 날짜 오늘 ⇒ ～12-23 저녁 5000 외식 → 저녁 5000 외식 ‖ ✅ 01번 날짜를 2026-12-24로 변경했어요. ‖ ok
수정 02번 금액 1000 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 02번인지 몰라 아직 고치지 않았어요. ‖ clarify
■ 어제에서 본 기록이 없어짐 | 12월 23일 저녁 5000; 커피 4500
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
12월 23일 수정 01번 날짜 12월 3일 ⇒ ～12-23 저녁 5000 외식 → 12-03 저녁 5000 외식 ‖ ✅ 01번 날짜를 2026-12-03으로 변경했어요. ‖ ok
삭제 01번 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요. ‖ clarify
■ 수정 창에서 어제 기록을 지운 뒤 | 커피 4500; 12월 23일 저녁 5000; 12월 23일 간식 3000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
12월 23일 수정 01번 ⇒ - ‖ 01번 저녁 · 5,000원 · 외식 ‖ ok
삭제 ⇒ －12-23 저녁 5000 외식 ‖ 🗑️ 12월 23일 01번 기록을 삭제했어요. ‖ ok
삭제 01번 ⇒ - ‖ 앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요. ‖ clarify
■ 수정 창에서 잇달아 지운 뒤의 번호 | 커피 4500; 택시 9000; 빵 3000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 ⇒ - ‖ 01번 생수 · 910원 · 장보기 ‖ ok
삭제 ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
(30초 뒤)
수정 01번 ⇒ - ‖ 01번 커피 · 4,500원 · 카페/간식 ‖ ok
삭제 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
(30초 뒤)
삭제 01번 ⇒ －택시 9000 택시 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 수정 창에서 지운 뒤 이어받은 번호 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 ⇒ - ‖ 01번 생수 · 910원 · 장보기 ‖ ok
삭제 ⇒ －생수 910 장보기 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
(30초 뒤)
삭제 01번 ⇒ －커피 4500 카페/간식 ‖ 🗑️ 01번 기록을 삭제했어요. ‖ ok
■ 이름을 말한 번호는 이름이 맞으면 묻지 않음 | 커피 4500; 12월 23일 저녁 5000
어제기록 ⇒ - ‖ 🧾 12월 23일 기록 ‖ ok
02번 커피 5000원으로 ⇒ ～커피 4500 카페/간식 → 커피 5000 카페/간식 ‖ ✅ 02번 금액을 5,000원으로 변경했어요. ‖ ok
1:1┃01번 생수 1000원으로 ⇒ - ‖ 혹시 금액을 1,000원으로 바꾸는 건가요? (네/아니오) ‖ ok
방┃01번 생수 1000원으로 ⇒ - ‖ 혹시 금액을 1,000원으로 바꾸는 건가요? (네/아니오) 예: 네 ‖ ok
네 ⇒ ～생수 910 장보기 → 생수 1000 장보기 ‖ ✅ 01번 금액을 1,000원으로 변경했어요. ‖ ok
■ 옮긴 뒤 이름이 맞는 번호 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
02번 택시 9500원으로 ⇒ ～택시 9000 택시 → 택시 9500 택시 ‖ ✅ 02번 금액을 9,500원으로 변경했어요. ‖ ok
■ 옮긴 뒤 이름이 옛 번호의 것 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
02번 커피 5000원으로 ⇒ - ‖ 그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 고치지 않았어요. ‖ clarify
{따옴표 1 = 지금 수정 01번 커피 5000원으로} ⇒ ～커피 4500 카페/간식 → 커피 5000 카페/간식 ‖ ✅ 01번 금액을 5,000원으로 변경했어요. ‖ ok
■ 옮긴 뒤 이름이 어느 쪽도 아님 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
02번 점심 5000원으로 ⇒ - ‖ 02번 택시 · 9,000원 ‖ ok
수정 02번 금액 5000 ⇒ ～택시 9000 택시 → 택시 5000 택시 ‖ ✅ 02번 금액을 5,000원으로 변경했어요. ‖ ok
■ 금액이 다르다는 답이 보인 번호 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
02번 7000원 삭제 ⇒ - ‖ 02번은 7,000원 기록이 아니라서 지우지 않았어요. ‖ clarify
삭제 02번 ⇒ －택시 9000 택시 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
■ 분류 단추의 답이 보인 번호 | 커피 4500; 택시 9000
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
1:1┃12월 24일 수정 02번 포케 분류 외식 ⇒ - ‖ 02번 택시 · 9,000원 ‖ clarify
방┃02번 포케 분류 외식 ⇒ - ‖ 02번 택시 · 9,000원 ‖ clarify
삭제 02번 ⇒ －택시 9000 택시 ‖ 🗑️ 02번 기록을 삭제했어요. ‖ ok
■ 이름으로 고른 방금이 보인 번호 | 커피 4500; 커피 5500
오늘기록 ⇒ - ‖ 🧾 12월 24일 기록 ‖ ok
수정 01번 날짜 어제 ⇒ ～생수 910 장보기 → 12-23 생수 910 장보기 ‖ ✅ 01번 날짜를 2026-12-23으로 변경했어요. ‖ ok
방금 커피 6000 수정 ⇒ - ‖ 01번 커피 · 4,500원 · 카페/간식 ‖ ok
수정 02번 금액 6000 ⇒ ～커피 5500 카페/간식 → 커피 6000 카페/간식 ‖ ✅ 02번 금액을 6,000원으로 변경했어요. ‖ ok
`));

// ── 2. 묻는 답의 글 전체와 DB 호출 ──
const DAY = "2026-12-24", SEEDS = ["커피 4500원", "택시 9000원", "12월 23일 저녁 5000원", "오늘기록"];
const spread = (fx) => { const at = Date.now(); fx.db.transactions.filter((row) => row.transaction_date >= "2026-12-23").forEach((row, index) => { row.created_at = row.updated_at = new Date(at - 3600e3 + index * 60e3).toISOString(); }); };
const talk = (steps, options = {}) => quietly(() => run([...SEEDS, spread, ...steps], { clock: DAY, prepare: openSkill, ...options }));
const drop = (memo) => (fx) => { fx.db.transactions.splice(fx.db.transactions.findIndex((row) => row.memo === memo && row.transaction_date === DAY), 1); };
for (const [way, room] of WAYS) {
  const text = async (steps, options) => bareReply((await talk(steps, { room, ...options })).text);
  eq(await text(["어제기록", "삭제 01번"]), "앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요.\n오늘 01번: 생수 · 910원\n앞서 본 12월 23일 01번: 저녁 · 5,000원\n맞는 쪽을 ‘12월 23일 삭제 01번’ 또는 ‘오늘 삭제 01번’처럼 보내 주세요.", `${way} 다른 날 번호 물음`);
  eq(await text(["오늘기록", "수정 01번 날짜 어제", "삭제 02번"]), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.\n지금 02번: 택시 · 9,000원\n앞서 본 02번: 커피 · 4,500원 (지금 01번)\n맞는 쪽을 ‘지금 삭제 01번’ 또는 ‘지금 삭제 02번’처럼 보내 주세요.", `${way} 당겨진 번호 물음`);
  eq(await text([drop("생수"), "삭제 01번"]), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.\n지금 01번: 커피 · 4,500원\n앞서 본 01번 기록은 지금 오늘 목록에 없어요.\n이 기록이 맞으면 ‘지금 삭제 01번’처럼 보내 주세요.", `${way} 없어진 기록 물음(웹에서 지운 것도 같다)`);
  eq(await text([drop("생수"), "삭제 03번"]), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.\n지금은 03번 기록이 없어요.\n앞서 본 03번: 택시 · 9,000원 (지금 02번)\n이 기록이 맞으면 ‘지금 삭제 02번’처럼 보내 주세요.", `${way} 끝 번호가 없어진 물음`);
  // 두 날을 모두 본 뒤 어제 기록을 오늘로 옮기면 후보가 셋이다. 이름을 적은 말은 이름이 맞는 기록만 후보다.
  const NOON = [(fx) => { fx.db.transactions.push({ ...fx.db.transactions.find((row) => row.memo === "저녁" && row.transaction_date === "2026-12-23"), id: "snack-1", memo: "간식", raw_text: "간식 3000원", amount: 3000 }); }, spread, (fx) => { const row = fx.db.transactions.find((item) => item.memo === "저녁" && item.transaction_date === "2026-12-23"); row.created_at = new Date(Date.parse(row.created_at) - 7200e3).toISOString(); }];
  eq(await text([...NOON, "오늘기록", "어제기록", "12월 23일 수정 01번 날짜 오늘", "삭제 02번"]), "앞서 12월 23일 기록의 번호를 봐서 어느 날의 02번인지 몰라 아직 지우지 않았어요.\n오늘 02번: 생수 · 910원\n앞서 본 12월 23일 02번: 간식 · 3,000원 (지금 01번)\n앞서 본 오늘 02번: 커피 · 4,500원 (지금 03번)\n맞는 쪽을 ‘12월 23일 삭제 01번’ 또는 ‘오늘 삭제 03번’ 또는 ‘오늘 삭제 02번’처럼 보내 주세요.", `${way} 두 날을 본 뒤의 물음`);
  // 물음에 오늘 기록을 함께 보였어도 같은 말을 다시 보내면 또 묻는다 — 어느 목록에서도 02번이 아니던 기록(생수)이 바뀌었다.
  for (const again of ["삭제 02번", "수정 02번 금액 1000"]) { const done = await talk([...NOON, "오늘기록", "어제기록", "12월 23일 수정 01번 날짜 오늘", again, again], { room }); eq([done.nlu, done.removed.length, bareReply(done.text).split("\n")[1]], ["clarify", 0, "오늘 02번: 생수 · 910원"], `${way} 같은 말을 다시 보낸 ${again}`); }
  // 앞서 본 기록도 지금 그 번호도 없으면 앞 판의 ‘찾지 못했어요’ 가 맞다(보일 기록이 없어 오류가 났다).
  for (const steps of [["어제기록", "12월 23일 수정 02번 날짜 12월 22일", "삭제 02번"], ["어제기록", "12월 23일 수정 02번 날짜 12월 22일", "수정 02번 금액 1000"], ["어제기록", drop("간식"), "삭제 02번"], ["어제기록", drop("간식"), "02번 6000원으로"]]) {
    const lost = await talk([...NOON, drop("커피"), drop("택시"), ...steps], { room });
    eq([lost.nlu, lost.removed.length, bareReply(lost.text).split("\n")[0]], ["ok", 0, "12월 24일 02번 기록을 찾지 못했어요. 이 날 기록은 01번까지예요."], `${way} 어디에도 없는 번호 ${steps.at(-1)}`);
  }
  eq(await text([...NOON, "오늘기록", "12월 23일 수정 01번 날짜 오늘", "삭제 01번"]), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.\n지금 01번: 저녁 · 5,000원\n앞서 본 01번: 생수 · 910원 (지금 02번)\n맞는 쪽을 ‘지금 삭제 02번’ 또는 ‘지금 삭제 01번’처럼 보내 주세요.", `${way} 어제 기록을 오늘로 옮긴 뒤의 물음`);
  eq(await text(["어제기록", "12월 23일 삭제 01번", "어제기록", "삭제 01번"]).then((answer) => answer.split("\n")[0]), "🗑️ 01번 기록을 삭제했어요.", `${way} 어제에 기록이 없으면 오늘 번호다`);
  eq(await text(["어제기록", "12월 23일 수정 01번 날짜 12월 3일", "삭제 01번"]), "앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요.\n오늘 01번: 생수 · 910원\n앞서 본 12월 23일 01번 기록은 지금 12월 23일 목록에 없어요.\n이 기록이 맞으면 ‘오늘 삭제 01번’처럼 보내 주세요.", `${way} 어제에서 본 기록이 없어졌을 때의 물음`);
  eq(await text(["수정 01번 날짜 어제", "02번 커피 5000원으로"]), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 고치지 않았어요.\n지금 02번: 택시 · 9,000원\n앞서 본 02번: 커피 · 4,500원 (지금 01번)\n이 기록이 맞으면 ‘지금 수정 01번 커피 5000원으로’처럼 보내 주세요.", `${way} 이름을 적은 말의 물음`);
  // 고치기 물음, 이름을 적은 말, 창이 열린 뒤.
  const rename = (from, to) => (fx) => { fx.db.transactions.find((row) => row.memo === from).memo = to; }, wait = (ms) => () => { globalThis.__AB_QA_FIXED_NOW_MS += ms; };
  const dropped = (memo) => (fx) => { fx.db.transactions.splice(fx.db.transactions.findIndex((row) => row.memo === memo && row.transaction_date === "2026-12-23"), 1); };
  const EDIT = "앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 고치지 않았어요.\n오늘 01번: 생수 · 910원\n앞서 본 12월 23일 01번: 저녁 · 5,000원\n맞는 쪽을 ‘12월 23일 수정 01번 금액 7000’ 또는 ‘오늘 수정 01번 금액 7000’처럼 보내 주세요.";
  eq(await text(["어제기록", "수정 01번 금액 7000"]), EDIT, `${way} 다른 날 번호 고치기 물음`);
  eq(await text(["수정 01번", "어제기록", "수정 01번 금액 7000"]), EDIT, `${way} 오늘 기록의 창이 열려 있어도 어느 날인지 묻는다`);
  eq(await text(["12월 23일 수정 01번", wait(9.5 * 60e3), "어제기록", wait(60e3), "수정 01번 금액 7000"]), EDIT, `${way} 닫힌 창은 보지 않는다`);
  eq((await text(["12월 23일 수정 01번", "수정 01번 금액 7000"])).split("\n")[0], "지금 12월 23일 기록을 고치고 있어서, 어느 날의 번호인지 몰라 아직 바꾸지 않았어요.", `${way} 어제 기록의 창이 열려 있으면 그 창의 물음이 먼저다`);
  eq((await text(["어제기록", "삭제 01번", wait(5e3), "오늘 삭제 01번"])).split("\n").slice(0, 2), ["🗑️ 01번 기록을 삭제했어요.", "01번 생수 · 910원 · 장보기"], `${way} 물은 뒤 날짜를 적은 말`);
  eq(await text([...NOON, "오늘기록", "어제기록", dropped("간식"), drop("생수"), "삭제 02번"]), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.\n지금 02번: 택시 · 9,000원\n앞서 본 02번: 커피 · 4,500원 (지금 01번)\n맞는 쪽을 ‘지금 삭제 01번’ 또는 ‘지금 삭제 02번’처럼 보내 주세요.", `${way} 어제 기록은 없어지고 오늘 번호만 어긋난 물음`);
  eq((await text(["어제기록", "01번 생수 1000원으로"])).split(" (네")[0], "혹시 금액을 1,000원으로 바꾸는 건가요?", `${way} 한 낱말 이름이 지금 그 번호와 같으면 어느 날인지 묻지 않는다`);
  eq(await text([rename("저녁", "국수"), "어제기록", "01번 국수 1000원으로"]), "앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 고치지 않았어요.\n오늘 01번: 생수 · 910원\n앞서 본 12월 23일 01번: 국수 · 5,000원\n이 기록이 맞으면 ‘12월 23일 수정 01번 국수 1000원으로’처럼 보내 주세요.", `${way} 한 낱말 이름이 어제 기록과 같으면 그 기록만 후보다`);
  eq(await text([...NOON, rename("간식", "커피"), "어제기록", "02번 커피 5000원으로"]), "앞서 12월 23일 기록의 번호를 봐서 어느 날의 02번인지 몰라 아직 고치지 않았어요.\n오늘 02번: 커피 · 4,500원\n앞서 본 12월 23일 02번: 커피 · 3,000원\n맞는 쪽을 ‘12월 23일 수정 02번 커피 5000원으로’ 또는 ‘오늘 수정 02번 커피 5000원으로’처럼 보내 주세요.", `${way} 두 날의 이름이 같으면 둘 다 후보다`);
  eq(await text([...NOON, drop("커피"), drop("택시"), "어제기록", "02번 간식 6000원으로"]), "앞서 12월 23일 기록의 번호를 봐서 어느 날의 02번인지 몰라 아직 고치지 않았어요.\n오늘은 02번 기록이 없어요.\n앞서 본 12월 23일 02번: 간식 · 3,000원\n이 기록이 맞으면 ‘12월 23일 수정 02번 간식 6000원으로’처럼 보내 주세요.", `${way} 오늘에 없는 번호와 이름`);
  eq(await text(["오늘기록", "삭제 01번", drop("커피"), wait(30e3), "삭제 01번"]), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.\n지금 01번: 택시 · 9,000원\n앞서 본 01번 기록은 지금 오늘 목록에 없어요.\n이 기록이 맞으면 ‘지금 삭제 01번’처럼 보내 주세요.", `${way} 지운 답이 이어받는다고 알린 기록이 없어진 뒤`);
  const later = (memo) => (fx) => { fx.db.transactions.find((row) => row.memo === memo).updated_at = new Date(Date.now() + 60e3).toISOString(); };
  eq((await text([later("커피"), "방금 삭제", "삭제 01번"])).split("\n").slice(0, 2), ["🗑️ 01번 기록을 삭제했어요.", "01번 생수 · 910원 · 장보기"], `${way} 두 날의 기록을 함께 보인 답 뒤의 날짜 없는 번호는 오늘 것이다`);
  for (const word of ["일자", "날자"]) eq((await text(["어제기록", `수정 01번 ${word} 어제`])).split("\n")[0], "✅ 01번 날짜를 2026-12-23으로 변경했어요.", `${way} 오늘 기록을 어제로 옮기는 말(${word})`);
  // 묻는 답의 단추는 목록 보기뿐이다 — 바로 바꾸는 단추는 번호가 또 바뀌거나 가계부를 바꾼 뒤 누르면 다른 기록을 바꿨다.
  const picks = async (steps) => (await talk(steps, { room })).buttons.map((button) => button.say || button.label);
  for (const [steps, want] of [[["어제기록", "삭제 01번"], ["12월 23일 기록", "오늘 기록"]], [["어제기록", "수정 01번 금액 7000"], ["12월 23일 기록", "오늘 기록"]], [["수정 01번 날짜 어제", "삭제 02번"], ["오늘 기록"]], [["수정 01번 날짜 어제", "수정 02번 금액 1"], ["오늘 기록"]], [["지금 삭제 01번"], ["오늘 기록"]], [["12월 23일 지금 삭제 01번"], ["12월 23일 기록"]], [["삭제 01번", "삭제 02번"], ["오늘 기록"]]]) eq(await picks(steps), want, `${way} 묻는 답의 단추 ${steps.at(-1)}`);
  // 40자가 넘는 말은 옮기지 않고 창을 여는 말만 적는다.
  const long = `내용 ${"가".repeat(38)}`;
  eq((await text(["지금 수정 01번 " + long])).split("\n").at(-1), "이 기록이 맞으면 ‘지금 수정 01번’처럼 보내 주세요.", `${way} 긴 말의 예문`);
  eq((await text(["지금 수정 01번 내용 가나다"])), "지금 01번이 어느 기록인지 확인해 주세요. 아직 고치지 않았어요.\n지금 01번: 생수 · 910원\n이 기록이 맞으면 ‘지금 수정 01번 내용 가나다’처럼 보내 주세요.", `${way} 물음 없이 보낸 지금`);
  // ‘방금’ 의 되묻기 셋이 보인 번호는 다시 묻지 않는다: 한 번에 저장한 기록·뒤에 바뀐 기록·하루 지난 기록.
  const set = (memo, minutes) => (fx) => { const row = fx.db.transactions.find((item) => item.memo === memo), at = new Date(Date.now() + minutes * 60e3).toISOString(); if (memo === "택시") row.created_at = at; row.updated_at = at; };
  const aged = (fx) => { for (const row of fx.db.transactions) if (row.created_at) row.created_at = row.updated_at = new Date(Date.parse(row.created_at) - 30 * 3600e3).toISOString(); };
  for (const [name, steps, last] of [["한 번에 저장한", ["수정 01번 날짜 어제", "빵 3000원\n우유 2000원", "방금 삭제", "삭제 03번"], "03번 "], ["뒤에 바뀐", ["수정 01번 날짜 어제", set("택시", 1), set("커피", 2), "방금 삭제", "삭제 02번"], "02번 택시 · 9,000원"], ["하루 지난", ["수정 01번 날짜 어제", set("택시", 1), aged, "방금 삭제", "삭제 02번"], "02번 택시 · 9,000원"]]) {
    const asked = await talk(steps.slice(0, -1), { room }), done = await talk(steps, { room });
    eq([bareReply(asked.text).includes("아무것도 바꾸지 않았어요."), bareReply(done.text).startsWith("🗑️"), bareReply(done.text).includes(last)], [true, true, true], `${way} ${name} 기록을 물은 ‘방금’ 이 보인 번호`);
  }
  // 다른 날 목록을 읽지 못하면 어느 기록인지 보이지 못하므로 지우지 않는다.
  const unread = await talk(["어제기록", { text: "삭제 01번", hook: (request) => request.method === "GET" && request.url.pathname.endsWith("/transactions") && request.url.search.includes("2026-12-23") ? failure(503, "57014") : null }], { room });
  eq([unread.nlu, unread.removed.length, !bareReply(unread.text).startsWith("번호가 바뀌었는지 확인하지 못해 아무것도 바꾸지 않았어요.")], ["error", 0, false], `${way} 다른 날 목록을 못 읽으면 지우지 않는다`);
  // 다른 Worker 가 받은 요청은 기억이 없어 앞 판과 같다(지우고 되돌리는 말을 알린다).
  const cold = await talk(["어제기록", () => resetIsolate(), "삭제 01번"], { room });
  eq([cold.nlu, cold.removed.length], ["ok", 1], `${way} 기억이 없으면 앞 판과 같다`);
  // 묻지 않는 길은 DB 를 더 읽지 않는다(V22.9.188 과 같은 수). 다른 날을 물을 때만 그날 목록 한 번을 더 읽는다.
  const calls = async (steps) => (await talk(steps, { room })).calls;
  eq([await calls(["오늘기록"]), await calls(["삭제 02번"]), await calls(["수정 02번 금액 5000"]), await calls(["빵 3000원"])], (process.env.AB_QA_CATEGORIES_ABSENT === "1" ? { "1:1": [6, 13, 15, 13], 단톡방: [7, 14, 17, 12] } : { "1:1": [6, 13, 16, 14], 단톡방: [7, 14, 19, 13] })[way], `${way} DB 호출 수`);
}

// ── 3. 여러 사람·여러 가계부·늦은 답 ──
const place = (fx) => { const had = new Set(fx.db.transactions.map((row) => row.id)), names = () => fx.db.transactions.filter((row) => !had.has(row.id) && row.memo !== "간식").map((row) => `${row.memo} ${row.amount}`); return { names, send: async (who, text, more = {}) => { globalThis.__AB_QA_FIXED_NOW_MS += more.wait || 3000; return say(fx, text, { room: !who.endsWith("1:1"), user: `v191-${who[0]}`, ...more }); } }; };
const stage = (work) => withClock(DAY, () => fixture((fx) => quietly(async () => { resetIsolate(); openSkill(fx); try { await work(place(fx), fx); } finally { resetIsolate(); } })));
const head = (reply) => bareReply(reply.text).split("\n")[0];
const NOT_SURE = "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.";
// 한 사람에게 물었다고 다른 사람의 물음이 풀리지 않는다. 물은 답에 보인 기록은 물은 그 사람 것이다.
await stage(async ({ send, names }) => {
  for (const seed of ["생수 910원", "커피 4500원", "택시 9000원", "오늘기록"]) await send("a", seed);
  await send("b", "오늘기록"); await send("c", "오늘기록"); await send("b", "삭제 01번");
  eq([head(await send("a", "삭제 01번", { wait: 1000 })), head(await send("c", "삭제 01번", { wait: 1000 }))], [NOT_SURE, NOT_SURE], "세 사람: 한 분이 지운 뒤 두 분이 차례로 보낸 같은 번호");
  eq([head(await send("b", "지금 삭제 01번")), names()], ["지금 01번이 어느 기록인지 확인해 주세요. 아직 지우지 않았어요.", ["커피 4500", "택시 9000"]], "세 사람: 다른 분에게 물은 답으로는 지우지 않는다");
  eq([head(await send("a", "지금 삭제 01번")), names()], ["🗑️ 01번 기록을 삭제했어요.", ["택시 9000"]], "세 사람: 물은 답을 본 분의 말");
  eq([head(await send("c", "지금 삭제 01번")), names()], ["지금 01번이 어느 기록인지 확인해 주세요. 아직 지우지 않았어요.", ["택시 9000"]], "세 사람: 그사이 기록이 바뀐 뒤의 같은 말");
});
// 두 사람이 물은 답의 말을 잇달아 보내도 금액이 같은 다음 기록은 지워지지 않는다.
await stage(async ({ send, names }) => {
  for (const seed of ["생수 910원", "커피 4500원", "빵 4500원", "오늘기록"]) await send("a", seed);
  await send("b", "오늘기록"); await send("a", "수정 01번 날짜 어제"); await send("a", "삭제 02번"); await send("a", "지금 삭제 01번");
  for (const said of ["01번 4500원 삭제", "지금 삭제 01번"]) { const answer = await send("b", said, { wait: 30_000 }); if (said.startsWith("01번")) eq([answer.nlu, names()], ["clarify", ["생수 910", "빵 4500"]], "두 사람: 금액을 적은 옛 말도 묻는다"); else eq(names(), ["생수 910"], "두 사람: 물은 뒤의 말"); }
});
// 값을 다시 묻기만 한 답은 그 번호의 기록을 보여 주지 않았다 — 한 분이 그 답을 받아도 다른 분의 옛 번호는 묻는다.
await stage(async ({ send, names }) => {
  for (const seed of ["생수 910원", "커피 4500원", "택시 9000원", "오늘기록", "수정 01번 날짜 어제"]) await send("a", seed);
  const asked = await send("b", "수정 02번 금액 0"), again = await send("b", "지금 수정 02번 금액 0"), answer = await send("a", "삭제 02번");
  eq([asked.nlu, /택시/.test(again.text), head(answer), names()], ["clarify", false, NOT_SURE, ["생수 910", "커피 4500", "택시 9000"]], "값을 다시 묻는 답 뒤의 다른 분");
});
// 웹에서 다른 날로 옮긴 기록은 옮긴 날과 번호를 적고, 두 날에서 같은 기록을 봤으면 한 번만 적는다.
await stage(async ({ send }, fx) => {
  for (const seed of ["생수 910원", "커피 4500원", "12월 23일 저녁 5000원", "오늘기록", "어제기록"]) await send("a", seed);
  Object.assign(fx.db.transactions.find((row) => row.memo === "생수"), { transaction_date: "2026-12-23" });
  eq(bareReply((await send("a", "삭제 01번")).text).split("\n").slice(0, 4), ["앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요.", "오늘 01번: 커피 · 4,500원", "앞서 본 12월 23일 01번: 저녁 · 5,000원 (지금 02번)", "앞서 본 오늘 01번: 생수 · 910원 (지금 12월 23일 01번)"], "웹에서 옮긴 기록의 지금 자리");
  await send("a", "오늘기록"); await send("a", "어제기록");
  eq(head(await send("a", "01번 4500원 삭제")), "🗑️ 01번 기록을 삭제했어요.", "금액을 적은 말은 다른 날 목록 뒤에도 오늘의 번호다");
});
await stage(async ({ send }) => {
  for (const seed of ["생수 910원", "커피 4500원", "오늘기록", "수정 01번 날짜 어제", "어제기록"]) await send("a", seed);
  eq(bareReply((await send("a", "삭제 01번")).text).split("\n"), ["앞서 12월 23일 기록의 번호를 봐서 어느 날의 01번인지 몰라 아직 지우지 않았어요.", "오늘 01번: 커피 · 4,500원", "앞서 본 12월 23일 01번: 생수 · 910원", "맞는 쪽을 ‘12월 23일 삭제 01번’ 또는 ‘오늘 삭제 01번’처럼 보내 주세요."], "두 날에서 본 같은 기록은 한 번만 적는다");
});
// 1:1 에서 물은 답은 가계부를 바꾼 뒤에는 쓰이지 않는다.
for (const [asked, said] of [["삭제 01번", "지금 삭제 01번"], ["지금 삭제 01번", "지금 삭제 01번"], ["지금 수정 01번 금액 7000", "지금 수정 01번 금액 7000"]]) await stage(async ({ send, names }) => {
  for (const seed of ["생수 910원", "12월 23일 저녁 5000원", "어제기록"]) await send("a 1:1", seed);
  await send("b", "택시 910원"); await send("a", "오늘기록"); await send("a 1:1", asked);
  const other = /(\d)\. 이 방의 공동 가계부/.exec((await send("a 1:1", "가계부 전환")).text)?.[1]; await send("a 1:1", `가계부 선택 ${other}`); const answer = await send("a 1:1", said);
  eq([answer.nlu, bareReply(answer.text).split("\n").slice(0, 2), names()], ["clarify", [`지금 01번이 어느 기록인지 확인해 주세요. 아직 ${said.includes("삭제") ? "지우지" : "고치지"} 않았어요.`, "지금 01번: 택시 · 910원"], ["생수 910", "저녁 5000", "택시 910"]], `가계부를 바꾼 뒤 ‘${said}’(앞말 ${asked})`);
});
// 자정을 넘기면 ‘지금 01번’ 은 새 날의 번호다.
await stage(async ({ send, names }, fx) => {
  for (const seed of ["생수 910원", "커피 4500원"]) await send("a", seed);
  fx.db.transactions.push({ ...fx.db.transactions.at(-1), id: "next-day-1", memo: "택시", amount: 910, transaction_date: "2026-12-25" });
  const night = Date.parse("2026-12-24T14:59:30Z"); globalThis.__AB_QA_FIXED_NOW_MS = night; await send("a", "지금 삭제 01번", { wait: 1 });
  const answer = await send("a", "지금 삭제 01번", { wait: 60_000 });
  eq([answer.nlu, /지금 01번: 택시/.test(bareReply(answer.text)), names()], ["clarify", true, ["생수 910", "커피 4500", "택시 910"]], "자정 뒤의 같은 말");
});
// 답에서 줄인 번호는 보이지 않은 번호다: 앞서 본 기록을 그대로 기억한다.
await stage(async ({ send }, fx) => {
  for (const seed of ["생수 910원", "커피 4500원", "택시 9000원", "오늘기록", "수정 01번 날짜 어제"]) await send("a", seed);
  const base = fx.db.transactions.find((row) => row.memo === "택시"), from = Date.parse(base.created_at);
  for (let n = 0; n < 20; n += 1) fx.db.transactions.push({ ...base, id: `snack-${n}`, memo: "간식", raw_text: "간식", amount: 1000 + n, created_at: new Date(from + (n + 1) * 1000).toISOString() });
  const list = await send("a", "오늘기록"); eq([/외 2건\(01~02번\)/.test(list.text), /03번 간식/.test(list.text)], [true, true], "앞의 두 건을 줄인 목록");
  eq([head(await send("a", "수정 02번 금액 6000")), head(await send("a", "수정 03번 금액 6000"))], ["그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 고치지 않았어요.", "✅ 03번 금액을 6,000원으로 변경했어요."], "줄인 번호는 묻고 보인 번호는 묻지 않는다");
});
// 4초를 넘겨 늦은 답 안내가 나간 요청과 오류 답이 나간 요청의 번호는 본 번호가 아니다.
for (const [name, env, hook] of [["늦은 답", { KAKAO_RESPONSE_BUDGET_MS: "200" }, async (request) => { if (request.method === "GET" && /transaction_date=eq/.test(decodeURIComponent(request.url.search))) await new Promise((done) => setTimeout(done, 450)); return null; }], ["제때 나간 답", {}, null]]) await stage(async ({ send, names }, fx) => {
  for (const seed of ["생수 910원", "커피 4500원", "택시 9000원", "오늘기록", "수정 01번 날짜 어제"]) await send("a", seed);
  const kept = { ...fx.env }; Object.assign(fx.env, env); const list = await send("a", "오늘기록", { hook }); Object.assign(fx.env, { KAKAO_RESPONSE_BUDGET_MS: kept.KAKAO_RESPONSE_BUDGET_MS });
  const late = !!hook; eq(/🧾/.test(list.text), !late, `${name}: 목록이 보였는가`);
  eq([head(await send("a", "삭제 02번")), names().length], late ? [NOT_SURE, 3] : ["🗑️ 02번 기록을 삭제했어요.", 2], `${name} 뒤의 번호`);
});

// ── 4. 기억의 범위 ──
const NOW = 1_800_000_000_000, rows = (...ids) => ids.map((id) => ({ id, amount: 1000 })), A = { room: "r1", userKey: "a", householdId: "h1" }, B = { ...A, userKey: "b" }, OLD = "2026-12-23";
const realNow = Date.now, clock = (ms) => { Date.now = () => ms; };
const ask = (who, more) => kakaoShownMismatchV229191(who, { date: DAY, seq: 1, rows: rows("y", "z"), now: NOW + 5000, ...more });
const fresh = () => { globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191.clear(); clock(NOW); };
try {
fresh(); rememberKakaoShownListV229191(A, DAY, rows("x", "y", "z"));
eq(ask(A), { id: "x", seq: 0 }, "본 번호의 기록이 없어졌다");
eq(ask(A, { seq: 2 }), { id: "y", seq: 1 }, "본 번호의 기록이 다른 번호에 있다");
eq(ask(B), { id: "x", seq: 0 }, "단톡방의 번호는 함께 본다");
for (const [name, other] of [["다른 방", { ...A, room: "r2" }], ["1:1", { ...A, room: "" }], ["다른 가계부", { ...A, householdId: "h2" }]]) eq(ask(other), null, `${name}의 기억은 따로다`);
eq([ask(A, { rows: rows("x", "y") }), ask(A, { rows: [] }), ask(A, { seq: 9 })], [null, null, null], "그대로인 번호·둘 다 없는 번호·본 적 없는 번호");
eq([ask(A, { now: NOW + 599_999 }) !== null, ask(A, { now: NOW + 600_001 })], [true, null], "10분까지만 기억한다");
eq([ask(A, { seq: 2, amount: 1000 }), ask(A, { seq: 2, amount: 2000 }), ask(A, { amount: 1000 })], [{ id: "y", seq: 1 }, null, null], "금액을 적은 말은 앞서 본 기록이 그 금액으로 다른 번호에 있을 때만");
// 다른 분이 지운 답: 20초 동안은 앞서 본 기록으로 보고, 금액을 적은 말은 그 번호에서 지운 금액과 같으면 10분 동안 묻는다.
fresh(); rememberKakaoShownListV229191(A, DAY, rows("x", "y", "z")); clock(NOW + 1000); rememberKakaoShownNumberV229191(B, DAY, 1, { id: "y" }, { id: "x", amount: 1000 });
eq([ask(A), ask(A, { now: NOW + 22_000 }), ask(B)], [{ id: "x", seq: 0 }, null, null], "다른 분이 지운 답 뒤 20초");
eq([ask(A, { amount: 1000, now: NOW + 500_000 }), ask(B, { amount: 1000, now: NOW + 500_000 }), ask(A, { amount: 2000 })], [{ id: "x", seq: 0 }, { id: "x", seq: 0 }, null], "지운 금액을 적은 말은 10분 동안 묻는다");
rememberKakaoShownListV229191(A, DAY, rows("y", "z")); eq(ask(A, { amount: 1000 }), null, "목록을 다시 보면 묻지 않는다");
// 다른 날
fresh(); rememberKakaoShownListV229191(A, OLD, rows("p"));
eq([ask(A, { bare: true }), ask(A), ask(A, { bare: true, seq: 2 }), ask(B, { bare: true })], [{ day: OLD, id: "p", same: null }, null, null, { day: OLD, id: "p", same: null }], "다른 날 목록 뒤의 번호는 날짜 없는 말만 묻는다");
eq(ask(A, { bare: true, rows: rows("p", "z") }), null, "다른 날에 본 기록이 지금 그 번호면 묻지 않는다");
rememberKakaoShownListV229191(A, DAY, rows("x", "y")); rememberKakaoShownListV229191(A, OLD, rows("p"));
eq([ask(A, { bare: true }), ask(A, { bare: true, rows: rows("p", "x") })], [{ day: OLD, id: "p", same: { id: "x", seq: 0 } }, { id: "x", seq: 2 }], "다른 날 물음도 같은 날의 어긋남을 함께 알린다");
fresh(); rememberKakaoShownListV229191(A, OLD, rows("p")); rememberKakaoShownListV229191(B, DAY, rows("y"));
eq([ask(A, { bare: true })?.day, ask(B, { bare: true })], [OLD, null], "마지막으로 본 날은 사람마다 따로다");
// 줄인 목록: 보인 번호만 새로 적고 줄인 번호는 앞서 본 그대로 둔다.
fresh(); rememberKakaoShownListV229191(A, DAY, rows("x", "y", "z")); rememberKakaoShownListV229191(A, DAY, rows("y", "z", "v"), 2);
eq([ask(A, { rows: rows("y", "z", "v") }), ask(A, { seq: 2, rows: rows("y", "z", "v") }), ask(A, { seq: 3, rows: rows("y", "z", "v") }), ask(A, { seq: 3, rows: rows("y", "v", "w") })], [{ id: "x", seq: 0 }, { id: "y", seq: 1 }, null, { id: "v", seq: 2 }], "앞의 둘을 줄인 목록");
// 수정 창에서 지운 기록
fresh(); rememberKakaoShownListV229191(A, DAY, rows("x", "y", "z")); rememberKakaoShownDeletedV229191(A, DAY, 1, { id: "x", amount: 1000 });
eq([ask(A), ask(B), ask(B, { now: NOW + 21_000 }), ask(A, { rows: rows("z") }), ask(A, { amount: 1000 })], [null, { id: "x", seq: 0 }, null, { id: "y", seq: 0 }, { id: "x", seq: 0 }], "수정 창에서 지운 번호는 다음 번호의 기록이 이어받는다");
rememberKakaoShownDeletedV229191(A, DAY, 3, { id: "z" }); eq([ask(A, { seq: 3, rows: rows("y", "w", "v") }), ask(B, { seq: 3, rows: rows("y", "z", "v") })], [null, { id: "z", seq: 2 }], "다음 번호를 본 적이 없으면 비운다");
fresh(); rememberKakaoShownListV229191(A, DAY, rows("x", "y")); clock(NOW + 600_000); rememberKakaoShownDeletedV229191(A, DAY, 1, { id: "x" }); eq(ask(A, { now: NOW + 600_001, rows: rows("v") }), null, "10분 지난 다음 번호는 쓰지 않는다");
fresh(); rememberKakaoShownListV229191(A, DAY, rows("x", "y", "z", "w", "u")); for (const id of ["x", "y", "z", "w"]) rememberKakaoShownDeletedV229191(A, DAY, 1, { id });
eq([ask(A, { rows: rows("u") }), ask(A, { rows: rows("v") }), ask(A, { seq: 2, rows: rows("u", "v") })], [null, { id: "u", seq: 0 }, { id: "y", seq: 0 }], "창에서 네 번 지우면 지운 것을 건너 이어받는다");
fresh(); rememberKakaoShownListV229191(A, DAY, rows("x", "y", "z")); rememberKakaoShownDeletedV229191(A, DAY, 1, { id: "x" }); rememberKakaoShownDeletedV229191(A, DAY, 1, { id: "y" }); rememberKakaoShownNumberV229191(A, DAY, 2, { id: "y" }); rememberKakaoShownDeletedV229191(A, DAY, 1, { id: "z" });
eq(ask(A, { rows: rows("v") }), { id: "y", seq: 0 }, "되살린 기록이 이어받는다");
fresh(); rememberKakaoShownListV229191(A, DAY, rows("x", "y")); rememberKakaoShownNumberV229191(A, DAY, 1, { id: "y" }, { id: "x" }); rememberKakaoShownListV229191(A, DAY, rows("z", "x")); rememberKakaoShownDeletedV229191(A, DAY, 1, { id: "z" });
eq(ask(A, { rows: rows("v") }), { id: "x", seq: 0 }, "목록을 다시 보면 지운 기록을 새로 센다");
fresh(); rememberKakaoShownListV229191(A, OLD, rows("p")); rememberKakaoShownDeletedV229191(A, OLD, 1, { id: "p" }); eq(ask(A, { bare: true }), null, "이어받은 기록을 모르는 다른 날 번호");
// 물은 답에 보인 기록: 물은 사람·대화·가계부·날짜·번호·기록이 모두 같고 10분 안일 때만이다. 본 번호의 기억은 그대로다.
fresh(); rememberKakaoShownListV229191(A, DAY, rows("x", "y")); rememberKakaoAskedNumberV229191(A, DAY, 1, { id: "y" });
const same = (who, date = DAY, seq = 1, id = "y", now = NOW + 5000) => kakaoAskedSameV229191(who, date, seq, id ? { id } : null, now);
eq([same(A), same(A, DAY, 1, "y", NOW + 599_999)], [true, true], "물은 답에 보인 기록");
eq([same(B), same({ ...A, room: "r2" }), same({ ...A, room: "" }), same({ ...A, householdId: "h2" }), same(A, OLD), same(A, DAY, 2), same(A, DAY, 1, "z"), same(A, DAY, 1, ""), same(A, DAY, 1, "y", NOW + 600_001)], Array(9).fill(false), "하나라도 다르면 아니다");
eq(ask(A), { id: "x", seq: 0 }, "물은 답은 본 번호의 기억을 바꾸지 않는다");
rememberKakaoAskedNumberV229191(A, DAY, 1, { id: "z" }); eq([same(A), same(A, DAY, 1, "z")], [false, true], "다시 물으면 나중에 보인 기록이다");
// 크기와 내용
fresh(); for (let at = 0; at < 320; at += 1) rememberKakaoShownListV229191({ room: `r${at}`, userKey: "a", householdId: "h" }, DAY, rows("x"));
const big = (n) => ({ room: "r319", userKey: `u${n}`, householdId: "h" });
for (let at = 0; at < 80; at += 1) { rememberKakaoShownListV229191(big(at), `2026-11-${String(at % 28 + 1).padStart(2, "0")}`, Array.from({ length: 200 }, (_, n) => ({ id: `t${n}`, memo: "비밀", amount: 7 }))); rememberKakaoAskedNumberV229191(big(at), DAY, 1, { id: "x", memo: "비밀" }); }
for (let at = 0; at < 10_000; at += 1) rememberKakaoShownNumberV229191(big(1), DAY, 1, { id: "x" }, { id: `g${at}`, memo: "비밀", amount: 7 });
const memory = globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191, last = memory.get("room:r319|h");
eq([memory.size, last.days.size, last.looked.size, last.asked.size, Math.max(...[...last.days.values()].map((day) => day.size)), last.days.get(DAY).gone.size], [300, 3, 30, 60, 99, 99], "기억의 크기가 정해져 있다");
eq(JSON.stringify([[...last.days.values()].map((day) => [...day.values()]), [...last.asked.values()]]).includes("비밀"), false, "내용은 기억하지 않는다");
fresh(); rememberKakaoShownListV229191(A, "", rows("x")); rememberKakaoShownNumberV229191(A, DAY, 0, { id: "x" }); rememberKakaoShownNumberV229191(A, DAY, 100, { id: "x" }); rememberKakaoShownNumberV229191(A, "", 1, { id: "x" }); rememberKakaoAskedNumberV229191(A, DAY, 1, null); rememberKakaoShownDeletedV229191(A, "", 1, { id: "x" });
eq(memory.size, 0, "날짜나 번호나 기록이 없는 것은 기억하지 않는다");
// 요청의 자리가 있으면 답을 돌려줄 때 적는다. 보내지 않은 답이면 버린다.
for (const sent of [true, false]) { fresh(); const env = { __AB_KAKAO_REQUEST: {} }, who = { ...A, request: env.__AB_KAKAO_REQUEST }; rememberKakaoShownListV229191(who, DAY, rows("x", "y")); rememberKakaoShownNumberV229191(who, DAY, 3, { id: "w" }); rememberKakaoAskedNumberV229191(who, DAY, 1, { id: "y" }); rememberKakaoShownDeletedV229191(who, DAY, 2, { id: "y" }); const before = memory.size; settleKakaoShownV229191(env, sent); settleKakaoShownV229191(env, true); eq([before, memory.size, same(A)], [0, sent ? 1 : 0, sent], `${sent ? "보낸" : "보내지 않은"} 답의 번호`); }
settleKakaoShownV229191({}); settleKakaoShownV229191();
} finally { Date.now = realNow; globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191.clear(); }

// ── 5. 카드 명세서 ──
const HEAD = "이용일,가맹점,", LINE = "2026-12-24,테스트상점,";
const readRows = (text, options = {}) => { const out = parseFlexibleImportRecords(text, "house-home", "user-bin", { source: "my_import", ...options }); return out.accepted.map(({ row }) => `${row.type === "income" ? "+" : ""}${row.amount}${row._import_needs_confirmation ? "?" : ""}`).join(" / ") || `x ${out.rejected.map((item) => item.reason_code).join(",")}`; };
// ‘제목 | 줄 | … ⇒ 저장할 금액’ — + 는 수입, ? 는 확인할 줄(미리 고르지 않는다), x 는 저장 후보가 아닌 줄.
const statements = String.raw`
# 앞 판(V22.9.190)이 맞게 읽던 표는 그대로다
입금액(캐시백),출금액,이용금액 | 1500,0,120000 ⇒ +1500
입금액,출금액,캐시백금액 | 0,12000,120 ⇒ 12000
캐시백금액,입금액,출금액 | 120,0,12000 ⇒ 12000
포인트입금액,출금액 | 1500,0 ⇒ +1500
결제금액(부가세 별도),수수료금액 | 100000,800 ⇒ 100000
Amount (excl. VAT),Fee Amount | 12000,300 ⇒ 12000
승인금액(해외),청구금액(원),통화 | 120000,0,KRW ⇒ 120000
승인금액(해외),청구금액(원),통화 | 120000,-,KRW ⇒ 120000
이용금액,승인상태 | 12000,취소요청 거절 ⇒ 12000
Amount,Status | 12000,Refund declined ⇒ 12000
청구금액,할인금액 | 10500,1500 ⇒ 10500
이용금액,할인금액,청구금액 | 12000,1500,10500 ⇒ 12000
할인후금액,이용금액 | 10500,12000 ⇒ 10500
부가세포함금액,비고 | 11000, ⇒ 11000
승인금액,통화,원화금액 | 12000,KRW,12000 ⇒ 12000
승인금액,통화,원화금액 | 12000,KRW,11000 ⇒ 12000
승인금액,원화금액 | 12000,12000 ⇒ 12000
이용금액(원),해외이용금액($) | 29000,20.15 ⇒ 29000
해외이용금액,이용금액(원) | 20,29000 ⇒ 29000
금액(₩),금액($) | 12000,8 ⇒ 12000
이용금액(USD),이용금액(원) | 20,29000 ⇒ 29000
해외승인금액,승인금액 | 15000,0 ⇒ 15000
해외이용금액,국내이용금액 | 15000, ⇒ 15000
이용금액(해외),이용금액(국내) | 15000,0 ⇒ 15000
이용금액(원/$) | 12000 ⇒ 12000
이용금액 (단위: 원/$) | 12000 ⇒ 12000
수수료금액,출금액 | 500, ⇒ 500
수수료금액,출금액 | 500,10000 ⇒ 10000
수수료금액(원),출금액 | 500,10000 ⇒ 10000
수수료금액,이용금액 | 500,0 ⇒ 500
이용/취소금액,청구금액 | 12000,6000 ⇒ 12000
승인금액,승인/취소일자 | 12000,2026-12-24 ⇒ 12000
금액 | -12000 | -9000 | 8000 ⇒ 12000 / 9000 / +8000
Subtotal,Tax,Total | 10000,1000,11000 ⇒ 10000
# 낸 돈이 아닌 칸을 골랐던 표
할인금액,청구금액 | 1500,10500 ⇒ 10500
할인금액,청구금액 | 0,10500 ⇒ 10500
할인금액,청구금액 | 1500,0 ⇒ 1500?
청구금액(원),할인금액(원) | 10500,1500 ⇒ 10500
청구금액,할인금액(원) | 10500,1500 ⇒ 10500
할인금액,이용금액,청구금액 | 1500,12000,10500 ⇒ 12000?
할인금액,이용금액,청구금액 | 1500,12000,12000 ⇒ 12000
할인금액,포인트금액,이용금액 | 100,200,12000 ⇒ 12000
할인금액,수수료금액,출금액 | 100,500, ⇒ 500
할인금액,이용금액(해외) | 100,12000 ⇒ 12000?
할인금액,청구금액 | 1500,12.5 ⇒ 1500?
할인금액,청구금액 | -1500,-10500 ⇒ +10500?
봉사료금액,부가세금액,합계금액 | 500,1000,11500 ⇒ 11500
이용금액(원),수수료금액(원) | 10000,500 ⇒ 10000
수수료금액,이용금액,청구금액 | 500,10000,10500 ⇒ 10000?
취소금액,이용금액 | 0,50000 ⇒ 50000
취소금액,이용금액 | 50000,0 ⇒ 50000?
Tax Amount,Total | 1000,11000 ⇒ 11000
# 외국 돈을 골랐던 표
통화,승인금액,원화금액 | USD,100,145000 ⇒ 145000
통화,승인금액,원화금액 | ,100,145000 ⇒ 100?
통화,현지금액,이용금액 | ,20,29000 ⇒ 29000?
이용금액,비고 | 5000,승인취소 ⇒ 5000?
통화,해외승인금액,원화금액 | USD,100,145000 ⇒ 145000
통화,승인금액,원화금액 | USD,100, ⇒ x ambiguous_amount
통화,승인금액,원화금액 | USD,100,0 ⇒ 100?
통화,할인금액,이용금액 | USD,10,100 ⇒ x ambiguous_amount
해외승인금액,원화금액 | 100,145000 ⇒ 145000
승인금액,원화금액 | 100,145000 ⇒ 100?
승인금액(VND),원화금액 | 35000,1890 ⇒ 1890
이용금액(VND),해외이용금액(단위:원) | 35000,1890 ⇒ 1890
현지금액,이용금액 | 20,29000 ⇒ 29000?
현지금액,이용금액 | 20.15,29000 ⇒ 29000?
현지금액,원화금액 | 20.15,29000 ⇒ 29000
현지금액,청구금액 | 20,0 ⇒ 20?
현지금액,청구금액,통화 | 20000,0,KRW ⇒ 20000
이용금액($),이용금액 | 20, ⇒ x ambiguous_amount
이용금액($),이용금액 | 0.00,29000 ⇒ 29000
이용금액($),통화 | 12000,KRW ⇒ 12000
금액($) | 12 ⇒ x ambiguous_amount
이용금액(원/$),통화 | 12,USD ⇒ x ambiguous_amount
해외승인금액,승인금액 | 12,15000 ⇒ 15000?
해외승인금액,승인금액 | 15000,15000 ⇒ 15000
해외승인금액,승인금액,통화 | 15000,14000,KRW ⇒ 15000?
해외이용금액,이용금액 | 0,15000 ⇒ 15000
수수료금액($),출금액 | 5, ⇒ x ambiguous_amount
해외금액,금액 | -5,12000 | -7,9000 | -3,8000 ⇒ 12000? / 9000? / 8000?
할인금액,금액 | -500,12000 | -700,9000 | -300,8000 ⇒ 12000 / 9000 / 8000
할인금액,금액 | 500,-12000 | 700,-9000 | 300,8000 ⇒ 12000 / 9000 / +8000
할인금액,결제금액 | -500,12000 | -700,9000 | -300,8000 ⇒ 12000 / 9000 / 8000
# 취소를 알리는 칸
승인금액,승인상태 | 50000,승인취소 ⇒ 50000?
승인금액,승인상태 | 50000,정상 ⇒ 50000
승인금액,취소여부 | 50000,Y ⇒ 50000?
승인금액,취소여부 | 50000,N ⇒ 50000
승인금액,Status | 50000,Refunded ⇒ 50000?
승인금액,취소금액 | 50000,50000 ⇒ 50000?
승인금액,취소금액 | 50000,0 ⇒ 50000
승인금액,취소일자 | 50000,2026-12-25 ⇒ 50000?
승인금액,취소일자 | 50000,- ⇒ 50000
승인금액,승인/취소 | 50000,취소 ⇒ 50000?
승인금액,승인/취소 | 50000,승인 ⇒ 50000
승인금액,상태 | -50000,취소 ⇒ +50000?
`.split("\n").filter((line) => line && !line.startsWith("#")).map((line) => line.split(" ⇒ "));
await withClock("2026-12-26", async () => {
  for (const [table, want] of statements) { const [head, ...lines] = table.split(" | "); eq(readRows(`${HEAD}${head}\n${lines.map((line, index) => `2026-12-${24 - index},테스트상점,${line}`).join("\n")}`), want, `명세서 ${table}`); }
  // 낸 돈이 아닌 금액 열은 낱말마다 앞에 두고 본다(왼쪽의 값이 먼저였다).
  for (const word of ["할인", "적립", "포인트", "쿠폰", "마일리지", "캐시백", "페이백", "리워드", "혜택", "차감", "감면", "부가세", "부가가치세", "세액", "세금", "봉사료", "수수료", "취소", "부분취소", "환불", "누적", "한도", "잔여", "VAT"]) eq(readRows(`${HEAD}${word}금액,이용금액\n${LINE}120,12000`), /취소$/.test(word) ? "12000?" : "12000", `${word}금액은 낸 돈이 아니다`);
  for (const word of ["Discount", "Points", "Reward", "Cashback", "Cash back", "Coupon", "VAT", "Tax", "Fee", "Refund", "Cancelled", "discount_", "discount"]) eq(readRows(`${HEAD}${word}${word === "discount" ? "Amount" : " Amount"},Amount\n${LINE}120,12000`), "12000", `${word} Amount`);
  for (const code of ["$", "＄", "€", "￡", "¥", "CNY", "RMB", "GBP", "HKD", "TWD", "THB", "VND", "PHP", "SGD", "AUD", "CAD", "CHF", "IDR", "MYR", "KHR", "위안", "파운드", "바트", "프랑", "페소", "루피", "엔", "동", "단위:엔"]) { eq(readRows(`${HEAD}이용금액(${code}),청구금액(원)\n${LINE}100,19000`), "19000", `이용금액(${code}) 옆의 원화 금액`); eq(readRows(`${HEAD}이용금액(${code}),이용금액\n${LINE}100,19000`), "19000?", `이용금액(${code}) 옆의 표시 없는 금액`); }
  for (const won of ["(원)", "( 원 )", "（원）", "[원]", "(단위:원)", "(단위: 원)", "(원화)", "(KRW)", "(₩)", "(￦)"]) eq(readRows(`${HEAD}해외승인금액${won},이용금액(VND)\n${LINE}1890,35000`), "1890", `해외승인금액${won} 은 원화다`);
  // 여러 줄 — 줄마다 따로 본다.
  eq(readRows(`${HEAD}이용금액,할인금액,승인상태\n${LINE}12000,1000,정상\n${LINE}13000,0,취소\n2026-12-23,테스트가게,9000,,정상`), "12000 / 13000? / 9000", "취소인 줄만 확인할 줄");
  const why = (head, line) => parseFlexibleImportRecords(`${HEAD}${head}\n${LINE}${line}`, "house-home", "user-bin", { source: "my_import" }).accepted[0]?.warnings;
  eq([why("승인금액,취소여부", "50000,Y"), why("할인금액,이용금액,청구금액", "1500,12000,10500"), why("할인금액,청구금액", "1500,0"), why("현지금액,이용금액", "20,29000"), why("할인금액,청구금액", "1500,10500")], [["취소 거래입니다. 원거래·취소 금액과 구분을 확인한 뒤 직접 선택하세요."], ["낸 돈으로 볼 금액 열이 둘 이상이라 앞의 값을 넣었습니다. 확인 후 저장하세요."], ["할인·적립·세금처럼 낸 돈이 아닐 수 있는 금액 열입니다. 확인 후 저장하세요."], ["외화로 결제한 금액일 수 있어 원화 금액인지 확인이 필요합니다. 확인 후 저장하세요."], []], "확인할 줄의 까닭");
  // 사용자가 직접 연결한 열은 그대로 따른다.
  const link = (field, index) => ({ mappingDelta: [{ section: 1, column_index: index, field }] }), table = `${HEAD}할인금액,청구금액,비고\n${LINE}1500,10500,메모`;
  const three = `${HEAD}할인금액,포인트금액,이용금액\n${LINE}100,200,12000`, won = `${HEAD}현지금액,원화금액\n${LINE}20,29000`;
  eq([readRows(table), readRows(table, link("ignore", 3)), readRows(table, link("ignore", 2)), readRows(three, link("ignore", 2)), readRows(three, { mappingDelta: [["expense", 2], ["ignore", 3], ["ignore", 4]].flatMap(([field, index]) => link(field, index).mappingDelta) }), readRows(won, link("ignore", 3)), readRows(`${HEAD}이용금액,취소여부\n${LINE}50000,Y`, link("ignore", 3))], ["10500", "1500", "10500", "12000", "100", "20", "50000"], "직접 연결한 열");
  // 이 앱이 내보낸 백업은 다시 보지 않는다.
  const backup = "날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID\n2026-12-24,지출,1500,식비,승인취소,현금,,,r1"; eq(readRows(backup), "1500", "백업 표");
  // 표시가 없는 보통 제목만 있는 표는 어느 칸 차례로도 운영판이 고른 칸 그대로다(확인할 줄로도 바꾸지 않는다).
  const plain = ["승인금액", "결제금액", "이용금액", "청구금액", "합계금액", "입금액", "출금액", "이용금액(원)", "Amount", "Debit"];
  for (const first of plain) for (const second of plain) if (first !== second) eq(/\?/.test(readRows(`${HEAD}${first},${second}\n${LINE}12000,`)), false, `보통 제목 ${first},${second}`);
});
const col = (header) => { const { role, mark, cancel } = importStatementColumnV229191(header); return [role, mark, cancel].join("/"); };
for (const [header, want] of [["할인금액", "aside//"], ["할인후금액", "//"], ["할인된금액", "//"], ["할인 전 금액", "//"], ["할인전체금액", "aside//"], ["부가세포함금액", "//"], ["결제금액(부가세 별도)", "//"], ["공급가액(부가세 제외)", "//"], ["입금액(캐시백)", "//"], ["캐시백입금액", "//"], ["포인트 지출", "//"], ["과세금액", "//"], ["세금계산서금액", "//"], ["Net amount after discount", "//"], ["Amount incl. VAT", "//"], ["Taxi fare", "//"], ["Appointment", "//"], ["수수료(해외)", "fee/abroad/"], ["수수료포함금액", "//"], ["Coffee", "//"], ["금액(원)", "/won/"], ["금액(원/$)", "//"], ["결제금액($/원)", "//"], ["지원금액", "//"], ["엔터금액", "//"], ["금액(엔)", "/foreign/"], ["이동금액", "//"], ["(할인금액)", "aside//"], ["승인상태", "//status"], ["상태(승인/취소)", "//status"], ["취소여부", "aside//cancel"], ["승인/취소", "//cancel"], ["취소금액", "aside//when"], ["승인취소일자", "//"], ["취소수수료", "aside//"], ["Order Status", "//status"], ["Refunded", "aside//cancel"], ["", "//"]]) eq(col(header), want, `열 이름 ${header}`);
const every = (kind, want, list) => { for (const value of list) eq(importCanceledCellV229191(kind, value), want, `${kind || "보통"} 칸 ‘${value}’`); };
every("status", true, ["취소", "승인취소", "승인 취소", "결제취소", "매입 취소", "취소완료", "취소 완료", "취소처리완료", "환불", "환불완료", "환불처리", "반품", "반품완료", "부분취소", "전체취소", "취소전표", "취소됨", "취소승인", "(취소)", "승인(취소)", "취소완료(취소가능기간 지남)", "승인취소(환불불가 수수료 제외)", "취소[취소불가]", "Canceled", "Cancelled", "CANCELED", "Refunded", "Partially refunded", "Voided", "Refund completed", "Refunded (non-refundable fee)"]);
every("status", false, ["", "정상", "승인", "취소요청", "취소 요청 거절", "취소거절", "취소거부", "취소실패", "취소가능", "취소불가", "취소전", "취소 안함", "취소없음", "취소되지 않음", "취소 0원", "미취소", "취소기한 지남", "환불불가", "환불요청", "환불 처리중", "환불예정", "반품신청가능", "반품접수", "정상(취소불가)", "승인(취소가능)", "승인(부분취소 0원)", "Refund declined", "Cancellation denied", "Refund pending", "Not refundable", "Refundable", "not canceled", "no refund", "Avoided", "Y"]);
every("cancel", true, ["y", "Y", "Yes", "예", "네", "여", "O", "○", "●", "TRUE", "1", "취소", "부분취소"]); every("cancel", false, ["", " ", "N", "0", "부", "아니오", "승인", "취소 안함"]);
every("when", true, ["2026-12-25", "50000", "3,000원"]); every("when", false, ["", "-", "0", "0원", "0000-00-00"]); every("", false, ["취소", "Y"]);

// 가져오기 화면에서 미리 골라진 줄만 그대로 저장했을 때의 결과까지 본다(미리보기 → 저장).
const OWNER = "11111111-1111-4111-8111-111111111111", SITE = "https://malhaebook.com";
await withClock("2026-12-26", async () => {
  const fx = await createV2265QaFixture();
  try {
    for (const [key, list] of Object.entries(fx.db)) if (Array.isArray(list)) fx.db[key] = JSON.parse(JSON.stringify(list).replaceAll("user-bin", OWNER));
    fx.db.__import_rpc_available = true;
    const cookie = await fx.cookieFor(OWNER), had = new Set(fx.db.transactions.map((row) => row.id));
    const send = async (fields) => (await worker.fetch(new Request(SITE + "/my/import", { method: "POST", headers: { cookie, origin: SITE, "sec-fetch-site": "same-origin", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) }), fx.env, { waitUntil() {} })).text();
    const text = [`${HEAD}할인금액,이용금액,청구금액,승인상태`, "2026-12-24,하늘문구,1500,12000,12000,정상", "2026-12-23,바다서점,1500,20000,18500,정상", "2026-12-22,나무식당,0,50000,50000,승인취소", "2026-12-21,구름빵집,0,7000,7000,취소요청 거절"].join("\n");
    const page = await send({ household_id: "house-home", month: "2026-12", csv_text: text, skip_duplicates: "1" }), token = /name="import_token" value="([^"]+)"/.exec(page)?.[1] || "";
    const boxes = [...page.matchAll(/<input[^>]*name="selected_rows"[^>]*>/g)].map(([tag]) => [/value="([^"]*)"/.exec(tag)?.[1], /\schecked(?:\s|=|>)/.test(tag)]);
    eq([!!token, boxes.length, boxes.filter(([, on]) => on).length, ["취소 거래입니다", "낸 돈으로 볼 금액 열이 둘 이상이라"].map((part) => page.includes(part))], [true, 4, 2, [true, true]], "가져오기 화면의 네 줄 가운데 미리 골라진 것은 둘");
    await send([["import_action", "commit"], ["import_token", token], ...boxes.filter(([, on]) => on).map(([value]) => ["selected_rows", value])]);
    eq(fx.db.transactions.filter((row) => !had.has(row.id)).map((row) => `${row.transaction_date} ${row.memo} ${row.amount} ${row.type}`).sort(), ["2026-12-21 구름빵집 7000 expense", "2026-12-24 하늘문구 12000 expense"], "그대로 저장한 줄");
  } finally { fx.restore(); }
});

finish();
