// V22.9.189(V188:F-24·V185:F-65): 하루 번호로 지우거나 고치는 말이 이 대화에서 마지막으로 보인 번호의 기록을 가리키는지 본다. 재현한 셋 —
//  ① ‘어제기록’ 을 보고 ‘삭제 01번’ → 오늘의 01번이 지워졌다. ② ‘수정 01번 날짜 어제’ 뒤에 앞서 본 번호로 ‘삭제 02번’ → 당겨진 다른 기록이 지워졌다.
//  ③ 단톡방에서 다른 분이 먼저 지운 뒤 ‘삭제 01번’ → 당겨진 다른 기록이 지워졌다(V22.9.185 의 복구 목록은 지운 사람 것만 안다 — shifted-number-v229185.js).
// 답에 적은 번호와 기록 id 를 대화(단톡방은 방, 1:1 은 사람)마다 10분만 기억했다가, 지금 그 번호의 기록이 다르면 바꾸지 않고 어느 기록인지 묻는다(답 글은 edit-flow-v4.js).
// 이 isolate 의 메모리에 id 만 둔다(내용·금액은 두지 않고 DB 에 쓰지 않는다). 다른 isolate 로 간 요청은 기억이 없어 앞 판과 같게 된다 — 더 나빠지지 않는다.
const KAKAO_SHOWN_WINDOW_MS_V229189 = 10 * 60 * 1000;
// 다른 분이 지운 답 바로 뒤에 온 같은 번호는 그 답을 읽기 전에 보낸 말일 수 있다. 내가 지운 것은 V22.9.185 의 규칙(20초)이 본다.
const KAKAO_SHOWN_OTHERS_HOLD_MS_V229189 = 20 * 1000;
// 어느 기록인지 물은 답을 읽고 다시 보낸 말로 보는 가장 짧은 사이(이보다 빠르면 같은 글을 잇달아 보낸 것이다).
const KAKAO_SHOWN_ASK_HOLD_MS_V229189 = 1500;
const KAKAO_SHOWN_TALKS_MAX_V229189 = 300, KAKAO_SHOWN_DAYS_MAX_V229189 = 3, KAKAO_SHOWN_NUMBER_MAX_V229189 = 99;

// 대화 → { days: Map(날짜 → Map(번호 → { id, at, was, hold, by }) + gone(지운 기록의 id)), looked: Map(사람 → { date, at }), last: { date, at } }
const KAKAO_SHOWN_V229189 = globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229189 || (globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229189 = new Map());
const kakaoShownKeyV229189 = ({ room = "", userKey = "", householdId = "" } = {}) => `${room ? `room:${room}` : `user:${userKey}`}|${householdId}`;

function kakaoShownDayV229189(talk = {}, date = "", at = Date.now()) {
  const key = kakaoShownKeyV229189(talk), seen = KAKAO_SHOWN_V229189.get(key) || { days: new Map(), looked: new Map(), last: null };
  KAKAO_SHOWN_V229189.delete(key);
  KAKAO_SHOWN_V229189.set(key, seen);
  if (KAKAO_SHOWN_V229189.size > KAKAO_SHOWN_TALKS_MAX_V229189) KAKAO_SHOWN_V229189.delete(KAKAO_SHOWN_V229189.keys().next().value);
  const day = seen.days.get(date) || new Map();
  seen.days.delete(date);
  seen.days.set(date, day);
  if (seen.days.size > KAKAO_SHOWN_DAYS_MAX_V229189) seen.days.delete(seen.days.keys().next().value);
  seen.last = { date, at };
  if (talk.userKey) {
    seen.looked.delete(talk.userKey);
    seen.looked.set(talk.userKey, { date, at });
    if (seen.looked.size > 30) seen.looked.delete(seen.looked.keys().next().value);
  }
  return day;
}

// 그날 목록을 보인 답: 번호 전체를 지금 목록으로 바꿔 적는다.
function rememberKakaoShownListV229189(talk = {}, date = "", rows = [], at = Date.now()) {
  if (!date) return;
  const day = kakaoShownDayV229189(talk, date, at);
  day.clear();
  day.gone = null;
  rows.slice(0, KAKAO_SHOWN_NUMBER_MAX_V229189).forEach((row, index) => { if (row?.id) day.set(index + 1, { id: String(row.id), at }); });
}

