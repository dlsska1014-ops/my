#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

if (process.argv.includes("--categories-absent")) process.env.AB_QA_CATEGORIES_ABSENT = "1";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, "..", "..");
const checksumManifest = resolve(
  repositoryRoot,
  "BUNDLE_FILE_CHECKSUMS_V22_9_175.sha256",
);
const validationScripts = [
  ["V22.9.175 식별 링크(저장소 전송량 — 전역 식별 링크 표는 설정 표의 한 줄이라 별칭 하나를 보려 해도 표 전체를 받았다: AB_IDENTITY_LINKS_LOOKUP=rpc 와 함수 둘이 있으면 물은 별칭만 읽고 바뀐 별칭만 쓴다. 변수가 없으면 앞 판과 같은 요청, 끈 때와 켠 때의 답·화면·남은 표·호출 수가 같음, 저장소가 함수를 거절하거나 답의 모양이 다르면 답은 같고 그때만 호출이 하나나 둘 늘며 10분 쉼, 응답 없는 실패와 결과를 모르는 쓰기는 오류, 잠금을 잃었거나 그 사이 별칭이 바뀌면 아무것도 쓰지 않고 그만둠(다음 말이 새로 판단), 한도에 닿는 1:1 첫 말은 쓰기가 거절돼도 별칭을 잇고 웹 로그인이 같은 사람, 찾은 뒤 통합된 계정이면 기록도 주 계정으로, 모양이 다른 표 읽기를 빈 표로 보지 않음, 검토용 SQL 두 장과 앱의 짝)", "validation/validate-v229175-identity-links.mjs"],
  ["V22.9.174 업데이트 소식 쓰는 법(사용자 12-17 — 웹 업데이트 소식의 V22.9.171 묶음에 채널 소식 카드의 ‘이렇게 쓰세요’ 넷을 더해 화면은 바뀐 것 목록 뒤의 소제목과 목록, RSS 는 설명 끝에 그 줄들이고, 줄에 적힌 단추·예문 그대로 해 보면 줄대로 되며(예산 다시 저장 → 분류, 카톡 기록·지난 날 옮기기, 웹 분류 칸), ‘내 분류’ 칸의 안내 글·입력 칸 예시가 지어낸 이름이고 그대로 하면 그 분류로 들어가며, 예전 예시 이름이 없는지)", "validation/validate-v229174-updates-howto.mjs"],
  ["V22.9.173 정산 완료 표시와 한꺼번에 바꾸기(12-16 채널 문의 — 카톡 ‘이번 달 정산 완료’ 는 건수·합계·주고받을 돈을 보이며 되묻고 [표시하기] 를 눌러야 그달 미정산 지출에 표시를 달고, 표시한 지출은 카톡·웹 정산 계산에서 빠지며 낸 사람은 그대로다. ‘이번 달 A의 지출을 모두 B의 지출로 변경해 줘’ 는 정산이 어떻게 달라지는지 보이고 DB 함수 한 번으로 바꾼다. 거래 내역은 미정산·정산 완료·정산 뒤 바뀜으로 보고 [여러 건 고르기] 로 500건까지 표시하거나 지출자를 바꾼다. 물어본 뒤·화면을 연 뒤 바뀐 기록이 있으면 하나도 바꾸지 않고, 소유자·관리자만, 되돌리기 7일, 중간에 실패한 되돌리기는 남은 건수를 알린다. 표시를 못 읽으면 금액을 말하지 않고, 이름이 ‘서버 오류 대응팀’ 이어도 관제 결과가 같으며, 가계부를 지우면 표시도 지운다. 웹 분류 제안의 내 분류 이름(F-27)·‘분류로 보기’ 의 ‘$$’(F-28), DB 호출 수)", "validation/validate-v229173-settled-bulk.mjs"],
  ["V22.9.171 사용자 분류(12-16 채널 문의 — 웹 예산 일괄 저장이 끝나면 아는 분류도 사용자 분류도 아닌 지출 줄 이름을 그 가계부의 지출 사용자 분류로 넣고(30개까지, 결과 글 셋, 넣을 이름이 없으면 쓰기 없음) 예산 화면이 분류에 없는 한도 줄을 알리며, 분류·키워드 화면 ‘내 분류’ 에서 소유자·관리자가 분류를 더하고(이름 규칙·키워드는 키워드 표 카드·같은 구분의 같은 낱말은 옮김) 지우며(카드도 — 이번 달 이후 예산 줄이 있으면 막음), 카톡 분류 고르기 목록은 사용자 분류 뒤에 기본 분류를 잇는다. 예산 줄 이름은 빈칸·대소문자만 다른 분류 이름으로 맞춰 저장하고, 사용자 분류 이름은 기록에 적힌 그대로의 낱말만 맞히며 수입 기록을 뒤집지 않는다 — Codex 처음 검토·고친 부분 재검토 고침. 예상 수입 화면은 바탕 그대로)", "validation/validate-v229171-user-categories.mjs"],
  ["V22.9.169 기록 결함 넷(12-13 Codex 분석 셋 — 백업 가져오기에서 날짜·구분·금액·내용이 같고 결제수단·분류만 다른 기록이 있는 행은 안내를 붙이고 처음에 고르지 않으며 지출자를 아는 앱 백업 행도 기록ID 로 고친 기록까지 같은 기록으로 빼고, 휴대폰 홈 ‘입력 바로 기록’ 은 빠른 입력을 열며, 정기 항목 지출자를 다른 참여자의 같은 기록과 같게 고치면 이번 달을 반영된 것으로 두고, 카톡 수정 금액 예문은 ‘금액 13000’ 이며 금액 단계 창이 끝난 바로 뒤 같은 사람의 맨 금액은 저장하지 않는다)", "validation/validate-v229169-record-fixes.mjs"],
  ["V22.9.168 관리자 쿠키 서명 먼저(12-12 AGY 점검 H-1 — 서명이 틀린 쿠키는 관리자 보안 줄을 읽지 않고, 맞는 쿠키·지난 세션 번호·지난 시각 쿠키는 예전과 같다)", "validation/validate-v229168-admin-session-order.mjs"],
  ["V22.9.168 입력 안전망(12-12 AGY 점검 입력 갈래 — ‘환불’ 의 진행·대기·부정 꼴(‘환불 처리 중’·‘환불 아직 못 받았어’·‘환불 취소’·‘미환불’ …)은 구분 되묻기(카카오 1:1·방·웹 빠른 입력·웹 저장), 띄어 쓴 합계 말(‘총 금액’·‘총 결제금액’·‘합계 금액’ …)은 합이 맞으면 두 건·안 맞으면 총액 되묻기, 결제 안 된 돈·기록하지 말라는 말·예시·사려는데·‘쓸 예정’ 과 맨 ‘계획 + 금액’ 은 안내, 1,500자 넘는 글은 해석 전에 나눠 보내 달라는 안내, 금액 조각의 소수는 넷째 자리까지·긴 숫자 줄 판정 시간 — 그대로인 글·DB 호출·새 1년 캐시 주소 셋만 v229168·옛 세 주소 운영 바이트 그대로)", "validation/validate-v229168-input-safety.mjs"],
  ["V22.9.167 카카오 명령·안전망(K 갈래 — 조사 붙은 예산 말은 기록으로 저장하지 않고 설정·안내, 목표를·…으로 정했어 = 계획 안내, 점으로 쓴 소수가 앞날·31일 넘게 지난 날짜로 읽히면 되묻기, 방금·아까는 24시간 안에 저장한 기록만, 합·소계·총액 합계 말 되묻기, 순대·현대 이름 저장, 이천 쌀·2080 치약 되묻기, 기간 지출·내역 보여줘·분류 얼마 조회, 백업·탈퇴·초기화·문의·로그인 안내, 취소 안내 세 갈래, 결제수단만 붙은 금액 조각 되묻기 — 1:1·방·DB 행·DB 호출)", "validation/validate-v229167-command-guards.mjs"],
  ["V22.9.167 ‘취소’ 끝말·‘환불’ 부정과 대기·합계 말·분류 낱말·웹 자산(12-09 후보 재현 W 갈래 — ‘취소’ 로 끝나는 지출 글(‘취소 15000’·‘커피 4500 취소’·‘주문취소 15000’·‘취소했어 15000’)은 저장하지 않고 결제·승인 취소와 같은 되묻기 길(수수료·위약금·불가·취소표·패널티·재결제·‘취소한/취소하고/취소 후’·환불·구분을 밝힌 글은 그대로)·‘환불(금)’ 바로 뒤의 부정(불가·안 됨·못 받·거절·거부)과 대기(신청·예정·대기·요청·접수·홀로 선 ‘중’)는 구분 되묻기(부정 뒤 물건 낱말은 지출)·여러 건 글이 구분 낱말로 시작하면 묻는 조각도 그 구분·합이 맞는 합계 말(소계·계·total·해서·=·→)은 합계를 버림·산 말 + 다른 분류 명사 = 그 분류·받은 돈 이름(장학금·근로소득·임금·사례금·출연료·인세·상금·포상금·떡값·기초연금) = 수입·흔한 낱말(요거트·두부·정수기·TV·태권도·맥북·닌텐도·위약금·이사 …)·‘아이폰/갤럭시’ 바로 뒤 네 자리 이상 수는 다른 수가 없을 때만 금액 · 카카오 1:1·단톡방·되묻기 예문·반복 방지·웹 빠른 입력(홈 셸·홈 스크립트)·웹 저장·웹 분류·가져오기가 같은 판정 · 새 1년 캐시 주소 넷만 v229167·옛 네 주소 운영 바이트 그대로)", "validation/validate-v229167-type-words.mjs"],
  ["V22.9.166 카카오 안전망·분류 표 없음 기억(K 갈래 — 한 줄의 글이 금액 자리에서만 낱말 조각과 맨 금액 조각으로 나뉘면(‘2080 치약 4500’·‘이천 쌀 30000’·‘맥주 500 4500’·‘커피 4500 5000’·‘₩5,000 커피 4,500’) 저장하지 않고 되묻기(답 세 줄·[오늘기록], 받은 글로 만든 예문(붙여 쓴 꼴·1,000원 미만 이름 뒤 수)과 고정 예문 — 다듬기가 만든 자리·숫자 + 숫자·합계 말 조각·저장한 답처럼 읽히는 예문은 고정, 앞 판 안전망과의 차례·수정 창 위·예산 금액 단계·처음 온 사람·늦은 답·곧바로 다시 보낸 같은 글), 그대로 두는 말(맨 금액뿐·날짜와 결제수단 말만 붙은 금액·사람이 나눈 글·금액 뒤 ‘&’·‘|’(해석기와 건수·금액이 같을 때)·여러 줄·합이 맞는 합계 끝말·한 건으로 읽히는 글)의 저장 행, 분류 표 없음(404 PGRST205) 기억 10분 → 1시간(기억하는 동안 카카오 저장·웹 화면이 다시 읽지 않음·1시간에 한 번 다시 읽음·표 있는 모드 그대로·장애는 기억하지 않음), DB 호출(빠른 길을 타지 않는 되묻기 글 목록), 시계 고정, 1:1·단톡방)", "validation/validate-v229166-kakao-guards.mjs"],
  ["V22.9.166 수입 낱말·분류 낱말·웹 자산(전체 점검 12-09 W 갈래 — 수입 명사로 끝나는 기록(‘알바 80000’·‘퇴직금 15000000’·‘지원금 250000’·‘국민연금 수령 600000’·‘12월월급 3200000’·‘야근수당 120000’)은 수입: 공용 구분 판정이 마지막 기본값으로 지출을 낸 글에서 다듬은 메모의 마지막 낱말이 수입 명사이거나 ‘받는 돈 이름 + 수령’ 일 때만(서버 해석과 웹 빠른 입력이 같은 함수), 뒤집지 않는 글(쓰는 말·‘받지 못한’·주는 쪽의 말·에게/한테/께·돈이 나온 자리 + 에서·카드/간편결제/계좌·괄호와 부호·금액 뒤 덧붙인 낱말·아는 앞말이 아닌 붙여 쓴 수당/일당·홀로 서지 않은 이자/배당 수령·기록 엔티티가 실린 요청·가계부가 지출 쪽에 가르친 낱말과 등록 결제수단)은 앞 판 그대로, ‘배당금 45000’ 은 되묻기 대신 수입 저장·받은 말의 되묻기 그대로, 앞 판 지출 행과의 중복은 원문이 글자 그대로 같을 때만 · 분류 덮는 세 꼴(반려동물 낱말 바로 뒤의 다른 분류 낱말·선물을 산 말(사고파는 선물 말이면 덮지 않음)·쿠팡 와우의 회비 꼴) · 흔한 낱말(정본 표의 답이 기타일 때만 서버 낱말, 끝말은 마지막)·가르친 키워드의 부분 일치는 앞 판 차례가 기타일 때만 · 카카오 1:1 = 단톡방 = 웹 빠른 입력(홈 셸 자산)·웹 분류 요청·웹 저장 · 저장소 요청 수 = 예전부터 수입이던 글 · 새 1년 캐시 주소 셋만 v229166·옛 v229165 세 주소 운영 바이트 그대로)", "validation/validate-v229166-income-words.mjs"],
  ["V22.9.165 카카오 흐름·해석 결함 고침(K 갈래 — 단톡방 분류 단추 두 걸음(저장 카드의 첫 걸음 ‘NN번 낱말 분류’ → 그 기록의 분류 이름 단추 ‘이름(NN번·표식)’(글 14자 안, 표식 = 그 카드 기록)·이름·번호, 다른 카드·당겨진 번호·표식 없는 글·지운 분류·그사이 바뀜은 바꾸지 않고 알림, 1:1 저장 답 단추 그대로, 기록만 구성원 거절, 처음 온 사람의 지난 단추는 쓰기 0)·‘X랑 Y 금액’ 앞 조각을 원문·메모·기본 분류에(‘하고’ 는 합치지 않음, 금액·날짜 읽기 그대로, 앞 판 원문 꼴의 중복·별도 구매)·버린 조각의 날짜 말 되묻기·띄어 쓴 건물 번호 ‘101 동’(조사·겹조사·서술 끝말) 되묻기·남이 낸 돈 ‘친구가 냈어’·‘회사에서 사준’·전해 들은 말 되묻기·카카오 쪽 외화와 대출 이자 되묻기·1:1 표식의 카드번호 가리기, 저장된 행·답 글·단추·표마다 쓰기·DB 호출, 1:1·단톡방)", "validation/validate-v229165-kakao-fixes.mjs"],
  ["V22.9.165 분류 낱말·웹 자산(외부 검토 12-07 W 갈래 — 흔한 지출 낱말(짧은 말은 그 낱말 그대로, 이 판이 더한 두 글자 낱말은 낱말 끝에서도)·담배 = 편의점·분류 이름 그대로 보낸 기록(‘식비 12000’ = 식비)·기본이 기타일 때 다듬은 메모로 한 번 더(‘CU에서’)·기억한 키워드의 부분 일치는 기본이 기타일 때만(키워드 + 비·값·료·세 예외)·거래내역 빠른 검색은 보이는 글만(제목 한 벌·칸 경계·가리기)·외화(띄어 쓴 통화·한글 수·끝말·괄호·파운드)와 대출 꼴 이자는 카카오·웹 빠른 입력·웹 저장이 같은 판정·결제수단 추론은 원문·결제수단 말의 낱말 경계·‘…외과’, 바뀐 자산 셋만 새 주소)", "validation/validate-v229165-category-web.mjs"],
  ["V22.9.164 서버·웹 결함 고침(외부 검토 12-07 W 갈래 — 방 연결 줄이 1,000줄을 넘어도 /my/groups·/start-guide·계정 통합·관리 목록이 끝까지(사용자 화면은 그 가계부 줄만 읽어 호출 수 그대로)·읽지 못하면 ‘연결 없음’ 대신 읽지 못했다고 알림 · 1:1 plusfriendUserKey 별칭은 확인한 뒤 isolate 에 10분 기억하고 잠금 없이 먼저 확인(둘째 말 DB 호출 = 별칭 없는 1:1 과 같음·연결이 빠지면 잠금 길) · 결제수단만 다른 정기 규칙도 저장 · 날짜 칸 끝에 숫자가 붙은 ‘2026-12-100’ 은 날짜 아님 · 일정·정기 금액의 다른 돈 단위는 저장하지 않고 원 금액만 안내 · 쿠키 안내 ab_room_reauth·소비몬 표시와 그 쿠키 HttpOnly · 키워드 안내 단추·시작가이드는 키워드 화면, 그 밖 예산 링크는 /budgets · 정기 카드 ‘지출자 확인 필요 N건’ · /reports 지출 합 = /annual·홈(옛 음수 지출을 부호 그대로 더함·0 바닥 없음·연결 환불 차감 한도도 같은 합) · 로그아웃이 본인 확인·계정 잇기 쿠키를 그 Path 로 지움 · 백업 내보내기 → 빈 가계부 가져오기 → 같은 행(조회 전용 지출자·2029년 날짜) · 조회 전용 방 보기의 리포트 링크·쓸 수 없는 빈 가계부의 단톡방 안내·방 전용 보기에서 누른 화면으로 로그인 뒤 돌아옴·‘송금 제안’)", "validation/validate-v229164-server-fixes.mjs"],
  ["V22.9.164 카카오 기록 해석 결함 고침(대출 꼴 이자 수입·띄어 쓴 외화(예산 금액 단계 포함)·결제수단 말을 건넌 ‘결제 안 했어’·서술어가 앞에 온 맺는 꼴·남이 사 준 것·‘할인 … 결제금액’·‘할인된 금액 … 결제금액’·‘할인된 가격 … 원래 …’·‘적립 N원’·나눈 말 + 금액 하나·남이 낸 나눈 돈·여러 줄의 다른 날짜는 되묻기, 정산 명령의 달(지난달·N월·YYYY년 N월·해 넘김, 그 밖의 때 말은 안내), 열린 수정 창이 분류 물음을 비켜 보냄·칸 고르기 전 ‘밥 5000원’ 은 두 길 안내, 반복 방지가 카드 답·‘새로 저장 N건’ 에도·여러 건 예시는 후보가 되는 첫 건(없으면 그 줄을 뺌) — 대조 말은 그대로 저장, 되묻기 DB 호출 < 저장·쓰기 0, 정산 달 읽기 = 이번 달, 1:1·단톡방, 월초·월요일·해 넘김)", "validation/validate-v229164-kakao-guards.mjs"],
  ["V22.9.163 단톡방 둘째 사람 기록 길(방 가계부를 만든 답 다섯 줄 = 누구나 함께 기록·방금 부른 분이 소유자·이름 정하는 법·권한 줄 그대로, 준비 안내·도움말 상태 줄 · 혼자 쓰는 방 한 줄 = 단톡방 그날 01번·오늘 날짜·이번 달 다른 사람의 기록(지출자·입력자) 없음·기록한 날 2·3번째만 · 참여 답 ‘이제 N명이 함께 써요.’(방 명단)·기본 이름이면 이름 줄·연결 가계부 꼴·묻기만 한 참여는 예전 그대로 · ‘지난주 요약’ 한 장 = 날짜 범위·지지난주 대비 세 꼴·분류 셋 + 그 밖·지출자 두 명부터·기본 이름 안내 · 월요일 그 가계부 그날 첫 기록(01번) 답 다음 말풍선의 짧은 한 장 + [지난주 요약](저장 답의 같은 단추는 카드로, 숫자는 요약과 같음, 환불 연결을 켜면 없음) · 1:1 분류 단추 = 해 + 금액 + 여섯 글자 표식, 금액·표식이 다르면 고치지 않음·단추를 닮은 말은 아무것도 바꾸지 않음·금액 없는 옛 꼴도 받음, 단톡방 단추 그대로 — 새 읽기 없음·DB 호출 그대로)", "validation/validate-v229163-second-member.mjs"],
  ["V22.9.162 카카오 판(저장 답 한 줄 = 그 분류의 이번 달 쓴 돈/예산·남은 돈 — ‘남은예산’ 분류 줄과 같은 숫자·예산 없는 분류는 그 분류 누적·여러 건/다른 달/첫 기록 답은 그대로 · ‘식비 얼마 썼어’ 같은 정확한 물음 꼴 + 그 가계부의 분류 이름 → 그 분류 한 장(요약·남은예산·잔액·예산 설정은 그대로) · 기타지출 한 건 답의 분류 단추(메모 낱말이 든 단추 글 — 번호가 바뀌면 고치지 않음)와 고친 분류의 가계부 키워드 기억(한 낱말만·다른 분류에서 빼기·30개 상한·잠금/쓰기 실패면 줄 없음) · 음식 낱말 사전 보강(분류 규칙 자산 새 주소, 끝말 규칙 그대로) · 1:1 좁은 자동 선택(활성 가계부 하나·소유자·방 흔적 없음·구성원 나 하나·지금 웹 로그인 식별 줄·고르기 흐름 없음·초대·연결 명령 아님 — 첫 기록은 방 연결과 같은 가계부 잠금을 INSERT 까지, 사람이 고르면 표시 지움, 방 연결이 자동 선택을 비움(요청당 50개)))", "validation/validate-v229162-kakao.mjs"],
  ["V22.9.161 금액 낱말 제목의 홈 줄 표시 고침(두 벌 제목 = bdi·제목 가리기 style 의 안전장치 .abTitleSafe[hidden]{display:none!important}·화면이 부르는 스타일 전부에 두 벌 제목을 고르는 다른 규칙 없음(대조군 span = 잡힘)·부르는 스크립트에 bdi 없음)", "validation/validate-v229161-title-fix.mjs"],
  ["V22.9.160 웹 화면 스크립트 고침(즐겨찾기 표식 = 기록 번호·옛 표식은 꼭 하나일 때만 그 기록·여럿이면 별 없이 알림 · 지운 기록의 검색 링크는 다른 행을 강조하지 않고 ‘지워졌거나 볼 수 없는 기록이에요’ · 즐겨찾기 불러오는 중·불러오지 못했어요·다시 시도, 저장 실패 서버 문구(role=status)·결과 모름은 다시 읽기·마지막 별을 끄면 다시 그림 · 빠른 입력 #quick·qf 지우기·연 화면으로 돌아가 연 단추에 초점·Esc 는 맨 위 창 하나 · 금액 가리기의 제목(금액 낱말이 든 제목만 분류명 — 홈·거래내역·검색·즐겨찾기 API 같은 규칙, 가리기 정규식은 그대로) · 검색 결과 목록 항목 역할은 행에·리포트 기간 탭 대비 4.5:1 · 즐겨찾기 표식 행이 없으면 조회 없음 · 결제수단 낱말 메모 정리(금액·날짜 읽기 그대로) · 구독 계산표 월 구독 30일 청구 모두·월 환산 한 번 · 예산 편집기 저장 띠 ‘계획 차액’ · 바뀐 1년 캐시 자산 여덟·계산표 아홉 새 주소, 옛 주소는 옛 바이트)", "validation/validate-v229160-web-fixes.mjs"],
  ["V22.9.159 카카오 결함 고침(예산 금액·확인 단계의 기록은 저장하지 않고 되묻기·흐름이 열린 채 저장하면 닫고 한 줄·금액 단계의 수가 없는 말은 흐름을 닫고 원래 처리로·여러 건 답의 ‘외 N건’ 줄·남은 예산 물음 고정 꼴·주·달 기록 명령과 하루 목록 꼬리·가계부를 고르는 중 온 기록의 ‘아직 저장하지 않았어요’(1:1 자동 선택은 이 판에 없음)·받은 돈 방향·내 계좌 사이 이체·한글 금액 갈림 되묻기·되묻는 답의 결과 머리 clarify·‘분류별 예산’)", "validation/validate-v229159-kakao-fixes.mjs"],
  ["V22.9.159 서버 화면·데이터 고침(가져오기에서 수입·지출 금액 칸이 둘 다 있는 표의 금액이 한쪽 칸에만 있고 구분 글이 반대로 읽히면 금액 칸 방향 + 확인 필요·까닭 글, 미리보기 ‘선택한’ 처음 값 = 기본 선택 저장 결과, 관리자 가져오기는 그런 행을 저장하지 않고 행 번호·까닭 · 정기 항목 고치기 칸의 판(rev — 고칠 수 있는 칸 여덟의 해시, 반영한 달 제외)을 잠금 안에서 견줘 두 창의 늦은 저장은 쓰지 않고 ‘다른 곳에서 먼저 바뀌어’ 안내, 판 없는 요청은 저장하지 않고 화면을 새로 열어 달라는 안내, 옛 길 /my/recurring/save 도 같은 확인 · 스마트 도구 반복 후보 지정일 상한 31(‘말일’) · 본 날이 모두 그달 말일이면 후보 지정일 31, 생활비 리포트 후보 글도 ‘말일’ · 무지출 챌린지 기록 여부는 오늘과 끝날 가운데 이른 날까지 · 홈 ‘분류·키워드’ 바로가기와 시작 가이드 5단계가 보던 달을 실음 · 예산 머리 카드 ‘계획 차액(예상 수입 − 지출 예산)’ · 기록 0건·쓸 수 있는 가계부의 이번 달 홈 머리 말 = ‘첫 기록 남기기’(빠른 입력 열기), 예산 권유는 그 아래 — 읽기 수 그대로)", "validation/validate-v229159-data-fixes.mjs"],
  ["V22.9.158 총무 정산 완료·취소·지우기·이력(총무 화면 결과 아래 완료 — 소유자·관리자, 숨은 조건·미리 본 지문·확인 체크, 잠금 안에서 스위치·역할·이력·명단·지출을 다시 읽어 같은 계산으로 지문 대조 · 중복·32 KB 상한 · 항목에 month 칸 없음(환불 잠금·완료 달 표식에 걸리지 않음) · 총무 항목만 취소 → 지우기 · 총무 정산 이력 최근 10건 · 지금 정산 이력 표의 ‘총무 정산’ 줄(총무 항목이 없으면 바이트까지 같음) · 겹치는 완료 정산 알림)", "validation/validate-v229158-treasurer-complete.mjs"],
  ["V22.9.157 총무 정산(운영자가 관리 상세에서 켠 가계부에만 정산 화면의 ‘총무 정산’ 카드와 /settlement-summary/treasurer — 기간·행사 단위, 참여자·몫·정해진 금액·면제, 원 단위 근거, 기본값(소유자·관리자) · 꺼진 가계부는 정산 화면·카카오 답·홈이 바이트까지 같음 · 기본 조건 = 지금 정산(무작위 3,000건) · 삭제 뒤 정리가 두 줄을 같은 DELETE 로)", "validation/validate-v229157-treasurer-settle.mjs"],
  ["V22.9.156 관리 화면 남은 것(관리자 JSON API 의 가계부 범위 — 가계부 없음 400·가계부 칸 여럿 400·bootstrap 최근 30곳·일괄 수정은 고른 가계부의 기록만(없는 기록과 같은 답), 가계부 없는 백업 = 백업 화면의 가계부 고르기, 옛 관리 화면 머리 ‘관리 · 가계부 이름’, 가계부 상세의 이어진 단톡방 대조 상한 ‘N곳 이상’, 관제 2.0.1 관리 홈 링크)", "validation/validate-v229156-admin-scope.mjs"],
  ["V22.9.155 관리 홈·기록 관리(관리자 로그인 뒤 첫 화면 = 문의 처리용 관리 홈 — 자주 오는 문의·오늘 수(한국 시간 경계)·최근 만든 가계부·가계부를 넘은 최근 처리 기록·운영 링크, 가계부를 고르지 않은 옛 탭 여덟 = 가계부 고르기(찾기 for·/admin/csv 막기), 가계부를 고른 옛 화면 = 고정 머리·접힌 빠른 기록·일괄 패널, 섞인 일괄 거절)", "validation/validate-v229155-admin-home.mjs"],
  ["V22.9.154 카카오톡에서 본인 확인(방에서 번호 보내기 — 오픈채팅방 계정 소유자의 가계부 삭제·소유자 양도·첫 비밀번호: 웹에서 받은 6자리 번호를 그 사람이 단톡방·1:1 에서 보내면 확인, 같은 방의 다른 사람·다른 브라우저·지난 번호·틀린 번호 5번·용도와 가계부 바꿔치기·다시 쓰기는 막음, ‘본인확인 번호’ 는 기록 해석보다 먼저라 금액으로 저장되지 않음)·‘웹 연결 코드’ 별칭·승인 대기 문구·지운 방의 옛 [웹 가계부 열기] 안내", "validation/validate-v229154-room-reauth.mjs"],
  ["V22.9.154 관리 화면(문의 처리 — 관리 틀·통합 찾기·최근 순 가계부 목록·id 로 바로 읽는 상세·소유자 한 명·회원 번호로 넣기·이름 확인 삭제·처리 기록, 가계부 2,000곳·줄 상한 1,000 픽스처, 사용자 화면 그대로)", "validation/validate-v229154-admin-console.mjs"],
  ["V22.9.153 카카오 기록 해석 네 결함(점검 2026-12-02 1·2·3·11번 — 하지 않았다는 말·하려던 금액·같은 금액 여러 번·할인 전 가격·금액 앞 날짜 말 둘은 저장하지 않고 되묻기, 카드사 이름 + 카드 + 네 자리 + 단위 금액 꼴의 끝자리 떼기; 읽는 규칙은 넓히지 않음, 1:1·단톡방 같은 결과)", "validation/validate-v229153-kakao-parse.mjs"],
  ["V22.9.153 백업 두 결함(점검 2026-12-02 4·5번 — 여러 쪽 백업은 읽기 앞뒤 바뀜 표식(마지막으로 바뀐 줄·정확한 건수)이 같을 때만 한 시점 파일로 내보냄, 가져오기의 ‘이전 구성원’·‘미지정’·‘(나간 구성원)’ 은 이름이 같은 참여자가 있어도 그분으로 정하지 않고 확인 후 저장)", "validation/validate-v229153-backup.mjs"],
  ["V22.9.152 단톡방 이름 번호·이름 명령·카카오 본인 확인(번호는 기본 이름이 같은 사람끼리의 참여 순서 — 누가 이름을 바꿔도 다른 사람 번호 그대로, 같은 이름·기본 이름 꼴 거절, ‘내 이름 바꿔줘’ 는 이름을 물음, 본인 확인은 로그인과 같은 판정·실패 문장 다섯·대표 카카오를 덮어쓰지 않음)", "validation/validate-v229152-names-reauth.mjs"],
  ["V22.9.151 계획·리포트 화면 개편(예산·정기 수입·지출·생활비 리포트·연간 리포트를 홈 문법으로 — 탭 둘·‘전체 요약’ 넘김·접힌 편집기·한 장 리포트) + 시안 단계 Codex 처음 검토·재검토의 재현 장면 + 새 설계 규칙·자산 전달", "validation/validate-v229151-plans-reports.mjs"],
  ["V22.9.150 웹 가계부 홈 전면 개편(흐름이 보이는 장부 — 한마디·큰 숫자 → 문장 → 흐름 그래프 → 밑줄·이번 주 이어 긋기·지난주 한 장·앞으로 나갈 돈·어디에 썼나·새로) + Codex 처음 검토·재검토의 재현 장면 + 홈 스크립트 가짜 DOM 실행 + 자산 전달 규칙", "validation/validate-v229150-home-flow.mjs"],
  ["V22.9.149 정기 수입·지출 화면 개편(한 화면 — 요약 카드·그 달 기록 막대·한 달 흐름 점·안내 줄, 줄마다 상태 칩과 고치기, 이름·금액·날짜 세 칸 새 항목, 지난 기록에서 찾기, 접힌 납부·입금 일정; 지출자 자격 = 예약 실행과 같은 판정, 지난달은 그달 실제 기록, ‘방금 추가’ 는 저장 결과·10분 안, 화면 금액 판정 = 서버 저장 처리, 디자인 시스템 2판 색·형광펜·날짜, 화면 CSS 는 1년 캐시 자산 recurring-v229149.css)", "validation/validate-v229149-recurring-simple.mjs"],
  ["관제 2.0.0 종합 관제(5분 기록을 매시 15분 이후 한 시간씩 묶어 30일 추세 — 누계 끝점·UTC 0시·23시 55분·집계 수정, DB·접속 검사 한 시간, 요청 표본 묶음을 D1 SQL 과 model.telemetryHour 로 같은 표본에서 대조, 진행 위치(앞으로 먼저·31일 거꾸로·한 번에 8시간)·40일 보관·화면 답 글자열 잇기·알림 범위 제외, 화면 24시간·7일·30일 그래프·평소 범위 띠·지금 알아야 할 것·값 읽기 말풍선·키보드·이스케이프·값 없음 표기, 비율 분모·지난주 짝, Codex 검토 고침 — 묶음 첫 시간의 앞 표본·다시 메워도 이미 쓴 시간 유지·진행 위치 비교 후 쓰기·D1 집계 수정 표시·제공자 하루 누계·오늘 = 조회 시각의 UTC 날짜·60분 환산 비교·늦은 묶음 판정 쉼·서버 경고와 합치기(높은 등급)·5초 초과 표시·모르는 CPU 한도 초과·/ready·이용 현황 빠진 날짜, Codex 재검토 고침 — 앱 오류율은 앱 경고에만·늦게 시작한 앞 회차 건너뜀·누계 끝 분(ae·re)·늦음은 실제 자료로·이용 현황 기준일·D1 빈 칸 설명·요청 카드 기간·요약의 초과·빈 날 설명·화면 답 경로의 정렬 횟수, 변이 104개)", "validation/validate-monitor-v200-renewal.mjs"],
  ["V22.9.148 첫 기록(관제가 못 알아들음 NO_MATCH·금액 없음 NO_AMOUNT·인사 GREETING·첫 안내 FIRST_CONTACT 를 답을 만든 곳의 표시로 세고 저장 줄에도 그 이름, 단톡방·링크 카드 답도 1:1 과 같은 기준, 못 알아들은 뒤 바로답 기록방법·도움말 보기, 1:1 도움말 예시 @ 없음, 웹 정산 소수 몫 V147:G-2 = BigInt 정답·정수 몫은 예전 식과 같음, 운영 DB 권한 정리 기록 파일 + 병합 뒤 Codex 검토 고침: 실패 사례 저장을 꺼도 메모리에 남던 문장, 이름 줄 꼬리표 전부·겹친 따옴표·표시의 한 줄 대조·carousel 머리말·listCard·itemCard, 가계부 전환 길의 첫 안내, 소수 넷째 자리 몫·비율·인원수 지문의 계산식 표지, 기록 SQL 의 실행되는 문은 begin·가드·rollback 뿐)", "validation/validate-v229148-first-record.mjs"],
  ["V22.9.147 모임 정산 계산기(/group-settlement — 계산기와 웹 정산 buildSettlementModel 에 예제 4개·무작위 모임 800개를 넣어 사람별 몫·송금 제안 대조, 다시 적어 달라는 말, 화면 스크립트의 계산 함수 = 검사한 함수 글, 서버가 먼저 그린 표·쪽 글의 숫자 = 예제 계산, 사이트맵·링크)", "validation/validate-v229147-group-settlement.mjs"],
  ["V22.9.146 실제 화면 사진(예시 데이터로 찍은 웹 가계부 네 장 — 생성 파일·1년 캐시 주소·시나리오 문장을 지금 코드로 다시 보내 저장 값·정산·화면 글 대조), 처리방침 이용 목적 추가 개정 알림(2027-01-04 시행, 30일), 공개 문구 ‘가상’ → ‘예시’", "validation/validate-v229146-real-screens.mjs"],
  ["V22.9.145 카카오톡 문장 사전(/kakao-sentences — 실린 문장을 1:1·단톡방 두 길로 다시 보내 저장 값·답 첫 줄이 결과 파일·쪽의 표와 같음, 사이트맵·안내 쪽 링크·광고 화면 목록)", "validation/validate-v229145-kakao-sentences.mjs"],
  ["V22.9.144 예산 명령의 해 말(내년·올해·작년·재작년·지난 해·다음 해·금년 + N월 = 그해 그달, 분류에서 해 말을 뗌, 해 말 없는 N월은 가장 가까운 해 그대로)·날 없는 예산 설정 명령은 기록 길의 달력 답보다 예산 처리기(날을 적은 말은 달력 답 그대로)", "validation/validate-v229144-budget-year.mjs"],
  ["V22.9.143 업데이트 소식·RSS·검색 제목(V22.9.20 부터 판마다 한 번씩·가장 새 묶음 = 지금 판, /updates.xml RSS 2.0 항목 = 묶음, 첫 화면 문서 제목 = 카카오톡 가계부·단톡방 가계부, /kakao-guide = 카카오톡 가계부 입력 방법: 1:1 채팅과 단톡방)", "validation/validate-v229143-updates-feed.mjs"],
  ["V22.9.142 애드센스 1주차(글 합치기 40→31편·옛 주소 308·합친 세무 글의 기준 한 줄과 국세청 원문 단추, 방문 측정 CSP 는 공개 화면만, /about 심사자 문장 빼기)", "validation/validate-v229142-adsense-week1.mjs"],
  ["V22.9.141 카카오 판(저장 답 한 줄 + 분류·수정 안내 규칙, 여러 줄 머리말의 날짜·받은 돈 되묻기 V140:P-5, 거스름·나눔 빈틈)", "validation/validate-v229141-kakao.mjs"],
  ["V22.9.140 공개 화면 판(V139:A-8 세무 계산표 문구 막기, A-7 실손보험 FAQ 답, 본문·예제가 바뀐 글에만 수정일, /about 수정 기록 절 없음, 찾는 말이 든 제목, 카카오톡 채널 1:1 채팅 단추, 첫 화면 ‘처음이라면 이 글부터’, /demo 봇 말풍선은 지금 봇 답 그대로)", "validation/validate-v229140-public-examples.mjs"],
  ["V22.9.139 애드센스 재심사 보강(서브도메인 푸터 분리·빈 광고 칸 숨김, 본문 계산표 9종·세무 계산기 없음, /demo 한 줄 기록 예시 = 봇 해석기 결과, 차트 3편 = 계산표 예제 값·주제별 대표 단추·/articles 계산표 모음·/about 생성형 도구 밝힘, 로그인 웹 앱 문맥 연결)", "validation/validate-adsense-master-v229139.mjs"],
  ["V22.9.107 광고 검토 후속(D-1 유입 매개변수·앵커가 붙어도 정본 문서면 광고, D-2 애드핏 FAQ 문구, D-3 계산표 글 절 순서, D-4~D-6 계산표 변경 전 결과·휴대폰 2열·머리꼬리·주소 판, D-7 글 목록 ‘계산표 포함’)", "validation/validate-ads-review-fixes-v229107.mjs"],
  ["V22.9.106 public worksheets, arithmetic, privacy and exact ad activation", "validation/validate-public-value-v229106.mjs"],
  ["V22.9.105 R-1 단톡방 링크 단추로 바로 열기(카카오가 붙인 botUserKey·botGroupKey + 방 가계부 구성원 → 로그인 화면 없이 그 방 가계부 홈 + 동의 팝업, 안 맞으면 V22.9.104 그대로)", "validation/validate-room-open-v229105.mjs"],
  ["V22.9.104 J-9 기록 수정·삭제 경쟁(구성원 저장·삭제는 ‘지출자 = 나’ 조건, 웹·카카오 충돌 안내, 소유자·관리자 그대로, 요청 수 그대로)", "validation/validate-edit-race-v229104.mjs"],
  ["V22.9.104 출시 전 글·첫 화면·공지 띠(A-1 닫기 ×, A-2 첫 화면 최근 글, A-4 세무 글 8편 사실 확인 고침)", "validation/validate-prelaunch-content-v229104.mjs"],
  ["V22.9.104 카카오톡 인앱 시작 화면(홈 미리보기 위 동의 팝업)·첫 카카오 로그인 기본 가계부·홈 동의 팝업(ab_cs)·POST /my/consent", "validation/validate-kakao-home-v229104.mjs"],
  ["V22.9.114 약관 안내(동의 체크 칸·홈 동의 팝업 → 카카오 폼 아래 ‘계속하면 이용약관에 동의한 것으로 봅니다’ 한 줄 + 홈 안내 띠 #abTermsBand·POST /my/consent via band, 보통 로그인은 바로 카카오 303, 가입 폼 동의 칸 유지, 방침 6·12절·약관 2절)", "validation/validate-terms-notice-v229114.mjs"],
  ["V22.9.115 단톡방 호출 참여(확인된 요청이면 봇을 부르기만 해도 승인 없이 구성원, 가계부 없는 방은 첫 호출자가 소유자로 공동 가계부 준비, 나간 이력·해제된 방·조회 전용·추정 키·미확인 요청 제외, 웹 ‘참여자·초대’ 소유자 양도 POST /my/household/transfer-owner)", "validation/validate-room-join-v229115.mjs"],
  ["V22.9.116 출시 전 P1 둘(카카오 ‘방금’ 이 가리키는 기록 — 마지막 저장 뒤 다른 기록을 고쳤으면 되묻고 아무것도 안 바꿈, 무지출일 한 규칙 — 가계부 만든 날부터·직접 적은 기록 없는 기간은 셈 안 함·필터 건 분석에서는 숨김, 리포트·종합 리포트·소비 분석·관리자 화면 같은 값)", "validation/validate-prelaunch-p1-v229116.mjs"],
  ["V22.9.117 계정 잇기 확인(같은 웹 계정의 다른 카카오 로그인으로 확인해도 잇기 — 제안의 카카오 id 가 아직 그 웹 계정 것일 때만, 다른 사람 카카오 계정은 그대로 거절, 보통 브라우저의 다시 확인은 카카오 로그인 화면 새로(prompt=login)) + 확인 화면 배치(keep-all·간격·오류 위치·두 줄 계정 줄·단추 굵기·테마) + V22.9.121 장면 11a·11b(계정 잇기 경로에서도 설정 줄 옮기기가 합치기 뒤처리의 맨 끝, 웹 계정 안내 확인 기록 없음·있음, 옮기기 안의 순서)", "validation/validate-account-link-v229117.mjs"],
  ["V22.9.118 문구·약관(약관 3·4절과 안내 5곳을 V115 동작에 맞춤 — 방 가계부를 처음 준비한 사람이 소유자, 부르기만 해도 승인 없이 구성원, 기록 한 건은 바로 삭제와 ‘복구 01번’; 개정 공고·시행일과 안내 수정일, /support 미래 약속 문구 삭제, 챗봇 첫 기록·첫 참여 답(저장·참여 뒤)과 단톡방 빈 멘션 인사·설명서 첫 화면의 약관 안내, 계정 잇기 안내, robots /support/go/)", "validation/validate-copy-fixes-v229118.mjs"],
  ["V22.9.118 화면(다크 대비 6화면, /meeting-households 단추 겹침, 같은 이름 가계부 이름표 ‘ · M/D’(선택기·머리줄·사이드바·표, 해가 다르면 ‘25/11/8’), 좁은 화면 입력칸 16px, 정산 공유 문구 초대코드 삭제, ‘매월 반복’ 체크 숨김, 백업·메뉴·목표·정산 방식·만들기 단추 문구, 홈 ‘N월 보는 중’)", "validation/validate-ui-fixes-v229118.mjs"],
  ["V22.9.118 보안(로그인 시도 제한에 IP 와 무관한 계정 전체 횟수(끄기·모르는 값 규칙)와 비밀번호 대조 길의 IPv6 /64 묶기, 강한 식별(kakao·local) 계정은 방 단추 주소 값으로 세션을 주지 않음, 배포 도구 되돌리기 — 명령 줄 대신 id 만·서울 DB 전환 앞 버전 거절·되돌린 판 응답만 세는 /health·/ready·같은 판 경고)", "validation/validate-security-fixes-v229118.mjs"],
  ["V22.9.119 리포트·분석 숫자와 문장(진행 중인 달 총 지출·총 수입 기준 줄, 지난달 같은 기간 비교와 색, 배달/외식 = 생활비 리포트 배달+외식 묶음, ‘주거·통신·보험·구독’ 이름, 카카오 ‘이번 주’ 는 오늘까지, 최근 3개월 평균, 예산 미설정, 수입 없으면 저축률 ‘-’, 직접 적은 기록이 없는 기간은 판정 안 함, 지난 달 보기 ‘N월’, 홈 지난달 말일까지; 소비 분석 보호 해시 그대로)", "validation/validate-report-numbers-v229119.mjs"],
  ["V22.9.119 운영 견고화(같은 날 같은 문장 카카오 기록이 유일 인덱스에 걸리면 사실대로 답하고 표식·잠금을 남기지 않음, 웹·관리자 수정 409 record_same_kakao_text, DB 호출 예산 변수 50~900 과 잘못된 값 이벤트, 예약 실행 기록 db_budget, 백업 절차 문서, 검토용 인덱스 제거 SQL 의 RAISE 가드)", "validation/validate-ops-hardening-v229119.mjs"],
  ["V22.9.120 카카오 기록 저장 직전 안전망(고치는 말·묻는 말·읽지 못한 날짜 말·달 없는 앞날 N일·계획·전해 들은 말은 저장하지 않고 되묻기, 1,500자를 넘는 글은 판정 안 함, 늦은 답도 같은 판정, 세 저장 지점 모두 안전망 → 금액 상한 순서, 방에서 되묻는 말도 답 뒤 참여, 파서는 그대로)", "validation/validate-kakao-input-guards-v229120.mjs"],
  ["V22.9.120 통합 수정(V22.9.119 거절 답의 다시 보낼 예시는 안전망도 통과할 때만 · 판정 날짜는 그 요청의 오늘, 방에서 안전망이 되묻고 답 뒤에 처음 들인 사람의 약관 안내 빠짐 이벤트 after_reply)", "validation/validate-kakao-guard-examples-v229120.mjs"],
  ["V22.9.121 회원 번호(MB-XXXX-XXXX: 세션 비밀값 HMAC 앞 40비트, 내 계정·보안 카드와 복사 단추, 사용자 id 는 화면에 없음, 화면 GET 은 쓰지 않고 기억 줄은 화면이 보일 때의 신호 POST /my/member-code/seen 이 답 뒤 한 번 ignore-duplicates; 관리자 회원 번호 찾기·틀린 기억 줄 바로잡기·전체 사용자 목록(이름·번호·id 앞자리 찾기, 50명씩, 계정 유형·가입일·후원 상태, 통합됨, 화면 한 번 DB 5번 이하 — 번호로 읽히는 이름을 표시 이름으로도 찾을 때만 6번); /support 는 로그인 이름 대신 회원 번호; 방침 6절 회원 번호·후원 줄·ab_sp·12절 V22.9.118 문단 끝 문장(같은 조건); 저장 오류 화면의 카드, ‘Kate Moss’·‘MB…’ 이름은 이름으로, 마지막 쪽 뒤 빈 쪽, 번호로 못 찾으면 표시 이름으로도(정식 꼴은 아님), 훑기 실패는 다시 시도 안내)", "validation/validate-supporter-id-v229121.mjs"],
  ["V22.9.121 후원자 표시 옮기기·포인트 색(계정 통합 뒤 보조 계정의 후원자 표시를 주 계정으로 옮기거나 합치고 보조 줄 지움·안내 확인 기록 복사, 읽기 1 + 쓰기 3 이하·기존 뒤처리 다음 맨 끝에서 남은 호출로만(옮길 줄이 있든 없든 기존 정리 같음), 실패해도 통합 그대로 + 운영 이벤트; 쿠키 ab_sp 로 모든 셸 화면에 포인트 색 — 홈·전체 메뉴·참여자가 주고 지움, DB 읽기 추가 없음, 공개·관리자·로그인·HTML 아닌 응답은 바이트 그대로, 로그아웃·세션 바뀜은 지움)", "validation/validate-supporter-carry-v229121.mjs"],
  ["V22.9.138 빠른 입력 시트 3층(해석 결과 한 줄 + [고치기] · 자주 쓰는 칩 한 줄 다섯 · 큰 금액 칸 56px · 금액 단축 단추는 접힌 칸으로 · 날짜는 오늘·어제·7월 10일 · 입력칸 없는 시트의 초점은 [닫기] · 방 전용 보기의 알림 링크 표시 · 첫 안내의 캘린더 단계 · 자산 주소 v229138)", "validation/validate-v229138-quick-sheet.mjs"],
  ["V22.9.137 홈 단순화(‘이번 달 요약’ 카드가 리포트 카드 넷과 수입 대비 사용·들어온 돈·나간 돈을 대신 — 저장한 홈 구성은 그대로 · 한 줄 거래 행과 날짜 머리 · 홈의 챌린지는 밝은 카드와 끝난 뒤 사흘 한 줄 · 홈 자산 주소 v229137)", "validation/validate-v229137-home-simplify.mjs"],
  ["V22.9.136 간격·색 정리(방 전용 보기 띠의 두 단추 한 묶음 · 열 수 없는 링크 흐리게 · 어두운 테마 선택 구분 · 공개 메뉴 현재 위치 · 홀수 px 간격과 회색 글자색을 눈금으로 · 자산 주소 v229136)", "validation/validate-v229136-spacing-color.mjs"],
  ["V22.9.135 함께 고치는 가계부(번호는 그날 가계부 기록 전체의 순서 · 구성원이 채팅과 웹에서 다른 사람의 기록도 고치고 지움 · ‘기록만’·조회 전용·지출자 바꾸기·복구는 그대로 · ‘오늘기록’ 의 이름 · 단톡방 번호 물음의 봇 부르기)", "validation/validate-v229135-shared-edit.mjs"],
  ["V22.9.134 단톡방 답 다듬기(안내 줄에 봇 부르기 @말해가계부 — 1:1 은 그대로 · 읽기 쉬운 정산 답 · 번호는 사람마다 따로라는 안내)", "validation/validate-v229134-room-hints.mjs"],
  ["V22.9.133 지운 방에서 한 번 눌러 새로 시작(거절 답의 단추 하나로 새 가계부를 만들고 그 방에 연결 — 누른 사람이 소유자 · 가계부는 하나 · 기록만으로는 다시 만들지 않음 · 실패 때의 안내)", "validation/validate-v229133-room-restart.mjs"],
  ["V22.9.132 여는 중 화면(가계부 첫 요청에 로딩 화면을 먼저 — 주는 조건 · 화면 한 장 · transform·opacity 움직임 · 다시 여는 스크립트 · 끼워도 같은 결과 · 되풀이 없음)", "validation/validate-v229132-entry-progress.mjs"],
  ["V22.9.132 삭제·해제된 방의 안내(다시 만들지 않는 까닭 · 다시 시작하는 두 길과 단추 · 안내대로 하면 연결되고 저장됨 · 그대로인 방들)", "validation/validate-v229132-room-restart-guide.mjs"],
  ["V22.9.131 기록 지키기(열린 수정 창의 기록 꼴 말은 바꾸지도 저장하지도 않고 되묻기 · 백업 CSV·관리자 JSON 은 읽는 사이 바뀌면 다시 읽고 없는 가계부는 404 · 띄어 쓴 분수가 날짜로 읽힌 기록 되묻기 · 스마트 도구 예산 잔여의 확인 불가·설정 전 · 자동 리포트 확정 실패 다시 만들기 · 긴 즐겨찾기 표식 · 첫 비밀번호 안내와 방 단추)", "validation/validate-v229131-record-safety.mjs"],
  ["V22.9.130 방 전용 보기(식별 값으로 확인된 구성원을 그 방 가계부만·보기 전용으로: 세션 표의 가계부 범위 · 요청 관문 · 역할과 목록 · 그 밖의 요청은 로그인하지 않은 사람과 같음)", "validation/validate-v229130-room-only-view.mjs"],
  ["V22.9.129 단톡방 웹 가계부 열기(PC 카카오톡: 방 표식 · 화면 없는 카카오 로그인은 그 방 가계부를 읽을 수 있는 계정만 · 로그인 뒤 그 방 가계부로)", "validation/validate-v229129-pc-room-open.mjs"],
  ["V22.9.128 웹 확인 수정(셸이 없는 화면에는 움직이지 않는 ‘접기’ 단추를 내지 않음 · 없는 주소 화면의 제목은 낱말 단위로 줄바꿈)", "validation/validate-v229128-web-check.mjs"],
  ["V22.9.127 수입·지출 고르기 단추(단톡방은 단추 이름이 나가므로 내지 않고 봇 부르기 단추 · 1:1 은 보낼 글이 온전히 실릴 때만 · 예전 단추 이름 안내)", "validation/validate-v229127-room-buttons.mjs"],
  ["V22.9.126 카카오(늦은 답이 삭제·복구·수정 명령을 다시 보내게 하지 않음 · 처리 중 안내 · 예산 읽기 실패 답 · 읽지 못한 말 알림 · 열린 고치기 세션)", "validation/validate-v229126-kakao.mjs"],
  ["V22.9.126 저장 직전 되묻기 가족(금액 범위·외화·거스름돈·할인과 포인트·단가와 수량·나눠 낸 돈·총액과 내역·날짜 둘 이상·수입과 지출 말이 읽힌 구분과 어긋남)", "validation/validate-v229126-guards.mjs"],
  ["V22.9.126 화면·공개·라우터(사용자 글의 낱말을 바꾸지 않음 · www 주소의 바깥 사이트 넘김 차단 · 가져오기 금액 읽기 · /health 공개 값)", "validation/validate-v229126-shell.mjs"],
  ["V22.9.126 정산·가져오기·정기 항목(구성원이 고른 지출자 · 지출자 확인 필요 · 정산 완료 지문 · 화면 사이 월말 예상 일치)", "validation/validate-v229126-web.mjs"],
  ["V22.9.126 로그인·구성원(소유자 양도 재확인 · 카카오 로그인 횟수 제한과 안내 문구 · 설정 쿠키)", "validation/validate-v229126-auth.mjs"],
  ["V22.9.126 운영자 화면(가계부 목록 묶어 읽기 · 긴 목록 · 관리자 화면 오류 답)", "validation/validate-v229126-ops.mjs"],
  ["V22.9.126 관제 1.8.0(화면 새로 읽기 300초와 이력 읽기 줄임 · 끊긴 실행 뒤 경고 다시 보내기 · 관제 몫 CPU 초과)", "validation/validate-v229126-monitor.mjs"],
  ["V22.9.125 글자·굵기 눈금과 위계·밀도(글자 11~36px 열한 단·굵기 400~800 다섯 단 · 역할별 굵기 · 휴대폰 위쪽 빈 띠와 예산 카드 · 설정 표를 카드로 · 꼬리말 링크 44px · 스타일시트 세 개의 주소 v229125 와 옛 주소 보관)", "validation/validate-hierarchy-density-v229125.mjs"],
  ["V22.9.124 UI/UX 기준 점검(좁은 화면의 44px 터치 영역 · 정산·오늘 예산·결제수단 표와 공개 화면의 넓은 표를 카드로 쌓기 · 표 상자 포커스 표시 · 목표 추가 폼의 입력칸 위 이름 · /demo 입력칸 16px · 셸 CSS 주소 v229124 와 옛 주소 보관)", "validation/validate-prelaunch-polish-v229124.mjs"],
  ["V22.9.123 재방문 장치 1차(기록 저장 답의 ‘이번 달 …’ 한 줄 — 예산 현황·이번 달 요약과 같은 숫자, 읽기 실패·지연·상한이면 그 줄만 빠짐 · 월요일/월초 요약 단추 · 첫 기록 답의 채팅방 고정 안내 · 끄는 변수)", "validation/validate-return-reasons-v229123.mjs"],
  ["V22.9.122 출시 전 점검 1(카드 승인 문자 한 통 읽기와 알림 문자 안전망 여섯 가지 · 금액 하나만 받는 웹 폼 칸 · JSON null 본문 · 로그인 확인을 못 했을 때의 ‘잠시 뒤 다시’ 안내)", "validation/validate-prelaunch-sweep-v229122.mjs"],
  ["V22.9.122 출시 전 점검 2(말일 예약 실행 뒤에 만들거나 다시 켠 정기 규칙의 그 달 몫)", "validation/validate-prelaunch-cron-v229122.mjs"],
  ["V22.9.122 출시 전 점검 3(카카오 예산 현황의 달 말 · ‘초대코드 CODE’ 참여 · 방에서 ‘가계부 참여’ 답 문구)", "validation/validate-prelaunch-kakao-commands-v229122.mjs"],
  ["V22.9.122 출시 전 점검 4(단톡방 둘째 사용자 자동 참여가 저장소 실패 한 번으로 막히던 것 · 일시 오류 답 문구)", "validation/validate-prelaunch-room-resilience-v229122.mjs"],
  ["V22.9.113 예산 명령 되묻기 설계 유지(Gemini ① 결함 아님)·모호한 말 안내 한 줄·‘월 예산’ 전체 예산", "validation/validate-budget-command-fix-v229113.mjs"],
  ["V22.9.112 Gemini 후속 수정(합계 조사, 분류 챌린지, Cron 머리막힘, 강제 내보내기 정리, 방 열기 쿠키)", "validation/validate-gemini-fixes-v229112.mjs"],
  ["V22.9.111 UI 개선(홈 요약 필터 범위, 분석 탭 대비, 가계부 활성 카드)", "validation/validate-ui-improvements-v229111.mjs"],
  ["V22.9.110 UI 점검 수정(홈 필터 빈 상태 문구, 정기 일자 라벨)", "validation/validate-ui-review-fixes-v229110.mjs"],
  ["V22.9.109 출시 전 결함 수정(카드 매칭 우선순위, 상단 검색 낱말 규칙, 메뉴 문구)", "validation/validate-prelaunch-fixes-v229109.mjs"],
  ["V22.9.102 UI 수정(필터 낱말·금액·이름, 보안 화면 순서, 가계부 기본 설정 띠·/my/setup, 초대코드, 단톡방 목록, 정기 지출자, 관제 1.7.0 /ready 30분)", "validation/validate-ui-fixes-v229102.mjs"],
  ["V22.9.100 방 기록 답 전 DB 호출 상한(장면별 답 전·전체·파동)", "validation/validate-skill-db-calls-v229100.mjs"],
  ["V22.9.101 B-0 답 뒤 식별 처리·기본/완료 캐시 경계·소유권", "validation/validate-skill-identity-defer-v229101.mjs"],
  ["V22.9.99 support wording and notice hide", "validation/validate-support-wording-v22999.mjs"],
  ["V22.9.98 public article links (V97:H-8)", "validation/validate-article-links-v22998.mjs"],
  ["V22.9.75 네이버 홈 소유 확인 메타", "validation/validate-naver-verification-v22975.mjs"],
  ["V22.9.73 요청 멈춤 대비(조회 짧은 시한·1회 재시도·쓰기 시한·결과 불확실·관제 재시도 기록)", "validation/validate-db-stall-guard-v22973.mjs"],
  ["V22.9.72 단톡방 피드백(짧은 버튼 이름·도움말 워딩·맨 아래 기록하기·참여 전·빈 결과·지연 답)", "validation/validate-chat-feedback-v22972.mjs"],
  ["V71 no operator real name in user-facing copy", "validation/validate-no-real-name-v22971.mjs"],
  ["V22.9.68 단톡방 새 가계부 연결 질문(만들기 직후 질문·답 전 기록 보류·맨 단톡방 연결 선택)", "validation/validate-room-rebind-v22968.mjs"],
  ["V22.9.68 출시 전 전체 점검 회귀(1:1 선택 불변·연결 전 방 문구·준비 단계 재시도·수정 말 비저장·한 글자 첫 기록·여러 줄·정산·오늘 기록·recurring_not_found·남의 가계부 ID 404)", "validation/validate-release-audit-v22968.mjs"],
  ["V67 guided flow loop guard and legacy button labels", "validation/validate-flow-loop-guard-v22967.mjs"],
  ["V65 button manual cards and group choice buttons", "validation/validate-manual-guides-v22965.mjs"],
  ["V64 group empty-mention entry copy and button order", "validation/validate-group-entry-copy-v22964.mjs"],
  ["V61 lifecycle RPC/CAS, old-writer fences, administrator imports and compatible undo", "validation/validate-lifecycle-v22961.mjs"],
  ["V59 storage text, reconciliation, ownership and asset RPC contracts", "validation/validate-storage-contract-v22959.mjs"],
  ["D3 observations, strict reads and refund guidance", "validation/validate-d3-refund-guidance-v22958.mjs"],
  ["Lucian C observed period, completeness and cumulative comparison", "validation/validate-lucian-c-comparison-v22957.mjs"],
  ["Import mapping, reanalysis and source revision fences", "validation/validate-import-mapping-v22956.mjs"],
  ["Import prerequisites: authority, source, multiplicity, parser and bounds", "validation/validate-import-prerequisites-v22955.mjs"],
  ["BOT minimal diagnostics and retention", "validation/validate-bot-diagnostics-v22954.mjs"],
  ["BOT observed period and actual HTML", "validation/validate-bot-observation-v22954.mjs"],
  ["BOT separate purchase, deferred lookup and duplicate guards", "validation/validate-bot-state-v22954.mjs"],
  ["BOT explicit refund settlement read-only preview", "validation/validate-bot-refund-preview-v22954.mjs"],
  ["BOT parsing, budget and onboarding regression", "validation/validate-bot-guidance-v22954.mjs"],
  ["V22.9.53 budget fingerprint safety", "validation/validate-budget-fingerprint-v22953.mjs"],
  ["Lucian D 예산 집계·입력·전체 교체 계약", "validation/validate-lucian-d-budget-v22952.mjs"],
  ["V22.9.51 초안·재시도·금액·저장 경계", "validation/validate-lucian-six-fixes-v22951.mjs"],
  ["Lucian A 실제 입력 처리 계약", "validation/validate-lucian-a-native-contract-v22950.mjs"],
  ["Lucian A 입력 결과와 금액 버튼", "validation/validate-lucian-a-v22949.mjs"],
  ["A 입력 선행 수정", "validation/validate-lucian-a-prereq-v22948.mjs"],
  ["Lucian B 빈 거래 목록·삭제 대기·취소(070·071·092)", "validation/validate-lucian-b-v22947.mjs"],
  ["Lucian E 온보딩·축하·금액 가리기(088·197·093·138)", "validation/validate-lucian-e-v22946.mjs"],
  ["V22.9.45 감사 긴급 수정(B-1·C-1·G-1·G-18·G-16)", "validation/validate-audit-hotfix-v22945.mjs"],
  ["V22.9.44 카카오 5초 제한 대응(방 기록 순차 왕복·응답 예산)", "validation/validate-kakao-latency-v22944.mjs"],
  ["V22.9.43 단톡방 자동 참여(승인 없음)·구성원 권한(기록만/기록·수정)", "validation/validate-room-autojoin-v22943.mjs"],
  ["V22.9.41 관리자 로그인 복귀·옛 관리자 화면 내비 스타일", "validation/validate-admin-return-v22941.mjs"],
  ["V22.9.40 화면 다듬기·감사 잔여(U9·U10·H11·D14)", "validation/validate-polish-v22940.mjs"],
  ["V22.9.40 광고 게이트 ADS_MODE(review 바이트 동일·live 허용 화면)", "validation/validate-ads-gate-v22940.mjs"],
  ["V22.9.40 www 정본 308(CANONICAL_REDIRECT 무관)", "validation/validate-www-canonical-v22940.mjs"],
  ["V22.9.40 체감 성능·최신 UI(내비게이터·셸 CSS·Early Hints·Speculation-Rules)", "validation/validate-ui-perf-v22940.mjs"],
  ["V22.9.76 정기 수입이 알림·홈·리포트·카카오 요약에서 지출로 보이지 않음", "validation/validate-income-reserve-v22976.mjs"],
  ["V22.9.76 웹 수입·지출 문구와 화면 사이 숫자", "validation/validate-web-income-fixes-v22976.mjs"],
  ["V22.9.76 2026-10-14 감사 재현 결함(웹)", "validation/validate-web-audit-v22976.mjs"],
  ["V22.9.76 카카오 수입·지출 판정과 답장", "validation/validate-kakao-income-fixes-v22976.mjs"],
  ["V22.9.76 2026-10-14 감사 재현 결함(카카오)", "validation/validate-kakao-audit-v22976.mjs"],
  ["V22.9.76 돈 계산·정기 자동 반영·가져오기", "validation/validate-money-fixes-v22976.mjs"],
  ["V22.9.76 데이터·백업·관리 화면(키워드 카드·분류 낱말·전체 기간 백업·같은 거래 복원·가계부 삭제·복귀 경로·정산 구성원)", "validation/validate-data-fixes-v22976.mjs"],
  ["V22.9.76 감사 발견 추적표(모든 항목·상태·검사 연결)", "validation/validate-findings-ledger-v22976.mjs"],
  ["V22.9.77 카카오 수정 흐름 구분 바꾸기·같은 이름 가계부 저장 답장·오늘 기록 최근순·메모 낱말 보존(결제수단·요일 말 포함)·메모 해석 정규식 재사용", "validation/validate-kakao-edit-v22977.mjs"],
  ["V22.9.77 단톡방 사람별 합계·앱 계정 연결", "validation/validate-identity-v22977.mjs"],
  ["V22.9.77 관제 경고 재발송·처리 중 결과·cron CPU", "validation/validate-monitor-v22977.mjs"],
  ["V22.9.77 지난달 리포트 다시 만들기·가져오기 해석 CPU", "validation/validate-cron-import-v22977.mjs"],
  ["V22.9.77 백업 엄격 조회(분류·키워드·구성원 별명)", "validation/validate-backup-strict-v22977.mjs"],
  ["V22.9.78 관제 토큰 확인 수집 기준(관제 1.2.1)", "validation/validate-monitor-v22978.mjs"],
  ["V22.9.78 주 없이 쓴 지난·저번 요일 날짜", "validation/validate-nlu-weekday-v22978.mjs"],
  ["V22.9.78 백업 CSV 열 이름 유지·화면 안내 일치", "validation/validate-backup-columns-v22978.mjs"],
  ["V22.9.78 운영 함수 정의 사본·코드 호출 인자 대조(G-13)", "validation/validate-rpc-definitions-v22978.mjs"],
  ["V22.9.78 홈 '앞으로 나갈 돈'(반영 대기 고정지출을 중복 없이 포함)", "validation/validate-home-upcoming-v22978.mjs"],
  ["V22.9.78 정기 반영 다음 쪽·이어 읽기·예약 실행 기록", "validation/validate-cron-v22978.mjs"],
  ["V22.9.79 카카오 명령 답장(오늘 뭐 썼어·복구 안내·단톡방 안내·지출자 이름·같은 이름 가계부)", "validation/validate-kakao-replies-v22979.mjs"],
  ["V22.9.79 환불 연결(플래그 꺼짐 기본)·카카오 정산 외 N명", "validation/validate-refund-links-v22979.mjs"],
  ["V22.9.79 예약 실행 말일 바퀴·주간 스냅숏·수정 경로 다시 만들기", "validation/validate-cron-v22979.mjs"],
  ["V22.9.79 정기 항목 목록 실패 표시·정기 수입 기본 분류", "validation/validate-recurring-web-v22979.mjs"],
  ["V22.9.79 월말 예상 하나(분석·예산 알림·알림센터·홈 같은 숫자)·하루 사용 가능 내림·외식 갈래·증감률", "validation/validate-spending-outlook-v22979.mjs"],
  ["V22.9.79 금액·분류·결제수단 해석(웹·카카오 같은 해석: A-07·A-10·A-16·N-11·N-13)", "validation/validate-nlu-v22979.mjs"],
  ["V22.9.79 웹 화면 결함(지난 달 쓰는 속도·주별 탭·수정 폼 제안 목록·구성원 403 링크·검색 결과 이동·가입 오류 폼)", "validation/validate-web-ui-v22979.mjs"],
  ["V22.9.79 백업 CSV 왕복·백업센터 전체 기간·가져오기 해석 비용", "validation/validate-backup-import-v22979.mjs"],
  ["V22.9.79 시각 결함(날짜 칩 KST·다크 챗봇 명령어 대비·관리자 백업 화면·긴 이름 넘침·역할 조회 실패 안내)", "validation/validate-visual-v22979.mjs"],
  ["V22.9.80 역할·권한 표시(구성원 내비 ‘관리자 전용’·안내 화면 403 링크·거절 안내 코드·역할 조회 실패)", "validation/validate-roles-v22980.mjs"],
  ["V22.9.80 입력 해석(웹·카카오 같은 해석: 등록 결제수단 낱말 끝·낱말 속 분류·띄어 쓴 금액·저장 때 분류·KST 시각·얼마나 썼어)", "validation/validate-nlu-v22980.mjs"],
  ["V22.9.80 데이터 묶음(백업 합계 행·키 줄/머리글 없는 표 분류 근거·번호/주소 머리글·미리 보기 후처리·표식 되살리기 묶음·카카오 날짜 목록 한도·홈 쓰는 속도 1~6일)", "validation/validate-data-import-v22980.mjs"],
  ["V22.9.80 다크 모드·화면 결함(예산 센터 카드·서식 카드·오류 요약 대비·사이드바 달력 KST 오늘·옛 관리자 화면·예산 표 줄바꿈·예시 줄바꿈·주 기준 표시)", "validation/validate-dark-screens-v22980.mjs"],
  ["V22.9.80 환불 연결 후속(막힌 수정 안내·일괄 수정 건너뛰기·백업·카카오 복구·화면별 환불 차감)", "validation/validate-refund-links-v22980.mjs"],
  ["V22.9.81 역할·안내 문구·정리(카카오 역할 조회 실패·옛 관리자 일괄 처리 안내·시작가이드 선택 가계부·결제수단 오류 코드·고정항목 코드·/my 안내 전달·죽은 함수)", "validation/validate-roles-v22981.mjs"],
  ["V22.9.81 환불 연결 후속(30건을 넘은 정산 이력의 완료 달 잠금·연결/차감 읽기를 끝까지 또는 확인 불가)", "validation/validate-refund-links-v22981.mjs"],
  ["V22.9.81 관제 앱 표본 왕복 확인(관제 1.3.0: 5분 DB 수집 요청에 확인 표본·옛 관제/옛 앱 배포 순서·실패 판정·화면)", "validation/validate-monitor-v22981.mjs"],
  ["V22.9.81 화면 대비·넘침(다크 알림 배지·작은 달력 오늘 칸·목표 납입 단추·거래 요약 수입·일별 그래프 빈 날·오픈빌더 여러 줄 예시·옛 관리자 화면 넘침)", "validation/validate-screens-v22981.mjs"],
  ["V22.9.81 데이터 묶음(본문을 잃은 저장의 결과 불확실·카카오 닉네임 통합 표식·날짜 목록 밖 번호·정기 기록하기 묶음·가져오기 메모·카드 자리 머리글)", "validation/validate-data-v22981.mjs"],
  ["V22.9.81 입력 해석(여러 건 머리 날짜·띄어 쓴 금액 잇기·없는 날짜 요약·지지난달/지지난주·자동이체 저장 이름·분류 이름 낱말 경계·구분 바꿀 때 분류)", "validation/validate-nlu-v22981.mjs"],
  ["V22.9.83 화면 정리 1차(메뉴 묶음·이름을 화면 제목과 맞춤·하단 탭 서버/브라우저 같음·전체 메뉴 묶음·소비 분석 두 보기 탭·탭 제목·정기 수입·지출 제목 버그·로그아웃 보조 단추)", "validation/validate-ui-clarity-v22983.mjs"],
  ["V22.9.83 테스트 서버(예시 데이터·바깥 요청 차단·검색 제외·역할 전환·운영 스크립트 이름 거절·업로드 계획)", "validation/validate-staging-preview-v22983.mjs"],
  ["V22.9.84 디자인 보강 1단계(칩 고른 상태·제출 단추만 주 단추·세그먼트 토큰·거래 행 읽기 이름·입력 카드 테두리·금액 색·줄바꿈·누름 반응·홈 HTML 상한)", "validation/validate-design-uplift-v22984.mjs"],
  ["V22.9.85 디자인 보강 2단계(카테고리 판정 서버·브라우저 하나·§3-2 팔레트·Lucide 아이콘 파이프라인·웹 화면 이모지 → 아이콘·화면 감사 도구)와 V22.9.83·84 검토 후속(R-1~R-7)", "validation/validate-design-uplift-v22985.mjs"],
  ["V22.9.86 디자인 보강 3단계(모바일 홈 머리말·가계부 고르기 시트·카테고리 동그라미·한 줄 입력 바와 시트·저장 알림과 새 행 강조·하단 탭 바·빈 상태, T-16 은 보고)와 아이콘 생성 고침·V85 검토 후속(R-8·R-12·R-13·R-15·R-16)", "validation/validate-design-uplift-v22986.mjs"],
  ["V22.9.87 디자인 보강 4단계 T-19(데스크톱 독 → 사이드바 검색 줄·머리말 아이콘 단추 묶음·빠른 입력 단추 하나)·V85:R-9(사이드바 현재 메뉴 테두리)와 V22.9.86 남은 결정(V-8 예산 카드 머리·V-9 가장 가까운 정기 항목·T-16 서명한 실행 취소 표와 /my/undo)", "validation/validate-design-uplift-v22987.mjs"],
  ["V22.9.82 이용 현황(앱: 관제용 /internal/ops-usage·읽기 전용 집계 함수 부름·인증·오류 구분·계약 밖 값 걸러내기·SQL 모양)", "validation/validate-usage-metrics-v22982.mjs"],
  ["V22.9.82 관제 이용 현황(관제 1.4.0: 55분마다 수집·달 행 24개월·걸러내기·경고/전체 상태 영향 없음·화면 상태·실제 앱과 왕복)", "validation/validate-monitor-v22982.mjs"],
  ["V22.9.87 공개·로그인 묶음(T-20 로그인 먼저 시작 화면·T-21 공개 첫 화면 브랜드와 앱 미리보기·T-22 공유 이미지)", "validation/validate-public-brand-v22987.mjs"],
  ["V22.9.88 Codex 지적 6건(Y-1 카카오 저장 전 실패 표식 정리·10분 기한·Y-2 실행 취소 조건부 삭제·Y-3 비밀번호 변경 결과 불확실/다시 로그인 안내·Y-4 중복 안내 문장·입력 순서·Y-5 관리자 API 메모·결제수단 지우기·빈 수정·Y-6 예약 상태 조건부 쓰기)", "validation/validate-codex-findings-v22988.mjs"],
  ["V22.9.88 Y-7 카카오 심사 의견(답 글에 주소 없음·우리 주소는 링크 버튼·단톡방 ‘웹가계부’ 는 웹 가계부(/my)를 바로 여는 버튼·버튼 주소가 열리는지)", "validation/validate-kakao-link-buttons-v22988.mjs"],
  ["V22.9.89 숫자 신뢰(V2 6단계: 용어 사전·홈 예산 카드 아랫줄·월말 문장 범위·하루 금액 문장·정기 카드·연말정산 공제율·미등록 카드·기록 수·월요일 주 + Codex Astra 7건: 연간 월 평균·미리 적은 지출 표시와 월말 예상 바닥·정기 항목 못 읽은 예상·기록 없는 날 무지출·지난 리포트 정기 항목·정리할 기록·소비 신호)", "validation/validate-metric-consistency-v22989.mjs"],
  ["V22.9.90 사용자 피드백(웹 삭제 즉시·삭제 알림 되돌리기 5초(/my/restore 감사 기록으로 같은 번호 되살리기)·한 줄 입력 한글 조합 중 읽기·관제 카카오 기능 이름 TRANSACTION·EDIT·가계부 만들기/참여)", "validation/validate-user-feedback-v22990.mjs"],
  ["V22.9.91 계정 잇기(카카오톡 인앱 자동 로그인 prompt=none·되풀이 막기·로그아웃 뒤 멈춤·잇기 제안·빈 쪽 자동 잇기·확인 뒤 잇기·같은 종류 로그인 막기·옛 세션 풀기·관리자 통합 같은 순서·연결 진단)", "validation/validate-identity-link-v22991.mjs"],
  ["V22.9.92 카카오 애드핏 광고 게이트(ADS_MODE=adfit·되돌리면 옛 판은 review·광고 단위 ID·크기 검증·공개 정본 문서에만·로그인 뒤 화면 빼기·공식 설치 코드·빈 자리 숨김·정책 화면 카카오 문구·/ready ads_mode·adfit_unit·AdSense·심사 모드 바이트 동일)", "validation/validate-adfit-gate-v22992.mjs"],
  ["V22.9.92 공개 기능 둘러보기(/demo 여섯 단계·읽기 전용·카카오톡 답 예시=실제 저장 답·리포트 표=리포트 줄 함수·주요 화면 주소 표 열림·문장 사실)", "validation/validate-demo-tour-v22992.mjs"],
  ["V22.9.93 출시 전 수정(날짜 말투·점 자릿수·이름 속 날짜 말·분류 낱말·카카오 고치기 말·웹 한 줄 입력·Aside 검수 결함·안내 이스케이프·정산 이력 null·삭제 본인 확인 역할 읽기, 서버와 브라우저 자산 동일)", "validation/validate-launch-fixes-v22993.mjs"],
  ["V22.9.94 점검 후속 — 시험 대역 or/and 논리식 실제 평가(PGRST100)·가계부 0개 화면의 카카오 기록 이어 열기 안내", "validation/validate-v22994-review-fixes.mjs"],
  ["V22.9.94 카카오(C-1 고치기 세션의 부정 답이 새 기록이 됨·C-2 여러 줄 ‘N일’ 날짜(Q-104)·C-3 카드 끝자리 금액·R-7 ‘탈퇴’ 문구)", "validation/validate-v22994-kakao.mjs"],
  ["V22.9.94 가져오기(C-7 머리글 없는 CSV 외화·C-8 환불 행 부호 추정)", "validation/validate-v22994-import.mjs"],
  ["V22.9.94 거래·권한(C-4 복구 표를 삭제 사건에 묶기·C-5 계정 통합 뒤 세션 복구·C-9 동시 수정 충돌·C-11 일괄 삭제 결과 불명 안내·R-3 소유자 역할은 소유자만)", "validation/validate-v22994-admin.mjs"],
  ["V22.9.94 예약 실행(C-10 리포트 재생성 요청 중복 버림·R-1 리포트 처리량 예산 기반·말일 스냅숏 재생성)", "validation/validate-v22994-cron.mjs"],
  ["V22.9.94 준비 상태·경보(R-2 /ready 분류·삭제 RPC·60초 캐시·R-4 cron 마지막 실행 지표)", "validation/validate-v22994-ops.mjs"],
  ["V22.9.95 데이터·운영(R-12 감사 기록 보존 정리·예약 실행 표 판·남은 범위 열·R-11 CI 푸시·취소 설정)", "validation/validate-v22995-data.mjs"],
  ["V22.9.95 후원(/support 페이지·후원자 플래그·배지·포인트 색·관리자 후원자 설정)", "validation/validate-v22995-support.mjs"],
  ["V22.9.95 법무(R-9 약관·개인정보처리방침 동의와 만 14세 확인·가입/카카오 동의 기록·방침 6~13절·이용약관 2절·꼬리말 대표·문의 이메일)", "validation/validate-v22995-legal.mjs"],
  ["V22.9.95 안내·해석(R-14 안내 보강·공지 띠·문의 메뉴·R-16 분류 예외·폭 0/전각 글자·R-20 외화 되묻기·R-19 가져오기 칸 상한)", "validation/validate-v22995-guide.mjs"],
  ["V22.9.97 후원(진입점 3곳·/support/go 경유 주소·일별 집계 support_stats·/internal/ops-usage support 칸)", "validation/validate-v22997-support.mjs"],
  ["V22.9.97 생활비 글(연말정산·절세 8편·허브 40편·사이트맵 60·광고 화면 목록 53쪽·40자 창 중복 0·확인한 공식 출처만)", "validation/validate-v22997-articles.mjs"],
  ["V22.9.97 모임 정산 둘러보기(/demo 일곱째 단계 단톡방 모임 정산·실제 정산 답 대조·/group-accountbook 모임 총무로 쓰기·/faq 모임 정산 문항과 FAQPage)", "validation/validate-v22997-demo.mjs"],
  ["V22.9.74 생활비 가이드 글 20편·글 목록 허브·작성자와 검토 방식", "validation/validate-public-articles-v22974.mjs"],
  ["V22.9.40 생활비 가이드 글 12편(길이·고유성·링크·검색 메타)", "validation/validate-public-articles-v22940.mjs"],
  ["공개 가이드·가상 체험·검색 경계", "validation/validate-public-guides-v22939.mjs"],
  ["생활비 리포트", "validation/validate-living-report-v22938.mjs"],
  ["생활비 리포트 저장·기간 안전성", "validation/validate-living-report-safety-v22938.mjs"],
  ["선택 표 모드·화면 자산", "validation/validate-controls-fixture-v22938.mjs"],
  // 모든 검사가 src/index.js 를 읽으므로 그 파일이 모듈과 같은지부터 본다.
  ["빌드 동일성 — src/modules → src/index.js", "validation/validate-build-identity-v22932.mjs"],
  ["모듈 단독 문법·import/export 표시", "validation/validate-module-syntax-v22932.mjs"],
  ["클라이언트 직렬화 자체 완결", "validation/validate-client-serialization-v22932.mjs"],
  ["초기화 순서 — 모듈 연결 순서", "validation/validate-init-order-v22932.mjs"],
  ["배포 스크립트 — 업로드·대조·승격 (가짜 API)", "validation/validate-deploy-worker-v22932.mjs"],
  ["V22.9.33 QA 결함 수정(B01~B09)과 웹 수정 폼(T1)", "validation/validate-qa-fixes-v22933.mjs"],
  ["V22.9.34 설정·계정 안전(감사 S2~S11, U1)", "validation/validate-settings-safety-v22934.mjs"],
  ["V22.9.34 금액·날짜 해석(감사 D1·D2·N6·N11·D15)", "validation/validate-input-parsing-v22934.mjs"],
  ["V22.9.34 원형 오염 방지(감사 SIM-10, 2차 점검 C01)", "validation/validate-proto-safety-v22934.mjs"],
  ["V22.9.34 카카오 수정·삭제·복구 안전(감사 1절)", "validation/validate-kakao-edit-safety-v22934.mjs"],
  ["V22.9.34 저장 무결성(2차 점검 B12~B15, 감사 SIM-1)", "validation/validate-write-integrity-v22934.mjs"],
  ["V22.9.34 2차 점검 화면(B10·B11·U01·U02, 감사 T3)", "validation/validate-qa2-screens-v22934.mjs"],
  ["V22.9.35 가입 해시(Workers PBKDF2 상한 100,000)", "validation/validate-signup-kdf-v22935.mjs"],
  ["V22.9.36 카카오 분류 표 대체(운영에 없는 선택 표)", "validation/validate-kakao-category-fallback-v22936.mjs"],
  ["V22.9.37 감사 묶음 A — 정기·예산·집계(SIM-3 등)", "validation/validate-audit-batch-a-v22937.mjs"],
  ["V22.9.37 감사 묶음 B — 카카오·가계부 수명주기(NEW-4 등)", "validation/validate-audit-batch-b-v22937.mjs"],
  ["V22.9.37 감사 묶음 C — 화면·클라이언트·자산(H1·U3 등)", "validation/validate-audit-batch-c-v22937.mjs"],
  ["V22.9.37 감사 묶음 D — 가져오기·백업 적용·입력 검증", "validation/validate-audit-batch-d-v22937.mjs"],
  ["V22.9.37 관제 알림 발송·표본 범위·저장 실패 분류", "validation/validate-monitor-alerts-v22937.mjs"],
  ["카카오 그룹", "validation/validate-kakao-group.mjs"],
  ["카카오 수정·삭제·복구 V4", "validation/validate-kakao-edit-flow.mjs"],
  ["가계부 보안", "validation/validate-household-security.mjs"],
  ["참여자 역할 스키마", "validation/validate-member-role-schema-v22846.mjs"],
  ["UX 원칙", "validation/validate-ux-principles.mjs"],
  ["인증 화면·홈 버튼 대비", "validation/validate-performance-v22811.mjs"],
  ["AdSense 심사·V2·UI V5 공통 셸", "validation/validate-adsense-v2-v22817.mjs"],
  ["UI V5 권한·범위·저장 안정화", "validation/validate-v5-stabilization.mjs"],
  ["핵심 쓰기·권한 스모크", "validation/validate-core-write-smoke.mjs"],
  ["UI/UX 1단계", "validation/validate-uiux-stage1-v22847.mjs"],
  ["UI/UX 2단계", "validation/validate-uiux-stage2-v22848.mjs"],
  ["UI/UX 3단계", "validation/validate-uiux-stage3-v22849.mjs"],
  ["UI/UX 4단계", "validation/validate-uiux-stage4-v22850.mjs"],
  ["리포트 대시보드 UX", "validation/validate-report-dashboard-v22856.mjs"],
  ["홈 우측 기록·챌린지 보정", "validation/validate-home-rail-challenge-v22857.mjs"],
  ["챌린지·최근 기록 UI/UX", "validation/validate-challenge-activity-ux-v22858.mjs"],
  ["계정·런타임 신뢰성", "validation/validate-account-runtime-reliability-v22859.mjs"],
  ["기능·UI 신뢰성", "validation/validate-functional-ui-reliability-v22860.mjs"],
  ["모바일 화면 보정", "validation/validate-mobile-surface-repair-v22861.mjs"],
  ["모바일 전체 탭 점검", "validation/validate-mobile-surface-audit-v22862.mjs"],
  ["앱 아이콘 자원", "validation/validate-app-icon-assets-v22863.mjs"],
  ["웹 매니페스트", "validation/validate-web-manifest-v22864.mjs"],
  ["테마 글자 대비", "validation/validate-theme-text-contrast-v22865.mjs"],
  ["거래 삭제 동작", "validation/validate-transaction-delete-v22866.mjs"],
  ["역할별 화면·빈 상태", "validation/validate-role-surface-v22867.mjs"],
  ["조작 영역·접근성", "validation/validate-tap-target-a11y-v22868.mjs"],
  ["카카오 메모·중복 방지", "validation/validate-kakao-memo-repeat-v22869.mjs"],
  ["금액 파싱", "validation/validate-amount-parse-v22870.mjs"],
  ["수정·삭제·복구 왕복", "validation/validate-edit-restore-v22871.mjs"],
  ["본문 바로가기", "validation/validate-skip-to-content-v22872.mjs"],
  ["스킬 인증·삭제 SQL", "validation/validate-skill-auth-purge-v22873.mjs"],
  ["예산 재검토·다크 대비", "validation/validate-budget-dark-contrast-v22874.mjs"],
  ["통계·종합 리포트 역할 분리", "validation/validate-analysis-role-split-v22875.mjs"],
  ["카카오 의도·스킬 인증", "validation/validate-kakao-intent-skill-auth-v22876.mjs"],
  ["끊김·중단 복구", "validation/validate-interrupted-save-v22877.mjs"],
  ["작성 내용 보존·그룹 동시 입력", "validation/validate-draft-persistence-v22878.mjs"],
  ["월 고정·브랜드 아이콘", "validation/validate-month-reset-brand-icon-v22879.mjs"],
  ["테마 2택·사이드 위계", "validation/validate-theme-duo-nav-tier-v22879.mjs"],
  ["거래내역 탭", "validation/validate-transactions-tab-v22879.mjs"],
  ["정기 IA·예산 동선", "validation/validate-recurring-ia-budget-path-v22879.mjs"],
  ["정기 수입·지출 수정", "validation/validate-reserve-plan-edit-v22879.mjs"],
  ["홈 트렌드·수입 사용률", "validation/validate-home-trend-usage-v22879.mjs"],
  ["정기 통합·예산 폴백 제거", "validation/validate-recurring-merge-budget-cleanup-v22880.mjs"],
  ["예산 기준·수입 문구·설정 통합", "validation/validate-budget-basis-income-ia-v22881.mjs"],
  ["컬러톤 토큰·알림 창", "validation/validate-tone-tokens-alert-window-v22882.mjs"],
  ["히어로 컬러톤 연결", "validation/validate-tone-aware-heroes-v22883.mjs"],
  ["디자인 토큰 도입", "validation/validate-design-tokens-v22885.mjs"],
  ["수정 폼 지연 로드", "validation/validate-deferred-edit-forms-v22886.mjs"],
  ["모바일 하단 독·탭 통합", "validation/validate-mobile-dock-tabs-v22887.mjs"],
  ["홈 블록 합치기·하루 환산", "validation/validate-home-blocks-daily-v22888.mjs"],
  ["빠른 입력 2단·토스트", "validation/validate-quick-sheet-two-tier-v22889.mjs"],
  ["데스크톱 달력 격자·예산 위젯", "validation/validate-desktop-nav-grid-v22890.mjs"],
  ["홈 리포트 4장", "validation/validate-home-reports-v22891.mjs"],
  ["화면별 정리 7.2–7.6", "validation/validate-screen-cleanup-v22892.mjs"],
  ["영향 피드백·숫자 전환", "validation/validate-number-transitions-v22893.mjs"],
  ["홈 구성", "validation/validate-home-layout-v22894.mjs"],
  ["데스크톱 커서", "validation/validate-desktop-cursor-v22895.mjs"],
  ["홈 탭 정지점", "validation/validate-home-tab-stops-v22896.mjs"],
  ["만들었다 지우는 마크업", "validation/validate-emit-then-strip-v22900.mjs"],
  ["화면이 데이터와 같은 말을 하는가", "validation/validate-screen-truth-v2290.mjs"],
  ["공유 스타일시트", "validation/validate-shared-stylesheet-v2291.mjs"],
  ["내비게이션 정보구조", "validation/validate-nav-information-architecture-v2295.mjs"],
  ["분류 규칙 정본", "validation/validate-category-rules-single-source-v2296.mjs"],
  ["화면 미리 준비", "validation/validate-speculation-rules-v2297.mjs"],
  ["공유 기록·바로가기", "validation/validate-share-target-shortcuts-v2298.mjs"],
  ["불변 자산 주소", "validation/validate-immutable-asset-addresses-v2299.mjs"],
  ["전체 메뉴 구성", "validation/validate-menu-leads-with-menu-v22910.mjs"],
  ["데스크톱 레일 자리", "validation/validate-desktop-rail-space-v22911.mjs"],
  ["움직임 눈금", "validation/validate-motion-scale-v22912.mjs"],
  ["면·링크 일관성", "validation/validate-surface-consistency-v22913.mjs"],
  ["컴포넌트 CSS 전달", "validation/validate-component-css-travels-v22914.mjs"],
  ["판 번호 정본", "validation/validate-version-single-source-v22915.mjs"],
  ["DB 왕복·직렬 깊이", "validation/validate-serial-depth-v22916.mjs"],
  ["마지막 가계부·카카오 문구·고정 시계", "validation/validate-last-household-memory-v22917.mjs"],
  ["화면 실측 결함·대비", "validation/validate-screen-audit-fixes-v22918.mjs"],
  ["카드사 가져오기 안내·로그인 대기·영수증 제거", "validation/validate-card-import-login-progress-v22919.mjs"],
  ["서비스명·도메인 변경", "validation/validate-brand-rename-v22920.mjs"],
  ["스킬 상태 장애·대량 입력", "validation/validate-skill-stability-v22921.mjs"],
  ["종합 관제·수집 장애·인증", "validation/validate-monitoring-v22922.mjs"],
  ["반응형 관제·금액 가림", "validation/validate-responsive-operations-v22923.mjs"],
  ["가계부 설정 범위·취소·관제 SSO·부분 지표", "validation/validate-safety-fix-v22924.mjs"],
  ["홈·거래 상세·가져오기 개선", "validation/validate-uiux-refinement-v22925.mjs"],
  ["라우터 await·안전 실패", "validation/validate-launch-hardening-v22926.mjs"],
  ["출시 점검 수정 — 카카오·인증·시간·가져오기·예산·헤더", "validation/validate-launch-fixes-v22926.mjs"],
  ["출시 코드리뷰 후속 — 설정 잠금·범위·날짜·오류 안전", "validation/validate-launch-review-followups-v22926.mjs"],
  ["로그인 전 기능 미리보기·카카오 웹 진입", "validation/validate-prelogin-preview-v22927.mjs"],
  ["개인 첫 기록·1회용 웹 연결", "validation/validate-chat-first-v22928.mjs"],
  ["남은 운영·말일·불명확한 쓰기 안전성", "validation/validate-remaining-ops-v22929.mjs"],
  ["형제 사이트 공개 푸터", "validation/validate-sister-link-v22926.mjs"],
  ["감사 보안·금액·날짜·실제 예산 소비자", "validation/validate-audit-corrections-v22930.mjs"],
  ["신규 사용자·백그라운드 호출 예산", "validation/validate-startup-budget-v22930.mjs"],
  ["가져오기·대량 cron·월 경계 cursor", "validation/validate-import-cron-v22930.mjs"],
  ["공동방 첫 기록·권한·수명주기","validation/validate-group-first-v22931.mjs"],
];

