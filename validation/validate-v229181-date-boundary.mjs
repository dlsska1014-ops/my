// V22.9.181 R4 날짜 — 끝까지 읽지 못한 날짜로 저장하던 결함.
//  · 까닭: 공용 날짜 읽기(client/shared-input-parsers.js quickInputDate)가 달 말 뒤 숫자의 앞 두 자리를 날로 읽어 ‘지난달 25만원 학원비’ 가 지난달 25일, ‘2026년 12월 100일’ 이 10일로 저장됐고,
//    연도를 붙인 꼴을 못 읽으면 연도를 버려 ‘작년 12-31’ 이 올해 12월 31일, ‘11월 말일’ 이 이번 달 말일이 됐다. 여러 줄 글은 앞줄의 그 날짜가 아랫줄에 이어져 ‘지난달 25 커피 4500원’ 이 25원 기록이 됐다.
//  · 이제 날짜 말이 있는데 끝까지 읽지 못하면 날짜가 없는 것이고("" — explicitDateIntent 는 참), 카카오는 글 전체를 저장하지 않고 연·월·일을 적어 달라고 한다. 달력에 없는 날의 답은 예전 글 그대로다.
//  · 읽는 꼴은 넓히지 않았다 — 예전에 바르게 읽던 말은 같은 날·같은 메모로 저장된다(KEEP).
// 오프라인: 픽스처 + app.fetch, 시계 2026-12-21 12:00 KST. 바탕 코드(V22.9.180)에서는 막을 말의 단언이 대부분 실패한다.
import { explicitDateIntent, quickInputDate } from "../src/modules/client/shared-input-parsers.js";
import { MOBILE_HOME_JS_ASSET_PATH, MOBILE_HOME_SHELL_JS_ASSET_PATH } from "../src/modules/assets/asset-registry.js";
import { extractDate } from "../src/modules/nlu/date-payment.js";
import { parseFlexibleImportRecords } from "../src/modules/import/flexible-import-parser.js";
import { kakaoDeferredReply } from "../src/modules/kakao/request-guards.js";
import { parseMultipleTransactions } from "../src/modules/nlu/transaction-parser.js";
import { app, BASE, withClock } from "./lib-audit-v22934.mjs";
import { DAY, run, suite, WAYS } from "./lib-save-guard-v229181.mjs";

const { check, assert, show, finish } = suite("V22.9.181 날짜 경계(끝까지 읽지 못한 날짜로 저장하지 않음, 읽던 날짜는 그대로, 여러 줄·수정·예산·가져오기·늦은 답) 검사 통과");
const CUT = "날짜를 정확히 읽지 못해 저장하지 않았어요. 연도와 월, 일을 적어 주세요.\n예: 2026년 12월 18일 커피 4500원";
const CALENDAR = "달력에 없는 날짜여서 기록을 저장하지 않았어요. 날짜를 확인해 다시 보내 주세요. 연도 없는 M/D는 올해 날짜로 저장합니다.";
const textOf = (reply) => (reply?.template?.outputs || []).map((o) => o.simpleText?.text || [o.textCard?.title, o.textCard?.description].filter(Boolean).join("\n")).join("\n");
const inRoom = (text) => text.replace("예: ", "예: @말해가계부 ");

