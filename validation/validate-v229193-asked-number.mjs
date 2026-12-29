// V22.9.193 ‘물은 기록을 다음 요청도 안다’: 어느 기록인지 물은 답에 보인 기록을 설정 표에도 적어, 알려 준 말(‘지금 삭제 01번’)이 다른 Worker 로 가도 한 번에 끝난다(asked-number-v229193.js).
// 시험 단톡방(2026-12-30)에서 같은 물음이 되풀이된 장면을, 말마다 Worker 의 기억을 지워 다시 만든다. 오프라인(픽스처 + app.fetch)이고 예문은 지어낸 것이다.
import fs from "node:fs";
import { failure, fixture, withClock } from "./lib-audit-v22934.mjs";
import { followTestClock, resetIsolate, say, suite } from "./lib-save-guard-v229181.mjs";
import { bareReply, openSkill, quietly } from "./lib-talk-table-v229186.mjs";
followTestClock();

const { check, assert, show, finish } = suite("V22.9.193 물은 기록 이어 알기 검사 통과");
const eq = (got, want, name) => check(() => assert(JSON.stringify(got) === JSON.stringify(want), `${show(got)} (바람 ${show(want)})`), name);
const DAY = "2026-12-24", PREFIX = "kakao_edit_v4:asked:";
const head = (reply) => bareReply(reply.text).split("\n")[0];
const said = (reply, at = -1) => [...bareReply(reply.text).matchAll(/‘([^’]+)’/g)].map((m) => m[1]).at(at);
const ASK = (no, erase = true, day = "") => `지금 ${day}${no}번이 어느 기록인지 확인해 주세요. 아직 ${erase ? "지우지" : "고치지"} 않았어요.`;
const GONE = (no, day = "") => `🗑️ ${day}${no}번 기록을 삭제했어요.`;
const askedRows = (fx) => fx.db.accountbook_settings.filter((row) => row.key.startsWith(PREFIX));
const items = (fx) => askedRows(fx).flatMap((row) => (row.value ? JSON.parse(row.value).items : []));
// 말마다 다른 Worker 로 간다(cold). warm 은 한 Worker 가 이어 받는다.
const place = (fx) => {
  const had = new Set(fx.db.transactions.map((row) => row.id)), names = () => fx.db.transactions.filter((row) => !had.has(row.id)).map((row) => `${row.memo} ${row.amount}`);
  const talk = (cold) => async (who, text, more = {}) => { globalThis.__AB_QA_FIXED_NOW_MS += more.wait || 3000; if (cold) resetIsolate(); return say(fx, text, { room: !who.endsWith("1:1"), user: `v193-${who[0]}`, ...more }); };
  return { names, cold: talk(true), warm: talk(false), all: async (who, list, send = talk(true)) => { let last; for (const text of list) last = await send(who, text); return last; } };
};
const stage = (work) => withClock(DAY, () => fixture((fx) => quietly(async () => { resetIsolate(); openSkill(fx); try { await work(place(fx), fx); } finally { resetIsolate(); } })));
const drop = (fx, memo) => fx.db.transactions.splice(fx.db.transactions.findIndex((row) => row.memo === memo), 1);
const slow = async (fx, work) => { const kept = fx.env.KAKAO_RESPONSE_BUDGET_MS; fx.env.KAKAO_RESPONSE_BUDGET_MS = "200"; try { return await work({ hook: async (request) => { if (request.method === "GET" && /transaction_date=eq/.test(decodeURIComponent(request.url.search))) await new Promise((done) => setTimeout(done, 450)); return null; } }); } finally { fx.env.KAKAO_RESPONSE_BUDGET_MS = kept; } };
const onAsked = (method, answer) => (request) => (request.method === method && decodeURIComponent(request.url.search + JSON.stringify(request.body ?? "")).includes(PREFIX) || request.method === method && method === "POST" && JSON.stringify(request).includes(PREFIX) ? answer() : null);

