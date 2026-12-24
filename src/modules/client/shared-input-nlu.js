// V22.9.79 (V44 A-07·A-10·A-16, V77 N-11·N-13): 웹 빠른 입력(홈 자산)과 카카오가 같은 함수로 같은 문장을 읽게 하는 공유 해석 함수.
//
// 예전에는 서버(nlu/*)와 홈 인라인 스크립트(my/mobile-home.js)·옛 화면(client/legacy-ui-runtime.js)이 결제수단·분류·메모 판정을
// 각각 들고 있어, 서버만 고친 결함(V22.9.76 A-10, V22.9.77 N-1)이 화면 미리 보기에는 그대로 남았다(N-11). 이 파일의 함수가 정본이고,
// 서버는 이 함수를 부르며 화면은 `.toString()` 으로 같은 본문을 받는다.
//
// 이 파일의 함수는 브라우저 자산에도 그대로 실리므로 다음을 지킨다(validate-client-serialization-v22932 가 지키는지 본다).
//   1) 밖의 이름은 이 파일의 다른 공유 함수와 shared-input-parsers.js 의 moneyTokenSpans 만 부른다. 상수는 함수 안에 둔다.
//   2) 뒤돌아보기(lookbehind) 정규식을 쓰지 않는다(옛 Safari 는 자산 전체를 못 읽는다). 앞 글자 조건은 앞 한 글자를 함께 잡아 돌려준다.
//   3) 정규식은 처음 부를 때 한 번만 만들어 함수 자신에 붙여 둔다(E-1: 문장 한 줄 해석의 new RegExp 횟수 상한).
// 함수 안의 설명은 브라우저 바이트가 되므로 이 머리말과 함수 위에 모아 둔다.

