// @build:imports-start
import { deferKakaoAfterReply } from "../runtime/leases.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import {
  rememberKakaoAskedNumberV229191, useKakaoAskedNumberV229191,
} from "./shown-number-v229191.js";
import { stableShortHash } from "./identity-chat-first.js";
import { supabase } from "../data/supabase-client.js";
// @build:imports-end
// V22.9.193: 어느 기록인지 물은 답에 보인 기록을 다음 요청도 안다. V22.9.191 은 그것을 답한 Worker 하나의 메모리에만 두어(shown-number-v229191.js 의 asked), 이어서 온 ‘지금 삭제 01번’ 이
// 다른 Worker 로 가면 알려 준 말을 그대로 보내도 같은 물음이 되풀이됐다(시험 단톡방 2026-12-30 — 기억이 있어야 하는 여덟 번 가운데 네 번).
// 물었을 때만 설정 표의 한 줄(대화·사람마다)에 가계부·날짜·번호·기록 id·지우기인가·물은 때를 적는다. 기록의 내용과 금액은 적지 않는다. 답을 보낸 뒤에 적으므로 답은 늦어지지 않고,
// 읽는 것은 ‘지금’ 이 붙은 말이나 번호와 금액을 함께 적은 지우는 말인데 이 Worker 의 메모리에 없을 때뿐이다 — 평소 기록·목록·‘삭제 01번’ 의 DB 호출 수는 그대로다.
// 열쇠의 앞머리를 수정 창(kakao_edit_v4:)과 같게 둔다: 사흘 지난 줄의 정리(recurring-auto-apply.js)와 가계부를 지울 때의 정리(households-lifecycle.js — 값의 "householdId")가 그대로 맡는다.
// 적거나 읽지 못하면 앞 판처럼 한 번 더 묻는다(묻는 쪽이 안전하다).

const KAKAO_ASKED_WINDOW_MS_V229193 = 10 * 60 * 1000, KAKAO_ASKED_ITEMS_MAX_V229193 = 12;
const kakaoAskedRowKeyV229193 = (talk = {}) => `kakao_edit_v4:asked:${stableShortHash(talk.room || "direct")}:${String(talk.userKey || "").slice(0, 120)}`;
const sameAskedV229193 = (a, b) => a.householdId === b.householdId && a.date === b.date && a.seq === b.seq && a.erase === b.erase;
const askedItemV229193 = (talk, date, seq, id, erase) => ({ householdId: String(talk.householdId || ""), date: String(date || ""), seq: Number(seq), erase: !!erase, id: String(id || "") });

// 물은 지 10분이 안 된 것만 돌려준다. 읽지 못하면 던진다.
async function readKakaoAskedRowV229193(env, talk) {
  const raw = await getSettingValueStrict(env, kakaoAskedRowKeyV229193(talk));
  let value = raw;
  try { if (typeof raw === "string" && raw) value = JSON.parse(raw); } catch { value = null; }
  const now = Date.now();
  return safeArray(value?.items).filter((item) => item?.id && now - Number(item.at) < KAKAO_ASKED_WINDOW_MS_V229193);
}
const writeKakaoAskedRowV229193 = (env, talk, items) => supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
  method: "POST",
  headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  body: JSON.stringify({ key: kakaoAskedRowKeyV229193(talk), value: items.length ? JSON.stringify({ items }) : "" }),
});

// 물은 답에 ‘지금 NN번’ 으로 보인 기록들(picks = [{ date, seq, row }])을 메모리와 설정 표에 적는다. 늦은 답이나 오류 답이 나가 그 물음을 아무도 보지 못했으면 적지 않는다.
async function keepKakaoAskedV229193(env, talk = {}, picks = [], erase = false) {
  const shown = picks.filter(({ row, seq, date }) => row?.id && date && Number(seq) >= 1 && Number(seq) <= 99);
  for (const { date, seq, row } of shown) rememberKakaoAskedNumberV229191(talk, date, seq, row, erase);
  if (!shown.length || !talk.userKey || !talk.householdId) return;
  await deferKakaoAfterReply(env, async () => {
    if (talk.request?.lateV229173 || talk.request?.unsentV229193) return;
    try {
      const at = Date.now(), items = shown.map(({ date, seq, row }) => ({ ...askedItemV229193(talk, date, seq, row.id, erase), at }));
      const before = await readKakaoAskedRowV229193(env, talk);
      await writeKakaoAskedRowV229193(env, talk, [...before.filter((old) => !items.some((item) => sameAskedV229193(old, item))), ...items].slice(-KAKAO_ASKED_ITEMS_MAX_V229193));
    } catch {} // 적지 못하면 다른 Worker 는 한 번 더 묻는다
  }, { cost: 2 });
}

// 이 말이 물은 답에 보인 그 기록을 고른 것인가. 메모리에 있으면 읽지 않는다. 지우는 말에 쓴 물음은 설정 표에서도 뺀다(답을 보낸 뒤) — 복구한 뒤 같은 말을 다시 보내면 다시 묻는다.
async function useKakaoAskedV229193(env, talk = {}, date = "", seq = 0, row = null, erase = false) {
  if (!row?.id || !talk.userKey || !talk.householdId) return false;
  const picked = askedItemV229193(talk, date, seq, row.id, erase), same = (item) => sameAskedV229193(item, picked) && item.id === picked.id;
  const known = useKakaoAskedNumberV229191(talk, date, seq, row, erase) || (await readKakaoAskedRowV229193(env, talk).catch(() => [])).some(same);
  if (known && erase) await deferKakaoAfterReply(env, async () => {
    try {
      const items = await readKakaoAskedRowV229193(env, talk), left = items.filter((item) => !same(item));
      if (left.length < items.length) await writeKakaoAskedRowV229193(env, talk, left);
    } catch {}
  }, { cost: 2 });
  return known;
}
// @build:exports-start
export { keepKakaoAskedV229193, useKakaoAskedV229193 };
// @build:exports-end
