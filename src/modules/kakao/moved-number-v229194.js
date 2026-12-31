// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { deferKakaoAfterReply, safeError } from "../runtime/leases.js";
import { safeArray } from "../admin/backup-compare.js";
import { isDefiniteStorageFailure } from "./response-builders.js";
import { stableShortHash } from "./identity-chat-first.js";
import { supabase } from "../data/supabase-client.js";
// @build:imports-end
// V22.9.194(V191:F-44 의 남은 반쪽): 하루 번호가 최근 10분에 바뀌었는지를 저장소에 이미 남는 이력에서 안다. V22.9.191 의 기억(shown-number-v229191.js)은 답한 Worker 하나의 메모리라,
// ‘수정 01번 날짜 어제’ 뒤에 앞서 본 번호로 보낸 ‘삭제 02번’ 이 다른 Worker 로 가면 묻지 않고 당겨진 다른 기록을 지웠다(시험 단톡방 2026-12-31). 다른 분이 지웠거나 웹에서 지우고 옮긴 것도 같았다.
// 지우기와 고치기는 카톡·웹·한꺼번에 고치기 모두 이력 표(accountbook_transaction_audit)에 바뀌기 전 줄을 남긴다. 번호로 지우거나 고치는 말이 왔을 때 그 가계부의 최근 10분 이력을 한 번 읽어 바뀌기 전
// 번호를 다시 센다 — 새 칸·새 표가 없고, 기록의 내용과 금액은 읽지 않는다(기록 id·날짜·적은 때만).
// 내가 이 대화에서 지운 것은 V22.9.185 의 규칙(복구 목록 — shifted-number-v229185.js)이 먼저 본다. 여기서는 번호를 되짚을 때 함께 되돌리기만 한다.
// 지웠다 복구한 기록은 결국 그대로라 묻지 않는다 — 지운 사이에 목록을 본 사람에게만 묻는다. 복구는 이력에 남지 않아, 10분보다 전에 지운 기록을 방금 복구해 밀린 번호는 모른다.

const KAKAO_MOVED_WINDOW_MS_V229194 = 10 * 60 * 1000, KAKAO_MOVED_ROWS_MAX_V229194 = 1000;

// 최근 10분에 날짜가 바뀌었거나 지워진 기록들, 나중 일부터: [{ id, at, was: 바뀌기 전 날짜, now: 바뀐 날짜(지웠으면 ""), made: 기록을 적은 때 }]. 던지지 않는다.
// 읽지 못했으면(시간 초과·끊김·잠깐 몰림 429, 한도까지 차서 앞의 일을 모름) undefined — 부르는 곳이 바꾸지 않는다. 저장소가 분명히 거절했으면 다시 보내도 같으므로 앞 판처럼 하게 빈 목록을 주고 운영 표시를 남긴다.
async function readKakaoMovesV229194(env, householdId = "") {
  const params = new URLSearchParams({
    select: "transaction_id,created_at,was:before_value->>transaction_date,now:after_value->>transaction_date,made:before_value->>created_at",
    household_id: `eq.${householdId}`, created_at: `gte.${new Date(Date.now() - KAKAO_MOVED_WINDOW_MS_V229194).toISOString()}`, order: "created_at.desc,id.desc", limit: String(KAKAO_MOVED_ROWS_MAX_V229194),
  });
  try {
    const list = safeArray(await supabase(env, `/rest/v1/accountbook_transaction_audit?${params}`, { method: "GET" }));
    if (list.length >= KAKAO_MOVED_ROWS_MAX_V229194) return undefined;
    return list
      .map((item) => ({ id: String(item?.transaction_id || ""), at: Date.parse(String(item?.created_at || "")) || 0, was: String(item?.was || ""), now: String(item?.now || ""), made: String(item?.made || "") }))
      .filter((move) => move.id && move.was !== move.now);
  } catch (err) {
    if (!isDefiniteStorageFailure(err) || /^Supabase 429\b/.test(safeError(err) || "")) return undefined;
    rememberOpsEvent({ kind: "kakao_moves_read_rejected", severity: "warn", path: "/skill", method: "GET", detail: safeError(err) });
    return [];
  }
}
const kakaoMovesOnV229194 = (moves, date = "") => safeArray(moves).filter((move) => move.was === date || move.now === date);
// 복구는 이력에 없다. 지운 기록이 목록에 다시 있으면 마지막으로 바뀐 때(updated_at — 복구하면 새로 매겨진다)에, 지운 뒤의 이력이 또 있으면 그 일이 일어난 때에 돌아온 것으로 보아 끼워 넣는다.
// 실제 복구보다 늦은 때일 수 있지만 한 번 더 물을 뿐이다. moves·돌려주는 값 모두 나중 일부터다.
function kakaoWithRestoresV229194(moves, rows) {
  const next = new Map(), all = [];
  for (const move of safeArray(moves)) {
    const later = next.get(move.id), row = later ? null : rows.find((item) => String(item?.id || "") === move.id);
    if (!move.now && (later || row)) all.push({ id: move.id, at: later ? later.at : Math.max(move.at, Date.parse(String(row.updated_at || "")) || 0), was: "", now: move.was, made: move.made });
    all.push(move);
    next.set(move.id, move);
  }
  return all;
}

