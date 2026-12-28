// @build:imports-start
import { foldInputWidth } from "../client/shared-input-nlu.js";
import {
  KAKAO_DELETE_WORD_V4, KAKAO_EDIT_AMOUNT_V4, KAKAO_EDIT_JOSA_VERB_V4, KAKAO_EDIT_VERB_V4,
} from "./edit-vocabulary.js";
import { kakaoEditCommandHeadV229185 } from "./edit-session-v4.js";
import { isKakaoNoTalkV229185, isKakaoUndoTalkV229185 } from "./plain-talk-v229185.js";
import { findAmountTokenSpans } from "../nlu/transaction-parser.js";
import { amountTextCutV229181, extractAmount, normalizeText } from "../nlu/amount-parser.js";
import { numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

// =====================================================================
// 말해가계부 — 수정(edit) 파서 V4 (동봉 모듈 edit-parser-v4.js 이식본)
// "무한루프 원천 차단 + 이탈율 최소화" 전면 강화판
// ---------------------------------------------------------------------
// 방어선
//  [L1] 오타 허용 fuzzy 매칭 (편집거리 1까지: "지츨자", "금엑" 인식)
//  [L2] 값 자동 추론: 필드 없이 값만 와도 처리 (숫자→금액, 구성원명→지출자,
//       날짜어→날짜, 카드/현금→결제수단)
//  [L3] 추론이 애매하면 예/아니오 확인 단계 (awaiting_confirm)
//  [L4] 탈출 키워드 상시 인식: 취소/그만/됐어/나가기 → 즉시 세션 종료
//  [L5] 도움말 상시 인식: 도움말/도움/? → 전체 사용법
//  [L6] 실패 문구 회전(rotation): 같은 실패 문구 2회 연속 전송 물리적 차단
//  [L7] 전역 동일응답 가드: 어떤 경로든 직전 봇 메시지와 동일하면 변형 강제
//  [L8] 세션 TTL 만료 감지 + 만료 시 친절한 재시작 안내
//  [L9] 실패 시 항상 "복사해서 그대로 보낼 수 있는" 완성 예시 제공 (번호 포함)
//  [L10] 미인식 입력 텔레메트리 반환 → Supabase 적재 → 동의어 사전 지속 개선
// =====================================================================

// ------------------------- 사전 -------------------------
const FIELD_SYNONYMS = {
  amount:   ["금액", "가격", "얼마", "액수", "돈", "값"],
  category: ["분류", "카테고리", "항목", "분류변경"],
  method:   ["결제수단", "결재수단", "수단", "지불수단", "지불방법", "결제방법", "카드변경"],
  content:  ["내용", "이름", "품목", "제목", "메모"],
  date:     ["날짜", "일자", "날자"],
  payer:    ["지출자", "결제자", "결재자", "낸사람", "결제한사람", "지불자", "누가", "사람", "수입자", "받은사람"],
  delete:   ["삭제", "지우기", "지워", "삭제해줘"],
  // V22.9.77 감사 K-4: 수입↔지출 구분. 오타(퍼지) 매칭에서는 뺀다 — "기분"·"부분"·"구경"이 구분으로 읽히면 안 된다.
  type:     ["구분", "구분변경", "수입지출", "지출수입"],
};

// V22.9.77 감사 K-4: 8번은 맨 뒤에 붙인다. 1~7번의 뜻은 예전 그대로다(손에 익은 번호를 바꾸지 않는다).
const FIELD_BY_NUMBER = {
  1: "amount", 2: "category", 3: "method", 4: "content",
  5: "date", 6: "payer", 7: "delete", 8: "type",
};

const FIELD_LABEL = {
  amount: "금액", category: "분류", method: "결제수단",
  content: "내용", date: "날짜", payer: "지출자", delete: "삭제", type: "구분",
};

// V22.9.77 감사 K-4: 구분 값. "수입"·"지출"과 "수입으로"·"지출로 바꿔줘"·"수입 기록"을 같은 값으로 읽는다. 아니면 "".
function kakaoEditTypeValue(textRaw = "") {
  const c = compact(textRaw)
    .replace(/(?:바꿔줘|바꿔주세요|바꿔|바꾸기|변경해줘|변경|수정해줘|수정|해줘|해주세요)$/, "")
    .replace(/(?:으로|로)$/, "")
    .replace(/(?:기록|거래|내역)$/, "");
  if (c === "수입" || c === "income") return "수입";
  if (c === "지출" || c === "expense") return "지출";
  return "";
}

// V22.9.77 감사 K-4: 항목 이름 없이 온 구분 값. "수입으로"·"지출로 바꿔줘"처럼 방향이 있으면 바로 바꾸고, 낱말 하나("수입")는
// 확인을 받는다. 기록과 같은 구분의 낱말 하나("지출" 기록에 "지출")는 바꿀 것이 없으니 예전 해석(항목 이름 오타)에 맡긴다.
function inferKakaoEditTypeChange(textRaw = "", config = {}) {
  const value = kakaoEditTypeValue(textRaw);
  if (!value) return null;
  const bare = compact(textRaw) === value;
  if (bare && value === (config.rowType === "income" ? "수입" : "지출")) return null;
  return { field: "type", value, confidence: bare ? "low" : "high" };
}

function otherTypeWord(session = {}) { return session && session.rowType === "income" ? "지출" : "수입"; }

// V22.9.76 카카오 감사 8: 수입 기록의 사람 칸은 웹(수입자·지출자)과 같이 ‘수입자’라고 부른다. ‘지출자’라고 보내도
// 같은 칸으로 알아듣는다. session.rowType 은 수정 세션을 열 때 기록의 구분으로 정한다(예전 세션은 지출로 본다).
function payerWord(session = {}) { return session && session.rowType === "income" ? "수입자" : "지출자"; }
function fieldLabel(field, session = {}) { return field === "payer" ? payerWord(session) : FIELD_LABEL[field]; }

// V22.9.76 카카오 감사 2: 분류 목록의 기본값은 구분별 표준 분류 이름(CATEGORY_RULES 이름과 기타수입·기타지출)이다.
// 예전 기본 목록은 구분 없이 지출 이름뿐이었고 "의료"·"생활"처럼 표준이 아닌 이름이라 예산 집계에서 빠졌다.
const KAKAO_EDIT_DEFAULT_CATEGORIES = Object.freeze({
  expense: Object.freeze(["외식", "배달", "카페/간식", "장보기", "편의점", "교통", "생활용품", "쇼핑", "의료/병원", "문화/여가", "기타지출"]),
  income: Object.freeze(["급여", "용돈", "환급", "이자배당", "부업/매출", "기타수입"]),
});

const FILLER_TOKENS = new Set([
  "변경", "바꿔", "바꾸기", "바꿔줘", "수정", "수정해줘",
  "으로", "로", "을", "를", "해줘", "해", "좀", "제발",
]);

// [L4] 탈출 / [L5] 도움말 — 어느 단계에서든 최우선 처리
const CANCEL_WORDS = new Set(["취소", "그만", "됐어", "안해", "안할래", "나가기", "종료", "stop", "그만할래"]);
// V22.9.93 Q-37: ‘취소할게’·‘취소요’·‘1번 취소’ 도 세션을 끝내는 말이다. 예전에는 내용 칸의 값으로 저장됐다.
const KAKAO_EDIT_CANCEL_TALK = /^(?:\d{1,2}번)?(?:수정)?(?:취소|그만)(?:요|해요?|해줘|해주세요|할게요?|할래요?|합니다|하기)?$/;
const HELP_WORDS   = new Set(["도움말", "도움", "help", "?", "사용법", "어떻게"]);
const YES_WORDS    = new Set(["네", "응", "예", "맞아", "맞음", "ㅇㅇ", "ㅇ", "yes", "y", "그래", "웅"]);
const NO_WORDS     = new Set(["아니", "아니오", "아니요", "ㄴㄴ", "ㄴ", "no", "n", "노"]);

// [L2] 값 자동 추론용 사전
const DATE_WORDS = new Set(["오늘", "어제", "그제", "그저께", "엊그제", "내일", "모레"]);
const METHOD_WORDS = ["현금", "체크카드", "신용카드", "카드", "계좌이체", "이체", "페이", "카카오페이", "네이버페이", "삼성페이"];

const KAKAO_EDIT_ANSWER_END = new RegExp(String.raw`\s+(?:${KAKAO_EDIT_VERB_V4}|할게요?|할래요?|해요|합니다)$`);
const KAKAO_EDIT_ANSWER_JOSA_END = new RegExp(String.raw`(으로|로)\s*${KAKAO_EDIT_JOSA_VERB_V4}$`);
// ‘5000원으로’·‘5000원이요’·‘5천원입니다’·‘오천으로’·‘5000원 맞아요’·‘아니 5000원’: 금액만 보낸 답이다.
const KAKAO_AMOUNT_ANSWER_V4 = new RegExp(String.raw`^(?:(?:아니(?:요|오)?|아뇨|네|예|응|그럼|그냥|다시)[,\s]+)?(${KAKAO_EDIT_AMOUNT_V4}|[일이삼사오육칠팔구십백천만억\s]*[십백천만억])\s*(?:(?:으로|로)요?|이?요|입니다|이에요|예요|이야|야|임|이다|(?:이\s*)?맞(?:아요?|습니다|음))?$`);
// ‘커피 5000원으로 바꿔줘’: 세션의 기록을 되짚어 말한 금액 고치기다.
const KAKAO_NAMED_AMOUNT_ANSWER = new RegExp(String.raw`^\S.*?\s(${KAKAO_EDIT_AMOUNT_V4})\s*(?:으로|로)$`);
// V22.9.93 Q-60: 지우는 말만 있을 때만 지운다. ‘삭제하지 마’·‘삭제 취소’·‘삭제 말고 금액 5000’·‘7번 금액 5000’ 이 낱말 머리만 보고 기록을 지웠다.
const KAKAO_PLAIN_DELETE = new RegExp(String.raw`^(?:7\s*번?|지우기|${KAKAO_DELETE_WORD_V4})$`);
// V22.9.191: 번호 뒤에 적은 말이 지우는 말인가(‘수정 01번 7’·‘수정 01번 삭제할게’) — 창은 묻지 않고 바로 지운다.
const isKakaoEditEraseV229191 = (rest = "") => KAKAO_PLAIN_DELETE.test(normalize(rest));
// V22.9.93 Q-32: 칸 이름 뒤의 질문·불평·지우기 말은 바꿀 값이 아니다(‘아까 거 내용 뭐였지’ 가 메모를 ‘뭐였지’ 로 덮어썼다). ‘지우개’·‘맞춤’·‘이상형’ 은 값이라 낱말째로 본다.
const KAKAO_EDIT_COMPLAINT = String.raw`틀렸(?:어요?|네|음|다)?|틀려(?:요)?|틀림|잘못(?:됐어요?|됐네|됐음|됨|되었어요?)?|이상(?:해요?|함|한데|하네|합니다)|아니(?:야|에요|잖아|지)|아닌(?:데|듯|것\s*같아)`;
const KAKAO_EDIT_NOT_VALUE = new RegExp(String.raw`(?:^|\s)(?:뭐(?:야|예요|에요|임|냐|니|지|였지|였어요?|였더라|더라)?|얼마(?:야|예요|에요|임|냐|니|지|였지|였어요?)|언제(?:야|예요|에요|임|냐|니|지|였지|였어요?)|왜|어때요?|어떻게(?:\s*돼)?|확인(?:\s*해\s*(?:줘|주세요)?|\s*좀)?|알려(?:\s*(?:줘요?|주세요))?|보여(?:\s*(?:줘요?|주세요))?|맞(?:아요?|지|죠|나요?|니|냐|습니까|음)?|${KAKAO_EDIT_COMPLAINT}|지워(?:줘|주세요|요)?|지우기|삭제(?:해(?:줘|주세요)?)?|없애(?:줘|주세요)?|비워(?:줘|주세요)?|몰라(?:요)?)\s*[?？!]*$`);
const KAKAO_EDIT_COMPLAINT_REST = new RegExp(String.raw`^(\S+)\s+(?:${KAKAO_EDIT_COMPLAINT})\s*[?？!]*$`);

// ------------------------- 유틸 -------------------------
function normalize(s) {
  return String(s || "").trim().replace(/\s+/g, " ");
}

function compact(s) {
  return normalize(s).replace(/\s/g, "").toLowerCase();
}

// 받침 유무에 따라 을/를, 으로/로 조사만 반환 — "지출자을(를)" 같은 어색함 제거
// 숫자로 끝나면 읽는 소리 기준 (0,3,6→받침 있음 / 1,7,8→ㄹ받침 / 2,4,5,9→받침 없음)
// V22.9.152 검토: 칠·팔도 ㄹ 받침이라 ‘으로’ 가 아니라 ‘로’ 다(‘민지7’로·‘8’로 — 예전에는 1만 ㄹ 로 보아 ‘민지7’으로).
function josa(word, pair) {
  const last = String(word).trim().slice(-1);
  let hasBatchim = false, isRieul = false;
  if (/[0-9]/.test(last)) {
    hasBatchim = "013678".includes(last);
    isRieul = "178".includes(last); // 일·칠·팔 = ㄹ 받침
  } else {
    const code = last.charCodeAt(0);
    const isHangul = code >= 0xac00 && code <= 0xd7a3;
    const jong = isHangul ? (code - 0xac00) % 28 : 0;
    hasBatchim = isHangul && jong !== 0;
    isRieul = jong === 8;
  }
  if (pair === "을를") return hasBatchim ? "을" : "를";
  if (pair === "으로로") return hasBatchim && !isRieul ? "으로" : "로";
  return "";
}

// [L1] 편집거리 (레벤슈타인) — 짧은 한글 단어 오타 허용용
function editDistance(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 1) return 99;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[m][n];
}

