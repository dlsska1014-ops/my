// V22.9.148 첫 기록 판 검사.
//   1. 관제가 못 알아들은 답을 따로 센다 — 출시 뒤 ‘무슨 뜻인지 이해하지 못했어요’·‘내용과 금액을 한 문장으로…’ 답이 ‘ok’ 로 세어져
//      못 알아들음을 셀 수 없었다(관제가 옛 문장 ‘정확히 이해하지 못했’ 만 찾았다). 답을 만든 곳이 이름·결과를 직접 적는다(markKakaoNluOutcomeV229148):
//      못 알아들음 NO_MATCH/fallback, 금액 없음 NO_AMOUNT/fallback, 단추 이름만 BUTTON_LABEL/fallback, 이름·초대·예산·가계부 안내 NO_MATCH/clarify,
//      인사 GREETING/ok, 가계부 없는 사람의 첫 안내 FIRST_CONTACT/clarify(아직 기록 전의 안내 단계), 저장한 답 TRANSACTION/ok.
//      저장하는 관제 줄(record_nlu_metric)에도 그 이름이 간다(글은 없다). 낱말 없는 말(‘?’ — 판별 EMPTY)도 못 알아들음 답이면 NO_MATCH.
//   2. 관제가 답의 모든 말풍선 글을 읽는다 — 단톡방 답(단추가 붙으면 카드)과 1:1 답의 둘째 말풍선은 예전에 늘 ‘ok’ 였다(저장 확인 지연·
//      고치기 실패까지). 문구 판정은 봇이 쓴 말만 본다 — 기록 줄의 메모·이름 줄(‘가계부: 서버 오류 대응팀’)·따옴표 안의 원래 문장
//      (‘서버 오류 수리비’·‘잠시 후 다시 갈 커피’)은 뺀다. 저장한 답의 표시는 지금 답 꼴에서 결과를 바꾸지 않는 대비다(그런 줄을 모두 빼므로).
//   3. 못 알아들은 뒤의 바로답은 [기록방법]·[도움말 보기](예전 [오늘기록] 은 첫 기록 전엔 ‘아직 기록이 없어요’ 만 보였다), 1:1 도움말·기록하는 법의
//      예시에는 ‘@말해가계부’ 가 없다(단톡방은 그대로). 답 글의 첫 줄은 예전과 같다.
//   4. 웹 정산 소수 몫(추적표 V147:G-2): 90,000원 0.7 : 0.3 = 63,000 / 27,000(예전 62,999 / 27,001), 0.1 셋에 30,000원 = 10,000원씩.
//      무작위 소수 몫은 BigInt 정답과, 정수 몫·동일·품목별은 예전 식과 같은지 본다(바뀌는 것은 소수 몫뿐).
//   5. 2026-11-27 운영 DB 권한 정리의 기록 파일(실행 금지 가드, 프로젝트 식별자 없음)과 SQL_HISTORY 줄.
//   6. Codex 검토(2026-11-27, 병합 뒤·승격 전)에서 나온 것: 실패 사례 저장이 꺼져 있으면 메모리의 최근 사건에도 문장을 남기지 않는다, 시작·도움말
//      카드의 이름 줄(‘이 방 가계부:’·‘지금 가계부:’·‘가계부 이름:’ 등)과 겹친 따옴표(바깥 짝까지)도 문구 판정에서 뺀다, 표시는 한 줄 전체로만 대조한다,
//      카드의 머리말·목록도 읽는다, 가계부 없는 사람의 ‘다른 가계부’ 도 첫 안내로 센다, 0.001 단위 반올림의 실수 오차(0.5005), 비율·인원수 지문의
//      계산식 표지(이 판 전에 연 화면의 완료를 거절), 기록 파일의 적용문은 주석(가드만 실행되는 문)과 그 검사의 대조 사례.
//      2차 검토(고친 부분만): 스킬 사건(관리자 /ops-snapshot.json 의 skill.recent)에도 문장을 남기지 않는다(스냅샷의 두 목록을 읽는다), 0.001 단위 반올림은
//      십진 글자로 한 번만(0.5004999999 = 500 단위), 배포 경계의 같은 완료(이 판 전 지문 + 같은 몫)는 ‘이미 완료’, 이름 안의 짝 없는 따옴표와 목록 줄
//      (가계부 고르기·내 가계부 목록·상위 지출·예산 현황·고를 값)의 이름은 뺀다(후보가 둘인 실제 고르기 답), 기록 파일은 정해 둔 세 줄과 그대로 비교(CR·블록
//      주석 없음), 이름 꼬리표는 Acorn 으로 템플릿 조각을 읽어 모은다, 환불 연결 v3 지문의 계산식 표지.
//      3차 검토(고친 부분만): 잘못된 JSON 본문은 스킬 사건의 detail 에도 남기지 않는다(고정 이름·글자 수·위치), 상위 지출·예산 현황 줄은 만드는 꼴 그대로
//      (분류 이름이 ‘1. 점심: 5000원’ 인 예산 물음은 되묻기), 단톡방의 번호 예시가 붙은 알리는 줄, 짝이 어긋난 따옴표는 방향별로(판정 낱말이 든 답 글 줄마다
//      보간식에 짝 없는 따옴표 값을 넣어 본다), 예시 줄(‘예: ’ — 별명이 든 이름 제안)은 뺀다(그 줄들에 판정 낱말이 없음을 본다), 꼬리표는 변수 이름과 상관없이
//      모두 모아 빼거나 사람이 확인한 표와 대조, 이 판 전 지문은 비교할 이력이 있을 때만(저장 길의 지문 계산 수를 센다), 몫 칸이 빠진 이력은 같은 완료가
//      아니다, 환불 연결이 실제로 있는 달의 배포 경계, 0.1 단위 1만 가지는 20억 원으로(한 단위 차이가 몫에 나타난다).
//      3차 고침 중 찾은 것(V148:C-33): 운영·스킬·NLU 사건의 오류 글에서 DB 가 옮겨 적은 행·받은 값과 JSON.parse 가 옮겨 적은 글을 뺀다(이 런타임의 실제 문구,
//      DB 가 기록 저장을 거절한 카카오 답의 관리자 스냅샷).
//      4차 검토(3차 고침만): 끊긴 받은 값(안쪽 따옴표)·DB 오류 본문은 구조로 읽어 값을 뺀다(띄어 쓴·여러 줄 JSON, PGRST100, 처음 보는 열쇠, JSON 이 아닌 본문),
//      잘못된 JSON 본문의 위치는 V8 문구 끝의 위치만, 중복으로 건너뛴 기록의 상세는 지문만, 글머리표 금액 줄·정산 사람별 줄의 이름은 뺀다, 예산 금액 물음은
//      만든 곳이 결과를 적는다, 곧은 따옴표가 셋 넘는 값, 맨 앞 요청 번호는 남긴다(NLU 사건과 잇는다), JSON.parse 문구는 V8 머리와 함께, 확인한 식 표는 식 전체로.
//      4차 고침 중 찾은 것: 따옴표를 먼저 빼고 줄의 꼴을 본다(기록 줄을 흉내 낸 되풀이 값), 별도 구매 답의 결과 표시, 비밀 낱말 가리기(‘$1’·Bearer 뒤의 값).
//      5차 검토(4차 고침만): DB 오류 글의 본문 경계·겹친 값·raise 이름표·SQLSTATE 꼴, 목록 줄의 이름, 기록 줄을 내는 곳 모두(번호 있음·없음), 단톡방 표지.
//      6차 검토(5차 고침만): DB 오류 글의 본문은 상세 끝까지 — Worker 진단은 오류 글 앞(가짜 꼬리 진단 없음), 오류 글이 둘인 사건은 따로 가린다, 오류 번호는
//      PostgreSQL·PostgREST 번호표 그대로, 기록 줄은 글의 꼴로 가리지 않고 만든 곳이 결과를 적는다(여러 줄 메모·이름 속 기록 꼴), 표지는 1:1 이면 그대로·단톡방이면
//      보내는 꼴로 바꾼 첫 줄로도. 검사: 기록 줄을 내는 곳마다 실제 바로답·적는 결과로 대조하고 곳마다 대조 수가 0 이면 떨어진다, join 의 빈 줄, 갈래 템플릿 안의
//      조건식, 줄 첫머리 이름표, safeError 뒤 전체, git 이 아는 SQL 만.
//      7차 검토(6차 고침만): 주소가 든 답은 보낸 꼴(링크를 옮긴 첫 줄)로도 표지를 찾는다, 복구하지 못한 답·‘방금’ 의 감사 기록을 읽지 못한 답은 오류로 적는다,
//      카카오 로그인 오류의 추적 번호는 받은 값 앞(값은 OAuth 오류 이름 꼴만), 여러 건 저장 답의 기록 줄도 기록 줄을 내는 곳으로 센다. 검사: git 이 없는 배포
//      묶음은 배포 묶음 목록의 SQL(해시 대조)과 고정한 이름표 해시로, 고르는 답의 원본마다·결과 이름을 돌려주는 함수의 갈래마다 대조, 오류 번호표는 받아 둔
//      PostgreSQL·PostgREST 원본의 해시로, filter 는 filter(Boolean)·같은 값 화살표만 빈 원소를 뺀다, 빈 글일 수 있는 보간식 뒤의 이름표, filter 뒤 join 의
//      오류 꼬리, 요청에서 받은 값 뒤의 진단 꼬리, 고르는 창 바로답은 저장한 다음 창의 단계로.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse as parseAcorn } from "../tools/vendor/acorn.mjs";
import { app, BASE, counter, failure, fixture, formFields, intercept, page, post, putSetting, withClock } from "./lib-audit-v22934.mjs";
import { buildSettlementModel, settlementConditionPairs, settlementDuplicateCompletionV229148, settlementPreviewDigest } from "../src/modules/features/settlement-ops-pages.js";
import { settlementRefundDigest } from "../src/modules/features/settlement-refund-links.js";
import {
  getNluOpsSnapshot, getSkillOpsSnapshot, kakaoNluMarkV229148, markKakaoNluOutcomeV229148, nluOutcomeFromKakaoResponse, rememberNluRuntimeEvent, rememberOpsEvent,
  rememberDuplicateEvent, rememberSkillEvent,
} from "../src/modules/runtime/ops-telemetry.js";
import { kakaoGroupCompatibleResponse, kakaoSafeText, kakaoText } from "../src/modules/kakao/response-builders.js";
import {
  kakaoEditDeleteFailedReplyV229148, kakaoEditDeletedTextV4, kakaoEditMenuTextV4, kakaoEditRecordLineV4, kakaoRowLabel,
} from "../src/modules/kakao/edit-session-v4.js";
// 저장한 답의 기록 줄 함수 둘(V148:C-82)과 복구하지 못한 답의 결과 함수(V148:C-77)는 모듈 이름으로 읽는다 — 다른 모듈이 쓰지 않으면 빌드가 내보내지 않아, 이름을 바로
// 가져오면 그 검사(표·실제 길) 대신 가져오기가 먼저 떨어진다.
import * as editSessionV4 from "../src/modules/kakao/edit-session-v4.js";
// 카카오 로그인 콜백의 계정 잇기·자동 로그인 갈래를 지나려고 서명한 상태를 만든다(V148:C-96 — 앱과 같은 서명 함수).
import * as identityReauth from "../src/modules/auth/identity-reauth.js";
import { sha256Hex } from "../src/modules/auth/crypto-admin-session.js";

const t = counter("V22.9.148 첫 기록(관제의 못 알아들음·카드 답 분류, 못 알아들은 뒤 단추, 1:1 도움말 예시, 웹 정산 소수 몫 G-2, DB 권한 정리 기록) 검사 통과");
const json = (value) => JSON.stringify(value);

// ── 2. 관제 분류 함수(단위) ──
const simple = (text, quick = []) => json({ version: "2.0", template: { outputs: [{ simpleText: { text } }], ...(quick.length ? { quickReplies: quick.map((label) => ({ label, action: "message", messageText: label })) } : {}) } });
const card = (description, buttons = []) => ({ textCard: { description, buttons } });
const message = (label) => ({ label, action: "message", messageText: label });
const link = (label) => ({ label, action: "webLink", webLinkUrl: `${BASE}/kakao-guide` });
const cards = (...outputs) => json({ version: "2.0", template: { outputs } });
const outcome = (raw, mark = null) => { const o = nluOutcomeFromKakaoResponse(raw, mark); return `${o.result}/${o.reason}`; };
// 답을 만든 곳이 적는 표시(markKakaoNluOutcomeV229148)를 요청 env 하나에 적고 읽는다.
const markOf = (kind, text) => { const env = { __AB_KAKAO_REQUEST: {} }; markKakaoNluOutcomeV229148(env, kind, text); return kakaoNluMarkV229148(env); };
// 저장 실패(kakaoSaveFailedText)는 단추가 없어 단톡방에서도 말풍선 하나다 — 예전에도 error 였다.
t.eq(outcome(simple("저장하지 못했어요 😢\n\n가계부 저장소가 요청을 거절해 이번 내용은 기록되지 않았어요.")), "error/save_failed", "2 저장 실패는 예전처럼 error");
// 단톡방 카드가 된 고치기 실패(edit-flow-v4.js — 단추가 붙는다)는 예전에 카드를 읽지 않아 ok 였다.
t.eq(outcome(cards(card("01번 기록을 바꾸지 못했어요. 기록은 그대로예요.\n잠시 후 다시 보내 주세요.", [message("오늘기록")]))), "error/safe_error_response", "2 단톡방 카드의 고치기 실패 = error(예전 ok)");
t.eq(outcome(cards({ simpleText: { text: "이 방 가계부 ‘우리 집’에 참여했어요." } }, card("지금은 저장 확인이 지연되고 있어요. 중복될 수 있으니 기다려 주세요."))), "error/save_uncertain", "2 둘째 말풍선의 저장 지연도 읽는다");
t.eq(outcome(cards(card("어떤 기록인가요? 골라 주세요.", [message("지출"), message("수입")]))), "clarify/guided_clarification", "2 카드의 메시지 단추는 바로답처럼 고를 것으로 센다");
t.eq(outcome(cards(card("어떤 기록인가요? 골라 주세요.", [link("입력 예시 보기")]))), "ok/handled", "2 링크 단추만 있으면 고를 것이 아니다");
t.eq(outcome(simple("어떤 기록인가요? 선택해 주세요.", ["지출", "수입"])), "clarify/guided_clarification", "2 1:1 바로답 되묻기는 예전처럼 clarify");
t.eq(outcome(simple("01번 - 커피 / 4,500원 💸 지출 저장했어요.")), "ok/handled", "2 저장 답은 예전처럼 ok");
t.eq(outcome(simple("무슨 뜻인지 이해하지 못했어요. 아래처럼 보내 주세요.\n예) 점심 12000원 국민카드")), "fallback/generic_fallback", "2 표시가 없어도 지금의 못 알아들음 문장은 fallback(예전 ok)");
const noMatchMark = { intent: "NO_MATCH", result: "fallback", reason: "no_match", signature: "무슨 뜻인지 이해하지 못했어요. 아래처럼 보내 주세요." };
t.eq(outcome(cards(card("무슨 뜻인지 이해하지 못했어요. 아래처럼 보내 주세요.\n예) @말해가계부 점심 12000원", [link("입력 예시 보기"), message("기록방법")])), noMatchMark), "fallback/no_match", "2 표시의 첫 줄이 마지막 답에 있으면 표시를 쓴다");
t.eq(nluOutcomeFromKakaoResponse(simple("01번 - 커피 / 4,500원 💸 지출 저장했어요."), noMatchMark).marked, undefined, "2 마지막 답에 표시의 첫 줄이 없으면(다른 답으로 바뀜) 표시를 쓰지 않는다");
t.eq(outcome(simple("01번 - 커피 / 4,500원 💸 지출 저장했어요."), noMatchMark), "ok/handled", "2 그때는 예전처럼 글로 읽는다");
// 독립 검토(V22.9.148): 답에 되풀이된 사용자의 글이 오류·되묻기 문구로 읽혔다 — 기록 줄의 메모와 따옴표 안의 원래 문장은 문구 판정에서 뺀다.
// 6차 검토(V148:C-63·C-64): 기록 줄(‘01번 - 메모 / 금액 / …’)은 글의 꼴로 가리지 않는다 — 기록 줄이 든 답은 만든 곳이 결과를 적는다(저장 답 saved·오늘기록 handled).
{
  const savedCard = "01번 - 서버 오류 수리비 / 30,000원 / 현금 / 기타 · 💸 지출 저장했어요. (2026-11-30)\n가계부: 우리 집\n지출자: 나";
  t.eq(outcome(cards(card(savedCard, [message("지난주 요약")])), markOf("saved", savedCard)), "ok/handled", "2 기록 줄의 메모 ‘서버 오류 …’ 는 오류가 아니다(저장 답의 표시 — 단톡방 카드)");
  const dailyList = "🧾 2026-11-30 기록\n01번 - 잠시 후 다시 갈 커피 / 4,500원 / 현금 / 카페\n02번 - 어떤 커피 / 수입 3,000원 / 계좌 / 수입";
  t.eq(outcome(simple(dailyList, ["수정"]), markOf("handled", dailyList)), "ok/handled", "2 목록의 메모 ‘잠시 후 다시 …’·‘어떤 …’ 은 오류·되묻기가 아니다(오늘기록 답의 표시)");
}
t.eq(outcome(simple("🧾 최근 입력 내역\n• 2026-11-30 지출 30,000원 · 서버 오류 수리비\n\n오늘 번호로 수정하려면 '오늘기록'을 보내세요.")), "ok/handled", "2 최근 입력 목록의 메모도 뺀다");
t.eq(outcome(simple("🧾 2026-11-27 기록\n가계부: 서버 오류 대응팀\n\n01번 - 커피 / 4,500원 / 현금 / 카페\n지출자: 어떤 사람", ["수정"])), "ok/handled", "2 이름 줄(가계부·지출자 — 사용자가 정한 이름)도 뺀다");
t.eq(outcome(simple("🛍️ 지출 중복 저장 안 함 😊\n서로 다른 구매라면 ‘별도 구매 추가 잠시 후 다시 갈 커피 4500원’라고 원래 기록 문장을 보내 후보를 확인해 주세요.")), "ok/handled", "2 따옴표 안의 원래 문장도 뺀다");
t.eq(outcome(simple("01번 - 커피 / 4,500원 / 현금 / 카페\n이 기록을 바꾸지 못했어요. 잠시 후 다시 보내 주세요.")), "error/safe_error_response", "2 기록 줄 밖의 봇 문장은 그대로 오류로 읽는다");
t.eq(outcome(simple("두 건으로 읽었어요.\n1) 커피 / 4,500원 / 현금\n2) 택시 / 8,000원 / 카드\n이대로 저장할까요?", ["네", "아니요"])), "clarify/guided_clarification", "2 기록 줄을 보여 주고 묻는 답은 그대로 되묻기");

// ── 6. Codex 검토(단위) ──
// 6-a 이름 줄: 시작·도움말 카드의 ‘이 방 가계부: 이름’·1:1 시작의 ‘지금 가계부: 이름’·만들기 확인의 ‘가계부 이름: 이름’ 과 그 밖의 꼬리표(이름·메모·분류).
const NAME_LABELS = ["이 방 가계부", "지금 가계부", "가계부 이름", "연결 가계부", "📒 현재 선택 가계부", "현재 연결", "현재", "변경", "✅ 가계부", "📒 가계부", "분류", "기록", "복구하려던 기록", "마지막에 바뀐 기록", "마지막에 저장한 기록"];
for (const label of NAME_LABELS) t.eq(outcome(cards(card(`말해가계부 사용 설명서\n${label}: 서버 오류 대응팀\n내 권한: 소유자`, [message("기록하기")]))), "ok/handled", `6-a 꼬리표 줄 ‘${label}: 서버 오류 대응팀’ 은 뺀다(예전 error)`);
// 만들기 확인(guided-flows.js·skill-handler.js 의 글 그대로) — ‘만들까요’ 는 되묻기 낱말이 아니라 예전부터 ok 다. 이름 줄 때문에 error 가 되던 것만 고친다.
t.eq(outcome(simple("가계부 이름: 잠시 후 다시 모임\n용도: 모임\n\n이 이름으로 만들까요?", ["이 이름으로 만들기", "이름 다시 입력", "종류 다시 선택", "취소"])), "ok/handled", "6-a 만들기 확인의 ‘가계부 이름: 잠시 후 다시 모임’ 은 뺀다(예전 error)");
t.eq(outcome(simple("오늘 가계부: 서버 오류 대응팀")), "error/safe_error_response", "6-a 정해 둔 꼬리표가 아니면 빼지 않는다(줄 첫머리의 꼬리표만)");
t.eq(outcome(simple("가계부를 저장하지 못했어요. 잠시 후 다시 보내 주세요.")), "error/save_failed", "6-a 꼬리표 낱말로 시작해도 ‘: ’ 가 없는 봇 문장은 그대로 읽는다");
{
  // 답 글에 ‘꼬리표: ${식}’ 으로 적는 줄을 src/modules/kakao 에서 모아, 사용자가 정한 값이면 관제가 그 줄을 빼는지 본다(새 꼬리표가 생기면 여기서 떨어진다).
  // V22.9.148(Codex 2차 검토): 글자 정규식([^}]{0,120})은 긴 보간식·겹친 중괄호(skill-handler.js 의 ‘현재 연결: ${…}’)를 놓쳤다. 이제 Acorn 으로
  // 템플릿 글의 고정 조각(quasi)을 읽는다 — 줄 첫머리(템플릿 시작 또는 \n 뒤)의 ‘꼬리표: ’ 바로 뒤 보간식을 모은다. 문자열 더하기(‘"꼬리표: " + 이름’)도 본다.
  // V22.9.148(Codex 3차 검토): 후보를 변수 철자(name·memo …)로 고르면 따로 만든 값(guided-flows.js 의 ‘예: ${suggestion}’ — suggestion =
  // suggestedHouseholdName(종류, 카카오 별명))을 놓쳤다. 이제 변수 이름과 상관없이 모든 꼬리표를 모으고, 각 꼬리표는 (가) 관제가 빼는 꼬리표이거나
  // (나) 아래 표에서 사람이 ‘사용자 글이 아님’ 을 확인한 식과 같아야 한다 — 새 꼬리표나 식이 바뀐 꼬리표는 여기서 떨어진다(표에 넣기 전에 그 값을 본다).
  // V22.9.148(Codex 4차 검토 — V148:C-44): 표는 식 전체로 대조한다(글자 그대로 같은 식). 앞 표의 정규식 몇은 식의 앞만 보아(/^numberWithCommas\(/)
  // ‘numberWithCommas(amount) + memo’ 같은 식도 받았다. 표에만 남은 식(코드에서 없어진 식)도 떨어뜨린다.
  const NOT_USER_VALUES = new Map([
    ["구성원 권한", ["memberPolicyLabel(policy)"]], // 정해 둔 권한 문구
    // V22.9.179(답 줄이기): 중복 답의 ‘날짜: YYYY-MM-DD’ 줄과 저장 답·목록의 ‘수정: "…"’·‘삭제: "…"’ 줄이 없어졌다(안내는 ‘👉 수정 01번 · 삭제 01번’ — 이름표 줄이 아니다).
    ["내 권한", ["userHouseholdRoleLabel(role)", 'userHouseholdRoleLabel(current.role || "member")', "userHouseholdRoleLabel(joined.role)", "userHouseholdRoleLabel(myRole)", 'departed ? "나간 이력이 있어 소유자·관리자가 승인해야 참여해요" : "이 방에서 봇을 부르거나 거래를 보내면 바로 참여해요"']], // 소유자·관리자·구성원·조회전용(서버가 정한 권한 값), 참여 안내 두 문장(정해 둔 글)
    ["되돌리려면", ['numbered ? `복구 ${twoDigitSeq(seq)}번` : "복구"', 'kakaoRefundLinkUndoNoteV4(refundLinks, "delete")', "session.entryNo", 'numbered ? kakaoShiftLineV229185(nextRow, seq) : ""']], // (맨 끝 식 = V22.9.185 의 이어받은 기록 줄 — 메모가 들어 있지만 삭제 답은 만든 곳이 결과를 적는다, 장면은 validate-v229185-talk-flows) 복구 01번 · 복구(·옛 수정 창의 번호 — edit-state-machine.js), 환불 연결 안내(정해 둔 글 — 줄을 바꿔 붙는다)
    // V22.9.148(Codex 6차 검토 — V148:C-70): 줄 첫머리 이름표와 첫 식 사이에 고정 글이 있어도 모으며 새로 모인 것 — 모두 번호·날짜 머리·정해 둔 낱말이다.
    ["다시 하려면", ["kakaoEditCommandHeadV229185(session)", 'session.rowType === "income" ? "수입자" : "지출자"']], // 수정 창의 날짜·번호(‘12월 20일 수정 01번’ — V22.9.185)와 정해 둔 낱말(edit-flow-v4.js 되풀이 막기 답)
    ["번호만 보내도 돼요", ["payerWord(session)"]], // ‘지출자’·‘수입자’(edit-state-machine.js payerWord)
    ["설정 금액", ["numberWithCommas(amount)", "numberWithCommas(directBudget.amount)", "totalNote", "cta", "cleanupNotice"]], // 숫자, 빈 줄 뒤에 붙는 정해 둔 안내(전체 예산 — household-budget-commands.js kakaoTotalBudgetNote, 웹 화면 바로가기 — maybeKakaoCta, 진행 상태 정리 — guided-flow-state.js completeKakaoFlowState)
    ["수입", ["numberWithCommas(income)", 'incomeFocus ? ` · ${incomes.length}건` : ""', 'wholeThisMonth && aheadIncome ? ` (오늘 뒤 날짜 ${numberWithCommas(aheadIncome)}원 포함)` : ""']], // 숫자·건수
    ["지출", ["numberWithCommas(expense)", "expenses.length", 'expenseNotes.length ? ` (${expenseNotes.join(" · ")})` : ""', "numberWithCommas(week.expense)", "week.count"]], // 숫자·건수(V22.9.163 지난주 요약 카드의 지난주 합계·건수 포함), 오늘 뒤 날짜 금액·환불 차감(domain/refund-links.js refundDeductionNote — 숫자와 정해 둔 글)
    ["입력 금액", ["numberWithCommas(amount)", "numberWithCommas(tooLarge.amount)"]], ["한 사람 몫", ["numberWithCommas(perHead)", 'remainder ? ` (나머지 ${numberWithCommas(remainder)}원은 마지막 참여자 몫)` : ""']], // 숫자
    ["바꾸기 전 금액", ["numberWithCommas(row.amount)"]], // 숫자(edit-flow-v4.js — 번호 없이 고친 답, V22.9.186)
    ["용도", ["kind"]], // 정해 둔 다섯 종류(household-budget-commands.js parseKakaoCreateKind·inferKakaoCreateKind)
    ["초대코드", ["household.invite_code", "code"]], // 만든 초대코드
    ["한 줄로도 돼요", ["person", "other"]], // ‘지출자’·‘수입자’, ‘지출’·‘수입’(edit-session-v4.js kakaoEditMenuTextV4)
  ]);
  // V22.9.173: 구성원 이름이 드는 줄 — 그 답은 만든 곳이 결과를 적으므로(settle-commands-v229173.js 의 note → markKakaoNluOutcomeV229148) 글로 읽지 않는다. 그 파일에서
  // 결과를 적지 않고 나가는 답이 늘지 않았는지 아래에서 세고, 이름이 ‘서버 오류 대응팀’ 이어도 결과가 같은지는 validate-v229173-settled-bulk.mjs 가 실제 답으로 본다.
  const MARKED_FILE = "settle-commands-v229173.js";
  const MARKED_BY_MAKER = new Map([
    ["정산", ["kakaoBulkTransfersV229173(plan.model)"]],
    ["지금 정산", ["kakaoBulkTransfersV229173(plan.now)"]],
    ["바꾼 뒤", ["kakaoBulkTransfersV229173(plan.after)"]],
    ["이 가계부의 이름", ["guide.names"]],
    ["이렇게 보내 주세요", ["guide.example"]],
  ]);
  const dir = new URL("../src/modules/kakao/", import.meta.url);
  const found = new Map();
  // V22.9.148(Codex 6차 검토 — V148:C-70): 이름표는 줄 첫머리(글의 시작 또는 \n 뒤)에서 찾고, 그 줄 끝(다음 \n)까지의 보간식을 모두 모은다 — 이름표와 첫 식
  // 사이에 고정 글이 있어도(‘"설정 금액: 약 " + numberWithCommas(amount) + "원 " + memo’). 5차 수집은 이름표가 글 조각의 끝에 붙어 바로 뒤에 식이 올 때만 보았다.
  const LABEL_AT_LINE = /^((?:📒 |✅ )?[가-힣][가-힣 ]{0,12}): /u;
  // V22.9.148(Codex 5차 검토 — V148:C-57): 이름표 줄의 글은 템플릿·문자열 덧셈을 한 줄로 펴서(덧셈 안의 템플릿도) 이름표 뒤부터 그 줄 끝(다음 \n)까지의
  // 보간식을 모두 모은다 — 앞 수집은 이름표 바로 뒤의 식 하나만 보아 ‘"설정 금액: " + numberWithCommas(amount) + memo’ 의 memo 를 놓쳤다. 배열을 글자
  // 하나로 잇는 join(‘[… , `설정 금액: ${…}원`].join("\n") + totalNote’ — guided-flows.js 의 예산 설정 답)도 원소 사이에 그 글자를 넣어 편다.
  const collectLabelValues = (source, name, into) => {
    const seen = new Set();
    const take = (key, expression) => {
      if (seen.has(`${key}@${expression.start}`)) return;
      seen.add(`${key}@${expression.start}`);
      if (!into.has(key)) into.set(key, []);
      into.get(key).push({ where: `${name}:${source.slice(0, expression.start).split("\n").length}`, expression: source.slice(expression.start, expression.end).replace(/\s+/g, " ") });
    };
    const joinOf = (node) => {
      if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression" || node.callee.computed || node.callee.property.name !== "join") return null;
      const separator = node.arguments[0];
      if (separator?.type !== "Literal" || typeof separator.value !== "string") return null;
      let array = node.callee.object;
      while (array.type === "CallExpression" && array.callee.type === "MemberExpression" && !array.callee.computed && array.callee.property.name === "filter") array = array.callee.object;
      return array.type === "ArrayExpression" ? { elements: array.elements, separator: separator.value } : null;
    };
    const parts = (node) => {
      if (node.type === "BinaryExpression" && node.operator === "+") return [...parts(node.left), ...parts(node.right)];
      const joined = joinOf(node);
      if (joined) return joined.elements.flatMap((element, index) => [...(index ? [{ text: joined.separator }] : []), ...(element.type === "SpreadElement" ? [{ expression: element }] : parts(element))]);
      if (node.type === "Literal" && typeof node.value === "string") return [{ text: node.value }];
      if (node.type === "TemplateLiteral") return node.quasis.flatMap((quasi, index) => [{ text: quasi.value.cooked ?? "" }, ...(index < node.expressions.length ? [{ expression: node.expressions[index] }] : [])]);
      return [{ expression: node }];
    };
    // V22.9.148(Codex 7차 검토 — V148:C-86): 줄 첫머리의 보간식이 빈 글일 수 있으면(조건식의 한 갈래가 빈 글·&&·빈 글로 끝나는 ||·??) 그 뒤도 줄 첫머리로
    // 본다(두 갈래의 이름표를 함께 모은다 — 6차 수집은 ‘${show ? "약 " : ""}설정 금액: ${memo}’ 의 memo 를 놓쳤다). 빈 글이 될 수 없는 식 뒤는 줄 가운데다.
    const canBeEmpty = (node) => {
      if (!node) return true;
      if (node.type === "Literal") return node.value === "";
      if (node.type === "TemplateLiteral") return node.quasis.every((quasi) => !(quasi.value.cooked ?? "")) && node.expressions.every(canBeEmpty);
      if (node.type === "ConditionalExpression") return canBeEmpty(node.consequent) || canBeEmpty(node.alternate);
      // V148:C-99: ‘??’ 는 왼쪽이 null·undefined 일 때만 오른쪽이다 — 왼쪽의 빈 글은 그대로 남는다(‘||’ 는 빈 글이면 오른쪽).
      // V148:C-109(Codex 9차 검토): 글자·템플릿 왼쪽은 null 이 될 수 없어 그 값만 본다(오른쪽은 나오지 않는다 — 8차 규칙은 ‘"약 " ?? ""’ 도 빈 글일 수 있다고 보았다).
      // 템플릿 왼쪽은 글자 조각이 모두 비면 빈 글일 수 있다(보간식은 무엇이든 빈 글일 수 있다 — 8차 규칙은 ‘`${prefix}` ?? "약 "’ 을 빈 글이 될 수 없다고 보아 뒤의
      // 이름표를 놓쳤다). 글자 null 왼쪽은 오른쪽으로, 그 밖의 왼쪽은 null·빈 글 모두 될 수 있다.
      if (node.type === "LogicalExpression" && node.operator === "??") {
        if (node.left.type === "Literal") return node.left.value === null ? canBeEmpty(node.right) : node.left.value === "";
        if (node.left.type === "TemplateLiteral") return node.left.quasis.every((quasi) => !(quasi.value.cooked ?? ""));
        return true;
      }
      if (node.type === "LogicalExpression") return node.operator === "&&" || canBeEmpty(node.right);
      // V148:C-133(Codex 10차 검토): 값을 모르는 식(이름·부름·속성 등)은 빈 글일 수 있다 — 9차 규칙은 그런 식을 ‘빈 글이 될 수 없다’ 로 보아, ‘??’ 왼쪽 null 의 오른쪽 이름
      // (‘${null ?? prefix}설정 금액: ’)·줄 첫머리의 이름 하나(‘${prefix}설정 기간: ’) 뒤의 이름표를 놓쳤다(‘??’ 의 다른 왼쪽은 이미 빈 글일 수 있다고 보았다 — 같은 규칙으로 맞춘다).
      // 덜 모으는 쪽으로 틀리지 않게 모르면 빈 글일 수 있다고 본다(이 규칙으로 카카오 모듈에서 새로 모이는 쌍은 없었다 — 앞 규칙과 같은 106쌍).
      return true;
    };
    const visit = (node, parent) => {
      if (!node || typeof node.type !== "string") return;
      const chain = node.type === "BinaryExpression" && node.operator === "+";
      if (node.type === "TemplateLiteral" || joinOf(node) || (chain && !(parent?.type === "BinaryExpression" && parent.operator === "+"))) {
        const list = parts(node).reduce((out, part) => (part.text !== undefined && out.at(-1)?.text !== undefined ? [...out.slice(0, -1), { text: out.at(-1).text + part.text }] : [...out, part]), []);
        let label = null, atLineStart = true;
        for (const part of list) {
          if (part.text === undefined) { if (label) take(label, part.expression); if (!canBeEmpty(part.expression)) atLineStart = false; continue; }
          part.text.split("\n").forEach((piece, at) => {
            if (at > 0) { label = null; atLineStart = true; }
            if (atLineStart && piece) { const found = LABEL_AT_LINE.exec(piece); if (found) label = found[1].trim(); }
            if (piece) atLineStart = false;
          });
        }
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach((child) => visit(child, node));
        else if (value && typeof value === "object" && typeof value.type === "string") visit(value, node);
      }
    };
    visit(parseAcorn(source, { ecmaVersion: "latest", sourceType: "module" }), null);
  };
  for (const name of readdirSync(dir).filter((file) => file.endsWith(".js"))) collectLabelValues(readFileSync(new URL(name, dir), "utf8"), name, found);
  // 음성 대조: 덧셈의 마지막 피연산자·덧셈 안의 템플릿·같은 줄의 둘째 보간식도 이름표 줄의 값으로 모은다(줄이 바뀐 뒤의 식은 모으지 않는다).
  {
    const sample = new Map();
    collectLabelValues('const a = "설정 금액: " + numberWithCommas(amount) + memo;\nconst b = `입력 금액: ${numberWithCommas(amount)}원 ${memo}\\n${note}`;\nconst c = "한 사람 몫: " + `${numberWithCommas(perHead)}원` + payer;\nconst d = [`예산: ${numberWithCommas(x)}원`, note].join(" ") + tail;\nconst e = ["", `잔액: ${numberWithCommas(y)}원`].join("\\n") + extra;\nconst f = [`남은 돈: ${numberWithCommas(z)}원`, memo].join("\\n");', "sample.js", sample);
    t.eq([...sample].map(([label, uses]) => `${label}=${uses.map((use) => use.expression).join("|")}`).join(" · "),
      "설정 금액=numberWithCommas(amount)|memo · 입력 금액=numberWithCommas(amount)|memo · 한 사람 몫=numberWithCommas(perHead)|payer · 예산=numberWithCommas(x)|note|tail · 잔액=numberWithCommas(y)|extra · 남은 돈=numberWithCommas(z)",
      "6-j C-57 이름표 수집은 덧셈의 마지막 피연산자·덧셈 안의 템플릿·같은 줄의 둘째 보간식·join 으로 이은 같은 줄까지 모은다(앞 수집은 이름표 바로 뒤의 식 하나만)");
  }
  // C-70 음성 대조: 이름표와 첫 식 사이의 고정 글을 건너뛰어 모으고, 줄 가운데(식 뒤)의 ‘지출: ’ 은 이름표가 아니다.
  {
    const sample = new Map();
    collectLabelValues('const f = "설정 금액: 약 " + numberWithCommas(amount) + "원 " + memo;\nconst g = `가계부: 우리 ${name} 모임\\n다음 줄 ${other}`;\nconst h = `${a} 지출: ${b}`;', "line-start.js", sample);
    t.eq([...sample].map(([label, uses]) => `${label}=${uses.map((use) => use.expression).join("|")}`).join(" · "), "설정 금액=numberWithCommas(amount)|memo · 가계부=name",
      "6-k C-70 이름표와 첫 식 사이에 고정 글(‘설정 금액: 약 ’)이 있어도 그 줄의 식을 모두 모은다(5차 수집은 memo 를 놓쳤다) — 줄 가운데의 ‘지출: ’ 은 이름표가 아니다");
  }
  // C-86 음성 대조: 줄 첫머리의 보간식이 빈 글일 수 있으면 그 뒤의 이름표도 모은다(조건식·&&·||·??). 빈 글이 될 수 없는 식 뒤(‘${a} 지출: ’)는 그대로 이름표가 아니다.
  {
    const sample = new Map();
    // V148:C-99(Codex 8차 검토): ‘??’ 는 왼쪽이 null·undefined 일 때만 오른쪽이다 — 왼쪽의 빈 글은 그대로 남아(‘||’ 와 다르다) ‘${prefix ?? "약 "}설정 잔액: ’ 은 prefix 가
    // 빈 글이면 줄이 이름표로 시작한다(7차 수집은 오른쪽만 보아 놓쳤다). ‘${prefix || "약 "}’ 는 빈 글이 될 수 없다.
    collectLabelValues('const k = `안내\\n${show ? "약 " : ""}설정 금액: 약 ${memo}`;\nconst m = `안내\\n${note && "· "}입력 금액: ${amount}원 ${tail}`;\nconst n = `${prefix || ""}한 사람 몫: ${perHead}`;\nconst h = `${a} 지출: ${b}`;\nconst q = `${a ? "x" : "y"} 잔액: ${c}`;\nconst r = `${prefix ?? "약 "}설정 잔액: ${memo2}`;\nconst s = `${prefix || "약 "}남은 금액: ${rest}`;\nconst u = `${`${prefix}` ?? "약 "}예상 금액: ${memo3}`;\nconst v = `${"약 " ?? ""}남는 금액: ${memo4}`;\nconst w = `${null ?? prefix}설정 금액: ${memo5}`;\nconst x = `${prefix}설정 기간: ${memo6}`;', "empty-start.js", sample);
    t.eq([...sample].map(([label, uses]) => `${label}=${uses.map((use) => use.expression).join("|")}`).join(" · "), "설정 금액=memo|memo5 · 입력 금액=amount|tail · 한 사람 몫=perHead · 설정 잔액=memo2 · 예상 금액=memo3 · 설정 기간=memo6",
      "6-l C-86·C-99·C-133 줄 첫머리의 보간식이 빈 글일 수 있으면(조건식의 빈 갈래·&&·|| \"\"·왼쪽이 빈 글일 수 있는 ??·값을 모르는 식) 그 뒤의 이름표 줄 값도 모은다(6차 수집은 memo 를, 7차 수집은 ?? 뒤의 memo2 를, 8차 수집은 템플릿 왼쪽 ?? 뒤의 memo3 를, 9차 수집은 ‘null ?? 이름’ 뒤의 memo5·이름 하나 뒤의 memo6 을 놓쳤다) — 빈 글이 될 수 없는 식 뒤의 ‘지출: ’·‘잔액: ’·‘남은 금액: ’·글자 왼쪽 ?? 뒤의 ‘남는 금액: ’ 은 이름표가 아니다");
  }
  const removed = (label) => outcome(simple(`${label}: 서버 오류 대응팀`)) === "ok/handled";
  const unreviewed = [...found].flatMap(([label, uses]) => (removed(label) ? [] : uses.filter((use) => !NOT_USER_VALUES.get(label)?.includes(use.expression) && !(use.where.startsWith(`${MARKED_FILE}:`) && MARKED_BY_MAKER.get(label)?.includes(use.expression))).map((use) => `${label}@${use.where} ${use.expression.slice(0, 60)}`)));
  const stale = [...NOT_USER_VALUES.keys()].filter((label) => !found.has(label) || removed(label));
  const staleExpressions = [...NOT_USER_VALUES, ...MARKED_BY_MAKER].flatMap(([label, list]) => list.filter((expression) => !(found.get(label) || []).some((use) => use.expression === expression)).map((expression) => `${label}=${expression}`));
  // 결과를 적지 않고 나가는 답은 넷뿐이다: 늦은 답 둘(정해 둔 글 — request-guards.js 가 늦음으로 센다), ‘정산’ 답(송금·사람 줄은 관제가 빼는 이름 줄 꼴이고 표시를 못 읽은 답만 적는다), note 자신.
  const markedSource = readFileSync(new URL(MARKED_FILE, dir), "utf8");
  t.eq((markedSource.match(/\bkakaoText\(/g) || []).length, 4, "6-a 정산 완료·지출자 바꾸기의 답은 모두 결과를 적는 note 로 나간다");
  const uses = [...found.values()].reduce((sum, list) => sum + list.length, 0);
  t.ok(found.size >= 30 && found.has("현재 연결") && found.has("예") && removed("예") && !unreviewed.length && !stale.length && !staleExpressions.length,
    `6-a 답 글의 꼬리표 ${found.size}개(${uses}곳) = 관제가 빼는 ${[...found.keys()].filter(removed).length}개 + 사용자 글이 아님을 확인한 ${NOT_USER_VALUES.size}개 + 만든 곳이 결과를 적는 ${MARKED_BY_MAKER.size}개 (‘현재 연결’ = ${found.get("현재 연결")?.[0].where || "못 찾음"} · ‘예’ ${found.get("예")?.length || 0}곳) (확인하지 않은 것: ${unreviewed.join(", ") || "없음"} · 표에만 남은 것: ${[...stale, ...staleExpressions].join(", ") || "없음"})`);
}
// 6-a′ 이름·분류가 목록 줄로 되풀이되는 답(Codex 2차 검토 — 가계부 고르기의 ‘1. 서버 오류 대응팀 · 소유자’ 가 오류로 셌다). 답을 만드는 코드의 글 그대로.
t.eq(outcome(simple("카카오 챗봇 계정에서 사용할 가계부를 선택해 주세요.\n\n1. 서버 오류 대응팀 · 소유자\n2. 우리집 생활비 · 구성원 · 만든 날 2026-11-02\n\n번호 또는 가계부 이름을 입력해 주세요.", ["1. 서버 오류 대응팀", "2. 우리집 생활비", "취소"])), "clarify/guided_clarification", "6-a′ 가계부 고르기 목록의 이름은 뺀다(예전 error)");
t.eq(outcome(simple("📒 내 가계부 목록\n\n1. 서버 오류 대응팀 · 소유자 · 초대코드 ABCD1234\n2. 잠시 후 다시 모임 · 관리자 · 초대코드 -")), "ok/handled", "6-a′ 내 가계부 목록(초대코드 줄)의 이름도 뺀다(예전 error)");
t.eq(outcome(simple("📊 2026-11 요약\n수입: 0원\n지출: 30,000원\n잔액: -30,000원\n\n상위 지출:\n1. 서버 오류 수리: 30,000원")), "ok/handled", "6-a′ 이번 달 요약 상위 지출의 분류 이름은 뺀다(예전 error)");
t.eq(outcome(simple("💰 2026-11 예산 현황\n\n• 서버 오류 수리: 30,000원 사용 / 70,000원 남음 · 30%")), "ok/handled", "6-a′ 예산 현황 분류 줄의 이름은 뺀다(예전 error)");
t.eq(outcome(simple("지출자를 누구로 바꿀까요? 번호로 골라주세요.\n1. 서버팀  2. 오류왕", ["1", "2", "취소"])), "ok/handled", "6-a′ 기록 고치기의 고를 값 줄(‘1. 서버팀  2. 오류왕’ 이 ‘서버.*오류’ 에 걸리던 것)은 뺀다 — 이 묻는 글은 되묻기 낱말 목록 밖이라 예전처럼 ok(예전 error)");
t.eq(outcome(simple("1. 가계부를 저장하지 못했어요. 잠시 후 다시 보내 주세요.")), "error/save_failed", "6-a′ 목록 줄 꼴이 아닌 번호 줄의 봇 문장은 그대로 읽는다");
// 6-a′ 목록을 알리는 줄 다음의 번호 줄(2차 고침 뒤 확인하다 더 찾음 — 고를 값이 하나인 줄, 참여 취소의 승인 대기 목록). 이름만 바꾼 같은 답과 결과가 같아야 한다.
t.eq(outcome(simple("지출자를 누구로 바꿀까요? 번호로 골라주세요.\n1. 오류왕", ["1", "취소"])), "ok/handled", "6-a′ 고를 값이 하나인 줄(‘1. 오류왕’)도 뺀다(예전 error)");
for (const [label, named, plain] of [
  ["구성원을 못 찾은 고치기 답", "⚠️ '오류왕'을 구성원 목록에서 찾지 못했어요.\n번호로 골라주세요.\n1. 서버팀  2. 오류왕", "⚠️ '민지'를 구성원 목록에서 찾지 못했어요.\n번호로 골라주세요.\n1. 철수  2. 민지"],
  ["분류 고르기", "✏️ 3번 기록\n지출 분류를 번호로 골라 주세요.\n1. 서버 오류 수리  2. 식비  3. 잠시 후 다시", "✏️ 3번 기록\n지출 분류를 번호로 골라 주세요.\n1. 수리  2. 식비  3. 카페"],
  ["목록의 번호로 다시 고르기", "목록의 번호로 골라주세요.\n1. 서버 오류  2. 어떤 모임", "목록의 번호로 골라주세요.\n1. 우리집  2. 모임"],
  ["참여 취소의 승인 대기 목록", "승인 대기 중인 가계부가 2개예요.\n1. 서버 오류 대응팀\n2. 잠시 후 다시 모임\n\n취소할 가계부는 웹 가계부 관리에서 골라 주세요.", "승인 대기 중인 가계부가 2개예요.\n1. 우리집\n2. 주말 모임\n\n취소할 가계부는 웹 가계부 관리에서 골라 주세요."],
]) t.eq(outcome(simple(named)), outcome(simple(plain)), `6-a′ ${label}: 목록의 이름이 오류·되묻기 문구와 겹쳐도 결과가 같다(${outcome(simple(plain))})`);
t.eq(outcome(simple("지출자를 누구로 바꿀까요? 번호로 골라주세요.\n1. 서버팀  2. 오류왕\n가계부를 저장하지 못했어요. 잠시 후 다시 보내 주세요.")), "error/save_failed", "6-a′ 번호 줄이 끊기면 그 뒤 봇 문장은 다시 읽는다");
t.eq(outcome(simple("승인 대기 중인 가계부가 2개예요.\n1. 우리집\n\n1. 가계부를 저장하지 못했어요.")), "error/save_failed", "6-a′ 빈 줄로 끊긴 뒤의 번호 줄은 목록이 아니다");
// 6-b 겹친 따옴표는 바깥 짝까지 뺀다. 짝 사이의 봇 문장·닫히지 않은 따옴표 뒤의 문장은 그대로 읽는다.
t.eq(outcome(simple("이 방 가계부 ‘모임 ‘개발’ 서버 오류 대응팀’에 참여했어요.")), "ok/handled", "6-b 겹친 따옴표 ‘모임 ‘개발’ 서버 오류 대응팀’ 은 바깥 짝까지 뺀다(예전 error)");
t.eq(outcome(simple("‘커피’ 기록은 처리하지 못했어요. ‘택시’는 그대로예요.")), "error/safe_error_response", "6-b 두 따옴표 말 사이의 봇 문장은 그대로 읽는다");
t.eq(outcome(simple("‘커피 기록은 처리하지 못했어요.")), "error/safe_error_response", "6-b 닫히지 않은 따옴표는 그 줄 뒤를 지우지 않는다");
t.eq(outcome(simple("‘커피\n이 기록은 처리하지 못했어요.")), "error/safe_error_response", "6-b 따옴표 짝은 줄을 넘지 않는다");
// 6-b′ 이름·메모 안의 짝 없는 따옴표(Codex 2차 검토): 답 글의 따옴표는 짝이 맞으니, 사용자 글의 여는 따옴표 하나·닫는 따옴표 하나가 답 글의 짝을 가져가도 그 이름까지만 뺀다.
t.eq(outcome(simple("이 방 가계부 ‘서버 오류 ‘개발’에 참여했어요.")), "ok/handled", "6-b′ 이름 ‘서버 오류 ‘개발’(여는 따옴표만)의 참여 안내 = ok(앞 고침 error, 그 앞 판 ok)");
t.eq(outcome(simple("이 방 가계부 ‘개발’ 서버 오류’에 참여했어요.")), "ok/handled", "6-b′ 이름 ‘개발’ 서버 오류’(닫는 따옴표만)의 참여 안내 = ok(예전부터 error)");
t.eq(outcome(simple("“서버 오류 “개발” 가계부를 선택했어요.")), "ok/handled", "6-b′ 큰따옴표도 같다");
t.eq(outcome(simple("‘커피 ‘라떼’ 기록은 처리하지 못했어요.")), "error/safe_error_response", "6-b′ 메모에 여는 따옴표만 있어도 그 뒤 봇의 실패 문장은 읽는다");
t.eq(outcome(simple("‘커피’ 라떼’ 기록은 처리하지 못했어요.")), "error/safe_error_response", "6-b′ 메모에 닫는 따옴표만 있어도 그 뒤 봇의 실패 문장은 읽는다");
t.eq(outcome(simple("‘커피’ 기록은 처리하지 못했어요. ‘택시’’ 는 그대로예요.")), "error/safe_error_response", "6-b′ 뒤 이름의 짝 없는 닫는 따옴표는 가장 가까운 앞 짝만 늘린다(사이의 봇 문장은 읽는다)");
t.eq(outcome(simple("‘a’ 가 ‘b 기록은 처리하지 못했어요.")), "error/safe_error_response", "6-b′ 뒤에 같은 종류 짝이 없는 여는 따옴표는 늘리지 않는다");
{
  // 닫히지 않은 여는 따옴표가 줄에 많아도 한 번만 훑는다(예전 정규식은 여는 따옴표마다 줄 끝까지 되짚어 4만 자에 수백 ms).
  // Codex 2차 검토 뒤: 짝 없는 따옴표를 늘리는 두 단계도 줄 길이에 비례한다.
  for (const [label, body] of [["닫히지 않은 따옴표 2만 개", "‘a".repeat(20000)], ["짝 없는 닫는 따옴표 1만 개", "‘a’’".repeat(10000)], ["짝 없는 여는 따옴표 1만 개", "‘‘a’".repeat(10000)], ["두 종류가 섞인 줄", "‘a“b’”’“".repeat(5000)]]) {
    const longLine = simple(body);
    outcome(longLine);
    let best = Infinity;
    for (let round = 0; round < 3; round += 1) { const started = performance.now(); outcome(longLine); best = Math.min(best, performance.now() - started); }
    t.ok(best < 150, `6-b ${label} 줄(${body.length.toLocaleString("en-US")}자)도 줄 길이에 비례해 훑는다 (${best.toFixed(1)} ms)`);
  }
}
// 6-c 표시는 그 첫 줄이 답의 한 줄 전체일 때만 쓴다(앞에 붙는 방 참여 안내 줄은 상관없다).
{
  const savedMark = { intent: "TRANSACTION", result: "ok", reason: "handled", signature: "01번 - 커피 / 4,500원 💸 지출 저장했어요." };
  t.eq(outcome(simple("저장하지 못했어요 😢\n메모 ‘01번 - 커피 / 4,500원 💸 지출 저장했어요.’ 는 기록되지 않았어요."), savedMark), "error/save_failed", "6-c 바뀐 답의 메모에 표시의 첫 줄이 인용되기만 하면 표시를 쓰지 않는다(예전 ok)");
  t.eq(nluOutcomeFromKakaoResponse(cards({ simpleText: { text: "이 방 가계부 ‘우리 집’에 참여했어요." } }, card("01번 - 커피 / 4,500원 💸 지출 저장했어요. \n가계부: 우리 집")), savedMark).marked, true, "6-c 참여 안내 줄 뒤의 한 줄 전체(앞뒤 공백만 다름)는 표시를 쓴다");
}
// 6-d 카드의 머리말·목록도 읽는다(지금 답은 쓰지 않지만 단톡방이 받는 카드).
t.eq(outcome(cards({ carousel: { type: "basicCard", header: { title: "저장 확인이 지연되고 있어요." }, items: [{ title: "기록 확인", description: "" }] } })), "error/save_uncertain", "6-d carousel 머리말(header)을 읽는다(예전 ok)");
t.eq(outcome(cards({ listCard: { header: { title: "최근 기록" }, items: [{ title: "이 기록을 처리하지 못했어요", description: "잠시 뒤 다시" }] } })), "error/safe_error_response", "6-d listCard 목록을 읽는다");
t.eq(outcome(cards({ itemCard: { head: { title: "저장하지 못했어요" }, itemList: [{ title: "금액", description: "1,000원" }] } })), "error/save_failed", "6-d itemCard 머리(head)를 읽는다");
t.eq(outcome(cards({ carousel: { type: "basicCard", items: [{ title: "어떤 기록인가요?", buttons: [message("지출"), message("수입")] }] } })), "clarify/guided_clarification", "6-d carousel 항목의 메시지 단추도 고를 것으로 센다");
{
  const env = { __AB_KAKAO_REQUEST: {} };
  const savedText = "01번 - 커피 / 4,500원 / 현금 / 카페 · 💸 지출 저장했어요. (2026-11-30)\n가계부: 우리 집";
  markKakaoNluOutcomeV229148(env, "saved", savedText);
  t.eq(json(kakaoNluMarkV229148(env)), json({ intent: "TRANSACTION", result: "ok", reason: "handled", kind: "saved", signature: "01번 - 커피 / 4,500원 / 현금 / 카페 · 💸 지출 저장했어요. (2026-11-30)", roomSignature: "01번 - 커피 / 4,500원 / 현금 / 카페 · 💸 지출 저장했어요. (2026-11-30)" }), "2 저장한 답의 표시 = TRANSACTION/ok");
  t.eq(nluOutcomeFromKakaoResponse(simple(`${savedText}\n잠시 후 다시 확인해 주세요.`), kakaoNluMarkV229148(env)).result, "ok", "2 저장한 답은 표시가 먼저다(글로 짐작하지 않는다)");
  markKakaoNluOutcomeV229148(env, "first_contact", "친구와 함께 말 한마디로 기록하는 말해가계부입니다.\n‘커피 4500원’처럼 첫 기록을 보내면 바로 시작돼요.");
  t.eq(`${kakaoNluMarkV229148(env).intent}/${kakaoNluMarkV229148(env).result}`, "FIRST_CONTACT/clarify", "2 첫 안내의 표시 = FIRST_CONTACT/clarify(아직 기록 전)");
}
{
  const env = { __AB_KAKAO_REQUEST: {} };
  markKakaoNluOutcomeV229148(env, "toString", "아무 글");
  markKakaoNluOutcomeV229148(env, "no_match", "");
  t.eq(kakaoNluMarkV229148(env), null, "2 정해 둔 갈래가 아니거나 첫 줄이 비면 표시하지 않는다");
  // V22.9.148(Codex 검토): 쓰기와 읽기에 같은 env 를 쓴다(예전에는 서로 다른 {} 라 표식 함수가 요청 표식을 새로 만들어도 몰랐다).
  const bare = {};
  markKakaoNluOutcomeV229148(bare, "no_match", "무슨 뜻인지");
  t.ok(kakaoNluMarkV229148(bare) === null && !Object.keys(bare).length, "2 요청 표식이 없는 env 에는 적지 않는다(카카오 요청에서만 — env 에 아무것도 생기지 않는다)");
  markKakaoNluOutcomeV229148(env, "no_amount", "내용과 금액을 한 문장으로 보내면 바로 기록돼요.\n예) 점심 12000원");
  t.eq(json(kakaoNluMarkV229148(env)), json({ intent: "NO_AMOUNT", result: "fallback", reason: "no_amount", kind: "no_amount", signature: "내용과 금액을 한 문장으로 보내면 바로 기록돼요.", roomSignature: "내용과 금액을 한 문장으로 보내면 바로 기록돼요." }), "2 표시 = 이름·결과·까닭·갈래와 답의 첫 줄(1:1 꼴·단톡방 꼴)뿐");
}

// 6-a‴ Codex 3차 검토(관제 분류). 상위 지출·예산 현황 줄은 만드는 꼴 그대로 뺀다(transactions-core.js formatSummary·budgets.js) — ‘원’ 뒤에 무엇이 와도
// 빼던 규칙은 분류 이름이 ‘1. 점심: 5000원’ 인 예산 물음(guided-flows.js ‘${category} 예산을 얼마로 설정할까요?’)까지 빼 되묻기를 ok 로 셌다.
{
  // V22.9.181: 금액 단추의 글은 ‘예산 금액 30만원’ 꼴이다(예전 ‘30만원’ — 단추 글이 어느 쪽이든 관제 분류는 같아야 한다).
  const amounts = ["예산 금액 30만원", "예산 금액 50만원", "예산 금액 100만원", "직접 입력", "취소"];
  const plain = outcome(simple("점심 예산을 얼마로 설정할까요?", amounts));
  t.eq(outcome(simple("점심 예산을 얼마로 설정할까요?", ["30만원", "50만원", "100만원", "직접 입력", "취소"])), plain, "6-a‴ 예산 금액 물음의 분류는 단추 글(예전 ‘30만원’·지금 ‘예산 금액 30만원’)에 따라 달라지지 않는다");
  const listed = [outcome(simple("1. 점심: 5000원 예산을 얼마로 설정할까요?", amounts)), outcome(simple("• 점심: 5000원 예산을 얼마로 설정할까요?", amounts))];
  t.ok(plain === "clarify/guided_clarification" && listed.every((got) => got === plain), `6-a‴ 분류 이름 ‘1. 점심: 5000원’·‘• 점심: 5000원’ 의 예산 물음 = 이름 ‘점심’ 과 같은 되묻기 (${listed.join(" · ")} — 앞 고침 ok)`);
  t.eq(outcome(simple("1. 점심: 5000원 기록을 저장하지 못했어요.")), "error/save_failed", "6-a‴ ‘…원’ 뒤에 봇 문장이 이어지는 줄은 목록 줄이 아니다");
  t.eq(outcome(simple("💰 2026-11 예산 현황\n\n• 서버 오류 수리: 130,000원 사용 / 30,000원 초과 · 130%")), "ok/handled", "6-a‴ 예산 현황의 초과 줄도 만드는 꼴 그대로 뺀다");
  t.eq(outcome(simple("💰 2026-11 예산 현황\n\n• 잠시 후 다시: 30,000원 사용 / 40,000원 남음 · 42.9%")), "ok/handled", "6-a‴ 예산 현황의 소수 사용률 줄도 뺀다");
}
// 단톡방 답은 공용 변환(response-builders.js kakaoGroupCompatibleResponse)이 ‘…번호로 골라주세요.’ 끝에 번호 예시(‘ 예: @말해가계부 1’)를 붙인 뒤 관제가
// 읽는다 — 알리는 줄은 그 예시를 떼고 본다. 앞 고침은 단톡방에서만 고를 값(구성원 이름 ‘서버팀’·‘오류왕’)을 봇 말로 남겨 오류로 셌다(1:1 은 ok).
{
  const roomPayload = { userRequest: { chat: { id: "room-v229148-r3", type: "botGroupKey", properties: { botGroupKey: "room-v229148-r3" } }, user: { id: "u-v229148-r3", properties: { botUserKey: "u-v229148-r3" } } } };
  const room = async (text) => {
    const raw = await (await kakaoGroupCompatibleResponse(kakaoText(text, [["1", "1"], ["2", "2"], ["취소", "취소"]]), roomPayload, BASE)).text();
    const outputs = JSON.parse(raw).template?.outputs || [];
    return { outcome: outcome(raw), first: outputs.map((o) => o.simpleText?.text || o.textCard?.description || "").join("\n").split("\n")[0] };
  };
  const direct = outcome(simple("지출자를 누구로 바꿀까요? 번호로 골라주세요.\n1. 민지  2. 철수", ["1", "2", "취소"]));
  for (const names of [["민지", "철수"], ["서버팀", "오류왕"]]) {
    const got = await room(`지출자를 누구로 바꿀까요? 번호로 골라주세요.\n1. ${names[0]}  2. ${names[1]}`);
    t.ok(got.first.endsWith(" 예: @말해가계부 1") && got.outcome === direct,
      `6-a‴ 단톡방 지출자 고르기(${names.join("·")}) = 번호 예시가 붙은 뒤에도 1:1 과 같은 ${got.outcome} (첫 줄 ${json(got.first)})`);
  }
}
// 6-b″ 짝이 어긋난 따옴표는 방향별로 늘린다 — 짝 없는 여는 따옴표는 그 뒤 같은 종류의 마지막 닫는 따옴표까지, 짝 없는 닫는(곧은 따옴표는 남는 하나)
// 따옴표는 그 앞 같은 종류의 가장 가까운 여는 따옴표부터. 앞 고침은 짝 없는 여는 따옴표를 뒤의 첫 조각까지만 이어 이름 가운데 ‘서버 오류’ 가 봇 말로 남았다.
for (const [label, named, plain] of [
  ["가계부 이름 ‘모임 ‘분점’ 서버 오류 ‘개발’", "이 방 가계부 ‘모임 ‘분점’ 서버 오류 ‘개발’에 참여했어요.", "이 방 가계부 ‘모임’에 참여했어요."],
  ["가계부 이름 “모임 “분점” 서버 오류 “개발”", "“모임 “분점” 서버 오류 “개발” 가계부를 선택했어요.", "“모임” 가계부를 선택했어요."],
  ["구성원 값 'O'Brien 서버 오류'", "⚠️ 'O'Brien 서버 오류'를 구성원 목록에서 찾지 못했어요.\n번호로 골라주세요.\n1. 민지  2. 철수", "⚠️ 'zzz'를 구성원 목록에서 찾지 못했어요.\n번호로 골라주세요.\n1. 민지  2. 철수"],
  ["구성원 값 \"O\"Brien 서버 오류\"", "⚠️ \"O\"Brien 서버 오류\"를 구성원 목록에서 찾지 못했어요.\n번호로 골라주세요.\n1. 민지  2. 철수", "⚠️ \"zzz\"를 구성원 목록에서 찾지 못했어요.\n번호로 골라주세요.\n1. 민지  2. 철수"],
]) t.ok(outcome(simple(plain)) === "ok/handled" && outcome(simple(named)) === outcome(simple(plain)), `6-b″ ${label}: 짝이 어긋난 따옴표가 든 값도 결과가 같다 (${outcome(simple(named))} — 앞 고침 error)`);
t.eq(outcome(simple("‘커피 ‘라떼’ 서버 ‘택시’ 기록은 처리하지 못했어요.")), "error/safe_error_response", "6-b″ 여는 따옴표가 남아도 마지막 닫는 따옴표 뒤의 봇 문장은 읽는다");
t.eq(outcome(simple("'O'Brien' 기록은 처리하지 못했어요.")), "error/safe_error_response", "6-b″ 곧은 따옴표가 홀수여도 마지막 따옴표 뒤의 봇 문장은 읽는다");
{
  // 판정 낱말(nluOutcomeFromKakaoResponse 의 정규식 그대로)이 든 답 글 템플릿 줄(src/modules/kakao·domain·nlu)마다, 보간식 하나에 짝 없는 따옴표가 든 값
  // 여섯 가지를 넣어도 판정이 같아야 한다 — 사용자 값의 따옴표 하나가 봇의 실패·되묻기 문장을 삼키는 답 글이 생기면 여기서 떨어진다.
  // 예시 줄(‘예: …’)은 관제가 통째로 뺀다(가계부 만들기의 이름 제안에 카카오 별명이 든다) — 그 줄의 고정 글에 판정 낱말이 없어야 하고(있으면 봇의
  // 안내를 놓친다), 보간식은 사람이 확인한 것만 온다(새 보간식이 생기면 그 값이 판정 낱말을 실을 수 있는지 보고 표에 넣는다).
  const judged = [];
  const collect = (node, inside) => {
    if (!node || typeof node.type !== "string") return;
    const here = inside || (node.type === "FunctionDeclaration" && node.id?.name === "nluOutcomeFromKakaoResponse");
    if (here && node.type === "Literal" && node.regex) judged.push(new RegExp(node.regex.pattern, node.regex.flags.replace("g", "")));
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach((child) => collect(child, here));
      else if (value && typeof value === "object" && typeof value.type === "string") collect(value, here);
    }
  };
  collect(parseAcorn(readFileSync(new URL("../src/modules/runtime/ops-telemetry.js", import.meta.url), "utf8"), { ecmaVersion: "latest", sourceType: "module" }), false);
  const STRAY = ["가‘나", "가’나", "가“나", "가”나", "가'나", "가\"나"];
  // V22.9.148(Codex 4차 검토 — V148:C-41·C-45, 고치며 넓힘): 짝 없는 따옴표뿐 아니라 줄의 꼴을 흉내 내는 값(예시 줄·꼬리표 줄·목록 줄·최근 기록 줄·기록
  // 줄)과 곧은 따옴표가 셋 넘는 값도 넣는다 — 3차 고침 뒤에도 ‘'점심 / 5,000원 / 카드'’ 를 되풀이한 못 알아들음 답(edit-state-machine.js)이 ok 로, 곧은
  // 따옴표 셋인 값(O'서버 오류'Brien's)이 든 되묻기가 오류로 셌다. 보간식이 사용자 글을 실을 수 없는 자리는 그 값만 넣는다: 숫자(numberWithCommas)는 넣지
  // 않고, 갈래를 고르는 조건식은 갈래를 그대로 넣는다(갈래가 템플릿이면 그 안 보간식에 같은 값들을 넣는다). 답을 만든 곳이 결과를 적는 함수(MARKED — 관제가
  // 그 답을 글로 읽지 않는다)와, 부르는 곳이 모두 false 를 넘겨 쓰이지 않는 갈래가 있는 함수(UNUSED_BRANCH)의 줄은 건너뛰고 그 전제를 아래에서 확인한다.
  // (6차 검토 — V148:C-63: 따옴표와 기록 줄 꼴이 함께 든 가계부 이름 두 가지를 더한다 — 5차 고침은 그런 이름의 이름 확인 답을 ok 로 셌다.)
  const LOOKALIKE = ["예: 점심", "가계부: 점심", "지출자: 점심", "1. 점심: 5000원", "• 점심: 5000원", "1. 점심 · 소유자", "• 2026-11-27 지출 5,000원 · 점심", "점심 / 5,000원 / 카드", "01번 - 점심 / 5,000원 / 카드 / 식비", "가 01번 - 점심 / 5,000원 / 카드 / 식비", "가'나'다", "가'나'다'라", "‘가’나‘다", "“가”나“다", "모임’ 01번 - “점심 / 5원 / 카드” ‘팀", "모임’ 점심 / 5원 / 카드 ‘팀"];
  const VALUES = [...STRAY, ...LOOKALIKE];
  const MARKED = new Map([["kakaoBudgetAmountQuestionV229148", "flow_question"]]);
  const UNUSED_BRANCH = new Map([["kakaoStartText", 0]]); // 함수 이름 → 늘 false 여야 하는 인자의 자리(hasHousehold)
  // V22.9.148(Codex 4차 검토 — V148:C-44): 예시 줄의 보간식도 확인한 식 전체와 글자 그대로 같아야 한다(/^exampleFor\(/ 는 식의 앞만 보았다).
  // V22.9.159: 저장 직전 안전망의 예시 둘 — 한글 금액 갈림(koreanSplitExample: 보낸 줄의 금액만 숫자로 고친 사용자 글, 60자 넘으면 ‘N원’)과
  // 내 계좌 사이 이체(ownTransferExample: ‘관리비 N만원 이체’ 고정 꼴). 사용자 글은 봇의 말이 아니라 예시 줄로 빼도 봇 안내를 놓치지 않고,
  // 두 답 모두 record_guard 표시(되묻기 — kakaoRecordGuardReplyV229120)라 관제가 글을 읽지 않는다.
  // 이 판 또는 뒤 판: 띄어 쓴 건물 번호 되묻기의 예시(‘예: 101동 관리비 50000원’ — building.number = 받은 글의 1~4자리 수, building.word = ‘동’·‘호’ 둘 가운데
  // 하나, request-guards.js kakaoGuardNewV229165). 수와 정해진 낱말뿐이라 판정 낱말이 들 수 없고, 답은 record_guard 표시(되묻기)라 관제가 글을 읽지 않는다.
  // 그 뒤 판: 낱말 조각과 섞인 맨 금액 되묻기의 예시(‘예: 2080치약 4500’ — bareAmountExample: 받은 글의 맨 금액을 바로 뒤 낱말 조각에 붙여 쓴 사용자 글, 또는 이름 뒤에 온
  // 수를 이름에 붙이고 맨 금액을 뒤에 둔 사용자 글(‘맥주500 4500’) — 둘 다 40자 안, 한 건으로 읽히고 안전망·금액 상한에 걸리지 않을 때만이고 저장했다는 말이 든 글은 쓰지 않는다 —
  // 또는 고정 예문, request-guards.js kakaoGuardNewV229166. 답 글을 만드는 곳은 한 곳이고 예시 줄의 자리는 이 식 하나다). 사용자 글은 봇의 말이 아니라 예시 줄로 빼도 봇 안내를
  // 놓치지 않고, 답은 record_guard 표시(되묻기 — kakaoRecordGuardReplyV229120)라 관제가 글을 읽지 않는다.
  // 이 판 또는 뒤 판(V22.9.167): 점으로 쓴 날짜·앞 숫자 이름·결제수단 조각 되묻기의 예시(request-guards.js kakaoGuardNewV229167 — dotDateExample = 받은 글에서 점 꼴을
  // 빼고 ‘M월 D일’ 을 앞에 붙인 사용자 글(40자 안, 한 건으로 읽히고 안전망에 걸리지 않을 때만, 저장했다는 말이 든 글은 쓰지 않는다) + 고정 수량 예문, leadNameExample = 고정 예문
  // + 받은 글의 낱말 뒤에 금액을 숫자로 쓴 글(같은 조건), paidPieceExample = 받은 글의 낱말 조각 뒤에 결제수단 한 낱말을 붙인 글(같은 조건) 또는 고정 예문). 사용자 글은 봇의
  // 말이 아니라 예시 줄로 빼도 봇 안내를 놓치지 않고, 세 답 모두 record_guard 표시(kakaoRecordGuardReplyV229120)라 관제가 글을 읽지 않는다. 달력에 없는 점 꼴의 같은 글
  // (kakaoDotQuantityAskTextV229167 — 표시 없이 보낸다)은 예시 줄이 고정 수량 예문뿐이다(dotDateExample 의 사용자 글 갈래는 빈 글).
  // V22.9.179(답 줄이기 F2): 열린 수정이 없을 때의 ‘취소’ 답 예시 줄(‘예: ${m}오늘 기록 보기 → ${m}삭제 01번’ — skill-handler.js mentionV229179)의 보간식은
  // 단톡방이면 ‘@말해가계부 ’, 1:1 이면 빈 글인 정해 둔 값이다(사용자 글이 아니다 — 판정 낱말이 들 수 없다).
  // V22.9.181 R4: 끝까지 읽지 못한 날짜의 답(kakaoInvalidDateTextV229181)의 예문 날짜(past.* — 사흘 전 날짜의 숫자 셋)를 더했다.
  // V22.9.185 N8: 해가 없는 1~3월 날짜 되묻기의 예시(kakaoGuardNewV229185 — splitExample = 앞 금액을 못 읽은 글을 나눈 문장(60자 안) 또는 고정 예문, farNextExample·farPastExample = 받은 글의 날짜 앞에 ‘내년’·‘올해’ 를 붙인 사용자 글(60자 안, 한 줄) 또는 고정 예문).
  // 답은 record_guard 표시라 관제가 글을 읽지 않는다.
  // V22.9.187: 나온 값과 낸 돈을 함께 적은 글의 되묻기 예시(billExample — 낸 돈만 적은 문장(60자 안, 한 줄) 또는 고정 예문, incomeExample — 받은 돈만 적은 문장(40자 안, 다시 읽어 수입 한 건인 것만) 또는 고정 예문)를 더했다. 이 답도 record_guard 표시다.
  const EXAMPLE_VALUES = ["billExample", "incomeExample", "farNextExample", "farPastExample", "insteadExample", "splitExample", "past.year", "past.month", "past.day", "kakaoEditCommandHeadV229185(session)", 'fromType === "income" ? "지출" : "수입"', "payerWord(session)", "exampleFor(session.field, session)", 'exampleFor("type", session)', "suggestion", "koreanSplitExample", "ownTransferExample", "building.number", "building.word", "bareAmountExample", "dotDateExample", "leadNameExample", "paidPieceExample", "mentionV229179"];
  const choices = ["네", "아니요"];
  const QUOTE_MARKS = /['‘’“”"]/g;
  let judgedLines = 0, judgedAll = 0, fixedSlots = 0;
  const swallowed = [], examples = [], skipped = [], marks = [], unusedCalls = [], dropped = [], quoteSwallowed = [];
  const isNumberSlot = (node) => node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "numberWithCommas";
  // 대표값 짝은 64가지까지 만든다 — 그보다 많은 줄(또는 갈래 템플릿)이 생기면 뒤의 짝을 말없이 버리지 않도록 센다(overCap — 아래 단언은 0 이어야 한다).
  const CAP = 64;
  let overCap = 0;
  const product = (lists) => {
    if (lists.reduce((size, list) => size * Math.max(list.length, 1), 1) > CAP) overCap += 1;
    let out = [[]];
    for (const list of lists) out = out.flatMap((values) => list.map((rep) => [...values, rep])).slice(0, CAP);
    return out;
  };
  // V22.9.148(Codex 5차 검토 — V148:C-56): 보간 자리마다 실제와 같은 꼴의 값(reps — 조건식은 두 갈래 모두)과, 사용자 글이 들 수 있는 값을 같은 꼴의 중립 값과
  // 짝지어(pairs — 사용자 값 자리는 ‘민지’ ↔ 흉내 낸 값, 템플릿 갈래는 그 안 보간식을 ‘민지’ ↔ 흉내 낸 값으로 채운 글) 둔다. 줄은 reps 의 모든 짝(64가지까지)으로
  // 채우고, 자리마다 그 자리만 중립 값으로 둔 줄에 판정 낱말이 있으면 흉내 낸 값으로 바꿔도 판정이 같아야 한다 — 앞 검사는 조건식의 첫 갈래만 넣어(guided-flows.js
  // 의 ‘바꿀까요’ / ‘연결할까요’) 둘째 갈래에만 판정 낱말이 있는 줄을 보지 않았고, 사용자 자리를 시험할 때 다른 자리는 모두 ‘민지’ 였다. 숫자(numberWithCommas)·
  // 글자 그대로인 자리는 그 값만 넣는다.
  // V22.9.148(Codex 6차 검토 — V148:C-69): 갈래가 템플릿이면 그 안 보간식도 같은 규칙으로 채운다(안의 조건식은 두 갈래 모두, 숫자·글자 그대로인 자리는 그 값,
  // 사용자 글 자리는 ‘민지’ ↔ 흉내 낸 값 — 자리 하나씩, 그리고 사용자 글 자리 모두를 한꺼번에). 5차 검사는 갈래 템플릿의 보간식을 모두 ‘민지’ 하나로 채워
  // ‘${a ? `가계부 ${name} ${b ? "바꿀까요" : "연결할까요"}` : "없음"}’ 의 ‘연결할까요’ 를 대표값에 넣지 않았다.
  const slotOptions = (node) => {
    if (isNumberSlot(node)) return { reps: ["1,234"], pairs: [], user: false };
    if (node.type === "Literal") return { reps: [typeof node.value === "string" ? node.value : String(node.value ?? "")], pairs: [], user: false };
    if (node.type === "TemplateLiteral") {
      const quasis = node.quasis.map((q) => q.value.cooked ?? "");
      const filled = (values) => quasis.reduce((out, piece, i) => out + (i ? values[i - 1] : "") + piece, "");
      const inner = node.expressions.map(slotOptions);
      const reps = product(inner.map((option) => option.reps));
      // 짝은 형제 자리의 대표값 모두와 짓는다(6차 고침 중 더 찾은 빈틈): 첫 대표값만 쓰면 같은 갈래 템플릿 안의 ‘${name} … ${b ? "바꿀까요" : "연결할까요"}’ 에서
      // 이름 자리의 흉내 낸 값이 ‘연결할까요’ 와 함께 시험되지 않는다(바깥 줄은 이미 대표값 짝마다 시험한다).
      const pairs = new Map();
      const add = (neutral, value) => pairs.set(`${neutral}\u0000${value}`, { neutral, value });
      for (const values of reps) {
        inner.forEach((option, index) => option.pairs.forEach(({ neutral, value }) => add(filled(values.map((v, i) => (i === index ? neutral : v))), filled(values.map((v, i) => (i === index ? value : v))))));
        if (inner.some((option) => option.user)) VALUES.forEach((value) => add(filled(values.map((v, i) => (inner[i].user ? "민지" : v))), filled(values.map((v, i) => (inner[i].user ? value : v)))));
      }
      return { reps: [...new Set(reps.map(filled))], pairs: [...pairs.values()], user: false };
    }
    if (node.type === "ConditionalExpression") {
      const [yes, no] = [slotOptions(node.consequent), slotOptions(node.alternate)];
      return { reps: [...new Set([...yes.reps, ...no.reps])], pairs: [...yes.pairs, ...no.pairs], user: false };
    }
    return { reps: ["민지"], pairs: VALUES.map((value) => ({ neutral: "민지", value })), user: true };
  };
  {
    const nested = parseAcorn('const s = `${a ? `가계부 ${name} ${b ? "바꿀까요" : "연결할까요"}` : "없음"}`;', { ecmaVersion: "latest" }).body[0].declarations[0].init.expressions[0];
    const option = slotOptions(nested);
    t.ok(json(option.reps) === json(["가계부 민지 바꿀까요", "가계부 민지 연결할까요", "없음"]) && option.pairs.some(({ value }) => value === "가계부 01번 - 점심 / 5,000원 / 카드 / 식비 바꿀까요")
        && option.pairs.some(({ neutral, value }) => neutral === "가계부 민지 연결할까요" && value === "가계부 01번 - 점심 / 5,000원 / 카드 / 식비 연결할까요"),
      `6-k C-69 갈래 템플릿 안의 조건식도 두 갈래 모두 대표값에 넣고 사용자 글 자리는 흉내 낸 값으로 짝짓는다 — 형제 자리의 둘째 대표값(‘연결할까요’)과도 (${json(option.reps)}, 짝 ${option.pairs.length}개 — 5차 대표값 "가계부 민지 민지 | 없음")`);
  }
  for (const dirName of ["kakao", "domain", "nlu"]) {
    const dir = new URL(`../src/modules/${dirName}/`, import.meta.url);
    for (const name of readdirSync(dir).filter((file) => file.endsWith(".js"))) {
      const source = readFileSync(new URL(name, dir), "utf8");
      const visit = (node, fn) => {
        if (!node || typeof node.type !== "string") return;
        const inFn = node.type === "FunctionDeclaration" && node.id ? node.id.name : fn;
        if (node.type === "CallExpression" && node.callee.type === "Identifier") {
          if (MARKED.has(inFn) && node.callee.name === "markKakaoNluOutcomeV229148") marks.push(`${inFn}:${node.arguments[1]?.type === "Literal" ? node.arguments[1].value : "?"}`);
          if (UNUSED_BRANCH.has(node.callee.name)) {
            const arg = node.arguments[UNUSED_BRANCH.get(node.callee.name)];
            unusedCalls.push(arg?.type === "Literal" && arg.value === false);
          }
        }
        const pieces = node.type === "TemplateLiteral" ? node.quasis.map((q) => q.value.cooked ?? "") : node.type === "Literal" && typeof node.value === "string" ? [node.value] : null;
        if (pieces) {
          const where = `${dirName}/${name}:${source.slice(0, node.start).split("\n").length}`;
          let slot = 0;
          for (const line of pieces.join("\u0001").split("\n")) {
            const count = line.split("\u0001").length - 1;
            const nodes = (node.expressions || []).slice(slot, slot + count);
            const expressions = nodes.map((e) => source.slice(e.start, e.end).replace(/\s+/g, " "));
            slot += count;
            if (/^(?:(?:📒|✅) )?예: /.test(line)) examples.push({ where, line, expressions });
            // (가)·(나) 보간식이 없는 줄까지 판정 낱말이 든 모든 줄(실제와 같은 꼴로 채운 줄 — 조건식은 갈래마다): 그 줄 하나만으로도 판정 낱말을 읽고(고를 값이
            // 있으면 되묻기 — 목록·기록·이름·예시 줄 빼기가 봇의 문장을 통째로 빼지 않는다), 따옴표 글자를 지운 줄과 판정이 같다(따옴표 빼기가 두 따옴표 값 사이의
            // 봇 문장이나 따옴표로 감싼 고정 낱말을 삼키지 않는다 — C-41 의 ‘곧은 따옴표가 셋 넘으면 첫 따옴표부터 마지막 따옴표까지’ 가 기댄 전제).
            const options = nodes.map(slotOptions);
            const fill = (values) => line.split("\u0001").reduce((out, piece, i) => out + (i ? values[i - 1] : "") + piece, "");
            const variants = product(options.map((option) => option.reps));
            const isJudged = (text) => judged.some((re) => re.test(text));
            for (const values of variants.filter((v) => isJudged(fill(v)))) {
              const real = fill(values);
              judgedAll += 1;
              const read = outcome(simple(real, choices));
              if (read === "ok/handled") dropped.push(where);
              if (real.replace(QUOTE_MARKS, "") !== real && read !== outcome(simple(real.replace(QUOTE_MARKS, ""), choices))) quoteSwallowed.push(where);
            }
            if (!count) continue;
            // 자리 하나(또는 사용자 글 자리 둘)를 중립 값으로 둔 줄 = 기준. 기준에 판정 낱말이 있을 때만 그 자리에 흉내 낸 값을 넣어 본다.
            const tests = [];
            const users = options.flatMap((option, index) => (option.user ? [index] : []));
            for (const values of variants) {
              options.forEach((option, index) => option.pairs.forEach(({ neutral, value }) => tests.push([values.map((v, i) => (i === index ? neutral : v)), values.map((v, i) => (i === index ? value : v)), `값${index + 1}=${value}`])));
              // 사용자 글 자리 둘마다 짝 없는 따옴표를 하나씩(6×6) — 두 값 사이의 봇 문장을 따옴표가 짝지어 감싸지 않는지(C-53 과 같은 꼴).
              for (let i = 0; i < users.length; i += 1) for (let j = i + 1; j < users.length; j += 1) for (const a of STRAY) for (const b of STRAY) {
                tests.push([values.map((v, k) => (k === users[i] || k === users[j] ? "민지" : v)), values.map((v, k) => (k === users[i] ? a : k === users[j] ? b : v)), `값${users[i] + 1}·값${users[j] + 1}=${a}·${b}`]);
              }
            }
            const live = tests.filter(([base]) => isJudged(fill(base)));
            if (!live.length) continue;
            if (MARKED.has(inFn) || UNUSED_BRANCH.has(inFn)) { skipped.push(`${where}(${inFn})`); continue; }
            judgedLines += 1;
            fixedSlots += options.filter((option) => !option.pairs.length).length;
            const read = new Map();
            const outcomeOf = (text) => { if (!read.has(text)) read.set(text, outcome(simple(text, choices))); return read.get(text); };
            const tried = new Set();
            for (const [base, next, label] of live) {
              const [baseText, text] = [fill(base), fill(next)];
              if (tried.has(`${baseText}\u0000${text}`)) continue;
              tried.add(`${baseText}\u0000${text}`);
              if (outcomeOf(text) !== outcomeOf(baseText)) swallowed.push(`${where} ${label}: ${outcomeOf(text)} ≠ ${outcomeOf(baseText)}`);
            }
          }
        }
        for (const value of Object.values(node)) {
          if (Array.isArray(value)) value.forEach((child) => visit(child, inFn));
          else if (value && typeof value === "object" && typeof value.type === "string") visit(value, inFn);
        }
      };
      visit(parseAcorn(source, { ecmaVersion: "latest", sourceType: "module" }), "");
    }
  }
  t.ok(judged.length >= 5 && judgedLines >= 5 && !swallowed.length && !overCap,
    `6-b″ 판정 낱말이 든 답 글 템플릿 줄 ${judgedLines}개 모두 보간식에 짝 없는 따옴표·줄의 꼴을 흉내 낸 값(${VALUES.length}가지 — 숫자·정해 둔 갈래 자리 ${fixedSlots}곳은 그 값만)을 넣어도 판정이 같다 (판정 정규식 ${judged.length}개, 대표값 짝이 ${CAP}가지를 넘는 줄 ${overCap}개) (${swallowed.slice(0, 3).join(" / ") || "다른 것 없음"})`);
  const unmarked = [...MARKED].filter(([fn, kind]) => !marks.includes(`${fn}:${kind}`)).map(([fn]) => fn);
  t.ok(skipped.length === 2 && !unmarked.length && unusedCalls.length >= 3 && unusedCalls.every(Boolean),
    `6-b″ 건너뛴 줄 ${skipped.length}개(${skipped.join(", ")}): 결과를 적는 함수는 표시를 남기고(${marks.join(", ") || "없음"}${unmarked.length ? ` — 표시 없음 ${unmarked.join(", ")}` : ""}), kakaoStartText 를 부르는 곳 ${unusedCalls.length}곳 모두 false(${unusedCalls.join(",")})`);
  t.ok(judgedAll >= 100 && !dropped.length && !quoteSwallowed.length,
    `6-i 판정 낱말이 든 답 글 줄 ${judgedAll}개(보간식 없는 줄 포함): 그 줄 하나만으로도 판정 낱말을 읽고(줄 빼기가 봇 문장을 통째로 뺀 줄 ${dropped.join(", ") || "없음"}), 따옴표 글자를 지운 줄과 판정이 같다(${quoteSwallowed.join(", ") || "다른 줄 없음"})`);
  const exampleWords = examples.filter(({ line }) => judged.some((re) => re.test(line.replaceAll("\u0001", " "))));
  const exampleValues = examples.flatMap(({ where, expressions }) => expressions.filter((e) => !EXAMPLE_VALUES.includes(e)).map((e) => `${where} ${e.slice(0, 50)}`));
  const staleExamples = EXAMPLE_VALUES.filter((value) => !examples.some(({ expressions }) => expressions.includes(value)));
  t.ok(examples.length >= 30 && examples.some(({ expressions }) => expressions.includes("suggestion")) && !exampleWords.length && !exampleValues.length && !staleExamples.length,
    `6-a‴ 관제가 빼는 예시 줄 ${examples.length}개: 판정 낱말 없음(${exampleWords.map(({ where }) => where).join(", ") || "있는 줄 없음"}) · 보간식은 확인한 식 그대로만(${exampleValues.join(", ") || "모두 확인함"} · 표에만 남은 식 ${staleExamples.join(", ") || "없음"})`);
  t.eq(outcome(simple("좋아요! 직접 입력 가계부를 만들게요.\n\n가계부 이름을 정해 주세요.\n예: 서버 오류 대응팀 가계부", ["서버 오류 대응팀 가계부", "종류 다시 선택", "취소"])),
    outcome(simple("좋아요! 직접 입력 가계부를 만들게요.\n\n가계부 이름을 정해 주세요.\n예: 민지 가계부", ["민지 가계부", "종류 다시 선택", "취소"])), "6-a‴ 이름 제안 줄의 별명이 ‘서버 오류 대응팀’ 이어도 ‘민지’ 와 같다(앞 고침 error)");
}

// 6-h 오류 글의 값(V148:C-33 — Codex 3차 검토를 고치며 찾음): 운영·스킬·트래픽 사건의 상세와 최근 NLU 사건의 까닭은 오류 글 그대로라(safeError),
// DB(PostgREST) 오류의 details(막힌 행 전체 — 카카오 기록이면 메모·원문)·형식/범위 오류가 옮겨 적은 값·JSON.parse 오류가 옮겨 적은 글이 실패 사례 저장
// 설정과 상관없이 관리자 /ops-snapshot.json 에 남았다. 이 런타임(V8)이 실제로 내는 JSON.parse 문구와 PostgREST 꼴 본문으로, 세 목록 어디에도 값이 없고
// 오류 번호·제약·열·표 이름과 요청 번호·걸린 시간은 남는지 본다(6차 검토부터 스킬 사건의 걸린 시간은 오류 글 앞이라 끊긴 오류 글에도 남는다 — V148:C-61).
{
  const secret = "시험 병원 진료비";
  const leakWords = /시험|병원|진료비|따옴표|꼬리|인용|둘째/;
  const v8 = (text) => { try { JSON.parse(text); return "parsed"; } catch (err) { return err.message; } };
  const pg = (status, body) => `Supabase ${status}: ${JSON.stringify(body).slice(0, 500)}`;
  const cases = [
    ["JSON.parse 짧은 글", v8(secret), []],
    ["JSON.parse 긴 글(V8 이 줄여 적는다)", v8(`${secret} `.repeat(30)), []],
    ["JSON.parse 따옴표 든 글", v8(`${secret} "따옴표" 끝`), []],
    ["JSON.parse 객체 꼴", v8(`{"memo":${secret}}`), []],
    ["JSON.parse 줄바꿈 든 글", v8(`${secret}\n둘째 줄`), []],
    ["JSON.parse 문구보다 64자 넘게 앞의 따옴표 진단", `kind="state_read"; ${"x".repeat(80)}; ${v8(secret)}`, ['kind="state_read"', "x".repeat(80)]],
    ["23502 not null(막힌 행)", pg(400, { code: "23502", details: `Failing row contains (t-1, house, 2026-11-27, expense, 12000, 식비, ${secret}, null, kakao, ${secret} 12000원).`, hint: null, message: 'null value in column "category" of relation "transactions" violates not-null constraint' }), ['"code":"23502"', 'column \\"category\\"', 'relation \\"transactions\\"']],
    ["23514 check(막힌 행·따옴표 든 값)", pg(400, { code: "23514", details: `Failing row contains (${secret}, "인용 ${secret}").`, hint: null, message: 'new row for relation "transactions" violates check constraint "transactions_amount_check"' }), ['"code":"23514"', "transactions_amount_check"]],
    ["23505 unique(키 값)", pg(409, { code: "23505", details: `Key (household_id, memo)=(house, ${secret}) already exists.`, hint: null, message: 'duplicate key value violates unique constraint "transactions_memo_key"' }), ["Supabase 409", '"code":"23505"', "transactions_memo_key"]],
    ["22P02 형식(받은 값)", pg(400, { code: "22P02", details: null, hint: null, message: `invalid input syntax for type uuid: "${secret}"` }), ['"code":"22P02"', "for type uuid"]],
    ["22P02 따옴표 든 받은 값", pg(400, { code: "22P02", details: null, hint: null, message: `invalid input syntax for type uuid: "${secret}" "꼬리"` }), ["for type uuid"]],
    ["22P02 enum", pg(400, { code: "22P02", details: null, hint: null, message: `invalid input value for enum tx_type: "${secret}"` }), ["enum tx_type"]],
    ["22003 범위(받은 값)", pg(400, { code: "22003", details: null, hint: null, message: `value "${secret}" is out of range for type integer` }), ['"code":"22003"', "is out of range for type integer"]],
    ["22P02 줄 바꿈 문자(U+2028)가 든 받은 값", pg(400, { code: "22P02", details: null, hint: null, message: `invalid input syntax for type uuid: "${secret.replace(" ", " ")}"` }), ['"code":"22P02"', "for type uuid"]],
    ["끊긴 details(500자에서 잘림)", `Supabase 400: {"code":"23502","details":"Failing row contains (${secret}`, ['"code":"23502"']],
    ["끊긴 받은 값(닫는 따옴표가 잘림)", `Supabase 400: {"code":"22P02","details":null,"hint":null,"message":"invalid input syntax for type uuid: \\"${secret}`, ['"code":"22P02"', "for type uuid"]],
    ["끊긴 details(이스케이프 사이에서 잘림)", `Supabase 400: {"code":"23514","details":"Failing row contains (\\"${secret}\\`, ['"code":"23514"']],
    ["끊긴 범위 값", `Supabase 400: {"code":"22003","details":null,"hint":null,"message":"value \\"${secret}`, ['"code":"22003"']],
    ["감싼 오류의 끊긴 받은 값", `kakao_unsent: Supabase 400: {"code":"22P02","details":null,"hint":null,"message":"invalid input value for enum tx_type: \\"${secret} 꼬리`, ["kakao_unsent", "enum tx_type"]],
    ["감싼 오류(kakao_unsent: …)", `kakao_unsent: ${pg(400, { code: "23514", details: `Failing row contains (${secret}).`, hint: null, message: 'new row for relation "transactions" violates check constraint "transactions_amount_check"' })}`, ["kakao_unsent", "transactions_amount_check"]],
  ];
  t.ok(cases.filter(([label]) => label.startsWith("JSON.parse")).every(([, message]) => message.includes(secret.slice(0, 2))), "6-h 이 런타임의 JSON.parse 문구는 읽던 글을 옮겨 적는다(대조의 전제)");
  const leaked = [];
  for (const [label, message, keep] of cases) {
    globalThis.__AB_OPS_EVENTS.length = 0;
    globalThis.__AB_SKILL_EVENTS.length = 0;
    globalThis.__AB_NLU_RUNTIME_EVENTS.length = 0;
    const opsDetail = rememberOpsEvent({ kind: "kakao_save_failed", severity: "error", path: "/skill", method: "POST", detail: message })?.detail || "";
    rememberSkillEvent({ kind: "error", user_key: "u", utterance: secret, detail: `request_id=r1; intent=TRANSACTION; latency_ms=5; ${message}` }, {});
    const skillDetail = getSkillOpsSnapshot().recent[0]?.detail || "";
    rememberNluRuntimeEvent({ at: new Date().toISOString(), request_id: "r1", intent: "TRANSACTION", result: "error", reason: message, latency_ms: 5, utterance: secret }, {});
    const nluReason = getNluOpsSnapshot({}).recent[0]?.reason || "";
    const kept = keep.every((part) => opsDetail.includes(part)) && skillDetail.startsWith("request_id=r1; intent=TRANSACTION; latency_ms=5; ");
    if ([opsDetail, skillDetail, nluReason].some((text) => leakWords.test(text)) || !kept) leaked.push([label, opsDetail, skillDetail, nluReason]);
  }
  const jsonCount = cases.filter(([label]) => label.startsWith("JSON.parse")).length;
  t.deepEq(leaked, [], `6-h 오류 글 ${cases.length}꼴(JSON.parse ${jsonCount}·DB 오류 ${cases.length - jsonCount} — 500자에서 잘린 글 포함): 운영 사건 상세·스킬 사건 상세·NLU 사건 까닭에 값이 없고 오류 번호·제약·열·표 이름과 요청 번호·걸린 시간은 남는다`);
  // 따옴표·받은 값·영문자 꼴로만 된 4만 자 상세도 하나하나 Workers 요청 하나의 CPU 한도(10ms) 안에 끝난다(값 지우기와 이메일 찾기는 시작할 수 있는 자리마다 뒤를 훑는다 — 길이를 먼저
  // 1,000자로 자르고 되짚기를 묶었다. 묶기 전에는 따옴표 4만 자에 700ms 넘게 걸렸다). 입력마다 다섯 번씩 세 묶음을 재어 가장 빠른 묶음을 본다(기계가 잠깐
  // 느려지는 것을 거른다). 처음 한 번은 데우기로 버린다.
  {
    const heavy = ['"'.repeat(40000), ': \\"'.repeat(10000), `${': \\"가'.repeat(8000)} is out of range`, '"가'.repeat(20000), `"details":"${'가\\"'.repeat(13000)}`, '"가" is not valid JSON '.repeat(1800), "a".repeat(40000)];
    for (const detail of heavy) rememberOpsEvent({ kind: "x", detail });
    const timings = heavy.map((detail) => {
      let best = Infinity;
      for (let round = 0; round < 3; round += 1) {
        const started = performance.now();
        for (let i = 0; i < 5; i += 1) rememberOpsEvent({ kind: "x", detail });
        best = Math.min(best, (performance.now() - started) / 5);
      }
      return best;
    });
    const slowest = Math.max(...timings);
    t.ok(slowest < 10, `6-h 따옴표·받은 값·영문자 꼴로만 된 4만 자 상세 ${heavy.length}개가 하나하나 한 번에 10ms 안 (가장 느린 것 ${slowest.toFixed(3)}ms — 이 기계에서)`);
    globalThis.__AB_OPS_EVENTS.length = 0;
  }
  // 값이 없는 오류 글과 정해 둔 까닭 이름은 그대로다.
  const plain = [
    "request_id=r1; intent=TRANSACTION; latency_ms=5; supabase_read_timeout",
    'Supabase 503: {"code":"PGRST002","details":null,"hint":null,"message":"Could not query the database for the schema cache. Retrying."}',
    "Unexpected end of JSON input",
    "Unterminated string in JSON at position 18 (line 1 column 19)",
    "invalid_kakao_flow_state:budget:amount",
  ];
  t.deepEq(plain.map((detail) => rememberOpsEvent({ kind: "x", detail })?.detail), plain, "6-h 값이 없는 오류 글은 운영 사건 상세에 그대로 남는다");
  globalThis.__AB_NLU_RUNTIME_EVENTS.length = 0;
  for (const reason of ["no_match", "safe_error_response", "edit_unrecognized:attempt_1"]) rememberNluRuntimeEvent({ at: new Date().toISOString(), intent: "UNKNOWN", result: "fallback", reason, utterance: "" }, {});
  t.deepEq(getNluOpsSnapshot({}).recent.map((e) => e.reason).reverse(), ["no_match", "safe_error_response", "edit_unrecognized:attempt_1"], "6-h 정해 둔 NLU 까닭 이름은 그대로다");
  globalThis.__AB_OPS_EVENTS.length = 0;
  globalThis.__AB_SKILL_EVENTS.length = 0;
  globalThis.__AB_NLU_RUNTIME_EVENTS.length = 0;
}

// 6-i Codex 4차 검토(3차 고침 50353a41 만 다시 본 리포트 10건 + 고치며 더 찾은 것) — 단위. 운영 사건 상세(rememberOpsEvent)·스킬 사건 상세
// (rememberSkillEvent)·NLU 사건 까닭(rememberNluRuntimeEvent)에 남는 오류 글, 중복 사건(rememberDuplicateEvent)의 상세, 관제 분류(nluOutcomeFromKakaoResponse).
{
  const secret = "검토값";
  const leakWords = /검토값|병원|진료비|SECRET|hunter2/;
  const opsOf = (detail) => { globalThis.__AB_OPS_EVENTS.length = 0; return rememberOpsEvent({ kind: "kakao_save_failed", severity: "error", path: "/skill", method: "POST", detail })?.detail || ""; };
  const skillOf = (detail) => { globalThis.__AB_SKILL_EVENTS.length = 0; rememberSkillEvent({ kind: "error", user_key: "u", utterance: "", detail }, {}); return getSkillOpsSnapshot().recent[0]?.detail || ""; };
  const nluOf = (reason) => { globalThis.__AB_NLU_RUNTIME_EVENTS.length = 0; rememberNluRuntimeEvent({ at: new Date().toISOString(), request_id: "r1", intent: "TRANSACTION", result: "error", reason, latency_ms: 5, utterance: "" }, {}); return getNluOpsSnapshot({}).recent[0]?.reason || ""; };
  const v8 = (text) => { try { JSON.parse(text); } catch (err) { return err.message; } return ""; };
  const pgText = (status, body) => `Supabase ${status}: ${JSON.stringify(body)}`;
  const checkBody = { code: "23514", details: `Failing row contains (${secret}).`, hint: null, message: 'new row for relation "transactions" violates check constraint "transactions_amount_check"' };
  const checkKept = pgText(400, { ...checkBody, details: "[값 생략]" });
  const dupBody = { code: "23505", details: `Key (id)=(${secret}) already exists.`, hint: null, message: 'duplicate key value violates unique constraint "transactions_pkey"' };
  const cases = [
    // C-35: 안쪽 따옴표가 든 받은 값의 바깥 닫는 따옴표가 잘린 글(DB 오류 글은 500자에서 잘려 온다 — data/supabase-client.js).
    ["C-35 끊긴 받은 값(안쪽 따옴표 — DB 본문)", pgText(400, { code: "22P02", details: null, hint: null, message: `invalid input syntax for type uuid: "${secret} "A" 꼬리"` }).slice(0, -4),
      pgText(400, { code: "22P02", details: null, hint: null, message: "invalid input syntax for type uuid: [값 생략]", truncated: true })],
    ["C-35 끊긴 받은 값(안쪽 따옴표 — 머리 없는 글)", `invalid input syntax for type uuid: \\"${secret} \\"A\\" 꼬리`, "invalid input syntax for type uuid: [값 생략]"],
    // C-36: DB 오류 본문은 구조로 읽는다 — 띄어 쓴 JSON·여러 줄 JSON·PGRST100(필터 값을 옮긴 message)·처음 보는 열쇠(개수만 — C-50)·정해 두지 않은 message·JSON 이 아닌 본문.
    ["C-36 콜론 뒤 공백", `Supabase 400: ${JSON.stringify(checkBody).replaceAll('":', '": ').replaceAll(',"', ', "')}`, checkKept],
    ["C-36 여러 줄 JSON", `Supabase 400: ${JSON.stringify(dupBody, null, 2)}`, pgText(400, { ...dupBody, details: "[값 생략]" })],
    ["C-36 PGRST100", pgText(400, { code: "PGRST100", details: 'unexpected "시" expecting "not" or operator (eq, gt, ...)', hint: null, message: `"failed to parse filter (eq.${secret} 병원)" (line 1, column 4)` }),
      pgText(400, { code: "PGRST100", details: "[값 생략]", hint: null, message: "failed to parse filter [값 생략]" })],
    ["C-36 처음 보는 열쇠·정해 두지 않은 message", pgText(400, { code: "XX000", error: secret, message: `internal error ${secret}` }), pgText(400, { code: "XX000", message: "[메시지 생략]", other_fields: 1 })],
    ["C-36 정해 둔 raise 낱말은 남긴다", pgText(400, { code: "P0001", details: null, hint: null, message: "household_not_found" }), pgText(400, { code: "P0001", details: null, hint: null, message: "household_not_found" })],
    ["C-36 JSON 이 아닌 본문", `Supabase 502: <html>${secret}</html>`, "Supabase 502: [본문 생략]"],
    // 열쇠는 본문(바깥 글)에서 온다 — ‘constructor’·‘__proto__’ 도 보통 칸으로 읽고 값은 뺀다(프로토타입 없는 객체에 담는다 — 아래에서 Object.prototype 이 그대로인지 본다).
    ["C-36 열쇠 constructor·__proto__", `Supabase 400: {"constructor":"${secret}","__proto__":null,"code":"23514"}`, 'Supabase 400: {"code":"23514","other_fields":2}'],
    ["C-36 열쇠 __proto__ 의 값이 객체", 'Supabase 400: {"__proto__":{"polluted":"검토값"},"code":"23514"}', 'Supabase 400: {"code":"23514","other_fields":1}'],
    // C-43: JSON.parse 가 옮긴 글은 V8 머리(‘Unexpected token '…', ’)와 함께 찾는다 — 바로 앞의 다른 따옴표 진단(kind="…")은 남는다.
    ["C-43 앞의 따옴표 진단", `kind="state_read"; ${v8(`${secret} 병원 진료비`)}`, 'kind="state_read"; [JSON 이 아닌 글] is not valid JSON'],
    // C-47(고치며 찾음): 비밀 낱말은 낱말을 남기고 값을 가린다(‘$1’ 이 글자 그대로 남았다), 방식 낱말(Bearer·KakaoAK) 뒤의 값도 가린다.
    ["C-47 비밀 낱말", "kakao_api_failed: authorization: Bearer abcdefSECRET123; password=hunter2xyz; apikey: KakaoAK zzzSECRET999", "kakao_api_failed: authorization=[보호됨]; password=[보호됨]; apikey=[보호됨]"],
  ];
  for (const [label, message, expected] of cases) {
    const got = [opsOf(message), skillOf(message), nluOf(message)];
    t.ok(got[0] === expected && got[1] === expected && got[2] === expected.slice(0, 100) && !got.some((text) => leakWords.test(text)) && !got[0].includes("$1"),
      `6-i ${label}: 운영·스킬 사건 상세 = ${json(expected).slice(0, 110)} · NLU 까닭 = 그 앞 100자 (운영 ${json(got[0]).slice(0, 110)})`);
  }
  t.ok(Object.getPrototypeOf({}) === Object.prototype && ({}).polluted === undefined && !Object.prototype.hasOwnProperty.call(Object.prototype, "polluted"),
    "6-i C-36 열쇠가 __proto__ 인 DB 오류 본문을 읽은 뒤에도 Object.prototype 은 그대로다");
  // C-42: 맨 앞의 서버 요청 번호(UUID)는 남긴다 — 마지막 열두 자가 모두 숫자인 번호도(‘긴 숫자’ 규칙에 넘기지 않는다). 머리가 28자 길어진 만큼 스킬 사건
  // 길이 몫을 늘려 흔한 DB 거절 오류에도 latency_ms 가 남게 했다(6차 검토부터는 latency_ms 가 오류 글 앞 — V148:C-61). 맨 앞이 아닌 UUID(오류 글 속 식별자·가운데의 ‘request_id=’)는 가린다.
  const ids = ["2254cfc2-b008-4ab4-9e82-4ce70c01cc04", "2254cfc2-b008-4ab4-9e82-123456789012"];
  t.deepEq(ids.map((id) => skillOf(`request_id=${id}; intent=TRANSACTION; latency_ms=1234; ${pgText(400, checkBody)}`)), ids.map((id) => `request_id=${id}; intent=TRANSACTION; latency_ms=1234; ${checkKept}`),
    "6-i C-42 맨 앞 요청 번호(마지막 열두 자가 모두 숫자인 번호 포함)는 그대로, 흔한 DB 거절 오류의 스킬 사건에도 latency_ms 가 남는다(6차 검토부터 오류 글 앞)");
  t.deepEq([opsOf(`request_id=${ids[0]}; household 9f0e2c1a-1b2c-4d3e-8f90-123456789abc failed`), opsOf(`intent=TRANSACTION; request_id=${ids[0]}; failed`)],
    [`request_id=${ids[0]}; household [사용자식별자] failed`, "intent=TRANSACTION; request_id=[사용자식별자]; failed"], "6-i C-42 맨 앞이 아닌 UUID(오류 글 속 식별자, 가운데의 request_id=)는 가린다");
  // C-38·C-51: 중복으로 건너뛴 기록(웹 domain/transactions-core.js·카카오 kakao/transaction-save.js)의 상세는 남기지 않는다(실패 사례 저장과 상관없이) — 소금 없는
  // 지문(FNV-1a 32비트)은 짧은 메모를 사전 대입으로 되돌릴 수 있다(V148:C-51). 되풀이 요청(kakao_repeat)의 지문은 앞 판부터 있던 것이라 남긴다(V148:C-59 — 결정 대기).
  {
    globalThis.__AB_DUPLICATE_EVENTS.length = 0;
    globalThis.__AB_OPS_EVENTS.length = 0;
    for (const [kind, source, detail] of [["duplicate_skipped", "web", `${secret} 병원 진료비`], ["duplicate_skipped", "kakao_skill", `${secret} 병원 진료비`], ["kakao_repeat", "kakao_skill", `${secret} 병원 진료비`], ["bulk_limited", "kakao_skill", "5 requested, 3 processed"], ["duplicate_skipped", "web", ""]]) {
      rememberDuplicateEvent({ kind, source, household_id: "house-home", user_id: "user-bin", amount: 12000, transaction_date: "2026-11-27", detail, path: "/x", method: "POST" });
    }
    const stored = globalThis.__AB_DUPLICATE_EVENTS.map((e) => e.detail);
    const ops = globalThis.__AB_OPS_EVENTS.map((e) => e.detail);
    t.ok(stored[0] === "" && stored[1] === "" && /^utterance_hash=nlu_[0-9a-f]{8}$/.test(stored[2]) && stored[3] === "5 requested, 3 processed" && stored[4] === "" && ops.length === 5 && !leakWords.test(json([stored, ops])),
      `6-i C-38 중복으로 건너뛴 기록(웹·카카오)의 상세는 비운다(되풀이 요청만 지문 — C-59) — 중복 사건 ${json(stored)} · 운영 사건 ${json(ops)}`);
    globalThis.__AB_DUPLICATE_EVENTS.length = 0;
    globalThis.__AB_OPS_EVENTS.length = 0;
  }
  // C-41: 곧은 따옴표가 셋 넘으면 첫 따옴표부터 마지막 따옴표까지를 값으로 본다(홀수·짝수 모두) — 앞 고침은 홀수일 때 마지막 앞의 따옴표부터만 뺐다.
  const missing = (value) => outcome(simple(`⚠️ '${value}'를 구성원 목록에서 찾지 못했어요.\n번호로 골라주세요.\n1. 민지  2. 철수`));
  t.deepEq(["O'서버 오류'Brien's", "O'서버 오류'Brien", "가'나'서버 오류'라"].map(missing), Array(3).fill(missing("zzz")), "6-i C-41 곧은 따옴표가 든 값(셋·둘·셋)의 되묻기 = 값 zzz 와 같다(앞 고침은 앞 둘에 error)");
  t.eq(outcome(simple("'가'나'다' 기록은 처리하지 못했어요.")), "error/safe_error_response", "6-i C-41 곧은 따옴표 넷 뒤의 봇 문장은 읽는다");
  // C-45(고치며 찾음): 따옴표를 먼저 빼고 줄의 꼴을 본다 — 따옴표로 되풀이한 값이 기록 줄·최근 기록 줄·목록 줄·이름 줄·예시 줄을 흉내 내도 봇 문장이 남는다.
  const unread = (value) => outcome(simple(`⚠️ '${value}' 입력을 이해하지 못했어요.`));
  t.deepEq(["점심 / 5,000원 / 카드", "• 2026-11-27 지출 5,000원 · 점심", "1. 점심: 5000원", "가계부: 점심", "예: 점심"].map(unread), Array(5).fill(unread("민지")),
    `6-i C-45 따옴표로 되풀이한 값이 줄의 꼴을 흉내 내도 못 알아들음 답 = 값 ‘민지’ 와 같은 ${unread("민지")}(앞 고침은 기록 줄 꼴에 ok)`);
  // C-39: 기간 요약의 카테고리·지출자 줄(‘• 이름: N원’)과 정산의 보낼 돈 줄(‘• 보내는 사람 → 받는 사람: N원’)·사람별 줄(‘• 이름: 낸 돈 … → …’)은 만드는
  // 꼴 그대로 뺀다(transactions-core.js formatSummary·simple-commands.js kakaoSettlementPersonLineV229134) — 그 줄의 이름은 사용자가 정한 글이다.
  for (const [label, line] of [
    ["요약 지출자 줄", "• 서버 오류 대응팀: 30,000원"], ["요약 카테고리 줄(음수)", "• 서버 오류 수리: -3,000원"], ["정산 보낼 돈 줄", "• 서버 오류 대응팀 → 잠시 후 다시 모임: 12,750원"],
    ["정산 사람별 줄(받아요)", "• 서버 오류 대응팀: 낸 돈 30,000원 → 12,750원 받아요"], ["정산 사람별 줄(보내요)", "• 잠시 후 다시 모임: 낸 돈 0원 → 12,750원 보내요"],
    ["정산 사람별 줄(없어요)", "• 서버 오류 대응팀: 낸 돈 1,000원 → 주고받을 돈 없어요"], ["정산 사람별 줄(환불이 많아요)", "• 서버 오류 대응팀: 낸 돈보다 환불이 2,000원 많아요 → 5,000원 받아요"],
  ]) t.eq(outcome(simple(`📊 이번 주 요약\n가계부: 우리집\n지출: 30,000원 · 1건\n\n${line}`)), "ok/handled", `6-i C-39 ${label} 의 이름은 뺀다 (${line} — 앞 고침 error)`);
  t.eq(outcome(simple("• 서버 오류 대응팀: 저장하지 못했어요 30,000원")), outcome(simple("저장하지 못했어요 30,000원")), "6-i C-39 ‘• 이름: ’ 뒤가 금액 하나가 아니면 목록 줄이 아니다(봇 문장을 읽는다)");
  globalThis.__AB_OPS_EVENTS.length = 0;
  globalThis.__AB_SKILL_EVENTS.length = 0;
  globalThis.__AB_NLU_RUNTIME_EVENTS.length = 0;
}

// 6-j Codex 5차 검토(4차 고침 79d27b14 만 다시 본 리포트 11건 + 고치며 더 찾은 것) — 단위. 운영·스킬·NLU 사건 상세의 DB 오류 가리기(C-48~C-50·C-54·C-55),
// 오류 글 뒤에 붙는 진단 자리(C-49), 정해 둔 raise 이름표(C-50), 관제 분류의 목록 줄(C-58), 기록 줄을 내는 곳 모두(C-53·C-60 — 6차 검토부터는 만든 곳의 표시 C-64).
// (6차 검토 고침도 이 묶음에서 본다: DB 오류 글의 본문 경계·진단 자리 C-61·C-71, raise 이름의 SQL 목록 C-72, 기록 줄 C-63·C-64·C-66~C-68.)
{
  const secret = "검토값";
  const leakWords = /검토값|병원|진료비|clinic_visit/;
  const opsOf = (detail) => { globalThis.__AB_OPS_EVENTS.length = 0; return rememberOpsEvent({ kind: "kakao_save_failed", severity: "error", path: "/skill", method: "POST", detail })?.detail || ""; };
  const skillOf = (detail) => { globalThis.__AB_SKILL_EVENTS.length = 0; rememberSkillEvent({ kind: "error", user_key: "u", utterance: "", detail }, {}); return getSkillOpsSnapshot().recent[0]?.detail || ""; };
  const nluOf = (reason) => { globalThis.__AB_NLU_RUNTIME_EVENTS.length = 0; rememberNluRuntimeEvent({ at: new Date().toISOString(), request_id: "r1", intent: "TRANSACTION", result: "error", reason, latency_ms: 5, utterance: "" }, {}); return getNluOpsSnapshot({}).recent[0]?.reason || ""; };
  const v8 = (text) => { try { JSON.parse(text); } catch (err) { return err.message; } return ""; };
  const pgText = (status, body) => `Supabase ${status}: ${JSON.stringify(body)}`;
  const checkBody = { code: "23514", details: `Failing row contains (${secret}).`, hint: null, message: 'new row for relation "transactions" violates check constraint "transactions_amount_check"' };
  const checkKept = pgText(400, { ...checkBody, details: "[값 생략]" });
  const dupBody = { code: "23505", details: `Key (id)=(${secret}) already exists.`, hint: null, message: 'duplicate key value violates unique constraint "transactions_pkey"' };
  const dupKept = pgText(409, { ...dupBody, details: "[값 생략]" });
  const requestId = "2254cfc2-b008-4ab4-9e82-4ce70c01cc04";
  const cases = [
    // C-48: JSON.parse 가 옮겨 적은 글(백업 미리보기 — admin/backup-compare.js) 안의 ‘Supabase 400: ’ 은 DB 오류 글이 아니다 — V8 규칙을 DB 가리기보다 먼저 쓴다.
    ["C-48 V8 이 옮긴 글 속 DB 오류 머리", v8(`${secret} Supabase 400: 값`), "[JSON 이 아닌 글] is not valid JSON"],
    ["C-48 앞의 진단 + V8 이 옮긴 글 속 DB 오류 머리", `kind="backup_preview"; ${v8(`${secret} Supabase 400: 진료비`)}`, 'kind="backup_preview"; [JSON 이 아닌 글] is not valid JSON'],
    ["C-48 첫 글자가 이모지(V8 은 앞 반쪽만 적는다)", v8(`😀${secret} Supabase 400: 진료비`), "[JSON 이 아닌 글] is not valid JSON"],
    // C-49·C-61(Codex 6차 검토): DB 오류 글(‘Supabase NNN: ’)의 본문은 글 끝까지다 — Worker 진단(trace·latency_ms·stage)은 오류 글 앞에 둔다. 5차 고침은 글 끝의
    // ‘;trace=K…’·‘; latency_ms=N’ 을 진단으로 떼어 남겨, 본문이 그 꼴로 끝나면 가짜 진단이 남았다. 머리는 첫 하나만 읽는다(JSON 값 안의 ‘Supabase 404: ’ 는 본문 —
    // 5차 고침은 그 자리에서 나눠 code·message 를 잃고 truncated·가짜 머리를 남겼다).
    ["C-49 JSON 본문 뒤에 붙은 글", `Supabase 500: {"code":"XX000"} ${secret} 진료비`, 'Supabase 500: {"code":"XX000"} [뒤 글 생략]'],
    ["C-61 앞의 trace + 일반 글 본문", `trace=KAB12CD3;Supabase 502: <html>${secret}</html>`, "trace=KAB12CD3;Supabase 502: [본문 생략]"],
    ["C-61 앞의 trace + JSON 본문", `trace=KAB12CD3;${pgText(400, checkBody)}`, `trace=KAB12CD3;${checkKept}`],
    ["C-61 앞의 stage·trace + JSON 본문(카카오 로그인 실패)", `stage=link;trace=KAB12CD3;${pgText(409, dupBody)}`, `stage=link;trace=KAB12CD3;${dupKept}`],
    ["C-61 앞의 latency_ms + 일반 글 본문", `request_id=${requestId}; intent=TRANSACTION; latency_ms=12; Supabase 502: <p>${secret}</p>`, `request_id=${requestId}; intent=TRANSACTION; latency_ms=12; Supabase 502: [본문 생략]`],
    ["C-61 일반 글 본문 끝의 가짜 ;trace=", `trace=KAB12CD3;Supabase 502: <p>${secret}</p>;trace=KEXAMPLE`, "trace=KAB12CD3;Supabase 502: [본문 생략]"],
    ["C-61 JSON 본문 끝의 가짜 ;trace=", `${pgText(400, checkBody)};trace=KEXAMPLE`, `${checkKept} [뒤 글 생략]`],
    ["C-61 일반 글 본문 끝의 가짜 ; latency_ms=", `request_id=${requestId}; intent=TRANSACTION; latency_ms=12; Supabase 502: <p>${secret}</p>; latency_ms=123456`, `request_id=${requestId}; intent=TRANSACTION; latency_ms=12; Supabase 502: [본문 생략]`],
    ["C-61 JSON 본문 끝의 가짜 ; latency_ms=", `latency_ms=12; ${pgText(400, checkBody)}; latency_ms=123456`, `latency_ms=12; ${checkKept} [뒤 글 생략]`],
    ["C-61 JSON 값 속 DB 오류 머리(code·message 를 잃지 않는다)", `Supabase 400: {"details":"a Supabase 404: ${secret}","code":"23514","message":"invalid_month"}`, 'Supabase 400: {"details":"[값 생략]","code":"23514","message":"invalid_month"}'],
    ["C-49 본문 속 가짜 DB 오류 머리", `Supabase 400: {"code":"23514","details":"x Supabase 400: ${secret}"}`, 'Supabase 400: {"code":"23514","details":"[값 생략]"}'],
    ["C-49 본문 속 진단 꼴(글 끝이 아님)", `Supabase 500: <p>; latency_ms=5 ${secret}</p>`, "Supabase 500: [본문 생략]"],
    // C-50: 정해 둔 raise 이름은 이름 그대로(꼴이 아니라), code 는 SQLSTATE·PostgREST·HTTP 번호만, 정해 두지 않은 칸은 이름 없이 개수만.
    ["C-50 정해 두지 않은 영문 raise(메모 꼴)", pgText(400, { code: "P0001", details: null, hint: null, message: "clinic_visit" }), pgText(400, { code: "P0001", details: null, hint: null, message: "[메시지 생략]" })],
    ["C-50 SQLSTATE 가 아닌 code", pgText(400, { code: "clinic_visit", message: "household_not_found" }), pgText(400, { code: "[값 생략]", message: "household_not_found" })],
    ["C-50 분류가 없는 다섯 자 code", pgText(400, { code: "ZZ999", message: "invalid_month" }), pgText(400, { code: "[값 생략]", message: "invalid_month" })],
    ["C-50 처음 보는 칸 이름", pgText(400, { clinic_visit: null, code: "23514" }), pgText(400, { code: "23514", other_fields: 1 })],
    ["C-50 PostgREST 번호·정해 둔 영문 raise 문장", pgText(406, { code: "PGRST116", message: "attempt key is required" }), pgText(406, { code: "PGRST116", message: "attempt key is required" })],
    // C-54: 머리 없이 온 받은 값은 끝까지 뺀다(값 안의 ‘\" is out of range’ 를 끝으로 보지 않는다) — 끝의 정해 둔 진단만 남긴다.
    ["C-54 머리 없는 받은 값 안의 is out of range", `invalid input syntax for type uuid: \\"${secret} \\" is out of range 진료비`, "invalid input syntax for type uuid: [값 생략]"],
    ["C-54 머리 없는 받은 값 뒤의 글(진단 꼴이어도)", `value \\"${secret}\\"; latency_ms=12`, "value [값 생략]"],
    ["C-61 앞의 진단 + 머리 없는 받은 값", `latency_ms=12; value \\"${secret}\\"`, "latency_ms=12; value [값 생략]"],
    // C-55: 중첩 값(객체·배열 — 따옴표 안의 괄호는 건너뜀)은 통째로 건너뛰고 뒤의 칸을 읽는다. 끝나지 않은 중첩 값(잘린 본문)에서만 멈춘다.
    ["C-55 중첩 객체 뒤의 code", `Supabase 400: {"extra":{"count":1,"memo":"${secret} }{"},"code":"23514"}`, pgText(400, { code: "23514", other_fields: 1 })],
    ["C-55 배열 details 뒤의 code", `Supabase 400: {"details":["${secret}",{"a":"]"}],"code":"23514"}`, pgText(400, { details: "[값 생략]", code: "23514" })],
    ["C-55 끝나지 않은 중첩 값", `Supabase 400: {"code":"23514","extra":{"memo":"${secret}`, pgText(400, { code: "23514", other_fields: 1, truncated: true })],
  ];
  for (const [label, message, expected] of cases) {
    const got = [opsOf(message), skillOf(message), nluOf(message)];
    t.ok(got[0] === expected && got[1] === expected && got[2] === expected.slice(0, 100) && !got.some((text) => leakWords.test(text)),
      `6-j ${label}: 운영·스킬 사건 상세 = ${json(expected).slice(0, 120)} · NLU 까닭 = 그 앞 100자 (운영 ${json(got[0]).slice(0, 120)})`);
  }
  t.ok(Object.getPrototypeOf({}) === Object.prototype && ({}).polluted === undefined, "6-j C-55 중첩 값을 건너뛴 뒤에도 Object.prototype 은 그대로다");

  // V148:C-110(Codex 9차 검토)·C-114: DB 오류 글(safeError)이 값으로 흘러가는 길. 지역 이름(const·let·var 와 그 뒤의 대입)은 그 이름을 정한 선언(가장 가까운 바깥
  // 블록·switch·for 머리)의 초기식·대입값까지 따라가고, 글을 넘기지 않는 연산(Boolean·Number 같은 변환, 단항 연산, 비교·산술, test·includes 같은 검사 메서드,
  // .length)에서는 멈춘다. 함수 매개변수·catch 이름은 따라가지 않는다(함수를 건너 흐르는 값은 그 함수 안의 자리에서 따로 본다). 그 밖의 부름(글 다듬기·join·
  // 알 수 없는 함수)은 대상·인자 가운데 하나라도 실으면 싣는다고 보고, map·flatMap·then·catch 의 콜백은 그 콜백이 돌려주는 값을 본다(그 밖의 콜백·객체 안은 글이
  // 아니다). 8차 검사는 구문 안에 safeError 부름이 있는지만 보아 ‘const msg = safeError(err); [msg, traceId].join(";")’ 를 지나치고 글을 싣지 않는
  // ‘[Boolean(safeError(err)), traceId]’ 는 잡았다.
  const safeErrorFlowV148 = (ast) => {
    const parents = new Map();
    const kids = (node) => Object.values(node).flatMap((value) => (Array.isArray(value) ? value : [value])).filter((value) => value && typeof value === "object" && typeof value.type === "string");
    const index = (node, parent) => { parents.set(node, parent); kids(node).forEach((child) => index(child, node)); };
    index(ast, null);
    const FUNCTIONS = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"];
    const binds = (pattern, name) => pattern?.type === "Identifier" ? pattern.name === name
      : pattern?.type === "AssignmentPattern" ? binds(pattern.left, name)
      : pattern?.type === "RestElement" ? binds(pattern.argument, name)
      : pattern?.type === "ObjectPattern" ? pattern.properties.some((property) => binds(property.type === "RestElement" ? property : property.value, name))
      : pattern?.type === "ArrayPattern" ? pattern.elements.some((element) => binds(element, name)) : false;
    const statementsOf = (scope) => scope.type === "BlockStatement" || scope.type === "Program" || scope.type === "StaticBlock" ? scope.body
      : scope.type === "SwitchStatement" ? scope.cases.flatMap((entry) => entry.consequent)
      : scope.type === "ForStatement" ? [scope.init]
      : ["ForOfStatement", "ForInStatement"].includes(scope.type) ? [scope.left] : [];
    const declOf = (ref) => {
      for (let scope = parents.get(ref); scope; scope = parents.get(scope)) {
        if (FUNCTIONS.includes(scope.type) && scope.params.some((param) => binds(param, ref.name))) return null;
        if (scope.type === "CatchClause" && binds(scope.param, ref.name)) return null;
        for (const statement of statementsOf(scope)) {
          if (statement?.type !== "VariableDeclaration") continue;
          for (const declarator of statement.declarations) if (binds(declarator.id, ref.name)) return { declarator, loop: ["ForOfStatement", "ForInStatement"].includes(scope.type) ? scope : null };
        }
      }
      return null;
    };
    const assigned = new Map();
    const collect = (node) => {
      if (node.type === "AssignmentExpression" && node.left.type === "Identifier") {
        const found = declOf(node.left);
        if (found) assigned.set(found.declarator, [...(assigned.get(found.declarator) || []), node]);
      }
      kids(node).forEach(collect);
    };
    collect(ast);
    const LOOPS = ["ForStatement", "ForInStatement", "ForOfStatement", "WhileStatement", "DoWhileStatement"];
    const functionOf = (node) => { let at = parents.get(node); while (at && !FUNCTIONS.includes(at.type)) at = parents.get(at); return at || null; };
    // 같은 함수 안에서 a 와 b 를 함께 감싼 되풀이가 있는가(그러면 뒤의 대입도 다음 차례에 앞 자리에 닿는다).
    const loopAround = (a, b) => { for (let at = parents.get(a); at && !FUNCTIONS.includes(at.type); at = parents.get(at)) if (LOOPS.includes(at.type) && b.start >= at.start && b.end <= at.end) return true; return false; };
    // 이름이 그 자리(ref)에서 가질 수 있는 값(초기식·대입값 — for…of 는 도는 배열, for…in 의 열쇠 이름은 글이 아니다). 지역 이름이 아니면 null.
    // V148:C-130(Codex 10차 검토): 자리를 본다 — 같은 함수 안에서 그 자리 뒤에 오는 대입은(둘을 함께 감싼 되풀이가 없으면) 빼고, 그 자리를 감싼 블록에서 그 자리 앞에
    // 조건 없이 다시 대입한 문(‘이름 = 값;’)이 있으면 그보다 앞의 값을 뺀다. 9차 흐름은 자리와 상관없이 모든 대입을 값으로 보아 ‘let msg = "ok"; const d = msg +
    // ";trace=" + traceId; msg = safeError(err);’ 를 오류 글 뒤에 글이 붙는 곳으로 셌다(거짓 경보).
    const valuesOf = (ref) => {
      const found = declOf(ref);
      if (!found) return null;
      const first = found.loop ? (found.loop.type === "ForOfStatement" ? found.loop.right : null) : found.declarator.init;
      const fn = functionOf(ref);
      let defs = [{ at: (found.loop || found.declarator).start, value: first }, ...(assigned.get(found.declarator) || [])
        .filter((assignment) => !(functionOf(assignment) === fn && assignment.start > ref.end && !loopAround(assignment, ref)))
        .map((assignment) => ({ at: assignment.start, value: assignment.right }))];
      let cut = -1;
      for (let block = parents.get(ref); block && !FUNCTIONS.includes(block.type); block = parents.get(block)) {
        if (!["BlockStatement", "Program", "StaticBlock"].includes(block.type)) continue;
        for (const statement of block.body) {
          if (statement.end > ref.start) break;
          const expression = statement.type === "ExpressionStatement" ? statement.expression : null;
          if (expression?.type === "AssignmentExpression" && expression.operator === "=" && expression.left.type === "Identifier" && declOf(expression.left)?.declarator === found.declarator) cut = Math.max(cut, expression.start);
        }
      }
      if (cut >= 0) defs = defs.filter(({ at }) => at >= cut);
      return defs.map(({ value }) => value).filter(Boolean);
    };
    const NON_TEXT_CALLS = ["Boolean", "Number", "isNaN", "isFinite", "parseInt", "parseFloat", "BigInt"];
    const NON_TEXT_METHODS = ["test", "includes", "startsWith", "endsWith", "indexOf", "lastIndexOf", "search", "localeCompare", "some", "every", "has", "findIndex", "findLastIndex", "charCodeAt", "codePointAt"];
    // V148:C-128(Codex 10차 검토): 콜백이 돌려주는 값이 결과 글에 들어가는 메서드 — replace·replaceAll 의 바꿀 함수, reduce 의 모으는 함수도. 9차 흐름은 map·flatMap·then·
    // catch 만 보아 ‘"X".replace("X", () => safeError(err))’ 뒤에 추적 번호를 이어도 지났다(돌려주는 값을 쓰지 않는 finally 는 그대로 뺀다).
    const CALLBACK_VALUE_METHODS = ["map", "flatMap", "then", "catch", "replace", "replaceAll", "reduce", "reduceRight"];
    // V148:C-129(Codex 10차 검토): 이름이 정해진 속성을 읽는 식(‘({ error: safeError(err) }).error’·이름에 담은 객체의 속성)은 객체 글자의 그 속성 값을 본다 — 9차 흐름은
    // 객체 전체만 보아(객체 글자는 글이 아니다 — 그대로 이으면 ‘[object Object]’) 꺼낸 오류 글을 놓쳤다. 객체 글자로 정할 수 없으면 객체 전체를 본다(예전 그대로).
    const keyOf = (property) => (property.computed ? (property.key.type === "Literal" ? String(property.key.value) : null) : (property.key.name ?? String(property.key.value)));
    const objectLiteralsOf = (node, depth = 0) => {
      if (!node || depth > 8) return null;
      if (node.type === "ObjectExpression") return [node];
      if (node.type === "ChainExpression" || node.type === "ParenthesizedExpression") return objectLiteralsOf(node.expression, depth + 1);
      if (node.type === "Identifier") {
        const values = valuesOf(node);
        if (!values?.length) return null;
        const lists = values.map((value) => objectLiteralsOf(value, depth + 1));
        return lists.every(Boolean) ? lists.flat() : null;
      }
      if (node.type === "MemberExpression") {
        const key = !node.computed ? node.property.name : node.property.type === "Literal" ? String(node.property.value) : null;
        const outer = key === null ? null : objectLiteralsOf(node.object, depth + 1);
        if (!outer) return null;
        const inner = outer.flatMap((object) => object.properties.filter((property) => property.type !== "SpreadElement" && (keyOf(property) === null || keyOf(property) === key)).map((property) => property.value));
        if (outer.some((object) => object.properties.some((property) => property.type === "SpreadElement"))) return null;
        const lists = inner.map((value) => objectLiteralsOf(value, depth + 1));
        return lists.length && lists.every(Boolean) ? lists.flat() : null;
      }
      return null;
    };
    const returnsOf = (fn) => {
      if (fn.body.type !== "BlockStatement") return [fn.body];
      const found = [];
      const look = (node) => { if (FUNCTIONS.includes(node.type)) return; if (node.type === "ReturnStatement" && node.argument) found.push(node.argument); kids(node).forEach(look); };
      look(fn.body);
      return found;
    };
    const carries = (node, seen) => {
      if (!node || typeof node.type !== "string") return false;
      switch (node.type) {
        case "Identifier": {
          // V148:C-130: 값은 자리마다 다르므로 되돌기 막기는 이름의 자리(참조 마디)로 한다(9차 흐름은 선언으로 막아, 같은 이름의 둘째 자리를 보지 않았다).
          const found = declOf(node);
          if (!found || seen.has(node)) return false;
          seen.add(node);
          return (valuesOf(node) || []).some((value) => carries(value, seen));
        }
        case "TemplateLiteral": return node.expressions.some((expression) => carries(expression, seen));
        case "TaggedTemplateExpression": return node.quasi.expressions.some((expression) => carries(expression, seen));
        case "BinaryExpression": return node.operator === "+" && (carries(node.left, seen) || carries(node.right, seen));
        case "LogicalExpression": return carries(node.left, seen) || carries(node.right, seen);
        case "ConditionalExpression": return carries(node.consequent, seen) || carries(node.alternate, seen);
        case "AssignmentExpression": return carries(node.right, seen) || (node.operator === "+=" && carries(node.left, seen));
        case "SequenceExpression": return carries(node.expressions.at(-1), seen);
        case "ArrayExpression": return node.elements.some((element) => carries(element, seen));
        case "SpreadElement": case "AwaitExpression": return carries(node.argument, seen);
        case "ChainExpression": case "ParenthesizedExpression": return carries(node.expression, seen);
        case "MemberExpression": {
          if (!node.computed && node.property.name === "length") return false;
          const key = !node.computed ? node.property.name : node.property.type === "Literal" ? String(node.property.value) : null;
          const objects = key === null ? null : objectLiteralsOf(node.object);
          if (objects) return objects.some((object) => object.properties.some((property) => property.type === "SpreadElement" ? carries(property.argument, seen) : (keyOf(property) === null || keyOf(property) === key) && carries(property.value, seen)));
          return carries(node.object, seen);
        }
        case "NewExpression": return node.arguments.some((argument) => carries(argument, seen));
        case "CallExpression": {
          const callee = node.callee;
          if (callee.type === "Identifier" && callee.name === "safeError") return true;
          if (callee.type === "Identifier" && NON_TEXT_CALLS.includes(callee.name)) return false;
          const method = callee.type === "MemberExpression" && !callee.computed ? callee.property.name : "";
          if (NON_TEXT_METHODS.includes(method)) return false;
          if (callee.type === "MemberExpression" && carries(callee.object, seen)) return true;
          return node.arguments.some((argument) => FUNCTIONS.includes(argument.type) ? CALLBACK_VALUE_METHODS.includes(method) && returnsOf(argument).some((value) => carries(value, seen)) : carries(argument, seen));
        }
        default: return false;
      }
    };
    // V148:C-135: 이름이 함수 매개변수면 그 함수(가장 가까운 묶음이 매개변수일 때만 — 안쪽의 선언·catch 이름이 가리면 null). 사건 상세 검사가 래퍼를 부르는 곳을 따라갈 때 쓴다.
    const paramOwner = (ref) => {
      for (let scope = parents.get(ref); scope; scope = parents.get(scope)) {
        if (FUNCTIONS.includes(scope.type) && scope.params.some((param) => binds(param, ref.name))) return scope;
        if (scope.type === "CatchClause" && binds(scope.param, ref.name)) return null;
        for (const statement of statementsOf(scope)) {
          if (statement?.type !== "VariableDeclaration") continue;
          for (const declarator of statement.declarations) if (binds(declarator.id, ref.name)) return null;
        }
      }
      return null;
    };
    // 그 함수 안에서 다시 넣는 매개변수 이름(대입·구조 분해 대입·++/--·for…of/in 의 왼쪽) — 부르는 곳의 인자가 그 이름의 값이 되려면 다시 넣지 않아야 한다.
    const reassignedCache = new Map();
    const patternNames = (pattern, into) => {
      if (!pattern) return into;
      if (pattern.type === "Identifier") into.push(pattern);
      else if (pattern.type === "AssignmentPattern") patternNames(pattern.left, into);
      else if (pattern.type === "RestElement") patternNames(pattern.argument, into);
      else if (pattern.type === "ObjectPattern") pattern.properties.forEach((property) => patternNames(property.type === "RestElement" ? property : property.value, into));
      else if (pattern.type === "ArrayPattern") pattern.elements.forEach((element) => patternNames(element, into));
      return into;
    };
    const reassignedParams = (owner) => {
      if (!reassignedCache.has(owner)) {
        const names = new Set();
        const look = (node) => {
          const target = node.type === "AssignmentExpression" ? node.left : node.type === "UpdateExpression" ? node.argument
            : ["ForOfStatement", "ForInStatement"].includes(node.type) && node.left.type !== "VariableDeclaration" ? node.left : null;
          for (const name of patternNames(target, [])) if (paramOwner(name) === owner) names.add(name.name);
          kids(node).forEach(look);
        };
        look(owner.body);
        reassignedCache.set(owner, names);
      }
      return reassignedCache.get(owner);
    };
    return { parents, valuesOf, carries: (node) => carries(node, new Set()), paramOwner, reassignedParams, declOf: (ref) => declOf(ref)?.declarator || null };
  };

  // C-49·C-61·C-71(Codex 6차 검토): DB 오류 글(safeError — 그 본문은 상세 끝까지)은 글의 맨 끝에만 온다. 템플릿에서 safeError(…) 가 든 보간식 뒤에는 글도 식도 없고,
  // 덧셈·배열 join 에서도 마지막이다(오류 글이 둘인 사건은 errors 로 따로 넘긴다 — 아래 6-k). 5차 검사는 safeError 뒤의 글자와 다음 식 하나만 보아
  // ‘${safeError(err)};trace=${traceId};stage=${failedStage}’ 도 아는 자리로 셌다 — 같은 규칙이 그런 꼴(대조 사례)을 잡는지도 본다.
  {
    // 템플릿의 보간식·덧셈의 피연산자·배열 원소가 DB 오류 글을 글로 싣는가는 위 safeErrorFlowV148 로 본다(V148:C-110 — 8차까지는 구문 안에 safeError 부름이 있는지만
    // 보았다). 배열의 join 은 안쪽 배열도 쉼표로 이어 글로 만들고(V148:C-100), 객체({ error: … } — 글로 바꾸면 ‘[object Object]’)·콜백 함수 안은 그 배열의 글이 아니다.
    const tailSites = (source, file) => {
      let sites = 0;
      const unknown = [];
      const where = (node) => `${file}:${source.slice(0, node.start).split("\n").length}`;
      const ast = parseAcorn(source, { ecmaVersion: "latest", sourceType: "module" });
      const flow = safeErrorFlowV148(ast);
      const parents = new Map();
      // 관제가 오류 글마다 따로 가리는 목록(C-61): rememberOpsEvent({ …, errors: [[이름, safeError(…)], …] }) 의 errors 값. 그 원소(쌍)는 아래 배열 규칙으로 따로 본다.
      const isOpsErrorsList = (node) => {
        const property = parents.get(node), object = property && parents.get(property), call = object && parents.get(object);
        return property?.type === "Property" && !property.computed && (property.key.name ?? property.key.value) === "errors" && property.value === node
          && object?.type === "ObjectExpression" && call?.type === "CallExpression" && call.callee.type === "Identifier" && call.callee.name === "rememberOpsEvent" && call.arguments[0] === object;
      };
      const visit = (node, parent) => {
        if (!node || typeof node.type !== "string") return;
        parents.set(node, parent);
        if (node.type === "TemplateLiteral") node.expressions.forEach((expression, index) => {
          if (!flow.carries(expression)) return;
          sites += 1;
          const rest = node.quasis.slice(index + 1).map((quasi) => quasi.value.cooked ?? "").join("");
          if (rest || index < node.expressions.length - 1) unknown.push(`${where(expression)} 뒤 ${json(source.slice(expression.end, node.end - 1).slice(0, 50))}`);
        });
        if (node.type === "BinaryExpression" && node.operator === "+" && !(parent?.type === "BinaryExpression" && parent.operator === "+")) {
          const operands = [];
          const flat = (child) => { if (child.type === "BinaryExpression" && child.operator === "+") { flat(child.left); flat(child.right); } else operands.push(child); };
          flat(node);
          operands.forEach((operand, index) => {
            if (!flow.carries(operand)) return;
            sites += 1;
            if (index < operands.length - 1) unknown.push(`${where(operand)} + ${source.slice(operands[index + 1].start, operands[index + 1].end).slice(0, 40)}`);
          });
        }
        // V148:C-87·C-100: 배열에 담긴 safeError 는 그 배열을 어떻게 잇든(바로 join·거른 뒤 join·이름에 담아 뒤에서 join) 원소 순서로 본다 — 뒤에 원소가 있으면 글이 붙는
        // 곳이다(6차 검사는 join 바로 앞이 배열일 때만, 7차 검사는 거르기까지만 벗겨 보아 이름에 담은 배열 ‘const parts = [safeError(err), traceId]’ 를 놓쳤다).
        if (node.type === "ArrayExpression" && !isOpsErrorsList(node)) {
          const elements = node.elements;
          elements.forEach((element, index) => {
            if (!element || !flow.carries(element)) return;
            sites += 1;
            if (index < elements.length - 1) unknown.push(`${where(element)} 배열 뒤 원소 ${elements.length - 1 - index}개`);
          });
        }
        for (const value of Object.values(node)) {
          if (Array.isArray(value)) value.forEach((child) => visit(child, node));
          else if (value && typeof value === "object" && typeof value.type === "string") visit(value, node);
        }
      };
      visit(ast, null);
      return { sites, unknown };
    };
    let sites = 0, files = 0;
    const unknown = [];
    for (const dirName of readdirSync(new URL("../src/modules/", import.meta.url), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)) {
      const dir = new URL(`../src/modules/${dirName}/`, import.meta.url);
      for (const name of readdirSync(dir).filter((file) => file.endsWith(".js"))) {
        const source = readFileSync(new URL(name, dir), "utf8");
        if (!source.includes("safeError(")) continue;
        files += 1;
        const found = tailSites(source, `${dirName}/${name}`);
        sites += found.sites;
        unknown.push(...found.unknown);
      }
    }
    const caught = [
      "const d = `${safeError(err)};trace=${traceId};stage=${failedStage}`;",
      "const d = `stage=${failedStage};${safeError(err)};trace=${traceId}`;",
      "const d = `${safeError(err)}; latency_ms=${latencyMs}`;",
      'const d = safeError(err) + ";trace=" + traceId;',
      'const d = [safeError(err), traceId].join(";");',
      'const d = [safeError(err), traceId].filter(Boolean).join(";");',
      'const d = [stage, safeError(err), traceId].filter(Boolean).filter((x) => x.length).join(";");',
      'const d = `${ok ? `x ${safeError(err)}` : ""} tail`;',
      'const parts = [safeError(err), traceId]; const d = parts.filter(Boolean).join(";");',
      'const parts = [stage, safeError(err), traceId]; rememberOpsEvent({ detail: parts.join(";") });',
      // 안쪽 배열도 join 이 쉼표로 이어 글로 만든다 · errors 목록의 쌍도 끝이 오류 글이어야 한다 · errors 라는 이름이어도 관제 목록이 아니면 보통 배열
      'const d = [["a", safeError(err)], ["b", traceId]].join(";");',
      'rememberOpsEvent({ kind: "k", errors: [["a", safeError(e1), traceId]] });',
      'const o = { errors: [["a", safeError(e1)], ["b", traceId]] }; const d = o.errors.join(";");',
      // V148:C-110: 지역 이름에 담은 오류 글(초기식·뒤의 대입·다듬은 값·for…of)과 map 콜백이 돌려주는 오류 글도 그 값으로 본다.
      'const msg = safeError(err); const parts = [msg, traceId]; const d = parts.join(";");',
      'let msg = ""; msg = safeError(err); const d = `${msg};trace=${traceId}`;',
      'const head = safeError(err).slice(0, 200); const d = head + ";trace=" + traceId;',
      'const d = [items.map((e) => safeError(e)).join(","), traceId].join(";");',
      'for (const m of [safeError(err)]) out.push(`${m};trace=${traceId}`);',
      'const d = [await a().catch((e) => safeError(e)), traceId].join(";");',
      // V148:C-128·C-129·C-130(Codex 10차 검토): 바꿀 함수가 돌려주는 오류 글·객체 글자에서 꺼낸 오류 글(이름에 담은 객체도)·모으는 함수·되풀이 안에서 뒤에 대입한 값.
      'const d = `${"X".replace("X", () => safeError(err))};trace=${traceId}`;',
      'const d = `${({ error: safeError(err) }).error};trace=${traceId}`;',
      'const o = { error: safeError(err) }; const d = `${o.error};trace=${traceId}`;',
      'const d = [items.reduce((acc, e) => acc + safeError(e), ""), traceId].join(";");',
      'let msg = ""; for (const e of errs) { out.push(`${msg};trace=${traceId}`); msg = safeError(e); }',
    ].map((code) => tailSites(code, "대조").unknown.length);
    const passed = ["const d = `trace=${traceId};${safeError(err)}`;", "const d = `stage=${s};trace=${t};${safeError(err)}`;", 'const d = "trace=" + traceId + ";" + safeError(err);', 'const d = `${safeError(err)}`.slice(0, 400);', 'const d = [traceId, safeError(err)].filter(Boolean).join(";");', 'const r = await Promise.all([a().catch((err) => ({ error: safeError(err) })), b()]);', 'rememberOpsEvent({ kind: "k", errors: [["a", safeError(e1)], ["b", safeError(e2)]] });', 'const list = [{ error: safeError(err) }, other];',
      // V148:C-110: 글을 싣지 않는 값(불리언 변환·검사 메서드·길이)과 그 이름을 가리는 매개변수·안쪽 블록의 같은 이름은 오류 글이 아니다(8차 검사는 첫째를 잡았다).
      'const d = [Boolean(safeError(err)), traceId].join(";");',
      'const msg = safeError(err); const d = [/timeout/.test(msg) ? "t" : "x", traceId].join(";");',
      'const msg = safeError(err); const d = `len=${msg.length};trace=${traceId}`;',
      'function f(msg) { return [msg, traceId].join(";"); } const msg = safeError(err);',
      'const msg = safeError(err); { const msg = "x"; const d = [msg, traceId].join(";"); }',
      'const r = await Promise.all([a().finally(() => safeError(err)), b()]);',
      // V148:C-129·C-130: 객체의 다른 속성(오류 글이 아님), 그 자리 뒤의 대입·그 자리 앞에서 조건 없이 다시 대입한 값(9차 흐름은 둘 다 오류 글로 셌다).
      'const o = { error: safeError(err), stage: "s" }; const d = `${o.stage};trace=${traceId}`;',
      'let msg = "ok"; const d = msg + ";trace=" + traceId; msg = safeError(err);',
      'let msg = safeError(err); msg = "ok"; const d = msg + ";trace=" + traceId;'].map((code) => tailSites(code, "대조").unknown.length);
    t.ok(!unknown.length && files >= 40 && sites >= 30 && caught.every((count) => count > 0) && passed.every((count) => count === 0),
      `6-k C-71·C-100·C-110·C-128·C-129·C-130 DB 오류 글(safeError — 지역 이름에 담은 것도 그 자리에서 가질 수 있는 값까지 따라감, 바꿀 함수·모으는 함수가 돌려주는 값·객체 글자에서 꺼낸 속성도, 글을 싣지 않는 변환·검사에서는 멈춤) 뒤에 글이 붙는 곳 없음 — ${files}개 파일의 템플릿·덧셈·join 자리 ${sites}곳 (${unknown.join(", ") || "붙는 곳 없음"}) · 대조: 뒤에 붙인 꼴 ${caught.length}가지 모두 잡음(${caught.join("·")}), 앞에 둔 꼴 ${passed.length}가지는 통과(${passed.join("·")})`);
  }

  // C-79(Codex 7차 검토): 요청에서 받은 값(주소의 검색어·머리말·쿠키 — 누구나 바꿔 보낼 수 있다)은 사건 상세 템플릿에서 Worker 진단(trace=·stage=·latency_ms=·
  // request_id=) 뒤에만 둔다. 받은 값에 DB 오류 머리(‘Supabase 400: ’)가 들면 가리기가 그 뒤를 DB 본문으로 보고 진단까지 지운다 — 6차 고침의 카카오 로그인 오류
  // 세 곳(‘error=${oauthError.slice(0, 80)};trace=${traceId}’ — safeError 가 아니라 C-71 이 보지 못했다). 받은 값으로 만든 상수 이름도 받은 값으로 본다(파일마다).
  {
    const DIAG = /(?:^|[;\s])(?:trace|stage|latency_ms|request_id)=/;
    const walk = (node, visit) => {
      if (!node || typeof node.type !== "string") return;
      if (visit(node) === false) return;
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach((child) => walk(child, visit));
        else if (value && typeof value === "object" && typeof value.type === "string") walk(value, visit);
      }
    };
    // 값이 글로 흘러가는 길만 따라간다: 받은 값을 읽는 곳(searchParams·headers 의 get, getCookie), 글 다듬기 메서드(slice·trim 등)·String·연결·조건식의 두 갈래·
    // ||·??. 조건식의 조건·! ·비교·길이(.length)·그 밖의 함수가 돌려준 값(검사 함수의 이유 이름 등)은 받은 글이 아니다.
    const PASS_METHODS = ["slice", "substring", "substr", "trim", "trimStart", "trimEnd", "toLowerCase", "toUpperCase", "replace", "replaceAll", "split", "join", "at", "concat", "padStart", "padEnd", "normalize"];
    const FUNCTION_NODES = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"];
    // 함수가 돌려주는 식(화살표 본문 또는 그 함수 안의 return — 안쪽 함수의 return 은 빼고).
    const returnedOf = (fn) => {
      if (fn.body.type !== "BlockStatement") return [fn.body];
      const found = [];
      const look = (node) => { if (!node || typeof node.type !== "string" || FUNCTION_NODES.includes(node.type)) return; if (node.type === "ReturnStatement" && node.argument) found.push(node.argument); for (const value of Object.values(node)) { if (Array.isArray(value)) value.forEach(look); else if (value && typeof value === "object" && typeof value.type === "string") look(value); } };
      fn.body.body.forEach(look);
      return found;
    };
    const fromRequest = (node, taint) => {
      if (!node) return false;
      switch (node.type) {
        case "Identifier": return taint.has(node.name);
        case "TemplateLiteral": return node.expressions.some((expression) => fromRequest(expression, taint));
        case "ConditionalExpression": return fromRequest(node.consequent, taint) || fromRequest(node.alternate, taint);
        case "LogicalExpression": return fromRequest(node.left, taint) || fromRequest(node.right, taint);
        case "BinaryExpression": return node.operator === "+" && (fromRequest(node.left, taint) || fromRequest(node.right, taint));
        case "AwaitExpression": return fromRequest(node.argument, taint);
        case "ChainExpression": return fromRequest(node.expression, taint);
        case "MemberExpression": return !(!node.computed && node.property.name === "length") && fromRequest(node.object, taint);
        case "CallExpression": {
          const callee = node.callee;
          if (callee.type === "MemberExpression" && !callee.computed) {
            const name = callee.property.name;
            if (name === "get" && callee.object.type === "MemberExpression" && !callee.object.computed && ["searchParams", "headers"].includes(callee.object.property.name)) return true;
            // V148:C-120: 바꿀 함수(replace 의 둘째 인자가 함수)는 그 함수가 돌려주는 값이 글로 들어간다.
            return PASS_METHODS.includes(name) && (fromRequest(callee.object, taint) || node.arguments.some((argument) => (FUNCTION_NODES.includes(argument.type) ? returnedOf(argument).some((value) => fromRequest(value, taint)) : fromRequest(argument, taint))));
          }
          if (callee.type === "Identifier" && callee.name === "getCookie") return true;
          return callee.type === "Identifier" && ["String", "decodeURIComponent", "encodeURIComponent"].includes(callee.name) && node.arguments.some((argument) => fromRequest(argument, taint));
        }
        default: return false;
      }
    };
    // V148:C-105(Codex 9차 검토): 상세 글을 나오는 차례대로 조각(글자·식)으로 펼친다 — 템플릿의 글자와 보간식뿐 아니라 보간식 안의 글 덧셈(+)·글자·배열 join·concat·
    // String·글 다듬기 메서드의 대상까지. 8차 검사는 safeError 가 든 보간식 자체를 빼고 그 앞 보간식만 보아 ‘id=${id + ";" + safeError(err)}’(같은 보간식 안에서 받은
    // 값이 DB 오류 글 앞)를 지나쳤다. 조건식·||·?? 는 갈래 중 하나만 나오므로 한 조각으로 두고 갈래마다 따로 같은 규칙으로 본다.
    // V148:C-114(9차 고치며 더 찾음): 값이 하나뿐인 지역 이름(다시 대입하지 않는 이름)은 그 값을 펼친다 — 이름에 담은 진단 글(‘const tail = `;trace=${traceId}`’)·
    // DB 오류 글도 차례에 넣는다. 값이 둘 이상인 이름은 한 조각으로 두고 값마다 따로 본다(조건식의 갈래처럼). 8차 검사는 이름을 펼치지 않았다.
    // V148:C-120(Codex 10차 검토): 인자가 결과 글에 들어가는 메서드 — replace·replaceAll 의 바꿀 글(바꿀 함수면 그 함수가 돌려주는 값)은 대상 글의 어디에 들어갈지 모르므로
    // 대상 글의 앞과 뒤 두 곳에 둔다(받은 값이면 진단 앞에, 진단 글이면 받은 값 뒤에 올 수 있다고 본다). padStart 의 채울 글은 앞, padEnd 는 뒤. 9차 검사는 이 메서드들을
    // 인자 없는 trim 처럼 보아 대상 글만 남겨 ‘"X".replace("X", q) + ";trace=" + traceId’ 를 지나쳤다.
    // V148:C-123: join 은 대상이 지역 이름(값이 하나)이거나 거르고 자른 배열(filter·slice — 원소의 차례는 그대로)이어도 원소를 차례대로 펴고, 구분자는 그 식의 조각을 원소
    // 사이에 넣는다(인자가 없을 때만 쉼표). 9차 검사는 배열 글자의 join 만 폈고 구분자가 글자가 아니면 쉼표로 보았다.
    // V148:C-121·C-127: 값이 하나인 이름은 그 값을 편다 — 값이 조건식 하나여도 그 조건식으로(갈래를 앞뒤 조각과 함께 본다). 되도는 이름은 지금 펴는 길(path)에서만
    // 막는다(같은 이름을 두 번 쓰면 두 번 다 편다). 9차 검사는 조건식 하나인 값을 이름 그대로 두어 갈래를 보지 않았고, 한 번 편 값을 다시 펴지 않았다.
    const arrayElementsOf = (node, flow, path) => {
      let array = node, seenPath = path;
      for (let hop = 0; hop < 8 && array; hop += 1) {
        while (array.type === "CallExpression" && array.callee.type === "MemberExpression" && !array.callee.computed && ["filter", "slice"].includes(array.callee.property.name)) array = array.callee.object;
        if (array.type === "ArrayExpression") return { elements: array.elements, path: seenPath };
        if (array.type !== "Identifier" || !flow) return null;
        const values = flow.valuesOf(array);
        if (!(values?.length === 1) || seenPath.has(values[0])) return null;
        seenPath = new Set([...seenPath, values[0]]);
        array = values[0];
      }
      return null;
    };
    const flatPieces = (node, flow, path = new Set()) => {
      if (!node) return [];
      const again = (child, within = path) => flatPieces(child, flow, within);
      if (node.type === "TemplateLiteral") return node.quasis.flatMap((quasi, index) => [{ text: quasi.value.cooked ?? "" }, ...(index < node.expressions.length ? again(node.expressions[index]) : [])]);
      if (node.type === "BinaryExpression" && node.operator === "+") return [...again(node.left), ...again(node.right)];
      if (node.type === "Literal" && typeof node.value === "string") return [{ text: node.value }];
      if (node.type === "ChainExpression" || node.type === "ParenthesizedExpression") return again(node.expression);
      if (node.type === "CallExpression" && node.callee.type === "MemberExpression" && !node.callee.computed) {
        const name = node.callee.property.name, object = node.callee.object;
        if (name === "concat") return [...again(object), ...node.arguments.flatMap((argument) => again(argument))];
        if (name === "join") {
          const found = arrayElementsOf(object, flow, path);
          if (found) {
            const separator = node.arguments.length ? again(node.arguments[0]) : [{ text: "," }];
            return found.elements.flatMap((element, index) => [...(index ? separator : []), ...(element ? again(element.type === "SpreadElement" ? element.argument : element, found.path) : [])]);
          }
        }
        if (name === "replace" || name === "replaceAll") {
          const replacement = node.arguments[1];
          const inserted = !replacement ? [] : FUNCTION_NODES.includes(replacement.type) ? returnedOf(replacement).flatMap((value) => again(value)) : again(replacement);
          return [...inserted, ...again(object), ...inserted];
        }
        if (name === "padStart" || name === "padEnd") {
          const fill = node.arguments[1] ? again(node.arguments[1]) : [];
          return name === "padStart" ? [...fill, ...again(object)] : [...again(object), ...fill];
        }
        if (PASS_METHODS.includes(name) && !["split", "join"].includes(name)) return again(object);
      }
      if (node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "String" && node.arguments.length === 1) return again(node.arguments[0]);
      if (node.type === "Identifier" && flow) {
        const values = flow.valuesOf(node);
        if (values?.length === 1 && !path.has(values[0])) return again(values[0], new Set([...path, values[0]]));
      }
      return [{ expression: node }];
    };
    // 한 조각이 갈래로 나뉘는 값: 조건식의 두 갈래·||·?? ·&& 의 두 쪽, 값이 둘 이상인 지역 이름의 값들.
    const alternativesOf = (node, flow) => node.type === "ConditionalExpression" ? [node.consequent, node.alternate]
      : node.type === "LogicalExpression" ? [node.left, node.right]
      : node.type === "Identifier" && flow ? (((values) => (values && values.length > 1 ? values : []))(flow.valuesOf(node)))
      : [];
    // 조각에 진단 낱말이 나올 수 있는가 — 글자 조각이면 그 글, 식 조각이면 갈래마다 펼친 조각(V148:C-114 — 8차 검사는 갈래 안의 ‘;stage=’ 를 보지 않아
    // ‘${q}${ok ? ";stage=" + stage : ""}’ 를 지나쳤다).
    const hasDiag = (piece, flow, depth = 0) => piece.text !== undefined ? DIAG.test(piece.text)
      : depth < 8 && alternativesOf(piece.expression, flow).some((branch) => flatPieces(branch, flow).some((inner) => hasDiag(inner, flow, depth + 1)));
    // 받은 값은 Worker 진단 낱말(DIAG)·DB 오류 글(safeError) 앞에 오지 않는다: 마지막 진단 조각·첫 DB 오류 글 조각 가운데 뒤의 것보다 앞의 받은 값 조각을 모은다.
    // DB 오류 글은 값 흐름(safeErrorFlowV148 — 이름에 담은 것도, 글을 싣지 않는 Boolean(…) 등은 빼고)으로 본다(V148:C-114).
    const requestBeforeDiagnostics = (pieces, taint, flow, depth = 0) => {
      const found = [];
      if (depth > 8) return found;
      const lastDiag = pieces.map((piece) => hasDiag(piece, flow)).lastIndexOf(true);
      const firstSafe = pieces.findIndex((piece) => piece.expression && flow.carries(piece.expression));
      const limit = Math.max(lastDiag, firstSafe);
      pieces.forEach((piece, index) => {
        if (!piece.expression) return;
        if (index < limit && fromRequest(piece.expression, taint)) found.push(piece.expression);
        for (const branch of alternativesOf(piece.expression, flow)) found.push(...requestBeforeDiagnostics(flatPieces(branch, flow), taint, flow, depth + 1));
      });
      return found;
    };
    // V148:C-135(10차 고치며 더 찾음): 상세의 조각이 이름 붙은 함수의 매개변수면 — 래퍼 ‘const report = (kind, detail) => rememberOpsEvent({ …, detail })’·‘function
    // refundLinkLogFailure(path, code, error) { … detail: `${code}: ${safeError(error)}` }’ — 그 함수를 이름으로 부르는 곳마다 그 자리의 인자(구조 분해한 매개변수는 객체 글자의
    // 그 속성, 없으면 기본값 — 인자가 객체 글자가 아니면 이름에 담은 객체 글자, 그것도 아니면 그 인자 전체)를 그 조각의 값으로 펴 같은 규칙으로 본다 — 부르는 곳의 글이 실제
    // 상세다. 그 인자가 다시 부르는 곳을 감싼 이름 붙은 함수의 매개변수면 다섯 겹까지 따라가고(지금 코드의 가장 긴 길은 잠금 열쇠의 네 겹 — 여덟 겹으로 늘려도 같다), 내보낸
    // 함수는 다른 모듈에서 그 이름을 가져와 부르는 곳도 본다. 이름을 부르지 않고 넘기는 쓰임(콜백·객체에 담기)·펼친 인자·다섯 겹을 넘는 길은 따라가지 못한 상세로 떨어뜨린다. 이름 없는 함수(콜백)의 매개변수와 매개변수의 속성(‘detail.intent’)은 예전처럼 따라가지 않는다(그 수만 적는다).
    // 10차까지의 검사는 매개변수를 값을 모르는 조각으로 두어, 줄임 꼴로 새로 고른 my/merge-carry.js(C-122)의 상세도, DB 오류 글 앞에 매개변수를 둔 래퍼
    // (‘${code}: ${safeError(error)}’·‘${embedKey}: …’·‘${source}:…’)를 부르는 곳의 글도 보지 않았다.
    const MODULE_SOURCES = new Map();
    for (const dirName of readdirSync(new URL("../src/modules/", import.meta.url), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)) {
      for (const name of readdirSync(new URL(`../src/modules/${dirName}/`, import.meta.url)).filter((file) => file.endsWith(".js"))) MODULE_SOURCES.set(`${dirName}/${name}`, readFileSync(new URL(`../src/modules/${dirName}/${name}`, import.meta.url), "utf8"));
    }
    const analyzeModule = (source, file) => {
      const ast = parseAcorn(source, { ecmaVersion: "latest", sourceType: "module" });
      const flow = safeErrorFlowV148(ast);
      const taint = new Set();
      for (let round = 0; round < 3; round += 1) walk(ast, (node) => { if (node.type === "VariableDeclarator" && node.id.type === "Identifier" && node.init && fromRequest(node.init, taint)) taint.add(node.id.name); });
      return { source, file, ast, flow, taint };
    };
    // 모듈 글 묶음마다 한 번씩만 읽어 둔다(읽지 못하는 모듈은 빌드도 못 하므로 그대로 떨어뜨린다). 대조는 작은 묶음을 따로 만든다.
    const moduleInfoFor = (sources) => {
      const cache = new Map();
      return (file) => {
        if (!cache.has(file)) cache.set(file, sources.has(file) ? analyzeModule(sources.get(file), file) : null);
        return cache.get(file);
      };
    };
    const moduleInfo = moduleInfoFor(MODULE_SOURCES);
    const lineAt = (info, node) => info.source.slice(0, node.start).split("\n").length;
    const namedOwner = (owner, info) => {
      if (owner.type === "FunctionDeclaration") return owner.id ? { name: owner.id.name, declarator: null } : null;
      const parent = info.flow.parents.get(owner);
      return parent?.type === "VariableDeclarator" && parent.init === owner && parent.id.type === "Identifier" ? { name: parent.id.name, declarator: parent } : null;
    };
    // 이름이 값으로 쓰인 자리인가(속성 이름·가져오기와 내보내기 목록·표지 이름은 아니다 — 줄임 꼴 ‘{ report }’ 는 값이다).
    const isReference = (node, parent) => !(parent?.type === "MemberExpression" && parent.property === node && !parent.computed)
      && !(parent?.type === "Property" && parent.key === node && !parent.computed && !(parent.shorthand && parent.value === node))
      && !(["MethodDefinition", "PropertyDefinition"].includes(parent?.type) && parent.key === node && !parent.computed)
      && !["ImportSpecifier", "ImportDefaultSpecifier", "ImportNamespaceSpecifier", "ExportSpecifier", "LabeledStatement", "BreakStatement", "ContinueStatement"].includes(parent?.type);
    const importedFrom = (file, spec) => { const parts = file.split("/").slice(0, -1); for (const piece of spec.split("/")) { if (piece === "..") parts.pop(); else if (piece !== ".") parts.push(piece); } return parts.join("/"); };
    // 모듈마다 가져오기·다시 내보내기·동적 가져오기가 가리키는 파일(묶음마다 한 번 — 글로 된 자리를 알 수 없는 동적 가져오기는 ‘?’).
    const importIndexes = new WeakMap();
    const importIndex = (sources, modules) => {
      if (!importIndexes.has(sources)) {
        const index = new Map();
        const add = (target, entry) => { if (!index.has(target)) index.set(target, []); index.get(target).push(entry); };
        for (const file of sources.keys()) {
          const importer = modules(file);
          if (!importer) continue;
          walk(importer.ast, (node) => {
            if (node.type === "ImportDeclaration" || node.type === "ExportAllDeclaration" || (node.type === "ExportNamedDeclaration" && node.source)) add(importedFrom(file, String(node.source.value)), { file, node, importer });
            else if (node.type === "ImportExpression") add(node.source.type === "Literal" && typeof node.source.value === "string" ? importedFrom(file, node.source.value) : "?", { file, node, importer });
          });
        }
        importIndexes.set(sources, index);
      }
      return importIndexes.get(sources);
    };
    // 그 함수를 가리키는 자리: 부르는 곳(callee)과 그 밖의 쓰임. 내보낸 함수면 그 파일을 가져온 모듈에서 그 이름(바꿔 내보낸 이름이면 그 이름)을 부르는 곳도. 이름 공간 가져오기·
    // 다시 내보내기·동적 가져오기·기본 내보내기는 부르는 곳을 이름으로 다 찾을 수 없으니 그 밖의 쓰임으로 떨어뜨린다.
    const usesOf = (owner, named, info, report) => {
      const { modules, sources } = report;
      const calls = [], other = [];
      const look = (fileInfo, name, refers) => walk(fileInfo.ast, (node) => {
        if (node.type !== "Identifier" || node.name !== name) return;
        const parent = fileInfo.flow.parents.get(node);
        if (!isReference(node, parent) || !refers(node)) return;
        if (parent?.type === "CallExpression" && parent.callee === node) calls.push({ call: parent, info: fileInfo });
        else other.push(`${fileInfo.file}:${lineAt(fileInfo, node)}`);
      });
      // 함수 선언은 그 선언을 담은 블록 안에서 찾는다(‘export function’ 이면 내보내기 문이 아니라 그 문을 담은 모듈).
      let scope = owner.type === "FunctionDeclaration" ? info.flow.parents.get(owner) : null;
      if (scope && ["ExportNamedDeclaration", "ExportDefaultDeclaration"].includes(scope.type)) scope = info.flow.parents.get(scope);
      look(info, named.name, (node) => (named.declarator ? node !== named.declarator.id && info.flow.declOf(node) === named.declarator
        : node !== owner.id && !info.flow.declOf(node) && !info.flow.paramOwner(node) && node.start >= scope.start && node.end <= scope.end));
      const declaration = named.declarator ? info.flow.parents.get(named.declarator) : owner;
      const topLevel = info.ast.body.includes(declaration);
      const exportedNames = new Set();
      for (const statement of info.ast.body) {
        if (statement.type === "ExportNamedDeclaration" && statement.declaration && statement.declaration === declaration) exportedNames.add(named.name);
        if (statement.type === "ExportNamedDeclaration" && !statement.source && topLevel) {
          for (const specifier of statement.specifiers) if ((specifier.local.name ?? specifier.local.value) === named.name) exportedNames.add(specifier.exported.name ?? specifier.exported.value);
        }
        if (statement.type === "ExportDefaultDeclaration" && (statement.declaration === owner || (topLevel && statement.declaration.type === "Identifier" && statement.declaration.name === named.name))) other.push(`${info.file}:${lineAt(info, statement)} 기본으로 내보냄`);
      }
      if (exportedNames.size && modules && sources) {
        const index = importIndex(sources, modules);
        for (const { file, node, importer } of [...(index.get(info.file) || []), ...(index.get("?") || [])]) {
          const where = `${file}:${lineAt(importer, node)}`;
          if (node.type === "ImportExpression") { other.push(`${where} 동적으로 가져옴`); continue; }
          if (node.type === "ExportAllDeclaration") { other.push(`${where} 모두 다시 내보냄`); continue; }
          for (const specifier of node.specifiers) {
            if (node.type === "ExportNamedDeclaration") { if (exportedNames.has(specifier.local.name ?? specifier.local.value)) other.push(`${where} 다시 내보냄`); continue; }
            if (specifier.type === "ImportNamespaceSpecifier") { other.push(`${where} 이름 공간으로 가져옴`); continue; }
            if (specifier.type !== "ImportSpecifier" || !exportedNames.has(specifier.imported.name ?? specifier.imported.value)) continue;
            look(importer, specifier.local.name, (ref) => !importer.flow.declOf(ref) && !importer.flow.paramOwner(ref));
          }
        }
      }
      return { calls, other };
    };
    // 부르는 곳의 인자에서 매개변수 이름마다의 값(구조 분해는 객체 글자의 그 속성, 없으면 기본값 — 값이 없으면 null; 인자가 객체 글자가 아니면 이름에 담은 객체 글자의 그 속성,
    // 그것도 아니면 그 속성이 그 인자에서 오므로 인자 전체). 정할 수 없으면 { error }.
    const bindArgs = (owner, names, call, callerFlow) => {
      if (call.arguments.some((argument) => argument.type === "SpreadElement")) return { error: "펼친 인자" };
      const values = new Map();
      let failure = null;
      for (const name of names) {
        let found = false;
        owner.params.forEach((param, index) => {
          if (found) return;
          const pattern = param.type === "AssignmentPattern" ? param.left : param;
          const argument = call.arguments[index] || (param.type === "AssignmentPattern" ? param.right : null);
          if (pattern.type === "Identifier" && pattern.name === name) { values.set(name, argument); found = true; return; }
          if (pattern.type !== "ObjectPattern") return;
          for (const property of pattern.properties) {
            if (property.type === "RestElement") continue;
            const inner = property.value.type === "AssignmentPattern" ? property.value.left : property.value;
            if (inner.type !== "Identifier" || inner.name !== name) continue;
            found = true;
            const key = property.computed ? null : (property.key.name ?? String(property.key.value));
            const fallback = property.value.type === "AssignmentPattern" ? property.value.right : null;
            if (key === null) failure = failure || `계산한 속성 이름(${name})`;
            else if (!argument) values.set(name, fallback);
            else {
              const named = argument.type === "Identifier" ? callerFlow.valuesOf(argument) : null;
              const object = argument.type === "ObjectExpression" ? argument : named?.length === 1 && named[0].type === "ObjectExpression" ? named[0] : null;
              if (!object) { values.set(name, argument); return; }
              const given = object.properties.find((entry) => entry.type === "Property" && !entry.computed && (entry.key.name ?? String(entry.key.value)) === key);
              if (given) values.set(name, given.value);
              else if (object.properties.some((entry) => entry.type === "SpreadElement")) failure = failure || `펼친 객체(${name})`;
              else values.set(name, fallback);
            }
            return;
          }
        });
        if (!found) failure = failure || `매개변수 ${name} 의 꼴`;
      }
      return failure ? { error: failure } : values;
    };
    // 매개변수를 부르는 곳의 인자로 묶은 값 흐름(묶음은 함수마다 — 그 밖의 이름은 그 이름이 든 파일의 흐름으로).
    const makeCtx = (infos, bindings) => {
      const infoOf = (node) => infos.find((each) => each.flow.parents.has(node)) || null;
      const flow = {
        parents: { get: (node) => infoOf(node)?.flow.parents.get(node) ?? null },
        paramOwner: (ref) => infoOf(ref)?.flow.paramOwner(ref) || null,
        declOf: (ref) => infoOf(ref)?.flow.declOf(ref) || null,
        valuesOf: (ref) => {
          if (ref.type === "Identifier") {
            const owner = flow.paramOwner(ref);
            const hit = owner && bindings.find((binding) => binding.owner === owner && binding.values.has(ref.name));
            if (hit) { const value = hit.values.get(ref.name); return value ? [value] : []; }
          }
          return infoOf(ref)?.flow.valuesOf(ref) ?? null;
        },
        carries: (node) => !!infoOf(node)?.flow.carries(node),
      };
      return { flow, infos, bindings, infoOf, taint: new Set(infos.flatMap((each) => [...each.taint])) };
    };
    const throughParams = (valueNode, ctx, label, depth, report) => {
      const open = [];
      const collect = (pieces, level) => {
        for (const piece of pieces) {
          const node = piece.expression;
          if (!node) continue;
          if (node.type === "Identifier") {
            const owner = ctx.flow.paramOwner(node);
            if (owner && !ctx.bindings.some((binding) => binding.owner === owner)) open.push({ ref: node, owner });
          }
          if (level < 8) for (const branch of alternativesOf(node, ctx.flow)) collect(flatPieces(branch, ctx.flow), level + 1);
        }
      };
      collect(flatPieces(valueNode, ctx.flow), 0);
      if (!open.length) return;
      const owner = open[0].owner;
      const ownerInfo = ctx.infoOf(owner);
      const named = ownerInfo && namedOwner(owner, ownerInfo);
      if (!named) { report.anonymous.add(label); return; }
      if (depth >= 5) { report.unresolved.push(`${label}: ${named.name} 다섯 겹 넘게 넘겨 받음`); return; }
      const names = [...new Set(open.filter((item) => item.owner === owner).map((item) => item.ref.name))];
      const again = names.filter((name) => ownerInfo.flow.reassignedParams(owner).has(name));
      if (again.length) { report.unresolved.push(`${label}: ${named.name} 의 매개변수 ${again.join("·")} 를 함수 안에서 다시 넣음`); return; }
      const uses = usesOf(owner, named, ownerInfo, report);
      report.wrappers.add(`${ownerInfo.file}:${named.name}:${owner.start}`);
      for (const where of uses.other) report.unresolved.push(`${label}: ${named.name} 를 부르지 않고 넘김 ${where}`);
      for (const { call, info: callerInfo } of uses.calls) {
        const where = `${callerInfo.file}:${lineAt(callerInfo, call)}`;
        const values = bindArgs(owner, names, call, callerInfo.flow);
        if (values.error) { report.unresolved.push(`${where} → ${label}: ${values.error}`); continue; }
        report.calls += 1;
        const next = makeCtx(ctx.infos.includes(callerInfo) ? ctx.infos : [...ctx.infos, callerInfo], [...ctx.bindings, { owner, values }]);
        const before = requestBeforeDiagnostics(flatPieces(valueNode, next.flow), next.taint, next.flow);
        if (before.length) { const at = next.infoOf(before[0]); report.bad.push(`${where} → ${label} ${at ? at.source.slice(before[0].start, before[0].end).slice(0, 40) : ""}`); }
        throughParams(valueNode, next, `${where} → ${label}`, depth + 1, report);
      }
    };
    const detailSites = (source, file, modules = null, sources = null) => {
      const info = (modules && modules(file)) || analyzeModule(source, file);
      const { ast, flow, taint } = info;
      let sites = 0;
      const bad = [];
      const report = { bad, unresolved: [], anonymous: new Set(), wrappers: new Set(), calls: 0, modules, sources };
      walk(ast, (node) => {
        // V148:C-114: 상세 값이 템플릿이 아니어도(이름·덧셈·join·String — ‘detail: reason’, 줄임 꼴 ‘{ detail }’) 본다(8차 검사는 템플릿 값만 셌다). 구조 분해의 이름은 값이 아니다.
        if (node.type !== "Property" || node.computed || (node.key.name ?? node.key.value) !== "detail" || flow.parents.get(node)?.type === "ObjectPattern") return;
        sites += 1;
        // V148:C-95(Codex 8차 검토): DB 오류 글(safeError) 앞에도 받은 값을 두지 않는다 — 받은 값에 DB 오류 머리(‘Supabase 400: ’)가 들면 가리기가 그 뒤를 DB 본문으로 보아
        // 실제 DB 진단(오류 번호)까지 그 값의 일부로 지운다(7차 검사는 진단 낱말 앞만 보아 ‘id=${받은 값};${safeError(err)}’ 를 지나쳤다).
        const before = requestBeforeDiagnostics(flatPieces(node.value, flow), taint, flow);
        const line = source.slice(0, node.start).split("\n").length;
        if (before.length) bad.push(`${file}:${line} ${source.slice(before[0].start, before[0].end).slice(0, 40)}`);
        throughParams(node.value, makeCtx([info], []), `${file}:${line}`, 0, report);
      });
      const found = bad.length;
      bad.push(...report.unresolved);
      return { sites, bad, found, unresolved: report.unresolved.length, wrappers: report.wrappers.size, calls: report.calls, anonymous: report.anonymous.size };
    };
    // V148:C-122(Codex 10차 검토): 상세를 쓰는 파일은 ‘detail’ 낱말로 고른다(줄임 꼴 ‘{ detail }’ 만 쓰는 파일도) — 9차 검사는 ‘detail:’ 글자가 있는 파일만 골라 줄임 꼴만
    // 쓰는 모듈을 보지 않았다(대조 사례는 detailSites 를 바로 불러 그 고르기를 거치지 않았다 — 이제 대조도 이 고르기를 거친다).
    const writesDetail = (source) => /\bdetail\b/.test(source);
    // 대조 결과 = 잡은 곳 수와 따라가지 못한 곳 수(V148:C-135 — 잡음은 앞의 것, 통과는 둘 다 0).
    const viaSelection = (code) => { if (!writesDetail(code)) return { found: 0, unresolved: 0 }; const { found, unresolved } = detailSites(code, "대조"); return { found, unresolved }; };
    // V148:C-135: 여러 모듈 대조 — 작은 모듈 묶음에서 래퍼가 든 모듈을 본다.
    const viaModules = (files, entry) => {
      const sources = new Map(Object.entries(files));
      if (!writesDetail(sources.get(entry))) return { found: 0, unresolved: 0 };
      const { found, unresolved } = detailSites(sources.get(entry), entry, moduleInfoFor(sources), sources);
      return { found, unresolved };
    };
    let sites = 0, files = 0, wrappers = 0, calls = 0, anonymous = 0;
    const bad = [];
    for (const [file, source] of MODULE_SOURCES) {
      if (!writesDetail(source)) continue;
      files += 1;
      const found = detailSites(source, file, moduleInfo, MODULE_SOURCES);
      sites += found.sites;
      wrappers += found.wrappers;
      calls += found.calls;
      anonymous += found.anonymous;
      bad.push(...found.bad);
    }
    const caught = [
      'function f(url) { const oauthError = String(url.searchParams.get("error") || ""); rememberOpsEvent({ detail: `error=${oauthError.slice(0, 80)};trace=${traceId}` }); }',
      'function g(request) { rememberOpsEvent({ detail: `ua=${request.headers.get("user-agent")}; latency_ms=${ms}` }); }',
      'function h(request) { const raw = getCookie(request, "x"); const cut = raw.slice(0, 9); rememberOpsEvent({ detail: `${cut};stage=${stage}` }); }',
      // V148:C-95: DB 오류 글 앞의 받은 값(진단 낱말 없이도)
      'function m(request, err) { const id = request.headers.get("x-request-id"); rememberOpsEvent({ detail: `id=${id};${safeError(err)}` }); }',
      'function n(url, err) { rememberOpsEvent({ detail: `q=${String(url.searchParams.get("q") || "").slice(0, 20)} ${safeError(err)}` }); }',
      // V148:C-105: 같은 보간식 안의 덧셈·배열 join·조건식 갈래·진단 글자
      'function q(request, err) { const id = request.headers.get("x-request-id"); rememberOpsEvent({ detail: `id=${id + ";" + safeError(err)}` }); }',
      'function r(url, err) { const q = url.searchParams.get("q"); rememberOpsEvent({ detail: `${[q, safeError(err)].join(" ")}` }); }',
      'function s(url, err) { rememberOpsEvent({ detail: `${ok ? url.searchParams.get("q") + ";" + safeError(err) : "-"}` }); }',
      'function u(request) { const ua = request.headers.get("user-agent"); rememberOpsEvent({ detail: `${ua + ";trace=" + traceId}` }); }',
      'function w(url, err) { const q = url.searchParams.get("q"); rememberOpsEvent({ detail: `${String(q + " " + safeError(err)).slice(0, 300)}` }); }',
      // V148:C-114: 이름에 담은 DB 오류 글·이름에 담은 상세 값·이름에 담은 진단 글·갈래 안의 진단·값이 둘인 이름
      'function y(request, err) { const id = request.headers.get("x-request-id"); const msg = safeError(err); rememberOpsEvent({ detail: `id=${id};${msg}` }); }',
      'function z(url) { const q = url.searchParams.get("q"); const d = `q=${q};trace=${traceId}`; rememberOpsEvent({ detail: d }); }',
      'function z2(url) { const q = url.searchParams.get("q"); const tail = `;trace=${traceId}`; rememberOpsEvent({ detail: `${q}${tail}` }); }',
      'function z3(url) { const q = url.searchParams.get("q"); rememberOpsEvent({ detail: `${q}${ok ? ";stage=" + stage : ""}` }); }',
      'function z4(url, err) { const q = url.searchParams.get("q"); let detail = "-"; if (err) detail = `${q};${safeError(err)}`; rememberOpsEvent({ detail }); }',
      // V148:C-120~C-123·C-127(Codex 10차 검토): 바꿀 글·바꿀 함수·채울 글로 들어간 받은 값, 이름에 담은 조건식 하나의 갈래, 줄임 꼴만 쓰는 모듈(‘detail:’ 글자 없음),
      // 이름에 담은 배열·거른 배열의 join·이름에 담은 구분자, 같은 이름을 두 번 쓴 진단 글.
      'function c1(request) { const q = request.headers.get("x-request-id"); rememberOpsEvent({ detail: "X".replace("X", q) + ";trace=" + traceId }); }',
      'function c2(request) { const q = request.headers.get("x-request-id"); rememberOpsEvent({ detail: "X".replace("X", () => q) + ";trace=" + traceId }); }',
      'function c3(request) { const q = request.headers.get("x-request-id"); rememberOpsEvent({ detail: "-".padStart(4, q) + ";trace=" + traceId }); }',
      'function c4(url) { const q = url.searchParams.get("q"); const tail = ok ? ";stage=" + stage : ""; rememberOpsEvent({ detail: q + tail }); }',
      'function c5(url) { const q = url.searchParams.get("q"); const detail = q + ";trace=" + traceId; rememberOpsEvent({ detail }); }',
      'function c6(url) { const q = url.searchParams.get("q"); const parts = [q, ";stage=", stage]; rememberOpsEvent({ detail: parts.join("") }); }',
      'function c7(url) { const q = url.searchParams.get("q"); const sep = ";stage="; rememberOpsEvent({ detail: [q, stage].join(sep) }); }',
      'function c8(url) { const q = url.searchParams.get("q"); rememberOpsEvent({ detail: [q, ";trace=", traceId].filter(Boolean).join("") }); }',
      'function c9(url) { const q = url.searchParams.get("q"); const tail = ";trace="; rememberOpsEvent({ detail: tail + q + tail + traceId }); }',
      // V148:C-135: 상세를 매개변수로 받는 래퍼 — 부르는 곳의 받은 값(줄임 꼴·DB 오류 글 앞의 매개변수·구조 분해·두 겹·함수 선언).
      'function c10(request) { const report = (detail) => rememberOpsEvent({ detail }); report(request.headers.get("x-request-id") + ";trace=" + traceId); }',
      'function c11(url, err) { const fail = (source) => rememberOpsEvent({ detail: `${source}:${safeError(err)}` }); fail(url.searchParams.get("q")); }',
      'function c12(url, err) { const join = ({ source = "command" } = {}) => rememberOpsEvent({ detail: `${source}:${safeError(err)}` }); join({ source: url.searchParams.get("q") }); }',
      'function c13(url, err) { const fail = (source) => rememberOpsEvent({ detail: `${source}:${safeError(err)}` }); const later = (why) => fail(why); later(url.searchParams.get("q")); }',
      'function logFailC14(code, error) { rememberOpsEvent({ detail: `${code}: ${safeError(error)}` }); } function c14(url, err) { logFailC14(url.searchParams.get("q"), err); }',
      'export function logFailC14b(code, error) { rememberOpsEvent({ detail: `${code}: ${safeError(error)}` }); } function c14b(url, err) { logFailC14b(url.searchParams.get("q"), err); }',
    ].map(viaSelection);
    // V148:C-135: 바꿔 내보낸 래퍼를 다른 모듈이 받은 값으로 부르기(여러 모듈 대조).
    const WRAP_MODULE_V135 = 'function wrapLogV135(code, error) { rememberOpsEvent({ detail: `${code}: ${safeError(error)}` }); }\nexport { wrapLogV135 as logFailureV135 };';
    const crossCaught = [
      viaModules({ "a/wrap.js": WRAP_MODULE_V135, "b/use.js": 'import { logFailureV135 } from "../a/wrap.js";\nexport function handle(url, err) { logFailureV135(url.searchParams.get("q"), err); }' }, "a/wrap.js"),
    ];
    // V148:C-135: 따라가지 못하는 꼴은 떨어뜨린다 — 부르지 않고 넘긴 래퍼, 함수 안에서 다시 넣은 매개변수, 이름 공간 가져오기·모두 다시 내보내기·동적 가져오기·기본 내보내기.
    const unresolvedCases = [
      ...['function c15(url) { const report = (detail) => rememberOpsEvent({ detail }); [url.searchParams.get("q")].forEach(report); }',
        'function c16(url) { const report = (detail) => { detail = String(detail).slice(0, 80); rememberOpsEvent({ detail }); }; report("fixed"); }',
        'const report = (detail) => rememberOpsEvent({ detail });\nexport default report;\nreport("fixed");',
      ].map(viaSelection),
      viaModules({ "a/wrap.js": WRAP_MODULE_V135, "b/use.js": 'import * as wrap from "../a/wrap.js";\nexport function handle(err) { wrap.logFailureV135("fixed", err); }' }, "a/wrap.js"),
      viaModules({ "a/wrap.js": WRAP_MODULE_V135, "c/again.js": 'export * from "../a/wrap.js";' }, "a/wrap.js"),
      viaModules({ "a/wrap.js": WRAP_MODULE_V135, "b/use.js": 'export async function handle(err) { const { logFailureV135 } = await import("../a/wrap.js"); logFailureV135("fixed", err); }' }, "a/wrap.js"),
    ];
    const passed = [
      'function f(url) { const oauthError = String(url.searchParams.get("error") || ""); rememberOpsEvent({ detail: `trace=${traceId};error=${nameOf(oauthError)}` }); }',
      'function h(stage) { rememberOpsEvent({ detail: `${stage};trace=${traceId}` }); }',
      'function k(url) { const code = url.searchParams.get("code"); rememberOpsEvent({ detail: `code=${code ? "set" : "missing"};len=${code.length};trace=${traceId}` }); }',
      'function p(stage, err) { rememberOpsEvent({ detail: `stage=${stage};trace=${traceId};${safeError(err)}` }); }',
      'function v(stage, err) { rememberOpsEvent({ detail: `${stage + ";" + safeError(err)}` }); }',
      'function x(url, err) { const q = url.searchParams.get("q"); rememberOpsEvent({ detail: `trace=${traceId};q=${q ? "set" : "none"};${safeError(err)}` }); }',
      // V148:C-114: 글을 싣지 않는 DB 오류 값(불리언)은 DB 오류 글이 아니고(8차 검사는 잡았다), 안쪽 블록의 같은 이름은 바깥 이름의 값이 아니다.
      'function y2(url, err) { const q = url.searchParams.get("q"); rememberOpsEvent({ detail: `q=${q};failed=${Boolean(safeError(err))}` }); }',
      'function y3(url, err) { const msg = "x"; { const msg = safeError(err); } rememberOpsEvent({ detail: `q=${url.searchParams.get("q")};${msg}` }); }',
      // V148:C-120·C-123·C-127: 정해 둔 바꿀 글, 진단 뒤의 받은 값(이름에 담은 구분자·같은 이름을 두 번 쓴 진단 글), 거른 배열에서 진단이 앞.
      'function p2(url) { const q = url.searchParams.get("q"); rememberOpsEvent({ detail: `trace=${traceId};q=X`.replace("X", "-") + q }); }',
      'function p3(url) { const q = url.searchParams.get("q"); const sep = ";q="; rememberOpsEvent({ detail: ["trace=" + traceId, q].join(sep) }); }',
      'function p4(url) { const q = url.searchParams.get("q"); const tail = ";trace="; rememberOpsEvent({ detail: tail + traceId + tail + "x;q=" + q }); }',
      'function p5(url) { const q = url.searchParams.get("q"); rememberOpsEvent({ detail: [`trace=${traceId}`, q].filter(Boolean).join(";") }); }',
      // V148:C-135: 래퍼를 정해 둔 값으로 부르기, 진단 뒤에 매개변수를 둔 래퍼, 다른 함수의 같은 이름 래퍼(그 래퍼는 받은 값으로 부르지 않는다).
      'function p6(url, err) { const fail = (source) => rememberOpsEvent({ detail: `${source}:${safeError(err)}` }); fail("command"); fail(url.searchParams.get("q") ? "set" : "none"); }',
      'function p7(url) { const report = (detail) => rememberOpsEvent({ detail: `trace=${traceId};${detail}` }); report(url.searchParams.get("q")); }',
      'function p8a(url) { const report = (detail) => rememberOpsEvent({ detail: `trace=${traceId};${detail}` }); report(url.searchParams.get("q")); } function p8b(err) { const report = (detail) => rememberOpsEvent({ detail: `${detail}:${safeError(err)}` }); report("fixed"); }',
    ].map(viaSelection);
    // V148:C-135: 바꿔 내보낸 래퍼를 다른 모듈이 정해 둔 값으로 부르기.
    const crossPassed = [
      viaModules({ "a/wrap.js": WRAP_MODULE_V135, "b/use.js": 'import { logFailureV135 } from "../a/wrap.js";\nexport function handle(err) { logFailureV135("refund_link_failed", err); }' }, "a/wrap.js"),
    ];
    const caughtAll = [...caught, ...crossCaught], passedAll = [...passed, ...crossPassed];
    t.ok(!bad.length && files >= 10 && sites >= 40 && wrappers >= 5 && calls >= 20 && caughtAll.every((r) => r.found > 0) && unresolvedCases.every((r) => r.unresolved > 0)
      && passedAll.every((r) => r.found === 0 && r.unresolved === 0),
      `6-l C-79·C-95·C-114·C-120~C-123·C-127·C-135 사건 상세 값 ${sites}곳(${files}개 파일 — ‘detail’ 낱말로 고름(줄임 꼴만 쓰는 파일도), 이름에 담은 값·진단 글·DB 오류 글은 그 값까지(같은 이름을 두 번 써도 두 번), 갈래 안의 진단도, 바꿀 글·채울 글·이름에 담은 배열과 구분자의 join 도, 매개변수로 받은 상세는 부르는 곳의 인자로 — 이름 붙은 함수 ${wrappers}개·부르는 곳 ${calls}곳, 이름 없는 함수의 매개변수 ${anonymous}곳은 따라가지 않음)에서 요청에서 받은 값 뒤에 Worker 진단·DB 오류 글이 오는 곳 없음 (${bad.join(", ") || "없음"}) · 대조: 받은 값 뒤의 진단 ${caughtAll.length}가지 모두 잡음(${caughtAll.map((r) => r.found).join("·")}), 따라가지 못하는 꼴 ${unresolvedCases.length}가지(부르지 않고 넘긴 래퍼·다시 넣은 매개변수·기본 내보내기·이름 공간 가져오기·모두 다시 내보내기·동적 가져오기)는 떨어뜨림(${unresolvedCases.map((r) => r.unresolved).join("·")}), 진단 뒤의 받은 값·정해 둔 값 뒤의 진단 ${passedAll.length}가지는 통과`);
  }

  // C-50: 정해 둔 raise 이름표(OPS_DB_RAISE_NAMES_V229148) = 저장소 SQL 의 ‘raise exception '이름'’ 이름(영문 소문자·숫자·밑줄) 모두 + 정해 둔 영문 문장 둘 —
  // 표의 이름은 모두 그대로 남고(가리기와 대조), 표 밖의 같은 꼴 이름은 빠진다.
  {
    const telemetry = parseAcorn(readFileSync(new URL("../src/modules/runtime/ops-telemetry.js", import.meta.url), "utf8"), { ecmaVersion: "latest", sourceType: "module" });
    let listed = [];
    const find = (node) => {
      if (!node || typeof node.type !== "string") return;
      if (node.type === "VariableDeclarator" && node.id?.name === "OPS_DB_RAISE_NAMES_V229148") listed = (node.init?.arguments?.[0]?.elements || []).map((element) => element?.value);
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(find);
        else if (value && typeof value === "object" && typeof value.type === "string") find(value);
      }
    };
    find(telemetry);
    // V22.9.148(Codex 6차 검토 — V148:C-72): SQL 파일은 git 이 아는 것(git ls-files)만 읽는다 — 5차 검사는 작업 폴더를 걸어 커밋되지 않은 SQL 의 이름까지 표에
    // 맞춰 보았다(그 파일 없이 받은 클론의 검사와 다르다). git 목록을 읽지 못하면 떨어진다(걷기로 바꾸지 않는다). 저장소 SQL 은 raise 의 기본 번호(P0001)만 쓴다
    // — errcode 를 정하는 SQL 이 없다(관제의 오류 번호 표 V148:C-62 의 전제).
    // V22.9.148(Codex 7차 검토 — V148:C-80): git 이 없는 배포 묶음(압축 해제본 — 하네스도 git 공백 검사만 건너뛴다)에서는 하네스가 대조하는 배포 묶음 목록
    // (.codex/scripts/verify-repository.mjs 가 이름을 정한 BUNDLE_FILE_CHECKSUMS_*.sha256)의 SQL 만, 해시가 같을 때 읽는다. 그 목록에는 git 의 SQL 중 다섯이
    // 없어(옛 schema_v22_6_8·v22_7_0·v22_7_1·점검 SQL·RPC 서명 추정본) 이름이 다 나오지 않으므로, 이름표는 git 이 아는 SQL 로 확인한 이름표의 해시
    // (RAISE_NAMES_SHA256 — 정렬해 줄 바꿈으로 이은 글)와 견주고 묶음 SQL 의 이름은 표에 모두 있는지만 본다. git 폴더(.git)가 있는데 git 이 목록을 주지
    // 못하면 그대로 떨어진다(묶음 목록으로 바꾸지 않는다). git 폴더에서는 이름표가 그 해시와도 같아야 해(SQL 이름이 바뀌면 해시도 함께 고친다) 묶음 쪽 대조가 낡지 않는다.
    // V22.9.175: 식별 링크 함수 둘의 SQL(migrations/V22_9_175_IDENTITY_LINKS_RPC_*_REVIEW_ONLY.sql)의 이름 열하나를 더해(104 → 115개) 해시를 고쳤다.
    const RAISE_NAMES_SHA256 = "37ddd7b55cd43f1e9577f9ecb7c40a809f2c2fa3246bff715dbe07365e23b104";
    // V22.9.148(Codex 8차 검토 — V148:C-92): 배포 묶음 목록이 싣는 SQL 경로 목록(정렬해 줄 바꿈으로 이은 글 — 지금 22개)의 해시. 남은 파일의 해시와 이름표의 해시만으로는
    // 목록에서 빠진 SQL 을 알 수 없었다(7차 검사는 22개 중 하나를 목록에서 빼도 20개 이상이라 지났다). SQL 을 묶음에 더하거나 빼면 이 해시도 함께 고친다.
    // V22.9.175: 묶음에 그 SQL 두 장을 더해(22 → 24개) 해시를 고쳤다.
    const BUNDLE_SQL_PATHS_SHA256 = "47b95350704ca082ff35f2ee306a84b814fa32af3fbe499312a6fa274c09d9d4";
    const sentences = ["attempt key is required", "operation key and owner are required"];
    const harnessSource = readFileSync(new URL("../.codex/scripts/verify-repository.mjs", import.meta.url), "utf8");
    const manifestName = (harnessSource.match(/"(BUNDLE_FILE_CHECKSUMS_V[0-9_]+\.sha256)"/) || [])[1] || "";
    const bundleSql = () => {
      const list = [], bad = [];
      if (!manifestName) return { list, bad: ["(배포 묶음 목록 이름을 하네스에서 찾지 못함)"] };
      for (const line of readFileSync(new URL(`../${manifestName}`, import.meta.url), "utf8").split(/\r?\n/)) {
        const entry = /^([0-9a-f]{64}) {2}\.\/(.+\.sql)$/.exec(line);
        if (!entry) continue;
        let bytes = null;
        try { bytes = readFileSync(new URL(`../${entry[2]}`, import.meta.url)); } catch {}
        if (bytes && createHash("sha256").update(bytes).digest("hex") === entry[1]) list.push(entry[2]);
        else bad.push(entry[2]);
      }
      return { list, bad };
    };
    const namesOf = (list) => {
      const names = new Set(), errcodes = [];
      for (const rel of list) {
        const text = readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
        for (const found of text.matchAll(/raise exception '([^']{1,100})'/gi)) names.add(found[1]);
        if (/errcode/i.test(text)) errcodes.push(rel);
      }
      return { names, errcodes };
    };
    const tableDigest = createHash("sha256").update([...listed].sort().join("\n")).digest("hex");
    const sqlMode = existsSync(new URL("../.git", import.meta.url)) ? "git" : "archive";
    const bundle = bundleSql();
    const bundleRead = namesOf(bundle.list);
    const bundleMissing = [...bundleRead.names].filter((name) => /^[a-z][a-z0-9_]*$/.test(name) && !listed.includes(name));
    // 배포 묶음 쪽 대조(이 폴더에서도 늘 본다 — 압축 해제본에서 쓰는 길): 묶음 SQL 이 해시대로 있고, 그 이름은 표에 모두 있고, 표는 고정한 해시와 같다.
    const bundlePathsDigest = createHash("sha256").update([...bundle.list].sort().join("\n")).digest("hex");
    const archiveOk = !bundle.bad.length && bundle.list.length >= 20 && bundlePathsDigest === BUNDLE_SQL_PATHS_SHA256 && !bundleRead.errcodes.length && !bundleMissing.length && tableDigest === RAISE_NAMES_SHA256;
    let sqlList = [], sqlListError = "";
    if (sqlMode === "git") {
      try {
        sqlList = execFileSync("git", ["ls-files", "-z", "--", "*.sql"], { cwd: fileURLToPath(new URL("../", import.meta.url)), encoding: "utf8" }).split("\0").filter(Boolean);
      } catch (err) { sqlListError = String(err?.message || err).slice(0, 120); }
      if (!sqlListError && !sqlList.length) sqlListError = "git 이 아는 SQL 이 없음";
    } else sqlList = bundle.list;
    const { names: sqlNames, errcodes: sqlErrcodes } = namesOf(sqlList);
    const sqlFiles = sqlList.length;
    const expected = new Set([...[...sqlNames].filter((name) => /^[a-z][a-z0-9_]*$/.test(name)), ...sentences]);
    const missing = [...expected].filter((name) => !listed.includes(name));
    const extra = sqlMode === "git" ? listed.filter((name) => !expected.has(name)) : [];
    const notInGit = sqlMode === "git" ? bundle.list.filter((rel) => !sqlList.includes(rel)) : [];
    const dropped = listed.filter((name) => opsOf(pgText(400, { code: "P0001", message: name })) !== pgText(400, { code: "P0001", message: name }));
    const lookalike = ["clinic_visit", "household_not_foundx", "invalid_month_", "attempt key is required."].filter((name) => opsOf(pgText(400, { code: "P0001", message: name })).includes(name));
    t.ok(!sqlListError && sqlFiles >= 20 && !sqlErrcodes.length && listed.length >= 100 && new Set(listed).size === listed.length && sentences.every((sentence) => listed.includes(sentence))
        && (sqlMode === "archive" || sentences.every((sentence) => sqlNames.has(sentence))) && !missing.length && !extra.length && !notInGit.length && !dropped.length && !lookalike.length && archiveOk,
      `6-j C-50 raise 이름표 ${listed.length}개 = ${sqlMode === "git" ? "git 이 아는" : "배포 묶음 목록의"} SQL ${sqlFiles}개 파일${sqlListError ? `(목록 못 읽음: ${sqlListError})` : ""}의 이름 ${expected.size - sentences.length}개 + 영문 문장 ${sentences.length}개 (표에 없는 SQL 이름 ${missing.join(", ") || "없음"} · SQL 에 없는 표 이름 ${extra.join(", ") || "없음"} · 가려진 표 이름 ${dropped.join(", ") || "없음"} · 남은 표 밖 이름 ${lookalike.join(", ") || "없음"} · errcode 를 정하는 SQL ${sqlErrcodes.join(", ") || "없음"}) · 7차(C-80): 배포 묶음 목록 ${manifestName || "없음"} 의 SQL ${bundle.list.length}개(해시 다름·없음 ${bundle.bad.join(", ") || "없음"} · git 에 없음 ${notInGit.join(", ") || "없음"})의 이름이 표에 모두 있음(${bundleMissing.join(", ") || "빠진 이름 없음"}) · 표 해시 ${tableDigest.slice(0, 12)} = 고정 ${RAISE_NAMES_SHA256.slice(0, 12)} · 8차(C-92): 묶음 SQL 경로 목록 해시 ${bundlePathsDigest.slice(0, 12)} = 고정 ${BUNDLE_SQL_PATHS_SHA256.slice(0, 12)}`);
  }

  // C-58: 목록 줄의 이름 자리는 줄 바꿈(\n)만 넘지 않는다 — 웹에서 만든 분류·구성원 이름 가운데의 U+2028·U+2029·\r 도 이름이다.
  for (const [label, separator] of [["U+2028", " "], ["U+2029", " "], ["\\r", "\r"]]) {
    t.eq(outcome(simple(`📊 이번 주 요약\n가계부: 우리집\n지출: 30,000원 · 1건\n\n• 서버 오류${separator}수리: 30,000원\n1. 서버 오류${separator}대응팀: 30,000원\n• 서버 오류${separator}수리: 30,000원 사용 / 70,000원 남음 · 30%`)), "ok/handled",
      `6-j C-58 요약·예산 목록 줄의 이름 가운데 ${label} 이 있어도 그 줄은 뺀다(앞 고침 error)`);
  }

  // C-63(Codex 6차 검토): 기록 줄 꼴(‘… / 5,000원 / …’·번호 붙은 줄)은 이제 글로 가리지 않는다. 5차 고침의 꼴 규칙(번호 붙은 줄 C-53·앞뒤 줄로 알아보는
  // 번호 없는 줄 C-60·‘ / 금액 / ’ 줄)은 이름에 그 꼴이 든 되묻기(가계부 만들기의 이름 확인 — guided-flows.js)의 봇 말까지 줄째 빼 되묻기를 ok 로 셌다.
  const ROW_ROOM = { userRequest: { chat: { id: "room-v229148-r6-rows", type: "botGroupKey", properties: { botGroupKey: "room-v229148-r6-rows" } }, user: { id: "u-v229148-r6-rows", properties: { botUserKey: "u-v229148-r6-rows" } } } };
  const ROW_DIRECT = { userRequest: { user: { id: "u-v229148-r6-rows", properties: { botUserKey: "u-v229148-r6-rows" } } } };
  // 1:1·단톡방 답을 보내는 꼴 그대로(response-builders.js kakaoGroupCompatibleResponse — 단톡방은 봇 부르기를 넣고 바로답을 단추로 바꾼다).
  const respond = async (payload, text, quick = []) => (await kakaoGroupCompatibleResponse(kakaoText(text, quick.length ? quick : null), payload, BASE)).text();
  {
    const confirmTail = "으로 만들려면 “응” 또는 “만들어줘”라고 입력해 주세요. 이름을 바꾸려면 “아니”라고 입력해 주세요.";
    const guided = readFileSync(new URL("../src/modules/kakao/guided-flows.js", import.meta.url), "utf8");
    const confirmQuick = ["이 이름으로 만들기", "이름 다시 입력", "종류 다시 선택", "취소"];
    const named = ["모임", "모임’ 01번 - “점심 / 5원 / 카드” ‘팀", "모임’ 점심 / 5원 / 카드 ‘팀", "01번 - 점심 / 5,000원 / 카드 / 식비", "점심 / 5,000원 / 카드"].map((name) => outcome(simple(`‘${name}’${confirmTail}`, confirmQuick)));
    // V22.9.185: 이름 뒤 조사를 받침으로 고른다(josa) — 뒤 글은 그대로다.
    t.ok(guided.includes(`‘\${name}’\${josa(name, "으로로")}${confirmTail.replace("으로", "")}`) && named.every((read) => read === "clarify/guided_clarification"),
      `6-k C-63 기록 줄 꼴이 든 가계부 이름의 이름 확인 답도 되묻기 그대로(guided-flows.js 의 글 그대로 — ${named.join(" · ")}; 5차 고침은 ok)`);
  }
  for (const echoed of ["01번 - 점심 / 5,000원 / 카드 / 식비", "점심 01번 - 점심 / 5,000원 / 카드 / 식비", "점심 / 5,000원 / 카드 / 식비"]) {
    t.eq(outcome(simple(`⚠️ '${echoed}' 입력을 이해하지 못했어요.`)), "fallback/generic_fallback", `6-k C-45 따옴표로 되풀이한 기록 꼴(${echoed})이 든 못 알아들음 답은 그대로 fallback`);
  }
  // C-64: 기록 줄이 든 답은 만든 곳의 표시로 센다 — 웹에서 고친 메모에 줄 바꿈이 든 기록(‘서버 오류 수리⏎부품’)의 삭제 답(edit-session-v4.js
  // kakaoEditDeletedTextV4)도 1:1·단톡방 모두 표지가 찾아져 ok(5차 고침은 둘째 줄의 기록 꼴만 알아보아 첫 줄 ‘서버 오류 수리’ 를 봇 말로 읽어 error).
  {
    const row = { memo: "서버 오류 수리\n부품", amount: 5000, payment_method: "카드", category: "식비", type: "expense", transaction_date: "2026-11-27" };
    const reads = [];
    for (const seq of [1, 0]) {
      const deleted = kakaoEditDeletedTextV4(row, seq);
      const mark = markOf("handled", deleted);
      const direct = nluOutcomeFromKakaoResponse(await respond(ROW_DIRECT, deleted), mark, { room: false });
      const room = nluOutcomeFromKakaoResponse(await respond(ROW_ROOM, deleted), mark, { room: true });
      reads.push({ seq, ok: direct.marked === true && room.marked === true && `${direct.result}/${direct.reason}` === "ok/handled" && `${room.result}/${room.reason}` === "ok/handled", text: outcome(simple(deleted)) });
    }
    t.ok(reads.every((read) => read.ok), `6-k C-64 여러 줄 메모 기록의 삭제 답(번호 있음·없음)은 표시로 ok — 1:1·단톡방 모두 표지를 찾는다 (표시 없이 글로 읽으면 ${reads.map((read) => read.text).join(" · ")})`);
  }
  // C-64(Codex 6차 검토 — 기록 줄을 내는 곳 모두): 기록 줄(kakaoRowLabel ‘01번 - 메모 / 5,000원 / 결제수단 / 분류’·kakaoEditRecordLineV4 ‘기록: 메모 / 5,000원 /
  // 날짜’ — 사용자가 정한 메모·결제수단·분류)이 든 답은 나가는 곳마다 만든 곳이 결과를 적어야 한다. 소스에서 기록 줄이 가는 길을 따라간다(답 글 조립 → 그 글을
  // 돌려주는 함수 → 부르는 곳(src/modules 어디든), 상수 → 쓰는 곳, 결과 객체의 reply·ambiguousText·originalLabel → 그 값을 읽는 곳). 닿는 곳은 넷 가운데 하나여야
  // 한다: kakaoEditRowReplyV229148(env, 결과, 글, 바로답)·sendKakaoEditReplyV4(…, 글, 다음 창, { nlu: 결과 })·고치기 결과 객체 { reply: 글, nextSession, nlu: 결과 }
  // (받는 곳은 nlu 를 그대로 넘긴다)·저장 답 kakaoSavedReplyV229148. 그 밖(kakaoText 등)에 닿으면 떨어진다. 닿는 곳은 아래 표(파일:함수:길:결과:바로답 → 곳 수)와
  // 같아야 한다. 곳마다 소스 그대로(보간식은 정해 둔 값, 기록 줄 자리는 실제 kakaoRowLabel·kakaoEditRecordLineV4, 같은 조건식은 같은 갈래, 함수·상수는 펼친다 —
  // 배열의 join 은 빈 원소도 줄로 남기고 filter(Boolean) 뒤에만 뺀다) 답 글을 만들고, 실제 바로답(다음 창이 ‘choose_record_or_edit’ 이면 [선택한 기록 보기][취소]
  // — sendKakaoEditReplyV4)과 함께 (가) 중립 기록 답을 표시 없이 글로 읽은 판정이 표의 결과와 같고(결과를 적어도 관제 분류는 예전과 같다 — 1:1·단톡방, 수정 창
  // 닫기 실패 줄·같은 답 되풀이 안내가 붙어도. V148:C-67 — 5차 검사는 바로답 없이 만든 답을 기준으로 삼아 되묻기 답 ‘…을 새로 기록할까요?’ + [선택한 기록
  // 보기][취소] 를 ok 로 보았다), (나) 메모·결제수단·분류에 따옴표·판정 낱말·줄 바꿈·명령 꼴이 든 기록 답도 만든 곳이 적은 표시로 그 결과가
  // 되는지(표지가 답에서 찾아진다 — 1:1·단톡방) 본다. 곳마다 대조한 수가 0 이면 떨어진다(V148:C-66 — 5차 검사는 전체 수만 보아 한 곳의 비교가 0 이어도 지났다).
  {
    const SINKS = new Map([
      ["kakao/edit-flow-v4.js:applyKakaoEditFieldV4:result:handled:-", 2], // 이미 그 구분·바꾼 뒤의 기록 줄(kakaoEditRecordLineV4)
      ["kakao/edit-flow-v4.js:applyKakaoEditFieldV4:result:handled:choose", 2], // 그사이 바뀐 기록 — [선택한 기록 보기][취소]
      ["kakao/edit-flow-v4.js:kakaoEditAmbiguousRecordResultV229131:result:flow_question:choose", 1], // ‘…을 새로 기록할까요?’ — 세션의 originalLabel
      ["kakao/edit-flow-v4.js:processKakaoEditResultV4:send:handled:-", 1], // 수정 창의 삭제 성공(실패는 아래 결과 객체 — V148:C-73)
      // V22.9.181 ④: 창을 연 뒤 바뀐 기록은 지우지 않고 지금 기록 줄을 보인다 — [선택한 기록 보기][취소](고치기의 ‘그사이 바뀐 기록’ 과 같은 처리함).
      ["kakao/edit-flow-v4.js:processKakaoEditResultV4:send:handled:choose", 1],
      ["kakao/edit-flow-v4.js:handleKakaoEditSessionMessageV4:send:handled:-", 1], // 선택한 기록 보기의 수정 창
      ["kakao/edit-flow-v4.js:startKakaoEditFlowV4:row:handled:-", 1], // 번호를 정하지 못한 기록
      ["kakao/edit-flow-v4.js:startKakaoEditFlowV4:send:handled:-", 1], // 수정 창
      // V22.9.162 ③: 기타지출 저장 답의 분류 단추 글(1:1 ‘12월 5일 수정 01번 포케 분류 외식’·단톡방 ‘01번 포케 분류 외식’)이 같은 해석기로 번호의 기록을 찾는다 — 고르는
      // 답 하나와, 이미 단추의 분류일 때의 답(그 번호의 기록 줄 + ‘이미 ‘외식’ 분류예요 …’ — 저장 0, 처리함) 하나가 더해졌다. Codex 처음 검토(P2): 그 번호 기록이 단추가
      // 가리키던 기록이 아닐 때의 두 답(낱말이 다름 = ‘번호가 바뀌었어요 …’ · 낱말은 같지만 이미 다른 분류 = ‘지금 ‘…’ 분류라 바꾸지 않았어요 …’)은 다시 확인해 달라는
      // 되묻기(edit_target_changed = clarify) — 글 판정은 처리함(아래 TEXT_BEFORE)이라 표시가 결과를 바로잡는다.
      ["kakao/edit-flow-v4.js:handleKakaoEditCommandV4:row:handled:-", 11], // 오늘기록·복구(같은 기록·성공)·삭제(고르기·성공)·수정(고르기·그대로·다른 기록)·지출자(고르기)·분류 단추(고르기·이미 그 분류)
      // Codex 재검토(N8 P2): 단추의 분류가 지금 가계부 분류 목록에 없으면(지운 사용자 분류) 되묻기 하나가, 목록을 읽지 못하면 오류(read_failed — 바꾸지 않음) 하나가
      // 더해졌다. (N4 P1): 잠금 안의 조건부 분류 쓰기가 0행이면 다시 읽은 기록으로 알리는 결과 객체(kakaoGuardedCategoryChangedResultV229162 — 이미 그 분류 = 처리함,
      // 지금 다른 분류·그사이 다른 칸이 바뀜 = 되묻기)를 돌려준다.
      // 이 판 또는 뒤 판: 단톡방 분류 단추의 첫 걸음 글(‘01번 모모 분류’)이 어긋나면(이미 다른 분류·낱말 다름·없는 번호) 되묻기 둘(edit_target_changed = clarify)이,
      // 맞으면 분류 단계를 여는 수정 창 답(openKakaoCategoryStepV229165 — 기록 줄 + 분류 이름 단추, 처리함) 하나가 더해졌다(validate-v229165-kakao-fixes).
      ["kakao/edit-flow-v4.js:handleKakaoEditCommandV4:row:edit_target_changed:-", 5], // 분류 단추 — 번호가 바뀜·이미 다른 분류·지운 분류(N8) + 첫 걸음 — 이미 다른 분류·번호가 바뀜
      // V22.9.186: ‘방금 점심 8000 수정’ 이 바로 앞 기록과 맞지 않을 때(그 기록 줄)와 같은 이름이 여럿이거나 오늘 것이 아닐 때(그 기록 줄들) — 바꾸지 않고 번호로 고르게 한다(처리함).
      ["kakao/edit-flow-v4.js:kakaoLatestNamedChoiceV229186:row:handled:?", 2],
      ["kakao/edit-flow-v4.js:openKakaoCategoryStepV229165:send:handled:-", 1], // 분류 단추 첫 걸음 — 그 기록의 분류 단계(수정 창)
      // 이 판 또는 뒤 판(V22.9.165 재검토 R2-K1): 분류 단계 단추가 번호는 같지만 다른 카드의 것이면 지금 고르는 기록 줄을 보여 주는 알림(바꾸지 않음, 처리함) 하나.
      ["kakao/edit-flow-v4.js:handleKakaoEditSessionMessageV4:row:handled:?", 1],
      ["kakao/edit-flow-v4.js:handleKakaoEditCommandV4:row:read_failed:-", 1], // 분류 단추 — 분류 목록을 읽지 못함(N8)
      ["kakao/edit-flow-v4.js:kakaoGuardedCategoryChangedResultV229162:result:handled:-", 1], // 분류 단추 조건부 쓰기 0행 — 이미 그 분류(N4)
      ["kakao/edit-flow-v4.js:kakaoGuardedCategoryChangedResultV229162:result:edit_target_changed:-", 2], // 분류 단추 조건부 쓰기 0행 — 지금 다른 분류·그사이 바뀜(N4)
      // 복구하지 못한 답(V148:C-77 — 결과를 돌려주는 함수 kakaoRestoreFailedNluV229148 의 두 갈래: 저장소 거절·잠금 겹침 = 저장 실패, 넣었는지 모름 = 결과 모름).
      ["kakao/edit-flow-v4.js:handleKakaoEditCommandV4:row:restore_failed|restore_uncertain:-", 1],
      // 지우지 못한 답(V148:C-73 — 수정 창·삭제 명령 두 곳이 받아 nlu 를 그대로 넘긴다): 다른 사람이 먼저 바꿈 = 처리함, 결과 모름, 저장소 거절(되돌릴 준비 실패는 기록 줄 없음).
      ["kakao/edit-session-v4.js:kakaoEditDeleteFailedReplyV229148:result:handled:-", 1],
      ["kakao/edit-session-v4.js:kakaoEditDeleteFailedReplyV229148:result:delete_uncertain:-", 1],
      ["kakao/edit-session-v4.js:kakaoEditDeleteFailedReplyV229148:result:delete_failed:-", 1],
      ["kakao/transaction-save.js:saveKakaoParsedTransactionsReply:saved:saved:?", 3], // 저장 답(한 건·한 건 요약·한 번에 여러 건 — 여러 건은 V148:C-82 부터 셈)
    ]);
    const ROW_MARK = "\u0002", RECORD_MARK = "\u0003", BULK_MARK = "\u0004", SAVED_MARK = "\u0005"; // kakaoRowLabel·kakaoEditRecordLineV4·저장 답의 여러 건 줄·한 건 줄
    const ROW_MARKS = /[\u0002-\u0005]/;
    const PRODUCER_MARK = { kakaoRowLabel: ROW_MARK, kakaoEditRecordLineV4: RECORD_MARK, kakaoSavedBulkRowLineV229148: BULK_MARK, kakaoSavedRowLineV229148: SAVED_MARK };
    const LIMIT = 24;
    const TYPED_CALLS = new Map([
      ["kakaoEditDayPrefixV4", ["", "11월 20일 "]], ["twoDigitSeq", ["01"]], ["numberWithCommas", ["1,234"]], ["josa", ["을"]],
      ["kakaoRowOwnerSuffixV229135", ["", " (민지)"]], ["kakaoDailyLimitLineV22980", [""]],
      ["kakaoRefundLinkUndoNoteV4", ["", "\n환불 연결이 있었는지 확인하지 못했어요. 연결이 있었다면 함께 풀렸어요."]],
    ]);
    const TYPED_NAMES = new Map([["ownerSuffix", ["", " (민지)"]], ["listCommand", ["오늘 기록 보기"]], ["shown", ["01"]], ["prefix", ["", "11월 20일 "]]]);
    const isMethod = (node, names) => node?.type === "CallExpression" && node.callee.type === "MemberExpression" && !node.callee.computed && names.includes(node.callee.property.name);
    const children = (node) => Object.values(node).flatMap((value) => (Array.isArray(value) ? value : [value])).filter((value) => value && typeof value === "object" && typeof value.type === "string");
    // src/modules 의 모든 파일을 읽어 두고, 이름이 든 파일만 그때 읽어 나눈다(부모·이름 있는 함수·모듈 상수).
    const sources = new Map();
    for (const dirName of readdirSync(new URL("../src/modules/", import.meta.url), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)) {
      for (const name of readdirSync(new URL(`../src/modules/${dirName}/`, import.meta.url)).filter((file) => file.endsWith(".js"))) sources.set(`${dirName}/${name}`, readFileSync(new URL(`../src/modules/${dirName}/${name}`, import.meta.url), "utf8"));
    }
    const program = new Map();
    const recOf = (file) => {
      if (program.has(file)) return program.get(file);
      const source = sources.get(file);
      const ast = parseAcorn(source, { ecmaVersion: "latest", sourceType: "module" });
      const parents = new Map(), functions = new Map(), consts = new Map();
      const index = (node, parent) => { parents.set(node, parent); if (node.type === "FunctionDeclaration" && node.id) functions.set(node.id.name, node); children(node).forEach((child) => index(child, node)); };
      index(ast, null);
      for (const statement of ast.body) if (statement.type === "VariableDeclaration") for (const d of statement.declarations) if (d.id.type === "Identifier" && d.init) consts.set(d.id.name, d.init);
      const rec = { file, source, ast, parents, functions, consts };
      program.set(file, rec);
      return rec;
    };
    const filesWith = (needle) => [...sources].filter(([, source]) => source.includes(needle)).map(([file]) => recOf(file));
    const builderOf = (name) => { for (const rec of filesWith(`function ${name}(`)) if (rec.functions.has(name)) return { rec, fn: rec.functions.get(name) }; return null; };
    const enclosing = (rec, node, types = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]) => { let at = rec.parents.get(node); while (at && !types.includes(at.type)) at = rec.parents.get(at); return at || null; };
    const ownerOf = (rec, node) => enclosing(rec, node, ["FunctionDeclaration"])?.id?.name || "?";
    const lineOf = (rec, node) => `${rec.file}:${rec.source.slice(0, node.start).split("\n").length}`;
    // 함수 안(바깥 함수까지)의 상수 선언: 이름 → 초기값(매개변수는 값 없음 — 모듈 상수를 가린다).
    const localsOf = (rec, node) => {
      const locals = new Map();
      for (let fn = enclosing(rec, node); fn; fn = enclosing(rec, fn)) {
        const look = (child) => { if (child !== fn && ["FunctionDeclaration", "FunctionExpression"].includes(child.type)) return; if (child.type === "VariableDeclarator" && child.id.type === "Identifier" && child.init && !locals.has(child.id.name)) locals.set(child.id.name, child.init); children(child).forEach(look); };
        look(fn.body);
        for (const param of fn.params) if (param.type === "Identifier") locals.set(param.name, locals.get(param.name) ?? null);
      }
      return locals;
    };
    // 글로 이어지는 부모인가(조건식의 조건·&& 의 왼쪽은 글이 아니다 — kakaoText 는 표시 없이 나가는 곳이라 넘지 않는다).
    const textClimb = (parent, child) => {
      if (["TemplateLiteral", "ArrayExpression", "SpreadElement"].includes(parent.type)) return true;
      if (parent.type === "ConditionalExpression") return parent.test !== child;
      if (parent.type === "LogicalExpression") return parent.operator !== "&&" || parent.right === child;
      if (parent.type === "BinaryExpression") return parent.operator === "+";
      if (parent.type === "MemberExpression") return parent.object === child && !parent.computed && ["join", "replace", "trim", "filter", "map", "concat", "slice"].includes(parent.property.name);
      if (parent.type === "ArrowFunctionExpression") return parent.body === child;
      if (parent.type === "CallExpression") return parent.callee === child || (isMethod(parent, ["map"]) && parent.arguments[0] === child);
      return false;
    };
    const literalOf = (node) => (node?.type === "Literal" && typeof node.value === "string" ? node.value : null);
    const propertyOf = (object, key) => (object?.type === "ObjectExpression" ? object.properties.find((p) => p.type === "Property" && !p.computed && (p.key.name ?? p.key.value) === key)?.value : undefined);
    const quickOfNext = (rec, node, at, depth = 0) => {
      if (!node || (node.type === "Literal" && node.value === null)) return "-";
      if (node.type === "ObjectExpression") { const step = literalOf(propertyOf(node, "step")); return step === "choose_record_or_edit" ? "choose" : step ? "-" : "?"; }
      if (node.type === "Identifier" && depth < 3) { const init = localsOf(rec, at).get(node.name); return init ? quickOfNext(rec, init, at, depth + 1) : "?"; }
      return "?";
    };
    // 바로답 원소는 배열 그대로(이름·보낼 말 — kakaoText 가 받는 꼴) 둔다(V148:C-84 — 6차 검사는 이름만 남겨 보낼 말이 다른 단추를 놓쳤다).
    const quickArrayOf = (node) => (node?.type === "ArrayExpression" && node.elements.length && node.elements.every((e) => e?.type === "ArrayExpression" && e.elements.length && e.elements.every((x) => literalOf(x) !== null))
      ? node.elements.map((e) => e.elements.map((x) => literalOf(x))) : null);
    const quickOfArray = (node) => (!node ? "-" : quickArrayOf(node) ? `qr:${json(quickArrayOf(node))}` : "?");
    // 다음 창이 ‘choose_record_or_edit’ 일 때 sendKakaoEditReplyV4 가 붙이는 바로답 — 검사에 적어 두지 않고 그 함수에서 읽는다(V148:C-67). V148:C-84: 그 함수가
    // 저장하는 다음 창(saveKakaoEditSessionV4 의 넷째 인자 — finalNext)의 단계를 보는 조건식이 돌려주는 kakaoText 의 바로답 인자일 때만 읽는다(6차 검사는
    // 함수 안의 아무 ‘.step === …’ 조건식이나 읽어, 앞 창(session.step)을 보게 바꿔 실제 답에서 단추가 빠져도 지났다).
    const chooseQuick = (() => {
      const fn = recOf("kakao/edit-flow-v4.js").functions.get("sendKakaoEditReplyV4");
      if (!fn) return null;
      let saved = null, found = null;
      const findSave = (child) => {
        if (saved) return;
        if (child.type === "CallExpression" && child.callee.type === "Identifier" && child.callee.name === "saveKakaoEditSessionV4" && child.arguments[3]?.type === "Identifier") { saved = child.arguments[3].name; return; }
        children(child).forEach(findSave);
      };
      findSave(fn.body);
      const look = (child) => {
        if (found || !saved) return;
        const call = child.type === "ReturnStatement" ? child.argument : null;
        if (call?.type === "CallExpression" && call.callee.type === "Identifier" && call.callee.name === "kakaoText") {
          const quick = call.arguments[1];
          if (quick?.type === "ConditionalExpression" && quick.test.type === "BinaryExpression" && quick.test.operator === "===" && literalOf(quick.test.right) === "choose_record_or_edit"
            && quick.test.left.type === "MemberExpression" && !quick.test.left.computed && quick.test.left.property.name === "step" && quick.test.left.object.type === "Identifier"
            && quick.test.left.object.name === saved) { found = quickArrayOf(quick.consequent); return; }
        }
        children(child).forEach(look);
      };
      look(fn.body);
      return found;
    })();
    // 결과 이름: 글자 그대로, 또는 결과 이름만 돌려주는 함수(return 이 모두 글자거나 글자의 조건식 — kakaoRestoreFailedNluV229148)를 부른 것 — 갈래 이름을 정렬해
    // ‘|’ 로 잇는다(V148:C-77). 그 밖의 식은 정하지 못한 결과(?)다.
    const kindOf = (rec, node) => {
      const literal = literalOf(node);
      if (literal !== null) return literal;
      if (node?.type !== "CallExpression" || node.callee.type !== "Identifier") return null;
      const builder = builderOf(node.callee.name);
      if (!builder) return null;
      const kinds = [];
      let ok = true;
      const flat = (value) => (value?.type === "ConditionalExpression" ? flat(value.consequent) && flat(value.alternate) : literalOf(value) !== null ? (kinds.push(literalOf(value)), true) : false);
      const look = (child) => {
        if (child !== builder.fn && ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(child.type)) return;
        if (child.type === "ReturnStatement") ok = flat(child.argument) && ok;
        children(child).forEach(look);
      };
      look(builder.fn.body);
      return ok && kinds.length ? [...new Set(kinds)].sort().join("|") : null;
    };
    const QUICK = { "-": [], choose: chooseQuick };
    const sinks = new Map(), lost = [], visitedBuilders = new Set(), visitedNames = new Set();
    // 나가는 곳마다 그곳에 닿는 기록 줄 함수(producers)를 함께 적는다 — 대조가 그 함수의 줄을 한 번도 견주지 않으면 떨어진다(V148:C-93).
    const addSink = (rec, node, type, owner, kind, quick, textNode, producer) => {
      const id = `${rec.file}@${node.start}`;
      if (!sinks.has(id)) sinks.set(id, { rec, node, type, key: `${rec.file}:${owner}:${type}:${kind ?? "?"}:${quick}`, kind, quick, textNode, where: lineOf(rec, node), producers: new Set() });
      sinks.get(id).producers.add(producer);
    };
    const isPattern = (rec, node) => { const parent = rec.parents.get(node); return parent?.type === "Property" && rec.parents.get(parent)?.type === "ObjectPattern"; };
    const isReference = (rec, node) => { const parent = rec.parents.get(node); return !(parent?.type === "MemberExpression" && parent.property === node && !parent.computed) && !(parent?.type === "Property" && parent.key === node && !parent.shorthand) && !(parent?.type === "VariableDeclarator" && parent.id === node) && !isPattern(rec, node); };
    const usesOf = (rec, scope, name) => { const out = []; const look = (child) => { if (child.type === "Identifier" && child.name === name && isReference(rec, child)) out.push(child); children(child).forEach(look); }; look(scope); return out; };
    function follow(rec, node, producer) {
      let top = node, parent = rec.parents.get(top);
      while (parent && textClimb(parent, top)) { top = parent; parent = rec.parents.get(top); }
      const where = lineOf(rec, node), owner = ownerOf(rec, top);
      if (!parent) return lost.push(`${where} 끝`);
      if ((parent.type === "ConditionalExpression" || parent.type === "IfStatement") && parent.test === top) return; // 참·거짓으로만 쓴다
      if (parent.type === "UnaryExpression" && parent.operator === "!") return;
      if (parent.type === "CallExpression" && parent.callee.type === "Identifier") {
        const name = parent.callee.name, at = parent.arguments.indexOf(top);
        if (name === "kakaoEditRowReplyV229148" && at === 2) return addSink(rec, parent, "row", owner, kindOf(rec, parent.arguments[1]), quickOfArray(parent.arguments[3]), parent.arguments[2], producer);
        if (name === "sendKakaoEditReplyV4" && at === 3) return addSink(rec, parent, "send", owner, kindOf(rec, propertyOf(parent.arguments[5], "nlu")), quickOfNext(rec, parent.arguments[4], parent), parent.arguments[3], producer);
        if (name === "kakaoSavedReplyV229148" && at === 1) return addSink(rec, parent, "saved", owner, "saved", "?", parent.arguments[1], producer);
        return lost.push(`${where} → ${name}(…)`);
      }
      if (parent.type === "ReturnStatement") {
        const fn = enclosing(rec, parent);
        if (fn?.type !== "FunctionDeclaration" || !fn.id) return lost.push(`${where} → 이름 없는 함수의 return`);
        if (visitedBuilders.has(`${fn.id.name}\u0000${producer}`)) return;
        visitedBuilders.add(`${fn.id.name}\u0000${producer}`);
        // V148:C-106(Codex 9차 검토): 기록 줄을 돌려주는 함수의 쓰임도 원래 기록 줄 함수처럼 이름 참조를 모두 센다 — 부름은 따라가고, map 에 넘긴 이름은 그 map 의 값을
        // 따라가고, 그 밖(그 함수 선언의 이름·가져오기·내보내기 말고)은 따라가지 못한 쓰임이다. 8차 검사는 ‘wrap(…)’ 부름만 찾아 ‘rows.map(wrap).join("\n")’ 을 표시
        // 없는 kakaoText 로 내도 지났다.
        for (const other of filesWith(fn.id.name)) {
          const look = (child) => {
            if (child.type === "Identifier" && child.name === fn.id.name && isReference(other, child)) {
              const use = other.parents.get(child);
              if (use?.type === "CallExpression" && use.callee === child) follow(other, use, producer);
              else if (use?.type === "CallExpression" && isMethod(use, ["map"]) && use.arguments[0] === child) follow(other, child, producer);
              else if (!(use?.type === "FunctionDeclaration" && use.id === child) && !["ImportSpecifier", "ExportSpecifier"].includes(use?.type)) unresolvedRowUses.push(`${lineOf(other, child)}(${fn.id.name})`);
            }
            children(child).forEach(look);
          };
          look(other.ast);
        }
        return;
      }
      if (parent.type === "VariableDeclarator" && parent.id.type === "Identifier" && parent.init === top) {
        const scope = enclosing(rec, parent) || rec.ast;
        for (const use of usesOf(rec, scope, parent.id.name)) follow(rec, use, producer);
        return;
      }
      if (parent.type === "Property" && parent.value === top && !parent.computed) {
        const key = parent.key.name ?? parent.key.value, object = rec.parents.get(parent);
        if (key === "reply") return addSink(rec, object, "result", owner, kindOf(rec, propertyOf(object, "nlu")), quickOfNext(rec, propertyOf(object, "nextSession"), object), top, producer);
        if (key === "ambiguousText" || key === "originalLabel") {
          if (visitedNames.has(`${key}\u0000${producer}`)) return;
          visitedNames.add(`${key}\u0000${producer}`);
          for (const other of filesWith(key)) {
            const look = (child) => {
              if (child.type === "MemberExpression" && !child.computed && child.property.name === key) follow(other, child, producer);
              if (child.type === "Identifier" && child.name === key && isReference(other, child)) follow(other, child, producer);
              children(child).forEach(look);
            };
            look(other.ast);
          }
          return;
        }
        return lost.push(`${where} → ${key}:`);
      }
      // 배열·글의 길이(.length)는 글이 아니다. 기록 줄이 든 배열에 다른 줄을 더하는 것(.push·.unshift)은 그 배열의 다른 쓰임으로 따라간다.
      if (parent.type === "MemberExpression" && parent.object === top && !parent.computed) {
        if (parent.property.name === "length") return;
        const call = rec.parents.get(parent);
        if (["push", "unshift"].includes(parent.property.name) && call?.type === "CallExpression" && call.callee === parent) return;
      }
      return lost.push(`${where} → ${parent.type}${parent.type === "MemberExpression" && !parent.computed ? `.${parent.property.name}` : ""}`);
    }
    // 기록 줄을 내는 함수(V148:C-82 — 저장 답의 여러 건 줄·번호를 모르는 한 건의 줄도 이름 있는 함수로 옮겨 센다). 카카오 모듈에서 기록 줄 꼴(‘…원 / …’)을 쓰는
    // 글은 이 함수들 안에만 있어야 한다(밖에 새로 쓰면 이 검사가 따라가지 못하니 떨어진다 — 6차 검사는 여러 건 저장 답의 줄을 몰라 그 답을 표시 없이 내도 지났다).
    const ROW_PRODUCERS = ["kakaoRowLabel", "kakaoEditRecordLineV4", "kakaoSavedBulkRowLineV229148", "kakaoSavedRowLineV229148"];
    // V148:C-94(Codex 8차 검토): 함수 이름을 값으로 넘긴 쓰임(‘rows.map(kakaoSavedBulkRowLineV229148)’)도 센다 — 7차 검사는 부름(callee)만 보아 그 줄을 표시 없이 내도
    // 나가는 곳의 수가 그대로였다. map 의 콜백으로 넘긴 것은 그 map 의 값을 따라가고, 그 밖의 값 쓰임(선언·가져오기·내보내기의 이름을 뺀)은 따라가지 못한 쓰임이다.
    let rowCalls = 0;
    const unresolvedRowUses = [];
    // V148:C-111(Codex 9차 검토): map 은 콜백에 (원소, 차례, 배열)을 넘긴다. 둘째 인자를 받는 기록 줄 함수 가운데 평가기가 차례를 그대로 채우는 것은 번호로 쓰는
    // kakaoRowLabel 뿐이다(아래 itemsOf — 첫 원소는 번호 없이, 둘째는 ‘01번’). 둘째 인자를 다른 뜻으로 받는 함수(kakaoSavedRowLineV229148 — 종류 글)를 map 에 이름으로
    // 넘기면 그 줄을 정확히 채울 수 없으니 따라가지 못한 쓰임으로 떨어진다(8차 평가기는 두 원소에 같은 번호·고정한 종류 글 ‘지출’ 을 채웠다).
    const producerParams = new Map(ROW_PRODUCERS.map((name) => [name, filesWith(`function ${name}(`).map((rec) => rec.functions.get(name)?.params.length).find((count) => count !== undefined) ?? -1]));
    for (const rec of new Set(ROW_PRODUCERS.flatMap((name) => filesWith(name)))) {
      const look = (child) => {
        if (child.type === "Identifier" && ROW_PRODUCERS.includes(child.name) && isReference(rec, child)) {
          const parent = rec.parents.get(child);
          if (parent?.type === "CallExpression" && parent.callee === child) { rowCalls += 1; follow(rec, parent, child.name); }
          else if (parent?.type === "CallExpression" && isMethod(parent, ["map"]) && parent.arguments[0] === child) {
            if (producerParams.get(child.name) !== 1 && child.name !== "kakaoRowLabel") unresolvedRowUses.push(`${lineOf(rec, child)}(map 의 차례를 둘째 인자로 받는 ${child.name})`);
            else { rowCalls += 1; follow(rec, child, child.name); }
          }
          else if (!(parent?.type === "FunctionDeclaration" && parent.id === child) && !["ImportSpecifier", "ExportSpecifier"].includes(parent?.type)) unresolvedRowUses.push(lineOf(rec, child));
        }
        children(child).forEach(look);
      };
      look(rec.ast);
    }
    const strayRowLines = [];
    for (const [file, source] of sources) {
      if (!file.startsWith("kakao/") || !source.includes("원 / ")) continue;
      const rec = recOf(file);
      const look = (child) => {
        const text = child.type === "TemplateLiteral" ? child.quasis.map((quasi) => quasi.value.cooked ?? "").join("\u0001") : literalOf(child);
        if (text !== null && text.includes("원 / ") && !ROW_PRODUCERS.includes(enclosing(rec, child, ["FunctionDeclaration"])?.id?.name)) strayRowLines.push(lineOf(rec, child));
        children(child).forEach(look);
      };
      look(rec.ast);
    }
    // 고치기 결과 객체를 받는 곳은 그 객체의 nlu 를 그대로 넘긴다(processKakaoEditResultV4 — applied·result·failed, handleKakaoEditCommandV4 — failed).
    const passThrough = [];
    for (const rec of new Set([...filesWith("sendKakaoEditReplyV4("), ...filesWith("kakaoEditRowReplyV229148(")])) {
      const look = (child) => {
        const sender = child.type === "CallExpression" && child.callee.type === "Identifier" ? { sendKakaoEditReplyV4: [3, (call) => propertyOf(call.arguments[5], "nlu")], kakaoEditRowReplyV229148: [2, (call) => call.arguments[1]] }[child.callee.name] : null;
        if (sender) {
          const bare = (node) => (node?.type === "ChainExpression" ? node.expression : node); // result?.reply 꼴
          const text = bare(child.arguments[sender[0]]);
          const reply = text?.type === "MemberExpression" ? text : text?.type === "LogicalExpression" && bare(text.left).type === "MemberExpression" ? bare(text.left) : null;
          if (reply && !reply.computed && reply.property.name === "reply" && reply.object.type === "Identifier") {
            const nlu = bare(sender[1](child));
            passThrough.push(`${lineOf(rec, child)} ${reply.object.name}.reply → nlu ${nlu?.type === "MemberExpression" && nlu.object.type === "Identifier" && nlu.object.name === reply.object.name && nlu.property.name === "nlu" ? "그대로" : "없음"}`);
          }
        }
        children(child).forEach(look);
      };
      look(rec.ast);
    }
    const census = new Map();
    for (const sink of sinks.values()) census.set(sink.key, (census.get(sink.key) || 0) + 1);
    const tableDiff = [...new Set([...census.keys(), ...SINKS.keys()])].filter((key) => census.get(key) !== SINKS.get(key)).map((key) => `${key} 표 ${SINKS.get(key) ?? 0}·소스 ${census.get(key) ?? 0}`);
    // 소스 그대로 답 글 만들기.
    const ambiguousSources = [];
    for (const rec of filesWith("ambiguousText")) { const look = (child) => { if (child.type === "Property" && !child.computed && (child.key.name ?? child.key.value) === "ambiguousText" && rec.parents.get(child)?.type === "ObjectExpression") ambiguousSources.push({ rec, node: child.value }); children(child).forEach(look); }; look(rec.ast); }
    const plain = (text) => [{ text, seqs: [] }];
    const NONE = [{ text: null, seqs: [] }]; // 펼친 빈 배열(원소 없음)
    // 펼친 변형을 LIMIT 개로 줄인다 — 기록 줄 표시마다 그 표시가 든 첫 변형을 먼저 남기고 나머지를 앞에서부터 채운다(V148:C-93, Codex 8차 검토: 앞에서부터 자르면 뒤
    // 갈래의 줄 — 번호를 모르는 한 건 저장 줄 — 이 답 뒤쪽 갈래가 곱해지며 늘 잘려 그 줄을 한 번도 견주지 않았다). 표시가 든 변형은 곱해도 남으므로 끝까지 남는다.
    // V148:C-115(Codex 9차 고침의 변이로 더 찾음): 답 글의 첫 줄(첫 줄 바꿈 앞). 표지는 첫 줄로 만든다(markKakaoNluOutcomeV229148) — 기록 줄 함수의 줄이 첫 줄에 올 때와
    // 뒤 줄에만 올 때는 다른 대조다.
    const headOf = (text) => { const newline = text.indexOf("\n"); return newline < 0 ? text : text.slice(0, newline); };
    const capVariants = (list) => {
      if (list.length <= LIMIT) return list;
      const keep = new Set();
      // V148:C-115: 표시마다 그 표시가 첫 줄에 든 첫 변형도 남긴다 — 표시가 든 첫 변형만 남기면, 앞 갈래(번호를 알 때의 kakaoRowLabel)가 먼저 곱해져 그 표시가
      // 뒤 줄에만 든 변형이 남고 첫 줄에 든 변형(번호를 모르는 한 건 저장 줄을 답 첫 줄에 둘 때)은 잘린다.
      for (const mark of [ROW_MARK, RECORD_MARK, BULK_MARK, SAVED_MARK]) {
        const index = list.findIndex((variant) => typeof variant.text === "string" && variant.text.includes(mark)); if (index >= 0) keep.add(index);
        const head = list.findIndex((variant) => typeof variant.text === "string" && headOf(variant.text).includes(mark)); if (head >= 0) keep.add(head);
      }
      // V148:C-126(Codex 10차 검토): 아직 줄 바꿈이 없는 변형(첫 줄이 열린 변형 — 뒤에 붙는 기록 줄이 첫 줄이 된다)도 하나는 남긴다. 9차 평가기는 표시가 든 변형만 먼저
      // 남겨, 앞 갈래의 24개가 모두 줄 바꿈으로 끝나고 25번째만 빈 글이면 빈 글을 버려 뒤에 붙는 기록 줄이 첫 줄에 오는 변형을 만들지 못했다(첫 줄 표시 셈도 같은 줄이기에서 구해
      // 빠진 것을 몰랐다).
      const open = list.findIndex((variant) => variant.text === null || (typeof variant.text === "string" && !variant.text.includes("\n"))); if (open >= 0) keep.add(open);
      for (let index = 0; index < list.length && keep.size < LIMIT; index += 1) keep.add(index);
      return [...keep].sort((a, b) => a - b).map((index) => list[index]);
    };
    const join2 = (a, b) => capVariants(a.flatMap((x) => b.map((y) => ({ text: x.text + y.text, seqs: [...x.seqs, ...y.seqs] }))));
    const seqSpec = (node) => (node?.type === "Literal" && typeof node.value === "number" ? node.value
      : node?.type === "BinaryExpression" && node.operator === "+" && node.right?.type === "Literal" && node.right.value === 1 ? 1 : "var");
    // 배열 원소 목록을 sep 으로 잇는다 — 보통 join 은 빈 글 원소도 줄로 남긴다(keepEmpty, 실제 [A, "", B].join("\n") = A⏎⏎B). filter(Boolean) 뒤에만 뺀다.
    // 원소 없음(NONE — 펼친 빈 배열)은 늘 건너뛴다.
    const lines = (items, sep, keepEmpty = true) => {
      let out = [{ text: null, seqs: [] }];
      for (const item of items) {
        out = capVariants(out.flatMap((x) => item.map((y) => (y.text === null || (!keepEmpty && y.text === "") ? x : x.text === null ? y : { text: `${x.text}${sep}${y.text}`, seqs: [...x.seqs, ...y.seqs] }))));
      }
      return out.map((x) => (x.text === null ? { text: "", seqs: [] } : x));
    };
    {
      const many = Array.from({ length: LIMIT }, (_, index) => ({ text: `x${index}`, seqs: [] }));
      const after = join2(join2(join2(many, [{ text: ROW_MARK, seqs: [1] }, { text: SAVED_MARK, seqs: [] }]), [{ text: "a", seqs: [] }, { text: "b", seqs: [] }]), Array.from({ length: 30 }, (_, index) => ({ text: `y${index}`, seqs: [] })));
      t.ok(after.length === LIMIT && after.some((variant) => variant.text.includes(SAVED_MARK)) && after.some((variant) => variant.text.includes(ROW_MARK)),
        `6-l C-93 답 글 평가기가 변형을 ${LIMIT}개로 줄여도 기록 줄 표시마다 그 표시가 든 변형이 남는다(7차 평가기는 앞에서부터 잘라 뒤 갈래의 한 건 저장 줄이 빠졌다) (${after.length}개)`);
      // V148:C-115: 첫 줄 갈래(번호를 알면 kakaoRowLabel, 모르면 저장 줄 함수) × 뒤 줄 LIMIT 개 — 뒤 줄 하나에 저장 줄이 든 경우. 9차 평가기는 저장 줄이 뒤에만 든 변형을
      // 남기고 첫 줄에 든 변형을 모두 잘랐다.
      const tail = Array.from({ length: LIMIT }, (_, index) => ({ text: `\n줄${index}${index === 0 ? SAVED_MARK : ""}`, seqs: [] }));
      const headed = join2([{ text: ROW_MARK, seqs: ["var"] }, { text: SAVED_MARK, seqs: [] }], tail);
      t.ok(headed.length === LIMIT && headed.some((variant) => headOf(variant.text).includes(SAVED_MARK)) && headed.some((variant) => headOf(variant.text).includes(ROW_MARK)),
        `6-l C-115 답 글 평가기가 변형을 ${LIMIT}개로 줄여도 기록 줄 표시마다 그 표시가 첫 줄에 든 변형이 남는다(9차 평가기는 표시가 뒤 줄에만 든 변형을 남기고 첫 줄 갈래의 한 건 저장 줄을 잘랐다) (${headed.length}개 — 첫 줄 표시 ${[ROW_MARK, SAVED_MARK].filter((mark) => headed.some((variant) => headOf(variant.text).includes(mark))).length}/2)`);
    }
    const joinedOf = (items, sep, keepEmpty) => lines(items.map((text) => plain(text)), sep, keepEmpty).map((x) => x.text).join("|");
    t.ok(joinedOf(["A", "", "B"], "\n") === "A\n\nB" && joinedOf(["A", "", "B"], "\n", false) === "A\nB" && joinedOf(["", "B"], "\n") === "\nB",
      `6-k C-68 검사의 답 글 평가기는 join 의 빈 원소를 줄로 남긴다(filter(Boolean) 뒤에만 뺀다 — 5차 평가기는 늘 빼 [A, "", B].join("\\n") 을 A⏎B 로 보았다)`);
    // V148:C-131(Codex 10차 검토): 이름의 값은 그 자리에서 가장 가까운 선언으로 찾는다 — 감싼 블록·switch·for 머리의 let·const(함수 머리의 매개변수·catch 이름은 값 없음).
    // 그런 선언이 없을 때만 함수 안의 선언(localsOf — var 등)·모듈 상수. 9차 평가기는 함수 안에서 처음 찾은 같은 이름(localsOf)을 써, 안쪽 블록의 별칭이 바깥 선언의 거른
    // 배열을 보아(‘filter(Boolean)’) 안쪽의 모르는 거르기를 적지 않고 ‘A’ 로 지나쳤다.
    const FUNCTION_KINDS = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"];
    const bindsName = (pattern, name) => pattern?.type === "Identifier" ? pattern.name === name
      : pattern?.type === "AssignmentPattern" ? bindsName(pattern.left, name)
      : pattern?.type === "RestElement" ? bindsName(pattern.argument, name)
      : pattern?.type === "ObjectPattern" ? pattern.properties.some((property) => bindsName(property.type === "RestElement" ? property : property.value, name))
      : pattern?.type === "ArrayPattern" ? pattern.elements.some((element) => bindsName(element, name)) : false;
    const nearestOf = (rec, ref) => {
      for (let scope = rec.parents.get(ref); scope; scope = rec.parents.get(scope)) {
        if (FUNCTION_KINDS.includes(scope.type) && scope.params.some((param) => bindsName(param, ref.name))) return { init: null };
        if (scope.type === "CatchClause" && bindsName(scope.param, ref.name)) return { init: null };
        const loopHead = ["ForOfStatement", "ForInStatement"].includes(scope.type);
        const statements = ["BlockStatement", "Program", "StaticBlock"].includes(scope.type) ? scope.body : scope.type === "SwitchStatement" ? scope.cases.flatMap((entry) => entry.consequent)
          : scope.type === "ForStatement" ? [scope.init] : loopHead ? [scope.left] : [];
        for (const statement of statements) {
          if (statement?.type !== "VariableDeclaration" || statement.kind === "var") continue;
          for (const declarator of statement.declarations) if (bindsName(declarator.id, ref.name)) return { init: declarator.id.type === "Identifier" && !loopHead ? declarator.init : null };
        }
      }
      return null;
    };
    const initOf = (ctx, ref) => {
      const near = ref?.type === "Identifier" && ctx.rec?.parents?.has(ref) ? nearestOf(ctx.rec, ref) : null;
      if (near) return near.init;
      return ctx.locals.has(ref.name) ? ctx.locals.get(ref.name) : ctx.consts.get(ref.name);
    };
    // 함수가 돌려주는 식(화살표 본문 또는 그 함수 안의 return — 안쪽 함수의 return 은 빼고).
    const returnsOfFn = (fnNode) => {
      if (fnNode.body.type !== "BlockStatement") return [fnNode.body];
      const returns = [];
      const look = (child) => { if (child !== fnNode && FUNCTION_KINDS.includes(child.type)) return; if (child.type === "ReturnStatement" && child.argument) returns.push(child.argument); children(child).forEach(look); };
      look(fnNode.body);
      return returns;
    };
    // 이름 있는 함수 선언(builderOf)이 돌려주는 답 글 — 부름(textOf)과 map 에 넘긴 이름(itemsOf)이 함께 쓴다. 되도는 부름은 모름(null).
    function builderText(name, ctx) {
      const builder = builderOf(name);
      if (!builder || ctx.stack.has(`fn:${name}`)) return null;
      ctx.stack.add(`fn:${name}`);
      try {
        const inner = { ...ctx, rec: builder.rec, locals: localsOf(builder.rec, builder.fn.body.body[0] || builder.fn.body), consts: builder.rec.consts };
        return capVariants(returnsOfFn(builder.fn).flatMap((argument) => textOf(argument, inner)));
      } finally { ctx.stack.delete(`fn:${name}`); }
    }
    // V148:C-132(Codex 10차 검토): map 의 원소 수 — 펼치기·빈 자리 없는 배열 글자는 그 수(차례 0, 1, …, 여섯까지), 글자 수로 자른 slice 는 그 수 안(모르는 배열이면 많아야
    // 둘), 모르면 두 원소(0·1). 9차 평가기는 늘 두 원소를 만들어 ‘[row].map(kakaoRowLabel)’ 을 번호 없는 줄과 ‘01번’ 줄 둘로 보았다(빈 배열도 둘).
    const lengthOf = (node) => {
      if (node?.type === "ArrayExpression") return node.elements.some((element) => !element || element.type === "SpreadElement") ? null : { length: node.elements.length, exact: true };
      if (isMethod(node, ["slice"])) {
        const [from, to] = node.arguments;
        const literal = (arg) => arg === undefined || (arg.type === "Literal" && Number.isInteger(arg.value) && arg.value >= 0);
        if (!literal(from) || !literal(to) || node.arguments.length > 2) return null;
        const base = lengthOf(node.callee.object);
        const start = from?.value ?? 0;
        if (base) return { length: Math.max(0, Math.min(to?.value ?? base.length, base.length) - start), exact: base.exact };
        return to === undefined ? null : { length: Math.max(0, to.value - start), exact: false };
      }
      return null;
    };
    const mapIndexesOf = (target) => {
      const known = lengthOf(target);
      const count = known === null ? 2 : Math.min(known.length, known.exact ? 6 : 2);
      return Array.from({ length: count }, (_, index) => index);
    };
    function itemsOf(node, ctx) {
      if (isMethod(node, ["slice"])) {
        // 목록의 일부(잘린 목록) — 원소의 꼴은 같다. 배열 글자를 글자 수로 자르면 그 원소만(V148:C-132).
        const base = node.callee.object, known = lengthOf(node);
        if (base.type === "ArrayExpression" && known?.exact) return base.elements.slice(node.arguments[0]?.value ?? 0).slice(0, known.length).map((element) => textOf(element, ctx));
        return itemsOf(base, ctx);
      }
      if (node.type === "ArrayExpression") return node.elements.map((element) => (element.type === "SpreadElement" ? spreadOf(element.argument, ctx) : textOf(element, ctx)));
      if (isMethod(node, ["map"])) {
        const fn = node.arguments[0];
        const indexes = mapIndexesOf(node.callee.object);
        // V148:C-94: 기록 줄 함수 이름을 그대로 넘긴 map 의 원소는 그 함수의 줄이다.
        // V148:C-111(Codex 9차 검토): map 은 둘째 인자로 차례(0, 1, …)를 넘긴다 — kakaoRowLabel 의 줄은 원소마다 그 차례를 번호로 채운다(첫 줄은 번호 없이, 둘째 줄은 ‘01번’).
        if (fn?.type === "Identifier" && Object.hasOwn(PRODUCER_MARK, fn.name)) return indexes.map((index) => [{ text: PRODUCER_MARK[fn.name], seqs: fn.name === "kakaoRowLabel" ? [index] : [] }]);
        const local = fn?.type === "Identifier" ? initOf(ctx, fn) : null;
        const callback = FUNCTION_KINDS.includes(fn?.type) ? fn : FUNCTION_KINDS.includes(local?.type) ? local : null;
        if (callback) {
          const item = capVariants(returnsOfFn(callback).flatMap((argument) => textOf(argument, ctx)));
          return item.length ? indexes.map(() => item) : null;
        }
        // V148:C-124(Codex 10차 검토): 이름으로 넘긴 함수 선언(‘function wrap(row) { return kakaoRowLabel(row); }’)은 그 함수가 돌려주는 값으로 편다(builderText — 부름과
        // 같다). 9차 평가기는 지역 화살표만 보아 그 map 을 ‘민지’ 로 지나쳤고, 같은 답 뒤쪽에 kakaoRowLabel 을 바로 부른 줄이 있으면 그 줄로 대조를 채워 래퍼가 만든
        // 첫 줄을 한 번도 견주지 않았다.
        if (fn?.type === "Identifier" && !local) { const item = builderText(fn.name, ctx); if (item?.length) return indexes.map(() => item); }
        return null;
      }
      if (node.type === "Identifier" && !ctx.stack.has(node.name)) {
        const init = initOf(ctx, node);
        if (init) {
          ctx.stack.add(node.name);
          try { return itemsOf(init, ctx); } finally { ctx.stack.delete(node.name); }
        }
      }
      return null;
    }
    // filter 의 거르는 함수: Boolean·같은 값 화살표(x => x) = 빈 글을 뺀다(truthy), 그 밖 = 모름(unknown — V148:C-85).
    function filterKindOf(fn) {
      if (fn?.type === "Identifier" && fn.name === "Boolean") return "truthy";
      if (fn?.type === "ArrowFunctionExpression" && fn.params.length === 1 && fn.params[0].type === "Identifier" && fn.body.type === "Identifier" && fn.body.name === fn.params[0].name) return "truthy";
      return "unknown";
    }
    function spreadOf(node, ctx) {
      if (node.type === "ConditionalExpression") return capVariants([...spreadOf(node.consequent, ctx), ...spreadOf(node.alternate, ctx)]);
      const items = itemsOf(node, ctx);
      if (!items) return plain("민지");
      return items.length ? lines(items, "\n") : NONE;
    }
    function textOf(node, ctx) {
      if (!node) return plain("");
      if (node.type === "Literal") return plain(typeof node.value === "string" ? node.value : String(node.value ?? ""));
      if (node.type === "TemplateLiteral") {
        let out = plain(node.quasis[0].value.cooked ?? "");
        node.expressions.forEach((expression, index) => { out = join2(join2(out, textOf(expression, ctx)), plain(node.quasis[index + 1].value.cooked ?? "")); });
        return out;
      }
      if (node.type === "BinaryExpression") return node.operator === "+" ? join2(textOf(node.left, ctx), textOf(node.right, ctx)) : plain("1");
      if (node.type === "ConditionalExpression") {
        const pick = ctx.choice.get(ctx.rec.source.slice(node.test.start, node.test.end));
        return pick === undefined ? capVariants([...textOf(node.consequent, ctx), ...textOf(node.alternate, ctx)]) : textOf(pick ? node.alternate : node.consequent, ctx);
      }
      if (node.type === "LogicalExpression") return capVariants(node.operator === "&&" ? [...plain(""), ...textOf(node.right, ctx)] : [...textOf(node.left, ctx), ...textOf(node.right, ctx)]);
      if (node.type === "AwaitExpression") return textOf(node.argument, ctx);
      if (node.type === "Identifier") {
        // 고르는 답(ambiguousText)은 만든 곳마다 따로 펼친다(V148:C-81 — 6차 평가기는 모두 펼친 뒤 앞 24개만 남겨 첫 원본의 꼴이 다음 원본의 몫을 차지했다:
        // ‘방금 한 번에 저장한 기록이 …’ 답은 대조 0번). 바깥 검사가 원본 번호(ambiguousPick)를 정하고, 쓰였는지(used)를 적는다.
        if (node.name === "ambiguousText") {
          ctx.used?.add("ambiguousText");
          const picked = Number.isInteger(ctx.ambiguousPick) ? [ambiguousSources[ctx.ambiguousPick]] : ambiguousSources;
          return capVariants(picked.flatMap(({ rec, node: value }) => textOf(value, { ...ctx, rec, locals: localsOf(rec, value), consts: rec.consts })));
        }
        if (TYPED_NAMES.has(node.name)) return TYPED_NAMES.get(node.name).flatMap(plain);
        const init = initOf(ctx, node); // V148:C-131: 가장 가까운 선언
        if (init && !ctx.stack.has(node.name)) {
          ctx.stack.add(node.name);
          try { return textOf(init, ctx); } finally { ctx.stack.delete(node.name); }
        }
        return plain("민지");
      }
      if (node.type === "MemberExpression") {
        if (!node.computed && node.property.name === "originalLabel") return [{ text: ROW_MARK, seqs: [1] }];
        return plain(!node.computed && node.property.name === "length" ? "2" : "민지");
      }
      if (node.type === "CallExpression") {
        const callee = node.callee;
        if (callee.type === "Identifier") {
          if (callee.name === "kakaoRowLabel") return [{ text: ROW_MARK, seqs: [seqSpec(node.arguments[1])] }];
          if (callee.name === "kakaoEditRecordLineV4") return plain(RECORD_MARK);
          if (callee.name === "kakaoSavedBulkRowLineV229148") return plain(BULK_MARK);
          if (callee.name === "kakaoSavedRowLineV229148") return plain(SAVED_MARK);
          if (TYPED_CALLS.has(callee.name)) return TYPED_CALLS.get(callee.name).flatMap(plain);
          if (callee.name === "kakaoText") return textOf(node.arguments[0], ctx);
          const local = initOf(ctx, callee);
          if (local?.type === "ArrowFunctionExpression" && local.body.type !== "BlockStatement") return textOf(local.body, ctx);
          // 지역 이름에 담은 함수(본문이 블록인 화살표·함수 식)는 그 함수가 돌려주는 값으로(되도는 부름은 모름).
          if (FUNCTION_KINDS.includes(local?.type) && !ctx.stack.has(`local:${callee.name}`)) {
            ctx.stack.add(`local:${callee.name}`);
            try { const returned = capVariants(returnsOfFn(local).flatMap((argument) => textOf(argument, ctx))); if (returned.length) return returned; } finally { ctx.stack.delete(`local:${callee.name}`); }
          }
          if (!local) { const built = builderText(callee.name, ctx); if (built?.length) return built; }
          return plain("민지");
        }
        if (isMethod(node, ["join"])) {
          // V148:C-85: 빈 원소를 빼는 거르기는 filter(Boolean)·같은 값을 돌려주는 화살표(x => x)뿐이다. 그 밖의 거르기(‘x => x != null’ 은 빈 글을 남긴다)는
          // 무엇을 남기는지 모르므로 적어 두고(unknownFilters — 검사가 없음을 본다) 예전처럼 빈 줄을 뺀다고 짐작하지 않는다(6차 평가기는 모든 filter 를 그렇게 보았다).
          // V148:C-98(Codex 8차 검토): 이름에 담은 거른 배열(‘const selected = a.filter(…); selected.join(…)’)도 그 초기식까지 따라가 거르기를 본다 — 7차 평가기는 join
          // 바로 앞만 보아 그 거르기를 모름으로 적지 않고 ‘민지’ 로 지나쳤다.
          let array = callee.object, filtered = false;
          // V148:C-108(Codex 9차 검토): 다른 이름에 옮겨 담은 배열(‘const b = a;’ 뒤 ‘b.join(…)’)도 초기식까지 따라간다 — 8차 평가기는 초기식이 filter 일 때만 넘어가
          // 별칭 뒤의 거르기를 보지 않고 ‘민지’ 로 지나쳤다. 되돌아오는 이름·8단계를 넘는 이름 사슬은 모름으로 적는다(일반 글로 바꾸지 않는다).
          const names = new Set();
          for (let hop = 0; ; hop += 1) {
            while (isMethod(array, ["filter"])) {
              const kind = filterKindOf(array.arguments[0]);
              if (kind === "unknown") { ctx.unknownFilters?.push(`${ctx.rec.file}:${ctx.rec.source.slice(0, array.start).split("\n").length}`); return plain("민지"); }
              filtered = true;
              array = array.callee.object;
            }
            const init = array?.type === "Identifier" ? initOf(ctx, array) : null; // V148:C-131: 별칭이 쓰인 자리에서 가장 가까운 선언
            if (!init || !(isMethod(init, ["filter"]) || init.type === "Identifier")) break;
            if (names.has(array.name) || hop >= 8) { ctx.unknownFilters?.push(`${ctx.rec.file}:${ctx.rec.source.slice(0, node.start).split("\n").length}(이름 사슬 ${[...names, array.name].join("→")})`); return plain("민지"); }
            names.add(array.name);
            array = init;
          }
          const items = itemsOf(array, ctx);
          return items ? lines(items, literalOf(node.arguments[0]) ?? ",", !filtered) : plain("민지");
        }
        if (isMethod(node, ["map"])) { const items = itemsOf(node, ctx); return items ? lines(items, ",") : plain("민지"); }
        if (isMethod(node, ["replace", "trim"]) && callee.object.type !== "Identifier") return textOf(callee.object, ctx);
      }
      return plain("민지");
    }
    const testsOf = (node, ctx) => {
      const tests = [];
      const look = (child) => {
        if (!child || typeof child.type !== "string") return;
        if (child.type === "ConditionalExpression") tests.push(ctx.rec.source.slice(child.test.start, child.test.end));
        children(child).forEach(look);
      };
      look(node);
      return [...new Set(tests)].slice(0, 6);
    };
    const NEUTRAL = { memo: "점심", payment_method: "카드", category: "식비", amount: 5000, type: "expense", transaction_date: "2026-11-20" };
    // 표시를 적은 답이 그 결과가 되는지 볼 기록: 따옴표(나뉜 짝)·판정 낱말·줄 바꿈(웹에서 고친 메모 — 가운데에. 앞뒤 공백은 서버가 뺀다)·명령 꼴·번호 물음 꼴·
    // 기록 줄 꼴·이름 줄 꼴.
    const ODD = [
      { ...NEUTRAL, memo: "서버 오류 수리\n부품" }, { ...NEUTRAL, memo: "부품\n잠시 후 다시" }, { ...NEUTRAL, memo: "점심\n무엇을 바꿀까요?" },
      { ...NEUTRAL, category: "식비\n처리하지 못했어요" }, { ...NEUTRAL, payment_method: "카드\n저장하지 못했어요" },
      { ...NEUTRAL, memo: "서버 오류 수리 '부품", category: "개발'비" }, { ...NEUTRAL, memo: "‘잠시 후 다시", payment_method: "카드’" },
      { ...NEUTRAL, memo: "수정 01번 금액 13000" }, { ...NEUTRAL, memo: "번호를 보내 주세요.\n어떤 것" }, { ...NEUTRAL, memo: "예: 점심", category: "가계부: 처리하지 못했어요" },
      { ...NEUTRAL, memo: "01번 - 점심 / 5,000원 / 카드 / 식비" }, { ...NEUTRAL, memo: "저장하지 못했어요", type: "income" }, { ...NEUTRAL, memo: "모임’ 01번 - “점심 / 5원 / 카드” ‘팀" },
      // V22.9.148(Codex 7차 검토 — V148:C-76): 주소가 든 메모 — 보낼 때 남의 주소는 ‘(링크)’, 우리 주소는 단추로 옮긴다(단톡방은 그 뒤 따옴표 명령에 봇 부르기).
      { ...NEUTRAL, memo: "서버 오류 수리 https://example.org/a?b=1" }, { ...NEUTRAL, memo: `‘오늘기록’ 잠시 후 다시 ${BASE}/my` },
    ];
    const expectedOf = (kind) => { const mark = markOf(kind, "x"); return mark ? `${mark.result}/${mark.reason}` : "?"; };
    const flowRec = recOf("kakao/edit-flow-v4.js");
    const closeLines = ["KAKAO_EDIT_CLOSE_FAILED_LINE_V229126", "KAKAO_EDIT_CLOSE_FAILED_GONE_LINE_V229126"].map((name) => literalOf(flowRec.consts.get(name)));
    let repeatNote = null;
    { const look = (child) => { if (!repeatNote && child.type === "TemplateLiteral" && !child.expressions.length && (child.quasis[0].value.cooked || "").includes("같은 안내가 반복됐어요")) repeatNote = child.quasis[0].value.cooked; children(child).forEach(look); }; if (flowRec.functions.get("sendKakaoEditReplyV4")) look(flowRec.functions.get("sendKakaoEditReplyV4")); }
    // 표시로 결과를 바로잡은 갈래(V148:C-77 — 복구하지 못한 답): 표시 없이 글로 읽으면 앞 판들처럼 ok 다(답 글에 판정 낱말이 없다 — 글은 그대로 둔다). 중립 기록
    // 답의 글 판정은 그 앞 판의 결과(ok)인지, 표시를 적은 답은 표의 결과(오류)인지 본다. 갈래가 둘인 결과(‘a|b’)는 갈래마다 본다.
    // V22.9.162(Codex 처음 검토 P2): 분류 단추의 ‘번호가 바뀌었어요’·‘지금 ‘…’ 분류라 바꾸지 않았어요’ 도 답 글에 되묻기 낱말·바로답이 없어 글로 읽으면 처리함이다.
    // Codex 재검토(N8): 분류 단추의 ‘가계부 분류 목록을 확인하지 못해 분류를 바꾸지 않았어요 …’ 도 답 글에 판정 낱말이 없어 글로 읽으면 처리함 — 표시(read_failed = 오류)가 결과를 바로잡는다.
    const TEXT_BEFORE = new Map([["restore_failed", "ok/handled"], ["restore_uncertain", "ok/handled"], ["edit_target_changed", "ok/handled"], ["read_failed", "ok/handled"]]);
    const wrong = [], perSink = [], unknownFilters = [], uncovered = [];
    // 견줄 답 글 고르기(V148:C-93 — Codex 8차 검토): 기록 줄 표시마다 그 표시가 든 첫 변형을 먼저 넣고 나머지를 차례로 채운다. 7차 대조는 앞 24개만 보아 번호를 모르는 한 건
    // 저장 줄(kakaoSavedRowLineV229148)이 든 변형을 한 번도 견주지 않았다(그 줄의 꼴이 바뀌어도 지났다).
    const pickVariants = (variants, n) => {
      const out = [];
      // V148:C-115: 표시마다 그 표시가 첫 줄에 든 첫 변형도 먼저 넣는다.
      for (const mark of [ROW_MARK, RECORD_MARK, BULK_MARK, SAVED_MARK]) {
        const first = variants.find((variant) => variant.text.includes(mark)); if (first && !out.includes(first)) out.push(first);
        const head = variants.find((variant) => headOf(variant.text).includes(mark)); if (head && !out.includes(head)) out.push(head);
      }
      for (const variant of variants) { if (out.length >= n) break; if (!out.includes(variant)) out.push(variant); }
      return out;
    };
    // V148:C-125(Codex 10차 검토): 답 글에서 첫 줄에 올 수 있는 기록 줄 표시 — 대조와 같은 조건 고르기(같은 조건 글은 같은 갈래, 앞의 여섯 조건 — testsOf)로 펼친 답에서
    // 구한다. 9차 검사는 조건을 하나하나 따로 편 답에서 구해, ‘(ok ? "안내\n" : "") + (ok ? kakaoRowLabel(row) : "완료")’ 처럼 기록 줄이 늘 둘째 줄인 답도 첫 줄 표시를
    // 견주지 않았다고 떨어뜨렸다(거짓 경보).
    const headMarksOf = (node, ctx0, pick = null) => {
      const tests = testsOf(node, ctx0);
      const marks = new Set();
      for (let mask = 0; mask < 2 ** tests.length && mask < 4096; mask += 1) {
        const ctx = { ...ctx0, stack: new Set(), choice: new Map(tests.map((test, bit) => [test, (mask >> bit) & 1])), ambiguousPick: pick, unknownFilters: [] };
        for (const variant of textOf(node, ctx)) if (typeof variant.text === "string") for (const mark of [ROW_MARK, RECORD_MARK, BULK_MARK, SAVED_MARK]) if (headOf(variant.text).includes(mark)) marks.add(mark);
      }
      return [ROW_MARK, RECORD_MARK, BULK_MARK, SAVED_MARK].filter((mark) => marks.has(mark));
    };
    for (const sink of sinks.values()) {
      const kinds = String(sink.kind ?? "?").split("|");
      const quickSets = sink.quick === "?" ? [[], [["지난주 요약"]]] : sink.quick.startsWith("qr:") ? [JSON.parse(sink.quick.slice(3))] : [QUICK[sink.quick] || []];
      const suffixes = sink.type === "send" || sink.type === "result" ? ["", ...closeLines.filter(Boolean).map((line) => `\n${line}`), ...(repeatNote ? [repeatNote] : [])] : [""];
      const ctx0 = { rec: sink.rec, locals: localsOf(sink.rec, sink.textNode), consts: sink.rec.consts, stack: new Set(), choice: new Map(), unknownFilters };
      const tests = testsOf(sink.textNode, ctx0);
      const probe = { ...ctx0, stack: new Set(), used: new Set() };
      textOf(sink.textNode, probe); // 고르는 답(ambiguousText)이 쓰였는지만 본다
      const picks = probe.used.has("ambiguousText") ? ambiguousSources.map((_, index) => index) : [null];
      const sinkMarks = new Set();
      for (const pick of picks) {
        // V148:C-115·C-125: 이 답(고르는 답이면 그 원본)에서 첫 줄에 올 수 있는 기록 줄 표시(대조와 같은 조건 고르기로 — headMarksOf) — 그 표시마다 첫 줄에 든 변형을 한 번은
        // 견준다(9차 검사는 조건을 하나하나 따로 편 답에서 구하고, 고르는 답의 원본을 가리지 않았다).
        const headNeeded = headMarksOf(sink.textNode, ctx0, pick);
        const sinkHeadMarks = new Set();
        const variants = [];
        // V148:C-93: 이 나가는 곳에 닿는 기록 줄 함수의 표시가 모두 나올 때까지는 48개를 넘어서도 더 펼친다(넘은 뒤에는 아직 없는 표시가 든 변형만 담는다).
        const needed = [...sink.producers].map((producer) => PRODUCER_MARK[producer]);
        for (let mask = 0; mask < 2 ** tests.length && mask < 4096; mask += 1) {
          const missing = needed.filter((mark) => !variants.some((variant) => variant.text.includes(mark)));
          const missingHead = headNeeded.filter((mark) => !variants.some((variant) => headOf(variant.text).includes(mark)));
          if (variants.length >= 48 && !missing.length && !missingHead.length) break;
          const ctx = { ...ctx0, stack: new Set(), choice: new Map(tests.map((test, bit) => [test, (mask >> bit) & 1])), ambiguousPick: pick };
          const found = textOf(sink.textNode, ctx).filter((variant) => ROW_MARKS.test(variant.text));
          variants.push(...(variants.length >= 48 ? found.filter((variant) => missing.some((mark) => variant.text.includes(mark)) || missingHead.some((mark) => headOf(variant.text).includes(mark))) : found));
        }
        let compared = 0, neutrals = 0;
        const seen = new Set();
        const chosen = pickVariants(variants, 24);
        // V148:C-103(Codex 9차 검토): 견준 것으로 세는 것은 이상한 기록(ODD)으로 실제 견준 변형의 표시뿐이다 — 8차 검사는 고른 변형의 표시를 바로 세어, 번호 없는
        // 한 건 저장 줄(kakaoSavedRowLineV229148)이 든 변형이 중립 기록에서 kakaoRowLabel(기록, 0) 과 같은 글이 되어 아래 겹침 거르기에 빠져도(한 번도 견주지 않아도)
        // 견준 것으로 보았다. 겹침의 열쇠에도 변형이 지닌 기록 줄 표시의 차례를 넣는다(중립 글이 같아도 다른 함수의 줄이면 따로 견준다).
        for (const variant of chosen) for (const seq of [0, 1]) for (const suffix of suffixes) for (const quick of quickSets) {
          const fill = (row) => {
            let at = 0;
            return variant.text.replace(/[\u0002-\u0005]/g, (mark) => {
              if (mark === RECORD_MARK) return kakaoEditRecordLineV4(row);
              if (mark === BULK_MARK) return editSessionV4.kakaoSavedBulkRowLineV229148(row);
              if (mark === SAVED_MARK) return editSessionV4.kakaoSavedRowLineV229148(row, "지출");
              const own = variant.seqs[at++];
              return kakaoRowLabel(row, own === "var" ? seq : own);
            }) + suffix;
          };
          const neutral = fill(NEUTRAL);
          const seenKey = `${neutral}\u0000${quick.length}\u0000${variant.text.replace(/[^\u0002-\u0005]/g, "")}`;
          if (seen.has(seenKey)) continue;
          seen.add(seenKey);
          neutrals += 1;
          const directRead = outcome(await respond(ROW_DIRECT, neutral, quick)), roomRead = outcome(await respond(ROW_ROOM, neutral, quick));
          for (const kind of kinds) {
            const before = TEXT_BEFORE.get(kind) ?? expectedOf(kind);
            if (directRead !== before || roomRead !== before) wrong.push(`${sink.where} 중립 기록 글 판정 1:1 ${directRead}·단톡방 ${roomRead} ≠ ${TEXT_BEFORE.has(kind) ? "앞 판의 글 판정" : "표의"} ${before}(${kind}): ${json(neutral.slice(0, 80))}`);
          }
          if (suffix) continue; // 붙는 줄은 첫 줄(표지)을 바꾸지 않는다 — 표시 대조는 붙지 않은 답으로
          for (const row of ODD) {
            const text = fill(row);
            let bad = false;
            for (const kind of kinds) {
              const expected = expectedOf(kind);
              const mark = markOf(kind, text);
              const direct = nluOutcomeFromKakaoResponse(await respond(ROW_DIRECT, text, quick), mark, { room: false, origin: BASE });
              const room = nluOutcomeFromKakaoResponse(await respond(ROW_ROOM, text, quick), mark, { room: true, origin: BASE });
              if (!direct.marked || !room.marked || `${direct.result}/${direct.reason}` !== expected || `${room.result}/${room.reason}` !== expected) {
                wrong.push(`${sink.where} ${json(text.slice(0, 70))} → 1:1 ${direct.result}/${direct.reason}${direct.marked ? "" : "(표지 못 찾음)"}·단톡방 ${room.result}/${room.reason}${room.marked ? "" : "(표지 못 찾음)"} ≠ ${expected}(${kind})`);
                bad = true;
                break;
              }
            }
            compared += 1;
            for (const mark of [ROW_MARK, RECORD_MARK, BULK_MARK, SAVED_MARK]) if (variant.text.includes(mark)) sinkMarks.add(mark);
            for (const mark of [ROW_MARK, RECORD_MARK, BULK_MARK, SAVED_MARK]) if (headOf(variant.text).includes(mark)) sinkHeadMarks.add(mark);
            if (bad) break;
          }
        }
        const where = pick === null ? sink.where : `${sink.where}#고르는 답 ${lineOf(ambiguousSources[pick].rec, ambiguousSources[pick].node)}`;
        perSink.push({ where, key: sink.key, compared, neutrals });
        // V148:C-115·C-125: 첫 줄에 올 수 있는 표시마다 그 표시가 첫 줄에 든 변형을 견주었다(고르는 답은 원본마다).
        for (const mark of headNeeded) if (!sinkHeadMarks.has(mark)) uncovered.push(`${where} ${Object.keys(PRODUCER_MARK).filter((name) => PRODUCER_MARK[name] === mark).join("·")}(첫 줄)`);
      }
      // V148:C-93: 이 나가는 곳에 닿는 기록 줄 함수마다 그 줄이 든 변형을 한 번은 견주었다.
      for (const producer of sink.producers) if (!sinkMarks.has(PRODUCER_MARK[producer])) uncovered.push(`${sink.where} ${producer}`);
    }
    const empty = perSink.filter(({ compared, neutrals }) => !compared || !neutrals).map(({ where, key }) => `${where}(${key})`);
    const total = perSink.reduce((sum, { compared }) => sum + compared, 0);
    const pairs = perSink.filter(({ where }) => where.includes("#고르는 답")).length;
    t.ok(rowCalls >= 20 && !lost.length && !tableDiff.length && passThrough.length === 4 && passThrough.every((line) => line.endsWith("그대로")) && !empty.length && !wrong.length && closeLines.every(Boolean) && !!repeatNote && !!chooseQuick
        && ambiguousSources.length >= 2 && pairs >= 3 * ambiguousSources.length && !unknownFilters.length && !strayRowLines.length && !uncovered.length && !unresolvedRowUses.length
        && [...producerParams.values()].every((count) => count >= 1),
      `6-k C-64·C-93·C-94·C-115 기록 줄 ${rowCalls}곳(이름으로 넘긴 쓰임 포함 — 따라가지 못한 쓰임 ${unresolvedRowUses.join(", ") || "없음"} · 닿는 함수의 줄(첫 줄에 올 수 있으면 첫 줄에 든 변형도)을 견주지 않은 나가는 곳 ${uncovered.join(", ") || "없음"})이 나가는 곳 ${sinks.size}곳 = 표(${[...SINKS.values()].reduce((a, b) => a + b, 0)}곳) — 모두 결과를 적고(표시 없이 나가는 길 ${lost.join(", ") || "없음"} · 표와 다름 ${tableDiff.join(", ") || "없음"} · 결과 객체 받는 곳 ${passThrough.join(", ")}), 곳마다 중립 기록 답의 글 판정 = 적는 결과(1:1·단톡방 — 표시로 바로잡은 복구 실패는 앞 판의 글 판정 ok), 따옴표·판정 낱말·줄 바꿈이 든 기록 ${ODD.length}가지도 표시로 그 결과(대조 ${total}번 — 0번인 곳 ${empty.join(", ") || "없음"} · 고르는 답 원본 ${ambiguousSources.length}곳 × 받는 곳 = ${pairs}쌍 따로(C-81) · 고를 창 바로답 ${json(chooseQuick)} = sendKakaoEditReplyV4 가 저장한 다음 창의 단계로 붙이는 글(C-84) · 모르는 filter ${unknownFilters.join(", ") || "없음"}(C-85) · 기록 줄 꼴을 내는 함수 밖의 글 ${strayRowLines.join(", ") || "없음"}(C-82)) (${wrong.slice(0, 4).join(" / ") || "다른 판정 없음"})`);
    // C-85 대조: AST 평가 진입점(textOf)부터 — filter(Boolean)·x => x 는 빈 줄을 빼고, 거르지 않으면 남기고, 그 밖의 거르기는 모름으로 적는다(빈 줄을 뺀다고 짐작하지 않는다).
    {
      const name = "대조/filter-v229148.js";
      sources.set(name, 'const a = ["A", "", "B"].join("\\n");\nconst b = ["A", "", "B"].filter(Boolean).join("\\n");\nconst c = ["A", "", "B"].filter((x) => x).join("\\n");\nconst d = ["A", "", "B"].filter((x) => x != null).join("\\n");\nconst s = ["A", "", "B"].filter((x) => x != null);\nconst e = s.join("\\n");\nconst s2 = ["A", "", "B"].filter(Boolean);\nconst f = s2.join("\\n");\nconst t1 = s;\nconst g = t1.join("\\n");\nconst t2 = s2;\nconst t3 = t2;\nconst h = t3.join("\\n");\nconst p = q;\nconst q = p;\nconst i = p.join("\\n");');
      const found = [];
      let out = [];
      try {
        const rec = recOf(name);
        out = ["a", "b", "c", "d", "e", "f", "g", "h", "i"].map((key) => textOf(rec.consts.get(key), { rec, locals: new Map(), consts: rec.consts, stack: new Set(), choice: new Map(), unknownFilters: found }).map((variant) => variant.text).join("|"));
      } finally { sources.delete(name); program.delete(name); }
      t.ok(json(out) === json(["A\n\nB", "A\nB", "A\nB", "민지", "민지", "A\nB", "민지", "A\nB", "민지"]) && found.length === 4,
        `6-l C-85·C-98·C-108 답 글 평가기(textOf)의 filter: 거르지 않음 = 빈 줄 남김, filter(Boolean)·x => x = 뺌, ‘x => x != null’ = 모름으로 적음(6차 평가기는 빈 줄을 뺐다) — 이름에 담은 거른 배열의 join 도 같다(7차 평가기는 모름을 적지 않았다), 그 배열을 다른 이름에 옮겨 담아도 같고 되돌아오는 이름은 모름(8차 평가기는 별칭 뒤를 ‘민지’ 로 지나쳤다) (${json(out)} · 모름 ${found.length})`);
    }
    // C-111 대조: map 에 이름으로 넘긴 기록 줄 함수 — kakaoRowLabel 은 원소마다 그 차례를 번호로(첫째 0 = 번호 없음, 둘째 1 = ‘01번’), 여러 건 저장 줄은 번호 없이.
    {
      const name = "대조/map-index-v229148.js";
      sources.set(name, 'const a = rows.map(kakaoRowLabel).join("\\n");\nconst b = rows.map(kakaoSavedBulkRowLineV229148).join("\\n");');
      let out = [];
      try {
        const rec = recOf(name);
        out = ["a", "b"].map((key) => textOf(rec.consts.get(key), { rec, locals: new Map(), consts: rec.consts, stack: new Set(), choice: new Map(), unknownFilters: [] }).map((variant) => `${variant.text}@${json(variant.seqs)}`).join("|"));
      } finally { sources.delete(name); program.delete(name); }
      t.ok(json(out) === json([`${ROW_MARK}\n${ROW_MARK}@[0,1]`, `${BULK_MARK}\n${BULK_MARK}@[]`]),
        `6-l C-111 답 글 평가기: map 에 이름으로 넘긴 kakaoRowLabel 의 두 줄은 차례 번호 0·1(첫 줄 번호 없음·둘째 줄 ‘01번’ — 8차 평가기는 두 줄에 같은 번호를 채웠다), 여러 건 저장 줄은 번호 없음 (${json(out)})`);
    }
    // C-124·C-125·C-126·C-131·C-132 대조(Codex 10차 검토의 예 그대로): 답 글 평가기 — map 에 이름으로 넘긴 함수 선언(그 함수가 돌려주는 기록 줄), 같은 조건 글은 같은 갈래로
    // 고른 첫 줄 표시, 줄 바꿈 없는 변형을 남기는 줄이기, 별칭이 쓰인 자리에서 가장 가까운 선언, 원소 수를 아는 map.
    {
      const name = "대조/evaluator-r10-v229148.js";
      sources.set(name, [
        "function wrapRowV10(row) { return kakaoRowLabel(row); }",
        'const a = rows.map(wrapRowV10).join("\\n");',
        'const b = (ok ? "안내\\n" : "") + (ok ? kakaoRowLabel(row) : "완료");',
        'function c(list) { const s = ["A", ""].filter(Boolean); { const s = ["A", ""].filter((x) => x !== null); const v = s; return v.join("|"); } }',
        'const d = [row].map(kakaoRowLabel).join("|");',
        'const e = [].map(kakaoRowLabel).join("|");',
        'const f = rows.slice(0, 1).map(kakaoRowLabel).join("|");',
      ].join("\n"));
      let got = null;
      try {
        const rec = recOf(name);
        const ctxOf = (node, found = []) => ({ rec, locals: localsOf(rec, node), consts: rec.consts, stack: new Set(), choice: new Map(), unknownFilters: found });
        const texts = (node, found) => textOf(node, ctxOf(node, found)).map((variant) => `${variant.text}@${json(variant.seqs)}`).join("|");
        const bNode = rec.consts.get("b");
        let cReturn = null;
        { const look = (child) => { if (!cReturn && child.type === "ReturnStatement") cReturn = child.argument; children(child).forEach(look); }; look(rec.functions.get("c")); }
        const cFound = [];
        const opened = capVariants([...Array.from({ length: LIMIT }, (_, index) => ({ text: `안내${index}\n`, seqs: [] })), { text: "", seqs: [] }]);
        got = {
          a: texts(rec.consts.get("a")),
          bFree: textOf(bNode, ctxOf(bNode)).some((variant) => headOf(variant.text).includes(ROW_MARK)), bHead: headMarksOf(bNode, ctxOf(bNode)).length,
          c: texts(cReturn, cFound), cUnknown: cFound.length,
          d: texts(rec.consts.get("d")), e: texts(rec.consts.get("e")), f: texts(rec.consts.get("f")),
          opened: opened.length === LIMIT && join2(opened, [{ text: ROW_MARK, seqs: [0] }]).some((variant) => headOf(variant.text).includes(ROW_MARK)),
        };
      } finally { sources.delete(name); program.delete(name); }
      t.ok(got && got.a === `${ROW_MARK}\n${ROW_MARK}@["var","var"]` && got.bFree && got.bHead === 0 && got.c === "민지@[]" && got.cUnknown === 1
          && got.d === `${ROW_MARK}@[0]` && got.e === "@[]" && got.f === `${ROW_MARK}@[0]` && got.opened,
        `6-l C-124·C-125·C-126·C-131·C-132 답 글 평가기: map 에 이름으로 넘긴 함수 선언은 그 함수의 기록 줄(9차 평가기는 ‘민지’), 같은 조건 글은 같은 갈래로 고른 첫 줄 표시(기록 줄이 늘 둘째 줄이면 없음 — 9차 검사는 따로 편 답에서 찾았다), 줄 바꿈 없는 변형을 남기는 줄이기(9차 평가기는 빈 글을 버렸다), 안쪽 블록의 별칭은 안쪽 선언의 모르는 거르기(9차 평가기는 바깥 선언으로 ‘A’), ‘[row].map(kakaoRowLabel)’ 은 한 줄·빈 배열은 줄 없음·‘slice(0, 1)’ 은 한 줄(9차 평가기는 늘 두 줄) (${json(got)})`);
    }
  }
  globalThis.__AB_OPS_EVENTS.length = 0;
  globalThis.__AB_SKILL_EVENTS.length = 0;
  globalThis.__AB_NLU_RUNTIME_EVENTS.length = 0;
}

// 6-k Codex 6차 검토(5차 고침 97eda2c0 만 다시 본 리포트 13건 + 고치며 더 찾은 것) — 단위. 오류 글이 둘인 사건은 오류 글마다 따로 가린다(C-61), 오류 번호는
// 정해 둔 번호표 그대로(C-62), 표지는 1:1 이면 그대로·단톡방이면 보내는 꼴로 바꾼 첫 줄로도 견준다(C-65). (DB 오류 글의 본문 경계 C-61·기록 줄 C-63·C-64·
// 검사 C-66~C-72 는 위 6-j 와 6-b″ 에 있다.)
{
  const secret = "검토값";
  const leakWords = /검토값/;
  const pgText = (status, body) => `Supabase ${status}: ${JSON.stringify(body)}`;
  const dupBody = { code: "23505", details: `Key (id)=(${secret}) already exists.`, hint: null, message: 'duplicate key value violates unique constraint "transactions_pkey"' };
  const dupKept = pgText(409, { ...dupBody, details: "[값 생략]" });
  const opsOf = (detail) => { globalThis.__AB_OPS_EVENTS.length = 0; return rememberOpsEvent({ kind: "kakao_save_failed", severity: "error", path: "/skill", method: "POST", detail })?.detail || ""; };
  const compensation = (errors, detail = "household=h1") => {
    globalThis.__AB_OPS_EVENTS.length = 0;
    return rememberOpsEvent({ kind: "household_create_compensation_failed", severity: "critical", path: "/rest/v1/households", method: "DELETE", detail, errors })?.detail || "";
  };
  // C-61: 가계부 만들기 보상 실패(data/users-household-create.js)는 정리 오류·참여 오류를 errors 로 따로 넘긴다 — 오류 글마다 따로 가리고 ‘ 이름=’ 으로 잇는다.
  // 5차 고침은 한 글로 이어 가리기가 둘째 오류 글의 시작을 짐작했다(값 안의 ‘Supabase 404: ’ 를 경계로 보았다).
  const create = readFileSync(new URL("../src/modules/data/users-household-create.js", import.meta.url), "utf8");
  const comp = [
    [[["cleanup", pgText(500, { code: "XX000", message: secret })], ["membership", pgText(409, dupBody)]], `household=h1 cleanup=${pgText(500, { code: "XX000", message: "[메시지 생략]" })} membership=${dupKept}`],
    [[["cleanup", "household_delete_not_confirmed"], ["membership", `Supabase 409: <html>${secret}</html>`]], "household=h1 cleanup=household_delete_not_confirmed membership=Supabase 409: [본문 생략]"],
    [[["cleanup", pgText(500, { code: "XX000", message: `x Supabase 404: ${secret}` })], ["membership", pgText(409, dupBody)]], `household=h1 cleanup=${pgText(500, { code: "XX000", message: "[메시지 생략]" })} membership=${dupKept}`],
    [[["Clean up", secret], ["membership", "household_member_insert_failed"]], "household=h1 membership=household_member_insert_failed"],
  ].map(([errors, expected]) => [compensation(errors), expected]);
  const long = compensation([["cleanup", pgText(409, dupBody)], ["membership", pgText(409, dupBody)]]);
  // 앞 오류 글이 가린 뒤에도 길면(평문 진단) 그 글이 남은 몫을 다 쓰지 않는다 — 뒤 오류 글의 이름과 오류 번호가 남는다.
  const longFirst = compensation([["cleanup", "household_delete_not_confirmed after retry; storage busy ".repeat(8)], ["membership", pgText(409, dupBody)]]);
  t.ok(create.includes('errors: [["cleanup", safeError(cleanupErr)], ["membership", safeError(membershipErr)]]') && comp.every(([got, expected]) => got === expected) && !comp.some(([got]) => leakWords.test(got))
      && long.length <= 260 && long.includes(" cleanup=Supabase 409: {") && long.includes(" membership=Supabase 409: {") && !leakWords.test(long)
      && longFirst.length <= 260 && longFirst.includes(" cleanup=household_delete_not_confirmed") && longFirst.includes(' membership=Supabase 409: {"code":"23505"') && compensation("nope") === "household=h1",
    `6-k C-61 보상 실패 상세 = 오류 글마다 따로 가린 ‘ cleanup=… membership=…’ (값 안의 DB 오류 머리·정해 두지 않은 이름은 빼고, 긴 두 오류 글은 260자를 나눠 쓴다 — ${long.length}자, 앞 글이 길어도 뒤 글의 이름·번호가 남는다 — ${longFirst.length}자) (${comp.filter(([got, expected]) => got !== expected).map(([got]) => json(got).slice(0, 90)).join(" / ") || "모두 같음"})`);
  // C-62: 오류 번호는 PostgreSQL 15·17 의 SQLSTATE 262개·PostgREST 오류 번호 40개(PGRSTX00 포함)·HTTP 세 자리만 남긴다.
  const telemetrySource = readFileSync(new URL("../src/modules/runtime/ops-telemetry.js", import.meta.url), "utf8");
  const tableOf = (name) => {
    let list = null;
    const evalText = (node) => (node?.type === "Literal" && typeof node.value === "string" ? node.value : node?.type === "BinaryExpression" && node.operator === "+" ? evalText(node.left) + evalText(node.right) : null);
    const look = (node) => {
      if (list || !node || typeof node.type !== "string") return;
      if (node.type === "VariableDeclarator" && node.id?.name === name) {
        const text = evalText(node.init?.arguments?.[0]?.callee?.object?.callee?.object);
        list = text === null ? [] : text.trim().split(" ");
        return;
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(look);
        else if (value && typeof value === "object" && typeof value.type === "string") look(value);
      }
    };
    look(parseAcorn(telemetrySource, { ecmaVersion: "latest", sourceType: "module" }));
    return list || [];
  };
  const sqlstate = tableOf("OPS_DB_SQLSTATE_V229148"), pgrst = tableOf("OPS_DB_PGRST_V229148");
  const codeKept = (code) => opsOf(pgText(400, { code, message: "invalid_month" })) === pgText(400, { code, message: "invalid_month" });
  // V22.9.148(Codex 7차 검토 — V148:C-83): 번호표는 구현에서 읽은 목록을 같은 구현의 기대값으로 쓰지 않고, 받아 둔 원본에서 다시 만든 정렬 목록의 해시와 견준다
  // (원본 = PostgreSQL REL_15_STABLE·REL_17_STABLE src/backend/utils/errcodes.txt 의 SQLSTATE 합 262개, PostgREST docs/references/errors.rst 의 PGRST 번호 40개 —
  // 2026-11-28 받음, 줄 바꿈으로 이은 정렬 목록의 sha256). 6차 검사는 개수·꼴만 보아 ‘08006’ 을 없는 ‘08ZZZ’ 로 바꿔도 지났다. 자주 나는 번호는 이름으로도 본다.
  const SQLSTATE_SHA256 = "232c668151253628adfd04251f6dec2352d3665126700050b191fd84cec923e2";
  const PGRST_SHA256 = "3b94be8876c3d73717cfb5c25ea0cd9a4d379c7f4b928941f678e54d500394d6";
  const digestOf = (list) => createHash("sha256").update([...list].sort().join("\n")).digest("hex");
  const keep = ["PGRSTX00", "P0001", "23505", "22P02", "PGRST116", "PGRST002", "25P04", "72000", "XX000", "404", "599",
    "08006", "08001", "23503", "23502", "23514", "40001", "40P01", "42501", "42P01", "42703", "42883", "53300", "57014", "PGRST000", "PGRST204", "PGRST301"];
  const drop = ["HVABC", "PGRSTX01", "PGRST104", "22ZZZ", "P0009", "XX999", "ZZ999", "600", "099", "pgrst116", "23505 ", "08ZZZ"];
  t.ok(sqlstate.length === 262 && new Set(sqlstate).size === 262 && sqlstate.every((code) => /^[0-9A-Z]{5}$/.test(code)) && pgrst.length === 40 && new Set(pgrst).size === 40 && pgrst.every((code) => /^PGRST(?:\d{3}|X00)$/.test(code))
      && digestOf(sqlstate) === SQLSTATE_SHA256 && digestOf(pgrst) === PGRST_SHA256 && keep.every(codeKept) && !drop.some(codeKept) && [...sqlstate, ...pgrst].every(codeKept),
    `6-k C-62 오류 번호표 = SQLSTATE ${sqlstate.length}개·PostgREST ${pgrst.length}개 그대로(${keep.filter((code) => !codeKept(code)).join(", ") || "남길 번호 모두 남음"} · ${drop.filter(codeKept).join(", ") || "표 밖 번호 모두 뺌"}) — 5차 고침은 HVABC 를 남기고 PGRSTX00 을 뺐다 · 7차(C-83): 원본 목록 해시 SQLSTATE ${digestOf(sqlstate) === SQLSTATE_SHA256 ? "같음" : `다름 ${digestOf(sqlstate).slice(0, 12)}`}·PostgREST ${digestOf(pgrst) === PGRST_SHA256 ? "같음" : `다름 ${digestOf(pgrst).slice(0, 12)}`}`);
  // C-65: 표지는 1:1 답이면 그 첫 줄 그대로만, 단톡방 답이면 보내는 꼴로 바꾼 첫 줄(봇 부르기를 넣은 줄 — response-builders.js kakaoGroupMentionLinesV229134)로도
  // 견준다. 5차 고침은 1:1·단톡방 모두 양쪽 줄의 ‘@말해가계부’ 를 지워 견주어, 1:1 저장 실패 답에 사용자가 적어 보낸 ‘예: @말해가계부 …?’ 줄이 묵은 표지와
  // 같아져 실패를 되묻기로 셌다. 단톡방인지는 답을 바꾸는 곳과 같은 기준(botGroupKey)으로 넘긴다(kakao/skill-handler.js).
  {
    const ROOM = { userRequest: { chat: { id: "room-v229148-r6-seen", type: "botGroupKey", properties: { botGroupKey: "room-v229148-r6-seen" } }, user: { id: "u-v229148-r6-seen", properties: { botUserKey: "u-v229148-r6-seen" } } } };
    const question = "예: 점심 예산을 얼마로 설정할까요?\n예: 점심 30만원";
    const mark = markOf("flow_question", question);
    const roomText = await (await kakaoGroupCompatibleResponse(kakaoText(question, [["취소"]]), ROOM, BASE)).text();
    const failed = "예: @말해가계부 점심 예산을 얼마로 설정할까요?\n저장하지 못했어요 😢\n\n가계부 저장소가 요청을 거절해 이번 내용은 기록되지 않았어요.";
    const reads = [
      nluOutcomeFromKakaoResponse(simple(question, ["취소"]), mark, { room: false }),
      nluOutcomeFromKakaoResponse(roomText, mark, { room: true }),
      nluOutcomeFromKakaoResponse(simple(failed), mark, { room: false }),
      nluOutcomeFromKakaoResponse(roomText, mark, { room: false }),
    ].map((o) => `${o.result}/${o.reason}${o.marked ? "(표시)" : ""}`);
    const handler = readFileSync(new URL("../src/modules/kakao/skill-handler.js", import.meta.url), "utf8");
    const builders = readFileSync(new URL("../src/modules/kakao/response-builders.js", import.meta.url), "utf8");
    t.ok(mark.roomSignature === "예: @말해가계부 점심 예산을 얼마로 설정할까요?" && json(reads) === json(["clarify/guided_clarification(표시)", "clarify/guided_clarification(표시)", "error/save_failed", "ok/handled"])
        && handler.includes("nluOutcomeFromKakaoResponse(responsePreview, nluMark, { room: !!getKakaoBotGroupKey(payload), origin })") && builders.includes("  if (!getKakaoBotGroupKey(payload)) return kakaoDirectLinkResponse(response, origin);")
        && !builders.includes("kakaoGroupPlainLineV229148"),
      `6-k C-65 표지: 1:1 은 첫 줄 그대로, 단톡방은 봇 부르기를 넣은 첫 줄로도 (${reads.join(" · ")} — 1:1 저장 실패 답의 ‘예: @말해가계부 …?’ 줄은 묵은 표지가 아니다 — 5차 고침 clarify; 단톡방 답을 1:1 로 넘기면 표지를 못 찾아 예시 줄을 빼고 ok — 단톡방인지 넘기는 까닭)`);
  }
  globalThis.__AB_OPS_EVENTS.length = 0;
}

// 6-l Codex 7차 검토(6차 고침 da44c301 만 다시 본 리포트 12건) — 단위. 주소가 든 답의 표지(C-76), 복구하지 못한 답의 결과(C-77), 카카오 로그인 오류의 추적
// 번호(C-79). (실제 길은 아래 1·3 의 6-l, 검사 빈틈 C-80~C-87 은 위 6-j·6-k 의 검사 안에 있다.)
{
  const ROOM = { userRequest: { chat: { id: "room-v229148-r7", type: "botGroupKey", properties: { botGroupKey: "room-v229148-r7" } }, user: { id: "u-v229148-r7", properties: { botUserKey: "u-v229148-r7" } } } };
  const DIRECT = { userRequest: { user: { id: "u-v229148-r7", properties: { botUserKey: "u-v229148-r7" } } } };
  const respond = async (payload, text) => (await kakaoGroupCompatibleResponse(kakaoText(text), payload, BASE)).text();
  const menuOf = (memo) => kakaoEditMenuTextV4({ memo, amount: 5000, payment_method: "카드", category: "식비", type: "expense", transaction_date: "2026-11-27" }, 1);
  const reads = [];
  let good = true;
  // 넷째·다섯째: 따옴표 명령이 든 메모 — 단톡방은 주소를 옮긴 뒤 그 명령에 봇 부르기를 넣어 첫 줄이 1:1 과 다르다(링크 옮긴 단톡방 꼴 첫 줄도 둔다).
  for (const memo of ["서버 오류 수리 https://example.org", `서버 오류 수리 ${BASE}/my`, "서버 오류 수리 https://example.org/a?b=1 부품", `잠시 후 다시 ${BASE}/my 에서`,
    "‘오늘기록’ 서버 오류 https://example.org", `‘오늘기록’ 잠시 후 다시 ${BASE}/my`]) {
    const text = menuOf(memo);
    const mark = markOf("handled", text);
    if (typeof mark?.sentText !== "string" || !mark.sentText) good = false;
    for (const [name, payload, room] of [["1:1", DIRECT, false], ["단톡방", ROOM, true]]) {
      const got = nluOutcomeFromKakaoResponse(await respond(payload, text), mark, { room, origin: BASE });
      if (!(got.marked === true && `${got.result}/${got.reason}` === "ok/handled")) good = false;
      reads.push(`${name} ${got.result}/${got.reason}${got.marked ? "" : "(표지 못 찾음)"}`);
    }
  }
  // 기록 줄이 아닌 첫 줄(봇 문장 꼴 — 따옴표 명령·명령으로 시작하는 줄)에 주소가 든 답: 단톡방은 주소를 옮긴 뒤 그 줄에 봇 부르기를 넣는다(기록 줄은 바꾸지
  // 않는다). 표지 함수는 답의 종류를 가리지 않으므로 이런 첫 줄도 찾아야 한다 — 1:1 은 옮긴 줄, 단톡방은 옮긴 뒤 봇 부르기를 넣은 줄.
  const general = [];
  for (const text of ["‘오늘기록’으로 확인해 주세요. https://example.org\n잠시 후 다시 보내 주세요.", `복구 01번 ${BASE}/my 서버 오류`]) {
    const mark = markOf("handled", text);
    for (const [name, payload, room] of [["1:1", DIRECT, false], ["단톡방", ROOM, true]]) {
      const sent = await respond(payload, text);
      const got = nluOutcomeFromKakaoResponse(sent, mark, { room, origin: BASE });
      if (!(got.marked === true && `${got.result}/${got.reason}` === "ok/handled")) good = false;
      general.push(`${name} ${json(String(got.text || "").split("\n")[0].slice(0, 34))} ${got.result}/${got.reason}${got.marked ? "" : "(표지 못 찾음)"}`);
    }
  }
  const plainMark = markOf("handled", menuOf("점심"));
  // 우리 주소는 보낼 때의 주소(origin)로 알아본다 — origin 없이 견주면 단추로 옮긴 우리 주소를 ‘(링크)’ 로 보아 표지를 못 찾는다(스킬 처리가 origin 을 넘기는 까닭).
  const ownMenu = menuOf(`서버 오류 수리 ${BASE}/my`);
  const noOrigin = nluOutcomeFromKakaoResponse(await respond(DIRECT, ownMenu), markOf("handled", ownMenu), { room: false });
  t.ok(good && !!plainMark && !("sentText" in plainMark) && !noOrigin.marked,
    `6-l C-76 메모에 주소가 든 기록의 수정 창(첫 줄 = 기록 줄 — 보낼 때 주소를 ‘(링크)’·단추로 옮긴다)도 표지를 찾아 ok (${reads.join(" · ")} — 6차 고침은 모두 표지를 못 찾고 메모의 ‘서버 오류’·‘잠시 후 다시’ 로 error) · 봇 문장 꼴 첫 줄 ${general.join(" · ")} · 주소 없는 답의 표시는 앞 판과 같은 꼴 · 우리 주소는 origin 으로 알아본다(origin 없이 ${noOrigin.result}/${noOrigin.reason})`);
}
{
  // V148:C-104(Codex 9차 검토): 보낼 때 글이 바뀌는 답(주소가 든 답·950자를 넘는 답)만 보낼 때와 같은 함수로 한 번 줄인 글(950자 안팎)을 표식에 두고, 견줄 때는 그 글에
  // 주소 옮기기만 한다. 8차 고침은 잘리는지 보려고 답마다 답 전체를 두 번 다듬고 답 전체를 표식에 두어 견줄 때 또 다듬었다(줄 바꿈이 CRLF 인 30만 자 메모의 수정 창에서
  // 표지 만들기 6.2 ms·견주기 2.3 ms — 7차 2.7 ms·0.1 ms). 시간은 재지 않는다(기계마다 다르다) — 표식의 글이 보낼 글과 같고 짧은지, 950자 안의 주소 없는 답은 글을 두지
  // 않는지, 두 함수 안의 다듬기 부름(표지 만들기는 주소·길이 조건 아래 한 곳, 견줄 줄 만들기는 없음), 긴 답도 1:1·단톡방에서 표지를 찾는지 본다.
  // V148:C-116·C-117(Codex 10차 검토): 9차 고침은 950자 안의 주소 없는 답을 다듬지 않아 CRLF 가 든 짧은 답의 단톡방 첫 줄이 보낸 첫 줄과 달랐고(번호 물음의 예시),
  // 줄 바꿈 없는 긴 답은 원문 첫 줄(30만 자)을 표지로 두었다 — 이제 표지는 답마다 한 번 다듬은 보낼 글로 만들고(다듬기 부름은 조건 없이 한 곳), 표식의 글은 모두 960자 안이다.
  const ROOM9 = { userRequest: { chat: { id: "room-v229148-r9", type: "botGroupKey", properties: { botGroupKey: "room-v229148-r9" } }, user: { id: "u-v229148-r9", properties: { botUserKey: "u-v229148-r9" } } } };
  const DIRECT9 = { userRequest: { user: { id: "u-v229148-r9", properties: { botUserKey: "u-v229148-r9" } } } };
  const respond9 = async (payload, text) => (await kakaoGroupCompatibleResponse(kakaoText(text), payload, BASE)).text();
  const menu9 = (memo) => kakaoEditMenuTextV4({ memo, amount: 5000, payment_method: "카드", category: "식비", type: "expense", transaction_date: "2026-11-27" }, 1);
  const cases = [
    ["CRLF 30만 자 메모", menu9(`서버 오류 수리 ${"가나다라 마바사\r\n".repeat(30000)}`.slice(0, 300000))],
    ["한 줄 30만 자 메모", menu9(`서버 오류 수리 ${"가나다라 마바사 ".repeat(40000)}`.slice(0, 300000))],
    ["1,000자 메모", menu9(`서버 오류 수리 ${"가나다라 마바사 ".repeat(120)}`.slice(0, 1000))],
    ["주소 든 짧은 메모", menu9("서버 오류 수리 https://example.org/a")],
    // V148:C-116(Codex 10차 검토): 950자 안·주소 없는 답도 줄 바꿈이 CRLF 면 보낼 때 바뀐다 — 첫 줄이 번호 물음 꼴이면 단톡방은 CR 을 뺀 뒤 그 줄에 예시를 붙인다.
    ["CRLF 번호 물음 메모", menu9("서버 오류 번호를 보내주세요.\r\n부품")],
  ];
  const got = [];
  let good = true;
  for (const [name, text] of cases) {
    const mark = markOf("handled", text);
    // V148:C-116·C-117: 표지의 첫 줄은 보낼 글(kakaoSafeText 한 번)의 첫 줄이고, 표식에 남은 글은 모두 보낼 수 있는 길이(960자 안)다 — 9차 고침은 줄 바꿈 없는
    // 30만 자 메모에서 원문 첫 줄 300,025자를 표지로 두었다. 보낼 글은 주소가 든 답만 둔다(보낼 때 주소를 옮긴다).
    const sent = kakaoSafeText(text);
    const strings = Object.values(mark || {}).filter((value) => typeof value === "string");
    const linked = /https?:\/\//i.test(sent);
    if (!(mark && mark.signature === sent.split("\n")[0].trim() && strings.every((value) => value.length <= 960) && (linked ? mark.sentText === sent : !("sentText" in mark))
      && !("linkSource" in mark))) good = false;
    const reads = [];
    for (const [payload, room] of [[DIRECT9, false], [ROOM9, true]]) {
      const read = nluOutcomeFromKakaoResponse(await respond9(payload, text), mark, { room, origin: BASE });
      if (!(read.marked === true && `${read.result}/${read.reason}` === "ok/handled")) good = false;
      reads.push(`${read.result}/${read.reason}${read.marked ? "" : "(표지 못 찾음)"}`);
    }
    got.push(`${name}(${text.length}자 → 표식의 가장 긴 글 ${Math.max(0, ...strings.map((value) => value.length))}자·보낼 글 ${linked ? `${mark?.sentText?.length ?? "없음"}자` : "안 둠"}) ${reads.join("·")}`);
  }
  const shortMarks = [menu9("점심"), `${"가".repeat(940)}\n무엇을 바꿀까요?`.slice(0, 950)].map((text) => markOf("handled", text));
  const telemetrySource = readFileSync(new URL("../src/modules/runtime/ops-telemetry.js", import.meta.url), "utf8");
  const telemetryAst = parseAcorn(telemetrySource, { ecmaVersion: "latest", sourceType: "module" });
  // 함수 안의 부름을 부모와 함께 모은다(이름으로 부른 함수 — kakaoSafeText — 와 메서드 — replace·split).
  const callsIn = (fnName) => {
    const calls = [];
    const walkFn = (node, parent) => {
      if (!node || typeof node.type !== "string") return;
      if (node.type === "CallExpression") calls.push({ node, parent, name: node.callee.type === "Identifier" ? node.callee.name : node.callee.type === "MemberExpression" && !node.callee.computed ? `.${node.callee.property.name}` : "?" });
      for (const value of Object.values(node)) { if (Array.isArray(value)) value.forEach((child) => walkFn(child, node)); else if (value && typeof value === "object" && typeof value.type === "string") walkFn(value, node); }
    };
    const find = (node) => {
      if (!node || typeof node.type !== "string") return null;
      if (node.type === "FunctionDeclaration" && node.id?.name === fnName) return node;
      for (const value of Object.values(node)) {
        const found = Array.isArray(value) ? value.map(find).find(Boolean) : value && typeof value === "object" && typeof value.type === "string" ? find(value) : null;
        if (found) return found;
      }
      return null;
    };
    const fn = find(telemetryAst);
    if (fn) walkFn(fn.body, fn);
    return fn ? calls : null;
  };
  const markCalls = callsIn("markKakaoNluOutcomeV229148") || [], lineCalls = callsIn("kakaoNluMarkLinesV229148") || [];
  const safeInMark = markCalls.filter((call) => call.name === "kakaoSafeText");
  // V148:C-116: 표지 만들기는 답마다 한 번, 조건 없이 이름에 담아 다듬는다(9차 고침은 길이·주소 조건 아래에서만 다듬어 짧은 답의 CRLF 를 남겼다).
  const once = safeInMark.length === 1 && safeInMark[0].parent?.type === "VariableDeclarator" && safeInMark[0].parent.init === safeInMark[0].node;
  const wholeText = markCalls.filter((call) => [".replace", ".split"].includes(call.name) && call.node.callee.object?.type === "Identifier" && call.node.callee.object.name === "source").map((call) => telemetrySource.slice(call.node.start, call.node.end).slice(0, 40));
  const safeInLines = lineCalls.filter((call) => call.name === "kakaoSafeText").length;
  t.ok(good && shortMarks.every((mark) => mark && !("sentText" in mark) && !("linkSource" in mark)) && once && !wholeText.length && safeInLines === 0 && markCalls.length > 0 && lineCalls.length > 0,
    `6-l C-104·C-116·C-117 표지는 보낼 글(보낼 때와 같은 다듬기를 답마다 한 번 한 글 — 950자 안팎)로 만들고 주소가 든 답만 그 글을 표식에 둔다 — ${got.join(" · ")} · 주소 없는 답은 글을 두지 않음 · 표지 만들기의 다듬기 ${safeInMark.length}곳(${once ? "조건 없이 한 번" : "조건 아래이거나 여러 번"}), 답 전체를 나누거나 바꾸는 부름 ${wholeText.join(", ") || "없음"}, 견줄 줄 만들기의 다듬기 ${safeInLines}곳(8차 고침은 표지 만들기에서 늘 다듬고 원문을 따로 다듬었으며 견줄 때 또 다듬었다 · 9차 고침은 짧은 답을 다듬지 않아 CRLF 메모의 단톡방 첫 줄이 보낸 첫 줄과 달랐고 줄 바꿈 없는 긴 답의 원문 첫 줄을 그대로 두었다)`);
}
{
  // V148:C-91(Codex 8차 검토): 결과는 복구 흐름이 적은 넣기의 단계(writeUnknown)로 정한다 — 마지막 오류의 ‘결과 모름’ 표시로 정하지 않는다(잠금 함수의 503 은 그
  // 표시가 있어도 넣기를 시작하지 않았다 = 저장 실패, 넣기의 결과를 모르는 채 다시 읽기가 실패하면 그 읽기 오류에는 표시가 없어도 결과 모름). 실제 길은 6-l 이 본다.
  const uncertain = Object.assign(new Error("Supabase 503: lost"), { uncertain_write: true });
  const cases = [
    ["저장소 거절", { kind: "failed", error: new Error("Supabase 400: violates check constraint"), writeUnknown: false }, "restore_failed"],
    ["넣었는지 모름", { kind: "failed", error: uncertain, writeUnknown: true }, "restore_uncertain"],
    ["넣기 결과 모름 뒤 다시 읽기 실패", { kind: "failed", error: new Error("Supabase 503: read lost"), writeUnknown: true }, "restore_uncertain"],
    ["잠금 함수의 503(넣기 전)", { kind: "failed", error: uncertain, writeUnknown: false }, "restore_failed"],
    ["가져온 기록의 값 다름", { kind: "failed", error: new Error("import_restore_unconfirmed"), writeUnknown: false }, "restore_failed"],
    ["잠금 겹침", { kind: "failed", error: new Error("settings_rmw_busy"), busy: true, writeUnknown: false }, "restore_failed"],
    ["단계를 적지 않은 결과", { kind: "failed", error: uncertain }, "restore_failed"],
  ];
  const restoreNlu = typeof editSessionV4.kakaoRestoreFailedNluV229148 === "function" ? editSessionV4.kakaoRestoreFailedNluV229148 : () => "(함수 없음)";
  const got = cases.map(([, outcome]) => restoreNlu(outcome));
  const marks = ["restore_failed", "restore_uncertain", "read_failed"].map((kind) => { const mark = markOf(kind, "복구가 잠시 지연되고 있어요."); return `${kind}=${mark?.intent}/${mark?.result}/${mark?.reason}`; });
  t.ok(json(got) === json(cases.map(([, , kind]) => kind)) && json(marks) === json(["restore_failed=/error/save_failed", "restore_uncertain=/error/save_uncertain", "read_failed=/error/safe_error_response"]),
    `6-l C-77·C-78·C-91 복구하지 못한 답의 결과 = 넣기의 단계로 갈래마다(${cases.map(([label], index) => `${label} ${got[index]}`).join(" · ")}) · 표시 ${marks.join(" · ")} (6차 고침은 둘 다 ‘처리함’, 7차 고침은 마지막 오류의 표시로 골랐다)`);
}
// V148:C-79·C-89·C-96(Codex 8차 검토): 세 갈래(계정 잇기·자동 로그인 — 서명한 상태를 픽스처의 서명으로 만든다 — ·보통 로그인) 모두 사건 종류와 상세 전체를 본다. 남는
// 이름은 OAuth 2.0·OpenID Connect 가 정한 인가 오류 이름뿐이다(7차 고침은 소문자·밑줄 꼴이면 ‘private_family_memo’ 도 남겼고, 7차 검사는 상태 없이 보내 보통 로그인만
// 보았다 — 계정 잇기·자동 로그인 갈래에 가리지 않은 값을 다시 넣어도 지났다).
await withClock("2026-11-27", () => fixture(async (fx) => {
  const rows = [];
  let good = true;
  const branches = [
    ["계정 잇기", () => identityReauth.signedPurposeToken(fx.env, "kakao-oauth", { nonce: "n-v229148-c96", user_id: "user-bin", mode: "account-link", household_id: "", return_to: "/my", offer: "user-wifi" }, 600), () => "kakao_account_link_kakao_error"],
    ["자동 로그인", () => identityReauth.signedPurposeToken(fx.env, "kakao-oauth", { nonce: "n-v229148-c96", user_id: "", mode: "login", household_id: "", return_to: "/my/households", auto: 1 }, 600),
      (value) => (["consent_required", "login_required", "interaction_required"].includes(value) ? "kakao_auto_login_nonmember" : "kakao_auto_login_error")],
    ["보통 로그인", async () => "", (value) => (value === "access_denied" ? "kakao_login_cancelled" : "kakao_login_provider_error")],
  ];
  // V148:C-113(Codex 9차 검토): 남기는 이름은 이 독립 목록(RFC 6749 4.1.2.1 의 7개 + OpenID Connect Core 3.1.2.6 의 9개)과 대조한다 — 8차 검사는 남는 이름을 셋만
  // 넣어, 구현의 이름표에서 ‘interaction_required’ 를 빼도(자동 로그인의 사건 종류는 그대로 비회원, 상세만 ‘[값 생략]’) 지났다. 구현의 이름표(소스의 Set 글자)도 이
  // 목록과 같아야 한다(더 남기는 이름이 없다).
  const STANDARD_OAUTH_ERRORS = ["invalid_request", "unauthorized_client", "access_denied", "unsupported_response_type", "invalid_scope", "server_error", "temporarily_unavailable",
    "interaction_required", "login_required", "account_selection_required", "consent_required", "invalid_request_uri", "invalid_request_object", "request_not_supported",
    "request_uri_not_supported", "registration_not_supported"];
  const oauthSource = readFileSync(new URL("../src/modules/auth/kakao-oauth.js", import.meta.url), "utf8");
  // V148:C-119(Codex 10차 검토): 구현의 이름표는 구문 트리로 읽는다 — 그 이름의 선언은 하나, 값은 new Set([…]) 이고 원소는 모두 글자(값을 정할 수 없는 원소가 하나라도
  // 있으면 떨어진다), 그 이름은 선언 밖에서 .has(…) 로만 쓴다(더하기·별칭 없음). 9차 검사는 큰따옴표 글만 정규식으로 뽑아, 작은따옴표로 더한 ‘'extra_provider_error'’ 는
  // 실제 Set 에 들어도 목록이 같다고 보았다.
  const oauthNames = { decls: [], uses: [] };
  {
    const walkNames = (node, parent) => {
      if (!node || typeof node.type !== "string") return;
      if (node.type === "VariableDeclarator" && node.id.type === "Identifier" && node.id.name === "KAKAO_OAUTH_ERROR_NAMES_V229148") oauthNames.decls.push(node);
      else if (node.type === "Identifier" && node.name === "KAKAO_OAUTH_ERROR_NAMES_V229148" && !(parent?.type === "VariableDeclarator" && parent.id === node)) oauthNames.uses.push({ node, parent });
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach((child) => walkNames(child, node));
        else if (value && typeof value === "object" && typeof value.type === "string") walkNames(value, node);
      }
    };
    walkNames(parseAcorn(oauthSource, { ecmaVersion: "latest", sourceType: "module" }), null);
  }
  const setInit = oauthNames.decls.length === 1 ? oauthNames.decls[0].init : null;
  const setElements = setInit?.type === "NewExpression" && setInit.callee.type === "Identifier" && setInit.callee.name === "Set" && setInit.arguments.length === 1
    && setInit.arguments[0].type === "ArrayExpression" ? setInit.arguments[0].elements : null;
  const listed = setElements && setElements.every((element) => element?.type === "Literal" && typeof element.value === "string") ? setElements.map((element) => element.value) : null;
  const onlyHas = oauthNames.uses.length > 0 && oauthNames.uses.every(({ node, parent }) => parent?.type === "MemberExpression" && parent.object === node && !parent.computed && parent.property.name === "has");
  const sameList = STANDARD_OAUTH_ERRORS.length === 16 && new Set(STANDARD_OAUTH_ERRORS).size === 16 && !!listed && onlyHas && listed.length === new Set(listed).size
    && json([...listed].sort()) === json([...STANDARD_OAUTH_ERRORS].sort());
  const values = [['x Supabase 400: {"code":"23505","message":"duplicate"} y', "[값 생략]"], ["임의 글 서버 오류", "[값 생략]"], ["a".repeat(41), "[값 생략]"], ["Access_Denied", "[값 생략]"],
    ["private_family_memo", "[값 생략]"], ["kim_minji_card", "[값 생략]"], ["access_denied ", "[값 생략]"], ...STANDARD_OAUTH_ERRORS.map((name) => [name, name])];
  for (const [branch, makeState, kindOf] of branches) {
    for (const [value, name] of values) {
      globalThis.__AB_OPS_EVENTS.length = 0;
      const state = await makeState();
      const query = new URLSearchParams({ error: value, ...(state ? { state } : {}) });
      await app.fetch(new Request(`${BASE}/auth/kakao/callback?${query}`), fx.env, { waitUntil() {} });
      const events = globalThis.__AB_OPS_EVENTS.filter((item) => /^kakao_(account_link|auto_login|login)_/.test(String(item?.kind || "")));
      const detail = String(events[0]?.detail || "");
      const traced = /^trace=K[A-Z0-9]{7};error=/.exec(detail);
      if (!(events.length === 1 && events[0].kind === kindOf(value) && traced && detail === `${traced[0]}${name}`)) good = false;
      rows.push(`${branch} ${json(value.slice(0, 24))} → ${events.map((item) => `${item.kind} ${json(item.detail)}`).join(",") || "사건 없음"}`);
    }
  }
  globalThis.__AB_OPS_EVENTS.length = 0;
  t.ok(good && sameList && rows.length === branches.length * values.length, `6-l C-79·C-89·C-96·C-113·C-119 카카오 로그인 콜백의 오류 상세 = 세 갈래 모두 추적 번호가 앞, 받은 값은 정해 둔 OAuth 오류 이름만(독립 목록 ${STANDARD_OAUTH_ERRORS.length}개 모두 남고 구현의 이름표(구문 트리로 읽음 — 글자 원소만·.has 로만 씀) ${listed ? `${listed.length}개` : "읽지 못함"}·쓰임 ${oauthNames.uses.length}곳 = 그 목록${sameList ? "" : " — 다름"}, 그 밖은 ‘[값 생략]’ — 사건 종류·상세 전체) (${rows.join(" · ")} — 6차 고침은 받은 값 뒤에 추적 번호를 붙여, 값의 ‘Supabase 400: ’ 를 가리기가 추적 번호까지 지웠다)`);
}));

// 6-k 지우지 못한 답의 관제 결과(6차 고침 중 찾은 것 — V148:C-73): 다른 사람이 먼저 바꿈 = 처리함(ok/handled), 지웠는지 모름 = 결과 모름(error/save_uncertain),
// 저장소 거절·되돌릴 준비 실패 = 저장 실패(error/save_failed). 답을 만든 곳의 표시(1:1·단톡방)와 표시 없이 글로 읽은 판정이 같고, 메모에 판정 낱말·따옴표·줄 바꿈이
// 들어도 표시로 그 결과다. 앞 판들은 넷 모두 ok 로 셌다. 답 글은 앞 판과 같다(글은 validate-audit-batch-b-v22937 NEW-4·validate-kakao-edit-safety-v22934 T2 가 본다).
{
  const ROOM = { userRequest: { chat: { id: "room-v229148-c73", type: "botGroupKey", properties: { botGroupKey: "room-v229148-c73" } }, user: { id: "u-v229148-c73", properties: { botUserKey: "u-v229148-c73" } } } };
  const DIRECT = { userRequest: { user: { id: "u-v229148-c73", properties: { botUserKey: "u-v229148-c73" } } } };
  const respond = async (payload, text) => (await kakaoGroupCompatibleResponse(kakaoText(text), payload, BASE)).text();
  const row = { memo: "점심", amount: 5000, payment_method: "카드", category: "식비", type: "expense", transaction_date: "2026-11-20" };
  const oddRows = [{ ...row, memo: "저장하지 못했어요 '부품" }, { ...row, memo: "서버 오류 수리\n이해하지 못했어요" }, { ...row, memo: "‘다시 보내주세요", category: "삭제 결과를 확인하지 못했어요" }];
  const unknownCause = Object.assign(new Error("Supabase 503: lost"), { uncertain_write: true });
  const cases = [
    ["다른 사람이 먼저 바꿈", Object.assign(new Error("kakao_delete_conflict"), { kakaoDeleteConflict: true }), "handled", "ok/handled"],
    ["지웠는지 모름", Object.assign(new Error("kakao_delete_failed: Supabase 503"), { kakaoDeletePhase: true, cause: unknownCause }), "delete_uncertain", "error/save_uncertain"],
    ["저장소 거절", Object.assign(new Error("kakao_delete_failed: Supabase 400"), { kakaoDeletePhase: true }), "delete_failed", "error/save_failed"],
    ["되돌릴 준비 실패", new Error("undo_buffer_failed"), "delete_failed", "error/save_failed"],
  ];
  const seen = [];
  let good = true;
  for (const [label, err, nlu, expected] of cases) {
    for (const seq of [1, 0]) {
      const plain = kakaoEditDeleteFailedReplyV229148(err, row, seq);
      const reads = [plain.nlu === nlu, outcome(await respond(DIRECT, plain.reply)) === expected, outcome(await respond(ROOM, plain.reply)) === expected];
      for (const odd of oddRows) {
        const made = kakaoEditDeleteFailedReplyV229148(err, odd, seq);
        const mark = markOf(made.nlu, made.reply);
        const direct = nluOutcomeFromKakaoResponse(await respond(DIRECT, made.reply), mark, { room: false });
        const room = nluOutcomeFromKakaoResponse(await respond(ROOM, made.reply), mark, { room: true });
        reads.push(made.nlu === nlu && direct.marked && room.marked && `${direct.result}/${direct.reason}` === expected && `${room.result}/${room.reason}` === expected);
      }
      if (!reads.every(Boolean)) good = false;
      if (seq === 1) seen.push(`${label} ${plain.nlu} → ${outcome(await respond(DIRECT, plain.reply))}`);
    }
  }
  t.ok(good, `6-k C-73 지우지 못한 답의 관제 결과 = 갈래마다(${seen.join(" · ")}) — 1:1·단톡방, 번호 있음·없음, 메모·분류에 판정 낱말·따옴표·줄 바꿈이 든 기록도 표시로 그 결과(앞 판은 넷 모두 ok/handled)`);
}
// ── 1·3. 카카오 답(픽스처, 운영과 같은 코드) ──
const SKILL_SECRET = "synthetic-v229148-skill-secret";
// V148:C-118(Codex 10차 검토): 저장하는 관제 줄(아래 kakao() 의 stored)은 저장소가 받아들인 줄만 센다. 픽스처에는 관제 함수(record_nlu_metric)가 없어 404 를 돌리고
// (qa-fixture.mjs — 부른 것은 성공 여부를 알기 전에 __rpc_calls 에 적는다), 9차까지의 stored 는 그 부른 인자라 저장 0건(관제 nlu_persist_error)인 채로 ‘EDIT/ok 한 줄을
// 저장했다’ 고 보았다. 요청마다 그 함수를 운영 정의(저장소 migrations/RPC_DEFINITIONS_PROD_2026_10_23.sql 의 인자 이름·꼴 — 돌려주는 값 없음)대로 받는다: 인자 이름이
// 다르거나 빠지면 PostgREST 처럼 404, 값의 꼴이 틀리면 400, 맞으면 204. 받아들인 줄만 stored 에 두고, 거절한 수는 metricRejected 와 검사 전체의 셈에 더한다(끝에서 0 인지 본다).
const NLU_METRIC_SIGNATURE = (() => {
  const sql = readFileSync(new URL("../migrations/RPC_DEFINITIONS_PROD_2026_10_23.sql", import.meta.url), "utf8");
  const args = (/CREATE OR REPLACE FUNCTION public\.record_nlu_metric\(([^)]*)\)/.exec(sql) || [])[1];
  if (!args) throw new Error("record_nlu_metric 운영 정의를 찾지 못함");
  return args.split(",").map((part) => part.trim()).map((part) => { const at = part.indexOf(" "); return { name: part.slice(0, at), type: part.slice(at + 1) }; });
})();
const NLU_METRIC_VALUE_OK = {
  "timestamp with time zone": (value) => typeof value === "string" && Number.isFinite(Date.parse(value)),
  text: (value) => typeof value === "string",
  integer: (value) => Number.isSafeInteger(value) && Math.abs(value) <= 2147483647,
};
if (!NLU_METRIC_SIGNATURE.every(({ name, type }) => /^p_[a-z_]+$/.test(name) && Object.hasOwn(NLU_METRIC_VALUE_OK, type))) throw new Error(`record_nlu_metric 인자 꼴을 모름: ${json(NLU_METRIC_SIGNATURE)}`);
const NLU_METRIC_TOTALS = { stored: 0, rejected: 0, rejectedWhere: [] };
async function kakao(fx, utterance, { user = "kakao_login:2265", room = "", nickname = "" } = {}) {
  for (const name of ["__AB_KAKAO_INFLIGHT", "__AB_KAKAO_REPEAT_GUARD"]) globalThis[name]?.clear?.();
  globalThis.__AB_QA_FIXED_NOW_MS += 31 * 1000;
  const jobs = [];
  const userRequest = { timezone: "Asia/Seoul", params: {}, block: { id: "b1", name: "폴백 블록" }, utterance, lang: "ko", user: { id: user, type: "botUserKey", properties: { botUserKey: user, ...(nickname ? { nickname } : {}) } } };
  if (room) userRequest.chat = { id: room, type: "botGroupKey", properties: { botGroupKey: room } };
  const metricRows = [];
  let metricRejected = 0;
  const stopMetrics = intercept(async ({ url, method, init }) => {
    if (method !== "POST" || !url.pathname.endsWith("/rest/v1/rpc/record_nlu_metric")) return null;
    let data = null;
    try { data = JSON.parse(String(init?.body ?? "")); } catch (err) { data = null; }
    const keys = data && typeof data === "object" && !Array.isArray(data) ? Object.keys(data).sort() : [];
    const reject = (status, message) => { metricRejected += 1; NLU_METRIC_TOTALS.rejected += 1; NLU_METRIC_TOTALS.rejectedWhere.push(`${json(utterance).slice(0, 30)} ${status}`); return failure(status, message); };
    if (json(keys) !== json(NLU_METRIC_SIGNATURE.map(({ name }) => name).sort())) return reject(404, "Could not find the function public.record_nlu_metric in the schema cache");
    if (!NLU_METRIC_SIGNATURE.every(({ name, type }) => NLU_METRIC_VALUE_OK[type](data[name]))) return reject(400, "invalid input syntax");
    metricRows.push(`${data.p_intent}/${data.p_result}`);
    NLU_METRIC_TOTALS.stored += 1;
    return new Response(null, { status: 204 });
  });
  let response = null, body = null;
  try {
    response = await app.fetch(new Request(`${BASE}/skill`, {
      method: "POST",
      // 운영처럼 인증된 스킬 요청으로 보낸다(인증 없는 요청은 새 사람을 만들지 않는다 — skill_identity_untrusted).
      headers: { "content-type": "application/json", "x-kakao-skill-secret": SKILL_SECRET },
      body: json({ intent: { id: "i1", name: "폴백 블록" }, userRequest, bot: { id: "bot1", name: "말해가계부" }, action: { id: "a1", name: "스킬", params: {}, detailParams: {}, clientExtra: {} }, contexts: [] }),
    }), fx.env, { waitUntil(job) { jobs.push(job); } });
    body = await response.json();
    for (let round = 0; round < 8 && jobs.length; round += 1) await Promise.allSettled(jobs.splice(0));
  } finally { stopMetrics(); }
  const requestId = response.headers.get("x-accountbook-request-id");
  const event = (globalThis.__AB_NLU_RUNTIME_EVENTS || []).filter((item) => item && item.request_id === requestId).at(-1) || {};
  const outputs = body?.template?.outputs || [];
  const cardOf = (o) => o.textCard || o.basicCard || null;
  const text = outputs.map((o) => o.simpleText?.text || [cardOf(o)?.title, cardOf(o)?.description].filter(Boolean).join("\n") || "").join("\n");
  const buttons = outputs.flatMap((o) => cardOf(o)?.buttons || []);
  return {
    seen: `${response.headers.get("x-accountbook-intent")}/${response.headers.get("x-accountbook-nlu-result")}/${event.reason || "-"}`,
    stored: metricRows.join(","), metricRejected,
    text, first: text.split("\n")[0], buttons, labels: buttons.map((b) => b.label), quick: (body?.template?.quickReplies || []).map((q) => q.label),
    // Worker 메모리의 최근 사건(관리자 /nlu-ops 의 ‘최근 문제’)에 남은 문장 — 실패 사례 저장이 꺼져 있으면 비어야 한다(Codex 검토).
    sample: typeof event.sample === "string" ? event.sample : null, eventResult: event.result || "",
    requestId, quickMessages: (body?.template?.quickReplies || []).map((q) => q.messageText || ""),
  };
}

await withClock("2026-11-27", () => fixture(async (fx) => {
  Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0" });
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  // 1:1 — 가계부가 있는 사람.
  const expectDirect = [
    ["안녕", "GREETING/ok/handled", "안녕하세요 😊 무엇을 도와드릴까요?"],
    ["고마워", "GREETING/ok/handled", "저도 고마워요 😊 오늘 쓴 돈이 있으면 바로 적어 주세요."],
    ["이거 어떻게 써?", "NO_MATCH/fallback/no_match", "무슨 뜻인지 이해하지 못했어요. 아래처럼 보내 주세요."],
    ["커피 사먹음", "NO_AMOUNT/fallback/no_amount", "내용과 금액을 한 문장으로 보내면 바로 기록돼요."],
    ["지출로 기록", "BUTTON_LABEL/fallback/button_label", "이 단추만으로는 어떤 기록인지 알 수 없어요."],
    ["가계부 보여줘", "NO_MATCH/clarify/guided_clarification", "가계부를 새로 만들거나, 초대코드로 참여하거나, 다른 가계부로 전환할 수 있어요."],
  ];
  for (const [utterance, seen, first] of expectDirect) {
    const r = await kakao(fx, utterance);
    t.eq(r.seen, seen, `1 1:1 ‘${utterance}’ 관제 이름/결과/까닭`);
    t.eq(r.stored, seen.split("/").slice(0, 2).join("/"), `1 1:1 ‘${utterance}’ 저장하는 관제 줄(record_nlu_metric)도 같은 이름`);
    t.eq(r.first, first, `1 1:1 ‘${utterance}’ 답 첫 줄은 예전과 같다`);
    t.eq(r.sample, "", `6 1:1 ‘${utterance}’ 메모리의 최근 사건에 문장이 없다(실패 사례 저장 꺼짐 — 결과 ${r.eventResult})`);
  }
  {
    // Codex 검토의 사례: 금액 없는 말은 기록되지 않는데, 예전에는 가린 문장이 메모리에 남아 관리자 화면에 보였다.
    const r = await kakao(fx, "민지 병원 다녀옴");
    t.ok(r.seen === "NO_AMOUNT/fallback/no_amount" && r.eventResult === "fallback" && r.sample === "", `6 1:1 ‘민지 병원 다녀옴’ = 금액 없음이고 메모리에 문장이 없다 (${r.seen} · ${JSON.stringify(r.sample)})`);
  }
  {
    // Codex 2차 검토: 처리 중 오류·짧은 말 되묻기의 스킬 사건(관리자 /ops-snapshot.json 의 skill.recent·스킬 운영 화면)에도 문장이 남지 않는다 —
    // 앞 고침은 NLU 사건(nlu.recent)만 막았다. 두 목록을 관리자 스냅샷 그대로 읽는다(목록을 비우고 시작).
    globalThis.__AB_SKILL_EVENTS.length = 0;
    globalThis.__AB_NLU_RUNTIME_EVENTS.length = 0;
    Object.assign(fx.env, { ADMIN_PASSWORD: "qa-v229148-admin", ADMIN_SESSION_SECRET: "qa-v229148-admin-session", ADMIN_API_TOKEN: "qa-v229148-admin-token" });
    const login = await post(fx, "/login", { password: fx.env.ADMIN_PASSWORD, return_to: "/admin-view" }, { cookie: "" });
    const admin = (login.setCookie.match(/ab_admin=[^;,]+/) || [""])[0];
    const snapshot = async () => {
      const res = await app.fetch(new Request(`${BASE}/ops-snapshot.json`, { headers: { cookie: admin, accept: "application/json" } }), fx.env, { waitUntil() {} });
      const body = await res.json();
      return { status: res.status, skill: body.snapshot?.skill?.recent || [], nlu: body.snapshot?.nlu?.recent || [] };
    };
    for (const utterance of ["이름변경", "민지 병원 다녀옴", "이거 어떻게 써?"]) await kakao(fx, utterance);
    const off = await snapshot();
    const clarifyOff = off.skill.filter((e) => e.kind === "clarify");
    t.ok(off.status === 200 && clarifyOff.length === 1 && off.nlu.filter((e) => e.result !== "ok").length === 3 && off.skill.every((e) => e.utterance === "") && off.nlu.every((e) => e.sample === ""),
      `6 실패 사례 저장이 꺼져 있으면 관리자 /ops-snapshot.json 의 스킬 사건 ${off.skill.length}건(되묻기 ${clarifyOff.length})·NLU 사건 ${off.nlu.length}건 모두 문장이 없다 (${JSON.stringify(off.skill.map((e) => [e.kind, e.utterance]))})`);
    // Codex 3차 검토: 인증된 스킬 요청의 본문이 JSON 이 아니면(bad_json) 해석 오류 문구에 본문 일부가 그대로 든다(V8 — Unexpected token '시', "…" is not
    // valid JSON). 스킬 사건의 detail 에는 고정 이름과 글자 수·위치(숫자)만 남는다(앞 고침은 그 문구를 그대로 남겼다 — 실패 사례 저장을 꺼도).
    globalThis.__AB_SKILL_EVENTS.length = 0;
    // V148:C-37(Codex 4차 검토): 위치는 V8 문구 끝의 위치(‘ at position N (line L column C)’)만 읽는다 — 본문 ‘position 1234567’ 의 숫자는 위치가 아니다(앞
    // 고침은 문구의 어디서든 찾아 그 숫자를 남겼다).
    const badBodies = ["시험 병원 진료비", '{"userRequest":{"utterance":"시험 병원 진료비"},}', "position 1234567"];
    const badStatus = [];
    for (const body of badBodies) badStatus.push((await app.fetch(new Request(`${BASE}/skill`, { method: "POST", headers: { "content-type": "application/json", "x-kakao-skill-secret": SKILL_SECRET }, body }), fx.env, { waitUntil() {} })).status);
    const badEvents = (await snapshot()).skill.filter((e) => e.kind === "bad_json").map((e) => [e.utterance, e.detail]);
    t.ok(badStatus.every((status) => status === 200) && badEvents.length === 3 && badEvents.every(([utterance, detail]) => utterance === "" && /^invalid_json; chars=\d+(?:; position=\d+)?$/.test(detail))
      && badEvents.some(([, detail]) => detail === `invalid_json; chars=${badBodies[0].length}`) && badEvents.some(([, detail]) => /; position=\d+$/.test(detail)) && !json(badEvents).includes("병원") && badEvents.some(([, detail]) => detail === "invalid_json; chars=16") && !json(badEvents).includes("1234567"),
      `6 잘못된 JSON 본문의 스킬 사건(관리자 /ops-snapshot.json) = 문장 없이 ${json(badEvents)} (응답 ${badStatus.join("·")})`);
    // V148:C-33(Codex 3차 검토를 고치며 찾음): DB 가 카카오 기록 저장을 거절하면(검사 제약 — PostgREST 가 막힌 행 전체를 details 에 담는다) 그 오류 글이
    // 운영 사건(kakao_save_failed)의 상세로 남아, 관리자 /ops-snapshot.json 에 기록의 원문·메모가 보였다(실패 사례 저장을 꺼도). 세 목록 어디에도 원문이 없고
    // 오류 번호·제약 이름은 남는지 본다(설정 꺼짐·켜짐 모두 — 켜면 사용자 문장은 예전처럼 가린 표본 칸에만 남는다).
    for (const samples of ["0", "1"]) {
      fx.env.NLU_PERSIST_FAILURE_SAMPLES = samples;
      globalThis.__AB_OPS_EVENTS.length = 0;
      globalThis.__AB_SKILL_EVENTS.length = 0;
      globalThis.__AB_NLU_RUNTIME_EVENTS.length = 0;
      const memo = "시험 병원 진료비";
      let rejected = 0;
      const stop = intercept(({ url, method }) => {
        if (url.hostname !== "mock.supabase.co" || url.pathname !== "/rest/v1/transactions" || method !== "POST") return undefined;
        rejected += 1;
        return new Response(JSON.stringify({ code: "23514", details: `Failing row contains (t-v229148-c33, house-home, user-bin, 2026-07-15, expense, 12000, 의료, ${memo}, null, kakao, ${memo} 12000원).`, hint: null, message: 'new row for relation "transactions" violates check constraint "transactions_amount_check"' }), { status: 400, headers: { "content-type": "application/json" } });
      });
      let reply;
      try { reply = await kakao(fx, `${memo} 12000원`); } finally { stop(); }
      const res = await app.fetch(new Request(`${BASE}/ops-snapshot.json`, { headers: { cookie: admin, accept: "application/json" } }), fx.env, { waitUntil() {} });
      const snap = (await res.json()).snapshot || {};
      const saveFailed = (snap.events?.recent || []).filter((e) => e.kind === "kakao_save_failed").map((e) => e.detail);
      const shown = json([(snap.events?.recent || []).map((e) => e.detail), (snap.skill?.recent || []).map((e) => e.detail), (snap.nlu?.recent || []).map((e) => e.reason)]);
      t.ok(res.status === 200 && rejected >= 1 && saveFailed.length >= 1 && saveFailed.every((detail) => detail.includes('"code":"23514"') && detail.includes("transactions_amount_check") && detail.includes('"details":"[값 생략]"')) && !/병원|진료비/.test(shown),
        `6 V148:C-33 DB 가 거절한 카카오 기록의 오류 글(막힌 행 = 원문·메모)은 관리자 /ops-snapshot.json 에 남지 않는다 — 실패 사례 저장 ${samples === "1" ? "켜짐" : "꺼짐"} (저장 실패 ${json(saveFailed)} · 답 ${json(reply?.first)})`);
    }
    fx.env.NLU_PERSIST_FAILURE_SAMPLES = "0";
    fx.env.NLU_PERSIST_FAILURE_SAMPLES = "1";
    await kakao(fx, "이름변경");
    const on = await snapshot();
    fx.env.NLU_PERSIST_FAILURE_SAMPLES = "0";
    t.ok(on.skill.find((e) => e.kind === "clarify")?.utterance === "이름변경" && on.nlu[0]?.result === "clarify" && on.nlu[0]?.sample === "이름변경",
      `6 설정을 켜면 예전처럼 가린 문장을 남긴다(스킬 ${JSON.stringify(on.skill.find((e) => e.kind === "clarify")?.utterance)} · NLU ${JSON.stringify(on.nlu[0]?.sample)})`);
  }
  for (const utterance of ["이거 어떻게 써?", "커피 사먹음"]) {
    const r = await kakao(fx, utterance);
    t.eq(json(r.quick), json(["기록방법", "도움말 보기"]), `3 1:1 ‘${utterance}’ 바로답 = 기록방법·도움말 보기(예전 오늘기록 없음)`);
    t.ok(r.buttons.some((b) => b.label === "입력 예시 보기" && b.action === "webLink" && /\/kakao-guide$/.test(b.webLinkUrl || "")), `3 1:1 ‘${utterance}’ 입력 예시 보기 링크 단추는 그대로`);
  }
  // 낱말 없는 말(판별 EMPTY)도 못 알아들음 답이면 NO_MATCH 로 센다(독립 검토 — 단톡방의 빈 부름 EMPTY/ok 와 섞이지 않게).
  for (const utterance of ["?", "…"]) {
    const r = await kakao(fx, utterance);
    t.eq(r.seen, "NO_MATCH/fallback/no_match", `1 1:1 ‘${utterance}’ = 못 알아들음(NO_MATCH — 예전 EMPTY)`);
    t.eq(r.stored, "NO_MATCH/fallback", `1 1:1 ‘${utterance}’ 저장하는 관제 줄`);
  }
  // 1:1 의 ‘기록 없음’ 답(그날·이번 달·기간 요약)의 예시에도 ‘@말해가계부’ 가 없다(독립 검토 — 도움말만 고쳤었다).
  for (const utterance of ["어제 기록 보기", "이번달요약", "2025년 1월 요약"]) {
    const r = await kakao(fx, utterance);
    t.ok(r.text.includes("아직") && r.text.split("\n").includes("예) 커피 4500원") && !r.text.includes("@말해가계부"), `3 1:1 ‘${utterance}’ 기록 없음 답의 예시 = ‘예) 커피 4500원’ (${r.text.replace(/\n/g, " / ").slice(0, 90)})`);
  }
  const saved = await kakao(fx, "커피 4500원");
  t.ok(saved.seen.startsWith("TRANSACTION/ok/") && saved.text.includes("저장했어요"), `1 1:1 기록 글은 예전처럼 TRANSACTION/ok (${saved.seen})`);
  // 메모가 오류·되묻기 문구와 겹쳐도 저장 성공이고, 그 메모가 보이는 목록도 오류가 아니다(독립 검토 — 1:1 은 예전부터 오류로 셌다).
  for (const utterance of ["잠시 후 다시 갈 택시 8000원", "서버 오류 수리비 30000원"]) {
    const r = await kakao(fx, utterance);
    t.eq(r.seen, "TRANSACTION/ok/handled", `1 1:1 ‘${utterance}’ 저장 = TRANSACTION/ok (${r.first})`);
    t.eq(r.stored, "TRANSACTION/ok", `1 1:1 ‘${utterance}’ 저장하는 관제 줄`);
  }
  const again = await kakao(fx, "서버 오류 수리비 30000원");
  // V22.9.179(답 줄이기): 한 건 중복 답의 머리 줄은 ‘⚠️ 방금 저장한 기록과 같아 보여서 저장하지 않았어요.’ 이다(원래 문장 되풀이는 그대로).
  t.ok(again.text.includes("방금 저장한 기록과 같아 보여서 저장하지 않았어요") && again.text.includes("‘별도 구매 추가 서버 오류 수리비 30000원’") && again.seen === "TRANSACTION/ok/handled", `1 1:1 같은 기록을 다시 보낸 답(원래 문장을 따옴표로 되풀이) = TRANSACTION/ok (${again.seen})`);
  const today = await kakao(fx, "오늘기록");
  // V22.9.179(답 줄이기): 목록 줄은 ‘01번 커피 · 4,500원 · …’ 꼴이다.
  t.ok(today.text.includes("01번 커피 · 4,500원") && today.text.includes("서버 오류 수리비 · 30,000원") && today.seen.split("/")[1] === "ok", `1 1:1 그 메모가 보이는 오늘기록 = ok (${today.seen})`);
  const help = await kakao(fx, "도움말");
  t.ok(help.seen.startsWith("HELP/ok/") && help.text.includes("기록은 ‘점심 12000원’처럼 보내면 돼요.") && !help.text.includes("@말해가계부"), `3 1:1 도움말 예시에 @말해가계부 없음 (${help.text.replace(/\n/g, " / ").slice(0, 120)})`);
  const record = await kakao(fx, "기록하기");
  t.ok(record.text.includes("‘점심 12000원’처럼 보내면 바로 기록돼요.") && !record.text.includes("@말해가계부"), `3 1:1 기록하는 법 예시에 @말해가계부 없음 (${record.text.replace(/\n/g, " / ").slice(0, 120)})`);

  // 1:1 — 가계부가 없는 새 사람.
  for (const utterance of ["안녕", "점심 먹음"]) {
    const r = await kakao(fx, utterance, { user: "v229148-new-direct-user" });
    t.eq(r.seen, "FIRST_CONTACT/clarify/guided_clarification", `1 가계부 없는 새 사람 ‘${utterance}’ = 첫 안내(FIRST_CONTACT 되묻기 — 예전 UNKNOWN/ok)`);
    t.eq(r.stored, "FIRST_CONTACT/clarify", `1 새 사람 ‘${utterance}’ 저장하는 관제 줄`);
    t.eq(r.first, "친구와 함께 말 한마디로 기록하는 말해가계부입니다.", `1 새 사람 ‘${utterance}’ 첫 안내 글은 그대로`);
  }
  // Codex 검토: 가계부가 없는 사람의 ‘다른 가계부’(가계부 전환)도 같은 첫 안내를 낸다 — 예전에는 그 길만 표시가 없어 결과가 ok 였다.
  // 이름은 명령 이름(HOUSEHOLD_SWITCH) 그대로다 — 표시의 이름은 낱말 판별이 ‘알 수 없음’(UNKNOWN·EMPTY)일 때만 쓴다(skill-handler.js metricIntent).
  // ‘다른 가계부’ 는 낱말 판별이 UNKNOWN 이고 전환 명령의 낱말 목록(intent-nlu.js isHouseholdSwitchCommand)이 받는다 — 예전 UNKNOWN/ok(Codex 의 사례),
  // 이제 FIRST_CONTACT/clarify. ‘가계부 전환’ 은 낱말 판별이 HOUSEHOLD_SWITCH 라 이름은 그대로, 결과만 예전 ok → clarify.
  for (const [index, [utterance, name]] of [["다른 가계부", "FIRST_CONTACT"], ["가계부 전환", "HOUSEHOLD_SWITCH"]].entries()) {
    const r = await kakao(fx, utterance, { user: `v229148-new-switch-user-${index}` });
    t.eq(r.first, "친구와 함께 말 한마디로 기록하는 말해가계부입니다.", `6 새 사람 ‘${utterance}’ 은 첫 안내 글`);
    t.eq(`${r.seen} ${r.stored}`, `${name}/clarify/guided_clarification ${name}/clarify`, `6 새 사람 ‘${utterance}’ = 첫 안내의 되묻기(예전 ok) (${r.seen})`);
  }

  // 단톡방 — 새 방의 첫 호출자.
  const room = "v229148-first-record-room", owner = "v229148-room-owner";
  const empty = await kakao(fx, "@말해가계부", { user: owner, room });
  t.eq(empty.seen.split("/").slice(0, 2).join("/"), "EMPTY/ok", "1 단톡방 빈 멘션은 예전처럼 EMPTY/ok");
  const expectRoom = [
    ["@말해가계부 안녕", "GREETING/ok/handled", "안녕하세요 😊 무엇을 도와드릴까요?"],
    ["@말해가계부 이거 어떻게 써?", "NO_MATCH/fallback/no_match", "무슨 뜻인지 이해하지 못했어요. 아래처럼 보내 주세요."],
    ["@말해가계부 커피 사먹음", "NO_AMOUNT/fallback/no_amount", "내용과 금액을 한 문장으로 보내면 바로 기록돼요."],
    ["@말해가계부 수입으로 기록", "BUTTON_LABEL/fallback/button_label", "이 단추만으로는 어떤 기록인지 알 수 없어요."],
  ];
  for (const [utterance, seen, first] of expectRoom) {
    const r = await kakao(fx, utterance, { user: owner, room });
    t.eq(r.seen, seen, `1 단톡방 ‘${utterance}’ 관제 이름/결과/까닭(예전 UNKNOWN/ok)`);
    t.eq(r.stored, seen.split("/").slice(0, 2).join("/"), `1 단톡방 ‘${utterance}’ 저장하는 관제 줄`);
    // Codex 검토: 답의 첫 줄을 그대로 대조한다(예전에는 글 어디든 들어 있으면 통과 — 앞에 다른 줄이 붙거나 둘째 말풍선으로 밀려도 몰랐다).
    t.eq(r.first, first, `1 단톡방 ‘${utterance}’ 답 첫 줄은 예전과 같다`);
    t.eq(r.sample, "", `6 단톡방 ‘${utterance}’ 메모리의 최근 사건에 문장이 없다`);
  }
  const roomNoMatch = await kakao(fx, "@말해가계부 이거 어떻게 써?", { user: owner, room });
  // V22.9.187(첫 10분 설계서 3-3): 단톡방의 못 알아들음 답은 링크 단추([입력 예시 보기]) 대신 맨 끝에 [기록하기](입력창에 봇 부르기)를 단다. 1:1 은 위처럼 링크 그대로다.
  t.eq(json(roomNoMatch.buttons.map((b) => [b.label, b.action])), json([["기록방법", "message"], ["도움말 보기", "message"], ["기록하기", "mention"]]), "3 단톡방 못 알아들음 단추 = 기록방법·도움말 보기·기록하기(봇 부르기)");
  t.ok(roomNoMatch.text.includes("예) @말해가계부 점심 12000원"), "3 단톡방 예시에는 봇 부르기가 그대로 붙는다(V22.9.134 M-1)");
  const roomHelp = await kakao(fx, "@말해가계부 도움말 보기", { user: owner, room });
  t.ok(roomHelp.text.includes("방금 쓴 돈을 한 줄로 보내 보세요") && roomHelp.text.includes("예) @말해가계부 점심 12000원"), "3 기록이 없는 단톡방의 도움말은 첫 카드이고 예시에는 봇 부르기가 붙는다(V22.9.187)");
  const roomAllMenu = await kakao(fx, "@말해가계부 전체메뉴", { user: owner, room });
  t.ok(roomAllMenu.text.includes("기록은 @말해가계부 점심 12000원 처럼 보내면 돼요."), "3 단톡방 전체메뉴(예전 도움말)의 예시는 그대로(@말해가계부)");
  const roomQuestion = await kakao(fx, "@말해가계부 ?", { user: owner, room });
  t.eq(`${roomQuestion.seen} ${roomQuestion.stored}`, "NO_MATCH/fallback/no_match NO_MATCH/fallback", "1 단톡방 ‘@말해가계부 ?’ = 못 알아들음(빈 부름 EMPTY/ok 와 따로)");
  const roomEmptyDay = await kakao(fx, "@말해가계부 어제 기록 보기", { user: owner, room });
  t.ok(roomEmptyDay.text.split("\n").includes("예) @말해가계부 커피 4500원"), "3 단톡방 기록 없음 답의 예시는 그대로(@말해가계부 커피 4500원)");
  // V22.9.187: 기록이 없는 방의 ‘가계부만들기’ 는 ‘따로 만들지 않아도 …’ 카드(ok)이고, 예전 물음은 그 카드의 [가계부 하나 더 만들기] 가 연다.
  const createCard = await kakao(fx, "@말해가계부 가계부만들기", { user: owner, room });
  t.ok(createCard.text.includes("따로 만들지 않아도 바로 쓸 수 있어요") && createCard.stored === "CREATE_HOUSEHOLD/ok", `2 기록이 없는 단톡방의 ‘가계부만들기’ 카드 = ok (${createCard.seen} · ${createCard.stored})`);
  const create = await kakao(fx, "@말해가계부 가계부 하나 더 만들기", { user: owner, room });
  // 머리의 이름은 낱말 판별 이름(HOUSEHOLD_CREATE)이고 저장 줄은 CREATE_HOUSEHOLD 다(ops-telemetry.js nluDiagnosticFields).
  t.ok(create.seen.endsWith("/clarify/guided_clarification") && create.stored === "CREATE_HOUSEHOLD/clarify", `2 단톡방 흐름을 여는 물음은 1:1 처럼 clarify (${create.seen} · ${create.stored})`);
  await kakao(fx, "@말해가계부 취소", { user: owner, room });
  const roomSaved = await kakao(fx, "@말해가계부 커피 4500원", { user: owner, room });
  t.ok(roomSaved.seen.startsWith("TRANSACTION/ok/") && roomSaved.text.includes("저장했어요"), `1 단톡방 기록은 예전처럼 TRANSACTION/ok (${roomSaved.seen})`);
}));

// 단톡방 — 월요일의 그날 첫 기록은 답에 [지난주 요약] 단추가 붙어 카드가 된다(V22.9.123). 이 판이 카드를 읽게 되면서 메모가 오류·되묻기
// 문구로 읽혔다(독립 검토 — 2026-11-30 월요일 픽스처). 저장한 답은 표시가, 그 메모가 보이는 목록은 기록 줄 빼기가 막는다.
for (const [index, memo] of ["서버 오류 수리비 30000원", "잠시 후 다시 갈 커피 4500원", "어떤 커피 4500원"].entries()) {
  await withClock("2026-11-29", () => fixture(async (fx) => {
    Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0" });
    const room = `v229148-monday-room-${index}`, owner = `v229148-monday-owner-${index}`;
    await kakao(fx, "@말해가계부", { user: owner, room });
    await kakao(fx, "@말해가계부 우유 2000원", { user: owner, room }); // 일요일 — 이 방의 첫 기록(첫 답의 길)
    globalThis.__AB_QA_FIXED_NOW_MS += 24 * 3600 * 1000; // 2026-11-30 월요일
    const r = await kakao(fx, `@말해가계부 ${memo}`, { user: owner, room });
    t.ok(r.labels.includes("지난주 요약") && r.text.includes("저장했어요"), `1 단톡방 월요일 첫 기록 ‘${memo}’ 답은 [지난주 요약] 단추가 붙은 카드 (${r.labels.join(",")})`);
    t.eq(`${r.seen} ${r.stored}`, "TRANSACTION/ok/handled TRANSACTION/ok", `1 단톡방 월요일 첫 기록 ‘${memo}’ = 저장 성공(메모가 오류·되묻기 문구와 겹쳐도)`);
    const list = await kakao(fx, "@말해가계부 오늘기록", { user: owner, room });
    t.ok(list.text.includes(memo.replace(/ [0-9]+원$/, "")) && list.seen.split("/")[1] === "ok", `1 단톡방 그 메모가 보이는 오늘기록 = ok (${list.seen})`);
  }));
}
// 가계부 이름도 사용자가 정한 글이다 — ‘가계부: 서버 오류 대응팀’ 줄은 기록 줄이 아니라 문구 판정에 남는다. 저장한 답은 표시가 지킨다
// (transaction-save.js kakaoSavedReplyV229148 — 한 건·중복·여러 건 세 길).
await withClock("2026-11-27", () => fixture(async (fx) => {
  Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0" });
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  fx.db.households.find((row) => row.id === "house-home").name = "서버 오류 대응팀";
  // V22.9.179(답 줄이기): 한 건 중복 답은 ‘중복 저장 안 함’ 대신 ‘방금 저장한 기록과 같아 보여서 저장하지 않았어요.’ 이다(이 계정은 가계부가 둘이라 1:1 에도 가계부 줄이 있다).
  for (const [label, utterance, says] of [["한 건", "커피 4500원", "저장했어요"], ["같은 기록 다시", "커피 4500원", "저장하지 않았어요"], ["여러 건", "택시 8000원\n점심 12000원", "새로 저장 2건"]]) {
    const r = await kakao(fx, utterance);
    t.ok(r.text.includes("서버 오류 대응팀") && r.text.includes(says), `1 가계부 이름 ‘서버 오류 대응팀’ 이 저장 답(${label})에 보인다 (${r.first})`);
    t.eq(`${r.seen} ${r.stored}`, "TRANSACTION/ok/handled TRANSACTION/ok", `1 가계부 이름이 오류 문구와 겹쳐도 저장(${label}) = TRANSACTION/ok`);
  }
  // 저장한 답이 아닌 목록(표시 없음)은 이름 줄 빼기가 지킨다.
  const list = await kakao(fx, "오늘기록");
  t.ok(list.text.includes("가계부: 서버 오류 대응팀") && list.seen.split("/")[1] === "ok", `1 가계부 이름 ‘서버 오류 대응팀’ 이 보이는 오늘기록 = ok (${list.seen})`);
  // Codex 검토: 1:1 시작 카드의 ‘지금 가계부: 이름’ 줄도 뺀다(예전 error).
  const start = await kakao(fx, "시작");
  t.ok(start.text.includes("지금 가계부: 서버 오류 대응팀") && start.seen.split("/")[1] === "ok", `6 1:1 시작 카드의 ‘지금 가계부: 서버 오류 대응팀’ = ok (${start.seen})`);
}));
// Codex 검토: 단톡방 가계부 이름이 오류 문구와 겹치고 따옴표까지 품은 때 — 참여 안내(‘이 방 가계부 ‘…’에 참여했어요.’)·도움말·시작 카드의 이름 줄.
await withClock("2026-11-27", () => fixture(async (fx) => {
  Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0" });
  const room = "v229148-codex-name-room", owner = "v229148-codex-room-owner";
  const before = new Set(fx.db.households.map((row) => row.id));
  await kakao(fx, "@말해가계부", { user: owner, room });
  const created = fx.db.households.filter((row) => !before.has(row.id));
  const name = "모임 ‘개발’ 서버 오류 대응팀";
  for (const row of created) row.name = name;
  t.eq(created.length, 1, "6 새 방의 첫 호출로 방 가계부 하나가 생긴다");
  const linkJoin = await kakao(fx, "@말해가계부 웹가계부", { user: "v229148-codex-room-second", room });
  t.ok(linkJoin.text.includes(`이 방 가계부 ‘${name}’에 참여했어요.`) && linkJoin.seen.split("/")[1] === "ok", `6 단톡방 참여 안내의 겹친 따옴표 이름 = ok (${linkJoin.seen} · ${linkJoin.first})`);
  // V22.9.187: 기록이 없는 방에서 셋째 사람의 도움말은 참여 한 줄 + 첫 카드이고, 도움말 카드의 ‘이 방 가계부: …’ 줄은 그 방에 기록이 생긴 뒤에 본다(아래 끝).
  const help = await kakao(fx, "@말해가계부 도움말 보기", { user: "v229148-codex-room-third", room });
  t.ok(help.text.includes(`이 방 가계부 ‘${name}’에 참여했어요.`) && help.seen.split("/")[1] === "ok", `6 단톡방 첫 카드 앞 참여 줄의 ‘이 방 가계부 ‘${name}’’ = ok (${help.seen})`);
  const start = await kakao(fx, "@말해가계부 시작", { user: owner, room });
  t.ok(start.text.includes(`이 방 가계부: ${name}`) && start.seen.split("/")[1] === "ok", `6 단톡방 시작 카드의 ‘이 방 가계부: ${name}’ = ok (${start.seen})`);
  await kakao(fx, "@말해가계부 커피 4500원", { user: owner, room });
  const helpCard = await kakao(fx, "@말해가계부 도움말 보기", { user: owner, room });
  t.ok(helpCard.text.includes("말해가계부 도움말") && helpCard.text.includes(`이 방 가계부: ${name}`) && helpCard.seen.split("/")[1] === "ok", `6 기록이 있는 단톡방 도움말 카드의 ‘이 방 가계부: ${name}’ = ok (${helpCard.seen})`);
}));
// Codex 검토: 실패 사례 저장을 켠 때만 메모리의 최근 사건에 가린 문장이 남는다(꺼진 때는 위에서 본다).
await withClock("2026-11-27", () => fixture(async (fx) => {
  Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "1", NLU_STORE_REDACTED_TEXT: "0" });
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  const failed = await kakao(fx, "이거 어떻게 써?");
  t.ok(failed.eventResult === "fallback" && failed.sample === "이거 어떻게 써?", `6 실패 사례 저장을 켜면 못 알아들은 문장이 메모리의 최근 사건에 남는다 (${JSON.stringify(failed.sample)})`);
  const saved = await kakao(fx, "커피 4500원");
  t.ok(saved.eventResult === "ok" && saved.sample === "", "6 저장한 말은 켜져 있어도 남기지 않는다(예전과 같다)");
}));

// 6-a″ 후보가 둘인 실제 가계부 고르기 답(Codex 2차 검토): 가계부 이름 ‘서버 오류 대응팀’ 이 목록 줄(‘1. 서버 오류 대응팀 · 소유자’)로 되풀이돼도
// 오류가 아니라 고르기(clarify)다 — 예전 error/safe_error_response. 운영과 같은 코드로 보낸 답 그대로.
await withClock("2026-11-27", () => fixture(async (fx) => {
  Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0" });
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  fx.db.households.find((h) => h.id === "house-trip").name = "서버 오류 대응팀";
  for (const [utterance, seen] of [["다른 가계부", "UNKNOWN/clarify/guided_clarification"], ["가계부 전환", "HOUSEHOLD_SWITCH/clarify/guided_clarification"]]) {
    const r = await kakao(fx, utterance);
    t.ok(r.text.split("\n").includes("1. 서버 오류 대응팀 · 소유자") && r.quick.length === 3 && r.seen === seen && r.stored === seen.split("/").slice(0, 2).join("/"),
      `6-a″ 후보 둘의 가계부 고르기 ‘${utterance}’ = ${seen}(예전 error/safe_error_response) (${r.seen} · ${r.text.split("\n").slice(0, 2).join(" / ")})`);
  }
}));
// 6-a″ 참여 취소의 승인 대기 목록(skill-handler.js — 2차 고침 뒤 확인하다 더 찾음): 승인 대기 가계부 둘 가운데 하나의 이름이 ‘서버 오류 대응팀’ 이어도
// CANCEL/ok(운영 V22.9.147 과 앞 고침은 CANCEL/error). 고르기 흐름이 열려 있지 않은 새 픽스처에서 보낸다.
await withClock("2026-11-27", () => fixture(async (fx) => {
  Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0" });
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  for (const [id, name] of [["house-v229148-pending-1", "서버 오류 대응팀"], ["house-v229148-pending-2", "주말 모임"]]) {
    fx.db.households.push({ ...fx.db.households.find((h) => h.id === "house-trip"), id, name, invite_code: `P${id.slice(-1)}V229148` });
    fx.db.household_members.push({ household_id: id, user_id: "user-bin", role: "pending", created_at: "2026-11-27T00:00:00.000Z" });
  }
  const cancel = await kakao(fx, "참여 취소");
  t.ok(cancel.text.split("\n").slice(0, 3).join("|") === "승인 대기 중인 가계부가 2개예요.|1. 서버 오류 대응팀|2. 주말 모임" && cancel.seen === "CANCEL/ok/handled" && cancel.stored === "CANCEL/ok",
    `6-a″ 참여 취소의 승인 대기 목록(이름 ‘서버 오류 대응팀’) = CANCEL/ok (${cancel.seen} · 저장 ${cancel.stored} · ${json(cancel.text.split("\n").slice(0, 3))})`);
}));

// 6-a‴ 가계부 만들기의 이름 제안(Codex 3차 검토 — guided-flows.js ‘예: ${suggestion}’, suggestion = suggestedHouseholdName(종류, 카카오 별명)): 별명이
// ‘서버 오류 대응팀’ 이어도 ‘민지’ 와 같은 결과다(앞 고침 UNKNOWN/error). 가계부가 없는 새 사람이 ‘가계부 만들기’ → ‘5’(직접 입력)를 보낸다.
await withClock("2026-11-27", () => fixture(async (fx) => {
  Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0" });
  const results = [];
  for (const [index, nickname] of ["민지", "서버 오류 대응팀"].entries()) {
    const user = `v229148-r3-nickname-${index}`;
    await kakao(fx, "가계부 만들기", { user, nickname });
    results.push(await kakao(fx, "5", { user, nickname }));
  }
  const [plain, named] = results;
  t.ok(plain.text.includes("예: 민지 가계부") && named.text.includes("예: 서버 오류 대응팀 가계부") && named.seen === plain.seen && named.stored === plain.stored && !/error/.test(named.seen + named.stored),
    `6-a‴ 이름 제안의 별명 ‘서버 오류 대응팀’ = 별명 ‘민지’ 와 같은 ${named.seen} · 저장 ${named.stored} (민지 ${plain.seen} · ${plain.stored})`);
}));

// 6-i Codex 4차 검토(실제 흐름 — 픽스처, 운영과 같은 코드). 관리자 /ops-snapshot.json 을 그대로 읽는다.
await withClock("2026-11-27", () => fixture(async (fx) => {
  Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0",
    ADMIN_PASSWORD: "qa-v229148-r4-admin", ADMIN_SESSION_SECRET: "qa-v229148-r4-admin-session", ADMIN_API_TOKEN: "qa-v229148-r4-admin-token" });
  putSetting(fx, "kakao_selected_household_v2251:user-bin", "house-home");
  const login = await post(fx, "/login", { password: fx.env.ADMIN_PASSWORD, return_to: "/admin-view" }, { cookie: "" });
  const admin = (login.setCookie.match(/ab_admin=[^;,]+/) || [""])[0];
  const snapshot = async () => {
    const res = await app.fetch(new Request(`${BASE}/ops-snapshot.json`, { headers: { cookie: admin, accept: "application/json" } }), fx.env, { waitUntil() {} });
    return { status: res.status, ...((await res.json()).snapshot || {}) };
  };
  // C-42: 스킬 사건 상세의 요청 번호(서버가 만든 UUID)는 가리지 않아 NLU 사건의 request_id 칸과 이을 수 있다(앞 고침은 ‘[사용자식별자]’ 로 가렸다).
  {
    for (const name of ["__AB_SKILL_EVENTS", "__AB_NLU_RUNTIME_EVENTS"]) globalThis[name].length = 0;
    const r = await kakao(fx, "안녕");
    const snap = await snapshot();
    const kinds = (snap.skill?.recent || []).filter((e) => e.detail.startsWith(`request_id=${r.requestId}; `)).map((e) => e.kind);
    t.ok(snap.status === 200 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(r.requestId) && kinds.includes("received") && kinds.includes("ok") && (snap.nlu?.recent || []).some((e) => e.request_id === r.requestId),
      `6-i C-42 요청 번호 ${r.requestId} 로 스킬 사건(${kinds.join("·") || "없음"})과 NLU 사건을 잇는다`);
  }
  // C-38: 중복으로 건너뛴 기록과 저장 거절이 한 요청에 섞여도(실패 사례 저장 꺼짐) 관리자 스냅샷 어디에도 메모가 없다 — 중복 사건의 상세는 비운다(V148:C-51).
  {
    const memo = "시험 병원 진료비";
    await kakao(fx, `${memo} 12000원`);
    for (const name of ["__AB_OPS_EVENTS", "__AB_SKILL_EVENTS", "__AB_NLU_RUNTIME_EVENTS", "__AB_DUPLICATE_EVENTS"]) globalThis[name].length = 0;
    let rejected = 0;
    const stop = intercept(({ url, method }) => {
      if (url.hostname !== "mock.supabase.co" || url.pathname !== "/rest/v1/transactions" || method !== "POST") return undefined;
      rejected += 1;
      return new Response(JSON.stringify({ code: "23514", details: "Failing row contains (t-x, 커피 4500원).", hint: null, message: 'new row for relation "transactions" violates check constraint "transactions_amount_check"' }), { status: 400, headers: { "content-type": "application/json" } });
    });
    let mixed;
    try { mixed = await kakao(fx, `${memo} 12000원\n커피 4500원`); } finally { stop(); }
    const snap = await snapshot();
    const duplicates = (snap.duplicates?.recent || []).map((e) => [e.kind, e.detail]);
    t.ok(snap.status === 200 && rejected >= 1 && duplicates.length >= 1 && duplicates.every(([kind, detail]) => kind === "duplicate_skipped" && detail === "") && !/병원|진료비/.test(json(snap)),
      `6-i C-38 중복 + 저장 거절 요청(답 ${json(mixed.first)}) 뒤 관리자 스냅샷 전체에 메모가 없다 — 중복 사건 ${json(duplicates)}`);
  }
  // C-40: 분류 이름이 ‘예: 점심’ 이어도 예산 금액 물음은 되묻기다 — 이름 ‘식비’ 와 같은 결과(앞 고침은 그 줄을 예시 줄로 빼 ok 로 셌다). 결과는 물음을 만든 곳이 적는다.
  {
    // 분류 표가 있으면 표에서, 없으면(운영과 같은 부재 모드) 설정 custom_categories:<가계부> 에서 읽는다(settings/categories-keywords.js fetchCustomCategories).
    fx.db.accountbook_categories.push({ id: "cat-v229148-r4", household_id: "house-home", name: "예: 점심", type: "expense", sort_order: 90, created_at: "2026-11-01T00:00:00Z" });
    const stored = fx.db.accountbook_settings.find((row) => row.key === "custom_categories:house-home")?.value;
    const storedList = typeof stored === "string" ? JSON.parse(stored || "[]") : Array.isArray(stored) ? stored : [];
    putSetting(fx, "custom_categories:house-home", JSON.stringify([...storedList, { id: "cat-v229148-r4", name: "예: 점심", type: "expense" }]));
    const ask = async (category) => {
      await kakao(fx, "예산설정");
      await kakao(fx, "카테고리별 예산");
      const asked = await kakao(fx, category);
      await kakao(fx, "취소");
      return asked;
    };
    const plain = await ask("식비"), example = await ask("예: 점심");
    t.ok(plain.first === "식비 예산을 얼마로 설정할까요?" && example.first === "예: 점심 예산을 얼마로 설정할까요?" && plain.seen.split("/")[1] === "clarify" && example.seen === plain.seen && example.stored === plain.stored,
      `6-i C-40 분류 ‘예: 점심’ 의 예산 금액 물음 = ‘식비’ 와 같은 ${example.seen} · 저장 ${example.stored}`);
  }
  // C-52: 단톡방에서도 같다 — 단톡방 답은 예시 줄 꼴(‘예: …’)의 줄에 ‘@말해가계부’ 를 붙이므로(‘예: @말해가계부 점심 예산을 …’) 표시를 단톡방 변환을
  // 되돌린 꼴로도 견준다(앞 고침은 1:1 만 보아 단톡방에서는 표시가 맞지 않고 예시 줄 빼기로 ok 로 셌다).
  {
    const room = "room-v229148-r5-budget", user = "v229148-r5-budget-owner";
    const before = new Set(fx.db.households.map((row) => row.id));
    await kakao(fx, "@말해가계부", { user, room });
    const created = fx.db.households.filter((row) => !before.has(row.id));
    for (const household of created) {
      fx.db.accountbook_categories.push({ id: `cat-v229148-r5-${household.id}`, household_id: household.id, name: "예: 점심", type: "expense", sort_order: 90, created_at: "2026-11-01T00:00:00Z" });
      putSetting(fx, `custom_categories:${household.id}`, JSON.stringify([{ id: `cat-v229148-r5-${household.id}`, name: "예: 점심", type: "expense" }]));
    }
    const ask = async (category) => {
      await kakao(fx, "@말해가계부 예산설정", { user, room });
      await kakao(fx, "@말해가계부 카테고리별 예산", { user, room });
      const asked = await kakao(fx, `@말해가계부 ${category}`, { user, room });
      await kakao(fx, "@말해가계부 취소", { user, room });
      return asked;
    };
    const plain = await ask("식비"), example = await ask("예: 점심");
    t.ok(created.length >= 1 && plain.first.includes("식비 예산을 얼마로 설정할까요?") && example.first.includes("점심 예산을 얼마로 설정할까요?") && example.first !== "예: 점심 예산을 얼마로 설정할까요?"
      && plain.seen.split("/")[1] === "clarify" && example.seen === plain.seen && example.stored === plain.stored,
      `6-j C-52 단톡방에서도 분류 ‘예: 점심’ 의 예산 금액 물음(첫 줄 ${json(example.first)}) = ‘식비’ 와 같은 ${example.seen} · 저장 ${example.stored}`);
  }
  // C-46(고치며 찾음): 별도 구매의 후보·조회·저장 답은 기록의 분류·메모·결제수단을 따옴표 없이 되풀이한다 — 메모 ‘서버 오류 수리비’ 여도 ‘동네 커피’ 와
  // 같은 결과다(앞 고침은 오류로 셌다). 결과는 답을 만든 곳이 적는다(separate-purchase.js kakaoSeparateHandledTextV229148).
  {
    const separate = async (memo) => {
      await kakao(fx, `${memo} 30000원`);
      await kakao(fx, `${memo} 30000원`);
      const candidate = await kakao(fx, `별도 구매 추가 ${memo} 30000원`);
      const confirm = candidate.quickMessages.find((text) => /^별도 구매 확인 [a-f0-9]{16}$/.test(text)) || "";
      const status = await kakao(fx, `별도 구매 조회 ${confirm.split(" ").at(-1)}`);
      const saved = await kakao(fx, confirm);
      return [candidate, status, saved];
    };
    const plain = await separate("동네 커피"), named = await separate("서버 오류 수리비");
    const firsts = ["같은 내용의 별도 구매 후보입니다. 아직 추가하지 않았어요.", "아직 추가하지 않은 별도 구매 후보입니다.", "별도 구매 한 건을 저장했어요."];
    t.ok(named.every((r, i) => r.first === firsts[i] && plain[i].first === firsts[i] && r.text.includes("서버 오류 수리비") && r.seen === plain[i].seen && r.stored === plain[i].stored && r.seen.split("/")[1] === "ok"),
      `6-i C-46 메모 ‘서버 오류 수리비’ 의 별도 구매 후보·조회·저장 답 = ‘동네 커피’ 와 같은 ${named.map((r) => r.seen).join(" · ")} (동네 커피 ${plain.map((r) => r.seen).join(" · ")})`);
  }
  // C-39: 기간 요약의 카테고리·지출자 줄과 정산의 보낼 돈·사람별 줄(글머리표 금액 줄)에 구성원·분류 이름이 오류 문구와 겹쳐도 이름 ‘민지’·‘철수’ 와 같은 결과.
  {
    fx.db.transactions.push({ id: "t-v229148-r4-wifi", household_id: "house-home", user_id: "user-wifi", transaction_date: "2026-11-26", type: "expense", amount: 30000, category: "수리", memo: "부품", payment_method: "카드", source: "web", raw_text: "", created_at: "2026-11-26T01:00:00Z" });
    const results = [];
    for (const [bin, wifi, category] of [["민지", "철수", "수리"], ["서버 오류 대응팀", "잠시 후 다시 모임", "서버 오류 수리"]]) {
      putSetting(fx, "member_aliases:house-home", JSON.stringify({ "user-bin": bin, "user-wifi": wifi }));
      fx.db.transactions.find((row) => row.id === "t-v229148-r4-wifi").category = category;
      results.push([await kakao(fx, "이번 주 요약"), await kakao(fx, "정산")]);
    }
    const [plain, named] = results;
    t.ok(named[0].text.includes("• 서버 오류 대응팀: ") && named[0].text.includes("• 서버 오류 수리: 30,000원") && named[0].text.includes("• 잠시 후 다시 모임: 30,000원")
      && named[1].text.includes("• 서버 오류 대응팀: 낸 돈 ") && named[1].text.includes("• 잠시 후 다시 모임: 낸 돈 30,000원 → ") && /• (?:서버 오류 대응팀|잠시 후 다시 모임) → (?:서버 오류 대응팀|잠시 후 다시 모임): [\d,]+원/.test(named[1].text)
      && named.every((r, i) => r.seen === plain[i].seen && r.stored === plain[i].stored && r.seen.split("/")[1] === "ok"),
      `6-i C-39 기간 요약·정산의 이름 줄(‘서버 오류 대응팀’·‘잠시 후 다시 모임’·분류 ‘서버 오류 수리’) = 이름 ‘민지’·‘철수’ 와 같은 ${named.map((r) => r.seen).join(" · ")} (민지·철수 ${plain.map((r) => r.seen).join(" · ")})`);
  }
}));

// 6-k 기록 줄이 든 답의 표시(Codex 6차 검토 — V148:C-64, 실제 길 — 픽스처, 운영과 같은 코드): 웹에서 고친 메모에 줄 바꿈이 든 기록(‘서버 오류 수리⏎부품’·
// ‘부품⏎잠시 후 다시’)의 오늘기록·수정 창·취소·삭제·복구 답은 메모 ‘점심’ 과 관제 결과(이름/결과/까닭·저장하는 관제 줄)가 같다 — 1:1·단톡방. 5차 고침은 둘째
// 줄의 기록 꼴만 알아보아 첫 줄 ‘서버 오류 수리’ 를 봇 말로 읽어 삭제 성공을 error 로 셌다.
{
  const memoRun = (memo, room) => withClock("2026-11-27", () => fixture(async (fx) => {
    Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0" });
    const user = "v229148-r6-memo-owner", roomKey = room ? "v229148-r6-memo-room" : "";
    const say = (text) => kakao(fx, room ? `@말해가계부 ${text}` : text, { user, room: roomKey });
    if (room) await kakao(fx, "@말해가계부", { user, room: roomKey });
    const saved = await say("점심 5000원");
    const tx = fx.db.transactions.at(-1);
    if (tx) tx.memo = memo;
    const steps = { saved: `${saved.seen} ${saved.stored}`, memoSet: tx?.memo === memo };
    for (const [name, text] of [["list", "오늘기록"], ["menu", "수정 01번"], ["cancel", "취소"], ["delete", "삭제 01번"], ["restore", "복구"]]) {
      const r = await say(text);
      steps[name] = `${r.seen} ${r.stored}`;
      steps[`${name}Text`] = r.text;
    }
    return steps;
  }));
  const keys = ["saved", "list", "menu", "cancel", "delete", "restore"];
  for (const room of [true, false]) {
    const runs = [];
    for (const memo of ["점심", "서버 오류 수리\n부품", "부품\n잠시 후 다시"]) runs.push(await memoRun(memo, room));
    const differ = runs.slice(1).map((run) => keys.filter((key) => run[key] !== runs[0][key]).map((key) => `${key} ${run[key]}`).join(", ")).filter(Boolean);
    const shown = runs.slice(1).every((run) => run.memoSet && run.listText.includes("서버 오류 수리") !== run.listText.includes("잠시 후 다시") && run.deleteText.includes("삭제했어요"));
    t.ok(!differ.length && shown && runs[0].delete.split(" ")[0].split("/")[1] === "ok" && runs[0].list.split(" ")[0].split("/")[1] === "ok",
      `6-k C-64 ${room ? "단톡방" : "1:1"} 여러 줄 메모 기록의 오늘기록·수정 창·취소·삭제·복구 관제 결과 = 메모 ‘점심’ 과 같다 (${keys.map((key) => `${key} ${runs[0][key]}`).join(" · ")}${differ.length ? ` — 다름: ${differ.join(" / ")}` : ""})`);
  }
}

// 6-k 지우지 못한 답의 관제 결과(V148:C-73, 실제 길 — 픽스처, 운영과 같은 코드): 삭제 명령(‘삭제 01번’)과 수정 창의 삭제(‘수정 01번’ → ‘7’)에서 감사 RPC 가
// 거절하면 저장 실패(error/save_failed), 지운 뒤 응답을 잃으면 결과 모름(error/save_uncertain) — 1:1·단톡방. 저장하는 관제 줄도 error, 답 글은 그대로. 앞 판은 ok 로 셌다.
// V22.9.181 ④: 수정 창의 삭제는 조건부 삭제 함수를 부른다(한 줄 삭제는 예전 함수 그대로) — 길마다 그 함수에 실패를 끼운다.
{
  const failRun = (room, steps, mode, rpcName) => withClock("2026-11-27", () => fixture(async (fx) => {
    Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0" });
    const user = "v229148-c73-owner", roomKey = room ? "v229148-c73-room" : "";
    const say = (text) => kakao(fx, room ? `@말해가계부 ${text}` : text, { user, room: roomKey });
    if (room) await kakao(fx, "@말해가계부", { user, room: roomKey });
    await say("점심 5000원");
    for (const step of steps.slice(0, -1)) await say(step);
    let armed = 1;
    const restore = intercept(async ({ url, forward }) => {
      if (!armed || !url.pathname.endsWith(`/${rpcName}`)) return null;
      armed = 0;
      if (mode === "uncertain") { await forward(); return failure(503, "lost after commit"); }
      return failure(400, "transaction_not_found");
    });
    let r = null;
    try { r = await say(steps.at(-1)); } finally { restore(); }
    return { seen: r.seen, stored: r.stored, text: r.text, fired: !armed };
  }));
  const rows = [];
  let good = true;
  for (const room of [false, true]) {
    for (const [path, steps, rpcName] of [["삭제 명령", ["삭제 01번"], "accountbook_delete_transaction_v227"], ["수정 창 삭제", ["수정 01번", "7"], "accountbook_delete_transaction_if_v22988"]]) {
      for (const [mode, expected, firstLine] of [["rejected", "error/save_failed", "기록을 지우지 않았어요. 저장소가 삭제 요청을 거절했어요."], ["uncertain", "error/save_uncertain", "삭제 결과를 확인하지 못했어요."]]) {
        const r = await failRun(room, steps, mode, rpcName);
        const got = r.seen.split("/").slice(1).join("/");
        const ok = r.fired && got === expected && !!r.stored && r.stored.split(",").every((stored) => stored.endsWith("/error")) && r.text.includes(firstLine);
        if (!ok) good = false;
        rows.push(`${room ? "단톡방" : "1:1"} ${path} ${mode} ${r.seen} ${r.stored}${ok ? "" : ` (답 ${json(r.text.slice(0, 80))}·RPC ${r.fired})`}`);
      }
    }
  }
  t.ok(good, `6-k C-73 실제 길에서 지우지 못한 답의 관제 결과 = 저장 실패·결과 모름, 저장하는 관제 줄도 error, 답 글 그대로 (${rows.join(" · ")})`);
}
// 6-l 실제 길(V148:C-76·C-77·C-78·C-82·C-84 — 픽스처, 운영과 같은 코드, 1:1·단톡방): 메모에 주소가 든 기록의 수정 창은 처리함, ‘복구’ 의 거래 넣기를 저장소가 거절하면 저장 실패·결과를 모르면 결과 모름(앞 판은
// ok), ‘방금’ 이 가리킬 기록을 정하려고 읽는 감사 기록을 읽지 못하면 처리 중 오류(앞 판은 ok), 메모에 판정 낱말이 든 여러 건 저장 답은 저장(표시), 그사이 바뀐 기록의
// 답은 저장한 다음 창의 바로답([선택한 기록 보기][취소] — 이름·보낼 말 그대로)을 단다. 답 글은 앞 판과 같다.
{
  const run = (room, task) => withClock("2026-11-27", () => fixture(async (fx) => {
    Object.assign(fx.env, { KAKAO_SKILL_SECRET: SKILL_SECRET, NLU_METRICS_ENABLED: "1", NLU_PERSIST_FAILURE_SAMPLES: "0", NLU_STORE_REDACTED_TEXT: "0" });
    const user = "v229148-r7-owner", roomKey = room ? "v229148-r7-room" : "";
    const say = (text) => kakao(fx, room ? `@말해가계부 ${text}` : text, { user, room: roomKey });
    if (room) await kakao(fx, "@말해가계부", { user, room: roomKey });
    return task(say, fx, user);
  }));
  const failing = (say, matcher, response, utterance) => {
    let armed = 1;
    const restore = intercept(async (request) => {
      if (!armed || !matcher(request)) return null;
      armed = 0;
      return response();
    });
    return say(utterance).then((r) => ({ ...r, fired: !armed })).finally(restore);
  };
  const result = (r) => r.seen.split("/").slice(1).join("/");
  // 한 요청 = 저장하는 관제 줄(record_nlu_metric) 한 줄(V148:C-90 — 7차 검사는 모든 줄이 오류인지만 보아, 복구하지 못한 답이 수정 흐름의 진단과 요청 집계로 오류 두 줄이
  // 돼도 지났다).
  const storedError = (r) => r.stored.split(",").filter(Boolean).length === 1 && r.stored.endsWith("/error");
  const rows = [];
  let good = true;
  const check = (ok, line) => { if (!ok) good = false; rows.push(`${line}${ok ? "" : " (다름)"}`); };
  for (const room of [false, true]) {
    const where = room ? "단톡방" : "1:1";
    // rejected·uncertain: 거래 넣기를 저장소가 거절(400)·결과를 모름(503, 다시 읽어도 없음). lock: 잠금 함수(accountbook_claim_operation)가 503 — 넣기를 시작하지 않았다.
    // reread: 넣기 503 뒤 다시 읽기도 503 — 넣었는지 모른다(V148:C-91 — 7차 고침은 lock 을 결과 모름, reread 를 저장 실패로 셌다).
    // import-rejected·import-unconfirmed: 가져온 기록(source my_import)의 복구 — 가져오기 함수(accountbook_commit_import_v22960)가 거절(넣지 않음 = 저장 실패)·넣은 뒤
    // 확인 읽기가 503(넣었는지 모름 = 결과 모름). 가져오기 함수가 받아들인 뒤의 단계도 넣기 단계로 적는지 본다(V148:C-91).
    for (const [mode, expected] of [["rejected", "error/save_failed"], ["uncertain", "error/save_uncertain"], ["lock", "error/save_failed"], ["reread", "error/save_uncertain"],
      ["import-rejected", "error/save_failed"], ["import-unconfirmed", "error/save_uncertain"]]) {
      const r = await run(room, async (say, fx) => {
        await say("점심 5000원");
        const imported = mode.startsWith("import-");
        const targetId = String(fx.db.transactions.at(-1)?.id || ""), targetHousehold = String(fx.db.transactions.at(-1)?.household_id || "");
        if (imported) { const tx = fx.db.transactions.at(-1); if (tx) tx.source = "my_import"; }
        await say("삭제 01번");
        let inserted = false, committed = false, fired = 0;
        const restore = intercept(async ({ url, method, forward }) => {
          const path = url.pathname;
          if (mode === "lock" && !fired && method === "POST" && path.endsWith("/rest/v1/rpc/accountbook_claim_operation")) { fired += 1; return failure(503, "lock lost"); }
          if (imported && method === "POST" && path.endsWith("/rest/v1/rpc/accountbook_commit_import_v22960")) {
            if (mode === "import-rejected" && !fired) { fired += 1; return failure(400, "violates check constraint"); }
            // V148:C-107(Codex 9차 검토): 가져오기 함수를 픽스처로 보내 성공(2xx)했고 되살린 기록(같은 id)이 DB 에 있을 때만 넣었다고 본다 — 8차 검사는 요청을 보기만 해도
            // 넣었다고 보아, 그 함수가 503 을 돌려 다시 읽기 길로 가도 같은 답·같은 결과로 지났다.
            const response = await forward();
            committed = response.ok && !!targetId && fx.db.transactions.some((row) => String(row.id) === targetId && String(row.household_id) === targetHousehold);
            return response;
          }
          // 넣은 뒤의 확인 조회(id=in.(…) — reconcileImportedTransactionIds)에만 503 을 준다. 넣기 전의 존재 확인·실패 뒤의 다시 읽기(id=eq.…)는 그대로 보낸다.
          // V148:C-134(Codex 10차 검토): 그 조회가 되살린 기록(id=in.(그 id))을 그 가계부(household_id=eq.그 가계부)에서 찾을 때만 — 9차 검사는 ‘id=in.(’ 으로 시작하기만 하면
          // 503 을 주어, 확인 조회가 다른 id·다른 가계부를 찾도록 바뀌어도 같은 결과 모름을 받고 지났다.
          if (mode === "import-unconfirmed" && committed && !fired && method === "GET" && path.endsWith("/rest/v1/transactions") && url.searchParams.get("id") === `in.(${targetId})`
            && url.searchParams.get("household_id") === `eq.${targetHousehold}`) { fired += 1; return failure(503, "read lost"); }
          if (["rejected", "uncertain", "reread"].includes(mode) && !inserted && method === "POST" && path.endsWith("/rest/v1/transactions")) { inserted = true; fired += 1; return mode === "rejected" ? failure(400, "violates check constraint") : failure(503, "lost"); }
          if (mode === "reread" && inserted && method === "GET" && path.endsWith("/rest/v1/transactions")) { fired += 1; return failure(503, "read lost"); }
          return null;
        });
        try { return { ...(await say("복구 01번")), fired: fired >= (mode === "reread" ? 2 : 1) && (mode !== "import-unconfirmed" || committed) }; } finally { restore(); }
      });
      check(r.fired && result(r) === expected && storedError(r) && r.first === "복구가 잠시 지연되고 있어요.", `${where} 복구 ${mode} ${r.seen} ${r.stored}`);
    }
    // V148:C-102(Codex 8차 리포트의 ‘확인 필요’): 보낼 때 잘리는 긴 첫 줄도 표지로 읽는다. 웹에서 고친 메모는 길이 제한이 없다(my/transactions.js 의 고치기·입력칸에
    // maxlength 없음·DB memo = text). 메모가 1,000자인 기록의 수정 창(첫 줄 = 기록 줄 — 보낼 때 930자 안쪽에서 잘린다)은 짧은 메모의 수정 창과 결과·저장하는 관제 줄이
    // 같다(고치기 전에는 표지를 놓쳐 메모 속 ‘서버 오류’ 로 오류).
    {
      const longMemo = "서버 오류 수리 부품 ".repeat(120).trim().slice(0, 1000);
      const menuOf = (memo) => run(room, async (say, fx) => { await say("점심 5000원"); const tx = fx.db.transactions.at(-1); if (tx) tx.memo = memo; return say("수정 01번"); });
      const short = await menuOf("서버 오류 수리"), long = await menuOf(longMemo);
      const sentFirst = long.text.split("\n")[0].length;
      // V148:C-112(Codex 9차 검토): 두 수정 창이 저장하는 관제 줄은 각각 정해 둔 한 줄(EDIT/ok)이어야 한다 — 8차 검사는 둘이 같은지만 보아, 둘 다 저장하지 않거나(빈 글)
      // 같은 줄을 두 번 저장해도 지났다(seen 은 응답 머리·메모리 사건이라 DB 에 저장한 줄이 빠진 것을 모른다).
      // V148:C-118(Codex 10차 검토): stored 는 저장소가 받아들인 줄이다(kakao() — 9차까지는 부른 인자였고 픽스처는 404 를 돌렸다). 거절한 줄도 없어야 한다.
      check(short.seen === "EDIT/ok/handled" && long.seen === "EDIT/ok/handled" && short.stored === "EDIT/ok" && long.stored === "EDIT/ok" && !short.metricRejected && !long.metricRejected
          && sentFirst < longMemo.length && sentFirst > 900,
        `${where} 메모 ${longMemo.length}자 기록의 수정 창(보낼 때 첫 줄 ${sentFirst}자로 잘림) ${long.seen} 저장 ${long.stored || "없음"}(거절 ${long.metricRejected}) = 짧은 메모 ${short.seen} 저장 ${short.stored || "없음"}(거절 ${short.metricRejected})`);
      // V148:C-116(Codex 10차 검토): 웹에서 고친 메모의 줄 바꿈이 CRLF 이고 첫 줄이 번호 물음 꼴이면 단톡방은 보낼 때(CR 을 뺀 뒤) 그 줄 끝에 예시(‘ 예: @말해가계부 1’)를
      // 붙인다 — 표지도 보낼 글로 만들어야 처리함이다(9차 고침은 950자 안의 주소 없는 답을 다듬지 않아 단톡방에서 오류로 셌다). 1:1 은 예시가 붙지 않는다.
      const crlf = await menuOf("서버 오류 번호를 보내주세요.\r\n부품");
      // V22.9.179(답 줄이기 — Codex 처음 검토 제품 P2-10): 기록 줄은 메모의 줄 바꿈(CRLF 포함)을 빈칸 하나로 접은 한 줄이다(‘01번 메모 · 금액원 · 분류’). 메모의 첫 줄이
      // 답의 한 줄로 따로 서지 않으므로 단톡방도 예시를 붙이지 않는다(되풀이 줄 판정이 기록 줄로 알아본다) — 1:1 과 같은 첫 줄이고, 결과·저장하는 관제 줄은 그대로다.
      const crlfFirst = "01번 서버 오류 번호를 보내주세요. 부품 · 5,000원 · 외식";
      check(crlf.seen === "EDIT/ok/handled" && crlf.stored === "EDIT/ok" && !crlf.metricRejected && crlf.first === crlfFirst,
        `${where} CRLF 메모(첫 줄 번호 물음 꼴)의 수정 창 ${crlf.seen} 저장 ${crlf.stored || "없음"} 첫 줄 ${json(crlf.first.slice(0, 48))}`);
    }
    // V148:C-76 실제 길: 메모에 우리 주소·남의 주소가 든 기록의 수정 창(첫 줄 = 기록 줄)은 보낼 때 주소를 단추·‘(링크)’ 로 옮겨도 표지를 찾아 처리함(스킬 처리가
    // 보낼 때의 주소를 넘긴다 — 넘기지 않으면 우리 주소 든 메모는 글로 읽혀 ‘서버 오류’ 로 오류가 된다). 보낸 글에서 주소가 옮겨졌는지도 본다(옮겨지지 않으면 이 길을 본 것이 아니다).
    for (const [memo, moved] of [[`서버 오류 수리 ${BASE}/my`, (text) => !text.includes(`${BASE}/my`)], ["잠시 후 다시 https://example.org/a?b=1", (text) => text.includes("(링크)") && !text.includes("https://example.org")]]) {
      const r = await run(room, async (say, fx, user) => {
        await say("커피 4500원");
        const coffee = fx.db.transactions.find((row) => row.source_user_key === user && /커피/.test(String(row.memo || "")));
        if (coffee) coffee.memo = memo;
        return { ...(await say("수정 01번")), changed: !!coffee };
      });
      check(r.changed && result(r) === "ok/handled" && moved(r.text) && /^01번/.test(r.first), `${where} 주소 든 메모 ‘${memo}’ 의 수정 창 ${r.seen} 첫 줄 ${json(r.first.slice(0, 44))}`);
    }
    // ‘방금 거 지출자 엄마’ 는 수정 명령 길, 번호 없는 ‘지출자 엄마’·‘지출자 변경’ 은 지출자 바꾸기 길(kakao/edit-flow-v4.js 의 isKakaoTransactionSpenderChangeCommand 갈래 — 판정은 edit-session-v4.js) — 세 길 모두.
    for (const utterance of ["방금 거 지워줘", "방금 거 5000원으로", "방금 거 지출자 엄마", "지출자 엄마", "지출자 변경"]) {
      const r = await run(room, async (say) => {
        await say("점심 4000원");
        return failing(say, ({ url }) => url.pathname.endsWith("/rest/v1/accountbook_transaction_audit"), () => failure(503, "audit down"), utterance);
      });
      check(r.fired && result(r) === "error/safe_error_response" && storedError(r) && r.text.includes("최근에 고친 거래를 확인하지 못했어요. 아무것도 바꾸지 않았어요."), `${where} ‘${utterance}’ 감사 읽기 실패 ${r.seen} ${r.stored}`);
    }
    {
      const r = await run(room, (say) => say("서버 오류 수리 8000원\n점심 12000원"));
      check(r.seen === "TRANSACTION/ok/handled" && r.stored === "TRANSACTION/ok" && r.text.includes("• 서버 오류 수리 · 8,000원") && r.text.includes("새로 저장 2건") /* V22.9.179(답 줄이기): 여러 건 줄은 ‘• 메모 · 금액’ */, `${where} 여러 건 저장(메모 ‘서버 오류 수리’) ${r.seen} ${r.stored}`);
    }
    {
      const r = await run(room, async (say, fx, user) => {
        await say("커피 4500원");
        await say("택시 8000원");
        await say("수정 02번");
        const taxi = fx.db.transactions.find((row) => row.source_user_key === user && /택시/.test(String(row.memo || "")));
        if (taxi) taxi.amount = 8800;
        return { ...(await say("1번 9000")), moved: !!taxi };
      });
      const offered = room ? r.labels : r.quick;
      const sent = room ? r.buttons.map((button) => button.messageText || "") : r.quickMessages;
      // 보낼 말도 글 전체로 견준다(V148:C-97 — 7차 검사는 끝부분만 보아 보낼 말 앞에 다른 명령을 붙여도 지났다). 1:1 바로답·단톡방 메시지 단추 모두 이름 그대로 보낸다
      // (response-builders.js — 단톡방 단추는 바로답의 보낼 말을 그대로 싣는다).
      check(r.moved && r.first.startsWith("그사이 기록이 바뀌었어요.") && result(r) === "ok/handled" && json(offered) === json(["선택한 기록 보기", "취소"])
          && json(sent) === json(["선택한 기록 보기", "취소"]),
        `${where} 그사이 바뀐 기록 ${r.seen} 바로답 ${json(offered)}·보낼 말 ${json(sent)}`);
    }
  }
  t.ok(good, `6-l C-76·C-77·C-78·C-82·C-84·C-90·C-91·C-97·C-102 실제 길의 관제 결과 — 복구 실패는 저장하는 관제 줄 한 줄, 잠금 503 = 저장 실패·다시 읽기 503 = 결과 모름, 단추의 보낼 말은 글 전체, 보낼 때 잘리는 긴 첫 줄도 표지로 (${rows.join(" · ")})`);
}
// ── 4. 웹 정산 소수 몫(추적표 V147:G-2) ──
const people = (n) => Array.from({ length: n }, (_, i) => ({ user_id: `u${i}`, nickname: `사람${i}`, role: i ? "member" : "owner" }));
const sharesOf = (model, n) => { const byId = Object.fromEntries(model.people.map((p) => [p.user_id, p.share])); return Array.from({ length: n }, (_, i) => byId[`u${i}`]); };
const settle = (amount, weights, mode = "ratio") => buildSettlementModel([{ id: "r1", type: "expense", amount, user_id: "u0" }], people(weights.length), { mode, weights: Object.fromEntries(weights.map((w, i) => [`u${i}`, w])) });
{
  const m = settle(90000, [0.7, 0.3]);
  t.eq(json(sharesOf(m, 2)), json([63000, 27000]), "4 90,000원 0.7 : 0.3 = 63,000 / 27,000(예전 62,999 / 27,001)");
  t.eq(json(m.transfers.map((x) => x.amount)), json([27000]), "4 송금 제안도 27,000원");
  t.eq(json(sharesOf(settle(30000, [0.1, 0.1, 0.1]), 3)), json([10000, 10000, 10000]), "4 0.1 셋에 30,000원 = 10,000원씩(예전 9,999 / 9,999 / 10,002)");
  t.eq(json(sharesOf(settle(100000, [1.5, 1], "headcount"), 2)), json([60000, 40000]), "4 인원수 1.5 : 1 = 60,000 / 40,000");
  t.eq(json(sharesOf(settle(100000, [1, 1, 1]), 3)), json([33333, 33333, 33334]), "4 나누어떨어지지 않으면 예전처럼 내림, 남는 원은 마지막 사람");
}
let seed = 0x9148;
const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const pick = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const floorDiv = (a, b) => { const q = a / b; return a % b < 0n ? q - 1n : q; };
// 예전 식(V22.9.147 까지): 몫을 실수로 곱해 내림, 남는 원은 마지막 사람. 정수 몫·같은 몫에서는 정확했다.
const oldAllocate = (amount, weights) => { const sum = weights.reduce((s, w) => s + w, 0); let given = 0; return weights.map((w, i) => { const v = i === weights.length - 1 ? amount - given : Math.floor(amount * w / sum); given += v; return v; }); };
let decimalMismatch = 0, decimalWrongBefore = 0, integerMismatch = 0;
for (let n = 0; n < 1500; n += 1) {
  const size = pick(2, 8);
  const tenths = Array.from({ length: size }, () => (rand() < 0.5 ? pick(1, 30) : pick(1, 10000)));
  const amount = rand() < 0.5 ? pick(1, 999) * 1000 : pick(1, 20000000);
  const sumTenths = tenths.reduce((s, k) => s + BigInt(k), 0n);
  let given = 0n;
  const expected = tenths.map((k, i) => { const v = i === size - 1 ? BigInt(amount) - given : floorDiv(BigInt(amount) * BigInt(k), sumTenths); given += v; return Number(v); });
  const got = sharesOf(settle(amount, tenths.map((k) => k / 10)), size);
  if (json(got) !== json(expected)) { decimalMismatch += 1; t.eq(json(got), json(expected), `4 무작위 소수 몫 ${tenths.map((k) => k / 10).join(":")} · ${amount}원 = BigInt 정답`); }
  if (json(oldAllocate(amount, tenths.map((k) => k / 10))) !== json(expected)) decimalWrongBefore += 1;
}
t.eq(decimalMismatch, 0, `4 무작위 소수 몫 1,500건 모두 BigInt 정답과 같다(예전 식은 ${decimalWrongBefore}건 틀림)`);
t.ok(decimalWrongBefore > 0, "4 예전 식이 틀리는 소수 몫이 표본에 있다(검사가 결함을 볼 수 있다)");
for (let n = 0; n < 1500; n += 1) {
  const size = pick(2, 8);
  const mode = ["ratio", "headcount", "equal"][n % 3];
  const weights = Array.from({ length: size }, () => (mode === "equal" ? 1 : pick(1, 1000)));
  const amount = pick(1, 50000000);
  const got = sharesOf(settle(amount, weights, mode), size);
  const before = oldAllocate(amount, mode === "equal" ? weights.map(() => 1) : weights);
  if (json(got) !== json(before)) { integerMismatch += 1; t.eq(json(got), json(before), `4 정수 몫(${mode}) ${weights.join(":")} · ${amount}원은 예전 식과 같다`); }
}
t.eq(integerMismatch, 0, "4 정수 몫·동일 분배 1,500건은 예전 식과 같다");
{
  // 품목별: 품목마다 고른 사람끼리 같은 몫(마지막으로 고른 사람이 남는 원). 예전 식과 같아야 한다.
  let itemMismatch = 0;
  for (let n = 0; n < 300; n += 1) {
    const size = pick(2, 6);
    const rows = Array.from({ length: pick(1, 6) }, (_, i) => ({ id: `r${i}`, type: "expense", amount: pick(1, 3000000), user_id: `u${pick(0, size - 1)}` }));
    const itemParticipants = Object.fromEntries(rows.map((row) => [row.id, Array.from({ length: size }, (_, i) => `u${i}`).filter(() => rand() < 0.6)]));
    const model = buildSettlementModel(rows, people(size), { mode: "item", itemParticipants });
    const owed = Object.fromEntries(Array.from({ length: size }, (_, i) => [`u${i}`, 0]));
    for (const row of rows) {
      const chosen = itemParticipants[row.id].length ? itemParticipants[row.id] : Object.keys(owed);
      oldAllocate(row.amount, chosen.map(() => 1)).forEach((value, i) => { owed[chosen[i]] += value; });
    }
    const got = sharesOf(model, size), before = Object.values(owed);
    if (json(got) !== json(before)) { itemMismatch += 1; t.eq(json(got), json(before), `4 품목별 ${json(itemParticipants)} 은 예전 식과 같다`); }
  }
  t.eq(itemMismatch, 0, "4 품목별 300건은 예전 식과 같다");
}
{
  // 환불 차감(V22.9.79 D-5): 지난달 지출의 환불은 음수 금액으로 모두에게 똑같이 나눠 빼고, 비율 방식은 환불을 뺀 합계(음수일 수 있다)를 나눈다.
  // 음수의 내림(아래 방향)과 ‘남는 원은 마지막 사람’ 이 예전 식·BigInt 정답과 같아야 한다.
  let refundMismatch = 0;
  for (let n = 0; n < 400; n += 1) {
    const size = pick(2, 6);
    const amount = pick(1000, 3000000), refund = pick(1, 4000000);
    const refundNetting = { total: refund, received: new Map([["u1", refund]]), byExpense: new Map([["old-expense", refund]]) };
    const rows = [{ id: "r1", type: "expense", amount, user_id: "u0" }];
    const item = buildSettlementModel(rows, people(size), { mode: "item", itemParticipants: {}, refundNetting });
    const equalShares = Array.from({ length: size }, () => 1);
    const before = oldAllocate(amount, equalShares).map((value, i) => value + oldAllocate(-refund, equalShares)[i]);
    if (json(sharesOf(item, size)) !== json(before)) refundMismatch += 1, t.eq(json(sharesOf(item, size)), json(before), `4 품목별 + 지난달 환불 ${refund}원(${size}명, 지출 ${amount}원)은 예전 식과 같다`);
    const tenths = Array.from({ length: size }, () => pick(1, 10000));
    const ratio = buildSettlementModel(rows, people(size), { mode: "ratio", weights: Object.fromEntries(tenths.map((k, i) => [`u${i}`, k / 10])), refundNetting });
    const net = BigInt(amount - refund), sumTenths = tenths.reduce((s, k) => s + BigInt(k), 0n);
    let given = 0n;
    const expected = tenths.map((k, i) => { const v = i === size - 1 ? net - given : floorDiv(net * BigInt(k), sumTenths); given += v; return Number(v); });
    if (json(sharesOf(ratio, size)) !== json(expected)) refundMismatch += 1, t.eq(json(sharesOf(ratio, size)), json(expected), `4 비율 ${tenths.map((k) => k / 10).join(":")} · 환불 뺀 합계 ${amount - refund}원 = BigInt 정답`);
  }
  t.eq(refundMismatch, 0, "4 환불 차감(음수 금액) 400건 — 품목별은 예전 식과, 비율은 BigInt 정답과 같다");
}
await withClock("2026-07-15", () => fixture(async (fx) => {
  fx.db.transactions = fx.db.transactions.filter((row) => !(row.household_id === "house-home" && String(row.transaction_date || "").startsWith("2026-07")));
  fx.db.transactions.push({ id: "t-v229148-g2", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-10", type: "expense", amount: 90000, category: "식비", memo: "모임 저녁", payment_method: "카드", source: "web", raw_text: "모임 저녁 90000원", created_at: "2026-07-10T12:00:00.000Z" });
  const r = await page(fx, "/settlement-summary?month=2026-07&household_id=house-home&mode=ratio&weight_user-bin=0.7&weight_user-wifi=0.3");
  const plain = r.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  t.eq(r.status, 200, "4 로그인 뒤 웹 정산 화면(비율 0.7 : 0.3)이 열린다");
  t.ok(plain.includes("63,000원") && plain.includes("27,000원") && !plain.includes("62,999원") && !plain.includes("27,001원"), `4 웹 정산 화면 = 63,000원 / 27,000원 (${(plain.match(/[0-9]{2},[0-9]{3}원/g) || []).slice(0, 8).join(" ")})`);
}));

// ── 6. Codex 검토(웹 정산) ──
// 6-e 0.001 단위 반올림의 실수 오차: 0.5005 × 1000 = 500.49999999999994 라 500 단위가 되던 것을 501 로(십진 반올림).
t.eq(json(sharesOf(settle(1501, [0.5005, 1]), 2)), json([501, 1000]), "6-e 1,501원 0.5005 : 1 = 501 / 1,000(예전 500 / 1,001)");
{
  // 무작위 몫(소수 넷째 자리까지, 주소로만 들어오는 값 포함)을 문자열 십진 반올림(0.001 단위, 반 올림)의 BigInt 정답과 대조한다.
  const milli = (digits) => { const [whole, frac = ""] = digits.split("."); const padded = `${frac}0000`; return BigInt(whole) * 1000n + BigInt(padded.slice(0, 3)) + (Number(padded[3]) >= 5 ? 1n : 0n); };
  let fineMismatch = 0;
  for (let n = 0; n < 1500; n += 1) {
    const size = pick(2, 6);
    const digits = Array.from({ length: size }, () => { const whole = pick(0, 20), frac = String(pick(0, 9999)).padStart(4, "0"); return whole === 0 && Number(frac) < 1000 ? `0.${String(pick(1000, 9999))}` : `${whole}.${frac}`; });
    const amount = rand() < 0.5 ? pick(1, 999) * 1000 + 1 : pick(1, 20000000);
    const units = digits.map(milli), sumUnits = units.reduce((s, k) => s + k, 0n);
    let given = 0n;
    const expected = units.map((k, i) => { const v = i === size - 1 ? BigInt(amount) - given : floorDiv(BigInt(amount) * k, sumUnits); given += v; return Number(v); });
    const got = sharesOf(settle(amount, digits.map(Number)), size);
    if (json(got) !== json(expected)) { fineMismatch += 1; t.eq(json(got), json(expected), `6-e 몫 ${digits.join(":")} · ${amount}원 = 십진 반올림 정답`); }
  }
  t.eq(fineMismatch, 0, "6-e 소수 넷째 자리 몫 1,500건 모두 십진 반올림(0.001 단위)의 BigInt 정답과 같다");
  // 6-e′ Codex 2차 검토: 반올림은 십진 글자로 한 번만. 앞 고침(곱을 소수 여섯째 자리에서 끊은 뒤 반올림)은 0.5004999999 를 501 단위로 만들었다(정답 500).
  t.eq(json(sharesOf(settle(1501, [0.5004999999, 1]), 2)), json([500, 1001]), "6-e′ 1,501원 0.5004999999 : 1 = 500 / 1,001(앞 고침 501 / 1,000)");
  t.eq(json(sharesOf(settle(1501, [0.50049, 1]), 2)), json([500, 1001]), "6-e′ 0.50049 : 1 = 500 / 1,001");
  t.eq(json(sharesOf(settle(1501, [0.5005000001, 1]), 2)), json([501, 1000]), "6-e′ 0.5005000001 : 1 = 501 / 1,000");
  // 경계 바로 위·아래(넷째 자리 4 뒤의 9 들, 5 뒤의 0 들)를 많이 섞은 소수 열째 자리까지의 몫 1,500건.
  let longMismatch = 0;
  for (let n = 0; n < 1500; n += 1) {
    const size = pick(2, 5);
    const digits = Array.from({ length: size }, () => {
      const whole = pick(0, 30), tailLength = pick(1, 7), head = String(pick(0, 999)).padStart(3, "0");
      const roll = rand();
      const tail = roll < 0.35 ? `4${"9".repeat(tailLength - 1)}`
        : roll < 0.7 ? (tailLength === 1 ? "5" : `5${"0".repeat(tailLength - 2)}${pick(0, 1)}`)
        : Array.from({ length: tailLength }, () => pick(0, 9)).join("");
      const text = `${whole}.${head}${tail}`;
      return Number(text) >= 0.1 ? text : `0.1${head}`;
    });
    const amount = rand() < 0.5 ? pick(1, 999) * 1000 + 1 : pick(1, 20000000);
    const units = digits.map(milli), sumUnits = units.reduce((s, k) => s + k, 0n);
    let given = 0n;
    const expected = units.map((k, i) => { const v = i === size - 1 ? BigInt(amount) - given : floorDiv(BigInt(amount) * k, sumUnits); given += v; return Number(v); });
    const got = sharesOf(settle(amount, digits.map(Number)), size);
    if (json(got) !== json(expected)) { longMismatch += 1; t.eq(json(got), json(expected), `6-e′ 몫 ${digits.join(":")} · ${amount}원 = 십진 반올림 정답`); }
  }
  t.eq(longMismatch, 0, "6-e′ 경계를 섞은 소수 열째 자리까지의 몫 1,500건 모두 십진 반올림 정답과 같다");
  // 몫 칸의 값(0.1 단위 0.1~1000, 1만 가지)은 모두 PR #205 의 식(몫 × 1000 반올림)과 같은 단위다.
  // V22.9.148(Codex 3차 검토): 1,000,003원으로는 999.9 의 999,900 단위를 999,901 로 잘못 바꿔도 첫 사람 몫이 같았다(둘 다 999,003원) — 단위를 가르지
  // 못했다. 20억 원이면 한 단위 차이가 언제나 몫에 나타난다(가장 큰 1000 : 1 에서도 20억 × 1000 ÷ (1,001,000 × 1,001,001) ≈ 2원). 그 점도 함께 본다.
  const TENTH_AMOUNT = 2000000000n;
  const tenthShare = (units) => Number((TENTH_AMOUNT * units) / (units + 1000n));
  let tenthMismatch = 0, tenthBlind = 0;
  for (let k = 1; k <= 10000; k += 1) {
    const units = BigInt(Math.round((k / 10) * 1000));
    const expectedShare = tenthShare(units);
    if (tenthShare(units + 1n) === expectedShare || tenthShare(units - 1n) === expectedShare) tenthBlind += 1;
    const got = sharesOf(settle(Number(TENTH_AMOUNT), [k / 10, 1]), 2)[0];
    if (got !== expectedShare) { tenthMismatch += 1; if (tenthMismatch < 4) t.eq(got, expectedShare, `6-e′ 몫 ${k / 10} : 1 · 20억 원 = PR #205 와 같음`); }
  }
  t.eq(tenthBlind, 0, "6-e′ 20억 원이면 0.1 단위 몫 1만 가지 모두 한 단위(0.001) 차이가 첫 사람 몫을 바꾼다(아래 대조가 단위를 가른다)");
  t.eq(tenthMismatch, 0, "6-e′ 0.1 단위 몫 1만 가지 모두 PR #205 의 단위(몫 × 1000 반올림)와 같다(20억 원)");
  // 몫 칸 밖의 값(주소로는 오지 않는다)은 buildSettlementModel 이 0.1~1000 으로 먼저 자른다(없음·0·숫자 아님·무한 = 1, 0.1 미만·음수 = 0.1, 1000 초과 = 1000)
  // — 0.001 단위 반올림에는 그 꼴(지수 표기 없는 십진 글자)만 온다.
  for (const [weight, expected, label] of [
    [undefined, [1000, 1001], "없음 → 1"], [0, [1000, 1001], "0 → 1"], ["몫", [1000, 1001], "숫자 아님 → 1"], [Infinity, [1000, 1001], "무한 → 1"],
    [0.0004, [181, 1820], "0.0004 → 0.1"], [1e-7, [181, 1820], "1e-7 → 0.1"], [-5, [181, 1820], "음수 → 0.1"], [1e21, [1999, 2], "1e21 → 1000"],
  ]) t.eq(json(sharesOf(settle(2001, [weight, 1]), 2)), json(expected), `6-e′ 몫 칸 밖의 값 ${label} : 1 · 2,001원 = ${expected.join(" / ")}`);
}
// 6-f 비율·인원수 지문에는 계산식 표지가 들어간다(이 판 전에 연 화면의 완료를 거절). 동일·품목별 지문은 예전과 같다.
{
  const month = "2026-07", rows = [{ id: "r1", type: "expense", amount: 90000, user_id: "u0" }], members = people(2);
  const legacyDigest = async (mode, conditions) => (await sha256Hex(JSON.stringify([
    month, mode, settlementConditionPairs(mode, conditions).sort(),
    rows.map((row) => [String(row.id), Math.round(Number(row.amount || 0)), String(row.user_id || "")]).sort(),
    members.map((m) => [String(m.user_id), String(m.role || "member").toLowerCase()]).sort(),
  ]))).slice(0, 32);
  for (const [mode, conditions, changes] of [
    ["ratio", { weights: { u0: 0.7, u1: 0.3 } }, true], ["headcount", { weights: { u0: 2, u1: 1 } }, true],
    ["equal", {}, false], ["item", { itemParticipants: { r1: ["u0", "u1"] } }, false],
  ]) {
    const now = await settlementPreviewDigest({ month, mode, conditions, rows, members }), before = await legacyDigest(mode, conditions);
    t.eq(now !== before, changes, `6-f ${mode} 지문 ${changes ? "= 예전과 다름(계산식 표지)" : "= 예전과 같음"}`);
    t.eq(await settlementPreviewDigest({ month, mode, conditions, rows, members, allocationFormula: false }), before, `6-f ${mode} 표지를 뺀 지문(중복 확인에만 쓴다) = 이 판 전의 지문`);
  }
  // 6-f′ 환불 연결이 있는 v3 지문도 같다(Codex 2차 검토 — 위 대조는 연결 없는 지문만 봤다). 연결 하나: 지출 r1 의 환불 f1 10,000원(받은 사람 u0).
  const links = [{ id: "l1", expense_id: "r1", refund_id: "f1", amount: 10000, refund_amount: 10000, recipient_user_id: "u0" }];
  const legacyV3 = async (mode, conditions) => (await sha256Hex(JSON.stringify([
    "v3-refund-links", month, mode, settlementConditionPairs(mode, conditions).sort(),
    rows.map((row) => [String(row.id), Math.round(Number(row.amount || 0)), String(row.user_id || "")]).sort(),
    links.map((link) => [link.id, link.expense_id, link.refund_id, link.amount]).sort(),
    [...new Map(links.map((link) => [link.refund_id, [link.refund_id, link.refund_amount, link.recipient_user_id]])).values()].sort(),
  ]))).slice(0, 32);
  for (const [mode, conditions, changes] of [
    ["ratio", { weights: { u0: 0.7, u1: 0.3 } }, true], ["headcount", { weights: { u0: 2, u1: 1 } }, true],
    ["equal", {}, false], ["item", { itemParticipants: { r1: ["u0", "u1"] } }, false],
  ]) {
    const now = await settlementRefundDigest({ month, mode, conditions, rows, links, members }), before = await legacyV3(mode, conditions);
    t.eq(now !== before, changes, `6-f′ 환불 연결 v3 ${mode} 지문 ${changes ? "= 예전과 다름(계산식 표지)" : "= 예전과 같음"}`);
    t.eq(await settlementRefundDigest({ month, mode, conditions, rows, links, members, allocationFormula: false }), before, `6-f′ 환불 연결 v3 ${mode} 표지를 뺀 지문 = 이 판 전의 v3 지문`);
    t.eq(await settlementRefundDigest({ month, mode, conditions, rows, links: [], members }), await settlementPreviewDigest({ month, mode, conditions, rows, members }), `6-f′ 연결이 없으면 ${mode} v3 자리는 연결 없는 지문 그대로`);
  }
}
// 정산 저장 길의 지문 계산 수(Codex 3차 검토 #5): 지문 함수가 해시하는 글은 ‘["2026-07","ratio",…’ 또는 ‘["v3-refund-links","2026-07",…’ 로 시작한다.
// 이 판 전 지문(계산식 표지 없음)은 비교할 이력(같은 사람·달·방식·합계·메모의 5분 안 완료)이 있고 그 지문이 지금 지문과 다를 때만 만든다.
async function settlementDigestCount(run) {
  const subtle = globalThis.crypto.subtle;
  const own = Object.prototype.hasOwnProperty.call(subtle, "digest");
  const original = subtle.digest;
  let count = 0;
  subtle.digest = function digest(algorithm, data) {
    if (/^\["(?:v3-refund-links",")?\d{4}-\d{2}","(?:equal|ratio|headcount|item)",/.test(new TextDecoder().decode(data).slice(0, 80))) count += 1;
    return original.call(this, algorithm, data);
  };
  try { return { result: await run(), count }; } finally { if (own) subtle.digest = original; else delete subtle.digest; }
}
// 6-g 배포 경계의 같은 완료(Codex 2차 검토): 이 판 전에 완료한 정산(계산식 표지 없는 지문)을 배포 뒤 5분 안에 새 화면으로 다시 완료하면 지문만 달라 두 건이
// 저장됐다. 몫이 같은 완료는 ‘이미 완료’ 로 막고, 예전 식으로 몫이 달랐던 완료를 바로잡는 완료(0.7 : 0.3)는 새로 저장한다. 일반 저장과 환불 연결 저장 모두.
// V22.9.173: 이제 완료는 계산에 든 기록에 ‘정산 완료’ 표시도 단다. 배포 전에 한 완료에는 그 표시가 없으므로, 그 완료를 흉내 낼 때 표시를 걷는다.
const dropSettledMarksV229173 = (fx) => { fx.db.accountbook_settings = fx.db.accountbook_settings.filter((row) => !/^(?:settled-marks|bulk-undo):v1:/.test(row.key)); };
for (const refundLinks of [false, true]) {
  for (const [weights, label, expectSaved, shares] of [[["1", "1"], "1 : 1(두 식의 몫이 같다)", false, "45000/45000"], [["0.7", "0.3"], "0.7 : 0.3(예전 식은 62,999 / 27,001)", true, "62999/27001 · 63000/27000"]]) {
    await withClock("2026-07-15", () => fixture(async (fx) => {
      if (refundLinks) { fx.env.REFUND_LINKS_ENABLED = "1"; fx.db.accountbook_refund_links = []; }
      fx.db.transactions = fx.db.transactions.filter((row) => !(row.household_id === "house-home" && String(row.transaction_date || "").startsWith("2026-07")));
      fx.db.transactions.push({ id: "t-v229148-dedupe", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-10", type: "expense", amount: 90000, category: "식비", memo: "모임 저녁", payment_method: "카드", source: "web", raw_text: "모임 저녁 90000원", created_at: "2026-07-10T12:00:00.000Z" });
      const save = formFields((await page(fx, `/settlement-summary?month=2026-07&household_id=house-home&mode=ratio&weight_user-bin=${weights[0]}&weight_user-wifi=${weights[1]}`)).html, "/my/settlement/save");
      const form = new URLSearchParams(save.fields);
      form.set("confirmed", "yes");
      const setting = () => fx.db.accountbook_settings.find((row) => row.key === "settlement_history:house-home");
      const history = () => JSON.parse(String(setting()?.value || "[]")).filter((x) => x && x.status === "completed");
      const firstSave = await settlementDigestCount(() => post(fx, "/my/settlement/save", form));
      // 배포 직전에 저장된 완료처럼: 지문을 이 판 전의 지문으로, 0.7 : 0.3 은 몫도 예전 식의 값으로 바꾼다.
      const rows = fx.db.transactions.filter((row) => row.household_id === "house-home" && String(row.transaction_date).startsWith("2026-07") && row.type === "expense");
      const members = fx.db.household_members.filter((m) => m.household_id === "house-home" && !["blocked", "pending", "viewer"].includes(m.role));
      const w = Object.fromEntries([...save.fields].filter(([key]) => key.startsWith("weight_")).map(([key, value]) => [key.slice(7), Number(value)]));
      const items = JSON.parse(setting().value);
      const first = items[items.length - 1];
      first.rows_digest = await settlementPreviewDigest({ month: "2026-07", mode: "ratio", conditions: { weights: w }, rows, members, allocationFormula: false });
      if (weights[0] === "0.7") first.shares = first.shares.map((s) => { const share = s.share === 63000 ? 62999 : 27001; return { ...s, share, balance: s.paid - share }; });
      setting().value = JSON.stringify(items);
      dropSettledMarksV229173(fx);
      const { result: again, count: againDigests } = await settlementDigestCount(() => post(fx, "/my/settlement/save", form));
      const outcomeText = (again.decoded.match(/msg=[a-z_]+|err=[a-z_]+/) || ["?"])[0];
      t.ok(firstSave.count === 1 && againDigests === 2 && outcomeText === (expectSaved ? "msg=settlement_completed" : "msg=settlement_already_completed") && history().map((h) => h.shares.map((s) => s.share).join("/")).join(" · ") === shares,
        `6-g ${refundLinks ? "환불 연결 저장" : "일반 저장"} ${label}: 배포 전 완료 뒤 새 화면으로 다시 완료 → ${outcomeText} · 이력 ${history().length}건 (${history().map((h) => h.shares.map((s) => s.share).join("/")).join(" · ")} · 지문 계산 ${firstSave.count}·${againDigests}번 — 앞 고침 2·2번)`);
      // 화면을 연 뒤 기록이 바뀐 완료(제출 지문이 다름)는 이 판 전 지문을 만들지 않고 거절한다.
      const stale = new URLSearchParams(form);
      stale.set("preview_digest", "f".repeat(32));
      const before = history().length;
      const { result: changed, count: changedDigests } = await settlementDigestCount(() => post(fx, "/my/settlement/save", stale));
      t.ok(/err=settlement_changed/.test(changed.decoded) && changedDigests === 1 && history().length === before,
        `6-g ${refundLinks ? "환불 연결 저장" : "일반 저장"} ${label}: 제출 지문이 다른 완료는 지문을 한 번만 만들고 거절 (${(changed.decoded.match(/err=[a-z_]+/) || ["?"])[0]} · ${changedDigests}번)`);
      // 지문이 아예 다른 이력(다른 조건)은 그대로 같은 완료가 아니다.
      if (!expectSaved) {
        const other = JSON.parse(setting().value);
        other[other.length - 1].rows_digest = "0".repeat(32);
        setting().value = JSON.stringify(other);
        dropSettledMarksV229173(fx);
        const { result: third, count: thirdDigests } = await settlementDigestCount(() => post(fx, "/my/settlement/save", form));
        t.ok(/msg=settlement_completed/.test(third.decoded) && history().length === 2 && thirdDigests === 2, `6-g ${refundLinks ? "환불 연결 저장" : "일반 저장"} 지문이 다른 이력은 같은 완료로 보지 않는다(이력 ${history().length}건 · 지문 계산 ${thirdDigests}번)`);
      }
    }));
  }
}
// 6-g 중복 확인 도우미(settlementDuplicateCompletionV229148 — 두 저장 길이 함께 쓴다)의 단위 대조: 같은 완료인가 / 이 판 전 지문을 만든 수.
{
  const recent = (minutes = 1) => new Date(Date.now() - minutes * 60 * 1000).toISOString();
  const sharesNow = [{ user_id: "user-bin", paid: 90000, share: 63000, balance: 27000 }, { user_id: "user-wifi", paid: 0, share: 27000, balance: -27000 }];
  const model = { totalExpense: 90000, people: sharesNow };
  const entry = (extra = {}) => ({ month: "2026-07", mode: "ratio", total_expense: 90000, note: "", completed_by: "user-bin", completed_at: recent(), rows_digest: "l".repeat(32), shares: sharesNow, ...extra });
  const check = async (history, extra = {}) => {
    let calls = 0;
    const duplicate = await settlementDuplicateCompletionV229148(history, { month: "2026-07", mode: "ratio", note: "", userId: "user-bin", model, digest: "d".repeat(32), legacyDigest: async () => { calls += 1; return "l".repeat(32); }, ...extra });
    return `${duplicate}/${calls}`;
  };
  for (const [label, history, extra, expected] of [
    ["이력 없음", [], {}, "false/0"],
    ["지금 지문과 같은 이력", [entry({ rows_digest: "d".repeat(32) })], {}, "true/0"],
    ["지문이 없던 예전 이력", [entry({ rows_digest: "" })], {}, "true/0"],
    ["이 판 전 지문 + 같은 몫", [entry()], {}, "true/1"],
    ["이 판 전 지문 + 같은 몫(행 순서·숫자 글자)", [entry({ shares: [{ user_id: "user-wifi", paid: "0", share: "27000", balance: "-27000" }, { ...sharesNow[0] }] })], {}, "true/1"],
    ["이 판 전 지문 + 다른 몫", [entry({ shares: sharesNow.map((p, i) => ({ ...p, share: p.share + (i ? 1 : -1) })) })], {}, "false/1"],
    ["다른 지문의 이력 둘", [entry({ rows_digest: "a".repeat(32) }), entry({ rows_digest: "b".repeat(32) })], {}, "false/1"],
    ["예전 지문을 넘기지 않음", [entry()], { legacyDigest: null }, "false/0"],
    ["동일 방식(계산식 표지 없음)", [entry({ mode: "equal", rows_digest: "a".repeat(32) })], { mode: "equal" }, "false/0"],
    ["5분이 지난 이력", [entry({ completed_at: recent(6) })], {}, "false/0"],
    ["다른 사람의 이력", [entry({ completed_by: "user-wifi" })], {}, "false/0"],
    ["다른 메모", [entry({ note: "다른 메모" })], {}, "false/0"],
    ["다른 합계", [entry({ total_expense: 90001 })], {}, "false/0"],
    ["다른 달", [entry({ month: "2026-06" })], {}, "false/0"],
  ]) t.eq(await check(history, extra), expected, `6-g 중복 확인 ‘${label}’ = ${expected}(같은 완료/이 판 전 지문을 만든 수)`);
  // 몫 칸이 빠졌거나 숫자가 아닌 이력(Codex 3차 검토 #6): 빠진 칸을 0원으로 읽어 지금 몫의 0원과 같다고 보면, 그 이력을 바로잡을 새 완료까지 막았다.
  for (const [label, shares, before] of [
    ["paid 없음", [sharesNow[0], { user_id: "user-wifi", share: 27000, balance: -27000 }], true],
    ["paid 가 null", [sharesNow[0], { ...sharesNow[1], paid: null }], true],
    ["paid 가 빈 글자", [sharesNow[0], { ...sharesNow[1], paid: "" }], true],
    ["숫자가 아닌 글자", [sharesNow[0], { ...sharesNow[1], paid: "없음" }], false],
    ["user_id 없음", [sharesNow[0], { paid: 0, share: 27000, balance: -27000 }], false],
    ["사람 하나가 빠짐", [sharesNow[0]], false],
  ]) t.eq(await check([entry({ shares })]), "false/1", `6-g 몫 칸이 온전하지 않은 이력(${label})은 같은 완료가 아니다(앞 고침 ${before})`);
}
// 6-g′ 환불 연결이 실제로 있는 달의 배포 경계(Codex 3차 검토 #7): 6-f′ 는 연결이 있는 v3 지문 함수만, 6-g 의 ‘환불 연결 저장’ 은 연결이 없는 달만 봐서
// 저장 길이 이 판 전 지문을 구할 때 연결(refund.links)을 빠뜨려도 둘 다 통과했다. 지출 90,000원에 환불 10,000원을 연결한 달을 완료하고, 그 이력의 지문을
// 이 판 전 v3 지문(연결·환불을 넣고 계산식 표지는 넣지 않는다 — 6-f′ 와 같은 식을 여기서 다시 적는다)으로 바꾼 뒤 새 화면으로 다시 완료한다.
// 몫이 같으면 ‘이미 완료’(이력 한 건), 몫이 다르면(예전 식) 새로 저장한다.
const REFUND_TX_COLS = ["id", "household_id", "user_id", "type", "amount", "category", "transaction_date"];
const EXPENSE_TX_COLS = ["id", "household_id", "user_id", "type", "amount", "category", "memo", "raw_text", "transaction_date"];
for (const [label, tweak, expectSaved] of [["몫이 같은 이력", false, false], ["몫이 다른 이력(예전 식)", true, true]]) {
  await withClock("2026-07-15", () => fixture(async (fx) => {
    fx.env.REFUND_LINKS_ENABLED = "1";
    fx.db.transactions = fx.db.transactions.filter((row) => !(row.household_id === "house-home" && String(row.transaction_date || "").startsWith("2026-07")));
    fx.db.transactions.push(
      { id: "t-v229148-r3-expense", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-10", type: "expense", amount: 90000, category: "식비", memo: "모임 저녁", payment_method: "카드", source: "web", raw_text: "모임 저녁 90000원", created_at: "2026-07-10T12:00:00.000Z" },
      { id: "t-v229148-r3-refund", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-12", type: "income", amount: 10000, category: "환급", memo: "모임 저녁 환불", payment_method: "카드", source: "web", raw_text: "환불 10000원", created_at: "2026-07-12T12:00:00.000Z" },
    );
    fx.db.accountbook_refund_links = [{ id: "link-v229148-r3", household_id: "house-home", expense_id: "t-v229148-r3-expense", refund_id: "t-v229148-r3-refund", amount: 10000, created_by: "user-bin", created_at: "2026-07-12T13:00:00.000Z" }];
    const txById = (id) => fx.db.transactions.find((row) => String(row.id) === String(id)) || null;
    const pickCols = (row, cols) => (row ? Object.fromEntries(cols.map((col) => [col, row[col] ?? null])) : null);
    // 연결 표의 환불·지출 끼워 읽기(PostgREST embed)는 픽스처에 없어 여기서 답한다(validate-refund-links-v22981.mjs 의 embedRows 와 같은 꼴).
    const stop = intercept(({ url, method }) => {
      if (url.hostname !== "mock.supabase.co" || url.pathname !== "/rest/v1/accountbook_refund_links" || method !== "GET" || !String(url.searchParams.get("select") || "").includes("refund:transactions!")) return undefined;
      const filters = url.searchParams.getAll("refund.transaction_date");
      const gte = filters.find((v) => v.startsWith("gte."))?.slice(4) || "", lt = filters.find((v) => v.startsWith("lt."))?.slice(3) || "";
      const rows = fx.db.accountbook_refund_links.map((l) => ({ l, refund: txById(l.refund_id), expense: txById(l.expense_id) }))
        .filter(({ refund }) => refund && (!gte || refund.transaction_date >= gte) && (!lt || refund.transaction_date < lt))
        .map(({ l, refund, expense }) => ({ id: l.id, household_id: l.household_id, expense_id: l.expense_id, refund_id: l.refund_id, amount: l.amount, created_at: l.created_at, refund: pickCols(refund, REFUND_TX_COLS), expense: pickCols(expense, EXPENSE_TX_COLS) }));
      return new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } });
    });
    try {
      const save = formFields((await page(fx, "/settlement-summary?month=2026-07&household_id=house-home&mode=ratio&weight_user-bin=1&weight_user-wifi=1")).html, "/my/settlement/save");
      const form = new URLSearchParams(save.fields);
      form.set("confirmed", "yes");
      const setting = () => fx.db.accountbook_settings.find((row) => row.key === "settlement_history:house-home");
      const history = () => JSON.parse(String(setting()?.value || "[]")).filter((x) => x && x.status === "completed");
      const firstSave = await settlementDigestCount(() => post(fx, "/my/settlement/save", form));
      const items = JSON.parse(setting().value);
      const first = items[items.length - 1];
      const w = Object.fromEntries([...save.fields].filter(([key]) => key.startsWith("weight_")).map(([key, value]) => [key.slice(7), Number(value)]));
      const expenseRows = fx.db.transactions.filter((row) => row.household_id === "house-home" && String(row.transaction_date).startsWith("2026-07") && row.type === "expense");
      const link = { id: "link-v229148-r3", expense_id: "t-v229148-r3-expense", refund_id: "t-v229148-r3-refund", amount: 10000, refund_amount: 10000, recipient_user_id: "user-bin" };
      first.rows_digest = (await sha256Hex(JSON.stringify([
        "v3-refund-links", "2026-07", "ratio", settlementConditionPairs("ratio", { weights: w }).sort(),
        expenseRows.map((row) => [String(row.id), Math.round(Number(row.amount || 0)), String(row.user_id || "")]).sort(),
        [[link.id, link.expense_id, link.refund_id, link.amount]],
        [[link.refund_id, link.refund_amount, link.recipient_user_id]],
      ]))).slice(0, 32);
      if (tweak) first.shares = first.shares.map((p, i) => { const share = p.share + (i ? 1 : -1); return { ...p, share, balance: p.paid - share }; });
      setting().value = JSON.stringify(items);
      dropSettledMarksV229173(fx);
      const { result: again, count: againDigests } = await settlementDigestCount(() => post(fx, "/my/settlement/save", form));
      const outcomeText = (again.decoded.match(/msg=[a-z_]+|err=[a-z_]+/) || ["?"])[0];
      t.ok(first.schema_version === 3 && /msg=settlement_completed/.test(firstSave.result.decoded) && firstSave.count === 1 && againDigests === 2
        && outcomeText === (expectSaved ? "msg=settlement_completed" : "msg=settlement_already_completed") && history().length === (expectSaved ? 2 : 1),
        `6-g′ 환불 연결이 있는 달 ${label}: 배포 전 완료 뒤 새 화면으로 다시 완료 → ${outcomeText} · 이력 ${history().length}건 (v${first.schema_version} · 몫 ${history().map((h) => h.shares.map((p) => p.share).join("/")).join(" · ")} · 지문 계산 ${firstSave.count}·${againDigests}번)`);
    } finally { stop(); }
  }));
}
await withClock("2026-07-15", () => fixture(async (fx) => {
  fx.db.transactions = fx.db.transactions.filter((row) => !(row.household_id === "house-home" && String(row.transaction_date || "").startsWith("2026-07")));
  fx.db.transactions.push({ id: "t-v229148-g2", household_id: "house-home", user_id: "user-bin", transaction_date: "2026-07-10", type: "expense", amount: 90000, category: "식비", memo: "모임 저녁", payment_method: "카드", source: "web", raw_text: "모임 저녁 90000원", created_at: "2026-07-10T12:00:00.000Z" });
  const Q = "month=2026-07&household_id=house-home&mode=ratio&weight_user-bin=0.7&weight_user-wifi=0.3";
  const save = formFields((await page(fx, `/settlement-summary?${Q}`)).html, "/my/settlement/save");
  const weights = Object.fromEntries([...save.fields].filter(([key]) => key.startsWith("weight_")).map(([key, value]) => [key.slice(7), Number(value)]));
  const rows = fx.db.transactions.filter((row) => row.household_id === "house-home" && String(row.transaction_date).startsWith("2026-07") && row.type === "expense");
  const members = fx.db.household_members.filter((m) => m.household_id === "house-home" && !["blocked", "pending", "viewer"].includes(m.role));
  const digest = save.fields.get("preview_digest");
  t.eq(await settlementPreviewDigest({ month: "2026-07", mode: "ratio", conditions: { weights }, rows, members }), digest, "6-f 화면의 지문을 같은 입력으로 다시 만들 수 있다(아래 대조의 전제)");
  // 이 판 전의 화면이 실었을 지문(계산식 표지 없음 — 그 화면은 62,999원 / 27,001원을 보였다).
  const before = (await sha256Hex(JSON.stringify([
    "2026-07", "ratio", settlementConditionPairs("ratio", { weights }).sort(),
    rows.map((row) => [String(row.id), Math.round(Number(row.amount || 0)), String(row.user_id || "")]).sort(),
    members.map((m) => [String(m.user_id), String(m.role || "member").toLowerCase()]).sort(),
  ]))).slice(0, 32);
  const history = () => JSON.parse(String(fx.db.accountbook_settings.find((row) => row.key === "settlement_history:house-home")?.value || "[]")).filter((x) => x && x.status === "completed");
  const stale = new URLSearchParams(save.fields);
  stale.set("preview_digest", before);
  stale.set("confirmed", "yes");
  const rejected = await post(fx, "/my/settlement/save", stale);
  t.ok(before !== digest && /err=settlement_changed/.test(rejected.decoded) && history().length === 0, `6-f 이 판 전에 연 비율 화면(지문 ${before.slice(0, 8)}…)으로는 완료를 저장하지 않는다 (${rejected.decoded.slice(0, 90)})`);
  const fresh = new URLSearchParams(save.fields);
  fresh.set("confirmed", "yes");
  const saved = await post(fx, "/my/settlement/save", fresh);
  const last = history().at(-1);
  t.ok(/msg=settlement_completed/.test(saved.decoded) && json(last?.shares?.map((s) => s.share).sort((a, b) => b - a)) === json([63000, 27000]), `6-f 지금 화면으로는 63,000원 / 27,000원으로 완료된다 (${json(last?.shares?.map((s) => s.share))})`);
}));

// ── 5. 운영 DB 권한 정리 기록 ──
{
  const sql = readFileSync(new URL("../migrations/V22_9_148_DB_ADVISOR_GRANTS_REVIEW_ONLY.sql", import.meta.url), "utf8");
  const lines = sql.split("\n");
  // V22.9.148(Codex 검토): 예전 검사는 줄에서 ‘raise exception’ 글자만 찾아 가드를 주석으로 바꿔도 통과했고, 적용한 문이 실행되는 채로 남아 문마다
  // 저장점을 두는 클라이언트(psql ON_ERROR_ROLLBACK)에서는 가드만 실패하고 그 문들과 commit 이 실행될 수 있었다.
  // V22.9.148(Codex 2차 검토): 그때 넣은 범용 토크나이저는 ‘--’ 주석을 LF 에서만 끝내(PostgreSQL 은 CR 에서도 끝낸다) ‘-- 설명\rSELECT 1;’ 의 뒤 문을
  // 주석으로 넘겼고, 겹친 블록 주석은 첫 ‘*/’ 에서 끊었다. 이 기록 파일의 모양을 그대로 본다 — CR·블록 주석은 두지 않고(저장소는 LF, .gitattributes),
  // 빈 줄과 ‘--’ 주석 줄을 뺀 나머지가 정해 둔 세 줄(begin·조건 없는 가드·rollback)과 글자 그대로 같아야 한다.
  const RECORD_EXECUTABLE_LINES = Object.freeze([
    "begin;",
    "do $review_only$ begin raise exception 'v229148_review_only_db_advisor_grants_already_applied_2026_11_27'; end $review_only$;",
    "rollback;",
  ]);
  const recordProblems = (text) => {
    const problems = [];
    if (!text.startsWith("-- 실행 금지(DO NOT RUN)")) problems.push("첫 줄이 실행 금지가 아니다");
    if (text.includes("\r")) problems.push("CR 이 있다(줄 끝은 LF 만 — PostgreSQL 은 CR 에서도 ‘--’ 주석을 끝낸다)");
    if (text.includes("/*") || text.includes("*/")) problems.push("블록 주석이 있다");
    const executable = text.split("\n").filter((line) => line.trim() && !line.trimStart().startsWith("--"));
    if (json(executable) !== json(RECORD_EXECUTABLE_LINES)) problems.push(`주석 아닌 줄이 begin·조건 없는 가드·rollback 세 줄이 아니다: ${executable.join(" | ").slice(0, 160)}`);
    return problems;
  };
  t.eq(json(recordProblems(sql)), "[]", "5 기록 파일: 첫 줄 실행 금지, CR·블록 주석 없음, 주석 아닌 줄은 begin·조건 없는 가드·rollback 세 줄뿐(적용한 문은 모두 주석)");
  // 대조 사례 — 검사가 실제로 떨어지는지 본다.
  const guardLine = lines.find((line) => line.startsWith("do $review_only$"));
  const mutants = {
    "가드를 주석으로": sql.replace(guardLine, `-- ${guardLine}`),
    "가드를 조건으로": sql.replace(guardLine, "do $review_only$ begin if false then raise exception 'v229148_review_only_db_advisor_grants_already_applied_2026_11_27'; end if; end $review_only$;"),
    "적용문 하나를 풀기": sql.replace("-- revoke all on function public.record_nlu_metric(", "revoke all on function public.record_nlu_metric("),
    "commit 을 풀기": sql.replace("\n-- commit;\n", "\ncommit;\n"),
    "블록 주석 안의 가드": sql.replace(guardLine, `/* ${guardLine} */`),
    // Codex 2차 검토의 대조본: CR 에서 끝나는 주석 뒤의 문, 겹친 블록 주석, 줄 끝 주석에 숨은 문.
    "CR 뒤의 문": `${sql}-- 설명\rselect 1;\n`,
    "겹친 블록 주석": `${sql}/* 바깥 /* 안 */ 바깥 */\n`,
    "가드 줄 끝의 문": sql.replace(guardLine, `${guardLine} commit;`),
    "빈 줄처럼 보이는 문": sql.replace("\nrollback;\n", "\nrollback;\n   select 1;\n"),
  };
  for (const [label, text] of Object.entries(mutants)) t.ok(text !== sql && recordProblems(text).length > 0, `5 대조: ${label} → 검사가 떨어진다 (${recordProblems(text)[0] || "떨어지지 않음"})`);
  // 이 검사의 전제: 기록 파일의 세 줄은 한 줄 안에서 따옴표·$태그$ 가 닫힌다(그래서 그 밖의 ‘--’ 줄은 문자열 안이 아니라 정말 주석이다).
  t.ok(RECORD_EXECUTABLE_LINES.every((line) => (line.match(/'/g) || []).length % 2 === 0 && (line.match(/\$review_only\$/g) || []).length % 2 === 0), "5 정해 둔 세 줄은 저마다 따옴표·$태그$ 가 그 줄 안에서 닫힌다");
  for (const statement of [
    "revoke all on function public.record_nlu_metric(timestamp with time zone, text, text, integer, text) from public, anon, authenticated;",
    "revoke all on function public.record_nlu_failure_sample(text, text, text, text, text, text) from public, anon, authenticated;",
    "grant execute on function public.record_nlu_metric(timestamp with time zone, text, text, integer, text) to service_role;",
    "grant execute on function public.record_nlu_failure_sample(text, text, text, text, text, text) to service_role;",
    "alter function public.set_updated_at() set search_path = '';",
    "alter function public.set_accountbook_settings_updated_at() set search_path = '';",
  ]) t.ok(lines.includes(`-- ${statement}`), `5 기록 파일에 적용한 문이 주석으로 그대로 있다: ${statement.slice(0, 60)}`);
  t.ok(lines.filter((line) => /^-- (?:revoke|grant|alter function)\b/.test(line)).length === 6, "5 적용한 바꾸는 문은 그 여섯뿐(되돌리기 문은 저장소에 적지 않는다)");
  const projectRef = /(?<![a-z])[a-z]{20}(?![a-z])/;
  t.ok(!projectRef.test(sql) && !/supabase\.co/i.test(sql), "5 기록 파일에 프로젝트 식별자·주소가 없다(공개 저장소)");
  const history = readFileSync(new URL("../SQL_HISTORY.md", import.meta.url), "utf8");
  const section = history.slice(history.indexOf("## V22.9.148 SQL 판단"), history.indexOf("## V22.9.147 SQL 판단"));
  // V22.9.175: 그 위에 새 SQL 의 절이 생겼다 — 맨 위에 있는지 대신, 위에 있는 절이 모두 뒤 판의 것인지 본다.
  const newer = [...history.slice(0, history.indexOf("## V22.9.148 SQL 판단")).matchAll(/^## (.*)$/gm)].map((m) => Number((m[1].match(/^V22\.9\.(\d+) /) || [])[1]));
  t.ok(history.startsWith("## ") && history.includes("## V22.9.148 SQL 판단") && newer.every((n) => n > 148) && section.includes("V22_9_148_DB_ADVISOR_GRANTS_REVIEW_ONLY.sql") && section.includes("2026-11-27 11:49:52") && !projectRef.test(section), "5 SQL_HISTORY 의 V22.9.148 절(위에는 뒤 판의 절만)에 운영 적용 줄(식별자 없음)");
  const calculator = readFileSync(new URL("../src/modules/public/group-settlement-v229147.js", import.meta.url), "utf8");
  // 두 계산의 대조(정수 몫)는 validate-v229147-group-settlement 가 본다. 여기서는 계산기 설명 주석이 이 판의 고침과 맞는지만 본다.
  // V148:C-118: 이 검사의 모든 카카오 요청에서 관제 줄 저장은 운영 정의에 맞아 받아들여졌다(거절 0 — 저장한 줄이 있어야 이 셈이 뜻이 있다).
  t.ok(NLU_METRIC_TOTALS.rejected === 0 && NLU_METRIC_TOTALS.stored >= 100,
    `6-l C-118 카카오 요청의 관제 줄 저장(record_nlu_metric — 운영 정의 ${NLU_METRIC_SIGNATURE.map(({ name, type }) => `${name} ${type}`).join(", ")})을 저장소가 받아들임 ${NLU_METRIC_TOTALS.stored}줄·거절 ${NLU_METRIC_TOTALS.rejected}줄(${NLU_METRIC_TOTALS.rejectedWhere.slice(0, 4).join(" · ") || "없음"}) — 9차까지는 부른 인자를 저장으로 셌다(픽스처는 404)`);
  t.ok(!calculator.includes("웹 정산에 남은 결함") && calculator.includes("V22.9.148") && !calculator.includes("1~3원"), "4 계산기 설명 주석이 웹 정산의 고침(V22.9.148)을 가리킨다(어긋남폭은 ‘몇 원’)");
}

t.done();
