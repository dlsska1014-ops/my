// V22.9.191(V188:F-24·V185:F-65): 하루 번호로 지우거나 고치는 말이 이 대화에서 마지막으로 보인 번호의 기록을 가리키는지 본다. 재현한 셋 —
//  ① ‘어제기록’ 을 보고 ‘삭제 01번’ → 오늘의 01번이 지워졌다. ② ‘수정 01번 날짜 어제’ 뒤에 앞서 본 번호로 ‘삭제 02번’ → 당겨진 다른 기록이 지워졌다.
//  ③ 단톡방에서 다른 분이 먼저 지운 뒤 ‘삭제 01번’ → 당겨진 다른 기록이 지워졌다(V22.9.185 의 복구 목록은 지운 사람 것만 안다 — shifted-number-v229185.js).
// 답에 적은 번호와 기록 id 를 대화(단톡방은 방, 1:1 은 사람)·가계부마다 10분만 기억했다가, 지금 그 번호의 기록이 다르면 바꾸지 않고 어느 기록인지 묻는다(답 글은 edit-flow-v4.js).
// 물은 답은 바로 바꾸는 단추를 내지 않는다(번호와 금액만 담긴 단추는 번호가 또 바뀌거나 가계부를 바꾼 뒤 누르면 다른 기록을 지웠다). 대신 물은 답에 ‘지금 01번’ 으로 보인 기록을 그 사람 것으로 따로
// 적어 두고(asked — 지우기와 고치기를 따로), ‘지금 삭제 01번’ 처럼 ‘지금’ 이 붙은 말은 그 기록이 아직 그 번호일 때만 한다. 고치는지 물은 답으로 지울 수 없고, 지울 때 쓴 답은 다시 쓰지 않는다.
// 물은 답은 본 번호의 기억을 바꾸지 않는다 — 한 사람에게 물었다고 다른 사람의 물음이 풀리지 않는다.
// 이 isolate 의 메모리에만 둔다(id 와 금액 — 내용은 두지 않는다. DB 에 쓰지 않는다). 10분이 지난 것은 다음에 적을 때 지운다. 다른 isolate 로 간 요청은 기억이 없어 앞 판과 같게 된다(‘지금’ 이 붙은 말은 한 번 더 묻는다).
const KAKAO_SHOWN_WINDOW_MS_V229191 = 10 * 60 * 1000;
// 다른 분이 지운 답 바로 뒤에 온 같은 번호는 그 답을 읽기 전에 보낸 말일 수 있다. 내가 지운 것은 V22.9.185 의 규칙(20초)이 본다.
const KAKAO_SHOWN_OTHERS_HOLD_MS_V229191 = 20 * 1000;
const KAKAO_SHOWN_TALKS_MAX_V229191 = 300, KAKAO_SHOWN_DAYS_MAX_V229191 = 12, KAKAO_SHOWN_NUMBER_MAX_V229191 = 99, KAKAO_SHOWN_PEOPLE_MAX_V229191 = 30, KAKAO_SHOWN_ASKED_MAX_V229191 = 60;

// 대화 → { at, days: Map(날짜 → Map(번호 → { id, at, won, was, cut, by }) + gone(지운 기록의 id 들)), looked: Map(사람 → { date, at }), last: { date, at }, asked: Map(사람|날짜#번호|지우기인가 → { id, at }) }
const KAKAO_SHOWN_V229191 = globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191 || (globalThis.__AB_KAKAO_SHOWN_NUMBERS_V229191 = new Map());
const kakaoShownKeyV229191 = ({ room = "", userKey = "", householdId = "" } = {}) => `${room ? `room:${room}` : `user:${userKey}`}|${householdId}`;
const kakaoAskedKeyV229191 = (talk = {}, date = "", seq = 0, erase = false) => `${talk.userKey || ""}|${date}#${Number(seq)}|${erase ? "지우기" : "고치기"}`;
const kakaoShownFreshV229191 = (item, now = Date.now()) => !!item && now - item.at < KAKAO_SHOWN_WINDOW_MS_V229191;
// 가장 오래 안 쓴 것부터 버리는 Map 넣기.
function putRecentV229191(map, key, value, max) {
  map.delete(key);
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value);
  return value;
}