// 토큰 → 필드: 정확일치 단계 (번호 → 완전일치 → 접두일치)
function tokenToField(tokenRaw) {
  const token = normalize(tokenRaw).replace(/번$/, "");
  if (/^[1-8]$/.test(token)) return FIELD_BY_NUMBER[Number(token)];
  const c = compact(token);
  if (!c) return null;
  for (const [field, words] of Object.entries(FIELD_SYNONYMS)) {
    // 한 글자 동의어(돈·값)는 접두로 보지 않는다. "돈까스 12000원"이 금액 변경이 되면 안 된다.
    if (words.some((w) => c === w || (w.length >= 2 && c.startsWith(w)))) return field;
  }
  return null;
}

// [L1] fuzzy 단계 — 반드시 "고신뢰 값 추론" 검사 이후에만 호출할 것.
//      (안 그러면 "엄마"→"얼마(금액)", "어제"→"삭제" 같은 오인 발생)
function tokenToFieldFuzzy(tokenRaw) {
  const c = compact(normalize(tokenRaw).replace(/번$/, ""));
  // V22.9.93 Q-60: ‘수정’·‘변경’ 은 칸 이름의 오타가 아니다(‘수정 바랍니다’ 가 결제수단이 됐다).
  if (!c || c.length < 2 || FILLER_TOKENS.has(c)) return null;
  for (const [field, words] of Object.entries(FIELD_SYNONYMS)) {
    if (field === "type") continue; // V22.9.77 감사 K-4: 구분은 정확히 쓴 말만 받는다(기분·부분 ≠ 구분).
    if (field === "delete") continue; // V22.9.93 Q-60: 오타로 지우지 않는다(‘세제 8000’·‘어제 커피 4500’·‘지갑 30000원’ 이 묻지도 않고 기록을 지웠다).
    if (words.some((w) => w.length >= 2 && editDistance(c, w) <= 1)) return field;
  }
  return null;
}

// T6: 수정 세션 중 이 입력이 항목 이름(오타 포함)이나 1~7 번호로 시작하는지. 아니면서 금액과 내용을 갖춘
// 문장("점심 12000원 국민카드")은 수정 값이 아니라 새 기록이다.
// V22.9.76 감사 B-3: 끝난 수정 세션 뒤에 온 말이 수정 값 모양인지 본다("금액 13000", "지출자 엄마", "3", "6번 엄마").
// 새 기록의 첫 낱말이 우연히 필드 이름으로 시작하는 경우("사람들 회식 5만원")는 피하려고, 앞 낱말이 필드 이름이나
// 메뉴 번호와 똑같을 때만 맞다고 본다.
function isExactKakaoEditFieldStart(textRaw = "") {
  const token = (normalize(textRaw).split(" ")[0] || "").replace(/번$/, "");
  if (/^[1-8]$/.test(token)) return true;
  const c = compact(token);
  return !!c && Object.values(FIELD_SYNONYMS).some((words) => words.includes(c));
}

function startsWithKakaoEditField(textRaw = "") {
  const first = normalize(textRaw).split(" ")[0] || "";
  return !!(tokenToField(first) || tokenToFieldFuzzy(first));
}

// V22.9.93 Q-23: ‘결제수단 현금으로’·‘분류 외식으로’·‘날짜 어제로’·‘내용 점심으로’ 의 조사가 값으로 저장됐다(결제수단이 ‘현금으로’ 가 됐다). 칸이 정해진 값은 조사를 뗀다.
// V22.9.93 Q-34: 무조건 떼면 ‘종로’ 가 ‘종’, ‘현대카드 제로’ 가 ‘현대카드 제’ 가 됐다. ‘로’ 는 받침이 없거나 ㄹ 받침 뒤에, ‘으로’ 는 그 밖의 받침 뒤에 온다.
// 규칙에 어긋나거나 ‘로’ 앞이 한 글자이거나 낱말 자체면 이름의 일부다. 등록된 이름은 먼저 본다. 숫자 뒤의 조사는 뗀다(Q-43 ‘날짜 7/3으로’).
const KAKAO_EDIT_RO_WORD = /^(?:앞으로|뒤로|위로|새로|따로|바로|서로|그대로|제대로|대학로|을지로|퇴계로|충무로|세종로|청계로|테헤란로|고속도로|교차로|마시멜로|레트로|메트로|히어로|.+대로|.*(?:콜라|펩시|사이다|카드|맥주)제로|.*(?:맥북|패드|갤럭시|에어팟)프로)$/;

function stripKakaoEditDirection(field, value, config = {}) {
  const text = normalize(value);
  const known = field === "method" ? [...METHOD_WORDS, ...(config.methods || [])]
    : field === "category" ? config.categories || []
      : field === "payer" ? config.members || [] : [];
  if (known.some((name) => compact(name) === compact(text))) return text;
  const found = text.match(/^(.*?\S)\s*(으로|로)요?$/);
  if (!found) return text;
  const [, stem, particle] = found;
  if (known.some((name) => compact(name) === compact(stem)) || /\d$/.test(stem)) return stem;
  // V22.9.93 Q-70: 고치는 말이 없으면 내용의 ‘로’ 는 두 글자 낱말 뒤에서만 조사다. ‘택시로’ 는 답이지만 ‘맥북프로’·‘고속도로’·‘마시멜로’ 는 끝 글자가 잘렸다.
  if (field === "content" && particle === "로" && !config.directed && stem.split(" ").pop().length > 2) return text;
  const code = stem.charCodeAt(stem.length - 1);
  const jong = code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 : 0;
  const word = stem.split(" ").pop();
  if ((particle === "로") !== (jong === 0 || jong === 8)) return text;
  if ((particle === "로" && word.length < 2) || KAKAO_EDIT_RO_WORD.test(word + particle)) return text;
  return stem;
}

// V22.9.93 Q-31: 세션 답의 앞뒤 말을 뗀다. ‘5000원으로 바꿔줘’·‘5000원이요’·‘5000원 맞아요’·‘아니 5000원’ 이 값으로 읽히지 않거나 메모에 그대로 남았다.
// V22.9.93 Q-61: 끝맺음을 뗀 뒤에도 금액 전체를 본다. ‘2만 5천원으로 바꿔줘’ 가 끝 낱말만 읽혀 5,000원이 됐다.
// V22.9.93 Q-70: 끝맺음이 없으면 받은 말 그대로다(‘아니 그게’ 가 ‘그게’ 가 됐다). 뒤의 ‘변경’·‘수정’ 은 이름의 일부일 수 있다(‘주소 변경’·‘바지 수정’).
// V22.9.93 Q-88: ‘라떼로 변경’·‘현금으로 변경’ 의 조사 뒤 ‘변경’ 은 고치는 말이다(메모가 ‘라떼로 변경’ 이 되거나 다시 물었다). ‘경로 변경’·‘도로 수정’ 처럼 ‘로’ 앞이 한 글자이면 이름이다.
function kakaoEditAnswerText(textRaw = "") {
  const text = normalize(textRaw);
  const plain = text.replace(/^(?:아니(?:요|오)?|아뇨)[,\s]+/, "");
  const amount = kakaoAmountAnswerValue(plain.replace(/\s*(?:정도|쯤|가량)(?:이?요|입니다|이에요|예요)?$/, ""));
  if (amount) return amount;
  const spoken = normalize(plain.replace(KAKAO_EDIT_ANSWER_JOSA_END, "$1").replace(KAKAO_EDIT_ANSWER_END, "")) || plain;
  const spokenAmount = kakaoAmountAnswerValue(spoken);
  if (spokenAmount) return spokenAmount;
  const changed = plain.match(/(\S+)\s+(?:변경|수정|정정)$/)?.[1] || "";
  const directed = /으로$/.test(changed) || (/\S{2,}로$/.test(changed) && !KAKAO_EDIT_RO_WORD.test(changed));
  return spoken === plain || (changed && !directed) ? text : spoken;
}

