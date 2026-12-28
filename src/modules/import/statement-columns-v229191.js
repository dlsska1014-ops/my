// V22.9.191(V188:F-25): 카드 명세서에서 운영판이 고른 금액 칸이 의심스러울 때만 다시 보는 규칙. DB·화면이 없고 글과 숫자만 본다.
//  ① ‘할인금액 1500, 청구금액 10500’ 이 1,500원으로 저장됐다(‘할인금액’ 에 별칭 ‘금액’ 이 들어 있고 왼쪽 값이 먼저다).
//  ② ‘통화 USD, 승인금액 100, 원화금액 145000’ 이 100원으로 저장됐다(지출 별칭 ‘승인금액’ 이 금액 별칭보다 먼저다).
//  ③ ‘승인상태 승인취소’·‘취소여부 Y’ 인 줄이 보통 지출로 골라진 채 저장됐다(그 칸을 읽지 않았다).
// 바탕은 늘 운영판이 고른 칸이다. 그 칸의 제목이 낸 돈이 아니거나(할인·적립·세금·취소한 돈) 외국 돈일 때만 다른 칸을 보고, 하나로 정하지 못하면 값을 그대로 두고 확인할 줄로 남긴다(미리 고르지 않는다).
// 다른 칸의 값을 넣은 줄도 운영판이 읽던 금액과 다르면 늘 확인할 줄이다(changed — importReviewedMoneyV229191). 제목을 잘못 짚어도 틀린 금액이 확인 없이 저장되지 않는다.
// 입금·출금·수입·지출 칸과 사용자가 직접 연결한 열은 건드리지 않는다. 새 열 이름을 금액으로 더 읽지 않는다.

// 낸 돈이 아닌 금액 열. 괄호 밖의 제목만 본다(‘결제금액(부가세 별도)’·‘입금액(캐시백)’ 은 결제금액·입금액이다). ‘국세금액’·‘자동차세금액’ 은 세금을 낸 돈이다.
const ASIDE_V229191 = /할인|적립|포인트|쿠폰|마일리지|캐시백|페이백|리워드|혜택|차감|감면|부가세|부가가치세|세액|(?<![과면영월전상국방득관시민산차록여속도])세금(?!계산서)|봉사료|^취소|부분취소|^환불|누적|한도|잔여/;
const ASIDE_WORD_V229191 = /(?<![a-z])(?:discount|points?(?!\s+of\s+sale)|rewards?|cash\s?back|coupons?|vat|tax(?:es)?|refund(?:ed)?|cancell?ed)(?![a-z])/;
// 깎고 난 돈·세금을 넣거나 뺀 돈은 낸 돈일 수 있다(‘할인후금액’·‘부가세포함금액’·‘할인 전 금액’).
const PAID_V229191 = /후(?!불)|할인된|할인전(?!체)|포함|제외|별도|실결제/;
const PAID_WORD_V229191 = /(?<![a-z])(?:after|before|inc(?:l\w*)?|excl\w*|net|paid|with|without)(?![a-z])/;
// 낸 돈에 더하거나 뺀 돈(‘결제금액+수수료’·‘결제금액-할인금액’)도 낸 돈이다. ‘-’ 는 앞쪽이 낸 돈일 때만 뺀 것으로 본다(‘할인-금액’ 은 할인금액이다).
const MONEY_PART_V229191 = /금액|대금|요금|합계|총액|(?<![a-z])(?:amount|total|price)(?![a-z])/;
const FEE_V229191 = /수수료|(?<![a-z])fees?(?![a-z])/;
const paidPartV229191 = (part = "") => MONEY_PART_V229191.test(part) && !ASIDE_V229191.test(part.replace(/\s+/g, "")) && !ASIDE_WORD_V229191.test(part) && !FEE_V229191.test(part);
const composedV229191 = (said = "") => { const parts = said.split(/\s*[+＋]\s*/); return parts.length > 1 && parts.some(paidPartV229191) || /[^\s-]\s*[-−–]\s*[^\s-]/.test(said) && paidPartV229191(said.split(/[-−–]/)[0]); };
// ‘할인결제금액’·‘할인적용금액’·‘최종할인금액’ 은 깎고 낸 돈인지 깎은 돈인지 제목만으로 모른다 — 다른 칸으로 바꾸지 않고 확인할 줄로 둔다.
const MIXED_V229191 = /적용|반영|최종|(?:결제|이용|승인|청구|납부|매출|매입|거래)(?:금액|대금|액)$/;
// ‘매입금액’·‘매출금액’ 에는 ‘입금’·‘출금’ 이 글자로만 들어 있다(카드 명세서의 쓴 돈이다).
const IN_OUT_V229191 = /(?<!매)입금|(?<!매)출금|수입|지출|맡기신|찾으신/;
const IN_OUT_WORD_V229191 = /(?<![a-z])(?:deposits?|withdraw\w*|income|expenses?|credit|debit)(?![a-z])/;
const FOREIGN_CODE_V229191 = /(?<![a-z])(?:usd|eur|jpy|cny|rmb|gbp|hkd|twd|ntd|thb|vnd|php|sgd|aud|cad|chf|nzd|idr|myr|inr|rub|mxn|brl|aed|sar|khr|lak|mmk|npr|kzt|uzs|mnt|mop|czk|huf|pln|sek|nok|dkk|ils|zar)(?![a-z])/;
const LIRA_V229191 = /(?<![A-Za-z])TRY(?![A-Za-z])/; // 소문자가 섞인 ‘Amount to Try’ 는 리라가 아니다
const FOREIGN_NAME_V229191 = /외화|해외통화|달러|엔화|유로|위안|파운드|바트|프랑|페소|루피|링깃|루블|리라|디르함|투그릭/;
const bracketsV229191 = (text = "") => [...text.matchAll(/[([]([^)\]]*)[)\]]/g)].map((match) => match[1]);