const CHILD_NODE_FLAGS = process.execArgv.filter((arg) => arg === "--preserve-symlinks" || arg === "--preserve-symlinks-main");

function sha256(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function parseChecksumLine(line, lineNumber) {
  const match = line.match(/^([a-f0-9]{64})\s+\*?\.\/(.+)$/i);
  if (!match) {
    throw new Error(`체크섬 목록 ${lineNumber}행 형식이 올바르지 않습니다.`);
  }
  return { expected: match[1].toLowerCase(), relativePath: match[2] };
}

function verifyChecksums() {
  const lines = readFileSync(checksumManifest, "utf8")
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "");
  const rootPrefix = `${repositoryRoot}${sep}`;

  for (const [index, line] of lines.entries()) {
    const { expected, relativePath } = parseChecksumLine(line, index + 1);
    const absolutePath = resolve(repositoryRoot, relativePath);
    if (!absolutePath.startsWith(rootPrefix)) {
      throw new Error(`저장소 밖의 체크섬 경로를 거부했습니다: ${relativePath}`);
    }
    const actual = sha256(absolutePath);
    if (actual !== expected) {
      throw new Error(
        `체크섬 불일치: ${relativePath}\n  expected ${expected}\n  actual   ${actual}`,
      );
    }
  }

  return lines.length;
}

