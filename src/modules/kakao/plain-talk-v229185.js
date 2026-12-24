// @build:imports-start
import { foldInputWidth } from "../client/shared-input-nlu.js";
import { findAmountTokenSpans } from "../nlu/transaction-parser.js";
import { normalizeText, parseAmountValue } from "../nlu/amount-parser.js";
// @build:imports-end
// V22.9.185 평소 말 그대로 적은 글을 틀리게 저장하던 꼴(12-24 점검). 여기서는 저장을 막는 판정만 한다 — 금액·날짜·구분을 새로 읽지 않고, 무엇으로도 바꿔 저장하지 않는다.
// DB 를 부르지 않는다. 뜻이 하나뿐인 꼴(‘용돈 5만원 줌’·‘회비 걷음’)은 구분 판정(client/shared-input-parsers.js transactionTypeFromText)이 고치고, 두 뜻이 있는 꼴만 여기서 묻는다.
// 판정은 저장 직전 안전망(kakao/request-guards.js kakaoRecordGuardV229120)의 맨 끝에서 쓴다 — 앞 판의 되묻기가 모두 받지 않은 말에만.

// 1) 돌아온 돈·판 돈(N16). 지출로 읽힌 기록에 아래 꼴이 있으면 수입인지 지출인지 묻는다: 판 말(팔아서·팔고·판 돈), 적금·예금·보험·펀드의 만기·해지·환매·탔어, 매도·익절, 포인트·마일리지 적립,
// 제휴 수익·쇼핑몰 정산, 남이 보낸 돈(‘친구가 3만원 보냄’). 예전에는 ‘적금 만기 500만원’ 이 지출 5,000,000원으로 말없이 저장됐다(‘책상 팔았어 4만원’·‘엄마가 5만원 줬어’ 는 예전부터 묻는다).
// 쓰는 말(수수료·위약금·샀·결제·넣음 …)이 있으면 묻지 않는다(‘적금 해지 수수료 3000원’·‘책 팔아서 산 옷 30000원’).
const KAKAO_BACK_WORDS_V229185 = new RegExp([
  String.raw`(?<![가-힣])팔(?:아서|아|고|음|았던|아\s?버[렸림][가-힣]{0,3}|린\s?(?:돈|거|것|값))(?![가-힣])`,
  String.raw`(?<![가-힣])판\s?(?:돈|거|것|값)(?![가-힣])`,
  String.raw`(?:적금|예금|청약|저축|보험|펀드|공제)[가-힣]{0,3}\s?(?:중도\s?)?(?:만기(?!일)|해지|해약|환매|깸|깼|찾음|찾았|탐(?![가-힣])|탔)`,
  String.raw`(?<![가-힣])(?:매도|익절)(?!\s?(?:호가|물량|계약))`,
  String.raw`(?:주식|코인|비트코인|이더리움)\s?(?:손절|처분)`,
  String.raw`(?<![가-힣])팜(?=\s*(?:\d|$|[~!.ㅋㅎ]))`,
  String.raw`(?<!(?:에게|한테|께|줄|드릴)\s)당첨(?:금|됨|됐(?:어|다|음|네)?)?(?=\s*(?:\d|$|[~!.ㅋㅎ]))`,
  String.raw`(?<![가-힣])실비(?:\s?보험금?)?\s?(?:\d[\d.,]*\s?[만천백]?\s?원?\s?)?나(?:옴|왔)`,
  String.raw`(?:파트너스|애드센스|애드포스트|애드핏|유튜브|스마트스토어|스토어팜|쿠팡이츠|배민|요기요|크몽|탈잉|숨고|블로그|티스토리|체험단)\s?(?:수익\s?)?(?:\d{1,2}월(?:분)?\s?)?정산(?!\s?(?:받|수수료))`,
].join("|"));
const KAKAO_BACK_COST_V229185 = /수수료|중개료|위약금|세금|거래세|비용|배송비|택배비|구매|구입|샀|(?<![가-힣])(?:산|사서|사고)(?![가-힣])|결제|썼|씀|(?<!보)냈|(?<!보)냄|넣(?:[었음는]|어(?!\s?(?:줬|줌|주셨|주심)))|납입|납부|이자|재가입/;
const KAKAO_BACK_SPENT_V229185 = new RegExp(KAKAO_BACK_COST_V229185.source + String.raw`|입금\s?(?:함|했)|갚|돌려\s?(?:줌|줬|준|드)`);
// 포인트·스탬프를 쌓은 말은 금액 앞에 있거나 금액과 붙어 있을 때만 돌아온 돈이다(‘포인트 적립 500원’·‘포인트 500원 적립’). ‘커피 4500원 스탬프 적립’·‘주유 50000원 카드 포인트 적립’ 은 산 돈에 덧붙인 말이다.
// 금액이 앞에 오면(‘500원 포인트 적립’) 산 것을 적지 않은 글일 때만이다 — 때 말·가게 이름 하나까지(‘네이버 500원 포인트 적립’).
const KAKAO_BACK_POINT_V229185 = /(?:포인트|마일리지|적립금|스탬프)\s?(?:[가-힣]{1,4}\s)?(?:적립|쌓임|쌓였|쌓인)(?=.*§)|(?:포인트|마일리지|적립금)\s?§\s?(?:적립|쌓임|쌓였)|^(?:(?:오늘|어제|방금|아까)\s)?(?:(?:네이버|카카오|토스|페이코|쿠팡|배민|지마켓|11번가|옥션|신한|현대|삼성|국민|롯데|하나|우리|농협|OK|오케이)[가-힣]{0,4}\s)?§\s?(?:포인트|마일리지)\s?(?:적립|쌓임|쌓였)/;
// 남이 보낸 돈: 사람 주어(이·가·께서 — 받침에 맞게 붙은 낱말) 뒤에 돈 이름·때 말만 두고 금액과 보낸 말이 온다(‘친구가 3만원 보냄’·‘민수가 밥값 12000원 보냈어’·‘동생이 보냄 5만원’).
// ‘민수가 5만원 빌려줌’·‘민수가 빌려준 돈 5만원’·‘민수가 회식비 정산해줌 25000’·‘민수가 9천원 돌려줌’ 도 나에게 들어온 돈일 수 있다. 받는 사람(한테·에게·께)이 적혀 있으면 묻지 않는다. ‘내가·제가·우리가’ 는 내가 보낸 돈이다.
const KAKAO_GAVE_TAIL_V229185 = String.raw`(?:어요|습니다|네요|거든요?|는데|더라고?요?|대요?|어|다|음|네|지)?`;
const KAKAO_GAVE_V229185 = String.raw`(?:줌|줬${KAKAO_GAVE_TAIL_V229185}|주심|주셨${KAKAO_GAVE_TAIL_V229185})`;
// 높임말(‘엄마가 5만원 보내셨어요’·‘아버지께서 송금하셨습니다’)도 같은 말이다(Codex 재검토 P1-13).
const KAKAO_SENT_WORD_V229185 = String.raw`(?:보냄|보냈${KAKAO_GAVE_TAIL_V229185}|보내(?:심|셨${KAKAO_GAVE_TAIL_V229185})|(?:보내|부쳐|돌려|빌려|꿔|넣어|쏴)\s?${KAKAO_GAVE_V229185}|(?:이체|송금|입금|정산)\s?(?:함|했${KAKAO_GAVE_TAIL_V229185}|하(?:심|셨${KAKAO_GAVE_TAIL_V229185})|해\s?${KAKAO_GAVE_V229185})|부침|부쳤${KAKAO_GAVE_TAIL_V229185}|부치(?:심|셨${KAKAO_GAVE_TAIL_V229185})|(?:빌려|꿔)\s?준(?:\s?(?:돈|거|것))?|${KAKAO_GAVE_V229185})(?![가-힣])`;
const KAKAO_SENT_GAP_V229185 = String.raw`(?:(?:나한테|저한테|우리한테|돈|또|방금|아까|오늘|어제|그제|지난번|저번|지난주|이번주|회식|모임|정산|[가-힣]{1,6}(?:으로|로|비|값|금|돈|세)(?:을|를|은|는)?)\s)*`;
const KAKAO_SENT_V229185 = new RegExp(String.raw`(?:^|\s)([가-힣]{1,10}(?:이|가|께서))\s` + KAKAO_SENT_GAP_V229185 + String.raw`(?:§\s?(?:을|를)?\s?${KAKAO_SENT_WORD_V229185}|${KAKAO_SENT_WORD_V229185}\s?§)`);
function kakaoSubjectWordV229185(word) {
  if (/^(?:내|제|우리|저희|자기|본인|누)(?:이|가)$|^(?:외|본|처|친|시|양)가$|^(?:휴가|어린이|회사가|은행이|같이|많이|다달이|나날이|일일이|굳이)$|(?:^|[가-힣])(?:돈|이자|대출|페이|카드|통장|계좌|월급|급여|보험|용돈)(?:이|가)$|^(?:[가-힣]{2,}(?:값|비|료|세|금)|회비|밥값|술값|책값|월세|전세|세금|요금|벌금|적금|예금|잔금|차비|식비)(?:이|가)$/.test(word)) return false;
  const code = word.charCodeAt(word.length - 2) - 44032;
  return word.endsWith("께서") || (code >= 0 && code < 11172 && (code % 28 > 0) === word.endsWith("이"));
}
// 위의 긴 식은 이 글자가 하나라도 있을 때만 본다 — 거의 모든 기록(‘커피 4500원’)에서 첫 저장의 계산 시간이 늘지 않게.
// 문턱도 본 식과 같은 글로 본다 — 분해된 한글을 모으고, 폭 없는 글자를 지우고, 전각 영문·숫자를 반각으로 접는다(Codex 재검토 P1-20·21: 낱말 속의 폭 없는 빈칸이나 ‘ＯＴＰ’ 가 지나갔다).
const KAKAO_BACK_CUE_V229185 = /[팔판팜깸깼탐탔줌줬준꿔]|만기|해지|해약|환매|찾[음았]|매도|익절|손절|처분|당첨|실비|정산|적립|쌓|보[내냄냈]|주[심셨]|이체|송금|입금|부[침쳤쳐치]|돌려|빌려/;
const kakaoPlainTextV229185 = (source) => String(source || "").normalize("NFC").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
function kakaoMoneyBackV229185(source) {
  if (!KAKAO_BACK_CUE_V229185.test(kakaoPlainTextV229185(source))) return false;
  const text = normalizeText(foldInputWidth(String(source || "")));
  // 들인 돈 말(수수료·배송비·구매 …)이 있으면 돌아온 돈으로 보지 않는다. 남이 보낸 돈은 그래도 본다 — ‘친구가 배송비 3000원 보냄’·‘민수가 세금 50000원 보냄’ 의 배송비·세금은 보낸 까닭이다.
  const cost = KAKAO_BACK_COST_V229185.test(text);
  if (!cost && !KAKAO_BACK_SPENT_V229185.test(text) && KAKAO_BACK_WORDS_V229185.test(text)) return true;
  if (/(?:한테|에게|께)(?!서)(?=\s|$)/.test(text.replace(/(?:나|저|우리|저희)(?:한테|에게)(?=\s|$)/g, "$&나"))) return false;
  const spans = findAmountTokenSpans(text);
  if (spans.length !== 1) return false;
  const marked = `${text.slice(0, spans[0].start)}§${text.slice(spans[0].end)}`.replace(/§\s?원/, "§").replace(/\s+/g, " ").trim();
  if (!cost && KAKAO_BACK_POINT_V229185.test(marked)) return true;
  if (/(?:빌려|꿔)\s?준(?:\s?(?:돈|거|것))?\s?§\s?(?:을|를)?\s?(?:다\s)?(?:갚|돌려\s?[줌줬준드]|상환)/.test(marked)) return false; // ‘친구가 빌려준 돈 5만원 갚음’ 은 내가 갚은 돈이다
  const sent = KAKAO_SENT_V229185.exec(marked);
  return !!sent && kakaoSubjectWordV229185(sent[1]);
}