// 취소를 알리는 칸의 갈래: "status" = 상태 칸 · "cancel" = 취소 여부 칸(‘Y’ 도 읽는다) · "when" = 취소한 날·취소한 금액 칸(0 이 아닌 숫자가 있을 때) · "" = 그 밖. 괄호를 뗀 제목 전체가 이 꼴일 때만이다.
const CANCEL_COLUMNS_V229191 = [
  ["status", /^(?:승인|거래|이용|결제|매입|매출|사용|처리|주문|진행)?(?:상태|결과)(?:승인취소)?$|^(?:transaction|order|payment)?status$/],
  ["cancel", /^(?:승인|거래|이용|결제|매입)?(?:부분|전체)?취소(?:여부|유무|구분|상태)?$|^(?:환불|반품)(?:여부|유무|구분|상태)$|^(?:cancell?ed|refunded)$/],
  ["when", /^(?:부분)?(?:취소|환불|반품)(?:일|일자|일시|날짜|금액|액)$/],
];

// 열 하나의 제목이 알리는 것. 표마다 한 번 본다(importColumnMetadata).
//  role "aside" = 낸 돈이 아닌 금액 · "fee" = 수수료 · "mixed" = 낸 돈인지 모르는 이름 · "" = 보통. inOut = 입금·출금 칸 · valued = 평가한 돈. mark "won" = 원화 표시 · "foreign" = 외국 돈 · "here" = 현지 금액 · "abroad" = 해외 금액(원화로 적힌 표도 있다) · "" = 표시 없음.
//  ‘이용금액(원/$)’ 처럼 원과 외국 돈을 함께 적은 제목은 표시 없음이다. named = 제목이 ‘원화·KRW·₩’ 라고 말하는 열.
function importStatementColumnV229191(header = "") {
  const raw = String(header ?? ""), text = (/[^ -~가-힣]/.test(raw) ? raw.normalize("NFKC") : raw).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(), inside = bracketsV229191(text);
  const outside = text.replace(/\([^)]*\)|\[[^\]]*\]/g, " "), said = /[0-9a-z가-힣]/.test(outside) ? outside : text, key = said.replace(/[^0-9a-z가-힣]/g, "");
  const inOut = IN_OUT_V229191.test(key) || IN_OUT_WORD_V229191.test(said), paid = PAID_V229191.test(key) || PAID_WORD_V229191.test(said) || composedV229191(said);
  const aside = ASIDE_V229191.test(key) || ASIDE_WORD_V229191.test(said);
  const role = inOut || paid ? "" : aside ? (MIXED_V229191.test(key) && !/취소|환불/.test(key) ? "mixed" : "aside") : FEE_V229191.test(key) || FEE_V229191.test(said) ? "fee" : "";
  const named = /원화|krw|₩|(?<![a-z])won(?![a-z])/.test(text), won = named || inside.some((part) => /(?:^|[:/,·\s])원(?:$|[/,·\s])/.test(part));
  const foreign = /[$€£¥]/.test(text) || FOREIGN_CODE_V229191.test(text) || LIRA_V229191.test(raw) || FOREIGN_NAME_V229191.test(text) || inside.some((part) => /^(?:단위)?\s*:?\s*(?:엔|동)$/.test(part.trim()));
  const mark = won ? (foreign ? "" : "won") : foreign ? "foreign" : /현지/.test(text) ? "here" : /해외(?!(?:\s*(?:결제|이용|서비스|가맹점|브랜드|사용|카드|승인|환전|매입|거래))*\s*수수료)/.test(text) && !/국내/.test(text) ? "abroad" : ""; // ‘이용금액(국내/해외)’·‘이용금액(해외수수료 포함)’ 은 표시 없음
  const cancel = CANCEL_COLUMNS_V229191.find(([, pattern]) => pattern.test(key))?.[0] || "";
  // ‘승인/취소’ 는 둘 가운데 하나를 적는 칸이라 ‘1’·‘Y’ 가 승인일 수 있다 — 취소라는 말이 있을 때만 취소다.
  return { role, mark, inOut, valued: /평가/.test(key), named: named && !foreign, cancel: cancel === "cancel" && /[가-힣]\s*[-/|,·_]\s*취소/.test(said) ? "status" : cancel };
}

