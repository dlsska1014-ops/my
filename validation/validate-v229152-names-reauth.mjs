// V22.9.152 단톡방 이름 번호·이름 명령·카카오 본인 확인 — 픽스처(운영 DB·망 없음)로 지킨다. 장면은 모두 시각을 고정한다(withClock).
// 1부 = 이름 번호 규칙(순수 함수): 번호는 ‘기본 이름이 같은 사람끼리의 참여 순서’ 이고 이름을 정한 사람도 자리를 차지한다 — 아무도 이름을 정하지 않은
//       가계부는 예전과 같은 이름, 누가 이름을 정해도 다른 사람 이름은 그대로, 기본 이름 꼴로 저장된 예전 별명은 없는 것으로 본다.
// 2부 = 단톡방 장면: 맨 앞 사람이 이름을 바꾼 뒤 정산·저장 답·요약·오늘 기록·웹 홈·지출자 고르기·백업이 모두 같은 이름이고 뒤 사람 번호가 그대로다.
//       같은 가계부의 다른 사람 이름·기본 이름 꼴은 저장하지 않고 다시 묻는다(두 번째에도 그러면 이유와 함께 멈춘다).
// 3부 = 이름 명령 해석: ‘내 이름 바꿔줘’ 같은 말은 이름으로 저장하지 않고 이름을 묻는다, ‘이름변경 민지’·‘내 이름 민지로 바꿔줘’ 는 바로 바꾼다,
//       이름을 묻는 단계의 답에서 이름만 꺼낸다, 답 문구는 실제 동작대로(지난 기록도 새 이름, 다른 분 이름 그대로)·조사는 받침대로.
// 4부 = 웹에서 이름 저장(내 설정·참여자 관리·가계부 만들기)과 저장 함수(saveMemberAlias)의 거절 이유 코드, 백업 가져오기의 번호 붙은 이름 표시.
// 5부 = 내 계정·보안 카카오 본인 확인: 로그인과 같은 판정(링크로 이어진 카카오도 통과, 통합된 계정은 주 계정, 남의 카카오는 거절), 실패 코드 다섯의 문장,
//       카카오 로그인이 없는 계정의 단추·안내, 성공 뒤의 안내, 웹 로그인이 대표 카카오를 덮어쓰지 않음(빈 새 계정이 생기지 않음).
// 검토(Codex 처음 검토) 뒤 더한 것: 같은 시각에 들어온 사람의 번호(사람 id 순 — 고른 번호가 저장된 사람까지), 예전에 겹치게 저장된 별명의 저장 답·
//       이름 답, ‘(나간 구성원)’ 꼴 예약, 정산·환급·참여자 관리 칸의 이름, 이 판 전에 내보낸 백업(예전 번호와 지금 번호가 다른 사람을 가리키면 지출자
//       확인 — 저장된 사람 id 까지), 이름 명령의 붙여 쓴 끝말·부탁 말·영문 이름·열린 흐름의 다시 묻는 횟수, 본인 확인은 이 계정에 바로 이어진 카카오만
//       (믿는 별칭만 — 통합된 계정은 시작 화면과 같게 받지 않음), 저장 오류 화면의 계정 상태, 확인 뒤 1번 칸, 웹 연결 코드로 확인한 뒤 돌아오기,
//       로그인이 끝난 경우의 이유(로그인 화면까지 따라가 본다).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TREE = fileURLToPath(new URL("..", import.meta.url));
const imp = (p) => import(pathToFileURL(join(TREE, p)).href);
const { app, BASE, fixture, intercept, failure, withClock, putSetting, page, post } = await imp("validation/lib-audit-v22934.mjs");
const rows = await imp("src/modules/data/households-members-rows.js");
const flow = await imp("src/modules/kakao/guided-flow-state.js");
const guided = await imp("src/modules/kakao/guided-flows.js");
const settle = await imp("src/modules/features/settlement-ops-pages.js");

const results = [];
const ok = (cond, label) => { results.push({ name: label, ok: Boolean(cond) }); };
const SECRET = "v229152-names-secret";
const DAY = "2026-11-20";
const key = (label) => createHash("sha256").update(`v229152-names-${label}`).digest("hex") + "ab";
const short = (text, n = 160) => String(text || "").replace(/\n/g, " ⏎ ").slice(0, n);
const CTX = () => { const jobs = []; return { jobs, ctx: { waitUntil(job) { jobs.push(job); }, passThroughOnException() {} } }; };

function resetIsolateState() {
  for (const name of ["__AB_KAKAO_ROOM_OPEN_PROBE", "__AB_KAKAO_APP_USER_ID_PROBE", "__AB_EFFECTIVE_USER_CACHE", "__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS", "__AB_AUTH_WIDE_BLOCKED"]) globalThis[name]?.clear?.();
  if (Array.isArray(globalThis.__AB_OPS_EVENTS)) globalThis.__AB_OPS_EVENTS.length = 0;
}
async function say(fx, utterance, { user = "kakao_login:2265", room = "" } = {}) {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD", "__AB_TRAFFIC_BUCKETS", "__AB_SKILL_RATE_BUCKETS"]) globalThis[name]?.clear?.();
  const { jobs, ctx } = CTX();
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const response = await app.fetch(new Request(`${BASE}/skill`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-kakao-skill-secret": SECRET },
    body: JSON.stringify({ bot: { id: "bot1", name: "말해가계부" }, intent: { id: "i1", name: "폴백 블록" }, userRequest, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }),
  }), fx.env, ctx);
  const data = await response.json().catch(() => ({}));
  for (let round = 0; round < 5 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  const outputs = data?.template?.outputs || [];
  const text = outputs.map((o) => o.simpleText?.text || [o.textCard?.title, o.textCard?.description].filter(Boolean).join("\n") || "").filter(Boolean).join("\n");
  return { status: response.status, text, lines: text.split("\n"), quick: (data?.template?.quickReplies || []).map((q) => q.label) };
}
async function scene(name, task) {
  try {
    await withClock(DAY, () => fixture(async (fx) => {
      resetIsolateState();
      fx.env.KAKAO_SKILL_SECRET = SECRET;
      putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
      try { await task(fx); } finally { resetIsolateState(); }
    }));
  } catch (error) {
    ok(false, `${name}: 장면이 예외로 끝났다 (${String(error?.stack || error).split(/\r?\n/).slice(0, 3).join(" | ")})`);
  }
}
const userOf = (fx, k) => fx.db.users.find((u) => u.kakao_user_key === k);
const householdOf = (fx, k) => { const u = userOf(fx, k); return fx.db.household_members.find((m) => String(m.user_id) === String(u?.id))?.household_id || ""; };
const aliasesOf = (fx, hid) => JSON.parse(fx.db.accountbook_settings.find((r) => r.key === `member_aliases:${hid}`)?.value || "{}");
const personLines = (lines) => lines.filter((line) => line.startsWith("• "));

// ─── 1부. 이름 번호 규칙(순수 함수) ─────────────────────────────────────────────────────────────
const stamp = (index) => `2026-11-01T00:${String(Math.floor(index / 60)).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}.000Z`;
// fetchHouseholdMembers 와 같은 꼴의 명단 한 줄(별명은 이미 쓸 수 있는 것만 — usableMemberAliasV229152 를 거친 값).
const member = (id, base, alias = "", index = 0, role = "member") => {
  const usable = rows.usableMemberAliasV229152(alias);
  return { user_id: id, role, nickname: usable || base || (role === "owner" ? "관리자" : "구성원"), base_nickname: base, display_alias: usable, created_at: stamp(index) };
};
// 예전 규칙(V22.9.151 까지): 보이는 이름끼리 묶어 참여 순서로 번호.
const oldLabels = (members) => {
  const ordered = members.map((m, i) => ({ m, i })).sort((a, b) => String(a.m.created_at).localeCompare(String(b.m.created_at)) || a.i - b.i);
  return Object.fromEntries(rows.distinctPersonLabels(ordered.map(({ m }) => ({ id: m.user_id, label: String(m.nickname || "").trim() || "구성원" }))));
};
let seed = 152;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (list) => list[Math.floor(rand() * list.length)];
const BASES = ["카카오사용자", "카카오사용자", "카카오사용자", "민지", "Bin", ""];
const randomMembers = () => {
  const size = 2 + Math.floor(rand() * 7);
  return Array.from({ length: size }, (_, index) => member(`u${index}`, pick(BASES), "", Math.floor(rand() * 5), index === 0 ? "owner" : "member"));
};
{
  let same = 0, differ = [];
  for (let trial = 0; trial < 1500; trial += 1) {
    const list = randomMembers();
    const now = rows.memberNameMap(list), before = oldLabels(list);
    if (JSON.stringify(now) === JSON.stringify(before)) same += 1; else if (differ.length < 3) differ.push(JSON.stringify([before, now]));
  }
  ok(same === 1500, `1부 아무도 이름을 정하지 않은 명단 1,500개는 예전 규칙과 이름이 모두 같다 (같음 ${same}, 예 ${differ.join(" / ")})`);
}
{
  const POOL = ["아빠", "엄마", "지수", "하늘", "도윤"];
  let stable = 0, moved = [];
  for (let trial = 0; trial < 1500; trial += 1) {
    const list = randomMembers();
    const free = [...POOL];
    for (const m of list) if (rand() < 0.3 && free.length) { const alias = free.splice(Math.floor(rand() * free.length), 1)[0]; Object.assign(m, member(m.user_id, m.base_nickname, alias, 0, m.role), { created_at: m.created_at }); }
    const before = rows.memberNameMap(list);
    const target = list.find((m) => !m.display_alias);
    if (!target) { stable += 1; continue; }
    Object.assign(target, member(target.user_id, target.base_nickname, "서연", 0, target.role), { created_at: target.created_at });
    const after = rows.memberNameMap(list);
    const others = list.filter((m) => m !== target).every((m) => before[m.user_id] === after[m.user_id]);
    if (others && after[target.user_id] === "서연") stable += 1; else if (moved.length < 3) moved.push(JSON.stringify([before, after]));
  }
  ok(stable === 1500, `1부 한 사람이 이름을 정해도 다른 사람 이름은 그대로다(명단 1,500개, ${stable} — 예 ${moved.join(" / ")})`);
}
{
  const K = "카카오사용자";
  const labels = (list) => list.map((m) => rows.memberNameMap(list)[m.user_id]).join(", ");
  const three = (aliases = ["", "", ""]) => ["A", "B", "C"].map((id, index) => member(id, K, aliases[index], index, index === 0 ? "owner" : "member"));
  ok(labels(three()) === "카카오사용자 1, 카카오사용자 2, 카카오사용자 3", `1부 세 사람 모두 기본 이름이면 1·2·3 (${labels(three())})`);
  ok(labels(three(["아빠", "", ""])) === "아빠, 카카오사용자 2, 카카오사용자 3", `1부 맨 앞 사람이 ‘아빠’ 로 정해도 뒤 사람은 2·3 그대로 (${labels(three(["아빠", "", ""]))})`);
  ok(labels(three(["", "엄마", ""])) === "카카오사용자 1, 엄마, 카카오사용자 3", `1부 가운데 사람이 이름을 정해도 앞뒤 번호 그대로 (${labels(three(["", "엄마", ""]))})`);
  ok(labels(three(["엄마", "엄마", ""])) === "엄마 1, 엄마 2, 카카오사용자 3", `1부 예전에 겹치게 저장된 별명은 별명끼리 참여 순서로 번호 (${labels(three(["엄마", "엄마", ""]))})`);
  for (const legacy of ["카카오사용자 2", "구성원", "카카오 사용자 3", "이전 구성원", "관리자", "카카오사용자(나간 구성원)"]) {
    ok(labels(three([legacy, "", ""])) === "카카오사용자 1, 카카오사용자 2, 카카오사용자 3", `1부 기본 이름 꼴로 저장된 예전 별명 ‘${legacy}’ 은 없는 것으로 본다 (${labels(three([legacy, "", ""]))})`);
  }
  const twin = [member("X", "Bin", "Bin", 0, "owner"), member("Y", "Bin", "", 1)];
  ok(labels(twin) === "Bin, Bin 2", `1부 별명 ‘Bin’ 과 별명 없는 ‘Bin’: 별명 없는 사람은 기본 이름 자리 ‘Bin 2’, 겹치지 않는 별명은 그대로 (${labels(twin)})`);
  const pair = [member("A", K, "아빠", 0, "owner"), member("B", K, "", 1)];
  ok(labels(pair) === "아빠, 카카오사용자 2", `1부 두 사람 방에서 앞사람이 이름을 정해도 뒤 사람은 ‘카카오사용자 2’ 그대로 (${labels(pair)})`);
  ok(labels([member("A", K, "", 0, "owner")]) === "카카오사용자" && labels([member("A", K, "아빠", 0, "owner")]) === "아빠", "1부 한 사람뿐이면 번호를 붙이지 않는다");
  const withLeft = [...pair, { user_id: "L", nickname: K, role: "left", created_at: stamp(9) }];
  const leftLabels = rows.memberNameMap(withLeft);
  ok(leftLabels.L === "카카오사용자(나간 구성원)" && leftLabels.A === "아빠" && leftLabels.B === "카카오사용자 2", `1부 나간 사람은 예전처럼 ‘(나간 구성원)’ 이고 지금 구성원 이름은 그대로 (${JSON.stringify(leftLabels)})`);
  const reverse = rows.memberNameMap([...three(["아빠", "", ""])].reverse());
  ok(reverse.A === "아빠" && reverse.B === "카카오사용자 2" && reverse.C === "카카오사용자 3", "1부 명단을 어떤 순서로 넘겨도 같은 이름이다(참여 시각으로 센다)");
}
{
  const yes = ["카카오사용자", "카카오사용자 2", "카카오 사용자 12", "구성원", "구성원3", "관리자", "이전 구성원", "이전 구성원 2", "나간 구성원", "미지정", "사용자", "가계부사용자 3", "USER", "unknown", "내", "나", "카카오사용자(나간 구성원)", "서연(나간 구성원)", "아빠 (나간 구성원)", " ", ""];
  const no = ["민지", "카카오", "사용자님", "구성원들", "관리자님", "아빠", "Bin", "나나", "내사랑", "미지정이", "카카오사용자님", "user1a", "나간사람", "서연(나간)"];
  const wrongYes = yes.filter((name) => !rows.isDefaultMemberNameShapeV229152(name));
  const wrongNo = no.filter((name) => rows.isDefaultMemberNameShapeV229152(name));
  ok(!wrongYes.length && !wrongNo.length, `1부 기본 이름 꼴 판정(맞는 꼴 ${yes.length}·아닌 꼴 ${no.length} — 틀린 것 ${JSON.stringify([wrongYes, wrongNo])})`);
  ok(rows.usableMemberAliasV229152(" 아빠 ") === "아빠" && rows.usableMemberAliasV229152("카카오사용자 2") === "" && rows.usableMemberAliasV229152(undefined) === "", "1부 쓸 수 있는 별명만 남긴다(앞뒤 공백 제거, 기본 이름 꼴·빈 값은 빈 글)");
}
{
  // 검토 P1-6: 같은 시각에 들어온 사람은 사람 id 순(명단을 읽은 순서와 상관없이) — 이름을 정한 사람도 그 자리를 차지한다.
  const K = "카카오사용자";
  const tie = [member("u-b", K, "", 0), member("u-c", K, "아빠", 0), member("u-a", K, "", 0, "owner")];
  const one = rows.memberNameMap(tie), two = rows.memberNameMap([...tie].reverse());
  ok(JSON.stringify(one) === JSON.stringify(two) && one["u-a"] === "카카오사용자 1" && one["u-b"] === "카카오사용자 2" && one["u-c"] === "아빠", `1부 같은 시각에 들어온 사람은 사람 id 순 — 명단을 어느 순서로 넘겨도 같다(${JSON.stringify(one)} · ${JSON.stringify(two)})`);
  // 검토 P1-5: 예전에 저장된 ‘서연(나간 구성원)’ 별명은 쓰지 않아 나간 사람 ‘서연’ 의 이름과 겹치지 않는다.
  const leftSeo = { user_id: "L", nickname: "서연", base_nickname: "서연", role: "left", created_at: stamp(0) };
  const seoLabels = rows.memberNameMap([leftSeo, member("M", K, "서연(나간 구성원)", 1, "owner"), member("N", K, "", 2)]);
  ok(seoLabels.M === "카카오사용자 1" && seoLabels.N === "카카오사용자 2" && !["M", "N"].some((id) => seoLabels[id].includes("나간 구성원")) && new Set(Object.values(seoLabels)).size === 3, `1부 예전에 저장된 ‘서연(나간 구성원)’ 별명은 쓰지 않아 나간 사람 이름과 겹치지 않는다(${JSON.stringify(seoLabels)})`);
  // 재검토 P1-2: 지금 구성원의 원래 닉네임이 나간 사람의 ‘이름(나간 구성원)’ 과 같아도 실제 송금 제안의 양쪽이 같은 이름이 아니다(별명 저장 막기는 원래
  // 닉네임을 막지 못한다 — 정산 모델이 지금·나간 사람의 이름을 한 번에 겹치지 않게 정한다).
  const settleRows = [{ id: "t-left", type: "expense", amount: 10000, user_id: "L", transaction_date: "2026-11-05", category: "외식" }];
  const seoModel = settle.buildSettlementModel(settleRows, [member("M", "서연(나간 구성원)", "", 1, "owner")], { formerMembers: [leftSeo] });
  const seoTransfer = seoModel.transfers[0] || {};
  ok(seoModel.transfers.length === 1 && seoTransfer.amount === 5000 && seoTransfer.from !== seoTransfer.to && new Set(seoModel.people.map((p) => p.name)).size === seoModel.people.length, `1부 재검토: 송금 제안 양쪽 이름이 겹치지 않는다(${JSON.stringify(seoModel.transfers)})`);
  const plainModel = settle.buildSettlementModel(settleRows, [member("M", "민지", "", 1, "owner")], { formerMembers: [leftSeo] });
  ok(JSON.stringify(plainModel.transfers.map((t) => [t.from, t.to])) === JSON.stringify([["민지", "서연(나간 구성원)"]]), `1부 재검토: 겹치지 않으면 송금 제안 이름은 예전 그대로(${JSON.stringify(plainModel.transfers)})`);
  // 검토 P1-1: 이 판 전 규칙의 이름표(백업 가져오기가 예전 백업을 읽을 때 쓴다) — 저장된 별명 그대로(기본 이름 꼴 포함), 보이는 이름끼리 번호.
  const stored = (m, value) => Object.defineProperty(m, "storedAliasV229152", { value });
  const room = [stored(member("A", K, "아빠", 0, "owner"), "아빠"), stored(member("B", K, "", 1), ""), stored(member("C", K, "", 2), "")];
  // 재검토: 이 판 전 규칙의 이름표는 후보 함수(legacyMemberLabelCandidatesV229152)로 본다 — 시각이 모두 다르면 번호마다 한 사람이다.
  const legacyLabelsOf = (list) => { const out = {}; for (const [label, ids] of rows.legacyMemberLabelCandidatesV229152(list)) if (ids.length === 1) out[ids[0]] = label; return out; };
  const legacyRoom = legacyLabelsOf(room);
  ok(legacyRoom.A === "아빠" && legacyRoom.B === "카카오사용자 1" && legacyRoom.C === "카카오사용자 2", `1부 이 판 전 규칙: 맨 앞 사람이 이름을 정한 방은 뒤 사람이 1·2(${JSON.stringify(legacyRoom)})`);
  const minji = [stored(member("P", "민지", "", 0, "owner"), ""), stored(member("Q", "민지", "", 1), ""), stored(member("R", "민지 1", "카카오사용자", 2), "카카오사용자")];
  const legacyMinji = legacyLabelsOf(minji), nowMinji = rows.memberNameMap(minji);
  ok(legacyMinji.P === "민지 1" && legacyMinji.Q === "민지 2" && legacyMinji.R === "카카오사용자" && nowMinji.R !== "카카오사용자", `1부 이 판 전 규칙은 기본 이름 꼴로 저장된 예전 별명도 그때처럼 쓴다(예전 ${JSON.stringify(legacyMinji)} · 지금 ${JSON.stringify(nowMinji)})`);
}