// 2) 번호를 금액으로 읽은 글(N11·N15). ‘인증번호 482913’·‘와이파이 비번 87654321’·‘예약번호 84721’ 이 그 숫자의 지출로 저장되고, 단톡방 기록에 번호가 그대로 남았다. 네 자리씩 띄운 카드번호는
// 네 건이 됐다. 번호 말 바로 뒤(조사·부호까지)의 숫자에 돈 단위가 없고 그 값이 기록 금액일 때만 묻는다(‘비번날 점심 9000원’·‘번호 변경 수수료 1000원’ 은 그대로). 답에 번호를 다시 적지 않는다.
const KAKAO_NUMBER_WORD_V229185 = /((?:인증|확인|비밀|계좌|전화|핸드폰|휴대폰|우편|주문|송장|운송장|예약|쿠폰|카드|접수|대기|사업자|주민|회원|일련|시리얼|좌석|열차|학생|사원|OTP|PIN|핀|공동현관|현관)\s?(?:비밀\s?)?번호|비번|패스워드|(?:인증|초대|입장|보안|확인)\s?코드|송장|운송장|학번|사번|군번|OTP|PIN)\s?(?:변경|재설정|재발급|발급|초기화|바꿈|바뀜|확인)?\s?(?:은|는|이|가)?\s?[:：=\-[(「『‘’“”'"<]{0,3}\s?(\d[\d,]{0,15})(?!\s?(?:원|만|천|억|[₩￦]))/gi;
const KAKAO_CARD_NUMBER_V229185 = /(?<!\d)\d{4}([\s-])\d{4}\1\d{4}\1\d{4}(?!\d)/;
function kakaoNumberReadV229185(source, rows) {
  const text = kakaoPlainTextV229185(source);
  if (!/번호|비번|패스워드|코드|송장|[학사군]번|OTP|PIN|\d{4}[\s-]\d{4}/i.test(text)) return "";
  if (KAKAO_CARD_NUMBER_V229185.test(text)) {
    const digits = new Set(KAKAO_CARD_NUMBER_V229185.exec(text)[0].split(/[\s-]/).map(Number));
    if (rows.some((row) => digits.has(Number(row.amount)))) return "카드번호";
  }
  for (const m of text.matchAll(KAKAO_NUMBER_WORD_V229185)) {
    const value = Number(m[2].replace(/,/g, ""));
    if (rows.some((row) => Number(row.amount) === value)) return m[1].replace(/\s/g, "");
  }
  return "";
}

function kakaoEulReulV229185(word) {
  const code = String(word || "").charCodeAt(String(word || "").length - 1) - 44032;
  return code >= 0 && code < 11172 ? (code % 28 ? "을" : "를") : /OTP$/i.test(word) ? "를" : /PIN$/i.test(word) ? "을" : "을(를)";
}
// 쉼표로 이은 ‘만’ 금액(N26): ‘마트 3만,2000원’ 이 30,000원과 이름 없는 2,000원 두 건이 됐다. 쉼표 뒤에 빈칸이 없고 뒤 금액에 내용이 없을 때만이다(‘마트 3만,택시 2000원’·‘3만, 2000원’ 은 두 건 그대로).
function kakaoCommaAfterManV229185(source, rows) {
  const m = /\d\s?[만억]원?,(\d{1,4}(?:,\d{3})*)\s?원?(?=\s|$)/.exec(foldInputWidth(String(source || "")));
  return !!m && rows.some((row) => Number(row.amount) === Number(m[1].replace(/,/g, "")) && (!row.memo || row.memo === row.category));
}

// 3) 곱하기로 적은 금액(N18). ‘입장료 15000*2’ 를 2원으로 읽어 ‘정말 2원이면 …’ 이라 답했다. 셈하지 않고 합계를 적어 달라고 한다.
function kakaoTimesAmountV229185(source) {
  return /\d\s?원?\s?(?:\*|×|✕|✖|(?<=\d\s?원?\s?)[xX](?=\s?\d))\s?\d{1,3}(?!\d)/.test(foldInputWidth(String(source || "")));
}
// 4) 이음표로 적은 금액(N12). ‘커피 - 4500’·‘커피-4500’ 은 빼기인지 이음표인지 몰라 읽지 않는데, 답이 일반 안내뿐이라 까닭을 알 수 없었다. 내용과 이음표와 금액 하나뿐인 글만 본다.
function kakaoDashAmountV229185(source) {
  return /^[^\d\n]*[가-힣A-Za-z)]\s?[-–—]\s?\d[\d,]*\s?(?:원|만\s?원?|천\s?원?)?$/.test(foldInputWidth(String(source || "")).trim());
}
// 못 알아들은 말의 답(kakao/reply-texts.js kakaoNoMatchGuide)과 한 자리 금액 되묻기(kakao/skill-handler.js)가 글만 이것으로 바꾼다. 그 꼴이 아니면 빈 글.
function kakaoPlainAmountHintV229185(source) {
  if (kakaoTimesAmountV229185(source)) return "곱하기가 있어서 저장하지 않았어요.\n합계 금액으로 다시 보내 주세요.\n예: 입장료 30000원";
  if (kakaoDashAmountV229185(source)) return "금액 앞에 ‘-’ 가 있어서 저장하지 않았어요.\n‘-’ 를 빼고 다시 보내 주세요.\n예: 커피 4500원";
  return "";
}

// 5) 고치려는 말이 새 기록이 되던 꼴(N20). ‘점심 13000원으로’·‘방금 커피 5000원으로’·‘방금 쓴 거 7000원이야’·‘아 5000원이야’·‘5000원이었어’ 가 기록 한 건을 더 만들었다. 금액 뒤가 ‘으로’ 로 끝나거나,
// 금액뿐인 말이 ‘이야·이었어’ 로 끝날 때(앞에 방금·아까 쓴 거·아 만 있을 때)만이다. ‘현금으로’·‘점심 13000원 카드로’·‘커피 4500원이야’ 는 예전처럼 기록이다.
const KAKAO_FIX_LEAD_V229185 = String.raw`(?:(?:아|앗|어|엇|아차|아니|근데|참|아\s?맞다)[\s,.!~]*)?`;
const KAKAO_FIX_THAT_V229185 = String.raw`(?:(?:방금|아까|좀\s?전에?|조금\s?전에?)\s?(?:(?:쓴|적은|보낸|기록한|넣은|입력한)\s?)?(?:거|것|건|기록)?(?:은|는|이|가)?\s?)?`;
const KAKAO_FIX_SAID_V229185 = String.raw`(?:이야|야|이에요|예요|임|이었어|였어|이었어요|였어요|이었음|였음|이었네|였네|이었다|였다)[ㅠㅜㅋㅎ~!.\s]*`;
const KAKAO_FIX_ONLY_V229185 = new RegExp(`^${KAKAO_FIX_LEAD_V229185}${KAKAO_FIX_THAT_V229185}§\\s?${KAKAO_FIX_SAID_V229185}$`);
const KAKAO_FIX_TO_V229185 = /§\s?(?:으로|로)(?:요)?[ㅠㅜㅋㅎ~!.\s]*$/;
function kakaoFixLikeV229185(source) {
  const text = normalizeText(foldInputWidth(String(source || "")));
  const spans = findAmountTokenSpans(text);
  if (spans.length !== 1) return false;
  const marked = `${text.slice(0, spans[0].start)}§${text.slice(spans[0].end)}`.replace(/§\s?원/, "§").trim();
  return KAKAO_FIX_TO_V229185.test(marked) || KAKAO_FIX_ONLY_V229185.test(marked);
}
// 고치려는 말에서 바꿀 금액이 하나로 분명하면 그 금액이다: ‘5000원 아니고 6000원’·‘5000원에서 6000원으로 바꿔줘’ 는 뒤 금액, ‘커피 6000원으로 고쳐줘’·‘6000원이 맞아’·‘잘못 썼어 6000원이야’·‘금액 6000’ 은 그 금액.
// 분명하지 않으면(‘금액 5000원이 틀렸어’) 0 이다. 답의 예시와 단추(‘방금 금액 6000’)에만 쓰고, 여기서 고치지는 않는다 — 예전에는 무엇을 적었든 ‘방금 5000원으로 바꿔줘’ 라고 알렸다.
const KAKAO_FIX_INSTEAD_V229185 = /^\s?원?\s?(?:이|은|는|을|를)?\s?(?:아니고|아니라|아니구|아니에요|아니예요|아니야|아냐|아님|아닌데|말고|에서|대신|→|->|=>)[\s,.]*(?:[가-힣]{1,10}\s)?$/;
const KAKAO_FIX_WANTED_V229185 = /^\s?원?\s?(?:(?:으로|로)\s?(?:수정|변경|정정|고쳐|고치|바꿔|바꾸)|(?:이|가)?\s?맞(?:아|음|습니다|는데|지))/;
const KAKAO_FIX_SAID_END_V229185 = new RegExp(`^\\s?원?\\s?${KAKAO_FIX_SAID_V229185}$`);
const KAKAO_FIX_INSTEAD_TAIL_V229185 = new RegExp(`^\\s?원?\\s?(?:이|은|는)?\\s?(?:아니고|아니라|아니구|아냐|말고)[\\s,.]*(\\S+?)${KAKAO_FIX_SAID_V229185}$`); // ‘9000원이 아니라 만원이야’ — 뒤 금액에 붙은 ‘이야’ 때문에 금액 자리가 하나로 보이는 말
function kakaoFixTargetV229185(source) {
  const text = normalizeText(foldInputWidth(String(source || "")));
  if (text.length > 80) return 0;
  const spans = findAmountTokenSpans(text), last = spans[spans.length - 1];
  if (!last || spans.length > 2) return 0;
  const tail = text.slice(last.end), usable = (amount) => amount >= 1 && amount <= 100000000 ? Math.round(amount) : 0;
  if (spans.length === 2) return KAKAO_FIX_INSTEAD_V229185.test(text.slice(spans[0].end, last.start)) ? usable(last.amount) : 0;
  const after = KAKAO_FIX_INSTEAD_TAIL_V229185.exec(tail);
  if (after) return usable(parseAmountValue(/원$/.test(after[1]) ? after[1] : `${after[1]}원`));
  if (/^(?:금액|가격)(?:을|를|은|는)?\s?$/.test(text.slice(0, last.start)) && /^\s?원?(?:으로|로)?\s?$/.test(tail)) return usable(last.amount); // 열린 창이 없을 때의 ‘금액 9000’
  return KAKAO_FIX_WANTED_V229185.test(tail) || kakaoFixLikeV229185(text) || (/잘못|틀렸|틀려/.test(text.slice(0, last.start)) && KAKAO_FIX_SAID_END_V229185.test(tail)) ? usable(last.amount) : 0;
}
// ‘커피 5000원 아니고 라떼 6000원’·‘김밥 3000원 말고 떡볶이 4000원’: 앞의 것은 쓰지 않았다는 말인데 두 건(‘커피’·‘아니고 라떼’)으로 저장됐다. 두 건으로 읽혔을 때만 그 뒤엣것을 돌려준다.
// 덧붙이는 말(‘팁 5000원 말고 1000원 더 줌’·‘… 말고 라떼 6000원도 샀어’·‘… 말고 커피 4000원 또 씀’)은 둘 다 쓴 것이라 예전처럼 두 건이다(V93:Q-80).
const KAKAO_INSTEAD_ROW_V229185 = /^(?:이\s|가\s)?(?:아니고|아니라|아니구|말고|말구)\s+(\S.*)$/;
// 덧붙이는 말인지는 ‘아니고·말고’ 바로 뒤의 한 건에서만 본다 — 그 뒤의 다른 기록(‘… 아니고 라떼 6000원 그리고 빵 3000원 더’)이나 ‘도’ 로 끝나는 이름(‘아보카도 6000원’)은 덧붙이는 말이 아니다.
// ‘아니고’ 뒤의 ‘…도’ 는 이름이다(‘커트 15000원 아니고 면도 5000원’ — 덧붙일 때는 ‘말고 …도’ 라고 한다, Codex 재검토 P1-15).
const KAKAO_NAME_ENDS_DO_V229185 = /(?:^|\s)(?:면도|유도|검도|합기도|태권도|주짓수도|다도|인도|철도|아보카도|\S*포도|\S*지도|(?:상하)?수도|제주도|울릉도|독도|강화도|거제도|온도|파도|에스프레소도피오)\s*$/;
function kakaoBesidesV229185(source = "") {
  const text = foldInputWidth(String(source || "")), at = /(?:아니고|아니라|아니구|말고|말구)\s+/.exec(text);
  if (!at) return false;
  const tail = text.slice(at.index + at[0].length), first = findAmountTokenSpans(tail)[0];
  if (!first) return false;
  const item = tail.slice(0, first.start);
  return /(?:^|\s)(?:더|또|추가로?|따로)(?=\s|$)/.test(item) || (/^말/.test(at[0]) && /도\s*$/.test(item) && !KAKAO_NAME_ENDS_DO_V229185.test(item))
    || /^\s?원?(?:도(?=[\s.!~,]|$)|\s?(?:을|를)?\s?(?:더|또|추가로?|따로)(?=[\s.!~,]|$))/.test(tail.slice(first.end));
}
function kakaoInsteadRowV229185(rows = [], source = "") {
  const at = rows.length > 1 && !kakaoBesidesV229185(source) ? rows.findIndex((row, index) => index > 0 && KAKAO_INSTEAD_ROW_V229185.test(String(row?.memo || ""))) : -1;
  return at < 0 ? null : { memo: KAKAO_INSTEAD_ROW_V229185.exec(String(rows[at].memo))[1].trim(), amount: Math.round(Number(rows[at].amount) || 0), word: String(rows[at].memo).match(/아니고|아니라|아니구|말고|말구/)[0], single: rows.length === 2 };
}
// 6) 연도 없는 ‘월·일’ 이 한 해 가까이 지난 날로 읽힌 글(N8). 12월에 보낸 ‘1/2 숙소 150000’ 이 곧 올 1월 2일이 아니라 지난 1월 2일로 저장됐다. 다시 올 그 날이 90일 안이면 올해인지 내년인지 묻는다.
// 연도를 적은 말(‘올해 1월 2일’·‘2026년 …’)과, 한 달보다 더 지난 다른 날이 함께 든 글(밀린 기록을 모아 적는 글)은 묻지 않는다. 다른 가까운 날짜에 붙은 연도(‘2026년 12월 20일 커피 4500, 1/3 숙소
// 50000’)는 그 날짜의 것이라 1/3 을 묻는다(Codex 재검토 P1-12). 그런 날짜가 여럿이면 모두 고친 문장을 보인다 — 첫 날짜만 고친
// 예시를 그대로 보내면 나머지가 지난 1월로 저장됐다. ‘내년’ 을 첫 날짜에만 붙인 글(‘내년 1월 2일 숙소 … 1/3 교통 …’)도 남은 날짜를 묻는다.
const KAKAO_YEAR_SAID_V229185 = /(?:20)?\d{2}\s?년|20\d{2}\s?[./-]|재작년|작년|지난\s?해|올해|금년|지난\s?(?=\d{1,2}\s?월)/;
const KAKAO_YEAR_AT_V229185 = /(?:(?:20)?\d{2}\s?년|20\d{2}\s?[./-]|재작년|작년|지난\s?해|올해|금년)\s?$/;
const KAKAO_NEXT_YEAR_AT_V229185 = /(?:내년|다음\s?해|(?:20)?\d{2}\s?년|20\d{2}\s?[./-])\s?$/;
function kakaoFarDayV229185(source, rows, today) {
  const text = foldInputWidth(String(source || "")), at = Date.parse(`${today}T00:00:00Z`), nextYear = String(Number(String(today).slice(0, 4)) + 1);
  const ago = rows.map((row) => Math.round((at - Date.parse(`${String(row.transaction_date || "")}T00:00:00Z`)) / 86400000));
  const index = ago.findIndex((days) => days >= 275);
  if (index < 0 || ago.some((days) => days > 31 && days < 275)) return null;
  const far = new Set(rows.filter((_, i) => ago[i] >= 275).map((row) => String(row.transaction_date).slice(5))), year = Number(String(rows[index].transaction_date).slice(0, 4));
  const written = [...text.matchAll(/(^|[^\d])(0?[1-9]|1[0-2])\s?(?:월\s?(0?[1-9]|[12]\d|3[01])\s?일?|[./-](0?[1-9]|[12]\d|3[01])일?)(?!\d)/g)]
    .map((m) => ({ from: m.index + m[1].length, to: m.index + m[0].length, month: Number(m[2]), day: Number(m[3] || m[4]) }))
    .map((m) => ({ ...m, far: far.has(`${String(m.month).padStart(2, "0")}-${String(m.day).padStart(2, "0")}`) }));
  // 연도 말은 먼 날짜에 붙었거나 날짜에 붙지 않은 것(‘2026년 지출 정리 1/2 …’)만 본다 — 내년을 적은 것과 가까운 날짜에 붙은 것은 뺀다.
  const nearYear = written.filter((m) => !m.far).reduceRight((out, m) => `${out.slice(0, m.from).replace(KAKAO_YEAR_AT_V229185, "")}${out.slice(m.from)}`, text);
  if (KAKAO_YEAR_SAID_V229185.test(nearYear.replace(new RegExp(`(?:${nextYear}|(?<!\\d)${nextYear.slice(2)})(?=\\s?(?:년|[./-]))`, "g"), "내"))) return null;
  const marks = written.filter((m) => m.far && !KAKAO_NEXT_YEAR_AT_V229185.test(text.slice(0, m.from)));
  if (!marks.length) return null;
  const line = (word) => marks.reduceRight((out, m) => `${out.slice(0, m.from)}${word} ${m.month}월 ${m.day}일${out.slice(m.to)}`, text).replace(/\s+/g, " ").trim();
  return { year, month: marks[0].month, day: marks[0].day, typed: text.slice(marks[0].from, marks[0].to).trim(), next: line("내년"), past: line("올해"), oneLine: !/\n/.test(text.trim()) };
}
// ‘셋째주 토요일’·‘마지막 주 금요일’ 처럼 몇째 주인지 적은 말은 읽지 않는다. 예전에는 요일만 보고 가장 가까운 지난 그 요일로 저장했다.
const KAKAO_NTH_WEEK_V229185 = /(?:(?:첫|둘|셋|넷|다섯|마지막)\s?(?:째\s?|번째\s?)?|(?:두|세|네|[1-5])\s?(?:번째|째)\s?)주\s?(?:의\s?)?[월화수목금토일]요일/;
const kakaoNthWeekV229185 = (source) => /매달|매월|마다/.test(String(source || "")) ? "" : (KAKAO_NTH_WEEK_V229185.exec(String(source || "")) || [""])[0];

// 앞 날짜를 고쳐 적은 말(‘어제 아니고 8일에 택시 11200’): 앞의 날로 저장되고 메모가 ‘아니고 8일에 택시’ 였다. 뒤의 날짜 말을 돌려준다.
const KAKAO_OTHER_DAY_V229185 = /^(?:아니고|아니라|아니구|말고|말구)\s+(\d{1,2}\s?일|\d{1,2}\s?월\s?\d{1,2}\s?일|\d{1,2}\/\d{1,2}|오늘|어제|그제|그저께|엊그제|(?:지난|저번|이번)\s?(?:주|달)|[월화수목금토일]요일)/;
const kakaoOtherDayV229185 = (rows = []) => rows.map((row) => (KAKAO_OTHER_DAY_V229185.exec(String(row?.memo || "")) || [])[1]).find(Boolean) || "";

// 앞의 금액이 메모로 들어가 사라지던 글(N40): ‘영화 15000에 팝콘 7000’ 이 7,000원 한 건(메모 ‘영화 15000에 팝콘’), ‘커피4500빵3000’ 이 3,000원 한 건이었다. 읽지 않고, 나눠 적은 문장을 보여 다시 받는다.
// 보증금·전세처럼 금액 둘을 나란히 부르는 말과, 숫자 뒤가 세는 말인 이름(‘강남7000번버스’·‘비타민1000정’)은 보지 않는다. ‘적금 1,000,000이고 수수료 1,000’ 은 뒤 금액의 글자가 앞 금액 속에서 지워져
// 메모에 ‘,000이고’ 만 남는다 — 받은 글의 쉼표 금액이 어느 기록에도 없는지 본다(Codex 재검토 P1-18). { memo, amount, parts: [[이름, 금액] …] } 또는 null(이름을 모르면 parts 가 없다).
const KAKAO_LOST_JOIN_V229185 = /^(.*[가-힣A-Za-z)])\s?(?<!\d만\s?)(\d{1,3}(?:,\d{3})+|\d{3,5}0|\d{1,4}만(?:\s?\d{1,4}천?)?|\d{1,2}천(?:\s?\d백)?)\s?원?(에다가?|에|및|더하기|플러스|이랑|하고|과|이고|이며)\s+(?:(?:같이|함께)\s+)?(\S.*)$/;
const KAKAO_LOST_NOT_PAID_V229185 = /보증금|전세|원룸|투룸|오피스텔|번지|정가|원가|원래|정상가|판매가|할인|쿠폰|포인트|마일리지|적립|캐시백|상품권|기프티콘|시급|일당|주급|연봉|개당|인당|잔액|한도/;
const KAKAO_LOST_GLUED_V229185 = /^(?:[가-힣]{1,10}(?:\d{1,3}(?:,\d{3})+|\d{2,5}0)(?!번|호(?!떡|두|텔)|개(?!껌)|명(?!란|태)|년|피스|장(?!보|어)|인분|권|층|도(?!시|넛)|포인트|점(?!심)|짜리|리터|그램|키로|킬로|미터|(?:정|매|입|포|캡슐|알|병|캔|봉|봉지|팩|통|곡|구|회|차|주년|일|시간?|분|초|평|석|세트|박스|상자|곽|갑|줄|근|필|벌|켤레|자루|송이|단|묶음|와트|볼트|칼로리|밀리|센티|인치)(?![가-힣])))+[가-힣]{1,10}$/;
const KAKAO_LOST_COMMA_V229185 = /(\d{1,3}(?:,\d{3})+)\s?원?(?:에다가?|에|및|더하기|플러스|이랑|랑|하고|과|와|이고|고|이며)(?=\s)/g;
// source = 받은 글: 이음말 뒤에 금액이 하나라도 읽혀야 앞 금액을 잃은 것이다(‘올리브영 3만원쯤? 선크림 18000이랑 립밤 몇개’ 는 앞의 3만원이 총액이고 뒤에는 금액이 없다 — 예전처럼 저장).
function kakaoLostAmountV229185(rows = [], source = "") {
  const folded = foldInputWidth(String(source || ""));
  const paidAfter = (written, join) => {
    const at = folded.search(new RegExp(`${written}\\s?원?${join}`));
    return at < 0 || findAmountTokenSpans(folded.slice(at + written.length)).length > 0;
  };
  for (const row of rows) {
    const memo = String(row?.memo || "").trim(), last = Math.round(Number(row?.amount) || 0);
    const joined = KAKAO_LOST_JOIN_V229185.exec(memo);
    if (joined && !KAKAO_LOST_NOT_PAID_V229185.test(joined[1]) && paidAfter(joined[2], joined[3])) {
      const first = /[만천]/.test(joined[2]) ? parseAmountValue(joined[2]) : Number(joined[2].replace(/,/g, "")); // ‘영화 2만에 팝콘 7천’·‘월세 50만에 관리비 5만’
      if (first) return { memo: joined[1], amount: first, parts: [[joined[1], first], [joined[4], last]] };
    }
    if (!KAKAO_LOST_GLUED_V229185.test(memo)) continue;
    const parts = [...memo.matchAll(/([가-힣]+)([\d,]+)?/g)].map((m) => [m[1], m[2] ? Number(m[2].replace(/,/g, "")) : last]);
    return { memo: parts[0][0], amount: parts[0][1], parts };
  }
  if (!rows.some((row) => /(?:^|[^\d]),\d{3}/.test(String(row?.memo || "")))) return null;
  const text = normalizeText(folded), read = findAmountTokenSpans(text).map((span) => span.amount);
  for (const m of text.matchAll(KAKAO_LOST_COMMA_V229185)) {
    const amount = Number(m[1].replace(/,/g, ""));
    if (!read.includes(amount)) return { memo: m[1], amount };
  }
  return null;
}
// 한 돈을 두 번 세던 글(N42): ‘점심 13500원 (커피 4500원 포함)’·‘치킨 23000원 배달비 3000원 포함’·‘마트 43500원 중 과일 20000원’ 이 두 건, ‘편의점 7800원 (삼각김밥 1500 컵라면 1800 음료 4500)’ 이
// 네 건으로 저장돼 합계가 부풀었다. 뒤가 ‘포함’ 인 금액보다 큰 금액이 있거나(‘포함하지 않음’ 은 아니다), 바로 앞이 ‘포함’ 인 금액보다 작은 앞 금액이 있거나(‘치킨 20000원 배달비 포함 23000원’), ‘N원 중’ 뒤에 더 작은 금액이 오거나, 괄호 안(또는 쌍점 뒤) 금액의 합이 바로 앞 금액과 같을 때만이다
// (‘치킨 23000원 (배달비 3000원)’·‘점심 12000 (팁 2000)’ 은 따로 낸 돈일 수 있어 두 건 그대로).
function kakaoDoubleCountV229185(source, rows = []) {
  if (rows.length < 2) return false;
  const folded = foldInputWidth(String(source || "")), text = normalizeText(folded), spans = findAmountTokenSpans(text);
  const included = spans.some((span, index) => {
    const tail = text.slice(span.end);
    if (/^\s?원?\s?(?:을|를|은|이|도|까지)?\s?포함(?!\s?(?:안|못|별도|제외|아님|아니|전|X|x)|하지\s?않|되지\s?않|이?\s?아니)/.test(tail)) return spans.some((other) => other.amount > span.amount);
    if (index && /포함(?:해서|해|하면|하여|한|시|된)?\s*(?:총|합계|합|다\s?해서?)?\s*$/.test(text.slice(spans[index - 1].end, span.start)) && spans.slice(0, index).some((other) => other.amount < span.amount)) return true;
    return /^\s?원?\s?중(?:에서|에)?\s/.test(tail) && spans.slice(index + 1).some((other) => other.amount < span.amount);
  });
  if (included) return true;
  for (const m of folded.matchAll(/\(([^()\n]*\d[^()\n]*)\)|:([^\n]*\d[^\n]*)/g)) {
    const before = folded.slice(folded.lastIndexOf("\n", m.index) + 1, m.index).trim(), heads = findAmountTokenSpans(before), head = heads[heads.length - 1];
    if (!head || !/^\s?원?\s*$/.test(normalizeText(before).slice(head.end))) continue;
    const inside = findAmountTokenSpans(m[1] || m[2]);
    if (inside.length >= (m[1] ? 1 : 2) && inside.reduce((acc, span) => acc + span.amount, 0) === head.amount) return true;
  }
  return false;
}

// 7) 물음을 그만두는 말 한 벌(N25). 예전에는 자리마다 알아듣는 말이 달라 ‘취소해 주세요’·‘안 할래요’·‘아니야 됐어’·‘잘못 눌렀어요’ 를 값으로 받거나 못 알아들었다 — 정산 완료 확인에서는 못 알아들은 채
// 확인이 열려 있어, 이어서 보낸 ‘네’ 가 표시를 했다. 글 전체가 그 말일 때만이다(‘주문 취소’·‘취소 수수료 3000원’·‘취소 01번’ 은 아니다).
// 부르는 곳: 단계 흐름(guided-flow-state.js)·수정 창(edit-session-v4.js)·한꺼번에 바꾸기 확인(settle-commands-v229173.js).
const kakaoTalkCompactV229185 = (text) => String(text || "").replace(/[\s.!?~…,^;ㅠㅜ]+/g, "");
const KAKAO_STOP_TALK_V229185 = new RegExp([
  String.raw`^(?:(?:아니(?:야|요|오|에요|예요)?|아냐|아뇨|그냥|이제|일단)*)(?:`,
  String.raw`(?:취소|중단|중지|스톱|stop)(?:요|해|해요|해라|할게|할게요|할께|할께요|할래|할래요|합니다|하겠습니다|하기|하자|부탁해|부탁해요|부탁드려요|부탁드립니다|좀해줘|해줘|해줘요|해주세요|시켜줘|시켜주세요)?`,
  String.raw`|그만(?:요|해|해요|할게|할게요|할께|할께요|할래|할래요|합니다|하자|두자|둘게|둘게요|둘래|둘래요|둬)?`,
  String.raw`|안(?:할게|할게요|할께|할께요|할래|할래요|해|해요|함|하겠습니다|할거야|할거예요)|하지(?:마|마요|마세요|말자|말아줘|말아주세요|않을래|않을래요|않을게|않을게요)`,
  String.raw`|(?:됐|되었)(?:어|어요|습니다|음|다)|(?:나중에|다음에)(?:할게|할게요|할께|할께요|할래|할래요|하자)?`,
  String.raw`|잘못(?:눌렀|했|보냈)(?:어|어요|네|네요|습니다|음)|잘못(?:누름|눌림|함|보냄))$`,
].join(""), "i");
const isKakaoStopTalkV229185 = (text = "") => KAKAO_STOP_TALK_V229185.test(kakaoTalkCompactV229185(text));
// 확인하는 물음에 아니라고 한 말. 수정 창에서는 값이 되지 않는다(‘아니야’ 를 내용으로 바꿀지 물었다).
const isKakaoNoTalkV229185 = (text = "") => /^(?:아니(?:야|요|오|에요|예요)?|아닙니다|아냐|아녜요|아뇨|노|nope|no|n|ㄴㄴ?|싫어|싫어요)$/i.test(kakaoTalkCompactV229185(text));
// 되돌리라는 말. 수정 창은 아직 아무것도 바꾸지 않았으므로 값도 되돌릴 것도 아니다(N7 — ‘되돌리기’ 에 ‘응’ 하면 내용이 ‘되돌리기’ 가 됐다).
const isKakaoUndoTalkV229185 = (text = "") => /^(?:다시)?(?:되돌리기|되돌려|되돌릴래|되돌릴래요|원래대로|원상복구|실행취소|되살리기|되살려)(?:해|좀)?(?:줘|줘요|주세요)?$/.test(kakaoTalkCompactV229185(text));

// 8) 하루를 가리킨 목록 말(N22): ‘어제 쓴 거 보여줘’·‘20일 쓴 거’·‘12/20 기록’·‘20일 기록’. 예전에는 ‘오늘 쓴 거’·‘12월 20일 기록’ 만 알아들었다. 글 전체가 이 꼴이고 금액이 없을 때만이다.
const KAKAO_LIST_DAY_V229185 = String.raw`(?:오늘|어제|그제|그저께|(?:20\d{2}\s*년\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일|\d{1,2}\s*\/\s*\d{1,2}|\d{1,2}\s*일)`;
const KAKAO_DAY_ITEMS_V229185 = new RegExp(String.raw`^${KAKAO_LIST_DAY_V229185}(?:에)?\s*(?:(?:쓴|산|결제한|지출한|기록한)\s*(?:거|것|건|내역|기록|목록)(?:들)?|(?:기록|내역|목록))(?:\s*(?:보기|(?:좀\s*)?(?:보여|알려)\s*(?:줘|주세요)|뭐야|뭐지)요?)?$`);
const isKakaoDayListTalkV229185 = (text = "") => KAKAO_DAY_ITEMS_V229185.test(normalizeText(text).replace(/\s*[?？!.~]+$/, ""));
// 9) 여러 건을 한꺼번에 지우려는 말(N27): ‘1,2번 삭제’·‘삭제 01번 02번’·‘01번이랑 02번 지워줘’·‘1~3번 삭제’. 지우지 않고 한 건씩 지운다고 알린다(예전에는 날짜 꼴 안내·01번 내용
// 보기·‘금액이 1원’ 으로 답했다). 번호와 잇는 말만 있을 때만 { seqs } — 큰 번호부터(지우면 뒤 번호가 당겨진다). 날짜 머리는 부르는 곳이 떼고 넘긴다.
function kakaoManyDeleteV229185(body = "") {
  const t = String(body || "").replace(/\s+/g, " ").trim();
  if (!t || t.length > 60) return null;
  const lead = /^(?:삭제|지워|지우기)\s*(?=\d)/, tail = /\s*(?:삭제|제거|지워|지우기|없애)(?:\s?해)?(?:\s?(?:줘|주세요|버려))?요?$/;
  if (!lead.test(t) && !tail.test(t)) return null;
  const middle = t.replace(lead, "").replace(tail, "").trim();
  const numbers = [...middle.matchAll(/(\d{1,3})\s*번?/g)];
  if (numbers.length < 2 || /\d{4}|원/.test(middle) || (!/번/.test(middle) && !lead.test(t))) return null;
  if (middle.replace(/\d{1,3}\s*번?/g, " ").replace(/이랑|랑|하고|그리고|와|과|및|부터|까지|에서|기록|모두|전부|둘 다|다|거|것|건|을|를|[,·&~\-]/g, " ").trim()) return null;
  const seqs = numbers.map((item) => Number(item[1]));
  if (numbers.length === 2 && /~|-|부터|에서/.test(middle.slice(numbers[0].index, numbers[1].index)) && seqs[1] > seqs[0] && seqs[1] - seqs[0] <= 50) for (let n = seqs[0] + 1; n < seqs[1]; n += 1) seqs.push(n);
  const unique = [...new Set(seqs)].filter((n) => n >= 1).sort((a, b) => b - a);
  return unique.length >= 2 ? { seqs: unique } : null;
}
// ‘오늘 기록 다 지워줘’·‘싹 지워줘’(N27). ‘전부 삭제’ 와 같은 안내로 답한다(reply-texts.js KAKAO_HELP_TOPIC_MATCH_V229167 의 reset) — 예전에는 목록만 보여 지운 줄 알 수 있었다.
const KAKAO_WIPE_TALK_V229185 = /^(?:(?:오늘|어제|그제|이번\s?(?:주|달)|지난\s?(?:주|달)|\d{1,2}\s?월(?:\s?\d{1,2}\s?일)?)\s?(?:거|것|건|꺼)?\s?)?(?:(?:기록|내역|지출|수입)(?:들)?(?:을|를|은)?\s?)?(?:싹\s?)?(?:다|싹|몽땅|전부|모두|전체)\s?(?:삭제|지워|지우기|없애)(?:\s?해)?(?:\s?(?:줘|주세요|버려))?요?$/;
const isKakaoWipeTalkV229185 = (text = "") => KAKAO_WIPE_TALK_V229185.test(normalizeText(text).replace(/\s*[?？!.~]+$/, ""));
// ‘커피 취소’·‘택시 취소해줘’(금액 없음): 기록 안내 대신 고치거나 지우는 길을 알린다. 숫자가 든 말(‘쿠팡 취소 12000’·‘보험 12만3,400원 취소’)과 ‘방금 거 취소’(V22.9.93 Q-25 안내)는 여기 오지 않는다.
const isKakaoCancelOneV229185 = (text = "") => /^\S+(?:\s\S+){0,3}\s취소(?:\s?해\s?(?:줘|주세요)|할게|할래)?요?$/.test(normalizeText(text)) && !/\d/.test(normalizeText(text));
// 10) 오가지 않은 돈(N53). ‘월급 못 받음 200만원’ 이 수입 2,000,000원으로, ‘전기세 아직 안 냄 50000’·‘회비 미납 30000’·‘신발 사고 싶다 90000’·‘치킨 참음 20000’ 이 지출로 저장됐다(두 판 모두).
// 맺음말만 본다 — 금액으로 끝난 글은 금액 앞의 끝말, 금액 뒤에 말이 있으면 그 말 전체다(‘점심 12000 민수 아직 안 줌’·‘회식 128000 나중에 받을 거임’ 은 낸 뒤에 덧붙인 말이라 그대로 적는다): 못·안 + 돈이 오가는 말(받다·들어오다·내다·주다·사다·쓰다·걷다·보내다·나가다·빠지다·타다·시키다·결제·입금·이체·송금·납부·계산·주문·구매), ‘…지 않다·못하다’, 미납·미지급·미입금,
// 앞으로 할 말(‘내야 함’·‘받을 돈’·‘나갈 거’·‘사고 싶다’·‘시킬까’·‘사려다 말았음’), 쓰지 않은 말(참음·아낌·굳음·얻어먹음). ‘못 참음’·‘안 매운 떡볶이’·‘못 사서 다이소 5000’·‘미납 과태료 냄’ 은 산 돈·낸 돈이라 그대로다.
// 앞날 날짜가 적힌 기록(future)은 미리 적어 두는 말이라 보지 않는다(‘내일 월세 낼 돈 500000’·‘내일 관리비 15만원 아직 안 냈어’ — V22.9.153). ‘아직 안 먹었어’ 는 사 둔 것일 수 있고(V22.9.153),
// 갚는 말(‘민지가 안 갚음’·‘5만원 갚아야 해’)은 V22.9.176 이 정한 대로 두어 넣지 않는다. ‘15만원 아직 안 냈어’ 처럼 금액 바로 뒤의 말은 V22.9.153 이 먼저 묻는다. ‘조카 줄 용돈’·‘택배 보낼 거’ 처럼 줄·보낼 은 쓴 돈으로 적는 일이 많아 넣지 않는다.
const KAKAO_NOT_YET_CUE_V229185 = /[안못않싶뻔참낌꼈굳]|미[납지입수]|체납|야\s?[함돼됨해되한하할지]|까|려다|얻어|[을낼갈올질살될]\s?(?:거|것|건|꺼|돈|듯|차례)/;
const KAKAO_NOT_YET_THING_V229185 = String.raw`\s?(?:거|것|건|꺼|돈|금액|상태)?(?:임|야|이야|이에요|예요|에요|입니다)?`;
const KAKAO_NOT_YET_MOVED_V229185 = String.raw`(?:받(?:음|았T|은X)|들어\s?(?:옴|왔T|온X)|냄|냈T|낸X|줌|줬T|준X|주(?:심|셨T)|삼|샀T|씀|썼T|쓴X|걷(?:음|었T|은X|힘|혔T)|보냄|보냈T|보낸X|나감|나갔T|나간X|빠(?:짐|졌T|진X|져나감|져나갔T)|탐|탔T|시킴|시켰T|(?:결제|입금|이체|송금|납부|계산|주문|구매|구입|지불|출금|상환)\s?(?:함|했T|됨|됐T|되었T|한X|된X))`
  .replaceAll("T", KAKAO_GAVE_TAIL_V229185).replaceAll("X", KAKAO_NOT_YET_THING_V229185);
const KAKAO_NOT_MOVED_V229185 = new RegExp(String.raw`(?:^|\s)(?:(?:안|못)\s?(?:돌려\s?(?=받))?${KAKAO_NOT_YET_MOVED_V229185}|\S*(?:결제|입금|이체|송금|납부|계산|주문|구매|구입|지불|출금|상환)(?:이\s|가\s|을\s|를\s|\s)?(?:안|못)\s?(?:함|했T|됨|됐T|되었T|한|된)${KAKAO_NOT_YET_THING_V229185}|(?:받|들어오|내|주|사|쓰|걷|보내|나가|빠지|(?:결제|입금|이체|송금|납부|계산|주문|구매|구입)\s?[하되])지\s?(?:를\s|도\s|는\s)?(?:않|못|안)[가-힣]{0,5}${KAKAO_NOT_YET_THING_V229185}|\S*(?:미납|미지급|미입금|미수령|체납)(?:\s?(?:상태|중|됨|함))?(?:임|이야|이에요|입니다)?|참(?:음|았T)|아(?:낌|꼈T)|굳(?:음|었T)|얻어\s?(?:먹음|먹었T|마심|마셨T|탐|탔T)|\S*려다가?\s?(?:말(?:음|았T)|관둠|관뒀T|포기[가-힣]{0,3}|(?:안|못|참)\s?[가-힣]{1,4})|(?:살|시킬|먹을|탈|지를|낼|나갈)\s?뻔(?:함|했T)?)$`.replaceAll("T", KAKAO_GAVE_TAIL_V229185));
const KAKAO_NOT_YET_LATER_V229185 = new RegExp(String.raw`(?:^|\s)(?:(?:내|사|줘|드려|보내|부쳐|써|받아|나가|들어와|[가-힣]{0,4}해)야\s?(?:함|돼|됨|해|되|한다|하는데|하네|지|할\s?(?:듯|거|것|건|돈))[가-힣]{0,4}|(?:살\s?(?:거|것)|(?:받을|낼|나갈|들어올|빠질|빠져나갈|(?:입금|결제|이체|출금)\s?될)\s?(?:거|것|건|꺼|돈|듯|차례))(?:야|임|이야|예요|에요|이에요|입니다)?|\S*고\s?싶(?:다|음|네|어|어요|은데|습니다)|(?:살|시킬|먹을|탈|지를|갈|주문할|결제할|구매할)까(?:\s?(?:말까|말지|고민\s?중?|생각\s?중?))?요?)$`);
function kakaoNotYetV229185(source, future = false) {
  if (future || !KAKAO_NOT_YET_CUE_V229185.test(kakaoPlainTextV229185(source))) return false;
  const text = normalizeText(foldInputWidth(String(source || ""))), spans = findAmountTokenSpans(text);
  if (spans.length !== 1) return false;
  const plain = (part) => part.replace(/[\sㅋㅎㅠㅜ~!.,…]+$/, "").replace(/\s+/g, " ").trim();
  const tail = plain(text.slice(spans[0].end).replace(/^\s?원?(?:을|를|은|는|이|가|도|정도|쯤)?(?=\s|$)/, "")).replace(/^(?:(?:아직도?|여전히|결국|또|그냥)\s)+/, ""), said = tail || plain(text.slice(0, spans[0].start));
  const ends = (pattern) => { const m = pattern.exec(said); return !!m && (!tail || m.index === 0); };
  return ends(KAKAO_NOT_MOVED_V229185) ? !/(?:^|\s)(?:안|못)\s?참/.test(said) : ends(KAKAO_NOT_YET_LATER_V229185);
}

// @build:exports-start
export {
  isKakaoCancelOneV229185, isKakaoDayListTalkV229185, isKakaoNoTalkV229185, isKakaoStopTalkV229185,
  isKakaoUndoTalkV229185, isKakaoWipeTalkV229185, kakaoCommaAfterManV229185,
  kakaoDoubleCountV229185, kakaoEulReulV229185, kakaoFarDayV229185, kakaoFixLikeV229185,
  kakaoFixTargetV229185, kakaoInsteadRowV229185, kakaoLostAmountV229185, kakaoManyDeleteV229185,
  kakaoMoneyBackV229185, kakaoNotYetV229185, kakaoNthWeekV229185, kakaoNumberReadV229185,
  kakaoOtherDayV229185, kakaoPlainAmountHintV229185,
};
// @build:exports-end
