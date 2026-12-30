// @build:imports-start
import { deferKakaoAfterReply } from "../runtime/leases.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import {
  rememberKakaoAskedNumberV229191, useKakaoAskedNumberV229191,
} from "./shown-number-v229191.js";
import { stableShortHash } from "./identity-chat-first.js";
import { supabase } from "../data/supabase-client.js";
// @build:imports-end
// V22.9.193: 어느 기록인지 물은 답에 보인 기록을 다음 요청도 안다. V22.9.191 은 그것을 답한 Worker 하나의 메모리에만 두어(shown-number-v229191.js 의 asked), 이어서 온 ‘지금 삭제 01번’ 이
// 다른 Worker 로 가면 알려 준 말을 그대로 보내도 같은 물음이 되풀이됐다(시험 단톡방 2026-12-30).
// 물었을 때만 설정 표에 적는다: 줄 하나 = 대화·사람·가계부·날짜·번호·지우기인가 하나이고, 값은 그 기록의 id 와 고친 시각(updated_at)·물은 때다. 기록의 내용과 금액은 적지 않는다.
// 줄마다 따로라 읽지 않고 한 번에 올린다(두 기록을 보인 답도 한 번) — 거의 동시에 온 다른 물음과 서로 덮어쓰지 않는다. 답을 보낸 뒤에 적으므로 답은 늦어지지 않는다.
// 읽는 것은 ‘지금’ 이 붙은 말이나 번호와 금액을 함께 적은 지우는 말인데 이 Worker 의 메모리에 없을 때뿐이다 — 평소 기록·목록·‘삭제 01번’ 의 DB 호출 수는 그대로다.
// 쓴 물음은 빼지 않는다: 지운 기록은 그 번호에 없고(다음 기록은 id 가 다르다), 복구하면 고친 시각이 새로 매겨져(운영 DB 의 기본값 now()) 다시 묻는다. 고친 시각을 읽지 못했으면 지우는 말은 묻는다. 지우지 못했으면 같은 말을 다시 보내면 된다.
// 열쇠의 앞머리를 수정 창(kakao_edit_v4:)과 같게 둔다: 사흘 지난 줄의 정리(recurring-auto-apply.js)와 가계부를 지울 때의 정리(households-lifecycle.js — 값의 "householdId")가 그대로 맡는다.
// 적거나 읽지 못하면 앞 판처럼 한 번 더 묻는다(묻는 쪽이 안전하다).

const KAKAO_ASKED_WINDOW_MS_V229193 = 10 * 60 * 1000;
const kakaoAskedItemV229193 = (talk, date, seq, row, erase) => ({ householdId: String(talk.householdId || ""), date: String(date || ""), seq: Number(seq), erase: !!erase, id: String(row?.id || ""), rev: String(row?.updated_at || "") });
const kakaoAskedRowKeyV229193 = (talk, { householdId, date, seq, erase }) => `kakao_edit_v4:asked:${stableShortHash(talk.room || "direct")}:${String(talk.userKey || "").slice(0, 120)}:${stableShortHash([householdId, date, seq, erase].join("|"))}`;

// 물은 답에 ‘지금 NN번’ 으로 보인 기록들(picks = [{ date, seq, row }])을 메모리와 설정 표에 적는다. 늦은 답이나 오류 답이 나가 그 물음을 아무도 보지 못했으면 적지 않는다.
async function keepKakaoAskedV229193(env, talk = {}, picks = [], erase = false) {
  const shown = picks.filter(({ row, seq, date }) => row?.id && date && Number(seq) >= 1 && Number(seq) <= 99);
  for (const { date, seq, row } of shown) rememberKakaoAskedNumberV229191(talk, date, seq, row, erase);
  if (!shown.length || !talk.userKey || !talk.householdId) return;
  await deferKakaoAfterReply(env, async () => {
    if (talk.request?.lateV229173 || talk.request?.unsentV229193) return;
    const at = Date.now(), rows = new Map(shown.map(({ date, seq, row }) => { const item = kakaoAskedItemV229193(talk, date, seq, row, erase); return [kakaoAskedRowKeyV229193(talk, item), { ...item, at }]; }));
    try {
      await supabase(env, "/rest/v1/accountbook_settings?on_conflict=key", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify([...rows].map(([key, item]) => ({ key, value: JSON.stringify(item) }))),
      });
    } catch {} // 적지 못하면 다른 Worker 는 한 번 더 묻는다
  }, { cost: 1 });
}

// 이 말이 물은 답에 보인 그 기록을 고른 것인가. 메모리에 있으면 읽지 않는다. 물은 뒤 기록이 바뀌었으면(고침·지웠다 복구함) 지우는 말은 다시 묻는다. 고치는 말은 잇달아 고칠 수 있게 id 만 본다.
async function useKakaoAskedV229193(env, talk = {}, date = "", seq = 0, row = null, erase = false) {
  if (!row?.id || !talk.userKey || !talk.householdId) return false;
  if (useKakaoAskedNumberV229191(talk, date, seq, row, erase)) return true;
  const now = kakaoAskedItemV229193(talk, date, seq, row, erase);
  let asked = null;
  try { asked = JSON.parse(String(await getSettingValueStrict(env, kakaoAskedRowKeyV229193(talk, now)) || "null")); } catch { return false; }
  return !!asked && Date.now() - Number(asked.at) < KAKAO_ASKED_WINDOW_MS_V229193 && ["householdId", "date", "seq", "erase", "id"].every((name) => asked[name] === now[name]) && (!erase || (!!now.rev && asked.rev === now.rev));
}
// @build:exports-start
export { keepKakaoAskedV229193, useKakaoAskedV229193 };
// @build:exports-end
