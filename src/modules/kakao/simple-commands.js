// @build:imports-start
import { rememberOpsEvent } from "../runtime/ops-telemetry.js";
import { safeError } from "../runtime/leases.js";
import {
  fetchAdminRows, fetchAdminRowsRange, fetchFormerSpenderMembers, fetchHouseholdMembers,
} from "../data/households-members-rows.js";
import { buildSettlementModel } from "../features/settlement-ops-pages.js";
import { refundLinksEnabled } from "../domain/refund-links.js";
import {
  kakaoRefundSettlementLines, kakaoRefundSurplusLine, loadRefundLinkMonthState,
  refundSettlementSpenderRows,
} from "../features/settlement-refund-links.js";
import {
  readSettledMarksRangeV229178, readSettledMarksV229173, settledCountTextV229173,
  settledRangeLabelV229178, settledRangeOfKeyV229178, settledRefundStateV229173,
  splitSettledRowsV229173,
} from "../features/settled-marks-v229173.js";
import { detectKakaoNaturalIntent } from "./intent-nlu.js";
import { josa } from "./edit-state-machine.js";
import { extractAmount, normalizeText } from "../nlu/amount-parser.js";
import { currentMonthKst, formatDate, nowKstDate } from "../nlu/date-payment.js";
import { numberWithCommas } from "../domain/transactions-core.js";
// @build:imports-end

function parseJoinCode(text) {
  const m = text.match(/(?:가계부\s*)?(?:참여|연결|join)\s+([A-Z0-9]{5,12})/i);
  return m ? m[1].toUpperCase() : null;
}

// V22.9.37 감사 H15: 승인 대기 중인 사람이 자기 참여 요청을 거두는 말. "취소" 한 마디는 수정 세션·단계 흐름 취소와 겹치므로 받지 않는다.
function isJoinCancelCommand(text = "") {
  return /^(?:가계부\s*)?(?:참여|가입|참여\s*요청|참여\s*신청|승인\s*대기|승인\s*요청)\s*(?:취소|철회)(?:해줘|해\s*주세요|할래|하기)?$/.test(normalizeText(text));
}

// V22.9.43: 소유자가 구성원 권한을 보고 정하는 말. "구성원 권한"은 보기, "구성원 권한 기록만"·"구성원 권한 기록 수정"은 바꾸기.
// 금액이 없는 짧은 고정 문장만 받는다. 알아듣지 못한 뒷말은 바꾸지 않고 보기로 돌린다.
function parseKakaoMemberPolicyCommand(text = "") {
  const m = normalizeText(text).trim().match(/^(?:구성원|참여자|멤버)\s*권한(?:\s*(?:설정|변경|보기|확인))?(?:\s+(.+))?$/);
  if (!m) return null;
  const rest = String(m[1] || "").replace(/[\s·.,!~]+/g, "");
  if (!rest) return { show: true };
  if (/^(?:기록만|기록전용|기록만허용|기록만가능)(?:으로|로)?(?:해줘|해주세요|바꿔줘|변경)?$/.test(rest)) return { mode: "record_only" };
  if (/^(?:기록수정|기록과수정|기록및수정|수정허용|수정가능|수정까지|수정까지허용|기록수정허용|기록수정가능)(?:으로|로)?(?:해줘|해주세요|바꿔줘|변경)?$/.test(rest)) return { mode: "record_edit" };
  return { show: true, unknown: true };
}

// V22.9.76 감사 A-04: 자연어 판정은 ‘메뉴’·‘기능’을 부분 문자열로 찾아서 "스타벅스 신메뉴 6500"·"건강기능식품 35000"·
// "점심 메뉴 12000" 같은 기록이 도움말로 바뀌고 저장되지 않았다. 자연어 판정은 금액이 없는 말에만 쓰고,
// 아래의 짧은 도움말 명령은 그대로 받는다.
function isHelpCommand(text) {
  if (detectKakaoNaturalIntent(text).intent === "HELP" && !extractAmount(text)) return true;
  return /^(도움말|도움|도와줘|도와주세요|헬프|help|사용법|사용 방법|사용방법|사용법 알려줘|사용 방법 알려줘|어떻게 써|어떻게써|어떻게 사용해|어떻게사용해|명령어|명령어 알려줘|가이드|설명|처음|시작|시작하기|메뉴|웰컴|안내|무엇을|무엇을 할 수 있어|뭐해|뭐 할 수 있어|뭐할수있어|기능 알려줘|기능알려줘)$/i.test(normalizeText(text));
}

function isInviteCommand(text) {
  const t = normalizeText(text);
  const intent = detectKakaoNaturalIntent(t).intent;
  return ["INVITE_CODE_SHOW","INVITE_MEMBER"].includes(intent) || /(초대코드|초대 코드|가계부코드|가계부 코드|초대장|초대 링크|초대링크|구성원 초대|멤버 초대|가족 초대|사람 초대|친구 초대|초대 방법|초대방법|초대코드 알려줘|초대코드 보여줘|초대코드 어디|초대 코드 어디|초대해줘|초대)/.test(t);
}

// V22.9.154: ‘웹 연결 코드’·‘웹연결코드’·‘연결 코드’·‘연결코드’ 는 화면이 부르는 이름 그대로 보낸 말이다 — 웹 가계부 열기 명령과 같게 받는다(1:1 은 코드 발급,
// 방은 방의 웹 가계부 단추). 예전에는 처음 안내·가계부 고르기 질문으로 빠졌다. 그 말 하나만이고 다른 낱말이 붙은 말은 예전 길이다.
function isLinkCommand(text) {
  return detectKakaoNaturalIntent(text).intent === "WEB_LINK" || /^(링크|주소|홈페이지|웹페이지|웹|사이트|대시보드|홈|내가계부|내 가계부|웹가계부열기|웹 가계부 열기|가계부시작|가계부 시작|시작링크|시작 링크|안전링크|안전 링크|웹으로 보기|웹에서 보기|상세보기|상세 보기|관리화면|관리 화면|가계부 관리|설정 화면|설정화면|웹 연결 코드|웹연결코드|연결 코드|연결코드)$/i.test(normalizeText(text));
}

function isSettlementCommand(text) {
  return detectKakaoNaturalIntent(text).intent === "SETTLEMENT" || /^(정산|정산해줘|정산해 줘|정산하기|정산요약|정산 요약|정산현황|정산 현황|더치페이|더치 페이|1\/n정산|1\/n 정산|누가 얼마 보내|보낼 돈|받을 돈|내가 보낼 돈|내가 받을 돈)$/i.test(normalizeText(text));
}

// V22.9.63 감사(1:1 4): 정산 모델의 1인 기준은 반올림이라(V57 동결 계약) 배분된 몫(내림, 나머지는 마지막 참여자)과 맞지 않았다.
// 모델은 그대로 두고 챗봇 안내만 배분과 같은 값으로 적는다.
function kakaoSettlementShareLine(model = {}) {
  const total = Math.max(0, Math.round(Number(model.totalExpense || 0)));
  const count = Math.max(1, Math.round(Number(model.participantCount || 1)));
  const perHead = Math.floor(total / count);
  const remainder = total - perHead * count;
  return `한 사람 몫: ${numberWithCommas(perHead)}원${remainder ? ` (나머지 ${numberWithCommas(remainder)}원은 마지막 참여자 몫)` : ""}`;
}

// V22.9.134 S-1(운영자 2026-11-20 — 출시일 실제 단톡방에서 읽은 사람이 무슨 말인지 모르겠다고 했다): 정산 답을 누구나 읽기 쉽게 적는다. 계산(buildSettlementModel)은 그대로다.
//  · 맨 위에 무엇을 어떻게 나눴는지 한 문장(‘이번 달 함께 쓴 돈 …원을 N명이 똑같이 나눴어요’)과 한 사람 몫.
//  · 그다음이 할 일이다 — ‘이렇게 보내면 돼요’(누가 누구에게 얼마). 예전에는 맨 아래 ‘송금 제안’ 이었다.
//  · 그 아래 ‘한 사람씩 보면’: 사람마다 낸 돈과 그래서 받을 돈·보낼 돈(예전에는 ‘65,000원 받기’ 만 있어 왜 그 금액인지 알 수 없었다).
//  · 기본 이름(‘카카오사용자 1’)이 보이면 이름 정하는 말을 한 줄로 알린다. 환급 안내는 글 그대로 맨 아래로 내린다(예전에는 둘째 줄이었다).
const KAKAO_SETTLEMENT_DEFAULT_NAME_V229134 = /^(?:카카오사용자|구성원|관리자)(?: \d+)?$/;
const KAKAO_SETTLEMENT_TEXT_MAX_V229134 = 930;
function kakaoSettlementPersonLineV229134(person = {}) {
  const paid = Math.round(Number(person.paid || 0)), balance = Math.round(Number(person.balance || 0));
  // 왼쪽은 ‘낸 돈 N원’(한 사람 몫: N원 과 같은 이름: 값 꼴), 오른쪽은 할 일을 ‘…요’ 로 적는다(독립 검토 — ‘냄’·‘없음’ 과 ‘받아요’ 가 섞여 읽혔다).
  // 낸 돈이 음수인 사람: 연결한 환불을 낸 돈보다 많이 받았다(환불 연결이 켜져 있을 때만 생긴다).
  const paidText = paid > 0 ? `낸 돈 ${numberWithCommas(paid)}원` : paid < 0 ? `낸 돈보다 환불이 ${numberWithCommas(-paid)}원 많아요` : "낸 돈 0원";
  const result = balance > 0 ? `${numberWithCommas(balance)}원 받아요` : balance < 0 ? `${numberWithCommas(-balance)}원 보내요` : "주고받을 돈 없어요";
  return `• ${person.name}: ${paidText} → ${result}`;
}

async function kakaoSettlementText(env, household = {}) {
  return (await kakaoSettlementParts(env, household)).text;
}

