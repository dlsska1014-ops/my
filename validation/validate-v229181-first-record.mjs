// V22.9.181 첫 기록 고침 — 새 1:1 사용자의 첫 기록이 요청당 DB 호출 한도(50)에 닿아, 저장이 확인된 기록의 표식(pending_write)을 지우지 못하고 남던 결함.
//  · 표식이 남은 채 그 기록을 고치거나 지우면 내용이 표식과 달라져, 그 사람의 다음 기록이 10분 동안 ‘앞서 보낸 기록의 저장 결과를 아직 확인하지 못해 …’ 로 거절됐다
//    (‘밥 4500원’ → ‘수정 01번 금액 6000원’ → ‘택시 11000원’). 같은 글을 다시 보내면 표식 시각만 새로 바뀌어 기한이 끝없이 밀렸다.
//  · 고침: ① 첫 기록의 DB 호출을 줄였다(운영 설정에서 50 → 43, 답 전 43 → 35). ② 표식 지우기의 몫을 앞선 선택 작업이 남겨 두되, 잠금 해제 몫은 쓰지 않는다. ③ 지우기가 한 번 실패하면 한 번 더.
//    ④ 표식의 번호가 모두 저장돼 있으면(그 뒤 고쳤어도) 앞 전송은 끝난 것으로 본다. ⑤ 첫 가계부 고르기는 읽은 그대로일 때만 쓴다(늦게 반영된 쓰기가 그사이 새로 고른 가계부를 덮지 않는다).
//    ⑥ 거절한 답은 이용 집계에 오류로 센다(예전에는 ok).
// 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 운영과 같은 설정(식별 링크 RPC·이용 집계·계정 잇기 켜짐). 바탕 코드(V22.9.180)에서는 대표 조합·결함 주입 단언 대부분이 실패한다.
import { AsyncLocalStorage } from "node:async_hooks";
import { app, BASE, counter, failure, fixture, intercept, withClock } from "./lib-audit-v22934.mjs";
import { claimOperationLease, deferKakaoAfterReply, kakaoAfterReplyReserveV229181, releaseOperationLease, runKakaoAfterReply } from "../src/modules/runtime/leases.js";