// 한 줄에서 운영판이 고른 금액 칸을 다시 본다. columns 의 열마다 { field, foreign, mapped, statement }, indexes = 운영판이 고른 칸 번호({ income, expense, amount } — 없으면 -1),
// currency = 통화 칸의 갈래("" 없음 · "won" · "foreign"), read = 금액 칸 읽기. null = 그대로 둔다.
// { field, index, ask } = field 의 값을 index 칸에서 읽는다(ask 가 있으면 확인할 줄 — 까닭). won 이면 원화 표시가 있는 칸이다. { reject: true } = 외국 돈만 있는 줄.
function importStatementMoneyV229191(columns = [], cells = [], indexes = {}, currency = "", read = () => ({})) {
  if (columns.some((column) => column.mapped && ["income", "expense", "amount"].includes(column.field))) return null;
  const infoAt = (index) => read(index >= 0 ? String(cells[index] ?? "").trim() : "");
  const income = infoAt(indexes.income), expense = infoAt(indexes.expense), amount = infoAt(indexes.amount);
  // 외화 통장의 입금 줄(‘통화 USD, 입금액 100, 원화금액 145000’)은 입금 칸을 그대로 두고 확인할 줄로 남긴다.
  if (income.amount > 0) { const { mark } = columns[indexes.income].statement || {}; return mark === "foreign" || currency === "foreign" && mark !== "won" ? { field: "income", index: indexes.income, ask: "abroad" } : null; }
  if (income.present && !income.valid) return null;
  const broken = (info) => info.present && !info.valid;
  if (broken(amount) && expense.amount > 0) return null; // 지출 칸이 먼저라 금액 칸을 바꿔 읽어도 그 줄의 돈이 되지 않는다 — 운영판처럼 읽지 못한 줄로 둔다
  const field = broken(expense) ? "expense" : broken(amount) ? "amount" : expense.amount > 0 || (expense.present && !amount.present) ? "expense" : "amount";
  const index = indexes[field], info = field === "expense" ? expense : amount;
  if (!(index >= 0)) return null;
  const { role, mark, inOut } = columns[index].statement || {};
  // 통장의 입금·출금 칸은 외국 돈이라고 적히지 않았으면 그 칸이 그 줄의 돈이다(‘출금액(해외)’ 옆의 ‘원화평가금액’ 으로 바꿔 읽지 않는다).
  if (inOut && mark !== "foreign" && currency !== "foreign") return null;
  const abroadMoney = mark !== "won" && (mark === "foreign" || currency === "foreign");
  const others = columns.map((column, at) => ({ at, column, ...column.statement })).filter(({ at, column }) => at !== index && !column.foreign && (column.field === "expense" || column.field === "amount")).map((item) => ({ ...item, info: infoAt(item.at) }));
  // 0 이 아닌 값이 하나로 정해지면 그 칸, 여럿이거나 읽지 못한 칸이 섞였으면 첫 칸과 확인.
  const pick = (list, ask = "") => {
    const live = list.filter((item) => item.info.amount > 0 && item.info.valid);
    if (!live.length) return null;
    const same = new Set(live.map((item) => `${item.info.negative ? "-" : ""}${item.info.amount}`)).size === 1;
    return { field, index: live[0].at, ask: !same || list.some((item) => broken(item.info)) ? "many" : live[0].valued ? "abroad" : ask, won: live[0].mark === "won" };
  };
  // 사용자가 다른 금액 열을 모두 제외 열로 바꿨으면 남은 하나를 고른 것이다 — 묻지 않는다.
  const chosen = !others.length && columns.some((column) => column.mapped && column.original_money), keep = (ask) => info.amount > 0 && !chosen ? { field, index, ask } : null;
  const usable = others.filter((item) => item.role === ""), won = usable.filter((item) => item.mark === "won"), plain = usable.filter((item) => item.mark === "");
  if (role === "mixed") return keep("aside") || pick([...won, ...plain].sort((a, b) => a.at - b.at), "many");
  if (role) {
    const instead = pick(currency === "foreign" ? won : [...won, ...plain].sort((a, b) => a.at - b.at));
    // 버리는 칸의 값이 새로 고른 값의 절반을 넘으면 할인·세금·수수료치고는 크다(‘Total plus Tax 11000, Amount 10000’·‘할인가 금액 9000’) — 새로 고른 값을 넣되 확인할 줄로 둔다.
    if (instead) { const now = infoAt(instead.index).amount; return !instead.ask && info.amount !== now && info.amount * 2 > now ? { ...instead, ask: "half" } : instead; }
    // 낸 돈의 칸이 없거나 읽지 못했으면(‘정산중’) 수수료로 대신하지 않고 확인할 줄로 둔다.
    const unread = usable.some((item) => broken(item.info));
    if (role === "aside" || unread) return !unread && pick(usable.filter((item) => item.mark === "abroad"), "abroad") || keep("aside");
  }
  // 줄에 든 다른 돈이 0 이면 고른 칸이 그 줄의 돈이다. 원화 표시가 없는 칸으로 바꿔 읽은 값은 확인할 줄로 둔다.
  if (abroadMoney) {
    const local = pick(won);
    if (local) return local;
    if (mark !== "foreign" || currency === "won") return currency === "foreign" ? keep("abroad") : null;
    const other = currency === "foreign" ? null : pick(plain, info.amount > 0 || broken(info) ? "abroad" : "");
    return other || (info.amount > 0 || broken(info) ? { reject: true } : null);
  }
  if (mark === "here" || mark === "abroad") {
    const other = pick(won) || pick(plain, info.amount > 0 || broken(info) ? "abroad" : "");
    const differs = other && !(infoAt(other.index).amount === info.amount && info.valid);
    if (other && currency === "won") return differs ? (info.amount > 0 ? keep("abroad") : other) : null;
    return other ? (differs ? other : null) : mark === "here" && currency !== "won" ? keep("abroad") : null;
  }
  // 고른 칸에 표시가 없는데 ‘원화금액’ 이라는 칸이 다른 값이면 고른 칸이 외국 돈일 수 있다(통화 칸이 없는 표).
  return !mark && !role && !currency && info.amount > 0 && usable.some((item) => item.named && item.info.valid && item.info.amount > 0 && item.info.amount !== info.amount) ? keep("abroad") : null;
}
const IMPORT_STATEMENT_ASK_V229191 = Object.freeze({
  aside: "할인·적립·세금처럼 낸 돈이 아닐 수 있는 금액 열입니다. 확인 후 저장하세요.",
  many: "낸 돈으로 볼 금액 열이 둘 이상이라 앞의 값을 넣었습니다. 확인 후 저장하세요.",
  half: "할인·세금·수수료 열의 금액이 커서 어느 열이 낸 돈인지 확인이 필요합니다. 확인 후 저장하세요.",
  changed: "할인·세금이나 외화로 보이는 열 대신 다른 금액 열을 읽었습니다. 확인 후 저장하세요.",
  abroad: "외화로 결제한 금액일 수 있어 원화 금액인지 확인이 필요합니다. 확인 후 저장하세요.",
});