// 바뀌기 전에 그 번호였던 기록의 id 들(지금 그 번호의 기록과 다른 것만). 빈 목록 = 묻지 않아도 된다. 나중 일부터 하나씩 되돌려 본다 — 그 사이 어느 때의 목록을 봤는지 모르기 때문이다.
// rows = 지금 그날 목록(번호 순), items = 내가 이 대화에서 지운 기록(복구 목록), seenAt = 묻는 사람이 그날 목록을 마지막으로 본 때, mine(row) = 묻는 사람이 적은 기록인가.
function kakaoMovedIdsV229194({ rows = [], moves = [], items = [], date = "", seq = 0, seenAt = 0, mine = () => false } = {}) {
  const current = rows[seq - 1] || null, idOf = (row) => String(row?.id || ""), madeAt = (row) => Date.parse(String(row?.created_at || "")) || 0, later = kakaoMovesOnV229194(kakaoWithRestoresV229194(moves, rows), date).filter((move) => move.at > seenAt).sort((a, b) => b.at - a.at);
  const cutOf = (id) => safeArray(items).find((item) => idOf(item?.row) === id);
  // 기록마다 가장 먼저 일어난 일: 그 앞에도 그날 목록에 있었고 지금도 있으면(지웠다 복구·옮겼다 되돌림) 번호가 그대로다.
  const first = new Map(later.map((move) => [move.id, move])), same = ({ id }) => (first.get(id).was === date) === rows.some((row) => idOf(row) === id);
  const ids = [];
  let list = rows.slice();
  for (const move of later) {
    if (same(move)) continue;
    // 번호가 바뀐 뒤 내가 적은 기록이면 저장한 답이 새 번호를 알려 줬다. 그 뒤 내가 이 번호를 지웠으면 지운 답이 이어받은 기록을 알려 줬다(수정 창에서 지웠거나 이어받은 기록이 없던 답은 알리지 않는다 — untold).
    const cut = move.was === date && !move.now ? cutOf(move.id) : null, here = !!cut && Number(cut.seq) === Number(seq);
    if (current && mine(current) && madeAt(current) > move.at || here && !cut.untold) break;
    list = move.was === date
      ? [...list.filter((row) => idOf(row) !== move.id), { id: move.id, created_at: move.made }].sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || idOf(a).localeCompare(idOf(b)))
      : list.filter((row) => idOf(row) !== move.id);
    // 그 일이 있은 뒤에 적은 기록은 그때 목록에 없었다.
    const before = idOf(list.filter((row) => madeAt(row) <= move.at)[seq - 1]);
    if (before && before !== idOf(current) && (here ? before === move.id : !cut && !cutOf(before)) && !ids.includes(before)) ids.push(before);
  }
  // 지금도 그날 목록에 있는 기록이 있으면 그것만(둘까지), 없으면 하나만(답은 그 기록이 목록에 없다고 알린다).
  const still = ids.filter((id) => rows.some((row) => idOf(row) === id));
  return still.length ? still.slice(0, 2) : ids.slice(0, 1);
}