const { ok, done } = counter("V22.9.181 첫 기록 고침(새 1:1 사용자의 첫 기록 DB 호출·저장 확인 표식 정리·잠금 해제 먼저·첫 가계부 고르기) 검사 통과");
const failures = [];
const check = (fn, label) => { try { fn(); ok(true, label); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 500)}`); } };
const assert = (value, message) => { if (!value) throw new Error(message); };
const show = (value) => JSON.stringify(value).slice(0, 420);

const SECRET = "validate-v229181-first-record-secret";
const DAY = "2026-12-16"; // 2026-12-16 12:00 KST
const TODAY = "2026-12-16", YESTERDAY = "2026-12-15";
const APP_ID = "918100001";
const LIMIT = 50, FIRST_CAP = 45; // 요청 한도 / 새 1:1 사용자의 첫 기록 상한(예전 50)
const BLOCKED = "앞서 보낸 기록의 저장 결과를 아직 확인하지 못해 이번 내용은 저장하지 않았어요. 앞 기록을 확인한 뒤 이번 내용은 잠시 뒤(길어야 10분) 다시 보내 주세요.";
const EDITED_TEXT = (said) => `이번 내용은 저장하지 않았어요.\n조금 전 같은 문장으로 저장한 기록이 있고, 그 뒤에 그 기록의 내용이 바뀌었어요.\n같은 지출이 한 번 더 있었다면 문장 끝에 낱말을 하나 덧붙여 다시 보내 주세요. 예: ‘${said} 두 번째’`;
const LATE = "기록 저장은 완료되었지만 선택 상태 준비가 지연됐어요. ‘가계부전환’에서 내 개인 가계부를 선택할 수 있어요.";
const embedSupport = { ...globalThis.__AB_POSTGREST_EMBED_SUPPORT };

// 두 Worker 의 기억(이름 → 저장소). 둘째 것은 아래에서 번들을 한 번 더 불러와 채운다.
const abNames = () => Object.getOwnPropertyNames(globalThis).filter((name) => /^__AB_/.test(name));
const firstMemory = Object.fromEntries(abNames().map((name) => [name, globalThis[name]]));
const secondMemory = {};
function resetIsolate() {
  for (const memory of [Object.fromEntries(abNames().map((name) => [name, globalThis[name]])), secondMemory]) for (const value of Object.values(memory)) value?.clear?.();
  // 관계 조회를 거절시킨 장면의 기억(되풀이해 묻지 않으려고 이 메모리에 남긴다)이 다음 장면의 호출 수를 바꾸지 않게 처음 값으로 되돌린다.
  const support = globalThis.__AB_POSTGREST_EMBED_SUPPORT;
  if (support) { for (const key of Object.keys(support)) delete support[key]; Object.assign(support, embedSupport); }
  if (Array.isArray(globalThis.__AB_OPS_EVENTS)) globalThis.__AB_OPS_EVENTS.length = 0;
}
// 다른 Worker: 번들을 한 번 더 불러와 그 Worker 만의 기억(처리 중인 요청·되풀이 막기 — 불러올 때 만든 __AB_ 저장소)을 갖게 한다. 저장소(픽스처)만 함께 쓴다.
for (const name of abNames()) delete globalThis[name];
const { default: secondWorker } = await import("../src/index.js?worker=v229181-second");
for (const name of abNames()) { secondMemory[name] = globalThis[name]; delete globalThis[name]; }
Object.assign(globalThis, firstMemory);
check(() => assert(secondWorker !== app && typeof secondWorker?.fetch === "function" && ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD"].every((name) => secondMemory[name] instanceof Map && firstMemory[name] instanceof Map && secondMemory[name] !== firstMemory[name]), show(Object.keys(secondMemory))), "0 둘째 Worker 의 기억은 첫째와 따로다");
// 요청 하나하나가 자기를 시작한 말의 훅만 거친다(겹친 두 말의 DB 요청을 가른다).
const turn = new AsyncLocalStorage();
const opsEvents = (kind) => (globalThis.__AB_OPS_EVENTS || []).filter((event) => event.kind === kind);
const settings = (fx) => fx.db.accountbook_settings || [];
const markers = (fx) => settings(fx).filter((row) => String(row.key).includes(":pending_write:") && String(row.value || "").startsWith("{")).length;
const locks = (fx) => (fx.db.accountbook_operation_locks || []).filter((row) => Date.parse(row.locked_until) > Date.now()).length;
const linkOf = (fx) => JSON.parse(settings(fx).find((row) => row.key === "user_identity_links")?.value || "{}")[`kakao_login:${APP_ID}`]?.user_id || "";
const settingJson = (fx, prefix) => { const row = settings(fx).find((item) => String(item.key).startsWith(prefix)); return row ? JSON.parse(row.value) : null; };
const isMarkerDelete = ({ url, method }) => method === "DELETE" && url.pathname === "/rest/v1/accountbook_settings" && String(url.searchParams.get("key") || "").includes(":pending_write:");
const bodyOf = (init) => { try { return JSON.parse(String(init?.body || "null")); } catch (_) { return null; } };
const isCompletion = ({ url, method, init }) => { const body = method === "POST" && url.pathname === "/rest/v1/accountbook_settings" ? bodyOf(init) : null; return Array.isArray(body) && body.some((row) => String(row?.key).startsWith("kakao_first_record_done_v22928:")); };
const isSelectionInsert = ({ url, method, init }) => method === "POST" && url.pathname === "/rest/v1/accountbook_settings" && String(bodyOf(init)?.key || "").startsWith("kakao_selected_household_v2251:");

// 새 사람 한 명과 그 사람의 말. hook = 이 말의 DB 요청을 가로채는 함수(실패·지연·끼어들기 주입). together = 이 Worker 가 기억하는 것(처리 중인 요청·되풀이 막기)을 비우지 않는다. worker = 받는
// Worker. 답 뒤의 일까지 끝난 다음의 상태를 돌려준다.
function person(fx, { withApp = true, room = "", key = "v181-new", worker = app } = {}) {
  const properties = { botUserKey: key, ...(withApp ? { appUserId: APP_ID } : {}) };
  return async function say(utterance, { hook = null, together = false } = {}) {
    if (!together) for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_KAKAO_REPEAT_GUARD"]) (worker === app ? globalThis : secondMemory)[name]?.clear?.();
    const jobs = [];
    const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance: room ? `@말해가계부 ${utterance}` : utterance, lang: "ko", user: { id: key, type: "botUserKey", properties } };
    if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
    const known = new Set(fx.db.transactions.map((row) => row.id));
    const metrics = [];
    let calls = 0;
    return turn.run(async (request) => {
      if (request.url.hostname !== "mock.supabase.co") return null;
      calls += 1;
      if (request.url.pathname.endsWith("/record_nlu_metric")) metrics.push(bodyOf(request.init)?.p_result);
      return hook ? hook(request, calls) : null;
    }, async () => {
      const response = await worker.fetch(new Request(`${BASE}/skill`, {
        method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
        body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }),
      }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
      const before = calls;
      const data = await response.json();
      for (let round = 0; round < 8 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
      const outputs = data?.template?.outputs || [];
      return {
        status: response.status, data, before, calls, metrics,
        text: outputs.map((o) => o.simpleText?.text || [o.textCard?.title, o.textCard?.description].filter(Boolean).join("\n")).filter(Boolean).join("\n"),
        rows: fx.db.transactions.filter((row) => !known.has(row.id)),
      };
    });
  };
}
async function scene(name, task) {
  try {
    await withClock(DAY, () => fixture(async (fx) => {
      resetIsolate();
      Object.assign(fx.env, {
        KAKAO_SKILL_SECRET: SECRET, KAKAO_ACCOUNT_LINK_ENABLED: "1", AB_IDENTITY_LINKS_LOOKUP: "rpc", NLU_METRICS_ENABLED: "1", KAKAO_LOGIN_ENABLED: "1",
        KAKAO_REST_API_KEY: "synthetic-rest-key", PUBLIC_BASE_URL: BASE, KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback`,
      });
      const stop = intercept((request) => turn.getStore()?.(request) ?? null);
      try { await task(fx); } finally { stop(); resetIsolate(); }
    }));
  } catch (error) { failures.push(`장면 ‘${name}’ 이 끝까지 가지 못함: ${String(error?.stack || error).split(/\r?\n/).slice(0, 3).join(" | ").slice(0, 400)}`); }
}
// 첫 조회 하나의 응답을 잃는다(저장소 클라이언트가 한 번 더 보낸다).
const loseFirstRead = () => { let lost = false; return ({ method }) => { if (!lost && method === "GET") { lost = true; throw new TypeError("synthetic lost read"); } return null; }; };
const amountsOf = (fx, uid) => fx.db.transactions.filter((row) => row.user_id === uid).map((row) => Number(row.amount));

