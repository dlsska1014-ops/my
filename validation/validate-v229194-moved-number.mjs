// V22.9.194 ‘번호가 바뀐 것 알기’: 날짜를 옮기거나 다른 분·웹이 지워 하루 번호가 당겨진 뒤, 앞서 본 번호로 보낸 말이 다른 Worker 로 가도 묻지 않고 다른 기록을 지우거나 고치지 않는다
// (moved-number-v229194.js — 저장소에 이미 남는 이력을 읽는다). 말마다 Worker 의 기억을 지워 다시 만든다. 오프라인(픽스처 + app.fetch)이고 예문은 지어낸 것이다.
import { failure, fixture, withClock } from "./lib-audit-v22934.mjs";
import { kakaoMovedIdsV229194, kakaoSeenAtV229194, keepKakaoListSeenV229194, keepKakaoPickedV229194, readKakaoMovesV229194 } from "../src/modules/kakao/moved-number-v229194.js";
import { settleKakaoShownV229191 } from "../src/modules/kakao/shown-number-v229191.js";
import { followTestClock, resetIsolate, say, suite } from "./lib-save-guard-v229181.mjs";
import { bareReply, openSkill, quietly } from "./lib-talk-table-v229186.mjs";
followTestClock();

const { check, assert, show, finish } = suite("V22.9.194 번호가 바뀐 것 알기 검사 통과");
const eq = (got, want, name) => check(() => assert(JSON.stringify(got) === JSON.stringify(want), `${show(got)} (바람 ${show(want)})`), name);
const DAY = "2026-12-24", BEFORE = "2026-12-23", SEEN = "kakao_edit_v4:seen:", MINUTE = 60_000;
const lines = (reply) => bareReply(reply.text).split("\n"), head = (reply) => lines(reply)[0];
const said = (reply, at = 0) => [...bareReply(reply.text).matchAll(/‘([^’]+)’/g)].map((m) => m[1])[at];
const MOVED = (erase = true, day = "") => `그사이 ${day}번호가 바뀌었어요. 어느 기록인지 몰라 아직 ${erase ? "지우지" : "고치지"} 않았어요.`;
const GONE = (no, day = "") => `🗑️ ${day}${no}번 기록을 삭제했어요.`;
const UNREAD = "번호가 바뀌었는지 확인하지 못해 아무것도 바꾸지 않았어요. 잠시 후 다시 보내 주세요.";
const seenRows = (fx) => fx.db.accountbook_settings.filter((row) => row.key.startsWith(SEEN));
const face = ({ updated_at: _, ...row }) => JSON.stringify(row);
// 말마다 다른 Worker 로 간다(cold). warm 은 한 Worker 가 이어 받는다. ‘b’ 는 같은 방의 다른 분이다. 운영 DB 처럼 새로 넣거나 고친 기록에 고친 시각을 매긴다.
const place = (fx) => {
  const had = new Set(fx.db.transactions.map((row) => row.id));
  const names = (day = DAY) => fx.db.transactions.filter((row) => !had.has(row.id) && row.transaction_date === day).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((row) => `${row.memo} ${row.amount}`);
  const talk = (cold) => async (who, text, { wait = 3000, ...more } = {}) => {
    globalThis.__AB_QA_FIXED_NOW_MS += wait; if (cold) resetIsolate();
    const before = new Map(fx.db.transactions.map((row) => [row.id, face(row)])), reply = await say(fx, text, { room: !who.endsWith("1:1"), user: `v194-${who[0]}`, ...more });
    for (const row of fx.db.transactions) if (!row.updated_at || before.get(row.id) !== face(row)) row.updated_at = new Date().toISOString();
    return reply;
  };
  // 웹에서 지우거나 날짜를 옮긴다(운영과 같은 DB 함수 — 이력이 남는다). date 가 없으면 지운다.
  const web = async (memo, date = "") => {
    globalThis.__AB_QA_FIXED_NOW_MS += 3000; const row = fx.db.transactions.find((item) => item.memo === memo && !had.has(item.id));
    const body = { p_transaction_id: row.id, p_household_id: row.household_id, p_actor_user_id: "user-web", p_actor_kind: "user", ...(date ? { p_patch: { transaction_date: date } } : {}) };
    await fetch(`https://mock.supabase.co/rest/v1/rpc/accountbook_${date ? "update" : "delete"}_transaction_v227`, { method: "POST", body: JSON.stringify(body) });
  };
  const cold = talk(true);
  return { names, cold, warm: talk(false), web, all: async (who, list, send = cold) => { let last; for (const text of list) last = await send(who, text); return last; } };
};
const stage = (work) => withClock(DAY, () => fixture((fx) => quietly(async () => { resetIsolate(); openSkill(fx); try { await work(place(fx), fx); } catch (error) { check(() => { throw error; }, "장면이 끝까지 돌지 못함"); } finally { resetIsolate(); } }), { auditDeletes: true, auditUpdates: true }));
const THREE = ["생수 910원", "커피 4500원", "택시 9000원"], KEPT = ["커피 4500", "택시 9000"];
const slow = async (fx, work) => { const kept = fx.env.KAKAO_RESPONSE_BUDGET_MS; fx.env.KAKAO_RESPONSE_BUDGET_MS = "200"; try { return await work({ hook: async (request) => { if (request.method === "GET" && /transaction_date=eq/.test(decodeURIComponent(request.url.search))) await new Promise((done) => setTimeout(done, 450)); return null; } }); } finally { fx.env.KAKAO_RESPONSE_BUDGET_MS = kept; } };
const onMoves = (answer) => (request) => (request.method === "GET" && request.url.pathname.endsWith("/accountbook_transaction_audit") && String(request.url.searchParams.get("select")).includes("made:") ? answer() : null);