function kakaoAmountAnswerValue(textRaw = "") {
  return (normalize(textRaw).match(KAKAO_AMOUNT_ANSWER_V4)?.[1] || "").trim();
}

// 금액 뒤나 앞에 다른 말이 붙은 답인지 본다. 금액만 있는 ‘5000원’ 은 기록으로 저장해 온 입력이라 들지 않는다.
function isKakaoAmountAnswer(textRaw = "") {
  const value = kakaoAmountAnswerValue(textRaw);
  return !!value && value !== normalize(textRaw);
}

// V22.9.169 K-1(12-13 Codex 정밀 검토 C02): 금액만 있는 답(‘13000’·‘1만3천원’) — isKakaoAmountAnswer 가 빼는 꼴이다. 금액 단계의 수정 창이 끝난 바로 뒤에 같은 사람이
// 보낸 이 꼴만 끝났다고 알리는 데 쓴다(edit-flow-v4.js). 창이 없을 때의 맨 금액 기록은 예전 그대로다.
// V22.9.169 K-1(Codex 처음 검토 P1·P2): 창 안에서 금액으로 받는 꼴과 같게 본다 — 글 전체가 금액 단계의 금액 읽기(normalizeKakaoEditAmountValue — ‘1만삼천원’·‘1만 삼천원’·
// ‘일만3천원’ 도 받는다)로 읽히는 한 금액일 때다. 단위 없는 한 자리(‘1’ — 창 안에서도 다시 묻는다)·0 은 빼고, 읽은 금액(‘13000’)을 돌려준다(아니면 빈 글).
// 금액 상한은 부르는 쪽이 본다(edit-flow-v4.js — MAX_TRANSACTION_AMOUNT).
function isKakaoBareAmountAnswerV229169(textRaw = "") {
  const value = normalizeKakaoEditAmountValue(textRaw);
  const amount = Number(value || 0);
  return Number.isSafeInteger(amount) && amount > 0 && !kakaoEditSmallAmountV229126(textRaw, value) ? String(amount) : "";
}

// V22.9.169 K-1(Codex 재검토 P1): 금액 칸 이름으로 시작한 글(‘금액 0…012345원’)의 금액 — 칸 이름 뒤가 위 맨 금액 꼴일 때만 읽은 금액(아니면 빈 글).
// 창이 끝난 뒤 안내가 40자 넘는 글을 옮겨 적지 않을 때 그 금액으로 명령을 적는 데 쓴다(예전에는 예시 13000 을 적어, 그대로 보내면 13,000원으로 고쳤다).
function kakaoEditNamedFieldAmountV229169(textRaw = "") {
  const words = normalize(textRaw).split(" ").filter(Boolean);
  if (words.length < 2 || tokenToField(words[0]) !== "amount") return "";
  return isKakaoBareAmountAnswerV229169(words.slice(1).join(" "));
}

// V22.9.93 Q-73: ‘서류 확인’·‘주문 잘못’ 은 내용이다. 끝말이 ‘확인’·‘잘못’ 이면 혼자 쓰거나 칸 이름·‘이거’ 뒤에 올 때만 값이 아니다.
function isKakaoEditNotValue(textRaw = "") {
  const text = normalize(textRaw);
  if (!KAKAO_EDIT_NOT_VALUE.test(text)) return false;
  const soft = text.match(/^(.+)\s(?:확인|잘못)$/);
  return !soft || soft[1].split(" ").some((word) => tokenToField(word.replace(/(?:을|를|은|는|이|가)$/, "")) || /^(?:이거|그거|저거|이것|그것|기록|방금|아까)$/.test(word));
}

// ‘방금 금액 틀렸어’ 처럼 칸을 짚은 불평이면 그 칸 이름을 준다. 값을 묻는 세션을 연다(안내만 하면 다음 말 ‘5000원’ 이 새 기록이 된다).
function kakaoEditComplaintField(textRaw = "") {
  const word = normalize(textRaw).match(KAKAO_EDIT_COMPLAINT_REST)?.[1] || "";
  return word && tokenToField(word) ? word : "";
}

function kakaoEditNamedAmount(textRaw = "") {
  const text = normalize(textRaw);
  if (startsWithKakaoEditField(text) || /(?:^|\s)\d{1,2}\s*번(?:\s|$)/.test(text) || KAKAO_EDIT_TWO_AMOUNTS.test(text)) return "";
  const amount = (text.match(KAKAO_NAMED_AMOUNT_ANSWER)?.[1] || "").trim();
  return isKakaoClearAmount(amount) ? amount : "";
}

// V22.9.93 Q-62: 내용과 함께 말한 숫자는 금액이 분명할 때만 금액이다(‘세트 2로’·‘아이폰 15로’·‘사이즈 270으로’ 가 금액이 됐다).
function isKakaoClearAmount(value = "") {
  return /원$|[십백천만억]|\d,?\d{3}/.test(String(value).trim());
}

// V22.9.93 Q-31: ‘금액은 5000원’·‘내용 점심으로 바꿔줘’ 의 칸 이름이 값으로 남았다. 묻고 있는 칸의 이름만 뗀다.
// V22.9.93 Q-70: 조사나 고치는 말이 없으면 낱말이 값의 일부다(‘이름 없는 식당’·‘메모 작성’·‘내용 증명’ 의 앞 낱말이 잘렸다). 금액 칸은 숫자 앞의 이름이라 그대로 뗀다.
function stripKakaoEditFieldWord(field, textRaw = "", directed = false) {
  const [first, ...rest] = normalize(textRaw).split(" ");
  const word = first.replace(/(?:을|를|은|는|이|가)$/, "");
  const named = (FIELD_SYNONYMS[field] || []).some((name) => name === first || name === word);
  return rest.length && named && (word !== first || directed || field === "amount") ? rest.join(" ") : normalize(textRaw);
}

// V22.9.93 Q-83: ‘결제 카드로’·‘생일 카드로’·‘월급 페이로’ 를 끝말만 보고 결제수단 ‘결제 카드’ 로 저장했다. 띄어 쓴 값은 카드사·회사·사람의 것일 때만 결제수단이고, 앞의 ‘결제’ 는 칸 이름이다.
const KAKAO_EDIT_PAY_HEAD = /^(?:결제|결재|지불)\s+(.+)$/;
const KAKAO_EDIT_CARD_OWNER = /^(?:신한|현대|삼성|국민|KB|우리|롯데|하나|농협|NH|BC|비씨|카카오|토스|네이버|애플|구글|쿠|스마일|쓱|SSG|제로|우체국|씨티|기업|IBK|수협|신협|새마을|카뱅|케이뱅크|법인|회사|개인|남편|아내|와이프|신랑|엄마|아빠|언니|오빠|누나|형|동생|아들|딸|내|제|체크|신용|교통)\s*(?:체크|신용)?(?:카드|페이)$/i;

// V22.9.93 Q-105 (독립 검토 6회차): 조사를 뗀 값이 ‘카드’·‘페이’ 로 끝나기만 해도 결제수단이 되어 ‘방금 거 포토카드로’ 가 확인 없이 고쳐졌다. 조사를 뗀 값은 표에 있는 이름만 바로 고친다. 단위 글자 하나(‘방금 거 백으로’)는 금액이 아니다.
// [L2] 값만 보고 필드 추론. config.members = 그룹 구성원 이름 배열
function inferFieldFromValue(textRaw, config = {}, depth = 0) {
  const c = compact(textRaw);
  if (!c || depth > 2) return null;
  // V22.9.93 Q-23: 조사를 뗀 값이 결제수단·날짜·구성원·분류·금액이면 그 칸이다(‘현금으로’·‘어제로’·‘외식으로’·‘5000원으로’). 숫자도 ‘원’ 도 없는 금액 꼴은 뺀다(‘일로’ 가 1원이 되면 안 된다).
  const stem = normalize(textRaw).replace(/\s*(?:으로|로)요?$/, "");
  if (stem && compact(stem) !== c) {
    const direct = inferFieldFromValue(stem, config, depth + 1);
    // V22.9.93 Q-36: ‘01번 2로 바꿔줘’ 가 2원이 됐다. 두 자리까지의 맨 숫자는 금액으로 보지 않는다.
    if (direct?.confidence === "high" && (direct.field !== "amount" || /\d{3}|[십백천만억]|원$/.test(stem)) && (direct.field !== "method" || METHOD_WORDS.some((word) => compact(word) === compact(stem)) || (config.methods || []).some((word) => compact(word) === compact(stem)) || KAKAO_EDIT_CARD_OWNER.test(stem))) return direct;
    if ((config.categories || []).includes(stem)) return { field: "category", value: stem, confidence: "high" };
  }
  const paidWith = KAKAO_EDIT_PAY_HEAD.exec(stem);
  const paidMethod = paidWith ? inferFieldFromValue(paidWith[1], config, depth + 1) : null;
  if (paidMethod?.field === "method") return paidMethod;
  // 숫자(+원) → 금액
  // V22.9.93 Q-33: 공백을 지운 값을 읽어 ‘5000 3000’ 이 50,003,000원이 됐다. 숫자 묶음이 둘이면 금액이 아니다.
  if (/^\d[\d,]*원?$/.test(c) && !KAKAO_EDIT_TWO_AMOUNTS.test(normalize(textRaw))) return { field: "amount", value: c.replace(/[원,]/g, ""), confidence: "high" };
  // 날짜 표현 → 날짜
  if (DATE_WORDS.has(c) || /^\d{1,2}월\d{1,2}일$/.test(c) || /^\d{1,2}[\/.]\d{1,2}$/.test(c)) {
    return { field: "date", value: normalize(textRaw), confidence: "high" };
  }
  // V22.9.37 감사 NEW-8: "50억"·"1만3천원"처럼 단위가 붙은 금액 표기도 금액이다. 내용으로 넘기면 "내용을 '50억'으로
  // 바꾸는 건가요?"라고 되묻게 된다. 20억 상한은 반영 단계가 새 기록·한 줄 수정과 같은 문구로 거절한다.
  if (/[\d일이삼사오육칠팔구십백천만억]/.test(c) && !/^\d+$/.test(c) && !/^[십백천만억]$/.test(c)) {
    const unitAmount = normalizeKakaoEditAmountValue(textRaw);
    if (unitAmount) return { field: "amount", value: unitAmount, confidence: "high" };
  }
  // 구성원 이름 → 지출자
  const members = (config.members || ["엄마", "아빠", "아들", "딸"]).map(compact);
  if (members.includes(c)) return { field: "payer", value: normalize(textRaw), confidence: "high" };
  // 결제수단 어휘 → 결제수단 (등록 카드명 포함 가능: config.methods)
  const methods = [...METHOD_WORDS, ...(config.methods || [])];
  // 숫자가 섞인 문장("12000원 국민카드")은 결제수단 이름이 아니다.
  const spacedText = normalize(textRaw);
  const spacedValue = spacedText.includes(" ") && !KAKAO_EDIT_CARD_OWNER.test(spacedText) && !(members.includes(compact(spacedText.split(" ")[0])) && /\s(?:체크|신용)?(?:카드|페이)$/.test(spacedText));
  if (!/\d/.test(c) && methods.some((w) => c === compact(w) || (!spacedValue && (c.endsWith("카드") || c.endsWith("페이"))))) {
    return { field: "method", value: normalize(textRaw), confidence: "high" };
  }
  // 그 외 짧은 텍스트 → 내용일 가능성. 확신 낮음 → [L3] 확인 단계로
  // 단, 자모 나열(ㅁㄴㅇㄹ/ㅋㅋㅋ)이나 특수문자 나열은 의미 없는 입력으로 간주해 제외
  const meaningless = /^[ㄱ-ㅎㅏ-ㅣ]+$/.test(c) || /^[^가-힣a-z0-9]+$/.test(c);
  if (!meaningless && c.length <= 10) {
    return { field: "content", value: stripKakaoEditDirection("content", textRaw, config), confidence: "low" };
  }
  return null;
}

