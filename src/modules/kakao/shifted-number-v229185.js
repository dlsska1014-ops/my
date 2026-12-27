// @build:imports-start
import { KAKAO_DELETE_WORD_V4 } from "./edit-vocabulary.js";
// @build:imports-end

// V22.9.185 N23(12-24 전체 검토 — 재현): 하루 번호는 그날 저장 순서라 한 건을 지우면 뒤 번호가 하나씩 당겨진다. 목록을 보고 ‘삭제 01번’ 다음에 ‘삭제 02번’ 을 보내면 목록의
// 02번이 아니라 03번이 지워졌고(‘수정 03번 금액 …’ 도 다음 기록의 금액을 덮었다 — 금액은 ‘복구’ 로 되돌릴 수 없다), 답에는 번호가 바뀌었다는 말이 없었다. 이제
//  ① 지운 답에 그 번호를 이어받은 기록을 한 줄로 알리고(edit-session-v4.js kakaoShiftLineV229185),
//  ② 지운 지 10분 안에 같은 사람이 같은 대화에서 그날 번호로 다시 지우거나 고치면, 지우기 전 번호로 셌을 때의 기록이 지금 번호의 기록과 다를 때만 바꾸지 않고 어느 기록인지 묻는다.
//     지우기 전 번호 = 복구 목록(지운 행·지운 때)을 지금 그날 목록에 저장 순서로 다시 끼운 것이다 — 새 칸·새 쓰기가 없다.
//  ③ 물음은 맞는 기록을 ‘지금 삭제 01번’·‘지금 수정 02번 금액 5000’ 으로 고르게 한다 — 그 답에 보인 기록이 아직 그 번호일 때만 한다(V22.9.191, shown-number-v229191.js). V22.9.190 까지는 번호와 금액을 담은
//     단추(‘02번 9000원 삭제’)를 냈는데, 번호가 또 바뀌거나 가계부를 바꾼 뒤 누르면 금액이 같은 다른 기록이 지워졌다. 그 꼴의 말은 지금도 받는다(대화에 남은 단추·손으로 적은 말).
// 이 모듈은 판정만 한다(DB·답 글 없음). 다른 사람이나 웹에서 지워 당겨진 번호는 알 수 없다(복구 목록은 지운 사람·대화마다 따로다).
const KAKAO_SHIFT_WINDOW_MS_V229185 = 10 * 60 * 1000;
// 지운 번호를 다시 지우는 말은 앞 답이 그 번호의 새 기록을 알려 주었으므로 묻지 않는다. 지운 지 20초 안이면 같은 말을 두 번 보낸 것일 수 있어 묻는다.
const KAKAO_SHIFT_REPEAT_MS_V229185 = 20 * 1000;

const KAKAO_NOW_NUMBER_V229185 = new RegExp(String.raw`^((?:\S.{0,18}\s)?)지금\s+((?:삭제|지워|지우기)\s*\d{1,2}\s*번?|\d{1,2}\s*번\s*${KAKAO_DELETE_WORD_V4}|수정\s*\d{1,2}\s*번(?:\s.*)?)$`);
// ‘지금’ 표시를 뗀 글. 받는 꼴(위)이 아니면 받은 글 그대로다(‘지금 2번 커피 5000원’ 은 기록이다).
function stripKakaoNowNumberV229185(text = "") {
  const found = String(text || "").match(KAKAO_NOW_NUMBER_V229185);
  return found ? `${found[1]}${found[2]}` : String(text || "");
}

// 번호와 금액으로 지우는 말(‘02번 9000원 삭제’·‘2번 4500 지워줘’ — 날짜 머리는 부르는 곳이 뗀다). { seq, amount } 또는 null. 한 자리 금액은 ‘원’ 을 적었을 때만이다. ‘00원’ 도 금액을 적은 말이라
// { amount: 0 } 으로 돌려주고, 부르는 곳이 그 번호의 금액과 견줘 지우지 않는다(Codex 재검토 P1-01 — 0 을 ‘금액 없음’ 으로 보아 그 번호의 기록을 지웠다).
const KAKAO_NUMBER_AMOUNT_DELETE_V229185 = new RegExp(String.raw`^(\d{1,2})\s*번\s+(\d{1,3}(?:,\d{3})+|\d{2,12}|\d(?=\s*원))\s*원?\s*(?:거|것|꺼|건|기록)?(?:을|를)?\s+${KAKAO_DELETE_WORD_V4}$`);
function kakaoNumberAmountDeleteV229185(body = "") {
  const m = String(body || "").match(KAKAO_NUMBER_AMOUNT_DELETE_V229185);
  return m ? { seq: Number(m[1]), amount: Number(m[2].replace(/,/g, "")) } : null;
}

const kakaoShiftOrderV229185 = (a = {}, b = {}) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || String(a.id).localeCompare(String(b.id));
const kakaoShiftSameV229185 = (a, b) => String(a?.id || "") === String(b?.id || "");

