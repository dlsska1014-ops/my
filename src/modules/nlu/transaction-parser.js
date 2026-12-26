// @build:imports-start
import {
  cancelEndAskV229167, incomeNounEndV229166, moneyTokenSpans,
} from "../client/shared-input-parsers.js";
import { foldInputWidth } from "../client/shared-input-nlu.js";
import {
  amountTextCutV229181, detectTypeDetail, extractAmount, normalizeText, normalizeType,
  parseAmountValue, parseSingleAmountFieldV229122,
} from "./amount-parser.js";
import {
  detectPaymentMethod, extractDate, formatDate, normalizeDateValue, normalizePaymentMethod,
  nowKstDate,
} from "./date-payment.js";
import { cleanMemo, inferCategoryPairV229166, normalizeCategoryName } from "./category-rules.js";
// @build:imports-end

// V22.9.63: 줄머리 목록 표식. 한 줄짜리("1. 점심 12000원")와 여러 줄 모두에서 뗀다.
const KAKAO_LIST_MARKER_PREFIX = /^(?:\d{1,2}[.)]|[-•*])\s+/;

// V22.9.94 C-3: ‘신한카드 1234 결제 5000’ 의 1234 는 카드 끝자리인데 1,234원과 5,000원 두 건으로 저장됐다.
// 결제 카드 이름(‘카드’ 한 낱말, 결제수단 표의 신한·국민·KB … 카드, 체크·신용카드) 바로 뒤에 단위 없이 홀로 쓴 네 자리 수이고, 같은 줄에 다른 금액이 있을 때만
// 카드 끝자리로 보고 뗀다(메모에도 남기지 않는다). 원화 금액은 10원 단위라 끝자리가 0 인 수는 금액으로 둔다(‘신한카드 5000 국민카드 3000’ 은 카드별 금액이다).
// 네 자리 수 뒤에 낱말이 이어질 때만이다. 다른 금액이 없거나(‘신한카드 1234’) 단위가 붙거나(‘카드 1234원’) 줄 끝이거나(‘신한카드 1234 국민카드 5678’)
// 뒤에 수나 다른 결제수단이 이어지면(‘카드 4567 현금 3000’) 예전처럼 읽는다. ‘포토카드’·‘교통카드’ 같은 물건 이름은 결제 카드가 아니다.
const AB_CARD_DIGITS_V22994 = /(^|\s)((?:(?:신한|현대|삼성|국민|KB|우리|롯데|하나|농협|NH|BC|비씨|카카오|토스|체크|신용)+\s*)?카드)\s*\d{3}[1-9](?=\s+(?!현금|계좌|이체|\S*카드|\S*페이)[^\s\d원십백천만억.,])/gi;
// V22.9.153: 점검(2026-12-02) 2번 — ‘삼성카드 1230 결제 5000원’ 은 끝자리가 0 이라 위 규칙이 떼지 않아 1,230원과 5,000원 두 건으로 저장됐다(‘1234’ 면 5,000원 한 건).
// 꼴 S = 카드사 이름(+ 체크·신용) + ‘카드’ + 네 자리 수 + 빈칸 + (‘결제’·‘승인’ 한 낱말 + 빈칸 +) 단위를 붙인 금액(‘5000원’·‘5,000원’·‘5만’·‘1만2천원’ — 숫자 바로 뒤의
// 원·만·천). 줄 안의 가로 빈칸 되풀이(빈칸·탭 — 줄 바꿈은 아님)는 한 칸으로 보고 꼴을 맞춘다(Codex 검토: ‘결제  5000원’ 처럼 두 칸이면 꼴을 놓쳤다).
// 네 자리 수를 떼는 것은 ‘결제’·‘승인’ 이 있고 그 꼴의 같은 거래 조각(아래)에 다른 결제수단(현금·계좌·이체·…카드·…페이)이나 합계 말이 없을 때뿐이다(끝자리와 상관없이).
// 그 밖에 꼴 S 가 맞으면 떼지 않는다 — 네 자리 수가 카드 끝 번호인지 금액인지 글로 가를 수 없다(Codex 검토: ‘점심 신한카드 5000 3000원은 현금으로 냄’ 의 5,000원이
// 사라졌다). 해석기가 그 수를 금액으로 남기면 저장 직전 안전망이 되묻는다(kakao/request-guards.js kakaoGuardCardDigitsV229153). 떼지 않은 줄은 받은 그대로다.
// 적용 3(Codex 재검토 P1·P2): 다른 결제수단·합계 말을 꼴 뒤 줄 끝까지 찾아서, 뒤 거래의 ‘현금’·‘신한카드’ 나 상호 ‘총각네’ 가 앞 꼴을 떼지 못하게 했고(‘삼성카드 1230
// 5000원, 커피 현금 3000원’ → 9,230원), 꼴마다 줄 끝까지 다시 찾아 한 줄에 꼴이 많으면 길이의 제곱으로 느려졌다. 이제 꼴마다 같은 거래 조각 = 단위 금액 끝부터 다음 꼴의
// 시작·쉼표(숫자 사이 제외)·세미콜론·가운뎃점·띄운 빗금·문장 끝([.!?] + 빈칸이나 글 끝)·이음말(splitTransactionClauses 와 같은 말) 가운데 먼저 오는 곳까지만 본다
// (경계는 줄을 한 번 훑어 모으고 조각은 겹치지 않아, 꼴이 많아도 길이에 비례한다). 합계 말은 해석기의 합계 끝말과 같은 낱말이 홀로 서고(앞은 글 처음·빈칸, 뒤는
// 조사·빈칸·숫자) 뒤에 금액이 올 때만이다(예전 목록 총·합계·전체는 ‘합 8000원’·‘모두 8000원’ 을 몰라 5,000원을 끝 번호로 뗐다).
const AB_CARD_DIGITS_SHAPE_V229153 = /(^|\s)((?:신한|현대|삼성|국민|KB|우리|롯데|하나|농협|NH|BC|비씨|카카오|토스)+\s?(?:체크|신용)?\s?카드)(\s?(\d{4}))\s((?:결제|승인)\s)?(?:\d[\d,]*\s?원|\d[\d,]*(?:\.\d+)?\s?[만천](?:\s?\d[\d,]*\s?[천백])?(?:\s?원|(?![가-힣])))/gi;
const AB_CARD_DIGITS_OTHER_METHOD_V229153 = /현금|계좌|이체|카드|페이/;
const AB_CARD_DIGITS_TOTAL_V229153 = /(?:^|\s)(?:(?:총합계|총금액|총비용|총합|총액|총계|합계|도합|토탈|총|합)(?:은|는|이|가|을|를)?|전체|모두|전부|합쳐서|다\s?해서)(?=\s?(?:\d|[일이삼사오육칠팔구십백천만]+\s?원))/;
const AB_CARD_DIGITS_SEGMENT_END_V229153 = /(?<!\d)[,，]|[,，](?!\d)|[;；·]|(?<=\s)\/|\/(?=\s)|[.!?](?=\s|$)|(?<=^|\s)(?:그리고|또|추가로|다음으로)\s|(?<=[가-힣]{2})(?:랑|하고)\s/g;
// 한 줄의 꼴 S 들: 가로 빈칸을 한 칸으로 접은 줄(folded)과 꼴마다 카드 이름·네 자리 수·뗄 자리(at·cut)·결제/승인 말·같은 거래 조각(from·to — folded 의 자리)과
// 그 조각 안의 다른 결제수단(method)·합계 말 끝 자리(total — 없으면 -1).
function cardDigitsShapesV229153(line = "") {
  const folded = String(line || "").replace(/[^\S\r\n]+/g, " ");
  const shapes = [];
  if (!/카드/.test(folded)) return { folded, shapes };
  const found = [...folded.matchAll(AB_CARD_DIGITS_SHAPE_V229153)];
  if (!found.length) return { folded, shapes };
  const ends = [...folded.matchAll(AB_CARD_DIGITS_SEGMENT_END_V229153)].map((m) => m.index);
  let e = 0;
  found.forEach((m, i) => {
    const from = m.index + m[0].length;
    while (e < ends.length && ends[e] < from) e += 1;
    const to = Math.min(i + 1 < found.length ? found[i + 1].index : folded.length, e < ends.length ? ends[e] : folded.length);
    const segment = folded.slice(from, to);
    const total = AB_CARD_DIGITS_TOTAL_V229153.exec(segment);
    shapes.push({
      card: m[2], digits: m[4], at: m.index + m[1].length + m[2].length, cut: m[3].length, approval: !!m[5], from, to,
      method: AB_CARD_DIGITS_OTHER_METHOD_V229153.test(segment), total: total ? from + total.index + total[0].length : -1,
    });
  });
  return { folded, shapes };
}
// 해석기가 네 자리 수를 떼는 꼴(위 설명): ‘결제’·‘승인’ 이 있고 같은 거래 조각에 다른 결제수단·합계 말이 없다.
function cardDigitsCutV229153(shape) {
  return !!shape && shape.approval && !shape.method && shape.total < 0;
}

// 적용 3(Codex 재검토 P1): 예전 규칙(V22.9.94)이 한 꼴을 떼면 그 줄의 새 규칙을 통째로 건너뛰어 ‘삼성카드 1234 승인 5000원, 삼성카드 5670 승인 7000원’ 의 5670 이
// 금액으로 남았다(5,000 + 5,670 + 7,000원). 예전 규칙을 적용한 뒤 남은 꼴에 새 규칙을 적용한다. 저장 직전 안전망도 이 함수로 뗀 결과를 다시 만들어 남은 꼴만 본다.
function stripCardDigitsV22994(text = "") {
  return String(text || "").split(/(\r?\n)/).map((line) => {
    let stripped = line.replace(AB_CARD_DIGITS_V22994, "$1$2");
    const { folded, shapes } = cardDigitsShapesV229153(stripped);
    const cuts = shapes.filter(cardDigitsCutV229153);
    if (cuts.length) stripped = cuts.reduceRight((out, shape) => out.slice(0, shape.at) + out.slice(shape.at + shape.cut), folded);
    return stripped !== line && findAmountTokenSpans(stripped).length ? stripped : line;
  }).join("");
}

