// V22.9.189(V188:F-25): 카드 명세서의 열 가운데 낸 돈이 아닌 금액 열·외화 열·취소 칸을 가리는 판정(글만 본다 — DB·답 글 없음). 새 열 이름을 금액으로 더 읽지 않는다: 이미 금액으로
// 읽던 열을 덜 읽거나(할인금액·외화 금액), 읽지 않던 상태 칸을 ‘확인 후 저장’ 의 까닭으로만 쓴다.
//  ① ‘할인금액 1500, 청구금액 10500’ 이 1,500원으로 저장됐다 — ‘할인금액’ 에 별칭 ‘금액’ 이 들어 있고, 왼쪽의 값이 먼저였다.
//  ② ‘통화 USD, 승인금액 100, 원화금액 145000’ 이 100원으로 저장됐다 — 지출 별칭(승인금액)이 금액 별칭(원화금액)보다 먼저였다.
//  ③ ‘승인상태 승인취소’·‘취소여부 Y’ 인 줄이 보통 지출로 골라진 채 저장됐다 — 그 칸을 읽지 않았다.

// 외화 금액 열의 제목(파서의 세 곳이 함께 쓴다). 원화 금액 열의 제목에는 이 판부터 ‘₩’ 도 든다.
const IMPORT_FOREIGN_HEADER_V229159 = /외화|해외통화|USD|EUR|JPY|달러|엔화|유로/i;
const IMPORT_LOCAL_HEADER_V229189 = /원화|KRW|won|\(원\)|\[원\]|[₩￦]/i;

// 깎이거나 쌓인 돈·세금의 금액 열(key = 기호와 빈칸을 뗀 제목). ‘할인후금액’·‘할인된금액’·‘부가세포함금액’ 은 낸 돈일 수 있어 예전처럼 읽는다.
const NOT_PAID_V229189 = /할인|적립|포인트|쿠폰|마일리지|캐시백|부가세|봉사료/;
const PAID_AFTER_V229189 = /후|할인된|적용|반영|포함|제외/;
const importNotPaidHeaderV229189 = (key = "") => NOT_PAID_V229189.test(key) && !PAID_AFTER_V229189.test(key);

// 한 줄에서 외화 금액이라 읽지 않을 금액 열. money = 금액으로 읽는 열의 [{ index, header, local, filled }], foreignCurrency = 통화 칸이 외화인가.
// 원화 표시가 있는 금액 칸이 채워진 줄: 통화 칸이 외화이거나 제목이 해외·현지면 원화 표시가 없는 금액 열을 뺀다. 원화 표시가 없어도 보통 금액 칸이 채워져 있으면 제목이 현지이거나 통화 기호(‘금액($)’)가 든 열을 뺀다.
// only = 채워진 금액이 통화 기호 열뿐인 줄(12.5달러를 13원으로 저장하지 않게 외화 줄로 거절한다).
const SYMBOL_HEADER_V229189 = /[$€£¥]/, ABROAD_HEADER_V229189 = /해외|현지/;
function importAbroadColumnsV229189(money = [], foreignCurrency = false) {
  const symbol = (item) => !item.local && SYMBOL_HEADER_V229189.test(String(item.header ?? "").normalize("NFKC")), abroad = (item) => !item.local && ABROAD_HEADER_V229189.test(String(item.header ?? ""));
  const filled = money.filter((item) => item.filled), won = filled.some((item) => item.local), plain = won || filled.some((item) => !symbol(item) && !abroad(item));
  const skipped = money.filter((item) => (won && !item.local && (foreignCurrency || abroad(item))) || (plain && (symbol(item) || (!item.local && /현지/.test(String(item.header ?? "")))))).map((item) => item.index);
  return { skipped: new Set(skipped), only: filled.length > 0 && filled.every(symbol) };
}

// 취소된 결제인가(줄은 빼지 않고 확인할 줄로 둔다 — 원거래와 취소를 따로 적는 명세서도 있어 어느 쪽을 넣을지는 보고 정한다). ‘취소가능’·‘취소불가’·‘미취소’·‘취소안함’ 은 취소가 아니다.
const STATUS_HEADER_V229189 = /^(?:승인|거래|이용|결제|매입|사용|처리|주문)?상태$|^(?:transaction)?status$/;
const CANCEL_HEADER_V229189 = /^(?:승인|거래|이용|결제|매입)?취소(?:여부|유무|구분|상태)?$|^cancel(?:l?ed)?$/;
const CANCEL_WORD_V229189 = /취소|환불|반품|cancel|refund|void/i;
const NOT_CANCEL_V229189 = /미\s*취소|(?:취소|환불|반품)\s*(?:가능|불가|안|없|아님|전(?!표))|\bnot?\b/i;
const CANCEL_YES_V229189 = /^(?:y|yes|예|네|o|○|●|true|1)$/i;
function importCanceledCellV229189(key = "", value = "") {
  const text = String(value ?? "").normalize("NFKC").trim(), cancel = CANCEL_HEADER_V229189.test(key);
  if (!text || (!cancel && !STATUS_HEADER_V229189.test(key))) return false;
  return (cancel && CANCEL_YES_V229189.test(text)) || (CANCEL_WORD_V229189.test(text) && !NOT_CANCEL_V229189.test(text));
}
// @build:exports-start
export {
  IMPORT_FOREIGN_HEADER_V229159, IMPORT_LOCAL_HEADER_V229189, importAbroadColumnsV229189,
  importCanceledCellV229189, importNotPaidHeaderV229189,
};
// @build:exports-end
