// V22.9.76: 감사 발견 추적표(docs/codex/FINDINGS_LEDGER.md) 검사.
// 2026-10-14 감사 105건 중 72건이 2026-10-21 에도 그대로 재현됐다. 감사 번호를 달고 고친 것은 5건뿐이었고
// 나머지는 문서에만 남아 잊혔다. 이 검사는 감사 문서의 모든 항목이 추적표에 한 번씩 있고, 상태와 다음 행동이
// 적혀 있으며, 이번 판 이후 '고침'으로 적은 코드 수정에는 하네스에 등록된 동작 검사가 있는지 확인한다.
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
let checks = 0;
const failures = [];
const ok = (condition, message) => { checks += 1; if (!condition) failures.push(message); };

// 출처 문서마다 항목 ID 를 뽑는 규칙. 새 감사 문서를 쓰면 여기에 한 줄을 더한다.
const SOURCES = [
  // V22.9.154: 관리 화면·카카오톡 본인 확인(운영자 2026-12-03 — 관리 화면 전면 개선과 그날 문의의 오픈채팅 가계부 삭제·양도, 두 갈래를 한 판으로. 이 판을 만들며 찾은 것·남긴 것 포함, Codex 처음 검토와 재검토의 지적은 행 메모에) — F 방 계정 본인 확인·관리 목록 1,000줄 잘림·관리 화면 틀·같은 이름 목록·흩어진 찾기·흩어진 처리·지운 방 옛 단추·웹 연결 코드 말·승인 대기 답·끝 빗금 정리 시간·관리 POST 의 출처 확인·옛 처리기의 1,000명·회원 번호 찾기 범위·관리 목록 모음 SQL·지울 수 없는 큰 가계부.
  { key: "V154", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_154.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(F-[0-9]+)(?=[ *]|$)/gm, expected: 15 },
  // V22.9.153: 카카오 기록 해석·백업(운영자 2026-12-03 — 전체 점검 2026-12-02 의 1·2·3·11·4·5번을 두 갈래로 함께 고쳐 한 판으로. 이 판을 만들며 찾은 것·남긴 것 포함, Codex 처음 검토와 재검토의 지적은 행 메모에) — F 하지 않은 말 저장·카드 끝 번호 금액·하려던 금액과 횟수와 할인 전 가격·날짜 말 둘·자정 늦은 답의 날·안전망 되묻기의 관제 분류·한 시점이 아닌 전체 백업·나간 분 지출의 같은 이름·자리 말 행의 자동 중복 제외·백업의 DB 호출 몫·다 읽은 뒤 거르는 내보내기·카드 꼴 밖의 끝 번호·꼴 밖의 하려던 금액·새로 되묻는 맞던 문장·바뀜 표식의 남는 틈·가져오기가 읽지 않는 기록 ID 열·빈 지출자 행과 자리 말 행·꼴 밖의 하지 않았다는 말과 할인.
  { key: "V153", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_153.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(F-[0-9]+)(?=[ *]|$)/gm, expected: 18 },
  // V22.9.152: 단톡방 이름 번호·이름 명령·카카오 본인 확인(운영자 2026-12-03 — 다른 도구의 분석 둘을 운영 코드로 재현한 뒤 이름은 가계부 기준으로 고침. 이 판을 만들며 찾은 것·남긴 것·결정 대기 포함, Codex 처음 검토와 재검토의 지적은 행 메모에) — F 이름 번호 밀림·말 조각 이름·이름 명령 꼴·바로 저장 길의 이름 검사·겹치는 이름 저장·이름 답 문구·본인 확인 실패 문장·대표 카카오 하나만 받는 본인 확인·대표 덮어쓰기와 계정 갈림·카카오 없는 계정의 단추·카카오 확인 뒤 안내·가져오기 이름 찾기·번호 저장 2단계·명시적 연결의 대표 덮어쓰기·저장 답 지출자의 옛 겹친 이름·운영 자료의 옛 이름과 갈린 계정·배포 전 백업의 번호 이름·대표 옮겨 적기 경쟁·이름은 …야·통합 계정만의 카카오·정산 송금 제안의 같은 이름·초대코드와 같은 이름.
  { key: "V152", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_152.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(F-[0-9]+)(?=[ *]|$)/gm, expected: 22 },
  // V22.9.151: 웹 가계부 계획·리포트 화면 개편(운영자 2026-12-01 — 예산·정기 수입·지출·생활비 리포트·연간 리포트를 홈 문법으로 다시 짬. Codex 처음 검토 26건과 확인 필요 하나·재검토의 남은 자리 16건과 확인 필요 하나, 고치며 더 찾은 셋, 옛 화면 검사를 고쳐 쓰다 나온 것 12건(고친 결함 6·남긴 것 5·결함 아님 1), 적용분 검토의 3건과 확인 필요 하나·그 재검토의 2건과 확인 필요 하나, 두 번의 검사 코드 지적 7건·5건) — F 남기는 전체 예산까지 센 100행·전체 예산 한 줄 폼의 저장·읽기 실패를 없음으로 보이던 계획 화면·환불 차감을 못 읽은 예산 화면의 넘음 단정·쓴 돈과 한도 숫자의 금액 가리기·예산 화면 정기 카드의 범위·예상 수입이 없을 때의 계획상 남는 돈·수입 줄의 기록 유무와 추천 순위·조회 전용 세션과 관리자 인증의 예산 폼·납부·입금 일정의 주기와 달 수·일정 폼의 결제수단과 메모 길이·일정 삭제 뒤 보던 달·옛 미리보기 주소와 ETag·‘전체 요약’ 주소의 남의 가계부 id·받는 범위 끝의 달 이동·리포트 분류 몫의 분모·환불 조회 실패 때 리포트의 지난 기간 대비·연간 표지의 오늘 뒤 날짜 기록·달을 걸친 주의 일부 읽기 실패·주말 비중의 분모·날짜별 막대와 하루 평균 선의 기준·지난 기간의 0원과 기록 없음·리포트 인쇄의 접힌 본문·연간 그래프의 금액 읽기·공유 문구 칸의 금액 가리기·자동 생성 상태의 확인 불가·리포트 확인 불가 글의 흐림·날짜별 막대 title 의 금액·분류별 한도를 모두 지운 달의 전체 예산·생활 패턴과 카드의 증감 표시·환불 조회 실패 때 수입 줄의 달성 판정·예산 화면 안내 글의 흐림·연간 리포트의 기록 유무 세 갈래·분류 금액이 모두 0원인 기간·클립보드가 거부된 때의 직접 복사·환불 조회 실패 때 표지의 환불 말·생활 패턴의 비교 기록 없음 기준·연간 리포트의 환불 차감·실기기 인쇄 미리보기와 강제 색 모드·전체 요약 주소의 낡은 기억·지난 달 편집기의 저장 단추 글·위 탭의 글자 대비·방 전용 보기의 정기 요약 카드 흐림·일정 날짜 상자의 경고색·예산 막대의 움직임 곡선·옛 안내 런타임·공지 띠 범위의 넘김 주소·정기 항목 저장 뒤 두 번 넘김·셸의 옛 정기 카드 규칙·같은 분류 예산 두 줄·예산 화면의 DB 호출 여유·전체 요약 주소의 승인 대기·이용 제한 기억·예산·정기 화면의 열 수 없는 기억·일정 알림 칩과 요약 점의 경고색·이번 판 소식의 새 일정 칸 수·강제 색 모드의 고른 탭·적용분 검토가 짚은 검사의 틈·정기 화면의 참여 목록 다시 읽기·바깥 요청의 기억 표시 머리·준비 알림의 글·적용분 재검토가 짚은 검사의 틈.
  { key: "V151", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_151.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(F-[0-9]+)(?=[ *]|$)/gm, expected: 61 },
  // V22.9.150: 웹 가계부 홈 전면 개편(운영자 2026-12-01 — 홈을 ‘흐름이 보이는 장부’ 로 다시 짬. Codex 처음 검토 22건과 P3 셋·재검토의 아직 틀림 12건, 고치며 더 찾은 것과 옛 홈 검사를 고쳐 쓰다 나온 것, 적용분 검토의 9건과 그 재검토의 6건·두 번의 검사 코드 지적) — F 앞날 기록이 든 예산 쓴 돈과 그래프 오늘 값·오늘 쓴 돈과 이번 주 칸의 환불 셈·어디에 썼나의 분류 몫·실선 오늘 값과 이대로면 점선의 시작·0원 아래 예상·음수 수입의 부호·원문 제목의 한글 금액·가리기 중 읽기 이름표의 금액·방금 카톡 기록 한마디의 범위·1일의 어제 쓴 돈·읽은 지난달 0건·달을 넘긴 주의 기록 띠와 예정·읽은 범위 첫날에 닿은 이어 쓰기·지난주 한 장의 견줄 주·방 전용 보기의 관리 링크·‘새로’ 의 기준 시각·오늘 누계 0원인 달의 그래프·그래프에서 짚을 수 없는 값·놓은 뒤의 고른 날·가리기 첫 그림의 흐림 자리·이번 주 그림의 날마다 설명·어두운 테마의 지난주 제목·클립보드 없는 곳의 요약 복사·소비 흐름의 일별 선택·최근 내역의 카톡 출처 표·달력 링크의 누를 너비·리포트 카드와 겹치는 두 카드·가린 금액 앞 띄어쓰기·320 폭의 큰 숫자와 사용률·어두운 테마의 지난주 카드 판·지출 합이 0원 아래인 예산 없는 달·지난 달 보기의 예산 초과 표시·공개 미리보기의 옛 예산 카드·쓰이지 않게 된 옛 홈 코드·지난달 날짜 기록의 한마디 이름·예산을 못 읽은 홈의 까닭 글·말일 그래프의 이대로면 범례·긴 낱말이 넓히는 홈 격자·밝은 컬러톤의 작은 글자 대비·그래프 보조선의 대비와 강제 색 모드·휴대폰 손가락 끌기와 화면 읽기·필터를 푼 뒤의 ‘새로’·조회 역할의 앞으로 나갈 돈·지출자 확인만 남은 달의 정기 카드·거래내역 탭의 원문 제목·시작 화면 뒤의 옛 홈 뼈대·시안 자산의 캐시·일별 흐름을 고른 홈의 크기·환불 차감을 못 읽은 화면의 초과 판정·아직 오지 않은 달의 초과 안내·오늘 돌아온 돈의 밑줄·그림 좌표가 같은 이대로면 선·배포 직전 화면이 부르는 옛 사진 주소·홈 사진의 대체 글·채움 위 지난달 선의 대비·강제 색 모드의 가장 큰 날 막대·공개 화면 네 곳의 수정일·적용분 검토가 짚은 검사의 틈·환불 차감을 못 읽은 화면의 남은 예산 안내·예산 항목 카드의 초과 판정·환불 차감을 못 읽은 화면의 하루 한도 경고·예산 없는 달의 차감 전 금액 안내·합이 0원인 오늘·사진 도구의 출력 경로와 주석·재검토가 짚은 검사의 틈·사진 응답의 조건부 요청.
  { key: "V150", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_150.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(F-[0-9]+)(?=[ *]|$)/gm, expected: 65 },
  // V22.9.149: 정기 수입·지출 화면 개편(운영자 2026-11-30 — 고정지출·정기수입 넣기가 복잡하다는 말. Codex 처음 검토 21건·재검토의 덜 고쳐짐 11·새 문제 10, 적용분 검토 12건과 만들며 찾은 것) — F 고치기·다음 기록의 지출자 자격·31일 후보와 짧은 달의 날짜·금액 가리기 중의 숫자·막대·금액 칸 판정이 서버와 다름·저장 처리의 꺼 둔 항목·결제수단·빈 이름·지난달·다음 달 진행 문장·저장 뒤 안내와 ‘방금 추가’·새 항목 칸의 분류와 같은 이름 알림·한 달 흐름 점의 겹침과 이름표·일정 칸의 결과 자리와 가까운 일정·지난 기록에서 찾기의 조회·권한·다시 찾기·화면 CSS 의 인라인 크기·꺼진 항목만·수입만 문장 등 작은 경계·말일마다 떨어지는 등록 검사 셋·설정 화면에 남은 옛 정기 폼 CSS 규칙·분류를 비운 정기 지출의 기본 분류·지난 기록 후보를 넣는 곳이 두 곳·10분 지난 같은 항목의 두 번 저장·디자인 시스템 2판의 앱 셸 전체·어두운 테마 글자와 수입 형광펜의 대비·입력 초점 테두리 색·업데이트 소식의 후보 기준 문장·256자 넘는 금액 글의 화면 판정·CSS 없이 붙어 읽히는 흐름 눈금·검사가 놓치던 회귀 다섯·다른 화면의 ISO 일정 날짜.
  { key: "V149", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_149.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(F-[0-9]+)(?=[ *]|$)/gm, expected: 26 },
  // V22.9.148: 첫 기록(운영자 2026-11-27 — 관제가 못 알아들음을 세게, 못 알아들은 뒤 단추, 웹 정산 소수 몫 V147:G-2) — F 못 알아들은 답의 결과 ok·카드 답을 읽지 않음·UNKNOWN 은 못 알아들음만이 아님·인사가 되묻기로 셈·못 알아들은 뒤의 [오늘기록]·1:1 예시의 @말해가계부·저장 줄에 까닭 없음·새 이름의 이름표·외화 금액의 못 알아들음·통계 함수 권한과 트리거 search_path·겹치는 유니크 인덱스·되풀이된 사용자 글이 오류로 읽힘.
  // V22.9.148(Codex 검토): 병합 뒤 Codex 검토의 지적 13건과 남긴 처리방침 한 문장 — C 실패 사례 저장을 꺼도 메모리에 문장이 남음·기록 SQL 의 적용문이 실행되는 채로 있음·계산식이 바뀌어도 앞 화면의 완료가 통과함·소수 넷째 자리 몫의 반올림·시작·도움말·참여 카드의 이름 줄·겹친 따옴표와 짝 없는 따옴표·가계부 전환 길의 첫 안내에 표시 없음·표시를 글 어디서든 찾음·carousel 머리말을 읽지 않음·기록 파일 검사가 주석이 된 가드를 통과시킴·표식 없는 env 검사가 다른 객체를 읽음·단톡방 사례가 답 첫 줄을 보지 않음·앞 판 검사의 명령별 기대·처리방침의 메모리 기록 문장.
  // V22.9.148(Codex 2차 검토): 고친 부분만 다시 본 Codex 검토의 지적 8건 — C 스킬 사건에 문장이 남음·배포 경계의 같은 완료·0.001 반올림이 두 번·이름 안의 짝 없는
  // 따옴표·목록 줄로 되풀이되는 이름·기록 파일 검사의 CR·긴 보간식 뒤의 꼬리표·환불 연결 v3 지문의 배포 경계(C-15~C-22)와 그 뒤 더 찾아 남긴 고르기 흐름의 되묻기(C-23) — 같은 줄 꼴이라 개수만 늘었다.
  { key: "V148", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_148.md", pattern: /^(###|[ ]*-) +(?:[*][*])?((?:F|C)-[0-9]+)(?=[ *]|$)/gm, expected: 148 },
  // V22.9.147: 모임 정산 계산기(운영자 2026-11-26 — 함께 낼 첫 기능 판) — G 소수 몫의 원 단위 어긋남(계산기)·소수 몫의 원 단위 어긋남(웹 정산)·숫자 칸의 말없는 입력 바뀜·남는 원 규칙이 쪽마다 다름·인원수 방식의 인원·평균 문구·휴대폰 입력부 길이와 칸·이름 길이·쉼표·구분·오류 말의 겹친 말과 조사·행 한도 알림이 덮임·결산 문구의 주소와 고치기·계산기 접근성·쪽 글의 지나친 말·본문 깊이와 겹침·검사의 빈틈·인쇄가 쪽 전체.
  { key: "V147", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_147.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(G-[0-9]+)(?=[ *]|$)/gm, expected: 15 },
  // V22.9.146: 실제 화면 사진·‘가상’ → ‘예시’·처리방침 알림(운영자 2026-11-25 — 애드센스 계획 B4·B5 를 재검토 전에) — S 공유 그림 대체 글의 ‘가상’·이름 바꾸기 답의 조사.
  { key: "V146", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_146.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(S-[0-9]+)(?=[ *]|$)/gm, expected: 2 },
  // V22.9.145: 카카오톡 문장 사전(운영자 2026-11-25 — 애드센스 계획 B3 를 먼저) — K 결제수단 꼴 셋·한 줄의 금액 둘·달까지 적은 앞날.
  { key: "V145", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_145.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(K-[0-9]+)(?=[ *]|$)/gm, expected: 6 },
  // V22.9.144: 예산 명령의 해 말(운영자 2026-11-24 — V122:K-5 를 11-29 까지) — K 해 말만 있는 예산 명령·날까지 적은 예산 명령·해 말 없는 예산 명령과 열린 단계 흐름·다른 꼴·수정 창의 칸 이름 오타 판정.
  { key: "V144", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_144.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(K-[0-9]+)(?=[ *]|$)/gm, expected: 5 },
  // V22.9.143: 업데이트 소식(운영자 2026-11-24 — 11/30 전에 완료, 계획 D1·E3) — A 업데이트 소식·RSS·문서 제목.
  { key: "V143", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_143.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(A-[0-9]+)(?=[ *]|$)/gm, expected: 4 },
  // V22.9.142: 애드센스 1주차(운영자 2026-11-24 — 애드센스 승인 우선, 결정 3·5·7) — A 글 합치기·세무 글 국세청 원문·사실 확인·방문 측정 CSP·/about·/guides·방침 목적·남은 몫.
  { key: "V142", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_142.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(A-[0-9]+)(?=[ *]|$)/gm, expected: 8 },
  // V22.9.141: 카카오 판(운영자 2026-11-22 — 140 공개·141 카톡 나누기) — K 저장 답·머리말 되묻기·수정 창 충돌·분수 고친 문장·관리자 파일 대상·거스름 나눔·이어서 기록·정산 받은·금액 없는 품목 줄·관리자 CSV 대상.
  { key: "V141", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_141.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(K-[0-9]+)(?=[ *]|$)/gm, expected: 10 },
  // V22.9.140: 공개 화면 판(운영자 2026-11-22 — 140 공개·141 카톡 나누기) — P 봇 길·찾는 말 제목·첫 화면 글 목록·첫 화면 설명·여러 줄 입력·tools·‘가상’·업데이트 기록.
  { key: "V140", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_140.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(P-[0-9]+)(?=[ *]|$)/gm, expected: 8 },
  // V22.9.139: 애드센스 재심사 보강(사용자 2026-11-21 밤, 11-22 이어받음) — A 서브도메인 링크 분리·본문 계산표 9종(세무 계산기 없음)·/demo 한 줄 기록 예시(봇 해석기 결과)·차트 3편·웹 앱 문맥 링크, 승격 뒤 찾은 글 하나(A-8).
  { key: "V139", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_139.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(A-[0-9]+)(?=[ *]|$)/gm, expected: 8 },
  // V22.9.138: 빠른 입력 시트 3층(운영자 2026-11-21 — ‘모두 이번주 부터’) — Q 시트 3층·큰 금액 칸·PC 홈 칸 높이·독립 검토 반영.
  { key: "V138", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_138.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(Q-[0-9]+)(?=[ *]|$)/gm, expected: 10 },
  // V22.9.137: 홈 단순화(운영자 2026-11-21 — ‘모두 이번주 부터’, D-7 = 예) — H 요약 카드·한 줄 거래 행과 날짜 머리·홈의 챌린지.
  { key: "V137", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_137.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(H-[0-9]+)(?=[ *]|$)/gm, expected: 12 },
  // V22.9.136: 간격·색 정리와 방 전용 보기 다듬기(운영자 2026-11-21 — ‘모두 이번주 부터’) — S 선택 구분·띠·간격과 글자색 눈금.
  { key: "V136", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_136.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(S-[0-9]+)(?=[ *]|$)/gm, expected: 10 },
  // V22.9.135: 함께 고치는 가계부(운영자 2026-11-21 — ‘구성원 누구나’) — E 가계부 전체 번호·구성원이 다른 사람의 기록도 고치고 지움.
  { key: "V135", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_135.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(E-[0-9]+)(?=[ *]|$)/gm, expected: 13 },
  // V22.9.134: 단톡방 답 다듬기(운영자 2026-11-20 — 출시일 실제 단톡방) — M 안내의 봇 부르기 · S 정산 답 · N 번호는 사람마다 따로.
  { key: "V134", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_134.md", pattern: /^(###|[ ]*-) +(?:[*][*])?([MSN]-[0-9]+)(?=[ *]|$)/gm, expected: 15 },
  // V22.9.133: 지운 방에서 한 번 눌러 새로 시작(운영자 2026-11-20) — R 새로 시작(단추 하나로 만들기와 연결, 독립 검토가 짚은 것, 남긴 것).
  { key: "V133", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_133.md", pattern: /^(###|[ ]*-) +(?:[*][*])?([R]-[0-9]+)(?=[ *]|$)/gm, expected: 11 },
  // V22.9.132: 여는 중 화면(사용자 2026-11-20) — O 여는 중 화면(가계부 첫 요청의 로딩 화면과 남긴 것) · G 삭제·해제된 방의 안내(같은 날 운영에서 본 것).
  { key: "V132", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_132.md", pattern: /^(###|[ ]*-) +(?:[*][*])?([OG]-[0-9]+)(?=[ *]|$)/gm, expected: 10 },
  // V22.9.131: 출시 전날 독립 점검(2026-11-19, 운영 V22.9.130 읽기 전용)이 짚은 것 — S 기록 지키기(열린 수정 창·백업·분수 날짜·예산 잔여·리포트 확정·즐겨찾기·안내 문장과 남긴 것).
  { key: "V131", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_131.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(S-[0-9]+)(?=[ *]|$)/gm, expected: 13 },
  // V22.9.130: 방 전용 보기(2026-11-18, 방 단추로 온 구성원을 로그인 없이 그 방 가계부만·보기 전용으로 + 앞 판 기록의 틀린 설명 바로잡기) — B 방 전용 보기.
  { key: "V130", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_130.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(B-[0-9]+)(?=[ *]|$)/gm, expected: 8 },
  // V22.9.129: 단톡방 ‘웹 가계부 열기’ 의 PC 길(2026-11-17~18, 방 표식·로그인 뒤 그 방 가계부·화면 없는 카카오 로그인은 운영 변수) — E 방 표식 길.
  { key: "V129", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_129.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(E-[0-9]+)(?=[ *]|$)/gm, expected: 8 },
  // V22.9.128: 운영 웹 확인(2026-11-17, 로그인 없이 열리는 화면과 시험 단톡방의 ‘웹 가계부 열기’) — W 웹 확인.
  { key: "V128", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_128.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(W-[0-9]+)(?=[ *]|$)/gm, expected: 5 },
  // V22.9.127: V22.9.126 승격 뒤 시험 단톡방 확인(2026-11-17)과 그 단추 따라가기 — R 단추.
  { key: "V127", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_127.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(R-[0-9]+)(?=[ *]|$)/gm, expected: 6 },
  // V22.9.126: 2026-11-16 출시 전 최종 점검과 결함 수정(운영 V22.9.125 기준) — F 최종 점검(F-1~F-30 = 점검 번호, F-31~ = 고치는 동안 더한 것).
  { key: "V126", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_126.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(F-[0-9]+)(?=[ *]|$)/gm, expected: 41 },
  // V22.9.125: 2026-11-15~16 글자·굵기 눈금과 위계·밀도(운영 V22.9.124 기준, 화면 36곳 × 390·768·1440 폭) — H 위계·밀도.
  { key: "V125", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_125.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(H-[0-9]+)(?=[ *]|$)/gm, expected: 10 },
  // V22.9.124: 2026-11-15 UI/UX 기준 점검(운영 V22.9.123 기준, 화면 36곳 × 390·768·1440 폭) — U 화면.
  { key: "V124", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_124.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(U-[0-9]+)(?=[ *]|$)/gm, expected: 13 },
  // V22.9.122: 2026-11-14 출시 전 점검(운영 V22.9.121 기준) — K 카카오 입력·명령, R 단톡방 참여·장애 대응, C 예약 실행, W 웹.
  { key: "V122", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_122.md", pattern: /^(###|[ ]*-) +(?:[*][*])?([KRCW]-[0-9]+)(?=[ *]|$)/gm, expected: 18 },
  // V22.9.121: 2026-11-13 후원자 점검(운영 V22.9.120 기준)의 빈틈 S-1~S-4·남은 혜택 S-5 와 계정 잇기 진단 중 본 I-1.
  { key: "V121", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_121.md", pattern: /^(###|[ ]*-) +(?:[*][*])?([SI]-[0-9]+)(?=[ *]|$)/gm, expected: 6 },
  // V22.9.120: 2026-11-10 합성 문장 대량 검사(운영 V22.9.116 기준)의 카카오 입력 해석 결함 묶음 ①~⑪ 과 제품 결정 1~4(C-, 저장 직전 안전망으로 ①②③·결정 1 일부 고침).
  { key: "V120", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_120.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(C-[0-9]+)(?=[ *]|$)/gm, expected: 15 },
  // V22.9.118: 2026-11-12 전체 점검(운영 V22.9.116 기준)의 모든 항목 — 운영(O-)·리포트 숫자(N-)·공개·법무(P-)·화면(U-, U-1 은 U-1a~U-1h 처럼 끝에 소문자)·보안(S-)·구조(K-).
  { key: "V118", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_118.md", pattern: /^(###|[ ]*-) +(?:[*][*])?([KNOPSU]-[0-9]+[a-z]?)(?=[ *]|$)/gm, expected: 100 },
  // V22.9.117: 사용자가 본 계정 잇기 확인 화면 — 같은 웹 계정의 다른 카카오 로그인으로 확인하면 늘 ‘다른 카카오 계정’ 이던 것과 화면 배치·문구·계정 바꾸기,
  // 그리고 PR 전 독립 보안 검토·재시험에서 나온 것(L-5~L-12).
  { key: "V117", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_117.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(L-[0-9]+)(?=[ *]|$)/gm, expected: 12 },
  // V22.9.116: 출시 연기(11-20)로 출시 뒤에서 당긴 P1 둘(카카오 ‘방금’ 대상·무지출일 한 규칙)과 고치며 찾은 P3 하나(P-).
  { key: "V116", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_116.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(P-[0-9]+)(?=[ *]|$)/gm, expected: 3 },
  // V22.9.108: Gemini 핵심 앱 검토(결함·UX·기능 공백·수익화)를 코드와 대조한 판정(G-). 코드 변경 없음.
  { key: "V108", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_108.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(G-[0-9]+)(?=[ *]|$)/gm, expected: 17 },
  // V22.9.107: V22.9.106 광고 승인 준비(Codex)와 Gemini 검토서를 대조해 고치거나 남긴 항목(D-).
  { key: "V107", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_107.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(D-[0-9]+)(?=[ *]|$)/gm, expected: 17 },
  // V22.9.105: 단톡방 링크 단추로 바로 열기(R-, 사용자 요청·앱 승인 담당자 요구)와 그 남은 것.
  { key: "V105", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_105.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(R-[0-9]+)(?=[ *]|$)/gm, expected: 13 },
  // V22.9.104: 카카오톡 인앱 바로 홈(L-), 출시 전 남은 일(A-), J-9 를 고치며 남긴 것(G-).
  { key: "V104", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_104.md", pattern: /^(###|[ ]*-) +(?:[*][*])?([AGL]-[0-9]+)(?=[ *]|$)/gm, expected: 21 },
  { key: "V102", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_102.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(J-[0-9]+)(?=[ *]|$)/gm, expected: 13 },
  { key: "V100", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_100.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(K-[0-9]+)(?=[ *]|$)/gm, expected: 1 },
  { key: "V101", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_101.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(B-[0-9]+)(?=[ *]|$)/gm, expected: 1 },
  { key: "V99", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_99.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(I-[0-9]+)(?=[ *]|$)/gm, expected: 5 },
  { key: "V44", path: "docs/codex/AUDIT_FINDINGS_V22_9_44.md", pattern: /^(###|[ ]*-) +(?:[*][*])?([A-G]-[0-9]+)(?=[ *]|$)/gm, expected: 105 },
  { key: "V76", path: "docs/codex/PRELAUNCH_AUDIT_V22_9_76.md", pattern: /^(###|[ ]*-) +(?:[*][*])?([RKWMO]-[0-9]+)(?=[ *]|$)/gm, expected: null },
  // V22.9.77: 고치는 중에 새로 찾은 항목도 문서에 적고 추적표로 옮긴다.
  { key: "V77", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_77.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(N-[0-9]+)(?=[ *]|$)/gm, expected: null },
  { key: "V78", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_78.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(S-[0-9]+)(?=[ *]|$)/gm, expected: null },
  { key: "V79", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_79.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(T-[0-9]+)(?=[ *]|$)/gm, expected: null },
  { key: "V80", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_80.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(U-[0-9]+)(?=[ *]|$)/gm, expected: null },
  { key: "V81", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_81.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(X-[0-9]+)(?=[ *]|$)/gm, expected: null },
  // V22.9.85: V22.9.83·84 코드 검토·디자인 적합성 점검·화면 감사에서 찾은 항목.
  { key: "V85", path: "docs/codex/DESIGN_FINDINGS_V22_9_85.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(R-[0-9]+)(?=[ *]|$)/gm, expected: 17 },
  // V22.9.86: 디자인 보강 3단계를 만들며 새로 찾은 항목.
  { key: "V86", path: "docs/codex/DESIGN_FINDINGS_V22_9_86.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(V-[0-9]+)(?=[ *]|$)/gm, expected: 9 },
  // V22.9.87: 디자인 보강 4단계를 만들며 새로 찾은 항목. W-4 는 PR 뒤 사용자 결정 2(경고 알림 실행 취소)를 만들며 찾았다.
  { key: "V87", path: "docs/codex/DESIGN_FINDINGS_V22_9_87.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(W-[0-9]+)(?=[ *]|$)/gm, expected: 4 },
  // V22.9.88: V22.9.81~87 운영 반영 뒤 Codex 검토가 짚은 6건(Y-6 = V79:T-7 의 남은 틈).
  { key: "V88", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_88.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(Y-[0-9]+)(?=[ *]|$)/gm, expected: 7 },
  // V22.9.89: V22.9.88 운영 뒤 Codex Astra 리포트의 계산 7건과 고치며 찾은 2건(Z-8 월말 예상 바닥·Z-9 기록 없는 기간 비교).
  { key: "V89", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_89.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(Z-[0-9]+)(?=[ *]|$)/gm, expected: 9 },
  // V22.9.90: V22.9.88 운영 뒤 사용자 직접 확인 두 건(웹 삭제 즉시·되돌리기 5초, 한글 조합 중 읽기)과 관리자 화면 확인에서 찾은 관제 기능 이름.
  { key: "V90", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_90.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(F-[0-9]+)(?=[ *]|$)/gm, expected: 3 },
  // V22.9.91: V22.9.90 운영 뒤 계정 잇기 요청(L-1, 콘솔 연결은 사용자 승인)과 만들며 찾은 관리자 통합 결함(L-2 카카오 로그인 주인 링크).
  { key: "V91", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_91.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(L-[0-9]+)(?=[ *]|$)/gm, expected: 2 },
  // V22.9.93: 운영 V22.9.92 뒤 출시 전 입력 시험(날짜 말투·점 자릿수·분류 낱말)과 전체 기능 검수.
  { key: "V93", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_93.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(Q-[0-9]+)(?=[ *]|$)/gm, expected: 120 },
  // V22.9.94: 2026-11-01 전체 점검(R-)과 Codex·Astra 버그 검토(C-). 고치지 않은 점검 항목도 결정 필요·남음으로 옮겨 잊히지 않게 한다.
  { key: "V94", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_94.md", pattern: /^(###|[ ]*-) +(?:[*][*])?([CR]-[0-9]+)(?=[ *]|$)/gm, expected: 31 },
  // V22.9.95: 2026-11-02 출시 준비 판(법무·후원·안내/해석·데이터)을 만들며 찾았거나 일부러 남긴 항목(E-). 사용자 결정이 필요한 문구·날짜도 결정 필요로 올린다.
  { key: "V95", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_95.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(E-[0-9]+)(?=[ *]|$)/gm, expected: 19 },
  // V22.9.97: 2026-11-03 수익화 준비 판(후원 진입점·지표, 연말정산·절세 글 8편, 모임 정산 둘러보기)을 만들며 찾았거나 남긴 항목(H-). 설계 결정·사람 확인·사용자 결정도 올린다.
  { key: "V97", path: "docs/codex/FOLLOWUP_FINDINGS_V22_9_97.md", pattern: /^(###|[ ]*-) +(?:[*][*])?(H-[0-9]+)(?=[ *]|$)/gm, expected: 15 },
];
// '결함 아님'은 다시 확인해 보니 규격·의도대로인 항목이다. 메모에 근거(규격 문서 줄 등)를 적는다.
const STATUSES = new Set(["고침", "일부 고침", "남음", "결정 필요", "확인 불가", "결함 아님"]);
const FIXED = new Set(["고침", "일부 고침"]);
const SEVERITIES = new Set(["P0", "P1", "P2", "P3"]);

const ledger = read("docs/codex/FINDINGS_LEDGER.md");
const harness = read(".codex/scripts/verify-repository.mjs");
const rows = [];
for (const line of ledger.split("\n")) {
  const match = /^[|] *((V44|V76|V77|V78|V79|V80|V81|V85|V86|V87|V88|V89|V90|V91|V93|V94|V95|V97|V99|V100|V101|V102|V104|V105|V107|V108|V116|V117|V118|V120|V121|V122|V124|V125|V126|V127|V128|V129|V130|V131|V132|V133|V134|V135|V136|V137|V138|V139|V140|V141|V142|V143|V144|V145|V146|V147|V148|V149|V150|V151|V152|V153|V154):[A-Z]-[0-9]+[a-z]?) *[|]/.exec(line);
  if (!match) continue;
  const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
  const [id, severity, title, status, fixedIn, check, note] = cells;
  rows.push({ id, source: match[2], severity, title, status, fixedIn, check, note, cells });
}

const seen = new Map();
for (const row of rows) seen.set(row.id, (seen.get(row.id) || 0) + 1);
for (const [id, count] of seen) ok(count === 1, `${id} 이(가) 추적표에 ${count}번 있다`);

for (const source of SOURCES) {
  ok(existsSync(new URL(source.path, root)), `출처 문서가 있다: ${source.path}`);
  if (!existsSync(new URL(source.path, root))) continue;
  const ids = new Set([...read(source.path).matchAll(source.pattern)].map((m) => `${source.key}:${m[2]}`));
  if (source.expected !== null) ok(ids.size === source.expected, `${source.path} 에서 항목 ${source.expected}건을 읽는다 (${ids.size}건)`);
  ok(ids.size > 0, `${source.path} 에서 항목을 읽는다`);
  for (const id of ids) ok(seen.has(id), `${id} 이(가) 추적표에 없다 — 감사 항목은 고칠 때까지 추적표에 둔다`);
  for (const row of rows.filter((r) => r.source === source.key)) ok(ids.has(row.id), `추적표의 ${row.id} 이(가) ${source.path} 에 없다`);
}

const versionOf = (text) => { const m = /V22[.]9[.]([0-9]+)/.exec(String(text || "")); return m ? Number(m[1]) : null; };
for (const row of rows) {
  ok(row.cells.length === 7, `${row.id}: 칸이 7개다 (${row.cells.length}개)`);
  ok(SEVERITIES.has(row.severity), `${row.id}: 등급이 P0~P3 중 하나다 (${row.severity})`);
  ok(STATUSES.has(row.status), `${row.id}: 상태가 고침·일부 고침·남음·결정 필요·확인 불가·결함 아님 중 하나다 (${row.status})`);
  ok(String(row.title || "").length >= 4, `${row.id}: 제목이 있다`);
  if (row.status !== "고침") ok(String(row.note || "").replace(/[—-]/g, "").trim().length >= 4, `${row.id}: '${row.status}' 항목은 메모에 이유나 다음 행동을 적는다`);
  // 이번 판부터 고친 코드 결함은 하네스에 등록된 동작 검사로 다시 못 돌아오게 묶는다. 문서만 고친 항목은 메모에 '문서'라고 적는다.
  const fixedVersion = versionOf(row.fixedIn);
  if (FIXED.has(row.status) && fixedVersion !== null && fixedVersion >= 76 && !String(row.note || "").includes("문서")) {
    const scripts = String(row.check || "").split(/[ ,]+/).filter((s) => s.startsWith("validation/"));
    ok(scripts.length > 0, `${row.id}: V22.9.${fixedVersion} 에서 고친 코드 결함은 검사 칸에 validation/*.mjs 를 적는다`);
    for (const script of scripts) {
      ok(existsSync(new URL(script, root)), `${row.id}: 검사 파일이 있다 (${script})`);
      ok(harness.includes(`"${script}"`), `${row.id}: 검사가 하네스에 등록돼 있다 (${script})`);
    }
  }
}

const count = (filter) => rows.filter(filter).length;
const openSevere = rows.filter((r) => r.status !== "고침" && r.status !== "결함 아님" && (r.severity === "P0" || r.severity === "P1"));
console.log(`추적표 ${rows.length}건: 고침 ${count((r) => r.status === "고침")}, 일부 고침 ${count((r) => r.status === "일부 고침")}, 남음 ${count((r) => r.status === "남음")}, 결정 필요 ${count((r) => r.status === "결정 필요")}, 확인 불가 ${count((r) => r.status === "확인 불가")}, 결함 아님 ${count((r) => r.status === "결함 아님")}`);
if (openSevere.length) console.log(`열린 P0·P1: ${openSevere.map((r) => r.id).join(", ")}`);
if (failures.length) {
  console.error(`FAIL: V22.9.76 findings ledger (${failures.length} of ${checks} checks)`);
  for (const failure of failures.slice(0, 40)) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`PASS: V22.9.76 findings ledger (${checks} checks)`);