// V22.9.122 K-1 (출시 전 점검 2026-11-14): 카드 승인 알림 문자 한 통을 붙여 넣은 말.
// 예전에는 여러 줄 문자를 줄마다 따로 읽어서 카드 끝 번호가 한 건 더 저장되고(‘삼성카드 4321 승인’ → 4,321원), 날짜 줄(‘11/09 22:41’)이 버려져 오늘로 저장되고,
// 메모가 ‘일시불’ 이 됐다. 금액·날짜 읽기를 규칙으로 넓히지 않는다는 원칙대로 아주 좁게만 읽는다. 아래를 모두 채운 글만 승인 문자 한 통으로 본다.
//   ① ‘승인’ 이 한 번이고 그 바로 앞이 카드 이름이다: ‘카드’·‘체크’ 로 끝나는 낱말(끝 번호는 붙어도 됨)이거나 카드사 이름 + 끝 번호 네 자리.
//      ‘월급 승인’·‘입금 승인’·‘스타벅스 승인’ 은 아니다.
//   ② 문자 표식이 있다: [Web발신] / 가린 이름(홍*동) / 누적·잔액 금액 가운데 하나. 시각이나 ‘일시불’ 만으로는 문자로 보지 않는다(사람이 쓴 ‘카드 승인 11/9 12:30 …’).
//   ③ ‘원’ 붙은 결제 금액이 정확히 하나, 날짜가 정확히 하나(오늘이나 그 앞. 해 없는 앞날은 새해 무렵에만 지난해).
//   ④ 글 안의 모든 숫자가 문자 항목(끝 번호·금액·날짜·시각·누적/잔액·할부 개월)이거나 쓴 곳 이름에 붙은 숫자(GS25·이마트24·11번가)다.
//      따로 선 숫자나 금액 말(‘택시 8000’·‘택시 만원’)이 하나라도 남으면 읽지 않는다.
//   ⑤ 취소·거절·거부·불가·해외·할인·포인트·예정·결제일·입금·환급 같은 말이 없다.
//   ⑥ 쓴 곳 말고 남은 글은 숫자·금액·정산 말이 없는 덧말뿐이다.
// 그런 글은 ‘M월 D일 쓴곳 금액원 [카드]’ 한 문장으로 바꿔 기존 한 건 파서에 넣고, 읽힌 금액·날짜·지출이 문자와 정확히 같을 때만 그 한 건을 쓴다.
// 예전 길이 같은 금액·날짜를 수입 한 건으로 읽는 글이면 예전 결과를 쓴다. 하나라도 어긋나면 이 길은 아무것도 하지 않는다(예전 길 그대로이고, 틀리게 읽힌 것은
// 저장 직전 안전망 kakao/request-guards.js kakaoGuardNoticeV229122 가 막는다). 독립 검토 세 번(1차 P1 1·P2 5, 2차 P1 1·P2 4, 3차 P1 1·P2 4)을 거치며 이렇게 좁혔다:
// 초안은 ‘승인’ 이 든 평범한 말까지 가져가 앞날 날짜를 지난해로, 수입을 지출로 바꾸고 같은 줄의 둘째 기록을 버렸다.
const AB_SMS_TAG_V229122 = /[\[(【]\s{0,2}web\s{0,2}발신\s{0,2}[\])】]/gi;
const AB_SMS_COMPLEX_V229122 = /취소|거절|거부|불가|보류|미승인|불능|실패|해외|환불|환급|입금|부분|실결제|할인|포인트|쿠폰|수수료|적립|캐시백|예정|결제일|청구|납부|초과|부족|USD|JPY|EUR|CNY|GBP|[$€¥£]|달러|엔화|유로|위안/i;
// 독립 검토 3: 덧말에 수입 뜻의 말(‘이건 수입이야’·‘용돈 받음’)이 있으면 지출로 읽지 않는다(예전 길 + 안전망이 되묻는다).
const AB_SMS_NOTE_RISK_V229122 = /\d|취소|환불|환급|반품|아니|말고|빼고|나눠|나눔|나누|반반|반띵|반은|절반|각자|정산|더치|엔빵|n빵|수입|받음|받았|받은|받아|돌려받|입금|월급|용돈/i;
const AB_SMS_ISSUERS_V229122 = "신한|현대|삼성|국민|KB|우리|롯데|하나|농협|NH|BC|비씨|카카오뱅크|카카오|토스뱅크|토스|씨티|IBK";
// 승인 바로 앞의 카드 이름: (가) ‘카드’·‘체크’ 로 끝나는 낱말 + 끝 번호(없어도 됨) (나) 카드사 이름 + 끝 번호 네 자리(가린 것 포함).
const AB_SMS_HEAD_V229122 = new RegExp("(?:^|[\\s\\[\\](【】])(?:([가-힣A-Za-z]{0,10}(?:카드|체크))(?:\\s?[A-Za-z])?\\s{0,2}[\\])】]?\\s{0,2}[(\\[]?[\\d*]{0,4}[)\\]]?|(" + AB_SMS_ISSUERS_V229122 + ")\\s{0,2}[\\])】]?\\s{0,2}[(\\[]?[\\d*]{4}[)\\]]?)\\s{0,2}$", "i");
const AB_SMS_ISSUER_V229122 = new RegExp("(" + AB_SMS_ISSUERS_V229122 + ")", "i");
const AB_SMS_BANK_TAG_V229122 = new RegExp("[\\[【][^\\]】\\n]{0,10}(?:" + AB_SMS_ISSUERS_V229122 + "|은행|카드|뱅크|페이|금고)[^\\]】\\n]{0,10}[\\]】]", "gi");
const AB_SMS_DATE_V229122 = /(?<![\d.\/-])(20\d{2})[.\/-](\d{1,2})[.\/-](\d{1,2})(?![\d\/-])|(?<![\d.\/-])(\d{1,2})\/(\d{1,2})(?![\d\/])|(?<!\d)(\d{1,2})월\s{0,2}(\d{1,2})일/g;
// 따로 선 숫자: 글자에 붙지 않은 숫자(뒤에 천·만·억·원이 와도 숫자다). ‘GS25’·‘이마트24’·‘11번가’·‘2호점’ 은 붙은 숫자라 아니다.
const AB_SMS_LOOSE_NUMBER_V229122 = /(?<![A-Za-z가-힣\d])\d[\d,.]*\s{0,1}[천만억원]?(?![A-Za-z가-힣\d])/;

function cardSmsDateV229122(year, month, day, today) {
  const todayYear = Number(String(today).slice(0, 4));
  const build = (y) => {
    const at = new Date(Date.UTC(y, month - 1, day));
    if (at.getUTCFullYear() !== y || at.getUTCMonth() !== month - 1 || at.getUTCDate() !== day) return "";
    return String(y).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  };
  if (year) { const fixed = build(year); return fixed && fixed <= today ? fixed : ""; }
  const thisYear = build(todayYear);
  if (thisYear && thisYear <= today) return thisYear;
  // 해 없는 날짜가 앞날일 때 지난해로 보는 것은 새해 무렵(오늘이 1·2월, 문자가 11·12월)뿐이다 — 12/30 문자를 1월에 붙인 경우다.
  // 그 밖의 앞날(‘11/15 14:00 카드 승인 예정 …’, 내일 날짜)은 문자의 사실로 삼지 않는다(""): 독립 검토 1에서 그런 말이 지난해로 저장되는 것을 잡았다.
  const todayMonth = Number(String(today).slice(5, 7));
  return todayMonth <= 2 && month >= 11 ? build(todayYear - 1) : "";
}

// 글에 적힌 날짜(M/D·YYYY.M.D·M월 D일)를 문자 규칙으로 푼 값의 목록. 달력에 없거나 앞날인 날은 "" 다. 저장 직전 안전망(kakao/request-guards.js)이 쓴다.
function cardSmsDatesV229122(text, today = formatDate(nowKstDate())) {
  const out = [];
  String(text || "").replace(AB_SMS_DATE_V229122, (_, y, m1, d1, m2, d2, m3, d3) => { out.push(cardSmsDateV229122(y ? Number(y) : 0, Number(m1 || m2 || m3), Number(d1 || d2 || d3), today)); return " "; });
  return [...new Set(out)];
}

// 덩이 안에 따로 선 금액 말이 있는지: 따로 선 숫자, 또는 글자에 붙지 않은 한글 금액 말(‘택시 만원’). ‘만원의행복’·‘천원샵’ 처럼 이름에 붙은 것은 아니다.
function cardSmsLooseMoneyV229122(chunk) {
  if (AB_SMS_LOOSE_NUMBER_V229122.test(chunk)) return true;
  // 독립 검토 3: 금액 읽기(moneyTokenSpans)가 금액으로 보는 말이 하나라도 있으면 쓴 곳 이름이 아니다 — ‘빵 만원어치’·‘주유소 3만원어치’ 가 이름으로 묻혀 둘째 금액이 사라졌다.
  // ‘만원의행복’·‘천원샵’·‘GS25 역삼점’·‘이마트24’ 는 금액으로 읽히지 않아 그대로 이름이다.
  return moneyTokenSpans(normalizeText(chunk)).length > 0;
}

function readCardApprovalSmsV229122(text, today = formatDate(nowKstDate())) {
  const src = String(text || "").replace(/\r/g, "");
  if (src.length > 600 || src.split("승인").length !== 2 || /승인\s{0,2}번호/.test(src) || AB_SMS_COMPLEX_V229122.test(src)) return null;
  let amount = 0, amountCount = 0, card = "", approveLine = -1, installment = false, timed = false, signed = false;
  const marked = new RegExp(AB_SMS_TAG_V229122.source, "i").test(src) || /[가-힣]\*+[가-힣]*/.test(src) || /(?:누적|잔액|잔여\s{0,2}한도)\s{0,2}:?\s{0,2}[\d,]+/.test(src);
  const dates = [];
  const chunks = [];
  const lines = src.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    // 은행·카드 꼬리표(‘[신한카드]’·‘[카카오뱅크]’)는 통째로 떼지 않고 꺾쇠만 푼다 — ‘[신한카드] 승인’ 의 카드 이름으로 쓴다. 그 밖의 꺾쇠(‘[11번가]’)도 글자는 남긴다.
    let line = lines[index].replace(AB_SMS_TAG_V229122, " ");
    const at = line.indexOf("승인");
    if (at >= 0) {
      approveLine = index;
      const head = line.slice(0, at).match(AB_SMS_HEAD_V229122);
      if (!head) return null; // ① 승인 바로 앞이 카드 이름이 아니다
      const headText = head[0].replace(/^[\s\[\](【】]/, "");
      card = String(head[1] || head[2] || "");
      line = line.slice(0, at - headText.length).replace(/[\[\](【】]\s{0,2}$/, " ") + " " + line.slice(at + 2).replace(/^\s{0,2}[\])】]/, " ");
    }
    line = line.replace(/(?:누적|잔액|잔고|잔여\s{0,2}한도|한도)\s{0,2}:?\s{0,2}[\d,]+\s{0,2}원?/g, " ");
    line = line.replace(/(?<![\d,.])(\d{1,3}(?:,\d{3})+|\d{2,9})\s{0,2}원\s{0,2}(?:[(\[]?\s{0,2}(일시불|체크|\d{1,2}\s{0,2}개월|할부)\s{0,2}[)\]]?)?/g, (match, digits, plan, offset, whole) => { amountCount += 1; amount = Number(digits.replace(/,/g, "")); if (plan) installment = true; if (/[-−△▲]\s{0,1}$/.test(whole.slice(0, offset))) signed = true; return " "; });
    line = line.replace(/(?<![가-힣A-Za-z\d])(?:일시불|할부|\d{1,2}\s{0,2}개월)(?![가-힣A-Za-z\d])/g, () => { installment = true; return " "; });
    let dated = false;
    line = line.replace(AB_SMS_DATE_V229122, (_, y, m1, d1, m2, d2, m3, d3) => {
      dates.push(cardSmsDateV229122(y ? Number(y) : 0, Number(m1 || m2 || m3), Number(d1 || d2 || d3), today));
      dated = true;
      return " ";
    });
    line = line.replace(/\(\s{0,1}[월화수목금토일]\s{0,1}\)/g, " ");
    line = line.replace(/(?<!\d)\d{1,2}:\d{2}(?::\d{2})?(?!\d)/g, () => { timed = true; return " "; }).replace(/[가-힣]\*+[가-힣]*\s{0,2}님?/g, " ");
    const chunk = line.replace(AB_SMS_BANK_TAG_V229122, " ").replace(/[\[\]【】]/g, " ").replace(/\s+/g, " ").replace(/^[\s·|,.:;~\-]+|[\s·|,.:;~\-]+$/g, "");
    if (/[가-힣A-Za-z0-9]/.test(chunk)) chunks.push({ text: chunk, index, dated });
  }
  if (approveLine < 0 || amountCount !== 1 || !(amount > 0) || signed) return null;    // ③ 결제 금액 하나(빼기 표시가 붙은 금액은 취소일 수 있다)
  const distinct = [...new Set(dates)];
  if (distinct.length !== 1 || distinct[0] === "") return null;                         // ③ 날짜 하나(달력에 있고 앞날이 아님)
  if (!marked) return null;                                                             // ② 문자 표식([Web발신]·가린 이름·누적/잔액 금액)
  const date = distinct[0];
  // 쓴 곳은 문자 본문(승인 줄부터 뒤)에 남은 덩이에서만 고른다: 하나면 그것, 여럿이면 날짜 줄에 남은 글이나 날짜 바로 다음 줄.
  const dateLine = lines.findIndex((line, index) => index >= approveLine && new RegExp(AB_SMS_DATE_V229122.source).test(line));
  const body = chunks.filter((item) => item.index >= approveLine);
  let merchant = null;
  if (body.length === 1) merchant = body[0];
  else if (body.length > 1) merchant = body.find((item) => item.dated) || body.find((item) => dateLine >= 0 && item.index === dateLine + 1) || null;
  if (body.length && !merchant) return null;
  if (merchant && (merchant.text.length > 40 || cardSmsLooseMoneyV229122(merchant.text))) return null;          // ④ 쓴 곳 덩이에 따로 선 숫자·금액 말
  // ⑥ 나머지 덩이(앞에 붙인 덧말, 고르고 남은 줄)는 숫자·금액·정산 말이 없을 때만 버린다.
  if (chunks.some((item) => item !== merchant && (AB_SMS_NOTE_RISK_V229122.test(item.text) || findAmountTokenSpans(item.text).length > 0))) return null;
  const issuerRaw = (card.match(AB_SMS_ISSUER_V229122) || [])[1] || "";
  const issuer = { KB: "국민", NH: "농협", "비씨": "BC" }[issuerRaw.toUpperCase()] || issuerRaw; // ‘KB국민카드’ → 국민카드, ‘NH농협카드’ → 농협카드
  // 결제수단: 카드사를 알면 ‘○○카드’, 모르면 문자에 적힌 대로 ‘체크카드’·‘카드’.
  const tails = issuer ? [" " + issuer.replace(/뱅크$/, "") + "카드", ""] : /체크/.test(card) ? [" 체크카드", ""] : /카드/.test(card) ? [" 카드", ""] : [""];
  const dateText = (date.slice(0, 4) === String(today).slice(0, 4) ? "" : Number(date.slice(0, 4)) + "년 ") + Number(date.slice(5, 7)) + "월 " + Number(date.slice(8, 10)) + "일";
  const name = merchant ? merchant.text : "카드결제";
  for (const tail of tails) {
    const one = parseTransaction(dateText + " " + name + " " + amount + "원" + tail, {}, false);
    if (one.ok && !one.type_confirmation && one.type === "expense" && one.amount === amount && one.transaction_date === date) return { amount, date, row: one };
  }
  return null;
}