function run(command, args, label) {
  console.log(`\n[실행] ${label}`);
  const childArgs = command === process.execPath ? [...CHILD_NODE_FLAGS, ...args] : args;
  const result = spawnSync(command, childArgs, {
    cwd: repositoryRoot,
    stdio: "inherit",
    windowsHide: true,
  });

  if (result.error) {
    throw new Error(`${label} 실행 실패: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} 실패 (종료 코드 ${result.status ?? "없음"})`);
  }
}

// V22.8.85: 요약줄의 검사 개수는 여기 박아 둔 문자열이었다. 실제 실행 결과와 이어져
// 있지 않으니 검사가 사라져도 숫자는 그대로였고, "줄어들면 실패로 본다"는 규칙이
// 강제되지 않았다. 이제 각 스크립트의 "(N checks)" 를 세어 합계를 만들고, 아래
// 하한선 밑으로 내려가면 실패시킨다. 검사를 의도적으로 늘린 PR 은 이 상수를 올린다.
// V22.9.19: 영수증 사진 등록을 없애며 그 전용 검사 3개(약 250개 확인)가 빠졌고, 새 검사 110개가 들어왔다.
// V22.9.20: 서비스명·도메인 변경 검사 48개가 들어왔다.
// V22.9.26: 출시 점검 — 라우터 await·안전 실패 47개, 카카오·인증·시간·가져오기·예산·헤더 83개,
// 코드리뷰 후속 설정 잠금·범위·날짜·오류 안전 125개와 cold/warm 직렬 깊이 보호 6개가 들어왔다.
// V22.9.27: 로그인 전 기능 미리보기·인증 오류 초점·CTA 대비·웹 별칭 단일 URL·헤더·성능 검사 73개가 들어왔다.
// V22.9.32 모듈 분리 0·1단계: src/modules 재조립과 src/index.js 의 바이트 동일성·빌드 규칙 검사 19개가 들어왔다.
// V22.9.32 모듈 분리 6단계: 배포 스크립트의 업로드·대조·승격·되돌림을 가짜 API 로 확인하는 검사 178개가 들어왔다.
// V22.9.32 모듈 분리 2·3단계: 모듈 단독 문법·표시 117개, 클라이언트 직렬화 38개, 초기화 순서 13개가 들어왔다.
// V22.9.32 첫 실제 업로드 뒤: inherit latest·최신 버전 출처·호환 플래그 비교 검사 19개로 배포 스크립트 검사가 197개가 됐다.
// V22.9.32 배포 뒤: 승격 후 /health 5번 연속 일치를 기다린 뒤 공개 검사를 하는 검사 10개로 207개가 됐다.
// V22.9.33 QA 결함 수정: 보고서 결함 B01~B09 와 웹 수정 폼(T1) 검사 52개, 새 v22933 자산 고정 6개가 들어왔다.
// V22.9.34 감사 결함 수정: 설정·계정 안전 49, 금액·날짜 해석 95, 원형 오염 방지 18, 카카오 수정·삭제·복구 66,
// 저장 무결성 28, 2차 점검 화면 28 개 검사와 새 v22934 자산 고정이 들어왔다.
// V22.9.35 가입 해시 수정: Workers PBKDF2 상한(100,000) 아래의 가입·로그인·관리자 비밀번호 변경 검사 25개가 들어왔다.
// V22.9.36 카카오 분류 표 대체: 운영에 없는 선택 표(accountbook_categories) 조건에서 카카오 새 기록이 저장되는지 보는 검사 26개가 들어왔다.
// V22.9.37 감사 결함 묶음: 묶음 A 97, B 102, C 146, D 211, 관제 알림 39 와 기존 검사의 증가분(자산 고정·모듈 표시 등)으로 9,421개가 됐다.
// PR #68 후속: 정기 반영 부분 실패 14, 대출 부채 합계 9, cron 실패 구분 9개를 더해 9,453개가 됐다.
// V22.9.38: 생활비 리포트57, 안전성47, 화면·픽스처31과 모듈·직렬화 증가분을 포함해 9,591개가 됐다.
// V22.9.39: 공개 콘텐츠 검사와 기존 별칭·모듈·직렬화 증가분을 더합니다.
// V22.9.40: 화면 다듬기·감사 잔여 76, 광고 게이트(ADS_MODE) 1,269 와 기존 검사 증가분(불변 자산 +3, 움직임 눈금 +1, AdSense 게이트 블록 +1)을 더해 12,196개가 됐다(일반·분류 표 부재 모드 같음).
// V22.9.40 통합 1.5단계: www 정본 308 검사 110 과 관제 알림 설정 단언 1(ALERT_TO Secret·send_email 바인딩 분리)을 더해 12,307개가 됐다.
// V22.9.40 통합 1.75단계: 패키지 C 체감 성능·최신 UI 117, 화면 미리 준비(홈 Speculation-Rules 머리) +13, 클라이언트 직렬화 +1 을 더해 12,438개가 됐다.
// V22.9.40 통합 2단계: 패키지 D 생활비 가이드 글 1,526, 공개 가이드 +60, 광고 게이트 +493(새 글 12편을 허용 화면으로 렌더)을 더해 14,517개가 됐다.
// V22.9.42: 그룹 빈 멘션 응답(도움말·챗봇 멘션하기 버튼) 검사 16개를 더해 14,533개가 됐다.
// V22.9.43: 미배포 V22.9.41(관리자 로그인 복귀 55개)을 합치고, 단톡방 자동 참여·구성원 권한 검사 139개와
// 공동방 첫 기록 검사의 승인 대기 승격 +1, 실제 카카오 요청 모양(chat.properties.botGroupKey) 검사 17개를 더해 14,745개가 됐다.
// V22.9.44: 카카오 5초 제한 대응 검사 36개를 더해 14,781개가 됐다.
// V22.9.45: B-1, C-1, G-1, G-18 and G-16 add 224 deterministic regression checks.
// V22.9.46 Lucian E: 192 feature checks, including 46 PR80 review regressions.
// B: 161 interaction/domain checks, new asset pins, modules and serialized clients.
// V22.9.51: 163 storage/input checks, 2 serialization checks and 12 asset-pin checks.
// V22.9.53: exact fingerprint 370, legacy rejection 8, immutable pin 3.
// V22.9.54: 531 additional BOT and 3 independent error-injection assertions; prior checks and budgets retained.
// V22.9.57: add 621 C checks and 3 partial-receipt role checks; retain the prior minimum.
// V22.9.58: retain every previous check and add 575 D3/refund assertions.
// V22.9.59: retain previous minimum and add 486 independently counted contract assertions.
// V22.9.60: add 17 independent R2 history and catalog assertions.
// V22.9.64: add 58 group entry copy / button order assertions.
// V22.9.65: add 391 button manual assertions and 2 group choice-button assertions.
// V22.9.66: add 35 OpenBuilder block-utterance routing assertions.
// V22.9.67: add loop-guard, button-label, emoji and length assertions.
// V22.9.68: room-rebind question 241 and release-audit regression 167 checks on top of V22.9.67 (20,874).
// V22.9.69: button hub merged on V22.9.68-ROOM-REBIND.
// V22.9.71: add 125 real-name absence assertions.
// 2026-10-19 정비(main 병합): 배포 스크립트의 이전 판 폴더 기록 조회 검사 +6.
// V22.9.72: add 346 chat-feedback assertions (short button names, 도움말 wording, bottom 기록하기, empty states, deferred replies); 13 validators re-pointed.
// V22.9.73: add 67 Supabase stall-guard assertions (read attempt deadline + one retry, write deadline → uncertain, monitor db_retries).
// V22.9.77: 감사 후속 검사 4개(카카오 수정 89·신원 66·관제 61·예약·가져오기 55)와 추적표 V77 출처. 두 모드 실측: 일반 26,850 · 분류 표 부재 26,847.
// V22.9.77 2026-10-24: main(V76 기록 PR #93) 병합 뒤 관제 토큰 확인 N-14(+8)·다시 만들기 대기 N-17(+14)·백업 엄격 조회 N-15(15)·추적표 V77 N-14~N-18. 두 모드 실측: 일반 26,933 · 분류 표 부재 26,930.
// V22.9.78: 새 동작 검사 6개(정기 반영 124·홈 앞으로 나갈 돈 52·요일 20·관제 19·백업 안내 16·함수 사본 15)와 추적표 V78 출처. 두 모드 실측: 일반 27,250 · 분류 표 부재 27,247.
// V22.9.79: 새 동작 검사 9개(카카오 답장 234·환불 연결 251·예약 실행 135·정기 목록 90·월말 예상 98·입력 해석 1,645·웹 화면 153·백업 163·시각 120)와 추적표 V79 출처. 두 모드 실측: 일반 30,629 · 분류 표 부재 30,626(2026-10-26 통합 검토 수정 뒤).
// V22.9.80: 새 동작 검사 5개(역할 표시 269·입력 해석 291·데이터 229·다크 화면 500·환불 연결 후속 268)와 추적표 V80 출처. 두 모드 실측: 일반 32,436 · 분류 표 부재 32,433(V22.9.80 통합).
// V22.9.81: 새 동작 검사 6개(역할 173·입력 해석 1,004·데이터 397·화면 209·환불 연결 83·관제 130)와 추적표 V81 출처. 두 모드 실측: 일반 34,835 · 분류 표 부재 34,832(V22.9.81 통합).
// V22.9.82: 새 동작 검사 2개(앱 이용 현황 85·관제 이용 현황 182, 옛 관제 검사 4개는 판 고정값만). 두 모드 실측: 일반 35,102 · 분류 표 부재 35,099(V22.9.82 통합).
// V22.9.83: 새 검사 2개(화면 정리 54·테스트 서버 109)와 옛 이름·구조를 고정하던 화면 검사 갱신. 두 모드 실측: 일반 35,237 · 분류 표 부재 35,234(V22.9.83 화면 정리).
// V22.9.84: 새 검사 1개(디자인 보강 1단계 65)·불변 자산 고정 5개(+15)와 옛 검사 6개 갱신(홈 스타일시트 해시·환불 꺼짐 화면 해시·ETag 판·정규식 셸 주소·고른 칩 색). 두 모드 실측: 일반 35,318 · 분류 표 부재 35,315(V22.9.84 디자인 보강 1단계).
// V22.9.85 옛 자산 정리: 보관 주소 64 → 16(불변 고정 해시 45개 −135 · 정리한 주소 404 확인 +96 · 옛 보관본 검사 −16). 두 모드 실측: 일반 35,263 · 분류 표 부재 35,260(V22.9.85 옛 자산 정리).
// V22.9.85: 새 검사 1개(디자인 보강 2단계 328)·불변 자산 고정 4개(+12)·추적표 V85 17건과 옛 검사 갱신(메뉴 아이콘 표·＋ 아이콘·셸 바이트·!important 상한·환불 꺼짐 화면 해시·정규식 셸 주소·ETag 판·홈 스타일시트 해시). 두 모드 실측: 일반 35,764 · 분류 표 부재 35,761(V22.9.85 2단계).
// V22.9.86: 새 검사 1개(디자인 보강 3단계 281, T-12 포함)·불변 자산 고정 5개(+15)·추적표 V86 9건과 옛 검사 갱신(자산 주소 v22986·판 이름·빠른 입력 미리보기 문구·홈 마크업·셸 바이트·!important 상한·환불 꺼짐 화면 해시·ETag 판, T-12 하루 계획 문구·SMART NOTICE 띠·게이지 템플릿·정기 항목 홈 문장). 두 모드 실측: 일반 36,169 · 분류 표 부재 36,166(V22.9.86 디자인 보강 3단계).
// V22.9.87: 새 검사 2개(디자인 보강 4단계 177·공개·로그인 묶음 226)·불변 자산 고정(셸·V5·메뉴 v22987, 공유 이미지 PNG)·추적표 V87 4건과 옛 검사 갱신(자산 주소·판 이름·예산 카드 머리·홈·셸 바이트·!important 상한·로그인 시작 화면·매니페스트 이름·환불 꺼짐 화면 해시). 사용자 결정 2(T-23 글꼴·경고 알림 실행 취소·W-4·/demo·R-10·R-17) 포함 두 모드 실측: 일반 36,641 · 분류 표 부재 36,638(V22.9.87 디자인 보강 4단계).
// V22.9.88: 새 검사 1개(Codex 지적 6건 69)·추적표 V88 6건과 옛 검사 갱신(카카오 표식 응답 소실 장면·실행 취소 함수 이름·예약 상태 판 번호 칸·판 이름만 바뀐 환불 꺼짐 화면 해시 셋). 두 모드 실측: 일반 36,778 · 분류 표 부재 36,775(V22.9.88 Codex 지적).
// V22.9.88(Y-7): 새 검사 1개(카카오 링크 버튼 318)·추적표 V88:Y-7 과 옛 검사 11개 갱신(기간 요약 비교의 ‘바로 열기’ 카드·주소 글 대신 링크 버튼·요청 제한 답 카드 설명). 두 모드 실측: 일반 37,102 · 분류 표 부재 37,099.
// V22.9.89: 새 검사 1개(숫자 신뢰 77, 병합 전 독립 검토 13 포함)·추적표 V89 9건과 옛 검사 갱신(홈 아랫줄·월말·하루 금액 문장·정기 카드·카드 머리·월요일 주·홈 바이트·생활비 리포트·무지출 지문·환불 꺼짐 화면 해시 여덟·분석 렌더러 지문·챌린지 표시 조건). 두 모드 실측: 일반 37,300 · 분류 표 부재 37,297(V22.9.89 숫자 신뢰).
// V22.9.90: 새 검사 1개(사용자 피드백 167: 삭제 되살리기·알림 5초·한글 조합 중 읽기·관제 기능 이름·테스트 서버 왕복)·추적표 V90 3건(V88:Y-2 고침)과 옛 검사 갱신(삭제 즉시 전송·되돌리기 없는 삭제는 먼저 묻기·자산 주소 v22990·불변 자산 고정 셋·환불 꺼짐 화면 해시 12개·삭제 단추 원문). 병합 전 독립 검토 5건 반영. 두 모드 실측: 일반 37,527 · 분류 표 부재 37,524(V22.9.90 사용자 피드백).
// V22.9.91: 새 검사 1개(계정 잇기 220: 인앱 자동 로그인·잇기 제안·자동·확인 잇기·관리자 통합 링크, 병합 전 독립 검토 7건 12~17번 포함)·추적표 V91 2건과 옛 검사 갱신(카카오 단추 return_to·판 이름만 바뀐 환불 꺼짐 화면 해시 셋). 두 모드 실측: 일반 37,774 · 분류 표 부재 37,771(V22.9.91 계정 잇기).
// V22.9.92: 새 검사 2개(애드핏 광고 게이트 2,319: ADS_MODE=adfit·광고 단위 검증·공개 정본 문서 45쪽만·정책 화면 카카오 문구·/ready adfit_unit, 기능 둘러보기 119)와 옛 검사 갱신(광고 게이트 adsMode 모양·판 이름만 바뀐 환불 꺼짐 화면 해시 셋). 두 모드 실측: 일반 40,226 · 분류 표 부재 40,223(V22.9.92 애드핏 준비).
// V22.9.94: 새 검사 6개(전체 점검·Codex/Astra 검토 수정 — 시험 대역·화면 73, 카카오 950, 가져오기 293, 관리자 134, 예약 실행 61, 준비 상태·관제 184)·추적표 V94 31건과 옛 검사 갱신(Q-104 기대값·M-8-C 한 실행 2개·되돌리기 30초 기대·감사 기록 픽스처·관제 판 1.5.0·준비 상태 RPC 19개·판 이름만 바뀐 환불 지문 셋). 하한은 두 모드 실측 중 작은 값으로 올렸다.
// V22.9.97: 새 검사 3개(후원 진입점·지표 50, 생활비 글 8편 768, 모임 정산 둘러보기 70)·추적표 V97 15건과 옛 검사 갱신(후원 경유 주소·ops-usage 호출 수·홈 탭 정지 상한·관제 판 1.6.0·공개 글 40편과 sitemap 60·둘러보기 7단계·D1 시험 147·판 이름과 후원 조각 때문에 환불 지문 12개 재채취). 두 모드 실측: 일반 61,083 · 분류 표 부재 61,080(V22.9.97 수익화 준비; 하한은 그 아래 61,078 로 둔다).
// V22.9.98: related article links 583 checks and findings ledger +2; minimum fixture count 61,665.
// V22.9.99: wording, notice hide and findings; measured 61,894 present / 61,891 absent.
// V22.9.100: K-1 139 checks; F-1/F-2 user-confirmed split. Closing K-1 removes one open-item ledger assertion.
// Both complete runs measured 62,052 present / 62,049 absent (61,914/61,911 + 139 - 1).
// V22.9.116: 출시 전 P1(새 검사 118·kakao-replies +1·추적표 V116 3건)과 소비 분석 보호 해시 역변환; 병렬 사전 실행 77,062 present / 77,059 absent.
// V22.9.117: 계정 잇기 확인(새 검사 206 — 보안 검토·재시험 장면 7~10 포함·추적표 V117 12건); 병렬 사전 실행 77,386 present / 77,383 absent.
// V22.9.118: 2026-11-12 전체 점검의 좁은 수정(새 검사 셋 — 문구 292·화면 278·보안 291, 배포 도구 305, 추적표 V118 100건·V97:H-4 고침; 담당마다 독립 검토 반영); 하네스 두 모드 실측 79,227 present / 79,224 absent.
// V22.9.119: 리포트·분석 숫자와 문장(새 검사 182)·운영 견고화(새 검사 241, DB 호출 장면 +13)·추적표 V118 출처 상태 갱신(+38); 하네스 두 모드 실측 79,701 present / 79,698 absent.
// V22.9.120: 카카오 기록 저장 직전 안전망(새 검사 1,968)·통합 수정(새 검사 82)·추적표 V120 출처 15행(+137)·A-12 기대값 갱신(+2); 하네스 두 모드 실측 81,890 present / 81,887 absent.
// V22.9.121: 후원자 식별 회원 번호(새 검사 149)·합치기 옮기기와 포인트 색(새 검사 358)·추적표 V121 출처 6행(+61)·방침 기대 문구(+7)·새 모듈 셋(모듈 문법 +3·실명 검사 +3·미리보기 +1), 독립 검토 1차·2차·3차·4차·5차 반영(+15·+6·+20·+25·+4) 포함; 하네스 두 모드 실측 82,508 present / 82,505 absent.
// V22.9.122: 출시 전 점검 수정(새 검사 넷 469·41·115·399 — 카드 승인 문자 한 통 읽기와 알림 문자 안전망·금액 칸·세션 확인 안내·말일 정기 규칙·카카오 예산 현황 달과 초대코드 참여·방 자동 참여 다시 시도·일시 오류 답)·추적표 V122 출처 18행·기대값 하나(303 → 503 안내), 독립 검토 네 번 반영 포함; 하네스 두 모드 실측 83,700 present / 83,693 absent.
// V22.9.123: 재방문 장치 1차(새 검사 121 — 기록 저장 답의 이번 달 한 줄·요일과 날짜별 요약 단추·첫 기록 답의 채팅방 고정 안내·끄는 변수)·호출 수 검사 넷의 기대값(읽기 +2, 순차 단계 그대로)·공개 둘러보기 말풍선 대조(+1), 독립 검토 반영 포함; 하네스 두 모드 실측 83,830 present / 83,823 absent.
// V22.9.124: UI/UX 기준 점검(새 검사 validate-prelaunch-polish-v229124 — 셸 CSS 블록·쌓는 표·목표 폼·공개 화면 사이트맵 전체)으로 늘었다. 하네스 두 모드 실측 85,229 present / 85,222 absent.
// V22.9.125: 글자·굵기 눈금 검사(validate-hierarchy-density-v229125)가 더해지고 설정 표·꼬리말·자산 주소 검사 줄이 늘었다. 하네스 두 모드 실측 85,444 present / 85,437 absent.
// V22.9.126: 출시 전 최종 점검의 결함 수정과 카카오 저장 직전 되묻기(새 검사 일곱 — kakao·guards·shell·web·auth·ops·monitor)·추적표 V126 출처 41행, 독립 검토 반영 포함; 하네스 두 모드 실측 90,023 present / 90,016 absent.
// V22.9.127: 수입·지출 고르기 단추 검사(validate-v229127-room-buttons)와 추적표 V127 출처 6행이 더해졌다. 하네스 두 모드 실측 90,570 present / 90,563 absent.
// V22.9.128: 운영 웹 확인 수정 검사(validate-v229128-web-check)와 추적표 V128 출처 5행이 더해졌다. 하네스 두 모드 실측 91,170 present / 91,163 absent.
// V22.9.129: 단톡방 웹 가계부 열기의 PC 길 검사(validate-v229129-pc-room-open)와 추적표 V129 출처 8행이 더해졌다. 하네스 두 모드 실측 91,472 present / 91,465 absent.
// V22.9.130: 방 전용 보기 검사(validate-v229130-room-only-view)와 추적표 V130 출처 8행이 더해졌다. 하네스 두 모드 실측 91,754 present / 91,747 absent.
// V22.9.131: 기록 지키기 검사(validate-v229131-record-safety)와 추적표 V131 출처 13행이 더해졌다. 하네스 두 모드 실측 93,141 present / 93,134 absent.
// V22.9.132: 여는 중 화면 검사(validate-v229132-entry-progress)·삭제·해제된 방의 안내 검사(validate-v229132-room-restart-guide)와 추적표 V132 출처 10행이 더해졌다. 하네스 두 모드 실측 94,632 present / 94,625 absent.
// V22.9.133: 지운 방의 새로 시작 검사(validate-v229133-room-restart)와 추적표 V133 출처 11행이 더해졌다. 하네스 두 모드 실측 94,999 present / 94,992 absent.
// V22.9.134: 단톡방 답 다듬기 검사(validate-v229134-room-hints)와 추적표 V134 출처 15행이 더해졌다. 하네스 두 모드 실측 96,045 present / 96,038 absent.
// V22.9.135: 함께 고치는 가계부 검사(validate-v229135-shared-edit)와 추적표 V135 출처 13행이 더해졌다. 하네스 두 모드 실측 96,393 present / 96,386 absent — 하한은 작은 값이다.
// V22.9.136: 간격·색 정리 검사(validate-v229136-spacing-color)와 추적표 V136 출처 10행이 더해졌다. 하네스 두 모드 실측 96,612 present / 96,605 absent — 하한은 작은 값이다.
// V22.9.137: 홈 단순화 검사(validate-v229137-home-simplify)와 추적표 V137 출처 12행이 더해졌다. 하네스 두 모드 실측 96,885 present / 96,878 absent — 하한은 작은 값이다.
// V22.9.138: 빠른 입력 시트 3층 검사(validate-v229138-quick-sheet)와 추적표 V138 출처 10행이 더해졌다. 하네스 두 모드 실측 97,251 present / 97,244 absent — 하한은 작은 값이다.
// V22.9.139: 애드센스 재심사 보강 검사(validate-adsense-master-v229139 319)와 추적표 V139 항목 7행, 공개 가이드·생활비 글 연결 단언이 더해졌다.
//   다른 에이전트의 PR 을 이어받아 병합 전에 고쳤다(그 PR 에 적힌 97,806 / 97,799 는 실제 CI 97,803 / 97,796 과 달라 CI 가 떨어졌다).
//   하네스 두 모드 실측 97,657 present / 97,650 absent — 하한은 작은 값이다.
// V22.9.140: 공개 화면 판 검사(validate-v229140-public-examples)와 추적표 V140 항목 8행이 더해졌다. 하네스 두 모드 실측 97,862 present / 97,855 absent — 하한은 작은 값이다.
// V22.9.141: 카카오 판 검사(validate-v229141-kakao)와 추적표 V141 항목 9행이 더해졌다. 하네스 두 모드 실측 98,209 present / 98,202 absent — 하한은 작은 값이다.
// V22.9.142: 애드센스 1주차 검사(validate-v229142-adsense-week1)와 추적표 V142 항목 8행이 더해지고, 옛 글 9편을 하나씩 보던 단언이 빠졌다. 하네스 두 모드 실측 97,411 present / 97,404 absent — 하한은 작은 값이다.
// V22.9.143: 업데이트 소식 검사(validate-v229143-updates-feed — 묶음 날짜를 CHANGELOG 머리 줄과 대조)와 추적표 V143 항목 4행이 더해지고, 공개 정본 52쪽을 보는 기존 검사와 공개 안내 검사(/updates 쪽별 검사)의 단언이 늘었다. 하네스 두 모드 실측 99,566 present / 99,559 absent — 하한은 작은 값이다.
// V22.9.144: 예산 명령 해 말 검사(validate-v229144-budget-year — 파서·카카오 끝단·원본)와 추적표 V144 항목이 더해지고, 업데이트 소식 검사의 묶음 단언이 한 묶음만큼 늘었다. 하네스 두 모드 실측 99,820 / 99,813 → 하한 99,813.
// V22.9.145: 카카오톡 문장 사전 검사(validate-v229145-kakao-sentences — 문장마다 1:1·단톡방 다시 보내기·쪽의 표·링크)와 추적표 V145 항목이 더해지고, 공개 쪽별 검사가 한 쪽만큼 늘었다. 하네스 두 모드 100,393 / 100,386 → 하한 100,386.
// V22.9.146: 실제 화면 사진·처리방침 알림·‘가상’ 정리 검사(validate-v229146-real-screens)와 추적표 V146 항목이 더해지고, 업데이트 소식 묶음 하나만큼 업데이트 소식 검사가 늘었다. 하네스 두 모드 100,729 / 100,722 중 작은 값.
// V22.9.147: 모임 정산 계산기 검사(validate-v229147-group-settlement)와 추적표 V147 항목이 더해지고, 쪽 하나만큼 공개 쪽 검사가, 업데이트 소식 묶음 하나만큼 업데이트 소식 검사가 늘었다. 하네스 두 모드 107,758 / 107,751 중 작은 값.
// V22.9.148: 첫 기록 검사(validate-v229148-first-record)와 추적표 V148 항목이 더해지고, 업데이트 소식 묶음 하나만큼 업데이트 소식 검사가 늘었다. 하네스 두 모드 108,043 / 108,036 중 작은 값.
// V22.9.148(Codex 검토): 병합 뒤 Codex 검토 고침의 새 검사 66개와 추적표 V148:C-1~C-14 몫이 더해졌다. 하네스 두 모드 108,251 / 108,244 중 작은 값.
// V22.9.148(Codex 2차 검토): 1차 고침만 다시 본 Codex 검토의 고침 — 새 검사 70개와 추적표 V148:C-15~C-23 몫이 더해졌다. 하네스 두 모드 108,413 / 108,406 중 작은 값.
// V22.9.148(Codex 3차 검토): 2차 고침만 다시 본 Codex 검토의 고침과 그 뒤 더 찾은 것 — 새 검사 49개와 추적표 V148:C-24~C-34 몫이 더해졌다. 하네스 두 모드 108,572 / 108,565 중 작은 값.
// V22.9.148(Codex 4차 검토): 3차 고침만 다시 본 Codex 검토의 고침과 그 뒤 더 찾은 것 — 새 검사 34개와 추적표 V148:C-35~C-47 몫이 더해졌다. 하네스 두 모드 108,736 / 108,729 중 작은 값.
// V22.9.148(Codex 5차 검토): 4차 고침만 다시 본 Codex 검토의 고침과 그 뒤 더 찾은 것 — 새 검사 36개와 추적표 V148:C-48~C-60 몫이 더해졌다. 하네스 두 모드 108,900 / 108,893 중 작은 값.
// V22.9.148(Codex 6차 검토): 5차 고침만 다시 본 Codex 검토의 고침과 그 뒤 더 찾은 것 — 새 검사 14개와 추적표 V148:C-61~C-75 몫이 더해졌다. 하네스 두 모드 109,060 / 109,053 중 작은 값.
// V22.9.148(Codex 7차 검토): 6차 고침만 다시 본 Codex 검토의 고침 — 새 검사 7개와 추적표 V148:C-76~C-88 몫이 더해졌다. 하네스 두 모드 109,195 / 109,188 중 작은 값.
// V22.9.148(Codex 8차 검토): 7차 고침만 다시 본 Codex 검토의 고침 — 새 검사 1개와 추적표 V148:C-89~C-102 몫이 더해졌다. 하네스 두 모드 109,334 / 109,327 중 작은 값.
// V22.9.148(Codex 9차 검토): 8차 고침만 다시 본 Codex 검토의 고침 — 새 검사 3개와 추적표 V148:C-103~C-115 몫이 더해졌다. 하네스 두 모드 109,467 / 109,460 중 작은 값.
// V22.9.148(Codex 10차 검토): 9차 고침만 다시 본 Codex 검토의 고침 — 새 검사 2개와 추적표 V148:C-116~C-136 몫이 더해졌다. 하네스 두 모드 109,677 / 109,670 중 작은 값.
// 관제 2.0.0(종합 관제 2.0): 새 검사 validate-monitor-v200-renewal 이 더해졌다. 그 검사 155개 때 하네스 두 모드 109,832 / 109,825 중 작은 값(뒤에 화면 비율 고침 검사 6개를 더 넣었다 — 다시 돈 실측은 이보다 크다).
// V22.9.149: 정기 수입·지출 화면 검사(validate-v229149-recurring-simple)와 추적표 V149 항목이 더해지고, 옛 화면을 고정해 둔 검사 15개를 새 화면에 맞게 고쳐 썼으며, 업데이트 소식 묶음 하나만큼 업데이트 소식 검사가 늘었다. 하네스 두 모드 110,317 / 110,310 중 작은 값.
// V22.9.150: 웹 가계부 홈 검사(validate-v229150-home-flow)와 추적표 V150 항목이 더해지고, 옛 홈을 고정해 둔 검사 43개를 새 홈에 맞게 고쳐 썼으며, 업데이트 소식 묶음 하나만큼 업데이트 소식 검사가 늘었다. 하네스 두 모드 111,669 / 111,662 중 작은 값.
// V22.9.151: 계획·리포트 화면 검사(validate-v229151-plans-reports)와 추적표 V151 항목이 더해지고, 옛 예산·정기·리포트 화면을 고정해 둔 검사 54개를 새 화면에 맞게 고쳐 썼으며, 업데이트 소식 묶음 하나만큼 업데이트 소식 검사가 늘었다. 하네스 두 모드 114,807 / 114,800 중 작은 값.
// V22.9.152: 이름 번호·이름 명령·카카오 본인 확인 검사(validate-v229152-names-reauth)와 추적표 V152 항목이 더해지고, 예전 동작을 고정해 둔 검사 8개를 새 동작에 맞게 고쳐 썼다. 하한 = 하네스 두 모드 115,236 / 115,229 중 작은 값.
// V22.9.153: 카카오 기록 해석·백업 검사(validate-v229153-kakao-parse·validate-v229153-backup)와 추적표 V153 항목이 더해지고, 예전 동작을 고정해 둔 검사 5개를 새 동작에 맞게 고쳐 썼다. 하한 = 하네스 두 모드 117,401 / 117,394 중 작은 값.
// V22.9.154: 관리 화면·카카오톡 본인 확인 검사(validate-v229154-room-reauth·validate-v229154-admin-console)와 추적표 V154 항목이 더해지고, 예전 동작을 고정해 둔 검사 15개를 새 동작에 맞게 고쳐 썼다. 하한 = 하네스 두 모드 118,543 / 118,536 중 작은 값.
// V22.9.155: 관리 홈·기록 관리 검사(validate-v229155-admin-home)와 추적표 V155 항목이 더해지고, 예전 동작을 고정해 둔 검사 4개를 새 동작에 맞게 고쳐 썼다. 하한 = 하네스 두 모드 119,342 / 119,335 중 작은 값.
// V22.9.156: 관리 화면 남은 것 검사(validate-v229156-admin-scope)와 추적표 V156 항목이 더해지고, 예전 동작을 고정해 둔 검사 17개를 새 동작에 맞게 고쳐 썼다. 하한 = 하네스 두 모드 120,037 / 120,030 중 작은 값.
// V22.9.157: 총무 정산 검사(validate-v229157-treasurer-settle)와 추적표 V157 항목이 더해지고, 예전 동작을 고정해 둔 검사 4개를 새 동작에 맞게 고쳐 썼다. 하한 = 하네스 두 모드 121,050 / 121,043 중 작은 값.
// V22.9.158: 총무 정산 완료 검사(validate-v229158-treasurer-complete)와 추적표 V158 항목이 더해지고, 예전 동작을 고정해 둔 검사 3개를 새 동작에 맞게 고쳐 썼다. 하한 = 하네스 두 모드 121,755 / 121,748 중 작은 값.
// V22.9.159: 카카오·서버 화면 결함 고침 검사 둘(validate-v229159-kakao-fixes·validate-v229159-data-fixes)과 추적표 V159 항목이 더해지고, 예전 동작을 고정해 둔 검사 15개를 새 동작에 맞게 고쳐 썼다. 하한 = 하네스 두 모드 123,966 / 123,959 중 작은 값.
// V22.9.160: 웹 화면 스크립트 고침 검사(validate-v229160-web-fixes)와 추적표 V160 항목이 더해지고, 바뀐 1년 캐시 자산 주소·예전 동작을 고정해 둔 검사 38개를 새 주소·새 동작에 맞게 고쳐 썼다(환불 지문 검사는 따로 다시 고정). 하한 = 하네스 두 모드 124,708 / 124,701 중 작은 값.
// V22.9.161: 금액 낱말 제목의 홈 줄 표시 고침 검사(validate-v229161-title-fix)와 추적표 V161 항목이 더해지고, 예전 동작(span 두 벌 제목)을 고정해 둔 검사 2개를 새 동작에 맞게 고쳐 썼다(환불 지문 검사는 판 이름 셋만 다시 고정). 하한 = 하네스 두 모드 124,940 / 124,933 중 작은 값.
// V22.9.162: 카카오 판 검사(validate-v229162-kakao)와 추적표 V162 항목이 더해지고, 예전 동작을 고정해 둔 검사 22개를 새 동작에 맞게 고쳐 썼다(환불 지문 검사는 홈 셋·판 이름 셋을 다시 고정). 하한 = 하네스 두 모드 126,105 / 126,098 중 작은 값.
// V22.9.163: 단톡방 둘째 사람 기록 길 검사(validate-v229163-second-member)와 추적표 V163 항목이 더해지고, 예전 동작을 고정해 둔 검사 13개를 새 동작에 맞게 고쳐 썼다(환불 지문 검사는 판 이름 셋을 다시 고정). 하한 = 하네스 두 모드 126,570 / 126,563 중 작은 값.
// V22.9.164: 외부 검토 결함 고침 검사 둘(validate-v229164-kakao-guards·validate-v229164-server-fixes)과 추적표 V164 항목이 더해지고, 예전 동작을 고정해 둔 검사 14개를 새 동작에 맞게 고쳐 썼다(환불 지문 검사는 판 이름 셋을 다시 고정). 하한 = 하네스 두 모드 132,680 / 132,673 중 작은 값.
// V22.9.165: 분류·입력 결함 고침 검사 둘(validate-v229165-kakao-fixes·validate-v229165-category-web)과 추적표 V165 항목이 더해지고, 예전 동작을 고정해 둔 검사 24개를 새 동작에 맞게 고쳐 썼다(환불 지문 검사는 W 갈래가 홈 셋을, 판 의식이 판 이름 셋을 다시 고정). 하한 = 하네스 두 모드 135,441 / 135,434 중 작은 값.
// V22.9.166: 입력 결함 고침 검사 둘(validate-v229166-kakao-guards·validate-v229166-income-words)과 추적표 V166 항목이 더해지고, 예전 동작을 고정해 둔 검사 24개를 새 동작에 맞게 고쳐 썼다(환불 지문 검사는 W 갈래가 홈 셋을, 판 의식이 판 이름 셋을 다시 고정). 하한 = 하네스 두 모드 144,464 / 144,457 중 작은 값.
// V22.9.167: 입력 결함 고침 검사 둘(validate-v229167-command-guards·validate-v229167-type-words)과 추적표 V167 항목이 더해지고, 예전 동작을 고정해 둔 검사 29개를 새 동작에 맞게 고쳐 썼다(환불 지문 검사는 W 갈래가 홈 넷을, 판 의식이 판 이름 셋을 다시 고정). 하한 = 하네스 두 모드 149,763 / 149,756 중 작은 값.
// V22.9.168: 저장 안전 고침 검사 둘(validate-v229168-input-safety·validate-v229168-admin-session-order)과 추적표 V168 항목이 더해지고, 예전 동작을 고정해 둔 검사 21개를 새 동작에 맞게 고쳐 썼다(환불 지문 검사는 입력 갈래가 홈 넷을, 판 의식이 판 이름 셋을 다시 고정). 하한 = 하네스 두 모드 153,894 / 153,887 중 작은 값.
// V22.9.169: 기록 결함 넷 검사(validate-v229169-record-fixes)와 추적표 V169 항목이 더해지고, 예전 동작을 고정해 둔 검사 5개를 새 동작에 맞게 고쳐 썼다(환불 지문 검사는 구현이 홈 셋을, 판 의식이 판 이름 셋을 다시 고정). 하한 = 하네스 두 모드 154,469 / 154,462 중 작은 값.
// V22.9.171: 사용자 분류 검사(validate-v229171-user-categories — 두 모드의 수가 다르다)와 추적표 V171 항목이 더해지고, 예전 동작을 고정해 둔 검사 4개를 새 동작에 맞게 고쳐 썼다(판 의식은 업데이트 소식 검사의 건너뛴 번호 V22.9.170 과 환불 지문 검사의 판 이름 셋). 하한 = 하네스 두 모드 154,985 / 154,977 중 작은 값.
// V22.9.173: 정산 완료 표시·여러 기록 한꺼번에 바꾸기 검사(validate-v229173-settled-bulk)와 추적표 V173 항목이 더해지고, 예전 동작을 고정해 둔 검사 22개를 새 동작에 맞게 고쳐 썼다(후원 보상 장면은 보상이 없는지 보는 장면으로). 하한 = 하네스 두 모드 156,244 / 156,236 중 작은 값.
// V22.9.174: 업데이트 소식 쓰는 법 검사(validate-v229174-updates-howto)와 추적표 V174 항목이 더해지고, 업데이트 소식 검사가 ‘이렇게 쓰세요’ 의 꼴·화면·RSS 를 함께 보게 됐다. 하한 = 하네스 두 모드 156,913 / 156,906 중 작은 값.
// V22.9.175: 식별 링크 검사(validate-v229175-identity-links)와 추적표 V175 항목이 더해졌다. 하한 = 하네스 두 모드 158,238 / 158,231 중 작은 값.
const EXPECTED_MINIMUM_CHECKS = 158231;