// ── 1. 대표 조합 11(B11 전수 840 조합을 대표하는 것) ─────────────────────────────────────────────
// [이름, { 앱 식별자, 채널, 첫 조회 재시도 }, 첫 말, 첫 기록들, 둘째 말, 답 전 상한, 전체 상한, 셋째 말까지의 금액]
const EXPENSE = "expense", INCOME = "income";
const BAP = [{ type: EXPENSE, amount: 4500, category: "외식", transaction_date: TODAY }];
const COMBOS = [
  ["1", {}, "밥 4500원", BAP, "수정 01번 금액 6000원", 35, 43, [6000, 11000]],
  ["2", { withApp: false }, "밥 4500원", BAP, "수정 01번 금액 6000원", 34, 42, [6000, 11000]],
  ["3", { retry: true }, "밥 4500원", BAP, "삭제 01번", 36, 44, [11000]],
  ["4", { retry: true }, "커피 4500원", [{ type: EXPENSE, amount: 4500, category: "카페/간식", transaction_date: TODAY }], "수정 01번 금액 6000원", 36, 44, [6000, 11000]],
  ["5", {}, "월급 4500원", [{ type: INCOME, amount: 4500, transaction_date: TODAY }], "수정 01번 금액 6000원", 35, 43, [6000, 11000]],
  ["6", { retry: true }, "밥 4500원\n버스 3200원", [...BAP, { type: EXPENSE, amount: 3200, category: "교통", transaction_date: TODAY }], "밥 4500원\n버스 3200원", 36, 44, [4500, 3200, 11000]],
  ["7", { withApp: false }, "어제 밥 4500원", [{ ...BAP[0], transaction_date: YESTERDAY }], "어제 삭제 01번", 34, 42, [11000]],
  ["8", {}, "밥 4500원 카드", [{ ...BAP[0], payment_method: "카드" }], "오늘기록", 35, 43, [4500, 11000]],
  ["9", { withApp: false, retry: true }, "모모네 4500원", [{ type: EXPENSE, amount: 4500, transaction_date: TODAY }], "버스 1500원", 35, 43, [4500, 1500, 11000]],
  ["10", { retry: true, room: "v181-room" }, "밥 4500원\n버스 3200원", [...BAP, { type: EXPENSE, amount: 3200, category: "교통", transaction_date: TODAY }], "밥 4500원\n버스 3200원", 27, 40, [4500, 3200, 11000]],
  ["11", { withApp: false, retry: true, room: "v181-old-room", host: true }, "모모네 4500원", [{ type: EXPENSE, amount: 4500, transaction_date: TODAY }], "수정 02번 금액 6000원", 21, 33, [6000, 11000]],
];
async function validateKakaoFirstRecordBudgetV229181() {
  const measured = [];
  for (const [no, { withApp = true, room = "", retry = false, host = false }, first, expected, second, beforeCap, totalCap, amounts] of COMBOS) {
    const label = `${no}번 ${host ? "기존 방" : room ? "새 방" : "1:1"} ‘${first.replace(/\n/g, "⏎")}’ → ‘${second.replace(/\n/g, "⏎")}’`;
    await scene(label, async (fx) => {
      if (host) { const opened = await person(fx, { withApp: false, room, key: "v181-host" })("점심 9000원"); assert(opened.rows.length === 1, `방 준비 ${show(opened.text)}`); }
      const say = person(fx, { withApp, room });
      const one = await say(first, { hook: retry ? loseFirstRead() : null });
      measured.push(`${no}:${one.before}/${one.calls}`);
      check(() => {
        assert(one.rows.length === expected.length, `기록 ${one.rows.length}건 — ${show(one.text)}`);
        expected.forEach((want, i) => { for (const [column, value] of Object.entries(want)) assert(String(one.rows[i][column]) === String(value), `${column}: ${show(one.rows[i][column])} ≠ ${show(value)}`); });
        assert(new Set(one.rows.map((row) => `${row.user_id}|${row.household_id}`)).size === 1, "두 줄의 사람·가계부가 다르다");
      }, `1 ${label}: 첫 기록이 읽은 그대로 저장된다`);
      check(() => assert(one.before <= beforeCap && one.calls <= totalCap && one.calls <= FIRST_CAP, `DB 호출 ${one.before}/${one.calls}(상한 ${beforeCap}/${totalCap})`), `1 ${label}: 첫 요청의 DB 호출이 상한 안이다`);
      check(() => assert(markers(fx) === 0 && locks(fx) === 0, `표식 ${markers(fx)}개·잠금 ${locks(fx)}개`), `1 ${label}: 첫 요청 뒤 표식·잠금이 남지 않는다`);
      const uid = one.rows[0].user_id, hid = one.rows[0].household_id;
      check(() => {
        const history = settingJson(fx, `kakao_first_record_history_v22928:${uid}`);
        assert(history?.version === 1 && history.user_id === uid, `이력 ${show(history)}`);
        if (room) return;
        const doneRow = settingJson(fx, "kakao_first_record_done_v22928:"), marker = settingJson(fx, "kakao_first_record_v22928:");
        assert(doneRow?.version === 1 && doneRow.user_id === uid, `완료 표식 ${show(doneRow)}`);
        assert(marker?.state === "complete" && marker.user_id === uid && marker.completed_at && marker.created_at, `준비 표식 ${show(marker)}`);
        const selected = settings(fx).filter((row) => row.key === `kakao_selected_household_v2251:${uid}`);
        assert(selected.length === 1 && selected[0].value === hid, `고른 가계부 ${show(selected)}`);
      }, `1 ${label}: 첫 사용 완료·이력·고른 가계부가 남는다`);
      if (withApp) check(() => assert(linkOf(fx) === uid, `별칭 주인 ${show(linkOf(fx))}`), `1 ${label}: 앱 별칭이 기록한 사람에게 이어진다`);
      const firstIds = one.rows.map((row) => row.id);
      const two = await say(second);
      check(() => {
        assert(two.calls <= LIMIT, `DB 호출 ${two.calls}`);
        const target = fx.db.transactions.find((row) => row.id === firstIds[0]);
        if (/^수정/.test(second)) assert(Number(target?.amount) === 6000 && two.rows.length === 0, `고친 금액 ${target?.amount} — ${show(two.text)}`);
        if (/삭제/.test(second)) assert(!target && two.rows.length === 0, `지운 뒤에도 남음 — ${show(two.text)}`);
        if (second === first || second === "오늘기록") assert(two.rows.length === 0, `기록 ${two.rows.length}건이 더 생김 — ${show(two.text)}`);
      }, `1 ${label}: 둘째 말이 그 기록에만 듣는다`);
      const three = await say("택시 11000원");
      check(() => {
        assert(!three.text.includes("저장하지 않았어요"), `거절 — ${show(three.text)}`);
        assert(three.rows.length === 1 && Number(three.rows[0].amount) === 11000 && three.rows[0].user_id === uid && three.rows[0].household_id === hid, `기록 ${three.rows.length}건 — ${show(three.text)}`);
        assert(show(amountsOf(fx, uid)) === show(amounts), `금액 ${show(amountsOf(fx, uid))}`);
        assert(three.calls <= LIMIT && markers(fx) === 0 && locks(fx) === 0, `DB ${three.calls}·표식 ${markers(fx)}·잠금 ${locks(fx)}`);
      }, `1 ${label}: 셋째 말 ‘택시 11000원’ 이 저장된다`);
      if (room) check(() => { for (const reply of [one, two, three]) { const json = JSON.stringify(reply.data); assert(!/quickReplies|commerceCard|carousel/i.test(json), show(json)); } }, `1 ${label}: 단톡방 답에 못 쓰는 카드·빠른 답이 없다`);
    });
  }
  return measured;
}

