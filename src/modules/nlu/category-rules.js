// @build:imports-start
import { cleanInputMemo, inferInputCategory } from "../client/shared-input-nlu.js";
import { detectType, normalizeText } from "./amount-parser.js";
// @build:imports-end

const CATEGORY_RULES = [
  // 수입 5(+기타수입 폴백) — recommendCategory 에는 "용돈"이 없었다. 갈래가 나뉜 게 아니라
  // 그냥 빠진 것이라 되살린다.
  { name: "급여", type: "income", weight: 100, words: ["급여","월급","상여","상여금","보너스","성과급","수당","연봉","알바비","일당"] },
  { name: "용돈", type: "income", weight: 92, words: ["용돈","축하금","받은돈"] },
  { name: "환급", type: "income", weight: 90, words: ["환급","캐시백","환불","돌려받","돌려","정산받","반환"] },
  { name: "이자배당", type: "income", weight: 88, words: ["이자","배당","예금이자","주식배당"] },
  { name: "부업/매출", type: "income", weight: 70, words: ["부업","부수입","매출","판매","수익","원고료","강의료"] },

  // 지출 32 — 30개 체계 + DEFAULT_CATEGORIES 에 이미 있는데 규칙이 없어 손으로만
  // 넣을 수 있던 둘(저축/투자·대출/이자)을 채웠다. 없으면 "적금 50만"이 기타지출로 간다.
  //
  // 무게는 "겹칠 때 누가 이기는가"다. 좁은 분류가 넓은 분류보다 높다 —
  // "쿠팡이츠"는 쇼핑(쿠팡)이 아니라 배달이어야 하고, "자동차보험"은 차량관리가
  // 아니라 보험이어야 한다.
  //
  // V22.9.76 감사 A-10: except 는 그 규칙의 낱말을 덮으면 무효로 만드는 말이다(스마트폰의 "마트", 농협카드의 "농협").
  // 다른 규칙의 더 긴 낱말이 덮는 경우(수술의 "술")는 inferCategory 가 따로 거른다 — except 에 적지 않는다.
  // V22.9.80 T-16: 낱말 속 분류 낱말이 남아 가스레인지·전기밥솥이 공과금, 주식회사가 저축/투자, 시장조사가 장보기, 아이유가 육아/자녀,
  // 카페인이 카페/간식이었다. 물건·회사·사람 이름인 말을 except 에 더했다(같은 무리의 수도권·수도꼭지·부탄가스·아이언·카페트 등도 함께).
  // 전기밥솥은 공과금을 막고 나면 ‘밥’으로 외식이 되므로 밥솥도 막는다. 결제수단 말 ‘카페이’(카카오페이)도 카페/간식을 정하지 않는다
  // ("점심 9000 카페이"는 외식).
  // 진짜 낱말(가스비·전기요금·전기세·도시가스·주식·시장·전통시장·아이 장난감·카페)은 except 에 들지 않아 예전처럼 분류한다. 전기자동차는
  // 전기차와 같이 주유/충전의 낱말이다(더 긴 낱말이라 공과금의 ‘전기’를 덮는다).
// V22.9.95 R-16: 물건 이름 속 분류 낱말을 막는다 — 운동화(운동), 충전기(공과금의 ‘전기’: ‘충전기 15000’·‘휴대폰 충전기’ 가 공과금이었다),
// 참기름·들기름(주유/충전의 ‘기름’), 버스킹(교통의 ‘버스’). 막은 뒤 다른 낱말이 없으면 기타지출이다(대신 들어갈 낱말은 이 판에서 더하지 않는다).
  { name: "주거/월세", type: "expense", weight: 100, words: ["월세","전세","전월세","임대료","집세","주택","원룸","부동산"] },
  { name: "관리비", type: "expense", weight: 99, words: ["관리비","아파트관리"] },
  { name: "대출/이자", type: "expense", weight: 98, words: ["대출","대출이자","원리금","상환","할부이자"] },
  { name: "저축/투자", type: "expense", weight: 97, words: ["저축","적금","예금","투자","주식","펀드","연금","청약"], except: ["주식회사"] },
  { name: "공과금", type: "expense", weight: 96, words: ["공과금","전기","전기세","가스","가스비","수도","수도세","도시가스"], except: ["가스레인지","가스렌지","가스버너","가스라이터","부탄가스","전기밥솥","전기장판","전기포트","전기레인지","전기매트","전기히터","전기난로","전기면도기","전기자전거","전기주전자","전기담요","전기그릴","전기오븐","전기톱","전기드릴","전기용품","전기제품","수도권","수도꼭지","충전기"] },
  { name: "통신비", type: "expense", weight: 95, words: ["통신","통신비","핸드폰","휴대폰","휴대전화","인터넷","와이파이","알뜰폰","유플러스","lg유플러스"], exact: ["kt","skt"] },
  { name: "보험", type: "expense", weight: 94, words: ["보험","보험료","실비","암보험","화재보험","자동차보험"] },
  { name: "약국", type: "expense", weight: 92, words: ["약국","약값","의약품","처방","영양제","비타민"] },
  { name: "의료/병원", type: "expense", weight: 90, words: ["병원","의원","치과","안과","내과","피부과","한의원","소아과","진료","검진","의료","렌즈","콘택트","수술","정형외과","산부인과","이비인후과","비뇨기과","신경외과","정신과"] },
  { name: "차량관리", type: "expense", weight: 89, words: ["세차","정비","엔진오일","타이어","주차","주차비","하이패스","톨비","카센터","대리운전","톨게이트","통행료","차량수리","차수리"] },
  { name: "주유/충전", type: "expense", weight: 88, words: ["주유","휘발유","경유","기름","충전소","전기차충전","전기차","전기자동차"], exact: ["ev"], except: ["참기름","들기름"] },
  { name: "택시", type: "expense", weight: 87, words: ["택시","카카오t","타다"] },
  { name: "교통", type: "expense", weight: 86, words: ["교통","버스","지하철","기차","ktx","srt","티머니","캐시비","따릉이","킥보드","쏘카","그린카","렌트카","렌터카"], except: ["그린카드","그린카페","그린카레","렌트카페","렌터카페","버스킹"] },
  { name: "구독", type: "expense", weight: 85, words: ["구독","넷플릭스","유튜브","유튜브고급","멤버십","멜론","디즈니","쿠팡와우","스포티파이","왓챠","티빙","웨이브","애플뮤직","클라우드"] },
  { name: "배달", type: "expense", weight: 84, words: ["배달","배민","요기요","쿠팡이츠"] },
  { name: "편의점", type: "expense", weight: 83, words: ["편의점","gs25","세븐일레븐","이마트24"], exact: ["cu"] },
  { name: "장보기", type: "expense", weight: 82, words: ["마트","이마트","홈플러스","롯데마트","코스트코","트레이더스","시장","농협","장보기","슈퍼","마켓","식료품","식자재","식재료","쌀","시리얼","반찬","김자반","계란값","우유값","과일값","야채값","과일가게","야채가게","컬리","쓱배송","ssg닷컴"], exact: ["계란","달걀","우유","과일","채소","야채","ssg"], except: ["우유 라떼","스마트","농협카드","농협체크","농협은행","농협계좌","농협통장","농협페이","시장조사"] },
  { name: "카페/간식", type: "expense", weight: 80, words: ["커피","카페","스타벅스","스벅","이디야","투썸","메가커피","컴포즈","빽다방","간식","빵","디저트","베이커리","과자","아이스크림","마시멜로우","초콜릿","젤리","아메리카노","라떼","공차","배스킨라빈스","베스킨라빈스","파리바게뜨","파리바게트","뚜레쥬르","던킨","도넛","도너츠","케이크","케익","마카롱","음료","탕후루","두쫀쿠","호떡","젤라또","버블티","스무디","베이글"], except: ["카페인","카페트","카페이","공차기"], tail: ["빙수","와플"] },
  { name: "외식", type: "expense", weight: 78, words: ["외식","식당","점심","저녁","아침","밥","식사","김밥","라면","치킨","피자","햄버거","버거","맥도날드","국밥","분식","고기","회식","음식","술","맥주","소주","와인","쌀국수","삼겹살","갈비","곱창","막창","족발","보쌈","롯데리아","kfc","파스타","스테이크","돈까스","돈가스","라멘","우동","설렁탕","순대국","순댓국","찌개","냉면","칼국수","짜장","짬뽕","탕수육","마라탕","떡볶이","샐러드","샌드위치","서브웨이","도시락","브런치","뷔페","호프","야식","고깃집","마라샹궈","포케","분짜","오마카세","찜닭","감자탕","해장국","곰탕"], exact: ["순대","타코"], except: ["기술","예술","마술","무술","학술","술래","밥솥","호프만","라멘트"], tail: ["훠궈","샤브샤브"] },
  { name: "육아/자녀", type: "expense", weight: 76, words: ["육아","어린이집","유치원","기저귀","분유","장난감","아이","키즈","학습지","어린이","아동","유아","아기","이유식"], except: ["아이패드","아이폰","아이맥","아이템","아이디","아이돌","아이스","아이섀도","아이라이너","아이크림","아이브로우","아이코스","아이허브","아이유","아이언","아이마스크","아이라인"] },
  { name: "교육/학습", type: "expense", weight: 75, words: ["교육","학원","수업","수강","강의","교재","학교","인강","문제집","자격증","등록금","공부","과외","학비","시험","토익","응시료"], except: ["시험관"] },
  { name: "도서", type: "expense", weight: 74, words: ["책","도서","서점","교보","알라딘","예스24","서적"], except: ["책상"] },
  { name: "생활용품", type: "expense", weight: 72, words: ["생활용품","다이소","문구","세제","휴지","샴푸","풋샴푸","린스","비누","치약","칫솔","청소","주방","소모품","건전지","수납","온열안대","안대","식기","화장지","생필품","수건","쓰레기봉투","종량제","이케아","오늘의집","가구점","가구매장","침대","소파","이불","가전제품","가전매장","냉장고","세탁"], exact: ["가구","가전"], except: ["청소년"] },
  { name: "의류/잡화", type: "expense", weight: 71, words: ["옷","의류","신발","가방","잡화","패션","지갑","안경","손목시계","벽시계","탁상시계","시계줄","수선"], exact: ["시계"], except: ["수선화"] },
  { name: "미용", type: "expense", weight: 70, words: ["미용","미용실","헤어","커트","염색","네일","피부관리","마사지","화장품","올리브영","파마","왁싱"], except: ["파마산","파마늘"] },
  { name: "쇼핑", type: "expense", weight: 68, words: ["쇼핑","쿠팡","네이버쇼핑","11번가","g마켓","옥션","무신사","구매","샀","주문","택배","위메프","티몬","알리익스프레스","테무","지그재그","에이블리","지마켓","백화점","아울렛","노트북","태블릿","아이패드","이어폰","에어팟"], exact: ["알리"] },
  { name: "운동", type: "expense", weight: 66, words: ["헬스","운동","필라테스","요가","골프","수영"], except: ["운동화"] },
  { name: "여행", type: "expense", weight: 65, words: ["여행","호텔","숙박","항공","리조트","펜션","캠핑","숙소","에어비앤비","비행기"] },
  { name: "문화/여가", type: "expense", weight: 64, words: ["영화","공연","전시","게임","노래방","취미","놀이","콘서트","미술","cgv","롯데시네마","메가박스","뮤지컬","pc방","피시방","볼링","당구"], except: ["에이전시"] },
  { name: "경조사/선물", type: "expense", weight: 63, words: ["축의금","부의금","조의금","경조사","선물","생일","명절","용돈드림","화환","꽃다발","꽃집","꽃바구니","기부금","후원","세뱃돈"], exact: ["꽃","기부"], except: ["오후원"] },
  { name: "반려동물", type: "expense", weight: 62, words: ["강아지","고양이","반려","사료","동물병원","애견","애묘","배변패드","펫"], except: ["카펫"] },
  { name: "세금/수수료", type: "expense", weight: 58, words: ["세금","자동차세","재산세","종부세","부가세","수수료","과태료","벌금"] },
];