for (const way of ["a 1:1", "a"]) {
  // ── 1. 번호가 바뀐 뒤 앞서 본 번호 ── 내가 날짜를 옮겼거나(시험 단톡방 2026-12-31), 웹에서 지우거나 옮겼다.
  for (const [name, shift] of [["날짜를 옮긴 뒤", ({ cold }) => cold(way, "수정 01번 날짜 어제")], ["웹에서 지운 뒤", ({ web }) => web("생수")], ["웹에서 옮긴 뒤", ({ web }) => web("생수", BEFORE)]]) {
    await stage(async (at) => {
      await at.all(way, [...THREE, "오늘기록"]); await shift(at); const asked = await at.cold(way, "삭제 02번");
      eq([lines(asked).slice(0, 3), at.names()], [[MOVED(), "지금 02번: 택시 · 9,000원", "바뀌기 전 02번: 커피 · 4,500원 (지금 01번)"], KEPT], `${way} ${name} ‘삭제 02번’ 은 묻는다`);
      eq([said(asked), said(asked, 1), asked.nlu], ["지금 삭제 01번", "지금 삭제 02번", "clarify"], `${way} ${name} 고르는 말 둘`);
      eq([head(await at.cold(way, said(asked))), at.names()], [GONE("01"), ["택시 9000"]], `${way} ${name} 알려 준 말 한 번이면 지운다`);
    });
    await stage(async (at) => {
      await at.all(way, THREE); await shift(at); const asked = await at.cold(way, "수정 02번 금액 5000");
      eq([lines(asked).slice(0, 3), at.names()], [[MOVED(false), "지금 02번: 택시 · 9,000원", "바뀌기 전 02번: 커피 · 4,500원 (지금 01번)"], KEPT], `${way} ${name} ‘수정 02번 금액 5000’ 도 묻는다`);
      eq([head(await at.cold(way, said(asked))), at.names()], ["✅ 01번 금액을 5,000원으로 변경했어요.", ["커피 5000", "택시 9000"]], `${way} ${name} 알려 준 말 한 번이면 고친다`);
    });
    await stage(async (at) => {
      await at.all(way, THREE); await shift(at); const asked = await at.cold(way, "삭제 03번");
      eq([lines(asked).slice(0, 4), at.names()], [[MOVED(), "지금은 03번 기록이 없어요.", "바뀌기 전 03번: 택시 · 9,000원 (지금 02번)", "이 기록이 맞으면 ‘지금 삭제 02번’처럼 보내 주세요."], KEPT], `${way} ${name} 끝 번호`);
      const named = await at.cold(way, "수정 02번 커피 5000원으로"); eq([lines(named)[2], said(named), at.names()], ["바뀌기 전 02번: 커피 · 4,500원 (지금 01번)", "지금 수정 01번 커피 5000원으로", KEPT], `${way} ${name} 이름까지 적은 말은 그 기록만 고르게 한다`);
    });
    // 그 번호의 기록이 없어졌으면 지금 그 번호의 기록을 보이고 묻는다. 앞 번호는 그대로라 묻지 않는다.
    await stage(async (at) => {
      await at.all(way, THREE); await shift(at); const asked = await at.cold(way, "삭제 01번");
      eq([lines(asked), at.names()], [[MOVED(), "지금 01번: 커피 · 4,500원", "바뀌기 전 01번 기록은 지금 오늘 목록에 없어요.", "이 기록이 맞으면 ‘지금 삭제 01번’처럼 보내 주세요."], KEPT], `${way} ${name} ‘삭제 01번’`);
    });
  }
  await stage(async ({ cold, web, all, names }) => {
    await all(way, THREE); await web("커피");
    eq([head(await cold(way, "삭제 01번")), names()], [GONE("01"), ["택시 9000"]], `${way} 뒤 번호가 지워졌으면 앞 번호는 묻지 않는다`);
  });
  // 어제 기록을 오늘로 옮기면 먼저 적은 순서대로 앞에 끼어 오늘 번호가 밀린다. 지난 날의 번호도 같다.
  await stage(async ({ cold, all, names }) => {
    await all(way, ["어제 국수 7000원", ...THREE, "어제 수정 01번 날짜 오늘"]); const asked = await cold(way, "삭제 01번");
    eq([lines(asked).slice(0, 3), names().length], [[MOVED(), "지금 01번: 국수 · 7,000원", "바뀌기 전 01번: 생수 · 910원 (지금 02번)"], 4], `${way} 다른 날에서 옮겨 와 밀린 번호`);
  });
  await stage(async ({ cold, web, all, names }) => {
    await all(way, ["어제 국수 7000원", "어제 김밥 3500원", "어제 라면 4000원", "커피 4500원"]); await web("국수"); const asked = await cold(way, "어제 삭제 02번");
    eq([lines(asked).slice(0, 3), names(BEFORE).length], [[MOVED(true, "12월 23일 "), "지금 02번: 라면 · 4,000원", "바뀌기 전 02번: 김밥 · 3,500원 (지금 01번)"], 2], `${way} 지난 날의 번호`);
    eq([head(await cold(way, said(asked))), names(BEFORE)], [GONE("01", "12월 23일 "), ["라면 4000"]], `${way} 지난 날도 알려 준 말 한 번`);
    eq([head(await cold(way, "삭제 01번")), names()], [GONE("01"), []], `${way} 다른 날의 번호가 바뀐 것은 오늘 번호와 상관없다`);
  });
  // 두 번 바뀌었을 때.
  await stage(async ({ cold, web, all, names }) => {
    await all(way, [...THREE, "우유 2000원"]); await web("생수"); await web("커피"); const asked = await cold(way, "삭제 01번");
    eq([lines(asked), names()], [[MOVED(), "지금 01번: 택시 · 9,000원", "바뀌기 전 01번 기록은 지금 오늘 목록에 없어요.", "이 기록이 맞으면 ‘지금 삭제 01번’처럼 보내 주세요."], ["택시 9000", "우유 2000"]], `${way} 두 번 바뀐 뒤 앞 번호: 없어진 기록은 한 줄로 알린다`);
    const second = await cold(way, "삭제 02번"); eq([lines(second).slice(1), names().length], [["지금 02번: 우유 · 2,000원", "바뀌기 전 02번: 택시 · 9,000원 (지금 01번)", "맞는 쪽을 ‘지금 삭제 01번’ 또는 ‘지금 삭제 02번’처럼 보내 주세요."], 2], `${way} 두 번 바뀐 뒤 둘째 번호: 아직 있는 기록만 보인다`);
    const third = await cold(way, "삭제 03번"); eq([lines(third).slice(1), names().length], [["지금은 03번 기록이 없어요.", "바뀌기 전 03번: 우유 · 2,000원 (지금 02번)", "바뀌기 전 03번: 택시 · 9,000원 (지금 01번)", "맞는 쪽을 ‘지금 삭제 02번’ 또는 ‘지금 삭제 01번’처럼 보내 주세요."], 2], `${way} 두 번 바뀐 뒤 셋째 번호: 어느 때의 목록을 봤는지 몰라 둘 다 보인다`);
  });

  // ── 2. 묻지 않아도 되는 때 ──
  // 목록을 다시 봤으면 새 번호다. 내가 지운 뒤에도 같다(앞 판은 다른 Worker 로 가면 한 번 더 물었다).
  for (const [name, shift] of [["날짜를 옮기고", ({ cold }) => cold(way, "수정 01번 날짜 어제")], ["웹에서 지우고", ({ web }) => web("생수")], ["카톡으로 지우고", ({ cold }) => cold(way, "삭제 01번")]]) for (const [text, want, left] of [["삭제 02번", GONE("02"), ["커피 4500"]], ["수정 02번 금액 5000", "✅ 02번 금액을 5,000원으로 변경했어요.", ["커피 4500", "택시 5000"]]]) await stage(async (at, fx) => {
    await at.all(way, THREE); await shift(at); await at.cold(way, "오늘기록"); eq(seenRows(fx).length, 1, `${way} ${name} 다시 본 목록은 한 줄 적는다`);
    eq([head(await at.cold(way, text)), at.names()], [want, left], `${way} ${name} 목록을 다시 본 뒤의 ‘${text}’`);
  });
  await stage(async ({ cold, web, all, names }) => {
    await all(way, THREE); await web("생수"); await cold(way, "오늘기록"); await web("커피");
    eq([lines(await cold(way, "삭제 01번")).slice(0, 3), names()], [[MOVED(), "지금 01번: 택시 · 9,000원", "바뀌기 전 01번 기록은 지금 오늘 목록에 없어요."], ["택시 9000"]], `${way} 다시 본 뒤 또 바뀌었으면 묻는다`);
  });
  // 이 Worker 가 옛 목록을 기억하고 있어도, 다른 Worker 에서 목록을 다시 봤으면 새 번호다.
  for (const [text, want, left] of [["삭제 02번", GONE("02"), ["커피 4500"]], ["수정 02번 금액 5000", "✅ 02번 금액을 5,000원으로 변경했어요.", ["커피 4500", "택시 5000"]]]) await stage(async ({ cold, warm, all, names }) => {
    await all(way, THREE); await cold(way, "오늘기록"); const map = globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191, kept = new Map(map);
    await cold(way, "수정 01번 날짜 어제"); await cold(way, "오늘기록"); resetIsolate(); for (const [key, value] of kept) globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191.set(key, value);
    eq([head(await warm(way, text)), names()], [want, left], `${way} 옛 목록을 기억하는 Worker 로 갔을 때 ‘${text}’`);
  });
  // 목록을 다시 보인 그 Worker 는 적지 못했어도 안다. 앞서 이 번호를 지금 그 기록으로 보인 Worker 도 안다(물은 뒤 고친 기록을 잇달아 고칠 때).
  for (const [name, shift] of [["웹에서", ({ web }) => web("생수")], ["내가 카톡으로", ({ cold }) => cold(way, "삭제 01번")]]) await stage(async (at, fx) => {
    const { cold, warm, all, names } = at; await all(way, THREE); await shift(at); await cold(way, "오늘기록", { hook: (request) => (request.method === "POST" && String(request.init?.body || "").includes(SEEN) ? failure(503, "57014") : null) });
    eq([seenRows(fx).length, head(await warm(way, "삭제 02번")), names()], [0, GONE("02"), ["커피 4500"]], `${way} ${name} 지운 뒤 다시 본 목록을 적지 못해도 같은 Worker 는 안다`);
  });
  await stage(async ({ cold, warm, web, all, names }, fx) => {
    await all(way, THREE); await web("생수"); await cold(way, "수정 02번 금액 5000"); await warm(way, "지금 수정 02번 금액 5000", { hook: (request) => (request.method === "POST" && String(request.init?.body || "").includes(SEEN) ? failure(503, "57014") : null) }); eq(seenRows(fx).length, 0, `${way} 고른 기록을 적지 못함`);
    eq([head(await warm(way, "수정 02번 금액 6000")), names()], ["✅ 02번 금액을 6,000원으로 변경했어요.", ["커피 4500", "택시 6000"]], `${way} 고른 기록을 잇달아 고칠 때`);
  });
  // 두 날의 번호가 함께 바뀌었으면 본 때도 날마다 따로다.
  await stage(async ({ cold, all, names }, fx) => {
    await all(way, ["어제 국수 7000원", ...THREE, "수정 01번 날짜 어제", "오늘기록", "어제기록"]);
    eq([seenRows(fx).length, head(await cold(way, "삭제 02번")), names()], [2, GONE("02"), ["커피 4500"]], `${way} 두 날의 목록을 모두 다시 본 뒤`);
  });
  for (const [name, list] of [["옮겼다 되돌린 뒤", ["수정 01번 날짜 어제", "어제 수정 01번 날짜 오늘"]], ["지웠다 복구한 뒤", ["삭제 01번", "복구"]]]) await stage(async ({ cold, all, names }) => {
    await all(way, [...THREE, ...list]); eq([head(await cold(way, "삭제 02번")), names()], [GONE("02"), ["생수 910", "택시 9000"]], `${way} ${name}에는 번호가 그대로라 묻지 않는다`);
  });
  await stage(async ({ cold, web, all, names }) => {
    await all(way, THREE); await web("생수"); await cold(way, "빵 3000원");
    eq([head(await cold(way, "삭제 03번")), names()], [GONE("03"), KEPT], `${way} 번호가 바뀐 뒤 내가 적은 기록은 저장 답이 번호를 알려 줬다`);
  });
  // 내가 그 번호를 지운 답은 이어받은 기록을 알린다. 그 앞에 웹에서 지운 것이 있어도 다시 묻지 않는다.
  await stage(async ({ cold, web, all, names }) => {
    await all(way, [...THREE, "우유 2000원"]); await web("생수"); const asked = await cold(way, "삭제 01번"); await cold(way, said(asked));
    eq([head(await cold(way, "삭제 01번", { wait: 30_000 })), names()], [GONE("01"), ["우유 2000"]], `${way} 내가 지운 답이 알려 준 번호`);
  });
  await stage(async ({ cold, all, names }) => {
    await all(way, [...THREE, "수정 01번 날짜 어제"]);
    eq([head(await cold(way, "삭제 02번", { wait: 10 * MINUTE + 1000 })), names()], [GONE("02"), ["커피 4500"]], `${way} 10분이 지난 것은 보지 않는다`);
  });
  // 물은 답에서 고른 기록은 같은 번호로 이어서 고치거나 지울 때 다른 Worker 도 다시 묻지 않는다. 그 뒤 번호가 또 바뀌었거나 다른 번호이면 묻는다.
  for (const [text, want, left] of [["수정 01번 분류 외식", "✅ 01번 분류를 '외식'으로 변경했어요.", ["커피 5000", "택시 9000"]], ["삭제 01번", GONE("01"), ["택시 9000"]]]) await stage(async ({ cold, web, all, names }, fx) => {
    await all(way, THREE); await web("생수"); const asked = await cold(way, "수정 02번 금액 5000"); eq([seenRows(fx).length, head(await cold(way, said(asked)))], [0, "✅ 01번 금액을 5,000원으로 변경했어요."], `${way} 묻기만 한 것은 고른 것이 아니다`);
    const [row] = seenRows(fx), value = JSON.parse(row.value), coffee = fx.db.transactions.find((item) => item.memo === "커피"); eq([seenRows(fx).length, { ...value, at: typeof value.at }], [1, { householdId: coffee.household_id, date: DAY, at: "number", seq: 1, id: coffee.id }], `${way} 고른 기록의 줄`);
    eq([head(await cold(way, "삭제 02번")), names().length], [MOVED(), 2], `${way} 고르지 않은 번호는 묻는다`);
    eq([head(await cold(way, text)), names()], [want, left], `${way} 고른 번호로 이어서 ‘${text}’`);
  });
  await stage(async ({ cold, web, all, names }) => {
    await all(way, [...THREE, "우유 2000원"]); await web("생수"); await cold(way, said(await cold(way, "수정 02번 금액 5000"))); await web("커피");
    eq([lines(await cold(way, "삭제 01번")).slice(0, 2), names()], [[MOVED(), "지금 01번: 택시 · 9,000원"], ["택시 9000", "우유 2000"]], `${way} 고른 뒤 번호가 또 바뀌었으면 묻는다`);
  });
  // 수정 창에서 지운 답은 그 번호를 이어받은 기록을 알리지 않는다. 뒤이어 같은 번호로 지우거나 고치면 묻고, 알려 준 말로 지운 뒤에는(그 답은 알린다) 묻지 않는다.
  for (const [text, erase] of [["삭제 01번", true], ["수정 01번 금액 7000", false]]) await stage(async ({ cold, all, names }) => {
    await all(way, [...THREE, "우유 2000원", "수정 01번", "삭제"]); const asked = await cold(way, text, { wait: 30_000 });
    eq([lines(asked), names()], [[MOVED(erase), "지금 01번: 커피 · 4,500원", "바뀌기 전 01번 기록은 지금 오늘 목록에 없어요.", `이 기록이 맞으면 ‘지금 ${text}’처럼 보내 주세요.`], ["커피 4500", "택시 9000", "우유 2000"]], `${way} 수정 창에서 지운 뒤 ‘${text}’`);
    await cold(way, said(asked)); if (erase) eq([head(await cold(way, text, { wait: 30_000 })), names()], [GONE("01"), ["우유 2000"]], `${way} 지운 답이 알린 뒤의 같은 번호`); else eq(names()[0], "커피 7000", `${way} 알려 준 말로 고친다`);
  });
  await stage(async ({ cold, all }) => {
    await all(way, [...THREE, "삭제 03번"]); const again = await cold(way, "삭제 03번", { wait: 30_000 }); eq([again.text.includes("03번"), again.text.includes("바뀌기 전")], [true, false], `${way} 끝 번호를 지운 뒤 같은 번호는 없다고 답한다`);
  });
  // 지난 날 기록을 창에서 지워 다른 날의 번호로 보이는 때에도, 오늘 번호가 바뀌었으면 묻는다.
  for (const text of ["삭제 01번", "수정 01번 금액 7000"]) await stage(async ({ warm, cold, web, all, names }) => {
    await all(way, ["어제 국수 7000원", ...THREE]); await web("생수"); await cold(way, "어제 수정 01번"); await warm(way, "삭제");
    eq([lines(await warm(way, text, { wait: 30_000 })).slice(0, 3), names()], [[MOVED(text.startsWith("삭제")), "지금 01번: 커피 · 4,500원", "바뀌기 전 01번 기록은 지금 오늘 목록에 없어요."], KEPT], `${way} 지난 날을 창에서 지운 뒤 오늘의 ‘${text}’`);
  });
  // 이 Worker 가 기억하는 번호가 지금과 같아도, 그 뒤 다른 Worker 에서 목록을 다시 봤으면 그 목록의 번호다(지운 사이에 보고 복구했다).
  for (const text of ["삭제 02번", "수정 02번 금액 5000"]) await stage(async ({ cold, warm, all, names }) => {
    await all(way, [...THREE, "오늘기록"]); const map = globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191, kept = new Map(map);
    await all(way, ["삭제 01번", "오늘기록", "복구"]); resetIsolate(); for (const [key, value] of kept) globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191.set(key, value);
    eq([lines(await warm(way, text)).slice(0, 3), names().length], [[MOVED(text.startsWith("삭제")), "지금 02번: 커피 · 4,500원", "바뀌기 전 02번: 택시 · 9,000원 (지금 03번)"], 3], `${way} 옛 기억이 지금 번호와 같은 Worker 로 간 ‘${text}’`);
  });
  // 기록의 다른 칸을 고친 것은 번호와 상관없다.
  await stage(async ({ cold, all, names }) => {
    await all(way, [...THREE, "수정 01번 금액 1000", "수정 02번 분류 외식"]); eq([head(await cold(way, "삭제 02번")), names()], [GONE("02"), ["생수 1000", "택시 9000"]], `${way} 금액·분류를 고친 뒤`);
  });

  // ── 3. 읽지 못했을 때 ── 끊기면 바꾸지 않는다. 저장소가 분명히 거절하면 앞 판처럼 한다(읽는 꼴이 맞지 않아도 번호로 지우기가 막히지 않게).
  for (const text of ["삭제 02번", "수정 02번 금액 5000"]) await stage(async ({ cold, all, names }, fx) => {
    await all(way, THREE); for (const [name, answer] of [["끊기면", () => failure(503, "57014")], ["몰려 거절되면", () => failure(429, "over_request_rate_limit")], ["한도까지 차면", () => new Response(JSON.stringify(Array.from({ length: 1000 }, (_, i) => ({ transaction_id: `t-${i}`, created_at: new Date().toISOString(), was: DAY, now: DAY, made: "" }))), { status: 200, headers: { "content-type": "application/json" } })]]) eq([head(await cold(way, text, { hook: onMoves(answer) })), names().length], [UNREAD, 3], `${way} ‘${text}’ 이력을 읽다 ${name} 바꾸지 않는다`);
    const refused = await cold(way, text, { hook: onMoves(() => failure(400, "PGRST100")) }); eq([head(refused), names()[1] === "커피 4500"], [text.startsWith("삭제") ? GONE("02") : "✅ 02번 금액을 5,000원으로 변경했어요.", false], `${way} ‘${text}’ 거절된 읽기는 앞 판처럼`);
    check(() => assert((globalThis.__AB_OPS_EVENTS || []).some((event) => event.kind === "kakao_moves_read_rejected"), "운영 표시가 없다"), `${way} ‘${text}’ 거절된 읽기의 운영 표시`);
  });
  await stage(async ({ cold, all }) => {
    await all(way, THREE); eq(head(await cold(way, "삭제 09번", { hook: onMoves(() => failure(503, "57014")) })).includes("09번"), true, `${way} 없는 번호는 이력을 읽지 못해도 번호가 없다고 답한다`);
  });

  // ── 4. 다시 본 목록의 줄 ── 번호가 바뀐 날의 목록일 때만, 답을 보낸 뒤에 적는다. 내용·금액·사람은 적지 않는다.
  await stage(async ({ cold, web, all }, fx) => {
    await all(way, [...THREE, "어제 국수 7000원", "수정 01번 금액 1000", "오늘기록", "어제기록"]); eq(seenRows(fx).length, 0, `${way} 번호가 바뀌지 않았으면 적지 않는다`);
    await web("생수"); await cold(way, "어제기록"); eq(seenRows(fx).length, 0, `${way} 다른 날의 목록은 적지 않는다`);
    await slow(fx, (more) => cold(way, "오늘기록", more)); eq(seenRows(fx).length, 0, `${way} 늦은 답이 나간 목록은 적지 않는다`);
    await cold(way, "오늘기록"); await cold(way, "오늘기록"); const [row] = seenRows(fx), value = JSON.parse(row.value), home = fx.db.transactions.find((item) => item.memo === "커피").household_id;
    eq([seenRows(fx).length, { ...value, at: typeof value.at }], [1, { householdId: home, date: DAY, at: "number", omitted: 0 }], `${way} 적는 값은 가계부·날짜·때·줄인 수뿐이다`);
    check(() => assert(row.value.includes(`"householdId":"${home}"`) && !/v194|커피|택시|4500|9000/.test(row.key + row.value), row.key + row.value), `${way} 가계부를 지울 때의 정리가 찾는 꼴이고 내용이 없다`);
  });
  await stage(async ({ cold, web, all, names }, fx) => {
    await all(way, THREE); await web("생수"); await cold(way, "오늘기록"); const [row] = seenRows(fx); row.value = JSON.stringify({ ...JSON.parse(row.value), omitted: 2 });
    eq([head(await cold(way, "삭제 02번")), names().length], [MOVED(), 2], `${way} 답이 줄인 번호는 본 것이 아니다`);
    const value = { ...JSON.parse(row.value), omitted: 0 }; for (const other of [{ date: BEFORE }, { householdId: "house-other" }]) { row.value = JSON.stringify({ ...value, ...other }); eq([head(await cold(way, "삭제 02번")), names().length], [MOVED(), 2], `${way} 다른 ${Object.keys(other)[0]} 의 줄은 본 것이 아니다`); }
    row.value = "{"; eq([head(await cold(way, "삭제 02번")), names().length], [MOVED(), 2], `${way} 깨진 줄이면 묻는다`);
  });
}

