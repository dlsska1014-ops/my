// V22.9.193 ‘물은 기록을 다음 요청도 안다’: 어느 기록인지 물은 답에 보인 기록을 설정 표에도 적어, 알려 준 말(‘지금 삭제 01번’)이 다른 Worker 로 가도 한 번에 끝난다(asked-number-v229193.js).
// 시험 단톡방(2026-12-30)에서 같은 물음이 되풀이된 장면을, 말마다 Worker 의 기억을 지워 다시 만든다. 오프라인(픽스처 + app.fetch)이고 예문은 지어낸 것이다.
import fs from "node:fs";
import { failure, fixture, intercept, withClock } from "./lib-audit-v22934.mjs";
import { keepKakaoAskedV229193, useKakaoAskedV229193 } from "../src/modules/kakao/asked-number-v229193.js";
import { settleKakaoShownV229191 } from "../src/modules/kakao/shown-number-v229191.js";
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
const items = (fx) => askedRows(fx).filter((row) => row.value).map((row) => JSON.parse(row.value));
// 운영 DB 는 새로 넣은 기록(복구한 기록도)의 고친 시각을 기본값 now() 로, 고친 기록은 트리거로 새로 매긴다. 픽스처는 그러지 않는 길이 있어 말마다 여기서 매긴다.
const stamp = (fx, before) => { for (const row of fx.db.transactions) if (!row.updated_at || (before.get(row.id) || "") !== face(row)) row.updated_at = new Date().toISOString(); };
const face = ({ updated_at: _, ...row }) => JSON.stringify(row), faces = (fx) => new Map(fx.db.transactions.map((row) => [row.id, face(row)]));
// 말마다 다른 Worker 로 간다(cold). warm 은 한 Worker 가 이어 받는다.
const place = (fx) => {
  const had = new Set(fx.db.transactions.map((row) => row.id)), names = () => fx.db.transactions.filter((row) => !had.has(row.id)).map((row) => `${row.memo} ${row.amount}`);
  const talk = (cold) => async (who, text, more = {}) => { globalThis.__AB_QA_FIXED_NOW_MS += more.wait || 3000; if (cold) resetIsolate(); const before = faces(fx), reply = await say(fx, text, { room: !who.endsWith("1:1"), user: `v193-${who[0]}`, ...more }); stamp(fx, before); return reply; };
  return { names, cold: talk(true), warm: talk(false), all: async (who, list, send = talk(true)) => { let last; for (const text of list) last = await send(who, text); return last; } };
};
const stage = (work) => withClock(DAY, () => fixture((fx) => quietly(async () => { resetIsolate(); openSkill(fx); try { await work(place(fx), fx); } finally { resetIsolate(); } })));
// 다른 Worker 가 받은 말: 이 Worker 의 기억을 치워 두고 돌린 뒤 되돌린다.
const elsewhere = async (work) => { const map = globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191, kept = new Map(map); try { return await work(); } finally { resetIsolate(); for (const [key, value] of kept) globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191.set(key, value); } };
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
    await cold(way, "복구"); eq([head(await cold(way, "지금 삭제 01번")), names().length], [ASK("01"), 3], `${way} 복구한 기록은 다시 묻는다`);
  });
  // 그사이 다른 물음이 없어 설정 줄에 바로 그 기록의 물음이 남아 있을 때도, 복구한 기록은 고친 시각이 달라 다시 묻는다.
  await stage(async ({ cold, all, names }, fx) => {
    await all(way, ["생수 910원", "커피 4500원", "지금 삭제 01번", "지금 삭제 01번", "복구"]); const [kept = {}] = items(fx), row = fx.db.transactions.find((item) => item.memo === "생수");
    eq([items(fx).length, kept.id === row.id, kept.rev === row.updated_at], [1, true, false], `${way} 복구 뒤의 설정 줄: 같은 기록, 다른 고친 시각`);
    eq([head(await cold(way, "지금 삭제 01번")), names().length], [ASK("01"), 2], `${way} 복구한 바로 그 기록도 다시 묻는다`);
  });
  // 물은 Worker 의 메모리에 물음이 남아 있어도, 다른 Worker 가 지우고 복구한 기록이면 다시 묻는다. 번호로 지운 뒤 복구한 것도 같다.
  for (const erase of ["지금 삭제 01번", "삭제 01번"]) await stage(async ({ cold, warm, all, names }) => {
    await all(way, ["생수 910원", "커피 4500원"]); await warm(way, "지금 삭제 01번");
    await elsewhere(async () => { eq(head(await cold(way, erase)), GONE("01"), `${way} 다른 Worker 의 ${erase}`); await cold(way, "복구"); });
    eq([head(await warm(way, "지금 삭제 01번")), names().length], [ASK("01"), 2], `${way} 물은 Worker 도 ${erase} 뒤에 복구한 기록은 다시 묻는다`);
  });
  // 물은 뒤 다른 사람이 고친 기록은 물은 답에 보인 것과 달라 다시 묻는다. 지우지 못했으면 같은 말로 다시 지운다.
  for (const send of ["cold", "warm"]) await stage(async (at, fx) => {
    await at.all(way, ["생수 910원", "커피 4500원"]); await at[send](way, "지금 삭제 01번"); const row = fx.db.transactions.find((item) => item.memo === "생수"); row.amount = 99000; row.updated_at = new Date(Date.now() + 1000).toISOString();
    const again = await at[send](way, "지금 삭제 01번"); eq([head(again), again.text.includes("99,000원"), at.names().length], [ASK("01"), true, 2], `${way} ${send} 물은 뒤 고친 기록`);
    let hits = 0; const failed = await at[send](way, "지금 삭제 01번", { hook: (request) => (/\/rpc\/.*delete/.test(request.url.pathname) || request.method === "DELETE" && request.url.pathname.endsWith("/transactions") ? (hits += 1, failure(503, "57014")) : null) }); eq([hits > 0, head(failed), at.names().length], [true, "삭제 결과를 확인하지 못했어요.", 2], `${way} ${send} 지우지 못함`);
    eq([head(await at[send](way, "지금 삭제 01번")), at.names().length], [GONE("01"), 1], `${way} ${send} 지우지 못한 뒤 같은 말`);
  });
  // 적은 이름이 그 번호의 기록이 아니면 한 번에 고칠 말을 알려 주고, 그 말이면 고친다(앞 판은 알려 준 말을 보내도 두 번 더 물었다).
  for (const [name, before] of [["그대로", []], ["번호가 당겨진 뒤", ["삭제 01번"]], ["어제 기록의 창이 열린 채", ["어제 국수 7000원", "어제 수정 01번"]]]) await stage(async ({ cold, all, names }) => {
    await all(way, ["생수 910원", "커피 4500원", "택시 9000원", ...before]);
    const asked = await cold(way, "지금 수정 02번 빵 5000원으로"), last = bareReply(asked.text).split("\n").find((line) => line.startsWith("지금 수정 02번 ")) || ""; eq([asked.text.includes("보낸 내용(‘빵’)과 달라서"), !!last], [true, true], `${way} ${name} 이름이 다른 말: ${last}`);
    const memo = names()[1].split(" ")[0]; eq([head(await cold(way, last)).startsWith("✅ 02번 금액을 5,000원으로"), names()[1]], [true, `${memo} 5000`], `${way} ${name} 알려 준 말 한 번`);
  });
  await stage(async ({ cold, all, names }) => {
    await all(way, ["생수 910원", "커피 4500원"]);
    const asked = await cold(way, "지금 수정 02번 금액 5000"); eq([head(asked), names()], [ASK("02", false), ["생수 910", "커피 4500"]], `${way} 고치기도 처음에는 묻는다`);
    eq([head(await cold(way, said(asked))), names()], ["✅ 02번 금액을 5,000원으로 변경했어요.", ["생수 910", "커피 5000"]], `${way} 고치는 말도 한 번에 끝난다`);
    eq([head(await cold(way, "지금 수정 02번 금액 6000")), names()], ["✅ 02번 금액을 6,000원으로 변경했어요.", ["생수 910", "커피 6000"]], `${way} 같은 기록을 잇달아 고칠 때는 다시 묻지 않는다`);
    eq([head(await cold(way, "지금 삭제 02번")), names().length], [ASK("02"), 2], `${way} 고치는지 물은 답으로는 지우지 않는다`);
  });
  await stage(async ({ cold, all, names }, fx) => {
    await all(way, ["생수 910원", "커피 4500원", "택시 9000원", "지금 수정 02번 금액 5000"]); drop(fx, "커피");
    eq([head(await cold(way, "지금 수정 02번 금액 5000")), names()], [ASK("02", false), ["생수 910", "택시 9000"]], `${way} 고치는지 물은 뒤 번호가 당겨졌으면 다시 묻는다`);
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
  // 물은 번호가 아니면 같은 기록이어도 묻는다: 앞 기록이 지워져 02번이 01번이 됐거나, 그 기록이 다른 날로 갔다.
  await stage(async ({ cold, all, names }, fx) => {
    await all(way, ["생수 910원", "커피 4500원", "지금 삭제 02번"]); drop(fx, "생수");
    eq([head(await cold(way, "지금 삭제 01번")), names()], [ASK("01"), ["커피 4500"]], `${way} 물은 번호와 다른 번호로 보내면 다시 묻는다`);
  });
  await stage(async ({ cold, all, names }, fx) => {
    await all(way, ["생수 910원", "지금 삭제 01번"]); fx.db.transactions.find((row) => row.memo === "생수").transaction_date = "2026-12-22";
    eq([head(await cold(way, "12월 22일 지금 삭제 01번")), names()], [ASK("01", true, "12월 22일 "), ["생수 910"]], `${way} 다른 날로 옮긴 기록은 다시 묻는다`);
  });
  await stage(async ({ cold, all, names }, fx) => {
    await all(way, ["생수 910원", "커피 4500원", "지금 삭제 01번"]); const [water] = drop(fx, "생수"); await cold(way, "지금 삭제 01번"); fx.db.transactions.push(water);
    eq([head(await cold(way, "지금 삭제 01번")), names().length], [ASK("01"), 2], `${way} 그 번호에 마지막으로 보인 기록만 안다`);
  });
  // 두 번호를 잇달아 물었으면 둘 다 안다. 하나를 지워도 다른 하나는 남는다.
  await stage(async ({ cold, all, names }) => {
    await all(way, ["생수 910원", "커피 4500원", "지금 삭제 01번", "지금 삭제 02번"]);
    eq([head(await cold(way, "지금 삭제 02번")), head(await cold(way, "지금 삭제 01번")), names()], [GONE("02"), GONE("01"), []], `${way} 잇달아 물은 두 번호`);
  });
  await stage(async ({ cold, all, names }) => {
    await all(way, ["생수 910원", "지금 삭제 01번"]);
    eq([head(await cold(way, "지금 삭제 01번", { wait: 10 * 60_000 })), names()], [ASK("01"), ["생수 910"]], `${way} 10분이 지난 물음은 쓰지 않는다`);
  });
  await stage(async ({ cold, all, names }, fx) => {
    globalThis.__AB_QA_FIXED_NOW_MS = Date.parse("2026-12-24T14:59:00Z"); await all(way, ["생수 910원", "지금 삭제 01번"]); fx.db.transactions.find((row) => row.memo === "생수").transaction_date = "2026-12-25";
    eq([head(await cold(way, "지금 삭제 01번", { wait: 60_000 })), names()], [ASK("01"), ["생수 910"]], `${way} 자정이 지나면 날짜가 다른 번호라 다시 묻는다`);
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
    eq([stored.length, items(fx).map(({ at, ...item }) => [typeof at, item])], [1, [["number", { householdId: row.household_id, date: DAY, seq: 1, erase: true, id: row.id, rev: row.updated_at }]]], `${way} 적는 값은 가계부·날짜·번호·지우기인가·기록 id·고친 시각·때뿐이다`);
    check(() => assert(!/생수|910|장보기/.test(stored[0].value.replaceAll(row.id, "").replaceAll(row.updated_at, "").replace(/"at":\d+/g, "").replaceAll(row.household_id, "")), stored[0].value), `${way} 기록의 내용과 금액은 적지 않는다`);
    check(() => assert(stored[0].value.includes(`"householdId":"${row.household_id}"`), stored[0].value), `${way} 가계부를 지울 때의 정리가 찾는 꼴이다`);
  });
}
// 메모리에 있으면 답 앞에서 읽지 않는다. 물은 답은 답을 보낸 뒤 한 번 적고, 지운 답은 더 쓰지 않는다. 평소 말의 수는 V22.9.192 와 같다(그 수는 validate-v229191 이 본다).
for (const [way, room] of [["1:1", " 1:1"], ["단톡방", ""]]) await stage(async ({ cold, warm, all }) => {
  await all("a" + room, ["생수 910원", "커피 4500원", "택시 9000원"]);
  const touched = (seen) => ({ hook: (request) => { if (JSON.stringify([request.method, decodeURIComponent(String(request.url.search || "")), request.body ?? request.init?.body ?? ""]).includes(PREFIX)) seen.push(request.method); return null; } });
  const count = async (send, text) => { const seen = []; await send("a" + room, text, touched(seen)); return seen; };
  eq(await count(cold, "지금 삭제 01번"), ["GET", "POST"], `${way} 물을 때: 답 앞에 읽기 하나, 답 뒤에 적기 하나`);
  eq(await count(warm, "지금 삭제 01번"), [], `${way} 같은 Worker 의 확인은 읽지도 적지도 않는다`);
  eq(await count(cold, "지금 삭제 01번"), ["GET", "POST"], `${way} 다음 기록은 다시 묻는다`);
  eq(await count(cold, "지금 삭제 01번"), ["GET"], `${way} 다른 Worker 의 확인: 답 앞에 읽기 하나`);
  eq(await count(cold, "지금 수정 01번 빵 5000원으로"), ["POST"], `${way} 이름이 다른 말: 읽지 않고 답 뒤에 적기 하나`);
  await cold("a" + room, "빵 3000원", { wait: 60_000 });
  for (const text of ["우유 2000원", "오늘기록", "삭제 01번", "수정 01번 금액 5000", "어제기록", "이번달", "방금 삭제"]) eq(await count(cold, text), [], `${way} ‘${text}’ 는 그 줄을 읽지도 적지도 않는다`);
});
// 물은 기록과 견주는 고친 시각은 그날 목록을 읽을 때 함께 받는다. 픽스처는 고르지 않은 칸도 돌려주므로 요청이 고른 칸을 본다.
for (const text of ["지금 삭제 01번", "지금 수정 01번 금액 5000", "01번 910원 삭제"]) await stage(async ({ cold, all }) => {
  await all("a", ["생수 910원", "커피 4500원"]); const picked = [];
  await cold("a", text, { hook: (request) => { if (request.method === "GET" && request.url.pathname.endsWith("/transactions") && request.url.searchParams.has("transaction_date")) picked.push(String(request.url.searchParams.get("select")).split(",").includes("updated_at")); return null; } });
  eq([picked.length > 0, picked.every(Boolean)], [true, true], `‘${text}’ 의 그날 목록은 고친 시각을 함께 읽는다`);
});
// 답을 보내기 전에는 줄만 세우고, 늦은 답·오류 답이면 그 일을 하지 않는다. 뒤로 미룰 수 없는 요청에서 쓰기가 실패해도 답은 나간다.
await stage(async (_, fx) => {
  const talkOf = (request) => ({ request, room: "r", userKey: "u", householdId: "house-home" }), pick = (seq, id = `row-${seq}`) => ({ date: DAY, seq, row: { id, updated_at: "2026-12-24T00:00:00Z" } });
  for (const [name, mark, want] of [["제때 나간 답", () => {}, 1], ["늦은 답", (request) => { request.lateV229173 = true; }, 0], ["오류 답", (request, env) => settleKakaoShownV229191(env, false), 0], ["보낸 답", (request, env) => settleKakaoShownV229191(env, true), 1]]) {
    fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => !row.key.startsWith(PREFIX));
    const request = { settings: new Map(), afterReply: [], messageLeases: [], createdUsers: new Set(), enabled: true }, env = { ...fx.env, __AB_KAKAO_REQUEST: request };
    await keepKakaoAskedV229193(env, talkOf(request), [pick(1)], true); eq([request.afterReply.length, askedRows(fx).length], [1, 0], `${name}: 답 앞에는 적지 않는다`);
    mark(request, env); for (const { job } of request.afterReply) await job(); eq(items(fx).length, want, `${name} 뒤에 적은 물음`);
  }
  const wrote = fx.db.accountbook_settings.length, posted = [], stop = intercept(async (request) => { if (request.method === "POST") posted.push(JSON.parse(request.init.body).length); return null; }); await keepKakaoAskedV229193(fx.env, talkOf(null), [pick(14), pick(15), pick(15, "row-14")], true); stop(); eq([posted, fx.db.accountbook_settings.length - wrote, items(fx).filter((item) => item.seq > 1).map((item) => [item.seq, item.id])], [[2], 2, [[14, "row-14"], [15, "row-14"]]], "두 기록을 한 번에 적고, 같은 번호가 두 번이면 한 줄만 적는다");
  const broken = { ...fx.env, SUPABASE_URL: "" }; let threw = false; try { await keepKakaoAskedV229193(broken, talkOf(null), [pick(1)], true); } catch { threw = true; } eq(threw, false, "적지 못해도 오류를 내지 않는다");
  resetIsolate(); eq(await useKakaoAskedV229193(fx.env, { ...talkOf(null), householdId: "house-other" }, DAY, 14, { id: "row-14", updated_at: "2026-12-24T00:00:00Z" }, true), false, "다른 가계부에서 물은 것이 아니다");
  eq([await useKakaoAskedV229193(fx.env, talkOf(null), DAY, 14, { id: "row-14", updated_at: "2026-12-24T00:00:00Z" }, false), await useKakaoAskedV229193(fx.env, talkOf(null), DAY, 14, { id: "row-14", updated_at: "2026-12-24T00:00:00Z" }, true), await useKakaoAskedV229193(fx.env, talkOf(null), DAY, 14, { id: "row-14", updated_at: "2026-12-24T00:00:00Z" }, true)], [false, true, true], "지우는지 물은 것은 지우는 말에만 쓴다");
  eq(await useKakaoAskedV229193(fx.env, talkOf(null), DAY, 14, { id: "row-14" }, true), false, "고친 시각을 모르면 지우는 말은 묻는다");
  await keepKakaoAskedV229193(fx.env, talkOf(null), [{ date: DAY, seq: 16, row: { id: "row-16" } }], true); resetIsolate(); eq([items(fx).find((item) => item.seq === 16)?.rev, await useKakaoAskedV229193(fx.env, talkOf(null), DAY, 16, { id: "row-16" }, true)], ["", false], "물을 때도 확인할 때도 고친 시각을 모르면 지우는 말은 묻는다");
});
// ── 5. 여러 사람·여러 방 ──
// 이름이 다른 말의 답은 물은 분의 것으로만 적는다. 방이 함께 쓰는 본 번호의 기억은 그대로라, 앞서 다른 목록을 본 분의 번호는 다시 묻는다(재검토에서 찾음 — 묻지 않고 당겨진 택시를 지웠다).
for (const [text, erase] of [["삭제 02번", true], ["수정 02번 금액 1000", false]]) for (const who of ["a", "b"]) await stage(async ({ warm, all, names }) => {
  await all("a", ["생수 910원", "커피 4500원", "택시 9000원"], warm); await warm("a", "오늘기록"); await warm("b", "오늘기록"); await warm("b", "삭제 01번");
  eq((await warm("b", "지금 수정 02번 빵 5000원으로")).text.includes("보낸 내용(‘빵’)과 달라서"), true, `${who} ${text} 앞의 이름이 다른 말`);
  const reply = await warm(who, text); eq([/아직 (?:지우지|고치지) 않았어요/.test(reply.text), names()], [true, ["커피 4500", "택시 9000"]], `${who} ‘${text}’ 은 묻는다: ${head(reply)}`);
});
await stage(async ({ warm, all, names }) => {
  await all("a", ["생수 910원", "커피 4500원", "택시 9000원", "오늘기록", "수정 01번 날짜 어제", "지금 수정 02번 빵 5000원으로"], warm);
  const reply = await warm("a", "삭제 02번"); eq([/아직 지우지 않았어요/.test(reply.text), names().length], [true, 3], `날짜를 옮긴 뒤 이름이 다른 말 다음의 ‘삭제 02번’: ${head(reply)}`);
});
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
await stage(async ({ cold, all }, fx) => {
  await all("a 1:1", ["빵 3000원", "지금 삭제 01번"]); await all("a", ["생수 910원"]);
  const number = /(\d)\. 이 방의 공동 가계부/.exec((await cold("a 1:1", "가계부 전환")).text)?.[1]; await all("a 1:1", [`가계부 선택 ${number}`, "지금 삭제 01번"]);
  eq([askedRows(fx).length, askedRows(fx).every((row) => row.value.match(/"householdId":/g).length === 1), new Set(items(fx).map((item) => item.householdId)).size], [2, true, 2], "한 사람이 두 가계부에서 물어도 가계부마다 제 줄이다(하나를 지울 때의 정리가 다른 것을 지우지 않는다)");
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