// V22.9.79 A-16: 전각 숫자(０-９)와 숫자 곁에 쓰는 전각 부호(， ． ： ／ － ＋ ％ （ ）)를 반각으로 바꾼다. 예전에는 전각으로 쓴
// 금액(“커피 ４５００”)을 읽지 못했다. 글자·한글은 건드리지 않는다.
// V22.9.93 Q-1: 거래 문장 입구에서 사람이 실제로 치는 날짜 꼴도 맞춘다(카카오와 웹 빠른 입력이 모두 이 입구를 지난다). 날짜 판정은 띄어 쓴
// ‘어제’만 읽는데 메모는 낱말 속 ‘어제’까지 지워, ‘어제는 커피 4500’·‘어제커피 4500’·‘어제저녁에 치킨 23000’이 날짜 말만 사라진 채
// 오늘로 저장됐다. 조사(은·는·도·에·엔·만)를 떼고 붙여 쓴 말을 띄운다. ‘25일에’·‘25일날’·‘10월 3일에’도 같다(‘10월 3일에 커피 4000’은
// 저장조차 안 됐다). ‘내일모레’는 모레다. 붙여 쓴 말을 띄우는 것은 오늘·어제·그제 무리뿐이다: 내일·금일·전날로 시작하는 낱말은 이름이
// 많고(내일배움카드·내일로·금일봉) 붙여 쓴 미래 기록은 드물다. 오늘의집·오늘회·오늘날·어제자처럼 뒤까지가 한 낱말인 말도 그대로 둔다
// (오늘회식은 띄운다).
// V22.9.93 Q-2: ‘12.000원’을 12원으로 저장했다. 점 뒤가 세 자리씩이면 자릿수 구분일 수 있다(‘1.5만’·‘10.31’·‘2026.10.31’은 그대로). 다만 환율·금리·
// 리터·버전(‘1.320 달러’·‘3.125’·‘45.123 리터’)도 같은 꼴이라, 금액이 분명할 때만 잇는다: ‘원’이 붙었거나, 끝이 .000 이거나(소수로 쓸 일이 없고
// 그대로 두면 12원이 된다), 끝이 00 이고 그 줄에 다른 금액이 없을 때다. 뒤에 단위(달러·리터·kg·%·포인트)가 오거나 점이 셋 이상이면 잇지 않는다.
// 이 판정은 줄 전체를 봐야 하므로 입구에서 한 번만 한다: 절(parseTransaction)과 메모(cleanInputMemo)는 memo=true 로 불러 점을 건드리지 않는다.
// V22.9.93 (독립 검토): 붙여 쓴 말을 띄우는 규칙은 뒤가 조사(어제보다·어제와·어제까지·어제부터)이거나 ‘어제오늘’이면 쓰지 않는다. ‘그제’는 ‘그제품·그제과점’이
// 있어 때를 뜻하는 말이 붙었을 때만 띄운다. ‘오늘회’는 그 낱말일 때만 막는다(오늘회식·어제회사는 띄운다). 달 없는 ‘N일’은 은·도·쯤을 받지 않고(‘3일은 입원’·
// ‘2일도 안 쓴’) ‘1일에 두 번’도 날짜가 아니다. ‘10/3에’·‘10.31에’는 에·엔만 받고, 점 꼴은 두 자리가 있어야 한다(‘4.5도’·‘1.5에’·‘1/2는’은 예전처럼 막는다).
// 날짜 꼴·자릿수를 맞추면 글자 위치가 바뀐다. 이 함수의 결과로 원문 위치를 되짚는 곳은 없다.
// V22.9.93 Q-40: 줄머리의 띄어 쓴 날짜(‘2026. 10. 31 커피 4000’·‘10. 31. 커피 4000’)를 붙인다. 네 건 2,026원이 되거나 ‘7.’ 을 목록 표식으로 떼어 날짜를 잃었다.
// 달력 범위(1~12월, 1~31일) 안일 때만 붙인다. ‘1. 3000원’·‘3. 5만원’ 은 뒤 숫자가 날짜 꼴이 아니라 목록 표식 그대로다.
// V22.9.93 Q-54: 목록 표식 뒤(‘- 26. 10. 31 커피 4000’·‘1) 25. 12. 25 커피 4000’)와 문장 가운데(‘커피 4000, 25. 12. 25 점심 9000’)의 띄어 쓴 날짜가 금액 세 건이 됐다. 표식은 그대로 두고 날짜를 붙이며,
// 연도까지 있는 세 칸 날짜는 줄 어디서든 붙인다. 연도 없는 띄어 쓴 날짜는 ‘7월 3일’ 로 접는다(‘7. 3. 만원 주유’ 가 7.3만 = 73,000원이 됐다). Q-55 ‘25년 12월 25일’ 의 두 자리 연도도 접는다(올해로 저장되고 메모에 ‘25년’ 이 남았다). 쉼표·슬래시 뒤의 띄어 쓴 날짜도 접는다(‘커피 4000, 12. 25 점심 9000’ 의 12·25 가 두 건이 됐다).
// V22.9.93 Q-65: ‘1. 12.500원 점심’·‘1. 1.5만원 커피’·‘1. 5 만원 커피’ 의 목록 표식을 달로, 금액 앞자리를 날로 읽어 ‘1월 12일 500원’·‘1월 1일 5만원’ 이 됐다. 날 뒤에 숫자가 이어지거나(점 금액·소수) 수량 단위가 오면 날짜가 아니다. 줄머리의 ‘4. 5 만원’ 은 예전처럼 목록 번호 뒤의 5만원으로 읽는다. 앞에 연도·표식·쉼표가 있거나 날 뒤에 점이 있으면(‘7. 3. 만원’) 날짜다.
// ‘2. 10. 31 커피 4000’ 은 세 칸 중 첫 칸이 연도가 아니면 표식이다(뒤 두 칸이 날짜). 연도와 겹치지 않게 표식은 1~19 만 받는다. 둘째 칸이 달이 못 되거나 셋째 칸 뒤에 금액 단위가 오면 앞 두 칸이 날짜다(‘10. 31. 3 만원’·‘1. 5. 3 만원’).
// V22.9.93 Q-67: 두 자리 연도(25.12.25)는 줄머리·표식 뒤·쉼표 뒤에서만 날짜다. 문장 가운데의 ‘버전 23.1.2’·‘쿠폰 22-1-5’·‘비료 20-10-10’ 이 2023년 기록이 됐다. 달 없는 ‘N일에’ 도 같다(‘구독 30일에 9900원’·‘제주도 2박 3일에 50만원’ 의 기간이 날짜가 됐다).
// V22.9.93 Q-86: ‘3일 전에’·‘이틀 전에’ 의 조사 때문에 날짜를 못 읽어 오늘이 되거나 3일이 됐다. ‘2박 3일’ 은 기간이고(7월 3일이 됐다) ‘1.5 리터’ 는 수량이다(1월 5일이 됐다). ‘오늘 말고 어제’ 는 뒤의 날이 맞다.
// V22.9.93 Q-102 (독립 검토 6회차): 은·는 을 뗀 날 말이 뒤의 날 말을 이겨 ‘어제는 못 샀고 오늘 커피 4000’ 이 어제가 됐다. Q-103: ‘3일에 걸쳐’·‘3일에 나눠서’·‘1일에 세 끼’ 는 기간이다.
// V22.9.93 Q-106·Q-114 (독립 검토 7·8회차): 조사를 떼고 붙은 말을 띄우자 운영이 오늘로 맞게 저장하던 말이 어제·내일이 됐다. 막는 말을 덧대도 다음 검토가 또 찾아서, 꼴이 정확할 때만 뗀다. 절 머리의 날 말 + 낱말 하나 + 금액 + 절 끝이거나(‘어제는 커피 4000’) 날 말만 있는 절이다(‘어제는’). 그 밖은 운영 그대로다(‘어제는 참았는데 치킨 2만원’·‘어제도 마셨는데 오늘 또 커피 4000’·‘커피 4000 어제도 마셨어’). 낱말 자리에 동사·활용형·횟수가 오면 뗀 말이 날이 아닐 수 있어 운영 그대로다(‘1/2에 샀어 3000’·‘어제는 쌌는데 5000’·‘어제는 무지출 5000’·‘3일에 한번 5000’). ‘1/2에’·‘2/3에’·‘3/4에’ 는 분수와 가릴 수 없어 떼지 않는다. Q-120: 환율·단가 뒤의 점 수는 자릿수로 읽지 않는다(‘환율 1.300’). ‘내일’·‘모레’ 는 어떤 조사도 떼지 않고 ‘만’ 은 떼지도 띄우지도 않는다(띄우면 ‘오늘만 특가 5000’ 의 ‘만’ 이 1만 원이 된다). 앞뒤는 일정한 길이만 봐서 긴 입력에서 처리 시간이 입력 길이의 제곱으로 늘지 않는다.
// Q-104: 여행 기간은 ‘N박 N+1일’ 과 세 밤 이상의 ‘3박 3일’·‘3박 5일’, ‘무박 3일’ 까지다(‘다낭 3박 5일 패키지’ 가 5일이 됐다). ‘호텔 1박 3일 결제’ 의 3일은 날짜다.
// V22.9.185 N19·N21: 뜻이 하나뿐인 날짜 말을 읽는 꼴로 맞춘다. ‘담주·차주 금요일’(다음주를 못 알아들어 **지난** 금요일로 저장됐다)·‘요번주 월요일’·‘20일자’·‘20일저녁’·‘그젯밤’(오늘로 저장됐다)과, 읽기는
// N39: ‘점심 11000요’·‘커피 4500이요’·‘택시 9000씀’ 처럼 ‘원’ 없이 끝말을 붙인 금액을 읽지 못해, 한 건이면 안내만 하고 여러 건이면 그 건을 말없이 빠뜨렸다(‘점심 12000, 커피 4500요’ 에서 커피가 사라졌다).
// 띄어 쓴 ‘택시 9000 씀’ 과 ‘11000원요’ 는 예전부터 읽는 꼴이라, 앞에 낱말이 있고 1,000 이상이며 0 으로 끝나는 수에만 ‘원’ 을 끼운다. 키·사이즈·연도·번호(‘170입니다’·‘2026임’·‘1234요’)와 범위(‘8000이나 9000쯤’)는
// 예전처럼 읽지 않는다. 바로 앞이 번호·재는 말이면(‘차량번호 1230입니다’·‘걸음 12340임’) 금액이 아니다(Codex 재검토 P1-07·08 — 주차비 옆의 차량번호가 1,230원 기록이 됐다). 이음말(이고·이랑·과)은 여기서 넓히지 않는다 — ‘정가 10000이고 할인가 7000원’ 이 두 건이 된다(카톡은 앞 금액이 메모에 남으면 나눈 문장으로 되묻는다, kakaoLostAmountV229185).
// V22.9.186 K2: 위에서 ‘원’ 을 끼운 수가 쓴 돈이 아닌 때가 있었다 — ‘노트북 2020쯤 산 건데 수리 50000’·‘집에 1000쯤 있어서 커피 4500’ 이 기록을 하나 더 만들고 ‘통장에 50000쯤 남음’ 이 지출이 됐다. 해로 보이는 수(2010~2090, 어림말이면 1910~1990 도),
// 방·키·허리의 네 자리 수, 평소·매달·통장·남은 돈 뒤의 수, 어림말(쯤·정도·가량) 바로 뒤에 쓴 말이 아닌 말(있어서·남음·하는데·깎아서 …)이나 짐작·남의 말(들 듯·나올까·든대·보는 중)·견주는 말(…보다 N쯤 더)이 오는 수에는 끼우지 않는다(앞 판까지의 읽기로 돌아간다). 뒤에 금액이 또 있으면 ‘산 건데’·‘하는 거’·‘받아서’ 도 그렇다.
// 쓴 말이 이어지면(‘마트 30000쯤 썼는데 택시 9000’·‘신발 60000쯤 주고 삼’) V22.9.185 처럼 읽는다.
// 맞지만 메모에 글자가 남던 ‘12/20(일)’(메모 ‘일 치킨’)·‘일요일날’(메모 ‘날 치킨’)이다. ‘12/20저녁’ 은 달력에 없는 날짜라고 답했다. ‘담주’·‘차주’ 는 요일이 이어질 때만, ‘요번’ 은 요일·날이 이어질 때만 바꾼다(‘요번주 장보기’·‘차주 연락처’ 는 그대로).
// N47(12-24 점검): 때가 붙은 날 말과 월·일 뒤의 ‘에’ 는 뒤에 낱말이 둘 이상이면 떼지 않아, ‘어젯밤에 라면 콜라 2000’·‘엊저녁에 삼겹살 소주 45000’ 은 말없이 오늘로 저장되고 ‘12월 20일에 라면 콜라 2000’ 은
// 날짜를 못 읽었다고 거절했다(V165:F-13). 붙여 쓴 ‘어제저녁에’ 는 뒤에 오늘 말이 없으면 띄어 쓴 ‘어제 저녁에’ 와 같게 읽는다. 이음말(…고·…서·는데)·다른 날 말·안/못·횟수·그날이 아닌 일(‘12월 20일에 산 옷 환불’·‘25일에 줄 선물’)이 없는 낱말 넷까지와 금액 하나로 끝나는 절이면 뗀다(manyItems). ‘어저께’ 는 어제, ‘간밤·지난밤’ 은 어젯밤이다.
function foldInputWidth(text = "", memo = false) {
  // 분해된 한글(NFD — 다른 앱에서 옮겨 온 글)은 먼저 모은다(‘커피 4500원’ 의 메모가 ‘커피 원’ 이 됐다). 띄어 쓴 ‘4500 KRW’ 는 원화다(메모에 KRW 가 남았다 — 붙여 쓴 ‘5000KRW’ 는 읽지 않는다, 이름일 수 있다).
  const wide = String(text || "").normalize("NFC").replace(/[０-９，．：／－＋％（）]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/(\d)\s+KRW(?![A-Za-z])/gi, "$1원").replace(/(^|\s)KRW\s+(\d[\d,]*)(?=\s|$)/gi, "$1$2원");
  const tail = "(이?요|이?에요|예요|입니다|임|씀|썼(?:어요?|음|다|습니다)|냄|냈(?:어요?|음|다|습니다)|나옴|나왔(?:어요?|음|다|습니다)|쯤|정도|가량)(?![가-힣A-Za-z0-9])";
  // 돈이 아닌 수(V22.9.186): 앞말(before)·수·끝말과 그 뒤의 말(next — 쉼표·줄 끝까지). more = 뒤에 금액이 또 있다.
  const notMoney = (before, number, word, next) => {
    const spent = /^[씀썼냄냈나]/.test(word), more = /\d{3}|[\d일이삼사오육칠팔구십]\s?[만천]/.test(next);
    if (!spent && !/^이?요$/.test(word) && /^20[1-9]0$/.test(number)) return true;
    if (!spent && /^\d{4}$/.test(number) && /(?:^|\s)(?:방|룸|호실|객실|키|허리|가슴|배터리)\s?$/.test(before)) return true;
    if (/(?:^|\s)(?:평소|보통|원래|매달|매월|한\s?달|재?작년|옛날|예전|통장|계좌|지갑|저금통|주머니|집|잔액|잔고|남은\s?(?:돈|금액|예산)|시급|단가)(?:에는|에|엔|은|는|이|가)?\s?$/.test(before) && !/^\s?(?:보[냄냈내]|드[림렸]|부[침쳤]|송금|이체)/.test(next)) return true;
    if (!/^[쯤정가]/.test(word)) return false;
    if (/^\s?(?:있|없|남[았아은음네겨]|모[았아은인음자]|벌[었어음]|(?:하|한)(?:는데|던데|더라|다던|다는)|쓰[는던]|싸[게서네던]|비[싸싼쌈]|깎|저렴|할인|세일|이상|이하|이내|미만|초과|들고|갖고|가지고|챙[겨김]|예상|예정|부족|필요|올[랐라]|내[렸림]|떨어)/.test(next)) return true;
    if (/^\s?(?:(?:들|팔릴)\s?(?:듯|것|거|까)|나올\s?(?:것|거|까)|[할줄될]까|나오(?:[나겠]|려나|는\s?듯)|하(?:려나|겠지|지\s?않|는\s?데)|든[다대]|드(?:는|나(?![가-힣]))|나온다|내[래라](?![멘면])|빌려\s?달|달라[고는서]|달래[서고]|보는\s?중|알아[보봤봄봐]|고르[는고던]|고민|생각(?![나보외])|[가-힣]{0,3}[으하주내사오가쓰들벌팔]면\s?(?:좋|될|되|됨|돼|된))/.test(next)) return true;
    if (/보다\s?$/.test(before) && /^\s?(?:더|덜|많|적|비[싸쌌]|싸|쌌)/.test(next)) return true;
    return more && (/^\s?(?:(?:돈\s|다\s)?주고\s)?(?:산|탄|온|된|번|싼|할\s?때|[하되][는던]|짜리|넘|나올|걸[어었]|걷|뛰|달[려렸리])/.test(next)
      || (/^\s?(?:받[았아은고음는]|주[셔신셨]|빌[렸려린림]|얻)/.test(next) && !/(?:용돈|월급|급여|주급|일당|알바비|수당|보너스|상여금?|세뱃돈)(?:을|를|이|가)?\s?$/.test(before))
      || (/^\s?했[는었지]/.test(next) && /\s(?:지금|이제|요즘|올해|현재|오늘은)/.test(next)) || (/^\s?(?:탔|타[고서])/.test(next) && /(?:^|\s)(?:차|자동차|오토바이|바이크|자전거|타이어)(?:는|은)?\s?$/.test(before))
      || (/^\s?(?:(?:돈\s|다\s)?주고\s)?샀/.test(next) && /수리|수선|고장|고침|고쳐|세탁|드라이|굽|액정|교체|부품|오일|점검/.test(next)));
  };
  const worded = !/\d(?:이?[요에예]|입|임|씀|썼|냄|냈|나|쯤|정|가)/.test(wide) ? wide : wide
    .replace(foldInputWidth.tail || (foldInputWidth.tail = new RegExp("([가-힣A-Za-z)]\\s?)([1-9]\\d{0,2}(?:,\\d{3})*,\\d{2}0|[1-9]\\d{2,5}0)(?=" + tail + ")", "g")), (all, lead, number, word, at, whole) => {
      const before = whole.slice(Math.max(0, at - 12), at) + lead, from = at + all.length + word.length;
      return /\d\s?[만천]?\s?원?\s?(?:이나|에서|부터|또는|~)\s?$|(?:번호|비번|코드|자리|번지|[학사군]번|차번|송장|버전|모델|걸음|걸음수|만보기|조회수?|점수|몸무게|체중|칼로리|열량|용량|연비|기온|온도|습도|높이|길이|너비|둘레|사이즈|치수|면적|평수|속도|혈압|혈당|배기량|마력|환율|시세|주가|무게|거리|수량|인원|팔로워|구독자|회원|포인트|마일리지|연도|연식)(?:은|는|이|가|도|만)?\s?$/.test(before)
        || notMoney(before, number, word, whole.slice(from, from + 60).split(/[\n;]|,(?!\d{3})/)[0]) ? all : lead + number + "원";
    });
  const folded = !/\)|일자|\d일?[아점저새밤오]|요일\s?날|[담차]\s?주|요번|그젯밤|어저께|간밤|지난\s?밤|[제께늘][아점저새밤오]/.test(worded) ? worded : worded
    .replace(/((?:\d{1,2}[./-]\d{1,2}|\d{1,2}\s?일)\.?)\s?\(\s?[월화수목금토일](?:요일)?\s?\)/g, "$1 ")
    .replace(/(^|[^\d가-힣])((?:\d{1,2}\s?월\s?|\d{1,2}[./-])?\d{1,2}\s?일)자(?:로)?(?=\s|$)/g, "$1$2")
    .replace(/(^|[^\d가-힣])((?:\d{1,2}\s?월\s?)?\d{1,2}일|\d{1,2}\/\d{1,2})(?=(?:아침|점심|저녁|새벽|오전|오후|밤)(?:\s|$))/g, "$1$2 ")
    .replace(/([월화수목금토일]요일)\s?날(?:에는|에|엔)?(?=\s|$)/g, "$1")
    .replace(/(^|[^가-힣])(?:담\s?주|차주)(?=\s?[월화수목금토일]요일)/g, "$1다음주")
    .replace(/(^|[^가-힣])요번(?=\s?주\s?[월화수목금토일]요일|\s?달\s?\d{1,2}\s?일)/g, "$1이번")
    .replace(/(^|\s)그젯밤(?=(?:에는|에|엔)?(?:\s|$))/g, "$1그제 밤")
    .replace(/(^|[^가-힣])어저께/g, "$1어제")
    .replace(/(^|\s)(?:간밤|지난\s?밤)(?=(?:에는|에|엔)?(?:\s|$))/g, "$1어젯밤")
    .replace(/(^|[^가-힣])(엊?그제|그끄제|그저께|어제|오늘)(?=(?:아침|점심|저녁|새벽|밤|오전|오후)(?:에는?|엔|은)(?:\s|$))(?![^\n]{0,80}(?:오늘|금일|지금|방금))/g, "$1$2 ");
  if (!/[일늘제께녁밤날레]|[전후][에엔]|\d[./-]\d|\d\.\s+\d/.test(folded)) return folded;
  const rules = foldInputWidth.rules || (foldInputWidth.rules = (() => {
    const parts = "(?:아침|점심|저녁|밤|새벽|오전|오후)";
    const days = "그끄저께|그끄제|엊그저께|엊그제|그저께|어젯밤|엊저녁|어제|오늘";
    const particle = "(에는|에도|엔|에|은|는|도)(?=\\s|$)";
    const otherDay = "(?:" + days + "|그제|전날|금일|지금|방금|내일|모레|[월화수목금토일]요일)(?:\\s|$)", count = "(?:한|두|세|네)(?:번|잔|끼|개|병|명|장|판|캔|회|차|알|권|통|벌|대)씩?";
    return {
      manyItems: new RegExp("^\\s*(?:(?!" + otherDay + "|[가-힣]*(?:[았었했샀냈줬썼갔왔봤탔셨쌌잤였렸겼찼났][가-힣]{0,2}|는데|은데|인데|니까|지만|[고며]|다가|느라|면서|으면|[아어해라워와져여러가나려]서)\\s|(?:무지출|공짜|무료|쉼|굶음|휴무|쉬는날|하나|안|못|또|대신|말고|환불|반품|취소|빌린|빌려[준간]|줄|살|갈|쓸|낼|탈|볼|먹을|받을|보낼|(?:안|못)[가-힣]*[음함심서]|" + count + ")\\s)(?:[가-힣A-Za-z]+|\\d{1,2}(?:잔|개|병|캔|명|마리|인분|판|그릇|장|권|봉지?|팩|줄|통|박스|세트|근|벌|켤레))\\s+){1,4}(?:\\d[\\d,]*[\\d십백천만억]*|[일이삼사오육칠팔구십백천만억]+)\\s*원?(?:\\s*(?:썼(?:어요?|음)|씀|결제(?:함|했어요?)?|냄|냈어요?))?(?:\\s+(?:현금|계좌이체|[가-힣A-Za-z]{0,6}(?:카드|페이)))?\\s*$"),
      thousandDots: /(^|[^\d.,]|[^\d.,],)([1-9]\d{0,2}(?:\.\d{3}){1,2})(?=(\s*[원₩￦])|[!?~.,;:)\]]*(?:\s|$)|[,;][가-힣A-Za-z])(?!\s*(?:달러|불|유로|엔|위안|리터|키로|퍼센트|프로|포인트|kg|km|ml|l|g|m|%)(?![가-힣a-z]))/gi,
      spacedDate: /(^|\n|[,;/]\s)([ \t]*(?:[-•*]\s+|\d{1,2}\)\s+|1?\d\.\s+)?)(20\d{2}\.\s*|2\d\.\s+)?(\d{1,2})\.\s+(\d{1,2})(?:\.(?!\d|\s+\d{1,2}(?:\s|$|\.\s))\s*|(?=\s)(?!\s+(?:인분|개|잔|병|캔|장|권|벌|대|명|마리|켤레|박스|상자|세트|봉지|번|킬로|키로|리터|그램|시간|그릇|판|팩|줄|포기|통|송이|근|컵|회|층|호|호선|차|인|부|달|주|살|세|kg|g|ml|l)(?:\s|$)))/g,
      moneyAfterDay: /^\s+(?:[억만천백십]+(?:\s|$|원)|원(?![가-힣]))/,
      spacedFullDate: /(^|[\s,;])(20\d{2}|2\d)\.\s+(\d{1,2})\.\s+(\d{1,2})\.?(?=\s|$)/g,
      shortYear: /(^|\n|[,;]\s*)([ \t]*(?:[-•*]\s+|\d{1,2}\)\s+|1?\d\.\s+)?)(2\d)([.\/-])(\d{1,2})\4(\d{1,2})(?=\s|$|[.,!?])/g,
      shortYearWord: /(^|[\s,;])(2\d)년\s*(?=\d{1,2}월\s*\d{1,2}일)/g,
      dottedNumber: /\d{1,3}(?:\.\d{3})+/g,
      rateWord: /(?:환율|리터당|단가|시세|주가|유가)\s*$/,
      otherAmount: /\d{3,}(?![\d./-]|[가-힣])|\d\s*[천만억원]|[십백천만억]\s*원/,
      dayParticle: new RegExp("(^|\\s)(" + days + "|그제|전날|금일)(\\s*" + parts + ")?" + particle, "g"),
      clauseEnd: /\n|;|,(?!\d)/,
      dayItem: new RegExp("^\\s*(?!(?:" + days + "|그제|전날|금일|지금|방금|내일|모레|[월화수목금토일]요일)(?:\\s|$)|[가-힣]*(?:[았었했샀냈줬썼갔왔봤탔셨쌌잤였렸겼찼났][가-힣]?|는데|은데|인데|니까|아서|어서|해서|라서|지만)\\s|(?:무지출|공짜|무료|쉼|굶음|휴무|쉬는날|하나|(?:안|못)[가-힣]*[음함심서]|(?:한|두|세|네)(?:번|잔|끼|개|병|명|장|판|캔|회|차|알|권|통|벌|대)씩?)\\s)[가-힣A-Za-z]+\\s+(?:\\d[\\d,]*[\\d십백천만억]*|[일이삼사오육칠팔구십백천만억]+)\\s*원?\\s*$"),
      dayGlued: new RegExp("(^|\\s)(" + days + "|그제(?=" + parts + "))(" + parts + ")?(?!의|날(?!짜|씨)|서야|오늘|내일|에(?:\\s|$)|보다|보단|처럼|만큼|까지|까진|부터|부턴|같이|같은|(?:자|자로|회|야|가|이|를|을|로|(?:만|와|과|랑|이랑|하고)[은는도]?)(?:\\s|$))(?=[가-힣A-Za-z0-9])", "g"),
      dateParticle: /(^|\s)(\d{1,2}월\s*\d{1,2}일)(날에|날|에는|에도|엔|에|은|는|도|쯤)(?=\s|$)/g,
      loneDateParticle: /(^|\n|[,;]\s*)(\d{1,2}일|(?!(?:1\/[2-9]|2\/3|3\/4)(?:날|에|엔))\d{1,2}\/\d{1,2}|\d{2}\.\d{1,2}|\d\.\d{2})(날에|날|에는|에도|엔|에)(?=\s|$)/g,
      agoParticle: /(^|\s)((?:(?:\d{1,2}|한|두|세|네|일|이|삼|사)\s*(?:일|주일|주|달|개월)|하루|이틀|사흘|나흘|닷새|엿새|이레|열흘|보름)\s*[전후])(에는|에도|엔|에)(?=\s|$)/g,
      stayDays: /(\d{1,2}|무)박\s+(\d{1,2})일(?=\s|$)(?!\s*[전후](?:\s|$))/g,
      decimalUnit: /(\d\.\d{1,2})\s+(리터|인치|인분|킬로|키로|그램|미터|센티|근|kg|ml|l|g)(?=\s|$)/gi,
      dayInstead: new RegExp("(^|\\s)(?:" + days + "|그제)\\s+말고\\s+(?=(?:" + days + "|그제)(?:\\s|$))", "g"),
    };
  })());
  const joinDots = (all, lead, number, won, at, whole) => {
    if (!won && !number.endsWith("000")) {
      const from = at + lead.length, to = whole.indexOf("\n", from);
      const line = whole.slice(whole.lastIndexOf("\n", from) + 1, to < 0 ? whole.length : to);
      if (!number.endsWith("00") || rules.otherAmount.test(line.replace(rules.dottedNumber, " "))) return all;
    }
    if (rules.rateWord.test(whole.slice(Math.max(0, at + lead.length - 6), at + lead.length))) return all;
    return lead + number.split(".").join("");
  };
  const apart = (lead) => (lead === "," || lead === ";" ? lead + " " : lead);
  const itemTail = (all, at, whole) => {
    const tail = whole.slice(at + all.length, at + all.length + 40).split(rules.clauseEnd)[0];
    return !/\S/.test(tail) || rules.dayItem.test(tail);
  };
  const plainDay = (all, lead, at, whole, many) => {
    const from = at + lead.length;
    return !/\S/.test(whole.slice(Math.max(0, from - 24), from).split(rules.clauseEnd).pop()) && (itemTail(all, at, whole) || (!!many && rules.manyItems.test(whole.slice(at + all.length, at + all.length + 60).split(rules.clauseEnd)[0])));
  };
  const plainDate = (all, lead, date, josa, at, whole) => (plainDay(all, lead, at, whole, /[월\/]/.test(date) && /^(?:날에|에는?|엔)$/.test(josa)) ? lead + date : all);
  const joinDate = (all, lead, mark, year, month, day, at, whole) => {
    const moneyAfter = rules.moneyAfterDay.test(whole.slice(at + all.length));
    const first = year ? 0 : (/^[ \t]*(\d{1,2})\.\s+$/.exec(mark) || [])[1];
    if (Number(first) >= 1 && Number(first) <= 12 && Number(month) >= 1 && Number(month) <= 31 && (moneyAfter || Number(month) > 12)) return lead + first + "월 " + month + "일 " + day + " ";
    if (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > 31) return all;
    if (!year && !mark && !/[,;/]/.test(lead) && !/\.\s*$/.test(all) && moneyAfter) return all;
    if (!year && !/\.\s*$/.test(all) && !moneyAfter && !itemTail(all, at, whole)) return all;
    const head = year ? year.replace(/\s/g, "") : "";
    return lead + mark + (head ? (head.length === 3 ? "20" : "") + head + month + "." + day : month + "월 " + day + "일") + " ";
  };
  const fullYear = (all, lead, mark, year, sep, month, day) => (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > 31 ? all : apart(lead) + mark + "20" + year + "." + month + "." + day);
  return (memo ? folded : folded.replace(rules.spacedDate, joinDate).replace(rules.spacedFullDate, (all, lead, year, month, day) => fullYear(all, lead, "", year.slice(-2), "", month, day)).replace(rules.shortYearWord, (all, lead, year) => apart(lead) + "20" + year + "년 ").replace(rules.shortYear, fullYear).replace(rules.thousandDots, joinDots))
    .replace(rules.dayInstead, "$1")
    .replace(rules.dayParticle, (all, lead, day, part, josa, at, whole) => (plainDay(all, lead, at, whole, (part || /밤$|저녁$/.test(day)) && /^(?:에는?|엔)$/.test(josa)) ? lead + day + (part || "") : all))
    .replace(rules.dayGlued, (all, lead, day, part, at, whole) => (plainDay(all, lead, at, whole) ? lead + day + (part || "") + " " : all))
    .replace(rules.dateParticle, plainDate)
    .replace(rules.loneDateParticle, plainDate)
    .replace(rules.agoParticle, plainDate)
    .replace(rules.stayDays, (all, nights, days) => {
      const stay = nights === "무" ? 0 : Number(nights), more = Number(days) - stay;
      return more === 1 || (stay >= 3 && (more === 0 || more === 2)) || (!stay && more >= 1 && more <= 3) ? `${nights}박${days}일` : all;
    })
    .replace(rules.decimalUnit, "$1$2");
}