// ------------------------- 파서 -------------------------
// 우선순위: ①정확 필드 매칭 → ②고신뢰 값 추론 → ③fuzzy 필드 매칭 → ④저신뢰 값 추론
// ②가 ③보다 앞이어야 "엄마"(지출자 값)가 "얼마"(금액 필드)로 오인되지 않음
// 처음 기록할 때 쓴 표기를 수정에도 그대로 쓸 수 있어야 한다. `점심 6만원`은 받아 주면서
// `수정 01번 금액 6만원`은 "숫자만 보내주세요"로 되돌리면, 앱이 아는 말을 사용자가
// 다시 배워야 한다. 입력 경로와 같은 추출기를 쓰되 금액처럼 생긴 문구만 통과시킨다.
const KAKAO_EDIT_AMOUNT_SHAPE = /^[0-9.,\s원억만천백십일이삼사오육칠팔구영공하나둘셋넷다섯여섯일곱여덟아홉]+$/;
// V22.9.93 Q-63: 부호를 지우고 읽어 ‘5000, 3000’ 이 50,003,000원, ‘1. 5000’ 이 1원이 됐고 ‘3만 2만’·‘5천 3천’ 은 더해졌다. 자릿수 쉼표가 아닌 쉼표와 같은 단위의 되풀이는 금액이 둘이다.
// V22.9.93 Q-105: 금액이 둘로 읽히는 값(‘만 5000’·‘이만 5000원’·‘3만원 5천원’)을 앞 금액만 받아 10,000원으로 고쳤다(운영에도 있었다). 받지 않고 다시 묻는다.
const KAKAO_EDIT_TWO_AMOUNTS = /\d\s*원?\s+\d|\d\s*원?\s*[.,]\s+\d|\d,(?!\d{3}(?:\D|$))\d|([억만천백])\s*원?[\s,]+\d+\s*\1/;

function normalizeKakaoEditAmountValue(textRaw = "") {
  // V22.9.93 Q-21: ‘01번 금액 12.000원’ 이 12원으로 바뀌었다. 거래 문장과 같은 입구로 점 자릿수를 읽는다.
  // V22.9.185 N39: ‘수정 01번 금액 5000이요’·‘금액 5000원이에요’ 의 끝말을 뗀다(값만 묻는 자리의 ‘5000이요’ 는 예전부터 받았다).
  const text = normalizeText(foldInputWidth(textRaw)).replace(/([\d원])\s?(?:이?요|이?에요|예요|입니다|임)$/, "$1");
  // V22.9.181 R5: 이어 쓴 금액의 한쪽만 읽히는 값(‘2천만3천원’ → 3,000원)으로 바꾸지 않는다.
  if (!text || KAKAO_EDIT_TWO_AMOUNTS.test(text) || findAmountTokenSpans(text).length > 1 || amountTextCutV229181(text)) return null;
  const plain = text.replace(/[원,\s]/g, "");
  if (/^\d+$/.test(plain)) return plain;
  if (!KAKAO_EDIT_AMOUNT_SHAPE.test(text)) return null;
  const found = extractAmount(text);
  return found && found.amount > 0 ? String(Math.round(found.amount)) : null;
}

// V22.9.131 (독립 검토 1 — 2번, 2 — 2·3번, 3 — 6번): 금액 칸 이름에 수를 붙여 쓴 첫 낱말인가(‘금액1만’·‘금액13000원’·‘금액은5000원’·‘금액이만원’·‘금액:1만’).
// 예전에는 ‘금액1만 3천원’·‘금액:1만 3천원’ 이 첫 낱말에 붙은 1만을 버리고 뒤 낱말만 읽어 3,000원으로 고쳤다. 붙여 쓴 수는 읽지 않는다 — 조사인지 수인지 알 수
// 없는 꼴이 섞여 있어서(‘금액만5천원’ 은 5,000원인가 15,000원인가) 값을 정하지 않고 묻는다(‘얼마로 바꿀까요?’). 붙은 것이 수가 아니면(‘금액변경 13000’·‘가격표’)
// 이 판 전과 같다(2차 수정은 붙은 수를 금액으로 읽어 ‘금액만5천원’ 을 5,000원으로 고쳤고, 수가 아닌 꼬리까지 값에 넣어 ‘금액변경 13000’ 을 되물었다).
//  - (조사 하나, 기호 몇 개 뒤) 숫자로 시작하는 꼬리(‘금액13000원으로요’·‘금액은5000원’·‘금액:1만’·‘가격2배’)이거나,
//  - 낱말 끝까지 한글 수로 된 꼬리인데 ‘원’ 으로 끝나거나(‘금액만원’·‘금액이만원’·‘가격천원으로’) 수 글자가 둘 이상일 때(‘금액삼만’·‘금액이만’)다.
//  - ‘만’·‘이’ 하나는 조사다: ‘금액만’·‘금액이’·‘금액만으로 5000원’ 은 이 판 전과 같다(독립 검토 3 — 3차 수정은 ‘금액만으로’ 를 붙여 쓴 수로 보고 되물었다).
function isKakaoEditGluedAmountHead(tokenRaw = "") {
  const token = normalize(tokenRaw);
  const name = FIELD_SYNONYMS.amount.filter((word) => word.length >= 2 && token.startsWith(word)).sort((a, b) => b.length - a.length)[0] || "";
  if (!name) return false;
  const tail = token.slice(name.length);
  if (/^(?:은|는|이|가|을|를|만|도)?[^0-9A-Za-z가-힣\s]{0,3}\d/.test(tail)) return true;
  const korean = tail.match(/^(?:은|는|가|을|를|도)?([일이삼사오육칠팔구십백천만억][\d,.일이삼사오육칠팔구십백천만억]{0,24})(원?)(?:으로|로)?[,.!?~…]{0,3}$/);
  return !!korean && (korean[2] === "원" || korean[1].split(",").join("").split(".").join("").length >= 2);
}

// V22.9.131 (독립 검토 1 — 3번, 독립 검토 2 — 1·6번): 분류·결제수단 칸의 값에 금액 낱말이 들어 있는가. 닫힌 꼴 하나다 — 낱말 머리부터 수 글자(숫자·쉼표·점·
// 한글 수)로만 된 덩어리에 ‘원’ 이 붙고(‘5000원’·‘1만3천원’·‘3만5000원’·‘오천원’·‘5천 5백원’ 의 뒤 낱말), 그 뒤가 낱말 끝이거나 짧은 끝말(이요·요·짜리·어치·에·으로·로)일 때.
// 덩어리에는 숫자나 큰 단위(백·천·만·억)가 하나는 있어야 한다 — ‘사원 식당’·‘구원’·‘일원’ 은 금액이 아니다. ‘원’ 이 없는 수(‘5만 포인트’·‘10만 적금’·‘카드 1234’)와
// 낱말 안의 금액 꼴(‘5만원권’·‘만원의행복’)도 아니다. 등록된 이름과 똑같은 값은 보지 않는다. 되풀이에는 상한을 둔다.
const KAKAO_EDIT_VALUE_MONEY = /(?:^|\s)(?=[\d,.일이삼사오육칠팔구십백천만억]{0,23}[\d백천만억])[\d,.일이삼사오육칠팔구십백천만억]{1,24}\s?원(?:이요|요|짜리|어치|에|으로|로)?(?=\s|$)/;
function kakaoEditValueHasMoney(field, valueRaw, config = {}) {
  const value = normalize(valueRaw);
  const known = field === "method" ? [...METHOD_WORDS, ...(config.methods || [])] : config.categories || [];
  if (known.some((name) => compact(name) === compact(value))) return false;
  return KAKAO_EDIT_VALUE_MONEY.test(value);
}