function parseMultipleTransactions(text, payload) {
  const plain = parseMultipleTransactionsPlainV229122(text, payload);
  const sms = readCardApprovalSmsV229122(stripCardDigitsV22994(foldInputWidth(text)));
  if (!sms) return plain;
  // 예전 길이 같은 금액·날짜를 수입 한 건으로 읽는 글은 예전 결과를 쓴다(구분은 문자의 사실이 아니다).
  // 독립 검토 3: 날짜가 같을 때만 예전 결과를 쓰던 것을 넓혔다 — 예전 길이 수입으로 읽은 건이 하나라도 있으면 지출로 바꾸지 않는다(날짜가 틀리면 저장 직전 안전망이 되묻는다).
  if (plain.some((row) => row.type === "income")) return plain;
  return [{ ...sms.row, raw_text: text }];
}

function parseMultipleTransactionsPlainV229122(text, payload) {
  // V22.9.79 A-16: 전각 숫자(“커피 ４５００”)는 입구에서 반각으로 바꿔 날짜·금액·메모가 모두 같은 글자를 읽게 한다. 저장하는 원문은 받은 그대로다.
  const original = text;
  text = stripCardDigitsV22994(foldInputWidth(text));
  // V22.9.181 R5: 이어 쓴 금액을 일부만 읽을 글(‘적금 2천만3천원’·‘커피 500 000원’·‘2천만 3천원’)은 여러 건으로 나누기 전에 막는다 — 나눈 뒤에는 조각마다 온전해 보인다.
  if (amountTextCutV229181(text)) return blockedTransactionParse({ message: "amount_incomplete" });
  const clauses = splitTransactionClauses(text);
  // V22.9.166 Codex 재검토(12-09) ⑨: 요청이 기록 엔티티를 실어 오면 여러 건으로 나뉜 조각도 수입 명사로 뒤집지 않는다(조각은 엔티티 없이 읽으므로 따로 알려 준다 —
  // ‘커피 4500, 알바 81000’ + 결제수단 카드: 한 건짜리 글은 뒤집지 않는데 여러 건은 조각의 ‘알바’ 가 수입이 됐다. 앞 판처럼 모두 지출).
  const entityGiven = kakaoRecordEntityGivenV229166(payload);
  if (clauses.length <= 1) {
    // V22.9.63: 한 줄짜리 번호 목록("1. 점심 12000원")도 표식을 뗀 본문으로 읽는다. 예전에는 "1"이 금액으로 읽혔다.
    const one = parseTransaction(clauses.length === 1 && (clauses.dateJoined || KAKAO_LIST_MARKER_PREFIX.test(String(text || "").trim())) ? clauses[0] : text, payload, true, original);
    if (one.ok && one.type_confirmation) return blockedTransactionParse(mixedTypeConfirmation(one));
    return one.ok ? [{ ...one, raw_text: original }] : blockedTransactionParse(one);
  }
  const out = [];
  let bareDay = false;
  const outAt = []; // V22.9.167 검토 R2-14: out 의 기록마다 그 조각의 자리(clauses 의 번호)
  const dropped = [];
  // V22.9.167 W1·W2: 되묻기 답의 예문처럼 받은 글 전체 앞에 구분을 붙여(‘지출 점심 8000 커피 4500 취소’·‘수입 점심 8000 환불 신청 15000’) 여러 건 글을 다시 보내면, 구분 낱말은
  // 첫 조각에만 붙어 ‘취소’ 로 끝나는 조각(type_confirmation "cancel_end")·‘환불’ 의 부정·대기 조각(type_confirmation_reason "refund")이 또 묻혔다 — 같은 되묻기가 되풀이됐다.
  // 글이 구분 낱말로 시작하면(머리말 줄 ‘지출’ 포함) 이 두 판정이 묻는 조각만 그 구분을 앞에 붙여 다시 읽는다. 다른 조각·다른 되묻기(결제·승인 취소·앞 판의 구분 되묻기)는 앞 판 그대로다.
  const leadType = (/^(수입|지출)(?=\s|$)/.exec(String(text || "").trim()) || [])[1] || "";
  for (const [clauseAt, clause] of clauses.entries()) {
    let parsed = parseTransaction(clause, {}, true, original, entityGiven);
    if (leadType && parsed.ok && (parsed.type_confirmation === "cancel_end" || parsed.type_confirmation_reason === "refund")) parsed = parseTransaction(`${leadType} ${clause}`, {}, true, original, entityGiven);
    if (parsed.message === "invalid_transaction_date" || parsed.message === "amount_incomplete" || (parsed.message === "amount_unit_required" || parsed.message === "transaction_type_confirmation_required")) return blockedTransactionParse(parsed);
    if (parsed.ok && parsed.type_confirmation) return blockedTransactionParse(mixedTypeConfirmation(parsed));
    if (!parsed.ok && bareMonthDayReadAsMoneyV229181(clause) === "only") bareDay = true;
    if (parsed.ok) { out.push({ ...parsed, raw_text: clause }); outAt.push(clauseAt); }
    // V22.9.168 검토 R1-2: 금액 조각의 소수가 넷째 자리를 넘어(moneyTokenSpans 의 표지 decimalCapV229168) 금액을 못 읽은 조각이 하나라도 있으면 글 전체를 기록하지 않는다 —
    // 한 조각 글(‘할인가 2.50000만원’)과 같은 ‘금액 없음’ 이다(빈 결과, 까닭 없음). 예전에는 그 조각만 버려 ‘정가 28000원, 할인가 2.50000만원’ 이 정가 28,000원 한 건으로 저장됐다
    // (운영은 2.5만원 = 25,000원으로 읽어 정가 되묻기). 다섯 자리 넘는 소수가 든 조각에서만 금액 읽기를 한 번 더 부른다(그 밖의 글은 예전 그대로).
    else if (/\.\d{5}/.test(clause) && findAmountTokenSpans(clause).decimalCapV229168) return blockedTransactionParse(parsed);
    // V22.9.93 Q-57: 금액을 못 읽은 조각은 저장 답에 적는다. 말없이 빠지면 나머지만 저장된 줄을 사람이 모른다(날짜만 쓴 조각은 뜻이 없어 뺀다).
    // Q-112 (독립 검토 7회차): 수가 없는 조각은 금액을 놓친 것이 아니다(‘친구랑 술 5만원’ 의 ‘친구’, 머리말 줄 ‘오늘 지출’, 쉼표 뒤 ‘국민카드’ 를 못 읽은 말로 알렸다).
    else if (!out.length && cutDateHeadV229181(clause)) return blockedTransactionParse({ message: "invalid_transaction_date" });
    else if (clause !== extractLeadingDateHint(clause) && /\d|[십백천만억]\s*원/.test(clause)) { (out.unread ||= []).push(clause); dropped.push(clause); }
    else if (clause !== extractLeadingDateHint(clause)) dropped.push(clause);
  }
  // V22.9.181 R4: 달 말 뒤의 맨 날 숫자를 금액으로 보고 갈라 낸 조각(‘커피 지난달 25 4500원’ → ‘커피 지난달 25’·‘4500원’)이 있으면 글 전체를 저장하지 않는다 — 그 조각만 버리면 나머지가 오늘로 저장된다.
  if (bareDay && out.length) return blockedTransactionParse({ message: "invalid_transaction_date" });
  // V22.9.93 Q-87: 앞 건들의 합을 적은 끝말(‘커피 4000 택시 8000 총 12000원’)이 한 건 더 저장돼 합계가 두 배가 됐다. 합이 정확히 맞을 때만 뺀다(‘카드 총 5000 현금 총 5000’ 은 앞 건도 총이라 두 건이다). ‘전체’·‘모두’ 는 품목일 수 있어 앞 건이 둘 이상일 때만 합이다(‘부분 염색 5만원 전체 5만원’).
  // V22.9.167 W3(합계 말 — 12-09 점검): 소계·total(TOTAL·Total)·홀로 선 ‘계’(끝 조각 메모 전체가 ‘계’ 일 때만 — ‘계란’·‘계좌’·‘계는’ 은 아니다)·화살표 ‘→’ 와 ‘해서’(앞 건이
  // 둘 이상일 때)를 더한다 — ‘김밥 3000 떡볶이 5000 소계 8000’ 이 세 건(합계가 한 건 더)으로 저장됐다. 합이 맞을 때만 빼는 조건은 그대로다(합이 안 맞는 글은 기록으로 남고
  // 저장 직전 안전망이 받는다 — kakao/request-guards.js). 아래 두 목록은 안전망 사본 두 줄(KAKAO_GUARD_TOTAL_TAIL_WORD_V229166·KAKAO_GUARD_TOTAL_TAIL_ALL_V229166)과 글자까지 같다.
  // 기호 ‘=’ 는 다듬기가 지워 끝 조각의 메모가 기본 분류 이름만 남는다 — 아래 equalTotal 이 따로 본다.
  // V22.9.167 검토 R1-36: ‘다 해서’ 의 빈칸은 사본과 같은 ‘\s?’ 다(예전 ‘\s*’ — 검사가 사본의 글자를 바꿔 끼워 견줬다). 사본이 든 안전망 구간은 빈칸 되풀이에 상한 없는 꼴을 쓰지 않으므로
  // (validate-prelaunch-sweep-v229122) 이쪽을 맞췄다. 견주는 메모는 다듬기가 빈칸을 한 칸으로 접은 글이라(‘다  해서’ → ‘다 해서’) 판정은 그대로다. 카드 끝자리 합계 말(AB_CARD_DIGITS_TOTAL_V229153)도 ‘\s?’.
  // V22.9.168 T2(12-12 AGY 점검): 띄어 쓴 합계 말(‘총 금액’·‘총 비용’·‘총 결제금액’·‘총 결제 금액’·‘합계 금액’ — 다듬은 메모는 ‘결제’ 가 빠져 ‘총 금액’ 이 되기도 한다)을
  // 붙여 쓴 ‘총금액’·‘총비용’ 과 같게 본다 — ‘커피 3000 빵 5000 총 금액 8000’ 이 세 건(합계가 한 건 더)으로 저장됐다. 빈칸은 사본 구간 규칙대로 한 칸(‘\s?’·‘\s’)이다.
  // 합이 안 맞는 글(‘… 총 금액 9000’)은 저장 직전 안전망의 합계 끝말 판정이 총액 되묻기로 받는다.
  // ‘결제금액’·‘금액’ 앞의 빈칸은 띄어 쓴 꼴만 더한다 — 붙여 쓴 ‘총결제금액’·‘합계금액’ 은 예전 그대로 합계 말이 아니다(‘할인가 27000원 총결제금액 27000원’ 은 V22.9.164 K5 의
  // 할인 되묻기 그대로). V22.9.168 검토 R1-1: 띄어 쓴 다섯 말은 앞 건이 둘 이상일 때만 빼고 운영 목록(oldTail)에는 두지 않는다(아래 spacedTotalV229168) — 띄어 쓴
  // ‘할인가 27000원 총 결제금액 27000원’ 도 운영처럼 할인 되묻기다(12-12 통합 때 받아들였던 한 건 저장을 거둔다).
  const totalWord = /^(?:(?:총|합|합계|총합|총액|총계|총\s?금액|총합계|총\s?비용|총\s결제\s?금액|합계\s금액|도합|토탈|소계|total|TOTAL|Total)(?:은|는|이|가|을|를)?|계|→)$/, allWord = /^(?:전체|모두|전부|합쳐서|다\s?해서|해서)$/;
  const last = out[out.length - 1];
  const before = out.slice(0, -1);
  // V22.9.167 W3: 글이 ‘= <끝 조각>’ 으로 끝나고(‘김밥 3000 떡볶이 5000 = 8000’·‘김밥 3000 + 떡볶이 5000 = 8000’) 그 조각에 제 낱말이 없으면(메모가 기본 분류 이름) 합계 말과 같게 본다.
  // ‘김밥=3000 떡볶이=5000’ 처럼 ‘=’ 뒤에 낱말이 있는 끝 조각은 아니다(제 낱말이 있다). 합이 맞을 때만 빼는 것은 위 낱말과 같다.
  const equalTail = before.length ? /=\s*([^=]*)$/.exec(String(text || "").trim()) : null;
  const equalTotal = !!equalTail && /^기타(?:지출|수입)$/.test(String(last.memo || "")) && equalTail[1].trim() === String(last.raw_text || "").trim();
  // V22.9.167 검토 R2-14: 이 판에 더한 합계 말(소계·total·홀로 선 ‘계’·‘→’·‘해서’·‘=’)의 끝 조각에 제 날짜 말이나 결제수단(조각 낱말에서 읽은 것)이 있으면 합계가 아니라 따로 쓴
  // 기록이다 — ‘어제 점심 8000 카드, 오늘 계 8000 계좌이체’ 의 둘째 기록(계모임 돈)이 합계로 빠져 한 건만 저장됐다(운영 두 건). 이어받은 머리 날짜·줄 끝 날짜만 쓴 조각의 날짜는
  // 제 날짜가 아니다(‘어제 김밥 3000 떡볶이 5000 소계 8000’·‘김밥 3000, 떡볶이 5000, 소계 8000, 어제’ 는 그대로 두 건). 운영의 합계 말(총·합·합계 … / 전체·모두·전부·합쳐서·
  // 다 해서)은 운영 그대로 본다(‘커피 3000 택시 8000, 오늘 총 11000 카드’ 는 운영처럼 두 건 — 이 조건을 걸면 합계가 한 건 더 남아 저장 직전 안전망이 묻는다). 이 판의 말에 이
  // 조건을 걸면 그 글은 운영과 같은 결과다(운영은 그 말을 합계로 보지 않았다). 저장 직전 안전망(kakao/request-guards.js)이 같은 조각을 합계 꼬리로 보지 않게 하는 일은 K 갈래
  // R2-5 몫이다 — 이 고침만으로는 금액이 셋 이상인 글(‘김밥 3000 떡볶이 5000 소계 8000 카드’)을 안전망의 총액 검사가 묻는다(저장 0 — 운영은 합계까지 세 건).
  const lastAt = outAt[out.length - 1];
  const tailOwn = !!(clauses.ownDateV229167 && clauses.ownDateV229167[lastAt]) || !!(last && last.payment_method);
  // V22.9.168 검토 R1-1: 이 판에 더한 띄어 쓴 합계 말 다섯(총 금액·총 비용·총 결제금액·총 결제 금액·합계 금액 — spacedTotalV229168)은 앞 건이 둘 이상일 때만 합계로 빼고,
  // 운영의 합계 말 목록(oldTail — 끝 조각에 제 날짜·결제수단이 붙어도 빼는 목록)에는 두지 않는다(운영 목록 그대로 — 붙여 쓴 ‘총금액’·‘총비용’ 만). 앞 건 하나 뒤의 띄어 쓴 합계 말을
  // 빼면 할인 글의 끝 금액이 빠져 할인 되묻기가 사라졌다 — ‘할인가 27000원 총 결제금액 27000원’(‘…, 실결제 0원’·‘달러 할인가 100 총 결제금액 100’·‘어제 본 할인가 27000원,
  // 오늘 총 결제금액 27000원 카드’)이 한 건으로 저장됐다(운영 할인 되묻기). 남은 꼴(앞 건 하나·제 날짜·결제수단이 붙은 끝 조각)은 저장 직전 안전망(kakao/request-guards.js —
  // 할인 되묻기·합계 끝말·합계 낱말만 든 메모)이 되묻는다. totalWord 는 그대로 둔다(안전망 사본 KAKAO_GUARD_TOTAL_TAIL_WORD_V229166 과 글자가 같다).
  const spacedTotalV229168 = /^(?:총\s금액|총\s비용|총\s결제\s?금액|합계\s금액)(?:은|는|이|가|을|를)?$/;
  // V22.9.168 검토 R2-1: 글에 할인·쿠폰·포인트·적립·마일리지·기프티콘·캐시백·실결제(실제 결제) 말이나 외화 말(달러·엔화·유로·위안·USD·JPY·EUR·CNY·GBP·$€¥£ — 위 AB_SMS_COMPLEX_V229122 의
  // 외화 말과 같다)이 있으면 띄어 쓴 다섯 말은 앞 건이 둘 이상이어도 빼지 않는다(운영 그대로). 빼면 저장 직전 안전망의 할인 판정(낸 돈 표지 금액과 할인가 금액이 둘 다 기록으로
  // 읽혔는가)이 낸 돈 금액을 못 봐 ‘할인가 20000원, 배송비 7000원, 총 결제금액 27000원, 실결제 0원’·‘달러 할인가 300, 커피 500 총 결제금액 800’ 이 두 건으로 저장됐다(운영 할인
  // 되묻기). 그런 말이 없는 글(‘커피 3000 빵 5000 총 금액 8000’)은 R1-1 그대로 두 건이다.
  const spacedKeepV229168 = /할인|쿠폰|포인트|적립|마일리지|기프티콘|캐시백|실결제|실제\s?결제|USD|JPY|EUR|CNY|GBP|[$€¥£]|달러|엔화|유로|위안/i;
  const oldTail = !!last && (/^(?:총|합|합계|총합|총액|총계|총금액|총합계|총비용|도합|토탈)(?:은|는|이|가|을|를)?$/.test(last.memo) || (before.length > 1 && /^(?:전체|모두|전부|합쳐서|다\s?해서)$/.test(last.memo)));
  if (before.length && (oldTail || !tailOwn) && (totalWord.test(last.memo) || equalTotal || (before.length > 1 && allWord.test(last.memo))) && !(spacedTotalV229168.test(last.memo) && (before.length < 2 || spacedKeepV229168.test(text))) && !before.some((row) => totalWord.test(row.memo) || allWord.test(row.memo)) && last.amount === before.reduce((sum, row) => sum + row.amount, 0)) out.pop();
  const joined = kakaoJoinedPieceRecordV229165(out, dropped, text, original, entityGiven);
  if (joined) return joined;
  // V22.9.165 Codex 재검토 R2-K6: 한 줄 글에서 버린 조각(금액이 없거나 읽지 못한 조각 — ‘어제는 운동하고 물 1500’ 의 ‘어제는 운동’)을 목록에 남긴다(droppedV229165 — 저장하지
  // 않는다). 저장 직전 안전망의 날짜 판정(kakao/request-guards.js kakaoGuardDateLeftV229120)이 버린 조각의 날짜 말도 본다 — 기록의 분류·메모는 예전처럼 남은 조각으로 읽는다.
  // 예전(V22.9.164 도)에는 버린 조각의 ‘어제는’ 을 보지 못해 오늘로 저장됐다. 여러 줄 글은 예전 그대로다(다른 줄의 머리말·잡담).
  if (dropped.length && !/[\r\n]/.test(String(original || "").trim())) out.droppedV229165 = dropped.slice();
  return out;
}

