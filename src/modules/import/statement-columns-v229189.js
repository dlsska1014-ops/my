// V22.9.189(V188:F-25): 카드 명세서의 열 가운데 낸 돈이 아닌 금액 열·외화 열·취소 칸을 가리는 판정(글만 본다 — DB·답 글 없음). 새 열 이름을 금액으로 더 읽지 않는다: 이미 금액으로
// 읽던 열을 덜 읽거나(할인금액·외화 금액), 읽지 않던 상태 칸을 ‘확인 후 저장’ 의 까닭으로만 쓴다.
//  ① ‘할인금액 1500, 청구금액 10500’ 이 1,500원으로 저장됐다 — ‘할인금액’ 에 별칭 ‘금액’ 이 들어 있고, 왼쪽의 값이 먼저였다.
//  ② ‘통화 USD, 승인금액 100, 원화금액 145000’ 이 100원으로 저장됐다 — 지출 별칭(승인금액)이 금액 별칭(원화금액)보다 먼저였다.
//  ③ ‘승인상태 승인취소’·‘취소여부 Y’ 인 줄이 보통 지출로 골라진 채 저장됐다 — 그 칸을 읽지 않았다.

// 외화 금액 열의 제목(파서의 세 곳이 함께 쓴다). 원화 금액 열의 제목에는 이 판부터 ‘₩’ 도 든다.
const IMPORT_FOREIGN_HEADER_V229159 = /외화|해외통화|USD|EUR|JPY|달러|엔화|유로/i;
const IMPORT_LOCAL_HEADER_V229189 = /원화|KRW|won|\(원\)|\[원\]|[₩￦]/i;

// 낸 돈이 아닌 금액 열 — 깎이거나 쌓인 돈·세금·취소한 돈·한도(key = 기호와 빈칸을 뗀 소문자 제목). ‘할인후금액’·‘할인된금액’·‘부가세포함금액’·‘최종금액(할인 반영)’ 은 낸 돈일 수 있어 예전처럼 읽는다.
// ‘승인/취소금액’·‘이용/취소금액’ 은 두 가지를 한 칸에 적는 열이라 예전처럼 읽는다(앞말이 붙은 취소는 보지 않는다). 수수료는 실제로 나간 돈이라 다른 금액이 있는 줄에서만 뺀다("fee").
const NOT_PAID_V229189 = /할인|적립|포인트|쿠폰|마일리지|캐시백|페이백|리워드|혜택|차감|감면|부가세|세액|세금|봉사료|^취소|부분취소|누적|한도|잔여|discount|point|reward|cashback|coupon|vat(?!e)|tax(?!i)/;
const PAID_AFTER_V229189 = /후|할인된|적용|반영|포함|제외|실결제|최종|after|incl|net/;
const importNotPaidHeaderV229189 = (key = "") => NOT_PAID_V229189.test(key) && !PAID_AFTER_V229189.test(key);

// 금액 열의 제목이 알리는 돈: "won"(원화 표시) · "symbol"(통화 기호·외국 돈 이름 ‘금액($)’·‘금액(CNY)’) · "here"(현지 금액) · "abroad"(해외 — 원화로 적힌 표도 있다) · "fee"(수수료) · ""(보통).
// ‘이용금액(원/$)’ 처럼 원과 외화를 함께 적은 제목은 보통 열이다(어느 돈인지는 통화 칸이 말한다). 표마다 한 번만 본다(importColumnMetadata).
function importMoneyMarkV229189(header = "") {
  const text = String(header ?? "");
  const plain = /수수료|fee/i.test(text) && !PAID_AFTER_V229189.test(text.toLowerCase()) ? "fee" : "";
  if (IMPORT_LOCAL_HEADER_V229189.test(text)) return plain || "won";
  if (/[$＄€£￡¥￥]|CNY|RMB|GBP|HKD|TWD|THB|SGD|AUD|CAD|CHF|위안|파운드|바트|프랑|\(엔\)/i.test(text)) return /원/.test(text) ? plain : "symbol";
  return /현지/.test(text) ? "here" : /해외/.test(text) ? "abroad" : plain;
}