// ── 1. 공용 날짜 읽기: 날짜 말은 있는데("" 이고 intent 참) 읽지 않는 꼴 / 예전 그대로 읽는 꼴 / 날짜 말이 아닌 꼴 ───────────────
const UNREAD = [
  "지난달 25만원 학원비", "이번 달 20만원 식비", "다음달 200만원 월세", "지난달 3명 회식 9만원", "지난달 2인 점심 18000원", "저번 달 4개 빵 6000원", "지난달 2번 출구 택시 6000원", "지난달 7번가피자 18000원",
  "지난달 25,000원 학원비", "지난달 1.5만원 택시", "이달 3만원 커피", "담달 10만원 회비", "지지난달 30만원 여행", "저저번 달 2차 회식 50000원", "이번 달 100만원 저축", "지난달 3일치 약값 12000원", "지난달 25일간 주차 90000원", "이번달 12/20 택시 8000원",
  "2026년 12월 12000원 저녁", "2026년 12월 100일 커피 4500원", "2026-12-190 택시 8000원", "2026.12.1만원 택시", "작년 12-31 택시 8000원", "내년 1-1 월세 80만원", "2025년 12 월 10일 저녁 8000원", "2025 년 12월 10일 저녁 8000원", "작년도 12월 10일 저녁 9000원", "25 년 12월 10일 저녁 9000원",
  "11월 말일 커피 4500원", "1월 말일 월세 50만원", "작년 말일 커피 4500원", "2025년 12월 말일 회식 90000원", "작년 12월 말일 회식 90000원", "12월 1.5만원 택시", "12월 25,000원 학원비",
  // 달 바로 뒤에 다른 달·날 꼴이 오면 어느 달인지 정하지 않는다(예전: 12월 2일·1월 2일·12월 5일).
  "12월 2.5 커피 4500원", "12월 1/2 월세 50만원", "11월 12월 5일 커피 4500원", "2025년 12월 2.5 커피 4500원",
  "지난달 25에어컨 4500원", "이번 달 100에 적금 30만원",
];
const READ = [
  ["지난달 25일 커피", "2026-11-25"], ["지난달25일 커피", "2026-11-25"], ["지난달 25일자 카드", "2026-11-25"], ["지난달 5일에 택시", "2026-11-05"], ["이번 달 20일 식비", "2026-12-20"], ["다음달 1일부터 월세", "2027-01-01"], ["다음 달 1 월세", "2027-01-01"], ["지지난달 3일 회식", "2026-10-03"], ["이달 5일 점심", "2026-12-05"], ["담달 5일 회비", "2027-01-05"], ["지난달 25, 학원비", "2026-11-25"], ["지난달 25에 커피", "2026-11-25"], ["이번 달 5에 25만원 학원비", "2026-12-05"], ["2026년 12월 5에 커피", "2026-12-05"],
  ["지난달 말일 관리비", "2026-11-30"], ["말일 관리비", "2026-12-31"], ["12월 말일 월세", "2026-12-31"], ["올해 12월 말일 월세", "2026-12-31"], ["다음달 말일 카드값", "2027-01-31"], ["말일정산 회식", "2026-12-31"],
  ["작년 12/31 택시", "2025-12-31"], ["작년 12.31 택시", "2025-12-31"], ["작년 12월 31일 택시", "2025-12-31"], ["내년 1월 1일 월세", "2027-01-01"], ["올해 12-5 커피", "2026-12-05"], ["2026년 12 월 5일 커피", "2026-12-05"], ["2025년 12월 10일 저녁", "2025-12-10"], ["25년 12월 10일 저녁", ""],
  ["2026-12-19 커피", "2026-12-19"], ["2026-12-19에 커피", "2026-12-19"], ["2026.12.19토 커피", "2026-12-19"], ["2026-12-19T10:00 커피", "2026-12-19"], ["20261219 커피", "2026-12-19"], ["2026년 12월 10일 저녁", "2026-12-10"], ["2026년 12월 10일자 저녁", "2026-12-10"],
  ["12/20 커피", "2026-12-20"], ["12월 20일 커피", "2026-12-20"], ["12월 12/20 커피", "2026-12-20"], ["12월 모임 12/5 커피", "2026-12-05"], ["11월 관리비 12/5", "2026-12-05"], ["7/3 만원 커피", "2026-07-03"], ["12-5 커피", "2026-12-05"], ["어제 커피", "2026-12-20"], ["3일 전 커피", "2026-12-18"],
];
const NOT_DATE = ["지난달 관리비 12만원", "이번 달 오천원 커피", "지난달월급 300만원", "이번달 기록 5000원", "주말일정 회비 30000원", "주말일당 150000원", "연말일당 200000원", "말일당 5000원", "11월분 관리비 12만원", "콜라 1.5L 2800원", "내년 월세 50만원"];
await withClock(DAY, async () => {
  for (const text of UNREAD) check(() => { assert(quickInputDate(text, DAY) === "" && explicitDateIntent(text) === true && extractDate(text) === "", show([quickInputDate(text, DAY), explicitDateIntent(text), extractDate(text)])); }, `1 읽지 않음: ‘${text}’`);
  for (const [text, want] of READ) if (want) check(() => { const got = quickInputDate(text, DAY); assert(got === want && extractDate(text) === want, show([got, extractDate(text)])); }, `1 읽음: ‘${text}’ = ${want}`);
  for (const text of NOT_DATE) check(() => { assert(quickInputDate(text, DAY) === "" && explicitDateIntent(text) === false && extractDate(text) === DAY, show([quickInputDate(text, DAY), explicitDateIntent(text), extractDate(text)])); }, `1 날짜 말이 아님(오늘): ‘${text}’`);
  // 해가 바뀌는 때와 윤달에서도 같은 규칙이다.
  for (const [today, text, want] of [["2027-01-05", "지난달 25일 커피", "2026-12-25"], ["2027-01-05", "지난달 25만원 학원비", ""], ["2027-01-05", "작년 12/31 택시", "2026-12-31"], ["2027-03-31", "지난달 31일 커피", ""], ["2028-03-01", "지난달 29일 커피", "2028-02-29"], ["2027-02-10", "2월 말일 월세", "2027-02-28"], ["2027-01-05", "12월 말일 월세", ""]]) {
    check(() => { const got = quickInputDate(text, today); assert(got === want, show(got)); }, `1 ${today} 에 ‘${text}’ = ${want || "읽지 않음"}`);
  }
  // 긴 빈칸·숫자를 되풀이한 글에서도 오래 걸리지 않는다(정규식 되짚기).
  check(() => { const at = process.hrtime.bigint(); for (const text of [`지난달${" ".repeat(1400)}25만원`, "12월 ".repeat(300), `작년${" ".repeat(1400)}12-31`, "말일 ".repeat(300), `2025${" ".repeat(1400)}년 12월 10일`]) { quickInputDate(text, DAY); explicitDateIntent(text); parseMultipleTransactions(text); } const ms = Number(process.hrtime.bigint() - at) / 1e6; assert(ms < 1500, `${ms.toFixed(0)}ms`); }, "1 긴 글 다섯의 해석 시간");
});
for (const path of [MOBILE_HOME_JS_ASSET_PATH, MOBILE_HOME_SHELL_JS_ASSET_PATH]) {
  const text = await (await app.fetch(new Request(`${BASE}${path}`), {}, { waitUntil() {}, passThroughOnException() {} })).text();
  check(() => assert(text.includes(quickInputDate.toString()) && text.includes(explicitDateIntent.toString()), "서버와 다른 글"), `1 웹 빠른 입력(${path})은 서버와 같은 날짜 읽기를 싣는다`);
}