function runValidation(script, label) {
  console.log(`\n[실행] ${label}`);
  // Windows의 중첩 Node spawn에서 파이프가 자식 종료 뒤에도 닫히지 않는 런타임이 있다.
  // 검사 개수 파싱은 유지하되 stdout/stderr를 임시 파일로 받아 파이프 대기를 피한다.
  const captureDirectory = mkdtempSync(resolve(repositoryRoot, ".verify-output-"));
  const stdoutPath = resolve(captureDirectory, "stdout.txt");
  const stderrPath = resolve(captureDirectory, "stderr.txt");
  const stdoutFd = openSync(stdoutPath, "w");
  const stderrFd = openSync(stderrPath, "w");
  let result;
  try {
    result = spawnSync(process.execPath, [...CHILD_NODE_FLAGS, script], {
      cwd: repositoryRoot,
      stdio: ["ignore", stdoutFd, stderrFd],
      windowsHide: true,
    });
  } finally {
    closeSync(stdoutFd);
    closeSync(stderrFd);
  }
  const stdout = readFileSync(stdoutPath, "utf8");
  const stderr = readFileSync(stderrPath, "utf8");
  rmSync(captureDirectory, { recursive: true, force: true });

  if (result.error) {
    throw new Error(`${label} 실행 실패: ${result.error.message}`);
  }
  process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
  if (result.status !== 0) {
    throw new Error(`${label} 실패 (종료 코드 ${result.status ?? "없음"})`);
  }

  // 요약줄 형식이 스크립트마다 다르다(오래된 것부터 쌓여 온 결과다). 네 가지를 모두
  // 읽되, 하나도 못 읽으면 조용히 0으로 세지 않고 여기서 멈춘다 — 세지 못하는 것은
  // 지키지 못하는 것이다. 새 검사를 추가할 때는 이 중 한 형식으로 요약을 찍으면 된다.
  const summaryPattern = /\((\d+) checks?\)|(\d+) checks passed|passed:\s*(\d+) checks?|(\d+)개 확인/g;
  let scriptChecks = 0;
  let matchedAny = false;
  for (const match of stdout.matchAll(summaryPattern)) {
    matchedAny = true;
    scriptChecks += Number(match[1] ?? match[2] ?? match[3] ?? match[4]);
  }
  if (!matchedAny) {
    throw new Error(
      `${label}: 검사 개수를 읽지 못했습니다. "(N checks)" · "N checks passed" · "passed: N checks" · "N개 확인" 중 한 형식의 요약줄이 필요합니다.`,
    );
  }
  return scriptChecks;
}