// V22.9.165 W1(AGY A2-3·A2-4·A2-5 = V164:F-24): 흔한 지출 낱말의 빈 곳을 채운다(review-artifacts agy-review-2026-12-07 a-category 보고서 5절 초안).
// 한 줄 = 지출 분류 하나에 더하는 낱말. words = 글 속 어디서든, exact = 앞뒤가 글자·숫자가 아닐 때만, except = 그 분류의 낱말을 덮으면 막는 말.
// 낱말을 더하려면 그 분류 줄에 넣거나 줄을 하나 더한다(없는 분류 이름이면 아래에서 멈춘다). 아래 돌림이 위 표에 이어 붙이므로 화면 자산(ab-category-rules)도 같은 표를 받는다.
// 넣지 않은 것(결정 대기 — 지금 동작 그대로): exact ‘pt’(‘PT 자료 출력’ 이 운동), 회비·모임비·동호회비, 가족·부모님 용돈, 차·집 계약금·잔금·카드값·이체, ‘삼김’.
// 담배는 편의점이다(사용자 결정 12-08 — 결정 대기에서 뺐다). 부분 일치라 담배값·전자담배도 편의점이고, 사이시옷 꼴(담뱃값·담뱃갑)은 따로 적는다.
// 다른 분류 낱말이 함께 있으면 따로 차례를 두지 않고 아래 점수 규칙 그대로다.
// 한 글자 말과 다른 뜻이 흔한 말(된장·간장·두부·양파·감자·당근·요금·케이블·클로드)도 words 에 넣지 않는다. 짧은 말은 exact 로만 넣는다(아아·핫바·베라·한솥·육회·
// 죽·사과·반지·피방 — ‘아아악’·‘핫바디’·‘베라크루즈’·‘체육회비’·‘죽전역’·‘사과문’·‘반지하’ 는 그 분류가 아니다). 저금은 ‘저금리’·‘저금통’(산 물건일 수도 있다) 을 막는다(except).
// 두 뜻이 흔한 말(물·충전·사진·오토바이·차)과 장난말은 넣지 않는다.
// 막혀 있던 물건 이름이 제 분류로 간다: 운동화(운동 except) = 의류/잡화, 참기름·들기름(주유/충전 except) = 장보기, 충전기(공과금 except) = 생활용품(‘휴대폰 충전기’ 는 통신비 그대로).
// 낱말 속 낱말은 더 긴 낱말이 덮는다: 키즈카페 = 육아/자녀, 애견카페·애견미용 = 반려동물, 스터디카페 = 교육/학습, 당근마켓 = 쇼핑, 하이마트 = 생활용품, 연금복권 = 문화/여가
// (연금복권은 저축/투자 except 로도 막는다). 바지락은 의류/잡화의 ‘바지’ 가 아니다(except).
const CATEGORY_WORDS_V229165 = [
  ["편의점", { words: ["씨유", "미니스톱", "담배", "담뱃값", "담뱃갑"] }],
  ["배달", { words: ["땡겨요"] }],
  ["카페/간식", { words: ["할리스", "폴바셋", "블루보틀", "엔제리너스", "탐앤탐스", "더벤티", "설빙", "크로플", "카스테라", "빼빼로"], exact: ["아아", "핫바", "베라"] }],
  ["외식", { words: ["교촌", "굽네", "푸라닭", "맘스터치", "써브웨이", "본죽", "스시", "닭발", "포장마차", "포차", "횟집", "백반", "닭강정", "국수", "엽떡", "바베큐", "바비큐"], exact: ["bhc", "bbq", "한솥", "육회", "죽"] }],
  ["장보기", { words: ["노브랜드", "정육점", "식용유", "참기름", "들기름", "올리브유", "계란한판", "달걀한판", "대파", "생수", "밀가루", "바나나"], exact: ["사과"] }],
  ["통신비", { words: ["kt요금", "요금제", "sk텔레콤"] }],
  ["구독", { words: ["챗지피티", "챗gpt", "chatgpt", "쿠팡플레이", "네이버플러스", "밀리의서재"], exact: ["gpt"] }],
  ["의료/병원", { words: ["물리치료", "도수치료", "응급실", "외과", "의학과"] }],
  ["약국", { words: ["감기약", "두통약", "진통제", "소화제", "해열제", "파스", "연고", "안약", "관장약", "피임약"] }],
  ["차량관리", { words: ["요소수", "워셔액", "자동차검사", "차량검사", "차량관리"] }],
  ["생활용품", { words: ["충전기", "멀티탭", "전구", "형광등", "하이마트", "전자랜드", "콘돔", "핫팩"] }],
  ["의류/잡화", { words: ["운동화", "구두", "슬리퍼", "티셔츠", "청바지", "바지", "패딩", "양말", "속옷", "유니클로"], exact: ["반지"], except: ["바지락"] }],
  ["미용", { words: ["바버샵", "이발", "속눈썹"] }],
  ["운동", { words: ["크로스핏", "클라이밍", "테니스", "배드민턴", "탁구", "스쿼시", "주짓수", "복싱", "피트니스"] }],
  ["문화/여가", { words: ["방탈출", "보드게임카페", "만화카페", "복권", "로또", "연금복권", "찜질방", "사우나", "피씨방", "인형뽑기", "로벅스", "로블록스", "문화생활"], exact: ["피방"] }],
  ["교육/학습", { words: ["스터디카페", "독서실"] }],
  ["육아/자녀", { words: ["키즈카페"] }],
  ["반려동물", { words: ["애견카페", "애견미용", "애견호텔", "펫카페", "펫샵"] }],
  ["쇼핑", { words: ["당근마켓", "번개장터", "중고나라", "키보드"] }],
  ["경조사/선물", { words: ["돌잔치", "답례품", "부조금"] }],
  ["저축/투자", { words: ["저금"], except: ["연금복권", "저금리", "저금통"] }],
  ["주거/월세", { words: ["주거비"] }],
];
for (const [name, add] of CATEGORY_WORDS_V229165) {
  const rule = CATEGORY_RULES.find((item) => item.type === "expense" && item.name === name);
  if (!rule) throw new Error(`category word table: unknown expense rule ${name}`);
  for (const field of ["words", "exact", "except"]) {
    const extra = (add[field] || []).filter((word) => !(rule[field] || []).includes(word));
    if (extra.length) rule[field] = [...(rule[field] || []), ...extra];
  }
}