// 한 줄에서 외화 금액이라 읽지 않을 금액 열. money = 그 줄에서 금액이 채워진 열의 [{ index, mark, zero }], foreignCurrency = 통화 칸이 외화인가.
// 원화 표시가 있는 금액이 채워진 줄: 통화 칸이 외화이거나 제목이 외국 돈을 말하면 원화 표시가 없는 금액 열을 뺀다. 원화 표시가 없어도 보통 금액이 채워져 있으면 외국 돈을 말하는 열을 뺀다.
// 해외 열은 원화로 적힌 표도 있어(‘국내이용금액 0, 해외이용금액 15000’) 보통 금액이 0 이 아닐 때만 뺀다. 수수료 열은 다른 금액이 0 이 아닌 줄에서 뺀다. only = 채워진 금액이 통화 기호 열뿐인 줄(12.5달러를 13원으로 저장하지 않게 외화 줄로 거절한다).
function importAbroadColumnsV229189(money = [], foreignCurrency = false) {
  const won = money.some((item) => item.mark === "won"), plain = won || money.some((item) => !item.mark), paid = money.some((item) => !item.mark && !item.zero);
  const paidFor = money.filter((item) => item.mark !== "fee"), other = paidFor.some((item) => !item.zero);
  const skip = (mark) => mark === "fee" ? other : (won && mark !== "won" && (foreignCurrency || !!mark)) || (plain && (mark === "symbol" || mark === "here")) || (paid && mark === "abroad");
  return { skipped: new Set(money.filter((item) => skip(item.mark)).map((item) => item.index)), only: paidFor.length > 0 && paidFor.every((item) => item.mark === "symbol") };
}

// 취소된 결제인가(줄은 빼지 않고 확인할 줄로 둔다 — 원거래와 취소를 따로 적는 명세서도 있어 어느 쪽을 넣을지는 보고 정한다).
// 열의 갈래는 표마다 한 번 정한다(importColumnMetadata): "status" = 상태 칸(취소라는 말이 있을 때) · "cancel" = 취소 여부 칸(‘Y’ 도) · "when" = 취소한 날·취소한 금액 칸(0 이 아닌 숫자가 있을 때) · "" = 그 밖.
// ‘승인/취소일자’ 는 승인한 날도 적는 칸이라 "when" 이 아니다.
const CANCEL_COLUMNS_V229189 = [
  ["status", /^(?:승인|거래|이용|결제|매입|매출|사용|처리|주문|진행)?(?:상태|결과)(?:승인취소)?$|^(?:transaction|order|payment)?status$/],
  ["cancel", /^(?:승인|거래|이용|결제|매입)?취소(?:여부|유무|구분|상태)?$|^(?:cancel(?:l?ed)?|refunded)$/],
  ["when", /^(?:부분)?취소(?:일|일자|일시|날짜|금액)$/],
];
const importCancelColumnV229189 = (key = "") => CANCEL_COLUMNS_V229189.find(([, pattern]) => pattern.test(key))?.[0] || "";
const CANCEL_WORD_V229189 = /취소|환불|반품|cancel|refund|\bvoid/i;
// ‘취소가능’·‘취소불가’·‘미취소’·‘취소안함’·‘취소거절’·‘반품신청가능’·‘취소기한 지남’·‘부분취소 0원’ 은 취소가 아니다.
const NOT_CANCEL_V229189 = /미\s*취소|(?:취소|환불|반품)\s*(?:신청\s*)?(?:가능|불가|거절|거부|실패|기한|되지|안|없|아님|전(?!표)|0\s*원)|refundable|\bnot?\b/i;
const CANCEL_YES_V229189 = /^(?:y|yes|예|네|여|o|○|●|true|1)$/i;
function importCanceledCellV229189(kind = "", value = "") {
  const text = String(value ?? "").normalize("NFKC").trim();
  if (!text || !kind) return false;
  if (kind === "when") return /[1-9]/.test(text);
  if (kind === "cancel" && CANCEL_YES_V229189.test(text)) return true;
  // 괄호 밖에 취소 말이 있으면 그것으로 정한다(‘취소완료(취소가능기간 지남)’ 은 취소다). 없으면 괄호 안까지 본다(‘승인(취소)’).
  const outside = text.replace(/\([^)]*\)|\[[^\]]*\]/g, " "), said = CANCEL_WORD_V229189.test(outside) ? outside : text;
  return CANCEL_WORD_V229189.test(said) && !NOT_CANCEL_V229189.test(said);
}
// @build:exports-start
export {
  IMPORT_FOREIGN_HEADER_V229159, IMPORT_LOCAL_HEADER_V229189, importAbroadColumnsV229189,
  importCancelColumnV229189, importCanceledCellV229189, importMoneyMarkV229189,
  importNotPaidHeaderV229189,
};
// @build:exports-end