// ── 2. 카카오: 막을 말은 아무것도 저장하지 않고 되묻는다 ─────────────────────────────────────────────────────
const BLOCK = [
  "지난달 25만원 학원비", "이번 달 20만원 식비", "다음달 200만원 월세", "지난달 3명 회식 9만원", "2026년 12월 12000원 저녁", "11월 말일 커피 4500원", "2026년 12월 100일 커피 4500원", "작년 12-31 택시 8000원", "내년 1-1 월세 80만원", "2025년 12 월 10일 저녁 8000원",
  "지난달 2인 점심 18000원", "저번 달 4개 빵 6000원", "지난달 2번 출구 택시 6000원", "지난달 7번가피자 18000원", "지난달 25,000원 학원비", "지난달 1.5만원 택시", "지난달 25 학원비 25만원", "지난달 25 커피 4500원, 택시 8000원", "작년 말일 커피 4500원", "커피 4500원 지난달 25만원 학원비",
  "지난달 25만원 학원비\n커피 4500원", "지난달 20만원 학원비\n커피 4500원", "커피 4500원\n지난달 25만원 학원비", "어제 커피 4500원\n지난달 25만원 학원비", "지난달 3명 회식\n고기 90000\n술 30000", "2026년 12월 100일\n커피 4500원", "11월 말일\n월세 500000", "작년 12월 말일\n회식 90000", "지난달 25\n커피 4500원", "지난달 25만원 학원비, 커피 4500원", "오늘 커피 4500원, 11월 말일 월세 50만원",
  // 달 말 뒤의 맨 날 숫자(‘지난달 25’)를 금액으로 보고 갈라 낸 조각이 어디에 있든 — 그 조각만 버리면 나머지가 오늘로 저장된다(운영은 ‘25원’ 으로 읽어 거절하던 글).
  "커피 지난달 25 4500원", "학원비 지난달 25 25만원", "학원비 25만원 지난달 25", "커피 4500원 지난달 3", "지난달 3- 커피 4500원", "지난달 25- 커피 4500원", "커피 4500원, 지난달 25 택시 8000원", "커피 4500원\n지난달 25", "커피 4500원, 지난달 25 학원비", "커피 4500원 이달 7 택시 8000원", "지난달 25에 커피 4500원 택시 8000원", "지난달 25에 커피 4500원\n택시 8000원",
  // 머리말 줄의 날 숫자가 다른 말로 이어지면 그 날짜를 아랫줄에 잇지 않는다.
  "지난달 25일치 회식\n고기 90000\n술 30000", "지난달 25명 회식\n고기 90000", "12월 2.5 커피 4500원\n택시 8000원",
];
const OFF = ["2월 30일 점심 12000원", "13월 5일 저녁 30000원", "지난달 31일 저녁 30000원", "이번달 32일 커피 4500원", "20261340 커피 4500원", "작년 2월 29일 커피 4500원", "내년 0월 3일 커피 4500원", "피자 1/2판 12000원, 케이크 1/4조각 8000원"];
for (const [way, room] of WAYS) {
  for (const text of BLOCK) {
    const out = await run(text, { room });
    check(() => assert(out.untouched && !out.writes.some((w) => /transactions|save_transactions/.test(w)) && out.text === (room ? inRoom(CUT) : CUT) && out.nlu === "clarify" && out.before === 0, `${out.nlu} DB ${out.before} ${show([out.added, out.changed, out.budgets, out.text])}`), `2 저장하지 않고 연·월·일을 묻는다(${way}): ${JSON.stringify(text)}`);
  }
  for (const text of OFF) {
    const out = await run(text, { room });
    check(() => assert(out.untouched && out.text.startsWith(CALENDAR), show([out.added, out.text])), `2 달력에 없는 날은 예전 글 그대로(${way}): ${JSON.stringify(text)}`);
  }
}
// 기록 사이나 앞줄의 금액 없는 조각에 적었지만 끝까지 읽지 못한 날짜도 날짜를 말한 것이다 — 뒤의 기록이 그날 것일 수 있어 ‘날짜가 둘 이상’ 으로 묻는다(예전에는 앞부분만 읽은 틀린 날짜로나마 걸리던 글).
const SPOKEN = ["커피 4500원\n11월 말일 모임\n택시 8000원", "커피 4500원\n모임 지난달 25일치\n택시 8000원", "회식은 11월 말일\n택시 8000원\n밥 9000원", "커피 4500원\n작년 12-31 모임\n택시 8000원", "커피 4500원\n모임 2026년 12월 100일\n택시 8000원", "커피 4500원\n12월 2.5 모임\n택시 8000원",
  "어제\n커피 4500원\n이번 달 3번째 모임\n택시 8000원", "커피 4500원\n택시\n11월 말일, 환불 30000원", "수입 작년 12-31 / 월급 / 300만원\n택시 8000원", "커피 4500원\n모임 다음 해 1-5\n택시 8000원", "커피 4500원\n12월 3일 모임\n택시 8000원"];