// V22.9.76 감사 A-07: 수 단위 뒤의 띄어쓰기("만 오천원", "삼만 오천원", "만 2천원", "사천 오백원")는 한 금액이다. 띄운 채 두면
// 앞뒤가 두 금액으로 읽혀 두 건(10,000원 + 기타지출 5,000원)으로 저장되거나 뒤의 금액이 사라졌다. 앞이 만·억·천·백으로
// 끝나고, 뒤가 그보다 작은 단위(천·백·십)의 수이며 ‘원’이 붙거나 문장이 끝날 때만 붙인다. 앞이 숫자 단위("3만 5천원")면
// 예전부터 한 금액으로 읽으므로 건드리지 않는다.
// V22.9.79 A-07(웹): 이 규칙은 서버 normalizeText 안에만 있어 웹 빠른 입력 미리 보기는 아직 두 금액("만" 10,000원 + "오천원")으로
// 읽었다. 서버와 화면이 이 한 함수를 함께 쓴다. 뒤가 숫자("만 2천원")면 앞도 숫자 단위("1만")로 바꿔야 한 금액("1만2천원")으로
// 읽히며, 앞의 수(koreanHeadValue)는 예전 서버 parseKoreanAmount 와 같은 방식으로 읽는다(“사십십만” 같은 엉터리 앞말도 예전과 같은 값).
// V22.9.80 T-17: 뒤가 ‘만’으로 끝나는 꼴(“삼억 오천만원” = 3억5천만, “삼천 오백만원” = 3천5백만, “삼억 5000만원”)과 ‘원’ 없이 결제수단이
// 뒤따르는 꼴(“택시 만 오천 현금”)도 한 금액이다. 예전에는 뒤를 천·백·십까지만 보고 ‘원’이나 문장 끝만 기다려 두 금액(3억 + 5천만원,
// 1만 + 5천)으로 나뉘어 두 건으로 저장됐다. 뒤가 ‘만’으로 끝나면 앞이 억이거나 앞의 끝 단위(천·백)가 뒤의 첫 단위보다 클 때만 붙인다
// (“만 오천만원”·“천 오천만원”은 예전처럼 둘). 뒤따르는 결제수단은 결제수단 판정(inputPaymentPatterns)이 그 자리에서 읽는 말만 본다
// (‘현금영수증’·‘카드 지갑’·‘토스트’ 앞에서는 붙이지 않는다). 정규식은 처음 부를 때 한 번만 만든다.
// V22.9.81 U-9: 앞이 십·백·천만 가진 수(“오십”·“삼백”·“천오백”, 단위 한 글자 “백”(가방)·“천”(옷감)은 빼고 “십”은 넣는다)이고 뒤가
// ‘만·억’으로 끝나며 그 머리가 앞의 가장 작은 단위보다 작으면 한 금액이다(“오십 오만원” = 55만, “삼백 오만원” = 305만, “오십 5만원” = 55만).
// 예전에는 앞이 만·억·천·백으로 끝날 때만 보아 “월세 오십 오만원”이 두 건(50원 + 50,000원)으로 저장됐다. 머리가 앞의 단위보다 크거나
// 같으면(“오십 오십만원”) 잇지 않고, 뒤가 ‘만·억’으로 끝나지 않으면(“커피 오십 오천”) 예전 그대로다. 이 묶음을 먼저 이어야
// “삼억 오십 오만원”이 아래 규칙으로 한 금액(3억55만)이 된다. 뒤따르는 말 조건(‘원’·문장 끝·결제수단)은 아래 규칙과 같다.
// V22.9.81 (g): 세 낱말 사슬(“오십 오만 오천원” = 55만5천, “십 오만 삼천원” = 15만3천)도 한 금액이다. 뒤의 만·억 아래 수(‘오천’·‘5천’·‘오천오백’)는
// 아래 규칙이 앞 낱말에 늘 잇는 꼴이라, 그 낱말이 뒤따르고 그 뒤가 ‘원’·문장 끝·결제수단이면 이 묶음도 잇는다. 예전에는 뒤따르는 말 조건에
// 걸려 50원 + 55,000원 두 건이었다. 뒤 낱말이 ‘만’으로 끝나면(“오십 오만 오천만원”) 예전 그대로다.
// V22.9.93 Q-81: 끝맺음도 ‘원’ 처럼 금액의 끝이다(‘택시 삼만 오천쯤’ 이 두 건으로 갈렸다).
function joinSpacedKoreanAmount(text = "") {
  if (!joinSpacedKoreanAmount.pattern) {
    const end = "(?:\\s*원|\\s*$|\\s*(?:이요|요|이에요|예요|입니다|임|정도|쯤|가량|에)\\s*$|\\s+(?:" + inputPaymentPatterns().methods.filter((method) => !inputPaymentPatterns().named.includes(method)).map((method) => method[0].source).join("|") + "|" + inputPaymentPatterns().nameWords + "))";
    const after = "(?=" + end + ")";
    const chain = "(?=" + end + "|\\s+(?:[일이삼사오육칠팔구]|\\d{1,3})?[천백십][일이삼사오육칠팔구십백]*" + end + ")";
    joinSpacedKoreanAmount.smallHead = new RegExp("(^|\\s)(십|[일이삼사오육칠팔구십백천]+[십백천])\\s+([일이삼사오육칠팔구십백천]+|\\d{1,4})([만억])" + chain, "gi");
    joinSpacedKoreanAmount.pattern = new RegExp("(^|\\s)([일이삼사오육칠팔구십백천]*[만억천백])\\s+((?:[일이삼사오육칠팔구]|\\d{1,3}|\\d{4}(?=만))?([천백십만])[일이삼사오육칠팔구십백]*만?)" + after, "gi");
  }
  const digit = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
  const simple = (part) => { let out = 0; for (const ch of part) if (digit[ch] !== undefined) out = out * 10 + digit[ch]; return out; };
  const below = (part) => {
    let total = 0, rest = part;
    for (const [name, value] of [["천", 1000], ["백", 100], ["십", 10]]) {
      const at = rest.indexOf(name);
      if (at >= 0) { total += (rest.slice(0, at) ? simple(rest.slice(0, at)) || 1 : 1) * value; rest = rest.slice(at + 1); }
    }
    return rest ? total + simple(rest) : total;
  };
  const joined = String(text || "").replace(joinSpacedKoreanAmount.smallHead,
    (all, lead, head, next, big) => {
      const nextValue = /^\d/.test(next) ? Number(next) : below(next);
      if (!(nextValue > 0 && nextValue < { 십: 10, 백: 100, 천: 1000 }[head.slice(-1)])) return all;
      return /^\d/.test(next) ? `${lead}${below(head) + nextValue}${big}` : `${lead}${head}${next}${big}`;
    });
  return joined.replace(joinSpacedKoreanAmount.pattern,
    (all, lead, head, tail, unit) => {
      const unitValue = { 억: 100000000, 만: 10000, 천: 1000, 백: 100 }[head.slice(-1)];
      const tailValue = { 만: 10000, 천: 1000, 백: 100, 십: 10 }[unit];
      const joinable = unit === "만" ? unitValue === 100000000 && tail.indexOf("만") === tail.length - 1
        : /만$/.test(tail) ? unitValue === 100000000 || (unitValue < 10000 && unitValue > tailValue)
        : unitValue > tailValue;
      if (!joinable) return all;
      if (!/^\d/.test(tail)) return `${lead}${head}${tail}`;
      let headValue = 0, rest = head;
      const eok = rest.split("억");
      if (eok.length > 1) { headValue += (eok[0] ? below(eok[0]) : 1) * 100000000; rest = eok.slice(1).join("억"); }
      const man = rest.split("만");
      if (man.length > 1) { headValue += (man[0] ? below(man[0]) : 1) * 10000; rest = man.slice(1).join("만"); }
      const coefficient = (headValue + below(rest)) / unitValue;
      return Number.isInteger(coefficient) && coefficient > 0 ? `${lead}${coefficient}${head.slice(-1)}${tail}` : all;
    });
}