// ── 번호가 바뀐 뒤 그 번호를 다시 본 것 ── 날짜를 옮긴 답은 ‘오늘기록’ 을 다시 보라고 알린다. 그 말대로 본 뒤 보낸 번호가 다른 Worker 로 가도 다시 묻지 않는다.
// 본 사람마다 따로 적는다: 단톡방의 다른 분이 목록을 봤다고 내 옛 번호가 새 번호가 되지는 않는다(방 하나로 적으면, 앞 판이 묻던 ‘내가 지워 당겨진 번호’ 까지 묻지 않고 바꿨다).
// 적는 때는 둘이다. ① 목록을 보인 답을 보낸 뒤, 최근 10분에 그날 번호가 바뀌었을 때만(사람·가계부·날짜마다 한 줄 — 본 때와 답이 줄인 앞 번호의 수).
// ② 물은 답이 알려 준 ‘지금 수정 02번 …’ 으로 그 기록을 골랐을 때(번호마다 한 줄 — 그 기록의 id 와 때). 같은 번호를 이어서 고치거나 지울 때마다 다시 묻지 않는다.
// 열쇠의 앞머리를 수정 창(kakao_edit_v4:)과 같게 둔다: 사흘 지난 줄의 정리와 가계부를 지울 때의 정리(값의 "householdId")가 그대로 맡는다. 내용과 금액은 적지 않는다.
const kakaoSeenKeyV229194 = (talk, ...what) => `kakao_edit_v4:seen:${stableShortHash([talk.room || "direct", talk.userKey, talk.householdId, ...what].join("|"))}`;
async function keepKakaoSeenV229194(env, talk, cost, key, value, wanted = async () => true) {
  if (!talk.householdId || !talk.userKey) return;
  await deferKakaoAfterReply(env, async () => {
    if (talk.request?.lateV229173 || talk.request?.unsentV229193 || !await wanted()) return;
    try {
      await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify([{ key, value: JSON.stringify({ householdId: talk.householdId, ...value }) }]),
      });
    } catch {} // 적지 못하면 다른 Worker 는 한 번 더 묻는다
  }, { cost });
}
const keepKakaoListSeenV229194 = (env, talk = {}, date = "", at = 0, omitted = 0) => keepKakaoSeenV229194(env, talk, 2, kakaoSeenKeyV229194(talk, date), { date, at, omitted }, async () => kakaoMovesOnV229194(await readKakaoMovesV229194(env, talk.householdId), date).length > 0);
const keepKakaoPickedV229194 = (env, talk = {}, date = "", seq = 0, row = null, at = 0) => keepKakaoSeenV229194(env, talk, 1, kakaoSeenKeyV229194(talk, date, Number(seq)), { date, at, seq: Number(seq), id: String(row?.id || "") });
// 묻는 사람이 그 번호의 지금 기록을 마지막으로 본 때(없으면 0): 그날 목록을 본 때와, 물은 답에서 그 기록을 고른 때 가운데 나중. 그날 번호가 바뀐 일이 있을 때만 한 번 읽는다. 읽지 못하면 0 — 한 번 더 묻는다.
async function kakaoSeenAtV229194(env, talk = {}, moves = [], date = "", seq = 0, row = null) {
  if (!kakaoMovesOnV229194(moves, date).length) return 0;
  try {
    const keys = [kakaoSeenKeyV229194(talk, date), kakaoSeenKeyV229194(talk, date, Number(seq))];
    const found = await supabase(env, `/rest/v1/accountbook_settings?key=in.(${keys.map((key) => encodeURIComponent(`"${key}"`)).join(",")})&select=key,value`, { method: "GET" });
    const [list, picked] = keys.map((key) => { const seen = JSON.parse(String(safeArray(found).find((item) => item?.key === key)?.value || "null")); return seen && seen.householdId === talk.householdId && seen.date === date ? seen : null; });
    return Math.max(0, list && Number(seq) > Number(list.omitted || 0) ? Number(list.at) || 0 : 0, picked && picked.seq === Number(seq) && picked.id && picked.id === String(row?.id || "") ? Number(picked.at) || 0 : 0);
  } catch { return 0; }
}
// @build:exports-start
export {
  kakaoMovedIdsV229194, kakaoSeenAtV229194, keepKakaoListSeenV229194, keepKakaoPickedV229194,
  readKakaoMovesV229194,
};
// @build:exports-end