// rows = 지금 그날 목록(번호 순), items = 복구 목록({row, expires_at} — 지운 때 = expires_at − ttlMs), seq = 받은 번호, seenAt = 이 대화에서 그날 목록을 마지막으로 보인 때.
// 돌려주는 값: null = 묻지 않아도 된다. { current, was: [{ row, seq }], repeated } = 지금 그 번호의 기록(없으면 null), 지우기 전 그 번호였던 기록(지금 번호와 함께 둘까지), 방금 지운 번호인가.
// mine(row) = 묻는 사람이 이 대화에서 적은 기록인가(적은 사람의 카카오 식별 — 지출자 user_id 는 바꿀 수 있어 보지 않는다, Codex 재검토 P1-03).
// again = 번호와 금액을 적은 삭제의 그 금액(없으면 undefined). 그 번호의 금액이 같을 때만 본다(다르면 null — 부르는 곳이 지우지 않고 답한다): 목록을 다시 보지 않은 채 10분 안에 같은 번호의 같은 금액을 이미
// 지웠으면(같은 말을 다시 보내거나 옛 단추를 또 누른 것 — V22.9.191 부터 20초가 아니라 10분이고, 목록을 다시 봤으면 앞처럼 20초) repeated 이고, 다른 기록을 지운 사이에 금액이 같은 다른 기록이 그 번호로 당겨졌으면 그 둘을 돌려준다.
function kakaoShiftedTargetV229185({ rows = [], items = [], householdId = "", mine = () => false, date = "", seq = 0, seenAt = 0, now = 0, ttlMs = 0, repeat = false, again } = {}) {
  if (!(Number(seq) >= 1)) return null;
  const current = rows[seq - 1] || null, priced = again !== undefined;
  if (priced && (!current || Number(current.amount) !== Number(again))) return null;
  const today = items.map((item) => ({ row: item?.row, seq: Number(item?.seq || 0), at: Number(item?.expires_at || 0) - ttlMs }))
    .filter(({ row }) => row?.id && String(row.household_id || "") === String(householdId) && String(row.transaction_date || "") === String(date));
  if (priced && today.some((item) => item.seq === Number(seq) && Number(item.row.amount) === Number(again) && now - item.at < (item.at > seenAt ? KAKAO_SHIFT_WINDOW_MS_V229185 : KAKAO_SHIFT_REPEAT_MS_V229185))) return { current, was: [], repeated: true };
  const gone = today.filter(({ row, at }) => at > seenAt && now - at < KAKAO_SHIFT_WINDOW_MS_V229185 && !rows.some((other) => kakaoShiftSameV229185(other, row))).sort((a, b) => b.at - a.at);
  if (!gone.length) return null;
  // 지운 뒤에 내가 저장한 기록의 번호는 지운 뒤의 답에서만 볼 수 있다 — 지금 번호를 보고 보낸 말이다. 그사이 다른 사람이 적은 기록이면 옛 목록의 번호일 수 있어 아래에서 견준다.
  if (current && Date.parse(String(current.created_at || "")) > gone[0].at && mine(current)) return null;
  const was = [];
  let list = rows.slice(), repeated = false;
  // 가장 나중에 지운 것부터 하나씩 되살려 본다(지운 사이에 목록을 봤을 수도 있다).
  for (const { row } of gone) {
    list = [...list, row].sort(kakaoShiftOrderV229185);
    const before = list[seq - 1];
    if (!before || kakaoShiftSameV229185(before, current) || (priced && Number(before.amount) !== Number(again))) continue;
    const at = rows.findIndex((other) => kakaoShiftSameV229185(other, before));
    if (at >= 0) { if (!was.some((item) => kakaoShiftSameV229185(item.row, before))) was.push({ row: rows[at], seq: at + 1 }); }
    else if (repeat && now - (gone.find((item) => kakaoShiftSameV229185(item.row, before))?.at || 0) < KAKAO_SHIFT_REPEAT_MS_V229185) repeated = true;
  }
  if (!was.length && !(repeated && current)) return null;
  return { current, was: was.slice(0, 2), repeated: !was.length };
}

// 지운 뒤에 그날 목록을 다시 본 대화면 새 번호를 보고 보낸 말이다. 이 isolate 의 기억이라, 다른 isolate 로 간 요청은 한 번 더 물을 뿐이다(묻는 쪽이 안전하다).
const KAKAO_DAY_LIST_SEEN_V229185 = globalThis.__AB_KAKAO_DAY_LIST_SEEN_V229185 || (globalThis.__AB_KAKAO_DAY_LIST_SEEN_V229185 = new Map());
const kakaoDayListKeyV229185 = (scope = "", householdId = "", date = "") => `${scope}|${householdId}|${date}`;
// V22.9.191: 답이 실제로 나간 뒤에 적는다(부르는 곳 — 늦은 답 안내만 나간 목록은 본 것이 아니다). omitted = 답이 줄인 앞 번호의 수 — 줄인 번호는 그 앞에 본 때(low)로 남는다.
function rememberKakaoDayListSeenV229185(scope = "", householdId = "", date = "", at = 0, omitted = 0) {
  const key = kakaoDayListKeyV229185(scope, householdId, date), low = omitted > 0 ? KAKAO_DAY_LIST_SEEN_V229185.get(key)?.low || 0 : at;
  KAKAO_DAY_LIST_SEEN_V229185.delete(key);
  KAKAO_DAY_LIST_SEEN_V229185.set(key, { at, low, omitted });
  if (KAKAO_DAY_LIST_SEEN_V229185.size > 500) KAKAO_DAY_LIST_SEEN_V229185.delete(KAKAO_DAY_LIST_SEEN_V229185.keys().next().value);
}
function kakaoDayListSeenAtV229185(scope = "", householdId = "", date = "", seq = 0) {
  const seen = KAKAO_DAY_LIST_SEEN_V229185.get(kakaoDayListKeyV229185(scope, householdId, date));
  return !seen ? 0 : Number(seq) <= seen.omitted ? seen.low : seen.at;
}
// @build:exports-start
export {
  kakaoDayListSeenAtV229185, kakaoNumberAmountDeleteV229185, kakaoShiftedTargetV229185,
  rememberKakaoDayListSeenV229185, stripKakaoNowNumberV229185,
};
// @build:exports-end
