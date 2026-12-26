// @build:imports-start
import {
  boundedRuntimeNumber, markKakaoNluOutcomeV229148, rememberOpsEvent,
} from "../runtime/ops-telemetry.js";
import { foreignCurrencyAmountIn } from "../client/shared-input-nlu.js";
import { deferKakaoAfterReply, safeError } from "../runtime/leases.js";
import { MAX_TRANSACTION_AMOUNT } from "../admin/transactions-households.js";
import { getSettingValueStrict } from "../admin/settings-audit-pages.js";
import { safeArray } from "../admin/backup-compare.js";
import { saveSettingValue } from "../my/reports-premium.js";
import { hasDatabaseRoom } from "../auth/kakao-account-link.js";
import {
  KAKAO_QR_MESSAGE_MAX_V229127, KAKAO_RECORD_MENTION_BUTTON, kakaoText,
} from "./response-builders.js";
import { optionalWithin } from "./request-guards.js";
import { kakaoRecordSentenceRowV229188 } from "./skill-handler.js";
import { formatDate, nowKstDate, qaFixedNowMs, withKstNowAtV229153 } from "../nlu/date-payment.js";
import { numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.188 외화 한 줄(설계서 fx-travel 3~6절): ‘라멘 2400엔’·‘호텔 $180’ 처럼 외화 한 건을 보낸 말에 원화로 바꾼 금액과 그 금액으로 기록하는 단추를 답한다.
// 저장하지 않는다 — 단추(또는 그대로 보낼 문장 ‘라멘 19809원’)를 보내면 지금 있는 원화 기록 길로 들어간다. 저장·중복 막기·수정 창·예산 단계의 코드는 바꾸지 않았다.
//   · 앞: skill-handler.js kakaoRouteFactsV229165 가 readKakaoFxV229188 로 읽히는 말이면 기록 0건으로 두고 기호(‘$180’)를 낱말(‘180달러’)로 바꾼다 → 모르는 말과 같은 길로 간다.
//   · 끝: transaction-save.js 의 ‘읽은 기록 0건’ 답이 kakaoFxReplyV229188 을 먼저 본다.

// 끄는 운영 변수(넣지 않는 것이 기본). 켜면 외화 말의 답이 앞 판 그대로가 된다. 나라 이름이 붙은 달러 등을 외화로 보는 판정(client/shared-input-nlu.js)은 끄지 않는다.
function kakaoFxOnV229188(env = {}) {
  return !/^(?:1|true|on|yes)$/i.test(String(env?.KAKAO_FX_DISABLED || "").trim());
}

// 읽는 통화 열 가지. name = 답의 금액 뒤에 붙이는 이름, unit = 환율 줄의 왼쪽, per = 환율을 적는 단위, near = 2026-12 의 1단위 원 값(절반~두 배 밖의 값은 쓰지 않는다).
const KAKAO_FX_V229188 = Object.freeze({
  JPY: { name: "엔", unit: "100엔", per: 100, near: 8.25, words: ["엔", "엔화", "円"] },
  USD: { name: "달러", unit: "1달러(미국)", per: 1, near: 1337, words: ["달러", "미국달러", "미국 달러", "불"] },
  EUR: { name: "유로", unit: "1유로", per: 1, near: 1429, words: ["유로"] },
  CNY: { name: "위안", unit: "1위안(중국)", per: 1, near: 200, words: ["위안"] },
  VND: { name: "동", unit: "100동(베트남)", per: 100, near: 0.0514, words: ["동", "베트남동", "베트남 동"] },
  THB: { name: "바트", unit: "1바트(태국)", per: 1, near: 39.3, words: ["바트"] },
  TWD: { name: "대만달러", unit: "1대만달러", per: 1, near: 40.4, words: ["대만달러", "대만 달러"] },
  HKD: { name: "홍콩달러", unit: "1홍콩달러", per: 1, near: 170, words: ["홍콩달러", "홍콩 달러"] },
  PHP: { name: "필리핀페소", unit: "1필리핀페소", per: 1, near: 20.8, words: ["필리핀페소", "필리핀 페소"] },
  SGD: { name: "싱가포르달러", unit: "1싱가포르달러", per: 1, near: 1028, words: ["싱가포르달러", "싱가포르 달러", "싱달러"] },
});
const KAKAO_FX_WORDS_V229188 = Object.entries(KAKAO_FX_V229188).flatMap(([code, fx]) => fx.words.map((word) => [word, code])).sort((a, b) => b[0].length - a[0].length);

// 읽기 규칙 한 벌(처음 외화 말이 왔을 때 한 번 만든다). 한 줄에 숫자 뭉치 하나·거기에 붙은(빈칸 하나까지) 통화 하나·통화 뒤가 끝이거나 빈칸·날짜와 결제수단을 뺀 내용이 있음 —
// 하나라도 어긋나면 읽지 않는다(지금처럼 되묻는다). 금액 읽기를 넓히는 것이 아니라 정확한 꼴 하나만 받는 것이다.
function kakaoFxRulesV229188() {
  if (kakaoFxRulesV229188.cache) return kakaoFxRulesV229188.cache;
  const han = "일이삼사오육칠팔구십백천만억", words = KAKAO_FX_WORDS_V229188.map(([word]) => word).join("|");
  const number = String.raw`(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?:(만)(?:\s?(\d)천)?|(천))?`;
  const plain = "오늘밤|어제밤|어젯밤|(?:지난|이번)\\s?주\\s?[월화수목금토일]요일|(?:신용|체크)?카드로|현금으로|오늘|어제|그제|그저께|엊그제|내일|지난\\s?주|이번\\s?주|[월화수목금토일]요일|카드|현금|체크|체크카드|신용카드|금액|내용|가격|지출|기록|얼마|총|합계";
  return (kakaoFxRulesV229188.cache = {
    maybe: /\$|엔|円|달러|불|유로|위안|동|바트|페소/,
    after: new RegExp(`(?<![\\d.,${han}])${number}\\s?(${words}|\\$)(?=$|\\s)`),
    sign: new RegExp(String.raw`(?<![A-Za-z가-힣\d])(?:US)?\$\s?${number}(?=$|\s)`),
    // 고른 금액을 뺀 나머지에 있으면 안 되는 것: 다른 숫자·돈 기호, 통화 낱말, 원화, 한글 수(‘천엔’·‘오천원’), 다른 나라 돈의 영문 코드, 따로 떨어진 ‘원’(‘$100 원’).
    extra: [
      /\d|[$€£¥￥₫฿₱₩]/, new RegExp(`(?:^|\\s)(?:${words})(?=$|\\s)`), new RegExp(`[\\d${han}]\\s?원|한화|원화`), new RegExp(`(?:^|\\s)[${han}]+(?=$|\\s)`), new RegExp(`[${han}]\\s?(?:${words})(?=$|\\s)`),
      /(?<![A-Za-z])(?:CAD|AUD|NZD|HKD|TWD|NTD|SGD|MOP|USD|JPY|EUR|CNY|RMB|VND|THB|PHP|GBP|CHF|MYR|IDR|INR|KRW|NT|HK)(?![A-Za-z])/i, /(?:^|\s)원(?=$|\s)/, /(?:^|\s)[-−~+×*=](?:\s|$)/,
    ],
    // 지금도 따로 다루는 말(환전·예산·정산·고치기·취소·환불)이거나, 셈이 더 들거나(나누기·할인), 쓴 돈이 아니거나(받은 돈·보낸 돈·안 산 것) 저장했다는 말.
    not: /환율|환전|예산|정산|수정|삭제|취소|환불|반품|빌려|빌린|갚|더치|나눠|나누|나눔|나눴|나눈|각자|인당|각각|씩|반반|빼고|할인|쿠폰|받|보낸|보냈|보내|송금|입금|이체|돌려|용돈|월급|수입|둘이|셋이|넷이|(?:두|세|네|다섯|여섯|몇)\s?명|(?:^|\s)각(?=$|\s)|몫|엔빵|뿜빠이|지\s?마|말아|말고|저장|기록했|급여|매출|이자|배당|환급|상금|장학금|못\s?(?:샀|사|먹|갔|씀)|안\s?(?:샀|썼|씀|삼|먹|갔|감|함|했|해)/,
    // 나라를 적지 않은 ‘달러’·‘$’ 는 미국 달러로 본다 — 다른 달러를 쓰는 곳이 적혀 있으면 되묻는다(‘홍콩 택시 $100’).
    land: /캐나다|밴쿠버|토론토|호주|시드니|멜버른|브리즈번|골드코스트|홍콩|대만|타이베이|타이페이|타이중|가오슝|싱가포르|싱가폴|뉴질랜드|오클랜드|마카오|브루나이|피지/,
    house: /관리비|아파트|주차|경비|택배|현관|라인|상가|주민/,
    plain: new RegExp(`(?:^|\\s)(?:${plain})(?=$|\\s)`, "g"),
    day: /(?:^|\s)(?:(?:지난|이번)\s?주\s?[월화수목금토일]요일|[월화수목금토일]요일|오늘|어제|그저께|그제|엊그제)(?=$|\s)/,
  });
}

// 외화 한 건으로 읽히면 { code, value, text, index, length } — index·length 는 금액과 통화가 차지한 자리다. 아니면 null.
function readKakaoFxV229188(text = "") {
  const rule = kakaoFxRulesV229188(), raw = String(text || "").trim();
  if (raw.length > 80 || /[\r\n\v\f\u0085\u2028\u2029]/.test(raw)) return null;
  const t = raw.normalize("NFKC").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").replace(/\s+/g, " ").trim();
  if (t.length > 60 || !/\d/.test(t) || !rule.maybe.test(t)) return null;
  const worded = t.match(rule.after), m = worded || t.match(rule.sign);
  if (!m) return null;
  const code = worded && worded[6] !== "$" ? KAKAO_FX_WORDS_V229188.find(([word]) => word === worded[6])[1] : "USD";
  const head = t.slice(0, m.index), rest = `${head} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").trim();
  if (rule.extra.some((re) => re.test(rest)) || /[-−~+×*=]\s?$/.test(head) || rule.not.test(t)) return null;
  if (!/[가-힣A-Za-z]/.test(rest.replace(rule.plain, " ").replace(rule.plain, " "))) return null;
  if (code === "USD" && !(worded && /미국/.test(worded[6])) && rule.land.test(rest)) return null;
  // 소수는 ‘만·천’ 과 함께 쓰지 않고, 소수가 없는 통화(엔·동)에는 받지 않는다. 0 으로 시작하는 수는 ‘0.50달러’ 뿐이다.
  if ((m[2] && (m[3] || m[5] || code === "JPY" || code === "VND")) || (/^0/.test(m[1]) && !(m[1] === "0" && m[2]))) return null;
  let value = Number(m[1].replace(/,/g, "")) + Number(m[2] || 0);
  if (m[3]) value = value * 10000 + Number(m[4] || 0) * 1000;
  if (m[5]) value *= 1000;
  // ‘점심 12엔 만나자’ 의 ‘엔’ 은 조사다. ‘2101동’·‘1,203동’ 은 건물 번호다 — 만 동 아래는 ‘8,000동’·‘8천동’ 처럼 500 단위로 적었거나 ‘베트남동’ 일 때만 읽는다.
  if (!(value > 0) || (code === "JPY" && value < 100)) return null;
  if (code === "VND" && (rule.house.test(rest) || (value < 10000 && !/베트남/.test(worded[6]) && !(value % 500 === 0 && (m[5] || m[1].includes(",")))))) return null;
  return { code, value, text: t, index: m.index, length: m[0].length };
}

const kakaoFxPutV229188 = (fx, piece) => `${fx.text.slice(0, fx.index)}${piece}${fx.text.slice(fx.index + fx.length)}`;
const kakaoFxLabelV229188 = (fx) => `${fx.value.toLocaleString("en-US", { maximumFractionDigits: 2 })}${KAKAO_FX_V229188[fx.code].name}`;
// 기호·한자로 적은 말(‘호텔 $180’·‘라멘 1200円’)을 낱말 꼴(‘호텔 180달러’)로 — 두 꼴이 같은 길로 가게 한다. 낱말로 적은 말은 받은 글 그대로다.
function kakaoFxWordTextV229188(fx, utterance = "") {
  return /[$円]/.test(fx.text) ? kakaoFxPutV229188(fx, `${fx.value}${KAKAO_FX_V229188[fx.code].words[0]}`) : utterance;
}
// won = 1단위의 원 값. 외화는 소수 둘째 자리, 환율은 소수 여섯째 자리의 정수로 곱하고 한 번만 반올림한다(소수 곱셈의 끝자리에서 반올림이 갈리지 않게).
function kakaoFxWonV229188(fx, won) {
  return Number((BigInt(Math.round(fx.value * 100)) * BigInt(Math.round(won * 1e6)) + 50000000n) / 100000000n);
}
// 단추가 보낼 원화 기록 문장. ‘어제’·‘지난주 토요일’ 은 받은 날 기준의 날짜(date — YYYY-MM-DD)로 굳힌다 — 자정을 넘겨 눌러도 같은 날에 기록된다.
function kakaoFxSentenceV229188(fx, won, date = "") {
  const rule = kakaoFxRulesV229188(), text = kakaoFxPutV229188(fx, `${won}원`);
  if (!date || !rule.day.test(text)) return text;
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} ${text.replace(rule.day, " ").replace(/\s+/g, " ").trim()}`;
}

// ── 환율 ────────────────────────────────────────────────────────────────
// 출처 Frankfurter(https://frankfurter.dev — 중앙은행들의 기준 환율, 열쇠 없음). 보내는 것은 통화 이름뿐이다. 외화 말이 왔을 때만, 받은 지 하루가 지났으면 한 번 받는다.
// 두는 곳 = 설정 표 한 줄 { at: 받은 때, won: { JPY: [1엔의 원 값, 기준일] … } }. 열 통화가 모두 온 때만 줄 전체를 바꾼다 — 두 요청이 겹쳐도 어느 쪽이 남든 온전하다.
const KAKAO_FX_RATES_KEY_V229188 = "fx-rates:v1";
const KAKAO_FX_RATES_URL_V229188 = `https://api.frankfurter.dev/v2/rates?base=KRW&quotes=${Object.keys(KAKAO_FX_V229188).join(",")}`;
const KAKAO_FX_FRESH_MS_V229188 = 24 * 60 * 60 * 1000, KAKAO_FX_RETRY_MS_V229188 = 10 * 60 * 1000;
const KAKAO_FX_STALE_DAYS_V229188 = 7, KAKAO_FX_FETCH_MS_V229188 = 1200, KAKAO_FX_READ_MS_V229188 = 800;
// 이 Worker 가 마지막으로 읽거나 받은 값과, 받지 못한 뒤 다시 받아 볼 때. 이름은 검사가 비울 수 있게 globalThis 에 둔다(다른 메모리 표와 같은 꼴).
const AB_KAKAO_FX_RATES_V229188 = (globalThis.__AB_KAKAO_FX_RATES_V229188 ||= new Map());

function kakaoFxCleanRatesV229188(won = {}) {
  const out = Object.create(null);
  for (const [code, fx] of Object.entries(KAKAO_FX_V229188)) {
    const [rate, date] = Array.isArray(won?.[code]) ? won[code] : [];
    if (Number(rate) >= fx.near / 2 && Number(rate) <= fx.near * 2 && /^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) out[code] = [Number(rate), String(date)];
  }
  return out;
}

async function fetchKakaoFxRatesV229188(env, waitMs) {
  const budget = env?.__AB_DB_BUDGET;
  if (budget) budget.used = Number(budget.used || 0) + 1; // 바깥 요청도 요청 하나의 한도(50)에 든다.
  const response = await fetch(KAKAO_FX_RATES_URL_V229188, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(waitMs) });
  if (!response.ok) throw new Error(`fx_rates_${response.status}`);
  const text = await response.text();
  if (text.length > 20000) throw new Error("fx_rates_too_long");
  // rate 는 1원이 그 통화로 얼마인가다. 1단위의 원 값으로 뒤집고 소수 여섯째 자리까지 둔다.
  const won = Object.create(null);
  for (const row of safeArray(JSON.parse(text))) if (row?.base === "KRW" && Number(row.rate) > 0) won[String(row.quote)] = [Math.round(1e6 / Number(row.rate)) / 1e6, row.date];
  return kakaoFxCleanRatesV229188(won);
}