// ── 5. 단톡방의 다른 분 ── 다른 분이 지우거나 옮긴 것도 안다. 다시 본 목록은 본 사람의 것이다 — 다른 분이 봤다고 내 옛 번호가 새 번호가 되지는 않는다.
for (const text of ["삭제 01번", "수정 01번 날짜 어제"]) await stage(async ({ cold, all, names }) => {
  await all("a", [...THREE, "오늘기록"]); await cold("b", "오늘기록"); await cold("b", text);
  eq([lines(await cold("a", "삭제 02번")).slice(0, 3), names()], [[MOVED(), "지금 02번: 택시 · 9,000원", "바뀌기 전 02번: 커피 · 4,500원 (지금 01번)"], KEPT], `다른 분의 ‘${text}’ 뒤 ‘삭제 02번’`);
  await cold("b", "오늘기록"); eq([head(await cold("a", "삭제 02번")), names()], [MOVED(), KEPT], `다른 분의 ‘${text}’ 뒤 다른 분만 목록을 다시 봤으면 묻는다`);
  await cold("a", "오늘기록"); eq([head(await cold("a", "삭제 02번")), names()], [GONE("02"), ["커피 4500"]], `다른 분의 ‘${text}’ 뒤 내가 목록을 다시 본 뒤`);
});
// 내가 지워 당겨진 번호(V22.9.185)와 이 Worker 가 기억하는 옛 번호(V22.9.191)의 물음도, 다른 분이 목록을 봤다고 풀리지 않는다.
for (const text of ["삭제 02번", "수정 02번 금액 5000"]) {
  await stage(async ({ cold, all, names }) => {
    await all("a", [...THREE, "오늘기록", "삭제 01번"]); await cold("b", "오늘기록"); const asked = await cold("a", text);
    eq([lines(asked)[2], names()], ["지우기 전 02번: 커피 · 4,500원 (지금 01번)", KEPT], `내가 지운 뒤 다른 분이 목록을 본 다음의 ‘${text}’`);
  });
  // 한 Worker 가 이어 받아도 같다(앞 판은 방의 누가 보든 본 것으로 쳐서 묻지 않았다).
  for (const [name, mine] of [["내가 지운", true], ["웹에서 지운", false]]) await stage(async ({ warm, web, all, names }) => {
    await all("a", [...THREE, "오늘기록"], warm); if (mine) await warm("a", "삭제 01번"); else await web("생수"); await warm("b", "오늘기록"); const asked = await warm("a", text);
    eq([lines(asked)[2], names()], [`${mine ? "지우기" : "바뀌기"} 전 02번: 커피 · 4,500원 (지금 01번)`, KEPT], `같은 Worker 에서 ${name} 뒤 다른 분이 목록을 본 다음의 ‘${text}’`);
    eq([head(await warm("b", text)), names().includes("택시 9000")], [text.startsWith("삭제") ? GONE("02") : "✅ 02번 금액을 5,000원으로 변경했어요.", false], `같은 Worker 에서 ${name} 뒤 목록을 본 그분의 ‘${text}’`);
  });
  await stage(async ({ cold, warm, web, all, names }) => {
    await all("a", [...THREE, "오늘기록"]); const map = globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191, kept = new Map(map);
    await web("생수"); await cold("b", "오늘기록"); resetIsolate(); for (const [key, value] of kept) globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191.set(key, value);
    eq([lines(await warm("a", text))[2], names()], ["앞서 본 02번: 커피 · 4,500원 (지금 01번)", KEPT], `옛 목록을 기억하는 Worker 로 가면 다른 분이 목록을 본 다음에도 ‘${text}’ 에 묻는다`);
  });
}
// 지운 사이에 다른 분이 목록을 봤고 그 뒤 복구했으면, 그분의 번호는 밀렸다. 지우기 앞에 본 사람의 번호는 그대로다.
await stage(async ({ cold, all, names }) => {
  await all("a", [...THREE, "오늘기록"]); await cold("a", "삭제 01번"); await cold("b", "오늘기록"); await cold("a", "복구");
  eq([lines(await cold("b", "삭제 01번")).slice(0, 3), names().length], [[MOVED(), "지금 01번: 생수 · 910원", "바뀌기 전 01번: 커피 · 4,500원 (지금 02번)"], 3], "지운 사이에 목록을 본 분이 복구 뒤에 보낸 번호");
  eq([head(await cold("a", "삭제 02번")), names()], [GONE("02"), ["생수 910", "택시 9000"]], "지우기 앞에 본 번호는 복구 뒤에 그대로다");
});
await stage(async ({ cold, all, names }) => {
  await all("a", THREE); await cold("a", "삭제 01번"); await cold("b", "오늘기록"); await all("a", ["복구", "수정 01번 날짜 어제", "어제 수정 01번 날짜 오늘"]);
  eq([lines(await cold("b", "삭제 01번")).slice(0, 3), names().length], [[MOVED(), "지금 01번: 생수 · 910원", "바뀌기 전 01번: 커피 · 4,500원 (지금 02번)"], 3], "복구한 뒤 옮겼다 되돌렸어도 지운 사이에 본 번호는 밀렸다");
});
await stage(async ({ cold, web, all, names }) => {
  await all("a", THREE); await web("생수"); await cold("b", "빵 3000원");
  eq([lines(await cold("a", "삭제 03번")).slice(0, 3), names().length], [[MOVED(), "지금 03번: 빵 · 3,000원", "바뀌기 전 03번: 택시 · 9,000원 (지금 02번)"], 3], "번호가 바뀐 뒤 다른 분이 적은 기록이 그 번호이면 묻는다");
});
await stage(async ({ cold, web, all, names }) => {
  await all("a", ["생수 910원", "커피 4500원"]); await web("생수"); await cold("b", "빵 3000원");
  eq([head(await cold("a", "삭제 03번")).includes("03번"), (await cold("a", "삭제 03번")).text.includes("바뀌기 전"), names()], [true, false, ["커피 4500", "빵 3000"]], "번호가 바뀐 뒤에 적은 기록을 그 앞 목록의 번호로 말하지 않는다");
});