// ─── 3부(순수 함수). 이름 명령 해석 ───────────────────────────────────────────────────────────
{
  const direct = {
    "이름변경 민지": "민지", "이름 변경 민지": "민지", "이름 민지로 바꿔줘": "민지", "내 이름 민지로 바꿔줘": "민지", "내 이름을 민지로 바꿔줘": "민지",
    "민지로 이름 바꿔줘": "민지", "내 이름은 민지야": "민지", "내 이름은 민지예요": "민지", "닉네임 민지로 변경해줘": "민지", "내 이름 민지": "민지",
    "이름 민지": "민지", "내 이름 민지로 변경": "민지", "나를 민지라고 불러줘": "민지", "민지로 표시해줘": "민지", "내 이름 수정이": "수정이",
    "내 이름 은해": "은해", "내 이름 해원": "해원", "내 이름 소야": "소야", "내 이름 바꿔 민지로": "",
    // 검토: 붙여 쓴 ‘해’ 는 이름의 끝(세 글자 이름도), ‘예요’·‘입니다’ 는 떼고, 영문 이름도 꺼낸다. 부탁 말·이름 자리가 없는 말은 이름이 아니다.
    "내 이름 송은해": "송은해", "내 이름 지해": "지해", "내 이름 알파예요": "알파", "내 이름 Alice": "Alice", "내 이름 Jenny": "Jenny",
    "이름 변경 부탁해요": "", "이름을 바꿔 주세요": "", "이름 좀 바꿔줘": "", "내 이름 송은 해": "송은",
  };
  const wrong = Object.entries(direct).filter(([text, alias]) => flow.parseDirectMemberAliasCommand(text) !== alias).map(([text, alias]) => `${text}→${flow.parseDirectMemberAliasCommand(text)}(기대 ${alias})`);
  ok(!wrong.length, `3부 이름 명령에서 이름을 꺼낸다(${Object.keys(direct).length}문장 — 틀린 것 ${wrong.join(", ")})`);
  const fragments = ["내 이름 바꿔줘", "닉네임 바꿔줘", "내 이름 변경해줘", "내 이름 바꿀래", "내 이름 설정해주세요", "별명 바꿔줘", "내 이름 수정해줘", "표시명 변경해 주세요", "이름 뭐야", "닉네임 알려줘", "내 이름 고쳐줘", "이름 변경 부탁해요", "이름을 바꿔 주세요", "이름 좀 바꿔줘", "내 이름 바꿔 주실래요"];
  const notAsked = fragments.filter((text) => flow.parseDirectMemberAliasCommand(text) !== "" || !flow.isKakaoMemberAliasCommand(text));
  ok(!notAsked.length, `3부 이름 자리가 명령의 일부뿐인 말은 이름으로 받지 않고 이름 바꾸기 명령으로 본다(${fragments.length}문장 — 틀린 것 ${notAsked.join(", ")})`);
  const plain = ["민지", "점심 12000원", "오늘 기록", "정산", "이름표 3000원"];
  const misread = plain.filter((text) => flow.isKakaoMemberAliasCommand(text) || flow.parseDirectMemberAliasCommand(text));
  ok(!misread.length, `3부 이름 명령이 아닌 말은 그대로다(틀린 것 ${misread.join(", ")})`);
  const fragmentTable = { "바꿔줘": true, "변경해줘": true, "설정해주세요": true, "바꿀래": true, "수정": true, "수정해": true, "고쳐": true, "뭐야": true, "부탁해요": true, "부탁드려요": true, "해주세요": true, "해주실래요": true, "수정이": false, "은해": false, "해원": false, "지해": false, "변경희": false, "설하": false, "고은": false, "민지": false, "해주": false, "해주원": false };
  const fragmentWrong = Object.entries(fragmentTable).filter(([text, want]) => flow.isMemberAliasCommandFragmentV229152(text) !== want).map(([text]) => text);
  ok(!fragmentWrong.length, `3부 명령의 일부 판정 — ‘수정’·‘바꿔줘’ 는 명령, ‘수정이’·‘은해’ 는 이름(틀린 것 ${fragmentWrong.join(", ")})`);
  const answers = { "민지로 바꿔줘": "민지", "민지 로 해줘": "민지", "민지 해": "민지", "은해": "은해", "해원": "해원", "지해": "지해", "내 이름 민지로 바꿔줘": "민지", "이름은 민지": "민지", "민지예요": "민지", "준호입니다": "준호", "도윤이에요": "도윤", "소야": "소야", "해주": "해주", "알파예요": "알파", "내 이름 알파예요": "알파", "송은해": "송은해", "Alice": "Alice" };
  const answerWrong = Object.entries(answers).filter(([text, want]) => flow.parseMemberAliasAnswerV229152(text) !== want).map(([text, want]) => `${text}→${flow.parseMemberAliasAnswerV229152(text)}(기대 ${want})`);
  ok(!answerWrong.length, `3부 이름을 묻는 단계의 답에서 이름만 꺼낸다(틀린 것 ${answerWrong.join(", ")})`);
  ok(JSON.stringify(guided.kakaoMemberAliasQuickRepliesV229152("카카오사용자")) === JSON.stringify([["취소", "취소"]]) && JSON.stringify(guided.kakaoMemberAliasQuickRepliesV229152("민지")) === JSON.stringify([["민지", "민지"], ["취소", "취소"]]), "3부 이름을 물을 때 카카오 이름이 기본 이름 꼴이면 그 단추를 두지 않는다");
  ok(guided.kakaoMemberAliasChangedHeadV229152("서연", "변경") === "이 가계부에서 내 이름을 ‘서연’으로 변경했어요." && guided.kakaoMemberAliasChangedHeadV229152("민지", "설정") === "이 가계부에서 내 이름을 ‘민지’로 설정했어요." && guided.kakaoMemberAliasChangedHeadV229152("하늘", "설정") === "이 가계부에서 내 이름을 ‘하늘’로 설정했어요.", "3부 답의 조사는 이름의 받침으로 고른다(‘서연’으로·‘민지’로·ㄹ 받침 ‘하늘’로 — V146:S-2)");
  // 검토 P3: 숫자로 끝나면 읽는 소리대로 — 일·칠·팔(ㄹ 받침)은 ‘로’, 삼·육·영은 ‘으로’, 이·사·오·구는 ‘로’.
  const josaWant = { "민지1": "로", "민지7": "로", "민지8": "로", "민지3": "으로", "민지6": "으로", "민지0": "으로", "민지2": "로", "민지9": "로" };
  const josaWrong = Object.entries(josaWant).filter(([name, want]) => guided.kakaoMemberAliasChangedHeadV229152(name, "변경") !== `이 가계부에서 내 이름을 ‘${name}’${want} 변경했어요.`).map(([name]) => name);
  ok(!josaWrong.length, `3부 숫자로 끝나는 이름의 조사(틀린 것 ${josaWrong.join(", ")})`);
  // 검토: ‘다른 분 이름은 그대로’ 는 저장할 때 견줘 본 결과가 그럴 때만.
  ok(guided.kakaoMemberAliasSavedLineV229152("아빠") === "내가 전에 남긴 기록도 ‘아빠’ 이름으로 보여요. 다른 분 이름은 그대로예요." && guided.kakaoMemberAliasSavedLineV229152("아빠", true) === "내가 전에 남긴 기록도 ‘아빠’ 이름으로 보여요.\n다른 참여자의 이름 뒤 번호도 바뀌었어요.", "3부 다른 분 이름이 바뀌었으면 ‘그대로’ 라고 하지 않는다");
  // 검토: 내 이름 자리의 코드 판정은 실제 초대코드 꼴만(영문 이름은 받는다). 명령어·금액 꼴은 예전처럼 거른다.
  const guardWant = { "Alice": false, "Jenny": false, "May": false, "minji99": false, "MICHELLE": false, "Jennifer": false, "STEPHANIE": false, "민지": false, "첫째": false, "둘째": false, "셋째": false, "다섯째": false, "AB2CD3EF": true, "ABCDEFGH": true, "ab2cd3ef": true, "정산": true, "오늘기록": true, "1번": true, "가족": true, "아니요": true };
  const guardWrong = Object.entries(guardWant).filter(([text, want]) => flow.isUnsafeKakaoMemberAliasInputV229152(text) !== want).map(([text]) => text);
  ok(!guardWrong.length, `3부 내 이름 자리 검사 — 영문 이름은 받고 초대코드 꼴·명령어는 거른다(틀린 것 ${guardWrong.join(", ")})`);
  // 재검토: 부탁 말(‘해주십시오’·‘정해주세요’)은 이름이 아니고, 붙여 쓴 완성된 끝말(‘민지바꿔줘’·‘민지변경해줘’)은 떼며, 존댓말 끝말은 20자로 자르기 전에 뗀다.
  // ‘해주’·‘해주원’·‘정해인’ 은 이름이다. 숫자와 통화 코드만 붙인 값은 금액이다.
  const directAgain = {
    "이름 변경 해주십시오": "", "이름을 정해주세요": "", "이름 정해 줘": "", "내 이름 민지바꿔줘": "민지", "내 이름 민지변경해줘": "민지", "내 이름 민지설정해 주세요": "민지",
    "내 이름 민지바꿀래": "민지", "내 이름 abcdefghijklmnopqrs입니다": "abcdefghijklmnopqrs", "내 이름 은해": "은해", "내 이름 해주": "해주", "내 이름 해주원": "해주원",
    "내 이름 정해인": "정해인", "내 이름 이수정": "이수정",
  };
  const directAgainWrong = Object.entries(directAgain).filter(([text, alias]) => flow.parseDirectMemberAliasCommand(text) !== alias).map(([text, alias]) => `${text}→${flow.parseDirectMemberAliasCommand(text)}(기대 ${alias})`);
  ok(!directAgainWrong.length, `3부 재검토 이름 명령(${Object.keys(directAgain).length}문장 — 틀린 것 ${directAgainWrong.join(", ")})`);
  const requestOnly = ["이름 변경 해주십시오", "이름을 정해주세요", "이름 정해 줘"].filter((text) => !flow.isKakaoMemberAliasCommand(text));
  ok(!requestOnly.length, `3부 재검토: 이름 없는 부탁 말은 이름 바꾸기 명령(이름을 묻는다 — 틀린 것 ${requestOnly.join(", ")})`);
  const answerAgain = { "해주십시오": true, "정해주세요": true, "정해줘": true, "해주": false, "해주원": false, "정해인": false };
  const answerAgainWrong = Object.entries(answerAgain).filter(([text, want]) => flow.isMemberAliasCommandFragmentV229152(flow.parseMemberAliasAnswerV229152(text)) !== want).map(([text]) => `${text}→${flow.parseMemberAliasAnswerV229152(text)}`);
  ok(!answerAgainWrong.length, `3부 재검토: 단계형 답의 부탁 말은 명령의 일부, 이름은 이름(틀린 것 ${answerAgainWrong.join(", ")})`);
  const moneyWant = { "5000KRW": true, "KRW10000": true, "12.5USD": true, "usd 30": true, "10,000 KRW": true, "Alice": false, "KRWkim": false, "minji99": false };
  const moneyWrong = Object.entries(moneyWant).filter(([text, want]) => flow.isUnsafeKakaoMemberAliasInputV229152(text) !== want).map(([text]) => text);
  ok(!moneyWrong.length, `3부 재검토: 숫자와 통화 코드만 붙인 값은 이름이 아니다(틀린 것 ${moneyWrong.join(", ")})`);
}

