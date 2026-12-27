// V22.9.190 외화 환율의 날짜: 환율 서버가 일부 통화(엔·유로·홍콩달러)의 값을 다음 영업일 날짜로 먼저 주는 날에도 열 통화를 모두 바꿔 보이는지 본다.
// 고치기 전에는 날짜를 적지 않고 받아서, 일요일에 ‘월요일’ 기준으로 온 통화는 쓰지 못하고 ‘환율을 불러오지 못했어요’ 라고 답했다.
// A 일요일의 열 통화 / B 물은 날짜 = 메시지를 받은 날(한국 시각, 자정 앞뒤·해 넘김) / C 지난 날짜를 적은 말도 최근 환율 / D 하루 뒤 다시 받기·저장한 줄 / E 설명서 글
// 오프라인(픽스처 + app.fetch, 환율 서버는 가짜 응답)이다. 예문은 모두 지어낸 것이다.
import { fixture, intercept, page, settingValue, withClock } from "./lib-audit-v22934.mjs";
import { followTestClock, resetIsolate, say, suite } from "./lib-save-guard-v229181.mjs";
import { openSkill, quietly } from "./lib-talk-table-v229186.mjs";
followTestClock();

const SUNDAY = "2026-12-27", HOUR = 3600000;
const { check, assert, show, finish } = suite("V22.9.190 외화 환율의 날짜 검사 통과");
const eq = (got, want, name) => check(() => assert(JSON.stringify(got) === JSON.stringify(want), `${show(got)} (바람 ${show(want)})`), name);
const ok = (value, name, more = "") => check(() => assert(!!value, `${more}`), name);

// 가짜 환율 서버: 통화마다 기준일별 값이 있고, 날짜를 적어 물으면 그날이나 그 앞의 가장 새 값, 적지 않으면 가장 새 값(앞날일 수 있다)을 준다. 2026-12-27(일)에 실제로 온 답의 꼴이다.
const DAYS = {
  JPY: { "2026-12-26": 0.12113, "2026-12-27": 0.12117, "2026-12-28": 0.125 }, EUR: { "2026-12-26": 0.00069957, "2026-12-27": 0.00069964, "2026-12-28": 0.00069952 }, HKD: { "2026-12-27": 0.0058683, "2026-12-28": 0.0058683 },
  USD: { "2026-12-27": 0.00074812 }, CNY: { "2026-12-27": 0.0050022 }, VND: { "2026-12-27": 19.4628 }, THB: { "2026-12-27": 0.025431 }, TWD: { "2026-12-27": 0.02473 }, SGD: { "2026-12-27": 0.00097217 }, PHP: { "2026-12-26": 0.047993 },
};
const asked = [];
const listen = () => intercept(async ({ url }) => {
  if (url.hostname !== "api.frankfurter.dev") return null;
  const day = url.searchParams.get("date"); asked.push(day);
  const rows = Object.entries(DAYS).map(([quote, byDay]) => { const date = Object.keys(byDay).filter((d) => !day || d <= day).sort().pop(); return date && { date, base: "KRW", quote, rate: byDay[date] }; }).filter(Boolean);
  return new Response(JSON.stringify(rows), { headers: { "content-type": "application/json" } });
});
// 장면 하나: 정한 한국 시각에 첫 기록을 하고 나서 task 를 한다.
async function scene(kst, task) {
  await withClock(kst.slice(0, 10), () => fixture((fx) => quietly(async () => {
    globalThis.__AB_QA_FIXED_NOW_MS = Date.parse(`${kst}:00+09:00`);
    resetIsolate(); openSkill(fx); asked.length = 0;
    const stop = listen();
    try { const first = await say(fx, "생수 910원", { room: true }); ok(first.text.includes("저장했어요"), `${kst} 첫 기록`, first.text); await task(fx, (text) => say(fx, text, { room: true })); } finally { stop(); resetIsolate(); }
  })));
}
const lines = (reply) => reply.text.split("\n").slice(0, 2);
const NO_RATE = "환율을 불러오지 못했어요";

// ── A 일부 통화가 앞날(월요일) 기준으로 나와 있는 일요일 ──
const TEN = [
  ["라멘 2400엔", "라멘 2,400엔 → 19,807원", "💱 100엔 = 825.29원 · 12월 27일 기준 환율"], ["저녁 35유로", "저녁 35유로 → 50,026원", "💱 1유로 = 1,429.31원 · 12월 27일 기준 환율"],
  ["딤섬 150 홍콩달러", "딤섬 150홍콩달러 → 25,561원", "💱 1홍콩달러 = 170.41원 · 12월 27일 기준 환율"], ["커피 $5", "커피 5달러 → 6,683원", "💱 1달러(미국) = 1,336.68원 · 12월 27일 기준 환율"],
  ["훠궈 120위안", "훠궈 120위안 → 23,989원", "💱 1위안(중국) = 199.91원 · 12월 27일 기준 환율"], ["쌀국수 5만동", "쌀국수 50,000동 → 2,569원", "💱 100동(베트남) = 5.14원 · 12월 27일 기준 환율"],
  ["마사지 300바트", "마사지 300바트 → 11,797원", "💱 1바트(태국) = 39.32원 · 12월 27일 기준 환율"], ["우육면 180 대만달러", "우육면 180대만달러 → 7,279원", "💱 1대만달러 = 40.44원 · 12월 27일 기준 환율"],
  ["국수 95싱달러", "국수 95싱가포르달러 → 97,720원", "💱 1싱가포르달러 = 1,028.63원 · 12월 27일 기준 환율"], ["망고 200 필리핀페소", "망고 200필리핀페소 → 4,167원", "💱 1필리핀페소 = 20.84원 · 12월 26일 기준 환율"],
];
await scene(`${SUNDAY}T10:15`, async (fx, send) => {
  const before = fx.db.transactions.length;
  for (const [text, head, rate] of TEN) { const reply = await send(text); eq(lines(reply), [head, rate], `A ‘${text}’`); ok(reply.text.includes("아직 저장하지 않았어요"), `A ‘${text}’ 저장하지 않는다`, reply.text); }
  eq(asked, [SUNDAY], "A 열 통화를 한 번에 그날 날짜로 받는다");
  eq(fx.db.transactions.length, before, "A 저장된 외화 기록 없음");
});
for (const [text, head, rate] of TEN.slice(0, 3)) await scene(`${SUNDAY}T10:15`, async (_fx, send) => eq(lines(await send(text)), [head, rate], `A 그날 처음 온 외화가 ‘${text}’`));