// ── 6. DB 호출 ── 평소 기록·요약은 그대로다. 번호로 지우기·값까지 적은 고치기는 답 앞에 이력 읽기 하나(그날 번호가 바뀌었으면 다시 본 때까지 둘), 목록은 답 뒤에 하나(바뀌었으면 적기까지 둘), 고른 기록을 고치는 말은 답 뒤에 적기 하나.
for (const [way, who] of [["1:1", "a 1:1"], ["단톡방", "a"]]) await stage(async ({ cold, web, all }) => {
  await all(who, [...THREE, "우유 2000원"]);
  const count = async (text) => { const seen = []; let answered = 0; const reply = await cold(who, text, { hook: (request) => { answered += 1; const all = decodeURIComponent(request.url.pathname + request.url.search) + String(request.init?.body || ""); if (all.includes("made:")) seen.push([answered, "이력"]); else if (all.includes(SEEN)) seen.push([answered, request.method === "GET" ? "본 때 읽기" : "본 때 적기"]); return null; } }); return seen.map(([at, name]) => `${at <= reply.before ? "앞" : "뒤"} ${name}`); };
  eq([await count("오늘기록"), await count("수정 02번 금액 5000")], [["뒤 이력"], ["앞 이력"]], `${way} 번호가 바뀌지 않았을 때`);
  for (const text of ["빵 3000원", "이번달", "수정 02번", "취소", "방금 삭제", "02번 4500원 삭제", "지금 삭제 02번"]) eq(await count(text), [], `${way} ‘${text}’ 는 이력을 읽지 않는다`);
  await web("생수"); eq([await count("오늘기록"), await count("수정 02번 금액 5000"), await count("삭제 02번")], [["뒤 이력", "뒤 본 때 적기"], ["앞 이력", "앞 본 때 읽기"], ["앞 이력", "앞 본 때 읽기"]], `${way} 번호가 바뀐 뒤`);
  const picked = await count("지금 수정 01번 금액 5000"); eq([picked, await count("지금 수정 01번 금액 5000")], [[], ["뒤 본 때 적기"]], `${way} 물은 답에서 고른 말`);
});