// 답이 실제로 보내진 뒤에만 기억한다: talk.request(요청 하나의 자리 — env.__AB_KAKAO_REQUEST)가 있으면 모아 두고, skill-handler.js 가 그 답을 돌려줄 때 적는다. 4초를 넘겨 ‘확인이 조금 늦어지고 있어요’
// 가 나간 요청이나 오류 답이 나간 요청의 번호는 아무도 보지 못했으므로 버린다. talk.request 가 없으면 바로 적는다.
function whenKakaoShownV229191(talk = {}, write = () => {}) {
  if (!talk.request) write();
  else (talk.request.shownV229191 || (talk.request.shownV229191 = [])).push(write);
}
function settleKakaoShownV229191(env = {}, sent = true) {
  const request = env?.__AB_KAKAO_REQUEST, writes = request?.shownV229191;
  if (!writes) return;
  request.shownV229191 = null;
  if (sent) for (const write of writes) write();
}

// 10분이 지난 것을 지운다: 오래 쓰지 않은 대화부터, 그리고 지금 적는 대화 안에서.
function dropOldKakaoShownV229191(state, now) {
  for (const [key, talk] of KAKAO_SHOWN_V229191) { if (kakaoShownFreshV229191(talk, now)) break; KAKAO_SHOWN_V229191.delete(key); }
  const clean = (map) => { for (const [key, item] of map) if (!kakaoShownFreshV229191(item, now)) map.delete(key); };
  clean(state.looked); clean(state.asked);
  for (const [date, day] of state.days) { clean(day); if (day.gone) for (const [id, at] of day.gone) if (now - at >= KAKAO_SHOWN_WINDOW_MS_V229191) day.gone.delete(id); if (!day.size && !day.gone?.size) state.days.delete(date); }
}
function kakaoShownTalkStateV229191(talk = {}) {
  const key = kakaoShownKeyV229191(talk), now = Date.now(), state = KAKAO_SHOWN_V229191.get(key) || { days: new Map(), looked: new Map(), last: null, asked: new Map() };
  dropOldKakaoShownV229191(state, now);
  state.at = now;
  return putRecentV229191(KAKAO_SHOWN_V229191, key, state, KAKAO_SHOWN_TALKS_MAX_V229191);
}
function kakaoShownDayV229191(talk = {}, date = "", at = Date.now()) {
  const seen = kakaoShownTalkStateV229191(talk);
  seen.last = { date, at };
  if (talk.userKey) putRecentV229191(seen.looked, talk.userKey, { date, at }, KAKAO_SHOWN_PEOPLE_MAX_V229191);
  const day = putRecentV229191(seen.days, date, seen.days.get(date) || new Map(), Infinity);
  // 자리가 모자라면 오래된 날부터 버리되 오늘은 남긴다 — 다른 분이 지난 날 기록을 잇달아 적으면 오늘 번호의 물음이 풀렸다.
  if (seen.days.size > KAKAO_SHOWN_DAYS_MAX_V229191) { const today = new Date(at + 9 * 60 * 60 * 1000).toISOString().slice(0, 10); seen.days.delete([...seen.days.keys()].find((key) => key !== today)); }
  return day;
}
const kakaoShownEntryV229191 = (row, at) => ({ id: String(row.id), at, won: Math.round(Number(row.amount ?? row.won) || 0) });

// 그날 목록을 보인 답: omitted = 답이 줄인 앞 번호의 수(‘… 외 2건(01~02번)’). 보인 번호만 지금 기록으로 바꿔 적고, 줄인 번호는 앞서 본 기억을 그대로 둔다.
function rememberKakaoShownListV229191(talk = {}, date = "", rows = [], omitted = 0) {
  if (!date) return;
  whenKakaoShownV229191(talk, () => {
    const at = Date.now(), day = kakaoShownDayV229191(talk, date, at);
    for (const seq of [...day.keys()]) if (seq > omitted) day.delete(seq);
    if (!omitted) day.gone = null;
    rows.slice(omitted, KAKAO_SHOWN_NUMBER_MAX_V229191).forEach((row, index) => { if (row?.id) day.set(omitted + index + 1, kakaoShownEntryV229191(row, at)); });
  });
}