// V22.9.167 검토 R1-29·R1-30: 구분 되묻기 답(kakao/skill-handler.js kakaoMixedTypeConfirmationReply)의 예문·단추가 보낼 글.
//  · 한 건 글: 줄마다 줄머리 목록 표식(‘1. ’·‘1) ’·‘- ’)을 떼고 빈칸 하나로 이은 글을 돌려준다({ one: true, text }) — 부르는 쪽이 앞에 구분을 붙인다. 예전에는 표식을 그대로 두어
//    ‘1. 환불 불가 15000’ 의 예문·단추 ‘지출 1. 환불 불가 15000’ 이 맨 금액 1원 되묻기였다.
//  · 여러 건 글: 글 전체 앞에 구분을 붙이면 그 구분이 첫 조각에도 붙어(‘수입 점심 8000 환불 신청 15000’ = 점심도 수입) 묻지 않던 조각의 구분이 바뀌었다. 조각(splitTransactionClauses)을
//    쉼표로 잇되 묻던 조각(구분 되묻기·‘취소’ 끝말·결제·승인 취소) 바로 앞에만 구분을 붙인다(조각 머리 날짜 뒤 — ‘점심 8000, 지출 환불 신청 15000’). 첫 조각의 머리 날짜를 이어받은
//    뒤 조각은 그 날짜를 떼고 잇는다(다시 읽을 때 같은 날짜를 이어받는다). 만든 글을 다시 읽어(parseMultipleTransactions) 저장될 건 수·금액·날짜가 같고 묻지 않던 조각은 제 구분·
//    분류, 묻던 조각은 고른 구분일 때만 { one: false, expense, income } 를 돌려준다. 맞지 않으면 null — 부르는 쪽이 예문 없이 한 건씩 보내 달라고 한다.
// V22.9.167 검토 R2-23·R2-24: options = { payload, max, check } — 여러 건 글에만 쓴다. payload 가 기록 엔티티를 실어 왔으면 null, 만든 글이 max 자를 넘을 것이 조각 길이만으로
//    정해지면 조각을 읽기 전에 null, 만든 글과 그 글을 읽은 기록을 check(글, 기록)에 주어 거짓이면 그 예문을 내지 않는다(둘 중 하나라도 못 내면 null).
function kakaoTypeChoiceExamplesV229167(text, options = {}) {
  const source = String(text || "");
  const folded = stripCardDigitsV22994(foldInputWidth(source));
  const clauses = splitTransactionClauses(folded);
  if (clauses.length <= 1) {
    // 표식은 전각 숫자·점·괄호(‘１. ’)도 해석기처럼 본다 — 글자 하나씩 바꾼 줄로 표식 길이를 재고 원래 줄에서 뗀다(나머지 글자는 손대지 않는다).
    const unmark = (line) => { const head = KAKAO_LIST_MARKER_PREFIX.exec(line.replace(/[０-９．）]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))); return head ? line.slice(head[0].length) : line; };
    return { one: true, text: source.split(/\r?\n/).map((line) => unmark(line.trim()).trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").trim() };
  }
  // 검토 R2-23: 요청이 기록 엔티티(결제수단·구분·금액 …)를 실어 왔으면 예문을 만들지 않는다 — 예문을 다시 보내는 글에는 그 엔티티가 없어 묻지 않던 조각의 판정이 달라질 수 있다
  // (‘알바 81000, 환불 신청 15000’ + 결제수단 카드: 원 요청에서는 알바가 지출인데 단추 글로는 수입이 됐다).
  if (kakaoRecordEntityGivenV229166(options.payload)) return null;
  const headDate = extractLeadingDateHint(clauses[0]);
  // 이어받은 날짜는 splitTransactionClauses 의 carryDate 꼴(‘12/8’ → ‘12월 8일’)로 붙는다 — 두 꼴 모두 뗀다.
  const carried = headDate.replace(/(^|\s)(\d{1,2})[.\/-](\d{1,2})일?$/, "$1$2월 $3일");
  const pieces = clauses.map((clause, i) => {
    const head = i && headDate ? [headDate, carried].find((date) => clause.startsWith(`${date} `)) : "";
    return head ? clause.slice(head.length).trim() : clause;
  });
  // 검토 R2-24: 만든 글이 실릴 수 없는 길이(부르는 쪽이 주는 상한 — 본문 예문·단추의 긴 쪽)로 정해지면 조각을 읽기 전에 그만둔다. 만든 글은 조각들 + 이음(쉼표와 빈칸, 날짜만 쓴
  // 조각 뒤는 빈칸 하나) + 묻던 조각 앞의 구분(‘지출 ’ 석 자)이라 이 셈보다 짧을 수 없다. 예전에는 191자 글도 조각마다 두 번 다시 읽은 뒤 길이로 버렸다(/skill 가운데 18.64 → 34.88ms).
  const max = Number.isFinite(options.max) ? options.max : Infinity;
  if (pieces.reduce((sum, piece) => sum + piece.length, 0) + pieces.length - 1 + 3 > max) return null;
  const own = clauses.map((clause) => parseTransaction(clause, {}, true, source, false));
  const asked = own.map((parsed) => (parsed.ok && !!parsed.type_confirmation) || parsed.message === "transaction_type_confirmation_required");
  if (!asked.some(Boolean)) return null;
  const build = (word, type) => {
    const parts = [], want = [];
    for (const [i, piece] of pieces.entries()) {
      if (!asked[i]) {
        parts.push(piece);
        if (own[i].ok) want.push([own[i].type, own[i].category, own[i].amount, own[i].transaction_date]);
        continue;
      }
      const date = extractLeadingDateHint(piece);
      const part = date ? `${date} ${word} ${piece.slice(date.length).trim()}` : `${word} ${piece}`;
      const one = parseTransaction(i ? `${headDate && !date ? `${headDate} ` : ""}${part}` : part, {}, true, part, false);
      if (!one.ok || one.type_confirmation || one.type !== type || (own[i].ok && (one.amount !== own[i].amount || one.transaction_date !== own[i].transaction_date))) return "";
      parts.push(part);
      want.push([type, one.category, one.amount, one.transaction_date]);
    }
    // 날짜만 쓴 조각(머리말 줄 ‘어제’)은 다음 조각과 빈칸으로 잇는다(‘어제 점심 8000, 지출 환불 신청 15000’).
    const rebuilt = parts.map((part, i) => (!i ? "" : isDateOnlyPiece(parts[i - 1]) ? " " : ", ") + part).join("");
    const rows = parseMultipleTransactions(rebuilt, {});
    if (!Array.isArray(rows) || rows.blocked || rows.length !== want.length) return "";
    if (!rows.every((row, i) => row.type === want[i][0] && row.category === want[i][1] && row.amount === want[i][2] && row.transaction_date === want[i][3])) return "";
    // 검토 R2-23: 부르는 쪽의 확인(카카오 = 저장 직전 안전망을 만든 글과 원 요청에 — kakao/skill-handler.js)을 지나야 낸다.
    return typeof options.check !== "function" || options.check(rebuilt, rows) ? rebuilt : "";
  };
  const expense = build("지출", "expense"), income = expense ? build("수입", "income") : "";
  return expense && income ? { one: false, expense, income } : null;
}

// V22.9.165 K2(AGY 검토 12-07 N1 = V159:F-25 — 2026-12-08): ‘X랑 Y 금액’·‘X하고 Y 금액’ 은 ‘랑·하고’ 에서 나뉘어 금액 없는 앞 조각(X)이 버려지고 뒤 조각만 한 건으로
// 저장됐다 — ‘gs25 삼김이랑 바나나우유 3800’ 이 원문 ‘바나나우유 3800’·메모 ‘바나나우유’·기타지출(편의점 낱말 gs25 를 보지 못함), ‘떡볶이랑 튀김 합쳐서 11000’ 이 기타지출.
// 한 줄에서 나뉜 조각 가운데 한 건만 기록이 되고 버린 조각이 모두 ‘랑·하고’ 앞 조각이면, 그 줄을 나누지 않고 한 건으로 읽은 결과(다른 한 건짜리 말과 같은 읽기)가 나눈
// 한 건과 구분·금액·날짜·결제수단이 모두 같을 때만 그 한 건의 원문·메모를 줄 전체의 것으로 한다(다른 한 건짜리 말처럼 원문 = 받은 글, 메모 = 줄 전체에서 금액·날짜·결제
// 수단 말을 뺀 것). 분류는 나눈 한 건이 기본값(기타지출·기타수입)일 때만 줄 전체로 읽은 분류로 채운다 — 이미 정해진 분류(‘김밥이랑 커피 9000’ 의 카페/간식)는 그대로다.
// 금액·날짜 읽기는 바뀌지 않는다(나눈 한 건과 같을 때만 쓴다). 여러 줄 글(줄바꿈)·쉼표·‘그리고’ 로 나뉜 조각(따로 산 것일 수 있다 — ‘택시 그리고 커피 4500’)은 예전 그대로다.
// 여러 줄 알림(‘결제금액 14,900원 ⏎ 승인 ⏎ 넷플릭스’)까지 넓히면 가상 말뭉치 704문장에서 18문장이 바뀌었다 — 분류가 나아진 것은 1문장(보험), 16문장은 메모에 다른 줄의
// 잡담·안내(‘이거 넣어줘’·‘받는분 …’)가 붙었고, 1문장(‘중고차 계약금 500 냄 ⏎ 나머지는 담주에’)은 원문의 날짜 말 때문에 저장하던 것이 되묻기가 됐다. 그래서 같은 줄만 본다.
// 원문이 줄 전체가 되므로 운영 DB 의 같은 문장 유니크 인덱스(같은 날·같은 금액·같은 원문)는 앞 조각이 다른 두 말(‘gs25 삼김이랑 바나나우유 3800’·‘편의점 김밥이랑
// 바나나우유 3800’)을 더는 같은 문장으로 막지 않는다(예전에는 원문이 둘 다 ‘바나나우유 3800’ 이라 둘째가 거절됐다). 같은 말을 다시 보내면 예전처럼 같은 문장이다.
// V22.9.165 Codex 처음 검토 K2: ⑦ ‘하고’ 는 동사일 수 있어(‘운동하고 물 1500’ 이 [운동], ‘청소하고 물 1500’ 이 [생활용품]) 합치지 않는다 — ‘X하고 Y 금액’ 은 V22.9.164
// 그대로 나눈 조각이다. 합치는 것은 ‘랑·이랑’ 으로 이어진 앞 조각뿐이다. ⑪ 버린 조각은 줄에서 차례로 찾은 실제 자리 바로 뒤가 ‘랑’ + 빈칸일 때만 앞 조각이다 — ‘택시랑
// 커피 4500, 택시’ 의 쉼표 뒤 ‘택시’ 가 앞의 ‘택시랑’ 글자 때문에 함께 합쳐져 메모가 ‘택시랑 커피 , 택시’ 가 됐다(이제 예전 그대로). ⑥ 합친 한 건에는 V22.9.164 가
// 저장했을 원문(나눈 조각 — ‘쫀디기 1500’)을 legacyRawV229165 로 남긴다 — 저장 직전 120초 중복 판정(kakao/transaction-save.js)이 배포 직전에 앞 판 꼴로 저장된 같은 말도
// 같은 말로 본다(이 값은 저장하지 않는다).
function kakaoJoinedPieceRecordV229165(out = [], dropped = [], text = "", original = "", entityGiven = false) {
  if (out.length !== 1 || !dropped.length || /[\r\n]/.test(String(original || "").trim())) return null;
  // Codex 재검토 R2-K10: 버린 조각을 줄 글에서 indexOf 로 다시 찾지 않는다 — 같은 글자가 앞에 또 있으면(‘CU랑 커피 4500, CU’ 의 끝 ‘CU’ ↔ 앞 ‘CU랑’) 그 자리를 잡아 끝 조각이
  // ‘랑’ 앞 조각으로 읽혀 메모가 ‘CU랑 커피 , CU’ 가 됐다(V22.9.164 는 ‘CU랑 커피’). 나눌 때와 같은 구분(KAKAO_CLAUSE_SEPARATOR_V229165)으로 조각과 그 바로 뒤 구분을 차례로 얻어,
  // 버린 조각마다 앞 조각 다음부터 같은 조각을 찾고 그 뒤 구분이 ‘랑’ + 빈칸인지 본다. 줄 나누기(금액 있는 세미콜론·줄 안 번호 목록)로 줄이 둘 이상이거나, 버린 조각이 나눈 조각
  // 그대로가 아니면(머리 날짜·뒤 날짜를 붙인 조각) 예전 그대로다.
  const lines = transactionClauseLinesV229165(text);
  if (lines.length !== 1) return null;
  const parts = lines[0].split(KAKAO_CLAUSE_SEPARATOR_KEPT_V229165);
  const pieces = [];
  for (let k = 0; k < parts.length; k += 2) {
    const piece = String(parts[k] || "").trim();
    if (piece) pieces.push({ piece, after: String(parts[k + 1] || "") });
  }
  let from = 0;
  for (const piece of dropped) {
    let at = from;
    while (at < pieces.length && pieces[at].piece !== piece) at += 1;
    if (at >= pieces.length || !/^랑\s/.test(pieces[at].after)) return null;
    from = at + 1;
  }
  // 수가 따로 선 조각(‘11월 11일 …’·‘밤 11시에 …’·‘3층 …’·‘치킨 2마리’)과 한글 금액이 든 조각(‘삼천원’·‘택시 만오천이’)은 예전 그대로 둔다 — 수가 든 조각은
  // 저장 답이 ‘금액을 읽지 못해 저장하지 않은 말’ 로 알린다(Q-57). 날짜·수량·못 읽은 금액이 든 조각을 줄 전체 읽기로 덮지 않는다(줄 전체 메모에 다른 금액 말이
  // 남아 저장 금액과 어긋나 보이지 않게). 이름 끝에 붙은 수(‘gs25’·‘이마트24’)만 낱말로 본다. 한글 수 말은 십·백·천·만·억이 든 두 글자 이상의 수 글자 줄만 본다(‘구이’·‘사이다’·‘만두’ 는 낱말).
  if (dropped.some((piece) => /(?<![0-9A-Za-z가-힣])\d|[십백천만억]\s*원/.test(piece)
    || (piece.match(/[일이삼사오육칠팔구십백천만억]{2,}/g) || []).some((run) => /[십백천만억]/.test(run)))) return null;
  const row = out[0];
  const whole = parseTransaction(text, {}, true, original, entityGiven);
  if (!whole.ok || whole.type_confirmation || whole.type !== row.type || Number(whole.amount) !== Number(row.amount)
    || String(whole.transaction_date || "") !== String(row.transaction_date || "") || String(whole.payment_method || "") !== String(row.payment_method || "")) return null;
  const fallback = row.type === "income" ? "기타수입" : "기타지출";
  const result = [{ ...row, memo: whole.memo, category: row.category === fallback ? whole.category : row.category, raw_text: original, legacyRawV229165: row.raw_text }];
  const unread = (Array.isArray(out.unread) ? out.unread : []).filter((piece) => !dropped.includes(piece));
  if (unread.length) result.unread = unread;
  return result;
}

// V22.9.76 카카오 감사 1: 수입 낱말과 쓰는 말이 함께 있는 줄("월급 받아서 카드값 냈어 50만원")은 어느 쪽으로도
// 저장하지 않고 묻는다. parseTransaction 은 가져오기와 같이 쓰므로 ok 를 그대로 두고 표식만 붙이며, 카카오가 쓰는
// 이 함수만 막는다.
function mixedTypeConfirmation(parsed = {}) {
  return { message: "transaction_type_confirmation_required", reason: parsed.type_confirmation, amount: parsed.amount };
}

// V22.9.34 감사 N11: 저장하지 않은 이유를 빈 결과에 붙여 둔다. 배열로만 쓰는 호출부는 그대로 빈 목록을 본다.
function blockedTransactionParse(parsed = {}) {
  const out = [];
  if (parsed.message === "invalid_transaction_date" || parsed.message === "amount_incomplete" || (parsed.message === "amount_unit_required" || parsed.message === "transaction_type_confirmation_required")) out.blocked = { message: parsed.message, amount: Number(parsed.amount || 0), ...(parsed.reason ? { reason: parsed.reason } : {}) };
  return out;
}

// V22.9.81 U-24: 한 건 파서(extractDate → quickInputDate·resolveWeekdayPhrase)가 날짜로 읽는 말의 표. 여러 건 입력의 머리 날짜
// (extractLeadingDateHint)와 조각에 제 날짜가 있는지(hasDateHint)를 이 한 표에서 만든다. 예전에는 머리 날짜 정규식을 따로 적어 두어
// ‘지난·저번 금요일’(V22.9.78 N-12 의 주 없는 꼴)·‘모레’·‘20260731’·달 없이 쓴 ‘25일’이 빠졌고, "지난 금요일 커피 4500원 택시 8000원"의
// 택시가 오늘로 저장됐다(커피만 7월 31일). 표의 꼴은 quickInputDate 의 규칙을 그대로 옮겼다 — 그 함수는 브라우저 자산에 본문 그대로
// 실려 이 표를 부를 수 없으므로, 표의 말마다 한 건 파서와 같은 날을 읽는지는 validate-nlu-v22981 이 맞춰 본다. 두 번 앞(지지난주·
// 지지난달·저저번달)과 다가올 요일(다음·오는·이번·지난번 금요일)도 한 건 파서가 V22.9.81 부터 그 뜻으로 읽으므로 표에 둔다.
const AB_DATE_DAY_WORDS = "그끄저께|그끄제|엊그저께|엊그제|그저께|그제|어젯밤|엊저녁|어제|전날|오늘|금일|지금|방금|내일|모레";
const AB_DATE_DAY_PARTS = "아침|점심|저녁|밤|새벽|오전|오후";
const AB_DATE_MONTH_WORDS = "지지난\\s*달|저저번\\s*달|지난\\s*달|저번\\s*달|이번\\s*달|이달|다음\\s*달|담달";
const AB_DATE_YEAR_WORDS = "재작년|작년|지난\\s*해|올해|금년|내년|다음\\s*해";
// V22.9.93 Q-56: 점·슬래시·하이픈 날짜. 뒤에 글자가 붙거나(‘1.5L’·‘3.1절’·‘1.5만원’) 점·하이픈 뒤에 띄어 쓴 단위가 오면(‘1.5 만원’) 날짜가 아니다(quickInputDate 와 같은 규칙).
// 예전에는 앞 조각의 소수가 머리 날짜가 돼 ‘1.5L 콜라 2000, 커피 3000’ 의 커피가 1월 5일이 되고, 뒤 조각의 소수가 제 날짜로 보여 ‘어제 커피 4000, 택시 1.5만원’ 의 택시가 오늘이 됐다.
// Q-100: ‘원’ 뒤에 글자가 오면 낱말이다(‘7/3 원피스 3만원’, quickInputDate 와 같은 규칙).
const AB_DATE_NUMERIC = "(?!\\d{1,2}[.-]\\d{1,2}\\s+[억만천백십]+(?:\\s|$|원))\\d{1,2}[.\\/-]\\d{1,2}일?(?=\\s|$|[.,!?](?!\\d))(?!\\s*원(?![\\d가-힣]))";
// V22.9.181 R4: 날 숫자의 끝 — quickInputDate 의 dayEnds 와 같은 규칙이다. 예전에는 달 말 뒤 숫자의 앞 두 자리가 머리 날짜가 돼 ‘지난달 25만원 학원비⏎커피 4500원’ 의 둘째 줄이 ‘지난달 25 커피 4500원’
// (지난달 25일의 25원)이 됐다. ‘지난달 25일’·‘지난달25일’ 은 예전 그대로다.
const AB_DATE_DAY_END_V229181 = "(?!\\d)(?:\\s*일(?!(?:간|\\s*(?:치|동안|째))(?:의|은|는|을|를|만|도|로|이|가|에|씩|분|쯤|정도)?(?:\\s|$|[.,!?]))|(?=에(?=\\s|$|[.,!?](?!\\d)))|(?=\\s|$|[.,!?](?!\\d))(?!\\s*(?:원|[억만천백십]+)(?:원|\\d|\\s|$)))";
const AB_DATE_PHRASES = [
  "(?:하루|이틀|사흘|나흘|닷새|엿새|이레|열흘|보름)\\s*[전후](?=\\s|$)",
  "(?:\\d{1,2}|한|두|세|네|일|이|삼|사)\\s*(?:일|주일|주|달|개월)\\s*[전후](?=\\s|$)",
  `(?:${AB_DATE_MONTH_WORDS})?\\s*말일`,
  `(?:${AB_DATE_MONTH_WORDS})\\s*\\d{1,2}${AB_DATE_DAY_END_V229181}`,
  "20\\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])(?=\\s|$)",
  "20\\d{2}[.\\-/년\\s]+\\d{1,2}[.\\-/월\\s]+\\d{1,2}(?!\\d)일?",
  `(?:(?:${AB_DATE_YEAR_WORDS})\\s*)?\\d{1,2}\\s*월\\s*\\d{1,2}(?!\\d)\\s*일?`,
  `(?:(?:${AB_DATE_YEAR_WORDS})\\s*)?${AB_DATE_NUMERIC}`,
  "(?:지지난\\s*주|저저번\\s*주|지난\\s*주|저번\\s*주|전주|이번\\s*주|금주|다음\\s*주|내주|지지난번|지지난|저저번|지난번|지난|저번|이번|다음|(?:돌아|다가)?오는)?\\s*[월화수목금토일]요일",
];
// 달 없이 쓴 ‘25일’은 머리 날짜로만 본다. 뒤 조각의 ‘숙박 2일’·‘주차 3일’은 기간이기도 해서 조각의 제 날짜로 보면 머리 날짜를 잃는다(예전 그대로 머리 날짜).
// V22.9.185 N38: ‘3일 전에’ 의 ‘3일’ 은 날이 아니다(‘3일 전에 커피 4500 빵 3000’ 의 빵이 12월 3일이 됐다).
const AB_DATE_DAY_ONLY = "\\d{1,2}일(?=\\s|$)(?!\\s*[전후](?:에는|에도|엔|에)?(?:\\s|$))";
// 머리 날짜: 하루 말 바로 뒤에 때 말이 아닌 글자가 붙으면("오늘의집", "내일배움카드") 날짜가 아니다(예전 규칙 그대로, ‘모레’ 포함).
const AB_LEADING_DATE_GUARD = new RegExp(`^(?:${AB_DATE_DAY_WORDS})(?!(?:${AB_DATE_DAY_PARTS})(?:\\s|$))[가-힣A-Za-z]`);
const AB_LEADING_DATE_HINT = new RegExp(`^((?:${AB_DATE_DAY_WORDS}|${AB_DATE_PHRASES.join("|")}|${AB_DATE_DAY_ONLY})\\s*)`);
// 조각 안의 날짜: 예전부터 찾던 말(낱말 속에서도 찾았다)은 그대로 두고, 한 건 파서가 읽는데 빠져 있던 꼴(모레·20260731)은 표에서
// 그 파서와 같은 낱말 경계로 찾는다("아모레"는 날짜가 아니다). 조각이 제 날짜를 가지면 머리 날짜를 붙이지 않는다 — 붙이면 한 건 파서가
// 먼저 보는 머리 말이 조각의 날짜를 덮는다("어제 커피 4500원 모레 택시 8000원"의 택시가 어제가 됐다). 8자리 수는 달·날 꼴일 때만 날짜다(주문번호).
const AB_PIECE_DATE_HINT = new RegExp([
  "(오늘|금일|지금|방금|어제|전날|그제|그저께|엊그저께|어젯밤|엊저녁|엊그제|그끄저께|그끄제|내일|지난\\s*달|저번\\s*달|이번\\s*달|이달|다음\\s*달|담달|(?<![주연])말일(?!정(?![산기])|당(?!일))|(?:하루|이틀|사흘|나흘|닷새|엿새|이레|열흘|보름)\\s*[전후](?=\\s|$)|(?:^|\\s)(?:\\d{1,2}|한|두|세|네|일|이|삼|사)\\s*(?:일|주일|주|달|개월)\\s*[전후](?=\\s|$)|20\\d{2}[.\\-/년\\s]+\\d{1,2}|\\d{1,2}\\s*월\\s*\\d{1,2}|[월화수목금토일]요일)",
  `(?:^|\\s)(?:(?:${AB_DATE_DAY_WORDS})(?=(?:${AB_DATE_DAY_PARTS})?(?:\\s|$))|${AB_DATE_PHRASES.join("|")})`,
].join("|"));

// V22.9.185 N38: 조사가 붙은 머리 날짜로 시작해 한 줄에 여러 건을 이어 쓴 글(‘20일에 병원 12000 약국 6800’·‘어제는 커피 4500 빵 3000’·‘이틀 전에 …’)은 뒤 건이 오늘로 저장됐다(쉼표나 줄로 나눈 글은 글 접기가 조사를 떼어
// 이어 준다). 첫 건만 떼어 보면 글 접기가 이미 그 날로 읽는 정확한 꼴(날 말 + 낱말 하나 + 금액 — foldInputWidth 의 Q-106·Q-114)일 때만 그 날짜를 돌려준다. ‘어제도 마셨는데 오늘 또 커피 4000’·‘어제는 운동하고 물 1500’
// 처럼 그 꼴이 아니면 예전 그대로다. ‘지난 20일 커피 4500 빵 3000’ 은 ‘지난’ 을 뗀 날짜다(‘지난 20일 동안’ 은 기간이라 보지 않는다).
function headDateWithParticleV229185(piece) {
  // ‘어제랑 똑같이 커피 4000’ 의 ‘어제’ 처럼 금액 없는 앞 조각은 보지 않는다. 조사 없이 날짜로 시작하는 글(번호 목록의 ‘1. 어제 커피 4500⏎2. 오늘 택시 3000⏎3. 간식 2000’)은 부르는 곳이 이미 정한 그대로 둔다.
  if (!piece || !findAmountTokenSpans(piece).length || extractLeadingDateHint(piece)) return "";
  const last = /^지난\s*((?:[1-9]|[12]\d|3[01])일)\s+(?!동안|간|치|내내)[가-힣A-Za-z]+\s+\d[\d,]*\s*[만천]?\s*원?$/.exec(piece);
  return last ? last[1] : extractLeadingDateHint(foldInputWidth(piece, true));
}

function hasDateHint(text) {
  // V22.9.34 감사 N6·D4·D8: 엊그제·그끄저께, 말일, "일주일/이틀/한 달 전" 도 날짜 표현이다(quickInputDate 와 같은 말).
  return AB_PIECE_DATE_HINT.test(normalizeText(text));
}

function extractLeadingDateHint(text) {
  const t = normalizeText(text);
  if (AB_LEADING_DATE_GUARD.test(t)) return "";
  const m = t.match(AB_LEADING_DATE_HINT);
  return m ? m[1].trim() : "";
}

// V22.9.181 R4: 금액 없는 머리말 줄이 달·연도를 붙여 쓴 날짜로 시작하는데 그 날짜를 끝까지 읽지 못하는가(‘지난달 3명 회식⏎고기 90000’·‘2026년 12월 100일⏎커피 4500원’·‘11월 말일⏎커피 4500원’).
// ‘의’ 를 넣어 쓴 날짜(‘지난달의 25일, 커피 5100원’)는 읽는 꼴이 아니라 같다. 그 줄만 버리면 아래 기록이 오늘로 저장되므로 글 전체를 저장하지 않는다. 읽은 머리 날짜(‘12월 25일자 마트’ 의 ‘12월 25일’)는 예전처럼 아래 줄에 이어지고, 기록 뒤에 온 줄(‘커피 4500원⏎다음 모임은 12월 28일’)은
// 보지 않는다(예전처럼 저장하지 않은 말로 알린다).
const AB_CUT_DATE_HEAD_V229181 = new RegExp(`^(?:(?:${AB_DATE_MONTH_WORDS})(?:의\\s*(?:\\d|말일)|\\s*\\d)|20\\d{2}\\s*[.\\-/년]\\s*\\d{1,2}\\s*[.\\-/월]\\s*\\d|(?:\\d{2,4}\\s*년도?의?\\s*|(?:${AB_DATE_YEAR_WORDS})도?의?\\s*)?\\d{1,2}\\s*월의?\\s*(?:\\d|말일)|(?:\\d{2,4}\\s*년도?|(?:${AB_DATE_YEAR_WORDS})도?)의?\\s*말일)`);
function cutDateHeadV229181(clause) {
  if (!AB_CUT_DATE_HEAD_V229181.test(clause)) return false;
  const hint = extractLeadingDateHint(clause);
  return !hint || !extractDate(hint);
}

// 줄 하나를 문장 조각으로 나누는 구분(아래 splitTransactionClauses — V22.9.26: 공백이 붙은 슬래시와 가운뎃점도 구분, ‘10/3’ 의 날짜 슬래시는 나누지 않는다).
// V22.9.165 Codex 재검토 R2-K10: 합치기(kakaoJoinedPieceRecordV229165)가 같은 구분으로 조각과 그 바로 뒤 구분을 함께 얻는다(KEPT — 구분을 결과에 남기는 같은 꼴).
const KAKAO_CLAUSE_SEPARATOR_V229165 = /\s*(?:(?<!\d)[,，](?!\d)|[,，](?!\d)|(?<!\d)[,，]|;|；|\n|(?<=\s)\/|\/(?=\s)|·|(?<=^|\s)(?:그리고|또|추가로|다음으로)\s+|(?<=[가-힣]{2})(?:랑|하고)\s+)\s*/;
const KAKAO_CLAUSE_SEPARATOR_KEPT_V229165 = new RegExp(`(${KAKAO_CLAUSE_SEPARATOR_V229165.source})`);
// 글을 줄로 나눈다(줄바꿈·금액 있는 세미콜론·줄 안 번호 목록, 줄머리 목록 표식을 떼고 다듬은 글 — 아래 splitTransactionClauses 의 V22.9.63·Q-28 설명).
function transactionClauseLinesV229165(text) {
  return String(text || "").split(/\r?\n/).flatMap(splitAmountSemicolons).flatMap(splitInlineNumberedList).map((line) => normalizeText(line.trim().replace(KAKAO_LIST_MARKER_PREFIX, "")).trim()).filter(Boolean);
}

// V22.9.93 Q-104: 날짜만 쓴 줄은 다음 줄들의 날짜다(‘어제\n커피 4000\n오늘\n택시 8000’ 이 둘 다 어제였다).
// Q-107 (독립 검토 7·8회차): ‘N일’ 로 시작하는 조각은 운영처럼 머리 날짜를 따른다. ‘N일’ 은 기간일 수 있고(‘5일 약국 1만원\n3일 치 약값 9000’), 맨 숫자 줄도 머리 날짜가 아니다(‘택시 8000\n1.5\n커피 3000’). ‘랑’·‘하고’ 로 갈린 날 말은 날짜가 아니다(‘어제랑 똑같이 커피 4000’).
function splitTransactionClauses(text) {
  const raw = normalizeText(text);
  if (!raw) return [];
  // 접속사는 낱말 경계에서만 나눈다. 그냥 "또"로 자르면 "로또 10000"이 "로" + "10000"으로
  // 쪼개져 내용이 통째로 사라진다. 조사형(랑·하고)은 앞에 두 글자 이상 붙어 있을 때만 나눈다.
  // 숫자 사이의 쉼표는 자릿수 구분이지 문장 구분이 아니다. 그냥 나누면 "12,345원"이
  // "12" + "345원"으로 쪼개져 345원만 저장된다.
  // V22.9.63 감사(1:1 3): 줄바꿈은 normalizeText 가 공백으로 바꿔 아래 규칙의 \n 이 한 번도 쓰이지 않았다. 금액 없는 줄("커피")이
  // 다음 줄에 붙어 "커피 택시 8100원"이 됐고, "1. 점심 12000원" 같은 번호 목록은 1원으로 읽혔다. 줄을 먼저 나누고 줄머리 목록
  // 표식(1. · 2) · - · •)을 뗀 뒤, 예전 규칙을 줄마다 적용한다.
  // V22.9.93 Q-28: normalizeText 가 괄호를 지우므로 ‘2)’ 는 다듬기 전에 뗀다. 다듬은 뒤에 떼면 ‘2 커피 4000원’ 이 남아 저장되지 않았다.
  const lines = transactionClauseLinesV229165(text);
  let dateJoined = false;
  const sourceLines = lines.length ? lines : [raw];
  // V22.9.94 C-2: 첫 줄이 맨 ‘N일’ 하나뿐인 머리말 꼴(‘3일⏎커피 4000⏎5일⏎택시 8000’)이면 뒤에 오는 맨 ‘M일’ 한 줄도 다음 줄들의 날짜다.
  // 예전에는 ‘5일’ 줄이 ‘3일 5일’ 로 읽혀 택시도 3일에 저장되고 ‘3일 5일’ 을 못 읽은 말로 알렸다. 줄 전체가 ‘M일’ 일 때만이다.
  // ‘5일 택시 8000’ 처럼 낱말이 붙은 줄은 기간일 수 있어(‘5일 약국 1만원⏎3일 치 약값 9000’·‘10일 렌트 10만원⏎2일 보험 3만원’, Q-115) 예전처럼 머리 날짜를 따른다.
  // 첫 줄에 달이 있으면(‘6월 3일’) 달을 옮겨 붙일 수 없어 예전 그대로다.
  const dayHeadLine = (line) => /^(?:[1-9]|[12]\d|3[01])일$/.test(line);
  const dayHeadsOn = sourceLines.length > 1 && dayHeadLine(sourceLines[0]) && extractLeadingDateHint(raw) === sourceLines[0];
  const dayHeads = new Set();
  // V22.9.167 검토 R2-14: 줄 끝의 날짜만 쓴 조각(‘김밥 3000, 떡볶이 5000, 소계 8000, 어제’)이 그 줄의 모든 조각에 붙은 자리 — 그 날짜는 조각 제 날짜가 아니다.
  const sharedDate = new Set();
  let produced = 0;
  const firstPass = sourceLines.flatMap((line, index) => {
    const pieces = line
    // V22.9.26: 공백이 붙은 슬래시("커피 4500 / 점심 9000")와 가운뎃점도 문장 구분이다.
    // "10/3 마트 52000" 의 날짜 슬래시는 양쪽이 붙어 있어 나누지 않는다.
    .split(KAKAO_CLAUSE_SEPARATOR_V229165)
    .map((x) => String(x || "").trim())
    .filter(Boolean);
    const joined = attachDateOnlyPieces(pieces);
    dateJoined ||= joined.length < pieces.length;
    if (joined.length < pieces.length && isDateOnlyPiece(pieces[pieces.length - 1])) for (let k = 0; k < joined.length; k += 1) sharedDate.add(produced + k);
    if (dayHeadsOn && index > 0 && joined.length === 1 && dayHeadLine(line)) dayHeads.add(produced);
    produced += joined.length;
    return joined;
  });
  let datePrefix = extractLeadingDateHint(raw);
  const headed = datePrefix || !firstPass.length || sourceLines.length > 1 ? "" : headDateWithParticleV229185(splitByAmountEnds(firstPass[0])[0]); // V22.9.185 N38 — 한 줄에 이어 쓴 글만(줄마다 적은 목록은 예전 그대로)
  if (headed) datePrefix = headed;
  // V22.9.93 Q-56: 머리 날짜는 ‘7월 3일’ 꼴로 붙인다. ‘7.3’ 그대로 붙이면 다음 조각의 ‘만원’ 과 이어져 7.3만 = 73,000원이 됐다.
  const carryDate = (date) => date.replace(/(^|\s)(\d{1,2})[.\/-](\d{1,2})일?$/, "$1$2월 $3일");
  const clauses = [];
  // V22.9.167 검토 R2-14: 조각마다 제 날짜 말이 있었는가(머리 날짜를 이어받기 전 — 이어받은 날짜·줄 끝 날짜만 쓴 조각의 날짜는 제 날짜가 아니다). 합계 끝말 판정이 본다.
  const ownDate = [];
  for (const [at, part] of firstPass.entries()) {
    if ((isDateOnlyPiece(part) && !raw.includes(`${part}랑 `) && !raw.includes(`${part}하고 `)) || dayHeads.has(at)) datePrefix = part;
    // V22.9.93 Q-117: 줄 전체에서 한 조각이어도 그 조각만 보면 금액이 둘일 수 있다(‘커피 5000점심 9000 택시 3000’ 의 앞 조각). 다시 나누지 않으면 뒤 금액이 메모로 사라진다.
    const pieces = splitByAmountEnds(part).flatMap(splitByAmountEnds).flatMap(gluedCardPiecesV229187);
    for (let [k, piece] of pieces.entries()) {
      const own = hasDateHint(piece) && !sharedDate.has(at);
      // V22.9.185 Codex 재검토 P1-06: 날짜로 시작한 한 줄 글에서 뒤 조각이 다른 날로 시작하면, 그 뒤의 날짜 없는 조각은 그날을 잇는다(‘어제 커피 4500 오늘 빵 3000 우유 2000’ 의 우유가 어제로
      // 저장됐다). 줄마다 적은 목록과 ‘3일 전’ 처럼 사이를 세는 말은 예전 그대로다.
      const later = datePrefix && own && sourceLines.length === 1 && (at || k) ? extractLeadingDateHint(piece) || headDateWithParticleV229185(piece) : "";
      // V22.9.81 U-24: 머리 날짜로 시작하는 조각(첫 조각)에는 다시 붙이지 않는다. 달 없는 ‘25일’은 조각 날짜 판정에 없어 두 번 붙으면 메모에 ‘25일’이 남는다.
      if (datePrefix && !hasDateHint(piece) && !`${piece} `.startsWith(`${datePrefix} `) && !(headed && at === 0 && k === 0)) piece = `${carryDate(datePrefix)} ${piece}`;
      if (piece.trim()) { clauses.push(piece.trim()); ownDate.push(own); }
      if (later && !/[전후]$/.test(later)) datePrefix = later;
    }
  }
  if (dateJoined) clauses.dateJoined = true;
  clauses.ownDateV229167 = ownDate;
  return clauses;
}

// V22.9.93 Q-85: 쉼표 뒤에 날짜만 쓴 조각은 앞 조각의 날짜다(‘커피 4000, 어제’ 의 날짜를 버려 오늘로 저장됐다. 웹은 읽었다). 줄 끝 조각이면 앞 조각 모두의 날짜다(‘커피 4000, 택시 8000, 어제’).
// 맨 숫자 꼴은 기간·수량일 수 있어 잇지 않는다(‘숙박 20만원, 2일’·‘콜라 2000, 1.5’·‘쿠폰 1000, 1/2’). ‘후’ 로 끝나면 쓴 날이 아니다(‘적금 50만원, 6개월 후’, Q-120). 연도까지 쓴 세 칸은 날짜다(‘택시 8000, 26. 3. 5’). 줄이 다르면 다음 줄의 머리말일 수 있어 잇지 않는다.
function isDateOnlyPiece(piece) {
  return piece === extractLeadingDateHint(piece) && !piece.endsWith("후") && (!/^\d/.test(piece) || /^\d{1,2}\s*월|[전후]$|^\d{2,4}\s*[./\-년]\s*\d{1,2}\s*[./\-월]\s*\d{1,2}/.test(piece));
}

function attachDateOnlyPieces(pieces) {
  if (isDateOnlyPiece(pieces[0])) return pieces;
  const out = [];
  for (const piece of pieces) {
    if (out.length && isDateOnlyPiece(piece)) out[out.length - 1] += ` ${piece}`;
    else out.push(piece);
  }
  const trailing = pieces[pieces.length - 1];
  return out.length < pieces.length && isDateOnlyPiece(trailing) ? out.map((piece) => (hasDateHint(piece) ? piece : `${piece} ${trailing}`)) : out;
}

// V22.9.93 Q-59: 세미콜론은 다듬으면 지워져 다음 조각과 이어졌다(‘식사 12000; 천 원 커튼’ 이 12,000,000원). 조각마다 금액이 있을 때만 줄처럼 나눈다(‘날짜=2026-09-02; 금액=12000; 메모=점심’ 은 한 건이다).
function splitAmountSemicolons(line = "") {
  const parts = line.split(/[;；]/);
  return parts.length > 1 && parts.every((part) => findAmountTokenSpans(part).length) ? parts : [line];
}

// V22.9.93 Q-53: 한 줄로 이어 쓴 번호 목록을 줄로 나눈다. ‘1. 김밥 1만 2. 떡볶이 4천원’ 의 ‘1만 2’ 가 10,002원이 됐고, ‘1. 김밥 1만원 2. 떡볶이 4천원’ 은 저장되지 않았다.
// 1번으로 시작해 같은 표식의 다음 번호가 차례로 이어질 때만 목록이다(문장 속 ‘2.’ 하나로는 나누지 않는다). 나눈 줄은 다시 접는다(‘1. 커피 4000 2. 12. 25 점심 9000’ 의 날짜가 줄 가운데라 12원·25원 두 건이 됐다).
function splitInlineNumberedList(line = "") {
  const mark = /^\s*1([.)])\s/.exec(line)?.[1];
  if (!mark) return [line];
  const parts = [];
  let from = 0;
  for (let next = 2; next <= 20; next += 1) {
    const at = line.indexOf(` ${next}${mark} `, from);
    if (at < 0) break;
    parts.push(line.slice(from, at));
    from = at + 1;
  }
  parts.push(line.slice(from));
  return parts.length > 1 ? parts.map((part) => foldInputWidth(part)) : parts;
}