// 날짜가 아닌 낱말(‘연말일정’), 예전부터 세지 않던 꼴(‘12월 25일자’·‘12월 1주차’·‘3-4명’), 뒤에 기록이 없는 조각은 막지 않는다.
const SPOKEN_FINE = ["연말일정\n커피 4500원\n택시 8000원", "주말일당\n커피 4500원\n택시 8000원", "커피 4500원\n12월 25일자 마트\n택시 8000원", "커피 4500원\n12월 1주차\n택시 8000원", "커피 4500원\n3-4명 모임\n택시 8000원", "커피 4500원\n작년 3-4명 모임\n택시 8000원", "커피 4500원\n택시 8000원\n다음 모임은 11월 말일"];
for (const [way, room] of WAYS) {
  for (const text of SPOKEN) {
    const out = await run(text, { room });
    check(() => assert(out.untouched && out.text.startsWith("날짜가 둘 이상 적혀 있어서 저장하지 않았어요.\n날짜가 다른 기록은 한 줄씩 보내 주세요."), show([out.added, out.text])), `2 말한 날짜를 읽지 못했으면 뒤의 기록도 저장하지 않는다(${way}): ${JSON.stringify(text)}`);
  }
  for (const text of SPOKEN_FINE) {
    const out = await run(text, { room });
    check(() => assert(show([...out.added].sort()) === show([`${DAY}|expense|4500|카페/간식|커피|`, `${DAY}|expense|8000|택시|택시|`]), show([out.added, out.text])), `2 막지 않는다(${way}): ${JSON.stringify(text)}`);
  }
}
// 저장될 기록이 없는 글은 날짜를 묻지 않는다(금액 없는 말 — 예전 그대로).
await withClock(DAY, async () => check(() => { const got = parseMultipleTransactions("이번 달 3~5일을 지난달 3~5일과 견줘 본 글", {}); assert(!got.length && !got.blocked, show(got.blocked)); }, "2 저장될 기록이 없으면 날짜를 묻지 않는다"));
// 날짜를 제대로 적으면 저장된다(되묻기의 예문을 그대로 보내도 된다).
for (const [way, room] of WAYS) {
  const out = await run(["지난달 25만원 학원비", CUT.split("예: ")[1]], { room });
  check(() => assert(show(out.added) === show(["2026-12-18|expense|4500|카페/간식|커피|"]), show([out.added, out.text])), `2 예문을 그대로 보내면 그날 기록이다(${way})`);
}