function parseEditInput(textRaw, config = {}) {
  const text = normalize(textRaw);
  if (!text) return null;

  const tokens = text.split(" ");

  const buildFieldResult = (field) => {
    const valueTokens = tokens.slice(1).filter((t) => {
      const clean = t.replace(/[,.!?]/g, "");
      return clean && !FILLER_TOKENS.has(clean) && tokenToField(clean) !== field;
    });
    // V22.9.131: 금액 칸 이름에 수를 붙여 쓴 말(‘금액1만 3천원’)은 값을 정하지 않는다(묻는다) — isKakaoEditGluedAmountHead. 그 밖에는 이 판 전과 같다.
    let value = field === "amount" && isKakaoEditGluedAmountHead(tokens[0]) ? null : valueTokens.join(" ") || null;
    if (value) value = stripKakaoEditDirection(field, value, config);
    if (field === "amount" && value) value = normalizeKakaoEditAmountValue(value);
    if (field === "delete") value = "confirm";
    if (field === "type") {
      // V22.9.77 감사 K-4: "구분 수입"·"구분을 지출로"·"구분수입"(붙여 씀)·"8 수입"을 같은 값으로 읽는다. 값이 없으면
      // null(반대 구분으로 바꿀지 묻는다), 알 수 없는 값이면 invalid 로 표시해 다시 묻는다.
      const head = compact(tokens[0]).replace(/번$/, "");
      const word = FIELD_SYNONYMS.type.filter((w) => head.startsWith(w)).sort((a, b) => b.length - a.length)[0] || "";
      const glued = word ? head.slice(word.length).replace(/^(?:을|를|은|는|이|가)/, "") : "";
      const raw = [glued, ...valueTokens].filter(Boolean).join(" ");
      const typed = raw ? kakaoEditTypeValue(raw) : "";
      return typed ? { field, value: typed, via: "field" } : { field, value: null, ...(raw ? { invalid: raw } : {}), via: "field" };
    }
    return { field, value, via: "field" };
  };

  // ① 정확 필드 매칭
  const exact = tokenToField(tokens[0]);
  if (exact) return buildFieldResult(exact);

  // V22.9.181 R5: 금액 글자뿐인데 이어 쓴 금액의 일부만 읽히는 값(‘01번 2천만3천원으로 바꿔줘’·‘500 000원’)은 금액 칸이다 — 값을 정하지 않고 얼마인지 묻는다(예전에는 3,000원으로 고치거나
  // ‘내용을 '500 000원'으로 바꾸는 건가요?’ 로 물었다).
  const cutAmount = stripKakaoEditDirection("amount", text, config);
  if (KAKAO_EDIT_AMOUNT_SHAPE.test(cutAmount) && amountTextCutV229181(cutAmount)) return { field: "amount", value: null, via: "infer" };

  // ② 고신뢰 값 추론 (숫자/구성원명/날짜어/결제수단)
  const inferred = inferFieldFromValue(text, config);
  if (inferred && inferred.confidence === "high") return { ...inferred, via: "infer" };

  // ②-2 V22.9.77 감사 K-4: 구분 값("수입으로", "지출로 바꿔줘", "수입"). ③보다 앞이어야 "수입"이 ‘수입자’ 오타로 읽히지 않는다.
  const typeChange = inferKakaoEditTypeChange(text, config);
  if (typeChange) return { ...typeChange, via: "infer" };

  // ③ fuzzy 필드 매칭 (오타: "지츨자")
  const fuzzy = tokenToFieldFuzzy(tokens[0]);
  if (fuzzy) {
    // V22.9.93 Q-60: 오타로 읽은 칸의 값은 바로 넣지 않고 묻는다(‘가스 40000’·‘01번 가방 30000’ 이 금액을, ‘수박 20000’ 이 결제수단을 덮어썼다).
    const result = buildFieldResult(fuzzy);
    if (!result.value) return result;
    // 숫자만 남았으면 오타 칸의 값이 아니다(‘01번 수건 12000’ 을 결제수단 ‘12000’ 으로 물었다).
    if (fuzzy === "amount" || !/^[\d,.\s]+원?$/.test(result.value)) return { ...result, via: "infer", confidence: "low" };
  }

  // ④ 저신뢰 값 추론 (확인 질문으로 이어짐)
  if (inferred) return { ...inferred, via: "infer" };
  return null;
}

// ------------------------- 응답 문구 (회전) -------------------------
// [L6] 같은 실패 문구가 2회 연속 나갈 수 없도록 회차별 상이한 문구
function failMessage(session, userText) {
  const n = session.repeatCount || 0; // 이번이 n+1회차
  const no = session.entryNo;
  const variants = [
    // 1회차: 짧은 재안내
    `🤔 무엇을 바꿀지 못 알아들었어요.\n항목 이름이나 번호를 보내주세요.\n예: ${payerWord(session)} 엄마 / 금액 13000 / 6`,
    // 2회차: 원문 echo + 근접 후보 + 복사용 완성 예시 [L9]
    (() => {
      const guess = nearestField(userText);
      let msg = `⚠️ '${userText}' 입력을 이해하지 못했어요.`;
      if (guess) msg += `\n혹시 ${fieldLabel(guess, session)} 변경이라면 이걸 그대로 복사해서 보내주세요:\n👉 ${exampleFor(guess, session)}`;
      msg += `\n번호만 보내도 돼요: 1 금액 / 2 분류 / 3 결제수단 / 4 내용 / 5 날짜 / 6 ${payerWord(session)} / 7 삭제 / 8 구분`;
      return msg;
    })(),
    // 3회차: 세션 종료 직전 최후 안내는 cancel 쪽에서 처리
  ];
  return variants[Math.min(n, variants.length - 1)];
}

function nearestField(text) {
  const c = compact(text);
  if (!c) return null;
  let best = null, bestDist = 99;
  for (const [field, words] of Object.entries(FIELD_SYNONYMS)) {
    for (const w of words) {
      const d = editDistance(c, w);
      if (d < bestDist) { bestDist = d; best = field; }
      if (c.includes(w.slice(0, 2)) && bestDist > 1) { bestDist = 1; best = field; }
    }
  }
  return bestDist <= 2 ? best : null;
}

function exampleFor(field, session = {}) {
  return {
    amount: "금액 13000", category: "분류 카페/간식", method: "결제수단 현금",
    content: "내용 점심", date: "날짜 어제", payer: `${payerWord(session)} 엄마`, delete: "삭제",
    type: `구분 ${otherTypeWord(session)}`,
  }[field];
}

// [V4 핵심] 값 단계도 숫자 우선.
// 선택형(지출자/결제수단/분류/날짜)은 숫자 옵션 리스트를 제시하고,
// 입력형(금액/내용)만 자연어·숫자 직접 입력을 받는다.
// → 오타가 날 수 있는 모든 선택 지점이 숫자로 대체됨.
function buildValuePrompt(field, config = {}) {
  const numbered = (arr) => arr.map((v, i) => `${i + 1}. ${v}`).join("  ");

  if (field === "payer") {
    const options = config.members || ["아빠", "엄마"];
    return { prompt: `${config.rowType === "income" ? "수입자" : "지출자"}를 누구로 바꿀까요? 번호로 골라주세요.\n${numbered(options)}`, options };
  }
  if (field === "method") {
    const options = [...new Set([...(config.methods || []), "현금", "체크카드", "신용카드", "계좌이체"])];
    return { prompt: `결제수단을 번호로 골라주세요.\n${numbered(options)}`, options };
  }
  if (field === "category") {
    const options = config.categories || [...KAKAO_EDIT_DEFAULT_CATEGORIES[config.rowType === "income" ? "income" : "expense"]];
    return { prompt: `분류를 번호로 골라주세요.\n${numbered(options)}`, options };
  }
  if (field === "date") {
    const options = ["오늘", "어제", "그제"];
    return { prompt: `날짜를 번호로 고르거나 직접 입력해주세요.\n${numbered(options)}  (직접 입력 예: 7월 20일)`, options, allowFreeText: true };
  }
  if (field === "amount") {
    // V22.9.169 K-1(12-13 Codex 정밀 검토 C02): 예문은 칸 이름을 붙인 꼴이다. 예전 예문(‘13000’ — 단톡방에서는 ‘@말해가계부 13000’)을 창이 끝난 5분 뒤에 그대로
    // 보내면 새 지출 13,000원으로 저장됐다. ‘금액 13000’ 은 창 안에서는 같은 답이고, 창이 끝난 뒤에는 저장하지 않고 끝났다고 알린다(아래 칸 이름 꼴 — B-3).
    return { prompt: "얼마로 바꿀까요? 예: 금액 13000 · 금액 1만3천원", options: null };
  }
  // content — 유일한 완전 자유 입력란
  return { prompt: "내용을 무엇으로 바꿀까요? 예: 점심", options: null };
}

const HELP_TEXT = (no, session = {}) =>
  `📖 수정 방법 안내\n` +
  `① 숫자로 차근차근 (가장 안전):\n` +
  `번호를 보내면 → 바꿀 값도 번호로 골라요\n` +
  `1 금액 / 2 분류 / 3 결제수단 / 4 내용 / 5 날짜 / 6 ${payerWord(session)} / 7 삭제 / 8 구분(수입↔지출)\n` +
  `② 한 줄로 바로 (가장 빠름):\n` +
  `👉 ${payerWord(session)} 엄마 / 금액 13000 / 날짜 어제 / 구분 ${otherTypeWord(session)}\n` +
  `그만하려면: 취소`;

// ------------------------- 세션 상태머신 -------------------------
// session = { entryNo, step: "awaiting_field"|"awaiting_value"|"awaiting_confirm",
//             field, pendingField, pendingValue, repeatCount, lastBotMsg, updatedAt }
// 세션 키: `${roomId}:${userId}` / [L8] TTL 5분

const SESSION_TTL_MS = 5 * 60 * 1000;
const MAX_FAILS = 3;
// 상태와 무관한 최종 안전장치: 한 수정 세션의 총 턴 수 상한.
// 확인 질문·필드 재선택이 뒤섞여도 이 상한에서 반드시 종료된다.
const MAX_TOTAL_TURNS = 8;

function isSessionExpired(session, nowMs = Date.now()) {
  return !session || !session.updatedAt || nowMs - session.updatedAt > SESSION_TTL_MS;
}

// [L8] 만료 세션의 메시지 처리 — 오래된 세션에 조용히 무반응하면 그것도 이탈 요인
function expiredReply(session) {
  return {
    action: "cancel",
    reply:
      `⏰ 수정 시간이 지나 ${session.entryNo}번 수정을 종료했어요.\n` +
      `다시 하려면 한 줄로 보내주세요:\n👉 ${kakaoEditCommandHeadV229185(session)} ${payerWord(session)} 엄마`,
    nextSession: null,
  };
}

// V22.9.126 FC-10: 새 기록의 N11 과 같은 규칙. 단위(원·십·백·천·만·억) 없이 보낸 한 자리 금액(‘5’)은 고치지 않고 같은 문장으로 다시 묻는다
// (예전에는 5원으로 바꿨다). 값을 묻는 칸은 금액으로 열어 두어 ‘5원’ 을 보내면 바로 고친다.
function kakaoEditSmallAmountV229126(userText = "", value = "") {
  const amount = Number(value);
  return amount > 0 && amount < 10 && !/[원십백천만억]/.test(normalize(userText)) ? Math.round(amount) : 0;
}

function kakaoEditSmallAmountReaskV229126(session, now, userText, small) {
  const count = (Number(session.repeatCount) || 0) + 1;
  if (count >= MAX_FAILS) return fail(session, now, userText);
  return finish(session, {
    action: "reprompt",
    log: { type: "unrecognized", entryNo: session.entryNo, input: userText, attempt: count },
    reply: `금액이 ${small}원으로 읽혀 저장하지 않았어요. 정말 ${small}원이면 "${small}원"처럼 원을 붙여 다시 보내 주세요.\n(그만하려면: 취소)`,
    nextSession: { ...session, step: "awaiting_value", field: "amount", valueOptions: null, pendingField: null, pendingValue: null, repeatCount: count, updatedAt: now },
  });
}