// ─── 2부. 단톡방 장면 ───────────────────────────────────────────────────────────────────────
await scene("2부 단톡방", async (fx) => {
  const room = key("room"), A = key("A"), B = key("B"), C = key("C");
  await say(fx, "저녁 10만원", { user: A, room });
  await say(fx, "커피 5000원", { user: B, room });
  await say(fx, "택시 3000원", { user: C, room });
  const hid = householdOf(fx, A);
  const ids = { A: userOf(fx, A)?.id, B: userOf(fx, B)?.id, C: userOf(fx, C)?.id };
  const before = await say(fx, "정산", { user: B, room });
  ok(before.lines.includes("• 카카오사용자 3 → 카카오사용자 1: 33,000원") && before.lines.includes("• 카카오사용자 2 → 카카오사용자 1: 31,000원"), `2부 이름을 바꾸기 전 정산(${personLines(before.lines).join(" | ")})`);
  const rename = await say(fx, "내 이름 아빠", { user: A, room });
  ok(rename.text.includes("이 가계부에서 내 이름을 ‘아빠’로 변경했어요.") && rename.text.includes("내가 전에 남긴 기록도 ‘아빠’ 이름으로 보여요. 다른 분 이름은 그대로예요.") && !rename.text.includes("앞으로 내가 기록한"), `2부 이름 답은 실제 동작대로 말한다(${short(rename.text)})`);
  const after = await say(fx, "정산", { user: B, room });
  ok(after.lines.includes("• 카카오사용자 3 → 아빠: 33,000원") && after.lines.includes("• 카카오사용자 2 → 아빠: 31,000원") && !after.text.includes("카카오사용자 1"), `2부 맨 앞 사람이 이름을 바꾼 뒤 정산: 받는 사람은 ‘아빠’, 보내는 사람 번호는 그대로(${personLines(after.lines).join(" | ")})`);
  const saveB = await say(fx, "점심 7000원", { user: B, room });
  // V22.9.179(답 줄이기): 단톡방 저장 답의 지출자는 ‘지출자: 이름’ 줄 대신 기록 줄 끝 ‘ (이름)’ 이다(설계서 3절)
  ok(saveB.lines[0].endsWith(" (카카오사용자 2) · 💸 지출 저장했어요") && !saveB.text.includes("지출자:"), `2부 뒤 사람의 저장 답 지출자는 예전 번호 그대로(${short(saveB.text, 200)})`);
  const summary = await say(fx, "이번달요약", { user: C, room });
  const people = personLines(summary.lines).join(" | ");
  ok(people.includes("• 아빠:") && people.includes("• 카카오사용자 2:") && people.includes("• 카카오사용자 3:") && !people.includes("카카오사용자 1"), `2부 요약의 사람별 줄(${people})`);
  const today = await say(fx, "오늘 기록", { user: C, room });
  // V22.9.179(답 줄이기): 기록 줄 새 꼴(분류가 메모와 같은 ‘택시’ 는 한 번만)
  ok(today.text.includes("저녁 · 100,000원 · 외식 (아빠)") && today.text.includes("커피 · 5,000원 · 카페/간식 (카카오사용자 2)") && today.text.includes("택시 · 3,000원 (카카오사용자 3)"), `2부 오늘 기록의 지출자 이름(${short(today.text, 300)})`);
  await say(fx, "수정 02번", { user: C, room });
  const spenderMenu = await say(fx, "6", { user: C, room });
  ok(spenderMenu.text.includes("아빠") && spenderMenu.text.includes("카카오사용자 2") && spenderMenu.text.includes("카카오사용자 3") && !spenderMenu.text.includes("카카오사용자 1"), `2부 카카오 지출자 고르기의 이름(${short(spenderMenu.text, 300)})`);
  await say(fx, "취소", { user: C, room });
  const cookieA = await fx.cookieFor(ids.A);
  const home = await page(fx, `/app?household_id=${hid}&month=2026-11`, { cookie: cookieA });
  const options = [...new Set([...home.html.matchAll(/<option value="[^"]*"[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]).filter((t) => /아빠|카카오사용자/.test(t)))];
  ok(home.status === 200 && JSON.stringify(options) === JSON.stringify(["아빠 (소유자)", "카카오사용자 2 (구성원)", "카카오사용자 3 (구성원)"]) && !home.html.includes("카카오사용자 1"), `2부 웹 홈의 지출자 고르기·기록 이름(${home.status} ${JSON.stringify(options)})`);
  const { ctx } = CTX();
  const csvResponse = await app.fetch(new Request(`${BASE}/my/backup.csv?household_id=${hid}&month=2026-11&range=all`, { headers: { cookie: cookieA } }), fx.env, ctx);
  const csv = (await csvResponse.text()).replace(/^﻿/, "").split("\r\n").slice(1).filter(Boolean);
  const spenderOf = (memo) => csv.find((line) => line.split(",")[4] === memo)?.split(",")[6];
  ok(spenderOf("저녁") === "아빠" && spenderOf("커피") === "카카오사용자 2" && spenderOf("택시") === "카카오사용자 3" && spenderOf("점심") === "카카오사용자 2", `2부 백업 CSV 의 지출자 칸(${csv.map((line) => line.split(",").slice(4, 7).join("/")).join(" | ")})`);
  // 같은 가계부의 다른 사람 이름·기본 이름 꼴은 저장하지 않는다.
  const dup = await say(fx, "내 이름 아빠", { user: B, room });
  ok(dup.text.startsWith("‘아빠’ 이름은 이 가계부의 다른 분이 쓰고 있어서 바꾸지 않았어요.\n다른 이름을 입력해 주세요.") && aliasesOf(fx, hid)[ids.B] === undefined, `2부 다른 분이 쓰는 이름은 저장하지 않고 다시 묻는다(${short(dup.text)})`);
  const shaped = await say(fx, "카카오사용자 3", { user: B, room });
  ok(shaped.text.startsWith("‘카카오사용자 3’ 이름은 기본 이름(카카오사용자·구성원 등)이나 ‘(나간 구성원)’ 이 붙은 이름과 헷갈려서 쓸 수 없어요.\n다른 이름을 입력해 주세요.") && aliasesOf(fx, hid)[ids.B] === undefined, `2부 이어서 보낸 기본 이름 꼴도 저장하지 않고 한 번 더 묻는다(${short(shaped.text)})`);
  const digits = await say(fx, "아빠2", { user: B, room });
  ok(digits.text.startsWith("‘아빠2’ 이름은 이 가계부의 다른 분이 쓰고 있어서 바꾸지 않았어요.") && digits.text.includes("이름 설정을 멈췄어요.") && aliasesOf(fx, hid)[ids.B] === undefined, `2부 다른 분 이름에 숫자만 붙인 이름도 거르고, 두 번째로 거르면 그 이유와 함께 멈춘다(${short(digits.text)})`);
  const named = await say(fx, "내 이름 엄마", { user: B, room });
  ok(named.text.includes("‘엄마’로 변경했어요") && aliasesOf(fx, hid)[ids.B] === "엄마", `2부 겹치지 않는 이름은 그대로 바꾼다(${short(named.text)})`);
  // 낸 돈: 아빠 100,000 · 엄마(B) 커피 5,000 + 점심 7,000 · 셋째 3,000 → 한 사람 몫 38,333.33…
  const final = await say(fx, "정산", { user: C, room });
  ok(final.lines.includes("• 카카오사용자 3 → 아빠: 35,334원") && final.lines.includes("• 엄마 → 아빠: 26,333원"), `2부 두 사람이 이름을 정한 뒤에도 셋째는 ‘카카오사용자 3’(${personLines(final.lines).join(" | ")})`);
  // 기본 이름 꼴로 저장된 예전 별명(이 판 전에 저장된 값)은 없는 것으로 본다 — 그 사람은 자기 번호로 보인다.
  putSetting(fx, `member_aliases:${hid}`, JSON.stringify({ ...aliasesOf(fx, hid), [ids.C]: "카카오사용자 1" }));
  resetIsolateState();
  const legacy = await say(fx, "정산", { user: C, room });
  ok(aliasesOf(fx, hid)[ids.C] === "카카오사용자 1" && legacy.lines.includes("• 카카오사용자 3 → 아빠: 35,334원") && !legacy.text.includes("카카오사용자 1"), `2부 예전에 저장된 기본 이름 꼴 별명(‘카카오사용자 1’)은 쓰지 않는다(${personLines(legacy.lines).join(" | ")})`);
  const legacySave = await say(fx, "간식 2000원", { user: C, room });
  // V22.9.179(답 줄이기): 단톡방 저장 답의 지출자는 ‘지출자: 이름’ 줄 대신 기록 줄 끝 ‘ (이름)’ 이다(설계서 3절)
  ok(legacySave.lines[0].endsWith(" (카카오사용자 3) · 💸 지출 저장했어요") && !legacySave.text.includes("지출자:"), `2부 그 사람의 저장 답 지출자도 자기 번호(${short(legacySave.text, 200)})`);
});

// 검토: 이 판 전에는 둘이 같은 별명을 저장할 수 있었다 — 저장 답도 요약·정산과 같은 번호, 그중 한 사람이 이름을 바꾸면 ‘그대로’ 라고 하지 않는다.
await scene("2부 옛 겹친 별명", async (fx) => {
  const room = key("room-dup"), A = key("A-dup"), B = key("B-dup"), C = key("C-dup");
  await say(fx, "저녁 10만원", { user: A, room });
  await say(fx, "커피 5000원", { user: B, room });
  await say(fx, "택시 3000원", { user: C, room });
  const hid = householdOf(fx, A);
  const ids = { A: userOf(fx, A)?.id, B: userOf(fx, B)?.id, C: userOf(fx, C)?.id };
  putSetting(fx, `member_aliases:${hid}`, JSON.stringify({ [ids.A]: "민지", [ids.B]: "민지" }));
  resetIsolateState();
  const saveBefore = await say(fx, "점심 7000원", { user: B, room });
  // V22.9.179(답 줄이기): 단톡방 저장 답의 지출자는 ‘지출자: 이름’ 줄 대신 기록 줄 끝 ‘ (이름)’ 이다(설계서 3절)
  ok(saveBefore.lines[0].endsWith(" (민지 2) · 💸 지출 저장했어요") && !saveBefore.text.includes("지출자:"), `2부 예전에 겹치게 저장된 별명: 저장 답의 지출자도 요약·정산과 같은 번호(${short(saveBefore.text, 200)})`);
  const rename = await say(fx, "내 이름 아빠", { user: A, room });
  ok(rename.text.includes("‘아빠’로 변경했어요") && rename.text.includes("다른 참여자의 이름 뒤 번호도 바뀌었어요.") && !rename.text.includes("다른 분 이름은 그대로예요."), `2부 그중 한 사람이 이름을 바꾸면 ‘다른 분 이름은 그대로’ 라고 하지 않는다(${short(rename.text, 200)})`);
  const saveAfter = await say(fx, "간식 2000원", { user: B, room });
  // V22.9.179(답 줄이기): 단톡방 저장 답의 지출자는 ‘지출자: 이름’ 줄 대신 기록 줄 끝 ‘ (이름)’ 이다(설계서 3절)
  ok(saveAfter.lines[0].endsWith(" (민지) · 💸 지출 저장했어요") && !saveAfter.text.includes("지출자:"), `2부 그 뒤 다른 사람의 저장 답 지출자는 번호 없는 ‘민지’(${short(saveAfter.text, 200)})`);
  const plainRename = await say(fx, "내 이름 막내", { user: C, room });
  ok(plainRename.text.includes("‘막내’로 변경했어요") && plainRename.text.includes("다른 분 이름은 그대로예요."), `2부 다른 사람 이름이 그대로면 그렇게 말한다(${short(plainRename.text, 200)})`);
  // 단계형(이름설정 → 이름)도 같은 안내다 — 예전에 겹치게 저장된 별명을 다시 두고 그중 한 사람이 단계형으로 바꾼다.
  putSetting(fx, `member_aliases:${hid}`, JSON.stringify({ [ids.A]: "아빠", [ids.B]: "민지", [ids.C]: "민지" }));
  resetIsolateState();
  await say(fx, "이름설정", { user: C, room });
  const guidedRename = await say(fx, "꼬마", { user: C, room });
  ok(guidedRename.text.includes("‘꼬마’로 설정했어요") && guidedRename.text.includes("다른 참여자의 이름 뒤 번호도 바뀌었어요.") && aliasesOf(fx, hid)[ids.C] === "꼬마", `2부 단계형 이름 설정도 다른 분 번호가 바뀌면 그렇게 말한다(${short(guidedRename.text, 200)})`);
});

// 검토 P1-6: 같은 시각에 들어온 사람의 번호는 사람 id 순 — 카카오 지출자 고르기에서 고른 번호가 저장된 사람까지 맞고, 웹 홈과 같고, 명단 순서가 바뀌어도 같다.
await scene("2부 같은 시각", async (fx) => {
  const room = key("room-tie"), A = key("A-tie"), B = key("B-tie"), C = key("C-tie");
  await say(fx, "저녁 10만원", { user: A, room });
  await say(fx, "커피 5000원", { user: B, room });
  await say(fx, "택시 3000원", { user: C, room });
  const hid = householdOf(fx, A);
  const ids = { A: userOf(fx, A)?.id, B: userOf(fx, B)?.id, C: userOf(fx, C)?.id };
  const SAME = "2026-11-20T01:00:00.000Z";
  for (const row of fx.db.household_members) if (row.household_id === hid) row.created_at = SAME;
  for (const user of fx.db.users) if (Object.values(ids).includes(user.id)) user.created_at = SAME;
  await say(fx, "내 이름 아빠", { user: A, room });
  const sorted = [ids.A, ids.B, ids.C].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  const want = Object.fromEntries([ids.A, ids.B, ids.C].map((id) => [id, id === ids.A ? "아빠" : `카카오사용자 ${sorted.indexOf(id) + 1}`]));
  const menuOf = async () => {
    await say(fx, "수정 02번", { user: A, room });
    const menu = await say(fx, "6", { user: A, room });
    return { text: menu.text, numbers: Object.fromEntries([...menu.text.matchAll(/(\d+)\. (.+?)(?=\s{2}\d+\. |\n|$)/g)].map((m) => [m[2].trim(), m[1]])) };
  };
  const coffee = () => fx.db.transactions.find((row) => row.household_id === hid && row.memo === "커피");
  const first = await menuOf();
  const pickC = await say(fx, first.numbers[want[ids.C]] || "9", { user: A, room });
  const movedToC = coffee()?.user_id === ids.C;
  const second = await menuOf();
  await say(fx, second.numbers[want[ids.B]] || "9", { user: A, room });
  ok(movedToC && coffee()?.user_id === ids.B && first.numbers[want[ids.B]] && first.numbers[want[ids.C]], `2부 같은 시각에 들어온 두 사람: 지출자 고르기에서 고른 번호의 이름이 저장된 사람과 맞다(${short(first.text, 160)} · ${short(pickC.text, 80)})`);
  const cookieA = await fx.cookieFor(ids.A);
  const optionMap = async () => {
    const home = await page(fx, `/app?household_id=${hid}&month=2026-11`, { cookie: cookieA });
    return Object.fromEntries([...home.html.matchAll(/<option value="([^"]+)"[^>]*>([^<]*) \((?:소유자|구성원|관리자)\)<\/option>/g)].filter((m) => Object.values(ids).includes(m[1])).map((m) => [m[1], m[2]]));
  };
  const webBefore = await optionMap();
  ok(JSON.stringify(Object.keys(want).sort().map((id) => webBefore[id])) === JSON.stringify(Object.keys(want).sort().map((id) => want[id])), `2부 웹 홈의 지출자 이름도 사람 id 순 번호(${JSON.stringify(webBefore)} · 기대 ${JSON.stringify(want)})`);
  fx.db.household_members.reverse();
  fx.db.users.reverse();
  resetIsolateState();
  const reversedMenu = await menuOf();
  await say(fx, "취소", { user: A, room });
  const webAfter = await optionMap();
  ok(reversedMenu.text === first.text && JSON.stringify(webAfter) === JSON.stringify(webBefore), `2부 명단을 읽는 순서가 바뀌어도 카카오·웹 번호가 같다(${short(reversedMenu.text, 160)} · ${JSON.stringify(webAfter)})`);
});

// ─── 3부(대화). 이름 명령 ──────────────────────────────────────────────────────────────────
await scene("3부 이름 명령", async (fx) => {
  for (const text of ["내 이름 바꿔줘", "닉네임 바꿔줘", "내 이름 변경해줘", "내 이름 바꿀래", "내 이름 설정해주세요", "별명 바꿔줘"]) {
    const before = JSON.stringify(aliasesOf(fx, "house-home"));
    const reply = await say(fx, text);
    ok(JSON.stringify(aliasesOf(fx, "house-home")) === before && reply.text.startsWith("가계부에서 표시할 내 이름을 입력해 주세요."), `3부 ‘${text}’ 는 이름으로 저장하지 않고 이름을 묻는다(${short(reply.text, 80)})`);
    await say(fx, "취소");
  }
  // 이름 자리에 명령어가 오면(바로 저장하는 길도 단계형과 같은 이름 검사) 저장하지 않고 이름을 묻는다 — 예전에는 그대로 이름이 됐다.
  for (const text of ["내 이름 정산", "이름변경 오늘기록"]) {
    const before = JSON.stringify(aliasesOf(fx, "house-home"));
    const reply = await say(fx, text);
    ok(JSON.stringify(aliasesOf(fx, "house-home")) === before && reply.text.startsWith("가계부에서 표시할 내 이름을 입력해 주세요."), `3부 ‘${text}’ 처럼 이름 자리에 명령어가 오면 저장하지 않고 이름을 묻는다(${short(reply.text, 80)})`);
    await say(fx, "취소");
  }
  for (const [text, alias, head] of [["이름변경 하늘", "하늘", "‘하늘’로 변경했어요"], ["이름 바다로 바꿔줘", "바다", "‘바다’로 변경했어요"], ["내 이름 구름으로 바꿔줘", "구름", "‘구름’으로 변경했어요"], ["별빛으로 이름 바꿔줘", "별빛", "‘별빛’으로 변경했어요"], ["내 이름은 서연이야", "서연", "‘서연’으로 변경했어요"], ["닉네임 도윤으로 변경해줘", "도윤", "‘도윤’으로 변경했어요"], ["내 이름 은해", "은해", "‘은해’로 변경했어요"]]) {
    const reply = await say(fx, text);
    ok(aliasesOf(fx, "house-home")["user-bin"] === alias && reply.text.includes(head) && reply.text.includes(`내가 전에 남긴 기록도 ‘${alias}’ 이름으로 보여요.`), `3부 ‘${text}’ 는 이름을 ‘${alias}’ 로 바로 바꾼다(${short(reply.text, 120)})`);
  }
  await say(fx, "내 이름 바꿔줘");
  const answered = await say(fx, "민지로 바꿔줘");
  ok(aliasesOf(fx, "house-home")["user-bin"] === "민지" && answered.text.startsWith("✅ 이 가계부에서 내 이름을 ‘민지’로 설정했어요.") && answered.text.includes("다른 분 이름은 그대로예요."), `3부 이름을 묻는 단계에 ‘민지로 바꿔줘’ 로 답하면 ‘민지’(${short(answered.text, 120)})`);
  await say(fx, "이름설정");
  const politeAnswer = await say(fx, "준호입니다");
  ok(aliasesOf(fx, "house-home")["user-bin"] === "준호" && politeAnswer.text.includes("‘준호’로 설정했어요"), `3부 ‘준호입니다’ 로 답하면 ‘준호’(${short(politeAnswer.text, 100)})`);
  await say(fx, "이름설정");
  const first = await say(fx, "바꿔줘");
  ok(aliasesOf(fx, "house-home")["user-bin"] === "준호" && first.text.startsWith("이름을 2~20자로 입력해 주세요."), `3부 이름을 묻는 단계의 ‘바꿔줘’ 는 이름이 아니다 — 다시 묻는다(${short(first.text, 80)})`);
  const second = await say(fx, "변경해줘");
  ok(aliasesOf(fx, "house-home")["user-bin"] === "준호" && second.text.startsWith("이름 설정을 멈췄어요."), `3부 두 번째에도 명령의 일부면 멈춘다(${short(second.text, 80)})`);
  // 1:1 에서도 같은 가계부의 다른 참여자(user-wifi) 이름은 거른다 — 대소문자만 다른 이름도.
  putSetting(fx, "member_aliases:house-home", JSON.stringify({ ...aliasesOf(fx, "house-home"), "user-wifi": "와이파이" }));
  const taken = await say(fx, "내 이름 와이파이");
  ok(aliasesOf(fx, "house-home")["user-bin"] === "준호" && taken.text.startsWith("‘와이파이’ 이름은 이 가계부의 다른 분이 쓰고 있어서 바꾸지 않았어요.\n다른 이름을 입력해 주세요."), `3부 1:1 에서도 같은 가계부의 다른 참여자 이름은 저장하지 않고 다시 묻는다(${short(taken.text, 100)})`);
  await say(fx, "취소");
  putSetting(fx, "member_aliases:house-home", JSON.stringify({ ...aliasesOf(fx, "house-home"), "user-wifi": "Wifi" }));
  const caseTaken = await say(fx, "내 이름 WIFI");
  ok(aliasesOf(fx, "house-home")["user-bin"] === "준호" && caseTaken.text.startsWith("‘WIFI’ 이름은 이 가계부의 다른 분이 쓰고 있어서"), `3부 대소문자만 다른 다른 참여자 이름도 거른다(${short(caseTaken.text, 100)})`);
  await say(fx, "취소");
  // 검토 P2: 열린 이름 흐름에 명령째 보낸 답도 그 흐름이 받는다 — 다른 분이 쓰는 이름을 두 번 보내면 멈춘다(예전에는 매번 처음부터 다시 물었다).
  await say(fx, "이름설정");
  const takenOnce = await say(fx, "내 이름 wifi");
  const takenTwice = await say(fx, "내 이름 wifi");
  ok(takenOnce.text.startsWith("‘wifi’ 이름은 이 가계부의 다른 분이 쓰고 있어서") && takenOnce.text.includes("다른 이름을 입력해 주세요.") && takenTwice.text.includes("이름 설정을 멈췄어요.") && aliasesOf(fx, "house-home")["user-bin"] === "준호", `3부 열린 이름 흐름에 같은 거절 이름을 두 번 보내면 멈춘다(${short(takenOnce.text, 60)} · ${short(takenTwice.text, 80)})`);
  // 검토 P2: 단계형 답과 바로 바꾸기의 결과가 같다(‘…예요’ 를 뗀다).
  await say(fx, "이름설정");
  const politeFlow = await say(fx, "내 이름 알파예요");
  const flowAlias = aliasesOf(fx, "house-home")["user-bin"];
  const politeDirect = await say(fx, "내 이름 베타예요");
  ok(flowAlias === "알파" && politeFlow.text.includes("‘알파’로 설정했어요") && aliasesOf(fx, "house-home")["user-bin"] === "베타" && politeDirect.text.includes("‘베타’로 변경했어요"), `3부 ‘내 이름 알파예요’ 는 단계형·바로 바꾸기 모두 ‘알파’(${flowAlias} · ${short(politeDirect.text, 80)})`);
  // 검토 P2: 부탁 말·이름 자리가 없는 말은 이름으로 저장하지 않고 이름을 묻는다.
  for (const text of ["이름 변경 부탁해요", "이름을 바꿔 주세요"]) {
    const before = JSON.stringify(aliasesOf(fx, "house-home"));
    const reply = await say(fx, text);
    ok(JSON.stringify(aliasesOf(fx, "house-home")) === before && reply.text.startsWith("가계부에서 표시할 내 이름을 입력해 주세요."), `3부 ‘${text}’ 는 이름을 묻는다(${short(reply.text, 80)})`);
    await say(fx, "취소");
  }
  // 검토 P2: ‘해주’ 는 이름이고, 붙여 쓴 ‘해’ 로 끝나는 이름·영문 이름도 그대로 받는다.
  await say(fx, "이름설정");
  const haeju = await say(fx, "해주");
  const haejuAlias = aliasesOf(fx, "house-home")["user-bin"];
  const eunhae = await say(fx, "내 이름 송은해");
  const eunhaeAlias = aliasesOf(fx, "house-home")["user-bin"];
  const alice = await say(fx, "내 이름 Alice");
  ok(haejuAlias === "해주" && haeju.text.includes("‘해주’로 설정했어요") && eunhaeAlias === "송은해" && eunhae.text.includes("‘송은해’로 변경했어요") && aliasesOf(fx, "house-home")["user-bin"] === "Alice" && alice.text.includes("‘Alice’로 변경했어요"), `3부 ‘해주’·‘송은해’·‘Alice’ 는 그대로 이름(${[haejuAlias, eunhaeAlias, aliasesOf(fx, "house-home")["user-bin"]].join("/")})`);
  // ‘둘째’ 같은 가족 별명은 바로 바꾸기·단계형 모두 이름이다(앞 판의 바로 바꾸기와 같다 — 가계부 종류 고르기 말이지만 이름 자리에서는 이름).
  const secondName = await say(fx, "내 이름 둘째");
  const secondAlias = aliasesOf(fx, "house-home")["user-bin"];
  await say(fx, "이름설정");
  const third = await say(fx, "셋째");
  ok(secondAlias === "둘째" && secondName.text.includes("‘둘째’로 변경했어요") && aliasesOf(fx, "house-home")["user-bin"] === "셋째" && third.text.includes("‘셋째’로 설정했어요"), `3부 ‘둘째’·‘셋째’ 같은가족 별명은 바로 바꾸기·단계형 모두 이름(${secondAlias} · ${short(third.text, 80)})`);
  // 재검토: 숫자와 통화 코드만 붙인 값은 바로 바꾸기·단계형 모두 이름으로 저장하지 않는다.
  {
    const before = JSON.stringify(aliasesOf(fx, "house-home"));
    const direct = await say(fx, "내 이름 5000KRW");
    const step = await say(fx, "KRW10000");
    await say(fx, "취소");
    ok(JSON.stringify(aliasesOf(fx, "house-home")) === before && direct.text.startsWith("가계부에서 표시할 내 이름을 입력해 주세요.") && step.text.startsWith("이름을 2~20자로 입력해 주세요."), `3부 재검토: ‘5000KRW’·‘KRW10000’ 은 이름이 아니다(${short(direct.text, 50)} · ${short(step.text, 50)})`);
  }
  // 재검토 P1-3: 이 가계부의 초대코드와 같은 이름(대소문자·붙임표 무시 — 참여 길과 같게)은 저장하지 않고, 답에 코드를 되풀이하지 않는다.
  {
    fx.db.households.find((row) => row.id === "house-home").invite_code = "ABCDEFGH";
    resetIsolateState();
    const before = JSON.stringify(aliasesOf(fx, "house-home"));
    const direct = await say(fx, "내 이름 abcdefgh");
    await say(fx, "취소");
    await say(fx, "이름설정");
    const step = await say(fx, "Abcdefgh");
    await say(fx, "취소");
    const web = await post(fx, "/my/setup/me", { household_id: "house-home", month: "2026-11", display_name: "abcd-efgh" });
    ok(JSON.stringify(aliasesOf(fx, "house-home")) === before && direct.text.startsWith("보내 주신 이름은 이 가계부의 초대코드와 같아서 쓸 수 없어요.\n다른 이름을 입력해 주세요.") && step.text.startsWith("보내 주신 이름은 이 가계부의 초대코드와 같아서 쓸 수 없어요.") && ![direct.text, step.text].some((text) => /abcdefgh/i.test(text)) && web.decoded.includes("err=member_alias_invite_code"), `3부 재검토: 초대코드와 같은 이름은 저장하지 않는다(${short(direct.text, 60)} · ${short(step.text, 60)} · ${web.decoded})`);
    const aliceWeb = await post(fx, "/my/setup/me", { household_id: "house-home", month: "2026-11", display_name: "Alice" });
    ok(aliasesOf(fx, "house-home")["user-bin"] === "Alice" && aliceWeb.decoded.includes("msg="), `3부 재검토: 초대코드가 아닌 영문 이름은 그대로 받는다(${aliceWeb.decoded})`);
  }
  // 재검토 P2: 열린 이름 흐름에서 이름 없는 바꾸기 요청을 되풀이하면 다시 묻는 횟수가 이어진다(두 번째에 멈춘다). 메뉴 명령 ‘이름설정’ 은 처음부터 다시 묻는다.
  {
    const first = await say(fx, "이름설정");
    const once = await say(fx, "내 이름 바꿔줘");
    const twice = await say(fx, "내 이름 바꿔줘");
    ok(first.text.startsWith("가계부에서 표시할 내 이름을 입력해 주세요.") && once.text.startsWith("이름을 2~20자로 입력해 주세요.") && twice.text.startsWith("이름 설정을 멈췄어요."), `3부 재검토: 이름 없는 요청을 되풀이하면 두 번째에 멈춘다(${short(once.text, 40)} · ${short(twice.text, 40)})`);
    await say(fx, "이름설정");
    const restart = await say(fx, "이름설정");
    await say(fx, "취소");
    ok(restart.text.startsWith("가계부에서 표시할 내 이름을 입력해 주세요."), `3부 재검토: 열린 흐름에서 ‘이름설정’ 은 처음 질문(${short(restart.text, 50)})`);
  }
});

// ─── 4부. 웹에서 이름 저장 · 저장 함수 · 백업 가져오기 ─────────────────────────────────────────
await scene("4부 웹 이름 저장", async (fx) => {
  const room = key("room4"), A = key("A4"), B = key("B4"), C = key("C4");
  await say(fx, "저녁 10만원", { user: A, room });
  await say(fx, "커피 5000원", { user: B, room });
  await say(fx, "택시 3000원", { user: C, room });
  await say(fx, "내 이름 아빠", { user: A, room });
  const hid = householdOf(fx, A);
  const ids = { A: userOf(fx, A)?.id, B: userOf(fx, B)?.id, C: userOf(fx, C)?.id };
  const cookieA = await fx.cookieFor(ids.A);
  // 검토 P2: 참여자 관리 카드 제목은 요약·정산과 같은 이름, 이름 칸은 저장된 별명(없으면 비우고 지금 이름을 흐린 글로).
  const membersPage = await page(fx, `/my/members?household_id=${hid}&month=2026-11`, { cookie: cookieA });
  const cardTitles = [...membersPage.html.matchAll(/<div class="avatar">[^<]*<\/div><div><b>([^<]*)<\/b>/g)].map((m) => m[1]);
  const nameInputs = [...membersPage.html.matchAll(/<input name="nickname" value="([^"]*)" placeholder="([^"]*)"/g)].map((m) => `${m[1]}|${m[2]}`);
  ok(membersPage.status === 200 && JSON.stringify(cardTitles) === JSON.stringify(["아빠", "카카오사용자 2", "카카오사용자 3"]) && JSON.stringify(nameInputs) === JSON.stringify(["아빠|아빠", "|카카오사용자 2", "|카카오사용자 3"]), `4부 참여자 관리 카드 제목·이름 칸(${JSON.stringify(cardTitles)} · ${JSON.stringify(nameInputs)})`);
  // 검토 P1-7: 정산의 비율·인원수·품목별 칸과 환급 미리보기의 수령자도 결과표와 같은 이름(같은 이름 둘이 그대로 보이지 않는다).
  const ratioPage = await page(fx, `/settlement-summary?household_id=${hid}&month=2026-11&mode=ratio`, { cookie: cookieA });
  const ratioNames = [...ratioPage.html.matchAll(/<label class="weight"><span>([^<]*)<\/span>/g)].map((m) => m[1]);
  const itemPage = await page(fx, `/settlement-summary?household_id=${hid}&month=2026-11&mode=item`, { cookie: cookieA });
  const itemNames = [...new Set([...itemPage.html.matchAll(/name="item_[^"]*"[^>]*\/> ([^<]*)<\/label>/g)].map((m) => m[1]))];
  const refundPage = await page(fx, `/settlement-summary?refund_preview=1&household_id=${hid}&month=2026-11`, { cookie: cookieA });
  const recipientNames = [...(refundPage.html.match(/<select name="recipient_user_id"[\s\S]*?<\/select>/)?.[0] || "").matchAll(/<option value="[^"]+"[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);
  const three = JSON.stringify(["아빠", "카카오사용자 2", "카카오사용자 3"]);
  ok(JSON.stringify(ratioNames) === three && JSON.stringify(itemNames) === three && JSON.stringify(recipientNames) === three, `4부 정산 비율·품목별 칸과 환급 수령자의 이름(${JSON.stringify([ratioNames, itemNames, recipientNames])})`);
  // 재검토(검사 보강): 칸마다 사용자 id 별로 실제 보이는 이름을 대조한다 — 정산 비율 칸, 환급 미리보기의 수령자·부담 비율·품목 참여자, 참여자 관리 카드.
  {
    const want = { [ids.A]: "아빠", [ids.B]: "카카오사용자 2", [ids.C]: "카카오사용자 3" };
    const byId = (pairs) => Object.fromEntries(pairs.filter(([id]) => want[id]));
    const ratioById = byId([...ratioPage.html.matchAll(/<label class="weight"><span>([^<]*)<\/span><input type="number" name="weight_([^"]+)"/g)].map((m) => [m[2], m[1]]));
    const refundWeightById = byId([...refundPage.html.matchAll(/<label>([^<]*) 부담 비율·인원수<input type="number" name="weight_([^"]+)"/g)].map((m) => [m[2], m[1]]));
    const refundItemById = byId([...refundPage.html.matchAll(/<input type="checkbox" name="item_[^"]*" value="([^"]+)"[^>]*\/> ([^<]*)<\/label>/g)].map((m) => [m[1], m[2]]));
    const recipientById = byId([...(refundPage.html.match(/<select name="recipient_user_id"[\s\S]*?<\/select>/)?.[0] || "").matchAll(/<option value="([^"]+)"[^>]*>([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]));
    const cardById = byId(membersPage.html.split('<article class="memberCard">').slice(1).map((chunk) => [chunk.match(/name="user_id" value="([^"]+)"/)?.[1] || "", chunk.match(/<div><b>([^<]*)/)?.[1] || ""]));
    const same = (got) => JSON.stringify(Object.keys(want).sort().map((id) => got[id])) === JSON.stringify(Object.keys(want).sort().map((id) => want[id]));
    ok([ratioById, refundWeightById, refundItemById, recipientById, cardById].every(same), `4부 재검토: 칸마다 사용자 id 별 이름(${JSON.stringify([ratioById, refundWeightById, refundItemById, recipientById, cardById].map((got) => Object.keys(want).sort().map((id) => got[id] || "-")))})`);
  }
  // 검토 P3: 내 설정의 빈 이름은 ‘입력’, 기본 이름 꼴(‘카카오사용자’ 포함)은 공통 검사의 이유.
  const setupEmpty = await post(fx, "/my/setup/me", { household_id: hid, month: "2026-11", display_name: "" }, { cookie: cookieA });
  const setupDefault = await post(fx, "/my/setup/me", { household_id: hid, month: "2026-11", display_name: "카카오사용자" }, { cookie: cookieA });
  ok(setupEmpty.decoded.includes("err=display_name_required") && setupDefault.decoded.includes("err=member_alias_default_name") && aliasesOf(fx, hid)[ids.A] === "아빠", `4부 내 설정: 빈 이름과 기본 이름 꼴은 다른 이유(${setupEmpty.decoded} · ${setupDefault.decoded})`);
  const setupSelf = await post(fx, "/my/setup/me", { household_id: hid, month: "2026-11", display_name: "아빠" }, { cookie: cookieA });
  ok(setupSelf.decoded.includes("msg=member_alias_updated") && aliasesOf(fx, hid)[ids.A] === "아빠", `4부 내 설정: 자기 이름을 그대로 다시 저장하는 것은 겹침이 아니다(${setupSelf.decoded})`);
  const cookieB = await fx.cookieFor(ids.B);
  const setupDup = await post(fx, "/my/setup/me", { household_id: hid, month: "2026-11", display_name: "아빠" }, { cookie: cookieB });
  const dupText = (await page(fx, setupDup.location, { cookie: cookieB })).html.match(/class="(?:error|err)[^"]*"[^>]*>([^<]*)</)?.[1] || "";
  ok(setupDup.decoded.includes("err=member_alias_taken") && dupText === "같은 가계부의 다른 분이 이미 쓰는 이름이에요. 다른 이름을 적어 주세요." && aliasesOf(fx, hid)[ids.B] === undefined, `4부 내 설정: 다른 분이 쓰는 이름은 저장하지 않고 이유를 보인다(${setupDup.decoded} · ${dupText})`);
  const setupShape = await post(fx, "/my/setup/me", { household_id: hid, month: "2026-11", display_name: "구성원 7" }, { cookie: cookieB });
  const shapeText = (await page(fx, setupShape.location, { cookie: cookieB })).html.match(/class="(?:error|err)[^"]*"[^>]*>([^<]*)</)?.[1] || "";
  ok(setupShape.decoded.includes("err=member_alias_default_name") && shapeText.startsWith("‘카카오사용자 2’·‘구성원’ 같은 기본 이름이나 ‘(나간 구성원)’ 이 붙은 이름은") && aliasesOf(fx, hid)[ids.B] === undefined, `4부 내 설정: 기본 이름 꼴은 저장하지 않고 이유를 보인다(${setupShape.decoded} · ${shapeText})`);
  const setupOk = await post(fx, "/my/setup/me", { household_id: hid, month: "2026-11", display_name: "엄마" }, { cookie: cookieB });
  ok(setupOk.decoded.includes("msg=member_alias_updated") && aliasesOf(fx, hid)[ids.B] === "엄마", `4부 내 설정: 겹치지 않는 이름은 저장한다(${setupOk.decoded})`);
  const nickTaken = await post(fx, "/admin/member/nickname", { household_id: hid, user_id: ids.C, nickname: "엄마" }, { cookie: cookieA });
  const nickPage = await page(fx, nickTaken.location, { cookie: cookieA });
  ok(nickTaken.decoded.includes("err=member_alias_taken") && nickPage.html.includes("같은 가계부의 다른 참여자가 이미 쓰는 이름이라 저장하지 않았습니다.") && aliasesOf(fx, hid)[ids.C] === undefined, `4부 참여자 관리: 다른 참여자 이름은 저장하지 않고 이유를 보인다(${nickTaken.decoded})`);
  const nickShape = await post(fx, "/admin/member/nickname", { household_id: hid, user_id: ids.C, nickname: "카카오사용자" }, { cookie: cookieA });
  ok(nickShape.decoded.includes("err=member_alias_default_name") && (await page(fx, nickShape.location, { cookie: cookieA })).html.includes("같은 기본 이름이나 ‘(나간 구성원)’ 이 붙은 이름은 다른 참여자와 헷갈려 저장하지 않았습니다.") && aliasesOf(fx, hid)[ids.C] === undefined, `4부 참여자 관리: 기본 이름 꼴은 저장하지 않는다(${nickShape.decoded})`);
  const nickOk = await post(fx, "/admin/member/nickname", { household_id: hid, user_id: ids.C, nickname: "막내" }, { cookie: cookieA });
  ok(nickOk.decoded.includes("msg=member_alias_updated") && aliasesOf(fx, hid)[ids.C] === "막내", `4부 참여자 관리: 겹치지 않는 이름은 저장한다(${nickOk.decoded})`);
  // 저장 함수가 이유 코드를 단 오류를 던지고 아무것도 쓰지 않는다.
  const snapshot = JSON.stringify(aliasesOf(fx, hid));
  const codeOf = async (userId, name) => { try { await rows.saveMemberAlias(fx.env, hid, userId, name); return "saved"; } catch (err) { return `${err?.code || err?.message}:${err?.memberAlias || ""}`; } };
  ok(await codeOf(ids.C, "카카오사용자 2") === "member_alias_default_name:카카오사용자 2" && await codeOf(ids.C, "아빠") === "member_alias_taken:아빠" && await codeOf(ids.C, "아 빠") === "member_alias_taken:아 빠" && await codeOf(ids.C, "엄마 3") === "member_alias_taken:엄마 3" && JSON.stringify(aliasesOf(fx, hid)) === snapshot, `4부 saveMemberAlias 는 기본 이름 꼴·다른 사람 이름(공백·숫자만 다른 꼴 포함)을 이유 코드로 거절하고 쓰지 않는다`);
  ok(await codeOf(ids.C, "막내") === "saved" && aliasesOf(fx, hid)[ids.C] === "막내", "4부 자기 이름을 같은 이름으로 다시 저장하는 것은 겹침이 아니다");
  // 가계부 만들기: 기본 이름 꼴의 ‘내 이름’(카카오 이름과 다른 ‘구성원 3’)은 이름표로 저장하지 않고, 이름표 저장 실패 사건도 남기지 않는다.
  if (Array.isArray(globalThis.__AB_OPS_EVENTS)) globalThis.__AB_OPS_EVENTS.length = 0;
  const created = await post(fx, "/my/create", { household_name: "새 모임 가계부", display_name: "구성원 3", month: "2026-11" }, { cookie: cookieB });
  const newHid = fx.db.household_members.filter((m) => m.user_id === ids.B).map((m) => m.household_id).find((id) => id !== hid);
  const createEvents = (globalThis.__AB_OPS_EVENTS || []).map((event) => event.kind);
  ok(created.status === 303 && created.decoded.includes("msg=created") && newHid && aliasesOf(fx, newHid)[ids.B] === undefined && !createEvents.includes("household_create_alias_pending"), `4부 가계부 만들기의 기본 이름 꼴 ‘내 이름’ 은 이름표로 저장하지 않는다(${created.decoded} · 사건 ${createEvents.join(",")})`);
  const createdNamed = await post(fx, "/my/create", { household_name: "둘째 모임 가계부", display_name: "총무", month: "2026-11" }, { cookie: cookieB });
  const namedHid = fx.db.household_members.filter((m) => m.user_id === ids.B).map((m) => m.household_id).find((id) => id !== hid && id !== newHid);
  ok(createdNamed.decoded.includes("msg=created") && namedHid && aliasesOf(fx, namedHid)[ids.B] === "총무", `4부 가계부 만들기의 보통 ‘내 이름’ 은 예전처럼 이름표로 저장한다(${createdNamed.decoded})`);
  // 백업 가져오기: 새 번호 규칙의 번호 붙은 이름(기본 이름이 하나만 남아도 ‘카카오사용자 3’)으로 찾은 행은 확인 후 저장이다.
  putSetting(fx, `member_aliases:${hid}`, JSON.stringify({ [ids.A]: "아빠", [ids.B]: "엄마" }));
  resetIsolateState();
  const preview = await post(fx, "/my/import", { import_action: "preview", household_id: hid, month: "2026-11", csv_text: "날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID\n2026-11-05,지출,3000,외식,가져온 행,,카카오사용자 3,kakao,x-1", skip_duplicates: "1" }, { cookie: cookieA });
  const token = preview.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "";
  const payload = token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) : {};
  const entry = (payload.ready || [])[0];
  ok(entry?.row?.user_id === ids.C && entry.needs_confirmation === true && entry.warnings.some((line) => line.includes("붙인 번호로 찾았습니다")), `4부 백업 가져오기: 기본 이름이 하나만 남아도 번호 붙은 이름(‘카카오사용자 3’)으로 찾은 행은 확인 후 저장(${JSON.stringify(entry ? [entry.row.user_id === ids.C, entry.needs_confirmation, entry.warnings] : payload).slice(0, 240)})`);
});

// 검토 P1-1~3: 이 판 전(V22.9.151)에 내보낸 백업 — 맨 앞 사람이 이름을 바꾼 방에서 그때 B = ‘카카오사용자 1’, C = ‘카카오사용자 2’ 였다(고정 입력).
// 예전 번호와 지금 번호가 다른 사람을 가리키는 행은 지출자를 정하지 않고(확인 필요), 같은 사람을 가리키는 행만 저장 후보다. 저장된 사람 id 까지 본다.
// 재검토 P2: 별명 없는 같은 닉네임 두 사람(‘민지 1’·‘민지 2’)의 이름 칸은 비우고 지금 이름을 흐린 글로 보인다 — 예전에는 둘 다 ‘민지’ 로 채워져(번호는
// 가려진 흐린 글에만) 그대로 저장하면 ‘다른 분이 쓰는 이름’ 으로 거절됐다. 겹치지 않는 닉네임은 예전처럼 채운다.
await scene("4부 같은 닉네임 카드", async (fx) => {
  for (const [id, at, nickname] of [["user-minji-1", stamp(10), "민지"], ["user-minji-2", stamp(11), "민지"], ["user-jisu", stamp(12), "지수"]]) {
    fx.db.users.push({ id, kakao_user_key: `kakao_login:${id}`, nickname, created_at: at });
    fx.db.household_members.push({ household_id: "house-home", user_id: id, role: "member", created_at: at });
  }
  resetIsolateState();
  const html = (await page(fx, "/my/members?household_id=house-home&month=2026-11", { cookie: await fx.cookieFor("user-bin") })).html;
  const cards = Object.fromEntries(html.split('<article class="memberCard">').slice(1).map((chunk) => [chunk.match(/name="user_id" value="([^"]+)"/)?.[1] || "", `${chunk.match(/<div><b>([^<]*)/)?.[1] || ""}|${(chunk.match(/<input name="nickname" value="([^"]*)" placeholder="([^"]*)"/) || []).slice(1).join("|")}`]));
  ok(cards["user-minji-1"] === "민지 1||민지 1" && cards["user-minji-2"] === "민지 2||민지 2" && cards["user-jisu"] === "지수|지수|지수", `4부 재검토: 같은 닉네임 두 사람의 이름 칸(${JSON.stringify([cards["user-minji-1"], cards["user-minji-2"], cards["user-jisu"]])})`);
});

// 백업 가져오기 미리보기(토큰의 저장 후보·처음부터 체크된 행)와, 처음 체크된 행만 그대로 저장하기(사용자가 아무것도 고치지 않고 ‘저장’ 을 누른 경우).
async function importPreview(fx, hid, cookie, csvText) {
  const res = await post(fx, "/my/import", { import_action: "preview", household_id: hid, month: "2026-11", csv_text: csvText, skip_duplicates: "1" }, { cookie });
  const token = res.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "";
  const ready = (token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) : {}).ready || [];
  const checked = [...res.text.matchAll(/<input class="importPick" type="checkbox" name="selected_rows" value="(\d+)"[^>]*>/g)].filter((m) => / checked/.test(m[0])).map((m) => m[1]);
  const byMemo = (memo) => ready.find((item) => item.row?.memo === memo);
  return { status: res.status, text: res.text, token, ready, checked, byMemo, checkedMemos: checked.map((n) => ready.find((item) => String(item.row_number) === n)?.row?.memo || `#${n}`) };
}
async function importCommitChecked(fx, hid, cookie, preview) {
  const values = new URLSearchParams({ import_action: "commit", import_token: preview.token, household_id: hid, month: "2026-11" });
  for (const n of preview.checked) values.append("selected_rows", n);
  return post(fx, "/my/import", values, { cookie });
}

await scene("4부 예전 백업", async (fx) => {
  const room = key("room-bk"), A = key("A-bk"), B = key("B-bk"), C = key("C-bk");
  await say(fx, "저녁 10만원", { user: A, room });
  await say(fx, "커피 5000원", { user: B, room });
  await say(fx, "택시 3000원", { user: C, room });
  await say(fx, "내 이름 아빠", { user: A, room });
  const hid = householdOf(fx, A);
  const ids = { A: userOf(fx, A)?.id, B: userOf(fx, B)?.id, C: userOf(fx, C)?.id };
  // 저장은 UUID 사람 id 만 남긴다(cleanImportedRowsForInsert) — 픽스처의 방 사용자 id(users-N)를 운영처럼 UUID 로 바꿔 저장된 사람 id 까지 본다.
  const UUID = { A: "0152a000-0000-4000-8000-00000000000a", B: "0152b000-0000-4000-8000-00000000000b", C: "0152c000-0000-4000-8000-00000000000c" };
  const remap = new Map(Object.entries(ids).map(([name, id]) => [String(id), UUID[name]]));
  const swap = (value) => remap.get(String(value)) || value;
  for (const user of fx.db.users) user.id = swap(user.id);
  for (const row of fx.db.household_members) row.user_id = swap(row.user_id);
  for (const row of fx.db.transactions) row.user_id = swap(row.user_id);
  putSetting(fx, `member_aliases:${hid}`, JSON.stringify(Object.fromEntries(Object.entries(aliasesOf(fx, hid)).map(([id, name]) => [swap(id), name]))));
  Object.assign(ids, UUID);
  resetIsolateState();
  const cookieA = await fx.cookieFor(ids.A);
  const OLD_CSV = [
    "날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID",
    "2026-11-05,지출,1000,외식,옛 둘째 행,,카카오사용자 1,kakao,",
    "2026-11-05,지출,2000,외식,옛 셋째 행,,카카오사용자 2,kakao,",
    "2026-11-05,지출,3000,외식,아빠 행,,아빠,kakao,",
    "2026-11-05,지출,4000,외식,셋째 번호 행,,카카오사용자 3,kakao,",
  ].join("\n");
  // 참여 시각을 하나씩 다르게 둔다(A·B·C 순 — 같은 시각에 들어온 사람은 아래 ‘4부 같은 시각 예전 백업’ 이 본다).
  const joinAt = { [ids.A]: stamp(0), [ids.B]: stamp(1), [ids.C]: stamp(2) };
  for (const row of fx.db.household_members) if (row.household_id === hid && joinAt[row.user_id]) row.created_at = joinAt[row.user_id];
  resetIsolateState();
  const old = await importPreview(fx, hid, cookieA, OLD_CSV);
  const note = (memo) => (old.byMemo(memo)?.warnings || []).join(" ");
  // 재검토 P2: 파일에 두 규칙에만 있는 이름표가 섞여 있으면(이 판 전 번호 ‘카카오사용자 1’ 과 지금 번호 ‘카카오사용자 3’) 규칙을 알 수 없어 행마다 정한다 —
  // 한쪽 규칙에만 한 사람이 있으면 그 사람으로 찾고, 두 규칙이 다른 사람이면 지금 이름으로 찾되 다른 후보를 알린다. 모두 확인 후 저장(처음에 체크 안 됨).
  ok(old.byMemo("옛 둘째 행")?.row?.user_id === ids.B && old.byMemo("옛 둘째 행").needs_confirmation === true && note("옛 둘째 행").includes("업데이트 전의 이름이라 지금 ‘카카오사용자 2’ 님으로 찾았습니다"), `4부 예전 백업: 이 판 전 번호에만 있는 이름은 그 사람으로 찾고 확인 후 저장(${short(note("옛 둘째 행"))})`);
  ok(old.byMemo("옛 셋째 행")?.row?.user_id === ids.B && old.byMemo("옛 셋째 행").needs_confirmation === true && note("옛 셋째 행").includes("업데이트 전에 내려받은 백업이면 ‘카카오사용자 3’ 님의 기록일 수 있으니"), `4부 예전 백업: 두 규칙이 다른 사람을 가리키면 지금 이름으로 찾되 다른 후보를 알린다(${short(note("옛 셋째 행"))})`);
  ok(old.byMemo("아빠 행")?.row?.user_id === ids.A && old.byMemo("아빠 행").needs_confirmation !== true && old.byMemo("셋째 번호 행")?.row?.user_id === ids.C && old.byMemo("셋째 번호 행").needs_confirmation === true, `4부 예전 백업: 같은 사람을 가리키는 행(${JSON.stringify(old.ready.map((item) => [item.row?.memo, item.row?.user_id, item.needs_confirmation]))})`);
  ok(JSON.stringify(old.checkedMemos) === JSON.stringify(["아빠 행"]), `4부 예전 백업: 확인할 행은 처음에 체크되어 있지 않다(${JSON.stringify(old.checkedMemos)})`);
  const saved = await importCommitChecked(fx, hid, cookieA, old);
  const stored = (memo) => fx.db.transactions.find((row) => row.household_id === hid && row.memo === memo);
  ok(stored("아빠 행")?.user_id === ids.A && !stored("옛 둘째 행") && !stored("옛 셋째 행") && !stored("셋째 번호 행"), `4부 예전 백업: 처음 체크된 행만 그대로 저장하면 확인할 행은 저장되지 않는다(${saved.status} · ${JSON.stringify(["아빠 행", "셋째 번호 행", "옛 둘째 행", "옛 셋째 행"].map((memo) => stored(memo)?.user_id || "-"))})`);
  // 재검토 P2: 이 판 뒤에 내보낸 백업(지금 번호)은 그대로 다시 가져온다 — 지금 규칙에만 있는 이름표(‘카카오사용자 3’)로 파일의 규칙을 알아 세 사람 모두 제
  // 사람으로 찾는다(예전에는 둘째 사람의 ‘카카오사용자 2’ 가 지출자 확인 필요로 빠졌고, 안내대로 고쳐도 같았다). 번호 이름은 V22.9.126 FC-22 대로 확인 후 저장.
  const { ctx: exportCtx } = CTX();
  const exported = (await (await app.fetch(new Request(`${BASE}/my/backup.csv?household_id=${hid}&month=2026-11&range=all`, { headers: { cookie: cookieA } }), fx.env, exportCtx)).text()).replace(/^﻿/, "");
  const exportedSpenders = Object.fromEntries(exported.split("\r\n").slice(1).filter(Boolean).map((line) => [line.split(",")[4], line.split(",")[6]]));
  fx.db.transactions = fx.db.transactions.filter((row) => row.household_id !== hid);
  resetIsolateState();
  const again = await importPreview(fx, hid, cookieA, exported);
  const picked = Object.fromEntries(again.ready.map((item) => [item.row?.memo, item.row?.user_id]));
  ok(exportedSpenders["커피"] === "카카오사용자 2" && exportedSpenders["택시"] === "카카오사용자 3" && picked["저녁"] === ids.A && picked["커피"] === ids.B && picked["택시"] === ids.C && picked["아빠 행"] === ids.A && !again.text.includes("한 분으로 정할 수 없어") && !again.ready.some((item) => item.warnings.some((line) => line.includes("업데이트 전"))), `4부 지금 백업 왕복: 세 사람 모두 제 사람(${JSON.stringify(exportedSpenders)} → ${JSON.stringify(picked)})`);
  const values = new URLSearchParams({ import_action: "commit", import_token: again.token, household_id: hid, month: "2026-11" });
  for (const item of again.ready) values.append("selected_rows", String(item.row_number));
  await post(fx, "/my/import", values, { cookie: cookieA });
  ok(stored("저녁")?.user_id === ids.A && stored("커피")?.user_id === ids.B && stored("택시")?.user_id === ids.C, `4부 지금 백업 왕복: 확인하고 저장하면 지출자 id 그대로(${JSON.stringify(["저녁", "커피", "택시"].map((memo) => stored(memo)?.user_id || "-"))})`);
  // P1-2: 원래 닉네임이 ‘민지’ 인 사람(지금 별명 ‘아빠’)이 있으면, 다른 사람의 별명 ‘민지’ 로 찾은 행은 확인 후 저장이다.
  fx.db.users.find((user) => user.id === ids.A).nickname = "민지";
  putSetting(fx, `member_aliases:${hid}`, JSON.stringify({ [ids.A]: "아빠", [ids.B]: "민지" }));
  resetIsolateState();
  const shared = await post(fx, "/my/import", { import_action: "preview", household_id: hid, month: "2026-11", csv_text: "날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID\n2026-11-06,지출,5000,외식,민지 행,,민지,kakao,old-5", skip_duplicates: "1" }, { cookie: cookieA });
  const sharedToken = shared.text.match(/name="import_token" value="([^"]+)"/)?.[1] || "";
  const sharedEntry = ((sharedToken ? JSON.parse(Buffer.from(sharedToken.split(".")[0], "base64url").toString("utf8")) : {}).ready || [])[0];
  ok(sharedEntry?.row?.user_id === ids.B && sharedEntry.needs_confirmation === true && sharedEntry.warnings.some((line) => line.includes("다른 참여자의 원래 이름과도 같아")), `4부 예전 백업: 다른 사람의 원래 닉네임과 같은 별명으로 찾은 행은 확인 후 저장(${JSON.stringify(sharedEntry ? [sharedEntry.row.user_id === ids.B, sharedEntry.needs_confirmation, sharedEntry.warnings] : null).slice(0, 240)})`);
  // P1-3: 이름(별명)을 읽지 못하면 분석하지 않는다 — 별명 없이 찾아 다른 사람에게 붙이지 않게.
  const restore = intercept(async ({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/accountbook_settings" && url.searchParams.get("key") === `eq.member_aliases:${hid}` ? failure(503) : null));
  let unread;
  try { unread = await post(fx, "/my/import", { import_action: "preview", household_id: hid, month: "2026-11", csv_text: "날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID\n2026-11-06,지출,5000,외식,민지 행,,민지,kakao,old-6", skip_duplicates: "1" }, { cookie: cookieA }); } finally { restore(); }
  ok(unread.status === 503 && unread.text.includes("참여자 이름을 지금 확인하지 못해 분석하지 않았습니다.") && !/name="import_token" value="[^"]+"/.test(unread.text), `4부 예전 백업: 참여자 이름을 읽지 못하면 분석하지 않는다(${unread.status})`);
});

// 재검토 P1-1: 이 판 전 규칙은 같은 시각에 들어온 사람끼리의 순서를 DB 가 돌려준 순서로 정했다 — 그 순서는 알 수 없으니 그때 내보낸 번호 이름은 한 사람으로
// 조용히 정하지 않는다(정하면 확인 후 저장 — 처음에 체크되지 않음). 검토가 만든 꼴: A 의 원래 이름 ‘카카오사용자 1’·옛 별명 ‘카카오사용자’, B 의 원래
// 이름 ‘카카오사용자’, 같은 시각, 그 판이 B·A 순으로 번호를 붙인 백업(‘카카오사용자 1’ = B, ‘카카오사용자 2’ = A). 예전에는 A 로·경고 없이·체크된 채였다.
await scene("4부 같은 시각 예전 백업", async (fx) => {
  const room = key("room-tie"), A = key("A-tie"), B = key("B-tie");
  await say(fx, "저녁 10만원", { user: A, room });
  await say(fx, "커피 5000원", { user: B, room });
  const hid = householdOf(fx, A);
  const UUID = { A: "0152a000-0000-4000-8000-0000000000aa", B: "0152b000-0000-4000-8000-0000000000bb" };
  const remap = new Map([[String(userOf(fx, A)?.id), UUID.A], [String(userOf(fx, B)?.id), UUID.B]]);
  const swap = (value) => remap.get(String(value)) || value;
  for (const user of fx.db.users) user.id = swap(user.id);
  for (const row of fx.db.household_members) row.user_id = swap(row.user_id);
  for (const row of fx.db.transactions) row.user_id = swap(row.user_id);
  fx.db.users.find((user) => user.id === UUID.A).nickname = "카카오사용자 1";
  putSetting(fx, `member_aliases:${hid}`, JSON.stringify({ [UUID.A]: "카카오사용자" }));
  for (const row of fx.db.household_members) if (row.household_id === hid) row.created_at = stamp(5);
  resetIsolateState();
  const cookieA = await fx.cookieFor(UUID.A);
  const head = "날짜,구분,금액,분류,내용,결제수단,지출자,출처,기록ID";
  const stored = (memo) => fx.db.transactions.find((row) => row.household_id === hid && row.memo === memo);
  // 두 줄 모두 — ‘카카오사용자 2’ 는 이 판 전 번호에만 있어 파일이 예전 규칙이고, 그 번호는 같은 시각의 두 사람 가운데 누구인지 모른다.
  const both = await importPreview(fx, hid, cookieA, [head, "2026-11-05,지출,7000,외식,B 의 옛 1번,,카카오사용자 1,kakao,", "2026-11-05,지출,8000,외식,A 의 옛 2번,,카카오사용자 2,kakao,"].join("\n"));
  ok(!both.byMemo("B 의 옛 1번") && !both.byMemo("A 의 옛 2번") && (both.text.match(/한 분으로 정할 수 없어/g) || []).length >= 2 && both.text.includes("‘카카오사용자 1’·‘카카오사용자’ 가운데 한 분"), `4부 같은 시각: 예전 규칙 파일의 번호 이름은 한 사람으로 정하지 않고 후보를 알린다(${JSON.stringify(both.ready.map((item) => [item.row?.memo, item.row?.user_id]))} · ${both.status})`);
  await importCommitChecked(fx, hid, cookieA, both);
  ok(!stored("B 의 옛 1번") && !stored("A 의 옛 2번"), `4부 같은 시각: 처음 체크된 행만 저장하면 아무것도 저장되지 않는다`);
  // 한 줄만 — 파일의 규칙을 알 수 없다. 지금 이름 ‘카카오사용자 1’ 의 A 로 찾되 확인 후 저장이고 다른 후보(B 의 지금 이름 ‘카카오사용자’)를 알린다.
  const one = await importPreview(fx, hid, cookieA, [head, "2026-11-05,지출,7000,외식,B 의 옛 1번,,카카오사용자 1,kakao,"].join("\n"));
  const oneNote = (one.byMemo("B 의 옛 1번")?.warnings || []).join(" ");
  ok(one.byMemo("B 의 옛 1번")?.row?.user_id === UUID.A && one.byMemo("B 의 옛 1번").needs_confirmation === true && one.checked.length === 0 && oneNote.includes("‘카카오사용자’ 님의 기록일 수 있으니"), `4부 같은 시각: 규칙을 모르는 한 줄은 확인 후 저장·다른 후보를 알린다(${short(oneNote)} · 체크 ${JSON.stringify(one.checked)})`);
  await importCommitChecked(fx, hid, cookieA, one);
  ok(!stored("B 의 옛 1번"), `4부 같은 시각: 처음 체크된 행만 저장하면 다른 사람 이름으로 저장되지 않는다`);
  // 후보 함수: 같은 시각·같은 옛 이름의 번호는 두 사람 모두 후보다.
  const candidates = Object.fromEntries([...rows.legacyMemberLabelCandidatesV229152(fx.db.household_members.filter((row) => row.household_id === hid).map((row) => ({ user_id: row.user_id, role: row.role, created_at: row.created_at, base_nickname: fx.db.users.find((user) => user.id === row.user_id)?.nickname, storedAliasV229152: row.user_id === UUID.A ? "카카오사용자" : "" })))].map(([label, list]) => [label, [...list].sort()]));
  ok(JSON.stringify(candidates) === JSON.stringify({ "카카오사용자 1": [UUID.A, UUID.B], "카카오사용자 2": [UUID.A, UUID.B] }), `4부 같은 시각: 예전 번호 후보(${JSON.stringify(candidates)})`);
});

// ─── 5부. 내 계정·보안 카카오 본인 확인 ──────────────────────────────────────────────────────
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const KAKAO_ENV = { KAKAO_LOGIN_ENABLED: "1", KAKAO_REST_API_KEY: "qa-rest-api-key", PUBLIC_BASE_URL: BASE, KAKAO_REDIRECT_URI: `${BASE}/auth/kakao/callback` };
const KA = 2265, KB = 7777, KW = 9999, KM = 5555, KX = 4444, KU = 3333;
async function http(fx, path, { cookie = "", ua = PC } = {}) {
  globalThis.__AB_TRAFFIC_BUCKETS?.clear?.();
  const { jobs, ctx } = CTX();
  const response = await app.fetch(new Request(new URL(path, BASE).href, { headers: { "user-agent": ua, accept: "text/html", ...(cookie ? { cookie } : {}) } }), fx.env, ctx);
  const html = await response.text();
  await Promise.allSettled(jobs);
  return { status: response.status, location: response.headers.get("location") || "", cookies: typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [], html };
}
const jarFrom = (text) => new Map(String(text || "").split(/;\s*/).filter(Boolean).map((kv) => [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)]));
const applySet = (jar, setCookies) => { for (const line of setCookies) { const first = line.split(";")[0]; const name = first.slice(0, first.indexOf("=")); if (/Max-Age=0/i.test(line)) jar.delete(name); else jar.set(name, first.slice(first.indexOf("=") + 1)); } return jar; };
const jarStr = (jar) => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
const freshAuth = (fx) => { fx.db.__auth_attempts = new Map(); globalThis.__AB_TRAFFIC_BUCKETS?.clear?.(); globalThis.__AB_AUTH_WIDE_BLOCKED?.clear?.(); globalThis.__AB_EFFECTIVE_USER_CACHE?.clear?.(); };
function kakaoServers(kakaoId) {
  return intercept(async ({ url }) => {
    if (url.hostname === "kauth.kakao.com" && url.pathname === "/oauth/token") return new Response(JSON.stringify({ access_token: "qa-access", token_type: "bearer" }), { headers: { "content-type": "application/json" } });
    if (url.hostname === "kapi.kakao.com") return new Response(JSON.stringify({ id: Number(kakaoId), properties: { nickname: "Bin" } }), { headers: { "content-type": "application/json" } });
    if (/kakao\.com$/.test(url.hostname)) return failure(400, "offline");
    return null;
  });
}
// 운영 SQL(accountbook_link_kakao_identity_v227)과 같은 강한 식별 쓰기: 사람마다 카카오 하나, on conflict (provider, user_id) do update.
function linkRpcLikeProduction(fx) {
  return intercept(async ({ url, method, init }) => {
    if (!(method === "POST" && url.pathname === "/rest/v1/rpc/accountbook_link_kakao_identity_v227")) return null;
    const data = JSON.parse(String(init.body || "{}"));
    const subject = String(data.p_kakao_id || "").trim();
    fx.db.__link_rpc_calls = (fx.db.__link_rpc_calls || 0) + 1;
    if (fx.db.accountbook_user_identities.some((r) => r.provider === "kakao" && r.provider_subject === subject && r.user_id !== data.p_user_id)) return new Response(JSON.stringify({ message: "kakao_identity_in_use" }), { status: 400, headers: { "content-type": "application/json" } });
    const row = fx.db.accountbook_user_identities.find((r) => r.provider === "kakao" && r.user_id === data.p_user_id);
    if (row) row.provider_subject = subject; else fx.db.accountbook_user_identities.push({ user_id: data.p_user_id, provider: "kakao", provider_subject: subject, login_name: "" });
    return new Response(JSON.stringify({ linked: true }), { headers: { "content-type": "application/json" } });
  });
}
async function reauth(fx, cookie, kakaoId, { purpose = "credential-change", returnTo = "/my/backup-login", household = "", cancel = false } = {}) {
  freshAuth(fx);
  const start = await http(fx, `/auth/kakao/start?reauth=${purpose}${household ? `&household_id=${household}` : ""}&return_to=${encodeURIComponent(returnTo)}`, { cookie });
  const jar = applySet(jarFrom(cookie), start.cookies);
  const state = decodeURIComponent(jar.get("kakao_oauth_state") || "");
  if (!state) return { where: "start", location: start.location, cookies: start.cookies, jar: jarStr(jar) };
  const restore = kakaoServers(kakaoId);
  let callback;
  try { callback = await http(fx, cancel ? `/auth/kakao/callback?error=access_denied&state=${encodeURIComponent(state)}` : `/auth/kakao/callback?code=qa&state=${encodeURIComponent(state)}`, { cookie: jarStr(jar) }); } finally { restore(); }
  // 검토(검사): 같은 브라우저의 쿠키 그대로 이어 간다 — 콜백이 준 확인 쿠키를 다음 화면에 넣어 본다.
  return { where: "callback", location: callback.location, cookies: callback.cookies, jar: jarStr(applySet(jar, callback.cookies)) };
}
const setCookieLines = (joined) => String(joined || "").split(/,\s*(?=[A-Za-z_]+=)/).filter(Boolean);
async function kakaoLogin(fx, kakaoId) {
  freshAuth(fx);
  const start = await http(fx, "/auth/kakao/start");
  const jar = applySet(new Map(), start.cookies);
  const state = decodeURIComponent(jar.get("kakao_oauth_state") || "");
  const restore = kakaoServers(kakaoId);
  let callback;
  try { callback = await http(fx, `/auth/kakao/callback?code=qa&state=${encodeURIComponent(state)}`, { cookie: jarStr(jar) }); } finally { restore(); }
  applySet(jar, callback.cookies);
  return { status: callback.status, location: callback.location, user: decodeURIComponent(jar.get("ab_user") || "").split("|")[0] || "" };
}
const backupPage = async (fx, cookie, location = "/my/backup-login") => {
  const html = (await http(fx, location.replace(/#.*$/, ""), { cookie })).html;
  return {
    html,
    error: (html.match(/<div class="error">([^<]*)<\/div>/) || [])[1] || "",
    oks: [...html.matchAll(/<div class="ok">([\s\S]*?)<\/div>/g)].map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()),
    button: html.includes("reauth=credential-change"),
    step1: (html.match(/<span class="stepNo">1<\/span>본인 확인<\/legend><p class="muted">([^<]*)<\/p>/) || [])[1] || "",
  };
};
const strongOf = (fx, userId = "user-bin") => fx.db.accountbook_user_identities.filter((r) => r.provider === "kakao" && r.user_id === userId).map((r) => r.provider_subject).join(",");
const proofSet = (result) => result.cookies.some((line) => line.startsWith("ab_credential_reauth=") && !/Max-Age=0/i.test(line));
// 검토 P2: 참여자가 1,000명(한 번에 읽는 한도)에 닿은 가계부는 같은 이름이 있는지 다 볼 수 없다 — 이름을 바꾸지 않고 이유를 말한다(카카오 바로
// 바꾸기·단계형·웹 내 설정이 모두 같은 저장 함수 saveMemberAlias). 재검토: 명단 응답을 운영처럼 1,000줄로 자르고 999명·1,000명·1,001명을 나눠 본다 —
// 1,001명에서 맨 뒤(1,001번째) 사람은 명단에 없어 예전에는 ‘대상 없음’(웹 member_alias_failed)이 먼저였다.
async function rosterScene(name, total, task) {
  await scene(name, async (fx) => {
    const hid = "house-home";
    const have = fx.db.household_members.filter((row) => row.household_id === hid).length;
    for (let index = 0; index < total - have; index += 1) {
      const id = `user-roster-${String(index).padStart(4, "0")}`;
      fx.db.users.push({ id, kakao_user_key: `roster-${index}`, nickname: "카카오사용자", created_at: "2026-11-01T00:00:00.000Z" });
      // 맨 뒤 한 사람은 가장 늦게 들어온다(1,001명 장면의 대상).
      const at = index === total - have - 1 ? "2026-11-30T00:00:00.000Z" : `2026-11-01T0${Math.floor(index / 600)}:${String(Math.floor(index / 10) % 60).padStart(2, "0")}:${String(index % 10).padStart(2, "0")}.000Z`;
      fx.db.household_members.push({ household_id: hid, user_id: id, role: "member", created_at: at });
    }
    const restore = intercept(async ({ url, method, forward }) => {
      if (method !== "GET" || url.pathname !== "/rest/v1/household_members" || url.searchParams.get("household_id") !== `eq.${hid}`) return null;
      const res = await forward();
      if (!res.ok) return res;
      const list = await res.json();
      return new Response(JSON.stringify(Array.isArray(list) ? list.slice(0, 1000) : list), { status: 200, headers: { "content-type": "application/json" } });
    });
    resetIsolateState();
    try { await task(fx, hid, fx.db.household_members.filter((row) => row.household_id === hid).length); } finally { restore(); }
  });
}
await rosterScene("3부 큰 명단 999", 999, async (fx, hid, count) => {
  const web = await post(fx, "/my/setup/me", { household_id: hid, month: "2026-11", display_name: "민지" });
  ok(count === 999 && web.decoded.includes("msg=") && !web.decoded.includes("err=") && aliasesOf(fx, hid)["user-bin"] === "민지", `3부 참여자 999명은 이름을 바꾼다(${count} · ${web.decoded})`);
});
await rosterScene("3부 큰 명단 1000", 1000, async (fx, hid, count) => {
  const before = JSON.stringify(aliasesOf(fx, hid));
  const direct = await say(fx, "내 이름 민지");
  await say(fx, "이름설정");
  const guided = await say(fx, "민지");
  const web = await post(fx, "/my/setup/me", { household_id: hid, month: "2026-11", display_name: "민지" });
  ok(count === 1000 && direct.text.startsWith("참여자가 1,000명 이상인 가계부라 같은 이름이 있는지 다 확인하지 못해 이름을 바꾸지 않았어요.") && guided.text.startsWith("참여자가 1,000명 이상인 가계부라 같은 이름이 있는지 다 확인하지 못해") && web.decoded.includes("err=member_alias_roster_unavailable") && JSON.stringify(aliasesOf(fx, hid)) === before, `3부 참여자가 1,000명에 닿으면 카카오 바로·단계형·웹 내 설정 모두 이름을 바꾸지 않는다(${count} · ${short(direct.text, 60)} · ${short(guided.text, 60)} · ${web.decoded})`);
});
await rosterScene("3부 큰 명단 1001", 1001, async (fx, hid, count) => {
  const target = fx.db.household_members.find((row) => row.household_id === hid && row.created_at === "2026-11-30T00:00:00.000Z")?.user_id;
  const before = JSON.stringify(aliasesOf(fx, hid));
  const web = await post(fx, "/my/setup/me", { household_id: hid, month: "2026-11", display_name: "민지" }, { cookie: await fx.cookieFor(target) });
  ok(count === 1001 && String(target).startsWith("user-roster-") && web.decoded.includes("err=member_alias_roster_unavailable") && JSON.stringify(aliasesOf(fx, hid)) === before, `3부 참여자 1,001명의 맨 뒤 사람도 ‘명단을 다 확인하지 못함’ 이고 이름을 바꾸지 않는다(${count} · ${target} · ${web.decoded})`);
});

async function kakaoScene(name, task) {
  await scene(name, async (fx) => {
    Object.assign(fx.env, KAKAO_ENV);
    const restoreRpc = linkRpcLikeProduction(fx);
    try {
      // 운영자 계정 모양(11-10): 대표(강한 식별) = A, 식별 링크 = B. 남의 계정(user-wifi)의 카카오 = W.
      fx.db.accountbook_user_identities.push({ user_id: "user-bin", provider: "kakao", provider_subject: String(KA), login_name: "Bin" });
      fx.db.accountbook_user_identities.push({ user_id: "user-wifi", provider: "kakao", provider_subject: String(KW), login_name: "WIFI" });
      fx.db.accountbook_settings.push({ key: "user_identity_links", value: JSON.stringify({ [`kakao_login:${KB}`]: { user_id: "user-bin", provider: "kakao_login" } }) });
      await task(fx);
    } finally { restoreRpc(); }
  });
}
await kakaoScene("5부 본인 확인", async (fx) => {
  const cookie = fx.cookie;
  const first = await backupPage(fx, cookie);
  ok(first.button && !first.error, "5부 카카오 로그인이 있는 계정에는 카카오 본인 확인 단추가 있다");
  const viaB = await reauth(fx, cookie, KB);
  const afterB = await backupPage(fx, viaB.jar, viaB.location);
  ok(viaB.location === "/my/backup-login?msg=kakao_reauth_credential_verified" && proofSet(viaB) && !afterB.error, `5부 옛 웹 카카오 로그인이 쓴 링크로 이어진 다른 카카오(B)로도 본인 확인이 끝난다(${viaB.location})`);
  // 검토 P2: 비밀번호와 카카오가 모두 있는 계정도 확인을 마치면 1번 칸이 ‘마쳤어요’ 다(콜백이 준 쿠키로 다음 화면을 연다).
  ok(afterB.step1 === "본인 확인을 마쳤어요. 5분 안에 아래 2번에서 로그인 이름과 비밀번호를 정해 저장하세요. 현재 비밀번호 칸은 비워 두세요.", `5부 본인 확인 뒤 1번 칸은 다시 확인하라고 하지 않는다(${afterB.step1})`);
  ok(afterB.oks.some((text) => text === "카카오 계정으로 본인 확인을 마쳤어요. 5분 안에 아래 2번에서 로그인 이름과 비밀번호를 정해 저장하세요.") && !afterB.oks.some((text) => text.includes("카카오 로그인 연결을 진행")), `5부 카카오 본인 확인 뒤의 안내는 비밀번호 설정 쪽 말이다(${afterB.oks.join(" / ")})`);
  const viaA = await reauth(fx, cookie, KA);
  ok(viaA.location === "/my/backup-login?msg=kakao_reauth_credential_verified" && proofSet(viaA), `5부 대표 카카오(A)로도 끝난다(${viaA.location})`);
  const loginB = await kakaoLogin(fx, KB);
  ok(loginB.user === "user-bin" && strongOf(fx) === String(KA) && !(fx.db.__link_rpc_calls > 0), `5부 다른 브라우저에서 B 로 로그인해도 대표 카카오는 A 그대로(덮어쓰지 않음 — 대표 ${strongOf(fx)}, 연결 함수 ${fx.db.__link_rpc_calls || 0}회)`);
  const afterFlipA = await reauth(fx, cookie, KA);
  const afterFlipB = await reauth(fx, cookie, KB);
  ok(afterFlipA.location.includes("msg=kakao_reauth_credential_verified") && afterFlipB.location.includes("msg=kakao_reauth_credential_verified"), `5부 그 뒤에도 A·B 모두 본인 확인이 끝난다(${afterFlipA.location} · ${afterFlipB.location})`);
  const other = await reauth(fx, cookie, KW);
  const otherPage = await backupPage(fx, cookie, other.location);
  ok(other.location === "/my/backup-login?err=kakao_reauth_account_mismatch" && !proofSet(other) && otherPage.error.startsWith("본인 확인에 쓴 카카오 계정은 이 계정의 본인 확인에 쓸 수 없어요."), `5부 남의 계정의 카카오는 거절하고 이유를 보인다(${other.location} · ${otherPage.error})`);
  const unknown = await reauth(fx, cookie, KX);
  ok(unknown.location === "/my/backup-login?err=kakao_reauth_account_mismatch" && !proofSet(unknown), `5부 어느 계정에도 없는 카카오도 거절한다(${unknown.location})`);
  const remove = await reauth(fx, cookie, KB, { purpose: "household-delete", household: "house-home", returnTo: "/my/households?household_id=house-home&manage=house-home" });
  ok(remove.location.includes("msg=kakao_reauth_verified"), `5부 같은 판정을 쓰는 가계부 삭제 확인도 B 로 끝난다(${remove.location})`);
  // 통합된 계정: 검토(P2) 뒤로는 민감한 작업의 본인 확인이 통합을 따라가지 않는다 — 이 화면의 카카오 유무 판정과 같게, 옛 계정(merged)에만 남은 카카오는
  // 받지 않는다(앞 판과 같다). 주 계정을 못 찾는 통합 계정의 카카오도 거절한다.
  fx.db.users.push({ id: "user-old", kakao_user_key: "merged:user-bin", nickname: "옛계정(통합됨)", created_at: "2026-07-01T00:00:00.000Z" });
  fx.db.accountbook_user_identities.push({ user_id: "user-old", provider: "kakao", provider_subject: String(KM), login_name: "" });
  putSetting(fx, "identity_merge_redirect:user-old", JSON.stringify({ secondary_user_id: "user-old", primary_user_id: "user-bin" }));
  const merged = await reauth(fx, cookie, KM);
  ok(merged.location === "/my/backup-login?err=kakao_reauth_account_mismatch" && !proofSet(merged), `5부 통합된 옛 계정에만 남은 카카오는 본인 확인에 쓰지 않는다(${merged.location})`);
  fx.db.users.push({ id: "user-lost", kakao_user_key: "merged:nowhere", nickname: "잃은계정(통합됨)", created_at: "2026-07-01T00:00:00.000Z" });
  fx.db.accountbook_user_identities.push({ user_id: "user-lost", provider: "kakao", provider_subject: String(KU), login_name: "" });
  const lost = await reauth(fx, cookie, KU);
  ok(lost.location.includes("err=kakao_reauth_account_mismatch"), `5부 주 계정을 못 찾는 통합 계정의 카카오는 거절한다(${lost.location})`);
  // 실패 코드 다섯의 문장(예전에는 모두 ‘요청을 처리하지 못했어요’).
  const cancelled = await reauth(fx, cookie, KA, { cancel: true });
  const loggedOut = await reauth(fx, "", KA);
  // 검토: 로그인이 끝난 사람은 로그인 화면(/my)에서 그 이유를 보고, 로그인한 뒤 이 화면으로 돌아온다(쿠키 없는 브라우저 그대로 따라간다).
  const loginScreen = await http(fx, loggedOut.location, { cookie: "" });
  const texts = {
    cancel: (await backupPage(fx, cookie, cancelled.location)).error,
    login: loginScreen.html.includes("로그인이 끝나 이어서 진행하지 못했어요. 다시 로그인한 뒤 이어서 진행해 주세요.") && loginScreen.html.includes('name="return_to" value="/my/backup-login"') ? "로그인 화면에 이유·돌아올 주소" : `(${loginScreen.status} ${loginScreen.location})`,
    failed: (await backupPage(fx, cookie, "/my/backup-login?err=kakao_reauth_failed")).error,
    unavailable: (await backupPage(fx, cookie, "/my/backup-login?err=kakao_reauth_unavailable")).error,
    other: (await backupPage(fx, cookie, "/my/backup-login?err=no_such_code")).error,
  };
  ok(cancelled.location === "/my/backup-login?err=kakao_reauth_cancelled" && texts.cancel === "카카오 본인 확인을 취소했어요. 바뀐 것은 없어요.", `5부 취소의 문장(${texts.cancel})`);
  ok(loggedOut.location === "/my?err=login_required&return_to=%2Fmy%2Fbackup-login" && loginScreen.status === 200 && texts.login === "로그인 화면에 이유·돌아올 주소", `5부 로그인이 풀린 경우: 로그인 화면에서 이유를 보이고 돌아올 주소를 지닌다(${loggedOut.location} · ${texts.login})`);
  ok(texts.failed.startsWith("카카오 본인 확인을 마치지 못했어요.") && texts.unavailable.startsWith("지금은 카카오로 본인 확인을 할 수 없어요") && texts.other === "요청을 처리하지 못했어요. 다시 시도해 주세요.", `5부 실패·쓸 수 없음의 문장, 모르는 코드는 예전 문장(${JSON.stringify(texts)})`);
  const password = await backupPage(fx, cookie, "/my/backup-login?msg=account_reauth_verified");
  ok(password.oks.some((text) => text.includes("본인 확인이 끝났어요. 5분 안에 카카오 로그인 연결을 진행해 주세요.")), "5부 비밀번호로 확인한 뒤의 안내(카카오 연결 쪽)는 예전 그대로다");
  // 판정 함수: 주 계정을 못 찾는 통합 계정은 그 계정 자신의 카카오로도 통과하지 않는다(그 계정의 세션이 남아 있어도), 링크 카카오는 주인 계정에서 통과.
  const reauthModule = await imp("src/modules/auth/identity-reauth.js");
  const lostSelf = await reauthModule.kakaoLoginIdentityMatchesUser(fx.env, "user-lost", String(KU));
  const linkedOwner = await reauthModule.kakaoLoginIdentityMatchesUser(fx.env, "user-bin", String(KB));
  const linkedOther = await reauthModule.kakaoLoginIdentityMatchesUser(fx.env, "user-wifi", String(KB));
  const mergedPrimary = await reauthModule.kakaoLoginIdentityMatchesUser(fx.env, "user-bin", String(KM));
  ok(lostSelf === false && linkedOwner === true && linkedOther === false && mergedPrimary === false, `5부 판정 함수: 주 계정을 못 찾는 통합 계정은 자기 카카오로도 거절, 링크 카카오는 주인 계정만 통과, 통합된 옛 계정의 카카오는 주 계정에서도 거절(${[lostSelf, linkedOwner, linkedOther, mergedPrimary].join("/")})`);
  // 카카오 로그인 유무를 읽지 못하면(사용자 행 키로도 알 수 없는 계정) 단추를 예전처럼 둔다(없는 것으로 그리지 않는다).
  const bin = fx.db.users.find((u) => u.id === "user-bin");
  const savedKey = bin.kakao_user_key;
  bin.kakao_user_key = "local_web:bin";
  freshAuth(fx);
  const restore = intercept(async ({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/accountbook_user_identities" && url.searchParams.get("provider") === "eq.kakao" ? failure(503) : null));
  if (Array.isArray(globalThis.__AB_OPS_EVENTS)) globalThis.__AB_OPS_EVENTS.length = 0;
  try {
    const unread = await backupPage(fx, cookie);
    const events = (globalThis.__AB_OPS_EVENTS || []).map((event) => event.kind);
    ok(unread.button && events.includes("kakao_identity_lookup_failed"), `5부 카카오 로그인 유무를 읽지 못하면 본인 확인 단추를 예전처럼 둔다(단추 ${unread.button}, 사건 ${events.includes("kakao_identity_lookup_failed")})`);
  } finally { restore(); bin.kakao_user_key = savedKey; freshAuth(fx); }
});
await kakaoScene("5부 카카오 로그인 없는 계정", async (fx) => {
  // 비밀번호로 쓰는 계정(카카오 없음): 단추 없음, 1번 칸은 비밀번호로.
  fx.db.accountbook_user_identities = fx.db.accountbook_user_identities.filter((row) => !(row.provider === "kakao" && row.user_id === "user-bin"));
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== "user_identity_links");
  const bin = fx.db.users.find((u) => u.id === "user-bin");
  bin.kakao_user_key = "local_web:bin";
  const withPassword = await backupPage(fx, fx.cookie);
  ok(!withPassword.button && withPassword.step1 === "바꾸려면 현재 로그인 비밀번호를 적어 주세요.", `5부 카카오 로그인이 없고 비밀번호가 있는 계정: 단추 없이 비밀번호로(${withPassword.step1})`);
  const pressed = await reauth(fx, fx.cookie, KA);
  ok(pressed.where === "start" && pressed.location === "/my/backup-login?err=kakao_reauth_unavailable", `5부 주소로 직접 열어도 카카오 화면 없이 ‘쓸 수 없음’ 으로 돌아온다(${pressed.location})`);
  // 검토 P2: 저장 오류(틀린 현재 비밀번호) 화면도 GET 과 같은 계정 상태 — 카카오 단추가 다시 나타나지 않고, 카카오로 확인하라고 하지 않는다.
  freshAuth(fx);
  const wrong = await post(fx, "/my/backup-login", { login_name: "binbin", access_code: "v152-new-pass-1", access_code_confirm: "v152-new-pass-1", current_password: "wrong-pass-0000", return_to: "/my/households" });
  ok(wrong.status === 403 && !wrong.text.includes("reauth=credential-change") && wrong.text.includes("현재 로그인 비밀번호를 확인하지 못했어요.") && !wrong.text.includes("원래 연결한 카카오 계정으로 먼저"), `5부 카카오 없는 계정의 저장 오류 화면에 카카오 단추·카카오 안내가 없다(${wrong.status})`);
  // 재검토 P2: 입력 오류(400 — 확인 입력이 다름·짧은 이름·짧은 비밀번호)로 다시 그린 화면도 비밀번호 유무를 그대로 그린다(GET 과 같은 1번 칸). 예전에는
  // 비밀번호가 있는 계정인데 ‘처음 정할 때 … 웹 연결 코드’ 로 바뀌었다.
  for (const [label, values] of [["확인 입력", { login_name: "binbin", access_code: "v152-new-pass-1", access_code_confirm: "v152-new-pass-2" }], ["이름", { login_name: "b", access_code: "v152-new-pass-1", access_code_confirm: "v152-new-pass-1" }], ["비밀번호 길이", { login_name: "binbin", access_code: "short", access_code_confirm: "short" }]]) {
    freshAuth(fx);
    const bad = await post(fx, "/my/backup-login", { ...values, current_password: "", return_to: "/my/households" });
    const badStep1 = (bad.text.match(/<span class="stepNo">1<\/span>본인 확인<\/legend><p class="muted">([^<]*)<\/p>/) || [])[1] || "";
    ok(bad.status === 400 && badStep1 === withPassword.step1 && bad.text.includes("내 계정 로그인 비밀번호가 설정되어 있습니다."), `5부 재검토: ${label} 오류 화면도 비밀번호가 있는 계정의 1번 칸(${bad.status} ${badStep1})`);
  }
  // 채팅으로만 쓰는 계정(카카오 로그인·비밀번호 없음): 단추 없음, 1번 칸은 웹 연결 코드로.
  const room = key("room5"), M = key("M5");
  await say(fx, "커피 5000원", { user: M, room });
  const chatOnly = userOf(fx, M);
  const chatCookie = await fx.cookieFor(chatOnly.id);
  const chatPage = await backupPage(fx, chatCookie);
  ok(!chatPage.button && chatPage.step1.includes("웹 연결 코드") && chatPage.html.includes("카카오에서 기록한 가계부 이어 열기"), `5부 채팅으로만 쓰는 계정: 단추 없이 같은 화면의 웹 연결 코드로 확인하라고 안내한다(${chatPage.step1})`);
  // 검토 P2: 그 안내대로 웹 연결 코드를 넣으면, 지금 로그인한 계정의 코드일 때만 이 화면(2번)으로 돌아와 1번 칸이 ‘마쳤어요’ 가 된다.
  // 다른 기록 계정의 코드면 그 계정으로 바뀌므로 보통처럼 /my 로 간다(다른 계정의 보안 화면에서 모르고 비밀번호를 정하지 않게).
  const P = key("P5");
  await say(fx, "커피 5000원", { user: P });
  const codeFor = async () => (await say(fx, "웹 가계부 열기", { user: P })).text.match(/[A-HJ-NP-Z2-9]{8}(?:-[A-HJ-NP-Z2-9]{8}){3}/)?.[0] || "";
  const personal = userOf(fx, P);
  const personalCookie = await fx.cookieFor(personal.id);
  const backField = "/my/backup-login?return_to=%2Fmy%2Fhouseholds";
  const claimScreen = await backupPage(fx, personalCookie);
  ok(claimScreen.html.includes(`name="return_to" value="${backField}"`) && claimScreen.html.includes('name="claim_same_account" value="1"'), "5부 채팅으로만 쓰는 계정의 웹 연결 코드 칸은 이 화면으로 돌아올 주소를 지닌다");
  const sameCode = await codeFor();
  const sameClaim = await post(fx, "/my/kakao-claim", { kakao_claim_code: sameCode, return_to: backField, claim_same_account: "1" }, { cookie: personalCookie });
  const claimJar = applySet(jarFrom(personalCookie), setCookieLines(sameClaim.setCookie));
  const backScreen = await backupPage(fx, jarStr(claimJar), sameClaim.location);
  ok(sameCode && sameClaim.location === backField && backScreen.step1.startsWith("본인 확인을 마쳤어요."), `5부 같은 계정의 웹 연결 코드면 이 화면으로 돌아와 1번 칸이 ‘마쳤어요’(${sameClaim.status} ${sameClaim.location} · ${backScreen.step1})`);
  const otherCode = await codeFor();
  const otherClaim = await post(fx, "/my/kakao-claim", { kakao_claim_code: otherCode, return_to: backField, claim_same_account: "1" }, { cookie: fx.cookie });
  ok(otherCode && otherClaim.location === "/my", `5부 다른 기록 계정의 웹 연결 코드면 보안 화면으로 돌아오지 않는다(${otherClaim.status} ${otherClaim.location})`);
});
await kakaoScene("5부 믿는 별칭", async (fx) => {
  // 검토 P1-4: 단톡방 요청이 쓴 별칭(provider skill)은 대표 카카오가 있는 계정의 본인 확인 증명으로 쓰지 않는다. 옛 웹 카카오 로그인이 쓴 별칭은 받는다.
  const KS = 6666;
  const linkRow = fx.db.accountbook_settings.find((row) => row.key === "user_identity_links");
  linkRow.value = JSON.stringify({ ...JSON.parse(linkRow.value), [`kakao_login:${KS}`]: { user_id: "user-bin", provider: "skill" } });
  const viaSkill = await reauth(fx, fx.cookie, KS);
  const viaTrusted = await reauth(fx, fx.cookie, KB);
  ok(viaSkill.location === "/my/backup-login?err=kakao_reauth_account_mismatch" && !proofSet(viaSkill) && viaTrusted.location.includes("msg=kakao_reauth_credential_verified"), `5부 대표 카카오가 있는 계정: 단톡방 요청이 쓴 별칭은 거절, 옛 웹 로그인 별칭은 통과(${viaSkill.location} · ${viaTrusted.location})`);
  // 대표 카카오가 없는 계정은 앞 판처럼 그 별칭도 받는다(그 카카오로 이 계정에 로그인하는 것과 같다).
  fx.db.accountbook_user_identities = fx.db.accountbook_user_identities.filter((row) => !(row.provider === "kakao" && row.user_id === "user-bin"));
  const noStrong = await reauth(fx, fx.cookie, KS);
  ok(noStrong.location.includes("msg=kakao_reauth_credential_verified"), `5부 대표 카카오가 없는 계정은 단톡방 요청이 쓴 별칭도 앞 판처럼 받는다(${noStrong.location})`);
});
await kakaoScene("5부 원래 카카오", async (fx) => {
  // 재검토 P2: 사용자 행의 원래 키가 kakao_login:2265 인 계정에서 대표가 다른 카카오(KB)로 바뀌고 2265 에 단톡방(skill)·통합(identity_merge) 별칭이 같은
  // 계정으로 걸려 있어도 — 일반 로그인처럼 본인 확인도 통과한다(예전에는 별칭에서 조회가 끝나 ‘다른 카카오 계정’). 사용자 행의 키는 단톡방 요청이 심지 못한다.
  fx.db.accountbook_user_identities.find((row) => row.provider === "kakao" && row.user_id === "user-bin").provider_subject = String(KB);
  const linkRow = fx.db.accountbook_settings.find((row) => row.key === "user_identity_links");
  for (const provider of ["skill", "identity_merge"]) {
    linkRow.value = JSON.stringify({ ...JSON.parse(linkRow.value), [`kakao_login:${KA}`]: { user_id: "user-bin", provider } });
    const login = await kakaoLogin(fx, KA);
    const check = await reauth(fx, fx.cookie, KA);
    ok(login.user === "user-bin" && check.location.includes("msg=kakao_reauth_credential_verified") && proofSet(check) && strongOf(fx) === String(KB), `5부 재검토: 원래 카카오(${provider} 별칭)도 로그인과 같은 답(로그인 ${login.user} · 확인 ${check.location} · 대표 ${strongOf(fx)})`);
  }
});
await kakaoScene("5부 카카오만 있는 계정", async (fx) => {
  // 재검토 P2: 비밀번호가 없는 카카오 로그인 계정이 확인 없이 저장하면(403) 그 계정에 없는 ‘현재 로그인 비밀번호’ 를 말하지 않는다.
  const login = await kakaoLogin(fx, KX);
  const cookie = await fx.cookieFor(login.user);
  const screen = await backupPage(fx, cookie);
  freshAuth(fx);
  const blocked = await post(fx, "/my/backup-login", { login_name: "kakaoonly", access_code: "v152-new-pass-1", access_code_confirm: "v152-new-pass-1", current_password: "", return_to: "/my/households" }, { cookie });
  const blockedError = (blocked.text.match(/<div class="error">([^<]*)<\/div>/) || [])[1] || "";
  ok(login.user && login.user !== "user-bin" && screen.button && blocked.status === 403 && blockedError === "원래 연결한 카카오 계정으로 먼저 본인 확인을 완료하세요." && !blocked.text.includes("현재 로그인 비밀번호 또는"), `5부 재검토: 카카오만 있는 계정의 403 안내(${blocked.status} ${blockedError})`);
});
await kakaoScene("5부 웹 연결 코드 오류 뒤", async (fx) => {
  // 재검토 P2: 코드를 잘못 넣어 다시 그린 화면의 코드 칸도 ‘지금 계정과 같을 때만 보안 화면으로’ 조건을 지니고, 그 칸 그대로 다른 기록 계정의 코드를
  // 넣으면 /my 로 간다. 로그인이 끝난 채(지금 계정을 모름) 그 조건으로 보낸 코드도 /my 로 간다(예전에는 둘 다 그 계정의 보안 화면).
  const P = key("P7"), Q = key("Q7");
  await say(fx, "커피 5000원", { user: P });
  await say(fx, "커피 5000원", { user: Q });
  const codeFor = async (k) => (await say(fx, "웹 가계부 열기", { user: k })).text.match(/[A-HJ-NP-Z2-9]{8}(?:-[A-HJ-NP-Z2-9]{8}){3}/)?.[0] || "";
  const personalCookie = await fx.cookieFor(userOf(fx, P).id);
  const backField = "/my/backup-login?return_to=%2Fmy%2Fhouseholds";
  freshAuth(fx);
  const wrong = await post(fx, "/my/kakao-claim", { kakao_claim_code: "ABCDEFGH", return_to: backField, claim_same_account: "1" }, { cookie: personalCookie });
  const claimForm = wrong.text.match(/<form[^>]*action="\/my\/kakao-claim"[\s\S]*?<\/form>/)?.[0] || "";
  const hidden = Object.fromEntries([...claimForm.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&amp;/g, "&")]));
  ok(wrong.status === 400 && hidden.claim_same_account === "1" && hidden.return_to === backField, `5부 재검토: 코드 오류로 다시 그린 코드 칸도 조건을 지닌다(${wrong.status} ${JSON.stringify(hidden)})`);
  const otherCode = await codeFor(Q);
  freshAuth(fx);
  const viaForm = await post(fx, "/my/kakao-claim", { ...hidden, kakao_claim_code: otherCode }, { cookie: personalCookie });
  ok(otherCode && viaForm.location === "/my", `5부 재검토: 다시 그린 칸 그대로 다른 계정의 코드를 넣으면 /my(${viaForm.status} ${viaForm.location})`);
  const ownCode = await codeFor(P);
  freshAuth(fx);
  const expired = await post(fx, "/my/kakao-claim", { kakao_claim_code: ownCode, return_to: backField, claim_same_account: "1" }, { cookie: "" });
  ok(ownCode && expired.location === "/my", `5부 재검토: 로그인이 끝난 채 보낸 코드는 /my(${expired.status} ${expired.location})`);
  const sameCode = await codeFor(P);
  freshAuth(fx);
  const same = await post(fx, "/my/kakao-claim", { kakao_claim_code: sameCode, return_to: backField, claim_same_account: "1" }, { cookie: personalCookie });
  ok(sameCode && same.location === backField, `5부 재검토: 지금 계정과 같은 코드는 보안 화면으로(${same.status} ${same.location})`);
});
await kakaoScene("5부 앱 안 로그인 만료", async (fx) => {
  // 재검토 P2: 카카오톡 앱 안에서 자동 로그인을 이미 해 본 브라우저로 로그인 만료 주소를 열면, 시작 화면이 /my 처리보다 먼저 답해도 그 이유를 보인다.
  const IN_APP = "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 KAKAOTALK 10.8.0";
  const expiredUrl = `/my?err=login_required&return_to=${encodeURIComponent("/my/backup-login")}`;
  const inApp = await http(fx, expiredUrl, { ua: IN_APP, cookie: "ab_kakao_auto=try" });
  const plain = await http(fx, "/my?return_to=%2Fmy%2Fbackup-login", { ua: IN_APP, cookie: "ab_kakao_auto=try" });
  const pc = await http(fx, expiredUrl, { ua: PC });
  const reason = "로그인이 끝나 이어서 진행하지 못했어요. 다시 로그인한 뒤 이어서 진행해 주세요.";
  ok(inApp.status === 200 && inApp.html.includes(reason) && inApp.html.includes("abStartAlert") && !plain.html.includes(reason) && pc.html.includes(reason), `5부 재검토: 앱 안 시작 화면도 로그인 만료 이유를 보인다(앱 ${inApp.status}/${inApp.html.includes(reason)} · 이유 없는 주소 ${plain.html.includes(reason)} · PC ${pc.html.includes(reason)})`);
});
await kakaoScene("5부 통합 계정만의 카카오", async (fx) => {
  // 검토 P2: 주 계정에는 비밀번호만 있고 카카오는 통합된 옛 계정에만 있으면 — 단추·시작·콜백 판정이 모두 같은 답(카카오 본인 확인을 받지 않음).
  fx.db.accountbook_user_identities = fx.db.accountbook_user_identities.filter((row) => !(row.provider === "kakao" && row.user_id === "user-bin"));
  fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => row.key !== "user_identity_links");
  fx.db.users.find((u) => u.id === "user-bin").kakao_user_key = "local_web:bin";
  fx.db.users.push({ id: "user-old", kakao_user_key: "merged:user-bin", nickname: "옛계정(통합됨)", created_at: "2026-07-01T00:00:00.000Z" });
  fx.db.accountbook_user_identities.push({ user_id: "user-old", provider: "kakao", provider_subject: String(KM), login_name: "" });
  putSetting(fx, "identity_merge_redirect:user-old", JSON.stringify({ secondary_user_id: "user-old", primary_user_id: "user-bin" }));
  const screen = await backupPage(fx, fx.cookie);
  const started = await reauth(fx, fx.cookie, KM);
  const reauthModule = await imp("src/modules/auth/identity-reauth.js");
  const matches = await reauthModule.kakaoLoginIdentityMatchesUser(fx.env, "user-bin", String(KM));
  ok(!screen.button && started.where === "start" && started.location === "/my/backup-login?err=kakao_reauth_unavailable" && matches === false, `5부 통합된 옛 계정에만 카카오가 있으면 단추·시작·판정 모두 받지 않는다(단추 ${screen.button}, ${started.where} ${started.location}, 판정 ${matches})`);
});
await kakaoScene("5부 로그인과 계정 갈림", async (fx) => {
  // 비밀번호·채팅으로 먼저 만든 뒤 카카오 A 를 대표로 이은 계정(사용자 행 키가 kakao_login:A 가 아님) + 링크 B.
  fx.db.users.find((u) => u.id === "user-bin").kakao_user_key = "local_web:bin";
  const usersBefore = fx.db.users.length;
  const one = await kakaoLogin(fx, KA);
  const two = await kakaoLogin(fx, KB);
  const three = await kakaoLogin(fx, KA);
  ok(one.user === "user-bin" && two.user === "user-bin" && three.user === "user-bin" && strongOf(fx) === String(KA) && fx.db.users.length === usersBefore, `5부 A → B → A 로 로그인해도 같은 계정이고 빈 새 계정이 생기지 않는다(${[one.user, two.user, three.user].join("/")}, 대표 ${strongOf(fx)}, 사용자 ${usersBefore}→${fx.db.users.length})`);
});
await kakaoScene("5부 옮겨 적기", async (fx) => {
  // 대표 카카오가 없는 계정은 예전처럼 링크로 찾은 카카오를 대표로 옮겨 적는다.
  fx.db.accountbook_user_identities = fx.db.accountbook_user_identities.filter((row) => !(row.provider === "kakao" && row.user_id === "user-bin"));
  const login = await kakaoLogin(fx, KB);
  ok(login.user === "user-bin" && strongOf(fx) === String(KB) && fx.db.__link_rpc_calls === 1, `5부 대표 카카오가 없는 계정은 링크로 찾은 카카오를 대표로 옮겨 적는다(대표 ${strongOf(fx)}, 연결 ${fx.db.__link_rpc_calls || 0}회)`);
});
await kakaoScene("5부 대표 읽기 실패", async (fx) => {
  // 대표를 읽지 못하면 옮겨 적지 않고 로그인은 그대로 된다.
  const restore = intercept(async ({ url, method }) => (method === "GET" && url.pathname === "/rest/v1/accountbook_user_identities" && url.searchParams.get("user_id") === "eq.user-bin" && url.searchParams.get("provider") === "eq.kakao" ? failure(503) : null));
  let login;
  try { login = await kakaoLogin(fx, KB); } finally { restore(); }
  const events = (globalThis.__AB_OPS_EVENTS || []).map((event) => event.kind);
  ok(login.user === "user-bin" && strongOf(fx) === String(KA) && !(fx.db.__link_rpc_calls > 0) && events.includes("legacy_kakao_identity_migration_failed"), `5부 대표를 읽지 못하면 옮겨 적지 않고 로그인은 된다(${login.user}, 대표 ${strongOf(fx)}, 연결 ${fx.db.__link_rpc_calls || 0}회, 사건 ${events.join(",")})`);
});

const failed = results.filter((r) => !r.ok);
for (const r of failed) console.log(`실패 · ${r.name}`);
assert.equal(failed.length, 0, `이름 번호·이름 명령·카카오 본인 확인 검사 실패 ${failed.length}건 / ${results.length}`);
console.log(`이름 번호·이름 명령·카카오 본인 확인 검사 통과 (${results.length} checks)`);