// V22.9.93 Q-47: 금액 뒤에서 나눈 조각의 머리에 이음말·부호가 남아 메모가 ‘과 점심’·‘+ 점심’ 이었다. Q-81 의 끝맺음(‘커피 4000에 빵 3000’)도 같다.
// V22.9.93 Q-76: 금액으로 시작해 낱말로 끝나는 줄은 금액 앞에서 나눈다. ‘4000 커피 5000 라면’ 이 4,000원 기타지출과 5,000원 ‘커피 라면’ 이 됐다. 낱말로 끝나지 않거나(‘5000 커피 4000’) 금액 사이에 날짜가 있으면(날짜가 뒤 금액의 것이다) 예전대로 읽는다.
function splitByAmountEnds(text) {
  const t = normalizeText(text);
  const spans = findAmountTokenSpans(t);
  if (spans.length <= 1) return [t];
  const head = t.slice(0, spans[0].start).trim();
  const dated = spans.slice(1).some((span, i) => hasDateHint(t.slice(spans[i].end, span.start)));
  if ((!head || head === extractLeadingDateHint(t)) && !dated && t.slice(spans[spans.length - 1].end).trim()) {
    return spans.map((span, i) => t.slice(i ? span.start : 0, i + 1 < spans.length ? spans[i + 1].start : t.length).trim());
  }
  const out = [];
  let start = 0;
  for (let i = 0; i < spans.length; i++) {
    const end = spans[i].end;
    const part = t.slice(start, end).replace(i ? /^\s*(?:(?:과|와|랑|이랑|하고|및|에|이고|이며|이요|요|이에요|예요|입니다|임|정도|쯤|가량)\s+|[.+\-–—ㅡ&|]+\s*)/ : "", "").trim();
    if (part) out.push(part);
    start = end;
  }
  const tail = t.slice(start).trim();
  if (tail) {
    if (out.length) out[out.length - 1] = `${out[out.length - 1]} ${tail}`.trim();
    else out.push(tail);
  }
  return out;
}

