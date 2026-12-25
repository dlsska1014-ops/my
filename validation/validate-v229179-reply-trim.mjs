// V22.9.179 카톡 답 줄이기 1단계(기록 묶음) — 운영자 2026-12-20 “톡방에서 회신되는 문구가 너무 지저분하고 길다”.
// 설계서(답 줄이기 v2)의 4-0~4-4·6절(F2~F7)을 실제 /skill 장면으로 본다. 오프라인: 픽스처 + app.fetch(DB·바깥 요청 없음), 시계 2026-12-16 12:00 KST.
//  · 기록 줄 = ‘NN번 메모 · 금액원[ · 결제수단][ · 분류]’(분류가 메모와 같으면 한 번만), 수입은 ‘수입 50,000원’. 오늘이 아니면 줄 머리에 ‘12월 15일 ’.
//  · 한 건 저장 답 = 기록 줄 + 단톡방이고 둘 이상이 쓰면 ‘ (이름)’ + ‘ · 💸 지출 저장했어요’(끝의 날짜·마침표 없음). 지출자 줄·빈 줄·‘금액 13000’ 예시는 없다.
//    가계부 줄은 1:1 이고 가계부가 둘 이상일 때만. 수정·삭제 안내 ‘👉 수정 01번 · 삭제 01번’(단톡방은 명령마다 @말해가계부)은 그날 그 사람의 첫 기록·지난 날짜·
//    첫 기록 답에만(단톡방도 1:1 과 같은 조건 — 사용자 결정 9-2). 기록만 구성원은 그 자리에 ‘기록만 할 수 있어요 · …’ 한 줄.
//  · 중복 한 건 = ‘⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.’ + 원래 기록 줄 + ‘…’라고 보내 주세요.’(F4). 여러 건은 합계가 새로 저장한 것만(F3),
//    중복 줄에 ‘ — 중복 저장 안 함’, 번호 안내가 날짜마다(F6). 모두 중복이면 ✅·‘새로 저장’ 이 없다(반복 방지가 저장한 답으로 읽지 않는다).
//  · 오늘기록 = ‘🧾 12월 16일 기록’ + 줄 + ‘👉’ 한 줄(빈 줄 없음, 단톡방은 가계부 줄·머리 줄 없음). 찾지 못한 번호의 날짜도 ‘12월 16일’.
//  · ‘취소’(열린 수정 없음)의 ‘ → ’ 뒤 명령에도 봇 부르기(F2), ‘그사이 기록이 바뀌었어요’ 의 기록 줄은 제 줄(F7).
//  · 되풀이 줄 판정(response-builders.js KAKAO_GROUP_ECHO_LINE_V229134)이 새 기록 줄을 알아본다 — 메모가 ‘다시 보내’·‘삭제 01번’ 같아도 끝 한 줄이 붙지 않고
//    메모 안에 봇 부르기가 끼지 않는다(4-0 의 6).
// DB 호출 수는 validate-skill-db-calls-v229100 의 상한이 지킨다(이 판은 1:1 기본 이름 사용자의 저장에서 구성원 명단 읽기 하나를 뺐다). 관제 결과 종류는
// validate-v229148-first-record 가 본다(저장·중복·여러 건·목록 = ok). 바탕 코드(V22.9.178)에서는 장면 단언 대부분이 실패한다.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { app, BASE, counter, fixture, putSetting, withClock } from "./lib-audit-v22934.mjs";
import { followTestClock } from "./lib-save-guard-v229181.mjs";
import { kakaoGroupCompatibleResponse, kakaoText } from "../src/modules/kakao/response-builders.js";

const { ok, done } = counter("V22.9.179 카톡 답 줄이기(기록 줄·저장·중복·여러 건·오늘기록·찾지 못한 번호·취소·충돌 답, 되풀이 줄 판정) 검사 통과");
const failures = [];
// 단언은 모아 두었다가 한꺼번에 알린다(한 장면에서 여럿이 어긋나도 모두 보이게). 지난 단언만 센다.
const check = (fn, label) => { try { fn(); ok(true, label); } catch (error) { failures.push(`${label}: ${String(error.message || error).split("\n")[0].slice(0, 600)}`); } };
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const key = (label) => createHash("sha256").update(`v229179-reply-trim-${label}`).digest("hex") + "ab";
const assert = (value, message) => { if (!value) throw new Error(message); };

const SECRET = "validate-v229179-reply-trim-secret";
const DAY = "2026-12-16";
const BOT = "@말해가계부";
const FOOTER = `단톡방에서는 말 앞에 ${BOT} 를 붙여 보내 주세요.`;
const HOME_USER = "kakao_login:2265"; // 픽스처의 1:1 사용자(user-bin — 가계부가 둘이다)
// request-guards.js 의 반복 방지 낱말(AB_KAKAO_PERSISTED_RESPONSE) — 저장·삭제·복구 답에는 있고, 저장하지 않은 답에는 없어야 한다(설계서 2절 1).
const PERSISTED = /(저장했어요|기록했어요|수정했어요|삭제했어요|복구했어요|반영했어요|등록했어요|건 저장|새로 저장 [1-9]\d*건)/;
const REPEAT_BLOCKED = "중복 저장을 막기 위해 같은 요청은 잠시 멈췄어요.";

const show = (text) => JSON.stringify(String(text)).slice(0, 700);
const same = (actual, expected, label) => {
  const a = String(actual).split("\n"), e = String(expected).split("\n");
  const at = a.findIndex((line, index) => line !== e[index]);
  assert(a.length === e.length && at < 0, `${label} — ${at >= 0 ? `줄 ${at + 1}: 실제 ‘${a[at]}’ · 기대 ‘${e[at] ?? "(없음)"}’` : `줄 수 ${a.length} · 기대 ${e.length}`} (실제 ${show(actual)})`);
};