// ── 3. 지킬 말: 예전과 같은 날·종류·금액·메모 ────────────────────────────────────────────────────────────
const KEEP = [
  ["지난달 25일 커피 4500원", ["2026-11-25|expense|4500|카페/간식|커피|"]], ["지난달 25에 커피 4500원", ["2026-11-25|expense|4500|카페/간식|커피|"]], ["지난달25일 커피 4500원", ["2026-11-25|expense|4500|카페/간식|커피|"]], ["작년 12/31 택시 8000원", ["2025-12-31|expense|8000|택시|택시|"]], ["작년 12월 31일 택시 8000원", ["2025-12-31|expense|8000|택시|택시|"]],
  ["내년 1월 1일 월세 80만원", ["2027-01-01|expense|800000|주거/월세|월세|"]], ["다음 달 1 월세 50만원", ["2027-01-01|expense|500000|주거/월세|월세|"]], ["말일 월세 50만원", ["2026-12-31|expense|500000|주거/월세|월세|"]], ["지난달 말일 관리비 150000", ["2026-11-30|expense|150000|관리비|관리비|"]],
  ["2026-12-19 커피 4500원", ["2026-12-19|expense|4500|카페/간식|커피|"]], ["2025년 12월 10일 저녁 8000원", ["2025-12-10|expense|8000|외식|저녁|"]], ["7/3 만원 커피", ["2026-07-03|expense|10000|카페/간식|커피|"]], ["12월 20일 커피 4500원\n택시 8000원", ["2026-12-20|expense|4500|카페/간식|커피|", "2026-12-20|expense|8000|택시|택시|"]],
  ["지난달 25일\n커피 4500원\n택시 8000원", ["2026-11-25|expense|4500|카페/간식|커피|", "2026-11-25|expense|8000|택시|택시|"]], ["어제 커피 4500원, 오늘 택시 8000원", ["2026-12-20|expense|4500|카페/간식|커피|", "2026-12-21|expense|8000|택시|택시|"]],
  ["지난달 관리비 12만원", ["2026-12-21|expense|120000|관리비|지난달 관리비|"]], ["11월분 관리비 12만원", ["2026-12-21|expense|120000|관리비|11월분 관리비|"]], ["이번 달 오천원 커피", ["2026-12-21|expense|5000|카페/간식|이번 달 커피|"]], ["주말일당 150000", ["2026-12-21|expense|150000|기타지출|주말일당|"]], ["콜라 1.5L 2800원", ["2026-12-21|expense|2800|기타지출|콜라 1.5L|"]],
];
for (const [way, room] of WAYS) for (const [text, rows] of KEEP) {
  const out = await run(text, { room });
  check(() => assert(show([...out.added].sort()) === show([...rows].sort()) && !out.changed.length, show([out.added, out.text])), `3 예전 그대로 저장(${way}): ${JSON.stringify(text)}`);
}