// 지금 쓸 환율 { code: [원 값, 기준일] }. 못 받으면 마지막 값(없으면 빈 값). waitMs = 이 답이 쓸 수 있는 남은 시간.
async function kakaoFxRatesV229188(env, waitMs = 0) {
  const now = qaFixedNowMs(), started = Date.now(), left = () => waitMs - (Date.now() - started);
  const fresh = (saved) => !!saved && now - saved.at < KAKAO_FX_FRESH_MS_V229188 && now >= saved.at - 60000;
  let saved = AB_KAKAO_FX_RATES_V229188.get("rates") || null;
  if (!fresh(saved) && hasDatabaseRoom(env, 1)) {
    try {
      const raw = await optionalWithin(getSettingValueStrict(env, KAKAO_FX_RATES_KEY_V229188), Math.min(KAKAO_FX_READ_MS_V229188, left()), "");
      const value = raw ? JSON.parse(raw) : null, at = Date.parse(String(value?.at || ""));
      if (Number.isFinite(at) && (!saved || at > saved.at)) saved = { at, won: kakaoFxCleanRatesV229188(value.won) };
    } catch (_) { /* 읽지 못했으면 새로 받아 본다 */ }
    if (saved) AB_KAKAO_FX_RATES_V229188.set("rates", saved);
  }
  if (fresh(saved)) return saved.won;
  const wait = Math.min(KAKAO_FX_FETCH_MS_V229188, left());
  if (wait < 200 || now < Number(AB_KAKAO_FX_RATES_V229188.get("retryAt") || 0) || !hasDatabaseRoom(env, 2)) return saved?.won || {};
  try {
    const won = await fetchKakaoFxRatesV229188(env, wait);
    if (Object.keys(won).length !== Object.keys(KAKAO_FX_V229188).length) {
      AB_KAKAO_FX_RATES_V229188.set("retryAt", now + KAKAO_FX_RETRY_MS_V229188);
      return { ...(saved?.won || {}), ...won };
    }
    const next = { at: now, won };
    AB_KAKAO_FX_RATES_V229188.set("rates", next);
    await deferKakaoAfterReply(env, () => optionalWithin(saveSettingValue(env, KAKAO_FX_RATES_KEY_V229188, { at: new Date(now).toISOString(), won }), 5000, null), { cost: 1 });
    return won;
  } catch (err) {
    AB_KAKAO_FX_RATES_V229188.set("retryAt", now + KAKAO_FX_RETRY_MS_V229188);
    rememberOpsEvent({ kind: "fx_rates_unavailable", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
    return saved?.won || {};
  }
}

// ── 답 ──────────────────────────────────────────────────────────────────
const KAKAO_FX_ASK_TEXT_V229188 = "외화는 ‘라멘 2400엔’처럼 한 건씩 보내 주세요. 원화로 바꿔 보여 드려요.\n다른 통화는 원화로 적어 주세요(예: 커피 13000원).\n이번 메시지는 저장하지 않았어요.";
const KAKAO_FX_NO_RATE_TEXT_V229188 = "지금은 환율을 불러오지 못했어요. 원화로 바꿔 적어 주세요(예: 커피 13000원).\n이번 메시지는 저장하지 않았어요.";
function kakaoFxAskReplyV229188(env, { room = false, text = KAKAO_FX_ASK_TEXT_V229188 } = {}) {
  markKakaoNluOutcomeV229148(env, "fx_ask", text);
  return kakaoText(text, room ? [{ ...KAKAO_RECORD_MENTION_BUTTON }] : []);
}

const kakaoFxNumberV229188 = (value) => Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// 읽은 기록이 0건인 말의 답. 외화와 상관없는 말이면 null(부르는 곳이 예전 답을 한다).
//   · 읽히는 외화 한 건 → 환산 금액과 단추(state = skill-handler.js 가 남긴 { fx, receivedAtMs })   · 외화인데 정한 꼴이 아님 → 되묻기
async function kakaoFxReplyV229188(env, { utterance = "", room = false, handlerStartedAt = 0 } = {}) {
  if (!kakaoFxOnV229188(env)) return null;
  const state = env?.__AB_KAKAO_REQUEST?.fxV229188 || null, fx = state?.fx || readKakaoFxV229188(utterance);
  // ‘3동 사람들’ 은 건물 번호일 수 있어 ‘동’ 은 큰 수일 때만 외화로 묻는다.
  if (!fx) return foreignCurrencyAmountIn(utterance.replace(/(^|[^\d,.])(\d{1,4})(\s?)동/g, "$1$2$3 "), { words: true }) ? kakaoFxAskReplyV229188(env, { room }) : null;
  const receivedAtMs = Number(state?.receivedAtMs || 0), info = KAKAO_FX_V229188[fx.code];
  const budgetMs = boundedRuntimeNumber(env?.KAKAO_RESPONSE_BUDGET_MS, 4000, 200, 4700);
  const rates = await kakaoFxRatesV229188(env, budgetMs - 500 - (handlerStartedAt ? Date.now() - handlerStartedAt : 0));
  const [rate, date] = rates[fx.code] || [], today = withKstNowAtV229153(receivedAtMs, () => formatDate(nowKstDate()));
  const age = (Date.parse(today) - Date.parse(String(date || ""))) / 86400000;
  if (!rate || !(age >= -1 && age <= KAKAO_FX_STALE_DAYS_V229188)) return kakaoFxAskReplyV229188(env, { room, text: KAKAO_FX_NO_RATE_TEXT_V229188 });
  // 보낼 문장이 라우터와 같은 판정으로 ‘한 건·그 금액·지출’ 로 저장될 때만 보인다(되묻기·명령·저장 상한에 걸리는 말이면 되묻는다).
  const won = kakaoFxWonV229188(fx, rate), check = (sentence) => kakaoRecordSentenceRowV229188(sentence, {}, receivedAtMs);
  const first = won > 0 && won <= MAX_TRANSACTION_AMOUNT ? check(kakaoFxSentenceV229188(fx, won)) : null;
  const sentence = first ? kakaoFxSentenceV229188(fx, won, first.transaction_date) : "", row = first && check(sentence);
  if (!row || row.type !== "expense" || Number(row.amount) !== won || row.transaction_date !== first.transaction_date) return kakaoFxAskReplyV229188(env, { room });
  const pressable = room ? sentence.length <= 14 : sentence.length <= KAKAO_QR_MESSAGE_MAX_V229127;
  const text = [
    `${kakaoFxPutV229188(fx, kakaoFxLabelV229188(fx))} → ${numberWithCommas(won)}원`,
    `💱 ${info.unit} = ${kakaoFxNumberV229188(rate * info.per)}원 · ${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일 기준 환율`,
    pressable ? `${room ? "돈 낸 분이 " : ""}아래 단추를 누르면 저장돼요. 아직 저장하지 않았어요.` : `아직 저장하지 않았어요. ${room ? "돈 낸 분이 " : ""}아래처럼 보내 주세요.\n• ${sentence}`,
  ].join("\n");
  markKakaoNluOutcomeV229148(env, "fx_shown", text);
  const button = room ? sentence : `${numberWithCommas(won)}원 저장`;
  return kakaoText(text, pressable ? [[button.length <= 14 ? button : "이 금액으로 저장", sentence]] : room ? [{ ...KAKAO_RECORD_MENTION_BUTTON }] : []);
}
// @build:exports-start
export {
  KAKAO_FX_ASK_TEXT_V229188, kakaoFxAskReplyV229188, kakaoFxOnV229188, kakaoFxReplyV229188,
  kakaoFxWordTextV229188, readKakaoFxV229188,
};
// @build:exports-end