// V22.9.185 N30: 한 줄에 칸을 둘 이상 적은 고치기(‘분류 외식 금액 13000’·‘내용 점심, 결제수단 현금’·‘2번 외식 금액 13000’)를 칸마다 나눈다. 예전에는 첫 칸이 뒤를 모두 값으로 받아 분류가
// ‘외식 금액 13000’, 메모가 ‘점심 금액 13000’ 이 됐고, ‘날짜 어제 금액 5000’ 은 날짜만 바꾸고 금액을 말없이 버렸다. 뒤에 온 칸 이름은 그 뒤의 말이 정말 그 칸의 값으로 읽힐 때만 칸으로 본다 —
// ‘내용 금액 확인 필요’·‘메모 결제수단 바꾸기’·‘내용 재활용 분류 봉투’ 는 예전처럼 내용 하나다. 칸이 하나면 null.
const KAKAO_EDIT_PART_FIELD_V229185 = Object.freeze({
  금액: "amount", 가격: "amount", 분류: "category", 카테고리: "category", 결제수단: "method", 결재수단: "method", 내용: "content", 메모: "content",
  날짜: "date", 지출자: "payer", 결제자: "payer", 수입자: "payer", 구분: "type",
});
const KAKAO_EDIT_PART_JOIN_V229185 = new RegExp(String.raw`\s*[/,·]\s*(?=(?:${Object.keys(KAKAO_EDIT_PART_FIELD_V229185).join("|")})(?:을|를|은|는|이|가)?\s)`, "g");
const KAKAO_EDIT_PART_DATE_V229185 = /^(?:오늘|어제|그제|그저께|엊그제|내일|모레|(?:(?:지지난|지난|저번|이번|다음)\s?주\s?)?[월화수목금토일]요일|(?:\d{1,2}월\s?)?\d{1,2}일|\d{1,2}[/.-]\d{1,2})$/;
const KAKAO_EDIT_PART_PEOPLE_V229185 = ["엄마", "아빠", "아들", "딸", "남편", "아내", "나", "저"];

function kakaoEditPartValueV229185(field, valueRaw, config = {}) {
  const words = normalize(valueRaw).replace(/\s*[/,·]+$/, "").split(" ").filter((word) => word && !FILLER_TOKENS.has(word));
  if (/^(?:그리고|하고|이랑|랑|및)$/.test(words[words.length - 1] || "")) words.pop();
  const value = stripKakaoEditDirection(field, words.join(" "), { ...config, directed: true });
  return field === "amount" ? normalizeKakaoEditAmountValue(value) || value : value;
}

function kakaoEditPartReadsV229185(field, value, config = {}) {
  if (!value) return false;
  const c = compact(value), same = (name) => compact(name) === c;
  if (field === "amount") return /^\d+$/.test(value) && Number(value) > 0;
  if (field === "category") return [...KAKAO_EDIT_DEFAULT_CATEGORIES.expense, ...KAKAO_EDIT_DEFAULT_CATEGORIES.income, ...(config.categories || []), ...(config.extraCategoriesV229165 || [])].some(same);
  if (field === "method") return inferFieldFromValue(value, config)?.field === "method";
  if (field === "date") return KAKAO_EDIT_PART_DATE_V229185.test(value);
  if (field === "payer") return [...KAKAO_EDIT_PART_PEOPLE_V229185, ...(config.members || [])].some(same);
  return field === "type" ? !!kakaoEditTypeValue(value) : true; // 내용은 어떤 말이든 값이다
}

function kakaoEditFieldPartsV229185(textRaw = "", config = {}) {
  const words = normalize(normalize(textRaw).replace(KAKAO_EDIT_PART_JOIN_V229185, " ")).split(" ");
  const fieldOf = (word = "") => KAKAO_EDIT_PART_FIELD_V229185[word] || KAKAO_EDIT_PART_FIELD_V229185[word.replace(/(?:을|를|은|는|이|가)$/, "")] || "";
  const first = fieldOf(words[0]) || (/^[1-68]번?$/.test(words[0]) ? FIELD_BY_NUMBER[Number(words[0].replace("번", ""))] : "");
  if (!first || words.length < 4) return null;
  const parts = [], seen = new Set([first]);
  let end = words.length;
  for (let at = words.length - 2; at > 0; at -= 1) {
    const field = fieldOf(words[at]);
    if (!field || seen.has(field)) continue;
    const value = kakaoEditPartValueV229185(field, words.slice(at + 1, end).join(" "), config);
    if (!kakaoEditPartReadsV229185(field, value, config)) continue;
    parts.unshift({ field, value });
    seen.add(field);
    end = at;
  }
  if (!parts.length) return null;
  const head = kakaoEditPartValueV229185(first, words.slice(1, end).join(" "), config);
  return [...(head ? [{ field: first, value: head }] : []), ...parts];
}

// 날짜는 맨 뒤에 적는다 — 날짜를 먼저 바꾸면 그 기록이 그날 목록에서 빠져, 같은 번호로 보낸 다음 줄이 다른 기록을 가리킨다.
// 열려 있던 창은 그대로 둔다(keepOpen — edit-flow-v4 가 저장된 창일 때만 쓴다). 한 줄 명령은 창을 새로 열지 않는다.
function kakaoEditPartsResultV229185(session, parts, now) {
  const head = kakaoEditCommandHeadV229185(session);
  const lines = [...parts].sort((a, b) => (a.field === "date" ? 1 : 0) - (b.field === "date" ? 1 : 0))
    .map(({ field, value }) => ({ label: fieldLabel(field, session), said: value.length <= 40 ? `${fieldLabel(field, session)} ${value}` : fieldLabel(field, session) }));
  // 날짜는 단추로 내지 않는다: 날짜 단추를 먼저 누르면 그 기록이 다른 날로 옮겨 가, 이어서 누른 금액 단추가 같은 번호의 다른 기록을 고쳤다(Codex ⑦).
  const dated = parts.some(({ field }) => field === "date");
  return {
    action: "cancel", nlu: "hint", nextSession: null, keepOpen: { ...session, updatedAt: now },
    reply: `한 번에 한 칸씩 바꿔요. 아직 아무것도 바꾸지 않았어요.\n${dated ? "이 차례로 나눠 보내 주세요(날짜를 먼저 바꾸면 번호가 달라져요)." : "이렇게 나눠 보내 주세요."}\n${lines.map(({ said }) => `👉 ${head} ${said}`).join("\n")}`,
    replies: lines.filter((_, index) => !dated || index < lines.length - 1).map(({ label, said }) => [`${label} 바꾸기`, `${head} ${said}`]),
  };
}