// V22.9.164 K7(AGY A3-1): 정산 명령의 달. 예전에는 ‘지난달 정산’·‘11월 정산’ 도 늘 이번 달로 답했다(머리 ‘📊 2026-12 정산’ — 물은 달이 아니다).
// 정확한 꼴만 그 달로 본다: ‘지난달·지난 달·저번 달·전월·전달 정산’ = 지난달, ‘N월 정산’ = N월(N 이 이번 달보다 크면 작년 N월), ‘YYYY년 N월 정산’ = 그 달,
// ‘이번 달·이달 정산’ = 이번 달. 뒤에는 ‘은·는’, ‘현황·요약·내역’, ‘알려줘·보여줘·해줘’(‘좀’ 과 ‘…주세요’ 꼴 포함) 정도만 붙는다(‘11월달 정산’ 도 그 달).
// 그 밖의 때 말(‘지난주 정산’·‘작년 정산’·‘어제 정산’, 꼴이 다른 ‘지난달 정산 다 했어?’)이 든 정산 말은 이번 달로 조용히 답하지 않고 달마다 볼 수 있다고
// 알린다(unsupported). 때 말이 없거나 이번 달 말뿐인 정산 말(‘정산’·‘정산 현황’·‘이번 달 정산했어?’)은 예전처럼 이번 달이다(null).
// 정산 완료로 표시한 기록은 빼고 계산한다(V22.9.173 — V159:F-30). ‘N월 정산 완료’·‘미정산 내역’ 은 settle-commands-v229173.js 가 먼저 받는다.
const KAKAO_SETTLEMENT_TAIL_V229164 = String.raw`(?:은|는)?(?:\s?(?:현황|요약|내역))?(?:\s?(?:좀\s?)?(?:알려|보여|해)\s?(?:줘|주세요|줄래|줄래요|주라))?(?:요)?`;
const KAKAO_SETTLEMENT_THIS_V229164 = new RegExp(String.raw`^(?:이번\s?달|이달|금월)\s?정산${KAKAO_SETTLEMENT_TAIL_V229164}$`);
const KAKAO_SETTLEMENT_LAST_V229164 = new RegExp(String.raw`^(?:지난\s?달|저번\s?달|전월|전달)\s?정산${KAKAO_SETTLEMENT_TAIL_V229164}$`);
const KAKAO_SETTLEMENT_MONTH_V229164 = new RegExp(String.raw`^(?:(\d{4})\s?년\s?)?(\d{1,2})\s?월\s?(?:달\s?)?정산${KAKAO_SETTLEMENT_TAIL_V229164}$`);
const KAKAO_SETTLEMENT_THIS_WORD_V229164 = /이번\s?달|이달|금월/g;
// 달을 정하지 못하는 때 말: 다른 달·해·주·날·요일·분기 말과 날짜 꼴 수(‘2026.11’). 이번 달 말은 지운 뒤 본다.
// V22.9.164 Codex 처음 검토 K7: 수로 센 기간(‘3개월 전’·‘두 달 전’·‘2달 전’·‘한 달 전’·‘석 달 전’·‘1년 전’·‘몇 주 전’)과 달 머리·끝 말(‘월말’·‘연초’), 달마다 말(‘월별’)이
// 빠져 이번 달로 답했다(‘3개월 전 정산’ → 12월 정산 금액). 받는 정확한 꼴(위 셋) 밖의 때·기간 말은 모두 달마다 안내로 보낸다. ‘아까·방금·지금·최근’ 은 달을 바꾸지
// 않는 말이라 예전처럼 이번 달이다.
// V22.9.164 Codex 재검토 K-R7: 앞에서 말한 때를 가리키는 말(‘그달’·‘그 달’·‘그때’·‘그 때’·‘그날’·‘그해’·‘그 주’ — 조사 ‘에·의·도·은·는·까지·부터’ 까지)도 달을 정하지 못하는
// 말이다 — ‘그달 정산’ 이 이번 달 정산으로 답했다. ‘그 정산’·‘그거 정산’ 은 때 말이 아니라 예전처럼 이번 달이다.
// V22.9.178: 날짜 꼴 수는 한 자리 달도 본다(‘7/4’·‘7.4’) — ‘제주 여행 정산 7/4~7/7’ 이 이번 달 정산으로 답했다(‘12/20’ 꼴만 안내였다). 기간 정산 말(글 전체가 그 꼴)은
// settle-commands-v229173.js 가 먼저 받는다. 읽는 일을 넓히지 않는다 — 이 꼴은 되묻기로 보낼 뿐이다. Codex 처음 검토 P2-6: 뒤에 ‘씩·조·배·등분’ 이 붙은 수(‘정산 1/3씩’·‘1-2조’)는
// 나누는 말이라 날짜로 보지 않는다(두 자리 꼴은 예전 그대로). Codex 재검토 P2-8·P2-9: 한 자리 달도 하이픈 꼴(‘정산 6-4~6-7’)을 보고, 단위는 뒤 글자까지 본다 — ‘조회’·‘배달’ 의
// 첫 글자는 단위가 아니다(‘정산 6/4 조회’ 는 안내). 수량 단위(인분·명·원·%)와 나누는 말(‘1/3으로 나눠’)이 붙은 수도 날짜로 보지 않는다(‘정산 2/3만’ 은 날짜일 수 있어 안내 그대로).
const KAKAO_SETTLEMENT_TIME_WORD_V229164 = new RegExp([
  String.raw`(?<![가-힣])그\s?(?:달|때|날|해|주)(?:에|의|도|은|는|까지|부터)?(?![가-힣])`,
  String.raw`(?:지난|저번|지지난|저저번|다음|담|이번|요번|오는|돌아오는)\s?(?:주|달|해|년|분기|번)`,
  String.raw`(?<![가-힣])(?:지난|저번|지지난|저저번|이전|예전|다음)(?![가-힣])`,
  String.raw`전월|전달|익월|내달|작년|재작년|작작년|지난해|올해|금년|내년|새해|연초|연말|월초|월말|초순|중순|하순|말일|월별|달별|매달|매월|달마다|월마다`,
  String.raw`어제|그제|그저께|엊그제|오늘|내일|모레|주말|평일|[월화수목금토일]요일|하루|이틀|사흘|나흘|며칠|보름|일주일`,
  String.raw`\d{1,4}\s?(?:월|일|주|년|개월|달|분기)`,
  String.raw`(?:한|두|세|석|네|넉|다섯|여섯|일곱|여덟|아홉|열|몇|여러)\s?(?:달|개월|해|년|분기)`,
  String.raw`(?:한|두|세|네|몇|여러)\s?주\s?(?:전|후|간|동안|째)`,
  String.raw`[일이삼사오육칠팔구십]{1,3}\s?(?:개월|년)`,
  String.raw`달\s?(?:전|후|째|치|간|동안)|개월|분기|반기|반년|년간|연간|월간|주간`,
  String.raw`\d{2,4}\s?[.\-/]\s?\d{1,2}`,
  String.raw`(?<!\d)[1-9]\s?[./\-]\s?\d{1,2}(?!\d)(?!\s?(?:씩|등분|(?:%|(?:만|천)?\s?원|인분?|명|조|배)(?:으로|로|씩|별|은|는|이|가|을|를|에|만|도)?(?![가-힣])|(?:으로|로)\s?나[누눠뉘]))`,
].join("|"));
function parseKakaoSettlementMonthV229164(text = "") {
  const t = normalizeText(text).replace(/\s*[?？!.~]+$/, "");
  if (!t) return null;
  const now = currentMonthKst();
  const year = Number(now.slice(0, 4));
  const month = Number(now.slice(5, 7));
  const key = (y, m) => `${y}-${String(m).padStart(2, "0")}`;
  if (KAKAO_SETTLEMENT_THIS_V229164.test(t)) return { month: now };
  if (KAKAO_SETTLEMENT_LAST_V229164.test(t)) return { month: month === 1 ? key(year - 1, 12) : key(year, month - 1) };
  const found = t.match(KAKAO_SETTLEMENT_MONTH_V229164);
  if (found) {
    const m = Number(found[2]);
    const y = found[1] ? Number(found[1]) : m > month ? year - 1 : year;
    return m >= 1 && m <= 12 && y >= 2000 && y <= 2100 ? { month: key(y, m) } : { unsupported: true };
  }
  return KAKAO_SETTLEMENT_TIME_WORD_V229164.test(t.replace(KAKAO_SETTLEMENT_THIS_WORD_V229164, " ")) ? { unsupported: true } : null;
}
// 달을 정하지 못한 정산 말의 답(예시는 지난달 — 1월이면 12월 — 과 이번 달).
// V22.9.178: 기간 정산이 켜져 있으면(range — 부르는 곳이 운영 변수로 정한다) 보내는 꼴 한 줄을 더한다(예시는 오늘까지 사흘 — 그대로 보내도 되는 기간).
function kakaoSettlementMonthGuideTextV229164({ range = false } = {}) {
  const month = Number(currentMonthKst().slice(5, 7));
  return `카톡 정산은 달마다 볼 수 있어요.\n예) ${month === 1 ? 12 : month - 1}월 정산 · 이번 달 정산${range ? `\n기간은 ‘${kakaoRangeExampleV229178()}’처럼 보내 주세요.` : ""}`;
}