function findAmountTokenSpans(text) { return moneyTokenSpans(normalizeText(text)); }

// V22.9.187: ‘점심 9000카드 커피 4500원’ 은 앞의 9000카드가 금액인지 카드 번호인지 몰라 읽지 않는데, 그 말이 커피의 메모(‘점심 9000 커피’)로 들어가 점심을 못 적은 줄 알 수 없었다. 산 것(분류를 아는 말) 바로 뒤의
// 100원 단위 네 자리 넘는 수에 ‘카드’ 가 붙고 그 뒤에 산 것(이것도 분류를 아는 말)과 금액이 이어지면 앞을 따로 떼어, 저장 답이 ‘금액을 읽지 못해 저장하지 않은 말’ 로 알리게 한다(Q-57). 금액으로 읽지는 않는다 —
// ‘신한 1234카드 …’·‘법인 1200카드 …’·‘끝자리 9000카드 …’ 는 카드 번호라 그대로고, 뒤가 산 것인지 모르는 말이면(‘점심 9000카드 4500원’·‘점심 9000카드 결제 4500원’·‘저녁 30000카드 먹고 15000원’) 앞 판처럼 한 건이며(떼면 ‘점심’ 과 카드를 잃고 ‘먹고’ 라는 이름의 기록이 된다), 이음말로 이은 ‘점심 9000카드 이랑 커피 4500원’ 은 앞 판처럼 되묻는다.
const AB_GLUED_CARD_V229187 = /^((?:.*\s)?([가-힣A-Za-z]{2,10})\s?(\d{1,3}(?:,\d{3})+|\d{4,6})카드)\s+(?!(?:이랑|랑|하고|과|와)\s)(\S.*)$/;
function gluedCardPiecesV229187(piece) {
  const m = /\d카드\s/.test(piece) ? AB_GLUED_CARD_V229187.exec(piece) : null, amount = m ? Number(m[3].replace(/,/g, "")) : 0;
  if (!m || amount < 1000 || amount % 100 !== 0 || /^기타/.test(inferCategoryPairV229166(m[2], "expense", m[2])[0] || "기타")) return [piece];
  const next = findAmountTokenSpans(m[4]).length ? parseTransaction(m[4], {}) : null;
  return next?.ok && next.type === "expense" && !/^기타/.test(next.category || "기타") ? [m[1], m[4]] : [piece];
}

