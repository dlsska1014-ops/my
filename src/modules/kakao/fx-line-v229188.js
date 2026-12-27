// @build:imports-start
import {
  boundedRuntimeNumber, markKakaoNluOutcomeV229148, rememberOpsEvent,
} from "../runtime/ops-telemetry.js";
import { explicitDateIntent } from "../client/shared-input-parsers.js";
import { foldInputWidth, foreignCurrencyAmountIn } from "../client/shared-input-nlu.js";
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

// 서버가 만든 무작위 값(별도 구매 확인 번호·초대코드·분류 단추의 표식)에 우연히 든 ‘5cad’·‘7THB’ 는 돈이 아니다 — 그 값만 빼고 외화인지 본다(남은 글의 외화는 그대로 막는다).
// 예전에는 확인 번호가 ‘…5cad’ 인 [별도 구매 확인] 단추와 초대코드 ‘AB7THB22’ 가 외화 안내로 막혔다(병합한 main 의 CI 가 무작위 번호로 찾음). 값만 온 말은 초대코드 모양(여덟 자, I·O·0·1 없음)이고
// 금액과 통화 코드뿐인 글(‘23456CAD’)이 아닐 때만이다.
function kakaoFxWithoutCodesV229188(text = "") {
  const t = String(text || "").trim();
  if (/^별도\s+(?:구매|기록)\s+(?:확인|취소|조회)\s+[a-f0-9]{16}$/.test(t)) return "";
  if (/^(?:(?:가계부\s*)?참여|(?:단톡방\s*)?연결|(?:초대|참여)\s*코드|join)[\s:]+[A-Z0-9]{5,12}$/i.test(t)) return "";
  if (/^[A-HJ-NP-Z2-9]{8}$/i.test(t) && !/^(?:\d+[A-Z]{3}|[A-Z]{3}\d+)$/i.test(t)) return "";
  return t.replace(/ #[a-z0-9]{6}$/, "");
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
    // 고른 금액을 뺀 나머지에 있으면 안 되는 것: 다른 숫자·돈 기호, 통화 낱말, 원화, 한글 수(‘천엔’·‘오천원’ — 단위가 있는 것만이다. ‘사원 입장료’·‘오이 샌드위치’·‘이 라멘’ 은 수가 아니다), 다른 나라 돈의 영문 코드, 따로 떨어진 ‘원’(‘$100 원’).
    extra: [
      /\d|[$€£¥￥₫฿₱₩]/, new RegExp(`(?:^|\\s)(?:${words})(?=$|\\s)`), /(?:^|\s)(?:(?:엔|달러|유로|위안|바트)화|(?:엔화?|달러화?|유로화?|위안화?|바트화?|페소)(?:으?로|를|을|은|는|이|가))(?=$|\s)/, /[\d십백천만억]\s?원|한화|원화/, new RegExp(`(?:^|\\s)(?=[${han}]*[십백천만억])[${han}]{2,}(?=$|\\s)`), new RegExp(`[${han}]\\s?(?:${words})(?=$|\\s)`),
      /(?<![A-Za-z])(?:CAD|AUD|NZD|HKD|TWD|NTD|SGD|MOP|USD|JPY|EUR|CNY|RMB|VND|THB|PHP|GBP|CHF|MYR|IDR|INR|KRW|NT|HK)(?![A-Za-z])/i, /(?:^|\s)원(?=$|\s)/, /(?:^|\s)[-−~+×*=](?:\s|$)/,
    ],
    // 지금도 따로 다루는 말(환전·예산·정산·고치기·취소·환불)이거나, 셈이 더 들거나(나누기·할인), 쓴 돈이 아니거나(받은 돈·보낸 돈·안 산 것) 저장했다는 말.
    // 여행에서 흔한 말은 뺀다: ‘이자카야’·‘지우펀’·‘지우개’·‘말고기’·‘미야지마’·‘돼지 마늘구이’·‘수입 맥주’·‘할인점’·‘취소 수수료’ — 원화로 바꾼 문장이 지출 한 건으로 읽히는지는 kakaoFxSentenceV229188 이 다시 본다.
    not: /환율|환전(?!\s?수수료)|예산|정산|수정(?!과|액)|삭제|취소(?!\s?(?:수수료|위약금))|환불|반품|빌려|빌린|갚|더치|나눠|나누|나눔|나눴|나눈|각자|인당|각각|씩|반반(?!\s?(?:피자|치킨))|빼고|할인(?!점|마트|매장)|쿠폰|받(?!침)|보낸|보냈|보내|송금|입금|이체|돌려|용돈|월급|수입(?!\s?(?:맥주|과자|과일|식품))|둘이|셋이|넷이|(?:두|세|네|다섯|여섯|몇)\s?명|(?:^|\s)각(?=$|\s)|몫|엔빵|뿜빠이|[하적넣쓰리기두치사내먹]지\s?마(?=$|[^가-힣]|세|요|라|시|십|셔)|말아|말고(?!기)|저장|기록했|급여|매출|이자(?![카까가]야)|배당|환급|상금|장학금|(?<![가-힣])못\s?(?:샀|사|먹|갔|씀)|(?<![가-힣])안\s?(?:샀|썼|씀|삼|먹|갔|감|함|했|해)|공짜|무료|지우(?!펀|개)|지워|지울/,
    // 나라를 적지 않은 ‘달러’·‘$’ 는 미국 달러로 본다 — 다른 달러를 쓰는 곳이 적혀 있으면 되묻는다(‘홍콩 택시 $100’). 대만·홍콩·마카오에서 쓴 ‘위안’ 도 중국 위안이라고 정하지 않는다.
    land: /캐나다|밴쿠버|토론토|몬트리올|퀘벡|캘거리|밴프|오타와|호주(?!머니)|시드니|멜버른|멜번|브리즈번|골드코스트|케언즈|퍼스(?!트|널)|애들레이드|홍콩|침사추이|대만(?!족)|타이완|타이베이|타이페이|타이중|타이난|가오슝|지우펀|싱가포르|싱가폴|센토사|뉴질랜드|오클랜드|퀸스타운|마카오|브루나이|피지(?!오|컬)/,
    chinese: /홍콩|마카오|대만(?!족)|타이완|타이베이|타이페이|타이중|타이난|가오슝|지우펀/,
    house: /관리비|아파트|주차|경비|택배|현관|라인|상가|주민/,
    plain: new RegExp(`(?:^|\\s)(?:${plain})(?=$|\\s)`, "g"),
    // 보낼 문장에서 날짜로 바꿔 적을 날 말. day = 홀로 있거나 때 말이 붙은 것(‘어제저녁’ → ‘12/25 저녁’), glued = 다른 말에 붙여 쓴 것(‘어제라멘’). 읽는 날짜와 다르게 바뀌는지는 kakaoFxSentenceV229188 이 본다.
    day: /(^|\s)(?:(?:지난|저번|이번|요번)\s?주\s?[월화수목금토일]요일|[월화수목금토일]요일|(?:하루|이틀|사흘|나흘|닷새|엿새|이레|열흘|보름|일주일)\s?전|그끄저께|그끄제|엊그저께|엊그제|그저께|어저께|그제|어젯밤|엊저녁|간밤|지난\s?밤|어제|전날|오늘|금일|방금|내일|모레)(?:(?:에는?|엔|은|는|도)(?=$|\s)|(?=$|\s|아침|점심|저녁|밤|새벽|오전|오후))/,
    glued: /(^|\s)(?:그끄저께|엊그저께|엊그제|그저께|어저께|어제|오늘)(?=[가-힣A-Za-z])/,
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
  if (code === "CNY" && rule.chinese.test(rest)) return null;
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
// rate = 1원이 그 통화로 얼마인가(환율 서버가 준 수 그대로). 외화 금액을 그 수로 정수끼리 나눠 원화에서 한 번만 반올림한다 — 뒤집은 환율을 먼저 다듬으면 꼭 0.5원인 금액이 1원 모자란다.
function kakaoFxWonV229188(fx, rate) {
  const [whole, part = ""] = String(rate).split("."); // 범위 안의 환율은 지수(7e-7)로 적히지 않는다
  const top = BigInt(Math.round(fx.value * 100)) * 10n ** BigInt(part.length), under = BigInt(whole + part) * 100n;
  return Number((2n * top + under) / (2n * under));
}
// 단추가 보낼 원화 기록 문장과 그 문장이 저장될 기록({ sentence, row }). 문장은 원화 기록 길이 ‘지출 한 건·그 금액’ 으로 읽는 것만이다 — 되묻기·명령·저장 상한에 걸리면 null.
// 날을 적은 말(‘어제’·‘어젯밤’·‘지난주 토요일’)은 받은 날 기준의 날짜로 굳힌다. 여드레 뒤에 보냈을 때도 같은 날·같은 내용으로 읽히는 문장만 쓴다(남은 날 말이 있으면 여드레 뒤에는 다른 날이 된다 — 요일은 이레·여드레를 옮긴다). 자정을 넘겨 눌러도 같은 날에 기록된다.
// 날을 적지 않은 말은 누른 날에 기록된다.
function kakaoFxSentenceV229188(fx, won, receivedAtMs = 0) {
  if (!(won > 0 && won <= MAX_TRANSACTION_AMOUNT)) return null;
  const rule = kakaoFxRulesV229188(), plain = kakaoFxPutV229188(fx, `${won}원`), at = receivedAtMs || qaFixedNowMs();
  const read = (sentence, days = 0) => {
    const row = kakaoRecordSentenceRowV229188(sentence, {}, at + days * 86400000);
    return row && row.type === "expense" && Number(row.amount) === won ? row : null;
  };
  const row = read(plain);
  if (!row) return null;
  const date = row.transaction_date;
  if (date === withKstNowAtV229153(at, () => formatDate(nowKstDate())) && !explicitDateIntent(foldInputWidth(plain))) return { sentence: plain, row };
  const bare = plain.replace(rule.day, "$1");
  for (const text of [bare, bare.replace(/(아침|점심|저녁|밤|새벽|오전|오후)(?:에는?|엔)(?=\s)/, "$1"), plain.replace(rule.glued, "$1"), plain]) {
    const sentence = `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} ${text.replace(/\s+/g, " ").trim()}`;
    if ([8, 0].every((days) => { const later = read(sentence, days); return later?.transaction_date === date && later.memo === row.memo; })) return { sentence, row };
  }
  return null;
}

// ── 환율 ────────────────────────────────────────────────────────────────
// 출처 Frankfurter(https://frankfurter.dev — 중앙은행들의 기준 환율, 열쇠 없음). 보내는 것은 통화 이름과 오늘 날짜(한국)뿐이다. 외화 말이 왔을 때만, 받은 지 하루가 지났으면 한 번 받는다.
// V22.9.190: 날짜를 적어 받는다. 적지 않으면 어떤 중앙은행이 다음 영업일 날짜로 먼저 낸 값이 섞인 통화의 기준일이 앞날(일요일에 ‘월요일’)로 와서, 그 통화(엔·유로 등)를 쓰지 못하고 환율이 없다고 답했다.
// 날짜를 적으면 그날까지 나온 값이 그날이나 그 앞의 기준일로 온다. 받은 값은 하루 동안 쓴다. 지난 날에 쓴 돈도 그날의 환율이 아니라 이 최근 환율로 바꾸고, 답에 기준일을 적는다.
// 두는 곳 = 설정 표 한 줄 { rates: { JPY: [1원이 몇 엔인가, 기준일, 받은 때(ms)] … } }. 새것인지는 통화마다 따로 본다 — 일부만 왔거나 두 요청이 겹쳐도 통화마다 가장 새 값이 남는다.
const KAKAO_FX_RATES_KEY_V229188 = "fx-rates:v1";
const KAKAO_FX_RATES_URL_V229188 = `https://api.frankfurter.dev/v2/rates?base=KRW&quotes=${Object.keys(KAKAO_FX_V229188).join(",")}`;
const KAKAO_FX_FRESH_MS_V229188 = 24 * 60 * 60 * 1000, KAKAO_FX_RETRY_MS_V229188 = 10 * 60 * 1000;
const KAKAO_FX_STALE_DAYS_V229188 = 7, KAKAO_FX_FETCH_MS_V229188 = 1200, KAKAO_FX_READ_MS_V229188 = 800;
// 이 Worker 가 마지막으로 읽거나 받은 값과, 받지 못한 뒤 다시 받아 볼 때. 이름은 검사가 비울 수 있게 globalThis 에 둔다(다른 메모리 표와 같은 꼴).
const AB_KAKAO_FX_RATES_V229188 = (globalThis.__AB_KAKAO_FX_RATES_V229188 ||= new Map());

// 쓸 수 있는 값만 남긴다: 평소 값(near — 1단위의 원 값)의 절반~두 배, 오늘까지의 기준일, 지난 받은 때.
function kakaoFxCleanRatesV229188(rates, { today = "", now = 0 } = {}) {
  const out = Object.create(null);
  for (const [code, fx] of Object.entries(KAKAO_FX_V229188)) {
    const [rate, date, at] = Array.isArray(rates?.[code]) ? rates[code] : [];
    if (typeof rate === "number" && rate * fx.near >= 0.5 && rate * fx.near <= 2 && kakaoFxDayV229188(date) && date <= today && typeof at === "number" && at <= now + 60000) out[code] = [rate, date, at];
  }
  return out;
}
// 달력에 있는 날짜인가(YYYY-MM-DD).
function kakaoFxDayV229188(date) {
  const time = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}
// 통화마다 기준일이 늦은 값(같으면 늦게 받은 값)을 남긴다. 받은 때는 늦은 쪽이다 — 새로 받았는데 있던 값이 더 새것이면 그 값을 하루 더 쓴다.
function kakaoFxMergeV229188(had, more) {
  const out = Object.assign(Object.create(null), had);
  for (const [code, next] of Object.entries(more)) {
    const old = out[code], [rate, date] = !old || next[1] > old[1] || (next[1] === old[1] && next[2] >= old[2]) ? next : old;
    out[code] = [rate, date, Math.max(next[2], old?.[2] || 0)];
  }
  return out;
}

async function fetchKakaoFxRatesV229188(env, waitMs, { today = "", now = 0 } = {}) {
  const budget = env?.__AB_DB_BUDGET;
  if (budget) budget.used = Number(budget.used || 0) + 1; // 바깥 요청도 요청 하나의 한도(50)에 든다.
  const response = await fetch(`${KAKAO_FX_RATES_URL_V229188}&date=${today}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(waitMs) });
  if (!response.ok) throw new Error(`fx_rates_${response.status}`);
  const text = await response.text();
  if (text.length > 20000) throw new Error("fx_rates_too_long");
  // 한 통화에 다른 값이 둘 오면 어느 쪽도 쓰지 않는다.
  const rates = Object.create(null), torn = new Set();
  for (const row of safeArray(JSON.parse(text))) {
    if (row?.base !== "KRW") continue;
    const code = String(row.quote), entry = [row.rate, row.date, now];
    if (rates[code] && String(rates[code]) !== String(entry)) torn.add(code);
    rates[code] = entry;
  }
  torn.forEach((code) => { delete rates[code]; });
  const usable = kakaoFxCleanRatesV229188(rates, { today, now });
  if (!Object.keys(usable).length) throw new Error("fx_rates_unusable");
  return usable;
}

// 이 통화의 지금 쓸 환율 [1원이 그 통화로 얼마, 기준일]. 못 받으면 마지막 값, 그것도 기준일이 7일보다 오래됐거나 앞날이면 null. waitMs = 이 답이 쓸 수 있는 남은 시간.
async function kakaoFxRateV229188(env, { code = "", today = "", waitMs = 0 } = {}) {
  const now = qaFixedNowMs(), started = Date.now(), left = () => waitMs - (Date.now() - started);
  const memory = () => AB_KAKAO_FX_RATES_V229188.get("rates") || {};
  const keep = (more) => AB_KAKAO_FX_RATES_V229188.set("rates", kakaoFxMergeV229188(memory(), more));
  const pick = () => {
    const entry = memory()[code], age = entry ? (Date.parse(today) - Date.parse(entry[1])) / 86400000 : -1;
    return age >= 0 && age <= KAKAO_FX_STALE_DAYS_V229188 ? entry : null;
  };
  // 이 통화를 받은 지 하루가 안 됐으면 새것이다. 쓸 값이 없으면(일부만 왔거나 설정 줄이 상했으면) 다시 받아 본다.
  const fresh = () => { const entry = pick(); return !!entry && now - entry[2] < KAKAO_FX_FRESH_MS_V229188; };
  if (!fresh() && hasDatabaseRoom(env, 1)) {
    try {
      const raw = await optionalWithin(getSettingValueStrict(env, KAKAO_FX_RATES_KEY_V229188), Math.min(KAKAO_FX_READ_MS_V229188, left()), "");
      if (raw) keep(kakaoFxCleanRatesV229188(JSON.parse(raw)?.rates, { today, now }));
    } catch (_) { /* 읽지 못했으면 새로 받아 본다 */ }
  }
  if (fresh()) return pick();
  const wait = Math.min(KAKAO_FX_FETCH_MS_V229188, left());
  if (wait < 200 || now < Number(AB_KAKAO_FX_RATES_V229188.get("retryAt") || 0) || !hasDatabaseRoom(env, 2)) return pick();
  // 받은 결과가 어떻든 10분 안에는 다시 받지 않는다(이 통화가 왔으면 하루 동안 위에서 끝난다).
  AB_KAKAO_FX_RATES_V229188.set("retryAt", now + KAKAO_FX_RETRY_MS_V229188);
  try {
    keep(await fetchKakaoFxRatesV229188(env, wait, { today, now }));
    await deferKakaoAfterReply(env, () => optionalWithin(saveSettingValue(env, KAKAO_FX_RATES_KEY_V229188, { rates: memory() }), 5000, null), { cost: 1 });
  } catch (err) {
    rememberOpsEvent({ kind: "fx_rates_unavailable", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
  }
  return pick();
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
  if (!fx) return foreignCurrencyAmountIn(kakaoFxWithoutCodesV229188(utterance).replace(/(^|[^\d,.])(\d{1,4})(\s?)동/g, "$1$2$3 "), { words: true }) ? kakaoFxAskReplyV229188(env, { room }) : null;
  const receivedAtMs = Number(state?.receivedAtMs || 0), info = KAKAO_FX_V229188[fx.code];
  const budgetMs = boundedRuntimeNumber(env?.KAKAO_RESPONSE_BUDGET_MS, 4000, 200, 4700);
  const today = withKstNowAtV229153(receivedAtMs, () => formatDate(nowKstDate()));
  const [rate, date] = await kakaoFxRateV229188(env, { code: fx.code, today, waitMs: budgetMs - 500 - (handlerStartedAt ? Date.now() - handlerStartedAt : 0) }) || [];
  if (!rate) return kakaoFxAskReplyV229188(env, { room, text: KAKAO_FX_NO_RATE_TEXT_V229188 });
  const won = kakaoFxWonV229188(fx, rate), sentence = kakaoFxSentenceV229188(fx, won, receivedAtMs)?.sentence;
  if (!sentence) return kakaoFxAskReplyV229188(env, { room });
  const pressable = room ? sentence.length <= 14 : sentence.length <= KAKAO_QR_MESSAGE_MAX_V229127;
  const text = [
    `${kakaoFxPutV229188(fx, kakaoFxLabelV229188(fx))} → ${numberWithCommas(won)}원`,
    `💱 ${info.unit} = ${kakaoFxNumberV229188(info.per / rate)}원 · ${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일 기준 환율`,
    pressable ? `${room ? "돈 낸 분이 " : ""}아래 단추를 누르면 저장돼요. 아직 저장하지 않았어요.` : `아직 저장하지 않았어요. ${room ? "돈 낸 분이 " : ""}아래처럼 보내 주세요.\n• ${sentence}`,
  ].join("\n");
  markKakaoNluOutcomeV229148(env, "fx_shown", text);
  const button = room ? sentence : `${numberWithCommas(won)}원 저장`;
  return kakaoText(text, pressable ? [[button.length <= 14 ? button : "이 금액으로 저장", sentence]] : room ? [{ ...KAKAO_RECORD_MENTION_BUTTON }] : []);
}
// @build:exports-start
export {
  KAKAO_FX_ASK_TEXT_V229188, kakaoFxAskReplyV229188, kakaoFxOnV229188, kakaoFxReplyV229188,
  kakaoFxWithoutCodesV229188, kakaoFxWordTextV229188, readKakaoFxV229188,
};
// @build:exports-end