// 거래 문장을 해석하기 전에 한 번 다듬는 정본(서버 normalizeText 의 본문). 전각 변환(foldInputWidth)은 포함하지 않는다 —
// normalizeText 는 이름·로그인 값 등 거래 문장이 아닌 곳에서도 쓰이므로 거래 문장 입구(parseTransaction·빠른 입력)에서 따로 부른다.
// V22.9.77 감사 A-15: ‘원정’(금 오만원정)은 금액 바로 뒤에서만 ‘원’이다. 예전에는 낱말 속까지 바꿔 "원정 경기"가 "원 경기"가 됐다.
// 금액 뒤에 말이 붙어 있으면("만원정도"·"만원정산") ‘원’ 뒤를 띄어 그 말의 ‘정’을 살린다(예전: "만원도"·"만원산").
// V22.9.34 감사 D1·N2: 시각(19:40)·괄호 속 카드 끝자리((1234))·가린 카드번호·카드 문자의 누적·잔액·한도
// 금액은 기호를 지우기 전에 뺀다. 지우고 나면 "19 40", " 1234 " 가 되어 금액으로 읽혔다.
// V22.9.95 보이지 않는 글자: 맨 앞에서 폭 0 글자(U+200B~U+200D·U+2060·U+FEFF)를 지우고 전각 라틴·숫자·부호(U+FF01~U+FF5E)와 전각 빈칸(U+3000)만
// 반각으로 접는다. 복사해 붙인 ‘커피 4500’(4 와 5 사이에 폭 0 글자)이 아무것도 저장되지 않거나 메모에 보이지 않는 글자가 남았고, ‘ＫＴＸ’ 는 분류 낱말 ktx 로 읽지 못했다.
// NFKC 전체는 쓰지 않는다(한글·다른 기호는 그대로). 전각 ＠ 도 @ 가 되므로 맨 앞 ‘＠이름’ 은 ‘@이름’ 처럼 지워진다(멘션 규칙 자체는 그대로다).
function normalizeInputText(text) {
  function normalizeTextSymbols(value) {
    const chunks = [];
    for (let i = 0; i < value.length; i += 16384) {
      let part = value.slice(i, i + 16384).replace(/[~!@#$^&*_=\`|\\{}\[\]:;"'<>?()]+/g, " ").replace(/\s+/g, " ");
      if (chunks.length && chunks[chunks.length - 1].endsWith(" ") && part.startsWith(" ")) part = part.slice(1);
      if (part) chunks.push(part);
    }
    return chunks.join("").trim();
  }
  const prepared = String(text || "")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\u3000/g, " ")
    .replace(/^@[\w가-힣_-]+\s*/, "")
    .replace(/^\/+/, "")
    .replace(/[，]/g, ",")
    .replace(/[₩￦]/g, "원")
    .replace(/([\d일이삼사오육칠팔구십백천만억])(\s*)원정(?![가-힣])/g, "$1$2원")
    .replace(/([\d일이삼사오육칠팔구십백천만억])(\s*)원정(?=[가-힣])/g, "$1$2원 정")
    .replace(/만 원/g, "만원")
    .replace(/천 원/g, "천원")
    .replace(/처넌/g, "천원")
    .replace(/처눤/g, "천원")
    .replace(/백 원/g, "백원")
    .replace(/십 원/g, "십원");
  return normalizeTextSymbols(joinSpacedKoreanAmount(prepared)
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
    .replace(/\(\s*\d{2,4}\s*\)/g, " ")
    .replace(/\d{2,4}(?:[-\s]?[*＊xX]{2,})+(?:[-\s]?\d{2,4})?/g, " ")
    .replace(/[*＊xX]{2,}[-\s]?\d{2,4}/g, " ")
    .replace(/(?:누적|잔액|잔고|남은\s*한도|한도)\s*:?\s*[\d,]+\s*원?/g, " ")
  );
}

// V22.9.95 R-20: 외화 금액이 하나라도 있는지 본다. 숫자 바로 앞·뒤(빈칸 0~1칸)에 통화 기호 $·€·£·¥·US$(전각 ＄·￥·￡ 포함) 또는 통화 코드
// USD·EUR·JPY·CNY·GBP(대소문자)가 붙은 꼴만이다. 있으면 그 문장은 금액을 읽지 않고 되묻는다(카카오 입구와 웹 빠른 입력). 예전에는 normalizeInputText 가
// 기호를 빈칸으로 지워 ‘커피 $100’ 이 100원으로 저장됐다. ₩·￦ 는 원화라 여기 들지 않는다(지금처럼 ‘원’). ‘달러’ 같은 한글 낱말은 이 판에서 넓히지 않는다.
// 해석기(parseTransaction)는 바꾸지 않는다 — 가져오기 자연어 경로가 같은 해석기를 부르고 C-7 은 자기 기준(IMPORT_FOREIGN_*)으로 거절한다.
// 폭 0 글자·전각 접기는 normalizeInputText 맨 앞과 같은 한 줄이다(이 함수는 기호를 지우기 전의 원문을 봐야 해서 그 함수를 부르지 않는다).
// V22.9.165 W5(F-27 = AGY A4-2c): 웹 빠른 입력과 서버의 웹 거래 추가는 둘째 값 { words: true } 로 부른다 — 기호·코드에 더해 통화 낱말도 외화로 본다. ‘호텔 100 유로’·
// ‘호텔 100 불’·‘쌀국수 50000 동’ 이 웹에서 100원·50,000원으로 읽혔다. 낱말 판정은 카카오 기록 되묻기(kakao/request-guards.js kakaoForeignAmountWordV229164 — V22.9.164 K2)를
// 그대로 옮긴 것이다: 금액 자리를 한 번 훑어(수·한글 수, 붙은 원·만·천, 날짜 조각·세는 말이 붙은 수는 금액 아님) ① 기호가 붙은 수 ② 수 바로 뒤(빈칸 하나까지)의 긴 낱말
// (달러·유로·위안·엔화·파운드·바트·엔 — 끝말 목록, 글에 원·천·만 금액이 있으면 ‘파운드’ 는 무게) ③ 짧은 낱말(불·동·페소·링깃·루피(아) — 좁은 끝말, ‘동’ 은 주소 꼴
// ‘101동 관리비 50000원’·‘3동 2호’ 와 다른 돈다운 금액이 있는 붙여 쓴 ‘101동’ 은 보지 않음) ④ 낱말 바로 뒤의 수(‘위안 300’ — 원이 붙으면 원화 ‘엔화 5만원 환전’).
// 카카오 입구(skill-handler)는 둘째 값 없이 불러 예전처럼 기호·코드만 본다. 카카오 기록 되묻기(request-guards kakaoGuardNewV229165)는 재검토 R2-W2 부터 이 함수를
// { words: true } 로 함께 부른다(아래).
// Codex 처음 검토 W5(12-08): 웹 판정을 카카오 낱말 판정과 같게만 두어 둘이 함께 놓친 꼴이 남았다(검사는 이제 따로 정한 기대값으로 본다). ⑤ 한 글자 한글 수(십·백·천·만·억)
// 앞이 낱말 경계이고 바로 뒤(빈칸 하나까지)에 통화 낱말이 오면 금액 자리다(single — 금액 해석기는 ‘호텔 백 유로’ 의 ‘백’ 을 100, ‘라멘 만 엔’ 의 ‘만’ 을 10,000 으로
// 읽는다. 두 글자 이상 한글 수는 예전부터 봤다). ⑥ 통화 낱말 뒤의 서술 어미(said — 였·이었·예요·이에요·입니(다·까)·인데·(이)라서·(이)라고·이야·야)를 긴 낱말·짧은
// 낱말이 같은 목록으로 받는다(‘호텔 100 유로였어요’·‘호텔 100 불입니다’ — 짧은 낱말은 saidShort. 1~4자리 맨 수 + ‘동’ + 서술 어미(‘101 동인데’)는 주소일 수 있어
// 예전 판정 그대로). ⑦ 제목 꼴 묶음(「」『』“”‘’""''《》〈〉) 속 통화 낱말(‘도서 「100엔으로 사는 법」 12000원’)은 묶음 밖에
// 원화 금액(수 또는 한글 단위 바로 뒤(빈칸 하나까지)의 ‘원’ — wonAmount)이 있을 때, 금액 꼴이 없는 묶음(titleMoney — 수 + 한글 단위·원, 한글 단위 + 원·통화 낱말, 띄어 쓴
// 수 + 통화 낱말이 없는 묶음)만 빼고 본다(title). 금액 꼴이 있는 묶음(‘(100 달러)’·『만 엔의 행복』)은 그대로 본다. 기호·코드 판정(맨 위 rule)은 묶음 안도 그대로 본다.
// 뺀 묶음의 수를 금액 해석기가 금액으로 읽지 않는지(밖의 원화 금액을 읽는지)는 검사가 서버·화면 해석기로 함께 본다.
// validate-v229165-category-web 이 따로 정한 기대값(외화인지·저장 단추·서버 거절·더한 행)으로 본다. 정규식은 처음 부를 때 한 번 만들어 이 함수에 붙여 둔다.
// Codex 고친 부분 재검토(12-08): R2-W1 괄호 ( )·[ ] 는 금액 주석일 수 있어 제목으로 빼지 않는다(‘항공권 (100달러) + 수하물 30000원’ 은 되묻기). R2-W2 서술 어미(said)는
// 카카오 기록 되묻기와 웹이 함께 쓰는 합집합 하나다(이고·이다·이네·라고 … — 카카오도 이 함수를 부르므로 목록이 한 곳에만 있다). 한 글자 한글 수 다음 빈칸 뒤의 ‘동’
// (‘쌀국수 오만 동’)도 금액 자리다(single — 붙여 쓴 ‘백동 수저’·‘101 동이었어’ 는 그대로). R2-W3 ‘파운드’ 를 무게로 보는 원화 금액에서 통화 바로 앞의 그 수는 뺀다
// (weight — ‘호텔 천 파운드’ 는 되묻기, ‘삼겹살 2파운드 3만원’ 은 저장).
// V22.9.185(N13): 여행에서 흔한 기호 ₫·฿·₱·₹ 과 수 바로 뒤의 한자 円·元 도 외화다 — ‘라멘 1200円’ 이 1,200원으로 저장됐다.
function foreignCurrencyAmountIn(text, options) {
  const rule = foreignCurrencyAmountIn.rule || (foreignCurrencyAmountIn.rule = /(?:US\$|[$€£¥￥￡₫฿₱₹]) ?\d|\d ?(?:US\$|[$€£¥￥￡₫฿₱₹円元])|(?:^|[^A-Za-z])(?:USD|EUR|JPY|CNY|GBP) ?\d|\d ?(?:USD|EUR|JPY|CNY|GBP)(?![A-Za-z])/i);
  const folded = String(text || "").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, " ");
  if (rule.test(folded)) return true;
  if (!options || options.words !== true) return false;
  const said = "였|이었|었|예요|이에요|이예요|에요|입니|인데|이라서|라서|이라고|라고|이네|네요|이야|야(?![가-힣])|이다(?![가-힣])|다(?![가-힣])|이고(?![가-힣])|고(?![가-힣])";
  const re = foreignCurrencyAmountIn.words || (foreignCurrencyAmountIn.words = {
    counter: /^(?:%|퍼센트|프로|퍼|개월|명당|인분|인당|인(?![가-힣])|키로|킬로|리터|시간|학년|교시|켤레|박스|세트|포기|송이|kg|km|ml|cc|[gLl](?![A-Za-z])|개|명|번|회|층|박|잔|병|권|장|마리|대|살|세|등|위|호|평|시|분|초|일|월|년|주|달|차|배|판|봉|캔|통|벌|줄|건|구|팩|알|근|쪽|곡|편|부|점|단)|^\s(?:%|퍼센트|프로|개월|인분|키로|킬로|리터|시간|학년|교시|켤레|박스|세트|포기|송이|kg|km|ml|cc|[gLl](?![A-Za-z])|(?:개|명|번|회|층|박|잔|병|권|장|마리|대|살|세|등|위|호|평|시|분|초|일|월|년|주|달|차|배|판|봉|캔|통|벌|줄|건|구|팩|알|근|쪽|곡|편|부|점|단)(?:이서|이|에|씩|째|짜리|당|도|만|은|는|을|를|간|전|후|치)?(?![가-힣]))/,
    after: new RegExp(/^\s?(?:달러|유로|위안|엔화|파운드|바트|엔)(?:$|[^가-힣]|짜리|어치|씩|정도|쯤|가량|이|가|은|는|을|를|에|으로|로|도|만|요|임|썼|씀|결제|사용|나왔|나옴|냈|냄|SAID)/.source.replace("SAID", said)),
    before: /(?:^|[^가-힣])(?:달러|유로|위안|엔화|파운드|바트)\s?(?=[\d일이삼사오육칠팔구십백천만억])/g,
    sign: /[$€£¥￥￡₫฿₱₹]\s?\d|\d\s?[$€£¥￥￡₫฿₱₹円元]/,
    short: /^\s?(불|동|페소|링깃|루피아|루피)(?:$|[^가-힣]|(?:짜리|어치)(?:야|요|임|이야|에요|예요|이에요|였어요?|였음|였다|였네|였는데|인데|라서|라|를|로|가|는|도|만)?(?![가-힣])|(?:씩|정도|쯤|가량|이|가|은|는|을|를|에|으로|로|도|만|요|임|이야|이에요|이요)(?![가-힣])|썼|씀|결제|사용|나왔|나옴|냈|냄)/,
    saidShort: new RegExp(/^\s?(불|동|페소|링깃|루피아|루피)(?:SAID)/.source.replace("SAID", said)),
    single: /^\s?(?:달러|유로|위안|엔화|파운드|바트|엔|불|페소|링깃|루피)|^\s동/,
    title: /「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|"[^"]*"|'[^']*'|《[^》]*》|〈[^〉]*〉/g,
    titleMoney: /\d\s?[십백천만억원]|[십백천만억]\s?(?:원|달러|유로|위안|엔화|파운드|바트|엔|불|동|페소|링깃|루피)|\d\s(?:달러|유로|위안|엔화|파운드|바트|엔|불|동|페소|링깃|루피)/,
    wonAmount: /\d\s?원|[십백천만억]\s?원/,
    dong: /^\s?동\s?(?:\d{1,4}\s?호|관리비|관리\s?사무소|경비|택배|주차|현관|엘리베이터|승강기|공용|라인|입구|상가|세대|동대표|반상회|주민\s?센터|행정\s?복지\s?센터|동사무소|놀이터|분리수거|(?:앞|뒤|옆)(?:에서|에|의)?(?![가-힣]))/,
    jjari: /^\s?(?:불|페소|링깃|루피아|루피)(?:짜리|어치)/,
    pound: /^\s?파운드/, like: /^\s?[억백]/, small: /^\d{1,2}\.\d{1,2}$/, digits: /^\d{1,4}$/, gap: /\s/,
  });
  let t = folded.replace(/\s+/g, " ").trim();
  if (/[「『“‘"'《〈]/.test(t) && re.wonAmount.test(t.replace(re.title, " "))) t = t.replace(re.title, (seg) => re.titleMoney.test(seg) ? seg : " ").replace(/ +/g, " ").trim();
  const han = "일이삼사오육칠팔구십백천만억", hanUnit = "십백천만억";
  const digit = (i) => i >= 0 && i < t.length && t.charCodeAt(i) >= 48 && t.charCodeAt(i) <= 57;
  const spans = [];
  for (let i = 0; i < t.length;) {
    if (digit(i)) {
      let e = i + 1;
      while (digit(e) || t[e] === ",") e += 1;
      if (t[e] === "." && digit(e + 1)) { e += 2; while (digit(e)) e += 1; }
      const num = e;
      while (e < t.length && re.gap.test(t[e])) e += 1;
      let unit = "";
      if (e < t.length && "원만천".includes(t[e])) { unit = t[e]; e += 1; }
      const dateBit = ("/.:-".includes(t[i - 1] || "x") && digit(i - 2)) || ("/.:-".includes(t[num] || "x") && digit(num + 1));
      const money = !!unit || (!dateBit && !re.counter.test(t.slice(num, num + 4)) && !re.small.test(t.slice(i, num)));
      const like = money && (!!unit || re.like.test(t.slice(num, num + 2)) || (Number(t.slice(i, num).replace(/,/g, "")) >= 100 && t[num] !== "도"));
      spans.push({ start: i, num, end: e, unit, money, like, dateBit });
      i = e;
    } else if (han.includes(t[i])) {
      let r = i, u = -1;
      while (r < t.length && han.includes(t[r])) { if (hanUnit.includes(t[r])) u = r; r += 1; }
      if (u > i || (u === i && r === i + 1 && !/[가-힣A-Za-z0-9]/.test(t[i - 1] || "") && re.single.test(t.slice(r, r + 4)))) {
        let e = u + 1;
        const num = e;
        while (e < t.length && re.gap.test(t[e])) e += 1;
        let unit = t[u];
        if (t[e] === "원") { unit = "원"; e += 1; }
        spans.push({ start: i, num, end: e, unit, money: true, like: unit !== "십", dateBit: false });
        i = e;
      } else i = r;
    } else i += 1;
  }
  if (!spans.length) return false;
  if (re.sign.test(t)) return true;
  const weight = (span) => !span.like && re.pound.test(t.slice(span.end, span.end + 4)) && spans.some((other) => other !== span && other.like && "원천만".includes(other.unit || "x"));
  if (spans.some((span) => span.unit !== "원" && !span.dateBit && re.after.test(t.slice(span.end, span.end + 6)) && !weight(span))) return true;
  const short = spans.some((span) => {
    if (span.unit === "원" || span.dateBit || !span.money) return false;
    const after = t.slice(span.end, span.end + 16);
    if (re.jjari.test(after)) return true;
    const plain = after.match(re.short), word = plain || after.match(re.saidShort);
    if (!word) return false;
    if (word[1] !== "동") return true;
    if (span.unit || !re.digits.test(t.slice(span.start, span.num))) return true;
    if (!plain) return false;
    if (re.dong.test(after)) return false;
    if (re.gap.test(t.slice(span.num, span.end))) return true;
    return !spans.some((other) => other !== span && other.like);
  });
  if (short) return true;
  re.before.lastIndex = 0;
  for (let m = re.before.exec(t); m; m = re.before.exec(t)) {
    const at = m.index + m[0].length;
    const span = spans.find((item) => item.start === at);
    if (span && span.unit !== "원" && t[span.end] !== "원") return true;
  }
  return false;
}

// 결제수단 말에 쓰는 정규식 한 벌(찾기·메모에서 지우기가 같은 기준을 쓰게 한 곳에서 만든다).
// V22.9.165 W3(Codex 처음 검토 — 웹·카카오 키워드 판정): bank 는 메모 다듬기(cleanInputMemo)가 결제 표현으로 지우는 카드사·은행 이름 목록이고(그 함수가 이 값을 쓴다),
// instrument 는 그 이름 바로 뒤(빈칸 하나까지)에 붙어 결제수단을 가리키는 말이다(체크·신용·카드·통장·계좌·페이·뱅크·은행). 사용자 분류 키워드가 글에서 결제수단 말의
// 이름에만 맞았는지(‘농협체크로 9500’ 의 ‘농협’ — 메모에는 ‘체크’ 를 지운 ‘농협’ 이 남는다) 볼 때 쓴다(settings/payment-assets.js).
// joined 는 같은 목록(instrumentWords)에서 신용·은행을 뺀, 이름 바로 뒤(빈칸 없이)에 붙은 결제수단 말이다 — 등록 결제수단 이름 찾기(inputPaymentNameIn, V22.9.80 T-15)가
// 예전부터 따로 적어 두던 줄을 이 목록으로 옮겼다(뜻 그대로). 두 판정이 한 목록을 쓴다.
// 재검토 R2-W7(12-08): instrument 는 결제수단 말 뒤가 낱말 경계(end — 글 끝·글자 아닌 것·조사·결제 말)일 때만 맞는다. 그 사이에 ‘카드’·‘값’·‘대금’ 은 붙어도 된다
// (‘농협 체크카드로’·‘삼성 카드값’). ‘삼성 카드리더기’·‘롯데 카드케이스’·‘삼성 카드 지갑’ 의 카드는 물건 이름이라, 그 앞 이름(사용자 키워드 ‘삼성’·‘롯데’)을 결제수단 말로 보지 않는다.
// V22.9.77: 짧거나 다른 낱말 속에 흔한 결제수단 말(토스·현금·체크·신용·카드·삼페·카페이·네페)은 그 낱말에서 끝날 때만
// 결제수단이다. 예전에는 낱말 속에서도 읽어 "토스트 3000"이 결제수단 ‘토스’·메모 ‘트’로 저장됐다(현금영수증→현금,
// 체크인→체크카드, 신용점수→신용카드, 카드지갑→카드, 카페이용→카카오페이도 같은 결함). 뒤에 조사(로·으로·에 …)나
// 결제·결재·승인·했·줬·보냄 같은 말이 붙은 것("토스로", "카드결재", "현금줬어")은 예전처럼 읽는다. 카드사 이름이 붙은
// 카드(현대카드·KB국민카드)와 온전한 간편결제 이름(카카오페이·네이버페이·토스페이·토스뱅크 …)은 헷갈릴 낱말이 없어 예전처럼
// 어디에 있든 읽는다("현대카드제로", "카카오페이머니로").
// V22.9.79 N-13: 낱말 끝 조건은 붙여 쓴 낱말만 가려냈다. 띄어 쓴 ‘카드 지갑’·‘신용 회복’·‘현금 영수증’·‘체크 인’과 ‘교통카드 충전’의
// 카드(‘카드’ 뒤에 충전·발급·수수료 …)는 결제수단이 아니라 물건·서비스 이름이다. 예전에는 결제수단 ‘카드’로 읽고 메모에서도 ‘카드’를
// 지워 "교통카드 충전"의 메모가 "교통 충전", "카드 지갑"이 "지갑"이 됐다. 짧은 결제수단 말 바로 뒤(띄어서)에 그 말과 한 덩어리인
// 이름이 오면 결제수단으로도, 메모에서 지울 말로도 읽지 않는다. 그 밖의 문장은 예전과 같다("점심 카드 12000", "카드 점심 12000").
// 사이에 금액·날짜 말이 끼면 한 덩어리로 보지 않는다(예전 그대로). methods 의 찾는 순서와 낱말은 예전 결제수단 판정 그대로다
// (앞: 어디에 있든 읽는 온전한 이름, 뒤: 낱말 끝에서만 읽는 짧은 말). protect 는 메모에서 지우지 않을 낱말을 가리는 정규식이다 —
// 결제수단 판정(methods)이 읽지 않은 바로 그 낱말이며, 메모 다듬기가 금액 같은 것을 지우기 전에 한 번 가린다.
// V22.9.185(N10): 적은 카드 이름이 저장 때 사라졌다 — ‘씨티카드’·‘카카오뱅크 카드’ 는 그냥 ‘카드’, ‘신한 체크카드’ 는 ‘체크카드’ 와 메모 ‘신한’, ‘법인카드’ 는 ‘카드’ 와 메모 ‘법인’ 이 됐다.
// named 는 그 이름을 적은 그대로 읽는 목록이다: 카드사·은행 이름 + 체크카드, 은행 이름 + 카드, 붙여 쓴 내 카드 이름(법인·엄마·생활비 …), 온전한 간편결제 이름, 끝이나 ‘로’ 앞의 지역화폐·온누리상품권.
// 자리 이름이기도 한 은행(우체국·수협 …)은 카드에 붙여 쓴 것만 본다(‘우체국 5000 카드’). ‘지역화폐 충전’·‘그래픽카드’·‘선물카드’ 는 예전 그대로다. 메모에서도 같은 자리만 지운다(cleanInputMemo).
// 세 번째 칸은 그 이름에 꼭 있는 글자다 — 글에 없으면 긴 식을 만들지 않는다(첫 기록 한 건의 해석이 19ms 에서 50ms 로 늘었다). 띄어 쓴 금액 잇기(joinSpacedKoreanAmount)에는 이름만 모은 짧은 식(nameWords)을 준다.
function inputPaymentPatterns() {
  if (inputPaymentPatterns.cache) return inputPaymentPatterns.cache;
  const end = "(?=$|[^가-힣]|(?:으로|로|에|이|가|을|를|은|는|도|만|와|과|의|랑|하고|결제|결재|계산|지불|지출|지급|구매|구입|납부|환불|사용|썼|씀|긁|찍|냄|냈|했|함|해|줌|줬|줘|드림|드렸|보냄|보냈|승인|취소|할부|일시불|송금|입금|출금))";
  const cardHeads = "지갑|케이스|홀더|단말기|리더기|수수료|연회비|재?발급|해지|갱신|분실|충전";
  const cardBody = "\\s+(?:" + cardHeads + ")";
  const creditBody = "\\s+(?:회복|점수|등급|조회|정보|평가|대출|불량|보증|카드\\s+(?:" + cardHeads + "))";
  const checkBody = "\\s+(?:(?:인|아웃|리스트)(?![가-힣])|카드\\s+(?:" + cardHeads + "))";
  const cashBody = "\\s+영수증";
  const pick = (anywhere, short) => new RegExp([anywhere, short].filter(Boolean).join("|"));
  const cardBrands = ["신한", "현대", "삼성", "국민", "KB", "우리", "롯데", "하나", "농협", "NH", "BC", "비씨", "카카오", "토스"];
  const instrumentWords = "카드|체크|통장|계좌|페이|뱅크";
  const brandName = (brand) => ["KB", "NH", "BC"].includes(brand.toUpperCase()) ? brand.toUpperCase() : brand;
  const cardEnd = end + "(?!" + cardBody + "|\\s?(?:말고|대신|아니고|아니라))"; // V22.9.186: ‘법인카드 말고 내 카드 9000’ 은 법인카드로 낸 것이 아니다
  const banks = [["카카오뱅크|카뱅", "카카오뱅크", 1], ["케이뱅크|케뱅", "케이뱅크", 1], ["씨티", "씨티", 1], ["IBK\\s?기업", "기업", 1], ["IBK", "IBK", 1], ["SC\\s?제일(?:은행)?", "SC제일", 1], ["기업", "기업"], ["우체국", "우체국"], ["수협", "수협"], ["신협", "신협"], ["새마을금고", "새마을금고"], ["새마을", "새마을"]];
  const lead = { 국민: "KB", 농협: "NH", 하나: "KEB", 비씨: "BC" }; // ‘KB국민체크카드’ 의 KB 까지 한 이름이다(메모에 남지 않게).
  const own = ["법인", "회사", "개인", "공용", "공동", "모임", "생활비", "가족", "엄마", "아빠", "남편", "아내", "와이프", "신랑", "부모님", "복지", "나라사랑", "국민행복", "기후동행"];
  const named = [
    ...banks.flatMap(([word, name, apart]) => ["체크", ""].map((kind) => [new RegExp("(?:" + word + ")" + (apart ? "\\s*" : "") + (kind && "체크\\s*") + "카드" + cardEnd, "i"), name + kind + "카드", word.toLowerCase().replace(/\\s.*?(?=\||$)/g, "").split("|")])),
    ...cardBrands.map((brand) => [new RegExp((lead[brand] ? "(?:" + lead[brand] + "\\s?)?" : "") + brand + "\\s*체크\\s*카드" + cardEnd, "i"), brandName(brand) + "체크카드", [brand.toLowerCase()]]),
    ...own.map((name) => [new RegExp("(?:^|[^가-힣A-Za-z])" + name + "카드" + cardEnd), name + "카드", [name + "카드"]]),
    [/(?:쿠팡\s?페이|쿠페이)(?!백)/, "쿠팡페이"], // V22.9.186: ‘쿠팡 페이백 5000’ 은 돌려받은 돈이다(메모가 ‘백’ 이 됐다)
    [/구글\s?페이(?!백)/, "구글페이"],
    [/(?:SSG\s?페이|쓱페이)(?!백)/i, "SSG페이"],
    [/스마일페이(?!백)/, "스마일페이"],
    [/(?:^|[^A-Za-z가-힣])(?:엘페이|L\s?페이)(?!백)/i, "엘페이"],
    [/(?:^|\s)(?:[가-힣]{2,3})?(?:지역화폐|지역상품권)(?=\s*$|로(?:\s|$)|으로(?:\s|$))/, "지역화폐"],
    [/(?:^|\s)온누리\s?상품권(?=\s*$|으로(?:\s|$)|로(?:\s|$))/, "온누리상품권"],
  ];
  inputPaymentPatterns.cache = {
    end,
    named,
    nameWords: "(?:(?:KB|NH|KEB|BC)\\s?)?(?:" + [...banks.map((bank) => bank[0]), ...cardBrands, ...own].join("|") + ")\\s*(?:체크\\s*)?카드|쿠팡\\s?페이|쿠페이|구글\\s?페이|SSG\\s?페이|쓱페이|스마일페이|엘페이|L\\s?페이|(?:온누리\\s?상품권|지역화폐|지역상품권)(?=\\s*$|로(?:\\s|$)|으로(?:\\s|$))",
    methods: [
      ...named,
      ...cardBrands.map((brand) => [new RegExp(brand + "\\s*카드", "i"), ["KB", "NH", "BC"].includes(brand.toUpperCase()) ? brand.toUpperCase() + "카드" : brand + "카드"]),
      [pick("삼성\\s*페이(?!백)", "삼페" + end), "삼성페이"],
      [pick("카카오\\s*페이(?!백)", "카페이" + end), "카카오페이"],
      [pick("네이버\\s*페이(?!백)", "네페" + end), "네이버페이"],
      [pick("애플\\s*페이(?!백)"), "애플페이"],
      [pick("페이코"), "페이코"],
      [pick("제로\\s*페이"), "제로페이"],
      [pick("토스\\s*(?:페이|뱅크)", "토스" + end), "토스"],
      [pick("", "신용\\s*카드" + end + "(?!" + cardBody + ")|신용" + end + "(?!" + creditBody + ")"), "신용카드"],
      [pick("", "체크\\s*카드" + end + "(?!" + cardBody + ")|체크" + end + "(?!" + checkBody + ")"), "체크카드"],
      [pick("", "카드" + end + "(?!" + cardBody + ")"), "카드"],
      [pick("", "현금" + end + "(?!" + cashBody + ")"), "현금"],
      [/(계좌|이체|송금|자동이체|무통장)/, "계좌이체"],
    ],
    protect: [
      new RegExp("(?:신용\\s*카드|체크\\s*카드|카드)" + end + "(?=" + cardBody + ")", "g"),
      new RegExp("신용" + end + "(?=" + creditBody + ")", "g"),
      new RegExp("체크" + end + "(?=" + checkBody + ")", "g"),
      new RegExp("현금" + end + "(?=" + cashBody + ")", "g"),
    ],
    brand: /(?:신한|현대|삼성|국민|KB|우리|롯데|하나|농협|NH|BC|비씨|카카오|토스)\s*$/i,
    bank: "카카오뱅크|토스뱅크|케이뱅크|신한|현대|삼성|국민|우리|롯데|하나|농협|비씨|카카오|토스|기업|씨티|수협|신협|우체국|새마을|KB|NH|IBK|SC|BC|BNK|DGB|KDB|KEB",
    joined: new RegExp("^(?:" + instrumentWords + ")"),
    instrument: new RegExp(/^\s?/.source + "(?:" + instrumentWords + "|신용|은행)(?:\\s?카드)?(?:값|대금)?" + end + "(?!\\s*(?:지갑|케이스|홀더|단말기|리더기))"),
    after: new RegExp("^" + end),
  };
  return inputPaymentPatterns.cache;
}

// 정규화한 문장에서 결제수단을 찾는다. 서버 detectPaymentMethod 와 화면 빠른 입력이 같은 함수를 쓴다(V77 N-11).
function detectInputPayment(raw) {
  const low = String(raw || "").toLowerCase();
  for (const [pattern, method, words] of inputPaymentPatterns().methods) if ((!words || words.some((word) => low.includes(word))) && pattern.test(raw)) return method;
  return "";
}

// V22.9.80 T-15: 가계부에 등록한 결제수단 이름(웹 빠른 입력은 결제수단 목록의 이름)이 정규화한 문장 raw 에 낱말로 있는지 본다. 예전에는
// 이름을 낱말 속에서도 찾아, 결제수단 ‘토스’를 등록하면 "토스트 3000"이 카카오·웹 모두 결제수단 토스로 저장됐다(웹은 목록에 늘 드는 기본
// 결제수단 이름 때문에 등록하지 않아도 그랬다 — ‘현금영수증’은 현금, ‘교통카드 충전’·‘카드 지갑’은 카드). 한글로 끝나는 이름 뒤에는 기본
// 결제수단 말의 V77 N-1 낱말 끝 규칙(inputPaymentPatterns().end)을 그대로 쓰고, 이름 바로 뒤에 붙은 카드·체크·통장·계좌·페이·뱅크
// (‘생활비통장’·‘신한카드’)는 그 결제수단을 가리키므로 예전처럼 맞는다. 영문·숫자로 끝나는 이름은 뒤에 영문·숫자만 이어지지 않으면 된다
// ("KB"는 "KBS"에 없고 "KB국민카드"에는 있다). N-13 의 결제수단이 아닌 말(‘카드 지갑’·‘교통카드 충전’·‘신용 회복’·‘현금 영수증’)이 이름의
// 끝이나 바로 뒤에 붙은 카드·체크이면 맞지 않는다. 기본 판정이 그 이름 그대로 읽는 말(카드·현금·토스·신한카드 …)은 기본 판정
// (detectInputPayment)에 맡긴다 — 웹 목록에서 먼저 찾으면 "라면 1500 현대 카드"가 카카오(현대카드)와 달리 ‘카드’였다. issuer 를 참으로
// 주면 등록 결제수단의 발급사 말(‘토스’ 발급 카드)로 보고 기본 판정이 읽는 말이어도 찾는다(낱말 끝 규칙은 같다).
// V22.9.185: 이 판에 더한 이름(named — ‘법인카드’·‘온누리상품권’)은 기본 판정이 읽는 자리가 좁아(온누리상품권은 끝이나 ‘로’ 앞) 맡기지 않는다. 그 이름을 등록한 가계부는 예전처럼 문장 어디서나 찾는다.
function inputPaymentNameIn(raw, name, issuer) {
  const text = String(raw || ""), word = normalizeInputText(name);
  const pay = inputPaymentPatterns(), latin = /[A-Za-z0-9]$/.test(word);
  if (!word || (!issuer && detectInputPayment(word) === word && !pay.named.some((item) => item[1] === word))) return false;
  let guarded = null;
  for (let at = text.indexOf(word), seen = 0; at >= 0 && seen < 16; at = text.indexOf(word, at + 1), seen += 1) {
    const tail = at + word.length, rest = text.slice(tail), joined = pay.joined.test(rest);
    if (latin ? /^[A-Za-z0-9]/.test(rest) : !(joined || pay.after.test(rest))) continue;
    if (/(?:카드|신용|체크|현금)$/.test(word) || /^(?:카드|체크)/.test(rest)) {
      if (!guarded) {
        guarded = [];
        for (const pattern of pay.protect) text.replace(pattern, (all, ...args) => { guarded.push("s" + args[args.length - 2], "e" + (args[args.length - 2] + all.length)); return all; });
      }
      if (guarded.includes("e" + tail) || guarded.includes("s" + tail)) continue;
    }
    return true;
  }
  return false;
}

// 낱말 속 글자가 분류를 정하지 않게 한다(정규화·소문자로 바꾼 문장 raw, 규칙 목록 rules).
// V22.9.76 감사 A-10: 걸린 낱말이 다른 규칙의 더 긴 낱말 안에 들어 있으면 세지 않는다(동물병원 속 병원, 전기차 속 전기, 수술·미술
// 속 술, 이마트24 속 이마트). 규칙의 except 는 그 규칙의 낱말을 덮으면 무효로 만드는 말이다(스마트폰의 마트, 농협카드의 농협,
// 아이패드의 아이). 같은 규칙 안에서 겹치는 낱말(미용실·미용)과 서로 겹치지 않는 낱말은 예전처럼 무게를 더해 겨룬다("맥도날드
// 배달"은 배달). 한 낱말의 위치는 앞에서 16곳까지만 본다. exact 낱말은 앞뒤가 글자·숫자가 아닐 때만 맞는다(큰 가져오기 칸에서도
// 낱말 배열을 만들지 않는다). 영문 키워드(cu·gs25·ktx·srt·ev·kt·skt)는 사람이 대문자로도 쓰므로 표의 낱말은 소문자로 적고 들어온
// 글도 소문자로 낮춰 비교한다. V22.9.79 A-10(웹): 홈 빠른 입력과 옛 화면의 분류 추정은 이 규칙 대신 낱말이 들어 있기만 하면 점수를
// 더하는 옛 방식이라 저장 결과와 달랐다. 서버와 화면이 이 한 함수를 함께 쓴다. 겹치는 낱말은 시작 위치 순으로 훑으며, 앞선 위치들에서 가장
// 멀리 끝나는 낱말을 규칙이 다른 두 개까지 기억해 가려낸다.
// V22.9.165 재검토 R2-W8·W9(12-08): 규칙의 ends 낱말은 낱말이 그 말로 끝날 때 맞는다 — 그 말 뒤가 글 끝·글자 아닌 것(수 포함)이거나, 값·비·료 한 글자 또는 조사 하나 뒤가
// 낱말 경계일 때다(앞은 보지 않는다 — ‘할매국수’·‘국수를’·‘이발비’·‘소아외과’ 는 맞고 ‘미국수입’·‘간이발판’·‘제외과목’ 은 아니다). exact 와 같은 표식으로 세어, 같은 규칙의
// exact·ends 에 함께 적은 말(외과)은 한 번만 더한다.
function inferInputCategory(raw, type, rules) {
  const spans = [];
  // V22.9.79 감사 E-1: 낱말 수백 개를 글에서 찾는 indexOf 가 가져오기 카드 표 해석 시간의 약 3할이었다. 글에 없는 글자로 시작하는 낱말은
  // 찾아볼 필요가 없으므로(indexOf 는 첫 글자 단위가 글에 있어야 맞는다) 글의 글자 단위 표를 한 번 만들어 거른다. 결과는 같다.
  const present = new Set();
  for (let i = 0; i < raw.length; i++) present.add(raw.charCodeAt(i));
  const collect = (rule, word, exact) => {
    if (!present.has(word.charCodeAt(0))) return;
    for (let at = raw.indexOf(word), seen = 0; at >= 0 && seen < 16; at = raw.indexOf(word, at + 1)) {
      const end = at + word.length;
      if (exact === true && !((at === 0 || !/[a-z0-9가-힣]/.test(raw[at - 1])) && (end === raw.length || !/[a-z0-9가-힣]/.test(raw[end])))) continue;
      if (exact === "ends" && !/^(?:값|비|료)?(?:$|[^a-z가-힣]|(?:에서|에게|에|을|를|이|가|은|는|도|만|와|과|의|랑|로|으로)(?![a-z0-9가-힣]))/.test(raw.slice(end, end + 4))) continue;
      spans.push({ start: at, end, rule, id: (exact ? "=" : "~") + word, gain: rule.weight + Math.min(word.length, 8), dead: false });
      seen += 1;
    }
  };
  for (const rule of rules) {
    if (rule.type !== type) continue;
    const first = spans.length;
    for (const word of rule.words) if (word) collect(rule, word, false);
    for (const word of rule.exact || []) if (word) collect(rule, word, true);
    for (const word of rule.ends || []) if (word) collect(rule, word, "ends");
    if (spans.length === first) continue;
    for (const block of rule.except || []) {
      for (let at = block ? raw.indexOf(block) : -1, seen = 0; at >= 0 && seen < 16; at = raw.indexOf(block, at + 1), seen += 1) {
        for (let k = first; k < spans.length; k += 1) if (spans[k].start >= at && spans[k].end <= at + block.length) spans[k].dead = true;
      }
    }
  }
  if (spans.some((span) => span.rule !== spans[0].rule)) {
    spans.sort((a, b) => a.start - b.start || b.end - a.end);
    let reach = [];
    let group = [];
    const remember = (span) => {
      const same = reach.findIndex((item) => item.rule === span.rule);
      if (same < 0) reach.push(span); else if (span.end > reach[same].end) reach[same] = span;
      reach = reach.sort((a, b) => b.end - a.end).slice(0, 2);
    };
    for (const span of spans) {
      if (group.length && group[0].start !== span.start) { group.forEach(remember); group = []; }
      const outer = reach.find((item) => item.rule !== span.rule);
      if ((outer && outer.end >= span.end) || group.some((item) => item.rule !== span.rule && item.end > span.end)) span.dead = true;
      group.push(span);
    }
  }
  const scores = new Map();
  const counted = new Set();
  for (const span of spans) {
    if (span.dead || counted.has(span.rule.name + span.id)) continue;
    counted.add(span.rule.name + span.id);
    scores.set(span.rule, (scores.get(span.rule) || 0) + span.gain);
  }
  let best = null;
  for (const rule of rules) {
    const score = scores.get(rule) || 0;
    if (score > 0 && (!best || score > best.score)) best = { category: rule.name, score };
  }
  return best ? best.category : (type === "income" ? "기타수입" : "기타지출");
}

// 메모 다듬기의 정본. 금액 → 고정 낱말(명령어·받은 말·날짜 말) → 결제수단 순서로 하나씩 지운다. 서버 cleanMemo 와 화면 빠른 입력이 같은 함수를
// 쓴다(V22.9.79: 화면 stripQuickMemo 는 결제수단 말을 낱말 속에서도 지우고 분류 이름도 지워 "토스트"가 "트", "교통카드 충전"이 "충전"이 됐다).
// V22.9.76 카카오 감사 17: "이자 받았어 3000원"의 메모가 "이자 어"였다. 긴 말끝부터 통째로 뺀다.
// V22.9.77: 카드 이름 앞에 붙은 카드사 이름("KB국민카드"의 KB, "NH농협카드"의 NH, "IBK기업카드"의 IBK기업,
// "국민체크카드"의 국민)과 띄어 쓴 영문 카드사 이름("KB 국민카드"의 KB)도 결제수단의 일부라 함께 지운다. 예전에는
// "커피 4500 KB국민카드"의 메모가 "커피 KB"였다. 결제수단 낱말은 낱말 끝에서만 지운다. 예전에는 "토스트"가 "트", "현금영수증"이
// "영수증"이 됐다. 카드사 이름이 붙은 카드와 온전한 간편결제 이름은 결제수단 찾기처럼 낱말 끝을 따지지 않고 지우고, 띄어 쓴 것
// ("현대 카드", "삼성 페이")도 통째로 지운다.
// V22.9.77 요일 앞의 ‘지난·저번·이번·다음’도 ‘주’ 없이 쓰면("지난 금요일") 함께 지운다. V22.9.34 감사 N6·D8: "일주일/이틀/한 달 전",
// 말일, 작년·올해 같은 날짜 말도 메모에서 뺀다. "N일 전"은 낱말 경계에서만 뺀다(예전에는 "1일 전기요금"이 "기요금"이 됐다).
// 조사·서술어는 낱말 "끝"에서만 떼어낸다. 위치를 가리지 않고 지우면 타이어교체→"타 어교체", 이발→"발", 가방→"방"처럼 내용이 파괴된다.
// 한 글자 조사(이·가·로·에·은·는·을·를)는 떼어내지 않는다(고양이→"고양", 목걸이→"목걸", 을지로→"을지"). 두 글자 조사만 떼어낸다.
// V22.9.77 감사 A-15: 붙여 쓴 말끝은 동사 꼴(썼어·샀어·했어 …)만 뗀다. 사용·결제·구매·납부·송금·이체는 앞말과 붙으면 한 낱말(공동구매·
// 간편결제·해외송금)이라 떼면 "공동구매"가 "공동"이 됐다. 금액을 뺀 뒤 홀로 남은 단위 ‘원’("점심 ₩12000"의 ₩)과 어림말 ‘정도’도 지운다.
// V22.9.79: 카드사 이름·요일 앞말의 “앞이 글자가 아닐 때만” 조건은 뒤돌아보기 대신 앞 한 글자(글자 아님)를 함께 잡았다가 바꿀 때 돌려준다
// (지우는 범위가 같아 결과가 같다).
// V22.9.81: ‘지지난달·저저번달 25일/말일’은 통째로 지운다(예전에는 안의 ‘지난달 25일’만 지워 메모가 ‘지 커피’였다). 요일 앞의
// ‘지지난번’·‘다가오는’도 함께 지운다.
// V22.9.81 (d): 날짜 파서(quickInputDate)가 읽는 하루 말 ‘모레·지금·방금’과 맞는 8자리 날짜(‘20260731’)도 지운다. 예전에는 메모가
// ‘모레 커피’·‘20260731 커피’였다. 날짜 파서와 같은 낱말 경계(앞이 문장 처음·띄어쓰기, 뒤가 띄어쓰기·끝, 사이에 때 말 ‘아침·저녁…’만)에서만
// 지워 ‘아모레’·‘모레아’·‘지금껏’·‘방금전’은 그대로이고, 때 말은 ‘어제저녁’처럼 남긴다(‘모레아침 커피’ → ‘아침 커피’). 8자리 수는 달·날이
// 맞을 때만 날짜다(‘주문번호 20123456’은 그대로). ‘2026-08-01’처럼 다른 날짜 말이 있어도 날짜 꼴이면 지운다(예전 규칙과 같다).
// V22.9.93 Q-46: 소수 단위(‘1.5L’)는 날짜가 아니라 지우지 않는다(메모가 ‘L 콜라’ 였다). Q-47: 금액·날짜를 뺀 뒤 앞뒤에 홀로 남은 부호를 지운다(‘점심 ,’·‘커피 .’·‘. 커피’).
// V22.9.160 K2d: 결제수단을 ‘계좌이체’ 로 읽은 문장의 ‘계좌’(‘피자 17000 계좌’ → 메모 ‘피자 계좌’)·‘카드’ 로 읽은 문장의 ‘교통카드’(‘버스 1500 교통카드’
// → ‘버스 교통’)가 메모에 남았다. 결제 표현으로 확인된 낱말만 통째로 지운다(Codex 재검토 R2 — 운영보다 나빠지는 메모가 없게):
// - 지우는 것: 맨 ‘카드’·‘계좌’·‘계좌이체’·‘체크카드’·‘신용카드’·‘교통카드’, 카드·은행 이름 + 카드/계좌(‘국민계좌’·‘씨티카드’), 그 뒤의 조사(로·으로·에서)와
//   결제 말(결제·송금·이체·승인 — 띄어 써도). 결제수단을 이름 없는 ‘카드’·‘계좌이체’ 로 읽은 문장에서, 첫 금액 뒤에 오고 문장 끝·조사·결제 말이 이어질 때만.
// - 그 밖의 ‘○○카드’(‘그래픽카드’·‘선물카드’·‘스벅카드’·‘법인카드’)와 금액 앞의 낱말, ‘계좌 개설 수수료’ 처럼 결제 말이 아닌 낱말이 이어지는 것은
//   운영 메모 그대로다(‘50000원 컴퓨터 그래픽카드’ → ‘컴퓨터 그래픽’). 통째로 지워 메모가 비면(‘5000 교통카드’) 운영 메모(‘교통’)를 쓴다.
// 금액·날짜 읽기와 결제수단 감지는 바꾸지 않는다(메모 정리만).
// V22.9.185: 뒤에 붙인 시키는 말(‘커피 4500원 기록해줘’·‘… 적어 주세요’·‘… 가계부에 적어줘’)과 앞에 둔 ‘기록해줘’·‘적어줘’, 공손한 말끝(‘썼어요’·‘샀습니다’·‘결제했어요’·‘결제함’·‘씀’)도
// 뗀다. ‘썼어’·‘샀어’ 는 예전부터 떼어 ‘커피’ 인데 ‘커피 4500원 썼어요’ 의 메모는 ‘커피 썼어요’ 였다. ‘보냈어요’·‘끝냈어요’ 는 ‘냈’ 앞 글자로 가려 그대로 둔다.
function cleanInputMemo(raw, amountRaw, type, paymentMethod, category) {
  const patterns = cleanInputMemo.cache || (cleanInputMemo.cache = (() => {
    const escape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pay = inputPaymentPatterns();
    const commandWords = ["수입", "입금", "지출", "출금", "사용", "결제", "구매", "납부", "정산", "기록", "가계부"];
    const dayWords = ["오늘", "금일", "어젯밤", "엊저녁", "어제", "전날", "엊그저께", "엊그제", "그끄저께", "그끄제", "그저께", "그제", "내일"];
    const fixedWords = [
      ...commandWords,
      "받았어요", "받았어", "받았음", "받았다", "들어왔어요", "들어왔어", "들어왔음", "들어왔다", "들어옴", "들어온", "입금됨", "받음", "받았",
      ...dayWords,
    ];
    const cardNames = "(?:KB|NH|IBK|SC|BC|BNK|DGB|KDB|KEB)\\s+|[A-Za-z]{1,6}[가-힣]{0,4}|신한|현대|삼성|국민|우리|롯데|하나|농협|비씨|카카오|토스|기업|씨티|수협|신협|우체국|새마을|케이뱅크|카카오뱅크|토스뱅크";
    const withNames = (core, flags) => new RegExp("(?:(^|[^A-Za-z가-힣])(?:" + cardNames + ")(?:" + core + ")|(?:" + core + "))", flags);
    // V22.9.160 (Codex 재검토 R2): 통째로 지우는 것은 결제 표현으로 확인된 낱말뿐이다 — 맨 ‘카드’·‘계좌’·‘계좌이체’·‘체크카드’·‘신용카드’·‘교통카드’,
    // 카드·은행 이름(bank — 결제수단 판정과 이 함수의 카드사 목록에 있는 이름) + 카드/계좌, 그 뒤의 결제 말(결제·송금·이체·승인).
    const bank = "(?:" + pay.bank + ")";
    const payVerb = "(?:결제|송금|이체|승인)(?=$|[^가-힣])";
    const particle = "(?:으로|로|에서)(?=$|[^가-힣])";
    const confirmed = (token) => new RegExp("(^|[^가-힣A-Za-z0-9])" + token + "(?=\\s*$|" + particle + "|\\s*" + payVerb + ")(?:" + particle + ")?(?:\\s*" + payVerb + ")*", "gi");
    return {
      escape, commandWords, cardNames, withNames,
      fixed: fixedWords.map((item) => new RegExp(commandWords.includes(item) ? "(^|\\s)" + escape(item) + "(?=\\s|\\d|$)" : dayWords.includes(item) ? "(^|\\s)" + escape(item) + "(?=\\s|\\d|$|아침|점심|저녁|밤|새벽|오전|오후)" : escape(item), "g")),
      cardName: withNames("(?:신용카드|체크카드|카드)" + pay.end, "gi"),
      paymentWord: new RegExp("(?:현금|삼성페이|삼페|카카오페이|카페이|네이버페이|네페|애플페이|페이코|제로페이|토스페이|토스뱅크|토스|계좌이체|자동이체|무통장|체크|신용)" + pay.end, "g"),
      weekday: new RegExp("(?:(^|[^가-힣])(?:(?:지지난|저저번|지난|저번|이번|다음|오는|돌아오는|다가오는)\\s*주|전주|금주|내주|지지난번|지지난|저저번|지난번|지난|저번|이번|다음|오는|돌아오는|다가오는)\\s*[월화수목금토일]요일|[월화수목금토일]요일)", "g"),
      anywhere: /^(?:(?:신한|현대|삼성|국민|KB|우리|롯데|하나|농협|NH|BC|비씨|카카오|토스)카드|삼성페이|카카오페이|네이버페이|애플페이|페이코|제로페이)$/i,
      cardTail: confirmed("(?:" + bank + "\\s*)?(?:신용|체크|교통)?카드"),
      accountTail: confirmed("(?:" + bank + "\\s*)?계좌(?:\\s*이체)?"),
    };
  })());
  const keep = (all, before) => (before || "") + " ";
  // 결제수단 판정이 읽지 않은 낱말(‘교통카드 충전’·‘카드 지갑’의 카드)은 금액 같은 것을 지우기 전에, 판정한 그 문장에서 한 번 가려 둔다.
  // 가린 낱말의 첫 글자 뒤에 눈에 안 보이는 표식(U+E000)을 끼워 아래 결제수단 지우기가 읽지 못하게 하고 끝에서 뺀다.
  const mark = String.fromCharCode(0xE000);
  const protect = inputPaymentPatterns();
  let memo = normalizeInputText(foldInputWidth(raw, true)).split(mark).join("");
  // V22.9.186: ‘커피 쿠폰 안 씀’·‘주유 할인 못 받음’ 의 끝말만 떼어 메모가 ‘커피 쿠폰 안’·‘주유 할인 못’ 이 됐다 — 안·못 뒤의 끝말은 가려 둔다.
  if (/[안못]/.test(memo)) memo = memo.replace(/(^|\s)([안못]\s?)(받(?=[음았])|들(?=어[옴왔])|[씀냄삼함썼썻냈샀했])/g, (all, lead, no, word) => lead + no + word + mark);
  if (/카드|신용|체크|현금/.test(memo)) {
    for (const pattern of protect.protect) {
      memo = memo.replace(pattern, (all, ...rest) => {
        const offset = rest[rest.length - 2], whole = rest[rest.length - 1];
        // 카드사 이름이 붙은 카드(‘신한카드 지갑’)는 결제수단 판정이 카드사 이름으로 읽으므로 가리지 않는다.
        if (all === "카드" && protect.brand.test(whole.slice(0, offset))) return all;
        return all.replace(/신용|체크|현금|카드/g, (word) => word.charAt(0) + mark + word.slice(1));
      });
    }
  }
  // 확인된 결제 표현은 첫 금액 뒤에 올 때만 통째로 지운다(금액 앞의 낱말은 운영 그대로). 그 밖의 문장은 아래 운영 길(tidy)이 그대로 다룬다.
  const tail = paymentMethod === "계좌이체" ? patterns.accountTail : paymentMethod === "카드" ? patterns.cardTail : null;
  const amountAt = tail && amountRaw ? memo.indexOf(amountRaw) : -1;
  const cut = amountAt + (amountRaw ? amountRaw.length : 0);
  const tailMemo = amountAt >= 0 ? memo.slice(0, cut) + memo.slice(cut).replace(tail, keep) : memo;
  const said = "이야|야|이다|이네요?|네요|이었어요?|였어요?|이었음|였음|이었다|였다|이었네요?|였네요?|이더라|더라";
  const amountPattern = !amountRaw ? null : !/[이야네요임입쯤가씩예였더]/.test(memo) ? new RegExp(patterns.escape(amountRaw), "g") : new RegExp(patterns.escape(amountRaw) + "(?:\\s*(?:이요|요|이에요|예요|입니다|임|쯤|가량|씩)(?=\\s|$)|(?:" + said + ")(?=\\s|$)|\\s*(?:" + said + "|네)(?=\\s*$))?", "g");
  const cleanBase = (text) => {
    let out = text;
    // V22.9.185: 금액 글자가 더 긴 수의 한 부분이면 그 수는 자르지 않는다(‘월세 500000이고 관리비 50000’ 의 메모가 ‘월세 0이고 관리비’ 였다).
    if (amountPattern) out = out.replace(amountPattern, (all, at, whole) => (/\d/.test(whole[at - 1] || "") || (/\d$/.test(all) && /\d/.test(whole[at + all.length] || "")) ? all : " "));
    if (/수입으로|지출로/.test(out)) out = out.replace(/(^|\s)(?:수입으로|지출로)(?:\s*(?:적|기록|넣|저장|등록|입력|처리|잡|해\s?[줘주줄])[가-힣]*(?:\s?(?:줘|주세요)[가-힣]*)?)?\s*[.!~]*$/, "$1 ");
    if (/줘|주세요|줄래|주라|둬|놔|할[게께]|부탁/.test(out)) out = out.replace(/(^|\s)(?:가계부에\s?)?(?:(?:기록|저장|입력|등록|추가|메모)\s?(?:좀\s?)?(?:해\s?(?:줘|주세요|줄래|주라|둬|놔)|할[게께]|부탁(?:해|드려|합니다|드립니다)?)|(?:좀\s?)?(?:적어|넣어|써)\s?(?:줘|주세요|줄래|주라|둬|놔))(?:요|라)?\s*[.!~]*$/, "$1 ")
      .replace(/^\s*(?:가계부에\s?)?(?:(?:기록|저장|입력|추가)\s?(?:좀\s?)?해\s?|(?:좀\s?)?적어\s?)(?:줘|주세요)요?\s+(?=\S)/, " ");
    for (const pattern of patterns.fixed) out = out.replace(pattern, " ");
    return out;
  };
  const tidy = (text) => {
    let memo = text;
    if (paymentMethod) {
      const pay = inputPaymentPatterns();
      const token = patterns.escape(paymentMethod);
      if (memo.includes("머니")) memo = memo.replace(/페이\s?머니(?=$|[^가-힣]|로|에서)/g, "페이"); // V22.9.185: ‘카카오페이머니’·‘쿠페이 머니’ 도 그 이름이다(메모에 ‘머니’ 만 남았다).
      for (const [pattern, name] of pay.named) if (name === paymentMethod) memo = memo.replace(pattern, " ");
      if (patterns.commandWords.includes(paymentMethod)) memo = memo.replace(new RegExp("(^|\\s)" + token + "(?=\\s|\\d|$)", "g"), " ");
      else if (patterns.anywhere.test(paymentMethod)) {
        const core = token.replace(/(카드|페이)$/, "\\s*$1");
        memo = /카드$/.test(paymentMethod) ? memo.replace(patterns.withNames(core, "gi"), keep) : memo.replace(new RegExp(core, "gi"), " ");
      } else {
        const core = token + pay.end;
        memo = /카드$/.test(paymentMethod) ? memo.replace(patterns.withNames(core, "gi"), keep) : memo.replace(new RegExp(core, "gi"), " ");
      }
    }

    memo = memo
      .replace(/20\d{2}[.\-/년\s]+\d{1,2}[.\-/월\s]+\d{1,2}일?/g, " ")
      .replace(/(^|\s)20(\d{2})(\d{2})(\d{2})(?=\s|$)/g, (all, before, y, m, d) => { const dt = new Date(Date.UTC(2000 + Number(y), Number(m) - 1, Number(d))); return dt.getUTCMonth() === Number(m) - 1 && dt.getUTCDate() === Number(d) ? keep(all, before) : all; })
      .replace(/(^|\s)(?:지금|방금|모레)(?=(?:아침|점심|저녁|밤|새벽|오전|오후)?(?:\s|$))/g, keep)
      .replace(patterns.weekday, keep)
      .replace(/(?:지지난|저저번|지난|저번)\s*달\s*\d{1,2}일?/g, " ")
      .replace(/(?:이번\s*달|이달)\s*\d{1,2}일?/g, " ")
      .replace(/(?:다음\s*달|담달)\s*\d{1,2}일?/g, " ")
      .replace(/(?:^|\s)(?:\d{1,2}|한|두|세|네|일|이|삼|사)\s*(?:일|주일|주|달|개월)\s*[전후](?=\s|$)/g, " ")
      .replace(/(?:^|\s)(?:하루|이틀|사흘|나흘|닷새|엿새|이레|열흘|보름)\s*[전후](?=\s|$)/g, " ")
      .replace(/(^|[^주연])(?:(?:지지난|저저번|지난|저번|이번|다음)\s*달|이달|담달)?\s*말일(?!정(?![산기])|당(?!일))/g, "$1 ")
      .replace(/(?:재작년|작년|지난\s*해|올해|금년|내년|다음\s*해)\s*(?=\d{1,2}\s*(?:월|[./]))/g, " ")
      .replace(/\d{1,2}\s*월\s*\d{1,2}일?/g, " ")
      .replace(/\d{1,2}[.\/]\d{1,2}(?:일(?=\s|$)|(?!\d|[A-Za-z]|인치|리터|인분|단계|시간|킬로|키로|그램|미터|센티|마리|[평배도근병잔개줄판통](?=\s|$)))/g, " ")
      .replace(/(^|\s)(?:0?[1-9]|1[0-2])-(?:0?[1-9]|[12]\d|3[01])일?(?=\s|$)/g, "$1 ")
      .replace(/(?:^|\s)\d{1,2}일(?:\s|$)/g, " ")
      .replace(patterns.cardName, keep)
      .replace(patterns.paymentWord, " ")
      .replace(/([가-힣A-Za-z0-9]{2,})(에서|으로|에게|한테)(?=\s|$)/g, "$1 ")
      .replace(/([가-힣]{2,})([썼썻냈샀했])(?:어요?|습니다|음|다)(?=\s|$)/g, (all, head, verb) => (verb === "냈" && /[보끝혼지해떼꺼]$/.test(head) ? all : head + " "))
      .replace(/(?:^|\s)(에서|으로|에게|한테|로|에|을|를|은|는|이|가|[썼썻냈샀했](?:어요?|습니다|음|다)|씀|냄|삼|함|(?:사용|결제|구매|납부|송금|이체|지출)함?)(?=\s|$)/g, " ")
      .replace(/(?:^|\s)(?:원|정도|어치|짜리)(?=\s|$)/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^[→⇒]$/, "→").replace(/^(?!→$)(?:[.,;:·~+\-–—ㅡ→⇒=]+(?:\s+|$))+|(?:\s+[.,;:·~…\-–—ㅡ→⇒=]+)+$/g, "")
      .replace(/([가-힣]값)(?:이|은)$/, "$1")
      .split(mark).join("");
    return memo;
  };
  // 운영 길의 메모(before)와 확인된 결제 표현을 지운 메모(whole)가 다른 것은 그 표현 자리뿐이다. 지워서 메모가 비면 운영 메모를 쓴다.
  const before = cleanBase(memo);
  const whole = tailMemo !== memo ? cleanBase(tailMemo) : before;
  memo = tidy(whole);
  if (!memo && whole !== before) memo = tidy(before);

  if (!memo) memo = category || (type === "income" ? "기타수입" : "기타지출");
  return memo.slice(0, 160);
}
// @build:exports-start
export {
  cleanInputMemo, detectInputPayment, foldInputWidth, foreignCurrencyAmountIn, inferInputCategory,
  inputPaymentNameIn, inputPaymentPatterns, joinSpacedKoreanAmount, normalizeInputText,
};
// @build:exports-end