function resetIsolateState() {
  for (const name of ["__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"]) globalThis[name]?.clear?.();
  if (Array.isArray(globalThis.__AB_OPS_EVENTS)) globalThis.__AB_OPS_EVENTS.length = 0;
}
// 단톡방(room 이 있으면)·1:1 의 한마디. keepGuard 면 반복 방지 기억을 지우지 않는다(같은 말을 바로 다시 보낸 때).
async function say(fx, utterance, { user = key("u1"), room = "", keepGuard = false } = {}) {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", ...(keepGuard ? [] : ["__AB_KAKAO_REPEAT_GUARD"])]) globalThis[name]?.clear?.();
  const jobs = [];
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const before = fx.db.transactions.length;
  const response = await app.fetch(new Request(`${BASE}/skill`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
    body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }),
  }), fx.env, { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} });
  const data = await response.json().catch(() => ({}));
  for (let round = 0; round < 5 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  const outputs = data?.template?.outputs || [];
  const bubbles = outputs.map((o) => o.simpleText?.text || [o.textCard?.title, o.textCard?.description].filter(Boolean).join("\n") || "").filter(Boolean);
  const buttons = outputs.flatMap((o) => (o.textCard?.buttons || []).map((button) => button.label));
  const quick = (data?.template?.quickReplies || []).map((reply) => reply.label);
  return { status: response.status, text: bubbles[0] || "", all: bubbles.join("\n----\n"), bubbles, buttons, quick, added: fx.db.transactions.length - before };
}
// V22.9.187: 방의 둘째 기록 답에만 붙는 고정 안내는 방 표식의 만든 때(이 달에 준비된 방인가)를 본다 — 픽스처가 적는 시각도 장면의 날을 따르게 한다(실제 시계로 적으면 다른 달에 돌릴 때 결과가 달라진다).
async function scene(name, task, day = DAY) {
  const restoreClock = followTestClock();
  try {
    await withClock(day, () => fixture(async (fx) => {
      resetIsolateState();
      fx.env.KAKAO_SKILL_SECRET = SECRET;
      putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
      try { await task(fx); } finally { resetIsolateState(); }
    }));
  } catch (error) { failures.push(`장면 ‘${name}’ 이 끝까지 가지 못함: ${String(error?.stack || error).split(/\r?\n/).slice(0, 2).join(" | ").slice(0, 300)}`); }
  finally { restoreClock(); }
}
// 모든 장면 답에 걸리는 꼴: 옛 꼴(‘01번 - ’·‘ / 금액원 / ’·‘수정: "…"’·‘지출자: ’)·오늘 날짜·숫자 이모지가 없고, 단톡방 답에 끝 한 줄이 없다.
const shapes = [];
let pointerLinesSeen = 0; // 단톡방 👉 줄 검사가 빈 돌기가 아니었는지(Codex 처음 검토 — 검사 P2-6)
function shaped(reply, where, { room = false, blankOk = false, day = DAY } = {}) {
  shapes.push(where);
  check(() => {
    const t = reply.text;
    assert(reply.status === 200, `HTTP ${reply.status}`);
    assert(!/\d\d번 - /.test(t) && !/ \/ (?:수입 )?[\d,]+원 \//.test(t) && !/^(?:수정|삭제): "/m.test(t) && !/^(?:지출자|수입자): /m.test(t), `옛 꼴이 남았다 ${show(t)}`);
    assert(!t.includes(day) && !/\(\d{4}-\d{2}-\d{2}\)/.test(t), `오늘 날짜(ISO)가 보인다 ${show(t)}`);
    assert(!/\u20E3/u.test(reply.all), `숫자 이모지 ${show(t)}`);
    assert(blankOk || !t.includes("\n\n"), `빈 줄이 있다 ${show(t)}`);
    if (room) {
      assert(!reply.all.includes(FOOTER), `단톡방 답에 끝 한 줄이 붙었다 ${show(reply.all)}`);
      // 👉 줄의 명령마다 봇 부르기가 직접 적혀 있다(설계서 2절 2).
      for (const line of t.split("\n").filter((line) => line.startsWith("👉 ") && ++pointerLinesSeen)) assert(line.slice("👉 ".length).split(" · ").every((part) => part.startsWith(`${BOT} `)), `👉 줄의 명령에 봇 부르기가 빠졌다: ${line}`);
    } else assert(!reply.all.includes(BOT), `1:1 답에 봇 부르기 ${show(t)}`);
  }, `꼴 ${where}`);
}

// ── 1. 단톡방: 저장·중복·여러 건·목록·고치기·지우기·되살리기·찾지 못한 번호·취소 ────────────────────────────
await scene("단톡방 기록 묶음", async (fx) => {
  const room = key("room"), A = key("a"), B = key("b");
  const first = await say(fx, "커피 4500원", { user: A, room });
  // 방의 첫 기록 답. V22.9.187(첫 10분 설계서 3-7): 준비 한 줄은 약관과 함께 앞 말풍선이고, 저장 답은 기록 줄(혼자라 이름 없음) + 👉 + 함께 적는 법이다. 가계부 줄·지출자 줄·고정 안내는 없다.
  check(() => { const lines = first.all.split("\n"); const at = lines.indexOf("01번 커피 · 4,500원 · 카페/간식 · 💸 지출 저장했어요");
    assert(first.added === 1 && at > 0 && !lines.includes("") && lines[at + 1] === `👉 ${BOT} 수정 01번 · ${BOT} 삭제 01번` && lines[at + 2]?.startsWith("👥 이 방 누구나 ") && lines.length === at + 3 && !lines.some((line) => line.startsWith("가계부: ")), `첫 기록 답 ${show(first.all)}`); }, "1 방의 첫 기록: 기록 줄·👉·함께 적는 법(이름·가계부·지출자·고정 안내 줄 없음)");
  shaped(first, "1 방의 첫 기록", { room: true, blankOk: true });
  const joined = await say(fx, "마트 32000원", { user: B, room });
  check(() => { const lines = joined.all.split("\n"); const at = lines.indexOf("02번 마트 · 32,000원 · 장보기 (카카오사용자 2) · 💸 지출 저장했어요");
    assert(at > 0 && lines[at + 1] === `👉 ${BOT} 수정 02번 · ${BOT} 삭제 02번` && lines.length === at + 2 && lines[0].includes("참여했어요") && !lines.includes(""), `참여 답 ${show(joined.all)}`); }, "1 둘째 사람의 첫 기록: 이름이 줄 끝에(둘이 쓰는 방), 그 사람의 그날 첫 기록이라 👉");
  shaped(joined, "1 둘째 사람의 첫 기록", { room: true, blankOk: true });
  const lunch = await say(fx, "점심 김밥 8000원 카드", { user: A, room });
  check(() => same(lunch.text, "03번 점심 김밥 · 8,000원 · 카드 · 외식 (카카오사용자 1) · 💸 지출 저장했어요\n📊 이번 달 외식 8,000원 · 1건", "1 같은 날 둘째 기록(카드)은 두 줄 — 안내 없음"), "1 둘째 기록");
  shaped(lunch, "1 둘째 기록", { room: true });
  const again = await say(fx, "점심 김밥 8000원 카드", { user: A, room, keepGuard: true });
  check(() => assert(again.added === 0 && again.text.includes(REPEAT_BLOCKED), `저장 답 직후 같은 말 ${show(again.text)}`), "2 저장 답 직후의 같은 말은 반복 방지가 막는다(성공 동사 그대로)");
  const taxi = await say(fx, "어제 택시 12000원", { user: A, room });
  check(() => same(taxi.text, `12월 15일 01번 택시 · 12,000원 (카카오사용자 1) · 💸 지출 저장했어요\n📊 이번 달 택시 12,000원 · 1건\n👉 ${BOT} 12월 15일 수정 01번 · ${BOT} 12월 15일 삭제 01번`, "1 어제 기록: 날짜 머리, 분류=메모라 한 번, 날짜 붙은 👉"), "1 어제 기록");
  shaped(taxi, "1 어제 기록", { room: true });
  const income = await say(fx, "수입 용돈 50000", { user: A, room });
  check(() => same(income.text, "04번 용돈 · 수입 50,000원 (카카오사용자 1) · 💰 수입 저장했어요\n📊 이번 달 수입 50,000원", "1 수입(분류 없음 — ‘수입’ 을 채우지 않는다)"), "1 수입");
  shaped(income, "1 수입", { room: true });
  const dup = await say(fx, "커피 4500원", { user: A, room });
  const DUP = `⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n01번 커피 · 4,500원 · 카페/간식 (카카오사용자 1)\n서로 다른 구매라면 ‘${BOT} 별도 구매 추가 커피 4500원’라고 보내 주세요.`;
  check(() => { same(dup.text, DUP, "1 중복 한 건(F4)"); assert(dup.added === 0 && !dup.buttons.length && !dup.quick.length && !PERSISTED.test(dup.all), `중복 답의 저장·단추·성공 동사 ${show(dup.all)} ${dup.buttons}`); }, "1 중복 한 건");
  shaped(dup, "1 중복 한 건", { room: true });
  const dupAgain = await say(fx, "커피 4500원", { user: A, room, keepGuard: true });
  check(() => same(dupAgain.text, DUP, "2 저장하지 않은 답 뒤의 같은 말은 막지 않고 다시 중복으로 답한다"), "2 중복 뒤 반복 방지 꺼짐");
  const mixed = await say(fx, "커피 4500원\n빵 3000원", { user: A, room });
  check(() => { same(mixed.text, `✅ 새로 저장 1건 · 합계 3,000원 · 중복 저장 안 함 1건\n• 커피 · 4,500원 — 중복 저장 안 함\n• 빵 · 3,000원\n서로 다른 구매라면 ‘${BOT} 별도 구매 추가 커피 4500원’라고 보내 주세요.\n번호는 ‘${BOT} 오늘 기록 보기’에서 확인해 주세요.`, "1 섞인 여러 건(F3 합계는 새로 저장한 것만)"); assert(mixed.added === 1, `저장 ${mixed.added}건`); }, "1 섞인 여러 건");
  shaped(mixed, "1 섞인 여러 건", { room: true });
  const allDup = await say(fx, "커피 4500원\n빵 3000원", { user: A, room });
  const ALL_DUP = `⚠️ 2건 모두 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n• 커피 · 4,500원\n• 빵 · 3,000원\n서로 다른 구매라면 ‘${BOT} 별도 구매 추가 커피 4500원’라고 보내 주세요.`;
  check(() => { same(allDup.text, ALL_DUP, "1 모두 중복(✅·‘새로 저장’·번호 안내 없음)"); assert(allDup.added === 0 && !PERSISTED.test(allDup.all), `모두 중복의 성공 동사 ${show(allDup.all)}`); }, "1 모두 중복");
  shaped(allDup, "1 모두 중복", { room: true });
  const allDupAgain = await say(fx, "커피 4500원\n빵 3000원", { user: A, room, keepGuard: true });
  check(() => same(allDupAgain.text, ALL_DUP, "2 모두 중복 답 뒤의 같은 말도 막지 않는다"), "2 모두 중복 뒤 반복 방지 꺼짐");
  const list = await say(fx, "오늘기록", { user: A, room });
  check(() => same(list.text, `🧾 12월 16일 기록\n01번 커피 · 4,500원 · 카페/간식 (카카오사용자 1)\n02번 마트 · 32,000원 · 장보기 (카카오사용자 2)\n03번 점심 김밥 · 8,000원 · 카드 · 외식 (카카오사용자 1)\n04번 용돈 · 수입 50,000원 (카카오사용자 1)\n05번 빵 · 3,000원 · 카페/간식 (카카오사용자 1)\n👉 ${BOT} 수정 01번 · ${BOT} 삭제 01번`, "1 오늘기록(단톡방 — 가계부·머리 줄 없음, 줄마다 이름)"), "1 오늘기록");
  shaped(list, "1 오늘기록", { room: true });
  const edited = await say(fx, "수정 01번 금액 5000", { user: A, room });
  check(() => same(edited.text, "✅ 01번 금액을 5,000원으로 변경했어요.\n기록: 커피 · 5,000원 · 12월 16일", "1 수정 결과의 ‘기록:’ 줄(날짜는 ‘12월 16일’)"), "1 수정 결과");
  shaped(edited, "1 수정 결과", { room: true });
  const deleted = await say(fx, "삭제 04번", { user: A, room });
  check(() => same(deleted.text, `🗑️ 04번 기록을 삭제했어요.\n04번 용돈 · 수입 50,000원\n되돌리려면: ${BOT} 복구 04번\n번호가 하나씩 당겨졌어요 — 지금 04번 빵 · 3,000원`, "1 삭제 답(세 줄 + V22.9.185 N23: 그 번호를 이어받은 기록)"), "1 삭제");
  shaped(deleted, "1 삭제", { room: true });
  // 번호 명령(삭제·복구·수정)은 원래 반복 방지를 받지 않는다(request-guards.js 가 건너뛴다 — 이 판도 그대로). 답에는 성공 동사가 그대로 있다(관제·다른 길의 반복 방지가 읽는다).
  check(() => assert(PERSISTED.test(deleted.text), `삭제 답의 성공 동사 ${show(deleted.text)}`), "2 삭제 답은 성공 동사(‘삭제했어요’)를 그대로 담는다");
  const restored = await say(fx, "복구 04번", { user: A, room });
  check(() => same(restored.text, "↩️ 기록을 복구했어요.\n04번 용돈 · 수입 50,000원", "1 복구 답(두 줄)"), "1 복구");
  shaped(restored, "1 복구", { room: true });
  check(() => assert(PERSISTED.test(restored.text), `복구 답의 성공 동사 ${show(restored.text)}`), "2 복구 답은 성공 동사를 그대로 담는다");
  const missing = await say(fx, "삭제 09번", { user: A, room });
  check(() => same(missing.text, `12월 16일 09번 기록을 찾지 못했어요. 이 날 기록은 05번까지예요.\n"${BOT} 12월 16일 기록"이라고 입력해 번호를 다시 확인해 주세요.`, "1 찾지 못한 번호(날짜는 ‘12월 16일’)"), "1 찾지 못한 번호");
  shaped(missing, "1 찾지 못한 번호", { room: true });
  const cancel = await say(fx, "취소", { user: A, room });
  check(() => assert(cancel.text.split("\n").includes(`예: ${BOT} 오늘 기록 보기 → ${BOT} 삭제 01번`) && !cancel.all.includes(FOOTER), `취소 답 ${show(cancel.text)}`), "1 열린 수정이 없을 때의 ‘취소’: ‘ → ’ 뒤 명령에도 봇 부르기(F2)");
});

// ── 2. 단톡방: 읽지 못한 말·기록만 구성원·수정 창 ─────────────────────────────────────────────
await scene("단톡방 읽지 못한 말·기록만", async (fx) => {
  const room = key("room-2"), A = key("a"), B = key("b");
  await say(fx, "커피 4500원", { user: A, room });
  await say(fx, "마트 32000원", { user: B, room });
  const one = await say(fx, "차 4000\n월세만원", { user: A, room });
  check(() => same(one.text, "03번 차 · 4,000원 · 기타지출 (카카오사용자 1) · 💸 지출 저장했어요\n📊 이번 달 기타지출 4,000원 · 1건\n금액을 읽지 못해 저장하지 않은 말: ‘월세만원’", "3 한 건 + 읽지 못한 말(긴 옛 꼴 없음)"), "3 한 건 + 읽지 못한 말");
  shaped(one, "3 한 건 + 읽지 못한 말", { room: true });
  const many = await say(fx, "빵 2500\n월세만원\n떡 1000", { user: A, room });
  check(() => same(many.text, `✅ 새로 저장 2건 · 합계 3,500원\n• 빵 · 2,500원\n• 떡 · 1,000원\n금액을 읽지 못해 저장하지 않은 말: ‘월세만원’\n번호는 ‘${BOT} 오늘 기록 보기’에서 확인해 주세요.`, "3 여러 건 + 읽지 못한 말(되풀이 줄이라 끝 한 줄이 붙지 않는다)"), "3 여러 건 + 읽지 못한 말");
  shaped(many, "3 여러 건 + 읽지 못한 말", { room: true });
  await say(fx, "구성원 권한 기록만", { user: A, room });
  const recordOnly = await say(fx, "어제 물 1000원", { user: B, room });
  check(() => same(recordOnly.text, "12월 15일 01번 물 · 1,000원 · 기타지출 (카카오사용자 2) · 💸 지출 저장했어요\n📊 이번 달 기타지출 5,000원 · 2건\n기록만 할 수 있어요 · 수정·삭제는 소유자나 관리자에게 요청해 주세요.", "3 기록만 구성원의 지난 날짜 기록: 👉 대신 기록만 한 줄"), "3 기록만 한 건");
  shaped(recordOnly, "3 기록만 한 건", { room: true });
  const recordOnlyMany = await say(fx, "물 1100원\n어제 물 1200원", { user: B, room });
  check(() => same(recordOnlyMany.text, "✅ 새로 저장 2건 · 합계 2,300원\n• 물 · 1,100원\n• 12월 15일 물 · 1,200원\n기록만 할 수 있어요 · 수정·삭제는 소유자나 관리자에게 요청해 주세요.", "3 기록만 구성원의 여러 건(번호 안내 대신 기록만 한 줄)"), "3 기록만 여러 건");
  shaped(recordOnlyMany, "3 기록만 여러 건", { room: true });
  await say(fx, "수정 01번", { user: A, room });
  await say(fx, "금액", { user: A, room });
  const changed = await say(fx, "6000", { user: A, room });
  check(() => same(changed.text, "✅ 01번 금액을 6,000원으로 변경했어요.\n기록: 커피 · 6,000원 · 12월 16일", "3 수정 창으로 고친 결과"), "3 수정 창 결과");
  shaped(changed, "3 수정 창 결과", { room: true });
});

// ── 2-1. 혼자 쓰는 방·지난 날짜의 둘째 기록·결제수단 ‘-’·조회 전용 목록(변이 시험에서 놓친 곳) ──────────────────────
await scene("혼자 쓰는 방·지난 날짜 둘째·조회 전용", async (fx) => {
  const room = key("room-solo"), A = key("a");
  await say(fx, "커피 4500원", { user: A, room });
  // 방을 만든 뒤의 기록: 방 명단(스냅숏)에 한 사람뿐이면 이름을 붙이지 않는다(막 만든 방의 첫 답만이 아니다).
  const solo = await say(fx, "빵 3000원", { user: A, room });
  // V22.9.187(첫 10분 설계서 3-7): 채팅방 고정 안내는 첫 기록 답에서 그 방의 둘째 기록 답 끝으로 옮겼다.
  check(() => same(solo.text, "02번 빵 · 3,000원 · 카페/간식 · 💸 지출 저장했어요\n📊 이번 달 카페/간식 7,500원 · 2건\n💡 이 채팅방을 상단에 고정해 두면 다음에도 바로 기록할 수 있어요.", "2-1 혼자 쓰는 방의 둘째 기록"), "2-1 혼자 쓰는 방: 명단이 한 사람이면 이름 없음, 둘째 기록이라 고정 안내 한 줄");
  shaped(solo, "2-1 혼자 쓰는 방", { room: true });
  await say(fx, "어제 택시 12000원", { user: A, room });
  // 지난 날짜면 그날 둘째 기록이어도 안내를 붙인다(그날 첫 기록이 아니어도 — 날짜가 붙은 명령을 알려야 한다).
  const past2 = await say(fx, "어제 버스 1500원", { user: A, room });
  check(() => same(past2.text, `12월 15일 02번 버스 · 1,500원 · 교통 · 💸 지출 저장했어요\n📊 이번 달 교통 1,500원 · 1건\n👉 ${BOT} 12월 15일 수정 02번 · ${BOT} 12월 15일 삭제 02번`, "2-1 지난 날짜의 둘째 기록"), "2-1 지난 날짜의 둘째 기록에도 날짜 붙은 안내");
  shaped(past2, "2-1 지난 날짜 둘째", { room: true });
  // 웹에서 넣은 기록의 결제수단 ‘-’(적지 않음)는 줄에 적지 않는다.
  fx.db.transactions.find((row) => row.memo === "빵").payment_method = "-";
  const list = await say(fx, "오늘기록", { user: A, room });
  check(() => same(list.text, `🧾 12월 16일 기록\n01번 커피 · 4,500원 · 카페/간식\n02번 빵 · 3,000원 · 카페/간식\n👉 ${BOT} 수정 01번 · ${BOT} 삭제 01번`, "2-1 결제수단 ‘-’ 인 줄"), "2-1 결제수단 ‘-’ 는 적지 않는다");
  // 1:1 목록: 소유자에게는 안내가 있고, 같은 가계부의 조회 전용 구성원에게는 없다(그 역할은 목록을 읽을 때 이미 안다 — F5 일부).
  await say(fx, "김밥 4000원", { user: HOME_USER });
  const owner = await say(fx, "오늘기록", { user: HOME_USER });
  check(() => same(owner.text, "🧾 12월 16일 기록\n가계부: 우리집 생활비\n01번 김밥 · 4,000원 · 외식\n👉 수정 01번 · 삭제 01번", "2-1 소유자의 1:1 목록"), "2-1 소유자 목록에는 안내");
  fx.db.household_members.find((row) => row.household_id === "house-home" && row.user_id === "user-bin").role = "viewer";
  const viewer = await say(fx, "오늘기록", { user: HOME_USER });
  check(() => same(viewer.text, "🧾 12월 16일 기록\n가계부: 우리집 생활비\n01번 김밥 · 4,000원 · 외식", "2-1 조회 전용 구성원의 1:1 목록"), "2-1 조회 전용 목록에는 안내 없음(F5)");
  shaped(viewer, "2-1 조회 전용 목록");
});

// ── 3. 1:1(가계부 둘): 가계부 줄은 있고 이름·봇 부르기는 없다 ─────────────────────────────────────
await scene("1:1 가계부 둘", async (fx) => {
  const user = HOME_USER;
  const first = await say(fx, "커피 4500원", { user });
  check(() => same(first.text, "01번 커피 · 4,500원 · 카페/간식 · 💸 지출 저장했어요\n가계부: 우리집 생활비\n📊 이번 달 카페/간식 4,500원 · 1건\n👉 수정 01번 · 삭제 01번", "4 1:1 첫 기록"), "4 1:1 첫 기록");
  shaped(first, "4 1:1 첫 기록");
  const second = await say(fx, "택시 8000원", { user });
  check(() => same(second.text, "02번 택시 · 8,000원 · 💸 지출 저장했어요\n가계부: 우리집 생활비\n📊 이번 달 택시 8,000원 · 1건", "4 1:1 둘째 기록(분류=메모, 안내 없음)"), "4 1:1 둘째 기록");
  shaped(second, "4 1:1 둘째 기록");
  const dated = await say(fx, "어제 떡 2000원", { user });
  check(() => same(dated.text, "12월 15일 01번 떡 · 2,000원 · 카페/간식 · 💸 지출 저장했어요\n가계부: 우리집 생활비\n📊 이번 달 카페/간식 6,500원 · 2건\n👉 12월 15일 수정 01번 · 12월 15일 삭제 01번", "4 1:1 어제 기록"), "4 1:1 어제 기록");
  shaped(dated, "4 1:1 어제 기록");
  const dup = await say(fx, "커피 4500원", { user });
  check(() => { same(dup.text, "⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n01번 커피 · 4,500원 · 카페/간식\n가계부: 우리집 생활비\n서로 다른 구매라면 ‘별도 구매 추가 커피 4500원’라고 보내 주세요.", "4 1:1 중복 한 건"); assert(!PERSISTED.test(dup.all) && !dup.quick.length, `1:1 중복의 성공 동사·바로답 ${dup.quick}`); }, "4 1:1 중복");
  shaped(dup, "4 1:1 중복");
  const many = await say(fx, "빵 3000원\n어제 과자 2000원", { user });
  check(() => same(many.text, "✅ 새로 저장 2건 · 합계 5,000원\n가계부: 우리집 생활비\n• 빵 · 3,000원\n• 12월 15일 과자 · 2,000원\n번호는 ‘오늘 기록 보기’·‘12월 15일 기록 보기’에서 확인해 주세요.", "4 1:1 날짜가 섞인 여러 건(F6 번호 안내가 날짜마다)"), "4 1:1 여러 건");
  shaped(many, "4 1:1 여러 건");
  const list = await say(fx, "오늘기록", { user });
  check(() => same(list.text, "🧾 12월 16일 기록\n가계부: 우리집 생활비\n01번 커피 · 4,500원 · 카페/간식\n02번 택시 · 8,000원\n03번 빵 · 3,000원 · 카페/간식\n👉 수정 01번 · 삭제 01번", "4 1:1 오늘기록(모두 내 기록 — 머리 줄·이름 없음)"), "4 1:1 오늘기록");
  shaped(list, "4 1:1 오늘기록");
  const cancel = await say(fx, "취소", { user });
  check(() => assert(cancel.text.split("\n").includes("예: 오늘 기록 보기 → 삭제 01번") && !cancel.all.includes(BOT), `1:1 취소 ${show(cancel.text)}`), "4 1:1 ‘취소’ 는 봇 부르기 없이 그대로");
});

// ── 4. 1:1(가계부 하나): 가계부 줄이 없다 ─────────────────────────────────────────────────
await scene("1:1 가계부 하나", async (fx) => {
  const room = key("room-4"), A = key("a");
  await say(fx, "커피 4500원", { user: A, room });
  const hid = fx.db.transactions.at(-1)?.household_id;
  const uid = fx.db.users.find((row) => row.kakao_user_key === A)?.id;
  putSetting(fx, `kakao_selected_household_v2251:${uid}`, hid);
  const saved = await say(fx, "우유 2000원", { user: A });
  check(() => same(saved.text, "02번 우유 · 2,000원 · 장보기 · 💸 지출 저장했어요\n📊 이번 달 장보기 2,000원 · 1건", "5 가계부가 하나뿐인 사람의 1:1 저장(가계부 줄 없음, 그 사람의 둘째 기록이라 안내 없음)"), "5 1:1 가계부 하나 저장");
  shaped(saved, "5 1:1 가계부 하나 저장");
  const list = await say(fx, "오늘기록", { user: A });
  check(() => same(list.text, "🧾 12월 16일 기록\n01번 커피 · 4,500원 · 카페/간식\n02번 우유 · 2,000원 · 장보기\n👉 수정 01번 · 삭제 01번", "5 가계부가 하나뿐인 사람의 1:1 오늘기록"), "5 1:1 가계부 하나 목록");
  shaped(list, "5 1:1 가계부 하나 목록");
  const many = await say(fx, "빵 1000원\n떡 500원", { user: A });
  check(() => same(many.text, "✅ 새로 저장 2건 · 합계 1,500원\n• 빵 · 1,000원\n• 떡 · 500원\n번호는 ‘오늘 기록 보기’에서 확인해 주세요.", "5 가계부가 하나뿐인 사람의 1:1 여러 건"), "5 1:1 가계부 하나 여러 건");
  shaped(many, "5 1:1 가계부 하나 여러 건");
});

// ── 5. ‘그사이 기록이 바뀌었어요’(F7): 기록 줄은 제 줄 ──────────────────────────────────────────
await scene("그사이 바뀐 기록", async (fx) => {
  const room = key("room-5"), A = key("a");
  await say(fx, "커피 4500원", { user: A, room });
  await say(fx, "택시 8000원", { user: A, room });
  await say(fx, "수정 02번", { user: A, room });
  const taxi = fx.db.transactions.find((row) => row.memo === "택시");
  if (taxi) taxi.amount = 8800;
  const moved = await say(fx, "1번 9000", { user: A, room });
  check(() => { same(moved.text, `그사이 기록이 바뀌었어요. 지금 기록:\n02번 택시 · 8,800원\n이 기록을 고치려면 ‘${BOT} 선택한 기록 보기’를 보내 주세요.`, "6 단톡방 충돌 답(F7)"); assert(moved.buttons.join("|") === "선택한 기록 보기|취소", `단추 ${moved.buttons}`); }, "6 단톡방 충돌 답");
  shaped(moved, "6 단톡방 충돌 답", { room: true });
  await say(fx, "떡 3000원", { user: HOME_USER });
  await say(fx, "수정 01번", { user: HOME_USER });
  const rice = fx.db.transactions.find((row) => row.memo === "떡");
  if (rice) rice.amount = 3300;
  const direct = await say(fx, "1번 9000", { user: HOME_USER });
  check(() => { same(direct.text, "그사이 기록이 바뀌었어요. 지금 기록:\n01번 떡 · 3,300원 · 카페/간식\n이 기록을 고치려면 ‘선택한 기록 보기’를 보내 주세요.", "6 1:1 충돌 답(F7)"); assert(direct.quick.join("|") === "선택한 기록 보기|취소", `바로답 ${direct.quick}`); }, "6 1:1 충돌 답");
  shaped(direct, "6 1:1 충돌 답");
});

// ── 6. 메모가 봇 말처럼 보여도(4-0 의 6) — 실제 길 ────────────────────────────────────────────
// 메모 ‘다시 보내’·‘선택해 주세요’·‘‘선물’이라고 보내 주세요’·‘삭제 01번’·‘뭐 먹을까요?’ 가 든 기록의 단톡방 목록·삭제·복구·수정 결과에 끝 한 줄이 붙지 않고,
// 메모는 글자 그대로이며 봇 부르기는 👉·‘되돌리려면:’ 줄에만 있다.
const TRICKY_MEMOS = ["다시 보내", "선택해 주세요", "‘선물’이라고 보내 주세요", "삭제 01번", "뭐 먹을까요?"];
// 실제 길에만 더 넣는 메모(Codex 처음 검토 — 검사 P2-6): 숫자로 끝나는 메모·가운데점이 든 메모·금액 꼴 메모·웹에서 줄을 바꿔 적은 메모. 줄바꿈은 빈칸 하나로 접힌다(제품 P2-10).
const REAL_EXTRA_MEMOS = [["아이폰 16", "아이폰 16"], ["커피 · 빵", "커피 · 빵"], ["5000원", "5000원"], ["다시 보내\n삭제 01번", "다시 보내 삭제 01번"]];
await scene("메모가 봇 말 같은 기록(실제 길)", async (fx) => {
  const room = key("room-6"), A = key("a"), B = key("b");
  await say(fx, "커피 4500원", { user: A, room });
  const memos = [...TRICKY_MEMOS.map((memo) => [memo, memo]), ...REAL_EXTRA_MEMOS];
  for (const [memo] of memos) {
    await say(fx, "메모칸 1000원", { user: B, room });
    const row = fx.db.transactions.at(-1);
    if (row) { row.memo = memo; row.raw_text = memo; }
  }
  const list = await say(fx, "오늘기록", { user: B, room });
  check(() => { const lines = list.text.split("\n");
    memos.forEach(([, shown], index) => assert(lines.includes(`${String(index + 2).padStart(2, "0")}번 ${shown} · 1,000원 · 기타지출 (카카오사용자 2)`), `목록 줄 ‘${shown}’ ${show(list.text)}`));
    assert(lines.filter((line) => line.includes(BOT)).length === 1 && lines.at(-1) === `👉 ${BOT} 수정 01번 · ${BOT} 삭제 01번`, `봇 부르기는 👉 줄에만 ${show(list.text)}`); }, "7 메모가 봇 말 같은 목록");
  shaped(list, "7 메모가 봇 말 같은 목록", { room: true });
  const deleted = await say(fx, "삭제 05번", { user: B, room });
  check(() => same(deleted.text, `🗑️ 05번 기록을 삭제했어요.\n05번 삭제 01번 · 1,000원 · 기타지출\n되돌리려면: ${BOT} 복구 05번\n번호가 하나씩 당겨졌어요 — 지금 05번 뭐 먹을까요? · 1,000원`, "7 메모 ‘삭제 01번’ 기록을 지운 답(메모 줄에 봇 부르기 없음)"), "7 메모 기록 삭제");
  shaped(deleted, "7 메모 기록 삭제", { room: true });
  const restored = await say(fx, "복구 05번", { user: B, room });
  check(() => same(restored.text, "↩️ 기록을 복구했어요.\n05번 삭제 01번 · 1,000원 · 기타지출", "7 메모 ‘삭제 01번’ 기록을 되살린 답"), "7 메모 기록 복구");
  shaped(restored, "7 메모 기록 복구", { room: true });
  const edited = await say(fx, "수정 04번 금액 1500", { user: B, room });
  check(() => same(edited.text, "✅ 04번 금액을 1,500원으로 변경했어요.\n기록: ‘선물’이라고 보내 주세요 · 1,500원 · 12월 16일", "7 메모 ‘‘선물’이라고 보내 주세요’ 기록을 고친 답(따옴표 안에 봇 부르기 없음)"), "7 메모 기록 수정");
  shaped(edited, "7 메모 기록 수정", { room: true });
  // 줄바꿈 메모의 수정 창 첫 줄·고친 결과도 한 줄이다(제품 P2-10 — 앞 줄 ‘다시 보내’ 가 따로 서면 봇 말로 읽혔다).
  const lastNo = String(memos.length + 1).padStart(2, "0");
  const menu = await say(fx, `수정 ${lastNo}번`, { user: B, room });
  check(() => assert(menu.text.split("\n")[0] === `${lastNo}번 다시 보내 삭제 01번 · 1,000원 · 기타지출`, show(menu.text)), "7 줄바꿈 메모의 수정 창 첫 줄은 한 줄");
  await say(fx, "취소", { user: B, room });
  const multiEdited = await say(fx, `수정 ${lastNo}번 금액 1700`, { user: B, room });
  check(() => same(multiEdited.text, `✅ ${lastNo}번 금액을 1,700원으로 변경했어요.\n기록: 다시 보내 삭제 01번 · 1,700원 · 12월 16일`, "7 줄바꿈 메모 기록을 고친 답"), "7 줄바꿈 메모 기록 수정");
  shaped(multiEdited, "7 줄바꿈 메모 기록 수정", { room: true });
});

// ── 7. 메모가 봇 말 같아도(4-0 의 6) — 응답 마무리(단톡방 꼴 맞춤)만 ──────────────────────────────
// 답 글을 응답 마무리(kakaoGroupCompatibleResponse)에 그대로 넣는다. (가) 메모가 무엇이든 결과는 보통 메모의 결과에서 메모만 바꾼 것과 같다.
// (나) 이 판의 단톡방 답(봇 부르기를 직접 적은 글)은 고칠 것이 없어 그대로 나간다. (다) 👉 줄에서 봇 부르기를 빼고 넣어도 같은 글이 된다(규칙만으로도 명령마다 붙는다).
{
  const roomPayload = { userRequest: { utterance: "", user: { id: key("unit-user"), type: "botUserKey", properties: { botUserKey: key("unit-user") } }, chat: { id: key("unit-room"), type: "botGroupKey", properties: { botGroupKey: key("unit-room") } } } };
  const directPayload = { userRequest: { utterance: "", user: { id: key("unit-user"), type: "botUserKey", properties: { botUserKey: key("unit-user") } } } };
  const bubble = (output) => output?.simpleText?.text ?? output?.textCard?.description ?? "";
  const through = async (text, payload, replies = null) => (await (await kakaoGroupCompatibleResponse(kakaoText(text, replies), payload, BASE)).json())?.template?.outputs?.map(bubble).join("\n----\n") || "";
  const NEUTRAL = "보통메모";
  const m = (template, memo) => template.split("{m}").join(memo);
  // [이름, 단톡방 글(이 판의 코드가 만드는 꼴), 1:1 글, 바로답, (다)를 볼지]
  const TEMPLATES = [
    ["첫 기록", `01번 {m} · 5,000원 · 기타지출 (지수) · 💸 지출 저장했어요\n📊 이번 달 기타지출 5,000원 · 1건\n👉 ${BOT} 수정 01번 · ${BOT} 삭제 01번`, "01번 {m} · 5,000원 · 기타지출 · 💸 지출 저장했어요\n가계부: 우리집\n📊 이번 달 기타지출 5,000원 · 1건\n👉 수정 01번 · 삭제 01번", null, true],
    ["둘째 기록", "02번 {m} · 5,000원 · 카드 · 기타지출 (지수) · 💸 지출 저장했어요\n📊 이번 달 기타지출 10,000원 · 2건", "02번 {m} · 5,000원 · 카드 · 기타지출 · 💸 지출 저장했어요", null, false],
    ["어제 기록", `12월 15일 01번 {m} · 5,000원 (지수) · 💸 지출 저장했어요\n👉 ${BOT} 12월 15일 수정 01번 · ${BOT} 12월 15일 삭제 01번`, "12월 15일 01번 {m} · 5,000원 · 💸 지출 저장했어요\n👉 12월 15일 수정 01번 · 12월 15일 삭제 01번", null, true],
    ["수입", "03번 {m} · 수입 5,000원 (지수) · 💰 수입 저장했어요", "03번 {m} · 수입 5,000원 · 💰 수입 저장했어요", null, false],
    ["중복 한 건", `⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n01번 {m} · 5,000원 · 기타지출 (지수)\n서로 다른 구매라면 ‘${BOT} 별도 구매 추가 {m} 5000원’라고 보내 주세요.`, "⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n01번 {m} · 5,000원 · 기타지출\n서로 다른 구매라면 ‘별도 구매 추가 {m} 5000원’라고 보내 주세요.", null, false],
    ["여러 건", `✅ 새로 저장 1건 · 합계 3,000원 · 중복 저장 안 함 1건\n• {m} · 5,000원 — 중복 저장 안 함\n• 12월 15일 {m} · 3,000원\n금액을 읽지 못해 저장하지 않은 말: ‘{m}’\n번호는 ‘${BOT} 12월 15일 기록 보기’에서 확인해 주세요.`, "✅ 새로 저장 1건 · 합계 3,000원 · 중복 저장 안 함 1건\n• {m} · 5,000원 — 중복 저장 안 함\n• 12월 15일 {m} · 3,000원\n금액을 읽지 못해 저장하지 않은 말: ‘{m}’\n번호는 ‘12월 15일 기록 보기’에서 확인해 주세요.", null, false],
    ["모두 중복", "⚠️ 2건 모두 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n• {m} · 5,000원\n• {m} · 3,000원", "⚠️ 2건 모두 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n• {m} · 5,000원\n• {m} · 3,000원", null, false],
    ["오늘기록", `🧾 12월 16일 기록\n01번 {m} · 5,000원 · 기타지출 (지수)\n02번 빵 · 3,000원 (도윤)\n👉 ${BOT} 수정 01번 · ${BOT} 삭제 01번`, "🧾 12월 16일 기록\n가계부: 우리집\n01번 {m} · 5,000원 · 기타지출\n👉 수정 01번 · 삭제 01번", null, true],
    ["삭제", `🗑️ 01번 기록을 삭제했어요.\n01번 {m} · 5,000원 · 기타지출\n되돌리려면: ${BOT} 복구 01번`, "🗑️ 01번 기록을 삭제했어요.\n01번 {m} · 5,000원 · 기타지출\n되돌리려면: 복구 01번", null, true],
    ["복구", "↩️ 기록을 복구했어요.\n01번 {m} · 5,000원 · 기타지출", "↩️ 기록을 복구했어요.\n01번 {m} · 5,000원 · 기타지출", null, false],
    ["수정 결과", "✅ 01번 금액을 6,000원으로 변경했어요.\n기록: {m} · 6,000원 · 12월 16일", "✅ 01번 금액을 6,000원으로 변경했어요.\n기록: {m} · 6,000원 · 12월 16일", null, false],
    ["충돌 답", "그사이 기록이 바뀌었어요. 지금 기록:\n01번 {m} · 5,000원 · 기타지출\n이 기록을 고치려면 ‘선택한 기록 보기’를 보내 주세요.", "그사이 기록이 바뀌었어요. 지금 기록:\n01번 {m} · 5,000원 · 기타지출\n이 기록을 고치려면 ‘선택한 기록 보기’를 보내 주세요.", [["선택한 기록 보기", "선택한 기록 보기"], ["취소", "취소"]], false],
  ];
  for (const [name, roomText, directText, replies, stripped] of TEMPLATES) {
    const base = await through(m(roomText, NEUTRAL), roomPayload, replies);
    const directBase = await through(m(directText, NEUTRAL), directPayload, replies);
    for (const memo of TRICKY_MEMOS) {
      const out = await through(m(roomText, memo), roomPayload, replies);
      check(() => assert(out === base.split(NEUTRAL).join(memo), `(가) ‘${memo}’ → ${show(out)} · 보통 메모 → ${show(base)}`), `8 (가) ${name}: 메모 ‘${memo}’ 가 단톡방 꼴 맞춤을 바꾸지 않는다`);
      if (!replies) check(() => assert(out === m(roomText, memo), `(나) ${show(out)}`), `8 (나) ${name}: 메모 ‘${memo}’ — 이 판의 단톡방 글은 그대로 나간다(끝 한 줄·메모 속 봇 부르기 없음)`);
      const bare = stripped ? await through(m(roomText, memo).split(`${BOT} `).join(""), roomPayload) : "";
      if (stripped) check(() => assert(bare === m(roomText, memo), `(다) ${show(bare)}`), `8 (다) ${name}: 메모 ‘${memo}’ — 봇 부르기를 뺀 글을 넣어도 같은 글(규칙이 명령마다 붙인다)`);
      const directOut = await through(m(directText, memo), directPayload, replies);
      check(() => assert(directOut === directBase.split(NEUTRAL).join(memo) && (replies || directOut === m(directText, memo)), `1:1 ${show(directOut)}`), `8 1:1 ${name}: 메모 ‘${memo}’ — 1:1 글은 그대로`);
    }
  }
  // 되풀이 줄이 아닌 봇 문장은 예전처럼 고친다(대조): 번호 안내 ‘수정 01번 · 삭제 01번’ 을 머리 없이 적으면 줄 앞에만 봇 부르기가 붙고 둘째 명령에는 붙지 않는다 —
  // 그래서 👉 머리를 쓴다(👉 줄은 명령마다 붙는다 — 위 (다)).
  const headless = await through("수정 01번 · 삭제 01번", roomPayload);
  check(() => assert(headless === `${BOT} 수정 01번 · 삭제 01번`, show(headless)), "8 대조: 머리 없는 두 명령 줄은 줄 앞에만 봇 부르기가 붙는다(그래서 👉 머리)");
}

// ── 9. Codex 처음 검토(272987b9)에서 고친 곳 ─────────────────────────────────────────────────
// 제품 P2-1(읽지 못한 말이 섞인 한 건에 단추 없음)·P2-9(받지 않는 ‘별도 구매 추가’ 예시 없음·섞인 중복의 수입 말)·P2-11(조회 전용의 빈 날).
await scene("Codex 처음 검토 고침(1:1)", async (fx) => {
  const user = HOME_USER;
  const plain = await say(fx, "라마라마 4000원", { user });
  check(() => assert(plain.quick.includes("외식") && plain.quick.includes("장보기"), show(plain.quick)), "10 대조: 기타지출 한 건에는 분류 단추가 있다");
  const mixed = await say(fx, "파파파파 4000원\n월세만원", { user });
  check(() => { same(mixed.text, "02번 파파파파 · 4,000원 · 기타지출 · 💸 지출 저장했어요\n가계부: 우리집 생활비\n📊 이번 달 기타지출 8,000원 · 2건\n금액을 읽지 못해 저장하지 않은 말: ‘월세만원’", "10 읽지 못한 말이 섞인 한 건"); assert(!mixed.quick.length && !mixed.buttons.length && mixed.bubbles.length === 1 && mixed.added === 1, show([mixed.quick, mixed.buttons, mixed.bubbles.length])); }, "10 읽지 못한 말이 섞인 한 건에는 단추가 없다(제품 P2-1)");
  shaped(mixed, "10 읽지 못한 말이 섞인 한 건");
  await say(fx, "빵 3100원", { user });
  const shortDup = await say(fx, "빵 3100원", { user });
  check(() => { same(shortDup.text, "⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n03번 빵 · 3,100원 · 카페/간식\n가계부: 우리집 생활비", "10 한 글자 메모의 중복"); assert(shortDup.added === 0, "저장됨"); }, "10 받지 않는 ‘별도 구매 추가 빵 3100원’ 은 권하지 않는다(제품 P2-9)");
  const longDup = await say(fx, "라마라마 4000원", { user });
  check(() => same(longDup.text, "⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.\n01번 라마라마 · 4,000원 · 기타지출\n가계부: 우리집 생활비\n서로 다른 구매라면 ‘별도 구매 추가 라마라마 4000원’라고 보내 주세요.", "10 두 글자 넘는 메모의 중복"), "10 받는 예시는 그대로 권한다");
  const separate = await say(fx, "별도 구매 추가 라마라마 4000원", { user });
  check(() => assert(separate.text.startsWith("같은 내용의 별도 구매 후보입니다. 아직 추가하지 않았어요.\n") && separate.text.includes(" · 지출 · 4,000원\n기타지출 · 라마라마 · ") && separate.quick.join("|") === "별도 구매 확정|추가 취소" && separate.added === 0, show([separate.text, separate.quick])), "10 권한 ‘별도 구매 추가 라마라마 4000원’ 은 후보로 받는다(후보 금액·내용·확정 단추 — Codex 재검토 검사 P2)");
  await say(fx, "취소", { user });
  await say(fx, "용돈 45000원 수입\n떡볶이 6000원", { user });
  const mixedDup = await say(fx, "용돈 45000원 수입\n떡볶이 6000원", { user });
  check(() => assert(mixedDup.text.includes("따로 들어온 돈이라면 ‘별도 기록 추가 용돈 45000원 수입’라고 보내 주세요.") && !mixedDup.text.includes("서로 다른 구매라면"), show(mixedDup.text)), "10 수입 줄이 먼저인 섞인 중복은 ‘별도 기록 추가’(제품 P2-9)");
  fx.db.household_members.find((row) => row.household_id === "house-home" && row.user_id === "user-bin").role = "viewer";
  const viewerEmpty = await say(fx, "어제 기록 보기", { user });
  check(() => { same(viewerEmpty.text, "🧾 12월 15일 기록\n가계부: 우리집 생활비\n아직 기록이 없어요.", "10 조회 전용의 빈 날"); assert(!viewerEmpty.quick.length && !viewerEmpty.buttons.length, show(viewerEmpty.quick)); }, "10 조회 전용 구성원의 빈 날에는 기록을 권하지 않는다(제품 P2-11)");
  fx.db.household_members.find((row) => row.household_id === "house-home" && row.user_id === "user-bin").role = "owner";
  const ownerEmpty = await say(fx, "어제 기록 보기", { user });
  check(() => assert(ownerEmpty.text.includes("지금 내역을 기록해 보세요.") && ownerEmpty.quick.length > 0, show(ownerEmpty.text)), "10 대조: 소유자의 빈 날은 예전처럼 기록을 권한다");
});
// 제품 P2-2(긴 여러 건의 안내가 잘림)·P2-3(대기 구성원을 사람으로 셈)·P2-4(나간 사람 기록의 머리 줄)·P2-5(99번 넘는 번호)·P2-6(생략 줄)·P2-7(반복 막기 답)·P3(수정 창 한 줄).
await scene("Codex 처음 검토 고침(단톡방)", async (fx) => {
  const room = key("room-9"), A = key("a"), B = key("b"), C = key("c");
  await say(fx, "커피 4500원", { user: A, room });
  const householdId = fx.db.transactions.find((row) => row.memo === "커피" && row.amount === 4500)?.household_id;
  fx.db.users.push({ id: "user-v179-pending", nickname: "대기자", kakao_user_key: key("pending"), created_at: "2026-12-01T00:00:00Z" });
  fx.db.household_members.push({ household_id: householdId, user_id: "user-v179-pending", role: "pending", created_at: "2026-12-16T00:00:00Z" });
  const withPending = await say(fx, "빵 3000원", { user: A, room });
  check(() => same(withPending.text, "02번 빵 · 3,000원 · 카페/간식 · 💸 지출 저장했어요\n📊 이번 달 카페/간식 7,500원 · 2건\n💡 이 채팅방을 상단에 고정해 두면 다음에도 바로 기록할 수 있어요.", "11 승인 대기만 더 있는 방"), "11 승인 대기 구성원은 사람 수에 넣지 않는다(제품 P2-3)");
  await say(fx, "마트 32000원", { user: B, room });
  fx.db.household_members = fx.db.household_members.filter((row) => !(row.household_id === householdId && row.role === "member"));
  const left = await say(fx, "오늘기록", { user: A, room });
  check(() => { const lines = left.text.split("\n"); assert(lines[1] === "구성원 모두의 기록이에요 · 괄호 안은 지출자(수입은 수입자)" && lines.includes("03번 마트 · 32,000원 · 장보기"), show(left.text)); }, "11 나간 사람의 기록(이름 없음)이 있으면 머리 줄을 둔다(제품 P2-4)");
  shaped(left, "11 나간 사람 기록", { room: true });
  const eight = await say(fx, Array.from({ length: 8 }, (_, i) => `품목${i + 1} ${1000 + i}원`).join("\n"), { user: A, room });
  check(() => assert(eight.text.split("\n").includes(`외 2건은 ‘${BOT} 오늘 기록 보기’에서 볼 수 있어요.`) && eight.added === 8, show(eight.text)), "11 생략 줄에 봇 부르기·‘오늘 기록 보기’(제품 P2-6)");
  shaped(eight, "11 여덟 건", { room: true });
  await say(fx, "어제 택시 5600원", { user: A, room });
  const repeat = await say(fx, "어제 택시 5600원", { user: A, room, keepGuard: true });
  check(() => { same(repeat.text, `방금 같은 내용을 처리했어요 😊\n${REPEAT_BLOCKED}\n‘${BOT} 12월 15일 기록 보기’로 저장 결과를 확인해 주세요.\n서로 다른 구매라면 ‘${BOT} 별도 구매 추가 어제 택시 5600원’처럼 원래 내용을 보내 후보를 확인해 주세요.`, "11 반복 막기 답"); assert(repeat.added === 0, "저장됨"); }, "11 반복 막기 답은 그 날짜의 목록·봇 부르기(제품 P2-7)");
  shaped(repeat, "11 반복 막기 답", { room: true });
  // Codex 재검토(제품 P2-2): 날짜가 섞인 말이면 두 날짜의 목록을 알린다(첫 줄이 중복이고 둘째 줄만 새로 저장돼도 그 기록을 찾을 수 있게).
  await say(fx, "어제 용돈 45000원 수입", { user: A, room });
  await say(fx, "어제 용돈 45000원 수입\n오늘 커피 4000원", { user: A, room });
  const repeatMixed = await say(fx, "어제 용돈 45000원 수입\n오늘 커피 4000원", { user: A, room, keepGuard: true });
  check(() => assert(repeatMixed.text.split("\n")[2] === `‘${BOT} 12월 15일 기록 보기’·‘${BOT} 오늘 기록 보기’로 저장 결과를 확인해 주세요.` && repeatMixed.added === 0, show(repeatMixed.text)), "11 날짜가 섞인 반복 막기 답은 두 날짜의 목록(재검토 P2-2)");
  shaped(repeatMixed, "11 날짜 섞인 반복 막기 답", { room: true });
  // Codex 재검토(제품 P3-2): 60자 넘는 문장의 ‘원래 문장 앞에 …’ 안내에도 봇 부르기.
  const longSentence = "회사근처이탈리안레스토랑에서팀원다섯명이함께먹은파스타피자샐러드세트메뉴와음료디저트까지모두포함한점심식사비용전체";
  await say(fx, `어제 ${longSentence} 5800원`, { user: A, room });
  const repeatLong = await say(fx, `어제 ${longSentence} 5800원`, { user: A, room, keepGuard: true });
  check(() => assert(repeatLong.text.endsWith(`\n서로 다른 구매라면 원래 문장 앞에 ‘${BOT} 별도 구매 추가’를 붙여 보내 주세요.`) && repeatLong.added === 0, show(repeatLong.text)), "11 긴 문장 반복 막기 답의 붙일 말에도 봇 부르기(재검토 P3-2)");
  shaped(repeatLong, "11 긴 문장 반복 막기 답", { room: true });
  // Codex 재검토(검사 P2): 130자는 줄이기 전 꼴도 950자 안이었다(잘림은 136자부터) — 두 길이 모두 보고, 보인 줄의 글·생략 줄·웹 안내(제품 재검토 P2-1)까지 본다.
  for (const width of [130, 136]) {
    const long = await say(fx, Array.from({ length: 6 }, (_, i) => `${"가".repeat(width)}${i} ${2000 + i}원`).join("\n") + "\n월세만원", { user: A, room });
    check(() => { const lines = long.text.split("\n"); const rows = lines.filter((line) => line.startsWith("• ")); const at = lines.findIndex((line) => line.startsWith("외 ")); const omitted = Number((lines[at] || "").match(/^외 (\d+)건/)?.[1] || 0);
      assert(long.all.length <= 950 && long.added === 6 && rows.length >= 1 && rows.length + omitted === 6 && omitted >= 1, `길이 ${long.all.length} · 줄 ${rows.length} · 생략 ${omitted}`);
      rows.forEach((line, i) => assert(line === `• ${"가".repeat(width)}${i} · ${(2000 + i).toLocaleString("en-US")}원`, `${i + 1}번째 줄 ${line.slice(-20)}`));
      assert(lines[at] === `외 ${omitted}건은 ‘${BOT} 오늘 기록 보기’에서 볼 수 있어요.` && lines[at + 1] === "메모가 길면 목록에 다 보이지 않으니 웹 가계부 기록에서 확인해 주세요.", show(lines.slice(at, at + 2)));
      assert(lines.includes("금액을 읽지 못해 저장하지 않은 말: ‘월세만원’") && lines.at(-1) === `번호는 ‘${BOT} 오늘 기록 보기’에서 확인해 주세요.`, show(long.text)); }, `11 긴 여러 건(메모 ${width}자)도 읽지 못한 말·번호 안내가 남고 줄인 줄은 웹 안내(제품 P2-2·재검토 P2-1)`);
  }
  await say(fx, "수정 01번", { user: A, room }); await say(fx, "가방 5만원", { user: A, room }); await say(fx, "아니오", { user: A, room }); await say(fx, "수정 01번", { user: A, room });
  const ask = await say(fx, "밥 5000원", { user: A, room });
  check(() => same(ask.text, `‘밥 5000원’을 새로 기록할까요?\n아무것도 바꾸거나 저장하지 않았어요.\n새 기록이면 같은 말을 한 번 더 보내 주세요.\n기존 기록:\n01번 커피 · 4,500원 · 카페/간식\n고치려면 ‘${BOT} 선택한 기록 보기’를 보내 주세요.`, "11 수정 창 두 길 안내"), "11 수정 창 두 길 안내의 기존 기록 줄은 제 줄(제품 P3)");
  shaped(ask, "11 수정 창 두 길 안내", { room: true });
  const hold = fx.db.transactions.find((row) => row.memo === "커피" && row.household_id === householdId);
  for (let i = 0; i < 99; i += 1) fx.db.transactions.push({ ...hold, id: `tx-v179-many-${i}`, user_id: "user-v179-other", source_user_key: key("other"), memo: `물건${i}`, amount: 100 + i, created_at: new Date(Date.parse(hold.created_at) - (100 - i)).toISOString() }); // 앞에 저장한 기록보다 먼저(픽스처의 저장 시각은 실제 시계라 고정 날짜를 쓰면 날짜 시험의 이른 시각에 차례가 뒤집혔다)
  const big = await say(fx, "라면 3000원", { user: C, room });
  check(() => assert(/^\d{3}번 라면 · 3,000원 · 외식 \(/m.test(big.all) && big.all.includes("이 기록은 웹 가계부 ‘거래 내역’에서 고쳐 주세요. 채팅의 번호 명령은 99번까지예요.") && !/[수삭][정제] 1\d\d번/.test(big.all), show(big.all)), "11 99번 넘는 번호는 번호 명령 대신 웹 안내(제품 P2-5)");
  const bigSecond = await say(fx, "김밥 3500원", { user: C, room });
  check(() => assert(/^\d{3}번 김밥 · 3,500원 · /m.test(bigSecond.text) && bigSecond.text.split("\n").includes("이 기록은 웹 가계부 ‘거래 내역’에서 고쳐 주세요. 채팅의 번호 명령은 99번까지예요."), show(bigSecond.text)), "11 99번 넘는 번호는 그날 둘째 기록이어도 웹 안내(재검토 P3-1)");
  // 목록은 최근 20건을 보이고 그 첫 번호를 안내한다 — 그날 120건이 넘으면 안내할 번호가 99를 넘어 웹 안내다.
  for (let i = 0; i < 15; i += 1) fx.db.transactions.push({ ...hold, id: `tx-v179-more-${i}`, user_id: "user-v179-other", source_user_key: key("other"), memo: `더${i}`, amount: 300 + i, created_at: `2026-12-16T02:${String(i).padStart(2, "0")}:00Z` });
  const bigList = await say(fx, "오늘기록", { user: A, room });
  check(() => { const lines = bigList.text.split("\n"); assert(lines.at(-1) === "이 기록은 웹 가계부 ‘거래 내역’에서 고쳐 주세요. 채팅의 번호 명령은 99번까지예요." && !lines.some((line) => line.startsWith("👉 ")) && lines.some((line) => /^1\d\d번 /.test(line)), show(bigList.text.slice(-300))); }, "11 목록 안내의 번호가 99를 넘으면 웹 안내(제품 P2-5)");
});
// 제품 P1-2: 해를 뺀 날짜는 명령 해석기로 다시 읽어 같은 날일 때만이다 — 1월에 적은 올해 12월 기록은 해를 붙인다(예전 안내는 작년 12월의 같은 번호를 지웠다).
await scene("Codex 처음 검토 고침(해 넘는 날짜)", async (fx) => {
  const user = HOME_USER;
  const lastYear = await say(fx, "12월 15일 택시 4300원", { user });
  check(() => assert(lastYear.text.startsWith("2025년 12월 15일 01번 택시 · 4,300원") && lastYear.text.includes("👉 2025년 12월 15일 수정 01번 · 2025년 12월 15일 삭제 01번"), show(lastYear.text)), "12 해 없는 ‘12월 15일’ 은 작년 기록(대조)");
  const future = await say(fx, "2026년 12월 15일 교통비 2100원", { user });
  check(() => same(future.text, "2026년 12월 15일 01번 교통비 · 2,100원 · 교통 · 💸 지출 저장했어요\n가계부: 우리집 생활비\n👉 2026년 12월 15일 수정 01번 · 2026년 12월 15일 삭제 01번", "12 올해 12월 기록(1월에)"), "12 올해라도 해를 빼면 작년으로 읽히는 날짜는 해를 붙인다(제품 P1-2)");
  shaped(future, "12 올해 12월 기록", { day: "2026-01-15" });
  const list = await say(fx, "2026년 12월 15일 기록 보기", { user });
  check(() => assert(list.text.startsWith("🧾 2026년 12월 15일 기록\n") && list.text.endsWith("👉 2026년 12월 15일 수정 01번 · 2026년 12월 15일 삭제 01번"), show(list.text)), "12 그날 목록의 머리·안내도 해를 붙인다");
  const many = await say(fx, "2026년 12월 15일 빵 1000원\n떡 2000원", { user });
  check(() => same(many.text, "✅ 새로 저장 2건 · 합계 3,000원\n가계부: 우리집 생활비\n• 2026년 12월 15일 빵 · 1,000원\n• 2026년 12월 15일 떡 · 2,000원\n번호는 ‘2026년 12월 15일 기록 보기’에서 확인해 주세요.", "12 여러 건(머리 날짜는 모든 줄에)"), "12 여러 건 줄·번호 안내도 해를 붙인다");
  const gone = await say(fx, "2026년 12월 15일 삭제 01번", { user });
  check(() => assert(gone.text.startsWith("🗑️ 2026년 12월 15일 01번 기록을 삭제했어요.\n01번 교통비 · 2,100원") && !fx.db.transactions.some((row) => row.memo === "교통비") && fx.db.transactions.some((row) => row.memo === "택시" && row.transaction_date === "2025-12-15"), show(gone.text)), "12 안내대로 보내면 그 기록이 지워진다(작년 기록은 그대로)");
}, "2026-01-15");
// Codex 재검토(제품 P1-1): 안내는 나중에 보낸다 — 12월 31일에 적은 올해 1월 1일 기록의 안내는 해를 붙여, 다음 날(새해) 그대로 보내도 그 기록을 지운다.
await scene("Codex 재검토 고침(해 넘김)", async (fx) => {
  const user = HOME_USER;
  const early = await say(fx, "2026년 1월 1일 식사 35000원", { user });
  check(() => assert(early.text.startsWith("2026년 1월 1일 01번 식사 · 35,000원") && early.text.endsWith("👉 2026년 1월 1일 수정 01번 · 2026년 1월 1일 삭제 01번"), show(early.text)), "13 12월 31일의 올해 1월 1일 기록은 해를 붙인다(재검토 P1-1)");
  const recent = await say(fx, "12월 30일 빵 1000원", { user });
  check(() => assert(recent.text.startsWith("12월 30일 01번 빵 · 1,000원") && recent.text.endsWith("👉 12월 30일 수정 01번 · 12월 30일 삭제 01번"), show(recent.text)), "13 대조: 12월 30일 기록은 새해에 보내도 같은 날이라 해를 뺀다");
  await withClock("2027-01-01", async () => {
    const next = await say(fx, "2027년 1월 1일 커피 6900원", { user });
    check(() => assert(next.text.startsWith("01번 커피 · 6,900원"), show(next.text)), "13 새해 1월 1일 기록(오늘)");
    const gone = await say(fx, "2026년 1월 1일 삭제 01번", { user });
    check(() => assert(gone.text.startsWith("🗑️ 2026년 1월 1일 01번 기록을 삭제했어요.") && !fx.db.transactions.some((row) => row.memo === "식사") && fx.db.transactions.some((row) => row.memo === "커피" && row.transaction_date === "2027-01-01"), show(gone.text)), "13 다음 날 안내대로 보내면 그 기록이 지워진다(새해 기록은 그대로)");
    const lastDay = await say(fx, "12월 30일 기록 보기", { user });
    check(() => assert(lastDay.text.startsWith("🧾 2026년 12월 30일 기록\n") && lastDay.text.includes("빵 · 1,000원"), show(lastDay.text)), "13 해를 뺀 ‘12월 30일’ 은 새해에도 그 날(목록 제목은 해를 붙임)");
  });
}, "2026-12-31");
// Codex 재검토(검사 P2): 월요일 그날 첫 기록 — 읽지 못한 말이 섞이면 ‘지난주 요약’ 단추·한 장도 붙지 않는다(대조: 섞이지 않은 같은 말에는 붙는다).
await scene("Codex 재검토 고침(월요일 첫 기록)", async (fx) => {
  const mixed = await say(fx, "파파파파 4000원\n월세만원", { user: HOME_USER });
  check(() => assert(!mixed.quick.length && !mixed.buttons.length && mixed.bubbles.length === 1 && mixed.text.includes("금액을 읽지 못해 저장하지 않은 말: ‘월세만원’"), show([mixed.quick, mixed.bubbles.length])), "14 월요일 첫 기록에 읽지 못한 말이 섞이면 단추·한 장 없음");
}, "2026-12-14");
await scene("Codex 재검토 고침(월요일 첫 기록 대조)", async (fx) => {
  const plain = await say(fx, "파파파파 4000원", { user: HOME_USER });
  check(() => assert(plain.quick.includes("지난주 요약"), show(plain.quick)), "14 대조: 섞이지 않은 월요일 첫 기록에는 ‘지난주 요약’ 단추");
}, "2026-12-14");

// ── 8. 원본: 기록 줄 함수 하나·되풀이 줄 판정·옛 꼴이 남은 곳 ───────────────────────────────────
{
  const session = read("src/modules/kakao/edit-session-v4.js");
  const builders = read("src/modules/kakao/response-builders.js");
  const save = read("src/modules/kakao/transaction-save.js").split("\n").filter((line) => !line.trim().startsWith("//")).join("\n"); // 주석 줄은 뺀다(옛 꼴을 설명하는 주석)
  const fn = (source, name) => source.slice(source.indexOf(`function ${name}(`), source.indexOf("\n}\n", source.indexOf(`function ${name}(`)) + 2);
  check(() => assert(fn(session, "kakaoRowLabel").includes("kakaoRowCoreV229179(row)") && fn(session, "kakaoSavedRowLineV229148").includes("kakaoRowCoreV229179(saved)"), "두 기록 줄 함수가 같은 몸통을 쓰지 않는다"), "9 원본: 번호 줄과 저장 줄은 같은 기록 줄 몸통(kakaoRowCoreV229179)을 쓴다");
  const echo = (builders.match(/const KAKAO_GROUP_ECHO_LINE_V229134 = (\/.*\/);/) || [])[1] || "";
  const echoRe = echo ? new RegExp(echo.slice(1, -1)) : /$^/;
  const ECHO_YES = ["01번 다시 보내 · 5,000원 · 기타지출 (지수) · 💸 지출 저장했어요", "12월 15일 01번 삭제 01번 · 12,000원 (지수) · 💸 지출 저장했어요", "04번 용돈 · 수입 50,000원", "• 선택해 주세요 · 4,500원 — 중복 저장 안 함", "• 12월 15일 떡 · 2,000원", "기록: 뭐 먹을까요? · 5,000원 · 12월 16일", "금액을 읽지 못해 저장하지 않은 말: ‘다시 보내’", "02번 아이폰 16 · 12,000원", "01번 - 커피 / 5,000원 / - / 카페"];
  const ECHO_NO = [`👉 수정 01번 · 삭제 01번`, "번호는 ‘오늘 기록 보기’에서 확인해 주세요.", "서로 다른 구매라면 ‘별도 구매 추가 커피 4500원’라고 보내 주세요.", "되돌리려면: 복구 01번", "기록만 할 수 있어요 · 수정·삭제는 소유자나 관리자에게 요청해 주세요.", "• 어제 병원 15000원", "📊 이번 달 외식 8,000원 · 1건", "예: 오늘 기록 보기 → 삭제 01번", "🧾 12월 16일 기록", "그사이 기록이 바뀌었어요. 지금 기록:"];
  check(() => { const missed = ECHO_YES.filter((line) => !echoRe.test(line)), wrong = ECHO_NO.filter((line) => echoRe.test(line)); assert(echo && !missed.length && !wrong.length, `놓친 줄 ${missed.join(" | ")} · 잘못 잡은 줄 ${wrong.join(" | ")}`); }, "9 원본: 되풀이 줄 판정은 새 기록 줄·여러 건 줄·‘기록:’ 줄·읽지 못한 말 줄을 잡고, 봇의 안내 줄(👉·번호는·되돌리려면·예:·📊)은 잡지 않는다");
  // 저장 답이 옛 꼴을 만들던 글이 남지 않았다(수정 두 꼴·지출자 줄·끝의 (날짜)).
  check(() => assert(!save.includes('번" 또는 "') && !save.includes("수정할 번호는") && !/\n지출자: |지출자: \$\{/.test(save) && !save.includes("저장했어요. (") && !save.includes("후보를 확인해"), "transaction-save.js 에 옛 꼴 글이 남았다"), "9 원본: 저장 답의 옛 꼴 글(‘수정: \"…\" 또는 …’·‘수정할 번호는’·‘지출자: ’·‘저장했어요. (날짜)’·‘후보를 확인해’)이 없다");
}

check(() => assert(pointerLinesSeen >= 5, `단톡방 👉 줄을 ${pointerLinesSeen}번만 봤다`), "꼴: 단톡방 👉 줄의 봇 부르기 검사가 빈 돌기가 아니다");

if (failures.length) {
  console.error(`V22.9.179 답 줄이기 검사 실패 ${failures.length}건:`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
done();