// ── B 물은 날짜 = 메시지를 받은 한국 날짜 ──
for (const [kst, day, shown] of [
  ["2026-12-27T00:01", "2026-12-27", "12월 27일"], ["2026-12-27T08:59", "2026-12-27", "12월 27일"], ["2026-12-27T09:01", "2026-12-27", "12월 27일"], ["2026-12-27T23:59", "2026-12-27", "12월 27일"],
  ["2026-12-28T00:01", "2026-12-28", "12월 28일"], ["2026-12-26T23:59", "2026-12-26", "12월 26일"], ["2027-01-01T00:01", "2027-01-01", "12월 28일"], ["2027-01-04T12:00", "2027-01-04", "12월 28일"],
]) await scene(kst, async (_fx, send) => { const reply = await send("라멘 2400엔"); eq(asked, [day], `B ${kst} 에 물은 날짜`); ok(reply.text.includes(`${shown} 기준 환율`), `B ${kst} 답의 기준일`, reply.text); });
// 가장 새 값이 이레보다 오래됐으면 쓰지 않는 것은 그대로다.
await scene("2027-01-05T12:00", async (_fx, send) => ok((await send("라멘 2400엔")).text.includes(NO_RATE), "B 여드레 지난 값은 쓰지 않는다"));

// 자정 바로 앞에 받은 말의 답을 만드는 사이 날이 바뀌어도 받은 날로 묻는다(그날보다 앞날의 값은 쓰지 않는 규칙과 같은 날을 본다).
await scene("2026-12-27T23:59", async (fx) => {
  globalThis.__AB_QA_FIXED_NOW_MS += 59000; let moved = 0;
  const reply = await say(fx, "라멘 2400엔", { room: true, hook: () => { if (!moved) { moved = 1; globalThis.__AB_QA_FIXED_NOW_MS += 1500; } return null; } });
  eq([moved, asked, lines(reply)], [1, ["2026-12-27"], ["라멘 2,400엔 → 19,807원", "💱 100엔 = 825.29원 · 12월 27일 기준 환율"]], "B 답을 만드는 사이 자정이 지난 말");
});

// ── C 지난 날짜를 적어도 최근 환율로 바꾸고, 기록은 적은 날에 한다 ──
await scene(`${SUNDAY}T12:00`, async (fx, send) => {
  const reply = await send("어제 라멘 2400엔");
  eq(lines(reply), ["어제 라멘 2,400엔 → 19,807원", "💱 100엔 = 825.29원 · 12월 27일 기준 환율"], "C 어제 쓴 돈");
  ok(reply.text.includes("12/26 라멘 19807원") || reply.buttons.some((b) => (b.messageText || b.label) === "12/26 라멘 19807원"), "C 보낼 문장은 어제 날짜", reply.text);
  eq(asked, [SUNDAY], "C 어제 날짜로 묻지 않는다");
  await send("12/26 라멘 19807원");
  eq(fx.db.transactions.filter((row) => row.memo === "라멘").map((row) => [row.transaction_date, Number(row.amount)]), [["2026-12-26", 19807]], "C 어제 기록으로 저장된다");
});

// ── D 하루 동안은 받은 값을 쓰고, 하루가 지나면 그날 날짜로 다시 받는다 ──
await scene(`${SUNDAY}T12:00`, async (fx, send) => {
  await send("라멘 2400엔");
  const saved = JSON.parse(settingValue(fx, "fx-rates:v1") || "{}").rates || {};
  eq([Object.keys(saved).length, saved.JPY, saved.PHP?.[1]], [10, [0.12117, SUNDAY, Date.parse(`${SUNDAY}T12:00:00+09:00`)], "2026-12-26"], "D 열 통화를 모두 두고 엔의 기준일은 앞날이 아니다");
  globalThis.__AB_QA_FIXED_NOW_MS += 23 * HOUR; eq([lines(await send("우동 1000엔")), asked.length], [["우동 1,000엔 → 8,253원", "💱 100엔 = 825.29원 · 12월 27일 기준 환율"], 1], "D 스물세 시간 뒤에는 받은 값");
  globalThis.__AB_QA_FIXED_NOW_MS += 2 * HOUR; eq([lines(await send("초밥 1000엔")), asked], [["초밥 1,000엔 → 8,000원", "💱 100엔 = 800.00원 · 12월 28일 기준 환율"], [SUNDAY, "2026-12-28"]], "D 하루가 지나면 다음 날 날짜로 다시 받는다");
});

// ── E 설명서가 어느 날의 환율인지 적는다 ──
await fixture(async (fx) => {
  const { status, html } = await page(fx, "/kakao-guide", { cookie: "" });
  eq([status, html.includes("하루에 한 번 받는 최근 기준 환율"), html.includes("지난 날짜를 적어도 그날의 환율로 바꾸지는 않아요")], [200, true, true], "E 설명서에 기준일 설명");
});
finish();