function runSelfTest() {
  const knownHash = createHash("sha256").update("abc").digest("hex");
  if (
    knownHash !==
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
  ) {
    throw new Error("SHA-256 자체 점검에 실패했습니다.");
  }

  parseChecksumLine(`${knownHash}  ./fixture.txt`, 1);

  let rejectedInvalidLine = false;
  try {
    parseChecksumLine("invalid checksum line", 1);
  } catch {
    rejectedInvalidLine = true;
  }
  if (!rejectedInvalidLine) {
    throw new Error("잘못된 체크섬 행을 거부하지 못했습니다.");
  }

  console.log("검증 하네스 자체 점검: 정상 입력과 오류 감지 통과");
}

function isGitWorktree() {
  const result = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], {
    cwd: repositoryRoot,
    stdio: "ignore",
    windowsHide: true,
  });
  return result.status === 0;
}

function main() {
  const majorNodeVersion = Number.parseInt(process.versions.node, 10);
  if (!Number.isInteger(majorNodeVersion) || majorNodeVersion < 18) {
    throw new Error(`Node.js 18 이상이 필요합니다. 현재: ${process.versions.node}`);
  }

  if (process.argv.includes("--self-test")) {
    runSelfTest();
    return;
  }

  console.log(`Node.js ${process.versions.node}`);
  console.log(`Category table fixture: ${process.env.AB_QA_CATEGORIES_ABSENT === "1" ? "absent (404/PGRST205)" : "present"}`);
  console.log(`저장소: ${repositoryRoot}`);

  const checksumCount = verifyChecksums();
  console.log(`원본 배포 묶음 체크섬: ${checksumCount}개 통과`);

  run(process.execPath, ["--check", "src/index.js"], "Worker 문법 검사");
  let totalChecks = 0;
  for (const [label, script] of validationScripts) {
    totalChecks += runValidation(script, label);
  }
  run(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      "import('./src/index.js').then((module) => { if (typeof module.default?.fetch !== 'function') process.exit(1); console.log('artifact_entrypoint: default.fetch available'); process.exit(0); })",
    ],
    "ESM 진입점 검사",
  );
  if (isGitWorktree()) {
    run("git", ["diff", "--check"], "작업 트리 공백 오류 검사");
    run("git", ["diff", "--cached", "--check"], "스테이징 영역 공백 오류 검사");
  } else {
    console.log("\n[건너뜀] 압축 해제본에는 Git 메타데이터가 없어 diff 공백 검사를 생략합니다.");
  }

  if (totalChecks < EXPECTED_MINIMUM_CHECKS) {
    throw new Error(
      `자동 검사가 줄었습니다: ${totalChecks}개 (하한 ${EXPECTED_MINIMUM_CHECKS}개).\n` +
        "검사를 의도적으로 뺐다면 verify-repository.mjs 의 EXPECTED_MINIMUM_CHECKS 를 함께 내리고 그 이유를 남기세요.",
    );
  }

  console.log(`\n검증 완료: 체크섬 ${checksumCount}개, 자동 검사 ${totalChecks}개(하한 ${EXPECTED_MINIMUM_CHECKS}), ESM 진입점 통과`);
  console.log(`src/index.js SHA-256: ${sha256(resolve(repositoryRoot, "src/index.js"))}`);
  console.log("운영 도메인·실기기 항목은 RELEASE-CHECKLIST.md에서 별도 확인해야 합니다.");
}

try {
  main();
} catch (error) {
  console.error(`\n검증 실패: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