function writeKakaoShownNumberV229191(talk, date, seq, row, deleted, at, unread = false) {
  const day = kakaoShownDayV229191(talk, date, at), id = String(row?.id || "");
  if (id) day.gone?.delete(id);
  if (deleted?.id) putRecentV229191(day.gone || (day.gone = new Map()), String(deleted.id), at, KAKAO_SHOWN_NUMBER_MAX_V229191);
  if (!id && !deleted?.id) day.delete(seq);
  else day.set(seq, { ...kakaoShownEntryV229191({ ...row, id }, at), ...(deleted?.id ? { was: String(deleted.id), cut: Math.round(Number(deleted.amount) || 0), by: String(talk.userKey || "") } : {}), ...(unread ? { unread } : {}) });
}
const kakaoShownSeqOkV229191 = (date, seq) => !!date && Number(seq) >= 1 && Number(seq) <= KAKAO_SHOWN_NUMBER_MAX_V229191;
// 번호 하나를 보인 답(저장·수정·복구한 기록의 줄, 지운 뒤 그 번호를 이어받은 기록의 줄). row 가 없으면 그 번호를 잊는다. deleted = 이 번호에서 지운 기록.
function rememberKakaoShownNumberV229191(talk = {}, date = "", seq = 0, row = null, deleted = null) {
  if (kakaoShownSeqOkV229191(date, seq)) whenKakaoShownV229191(talk, () => writeKakaoShownNumberV229191(talk, date, Number(seq), row, deleted, Date.now()));
}

// 수정 창에서 지운 기록: 그날 목록을 읽지 않아 번호를 이어받은 기록을 모른다 — 앞서 본 뒤 번호 가운데 아직 지우지 않은 첫 기록이 그것이다(사이에 본 적이 없는 번호가 있으면 비운다).
// 비운 번호에는 표시(unread)를 남긴다 — 그 뒤 다른 날(오늘)의 같은 번호를 지우거나 고치려 하면 그날 목록을 읽어 지금 그 번호의 기록과 함께 묻는다.
// 뒤 번호의 기억은 당기지 않는다: 앞서 본 목록의 번호로 보낸 말을 알아보는 데 쓴다.
function rememberKakaoShownDeletedV229191(talk = {}, date = "", seq = 0, deleted = {}) {
  if (!kakaoShownSeqOkV229191(date, seq)) return;
  whenKakaoShownV229191(talk, () => {
    const at = Date.now(), day = KAKAO_SHOWN_V229191.get(kakaoShownKeyV229191(talk))?.days.get(date);
    let after = Number(seq) + 1, next = day?.get(after);
    while (next?.id && (next.id === String(deleted.id) || day.gone?.has(next.id))) next = day.get(after += 1);
    const known = !!next?.id && kakaoShownFreshV229191(next, at);
    writeKakaoShownNumberV229191(talk, date, Number(seq), known ? next : null, deleted, at, !known);
  });
}

// 어느 기록인지 물은 답에 ‘지금 NN번’ 으로 보인 기록. 물은 그 사람 것으로만 적고, 본 번호의 기억(days·looked)은 건드리지 않는다.
function rememberKakaoAskedNumberV229191(talk = {}, date = "", seq = 0, row = null, erase = false) {
  if (!row?.id || !kakaoShownSeqOkV229191(date, seq)) return;
  whenKakaoShownV229191(talk, () => { putRecentV229191(kakaoShownTalkStateV229191(talk).asked, kakaoAskedKeyV229191(talk, date, seq, erase), { id: String(row.id), at: Date.now() }, KAKAO_SHOWN_ASKED_MAX_V229191); });
}
// 물은 답이 이 사람에게 보인 바로 그 기록이 아직 그 번호인가(10분 안). 가계부·날짜가 바뀌었거나 번호가 또 당겨졌거나, 고치는지 물은 답인데 지우는 말이면 거짓이다. 지우는 말에는 한 번만 쓴다.
function useKakaoAskedNumberV229191(talk = {}, date = "", seq = 0, row = null, erase = false, now = Date.now()) {
  const list = KAKAO_SHOWN_V229191.get(kakaoShownKeyV229191(talk))?.asked, key = kakaoAskedKeyV229191(talk, date, seq, erase), asked = list?.get(key);
  if (!row?.id || !kakaoShownFreshV229191(asked, now) || asked.id !== String(row.id)) return false;
  if (erase) list.delete(key);
  return true;
}
// 이 대화가 그날 번호로 그 기록을 그 금액으로 보인 적이 있는가(10분 안). 번호와 금액만 적은 말(‘02번 9000원 삭제’ — 대화에 남은 앞 판의 단추도 이 꼴이다)은 보인 적이 있는 기록만 바로 지운다.
// 그 번호로 보인 것이 아니면, 같은 금액으로 보인 다른 기록이 이제 그날 목록(rows)에 없을 때도 거짓이다 — 이 대화가 지운 것(gone)이 아니면 그 기록을 말한 것인지 모른다.
function kakaoShownKnownV229191(talk = {}, date = "", row = null, { seq = 0, rows = [], now = Date.now() } = {}) {
  const day = KAKAO_SHOWN_V229191.get(kakaoShownKeyV229191(talk))?.days.get(date), id = String(row?.id || ""), won = Math.round(Number(row?.amount) || 0);
  const shown = [...(day?.values() || [])].filter((entry) => entry.id && entry.won === won && kakaoShownFreshV229191(entry, now));
  if (!id || !shown.some((entry) => entry.id === id)) return false;
  return shown.includes(day.get(Number(seq))) && day.get(Number(seq)).id === id || !shown.some((entry) => entry.id !== id && !day.gone?.has(entry.id) && !rows.some((item) => String(item?.id || "") === entry.id));
}