// V22.9.181 R4: 달 말 뒤에 ‘일’ 없이 쓴 날 숫자가 금액으로도 읽히면(‘지난달 25 학원비 25만원’) 날도 금액도 정할 수 없다("also" — 저장하지 않고 날짜를 묻는다). 예전에는 지난달 25일의 25원 기록이
// 두 건 저장됐다. 금액이 그 숫자뿐이면(‘지난달 25 학원비’·수정 창의 ‘날짜 지난달 25’) 금액이 없는 글이다("only"). 금액으로 읽히지 않는 꼴(‘다음 달 1 월세 50만원’)은 예전 그대로다("").
const AB_BARE_MONTH_DAY_V229181 = new RegExp(`(?:${AB_DATE_MONTH_WORDS})\\s*(\\d{1,2})(?=\\s|$)`);
function bareMonthDayReadAsMoneyV229181(text) {
  const m = AB_BARE_MONTH_DAY_V229181.exec(text), at = m ? m.index + m[0].length - m[1].length : 0;
  const spans = m ? findAmountTokenSpans(text) : [], inDay = spans.filter((span) => span.start <= at && at < span.end);
  return !inDay.length ? "" : inDay.length === spans.length ? "only" : "also";
}

// V22.9.93: 점 자릿수 판정은 줄 전체를 봐야 한다(foldInputWidth 머리말). 입구에서 이미 접은 절은 folded 로 넘겨 다시 판정하지 않는다.
// V22.9.166(Codex 처음 검토 W1-③): typed = 받은 그대로의 글(여러 건이면 메시지 전체 — parseMultipleTransactionsPlainV229122 가 넘긴다. 주지 않으면 text).
// 글 다듬기가 지우는 괄호·부호(‘편의점(알바) 80000’·‘점심:알바 12000’)를 수입 명사 판정이 보게 한다 — 다른 판정은 typed 를 쓰지 않는다.
function parseTransaction(text, payload, folded = false, typed = text, entityGivenByRequest = false) {
  const raw = normalizeText(foldInputWidth(text, folded));
  const params = extractKakaoParams(payload);
  const entityType = normalizeType(params.type || params.transaction_type || params.거래구분 || params.구분);
  const typeDetail = entityType ? null : detectTypeDetail(raw);
  // V22.9.166 W1: 지출로 읽힌 글이 수입 명사로 끝나는 기록 꼴이면 수입이다(client/shared-input-parsers.js incomeNounEndV229166 — ‘알바 80000’·‘편의점 알바 80000’·
  // ‘국민연금 수령 600000’ 이 지출로 저장됐다). 구분을 엔티티로 받았거나 구분 낱말·받은 말·준 말·쓰는 말·카드 결제로 정해진 글은 그대로다(그 함수가 그런 글을 모두 뺀다).
  // 웹 빠른 입력(quickSmartInputController)도 같은 함수에 같은 글을 넘겨 같은 구분을 고른다. 분류·메모는 아래에서 뒤집은 구분으로 읽는다(수입 규칙).
  // 뒤집은 해석에는 type_reason 을 남긴다 — 가계부가 그 낱말을 지출 쪽에만 가르쳐 두었는지·등록한 결제수단이 읽히는지 보는 쪽(settings/payment-assets.js
  // expenseTaughtIncomeNounV229166·expensePaidIncomeNounV229166)과 저장 직전 중복 판정(kakao/transaction-save.js)이 이 판정으로 수입이 된 줄만 알아보게(엔티티·구분 낱말·
  // 받은 말로 수입인 줄에는 없다). 저장 칸은 아니다(저장 행은 칸을 골라 만든다).
  // Codex 처음 검토 W1-⑤: 요청이 기록 엔티티를 하나라도 실어 오면 뒤집지 않는다 — 구분뿐 아니라 결제수단·분류·메모·금액·날짜도. 엔티티로 받은 칸은 글의 그 칸을
  // 덮으므로(‘지원금 50000’ + 결제수단 카드 + 분류 장보기 = 카드로 장 본 돈, ‘알바 80000’ + 메모 수리비) 글의 마지막 낱말만으로 구분을 바꾸지 않는다. 엔티티 이름은
  // 아래에서 읽는 것과 같은 목록이다(KAKAO_RECORD_ENTITY_KEYS_V229166 — 해석이 읽지 않는 다른 값은 보지 않는다).
  // Codex 재검토 ⑨: 여러 건으로 나뉜 조각은 엔티티 없이 읽는다(payload {}) — 요청에 기록 엔티티가 있었다는 것은 부르는 쪽이 알려 준다(entityGivenByRequest).
  const entityGiven = entityGivenByRequest === true || KAKAO_RECORD_ENTITY_KEYS_V229166.some((key) => params[key] !== undefined);
  const incomeNounEnd = !entityType && !entityGiven && typeDetail.type === "expense" && incomeNounEndV229166(raw, typed);
  const type = entityType || (incomeNounEnd ? "income" : typeDetail.type);
  if (!entityType && /(?:결제|승인)\s*취소/.test(raw) && !/(?:^|\s)(?:수입|지출)(?=\s|$)/.test(raw)) return {ok:false,message:"transaction_type_confirmation_required"};

  const entityAmountValue = params.amount || params.amount_text || params.금액;
  // V22.9.181 R5: 금액 엔티티도 금액 하나로 끝까지 읽힐 때만 쓴다(‘2천만3천원’ → 3,000원이 아니다). 글에서 읽는 금액도 일부만 읽었으면 저장하지 않는다.
  const amountInfo = entityAmountValue ? { amount: parseSingleAmountFieldV229122(entityAmountValue), raw: String(entityAmountValue) } : extractAmount(raw);
  if (entityAmountValue ? !amountInfo.amount && parseAmountValue(entityAmountValue) > 0 : !!amountInfo && amountTextCutV229181(raw)) return { ok: false, message: "amount_incomplete" };
  const bareDayV229181 = bareMonthDayReadAsMoneyV229181(raw);
  if (!amountInfo || !Number.isFinite(amountInfo.amount) || amountInfo.amount <= 0 || (!entityAmountValue && bareDayV229181 === "only")) {
    return { ok: false, message: amountFailText() };
  }
  // V22.9.34 감사 N11: 단위 없는 한 자리 숫자("택시 7", "5")를 1~9원 지출로 저장하지 않고 다시 묻는다.
  if (!entityAmountValue && amountInfo.amount < 10 && !/[원십백천만억]/.test(String(amountInfo.raw || ""))) {
    return { ok: false, message: "amount_unit_required", amount: Math.round(amountInfo.amount) };
  }

  const entityDateValue = params.date || params.transaction_date || params.날짜 || params.일자;
  const transactionDate = entityDateValue ? normalizeDateValue(entityDateValue) : bareDayV229181 === "also" ? "" : extractDate(raw);
  if (!transactionDate) return {ok:false, message:"invalid_transaction_date"};
  const paymentMethod = normalizePaymentMethod(params.payment_method || params.payment || params.결제수단 || params.수단) || detectPaymentMethod(raw);
  const explicitCategory = normalizeCategoryName(params.category || params.카테고리 || params.분류, type);
  const entityMemo = params.memo || params.description || params.메모 || params.내용;
  // V22.9.162(Codex 재검토 P1-6): 분류보다 메모를 먼저 다듬는다 — 위험한 음식 낱말(빙수·와플·훠궈·샤브샤브)은 메모가 그 말로 끝나는 한 낱말일 때만 그 분류다
  // (category-rules.js inferCategoryFromMemoV229162). 분류는 메모가 비었을 때의 대신 글로만 쓰이므로(‘기타지출’ 이 나오면) 그때만 분류를 넣어 다시 다듬는다 — 메모는 예전과 같다.
  const memoSource = entityMemo ? String(entityMemo) : raw;
  const bareMemo = cleanMemo(memoSource, amountInfo.raw, type, paymentMethod, "");
  // V22.9.166 Codex 재검토(12-09) ⑭: 앞 판(V22.9.165)의 차례로 읽은 분류가 다르면 함께 남긴다(category_before — 이 판의 낱말이 채운 글·덮은 글뿐이다. 가계부의 키워드를 보는
  // 쪽 settings/payment-assets.js applyUserSettingsToParsedTransactions 가 읽는다. 저장 칸은 아니다 — 저장 행은 칸을 골라 만든다).
  const [inferredCategory, categoryBefore] = explicitCategory ? [explicitCategory, explicitCategory] : inferCategoryPairV229166(raw, type, bareMemo);
  const category = inferredCategory;
  const memo = /^기타(?:지출|수입)$/.test(bareMemo) ? cleanMemo(memoSource, amountInfo.raw, type, paymentMethod, category) : bareMemo;
  // V22.9.167 W1: 지출로 읽힌 글의 다듬은 메모가 ‘취소’ 꼴로 끝나면(‘취소 15000’·‘커피 4500 취소’·‘주문취소 15000’·‘취소했어 15000’ — client/shared-input-parsers.js
  // cancelEndAskV229167, 웹 빠른 입력과 같은 함수) 결제·승인 취소처럼 저장하지 않고 묻는다. 위(금액 읽기 앞)의 결제·승인 취소와 달리 금액을 읽은 뒤의 표식(type_confirmation "cancel_end")으로
  // 남긴다 — 카카오가 쓰는 parseMultipleTransactions 만 막고(카카오 type_cancel 답), 가져오기(import/flexible-import-parser.js)는 예전처럼 읽어 제 취소 확인 표시를 단다.
  // 금액이 없는 글(‘취소’·‘방금 취소’)은 예전 답 그대로다. 구분을 엔티티로 받은 요청은 보지 않는다(결제·승인 취소 줄과 같다).
  const cancelEnd = !entityType && type === "expense" && cancelEndAskV229167(raw, type);

  return {
    ok: true,
    type,
    amount: Math.round(amountInfo.amount),
    category,
    memo,
    payment_method: paymentMethod,
    transaction_date: transactionDate,
    ...(typeDetail && typeDetail.ambiguous ? { type_confirmation: "mixed_cues" } : cancelEnd ? { type_confirmation: "cancel_end" } : {}),
    // V22.9.167 W2: 구분 되묻기의 까닭이 ‘환불’ 의 부정·대기 꼴이면 그 까닭을 함께 남긴다(여러 건 글의 머리 구분 — parseMultipleTransactionsPlainV229122). 저장 칸은 아니다.
    ...(typeDetail && typeDetail.ambiguous && typeDetail.reason ? { type_confirmation_reason: typeDetail.reason } : {}),
    ...(incomeNounEnd ? { type_reason: "income_noun_end" } : {}),
    ...(categoryBefore !== category ? { category_before: categoryBefore } : {}),
  };
}

