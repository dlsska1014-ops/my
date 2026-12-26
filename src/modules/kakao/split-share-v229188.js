// @build:imports-start
import { foldInputWidth } from "../client/shared-input-nlu.js";
import { numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end
// V22.9.188(작은 고침 설계서 2절): 사람 수와 나누라는 말을 함께 적은 기록(‘저녁 80000원 4명 정산’)의 답에 한 사람 몫 한 줄을 붙인다. 저장하는 값은 바꾸지 않는다 — 읽는 것은 답의 글에만 쓴다.
// 사람 수가 두 번 나오거나(‘어른 4명 아이 2명’) 이미 한 사람 몫을 적었거나(‘20000원씩’·‘각자 20000원’·‘내 몫’) 정산이 끝났다는 말(‘정산 완료’·‘정산 받음’)이면 붙이지 않는다.
const KAKAO_SPLIT_HEADS_V229188 = /(?<![\d.,:])(\d{1,3})\s?(?:명|인)(?:이서|이)?(?=정산|나누|나눠|더치|엔빵|$|[^가-힣])|(?<![가-힣])(두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s?명(?:이서|이)?(?=정산|나누|나눠|더치|엔빵|$|[^가-힣])|(?<![가-힣])(둘|셋|넷|다섯|여섯)이(?:서)?(?=$|[^가-힣])/g;
const KAKAO_SPLIT_WORDS_V229188 = { 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 둘: 2, 셋: 3, 넷: 4 };
const KAKAO_SPLIT_ASK_V229188 = /정산(?!\s?(?:금|비|서|표|내역|완료|끝|받|함|했|됨|된|됐))|나누(?:기|면|자|어|는|고)|나눌|나눠(?!\s?(?:먹|줌|줬|주려|주는|드림|드렸))|더치|엔빵|[nN]빵|뿜빠이|반띵|1\s?\/\s?[nN](?![A-Za-z])/;
const KAKAO_SPLIT_OWN_V229188 = /씩|인당|명당|사람당|각자|각각|(?:^|\s)각(?=\s|\d)|(?:^|[^\d가-힣])(?:한|1)\s?(?:사람|명|인(?!\s?분))|(?:내|제|나의)\s?(?:꺼|거|것|몫|부담)|빼고|제외/;
// 사람 수로 보이는 말을 모두 센다(조사가 붙은 ‘4명과’, ‘어른 3분’, 붙여 쓴 ‘아이둘’ 도) — 둘 이상이면 누가 나누는지 몰라 셈하지 않는다.
const KAKAO_SPLIT_ANY_V229188 = /(?<![\d.,:])\d{1,3}\s?(?:명|사람|인(?![가-힣])|인(?=이서|이|과|은|에))|(?<![가-힣])(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s?(?:명|사람|분(?=$|[^가-힣]|이|과|께))|(?<![\d.,:])[1-9]\s?분(?=$|[^가-힣]|이|과|께)|(?:하나(?!\s?(?:은행|카드|페이))|둘|셋|넷|다섯|여섯)(?=$|[^가-힣]|이|과|하고|은|도)/g;
// { people, each, exact } — each 는 원 단위 반올림(나누어떨어지지 않으면 exact 가 거짓), 아니면 null.
function kakaoSplitShareV229188(text = "", amount = 0) {
  const t = foldInputWidth(String(text || ""));
  const total = Number(amount || 0);
  if (!(total > 0) || !KAKAO_SPLIT_ASK_V229188.test(t) || KAKAO_SPLIT_OWN_V229188.test(t)) return null;
  const heads = [...t.matchAll(KAKAO_SPLIT_HEADS_V229188)];
  if (heads.length !== 1 || (t.match(KAKAO_SPLIT_ANY_V229188) || []).length > 1) return null;
  const people = Number(heads[0][1] || KAKAO_SPLIT_WORDS_V229188[heads[0][2] || heads[0][3]] || 0);
  if (!(people >= 2 && people <= 30) || total < people) return null;
  return { people, each: Math.round(total / people), exact: total % people === 0 };
}
function kakaoSplitShareLineV229188(text = "", amount = 0) {
  const share = kakaoSplitShareV229188(text, amount);
  return share ? `${share.people}명이 나누면 한 사람 ${share.exact ? "" : "약 "}${numberWithCommas(share.each)}원이에요.` : "";
}
// @build:exports-start
export { kakaoSplitShareLineV229188 };
// @build:exports-end