// ── 2. 완료 세 줄을 한 번에 쓰다 응답을 잃었을 때 ─────────────────────────────────────────────
async function validateKakaoFirstCompletionV229181() {
  await scene("완료 묶음이 저장된 뒤 응답을 잃음", async (fx) => {
    let lost = 0, rereads = 0;
    const say = person(fx);
    const one = await say("밥 4500원", { hook: async (request) => {
      if (isCompletion(request)) { lost += 1; await request.forward(); throw new TypeError("synthetic lost response"); }
      if (lost && request.method === "GET" && decodeURIComponent(request.url.search).includes("kakao_first_record_done_v22928:")) rereads += 1;
      return null;
    } });
    check(() => assert(lost === 1 && rereads === 1, `쓰기 ${lost}번·다시 읽기 ${rereads}번`), "2 완료 응답 유실: 쓰기는 다시 보내지 않고 한 번만 다시 읽는다");
    check(() => assert(one.rows.length === 1 && one.text.includes("저장했어요") && !one.text.includes(LATE), show(one.text)), "2 완료 응답 유실: 다시 읽어 확인되면 보통 때와 같은 저장 답이다");
    check(() => assert(markers(fx) === 0 && locks(fx) === 0 && one.calls <= LIMIT, `표식 ${markers(fx)}·잠금 ${locks(fx)}·DB ${one.calls}`), "2 완료 응답 유실: 표식·잠금이 남지 않는다");
  });
}
async function validateKakaoFirstCompletionRetryV229181() {
  await scene("완료 묶음이 저장되지 않고 응답을 잃음", async (fx) => {
    let dropped = 0;
    const say = person(fx);
    const one = await say("밥 4500원", { hook: (request) => { if (isCompletion(request)) { dropped += 1; throw new TypeError("synthetic lost request"); } return null; } });
    check(() => assert(dropped === 1 && one.rows.length === 1 && one.text.includes("저장했어요") && one.text.includes(LATE), `${dropped}번 — ${show(one.text)}`), "2 완료 묶음 못 씀: 기록은 저장됐고 결과 안내가 지연됐다고 답한다");
    check(() => assert(settingJson(fx, "kakao_first_record_v22928:")?.state === "pending" && !settingJson(fx, "kakao_first_record_done_v22928:"), "완료로 남았다"), "2 완료 묶음 못 씀: 세 줄은 하나도 들어가지 않는다");
    const again = await say("밥 4500원");
    check(() => assert(again.rows.length === 0 && fx.db.transactions.filter((row) => row.raw_text === "밥 4500원").length === 1, `기록 ${again.rows.length}건 더`), "2 완료 묶음 못 씀: 같은 말을 다시 보내도 한 건이다");
    check(() => assert(settingJson(fx, "kakao_first_record_v22928:")?.state === "complete" && settingJson(fx, "kakao_first_record_done_v22928:")?.version === 1 && markers(fx) === 0 && locks(fx) === 0, "완료로 바뀌지 않았다"), "2 완료 묶음 못 씀: 다시 보낸 말이 첫 사용 준비를 마친다");
    const households = new Set(fx.db.household_members.filter((row) => row.user_id === one.rows[0].user_id).map((row) => row.household_id));
    check(() => assert(households.size === 1, `가계부 ${households.size}개`), "2 완료 묶음 못 씀: 개인 가계부는 하나다");
  });
  await scene("완료 묶음을 저장소가 분명히 거절함", async (fx) => {
    let tries = 0, rereads = 0;
    const one = await person(fx)("밥 4500원", { hook: (request) => {
      if (isCompletion(request)) { tries += 1; return failure(400, "synthetic rejection"); }
      if (tries && request.method === "GET" && decodeURIComponent(request.url.search).includes("kakao_first_record_done_v22928:")) rereads += 1;
      return null;
    } });
    check(() => assert(tries === 1 && rereads === 0 && one.text.includes(LATE) && one.rows.length === 1, `${tries}번·다시 읽기 ${rereads}번 — ${show(one.text)}`), "2 완료 묶음 거절: 분명한 거절은 다시 읽지 않고 지연 안내다");
  });
}