// 취소된 결제인가. 확실한 취소 말일 때만이다 — ‘취소요청 거절’·‘취소가능’·‘Refund declined’ 처럼 다른 말이 붙은 값은 취소로 보지 않는다. 줄은 빼지 않고 확인할 줄로 둔다
// (원거래와 취소를 따로 적는 명세서도 있어 어느 쪽을 넣을지는 보고 정한다). 괄호 밖에 취소 말이 있으면 그것으로 정하고(‘취소완료(취소가능기간 지남)’), 없으면 괄호 안을 본다(‘승인(취소)’).
// 괄호 안이 거절·실패라고 말하면(‘취소(거절)’) 취소되지 않은 결제다.
const CANCELED_V229191 = /^(?:전체|전액|부분|일부|승인|결제|거래|이용|사용|구매|예약|당일|매입|매출|주문|카드|고객|자동|정상){0,3}(?:취소|환불|반품)(?:승인|처리|확정)?(?:완료|됨|함)?(?:전표|거래|매출|건)?$/;
const CANCELED_WORD_V229191 = /^(?:(?:fully|partially|partial|full|transaction|payment|order)\s*)?(?:cancell?ed|cancel|cancell?ation|refunded|refund|voided|void|reversed|chargeback)(?:\s*(?:completed?|processed|done))?$/;
const CANCEL_FAILED_V229191 = /거절|거부|실패|반려|철회|declin|denied|reject|fail|^\s*(?:처리\s*)?(?:불가|안\s*됨|못\s*함)\s*$/;
// 빈 날짜를 채운 값: ‘1900-01-01’·‘1970. 1. 1.’·‘1900년 1월 1일’·‘99991231’·‘19700101000000’(날짜와 시각)·‘01/01/1970’. 취소한 날이 아니다.
const EMPTY_DAY_V229191 = /^(?:0001|1900|1970|2999|9999)(?:\D{1,3}\d{1,2}\D{1,3}\d{1,2}|(?:0101|1231)(?:\d{4}|\d{6})?)(?!\d)|^\d{1,2}\D\d{1,2}\D(?:0001|1900|1970|2999|9999)(?!\d)/;
const CANCEL_YES_V229191 = /^(?:y|yes|v|예|네|여|유|o|○|●|true|1)$/;
function importCanceledCellV229191(kind = "", value = "") {
  const text = String(value ?? "").normalize("NFKC").replace(/_/g, " ").trim().toLowerCase();
  if (!text || !kind) return false;
  if (kind === "when") return /[1-9]/.test(text) && !EMPTY_DAY_V229191.test(text);
  if (kind === "cancel" && CANCEL_YES_V229191.test(text)) return true;
  if (bracketsV229191(text).some((part) => CANCEL_FAILED_V229191.test(part))) return false;
  const outside = text.replace(/\([^)]*\)|\[[^\]]*\]/g, " ").trim(), said = !outside || !/취소|환불|반품|cancel|refund|void|revers|chargeback/.test(outside) ? bracketsV229191(text) : [outside];
  return said.some((part) => CANCELED_V229191.test(part.replace(/\s+/g, "")) || CANCELED_WORD_V229191.test(part.trim()));
}
// @build:exports-start
export {
  IMPORT_STATEMENT_ASK_V229191, importCanceledCellV229191, importStatementColumnV229191,
  importStatementMoneyV229191,
};
// @build:exports-end