// rows = 지금 그날 목록(번호 순), bare = 날짜 없이 번호만 적은 말인가(‘오늘 삭제 01번’·번호와 금액을 적은 말은 아니다).
// amount = 번호와 함께 적은 금액(‘01번 4500원 삭제’). 금액이 어느 기록인지 알려 주므로 앞서 본 그 번호의 기록이 그 금액이었을 때(다른 번호로 갔거나 웹에서 지워 없어졌다)와, 그 번호에서 같은 금액의 기록을 이미 지운 때만 묻는다.
// 돌려주는 값: null = 묻지 않아도 된다. { day, id, same } = 앞서 본 번호는 다른 날(day)의 것이다(same = 아래 꼴이거나 null, id 가 비면 그 번호의 기록을 지웠고 이어받은 기록을 모른다). { id, seq } = 앞서 본 그 번호의 기록 id 와 지금 번호(0 = 지금 그날 목록에 없다).
function kakaoShownMismatchV229191(talk = {}, { date = "", seq = 0, rows = [], bare = false, amount = undefined, now = Date.now() } = {}) {
  const seen = KAKAO_SHOWN_V229191.get(kakaoShownKeyV229191(talk));
  if (!seen || !(Number(seq) >= 1)) return null;
  const mine = seen.looked.get(talk.userKey), looked = kakaoShownFreshV229191(mine, now) ? mine : seen.last;
  const same = kakaoShownSameDayV229191(seen, talk, { date, seq, rows, amount, now });
  // 다른 날의 번호를 봤어도 같은 날의 어긋남을 함께 돌려준다(same) — 다른 날 쪽만 보면, 그 기록이 옮겨지거나 지워진 뒤 묻지 않고 딴 기록을 지웠다.
  if (bare && kakaoShownFreshV229191(looked, now) && looked.date !== date) {
    const other = seen.days.get(looked.date)?.get(Number(seq));
    if (kakaoShownFreshV229191(other, now) && other.unread) return { day: looked.date, id: "", same };
    if (kakaoShownFreshV229191(other, now) && other.id && String(rows[Number(seq) - 1]?.id || "") !== other.id) return { day: looked.date, id: other.id, same };
  }
  return same;
}
function kakaoShownSameDayV229191(seen, talk, { date, seq, rows, amount, now }) {
  const entry = seen.days.get(date)?.get(Number(seq)), priced = amount !== undefined;
  if (!kakaoShownFreshV229191(entry, now)) return null;
  const held = !!entry.was && (priced ? entry.cut === Number(amount) : entry.by !== String(talk.userKey || "") && now - entry.at < KAKAO_SHOWN_OTHERS_HOLD_MS_V229191);
  const id = held ? entry.was : entry.id, current = rows[Number(seq) - 1] || null;
  if (!id || String(current?.id || "") === id) return null;
  const at = rows.findIndex((row) => String(row?.id || "") === id);
  if (priced && !held && entry.won !== Number(amount)) return null;
  // 지금 그 번호도, 앞서 본 기록도 없으면 부르는 곳의 ‘번호가 없어요’ 답이 맞다.
  return !current && at < 0 ? null : { id, seq: at + 1 };
}
// @build:exports-start
export {
  kakaoShownKnownV229191, kakaoShownMismatchV229191, rememberKakaoAskedNumberV229191,
  rememberKakaoShownDeletedV229191, rememberKakaoShownListV229191, rememberKakaoShownNumberV229191,
  settleKakaoShownV229191, useKakaoAskedNumberV229191, whenKakaoShownV229191,
};
// @build:exports-end