// ── 4. 달만 적은 먹고 마신 돈·택시는 묻고, 다달이 내는 돈·밀린 돈은 오늘 기록이다 ────────────────────────────────
for (const [way, room] of WAYS) {
  for (const [text, word] of [["지난달 커피 4500원", "지난달"], ["저번달 회식 90000", "저번달"], ["지난 달 장보기 52000", "지난 달"], ["지지난달 택시 8000", "지지난달"], ["지난달 배달 치킨 21000원", "지난달"], ["택시 8000\n지난달 커피 4500원", "지난달"]]) {
    const out = await run(text, { room });
    check(() => assert(out.untouched && out.text.startsWith(`날짜로 보이는 ‘${word}’ 부분을 읽지 못해서 저장하지 않았어요.`) && out.nlu === "clarify", show([out.added, out.text])), `4 어느 날인지 묻는다(${way}): ${JSON.stringify(text)}`);
  }
  for (const text of ["지난달 관리비 120000", "지난달 카드값 450000", "지난달 교통비 62000", "지난달 술값 50000", "지난달 회식 정산 30000", "지난달 산 커피 4500원", "지난달 외상 밥값 30000", "지난달 저녁 3인분 45000원", "이번달 커피 4500원", "다음달 커피 4500원", "오늘 지난달 커피 4500원", "지난달 헬스 50000"]) {
    const out = await run(text, { room });
    check(() => assert(out.added.length === 1 && out.added[0].startsWith(`${DAY}|expense|`), show([out.added, out.text])), `4 예전처럼 오늘 기록(${way}): ${JSON.stringify(text)}`);
  }
}

// ── 5. 예산 명령의 달 말 뒤 금액은 날이 아니다 ────────────────────────────────────────────────────────────
for (const [way, room] of WAYS) {
  for (const [text, budget] of [["이번 달 30만원 예산", "2026-12|__total|300000"], ["이번 달 50만원 예산", "2026-12|__total|500000"], ["다음달 200만원 예산 설정", "2027-01|__total|2000000"], ["이번 달 20만원 식비 예산", "2026-12|식비|200000"], ["이번 달 예산 50만원", "2026-12|__total|500000"], ["내년 1월 식비 예산 22만원", "2027-01|식비|220000"]]) {
    const out = await run(text, { room });
    check(() => assert(show(out.budgets) === show([budget]) && !out.added.length, show([out.budgets, out.added, out.text])), `5 예산(${way}): ${JSON.stringify(text)}`);
  }
  for (const text of ["2월 30일 예산 30만원", "내년 2월 30 식비 예산 22만원", "2027년 13월 예산 200만원", "내년 0월 식비 예산 30만원"]) {
    const out = await run(text, { room });
    check(() => assert(out.untouched && out.text.startsWith(CALENDAR), show([out.budgets, out.text])), `5 달력에 없는 날의 예산 말은 예전 답(${way}): ${JSON.stringify(text)}`);
  }
}

// ── 6. 수정·삭제의 날짜: 읽지 못하면 아무것도 바꾸지 않고, 날만 쓴 ‘지난달 25’ 는 수정 창이 그대로 읽는다 ──────────────────
for (const [way, room] of WAYS) {
  for (const steps of [["수정 01번 날짜 지난달 25"], ["수정 01번", "날짜 지난달 25"], ["수정 01번", "날짜", "지난달 25"], ["수정 01번 날짜 지난달 25일"]]) {
    const out = await run(steps, { room });
    check(() => assert(show(out.changed) === show(["2026-12-21|expense|910|장보기|생수| → 2026-11-25|expense|910|장보기|생수|"]) && !out.added.length, show([out.changed, out.added, out.text])), `6 날짜를 바꾼다(${way}): ${steps.join(" → ")}`);
  }
  for (const steps of [["수정 01번 날짜 작년 12-31"], ["수정 01번 날짜 11월 말일"], ["수정 01번 날짜 2025년 12 월 10일"], ["수정 01번 날짜 지난달 25만원"], ["수정 01번", "날짜", "작년 12-31"]]) {
    const out = await run(steps, { room });
    check(() => assert(out.untouched && /날짜로 알아듣지 못했어요\. 기록은 그대로예요/.test(out.text), show([out.changed, out.added, out.text])), `6 날짜를 바꾸지 않는다(${way}): ${steps.join(" → ")}`);
  }
  for (const text of ["2025년 12 월 10일 삭제 01번", "작년 12-31 삭제 01번", "지난달 25만원 삭제 01번", "11월 말일 수정 01번 금액 8000원"]) {
    const out = await run(text, { room });
    check(() => assert(out.untouched && !/삭제했어요|변경했어요/.test(out.text), show([out.changed, out.removed, out.added, out.text])), `6 읽지 못한 날짜의 수정·삭제는 아무것도 바꾸지 않는다(${way}): ${text}`);
  }
}

