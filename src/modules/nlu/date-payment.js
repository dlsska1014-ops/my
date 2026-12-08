// @build:imports-start
import { explicitDateIntent, quickInputDate } from "../client/shared-input-parsers.js";
import { detectInputPayment } from "../client/shared-input-nlu.js";
import { hasDateHint } from "./transaction-parser.js";
import { normalizeText } from "./amount-parser.js";
// @build:imports-end

function normalizeDateValue(value) {
  const strict = parseDateStrict(value);
  if (strict) return strict;
  if (!hasDateHint(value)) return "";
  return extractDate(value);
}

function parseDateStrict(value) {
  let t = String(value || "").trim();
  if (!t) return "";
  t = t.replace(/\ufeff/g, "").replace(/^["']|["']$/g, "").trim();
  if (!t) return "";

  // Excel serial date, including decimal format like 45568.0
  if (/^\d{5}(?:\.\d+)?$/.test(t)) {
    const serial = Number(t);
    if (serial >= 30000 && serial <= 70000) return excelSerialDate(serial);
  }

  // 20260618 or 260618
  let m = t.match(/^(20\d{2})(\d{2})(\d{2})$/);
  if (m) return safeYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/^(\d{2})(\d{2})(\d{2})$/);
  if (m) return safeYmd(2000 + Number(m[1]), Number(m[2]), Number(m[3]));

  // ISO / datetime / Korean / dotted / dashed
  // V22.9.164 W4(AGY 검토 C B3-2): 날짜 칸 끝에 숫자가 더 붙으면(‘2026-12-100’·‘2026-12-021’) 앞 두 자리만 날짜로 읽던 것을 읽지 않는다(좁히는 쪽).
  // 가져오기·카카오 문장 모두 이 함수를 쓴다 — 날 뒤가 숫자가 아닐 때만(‘2026-12-10’·‘2026-12-10 09:00’·‘2026년 12월 10일’·‘2026.12.10(수)’) 그대로다.
  m = t.match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})(?!\d)/);
  if (m) return safeYmd(Number(m[1]), Number(m[2]), Number(m[3]));

  // YY-MM-DD, YY.MM.DD, YY/MM/DD
  m = t.match(/^(\d{2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})(?:\s|$)/);
  if (m) return safeYmd(2000 + Number(m[1]), Number(m[2]), Number(m[3]));

  // MM/DD/YYYY or MM-DD-YYYY
  m = t.match(/^(\d{1,2})\s*[.\/-]\s*(\d{1,2})\s*[.\/-]\s*(20\d{2})(?:\s|$)/);
  if (m) return safeYmd(Number(m[3]), Number(m[1]), Number(m[2]));

  // M/D/YY or M-D-YY as SheetJS often formats Excel date cells like 1/1/26.
  m = t.match(/^(\d{1,2})\s*[.\/-]\s*(\d{1,2})\s*[.\/-]\s*(\d{2})(?:\s|$)/);
  if (m) return safeYmd(2000 + Number(m[3]), Number(m[1]), Number(m[2]));

  // Korean month/day without year, only when clearly a date cell
  m = t.match(/^(\d{1,2})\s*월\s*(\d{1,2})\s*일?$/);
  if (m) {
    const now = nowKstDate();
    return safeYmd(now.getFullYear(), Number(m[1]), Number(m[2]));
  }

  return "";
}

function parseExplicitDateFromText(text) {
  const raw = normalizeText(text);
  if (!raw) return "";
  let d = parseDateStrict(raw);
  if (d) return d;

  const now = nowKstDate();
  if (/그저께|그제/.test(raw)) return formatDate(addDays(now, -2));
  if (/어제|전날/.test(raw)) return formatDate(addDays(now, -1));
  if (/내일/.test(raw)) return formatDate(addDays(now, 1));
  if (/오늘|금일|지금|방금/.test(raw)) return formatDate(now);
  const weekdayDate = resolveWeekdayPhrase(raw, now);
  if (weekdayDate) return weekdayDate;

  let m = raw.match(/(\d{1,2})\s*일\s*전/);
  if (m) return formatDate(addDays(now, -Number(m[1])));
  m = raw.match(/(\d{1,2})\s*주\s*전/);
  if (m) return formatDate(addDays(now, -Number(m[1]) * 7));
  m = raw.match(/(?:지난|저번)\s*달\s*(\d{1,2})일?/);
  if (m) return safeYmd(now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear(), now.getMonth() === 0 ? 12 : now.getMonth(), Number(m[1]));
  m = raw.match(/(?:이번\s*달|이달)\s*(\d{1,2})일?/);
  if (m) return safeYmd(now.getFullYear(), now.getMonth() + 1, Number(m[1]));
  m = raw.match(/(?:다음\s*달|담달)\s*(\d{1,2})일?/);
  if (m) return safeYmd(now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear(), now.getMonth() === 11 ? 1 : now.getMonth() + 2, Number(m[1]));
  m = raw.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일?/);
  if (m) return safeYmd(now.getFullYear(), Number(m[1]), Number(m[2]));
  return "";
}