for (const way of ["a 1:1", "a"]) {
  // ── 1. 알려 준 말은 한 번에 끝난다 ──
  await stage(async ({ cold, all, names }, fx) => {
    await all(way, ["생수 910원", "커피 4500원", "택시 9000원"]);
    const asked = await cold(way, "지금 삭제 01번"); eq([head(asked), said(asked), names().length], [ASK("01"), "지금 삭제 01번", 3], `${way} 처음에는 묻는다`);
    const done = await cold(way, said(asked)); eq([head(done), names()], [GONE("01"), ["커피 4500", "택시 9000"]], `${way} 알려 준 말을 다른 Worker 가 받아도 지운다`);
    eq([head(await cold(way, "지금 삭제 01번")), names()], [ASK("01"), ["커피 4500", "택시 9000"]], `${way} 같은 말을 또 보내면 다음 기록은 다시 묻는다`);
    await cold(way, "복구"); eq([head(await cold(way, "지금 삭제 01번")), names().length], [ASK("01"), 3], `${way} 지울 때 쓴 물음은 복구한 뒤 다시 쓰지 않는다`);
  });
  await stage(async ({ cold, all, names }) => {
    await all(way, ["생수 910원", "커피 4500원"]);
    const asked = await cold(way, "지금 수정 02번 금액 5000"); eq([head(asked), names()], [ASK("02", false), ["생수 910", "커피 4500"]], `${way} 고치기도 처음에는 묻는다`);
    eq([head(await cold(way, said(asked))), names()], ["✅ 02번 금액을 5,000원으로 변경했어요.", ["생수 910", "커피 5000"]], `${way} 고치는 말도 한 번에 끝난다`);
    eq([head(await cold(way, "지금 삭제 02번")), names().length], [ASK("02"), 2], `${way} 고치는지 물은 답으로는 지우지 않는다`);
  });
  // 번호와 금액을 적은 말(시험 단톡방의 T17·T18): 한 번 묻고, 같은 말이나 알려 준 말이면 지운다.
  for (const again of [null, "어제 02번 12000원 삭제"]) await stage(async ({ cold, all, names }) => {
    await all(way, ["어제 국수 910원", "어제 저녁 12000원"]);
    const asked = await cold(way, "어제 02번 12000원 삭제"), day = "12월 23일 "; if (/기록이 아니라서|찾지 못/.test(head(asked))) throw new Error(head(asked));
    const no = /지금 12월 23일 (\d\d)번/.exec(head(asked))?.[1]; eq([head(asked), names().length], [ASK(no, true, day), 2], `${way} 번호와 금액을 적은 말은 한 번 묻는다`);
    eq([head(await cold(way, again || said(asked))), names()], [GONE(no, day), ["국수 910"]], `${way} 그 뒤 ${again ? "같은 말" : "알려 준 말"}이면 지운다`);
  });
  // ── 2. 다른 기록은 여전히 바꾸지 않는다 ──
  await stage(async ({ cold, all, names }, fx) => {
    await all(way, ["생수 910원", "커피 4500원", "빵 4500원", "지금 삭제 02번"]); drop(fx, "커피");
    eq([head(await cold(way, "지금 삭제 02번")), names()], [ASK("02"), ["생수 910", "빵 4500"]], `${way} 물은 뒤 번호가 당겨졌으면 금액이 같아도 다시 묻는다`);
  });
  await stage(async ({ cold, all, names }) => {
    await all(way, ["생수 910원", "지금 삭제 01번"]);
    eq([head(await cold(way, "지금 삭제 01번", { wait: 10 * 60_000 })), names()], [ASK("01"), ["생수 910"]], `${way} 10분이 지난 물음은 쓰지 않는다`);
  });
  await stage(async ({ cold, all, names }) => {
    globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-12-24T14:59:00Z"); await all(way, ["생수 910원", "지금 삭제 01번"]);
    const next = await cold(way, "지금 삭제 01번", { wait: 60_000 }); eq([head(next).includes("삭제했어요"), names()], [false, ["생수 910"]], `${way} 자정이 지나면 날짜가 다른 번호다`);
  });
  // ── 3. 답을 못 본 물음·읽기와 쓰기의 실패 ──
  await stage(async ({ cold, all, names }, fx) => {
    await all(way, ["생수 910원", "커피 4500원"]); await slow(fx, (more) => cold(way, "지금 삭제 01번", more));
    eq([items(fx).length, head(await cold(way, "지금 삭제 01번")), names().length], [0, ASK("01"), 2], `${way} 늦은 답이 나간 물음은 적지 않는다`);
  });
  await stage(async ({ cold, warm, all, names }, fx) => {
    await all(way, ["생수 910원", "커피 4500원", "지금 삭제 01번"]);
    const unread = await cold(way, "지금 삭제 01번", { hook: onAsked("GET", () => failure(503, "57014")) }); eq([head(unread), names().length], [ASK("01"), 2], `${way} 적은 것을 읽지 못하면 묻는다`);
    fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => !row.key.startsWith(PREFIX));
    const unwritten = await cold(way, "지금 삭제 01번", { hook: onAsked("POST", () => failure(503, "57014")) }); eq([head(unwritten), items(fx).length], [ASK("01"), 0], `${way} 적지 못해도 답은 그대로다`);
    eq([head(await warm(way, "지금 삭제 01번")), names()], [GONE("01"), ["커피 4500"]], `${way} 적지 못했어도 같은 Worker 는 안다`);
  });
  // ── 4. 적는 값과 DB 호출 수 ──
  await stage(async ({ cold, all }, fx) => {
    await all(way, ["생수 910원", "커피 4500원"]); const row = fx.db.transactions.find((item) => item.memo === "생수");
    for (const text of ["오늘기록", "수정 02번", "취소", "이번달"]) await cold(way, text); eq(askedRows(fx).length, 0, `${way} 묻지 않은 답은 적지 않는다`);
    await cold(way, "지금 삭제 01번"); const stored = askedRows(fx);
    eq([stored.length, Object.keys(JSON.parse(stored[0].value)), items(fx).map(({ at, ...item }) => [typeof at, item])], [1, ["items"], [["number", { householdId: row.household_id, date: DAY, seq: 1, erase: true, id: row.id }]]], `${way} 적는 값은 가계부·날짜·번호·기록 id·지우기인가·때뿐이다`);
    check(() => assert(!/생수|910|장보기/.test(stored[0].value.replaceAll(row.id, "").replace(/"at":\d+/g, "").replaceAll(row.household_id, "")), stored[0].value), `${way} 기록의 내용과 금액은 적지 않는다`);
    check(() => assert(stored[0].value.includes(`"householdId":"${row.household_id}"`), stored[0].value), `${way} 가계부를 지울 때의 정리가 찾는 꼴이다`);
    for (let n = 0; n < 15; n += 1) { await cold(way, `지금 삭제 0${n % 2 + 1}번`); await cold(way, `지금 수정 0${n % 2 + 1}번 금액 ${n + 1}`, { hook: onAsked("GET", () => failure(503, "57014")) }); }
    check(() => assert(items(fx).length <= 12 && askedRows(fx).length === 1, items(fx).length), `${way} 한 줄에 열둘까지만 둔다`);
  });
}
// 메모리에 있으면 답 앞에서 읽지 않는다. 물은 답과 지운 답은 답을 보낸 뒤에만 두 번씩 더 쓴다. 평소 말의 수는 V22.9.192 와 같다(그 수는 validate-v229191 이 본다).
for (const [way, room] of [["1:1", " 1:1"], ["단톡방", ""]]) await stage(async ({ cold, warm, all }) => {
  await all("a" + room, ["생수 910원", "커피 4500원", "택시 9000원"]);
  const touched = (seen) => ({ hook: (request) => { if (JSON.stringify([request.method, decodeURIComponent(String(request.url.search || "")), request.body ?? request.init?.body ?? ""]).includes(PREFIX)) seen.push(request.method); return null; } });
  const count = async (send, text) => { const seen = []; await send("a" + room, text, touched(seen)); return seen; };
  eq(await count(cold, "지금 삭제 01번"), ["GET", "GET", "POST"], `${way} 물을 때: 답 앞에 읽기 하나, 답 뒤에 읽고 적기`);
  eq(await count(warm, "지금 삭제 01번"), ["GET", "POST"], `${way} 같은 Worker 의 확인: 답 앞에는 읽지 않고, 답 뒤에 쓴 물음을 뺀다`);
  eq(await count(cold, "지금 삭제 01번"), ["GET", "GET", "POST"], `${way} 다음 기록은 다시 묻는다`);
  eq(await count(cold, "지금 삭제 01번"), ["GET", "GET", "POST"], `${way} 다른 Worker 의 확인: 답 앞에 읽기 하나`);
  await cold("a" + room, "빵 3000원", { wait: 60_000 });
  for (const text of ["우유 2000원", "오늘기록", "삭제 01번", "수정 01번 금액 5000", "어제기록", "이번달", "방금 삭제"]) eq(await count(cold, text), [], `${way} ‘${text}’ 는 그 줄을 읽지도 적지도 않는다`);
});
// ── 5. 여러 사람·여러 방 ──
await stage(async ({ cold, all, names }, fx) => {
  await all("a", ["생수 910원", "커피 4500원", "택시 9000원"]); await cold("b", "오늘기록"); await cold("a", "지금 삭제 01번");
  eq([head(await cold("b", "지금 삭제 01번")), names().length], [ASK("01"), 3], "다른 분에게 물은 답으로는 지우지 않는다");
  eq(askedRows(fx).length, 2, "사람마다 한 줄이다");
  eq([head(await cold("a", "지금 삭제 01번")), names()], [GONE("01"), ["커피 4500", "택시 9000"]], "물은 답을 본 분의 말");
  eq([head(await cold("b", "지금 삭제 01번")), names()], [ASK("01"), ["커피 4500", "택시 9000"]], "그사이 기록이 바뀐 뒤 다른 분의 같은 말");
});
await stage(async ({ cold, all, names }, fx) => {
  await all("a", ["생수 910원", "커피 4500원", "지금 삭제 01번"]); const before = names();
  const number = /(\d)\. 이 방의 공동 가계부/.exec((await cold("a 1:1", "가계부 전환")).text)?.[1]; await cold("a 1:1", `가계부 선택 ${number}`);
  const answer = await cold("a 1:1", "지금 삭제 01번"); eq([head(answer), names(), askedRows(fx).length], [ASK("01"), before, 2], "단톡방에서 물은 답은 1:1 에서 쓰지 않는다");
});
// ── 6. 시험 단톡방의 장면을 말마다 다른 Worker 로 ──
await stage(async ({ cold, warm, names }) => {
  for (const text of ["생수 910원", "커피 4500원", "택시 9000원", "오늘기록", "수정 01번 날짜 어제"]) await warm("a", text);
  const asked = await warm("a", "삭제 02번"); eq(head(asked), "그사이 번호가 바뀌었어요. 어느 기록인지 몰라 아직 지우지 않았어요.", "T10");
  eq(head(await warm("a", "01번 삭제 아니야")), "01번 커피 · 4,500원 · 카페/간식", "T11");
  eq([head(await cold("a", "지금 삭제 01번")), names()], [GONE("01"), ["생수 910", "택시 9000"]], "T12 — 운영에서 두 번 되풀이된 물음");
});
// ── 7. 정리: 사흘 지난 줄과 지운 가계부의 줄은 수정 창의 정리가 맡는다(열쇠 앞머리와 값의 꼴이 같다) ──
const read = (file) => fs.readFileSync(new URL("../src/modules/" + file, import.meta.url), "utf8");
check(() => assert(PREFIX.startsWith("kakao_edit_v4:") && read("cron/recurring-auto-apply.js").includes('key.like.${quoted("kakao_edit_v4:%")}'), "사흘 정리"), "사흘 지난 줄의 정리");
check(() => assert(read("my/households-lifecycle.js").includes('"kakao_edit_v4:%"') && read("my/households-lifecycle.js").includes('%"householdId":"${hid}"%'), "가계부 정리"), "가계부를 지울 때의 정리");
finish();