function handleEditMessage(session, textRaw, config = {}) {
  const now = config.now || Date.now();
  if (isSessionExpired(session, now)) return expiredReply(session);

  // ---- [최종 안전장치] 총 턴 수 상한: 어떤 상태 조합이든 여기서 끊긴다 ----
  const totalTurns = (session.totalTurns || 0) + 1;
  session = { ...session, totalTurns };
  if (totalTurns > MAX_TOTAL_TURNS) {
    return {
      action: "cancel",
      log: { type: "turn_limit_cancel", entryNo: session.entryNo },
      reply:
        `😅 대화가 길어져 ${session.entryNo}번 수정을 종료했어요.\n` +
        `한 줄로 다시 보내주시면 바로 돼요:\n` +
        `👉 ${kakaoEditCommandHeadV229185(session)} ${payerWord(session)} 엄마\n` +
        `👉 ${kakaoEditCommandHeadV229185(session)} 금액 13000`,
      nextSession: null,
    };
  }

  const text = normalize(textRaw);
  const c = compact(text);

  let answer = kakaoEditAnswerText(text);
  // ‘으로’ 나 고치는 말이 있으면 끝의 ‘로’ 와 앞의 칸 이름을 값에서 뗀다(Q-70).
  const directed = !!config.directed || answer !== text || /으로요?$/.test(text);
  const editConfig = { ...config, directed };

  // ---- [L4] 탈출 키워드: 어느 단계든 최우선 ----
  // V22.9.185 N45: 무엇을·얼마로 바꿀지 묻는 자리의 ‘아니야’·‘아니’ 는 그만하겠다는 말이다(예전에는 못 알아들었다며 창을 열어 두어, 이어 보낸 새 기록이 저장되지 않았다). 확인 물음의 ‘아니’ 는 아래에서 받는다.
  if (CANCEL_WORDS.has(c) || KAKAO_EDIT_CANCEL_TALK.test(c) || (session.step !== "awaiting_confirm" && isKakaoNoTalkV229185(text))) {
    return {
      action: "cancel",
      // V22.9.126 FC-19(3차 검토): 사용자가 끝내 달라고 한 취소다. 세션을 닫지 못하면 이 답만 오류로 바꾼다(edit-flow-v4 sendKakaoEditReplyV4).
      userCancel: true,
      reply: `👌 ${session.entryNo}번 수정을 취소했어요. 언제든 다시 불러주세요!`,
      nextSession: null,
    };
  }

  // ---- [L5] 도움말: 어느 단계든 ----
  if (HELP_WORDS.has(c)) {
    return finish(session, {
      action: "reprompt",
      reply: HELP_TEXT(session.entryNo, session),
      nextSession: { ...session, updatedAt: now }, // 도움말은 실패 카운트 증가 없음
    });
  }

  // ---- [L3] awaiting_confirm: 예/아니오 ----
  if (session.step === "awaiting_confirm") {
    if (YES_WORDS.has(c)) {
      return applyResult(session, session.pendingField, session.pendingValue);
    }
    if (NO_WORDS.has(c) || isKakaoNoTalkV229185(text)) {
      return finish(session, {
        action: "reprompt",
        // 여기서 탈출 안내를 빼면, 수정 세션인 줄 모르고 새 지출을 보낸 사람이
        // 계속 같은 확인 질문만 받으며 아무것도 저장하지 못한 채 갇힌다.
        reply: `그럼 무엇을 바꿀까요?\n예: ${payerWord(session)} 엄마 / 금액 13000 / 번호(1~8)\n새로 기록하려면 '취소'를 먼저 보내주세요.`,
        nextSession: { ...session, step: "awaiting_field", pendingField: null, pendingValue: null, repeatCount: 0, updatedAt: now },
      });
    }
    // 예/아니오가 아닌 새 입력이면 확인을 버리고 새 입력으로 재파싱 (아래로 통과)
    session = { ...session, step: "awaiting_field", pendingField: null, pendingValue: null };
  }

  // V22.9.185 N7: 되돌리라는 말은 이 창의 값이 아니다(아직 바꾼 것이 없다).
  if (isKakaoUndoTalkV229185(text)) return fail(session, now, text, "아직 아무것도 바꾸지 않았어요.\n고치기를 그만하려면 ‘취소’, 지운 기록을 되살리려면 ‘복구’를 보내 주세요.");
  // ---- awaiting_value: 이번 입력 전체가 값 [V4: 숫자 옵션 우선] ----
  if (session.step === "awaiting_value") {
    const spoken = stripKakaoEditFieldWord(session.field, answer, directed);
    let value = stripKakaoEditDirection(session.field, spoken, editConfig);
    const opts = session.valueOptions;

    // 숫자 선택 (선택형 필드)
    if (opts && /^\d+번?$/.test(c)) {
      const idx = Number(c.replace(/번$/, "")) - 1;
      if (idx >= 0 && idx < opts.length) {
        return applyResult(session, session.field, opts[idx]);
      }
      return fail(session, now, text, `1~${opts.length} 사이의 번호로 골라주세요.`);
    }
    // 옵션 이름 직접 입력도 허용 (예: "엄마") — 공백 무시 비교
    if (opts) {
      // V22.9.93 Q-31: ‘현금이요’·‘외식요’ 도 목록의 이름이다.
      const polite = value.replace(/(?:이요|요|입니다|이에요|예요)$/, "");
      // V22.9.165 K1(N6): 분류 칸은 목록 밖이어도 그 가계부에서 고를 수 있는 분류 이름(config.extraCategoriesV229165 — edit-flow-v4 buildKakaoEditConfigV4)이면 받는다.
      // V22.9.171(Codex 처음 검토 P1-12·재검토): 더 가깝게 같은 이름을 먼저 고른다 — 글자 그대로 → ‘요’ 뗀 글자 → 빈칸 뺀 글자 차례이고, 단계마다 목록을 본 뒤 목록 밖을 본다.
      // 예전에는 목록 안의 빈칸만 다른 이름(‘생활 용품’)이 목록 밖의 글자 그대로 같은 이름(‘생활용품’)보다, ‘요’ 를 뗀 기본 분류(‘외식’)가 목록 밖 사용자 분류 ‘외식요’ 보다 먼저 골라졌다.
      const extras = session.field === "category" && Array.isArray(config.extraCategoriesV229165) ? config.extraCategoriesV229165 : [];
      const closeness = [
        (o) => normalize(o) === normalize(value),
        (o) => normalize(o) === normalize(polite),
        (o) => compact(o) === c || compact(o) === compact(value) || compact(o) === compact(polite),
      ];
      for (const near of closeness) {
        const hit = opts.find(near);
        if (hit) return applyResult(session, session.field, hit);
        const named = extras.find(near);
        if (named) return applyResult(session, "category", named);
      }
      // 선택형인데 목록 밖 텍스트 → 날짜처럼 자유 입력 허용 필드만 통과
      if (session.field !== "date") {
        return fail(session, now, text, `목록의 번호로 골라주세요.\n${opts.map((v, i) => `${i + 1}. ${v}`).join("  ")}`);
      }
    }
    // V22.9.93 Q-32·Q-37: 묻는 말과 다른 기록의 번호는 값이 아니다(‘뭐였지’·‘02번 점심’ 이 메모가 됐다).
    if (isKakaoEditNotValue(value) || isKakaoNoTalkV229185(text)) return fail(session, now, text, `바꿀 값을 알아듣지 못했어요. 기록은 그대로예요.\n예: ${exampleFor(session.field, session)}\n(그만하려면: 취소)`);
    // V22.9.93 Q-73: 내용 칸의 ‘7번 버스’·‘2번 출구’ 는 값이다. ‘02번’ 은 기록 번호이고, 번호만 있거나 뒤가 숫자·칸 이름이면 값이 아니다.
    const numbered = value.match(/^(\d{1,2})\s*번(?:\s+(.+))?$/);
    if (numbered && (session.field !== "content" || numbered[1].startsWith("0") || !numbered[2] || /\d/.test(numbered[2]) || tokenToField(numbered[2].split(" ")[0]))) return fail(session, now, text, `지금은 ${session.entryNo}번 기록을 고치고 있어요. 번호 없이 바꿀 값만 보내 주세요.\n다른 기록을 고치려면 먼저 ‘취소’를 보내 주세요.`);
    if (session.field === "amount") {
      const num = normalizeKakaoEditAmountValue(kakaoEditNamedAmount(spoken) || value);
      // V22.9.169 K-1(Codex 처음 검토 P2): 다시 묻는 예도 칸 이름을 붙인 꼴이다(창이 끝난 뒤에 보내도 새 기록이 되지 않는 꼴 — 위 묻는 말과 같다).
      if (!num) return fail(session, now, text, `금액을 알아듣지 못했어요. 금액 13000 · 금액 1만3천원 처럼 보내주세요.`);
      const small = kakaoEditSmallAmountV229126(text, num);
      if (small) return kakaoEditSmallAmountReaskV229126(session, now, text, small);
      value = num;
    }
    if (!value) return fail(session, now, text);
    return applyResult(session, session.field, value);
  }

  // ---- awaiting_field: 필드(+값) 파싱 [L1][L2] ----
  // V22.9.93 Q-42: 메뉴 번호(1~8)와 달리 ‘02번’ 은 기록 번호다. 예전에는 ‘수정 01번’ 뒤의 ‘02번 12000원으로 바꿔줘’ 가 01번의 금액을 바꿨다.
  const otherRecord = `지금은 ${session.entryNo}번 기록을 고치고 있어요. 번호 없이 바꿀 칸과 값을 보내 주세요. 예: 금액 13000\n다른 기록을 고치려면 먼저 ‘취소’를 보내 주세요.`;
  // V22.9.185 N6: 고치고 있는 바로 그 번호를 다시 적은 말(‘01번 금액 7000’·‘01번 현금으로’)은 번호를 떼고 읽는다. 칸 이름을 온전히 적었거나 한 낱말로 뜻이 분명한 값일 때만이다 —
  // 단추를 고쳐 쓴 말(‘01번 메모장 13000 원 분류 외식’)과 다른 번호는 예전처럼 막는다(V22.9.163).
  const ownSeq = answer.match(/^(0\d|[1-9]\d)\s*번(?:을|를|은|는)?\s+(\D.*|\d[\d,]*\s?원?(?:으로|로)?)$/);
  if (ownSeq && Number(ownSeq[1]) === Number(session.entryNo) && (isExactKakaoEditFieldStart(ownSeq[2]) || !/\s/.test(ownSeq[2]))) answer = ownSeq[2];
  if (/^0\d\s*번(?:\s|$)/.test(answer)) return fail(session, now, text, otherRecord);
  // V22.9.93 Q-60: ‘1번 13000’·‘6번 엄마’ 는 메뉴 번호와 값이지만, ‘2번 금액 5000’·‘3번 5000’·‘1번 5000원으로’ 는 다른 기록을 고치려는 말이다(분류가 ‘금액 5000’, 결제수단이 ‘5000’ 이 됐다).
  const seqAnswer = answer.match(/^(\d{1,2})\s*번\s+(.+)$/);
  if (seqAnswer) {
    const [, no, rest] = seqAnswer;
    const named = tokenToField(rest.split(" ")[0].replace(/(?:을|를|은|는|이|가)$/, ""));
    if ((named && named !== FIELD_BY_NUMBER[Number(no)]) || (no !== "1" && /^[\d,]+\s*원?$/.test(rest))) return fail(session, now, text, otherRecord);
    if (/(?:으로|로)$/.test(rest) && kakaoAmountAnswerValue(rest)) {
      if (Number(no) !== Number(session.entryNo)) return fail(session, now, text, otherRecord);
      answer = rest;
    }
  }
  // V22.9.93 Q-62: 메뉴에 온 ‘25로’ 는 메뉴 번호도 금액도 아니다(25원이 됐다).
  if (/^\d{1,2}$/.test(answer) && answer !== text && !/^[1-8]$/.test(answer)) return fail(session, now, text);
  const parts = kakaoEditFieldPartsV229185(answer, editConfig); // V22.9.185 N30
  if (parts) return kakaoEditPartsResultV229185(session, parts, now);
  const namedAmount = kakaoEditNamedAmount(answer);
  const parsed = parseEditInput(namedAmount ? `금액 ${namedAmount}` : answer, { ...editConfig, rowType: config.rowType || session.rowType });

  if (!parsed) return fail(session, now, text);
  // 물은 것이 없을 때의 ‘네’ 는 값이 아니다(‘방금 거 수정’ 뒤의 ‘네’ 를 내용으로 되물었다).
  if (parsed.via === "infer" && parsed.confidence === "low" && (/^(?:네|넵|예|응|아니요|아니오|아니)$/.test(answer) || isKakaoNoTalkV229185(answer))) return fail(session, now, text);

  // 지우는 말이 든 답은 저신뢰 확인으로 넘기지 않는다(‘아니 삭제하지 마’ 를 내용으로 묻게 된다).
  const deleteTalk = parsed.field === "delete" || (parsed.via === "infer" && parsed.confidence === "low" && /삭제|지우|지워/.test(text));
  if (deleteTalk) {
    if (!KAKAO_PLAIN_DELETE.test(text)) return fail(session, now, text, `지우지 않았어요. 기록은 그대로예요.\n지우려면 ‘삭제’라고만 보내 주세요.\n(그만하려면: 취소)`);
    return finish(session, {
      action: "delete",
      reply: `🗑️ ${session.entryNo}번 ${session.rowType === "income" ? "수입" : "지출"}을 삭제했어요.\n되돌리려면: 복구 ${session.entryNo}번`,
      nextSession: null,
    });
  }

  // V22.9.77 감사 K-4: 구분(8번)을 값 없이 고르면 반대 구분으로 바꿀지 묻는다. 둘 중 하나라 목록이 필요 없고, 잘못 누른
  // 8번이 분류까지 바꾸지 않도록 ‘네’를 받은 뒤에만 반영한다. 알 수 없는 값("구분 뭐")은 바꾸지 않고 다시 묻는다.
  if (parsed.field === "type" && !parsed.value) {
    if (parsed.invalid) return fail(session, now, text, `구분은 ‘수입’이나 ‘지출’로 보내 주세요.\n예: ${exampleFor("type", session)}`);
    const from = session.rowType === "income" ? "수입" : "지출";
    const to = otherTypeWord(session);
    return finish(session, {
      action: "confirm",
      reply: `✏️ ${session.entryNo}번 기록을 ${from}에서 ${to}${josa(to, "으로로")} 바꿀까요? (네/아니오)\n분류는 ${to} 분류로 다시 정해요.\n(그만하려면: 취소)`,
      nextSession: { ...session, step: "awaiting_confirm", pendingField: "type", pendingValue: to, updatedAt: now },
    });
  }

  // V22.9.126 FC-10: ‘수정 01번 금액 5’·‘방금 금액 5’·‘수정 01번 9’ 처럼 칸과 함께 온 단위 없는 한 자리 금액도 같은 규칙이다.
  const smallAmount = parsed.field === "amount" && parsed.value ? kakaoEditSmallAmountV229126(text, parsed.value) : 0;
  if (smallAmount) return kakaoEditSmallAmountReaskV229126(session, now, text, smallAmount);

  // V22.9.131 (독립 검토 1 — 3번): 칸 이름·메뉴 번호로 고른 분류·결제수단의 값에 금액이 들어 있으면 그 칸의 값이 아니다. 예전에는 ‘3번 밥 5000원’·
  // ‘3 떡볶이 5000원’ 이 결제수단을 ‘밥 5000원’·‘떡볶이 5000원’ 으로, ‘2번 술 3만원’ 이 분류를 ‘술 3만원’ 으로 묻지 않고 바꿨다. 바꾸지 않고 다시 묻는다.
  if (parsed.via === "field" && (parsed.field === "category" || parsed.field === "method") && parsed.value && kakaoEditValueHasMoney(parsed.field, parsed.value, config)) {
    const label = fieldLabel(parsed.field, session);
    // moneyInValue: 열린 창의 관문(edit-flow-v4)이 새 기록 꼴의 말에서 이 거절을 두 길 안내로 바꿀 때 본다.
    return { ...fail(session, now, text, `‘${parsed.value}’에는 금액이 들어 있어서 ${label}${josa(label, "을를")} 바꾸지 않았어요. 기록은 그대로예요.\n${label}만 보내 주세요. 예: ${exampleFor(parsed.field, session)}\n새로 기록하려면 먼저 ‘취소’를 보내 주세요.`), moneyInValue: true };
  }

  // [L3] 값 추론 confidence 낮음 → 확인 질문
  if (parsed.via === "infer" && parsed.confidence === "low") {
    return finish(session, {
      action: "confirm",
      reply: `혹시 ${fieldLabel(parsed.field, session)}${josa(fieldLabel(parsed.field, session), "을를")} ${editValueLabel(parsed.field, parsed.value)}${josa(editValueLabel(parsed.field, parsed.value).replace(/'$/, ""), "으로로")} 바꾸는 건가요? (네/아니오)`,
      // 주의: repeatCount를 리셋하지 않는다. 저신뢰 확인이 반복되며
      // 실패 카운트가 초기화되는 루프를 fuzz 테스트가 실제로 잡아냈다.
      nextSession: { ...session, step: "awaiting_confirm", pendingField: parsed.field, pendingValue: parsed.value, updatedAt: now },
    });
  }

  if (parsed.value) return applyResult(session, parsed.field, parsed.value);

  // 필드만 → 값 되묻기 [V4: 선택형은 숫자 옵션 제시]
  const vp = buildValuePrompt(parsed.field, { ...config, rowType: config.rowType || session.rowType });
  return finish(session, {
    action: "ask_value",
    reply: `✏️ ${vp.prompt}\n(그만하려면: 취소)`,
    nextSession: { ...session, step: "awaiting_value", field: parsed.field, valueOptions: vp.options, repeatCount: 0, updatedAt: now },
  });
}