function safeYmd(year, month, day) {
  const y = Number(year), m = Number(month), d = Number(day);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return "";
  if (y < 2000 || y > 2099 || m < 1 || m > 12 || d < 1 || d > 31) return "";
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return "";
  return formatDate(dt);
}

function excelSerialDate(serial) {
  const utc = Date.UTC(1899, 11, 30) + Math.floor(Number(serial)) * 86400000;
  const d = new Date(utc);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function extractDate(text) {
  const raw = normalizeText(text), now = nowKstDate();
  const date = quickInputDate(raw,formatDate(now));
  if (date) return date;
  if (explicitDateIntent(raw)) return "";
  const weekday = resolveWeekdayPhrase(raw,now);
  if (weekday) return weekday;
  const ago = raw.match(/(?:^|\s)(\d{1,2})\s*(일|주)\s*전(?=\s|$)/);
  if (ago) return formatDate(addDays(now,-Number(ago[1]) * (ago[2] === "주" ? 7 : 1)));
  return formatDate(now);
}

function ymd(year, month, day) {
  const d = new Date(year, month - 1, day);
  return formatDate(d);
}

// V22.9.17: 검증 전용 고정 시계. 검증 스크립트가 globalThis.__AB_QA_FIXED_NOW_MS 에 시각(ms)을
// 넣으면 KST 기준 "지금"이 그 시각이 된다. 환경변수로는 켜지지 않는다 — 운영에서 시계를
// 바꿀 길은 없다. 월말·연말에만 달라지는 화면을 아무 날에나 재현하려고 둔다.
function qaFixedNowMs() {
  const fixed = globalThis.__AB_QA_FIXED_NOW_MS;
  return Number.isFinite(fixed) && fixed > 0 ? Number(fixed) : Date.now();
}

// V22.9.77 감사 E-1: 가져오기 해석 한 번(withKstNowScope) 안에서는 KST 형식기를 하나만 만들어 다시 썼다(예전에는 행마다 하나씩).
// V22.9.80 T-27: KST 는 1988년 뒤로 서머타임이 없어 늘 UTC+9 다. 지금 시각에 9시간을 더한 UTC 날짜·시각이 곧 KST 벽시계라 Intl 형식기
// 없이 같은 값을 만든다(예전에는 범위 밖에서 부를 때마다 Intl.DateTimeFormat 을 새로 만들었다 — 빈 isolate 첫 호출 약 5ms). 형식기를
// 만들지 않으므로 범위는 할 일이 없어 그대로 부르기만 한다(가져오기 해석이 부르는 이름이라 남긴다). 돌려주는 Date 는 예전처럼 초까지만
// 담고(밀리초 0) 부를 때마다 새로 만든다(받은 쪽이 바꿔도 다음 호출에 번지지 않는다). 시각을 로컬 Date 의 필드로 담는 방식도 예전과 같다.
function withKstNowScope(task) {
  return task();
}

// V22.9.153(Codex 검토 P2): 카카오 늦은 답(kakao/request-guards.js kakaoDeferredReply)은 응답 예산(약 4초)이 지난 뒤에 글을 다시 해석하고 안전망을 본다.
// 자정을 넘기면 다음 날로 읽어, 본 처리(받은 때의 날로 저장·판정)와 다른 날짜·다른 판정을 답했다(‘2일 미용실 30000원’ 을 12-02 로 저장하고 늦은 답은 ‘1월 2일, 아직 오지
// 않은 날’ 이라 저장하지 않았다고 함 — V22.9.120 부터). 동기 작업 한 번(task) 동안만 ‘지금’ 을 받은 때(ms)로 둔다. await 가 없는 작업이라 다른 요청이 끼어들지 않고,
// 끝나면(오류여도) 앞 값으로 돌린다. 시각이 없으면(0) 그대로 부른다.
let kstNowAtMsV229153 = 0;
function withKstNowAtV229153(ms, task) {
  if (!(Number.isFinite(ms) && ms > 0)) return task();
  const before = kstNowAtMsV229153;
  kstNowAtMsV229153 = ms;
  try { return task(); } finally { kstNowAtMsV229153 = before; }
}
// V22.9.153: 답을 만드는 지금의 KST 날(YYYY-MM-DD) — 위에서 받은 때로 둔 ‘지금’ 과 상관없다. 사용자가 그 답을 읽는 날이라 ‘오늘기록’ 단추가 가리키는 날이다.
function kstReplyTodayV229153() {
  return new Date(qaFixedNowMs() + 32400000).toISOString().slice(0, 10);
}

function nowKstDate() {
  const kst = new Date((kstNowAtMsV229153 || qaFixedNowMs()) + 32400000);
  return new Date(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), kst.getUTCHours(), kst.getUTCMinutes(), kst.getUTCSeconds());
}