// V22.9.178(사용자 2026-12-19 “D-1~D-4 추천대로 진행해줘” — 3단계 설계 STAGE3-DESIGN.md): 날짜 둘로 그 기간만 정산한다(여행·모임처럼 며칠에 몰아 쓴 돈).
// 받는 말은 글 전체가 이 꼴일 때만이다 — 앞뒤에 다른 낱말이 붙으면(‘제주 여행 정산 12/20~12/22’) 예전처럼 달 안내다(금액·날짜 읽기를 넓히지 않는다):
//  · 정산 M/D~M/D · M/D~M/D 정산 · 정산 M/D~D · 정산 M월 D일~M월 D일 · 정산 M월 D일~D일. 빗금 자리에 점도 받는다(D-4 — ‘정산 12.20~12.22’). 물음표로 끝나도 같다.
//  · <기간> 정산 완료 — 그 기간의 아직 정산하지 않은 지출을 정산 완료로 표시한다(settle-commands-v229173.js — D-2, 확인 단추를 눌러야 표시한다).
//  · <기간> 되돌리기 — 그 기간에 한 정산 완료 표시가 그 사람이 마지막에 한꺼번에 한 일이면 되돌린다(Codex 처음 검토 P1-6 — 달 되돌리기 말에 달이 드는 것과 같다).
// 물결표(~·～)만 기간으로 읽는다(‘12/20-12/22’ 는 예전 길). 해는 한 건 기록의 날짜 읽기(client/shared-input-parsers.js quickInputDate)와 같다 — 올해 날짜가 오늘(한국 시각)보다
// 183일 넘게 뒤면 작년이다. 끝 날의 달·일이 시작 날보다 앞이면 그다음 해다(‘12/30~1/2’). 시작 날이 아직 오지 않았거나, 두 달·31일을 넘거나, 달력에 없는 날이 있거나, 같은 달에서
// 끝 날이 앞이면 정산하지 않고 까닭을 알린다(error). 끝 날만 앞날이면(행사 중) 지금까지 적힌 지출로 셈한다(ongoing). 읽는 일은 오늘만 쓰고 DB 를 부르지 않는다 —
// 꼴이 맞으면 null 이 아니다(라우터 입구가 기록으로 읽지 않는 판정에 쓴다: ‘정산 12/20~22’ 의 22 가 금액으로 읽혔다).
const KAKAO_RANGE_PART_V229178 = String.raw`[\d\s./~～월일]+?`;
const KAKAO_RANGE_SETTLE_V229178 = new RegExp(String.raw`^(?:정산\s?(${KAKAO_RANGE_PART_V229178})|(${KAKAO_RANGE_PART_V229178})\s?정산)$`);
const KAKAO_RANGE_DONE_V229178 = new RegExp(String.raw`^(${KAKAO_RANGE_PART_V229178})\s?정산\s?완료$`);
const KAKAO_RANGE_UNDO_V229178 = new RegExp(String.raw`^(${KAKAO_RANGE_PART_V229178})\s?(?:정산\s?(?:완료\s?)?)?되돌리기$`);
// Codex 재검토 P1-4: 꼴이 틀려도(‘7/8~7.9’·‘7/4~’·‘7-4~7-7’) 날짜와 물결표를 적은 완료·되돌리기 말 — 그 명령으로 받아 앞 확인을 닫고 꼴을 알린다(표시·되돌리기는 하지 않는다).
const KAKAO_RANGE_LOOSE_V229178 = new RegExp(String.raw`^([\d\s./\-~～월일]+?)\s?(?:정산\s?완료|((?:정산\s?(?:완료\s?)?)?되돌리기))$`);
const KAKAO_RANGE_SLASH_V229178 = /^(\d{1,2})\s?([./])\s?(\d{1,2})\s?[~～]\s?(?:(\d{1,2})\s?\2\s?)?(\d{1,2})$/;
const KAKAO_RANGE_KOREAN_V229178 = /^(\d{1,2})\s?월\s?(\d{1,2})\s?일\s?[~～]\s?(?:(\d{1,2})\s?월\s?)?(\d{1,2})\s?일$/;
const KAKAO_RANGE_EMOJIS_V229178 = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]+/gu;

// normalizeText 는 쓰지 않는다 — 물결표·물음표를 빈칸으로 지운다(‘정산 12/20~12/22’ 가 ‘정산 12/20 12/22’ 가 된다). 폭 0 글자·전각 접기·부른 이름 떼기는 그 함수 맨 앞과 같다
// (전각 ‘～’·‘／’·‘．’ 이 반각이 된다).
function kakaoRangeTextV229178(text = "") {
  return String(text || "")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\u3000/g, " ")
    .replace(/^@[\w가-힣_-]+\s*/, "")
    .replace(/^\/+/, "")
    .replace(KAKAO_RANGE_EMOJIS_V229178, " ")
    .replace(/\s+/g, " ").trim()
    .replace(/[\s?!.,…]+$/u, "").trim();
}

function kakaoRangeTodayV229178() {
  return formatDate(nowKstDate());
}