// V22.9.17: 저장 응답은 "60,000원"인데 수정 응답만 '60000'이었다. 금액은 저장과 같은 표기로 보여 준다.
function editValueLabel(field, value) {
  if (field === "amount" && /^\d+$/.test(String(value ?? "").trim())) return `${numberWithCommas(Number(value))}원`;
  if (field === "type") return String(value ?? ""); // V22.9.77 감사 K-4: "구분을 수입으로"
  return `'${value}'`;
}

function applyResult(session, field, value) {
  const shown = editValueLabel(field, value);
  return finish(session, {
    action: "apply",
    field,
    value,
    reply: `✅ ${session.entryNo}번 ${fieldLabel(field, session)}${josa(fieldLabel(field, session), "을를")} ${shown}${josa(shown.replace(/'$/, ""), "으로로")} 변경했어요.`,
    nextSession: null,
  });
}

// ---- 실패 처리: 회차별 문구 회전 [L6] + 상한 도달 시 종료 + 텔레메트리 [L10] ----
function fail(session, now, userText, customMsg) {
  const count = (session.repeatCount || 0) + 1;

  if (count >= MAX_FAILS) {
    return {
      action: "cancel",
      log: { type: "unrecognized_final", entryNo: session.entryNo, input: userText },
      reply:
        `😅 계속 이해하지 못해서 ${session.entryNo}번 수정을 취소했어요.\n` +
        `아래 예시를 그대로 복사해서 한 줄로 보내면 바로 돼요:\n` +
        `👉 ${kakaoEditCommandHeadV229185(session)} ${payerWord(session)} 엄마\n` +
        `👉 ${kakaoEditCommandHeadV229185(session)} 금액 13000\n` +
        `👉 ${kakaoEditCommandHeadV229185(session)} 날짜 어제`,
      nextSession: null,
    };
  }

  const reply = customMsg ? `⚠️ ${customMsg}` : failMessage({ ...session, repeatCount: count - 1 }, userText);
  return finish(session, {
    action: "reprompt",
    log: { type: "unrecognized", entryNo: session.entryNo, input: userText, attempt: count },
    reply,
    nextSession: { ...session, repeatCount: count, updatedAt: now },
  });
}

// ---- [L7] 전역 동일응답 가드: 직전 봇 메시지와 같으면 변형 강제 ----
function finish(session, result) {
  if (result.nextSession && result.reply === session.lastBotMsg) {
    result.reply += `\n(입력이 계속 인식되지 않으면 '취소' 또는 '도움말'을 보내보세요)`;
  }
  if (result.nextSession) result.nextSession.lastBotMsg = result.reply;
  return result;
}

// ------------------------- [자동 검증] 예시문 = 테스트 -------------------------
// 규칙(I7): 봇 안내문에 등장하는 모든 예시 입력은 이 목록에 반드시 존재해야 한다.
const MENU_EXAMPLES = [
  { input: "금액 13000원",     expect: { field: "amount", value: "13000" } },
  { input: "금액 13000",       expect: { field: "amount", value: "13000" } },
  { input: "분류 카페/간식",   expect: { field: "category", value: "카페/간식" } },
  { input: "결제수단 현금",    expect: { field: "method", value: "현금" } },
  { input: "내용 점심",        expect: { field: "content", value: "점심" } },
  { input: "날짜 어제",        expect: { field: "date", value: "어제" } },
  { input: "지출자 변경",      expect: { field: "payer", value: null } },
  { input: "지출자 변경 엄마", expect: { field: "payer", value: "엄마" } },
  { input: "지출자 엄마",      expect: { field: "payer", value: "엄마" } },
  { input: "결재자 엄마",      expect: { field: "payer", value: "엄마" } },
  { input: "결제자 엄마",      expect: { field: "payer", value: "엄마" } },
  { input: "수입자 엄마",      expect: { field: "payer", value: "엄마" } },   // V22.9.76 수입 기록 안내
  { input: "지츨자 엄마",      expect: { field: "payer", value: "엄마" } },   // fuzzy
  { input: "6",               expect: { field: "payer", value: null } },
  { input: "6번 엄마",         expect: { field: "payer", value: "엄마" } },
  { input: "삭제",             expect: { field: "delete", value: "confirm" } },
  { input: "엄마",             expect: { field: "payer", value: "엄마" } },   // 값 추론
  { input: "13000",           expect: { field: "amount", value: "13000" } }, // 값 추론
  { input: "어제",             expect: { field: "date", value: "어제" } },    // 값 추론
  { input: "체크카드",         expect: { field: "method", value: "체크카드" } },
  { input: "8",               expect: { field: "type", value: null } },      // V22.9.77 감사 K-4 구분
  { input: "구분 수입",        expect: { field: "type", value: "수입" } },
  { input: "구분 지출",        expect: { field: "type", value: "지출" } },
  { input: "수입으로",         expect: { field: "type", value: "수입" } },    // 값 추론
];

function selfTest(config = {}) {
  const failures = [];
  for (const { input, expect } of MENU_EXAMPLES) {
    const got = parseEditInput(input, config);
    const ok = got && got.field === expect.field && got.value === expect.value;
    if (!ok) failures.push({ input, expect, got });
  }
  if (failures.length) {
    throw new Error("안내문 예시 파싱 실패:\n" + JSON.stringify(failures, null, 2));
  }
  return `selfTest OK — ${MENU_EXAMPLES.length}건 전부 통과`;
}

// ------------------------- [자동 검증 2] 루프 fuzz 테스트 -------------------------
// 랜덤·비정상 입력을 연속 투입해도 ① 동일 응답 2연속 없음 ② MAX_FAILS 이내 세션 종료
// ③ 예외 0건 임을 보장. 배포 스크립트에서 selfTest()와 함께 호출할 것.
function loopFuzzTest(config = {}, rounds = 200) {
  const garbagePool = [
    "ㅁㄴㅇㄹ", "ㅋㅋㅋㅋㅋ", "!@#$%^", "……", "🤔🤔🤔", "asdfgh", "12345678901234567890",
    "지출자변경변경", "수정수정", "ㅇ", "?", "....", "금액금액", "@봇아", "왜안돼",
    "아니그게아니고", "ㅏㅏㅏㅏ", "~~~", "번", "0", "99", "-1", "지출", "결", "엄",
  ];
  const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
  let failures = [];

  for (let r = 0; r < rounds; r++) {
    let session = {
      entryNo: "03", step: "awaiting_field", repeatCount: 0,
      lastBotMsg: "", updatedAt: Date.now(),
    };
    let prevReply = null;
    let turns = 0;
    try {
      while (session && turns < MAX_TOTAL_TURNS + 3) {
        turns++;
        const input = rand(garbagePool);
        const res = handleEditMessage(session, input, config);
        if (res.reply === prevReply) {
          failures.push({ round: r, turn: turns, input, reason: "duplicate consecutive reply", reply: res.reply });
          break;
        }
        prevReply = res.reply;
        session = res.nextSession;
        if (!session) break; // cancel/apply — 정상 종료
      }
      if (session && turns >= MAX_TOTAL_TURNS + 3) {
        failures.push({ round: r, reason: `session not terminated within ${MAX_TOTAL_TURNS + 3} turns` });
      }
    } catch (e) {
      failures.push({ round: r, reason: "exception", message: String(e) });
    }
  }
  if (failures.length) {
    throw new Error(`loopFuzzTest 실패 ${failures.length}건:\n` + JSON.stringify(failures.slice(0, 5), null, 2));
  }
  return `loopFuzzTest OK — ${rounds}회 시퀀스에서 중복응답 0건, 미종료 세션 0건, 예외 0건`;
}
// @build:exports-start
export {
  FIELD_BY_NUMBER, FIELD_LABEL, FIELD_SYNONYMS, KAKAO_EDIT_DEFAULT_CATEGORIES, KAKAO_EDIT_RO_WORD,
  KAKAO_EDIT_TWO_AMOUNTS, KAKAO_EDIT_VALUE_MONEY, MAX_FAILS, MAX_TOTAL_TURNS, SESSION_TTL_MS,
  buildValuePrompt, compact, handleEditMessage, isExactKakaoEditFieldStart, isKakaoAmountAnswer,
  isKakaoBareAmountAnswerV229169, isKakaoClearAmount, isKakaoEditEraseV229191, isKakaoEditNotValue,
  isSessionExpired, josa, kakaoEditComplaintField, kakaoEditNamedFieldAmountV229169,
  kakaoEditTypeValue, loopFuzzTest, normalizeKakaoEditAmountValue, parseEditInput, selfTest,
  startsWithKakaoEditField, tokenToField,
};
// @build:exports-end