// 개편 전 규칙이 만들던 넓은 이름들. 이미 저장된 기록에 남아 있으므로 화면에서
// 사라지면 안 되고, 새로 만들어지지도 않아야 한다. 어느 갈래로 나뉘었는지 적어 둔다.
// (V22.9.165: 규칙 표는 여전히 이 이름들을 만들지 않는다. 화면 기본 분류에 있는 ‘식비’ 는 사람이 메모로 그 이름만 보냈을 때만 그 분류다 — categoryNameFromMemoV229165.)
const LEGACY_CATEGORY_SPLITS = Object.freeze({
  "식비": ["외식", "배달", "편의점"],
  "교통/차량": ["교통", "택시", "주유/충전", "차량관리"],
  "주거/관리": ["주거/월세", "관리비"],
  "공과금/통신": ["공과금", "통신비"],
  "의료/건강": ["의료/병원", "약국"],
});

// V22.9.6: 같은 질문에 같은 답을 하게 만드는 정본.
//
// 이 앱은 "무엇으로 분류할까"와 "수입인가 지출인가"를 **세 곳에서 따로** 판단하고
// 있었다. 세 곳의 규칙이 서로 달랐다는 것을 세어서 확인했다:
//
//   서버 CATEGORY_RULES        분류 23개 · 키워드 280개   ← 가장 많이 자란 쪽
//   홈 인라인 quickRules       분류 15개 · 키워드 141개
//   mobileUiUxClientMain       분류 11개 · 키워드  79개
//
// 그래서 "한의원 30000" 을 카카오톡으로 보내면 의료/건강, 홈 빠른입력에 치면
// 기타지출이었다. 같은 앱이 같은 문장에 다른 답을 했다. 홈에만 있던 "부수입" 은
// 서버가 모르는 분류라 저장하면 이름이 그대로 굳었다.
//
// 규칙을 늘린 사람이 잘못한 게 아니다 — 늘릴 곳이 셋인 구조가 문제였다. 정본을
// 하나 두고 클라이언트는 그것을 **읽기만** 한다. 아래 자산이 그 전달 통로다.
const AB_TYPE_HINTS = Object.freeze({
  income: "수입|입금|급여|월급|상여|보너스|용돈\\s*받|받았|환급\\s*받|환불(?!\\s*수수료)|이자|배당|매출|정산\\s*받|돌려받|들어왔|들어옴|입금됨",
  expense: "지출|사용|결제|구매|썼|썻|샀|냈|납부|출금|자동이체|송금|카드|현금|삼성페이|카카오페이|토스|계좌이체|빠져나감|빠져나갔|나감",
  incomeCategory: "급여|월급|상여|보너스|수당|용돈|환급|캐시백|이자|배당|정산금|부업|알바비|매출",
});