function addDays(date, days) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function currentMonthKst() {
  return formatDate(nowKstDate()).slice(0, 7);
}

// V22.9.26: Workers 런타임의 로컬 시간대는 UTC 다. `YYYY-MM-DDT00:00:00+09:00` 을 만들어
// getDay() 를 부르면 KST 자정 = 전날 15:00Z 라 전날 요일이 나온다. 날짜 문자열의 요일은
// UTC 자정으로 만들어 getUTCDay() 로 읽어야 어디서 돌아도 같다.
function weekdayIndexOfYmd(date = "") {
  const d = new Date(`${String(date || "").slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(d.getTime()) ? d.getUTCDay() : -1;
}

// V22.9.26: "지난주 금요일", "이번주 월요일", "다음주 일요일", "금요일" 을 날짜로 푼다.
// 주 단위 말이 없으면 오늘을 포함해 가장 가까운 지난 그 요일이다.
// V22.9.78(V77 N-12): 주 없이 ‘지난·저번 금요일’로 쓰면 오늘을 뺀 바로 앞의 그 요일이다(금요일에 쓰면 7일 전).
// V22.9.81: ‘지지난주·저저번주’(두 주 전)·‘지지난·저저번’(지난 금요일보다 한 주 앞)·‘지난번’(= 지난)·‘이번’(= 이번주)·
// ‘다음·오는 금요일’(오늘을 뺀 바로 다음 그 요일)도 quickInputDate 와 같게 푼다.
const AB_WEEKDAY_PHRASE = /(?:(지지난\s*주|저저번\s*주|지난\s*주|저번\s*주|전주|이번\s*주|금주|다음\s*주|내주|지지난번|지지난|저저번|지난번|지난|저번|이번|다음|(?:돌아|다가)?오는)\s*)?([월화수목금토일])요일/;
function resolveWeekdayPhrase(raw = "", now = nowKstDate()) {
  const m = String(raw || "").match(AB_WEEKDAY_PHRASE);
  if (!m) return "";
  const target = "일월화수목금토".indexOf(m[2]);
  if (target < 0) return "";
  const mondayBased = (idx) => (idx + 6) % 7;
  const word = String(m[1] || "").replace(/\s+/g, "");
  const scope = word === "지난번" ? "지난" : word === "지지난번" ? "지지난" : /오는$/.test(word) ? "오는" : word;
  const diff = mondayBased(target) - mondayBased(now.getDay());
  const back = (7 - diff) % 7 || 7;
  let offset;
  if (scope === "이번주" || scope === "금주" || scope === "이번") offset = diff;
  else if (scope === "다음주" || scope === "내주") offset = diff + 7;
  else if (scope === "다음" || scope === "오는") offset = (diff + 7) % 7 || 7;
  else if (scope === "지난" || scope === "저번") offset = -back;
  else if (scope === "지지난" || scope === "저저번") offset = -back - 7;
  else if (scope === "지지난주" || scope === "저저번주") offset = diff - 14;
  else if (scope) offset = diff - 7;
  else offset = -((7 - diff) % 7);
  return formatDate(addDays(now, offset));
}

// 월은 01~12만 허용한다. 형식만 맞고 범위를 벗어난 값(2026-13, 2026-00)은
// 그대로 `transaction_date=gte.2026-13-01` 같은 날짜 리터럴이 되어 Postgres가
// 22008로 거절하고 화면이 500으로 끝난다.
function validMonth(value) {
  return /^20\d{2}-(?:0[1-9]|1[0-2])$/.test(String(value || "")) ? String(value) : null;
}

function normalizePaymentMethod(value) {
  const t = normalizeText(value);
  if (!t) return "";
  return detectPaymentMethod(t);
}

// V22.9.79: 결제수단 판정의 본문(낱말 끝 조건·N-13 띄어 쓴 이름 제외)은 화면 빠른 입력과 함께 쓰는 공유 함수
// (client/shared-input-nlu.js detectInputPayment·inputPaymentPatterns)로 옮겼다. 홈 인라인 스크립트의 옛 사본이 V22.9.77 N-1 수정 뒤에도
// "토스트"를 결제수단 ‘토스’로 읽던 것(V77 N-11)을 없애려고 서버와 화면이 한 함수를 쓴다.
function detectPaymentMethod(text) {
  return detectInputPayment(normalizeText(text));
}
// @build:exports-start
export {
  addDays, currentMonthKst, detectPaymentMethod, extractDate, formatDate, kstReplyTodayV229153,
  normalizeDateValue, normalizePaymentMethod, nowKstDate, parseDateStrict, qaFixedNowMs,
  resolveWeekdayPhrase, safeYmd, validMonth, weekdayIndexOfYmd, withKstNowAtV229153,
  withKstNowScope,
};
// @build:exports-end