// 번호 하나를 보인 답(저장·수정·복구한 기록의 줄, 지운 뒤 그 번호를 이어받은 기록의 줄). row 가 없으면 그 번호를 잊는다. asked = 어느 기록인지 물은 답, deleted = 지운 기록의 id.
function rememberKakaoShownNumberV229189(talk = {}, date = "", seq = 0, row = null, { asked = false, deleted = "", at = Date.now() } = {}) {
  if (!date || !(Number(seq) >= 1) || Number(seq) > KAKAO_SHOWN_NUMBER_MAX_V229189) return;
  const day = kakaoShownDayV229189(talk, date, at), before = day.get(Number(seq));
  if (row?.id) day.gone?.delete(String(row.id));
  if (deleted) (day.gone || (day.gone = new Set())).add(String(deleted));
  if (!row?.id && !deleted) { day.delete(Number(seq)); return; }
  const was = deleted || (asked ? before?.id : "") || "";
  day.set(Number(seq), { id: String(row?.id || ""), at, ...(was ? { was: String(was), hold: asked ? KAKAO_SHOWN_ASK_HOLD_MS_V229189 : KAKAO_SHOWN_OTHERS_HOLD_MS_V229189, by: asked ? "" : String(talk.userKey || "") } : {}) });
}

// 수정 창에서 지운 기록: 그날 목록을 읽지 않아 번호를 이어받은 기록을 모른다 — 앞서 본 뒤 번호 가운데 아직 지우지 않은 첫 기록이 그것이다(사이에 본 적이 없는 번호가 있으면 비운다).
// 뒤 번호의 기억은 당기지 않는다: 앞서 본 목록의 번호로 보낸 말을 알아보는 데 쓴다.
function rememberKakaoShownDeletedV229189(talk = {}, date = "", seq = 0, deleted = "", at = Date.now()) {
  const day = KAKAO_SHOWN_V229189.get(kakaoShownKeyV229189(talk))?.days.get(date);
  let after = Number(seq) + 1, next = day?.get(after);
  while (next?.id && (next.id === String(deleted) || day.gone?.has(next.id))) next = day.get(after += 1);
  rememberKakaoShownNumberV229189(talk, date, seq, next?.id && at - next.at < KAKAO_SHOWN_WINDOW_MS_V229189 ? { id: next.id } : null, { deleted, at });
}

// rows = 지금 그날 목록(번호 순), bare = 날짜 없이 번호만 적은 말인가(‘오늘 삭제 01번’·번호와 금액을 적은 단추는 아니다).
// amount = 번호와 함께 적은 금액(물은 답의 단추가 이 꼴이다). 금액이 어느 기록인지 알려 주므로, 앞서 본 기록이 그 금액으로 다른 번호에 있을 때만 묻는다(잇달아 누른 같은 단추는 V22.9.185 가 가른다).
// 돌려주는 값: null = 묻지 않아도 된다. { day, id, same } = 앞서 본 번호는 다른 날(day)의 것이다(same = 아래 꼴이거나 null). { id, seq } = 앞서 본 그 번호의 기록 id 와 지금 번호(0 = 지금 그날 목록에 없다).
function kakaoShownMismatchV229189(talk = {}, { date = "", seq = 0, rows = [], bare = false, amount = undefined, now = Date.now() } = {}) {
  const seen = KAKAO_SHOWN_V229189.get(kakaoShownKeyV229189(talk)), fresh = (item) => !!item && now - item.at < KAKAO_SHOWN_WINDOW_MS_V229189;
  if (!seen || !(Number(seq) >= 1)) return null;
  const mine = seen.looked.get(talk.userKey), looked = fresh(mine) ? mine : seen.last;
  const same = kakaoShownSameDayV229189(seen, talk, { date, seq, rows, amount, now });
  // 다른 날의 번호를 봤어도 같은 날의 어긋남을 함께 돌려준다(same) — 다른 날 쪽만 보면, 그 기록이 옮겨지거나 지워진 뒤 묻지 않고 딴 기록을 지웠다(V189:F-11).
  if (bare && fresh(looked) && looked.date !== date) {
    const other = seen.days.get(looked.date)?.get(Number(seq));
    if (fresh(other) && other.id && String(rows[Number(seq) - 1]?.id || "") !== other.id) return { day: looked.date, id: other.id, same };
  }
  return same;
}
function kakaoShownSameDayV229189(seen, talk, { date, seq, rows, amount, now }) {
  const entry = seen.days.get(date)?.get(Number(seq));
  if (!entry || now - entry.at >= KAKAO_SHOWN_WINDOW_MS_V229189) return null;
  const held = amount === undefined && entry.was && now - entry.at < entry.hold && (!entry.by || entry.by !== String(talk.userKey || ""));
  const id = held ? entry.was : entry.id, current = rows[Number(seq) - 1] || null;
  if (!id || String(current?.id || "") === id) return null;
  const at = rows.findIndex((row) => String(row?.id || "") === id);
  if (amount !== undefined && (at < 0 || Number(rows[at].amount) !== Number(amount))) return null;
  // 지금 그 번호도, 앞서 본 기록도 없으면 부르는 곳의 ‘번호가 없어요’ 답이 맞다.
  return !current && at < 0 ? null : { id, seq: at + 1 };
}
// @build:exports-start
export {
  kakaoShownDayV229189, kakaoShownMismatchV229189, rememberKakaoShownDeletedV229189,
  rememberKakaoShownListV229189, rememberKakaoShownNumberV229189,
};
// @build:exports-end