// ── 3. 표식 지우기 실패 ───────────────────────────────────────────────────────────────────
const deleteFails = (times) => { const state = { failed: 0 }; state.hook = (request) => { if (isMarkerDelete(request) && state.failed < times) { state.failed += 1; return failure(503, "synthetic delete failure"); } return null; }; return state; };
async function validateKakaoCleanupRetryV229181() {
  await scene("표식 지우기가 한 번 실패", async (fx) => {
    const say = person(fx), down = deleteFails(1);
    const one = await say("밥 4500원", { hook: down.hook });
    check(() => assert(down.failed === 1 && one.rows.length === 1 && markers(fx) === 0 && one.calls <= FIRST_CAP, `실패 ${down.failed}·표식 ${markers(fx)}·DB ${one.calls}`), "3 지우기 한 번 실패: 한 번 더 지워 표식이 남지 않는다");
    check(() => assert(opsEvents("kakao_pending_cleanup_failed").length === 0, "실패로 남겼다"), "3 지우기 한 번 실패: 다시 해서 됐으면 관제에 남기지 않는다");
    await say("수정 01번 금액 6000원");
    const taxi = await say("택시 11000원");
    check(() => assert(taxi.rows.length === 1, show(taxi.text)), "3 지우기 한 번 실패: 고친 뒤의 다음 기록이 저장된다");
  });
}
async function validateKakaoCleanupFailureV229181() {
  const start = async (fx, { quiet = false } = {}) => {
    const say = person(fx), down = deleteFails(2);
    const one = await say("밥 4500원", { hook: down.hook });
    if (quiet) { assert(down.failed === 2 && one.rows.length === 1 && markers(fx) === 1, "표식이 남은 첫 기록을 만들지 못했다"); return { say, one }; }
    check(() => assert(down.failed === 2 && one.rows.length === 1 && one.text.includes("저장했어요") && markers(fx) === 1 && locks(fx) === 0, `실패 ${down.failed}·표식 ${markers(fx)}·잠금 ${locks(fx)}`), "3 지우기 두 번 실패: 기록 답은 그대로, 표식 하나가 남고 잠금은 풀린다");
    check(() => assert(opsEvents("kakao_pending_cleanup_failed").length === 1, show(opsEvents("kakao_pending_cleanup_failed"))), "3 지우기 두 번 실패: 관제에 한 줄 남긴다");
    return { say, one };
  };
  await scene("표식이 남은 채 고침", async (fx) => {
    const { say } = await start(fx);
    await say("수정 01번 금액 6000원");
    const taxi = await say("택시 11000원");
    check(() => assert(taxi.rows.length === 1 && markers(fx) === 0, `${show(taxi.text)} 표식 ${markers(fx)}`), "3 표식이 남은 채 고침: 번호가 저장돼 있으므로 다음 기록이 저장되고 표식도 지워진다(예전: 10분 동안 거절)");
  });
  await scene("표식이 남은 채 고치고 같은 말을 다시 보냄", async (fx) => {
    const { say, one } = await start(fx);
    await say("수정 01번 금액 6000원");
    const markerAt = () => JSON.parse(settings(fx).find((row) => String(row.key).includes(":pending_write:") && String(row.value).startsWith("{"))?.value || "{}").at;
    const at = markerAt();
    for (const turn of ["", " 한 번 더"]) {
      const again = await say("밥 4500원");
      check(() => assert(again.rows.length === 0 && markers(fx) === 1 && markerAt() === at && locks(fx) === 0 && show(amountsOf(fx, one.rows[0].user_id)) === "[6000]" && again.text === EDITED_TEXT("밥 4500원"), `${show(again.text)} ${show(amountsOf(fx, one.rows[0].user_id))} 표식 ${markers(fx)}·시각 ${markerAt() - at}`),
        `3 고친 뒤 같은 말${turn}(앞 전송이 늦게 다시 온 것일 수 있다): 저장하지 않고 그 뒤에 바뀌었다고 알린다. 표식과 그 시각은 그대로다(예전: ‘저장 확인이 지연’ 이 이어지고 기한이 밀렸다)`);
    }
    const more = await say("밥 4500원 두 번째");
    check(() => assert(more.rows.length === 1 && markers(fx) === 0 && show(amountsOf(fx, one.rows[0].user_id)) === "[6000,4500]", `${show(more.text)} ${show(amountsOf(fx, one.rows[0].user_id))}`), "3 … 안내대로 낱말을 덧붙여 보내면(또 산 것) 저장되고 남은 표식도 지워진다");
  });
  await scene("표식의 기한이 지난 뒤 같은 말", async (fx) => {
    const { say, one } = await start(fx);
    await say("수정 01번 금액 6000원");
    const row = settings(fx).find((item) => String(item.key).includes(":pending_write:") && String(item.value).startsWith("{"));
    const aged = (ms) => { row.value = JSON.stringify({ ...JSON.parse(row.value), at: Date.now() - ms }); };
    aged(10 * 60 * 1000 - 20000);
    const early = await say("밥 4500원");
    check(() => assert(early.rows.length === 0 && early.text === EDITED_TEXT("밥 4500원"), show(early.text)), "3 기한(10분) 전의 같은 말은 저장하지 않는다");
    aged(10 * 60 * 1000);
    // 저장하기 전에 실패하면(겹친 기록 확인) 이번에 새로 적은 표식을 지운다 — 앞 전송은 이미 끝났으므로 지킬 번호가 없다.
    const down = await say("밥 4500원", { hook: ({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/transactions" && url.searchParams.has("transaction_date") ? failure(503, "synthetic read failure") : null) });
    check(() => assert(down.rows.length === 0 && markers(fx) === 0 && locks(fx) === 0, `${show(down.text)} 표식 ${markers(fx)}`), "3 기한이 지난 뒤 저장하기 전에 실패하면 새로 적은 표식을 남기지 않는다");
    const later = await say("밥 4500원");
    check(() => assert(later.rows.length === 1 && later.rows[0].id !== one.rows[0].id && markers(fx) === 0 && show(amountsOf(fx, one.rows[0].user_id)) === "[6000,4500]", `${show(later.text)} ${show(amountsOf(fx, one.rows[0].user_id))}`), "3 기한이 지난 같은 말은 새 기록으로 저장한다");
  });
  await scene("기한이 지난 표식을 바로 새 기록이 덮음", async (fx) => {
    const { say, one } = await start(fx);
    await say("수정 01번 금액 6000원");
    const row = settings(fx).find((item) => String(item.key).includes(":pending_write:") && String(item.value).startsWith("{"));
    row.value = JSON.stringify({ ...JSON.parse(row.value), at: Date.now() - 10 * 60 * 1000 });
    const later = await say("밥 4500원");
    check(() => assert(later.rows.length === 1 && later.rows[0].id !== one.rows[0].id && markers(fx) === 0 && show(amountsOf(fx, one.rows[0].user_id)) === "[6000,4500]", `${show(later.text)} ${show(amountsOf(fx, one.rows[0].user_id))}`), "3 표식이 남아 있어도 기한이 지났으면 새 번호로 저장하고 표식을 지운다");
  });
  await scene("표식이 남은 채 날짜를 옮기고 같은 말", async (fx) => {
    const { say, one } = await start(fx);
    await say("수정 01번 날짜 어제");
    const again = await say("밥 4500원");
    const row = fx.db.transactions.find((item) => item.id === one.rows[0].id);
    check(() => assert(row.transaction_date === YESTERDAY && again.rows.length === 0 && again.text === EDITED_TEXT("밥 4500원") && !again.text.includes("오늘"), `${row.transaction_date} ${show(again.text)}`), "3 날짜를 옮긴 뒤 같은 말: 오늘 기록이 있다고 하지 않는다");
  });
  // 고친 뒤 자동 재전송 둘이 겹친다(Codex 재검토 P1-03): A 의 DB 요청 하나하나의 직전마다 다른 Worker 의 B 가 끝까지 처리된다. 어느 자리에서도 고치기 전 금액이 다시 저장되지 않는다.
  {
    const bad = [];
    let positions = 0;
    for (let at = 1; at <= 60; at += 1) {
      let reached = false;
      await scene(`겹친 재전송 ${at}`, async (fx) => {
        const { say, one } = await start(fx, { quiet: true });
        await say("수정 01번 금액 6000원");
        const other = person(fx, { worker: secondWorker });
        let running = null;
        const outer = await say("밥 4500원", { hook: async (request, call) => { if (call === at && !running) { reached = true; running = other("밥 4500원"); await running; } return null; } });
        if (!reached) return;
        const inner = await running;
        positions += 1;
        const amounts = show(amountsOf(fx, one.rows[0].user_id));
        if (amounts !== "[6000]" || [outer, inner].some((reply) => reply.text.includes("저장했어요")) || locks(fx)) bad.push([at, amounts, outer.text.slice(0, 40), inner.text.slice(0, 40), locks(fx)]);
      });
      if (!reached) break;
    }
    check(() => assert(positions >= 8 && !bad.length, `${positions}자리 ${show(bad)}`), "3 고친 뒤 같은 말 둘이 겹침(A 의 DB 요청마다 B 를 먼저 끝냄): 어느 자리에서도 6,000원 한 건 그대로다");
  }
  await scene("두 건을 보낸 뒤 하나를 고치고 같은 말을 다시 보냄", async (fx) => {
    const say = person(fx), down = deleteFails(2);
    const one = await say("밥 4500원\n우유 3000원", { hook: down.hook });
    check(() => assert(one.rows.length === 2 && markers(fx) === 1, `${show(one.text)} 표식 ${markers(fx)}`), "3 두 건짜리 첫 기록 뒤 표식이 남음");
    // 같은 때 저장된 두 건의 번호는 기록 번호(무작위) 차례라 목록에서 읽는다.
    const milk = /(\d\d)번 우유/.exec((await say("오늘기록")).text)?.[1];
    const fixed = await say(`수정 ${milk}번 금액 3300원`);
    check(() => assert(show(amountsOf(fx, one.rows[0].user_id).sort((a, b) => a - b)) === "[3300,4500]", `${milk}번 ${show(fixed.text)}`), "3 두 건 가운데 우유를 고침");
    const again = await say("밥 4500원\n우유 3000원");
    check(() => assert(again.rows.length === 0 && markers(fx) === 1 && show(amountsOf(fx, one.rows[0].user_id).sort((a, b) => a - b)) === "[3300,4500]" && again.text === "이번에 보낸 2건은 하나도 저장하지 않았어요.\n조금 전 같은 문장으로 저장했고 그 뒤에 바뀐 기록이 있는 내용: ‘밥 4500원’, ‘우유 3000원’\n같은 지출이 한 번 더 있었다면 걸린 문장마다 끝에 낱말을 하나 덧붙여 전체를 다시 보내 주세요. 예: ‘밥 4500원 두 번째’", `${show(again.text)} ${show(amountsOf(fx, one.rows[0].user_id))}`), "3 두 건 가운데 하나를 고친 뒤 같은 말: 어느 것도 새로 저장하지 않는다");
    const taxi = await say("택시 11000원");
    check(() => assert(taxi.rows.length === 1 && markers(fx) === 0, `${show(taxi.text)} 표식 ${markers(fx)}`), "3 … 그다음 기록은 저장되고 남은 표식도 지워진다");
  });
  await scene("표식이 남은 채 고치지 않고 같은 말을 다시 보냄", async (fx) => {
    const { say, one } = await start(fx);
    const again = await say("밥 4500원");
    check(() => assert(again.rows.length === 0 && markers(fx) === 0 && show(amountsOf(fx, one.rows[0].user_id)) === "[4500]", `${show(again.text)} ${show(amountsOf(fx, one.rows[0].user_id))}`), "3 고치지 않은 같은 말: 예전처럼 한 건이고 표식은 지워진다");
  });
  await scene("표식이 남은 채 지움", async (fx) => {
    const { say, one } = await start(fx);
    await say("삭제 01번");
    const marker = () => settings(fx).find((row) => String(row.key).includes(":pending_write:") && String(row.value).startsWith("{"));
    const taxi = await say("택시 11000원");
    check(() => assert(taxi.rows.length === 0 && taxi.text.startsWith(BLOCKED) && markers(fx) === 1, show(taxi.text)), "3 표식이 남은 채 지움: 늦게 들어올 전송과 가를 수 없으므로 기한까지 막는다(예전 답 그대로)");
    check(() => assert(taxi.metrics.length === 1 && taxi.metrics[0] === "error", show(taxi.metrics)), "3 거절한 답은 이용 집계에 error 로 센다(예전: ok)");
    const aged = (ms) => { const row = marker(), value = JSON.parse(row.value); row.value = JSON.stringify({ ...value, at: Date.now() - ms }); };
    aged(10 * 60 * 1000 - 20000);
    const early = await say("택시 11000원");
    check(() => assert(early.rows.length === 0 && early.text.startsWith(BLOCKED), show(early.text)), "3 기한(10분) 전에는 막는다");
    aged(10 * 60 * 1000);
    const later = await say("택시 11000원");
    check(() => assert(later.rows.length === 1 && markers(fx) === 0 && show(amountsOf(fx, one.rows[0].user_id)) === "[11000]", show(later.text)), "3 기한이 되면 저장하고 표식을 지운다");
  });
  await scene("고친 기록의 번호를 읽지 못함", async (fx) => {
    const { say, one } = await start(fx);
    await say("수정 01번 금액 6000원");
    const again = await say("밥 4500원", { hook: ({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/transactions" && url.search.includes(encodeURIComponent(one.rows[0].id)) ? failure(503, "synthetic read failure") : null) });
    check(() => assert(again.rows.length === 0 && markers(fx) === 1, show(again.text)), "3 앞 전송이 끝났는지 읽지 못하면 새 번호를 만들지 않는다");
  });
}

// ── 4. 관계 조회 거절, 잠금 해제 먼저 ─────────────────────────────────────────────────────────
async function validateKakaoIdentityFallbackV229181() {
  await scene("관계 조회 거절 + 첫 조회 재시도", async (fx) => {
    const lose = loseFirstRead();
    const say = person(fx);
    const one = await say("밥 4500원", { hook: (request) => (request.url.search.includes("accountbook_user_identities(") ? failure(400, "PGRST200 identity embedding unavailable") : lose(request)) });
    check(() => assert(one.rows.length === 1 && one.calls <= 47 && linkOf(fx) === one.rows[0].user_id && markers(fx) === 0 && locks(fx) === 0, `DB ${one.before}/${one.calls}·별칭 ${show(linkOf(fx))}·표식 ${markers(fx)}·잠금 ${locks(fx)}`), "4 관계 조회가 거절돼도 47회 안에서 별칭·표식·잠금이 모두 정리된다");
  });
  await scene("조회를 모두 한 번씩 잃음", async (fx) => {
    const seen = new Set();
    const say = person(fx);
    const one = await say("밥 4500원", { hook: ({ url, method }) => { const id = url.pathname + url.search; if (method === "GET" && !seen.has(id)) { seen.add(id); throw new TypeError("synthetic lost read"); } return null; } });
    check(() => assert(one.rows.length === 1 && one.calls <= LIMIT && markers(fx) === 0 && locks(fx) === 0, `DB ${one.before}/${one.calls}·표식 ${markers(fx)}·잠금 ${locks(fx)}`), "4 조회를 모두 한 번씩 다시 보내도 50회 안에서 표식·잠금이 정리된다(별칭·집계는 미룬다)");
    const next = await say("택시 11000원");
    check(() => assert(next.rows.length === 1 && linkOf(fx) === one.rows[0].user_id, `${show(next.text)} 별칭 ${show(linkOf(fx))}`), "4 미룬 별칭은 다음 말에서 이어진다");
  });
}
async function validateKakaoReleasePriorityV229181() {
  const run = async (fx, used, releases, { optional = false, cleanupFails = false } = {}) => {
    const env = { ...fx.env, __AB_DB_BUDGET: { used: 0, limit: LIMIT }, __AB_KAKAO_REQUEST: { enabled: true, afterReply: [], createdUsers: new Set(), settings: new Map() } };
    const leases = [];
    for (let i = 0; i < releases; i += 1) leases.push(await claimOperationLease(env, { key: `v181-priority-${used}-${i}`, owner: `v181-owner-${i}` }));
    env.__AB_DB_BUDGET.used = used;
    const ran = [];
    if (optional) await deferKakaoAfterReply(env, async () => { env.__AB_DB_BUDGET.used += 5; ran.push("선택"); }, { cost: 5 });
    await deferKakaoAfterReply(env, async () => { env.__AB_DB_BUDGET.used += 1; ran.push("정리"); if (cleanupFails) throw new Error("synthetic cleanup failure"); }, { cost: 1, held: true });
    for (const lease of leases) await deferKakaoAfterReply(env, async () => { await releaseOperationLease(env, lease); ran.push("해제"); }, { cost: 1, critical: true });
    const reserve = kakaoAfterReplyReserveV229181(env.__AB_KAKAO_REQUEST.afterReply);
    await runKakaoAfterReply(env);
    return { ran: ran.join(","), used: env.__AB_DB_BUDGET.used, reserved: Number(env.__AB_DB_BUDGET.reserved || 0), reserve };
  };
  await scene("잠금 해제 먼저", async (fx) => {
    const cases = [
      ["1:1, 뒤 작업 시작 때 49회", 49, 1, {}, "해제", 50, 2],
      ["1:1, 48회", 48, 1, {}, "정리,해제", 50, 2],
      ["새 방, 46회·잠금 넷", 46, 4, {}, "해제,해제,해제,해제", 50, 5],
      ["새 방, 45회·잠금 넷", 45, 4, {}, "정리,해제,해제,해제,해제", 50, 5],
      ["선택 작업은 정리·해제 몫을 남길 때만(43회 — 셋을 다 쓰면 꼭 50회)", 43, 1, { optional: true }, "선택,정리,해제", 50, 2],
      ["선택 작업이 몫을 먹게 되면 건너뜀(44회)", 44, 1, { optional: true }, "정리,해제", 46, 2],
      ["정리가 실패해도 잠금은 푼다", 40, 1, { cleanupFails: true }, "정리,해제", 42, 2],
    ];
    for (const [name, used, releases, options, ran, after, reserve] of cases) {
      globalThis.__AB_OPS_EVENTS.length = 0;
      const got = await run(fx, used, releases, options);
      check(() => assert(got.ran === ran && got.used === after && got.reserved === 0 && got.reserve === reserve, show(got)), `4 잠금 해제 먼저: ${name}`);
      check(() => assert(opsEvents("kakao_after_reply_skipped").length === (ran.includes("정리") ? 0 : 1), show(globalThis.__AB_OPS_EVENTS)), `4 잠금 해제 먼저: ${name} — 정리를 건너뛰었을 때만 관제에 남긴다`);
      check(() => assert(locks(fx) === 0, `잠금 ${locks(fx)}개`), `4 잠금 해제 먼저: ${name} — 남은 잠금 없음`);
    }
  });
}

// ── 5. 첫 가계부 고르기가 늦게 반영될 때, 동시에 온 첫 요청 ───────────────────────────────────────────
async function validateKakaoFirstSelectionRaceV229181() {
  await scene("첫 가계부 고르기가 늦게 반영됨", async (fx) => {
    let late = null;
    const say = person(fx);
    const one = await say("밥 4500원", { hook: (request) => { if (isSelectionInsert(request) && !late) { late = request; throw new TypeError("synthetic delayed write"); } return null; } });
    check(() => assert(late && one.rows.length === 1 && one.text.includes(LATE), show(one.text)), "5 고르기 쓰기의 결과를 모르면 기록은 저장됐고 안내가 지연됐다고 답한다");
    await say("가계부 만들기 여행경비");
    const made = await say("이 이름으로 만들기");
    const trip = fx.db.households.find((row) => row.name === "여행경비");
    check(() => assert(trip && made.text.includes("여행경비"), show(made.text)), "5 그 사이 새 가계부를 만든다");
    const applied = await late.forward();
    check(() => assert(applied.status === 409, `늦은 쓰기 응답 ${applied.status}`), "5 늦게 도착한 첫 고르기는 덮지 못한다(없을 때만 넣는 쓰기)");
    const taxi = await say("택시 11000원");
    check(() => assert(taxi.rows.length === 1 && taxi.rows[0].household_id === trip?.id, `${show(taxi.text)}`), "5 다음 기록은 사람이 새로 고른 가계부로 들어간다(예전: 내 개인 가계부)");
  });
  await scene("고르기 쓰기의 응답만 잃음", async (fx) => {
    let lost = 0;
    const one = await person(fx)("밥 4500원", { hook: async (request) => { if (isSelectionInsert(request)) { lost += 1; await request.forward(); throw new TypeError("synthetic lost response"); } return null; } });
    check(() => assert(lost === 1 && one.rows.length === 1 && one.text.includes("저장했어요") && !one.text.includes(LATE) && one.calls <= FIRST_CAP, `${lost}번·DB ${one.calls} — ${show(one.text)}`), "5 고르기 응답만 잃음: 다시 읽어 확인되면 보통 때와 같은 답이다");
  });
}
async function validateKakaoFirstConcurrentV229181() {
  const personal = (fx, uid) => new Set(fx.db.household_members.filter((row) => row.user_id === uid).map((row) => row.household_id)).size;
  const pairs = [["같은 말", ["밥 4500원", "밥 4500원"]], ["다른 말", ["밥 4500원", "커피 3000원"]]];
  // 겹친 두 첫 요청의 결과가 맞는가. 어긋난 것을 글로 돌려준다(없으면 빈 글). 같은 말이면 꼭 한 건, 다른 말이면 저장하지 않은 쪽은 그렇다고 답했어야 한다.
  const wrong = async (fx, texts, replies, next) => {
    const uid = fx.db.users.find((row) => row.kakao_user_key === "v181-new")?.id, saved = fx.db.transactions.filter((row) => row.user_id === uid && row.raw_text !== "택시 11000원");
    const count = (text) => saved.filter((row) => row.raw_text === text).length, said = (reply) => /저장했어요/.test(reply.text), held = (reply) => /저장하지 않았어요|처리|이미|저장된 기록/.test(reply.text);
    const out = [];
    if (!uid || personal(fx, uid) !== 1) out.push(`가계부 ${uid ? personal(fx, uid) : 0}개`);
    for (const text of new Set(texts)) if (count(text) > 1) out.push(`‘${text}’ ${count(text)}건`);
    if (!saved.length) out.push("하나도 저장되지 않았다");
    replies.forEach((reply, i) => {
      if (reply.status !== 200) out.push(`응답 ${reply.status}`);
      if (!said(reply) && !held(reply)) out.push(`답 ‘${reply.text.slice(0, 60)}’`);
      if (said(reply) && !count(texts[i])) out.push(`저장했다고 답한 ‘${texts[i]}’ 가 없다`);
      if (!count(texts[i]) && !held(reply)) out.push(`저장하지 않은 ‘${texts[i]}’ 의 답 ‘${reply.text.slice(0, 60)}’`);
    });
    if (texts[0] === texts[1] && replies.filter(said).length > 1 && replies[0].text === replies[1].text && replies[0].rows.length + replies[1].rows.length > 2) out.push("두 답이 모두 새로 저장했다고 한다");
    if (locks(fx) || markers(fx)) out.push(`잠금 ${locks(fx)}·표식 ${markers(fx)}`);
    const more = await next("택시 11000원");
    if (more.rows.length !== 1) out.push(`다음 기록 ‘${more.text.slice(0, 60)}’`);
    return out.join(" / ");
  };
  // 같은 Worker: 처리 중인 요청·되풀이 막기의 기억을 함께 쓴다.
  for (const [kind, texts] of pairs) await scene(`동시에 온 첫 요청 — ${kind}·같은 Worker`, async (fx) => {
    const a = person(fx), b = person(fx);
    const replies = await Promise.all([a(texts[0], { together: true }), b(texts[1], { together: true })]);
    const why = await wrong(fx, texts, replies, a);
    check(() => assert(!why, why), `5 동시 첫 요청(${kind}·같은 Worker): 가계부 하나, 같은 말은 한 건, 저장하지 않은 말은 그렇다고 답하고, 잠금·표식이 남지 않으며, 다음 기록이 저장된다`);
  });
  // 다른 Worker: A 가 DB 요청을 하나씩 보낼 때마다 그 자리에서 다른 Worker 의 B 를 시작해 함께 달린다 — 기억은 따로이고 저장소만 함께 쓰는 두 요청의 겹침을 시작 차이마다 본다.
  for (const [kind, texts] of pairs) {
    const bad = [], reachedCalls = [];
    let positions = 0;
    for (let at = 1; at <= 80; at += 1) {
      let reached = false;
      await scene(`동시에 온 첫 요청 — ${kind}·다른 Worker ${at}`, async (fx) => {
        const a = person(fx), b = person(fx, { worker: secondWorker });
        let running = null, other = 0;
        const outer = await a(texts[0], { hook: async (request, call) => { if (call === at && !running) { reached = true; running = b(texts[1], { hook: () => { other += 1; return null; } }); } return null; } });
        if (!reached) return;
        const inner = await running;
        positions += 1;
        reachedCalls.push(other);
        const why = await wrong(fx, texts, [outer, inner], a);
        if (why) bad.push(`${at}번째: ${why}`);
      });
      if (!reached) break;
    }
    // 되풀이 막기(기억)가 답하면 B 는 저장소까지 가지 않는다 — 모든 자리에서 B 가 저장 단계까지 간 것을 확인한다(사용자 조회·가계부·잠금·기록 읽기 = 다섯 번 넘게).
    check(() => assert(reachedCalls.length === positions && reachedCalls.every((calls) => calls >= 5), show(reachedCalls)), `5 동시 첫 요청(${kind}·다른 Worker): B 는 늘 저장소까지 간다`);
    check(() => assert(positions >= 30 && !bad.length, `${positions}자리 — ${bad.slice(0, 4).join(" ┃ ")}`), `5 동시 첫 요청(${kind}·다른 Worker — A 의 DB 요청마다 B 를 시작함): 가계부 하나, 같은 말은 한 건, 저장하지 않은 말은 그렇다고 답하고, 잠금·표식이 남지 않으며, 다음 기록이 저장된다`);
  }
}

// ── 6. 이미 쓰던 사람은 예전 그대로 ───────────────────────────────────────────────────────────
async function validateKakaoFirstRecordNeighborsV229181() {
  await scene("이미 쓰던 사람의 한 글자 품목", async (fx) => {
    const say = person(fx);
    await say("점심 9000원");
    let preread = 0;
    const one = await say("밥 4500원", { hook: ({ url, method }) => { if (method === "GET" && decodeURIComponent(url.search).includes("kakao_first_record_done_v22928:")) preread += 1; return null; } });
    check(() => assert(one.rows.length === 1 && preread === 0 && one.before <= 13 && one.calls <= 15, `기록 ${one.rows.length}건·첫 사용 줄 읽기 ${preread}번·DB ${one.calls}`), "6 이미 쓰던 사람의 ‘밥 4500원’ 은 첫 사용 줄을 읽지 않고 DB 호출도 늘지 않는다(앞 판 15/17)");
  });
  await scene("열린 수정 창의 답은 예전처럼 창이 받는다", async (fx) => {
    const say = person(fx);
    const first = await say("점심 9000원");
    await say("수정 01번");
    const step = await say("금액");
    const answer = await say("밥 4500원");
    const row = fx.db.transactions.find((item) => item.id === first.rows[0].id);
    check(() => assert(answer.rows.length === 0, `${show(step.text)} → ${show(answer.text)} 기록 ${answer.rows.length}건·금액 ${row?.amount}`), "6 열린 금액 단계의 ‘밥 4500원’ 은 새 기록이 되지 않는다(앞 판 그대로)");
  });
}

const measured = await validateKakaoFirstRecordBudgetV229181();
await validateKakaoFirstCompletionV229181();
await validateKakaoFirstCompletionRetryV229181();
await validateKakaoCleanupRetryV229181();
await validateKakaoCleanupFailureV229181();
await validateKakaoIdentityFallbackV229181();
await validateKakaoReleasePriorityV229181();
await validateKakaoFirstSelectionRaceV229181();
await validateKakaoFirstConcurrentV229181();
await validateKakaoFirstRecordNeighborsV229181();
if (failures.length) { console.error(`실패 ${failures.length}건\n- ${failures.join("\n- ")}`); process.exit(1); }
console.log(`첫 요청 DB 호출(답 전/전체): ${measured.join(" ")}`);
done();