// 1년 캐시되는 불변 자산. 홈 HTML 안에 규칙을 인라인으로 싣던 2,248 B 가 여기로
// 옮겨오고, 규칙이 자라도 홈 HTML 은 더 이상 무거워지지 않는다. 규칙을 바꾸면 주소를 올린다(V22.9.80 T-16: v22976 → v22980,
// 옛 주소는 AB_HISTORICAL_RUNTIME_ASSETS 의 옛 바이트). V22.9.95 R-16: 예외 낱말을 더해 v22993 → v22995.
// V22.9.162: 음식 낱말(외식 10·순대·타코(exact — 순대국 속 순대·타코미터 속 타코는 세지 않는다)·카페/간식 9)과 카페/간식 예외(빙수기·와플기·와플메이커)를 더해 v22995 → v229162.
// Codex 처음 검토(P1): 새 낱말이 기구·옷감 낱말 속에서 맞았다(타코미터 = 외식, 와플팬·빙수 기계 = 카페/간식). 타코는 정확히 ‘타코’ 일 때만(exact — 타코야끼·
// 타코벨도 앞 판처럼 기타지출, 고친 분류는 키워드로 기억된다 ③), 와플·빙수는 기구(팬·기계·메이커·머신·틀·그릇)와 옷감(니트·셔츠·이불·담요·수건·원단) 예외,
// 훠궈·샤브샤브는 냄비 예외를 더했다(띄어 쓴 꼴은 한 칸 — 분류기가 띄어쓰기를 한 칸으로 줄인다). 이 주소는 아직 운영에 나간 적이 없어 그대로 둔다.
// Codex 재검토(P1-6): 예외 낱말을 더하는 길은 끝이 없다(와플 가디건·빙수 접시·와플 제조기가 또 나왔다). 1차 고침의 기구·옷감·냄비 예외를 모두 빼고, 위험한 네
// 낱말(빙수·와플·훠궈·샤브샤브)은 words 가 아니라 tail 에 둔다 — 메모(금액·날짜·결제수단 말을 뺀 것)가 띄어쓰기 없는 한 낱말이고 그 말로 끝날 때만 그 분류다
// (팥빙수·망고빙수·벨기에와플·마라훠궈·샤브샤브 = 그 분류, 와플팬·빙수기·와플 제조기·빙수 접시·와플 가디건·훠궈 냄비 = 기타지출 + 분류 단추). 판정은 서버
// 분류기(inferCategoryFromMemoV229162 — 카카오 저장·웹 분류 요청·웹 저장·가져오기·키워드 기억의 판정)만 한다. 화면의 공유 분류기(inferInputCategory — 이미
// 운영에 나간 1년 캐시 홈 스크립트에도 들어 있다)는 바꾸지 않아 tail 을 읽지 않는다: 그 화면의 임시 분류가 잠깐 기타지출이고, 빠른 입력은 서버 분류 요청 답으로,
// 다른 화면은 저장 때 서버 분류로 바뀐다. 타코는 그대로 exact(정확히 ‘타코’ 일 때만). 이 주소는 아직 운영에 나간 적이 없어 그대로 둔다(바이트만 바뀐다).
// 이미 있는 낱말이 받는 말(초밥=밥·닭갈비=갈비·부대찌개=찌개·붕어빵=빵)은 더하지 않았다. 한 글자 말은 넣지 않는다.
// V22.9.165 W1: 낱말 표(CATEGORY_WORDS_V229165)를 더해 v229162 → v229165. 옛 주소(운영 V22.9.162~164)의 바이트는 AB_HISTORICAL_RUNTIME_ASSETS 에 남아 그대로 내려간다.
const AB_CATEGORY_RULES_ASSET_PATH = "/assets/ab-category-rules-v229165.js";
const AB_CATEGORY_RULES_SCRIPT_TAG = `<script src="${AB_CATEGORY_RULES_ASSET_PATH}"></script>`;
function abCategoryRulesJsAsset() {
  return `window.AB_CATEGORY_RULES=${JSON.stringify(CATEGORY_RULES)};window.AB_TYPE_HINTS=${JSON.stringify(AB_TYPE_HINTS)};`;
}