function kakaoRangeIsoV229178(y, m, d) {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function kakaoRangeRealV229178(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return m >= 1 && m <= 12 && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// 정산할 수 있는 기간(features/settled-marks-v229173.js settledRangeOfKeyV229178 가 받는 기간)의 이름·보내는 말. 아니면 null.
// word = 기간 정산 말(늘 14자 안 — 단톡방 단추에 든다), doneWord = 완료 말(같은 달이면 14자 안 — 달을 넘으면 대개 15자라 글로 알린다), short = 단추에 쓰는 기간(‘12/20~22’·‘12/30~1/2’),
// label = 글에 쓰는 기간(올해가 아니면 해를 붙인다), head = 답 머리(해를 적는다), key = 흐름 줄·되돌리기 줄에 담는 값, ongoing = 끝 날이 아직 오지 않았다(행사 중).
function kakaoRangeBuildV229178(start = "", end = "", today = kakaoRangeTodayV229178()) {
  const base = settledRangeOfKeyV229178(`${start}~${end}`);
  if (!base) return null;
  const [sy, sm, sd] = start.split("-").map(Number), [ey, em, ed] = end.split("-").map(Number);
  const short = base.months.length === 1 ? `${sm}/${sd}~${ed}` : `${sm}/${sd}~${em}/${ed}`;
  return {
    ...base, ongoing: end > today, short, word: `정산 ${sm}/${sd}~${em}/${ed}`, doneWord: `${short} 정산 완료`,
    label: settledRangeLabelV229178(start, end), head: start === end ? start : `${start}~${sy === ey ? end.slice(5) : end}`,
  };
}

// 흐름 줄에 담은 기간(‘YYYY-MM-DD~YYYY-MM-DD’)을 다시 기간으로. 꼴이 다르면 null.
function kakaoRangeFromKeyV229178(key = "") {
  const base = settledRangeOfKeyV229178(key);
  return base ? kakaoRangeBuildV229178(base.start, base.end) : null;
}

// 꼴이 아니면 null. 꼴이면 { kind: settle|done|undo, asked, text(기간 글), md(적은 달·날 숫자 ‘7/8~7/10’), … } — 정산할 수 있는 기간이면 kakaoRangeBuildV229178 의 값, 아니면
// error(invalid_date·reversed·too_long·future, 꼴이 틀린 완료·되돌리기 말은 invalid_shape — 그때는 md 가 없다).
// Codex 처음 검토 P1-7: 달력에 없는 날(평년의 2/29)은 한 건 기록의 날짜 읽기처럼 올해 날짜로 보아 invalid_date 다(작년이 윤년이어도 작년으로 읽지 않는다).
function parseKakaoSettleRangeV229178(text = "", today = "") {
  const t = kakaoRangeTextV229178(text);
  if (!t || t.length > 40 || !/정산|되돌리기/.test(t) || !/~/.test(t)) return null;
  const done = t.match(KAKAO_RANGE_DONE_V229178);
  const undo = done ? null : t.match(KAKAO_RANGE_UNDO_V229178);
  const settle = done || undo ? null : t.match(KAKAO_RANGE_SETTLE_V229178);
  const part = String((done ? done[1] : undo ? undo[1] : settle ? settle[1] ?? settle[2] : "") || "").trim();
  const slash = part.match(KAKAO_RANGE_SLASH_V229178);
  const korean = slash ? null : part.match(KAKAO_RANGE_KOREAN_V229178);
  if (!slash && !korean) {
    // 보기만 하는 정산 말은 예전처럼 달 안내다(null).
    const loose = settle ? null : t.match(KAKAO_RANGE_LOOSE_V229178);
    return loose && /\d/.test(loose[1]) ? { kind: loose[2] ? "undo" : "done", asked: /[?？]/.test(String(text)), text: loose[1].trim(), error: "invalid_shape" } : null;
  }
  const [sm, sd, em, ed] = slash ? [slash[1], slash[3], slash[4] || slash[1], slash[5]].map(Number) : [korean[1], korean[2], korean[3] || korean[1], korean[4]].map(Number);
  const base = { kind: done ? "done" : undo ? "undo" : "settle", asked: /[?？]/.test(String(text)), text: part, md: `${sm}/${sd}~${em}/${ed}` };
  const day = today || kakaoRangeTodayV229178();
  const [ty, tm, td] = day.split("-").map(Number);
  if (!kakaoRangeRealV229178(ty, sm, sd)) return { ...base, error: "invalid_date" };
  const sy = (Date.UTC(ty, sm - 1, sd) - Date.UTC(ty, tm - 1, td)) / 86400000 > 183 ? ty - 1 : ty;
  if (em === sm && ed < sd) return { ...base, error: "reversed" };
  const ey = em > sm || (em === sm && ed >= sd) ? sy : sy + 1;
  if (!kakaoRangeRealV229178(sy, sm, sd) || !kakaoRangeRealV229178(ey, em, ed)) return { ...base, error: "invalid_date" };
  const start = kakaoRangeIsoV229178(sy, sm, sd), end = kakaoRangeIsoV229178(ey, em, ed);
  const range = kakaoRangeBuildV229178(start, end, day);
  if (!range) return { ...base, start, end, error: "too_long" };
  if (start > day) return { ...base, start, end, label: range.label, error: "future" };
  return { ...base, ...range };
}

// 기간의 달·날 숫자(‘7/8~7/10’ — 해 없이). 되돌리는 말을 마지막 일과 견줄 때 쓴다(Codex 재검토 P2-7: 오늘 다시 읽으면 해가 달라지는 날에도 같은 기간이다).
const kakaoRangeMdV229178 = (range = {}) => {
  const [, sm, sd] = String(range.start || "").split("-").map(Number), [, em, ed] = String(range.end || "").split("-").map(Number);
  return sm && sd && em && ed ? `${sm}/${sd}~${em}/${ed}` : "";
};

// 기간 정산이 켜져 있는가. 운영 변수 KAKAO_RANGE_SETTLE_DISABLED=1 이면 기간 말에 예전처럼 달 안내만 보낸다(바인딩 33 → 34, 사용자 지목 → Aside).
function kakaoRangeSettleOnV229178(env) {
  return !/^(?:1|true|on|yes)$/i.test(String(env?.KAKAO_RANGE_SETTLE_DISABLED || "").trim());
}

// 보내는 꼴의 예: 오늘까지 사흘(‘정산 12/17~12/19’, 월초면 지난달에 걸친다). 그대로 보내도 정산할 수 있는 기간이다.
function kakaoRangeExampleV229178(today = kakaoRangeTodayV229178()) {
  const end = new Date(`${today}T00:00:00Z`), start = new Date(end.getTime() - 2 * 86400000);
  const md = (dt) => `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`;
  return `정산 ${md(start)}~${md(end)}`;
}

// 기간 답의 되돌리는 말(‘12/20~22 되돌리기’ — 단추 14자에 들지 않는 긴 기간은 답 글이 보낼 말을 알린다). 기간을 넣는다 — 앞 카드나 다른 기간의 답에서 눌러도 그사이 한 다른 일을
// 되돌리지 않는다(마지막 일이 다른 기간·달이면 그것이 무엇인지 알린다 — Codex 처음 검토 P1-6). 달 없이 보낸 ‘정산 완료 되돌리기’ 는 예전처럼 마지막 일을 되돌린다.
const kakaoRangeUndoWordV229178 = (range = {}) => `${range.short} 되돌리기`;

// 기간 답의 맨 아래 줄. counted = 나눈 지출 건수, people = 나누는 사람 수, doneText = 완료 말이 단추(14자)에 들지 않아 글로 알릴 때. ongoingOnly = 행사 중 줄만(혼자 쓰는 방의 답).
function kakaoRangeTailLinesV229178(range = {}, { counted = 0, people = 0, doneText = false, ongoingOnly = false } = {}) {
  const ongoing = range.ongoing ? ["아직 끝나지 않은 기간이라 지금까지 적힌 지출로 계산했어요."] : [];
  if (ongoingOnly) return ongoing;
  return [
    "",
    `${range.label} 지출 ${numberWithCommas(counted)}건으로 계산했어요.`,
    ...ongoing,
    ...(people > 1 ? ["가계부 구성원 모두 기준이에요."] : []),
    ...(doneText ? [`완료로 표시하려면 ‘${range.doneWord}’라고 보내 주세요.`] : []),
  ];
}

// 정산하지 않은 기간 말의 답(DB 를 부르지 않는다 — 되묻기).
function kakaoRangeGuideTextV229178(range = {}) {
  const example = `예) ${kakaoRangeExampleV229178()}`;
  if (range.error === "future") return [`${range.label}은 아직 오지 않은 기간이에요.`, "지난 날부터 오늘까지의 기간으로 보내 주세요.", example].join("\n");
  if (range.error === "too_long") {
    const month = Number(currentMonthKst().slice(5, 7));
    return ["기간은 두 달 안에서 31일까지 볼 수 있어요.", example, `달 전체는 ‘${month === 1 ? 12 : month - 1}월 정산’처럼 보내 주세요.`].join("\n");
  }
  if (range.error === "reversed") return ["끝 날이 시작 날보다 앞이라 정산하지 않았어요.", example].join("\n");
  if (range.error === "invalid_shape") return [`‘${range.text}’에서 기간을 읽지 못해 아무것도 바꾸지 않았어요.`, example].join("\n");
  return [`‘${range.text}’에는 달력에 없는 날짜가 있어 정산하지 않았어요.`, example].join("\n");
}
// 답 글의 달 이름: 이번 달이면 ‘이번 달’, 올해의 다른 달이면 ‘N월’, 다른 해면 ‘YYYY년 N월’.
function kakaoSettlementMonthLabelV229164(month = "") {
  const now = currentMonthKst();
  if (!month || month === now) return "이번 달";
  const m = Number(month.slice(5, 7));
  return month.slice(0, 4) === now.slice(0, 4) ? `${m}월` : `${month.slice(0, 4)}년 ${m}월`;
}

// V22.9.173: 되돌리는 말(단추·안내 글). 달을 넣는다 — 앞 카드나 다른 달의 답에서 눌러도 그사이 다른 달에 한 일을 되돌리지 않는다(달이 다르면 마지막 일이 무엇인지 알린다).
// ‘N월’ 로 가리킬 수 없는 일 년이 넘은 달은 해까지 쓴다(단추 14자를 넘어 글로만 알린다).
function kakaoBulkUndoWordV229173(kind = "", month = "") {
  const short = `${Number(month.slice(5, 7))}월`;
  const head = parseKakaoSettlementMonthV229164(`${short} 정산`)?.month === month ? short : `${month.slice(0, 4)}년 ${short}`;
  return `${head} ${kind === "payer" ? "지출자" : "정산 완료"} 되돌리기`;
}

// V22.9.176: 혼자 쓰는 방의 정산 답에 다는 단추 이름. 단톡방 단추는 이름을 그대로 보내므로 이름 = 보낼 말이다. ‘나도 정산’ 은 예전부터 정산으로 읽는 말이라(isSettlementCommand)
// 그 방의 다른 사람이 누르면 이 방 가계부에 들어오고 둘이 나눈 답을 받는다 — 해석을 넓히지 않는다. 이번 달 답에만 단다: 달을 넣은 ‘나도 11월 정산’ 은 정산으로 읽지 않는 말이다.
// 단톡방에서 정확히 이 말이 오면 라우터 입구가 ‘정산’ 으로 읽는다(skill-handler.js kakaoSettlementJoinTapV229176) — 그 뒤는 ‘정산’ 이라고 친 것과 똑같다: 이름·가계부 이름·초대코드를 묻는
// 단계의 값으로 받지 않고 그 단계를 끝낸 뒤 정산을 계산한다. ‘정산’ 이라는 이름의 분류가 있는 방의 분류별 예산 단계만은 예전부터 ‘정산’ 을 그 분류를 고른 말로 받으므로
// 이 단추도 그렇게 받는다(Codex 재검토 P2-⑤ — 친 말과 단추가 다르게 움직이지 않게 둔다).
const KAKAO_SETTLEMENT_JOIN_WORD_V229176 = "나도 정산";

// V22.9.72: 정산할 지출이 없으면 짧은 안내만 돌려주고(empty) 호출부가 ‘기록하기’ 버튼을 붙인다(2026-10-20 디자이너 피드백).
// V22.9.164 K7: month(‘YYYY-MM’)를 받으면 그 달로 계산한다(읽는 일은 이번 달과 같다 — 구성원·그 달 기록·나간 사람 이름). 없으면 이번 달.
// V22.9.173: 정산 완료로 표시한 기록은 빼고 계산한다. 표시가 하나도 없는 달의 글은 예전과 같다. 표시를 못 읽으면 금액을 보이지 않는다(failed).
// canSettle: 이 달을 정산 완료로 표시할 지출이 있다, hasSettled: 이미 표시한 지출이 있다(부르는 곳이 단추를 정한다). canManage: 표시할 수 있는 사람이 물었다.
// V22.9.176: group(단톡방에서 물었다)을 받고, 나누는 사람 수(people)와 혼자 쓰는 방의 이번 달 답에 다는 단추 이름(joinWord)을 함께 돌려준다 — 아래 KAKAO_SETTLEMENT_JOIN_WORD_V229176.
// V22.9.178: range(parseKakaoSettleRangeV229178 의 기간)를 받으면 그 기간의 지출로 계산한다. 글 틀은 달 답과 같고, 머리 줄(해를 적은 기간)·‘이 기간’ 이라는 말과 맨 아래 줄 몇
// 개(셈한 건수·행사 중·구성원 모두 기준 — 결정 D-1·완료 말이 단추에 들지 않을 때 보낼 말)만 다르다. 달을 넘는 기간은 시작 달을 month 로 돌려준다. 달 답은 글자까지 예전 그대로다.
async function kakaoSettlementParts(env, household = {}, { month: askedMonth = "", range = null, canManage = false, group = false } = {}) {
  const month = range ? range.months[0] : /^\d{4}-\d{2}$/.test(String(askedMonth || "")) ? String(askedMonth) : currentMonthKst();
  const label = range ? range.label : kakaoSettlementMonthLabelV229164(month);
  const thisMonth = !range && label === "이번 달";
  const title = `📊 ${range ? range.head : month} 정산`;
  const read = range ? await readKakaoSettlementRangeV229178(env, household.id, range) : await readKakaoSettlementMonthV229173(env, household.id, month);
  if (!read.marks) return { empty: false, failed: true, month, text: `${title}\n어떤 기록이 정산 완료인지 확인하지 못해 금액을 보이지 않아요.\n잠시 뒤 다시 보내 주세요.` };
  const { refund, split } = read;
  const model = read.model(split.open);
  const count = Math.max(1, Math.round(Number(model.participantCount || 1)));
  const state = { empty: false, month, people: count, canSettle: split.open.some((row) => String(row.user_id || "").trim() && Math.round(Number(row.amount || 0)) > 0), hasSettled: split.done.length > 0 };
  const changedLines = split.changed.length ? [`정산한 뒤 금액이나 지출자가 바뀐 ${settledCountTextV229173(split.changed)}은 계산에 넣지 않았어요. 웹 거래 내역에서 확인해 주세요.`] : [];
  // V22.9.76 카카오 감사 14: 이 답장에는 환급 계산이 없다. 정산은 지출만 나누고 환급(돌려받은 돈)을 빼지 않으며, 환급 연결
  // 미리보기는 웹 정산 화면(소유자·관리자)에만 있다. 예전 문장은 여기서 환급을 미리 계산해 주는 것처럼 읽혔다.
  const refundNotice = "환급(돌려받은 돈)은 이 정산에서 빼지 않아요. 환급 미리보기는 웹 정산 화면에서 볼 수 있고, 일반 정산 금액과 완료 이력에는 반영하지 않습니다.";
  const refundLines = refund?.available ? kakaoRefundSettlementLines(refund, model) : [refundNotice];
  // V22.9.126 FC-16: 지출자가 없는 지출은 정산에서 빠진다. 웹 정산처럼 뺀 금액을 한 줄로 알린다(예전에는 말없이 빠져 총 지출이 기록 합과 달랐다).
  const unknownPaidLines = Number(model.unknownPaid || 0) > 0 ? [`지출자 미지정 ${numberWithCommas(model.unknownPaid)}원은 정산에서 제외했어요.`] : [];
  if (!model.people.length || (!model.totalExpense && !model.refundTotal)) {
    if (split.states.size) {
      const head = split.done.length ? `${label} 지출 ${settledCountTextV229173(split.done)}은 모두 정산 완료예요.` : `${label}에는 새로 정산할 지출이 없어요.`;
      // V22.9.178: 기간 답의 되돌리는 말은 그 기간을 넣는다(‘7/4~7 되돌리기’ — 그 기간이 마지막 일이 아니면 되돌리지 않고 마지막 일을 알린다).
      const undoWord = range ? kakaoRangeUndoWordV229178(range) : kakaoBulkUndoWordV229173("settle", month);
      return { ...state, text: [title, head, ...changedLines, ...unknownPaidLines, ...(thisMonth ? ["새 지출을 기록하면 그 지출만 다음 정산에 들어가요."] : []), ...(canManage && split.done.length ? [`잘못 표시했으면 ‘${undoWord}’를 보내 주세요.`] : []), "", ...refundLines.map((line) => `※ ${line}`)].join("\n") };
    }
    // D3(V22.9.58): 환급 미리보기 한계 문장은 빈 정산에도 남긴다(validate-d3-refund-guidance).
    // V22.9.164 K7: 다른 달은 ‘N월에는 정산할 지출이 없어요.’ — 지난 달에는 ‘기록이 쌓이면’ 이 맞지 않아 그 줄을 빼고, 이번 달은 예전 글 그대로다.
    const emptyLines = thisMonth ? ["아직 정산할 지출이 없어요.", ...unknownPaidLines, "기록이 쌓이면 한 사람 몫과 누가 누구에게 얼마를 보내면 되는지 바로 계산해 드려요."]
      : [`${label}에는 정산할 지출이 없어요.`, ...unknownPaidLines];
    return { ...state, empty: true, text: [title, `가계부: ${household.name || "가계부"}`, "", ...emptyLines, "", ...refundLines].join("\n") };
  }
  // V22.9.134 S-1: 읽는 차례를 바꾼다 — 무엇을 어떻게 나눴는지 → 누가 누구에게 얼마(할 일) → 사람마다 낸 돈과 결과 → 이름 안내 → 환급 안내.
  const totalText = `${numberWithCommas(model.totalExpense)}원${model.refundTotal ? `(환불 ${numberWithCommas(model.refundTotal)}원 뺌)` : ""}`;
  // 연결한 환불이 지출보다 많은 달(환불 연결이 켜져 있을 때만)은 ‘함께 쓴 돈 -5,000원’ 이라고 하지 않고 남는 지출이 없다고 적는다. 얼마가 많은지는 그다음
  // 줄(kakaoRefundSurplusLine)이 말한다(독립 검토 — ‘-5,000원이에요’ 는 어색하고 다음 줄과 겹쳤다).
  // V22.9.164 K7: 다른 달은 ‘이번 달’ 자리에 ‘N월에’ 를 쓴다(이번 달 글은 그대로).
  const when = range ? "이 기간" : thisMonth ? "이번 달" : `${label}에`;
  // V22.9.173: 이미 정산한 기록을 뺀 달은 무엇을 나눴는지 바로 보이게 ‘아직 정산하지 않은 지출’ 이라고 적고, 뺀 건수·금액을 한 줄로 알린다.
  const partly = split.states.size > 0;
  const settledLines = [...(split.done.length ? [`정산 완료한 ${settledCountTextV229173(split.done)}은 빼고 계산했어요.`] : []), ...changedLines];
  // V22.9.176: 단톡방에서 아직 혼자 쓰는 가계부의 이번 달 정산. 예전 답은 ‘나눌 사람이 한 명뿐이에요’·‘서로 주고받을 돈이 없어요’ 로 끝나 다음에 할 일이 없었다(방에 다른 사람이 있어도
  // 그 사람이 한 번 불러야 이 방 가계부에 들어온다). 이제 함께 쓴 사람이 누를 단추를 알리고, 한 사람뿐인 ‘이렇게 보내면 돼요’·‘한 사람씩 보면’ 은 뺀다(머리 줄의 금액과 같은 말이다).
  // 정산 완료로 뺀 건수·지출자 미지정 금액·환급 안내 줄은 그대로 둔다. 1:1 채팅·다른 달·연결한 환불이 지출보다 많거나 같은 달은 예전 글 그대로다.
  // Codex 처음 검토 P2-1 · 재검토 P2-③: 조회 전용·이용 제한·승인 대기 구성원이 있는 가계부는 나누는 사람이 한 명이어도 예전 글 그대로다(이미 읽은 구성원 목록 read.members 로
  // 본다 — 새로 읽지 않는다). 조회 전용·이용 제한 구성원은 단추를 눌러도 나누는 사람이 되지 않아 같은 답이 되풀이됐다. 승인 대기 구성원은 이 방에서 부르면 들어오지만
  // (group-links-first-record.js), 이 가계부에서 나간 적이 있어 다시 참여를 요청한 사람은 소유자·관리자가 승인해야 하고 그 둘을 여기서는 가를 수 없어 함께 예전 글로 둔다.
  // 구성원 목록에 없는 사람(나간 뒤 다시 요청하지 않은 사람)은 알 수 없다 — 그 사람이 누르면 초대코드로 다시 들어오라는 예전 안내를 받는다. 그래서 글은 누르면 들어온다고
  // 잘라 말하지 않고 ‘눌러 … 들어오면’ 나눠 알린다고 적는다(들어왔을 때의 일만 말한다).
  // Codex 처음 검토 P2-3 · 재검토 P2-④: 단추는 누른 때의 이번 달을 계산한다. 글에 이번 달 정산임을 적고, 달이 바뀐 뒤에 이 달을 부르는 말을 해까지 넣어 한 줄로 알린다
  // (‘2026년 12월 정산’ — V22.9.164 K7. 해를 빼면 한 해 뒤 같은 달에는 그 해의 달을 계산한다).
  const stuck = read.members.some((member) => ["viewer", "blocked", "pending"].includes(String(member?.role || "").toLowerCase()));
  // V22.9.178: 기간 답도 같다 — 단추는 [나도 정산] 대신 그 기간 정산 말(range.word, 14자 안)이다. [나도 정산] 은 이번 달을 셈하므로 기간 답에 달면 기간이 아닌 이번 달을 다시 부른다.
  // 그 방의 다른 사람이 누르면 ‘정산’ 처럼 이 방 가계부에 들어온 뒤(라우터의 방 명령 들이기) 둘이 나눈 그 기간 답을 받는다. 기간은 해까지 정해진 말이라 달이 바뀐 뒤의 줄은 없다.
  if (group && (thisMonth || range) && count === 1 && !stuck && model.totalExpense > 0) {
    const joinWord = range ? range.word : KAKAO_SETTLEMENT_JOIN_WORD_V229176;
    return { ...state, joinWord, text: [
      title,
      `${when} ${partly ? "아직 정산하지 않은 지출은" : "쓴 돈은"} ${totalText}이에요. 아직 혼자 쓰고 있어요.`,
      `함께 쓴 분이 아래 ‘${joinWord}’${josa(joinWord, "을를")} 눌러 이 방 가계부에 들어오면, ${range ? "이 기간" : "이번 달"} 정산을 바로 나눠서 알려 드려요.`,
      ...(range ? kakaoRangeTailLinesV229178(range, { ongoingOnly: true }) : [`달이 바뀐 뒤에는 ‘${Number(month.slice(0, 4))}년 ${Number(month.slice(5, 7))}월 정산’이라고 보내야 이 달을 계산해요.`]),
      ...settledLines,
      ...unknownPaidLines,
      "",
      ...refundLines.map((line) => `※ ${line}`),
    ].join("\n") };
  }
  const headLine = model.totalExpense < 0 ? `${when} 함께 쓴 돈에서 연결한 환불 ${numberWithCommas(model.refundTotal || 0)}원을 빼면 남는 지출이 없어요(${numberWithCommas(count)}명).`
    : count > 1 ? `${when} ${partly ? "아직 정산하지 않은 지출" : "함께 쓴 돈"} ${totalText}을 ${numberWithCommas(count)}명이 똑같이 나눴어요.` : `${when} ${partly ? "아직 정산하지 않은 지출은" : "쓴 돈은"} ${totalText}이에요. 나눌 사람이 한 명뿐이에요.`;
  // 연결한 환불이 지출보다 많은 달의 둘째 줄: 주고받을 돈이 있을 때만 ‘아래대로 보내면 돼요’ 까지 적는다(독립 검토 — 한 사람뿐이면 바로 아래가 ‘주고받을 돈이 없어요’ 다).
  const surplusLine = () => (model.transfers.length ? kakaoRefundSurplusLine(model) : kakaoRefundSurplusLine(model).replace(/ 아래대로 보내면 돼요\.$/, ""));
  const shareLines = model.totalExpense < 0 ? [surplusLine()] : count > 1 ? [kakaoSettlementShareLine(model)] : [];
  // V22.9.44 감사 D-21: 8명·8건을 넘으면 말없이 잘렸다. 남은 수를 한 줄로 알린다.
  // 기본 이름(이름을 정하지 않은 사람)이 보이면 이름 정하는 말을 알린다 — 나눌 사람이 둘 이상일 때만, 실제로 보이는 그 이름을 들어서. ‘예) …’ 줄은 단톡방에서
  // 봇 부르기가 앞에 붙는다(response-builders M-1).
  const build = (shown, withNameHint, noticeFirst = false) => {
    const people = model.people.slice(0, shown).map(kakaoSettlementPersonLineV229134);
    const transfers = model.transfers.slice(0, shown).map((t) => `• ${t.from} → ${t.to}: ${numberWithCommas(t.amount)}원`);
    // V22.9.178(Codex 처음 검토 P2-8): 웹 정산 화면은 달마다라 기간 답에서는 그 화면에서 보라고 하지 않는다.
    const more = (n, unit) => (range ? `외 ${numberWithCommas(n)}${unit}이 더 있어요.` : `외 ${numberWithCommas(n)}${unit}은 웹 정산 화면에서 볼 수 있어요.`);
    const morePeople = model.people.length > shown ? [more(model.people.length - shown, "명")] : [];
    const moreTransfers = model.transfers.length > shown ? [more(model.transfers.length - shown, "건")] : [];
    const defaultName = withNameHint && count > 1 ? String(model.people.slice(0, shown).find((p) => KAKAO_SETTLEMENT_DEFAULT_NAME_V229134.test(String(p.name || "")))?.name || "") : "";
    const nameHint = defaultName ? ["", `이름이 ‘${defaultName}’처럼 보이는 분은 이름을 정해 두면 알아보기 쉬워요.`, "예) 내 이름 민지"] : [];
    const notice = refundLines.map((line) => `※ ${line}`);
    return [
      title,
      headLine,
      ...shareLines,
      ...settledLines,
      ...unknownPaidLines,
      ...(noticeFirst ? notice : []),
      "",
      ...(transfers.length ? ["💸 이렇게 보내면 돼요", ...transfers, ...moreTransfers] : ["💸 서로 주고받을 돈이 없어요."]),
      "",
      "🧾 한 사람씩 보면",
      ...people,
      ...morePeople,
      ...rangeLines,
      ...nameHint,
      ...(noticeFirst ? [] : ["", ...notice]),
    ].join("\n");
  };
  // V22.9.178: 기간 답의 맨 아래 줄(셈한 건수·행사 중·구성원 모두 기준·완료 말). 달 답에는 없다.
  const rangeLines = range ? kakaoRangeTailLinesV229178(range, {
    counted: split.open.filter((row) => String(row.user_id || "").trim() && Math.round(Number(row.amount || 0)) > 0).length,
    people: count, doneText: canManage && state.canSettle && range.doneWord.length > 14,
  }) : [];
  // 글 말풍선 안전 길이(950자)를 넘으면 끝이 잘린다. 환급 안내가 잘리지 않게: 이름이 긴 사람이 많은 달에는 이름 안내를 먼저 빼고, 그래도 넘으면 보이는 줄 수를
  // 줄인다(‘외 N명’ 이 알린다). 세 줄까지 줄여도 넘으면(이름이 아주 긴 경우) 환급 안내를 사람 목록 앞에 두고 줄 수를 한 줄까지 더 줄인다 — 그래도 넘으면 목록 쪽이 잘린다.
  let text = build(8, true);
  if (text.length > KAKAO_SETTLEMENT_TEXT_MAX_V229134) text = build(8, false);
  for (let shown = 7; text.length > KAKAO_SETTLEMENT_TEXT_MAX_V229134 && shown >= 3; shown -= 1) text = build(shown, false);
  for (let shown = 3; text.length > KAKAO_SETTLEMENT_TEXT_MAX_V229134 && shown >= 1; shown -= 1) text = build(shown, false, true);
  // V22.9.177: 1:1 채팅에서 나누는 사람이 한 명이고 정산할 순지출(연결한 환불을 뺀, 아직 정산하지 않은 지출)이 남은 답(어느 달이든)이면 directInvite —
  // 부르는 곳이 글 뒤에 [단톡방에 초대하기] 카드를 단다. 글은 그대로다.
  return { ...state, text, directInvite: !group && count === 1 && model.totalExpense > 0 };
}

// V22.9.173: 그 달 정산에 쓰는 것(구성원·기록·정산 완료 표시)을 동시에 읽는다. 정산 답과 정산 완료·지출자 바꾸기(settle-commands-v229173.js — 물을 때와, 잠금 안에서 저장하기 전)가 같은 값을 쓴다.
// 표시를 못 읽으면 marks·settled 가 null 이다 — 부르는 곳은 금액을 보이지도, 무엇을 바꾸지도 않는다. model(행) 은 그 행만 똑같이 나눈 계산이다.
async function readKakaoSettlementMonthV229173(env, householdId = "", month = "") {
  // V22.9.79 D-5: 환불 연결 플래그가 켜지면 같은 달 환급 행까지 한 번에 읽고 연결한 환불을 정산에서 뺀다(꺼지면 예전 그대로).
  // 표가 없으면(DDL 적용 전) 연결 없이 예전 답장과 같다. 원래 지출 고르기는 웹 정산 화면에서만 한다.
  const refundOn = refundLinksEnabled(env);
  const [members, monthRows, settled] = await Promise.all([
    fetchHouseholdMembers(env, householdId),
    fetchAdminRows(env, { month, householdId, type: refundOn ? "all" : "expense" }),
    readSettledMarksV229173(env, householdId, month).catch((err) => {
      rememberOpsEvent({ kind: "settled_marks_read_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
      return null;
    }),
  ]);
  const marks = settled?.marks || null;
  const expenses = refundOn ? monthRows.filter((row) => row.type === "expense") : monthRows;
  const refund = refundOn ? settledRefundStateV229173(await loadRefundLinkMonthState(env, { householdId, monthRows }), marks) : null;
  // V22.9.77 감사 B-5: 웹 정산과 같이 나간 사람의 이름을 읽어 ‘별명(나간 구성원)’으로 구분한다(명단에 없는 지출자가 없으면 읽지 않는다).
  const formerMembers = await fetchFormerSpenderMembers(env, refund ? refundSettlementSpenderRows(expenses, refund) : expenses, members);
  const model = (rows) => buildSettlementModel(rows, members, { formerMembers, ...(refund?.netting ? { refundNetting: refund.netting } : {}) });
  return { members, formerMembers, expenses, refund, settled, marks, split: splitSettledRowsV229173(expenses, marks, members), model };
}

// V22.9.178: 기간 정산에 쓰는 것 — 달 읽기(위)와 같은 셋을 동시에 읽되, 기록은 그 기간만(fetchAdminRowsRange — 칸·차례가 달 읽기와 같다), 정산 완료 표시는 기간이 걸친 달마다 그 달을 볼 때
// 읽는 줄을 모아 한 번에 읽는다(features/settled-marks-v229173.js readSettledMarksRangeV229178 — 두 달이면 네 줄, 읽기 수는 달 정산과 같다). 기록마다의 표시는 그 기록의 달을 볼 때와
// 같게 정한다(marksFor). settled.docs[0] 은 시작 달 줄이다 — 정산 완료 표시·되돌리기가 그 줄에 쓰고, 그 줄은 두 달 모두를 볼 때 읽힌다(이웃 달).
// 기록의 지출자가 표시할 때와 다른 기록을 ‘정산 뒤 바뀜’ 과 ‘합친 계정’ 으로 가르는 사람 번호는 이 기간의 기록과 구성원으로 본다(달 화면은 그 달 기록 — 어느 쪽이든 정산 계산에서는 빠진다).
async function readKakaoSettlementRangeV229178(env, householdId = "", range = {}) {
  const refundOn = refundLinksEnabled(env);
  const [members, rangeRows, settled] = await Promise.all([
    fetchHouseholdMembers(env, householdId),
    fetchAdminRowsRange(env, { householdId, start: range.start, end: range.next, type: refundOn ? "all" : "expense" }),
    readSettledMarksRangeV229178(env, householdId, range.months).catch((err) => {
      rememberOpsEvent({ kind: "settled_marks_read_failed", severity: "warn", path: "/skill", method: "POST", detail: safeError(err) });
      return null;
    }),
  ]);
  const expenses = refundOn ? rangeRows.filter((row) => row.type === "expense") : rangeRows;
  const marks = settled ? settled.marksFor(expenses) : null;
  const refund = refundOn ? settledRefundStateV229173(await loadRefundLinkMonthState(env, { householdId, monthRows: rangeRows }), marks) : null;
  const formerMembers = await fetchFormerSpenderMembers(env, refund ? refundSettlementSpenderRows(expenses, refund) : expenses, members);
  const model = (rows) => buildSettlementModel(rows, members, { formerMembers, ...(refund?.netting ? { refundNetting: refund.netting } : {}) });
  return { members, formerMembers, expenses, refund, settled: settled ? { docs: settled.docs, latest: settled.latest, marks } : null, marks, split: splitSettledRowsV229173(expenses, marks, members), model };
}

// V22.9.80 T-39: ‘얼마나 썼어’·‘얼마 나갔어’·‘돈 얼마나 나갔지’도 ‘얼마 썼어’와 같은 이번 달 요약 물음이다. 예전에는 요약 낱말(‘얼마 썼’)만 보아
// 이런 말이 "무슨 뜻인지 이해하지 못했어요"로 답했다. 문장 전체가 이 물음 꼴이고 금액이 없을 때만 읽는다(‘얼마나 썼는지 몰라 커피 4500’은 기록이다).
// 기간 말이 앞에 있는 물음(‘지난달 얼마나 썼지’·‘저저번달 얼마나 썼어’)은 parseKakaoSummaryRange 가 먼저 그 기간(읽지 못한 기간은 그 안내)으로 답한다.
function isKakaoSpentQuestion(text = "") {
  const t = normalizeText(text);
  return /^(?:\S.*?\s)?(?:돈\s*)?얼마(?:나)?\s*(?:썼|나갔)(?:어|지|죠|나|니|냐|는지|더라)?요?(?:\s*(?:알려줘|보여줘))?$/.test(t) && !extractAmount(t);
}

// V22.9.167 K8 L(사용자 결정 5): 기간 말 없는 ‘총 지출’·‘총지출’ 과 ‘(총)지출 + 얼마·얼마야·얼마지·내역·보여줘’ 는 이번 달 요약이다(‘지출 합계’ 와 같은 답 — 예전에는 기록 안내).
// 맨 ‘지출’ 은 예전 답 그대로다. 금액이 든 말은 꼴이 끝까지 맞지 않아 여기 오지 않는다.
const KAKAO_SPEND_SUMMARY_ASK_V229167 = /^(?:총\s?지출(?:\s?(?:얼마(?:야|지)?|내역|보여\s?줘))?|지출\s?(?:얼마(?:야|지)?|내역|보여\s?줘))$/;

function isSummaryCommand(text) {
  return detectKakaoNaturalIntent(text).intent === "SUMMARY" || /^(요약|이번달|이번 달|월요약|월 요약|합계|현황|통계|분류별지출|분류별 지출|이번달요약|이번 달 요약)$/i.test(normalizeText(text)) || isKakaoSpentQuestion(text)
    || KAKAO_SPEND_SUMMARY_ASK_V229167.test(normalizeText(text));
}

// V22.9.159(제보 점검 2026-12-05 — K2e): 남은 예산을 묻는 금액 없는 고정 꼴 몇 개를 더한다(‘이번달 얼마 남았어’·‘얼마 남았나’·‘남은 돈 알려줘’·‘잔액’ 이
// 못 알아들음으로 떨어졌다). 띄어쓰기 차이와 끝 물음표만 받고 오타 꼴(‘얼마남앗나’)은 넓게 잡지 않는다.
const KAKAO_BUDGET_LEFT_ASK_V229159 = /^(?:이번\s?달\s?얼마\s?남았(?:어|나)|얼마\s?남았나|남은\s?(?:돈|예산)\s?알려\s?줘|잔액(?:\s?알려\s?줘)?)\s?[?？]?$/;

// V22.9.162 ②(2026-12-05 사용자 결정 — 분류 물음에 그 분류 한 장으로 답하기): 금액 없는 정확한 꼴만 받는다. 분류 후보는 고정 물음 부분(기간 머리·끝말)을 뗀
// 나머지 전체이고, 그 가계부의 분류 이름과 정확히 같은지(띄어쓰기 정규화)는 부르는 곳(skill-handler.js — resolveKakaoAskCategoryV229162)이 본다. 아니면 예전 길
// (‘커피 얼마 나갔어’ = 이번 달 요약).
//   ‘<분류> 얼마 썼어|썼지|썼나|나갔어’(‘얼마나’·‘돈 얼마’·끝말은 isKakaoSpentQuestion 과 같다) · ‘이번 달 <분류>’ · ‘이번 달 <분류> 얼마 썼어’
//   ‘<분류> 얼마 남았어|남았나’ · ‘<분류> 남은 예산’ · ‘<분류> 예산 얼마 남았어’ · ‘지난달 <분류> 얼마 썼어’(지난달). 그 밖의 기간 말은 예전 길이다.
// Codex 처음 검토(P2): 분류 이름에는 띄어쓰기가 있을 수 있다(웹에서 80자까지 — ‘반려동물 병원비’). 예전 꼴은 띄어쓰기 없는 20자 한 덩어리만 받아 그런 분류를 물으면
// 이번 달 요약이 나갔다. 이제 후보는 숫자로 시작하지 않는 덩어리들·80자까지다.
// Codex 재검토(N9 P2): 고정 물음 부분을 뗀 나머지 전체가 후보다(덩어리 수 상한 없음 — 예전 여덟 덩어리 상한 뺌). 예전에는 여러 덩어리 후보에 기간·물음·명령
// 낱말이 하나라도 있으면 분류로 보지 않아, 등록된 ‘주말 외식’ 을 물은 ‘주말 외식 얼마 썼어’ 가 ‘요약할 기간을 읽지 못했어요: 주말’ 이 됐다. 이제는 덩어리가 모두
// 그런 낱말(아래 — 조사 하나를 뗀 꼴도)일 때만 분류로 보지 않는다(‘이번 달 얼마 썼어’·‘이번 달 요약 보여줘’ 같은 흔한 물음은 분류 목록을 읽지 않고 예전 길).
// 그 밖의 후보는 부르는 곳이 등록된 분류 이름과 정확히 같은지 본다 — 아니면 예전 길 그대로(그런 말은 분류 목록 읽기 한 번이 는다). 금액이 든 말은 예전처럼 받지 않는다.
const KAKAO_CATEGORY_SPENT_TAIL_V229162 = "(?:돈\\s*)?얼마(?:나)?\\s*(?:썼|나갔)(?:어|지|죠|나|니|냐|는지|더라)?요?(?:\\s*(?:알려줘|보여줘))?";
const KAKAO_CATEGORY_NAME_V229162 = "([^\\s\\d]\\S*(?:\\s+\\S+)*?)";
const KAKAO_CATEGORY_SPENT_ASK_V229162 = new RegExp(`^(?:(이번|지난)\\s?달\\s+)?${KAKAO_CATEGORY_NAME_V229162}\\s+${KAKAO_CATEGORY_SPENT_TAIL_V229162}$`);
const KAKAO_CATEGORY_MONTH_ASK_V229162 = new RegExp(`^이번\\s?달\\s+${KAKAO_CATEGORY_NAME_V229162}$`);
// V22.9.167 K8 L(사용자 결정 5): ‘<분류> 얼마’·‘<분류> 얼마야|얼마지’·‘이번 달|지난달 <분류> 얼마’ 도 분류 물음이다(짧은 꼴 — short). 덩어리 가운데 하나라도 아래 기간·물음·명령
// 낱말이면(조사 하나를 뗀 꼴도) 분류로 보지 않는다(옛 꼴보다 좁다 — ‘지출 얼마’·‘수입 얼마’·‘이번 달 얼마’·‘돈 얼마’ 는 예전 길). 다른 조회 말이 이미 답하는 글(‘월급 얼마’·
// ‘더치페이 얼마’·‘사용 금액 얼마’)은 부르는 곳(skill-handler.js)이 그 답을 먼저 본다 — 그런 말은 분류 목록을 읽지 않는다. 짧은 꼴은 부르는 곳이 { short: true } 로 켤 때만
// 본다(기본은 V22.9.162 의 정확한 꼴만 — 열린 수정 창의 값 판정 isKakaoCommandLike 는 짧은 꼴을 명령으로 보지 않는다, 예전처럼 창의 값).
const KAKAO_CATEGORY_HOW_MUCH_ASK_V229167 = new RegExp(`^(?:(이번|지난)\\s?달\\s+)?${KAKAO_CATEGORY_NAME_V229162}\\s+얼마(?:야|지)?$`);
const KAKAO_CATEGORY_LEFT_ASK_V229162 = new RegExp(`^${KAKAO_CATEGORY_NAME_V229162}\\s+(?:(?:예산\\s+)?얼마(?:나)?\\s*남았(?:어|나|지|니|냐|는지|더라)?요?(?:\\s*(?:알려줘|보여줘))?|남은\\s?예산)$`);
const KAKAO_CATEGORY_ASK_PHRASE_WORDS_V229162 = new Set(["이번", "지난", "저번", "요번", "지지난", "저저번", "다음", "다다음", "담", "달", "이달", "이번달", "지난달", "저번달", "요번달", "지지난달", "저저번달", "다음달", "다다음달", "담달", "내달", "전달", "내년", "오늘", "어제", "그제", "그저께", "엊그제", "내일", "주", "이번주", "지난주", "저번주", "주말", "평일", "올해", "작년", "요즘", "최근", "방금", "아까", "하루", "얼마", "얼마나", "남았어", "남았나", "남았지", "남은", "예산", "썼어", "썼지", "썼나", "나갔어", "알려줘", "보여줘", "알려", "보여", "요약", "기록", "내역", "목록", "정산", "총", "전체", "모두", "다", "돈", "뭐", "왜", "어디", "언제", "어떻게", "몇", "거", "것", "좀", "나", "내가", "우리", "합계", "잔액", "지출", "수입", "현황", "통계", "리포트", "분석", "가계부"]);
function kakaoCategoryAskNameV229162(name = "") {
  const value = String(name || "").trim();
  if (!value || value.length > 80) return "";
  const tokens = value.split(/\s+/);
  if (tokens.length > 1 && tokens.every((token) => KAKAO_CATEGORY_ASK_PHRASE_WORDS_V229162.has(token) || KAKAO_CATEGORY_ASK_PHRASE_WORDS_V229162.has(token.replace(/(?:에는|에서|에|은|는|도|엔)$/, "")))) return "";
  return value;
}
function parseKakaoCategoryAskV229162(text = "", { short = false } = {}) {
  const t = normalizeText(text).replace(/\s*[?？!.~]+$/, "");
  if (!t || extractAmount(t)) return null;
  const found = (() => {
    const spent = t.match(KAKAO_CATEGORY_SPENT_ASK_V229162);
    if (spent) return { name: spent[2], month: spent[1] === "지난" ? "last" : "this" };
    // V22.9.167 K8 L: 짧은 꼴은 옛 ‘이번 달 <이름>’ 꼴보다 먼저 본다(‘이번 달 식비 얼마’ 를 옛 꼴은 이름 ‘식비 얼마’ 로 읽었다). 이름에 기간·물음·명령 낱말이 있으면
    // 짧은 꼴이 아니고 아래 옛 꼴 그대로다.
    const howMuch = short ? t.match(KAKAO_CATEGORY_HOW_MUCH_ASK_V229167) : null;
    const phrase = (token) => KAKAO_CATEGORY_ASK_PHRASE_WORDS_V229162.has(token) || KAKAO_CATEGORY_ASK_PHRASE_WORDS_V229162.has(token.replace(/(?:에는|에서|에|은|는|도|엔)$/, ""));
    if (howMuch && !howMuch[2].split(/\s+/).some(phrase)) return { name: howMuch[2], month: howMuch[1] === "지난" ? "last" : "this", short: true };
    const month = t.match(KAKAO_CATEGORY_MONTH_ASK_V229162);
    if (month) return { name: month[1], month: "this" };
    const left = t.match(KAKAO_CATEGORY_LEFT_ASK_V229162);
    if (left) return { name: left[1], month: "this" };
    return null;
  })();
  const category = found ? kakaoCategoryAskNameV229162(found.name) : "";
  return category ? { category, month: found.month, ...(found.short ? { short: true } : {}) } : null;
}

// 이름 입력 단계의 조회 판정(guided-flow-state.js isKakaoReadQuestionV22979 — Codex 처음 검토 #8)도 이 꼴을 쓴다.
function isKakaoBudgetLeftAskV229159(text = "") {
  return KAKAO_BUDGET_LEFT_ASK_V229159.test(normalizeText(text));
}

function isBudgetCommand(text) {
  return detectKakaoNaturalIntent(text).intent === "BUDGET_STATUS" || isKakaoBudgetLeftAskV229159(text) || /^(남은예산|남은 예산|예산|예산확인|예산 확인|월예산|월 예산|이번달예산|이번 달 예산|예산현황|예산 현황|예산잔액|예산 잔액|사용금액|사용 금액|예산사용률|예산 사용률|예산 얼마나 남았어|예산얼마나남았어|얼마남았어|얼마 남았어|돈얼마남았어|돈 얼마 남았어|남은금액|남은 금액|남은돈|남은 돈|쓸수있는돈|쓸 수 있는 돈|쓸수있는금액|쓸 수 있는 금액|이번달 얼마 쓸 수 있어|이번 달 얼마 쓸 수 있어|잔여예산|잔여 예산|내예산|내 예산|내예산확인|내 예산 확인)$/i.test(normalizeText(text));
}

// V22.9.167 K8 L(사용자 결정 5): ‘내역 보여줘’·‘기록 보여줘’(+ 보기·알려줘)는 최근 내역이다(예전에는 못 알아들음). 하루를 가리킨 말(‘오늘 기록 보여줘’)은 예전처럼 그날 목록이다.
const KAKAO_RECENT_LIST_ASK_V229167 = /^(?:내역|기록)\s?(?:보여\s?줘(?:요)?|보기|알려\s?줘(?:요)?)$/;

function isRecentCommand(text) {
  return detectKakaoNaturalIntent(text).intent === "RECENT_RECORDS" || KAKAO_RECENT_LIST_ASK_V229167.test(normalizeText(text)) || /^(최근|최근기록|최근 기록|최근내역|최근 내역|내기록|내 기록|내가쓴내역|내가 쓴 내역|내역|마지막|마지막내역|마지막 내역|방금기록|방금 기록|최근 5건|최근5건|오늘기록보기|오늘 기록 보기|오늘기록|오늘 기록|오늘내역|오늘 내역|오늘뭐썼어|오늘 뭐 썼어|오늘쓴거|오늘 쓴 거)$/i.test(normalizeText(text));
}

function isUndoCommand(text) {
  const t = normalizeText(text);
  // V22.9.93 Q-25: ‘방금 거 취소’·‘방금 입력 취소’·‘잘못 입력했어’ 가 ‘무슨 뜻인지 이해하지 못했어요’ 였다. ‘취소’ 와 같은 안내를 받는다(지우지는 않는다).
  return /^(취소|방금취소|방금 취소|삭제|방금삭제|방금 삭제|마지막삭제|마지막 삭제|입력취소|입력 취소|잘못입력|잘못 입력|되돌리기|실행\s?취소|방금 거 삭제)$/i.test(t)
    || /^취소(?:요|\s*해\s*(?:줘요?|주세요)|\s*할게요?)$/.test(t)
    || /^(?:방금|아까|마지막)\s*(?:거|것|건|꺼|기록|입력)?\s*취소(?:요|\s*해\s*(?:줘요?|주세요)?|\s*할게요?)?$/.test(t)
    || /^잘못\s*(?:입력|기록|적|썼|쓴|저장)(?:했어요?|했어|했네|했다|었어요?|어요?)?$/.test(t);
}

function isInputExampleCommand(text) {
  return detectKakaoNaturalIntent(text).intent === "INPUT_EXAMPLE" || /^(\/?기록|기록방법|기록 방법|\/?입력|입력하기|지출입력|지출 입력|수입입력|수입 입력|입력예시|입력 예시|예시|예제|어떻게입력|어떻게 입력|카톡입력|카톡 입력)$/i.test(normalizeText(text));
}

function isKeywordGuideCommand(text) {
  return detectKakaoNaturalIntent(text).intent === "KEYWORD_GUIDE" || /^(키워드|키워드안내|키워드 안내|분류|분류설정|분류 설정|자동분류|자동 분류)$/i.test(normalizeText(text));
}

function isEditGuideSimpleCommand(text) {
  return detectKakaoNaturalIntent(text).intent === "EDIT_GUIDE" || /^(수정|수정방법|수정 방법|삭제방법|삭제 방법|번호수정|번호 수정|수정가이드|수정 가이드|방금수정|방금 수정|수정할래|수정할게|수정하고 싶어|고칠래|고칠게|고치고 싶어)$/i.test(normalizeText(text));
}

function isReserveGuideCommand(text) {
  return detectKakaoNaturalIntent(text).intent === "RESERVE_GUIDE" || /^(정기지출|정기 지출|자동차세|재산세|자동차보험|보험준비|보험 준비|준비금|알림|납부알림|납부 알림)$/i.test(normalizeText(text));
}

// V22.9.76: 운영자용 오픈빌더 설정 안내(Skill URL·블록 연결)는 운영자 낱말로만 연다. 예전에는 사용자가 칠 만한
// '카카오 설정'·'봇 설정'·'심사'·'운영 점검'·'챗봇 점검'·'블록 설정'에도 이 안내가 나갔다.
function isOpenBuilderGuideCommand(text) {
  return /^(오픈빌더|openbuilder|폴백|스킬연결|스킬 연결|발화목록|발화 목록)$/i.test(normalizeText(text));
}

function isBrandGuideCommand(text) {
  return /^(브랜드|브랜드명|로고|말해가계부|똑똑한가계부|심사문구|심사 문구)$/i.test(normalizeText(text));
}

function isDataPolicyCommand(text) {
  return detectKakaoNaturalIntent(text).intent === "DATA_POLICY" || /^(개인정보|개인정보처리|데이터보관|데이터 보관|보관기준|삭제기준|삭제 기준|프라이버시)$/i.test(normalizeText(text));
}

function isGroupLinkInfoCommand(text) {
  return /^(단톡방|단톡방정보|단톡방 정보|단톡방연결|단톡방 연결|단톡연결|단톡 연결|단체방연결|단체방 연결|그룹방연결|그룹방 연결|그룹연결|그룹 연결|이방연결|이 방 연결|방연결|방 연결|방정보|방 정보|그룹정보|그룹 정보)$/i.test(normalizeText(text));
}

function parseGroupBindCommand(text = "") {
  const m = String(text || "").trim().match(/^(?:단톡방\s*연결|그룹\s*연결|방\s*연결|이방\s*연결)\s+([A-Za-z0-9가-힣_-]{4,40})$/i);
  return m ? m[1].trim().toUpperCase() : "";
}
// @build:exports-start
export {
  KAKAO_CATEGORY_ASK_PHRASE_WORDS_V229162, KAKAO_SETTLEMENT_DEFAULT_NAME_V229134,
  KAKAO_SETTLEMENT_JOIN_WORD_V229176, KAKAO_SETTLEMENT_TIME_WORD_V229164, isBrandGuideCommand,
  isBudgetCommand, isDataPolicyCommand, isEditGuideSimpleCommand, isGroupLinkInfoCommand,
  isHelpCommand, isInputExampleCommand, isInviteCommand, isJoinCancelCommand,
  isKakaoBudgetLeftAskV229159, isKeywordGuideCommand, isLinkCommand, isOpenBuilderGuideCommand,
  isRecentCommand, isReserveGuideCommand, isSettlementCommand, isSummaryCommand, isUndoCommand,
  kakaoBulkUndoWordV229173, kakaoRangeFromKeyV229178, kakaoRangeGuideTextV229178,
  kakaoRangeMdV229178, kakaoRangeSettleOnV229178, kakaoRangeTextV229178, kakaoRangeUndoWordV229178,
  kakaoSettlementMonthGuideTextV229164, kakaoSettlementMonthLabelV229164, kakaoSettlementParts,
  parseGroupBindCommand, parseJoinCode, parseKakaoCategoryAskV229162, parseKakaoMemberPolicyCommand,
  parseKakaoSettleRangeV229178, parseKakaoSettlementMonthV229164, readKakaoSettlementMonthV229173,
  readKakaoSettlementRangeV229178,
};
// @build:exports-end