// ── 7. 읽는 칸과 판정 함수 ──
await stage(async ({ all, web }, fx) => {
  await all("a", THREE); await web("생수"); const home = fx.db.transactions.at(-1).household_id, asked = [], keep = globalThis.fetch;
  globalThis.fetch = async (input, init) => { const url = new URL(typeof input === "string" ? input : input.url); if (url.pathname.endsWith("accountbook_transaction_audit")) asked.push(Object.fromEntries(url.searchParams)); return keep(input, init); };
  try {
    const [move, ...rest] = await readKakaoMovesV229194(fx.env, home); eq([Object.keys(move), move.was, move.now, rest.length], [["id", "at", "was", "now", "made"], DAY, "", 0], "읽은 이력 한 줄");
    const since = 10 * MINUTE - (Date.now() - Date.parse(asked[0].created_at.replace("gte.", ""))); check(() => assert(Math.abs(since) < 1000, String(since)), "최근 10분만 읽는다");
    eq(asked.map(({ created_at: _, ...query }) => query), [{ select: "transaction_id,created_at,was:before_value->>transaction_date,now:after_value->>transaction_date,made:before_value->>created_at", household_id: `eq.${home}`, order: "created_at.desc,id.desc", limit: "1000" }], "그 가계부의 이력만, 내용과 금액 없이 읽는다");
    eq(await readKakaoMovesV229194(fx.env, "house-other"), [], "다른 가계부의 이력은 읽지 않는다");
  } finally { globalThis.fetch = keep; }
  // 본 때는 사람·방·1:1·가계부·날짜마다 따로다. 고른 기록의 때는 그 번호가 아직 그 기록일 때만이다.
  const moves = await readKakaoMovesV229194(fx.env, home), at = Date.now(), talk = (room, userKey, householdId = home) => ({ request: null, room, userKey, householdId }), seen = (who, seq = 1, id = "x", date = DAY) => kakaoSeenAtV229194(fx.env, who, moves, date, seq, { id }); await keepKakaoListSeenV229194(fx.env, talk("r", "u"), DAY, at, 1);
  await keepKakaoListSeenV229194(fx.env, talk("r", ""), DAY, at, 0); await keepKakaoListSeenV229194(fx.env, talk("r", "u", ""), DAY, at, 0); eq(seenRows(fx).length, 1, "누구인지·어느 가계부인지 모르면 적지 않는다");
  eq([await seen(talk("r", "u"), 2), await seen(talk("r", "u"), 1), await seen(talk("r", "x"), 2), await seen(talk("", "u"), 2), await seen(talk("r2", "u"), 2), await seen(talk("r", "u", "h2"), 2), await seen(talk("r", "u"), 2, "x", BEFORE), await seen(talk("r", ""), 2)], [at, 0, 0, 0, 0, 0, 0, 0], "본 때는 본 사람의 것이다");
  await keepKakaoPickedV229194(fx.env, talk("r", "u"), DAY, 1, { id: "x" }, at + 5); await keepKakaoPickedV229194(fx.env, talk("r", "u"), DAY, 2, { id: "x" }, at - 5);
  await keepKakaoPickedV229194(fx.env, talk("r", "u", "h2"), DAY, 1, { id: "z" }, at + 9);
  eq([await seen(talk("r", "u"), 1), await seen(talk("r", "u"), 1, "y"), await seen(talk("r", "u"), 2), await seen(talk("r", "x"), 1), await seen(talk("r", "u"), 3)], [at + 5, 0, at, 0, at], "고른 기록의 때");
  // 답을 보내기 전에는 줄만 세우고, 늦은 답·오류 답이면 적지 않는다.
  for (const [name, mark, want] of [["제때 나간 답", () => {}, 2], ["늦은 답", (request) => { request.lateV229173 = true; }, 0], ["오류 답", (request, env) => settleKakaoShownV229191(env, false), 0]]) {
    fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => !row.key.startsWith(SEEN));
    const request = { settings: new Map(), afterReply: [], messageLeases: [], createdUsers: new Set(), enabled: true }, env = { ...fx.env, __AB_KAKAO_REQUEST: request };
    for (const keep of [() => keepKakaoListSeenV229194(env, { request, room: "r", userKey: "u", householdId: home }, DAY, Date.now(), 0), () => keepKakaoPickedV229194(env, { request, room: "r", userKey: "u", householdId: home }, DAY, 1, { id: "x" }, Date.now())]) await keep(); eq([request.afterReply.length, seenRows(fx).length], [2, 0], `${name}: 답 앞에는 적지 않는다`);
    mark(request, env); for (const { job } of request.afterReply) await job(); eq(seenRows(fx).length, want, `${name} 뒤에 적은 줄`);
  }
});
{
  const row = (id, no) => ({ id, created_at: `2026-12-24T0${no}:00:00Z`, source_user_key: "" }), [a, b, c, d, e, f] = ["a", "b", "c", "d", "e", "f"].map((id, index) => row(id, index + 1));
  const T = Date.parse("2026-12-24T09:00:00Z"), cut = (item, at) => ({ id: item.id, at: T + at, was: DAY, now: "", made: item.created_at }), away = (item, at) => ({ ...cut(item, at), now: BEFORE }), into = (item, at) => ({ ...cut(item, at), was: BEFORE, now: DAY });
  const ids = (rows, moves, seq, { seenAt = -T, ...more } = {}) => kakaoMovedIdsV229194({ rows, moves, date: DAY, seq, seenAt: T + seenAt, ...more });
  eq([ids([b, c, d], [cut(a, 5)], 1), ids([b, c, d], [cut(a, 5)], 3), ids([b, c, d], [cut(a, 5)], 4), ids([b, c, d], [cut(a, 5)], 9)], [["a"], ["c"], ["d"], []], "한 건이 지워진 뒤의 번호들");
  eq([ids([a, b, c, d], [into(a, 5)], 1), ids([a, b, c, d], [into(d, 5)], 1), ids([a, b, c, d], [into(d, 5)], 4)], [["b"], [], []], "다른 날에서 들어온 기록");
  eq([ids([c, d], [cut(b, 9), away(a, 5)], 2), ids([c, d], [cut(b, 9), away(a, 5)], 2, { seenAt: 5 }), ids([c, d], [cut(b, 9), away(a, 5)], 2, { seenAt: 9 })], [["c"], ["c"], []], "두 번 바뀐 번호와 그사이 본 때");
  eq(ids([d, e, f], [cut(c, 9), cut(b, 7), cut(a, 5)], 4), ["f", "e"], "세 번 바뀌었어도 나중 둘까지만 보인다");
  eq([ids([a, b, c], [into(a, 9), away(a, 5)], 2), ids([b, c], [away(a, 9), into(a, 5), away(a, 3)], 2)], [[], ["b"]], "오간 기록은 처음과 지금만 견준다");
  // 내가 지운 것(복구 목록)은 번호를 되짚을 때만 쓴다: 그것만으로는 묻지 않고(V22.9.185 가 본다), 그 앞의 일은 함께 되돌린다.
  const mine = (item, seq) => [{ row: item, seq }];
  eq([ids([b, c, d], [cut(a, 5)], 2, { items: mine(a, 1) }), ids([c, d], [cut(b, 9), cut(a, 5)], 2, { items: mine(b, 1) }), ids([c, d], [cut(b, 9), cut(a, 5)], 1, { items: mine(b, 1) }), ids([c, d], [cut(a, 9), cut(b, 5)], 2, { items: mine(b, 2) })], [[], [], [], ["c"]], "내가 지운 기록과 섞였을 때");
  eq([ids([b, c, d], [cut(a, 5)], 3, { mine: (item) => item === d }), ids([b, c, { ...d, created_at: new Date(T + 9).toISOString() }], [cut(a, 5)], 3, { mine: (item) => item.id === "d" })], [["c"], []], "번호가 바뀐 뒤 내가 적은 기록");
  const later = { ...d, created_at: new Date(T + 9).toISOString() }; eq([ids([b, later], [cut(a, 5)], 3), ids([b, later], [cut(a, 5)], 2), ids([b, later], [cut(a, 12)], 3)], [[], ["b"], ["d"]], "바뀐 뒤에 적은 기록은 그 앞 목록에 없다");
  const back = { ...a, updated_at: new Date(T + 8).toISOString() }; eq([ids([back, b, c], [cut(a, 5)], 1), ids([back, b, c], [cut(a, 5)], 1, { seenAt: 6 }), ids([back, b, c], [cut(a, 5)], 1, { seenAt: 8 }), ids([{ ...back, updated_at: "" }, b, c], [cut(a, 5)], 1, { seenAt: 4 }), ids([b, back, c], [away(a, 5)], 1, { seenAt: 6 })], [[], ["b"], [], [], []], "지웠다 복구한 기록");
  eq([ids([a, b, c], [into(a, 9), away(a, 8), cut(a, 5)], 1, { seenAt: 6 }), ids([a, b, c], [into(a, 9), away(a, 8), cut(a, 5)], 1), ids([b, c], [away(a, 8), cut(a, 5)], 1, { seenAt: 6 })], [["b"], [], []], "복구한 뒤 또 옮긴 기록");
  eq([ids([{ ...a, updated_at: new Date(T + 9).toISOString() }, b, c], [into(a, 5)], 1, { seenAt: 6 }), ids([{ ...a, updated_at: new Date(T + 7).toISOString() }, c, d], [cut(b, 9), cut(a, 5)], 2, { seenAt: 6 })], [[], ["b"]], "옮겨 온 뒤 고친 것은 복구가 아니고, 복구는 일어난 차례에 끼운다");
  eq(ids([{ ...a, updated_at: new Date(T + 12).toISOString() }, c, d], [cut(b, 9), cut(a, 5)], 2, { seenAt: 6 }), ["d"], "나중에 복구한 것을 먼저 되돌린다");
  const told = (seq, untold) => ({ items: [{ row: a, seq, ...(untold ? { untold } : {}) }] }); eq([ids([b, c], [cut(a, 5)], 1, told(1, true)), ids([b, c], [cut(a, 5)], 1, told(1, false)), ids([b, c], [cut(a, 5)], 2, told(1, true)), ids([c, d], [cut(b, 9), cut(a, 5)], 1, { items: [{ row: b, seq: 1 }, { row: a, seq: 1, untold: true }] })], [["a"], [], [], []], "지운 답이 이어받은 기록을 알리지 않은 번호");
  eq([ids([b], [], 1), ids([], [cut(a, 5)], 1), ids([b], undefined, 1), kakaoMovedIdsV229194()], [[], ["a"], [], []], "빈 자료");
}
finish();