function normalizeCategoryName(value, type) {
  const raw = normalizeText(value);
  if (!raw) return "";
  const inferred = inferCategory(raw, type || detectType(raw));
  if (!/^기타/.test(inferred)) return inferred;
  return raw.slice(0, 40);
}

// V22.9.79: 분류 판정의 본문은 화면 빠른 입력과 함께 쓰는 공유 함수(client/shared-input-nlu.js inferInputCategory)로 옮겼다(V44 A-10).
// 영문 키워드(cu·gs25·ktx·srt·ev·kt·skt)는 사람이 대문자로도 쓰므로 들어온 글도 소문자로 낮춰 비교한다 — 한글은 영향이 없다.
function inferCategory(text, type) {
  return inferInputCategory(normalizeText(text).toLowerCase(), type, CATEGORY_RULES);
}

// V22.9.162(Codex 재검토 P1-6): 기본 규칙이 기타지출(기타수입)을 낼 때만, 메모(부르는 쪽이 금액·날짜·결제수단 말을 뺀 것 — 문자열 또는 그것을 돌려주는 함수,
// 필요할 때만 부른다)가 띄어쓰기 없는 한 낱말이고 그 구분 규칙의 tail 낱말로 끝나면 그 규칙의 분류다. 다른 규칙이 이미 맞았으면 그대로다(‘카페 와플’ = 카페).
// 길이 상한(CATEGORY_TAIL_SOURCE_MAX_V229162): 메모 다듬기·글 다듬기는 긴 글에서 길이의 제곱으로 느려진다(같은 글자 10만 자 = 6초 남짓). 가져오기는 메모 칸이
// 5 MiB 까지 들어와 메모를 다듬기만 해도 몇 시간이 걸렸다(그 줄은 메모 160자 상한으로 어차피 거절된다). 한 낱말 메모는 이보다 훨씬 짧으므로, 상한을 넘는 글은
// 다듬지 않고 기본 규칙 답 그대로다 — 함수로 메모를 넘기는 곳(가져오기·웹 분류)은 다듬기 전에 원본 길이를 같은 상한으로 본다.
// V22.9.165 W2(AGY A2-1, 보고서 3절 안 B): 기본 규칙이 기타일 때 다듬은 메모로 한 번 더 본다(끝말 tail 보다 먼저). ‘CU에서 4500’·‘알리에서 12000’·‘우유2800원’ 은
// exact 낱말(cu·알리·우유)에 조사·숫자가 붙어 원문에서 맞지 않았다 — 메모 ‘CU’·‘알리’·‘우유’ 에서는 낱말로 맞는다. 메모로 다시 본 분류는 그 분류의 exact 낱말이
// 원문에 있는데 붙은 말 때문에 맞지 않았고 메모에서는 낱말로 맞을 때만 받는다(inferCategoryFromCleanMemoV229165). 메모는 결제수단 말을 떼고 남은 글이라 막아 둔(except)
// 낱말을 되살릴 수 있기 때문이다 — ‘9000 농협체크’ 의 메모 ‘농협’ 이 장보기가 된다(V22.9.80 T-18 이 막은 결함). 공용 분류기(inferInputCategory — 화면 1년 캐시 자산과
// 카카오 해석이 함께 쓴다)의 exact 뒤 조사 허용(안 B′)은 하지 않는다. 이 길은 서버 분류기라 카카오 저장·웹 분류 요청·웹 저장·가져오기·키워드 기억에 함께 걸린다.
const CATEGORY_EXACT_EDGE_V229165 = /[a-z0-9가-힣]/;
function categoryExactWordAtEdgeV229165(text, word) {
  for (let at = text.indexOf(word), seen = 0; at >= 0 && seen < 64; at = text.indexOf(word, at + 1), seen += 1) {
    const end = at + word.length;
    if ((at === 0 || !CATEGORY_EXACT_EDGE_V229165.test(text[at - 1])) && (end === text.length || !CATEGORY_EXACT_EDGE_V229165.test(text[end]))) return true;
  }
  return false;
}
function inferCategoryFromCleanMemoV229165(raw, type, memoWord) {
  const again = inferInputCategory(memoWord, type, CATEGORY_RULES);
  if (/^기타/.test(again)) return "";
  const rule = CATEGORY_RULES.find((item) => item.type === type && item.name === again);
  const rescued = (rule?.exact || []).some((word) => word && raw.includes(word) && !categoryExactWordAtEdgeV229165(raw, word) && categoryExactWordAtEdgeV229165(memoWord, word));
  return rescued ? again : "";
}
const CATEGORY_TAIL_SOURCE_MAX_V229162 = 200;
// V22.9.165 W1(분류 이름을 그대로 보낸 기록 — ‘식비 12000’·‘건강 10000’·‘차량관리 10000’·‘문화 10000’): 기본 규칙이 기타이고 다듬은 메모가 지출 분류 이름 하나
// (또는 빗금 앞뒤 낱말 하나)와 똑같을 때만 그 분류다. 이름은 규칙 표의 지출 분류 이름 + 규칙이 없는 기본 분류(CATEGORY_NAME_ONLY_V229165 — 화면 기본 분류 목록의
// 식비·건강)다. 메모가 그 이름 한 낱말일 때만 보므로 긴 문장의 분류는 바뀌지 않는다(‘식비 모임 12000’ = 기타지출 그대로 — 메모 다듬기가 빼는 말(결제수단·날짜·정산 따위)만 남은 ‘식비 카드 12000’ 은 식비). 식비는 규칙 표가 만들지 않는 묶음 이름
// 그대로다(LEGACY_CATEGORY_SPLITS — ‘점심’ 은 외식) — 사람이 분류 이름을 말했을 때만 그 이름이다. 넣지 않는 낱말(CATEGORY_NAME_SKIP_V229165): 충전(교통카드·휴대폰·
// 전기차 — 두 뜻), 이자(받은 이자·낸 이자 — 구분이 갈린다). 가족/용돈은 결정 대기라 이름 목록에 없다(가족·용돈 = 지금 동작 그대로).
const CATEGORY_NAME_ONLY_V229165 = Object.freeze(["식비", "건강"]);
const CATEGORY_NAME_SKIP_V229165 = new Set(["충전", "이자"]);
let categoryNameWordsCacheV229165 = null;
function categoryNameFromMemoV229165(word, type) {
  if (type !== "expense") return "";
  if (!categoryNameWordsCacheV229165) {
    const names = new Map();
    for (const name of [...CATEGORY_RULES.filter((rule) => rule.type === "expense").map((rule) => rule.name), ...CATEGORY_NAME_ONLY_V229165]) {
      for (const part of [name, ...(name.includes("/") ? name.split("/") : [])]) {
        if (part && !CATEGORY_NAME_SKIP_V229165.has(part) && !names.has(part.toLowerCase())) names.set(part.toLowerCase(), name);
      }
    }
    categoryNameWordsCacheV229165 = names;
  }
  return categoryNameWordsCacheV229165.get(word) || "";
}
function inferCategoryFromMemoV229162(text, type, memo = "") {
  const found = inferCategory(text, type);
  if (!/^기타/.test(found)) return found;
  const value = typeof memo === "function" ? memo() : memo;
  if (String(value || "").length > CATEGORY_TAIL_SOURCE_MAX_V229162) return found;
  const word = normalizeText(value).toLowerCase();
  if (!word) return found;
  const named = categoryNameFromMemoV229165(word, type);
  if (named) return named;
  const again = inferCategoryFromCleanMemoV229165(normalizeText(text).toLowerCase(), type, word);
  if (again) return again;
  if (/\s/.test(word)) return found;
  const rule = CATEGORY_RULES.find((item) => item.type === type && Array.isArray(item.tail) && item.tail.some((tail) => word.endsWith(tail)));
  return rule ? rule.name : found;
}

// V22.9.79: 메모 다듬기의 본문은 화면 빠른 입력과 함께 쓰는 공유 함수(client/shared-input-nlu.js cleanInputMemo)로 옮겼다(V77 N-11·N-13).
function cleanMemo(raw, amountRaw, type, paymentMethod, category) {
  return cleanInputMemo(raw, amountRaw, type, paymentMethod, category);
}
// @build:exports-start
export {
  AB_CATEGORY_RULES_ASSET_PATH, AB_CATEGORY_RULES_SCRIPT_TAG, CATEGORY_RULES,
  CATEGORY_TAIL_SOURCE_MAX_V229162, LEGACY_CATEGORY_SPLITS, abCategoryRulesJsAsset, cleanMemo,
  inferCategoryFromMemoV229162, normalizeCategoryName,
};
// @build:exports-end