// ── 7. 늦은 답(먼저 보내는 답)도 같은 안내다 ───────────────────────────────────────────────────────────
// 해석하는 시간이 길어진 경우를 만들 수 없으므로(막을 글은 DB 를 부르기 전에 답한다) 늦은 답 함수를 바로 부른다.
await withClock(DAY, async () => {
  const late = async (text) => textOf(await kakaoDeferredReply(text, {}).json());
  for (const [text, want] of [["지난달 25만원 학원비", CUT], ["어제 커피 4500원\n지난달 25만원 학원비", CUT], ["지난달 3명 회식\n고기 90000", CUT], ["2월 30일 점심 12000원", CALENDAR], ["2.30 커피 4500", "‘2.30’ 부분이 날짜인지 수량인지 알 수 없어서 저장하지 않았어요."], ["지난달 커피 4500원", "날짜로 보이는 ‘지난달’ 부분을 읽지 못해서 저장하지 않았어요."]]) {
    const got = await late(text);
    check(() => assert(got.startsWith(want) && !/늦어지고/.test(got), show(got)), `7 늦은 답: ${JSON.stringify(text)}`);
  }
  for (const text of ["이번 달 30만원 예산", "지난달 25일 커피 4500원", "어제 수정 01번 금액 5000원"]) {
    const got = await late(text);
    check(() => assert(got && !got.startsWith("날짜를 정확히") && !got.startsWith("달력에 없는"), show(got)), `7 늦은 답이 날짜를 묻지 않는다: ${JSON.stringify(text)}`);
  }
});

// ── 8. 가져오기(날짜 칸이 없는 줄): 끝까지 읽지 못한 날짜는 오늘로 채우지 않고 확인할 줄로 보낸다 ──────────────────────
await withClock(DAY, async () => {
  const parse = (text) => parseFlexibleImportRecords(text, "house-home", "", { referenceDate: DAY });
  for (const text of ["지난달 25만원 학원비", "2026-12-021 가게 4500", "작년 12-31 택시 8000원", "11월 말일 월세 500000원", "2025년 12월 커피 4500원", "2월 30일\t커피\t4500", "커피\t4500\t지난달 3명"]) {
    check(() => { const got = parse(text); assert(got.rows.length === 0 && got.rejected.length === 1 && /날짜/.test(JSON.stringify(got.rejected[0])), show([got.rows, got.rejected])); }, `8 저장할 줄이 아니다: ${JSON.stringify(text)}`);
  }
  for (const [text, date] of [["지난달 25일 커피 4500원", "2026-11-25"], ["2026-12-19 커피 4500원", "2026-12-19"], ["작년 12/31 택시 8000원", "2025-12-31"], ["2025년 12 월 10일 커피 4500원", "2025-12-10"], ["2025 년 12월 10일 커피 4500원", "2025-12-10"], ["커피 4500원", DAY], ["노트북 할부 13/24\t45000", DAY], ["지난달 관리비\t120000", DAY]]) {
    check(() => { const got = parse(text); assert(got.rows.length === 1 && got.rows[0].transaction_date === date, show([got.rows.map((r) => [r.transaction_date, r.amount, r.memo]), got.rejected])); }, `8 예전 그대로: ${JSON.stringify(text)} = ${date}`);
  }
});
finish();