function amountFailText() {
  return [
    "금액을 같이 보내주시면 바로 기록할 수 있어요.",
    "",
    "예시:",
    "점심 12000원 국민카드",
    "커피 4천5백원 현금",
    "마트 3만원 삼성페이",
    "지난달 25일 월세 80만원",
    "월급 250만원",
  ].join("\n");
}

// V22.9.166 Codex 재검토 ⑨: 요청이 기록 엔티티를 하나라도 실어 왔는가(parseTransaction 과 같은 목록 — 여러 건 해석이 조각에 알려 준다).
function kakaoRecordEntityGivenV229166(payload) {
  const params = extractKakaoParams(payload);
  return KAKAO_RECORD_ENTITY_KEYS_V229166.some((key) => params[key] !== undefined);
}

// V22.9.166: parseTransaction 이 읽는 기록 엔티티 이름 전부(구분·금액·날짜·결제수단·분류·메모 — 그 함수의 params.* 읽기와 같은 목록이다. 검사가 견준다).
const KAKAO_RECORD_ENTITY_KEYS_V229166 = Object.freeze(["type", "transaction_type", "거래구분", "구분", "amount", "amount_text", "금액", "date", "transaction_date", "날짜", "일자",
  "payment_method", "payment", "결제수단", "수단", "category", "카테고리", "분류", "memo", "description", "메모", "내용"]);

function extractKakaoParams(payload) {
  const out = Object.create(null);
  const sources = [payload?.action?.params, payload?.action?.detailParams, payload?.params, payload?.detailParams];
  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const key of Object.keys(src)) {
      const value = unwrapKakaoParam(src[key]);
      if (value !== undefined && value !== null && String(value).trim() !== "") out[key] = value;
    }
  }
  return out;
}

function unwrapKakaoParam(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string" || typeof value === "number") return value;
  if (Array.isArray(value)) return value.map(unwrapKakaoParam).filter(Boolean).join(" ");
  if (typeof value === "object") {
    if (value.value !== undefined) return value.value;
    if (value.origin !== undefined) return value.origin;
    if (value.resolved !== undefined) return value.resolved;
    if (value.groupName !== undefined) return value.groupName;
    try { return JSON.stringify(value); } catch (e) { return String(value); }
  }
  return String(value);
}
// @build:exports-start
export {
  KAKAO_CLAUSE_SEPARATOR_V229165, KAKAO_LIST_MARKER_PREFIX, attachDateOnlyPieces,
  cardDigitsShapesV229153, cardSmsDatesV229122, extractLeadingDateHint, findAmountTokenSpans,
  hasDateHint, isDateOnlyPiece, kakaoTypeChoiceExamplesV229167, parseMultipleTransactions,
  parseTransaction, splitAmountSemicolons, splitByAmountEnds, splitInlineNumberedList,
  stripCardDigitsV22994,
};
// @build:exports-end
